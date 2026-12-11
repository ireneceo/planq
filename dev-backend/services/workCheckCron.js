// services/workCheckCron.js — «내 업무 점검» 정기 실행 (2026-12-11 · docs/diagnosis/WORK_CHECK_DESIGN.md §6·§13)
//   매시 7분: 읽는 중이던 사람의 첫 결과 · 월요일 09:10(서버 시각): 최근 14일 방문자 주간 갱신. 알림은 앱 안에서만.
// cronalive-exempt: 이 파일은 행을 고르지 않는다 — 고르는 workCheckStore.runPendingTick·runWeekly 가 filterAliveRows 로 지운 워크스페이스를 거른다
const cron = require('node-cron');
const store = require('./workCheckStore');

function initWorkCheckCron(app) {
  cron.schedule('7 * * * *', () => {
    store.runPendingTick(app).then((r) => { if (r.done) console.log('[work-check pending]', r); })
      .catch((e) => console.warn('[work-check pending]', e.message));
  });
  cron.schedule('10 9 * * 1', () => {
    store.runWeekly(app).then((r) => console.log('[work-check weekly]', r))
      .catch((e) => console.warn('[work-check weekly]', e.message));
  });
}

module.exports = { initWorkCheckCron };
