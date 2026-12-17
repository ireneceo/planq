/**
 * secretMask — LLM 프롬프트로 나가기 전에 **비밀값처럼 보이는 것**을 가린다 (#407, 2026-09-09)
 *
 *   Irene(#407): "채팅에서 비번과 같은 중요내용 보내면 어떻게 보안처리 해?
 *                 절대 공유되서 문제되는 일 없게 개발된 거 맞아?"
 *
 * ★ 정직하게: 이것은 **채팅을 비밀번호 보관소로 만드는 장치가 아니다.**
 *   저장은 여전히 평문이고 워크스페이스 멤버는 그 대화방을 읽는다.
 *   이 함수가 막는 것은 딱 하나 — **외부 LLM 프롬프트로 나가는 것**이다.
 *   진짜 비밀은 Q info 의 secret 항목에 둔다(값 가림·CSV 제외·검색 제외).
 *
 * ★ 설계 원칙: 넓게 잡고, **가렸다는 사실을 프롬프트에 밝힌다.**
 *   오탐(멀쩡한 문장을 가림)은 답변 품질만 깎지만 **미탐은 유출**이다.
 *   그리고 가린 것을 안 밝히면 모델이 "○○○" 를 값으로 읽고 답에 옮겨 적는다.
 *
 * ★ 한계 (덮어두지 않는다):
 *   · 이미지 안 비밀번호, 첨부파일 내용은 이 경로로 안 지나가므로 여기서 못 막는다
 *   · "우리 서버 비번은 사무실 이름 + 1234" 같은 **서술형**은 못 잡는다
 *   · base64 로 인코딩해 붙여넣으면 길이 규칙에만 걸린다
 */

// 규칙(라벨·키 모양·번호류)은 utils/secretPatterns.js 한 벌 — 화면의 «보내기 전 안내» 도 같은 파일을 쓴다(2026-12-17).
const { MASK, maskText } = require('../utils/secretPatterns');

/**
 * @param {string} text
 * @returns {{ text: string, masked: number }} 가린 개수까지 돌려준다 —
 *   호출부가 "가렸다" 를 프롬프트에 적으려면 이 숫자가 필요하다.
 */
function maskSecrets(text) {
  return maskText(text);
}

/** 여러 줄을 한 번에 — 가린 총 개수를 같이 준다. */
function maskAll(texts) {
  let masked = 0;
  const list = texts.map((t) => {
    const r = maskSecrets(t);
    masked += r.masked;
    return r.text;
  });
  return { list, masked };
}

/** 프롬프트에 붙일 안내 — 가린 게 있을 때만. 없으면 빈 문자열(잡음 금지). */
function maskNotice(masked) {
  if (!masked) return '';
  return `\n> ※ 위 대화에서 비밀번호·키로 보이는 값 ${masked}건을 ${MASK} 로 가렸습니다.`
    + ' 그 값을 추측하거나 되묻지 말고, 필요하면 사용자에게 안전한 곳(Q info 의 비밀 항목)에 두라고 안내하세요.';
}

module.exports = { maskSecrets, maskAll, maskNotice, MASK };
