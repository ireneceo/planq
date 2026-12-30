// Cue «○○ 열어 줘» — 화면을 여는 앱 안 전용 도구 (2026-12-28 · Irene «오늘의 업무리스트 팝아웃 열어줄래?»)
//   서버는 **무엇을 열지**만 정한다(정해진 키 + 메뉴 권한). 여는 일은 화면(utils/cueOpenTarget)이 이미 있는 함수로 한다.
//     · 모델이 주소를 쓰지 않는다 — 키 밖의 값은 거절
//     · 데이터를 바꾸지 않는다 — 실행 문(execute-action)을 지나지 않고, 외부 AI 목록(agent/registry)에도 없다
//     · 답에 «열었어요» 라고 쓰지 않는다 — 브라우저가 새 창을 막을 수 있어 서버는 열렸는지 모른다
//   SCREENS 는 화면 메뉴 표(dev-frontend/src/config/navMenus.ts WORKSPACE_MENUS)와 같아야 한다 — 가드 --category=menuname 이 대조한다.
'use strict';

const OPEN_TOOL = 'open_screen';
const M = ['owner', 'member'];
const MC = ['owner', 'member', 'client'];
const A = ['owner', 'admin'];
const O = ['owner'];
// key: [역할 | 'any', 메뉴 권한 키]
const SCREENS = {
  home: [['client']], dashboard: ['any'], inbox: ['any'],
  talk: [MC, 'qtalk'], mail: [M, 'qmail'], sale: [M, 'qsale'], task: [MC, 'qtask'], project: [MC], calendar: [MC, 'qcalendar'],
  note: [M, 'qnote'], docs: [M, 'qdocs'], info: [M, 'qinfo'], files: [M, 'qfile'], bill: [MC, 'qbill'],
  'personal-vault': [M], 'received-signatures': [M], 'my-feedback': [M], attendance: [M], payroll: [['owner', 'admin', 'member']],
  'stats-overview': [M, 'insights'], 'stats-tasks': [M, 'insights'], 'stats-weekly': [M, 'insights'], 'stats-profit': [M, 'insights'], 'stats-team': [M, 'insights'],
  'stats-attendance': [A], 'stats-finance': [M, 'insights'], 'stats-entry': [M, 'insights'], 'stats-reports': [M, 'insights'],
  'ws-settings': [M], 'ws-plan': [O], 'ws-attendance-admin': [A], 'ws-activity': [A], 'ws-signatures': [A], 'ws-work-env': [M], 'ws-public-page': [M],
  'ws-permissions': [M], 'ws-billing': [O], 'ws-org': [O], 'ws-members': [O], 'ws-payroll': [O], 'ws-cue': [M], 'ws-company-mail': [M], 'ws-email': [O], 'ws-storage': [O], 'ws-backup': [O],
  'me-profile': ['any'], 'me-security': ['any'], 'me-cards': [M], 'me-integrations': [M], 'me-mail-accounts': [M], 'me-work-env': [M], 'me-notifications': ['any'], 'me-data': [M],
};
// 별도 창(팝아웃) — 우하단 버튼과 같은 창. 직원에게만(그 버튼도 고객에게는 없다)
const POPOUTS = { popout_task: 'qtask', popout_talk: 'qtalk', popout_note: 'qnote', popout_mail: 'qmail' };

const SCHEMA = { type: 'function', function: {
  name: OPEN_TOOL,
  description: 'Open a PlanQ screen or a separate popout window for the user. Use it when the user asks to OPEN / SHOW / bring up a menu, page, window or popout ("오늘 업무리스트 팝아웃 열어줘", "캘린더 열어 줘", "open my tasks window"). Not for: reading out content ("오늘 할 일 보여 줘·알려 줘" → answer with the list in text), or how-to questions ("팝아웃 어떻게 열어?" → explain). '
    + 'If the user says 창·팝아웃·window·popout about tasks/chat/notes/mail, use popout_* ("Q talk 창 열어줘" → popout_talk); otherwise the menu key. '
    + 'popout_task = separate window with today\'s/this week\'s task list; popout_talk/note/mail = separate chat/note/mail window. The rest open that menu: inbox = 확인 필요, sale = Q sales, info = Q info, files = Q file, bill = Q bill, stats-* = insights, ws-* = workspace settings (ws-plan = plan & usage, ws-billing = billing info, ws-company-mail = company mailboxes), me-* = my account.',
  parameters: { type: 'object', additionalProperties: false, required: ['target'], properties: {
    target: { type: 'string', enum: [...Object.keys(POPOUTS), ...Object.keys(SCREENS)] },
  } },
} };

const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);

/** 이 사람이 열 수 있는 곳인가. @returns {Promise<'ok'|'unknown'|'hidden'>} */
async function check(businessId, userId, target) {
  const pop = own(POPOUTS, target);
  if (!pop && !own(SCREENS, target)) return 'unknown';
  const lv = await require('../middleware/menu_permission').getMemberMenuLevels(businessId, userId);
  if (lv && lv.role === 'ai') return 'hidden';
  const role = lv ? lv.role : 'client';   // 여기까지 온 비멤버는 고객뿐이다(/help 가 워크스페이스 접근을 이미 봤다)
  if (pop) return lv && lv.menus[POPOUTS[target]] !== 'none' ? 'ok' : 'hidden';
  if (target === 'me-security' && !(await require('./accountSecurityFlag').isOnFor(userId))) return 'unknown';   // 메뉴도 켜진 사람에게만 있다
  const [roles, perm] = SCREENS[target];
  if (roles !== 'any' && !roles.includes(role) && !(role === 'admin' && roles.includes('member'))) return 'hidden';
  return perm && lv && lv.menus[perm] === 'none' ? 'hidden' : 'ok';
}

const LINES = {
  ok: ['말씀하신 화면이에요. 저절로 열리지 않으면 아래 버튼을 눌러 주세요.', 'Here it is. If it doesn’t open by itself, press the button below.'],
  hidden: ['그 화면은 지금 권한으로 볼 수 없어요. 필요하시면 워크스페이스 대표나 관리자에게 권한을 요청해 주세요.', 'You don’t have access to that screen. Ask your workspace owner or admin if you need it.'],
  unknown: ['그 화면은 제가 바로 열 수 없어요. 어떤 메뉴인지 이름을 알려 주시면 찾아볼게요.', 'I can’t open that screen. Tell me the menu name and I’ll look for it.'],
  // 다른 카드(업무 등)와 같이 나갈 때 — 카드는 아직 실행 전이라는 말을 빠뜨리지 않는다
  withCards: ['부탁하신 내용은 아래 카드에서 확인하고 실행해 주세요. 화면이 저절로 열리지 않으면 여는 버튼을 눌러 주세요.', 'Please review and run the card below. If the screen doesn’t open by itself, press its button.'],
  // 새로고침하지 않은 옛 화면 — 여는 단추를 그릴 줄 모른다
  old: ['이 화면을 새로고침하면 제가 바로 열어 드릴 수 있어요. 지금은 왼쪽 메뉴에서 여시거나, 별도 창은 화면 오른쪽 아래 말풍선 버튼 → «열기» 에서 골라 주세요.', 'Refresh this page and I can open it for you. For now, use the left menu, or the chat-bubble button at the bottom right → "Open" for a separate window.'],
};
const line = (kind, lang) => LINES[kind][lang === 'en' ? 1 : 0];

/** open_screen 호출 → 단추 카드 + 정해진 한 줄. 카드는 cue_turns.actions 에 저장돼 다시 읽어도 단추가 남는다. */
async function propose(p, call, { lang, canOpen }) {
  let target = null;
  try { target = JSON.parse(call.function.arguments || '{}').target; } catch { target = null; }
  let verdict = await check(p.businessId, p.userId, target);
  // 고객에게는 별도 창이 없다 — 같은 메뉴를 열어 준다(못 연다고 끝내지 않는다)
  if (verdict === 'hidden' && own(POPOUTS, target) && await check(p.businessId, p.userId, target.slice(7)) === 'ok') { target = target.slice(7); verdict = 'ok'; }
  if (verdict !== 'ok') return { proposal: null, line: line(verdict, lang) };
  if (!canOpen) return { proposal: null, line: line('old', lang) };
  return { proposal: { tool: OPEN_TOOL, params: { target }, card: { kind: 'open' } }, line: line('ok', lang) };
}

// 지시문 한 줄 — cue_tools.toolRulesText 가 싣는다(음성 제외)
const RULE = `[화면 열기] «○○ 열어 줘·띄워 줘·팝아웃 열어 줘» 는 ${OPEN_TOOL} 를 부른다(답은 화면이 낸다) — «못 연다» 거나 여는 길만 안내하지 않는다. «오늘 할 일 보여 줘» 처럼 내용을 묻는 말에는 부르지 않고 글로 답한다. `
  + '«어떻게 열어?» 는 글로 답한다: 별도 창은 화면 오른쪽 아래 **말풍선 버튼** → «열기» 에서 Q task·Q talk·Q note 를 누르면 바로 뜬다. 오늘 업무 창은 Q task 와 확인 필요 화면의 **«오늘 내 업무»** 버튼으로도 열린다. 여기 없는 버튼 모양·아이콘을 지어내지 않는다.\n';

module.exports = { OPEN_TOOL, SCHEMA, SCREENS, POPOUTS, RULE, check, propose, line };
