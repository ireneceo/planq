// 플랫폼 관리자 > 사용 통계 (2026-12-14, Irene «신규고객 흐름 수치화 · 몇 번 들어왔는지 · 멤버 초대 · 멤버별 메뉴 · AI 비율»)
//   설계 docs/ADMIN_USAGE_ANALYTICS_DESIGN.md (Fable DESIGN-FIX 차단 9 반영). 읽기 전용 · platform_admin 전용.
//   숫자는 services/usageAnalytics/report 한 곳 — 응답에 업무 제목·대화 본문·방 이름 없음(시각·개수·키만).
//
//   GET /workspaces?days=30[&scope=real|all|excluded]   워크스페이스 표
//   GET /workspaces/:id?days=30                     멤버별 접속·메뉴·해 본 것·AI
//   GET /funnel?from=YYYY-MM-DD&to=YYYY-MM-DD       가입 코호트 흐름(7·14·30일 도달률·걸린 날)
//   GET /ai?days=30                                 영역별 AI 비율 ‖ 비용
//   GET /trend?days=30[&scope=real|all|excluded]         날별 DAU·WAU·MAU·방문·기기·요일·활동 시간 히트맵(그래프)
//   GET /online                                     지금 접속중·자리 비움(메모리 · 2차)
//   GET /workspaces/:id/members/:uid?days=30        한 사람의 날별 처음·마지막·방문·활동 시간·시간 띠(2차)
//   GET /people?days=14[&scope=real|all|excluded][&business_id=][&today_only=1]  사람 × 날짜 접속·접속일·연속·지금 상태(3차)
//   GET /menus?days=7|30|90[&business_id=][&scope=real|all|excluded]  메뉴별 만든 것·손댄 대상 수·쓴 날·쓴 워크스페이스(4차 — 사람 이름·근태 시각 없음)
const express = require('express');
const router = express.Router();
const { authenticateToken, requireRole } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const report = require('../services/usageAnalytics/report');
const { trend } = require('../services/usageAnalytics/trend');
const activity = require('../services/usageAnalytics/activity');
const { peopleDays } = require('../services/usageAnalytics/people');
const { menuVolume } = require('../services/usageAnalytics/menuVolume');

router.use(authenticateToken, requireRole('platform_admin'));

// 보기 범위 — scope=real(기본·실고객만) | all(제외 포함) | excluded(제외한 곳만). 옛 include_excluded=1 은 all.
//   «제외» 판정(요금 면제 워크스페이스 · 플랫폼 관리자 사람의 접속)은 report.excludedMap·visitScope 한 곳 — 여기서는 고르기만 한다.
const scopeOf = (qy) => {
  const s = qy.scope === 'all' || qy.include_excluded === '1' ? 'all' : qy.scope === 'excluded' ? 'excluded' : 'real';
  return { includeExcluded: s === 'all', onlyExcluded: s === 'excluded' };
};
const daysOf = (v) => Math.min(400, Math.max(1, Number(v) || 30));
const YMD = /^\d{4}-\d{2}-\d{2}$/;

router.get('/workspaces', async (req, res, next) => {
  try {
    return successResponse(res, await report.workspaceTable({ days: daysOf(req.query.days), ...scopeOf(req.query) }));
  } catch (err) { next(err); }
});

router.get('/workspaces/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return errorResponse(res, 'invalid_id', 400);
    const data = await report.workspaceMembers(id, { days: daysOf(req.query.days) });
    if (!data) return errorResponse(res, 'not_found', 404);
    return successResponse(res, data);
  } catch (err) { next(err); }
});

router.get('/workspaces/:id/members/:uid', async (req, res, next) => {
  try {
    const id = Number(req.params.id); const uid = Number(req.params.uid);
    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(uid) || uid <= 0) return errorResponse(res, 'invalid_id', 400);
    const data = await activity.memberDays(id, uid, { days: Math.min(90, daysOf(req.query.days)) });
    if (!data) return errorResponse(res, 'not_found', 404);
    return successResponse(res, data);
  } catch (err) { next(err); }
});

router.get('/online', async (req, res, next) => {
  try {
    return successResponse(res, await activity.onlineNow({ excluded: await report.excludedMap(), admins: await report.adminUserIds() }));
  } catch (err) { next(err); }
});

router.get('/people', async (req, res, next) => {
  try {
    const biz = req.query.business_id ? Number(req.query.business_id) : null;
    if (biz !== null && (!Number.isInteger(biz) || biz <= 0)) return errorResponse(res, 'invalid_id', 400);
    return successResponse(res, await peopleDays({
      days: Math.min(90, daysOf(req.query.days)), ...scopeOf(req.query),
      businessId: biz, todayOnly: req.query.today_only === '1',
    }));
  } catch (err) { next(err); }
});

router.get('/menus', async (req, res, next) => {
  try {
    const biz = req.query.business_id ? Number(req.query.business_id) : null;
    if (biz !== null && (!Number.isInteger(biz) || biz <= 0)) return errorResponse(res, 'invalid_id', 400);
    // 창은 7·30·90 셋뿐(등급 기준이 30일) — 그 밖 값은 30 (Fable 완료 검증 N1)
    const mDays = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
    const data = await menuVolume({ days: mDays, businessId: biz, ...scopeOf(req.query) });
    if (!data) return errorResponse(res, 'not_found', 404);
    return successResponse(res, data);
  } catch (err) { next(err); }
});

router.get('/funnel', async (req, res, next) => {
  try {
    const now = new Date();
    const to = YMD.test(String(req.query.to || '')) ? String(req.query.to) : now.toISOString().slice(0, 10);
    const from = YMD.test(String(req.query.from || '')) ? String(req.query.from)
      : new Date(now.getTime() - 89 * 86400000).toISOString().slice(0, 10);
    // 없는 날(2026-02-30)은 Date 가 다음 달로 넘긴다 — 되돌려 같은지로 거른다
    const real = (d) => { const x = new Date(`${d}T00:00:00Z`); return !Number.isNaN(x.getTime()) && x.toISOString().slice(0, 10) === d; };
    if (!real(from) || !real(to) || from > to) return errorResponse(res, 'invalid_range', 400);
    return successResponse(res, await report.funnel({ from, to, now }));
  } catch (err) { next(err); }
});

router.get('/ai', async (req, res, next) => {
  try {
    return successResponse(res, await report.aiOverview({ days: daysOf(req.query.days) }));
  } catch (err) { next(err); }
});

// 메신저 알림 — 이 달 종류별·워크스페이스별 건수·크레딧·원가(docs/messenger-integration/STEP1_CREDITS_DESIGN.md §3-12)
router.get('/messenger', async (req, res, next) => {
  try {
    return successResponse(res, await require('../services/messenger/usage').adminMonth(req.query.month));
  } catch (err) { next(err); }
});

router.get('/trend', async (req, res, next) => {
  try {
    return successResponse(res, await trend({ days: Math.min(180, daysOf(req.query.days)), ...scopeOf(req.query) }));
  } catch (err) { next(err); }
});

module.exports = router;
