// services/notifyTitle.js — 알림 제목 규약의 단일 원천.
//
// 왜 있는가 (운영 #281 · #214)
//   Irene: "채팅인지 메일인지 몰라서 헷갈려." / "어떤 곳의 어떤 목적의 어떤 발송처인지 전수검사해서 재정리해."
//   실측 결과 제목 형식이 **약 30종 · 20여 파일**로 제각각이었다. 메일은 `확인 권장 — {발신자}`,
//   업무는 `{행위 문장}`, 채팅은 `{보낸사람} · {방이름}` … 어느 기능에서 온 알림인지 제목에 없다.
//
// 규약
//   `{기능 라벨} · {행위}`  예) `Q Mail · 답변 필요 · 홍길동`
//                              `Q Task · 컨펌 요청 · "로고 수정"`
//   - **첫 토큰이 항상 기능명** — 알림 목록을 훑을 때 출처가 먼저 읽힌다.
//   - 워크스페이스명은 제목에 넣지 않는다. 본문 접두(`[워프로랩]`, emailService.subjectPrefix)가 담당한다.
//   - OS 알림에 사이트/앱 이름을 **우리가 덧붙이지 않는다** — 브라우저·OS 알림 크롬이 이미 표기한다.
//     (사용자가 본 "확인 권장 — PlanQ" 의 'PlanQ' 는 브라우저가 아니라 메일 발신자명이었다.)
//
// ★ 언어 해석 시점 (Fable 게이트 치명-3)
//   알림 제목은 `notifications.title` 에 **문자열로 박제**되고 push payload 로 그대로 나간다.
//   프론트 t() 로는 push·email·이미 저장된 row 를 번역할 수 없다. 그래서 **발송 시점에
//   수신자의 User.language 로 해석**한다. 호출부는 lang 을 넘기고, 모르면 'ko' 로 떨어진다.

const FEATURES = {
  mail: { ko: 'Q Mail', en: 'Q Mail' },
  task: { ko: 'Q Task', en: 'Q Task' },
  chat: { ko: 'Q Talk', en: 'Q Talk' },
  calendar: { ko: 'Q Calendar', en: 'Q Calendar' },
  bill: { ko: 'Q Bill', en: 'Q Bill' },
  docs: { ko: 'Q docs', en: 'Q docs' },
  note: { ko: 'Q Note', en: 'Q Note' },
  sale: { ko: 'Q sales', en: 'Q sales' },
  payroll: { ko: '급여', en: 'Payroll' },
  system: { ko: '시스템', en: 'System' },
};

// 행위 라벨 — ko/en 양쪽 필수 (CLAUDE.md i18n 규칙).
//   ★ 백엔드 문자열은 i18n 가드(`--category=i18n`)가 보지 않는 사각지대다
//     (가드는 dev-frontend/src 만 walk 한다). 여기 표가 사실상의 정본이므로
//     새 행위를 추가할 때 en 을 빼먹지 말 것.
const ACTIONS = {
  // 급여 (docs/PAYROLL_DESIGN.md §5.2) — 금액은 제목·본문에 싣지 않는다(푸시 미리보기로 나간다)
  payroll_payslip_ready: { ko: '급여명세서 준비됨', en: 'Payslip ready' },
  payroll_payslip_adjusted: { ko: '정정 명세서 준비됨', en: 'Adjusted payslip ready' },
  payroll_confirmed: { ko: '급여 확정', en: 'Payroll confirmed' },
  // Q Mail
  mail_reply_needed: { ko: '답변 필요', en: 'Reply needed' },
  mail_review: { ko: '확인 권장', en: 'Review suggested' },
  mail_awaiting_reply: { ko: '답장 없음', en: 'No reply yet' },
  mail_assigned: { ko: '담당 지정', en: 'Assigned to you' },
  mail_account_failed: { ko: '계정 동기화 실패', en: 'Account sync failed' },
  mail_account_reauth: { ko: '재연결 필요', en: 'Reconnect required' },
  // Q Task
  task_assigned: { ko: '새 업무 배정', en: 'Assigned to you' },
  task_project_moved: { ko: '프로젝트 이동', en: 'Moved to another project' },
  task_ack: { ko: '요청 확인함', en: 'Request acknowledged' },
  task_review_request: { ko: '컨펌 요청', en: 'Approval requested' },
  // 요청자에게 — "내가 보낸 업무가 컨펌 단계에 들어왔다". 컨펌자에게 가는 task_review_request 와
  //   **다른 말**이어야 한다. 요청자는 승인할 사람이 아니라 지켜보는 사람이다.
  task_review_started: { ko: '컨펌 진행', en: 'Review started' },
  task_review_canceled: { ko: '컨펌 요청 취소', en: 'Approval request canceled' },
  task_approved: { ko: '컨펌 승인', en: 'Approved' },
  task_revision: { ko: '수정 요청', en: 'Changes requested' },
  task_completed: { ko: '완료', en: 'Completed' },
  task_canceled: { ko: '업무 취소', en: 'Task canceled' },
  task_due_changed: { ko: '마감일 변경', en: 'Due date changed' },
  // 마감 알림(2026-12-15 · services/taskReminderCron) — 받는 날 기준 남은 날짜. 일정 알림(calendar_*)과 같은 계산.
  task_due_today: { ko: '오늘 마감', en: 'Due today' },
  task_due_tomorrow: { ko: '내일 마감', en: 'Due tomorrow' },
  task_due_in_days: { ko: '{{n}}일 뒤 마감', en: 'Due in {{n}} days' },
  // 무엇이 바뀌었는지대로 부른다(task_actions.notifyScheduleChange). 시작일만 바뀌었는데
  // "마감일 변경" 이라고 보내면 제목이 거짓이 된다(2026-09-11 Fable 게이트 W1).
  task_start_changed: { ko: '시작일 변경', en: 'Start date changed' },
  task_schedule_changed: { ko: '일정 변경', en: 'Schedule changed' },
  // 프로젝트 일정 일괄 수정 — 업무마다 한 통씩 보내면 수백 통이 된다. 받는 사람당 요약 1통.
  task_schedule_bulk_changed: { ko: '일정 일괄 변경', en: 'Schedule updated' },
  task_comment: { ko: '새 댓글', en: 'New comment' },
  task_mention: { ko: '멘션', en: 'Mentioned you' },
  task_hold: { ko: '보류', en: 'On hold' },
  task_status_changed: { ko: '상태 변경', en: 'Status changed' },   // 시작 전·진행 중·대기(task_status_actions)
  task_external_review: { ko: '외부 컨펌 대기', en: 'Awaiting external approval' },
  task_external_review_done: { ko: '외부 컨펌 종료', en: 'External approval finished' },
  task_resumed: { ko: '보류 해제', en: 'Resumed' },
  task_recurring_created: { ko: '정기 업무 생성', en: 'Recurring task created' },
  task_reviewer_added: { ko: '컨펌자 지정', en: 'Added as approver' },
  task_watcher_added: { ko: '참조자 지정', en: 'Added as CC' },
  task_collaborator_added: { ko: '추가 담당자로 지정', en: 'Added as collaborator' },
  // 긴급 업무요청 — 제목 앞 «[긴급]» 은 services/urgentTaskNotify 가 붙인다(행위 문구에 또 넣으면 두 번 읽힌다)
  task_urgent_request: { ko: '업무 요청', en: 'Task request' },
  task_comment_mention: { ko: '댓글 멘션', en: 'Mentioned in a comment' },
  // Cue 에게 맡긴 업무를 Cue 가 진행하지 못함(services/cueTaskNotice · 2026-12-20)
  task_cue_stalled: { ko: 'Cue 가 진행하지 못함', en: "Cue couldn't run" },
  // Q docs / 공유
  doc_comment: { ko: '새 댓글', en: 'New comment' },
  doc_comment_mention: { ko: '댓글 멘션', en: 'Mentioned in a comment' },
  doc_editor_added: { ko: '공동 편집자 지정', en: 'Added as co-editor' },
  doc_editor_added_by_other: { ko: '공동 편집자 지정됨', en: 'Co-editor added' },
  share_expiry_soon: { ko: '공유 링크 만료 임박', en: 'Share link expiring soon' },
  // Q Talk
  chat_message: { ko: '새 메시지', en: 'New message' },
  chat_announcement_important: { ko: '중요 공지', en: 'Important announcement' },   // 대표 «중요»(주 2번 · D55)
  chat_announcement: { ko: '공지', en: 'Announcement' },   // «전체» 방 공지(services/team_channel · 2026-11-16)
  chat_guest_message: { ko: '게스트 메시지', en: 'Guest message' },
  chat_account_request: { ko: '고객 계정 요청', en: 'Client account request' },
  chat_mention: { ko: '멘션', en: 'Mentioned you' },
  // 문의 응대 담당 지정(2026-11-12 · docs/QTALK_CARE_DESIGN.md) — 제목 subject 가 «지정한 사람 · 방 이름» 이다
  chat_assigned: { ko: '대화 담당으로 지정했어요', en: 'Made you the owner of a conversation' },
  // Q Calendar
  calendar_invite: { ko: '일정 초대', en: 'Event invitation' },
  calendar_changed: { ko: '일정 변경', en: 'Event updated' },   // #462 — 사람이 «변경 알림 보내기» 를 고른 때만
  // 일정 알림 제목은 **얼마나 남았는지**를 말한다(2026-10-07 Irene: "1일 전으로 해놨는데 알림이 곧 시작으로 나와 …
  //   곧 시작은 10분 전 알림에 써야지"). 고르는 규칙은 calendarReminderCron.leadAction 한 곳.
  calendar_soon: { ko: '곧 시작', en: 'Starting soon' },
  calendar_in_minutes: { ko: '{{n}}분 뒤 시작', en: 'Starts in {{n}} min' },
  calendar_in_hours: { ko: '{{n}}시간 뒤 시작', en: 'Starts in {{n}}h' },
  calendar_today: { ko: '오늘 일정', en: 'Today' },
  calendar_tomorrow: { ko: '내일 일정', en: 'Tomorrow' },
  calendar_in_days: { ko: '{{n}}일 뒤 일정', en: 'In {{n}} days' },
  calendar_response: { ko: '참석 응답', en: 'RSVP' },
  calendar_materials: { ko: '첨부파일', en: 'Attachments' },
  // 고객 창구 상담 예약 (CLIENT_ENTRY P2) — 팀 쪽 알림
  booking_request: { ko: '상담 신청', en: 'Consultation request' },
  booking_accepted: { ko: '상담 시간 수락', en: 'Proposed time accepted' },
  booking_canceled: { ko: '상담 취소', en: 'Consultation canceled' },
  // 고객(로그인 계정) 쪽 — 팀이 상태를 바꿨을 때
  booking_confirmed: { ko: '상담 확정', en: 'Consultation confirmed' },
  booking_proposed: { ko: '상담 시간 제안', en: 'New time proposed' },
  booking_declined: { ko: '상담 신청 결과', en: 'Consultation request update' },
  // Q Bill
  bill_payment_notice: { ko: '송금 통보', en: 'Payment notice' },
  bill_receipt_request: { ko: '증빙 발행 요청', en: 'Receipt requested' },
  bill_receipt_issued: { ko: '증빙 발행 완료', en: 'Receipt issued' },
  bill_invoice_sent: { ko: '청구서 도착', en: 'Invoice received' },
  bill_paid: { ko: '결제 완료', en: 'Payment received' },
  bill_recurring_review: { ko: '정기 청구서 검토', en: 'Recurring invoice review' },
  // 서명 완료 계약서 → 청구서 초안(2026-10-23 services/contractBilling)
  bill_contract_draft: { ko: '계약 청구서 초안', en: 'Contract invoice draft' },
  bill_contract_draft_failed: { ko: '계약 청구서 초안 실패', en: 'Contract invoice draft failed' },
  // Q sales
  sale_account_request: { ko: '계정 요청', en: 'Account requested' },
  sale_unanswered: { ko: '답 안 한 문의', en: 'Unanswered inquiry' },
  // 공개 페이지·창구 문의 폼(2026-11-20)
  sale_new_inquiry: { ko: '신규 문의', en: 'New inquiry' },
  sale_inquiry_flood: { ko: '문의가 몰려 보류함에 넣었어요', en: 'Inquiries held — unusual volume' },
  // 공개 페이지 심사 결과(2026-11-20) — 워크스페이스 대표에게
  public_page_approved: { ko: '공개 페이지가 «회사 찾기» 에 공개됐어요', en: 'Your public page is now listed' },
  public_page_returned: { ko: '공개 신청이 돌려보내졌어요', en: 'Public listing request returned' },
  public_page_blocked: { ko: '공개 페이지가 내려졌어요', en: 'Your public page was taken down' },
  public_page_ineligible: { ko: '요금제가 바뀌어 «회사 찾기» 에서 내려갔어요', en: 'Your listing was removed — plan changed' },
};

function pickLang(lang) {
  const l = String(lang || '').split('-')[0].toLowerCase();
  return l === 'en' ? 'en' : 'ko';
}

/**
 * 알림 제목을 규약대로 만든다.
 *   buildTitle({ feature: 'task', action: 'task_due_changed', subject: '"로고 수정"', lang: 'ko' })
 *     → 'Q Task · 마감일 변경 · "로고 수정"'
 *
 * @param {string} feature FEATURES 키 (mail/task/chat/calendar/bill/docs/note/system)
 * @param {string} action  ACTIONS 키. 표에 없으면 rawAction 문자열을 그대로 쓴다.
 * @param {string|function} [subject] 대상 이름(업무명·발신자·방이름 등). 없으면 생략. 우리 문구가 섞이면 (lang)=>문자열.
 * @param {string} [lang]  수신자 언어 (User.language). 기본 ko.
 * @param {string} [rawAction] ACTIONS 에 아직 없는 행위를 임시로 넘길 때.
 * @param {object} [params] 행위 문구의 {{키}} 자리값(예: { n: 3 }).
 */
function buildTitle({ feature, action, subject, lang, rawAction, params }) {
  const L = pickLang(lang);
  const f = FEATURES[feature]?.[L] || FEATURES[feature]?.ko || '';
  // {{n}} — 숫자가 들어가는 행위(«3시간 뒤 시작»). params 가 없으면 그대로 둔다.
  const a = String(ACTIONS[action]?.[L] || ACTIONS[action]?.ko || rawAction || '')
    .replace(/\{\{(\w+)\}\}/g, (m, k) => (params && params[k] != null ? String(params[k]) : m));
  const parts = [f, a].filter(Boolean);
  const s = String((typeof subject === 'function' ? subject(L) : subject) || '').trim();
  if (s) parts.push(s.length > 60 ? `${s.slice(0, 60)}…` : s);
  return parts.join(' · ');
}

/** 수신자 언어 조회 — notify() 가 발송 직전에 쓴다. 실패해도 ko 로 떨어진다. */
async function recipientLang(userId) {
  try {
    const { User } = require('../models');
    const u = await User.findByPk(userId, { attributes: ['language'] });
    return pickLang(u?.language);
  } catch { return 'ko'; }
}

module.exports = { buildTitle, recipientLang, FEATURES, ACTIONS };
