// 메뉴바 문구 ko/en — 이름은 Cue 하나. 다른 회사 이름은 «그 회사 키를 넣는 칸» 에만 쓴다.
'use strict';
const S = {
  ko: {
    title: 'PlanQ Cue',
    state: {
      unpaired: '짝 안 됨 — PlanQ 에서 코드를 받아 연결하세요', awaiting_confirm: 'PlanQ 화면에서 [맞아요] 를 눌러 주세요',
      idle: '켜짐 · 기다리는 중', running: '일하는 중', offline: '서버에 닿지 않아요 · 다시 붙는 중',
      connection_required: 'PlanQ 허락이 필요해요 — «PlanQ 허락받기» 를 누르세요', key_required: 'API 키를 넣어 주세요', key_error: 'API 키가 거절됐거나 잔액이 없어요', workspace_mismatch: '짝지은 워크스페이스와 허락받은 워크스페이스가 달라요',
    },
    pair: '코드로 연결하기…', connect: 'PlanQ 허락받기…', reconnect: 'PlanQ 다시 허락받기…', runNow: '지금 확인', stop: '중지', unpair: '짝 해제',
    keyAdd: 'API 키 넣기…', keyChange: 'API 키 바꾸기…', keyDelete: 'API 키 지우기', folderPick: '작업 폴더 고르기…', folderNow: (n) => `작업 폴더: ${n}`, folderClear: '작업 폴더 해제',
    recent: '최근 실행', none: '아직 없음', openAtLogin: '로그인할 때 켜기', quit: '끝내기', ok: '확인',
    pairPrompt: 'PlanQ 설정 › Cue 에이전트 › PC 프로그램에서 받은 8자리 코드를 넣으세요.', pairFail: '코드가 맞지 않거나 시간이 지났어요. PlanQ 에서 새 코드를 받아 주세요.', pairDone: 'PlanQ 화면에서 [맞아요] 를 눌러 주세요.',
    keyPrompt: '본인 Anthropic API 키를 넣으세요. 이 맥의 키체인에만 보관하고 PlanQ 로 보내지 않아요. 요금은 Anthropic 이 본인에게 직접 청구합니다. 맡긴 일의 내용은 처리를 위해 Anthropic(미국)으로 보내집니다.', keyBad: '키가 거절됐어요. 다시 확인해 주세요.', keyNet: '확인하지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.', keyDone: '저장했어요.', noVault: '이 컴퓨터의 키 보관함을 쓸 수 없어 저장하지 못했어요.',
    folderNote: '이 폴더 안의 글 파일만 읽고, 새 파일만 만들어요. 있던 파일을 고치거나 지우지 않아요. 읽은 내용은 처리를 위해 Anthropic(미국)으로 보내집니다.', folderBad: '홈 폴더 전체나 시스템 폴더는 고를 수 없어요. 업무용 폴더 하나를 골라 주세요.',
    connectDone: 'PlanQ 연결이 끝났어요.', connectFail: '허락을 받지 못했어요. 메뉴에서 다시 눌러 주세요.',
    result: { ok: '잘 끝남', key_required: 'API 키 필요', key_error: 'API 키 문제', connection_required: 'PlanQ 허락 필요', workspace_mismatch: '다른 워크스페이스', timeout: '시간 초과', stopped: '멈춤', other: '실패' },
  },
  en: {
    title: 'PlanQ Cue',
    state: {
      unpaired: 'Not paired — get a code in PlanQ', awaiting_confirm: 'Press “Yes, that’s it” in PlanQ',
      idle: 'On · waiting', running: 'Working', offline: 'Can’t reach PlanQ · reconnecting',
      connection_required: 'PlanQ permission needed — choose “Allow in PlanQ”', key_required: 'Enter your API key', key_error: 'Your API key was rejected or is out of credit', workspace_mismatch: 'The paired workspace and the allowed workspace differ',
    },
    pair: 'Connect with a code…', connect: 'Allow in PlanQ…', reconnect: 'Allow in PlanQ again…', runNow: 'Check now', stop: 'Stop', unpair: 'Unpair',
    keyAdd: 'Enter API key…', keyChange: 'Change API key…', keyDelete: 'Delete API key', folderPick: 'Choose work folder…', folderNow: (n) => `Work folder: ${n}`, folderClear: 'Stop using this folder',
    recent: 'Recent runs', none: 'None yet', openAtLogin: 'Open at login', quit: 'Quit', ok: 'OK',
    pairPrompt: 'Enter the 8-character code from Settings › Cue agent › PC app in PlanQ.', pairFail: 'That code is wrong or expired. Get a new code in PlanQ.', pairDone: 'Press “Yes, that’s it” in PlanQ.',
    keyPrompt: 'Enter your own Anthropic API key. It stays in this Mac’s keychain and is never sent to PlanQ. Anthropic bills you directly. The content of the work you hand over is sent to Anthropic (US) for processing.', keyBad: 'The key was rejected. Please check it.', keyNet: 'Couldn’t check the key. Check your connection and try again.', keyDone: 'Saved.', noVault: 'This computer’s key store isn’t available, so nothing was saved.',
    folderNote: 'Cue reads text files in this folder only and makes new files only. It never changes or deletes existing files. What it reads is sent to Anthropic (US) for processing.', folderBad: 'Your whole home folder and system folders can’t be used. Choose one work folder.',
    connectDone: 'Connected to PlanQ.', connectFail: 'Permission wasn’t granted. Try again from the menu.',
    result: { ok: 'Done', key_required: 'API key needed', key_error: 'API key problem', connection_required: 'PlanQ permission needed', workspace_mismatch: 'Other workspace', timeout: 'Timed out', stopped: 'Stopped', other: 'Failed' },
  },
};
const pick = (locale) => (String(locale || '').toLowerCase().startsWith('ko') ? S.ko : S.en);
module.exports = { pick, S };
