// services/filePurge.js — 파일 **영구 삭제**의 단일 착지점.
//
// 왜 서비스로 뽑았나: 영구 삭제는 두 곳에서 일어난다 —
//   ① 사용자가 휴지통에서 "영구 삭제"/"휴지통 비우기" (routes/files.js)
//   ② 보존기간(30일)이 지나 자동 정리 (services/uploadCleanup.js)
//   각자 구현하면 반드시 갈라진다. 실제로 그랬다: cron 은 `ref_count <= 0` 인 행만 골랐는데,
//   휴지통 도입 후 삭제는 ref_count 를 줄이지 않으므로 **cron 이 휴지통을 영영 비우지 못했다.**
//
// 계약: 바이트(자체/원격)를 제거하고 purged_at 을 찍는다. **행은 남긴다** — 무엇이 언제
//   사라졌는지는 감사 기록이다. 휴지통 목록은 purged_at IS NULL 로 걸러 이 행들을 보이지 않게 한다.
//   쿼터는 여기서 손대지 않는다 — 삭제(trashFile) 시점에 이미 반환했다. 여기서 또 빼면 두 번 빠진다.
const fs = require('fs');
const { Op } = require('sequelize');
const { File, BusinessCloudToken } = require('../models');
const gdrive = require('./gdrive');
const { remoteKey, sameBytesWhere, bytesStillNeeded } = require('./fileRefs');

/**
 * 원격(Drive·S3) 원본을 지우는 **한 문** — 아무도 안 쓸 때만 지운다 (2026-12-31).
 *   업무 첨부 떼기와 파일 영구 삭제가 각자 `gdrive.deleteFile` 을 불러, 업무에서 첨부를 떼면 Q file 의
 *   원본까지 사라졌다(dev 재현: Drive 404 · 내려받기 502). Drive 삭제는 휴지통을 안 거쳐 되돌릴 수 없다.
 *
 * 부르는 쪽 계약: 주체 행을 **먼저** 없앤다(첨부 = destroy, 파일 = purged_at 커밋) — 그래서 자기 제외가 필요 없고,
 *   둘을 동시에 떼도 «서로를 보고 둘 다 안 지움» 이 안 생긴다.
 * 남기는 경우: 산 파일 · 휴지통에서 복구할 수 있는 파일 · 업무/채팅 첨부 · 문서 버전 기록. **판정이 실패해도 남긴다.**
 * wholeWorkspace — 워크스페이스째 정리(workspacePurge)만. 첨부 행이 남아 있어도 지운다(바로 뒤에 Drive 토큰이 사라져 다시 못 치운다).
 * @returns {'deleted'|'gone'|'kept'|'failed'|'no_connection'|'none'} gone = 이미 없었음
 */
async function deleteRemoteIfUnused(row, { wholeWorkspace = false } = {}) {
  const key = remoteKey(row);
  if (!key) return 'none';
  try {
    if (!wholeWorkspace) {
      if (await bytesStillNeeded(row, undefined, { excludeFileId: null })) return 'kept';
      // 문서 버전 기록은 파일 번호로 적힌다 — 같은 원본을 가리키던 파일 행(영구 삭제된 것 포함)마다 묻는다
      const { isReferencedByPostRevision } = require('./fileRetention');
      for (const f of await File.findAll({ where: sameBytesWhere(row) })) if (await isReferencedByPostRevision(f)) return 'kept';
    }
    if (row.storage_provider === 's3') {
      const cfg = await require('../models').WorkspaceStorageConfig.findOne({ where: { business_id: row.business_id } });
      if (!cfg) return 'no_connection';
      await require('./s3Storage').deleteObject(cfg, key);
      return 'deleted';
    }
    const cloudToken = await BusinessCloudToken.findOne({ where: { business_id: row.business_id, provider: 'gdrive' } });
    if (!cloudToken) return 'no_connection';
    return await gdrive.deleteFile(await gdrive.getDriveClient(cloudToken), key, { ownRow: row }) ? 'deleted' : 'kept';
  } catch (e) {
    if (row.storage_provider === 'gdrive' && gdrive.isNotFoundError(e)) return 'gone';
    console.error('[filePurge] remote delete failed:', row.storage_provider, key, e.message);
    return 'failed';
  }
}

/**
 * @param {Array} externalQueue  **되돌릴 수 없는 외부 호출**(Drive/S3 삭제·미러 회수)을 담아
 *   두는 배열. 호출측이 만들어 넘기고 **커밋한 뒤** `flushPurgeExternals(queue)` 로 비운다.
 *
 * ★ 왜 트랜잭션 밖으로 뺐나 (2026-09-17, Fable N10):
 *   옛 코드는 Drive `files.delete` 를 트랜잭션 **안**에서 쳤다. 그러면 ①네트워크가 느린 동안
 *   DB 트랜잭션을 붙잡고 있고 ②그 뒤 무엇이든 실패해 롤백되면 **DB 는 안 지워졌는데 Drive 원본만
 *   사라진다** — 되돌릴 수 없는 쪽이 되돌릴 수 있는 쪽 안에 들어가 있었다.
 *   `routes/files.js` 의 `flushMirrorRecalls` 와 **같은 방식**이다(큐를 호출측이 만든다 —
 *   모듈 전역에 두면 요청끼리 섞여 산 파일의 사본을 지운다. Fable 9차 N1).
 */
async function purgeFile(file, transaction, externalQueue, opts = {}) {
  // 큐를 안 받았으면 경고하고 **적어도 트랜잭션 밖(다음 틱)** 으로 미룬다.
  // 조용히 안쪽에서 치면 이 계약이 새 호출부에서 그대로 사라진다.
  const queue = externalQueue || null;
  const defer = (fn) => {
    if (queue) { queue.push(fn); return; }
    console.warn('[filePurge] externalQueue 없이 호출됨 — 외부 삭제를 트랜잭션 밖으로 미룬다', file.id);
    setImmediate(() => { Promise.resolve().then(fn).catch(() => {}); });
  };
  // 바이트가 사라졌음을 기록 — 휴지통 목록이 SQL 로 이것을 걸러낸다.
  file.purged_at = new Date();
  await file.save({ transaction });
  // 대화 내보내기 파일에서 뽑은 대기 후보 — 원본이 영구히 사라지면 발췌(제목·설명)도 남기지 않는다
  //   (2026-12-17 · docs/messenger-integration/STEP2_INBOUND_FOUNDATION_DESIGN.md §11 차단 1 · Fable 완료 검증)
  await require('../models/TaskCandidate').destroy({ where: { source_file_id: file.id, status: 'pending' }, transaction });
  // ref_count 감소 + 0이면 물리 파일 제거
  await file.decrement('ref_count', { transaction });
  await file.reload({ transaction });

  if (file.ref_count <= 0) {
    if (file.storage_provider === 'planq') {
      // ★ 산 참조 판정은 `services/fileRefs.countLiveRefs` **한 곳**이다
      //   (2026-09-17, Fable 10차 #2·#3). 옛 코드는 여기서만 File 형제와 첨부를 따로 셌고,
      //   `file_path` 완전일치로 비교해 **첨부 보호가 한 번도 참이 되지 않았다** —
      //   첨부 테이블은 상대경로로도 저장된다(Fable 운영 실측: 링크 채팅첨부 7건 중 일치 0/7).
      //   즉 살아 있는 첨부의 바이트를 이 경로가 지울 수 있었다.
      //   ★ 여기는 **물리삭제** 자리라 «바이트가 아직 필요한가» 로 묻는다 (Fable 11차 D3) —
      //     휴지통에 있어도 복구 가능한(`purged_at IS NULL`) 형제는 그 바이트가 있어야 한다.
      const refs = await require('./fileRefs')
        .countLiveRefs(file, transaction, { siblingScope: 'unpurged' });
      const siblings = refs.fileSiblings;
      const attachRefs = refs.taskAttachments + refs.messageAttachments;
      // 문서 버전 기록이 참조하면 바이트를 남긴다 — 판정은 services/fileRetention 에 모았다
      //   (라우트에 두면 같은 규칙이 삭제 경로마다 갈라진다).
      const referencedByRevision = await require('./fileRetention')
        .isReferencedByPostRevision(file, transaction);
      if (siblings === 0 && !referencedByRevision && attachRefs === 0 && fs.existsSync(file.file_path)) {
        fs.unlinkSync(file.file_path);
      }
    }
  }
  // 원격(Drive·S3) — ref_count 로 가르지 않는다. 같은 원본을 나눠 쓰는 행을 직접 센다(deleteRemoteIfUnused).
  //   커밋 뒤에 판정한다: 이 행은 이미 purged_at 이 찍혀 자기를 세지 않고, 한 묶음에서 쌍둥이를 같이 지워도 마지막에 지워진다.
  if (remoteKey(file)) defer(() => deleteRemoteIfUnused(file, { wholeWorkspace: !!opts.wholeWorkspace }));
  // ★ 2026-09-17 (Fable 게이트 #57 2차) — **Drive 미러 사본도 거둔다.**
  //   주 회수는 이제 **trash 시점**이다(routes/files.js trashFile) — 보존기간 동안 사본이
  //   공유 폴더에 남는 창을 닫기 위해서다. 여기는 **그물**이다: trash 를 거치지 않고 온 경로,
  //   회수가 실패했던 행, 옛 데이터가 여기서 마지막으로 정리된다.
  //   회수는 `services/driveMirrorRecall` 한 곳이다(라우트마다 적으면 반드시 한 곳이 빠진다).
  if (file.gdrive_mirror_id && file.storage_provider === 'planq') {
    defer(async () => {
      const patch = {};
      const r = await require('./driveMirrorRecall').recallDriveMirror(file, patch);
      if (r === 'removed' || r === 'shared') {
        // 커밋 뒤이므로 트랜잭션 없이 쓴다(그 행은 이미 purged_at 이 찍혀 확정됐다).
        try { await file.update(patch); }
        catch (e) { console.warn('[filePurge] 미러 컬럼 정리 실패', file.id, e.message); }
      }
    });
  }
  // 쿼터는 trashFile 에서 이미 반환했다 — 여기서 또 빼면 두 번 빠진다.
}

/** 커밋 뒤에 부른다 — 큐에 쌓인 외부 삭제를 순서대로 처리한다(하나가 실패해도 나머지는 계속). */
async function flushPurgeExternals(queue) {
  const q = queue || [];
  while (q.length) {
    const fn = q.shift();
    try { await fn(); } catch (e) { console.warn('[filePurge] 외부 정리 실패', e.message); }
  }
}

module.exports = { purgeFile, deleteRemoteIfUnused, flushPurgeExternals };
