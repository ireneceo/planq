// 메일 실시간 broadcast — 단일 착지점 (CLAUDE.md §16: 모든 mutation 라우트 필수)
//
// ★ 2026-08-24 (Irene: "답변필요 없어졌는데도 좌측 Q mail 숫자가 안없어져")
//   라우트들은 `mail:updated` 만 쏘고 있었다. 그런데 **사이드바 뱃지는 `inbox:refresh` 만 듣는다**
//   (frontend hooks/useInboxCount). 그래서 답변 완료·답변 불필요를 눌러도 숫자가 그대로 남았다.
//   memory feedback_notify_trigger_required — "broadcast 는 수신부까지가 기능이다".
//
//   전이 라우트가 7개라 라우트마다 두 번 쏘게 하면 반드시 하나가 빠진다.
//   → 여기 한 곳에서 처리한다. payload 에 reply_needed 가 실려 있으면 뱃지 갱신도 같이 쏜다.
// ★ 2026-10-09 보안점검 — **신호만** 보낸다. 워크스페이스 방에는 그 메일을 볼 수 없는 멤버
//   (개인 메일함 주인 외 · Q mail 권한 none)도 있다. 그래서 AI 요약 본문·제목이 실리면 안 된다.
//   받는 화면(MailPage·SaleDetail·ClientPanel·SaleInbox)은 전부 신호를 받고 자기 권한으로 다시 읽는다.
const SIGNAL_KEYS = new Set([
  'id', 'thread_id', 'message_id', 'business_id', 'bulk', 'handled', 'unread', 'reply_needed', 'status',
  'rule_applied', 'rule_deleted', 'follow_up_days', 'assignee_user_id', 'issue_added', 'note_added', 'is_new_thread',
  'responsible_changed', 'viewers_changed', 'blocked_changed',
  'summary_updated',   // 요약이 새로 생겼다는 표시만(본문은 싣지 않는다) — 상담 목록이 자기 권한으로 다시 읽는다
]);
function mailSignal(payload) {
  if (!payload || typeof payload !== 'object') return payload;
  const out = {};
  for (const k of Object.keys(payload)) if (SIGNAL_KEYS.has(k)) out[k] = payload[k];
  return out;
}

function broadcastMail(req, businessId, event, rawPayload) {
  const io = req.app.get('io');
  if (!io) return;
  // business_id 를 늘 싣는다 — 여러 워크스페이스 방에 든 창(소켓은 소속 워크스페이스 방에 전부 든다)이
  //   지금 보는 워크스페이스의 신호인지 가려 남의 워크스페이스 신호로 메일 화면을 다시 읽지 않게(2026-10-21).
  const payload = mailSignal(rawPayload && typeof rawPayload === 'object' ? { ...rawPayload, business_id: Number(businessId) } : rawPayload);
  const room = `business:${businessId}`;
  io.to(room).emit(event, payload);
  // 답변 필요 «귀속» 이 바뀌는 신호(담당 지정·메일함 책임자·개인↔공용)도 확인필요·메뉴 배지를 다시 세게 한다(2026-11-10 Fable).
  const has = (k) => payload && Object.prototype.hasOwnProperty.call(payload, k);
  if (has('reply_needed') || has('assignee_user_id') || has('responsible_changed') || has('viewers_changed')) {
    io.to(room).emit('inbox:refresh', { reason: 'mail_reply_needed' });
  }
}

module.exports = { broadcastMail, mailSignal };
