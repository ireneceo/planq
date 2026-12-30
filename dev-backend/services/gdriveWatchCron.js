// services/gdriveWatchCron.js — Drive watch 채널 갱신 + 공백 backstop (#379 B1-2)
//
// 왜 필요한가: Google Drive 의 push 채널은 **약 1주 뒤 만료**된다. 갱신하는 곳이 없으면
//   배포 직후엔 잘 되다가 **일주일 뒤 조용히 멈춘다.** 에러도 안 난다 — 그냥 알림이 안 온다.
//   "동기화가 언제부턴가 안 돼요" 는 이렇게 만들어진다.
//
// ★ 커서 부트스트랩 함정 (memory feedback_sync_cursor_bootstrap_swallows):
//   채널이 죽어 있던 동안의 변경은 push 로 영영 안 온다. 그래서 갱신할 때 **커서로 한 번 훑어
//   밀린 변경을 적용**한다. "증분 0건" 은 정상이 아니라 커서가 지나갔다는 신호일 수 있다 —
//   0건이어도 로그를 남겨 나중에 구분할 수 있게 한다.
const { BusinessCloudToken } = require('../models');
const { Op } = require('sequelize');
const gdrive = require('./gdrive');
const { appUrl } = require('../utils/appUrl');

const INTERVAL_MS = 30 * 60 * 1000;          // 30분마다 점검
const RENEW_BEFORE_MS = 24 * 60 * 60 * 1000; // 만료 24시간 전에 미리 갱신

async function catchUp(token, drive) {
  // 채널 공백 동안 밀린 변경을 커서로 훑는다. push 가 못 준 것을 여기서 줍는다.
  // ★ 2026-11-18 (§4.3 D-1) — 웹훅과 **같은 줄**(gdriveSyncRun)에서 돌고, 커서는 적용이 끝난 뒤 저장한다.
  const r = await require('./gdriveSyncRun').runChanges(token.business_id, { drive });
  await token.reload().catch(() => null);
  return r;
}

async function runGdriveWatchCron() {
  const soon = new Date(Date.now() + RENEW_BEFORE_MS);
  // ★ 채널이 **없는** 연동도 대상이다. `startChangesWatch` 는 수동 엔드포인트(/watch/start)에서만
  //   불리고 OAuth 연결 콜백은 채널을 열지 않는다 — 즉 사용자가 Drive 를 연결해도
  //   **아무도 감시하지 않아 역방향 동기화가 시작조차 안 된다.** 크론이 그 자리를 메운다.
  // 지운 워크스페이스(유예 중)는 감시 채널을 열거나 갱신하지 않는다(WORKSPACE_DELETION ⑦)
  const rows = await require('./workspaceAlive').filterAliveRows(await BusinessCloudToken.findAll({
    where: {
      provider: 'gdrive',
      [Op.or]: [
        { watch_channel_id: null },                                   // 아직 한 번도 안 열림
        { watch_expires_at: null },                                   // 만료 시각 불명 — 갱신해 확정
        { watch_expires_at: { [Op.lt]: soon } },                      // 곧 만료
      ],
    },
  }));
  const out = { checked: rows.length, opened: 0, renewed: 0, caught: 0, failed: 0 };
  for (const token of rows) {
    try {
      const drive = await gdrive.getDriveClient(token);
      // ① 공백 동안 밀린 변경 먼저 — 채널을 새로 열면 옛 커서가 의미를 잃을 수 있다
      const c = await catchUp(token, drive);
      if (c.scanned > 0) out.caught += c.scanned;
      // "0건" 도 남긴다 — 정상인지 커서가 지나간 것인지 나중에 구분하려면 기록이 있어야 한다
      console.log(`[gdrive-watch] biz${token.business_id} catchUp scanned=${c.scanned}`
        + (c.applied ? ` applied=${c.applied.applied} skipped=${c.applied.skipped}` : ''));
      // ② 옛 채널 정리 후 재개설
      if (token.watch_channel_id && token.watch_resource_id) {
        await gdrive.stopChannel(drive, { channelId: token.watch_channel_id, resourceId: token.watch_resource_id }).catch(() => null);
      }
      // ★ 규약은 { channelId, webhookUrl, tokenHint } 다 (routes/cloud.js:195 와 동일).
      //   { businessId } 를 넘기면 channelId 가 undefined 라 구글이 거부한다 — 조용히 안 열린다.
      const crypto = require('crypto');
      const channelId = crypto.randomUUID();
      const webhookUrl = `${appUrl()}/api/cloud/webhook/gdrive`;
      const tokenHint = crypto.createHmac('sha256', process.env.JWT_SECRET).update(`biz:${token.business_id}`).digest('hex').slice(0, 32);
      const wasOpen = !!token.watch_channel_id;
      const { channel, startPageToken } = await gdrive.startChangesWatch(drive, { channelId, webhookUrl, tokenHint });
      await token.update({
        watch_channel_id: channel.id,
        watch_resource_id: channel.resourceId,
        watch_expires_at: channel.expiration ? new Date(Number(channel.expiration)) : null,
        // ★ 이미 커서가 있으면 그대로 둔다(2026-11-18) — 새 시작 토큰으로 덮으면 catchUp 과 채널 개설 사이의
        //   변경(지움·고침)을 건너뛴다. 커서가 없을 때(첫 연결)만 시작 토큰을 쓴다.
        watch_page_token: token.watch_page_token || startPageToken,
      });
      if (wasOpen) out.renewed += 1; else out.opened += 1;
    } catch (e) {
      out.failed += 1;
      console.warn(`[gdrive-watch] biz${token.business_id} 갱신 실패`, e.message);
      await gdrive.recordTokenError(token, e).catch(() => null);
    }
  }
  if (out.checked > 0) console.log('[gdrive-watch]', JSON.stringify(out));
  // 웹훅은 빠지거나 목록보다 먼저 온다(2026-12-30 Fable 실측 — 변경 3건이 9분 넘게 커서 뒤에 남아 있었다).
  //   갱신 대상이 아니어도 틱마다 커서로 한 번 훑는다. 밀린 것이 없으면 목록 읽기 한 번이 전부다.
  try {
    const done = new Set(rows.map((r) => r.id));
    const rest = await require('./workspaceAlive').filterAliveRows(await BusinessCloudToken.findAll({
      where: { provider: 'gdrive', watch_page_token: { [Op.ne]: null } },
    }));
    for (const t of rest.filter((r) => !done.has(r.id))) {
      try {
        const r = await require('./gdriveSyncRun').runChanges(t.business_id);
        if (r.scanned > 0) { out.caught += r.scanned; console.log(`[gdrive-sweep] biz${t.business_id} scanned=${r.scanned}`, JSON.stringify(r.applied && r.applied.byAction)); }
      } catch (e) {
        console.warn(`[gdrive-sweep] biz${t.business_id}`, e.message);
        // 연결이 정말 죽었을 때만 화면에 알린다 — 잠깐의 네트워크 오류로 «연동 끊김» 을 띄우지 않는다
        if (gdrive.isAuthDead(e)) await gdrive.recordTokenError(t, e).catch(() => null);
      }
    }
  } catch (e) { console.warn('[gdrive-sweep]', e.message); }
  // §4.3 D-2 — 내려받기에 실패한 Drive 고침·휴지통 반영에 실패한 지움을 다시 시도한다(워크스페이스당 틱마다 20건).
  try {
    const { File } = require('../models');
    const bizIds = (await File.findAll({
      where: { drive_sync_issue: { [Op.in]: require('./gdriveSyncRun').RETRY_ISSUES }, deleted_at: null },
      attributes: ['business_id'], group: ['business_id'], raw: true,
    })).map((r) => r.business_id);
    const alive = await require('./workspaceAlive').filterAliveRows(
      await BusinessCloudToken.findAll({ where: { provider: 'gdrive', business_id: { [Op.in]: bizIds.length ? bizIds : [0] } } }),
    );
    for (const t of alive) {
      const r = await require('./gdriveSyncRun').retryFailed(t.business_id).catch((e) => ({ error: e.message }));
      console.log(`[gdrive-retry] biz${t.business_id}`, JSON.stringify(r));
    }
  } catch (e) { console.warn('[gdrive-retry]', e.message); }
  return out;
}

function initGdriveWatchCron() {
  // 기동 직후 한 번 — 서버가 죽어 있던 동안 만료됐을 수 있다.
  setTimeout(() => { runGdriveWatchCron().catch((e) => console.warn('[gdrive-watch] init', e.message)); }, 60 * 1000);
  setInterval(() => { runGdriveWatchCron().catch((e) => console.warn('[gdrive-watch]', e.message)); }, INTERVAL_MS);
}

module.exports = { initGdriveWatchCron, runGdriveWatchCron };
