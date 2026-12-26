// 통계 탭 «PDF 보고서» 틀 — routes/stats.js GET /:businessId/:tab/pdf 가 부른다(Fable 설계 2026-12-15, .claude/plans/qmxp40u4l.md).
//
// 원칙
//   - 숫자는 화면 API 와 같은 빌더의 결과를 **그대로** 찍는다. 여기서 다시 계산하지 않는다(그래프 축 같은 그리기 값만).
//   - 사람이 쓴 문자열(프로젝트·고객·업무 제목·멤버 이름·카테고리·인사이트 문구)은 전부 escapeHtml.
//     Puppeteer 가 setContent 로 그리므로 안 하면 <img src> 로 내부 주소를 부를 수 있다. 외부 폰트·이미지·스크립트 0.
//   - 값이 null 이면 «—»(0 으로 찍지 않는다). 금액은 워크스페이스 홈 통화(formatMoney), 외화는 각주.
//   - 서버엔 i18n 이 없다 — 문구는 아래 사전(ko/en). 언어는 요청자 언어.
//   - 표: 업무 표만 상위 200행 + 각주, 나머지는 300행 넘으면 자르고 각주. KPI·퍼널은 자르기 전 전체로(빌더가 이미 계산).

const { escapeHtml: esc, formatMoney } = require('./pdfTemplates');
const { durationText } = require('./durationText');

const TASKS_ROW_CAP = 200;
const OTHER_ROW_CAP = 300;

const T = {
  ko: {
    tabs: { overview: '개요', tasks: '업무·시간', profit: '프로젝트 수익성', team: '직원·생산성', finance: '비용·재무', entry: '고객 창구' },
    reportTitle: (tab) => `통계 보고서 · ${tab}`,
    period: '기간', generated: '만든 시각', author: '만든 사람', currency: '기준 통화', segment: '구분',
    scopeNote: (name) => `이 보고서는 ${name} 님이 볼 수 있는 범위로 만들었습니다.`,
    seg: { client: '고객 프로젝트', internal: '내부 프로젝트', all: '전체' },
    filters: '필터', assignee: '담당자 번호', category: '카테고리', source: '출처',
    insights: '핵심 요약', kpis: '주요 지표', empty: '이 기간에 데이터가 없습니다.',
    rowsCut: (n, total) => `전체 ${total}건 중 ${n}건만 실었습니다 — 전체는 화면의 CSV 다운로드로 받으세요.`,
    fetchLimit: (n) => `조회 한도 ${n}건에 닿았습니다 — 기간을 좁히면 빠짐없이 셉니다.`,
    foreign: '외화(홈 통화에 합치지 않음)',
    page: '쪽',
    firstResponse: { samples: (n) => `고객 문의 ${n}건 · 사람이 답하기까지(중앙값)`, cue: (c) => `Cue가 먼저 답한 ${c}건은 뺐습니다`, empty: '이 기간에 사람이 답한 고객 문의가 없습니다' },
    k: {
      revenue: '매출(수금)', profit: '영업이익(추정)', utilization_pct: '가동률', issued: '발행액', active_projects: '활성 프로젝트',
      new_clients: '신규 고객', first_response_minutes: '첫 응답 중앙값', completed: '완료 업무', created: '생성 업무',
      leadtime_p50_days: '리드타임 중앙값', leadtime_p90_days: '리드타임 P90', bias_pct: '추정 편향', ai_accuracy_pct: 'Cue 예측 정확도',
      negative_margin: '적자 프로젝트', avg_profit_per_hour: '시간당 이익', total_revenue: '총 매출', total_profit: '총 이익', total_hours: '총 시간',
      internal_projects: '내부 프로젝트', internal_hours: '내부 투입 시간', internal_cost: '내부 원가',
      members: '인원', avg_utilization: '평균 가동률', top_revenue: '최고 매출 기여', top_accuracy: '최고 추정 정확도',
      over_util_count: '과부하 인원', total_completed: '완료 업무 합계', faq_accepted: '등록한 FAQ', faq_time_saved: 'FAQ 절감 시간',
      total_cost: '총 비용', margin_pct: '이익률', receivable: '미수금', overhead: '고정비 배분',
      visitors: '방문', requested: '상담 신청', confirmed: '확정', registered: '고객 등록',
    },
    chart: { trend12: '최근 12개월 매출·이익', costTrend: '최근 12개월 매출·비용·이익', funnel: '상태별 업무 수', utilDist: '가동률 분포', expenses: '카테고리별 지출', entryFunnel: '창구 단계', categories: '카테고리 상위' },
    series: { revenue: '매출', profit: '이익', cost: '비용' },
    status: { not_started: '미진행', in_progress: '진행중', reviewing: '확인중', on_hold: '보류', completed: '완료', canceled: '취소' },
    util: { under60: '60% 미만', normal: '60~90%', over90: '90~100%', over100: '100% 초과' },
    entry: { pending: '대기', declined: '거절', canceled: '취소' },
    sections: { table: '업무 상세(완료)', byClient: '고객사별', projects: '프로젝트 손익', internal: '내부 프로젝트 투자', members: '멤버별', categories: '카테고리 상위', expenses: '지출 내역', watch: '진행 중 예산 초과', breakdown: '그 밖의 신청' },
    col: {
      title: '업무', assignee: '담당', category: '카테고리', user_est: '예상(h)', ai_est: 'Cue 예측(h)', actual: '실제(h)', accuracy: '정확도', leadtime: '리드타임(일)',
      client: '고객', projects: '프로젝트 수', revenue: '매출', labor: '인건비', direct: '직접비', profit: '이익', margin: '이익률', hours: '시간', est_hours: '예상 시간', pph: '시간당 이익',
      project: '프로젝트', status: '상태', total_cost: '원가', name: '이름', role: '역할', util: '가동률', completed: '완료', revenue_share: '매출 기여', rate: '실효 단가',
      count: '건수', pct: '비율', cum: '누적', amount: '금액', estimated: '예상(h)', over: '초과',
    },
    hoursUnit: '시간', daysUnit: '일', minutesUnit: '분', peopleUnit: '명', countUnit: '건',
    uncosted: (h, n) => `단가가 입력되지 않은 멤버 ${n}명의 ${h}시간은 인건비 0 으로 계산됐습니다 — 이익이 실제보다 크게 보일 수 있습니다.`,
  },
  en: {
    tabs: { overview: 'Overview', tasks: 'Tasks & time', profit: 'Project profitability', team: 'Team & productivity', finance: 'Costs & finance', entry: 'Client entry' },
    reportTitle: (tab) => `Statistics report · ${tab}`,
    period: 'Period', generated: 'Generated', author: 'Prepared by', currency: 'Currency', segment: 'Segment',
    scopeNote: (name) => `This report covers only what ${name} can access.`,
    seg: { client: 'Client projects', internal: 'Internal projects', all: 'All' },
    filters: 'Filters', assignee: 'Assignee ID', category: 'Category', source: 'Source',
    insights: 'Key takeaways', kpis: 'Key metrics', empty: 'No data in this period.',
    rowsCut: (n, total) => `Showing ${n} of ${total} rows — download the CSV on screen for the full list.`,
    fetchLimit: (n) => `Hit the ${n}-row query limit — narrow the period to count everything.`,
    foreign: 'Foreign currency (not added to home currency)',
    page: 'Page',
    firstResponse: { samples: (n) => `Median time to a person's reply · ${n} client ${n === 1 ? 'inquiry' : 'inquiries'}`, cue: (c) => `Excludes ${c} that Cue answered first`, empty: 'No client inquiries answered by a person in this period' },
    k: {
      revenue: 'Revenue (collected)', profit: 'Operating profit (est.)', utilization_pct: 'Utilization', issued: 'Issued', active_projects: 'Active projects',
      new_clients: 'New clients', first_response_minutes: 'Median first response', completed: 'Completed tasks', created: 'Created tasks',
      leadtime_p50_days: 'Lead time median', leadtime_p90_days: 'Lead time P90', bias_pct: 'Estimate bias', ai_accuracy_pct: 'Cue estimate accuracy',
      negative_margin: 'Loss-making projects', avg_profit_per_hour: 'Profit per hour', total_revenue: 'Total revenue', total_profit: 'Total profit', total_hours: 'Total hours',
      internal_projects: 'Internal projects', internal_hours: 'Internal hours', internal_cost: 'Internal cost',
      members: 'Members', avg_utilization: 'Avg utilization', top_revenue: 'Top revenue share', top_accuracy: 'Top estimate accuracy',
      over_util_count: 'Overloaded', total_completed: 'Tasks completed', faq_accepted: 'FAQs added', faq_time_saved: 'FAQ time saved',
      total_cost: 'Total cost', margin_pct: 'Margin', receivable: 'Receivables', overhead: 'Overhead allocated',
      visitors: 'Visitors', requested: 'Requests', confirmed: 'Confirmed', registered: 'Registered clients',
    },
    chart: { trend12: 'Revenue & profit, last 12 months', costTrend: 'Revenue, cost & profit, last 12 months', funnel: 'Tasks by status', utilDist: 'Utilization distribution', expenses: 'Spending by category', entryFunnel: 'Entry funnel', categories: 'Top categories' },
    series: { revenue: 'Revenue', profit: 'Profit', cost: 'Cost' },
    status: { not_started: 'Not started', in_progress: 'In progress', reviewing: 'In review', on_hold: 'On hold', completed: 'Completed', canceled: 'Canceled' },
    util: { under60: 'Under 60%', normal: '60–90%', over90: '90–100%', over100: 'Over 100%' },
    entry: { pending: 'Pending', declined: 'Declined', canceled: 'Canceled' },
    sections: { table: 'Task detail (completed)', byClient: 'By client', projects: 'Project P&L', internal: 'Internal project investment', members: 'By member', categories: 'Top categories', expenses: 'Spending detail', watch: 'In progress over budget', breakdown: 'Other requests' },
    col: {
      title: 'Task', assignee: 'Assignee', category: 'Category', user_est: 'Est. (h)', ai_est: 'Cue est. (h)', actual: 'Actual (h)', accuracy: 'Accuracy', leadtime: 'Lead time (d)',
      client: 'Client', projects: 'Projects', revenue: 'Revenue', labor: 'Labor', direct: 'Direct', profit: 'Profit', margin: 'Margin', hours: 'Hours', est_hours: 'Est. hours', pph: 'Profit/h',
      project: 'Project', status: 'Status', total_cost: 'Cost', name: 'Name', role: 'Role', util: 'Utilization', completed: 'Completed', revenue_share: 'Revenue share', rate: 'Effective rate',
      count: 'Count', pct: 'Share', cum: 'Cumulative', amount: 'Amount', estimated: 'Est. (h)', over: 'Over',
    },
    hoursUnit: 'h', daysUnit: 'd', minutesUnit: 'min', peopleUnit: '', countUnit: '',
    uncosted: (h, n) => `${h} hours from ${n} member(s) without a cost rate were counted as zero labor cost — profit may look higher than it is.`,
  },
};

// ── 값 표기 ──
const isNum = (v) => v != null && v !== '' && Number.isFinite(Number(v));
function fmtNum(v, lang, digits = 0) {
  if (!isNum(v)) return '—';
  return Number(v).toLocaleString(lang === 'en' ? 'en-US' : 'ko-KR', { minimumFractionDigits: 0, maximumFractionDigits: digits });
}
const fmtPct = (v, lang) => (isNum(v) ? `${fmtNum(v, lang, 1)}%` : '—');
const fmtMoney = (v, cur, lang) => (isNum(v) ? formatMoney(Math.round(Number(v)), cur || 'KRW', lang) : '—');

// 워크스페이스 시간대로 «YYYY-MM-DD HH:mm»
function fmtStamp(d, tz) {
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
      .formatToParts(d).filter((x) => x.type !== 'literal').map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day} ${String(p.hour).replace('24', '00')}:${p.minute} (${tz})`;
  } catch { return d.toISOString(); }
}

// ── 그래프 (인라인 SVG, 그리기 값만 계산) ──
const PALETTE = { revenue: '#0F766E', profit: '#6366F1', cost: '#F59E0B' };
function lineChart(points, keys, L) {
  const pts = (points || []).filter(Boolean);
  if (!pts.length) return `<div class="empty">${esc(L.empty)}</div>`;
  const W = 680, H = 200, padL = 64, padR = 12, padT = 12, padB = 28;
  const vals = pts.flatMap((p) => keys.map((k) => Number(p[k]) || 0));
  let max = Math.max(0, ...vals), min = Math.min(0, ...vals);
  if (max === min) max = min + 1;
  const x = (i) => padL + (pts.length === 1 ? (W - padL - padR) / 2 : (i * (W - padL - padR)) / (pts.length - 1));
  const y = (v) => padT + ((max - v) * (H - padT - padB)) / (max - min);
  const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const v = min + (max - min) * f; const yy = y(v);
    return `<line x1="${padL}" x2="${W - padR}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" stroke="#E2E8F0"/><text x="${padL - 6}" y="${(yy + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="#64748B">${esc(fmtNum(Math.round(v), 'en'))}</text>`;
  }).join('');
  const zero = (min < 0) ? `<line x1="${padL}" x2="${W - padR}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="#94A3B8"/>` : '';
  const lines = keys.map((k) => {
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(Number(p[k]) || 0).toFixed(1)}`).join(' ');
    return `<path d="${d}" fill="none" stroke="${PALETTE[k] || '#334155'}" stroke-width="2"/>`;
  }).join('');
  const labels = pts.map((p, i) => `<text x="${x(i).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="9" fill="#64748B">${esc(String(p.month || '').slice(2))}</text>`).join('');
  const legend = keys.map((k) => `<span class="lg"><i style="background:${PALETTE[k] || '#334155'}"></i>${esc(L.series[k] || k)}</span>`).join('');
  return `<svg width="100%" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${grid}${zero}${lines}${labels}</svg><div class="legend">${legend}</div>`;
}
function barChart(items, fmt) {
  const rows = (items || []).filter((r) => r && isNum(r.value));
  if (!rows.length) return '';
  const max = Math.max(1, ...rows.map((r) => Number(r.value)));
  return `<div class="bars">${rows.map((r) => `
    <div class="bar-row"><div class="bar-label">${esc(r.label)}</div>
      <div class="bar-track"><div class="bar-fill" style="width:${Math.max(0, Math.min(100, (Number(r.value) / max) * 100)).toFixed(1)}%"></div></div>
      <div class="bar-val">${esc(fmt ? fmt(r.value) : String(r.value))}</div></div>`).join('')}</div>`;
}

// ── 표 ──
function table(cols, rows, L, { cap, total } = {}) {
  const list = rows || [];
  if (!list.length) return `<div class="empty">${esc(L.empty)}</div>`;
  const shown = cap ? list.slice(0, cap) : list;
  const head = cols.map((c) => `<th class="${c.num ? 'num' : ''}">${esc(c.label)}</th>`).join('');
  const body = shown.map((r) => `<tr>${cols.map((c) => {
    const raw = c.get(r);
    const cls = [c.num ? 'num' : '', c.neg && isNum(c.negVal ? c.negVal(r) : raw) && Number(c.negVal ? c.negVal(r) : raw) < 0 ? 'neg' : ''].join(' ').trim();
    return `<td class="${cls}">${esc(raw == null || raw === '' ? '—' : raw)}</td>`;
  }).join('')}</tr>`).join('');
  const all = total != null ? total : list.length;
  const note = shown.length < all ? `<div class="foot">${esc(L.rowsCut(shown.length, all))}</div>` : '';
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${note}`;
}

// ── 공통 조각 ──
function insightsBlock(list, L) {
  const items = (list || []).slice(0, 3);
  if (!items.length) return '';
  return `<h2>${esc(L.insights)}</h2><div class="insights">${items.map((i) => {
    const sev = i.severity || 'info';
    const stripe = sev === 'urgent' || sev === 'critical' ? '#EF4444' : sev === 'warning' ? '#F59E0B' : '#0F766E';
    return `<div class="insight" style="border-left-color:${stripe}"><div class="ins-title">${esc(i.title || '')}</div>${i.value ? `<div class="ins-value">${esc(i.value)}</div>` : ''}${i.hint ? `<div class="ins-hint">${esc(i.hint)}</div>` : ''}</div>`;
  }).join('')}</div>`;
}
function kpiBlock(entries, L) {
  const list = entries.filter(Boolean);
  if (!list.length) return '';
  return `<h2>${esc(L.kpis)}</h2><div class="kpis">${list.map((e) => `<div class="kpi"><div class="kpi-label">${esc(e.label)}</div><div class="kpi-value">${esc(e.value)}</div>${e.sub ? `<div class="kpi-sub">${esc(e.sub)}</div>` : ''}</div>`).join('')}</div>`;
}
function foreignNote(byCur, lang, L) {
  const pairs = Object.entries(byCur || {}).filter(([, v]) => isNum(v) && Number(v) !== 0);
  if (!pairs.length) return null;
  return `${L.foreign}: ${pairs.map(([c, v]) => formatMoney(v, c, lang)).join(' · ')}`;
}
const kv = (k) => (k && typeof k === 'object' ? k.value : k);

// 화면 OverviewTab 의 «첫 응답» 설명 줄과 같은 글(insights.json overview.kpi.firstResponse*)
function firstResponseSub(k, L) {
  const n = k?.samples || 0; const c = k?.cue_answered || 0;
  return [n ? L.firstResponse.samples(n) : L.firstResponse.empty, c ? L.firstResponse.cue(c) : ''].filter(Boolean).join(' · ');
}

// ── 탭별 본문 ──
function overviewBody(d, L, lang) {
  const cur = d.home_currency; const k = d.kpis || {};
  const notes = [foreignNote(k.revenue?.by_currency, lang, L), foreignNote(k.issued?.by_currency, lang, L)].filter(Boolean);
  return kpiBlock([
    { label: L.k.revenue, value: fmtMoney(kv(k.revenue), cur, lang) },
    { label: L.k.profit, value: fmtMoney(kv(k.profit), cur, lang) },
    { label: L.k.issued, value: fmtMoney(kv(k.issued), cur, lang) },
    { label: L.k.utilization_pct, value: fmtPct(kv(k.utilization_pct), lang) },
    { label: L.k.active_projects, value: fmtNum(kv(k.active_projects), lang) },
    { label: L.k.new_clients, value: fmtNum(kv(k.new_clients), lang) },
    { label: L.k.first_response_minutes, value: durationText(kv(k.first_response_minutes), lang), sub: firstResponseSub(k.first_response_minutes, L) },
  ], L)
    + `<h2>${esc(L.chart.trend12)}</h2>${lineChart(d.trend, ['revenue', 'profit'], L)}`
    + notes.map((n) => `<div class="foot">${esc(n)}</div>`).join('');
}

function tasksBody(d, L, lang, meta) {
  const k = d.kpis || {};
  const f = d.funnel || {};
  const total = (d.table || []).length;
  const cols = [
    { label: L.col.title, get: (r) => r.title },
    { label: L.col.assignee, get: (r) => r.assignee },
    { label: L.col.category, get: (r) => r.category },
    { label: L.col.user_est, num: true, get: (r) => (isNum(r.user_est) ? fmtNum(r.user_est, lang, 1) : null) },
    { label: L.col.ai_est, num: true, get: (r) => (isNum(r.ai_est) ? fmtNum(r.ai_est, lang, 1) : null) },
    { label: L.col.actual, num: true, get: (r) => (isNum(r.actual) ? fmtNum(r.actual, lang, 1) : null) },
    { label: L.col.accuracy, num: true, get: (r) => (isNum(r.accuracy_pct) ? fmtPct(r.accuracy_pct, lang) : null) },
    { label: L.col.leadtime, num: true, get: (r) => (isNum(r.leadtime_days) ? fmtNum(r.leadtime_days, lang, 1) : null) },
  ];
  const watch = (d.in_progress_watch || []);
  const limitNote = meta && meta.fetched >= meta.limit ? `<div class="foot">${esc(L.fetchLimit(meta.limit))}</div>` : '';
  return limitNote + kpiBlock([
    { label: L.k.completed, value: fmtNum(kv(k.completed), lang) },
    { label: L.k.created, value: fmtNum(kv(k.created), lang) },
    { label: L.k.leadtime_p50_days, value: isNum(kv(k.leadtime_p50_days)) ? `${fmtNum(kv(k.leadtime_p50_days), lang, 1)}${L.daysUnit}` : '—' },
    { label: L.k.leadtime_p90_days, value: isNum(kv(k.leadtime_p90_days)) ? `${fmtNum(kv(k.leadtime_p90_days), lang, 1)}${L.daysUnit}` : '—' },
    { label: L.k.bias_pct, value: fmtPct(kv(k.bias_pct), lang) },
    { label: L.k.ai_accuracy_pct, value: fmtPct(kv(k.ai_accuracy_pct), lang) },
  ], L)
    + `<h2>${esc(L.chart.funnel)}</h2>${barChart(['not_started', 'in_progress', 'reviewing', 'on_hold', 'completed', 'canceled'].filter((s) => s !== 'on_hold' || f.on_hold != null).map((s) => ({ label: L.status[s], value: f[s] || 0 })), (v) => fmtNum(v, lang))}`
    + ((d.categories_pareto || []).length ? `<h2>${esc(L.sections.categories)}</h2>${table([
      { label: L.col.category, get: (r) => r.category },
      { label: L.col.count, num: true, get: (r) => fmtNum(r.count, lang) },
      { label: L.col.pct, num: true, get: (r) => fmtPct(r.pct, lang) },
      { label: L.col.cum, num: true, get: (r) => fmtPct(r.cumulative_pct, lang) },
    ], d.categories_pareto, L)}` : '')
    + (watch.length ? `<h2>${esc(L.sections.watch)}</h2>${table([
      { label: L.col.title, get: (r) => r.title },
      { label: L.col.assignee, get: (r) => r.assignee_name },
      { label: L.col.estimated, num: true, get: (r) => fmtNum(r.estimated, lang, 1) },
      { label: L.col.actual, num: true, get: (r) => fmtNum(r.actual, lang, 1) },
      { label: L.col.over, num: true, get: (r) => `+${fmtNum(r.over_pct, lang)}%` },
    ], watch, L)}` : '')
    + `<h2 class="break-before">${esc(L.sections.table)}</h2>${table(cols, d.table, L, { cap: TASKS_ROW_CAP, total })}`;
}

function profitBody(d, L, lang) {
  const cur = d.home_currency; const k = d.kpis || {};
  if (d.segment === 'internal') {
    return kpiBlock([
      { label: L.k.internal_projects, value: fmtNum(kv(k.internal_projects), lang) },
      { label: L.k.internal_hours, value: `${fmtNum(kv(k.internal_hours), lang, 1)}${L.hoursUnit}` },
      { label: L.k.internal_cost, value: fmtMoney(kv(k.internal_cost), cur, lang) },
    ], L) + `<h2>${esc(L.sections.internal)}</h2>${table([
      { label: L.col.project, get: (r) => r.name },
      { label: L.col.hours, num: true, get: (r) => fmtNum(r.hours, lang, 1) },
      { label: L.col.est_hours, num: true, get: (r) => fmtNum(r.est_hours, lang, 1) },
      { label: L.col.labor, num: true, get: (r) => fmtMoney(r.labor_cost, cur, lang) },
      { label: L.col.direct, num: true, get: (r) => fmtMoney(r.direct_cost, cur, lang) },
      { label: L.col.total_cost, num: true, get: (r) => fmtMoney(r.total_cost, cur, lang) },
    ], d.table, L, { cap: OTHER_ROW_CAP })}`;
  }
  const cov = d.labor_cost_coverage;
  const covNote = cov && cov.complete === false ? `<div class="foot warn">${esc(L.uncosted(fmtNum(cov.uncosted_hours, lang, 1), cov.uncosted_member_count))}</div>` : '';
  const inv = d.internal_investment;
  return kpiBlock([
    { label: L.k.total_revenue, value: fmtMoney(kv(k.total_revenue), cur, lang) },
    { label: L.k.total_profit, value: fmtMoney(kv(k.total_profit), cur, lang) },
    { label: L.k.active_projects, value: fmtNum(kv(k.active_projects), lang) },
    { label: L.k.negative_margin, value: fmtNum(kv(k.negative_margin), lang) },
    { label: L.k.avg_profit_per_hour, value: fmtMoney(kv(k.avg_profit_per_hour), cur, lang) },
    { label: L.k.total_hours, value: `${fmtNum(kv(k.total_hours), lang, 1)}${L.hoursUnit}` },
  ], L) + covNote
    + `<h2>${esc(L.sections.byClient)}</h2>${table([
      { label: L.col.client, get: (r) => r.client },
      { label: L.col.projects, num: true, get: (r) => fmtNum(r.project_count, lang) },
      { label: L.col.revenue, num: true, get: (r) => fmtMoney(r.revenue, cur, lang) },
      { label: L.col.labor, num: true, get: (r) => fmtMoney(r.labor_cost, cur, lang) },
      { label: L.col.direct, num: true, get: (r) => fmtMoney(r.direct_cost, cur, lang) },
      { label: L.col.profit, num: true, neg: true, negVal: (r) => r.profit, get: (r) => fmtMoney(r.profit, cur, lang) },
      { label: L.col.margin, num: true, get: (r) => fmtPct(r.margin_pct, lang) },
      { label: L.col.hours, num: true, get: (r) => fmtNum(r.hours, lang, 1) },
    ], d.by_client, L, { cap: OTHER_ROW_CAP })}`
    + `<h2>${esc(L.sections.projects)}</h2>${table([
      { label: L.col.project, get: (r) => r.name },
      { label: L.col.client, get: (r) => r.client },
      { label: L.col.revenue, num: true, get: (r) => fmtMoney(r.revenue, cur, lang) },
      { label: L.col.profit, num: true, neg: true, negVal: (r) => r.profit, get: (r) => fmtMoney(r.profit, cur, lang) },
      { label: L.col.margin, num: true, get: (r) => fmtPct(r.margin_pct, lang) },
      { label: L.col.hours, num: true, get: (r) => fmtNum(r.hours, lang, 1) },
      { label: L.col.pph, num: true, get: (r) => fmtMoney(r.profit_per_hour, cur, lang) },
    ], d.table, L, { cap: OTHER_ROW_CAP })}`
    + (inv && inv.project_count > 0 ? `<div class="foot">${esc(`${L.sections.internal}: ${fmtNum(inv.project_count, lang)} · ${fmtNum(inv.total_hours, lang, 1)}${L.hoursUnit} · ${fmtMoney(inv.total_cost, cur, lang)}`)}</div>` : '')
    + (d.has_foreign_currency ? `<div class="foot">${esc(L.foreign)}</div>` : '');
}

function teamBody(d, L, lang) {
  const cur = d.home_currency; const k = d.kpis || {}; const u = d.util_buckets || {};
  return kpiBlock([
    { label: L.k.members, value: fmtNum(kv(k.members), lang) },
    { label: L.k.avg_utilization, value: fmtPct(kv(k.avg_utilization), lang) },
    { label: L.k.over_util_count, value: fmtNum(kv(k.over_util_count), lang) },
    { label: L.k.total_completed, value: fmtNum(kv(k.total_completed), lang) },
    { label: L.k.top_revenue, value: fmtMoney(kv(k.top_revenue), cur, lang) },
    { label: L.k.top_accuracy, value: fmtPct(kv(k.top_accuracy), lang) },
    { label: L.k.faq_accepted, value: fmtNum(kv(k.faq_accepted), lang) },
    { label: L.k.faq_time_saved, value: isNum(kv(k.faq_time_saved)) ? `${fmtNum(kv(k.faq_time_saved), lang)}${L.minutesUnit}` : '—' },
  ], L)
    + `<h2>${esc(L.chart.utilDist)}</h2>${barChart(['under60', 'normal', 'over90', 'over100'].map((b) => ({ label: L.util[b], value: u[b] || 0 })), (v) => fmtNum(v, lang))}`
    + `<h2>${esc(L.sections.members)}</h2>${table([
      { label: L.col.name, get: (r) => r.name },
      { label: L.col.util, num: true, get: (r) => fmtPct(r.utilization_pct, lang) },
      { label: L.col.completed, num: true, get: (r) => fmtNum(r.completed_tasks, lang) },
      { label: L.col.hours, num: true, get: (r) => fmtNum(r.actual_hours, lang, 1) },
      { label: L.col.accuracy, num: true, get: (r) => fmtPct(r.accuracy_pct, lang) },
      { label: L.col.leadtime, num: true, get: (r) => (isNum(r.avg_leadtime_days) ? fmtNum(r.avg_leadtime_days, lang, 1) : null) },
      { label: L.col.revenue_share, num: true, get: (r) => fmtMoney(r.revenue_share, cur, lang) },
      { label: L.col.rate, num: true, get: (r) => fmtMoney(r.effective_rate, cur, lang) },
    ], d.table, L, { cap: OTHER_ROW_CAP })}`
    + (d.has_foreign_currency ? `<div class="foot">${esc(L.foreign)}</div>` : '');
}

function financeBody(d, L, lang) {
  const cur = d.home_currency; const k = d.kpis || {};
  const notes = [foreignNote(k.revenue?.by_currency, lang, L), foreignNote(k.receivable?.by_currency, lang, L)].filter(Boolean);
  const ex = d.expenses_by_category || [];
  return kpiBlock([
    { label: L.k.revenue, value: fmtMoney(kv(k.revenue), cur, lang) },
    { label: L.k.total_cost, value: fmtMoney(kv(k.total_cost), cur, lang) },
    { label: L.k.profit, value: fmtMoney(kv(k.profit), cur, lang) },
    { label: L.k.margin_pct, value: fmtPct(kv(k.margin_pct), lang) },
    { label: L.k.receivable, value: fmtMoney(kv(k.receivable), cur, lang) },
    { label: L.k.overhead, value: fmtMoney(kv(k.overhead), cur, lang) },
  ], L)
    + `<h2>${esc(L.chart.costTrend)}</h2>${lineChart(d.cost_trend, ['revenue', 'cost', 'profit'], L)}`
    + (ex.length ? `<h2>${esc(L.chart.expenses)}</h2>${barChart(ex.slice(0, 12).map((r) => ({ label: r.category_label || r.category, value: r.amount })), (v) => fmtMoney(v, cur, lang))}` : '')
    + `<h2>${esc(L.sections.expenses)}</h2>${table([
      { label: L.col.category, get: (r) => r.category_label || r.category },
      { label: L.col.amount, num: true, get: (r) => fmtMoney(r.amount, cur, lang) },
    ], ex, L, { cap: OTHER_ROW_CAP })}`
    + notes.map((n) => `<div class="foot">${esc(n)}</div>`).join('');
}

function entryBody(d, L, lang) {
  const s = d.steps || {}; const b = d.breakdown || {};
  return kpiBlock(['visitors', 'requested', 'confirmed', 'registered'].map((x) => ({ label: L.k[x], value: fmtNum(s[x], lang) })), L)
    + `<h2>${esc(L.chart.entryFunnel)}</h2>${barChart(['visitors', 'requested', 'confirmed', 'registered'].map((x) => ({ label: L.k[x], value: s[x] || 0 })), (v) => fmtNum(v, lang))}`
    + `<h2>${esc(L.sections.breakdown)}</h2>${table([
      { label: L.col.status, get: (r) => r.label },
      { label: L.col.count, num: true, get: (r) => fmtNum(r.value, lang) },
    ], ['pending', 'declined', 'canceled'].map((x) => ({ label: L.entry[x], value: b[x] || 0 })), L)}`;
}

const CSS = `
  @page { size: A4; margin: 16mm 14mm 16mm 14mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Pretendard','Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic',sans-serif; color: #0F172A; font-size: 10.5px; line-height: 1.5; margin: 0; }
  .head { border-bottom: 2px solid #0F766E; padding-bottom: 10px; margin-bottom: 14px; }
  .ws { font-size: 11px; color: #0F766E; font-weight: 700; }
  h1 { font-size: 20px; margin: 2px 0 6px; letter-spacing: -0.3px; }
  .meta { display: flex; flex-wrap: wrap; gap: 4px 16px; color: #475569; font-size: 10px; }
  .meta b { color: #0F172A; font-weight: 600; }
  .scope { margin-top: 6px; color: #64748B; font-size: 9.5px; }
  h2 { font-size: 12.5px; margin: 18px 0 8px; color: #0F172A; break-after: avoid; }
  .break-before { break-before: auto; }
  .insights { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .insight { border: 1px solid #E2E8F0; border-left: 3px solid #0F766E; border-radius: 6px; padding: 8px 10px; break-inside: avoid; }
  .ins-title { font-weight: 700; font-size: 10.5px; }
  .ins-value { color: #334155; margin-top: 2px; }
  .ins-hint { color: #64748B; font-size: 9.5px; margin-top: 2px; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .kpi { border: 1px solid #E2E8F0; border-radius: 6px; padding: 8px 10px; background: #F8FAFC; break-inside: avoid; }
  .kpi-label { color: #64748B; font-size: 9.5px; }
  .kpi-value { font-size: 15px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
  .kpi-sub { color: #64748B; font-size: 9px; }
  table { width: 100%; border-collapse: collapse; font-size: 9.5px; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th { background: #F1F5F9; color: #334155; font-weight: 700; text-align: left; padding: 5px 6px; border-bottom: 1px solid #CBD5E1; }
  td { padding: 4px 6px; border-bottom: 1px solid #E2E8F0; vertical-align: top; word-break: break-word; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .neg { color: #B91C1C; font-weight: 700; }
  .foot { color: #64748B; font-size: 9px; margin-top: 6px; }
  .foot.warn { color: #92400E; }
  .empty { color: #94A3B8; padding: 14px; text-align: center; border: 1px dashed #E2E8F0; border-radius: 6px; }
  .legend { display: flex; gap: 12px; font-size: 9px; color: #475569; margin-top: 2px; }
  .lg i { display: inline-block; width: 10px; height: 3px; margin-right: 4px; vertical-align: middle; }
  .bars { display: flex; flex-direction: column; gap: 4px; }
  .bar-row { display: grid; grid-template-columns: 140px 1fr 110px; gap: 8px; align-items: center; break-inside: avoid; }
  .bar-label { color: #334155; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bar-track { background: #F1F5F9; height: 10px; border-radius: 3px; overflow: hidden; }
  .bar-fill { background: #14B8A6; height: 100%; }
  .bar-val { text-align: right; font-variant-numeric: tabular-nums; }
`;

/**
 * @param {object} o
 *   tab, data(localizeTab 거친 빌더 결과), lang('ko'|'en'), period{from,to}, segment,
 *   business{name,timezone}, author(표시명), filters(업무 탭), meta(업무 탭 조회 수), generatedAt(Date)
 */
function statsPdfHtml({ tab, data, lang, period, segment, business, author, filters, meta, generatedAt }) {
  const L = T[lang === 'en' ? 'en' : 'ko'];
  const d = data || {};
  const tabName = L.tabs[tab] || tab;
  const bodies = { overview: overviewBody, tasks: tasksBody, profit: profitBody, team: teamBody, finance: financeBody, entry: entryBody };
  const body = (bodies[tab] || (() => ''))(d, L, lang, meta);
  const metaRows = [
    [L.period, `${period.from} ~ ${period.to}`],
    tab === 'profit' ? [L.segment, L.seg[segment] || segment] : null,
    d.home_currency ? [L.currency, d.home_currency] : null,
    [L.generated, fmtStamp(generatedAt || new Date(), business?.timezone || 'Asia/Seoul')],
    author ? [L.author, author] : null,
  ].filter(Boolean);
  const f = filters ? [
    filters.assignee_id ? `${L.assignee} ${filters.assignee_id}` : null,
    filters.category ? `${L.category} ${filters.category}` : null,
    filters.source ? `${L.source} ${filters.source}` : null,
  ].filter(Boolean) : [];
  if (f.length) metaRows.push([L.filters, f.join(' · ')]);
  return `<!DOCTYPE html><html lang="${lang === 'en' ? 'en' : 'ko'}"><head><meta charset="utf-8"><title>${esc(L.reportTitle(tabName))}</title><style>${CSS}</style></head><body>
  <div class="head">
    <div class="ws">${esc(business?.name || '')}</div>
    <h1>${esc(L.reportTitle(tabName))}</h1>
    <div class="meta">${metaRows.map(([k, v]) => `<span>${esc(k)} <b>${esc(v)}</b></span>`).join('')}</div>
    ${author ? `<div class="scope">${esc(L.scopeNote(author))}</div>` : ''}
  </div>
  ${insightsBlock(d.insights, L)}
  ${body}
</body></html>`;
}

module.exports = { statsPdfHtml, _internal: { TASKS_ROW_CAP, OTHER_ROW_CAP, firstResponseSub, T } };
