// Task 예측시간 이력 + AI 추천.
// POST /api/tasks/:taskId/estimate/ai — LLM 추천값 생성 + DB 저장
// GET /api/tasks/:taskId/estimations — 이력 (AI / user 둘 다)
const express = require('express');
const router = express.Router();
const { Task, TaskEstimation, Project, Business, BusinessMember } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserDaily } = require('../middleware/costGuard');
const { requestScope, staleResponse } = require('../middleware/workspaceContext');

// LLM 호출은 게이트웨이 단일 지점을 지난다 (services/llm.js) — 모델·타임아웃·재시도·입력상한이 거기 있다.
const { callLLM, isEnabled, modelFor } = require('../services/llm');
const AI_MODEL = modelFor('task_estimate');

// 비용폭탄 C2 — AI 추정은 외부 LLM 비용. per-user 10/분 + 100/일 (업무폼 버튼 1회/task, 인간 상한 여유).
const aiEstimateLimiter = perUserDaily('ai-est', { perMin: 10, perDay: 100, message: 'Cue 예측을 너무 자주 호출했습니다. 잠시 후 다시 시도하세요.' });

// business_id 소속(owner/member) 검증 — 클라이언트가 넘긴 business_id 신뢰 금지.
async function assertMembership(userId, businessId) {
  if (!businessId) return false;
  const [owner, member] = await Promise.all([
    Business.count({ where: { id: businessId, owner_id: userId } }),
    BusinessMember.count({ where: { business_id: businessId, user_id: userId, removed_at: null } }),
  ]);
  return owner > 0 || member > 0;
}

// 워크스페이스 패턴 few-shot — 같은 workspace 의 최근 사용자 확정 추정을 prompt 에 포함.
// 사이클 N+20 — 워크스페이스별 업무 패턴 정확도 향상 (옷가게 vs 개발사 vs 컨설팅 — 같은 단어라도 추정 다름).
//   ★ 사례에는 업무 **제목**이 실린다 — 추정을 부른 사람이 볼 수 있는 업무 것만(taskListWhere · 2026-12-26 D102).
//     남의 «나만 보기»·숨은 프로젝트 제목이 프롬프트에 들어가 «근거» 한 줄로 되돌아올 수 있었다. 부른 사람을 모르면 사례를 싣지 않는다.
async function loadWorkspacePatterns(businessId, userId, limit = 12) {
  if (!businessId || !userId) return [];
  try {
    const { Op } = require('sequelize');
    const vis = await require('../middleware/access_scope').taskListWhere(userId, businessId);
    if (!vis) return [];
    const rows = await TaskEstimation.findAll({
      where: { business_id: businessId, source: 'user', value: { [Op.gt]: 0 } },
      include: [{ model: Task, attributes: ['title'], where: vis, required: true }],
      order: [['created_at', 'DESC']],
      limit,
    });
    return rows.map(r => ({ title: r.Task?.title || '', hours: Number(r.value) })).filter(p => p.title);
  } catch (e) {
    console.warn('[ai-estimate] loadWorkspacePatterns failed:', e.message);
    return [];
  }
}

// AI 추천 — 제목 + 설명 기반. 0.25 단위 반올림. businessId 주면 워크스페이스 패턴 few-shot 사용.
async function callAiEstimate(title, description, businessId = null, userId = null) {
  if (!isEnabled()) return null;
  let sys = `너는 PlanQ Cue, 업무 시간 추정 전문가야.
업무 제목·설명을 보고 평균적으로 몇 시간이 걸릴지 추정한다.
- 0.25 단위로 반올림
- 0.25 ~ 40 시간 범위
- 단순한 의사결정/메시지 회신: 0.25 ~ 0.5h
- 일반 문서/슬라이드 한 건: 1 ~ 4h
- 분석/디자인/연구: 4 ~ 16h
- 큰 프로젝트성 산출물: 16 ~ 40h

응답은 JSON 한 줄: {"hours": <number>, "reason": "<짧은 한 줄 근거>"}
다른 텍스트 X.`;
  const patterns = await loadWorkspacePatterns(businessId, userId);
  if (patterns.length >= 3) {
    sys += `\n\n이 워크스페이스의 최근 사용자 확정 추정 사례 (참고):\n` +
      patterns.map(p => `- "${p.title.slice(0, 60)}" → ${p.hours}h`).join('\n') +
      `\n위 사례 패턴을 우선 고려해서 일관성 있게 추정.`;
  }
  // KNOWLEDGE_LOOP 축1 — 카테고리별 실측(actual) 소요시간 통계 (확정 추정과 별개의 실측 근거)
  try { sys += await require('../services/cueKnowledge').getWorkPatternPromptBlock(businessId); } catch { /* noop */ }
  const user = `제목: ${title}${description ? `\n설명: ${description.slice(0, 600)}` : ''}`;
  try {
    const { content, fallback, model, input_tokens, output_tokens } = await callLLM({
      ctx: { businessId },
      purpose: 'task_estimate',
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: user },
      ],
      json: true,
      fallback: '',
    });
    if (fallback) return null;   // 게이트웨이가 재시도까지 하고도 실패 — 추정 없이 진행 (옛 동작 동일)
    // 원장에 실비만 남긴다(count 0 = Cue 한도는 안 씀) — 여태 이 호출은 원장 밖이라 AI 활용·비용을 숫자로 못 봤다(2026-12-04).
    if (businessId) require('../services/cue_orchestrator').recordUsage(businessId, 'task_estimate', model, input_tokens || 0, output_tokens || 0, { count: 0 })
      .catch((e) => console.warn('[ai-estimate usage]', e.message));
    const parsed = JSON.parse(content || '{}');
    let hours = Number(parsed.hours);
    if (!Number.isFinite(hours)) return null;
    hours = Math.max(0.25, Math.min(40, Math.round(hours * 4) / 4));
    return { hours, reason: typeof parsed.reason === 'string' ? parsed.reason.slice(0, 100) : '' };
  } catch (e) {
    console.error('[ai-estimate]', e.message);
    return null;
  }
}

// POST /api/tasks/estimate-preview — 작성 중인 task (id 없음) 의 AI 추정.
//   바디: { title, description? } — 캐시 없음, 단순 LLM 호출.
//   업무 추가 폼에서 "AI 추천" 버튼용.
router.post('/estimate-preview', authenticateToken, ...aiEstimateLimiter, async (req, res, next) => {
  try {
    const { title, description, business_id } = req.body || {};
    if (!title || !String(title).trim()) {
      return errorResponse(res, 'title_required', 400);
    }
    // 비용폭탄 C2 — business_id 를 검증 없이 쓰면 남의 워크스페이스 업무 제목이 사례로 샌다. 2026-12-28(D124) 부터는
    //   **그 워크스페이스 직원이 아니면 거절**한다 — 여태는 회사만 비우고 AI 를 불러 고객도 쓸 수 있었다.
    //   화면은 business_id 를 안 싣는다 → 창이 밝힌 워크스페이스(X-Workspace-Id)로 채운다.
    const sc = requestScope(req, business_id);
    if (sc.stale) return staleResponse(res, sc);
    if (!sc.businessId) return errorResponse(res, 'no_workspace', 400);
    if (!(await assertMembership(req.user.id, Number(sc.businessId)))) return errorResponse(res, 'cue_staff_only', 403);
    const ai = await callAiEstimate(String(title).trim().slice(0, 300), String(description || ''), Number(sc.businessId), req.user.id);
    if (!ai) return errorResponse(res, 'ai_unavailable', 503);
    return successResponse(res, { value: ai.hours, reason: ai.reason, model: AI_MODEL });
  } catch (e) { next(e); }
});

// POST /api/tasks/:taskId/estimate/ai — 미리보기(저장 없음). 적용은 화면이 예측 시간을 저장할 때.
router.post('/:taskId/estimate/ai', authenticateToken, ...aiEstimateLimiter, async (req, res, next) => {
  try {
    const taskId = parseInt(req.params.taskId, 10);
    if (!taskId) return errorResponse(res, 'invalid_task', 400);
    const task = await Task.findByPk(taskId);
    if (!task) return errorResponse(res, 'not_found', 404);
    // 비용폭탄 C2 — 임의 task id 로 남의 업무 AI 추정 트리거(비용+제목/설명 유출) 차단. 소속 멤버만.
    if (!(await assertMembership(req.user.id, task.business_id))) return errorResponse(res, 'forbidden', 403);
    // 볼 수 있는 업무만 — 추정 사유(reason)가 설명을 다시 말한다(2026-10-12 Fable 3차: 남의 «나만 보기» 설명이 샜다)
    if (!(await require('../middleware/access_scope').canAccessTask(req.user.id, task))) return errorResponse(res, 'not_found', 404);

    // 캐시: 같은 task 의 ai 추천이 1시간 이내 있으면 재사용 (LLM 비용 절감)
    const recent = await TaskEstimation.findOne({
      where: { task_id: taskId, source: 'ai' },
      order: [['created_at', 'DESC']],
    });
    const oneHour = 60 * 60 * 1000;
    const recentAt = recent?.createdAt || recent?.created_at;
    if (recent && recentAt && Date.now() - new Date(recentAt).getTime() < oneHour) {
      return successResponse(res, { value: Number(recent.value), model: recent.model, cached: true });
    }

    const ai = await callAiEstimate(task.title || '', task.description || '', task.business_id, req.user.id);
    if (!ai) return errorResponse(res, 'ai_unavailable', 503);
    // ★ 저장하지 않는다(2026-12-24 · CUE_UNIFY_DESIGN 5-4) — 화면이 «Cue 예측 N시간 [적용]» 으로 먼저 보인다.
    //   여기서 이력(source 'ai')을 남기면 적용하지 않아도 사람이 적은 값에 «Cue 예측» 표지가 붙었다.
    return successResponse(res, { value: ai.hours, reason: ai.reason, model: AI_MODEL });
  } catch (e) { next(e); }
});

// 사용자 확정 이력 — tasks.estimated_hours PATCH 핸들러에서 호출 (외부 export).
// 사이클 N+20 — business_id 함께 저장 (워크스페이스별 패턴 학습).
async function recordUserEstimate(taskId, value, userId) {
  if (value == null || !Number.isFinite(Number(value))) return;
  try {
    const task = await Task.findByPk(taskId, { attributes: ['business_id'] });
    if (!task) return;
    await TaskEstimation.create({
      task_id: taskId,
      business_id: task.business_id,
      value: Number(value),
      source: 'user',
      created_by_user_id: userId,
    });
  } catch (e) {
    console.error('[recordUserEstimate]', e.message);
  }
}

module.exports = router;
module.exports.recordUserEstimate = recordUserEstimate;
module.exports.callAiEstimate = callAiEstimate;
module.exports.loadWorkspacePatterns = loadWorkspacePatterns;
module.exports.AI_MODEL = AI_MODEL;
