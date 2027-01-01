// 스레드 장면 글 자동 발송 회귀 하니스 (docs/marketing/scene/STAGE2_DESIGN.md · Fable 설계 2026-12-31 · D150).
//   가짜 공급자(Threads·Facebook·LinkedIn)와 가짜 신청 화면 서버 + 흉내 시각으로 실제 길(socialSender.tick → 어댑터 → 첫 답글)을 끝까지 돈다.
//   ★ 진짜 Meta·LinkedIn·planq.kr 을 부르지 않는다(HOSTS·신청 화면 주소를 127.0.0.1 로). 시험 행은 끝나면 지우고, 남의 게시물은 앞뒤를 비교해 바뀌었으면 되돌리고 FAIL.
//   사용: cd dev-backend && node scripts/check-social-scene.js [--control[=이름]]
//     --control      = 양성 대조 전부 — 코드 한 줄을 «고치기 전» 으로 바꿔 띄운 자식이 그 항목에서 FAIL 하는지 본다(파일은 안 바꾼다 — 읽을 때만 바꿔 끼운다).
//     --control=gate = 그 하나만.
const path = require('path');
const fs = require('fs');
const Module = require('module');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

// ── 양성 대조 — [파일, 원래 글자, 바꾼 글자, FAIL 해야 하는 항목] ──
const CONTROLS = {
  page: ['services/social/socialScene.js', "if (href !== START_CALL) why = 'start_call_not_live';\n    else if", 'if', 2],
  scope: ['services/social/socialScene.js', '!scopes.includes(REPLY_SCOPE)', 'false', 3],
  order: ['services/social/socialScene.js', 'head: open.length ? open[0] : null', 'head: open.length ? open[open.length - 1] : null', 4],
  reply: ['services/social/socialScene.js', "r.status === 'sent' && (r.reply_state === 'pending'", "false && (r.reply_state === 'pending'", 5],
  rhythm: ['services/social/socialScene.js', 'if (cs && cs.cadence.enabled && gate(account, now).ok)', 'if (gate(account, now).ok)', 6],
  same: ['services/social/socialSender.js', 'scene.matchesFile(post) ?', 'true ?', 7],
  test: ['services/social/socialSender.js', "if (scene.isScene(post)) return { ok: false, reason: 'scene_auto' };", '', 7],
  slots: ['services/social/socialScene.js', "release({ lang: 'ko', kind: 'video', provider: cadence.CADENCE_PROVIDERS }", 'release({ [Op.and]: [NOT_SCENE], provider: cadence.CADENCE_PROVIDERS }', 8],
  video: ['services/social/socialSender.js', "account.provider === 'youtube' ? {} : { kind: { [Op.ne]: 'video' } }", '{}', 9],
  hash: ['services/social/socialScene.js', 'if (same) next.quality', 'if (false) next.quality', 10],
  gone: ['services/social/socialMetrics.js', 'if (/^.{0,40}Unsupported', 'if (false && /^.{0,40}Unsupported', 12],
  text: ['services/social/socialScene.js', 'if (KAKAO_AUTO.test(s))', 'if (false)', 11],
};
const arg = process.argv.find((x) => x.startsWith('--control'));
if (arg) {
  const only = arg.split('=')[1];
  let bad = 0;
  for (const [name, c] of Object.entries(CONTROLS)) {
    if (only && only !== name) continue;
    const r = require('child_process').spawnSync(process.execPath, [__filename], { env: { ...process.env, SCENE_MUTATE: name }, encoding: 'utf8', maxBuffer: 1 << 26 });
    const caught = new RegExp(`^FAIL \\[${c[3]}\\]`, 'm').test(r.stdout);   // 그 뒤 항목이 앞 상태를 못 만나 멈추는 것은 상관없다
    if (!caught) bad += 1;
    console.log(`${caught ? '잡음' : '못 잡음'} — 대조 ${name} → 항목 ${c[3]} ${caught ? 'FAIL' : `이 FAIL 하지 않음\n${(r.stdout + r.stderr).slice(-600)}`}`);
  }
  console.log(bad ? `\n양성 대조 실패 ${bad}건` : '\n양성 대조 전부 성공');
  process.exit(bad ? 1 : 0);
}
const MUT = CONTROLS[process.env.SCENE_MUTATE];
if (MUT) {
  const target = path.join(__dirname, '..', MUT[0]);
  const load = Module._extensions['.js'];
  Module._extensions['.js'] = (m, file) => {
    if (file !== target) return load(m, file);
    const src = fs.readFileSync(file, 'utf8');
    if (src.split(MUT[1]).length !== 2) throw new Error(`대조 글자가 한 번이 아님: ${MUT[1]}`);
    return m._compile(src.replace(MUT[1], () => MUT[2]), file);
  };
}

process.env.SOCIAL_PUBLISH_ENABLED = '1';
process.env.SOCIAL_THREADS_CLIENT_ID = 'chk-id';
process.env.SOCIAL_THREADS_CLIENT_SECRET = 'chk-secret';
const http = require('http');
const crypto = require('crypto');
const { Op } = require('sequelize');
const M = require('../models');
const { encrypt } = require('../services/encryption');
require('../services/platformNotify').notifyPlatformAdmins = async () => ({ sent: 0 });
const providers = require('../services/social/socialProviders');
const sender = require('../services/social/socialSender');
const reply = require('../services/social/socialReply');
const T = require('../services/social/socialTransition');
const cadence = require('../services/social/socialCadence');
const scene = require('../services/social/socialScene');
const metrics = require('../services/social/socialMetrics');
const channels = require('../services/social/channels');
const settings = require('../services/social/socialSettings');
const sensitive = require('../services/social/socialSensitive');
const { contentHash } = require('../services/social/socialQuality');
const { scrub } = require('../services/social/socialHttp');
const CS = require('../services/content/contentSettings');
const { BLOG_WHERE } = require('../services/publicContent');

const TAG = '[확인용]';
const ADMIN_ID = 14;
const DAY = 86_400_000;
const HOUR = 3600_000;
const ADAPTER = { pollMs: 0, pollMax: 2 };
const results = [];
function ok(item, name, cond, detail) { results.push({ item, pass: !!cond }); console.log(`${cond ? 'PASS' : 'FAIL'} [${item}] ${name}${detail !== undefined ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`); }
// Irene 최종본(2026-12-29 16:14) 본문 8편의 지문 — 파일이 한 글자라도 바뀌면 FAIL
const SHA = ['ce8bbbd37d845c9a', '5e7fd336aff77c3f', '1598c527e3e9d1a7', '71e46af4999931f0', 'f89e77eda49a46c2', '72f4738a26b40b0e', '4e159f0b6a3461c7', '9b7147a721db1d1c'];
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
const urlOf = (n) => `https://planq.kr/start-call/?utm_source=threads&utm_medium=social&utm_campaign=scene_0${n}`;

// ── 가짜 서버 ──
const S = {};   // 상태 — reset() 이 채운다
let seq = 0;
const containers = new Map();
const ALL_SCOPES = ['threads_basic', 'threads_content_publish', 'threads_manage_replies', 'threads_manage_insights'];
function reset(over = {}) {
  Object.assign(S, { canonical: 'https://planq.kr/start-call/', pageStatus: 200, slots: { success: true, data: { slots: [] } }, scopes: ALL_SCOPES, debugStatus: 200, replyStatus: 200, publish: 'ok', insights: 200, sent: [], other: [], debugHits: 0, pageHits: 0 }, over);
}
reset();
const server = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const u = new URL(req.url, 'http://x');
    const p = u.pathname;
    const raw = Buffer.concat(chunks).toString();
    const form = new URLSearchParams(raw);
    const send = (st, body, h = {}) => { res.writeHead(st, { 'Content-Type': 'application/json', ...h }); res.end(JSON.stringify(body)); };
    if (p === '/site/start-call/') { S.pageHits += 1; res.writeHead(S.pageStatus, { 'Content-Type': 'text/html' }); return res.end(`<html><head><link rel="canonical" href="${S.canonical}"></head></html>`); }
    if (p === '/site/api/inquiries/start-call/slots') return send(200, S.slots);
    if (p === '/th/v1.0/debug_token') { S.debugHits += 1; S.debugQuery = u.searchParams; return S.debugStatus === 200 ? send(200, { data: { is_valid: true, scopes: S.scopes } }) : send(S.debugStatus, { error: { message: 'x', code: 100 } }); }
    if (req.method === 'POST' && /^\/th\/v1\.0\/[^/]+\/threads$/.test(p)) {
      if (form.get('reply_to_id') && S.replyStatus !== 200) return send(S.replyStatus, { error: { message: 'no permission', code: 10 } });
      const id = `thc${++seq}`; containers.set(id, { text: form.get('text'), reply_to: form.get('reply_to_id') }); return send(200, { id });
    }
    if (req.method === 'POST' && p.endsWith('/threads_publish')) {
      const c = containers.get(form.get('creation_id'));
      if (!c.reply_to && S.publish === 'drop') return req.socket.destroy();
      const id = `thp${++seq}`; S.sent.push({ id, ...c }); return send(200, { id });
    }
    if (/^\/th\/v1\.0\/thc/.test(p)) return send(200, { status: 'FINISHED' });
    if (p.endsWith('/gone/insights')) return send(400, { error: { message: "Unsupported get request. Object with ID 'gone' does not exist, cannot be loaded due to missing permissions", code: 100 } });
    if (/^\/th\/v1\.0\/[^/]+\/insights$/.test(p)) return S.insights === 200 ? send(200, { data: [{ name: 'views', values: [{ value: 120 }] }, { name: 'likes', values: [{ value: 7 }] }, { name: 'replies', values: [{ value: 0 }] }] }) : send(S.insights, { error: { message: 'permission', code: 10 } });
    if (/^\/th\/v1\.0\/thp/.test(p)) return send(200, { permalink: `https://www.threads.net/@planq/post/${p.split('/').pop()}` });
    if (/^\/fb\/.*\/feed$/.test(p)) { S.other.push('facebook'); return send(200, { id: `fb_${++seq}` }); }
    if (p === '/la/rest/posts') { S.other.push('linkedin'); return send(201, {}, { 'x-restli-id': `urn:li:share:${++seq}` }); }
    return send(404, { error: { message: 'no_route' } });
  });
});

// ── 픽스처 ──
const made = { posts: [], accounts: [], videos: [] };
let ART = null; let orig = null; let before = null; let lastLog = 0; let angle = 7000;
const MON = new Date(cadence.weekStart(new Date()).getTime() + 14 * DAY);
const at = (d, hh, mm = 0) => new Date(MON.getTime() + d * DAY + (hh * 60 + mm) * 60_000);

async function supply(patch = {}) {
  const base = CS.normalize(null);
  // 저장된 모양 그대로 — 화 영상·목 글(운영 설정과 같다)
  const slots = [{ weekday: 2, time: '10:00', kind: 'video' }, { weekday: 4, time: '10:00', kind: 'text' }];
  await (await M.PlatformSetting.findOne({ order: [['id', 'ASC']] })).update({ content_supply: { ...base, ...patch, cadence: { ...base.cadence, enabled: true, started_on: cadence.kstDay(MON), slots, ramp: { enabled: false, extra: [] }, ...(patch.cadence || {}) } }, social_daily_quota: 1 });
}
async function ready(list) {
  const r = {}; for (const x of list) { const [p, l] = x.split(':'); r[p] = { ...(r[p] || {}), [l]: true }; }
  await (await M.PlatformSetting.findOne({ order: [['id', 'ASC']] })).update({ social_ready: r });
}
async function account(provider, lang = 'ko', over = {}) {
  const a = await M.SocialAccount.create({ provider, lang, external_id: `${TAG}${provider}-${crypto.randomBytes(4).toString('hex')}`, display_name: `${TAG} 장면`, access_token_enc: encrypt(`tok-${crypto.randomBytes(3).toString('hex')}`), status: 'active', connected_by: ADMIN_ID, connected_at: new Date(), ...over });
  made.accounts.push(a.id);
  return a;
}
async function post(provider, over = {}) {
  angle += 1;
  const p = await M.SocialPost.create({ article_id: ART.id, provider, lang: 'ko', kind: 'text', angle, body: `${TAG} 장면 시험 글 ${angle}`, status: 'approved', approved_by: ADMIN_ID, approved_at: new Date(Date.now() - DAY), created_by: ADMIN_ID, ...over });
  made.posts.push(p.id);
  return p;
}
const get = (id) => M.SocialPost.findByPk(id);
const scenes = () => M.SocialPost.findAll({ where: { supply_ref: { [Op.like]: 'scene:%' } }, order: [['supply_ref', 'ASC']] });
async function wipe() {
  const ids = [...made.posts, ...(await scenes()).map((x) => x.id)];
  if (ids.length) { await M.SocialPostLog.destroy({ where: { post_id: ids } }); await M.SocialPost.destroy({ where: { id: ids } }); }
  if (made.accounts.length) await M.SocialAccount.destroy({ where: { id: made.accounts } });
  made.posts = []; made.accounts = [];
  scene.resetForTest(); reset();
}
/** 새 판 — 스레드 ko 계정 하나로 시작 */
async function fresh(over = {}, acc = {}) {
  await wipe(); await supply(); await ready(['threads:ko']); reset(over);
  return account('threads', 'ko', acc);
}
const tick = (now) => sender.tick({ now, adapter: ADAPTER, followUp: { seo: false } });
/** [from, to) 를 step 간격으로 — 나간 글마다 흉내 시각을 붙인다 */
async function run(from, to, step = HOUR) {
  for (let n = new Date(from); n < to; n = new Date(n.getTime() + step)) {
    const k = S.sent.length;
    await tick(n);
    for (const x of S.sent.slice(k)) x.at = n;
  }
}
const mains = () => S.sent.filter((x) => !x.reply_to);
const replies = () => S.sent.filter((x) => x.reply_to);
const code = async (fn) => { try { const r = await fn(); return r && r.ok === false ? r.reason : 'ok'; } catch (e) { return e.code || e.message; } };

async function main() {
  // ── 1. 원문·행 ──
  await fresh();
  ok(1, '파일 본문 8편 = Irene 최종본 글자 그대로', scene.SCENES.length === 8 && scene.SCENES.every((x, i) => x.n === i + 1 && sha(x.body) === SHA[i]));
  const m1 = await scene.ensure(); const m2 = await scene.ensure();
  const rows = await scenes();
  ok(1, '두 번 불러도 8행 · 전부 초안 · 본문·첫 답글·링크 = 파일', m1 === 8 && m2 === 0 && rows.length === 8 && rows.every((r, i) => r.status === 'draft' && sha(r.body) === SHA[i] && r.first_comment === urlOf(i + 1) && r.link_url === urlOf(i + 1) && r.link_mode === 'reply' && r.article_id === null), { m1, m2, n: rows.length });

  // ── 2. 신청 화면 관문 ──
  const page = async (over) => { await fresh(over); await run(at(0, 9), at(0, 13)); return { sent: S.sent.length, slot: (await scenes()).filter((x) => x.scheduled_at).length, approved: (await scenes()).filter((x) => x.status !== 'draft').length }; };
  const zero = (r) => r.sent === 0 && r.slot === 0 && r.approved === 0;
  const p1 = await page({ canonical: 'https://planq.kr/' });
  ok(2, '그 주소가 홈으로 열리면(지금 운영) 발송·자리·승인 0', zero(p1), p1);
  const p2 = [await page({ pageStatus: 500 }), await page({ pageStatus: 302 }), await page({ slots: { success: false } })];
  ok(2, '500 · 다른 곳으로 넘김 · 시간 목록 실패 → 0', p2.every(zero), p2);
  await fresh({ canonical: 'https://planq.kr/' });
  await run(at(0, 9), at(0, 13)); S.canonical = 'https://planq.kr/start-call/'; await run(at(0, 13), at(2, 11));
  ok(2, '배포되어 진짜 신청 화면이 되면 다음 자리(수 10:00)부터 1번이 나감', mains().length === 1 && +mains()[0].at === +at(2, 10) && sha(mains()[0].text) === SHA[0], mains().map((x) => x.at));
  await fresh(); await run(at(0, 9), at(0, 10)); S.canonical = 'https://planq.kr/'; await run(at(0, 10), at(0, 16));
  ok(2, '자리에 든 뒤 화면이 닫히면 그 시각에 안 나감', S.sent.length === 0, { sent: S.sent.length });

  // ── 3. 답글 권한 관문 ──
  const perm = async (over, acc) => { const a = await fresh(over, acc); await run(at(0, 9), at(0, 12)); return { sent: mains().length, why: scene.gate(a, at(0, 11)).why || 'open' }; };
  const c1 = await perm({ scopes: ['threads_basic', 'threads_content_publish'] });
  const c2 = await perm({ debugStatus: 500 });
  const c3 = await perm({}, { reply_ok: false });
  const c4 = await perm({ debugStatus: 500 }, { reply_ok: true });
  ok(3, '권한 없음·확인 실패·답글 거절된 적 있음 → 0 · 답글이 된 적 있음 → 나감', c1.sent === 0 && c1.why === 'reply_scope_missing' && c2.sent === 0 && c2.why === 'reply_scope_unknown' && c3.sent === 0 && c3.why === 'reply_denied' && c4.sent === 1, { c1, c2, c3, c4 });
  const a3 = await fresh({ scopes: ['threads_basic'] });
  await run(at(0, 6), at(0, 8)); const hits = S.debugHits;
  S.scopes = ALL_SCOPES; await a3.update({ connected_at: new Date() }); await run(at(0, 8), at(0, 9));
  const still = scene.gate(a3, at(0, 8)).why; const hits2 = S.debugHits;
  await a3.update({ access_token_enc: encrypt('tok-new') }); await run(at(0, 9), at(0, 11));
  ok(3, '권한 목록은 토큰마다 한 번 읽어 둠 · 다시 연결(토큰 바뀜)하면 바로 다시 읽고 나감', hits === 1 && hits2 === 1 && still === 'reply_scope_missing' && S.debugHits === 2 && mains().length === 1, { hits, hits2, still, after: S.debugHits, sent: mains().length });
  ok(3, '권한 조회는 앱 토큰으로 · 기록에 토큰이 안 남음', S.debugQuery.get('access_token') === 'TH|chk-id|chk-secret' && !/tok-new|chk-secret/.test(scrub(`debug_token?input_token=tok-new&access_token=TH|chk-id|chk-secret`)), scrub('input_token=tok-new&access_token=TH|chk-id|chk-secret'));

  // ── 4. 3주 — 순서·시각·글자·첫 답글 ──
  await fresh();
  await run(MON, at(21, 0));
  const ms = mains(); const rs = replies();
  const want = [0, 2, 4, 7, 9, 11, 14, 16].map((d) => +at(d, 10));
  ok(4, '1→8 순서 · 월·수·금 10:00 · 주 3편 · 8편 뒤 멈춤', ms.length === 8 && ms.every((x, i) => sha(x.text) === SHA[i] && +x.at === want[i]), ms.map((x, i) => `${SHA.indexOf(sha(x.text)) + 1}@${new Date(+x.at + 9 * HOUR).toISOString().slice(5, 16)}${+x.at === want[i] ? '' : '!'}`));
  ok(4, '첫 답글 8개 — 제 글에 · 주소 한 줄만 · 본문에는 주소 없음', rs.length === 8 && rs.every((x, i) => x.reply_to === ms[i].id && x.text === urlOf(i + 1)) && ms.every((x) => !/https?:|planq\.kr/.test(x.text)), { replies: rs.length });
  const r4 = await scenes();
  const logs4 = await M.SocialPostLog.count({ where: { post_id: r4.map((x) => x.id), action: 'approve_by_scene' } });
  ok(4, '행 8개 나감 · 답글 done · 승인자 없음(기록 approve_by_scene 8)', r4.every((x) => x.status === 'sent' && x.reply_state === 'done' && x.approved_by === null) && logs4 === 8, { logs4 });

  // ── 5. 답글 실패·결과 모름이면 줄이 선다 ──
  const a5 = await fresh({ replyStatus: 403 });
  await run(at(0, 9), at(7, 0));
  const n5 = mains().length; const f5 = (await scenes())[0];
  S.replyStatus = 200; await a5.update({ reply_ok: null }); await run(at(7, 0), at(8, 0));
  const n5b = mains().length;
  const rq = await T.requeueReply(f5.id, ADMIN_ID); await reply.run(rq, null, { adapter: ADAPTER });
  await run(at(8, 0), at(10, 0));
  ok(5, '1번 링크 답글이 403 → 한 주 내내 2번 안 나감 · 권한만 고쳐도 안 나감 · [다시 달기] 뒤 수요일에 2번', n5 === 1 && f5.reply_state === 'failed' && n5b === 1 && mains().length === 2 && sha(mains()[1].text) === SHA[1] && +mains()[1].at === +at(9, 10), { n5, state: f5.reply_state, n5b, after: mains().length });
  await fresh({ publish: 'drop' });
  await run(at(0, 9), at(0, 12)); S.publish = 'ok'; await run(at(0, 12), at(7, 0));
  const u5 = (await scenes())[0];
  ok(5, '보내는 중 끊김(결과 모름) → 다시 안 보내고 2번도 안 나감', S.sent.length === 0 && u5.status === 'failed' && /^result_unknown/.test(u5.error_message), { sent: S.sent.length, error: u5.error_message });
  await T.requeueFailed(u5.id, ADMIN_ID); await run(at(7, 0), at(9, 12));
  ok(5, '사람이 [다시 보내기] → 1번이 먼저, 그다음 2번', mains().length === 2 && sha(mains()[0].text) === SHA[0] && sha(mains()[1].text) === SHA[1], mains().map((x) => SHA.indexOf(sha(x.text)) + 1));

  // ── 6. 멈춤 스위치 ──
  await fresh(); await run(at(0, 9), at(0, 10)); await supply({ cadence: { enabled: false } }); await run(at(0, 10), at(3, 0));
  const d6 = S.sent.length;
  const r6 = (await scenes())[0]; await r6.update({ status: 'approved', approved_at: new Date() });   // 승인된 채 리듬이 꺼진 경우 — 옛 순서로 새지 않는가
  scene.resetForTest(); await supply(); await cadence.tick(at(3, 9)); await supply({ cadence: { enabled: false } });
  await run(at(3, 9), at(3, 12));
  ok(6, '리듬 끔 → 초안도 이미 승인된 것도 0', d6 === 0 && S.sent.length === 0, { d6, approved: S.sent.length });
  await fresh(); await run(at(0, 9), at(0, 10)); await CS.stopAll(ADMIN_ID); await run(at(0, 10), at(3, 0));
  ok(6, '[모두 멈추기] → 0', S.sent.length === 0, { sent: S.sent.length });
  await fresh(); await run(at(0, 9), at(0, 9, 30)); await cadence.skipPost((await scenes())[0].id, ADMIN_ID); await run(at(0, 10), at(3, 0));
  ok(6, '[이번엔 빼기] 1번 → 1번은 안 나가고 2번·3번 순서로', mains().map((x) => SHA.indexOf(sha(x.text)) + 1).join() === '2,3', mains().map((x) => SHA.indexOf(sha(x.text)) + 1));

  // ── 7. 사람 손·바뀐 글 ──
  const a7 = await fresh(); await scene.ensure(); const s7 = (await scenes())[0];
  const e7 = [await code(() => T.editContent(s7.id, { body: '고침' }, ADMIN_ID)), await code(() => T.approve(s7.id, ADMIN_ID))];
  await s7.update({ status: 'approved' });
  e7.push(await code(() => sender.testSend(a7.id, s7.id, ADMIN_ID, { wait: true, adapter: ADAPTER })));
  ok(7, '고치기 scene_locked · 손 승인·시험 보내기 scene_auto · 나간 것 0', e7.join() === 'scene_locked,scene_auto,scene_auto' && S.sent.length === 0, e7);
  await fresh(); await run(at(0, 9), at(0, 10)); const s7b = (await scenes())[0];
  await s7b.update({ status: 'approved', approved_at: new Date(), body: `${s7b.body} 덧붙임` });
  await run(at(0, 10), at(0, 11)); const e7b = await get(s7b.id);
  ok(7, '승인 뒤 DB 글이 바뀌면 안 나감(scene_changed)', S.sent.length === 0 && e7b.status === 'failed' && e7b.error_message === 'scene_changed', { sent: S.sent.length, error: e7b.error_message });
  await fresh(); await scene.ensure(); const s7c = (await scenes())[2]; await s7c.update({ body: '다른 글' }); await scene.ensure();
  ok(7, '초안이 파일과 다르면 파일로 되돌림', sha((await get(s7c.id)).body) === SHA[2]);

  // ── 8. 이미 잡힌 자리 — 한국어 페북·링크드인·인스타 · 영어 인스타·링크드인은 그대로 ──
  await fresh(); await ready(['threads:ko', 'facebook:ko', 'linkedin:ko', 'instagram:ko', 'instagram:en', 'linkedin:en']);
  for (const [p, l] of [['facebook', 'ko'], ['linkedin', 'ko'], ['instagram', 'ko'], ['instagram', 'en'], ['linkedin', 'en']]) await account(p, l);
  const THU = at(3, 10);
  const mv = await M.MarketingVideo.create({ title_ko: `${TAG} 장면 영상`, youtube_video_id: `chk${crypto.randomBytes(4).toString('hex')}`, variant: 'short', aspect: 'portrait', published: true, published_at: new Date() });
  made.videos.push(mv.id);
  const keep = [];
  for (const [p, l, st] of [['facebook', 'ko', 'draft'], ['instagram', 'ko', 'draft'], ['linkedin', 'ko', 'approved'], ['instagram', 'en', 'draft'], ['linkedin', 'en', 'approved']]) keep.push(await post(p, { lang: l, status: st, scheduled_at: THU }));
  const vids = [];
  for (const p of ['facebook', 'linkedin', 'instagram', 'threads']) vids.push(await post(p, { article_id: null, marketing_video_id: mv.id, kind: 'video', media: {}, scheduled_at: at(1, 10) }));
  const thr = await post('threads', { scheduled_at: THU });
  await tick(at(0, 0));
  const k8 = await Promise.all(keep.map(async (x) => { const g = await get(x.id); return g.scheduled_at && +new Date(g.scheduled_at) === +THU && g.status === x.status; }));
  const v8 = await Promise.all([...vids, thr].map(async (x) => (await get(x.id)).scheduled_at));
  ok(8, '목 10:00 한국어 3·영어 2 자리 그대로 · 한국어 영상 4와 스레드 다른 글 1은 자리 비움', k8.every(Boolean) && v8.every((x) => x === null), { keep: k8, released: v8.map((x) => x === null) });
  await run(at(3, 9), at(3, 12));
  ok(8, '목 10:00 에 승인된 한국어·영어 링크드인이 그대로 나감', S.other.filter((x) => x === 'linkedin').length === 2, S.other);
  const s8 = await CS.get();
  ok(8, '장면 글이 남은 동안 스레드 새 글 자리 없음 · 공용 자리에 영상 자리 없음', (await cadence.nextFreeSlot('threads', 'ko', 'text', at(0, 0))) === null && cadence.slotsBetween(s8, MON, at(7, 0)).every((x) => x.kind === 'text'));
  for (const x of await scenes()) await x.update({ status: 'canceled' });
  ok(8, '8편이 끝나면 스레드 다른 글이 월·수·금 자리를 씀', +(await cadence.nextFreeSlot('threads', 'ko', 'text', at(3, 11))) === +at(4, 10));

  // ── 9. 영상은 유튜브에만 ──
  await fresh(); await ready(['threads:ko', 'facebook:ko', 'linkedin:ko']); await account('facebook'); await account('linkedin');
  await supply({ cadence: { enabled: false } });
  const v9 = [];
  for (const p of ['threads', 'facebook', 'linkedin']) v9.push(await post(p, { article_id: null, marketing_video_id: mv.id, kind: 'video', media: {} }));
  await tick(at(0, 9));
  const st9 = await Promise.all(v9.map(async (x) => (await get(x.id)).status));
  ok(9, '리듬이 꺼져 있어도 승인된 한국어 영상은 자동으로 안 집음', st9.every((x) => x === 'approved'), st9);

  // ── 10. 한국어 글 링크 → 상담 신청 ──
  await fresh();
  const oldUrl = (p) => `https://planq.kr/insights/${ART.slug}/?utm_source=${p}&utm_medium=social&utm_campaign=insight_${ART.slug}`;
  const q = async (p) => { await p.update({ quality: { verdict: 'pass', content_sha256: contentHash(p), key_id: 1 } }); return p; };
  const L = {
    fb: await q(await post('facebook', { link_mode: 'body', link_url: oldUrl('facebook'), scheduled_at: at(10, 10) })),
    li: await q(await post('linkedin', { link_mode: 'reply', link_url: oldUrl('linkedin'), first_comment: `자세한 내용은 여기에 정리했어요.\n${oldUrl('linkedin')}` })),
    stale: await post('facebook', { status: 'draft', link_mode: 'body', link_url: oldUrl('facebook'), quality: { verdict: 'pass', content_sha256: 'x' } }),
    en: await q(await post('linkedin', { lang: 'en', link_mode: 'reply', link_url: `https://planq.kr/en/insights/${ART.slug}/`, first_comment: 'x' })),
    none: await post('instagram', { link_mode: 'none' }), nul: await post('facebook', { link_url: oldUrl('facebook') }),
    sent: await post('facebook', { status: 'sent', link_mode: 'body', link_url: oldUrl('facebook') }),
  };
  const snap = async () => Object.fromEntries(await Promise.all(Object.entries(L).map(async ([k, p]) => [k, (await get(p.id)).get({ plain: true })])));
  const s0 = await snap();
  S.canonical = 'https://planq.kr/'; await tick(at(0, 0)); const sClosed = await snap();
  ok(10, '신청 화면이 아직 홈이면 링크를 안 바꿈', Object.keys(L).every((k) => sClosed[k].link_url === s0[k].link_url));
  S.canonical = 'https://planq.kr/start-call/'; await tick(at(0, 1)); await tick(at(0, 2)); const s1 = await snap();
  const u10 = (p) => `https://planq.kr/start-call/?utm_source=${p}&utm_medium=social&utm_campaign=insight_${ART.slug}`;
  ok(10, '열리면 페북·링크드인 링크 = 상담 신청(채널별 꼬리표) · 답글은 주소 한 줄 · 본문·상태·자리 그대로', s1.fb.link_url === u10('facebook') && s1.li.link_url === u10('linkedin') && s1.li.first_comment === u10('linkedin') && ['fb', 'li'].every((k) => s1[k].body === s0[k].body && s1[k].status === 'approved') && +s1.fb.scheduled_at === +s0.fb.scheduled_at, [s1.fb.link_url, s1.li.first_comment]);
  ok(10, '품질 통과가 이어짐(새 지문) · 원래 어긋난 기록은 그대로 어긋남', s1.fb.quality.content_sha256 === contentHash(s1.fb) && s1.li.quality.content_sha256 === contentHash(s1.li) && s1.stale.link_url === u10('facebook') && s1.stale.quality.content_sha256 === 'x');
  ok(10, '영어·링크 없음·옛 행·이미 나간 글은 그대로', ['en', 'none', 'nul', 'sent'].every((k) => s1[k].link_url === s0[k].link_url && s1[k].first_comment === s0[k].first_comment));
  ok(10, '새 한국어 초안 링크 = 상담 신청 · 영어 초안 링크 = 종전 영어 글', channels.linkUrlFor('abc', 'instagram', 'ko') === 'https://planq.kr/start-call/?utm_source=instagram&utm_medium=social&utm_campaign=insight_abc' && /\/en\/insights\/abc\/\?utm_source=linkedin/.test(channels.linkUrlFor('abc', 'linkedin', 'en')));

  // ── 11. 장면 글 검사 ──
  const P = scene.problem;
  ok(11, '8편 전부 통과', scene.SCENES.every((x) => P(x.body) === null), scene.SCENES.map((x) => P(x.body)));
  const bad = { 'AX 로 바꾸세요': 'banned_word', '업무 최적화의 시작': 'banned_word', '카톡 요청이 저절로 모입니다': 'kakao_auto', '카카오톡 내용을 자동으로 정리': 'kakao_auto', '한 달 9,900원': 'sensitive', '자세히 https://a.com': 'url', 'planq.kr 에서 보세요': 'url', '좋은 하루 #업무': 'markdown', '@someone 보세요': 'mention', ['가'.repeat(501)]: 'too_long', ' ': 'empty', '김철수 대표님이 말했다': 'sensitive' };
  const got = Object.entries(bad).map(([s, w]) => [s.slice(0, 18), String(P(s)), String(P(s) || '').startsWith(w)]);
  ok(11, '막을 것 12가지', got.every((x) => x[2]), got.filter((x) => !x[2]));
  ok(11, '예외는 «대행사 대표님들» 한 구절 — 민감 검사 자체는 그대로', sensitive.check(scene.SCENES[0].body).ok === false && P('질문으로 안 끝나는 글') === null, sensitive.check(scene.SCENES[0].body).hold);

  // ── 12. 반응 숫자 ──
  const a12 = await fresh(); const m12 = await post('threads', { status: 'sent', sent_at: new Date(), account_id: a12.id, external_post_id: 'thp1' });
  S.insights = 403; await metrics.collect(); const x12 = await get(m12.id);
  S.insights = 200; await metrics.collect(); const y12 = await get(m12.id);
  await a12.reload();
  ok(12, '권한 거절 → 아무것도 안 적음 · 받으면 받은 것만 저장(없는 칸 0 으로 안 채움) · 계정·준비됨 그대로', x12.metrics === null && x12.metrics_at === null && Object.keys(y12.metrics).sort().join() === 'likes,replies,views' && y12.metrics.views === 120 && y12.metrics.likes === 7 && y12.metrics.replies === 0 && y12.metrics_at && a12.status === 'active' && settings.readyOf((await settings.getSettings()).ready, 'threads', 'ko'), y12.metrics);

  await m12.update({ metrics: null, metrics_at: null, sent_at: new Date(Date.now() - DAY) });
  await post('threads', { status: 'sent', sent_at: new Date(), account_id: a12.id, external_post_id: 'gone' });
  await metrics.collect();
  ok(12, '스레드에서 지운 글이 있어도 그보다 오래된 글 숫자를 읽음', !!(await get(m12.id)).metrics);

  // ── 13. 화면 개요 ──
  await fresh({ canonical: 'https://planq.kr/' }); await run(at(0, 9), at(0, 10));
  const o1 = (await require('../services/content/autoOverview').build(at(0, 9, 5))).stages.sns.scene;
  reset(); await run(at(0, 9), at(0, 11));
  const o2 = (await require('../services/content/autoOverview').build(at(0, 10, 5))).stages.sns.scene;
  ok(13, '개요 — 막힘이면 까닭·날짜 없음 · 열리면 나감 1/8 · 다음 2번 수 10:00 · 8번까지 날짜', o1.blocked.code === 'start_call_not_live' && o1.rows.every((r) => !r.planned_at) && o2.sent === 1 && !o2.blocked && o2.next.n === 2 && +o2.next.at === +at(2, 10) && +o2.rows[7].planned_at === +at(16, 10), { o1: o1.blocked, o2: { sent: o2.sent, blocked: o2.blocked, next: o2.next, last: o2.rows[7].planned_at } });
}

(async () => {
  let rc = 1;
  try {
    if (await M.SocialAccount.count({ where: { status: 'active' } })) throw new Error('dev 에 active SNS 계정이 있다 — 남의 자리를 건드리지 않게 멈춘다');
    if ((await scenes()).length) throw new Error('dev 에 장면 글 행이 이미 있다 — 지우지 않게 멈춘다');
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}`;
    providers.setHostsForTest({ threadsGraph: `${base}/th`, fbGraph: `${base}/fb`, fbVideo: `${base}/fb`, liApi: `${base}/la`, liWww: `${base}/lw` });
    scene.setSiteForTest(`${base}/site`);
    ART = await M.HelpArticle.findOne({ where: BLOG_WHERE, attributes: ['id', 'slug'], order: [['id', 'ASC']] });
    const ps = await M.PlatformSetting.findOne({ order: [['id', 'ASC']] });
    orig = { social_ready: ps.social_ready, social_daily_quota: ps.social_daily_quota, content_supply: ps.content_supply };
    before = await M.SocialPost.findAll({ raw: true, order: [['id', 'ASC']] });
    lastLog = (await M.SocialPostLog.max('id')) || 0;
    await main();
  } catch (e) { console.error('하니스 오류:', e.stack || e.message); results.push({ item: 0, pass: false }); } finally {
    try {
      if (orig) {
        await wipe();
        if (made.videos.length) await M.MarketingVideo.destroy({ where: { id: made.videos } });
        await (await M.PlatformSetting.findOne({ order: [['id', 'ASC']] })).update(orig);
        // 규칙은 표 전체를 본다(예: 링크 바꾸기) — 시험 중 바뀐 남의 행은 그대로 되돌리고 그 기록도 지운다
        const after = new Map((await M.SocialPost.findAll({ raw: true })).map((x) => [x.id, x]));
        const diff = before.filter((b) => JSON.stringify(b) !== JSON.stringify(after.get(b.id)));
        for (const b of diff) await M.SocialPost.update(b, { where: { id: b.id }, silent: true });
        await M.SocialPostLog.destroy({ where: { id: { [Op.gt]: lastLog }, post_id: before.map((b) => b.id) } });
        const end = new Map((await M.SocialPost.findAll({ raw: true })).map((x) => [x.id, JSON.stringify(x)]));
        ok(99, `정리 — 원래 있던 게시물 ${before.length}건 그대로(되돌린 뒤 다시 비교) · 남은 시험 행 0`, before.every((b) => end.get(b.id) === JSON.stringify(b)) && end.size === before.length, { restored: diff.map((x) => x.id), extra: after.size - before.length });
      }
    } catch (e) { console.error('하니스 오류: 정리', e.message); results.push({ item: 99, pass: false }); }
    const fails = results.filter((r) => !r.pass).length;
    console.log(`\n${results.length - fails}/${results.length} PASS`);
    rc = fails ? 1 : 0;
    process.exit(rc);
  }
})();
