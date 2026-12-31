// 마음 날씨 말 목록 검사 — 화면의 말이 전부 조사 목록 안에 있고, 칸이 조사 값과 맞는가 (docs/MIND_WEATHER_DESIGN.md 7절)
//   Irene 2026-12-30: «말을 고르는 건 무조건 이론을 따를 수 있게 그대로 사용해» — 말을 짓거나 옮기면 여기서 실패한다.
//   DB·서버 없이 돈다:  node scripts/check-mind-weather-words.js   (--selftest = 고장을 넣어 검사기가 잡는지)
'use strict';
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'data', 'mind-weather');
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');
const MID = 4;   // 7점 척도의 가운데
// 조사 값은 «기운↓ 불쾌» 인데 원본이 «가운데» 로 따로 둔 다섯 말 — 이 다섯만 예외
const MIDDLE_ONLY = new Set(['덤덤하다', '무덤덤하다', '담담하다', '시원섭섭하다', '싱숭생숭하다']);
// 2005 목록 밖에서 허용하는 말은 이것 하나, 한국어에만
const EXTRA = { 지치다: { source: 'lee_ko_2013', valence: -0.58, arousal: 0.66, box: 'low_unpleasant' } };

function loadNorms() {
  const out = new Map();
  for (const line of read('emotion-words-2005.csv').replace(/^\uFEFF/, '').split(/\r?\n/).slice(1)) {
    if (!line.trim()) continue;
    const c = line.split(',');
    out.set(c[0].replace(/\*$/, ''), { valence: Number(c[3]), arousal: Number(c[4]) });   // 끝의 * 는 원자료 표시
  }
  return out;
}
const boxOf = (v, a, mid = MID) => `${a >= mid ? 'high' : 'low'}_${v >= mid ? 'pleasant' : 'unpleasant'}`;

// 끝만 바꾼 말인가 — 어간 글자마다 첫소리가 같고, 끝 두 글자 앞은 글자까지 같아야 한다(기쁘다→기뻐요 · 약오르다→약올라요 · 띄어쓰기 무시)
const LABEL_AS_GIVEN = { 맘놓다: '마음 놓여요' };   // 원본(mind-weather.md)이 본말로 적은 하나
const cho = (ch) => Math.floor((ch.charCodeAt(0) - 0xac00) / 588);
function sameStem(label, base) {
  if (LABEL_AS_GIVEN[base]) return label === LABEL_AS_GIVEN[base];
  const l = [...label.replace(/ /g, '')]; const stem = [...base.slice(0, -1)];
  return stem.every((ch, i) => l[i] && cho(l[i]) === cho(ch) && (i >= stem.length - 2 || l[i] === ch));
}

function hexL(h) {
  const f = (x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [1, 3, 5].map((i) => f(parseInt(h.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => { const [x, y] = [hexL(a), hexL(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

function checkKo(weathers, ko, norms) {
  const bad = [];
  const box = new Map(weathers.weathers.map((w) => [w.id, w.box]));
  if (box.size !== 13) bad.push(`날씨가 13개가 아님(${box.size})`);
  for (const w of weathers.weathers) {
    if (!ko.weatherNames[w.id]) bad.push(`${w.id}: 이름 없음`);
    if (contrast(w.bg, w.fg) < 4.5) bad.push(`${w.id}: 대비 ${contrast(w.bg, w.fg).toFixed(2)} < 4.5`);
    if (!ko.words.some((x) => x.weather === w.id && !x.hidden)) bad.push(`${w.id}: 말이 하나도 없음`);
  }
  const ids = new Set(); const labels = new Set();
  for (const w of ko.words) {
    if (!/^ko\.w\d{3}$/.test(w.id) || ids.has(w.id)) bad.push(`${w.label}: 번호가 겹치거나 모양이 틀림(${w.id})`);
    if (labels.has(w.label)) bad.push(`${w.label}: 같은 말이 두 번`);
    ids.add(w.id); labels.add(w.label);
    if (!ko.sources[w.source]) bad.push(`${w.label}: 출처 없음`);
    if (!box.has(w.weather)) { bad.push(`${w.label}: 없는 날씨 ${w.weather}`); continue; }
    if (!sameStem(w.label, w.base)) bad.push(`${w.label}: 원 단어 «${w.base}» 와 다른 말`);
    const extra = EXTRA[w.base];
    if (extra) {
      if (w.source !== extra.source || w.valence !== extra.valence || w.arousal !== extra.arousal || box.get(w.weather) !== extra.box) bad.push(`${w.label}: 2013 값·출처·칸이 다름`);
      continue;
    }
    const n = norms.get(w.base);
    if (!n) { bad.push(`${w.label}: «${w.base}» 는 2005 목록에 없음`); continue; }
    if (w.source !== 'park_min_2005') bad.push(`${w.label}: 출처가 2005 가 아님`);
    if (n.valence !== w.valence || n.arousal !== w.arousal) bad.push(`${w.label}: 값이 원자료와 다름(${w.valence}/${w.arousal} ≠ ${n.valence}/${n.arousal})`);
    const want = MIDDLE_ONLY.has(w.base) ? 'middle' : boxOf(n.valence, n.arousal);
    if (box.get(w.weather) !== want) bad.push(`${w.label}: 칸이 값과 다름(${box.get(w.weather)} ≠ ${want})`);
  }
  return bad;
}

// 다른 언어 — 그 언어의 조사표에서만 고른다. 새 언어는 여기 한 줄(자료 파일·가운데 값·가운데 칸으로 둔 말).
const OTHER = {
  en: { source: 'glasgow_2019', file: 'glasgow-norms-2019.csv', size: 5553, mid: 5, middle: new Set(['neutral', 'indifferent', 'ordinary', 'blank']) },
};
function loadOther(cfg) {
  const out = new Map();
  for (const line of read(cfg.file).split('\n').slice(1)) {
    const m = line.match(/^"(.+)",([\d.]+),([\d.]+)$/);
    if (m) out.set(m[1], { valence: Number(m[2]), arousal: Number(m[3]) });
  }
  return out;
}
function checkOther(weathers, j, norms, cfg) {
  const bad = []; const ids = new Set();
  const box = new Map(weathers.weathers.map((w) => [w.id, w.box]));
  for (const s of Object.keys(j.sources)) if (s !== cfg.source) bad.push(`${j.lang}: 다른 연구를 근거로 적음(${s})`);
  for (const id of box.keys()) if (!j.weatherNames[id]) bad.push(`${j.lang}: ${id} 이름 없음`);
  for (const w of j.words) {
    const n = norms.get(w.base);
    if (!w.id.startsWith(`${j.lang}.w`) || ids.has(w.id)) bad.push(`${j.lang} ${w.label}: 번호가 틀리거나 겹침`);
    ids.add(w.id);
    if (w.label.toLowerCase() !== w.base.split(' (')[0].toLowerCase()) bad.push(`${j.lang} ${w.label}: 원 단어 «${w.base}» 와 다른 말`);
    if (!n) { bad.push(`${j.lang} ${w.label}: 조사표에 없음`); continue; }
    if (w.source !== cfg.source || n.valence !== w.valence || n.arousal !== w.arousal) bad.push(`${j.lang} ${w.label}: 값·출처가 조사표와 다름`);
    const want = cfg.middle.has(w.base) ? 'middle' : boxOf(n.valence, n.arousal, cfg.mid);
    if (box.get(w.weather) !== want) bad.push(`${j.lang} ${w.label}: 칸이 값과 다름(${box.get(w.weather)} ≠ ${want})`);
  }
  return bad;
}

function main() {
  const weathers = JSON.parse(read('weathers.json'));
  const ko = JSON.parse(read('words.ko.json'));
  const norms = loadNorms();
  if (norms.size !== 434) { console.error(`✗ 원자료가 434개가 아님(${norms.size})`); process.exit(1); }

  if (process.argv.includes('--selftest')) {
    const clone = (o) => JSON.parse(JSON.stringify(o));
    const cases = {
      '없는 말': (k) => { k.words[0].base = '신바람나다'; },
      '값 바꿈': (k) => { k.words[1].valence = 6.5; },
      '다른 칸': (k) => { k.words[0].weather = 'weather.fog'; },
      '번호 겹침': (k) => { k.words[2].id = k.words[1].id; },
      '말 바꿈': (k) => { k.words[3].label = '최고예요'; },
      '비슷한 말로 바꿈': (k) => { k.words[0].label = '신기해요'; },
      '지치다 출처': (k) => { k.words.find((w) => w.base === '지치다').source = 'park_min_2005'; },
    };
    let miss = 0;
    for (const [name, brk] of Object.entries(cases)) {
      const k = clone(ko); brk(k);
      const hit = checkKo(weathers, k, norms).length > 0;
      console.log(`${hit ? '✓' : '✗ 못 잡음'} ${name}`);
      if (!hit) miss += 1;
    }
    const en = clone(JSON.parse(read('words.en.json'))); en.words[0].weather = 'weather.fog'; en.words[1].base = 'cosmopolitan'; en.sources.park_min_2005 = {};
    const n = checkOther(weathers, en, loadOther(OTHER.en), OTHER.en).length;
    console.log(`${n >= 4 ? '✓' : '✗ 못 잡음'} 영어: 다른 칸·없는 말·한국어 연구 섞임(${n}건)`);
    if (n < 4) miss += 1;
    process.exit(miss ? 1 : 0);
  }

  const bad = checkKo(weathers, ko, norms);
  const extraLine = [];
  for (const f of fs.readdirSync(DIR)) {
    const lang = (f.match(/^words\.([a-z-]+)\.json$/i) || [])[1];
    if (!lang || lang === 'ko') continue;
    const cfg = OTHER[lang];
    if (!cfg) { bad.push(`${f}: 이 언어의 조사표가 검사에 등록되지 않음`); continue; }
    const j = JSON.parse(read(f)); const on = loadOther(cfg);
    if (on.size !== cfg.size) bad.push(`${lang}: 조사표 행 수 ${on.size} ≠ ${cfg.size}`);
    bad.push(...checkOther(weathers, j, on, cfg));
    extraLine.push(`${lang} ${j.words.length}개(${j.ready ? '켜짐' : '꺼짐'})`);
  }
  if (bad.length) { bad.forEach((b) => console.error(`✗ ${b}`)); process.exit(1); }
  console.log(`✓ 마음 날씨 말 목록 — 날씨 ${weathers.weathers.length} · 말 ${ko.words.length}(2005 ${ko.words.length - 1} + 지치다) · ${extraLine.join(' · ')} · 어긋남 0`);
}
main();
