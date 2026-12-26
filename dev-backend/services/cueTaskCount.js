// Cue 업무 목록 — «몇 개를 부탁했나» 를 사용자 말에서 세는 순수 함수(AI·DB 0) · docs/CUSTOMER_AI_OUTCOME_PLAN.md 6-3
//   «7개 전부 업무로 만들어 줘» 에 카드가 1개만 나오고 아무 말이 없던 것(12-26 실측 4번 중 3번)을 막는다.
//   모델이 적어 낸 개수를 믿지 않고 먼저 말에서 센다. 말에 없을 때만 모델 값을 쓴다.
//   검사: scripts/check-cue-task-list.js
'use strict';

const WORDS = { 한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const N = '(\\d{1,2}|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)';
const NE = '(\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)';
const UNIT = '\\s*(?:개|가지|건)(?!월)';
const TASK = '(?:업무|할\\s*일|태스크)';
const toN = (s) => { const v = /^\d+$/.test(s) ? Number(s) : WORDS[String(s).toLowerCase()]; return v >= 1 && v <= 40 ? v : null; };
const START = '(?<![\\d~∼\\-–.가-힣])';
const PATTERNS = [
  new RegExp(`(?:빠진|나머지|남은)\\s*${N}${UNIT}`),
  new RegExp(`${START}${N}${UNIT}(?:를|을|다|의|로)?\\s*(?:전부|모두|다|각각)?\\s*(?:새\\s*)?${TASK}`),
  new RegExp(`${TASK}(?:를|을|로)?\\s*${N}${UNIT}`),
  new RegExp(`${START}${N}${UNIT}(?:를|을)?\\s*(?:전부|모두|다(?![가-힣])|그대로)`),
  new RegExp(`${TASK}\\s*(하나)(?![가-힣]*씩)`),
  new RegExp(`\\b${NE}\\s+(?:[a-z-]+\\s+)?(?:tasks?|to-?dos?)\\b`, 'i'),
  new RegExp(`\\ball\\s+(?:of\\s+)?(?:the\\s+|these\\s+|those\\s+)?${NE}\\b`, 'i'),
];
const VAGUE_AFTER = /^\s*(?:이상|정도|쯤|안팎|내외|이내|이하|중|(?:가|이)?\s*(?:있|남|밀|뿐|밖)|or\s+so|or\s+more)/;

/** 말에 적힌 개수 — «7개 전부», «업무 세 개», «5 tasks». 어림(5개 정도·3~5개)은 세지 않는다. */
function explicitCount(text) {
  const s = String(text || '');
  for (const re of PATTERNS) {
    const m = re.exec(s);
    if (!m) continue;
    const at = m.index + m[0].indexOf(m[1]) + m[1].length;
    if (VAGUE_AFTER.test(s.slice(at).replace(/^\s*(?:개|가지|건)/, ''))) return null;
    const v = toN(m[1]);
    if (v) return v;
  }
  return null;
}

/** 앞 답에 있던 맨 바깥 목록의 줄 수 — 번호(1부터 이어짐)가 먼저, 없으면 글머리. 목록이 둘 이상이면 모른다(null). */
function listedCount(answer) {
  if (String(answer || '').length >= 6000) return null;   // 잘린 답이면 세지 않는다 — 모자란 수에 맞추라고 시키게 된다
  const lines = String(answer || '').split(/\r?\n/);
  const nums = lines.map((l) => /^\s{0,1}(?:#{1,4}\s*)?(?:\*\*)?(\d{1,2})[.)]\s*\S/.exec(l)).filter(Boolean).map((m) => Number(m[1]));
  if (nums.length >= 2) return nums.every((v, i) => v === i + 1) && nums.length <= 40 ? nums.length : null;
  const bullets = lines.filter((l) => /^[-•*·]\s+\S/.test(l)).length;
  return nums.length === 0 && bullets >= 2 && bullets <= 40 ? bullets : null;
}

const CREATE = /만들|추가|등록|올려|담아|넣어|생성|\b(?:create|add|make|turn)\b/i;
const ASK_HOW = /어떻게|방법|할\s*수\s*있|되나요|되니|만들지\s*(?:마|말)|추가하지\s*(?:마|말)|\bhow\b|\bdon'?t\b/i;
const REFERS_ALL = /전부|모두|다\s*(?:업무|만들|추가|등록|올려|담아|넣어)|그대로|위\s*(?:에|의|목록|내용)|이대로|(?:이|그)것들|\b(?:all|these|those|them)\b/i;
const wantsCreate = (text) => CREATE.test(String(text || '')) && !ASK_HOW.test(String(text || ''));
const mentionsTask = (text) => new RegExp(`${TASK}|\\btasks?\\b|\\bto-?dos?\\b`, 'i').test(String(text || ''));

/** 부탁받은 개수 — 말에 적힌 수 → 이번 말에 나열한 줄 → «전부» 가 가리키는 앞 답의 목록. 모르면 null. */
function expectedCount(lastText, prevAnswer = '') {
  const ex = explicitCount(lastText);
  if (ex) return ex;
  const own = require('./aiTaskPlanner').countEnumeratedItems(lastText);
  if (own >= 2) return own <= 40 ? own : null;
  return REFERS_ALL.test(String(lastText || '')) ? listedCount(prevAnswer) : null;
}

// «전부 추가해 줘» — 저장된 초안을 그대로 올려도 되는 말인가. 아는 낱말을 다 지웠을 때 남는 것이 없어야 한다
//   («전부 추가하고 담당은 이디자» 처럼 다른 부탁이 섞이면 아니다 — 그건 AI 가 읽는다).
const KNOWN = [
  /\d{1,2}(?:개|가지|건)/g, /(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)(?:개|가지|건)/g,
  /만들어(?:주세요|줘요|줘|줄래|달라)?|추가(?:해주세요|해줘요|해줘|해줄래|해|)|등록(?:해주세요|해줘|해|)|올려(?:주세요|줘)|담아(?:주세요|줘)|넣어(?:주세요|줘)|생성해(?:주세요|줘)/g,
  /전부다|전부|모두|한번에|한꺼번에|그대로|이대로|싹다/g,
  /업무목록|할일목록|업무|할일|태스크|qtask|큐태스크|목록|초안|리스트|제안/g,
  /오케이|좋아요|좋아|그래요|그래|그럼|이제|네|넵|응|어|ok/g,
  /이것들|그것들|이거|그거|위에|위의|이|그|위|새/g, /에|로|를|을|은|는|의|다|도|좀/g,
];
const KNOWN_EN = /\b(?:ok|okay|yes|please|now|then|create|add|make|turn|all|of|the|these|those|them|it|this|list|tasks?|to-?dos?|into|as|to|my|draft|\d{1,2})\b/gi;
function isAddAll(text, draftCount) {
  const s = String(text || '').trim();
  if (!s || s.length > 60 || !CREATE.test(s) || ASK_HOW.test(s) || /[?？]/.test(s)) return false;
  let left;
  if (/[가-힣]/.test(s)) { left = s.toLowerCase().replace(/[\s.,!~'"«»()]/g, ''); for (const re of KNOWN) left = left.replace(re, ''); }
  else left = s.replace(KNOWN_EN, '').replace(/[\s.,!'"]/g, '');
  if (left) return false;
  const n = explicitCount(s) || (/(\d{1,2})\s*(?:개|가지|건)/.exec(s) || [])[1];
  return !n || Number(n) === Number(draftCount);
}

/** «빠진 3개를 담아 줘» — 모자란 카드의 [나머지 담기] 가 보내는 말 */
const isFillRest = (text) => /(?:빠진|나머지|남은)\s*\d{1,2}\s*개/.test(String(text || '')) || /\b(?:missing|remaining)\s+\d{1,2}\b/i.test(String(text || ''));

module.exports = { explicitCount, listedCount, expectedCount, wantsCreate, mentionsTask, isAddAll, isFillRest };
