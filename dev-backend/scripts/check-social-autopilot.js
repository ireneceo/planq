// SNS 통합 자동 운영 회귀 하니스 (docs/SNS_AUTOPILOT_DESIGN.md §8 1~11 — 서버 몫).
//   로컬 가짜 공급자(127.0.0.1 임의 포트)를 띄우고 setHostsForTest 로 주소를 돌린 뒤 socialSender.tick·testSend·youtubeUpload.followUp 을 직접 부른다.
//   ★ 진짜 구글·Meta·LinkedIn 은 부르지 않는다. 관리자 알림은 이 프로세스 안에서 가로채 센다(메일·푸시 안 나감).
//   시험 행은 «[확인용]» 계정·게시물·영상 요청 — 끝나면 지운다. dev 의 다른 게시물을 건드리지 않게 계정은 시나리오마다 새로 만들고
//   백필은 [확인용] 영상으로 좁힌다(socialBackfill 의 시험 전용 범위 · 운영에서는 무시).
//   item 11 의 HTTP 403 은 떠 있는 dev 백엔드(3003)로 · 비밀값 원문 검사는 health-check --category=secrets 가 따로.
//
//   사용: cd dev-backend && node scripts/check-social-autopilot.js [--control]
//     --control = 양성 대조(item 3): 분류를 일부러 'retry' 로 바꿔 «중복 없음» 검사가 FAIL 하는지 본다(그 항목이 FAIL 이면 대조 성공 = exit 0).
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
process.env.SOCIAL_PUBLISH_ENABLED = '1';
process.env.SOCIAL_YOUTUBE_CLIENT_ID = process.env.SOCIAL_YOUTUBE_CLIENT_ID || 'chk-client';
process.env.SOCIAL_YOUTUBE_CLIENT_SECRET = process.env.SOCIAL_YOUTUBE_CLIENT_SECRET || 'chk-secret';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Op } = require('sequelize');

const CONTROL = process.argv.includes('--control');
const M = require('../models');
const { sequelize } = require('../config/database');
const { encrypt } = require('../services/encryption');
const providers = require('../services/social/socialProviders');
const { SocialApiError } = require('../services/social/socialHttp');
const retry = require('../services/social/socialRetry');
const adapters = require('../services/social/adapters');
const sender = require('../services/social/socialSender');
const T = require('../services/social/socialTransition');
const YU = require('../services/video/youtubeUpload');
const MV = require('../services/video/marketingVideo');
const VT = require('../services/video/videoTransition');
const backfill = require('../services/social/socialBackfill');
const { channelOf } = require('../services/social/channels');
const { toHashtags } = require('../services/social/hashtags');

const TAG = '[확인용]';
const ADMIN_ID = 14;
const results = [];
const notes = [];
const consoleOut = [];
function ok(item, name, cond, detail) { results.push({ item, name, pass: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'} [${item}] ${name}${detail !== undefined ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`); }

// 관리자 알림 가로채기(메일·푸시 안 나감) — socialNotify 가 부를 때마다 require 로 꺼내므로 내보낸 함수를 바꾸면 된다
require('../services/platformNotify').notifyPlatformAdmins = async (o) => { notes.push(o); return { sent: 0 }; };
// 로그 문자열 수집(세션 주소가 새지 않는지)
for (const k of ['log', 'warn', 'error']) { const orig = console[k]; console[k] = (...a) => { consoleOut.push(a.map(String).join(' ')); orig(...a); }; }

// ── 가짜 공급자 ─────────────────────────────────────────────
const hits = {};
const plan = {};          // key → [동작…] (숫자 = 그 HTTP 오류 · 'destroy' = 연결 끊기 · 'invalid_grant' · 'ok')
const ytStatus = {};      // 영상 id → {uploadStatus, privacyStatus} (없으면 항목 없음 아님 — 'uploaded' 처리 중)
const seenAuth = [];
let seq = 0;
let PORT = 0;
const take = (key) => { hits[key] = (hits[key] || 0) + 1; const q = plan[key]; return q && q.length ? q.shift() : 'ok'; };
function send(res, status, json, headers = {}) { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }); res.end(json === undefined ? '' : JSON.stringify(json)); }
function fail(res, act) {
  if (act === 'destroy') { res.socket.destroy(); return true; }
  if (act === 'invalid_grant') { send(res, 400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }); return true; }
  if (typeof act === 'number') { send(res, act, { error: { message: `fake_${act}` } }, act === 429 ? { 'Retry-After': '120' } : {}); return true; }
  return false;
}
const server = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const u = new URL(req.url, 'http://x');
    const p = u.pathname;
    const m = req.method;
    if (req.headers.authorization) seenAuth.push({ path: p, auth: req.headers.authorization });
    let k;
    // Threads
    if (m === 'POST' && /^\/th\/v1\.0\/[^/]+\/threads$/.test(p)) { if (fail(res, take(k = 'threads:container'))) return; return send(res, 200, { id: `thc${++seq}` }); }
    if (m === 'POST' && /^\/th\/v1\.0\/[^/]+\/threads_publish$/.test(p)) { if (fail(res, take(k = 'threads:publish'))) return; return send(res, 200, { id: `thp${++seq}` }); }
    if (m === 'GET' && /^\/th\/v1\.0\/thc/.test(p)) { if (fail(res, take('threads:status'))) return; return send(res, 200, { status: 'FINISHED' }); }
    if (m === 'GET' && /^\/th\/v1\.0\/thp/.test(p)) return send(res, 200, { permalink: `https://www.threads.net/@planq/post/${p.split('/').pop()}` });
    // Facebook
    if (m === 'POST' && /^\/fb\/v27\.0\/[^/]+\/feed$/.test(p)) { if (fail(res, take('facebook:feed'))) return; return send(res, 200, { id: `fb_${++seq}` }); }
    // LinkedIn
    if (m === 'POST' && p === '/la/rest/posts') { if (fail(res, take('linkedin:post'))) return; return send(res, 201, {}, { 'x-restli-id': `urn:li:share:${++seq}` }); }
    // Google
    if (m === 'POST' && p === '/gt/token') { if (fail(res, take('google:token'))) return; return send(res, 200, { access_token: `ya29.fresh${++seq}`, expires_in: 3599, token_type: 'Bearer' }); }
    if (m === 'POST' && p === '/ga/upload/youtube/v3/videos') {
      if (fail(res, take('yt:init'))) return;
      const sid = ++seq;
      return send(res, 200, {}, { Location: `http://127.0.0.1:${PORT}/ga/upload/session/s${sid}?uploadType=resumable&upload_id=UPSECRET${sid}` });
    }
    if (m === 'PUT' && p.startsWith('/ga/upload/session/')) {
      const r = /bytes (\d+)-(\d+)\/(\d+)/.exec(req.headers['content-range'] || '');
      const end = r ? Number(r[2]) : -1;
      const total = r ? Number(r[3]) : 0;
      if (end + 1 < total) { if (fail(res, take('yt:put'))) return; return send(res, 308, undefined, { Range: `bytes=0-${end}` }); }
      if (fail(res, take('yt:commit'))) return;
      const id = `chkV${String(++seq).padStart(7, '0')}`;
      return send(res, 201, { id, kind: 'youtube#video' });
    }
    if (m === 'GET' && p === '/ga/youtube/v3/videos') {
      take('yt:status');
      const id = u.searchParams.get('id');
      const s = ytStatus[id];
      if (s === 'none') return send(res, 200, { items: [] });
      return send(res, 200, { items: [{ id, status: s || { uploadStatus: 'uploaded', privacyStatus: 'public' } }] });
    }
    return send(res, 404, { error: { message: 'no_route' } });
  });
});

// ── 픽스처 ─────────────────────────────────────────────
const made = { accounts: [], posts: [], projects: [], versions: [] };
let ART = null;
let FILE_REL = null;
let origSettings = null;
let META = null;

async function setReady(over, quota) {
  const ps = await M.PlatformSetting.findOne({ order: [['id', 'ASC']] });
  const cur = ps.social_ready && typeof ps.social_ready === 'object' ? ps.social_ready : {};
  await ps.update({ social_ready: { ...cur, ...over }, ...(quota ? { social_daily_quota: quota } : {}) });
}
// 2026-12-13 준비됨 = 자리(provider × lang) 모양 {threads:{ko,en}} — 옛 불리언도 ko 로 읽는다(socialSettings.normalizeReady 와 같은 규칙)
async function readyOf(provider) { const ps = await M.PlatformSetting.findOne({ order: [['id', 'ASC']] }); const v = ps.social_ready && ps.social_ready[provider]; return v === true || !!(v && v.ko === true); }

/** 그 provider 의 시험 계정을 모두 끄고 새 계정 하나 */
async function freshAccount(provider, { refresh = null, expiresAt = null } = {}) {
  await M.SocialAccount.update({ status: 'revoked' }, { where: { id: made.accounts, provider } });
  const a = await M.SocialAccount.create({
    provider, external_id: `${TAG}${provider}-${crypto.randomBytes(4).toString('hex')}`, display_name: `${TAG} ${provider}`,
    access_token_enc: encrypt(`tok-old-${provider}`), refresh_token_enc: refresh ? encrypt(refresh) : null, token_expires_at: expiresAt, status: 'active', connected_by: ADMIN_ID, connected_at: new Date(),
  });
  made.accounts.push(a.id);
  return a;
}
async function revokeAll() { if (made.accounts.length) await M.SocialAccount.update({ status: 'revoked' }, { where: { id: made.accounts } }); }

async function textPost(provider, account) {
  const p = await M.SocialPost.create({ article_id: ART, provider, account_id: account.id, kind: 'text', angle: 1000 + made.posts.length, body: `${TAG} 시험 본문 ${made.posts.length}`, status: 'approved', approved_by: ADMIN_ID, approved_at: new Date(Date.now() - 60_000 + made.posts.length), created_by: ADMIN_ID });
  made.posts.push(p.id);
  return p;
}
const reload = (id) => M.SocialPost.findByPk(id);
const tickOpts = { adapter: { pollMs: 0, pollMax: 2, chunkBytes: 256 * 1024 }, followUp: { seo: false } };
const tick = () => sender.tick(tickOpts);
async function due(id) { await M.SocialPost.update({ next_attempt_at: new Date(Date.now() - 1000) }, { where: { id } }); }

async function project(variant, label) {
  const p = await M.VideoProject.create({ title: `${TAG} ${label}`, mode: 'instruction', brief: `${TAG} 시험`, status: 'awaiting_link', variant, aspects: ['landscape', 'portrait'], youtube_meta: META, created_by: ADMIN_ID });
  const v = await M.VideoVersion.create({ project_id: p.id, version_no: 1, script: { title: TAG }, source: 'human', status: 'rendered', approved_by: ADMIN_ID, approved_at: new Date(), outputs: [{ aspect: 'portrait', file: FILE_REL, bytes: 1, seconds: 20 }, { aspect: 'landscape', file: FILE_REL, bytes: 1, seconds: 20 }] });
  await p.update({ approved_version_id: v.id, current_version_id: v.id });
  made.projects.push(p.id); made.versions.push(v.id);
  return p;
}
async function track() {
  const ps = await M.SocialPost.findAll({ where: { [Op.or]: [{ video_project_id: made.projects }, { account_id: made.accounts }] }, attributes: ['id'] });
  const mvs = await M.MarketingVideo.findAll({ where: { video_project_id: made.projects }, attributes: ['id'] });
  const viaMv = mvs.length ? await M.SocialPost.findAll({ where: { marketing_video_id: mvs.map((x) => x.id) }, attributes: ['id'] }) : [];
  for (const x of [...ps, ...viaMv]) if (!made.posts.includes(x.id)) made.posts.push(x.id);
}
async function unpublish(projectId) {
  await sequelize.transaction(async (t) => {
    const row = await VT.lockProject(projectId, t);
    await MV.unpublishInTx(row.id, ADMIN_ID, t);
    await VT.move(row, 'awaiting_link', { userId: ADMIN_ID, reason: 'unpublish', patch: { youtube_url: null, youtube_video_id: null } }, t);
  });
}

// ── 항목 ─────────────────────────────────────────────
function item1() {
  const pre = { threads: 'container', instagram: 'container', facebook: 'refresh', linkedin: 'image_init', youtube: 'yt_init' };
  const commit = { threads: 'publish', instagram: 'publish', facebook: 'feed', linkedin: 'post', youtube: 'yt_commit' };
  let n = 0; let bad = [];
  for (const prov of Object.keys(pre)) {
    const a = adapters[prov];
    const cases = [
      [new SocialApiError('fake_503', { status: 503, step: pre[prov] }), 'retry'],
      [new SocialApiError('fake_400', { status: 400, step: pre[prov] }), 'final'],
      [new SocialApiError('timeout', { step: commit[prov] }), 'unknown'],
      [new SocialApiError('fake_400', { status: 400, step: commit[prov] }), 'final'],
      [new SocialApiError('fake_429', { status: 429, step: commit[prov] }), 'retry'],
    ];
    for (const [e, want] of cases) { n += 1; const got = retry.classify(e, a); if (got !== want) bad.push(`${prov}/${e.step}/${e.status || e.message}: ${got}≠${want}`); }
  }
  ok(1, `분류표 어댑터 5 × 5칸 = ${n}칸`, !bad.length, bad.length ? bad : `${n}/${n} 일치`);
  const extra = [
    [new SocialApiError('x', { status: 401, tokenInvalid: true, step: 'publish' }), adapters.threads, 'final'],
    [new SocialApiError('too_long', { step: 'compose' }), adapters.youtube, 'final'],
    [new SocialApiError('no_post_id', { status: 201, step: 'post' }), adapters.linkedin, 'unknown'],
    [new SocialApiError('network: fetch failed', { step: 'yt_put' }), adapters.youtube, 'retry'],
    [new SocialApiError('container_error: x', { step: 'status' }), adapters.threads, 'retry'],
    [new SocialApiError('video_processing_failed', { step: 'video_status' }), adapters.linkedin, 'final'],
    [new Error('boom'), adapters.threads, 'unknown'],
    // 2026-12-19 운영 실측 — 유튜브 채널 업로드 횟수 한도는 400 uploadLimitExceeded 로 온다(재시도) · 400 다른 이유는 그대로 final(대조)
    [new SocialApiError('x', { status: 400, step: 'yt_init', providerError: 'uploadLimitExceeded' }), adapters.youtube, 'retry'],
    [new SocialApiError('x', { status: 400, step: 'yt_init', providerError: 'invalidTitle' }), adapters.youtube, 'final'],
  ];
  const bad2 = extra.filter(([e, a, w]) => retry.classify(e, a) !== w).map(([e, , w]) => `${e.step}/${e.message}≠${w}`);
  ok(1, '덧칸 9(토큰 무효·compose·no_post_id·앞 단계 네트워크·컨테이너 오류·처리 실패·우리 코드 오류·유튜브 400 한도·400 다른 이유)', !bad2.length, bad2.length ? bad2 : '9/9');
  const ra = retry.nextAttemptAt(0, { retryAfter: 7200 }, new Date(0)).getTime();
  ok(1, '간격 10분·1시간·6시간 · Retry-After 가 길면 그것', retry.nextAttemptAt(0, null, new Date(0)).getTime() === 600_000 && retry.nextAttemptAt(1, null, new Date(0)).getTime() === 3_600_000 && retry.nextAttemptAt(2, null, new Date(0)).getTime() === 21_600_000 && ra === 7_200_000, { ra });
}

async function item2() {
  const nStart = notes.length;
  const acc = await freshAccount('threads');
  const p = await textPost('threads', acc);
  plan['threads:container'] = [503, 503];
  const pub0 = hits['threads:publish'] || 0;
  await tick(); let r = await reload(p.id);
  const s1 = `${r.status}/${r.attempt_count}`;
  await due(p.id); await tick(); r = await reload(p.id);
  const s2 = `${r.status}/${r.attempt_count}`;
  await due(p.id); await tick(); r = await reload(p.id);
  const used = await M.SocialPost.count({ where: { account_id: acc.id, sending_at: { [Op.gte]: sender.kstMidnight() }, status: ['sending', 'sent', 'failed'] } });
  ok(2, '앞 단계 503 두 번 뒤 성공 → sent · 확정 호출 1번 · attempt_count 2 · 하루 몫 1', r.status === 'sent' && (hits['threads:publish'] - pub0) === 1 && r.attempt_count === 2 && used === 1, { s1, s2, final: r.status, publish_calls: hits['threads:publish'] - pub0, attempt_count: r.attempt_count, quota_used: used });
  const log = await M.SocialPostLog.count({ where: { post_id: p.id, action: 'retry_scheduled' } });
  const n0 = notes.length;
  ok(2, '재시도 예약은 원장에만(알림 0)', log === 2 && notes.length === nStart, { retry_scheduled_logs: log, alerts: notes.length - nStart });
  // 3번 소진
  const acc2 = await freshAccount('threads');
  const q = await textPost('threads', acc2);
  plan['threads:container'] = [503, 503, 503, 503];
  for (let i = 0; i < 4; i += 1) { await due(q.id); await tick(); }
  const z = await reload(q.id);
  const alert = notes.slice(n0).filter((x) => /게시 실패/.test(x.title) && /retry_exhausted/.test(x.body));
  ok(2, '3번 소진 → failed retry_exhausted + 알림 1', z.status === 'failed' && /^retry_exhausted/.test(z.error_message) && z.attempt_count === 3 && alert.length === 1, { status: z.status, error: z.error_message, attempt_count: z.attempt_count, alerts: alert.length });
}

async function item3() {
  const acc = await freshAccount('threads');
  const p = await textPost('threads', acc);
  const origClassify = retry.classify;
  if (CONTROL) retry.classify = () => 'retry';
  try {
    const pub0 = hits['threads:publish'] || 0;
    plan['threads:publish'] = ['destroy'];
    await tick();
    const r = await reload(p.id);
    for (let i = 0; i < 10; i += 1) { await due(p.id); await tick(); }
    const r2 = await reload(p.id);
    const calls = (hits['threads:publish'] || 0) - pub0;
    ok(3, `확정 단계 끊김 → failed result_unknown · tick 10번 뒤 확정 호출 그대로 1${CONTROL ? ' (양성 대조: 분류=retry)' : ''}`, /^result_unknown/.test(r.error_message || '') && r2.status === 'failed' && calls === 1, { first: `${r.status}/${r.error_message}`, after10: r2.status, publish_calls: calls });
  } finally { retry.classify = origClassify; }
}

async function item4() {
  await revokeAll();
  const acc = await freshAccount('youtube', { refresh: 'rt-chk-1', expiresAt: new Date(Date.now() - 60_000) });
  const p = await project('short', '유튜브 올리기 A');
  const dry = await YU.uploadProjects({ project_ids: [p.id], privacy: 'public' }, ADMIN_ID, { dry: true });
  ok(4, 'youtube-upload dry — 채널 이름·편수·하루 6편·마지막 날', dry.count === 1 && dry.channel.display_name === acc.display_name && dry.daily_quota === 6 && /^\d{4}-\d{2}-\d{2}$/.test(dry.last_date), { count: dry.count, channel: dry.channel, daily_quota: dry.daily_quota, last_date: dry.last_date, ready: dry.ready });
  const up = await YU.uploadProjects({ project_ids: [p.id], privacy: 'public' }, ADMIN_ID);
  const again = await YU.uploadProjects({ project_ids: [p.id], privacy: 'public' }, ADMIN_ID, { dry: true });
  ok(4, '같은 요청 두 번 줄 세우기 금지(already_queued)', up.count === 1 && again.rows[0].error === 'already_queued', { first: up.rows[0], second: again.rows[0] });
  await track();
  await setReady({ youtube: true });
  const h0 = { ...hits };
  const d = (k) => (hits[k] || 0) - (h0[k] || 0);
  await tick();
  const post = await M.SocialPost.findOne({ where: { video_project_id: p.id, provider: 'youtube' } });
  const freshAuth = seenAuth.filter((x) => x.path.startsWith('/ga/upload/session/')).every((x) => /ya29\.fresh/.test(x.auth));
  ok(4, '308 조각 3개 → 201 → sent(쇼츠 주소)', post.status === 'sent' && d('yt:put') === 3 && d('yt:commit') === 1 && /youtube\.com\/shorts\//.test(post.external_url || ''), { status: post.status, puts_308: d('yt:put'), commit: d('yt:commit'), url: post.external_url, error: post.error_message });
  ok(4, '갱신 토큰으로 접근 토큰 갱신 1번 · 조각에 새 토큰', d('google:token') === 1 && freshAuth, { token_calls: d('google:token'), fresh_on_put: freshAuth });
  const logs = await M.SocialPostLog.findAll({ where: { post_id: post.id } });
  const audits = await M.AuditLog.findAll({ where: { target_type: 'social_post', target_id: post.id } });
  const blob = JSON.stringify(logs) + JSON.stringify(audits) + consoleOut.join('\n');
  ok(4, '세션 주소가 원장·감사·로그 문자열에 없음', !/UPSECRET|\/upload\/session\//.test(blob), { logs: logs.length, audits: audits.length, console_lines: consoleOut.length });
  // invalid_grant → 계정 expired
  const acc2 = await freshAccount('youtube', { refresh: 'rt-chk-dead', expiresAt: new Date(Date.now() - 60_000) });
  const c = await project('explainer', '유튜브 토큰 무효 C');
  await YU.uploadProjects({ project_ids: [c.id] }, ADMIN_ID);
  await track();
  plan['google:token'] = ['invalid_grant'];
  await tick();
  const cp = await M.SocialPost.findOne({ where: { video_project_id: c.id, provider: 'youtube' } });
  await acc2.reload();
  ok(4, 'invalid_grant → 계정 expired · 게시물 failed(final)', acc2.status === 'expired' && cp.status === 'failed' && !/^result_unknown|^retry/.test(cp.error_message || ''), { account: acc2.status, post: `${cp.status}/${cp.error_message}` });
  return { acc, p, post };
}

async function item5(ctx) {
  await revokeAll();
  await M.SocialAccount.update({ status: 'active' }, { where: { id: ctx.acc.id } });
  const post = ctx.post;
  ytStatus[post.external_post_id] = { uploadStatus: 'processed', privacyStatus: 'public' };
  const pubAudit0 = await M.AuditLog.count({ where: { action: 'video.publish', target_id: ctx.p.id } });
  await Promise.all([YU.followUp({ seo: false }), YU.followUp({ seo: false })]);
  await track();
  const proj = await M.VideoProject.findByPk(ctx.p.id);
  const mvs = await M.MarketingVideo.findAll({ where: { video_project_id: ctx.p.id } });
  const pubAudit = (await M.AuditLog.count({ where: { action: 'video.publish', target_id: ctx.p.id } })) - pubAudit0;
  const yp = await reload(post.id);
  const chans = mvs.length ? await M.SocialPost.count({ where: { marketing_video_id: mvs[0].id, provider: { [Op.ne]: 'youtube' } } }) : 0;
  ok(5, 'processed+public → 발행 1번(동시 2번 불러도) · 요청 published · 채널 게시물 · 게시물에 marketing_video_id', proj.status === 'published' && mvs.length === 1 && pubAudit === 1 && yp.media.yt.publish_state === 'done' && yp.marketing_video_id === mvs[0].id && chans === 4, { project: proj.status, marketing_videos: mvs.length, publish_audits: pubAudit, publish_state: yp.media.yt.publish_state, marketing_video_id: yp.marketing_video_id, channel_posts: chans });
  // 발행 취소 뒤 followUp → 다시 발행 안 함
  await unpublish(ctx.p.id);
  const f = await YU.followUp({ seo: false });
  const proj2 = await M.VideoProject.findByPk(ctx.p.id);
  const pubAudit2 = (await M.AuditLog.count({ where: { action: 'video.publish', target_id: ctx.p.id } })) - pubAudit0;
  ok(5, '발행 취소 뒤 followUp → 다시 발행 안 함', proj2.status === 'awaiting_link' && pubAudit2 === 1, { project: proj2.status, publish_audits: pubAudit2, follow: f });
  // private → 발행 0 + locked_private + 알림 1
  const b = await project('short', '유튜브 비공개 잠김 B');
  await YU.uploadProjects({ project_ids: [b.id] }, ADMIN_ID);
  await track();
  await tick();
  const bp = await M.SocialPost.findOne({ where: { video_project_id: b.id, provider: 'youtube' } });
  ytStatus[bp.external_post_id] = { uploadStatus: 'processed', privacyStatus: 'private' };
  const n0 = notes.length;
  await YU.followUp({ seo: false });
  await YU.followUp({ seo: false });
  await bp.reload();
  const bproj = await M.VideoProject.findByPk(b.id);
  const alerts = notes.slice(n0).filter((x) => /비공개로 잠갔/.test(x.title));
  ok(5, 'private → 발행 0 · locked_private · 알림 1(두 번 불러도)', bproj.status === 'awaiting_link' && bp.media.yt.publish_state === 'locked_private' && alerts.length === 1, { project: bproj.status, publish_state: bp.media.yt.publish_state, alerts: alerts.length });
}

async function item6() {
  const a = await project('explainer', '손 링크 충돌 approved');
  await YU.uploadProjects({ project_ids: [a.id] }, ADMIN_ID);
  await track();
  const r = await MV.publishOne({ project_id: a.id, youtube_video_id: `chkM${crypto.randomBytes(4).toString('hex').slice(0, 7)}` }, ADMIN_ID);
  const yp = await M.SocialPost.findOne({ where: { video_project_id: a.id, provider: 'youtube' } });
  const log = await M.SocialPostLog.count({ where: { post_id: yp.id, action: 'cancel_by_link' } });
  ok(6, '유튜브 게시물 approved 인 요청에 손 링크 발행 → 그 게시물 canceled(cancel_by_link)', !!r.marketing_video_id && yp.status === 'canceled' && log === 1, { post: yp.status, log });
  await track();
  await unpublish(a.id);
  const s = await project('explainer', '손 링크 충돌 sending');
  await YU.uploadProjects({ project_ids: [s.id] }, ADMIN_ID);
  await track();
  await M.SocialPost.update({ status: 'sending', sending_at: new Date(), heartbeat_at: new Date() }, { where: { video_project_id: s.id, provider: 'youtube' } });
  let code = null;
  try { await MV.publishOne({ project_id: s.id, youtube_video_id: `chkN${crypto.randomBytes(4).toString('hex').slice(0, 7)}` }, ADMIN_ID); } catch (e) { code = e.code; }
  const sp = await M.VideoProject.findByPk(s.id);
  ok(6, '유튜브 게시물 sending 이면 409 youtube_uploading · 요청 그대로', code === 'youtube_uploading' && sp.status === 'awaiting_link', { code, project: sp.status });
  await M.SocialPost.update({ status: 'failed', error_message: `${TAG} fixture`, sending_at: null }, { where: { video_project_id: s.id, provider: 'youtube' } });
}

async function item7() {
  await revokeAll();
  const mvIds = [];
  for (let i = 0; i < 3; i += 1) {
    const p = await project('short', `백필 ${i + 1}`);
    const r = await MV.publishOne({ project_id: p.id, youtube_video_id: `chkB${crypto.randomBytes(4).toString('hex').slice(0, 7)}` }, ADMIN_ID);
    mvIds.push(r.marketing_video_id);
  }
  await track();
  const drafts = await M.SocialPost.count({ where: { marketing_video_id: mvIds, provider: 'threads', status: 'draft' } });
  ok(7, '연결 전 발행 3편 → threads draft 3', drafts === 3, { drafts });
  const acc = await freshAccount('threads');
  const scope = { onlyMarketingVideoIds: mvIds };
  const dry = await backfill.backfill('threads', ADMIN_ID, { dry: true, ...scope });
  const r1 = await backfill.backfill('threads', ADMIN_ID, scope);
  const appr = await M.SocialPost.findAll({ where: { marketing_video_id: mvIds, provider: 'threads', status: 'approved' }, order: [['approved_at', 'ASC'], ['id', 'ASC']] });
  const idOrder = appr.map((x) => x.id).join(',') === [...appr].sort((x, y) => x.id - y.id).map((x) => x.id).join(',');
  ok(7, '연결 후 backfill → approved 3(id 순) · dry 가 계정 이름·건수·마지막 날', dry.count === 3 && dry.account.display_name === acc.display_name && !!dry.last_date && r1.approved === 3 && appr.length === 3 && idOrder, { dry: { count: dry.count, account: dry.account, daily_quota: dry.daily_quota, last_date: dry.last_date, ready: dry.ready }, approved: r1.approved, id_order: idOrder });
  await setReady({ threads: true }, 1);
  const r = await tick();
  const sent = await M.SocialPost.count({ where: { marketing_video_id: mvIds, provider: 'threads', status: ['sent', 'sending', 'failed'] } });
  ok(7, '하루 몫 1 로 tick → 1건만', sent === 1, { claimed: r.claimed, sent_or_tried: sent, results: r.results });
  const r2 = await backfill.backfill('threads', ADMIN_ID, scope);
  const notDraft = await M.SocialPost.count({ where: { marketing_video_id: mvIds, provider: 'threads', status: { [Op.ne]: 'draft' } } });
  ok(7, '두 번 눌러도 3', r2.approved === 0 && notDraft === 3, { second_approved: r2.approved, non_draft: notDraft });
  await setReady({ threads: false }, 5);
  for (const pid of made.projects.slice(-3)) await unpublish(pid).catch(() => {});
}

async function item8() {
  const rows = await M.VideoProject.findAll({ where: { status: { [Op.ne]: 'archived' } }, attributes: ['id', 'variant', 'youtube_meta'] });
  const metas = rows.filter((p) => p.youtube_meta && p.youtube_meta.sns);
  const WANT = { linkedin: 3, facebook: 2, threads: 1, instagram: 5 };
  const bad = [];
  let n = 0; let ytN = 0; let noDesc = 0;
  for (const p of metas) {
    const variant = p.variant || 'explainer';
    const yid = 'chkH0000001';
    for (const prov of MV.CHANNELS_BY_VARIANT[variant]) {
      const b = MV.snsBody(prov, p.youtube_meta, yid, variant);
      if (!b) continue;
      n += 1;
      const max = channelOf(prov).maxChars;
      const last = b.body.split('\n\n').pop();
      const tags = (last.match(/#[\p{L}\p{N}_]+/gu) || []).length;
      const avail = Math.min(WANT[prov], toHashtags(p.youtube_meta.tags).length);
      const linkOk = prov === 'instagram' ? !b.body.includes('youtu') : b.body.includes(yid);
      const why = T.videoBodyProblem({ provider: prov, body: b.body }, yid);
      if (b.body.length > max || tags !== avail || !linkOk || why) bad.push({ id: p.id, prov, len: b.body.length, max, tags, want: avail, linkOk, why });
    }
    if (!p.youtube_meta.title || !p.youtube_meta.description) { noDesc += 1; continue; }   // 올리기가 meta_missing 으로 막는다
    ytN += 1;
    const desc = YU.ytDescription(p.youtube_meta);
    const dTags = (desc.split('\n\n').pop().match(/#[\p{L}\p{N}_]+/gu) || []).length;
    if (Buffer.byteLength(desc) > 5000 || !desc.includes('https://planq.kr') || dTags !== Math.min(3, toHashtags(p.youtube_meta.tags).length) || YU.ytTags(p.youtube_meta.tags).join(',').length > 500) bad.push({ id: p.id, prov: 'youtube', bytes: Buffer.byteLength(desc), dTags });
  }
  ok(8, `해시태그·길이 — dev 메타 ${metas.length}편 × 채널 = ${n}본문 + 유튜브 설명 ${ytN}(설명 없는 옛 메타 ${noDesc} = meta_missing)`, !bad.length && n > 0, bad.length ? bad.slice(0, 5) : `${n}본문 길이≤상한·해시태그 수=표·링크 보존·videoBodyProblem null 전부`);
  const long = MV.snsBody('threads', { sns: { threads: '가'.repeat(600) }, tags: ['A', 'B'] }, 'chkH0000001', 'short');
  ok(8, '넘치면 해시태그 → 본문 끝(…) 순으로 버리고 링크는 남김', long.body.length <= 500 && long.body.includes('chkH0000001') && /…/.test(long.body), { len: long.body.length });
}

async function item9(ctx) {
  await setReady({ threads: true });
  // failed → retry → approved → sent
  const acc = await freshAccount('threads');
  const p = await textPost('threads', acc);
  plan['threads:container'] = [400];
  await tick();
  let r = await reload(p.id);
  const failed = r.status;
  await T.requeueFailed(p.id, ADMIN_ID);
  r = await reload(p.id);
  const req = `${r.status}/${r.attempt_count}`;
  await tick();
  r = await reload(p.id);
  ok(9, 'failed → [다시 보내기] → approved → sent', failed === 'failed' && req === 'approved/0' && r.status === 'sent', { failed, requeued: req, final: r.status });
  // result_unknown → resolve-sent → sent (외부 id 없음 = 증명에 안 셈)
  const q = await textPost('threads', acc);
  plan['threads:publish'] = ['destroy'];
  await tick();
  await T.resolveSent(q.id, ADMIN_ID, 'https://www.threads.net/@planq/post/chk');
  const q2 = await reload(q.id);
  ok(9, 'result_unknown → [올라가 있음](주소) → sent · external_post_id 비움', q2.status === 'sent' && !q2.external_post_id && q2.external_url === 'https://www.threads.net/@planq/post/chk', { status: q2.status, external_post_id: q2.external_post_id });
  let badUrl = null;
  try { await T.resolveSent(p.id, ADMIN_ID, 'http://x'); } catch (e) { badUrl = e.code; }
  ok(9, 'resolve-sent 는 https 주소만(아니면 bad_url)', badUrl === 'bad_url', { code: badUrl });
  // 유튜브 resolve-sent → id 를 뽑아 followUp 이 이어서 발행
  await revokeAll();
  await M.SocialAccount.update({ status: 'active' }, { where: { id: ctx.acc.id } });
  const d = await project('explainer', '유튜브 결과 확인 안 됨 D');
  await YU.uploadProjects({ project_ids: [d.id] }, ADMIN_ID);
  await track();
  plan['yt:commit'] = ['destroy'];
  await tick();
  const dp = await M.SocialPost.findOne({ where: { video_project_id: d.id, provider: 'youtube' } });
  const unknown = dp.error_message;
  const vid = 'chkD0000001';
  await T.resolveSent(dp.id, ADMIN_ID, `https://youtu.be/${vid}`);
  ytStatus[vid] = { uploadStatus: 'processed', privacyStatus: 'public' };
  await YU.followUp({ seo: false });
  await track();
  await dp.reload();
  const dproj = await M.VideoProject.findByPk(d.id);
  ok(9, '유튜브 result_unknown → resolve-sent(youtu.be) → id 뽑음 → followUp 이 발행', /^result_unknown/.test(unknown || '') && dp.external_post_id === vid && dp.media.yt.publish_state === 'done' && dproj.status === 'published', { unknown, external_post_id: dp.external_post_id, publish_state: dp.media.yt.publish_state, project: dproj.status });
  let badYt = null;
  const e2 = await project('explainer', '유튜브 bad_link');
  await YU.uploadProjects({ project_ids: [e2.id] }, ADMIN_ID);
  await track();
  const ep = await M.SocialPost.findOne({ where: { video_project_id: e2.id, provider: 'youtube' } });
  await M.SocialPost.update({ status: 'failed', error_message: 'result_unknown: fixture' }, { where: { id: ep.id } });
  try { await T.resolveSent(ep.id, ADMIN_ID, 'https://example.com/v'); } catch (e) { badYt = e.code; }
  ok(9, '유튜브 resolve-sent 는 유튜브 주소만(아니면 bad_link)', badYt === 'bad_link', { code: badYt });
  await unpublish(d.id).catch(() => {});
}

async function item10() {
  await setReady({ threads: true }, 5);
  const acc = await freshAccount('threads');
  const n0 = notes.length;
  const a0 = await M.AuditLog.count({ where: { action: 'social.ready_auto_off' } });
  for (let i = 0; i < 3; i += 1) { const p = await textPost('threads', acc); plan['threads:container'] = [400]; await tick(); await reload(p.id); }
  const off = !(await readyOf('threads'));
  const audit = (await M.AuditLog.count({ where: { action: 'social.ready_auto_off' } })) - a0;
  const alert = notes.slice(n0).filter((x) => /자동 발송을 껐습니다/.test(x.title)).length;
  ok(10, '연속 final 3건 → 준비됨 false + 감사 + 알림', off && audit === 1 && alert === 1, { ready_off: off, audit, alert });
  await setReady({ threads: true });
  const acc2 = await freshAccount('threads');
  const p1 = await textPost('threads', acc2); plan['threads:container'] = [400]; await tick();
  const p2 = await textPost('threads', acc2); plan['threads:publish'] = ['destroy']; await tick();
  const p3 = await textPost('threads', acc2); plan['threads:container'] = [400]; await tick();
  const st = await Promise.all([p1, p2, p3].map((p) => reload(p.id)));
  const still = await readyOf('threads');
  ok(10, 'unknown 이 섞이면 안 꺼짐', still && st.every((x) => x.status === 'failed') && /^result_unknown/.test(st[1].error_message), { ready: still, posts: st.map((x) => `${x.status}/${String(x.error_message).slice(0, 30)}`) });
  await setReady({ threads: false });
}

async function item11() {
  const jwt = require('jsonwebtoken');
  const B = 'http://localhost:3003';
  const member = await M.User.findOne({ where: { email: 'member1@test.planq.kr' }, attributes: ['id'] });
  const tok = (id) => jwt.sign({ userId: id, id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const call = async (method, url, token, body) => {
    const r = await fetch(B + url, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    let j = null; try { j = await r.json(); } catch { j = null; }
    return { status: r.status, body: j };
  };
  const routes = [['POST', '/api/admin/videos/youtube-upload?dry=1', { project_ids: [1] }], ['POST', '/api/admin/social/posts/1/retry'], ['POST', '/api/admin/social/posts/1/resolve-sent', { external_url: 'https://x.com' }], ['POST', '/api/admin/social/backfill?dry=1', { provider: 'threads' }]];
  const codes = [];
  for (const [m, u, b] of routes) codes.push((await call(m, u, tok(member.id), b)).status);
  ok(11, '새 라우트 4개 비관리자 403', codes.every((c) => c === 403), codes);
  const at = tok(ADMIN_ID);
  const list = await call('GET', '/api/admin/videos/projects', at);
  const one = made.projects.length ? await call('GET', `/api/admin/videos/projects/${made.projects[0]}`, at) : null;
  const ov = await call('GET', '/api/admin/social/overview', at);
  const raw = JSON.stringify(one && one.body) + JSON.stringify(ov.body);
  ok(11, '관리자 응답 모양 — 목록 sns{sent,total,failed} · 상세 channels[] · overview 채널 backlog', list.status === 200 && list.body.data.every((p) => p.sns && 'sent' in p.sns && 'total' in p.sns && 'failed' in p.sns) && one && Array.isArray(one.body.data.channels) && ov.body.data.channels.every((c) => 'backlog' in c), { list: list.status, detail_channels: one && one.body.data.channels.map((c) => `${c.provider}:${c.status}`), overview: ov.body.data.channels.map((c) => `${c.provider}:${c.backlog}`) });
  ok(11, '응답 원문에 토큰·세션 주소 없음', !/tok-old|ya29|UPSECRET|refresh_token|access_token/.test(raw), { bytes: raw.length });
}

// ── 실행 ─────────────────────────────────────────────
(async () => {
  let code = 1;
  try {
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    PORT = server.address().port;
    const base = `http://127.0.0.1:${PORT}`;
    providers.setHostsForTest({ threadsGraph: `${base}/th`, fbGraph: `${base}/fb`, fbVideo: `${base}/fb`, liApi: `${base}/la`, liWww: `${base}/lw`, gAuth: `${base}/gauth`, gToken: `${base}/gt`, gApi: `${base}/ga` });
    process.env.SOCIAL_MEDIA_BASE_URL = base;
    const { BLOG_WHERE } = require('../services/publicContent');
    ART = (await M.HelpArticle.findOne({ where: BLOG_WHERE, attributes: ['id'] })).id;
    const ps = await M.PlatformSetting.findOne({ order: [['id', 'ASC']] });
    origSettings = { social_ready: ps.social_ready, social_daily_quota: ps.social_daily_quota };
    await ps.update({ social_ready: { threads: true }, social_daily_quota: 5 });
    // 시험 mp4(무작위 1MB — 256KB 조각 4개) · 메타는 dev 의 실제 쇼츠 메타 모양
    FILE_REL = `videos/chk-autopilot/${crypto.randomBytes(8).toString('hex')}.mp4`;
    const abs = path.join(__dirname, '..', 'uploads', FILE_REL);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, crypto.randomBytes(1024 * 1024 - 1000));
    const src = await M.VideoProject.findOne({ where: { variant: 'short', youtube_meta: { [Op.ne]: null } }, order: [['id', 'ASC']] });
    META = { ...src.youtube_meta, title: `${TAG} 시험 영상 #Shorts` };

    item1();
    if (CONTROL) { await item3(); }
    else {
      await item2();
      await item3();
      const ctx = await item4();
      await item5(ctx);
      await item6();
      await item7();
      await item8();
      await item9(ctx);
      await item10();
      await item11();
    }
    const failed = results.filter((r) => !r.pass);
    if (CONTROL) {
      const c3 = results.filter((r) => r.item === 3);
      const caught = c3.length && c3.every((r) => !r.pass);
      console.log(`\n양성 대조: 분류=retry 일 때 item 3 ${caught ? 'FAIL — 검사가 중복 게시를 잡는다(대조 성공)' : 'PASS — 검사가 못 잡는다(대조 실패)'}`);
      code = caught ? 0 : 1;
    } else {
      console.log(`\n${results.length - failed.length}/${results.length} 통과`);
      code = failed.length ? 1 : 0;
    }
  } catch (e) {
    console.error('하니스 오류:', e.stack || e.message);
  } finally {
    try {
      await track();
      const mvs = await M.MarketingVideo.findAll({ where: { video_project_id: made.projects }, attributes: ['id'] });
      if (made.posts.length) {
        await M.SocialPostLog.destroy({ where: { post_id: made.posts } });
        await M.SocialPost.destroy({ where: { id: made.posts } });
      }
      if (mvs.length) await M.MarketingVideo.destroy({ where: { id: mvs.map((x) => x.id) } });
      if (made.versions.length) await M.VideoVersion.destroy({ where: { id: made.versions } });
      if (made.projects.length) await M.VideoProject.destroy({ where: { id: made.projects }, force: true });
      if (made.accounts.length) await M.SocialAccount.destroy({ where: { id: made.accounts } });
      if (origSettings) await (await M.PlatformSetting.findOne({ order: [['id', 'ASC']] })).update(origSettings);
      if (FILE_REL) fs.rmSync(path.join(__dirname, '..', 'uploads', path.dirname(FILE_REL)), { recursive: true, force: true });
      const left = (made.accounts.length ? await M.SocialAccount.count({ where: { id: made.accounts } }) : 0)
        + (made.projects.length ? await M.VideoProject.count({ where: { id: made.projects }, paranoid: false }) : 0)
        + (made.posts.length ? await M.SocialPost.count({ where: { id: made.posts } }) : 0);
      console.log(`정리: 게시물 ${made.posts.length} · 영상 요청 ${made.projects.length} · 계정 ${made.accounts.length} · 남은 [확인용] ${left}`);
    } catch (e) { console.error('정리 실패:', e.message); code = 1; }
    server.close();
    process.exit(code);
  }
})();
