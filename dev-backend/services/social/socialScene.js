// 스레드 장면 글 8편 — 자동 발송 한 곳 (docs/marketing/scene/STAGE2_DESIGN.md · Fable 설계 2026-12-31 · D150). AI 없음.
//   원문 = config/scenePosts.json(Irene 최종본 — 글자 그대로 · docs/marketing/scene/posts.json 은 이 파일로 가는 링크).
//   행 = social_posts kind text · threads · ko · article_id NULL · supply_ref 'scene:NN'(UNIQUE = 1벌) · link_mode reply(첫 답글 = 주소 한 줄만).
//   순서 = 한 번에 «머리» 1건만 자리를 갖는다. 머리 = 끝나지 않은(나감·취소·[이번엔 빼기] 가 아닌) 가장 작은 번호.
//     머리가 실패·보류면 줄이 선다(건너뛰지 않는다) · 앞 글의 링크 답글이 안 달렸으면 다음 글은 안 나간다.
//   관문(tick 이 재고 메모리에 둔다 · 10분 지나면 닫힘 · 오류 = 닫힘):
//     ① 신청 화면이 진짜(canonical = /start-call/ ∧ 시간 목록 API success)  ② 이 토큰이 답글을 달 수 있음(debug_token scopes · reply_ok).
//   ★ connected_at 은 «다시 연결한 시각» 이 아니다(토큰 갱신이 덮는다) — 권한 판단에 쓰지 않는다.
//   ★ 상태를 바꾸는 문은 socialTransition(approveScene) · 답글을 보내는 길은 socialReply.run 하나 그대로.
//   cronalive-exempt: 플랫폼 마케팅 도구 — business_id 없는 표(social_*)만 고른다.
const crypto = require('crypto');
const { Op } = require('sequelize');
const { SocialPost, SocialPostLog, HelpArticle } = require('../../models');
const { channelOf, startCallUrl, linkUrlFor, PUBLIC_SITE } = require('./channels');
const { request, scrub } = require('./socialHttp');
const sensitive = require('./socialSensitive');
const FILE = require('../../config/scenePosts.json');

const PROVIDER = 'threads';
const LANG = 'ko';
const PREFIX = 'scene:';
const SCENE_SLOTS = Object.freeze([{ weekday: 1, time: '10:00' }, { weekday: 3, time: '10:00' }, { weekday: 5, time: '10:00' }]);   // 월·수·금 10:00 KST — 주 3편(D150)
const GATE_FRESH_MS = 10 * 60_000;
const SCOPE_OK_MS = 6 * 3600_000;
const REPLY_SCOPE = 'threads_manage_replies';
const START_CALL = `${PUBLIC_SITE}/start-call/`;

const isScene = (p) => String((p && p.supply_ref) || '').startsWith(PREFIX);
const refOf = (n) => `${PREFIX}${String(n).padStart(2, '0')}`;
const NOT_SCENE = { [Op.or]: [{ supply_ref: null }, { supply_ref: { [Op.notLike]: `${PREFIX}%` } }] };
const isSceneSlotAccount = (a) => a.provider === PROVIDER && (a.lang || 'ko') === LANG;

/** 파일이 말하는 그 번호의 글 — 순서대로 [{n, ref, supply_ref, body, link_url, first_comment}] */
const SCENES = FILE.order.map((n) => {
  const p = FILE.posts.find((x) => x.n === n);
  const url = startCallUrl(PROVIDER, p.ref);
  return { n, ref: p.ref, supply_ref: refOf(n), body: p.body, link_url: url, first_comment: url };
});
const sceneOf = (post) => SCENES.find((x) => x.supply_ref === post.supply_ref) || null;

/** 행이 파일과 글자까지 같은가 */
function matchesFile(post) {
  const e = sceneOf(post);
  return !!e && post.body === e.body && post.link_url === e.link_url && post.first_comment === e.first_comment
    && post.link_mode === 'reply' && post.kind === 'text' && post.provider === PROVIDER && (post.lang || 'ko') === LANG;
}

// ── 장면 글 전용 검사 ── 끝 질문·첫 줄 길이·카드는 요구하지 않는다. 막는 것만(scene/README.md 2절 3·5).
const BANNED = /AX|운영체계|워크플로우|수익성 엔진|컨텍스트 전환|최적화|혁신|통합 플랫폼|하나로 연결|무료[^.\n]*진단/;
const KAKAO_AUTO = /(카톡|카카오톡)[^.\n]*(저절로|자동으로|알아서)|(저절로|자동으로|알아서)[^.\n]*(카톡|카카오톡)/;
/** 걸린 이유 하나 또는 null */
function problem(text) {
  const s = String(text || '');
  if (!s.trim()) return 'empty';
  if (s.length > channelOf(PROVIDER).maxChars) return 'too_long';
  if (/https?:\/\/|www\.|planq\.kr/i.test(s) || require('./socialTransition').urlProblem(s, null)) return 'url';
  if (/#|\*\*|__/.test(s)) return 'markdown';
  if (BANNED.test(s)) return 'banned_word';
  if (KAKAO_AUTO.test(s)) return 'kakao_auto';
  // 민감 검사는 그대로 — «대행사 대표님들» 은 사람 이름이 아니라 부르는 말이라 장면 글에서만 그 구절을 빼고 본다(Fable ⓗ · 묶음 자체는 안 좁힌다)
  const sc = sensitive.check(s.replace(/대행사\s*대표님들/g, ''));
  return sc.ok ? null : sc.hold;
}

// ── 줄 상태 ──
const FINISHED = (r) => !!r && (r.status === 'sent' || r.status === 'canceled' || r.supply_hold === 'skipped_by_admin');
/** 답글이 아직인가 — 사람이 [올라가 있음] 으로 닫은 글(reply_state NULL)은 서버가 답글을 달 수 없어 막지 않는다 */
const replyOpen = (r) => r.status === 'sent' && (r.reply_state === 'pending' || r.reply_state === 'failed');

async function state(t) {
  const rows = await SocialPost.findAll({ where: { supply_ref: SCENES.map((x) => x.supply_ref) }, transaction: t });
  const by = new Map(rows.map((r) => [r.supply_ref, r]));
  const list = SCENES.map((x) => ({ ...x, row: by.get(x.supply_ref) || null }));
  const open = list.filter((x) => !FINISHED(x.row));
  return { list, remaining: open.length, head: open.length ? open[0] : null, replyBlock: (list.find((x) => x.row && replyOpen(x.row)) || {}).row || null };
}

// ── 관문 ──
const SITE = { base: PUBLIC_SITE };
function setSiteForTest(base) {
  if (process.env.NODE_ENV === 'production') throw new Error('test_hosts_forbidden');
  SITE.base = base || PUBLIC_SITE;
}
const cache = { page: null, reply: null };
const scopeCache = new Map();
function resetForTest() { cache.page = null; cache.reply = null; scopeCache.clear(); }

async function fetchOk(url) {
  const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'PlanQ-selfcheck' } });
  if (res.status !== 200) throw new Error(`http_${res.status}`);
  return res.text();
}
/** ① 신청 화면이 진짜 신청 화면인가 — 옛 배포는 그 주소가 홈으로 열린다(canonical 이 홈). 오류 = 닫힘 */
async function checkPage(now) {
  let why = null;
  try {
    const html = await fetchOk(`${SITE.base}/start-call/`);
    const tag = (html.match(/<link\b[^>]*rel=["']canonical["'][^>]*>/i) || [])[0] || '';
    const href = (tag.match(/href=["']([^"']+)["']/i) || [])[1];
    if (href !== START_CALL) why = 'start_call_not_live';
    else if (JSON.parse(await fetchOk(`${SITE.base}/api/inquiries/start-call/slots`)).success !== true) why = 'start_call_not_live';
  } catch { why = 'start_call_unreachable'; }
  cache.page = { ok: !why, why, at: now.getTime() };
  return cache.page;
}

/** 이 토큰의 권한 목록 — Threads debug_token (읽기). 못 읽으면 null
 *  출처: https://developers.facebook.com/documentation/threads/reference/debug (GET /debug_token · input_token · access_token = 앱 토큰 · data.is_valid·scopes)
 *        https://developers.facebook.com/documentation/threads/get-started/app-access-tokens (앱 토큰 = TH|앱 ID|시크릿)
 *  문서에 호스트·버전이 없어 다른 Threads 호출과 같은 자리(graph.threads.com/v1.0)로 부른다 — 실계정으로는 아직 확인 못 함(안 통하면 닫힘). */
async function tokenScopes(account, now) {
  const enc = String(account.getDataValue('access_token_enc') || '');
  const key = `${account.id}:${crypto.createHash('sha256').update(enc).digest('hex').slice(0, 8)}`;
  const hit = scopeCache.get(key);
  if (hit && now.getTime() - hit.at < (hit.scopes ? SCOPE_OK_MS : GATE_FRESH_MS) && now.getTime() >= hit.at) return hit.scopes;
  const { HOSTS, THREADS_VER } = require('./socialProviders');
  let scopes = null;
  try {
    const appToken = `TH|${process.env.SOCIAL_THREADS_CLIENT_ID || ''}|${process.env.SOCIAL_THREADS_CLIENT_SECRET || ''}`;
    const r = await request('GET', `${HOSTS.threadsGraph}/${THREADS_VER}/debug_token`, { query: { input_token: require('./socialTokens').accessTokenOf(account), access_token: appToken }, timeoutMs: 8000, step: 'debug_token' });
    const d = r.body && r.body.data;
    if (d && d.is_valid === true && Array.isArray(d.scopes)) scopes = d.scopes.map(String);
  } catch (e) { console.warn('[social-scene] debug_token', scrub(e.message)); }
  scopeCache.clear();
  scopeCache.set(key, { scopes, at: now.getTime() });
  return scopes;
}
/** ② 첫 답글을 달 수 있는 연결인가 */
async function checkReply(account, now) {
  let why = null;
  if (account.reply_ok === false) why = 'reply_denied';
  else if (account.reply_ok !== true) {
    const scopes = await tokenScopes(account, now);
    if (!scopes) why = 'reply_scope_unknown';
    else if (!scopes.includes(REPLY_SCOPE)) why = 'reply_scope_missing';
  }
  cache.reply = { ok: !why, why, at: now.getTime(), account_id: account.id };
  return cache.reply;
}
const fresh = (c, now) => !!c && Math.abs(now.getTime() - c.at) <= GATE_FRESH_MS;
/** 지금 열려 있나 — {ok} | {ok:false, why}. 잰 지 10분 넘었거나 다른 계정 것이면 닫힘. reply_ok 는 그 자리에서 다시 본다 */
function gate(account, now) {
  if (!fresh(cache.page, now) || !fresh(cache.reply, now) || cache.reply.account_id !== account.id) return { ok: false, why: 'gate_unchecked' };
  if (!cache.page.ok) return { ok: false, why: cache.page.why };
  if (account.reply_ok === false) return { ok: false, why: 'reply_denied' };
  return cache.reply.ok ? { ok: true } : { ok: false, why: cache.reply.why };
}

// ── 행 만들기·맞추기 ──
const logRow = (post, action, message) => SocialPostLog.create({ post_id: post.id, from_status: post.status, to_status: post.status, action, message: message ? String(message).slice(0, 500) : null, user_id: null });
/** 8행이 있게 한다(없으면 draft 로만 — 승인은 자리 시각에) · draft 가 파일과 다르면 파일로 맞춘다. 만든 수 */
async function ensure() {
  const T = require('./socialTransition');
  const st = await state();
  let made = 0;
  for (const x of st.list) {
    if (!x.row) {
      try {
        await T.createDrafts([{ article_id: null, account_id: null, provider: PROVIDER, lang: LANG, kind: 'text', angle: x.n, body: x.body, link_url: x.link_url, first_comment: x.first_comment, link_mode: 'reply', media: null, supply_ref: x.supply_ref }], null);
        made += 1;
      } catch (e) { if (e.name !== 'SequelizeUniqueConstraintError') throw e; }
    } else if (x.row.status === 'draft' && !matchesFile(x.row)) {
      await x.row.update({ body: x.body, link_url: x.link_url, first_comment: x.first_comment, link_mode: 'reply', kind: 'text' });
      await logRow(x.row, 'scene_sync', x.ref);
    }
  }
  return made;
}

// ── 자리 ──
/** 머리에 다음 빈 자리 — 넣었으면 1 */
async function assignHead(account, now, s) {
  const cadence = require('./socialCadence');
  const st = await state();
  const row = st.head && st.head.row;
  if (!row || !['draft', 'approved'].includes(row.status) || row.supply_hold || row.scheduled_at || st.replyBlock || !gate(account, now).ok) return 0;
  const slots = cadence.slotsFor(PROVIDER, LANG, s, now, new Date(now.getTime() + cadence.LOOKAHEAD_DAYS * 86_400_000));
  const taken = new Set((await SocialPost.findAll({ where: { provider: PROVIDER, lang: LANG, scheduled_at: slots.map((x) => x.at), status: { [Op.ne]: 'canceled' } }, attributes: ['scheduled_at'] })).map((x) => new Date(x.scheduled_at).getTime()));
  for (const sl of slots) {
    if (taken.has(sl.at.getTime()) || (await cadence.weekLoad(PROVIDER, LANG, sl.at)) >= s.weekly_cap.per_account) continue;
    const [n] = await SocialPost.update({ scheduled_at: sl.at }, { where: { id: row.id, scheduled_at: null, status: row.status, supply_hold: null } });
    if (n === 1) await logRow(row, 'slot_assign', `scene ${sl.at.toISOString()}`);
    return n;
  }
  return 0;
}

/** 조건을 만족하는 것의 자리만 비운다(원장 slot_release) — 비운 수 */
async function release(where, why) {
  const rows = await SocialPost.findAll({ where: { ...where, status: ['draft', 'approved'], attempt_count: 0, scheduled_at: { [Op.ne]: null } }, attributes: ['id', 'status', 'scheduled_at'] });
  let n = 0;
  for (const r of rows) {
    const [u] = await SocialPost.update({ scheduled_at: null }, { where: { id: r.id, scheduled_at: r.scheduled_at, attempt_count: 0, status: r.status } });
    if (u === 1) { n += 1; await logRow(r, 'slot_release', `${why} ${new Date(r.scheduled_at).toISOString()}`); }
  }
  return n;
}

/**
 * 한국어 글 게시물의 링크를 상담 신청으로 — 아직 안 나간 것만(멱등). 본문·상태·자리·보류는 그대로.
 *   지문: 바꾸기 전 지문이 품질 기록과 같았던 행만 새 지문으로 옮긴다(원래 달랐던 행은 그대로 = 자리 시각에 stale_content 보류).
 */
async function rewriteKoLinks() {
  const { contentHash } = require('./socialQuality');
  const { writeAudit } = require('../auditService');
  const rows = await rewriteTargets();
  let n = 0;
  for (const p of rows) {
    const art = await HelpArticle.findByPk(p.article_id, { attributes: ['slug'] });
    if (!art) continue;
    const link = linkUrlFor(art.slug, p.provider, 'ko');
    const old = p.link_url;
    const q = p.quality;
    const same = !!(q && q.content_sha256 && contentHash(p) === q.content_sha256);
    const next = { link_url: link, ...(p.link_mode === 'reply' ? { first_comment: link } : {}) };
    if (same) next.quality = { ...q, content_sha256: contentHash({ ...p.get({ plain: true }), ...next }), link_rewritten_at: new Date().toISOString() };
    const [u] = await SocialPost.update(next, { where: { id: p.id, status: p.status, link_url: old, attempt_count: 0 } });
    if (u !== 1) continue;
    n += 1;
    await logRow(p, 'link_rewrite', `${old} → ${link}`);
    await writeAudit({ userId: null, businessId: null, action: 'content.link_rewrite', targetType: 'social_post', targetId: p.id, oldValue: { link_url: old }, newValue: { link_url: link, quality_carried: same } });
  }
  return n;
}
/** 바꿀 행 — ko 글 게시물 · 안 나감 · link_mode body/reply · 상담 주소가 아닌 것(link_mode NULL 은 본문에 주소가 구워진 옛 행이라 안 건드린다) */
const rewriteTargets = () => SocialPost.findAll({
  where: {
    lang: 'ko', article_id: { [Op.ne]: null }, kind: ['image', 'carousel', 'text'], status: ['draft', 'approved'], attempt_count: 0,
    link_mode: ['body', 'reply'], link_url: { [Op.ne]: null, [Op.notLike]: `${START_CALL}%` },
  },
});

/** 리듬 한 바퀴 앞 준비(socialCadence.tick 이 놓친 자리를 비운 뒤 부른다) — 바깥 읽기는 할 일이 있을 때만 */
async function prepare(now, accounts) {
  const cadence = require('./socialCadence');
  const out = { released: await release({ lang: 'ko', kind: 'video', provider: cadence.CADENCE_PROVIDERS }, 'video_spread_off') };
  const acc = (accounts.find((x) => isSceneSlotAccount(x.account)) || {}).account || null;
  let remaining = 0;
  if (acc) {
    out.made = await ensure();
    remaining = (await state()).remaining;
    if (remaining) out.released += await release({ provider: PROVIDER, lang: LANG, [Op.and]: [NOT_SCENE] }, 'scene_first');
  }
  const links = (await rewriteTargets()).length;
  if (remaining || links) await checkPage(now);
  if (remaining) out.gate = (await checkReply(acc, now), gate(acc, now).why) || 'open';
  if (links && cache.page && cache.page.ok) out.links = await rewriteKoLinks();
  return out;
}

// ── 승인·발송 ──
/** 승인 조건 전부(socialTransition.approveScene 이 잠금 안에서) — {ok} | {hold} | {wait} */
async function verdict(post, { now = new Date(), t } = {}) {
  const s = await require('../content/contentSettings').get();
  if (!s.cadence.enabled) return { wait: 'cadence_off' };
  if (post.supply_hold) return { hold: post.supply_hold };
  const cadence = require('./socialCadence');
  const at = post.scheduled_at ? new Date(post.scheduled_at).getTime() : null;
  if (!at || at > now.getTime() || at <= now.getTime() - cadence.MISSED_MS) return { wait: 'not_due' };
  const st = await state(t);
  if (!st.head || !st.head.row || st.head.row.id !== post.id) return { wait: 'not_head' };
  if (st.replyBlock) return { wait: 'reply_open' };
  if (!matchesFile(post)) return { wait: 'scene_changed' };   // 다음 바퀴에 ensure 가 파일로 맞춘다
  const why = problem(post.body);
  if (why) return { hold: `scene_text:${why}` };
  const x = (await cadence.cadenceAccounts()).find((a) => isSceneSlotAccount(a.account));   // 준비됨 ∧ active ∧ 토큰
  if (!x) return { wait: 'not_ready' };
  const g = gate(x.account, now);
  if (!g.ok) return { wait: g.why };
  if ((await cadence.weekUsed(PROVIDER, LANG, now, t)) >= s.weekly_cap.per_account) return { wait: 'week_cap' };
  return { ok: true };
}

/** 자리 시각이 된 머리 승인 — cadence.onDue 고리 */
async function due(now) {
  const st = await state();
  const row = st.head && st.head.row;
  if (!row || row.status !== 'draft' || !row.scheduled_at || new Date(row.scheduled_at) > now) return 0;
  const r = await require('./socialTransition').approveScene(row.id, { now });
  return r.ok ? 1 : 0;
}

/**
 * 발송기 조건(socialSender.nextCandidate 가 Op.and 에) — 장면 글은 리듬 켜짐 ∧ 머리 ∧ 앞 글 답글 끝 ∧ 관문 열림일 때 그 1건만.
 *   리듬을 끄면 {} 가 되는 sendableWhere 와 달리, 꺼져도 장면 글은 막힌다(승인 뒤 껐을 때 옛 순서로 새지 않게).
 */
async function sendWhere(account, now, cs, t) {
  if (!isSceneSlotAccount(account)) return {};
  let id = null;
  if (cs && cs.cadence.enabled && gate(account, now).ok) {
    const st = await state(t);
    if (st.head && st.head.row && st.head.row.status === 'approved' && !st.replyBlock) id = st.head.row.id;
  }
  return id ? { [Op.or]: [NOT_SCENE, { id }] } : { ...NOT_SCENE };
}

/** 화면 한 덩어리(autoOverview) — 나감 k/8 · 다음 · 막힌 까닭 하나 · 8줄 */
async function view(s, now, accounts) {
  const cadence = require('./socialCadence');
  const st = await state();
  const acc = (accounts.find((x) => isSceneSlotAccount(x.account)) || {}).account || null;
  const row = st.head && st.head.row;
  let blocked = null;
  if (st.remaining) {
    if (!s.cadence.enabled) blocked = { code: 'cadence_off' };
    else if (!acc) blocked = { code: 'not_ready' };
    else if (row && row.status === 'failed') blocked = { code: 'send_failed', n: st.head.n };
    else if (st.replyBlock) blocked = { code: st.replyBlock.reply_state === 'failed' ? 'reply_failed' : 'reply_pending', n: sceneOf(st.replyBlock).n };
    else if (row && row.supply_hold) blocked = { code: 'held', n: st.head.n };
    else { const g = gate(acc, now); if (!g.ok) blocked = { code: g.why }; }
  }
  // 예정일은 계산값 — 막혀 있으면 적지 않는다(지킬 수 없는 날을 보이지 않게)
  let at = row && row.scheduled_at ? new Date(row.scheduled_at) : null;
  const slots = blocked ? [] : cadence.slotsFor(PROVIDER, LANG, s, at || now, new Date(now.getTime() + 60 * 86_400_000)).map((x) => x.at);
  const rows = st.list.map((x) => {
    const r = x.row;
    const planned = !FINISHED(r) && slots.length ? slots.shift() : null;
    return {
      n: x.n, id: r ? r.id : null, body: x.body, first_comment: x.first_comment, status: r ? r.status : 'draft', hold: r ? r.supply_hold : null, planned_at: planned,
      sent_at: r ? r.sent_at : null, external_url: r ? r.external_url : null, reply_state: r ? r.reply_state : null, reply_error: r ? r.reply_error : null, error_message: r ? r.error_message : null,
    };
  });
  const next = st.head ? { n: st.head.n, at: (rows.find((r) => r.n === st.head.n) || {}).planned_at || null } : null;
  return { total: st.list.length, sent: rows.filter((r) => r.status === 'sent').length, slots: SCENE_SLOTS, next, blocked, rows };
}

module.exports = {
  isScene, SCENES, SCENE_SLOTS, NOT_SCENE, matchesFile, problem, state, ensure, prepare, assignHead, release, rewriteKoLinks, verdict, due, sendWhere, gate, view, isSceneSlotAccount,
  setSiteForTest, resetForTest,
};
