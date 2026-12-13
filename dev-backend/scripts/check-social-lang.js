// SNS 한/영·캐러셀 회귀 하니스 (docs/SNS_LANG_CAROUSEL_DESIGN.md §5.1 — 단계 0~2 몫: 5~12·14·15·16 + 언어 자리 가드 · 단계 3: 3(고르기·자리)·4(인스타그램 통합 로그인)).
//   로컬 가짜 공급자(127.0.0.1 임의 포트) + setHostsForTest · socialSender.testSend(wait)·socialReply 를 직접 부른다.
//   ★ 진짜 Meta·LinkedIn 은 부르지 않는다. 관리자 알림은 이 프로세스 안에서 가로채 센다(메일·푸시 안 나감).
//   카드는 시험 파일(무작위 바이트 — 순번 없는 본/순번 본이 서로 다른 내용)로 만들어 «어느 본이 나갔나» 를 해시로 가른다.
//   시험 행은 «[확인용]» 계정·게시물 — 끝나면 지운다.
//   (설계는 check-social-autopilot 의 가짜 공급자를 scripts/lib 로 빼서 같이 쓰라고 했지만, 초록인 그 하니스를 건드리지 않으려고 이 파일에 따로 둔다.)
//
//   사용: cd dev-backend && node scripts/check-social-lang.js [--control]
//     --control=lang = 양성 대조(item 1): ko·en 계정 토큰을 바꿔 «틀린 언어 계정이 보냄» 과 같은 흔적 → item 1 이 FAIL 하면 대조 성공
//     --control = 양성 대조(item 8): 분류를 일부러 'final' 로 바꿔 «무응답이면 1장 대체 금지» 검사가 FAIL 하는지 본다(FAIL 이면 대조 성공 = exit 0).
//   단계 3: OAuth 라우트(social_oauth · admin_social connect-pick)를 이 프로세스 안 express 에 얹어 부른다(서버 3003 은 진짜 공급자 주소라 못 쓴다).
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
process.env.SOCIAL_PUBLISH_ENABLED = '1';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const CONTROL = process.argv.includes('--control') && !process.argv.some((a) => a.startsWith('--control='));
const CONTROL_LANG = process.argv.includes('--control=lang');
const CONTROL_CLAIM = process.argv.includes('--control=claim');   // 양성 대조(item 18): 답글 «보내는 중» 점유를 빼면(옛 시도 횟수 점유만) item 18 A·B 가 FAIL 해야 한다   // 양성 대조(item 1): 두 계정 토큰을 바꿔 «틀린 언어 계정이 보냄» 흔적 → item 1 이 FAIL 해야 한다
const M = require('../models');
const { sequelize } = require('../config/database');
const { encrypt } = require('../services/encryption');
const providers = require('../services/social/socialProviders');
const retry = require('../services/social/socialRetry');
const sender = require('../services/social/socialSender');
const socialReply = require('../services/social/socialReply');
const socialMedia = require('../services/social/socialMedia');
const lint = require('../services/social/socialLint');
const { linkModeFor } = require('../services/social/socialDraftSave');
const { composeText } = require('../services/social/adapters/common');

const TAG = '[확인용]';
const ADMIN_ID = 14;
const ADAPTER = { pollMs: 0, pollMax: 3 };
const results = [];
const notes = [];
function ok(item, name, cond, detail) { results.push({ item, name, pass: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'} [${item}] ${name}${detail !== undefined ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`); }
require('../services/platformNotify').notifyPlatformAdmins = async (o) => { notes.push(o); return { sent: 0 }; };
// 카드 다시 찍기(cardVariants → renderCards)는 브라우저를 띄우지 않고 시험 v2 카드로 — 길(라우트 → ensureVariants → replaceMedia)만 본다(item 19)
let rerenderCalls = 0;
require('../services/social/cardRender').renderCards = async (cards) => { rerenderCalls += 1; return { media: cards.map((c, i) => ({ ...CARDS[i % CARDS.length], card: c })) }; };

// ── 가짜 공급자 ─────────────────────────────────────────────
let hits = {};
let oauthCalls = [];      // 인스타그램 교환 단계 순서
let fbPages = [];         // {id:'pgN', name, token, ig?:'iguN'}
let plan = {};
let seen = [];            // {key, form|json, image_abs?, sha?}
const kindOf = {};        // 컨테이너 id → 'item'|'carousel'|'single'|'reply'
let seq = 0;
let PORT = 0;
const take = (key) => { hits[key] = (hits[key] || 0) + 1; const q = plan[key]; return q && q.length ? q.shift() : 'ok'; };
function send(res, status, json, headers = {}) { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }); res.end(json === undefined ? '' : JSON.stringify(json)); }
function fail(res, act) {
  if (act === 'destroy') { res.socket.destroy(); return true; }
  if (typeof act === 'number') { send(res, act, { error: { message: `fake_${act}` } }); return true; }
  return false;
}
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
async function absOfUrl(u) {
  const tok = String(u || '').split('/').pop();
  const r = await socialMedia.resolve(tok);
  return r ? r.abs : null;
}
const server = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', async () => {
    const raw = Buffer.concat(chunks);
    const u = new URL(req.url, 'http://x');
    const p = u.pathname;
    const m = req.method;
    const form = Object.fromEntries(new URLSearchParams((req.headers['content-type'] || '').includes('urlencoded') ? raw.toString() : ''));
    let json = null; try { if ((req.headers['content-type'] || '').includes('json')) json = JSON.parse(raw.toString()); } catch { json = null; }
    // Facebook 로그인(인스타그램 통합 로그인 · §1.1) — 교환·장기·페이지·페이지의 IG·IG 이름
    if (m === 'GET' && p === '/fb/v27.0/oauth/access_token') {
      const long = u.searchParams.get('grant_type') === 'fb_exchange_token';
      oauthCalls.push(long ? 'long_token' : 'token');
      return send(res, 200, { access_token: long ? 'fb-user-long' : 'fb-user-short', token_type: 'bearer', expires_in: 5_184_000 });
    }
    if (m === 'GET' && p === '/fb/v27.0/me/accounts') { oauthCalls.push('pages'); return send(res, 200, { data: fbPages.map((x) => ({ id: x.id, name: x.name, access_token: x.token })) }); }
    const pg = /^\/fb\/v27\.0\/(pg\d+)$/.exec(p);
    if (m === 'GET' && pg) { oauthCalls.push('page_ig'); const x = fbPages.find((y) => y.id === pg[1]); return send(res, 200, x && x.ig ? { id: x.id, instagram_business_account: { id: x.ig } } : { id: pg[1] }); }
    const igu = /^\/fb\/v27\.0\/(igu\d+)$/.exec(p);
    if (m === 'GET' && igu) { oauthCalls.push('ig_me'); return send(res, 200, { id: igu[1], username: `chk_${igu[1]}`, profile_picture_url: `https://cdn.example/${igu[1]}.jpg` }); }
    // Threads · Instagram(graph.facebook.com — §1.1) — 같은 모양(컨테이너 → 상태 → 게시)
    const meta = /^\/(th\/v1\.0|fb\/v27\.0)\/([^/]+)\/(threads|media)$/.exec(p);
    if (m === 'POST' && meta) {
      const ch = meta[1].startsWith('th') ? 'threads' : 'instagram';
      const k = form.reply_to_id ? 'reply' : form.is_carousel_item ? 'item' : form.media_type === 'CAROUSEL' ? 'carousel' : 'single';
      const act = take(`${ch}:${k}`);
      if (act && act.delay) await new Promise((r) => setTimeout(r, act.delay));   // «보내는 중» 을 길게 — 그 사이 다른 실행을 끼운다(item 18)
      if (fail(res, act)) return;
      const rec = { key: `${ch}:${k}`, form };
      if (form.image_url) rec.image_abs = await absOfUrl(form.image_url);
      seen.push(rec);
      const id = `${ch === 'threads' ? 'thc' : 'igc'}${++seq}`;
      kindOf[id] = k;
      return send(res, 200, { id });
    }
    const pub = /^\/(th\/v1\.0|fb\/v27\.0)\/[^/]+\/(threads_publish|media_publish)$/.exec(p);
    if (m === 'POST' && pub) {
      const ch = pub[1].startsWith('th') ? 'threads' : 'instagram';
      const k = kindOf[form.creation_id] === 'reply' ? `${ch}:reply_publish` : `${ch}:publish`;
      if (fail(res, take(k))) return;
      seen.push({ key: k, form, token: form.access_token });
      return send(res, 200, { id: `${ch === 'threads' ? 'thp' : 'igp'}${++seq}` });
    }
    if (m === 'GET' && /^\/(th\/v1\.0|fb\/v27\.0)\/(thc|igc)/.test(p)) { if (fail(res, take('status'))) return; return send(res, 200, { status: 'FINISHED', status_code: 'FINISHED' }); }
    if (m === 'GET' && /^\/(th\/v1\.0|fb\/v27\.0)\/(thp|igp)/.test(p)) return send(res, 200, { permalink: `https://www.threads.net/@planq/post/${p.split('/').pop()}` });
    // Facebook 사진
    if (m === 'POST' && /^\/fb\/v27\.0\/[^/]+\/photos$/.test(p)) {
      if (fail(res, take('facebook:photo'))) return;
      seen.push({ key: 'facebook:photo', form, image_abs: await absOfUrl(form.url) });
      return send(res, 200, { id: `fbph${++seq}`, post_id: `fbp_${seq}` });
    }
    // LinkedIn
    if (m === 'POST' && p === '/la/rest/images') { if (fail(res, take('linkedin:image_init'))) return; const n = ++seq; return send(res, 200, { value: { uploadUrl: `http://127.0.0.1:${PORT}/la/up/${n}`, image: `urn:li:image:${n}` } }); }
    if (m === 'PUT' && p.startsWith('/la/up/')) { if (fail(res, take('linkedin:image_put'))) return; seen.push({ key: 'linkedin:image_put', sha: sha(raw) }); return send(res, 201, undefined, { etag: `"e${++seq}"` }); }
    if (m === 'POST' && p === '/la/rest/posts') { if (fail(res, take('linkedin:post'))) return; seen.push({ key: 'linkedin:post', json }); return send(res, 201, {}, { 'x-restli-id': `urn:li:share:${++seq}` }); }
    if (m === 'POST' && /^\/la\/rest\/socialActions\/.+\/comments$/.test(p)) { const act = take('linkedin:comment'); if (act && act.delay) await new Promise((r) => setTimeout(r, act.delay)); if (fail(res, act)) return; seen.push({ key: 'linkedin:comment', json, parent: decodeURIComponent(p.split('/')[4]) }); return send(res, 201, {}, { 'x-restli-id': `urn:li:comment:${++seq}` }); }
    return send(res, 404, { error: { message: 'no_route' } });
  });
});
const reset = (p = {}) => { hits = {}; plan = p; seen = []; notes.length = 0; };
const H = (k) => hits[k] || 0;

// ── 픽스처 ─────────────────────────────────────────────
const made = { accounts: [], posts: [] };
let ART = null;
let DIR_REL = null;
let origSettings = null;
let CARDS = null;          // v2 media 4장
let FILES = null;          // {plain:[sha png], num:[sha png], plainJpg:[abs], numJpg:[abs], plainAbs, numAbs}
let LEGACY = null;         // v1 media 4장(file = 순번이 구워진 본)

function writeCards() {
  DIR_REL = path.join('social', `chk-lang-${crypto.randomBytes(6).toString('hex')}`);
  const abs = path.join(__dirname, '..', 'uploads', DIR_REL);
  fs.mkdirSync(abs, { recursive: true });
  const w = (name) => { fs.writeFileSync(path.join(abs, name), crypto.randomBytes(2048)); return path.join(abs, name); };
  CARDS = []; LEGACY = [];
  FILES = { plainAbs: [], numAbs: [], plainJpg: [], numJpg: [] };
  for (let i = 0; i < 4; i += 1) {
    FILES.plainAbs.push(w(`c${i}.png`)); FILES.numAbs.push(w(`c${i}-n.png`)); FILES.plainJpg.push(w(`c${i}.jpg`)); FILES.numJpg.push(w(`c${i}-n.jpg`));
    const card = { template: 'problem', headline: `${TAG} 카드 ${i + 1} 제목`, sub: '부제' };
    CARDS.push({ v: 2, file: path.join(DIR_REL, `c${i}.png`), jpg: path.join(DIR_REL, `c${i}.jpg`), nfile: path.join(DIR_REL, `c${i}-n.png`), njpg: path.join(DIR_REL, `c${i}-n.jpg`), w: 1080, h: 1350, mime: 'image/png', template: 'problem', card });
    LEGACY.push({ file: path.join(DIR_REL, `c${i}-n.png`), jpg: path.join(DIR_REL, `c${i}-n.jpg`), w: 1080, h: 1350, mime: 'image/png', template: 'problem', card });
  }
}

async function account(provider, extra = {}) {
  await M.SocialAccount.update({ status: 'revoked' }, { where: { id: made.accounts, provider } });
  const a = await M.SocialAccount.create({
    provider, external_id: `${TAG}${provider}-${crypto.randomBytes(4).toString('hex')}`, display_name: `${TAG} ${provider}`,
    access_token_enc: encrypt(`tok-${provider}`), status: 'active', connected_by: ADMIN_ID, connected_at: new Date(), ...extra,
  });
  made.accounts.push(a.id);
  return a;
}
async function post(provider, acc, { kind = 'carousel', media = CARDS, linkMode = null, firstComment = null, lang = 'ko', body = null } = {}) {
  const p = await M.SocialPost.create({
    article_id: ART, provider, account_id: acc ? acc.id : null, kind, lang, angle: 2000 + made.posts.length,
    body: body || `${TAG} 시험 본문 ${made.posts.length}`, media: kind === 'text' ? null : media, link_mode: linkMode,
    link_url: linkMode ? 'https://planq.kr/insights/x/' : null, first_comment: firstComment,
    status: 'approved', approved_by: ADMIN_ID, approved_at: new Date(), created_by: ADMIN_ID,
  });
  made.posts.push(p.id);
  return p;
}
const send1 = async (acc, p) => (await sender.testSend(acc.id, p.id, ADMIN_ID, { wait: true, adapter: ADAPTER })).post;
const reload = (id) => M.SocialPost.findByPk(id);
const logs = async (id, action) => M.SocialPostLog.count({ where: { post_id: id, action } });

// ── 항목 ─────────────────────────────────────────────
async function item5() {
  for (const ch of ['threads', 'instagram']) {
    reset();
    const a = await account(ch);
    const p = await post(ch, a);
    const done = await send1(a, p);
    const items = seen.filter((x) => x.key === `${ch}:item`);
    const car = seen.find((x) => x.key === `${ch}:carousel`);
    const want = ch === 'instagram' ? FILES.numJpg : FILES.numAbs;
    ok(5, `${ch} 캐러셀 — 낱장 4 + 캐러셀 1 + 게시 1 · children 4 · sent_media_count 4`, done && done.status === 'sent' && items.length === 4 && H(`${ch}:carousel`) === 1 && H(`${ch}:publish`) === 1 && car && car.form.children.split(',').length === 4 && done.sent_media_count === 4, { status: done && done.status, items: items.length, publish: H(`${ch}:publish`), n: done && done.sent_media_count, err: done && done.error_message });
    ok(5, `${ch} 낱장 공개 주소 = 순번 본`, items.length === 4 && items.every((x, i) => x.image_abs === want[i]), items.map((x) => x.image_abs && path.basename(x.image_abs)));
  }
  reset();
  const a = await account('linkedin');
  const p = await post('linkedin', a);
  const done = await send1(a, p);
  const puts = seen.filter((x) => x.key === 'linkedin:image_put').map((x) => x.sha);
  const body = (seen.find((x) => x.key === 'linkedin:post') || {}).json;
  const imgs = body && body.content && body.content.multiImage && body.content.multiImage.images;
  ok(5, 'linkedin multiImage 4장 · altText = 카드 제목 · sent_media_count 4', done && done.status === 'sent' && imgs && imgs.length === 4 && imgs[0].altText.includes('카드 1') && done.sent_media_count === 4, { status: done && done.status, imgs: imgs && imgs.length, err: done && done.error_message });
  ok(5, 'linkedin 올린 바이트 = 순번 본(해시)', puts.length === 4 && puts.every((h, i) => h === sha(fs.readFileSync(FILES.numAbs[i]))), puts.length);
}

async function item6() {
  reset();
  const a = await account('facebook');
  const p = await post('facebook', a);   // kind carousel 이어도 facebook 은 1장
  const done = await send1(a, p);
  const ph = seen.find((x) => x.key === 'facebook:photo');
  ok(6, 'facebook — 순번 없는 0번 1장 · sent_media_count 1', done && done.status === 'sent' && H('facebook:photo') === 1 && ph && ph.image_abs === FILES.plainAbs[0] && done.sent_media_count === 1, { status: done && done.status, file: ph && ph.image_abs && path.basename(ph.image_abs), err: done && done.error_message });
  reset();
  const t = await account('threads');
  const q = await post('threads', t, { kind: 'image', media: CARDS.slice(0, 1) });
  const d2 = await send1(t, q);
  const s = seen.find((x) => x.key === 'threads:single');
  ok(6, 'threads 이미지 1장 — 순번 없는 본', d2 && d2.status === 'sent' && s && s.image_abs === FILES.plainAbs[0] && H('threads:item') === 0, { file: s && s.image_abs && path.basename(s.image_abs) });
}

async function item7() {
  reset({ 'threads:carousel': [400] });
  const a = await account('threads');
  const p = await post('threads', a);
  const done = await send1(a, p);
  const single = seen.find((x) => x.key === 'threads:single');
  ok(7, '캐러셀 400 → 같은 시도에서 1장 대체 · sent · sent_media_count 1 · 게시 1번', done && done.status === 'sent' && done.sent_media_count === 1 && H('threads:publish') === 1 && single && single.image_abs === FILES.plainAbs[0], { status: done && done.status, publish: H('threads:publish'), n: done && done.sent_media_count, err: done && done.error_message });
  ok(7, '원장 carousel_fallback 1줄', (await logs(p.id, 'carousel_fallback')) === 1);
}

async function item8() {
  reset({ 'threads:publish': ['destroy'] });
  const a = await account('threads');
  const p = await post('threads', a);
  const done = await send1(a, p);
  ok(8, '캐러셀 게시 무응답 → failed result_unknown · 1장 대체 0번 · 게시 호출 1번', done && done.status === 'failed' && /^result_unknown/.test(done.error_message || '') && H('threads:single') === 0 && H('threads:publish') === 1, { status: done && done.status, err: done && done.error_message, single: H('threads:single'), publish: H('threads:publish') });
}

async function item9() {
  reset({ 'threads:item': [500] });
  const a = await account('threads');
  const p = await post('threads', a);
  const done = await send1(a, p);
  ok(9, '낱장 500 → 재시도 예약(approved + next_attempt_at) · 1장 대체 0', done && done.status === 'approved' && done.next_attempt_at && H('threads:single') === 0 && H('threads:publish') === 0, { status: done && done.status, single: H('threads:single') });
}

async function item10() {
  reset();
  const a = await account('facebook');
  const p = await post('facebook', a, { media: LEGACY });
  const done = await send1(a, p);
  ok(10, '옛 카드 1장 대상 → failed card_rerender_needed · 외부 호출 0', done && done.status === 'failed' && done.error_message === 'card_rerender_needed' && H('facebook:photo') === 0, { status: done && done.status, err: done && done.error_message });
  reset();
  const t = await account('threads');
  const q = await post('threads', t, { media: LEGACY });
  const d2 = await send1(t, q);
  const items = seen.filter((x) => x.key === 'threads:item');
  ok(10, '옛 카드 캐러셀 대상 → 그대로 나감(구워진 순번 본) · 대체본 없음', d2 && d2.status === 'sent' && items.length === 4 && items.every((x, i) => x.image_abs === FILES.numAbs[i]) && d2.sent_media_count === 4, { status: d2 && d2.status, err: d2 && d2.error_message });
}

const RC = 'Full write-up here:\nhttps://planq.kr/insights/x/';
async function item11() {
  reset();
  let a = await account('threads');
  let p = await post('threads', a, { kind: 'text', linkMode: 'reply', firstComment: RC });
  let done = await send1(a, p);
  const rp = seen.find((x) => x.key === 'threads:reply');
  ok(11, 'threads 본문 sent 뒤 답글 1번 · done · reply_to_id = 게시물 id · 본문에 링크 없음', done && done.status === 'sent' && done.reply_state === 'done' && H('threads:reply_publish') === 1 && rp && rp.form.reply_to_id === done.external_post_id && !/planq\.kr/.test((seen.find((x) => x.key === 'threads:single') || { form: {} }).form.text || ''), { status: done && done.status, reply: done && done.reply_state, err: done && done.reply_error });
  ok(11, '답글 성공 → 계정 reply_ok = 1', (await M.SocialAccount.findByPk(a.id)).reply_ok === true);

  reset({ 'threads:reply': [500] });
  a = await account('threads');
  p = await post('threads', a, { kind: 'text', linkMode: 'reply', firstComment: RC });
  done = await send1(a, p);
  const mid = done && done.reply_state;
  await socialReply.followUp(new Date(Date.now() + 11 * 60_000), { adapter: ADAPTER });
  done = await reload(p.id);
  ok(11, '답글 500 → pending → followUp 에서 done · 답글 게시 1번', mid === 'pending' && done.reply_state === 'done' && H('threads:reply_publish') === 1, { mid, end: done.reply_state, pubs: H('threads:reply_publish') });

  reset({ 'threads:reply': [403] });
  a = await account('threads');
  p = await post('threads', a, { kind: 'text', linkMode: 'reply', firstComment: RC });
  done = await send1(a, p);
  ok(11, '답글 403 → failed · reply_ok 0 · 알림 1 · 본문 재발송 0', done.status === 'sent' && done.reply_state === 'failed' && (await M.SocialAccount.findByPk(a.id)).reply_ok === false && notes.filter((n) => /링크 답글/.test(n.title || '')).length === 1 && H('threads:publish') === 1, { reply: done.reply_state, err: done.reply_error, pubs: H('threads:publish') });

  reset({ 'threads:reply_publish': ['destroy'] });
  a = await account('threads');
  p = await post('threads', a, { kind: 'text', linkMode: 'reply', firstComment: RC });
  done = await send1(a, p);
  await socialReply.followUp(new Date(Date.now() + 11 * 60_000), { adapter: ADAPTER });
  const end = await reload(p.id);
  ok(11, '답글 게시 무응답 → failed reply_unknown · 자동 재시도 0', end.reply_state === 'failed' && /^reply_unknown/.test(end.reply_error || '') && H('threads:reply_publish') === 1 && H('threads:reply') === 1, { err: end.reply_error, pubs: H('threads:reply_publish') });

  // 동시에 두 번 — 점유 UPDATE 로 한 번만
  reset();
  a = await account('threads');
  p = await post('threads', a, { kind: 'text', linkMode: 'reply', firstComment: RC });
  await p.update({ status: 'sent', sent_at: new Date(), external_post_id: 'thp-pre', reply_state: 'pending', reply_attempts: 0 });
  await Promise.all([socialReply.run(p, a, { adapter: ADAPTER }), socialReply.run(p, a, { adapter: ADAPTER })]);
  ok(11, '동시에 두 번 불러도 답글 1개', H('threads:reply_publish') === 1 && (await reload(p.id)).reply_state === 'done', { pubs: H('threads:reply_publish') });

  reset();
  const l = await account('linkedin');
  const lp = await post('linkedin', l, { kind: 'text', linkMode: 'reply', firstComment: RC });
  const ld = await send1(l, lp);
  const c = seen.find((x) => x.key === 'linkedin:comment');
  ok(11, 'linkedin 회사 이름 댓글 1번 · done', ld.reply_state === 'done' && H('linkedin:comment') === 1 && c && c.parent === ld.external_post_id && /organization/.test(c.json.actor), { reply: ld.reply_state, err: ld.reply_error });
}

async function item12() {
  const seq3 = [0, 1, 2].map((nth) => linkModeFor({ provider: 'threads', lang: 'ko', account: { new_account_mode: true, reply_ok: null }, hasEnPage: true, nth }));
  ok(12, '새 계정 모드 3건 → reply·reply·none', seq3.join(',') === 'reply,reply,none', seq3);
  const off = ['threads', 'linkedin', 'instagram', 'facebook'].map((pr) => linkModeFor({ provider: pr, lang: 'ko', account: { new_account_mode: false, reply_ok: null }, hasEnPage: true, nth: 0 }));
  ok(12, '모드 끔 → threads body · linkedin reply · instagram none · facebook body', off.join(',') === 'body,reply,none,body', off);
  ok(12, '답글 못 다는 자리(reply_ok 0) → none', linkModeFor({ provider: 'threads', lang: 'ko', account: { new_account_mode: true, reply_ok: false }, hasEnPage: true, nth: 0 }) === 'none');
  ok(12, '영어 페이지 없는 en → none', linkModeFor({ provider: 'linkedin', lang: 'en', account: null, hasEnPage: false, nth: 0 }) === 'none');
  const L = 'https://planq.kr/insights/x/';
  const t = (mode, body = '본문 끝\n\n#회의록') => composeText({ provider: 'threads', body, link_mode: mode, link_url: L });
  const cnt = (s) => s.split(L).length - 1;
  ok(12, 'none·reply 본문에 주소 0 · body 는 해시태그 앞 1번 · 이미 있으면 안 붙임', cnt(t('none')) === 0 && cnt(t('reply')) === 0 && cnt(t('body')) === 1 && t('body').endsWith('#회의록') && cnt(t('body', `본문 ${L}`)) === 1, t('body'));
  ok(12, '옛 행(link_mode NULL) = 종전 그대로(끝에 덧붙임)', t(null) === `본문 끝\n\n#회의록\n\n${L}`, t(null));
}

async function item14() {
  const [[mv]] = await sequelize.query('SELECT id FROM marketing_videos ORDER BY id LIMIT 1');
  if (!mv) { ok(14, '유일키 — 영상 없음(미측정)', false, 'no marketing_videos'); return; }
  const ins = (lang) => sequelize.query(`INSERT INTO social_posts (marketing_video_id, provider, lang, angle, kind, body, status, created_by, created_at, updated_at) VALUES (?, 'threads', ?, 31999, 'text', '${TAG} 유일키', 'canceled', ?, NOW(), NOW())`, { replacements: [mv.id, lang, ADMIN_ID] });
  let ko = false; let en = false; let dup = false;
  try { await ins('ko'); ko = true; await ins('en'); en = true; await ins('ko'); } catch (e) { dup = e.name === 'SequelizeUniqueConstraintError' || /Duplicate/.test(String((e.original && e.original.message) || e.message)); }
  await sequelize.query('DELETE FROM social_posts WHERE marketing_video_id = ? AND angle = 31999', { replacements: [mv.id] });
  ok(14, '같은 영상·채널·angle — ko·en 한 행씩 됨 · 같은 언어 둘은 거절', ko && en && dup, { ko, en, dup });
}

async function item15() {
  const hooks = [['scene', '회의 끝나고 정리만 한 시간'], ['myth', '회의록이 있으면 된다는 착각'], ['loss', '놓친 질문 하나가 계약을 막는다'], ['number', '결정 셋 중 둘은 업무가 안 된다'], ['question', '팀 회의록은 업무가 되고 있나요']].map(([type, text]) => ({ type, text }));
  const good = { hooks, cards: [], channels: { threads: { hook_index: 4, body: '팀 회의록은 업무가 되고 있나요\n\n결정을 그 자리에서 담당과 마감으로 바꿔 보세요.\n\n다음 회의에서 하나만 바꾼다면 무엇인가요?' } } };
  const codes = (d) => lint.codes(lint.check(d, { body: '' }, { lang: 'ko', newAccount: { threads: true } }));
  ok(15, '좋은 초안 위반 0', codes(good).length === 0, codes(good));
  const bad = (body) => codes({ ...good, channels: { threads: { hook_index: 4, body } } });
  const cases = [
    ['threads_no_question', '팀 회의록은 업무가 되고 있나요\n\n결정을 바꿔 보세요.'],
    ['url', '팀 회의록은 업무가 되고 있나요\n\nhttps://planq.kr 에서 보세요\n\n어떤가요?'],
    ['first_line_mismatch', '전혀 다른 첫 줄\n\n어떤가요?'],
    ['first_line_product', 'PlanQ 로 회의록을 바꾸세요\n\n어떤가요?'],
    ['markdown', '팀 회의록은 업무가 되고 있나요\n\n**결정**을 담당으로 바꾸세요.\n\n어떤가요?'],
    ['markdown', '팀 회의록은 업무가 되고 있나요\n\n## 세 줄 정리\n\n어떤가요?'],
    ['markdown', '팀 회의록은 업무가 되고 있나요\n\n__지금__ 바꾸세요.\n\n어떤가요?'],
  ];
  for (const [code, body] of cases) ok(15, `${code} 잡힘`, bad(body).includes(code), bad(body));
  // 숫자 대조 — 줄 끝 목록 번호(«1.» 다음 줄)·원문 «한 시간» 을 옮긴 «1시간» 은 지어낸 숫자가 아니다 · 원문에 없으면 «1시간» 은 잡는다(대조)
  const numIssues = (body, src) => lint.check({ ...good, channels: { threads: { hook_index: 4, body } } }, { body: src }, { lang: 'ko' }).filter((x) => x.code === 'invented_number').map((x) => x.detail);
  const listBody = '팀 회의록은 업무가 되고 있나요\n\n1.\n회의 전\n2.\n회의 중 정리에 1시간 대신\n\n어떤가요?';
  ok(15, '숫자 — 줄 끝 목록 번호 안 잡힘 · 원문 «한 시간» = 1시간 통과 · 원문에 없으면 1시간 잡힘', numIssues(listBody, '정리에 또 한 시간을 씁니다').length === 0 && numIssues(listBody, '').join() === '1시간', [numIssues(listBody, '정리에 또 한 시간을 씁니다'), numIssues(listBody, '')]);
  // 대조 — 마크다운 아닌 별표·밑줄(곱셈·snake_case)은 안 잡는다
  const plain = bad('팀 회의록은 업무가 되고 있나요\n\n2*3 이나 snake_case__x 는 괜찮다.\n\n어떤가요?');
  ok(15, '마크다운 아닌 * · _ 는 안 잡힘(대조)', !plain.includes('markdown'), plain);
  // 정리가 마크다운을 걷는다 — 글자는 남기고 기호만
  const { normalizeCard } = require('../services/social/socialDraft');
  const nc = normalizeCard({ tag: '**팁**', headline: '## 회의 끝나고?', sub: '__결정__ 셋' }, 'problem', 'ko');
  ok(15, '정리 — 카드 칸의 **·__·# 를 걷고 글자는 남김', nc.tag === '팁' && nc.headline === '회의 끝나고?' && nc.sub === '결정 셋', nc);
  const hk = codes({ ...good, hooks: hooks.slice(0, 4) });
  ok(15, 'hooks_count 잡힘', hk.includes('hooks_count'), hk);
}

async function item16() {
  const jwt = require('jsonwebtoken');
  const member = await M.User.findOne({ where: { email: 'member1@test.planq.kr' }, attributes: ['id'] });
  const tok = jwt.sign({ userId: member.id, id: member.id }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const call = async (method, url, body) => (await fetch(`http://localhost:3003${url}`, { method, headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).status;
  const codes = [await call('POST', '/api/admin/social/posts/1/reply-retry'), await call('PUT', '/api/admin/social/accounts/1', { new_account_mode: false }), await call('POST', '/api/admin/social/articles/1/drafts', { lang: 'en' }), await call('PATCH', '/api/admin/social/posts/1', { link_mode: 'none' })];
  ok(16, '새·바뀐 라우트 비관리자 403', codes.every((c) => c === 403), codes);
}

async function itemLang() {
  reset();
  const a = await account('threads', { lang: 'ko' });
  const p = await post('threads', a, { kind: 'text', lang: 'en' });
  const r = await sender.testSend(a.id, p.id, ADMIN_ID, { wait: true, adapter: ADAPTER });
  ok('L', 'en 게시물을 ko 계정으로 시험 보내기 → lang_mismatch · 외부 호출 0', !r.ok && r.reason === 'lang_mismatch' && Object.keys(hits).length === 0, r);
  const { nextCandidate } = sender;
  const c = await nextCandidate(a, 5, true, null);
  ok('L', 'ko 계정의 다음 후보에 en 게시물이 안 집힘', !(c.post && c.post.id === p.id), c.post ? c.post.id : c.why);
}

// ── 단계 3 — 인스타그램 통합 로그인(4) · 고르기·자리 규칙(3) ─────────────────────────
let APP = null;
let ADMIN_TOK = null;
let appServer = null;
async function startApp() {
  const express = require('express');
  const jwt = require('jsonwebtoken');
  const app = express();
  app.use(express.json());
  app.use('/api/social-oauth', require('../routes/social_oauth'));
  app.use('/api/admin/social', require('../routes/admin_social'));
  app.use((err, req, res, _next) => res.status(500).json({ success: false, message: String(err && err.message) }));
  appServer = await new Promise((r) => { const sv = app.listen(0, '127.0.0.1', () => r(sv)); });
  APP = `http://127.0.0.1:${appServer.address().port}`;
  ADMIN_TOK = jwt.sign({ userId: ADMIN_ID, id: ADMIN_ID }, process.env.JWT_SECRET, { expiresIn: '20m' });
}
const adminFetch = (url, init = {}) => fetch(`${APP}${url}`, { ...init, headers: { Authorization: `Bearer ${ADMIN_TOK}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
/** 연결 한 바퀴 — start → (가짜 동의) → callback. 돌아간 주소의 쿼리를 준다 */
async function oauthFlow(provider, lang, pages) {
  fbPages = pages; oauthCalls = [];
  const r = await adminFetch(`/api/social-oauth/${provider}/start${lang ? `?lang=${lang}` : ''}`);
  const j = await r.json().catch(() => ({}));
  if (!j.success) return { startStatus: r.status, startCode: j.message };
  const au = new URL(j.data.auth_url);
  const cb = await fetch(`${APP}/api/social-oauth/${provider}/callback?state=${au.searchParams.get('state')}&code=fake-code`, { redirect: 'manual' });
  const loc = new URL(cb.headers.get('location'));
  return { au, q: Object.fromEntries(loc.searchParams) };
}
async function trackConnected() {
  const rows = await M.SocialAccount.findAll({ where: { external_id: { [require('sequelize').Op.like]: 'igu%' } }, attributes: ['id'] });
  for (const x of rows) if (!made.accounts.includes(x.id)) made.accounts.push(x.id);
  const li = await M.SocialAccount.findAll({ where: { external_id: { [require('sequelize').Op.like]: `${TAG}%` } }, attributes: ['id'] });
  for (const x of li) if (!made.accounts.includes(x.id)) made.accounts.push(x.id);
}
async function clearIg() {
  await trackConnected();
  await M.SocialAccount.update({ status: 'revoked' }, { where: { id: made.accounts, provider: 'instagram' } });
}

async function item4() {
  const keep = { id: process.env.SOCIAL_META_APP_ID, sec: process.env.SOCIAL_META_APP_SECRET, cfg: process.env.SOCIAL_INSTAGRAM_CONFIG_ID };
  process.env.SOCIAL_META_APP_ID = '1183655357966054';
  process.env.SOCIAL_META_APP_SECRET = 'chk-meta-secret-zz9';
  process.env.SOCIAL_INSTAGRAM_CONFIG_ID = '77001234';
  try {
    await clearIg();
    const u = new URL(providers.authorizeUrl('instagram', 'st'));
    ok(4, '인가 주소 = www.facebook.com/v27.0/dialog/oauth · config_id 있음 · scope 없음 · client_id = Meta 앱 ID',
      u.pathname === '/v27.0/dialog/oauth' && u.searchParams.get('config_id') === '77001234' && !u.searchParams.has('scope') && u.searchParams.get('client_id') === '1183655357966054' && u.searchParams.get('response_type') === 'code',
      u.pathname + u.search.replace(/state=[^&]+/, 'state=…'));
    const f = await oauthFlow('instagram', 'ko', [{ id: 'pg1', name: 'PlanQ 페이지', token: 'page-tok-1', ig: 'igu11' }, { id: 'pg2', name: '빈 페이지', token: 'page-tok-2' }]);
    await trackConnected();
    const acc = await M.SocialAccount.findOne({ where: { provider: 'instagram', external_id: 'igu11' } });
    const tok = acc ? require('../services/social/socialTokens').accessTokenOf(acc) : null;
    ok(4, '교환 5단계 순서 token → long_token → pages → (페이지마다 page_ig → IG 있으면 ig_me)', oauthCalls.join(',') === 'token,long_token,pages,page_ig,ig_me,page_ig', oauthCalls.join(','));
    ok(4, '저장 = IG 비즈니스 id · @이름 · 페이지 토큰(사용자 토큰 아님) · 만료 없음 · ko 자리', f.q && f.q.connected === '1' && acc && acc.display_name === '@chk_igu11' && tok === 'page-tok-1' && acc.token_expires_at === null && acc.lang === 'ko' && acc.status === 'active',
      { q: f.q, name: acc && acc.display_name, tokIsPage: tok === 'page-tok-1', exp: acc && acc.token_expires_at, lang: acc && acc.lang });
    const g = await oauthFlow('instagram', 'en', [{ id: 'pg3', name: 'IG 없는 페이지', token: 'page-tok-3' }]);
    ok(4, 'IG 계정이 달린 페이지 0 → connect_error=no_instagram_account', g.q && g.q.connect_error === 'no_instagram_account', g.q);
    // 인스타그램 게시가 graph.facebook.com 으로 간다(페이지 토큰)
    reset();
    const p = await post('instagram', acc, { kind: 'image', media: CARDS.slice(0, 1) });
    const done = await send1(acc, p);
    const pubTok = (seen.find((x) => x.key === 'instagram:publish') || {}).token;
    ok(4, '게시 = graph.facebook.com/{ig}/media → media_publish · 페이지 토큰으로', done && done.status === 'sent' && H('instagram:single') === 1 && H('instagram:publish') === 1 && pubTok === 'page-tok-1', { status: done && done.status, err: done && done.error_message, pubTok });
    delete process.env.SOCIAL_INSTAGRAM_CONFIG_ID;
    const n = await oauthFlow('instagram', 'ko', []);
    ok(4, '구성 ID 없으면 configured=false · 시작 400 not_configured', !providers.configured('instagram') && n.startStatus === 400 && n.startCode === 'not_configured', n);
  } finally {
    for (const [k, v] of [['SOCIAL_META_APP_ID', keep.id], ['SOCIAL_META_APP_SECRET', keep.sec], ['SOCIAL_INSTAGRAM_CONFIG_ID', keep.cfg]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
}

async function item3() {
  process.env.SOCIAL_META_APP_ID = '1183655357966054';
  process.env.SOCIAL_META_APP_SECRET = 'chk-meta-secret-zz9';
  process.env.SOCIAL_INSTAGRAM_CONFIG_ID = '77001234';
  await clearIg();
  // 후보 2개 → 고르기
  const f = await oauthFlow('instagram', 'ko', [{ id: 'pg4', name: '한국어 페이지', token: 'page-tok-4-secret', ig: 'igu21' }, { id: 'pg5', name: '영어 페이지', token: 'page-tok-5-secret', ig: 'igu22' }]);
  const pick = f.q && f.q.pick;
  const nNow = await M.SocialAccount.count({ where: { provider: 'instagram', external_id: ['igu21', 'igu22'] } });
  ok(3, '후보 2개 → /admin/social?pick=<64 hex>&provider&lang · 아직 연결 0', /^[0-9a-f]{64}$/.test(pick || '') && f.q.provider === 'instagram' && f.q.lang === 'ko' && nNow === 0, { q: f.q, connected: nNow });
  const rows = await M.EphemeralToken.findAll({ where: { kind: 'social_oauth_pick' } });
  const rawEph = JSON.stringify(rows.map((x) => x.payload));
  const peek = await adminFetch(`/api/admin/social/connect-pick/${pick}`);
  const peekRaw = await peek.text();
  ok(3, '고르기 임시 저장·응답에 토큰 평문 없음 · 응답에 이름 2개', rows.length >= 1 && !rawEph.includes('page-tok-4-secret') && !rawEph.includes(pick) && peek.status === 200 && !/page-tok|access_token/.test(peekRaw) && peekRaw.includes('@chk_igu21') && peekRaw.includes('@chk_igu22'), { eph: rows.length, peek: peek.status });
  const other = await adminFetch(`/api/admin/social/connect-pick/${'0'.repeat(64)}`);
  const p1 = await adminFetch(`/api/admin/social/connect-pick/${pick}`, { method: 'POST', body: JSON.stringify({ external_id: 'igu21' }) });
  const p2 = await adminFetch(`/api/admin/social/connect-pick/${pick}`, { method: 'POST', body: JSON.stringify({ external_id: 'igu22' }) });
  await trackConnected();
  const a21 = await M.SocialAccount.findOne({ where: { provider: 'instagram', external_id: 'igu21' } });
  ok(3, '하나 고르기 → 그 계정만 ko 자리에 · 같은 토큰 두 번째 = 404 · 없는 토큰 404', p1.status === 200 && p2.status === 404 && other.status === 404 && a21 && a21.lang === 'ko' && a21.status === 'active'
    && (await M.SocialAccount.count({ where: { provider: 'instagram', external_id: 'igu22' } })) === 0, { p1: p1.status, p2: p2.status, other: other.status });
  // 같은 외부 계정을 다른 언어 자리에 → lang_conflict
  const c = await oauthFlow('instagram', 'en', [{ id: 'pg4', name: '한국어 페이지', token: 'page-tok-4b', ig: 'igu21' }]);
  const still = await M.SocialAccount.findOne({ where: { provider: 'instagram', external_id: 'igu21' } });
  ok(3, '한국어 자리 계정을 영어 자리로 → lang_conflict · 그대로 ko', c.q && c.q.connect_error === 'lang_conflict' && still.lang === 'ko' && still.status === 'active', c.q);
  // 찬 자리에 다른 계정 → slot_taken
  const d = await oauthFlow('instagram', 'ko', [{ id: 'pg6', name: '다른 페이지', token: 'page-tok-6', ig: 'igu23' }]);
  ok(3, '찬 ko 자리에 다른 계정 → slot_taken · 연결 0', d.q && d.q.connect_error === 'slot_taken' && (await M.SocialAccount.count({ where: { external_id: 'igu23' } })) === 0, d.q);
  // 영어 자리는 비어 있으니 다른 계정은 된다 · 다시 연결하면 reply_ok NULL
  const e = await oauthFlow('instagram', 'en', [{ id: 'pg6', name: '다른 페이지', token: 'page-tok-6', ig: 'igu23' }]);
  await trackConnected();
  const en = await M.SocialAccount.findOne({ where: { provider: 'instagram', external_id: 'igu23' } });
  await still.update({ reply_ok: false });
  await M.SocialAccount.update({ status: 'revoked' }, { where: { id: en.id } });
  const back = await oauthFlow('instagram', 'ko', [{ id: 'pg4', name: '한국어 페이지', token: 'page-tok-4c', ig: 'igu21' }]);
  await still.reload();
  ok(3, '빈 en 자리엔 다른 계정 연결됨 · 같은 계정 다시 연결 → reply_ok NULL(권한 다시 모름)', e.q && e.q.connected === '1' && en && en.lang === 'en' && back.q && back.q.connected === '1' && still.reply_ok === null, { e: e.q, back: back.q, reply_ok: still.reply_ok });
  await clearIg();
}

// ── 단계 4 — 한/영 자리(1·2·13) ─────────────────────────────────────────
async function setReadyRaw(ready, quota = 5) {
  await (await M.PlatformSetting.findOne({ order: [['id', 'ASC']] })).update({ social_ready: ready, social_daily_quota: quota });
}
/** 자리 계정 — 다른 언어 자리를 건드리지 않는다(같은 provider·lang 의 앞 [확인용] 계정만 revoked) */
async function slotAccount(provider, lang, tok) {
  await M.SocialAccount.update({ status: 'revoked' }, { where: { id: made.accounts, provider, lang } });
  const a = await M.SocialAccount.create({
    provider, lang, external_id: `${TAG}${provider}-${lang}-${crypto.randomBytes(4).toString('hex')}`, display_name: `${TAG} ${provider} ${lang}`,
    access_token_enc: encrypt(tok), status: 'active', connected_by: ADMIN_ID, connected_at: new Date(),
  });
  made.accounts.push(a.id);
  return a;
}
const containerTokenFor = (body) => { const c = seen.find((x) => x.key === 'threads:single' && String(x.form.text || '').startsWith(body)); return c ? c.form.access_token : null; };

async function item1() {
  reset();
  await M.SocialAccount.update({ status: 'revoked' }, { where: { id: made.accounts } });
  await setReadyRaw({ threads: { ko: true, en: true } });
  const ko = await slotAccount('threads', 'ko', 'tok-ko');
  const en = await slotAccount('threads', 'en', 'tok-en');
  if (CONTROL_LANG) {   // 양성 대조 — 두 계정의 토큰을 바꿔 «틀린 언어 계정이 보냈다» 와 같은 흔적을 만든다. 아래 검사가 FAIL 해야 검사가 진짜다
    await ko.update({ access_token_enc: encrypt('tok-en') }); await en.update({ access_token_enc: encrypt('tok-ko') });
  }
  const pKo = await post('threads', null, { kind: 'text', lang: 'ko', body: `${TAG} 한국어 글 ${crypto.randomBytes(3).toString('hex')}` });
  const pEn = await post('threads', null, { kind: 'text', lang: 'en', body: `${TAG} English post ${crypto.randomBytes(3).toString('hex')}` });
  const r = await sender.tick({ adapter: ADAPTER });
  const [a, b] = [await reload(pKo.id), await reload(pEn.id)];
  ok(1, 'ko·en 계정 둘 + 주인 없는 ko·en 게시물 → tick → 각자 자기 언어 계정으로만(가짜 공급자가 받은 토큰)',
    a.status === 'sent' && b.status === 'sent' && a.account_id === ko.id && b.account_id === en.id && containerTokenFor(pKo.body) === 'tok-ko' && containerTokenFor(pEn.body) === 'tok-en',
    { ko: [a.status, a.account_id === ko.id, containerTokenFor(pKo.body)], en: [b.status, b.account_id === en.id, containerTokenFor(pEn.body)], claimed: r.claimed });
  if (CONTROL_LANG) return;
  // en 계정만 있을 때 ko 게시물은 approved 그대로
  reset();
  await M.SocialAccount.update({ status: 'revoked' }, { where: { id: ko.id } });
  const pKo2 = await post('threads', null, { kind: 'text', lang: 'ko', body: `${TAG} 한국어 대기 ${crypto.randomBytes(3).toString('hex')}` });
  await sender.tick({ adapter: ADAPTER });
  const c = await reload(pKo2.id);
  ok(1, 'en 계정만 있을 때 ko 게시물 → approved 그대로 · 외부 호출 0', c.status === 'approved' && !c.account_id && H('threads:single') === 0, { status: c.status, calls: hits });
  // 점유 문 자체도 언어를 본다 — ko 계정으로 en 게시물을 집으면 0행
  const pEn2 = await post('threads', null, { kind: 'text', lang: 'en' });
  const claimed = await require('../services/social/socialTransition').claimForSend(pEn2.id, ko.id, { by: 'test', userId: ADMIN_ID }, null, 'ko');
  ok(1, 'claimForSend(en 게시물, ko 계정, lang ko) → 0행 · approved 그대로', claimed === null && (await reload(pEn2.id)).status === 'approved');
  await M.SocialPost.update({ status: 'canceled' }, { where: { id: [pKo2.id, pEn2.id] } });
}

async function item2() {
  const settings = require('../services/social/socialSettings');
  // 옛 모양 → ko 로 읽힘
  await setReadyRaw({ threads: true, linkedin: false });
  const s0 = await settings.getSettings();
  ok(2, '옛 모양 {threads:true} 을 읽으면 ko true · en false', s0.ready.threads.ko === true && s0.ready.threads.en === false && s0.ready.linkedin.ko === false, s0.ready.threads);
  // ko 만 켬 → en 은 안 집힘
  reset();
  await setReadyRaw({ threads: { ko: true, en: false } });
  await M.SocialAccount.update({ status: 'revoked' }, { where: { id: made.accounts } });
  await slotAccount('threads', 'en', 'tok-en2');
  const pEn = await post('threads', null, { kind: 'text', lang: 'en' });
  await sender.tick({ adapter: ADAPTER });
  ok(2, 'ko 만 준비됨 → en 게시물 안 집힘(approved · 외부 호출 0)', (await reload(pEn.id)).status === 'approved' && H('threads:single') === 0, hits);
  await M.SocialPost.update({ status: 'canceled' }, { where: { id: pEn.id } });
  // 켜기 = 그 자리에 sent 증명이 있어야
  const proven = await settings.provenSlots();
  let notProven = null; try { await settings.update({ provider: 'linkedin', lang: 'en', ready: true }); } catch (e) { notProven = e.code; }
  let badLang = null; try { await settings.update({ provider: 'youtube', lang: 'en', ready: true }); } catch (e) { badLang = e.code; }
  const okKo = await settings.update({ provider: 'instagram', lang: 'ko', ready: true }).then(() => true).catch((e) => e.code);
  let igEn = null; try { await settings.update({ provider: 'instagram', lang: 'en', ready: true }); } catch (e) { igEn = e.code; }
  ok(2, '켜기 — 증명 없는 자리 409 not_proven(instagram en · linkedin en) · 증명된 instagram ko 는 켜짐 · youtube en = bad_lang',
    !proven.has('linkedin:en') && notProven === 'not_proven' && !proven.has('instagram:en') && igEn === 'not_proven' && proven.has('instagram:ko') && okKo === true && badLang === 'bad_lang',
    { notProven, igEn, okKo, badLang, proven: [...proven].filter((x) => /threads|instagram|linkedin/.test(x)) });
  // 자동 꺼짐은 그 자리만
  await setReadyRaw({ threads: { ko: true, en: true } });
  const off = await settings.forceOff('threads', 'en', 'chk');
  const s1 = await settings.getSettings();
  ok(2, 'forceOff(threads, en) → en 만 꺼짐 · ko 그대로', off === true && s1.ready.threads.en === false && s1.ready.threads.ko === true, s1.ready.threads);
}

async function item13() {
  const s1 = await adminFetch('/api/social-oauth/youtube/start?lang=en');
  const s2 = await adminFetch('/api/social-oauth/threads/start');
  const j1 = await s1.json(); const j2 = await s2.json();
  ok(13, 'start?lang=en (youtube) = 400 bad_lang · lang 없음 = 400 bad_lang', s1.status === 400 && j1.message === 'bad_lang' && s2.status === 400 && j2.message === 'bad_lang', [s1.status, j1.message, s2.status, j2.message]);
  await M.SocialAccount.update({ status: 'revoked' }, { where: { id: made.accounts } });
  await slotAccount('threads', 'en', 'tok-en3');
  await slotAccount('youtube', 'en', 'tok-yt-en');
  const pv = await require('../services/video/marketingVideo').previewPublish([]);
  let yt = null; try { await require('../services/video/youtubeUpload').uploadProjects({ project_ids: [1] }, ADMIN_ID, { dry: true }); } catch (e) { yt = e.code; }
  let bf = null; try { await require('../services/social/socialBackfill').backfill('threads', ADMIN_ID, { dry: true, onlyMarketingVideoIds: [] }); } catch (e) { bf = e.code; }
  ok(13, 'en 계정만 있으면 영상 길은 «연결 안 됨» — 발행 미리보기 connected 에 없음 · 유튜브 올리기 youtube_not_connected · 백필 not_connected',
    !pv.connected.includes('threads') && !pv.connected.includes('youtube') && yt === 'youtube_not_connected' && bf === 'not_connected', { connected: pv.connected, yt, bf });
  await M.SocialAccount.update({ status: 'revoked' }, { where: { id: made.accounts } });
}

// ── §4.7 영상 게시물 글 — 링크 위치·threads 해시태그·검사(copy_v 2 만) ──────────
async function item17() {
  const MV = require('../services/video/marketingVideo');
  const { composeText } = require('../services/social/adapters/common');
  const yid = 'chkV' + crypto.randomBytes(4).toString('hex').slice(0, 7);
  const baseMeta = { title: `${TAG} 영상 #Shorts`, description: `회의 뒤 할 일이 사라진다면\nhttps://planq.kr`, tags: ['회의록', '업무관리', 'PlanQ'],
    sns: { threads: '회의 끝나면 할 일이 흩어진다\n결정을 바로 담당과 마감으로.\n여러분 팀은 회의록을 누가 쓰나요?', instagram: '회의 끝나면 할 일이 흩어진다\n저장해 두고 다음 회의에 써 보세요.', facebook: '회의 끝나면 할 일이 흩어진다\n결정을 바로 담당과 마감으로 바꾸는 방법입니다.', linkedin: '회의 끝나면 할 일이 흩어진다\n결정을 바로 담당과 마감으로.\n여러분 팀은 어떻게 하시나요?' } };
  // 옛 호출(linkMode 없음) = 종전 그대로(대조)
  const old = MV.snsBody('threads', baseMeta, yid, 'short');
  ok(17, '옛 메타(linkMode 없음) — 본문에 유튜브 링크·#PlanQ 그대로(종전)', old.body.includes(`shorts/${yid}`) && /#PlanQ/.test(old.body) && old.link_mode === undefined, old.body.slice(-80));
  const r = MV.snsBody('threads', baseMeta, yid, 'short', { linkMode: 'reply' });
  ok(17, 'reply — 본문에 링크 없음 · link_url = 유튜브 · 첫 답글에 그 주소 · threads 해시태그에 #PlanQ 없음',
    !r.body.includes('youtube') && r.link_url.includes(yid) && r.first_comment.includes(yid) && !/#PlanQ/.test(r.body) && /#\S+$/.test(r.body), r);
  const b = MV.snsBody('facebook', baseMeta, yid, 'short', { linkMode: 'body' });
  const sent = composeText({ provider: 'facebook', body: b.body, link_url: b.link_url, link_mode: 'body' });
  ok(17, 'body — 저장 본문엔 링크 없음 · 보낼 글(composeText)엔 본문과 해시태그 사이에 링크', !b.body.includes(yid) && sent.includes(yid) && sent.indexOf(yid) < sent.lastIndexOf('#'), sent.slice(-120));
  const n = MV.snsBody('instagram', baseMeta, yid, 'short', { linkMode: 'none' });
  ok(17, 'none — 링크·첫 답글 없음', !n.link_url && !n.first_comment && !n.body.includes(yid), n);
  // 검사 — 영상 글에 해당하는 것만
  const vi = (body, na = false) => lint.codes(lint.videoTextIssues('linkedin', body, { lang: 'ko', newAccount: na }));
  const cases = [
    ['hook_long', '회의가 끝나고 나면 아무도 무엇을 해야 하는지 모르는 상태로 각자 자리로 돌아간다\n방법.'],
    ['first_line_product', 'PlanQ 로 회의를 바꾸세요\n방법.'],
    ['markdown', '회의 끝나면 할 일이 흩어진다\n**결정**을 담당으로.'],
    ['new_account_sales', '회의 끝나면 할 일이 흩어진다\n지금 무료 체험으로 시작하세요.', true],
  ];
  for (const [code, body, na] of cases) ok(17, `영상 글 검사 — ${code} 잡힘`, vi(body, na).includes(code), vi(body, na));
  ok(17, '영상 글 검사 — 좋은 글 0 · 훅 5개·카드·숫자 대조 같은 소재 검사는 안 함', vi(baseMeta.sns.linkedin).length === 0, vi(baseMeta.sns.linkedin));

  // publishOne — copy_v 2 메타면 행에 link_mode·first_comment, 옛 메타면 NULL(대조)
  await M.SocialAccount.update({ status: 'revoked' }, { where: { id: made.accounts } });
  const thr = await slotAccount('threads', 'ko', 'tok-v');
  await thr.update({ new_account_mode: true, reply_ok: null });
  const mk = async (meta, label) => {
    const p = await M.VideoProject.create({ title: `${TAG} ${label}`, mode: 'instruction', brief: `${TAG} 시험`, status: 'awaiting_link', variant: 'short', aspects: ['portrait'], youtube_meta: meta, created_by: ADMIN_ID });
    const v = await M.VideoVersion.create({ project_id: p.id, version_no: 1, script: { title: TAG }, source: 'human', status: 'rendered', approved_by: ADMIN_ID, approved_at: new Date(), outputs: [{ aspect: 'portrait', file: 'videos/none.mp4', bytes: 1, seconds: 20 }] });
    await p.update({ approved_version_id: v.id, current_version_id: v.id });
    videoMade.projects.push(p.id); videoMade.versions.push(v.id);
    return p;
  };
  const p2 = await mk({ ...baseMeta, copy_v: 2 }, '영상 글 판 2');
  const yid2 = 'chkW' + crypto.randomBytes(4).toString('hex').slice(0, 7);
  await MV.publishOne({ project_id: p2.id, youtube_video_id: yid2 }, ADMIN_ID);
  const mv2 = await M.MarketingVideo.findOne({ where: { video_project_id: p2.id } });
  const rows = await M.SocialPost.findAll({ where: { marketing_video_id: mv2.id } });
  const by = Object.fromEntries(rows.map((x) => [x.provider, x]));
  ok(17, 'publishOne(copy_v 2) — threads reply(첫 답글 = 유튜브) · instagram none · facebook body · 본문엔 링크 없음 · lang ko',
    by.threads && by.threads.link_mode === 'reply' && String(by.threads.first_comment).includes(yid2) && by.instagram.link_mode === 'none' && !by.instagram.link_url
    && by.facebook.link_mode === 'body' && rows.every((x) => !String(x.body).includes(yid2) && x.lang === 'ko') && by.threads.status === 'approved',
    rows.map((x) => [x.provider, x.link_mode, x.status, !!x.first_comment]));
  const p1 = await mk({ ...baseMeta }, '영상 옛 메타');
  const yid1 = 'chkX' + crypto.randomBytes(4).toString('hex').slice(0, 7);
  await MV.publishOne({ project_id: p1.id, youtube_video_id: yid1 }, ADMIN_ID);
  const mv1 = await M.MarketingVideo.findOne({ where: { video_project_id: p1.id } });
  const rows1 = await M.SocialPost.findAll({ where: { marketing_video_id: mv1.id } });
  ok(17, 'publishOne(옛 메타 — 대조) — link_mode NULL · threads 본문에 유튜브 링크(종전)',
    rows1.every((x) => x.link_mode == null) && String(rows1.find((x) => x.provider === 'threads').body).includes(yid1), rows1.map((x) => [x.provider, x.link_mode]));
  await M.SocialAccount.update({ status: 'revoked' }, { where: { id: made.accounts } });
}

// ── Fable 완료 검증 FAIL 고침 (2026-12-13) ─────────────────────────────
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 5000) { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(20); } return false; }
async function sentReplyPost(state, extra = {}) {
  const a = await account('threads');
  const p = await post('threads', a, { kind: 'text', linkMode: 'reply', firstComment: RC });
  await p.update({ status: 'sent', sent_at: new Date(Date.now() - 30 * 60_000), external_post_id: `thp-pre-${p.id}`, reply_state: state, reply_attempts: state === 'failed' ? 3 : 0, reply_error: state === 'failed' ? 'fake_500' : null, ...extra });
  return { a, p };
}
/** 양성 대조 — 점유 칸(reply_claimed_at)을 UPDATE 에서 빼 옛 «시도 횟수만 비교» 점유로 되돌린다 */
function stripClaimForControl() {
  const orig = M.SocialPost.update.bind(M.SocialPost);
  M.SocialPost.update = (values, options) => {
    if (values && 'reply_claimed_at' in values && options && options.where && 'reply_claimed_at' in options.where) {
      const v = { ...values }; delete v.reply_claimed_at;
      const w = { ...options.where }; delete w.reply_claimed_at;
      return orig(v, { ...options, where: w });
    }
    return orig(values, options);
  };
}
async function item18() {
  // A — [다시 달기] 즉시 실행이 공급자에 닿아 있는 동안 2분 followUp 이 같은 행을 본다 → 답글 1개
  reset({ 'threads:reply': [{ delay: 800 }] });
  let { p } = await sentReplyPost('failed');
  const r = await adminFetch(`/api/admin/social/posts/${p.id}/reply-retry`, { method: 'POST' });
  const inFlight = await until(() => H('threads:reply') >= 1, 3000);
  const fu = await socialReply.followUp(new Date(), { adapter: ADAPTER });
  await until(async () => (await reload(p.id)).reply_state !== 'pending', 6000);
  let end = await reload(p.id);
  ok(18, 'A: 다시 달기 실행 중 + followUp → 공급자 답글 정확히 1번 · done', r.status === 200 && inFlight && H('threads:reply') === 1 && H('threads:reply_publish') === 1 && end.reply_state === 'done' && !end.reply_claimed_at, { http: r.status, inFlight, reply: H('threads:reply'), pubs: H('threads:reply_publish'), state: end.reply_state, fu: fu.results });

  // B — followUp 두 번이 겹침(첫 실행이 공급자에 닿은 뒤 두 번째가 같은 행을 읽음) → 1번
  reset({ 'threads:reply': [{ delay: 800 }] });
  ({ p } = await sentReplyPost('pending'));
  const f1 = socialReply.followUp(new Date(), { adapter: ADAPTER });
  const inFlight2 = await until(() => H('threads:reply') >= 1, 3000);
  const f2 = await socialReply.followUp(new Date(), { adapter: ADAPTER });
  await f1;
  end = await reload(p.id);
  ok(18, 'B: followUp 두 번 겹침 → 공급자 답글 1번 · 두 번째는 건너뜀', inFlight2 && H('threads:reply') === 1 && H('threads:reply_publish') === 1 && end.reply_state === 'done', { reply: H('threads:reply'), pubs: H('threads:reply_publish'), f2: f2.results.filter((x) => x.id === p.id) });
  if (CONTROL_CLAIM) return;

  // C — 오래 남은 점유(프로세스가 죽음) → failed reply_unknown · 공급자 0 · 알림 1 · 막 잡은 점유는 그대로
  reset();
  ({ p } = await sentReplyPost('pending', { reply_claimed_at: new Date(Date.now() - (socialReply.STALE_MS + 60_000)), reply_attempts: 1 }));
  const { p: fresh } = await sentReplyPost('pending', { reply_claimed_at: new Date(Date.now() - 60_000), reply_attempts: 1 });
  await socialReply.followUp(new Date(), { adapter: ADAPTER });
  end = await reload(p.id);
  const fr = await reload(fresh.id);
  ok(18, 'C: 오래된 점유 → failed reply_unknown(자동 재발송 0) · 알림 1 · 막 잡은 점유는 pending 그대로', end.reply_state === 'failed' && /^reply_unknown/.test(end.reply_error || '') && !end.reply_claimed_at && H('threads:reply') === 0 && notes.filter((n) => /결과 확인 안 됨/.test(n.title || '')).length === 1 && fr.reply_state === 'pending' && !!fr.reply_claimed_at, { err: end.reply_error, reply: H('threads:reply'), fresh: fr.reply_state });

  // D — 점유를 잃은 실행의 결과는 적지 않는다(사이에 다시 달기로 바뀐 행을 덮지 않음)
  const T = require('../services/social/socialTransition');
  const x = await T.noteReply(fresh.id, 'done', { external_id: 'late', claim: new Date(Date.now() - 999_000) });
  ok(18, 'D: 다른 점유 시각으로 온 결과 → 아무것도 안 바꿈', x.claimLost === true && (await reload(fresh.id)).reply_state === 'pending');
}

async function item19() {
  // 2 — Threads 답글 권한
  const tu = new URL(providers.authorizeUrl('threads', 'st'));
  ok(19, 'Threads 인가 주소 scope 에 threads_manage_replies', (tu.searchParams.get('scope') || '').split(',').includes('threads_manage_replies'), tu.searchParams.get('scope'));
  const lu = new URL(providers.authorizeUrl('linkedin', 'st'));
  ok(19, 'LinkedIn 인가 주소 scope 에 w_organization_social_feed(회사 댓글)', (lu.searchParams.get('scope') || '').split(' ').includes('w_organization_social_feed'), lu.searchParams.get('scope'));

  // 3 — LinkedIn 댓글은 평문(이스케이프 없음) · 게시물 commentary 는 그대로 이스케이프
  reset();
  const l = await account('linkedin');
  const RCU = '전체 글은 여기에서:\nhttps://planq.kr/insights/x/?utm_source=linkedin&utm_medium=social';
  const lp = await post('linkedin', l, { kind: 'text', linkMode: 'reply', firstComment: RCU, body: `${TAG} 본문 (괄호) *별* _밑줄_` });
  const ld = await send1(l, lp);
  const c = seen.find((x) => x.key === 'linkedin:comment');
  const body = (seen.find((x) => x.key === 'linkedin:post') || { json: {} }).json.commentary || '';
  ok(19, 'LinkedIn 댓글 text = 첫 답글 그대로(utm_source 에 \\ 없음) · 본문 commentary 는 이스케이프', ld.reply_state === 'done' && c && c.json.message.text === RCU && /\\\(/.test(body), { text: c && c.json.message.text, body });

  // 4 — self_check.passed = 마지막 상태
  const { passedOf } = require('../services/social/socialDraft');
  const stale = { first_line: { ok: false }, numbers: { ok: true } };
  ok(19, 'passed: lint_after=[] · 고친 글을 받음 → true · 검토가 문제를 찾았는데 고친 글을 안 받음 → false · 위반 남음 → false', passedOf([], stale, true) === true && passedOf([], stale, false) === false && passedOf([{ code: 'url' }], { a: { ok: true } }, true) === false && passedOf([], null, true) === false);

  // 5 — 지어낸 숫자: 수+단위 · 쓰이지 않은 훅도 · checkPost 첫 줄
  const hooks = [['scene', '회의 끝나고 정리만 60시간'], ['myth', '회의록이 있으면 된다는 착각'], ['loss', '놓친 질문 하나가 계약을 막는다'], ['number', '결정 셋 중 둘은 업무가 안 된다'], ['question', '팀 회의록은 업무가 되고 있나요']].map(([type, text]) => ({ type, text }));
  const ch = { threads: { hook_index: 4, body: '팀 회의록은 업무가 되고 있나요\n\n정리에 60분을 씁니다.\n\n어떤가요?' } };
  const inv = (src, h = hooks, c = ch) => lint.check({ hooks: h, cards: [], channels: c }, { body: src }, { lang: 'ko' }).filter((x) => x.code === 'invented_number');
  const en = (body, src) => lint.check({ hooks: [{ type: 'question', text: 'Is it?' }], cards: [], channels: { threads: { hook_index: 0, body } } }, { body: src }, { lang: 'en' }).filter((x) => x.code === 'invented_number').map((x) => x.detail);
  ok(19, '수+단위: «60 hours» vs 원문 «60 minutes» 잡힘 · «60 minutes» 는 통과(대조) · 원문 «60분» 이면 «60 minutes» 통과', en('Is it?\n\nIt takes 60 hours.\n\nWhy?', 'Meetings take 60 minutes.').join() === '60 hours' && en('Is it?\n\nIt takes 60 minutes.\n\nWhy?', 'Meetings take 60 minutes.').length === 0 && en('Is it?\n\nIt takes 60 minutes.\n\nWhy?', '회의는 60분 걸린다').length === 0, [en('Is it?\n\nIt takes 60 hours.\n\nWhy?', 'Meetings take 60 minutes.'), en('Is it?\n\nIt takes 60 minutes.\n\nWhy?', 'Meetings take 60 minutes.')]);
  const hookInv = inv('회의는 60분 걸린다');
  ok(19, '쓰이지 않은 훅(0번 «60시간» — 원문 60분)도 invented_number · 본문 60분은 통과(대조)', hookInv.length === 1 && hookInv[0].hook === 0 && hookInv[0].detail === '60시간', hookInv);
  const annotated = lint.annotateHooks(hooks, hookInv);
  const setRow = { hooks: annotated, channels: { threads: { hook_index: 4 } } };
  const cp = (b) => lint.codes(lint.checkPost({ provider: 'threads', lang: 'ko', kind: 'text', body: b }, setRow));
  ok(19, 'checkPost: 사람이 «60시간» 훅을 첫 줄로 → invented_number 경고 · 원래 훅이면 없음(대조)', cp('회의 끝나고 정리만 60시간\n\n정리하세요.\n\n어떤가요?').includes('invented_number') && !cp('팀 회의록은 업무가 되고 있나요\n\n정리하세요.\n\n어떤가요?').includes('invented_number'), [cp('회의 끝나고 정리만 60시간\n\n정리하세요.\n\n어떤가요?'), cp('팀 회의록은 업무가 되고 있나요\n\n정리하세요.\n\n어떤가요?')]);

  // 6 — 옛 카드 card_rerender_needed → [다시 보내기] 가 v2 로 다시 찍고 줄 세움 · 자동 꺼짐에 안 셈
  reset();
  const fb = await account('facebook');
  const fails = [];
  for (let i = 0; i < 3; i += 1) { const q = await post('facebook', fb, { media: LEGACY.slice(0, 1), kind: 'image' }); fails.push(await send1(fb, q)); }
  const { readyOf } = require('../services/social/socialSettings');
  await setReadyRaw({ facebook: { ko: true } });
  const autoOff = require('../services/social/socialAutoOff');
  const off = await autoOff.checkAutoOff(fb);
  ok(19, 'card_rerender_needed 3건 연속 → 자동 꺼짐 안 함', fails.every((d) => d && d.error_message === 'card_rerender_needed') && off === false, { errs: fails.map((d) => d && d.error_message), off });
  const rr = await adminFetch(`/api/admin/social/posts/${fails[0].id}/retry`, { method: 'POST' });
  const rj = await rr.json().catch(() => ({}));
  const after = await reload(fails[0].id);
  const v2 = Array.isArray(after.media) && after.media.length === 1 && after.media[0].v === 2 && !!socialMedia.cardPath(after.media[0], { fmt: 'png', numbered: false });
  const r0 = rerenderCalls;
  ok(19, '[다시 보내기] → v2 로 다시 찍고(렌더 1번) approved(같은 이유 재실패 고리 없음)', rr.status === 200 && after.status === 'approved' && v2 && r0 === 1, { http: rr.status, msg: rj.message, status: after.status, v: after.media && after.media[0] && after.media[0].v, rerender: r0 });
  const again = await send1(fb, after);
  ok(19, '다시 찍은 행 발송 → sent(순번 없는 본 1장)', again && again.status === 'sent' && H('facebook:photo') === 1, { status: again && again.status, err: again && again.error_message });
  void readyOf;

  // 7 — 인스타그램 캐러셀 12장 → 실제 10장 · sent_media_count 10
  reset();
  const ig = await account('instagram');
  const twelve = Array.from({ length: 12 }, (_, i) => CARDS[i % 4]);
  const q = await post('instagram', ig, { media: twelve });
  const d = await send1(ig, q);
  ok(19, '인스타그램 12장 → 낱장 10 · sent_media_count 10', d && d.status === 'sent' && H('instagram:item') === 10 && d.sent_media_count === 10, { status: d && d.status, items: H('instagram:item'), count: d && d.sent_media_count, err: d && d.error_message });
}
const videoMade = { projects: [], versions: [] };
async function cleanupVideo() {
  if (!videoMade.projects.length) return 0;
  const mvs = await M.MarketingVideo.findAll({ where: { video_project_id: videoMade.projects }, attributes: ['id'] });
  const ids = mvs.map((x) => x.id);
  if (ids.length) {
    const ps = await M.SocialPost.findAll({ where: { marketing_video_id: ids }, attributes: ['id'] });
    await M.SocialPostLog.destroy({ where: { post_id: ps.map((x) => x.id) } });
    await M.SocialPost.destroy({ where: { marketing_video_id: ids } });
    await M.MarketingVideo.destroy({ where: { id: ids } });
  }
  await M.VideoVersion.destroy({ where: { id: videoMade.versions } });
  await M.VideoProject.destroy({ where: { id: videoMade.projects }, force: true });
  return M.VideoProject.count({ where: { id: videoMade.projects }, paranoid: false });
}

// ── 실행 ─────────────────────────────────────────────
(async () => {
  let code = 1;
  try {
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    PORT = server.address().port;
    const base = `http://127.0.0.1:${PORT}`;
    providers.setHostsForTest({ threadsGraph: `${base}/th`, fbGraph: `${base}/fb`, fbVideo: `${base}/fb`, liApi: `${base}/la`, liWww: `${base}/lw` });
    process.env.SOCIAL_MEDIA_BASE_URL = base;
    const { BLOG_WHERE } = require('../services/publicContent');
    ART = (await M.HelpArticle.findOne({ where: BLOG_WHERE, attributes: ['id'] })).id;
    const ps = await M.PlatformSetting.findOne({ order: [['id', 'ASC']] });
    origSettings = { social_ready: ps.social_ready, social_daily_quota: ps.social_daily_quota };
    writeCards();
    if (CONTROL_LANG) {
      await item1();
    } else if (CONTROL_CLAIM) {
      stripClaimForControl();
      await startApp(); await item18();
    } else if (CONTROL) {
      retry.classify = () => 'final';   // 무응답도 «확실히 거절» 로 보게 — item 8 이 FAIL 해야 검사가 진짜다
      await item8();
    } else {
      await item5(); await item6(); await item7(); await item8(); await item9(); await item10();
      await item11(); await item12(); await item14(); await item15(); await item16(); await itemLang();
      await startApp(); await item4(); await item3();
      await item1(); await item2(); await item13();
      await item17();
      await item18(); await item19();
    }
    const failed = results.filter((r) => !r.pass);
    if (CONTROL_CLAIM) {
      const c18 = results.filter((r) => r.item === 18);
      const caught = c18.length === 2 && c18.every((r) => !r.pass);
      console.log(`\n양성 대조(claim): 점유를 빼면 item 18 A·B ${caught ? 'FAIL — 검사가 «답글 두 번» 을 잡는다(대조 성공)' : 'PASS — 검사가 못 잡는다(대조 실패)'}`);
      code = caught ? 0 : 1;
    } else if (CONTROL_LANG) {
      const c1 = results.filter((r) => r.item === 1);
      const caught = c1.length && c1.every((r) => !r.pass);
      console.log(`\n양성 대조(lang): 토큰을 바꾸면 item 1 ${caught ? 'FAIL — 검사가 «다른 언어 계정이 보냄» 을 잡는다(대조 성공)' : 'PASS — 검사가 못 잡는다(대조 실패)'}`);
      code = caught ? 0 : 1;
    } else if (CONTROL) {
      const c8 = results.filter((r) => r.item === 8);
      const caught = c8.length && c8.every((r) => !r.pass);
      console.log(`\n양성 대조: 분류=final 일 때 item 8 ${caught ? 'FAIL — 검사가 «무응답 뒤 1장 대체(두 번 게시)» 를 잡는다(대조 성공)' : 'PASS — 검사가 못 잡는다(대조 실패)'}`);
      code = caught ? 0 : 1;
    } else {
      console.log(`\n${results.length - failed.length}/${results.length} 통과`);
      code = failed.length ? 1 : 0;
    }
  } catch (e) {
    console.error('하니스 오류:', e.stack || e.message);
  } finally {
    try {
      const leftVideo = await cleanupVideo();
      if (made.posts.length) {
        await M.SocialPostLog.destroy({ where: { post_id: made.posts } });
        await M.SocialPost.destroy({ where: { id: made.posts } });
      }
      await trackConnected().catch(() => {});
      if (made.accounts.length) await M.SocialAccount.destroy({ where: { id: made.accounts } });
      await M.EphemeralToken.destroy({ where: { kind: 'social_oauth_pick' } }).catch(() => {});
      if (origSettings) await (await M.PlatformSetting.findOne({ order: [['id', 'ASC']] })).update(origSettings);
      if (DIR_REL) fs.rmSync(path.join(__dirname, '..', 'uploads', DIR_REL), { recursive: true, force: true });
      const left = leftVideo + (made.accounts.length ? await M.SocialAccount.count({ where: { id: made.accounts } }) : 0) + (made.posts.length ? await M.SocialPost.count({ where: { id: made.posts } }) : 0);
      console.log(`정리: 게시물 ${made.posts.length} · 계정 ${made.accounts.length} · 영상 요청 ${videoMade.projects.length} · 남은 [확인용] ${left}`);
    } catch (e) { console.error('정리 실패:', e.message); code = 1; }
    server.close();
    if (appServer) appServer.close();
    process.exit(code);
  }
})();
