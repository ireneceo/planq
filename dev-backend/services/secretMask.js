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

// ── 모든 AI 호출의 마지막 문 (2027-01-01 · D165) ───────────────────────────
//   services/llm.js(OpenAI 전부) · services/cueAgent/agentClient.js(Anthropic) · services/agent/execute.js(외부 AI 앱 응답)
const { maskPrecise } = require('../utils/secretPatterns');
const SLOT_RE = /\u27e6S(\d+)\u27e7/g;

/** 결과가 같은 사람에게 그대로 돌아가는 일(번역·고쳐 쓰기)은 자리표로 보냈다가 되돌린다 — 안 그러면 번역문에서 값이 사라진다. */
const RESTORE_PURPOSES = new Set(['translation', 'translation_long', 'doc_edit']);

/** chat 메시지 배열을 가린다 — { messages, masked, restore(글) }. 모든 역할(지시문·도구 결과 포함). */
function maskMessages(messages, { restore = false } = {}) {
  const values = []; let masked = 0;
  const put = restore ? (v) => { let i = values.indexOf(v); if (i < 0) { values.push(v); i = values.length - 1; } return `\u27e6S${i + 1}\u27e7`; } : undefined;
  const one = (t) => { const r = maskPrecise(t, put); masked += r.masked; return r.text; };
  const out = (messages || []).map((m) => {
    if (typeof m.content === 'string') return { ...m, content: one(m.content) };
    if (Array.isArray(m.content)) return { ...m, content: m.content.map((p) => (p && p.type === 'text' ? { ...p, text: one(p.text) } : p)) };
    return m;
  });
  if (masked) {
    const note = restore
      ? '\n> ※ \u27e6S1\u27e7 처럼 생긴 표시는 가려 둔 값의 자리다. 글자 하나 바꾸지 말고 같은 자리에 그대로 둔다.'
      : maskNotice(masked);
    const i = out.findIndex((m) => m.role === 'system' && typeof m.content === 'string');
    if (i >= 0) out[i] = { ...out[i], content: out[i].content + note }; else out.unshift({ role: 'system', content: note.trim() });
  }
  return { messages: out, masked, restore: (t) => (values.length && typeof t === 'string' ? t.replace(SLOT_RE, (m, i) => (values[i - 1] !== undefined ? values[i - 1] : m)) : t), values };
}

/** JSON 답을 되돌릴 때 — 값의 따옴표·역슬래시가 JSON 을 깨지 않게 */
function restoreJson(text, values) {
  return typeof text === 'string' ? text.replace(SLOT_RE, (m, i) => (values[i - 1] !== undefined ? JSON.stringify(values[i - 1]).slice(1, -1) : m)) : text;
}

/** 외부 AI 앱에 주는 결과 — 글자 값만. 번호·주소·다음 쪽 표시는 그대로 둔다. */
const KEEP_KEY = /(^|_)(id|ids|url|link|href|cursor|version|at|date)$/i;
function maskDeep(v, key = '') {
  if (typeof v === 'string') return KEEP_KEY.test(key) ? v : maskPrecise(v).text;
  if (Array.isArray(v)) return v.map((x) => maskDeep(x, key));
  if (v && typeof v === 'object' && !(v instanceof Date)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, maskDeep(x, k)]));
  return v;
}
/** 가린 글을 그대로 되써서 원문의 값을 지우는 것을 막는다 — 쓰기 인자에 가림 표시가 있나 */
const hasMask = (v) => (typeof v === 'string' ? v.includes(MASK) : !!v && typeof v === 'object' && Object.values(v).some(hasMask));

module.exports = { maskPrecise, maskMessages, restoreJson, maskDeep, hasMask, RESTORE_PURPOSES, maskSecrets, maskAll, maskNotice, MASK };
