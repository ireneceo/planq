// 사이클 P8 — Cue 가 task assignee 로 지정되면 자동 실행 + 결과물 생성.
//
// ★ 에이전트 권한 모델 (P0) — Cue 는 "권한 없는 시스템 프로세스" 가 아니라 위임받은 팀원이다.
//   위임 주체(principal) = 업무 요청자(request_by_user_id || created_by).
//   Cue 의 유효 권한 = 그 사람의 권한(access_scope) 을 넘지 않는다. scope 를 못 구하면 실행 거부(fail-closed).
//   - 읽기: 대화방·KB 를 principal 의 권한으로만 조회 (여태 business_id 만 보고 긁어 IDOR)
//   - 쓰기: services/taskTransition.js 단일 착지점 경유 (사람과 같은 reviewer 가드·이력·알림·broadcast)
//   - 감사: audit_logs.acting_for_user_id 에 "누구 권한으로 행동했는가" 기록
//   - 재무: Cue 는 청구·결제 모델을 절대 쓰지 않는다 (Irene 확정 — scripts/guard-invariants.js 가 강제)
//
// 흐름:
//   1) Task 생성/업데이트 시 assignee_id === business.cue_user_id 검사
//   2) principal 해석 + scope 확보 (없으면 거부)
//   3) cue_kind 별 처리 (summarize / draft_reply / categorize / research)
//   4) 결과 task.body 저장 + 컨펌 라운드 시작 (status='reviewing') — taskTransition 경유
//   5) 실패 시 status 유지 + audit 로그

const { Op } = require('sequelize');
const { Task, Business, Conversation, User, AuditLog } = require('../models');
const { writeAudit } = require('./auditService');
const { getUserScope, canAccessConversation, canAccessTask, kbDocumentsListWhereByLevel } = require('../middleware/access_scope');
const { menuReader, kbMenuWhere } = require('./cueMenuGate');
const { submitForReview } = require('./taskTransition');
// 진행하지 못하고 끝날 때 맡긴 쪽에 알린다 — 호출부 다섯 곳이 아니라 여기 한 곳(2026-12-20 · docs/CUE_TASK_STALL_NOTICE_DESIGN.md)
const { reportStall } = require('./cueTaskNotice');

// LLM 호출 — 게이트웨이(services/llm.js) 경유. 반환값에 token usage 포함 (cue_usage recordUsage 용).
//   이 호출부는 실패를 삼키지 않는다 — Cue 가 업무를 "했다" 고 빈 결과를 남기면 안 된다 (옛 동작: throw).
const { callLLM, isEnabled } = require('./llm');

async function llm(system, user, maxTokens = 800, businessId = null) {
  if (!isEnabled()) throw new Error('OPENAI_API_KEY missing');
  const r = await callLLM({
    ctx: { businessId },
    purpose: 'cue_task',
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    maxTokens,
    fallback: '',
  });
  if (r.fallback) throw new Error('LLM 호출 실패 (게이트웨이 재시도 후에도)');
  return {
    content: (r.content || '').trim(),
    input_tokens: r.input_tokens || 0,
    output_tokens: r.output_tokens || 0,
  };
}

// HTML 으로 wrap (TipTap 호환)
//   ★ 2026-12-20 Cue 품질 검증 L5-03 — 옛: «# 자료 조사» 와 모델이 쓴 «**굵게**» 를 글자 그대로 <p> 에 넣어
//     업무 결과물에 «#»·«**» 기호가 찍혔다. 줄머리 #(제목)·**굵게**·«- »목록만 편집기 태그로 바꾸고 나머지 기호는 지운다.
function inlineMd(t) {
  return t.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_\n]+)__/g, '<strong>$1</strong>').replace(/`([^`\n]+)`/g, '$1').replace(/\*\*/g, '');
}
function htmlWrap(text) {
  const safe = String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return safe.split(/\n\n+/).map((block) => {
    const lines = block.split('\n').filter((l) => l.trim() !== '');
    if (!lines.length) return '';
    const h = lines.length === 1 && lines[0].match(/^\s{0,3}#{1,6}\s+(.*)$/);
    if (h) return `<h3>${inlineMd(h[1])}</h3>`;
    if (lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l))) {
      const ordered = /^\s*\d+[.)]/.test(lines[0]);
      const items = lines.map((l) => `<li><p>${inlineMd(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ''))}</p></li>`).join('');
      return ordered ? `<ol>${items}</ol>` : `<ul>${items}</ul>`;
    }
    return `<p>${lines.map((l) => inlineMd(l.replace(/^\s{0,3}#{1,6}\s+/, ''))).join('<br/>')}</p>`;
  }).join('');
}

// 업무 재료 — 제목 + 설명(사용자가 적는 칸) + 본문.
//   ★ 2026-12-20 Cue 품질 검증 L5-01 — 옛: 요약·분류는 body 만, 조사는 title 만 읽어서
//     «설명에 메일 흐름을 붙이고 요약해 줘» 가 no_content_to_summarize 로 조용히 건너뛰어졌다(업무는 시작 전에 멈춤).
function taskMaterial(task, max = 4000) {
  const strip = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').trim();
  const parts = [task.title || ''];
  const desc = strip(task.description);
  const body = strip(task.body);
  if (desc) parts.push(`업무 설명:\n${desc}`);
  if (body && body !== desc) parts.push(`업무 본문:\n${body}`);
  return parts.join('\n\n').slice(0, max);
}

// 감사 로그 — Cue 의 모든 기록은 위임자(acting_for)를 함께 남긴다.
function audit({ task, cueUserId, actingForUserId, action, value }) {
  return writeAudit({
    user_id: cueUserId,
    acting_for_user_id: actingForUserId || null,
    business_id: task.business_id,
    action,
    target_type: 'Task',
    target_id: task.id,
    new_value: value || null,
  }).catch(() => null);
}

// ─── 위임 주체(principal) 해석 ────────────────────────────
// Cue 는 업무를 맡긴 사람의 권한으로 행동한다. 트리거한 사람(댓글 작성자·수정요청 컨펌자)이
// 아니라 위임자 기준 — 트리거로 권한이 커지는 escalation 을 원천 차단.
async function resolvePrincipal(task) {
  const principalId = task.request_by_user_id || task.created_by;
  if (!principalId) return { ok: false, reason: 'no_principal' };

  const user = await User.findByPk(principalId, { attributes: ['id', 'is_ai', 'platform_role'] });
  if (!user) return { ok: false, reason: 'principal_not_found' };
  if (user.is_ai) return { ok: false, reason: 'principal_is_ai' };   // AI 가 AI 에게 위임 = 권한 세탁

  // platform_role 을 넘겨야 platform_admin 위임자가 scope 를 얻는다 (BM row 가 없어도 인정).
  // 안 넘기면 isMember=false 로 계산돼 fail-closed 에 걸린다 — [[feedback_verify_platform_admin_role]]
  const scope = await getUserScope(principalId, task.business_id, user.platform_role).catch(() => null);
  if (!scope) return { ok: false, reason: 'principal_scope_unavailable' };
  if (!scope.isMember && !scope.isOwner && !scope.isAdmin && !scope.isClient && !scope.isPlatformAdmin) {
    return { ok: false, reason: 'principal_not_in_workspace' };      // 퇴사·탈퇴한 위임자
  }
  // 위임자가 그 업무 자체를 볼 수 없으면 Cue 도 못 한다
  const canSee = await canAccessTask(principalId, task, scope).catch(() => false);
  if (!canSee) return { ok: false, reason: 'principal_cannot_access_task' };

  return { ok: true, principalId, scope };
}

// ─── kind 별 실행 ──────────────────────────────────────────

function feedbackBlock(opts) {
  if (!opts) return '';
  const lines = [];
  if (opts.revisionNote) lines.push(`사용자 수정 요청: ${opts.revisionNote}`);
  if (opts.commentNote) lines.push(`사용자 추가 코멘트: ${opts.commentNote}`);
  return lines.length ? `\n\n# 이번 요청에 반영해야 할 사용자 피드백\n${lines.join('\n')}\n` : '';
}

/** 요약할 재료 = 설명·본문(제목만으로는 요약할 것이 없다) — 맡기기 창(cueTaskHandoff)도 같은 판정으로 먼저 거절한다 */
function hasSummaryMaterial(task) {
  return taskMaterial(task, 4000).length - String(task.title || '').length >= 20;
}

async function execSummarize(task, ctx, opts = {}) {
  const seed = taskMaterial(task, 4000);
  if (!hasSummaryMaterial(task)) return { ok: false, reason: 'no_content_to_summarize' };
  const r = await llm(
    '너는 회의 요약 전문가. 핵심 결정·액션 아이템·리스크를 3개 bullet 으로 요약. 한국어.',
    `다음 내용을 요약하세요.\n\n${seed}${feedbackBlock(opts)}`,
    600, task.business_id,
  );
  return { ok: true, body: htmlWrap(`# 자동 요약\n\n${r.content}`), input_tokens: r.input_tokens, output_tokens: r.output_tokens };
}

async function execDraftReply(task, ctx, opts = {}) {
  // cue_context_ref.conversation_id → 최근 5 고객 메시지 → 답장 초안
  const ref = task.cue_context_ref || {};
  if (!ref.conversation_id) return { ok: false, reason: 'conversation_id_required' };
  const conv = await Conversation.findByPk(ref.conversation_id);
  if (!conv || conv.business_id !== task.business_id) return { ok: false, reason: 'conversation_not_in_workspace' };

  // ★ 권한 게이트 — 위임자가 못 보는 대화방이면 Cue 도 못 읽는다.
  //   여태 business_id 만 비교해서, 그 대화방에 참여하지 않은 사람이 Cue 에게 업무를 맡기면
  //   Cue 가 남의 대화 내용을 요약해 task.body 에 적어줬다 (IDOR).
  const allowed = await canAccessConversation(ctx.principalId, conv, ctx.scope).catch(() => false);
  if (!allowed) return { ok: false, reason: 'principal_cannot_access_conversation' };

  // 고객이 실제로 본 글만(삭제·내부 메모·승인 전 초안·안내줄 제외 · 비밀값은 꼬리표) — 답장 초안은 고객에게 나갈 글이다.
  //   Cue 문맥과 같은 함수 한 벌을 쓴다(2026-12-26 D102). 화자도 직원·고객·Cue 로 갈라 적는다.
  const messages = await require('./cue_context').getConversationHistory(conv.id, 5, task.business_id);
  if (messages.length === 0) return { ok: false, reason: 'no_messages' };
  const WHO = { cue: 'Cue', staff: '우리 직원', customer: '고객' };
  const { maskSecrets } = require('./secretMask');
  const conversation = maskSecrets(messages.map((m) => `${WHO[m.speaker_role] || '고객'}: ${m.content}`).join('\n')).text;

  const r = await llm(
    '너는 친절한 고객 응대 담당자. 정확하고 전문적이며 짧고 명확한 답장 초안. 한국어. 3~5문장.',
    `다음 대화에 대한 답장 초안을 작성하세요. 업무 지시: "${task.title}"\n\n${conversation}${feedbackBlock(opts)}`,
    500, task.business_id,
  );
  return { ok: true, body: htmlWrap(`# 답장 초안\n\n${r.content}`), input_tokens: r.input_tokens, output_tokens: r.output_tokens };
}

async function execCategorize(task, ctx, opts = {}) {
  const text = taskMaterial(task, 2000);
  const r = await llm(
    '너는 분류 전문가. JSON 만 출력. 형식: {"category":"...","tags":["...","..."]}',
    `다음 업무를 분류하고 태그를 추천하세요.\n\n${text}${feedbackBlock(opts)}`,
    200, task.business_id,
  );
  return { ok: true, body: htmlWrap(`# 자동 분류\n\n${r.content}`), input_tokens: r.input_tokens, output_tokens: r.output_tokens };
}

async function execResearch(task, ctx, opts = {}) {
  const { hybridSearch } = require('./kb_service');
  // ★ KB 도 위임자 권한으로 — docWhere 로 그 사람이 볼 수 있는 문서에만 검색을 건다.
  //   (여태 워크스페이스 전체를 긁어, 참여하지 않은 프로젝트의 KB 까지 답변 재료로 들어갔다)
  const results = await hybridSearch(task.business_id, task.title, {
    limit: 5,
    docWhere: { [Op.and]: [kbDocumentsListWhereByLevel(ctx.scope), ...kbMenuWhere(await menuReader(ctx.scope, task.business_id))] },
  }).catch(() => null);
  let context = '';
  if (results?.kb_chunks?.length) {
    // hybridSearch 가 주는 칸은 snippet·document_title 이다 — 옛 c.content 는 없는 칸이라 자료가 전부 «undefined» 로 들어갔다(2026-12-28 실측)
    context = results.kb_chunks.slice(0, 5).map((c) => `[${c.document_title}${c.section_title ? ` - ${c.section_title}` : ''}]\n${c.snippet}`).join('\n---\n');
  }
  const r = await llm(
    '너는 자료 조사 전문가. KB 자료를 인용하며 답변. 출처 없으면 솔직히 "자료 부족" 명시.',
    `요청: ${taskMaterial(task, 2000)}\n\n참조 자료:\n${context || '(없음)'}\n\n답변을 정리하세요.${feedbackBlock(opts)}`,
    600, task.business_id,
  );
  return { ok: true, body: htmlWrap(`# 자료 조사\n\n${r.content}`), input_tokens: r.input_tokens, output_tokens: r.output_tokens };
}

// #81 — Cue 담당자인데 cue_kind 가 비어 있으면 제목/내용/연결자료로 종류 추론.
//   대부분 사용자는 cue_kind 를 모르고 그냥 Cue 를 담당자로 지정 → 옛 코드는 아무것도 안 함.
//   이제 어떤 업무를 맡겨도 Cue 가 실제로 진행(기본 research = KB 검색 + 초안 작성).
function inferCueKind(task) {
  const ref = (task.cue_context_ref && typeof task.cue_context_ref === 'object') ? task.cue_context_ref : {};
  if (ref.meeting_id) return 'summarize';
  if (ref.conversation_id) return 'draft_reply';
  const text = `${task.title || ''} ${task.description || ''}`.toLowerCase();
  if (/(요약|정리해|회의록|summar|minutes)/.test(text)) return 'summarize';
  if (/(답장|회신|답변 초안|reply|respond|메시지 보내)/.test(text)) return 'draft_reply';
  if (/(분류|카테고리|태그|classif|categor)/.test(text)) return 'categorize';
  return 'research';   // 일반 업무 — KB 검색 + 결과물 초안
}

// ─── 메인 entrypoint ──────────────────────────────────────

// 업무 사건 기록(work_events)의 주체 = Cue(계정 + 맡긴 사람) — 바깥 요청·외부 AI 도구의 문맥을 덮는다(Fable 2-A 차단 B1:
//   자동 실행의 제출이 «사람 · screen» 으로 남았다). 맡긴 사람은 아래에서 권한 주체를 확인한 뒤 채운다.
function executeForTask(taskId, opts = {}) {
  const we = require('./workEvents');
  return we.withActor({ kind: 'cue', userId: null, onBehalfOfUserId: null }, () => executeForTaskInner(taskId, opts));
}
async function executeForTaskInner(taskId, opts = {}) {
  // opts.revisionNote  — revision_requested 시 사용자 피드백 (system prompt 에 포함)
  // opts.commentNote   — task 댓글에서 트리거된 경우 댓글 본문
  // opts.triggeredBy   — 이번 실행을 유발한 사람 (감사 기록용. 권한 주체가 아님 — 권한은 위임자 기준)
  // opts.silent        — 진행 못 함 알림을 내지 않는다(화면이 결과를 바로 보여 주는 [다시 실행] 문)
  const task = await Task.findByPk(taskId);
  if (!task) return { ok: false, reason: 'task_not_found' };

  // Cue user 검증 — 워크스페이스의 cue_user_id 와 assignee_id 일치
  const biz = await Business.findByPk(task.business_id, { attributes: ['id', 'cue_user_id'] });
  if (!biz?.cue_user_id || biz.cue_user_id !== task.assignee_id) {
    return { ok: false, reason: 'assignee_not_cue' };
  }
  // Cue 에이전트(내 PC) 일감이 이 업무에 살아 있으면 서버 Cue 는 돌지 않는다(docs/cue-agent §2-3 · env 없으면 조회 0)
  if (await require('./cueAgent/hooks').shouldSkipServerCue(task.id, task.business_id)) return { ok: false, reason: 'agent_job_active' };
  const cueUserId = biz.cue_user_id;
  const stall = (reason, principalId = null) => reportStall({
    task, reason, triggeredBy: opts.triggeredBy || null, principalId, cueUserId, silent: !!opts.silent,
  });

  // ★ 권한 주체 확보 — 실패 시 실행 자체를 거부 (fail-closed)
  const principal = await resolvePrincipal(task);
  if (!principal.ok) {
    await audit({
      task, cueUserId, actingForUserId: null,
      action: 'cue.task_denied', value: { reason: principal.reason },
    });
    await stall(principal.reason, null);
    return { ok: false, reason: principal.reason };
  }
  const ctx = { principalId: principal.principalId, scope: principal.scope };
  require('./workEvents').updateActor({ userId: cueUserId, onBehalfOfUserId: principal.principalId });

  // #81 — cue_kind 미지정이면 추론해서 진행
  if (!task.cue_kind) {
    const inferred = inferCueKind(task);
    await task.update({ cue_kind: inferred });
    task.cue_kind = inferred;
  }

  // 워크스페이스 월 Cue 한도 검사 — 초과 시 실행 skip (인박스 누적 방지)
  const cueOrch = require('./cue_orchestrator');
  try {
    const usage = await cueOrch.checkUsageLimit(biz.id, { automatic: true });
    if (usage.over) {
      await audit({
        task, cueUserId, actingForUserId: ctx.principalId,
        action: 'cue.task_skipped_limit',
        value: { reason: 'usage_limit_exceeded', total: usage.total, limit: usage.limit },
      });
      await stall('usage_limit_exceeded', ctx.principalId);
      return { ok: false, reason: 'usage_limit_exceeded', usage };
    }
  } catch { /* checkUsageLimit 실패 시 통과 (best-effort) */ }

  let result;
  try {
    switch (task.cue_kind) {
      case 'summarize':   result = await execSummarize(task, ctx, opts); break;
      case 'draft_reply': result = await execDraftReply(task, ctx, opts); break;
      case 'categorize':  result = await execCategorize(task, ctx, opts); break;
      case 'research':    result = await execResearch(task, ctx, opts); break;
      default:
        await audit({ task, cueUserId, actingForUserId: ctx.principalId, action: 'cue.task_skipped', value: { reason: 'unknown_kind' } });
        await stall('unknown_kind', ctx.principalId);
        return { ok: false, reason: 'unknown_kind' };
    }
  } catch (err) {
    console.error('[cue_task_executor]', task.id, err.message);
    await audit({
      task, cueUserId, actingForUserId: ctx.principalId,
      action: 'cue.task_failed', value: { error: err.message.slice(0, 500) },
    });
    await stall('execution_failed', ctx.principalId);
    return { ok: false, reason: 'execution_failed' };
  }

  if (!result.ok) {
    await audit({
      task, cueUserId, actingForUserId: ctx.principalId,
      action: 'cue.task_skipped', value: { reason: result.reason },
    });
    await stall(result.reason, ctx.principalId);
    return result;
  }

  // ★ 쓰기 — 사람과 같은 문으로. taskTransition 단일 착지점.
  //   여기서 reviewer 가드·상태 이력·Focus 정리·소켓 broadcast·컨펌자 알림이 전부 붙는다.
  //   컨펌자가 0명이면 위임자를 컨펌자로 등록한다(전이와 같은 트랜잭션):
  //     Cue 는 자기 결과물을 스스로 완료 처리하지 않는다(책임 주체가 AI 가 되는 것을 차단).
  //     그렇다고 컨펌자 없이 두면 결과물이 reviewing 에 갇혀 아무도 승인할 수 없다
  //     (approve 라우트가 TaskReviewer row 를 요구 → 옛 코드의 실제 사망 지점).
  //     업무를 맡긴 사람 = 결과를 받을 사람이므로 그가 자연스러운 컨펌자다.
  const isInternal = !!(ctx.scope.isMember || ctx.scope.isOwner || ctx.scope.isAdmin || ctx.scope.isPlatformAdmin);
  // ★ 2026-10-08 0-J — Cue 가 결과물을 덮기 **전의 본문을 한 벌 남긴다.** 옛: task.body 를 그대로 교체해
  //   «이전으로» 돌아갈 길이 없었다. 새 표를 만들지 않고 결과물 회차(TaskDeliverableVersion)에 백업 회차로 둔다 —
  //   «결과물 이력» 의 [이 버전 내용 불러오기](POST …/deliverable-versions/:vid/restore, 비파괴)가 그대로 되돌린다.
  //   빈 본문은 남기지 않는다(saveDeliverableVersion 의 empty_body 와 같은 기준).
  try {
    const plainBefore = String(task.body || '').replace(/<[^>]*>/g, '').trim();
    if (plainBefore) {
      const { TaskDeliverableVersion } = require('../models');
      const maxRound = await TaskDeliverableVersion.max('round', { where: { task_id: task.id } });
      await TaskDeliverableVersion.create({
        task_id: task.id,
        round: (Number(maxRound) || 0) + 1,
        body: task.body,
        attachment_ids: [],
        submitted_by: ctx.principalId || null,
        note: 'Cue 실행 직전 상태',
      });
    }
  } catch (e) {
    // 백업을 못 남기면 덮지 않는다 — 되돌릴 길 없는 덮어쓰기가 이 수정의 이유다.
    console.warn('[cue_task_executor] pre-run backup failed', e.message);
    await audit({ task, cueUserId, actingForUserId: ctx.principalId, action: 'cue.task_skipped', value: { reason: 'backup_failed' } });
    await stall('backup_failed', ctx.principalId);
    return { ok: false, reason: 'backup_failed' };
  }
  const transition = await submitForReview({
    task,
    actorUserId: cueUserId,
    actorRole: 'assignee',
    actingForUserId: ctx.principalId,
    note: opts.revisionNote ? 'Cue 재작업 (수정요청 반영)' : 'Cue 자동 실행 결과',
    bodyUpdates: { body: result.body, progress_percent: 100 },
    autoReviewer: { userId: ctx.principalId, isClient: !isInternal },
  });

  if (!transition.ok) {
    await audit({
      task, cueUserId, actingForUserId: ctx.principalId,
      action: 'cue.task_transition_blocked', value: { reason: transition.reason },
    });
    await stall(transition.reason, ctx.principalId);
    return { ok: false, reason: transition.reason };
  }

  // cue_usage 기록 — task_execute 카테고리
  try {
    // 모델명은 실제로 부른 것(게이트웨이 cue_task 해석값) — 옛 'gpt-4o-mini' 고정은 원가를 8~16배 낮게 기록했다(0-G).
    await cueOrch.recordUsage(biz.id, 'task_execute', require('./llm').modelFor('cue_task'), result.input_tokens || 0, result.output_tokens || 0);
  } catch (e) { console.warn('[cue_task_executor] recordUsage failed', e.message); }

  if (transition.autoReviewerAdded) {
    await audit({
      task, cueUserId, actingForUserId: ctx.principalId,
      action: 'cue.reviewer_auto_added',
      value: { reason: 'no_reviewers_for_cue_result', reviewer_user_id: ctx.principalId },
    });
  }

  await audit({
    task, cueUserId, actingForUserId: ctx.principalId,
    action: 'cue.task_executed',
    value: {
      kind: task.cue_kind,
      body_len: result.body.length,
      input_tokens: result.input_tokens,
      output_tokens: result.output_tokens,
      triggered_by: opts.triggeredBy || null,
      reviewers_notified: transition.reviewerIds,
    },
  });

  return { ok: true, task_id: task.id, status: 'reviewing', acting_for: ctx.principalId };
}

module.exports = { hasSummaryMaterial, executeForTask, execDraftReply };
