// 결재자 지정 회귀 — 실 HTTP(3003) + dev DB(ws 6 시험 계정). 끝나면 역할·행을 원래대로 돌린다. 설계 docs/APPROVERS_DESIGN.md
// 실행: cd dev-backend && node scripts/check-approvers.js  (dev 전용 — 운영에서 돌리지 않는다: 시험 계정 역할을 잠깐 바꾼다)
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const jwt = require('jsonwebtoken');
const { sequelize } = require('../config/database');
const BASE = 'http://127.0.0.1:3003';
const BIZ = 6; const O = 15; const A = 16; const B = 17; const M = 1012902; const P = 14; const CL = 18;
const tok = (id) => jwt.sign({ userId: id }, process.env.JWT_SECRET, { expiresIn: '15m' });
const q = async (sql, rep) => (await sequelize.query(sql, { replacements: rep }))[0];
async function api(uid, method, path, body) {
  const r = await fetch(BASE + path, { method, headers: { Authorization: `Bearer ${tok(uid)}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  return { s: r.status, j };
}
let pass = 0; let fail = 0;
function ok(name, cond, extra) { if (cond) { pass += 1; console.log('  ✅', name); } else { fail += 1; console.log('  ❌', name, extra !== undefined ? JSON.stringify(extra) : ''); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const createdLeave = []; const createdFix = []; const createdJoin = [];
let dayN = 0;
function nextDate() { // 2027-03 의 평일
  for (;;) { dayN += 1; const d = new Date(Date.UTC(2027, 2, dayN)); const w = d.getUTCDay(); if (w !== 0 && w !== 6) return d.toISOString().slice(0, 10); }
}
async function newLeave(uid) {
  const d = nextDate();
  const r = await api(uid, 'POST', '/api/leave/requests', { business_id: BIZ, leave_type_id: 10, unit: 'full_day', start_date: d, end_date: d, reason: '[확인용] 결재자 시험' });
  if (r.s !== 201) throw new Error('leave create ' + JSON.stringify(r));
  createdLeave.push(r.j.data.id);
  await sleep(600);
  return r.j.data.id;
}
async function leaveNotified(id) {
  return (await q("SELECT user_id FROM notifications WHERE entity_type='leave_request' AND entity_id=? ORDER BY user_id", [id])).map((r) => r.user_id);
}
async function setApprovers(kind, ids, as = O) { return api(as, 'PUT', `/api/businesses/${BIZ}/approvers/${kind}`, { user_ids: ids }); }
async function dashLeave(uid) {
  const r = await api(uid, 'GET', `/api/dashboard/todo?business_id=${BIZ}`);
  if (r.j?.data?.attendanceCount === undefined) console.log('   dash', uid, r.s, JSON.stringify(r.j).slice(0, 200));
  return r.j?.data?.attendanceCount;
}

if (process.env.NODE_ENV === 'production') { console.error('dev 전용'); process.exit(1); }
(async () => {
  const orig = await q('SELECT user_id, role FROM business_members WHERE business_id=? AND user_id IN (?)', [BIZ, [A, B]]);
  try {
    await q("UPDATE business_members SET role='admin' WHERE business_id=? AND user_id IN (?)", [BIZ, [A, B]]);
    await q('DELETE FROM approval_approvers WHERE business_id=?', [BIZ]);

    console.log('1. 대조군 — 지정 없음 = 옛 동작');
    let id = await newLeave(M);
    ok('알림 = 대표+관리자 2명', JSON.stringify(await leaveNotified(id)) === JSON.stringify([O, A, B]), await leaveNotified(id));
    ok('B 승인 200', (await api(B, 'POST', `/api/leave/requests/${id}/approve`, {})).s === 200);
    id = await newLeave(A);
    ok('A 자기 것 403 self', (await api(A, 'POST', `/api/leave/requests/${id}/approve`, {})).j.message === 'self_decision_forbidden');
    ok('B 가 A 것 반려 200', (await api(B, 'POST', `/api/leave/requests/${id}/reject`, {})).s === 200);
    id = await newLeave(O);
    ok('대표 자가 승인 200', (await api(O, 'POST', `/api/leave/requests/${id}/approve`, {})).s === 200);

    console.log('12. 설정 PUT 검증');
    ok('관리자 A PUT 403', (await setApprovers('leave', [A], A)).s === 403);
    ok('멤버 M PUT 403', (await setApprovers('leave', [A], M)).s === 403);
    ok('멤버를 지정 400', (await setApprovers('leave', [M])).j.message === 'approver_must_be_manager');
    ok('다른 워크스페이스 사람 400', (await setApprovers('leave', [CL])).s === 400);
    ok('잘못된 kind 400', (await setApprovers('nope', [A])).j.message === 'invalid_kind');
    const before = (await q('SELECT COUNT(*) n FROM audit_logs WHERE action=?', ['approval.approvers_update']))[0].n;
    const put = await setApprovers('leave', [A]);
    ok('대표 PUT 200 + 재조회 일치', put.s === 200 && put.j.data.kinds.leave.approvers.map((p) => p.user_id).join() === String(A), put.j);
    const after = (await q('SELECT COUNT(*) n FROM audit_logs WHERE action=?', ['approval.approvers_update']))[0].n;
    ok('감사 1행', Number(after) === Number(before) + 1, { before, after });
    const g = await api(B, 'GET', `/api/businesses/${BIZ}/approvers`);
    ok('관리자 GET 200 + can_edit false', g.s === 200 && g.j.data.can_edit === false);
    ok('멤버 GET 403', (await api(M, 'GET', `/api/businesses/${BIZ}/approvers`)).s === 403);
    ok('플랫폼 관리자 PUT 200', (await setApprovers('leave', [A], P)).s === 200);

    console.log('2~4. 지정 {A}');
    id = await newLeave(M);
    ok('알림 = A 만', JSON.stringify(await leaveNotified(id)) === JSON.stringify([A]), await leaveNotified(id));
    ok('대시보드 A=1·B=0·대표=0', (await dashLeave(A)) === 1 && (await dashLeave(B)) === 0 && (await dashLeave(O)) === 0, [await dashLeave(A), await dashLeave(B), await dashLeave(O)]);
    let lst = await api(B, 'GET', `/api/leave/requests?business_id=${BIZ}&scope=all&status=pending`);
    ok('B 목록 200 + can_decide false', lst.s === 200 && lst.j.data.find((r) => r.id === id)?.can_decide === false);
    lst = await api(A, 'GET', `/api/leave/requests?business_id=${BIZ}&scope=all&status=pending`);
    ok('A 목록 can_decide true', lst.j.data.find((r) => r.id === id)?.can_decide === true);
    let r = await api(B, 'POST', `/api/leave/requests/${id}/approve`, {});
    ok('B 승인 403 not_designated', r.s === 403 && r.j.message === 'not_designated_approver', r);
    ok('B 반려 403', (await api(B, 'POST', `/api/leave/requests/${id}/reject`, {})).s === 403);
    ok('A 승인 200', (await api(A, 'POST', `/api/leave/requests/${id}/approve`, {})).s === 200);
    console.log('9. 취소');
    ok('B 가 승인된 휴가 취소 403', (await api(B, 'POST', `/api/leave/requests/${id}/cancel`, {})).s === 403);
    ok('본인 M 취소 200', (await api(M, 'POST', `/api/leave/requests/${id}/cancel`, {})).s === 200);
    id = await newLeave(M);
    ok('대표(비지정) 승인 200', (await api(O, 'POST', `/api/leave/requests/${id}/approve`, {})).s === 200);
    id = await newLeave(M);
    // 플랫폼 관리자: 휴가 라우트 requireMember 가 req.user.role(정의 안 됨)로 범위를 읽어 원래부터 비멤버 플랫폼 관리자를 403 으로 막는다(옛 동작 — 이번 변경 밖).
    r = await api(P, 'POST', `/api/leave/requests/${id}/reject`, {});
    ok('플랫폼 관리자(비멤버) 휴가 결정 — 옛 동작 그대로 403', r.s === 403, r);
    ok('대표 반려 200', (await api(O, 'POST', `/api/leave/requests/${id}/reject`, {})).s === 200);

    console.log('5. 지정 {A}, A 가 신청');
    id = await newLeave(A);
    ok('알림 = 대표', JSON.stringify(await leaveNotified(id)) === JSON.stringify([O]), await leaveNotified(id));
    ok('A 자가 403', (await api(A, 'POST', `/api/leave/requests/${id}/approve`, {})).s === 403);
    ok('대표 승인 200', (await api(O, 'POST', `/api/leave/requests/${id}/approve`, {})).s === 200);

    console.log('6. 지정 {대표}, 대표 신청');
    await setApprovers('leave', [O]);
    id = await newLeave(O);
    ok('알림 0건', (await leaveNotified(id)).length === 0, await leaveNotified(id));
    ok('대표 자가 200', (await api(O, 'POST', `/api/leave/requests/${id}/approve`, {})).s === 200);

    console.log('7. 지정 {A}, A 강등 → 닫힘(대표만)');
    await setApprovers('leave', [A]);
    await q("UPDATE business_members SET role='member' WHERE business_id=? AND user_id=?", [BIZ, A]);
    id = await newLeave(M);
    ok('알림 = 대표', JSON.stringify(await leaveNotified(id)) === JSON.stringify([O]), await leaveNotified(id));
    ok('B 403(닫힘)', (await api(B, 'POST', `/api/leave/requests/${id}/approve`, {})).s === 403);
    const gs = await api(O, 'GET', `/api/businesses/${BIZ}/approvers`);
    ok('설정 owner_only 경고 + A 관리자 아님', gs.j.data.kinds.leave.owner_only === true && gs.j.data.kinds.leave.approvers[0].is_manager === false);
    await q("UPDATE business_members SET role='admin' WHERE business_id=? AND user_id=?", [BIZ, A]);
    ok('A 재승격 → 다시 유효, A 승인 200', (await api(A, 'POST', `/api/leave/requests/${id}/approve`, {})).s === 200);

    console.log('8. 대기 중 지정 변경');
    await setApprovers('leave', []);
    id = await newLeave(M);
    const n0 = (await leaveNotified(id)).length;
    await setApprovers('leave', [A]);
    await sleep(500);
    ok('재알림 0건', (await leaveNotified(id)).length === n0);
    ok('즉시 새 규칙 — B 403', (await api(B, 'POST', `/api/leave/requests/${id}/approve`, {})).s === 403);
    ok('빈 배열 = 지정 해제 → B 200', (await setApprovers('leave', [])).s === 200 && (await api(B, 'POST', `/api/leave/requests/${id}/reject`, {})).s === 200);

    console.log('10. 근태 수정');
    const mk = async (uid, status) => {
      const [res] = await sequelize.query(`INSERT INTO attendance_fix_requests (business_id,user_id,attendance_day_id,work_date,origin,\`before\`,events,reason,status,created_at,updated_at)
        VALUES (?,?,?,?,'manual','{}','[]','[확인용] 결재자 시험',?,NOW(),NOW())`, { replacements: [BIZ, uid, 2348, '2026-12-07', status] });
      createdFix.push(res); return res;
    };
    await setApprovers('attendance_fix', [A]);
    let f1 = await mk(M, 'applied');
    r = await api(B, 'POST', '/api/attendance/fix-requests/confirm', { business_id: BIZ, ids: [f1] });
    ok('끔 모드 확인함 — B 건너뜀', r.s === 200 && r.j.data.confirmed === 0 && r.j.data.not_designated === 1, r.j);
    r = await api(A, 'POST', '/api/attendance/fix-requests/confirm', { business_id: BIZ, ids: [f1] });
    ok('A 확인함 1', r.j.data?.confirmed === 1, r.j);
    let f2 = await mk(M, 'pending');
    r = await api(B, 'POST', `/api/attendance/fix-requests/${f2}/reject`, { business_id: BIZ, decide_note: 'x' });
    ok('켬 모드 B 반려 403', r.s === 403 && r.j.message === 'not_designated_approver', r);
    r = await api(A, 'POST', `/api/attendance/fix-requests/${f2}/reject`, { business_id: BIZ, decide_note: 'x' });
    ok('A 반려 200', r.s === 200, r);
    const f3 = await mk(M, 'pending');
    lst = await api(B, 'GET', `/api/attendance/fix-requests?business_id=${BIZ}&scope=all&status=pending`);
    ok('근태 목록 B can_decide false', lst.j.data.find((x) => x.id === f3)?.can_decide === false, lst.j.data?.find((x) => x.id === f3));
    const RA = await require('../services/approvers').resolver(BIZ, 'attendance_fix');
    ok('근태 알림 대상 = A', JSON.stringify(RA.targets(M)) === JSON.stringify([A]));
    await setApprovers('attendance_fix', []);
    const R0 = await require('../services/approvers').resolver(BIZ, 'attendance_fix');
    ok('근태 대조군 알림 대상 = 대표+관리자', JSON.stringify(R0.targets(M).sort((a, b) => a - b)) === JSON.stringify([O, A, B]));
    r = await api(B, 'POST', `/api/attendance/fix-requests/${f3}/reject`, { business_id: BIZ, decide_note: 'x' });
    ok('근태 대조군 B 반려 200', r.s === 200, r);

    console.log('11. 참여 신청');
    await q('DELETE FROM workspace_join_requests WHERE business_id=? AND user_id=?', [BIZ, CL]);
    const [jr] = await sequelize.query(`INSERT INTO workspace_join_requests (business_id,user_id,source,status,message,requested_at,expires_at,created_at,updated_at)
      VALUES (?,?,'code','pending','[확인용]',NOW(),DATE_ADD(NOW(), INTERVAL 1 DAY),NOW(),NOW())`, { replacements: [BIZ, CL] });
    createdJoin.push(jr);
    await setApprovers('join', [A]);
    let jl = await api(B, 'GET', `/api/businesses/${BIZ}/join-requests`);
    ok('B 목록 200 + can_decide false', jl.s === 200 && jl.j.data.can_decide === false, jl);
    jl = await api(A, 'GET', `/api/businesses/${BIZ}/join-requests`);
    ok('A can_decide true', jl.j.data.can_decide === true);
    ok('B 승인 403', (await api(B, 'POST', `/api/businesses/${BIZ}/join-requests/${jr}/approve`, {})).s === 403);
    ok('B 거절 403', (await api(B, 'POST', `/api/businesses/${BIZ}/join-requests/${jr}/reject`, {})).s === 403);
    ok('A 거절 200', (await api(A, 'POST', `/api/businesses/${BIZ}/join-requests/${jr}/reject`, {})).s === 200);
    const RJ = await require('../services/approvers').resolver(BIZ, 'join');
    ok('참여 알림 대상 = A', JSON.stringify(RJ.targets(CL)) === JSON.stringify([A]));
    await setApprovers('join', []);
    const RJ0 = await require('../services/approvers').resolver(BIZ, 'join');
    ok('참여 대조군 대상 = 대표+관리자', JSON.stringify(RJ0.targets(CL).sort((a, b) => a - b)) === JSON.stringify([O, A, B]));

    console.log('격리 — 다른 워크스페이스 행 불변');
    const other = (await q('SELECT COUNT(*) n FROM approval_approvers WHERE business_id<>?', [BIZ]))[0].n;
    ok('ws 7 등 다른 행 0', Number(other) === 0, other);
    ok('남의 워크스페이스(7) GET — 멤버 아닌 M 403', (await api(M, 'GET', '/api/businesses/7/approvers')).s === 403);
  } catch (e) { fail += 1; console.error('ERR', e); } finally {
    for (const o of orig) await q('UPDATE business_members SET role=? WHERE business_id=? AND user_id=?', [o.role, BIZ, o.user_id]);
    await q('DELETE FROM approval_approvers WHERE business_id=?', [BIZ]);
    if (createdLeave.length) {
      await q("DELETE FROM notifications WHERE entity_type='leave_request' AND entity_id IN (?)", [createdLeave]);
      await q('DELETE FROM leave_requests WHERE id IN (?)', [createdLeave]);
    }
    if (createdFix.length) await q('DELETE FROM attendance_fix_requests WHERE id IN (?)', [createdFix]);
    if (createdJoin.length) await q('DELETE FROM workspace_join_requests WHERE id IN (?)', [createdJoin]);
    console.log(`\n결과: ${pass} 통과 · ${fail} 실패`);
    process.exit(fail ? 1 : 0);
  }
})();
