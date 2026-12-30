// Q info «Cue 추가» — 부탁하는 말은 빼고 값만 항목으로 정리하는가(2026-12-30). 실제 라우트·DB·실제 AI(5회 안팎). dev 전용(1회용 워크스페이스).
//   실행: cd dev-backend && node scripts/check-kb-ingest-clean.js   (번호는 전부 지어낸 것)
require('dotenv').config({ quiet: true });
const express = require('express');
const M = require('../models');
const { withTempBiz } = require('./lib/tempBiz'); const { generateAccessToken } = require('../services/authTokens');
const { findMissingValues, normalizeIngestItems } = require('../services/kbIngest');
const { splitForIngest } = require('../services/kbIngest');
let fail = 0; const ok = (c, m) => { if (!c) fail += 1; console.log(c ? '  ✓' : '  ✗', m); };
const CODES = ['0700000000000011', '2811111111111122', '5322222222222233', '5433333333333344', '6544444444444455', '4655555555555566', '9766666666666677', '1877777777777788', '9988888888888899', '5199999999999900'];
const TALK = `아래 인증코드 저장해야 해.\n이 사이트야.\nhttps://example-solution.com/\n\n아래 코드는 제너레이션코드 뭐 그런거고\n\n${CODES.map((c, i) => `${i + 1}: ${c}`).join('\n')}`;
const all = (it) => [it.title, it.body, ...(it.tags || []), ...(it.custom_columns || []).map((c) => c.name), ...Object.values(it.custom_values || {})].join('\n');
(async () => {
  console.log('— 원문 값 대조(AI 없이)');
  const one = [{ title: 'x', body: '', custom_values: { a: '1234-5678', b: 'https://a.com/' } }];
  ok(findMissingValues('코드 12345678 https://a.com 2026-12-30', one).length === 0, '있는 값·날짜는 알리지 않음');
  ok(findMissingValues('코드 12345679 https://b.com/x', one).join() === 'https://b.com/x,12345679', '한 자리 틀린 번호·없는 주소를 알림');
  const s = normalizeIngestItems([{ title: 't', body: '설명\n코드 99887766', fields: { Code: '99887766' }, secret_fields: ['Code'] }]).items[0];
  ok(s.custom_columns[0].type === 'secret' && s.body === '설명', '비밀 칸 값은 본문에서 빠짐');

  const norm = (x) => normalizeIngestItems([{ title: 't', ...x }]).items[0];
  const prose = norm({ body: '와이파이 비밀번호는 planq7788 이고 매월 1일에 바뀝니다. 손님은 게스트망만 씁니다.', fields: { '와이파이 비밀번호': 'planq7788', '비밀번호 변경 주기': '매월 1일' }, secret_fields: ['와이파이 비밀번호'] });
  ok(/게스트망만/.test(prose.body) && /매월 1일/.test(prose.body) && !/planq7788/.test(prose.body) && prose.custom_columns.map((x) => x.type).join() === 'secret,text', `문장 속 비밀값은 값만 가리고 나머지 글은 남음 «${prose.body}»`);
  ok(norm({ body: '문의 010-1234-5678', fields: { 비밀번호: '1234' } }).body === '문의 010-1234-5678', '짧은 비밀번호가 전화번호를 깨지 않음');
  ok(/칸35: 값35/.test(norm({ body: '글', fields: Object.fromEntries(Array.from({ length: 35 }, (_, i) => [`칸${i + 1}`, `값${i + 1}`])) }).body), '30칸을 넘은 값은 본문에 남음');
  const CSV = '업체,메일\n가나,hana@gana.example\n다라,duri@dara.example,https://d.example/a';
  ok(findMissingValues(CSV, [{ title: 'hana@gana.example duri@dara.example https://d.example/a', body: '' }]).length === 0, '쉼표로 붙은 메일·주소를 빠졌다고 하지 않음');
  ok(findMissingValues('비번은 planq7788 입니다', [{ title: 'x', body: '' }]).join() === 'planq7788', '글자와 숫자가 섞인 값이 빠지면 알림');
  const LONG = Array.from({ length: 900 }, (_, i) => `${i}번째 문단입니다. 금요일에는 배포하지 않습니다.`).join('\n\n'); const pieces = splitForIngest(LONG);
  ok(pieces.length > 1 && pieces.every((x) => x.length <= 12000) && pieces.join('').replace(/\s/g, '') === LONG.replace(/\s/g, ''), `긴 글은 빠짐없이 나뉨 (${pieces.length}조각)`);

  const cat = (list, allowed) => normalizeIngestItems([{ title: 't', body: 'b', categories: list }], allowed).items[0].categories.join();
  ok(cat(['general']) === 'manual' && cat(['계약', 'x'], ['공지', '계약']) === '계약' && cat(null, ['공지']) === '공지', '목록에 없는 분류는 안 생김');

  const app = express(); app.use(express.json()); app.use('/api', require('../routes/kb'));
  app.use((e, req, res, next) => { console.error(e); res.status(500).json({ success: false, message: e.message }); }); // eslint-disable-line no-unused-vars
  const srv = await new Promise((r) => { const x = app.listen(0, '127.0.0.1', () => r(x)); });
  await withTempBiz(async (make, { owner }) => {
    const b = await make();
    const H = { Authorization: `Bearer ${generateAccessToken(owner)}`, 'Content-Type': 'application/json' };
    const call = async (method, path, body) => { const r = await fetch(`http://127.0.0.1:${srv.address().port}/api/businesses/${b.id}${path}`, { method, headers: H, body: body && JSON.stringify(body) }); const j = await r.json(); return { s: r.status, m: j.message, d: j.data }; };

    console.log('— 말하듯 적은 인증 코드');
    const r = await call('POST', '/kb/ai-ingest', { text: TALK, source_language: 'ko' });
    const c = r.d?.candidates || []; const joined = c.map(all).join('\n');
    if (process.env.SHOW) console.log(JSON.stringify(c, null, 1));
    ok(r.s === 200 && c.length === 1, `항목 1개 (${c.length} · ${r.s} ${r.m || ''}) «${c[0]?.title}»`);
    ok(!/저장해야|사이트야|뭐 그런|그런거|아래/.test(joined), '부탁하는 말이 안 들어감');
    ok(/generation code/i.test(joined) && !/제너레이션/.test(c[0]?.title || ''), '«제너레이션코드» → Generation Code');
    ok(CODES.every((x) => Object.values(c[0]?.custom_values || {}).includes(x)) && r.d.missing_values.length === 0, '번호 10개 그대로');
    ok((c[0]?.custom_columns || []).filter((x) => x.type === 'secret').length === 10 && !CODES.some((x) => c[0].body.includes(x)), '번호는 비밀 칸 · 본문에 없음');
    const sv = await call('POST', '/kb/documents/batch', { items: c, scope: 'workspace', source_language: 'ko', auto_translate: false });
    const doc = await M.KbDocument.findByPk(sv.d?.created?.[0]?.id);
    ok(sv.s === 200 && sv.d.count === 1 && doc && doc.title === c[0].title && !sv.d.errors.length, `등록 → 다시 읽기 제목 같음 (${sv.s})`);
    ok(doc && !CODES.some((x) => doc.body.includes(x)) && !CODES.some((x) => JSON.stringify(doc.custom_values).includes(x)), '저장된 본문·칸에 번호가 맨 글로 없음');

    console.log('— 가격표는 전처럼 나뉨');
    const p = await call('POST', '/kb/ai-ingest', { text: '이거 정리해줘\nVin Design 회사소개서 디자인\nA4 4페이지: RM 350\nA4 8페이지: RM 500\nA3 6페이지: RM 550' });
    ok(p.d?.candidates?.length === 3 && !/정리해/.test(p.d.candidates.map(all).join()), `규격마다 1개 (${p.d?.candidates?.length})`);

    console.log('— 규정 문장은 그대로');
    const src = '환불은 구매 후 7일 안에 신청하면 전액 돌려드립니다. 개봉한 상품은 환불하지 않습니다.';
    const q = await call('POST', '/kb/ai-ingest', { text: src });
    ok(/7일/.test(q.d?.candidates?.map(all).join('\n')) && /개봉한 상품은 환불하지 않습니다/.test(q.d.candidates.map((x) => x.body).join('\n')), `문장 보존 (${q.d?.candidates?.length}건)`);

    console.log('— 긴 회의록(8천 자 넘음)');
    const line = (i) => `[안건 ${i}] 홈페이지 개편 ${i}차\n- 김대표: 지난주에 정한 방향대로 진행하고 담당자를 한 명 더 둔다.\n- 이디자: 시안을 먼저 공유하고 고객 확인을 받은 뒤 최종본을 올린다. 확인이 늦어지면 다음 주로 미룬다.\n- 박개발: 반영에는 영업일 사흘이 걸리며 금요일 오후에는 배포하지 않는다.\n- 결정: 끝표시${i}끝\n`;
    const long = '12월 회의록\n\n' + Array.from({ length: 80 }, (_, i) => line(i + 1)).join('\n');
    const g = await call('POST', '/kb/ai-ingest', { text: long, source_language: 'ko' }); const gt = (g.d?.candidates || []).map(all).join('\n');
    const got = Array.from({ length: 80 }, (_, i) => i + 1).filter((i) => new RegExp(`끝표시${i}끝`).test(gt)).length;
    ok(g.s === 200 && got === 80, `${long.length}자 → ${g.s} ${g.m || ''} · 안건 ${got}/80 · 항목 ${g.d?.candidates?.length}`);
    await new Promise((x) => setTimeout(x, 3000));   // 뒤에서 도는 색인이 끝난 뒤 치운다
  });
  srv.close(); console.log(fail ? `✗ 실패 ${fail}` : '✓ 전부 통과'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
