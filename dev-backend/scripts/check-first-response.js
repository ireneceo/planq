// 통계 «첫 응답 중앙값» 손 검산 + 화면·PDF 글자 대조. DB·네트워크 없이 돈다(guard-invariants firstresponse).
//   사례와 기대값은 손으로 계산한 것(Fable calc 2026-12-26) — 코드에 맞춰 기대값을 바꾸지 않는다.
const fs = require('fs');
const path = require('path');
const { median, firstResponse } = require('../services/firstResponse');
const { durationText, TEXT } = require('../services/durationText');
const { firstResponseSub, T } = require('../services/statsPdfTemplates')._internal;

const bad = []; let n = 0;
const eq = (name, got, want) => { n += 1; const g = JSON.stringify(got); const w = JSON.stringify(want); if (g !== w) bad.push(`${name}: 나온 값 ${g} · 맞는 값 ${w}`); };

// ── 중앙값 ──
eq('M1 홀수', median([5, 10, 60]), 10);
eq('M2 짝수', median([5, 10, 20, 60]), 15);
eq('M3 빈 표본', median([]), null);
eq('M4 하나', median([7]), 7);
eq('M5 숫자 정렬', median([100, 1, 10, 2]), 6);

// percentile 은 stats.js 안(모델·DB 를 부른다) — 함수 글자만 떼어 돌린다
const STATS = fs.readFileSync(path.join(__dirname, '../services/stats.js'), 'utf8');
const src = (STATS.match(/function percentile\([\s\S]*?\n\}/) || [])[0];
if (!src) bad.push('stats.js 에서 percentile 을 찾지 못함');
else {
  const percentile = new Function(`${src}; return percentile;`)();
  let threw = false; try { percentile([1, 2, 3], 50); } catch { threw = true; }
  eq('M7 percentile(x, 50) 은 던진다', threw, true);
  eq('M8 P90', percentile([10, 20, 30, 40], 0.9), 40);
}
if (/percentile\([^()]*,\s*0?\.50?\s*\)/.test(STATS)) bad.push('stats.js: 중앙값을 percentile(…, 0.5) 로 낸다 — 짝수 표본이 틀린다, median() 을 쓴다');
eq('리드타임 중앙값이 median 을 쓴다', /const p50 = median\(leadtimes\)/.test(STATS), true);
eq('만든 시각은 createdOf 로만 읽는다(인스턴스의 .created_at 은 늘 undefined — 생성 0·리드타임 «—»)', STATS.split('const createdOf').map((x, i) => (i ? x.slice(x.indexOf(';')) : x)).join('').match(/\b[a-z]\.created_at\b/g), null);
const createdOf = new Function(`${(STATS.match(/const createdOf = [^\n]+/) || ['const createdOf = () => 0;'])[0]} return createdOf;`)();
eq('createdOf — raw 행 · 인스턴스 · 칸을 고른 인스턴스 · 없음', [createdOf({ created_at: 1 }), createdOf({ createdAt: 2 }), createdOf({ get: (k) => (k === 'created_at' ? 3 : undefined) }), createdOf({})], [1, 2, 3, null]);
eq('첫 응답이 firstResponse 를 쓴다', /return firstResponse\(msgs, \{/.test(STATS), true);
eq('나간 직원까지 조회한다', /BusinessMember\.unscoped\(\)\.findAll\(\{\s*where: \{ business_id: businessId, user_id/.test(STATS), true);

// ── 분류 — 분 단위. 1=현직 2=나간 직원(둘 다 humanIds) 9=Cue 50=고객 99=멤버 행 없는 옛 Cue ──
const T0 = Date.UTC(2026, 0, 5);
const at = (min) => new Date(T0 + min * 60000);
let seq = 0;
const row = (sender, min, x = {}) => ({ id: ++seq, conversation_id: 1, sender_id: sender, created_at: at(min), kind: 'text', is_ai: 0, is_internal: 0, ai_mode_used: null, ai_draft_approved: null, ai_draft_approved_by: null, ai_draft_approved_at: null, ...x });
const C = (m, x) => row(50, m, x); const H = (m, x) => row(1, m, x); const X = (m) => row(2, m);
const auto = (m) => row(9, m, { is_ai: 1, ai_mode_used: 'auto', ai_draft_approved: 1 });
const draft = (m, ok, by, when) => row(9, m, { is_ai: 1, ai_mode_used: 'draft', ai_draft_approved: ok, ai_draft_approved_by: by ?? null, ai_draft_approved_at: when == null ? null : at(when) });
const who = { humanIds: new Set([1, 2]), aiIds: new Set([9]) };
const run = (name, msgs, minutes, value, cue = 0, until) => {
  const r = firstResponse(msgs, { ...who, until });
  eq(name, [r.minutes.map((v) => Math.round(v * 1000) / 1000), r.median_minutes, r.samples, r.cue_answered], [minutes, value, minutes.length, cue]);
};
run('S1 연달아 온 줄은 하나', [C(0), C(2), H(10)], [10], 10);
run('S2 먼저 말한 것은 발신', [H(0), C(5), H(8), H(9), C(20), H(50)], [3, 30], 16.5);
run('S3 Cue 자동답은 사람 답이 아니다', [C(0), auto(1), H(4320)], [], null, 1);
run('S4 Cue 뒤 다시 물으면 새 기다림', [C(0), auto(1), C(5), H(65)], [60], 60, 1);
run('S5 대기 초안', [C(0), draft(1, null), H(30)], [30], 30);
run('S5 거절 초안', [C(0), draft(1, 0, 1, 2), H(30)], [30], 30);
run('S6a 승인 초안은 승인 시각', [C(0), draft(1, 1, 1, 45)], [45], 45);
run('S6b 승인보다 직접 답이 먼저', [C(0), draft(1, 1, 1, 50), H(20)], [20], 20);
run('S7 승인자 없는 승인', [C(0), draft(1, 1, null, 3), H(100)], [], null, 1);
run('S8a Cue 명의 인사는 답이 아니다', [C(0), row(9, 1), H(12)], [12], 12);
run('S8b Cue 명의 인사는 문의가 아니다', [row(9, 0), C(5), H(9)], [4], 4);
run('S9 옛 Cue 는 고객이 아니다', [row(99, 0, { is_ai: 1 }), C(10), H(25)], [15], 15);
run('S10 내부 메모', [C(0), H(5, { is_internal: 1 }), H(40)], [40], 40);
run('S11 카드', [C(0), H(15, { kind: 'card' })], [15], 15);
run('S12a 나간 직원은 고객이 아니다', [X(0), C(10), H(30)], [20], 20);
run('S12b 나간 직원의 답', [C(0), X(7)], [7], 7);
run('S13a 삭제한 문의', [C(0, { is_deleted: 1 }), H(6)], [6], 6);
run('S13b 삭제한 답', [C(0), H(6, { is_deleted: 1 }), H(50)], [6], 6);
run('S14a 발신자 없음', [row(null, 0), C(10), H(14)], [4], 4);
run('S14b 발신자 없음', [C(0), row(null, 3), H(9)], [9], 9);
run('S15 시스템 줄', [C(0), H(2, { kind: 'system' }), H(11)], [11], 11);
const conv = (id, ...ms) => ms.map((m) => ({ ...m, conversation_id: id }));
run('S16 방 넷', [...conv(1, C(0), H(5)), ...conv(2, C(0), H(60)), ...conv(3, C(0), H(10)), ...conv(4, C(0))], [5, 60, 10], 10);
run('S17 같은 시각은 번호순', [C(3), H(3)], [0], 0);
run('S18 기간 뒤에 승인', [C(0), draft(1, 1, 1, 500)], [], null, 0, T0 + 100 * 60000);
run('표본 0', [], [], null);
run('M6 반올림은 끝에서 한 번', [...conv(1, C(0), H(10 / 60)), ...conv(2, C(0), H(25 / 60))], [0.167, 0.417], 0.3);

// ── 표기: 화면(duration.ts + insights.json) = PDF(durationText) ──
const FE = path.join(__dirname, '../../dev-frontend');
const ts = require(path.join(FE, 'node_modules/typescript'));
const mod = { exports: {} };
new Function('module', 'exports', ts.transpileModule(fs.readFileSync(path.join(FE, 'src/pages/Insights/duration.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(mod, mod.exports);
const HAND = { ko: [[null, '—'], [0, '1분 미만'], [0.4, '1분 미만'], [15, '15분'], [59.6, '1시간'], [119.7, '2시간'], [125, '2시간 5분'], [1439.7, '1일'], [1981.8, '1일 9시간']],
  en: [[null, '—'], [0.4, 'under 1 min'], [15, '15 min'], [59.6, '1 hr'], [119.7, '2 hr'], [125, '2 hr 5 min'], [1439.7, '1 d'], [1981.8, '1 d 9 hr']] };
for (const lang of ['ko', 'en']) {
  const dict = JSON.parse(fs.readFileSync(path.join(FE, `public/locales/${lang}/insights.json`), 'utf8'));
  const fill = (s, v) => s
    .replace(/\{\{(\w+), plural\(one: ([^;]*); other: ([^)]*)\)\}\}/g, (_, k, one, other) => (v[k] === 1 ? one : other))
    .replace(/\{\{(\w+)\}\}/g, (_, k) => v[k]);
  const t = (key, v = {}) => fill(key.split('.').reduce((o, k) => o[k], dict), v);
  eq(`${lang} 시간 문구`, dict.duration, TEXT[lang]);
  for (const [min, want] of HAND[lang]) {
    eq(`${lang} 화면 ${min}분`, mod.exports.fmtDuration(min, t), want);
    eq(`${lang} PDF ${min}분`, durationText(min, lang), want);
  }
  for (let m = 0; m <= 4400; m += 0.7) if (mod.exports.fmtDuration(m, t) !== durationText(m, lang)) { bad.push(`${lang} ${m}분: 화면과 PDF 가 다르다`); break; }
  const K = 'overview.kpi.firstResponse';
  for (const [s, c] of [[0, 0], [1, 0], [3, 2], [0, 4]]) {
    const screen = (s ? t(`${K}Samples`, { n: s }) : t(`${K}Empty`)) + (c ? ` · ${t(`${K}CueExcluded`, { c })}` : '');
    eq(`${lang} 설명 줄 ${s}/${c}`, firstResponseSub({ samples: s, cue_answered: c }, T[lang]), screen);
  }
}

if (bad.length) { console.error(bad.join('\n')); console.error(`✗ 첫 응답 검산 ${bad.length}건 틀림`); process.exit(1); }
console.log(`✓ 첫 응답 검산 ${n}건 일치`);
