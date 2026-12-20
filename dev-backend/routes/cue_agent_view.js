// Cue 에이전트 — 화면용 읽기·한꺼번에 하기 (4단계 · docs/cue-agent/STAGE4_DESIGN.md §7)
//
//   routes/cue_agent.js 가 같은 router·문(gate·actGate)·직렬화를 넘겨 붙인다(파일 크기 나눔 — 마운트·문 순서는 그 파일 그대로).
//   ★ 기존 업무 라우트·직렬화·방송은 건드리지 않는다(S9 폐기 · B2) — 업무별 Cue 줄은 이 파일의 /by-task 를 화면이 따로 읽는다.
//   ★ 업무 제목은 그 순간 맡긴 사람 권한으로 다시 읽는다(canAccessTask) — 제목을 일감에 복사해 두지 않는다.
//   ★ 응답은 화이트리스트 — 연결 열쇠·계정 이름·잡기 열쇠 없음.
'use strict';
const { Op } = require('sequelize');

module.exports = function attachView(router, kit) {
  const { gate, actGate, BUCKETS, serializeJob, emitSignal } = kit;
  const { Task } = require('../models');
  const CueAgentJob = require('../models/CueAgentJob');
  const CueAgentJobEvent = require('../models/CueAgentJobEvent');
  const { canAccessTask } = require('../middleware/access_scope');
  const { successResponse, errorResponse } = require('../utils/response');
  const jobState = require('../services/cueAgent/jobState');
  const events = require('../services/cueAgent/events');
  const { logAudit } = require('../services/auditService');

  // 업무 제목 — 볼 수 있는 것만(못 보면 task_visible:false · 제목 없음)
  async function taskTitles(req, taskIds) {
    const ids = [...new Set(taskIds.filter(Boolean).map(Number))];
    const out = new Map();
    if (!ids.length) return out;
    const rows = await Task.findAll({ where: { id: ids, business_id: req.businessId } });
    for (const t of rows) {
      if (await canAccessTask(req.user.id, t, req.scope)) out.set(Number(t.id), { title: t.title, status: t.status });
    }
    return out;
  }

  // 마지막 한 줄 — 진행·질문·못 함·결과(사람 글은 빼고 Cue 쪽 마지막)
  async function lastLines(jobIds) {
    const out = new Map();
    if (!jobIds.length) return out;
    const rows = await CueAgentJobEvent.findAll({
      where: { job_id: jobIds, actor: { [Op.in]: ['cue', 'system'] }, kind: { [Op.in]: ['progress', 'question', 'declined', 'system', 'approval_requested'] } },
      attributes: ['job_id', 'seq', 'kind', 'text', 'meta'], order: [['seq', 'DESC']], limit: Math.min(jobIds.length * 6, 600),
    });
    for (const r of rows) if (!out.has(Number(r.job_id))) out.set(Number(r.job_id), { kind: r.kind, text: r.text ? String(r.text).slice(0, 200) : null });
    return out;
  }

  // 결과를 업무 결과물 끝에 넣었는가 — 이벤트로 기억한다(4단계 B4 · 넣은 뒤 버튼 비활성)
  async function appendedSet(jobIds) {
    if (!jobIds.length) return new Set();
    const rows = await CueAgentJobEvent.findAll({ where: { job_id: jobIds, kind: 'system', actor: 'user' }, attributes: ['job_id', 'meta'] });
    return new Set(rows.filter((r) => r.meta && r.meta.reason === 'result_appended').map((r) => Number(r.job_id)));
  }

  const bucketOf = (st) => (BUCKETS.working.includes(st) ? 'working' : BUCKETS.needs_me.includes(st) ? 'needs_me' : 'closed');

  // ─── GET /:businessId/by-task — 내 일감, 업무마다 최신 1건(Q task 칩·줄 · 업무 상세 «Cue 일감») ───
  router.get('/:businessId/by-task', ...gate, async (req, res, next) => {
    try {
      const where = { business_id: req.businessId, run_as_user_id: req.user.id, task_id: { [Op.ne]: null } };
      if (req.query.task_id) where.task_id = Number(req.query.task_id) || 0;
      const rows = await CueAgentJob.findAll({ where, order: [['id', 'DESC']], limit: 500 });
      const latest = new Map();
      for (const j of rows) if (!latest.has(Number(j.task_id))) latest.set(Number(j.task_id), j);
      const jobs = [...latest.values()];
      const titles = await taskTitles(req, jobs.map((j) => j.task_id));
      const lines = await lastLines(jobs.map((j) => Number(j.id)));
      const appended = await appendedSet(jobs.map((j) => Number(j.id)));
      const items = jobs.map((j) => {
        const t = titles.get(Number(j.task_id));
        return {
          task_id: Number(j.task_id), job_id: Number(j.id), status: j.status, bucket: bucketOf(j.status),
          trigger_type: j.trigger_type, stop_reason: j.stop_reason || null,
          decline_reason: j.status === 'declined' ? j.decline_reason : null,
          alternatives: j.status === 'declined' && Array.isArray(j.decline_alternatives) ? j.decline_alternatives : [],
          last_line: lines.get(Number(j.id)) || null,
          task_visible: !!t, task_title: t ? t.title : null,
          result_summary: ['review', 'done'].includes(j.status) ? (j.result_summary || null) : null,
          appended: appended.has(Number(j.id)),
          updated_at: j.updated_at,
        };
      });
      return successResponse(res, { items });
    } catch (err) { next(err); }
  });

  // ─── GET /:businessId/jobs-view?bucket= — Cue 방 카드(일감 + 업무 제목 + 마지막 줄) ───
  router.get('/:businessId/jobs-view', ...gate, async (req, res, next) => {
    try {
      const where = { business_id: req.businessId, run_as_user_id: req.user.id };
      if (req.query.bucket) {
        const st = BUCKETS[req.query.bucket];
        if (!st) return errorResponse(res, 'bucket_unknown', 400);
        where.status = { [Op.in]: st };
      }
      const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
      const rows = await CueAgentJob.findAll({ where, order: [['updated_at', 'DESC'], ['id', 'DESC']], limit });
      const titles = await taskTitles(req, rows.map((j) => j.task_id));
      const lines = await lastLines(rows.map((j) => Number(j.id)));
      const appended = await appendedSet(rows.map((j) => Number(j.id)));
      const items = rows.map((j) => {
        const t = titles.get(Number(j.task_id));
        return { ...serializeJob(j), bucket: bucketOf(j.status), last_line: lines.get(Number(j.id)) || null, task_visible: !!t, task_title: t ? t.title : null, appended: appended.has(Number(j.id)) };
      });
      return successResponse(res, { items });
    } catch (err) { next(err); }
  });

  // ─── POST /:businessId/jobs/:jobId/append-result — [본문에 넣기]: 결과 글을 업무 결과물 끝에 덧붙인다(사람 행동 · B4) ───
  //   기존 업무 고치기 문(task_actions.updateFields mode append)을 사람 이름으로 부른다 — 권한·방송·감사가 그 문 그대로.
  //   결과 글은 AI 가 쓴 글이라 HTML 로 받지 않는다(늘 글자로 바꿔 넣는다). 한 번만(이벤트로 기억).
  router.post('/:businessId/jobs/:jobId/append-result', ...actGate, async (req, res, next) => {
    try {
      const job = await CueAgentJob.findOne({ where: { id: Number(req.params.jobId) || 0, business_id: req.businessId, run_as_user_id: req.user.id } });
      if (!job) return errorResponse(res, 'not_found', 404);
      if (!['review', 'done'].includes(job.status) || !job.task_id || !String(job.result_summary || '').trim()) return errorResponse(res, 'invalid_transition', 409);
      if ((await appendedSet([Number(job.id)])).size) return errorResponse(res, 'already_appended', 409);
      const task = await Task.findOne({ where: { id: job.task_id, business_id: req.businessId } });
      if (!task || !(await canAccessTask(req.user.id, task, req.scope))) return errorResponse(res, 'not_found', 404);
      const esc = String(job.result_summary).trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const html = esc.split(/\n{2,}/).map((para) => `<p>${para.replace(/\n/g, '<br/>')}</p>`).join('');
      const taskActions = require('../services/actions/task_actions');
      const r = await taskActions.updateFields(task, { kind: 'user', userId: req.user.id, platformRole: req.user.platform_role, req }, { body: html, mode: 'append' });
      if (!r.ok) return errorResponse(res, r.code || 'append_failed', r.http || 409);
      await events.append({ businessId: req.businessId, userId: req.user.id, jobId: job.id, kind: 'system', actor: 'user', meta: { reason: 'result_appended', task_id: Number(job.task_id) } });
      await logAudit(req, { action: 'agent.cue_job_append_result', targetType: 'cue_agent_job', targetId: job.id, newValue: { task_id: Number(job.task_id) } });
      emitSignal(req, job);
      return successResponse(res, { job_id: Number(job.id), task_id: Number(job.task_id), appended: true });
    } catch (err) { next(err); }
  });

  // ─── POST /:businessId/stop-all — 사이드바 [중지]: 하는 중(working)인 내 일감 전부 ───
  //   승인·결과 대기(needs_me)는 멈추지 않는다 — 확인창 숫자 = 사이드바 N(4단계 비차단 1)
  router.post('/:businessId/stop-all', ...actGate, async (req, res, next) => {
    try {
      const rows = await CueAgentJob.findAll({ where: { business_id: req.businessId, run_as_user_id: req.user.id, status: { [Op.in]: BUCKETS.working } } });
      let stopped = 0;
      for (const job of rows) {
        let next1;
        try { next1 = await jobState.transition(job, 'stopped', { byUserId: req.user.id, reason: 'user_stop_all' }); }
        catch (e) { if (e instanceof jobState.JobStateError) continue; throw e; }
        stopped += 1;
        await events.append({ businessId: job.business_id, userId: job.run_as_user_id, jobId: job.id, kind: 'stopped', actor: 'user', meta: { reason: 'user_stop_all' } });
        await logAudit(req, { action: 'agent.cue_job_stop', targetType: 'cue_agent_job', targetId: job.id, oldValue: { status: job.status }, newValue: { reason: 'user_stop_all' } });
        emitSignal(req, next1);
      }
      return successResponse(res, { stopped, seen: rows.length });
    } catch (err) { next(err); }
  });

  // ─── GET /:businessId/panel — 투명성 패널(설계 §1-4 · §3-3) ───
  router.get('/:businessId/panel', ...gate, async (req, res, next) => {
    try {
      const { AgentGrant } = require('../models');
      const CueAgentDevice = require('../models/CueAgentDevice');
      const CueAgentRule = require('../models/CueAgentRule');
      const CueAgentRoutine = require('../models/CueAgentRoutine');
      const CueAgentConsent = require('../models/CueAgentConsent');
      const mine = { business_id: req.businessId, user_id: req.user.id };
      const devices = await CueAgentDevice.findAll({ where: { ...mine, revoked_at: null }, order: [['last_seen_at', 'DESC']], limit: 20 });
      const grants = devices.length ? await AgentGrant.findAll({ where: { id: devices.map((d) => d.grant_id), user_id: req.user.id, revoked_at: null }, attributes: ['id', 'provider', 'scopes', 'activated_at'] }) : [];
      const gById = new Map(grants.map((g) => [Number(g.id), g]));
      const ABILITY = { 'mail:read': 'mail_read', 'mail_drafts:write': 'mail_draft', 'mail:send': 'mail_send_after_approval', 'chat:read': 'chat_read', 'chat:write': 'chat_write_after_approval', 'tasks:read': 'tasks_read', 'tasks:write': 'tasks_write_after_approval' };
      const connections = devices.filter((d) => gById.has(Number(d.grant_id))).map((d) => {
        const g = gById.get(Number(d.grant_id));
        const scopes = Array.isArray(g.scopes) ? g.scopes : String(g.scopes || '').split(/\s+/);
        return {
          device_id: Number(d.id), label: d.label ? String(d.label).slice(0, 60) : null, platform: d.platform || null,
          trigger_kind: d.trigger_kind || null, ai_mode: d.ai_mode || 'cloud', connection_type: d.connection_type || null,
          last_seen_at: d.last_seen_at, connected_at: g.activated_at,
          abilities: Object.entries(ABILITY).filter(([s]) => scopes.includes(s)).map(([, k]) => k),
        };
      });
      const routines = (await CueAgentRoutine.findAll({ where: mine, order: [['id', 'ASC']], limit: 50 }))
        .map((r) => ({ id: Number(r.id), kind: r.kind, times_per_day: r.times_per_day, enabled: !!r.enabled, last_run_at: r.last_run_at, next_run_at: r.next_run_at }));
      const rules = (await CueAgentRule.findAll({ where: mine, order: [['id', 'DESC']], limit: 100 }))
        .map((r) => ({ id: Number(r.id), rule_text: r.rule_text, source: r.source, enabled: !!r.enabled }));
      const consents = (await CueAgentConsent.findAll({ where: { business_id: req.businessId, user_id: req.user.id, revoked_at: null }, order: [['accepted_at', 'DESC']], limit: 20 }))
        .map((c) => ({ kind: c.consent_kind, accepted_at: c.accepted_at }));
      const counts = { working: 0, needs_me: 0, closed: 0 };
      const st = await CueAgentJob.findAll({ where: { business_id: req.businessId, run_as_user_id: req.user.id }, attributes: ['status'] });
      for (const r of st) counts[bucketOf(r.status)] += 1;
      return successResponse(res, { connections, routines, rules, consents, counts });
    } catch (err) { next(err); }
  });

  // ─── PATCH /:businessId/routines/:id — 반복 작업 켜기·끄기(본인 것만) ───
  router.patch('/:businessId/routines/:id', ...actGate, async (req, res, next) => {
    try {
      const CueAgentRoutine = require('../models/CueAgentRoutine');
      const row = await CueAgentRoutine.findOne({ where: { id: Number(req.params.id) || 0, business_id: req.businessId, user_id: req.user.id } });
      if (!row) return errorResponse(res, 'not_found', 404);
      if (typeof req.body?.enabled !== 'boolean') return errorResponse(res, 'enabled_required', 400);
      await row.update({ enabled: req.body.enabled });
      await logAudit(req, { action: 'agent.cue_routine_update', targetType: 'cue_agent_routine', targetId: row.id, newValue: { enabled: req.body.enabled } });
      return successResponse(res, { id: Number(row.id), enabled: !!row.enabled });
    } catch (err) { next(err); }
  });

  // ─── DELETE /:businessId/rules/:id — 배운 규칙 지우기(본인 것만) ───
  router.delete('/:businessId/rules/:id', ...actGate, async (req, res, next) => {
    try {
      const CueAgentRule = require('../models/CueAgentRule');
      const row = await CueAgentRule.findOne({ where: { id: Number(req.params.id) || 0, business_id: req.businessId, user_id: req.user.id } });
      if (!row) return errorResponse(res, 'not_found', 404);
      await row.destroy();
      await logAudit(req, { action: 'agent.cue_rule_delete', targetType: 'cue_agent_rule', targetId: row.id, oldValue: { length: String(row.rule_text || '').length } });
      return successResponse(res, { id: Number(row.id), deleted: true });
    } catch (err) { next(err); }
  });
};
