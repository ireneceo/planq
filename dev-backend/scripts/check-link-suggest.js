// check-link-suggest — «연결 제안»·문서↔고객 이름표 계약 (2026-12-29 · D137 · docs/LINK_SUGGEST_DESIGN.md §3)
//   실제 HTTP(3003)로 시험 워크스페이스(ws 6)에 시험 자료를 만들고 재고 지운다. 메일 발송·AI 호출 0.
//   cd dev-backend && node scripts/check-link-suggest.js
require('dotenv').config({ path: require('path').join(__dirname, '../.env'), quiet: true });
if (process.env.NODE_ENV === 'production') { console.error('개발 서버에서만 돈다'); process.exit(2); }
const jwt = require('jsonwebtoken');
const M = require('../models');
const { sequelize } = require('../config/database');
const LS = require('../services/linkSuggest');

const BIZ = 6; const API = 'http://localhost:3003'; const TAG = '[연결검사]';
const S = Date.now().toString(36).replace(/\d/g, (d) => 'abcdefghij'[d]);
const q = (s, r = {}) => sequelize.query(s, { replacements: r, type: sequelize.QueryTypes.SELECT });
const x = (s, r = {}) => sequelize.query(s, { replacements: r });
let pass = 0; let fail = 0;
const ok = (n, c, d = '') => { if (c) pass += 1; else fail += 1; console.log(`${c ? '✅' : '❌'} ${n}${d !== '' ? ` — ${typeof d === 'string' ? d : JSON.stringify(d)}` : ''}`); };
const made = { threads: [], posts: [], clients: [], perm: null };

async function thread(accountId, email, name, subject = '문의', { ageDays = 0 } = {}) {
  const at = new Date(Date.now() - ageDays * 86400000);
  const t = await M.EmailThread.create({ business_id: BIZ, account_id: accountId, subject: `${TAG} ${subject}`, triage: 'human', status: 'open',
    message_count: 1, last_message_at: at, last_message_direction: 'inbound', participants: [{ email, name, is_internal: false }] });
  made.threads.push(t.id);
  await M.EmailMessage.create({ thread_id: t.id, business_id: BIZ, direction: 'inbound', message_id: `<ls-${t.id}@test.planq.kr>`, from_email: email, from_name: name,
    to_emails: ['help-check@test.planq.kr'], subject: t.subject, body_text: '본문', sent_at: at });
  return t.id;
}
const client = async (f) => { const c = await M.Client.create({ business_id: BIZ, status: 'managed', ...f }); made.clients.push(c.id); return c.id; };
const post = async (f) => { const p = await M.Post.create({ business_id: BIZ, kind: 'doc', status: 'published', vlevel: 'L3', ...f }); made.posts.push(p.id); return p.id; };

function unit() {
  const n = LS.normName; const k = LS.usableKey;
  ok('이름 정규화', n('(주) 하나커피') === '하나커피' && n('드림하이1') === '드림하이' && n('Acme Co., Ltd.') === 'acme' && n('Co-work Space') === 'co-workspace', [n('(주) 하나커피'), n('드림하이1'), n('Acme Co., Ltd.'), n('Co-work Space')]);
  ok('짧은 이름·일반 낱말뿐인 이름은 열쇠 아님', !k('온') && !k('디자인') && !k('글로벌컴퍼니') && !k('ABC') && k('스튜디오온') === '스튜디오온');
  ok('사람 이름 모양', ['홍길동', '김도윤 대표', '남궁민수', 'Suran Kim', 'Tara'].every(LS.looksPerson) && !LS.looksPerson('드림하이1') && !LS.looksPerson('Acme Inc'));
  ok('로마자 열쇠는 낱말 경계', LS.countKey('the tarama and guitara', 'tara') === 0 && LS.countKey('by TARA.', 'tara') === 1);
  ok('띄어 쓴 이름도 맞음 · 주소는 통째로만', LS.countKey('임대인(드림 하이)', '드림하이') === 1 && LS.hasAddress('문의 a@b.com.', 'a@b.com') && !LS.hasAddress('xa@b.com a@b.com.kr', 'a@b.com'));
}

async function main() {
  unit();
  const u = {};
  for (const k of ['owner', 'member1', 'member2', 'client']) u[k] = await M.User.findOne({ where: { email: `${k}@test.planq.kr` } });
  const tok = (z) => jwt.sign({ userId: z.id, id: z.id, email: z.email, platform_role: z.platform_role, tv: z.token_version }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const call = async (who, method, path, body) => {
    const r = await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${tok(u[who])}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => null);
    return { status: r.status, data: j && j.data, message: j && j.message };
  };
  const ofT = (id, who = 'owner') => call(who, 'GET', `/api/link-suggest/${BIZ}/email-thread/${id}`);
  const ofC = async (id, who = 'owner') => (await call(who, 'GET', `/api/link-suggest/${BIZ}/client/${id}`)).data || { mails: [], posts: [] };
  const setMenu = (uid, key, lv) => x('INSERT INTO business_member_permissions (business_id,user_id,menu_key,level,created_at,updated_at) VALUES (:b,:u,:k,:l,NOW(),NOW()) ON DUPLICATE KEY UPDATE level=:l', { b: BIZ, u: uid, k: key, l: lv });
  const [shared] = await q("SELECT id FROM email_accounts WHERE business_id=6 AND email='help-check@test.planq.kr'");
  const [priv] = await q("SELECT id, owner_user_id FROM email_accounts WHERE business_id=6 AND email='cq-member2@test.planq.kr'");
  const o = u.owner.id;
  const n0 = (await q('SELECT (SELECT COUNT(*) FROM notifications WHERE business_id=6) n, (SELECT COUNT(*) FROM push_logs) p'))[0];

  // ── 드림하이 모양: 고객 없음 → 등록 → 계약서가 뜬다
  // 이름에 «드림하이» 를 쓰지 않는다 — 확인용 고객([확인용] 드림하이)과 겹쳐 규칙대로 안 묻는다
  const KEY = `노을마루${S}`; const gmail = `dh.${S}@gmail.com`;
  const dhMail = await thread(shared.id, gmail, `${KEY}1`, '임대차계약서 보내드립니다');
  const dhMail2 = await thread(shared.id, gmail, `${KEY}1`, '두 번째');
  const dhDoc = await post({ author_id: o, title: `${TAG} 사무실 임대계약서`, content_text: `임대인(${KEY} 비즈니스센터)과 임차인. ${KEY} 는 보증금을 … ${KEY}` });
  const once = await post({ author_id: o, title: `${TAG} 회의록`, content_text: `${KEY} 이야기를 한 번 했다` });
  ok('고객이 없으면 아무것도 묻지 않는다', (await ofT(dhMail)).data === null);
  const dh = await client({ display_name: `${KEY}1`, invite_email: gmail });
  await require('../services/mailLink').afterClientAddressesChanged(BIZ, dh, { reason: 'check' });
  ok('등록하면 지난 메일은 주소로 저절로 붙는다(기존 동작)', (await q('SELECT COUNT(*) n FROM email_threads WHERE id IN (:i) AND client_id=:c', { i: [dhMail, dhMail2], c: dh }))[0].n === 2);
  let r = await ofC(dh);
  ok('드림하이 모양 — 제목에 이름이 없는 계약서가 본문으로 뜬다', r.posts.some((p) => p.id === dhDoc && p.reason === 'body'), r.posts);
  ok('본문에 한 번만 나온 문서는 묻지 않는다', !r.posts.some((p) => p.id === once));

  // ── 메일 단서
  const dom = `${S}corp.example`; const A = `가람상사${S}`;
  const ca = await client({ display_name: '김가람', company_name: `(주)${A}`, invite_email: `kim@${dom}` });
  const tDom = await thread(shared.id, `lee@${dom}`, '이나래');
  const tName = await thread(shared.id, `garam.${S}@gmail.com`, A);
  const tSubj = await thread(shared.id, `x.${S}@other.example`, '박다른', `${A} 관련 안내`);
  const tAuto = await thread(shared.id, `no-reply@${dom}`, A);
  const tOld = await thread(shared.id, `old@${dom}`, '이옛날', '옛 메일', { ageDays: 181 });
  let t = await ofT(tDom);
  ok('같은 회사 주소 → 그 고객을 묻는다', t.data?.client?.id === ca && t.data.reason === 'domain' && t.data.address === `lee@${dom}`, t.data);
  t = await ofT(tName);
  ok('보낸 이름 = 회사 이름 → 묻는다', t.data?.client?.id === ca && t.data.reason === 'name');
  ok('이름이 메일 제목에만 있으면 안 묻는다 · 자동 발신 0 · 180일 지난 메일 0', (await ofT(tSubj)).data === null && (await ofT(tAuto)).data === null && (await ofT(tOld)).data === null);
  r = await ofC(ca);
  ok('고객 상세 — 보낸 주소 단위 두 줄', r.mails.length === 2 && [tDom, tName].every((i) => r.mails.some((m) => m.thread_id === i)), r.mails.map((m) => m.address));

  // 오답 막이
  const person = await client({ display_name: '홍길동' });
  const tPerson = await thread(shared.id, `hong.${S}@gmail.com`, '홍길동');
  ok('개인 이름 고객 — 메일·문서 0', (await ofT(tPerson)).data === null && (await ofC(person)).posts.length === 0 && (await ofC(person)).mails.length === 0);
  const [biz] = await q('SELECT name, brand_name FROM businesses WHERE id=6');
  const self = await client({ company_name: biz.brand_name || biz.name });
  ok('자기 회사 이름은 열쇠가 아니다', (await LS.buildIndex(BIZ)).byId.get(self).key === null && (await ofC(self)).posts.length === 0, biz.brand_name || biz.name);
  const fm = await client({ company_name: `나무길${S}`, invite_email: `namu.${S}@naver.com` });
  await thread(shared.id, `stranger.${S}@naver.com`, '최모름');
  ok('무료 메일 주소는 «같은 회사» 가 아니다', (await ofC(fm)).mails.length === 0);
  const dup = await client({ company_name: `다른상사${S}`, invite_email: `park@${dom}` });
  ok('같은 회사 주소의 주인이 둘이면 도메인으로 안 묻는다(이름 단서는 남음)', !(await ofC(ca)).mails.some((m) => m.thread_id === tDom) && !(await ofC(dup)).mails.length && (await ofC(ca)).mails.some((m) => m.thread_id === tName));
  const same = await client({ company_name: `${A} 지점` });
  ok('이름이 서로 겹치는 고객이 둘이면 이름으로도 안 묻는다', !(await ofC(ca)).mails.length && !(await ofC(same)).mails.length);
  await x('DELETE FROM clients WHERE id IN (:i)', { i: [dup, same] });

  // ── 보는 사람 범위
  const pT = await thread(priv.id, `choi@${dom}`, '최개인');
  const ownerOfPriv = Object.keys(u).find((k) => u[k].id === priv.owner_user_id);
  ok('남의 개인 메일함 — 대표에게 404·목록에 없음', (await ofT(pT)).status === 404 && !(await ofC(ca)).mails.some((m) => m.thread_id === pT));
  if (ownerOfPriv) ok('대조군 — 그 메일함 주인에게는 보인다', (await ofC(ca, ownerOfPriv)).mails.some((m) => m.thread_id === pT), ownerOfPriv);
  const dTitle = await post({ author_id: o, title: `${TAG} ${A} 제안서`, content_text: '' });
  const dL1 = await post({ author_id: o, title: `${TAG} ${A} 나만`, vlevel: 'L1' });
  const dList = await post({ author_id: o, title: `${TAG} ${A} 명단`, vlevel: 'L2', target_member_ids: [u.member2.id] });
  const dDraft = await post({ author_id: o, title: `${TAG} ${A} 임시`, status: 'draft' });
  const dAddr = await post({ author_id: o, title: `${TAG} 연락처`, content_text: `담당 kim@${dom} 로 연락` });
  const own = (await ofC(ca)).posts.map((p) => p.id); const mem = (await ofC(ca, 'member1')).posts.map((p) => p.id);
  ok('대조군 — 쓴 사람은 다섯 다 본다', [dTitle, dL1, dList, dDraft, dAddr].every((i) => own.includes(i)));
  ok('멤버에게 남의 나만보기·명단·임시저장 문서는 안 뜬다', mem.includes(dTitle) && mem.includes(dAddr) && ![dL1, dList, dDraft].some((i) => mem.includes(i)), mem.length);
  made.perm = await q('SELECT user_id, menu_key, level FROM business_member_permissions WHERE business_id=6 AND user_id=:u', { u: u.member1.id });
  await setMenu(u.member1.id, 'qmail', 'none');
  let m1 = await ofC(ca, 'member1');
  ok('Q mail 메뉴 없음 → 메일 0 · 문서는 그대로', m1.mails.length === 0 && m1.posts.length > 0 && (await ofT(tName, 'member1')).status === 403);
  await setMenu(u.member1.id, 'qmail', 'write'); await setMenu(u.member1.id, 'qdocs', 'none');
  m1 = await ofC(ca, 'member1');
  ok('Q docs 메뉴 없음 → 문서 0 · 연결 목록 403', m1.posts.length === 0 && (await call('member1', 'GET', `/api/clients/${BIZ}/${ca}/posts`)).status === 403);
  await setMenu(u.member1.id, 'qdocs', 'write'); await setMenu(u.member1.id, 'qsale', 'none');
  ok('Q sales 메뉴 없음 → 고객 이름이 메일 패널로 새지 않는다 · 고객 쪽 403', (await ofT(tName, 'member1')).data === null && (await call('member1', 'GET', `/api/link-suggest/${BIZ}/client/${ca}`)).status === 403
    && (await call('member1', 'POST', `/api/link-suggest/${BIZ}/dismiss`, { source_type: 'email_thread', source_id: tName, client_id: ca })).status === 403);
  await setMenu(u.member1.id, 'qsale', 'read');
  ok('Q sales 읽기만 → 걸기 403', (await call('member1', 'POST', `/api/clients/${BIZ}/${ca}/posts`, { post_id: dTitle })).status === 403);
  await setMenu(u.member1.id, 'qsale', 'write');

  // ── 이름표는 문서를 열어 주지 않는다
  const cl = await M.Client.findOne({ where: { business_id: BIZ, user_id: u.client.id } });
  const cview = async () => JSON.stringify([(await call('client', 'GET', `/api/posts?business_id=${BIZ}&limit=500`)).data?.map((p) => p.id), (await call('client', 'GET', `/api/posts/${dTitle}`)).status]);
  const cb = await cview();
  const lk = await call('owner', 'POST', `/api/clients/${BIZ}/${cl.id}/posts`, { post_id: dTitle });
  ok('고객에게 문서를 걸어도 그 고객 계정이 보는 문서는 그대로', lk.status === 201 && (await cview()) === cb, cb.slice(-6));
  await call('owner', 'POST', `/api/clients/${BIZ}/${ca}/posts`, { post_id: dL1 });
  ok('걸린 «나만 보기» 문서 — 멤버 목록·상세에 여전히 없음', !(await call('member1', 'GET', `/api/clients/${BIZ}/${ca}/posts`)).data.some((p) => p.id === dL1) && (await call('member1', 'GET', `/api/posts/${dL1}`)).status !== 200
    && (await call('owner', 'GET', `/api/clients/${BIZ}/${ca}/posts`)).data.some((p) => p.id === dL1));
  ok('못 보는 문서는 걸 수도 풀 수도 없다(404)', (await call('member1', 'POST', `/api/clients/${BIZ}/${ca}/posts`, { post_id: dList })).status === 404 && (await call('member1', 'DELETE', `/api/clients/${BIZ}/${ca}/posts/${dL1}`)).status === 404);

  // ── 걸기·풀기·거절·되돌리기
  const l1 = await call('owner', 'POST', `/api/clients/${BIZ}/${ca}/posts`, { post_id: dTitle, via: 'suggest' });
  const l2 = await call('owner', 'POST', `/api/clients/${BIZ}/${ca}/posts`, { post_id: dTitle });
  ok('제안 수락 = 이름표 한 줄(두 번 걸어도 하나) · 제안에서 빠짐', l1.status === 201 && l2.data.already === true && !(await ofC(ca)).posts.some((p) => p.id === dTitle));
  await new Promise((s) => { setTimeout(s, 400); });
  const [au] = await q("SELECT new_value v FROM audit_logs WHERE business_id=6 AND action='client.post_link' AND target_id=:c AND JSON_EXTRACT(new_value,'$.post_id')=:p", { c: ca, p: dTitle });
  ok('감사 기록에 via suggest', JSON.stringify(au?.v || '').includes('suggest'));
  await call('owner', 'DELETE', `/api/clients/${BIZ}/${ca}/posts/${dTitle}`);
  ok('풀면 연결 목록에서 빠지고 다시 물을 수 있다', !(await call('owner', 'GET', `/api/clients/${BIZ}/${ca}/posts`)).data.some((p) => p.id === dTitle) && (await ofC(ca)).posts.some((p) => p.id === dTitle));
  const dis = (m, type, sid, who = 'owner', cid = ca) => call(who, m, `/api/link-suggest/${BIZ}/dismiss`, { source_type: type, source_id: sid, client_id: cid });
  await dis('POST', 'post', dTitle);
  const g1 = (await ofC(ca, 'member1')).posts.some((p) => p.id === dTitle);
  await dis('DELETE', 'post', dTitle);
  ok('문서 [아니요] → 모두에게 안 뜸 → 되돌리면 다시', !g1 && (await ofC(ca, 'member1')).posts.some((p) => p.id === dTitle));
  const tName2 = await thread(shared.id, `garam.${S}@gmail.com`, A, '또 온 메일');
  await dis('POST', 'email_thread', tName);
  ok('메일 [아니요] → 그 메일도, 같은 사람의 다른 메일도 안 묻는다', (await ofT(tName)).data === null && (await ofT(tName2)).data === null && !(await ofC(ca)).mails.some((m) => m.address.startsWith('garam')));
  await dis('DELETE', 'email_thread', tName);
  ok('되돌리면 다시 묻는다', (await ofT(tName)).data?.client?.id === ca && (await ofC(ca)).mails.some((m) => m.address.startsWith('garam')));
  await call('owner', 'PUT', `/api/businesses/${BIZ}/email-threads/${tName}`, { client_id: ca });
  ok('이 메일만 연결 → 그 메일만 붙고 다시 안 묻는다', (await ofT(tName)).data === null && (await q('SELECT client_id c FROM email_threads WHERE id=:i', { i: tName2 }))[0].c === null);
  const cr = await call('owner', 'POST', `/api/sale/${BIZ}/clients/${ca}/contacts`, { name: A, email: `garam.${S}@gmail.com` });
  ok('이 주소 모두 연결 → 남은 메일도 붙고 줄이 사라진다', cr.status === 201 && (await q('SELECT client_id c FROM email_threads WHERE id=:i', { i: tName2 }))[0].c === ca && !(await ofC(ca)).mails.some((m) => m.address.startsWith('garam')));

  // ── 격리·고객 역할
  const [oc] = await q('SELECT id FROM clients WHERE business_id<>6 LIMIT 1'); const [op] = await q('SELECT id FROM posts WHERE business_id<>6 AND deleted_at IS NULL LIMIT 1'); const [ot] = await q('SELECT id FROM email_threads WHERE business_id<>6 LIMIT 1');
  const cross = [(await call('owner', 'POST', `/api/clients/${BIZ}/${oc.id}/posts`, { post_id: dTitle })).status, (await call('owner', 'POST', `/api/clients/${BIZ}/${ca}/posts`, { post_id: op.id })).status,
    (await ofT(ot.id)).status, (await call('owner', 'GET', `/api/link-suggest/${BIZ}/client/${oc.id}`)).status, (await dis('POST', 'post', op.id)).status, (await dis('POST', 'post', dTitle, 'owner', oc.id)).status, (await dis('POST', 'email_thread', ot.id)).status];
  ok('남의 워크스페이스 고객·문서·메일 번호 → 400/404 · 행 0', cross.every((s) => s === 400 || s === 404)
    && (await q('SELECT COUNT(*) n FROM post_clients WHERE client_id=:c OR post_id=:p', { c: oc.id, p: op.id }))[0].n === 0, cross.join(','));
  const cs = [(await ofT(tDom, 'client')).status, (await call('client', 'GET', `/api/link-suggest/${BIZ}/client/${ca}`)).status, (await dis('POST', 'post', dTitle, 'client')).status, (await dis('DELETE', 'post', dTitle, 'client')).status,
    ...(await Promise.all(['GET', 'POST'].map((m) => call('client', m, `/api/clients/${BIZ}/${ca}/posts`, m === 'POST' ? { post_id: dTitle } : undefined)))).map((z) => z.status), (await call('client', 'DELETE', `/api/clients/${BIZ}/${ca}/posts/${dTitle}`)).status];
  ok('고객 역할은 전부 403', cs.every((s) => s === 403), cs.join(','));
  const n1 = (await q('SELECT (SELECT COUNT(*) FROM notifications WHERE business_id=6) n, (SELECT COUNT(*) FROM push_logs) p'))[0];
  ok('알림·푸시 새 행 0', n0.n === n1.n && n0.p === n1.p, [n0, n1]);
}

main().catch((e) => { fail += 1; console.error('❌ 오류', e); }).finally(async () => {
  const u1 = await M.User.findOne({ where: { email: 'member1@test.planq.kr' } });
  if (made.perm) {
    await x('DELETE FROM business_member_permissions WHERE business_id=6 AND user_id=:u', { u: u1.id });
    for (const p of made.perm) await x('INSERT INTO business_member_permissions (business_id,user_id,menu_key,level,created_at,updated_at) VALUES (6,:u,:k,:l,NOW(),NOW())', { u: u1.id, k: p.menu_key, l: p.level });
  }
  if (made.threads.length) {
    await x("DELETE FROM link_suggest_dismissals WHERE source_type='email_thread' AND source_id IN (:i)", { i: made.threads });
    await x('DELETE FROM email_messages WHERE thread_id IN (:i)', { i: made.threads });
    await x('DELETE FROM email_threads WHERE id IN (:i) AND business_id=6', { i: made.threads });
  }
  if (made.posts.length) { await x("DELETE FROM link_suggest_dismissals WHERE source_type='post' AND source_id IN (:i)", { i: made.posts }); await x('DELETE FROM posts WHERE id IN (:i) AND business_id=6', { i: made.posts }); }
  if (made.clients.length) {
    await x("DELETE FROM audit_logs WHERE business_id=6 AND target_type='client' AND target_id IN (:i)", { i: made.clients });
    await x('DELETE FROM clients WHERE id IN (:i) AND business_id=6', { i: made.clients });
  }
  const left = (await q('SELECT COUNT(*) n FROM post_clients WHERE business_id=6 AND post_id IN (:i)', { i: made.posts.length ? made.posts : [0] }))[0].n;
  console.log(`\n통과 ${pass} · 실패 ${fail} · 남은 이름표 ${left}`);
  process.exit(fail ? 1 : 0);
});
