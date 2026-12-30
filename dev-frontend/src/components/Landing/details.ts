// «매일 겪는 이런 순간» 카드 목록 — 순서·묶음·도움말 slug·앱 경로의 **정본 한 곳** (2026-12-30 37장 → 18장, D156).
//   공개 페이지(/details/)와 영어 홈 12장이 같이 읽는다. 문구는 locales landing.json detailsPage.items.<id>.
//   ★ 문구 순서 = 겪은 장면(제목) → PlanQ 가 하는 일(본문). 메뉴·기능 이름을 제목에 쓰지 않는다.
//   ★ 새 카드는 시험 워크스페이스에서 실제로 해 본 것만(docs/marketing/DETAIL_FEATURES_2026-12-30.md · dev-backend/scripts/check-details-cards.js).
export type DetailArea = 'ask' | 'know' | 'client' | 'meet' | 'paid';
export interface Detail { id: string; area: DetailArea; help?: string; app?: string }

/** 묶음 순서 = 화면 순서 */
export const DETAIL_AREAS: DetailArea[] = ['ask', 'know', 'client', 'meet', 'paid'];

// help = 도움말 글 slug(있는 글만).
// app = 로그인했을 때 [바로 써 보기] — **카드가 말한 자리가 바로 열릴 때만** 적는다. 메뉴 첫 화면에 내려놓을 것이면 비운다(버튼이 빠진다).
export const DETAILS: Detail[] = [
  { id: 'bulkSchedule', area: 'ask', help: 'create-task', app: '/tasks?ai=1' },
  { id: 'urgent', area: 'ask', help: 'urgent-request' },
  { id: 'mailReplyNeeded', area: 'ask', help: 'qmail-reply-needed', app: '/mail?folder=reply_needed' },
  { id: 'chatgpt', area: 'ask', help: 'connect-chatgpt-claude', app: '/profile/integrations?focus=ai' },
  { id: 'popout', area: 'know', help: 'popout-pin' },
  { id: 'approveDone', area: 'know', help: 'confirm-review' },
  { id: 'projectHub', area: 'know', help: 'create-project' },
  { id: 'drafts', area: 'know', help: 'document-comments' },
  { id: 'guestLink', area: 'client', help: 'project-external-view-link' },
  { id: 'booking', area: 'client', help: 'customer-entry-booking', app: '/business/settings/public-page' },
  { id: 'oneClient', area: 'client', help: 'save-to-consult' },
  { id: 'chatTranslate', area: 'client', help: 'translation' },
  { id: 'noteAnswer', area: 'meet', help: 'record-meeting', app: '/notes?new=voice' },
  { id: 'history', area: 'meet', help: 'create-document' },
  { id: 'trash', area: 'meet', help: 'file-trash-restore', app: '/files?trash=1' },
  { id: 'signField', area: 'paid', help: 'collect-signature' },
  { id: 'invoiceLink', area: 'paid', help: 'issue-invoice' },
  { id: 'profitHour', area: 'paid', help: 'project-profitability', app: '/stats/profit' },
];

/** 영어 홈 12장(한국어 홈은 장면형 HomeKoPage 라 이 목록을 쓰지 않는다).
 *  안내방 Cue 의 자랑 목록(dev-backend/config/featureHighlights.js)과 같은 id 를 쓴다 — 검사 scripts/check-feature-tour.js. */
export const HOME_DETAIL_IDS = [
  'popout', 'urgent', 'approveDone', 'mailReplyNeeded', 'chatgpt', 'noteAnswer',
  'chatTranslate', 'bulkSchedule', 'signField', 'invoiceLink', 'projectHub', 'guestLink',
];
