// services/gdriveApply.js — Google Drive 변경을 PlanQ 파일함에 반영 (#379 역방향 동기화의 심장)
//
// 배경: 감지 파이프(watch 채널 · Changes API · 커서 · 소켓 브로드캐스트)는 이미 있었다.
//   빠져 있던 것은 **감지한 변경을 실제로 적용하는 부분**이다. 여태 "바뀌었다" 고 알리기만 했다.
//
// ── Fable 설계 게이트가 정한 정책 (이 파일이 그 정본) ─────────────────────────
// ① 정본 축 = **origin_provider** (services/fileOrigin.js 가 유일한 판정). **비대칭**이다.
//    · origin='gdrive' (정본이 Drive)  → 이름·이동·휴지통 전부 반영
//    · origin=NULL     (정본이 PlanQ, Drive 는 가시성 사본) → 이름·이동은 반영하고,
//      ★ 2026-11-18 (Irene «파인더에서 지우고 고칠 수 없으면 무용지물» · Fable 설계 DESIGN-READY)
//      **사본의 지움·고침도 반영한다** — 지움 = PlanQ 휴지통(되살릴 수 있음) · 고침 = 새 내용 + 옛 판 휴지통 행.
//      판정·안전판(폴더째 지움 보류 · 대량 보류 · 쌍둥이·문서 그림 제외 · 고친 뒤 지움)은
//      services/gdriveMirrorSync.js 한 곳 · 설계 docs/GDRIVE_FINDER_EDIT_SYNC_DESIGN.md §4.
//      그 밖(접근 상실 removed · 쌍둥이 등)은 종전대로 '미러 해제'.
//    ※ 2026-08-29 이전엔 이 축이 `storage_provider` 였다. 그 컬럼은 **서빙 축**(바이트가
//      어디 있는가)이기도 해서, v2 인제스트(정본=Drive · 바이트=PlanQ)를 표현할 수 없었다.
//      Fable 설계 게이트 결정 B-1 로 축을 갈랐다.
// ② 삭제는 **항상 soft** (deleted_at 마킹). 물리 삭제 없음 — 복구 경로가 있는 삭제만 자동화한다.
//    미러 행의 휴지통은 사용자 삭제와 같은 `trashFile`(보관기간·쿼터·색인·Drive 사본 회수)을 지난다.
// ③ 에코 차단은 **멱등 비교가 1차**. 적용 전 DB 현재값과 비교해 diff 0 이면 아무것도 안 한다.
//    우리가 만든 변경이 Changes 로 되돌아와도 이미 DB 가 그 상태라 자연 흡수된다
//    (서버 재시작·원장 유실에도 견고 — 억제 원장 단독은 취약하다).
// ④ 충돌은 modifiedTime LWW. 병합 UI 는 만들지 않는다(실충돌 희소, 과설계).
//    미러 행은 PlanQ 에 바이트를 고치는 길이 없어 충돌이 없다 — **그 길을 새로 만들면 이 판정을 다시 연다.**
//
// ★ 지금 scope 는 `drive.file`(앱이 만든 것만) 이다. 사용자가 Drive 에 **직접 넣은 새 파일**은
//   애초에 Changes 에 안 잡힌다 → 'create' 는 v2(Restricted `drive` scope) 로 미뤄져 있다.
//   여기서는 **우리가 아는 파일**의 변경만 적용한다. 모르는 fileId 는 skip/unknown_file 로 남긴다.
const { Op } = require('sequelize');
const { File, FileFolder, GdriveSyncLog } = require('../models');
const { isDriveMaster } = require('./fileOrigin');
const { newCache } = require('./gdriveTree');
const mirrorSync = require('./gdriveMirrorSync');

/** PlanQ 정본 미러 행인가 — 이 Drive id 가 그 행의 «사본» 이다. 지움·고침 반영은 이 행에만. */
function isMirrorRowOf(local, driveId) {
  // 전체 스위치(GDRIVE_FINDER_SYNC=1)가 꺼져 있으면 종전 동작 — 지움은 미러 해제, 고침은 무시.
  if (!mirrorSync.finderSyncEnabled()) return false;
  return !!local && !isDriveMaster(local) && local.storage_provider === 'planq' && local.gdrive_mirror_id === driveId;
}

// 적용 결과 기록 — 실패해도 본 흐름을 막지 않는다(로그가 기능을 죽이면 안 된다).
async function log(businessId, row) {
  try { await GdriveSyncLog.create({ business_id: businessId, direction: 'drive_to_planq', ...row }); }
  catch (e) { console.warn('[gdriveApply] log 실패', e.message); }
}

// Drive 파일 하나가 PlanQ 의 어느 File 인가.
//   external_id  = Drive 가 정본인 파일(v2 인제스트분)
//   gdrive_mirror_id = PlanQ 가 정본이고 Drive 엔 사본만 있는 파일(현행 미러)
/**
 * Drive 파일 id → 그것을 가리키는 PlanQ 행.
 *
 * ★ **산 행을 우선한다** (2026-09-17, Fable 5차 FAIL).
 *   같은 미러 id 를 여러 행이 나눠 쓴다(`posts.js` 쌍둥이·백필 `byHash`), 그리고 삭제 경로가
 *   **포인터를 남기도록** 바뀌면서 휴지통 행도 같은 id 를 든다. `findOne` 은 보통 **낮은 id
 *   (= 먼저 만든 = 지운 행)** 를 집으므로, Drive 쪽 이름변경이 **휴지통 행에 붙고** 산 행은
 *   그대로였다(Fable 실측: A(trash) 이름만 바뀌고 B(산 행)는 원래 이름).
 *   가리킬 수 있는 것이 여럿이면 **사용자가 보는 행**이 정본이다.
 */
async function findLocal(businessId, driveFileId) {
  const rows = await File.findAll({
    where: {
      business_id: businessId,
      storage_provider: { [Op.ne]: 'gdrive_link' },   // 원본 연결은 applyChange 맨 앞에서 따로 반영했다
      [Op.or]: [{ external_id: driveFileId }, { gdrive_mirror_id: driveFileId }],
    },
    order: [['deleted_at', 'ASC'], ['id', 'ASC']],   // NULL(산 행) 먼저
  });
  if (!rows.length) return null;
  return rows.find((r) => !r.deleted_at) || rows[0];
}

// Drive 의 부모 폴더 id → PlanQ folder_id. 매핑이 없으면 null(루트) — 폴더 트리 인제스트는 v2.
async function mapParentFolder(businessId, parents) {
  const pid = Array.isArray(parents) && parents.length ? parents[0] : null;
  if (!pid) return { known: false, folderId: null };
  try {
    const folder = await FileFolder.findOne({ where: { business_id: businessId, gdrive_folder_id: pid } });
    return folder ? { known: true, folderId: folder.id } : { known: false, folderId: null };
  } catch (e) {
    // 컬럼 마이그레이션 전이면 여기로 온다 — '모름' 으로 떨어뜨려 **이동만 보류**하고
    // 이름변경·삭제 반영은 계속 살린다. 기능 하나가 전체를 죽이지 않게.
    console.warn('[gdriveApply] 폴더 매핑 조회 실패(컬럼 미생성?)', e.message);
    return { known: false, folderId: null };
  }
}

/**
 * Changes API 결과 한 건을 적용한다.
 * @returns {{action:string, reason?:string}} 무엇을 했는지 (로그·집계용)
 */
async function applyChange(businessId, change, ctx = null, mctx = null) {
  const driveId = change.fileId || change.file?.id;
  if (!driveId) return { action: 'skip', reason: 'no_file_id' };

  // 원본 연결 행 전부 — 이름·날짜·상태만 바꾼다(휴지통으로 보내지 않는다). findLocal 은 한 행만 집으므로 그 앞에서 한다.
  const links = await require('./driveLink').onDriveChange(businessId, change);
  const local = await findLocal(businessId, driveId);
  if (!local && links && (change.removed || change.file?.trashed)) {
    await log(businessId, { gdrive_file_id: driveId, action: 'skip', reason: 'drive_link' });
    return { action: 'skip', reason: 'drive_link', links };
  }
  if (!local) {
    // ── 모르는 파일 = **인제스트 후보** (v2) ────────────────────────────────
    //   v1 에서는 여기가 종점이었다. 이제는 워크스페이스 폴더 하위면 들여온다.
    //   ctx 가 없거나(옛 호출부) 전체 권한이 없으면 들이지 않고, **왜 안 들였는지**를 남긴다 —
    //   "정상 대기" 와 "고장" 이 같은 얼굴이 되지 않게(Fable B-5).
    if (change.removed || change.file?.trashed) {
      // 모르는 파일이 지워진 것 — 우리와 무관하다.
      await log(businessId, { gdrive_file_id: driveId, action: 'skip', reason: 'unknown_file' });
      return { action: 'skip', reason: 'unknown_file' };
    }
    if (ctx && ctx.canIngest && change.file) {
      const r = await require('./gdriveIngest').ingestOne(ctx, change.file, ctx.cache || newCache());
      return r.action === 'ingest'
        ? { action: 'ingest', fileId: r.fileId }
        : { action: 'skip', reason: r.reason, blocked: r.blocked };
    }
    const reason = ctx ? 'ingest_scope_missing' : 'unknown_file';
    await log(businessId, { gdrive_file_id: driveId, action: 'skip', reason });
    return { action: 'skip', reason };
  }
  // 정본 판정은 services/fileOrigin.js 하나만 읽는다 (Fable B-1 — 이중 공식 금지).
  //   옛 코드는 `storage_provider === 'gdrive'` 를 봤는데, 그 컬럼은 **서빙 축**이라
  //   v2 인제스트 파일(정본=Drive · 바이트=PlanQ)을 표현할 수 없었다.
  const driveIsMaster = isDriveMaster(local);
  const f = change.file || {};

  // ── 삭제/휴지통 ──
  if (change.removed || f.trashed) {
    if (driveIsMaster) {
      if (local.deleted_at) return { action: 'skip', reason: 'no_change' };   // ③ 멱등
      await local.update({ deleted_at: new Date() });                         // ② soft only
      await log(businessId, { gdrive_file_id: driveId, file_id: local.id, action: 'trash' });
      return { action: 'trash' };
    }
    // ① PlanQ 가 정본 — 미러 사본의 지움은 gdriveMirrorSync 의 분기표가 정한다(휴지통·보류·미러 해제).
    if (isMirrorRowOf(local, driveId)) return mirrorSync.applyMirrorDelete(businessId, local, change, mctx);
    // 그 밖(옛 포인터 등)은 종전대로 — 사본이 지워졌을 뿐이다. 원본은 건드리지 않는다.
    if (!local.gdrive_mirror_id) return { action: 'skip', reason: 'no_change' };
    // ★ 그 사본을 가리키던 **모든 행**을 비운다 (2026-09-17, Fable 5차).
    //   한 행만 비우면 형제(특히 휴지통 행)가 **죽은 포인터**를 든 채 남고, 그 행은
    //   `isEligible` 이 «이미 미러됨» 으로 읽어 복구해도 영영 재미러되지 않는다.
    //   `services/driveMirrorRecall` 의 `removed` 분기와 **같은 규칙**이다.
    // ★ `gdrive_mirrored_at` 은 **남긴다** (2026-09-17, Fable 6차 FAIL).
    //   화면의 «Drive 사본 없음» 태그는 `!gdrive_mirror_id && !!gdrive_mirrored_at` 으로 판정한다
    //   (`routes/projects.js` 3곳). 여기서 `mirrored_at` 까지 지우면 그 식이 **영영 false** 가 되어
    //   사용자는 사본이 사라진 것을 **알 수 없다** — 침묵이다.
    //   운영 실측: 그 조건에 걸리는 행이 **0건**. 태그는 만들어진 날부터 한 번도 뜬 적이 없었다.
    //   ★ 여기(Drive 쪽에서 지워진 것)와 `driveMirrorRecall`(우리가 의도해서 거둔 것)은 **다르다.**
    //     회수는 "미러 대상이 아니게 됐다" 이므로 `mirrored_at` 도 지우는 것이 맞고,
    //     여기는 "있었는데 없어졌다" 이므로 그 흔적을 남겨야 화면이 말할 수 있다.
    await File.update(
      { gdrive_mirror_id: null, gdrive_mirror_url: null },
      { where: { business_id: businessId, gdrive_mirror_id: local.gdrive_mirror_id }, paranoid: false },
    );
    await local.reload({ paranoid: false });
    await log(businessId, {
      gdrive_file_id: driveId, file_id: local.id, action: 'unmirror',
      detail: { note: 'Drive 사본이 삭제됨 — PlanQ 원본은 보존, 자동 재미러 안 함' },
    });
    return { action: 'unmirror' };
  }

  // ── 이름 변경 ──
  const patch = {};
  if (f.name && f.name !== local.file_name) patch.file_name = f.name;

  // ── 이동 (부모 폴더 변경) — 매핑을 아는 폴더로만. 모르면 건드리지 않는다(루트로 쓸어버리면 사고) ──
  if (Array.isArray(f.parents) && f.parents.length) {
    const { known, folderId } = await mapParentFolder(businessId, f.parents);
    if (known && folderId !== local.folder_id) patch.folder_id = folderId;
  }

  // ── 내용 수정 — Drive 가 정본일 때만. PlanQ 정본은 로컬이 진짜라 덮어쓰지 않는다 ──
  //   ★ Drive 의 md5 는 `drive_md5` 에 둔다. `content_hash` 는 **sha256 전용**이라
  //     여기에 넣으면 우리 dedup 축이 오염된다(2026-08-29 운영 3행 실측 → 마이그레이션에서 이전).
  if (driveIsMaster && f.md5Checksum && f.md5Checksum !== local.drive_md5) {
    patch.drive_md5 = f.md5Checksum;
    if (f.size) patch.file_size = Number(f.size);
  }

  // ── 미러 사본의 내용 수정 (2026-11-18) — 아는 md5 와 다르면 새 바이트 + 옛 판. 같으면(에코) 아무것도 안 한다.
  let edited = false;
  if (isMirrorRowOf(local, driveId) && !local.deleted_at) {
    await mirrorSync.clearHeldIfRestored(local, f);
    if (f.md5Checksum) {
      const known = await mirrorSync.knownMd5(local);
      if (!known) {
        await log(businessId, { gdrive_file_id: driveId, file_id: local.id, action: 'skip', reason: 'local_missing' });
      } else {
        const r = await mirrorSync.applyMirrorEdit(businessId, local, f, mctx, known);
        edited = r.action === 'content';
      }
    }
  }

  if (Object.keys(patch).length === 0) {
    if (edited) return { action: 'content' };
    // ③ 에코 흡수 지점 — 우리가 만든 변경이 되돌아오면 여기서 조용히 끝난다.
    await log(businessId, { gdrive_file_id: driveId, file_id: local.id, action: 'skip', reason: 'no_change' });
    return { action: 'skip', reason: 'no_change' };
  }
  await local.update(patch);
  const action = patch.file_name ? 'rename' : (patch.folder_id !== undefined ? 'move' : 'content');
  await log(businessId, { gdrive_file_id: driveId, file_id: local.id, action, detail: patch });
  return { action };
}

/** 변경 목록을 순서대로 적용하고 집계를 돌려준다. 개별 실패가 전체를 막지 않는다. */
async function applyChanges(businessId, changes, ctx = null) {
  const summary = { applied: 0, skipped: 0, failed: 0, byAction: {}, blocked: false };
  // 조상 걷기 캐시는 **배치 1회 동안만** 공유한다(폴더는 움직인다).
  const runCtx = ctx ? { ...ctx, cache: newCache() } : null;
  // 미러 지움·고침의 한 번 몫(내려받기 한도·알림 묶음) — ctx 유무와 무관하게 늘 만든다
  const mctx = mirrorSync.newRunCtx(businessId, ctx && ctx.drive);
  for (const c of changes || []) {
    try {
      const r = await applyChange(businessId, c, runCtx, mctx);
      if (r.action === 'skip') summary.skipped += 1; else summary.applied += 1;
      summary.byAction[r.action] = (summary.byAction[r.action] || 0) + 1;
      // 저장공간이 찼으면 남은 건을 계속 시도하지 않는다 (외부 API·디스크 낭비 차단)
      if (r.blocked) { summary.blocked = true; break; }
    } catch (e) {
      summary.failed += 1;
      console.warn('[gdriveApply] 적용 실패', c?.fileId, e.message);
      await log(businessId, { gdrive_file_id: c?.fileId, action: 'skip', reason: 'error', detail: { message: String(e.message).slice(0, 200) } });
    }
  }
  await mirrorSync.flushNotices(mctx);   // 올린 사람·대표에게 앱 안 알림 — 사람마다 한 장
  return summary;
}

/**
 * 역방향 적용에 넘길 컨텍스트. 인제스트 활성 여부는 **저장된 scope 에서 읽기 시점 파생**한다
 * (googleScopes 불변식 ③). 전체 권한이 없으면 canIngest=false 로 내려가고,
 * 적용 엔진이 `skip/ingest_scope_missing` 을 남겨 **정상 대기**임을 알 수 있게 한다.
 */
function buildApplyCtx(drive, token) {
  const { hasDriveFull } = require('./googleScopes');
  return {
    drive,
    businessId: token.business_id,
    rootFolderId: token.root_folder_id || null,
    uploaderId: token.connected_by || null,
    canIngest: hasDriveFull(token.scope) && !!token.root_folder_id && !!token.connected_by,
  };
}

module.exports = { applyChanges, applyChange, findLocal, buildApplyCtx };
