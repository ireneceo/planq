// Cue 에게 맡긴 업무를 Cue 가 진행하지 못했을 때 — 맡긴 쪽에 알린다 (2026-12-20 · Fable 설계 `docs/CUE_TASK_STALL_NOTICE_DESIGN.md`)
//
// 왜: 옛 실행기(services/cue_task_executor.js)는 건너뛸 때 감사 기록만 남겨 «맡겼는데 아무 일도 안 일어남» 이었다
//   (Cue 품질 검증 D11). 알림은 호출부(생성·재배정·댓글·수정요청·복구 스윕)가 아니라 **실행기 한 곳**에서 이 함수로 낸다.
//
// 계약
//   - 사유는 고정 코드 → 묶음(GROUPS). 알림·패널 문구는 묶음 키로만 고른다 — err.message·LLM 글은 싣지 않는다.
//   - 받는 사람 = {이번 실행을 부른 사람, 맡긴 사람(위임자 — 거부 묶음이면 만든 사람)} 중 **내부 사람**(활성 멤버·AI 아님) 최대 2명,
//     0명이면 워크스페이스 대표. 한도 묶음은 대표를 늘 더한다. 고객은 받지 않는다(사유가 내부 사정).
//   - 종·푸시만(메일 없음 · 재알림 메일 없음) · 본문은 인앱에만(internal_only).
//   - 중복: 같은 업무 × 같은 묶음 24시간에 1통 · 한도 묶음은 워크스페이스당 24시간 1통. 근거 = 감사 `cue.stall_notified`.
//   - 실패는 삼킨다 — 알림 때문에 실행기 반환값이 바뀌지 않는다. 업무 상태는 바꾸지 않는다.

const { Op } = require('sequelize');

// 사유 코드 → 묶음. 목록에 없는 사유는 temporary(F) 로 본다 — 조용히 빠지지 않게.
const GROUPS = {
  // A 해당 없음 — 알리지 않는다(Cue 담당이 아니거나, 내 PC Cue 가 맡았거나, 업무가 없다)
  task_not_found: 'none',
  assignee_not_cue: 'none',
  agent_job_active: 'none',
  // B 권한 주체
  no_principal: 'principal',
  principal_not_found: 'principal',
  principal_is_ai: 'principal',
  principal_scope_unavailable: 'principal',
  principal_not_in_workspace: 'principal',
  principal_cannot_access_task: 'principal',
  // C 한도
  usage_limit_exceeded: 'limit',
  // D 재료 없음
  no_content_to_summarize: 'no_content',
  conversation_id_required: 'no_conversation',
  no_messages: 'no_conversation',
  // E 대화 권한
  conversation_not_in_workspace: 'conversation_access',
  principal_cannot_access_conversation: 'conversation_access',
  // F 일시 실패
  execution_failed: 'temporary',
  backup_failed: 'temporary',
  unknown_kind: 'temporary',
  // G 닫힌 업무 — 패널만
  task_closed: 'closed',
};
const SILENT_GROUPS = new Set(['none', 'closed']);

function groupOf(reason) {
  return GROUPS[reason] || 'temporary';
}
// 화면에 내보내도 되는 사유 코드(화이트리스트) — 목록 밖은 null(묶음만 보인다)
function safeReasonCode(reason) {
  return Object.prototype.hasOwnProperty.call(GROUPS, reason) ? reason : null;
}

// 알림 본문 — 받는 사람 언어로(notify 가 body(lang) 를 부른다)
const BODY = {
  principal: {
    ko: '요청한 사람이 워크스페이스에 없거나 이 업무를 볼 수 없어 Cue 가 진행하지 못했어요. 요청자나 담당자를 바꿔 주세요.',
    en: "Cue couldn't work on this task — the requester is no longer in the workspace or can't view it. Change the requester or assignee.",
  },
  limit: {
    ko: '이번 달 Cue 사용 한도에 도달해 맡긴 업무를 진행하지 못했어요.',
    en: "Cue reached this month's usage limit and couldn't run the task.",
  },
  no_content: {
    ko: '요약할 내용이 없어요. 업무 설명이나 본문을 채우고 [다시 실행]을 눌러 주세요.',
    en: 'There is nothing to summarize. Fill in the description or body, then press Rerun.',
  },
  no_conversation: {
    ko: '참고할 대화가 없어 답장 초안을 만들지 못했어요.',
    en: "There is no conversation to reply to, so Cue couldn't draft a reply.",
  },
  conversation_access: {
    ko: '요청한 사람이 볼 수 없는 대화라 진행하지 못했어요.',
    en: "Cue couldn't continue — the requester can't view that conversation.",
  },
  temporary: {
    ko: '일시적인 문제로 진행하지 못했어요. 업무에서 [다시 실행]을 눌러 주세요.',
    en: 'Cue hit a temporary problem. Open the task and press Rerun.',
  },
};
const CTA = { ko: '업무 보기', en: 'View task' };

const WINDOW_MS = 24 * 60 * 60 * 1000;
// 같은 프로세스 안에서 동시에 같은 열쇠로 두 번 보내지 않게(감사 행이 쓰이기 전 경합)
const inFlight = new Set();

async function isInternalRecipient(userId, businessId) {
  if (!userId) return false;
  const { BusinessMember, User, Business } = require('../models');
  const u = await User.findByPk(userId, { attributes: ['id', 'is_ai', 'is_guest'] });
  if (!u || u.is_ai || u.is_guest) return false;
  const m = await BusinessMember.findOne({
    where: { business_id: businessId, user_id: userId, removed_at: null, role: { [Op.in]: ['owner', 'admin', 'member'] } },
    attributes: ['id'],
  });
  if (m) return true;
  // 멤버 행이 없는 옛 워크스페이스의 대표(notifyRecipient 와 같은 예외)
  const own = await Business.findOne({ where: { id: businessId, owner_id: userId }, attributes: ['id'] });
  return !!own;
}

async function pickRecipients({ task, group, triggeredBy, principalId }) {
  const { Business } = require('../models');
  const cand = [triggeredBy, group === 'principal' ? task.created_by : (principalId || task.request_by_user_id || task.created_by)];
  const out = [];
  for (const id of cand) {
    const n = Number(id);
    if (!n || out.includes(n)) continue;
    if (await isInternalRecipient(n, task.business_id)) out.push(n);
    if (out.length >= 2) break;
  }
  const biz = await Business.findByPk(task.business_id, { attributes: ['owner_id'] });
  const ownerId = Number(biz?.owner_id) || null;
  if (ownerId && !out.includes(ownerId) && (out.length === 0 || group === 'limit')) {
    if (await isInternalRecipient(ownerId, task.business_id)) out.push(ownerId);
  }
  return out;
}

async function alreadyNotified({ task, group }) {
  const { AuditLog } = require('../models');
  const { sequelize } = require('../config/database');
  const since = new Date(Date.now() - WINDOW_MS);
  // 묶음은 SQL 에서 거른다 — 최신 N행만 보고 JS 로 거르면 다른 묶음 행에 밀려 한 번 더 나간다(Fable gate 비차단 2)
  const where = {
    action: 'cue.stall_notified',
    created_at: { [Op.gte]: since },
    [Op.and]: [sequelize.where(sequelize.literal("JSON_UNQUOTE(JSON_EXTRACT(`new_value`, '$.group'))"), group)],
  };
  if (group === 'limit') where.business_id = task.business_id;
  else Object.assign(where, { target_type: 'Task', target_id: task.id });
  const n = await AuditLog.count({ where });
  return n > 0;
}

/**
 * 실행기가 진행하지 못하고 끝날 때 부른다. 절대 throw 하지 않는다.
 * @returns {Promise<{notified:boolean, group:string, recipients?:number[], skipped?:string}>}
 */
async function reportStall({ task, reason, triggeredBy = null, principalId = null, cueUserId = null, silent = false }) {
  const group = groupOf(reason);
  if (!task || SILENT_GROUPS.has(group)) return { notified: false, group, skipped: 'silent_group' };
  if (silent) return { notified: false, group, skipped: 'silent_call' };
  const key = group === 'limit' ? `b${task.business_id}:limit` : `t${task.id}:${group}`;
  if (inFlight.has(key)) return { notified: false, group, skipped: 'in_flight' };
  inFlight.add(key);
  try {
    if (await alreadyNotified({ task, group })) return { notified: false, group, skipped: 'dedupe_24h' };
    const recipients = await pickRecipients({ task, group, triggeredBy, principalId });
    // 감사를 먼저 남긴다 — 보내는 도중 다른 실행이 같은 열쇠로 오면 이 행을 본다
    const { writeAudit } = require('./auditService');
    const logged = await writeAudit({
      user_id: cueUserId,
      acting_for_user_id: principalId || null,
      business_id: task.business_id,
      action: 'cue.stall_notified',
      target_type: 'Task',
      target_id: task.id,
      new_value: { reason_code: safeReasonCode(reason), group, recipients },
    }).then(() => true).catch(() => false);
    // 중복 막기의 근거를 못 남기면 보내지 않는다 — 감사가 계속 실패하면 매번 나가게 된다(Fable gate 비차단 1)
    if (!logged) return { notified: false, group, skipped: 'audit_failed' };
    if (!recipients.length) return { notified: false, group, skipped: 'no_recipient' };

    const { notify } = require('../routes/notifications');
    const { appUrl } = require('../utils/appUrl');
    const { Business } = require('../models');
    const biz = await Business.findByPk(task.business_id, { attributes: ['name', 'brand_name'] }).catch(() => null);
    const pick = (o, lang) => (o[lang === 'en' ? 'en' : 'ko']);
    for (const userId of recipients) {
      await notify({
        userId,
        businessId: task.business_id,
        eventKind: 'task',
        title: `Q Task · Cue · "${task.title || ''}"`,
        titleSpec: { feature: 'task', action: 'task_cue_stalled', subject: `"${task.title || ''}"` },
        body: (lang) => pick(BODY[group] || BODY.temporary, lang),
        ctaLabel: (lang) => pick(CTA, lang),
        link: `${appUrl()}/tasks?task=${task.id}`,
        workspaceName: biz?.brand_name || biz?.name || null,
        tag: `task:${task.id}:cue_stall`,
        actorUserId: cueUserId,
        entityType: 'task',
        entityId: task.id,
        skipChannels: ['email'],
        suppressEscalation: true,
        previewPolicy: 'internal_only',
      }).catch((e) => console.warn('[cueTaskNotice notify]', e.message));
    }
    return { notified: true, group, recipients };
  } catch (e) {
    console.warn('[cueTaskNotice]', e.message);
    return { notified: false, group, skipped: 'error' };
  } finally {
    inFlight.delete(key);
  }
}

module.exports = { reportStall, groupOf, safeReasonCode, GROUPS };
