// 사이클 Q-G — Insights 통계 페이지 (`/insights`) API.
//
// 네임스페이스: /api/stats/* (기존 /api/insights/* Cue 인박스 카드와 분리)
// MVP: GET /:businessId/tasks (Tasks & Time 탭)
// Phase 2: people / overview / revenue / clients / projects
//
// 권한: authenticateToken + checkBusinessAccess (owner / member 모두 GET 가능. role 별 응답 필터링은 추후)
//
// 응답 표준: { success, data: { kpis, charts, insights, filters_applied, ... } }

const express = require('express');
const router = express.Router();
const { Op, fn, col, literal } = require('sequelize');
const {
  Task, TaskEstimation, BusinessMember, User, Project, sequelize,
} = require('../models');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const stats = require('../services/stats');
// 인사이트 카드 문구는 서버가 **수신자 언어로** 해석한다 (services/statsInsights.js 헤더 참조).
// stats.js 는 코드+원시값만 담고, 문자열이 되는 곳은 여기 한 곳이다.
const { localizeTab } = require('../services/statsInsights');
const { hideExpenseDetail } = require('../services/expenseLedger');
const { isMoneyOwner } = require('../utils/moneyOwner');
// 분류별 지출은 대표에게만(화면·PDF 같은 문) — 합계·이익은 종전대로
const financeTab = async (req, period) => {
  const full = await stats.buildFinanceTab(req.businessId, period, parseSegment(req.query));
  return isMoneyOwner(req) ? full : hideExpenseDetail(full);
};
const { getMemberNameMap } = require('../services/displayName');
const { requireMenu } = require('../middleware/menu_permission');
const { buildEntryFunnel } = require('../services/entryFunnel');

// 기간 파싱 — ?from=YYYY-MM-DD&to=YYYY-MM-DD or ?range=30d|90d|month|prev-month|quarter
function parsePeriod(q) {
  const today = new Date();
  const toIso = (d) => d.toISOString().slice(0, 10);

  if (q.from && q.to) {
    return { from: q.from, to: q.to, label: `${q.from}~${q.to}` };
  }

  const range = String(q.range || '30d');
  const t = new Date(today);
  switch (range) {
    case '7d':  t.setDate(t.getDate() - 7); return { from: toIso(t), to: toIso(today), label: 'Last 7 days' };
    case '30d': t.setDate(t.getDate() - 30); return { from: toIso(t), to: toIso(today), label: 'Last 30 days' };
    case '90d': t.setDate(t.getDate() - 90); return { from: toIso(t), to: toIso(today), label: 'Last 90 days' };
    case 'month': {
      const m = new Date(today.getFullYear(), today.getMonth(), 1);
      return { from: toIso(m), to: toIso(today), label: 'This month' };
    }
    case 'prev-month': {
      const m = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const e = new Date(today.getFullYear(), today.getMonth(), 0);
      return { from: toIso(m), to: toIso(e), label: 'Last month' };
    }
    case 'quarter': {
      const q0 = Math.floor(today.getMonth() / 3) * 3;
      const m = new Date(today.getFullYear(), q0, 1);
      return { from: toIso(m), to: toIso(today), label: 'This quarter' };
    }
    default: {
      t.setDate(t.getDate() - 30);
      return { from: toIso(t), to: toIso(today), label: 'Last 30 days' };
    }
  }
}

// 탭 응답 — 인사이트 문구를 요청자 언어로 해석해서 내려준다.
//   ★ successResponse 를 직접 부르지 말 것. 한 라우트라도 빼먹으면 그 탭만 한국어가 된다.
function sendTab(req, res, data) {
  return successResponse(res, localizeTab(data, req.user?.language));
}

// 같은 길이의 직전 기간 — 비교 모드 (compare=prev)
function prevPeriod(period) {
  const fromDt = new Date(period.from);
  const toDt = new Date(period.to);
  const days = Math.max(1, Math.round((toDt - fromDt) / 86400000));
  const prevTo = new Date(fromDt);
  prevTo.setDate(prevTo.getDate() - 1);
  const prevFrom = new Date(prevTo);
  prevFrom.setDate(prevFrom.getDate() - days);
  const toIso = (d) => d.toISOString().slice(0, 10);
  return { from: toIso(prevFrom), to: toIso(prevTo) };
}

// ============================================
// GET /api/stats/:businessId/tasks
//
// 응답:
//   kpis: {
//     completed: { value, prev, delta_pct },
//     created:   { ... },
//     leadtime_p50_days: { ... },
//     leadtime_p90_days: { ... },
//     bias_pct:  { ... },   // (Σactual - Σuser_estimate) / Σactual × 100
//     ai_accuracy_pct: { ... }, // 1 - MAPE
//   }
//   scatter: [{ task_id, title, assignee_id, assignee_name, user_estimate, actual, accuracy_pct }]
//   ai_trend: [{ month, ai_mape, user_mape, n }]
//   funnel: { not_started, in_progress, reviewing, completed, canceled }
//   sources: { manual, internal_request, qtalk_extract }
//   categories_pareto: [{ category, count, pct, cumulative_pct }]
//   table: [{ task_id, title, assignee, category, user_est, ai_est, actual, accuracy_pct, bias, leadtime_days, status }]
//   insights: [{ severity, title, value, action_label, action_link }]
//   filters_applied: { from, to, assignee_id?, category?, source? }
// ============================================
// 업무 탭 데이터 — 화면 API 와 PDF 가 **같은 함수**를 부른다(공개 범위 taskListWhere · 표시명 · AI 추정).
//   PDF 쪽에 조회를 다시 쓰면 남의 «나만 보기» 업무 제목이 파일로 샌다(Fable 2026-12-15).
//   반환에 _meta.fetched(가져온 행 수)·_meta.limit — PDF 각주용.
const TASKS_TAB_LIMIT = 2000;
async function loadTasksTab(req, period) {
    const businessId = req.businessId;
    const compare = req.query.compare === 'prev';
    const prev = compare ? prevPeriod(period) : null;

    // ★ 2026-09-10 — 생성 **또는 완료**가 기간 안이면 가져온다.
    //   여태 `created_at` 만 봐서 "기간 전에 만들어져 이 기간에 끝난 업무" 가 통계에 아예 안 들어왔다
    //   (완료 수 0, 리드타임 표본 0). 어느 KPI 가 어느 집합을 쓰는지는 buildTasksTab 이 가른다.
    const between = { [Op.between]: [period.from + ' 00:00:00', period.to + ' 23:59:59'] };
    // 볼 수 있는 업무만(공개 범위 — 읽기 판정 한 곳). 업무 탭은 제목을 싣는다 — 남의 «나만 보기» 가 통계표로 새지 않게(2026-10-12).
    const vis = (await require('../middleware/access_scope').taskListWhere(req.user.id, businessId)) || { id: -1 };
    const where = {
      business_id: businessId,
      [Op.or]: [{ created_at: between }, { completed_at: between }],
      [Op.and]: [vis],
    };
    if (req.query.assignee_id) where.assignee_id = Number(req.query.assignee_id);
    if (req.query.category) where.category = String(req.query.category);
    if (req.query.source) where.source = String(req.query.source);

    const tasks = await Task.findAll({
      where,
      include: [
        { model: User, as: 'assignee', attributes: ['id', 'name', 'name_localized'], required: false },
      ],
      order: [['created_at', 'DESC']],
      limit: TASKS_TAB_LIMIT, // 안전 가드
    });

    // 워크스페이스 표시명 우선 — BusinessMember.name → fallback User.name
    // N+39-7: stats 응답의 assignee_name 도 워크스페이스 단위로 통일
    {
      const ids = [...new Set(tasks.map((t) => t.assignee_id).filter(Boolean))];
      const nameMap = await getMemberNameMap(businessId, ids);
      if (nameMap.size) {
        for (const t of tasks) {
          if (!t.assignee) continue;
          const m = nameMap.get(t.assignee.id);
          if (!m) continue;
          if (m.name) t.assignee.set('name', m.name);
          if (m.name_localized) t.assignee.set('name_localized', m.name_localized);
        }
      }
    }

    // 같은 task 의 ai 추정 — 가장 최신
    const taskIds = tasks.map((t) => t.id);
    let aiByTask = {};
    if (taskIds.length) {
      const ests = await TaskEstimation.findAll({
        where: { task_id: { [Op.in]: taskIds }, source: 'ai' },
        order: [['created_at', 'DESC']],
      });
      for (const e of ests) {
        if (!aiByTask[e.task_id]) aiByTask[e.task_id] = Number(e.value);
      }
    }

    // 비교 기간 (compare=prev) — completed/created 카운트만
    let prevAgg = null;
    if (prev) {
      prevAgg = await stats.aggregateTaskCounts(businessId, prev);
    }

    const result = stats.buildTasksTab({ tasks, aiByTask, period, prevAgg });
    Object.defineProperty(result, '_meta', { value: { fetched: tasks.length, limit: TASKS_TAB_LIMIT }, enumerable: false });
    return result;
}

router.get('/:businessId/tasks', authenticateToken, checkBusinessAccess, requireMenu('insights', 'read'), async (req, res, next) => {
  try {
    const result = await loadTasksTab(req, parsePeriod(req.query));
    return sendTab(req, res, result);
  } catch (err) { next(err); }
});

// 세그먼트 파싱 — client(고객, 기본) | internal(내부 투자) | all(전체)
function parseSegment(q) {
  const s = String(q.segment || 'client');
  return ['client', 'internal', 'all'].includes(s) ? s : 'client';
}

// ============================================
// GET /api/stats/:businessId/overview
router.get('/:businessId/overview', authenticateToken, checkBusinessAccess, requireMenu('insights', 'read'), async (req, res, next) => {
  try {
    const period = parsePeriod(req.query);
    const data = await stats.buildOverviewTab(req.businessId, period, parseSegment(req.query));
    return sendTab(req, res, data);
  } catch (err) { next(err); }
});

// GET /api/stats/:businessId/profit
router.get('/:businessId/profit', authenticateToken, checkBusinessAccess, requireMenu('insights', 'read'), async (req, res, next) => {
  try {
    const period = parsePeriod(req.query);
    const data = await stats.buildProfitTab(req.businessId, period, parseSegment(req.query));
    return sendTab(req, res, data);
  } catch (err) { next(err); }
});

// GET /api/stats/:businessId/team
router.get('/:businessId/team', authenticateToken, checkBusinessAccess, requireMenu('insights', 'read'), async (req, res, next) => {
  try {
    const period = parsePeriod(req.query);
    const data = await stats.buildTeamTab(req.businessId, period, parseSegment(req.query));
    return sendTab(req, res, data);
  } catch (err) { next(err); }
});

// GET /api/stats/:businessId/finance
router.get('/:businessId/finance', authenticateToken, checkBusinessAccess, requireMenu('insights', 'read'), async (req, res, next) => {
  try {
    const period = parsePeriod(req.query);
    const data = await financeTab(req, period);
    return sendTab(req, res, data);
  } catch (err) { next(err); }
});

// GET /api/stats/:businessId/entry — 고객 창구 퍼널 (services/entryFunnel.js 머리말)
//   인사이트 메뉴 권한 — 2026-09-27 부터 통계 라우트 전부가 같은 권한을 본다(그 전엔 이 탭만 봤다).
router.get('/:businessId/entry', authenticateToken, checkBusinessAccess, requireMenu('insights', 'read'), async (req, res, next) => {
  try {
    const period = parsePeriod(req.query);
    const data = await buildEntryFunnel(req.businessId, period);
    return sendTab(req, res, data);
  } catch (err) { next(err); }
});

// GET /api/stats/:businessId/reports
router.get('/:businessId/reports', authenticateToken, checkBusinessAccess, requireMenu('insights', 'read'), async (req, res, next) => {
  try {
    const data = await stats.buildReportsTab(req.businessId);
    // 지금은 insights 가 없지만 **경계는 하나로 유지한다** — 나중에 카드가 붙었을 때
    // 이 탭만 한국어로 남는 것을 막는다.
    return sendTab(req, res, data);
  } catch (err) { next(err); }
});

// POST /api/stats/:businessId/reports — 즉시 생성 (kind=monthly|quarterly|yearly|adhoc, 옵션: from/to)
router.post('/:businessId/reports', authenticateToken, checkBusinessAccess, requireMenu('insights', 'read'), async (req, res, next) => {
  try {
    const reportGenerator = require('../services/report_generator');
    const kind = String(req.body.kind || 'monthly');
    if (!['monthly', 'quarterly', 'yearly', 'adhoc'].includes(kind)) {
      return errorResponse(res, 400, 'invalid_kind');
    }
    const customPeriod = (req.body.from && req.body.to)
      ? { from: String(req.body.from), to: String(req.body.to) }
      : null;
    const report = await reportGenerator.generateReport({
      businessId: req.businessId,
      kind,
      period: customPeriod,
      generatedBy: req.user?.userId || req.user?.id || null,
    });
    return successResponse(res, {
      id: report.id,
      kind: report.kind,
      title: report.title,
      period_from: report.period_start,
      period_to: report.period_end,
      created_at: report.created_at,
      status: report.status,
      pdf_url: report.status === 'ready' ? `/api/stats/${req.businessId}/reports/${report.id}/pdf` : null,
      share_url: report.share_token ? `/api/reports/share/${report.share_token}` : null,
    });
  } catch (err) { next(err); }
});

// GET /api/stats/:businessId/reports/:id/pdf — 인증 사용자 다운로드
router.get('/:businessId/reports/:id/pdf', authenticateToken, checkBusinessAccess, requireMenu('insights', 'read'), async (req, res, next) => {
  try {
    const { Report } = require('../models');
    const report = await Report.findOne({
      where: { id: Number(req.params.id), business_id: req.businessId },
    });
    if (!report) return errorResponse(res, 404, 'report_not_found');
    if (report.status !== 'ready' || !report.pdf_url) {
      return errorResponse(res, 409, `report_not_ready (${report.status})`);
    }
    const fs = require('fs');
    if (!fs.existsSync(report.pdf_url)) {
      return errorResponse(res, 410, 'pdf_file_missing');
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(report.title || `report-${report.id}`)}.pdf"`);
    return fs.createReadStream(report.pdf_url).pipe(res);
  } catch (err) { next(err); }
});

// ============================================
// GET /api/stats/:businessId/dashboard-kpis — 대시보드 «이번 달 회사 현황» (가벼운 판)
//   개요·재무 탭과 같은 함수(computeHeadline·computeReceivable) — 숫자가 갈라지지 않는다.
//   화면은 대표·관리자에게만 부른다(멤버 홈에 회사 매출을 올리지 않는다 — Fable 2026-12-15). 서버 권한은 통계와 같은 선.
router.get('/:businessId/dashboard-kpis', authenticateToken, checkBusinessAccess, requireMenu('insights', 'read'), async (req, res, next) => {
  try {
    const data = await stats.buildDashboardKpis(req.businessId, parsePeriod({ range: 'month' }), parsePeriod({ range: 'prev-month' }));
    return successResponse(res, data);
  } catch (err) { next(err); }
});

// ============================================
// GET /api/stats/:businessId/:tab/pdf — 통계 탭 «PDF 보고서» (그때그때 생성 · 저장 안 함)
//   tab ∈ overview|tasks|profit|team|finance|entry. 데이터는 화면 API 와 같은 빌더 → localizeTab → statsPdfTemplates.
//   Puppeteer 가 무거워 사용자당 1분 10회(costGuard). 설계: Fable 2026-12-15 (.claude/plans/qmxp40u4l.md).
const PDF_TABS = ['overview', 'tasks', 'profit', 'team', 'finance', 'entry'];
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const { perUserLimiter } = require('../middleware/costGuard');
const statsPdfLimit = perUserLimiter('stats-pdf', { windowMs: 60 * 1000, max: 10, message: 'too_many_pdf' });
// 기간 검사 — from/to 는 날짜 형식 · from ≤ to · 최대 400일. 그 값이 PDF 머리에 찍히므로 아무 문자열이나 통과시키지 않는다.
function pdfPeriod(q) {
  if (q.from || q.to) {
    if (!YMD_RE.test(String(q.from || '')) || !YMD_RE.test(String(q.to || ''))) return null;
    const a = new Date(q.from + 'T00:00:00Z'); const b = new Date(q.to + 'T00:00:00Z');
    if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || a > b) return null;
    // 없는 날짜(2026-02-31)는 Date 가 다음 달로 넘겨 버린다 — 되돌려 같은지로 거른다(Fable 비차단 1)
    if (a.toISOString().slice(0, 10) !== q.from || b.toISOString().slice(0, 10) !== q.to) return null;
    if ((b - a) / 86400000 > 400) return null;
    return parsePeriod({ from: q.from, to: q.to });
  }
  const r = String(q.range || '30d');
  if (!['7d', '30d', '90d', 'month', 'prev-month', 'quarter'].includes(r)) return null;
  return parsePeriod({ range: r });
}
router.get('/:businessId/:tab/pdf', authenticateToken, checkBusinessAccess, requireMenu('insights', 'read'), statsPdfLimit, async (req, res, next) => {
  try {
    const tab = String(req.params.tab);
    if (!PDF_TABS.includes(tab)) return errorResponse(res, 'invalid_tab', 400);
    const period = pdfPeriod(req.query);
    if (!period) return errorResponse(res, 'invalid_period', 400);
    const segment = parseSegment(req.query);
    const lang = (req.user?.language === 'en') ? 'en' : 'ko';
    const businessId = req.businessId;

    let data;
    if (tab === 'tasks') data = await loadTasksTab(req, period);
    else if (tab === 'overview') data = await stats.buildOverviewTab(businessId, period);
    else if (tab === 'profit') data = await stats.buildProfitTab(businessId, period, segment);
    else if (tab === 'team') data = await stats.buildTeamTab(businessId, period, segment);
    else if (tab === 'finance') data = await financeTab(req, period);
    else data = await buildEntryFunnel(businessId, period);
    const meta = data && data._meta;
    data = localizeTab(data, lang);

    const { Business, BusinessMember } = require('../models');
    const biz = await Business.findByPk(businessId, { attributes: ['name', 'brand_name', 'timezone'] });
    const nameMap = await getMemberNameMap(businessId, [req.user.id]);
    const authorName = nameMap.get(req.user.id)?.name || req.user.name || '';
    const { statsPdfHtml } = require('../services/statsPdfTemplates');
    const html = statsPdfHtml({
      tab, data, lang, period, segment,
      business: { name: biz?.brand_name || biz?.name || '', timezone: biz?.timezone || 'Asia/Seoul' },
      author: authorName,
      filters: tab === 'tasks' ? { assignee_id: req.query.assignee_id || null, category: req.query.category || null, source: req.query.source || null } : null,
      meta: meta || null,
      generatedAt: new Date(),
    });
    const { renderPdfFromHtml } = require('../services/pdfService');
    const pdf = await renderPdfFromHtml(html, {
      format: 'A4',
      margin: { top: '14mm', right: '12mm', bottom: '16mm', left: '12mm' },
      // 쪽 번호 — 머리 틀은 비워 두고 바닥에만(퍼펫티어는 둘 중 하나만 줄 수 없다)
      headerTemplate: '<div></div>',
      footerTemplate: '<div style="width:100%;font-size:8px;color:#94A3B8;text-align:center;"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    });

    const safeWs = String(biz?.brand_name || biz?.name || 'workspace').replace(/["\r\n\\/]/g, '').slice(0, 60);
    const base = `${safeWs}_${tab}_${period.from}_${period.to}.pdf`;
    const ascii = `planq_${tab}_${period.from}_${period.to}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(base)}`);
    return res.end(pdf);
  } catch (err) { next(err); }
});

module.exports = router;
