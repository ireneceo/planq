// Cue 답에 내부 이름이 새지 않나 — 순수 함수 검사(LLM·DB 쓰기 0). 가드 cueoutput 이 같이 돌린다.
//   node dev-backend/scripts/check-cue-output-guard.js
//   이름 전부 × 꾸밈 × ko/en × 조각 1~7자로 «흘린 글» 과 «최종 글» 을 둘 다 본다.
'use strict';
process.chdir(require('path').join(__dirname, '..'));
const G = require('../services/cueOutputGuard');
const T = require('../services/cue_tools');
const Q = require('../services/cueQuestionAnalysis');
const H = require('../services/cueHistory');
const P = require('../services/cuePrompts');

let n = 0; const bad = [];
const ok = (name, cond, got) => { n += 1; if (!cond) bad.push(`${name}${got === undefined ? '' : ` → ${JSON.stringify(got).slice(0, 220)}`}`); };

/** routes/cue.js 와 같은 길: 모델 조각 → 내부 이름 → 꼬리표 → 화면 */
function streamed(guard, text, size) {
  let out = ''; const seen = [];
  const hold = Q.createTagHoldback((t) => { out += t; seen.push(out); });
  const s = guard.stream((t) => hold.push(t));
  for (let k = 0; k < text.length; k += size) s.push(text.slice(k, k + size));
  s.push('\n'); // 끝 꼬리까지 내보내 본다
  return out;
}

const { tools, fields, shown } = G.knownNames();
ok('도구 이름을 레지스트리에서 읽었다', tools.size >= 80 && fields.size >= 50, [tools.size, fields.size]);

const FORMS = [
  (x) => `그림 PDF 는 ${x} 로 변환이 안 돼요.`, (x) => `이건 \`${x}\` 로 해요.`, (x) => `${x}() 를 불러요`, (x) => `안 돼요 (${x}). 다시 해 주세요`,
  (x) => `functions.${x}를 써요`, (x) => `${x.replace(/_/g, '\\_')}을 써요`, (x) => `**${x}** 카드예요`, (x) => `Use ${x}, then retry.`, (x) => `이름은 ${x}`,
  (x) => `\`\`\`\n${x}\n\`\`\`\n끝`, (x) => `search_all/${x}`, (x) => `${x}(title, x)`, (x) => `(\`${x}\`)`, (x) => `${x}.\n다음`,
];
const names = [...tools];
for (const lang of ['ko', 'en']) for (const name of names) for (const [fi, form] of FORMS.entries()) {
  const text = form(name);
  const g = G.createGuard({ allowText: lang === 'ko' ? '이 파일을 문서로 만들어 줘' : 'Turn this into a doc', lang });
  const leak = (s) => s.replace(/\\/g, '').includes(name);
  const c = g.clean(text);
  ok(`최종 ${lang} ${name} #${fi}`, !leak(c), c);
  for (let size = 1; size <= 7; size += 2) { const s = streamed(g, `${text} [[cue:topic=x;intent=y;ok=1]]`, size); ok(`흘림 ${lang} ${name} #${fi}/${size}`, !leak(s) && !s.includes('[['), s); }
}

// 신고된 문장 — 뜻이 남아 있어야 한다
const said = G.cleanText('텍스트가 없는 그림 PDF 는 convert_file_to_document 로 변환이 안 되게 되어 있어요.', '이 메일에 첨부된 계약서를 문서로 만들어 줘');
ok('신고 문장', said === '텍스트가 없는 그림 PDF 는 «파일을 문서로 옮기기» 로 변환이 안 되게 되어 있어요.', said);

// 도구가 돌려준 코드 — 목록을 따로 적지 않아도 막힌다
{
  const g = G.createGuard({ allowText: '계약서 문서로', lang: 'ko' });
  g.noteToolResult({ ok: false, error: { code: 'VALIDATION_ERROR', message: 'brand_new_code_x', hint: 'Use create_document' }, file: { reason: 'scan_or_empty' } });
  for (const c of ['VALIDATION_ERROR', 'brand_new_code_x', 'scan_or_empty', 'due_date']) {
    const t = `못 읽었어요 (${c}). 이유는 ${c} 예요. \`${c}\``;
    ok(`코드 ${c}`, !g.clean(t).includes(c), g.clean(t));
    for (const z of [1, 3, 6]) ok(`코드 흘림 ${c}/${z}`, !streamed(g, t, z).includes(c), streamed(g, t, z));
  }
  ok('괄호째 지움', g.clean('못 읽었어요 (scan_or_empty).') === '못 읽었어요.', g.clean('못 읽었어요 (scan_or_empty).'));
}

// 그대로 둬야 하는 것 — 글자 하나도 안 바뀐다(흘린 글도)
const KEEP = [
  ['my_table_name 뭐야', '`my_table_name` 은 표 이름이고 report_final.pdf 에 있어요.'],
  ['create_task 가 뭐야?', 'create_task 는 업무를 만드는 이름이에요. `create_task()` 처럼 써요.'],
  ['주소 알려줘', 'https://ex.com/api/create_task?due_date=1 를 여세요. create_task.pdf 도 있어요.'],
  ['SQL 로 업무 테이블 예시 코드 줘', '```sql\nSELECT due_date, project_id FROM t;\n```\ndue_date 는 마감이에요.'],
  ['파이썬 함수 코드 짜줘', '```python\ndef create_task(title):\n  pass\n```\ncreate_task 를 부르면 돼요.'],
  ['설명해 줘', '일반 문장이에요 (괄호도 있고) **굵게** 1) 2) a_b snake_case_word 😀'],
];
for (const [q, a] of KEEP) {
  ok(`유지: ${q}`, G.cleanText(a, q) === a, G.cleanText(a, q));
  for (let z = 1; z <= 7; z += 1) { const s = streamed(G.createGuard({ allowText: q, lang: G.langOf(q) }), a, z); ok(`유지 흘림 ${z}: ${q}`, s.trim() === a, s); }
}
{
  const g = G.createGuard({ allowText: '이 파일 설명해 줘', fileText: 'def create_task(): ...' });
  ok('붙인 파일에 있던 이름은 유지', g.clean('create_task 함수예요') === 'create_task 함수예요');
  const g2 = G.createGuard({ allowText: '파일 읽어 줘' }); g2.noteToolResult({ ok: true, content: 'assign_task 를 부른다' });
  ok('읽은 파일에 있던 이름은 유지', g2.clean('assign_task 예요') === 'assign_task 예요');
}

// 질문의 언어 — 한글 파일·사람 이름이 섞인 영어는 영어, 영어 낱말이 섞인 한국어는 한국어(2027-01-02)
const REPORTED = 'Turn the attached file «홈페이지 유지보수 계약서_스캔.pdf» in this email into a document I can get signed.';
const LANGS = {
  en: [REPORTED, 'What is 박개발 working on this week?', 'Assign it to 김유나', 'Assign this task to 김지은', 'Summarize 홈페이지 유지보수 계약서.pdf for me please', 'Translate «안녕하세요» into English',
    'Who is the owner of the 홈페이지 리뉴얼 project?', 'Please send the 견적서 to 최고객 by Friday', "Don't move 이디자's tasks to the next week", 'What are my tasks today?', 'Is there any mail from 브랜드 파트너스?',
    'Create a task for 박개발 to review the contract', 'Summarize "3분기 보고서" please'],
  ko: ['SQL 쿼리 짜줘', '«Turn this file into a document» 번역해줘', 'What is the plan 이 문장 번역해줘', 'API 연동은 어떻게 해?', 'PlanQ 에서 Google Calendar 연결하는 법 알려줘', 'Create 버튼 문구', 'report_final.pdf 요약해줘',
    '이번 주 할 일 뭐야', 'Website renewal project 진행 상황 어때', '계약서.pdf', 'Notion 에서 옮기는 방법', 'the 와 a 의 차이', '12', '',
    'Show 이디자 tasks', 'Find 견적서'],   // 마지막 둘은 너무 짧아 «Create 버튼 문구» 와 가를 수 없다 — ko 로 둔다
};
const { englishAnswerMessages } = require('../services/cueHelpHints');
for (const [want, list] of Object.entries(LANGS)) for (const q of list) {
  ok(`언어 ${want}: ${q}`, G.langOf(q) === want, G.langOf(q));
  ok(`영어 답 지시 = 같은 판정: ${q}`, englishAnswerMessages(q).length === (want === 'en' ? 1 : 0));
}
ok('영어 질문이면 이름표도 영어', G.cleanText('I can use convert_file_to_document here.', REPORTED).includes('Turn a file into a document'));

// 저장된 지난 답 · 다음 턴 문맥
ok('지난 답', !H.serializeTurn({ id: 1, q: '문서로', a: 'convert_file_to_document 로 안 돼요', created_at: new Date() }).a.includes('convert_file'));
const ha = P.historyAnswer({ q: '업무 만들어', a: 'create_task 카드예요', actions: [{ tool: 'create_task', entity_type: 'task', entity_id: 12, title: 'A' }] });
ok('다음 턴 문맥', !ha.includes('create_task') && ha.includes('#12') && ha.includes('업무 추가'), ha);
ok('도구 지시문에 규칙', T.toolRulesText().includes(G.NO_INTERNAL_NAMES_RULE));
for (const x of shown) ok(`설명에 적힌 ${x}`, !G.cleanText(`지금은 ${x} 라서 안 돼요`, '왜 안 돼').includes(x));

// 이름표 — Cue 가 부르는 도구마다 ko/en, 쓰기 도구는 화면 카드 이름·칸 이름·고르는 값까지
for (const l of ['ko', 'en']) {
  const loc = (f) => JSON.parse(require('fs').readFileSync(`../dev-frontend/public/locales/${l}/${f}.json`, 'utf8'));
  const qh = loc('common').qhelper; const ag = loc('cueagent').tool;
  for (const s of T.TOOL_SCHEMAS) {
    const { name } = s.function; const mine = G.LABELS[name]?.[l === 'en' ? 1 : 0];
    ok(`이름표 ${l} ${name}`, !!mine);
    const write = T.WRITE_TOOLS.has(name);
    if (!write && !T.HIGH_TOOLS.has(name)) continue;
    ok(`카드 이름 ${l} ${name}`, qh.tool[name] && qh.tool[name] === mine, [qh.tool[name], mine]);
    if (!write) continue;
    ok(`승인 카드 이름 ${l} ${name}`, !!ag[name]);
    for (const [k, d] of Object.entries(s.function.parameters.properties)) {
      ok(`칸 이름 ${l} ${name}.${k}`, !!qh.field[k]);
      for (const v of d.enum || []) ok(`고르는 값 ${l} ${name}.${k}=${v}`, !!qh.opt[v]);
    }
  }
}

if (bad.length) { console.error(`❌ ${bad.length}/${n} 실패`); bad.slice(0, 15).forEach((x) => console.error(`  - ${x}`)); }
else console.log(`✅ Cue 내부 이름 막기 ${n}/${n}`);
process.exit(bad.length ? 1 : 0);
