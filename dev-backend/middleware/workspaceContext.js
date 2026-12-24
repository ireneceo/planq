// 요청의 워크스페이스 — docs/WORKSPACE_SCOPE_DESIGN.md C2·C3·C5 (단계 3~5, 2026-09-11)
//
// Irene: "모든 페이지가 하나의 워크스페이스로만 연결되어야지." · "절대 데이터 새면 안돼."
//
// 창은 자기가 믿는 워크스페이스를 `X-Workspace-Id` 로 싣는다(apiFetch · apiUpload).
// ★ 2026-12-24 — 워크스페이스는 **기기마다 따로** 기억한다(docs/WORKSPACE_PER_DEVICE_DESIGN.md). users.active_business_id(정본)는
//   «마지막에 고른 곳» 이고, 창의 범위는 그 창이 밝힌 헤더다. 새 화면은 모든 요청에 X-Workspace-Pinned: 1 을 같이 싣는다(②-b).
// 여태 범위 인자가 없는 라우트는 **정본을 그대로 기본값으로** 썼다 —
// 다른 창·기기가 방금 전환했으면, 옛 워크스페이스를 그리고 있는 창에 **새 워크스페이스 데이터**가 담겼다.
//
//   observe(req, canonical)   authenticateToken 이 req.user 를 만든 직후 부른다. 헤더를 정본과 대조해
//                             req.workspaceHeader / workspaceId / workspaceStale / workspaceCanonical 을 싣고 관찰 카운터를 올린다.
//   requestScope(req, explicit)   범위 인자가 없는 라우트가 **추측 대신** 부른다.
//        ① 명시값(params/query/body)            → 그것 (권한 검증은 라우트 몫 — 종전과 같다)
//        ② 헤더 == 정본                          → 헤더
//        ②-b 헤더 ≠ 정본 + X-Workspace-Pinned: 1 + 그 워크스페이스에 들어갈 수 있음(services/workspaceMembership.canEnter
//            — 전환과 같은 술어) → 헤더 (보통 창 = 기기 값 · 고정 창 = 브라우저 탭 링크·메일 팝아웃 · adoptPinned 가 ② 로 바꿔 둔다)
//        ③ 헤더 ≠ 정본(위 확인을 못 얻음)         → stale → 409 workspace_stale (옛 번들은 정본을 따라가고, 새 화면은 /me 로 다시 확인한다)
//        ④ 헤더 없음                             → **정하지 않는다**(businessId null). 라우트가 400 또는 «내 모든 소속 합산»(todo·today-review 등)
//           ★ 여기서 정본으로 채우던 옛 번들 호환은 2026-12-24 에 지웠다(운영 요약 로그 40시간 legacy 0 확인). 기기별 워크스페이스에서는
//             정본이 다른 기기가 고른 곳일 수 있어, 채우면 이 창에 **다른 워크스페이스 데이터**가 담긴다.
//   staleResponse(res, scope) 409 응답의 한 모양.
//
// ★ 엔티티 id 로 주소되는 요청(`/api/tasks/:id` 등)은 requestScope 를 부르지 않는다 — 권한은 엔티티의
//   business_id 로 이미 판정하고, 보류 중인 창의 편집·자동저장이 계속 저장돼야 한다(C3).
// ★ 명시값 ≠ 헤더(Q3 workspace_mismatch)는 **관찰만** 한다 — 목록·집계 라우트 분류가 끝나기 전에 409 로 막으면
//   의도적으로 다른 워크스페이스를 부르는 화면(엔티티 워크스페이스로 부르는 첨부 등)이 깨진다.

const SUMMARY_MS = 60 * 60 * 1000;   // 요약 한 줄 주기
const ONCE_MS = 10 * 60 * 1000;      // 같은 (사용자·경로) 개별 로그 최소 간격

const fresh = () => ({ authed: 0, header: 0, no_header: 0, stale: 0, mismatch: 0, legacy: 0, stale_409: 0, pinned: 0, pinned_denied: 0 });
let counters = fresh();
let since = Date.now();
const lastLogged = new Map();

function bump(key) {
  counters[key] += 1;
  if (Date.now() - since >= SUMMARY_MS) {
    console.log(`[wsctx] summary ${Math.round((Date.now() - since) / 60000)}m ${JSON.stringify(counters)}`);
    counters = fresh();
    since = Date.now();
  }
}

function logOnce(key, line) {
  const now = Date.now();
  const last = lastLogged.get(key);
  if (last && now - last < ONCE_MS) return;
  if (lastLogged.size > 5000) lastLogged.clear();
  lastLogged.set(key, now);
  console.warn(line);
}

const pathOf = (req) => String(req.originalUrl || req.url || '').split('?')[0];
const positiveInt = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** authenticateToken · optionalAuth 가 req.user 직후 부른다. 절대 throw 하지 않는다(판정 실패로 트래픽을 막지 않는다). */
function observe(req, canonical) {
  const header = positiveInt(req.headers['x-workspace-id']);
  const canon = positiveInt(canonical);
  req.workspaceHeader = header;
  req.workspaceCanonical = canon;
  req.workspaceStale = !!(header && canon && header !== canon);
  req.workspaceId = header && header === canon ? header : null;

  const path = pathOf(req);
  // /api/auth/* 는 전환·me·refresh 자체라 헤더가 옛값인 것이 정상이다 — 세지 않는다
  if (path.startsWith('/api/auth/')) return;
  bump('authed');
  if (!header) { bump('no_header'); return; }
  bump('header');
  const uid = req.user && req.user.id;
  if (req.workspaceStale) {
    bump('stale');
    // 기기별 워크스페이스라 정본과 다른 창은 흔한 정상이다 — 플래그 없이 온 것(옛 번들)만 한 줄 남긴다
    if (String(req.headers['x-workspace-pinned'] || '') !== '1') logOnce(`s:${uid}:${path}`, `[wsctx] stale user=${uid} header=${header} canonical=${canon} ${req.method} ${path}`);
  }
  try {
    const { extractBusinessId } = require('./workspaceAlive');
    const explicit = extractBusinessId(req);
    if (explicit && explicit !== header) {
      bump('mismatch');
      logOnce(`m:${uid}:${path}`, `[wsctx] mismatch user=${uid} header=${header} explicit=${explicit} ${req.method} ${path}`);
    }
  } catch { /* 관찰 실패는 무시 */ }
}

/**
 * 창이 밝힌 워크스페이스(②-b) — observe 직후 authenticateToken·optionalAuth 가 부른다. 정본은 바꾸지 않는다.
 *   창이 «이 창은 이 워크스페이스» 라고 밝혔고(X-Workspace-Pinned: 1) 사칭 중이 아니며, 그 사람이 헤더의 워크스페이스에 들어갈 수 있으면
 *   (전환과 같은 술어 — 새 접근 권한 0) 그 요청의 범위를 헤더로 받는다. 확인 실패·예외는 stale 그대로(→ 409, 닫힌 쪽).
 *   캐시하지 않는다(멤버 해제가 다음 요청부터 바로 닫히게).
 *   ★ 조건은 «헤더 ≠ 정본» 이 아니라 «아직 범위로 받지 못한 헤더» 다 — 정본이 NULL(마지막에 고른 곳이 삭제됨)이어도 이 창의
 *     워크스페이스가 살아 있으면 받아야 한다. stale 로만 보면 그 창의 범위 없는 요청이 전부 400 으로 굳는다(2026-12-24).
 */
async function adoptPinned(req) {
  if (req.workspaceId || !req.workspaceHeader) return;
  if (String(req.headers['x-workspace-pinned'] || '') !== '1') return;
  if (!req.user || req.user.impersonator) return;
  try {
    const ok = await require('../services/workspaceMembership').canEnter(req.user.id, req.workspaceHeader);
    if (!ok) {
      bump('pinned_denied');
      logOnce(`d:${req.user.id}:${req.workspaceHeader}`, `[wsctx] pinned_denied user=${req.user.id} header=${req.workspaceHeader} canonical=${req.workspaceCanonical} ${req.method} ${pathOf(req)}`);
      return;
    }
    req.workspaceId = req.workspaceHeader;
    req.workspaceStale = false;
    req.workspacePinned = true;
    if (!pathOf(req).startsWith('/api/auth/')) bump('pinned');
  } catch (e) {
    console.warn('[wsctx] adoptPinned failed:', e.message);   // stale 그대로 — 409
  }
}

/**
 * 범위 인자가 없을 때 무엇으로 채울지 — 추측하지 않는다.
 * @param {object} req
 * @param {*} explicit  요청이 명시한 business_id (query/body/params 중 라우트가 고른 것)
 * @returns {{ businessId: number|null, source: string, stale?: boolean, canonical?: number|null }}
 */
function requestScope(req, explicit) {
  const e = positiveInt(explicit);
  if (e) return { businessId: e, source: 'explicit' };
  if (req.workspaceId) return { businessId: req.workspaceId, source: 'header' };
  if (req.workspaceStale) {
    bump('stale_409');
    return { businessId: null, source: 'stale', stale: true, canonical: req.workspaceCanonical || null };
  }
  // 헤더는 왔는데 정본이 없다(소속이 모두 끊겼다) — 채울 범위가 없다. 라우트의 400/403 이 말한다.
  if (req.workspaceHeader) return { businessId: null, source: 'no_canonical' };

  bump('legacy');
  logOnce(`l:${req.user && req.user.id}:${pathOf(req)}`,
    `[wsctx] no scope(no X-Workspace-Id) user=${req.user && req.user.id} ${req.method} ${pathOf(req)}`);
  return { businessId: null, source: 'none' };
}

function staleResponse(res, scope) {
  return res.status(409).json({
    success: false,
    message: 'Workspace changed in another window',
    code: 'workspace_stale',
    business_id: (scope && scope.canonical) || null,
  });
}

/** 검증·진단용 — 현재 창(프로세스)의 관찰 카운터 */
function snapshot() {
  return { since: new Date(since).toISOString(), ...counters };
}

module.exports = { observe, adoptPinned, requestScope, staleResponse, snapshot };
