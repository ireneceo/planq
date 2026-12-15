#!/usr/bin/env node
// inquiry-probe 시험 — 운영에 닿지 않는다. `node scripts/inquiry-probe.selftest.js` (exit 0 = 통과)
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { execFileSync } = require('child_process');
const { buildItems, parseLines } = require('./inquiry-probe');

let n = 0;
const ok = (name, fn) => { fn(); n += 1; console.log(`  ✓ ${name}`); };

// 1) 조회문은 고객 글·사람 칸을 읽지 않는다
ok('조회문에 제목·본문·이름·메일·전화 칸 없음', () => {
  const sql = fs.readFileSync(path.join(__dirname, 'inquiry-probe.sql'), 'utf8')
    .split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
  for (const col of ['title', 'body', 'message', 'email', 'from_name', 'phone', 'name', 'reply_note', 'admin_response\\s*,\\s*\'']) {
    assert.ok(!new RegExp(`\\b${col}\\b`).test(sql.replace(/admin_response (IS|<>|=)/g, '')), `조회문에 ${col}`);
  }
});

const T = (s) => `2026-12-15T${s}Z`;

ok('고객 글만 있으면 customer · last = 접수', () => {
  const [it] = buildItems([{ src: 'fb', id: 7, kind: 'inquiry', status: 'pending', uid: 3, at: T('01:00:00'), cust: T('01:00:00'), staff: '1970-01-01T00:00:00Z' }]);
  assert.deepStrictEqual(it, { ref: 'fb#7', kind: 'inquiry', at: T('01:00:00'), last: T('01:00:00'), lastBy: 'customer', status: 'pending', who: 'u3', auto: false });
});

ok('우리 답이 뒤면 staff · last = 답 시각', () => {
  const [it] = buildItems([{ src: 'fb', id: 8, kind: 'feedback', status: 'reviewing', uid: 3, at: T('01:00:00'), cust: T('01:00:00'), staff: T('02:00:00') }]);
  assert.strictEqual(it.lastBy, 'staff'); assert.strictEqual(it.last, T('02:00:00')); assert.strictEqual(it.kind, 'feedback');
});

ok('답 뒤에 추가 문의가 오면 다시 customer', () => {
  const [it] = buildItems([{ src: 'fb', id: 9, kind: 'feedback', status: 'done', uid: 3, at: T('01:00:00'), cust: T('03:00:00'), staff: T('02:00:00') }]);
  assert.strictEqual(it.lastBy, 'customer'); assert.strictEqual(it.last, T('03:00:00')); assert.strictEqual(it.status, 'done');
});

ok('손님 문의 — ref·kind·who 대체(사용자 → 워크스페이스 → 문의 번호)', () => {
  const items = buildItems([
    { src: 'landing', id: 1, kind: 'contact', status: 'new', uid: 5, bid: 2, at: T('01:00:00'), cust: T('01:00:00'), staff: null },
    { src: 'landing', id: 2, kind: 'contact', status: 'new', uid: null, bid: 2, at: T('01:00:00'), cust: T('01:00:00'), staff: null },
    { src: 'landing', id: 3, kind: 'contact', status: 'in_progress', uid: null, bid: null, at: T('01:00:00'), cust: T('01:00:00'), staff: T('04:00:00') },
  ]);
  assert.deepStrictEqual(items.map((x) => [x.ref, x.kind, x.who, x.lastBy]), [
    ['landing#1', 'landing', 'u5', 'customer'], ['landing#2', 'landing', 'b2', 'customer'], ['landing#3', 'landing', 'l3', 'staff']]);
});

ok('행에 글이 섞여 와도 내보내지 않는다(아는 칸만)', () => {
  const [it] = buildItems([{ src: 'fb', id: 10, kind: 'inquiry', status: 'pending', uid: 1, at: T('01:00:00'), cust: T('01:00:00'), title: '비밀 제목', body: '본문 a@b.c' }]);
  const s = JSON.stringify(it);
  assert.ok(!/비밀|본문|@/.test(s), s);
  assert.deepStrictEqual(Object.keys(it).sort(), ['at', 'auto', 'kind', 'last', 'lastBy', 'ref', 'status', 'who']);
});

ok('모르는 src·번호 없음·시각 없음은 버린다', () => {
  assert.strictEqual(buildItems([{ src: 'x', id: 1, at: T('01:00:00') }, { src: 'fb', id: 0, at: T('01:00:00') }, { src: 'fb', id: 2, at: 'bad' }]).length, 0);
});

ok('경고 줄은 건너뛰고 깨진 JSON 줄은 던진다', () => {
  assert.strictEqual(parseLines('mysql: [Warning] x\n{"a":1}\n\n').length, 1);
  assert.throws(() => parseLines('{"a":'));
});

ok('--stdin 끝 줄이 상황판 계약 JSON', () => {
  const input = `${JSON.stringify({ src: 'fb', id: 11, kind: 'feedback', status: 'queued', uid: 2, at: T('01:00:00'), cust: T('01:00:00'), staff: null })}\n`;
  const out = execFileSync('node', [path.join(__dirname, 'inquiry-probe.js'), '--stdin'], { input }).toString().trim().split('\n').pop();
  const j = JSON.parse(out);
  assert.strictEqual(j.ok, true); assert.strictEqual(j.items[0].ref, 'fb#11');
});

ok('깨진 입력이면 ok:false + exit 1', () => {
  let code = 0; let out = '';
  try { execFileSync('node', [path.join(__dirname, 'inquiry-probe.js'), '--stdin'], { input: '{"x":' }); } catch (e) { code = e.status; out = e.stdout.toString(); }
  assert.strictEqual(code, 1); assert.strictEqual(JSON.parse(out.trim().split('\n').pop()).ok, false);
});

console.log(`inquiry-probe selftest: ${n} 통과`);
