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
  // ★ 답은 «새로 보내는 글» 이다 (2026-12-15, Irene «답변한게 제대로 안들어가고 입력란에만 남아 … 답 안했는데 했다고 표시»).
  //   - 빈 글 = 새 답 없음(지우기가 아니다). 옛 화면은 보낸 답을 입력칸에 다시 채워 보냈기 때문에 빈 값이 «지우기» 였다 —
  //     이제 입력칸은 늘 새 답 쓰는 칸이라 빈 값으로 보낸 답을 지우면 고객이 받은 답이 사라진다.
  //   - 지금 마지막 답과 같은 글 = 새 답 없음(단계 버튼만 다시 누른 것).
  //   - 새 답은 feedback_replies 에 한 줄 더 — 앞 답을 덮어쓰지 않는다. admin_response 는 «마지막 답» 사본.
  //   - responded_at·responded_by·reply_seen_at 은 **새 답이 있을 때만** 바뀐다. 단계만 바꾼 것을 «답함» 으로 세지 않는다
  //     (상황판 «답함»·추가 문의 판정·inquiry-probe 가 responded_at 을 «마지막으로 답한 시각» 으로 읽는다).
  const text = typeof admin_response === 'string' ? admin_response.trim().slice(0, 5000) : '';
  const newReply = !!text && text !== String(item.admin_response || '').trim();
  if (newReply) updates.admin_response = text;
  if (Object.keys(updates).length === 0) return item;
  const statusChanged = updates.status !== undefined && updates.status !== prevStatus;
  if (!statusChanged && !newReply) return item;
  if (newReply) {
    updates.responded_by = actorUserId || null;
    updates.responded_at = new Date();
    // 새 답 → «아직 안 읽음» — /me/feedback 목록의 «새 답변» 칩이 이것을 본다.
    //   (확인필요·메뉴 배지에는 넣지 않는다 — 2026-10-16 Irene «알림으로만». 알려 주는 것은 아래 종 알림이다.)
    updates.reply_seen_at = null;
  }
  const { FeedbackReply } = require('../models');
  const { sequelize } = require('../config/database');
  await sequelize.transaction(async (transaction) => {
    await item.update(updates, { transaction });
    if (newReply) {
      await FeedbackReply.create({
        feedback_item_id: item.id, body: text, sent_by: actorUserId || null,
        status_after: statusChanged ? updates.status : null,
      }, { transaction });
    }
  });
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
      eventKind: 'planq_support',
      // 문의(kind 'inquiry')에 답해도 «피드백 …» 이라 적혔다(2026-10-15) — 종류대로 부른다.
      title: (lang) => (L(lang) === 'en'
        ? `${item.kind === 'inquiry' ? 'Inquiry' : 'Feedback'} ${LABEL.en[item.status] || LABEL.en.pending} — ${item.title}`
        : `${item.kind === 'inquiry' ? '문의' : '피드백'} ${LABEL.ko[item.status] || LABEL.ko.pending} — ${item.title}`),
      // 답 글 없이 단계만 바뀌면 «회신했습니다» 가 거짓이다(2026-12-15 — 답 없이 완료해도 그렇게 갔다). 바뀐 단계를 말한다.
      //   단계만 바뀌었으면 옛 답을 다시 싣지 않는다 — 실었더니 승인·반영 중으로 넘길 때마다 같은 답이 고객에게 또 갔다(#479 17:01 답이 세 번).
      body: (lang) => (newReply ? text.slice(0, 300)
        : (L(lang) === 'en' ? `Status changed to “${LABEL.en[item.status] || LABEL.en.pending}”.`
          : `«${LABEL.ko[item.status] || LABEL.ko.pending}» 단계로 바뀌었습니다.`)),
      link: `/me/feedback?item=${item.id}`,   // 그 피드백이 바로 열리게(MyFeedbackPage ?item=) — 2026-12-14 알림 링크 점검
      ctaLabel: (lang) => (L(lang) === 'en' ? 'View my feedback' : '내역 보기'),
      // 고객에게 가는 답은 «PlanQ» 이름으로만 — 답한 관리자를 알림 행(actor)에 싣지 않는다.
      //   실으면 고객의 알림 목록 응답에 관리자 본명이 같이 내려간다(2026-12-17 Irene «고객에게 답변하는 건 다 플랜큐로»).
      actorUserId: null,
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
