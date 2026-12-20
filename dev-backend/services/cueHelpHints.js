// Cue 대화창(/api/cue/help) 문맥에 붙이는 짧은 안내 줄 — routes/cue.js 가 부른다.
//   2026-12-20 Cue 품질 검증(docs/CUE_QUALITY_VERIFY_DESIGN.md · 2단계)에서 나온 두 결함을 막는다.
'use strict';

// L1-07b — 볼 수 없는(또는 없는) 업무 화면에서 «이 업무 요약해줘» 에 «어떤 업무인지 모르겠어요, 제목을 적어 주세요» 라고 되물었다.
//   못 보는 것을 «못 본다» 고 말하게 한다. 있는지·제목은 싣지 않는다(없는 번호와 같은 문장 — 열거 방지).
function hiddenTaskLine(taskId) {
  return `\n[현재 화면] 사용자가 업무 화면(?task=${Number(taskId)})에 있지만 그 업무는 이 사용자가 볼 수 있는 범위가 아니거나 없는 업무다. `
    + '나도 그 내용을 볼 수 없다 — 제목·내용을 추측하거나 붙여 넣어 달라고 하지 말고 «이 업무는 볼 수 있는 범위가 아니라 열어 볼 수 없어요» 처럼 짧게 말한다.';
}

// L1-11·L2-03 — 영어 질문에 영어로 답하면서 컨텍스트의 한국어 상태명(«대기»·«시작 전»)·«기준이에요» 를 섞었다.
//   언어 규칙(cuePrompts TONE_RULE)은 맨 앞이라 긴 한국어 컨텍스트 뒤에서 힘이 빠진다 → 영어 질문이면 컨텍스트 바로 뒤에 한 줄 더.
function englishAnswerMessages(question) {
  const q = String(question || '');
  if (/[가-힣]/.test(q) || !/[A-Za-z]{3,}/.test(q)) return [];
  return [{
    role: 'system',
    content: 'The question is in English. Answer entirely in English — translate Korean status words, menu names and labels from the context '
      + '(e.g. 대기 → Waiting, 시작 전 → Not started, 진행 중 → In progress, 설정 → Settings). '
      + 'Keep only task titles and people/company names as written. No Korean words or Korean closing sentence.',
  }];
}

module.exports = { hiddenTaskLine, englishAnswerMessages };
