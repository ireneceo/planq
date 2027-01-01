#!/usr/bin/env node
// 서명 근거 검사 (2027-01-01, docs/ESIGN_LEGAL_AUDIT_2026-12-31.md 1~4번) — 개발 서버에서만. 만든 것은 끝나면 지운다.
//   ① 번호를 넣은 접속만 서명·거절 ② 증명서 시각 = 회사 시간대 + 표기 ③ 보여 준 동의 문구가 남는다 ④ 증명서 내용 · 공개 PDF 에는 이메일·IP 없음
//   실행: node scripts/check-signature-evidence.js
require('dotenv').config({ path: require('path').join(__dirname, '../.env'), quiet: true });
const crypto = require('crypto');
const { sequelize } = require('../config/database');
if (process.env.NODE_ENV !== 'development') { console.error('개발 서버 전용'); process.exit(2); }

const A = 'http://127.0.0.1:3003/api';
const BIZ = 6;
const OTP = '246810';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const { CONSENT_TEXTS } = require('../services/signEvidence');
const { fmtZoned } = require('../services/signCertificate');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const q = async (sql, replacements) => (await sequelize.query(sql, { replacements, logging: false }))[0];
let ok = 0; let bad = 0;
const T = (name, pass, extra = '') => { if (pass) ok += 1; else bad += 1; console.log(pass ? '✅' : '❌', name, extra); };

async function call(t, method, p, body, headers = {}) {
  const r = await fetch(A + p, { method, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  if (/pdf/.test(r.headers.get('content-type') || '')) return { s: r.status, pdf: Buffer.from(await r.arrayBuffer()) };
  const j = await r.json().catch(() => ({}));
  return { s: r.status, d: j.data, m: j.message };
}
async function login(as) {
  const p = Buffer.from(JSON.stringify({ as, scope: { ws: String(BIZ) }, next: '/', exp: Date.now() + 60000, n: crypto.randomBytes(16).toString('hex') })).toString('base64url');
  const sig = crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest('base64url');
  return (await call(null, 'POST', '/auth/dev-login', { code: `v1.${p}.${sig}` })).d;
}
const pdfText = (buf) => require('child_process').execFileSync('pdftotext', ['-layout', '-', '-'], { input: buf }).toString();
const flat = (s) => s.replace(/\s+/g, '');
const spot = (slot, party, item) => ({ type: 'signatureField', attrs: { slot, party, label: null, item } });

(async () => {
  const owner = await login('owner');
  const posts = [];
  const make = async (extra = {}) => {
    const made = await call(owner.token, 'POST', '/posts', { business_id: BIZ, title: '[카나리] 서명 근거', kind: 'doc', status: 'published', visibility: 'public', category: 'contract',
      content_json: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '합의한다.' }] }, spot(1, 'us', 'sign'), spot(2, 'them', 'sign'), spot(2, 'them', 'date')] } });
    posts.push(made.d.id);
    const r = await call(owner.token, 'POST', `/posts/${made.d.id}/signatures`, { signers: [{ slot: 1, party: 'us', user_id: owner.user.id, email: '' }, { slot: 2, party: 'them', email: 'sigevid@example.com', name: '요청이름' }], kind: 'sign', expires_in_days: 3, send_chat: false, ...extra });
    const them = r.d.signatures.find((x) => x.party === 'them');
    const tok = require('../../scripts/lib/open-sealed').openSealed('signature_requests.token', (await q('SELECT token FROM signature_requests WHERE id=?', [them.id]))[0].token);
    return { post: made.d.id, us: r.d.signatures.find((x) => x.party === 'us').id, them: them.id, tok };
  };
  const verify = async (x) => {
    await call(null, 'POST', `/sign/${x.tok}/otp`, {});
    await q('UPDATE signature_requests SET otp_code_hash=?, otp_expires_at=DATE_ADD(NOW(), INTERVAL 5 MINUTE) WHERE id=?', [sha(OTP), x.them]);
    return (await call(null, 'POST', `/sign/${x.tok}/verify`, { code: OTP })).d?.view_key;
  };
  const body = { signature_image_b64: PNG, consent: true, signer_name: '서명이름', consent_text: CONSENT_TEXTS[0] };
  try {
    for (const [i, l] of ['ko', 'en'].entries()) {
      const j = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, `../../dev-frontend/public/locales/${l}/qdocs.json`), 'utf8'));
      T(`동의 문구 화면 = 서버 (${l})`, j.signConsent?.text === CONSENT_TEXTS[i]);
    }
    const a = await make(); const b = await make();
    T('인증 전 서명 400', (await call(null, 'POST', `/sign/${a.tok}/sign`, body)).m === 'otp_required');
    const key = await verify(a); const keyB = await verify(b);
    T('번호를 넣으면 열쇠를 준다', !!key && !!keyB);
    T('열쇠 없는 접속 — 본문은 보이고 인증 상태는 아님', await call(null, 'GET', `/sign/${a.tok}`).then((r) => r.s === 200 && !!r.d.entity && r.d.otp_verified === false));
    T('열쇠 있는 접속 — 인증됨', (await call(null, 'GET', `/sign/${a.tok}`, null, { 'X-Sign-View': key })).d.otp_verified === true);
    for (const [n, h] of [['열쇠 없음', {}], ['다른 문서의 열쇠', { 'X-Sign-View': keyB }], ['고친 열쇠', { 'X-Sign-View': `${key.slice(0, -2)}AA` }]]) {
      const s = await call(null, 'POST', `/sign/${a.tok}/sign`, body, h); const r = await call(null, 'POST', `/sign/${a.tok}/reject`, { kind: 'decline' }, h);
      T(`${n} → 서명·거절 403`, s.s === 403 && r.s === 403, `${s.s} ${r.s}`);
    }
    T('막힌 뒤 상태 그대로', ['sent', 'viewed'].includes((await q('SELECT status FROM signature_requests WHERE id=?', [a.them]))[0].status));
    const s1 = await call(null, 'POST', `/sign/${a.tok}/sign`, body, { 'X-Sign-View': key, 'User-Agent': 'EvidenceCheck/1.0' });
    T('열쇠 있는 접속 → 서명 200 (양성 대조)', s1.s === 200, s1.m);
    const s2 = await call(owner.token, 'POST', `/signatures/${a.us}/sign-internal`, { signature_image_b64: PNG, consent: true, consent_text: CONSENT_TEXTS[0] });
    T('보내는 쪽 로그인 서명 200', s2.s === 200, s2.m);
    T('인증한 접속의 거절 200', (await call(null, 'POST', `/sign/${b.tok}/reject`, { kind: 'decline' }, { 'X-Sign-View': keyB })).s === 200);
    const row = (await q('SELECT signed_consent_text, requested_signer_name, signer_name, signed_at, otp_verified_at FROM signature_requests WHERE id=?', [a.them]))[0];
    T('동의 문구·요청 때 이름이 남는다', row.signed_consent_text === CONSENT_TEXTS[0] && row.requested_signer_name === '요청이름' && row.signer_name === '서명이름', JSON.stringify(row));

    const c = await make(); const keyC = await verify(c);
    await call(null, 'POST', `/sign/${c.tok}/sign`, { ...body, consent_text: '아무 글' }, { 'X-Sign-View': keyC });
    T('우리 문구가 아니면 남기지 않는다(옛 화면·지어낸 글)', (await q('SELECT status, signed_consent_text t FROM signature_requests WHERE id=?', [c.them]))[0].t === null);

    // 시각을 날짜가 갈리는 때로 고정 — 세계 표준시 12-31 21:42 = 한국 01-01 06:42
    await q("UPDATE signature_requests SET signed_at='2026-12-31 21:42:54' WHERE id IN (?)", [[a.us, a.them]]);
    const mem = flat(pdfText((await call(owner.token, 'GET', `/posts/${a.post}/pdf`)).pdf));
    const tz = (await q('SELECT timezone FROM businesses WHERE id=?', [BIZ]))[0].timezone;
    const want = flat(fmtZoned('2026-12-31T21:42:54Z', tz));
    T('증명서 시각 = 회사 시간대 + 표기', mem.includes(want) && !mem.includes('2026-12-3121:42'), `${tz} ${want}`);
    for (const k of ['이메일인증번호', 'PlanQ로그인', '요청이름', '서명이름', 'EvidenceCheck/1.0', 'sigevid@example.com', flat(CONSENT_TEXTS[0])]) T(`증명서에 «${k.slice(0, 24)}»`, mem.includes(k));
    const pub = flat(pdfText((await call(null, 'GET', `/sign/${a.tok}/pdf`)).pdf));
    T('서명자 PDF 에는 증명서·이메일·요청 때 이름 없음', pub.includes('전자서명확인됨') && !/전자서명증명서|sigevid@|요청이름|EvidenceCheck/.test(pub));
    const g = JSON.stringify((await call(null, 'GET', `/sign/${a.tok}`)).d);
    T('공개 응답에 새 칸이 새지 않는다', !/requested_signer_name|signed_consent_text|요청이름/.test(g));
    T('서명 행 시각 정상', fmtZoned('2026-07-01T00:00:00Z', 'America/New_York') === '2026-06-30 20:00 (UTC-04:00)');
  } finally {
    for (const id of posts) { await q("DELETE FROM signature_requests WHERE entity_type='post' AND entity_id=?", [id]); await call(owner.token, 'DELETE', `/posts/${id}`); }
  }
  console.log(`통과 ${ok} · 실패 ${bad}`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('❌ 판정 불가', e); process.exit(1); });
