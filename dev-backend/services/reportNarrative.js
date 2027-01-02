// services/reportNarrative.js — #85 보고서 executive summary(SCR 구조) AI 생성.
// 스냅샷 데이터(KPI·하이라이트·리스크·블로커·다음) → SCR(상황·문제·해결) 경영진 요약.
// 온디맨드(버튼) 전용 — 자동 호출 안 함(AI 최소사용 원칙). 보고서 IA/탭 불변, 서술 블록만.
// LLM 호출은 게이트웨이 단일 지점을 지난다 (services/llm.js).
const { callLLM, isEnabled } = require('./llm');
const { buildAutoSnapshot } = require('./reportUnitSnapshot');
const { buildIntegratedRollup } = require('./integratedRollup');

const LISTS = ['highlights', 'in_progress', 'risks', 'blockers', 'next', 'issues'];
// 이슈는 제목이 없고 body 만 있다 — 안 읽으면 이슈가 통째로 빠진다.
const textOf = (t) => String((typeof t === 'string' ? t : (t && (t.title || t.name || t.body))) || '').trim().slice(0, 200);
const briefList = (arr, n = 12) => (Array.isArray(arr) ? arr.map(textOf).filter(Boolean).slice(0, n) : []);

// 전사 — 프로젝트마다 한 건씩 돌아가며 뽑는다(한 프로젝트의 지연 업무가 칸을 다 차지하지 않게).
function spreadList(projects, key, n = 12) {
  const queues = projects.map((p) => briefList(p.snap?.[key], n).map((x) => `${x} (${p.name})`));
  const out = [];
  for (let i = 0; i < n && out.length < n; i += 1) {
    for (const q of queues) if (q[i] && out.length < n) out.push(q[i]);
  }
  return out;
}

// 전사 스냅샷(integratedRollup)은 업무가 projects[].snap · members[].snap 안에 있다.
//   숫자는 화면 상단 칸과 같은 summary 를 그대로 쓰고, members 는 더하지 않는다 — 같은 업무가 두 번 세어진다.
function workspaceInput(s) {
  const m = s.summary || {};
  const kpi = {
    completed_in_period: m.completed_in_period || 0, in_progress: m.in_progress || 0,
    open_issues: m.open_issues || 0, overdue: m.overdue || 0, deliverables: m.deliverables || 0,
    projects_total: m.projects_total || 0, members_total: m.members_total || 0,
  };
  const overdueOf = (p) => p.snap?.kpi?.overdue_count || 0;
  const active = s.projects
    .filter((p) => overdueOf(p) > 0 || LISTS.some((k) => (p.snap?.[k] || []).length > 0))
    .sort((a, b) => overdueOf(b) - overdueOf(a));
  const data = { kpi };
  for (const k of LISTS) data[k] = spreadList(active, k);
  data.projects_top = active.slice(0, 12).map((p) => ({
    name: p.name, health: p.snap.kpi?.health, progress_percent: p.snap.kpi?.progress_percent,
    overdue: overdueOf(p), in_progress: p.snap.kpi?.in_progress_count || 0, open_issues: p.snap.kpi?.open_issues || 0,
  }));
  return data;
}

// 스냅샷 → AI 에 줄 재료. empty 면 쓸 것이 없다 — 라우트가 AI 를 부르지 않는다(차감 0).
function buildNarrativeInput(snapshot) {
  const s = snapshot || {};
  let data;
  if (Array.isArray(s.projects)) data = workspaceInput(s);
  else {
    data = { kpi: s.kpi || {} };
    for (const k of LISTS) data[k] = briefList(s[k]);
  }
  const k = data.kpi;
  const counts = [k.completed_in_period, k.in_progress, k.in_progress_count, k.overdue, k.overdue_count, k.open_issues];
  const empty = LISTS.every((key) => data[key].length === 0) && !counts.some((v) => Number(v) > 0);
  return { data, empty };
}

// 초안의 최신 재료 — 저장본(auto_snapshot)은 처음 만들 때 값이라 화면 숫자와 어긋난다. 확정본은 라우트가 먼저 막는다.
async function freshSnapshot(unit) {
  const fresh = unit.scope === 'workspace'
    ? await buildIntegratedRollup(unit.business_id, unit.period_type, unit.period_start)
    : await buildAutoSnapshot(unit.business_id, unit.scope, unit.scope_ref_id, unit.period_type, unit.period_start);
  return { ...(fresh || unit.auto_snapshot || {}), ...(unit.edited_overrides || {}) };
}

// 요약은 모든 화면에서 글자 그대로 보인다 — 마크다운 기호를 남기지 않는다.
const plain = (v) => String(v || '').replace(/\*\*/g, '').replace(/^#+\s+/gm, '').trim();

// 재료(buildNarrativeInput 의 data) + 컨텍스트 → { headline, situation, complication, resolution, narrative }
async function generateScrNarrative({ input, scopeLabel, periodLabel, lang = 'ko', businessId = null }) {
  if (!isEnabled()) throw new Error('OPENAI_API_KEY missing');
  const data = { scope: scopeLabel || '', period: periodLabel || '', ...input };
  const isKo = lang !== 'en';
  const SYSTEM = isKo
    ? `당신은 PlanQ의 시니어 PM이다. 주어진 보고 데이터로 경영진용 요약을 SCR(상황·문제·해결) 구조로 작성한다.
- headline: 한 문장 핵심 메시지(가능하면 정량 포함, 30자 내외)
- situation: 현재 진행 상황(KPI·완료·진행 중심). 2~3문장.
- complication: 리스크·지연·블로커. 없으면 "특이 리스크 없음". 2~3문장.
- resolution: 다음 조치·의사결정 필요사항. 2~3문장.
데이터 뜻: kpi.completed_in_period=이번 기간 완료, in_progress(_count)=진행 중, overdue(_count)=지연, open_issues=이슈 / highlights=완료한 업무, risks=지연된 업무, blockers=막히거나 대기 중인 업무, next=다음 기간 계획.
규칙: 데이터에 있는 사실만, 과장·추측 금지. 건수는 kpi 값만 쓴다(목록은 일부 예시라 세지 않는다). 데이터의 영어 키 이름을 글에 쓰지 않는다. 마크다운 기호(**, #)를 쓰지 않는다. 한국어. 반드시 JSON 만: {"headline","situation","complication","resolution"}`
    : `You are a senior PM at PlanQ. Write an executive summary from the report data using the SCR (Situation-Complication-Resolution) structure.
- headline: one-sentence key message (include numbers if possible, ~12 words)
- situation: current progress (KPI, completed, in-progress). 2-3 sentences.
- complication: risks, delays, blockers. If none, say "No notable risks." 2-3 sentences.
- resolution: next actions and decisions needed. 2-3 sentences.
Data meaning: kpi.completed_in_period = completed this period, in_progress(_count) = in progress, overdue(_count) = overdue, open_issues = issues / highlights = completed tasks, risks = overdue tasks, blockers = blocked or waiting tasks, next = planned for the next period.
Rules: only facts present in the data, no exaggeration or speculation. Take counts only from kpi (lists are partial samples, do not count them). Do not write raw data key names. No markdown symbols (**, #). English. Respond as JSON only: {"headline","situation","complication","resolution"}`;

  const { content, fallback, model, input_tokens, output_tokens, cached_tokens, cache_write_tokens } = await callLLM({
    ctx: { businessId },
    purpose: 'report',
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: JSON.stringify(data).slice(0, 40_000) },
    ],
    json: true,
    fallback: '',
  });
  // 이 호출부는 실패를 삼키지 않는다 — 보고서는 반쯤 빈 채로 저장되면 안 된다 (옛 동작 유지: throw).
  if (fallback) throw new Error('LLM 호출 실패 (게이트웨이 재시도 후에도)');
  let parsed = {};
  try { parsed = JSON.parse(content || '{}'); } catch { parsed = {}; }

  const headline = plain(parsed.headline);
  const situation = plain(parsed.situation);
  const complication = plain(parsed.complication);
  const resolution = plain(parsed.resolution);
  // 사용량은 호출부(라우트)가 적는다 — 돈은 이미 나갔으므로 빈 답이어도 토큰을 들고 나간다.
  const usage = { model, input: input_tokens, output: output_tokens, cached: cached_tokens, cacheWrite: cache_write_tokens };
  // 읽을 수 없는 답이면 실패다 — 제목 줄만 있는 빈 요약이 사람이 쓴 코멘트를 덮지 않게.
  if (!headline && !situation && !complication && !resolution) {
    throw Object.assign(new Error('빈 요약'), { usage });
  }
  const L = isKo ? { s: '상황', c: '문제', r: '해결' } : { s: 'Situation', c: 'Complication', r: 'Resolution' };
  const narrative = [
    headline,
    '', `📌 ${L.s}`, situation,
    '', `📌 ${L.c}`, complication,
    '', `📌 ${L.r}`, resolution,
  ].join('\n').trim();

  return { headline, situation, complication, resolution, narrative, usage };
}

module.exports = { generateScrNarrative, buildNarrativeInput, freshSnapshot };
