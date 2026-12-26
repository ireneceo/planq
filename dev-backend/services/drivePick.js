// Google Drive «새 창에서 고르기» 임시 세션 — 폰·앱·사파리용 (2026-12-23 · Fable 설계 판정 반영)
//
// 왜: 화면 안에 끼워 넣는 Google Picker(iframe)는 제3자 쿠키를 막는 곳(아이폰·아이패드 전부, 앱 WebView, 맥 사파리,
//   파이어폭스)에서 «Google 계정에 액세스할 수 없습니다» 만 뜬다. 구글이 폰·앱용으로 낸 방식은 동의 주소에
//   `trigger_onepick=true` 를 붙여 **구글 화면을 통째로** 여는 것이다 — 제 집이라 쿠키가 산다.
//   고른 파일 id 는 콜백의 `picked_file_ids` 로 온다. scope 는 drive.file 하나만 쓸 수 있다(구글 제약).
//
// ★ 지키는 것
//   1. 토큰은 **이 프로세스 메모리에만** 있다. DB·로그·브라우저로 나가지 않는다. refresh token 은 받지 않는다(online).
//      재시작하면 세션이 사라진다 → 화면은 «다시 골라 주세요» 로 끝난다.
//   2. «구글에서 돌아왔다» 와 «시작한 사람이 받았다» 는 다른 사건이다. 고르기 주소를 남에게 보내 그 사람이 고른
//      파일을 가져가는 길을 막는다: 시작한 브라우저의 쿠키가 콜백에 실려 왔을 때만 바로 picked.
//      아니면 pending_claim — 비밀(claim·6자리)은 **고른 사람 화면**에만 뜨고, 시작한 계정이 그것을 내야 한다.
//   3. state 서명 문맥을 연결용(gdrive.parseState)과 갈랐다 — 서로의 state 를 받아들이지 않는다.
const crypto = require('crypto');
const { google } = require('googleapis');
const gdrive = require('./gdrive');
const gscopes = require('./googleScopes');

// 구글 창을 열어 둔 채 다른 일을 하다 온다 — 10분이면 실제로 끊겼다(2026-12-26: 88분 뒤에 골랐는데 버려짐).
//   기다리는 세션에는 토큰이 없다. 남이 대신 고르는 길은 시간이 아니라 쿠키·숫자(위 2번)가 막는다.
const WAIT_TTL_MS = 3 * 60 * 60 * 1000;
const CLAIM_TTL_MS = 10 * 60 * 1000;     // 6자리 숫자 — 화면 문구(«10분»)와 같은 값
const PICKED_TTL_MS = 50 * 60 * 1000;    // 고른 뒤 PlanQ 로 돌아와 들이는 시간. access token 수명(1시간)보다 짧게.
const MAX_PER_USER = 3;
const MAX_TOTAL = 500;
const MAX_FILES = 50;
const MAX_CLAIM_ATTEMPTS = 5;
const COOKIE_PATH = '/api/cloud/callback/gdrive';

const sessions = new Map();

const rand = (n) => crypto.randomBytes(n).toString('base64url');
const sha = (v) => crypto.createHash('sha256').update(String(v)).digest();
const same = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
const cookieName = (id) => `pq_dpick_${id.slice(0, 10)}`;

function sweep() {
  const now = Date.now();
  for (const [id, s] of sessions) {
    if (now <= s.expiresAt) continue;
    // 구글이 돌려보내지 않은 것도 남긴다 — 안 그러면 «시작만 있고 아무 기록 없음» 이 된다(2026-12-26)
    if (s.status === 'waiting') console.warn(`[drive/pick] never returned from google biz=${s.businessId} user=${s.userId} app=${s.app}`);
    sessions.delete(id);
  }
}
setInterval(sweep, 60 * 1000).unref();

function hmac(payload) {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET not configured');
  return crypto.createHmac('sha256', process.env.JWT_SECRET).update(`drivepick:${payload}`).digest('base64url');
}

/** 서명이 맞는 고르기 state 면 세션 id, 아니면 null(= 연결용 콜백이 처리). 만료는 여기서 안 본다. */
function parseState(state) {
  if (typeof state !== 'string' || state.length > 300) return null;
  const [payload, sig] = state.split('.', 2);
  if (!payload || !sig || !same(sig, hmac(payload))) return null;
  try {
    const p = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return p && p.k === 'drivepick' && typeof p.i === 'string' ? p.i : null;
  } catch { return null; }
}

/**
 * @param o { userId, businessId, scope, accountEmail(연결된 계정), loginHint, app(앱·데스크탑 = 시스템 브라우저) }
 * @returns {{ id, url, cookie:{name,value,path,maxAge} } | null} null = 지금은 자리가 없다
 */
function start(o) {
  sweep();
  const mine = [...sessions.entries()].filter(([, s]) => s.userId === o.userId);
  // 넘치면 가장 오래된 것을 버린다 — 창을 닫고 다시 누른 사람을 막지 않는다.
  mine.slice(0, Math.max(0, mine.length - MAX_PER_USER + 1)).forEach(([id]) => sessions.delete(id));
  if (sessions.size >= MAX_TOTAL) {
    // 오래 기다리는 세션이 자리를 다 차지해 남을 막지 않게 — 가장 오래된 «고르는 중» 을 비운다
    const old = [...sessions.entries()].find(([, s]) => s.status === 'waiting');
    if (!old) return null;
    sessions.delete(old[0]);
  }

  const id = rand(32);
  const bind = rand(32);
  sessions.set(id, {
    userId: o.userId, businessId: o.businessId, scope: o.scope, app: !!o.app,
    connectedEmail: o.accountEmail || null, bind, status: 'waiting', expiresAt: Date.now() + WAIT_TTL_MS,
    accessToken: null, email: null, fileIds: [], claim: null, code: null, attempts: 0,
  });
  const payload = Buffer.from(JSON.stringify({ k: 'drivepick', i: id })).toString('base64url');
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: process.env.GOOGLE_REDIRECT_URI,
    response_type: 'code',
    access_type: 'online',
    prompt: 'consent',
    scope: 'https://www.googleapis.com/auth/drive.file',
    trigger_onepick: 'true',
    allow_multiple: 'true',
    state: `${payload}.${hmac(payload)}`,
  });
  if (o.loginHint) q.set('login_hint', o.loginHint);
  return {
    id,
    url: `https://accounts.google.com/o/oauth2/v2/auth?${q}`,
    cookie: { name: cookieName(id), value: bind, path: COOKIE_PATH, maxAge: WAIT_TTL_MS },
  };
}

/** 본인 세션만. 남의 것·만료는 구분 없이 null. */
function getOwned(id, userId) {
  const s = typeof id === 'string' ? sessions.get(id) : null;
  if (!s) return null;
  if (Date.now() > s.expiresAt) { sessions.delete(id); return null; }
  return s.userId === userId ? s : null;
}

/** 연결된 계정과 다른 구글 계정으로 골랐는가. 모르면 다른 것으로 본다(닫힌 쪽). */
function isOtherAccount(s) {
  if (!s.email || !s.connectedEmail) return true;
  return s.email.toLowerCase() !== s.connectedEmail.toLowerCase();
}

function view(s) {
  const done = s.status === 'picked';
  return {
    status: s.status, reason: s.reason || null,
    files: done ? s.fileIds : [],
    account_email: done ? s.email : null,
    other_account: done ? isOtherAccount(s) : false,
  };
}

// 구글과 주고받는 두 걸음 — 검사 스크립트가 바꿔 끼운다.
const io = {
  exchange: (code) => gdrive.exchangeCodeForTokens(code),
};

function fail(s, reason) { s.status = 'failed'; s.reason = reason; s.accessToken = null; return { result: 'failed', reason, session: s }; }

/**
 * 구글에서 돌아왔다. 한 세션에 한 번만 먹는다.
 * @returns {{ result:'expired'|'canceled'|'failed'|'picked'|'pending_claim', session?, claim?, code? }}
 */
async function handleCallback(id, query, cookies) {
  const s = sessions.get(id);
  if (!s || Date.now() > s.expiresAt || s.status !== 'waiting') return { result: 'expired' };
  const c = cookies && cookies[cookieName(id)];
  const bound = typeof c === 'string' && same(c, s.bind);
  if (query.error) {
    if (query.error !== 'access_denied') return fail(s, 'google_error');
    s.status = 'canceled';
    return { result: 'canceled', session: s };
  }
  if (typeof query.code !== 'string') return fail(s, 'no_code');
  const ids = [...new Set(String(query.picked_file_ids || '').split(',').map((x) => x.trim())
    .filter((x) => /^[\w-]{10,200}$/.test(x)))].slice(0, MAX_FILES);
  if (!ids.length) return fail(s, 'nothing_picked');

  s.status = 'exchanging';            // await 전에 바꾼다 — 같은 주소가 두 번 와도 한 번만
  let got;
  try { got = await io.exchange(query.code); } catch (e) {
    console.error('[drive/pick] token exchange failed:', e.message);
    return fail(s, 'exchange_failed');
  }
  if (!got.tokens || !got.tokens.access_token || !gscopes.hasRequired('gdrive', got.tokens.scope)) return fail(s, 'scope_missing');
  s.accessToken = got.tokens.access_token;
  s.email = got.accountEmail || null;
  s.fileIds = ids;
  s.expiresAt = Date.now() + PICKED_TTL_MS;
  if (bound) { s.status = 'picked'; return { result: 'picked', session: s }; }
  s.status = 'pending_claim';
  s.claim = rand(24);
  s.code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  s.expiresAt = Date.now() + CLAIM_TTL_MS;
  return { result: 'pending_claim', session: s, claim: s.claim, code: s.code };
}

/** 시작한 사람이 고른 화면의 비밀(앱 복귀 claim 또는 6자리)을 낸다. */
function claim(id, userId, { claim: c, code }) {
  const s = getOwned(id, userId);
  if (!s) return { ok: false, reason: 'pick_expired' };
  if (s.status === 'picked') return { ok: true, session: s };
  if (s.status !== 'pending_claim') return { ok: false, reason: 'pick_not_ready' };
  const hit = (typeof c === 'string' && same(c, s.claim))
    || (typeof code === 'string' && /^\d{6}$/.test(code) && same(code, s.code));
  if (!hit) {
    s.attempts += 1;
    if (s.attempts >= MAX_CLAIM_ATTEMPTS) { sessions.delete(id); return { ok: false, reason: 'pick_expired' }; }
    return { ok: false, reason: 'pick_bad_code' };
  }
  s.status = 'picked'; s.claim = null; s.code = null;
  s.expiresAt = Date.now() + PICKED_TTL_MS;
  return { ok: true, session: s };
}

function drop(id, userId) { if (getOwned(id, userId)) sessions.delete(id); }

/**
 * 가져오기용 Drive — 조건이 하나라도 어긋나면 거절한다. **연결 토큰으로 떨어지지 않는다**
 * (떨어지면 조용히 다른 계정으로 읽는다).
 */
function driveForImport(id, { userId, businessId, scope, fileId }) {
  const s = getOwned(id, userId);
  if (!s || s.status !== 'picked' || !s.accessToken || s.businessId !== businessId || s.scope !== scope) {
    return { ok: false, code: 'pick_expired', status: 410 };
  }
  if (!s.fileIds.includes(fileId)) return { ok: false, code: 'pick_file_not_selected', status: 403 };
  const auth = new google.auth.OAuth2();
  auth.setCredentials({ access_token: s.accessToken });
  return { ok: true, scope: s.scope, label: s.email, otherAccount: isOtherAccount(s), auth, drive: google.drive({ version: 'v3', auth }) };
}

module.exports = {
  start, parseState, handleCallback, getOwned, view, claim, drop, driveForImport, isOtherAccount,
  COOKIE_PATH, io, _sessions: sessions,
};
