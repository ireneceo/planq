// 마음 날씨 — 날씨·말·이유·도시 목록 (자료 data/mind-weather/*.json · docs/MIND_WEATHER_DESIGN.md 7절)
//   새 언어 = words.<언어>.json 을 더하고 ready:true — 여기에 언어 이름으로 가르는 줄을 두지 않는다.
//   ★ 조사 값(valence·arousal)·칸(box)·원 단어·출처 번호는 이 파일 밖으로 나가지 않는다. 내보낼 칸만 골라 싣는다.
'use strict';
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', '..', 'data', 'mind-weather');
const read = (f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));

const { weathers, version: weatherVersion } = read('weathers.json');
const WEATHERS = new Set(weathers.map((w) => w.id));
const LANGS = new Map();
const WORDS = new Map();   // 모든 언어의 말 — 지난 기록을 다른 언어로 볼 때 원래 말을 찾는다
for (const f of fs.readdirSync(DIR)) {
  const m = f.match(/^words\.([a-z]{2}(?:-[A-Za-z]+)?)\.json$/);
  if (!m) continue;
  const d = read(f);
  LANGS.set(m[1], d);
  for (const w of d.words) WORDS.set(w.id, { ...w, lang: m[1] });
}
// «무엇 때문일까요?» — 번호만 저장한다. 글자는 화면 번역 파일
const REASONS = ['reason.work', 'reason.people', 'reason.body', 'reason.home', 'reason.money', 'reason.just'];
const CITIES = new Map(read('cities.json').cities.map((c) => [c.key, c]));

const isReady = (lang) => !!(LANGS.get(lang) && LANGS.get(lang).ready === true);
const versionOf = (lang) => `w${weatherVersion}.${lang}${LANGS.get(lang).version}`;

/** 화면이 쓰는 목록 — ready 인 언어만. 뺀 말(hidden)은 고를 수 없으니 싣지 않는다. */
function publicCatalog(lang) {
  const d = LANGS.get(lang);
  return {
    lang, version: versionOf(lang), reasons: REASONS,
    weathers: weathers.map((w) => ({ id: w.id, name: d.weatherNames[w.id], bg: w.bg, fg: w.fg })),
    words: d.words.filter((w) => !w.hidden).map((w) => ({ id: w.id, label: w.label, weather: w.weather })),
  };
}

const isWeather = (id) => WEATHERS.has(id);
const isReason = (id) => REASONS.includes(id);
/** 지금 이 언어로 고를 수 있는 말인가 */
const isPickable = (id, lang) => { const w = WORDS.get(id); return !!w && w.lang === lang && !w.hidden; };

/** 지금 목록에 없는 말(다른 언어로 골랐거나 뺀 말)의 글자 — 원래 말 그대로 + 이 언어의 짧은 뜻(자료에 있을 때만). */
function extraWords(ids, lang) {
  const out = {};
  for (const id of new Set(ids)) {
    const w = WORDS.get(id);
    if (!w || isPickable(id, lang)) continue;
    out[id] = { label: w.label, lang: w.lang, ...(w.gloss && w.gloss[lang] ? { gloss: w.gloss[lang] } : {}) };
  }
  return out;
}

const cityOf = (key) => CITIES.get(key) || null;
function publicCities(lang) {
  return [...CITIES.values()].map((c) => ({ key: c.key, name: c.names[lang] || c.names.en, country: c.country }));
}

module.exports = { isReady, versionOf, publicCatalog, isWeather, isReason, isPickable, extraWords, cityOf, publicCities, REASONS };
