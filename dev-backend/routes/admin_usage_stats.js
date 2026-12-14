// 플랫폼 관리자 > 사용 통계 (2026-12-14, Irene «신규고객 흐름 수치화 · 몇 번 들어왔는지 · 멤버 초대 · 멤버별 메뉴 · AI 비율»)
//   설계 docs/ADMIN_USAGE_ANALYTICS_DESIGN.md (Fable DESIGN-FIX 차단 9 반영). 읽기 전용 · platform_admin 전용.
//   숫자는 services/usageAnalytics/report 한 곳 — 응답에 업무 제목·대화 본문·방 이름 없음(시각·개수·키만).
//
//   GET /workspaces?days=30[&include_excluded=1]   워크스페이스 표
//   GET /workspaces/:id?days=30                     멤버별 접속·메뉴·해 본 것·AI
//   GET /funnel?from=YYYY-MM-DD&to=YYYY-MM-DD       가입 코호트 흐름(7·14·30일 도달률·걸린 날)
//   GET /ai?days=30                                 영역별 AI 비율 ‖ 비용
const express = require('express');
const router = express.Router();
const { authenticateToken, requireRole } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const report = require('../services/usageAnalytics/report');

router.use(authenticateToken, requireRole('platform_admin'));

const daysOf = (v) => Math.min(400, Math.max(1, Number(v) || 30));
const YMD = /^\d{4}-\d{2}-\d{2}$/;

router.get('/workspaces', async (req, res, next) => {
  try {
    return successResponse(res, await report.workspaceTable({ days: daysOf(req.query.days), includeExcluded: req.query.include_excluded === '1' }));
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

module.exports = router;
