// 세팅 초안 회귀 — 실 HTTP(3003) + dev DB. docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §6
// 실행: cd dev-backend && node scripts/check-setup-draft.js   (dev 전용 — 운영에서 돌리지 않는다)
//   시험 워크스페이스 «[확인용] 세팅 초안» (owner 김오너 = 15) 을 찾거나 만든다. 끝나면 적용을 되돌려 처음 상태로 둔다.
//   ① 골든 미리보기 5사례(1인 디자이너 · 4명 웹 에이전시 · 30명 IT · 1인 세무사 · 3명 쇼핑몰) — 있어야 할 줄 / 없어야 할 줄
//   ② 적용 두 번 → 중복 0 · ③ 관리자 적용 → 권한·모듈 줄 skipped_not_owner · ④ 쓰인 역할은 되돌리기가 남김(kept_in_use)
//   ⑤ 멤버 403 · 다른 워크스페이스 403 · ⑥ 화면이 보낸 모르는 열쇠는 무시 · ⑦ 추천 표시가 틀 목록 맨 앞
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const jwt = require('jsonwebtoken');
const { sequelize } = require('../config/database');
const BASE = 'http://127.0.0.1:3003';
const OWNER = 15; const ADMIN = 16; const MEMBER = 17;
const WS_NAME = '[확인용] 세팅 초안';
const tok = (id) => jwt.sign({ userId: id }, process.env.JWT_SECRET, { expiresIn: '15m' });
const q = async (sql, rep) => (await sequelize.query(sql, { replacements: rep }))[0];
async function api(uid, method, path, body, ws) {
  const headers = { Authorization: `Bearer ${tok(uid)}`, 'Content-Type': 'application/json' };
  if (ws) headers['X-Workspace-Id'] = String(ws);
  const r = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, body: j };
}
let pass = 0; let fail = 0;
const ok = (cond, label, extra) => { if (cond) { pass += 1; console.log('  PASS', label); } else { fail += 1; console.log('  FAIL', label, extra !== undefined ? JSON.stringify(extra) : ''); } };

async function ensureWorkspace() {
  const [hit] = await q('SELECT id FROM businesses WHERE name = :n AND owner_id = :o AND deleted_at IS NULL ORDER BY id LIMIT 1', { n: WS_NAME, o: OWNER });
  let id = hit && hit.id;
  if (!id) {
    const r = await api(OWNER, 'POST', '/api/businesses', { name: WS_NAME, industry: 'design', default_language: 'ko' });
    if (r.status >= 300) throw new Error(`워크스페이스 만들기 실패 ${r.status} ${JSON.stringify(r.body)}`);
    id = r.body.data.id || r.body.data.business?.id;
    const [row] = await q('SELECT setup_prompt FROM businesses WHERE id = :id', { id });
    ok(row.setup_prompt === 'pending', '새 워크스페이스 = setup_prompt pending', row);
  }
  // 관리자·멤버 시험 행(이 시험 워크스페이스 안에서만)
  for (const [uid, role] of [[ADMIN, 'admin'], [MEMBER, 'member']]) {
    const [m] = await q('SELECT id FROM business_members WHERE business_id = :b AND user_id = :u', { b: id, u: uid });
    if (m) await q('UPDATE business_members SET role = :r, removed_at = NULL WHERE id = :id', { r: role, id: m.id });
    else await q('INSERT INTO business_members (business_id, user_id, role, joined_at, created_at, updated_at) VALUES (:b, :u, :r, NOW(), NOW(), NOW())', { b: id, u: uid, r: role });
  }
  return id;
}

const keysOf = (plan) => plan.items.map((i) => i.key);
const itemOf = (plan, key) => plan.items.find((i) => i.key === key);
const allOn = (plan) => plan.items.map((i) => ({ key: i.key, on: i.default_on }));

(async () => {
  const BIZ = await ensureWorkspace();
  console.log('시험 워크스페이스', BIZ);
  // 지난 실행이 남긴 적용은 되돌려 둔다(일부만 되돌린 것 포함)
  await q('UPDATE business_members SET default_role = NULL WHERE business_id = :b', { b: BIZ });
  for (const r of await q("SELECT id FROM workspace_setup_runs WHERE business_id = :b AND status IN ('applied','partly_reverted')", { b: BIZ })) {
    await api(OWNER, 'POST', `/api/businesses/${BIZ}/setup/runs/${r.id}/revert`, {}, BIZ);
  }
  await q("UPDATE businesses SET setup_prompt = 'pending' WHERE id = :b", { b: BIZ });

  console.log('① 골든 미리보기');
  const pv = async (answers) => (await api(OWNER, 'POST', `/api/businesses/${BIZ}/setup/preview`, { answers }, BIZ)).body.data;
  const solo = await pv({ size: 'solo', industry: 'design' });
  ok(!solo.items.some((i) => ['department', 'team', 'member_role', 'member_default'].includes(i.kind)), '1인 디자이너: 조직·역할·권한 줄 없음', keysOf(solo));
  ok(solo.items.filter((i) => i.group === 'templates').length <= 2, '1인: 업무 틀 2개 이하');
  ok(keysOf(solo).includes('tpl.task.brand_design') && keysOf(solo).includes('module.attendance_off'), '1인 디자이너: 브랜드 디자인 틀 + 근태 끄기');
  ok(keysOf(solo).includes('page.services'), '1인 디자이너: 공개 페이지 서비스 초안');

  const ag = await pv({ size: 's2_5', industry: 'agency' });
  ok(ag.items.filter((i) => i.kind === 'member_role').length <= 5 && !ag.items.some((i) => i.kind === 'department'), '4명 에이전시: 역할만(팀 없음) · 5개 이하');
  ok(['PM', '디자이너', '마케터'].every((n) => ag.items.some((i) => i.kind === 'member_role' && i.name === n)), '4명 에이전시: PM·디자이너·마케터');
  ok(!keysOf(ag).includes('perm.qbill_none'), '2~5명: 재무 좁히기 없음');
  ok(keysOf(ag).includes('leave.off.unpaid') && !keysOf(ag).includes('leave.off.annual'), '2~5명: 연차·병가만 남김');

  const it = await pv({ size: 's16_50', industry: 'it' });
  ok(it.items.some((i) => i.kind === 'team' && i.name === '개발팀') && it.items.some((i) => i.kind === 'department' && i.name === '개발'), '30명 IT: 개발 부서 → 개발팀');
  ok(it.items.filter((i) => i.kind === 'member_role').length <= 8, '30명 IT: 역할 8개 이하');
  ok(it.items.some((i) => i.name === '부서장') && it.items.some((i) => i.name === '팀장'), '30명 IT: 부서장·팀장 자리 먼저');
  const perm = itemOf(it, 'perm.qbill_none');
  ok(perm && perm.default_on === true && perm.owner_only === true, '6명+: 재무 좁히기 미리 체크 · 대표만', perm);
  ok(keysOf(it).includes('module.payroll_on') ? itemOf(it, 'module.payroll_on').default_on === false : true, '16명+: 급여 켜기는 체크 안 된 채');

  const tax = await pv({ size: 'solo', industry: 'professional', sub_industry: 'tax' });
  ok(keysOf(tax).includes('tpl.task.tax_monthly') && keysOf(tax).includes('tpl.doc.engagement_contract_ko'), '1인 세무사: 월 기장·신고 틀 + 수임 계약서');
  ok(tax.notes.includes('privacy_internal'), '전문서비스: 개인정보 안내');
  ok((itemOf(tax, 'page.services')?.params.names || []).includes('기장 대리'), '1인 세무사: 페이지 서비스 «기장 대리»');

  const shop = await pv({ size: 's2_5', industry: 'commerce' });
  ok(!keysOf(shop).some((k) => ['tpl.doc.quote_ko', 'tpl.doc.service_contract_ko', 'tpl.task.quote_to_delivery'].includes(k)), '3명 쇼핑몰(판매): 견적·용역계약 없음', keysOf(shop));
  ok(shop.items.some((i) => i.name === 'CS 담당'), '3명 쇼핑몰: CS 담당');
  ok(!keysOf(shop).includes('page.services'), '판매형: 페이지 서비스 초안 없음(1단계 깊게 아닌 업종)');

  const bad = await api(OWNER, 'POST', `/api/businesses/${BIZ}/setup/preview`, { answers: { size: 'huge' } }, BIZ);
  ok(bad.status === 400, '모르는 크기 400', bad.status);

  console.log('② 적용 두 번 → 중복 0');
  const answers = { size: 's6_15', industry: 'consulting' };
  const plan = await pv(answers);
  const items = allOn(plan).concat([{ key: 'evil.made_up', on: true }, { key: 'unit.pm', on: true, name: '컨설팅본부' }]);
  const before = (await q('SELECT (SELECT COUNT(*) FROM departments WHERE business_id=:b) d, (SELECT COUNT(*) FROM member_roles WHERE business_id=:b) r, (SELECT COUNT(*) FROM workspace_template_picks WHERE business_id=:b) p', { b: BIZ }))[0];
  const a1 = await api(OWNER, 'POST', `/api/businesses/${BIZ}/setup/apply`, { answers, items, bundle_version: plan.bundle_version }, BIZ);
  ok(a1.status === 200 && a1.body.data.applied_count > 0, '대표 적용 200', a1.status === 200 ? a1.body.data.applied_count : a1.body);
  ok(!a1.body.data.items.some((i) => i.key === 'evil.made_up'), '⑥ 모르는 열쇠는 무시');
  const [dep] = await q("SELECT name FROM departments WHERE business_id=:b AND name='컨설팅본부'", { b: BIZ });
  ok(!!dep, '이름 고친 줄은 고친 이름으로');
  const [bz] = await q('SELECT setup_prompt, permissions FROM businesses WHERE id=:b', { b: BIZ });
  ok(bz.setup_prompt === 'done', '적용 뒤 setup_prompt done');
  const permsJ = typeof bz.permissions === 'string' ? JSON.parse(bz.permissions) : bz.permissions;
  ok(permsJ?.member_defaults?.qbill === 'none', '대표 적용: 재무 메뉴 멤버 기본 = 없음');
  const mid = (await q('SELECT (SELECT COUNT(*) FROM departments WHERE business_id=:b) d, (SELECT COUNT(*) FROM member_roles WHERE business_id=:b) r, (SELECT COUNT(*) FROM workspace_template_picks WHERE business_id=:b) p', { b: BIZ }))[0];
  const a2 = await api(OWNER, 'POST', `/api/businesses/${BIZ}/setup/apply`, { answers, items, bundle_version: plan.bundle_version }, BIZ);
  const after = (await q('SELECT (SELECT COUNT(*) FROM departments WHERE business_id=:b) d, (SELECT COUNT(*) FROM member_roles WHERE business_id=:b) r, (SELECT COUNT(*) FROM workspace_template_picks WHERE business_id=:b) p', { b: BIZ }))[0];
  ok(a2.status === 200 && JSON.stringify(mid) === JSON.stringify(after), '두 번째 적용: 부서·역할·추천 수 그대로', { before, mid, after });
  ok(a2.body.data.applied_count === 0 || a2.body.data.items.every((i) => i.outcome !== 'created'), '두 번째 적용: 새로 만든 것 0', a2.body.data?.items?.filter((i) => i.outcome === 'created'));
  const stale = await api(OWNER, 'POST', `/api/businesses/${BIZ}/setup/apply`, { answers, items, bundle_version: 999 }, BIZ);
  ok(stale.status === 409, '묶음 판 번호가 다르면 409', stale.status);

  console.log('⑦ 추천 표시가 틀 목록 맨 앞');
  const tl = await api(OWNER, 'GET', `/api/task-templates?business_id=${BIZ}`, null, BIZ);
  const first = (tl.body.data || []).slice(0, 3);
  ok(first.length > 0 && first.every((t) => t.recommended === true), '업무 틀 목록 맨 앞 = 추천', first.map((t) => [t.name, t.recommended]));
  const dl = await api(OWNER, 'GET', `/api/docs/templates?business_id=${BIZ}`, null, BIZ);
  ok((dl.body.data || [])[0]?.recommended === true, '문서 양식 목록 맨 앞 = 추천');

  console.log('④ 되돌리기 — 쓰인 역할은 남김');
  const run1 = a1.body.data.run_id;
  await q("UPDATE business_members SET default_role = '컨설턴트' WHERE business_id = :b AND user_id = :u", { b: BIZ, u: MEMBER });
  const rv = await api(OWNER, 'POST', `/api/businesses/${BIZ}/setup/runs/${run1}/revert`, {}, BIZ);
  const res = rv.body.data?.results || [];
  ok(rv.status === 200, '되돌리기 200', rv.status);
  ok(res.find((r) => r.key === 'role.pm')?.result === 'kept_in_use', '멤버가 쓰는 «컨설턴트» 는 남김', res.find((r) => r.key === 'role.pm'));
  ok(res.find((r) => r.key === 'role.sales')?.result === 'removed', '안 쓴 역할은 지움');
  ok(res.find((r) => r.key === 'perm.qbill_none')?.result === 'restored', '재무 권한 되돌림');
  const [bz2] = await q('SELECT permissions FROM businesses WHERE id=:b', { b: BIZ });
  const p2 = typeof bz2.permissions === 'string' ? JSON.parse(bz2.permissions) : bz2.permissions;
  ok(p2?.member_defaults?.qbill !== 'none', '되돌린 뒤 재무 기본 = 원래 값');
  const again = await api(OWNER, 'POST', `/api/businesses/${BIZ}/setup/runs/${run1}/revert`, {}, BIZ);
  ok(again.status === 200 && again.body.data.results.length === 1 && again.body.data.results[0].result === 'kept_in_use', '일부 되돌린 적용 다시 누름 = 남긴 줄만 다시 봄', again.body.data?.results);
  await q('UPDATE business_members SET default_role = NULL WHERE business_id = :b AND user_id = :u', { b: BIZ, u: MEMBER });
  const third = await api(OWNER, 'POST', `/api/businesses/${BIZ}/setup/runs/${run1}/revert`, {}, BIZ);
  ok(third.status === 200 && third.body.data.results[0]?.result === 'removed', '안 쓰게 된 뒤 다시 누름 = 지움', third.body.data?.results);
  const fourth = await api(OWNER, 'POST', `/api/businesses/${BIZ}/setup/runs/${run1}/revert`, {}, BIZ);
  ok(fourth.status === 409, '다 되돌린 적용 다시 409', fourth.status);
  for (const r of await q("SELECT id FROM workspace_setup_runs WHERE business_id = :b AND status = 'applied'", { b: BIZ })) {
    await api(OWNER, 'POST', `/api/businesses/${BIZ}/setup/runs/${r.id}/revert`, {}, BIZ);
  }

  console.log('③ 관리자 적용 — 대표만 줄은 건너뜀');
  const plan3 = await pv({ size: 's16_50', industry: 'it' });
  const a3 = await api(ADMIN, 'POST', `/api/businesses/${BIZ}/setup/apply`, { answers: { size: 's16_50', industry: 'it' }, items: allOn(plan3), bundle_version: plan3.bundle_version }, BIZ);
  ok(a3.status === 200, '관리자 적용 200', a3.status);
  ok(a3.body.data?.items.find((i) => i.key === 'perm.qbill_none')?.outcome === 'skipped_not_owner', '관리자: 재무 좁히기 = skipped_not_owner');
  const [bz3] = await q('SELECT permissions FROM businesses WHERE id=:b', { b: BIZ });
  const p3 = typeof bz3.permissions === 'string' ? JSON.parse(bz3.permissions) : bz3.permissions;
  ok(p3?.member_defaults?.qbill !== 'none', '관리자 적용 뒤 재무 기본 그대로');
  const ar = await api(ADMIN, 'POST', `/api/businesses/${BIZ}/setup/runs/${a3.body.data.run_id}/revert`, {}, BIZ);
  ok(ar.status === 403, '관리자 되돌리기 403 (대표만 — 모듈·권한 스위치를 넘지 않게)', ar.status);
  if (a3.body.data?.run_id) await api(OWNER, 'POST', `/api/businesses/${BIZ}/setup/runs/${a3.body.data.run_id}/revert`, {}, BIZ);

  console.log('⑧ 되돌리기는 서비스 칸만 — 적용 뒤 쓴 공개 페이지 소개는 남김');
  const pv8 = await pv({ size: 'solo', industry: 'design' });
  const a8 = await api(OWNER, 'POST', `/api/businesses/${BIZ}/setup/apply`, { answers: { size: 'solo', industry: 'design' }, items: allOn(pv8), bundle_version: pv8.bundle_version }, BIZ);
  ok(a8.body.data?.items.find((i) => i.key === 'page.services')?.outcome === 'updated', '공개 페이지 서비스 초안 적용');
  const [b8] = await q('SELECT permissions FROM businesses WHERE id=:b', { b: BIZ });
  const p8 = typeof b8.permissions === 'string' ? JSON.parse(b8.permissions) : b8.permissions;
  p8.customer_entry.intro = '[확인용] 적용 뒤 쓴 소개';
  await q('UPDATE businesses SET permissions = :p WHERE id = :b', { p: JSON.stringify(p8), b: BIZ });
  const r8 = await api(OWNER, 'POST', `/api/businesses/${BIZ}/setup/runs/${a8.body.data.run_id}/revert`, {}, BIZ);
  const [b9] = await q('SELECT permissions FROM businesses WHERE id=:b', { b: BIZ });
  const p9 = typeof b9.permissions === 'string' ? JSON.parse(b9.permissions) : b9.permissions;
  ok(r8.status === 200 && p9?.customer_entry?.intro === '[확인용] 적용 뒤 쓴 소개', '되돌린 뒤 소개글 그대로', p9?.customer_entry?.intro);
  ok(Array.isArray(p9?.customer_entry?.services) && p9.customer_entry.services.length === 0, '되돌린 뒤 서비스 칸만 비움');
  delete p9.customer_entry;
  await q('UPDATE businesses SET permissions = :p WHERE id = :b', { p: JSON.stringify(p9), b: BIZ });


  console.log('⑤ 막힘');
  const m1 = await api(MEMBER, 'POST', `/api/businesses/${BIZ}/setup/preview`, { answers: { size: 'solo' } }, BIZ);
  ok(m1.status === 403, '멤버 미리보기 403', m1.status);
  const m2 = await api(MEMBER, 'POST', `/api/businesses/${BIZ}/setup/apply`, { answers: { size: 'solo' }, items: [] }, BIZ);
  ok(m2.status === 403, '멤버 적용 403', m2.status);
  const o1 = await api(ADMIN, 'POST', '/api/businesses/7/setup/preview', { answers: { size: 'solo' } }, 7);
  ok(o1.status === 403, '다른 워크스페이스 403', o1.status);
  const o2 = await api(OWNER, 'POST', `/api/businesses/6/setup/runs/${run1}/revert`, {}, 6);
  ok(o2.status === 404, '남의 워크스페이스 적용 번호로 되돌리기 404', o2.status);
  const sk = await api(OWNER, 'PUT', `/api/businesses/${BIZ}/setup/prompt`, { status: 'skipped' }, BIZ);
  ok(sk.status === 200, '건너뛰기 200 (done 이면 바뀌지 않음)', sk.body);

  console.log('⑨ 메일 종류 짐작 · «나중에» 줄');
  const H = require('../services/setupMailHint');
  const hintIs = async (d, provider, preset) => { const h = await H.hintForDomain(d); ok(h.provider === provider && h.preset === preset, `${d} → ${provider}/${preset}`, h); };
  await hintIs('gmail.com', 'google', 'gmail'); await hintIs('naver.com', 'naver', 'naver'); await hintIs('hanmail.net', 'daum', 'daum');
  await hintIs('outlook.kr', 'microsoft', 'outlook'); await hintIs('privaterelay.appleid.com', 'unknown', 'custom'); await hintIs('', 'unknown', 'custom');
  const mxIs = (mx, provider, extra) => { const h = H.classifyMx(mx); ok(h.provider === provider && (!extra || h.imap_prefill === extra), `MX ${mx[0] || '없음'} → ${provider}`, h); };
  mxIs(['aspmx.l.google.com'], 'google'); mxIs(['acme-com.mail.protection.outlook.com'], 'microsoft'); mxIs(['mx1.worksmobile.com'], 'hosted', 'imap.worksmobile.com');
  mxIs(['mail.gmate.co.kr'], 'hosted'); mxIs([], 'unknown');
  await hintIs('google.com', 'google', 'gmail'); // 실제 DNS
  const t0 = Date.now(); await hintIs('no-such-domain-planq-check.invalid', 'unknown', 'custom'); ok(Date.now() - t0 < 2500, '없는 도메인도 2.5초 안', Date.now() - t0);
  const mh = await api(OWNER, 'GET', `/api/businesses/${BIZ}/setup/mail-hint?domain=naver.com`, null, BIZ);
  ok(mh.status === 200 && mh.body.data.provider !== 'naver' && typeof mh.body.data.connected === 'boolean', '대표 200 · 화면이 보낸 도메인은 무시', mh.body);
  const mm = await api(MEMBER, 'GET', `/api/businesses/${BIZ}/setup/mail-hint`, null, BIZ); ok(mm.status === 403, '멤버 메일 짐작 403', mm.status);
  const mo = await api(ADMIN, 'GET', '/api/businesses/7/setup/mail-hint', null, 7); ok(mo.status === 403, '다른 워크스페이스 메일 짐작 403', mo.status);
  const row = async (uid) => (await api(uid, 'GET', `/api/businesses/${BIZ}/onboarding`, null, BIZ)).body.data?.setup_draft;
  ok((await row(OWNER)) === false, 'done = 체크리스트 줄 없음');
  await q("UPDATE businesses SET setup_prompt = 'pending' WHERE id = :b", { b: BIZ });
  await api(OWNER, 'PUT', `/api/businesses/${BIZ}/setup/prompt`, { status: 'skipped' }, BIZ);
  ok((await row(OWNER)) === true && (await row(ADMIN)) === false && (await row(MEMBER)) === false, '«나중에» 뒤 줄 = 대표만');
  await q('UPDATE businesses SET setup_prompt = NULL WHERE id = :b', { b: BIZ });
  ok((await row(OWNER)) === false, '옛 워크스페이스(NULL) = 줄 없음');

  await q("UPDATE businesses SET setup_prompt = 'pending' WHERE id = :b", { b: BIZ });
  console.log(`\n결과: PASS ${pass} / FAIL ${fail}`);
  await sequelize.close();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error(e); await sequelize.close().catch(() => {}); process.exit(1); });
