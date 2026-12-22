// 도움말 화면 그림 — 정본 한 곳 (2026-12-22 · docs/Q_WIKI_MAINTENANCE.md §7).
//   SHOTS       = 데모 워크스페이스(온무늬)에서 찍는 화면. 찍는 쪽 scripts/wiki-shots.js(개발서버에서 매일)
//   ARTICLE_SHOT = 어느 글에 어느 화면을 넣나. 넣는 쪽 seed-wiki-content.js(첫 문단 바로 뒤)
//   파일 = dev-frontend/public/wiki-img/shot-<key>-<ko|en>.webp — 이름이 그대로라 화면이 바뀌어도 글(DB)은 안 바뀐다.
//   데모에 자료가 없는 화면(Q mail — 연결된 메일 계정 0)은 빈 화면이 찍히므로 넣지 않는다.
//   noise = 화면이 그대로여도 이만큼은 흔들린다(Q talk 은 대화가 열리는 스크롤 자리 — 실측 3.9%) — 기본 2% 대신 쓴다.
//   pick = 찍기 전에 여는 목록 줄 · need = 이 요소가 없으면 «안 뜬 화면» 이라 버린다(빈 그림이 나가지 않게).
const SHOTS = {
  dashboard: { route: '/dashboard', ko: '대시보드', en: 'Dashboard' },
  inbox: { route: '/inbox', ko: '확인 필요', en: 'Inbox' },
  talk: { route: '/talk', pick: '[data-qtalk-chat]', match: '노들커머스 ·', noise: 0.05, ko: 'Q talk — 고객 대화방', en: 'Q talk — a client conversation' },
  tasks: { route: '/tasks/workspace', ko: 'Q task — 팀 전체 업무', en: 'Q task — all team tasks' },
  notes: { route: '/notes', pick: '[data-qnote-session]', ko: 'Q note — 회의 기록', en: 'Q note — a meeting record' },
  docs: { route: '/docs', pick: '[data-post-id]', match: '브랜드 리뉴얼', ko: 'Q docs — 문서', en: 'Q docs — a document' },
  files: { route: '/files', ko: 'Q file — 프로젝트별 자료', en: 'Q file — files by project' },
  calendar: { route: '/calendar', ko: 'Q calendar — 팀 일정', en: 'Q calendar — team schedule' },
  projects: { route: '/projects', ko: 'Q project — 프로젝트 목록', en: 'Q project — projects' },
  bills: { route: '/bills', ko: 'Q bill — 청구와 수금', en: 'Q bill — invoices and payments' },
  sale: { route: '/sale', ko: 'Q sale — 고객 상담', en: 'Q sale — consultations' },
  info: { route: '/info', ko: 'Q info — 정보 모음', en: 'Q info — knowledge' },
  attendance: { route: '/attendance', ko: '근태 — 출퇴근', en: 'Attendance' },
  stats: { route: '/stats/overview', ko: 'Insights — 한눈에 보기', en: 'Insights — overview' },
  profit: { route: '/stats/profit', ko: 'Insights — 수익성', en: 'Insights — profitability' },
  members: { route: '/business/members', ko: '멤버 관리', en: 'Members' },
};

const ARTICLE_SHOT = {
  'edit-sidebar-menu': 'dashboard', 'planq-highlights': 'dashboard', 'inbox-chat': 'inbox',
  'invite-team': 'members', 'member-permissions': 'members', 'invite-client': 'sale', 'client-member-360': 'sale',
  'start-conversation': 'talk', 'auto-task-extract': 'talk', 'message-reactions': 'talk',
  'create-task': 'tasks', 'confirm-review': 'tasks', 'focus-weekly': 'tasks', 'task-importance': 'tasks', 'assign-task-to-cue': 'tasks',
  'record-meeting': 'notes', 'extract-tasks': 'notes', 'meeting-notes-to-tasks': 'notes',
  'create-document': 'docs', 'upload-share-file': 'files', 'folder-upload-and-delete': 'files',
  'create-event': 'calendar', 'event-reminders': 'calendar',
  'create-project': 'projects', 'project-group-tasks': 'projects', 'customer-work-flow': 'projects',
  'issue-invoice': 'bills', 'confirm-payment': 'bills', 'tax-cash-receipt': 'bills',
  qsale: 'sale', 'use-qinfo': 'info', 'clock-in-out': 'attendance', 'request-leave': 'attendance',
  'insights-overview': 'stats', 'client-vs-internal': 'profit', 'project-profitability': 'profit',
};

const shotSrc = (key, lang) => `/wiki-img/shot-${key}-${lang}.webp`;
const isShotBlock = (b) => !!(b && b.type === 'image' && typeof b.src === 'string' && /^\/wiki-img\/shot-/.test(b.src));

/** 글 본문(한 언어 배열)에 화면 그림을 첫 문단 바로 뒤에 넣는다(첫 칸이 문단이 아니면 맨 앞) */
function withShot(slug, blocks, lang) {
  const key = ARTICLE_SHOT[slug];
  if (!key) return blocks;
  const s = SHOTS[key];
  const block = { type: 'image', src: shotSrc(key, lang), [`caption_${lang}`]: lang === 'ko' ? `${s.ko} (예시 자료)` : `${s.en} (sample data)` };
  const at = blocks[0] && blocks[0].type === 'text' ? 1 : 0;
  return [...blocks.slice(0, at), block, ...blocks.slice(at)];
}

module.exports = { SHOTS, ARTICLE_SHOT, shotSrc, isShotBlock, withShot };
