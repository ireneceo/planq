// cronalive-exempt: 플랫폼 전체 AI 실비 장부·일일 브레이크 — 워크스페이스 단위로 고르는 일이 아니다
// AI 실비 장부(ai_usage_daily) + 일일 지출 브레이크 — **한 곳**.
//
// Irene 2026-12-05: «결제가 막 되고 있어. 고객도 없는데. 이걸 어떻게 운영해?»
// 설계: Fable 2026-12-05 DESIGN-READY (docs/AI_COST_AUDIT_2026-12-05.md §8)
//
// 왜 필요한가:
//   - 옛 원장 cue_usage 는 «Cue 한도용» 이라 워크스페이스·월·기능 합계뿐이고, 플랫폼 몫(새 소식·SNS·위키 묶기)과
//     Q note 는 아예 안 남았다 → 하루에 실제로 얼마를 썼는지 PlanQ 안에서 아무도 몰랐다.
//   - 지출 상한이 어디에도 없었다. 코드 하나가 폭주하면 카드 결제가 끝없이 나간다.
//
// 이 파일이 하는 것:
//   ① record() — 게이트웨이(services/llm.js)가 호출 한 번마다 부른다. 하루·출처·회사·워크스페이스·사용자·용도·모델 한 줄에
//      `INSERT … ON DUPLICATE KEY UPDATE col = col + ?` 한 문장(줄은 하루 수백 개에 그친다). 기다리지 않는다 — 장부 실패가 AI 를 깨면 안 된다.
//   ② check() — 호출 전에 메모리의 «오늘 합계» 만 본다(DB 안 감).
//        1차(LLM_DAILY_BUDGET_USD) 넘음 → tier 'background'(뒷일)만 멈춤
//        2차(LLM_DAILY_HARD_USD) 넘음 → 전부 멈춤. 면제 없음(면제가 곧 폭주의 구멍 — Fable 13)
//   ③ 알림 — 80% · 1차 · 2차 각 하루 1번(중복 방지는 DB 표 ai_budget_alerts — 재시작마다 다시 울리지 않게).
//
// 이 파일이 하지 않는 것:
//   - 카드 결제를 멈추는 것. 그건 OpenAI 화면의 월 한도·자동 충전 설정이다(Irene 할 일). 이 브레이크는 «PlanQ 가 폭주할 때» 만 막는다.
//   - 게이트웨이 밖 스크립트(video-engine/ai/*)는 못 막는다.
//
// 날짜 경계는 **UTC** — OpenAI 화면과 같은 날짜로 대조하려고.
// 합계는 메모리(시작할 때·60초마다 DB SUM 으로 다시 맞춤, Q note 몫 포함). PM2 fork 1개라 프로세스 간 경합 없음.
// DB 를 못 읽으면 **열어 둔다**(막지 않는다) — 장부 고장으로 고객 기능이 죽으면 안 된다(Fable 고칠 점 ③).
const { sequelize } = require('../config/database');
const { costOf } = require('./llmPricing');
const { currentTest, testNameOf } = require('./aiUsageContext');

const IS_PROD = process.env.NODE_ENV === 'production';
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };
// 평소 하루: 개발 ≈ $0.07 · 운영 ≈ $0.05 (원장 실측 2026-12-05). 2차는 평소의 수십~수백 배 — 걸리면 진짜 사고다.
function limits() {
  return {
    soft: num(process.env.LLM_DAILY_BUDGET_USD, IS_PROD ? 3 : 1),
    hard: num(process.env.LLM_DAILY_HARD_USD, IS_PROD ? 10 : 3),
  };
}

const REFRESH_MS = 60_000;
const todayUtc = (d = new Date()) => d.toISOString().slice(0, 10);

const state = {
  day: todayUtc(),
  dbTotal: 0,        // 마지막으로 DB 에서 읽은 오늘 합계
  local: 0,          // 그 뒤 이 프로세스가 더한 몫
  lastRefresh: 0,
  refreshing: null,
  alerted: new Set(), // 오늘 보낸 단계(메모리 — DB 표가 정본)
  dbOk: false,
};

function rollDay() {
  const d = todayUtc();
  if (d !== state.day) {
    state.day = d; state.dbTotal = 0; state.local = 0; state.lastRefresh = 0; state.alerted = new Set();
  }
}

async function refresh() {
  if (state.refreshing) return state.refreshing;
  state.refreshing = (async () => {
    try {
      rollDay();
      const day = state.day;
      const [rows] = await sequelize.query(
        'SELECT COALESCE(SUM(cost_usd),0) AS total FROM ai_usage_daily WHERE usage_date = ?',
        { replacements: [day] },
      );
      if (day === state.day) {
        state.dbTotal = Number(rows[0] && rows[0].total) || 0;
        state.local = 0;
        state.dbOk = true;
      }
    } catch (e) {
      state.dbOk = false;
      console.warn('[aiBudget] 오늘 합계 읽기 실패 — 브레이크 열어 둠:', e.message);
    } finally {
      state.lastRefresh = Date.now();
      state.refreshing = null;
    }
  })();
  return state.refreshing;
}

function todayTotal() {
  rollDay();
  if (Date.now() - state.lastRefresh > REFRESH_MS) refresh().catch(() => {});
  return state.dbTotal + state.local;
}

/**
 * 호출 전 판정. 막으면 'soft' | 'hard', 통과면 null.
 * @param {'interactive'|'background'} tier
 */
function check(tier = 'interactive') {
  const total = todayTotal();
  const { soft, hard } = limits();
  if (total >= hard) return 'hard';
  if (tier === 'background' && total >= soft) return 'soft';
  return null;
}

function hardBlocked() { return check('interactive') === 'hard'; }

const toInt = (v) => { const n = Math.round(Number(v) || 0); return n > 0 ? n : 0; };

/**
 * 장부에 한 번(또는 calls 번) 더한다. 반환은 이번 금액(USD). 쓰기는 기다리지 않는다.
 * @param {object} p
 */
function record({ source = 'backend', provider = 'openai', businessId = 0, userId = 0, purpose = 'generic', model = 'unknown',
  calls = 1, blockedCalls = 0, tokensIn = 0, tokensCached = 0, tokensCacheWrite = 0, tokensOut = 0, testName } = {}) {
  rollDay();
  const tin = toInt(tokensIn);
  const tcached = Math.min(toInt(tokensCached), tin);
  const tout = toInt(tokensOut);
  // 시험 이름은 여기서만 붙인다(용도@이름). 운영에서는 버린다 — 고객이 머리글을 실어도 장부 이름이 바뀌지 않는다.
  const test = IS_PROD ? null : (testName !== undefined ? testNameOf(testName) : currentTest());
  const name = `${String(purpose).split('@')[0].slice(0, 48)}${test ? `@${test}` : ''}`;
  const cost = costOf(String(model), tin, tcached, tout, { unknown: 'max', cacheWriteTokens: toInt(tokensCacheWrite) });
  state.local += cost;
  const day = state.day;
  sequelize.query(
    `INSERT INTO ai_usage_daily
       (usage_date, source, provider, business_id, user_id, purpose, model, calls, blocked_calls, tokens_in, tokens_cached, tokens_out, cost_usd, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
     ON DUPLICATE KEY UPDATE
       calls = calls + VALUES(calls), blocked_calls = blocked_calls + VALUES(blocked_calls),
       tokens_in = tokens_in + VALUES(tokens_in), tokens_cached = tokens_cached + VALUES(tokens_cached),
       tokens_out = tokens_out + VALUES(tokens_out), cost_usd = cost_usd + VALUES(cost_usd), updated_at = NOW()`,
    {
      replacements: [day, String(source).slice(0, 16), String(provider).slice(0, 24), toInt(businessId), toInt(userId),
        name, String(model).slice(0, 60), toInt(calls), toInt(blockedCalls), tin, tcached, tout, cost.toFixed(6)],
    },
  ).catch((e) => console.warn('[aiBudget] 장부 쓰기 실패(호출은 그대로):', e.message));
  if (cost > 0) maybeAlert().catch(() => {});
  return cost;
}

// ─── 알림 ───
async function maybeAlert() {
  const total = state.dbTotal + state.local;
  const { soft, hard } = limits();
  const level = total >= hard ? 'hard' : total >= soft ? 'soft' : total >= soft * 0.8 ? 'warn80' : null;
  if (!level || state.alerted.has(level)) return;
  state.alerted.add(level);
  const day = state.day;
  try {
    const [res] = await sequelize.query(
      'INSERT IGNORE INTO ai_budget_alerts (alert_date, level, total_usd, created_at) VALUES (?, ?, ?, NOW())',
      { replacements: [day, level, total.toFixed(6)] },
    );
    const affected = res && (res.affectedRows != null ? res.affectedRows : res);
    if (!affected) return; // 오늘 이미 보냄(재시작 뒤 등)
    const [top] = await sequelize.query(
      `SELECT purpose, model, ROUND(SUM(cost_usd),4) usd, SUM(calls) calls FROM ai_usage_daily
        WHERE usage_date = ? GROUP BY purpose, model ORDER BY usd DESC LIMIT 3`,
      { replacements: [day] },
    );
    const env = IS_PROD ? '운영' : '개발';
    const head = {
      warn80: `AI 사용액이 오늘 1차 한도의 80% 를 넘었습니다`,
      soft: `AI 사용액이 오늘 1차 한도를 넘어 뒷일(위키 묶기·보고서 문장·새 소식·SNS 글·지식 태그 등)을 멈췄습니다`,
      hard: `AI 사용액이 오늘 2차 한도를 넘어 모든 AI 호출을 멈췄습니다 (Cue·번역·Q note 다듬기 포함)`,
    }[level];
    const lines = [
      `${head}.`,
      `${env} 서버 · 오늘(UTC ${day}) $${total.toFixed(2)} · 1차 $${soft} · 2차 $${hard}`,
      '',
      '가장 많이 쓴 용도:',
      ...(top || []).map((r) => `- ${r.purpose} (${r.model}) $${r.usd} · ${r.calls}회`),
      '',
      '푸는 법: 원인을 확인한 뒤 서버 .env 의 LLM_DAILY_BUDGET_USD / LLM_DAILY_HARD_USD 를 올리고 백엔드를 다시 시작합니다. UTC 자정에 저절로 풀립니다.',
    ];
    const { notifyPlatformAdmins } = require('./platformNotify');
    await notifyPlatformAdmins({
      eventKind: 'payment', // 비용 계열 기존 종류(providerCredit 와 같음)
      title: `[운영] ${head}`,
      body: lines.join('\n'),
      link: '/admin',
    });
  } catch (e) {
    console.warn('[aiBudget] 알림 실패:', e.message);
  }
}

// 시작할 때 한 번 맞춘다(테이블이 없으면 열어 둔 채 경고만)
refresh().catch(() => {});

function snapshot() {
  const { soft, hard } = limits();
  return { day: state.day, total_usd: Number((state.dbTotal + state.local).toFixed(6)), soft_usd: soft, hard_usd: hard, db_ok: state.dbOk };
}

module.exports = { record, check, hardBlocked, refresh, snapshot, limits, _state: state };
