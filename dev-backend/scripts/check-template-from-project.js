#!/usr/bin/env node
// «다른 프로젝트 일정 바로 가져오기» 회귀 검사 — 실제 HTTP(3003) + dev DB (routes/task_template_from_project.js, 2026-12-29)
//   시험 워크스페이스 6 에 프로젝트·업무를 만들고 끝에 지운다. 사용: node scripts/check-template-from-project.js
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const { Op } = require('sequelize');
const jwt = require('jsonwebtoken');
const M = require('../models');
const { sequelize } = require('../config/database');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const WS = 6;
let pass = 0; let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${!ok && detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 400) : ''}`); if (ok) pass += 1; else fail += 1; };
const who = async (where) => { const u = await M.User.findOne({ where }); return { id: Number(u.id), tok: jwt.sign({ userId: u.id, email: u.email }, process.env.JWT_SECRET, { expiresIn: '10m' }) }; };
const api = async (u, m, p, b) => {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${u.tok}` }, body: b ? JSON.stringify(b) : undefined });
  return [r.status, await r.json().catch(() => null)];
};
const ymd = (v) => require('../utils/datetime').ymd(v);
const F = '/api/task-templates/from-project';

(async () => {
  if (process.env.NODE_ENV !== 'development') throw new Error('개발 서버에서만');
  const owner = await who({ email: 'owner@test.planq.kr' });
  const m1 = await who({ email: 'member1@test.planq.kr' });
  const m2 = await who({ email: 'member2@test.planq.kr' });
  const projects = []; const tpls = [];
  const mkP = async (name, extra = {}) => { const p = await M.Project.create({ business_id: WS, name: `[시험] ${name}`, owner_user_id: owner.id, visibility: 'members', kind: 'internal', ...extra }); projects.push(p.id); return p; };
  try {
    const src = await mkP('가져올 원본', { status: 'closed', visibility: 'workspace' });
    const hidden = await mkP('숨은 원본');
    const dst = await mkP('받는 곳');
    const dst2 = await mkP('템플릿 비교용');
    const ws1 = await M.ProjectWorkstream.create({ business_id: WS, project_id: src.id, title: '기획', color: '#14B8A6', order_index: 0, created_by: owner.id });
    const mkT = (title, o = {}) => M.Task.create({ business_id: WS, project_id: src.id, title, created_by: owner.id, assignee_id: owner.id, vlevel: 'L3', source: 'manual', ...o });
    const a = await mkT('첫 업무', { start_date: '2026-03-02', due_date: '2026-03-04', status: 'completed', workstream_id: ws1.id, body: '<p>본문</p>', estimated_hours: 3, priority_level: 'high' });
    const b = await mkT('둘째 업무', { start_date: '2026-03-09', due_date: '2026-03-09', assignee_id: m1.id });
    await mkT('날짜 없는 업무');
    await mkT('명단 업무', { start_date: '2026-03-12', due_date: '2026-03-12', vlevel: 'L2', target_member_ids: [owner.id, m2.id] });
    await mkT('남의 비밀', { vlevel: 'L1', created_by: m1.id, assignee_id: m1.id });
    await mkT('내 비밀', { vlevel: 'L1' });
    await M.Task.create({ business_id: WS, project_id: hidden.id, title: '숨은 업무', created_by: owner.id, assignee_id: owner.id, vlevel: 'L3', source: 'manual' });
    await M.TaskLink.create({ task_a_id: Math.min(a.id, b.id), task_b_id: Math.max(a.id, b.id), business_id: WS, created_by: owner.id });
    const snap = async () => JSON.stringify(await M.Task.findAll({ where: { project_id: src.id }, order: ['id'], raw: true }));
    const before = await snap();
    const tplBefore = await M.TaskTemplate.count();

    // 목록
    const list = async (u, q = '') => (await api(u, 'GET', `${F}?business_id=${WS}&limit=500&exclude_project_id=${dst.id}${q}`));
    let [s, j] = await list(owner);
    const row = j.data.find((p) => p.id === src.id);
    check('목록에 원본(종료된 프로젝트도) · 업무 4개', s === 200 && row && row.task_count === 4 && row.status === 'closed', row);
    check('업무 0개 프로젝트는 없음', !j.data.some((p) => p.id === dst2.id));
    check('대표에게는 숨은 프로젝트도', j.data.some((p) => p.id === hidden.id));
    [s, j] = await list(m2);
    check('참여하지 않은 멤버에게 숨은 프로젝트 없음 · 원본은 있음', !j.data.some((p) => p.id === hidden.id) && j.data.some((p) => p.id === src.id));
    check('명단에 든 멤버는 4개', j.data.find((p) => p.id === src.id)?.task_count === 4);
    [s, j] = await list(m1);
    check('명단 밖 멤버는 3개', j.data.find((p) => p.id === src.id)?.task_count === 3, j.data.find((p) => p.id === src.id));
    [s, j] = await list(owner, `&q=${encodeURIComponent('가져올 원본')}`);
    check('이름 검색', j.data.some((p) => p.id === src.id) && j.data.every((p) => p.name.includes('가져올 원본')));

    // 상세
    [s, j] = await api(owner, 'GET', `${F}/${src.id}?business_id=${WS}&target_project_id=${dst.id}`);
    const d = j.data; const it = (t) => d.items.find((x) => x.title === t);
    check('상세 4개 · 비밀 업무 제외 · 내 비밀 1개 알림', s === 200 && d.items.length === 4 && !JSON.stringify(d).includes('비밀') && d.private_skipped === 1, d);
    check('날짜 간격 · 날짜 없음', it('첫 업무').start_offset_days === 0 && it('첫 업무').duration_days === 2 && it('둘째 업무').start_offset_days === 7 && it('날짜 없는 업무').start_offset_days === null && d.undated === 1 && d.total_duration_days === 10);
    check('원래 담당자가 기본값', Object.values(d.assignee_defaults).map(Number).sort().join() === [owner.id, m1.id].sort().join() && d.assignee_defaults[it('둘째 업무').role_hint] === m1.id, d.assignee_defaults);
    check('사람 번호·명단은 안 나감', !('assignee_id' in d.items[0]) && !JSON.stringify(d.items).includes('target_member_ids'));
    [s, j] = await api(owner, 'GET', `${F}/${src.id}?business_id=${WS}&exclude_done=true`);
    check('완료 빼기 3개', j.data.items.length === 3 && !j.data.items.some((x) => x.title === '첫 업무'));
    [s, j] = await api(owner, 'GET', `${F}/${dst2.id}?business_id=${WS}`);
    check('빈 프로젝트는 오류 아닌 0개', s === 200 && j.data.items.length === 0);

    // 권한
    const body = { business_id: WS, project_id: dst.id, start_date: '2027-01-04' };
    const other = await M.Project.findOne({ where: { business_id: { [Op.ne]: WS } } });
    check('숨은 원본 404(보기·넣기)', (await api(m2, 'GET', `${F}/${hidden.id}?business_id=${WS}`))[0] === 404 && (await api(m2, 'POST', `${F}/${hidden.id}/apply`, { ...body, project_id: null }))[0] === 404);
    check('숨은 받는 곳 404', (await api(m2, 'POST', `${F}/${src.id}/apply`, body))[0] === 404);
    check('다른 워크스페이스 원본 404', (await api(owner, 'GET', `${F}/${other.id}?business_id=${WS}`))[0] === 404 && (await api(owner, 'POST', `${F}/${other.id}/apply`, body))[0] === 404);
    check('다른 워크스페이스 받는 곳 404', (await api(owner, 'POST', `${F}/${src.id}/apply`, { ...body, project_id: other.id }))[0] === 404);
    check('숨은 프로젝트 템플릿 저장도 막힘', [403, 404].includes((await api(m2, 'POST', `${F}/${hidden.id}`, { name: 'x' }))[0]));
    const [cl] = await sequelize.query('SELECT c.user_id id FROM clients c WHERE c.business_id=? AND c.user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM business_members b WHERE b.business_id=c.business_id AND b.user_id=c.user_id) LIMIT 1', { replacements: [WS], type: sequelize.QueryTypes.SELECT });
    if (cl) {
      const c = await who({ id: cl.id });
      const codes = [(await list(c))[0], (await api(c, 'GET', `${F}/${src.id}?business_id=${WS}`))[0], (await api(c, 'POST', `${F}/${src.id}/apply`, body))[0], (await api(c, 'POST', `${F}/${src.id}`, { name: 'x' }))[0]];
      check('고객은 넷 다 403', codes.every((x) => x === 403), codes);
    } else check('고객 403 — 시험할 고객이 없음(미측정)', false);
    const outsider = await M.User.findOne({ where: { id: { [Op.notIn]: sequelize.literal(`(SELECT user_id FROM business_members WHERE business_id=${WS} AND user_id IS NOT NULL UNION SELECT user_id FROM clients WHERE business_id=${WS} AND user_id IS NOT NULL)`) } } });
    const hint = it('둘째 업무').role_hint;
    [s, j] = await api(owner, 'POST', `${F}/${src.id}/apply`, { ...body, assignee_map: { [hint]: outsider.id } });
    check('워크스페이스 밖 사람 담당 400', s === 400 && j.message === 'invalid_assignee', [s, j]);
    check('거절된 요청은 업무를 만들지 않음', (await M.Task.count({ where: { project_id: dst.id } })) === 0);
    check('날짜 형식·끝<시작 400', (await api(owner, 'POST', `${F}/${src.id}/apply`, { ...body, start_date: '내일' }))[0] === 400 && (await api(owner, 'POST', `${F}/${src.id}/apply`, { ...body, end_date: '2027-01-01' }))[0] === 400);

    // 넣기 — 미리보기 = 실제 · 기간 맞춤
    const range = { ...body, end_date: '2027-01-24' };
    const [, dry] = await api(owner, 'POST', `${F}/${src.id}/apply`, { ...range, dry_run: true });
    check('미리보기는 만들지 않음', (await M.Task.count({ where: { project_id: dst.id } })) === 0);
    [s, j] = await api(owner, 'POST', `${F}/${src.id}/apply`, range);
    const made = await M.Task.findAll({ where: { project_id: dst.id }, order: ['id'] });
    const mt = (t) => made.find((x) => x.title === t);
    check('4개 생김', s === 200 && j.data.count === 4 && made.length === 4, [s, j?.message]);
    check('미리보기 날짜 = 실제 날짜', made.every((t, i) => ymd(t.start_date) === dry.data.items[i].start_date && ymd(t.due_date) === dry.data.items[i].due_date) && ymd(mt('첫 업무').start_date) === '2027-01-04');
    check('끝날짜에 끝남', made.map((t) => ymd(t.due_date)).filter(Boolean).sort().pop() === '2027-01-24');
    check('담당자 유지 · 상태는 새로 시작', Number(mt('둘째 업무').assignee_id) === m1.id && mt('첫 업무').status !== 'completed' && !mt('첫 업무').completed_at);
    check('본문·중요도·예상 시간', mt('첫 업무').body === '<p>본문</p>' && mt('첫 업무').priority_level === 'high' && Number(mt('첫 업무').estimated_hours) === 3);
    const g = await M.ProjectWorkstream.findByPk(mt('첫 업무').workstream_id);
    check('추진과제는 받는 프로젝트 것', g && g.title === '기획' && Number(g.project_id) === dst.id);
    check('업무 연결', (await M.TaskLink.count({ where: { task_a_id: made.map((x) => x.id), task_b_id: made.map((x) => x.id) } })) === 1);
    check('특정 멤버 명단 유지(공개 범위 안 넓힘)', mt('명단 업무').vlevel === 'L2' && JSON.stringify(mt('명단 업무').target_member_ids) === JSON.stringify([owner.id, m2.id]));
    check('저장된 템플릿 0개 늘어남', (await M.TaskTemplate.count()) === tplBefore);
    check('원본 그대로', (await snap()) === before);

    // 담당자 비움 = 나 · 프로젝트 없이 넣기
    [s, j] = await api(m2, 'POST', `${F}/${src.id}/apply`, { business_id: WS, start_date: '2027-02-01', exclude_done: true, assignee_map: { [hint]: null } });
    const loose = (j.data?.created || []);
    try {
      check('프로젝트 없이 · 비우면 나 · 명단 유지', s === 200 && loose.length === 3 && Number(loose.find((x) => x.title === '둘째 업무').assignee_id) === m2.id && loose.find((x) => x.title === '명단 업무').vlevel === 'L2', [s, j?.message, loose.length]);
    } finally { await M.Task.destroy({ where: { id: loose.map((x) => x.id) } }); }

    // 회귀 — 저장 → 템플릿 적용(담당자 매핑 없음)
    [s, j] = await api(owner, 'POST', `${F}/${src.id}`, { name: '[시험] 저장 회귀' });
    if (j.data?.id) tpls.push(j.data.id);
    check('템플릿 저장 201 · 4개 · 담당자는 직무로만', s === 201 && j.data.items.length === 4 && j.data.total_duration_days === 10 && j.data.items.every((x) => x.role_hint !== hint || !hint) && Number(j.data.source_project_id) === src.id, [s, j?.message]);
    const [s2, j2] = await api(owner, 'POST', `/api/task-templates/${tpls[0]}/apply`, { ...body, project_id: dst2.id });
    check('템플릿 적용 4개 · 사용 횟수 +1', s2 === 200 && j2.data.count === 4 && j2.data.template_id === tpls[0] && (await M.TaskTemplate.findByPk(tpls[0])).usage_count === 1, [s2, j2?.message]);
    check('번호가 아닌 주소는 404', (await Promise.all([['GET', `${F}/abc?business_id=${WS}`], ['POST', `${F}/abc/apply`, body], ['POST', `${F}/abc`, { name: 'x' }]].map((x) => api(owner, ...x)))).every((x) => x[0] === 404));
    // 직무 자동 매칭 — 해제된 멤버는 담당이 되지 않는다(있는 멤버는 된다 = 대조군)
    const bm = await M.BusinessMember.findOne({ where: { business_id: WS, user_id: m2.id } });
    const keep = { job_title: bm.job_title, removed_at: bm.removed_at };
    const viaRole = async () => {
      const r = await require('../services/templateApply').applyItems({ workstreams: [], items: [{ order_index: 0, title: '직무', start_offset_days: null, duration_days: null, role_hint: '검사직무zz', vlevel: 'L3' }], businessId: WS, projectId: dst2.id, startDate: '2027-01-04', actorUserId: owner.id });
      return Number(r.created[0].assignee_id);
    };
    try {
      await M.BusinessMember.update({ job_title: '검사직무zz' }, { where: { id: bm.id } });
      const live = await viaRole();
      await M.BusinessMember.update({ removed_at: new Date() }, { where: { id: bm.id } });
      const gone = await viaRole();
      check('직무 매칭: 있는 멤버 → 그 사람 · 해제된 멤버 → 나', live === m2.id && gone === owner.id, [live, gone]);
    } finally { await M.BusinessMember.unscoped().update(keep, { where: { id: bm.id } }); }   // unscoped — 기본 조회가 해제된 멤버를 숨겨 되돌리기가 0건이 됐다(시험 계정이 해제된 채 남음)
    check('템플릿 상세 주소 안 가려짐', (await api(owner, 'GET', `/api/task-templates/${tpls[0]}`))[1]?.data?.items?.length === 4);
  } finally {
    if (tpls.length) await M.TaskTemplate.destroy({ where: { id: tpls } });
    const ids = (await M.Task.findAll({ where: { project_id: projects }, attributes: ['id'], raw: true })).map((t) => t.id);
    if (ids.length) { await M.TaskLink.destroy({ where: { task_a_id: ids } }); await M.Task.destroy({ where: { id: ids } }); }
    await M.ProjectWorkstream.destroy({ where: { project_id: projects } });
    await M.Project.destroy({ where: { id: projects } });
  }
  console.log(`\n통과 ${pass} · 실패 ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
