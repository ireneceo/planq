// 메뉴바 문구 ko/en — 상표 이름(Claude)은 «AI 실행 프로그램» 으로 쓴다(Q-A). 설치 안내처럼 그 이름이 꼭 필요한 곳만 예외.
'use strict';
const S = {
  ko: {
    title: 'PlanQ Cue',
    state: {
      unpaired: '짝 안 됨 — PlanQ 에서 코드를 받아 연결하세요', awaiting_confirm: 'PlanQ 화면에서 [맞아요] 를 눌러 주세요',
      idle: '켜짐 · 기다리는 중', running: '일하는 중', offline: '서버에 닿지 않아요 · 다시 붙는 중',
      connection_required: 'AI 연결이 필요해요', login_required: 'PC 의 AI 프로그램에 로그인이 필요해요',
      unsupported_config: '이 PC 설정으로는 안전하게 실행할 수 없어요', not_installed: 'AI 실행 프로그램을 찾지 못했어요',
    },
    pair: '코드로 연결하기…', connectAi: 'AI 연결하기…', runNow: '지금 확인', stop: '중지', unpair: '짝 해제',
    recent: '최근 실행', none: '아직 없음', chooseClaude: 'AI 실행 프로그램 위치 고르기…', openAtLogin: '로그인할 때 켜기', quit: '끝내기',
    pairPrompt: 'PlanQ 의 «내 AI 가 하는 일» 에서 받은 8자리 코드를 넣으세요.', pairFail: '코드가 맞지 않거나 시간이 지났어요. PlanQ 에서 새 코드를 받아 주세요.',
    connectHint: '터미널이 열리면 /mcp 를 입력하고 planq-cue 를 인증하세요. 끝나면 터미널을 닫으세요.',
    result: { ok: '잘 끝남', login_required: '로그인 필요', not_installed: '프로그램 없음', connection_required: 'AI 연결 필요', workspace_mismatch: '다른 워크스페이스', unsupported_config: '설정 문제', timeout: '시간 초과', stopped: '멈춤', other: '실패' },
  },
  en: {
    title: 'PlanQ Cue',
    state: {
      unpaired: 'Not paired — get a code in PlanQ', awaiting_confirm: 'Press “Yes, that’s it” in PlanQ',
      idle: 'On · waiting', running: 'Working', offline: 'Can’t reach PlanQ · reconnecting',
      connection_required: 'The AI connection is needed', login_required: 'Sign in to the AI program on this PC',
      unsupported_config: 'This PC setup can’t run safely', not_installed: 'The AI program was not found',
    },
    pair: 'Connect with a code…', connectAi: 'Connect the AI…', runNow: 'Check now', stop: 'Stop', unpair: 'Unpair',
    recent: 'Recent runs', none: 'None yet', chooseClaude: 'Choose the AI program location…', openAtLogin: 'Open at login', quit: 'Quit',
    pairPrompt: 'Enter the 8-character code from “What my AI does” in PlanQ.', pairFail: 'That code is wrong or expired. Get a new code in PlanQ.',
    connectHint: 'When the terminal opens, type /mcp and authenticate planq-cue. Close the terminal when done.',
    result: { ok: 'Done', login_required: 'Sign-in needed', not_installed: 'Program missing', connection_required: 'AI connection needed', workspace_mismatch: 'Other workspace', unsupported_config: 'Setup issue', timeout: 'Timed out', stopped: 'Stopped', other: 'Failed' },
  },
};
const pick = (locale) => (String(locale || '').toLowerCase().startsWith('ko') ? S.ko : S.en);
module.exports = { pick, S };
