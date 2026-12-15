// 근태 통계 — 요약(사람·날짜·주·월별)·기록부 (2026-12-15 Irene «필터 제대로 넣고, 월별 일별, 전체 시간 등 … 일반적인 출퇴근 기록기에 있는 거 다»
//   · Fable 설계 DESIGN-READY · 정의 docs/ATTENDANCE_FIXED_SCHEDULE_DESIGN.md §12).
//   GET /api/attendance/report?business_id&from&to&group=user|day|week|month&department_id&team_id&user_ids=1,2&status=
//   GET /api/attendance/report/records?…&sort&page&limit   — 하루×사람 한 줄(읽기 전용 · 정정·승인은 관리 화면)
// 권한: 월 통계(/stats)와 같은 선 — 대표·관리자는 전원, 멤버는 **자기 것으로 강제**(user_ids·부서 무시), 고객·AI 는 requireMember 가 403.
// 숫자는 전부 services/attendanceReport.dayFacts 한 벌에서 — 이 파일에 식을 두지 않는다.
// attendance.js 가 이 라우터를 붙인다(server.js 마운트 없음).
const express = require('express');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../utils/response');
const { parsePagination } = require('../middleware/errorHandler');
const A = require('../services/attendanceTransition');
const { requireMember, isManager } = require('../services/attendanceAccess');
const R = require('../services/attendanceReport');

const router = express.Router();
const GROUPS = ['user', 'day', 'week', 'month'];
const SORTS = ['date_desc', 'date_asc', 'name', 'work_desc'];

/** 공통 — 권한·기간·대상 사람. 실패하면 응답을 쓰고 null. */
async function prepare(req, res) {
  const businessId = Number(req.query.business_id);
  const scope = await requireMember(req, res, businessId);
  if (!scope) return null;
  const from = String(req.query.from || ''); const to = String(req.query.to || '');
  if (!R.isRealDate(from) || !R.isRealDate(to)) {
    errorResponse(res, 'invalid_range', 400); return null;
  }
  if (from > to) { errorResponse(res, 'invalid_range', 400); return null; }
  if (R.daysBetween(from, to) > R.MAX_REPORT_DAYS) { errorResponse(res, 'range_too_long', 400); return null; }
  const status = req.query.status ? String(req.query.status) : null;
  if (status && !R.STATUSES.includes(status)) { errorResponse(res, 'invalid_status', 400); return null; }
  const manager = isManager(scope);
  let userIds = null;
  if (!manager) userIds = [req.user.id];
  else if (req.query.user_ids) {
    userIds = String(req.query.user_ids).split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);
    if (!userIds.length) userIds = null;
  }
  const tz = await A.workspaceTz(businessId);
  const { facts, people, judge, uids } = await R.dayFacts({ businessId, userIds, from, to, tz });
  // 부서·팀 — 이 워크스페이스 사람의 소속으로만 거른다(남의 부서 id 는 아무도 안 맞아 빈 결과). 멤버는 무시.
  let keep = new Set(uids);
  if (manager) {
    const dep = Number(req.query.department_id) || null; const team = Number(req.query.team_id) || null;
    if (dep) keep = new Set([...keep].filter((u) => people.get(u)?.department_id === dep));
    if (team) keep = new Set([...keep].filter((u) => people.get(u)?.team_id === team));
  }
  // «출퇴근 안 함» 사람은 기록이 없으면 뺀다(기록이 있으면 보인다)
  const withFacts = new Set(facts.map((f) => f.user_id));
  keep = new Set([...keep].filter((u) => people.get(u)?.tracked !== false || withFacts.has(u)));
  return { businessId, manager, from, to, status, tz, facts: facts.filter((f) => keep.has(f.user_id)), people, judge, keep };
}

/** 화면 고르기 재료 — 사람·부서(관리자만) · 고정 근무 판정 유무 · 사무실 확인 유무. */
async function metaOf(ctx, req) {
  // 사람 고르기 목록은 필터와 무관한 전체(한 명을 골라도 다른 사람을 더 고를 수 있게) — 나간·출퇴근 안 함 사람은 이 기간 기록이 있을 때만
  const withFacts = new Set(ctx.facts.map((f) => f.user_id));
  const all = ctx.manager ? [...(await R.loadPeople(ctx.businessId, null)).values()] : [...ctx.people.values()].filter((p) => p.user_id === req.user.id);
  for (const p of ctx.people.values()) if (withFacts.has(p.user_id) && !all.some((a) => a.user_id === p.user_id)) all.push(p);
  return {
    people: all.filter((p) => (!p.removed && p.tracked) || withFacts.has(p.user_id)),
    departments: ctx.manager ? await R.loadOrg(ctx.businessId) : [],
    flags: { fixed: [...ctx.judge.results.values()].some((p) => p), office: ctx.facts.some((f) => f.place) },
  };
}

router.get('/report', authenticateToken, async (req, res, next) => {
  try {
    const group = GROUPS.includes(String(req.query.group)) ? String(req.query.group) : null;
    if (!group) return errorResponse(res, 'invalid_group', 400);
    const ctx = await prepare(req, res);
    if (!ctx) return;
    let { facts } = ctx;
    // 상태 필터(요약) = 그 기간에 해당 건이 1번 이상 있는 사람 — 그 사람의 숫자는 전부
    if (ctx.status) {
      const hit = new Set(facts.filter((f) => R.factMatches(f, ctx.status)).map((f) => f.user_id));
      facts = facts.filter((f) => hit.has(f.user_id));
      ctx.keep = hit;
    }
    // 판정 결과도 남은 사람만(판정만 있는 사람 줄이 필터를 빠져나가지 않게)
    const results = new Map([...ctx.judge.results].filter(([k]) => ctx.keep.has(Number(k.split('|')[0]))));
    const users = [...new Set(facts.map((f) => f.user_id))];
    const weeks = await R.weekSums({ businessId: ctx.businessId, uids: group === 'user' ? [...ctx.keep] : users, from: ctx.from, to: ctx.to });
    const singleUser = ctx.keep.size === 1 ? [...ctx.keep][0] : null;
    const { rows, totals } = R.aggregate(facts, group, { people: ctx.people, judge: { ...ctx.judge, results }, from: ctx.from, to: ctx.to, weeks, singleUser });
    return successResponse(res, {
      from: ctx.from, to: ctx.to, group, scope: ctx.manager ? 'team' : 'me',
      rows, totals, ...(await metaOf(ctx, req)),
      pagination: { total: rows.length, limit: rows.length, page: 1, offset: 0, has_more: false },
    });
  } catch (err) { next(err); }
});

router.get('/report/records', authenticateToken, async (req, res, next) => {
  try {
    const sort = SORTS.includes(String(req.query.sort)) ? String(req.query.sort) : 'date_desc';
    const ctx = await prepare(req, res);
    if (!ctx) return;
    const { limit, page, offset } = parsePagination(req, { defaultLimit: 50, maxLimit: 200 });
    let facts = ctx.status ? ctx.facts.filter((f) => R.factMatches(f, ctx.status)) : ctx.facts;
    const nameOf = (u) => ctx.people.get(u)?.name || '';
    const cmp = {
      date_desc: (a, b) => (a.work_date === b.work_date ? nameOf(a.user_id).localeCompare(nameOf(b.user_id)) : a.work_date < b.work_date ? 1 : -1),
      date_asc: (a, b) => (a.work_date === b.work_date ? nameOf(a.user_id).localeCompare(nameOf(b.user_id)) : a.work_date < b.work_date ? -1 : 1),
      name: (a, b) => nameOf(a.user_id).localeCompare(nameOf(b.user_id)) || (a.work_date < b.work_date ? -1 : a.work_date > b.work_date ? 1 : 0),
      work_desc: (a, b) => b.work_sec - a.work_sec || (a.work_date < b.work_date ? 1 : -1),
    }[sort];
    facts = [...facts].sort(cmp);
    const results = new Map([...ctx.judge.results].filter(([k]) => ctx.keep.has(Number(k.split('|')[0]))));
    const { totals } = R.aggregate(facts, 'day', { people: ctx.people, judge: { ...ctx.judge, results }, from: ctx.from, to: ctx.to });
    const pageRows = facts.slice(offset, offset + limit).map((f) => ({
      ...f,
      name: nameOf(f.user_id),
      department_id: ctx.people.get(f.user_id)?.department_id || null,
      removed: !!ctx.people.get(f.user_id)?.removed,
    }));
    return res.json({
      success: true, data: pageRows, totals, scope: ctx.manager ? 'team' : 'me', ...(await metaOf(ctx, req)),
      pagination: { total: facts.length, limit, page, offset, has_more: offset + limit < facts.length },
    });
  } catch (err) { next(err); }
});

module.exports = router;
