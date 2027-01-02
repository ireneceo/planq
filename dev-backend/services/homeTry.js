// cronalive-exempt: 공개 홈 체험 칸 — 워크스페이스가 없다
// 한국어 홈 «직접 눌러 보는 칸» — 가입하지 않은 사람이 붙여 넣은 부탁을 할 일로 바꿔 보여 준다 (docs/HOME_TRY_DESIGN.md)
//   ★ 적은 글은 우리 쪽 어디에도 남기지 않는다 — DB·로그·오류 기록·AI 장부. 이 파일은 글을 console 에 넘기지 않는다.
//   ★ 새는 곳을 막는 짝: security.js HOME_TRY_PATH(패턴 검사가 앞 50자를 로그에 남김) · errorHandler(깨진 JSON 조각) · llm.js sensitive(제공사 오류 본문).
//   ★ 상한 셋: IP(라우트) · 하루/시간 금액(여기) · 플랫폼 1차 한도(llm tier background). 넘으면 닫힌 쪽(예시)으로 — 장부를 못 읽어도 닫는다.
const { sequelize } = require('../config/database');
const { costOf } = require('./llmPricing');
const { modelFor } = require('./llm');
const { todayInTz } = require('../utils/datetime');
const cfg = require('../config/homeTry.json');

const PURPOSE = 'home_try';
const MAX_CHARS = 500;
const MAX_TASKS = 5;
const MAX_CONCURRENT = 3;
const RESERVE_USD = 0.001;   // 한 번 부를 때 넉넉한 몫 — 끊긴 호출은 장부에 안 남지만 과금될 수 있다
const HOURS_SHARE = 6;       // 한 시간에 하루 몫의 1/6 까지만 — 몰아치기 한 번이 하루를 다 태우지 않게
const TZ = 'Asia/Seoul';
const MASK = '[가림]';

function dailyLimit() {
  const n = Number(process.env.HOME_TRY_DAILY_USD);
  return process.env.HOME_TRY_DAILY_USD !== undefined && process.env.HOME_TRY_DAILY_USD !== '' && Number.isFinite(n) && n >= 0 ? n : 0.3;
}

function isOpen(now = Date.now()) {
  if (process.env.NODE_ENV !== 'production') return true;
  const at = Date.parse(cfg.openAt || '');
  return Number.isFinite(at) && now >= at;
}

// ─── 가림 — 순서가 뜻이다(긴 번호부터) ───
//   번호 사이 기호는 한 벌(SEP) — 식마다 따로 적었더니 가운뎃점·긴 줄표 전화번호가 그대로 나갔다(Fable 2026-12-31 FAIL).
const SEP = '[\\s\\-‐-―−~_./·ㆍᆞ‧∙•・()]';
const re = (src, flags = 'g') => new RegExp(src.replace(/SEP/g, SEP), flags);
const SHAPES = [
  re('\\b(?:sk-[\\w-]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{12,}|xox[baprs]-[\\w-]{10,}|ey[\\w-]{10,}\\.[\\w-]{10,}\\.[\\w-]{5,})'),   // 키 모양
  re('[^\\s@<>()\\[\\],;:"]+@[^\\s@<>()\\[\\],;:"]+\\.[^\\s@<>()\\[\\],;:"]{2,}'),                                   // 이메일(한글 도메인 포함)
  re('(?<!\\d)\\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\\d|3[01])SEP{0,3}\\d(?:\\d{6}(?!\\d)|[\\d*●xX]{0,5}[*●xX]+)'),       // 주민·외국인등록번호(뒷자리를 별표로 가린 것도)
  re('(?<!\\d)(?:\\+?82SEP{0,3}0?|0)(?:1[016789]|2|[3-6][1-5]|[78]0|50\\d)SEP{0,3}\\d{3,4}SEP{0,3}\\d{4}(?!\\d)'),           // 휴대폰·지역번호·070·080·050x·+82
  re('(?<![\\d,.])1[568]\\d{2}SEP?\\d{4}(?!\\d|\\s*(?:원|만|개|px|x|×))'),                                             // 15xx·16xx·18xx 대표번호
  re('\\+\\d(?:SEP{0,2}\\d){8,14}(?!\\d)'),                                                                          // 해외 전화
  re('(?<!\\d)\\d(?:[ -]?\\d){12,18}(?!\\d)'),                                                                      // 카드 같은 긴 번호
];
// 줄표로 끊은 번호는 숫자가 10개 이상일 때만(계좌·사업자번호) — 날짜(2027-01-15)는 8개라 남는다
const DASHED = /(?<!\d)\d{2,8}(?:[-‐-―−]\d{1,8}){2,4}(?!\d)/g;
function maskPersonal(text) {
  const clean = String(text).normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, '');   // 안 보이는 글자로 끊은 번호도
  return SHAPES.reduce((s, r) => s.replace(r, MASK), clean).replace(DASHED, (m) => (m.replace(/\D/g, '').length >= 10 ? MASK : m));
}

// ─── 하루·시간 금액 ───
const hour = { key: '', usd: 0 };
let extra = { day: '', usd: 0 };   // 장부에 안 남은 몫(끊긴 호출)
let running = 0;
function spendBuckets() {
  const iso = new Date().toISOString();
  if (hour.key !== iso.slice(0, 13)) { hour.key = iso.slice(0, 13); hour.usd = 0; }
  if (extra.day !== iso.slice(0, 10)) extra = { day: iso.slice(0, 10), usd: 0 };
  return iso.slice(0, 10);
}
async function overBudget() {
  const day = spendBuckets();
  const limit = dailyLimit();
  if (hour.usd + Math.max(running, 1) * RESERVE_USD > Math.max(limit / HOURS_SHARE, RESERVE_USD) || limit < RESERVE_USD) return true;
  try {
    // 개발은 용도@시험이름 으로도 적힌다 — 앞 이름으로 더한다
    const [rows] = await sequelize.query(
      "SELECT COALESCE(SUM(cost_usd),0) AS total FROM ai_usage_daily WHERE usage_date = ? AND SUBSTRING_INDEX(purpose, '@', 1) = ?",
      { replacements: [day, PURPOSE] },
    );
    return Number(rows[0].total) + extra.usd + Math.max(running, 1) * RESERVE_USD > limit;
  } catch { console.warn('[homeTry] 장부 읽기 실패 — 예시로 답한다'); return true; }
}

const cleanTitle = (s) => s.split(MASK).join(' ').replace(/\s+/g, ' ').trim().slice(0, 60);

/** AI 를 부른다 → { tasks } | { example:true, reason } */
async function run(text, today) {
  if (running >= MAX_CONCURRENT) return { example: true, reason: 'busy' };
  running += 1;   // 첫 await 전에 잡는다 — 동시에 들어온 것이 같이 통과하지 않게
  try {
    if (await overBudget()) return { example: true, reason: 'limit' };
    const r = await require('./taskPaste').readRequests({ text: maskPersonal(text), todayLocal: today, language: 'ko', ctx: { platform: true }, purpose: PURPOSE });
    spendBuckets();
    if (r.failed) {
      if (!r.blocked) { extra.usd += RESERVE_USD; hour.usd += RESERVE_USD; }
      return { example: true, reason: r.blocked ? 'limit' : 'busy' };
    }
    hour.usd += costOf(modelFor(PURPOSE), r.input_tokens, 0, r.output_tokens, { cacheWriteTokens: r.cache_write_tokens });
    // 밖으로 나가는 칸은 셋 — 원문 조각(source_excerpt)은 싣지 않는다
    const tasks = r.items.slice(0, MAX_TASKS).map((t) => ({ title: cleanTitle(t.title), due_date: t.due_offset_days === null ? null : t.due, due_in: t.due_offset_days })).filter((t) => t.title);
    return { tasks };
  } finally { running -= 1; }
}

// 우리가 써 둔 예시 글 3개만 하루 한 번 실제로 돌려 기억한다 — 방문자가 적은 글은 기억하지 않는다
const EXAMPLES = new Set(cfg.examples.map((e) => e.text).filter(Boolean));
const cache = new Map();   // 예시 글 → { today, result:Promise }
async function tryText(text) {
  const today = todayInTz(TZ);
  if (!EXAMPLES.has(text)) return run(text, today);
  const hit = cache.get(text);
  if (hit && hit.today === today) return hit.result;
  const entry = { today, result: run(text, today) };
  cache.set(text, entry);
  const drop = () => { if (cache.get(text) === entry) cache.delete(text); };
  try { const res = await entry.result; if (res.example || !res.tasks.length) drop(); return res; } catch (e) { drop(); throw e; }
}

module.exports = { tryText, isOpen, maskPersonal, overBudget, MAX_CHARS, MASK, PURPOSE, _state: { hour, cache } };
