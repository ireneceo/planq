// 피드백 회신 — 한 곳. 관리자 화면(PATCH /api/feedback/:id/respond)과 개발완료 회신 스크립트
//   (scripts/feedback-reply.js)가 같은 함수를 쓴다. 베끼면 한쪽만 알림을 안 보낸다.
//   상태 + 답글 저장 → 보고자에게 알림(myhistory 에서 답을 본다).
const { FEEDBACK_STATUSES: ALLOWED_STATUS, planTransition } = require('./feedbackStatus');

// waitNotify — 스크립트는 알림까지 기다린다(프로세스가 먼저 끝나면 알림이 안 나간다). 라우트는 기다리지 않는다.
//   상태 전이는 services/feedbackStatus.planTransition 이 판정한다 — 거절이면 던진다(err.code·err.status, 아무것도 안 바뀜).
async function respondToFeedback(item, { status, admin_response, actorUserId, ioApp, waitNotify = false, aiApproval } = {}) {
  // ★ aiApproval 은 스크립트(scripts/feedback-ai-approve.js)만 넘긴다 — 라우트(PATCH /:id/respond)는 본문에서 status·admin_response 만 꺼낸다.
  if (aiApproval) return aiApprovalStep(item, { status, admin_response, actorUserId, aiApproval });
  let isPlatformAdmin = false;
  if (actorUserId) {
    const { User } = require('../models');
    const actor = await User.findByPk(actorUserId, { attributes: ['id', 'platform_role'] });
    isPlatformAdmin = !!actor && actor.platform_role === 'platform_admin';
  }
  const updates = status ? planTransition(item, status, { id: actorUserId, isPlatformAdmin }) : {};
  const prevStatus = item.status;
  if (typeof admin_response === 'string') updates.admin_response = admin_response.slice(0, 5000);
  if (Object.keys(updates).length === 0) return item;
  const statusChanged = updates.status !== undefined && updates.status !== prevStatus;
  updates.responded_by = actorUserId || null;
  updates.responded_at = new Date();
  // 답이 있으면 «아직 안 읽음» 으로 되돌린다 — /me/feedback 목록의 «새 답변» 칩이 이것을 본다.
  //   (확인필요·메뉴 배지에는 넣지 않는다 — 2026-10-16 Irene «알림으로만». 알려 주는 것은 아래 종 알림이다.)
  //   상태만 바꾸고 답 글이 없는 회신(«검토 중» 등)은 읽을 답이 없으므로 건드리지 않는다.
  const nextResponse = updates.admin_response !== undefined ? updates.admin_response : item.admin_response;
  if (nextResponse && String(nextResponse).trim()) updates.reply_seen_at = null;
  await item.update(updates);
  if (statusChanged) {
    try {
      const { writeAudit } = require('./auditService');
      await writeAudit({
        user_id: actorUserId || null, business_id: item.business_id || null,
        action: updates.status === 'queued' && updates.approved_at ? 'feedback.approve' : 'feedback.status',
        target_type: 'feedback_item', target_id: item.id,
        old_value: { status: prevStatus }, new_value: { status: updates.status },
      });
    } catch (_) { /* 감사 실패가 회신을 막지 않는다 */ }
  }

  if (item.user_id) {
    const { notify } = require('../routes/notifications');
    // 받는 사람의 언어로 — notify 가 제목·본문·버튼 함수에 수신자 언어를 넘긴다(#457: 영어 사용자에게 한국어 제목이 갔다)
    const LABEL = {
      ko: { done: '완료', wontfix: '보류', reviewing: '검토 중', pending: '접수', queued: '진행 예정', in_progress: '반영 중' },
      en: { done: 'resolved', wontfix: 'on hold', reviewing: 'in review', pending: 'received', queued: 'scheduled', in_progress: 'in progress' },
    };
    const L = (lang) => (lang === 'en' ? 'en' : 'ko');
    const sending = notify({
      userId: item.user_id,
      businessId: item.business_id || null,
      eventKind: 'feedback',
      // 문의(kind 'inquiry')에 답해도 «피드백 …» 이라 적혔다(2026-10-15) — 종류대로 부른다.
      title: (lang) => (L(lang) === 'en'
        ? `${item.kind === 'inquiry' ? 'Inquiry' : 'Feedback'} ${LABEL.en[item.status] || LABEL.en.pending} — ${item.title}`
        : `${item.kind === 'inquiry' ? '문의' : '피드백'} ${LABEL.ko[item.status] || LABEL.ko.pending} — ${item.title}`),
      // 답 글 없이 단계만 바뀌면 «회신했습니다» 가 거짓이다(2026-12-15 — 답 없이 완료해도 그렇게 갔다). 바뀐 단계를 말한다.
      body: (lang) => (item.admin_response ? String(item.admin_response).slice(0, 300)
        : (L(lang) === 'en' ? `Status changed to “${LABEL.en[item.status] || LABEL.en.pending}”.`
          : `«${LABEL.ko[item.status] || LABEL.ko.pending}» 단계로 바뀌었습니다.`)),
      link: `/me/feedback?item=${item.id}`,   // 그 피드백이 바로 열리게(MyFeedbackPage ?item=) — 2026-12-14 알림 링크 점검
      ctaLabel: (lang) => (L(lang) === 'en' ? 'View my feedback' : '내역 보기'),
      actorUserId: actorUserId || null,
      ioApp,
    }).catch(() => null);
    if (waitNotify) await sending;
  }
  return item;
}

// AI 승인 한 단계 (2026-12-15 · 설계 docs/FEEDBACK_APPROVAL_DESIGN.md §12 · Fable FIX C·D·E·F·G).
//   - 답글을 못 쓴다 · 사람 행위자와 같이 못 쓴다(사람으로 꾸미지 않는다).
//   - responded_by·responded_at·reply_seen_at 을 건드리지 않는다 — 내부 단계가 «새 답변» 으로 보이면 안 된다.
//   - 보고자 알림 없음 — 고객은 처리 방의 첫 답장으로 이미 답을 받았다(스크립트가 전제조건으로 확인).
//   - 쓰기는 «판정 때 상태 그대로일 때만»(조건부 UPDATE) — 그새 사람이 보류·되돌렸으면 0행 → stale_status 로 아무것도 안 바뀜.
//   - 상태 변경과 감사 행을 한 트랜잭션에 — 사람이 없으니 감사가 책임 기록이다(감사 실패 = 전이도 없음).
async function aiApprovalStep(item, { status, admin_response, actorUserId, aiApproval }) {
  const fail = (code, st = 400) => { const e = new Error(code); e.code = code; e.status = st; return e; };
  if (actorUserId) throw fail('ai_with_human_actor');
  if (admin_response !== undefined) throw fail('ai_cannot_reply');
  if (!status || status === item.status) throw fail('ai_no_transition');
  const note = String(aiApproval.note || '');
  const updates = planTransition(item, status, { ai: true, note });
  const prevStatus = item.status;
  const { FeedbackItem } = require('../models');
  const { sequelize } = require('../config/database');
  const { writeAudit } = require('./auditService');
  await sequelize.transaction(async (transaction) => {
    const [n] = await FeedbackItem.update(updates, { where: { id: item.id, status: prevStatus }, transaction });
    if (n !== 1) throw fail('stale_status', 409);
    await writeAudit({
      user_id: null, business_id: item.business_id || null,
      action: updates.status === 'queued' && updates.approved_at ? 'feedback.approve' : 'feedback.status',
      target_type: 'feedback_item', target_id: item.id,
      old_value: { status: prevStatus },
      new_value: { status: updates.status, via: 'ai', room: String(aiApproval.room || '') },
    }, { transaction });
  });
  await item.reload();
  return item;
}

module.exports = { respondToFeedback, ALLOWED_STATUS };
