// 가입 설문 분석 — 플랫폼 관리자 «가입 설문» 표 한 벌 (2026-12-15 · 설계 docs/marketing/SIGNUP_SURVEY_OFFER_DESIGN.md §9 «최소 관리자 화면»)
//   행 = Q1 출처(또는 Q2 문제), 열 = 답한 곳 · 활성 · 첫 결제 · 할인 사용 · 할인액. 비율보다 건수(표본이 작다 — Fable).
//   + Q1-b 원문 목록 · «기계 귀속 × 본인 답» 교차 · 판정 숫자(응답률 · 기계 귀속 없음을 채운 건수 · 기타+기억 안 남).
//   ★ 시험 워크스페이스·결제 면제는 뺀다(광고 성과 표 «내부» 와 같은 선 — TEST_SLUGS).
//   ★ 활성 = services/activationStats 한 벌(광고 성과 표와 같은 정의 — 가입 7일 안 넷 중 하나).
const { sequelize } = require('../config/database');
const { activationFlags, isActive } = require('./activationStats');
const { TEST_SLUGS } = require('./adPerformanceStats');
const { SOURCES, PAINS, TOOLS, HELPS } = require('./signupSurvey');

const DAY = 86400000;
const kstStart = (d) => new Date(`${d}T00:00:00+09:00`);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// 기계 귀속이 «모름» 인 값 — 본인 답이 채워 주는 칸(이 기능의 진짜 값)
const MACHINE_UNKNOWN = new Set([null, '', 'direct', '(unknown)', '(none)', 'none']);

function parseJson(v) {
  if (v == null) return null;
  if (typeof v === 'object') return v;
  try { return JSON.parse(v); } catch { return null; }
}

function empty() { return { answered: 0, active: 0, first_paid: 0, discount_used: 0, discount_amount: 0 }; }

/** @param {{from:string,to:string}} q — 한국 날짜 YYYY-MM-DD(워크스페이스를 만든 날 기준 — 분자·분모가 같은 무리여야 응답률이 100% 를 넘지 않는다, Fable 완료 검증 메모) */
async function surveyStats({ from, to }) {
  if (!DATE_RE.test(from || '') || !DATE_RE.test(to || '')) { const e = new Error('invalid_range'); e.status = 400; throw e; }
  const fromT = kstStart(from);
  const toT = new Date(kstStart(to).getTime() + DAY);

  const [rows] = await sequelize.query(
    `SELECT s.business_id, s.user_id, s.source, s.source_other, s.search_text, s.pains, s.pain_other, s.tools, s.help,
            s.answered_via, s.offer_expires_at, s.offer_skip_reason, s.created_at,
            COALESCE(fa.channel, u.signup_source) machine
       FROM signup_surveys s
       JOIN businesses b ON b.id = s.business_id
       LEFT JOIN users u ON u.id = s.user_id
       LEFT JOIN signup_attributions fa ON fa.user_id = s.user_id AND fa.touch = 'first'
      WHERE b.created_at >= :from AND b.created_at < :to
        AND (b.slug IS NULL OR b.slug NOT IN (:testSlugs)) AND b.billing_exempt = 0`,
    { replacements: { from: fromT, to: toT, testSlugs: TEST_SLUGS } },
  );
  // 분모 — 같은 기간에 만들어진 워크스페이스(답할 수 있었던 곳)
  const [[created]] = await sequelize.query(
    `SELECT COUNT(*) n FROM businesses b
      WHERE b.created_at >= :from AND b.created_at < :to AND b.deleted_at IS NULL
        AND (b.slug IS NULL OR b.slug NOT IN (:testSlugs)) AND b.billing_exempt = 0`,
    { replacements: { from: fromT, to: toT, testSlugs: TEST_SLUGS } },
  );

  const bizIds = rows.map((r) => Number(r.business_id));
  const pays = bizIds.length ? (await sequelize.query(
    `SELECT business_id, line_items FROM payments
      WHERE business_id IN (:ids) AND kind = 'plan' AND status = 'paid' AND is_revenue = 1`,
    { replacements: { ids: bizIds } },
  ))[0] : [];
  const paidBiz = new Set();
  const discByBiz = new Map();
  for (const p of pays) {
    const bid = Number(p.business_id);
    paidBiz.add(bid);
    const lines = parseJson(p.line_items);
    const d = Array.isArray(lines) ? lines.filter((l) => l && l.kind === 'survey_discount').reduce((a, l) => a + Math.abs(Number(l.amount) || 0), 0) : 0;
    if (d > 0) discByBiz.set(bid, (discByBiz.get(bid) || 0) + d);
  }
  const flags = await activationFlags(rows.map((r) => Number(r.user_id)));

  const bySource = Object.fromEntries(SOURCES.map((k) => [k, empty()]));
  const byPain = Object.fromEntries(PAINS.map((k) => [k, empty()]));
  const tools = Object.fromEntries(TOOLS.map((k) => [k, 0]));
  const help = Object.fromEntries(HELPS.map((k) => [k, 0]));
  const cross = {};      // machine → source → n
  const total = empty();
  let machineUnknown = 0; let filledUnknown = 0; let vague = 0; let offered = 0;
  const texts = [];
  const add = (g, r) => {
    g.answered += 1;
    if (r.active) g.active += 1;
    if (r.paid) g.first_paid += 1;
    if (r.disc > 0) { g.discount_used += 1; g.discount_amount += r.disc; }
  };

  for (const raw of rows) {
    const bid = Number(raw.business_id);
    const r = { active: isActive(flags.get(Number(raw.user_id))), paid: paidBiz.has(bid), disc: discByBiz.get(bid) || 0 };
    add(total, r);
    if (bySource[raw.source]) add(bySource[raw.source], r);
    for (const p of (parseJson(raw.pains) || [])) if (byPain[p]) add(byPain[p], r);
    for (const tl of (parseJson(raw.tools) || [])) if (tl in tools) tools[tl] += 1;
    if (raw.help && raw.help in help) help[raw.help] += 1;
    if (raw.offer_expires_at) offered += 1;
    const m = MACHINE_UNKNOWN.has(raw.machine) ? '(unknown)' : String(raw.machine);
    cross[m] = cross[m] || {};
    cross[m][raw.source] = (cross[m][raw.source] || 0) + 1;
    const vagueAns = raw.source === 'dont_remember' || raw.source === 'other';
    if (vagueAns) vague += 1;
    if (m === '(unknown)') { machineUnknown += 1; if (!vagueAns) filledUnknown += 1; }
    if (raw.search_text || raw.source_other || raw.pain_other) {
      texts.push({
        at: raw.created_at, source: raw.source,
        search_text: raw.search_text || null, source_other: raw.source_other || null, pain_other: raw.pain_other || null,
      });
    }
  }

  return {
    range: { from, to },
    verdict: {
      created: Number(created.n || 0),
      answered: rows.length,
      response_rate: created.n ? Math.round((rows.length / Number(created.n)) * 1000) / 10 : null,   // 목표 ≥ 60
      machine_unknown: machineUnknown,
      filled_unknown: filledUnknown,                                                                // 이 기능의 진짜 값
      vague,
      vague_rate: rows.length ? Math.round((vague / rows.length) * 1000) / 10 : null,               // 목표 ≤ 20
      offered,
    },
    total,
    by_source: SOURCES.map((k) => ({ key: k, ...bySource[k] })),
    by_pain: PAINS.map((k) => ({ key: k, ...byPain[k] })),
    tools: TOOLS.map((k) => ({ key: k, n: tools[k] })),
    help: HELPS.map((k) => ({ key: k, n: help[k] })),
    cross: Object.entries(cross).map(([machine, m]) => ({ machine, counts: m, n: Object.values(m).reduce((a, b) => a + b, 0) }))
      .sort((a, b) => b.n - a.n).slice(0, 30),
    texts: texts.sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 200),
  };
}

module.exports = { surveyStats };
