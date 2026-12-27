// routes/work_check.js — 무료 «내 업무 점검» API (2026-12-11 · docs/diagnosis/WORK_CHECK_DESIGN.md §5·§13)
//
// 전부 로그인 + 워크스페이스 멤버(고객 차단) + Q mail 읽기 메뉴. 자기 것만 — 다른 사람 점검을 보는 문은 없다.
//   GET  /api/work-check/:businessId           상태(connect|reading|ready) + 최근 결과 + 실시간 숫자·목록 + 처방·자동화 후보
//   POST /api/work-check/:businessId/run       다시 계산(하루 1번 — 무거운 계산만 막는다, §13-3)
//   POST /api/work-check/:businessId/interest  관심 표시(허용 키만 — 연결 전에도 된다, §13-5)
const express = require('express');
const { Op } = require('sequelize');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { requireMenu } = require('../middleware/menu_permission');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { WorkCheckSnapshot } = require('../models');
const { accessibleAccountIds } = require('../services/mailIdentity');
const { syncStateOf, liveCounts, MIN_SAMPLE } = require('../services/workCheck');
const store = require('../services/workCheckStore');
const { pickPrescriptions, pickAutomations, INTEREST_KEYS } = require('../config/workCheckPrescriptions');

const guard = [authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read')];
// 옛 정의로 센 칸은 비워 보낸다 — 새 숫자와 나란히 두면 좋아졌다/나빠졌다로 읽힌다
const metricsView = (row) => {
  const m = store.metricsOf(row);
  return store.sameDef(row) ? m : { ...m, waits: undefined, replied_24h: undefined, within_24h_pct: null, older_unanswered: undefined };
};

const resultView = (row) => row && ({
  id: row.id, source: row.source, created_at: row.created_at,
  period_start: row.period_start, period_end: row.period_end,
  metrics: metricsView(row),
});

router.get('/:businessId', ...guard, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const userId = req.user.id;
    const accountIds = await accessibleAccountIds(businessId, userId);
    const sync = await syncStateOf(businessId, accountIds);
    await store.touchVisit(businessId, userId);

    let latest = await store.latestResult(businessId, userId);
    if (sync.accounts > 0 && sync.ready && !latest) {
      latest = (await store.ensureFirstResult(businessId, userId)).row;
    } else if (sync.accounts > 0 && sync.ready && !store.sameDef(latest)) {
      latest = await store.refreshOldDef(businessId, userId);
    } else if (sync.accounts > 0 && !sync.ready && !latest) {
      await store.markPending(businessId, userId);
    }

    const state = sync.accounts === 0 ? 'connect' : (latest ? 'ready' : 'reading');
    const live = state === 'ready'
      ? await liveCounts({ businessId, userId, accountIds, withLists: true })
      : null;
    const history = (await WorkCheckSnapshot.findAll({
      where: { business_id: businessId, user_id: userId, source: { [Op.in]: store.RESULT_SOURCES } },
      order: [['created_at', 'DESC'], ['id', 'DESC']], limit: 5,
    })).map(resultView);

    const latestView = resultView(latest);
    const merged = latestView ? {
      ...latestView.metrics,
      ...(live ? { reply_needed: live.reply_needed.count, reply_needed_over_3d: live.reply_needed.over_3d, older_unanswered: live.older_unanswered.count, unclear_unanswered: live.unclear_unanswered } : {}),
    } : {};
    const today = latest && (Date.now() - new Date(latest.created_at).getTime()) < 24 * 3600 * 1000 && latest.source === 'manual';

    return successResponse(res, {
      state,
      sync: { accounts: sync.accounts, inbox_done: sync.inbox_done, sent_done: sync.sent_done, errors: sync.errors },
      latest: latestView,
      live: live && {
        reply_needed: live.reply_needed,
        older_unanswered: live.older_unanswered,
        unclear_unanswered: live.unclear_unanswered,
      },
      metrics: merged,
      min_sample: MIN_SAMPLE,
      prescriptions: latestView ? pickPrescriptions(merged) : [],
      automations: latestView ? pickAutomations(merged) : [],
      interests: await store.interestsOf(businessId, userId),
      history,
      can_run: !today,
    });
  } catch (err) { next(err); }
});

// audit-exempt: 내 점검 숫자를 다시 세어 내 기록(work_check_snapshots)에 한 줄 남길 뿐 — 남의 자료·설정을 바꾸지 않는다
router.post('/:businessId/run', ...guard, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const userId = req.user.id;
    const accountIds = await accessibleAccountIds(businessId, userId);
    if (!accountIds.length) return errorResponse(res, 'work_check_no_mail', 400);
    const recent = await WorkCheckSnapshot.findOne({
      where: { business_id: businessId, user_id: userId, source: 'manual', created_at: { [Op.gte]: new Date(Date.now() - 24 * 3600 * 1000) } },
      attributes: ['id'],
    });
    if (recent) return errorResponse(res, 'work_check_once_a_day', 429);
    const row = await store.saveResult({ businessId, userId, source: 'manual' });
    return successResponse(res, resultView(row));
  } catch (err) { next(err); }
});

// audit-exempt: «관심 있어요» 표시를 내 기록에 남길 뿐(허용 키만) — 자료·설정 변경 없음
router.post('/:businessId/interest', ...guard, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const raw = req.body && req.body.key;
    const key = typeof raw === 'string' ? raw : '';   // 배열·숫자는 받지 않는다(String() 이 ['x'] 를 'x' 로 바꿔 통과시켰다)
    if (!INTEREST_KEYS.has(key)) return errorResponse(res, 'work_check_bad_interest', 400);
    const added = await store.addInterest(businessId, req.user.id, key);
    return successResponse(res, { key, added });
  } catch (err) { next(err); }
});

module.exports = router;
