// 근무 시간 맞춤 알림 — 푸는 크론·재알림 크론 회귀 (dev DB · ws 6 시험 계정 · 끝나면 지운다). 설계 docs/WORK_HOURS_NOTIFY_DESIGN.md §3-3
//   ① 쉬는 사람의 잡힌 행이 500개를 넘어도 근무 중인 다른 사람 묶음은 풀린다(2026-12-11 Fable 완료 검증 FAIL 차단 1 — 옛 «오래된 행 500개» 상한)
//   ② 풀다 멈춘 행(released_at 있음 · email_escalated_at 없음 · 2분 지남)은 5분 재알림 크론이 다시 집는다(비차단 2)
//   ③ 음성 대조: 방금 풀린 행(2분 안)은 재알림 크론이 집지 않는다(정상 풀기와 두 번 나가지 않게)
// 실행: cd dev-backend && node scripts/check-work-hours-release.js   (dev 전용 — 운영에서 돌리지 않는다)
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { sequelize } = require('../config/database');

const BIZ = 6; const OFF_USER = 16; const ON_USER = 17;
const TAG = '[확인용-whr]';
const q = async (sql, rep) => (await sequelize.query(sql, { replacements: rep }))[0];
let pass = 0; let fail = 0;
function ok(name, cond, extra) { if (cond) { pass += 1; console.log('  ✅', name); } else { fail += 1; console.log('  ❌', name, extra !== undefined ? JSON.stringify(extra) : ''); } }
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
function seoulHour() { return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', hour12: false }).format(new Date())) % 24; }
function sched(on) { const h = (seoulHour() + 12) % 24; const s = {}; for (const d of DAYS) s[d] = on ? [0, 24] : [h, h + 0.5]; return JSON.stringify(s); }

async function setWh(uid, on) {
  await q(`INSERT INTO notification_work_hours (user_id, enabled, timezone, schedule, skip_holidays, skip_leave, created_at, updated_at)
           VALUES (?, 1, 'Asia/Seoul', ?, 0, 0, NOW(), NOW())
           ON DUPLICATE KEY UPDATE enabled=1, schedule=VALUES(schedule), skip_holidays=0, skip_leave=0`, [uid, sched(on)]);
}

(async () => {
  const before = await q('SELECT user_id FROM notification_work_hours WHERE user_id IN (?, ?)', [OFF_USER, ON_USER]);
  if (before.length) { console.log('시험 계정에 설정 행이 이미 있다 — 덮지 않고 멈춘다', before); process.exit(2); }
  try {
    await setWh(OFF_USER, false);
    await setWh(ON_USER, true);

    console.log('① 쉬는 사람 501행 + 근무 중 1행');
    const values = [];
    for (let i = 0; i < 501; i += 1) values.push(`(${OFF_USER}, ${BIZ}, 'task', '${TAG} 쉬는 중 ${i}', DATE_SUB(NOW(), INTERVAL 3 HOUR), NOW(), NOW(), NOW())`);
    await q(`INSERT INTO notifications (user_id, business_id, event_kind, title, held_at, messenger_escalated_at, created_at, updated_at) VALUES ${values.join(',')}`);
    await q(`INSERT INTO notifications (user_id, business_id, event_kind, title, held_at, messenger_escalated_at, created_at, updated_at)
             VALUES (?, ?, 'task', '${TAG} 근무 중', DATE_SUB(NOW(), INTERVAL 1 HOUR), NOW(), NOW(), NOW())`, [ON_USER, BIZ]);
    const res = await require(process.env.WHR_IMPL || '../services/notifyWorkHoursRelease').runOnce();   // WHR_IMPL = 양성 대조용 옛 구현 경로
    const onRow = await q(`SELECT released_at, email_escalated_at FROM notifications WHERE user_id=? AND title=?`, [ON_USER, `${TAG} 근무 중`]);
    ok('근무 중인 사람 묶음이 풀린다(released_at·email_escalated_at)', onRow[0]?.released_at && onRow[0]?.email_escalated_at, { res, onRow });
    const offLeft = await q(`SELECT COUNT(*) n FROM notifications WHERE user_id=? AND title LIKE ? AND released_at IS NULL`, [OFF_USER, `${TAG}%`]);
    ok('쉬는 사람 501행은 그대로 잡혀 있다', Number(offLeft[0].n) === 501, offLeft);

    console.log('② 풀다 멈춘 행 → 재알림 크론이 다시 집는다 / ③ 방금 풀린 행은 안 집는다');
    await q(`INSERT INTO notifications (user_id, business_id, event_kind, title, held_at, released_at, messenger_escalated_at, created_at, updated_at)
             VALUES (?, ?, 'task', '${TAG} 멈춤', DATE_SUB(NOW(), INTERVAL 20 MINUTE), DATE_SUB(NOW(), INTERVAL 3 MINUTE), NOW(), DATE_SUB(NOW(), INTERVAL 20 MINUTE), NOW()),
                    (?, ?, 'task', '${TAG} 방금', DATE_SUB(NOW(), INTERVAL 20 MINUTE), DATE_SUB(NOW(), INTERVAL 30 SECOND), NOW(), DATE_SUB(NOW(), INTERVAL 20 MINUTE), NOW())`, [ON_USER, BIZ, ON_USER, BIZ]);
    await require('../services/unreadEscalationCron').runUnreadEscalation();
    const stuck = await q(`SELECT title, email_escalated_at FROM notifications WHERE user_id=? AND title IN (?, ?) ORDER BY title`, [ON_USER, `${TAG} 멈춤`, `${TAG} 방금`]);
    const m = Object.fromEntries(stuck.map((r) => [r.title.replace(`${TAG} `, ''), r.email_escalated_at]));
    ok('② 멈춘 행은 재알림 크론이 처리(email_escalated_at 찍힘)', !!m['멈춤'], m);
    ok('③ 방금 풀린 행은 안 집음(email_escalated_at NULL)', !m['방금'], m);
  } catch (e) {
    fail += 1; console.error('예외', e);
  } finally {
    await q('DELETE FROM notifications WHERE user_id IN (?, ?) AND title LIKE ?', [OFF_USER, ON_USER, `${TAG}%`]);
    await q('DELETE FROM notification_work_hours WHERE user_id IN (?, ?)', [OFF_USER, ON_USER]);
    console.log(`\n결과 ${pass} 통과 / ${fail} 실패`);
    await sequelize.close();
    process.exit(fail ? 1 : 0);
  }
})();
