// PlanQ 가 자랑하는 기능 — 안내방 Cue 가 쓰는 목록 (2026-12-11, 설계 docs/GUIDE_ROOM_FEATURE_TOUR_DESIGN.md · Fable DESIGN-FIX 반영)
//
// ★ 무엇을 자랑하나(key 목록)는 랜딩과 한 벌이다 — key = 랜딩 «디테일» id(dev-frontend/src/components/Landing/details.ts).
//   랜딩 문구는 광고 문장(locales landing.json detailsPage.items), 여기는 채팅으로 말 거는 문장이라 문구만 두 벌.
//   목록·위키 slug 가 어긋나면 scripts/check-feature-tour.js 가 빨강.
// ★ 사실은 코드로 확인한 것만 쓴다 — 조건(플랫폼·플랜)이 있는 기능은 문장 안에 조건을 밝힌다(Fable 비차단 10).
// ★ appOnly = 앱 안 안내에만 쓰는 것(공개 «디테일» 페이지에서 내린 카드 · 2026-12-30 D156). 나머지는 전부 디테일 id 여야 한다.
// ★ 순서 = Irene 2026-12-11 목록 순서(«네» 답에서 앞의 것부터 보여 준다).

const HIGHLIGHTS = [
  { key: 'popout', wiki: 'popout-pin',
    ko: '업무 목록을 엑셀·브라우저 같은 다른 프로그램 위에 띄워 두고, 거기서 바로 업무를 시작·멈출 수 있어요(팝아웃 · 데스크탑 크롬·엣지).',
    en: 'You can float your task list on top of other programs like Excel or your browser and start or pause work right there (pop-out · desktop Chrome/Edge).' },
  { key: 'urgent', wiki: 'urgent-request',
    ko: '업무를 맡길 때 중요도를 «긴급» 으로 고르면 담당자에게 강조 알림이 가고, 확인할 때까지 업무 목록 맨 위에 따로 남아요.',
    en: 'When you hand off a task, choose «Urgent» importance: the assignee gets a highlighted alert and it stays separately at the top of their list until acknowledged.' },
  { key: 'badgeSum', appOnly: true, wiki: 'confirm-review',
    ko: '«확인 필요» 하나만 보면 돼요 — 내가 확인할 업무 요청·검토·메일이 한 화면에 모이고, 숫자도 메뉴 숫자들과 맞아요.',
    en: 'Just check «Needs attention» — task requests, reviews and mail waiting for you gather on one screen, and its number matches the menu badges.' },
  { key: 'mailReplyNeeded', wiki: 'qmail-reply-needed',
    ko: '메일은 «답변 필요» 탭이 진짜 유용해요 — 광고·자동 발송은 빼고 사람이 보낸, 답해야 할 메일만 모이고 답장하면 내려가요.',
    en: 'In mail, the «Needs reply» tab is the real time-saver — only mail from real people that needs an answer, no ads or automated mail, and it clears when you reply.' },
  { key: 'chatgpt', wiki: 'connect-chatgpt-claude',
    ko: 'ChatGPT·Claude 에 PlanQ 를 연결하면 그 대화창에서 «이번 주 내 업무», «이 통화 내용 상담으로 저장» 처럼 말로 다 할 수 있어요(ChatGPT·Claude 유료 플랜).',
    en: 'Connect PlanQ to ChatGPT or Claude and do it all by talking there — «my tasks this week», «save this call as a consultation» (paid ChatGPT/Claude plan).' },
  { key: 'noteAnswer', wiki: 'record-meeting',
    ko: 'Q note 의 음성 기록은 말하는 내용을 실시간으로 글로 남기고 다른 언어도 자동 번역해요. 회의 전에 자료·Q&A 를 올려 두면 화상회의 중 질문이 나올 때 그 자료로 답을 바로 만들어 둬요.',
    en: 'Q note transcribes what people say live and translates other languages automatically. Upload material and Q&A before a meeting, and when a question comes up on the call it drafts an answer from that material right away.' },
  { key: 'chatTranslate', wiki: 'translation',
    ko: '대화방에서 번역을 켜면 해외 고객·동료와 각자 자기 언어로 읽고 쓸 수 있어요.',
    en: 'Turn on translation in a chat room and you and overseas clients or teammates each read and write in your own language.' },
  { key: 'bulkSchedule', wiki: 'create-task',
    ko: '프로젝트 업무·일정을 한 번에 등록할 수 있어요 — 할 일을 글로 적거나 템플릿을 고르면 담당자·기간이 붙어 한꺼번에 생기고, 시작일을 바꾸면 일정이 전부 다시 계산돼요.',
    en: 'You can add a whole project schedule at once — write your to-dos in plain text or pick a template and tasks with owners and dates are created together; change the start date and every date is recalculated.' },
  { key: 'signField', wiki: 'collect-signature',
    ko: '문서에 서명 칸을 넣어 보내면 고객이 링크에서 그 자리에 서명하고, 서명본 PDF 에 증명서가 붙어요.',
    en: 'Add signature fields to a document and send it — the client signs in place from a link, and the signed PDF carries a certificate.' },
  { key: 'invoiceLink', wiki: 'issue-invoice',
    ko: '고객 청구서를 발행하면 링크 하나로 고객이 입금 통보·카드 결제·세금계산서 요청까지 해요.',
    en: 'Issue a client invoice and one link lets the client report payment, pay by card and request a tax invoice.' },
  { key: 'projectHub', wiki: 'create-project',
    ko: '프로젝트에 연결하면 업무·일정·대화·문서·파일·노트·청구가 서로 이어져서, 그 프로젝트 한 화면에서 다 보여요.',
    en: 'Link things to a project and tasks, events, chats, documents, files, notes and invoices all connect — one project screen shows everything.' },
  { key: 'approveDone', wiki: 'confirm-review',
    ko: '확인받은 일도 바로 닫히지 않아요 — 담당자가 마지막으로 보고 끝내야 완료돼요(확인할 사람을 정한 업무).',
    en: 'Approval alone does not close a task — the owner takes a last look and completes it (tasks with a reviewer).' },
  { key: 'guestLink', wiki: 'project-external-view-link',
    ko: '고객에게 링크를 보내면 가입하지 않고도 바로 글을 남길 수 있어요. 앱을 깔라고 하지 않아도 돼요.',
    en: 'Send a client a link and they can write to you right away without signing up — no app to install.' },
  { key: 'leave', appOnly: true, wiki: 'request-leave',
    ko: '휴가도 여기서 관리해요 — 종류별 남은 일수를 보며 신청하고, 승인되면 주간 가용 시간에서 저절로 빠져요.',
    en: 'Leave lives here too — request it while seeing the balance per type, and once approved it comes off weekly capacity automatically.' },
];

// 살펴본 메뉴 → 그 메뉴에서 알려 줄 자랑(1~3개). 키 = 화면 FeatureTourReporter 의 메뉴 키(경로 → 키 표와 한 벌).
//   팁은 **방 단위로 메뉴마다 한 번**(Fable 차단 1) — 같은 메뉴를 다른 멤버가 열어도 다시 안 나간다.
const MENU_TIPS = {
  dashboard: { label: { ko: '대시보드', en: 'the dashboard' }, keys: ['badgeSum', 'chatgpt'] },
  inbox: { label: { ko: '확인 필요', en: 'Needs attention' }, keys: ['badgeSum', 'urgent'] },
  task: { label: { ko: 'Q task', en: 'Q task' }, keys: ['popout', 'urgent', 'bulkSchedule'] },
  mail: { label: { ko: 'Q mail', en: 'Q mail' }, keys: ['mailReplyNeeded'] },
  note: { label: { ko: 'Q note', en: 'Q note' }, keys: ['noteAnswer'] },
  talk: { label: { ko: 'Q talk', en: 'Q talk' }, keys: ['chatTranslate'] },
  project: { label: { ko: '프로젝트', en: 'Projects' }, keys: ['projectHub', 'bulkSchedule'] },
  docs: { label: { ko: 'Q docs', en: 'Q docs' }, keys: ['signField'] },
  bill: { label: { ko: 'Q bill', en: 'Q bill' }, keys: ['invoiceLink'] },
  attendance: { label: { ko: '근태', en: 'Attendance' }, keys: ['leave'] },
  integrations: { label: { ko: '외부 연동', en: 'Integrations' }, keys: ['chatgpt'] },
};

const BY_KEY = new Map(HIGHLIGHTS.map((h) => [h.key, h]));

/** Cue 문맥용 목록 한 덩어리(받는 사람 언어). */
function catalogText(lang = 'ko') {
  const L = lang === 'en' ? 'en' : 'ko';
  return HIGHLIGHTS.map((h, i) => `${i + 1}. ${h[L]}`).join('\n');
}

module.exports = { HIGHLIGHTS, MENU_TIPS, BY_KEY, catalogText };
