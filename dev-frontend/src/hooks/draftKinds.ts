// 초안 종류 등록표 — docs/DRAFT_PERSISTENCE_DESIGN.md D-C1b
//
// 초안 키는 `planq:draft:{kind}:{userId}:{bizId}:{entityId}` 이고, kind 는 **여기 등록된 것만** 쓴다.
// 가드(`guard-invariants --category=draft`)가 등록 외 kind 를 막는다 — 민감 입력에 초안을 붙이는 실수를
// "새 kind 를 여기 적는" 리뷰 지점 하나로 모은다.
//   mode 'append' — 새로 쓰는 글(댓글·사유). 'edit' — 원문이 있는 글을 고치는 것(원문이 바뀌면 옛 초안을 버린다).

const DAY = 24 * 60 * 60 * 1000;

export interface DraftKindSpec {
  ttlMs: number;
  mode: 'append' | 'edit';
  /** 이 kind 를 쓰는 파일(dev-frontend/src 기준) — 가드가 대조한다 */
  owners: string[];
}

export const DRAFT_KINDS = {
  // «Cue 에게 맡기기» 창의 직접 지시(업무 줄·상세·후보 카드 공용)
  'cue-handoff-instruction': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/QTask/CueHandoffDialog.tsx'] },
  // Cue 에이전트(내 PC) — 맡길 때 덧붙이는 말·방 입력·물음 답·다시 해 달라는 말·승인 «고쳐서 다시» 메모(4단계 · 꺼지면 안 쓰인다)
  'cue-room-input': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/CueAgent/CueRoom.tsx'] },
  'cue-job-answer': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/CueAgent/CueCards.tsx'] },
  'cue-job-redo': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/CueAgent/CueCards.tsx'] },
  'cue-approval-note': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/CueAgent/CueCards.tsx'] },
  'task-comment': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/QTask/TaskDetailDrawer.tsx'] },
  'task-comment-edit': { ttlMs: 7 * DAY, mode: 'edit', owners: ['components/QTask/TaskDetailDrawer.tsx'] },
  'task-revision-note': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/QTask/TaskDetailDrawer.tsx'] },
  'task-approve-note': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/QTask/TaskDetailDrawer.tsx'] },
  'task-submit-note': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/QTask/TaskDetailDrawer.tsx'] },
  'task-hold-reason': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/QTask/TaskDetailDrawer.tsx'] },
  // 업무 설명·결과물 — 서버로 못 보낸 채 떠난 값(반복 업무 설명 = 적용 범위를 물어야 함 · 창 닫기·새로고침 백업).
  //   원문(base)이 그 사이 바뀌면 버린다(D-C1d). 반복 업무 설명이 남아 있으면 로그아웃 전에 확인한다(LeaveDecisionGuard).
  'task-description': { ttlMs: 7 * DAY, mode: 'edit', owners: ['components/QTask/TaskDetailDrawer.tsx', 'services/draftStore.ts'] },
  'task-body': { ttlMs: 7 * DAY, mode: 'edit', owners: ['components/QTask/TaskDetailDrawer.tsx'] },
  // 고객 안내 메일 — 제목·본문·버튼(받는 사람은 남기지 않는다: 옛 명단으로 보내지 않게)
  'client-notice': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/ClientNotice/NoticeCompose.tsx'] },
  // Q sale — 상담 기록 메모(전화·미팅 내용은 길다)와 종결 사유 메모. 둘 다 모달 안에서 쓰다 닫으면 사라지던 값이다.
  'sale-interaction-body': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/QSale/RecordModal.tsx'] },
  // 플랫폼 관리자 손님 문의 회신 초안 — 서버에 저장하지 않고 메일 앱으로 넘기는 글. 문의마다 따로(2026-10-29).
  'admin-inquiry-reply': { ttlMs: 7 * DAY, mode: 'append', owners: ['pages/Admin/AdminInquiriesPage.tsx'] },
  // 플랫폼 관리자 영상 공방 — 새 영상 요청의 설명(길게 쓰는 지시문). 등록 전 창을 닫으면 사라지던 값(2026-12-06).
  'admin-video-brief': { ttlMs: 7 * DAY, mode: 'append', owners: ['pages/Admin/videos/VideoRequestDrawer.tsx'] },
  // PlanQ 안내방 — PlanQ 팀이 워크스페이스에 쓰는 답(2026-11-04). 방(워크스페이스)마다 따로. 안내방·신규 고객 팔로업이 같은 부품.
  'admin-support-reply': { ttlMs: 7 * DAY, mode: 'append', owners: ['pages/Admin/AdminSupportThread.tsx'] },
  // Q note 미팅 준비 — 사전 메모 입력칸(넣기 전 글). 노트마다 따로(2026-12-14).
  'qnote-prep-input': { ttlMs: 7 * DAY, mode: 'append', owners: ['pages/QNote/PrepPanel.tsx'] },
  'sale-lost-note': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/QSale/LostReasonModal.tsx'] },
  // 워크스페이스 «전체» 방 공지 본문 — 공지 쓰기 창을 닫거나 새로고침해도 남는다(2026-11-16). 새 공지 하나만(고치기는 원문이 있어 남기지 않는다).
  'team-announcement': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/TeamChannel/AnnounceModal.tsx'] },
  // 노트를 상담으로 저장할 때 쓰는 메모 — 요약을 손보다가 창을 닫으면 그대로 사라지던 값(2026-09-18).
  //   base = 요약 프리필. 요약이 다시 생성돼 원문이 바뀌면 옛 초안을 버린다(D-C1d).
  'qnote-sale-memo': { ttlMs: 7 * DAY, mode: 'edit', owners: ['pages/QNote/SaveToSaleModal.tsx'] },
  // 메일 영문 서명 — 작성창에서 «영문 서명이 없어 한글이 붙는다» 안내를 보고 그 자리에서 쓰는 글.
  //   설정 화면으로 보내지 않고 작성창 안에서 끝내므로, 컴포저를 닫으면 사라질 수 있다(2026-09-18).
  'mail-signature-en': { ttlMs: 7 * DAY, mode: 'append', owners: ['pages/QMail/SignatureBadge.tsx'] },
  // 별칭(보내는 주소)별 서명 — 설정의 편집 폼. [저장]/[취소] 로 끝나지만, 쓰다가 다른 행을 누르거나
  //   화면을 떠나면 그대로 사라졌다. 한국어·영문 둘 다 같은 규칙이다(2026-09-18).
  'mail-signature-alias': { ttlMs: 7 * DAY, mode: 'append', owners: ['pages/Settings/MailAliasSection.tsx'] },
  // 메일 계정 등록·편집 폼 — 서버·포트·아이디 등 손으로 넣는 칸이 많은데, 연결이 실패하거나 닫으면 다 사라졌다(2026-11-14).
  //   ★ 비밀번호(imap/smtp) 두 칸은 초안 값에 넣지 않는다. 편집이면 base(서버 설정값)가 바뀌었을 때 옛 초안을 버린다.
  // 새 프로젝트 — 이름·고객·설명·기간·멤버·채널 이름까지 넣다가 닫으면 다 사라지던 창(2026-11-14). 만들기 성공 때만 지운다.
  'project-create': { ttlMs: 7 * DAY, mode: 'append', owners: ['pages/QTalk/NewProjectModal.tsx'] },
  'mail-account-form': { ttlMs: 7 * DAY, mode: 'edit', owners: ['pages/Settings/MailAccountEditForm.tsx'] },
  // 문서를 같이 고치다 겹쳐 «최신 내용 가져오기» 를 고른 뒤 따로 남겨 둔 내 글(제목+본문 JSON) — docs/DOC_COEDIT_DESIGN.md.
  'doc-conflict': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/Docs/DocCoedit.tsx'] },
  'mail-issue': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/Common/NoteThread.tsx', 'pages/QMail/MailContextPanel.tsx'] },
  'mail-note': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/Common/NoteThread.tsx', 'pages/QMail/MailContextPanel.tsx'] },
  'qtalk-note': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/Common/NoteThread.tsx', 'pages/QTalk/RightPanel.tsx'] },
  // Q sale 상담 메모(댓글) — 채팅방 메모와 같은 컴포넌트를 쓴다(2026-09-14)
  'sale-note': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/Common/NoteThread.tsx', 'components/QSale/SaleNoteThread.tsx'] },
  'mail-forward': { ttlMs: 7 * DAY, mode: 'append', owners: ['pages/QMail/MailPage.tsx'] },
  // 회의 시작 설정은 24시간 — 며칠 전 언어·번역 설정이 오늘 회의를 지배하지 않게(StartMeetingModal 의 옛 의도)
  'qnote-meeting-start': { ttlMs: 1 * DAY, mode: 'append', owners: ['pages/QNote/StartMeetingModal.tsx'] },
  // 상담에서 바로 만드는 업무 — 모달 안에서 쓰다 닫으면 사라지던 값이다(2026-09-12 신설).
  //   메일 내용을 베끼지 않고 사람이 직접 쓰는 글이라 더욱 지켜야 한다.
  // 프로젝트 히스토리에 직접 적는 주요 이슈 — 길게 쓰다 탭을 옮기면 날아가던 것(2026-09-13 가드가 잡음)
  'project-history-entry': { ttlMs: 7 * DAY, mode: 'append', owners: ['pages/QProject/HistoryTab.tsx'] },
  // 자동 히스토리 한 줄의 설명 고치기 · 사람이 적은 항목 본문 고치기(2026-11-02 · docs/HISTORY_OVERRIDE_DESIGN.md).
  //   원문(base)이 그 사이 바뀌면(다른 사람이 먼저 고침) 옛 초안을 버린다.
  'history-note': { ttlMs: 7 * DAY, mode: 'edit', owners: ['components/Common/HistoryNote.tsx'] },
  'project-history-entry-edit': { ttlMs: 7 * DAY, mode: 'edit', owners: ['pages/QProject/HistoryTab.tsx'] },
  'sale-task-add': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/QSale/SaleInboxList.tsx', 'components/QTask/TaskCreateForm.tsx'] },
  // 업무 추가·일정 추가 폼의 제목·설명(2026-11-23 Irene «내용 입력하던 거 임시저장도 안되고 … 항상 다 날라가잖아»).
  //   닫기·새로고침·탭 닫기에도 남고 만들기 성공 때만 지운다. 업무 = 화면별(Q task 'qtask' · 프로젝트 'project-<id>'),
  //   일정 = 'new' 하나. 말로 추가·Cue 카드처럼 첫 값을 들고 열린 폼은 초안 없이(그 값이 정본).
  'task-create': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/QTask/TaskCreateForm.tsx', 'pages/QTask/QTaskPage.tsx', 'pages/QProject/TasksTab.tsx'] },
  'event-create': { ttlMs: 7 * DAY, mode: 'append', owners: ['pages/QCalendar/NewEventModal.tsx'] },
  // 문의 추가 모달 — 붙여넣은 원문과 첫 상담 메모. 둘 다 길고, 쓰다 닫으면 사라지던 값이다(2026-09-12).
  'sale-inquiry-add': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/QSale/AddInquiryModal.tsx', 'components/QSale/SaleCueBar.tsx'] },
  // 다음 연락 약속 메모 — 일정으로 저장되기 전까지 남는다(2026-09-12)
  'sale-next-contact': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/QSale/NextContactModal.tsx'] },
  // 문서 AI 수정 지시 — 길게 적다가 창을 닫거나 다른 문서로 가면 사라지던 값(2026-10-08). 반영 성공 때 비운다.
  'post-ai-edit': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/Docs/PostAiEditDrawer.tsx'] },
  // 문서 댓글 (2026-10-15, docs/DOC_COMMENTS_DESIGN.md)
  'post-comment': { ttlMs: 7 * DAY, mode: 'append', owners: ['components/Common/NoteThread.tsx', 'components/Docs/DocCommentsSection.tsx'] },
} as const satisfies Record<string, DraftKindSpec>;

export type DraftKind = keyof typeof DRAFT_KINDS;

export const DEFAULT_DRAFT_TTL_MS = 7 * DAY;

export function draftKindSpec(kind: string): DraftKindSpec | null {
  return (DRAFT_KINDS as Record<string, DraftKindSpec>)[kind] || null;
}
