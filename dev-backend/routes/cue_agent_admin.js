// Cue 에이전트 — 회사 설정·쓸 사람·회사 키·사용량·감사 (6단계 · docs/cue-agent/STAGE6_DESIGN.md §5-1)
//
//   routes/cue_agent.js 가 같은 router·문(gate·actGate)을 넘겨 붙인다(꺼진 워크스페이스는 같은 404).
//   설정을 바꾸는 문 = 대표·관리자, 회사 키 넣기·지우기 = 대표만. 쓴 사람은 자기 줄만 본다.
//   ★ 회사 키는 어떤 응답·감사·로그에도 싣지 않는다 — 끝 4자리와 상태만.
'use strict';
const { Op } = require('sequelize');

module.exports = function attachAdmin(router, kit) {
  const { gate, actGate } = kit;
  const { sequelize } = require('../config/database');
  const { successResponse, errorResponse, parsePagination, paginatedResponse } = require('../utils/response');
  const { isWorkspaceAdminReq, isWorkspaceOwnerReq, canAccessTask } = require('../middleware/access_scope');
  const { perUserDaily } = require('../middleware/costGuard');
  const { logAudit } = require('../services/auditService');
  const { BusinessMember, User, Task } = require('../models');
  const Setting = require('../models/CueAgentSetting');
  const Member = require('../models/CueAgentMember');
  const CueAgentJob = require('../models/CueAgentJob');
  const CueAgentApproval = require('../models/CueAgentApproval');
  const CueAgentConsent = require('../models/CueAgentConsent');
  const cfg = require('../config/cueAgentRun');
  const access = require('../services/cueAgent/agentAccess');
  const meter = require('../services/cueAgent/agentMeter');
  const agentNotify = require('../services/cueAgent/agentNotify');

  const managersOnly = (req, res, next) => (isWorkspaceAdminReq(req) ? next() : errorResponse(res, 'owner_or_admin_only', 403));
  const ownerOnly = (req, res, next) => (isWorkspaceOwnerReq(req) ? next() : errorResponse(res, 'owner_only', 403));
  const bad = (code) => Object.assign(new Error(code), { code, status: 400 });
  const caught = (res, next) => (e) => (e.code && e.status ? errorResponse(res, e.code, e.status) : next(e));

  const WON_MAX = 100000000;
  // 원 단위 정수 또는 비움(null). undefined = 안 바꿈
  const won = (v, { nullable = true, min = 0 } = {}) => {
    if (v === undefined) return undefined;
    if (v === null || v === '') { if (nullable) return null; throw bad('amount_invalid'); }
    if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > WON_MAX) throw bad('amount_invalid');
    return v;
  };
  const oneOf = (v, list, code) => { if (v === undefined) return undefined; if (!list.includes(v)) throw bad(code); return v; };
  const defined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  const approx = (left) => (cfg.JOB_MEDIAN_WON ? Math.floor(left / cfg.JOB_MEDIAN_WON) : null);

  const settingsJson = (s) => ({
    setup_completed_at: s ? s.setup_completed_at : null, key_mode: s ? s.key_mode : 'platform', on_exhaust: s ? s.on_exhaust : 'stop',
    monthly_cap_won: s ? s.monthly_cap_won : null, member_daily_won_default: s ? s.member_daily_won_default : cfg.MEMBER_DAILY_WON, member_monthly_won_default: s ? s.member_monthly_won_default : null,
    key: { status: s ? s.api_key_status : 'none', last4: s ? s.api_key_last4 : null, checked_at: s ? s.api_key_checked_at : null },
    consent: s && s.consent_at ? { version: s.consent_version, at: s.consent_at } : null,
  });
  const poolJson = (p) => ({ limit_won: p.limit, used_won: Math.round(p.used), metered_won: Math.round(p.metered), cap_won: p.cap, left_won: Math.floor(p.left), approx_jobs: approx(p.left) });

  // 켤 수 있는 사람 = 지금 이 회사의 직원(대표·관리자·멤버, AI·고객·초대 중 제외)
  async function staffList(businessId) {
    const rows = await BusinessMember.findAll({
      where: { business_id: businessId, removed_at: null, user_id: { [Op.ne]: null }, role: { [Op.in]: ['owner', 'admin', 'member'] } }, attributes: ['user_id', 'name', 'role'], order: [['id', 'ASC']],
    });
    const users = await User.findAll({ where: { id: rows.map((r) => r.user_id), status: 'active' }, attributes: ['id', 'name', 'is_ai'] });
    const byId = new Map(users.filter((u) => !u.is_ai).map((u) => [Number(u.id), u]));
    return rows.filter((r) => byId.has(Number(r.user_id))).map((r) => ({ user_id: Number(r.user_id), name: r.name || byId.get(Number(r.user_id)).name, role: r.role }));
  }

  // ─── 멤버: 지금 나는 쓸 수 있나 ───
  router.get('/:businessId/agent/me', ...gate, async (req, res, next) => {
    try {
      const biz = req.businessId; const uid = req.user.id;
      let a = await access.canRun(biz, uid);
      if (a.ok && a.settings.key_mode === 'workspace') a = await access.canRun(biz, uid, { keySource: 'workspace' });   // 맡기기와 같은 답 — 회사 키가 없거나 거절됐으면 «못 씀»
      const consented = !!(await CueAgentConsent.findOne({ where: { business_id: biz, user_id: uid, consent_kind: 'server_run', text_version: cfg.CONSENT_VERSION, revoked_at: null } }));
      const out = { can_run: a.ok, reason: a.reason, state: a.member ? a.member.state : 'none', setup_done: !!(a.settings && a.settings.setup_completed_at), can_manage: isWorkspaceAdminReq(req), consented, consent_version: cfg.CONSENT_VERSION, server_run: require('../services/cueAgentFlag').serverRunOn(), today_left_won: null, pool_left_won: null, approx_jobs: null, key_mode: a.settings ? a.settings.key_mode : 'platform', key_source: null, limit_reason: null };
      if (a.ok) {
        // 새 일을 맡기면 받아 주나 — 맡기기 문(placement)과 같은 판정. 켜진 사람이어도 한도를 다 썼으면 까닭을 미리 보인다.
        out.key_source = await meter.pickKeySource(biz, a.settings);
        out.limit_reason = (await meter.check({ businessId: biz, userId: uid, keySource: out.key_source })).reason;
        const [use, p] = [await meter.memberUse(biz, uid), await meter.pool(biz, a.settings)];
        out.today_left_won = Math.max(0, Math.floor(meter.dailyOf(a.settings, a.member) - use.day));
        out.pool_left_won = a.settings.key_mode === 'workspace' ? null : Math.floor(p.left);
        out.approx_jobs = approx(Math.min(out.today_left_won, out.pool_left_won == null ? Infinity : out.pool_left_won));
      }
      return successResponse(res, out);
    } catch (err) { next(err); }
  });

  router.post('/:businessId/agent/consent', ...actGate, async (req, res, next) => {
    try {
      if (req.body?.version !== cfg.CONSENT_VERSION) return errorResponse(res, 'consent_version_mismatch', 400);
      const where = { business_id: req.businessId, user_id: req.user.id, consent_kind: 'server_run', text_version: cfg.CONSENT_VERSION };
      const [row, created] = await CueAgentConsent.findOrCreate({ where, defaults: { accepted_at: new Date() } });
      if (!created && row.revoked_at) await row.update({ revoked_at: null, accepted_at: new Date() });
      if (created) await logAudit(req, { action: 'agent.cue_consent', targetType: 'cue_agent_consent', targetId: row.id, newValue: { kind: 'server_run', version: cfg.CONSENT_VERSION } });
      return successResponse(res, { consented: true });
    } catch (err) { next(err); }
  });

  // ─── 못 쓰는 멤버: 사용 요청(하루 1번 알림) ───
  router.post('/:businessId/agent/access-request', ...actGate, ...perUserDaily('cue-agent-request', { perMin: 5, perDay: 20 }), async (req, res, next) => {
    try {
      const biz = req.businessId; const uid = req.user.id;
      const note = String(req.body?.note || '').trim().slice(0, 300) || null;
      const [row, created] = await Member.findOrCreate({ where: { business_id: biz, user_id: uid }, defaults: { state: 'requested', requested_at: new Date(), request_note: note } });
      if (row.state === 'enabled') return errorResponse(res, 'agent_already_enabled', 409);
      if (!created) await row.update({ state: 'requested', requested_at: new Date(), request_note: note });
      const r = await agentNotify.accessRequest(biz, uid, note);
      await logAudit(req, { action: 'agent.cue_access_request', targetType: 'cue_agent_member', targetId: row.id });
      return successResponse(res, { state: 'requested', already_today: !r.sent });
    } catch (err) { next(err); }
  });

  // ─── 쓰는 멤버: 한도에 닿아 «더 쓰게» 요청 ───
  router.post('/:businessId/agent/limit-request', ...actGate, ...perUserDaily('cue-agent-request', { perMin: 5, perDay: 20 }), async (req, res, next) => { // audit-exempt: 알림 한 건 — 한도를 바꾸지 않는다
    try {
      const biz = req.businessId; const uid = req.user.id;
      const a = await access.canRun(biz, uid);
      if (!a.ok) return errorResponse(res, a.reason, 409);
      const c = await meter.check({ businessId: biz, userId: uid, keySource: await meter.pickKeySource(biz, a.settings) });
      if (c.ok) return errorResponse(res, 'not_near_limit', 409);
      // 충전·한도 올리기로 풀리는 것만 요청한다 — 키 문제·우리 쪽 정지선은 사유만 알린다(D83: 우리 사정으로 막힌 화면에 구매를 권하지 않는다)
      const mine = c.reason.startsWith('agent_member_') || c.reason === 'agent_company_cap';
      if (!mine && c.reason !== 'agent_pool_exceeded') return errorResponse(res, c.reason, 409);
      const r = mine ? await agentNotify.limitRequest(biz, uid)
        : await require('../services/usageLimitNotice').request(biz, 'agent', await agentNotify.nameOf(biz, uid));
      return successResponse(res, { requested: true, kind: mine ? 'member' : 'pool', already_today: !r.sent });
    } catch (err) { next(err); }
  });

  // ─── 설정 읽기(대표·관리자) ───
  router.get('/:businessId/agent/settings', ...gate, managersOnly, async (req, res, next) => {
    try {
      const biz = req.businessId;
      const s = await access.settingsOf(biz);
      const rows = new Map((await Member.findAll({ where: { business_id: biz } })).map((m) => [Number(m.user_id), m]));
      const members = (await staffList(biz)).map((p) => {
        const m = rows.get(p.user_id);
        return { ...p, state: m ? m.state : 'none', daily_won: m ? m.daily_won : null, monthly_won: m ? m.monthly_won : null, requested_at: m && m.state === 'requested' ? m.requested_at : null, request_note: m && m.state === 'requested' ? m.request_note : null };
      });
      return successResponse(res, { ...settingsJson(s), members, pool: poolJson(await meter.pool(biz, s)), can_edit_key: isWorkspaceOwnerReq(req), consent_version: cfg.CONSENT_VERSION });
    } catch (err) { next(err); }
  });

  // 회사 키를 쓰겠다고 고를 수 있나 — 키가 살아 있어야(이번에 고른 값만 본다 — 키와 무관한 설정은 막지 않는다)
  function assertKeyChoice(s, next1) {
    if ((next1.key_mode === 'workspace' || next1.on_exhaust === 'workspace_key') && !(s && s.api_key_status === 'ok')) throw bad('agent_key_required');
  }
  const settingInput = (b) => defined({
    key_mode: oneOf(b.key_mode, ['platform', 'workspace'], 'key_mode_invalid'), on_exhaust: oneOf(b.on_exhaust, ['stop', 'workspace_key'], 'on_exhaust_invalid'),
    monthly_cap_won: won(b.monthly_cap_won), member_daily_won_default: won(b.member_daily_won_default, { nullable: false, min: 1 }), member_monthly_won_default: won(b.member_monthly_won_default),
  });

  // ─── 마법사 저장 — 쓸 사람 → 사용량 → 다 쓰면 → 동의. 이걸 끝내야 켜진다 ───
  router.put('/:businessId/agent/setup', ...actGate, managersOnly, async (req, res, next) => {
    try {
      const biz = req.businessId; const b = req.body || {};
      if (b.consent !== true || b.consent_version !== cfg.CONSENT_VERSION) throw bad('agent_consent_required');
      if (!Array.isArray(b.members) || !b.members.length || b.members.length > 500) throw bad('members_required');
      const staff = new Set((await staffList(biz)).map((p) => p.user_id));
      const picked = new Map();
      for (const m of b.members) {
        const uid = Number(m && m.user_id);
        if (!staff.has(uid)) throw bad('member_invalid');
        if (picked.has(uid)) throw bad('member_duplicate');
        picked.set(uid, { daily_won: won(m.daily_won) ?? null, monthly_won: won(m.monthly_won) ?? null });
      }
      const input = settingInput(b);
      const prev = await access.settingsOf(biz);
      assertKeyChoice(prev, input);
      const now = new Date();
      // 두 번 눌림·두 관리자 동시 저장 — 설정 줄을 먼저 만들고 그 줄을 잠가 한 줄로 세운다(없는 줄에 잠금이 겹치면 교착)
      await Setting.bulkCreate([{ business_id: biz }], { ignoreDuplicates: true });
      const dropped = await sequelize.transaction(async (t) => {
        await Setting.findByPk(biz, { transaction: t, lock: t.LOCK.UPDATE });
        await Setting.update({ ...input, setup_completed_at: (prev && prev.setup_completed_at) || now, setup_by_user_id: (prev && prev.setup_by_user_id) || req.user.id, consent_version: cfg.CONSENT_VERSION, consent_by_user_id: req.user.id, consent_at: now },
          { where: { business_id: biz }, transaction: t });
        const before = await Member.findAll({ where: { business_id: biz }, transaction: t, lock: t.LOCK.UPDATE });
        const out = before.filter((m) => m.state === 'enabled' && !picked.has(Number(m.user_id))).map((m) => Number(m.user_id));
        for (const uid of out) await access.disableMember(biz, uid, { byUserId: req.user.id, transaction: t });
        for (const [uid, lim] of picked) {
          const row = before.find((m) => Number(m.user_id) === uid);
          const val = { state: 'enabled', ...lim, decided_by_user_id: req.user.id, decided_at: now };
          if (row) await row.update(val, { transaction: t }); else await Member.create({ business_id: biz, user_id: uid, ...val }, { transaction: t });
        }
        return out;
      });
      let stopped = 0;
      for (const uid of dropped) stopped += await access.stopMemberWork(biz, uid, req.user.id);
      await logAudit(req, { action: 'agent.cue_setup', targetType: 'business', targetId: biz, newValue: { ...input, members: [...picked.keys()], removed: dropped, consent_version: cfg.CONSENT_VERSION } });
      return successResponse(res, { ...settingsJson(await access.settingsOf(biz)), stopped_jobs: stopped });
    } catch (err) { caught(res, next)(err); }
  });

  router.patch('/:businessId/agent/settings', ...actGate, managersOnly, async (req, res, next) => {
    try {
      const s = await access.settingsOf(req.businessId);
      if (!s || !s.setup_completed_at) return errorResponse(res, 'agent_setup_required', 409);
      const input = settingInput(req.body || {});
      if (!Object.keys(input).length) return errorResponse(res, 'nothing_to_change', 400);
      assertKeyChoice(s, input);
      const old = Object.fromEntries(Object.keys(input).map((k) => [k, s[k]]));
      await s.update(input);
      await logAudit(req, { action: 'agent.cue_settings_update', targetType: 'business', targetId: req.businessId, oldValue: old, newValue: input });
      return successResponse(res, settingsJson(s));
    } catch (err) { caught(res, next)(err); }
  });

  // ─── 회사 API 키 — 대표만 ───
  router.put('/:businessId/agent/key', ...actGate, ownerOnly, ...perUserDaily('cue-agent-key', { perMin: 5, perDay: 30 }), async (req, res, next) => {
    try {
      const biz = req.businessId;
      const key = typeof req.body?.api_key === 'string' ? req.body.api_key.trim() : '';
      if (req.body?.accept_terms !== true) return errorResponse(res, 'key_terms_required', 400);
      if (!/^sk-ant-[A-Za-z0-9_-]{16,400}$/.test(key)) return errorResponse(res, 'agent_key_format', 400);
      const st = await require('../services/cueAgent/agentClient').checkKey(key);
      if (st === 'invalid') return errorResponse(res, 'agent_key_invalid', 400);
      if (st !== 'ok') return errorResponse(res, 'agent_key_check_failed', 503);
      await Setting.findOrCreate({ where: { business_id: biz }, defaults: { business_id: biz } });
      const val = { api_key_enc: require('../services/encryption').encrypt(key), api_key_last4: key.slice(-4), api_key_status: 'ok', api_key_checked_at: new Date(), api_key_set_by_user_id: req.user.id };
      await Setting.update(val, { where: { business_id: biz } });
      await logAudit(req, { action: 'agent.cue_key_set', targetType: 'business', targetId: biz, newValue: { last4: val.api_key_last4 } });
      return successResponse(res, settingsJson(await access.settingsOf(biz)).key);
    } catch (err) { next(err); }
  });

  router.delete('/:businessId/agent/key', ...actGate, ownerOnly, async (req, res, next) => {
    try {
      const biz = req.businessId;
      const s = await access.settingsOf(biz);
      if (!s || !s.api_key_enc) return errorResponse(res, 'not_found', 404);
      const last4 = s.api_key_last4;
      // «회사 키만 쓰기» 는 그대로 둔다 — 말없이 PlanQ 사용량으로 넘어가지 않는다(관리자가 바꿀 때까지 새 일을 받지 않음)
      await s.update({ api_key_enc: null, api_key_last4: null, api_key_status: 'none', api_key_checked_at: null, api_key_set_by_user_id: null, on_exhaust: 'stop' });
      await logAudit(req, { action: 'agent.cue_key_delete', targetType: 'business', targetId: biz, oldValue: { last4 } });
      return successResponse(res, settingsJson(s));
    } catch (err) { next(err); }
  });

  // ─── 한 사람 켜기·끄기·한도 ───
  router.put('/:businessId/agent/members/:userId', ...actGate, managersOnly, async (req, res, next) => {
    try {
      const biz = req.businessId; const uid = Number(req.params.userId) || 0; const b = req.body || {};
      const s = await access.settingsOf(biz);
      if (!s || !s.setup_completed_at) return errorResponse(res, 'agent_setup_required', 409);
      const state = oneOf(b.state, ['enabled', 'disabled'], 'state_invalid');
      const lim = defined({ daily_won: won(b.daily_won), monthly_won: won(b.monthly_won) });
      const row = await access.memberRow(biz, uid);
      if (!(await staffList(biz)).some((p) => p.user_id === uid)) return errorResponse(res, 'not_found', 404);
      if (!row && state !== 'enabled') return errorResponse(res, 'not_found', 404);
      const old = row ? { state: row.state, daily_won: row.daily_won, monthly_won: row.monthly_won } : null;
      const val = { ...lim, ...(state ? { state, decided_by_user_id: req.user.id, decided_at: new Date() } : {}) };
      if (!Object.keys(val).length) return errorResponse(res, 'nothing_to_change', 400);
      if (row) await row.update(val); else await Member.create({ business_id: biz, user_id: uid, ...val });
      const stopped = state === 'disabled' ? await access.stopMemberWork(biz, uid, req.user.id) : 0;
      await logAudit(req, { action: 'agent.cue_member_update', targetType: 'cue_agent_member', targetId: uid, oldValue: old, newValue: { ...lim, ...(state ? { state } : {}), stopped_jobs: stopped } });
      const m = await access.memberRow(biz, uid);
      return successResponse(res, { user_id: uid, state: m.state, daily_won: m.daily_won, monthly_won: m.monthly_won, stopped_jobs: stopped });
    } catch (err) { caught(res, next)(err); }
  });

  // ─── 사용량 — 대표·관리자는 전체, 멤버는 자기 줄만 ───
  router.get('/:businessId/agent/usage', ...gate, async (req, res, next) => {
    try {
      const biz = req.businessId; const now = new Date();
      const month = req.query.month === undefined ? meter.ymOf(now) : String(req.query.month);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return errorResponse(res, 'month_invalid', 400);
      const manager = isWorkspaceAdminReq(req);
      const only = manager ? '' : ' AND user_id = ?'; const rep = manager ? [biz, month] : [biz, month, req.user.id];
      const q = async (sql) => (await sequelize.query(sql, { replacements: rep }))[0];
      const byUser = await q(`SELECT user_id, SUM(metered_won) won, COUNT(DISTINCT job_id) jobs, SUM(IF(key_source = 'platform', charged_won, 0)) charged FROM cue_agent_usage WHERE business_id = ? AND year_month_key = ?${only} AND key_source <> 'personal' GROUP BY user_id`);
      const byDay = await q(`SELECT DATE_FORMAT(usage_day, '%Y-%m-%d') day, SUM(metered_won) won FROM cue_agent_usage WHERE business_id = ? AND year_month_key = ?${only} AND key_source <> 'personal' GROUP BY day ORDER BY day`);
      const s = await access.settingsOf(biz);
      const rows = new Map((await Member.findAll({ where: { business_id: biz } })).map((m) => [Number(m.user_id), m]));
      const used = new Map(byUser.map((r) => [Number(r.user_id), r]));
      const staff = (await staffList(biz)).filter((p) => manager || p.user_id === Number(req.user.id));
      const members = staff.map((p) => {
        const u = used.get(p.user_id); const m = rows.get(p.user_id);
        return { user_id: p.user_id, name: p.name, state: m ? m.state : 'none', used_won: Math.round(Number(u ? u.won : 0)), charged_won: Math.round(Number(u ? u.charged : 0)), jobs: Number(u ? u.jobs : 0), daily_cap_won: s ? meter.dailyOf(s, m) : null, monthly_cap_won: s ? meter.monthlyOf(s, m) : null };
      });
      // 나간 사람이 쓴 몫 — 합계가 맞게 한 줄로(이름은 싣지 않는다)
      const here = new Set(staff.map((p) => p.user_id));
      const gone = manager ? byUser.filter((r) => !here.has(Number(r.user_id))).reduce((a, r) => a + Number(r.won), 0) : 0;
      return successResponse(res, {
        month, key_mode: s ? s.key_mode : 'platform', pool: month === meter.ymOf(now) && (manager || rows.get(Number(req.user.id))?.state === 'enabled') ? poolJson(await meter.pool(biz, s, now)) : null,
        members, former_members_won: Math.round(gone), days: byDay.map((r) => ({ day: r.day, used_won: Math.round(Number(r.won)) })),
      });
    } catch (err) { next(err); }
  });

  // ─── 감사 — 일감 1건 = 1줄. 결과 본문은 싣지 않고, 업무 제목은 볼 수 있는 업무만 ───
  router.get('/:businessId/agent/audit', ...gate, managersOnly, async (req, res, next) => {
    try {
      const biz = req.businessId;
      const { limit, page, offset } = parsePagination(req, { defaultLimit: 30, maxLimit: 100 });
      const where = { business_id: biz };
      if (req.query.user_id) where.run_as_user_id = Number(req.query.user_id) || 0;
      const { rows, count } = await CueAgentJob.findAndCountAll({ where, order: [['id', 'DESC']], limit, offset });
      const ids = rows.map((j) => j.id);
      const approvals = ids.length ? await CueAgentApproval.findAll({ where: { job_id: ids, business_id: biz }, attributes: ['job_id', 'tool', 'decision', 'decided_at', 'decided_by_user_id', 'executed_at', 'consumed_at'], order: [['id', 'ASC']] }) : [];
      const uids = [...new Set([...rows.map((j) => j.requested_by_user_id), ...approvals.map((a) => a.decided_by_user_id)].filter(Boolean))];
      // 사람은 워크스페이스 표시명으로(없을 때만 계정 이름)
      const names = new Map((await User.findAll({ where: { id: uids }, attributes: ['id', 'name'] })).map((u) => [Number(u.id), u.name]));
      for (const [id, n] of await require('../services/displayName').getMemberNameMap(biz, uids)) if (n.name) names.set(Number(id), n.name);
      const tasks = new Map((await Task.findAll({ where: { id: rows.map((j) => j.task_id).filter(Boolean), business_id: biz } })).map((t) => [Number(t.id), t]));
      // 읽은 자료 — 성공한 읽기만, 같은 자료는 한 번. 이름은 지금 «보는 사람» 의 권한으로 읽는다
      const readOf = new Map(rows.map((j) => {
        const seen = new Map(); let looked = false;
        // 시작할 때 이미 건네진 자료(맡긴 업무 · 그 일이 나온 메일) — 도구로 읽은 것이 아니라 run_log 에 없다. 채팅은 도구로 읽을 때만 남는다
        if (j.started_at || j.claimed_at) for (const r of Array.isArray(j.reference_refs) ? j.reference_refs : []) if (r && r.ref_id && ['task', 'mail_message'].includes(r.source)) seen.set(`${r.source}:${Number(r.ref_id)}`, { kind: r.source, id: Number(r.ref_id) });
        for (const l of Array.isArray(j.run_log) ? j.run_log : []) if (l && l.ok) { if (l.target && l.target.kind) seen.set(`${l.target.kind}:${l.target.id}`, l.target); else if (/^(search|list)_/.test(l.tool || '')) looked = true; }
        return [Number(j.id), { list: [...seen.values()].slice(0, 30), looked }];
      }));
      const titles = await require('../services/cueAgent/materialNames').namesFor({ businessId: biz, userId: req.user.id, platformRole: req.user.platform_role, items: [...readOf.values()].flatMap((r) => r.list) });
      const items = [];
      for (const j of rows) {
        const t = tasks.get(Number(j.task_id));
        const visible = !!t && await canAccessTask(req.user.id, t, req.scope);
        const read = readOf.get(Number(j.id));
        items.push({
          job_id: Number(j.id), at: j.createdAt, finished_at: j.finished_at, user: { id: j.requested_by_user_id, name: names.get(Number(j.requested_by_user_id)) || null },
          task: visible ? { id: Number(t.id), title: t.title } : null, instruction: j.instruction && (visible || !j.task_id) ? String(j.instruction).slice(0, 80) : null, template: j.instruction_template,
          materials: read.list.map((x) => ({ kind: x.kind, id: x.id, name: titles.get(`${x.kind}:${x.id}`) || null })), searched: read.looked, external_content: !!j.tainted,
          exec_place: j.exec_place, key_source: j.key_source, metered_won: Math.round(Number(j.metered_won)), status: j.status, stop_reason: j.stop_reason, fail_code: j.fail_code,
          approvals: approvals.filter((a) => Number(a.job_id) === Number(j.id)).map((a) => ({ tool: a.tool, decision: a.decision, by: names.get(Number(a.decided_by_user_id)) || null, at: a.decided_at, executed: !!(a.executed_at || a.consumed_at) })),
        });
      }
      return paginatedResponse(res, items, count, { limit, page, offset });
    } catch (err) { next(err); }
  });
};
