// AI 호출이 «누구 몫» 인지 — 요청 문맥(AsyncLocalStorage). 실비 장부 ai_usage_daily 의 business_id·user_id 를 채운다.
//   설계: Fable 2026-12-05 (docs/AI_COST_AUDIT_2026-12-05.md §8) — 게이트웨이(services/llm.js)가 호출 순간 여기서 읽는다.
//
// ★ 저장소에는 req **참조**만 둔다. 인증·워크스페이스 판정 미들웨어(authenticateToken·checkBusinessAccess)를 고치지 않고도
//   그 뒤에 채워진 req.user.id · req.businessId 를 호출 시점에 읽을 수 있다(판정 로직 무변경).
// ★ business_id 는 서버가 판정한 값(req.businessId — access_scope 가 권한 확인 후 채움)만 쓴다. 요청 본문·쿼리 값은 믿지 않는다.
//   못 채우면 0 = «플랫폼 몫/모름». cron·작업자는 callLLM/embed 에 ctx 를 직접 준다.
// ★ 같은 요청 안에서 예산 브레이크에 막힌 호출이 있었는지(budgetBlocked)도 여기에 남긴다 —
//   recordUsage 가 그 요청의 Cue 횟수를 깎지 않게(Fable 고칠 점 ④).
const { AsyncLocalStorage } = require('async_hooks');
const { platformPurpose } = require('./usageAnalytics/usageDomains');

const als = new AsyncLocalStorage();

/** express 미들웨어 — body 파서 뒤에 한 번 건다(server.js). */
function aiUsageContextMiddleware(req, _res, next) {
  als.run({ req, budgetBlocked: false }, () => next());
}

function store() { return als.getStore() || null; }

/**
 * 호출 순간의 { businessId, userId } — 명시 ctx 가 이긴다. 정수가 아니면 0.
 *   ctx.platform = PlanQ 자체 작업(영상 글·SNS·도움말 색인·관리자 답장…) — 관리자 창의 워크스페이스를 물려받지 않고 0 으로 적는다.
 *   ★ 게이트웨이를 부르는 곳은 늘 ctx 를 준다(가드 aiowner) — 예약 작업은 요청 문맥이 없어 회사를 알면서도 0 으로 적혔다(2026-12-25).
 */
function currentOwner(explicit) {
  const s = store();
  const req = s && s.req;
  const pick = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : 0; };
  // req.workspaceId — 창 헤더(X-Workspace-Id)가 서버 정본(active_business_id)과 같을 때만 채워진다(middleware/workspaceContext.observe).
  //   access_scope 를 안 지나는 라우트(Cue /api/cue/help 등)가 0 으로 찍히던 것(2026-12-05 dev 실측 13줄 전부 0)을 메운다. 요청 값을 그대로 믿지 않는다.
  const businessId = explicit && explicit.platform ? 0 : pick(explicit && explicit.businessId) || pick(req && req.businessId) || pick(req && req.workspaceId);
  const userId = pick(explicit && explicit.userId) || pick(req && req.user && req.user.id);
  // ledgerName — 장부에 적을 용도 이름(우리 일이면 고객 몫과 섞이지 않는 이름)
  return { businessId, userId, ledgerName: explicit && explicit.platform ? platformPurpose : (p) => p };
}

/** 시험 이름(개발에서만 장부에 남는다 — aiBudget.record) — 머리글 X-PlanQ-Ai-Test 또는 env PLANQ_AI_TEST. 모양이 틀리면 null. */
function testNameOf(v) { const s = String(v || '').toLowerCase(); return /^[a-z0-9_-]{1,30}$/.test(s) ? s : null; }
function currentTest() {
  const req = store() && store().req;
  return testNameOf(req && req.headers && req.headers['x-planq-ai-test']) || testNameOf(process.env.PLANQ_AI_TEST) || SCRIPT_NAME;
}
// 서버(pm2)가 아니라 손으로 돌린 스크립트면 파일 이름이 시험 이름이다 — 이름 붙이기를 잊어도 남는다
const SCRIPT_NAME = process.env.pm_id !== undefined || /(^|\/)server\.js$/.test(process.argv[1] || '') ? null
  : testNameOf(require('path').basename(process.argv[1] || '', '.js').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(0, 30));

function markBudgetBlocked() { const s = store(); if (s) s.budgetBlocked = true; }
function wasBudgetBlocked() { const s = store(); return !!(s && s.budgetBlocked); }
/** 요청 문맥 안에서 불렸는가 — 요청 문맥 없는 임베딩은 «뒷일» 로 본다(Fable 12). */
function inRequest() { const s = store(); return !!(s && s.req); }

module.exports = { aiUsageContextMiddleware, currentOwner, markBudgetBlocked, wasBudgetBlocked, inRequest, currentTest, testNameOf, _als: als };
