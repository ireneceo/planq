// 월요일 09:00(한국 시간) 깔때기 요약 → 플랫폼 관리자에게만 (docs/START_CALL_DESIGN.md C). 외부 발송이 아니다.
// cronalive-exempt: 워크스페이스를 골라 일을 하지 않는다 — 전체 숫자를 세어 관리자에게 알릴 뿐이고 지운 워크스페이스는 leadFunnel 이 거른다
const cron = require('node-cron');

function initFunnelWeeklyCron() {
  cron.schedule('0 9 * * 1', () => {
    require('./leadFunnel').sendWeekly().then((r) => console.log('[funnel weekly]', r)).catch((e) => console.warn('[funnel weekly]', e.message));
  }, { timezone: 'Asia/Seoul' });
}
module.exports = { initFunnelWeeklyCron };
