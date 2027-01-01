#!/usr/bin/env node
// 서명 요청 «미리보기» 검사 — 미리보기가 실제로 보낸 뒤 받는 화면과 글자까지 같은가 · 아무것도 저장·발송하지 않는가 · 권한 (2026-12-29)
//   개발 서버에서만. 만든 문서·요청은 끝나면 지운다. 실행: node scripts/check-signature-preview.js
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const crypto = require('crypto');
const { sequelize } = require('../config/database');
if (process.env.NODE_ENV !== 'development') { console.error('개발 서버 전용'); process.exit(2); }

const A = 'http://127.0.0.1:3003/api';
const BIZ = 6;
const MAIL = 'sigprev@example.com';
async function call(t, method, p, b) {
  const r = await fetch(A + p, { method, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: b ? JSON.stringify(b) : undefined });
  return { s: r.status, d: (await r.json().catch(() => ({}))).data };
}
async function login(as) {
  const p = Buffer.from(JSON.stringify({ as, scope: { ws: String(BIZ) }, next: '/', exp: Date.now() + 60000, n: crypto.randomBytes(16).toString('hex') })).toString('base64url');
  const sig = crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest('base64url');
  const r = await fetch(`${A}/auth/dev-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: `v1.${p}.${sig}` }) });
  const j = await r.json();
  return j.data || j;
}
const q = async (sql, replacements) => (await sequelize.query(sql, { replacements, logging: false }))[0];
let ok = 0; let bad = 0;
const T = (name, pass, extra = '') => { if (pass) ok += 1; else bad += 1; console.log(pass ? '✅' : '❌', name, extra); };
const para = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const spot = (slot, party, item) => ({ type: 'signatureField', attrs: { slot, party, label: null, item } });

(async () => {
  const owner = await login('owner'); const client = await login('client');
  const meId = owner.user.id;
  const made = await call(owner.token, 'POST', '/posts', { business_id: BIZ, title: '[카나리] 서명 미리보기', kind: 'doc', status: 'published', visibility: 'public', category: 'contract',
    content_json: { type: 'doc', content: [para('을: 홍길동'), spot(1, 'us', 'sign'), spot(1, 'us', 'date'), spot(2, 'them', 'sign'), spot(2, 'them', 'date'), spot(2, 'them', 'name')] } });
  const id = made.d.id;
  try {
    const url = `/posts/${id}/signature-preview`;
    const S = (name) => [{ slot: 1, party: 'us', user_id: meId, email: '' }, { slot: 2, party: 'them', email: MAIL, ...(name ? { name } : {}) }];
    const pv = (name, extra = {}) => call(owner.token, 'POST', url, { signers: S(name), viewer: 1, kind: 'sign', note: '검토 부탁', expires_in_days: 7, ...extra });
    const state = async () => JSON.stringify([
      await q('SELECT COUNT(*) n FROM signature_requests WHERE entity_type=\'post\' AND entity_id=?', [id]),
      await q('SELECT COUNT(*) n FROM email_logs WHERE to_email=?', [MAIL]), await q('SELECT updated_at, status, vlevel FROM posts WHERE id=?', [id])]);
    const before = await state();
    const blank = await pv(null); const named = await pv('홍길동');
    T('이름을 비우면 문서 «이름» 칸에 이메일', /data-item="name">sigprev@example\.com</.test(blank.d.html), blank.s);
    T('이름을 넣으면 그 이름', /data-item="name">홍길동</.test(named.d.html));
    T('메일 — 제목·받는 주소·인사말', named.d.mail.to === MAIL && named.d.mail.html.includes('홍길동님') && !blank.d.mail.html.includes('홍길동'), named.d.mail.subject);
    T('서명 뒤 모습 — 서명 2·서명일 2', (named.d.html_signed.match(/pq-sig-img/g) || []).length === 2 && (named.d.html_signed.match(/pq-sig-date pq-sig-filled/g) || []).length === 2);
    T('우리 쪽 화면에는 메일 없음', (await pv('홍길동', { viewer: 0 })).d.mail === null);
    T('확인 요청에는 «서명 뒤 모습» 없음', (await pv('홍길동', { kind: 'confirm' })).d.html_signed === null);
    T('아무것도 저장·발송하지 않음', before === await state());
    T('빈 요청·엉뚱한 순번에도 200', (await call(owner.token, 'POST', url, {})).s === 200 && (await pv('홍', { viewer: 99 })).s === 200);
    const out = (await q('SELECT u.id, u.email FROM users u WHERE u.email IS NOT NULL AND NOT EXISTS (SELECT 1 FROM business_members m WHERE m.user_id=u.id AND m.business_id=?) LIMIT 1', [BIZ]))[0];
    const leak = await call(owner.token, 'POST', url, { signers: [{ slot: 1, party: 'us', user_id: out.id }, { slot: 2, party: 'us', user_id: out.id }], viewer: 1, kind: 'sign' });
    T('우리 회사 밖 사람 번호 → 이메일 안 나옴', leak.s === 200 && !JSON.stringify(leak.d).includes(out.email));
    T('고객 403 · 로그인 없음 401 · 없는 문서 404', [
      (await call(client.token, 'POST', url, { signers: [] })).s, (await call(null, 'POST', url, { signers: [] })).s,
      (await call(owner.token, 'POST', '/posts/999999999/signature-preview', { signers: [] })).s].join() === '403,401,404');
    const sent = await call(owner.token, 'POST', `/posts/${id}/signatures`, { signers: S('홍길동'), kind: 'sign', note: '검토 부탁', expires_in_days: 7, send_chat: false });
    const them = sent.d.signatures.find((x) => x.party === 'them');
    const tok = require('../../scripts/lib/open-sealed').openSealed('signature_requests.token', (await q('SELECT token FROM signature_requests WHERE id=?', [them.id]))[0].token);
    const pub = await call(null, 'GET', `/sign/${tok}`);
    T('미리보기 문서 = 보낸 뒤 실제 받는 화면', !!pub.d.entity.signed_html && pub.d.entity.signed_html === named.d.html, `${named.d.html.length}자`);
    T('보낸 뒤 다시 미리봐도 같음(칸이 겹치지 않음)', (await pv('홍길동')).d.html === named.d.html);
  } finally {
    await q('DELETE FROM signature_requests WHERE entity_type=\'post\' AND entity_id=?', [id]);
    await call(owner.token, 'DELETE', `/posts/${id}`);
  }
  console.log(`통과 ${ok} · 실패 ${bad}`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('❌ 판정 불가', e.message); process.exit(1); });
