// SNS 발송 알림·신호 한 곳 — 관리자 알림(종·푸시·메일 = platformNotify) · 관리자 화면 신호(social:changed).
//   socialSender · socialAutoOff · video/youtubeUpload 가 같이 쓴다(docs/SNS_AUTOPILOT_DESIGN.md §3.6 · §6).
//   신호는 행 대신 id 만 — 받는 화면이 다시 읽는다. 알림·신호 실패가 발송 판정을 바꾸지 않는다.

function signal(payload) {
  try {
    const io = global.__planqIo;
    if (!io) return;
    require('../../models').User.findAll({ where: { platform_role: 'platform_admin', status: 'active' }, attributes: ['id'] })
      .then((admins) => { for (const a of admins) io.to(`user:${a.id}`).emit('social:changed', payload); }).catch(() => {});
  } catch { /* 신호 실패는 무시 */ }
}

async function notifyAdmins(title, body) {
  try {
    const { notifyPlatformAdmins } = require('../platformNotify');
    await notifyPlatformAdmins({ eventKind: 'system', title, body, link: '/admin/social', ctaLabel: 'SNS 발송 열기' });
  } catch { /* 알림 실패가 발송 판정을 바꾸지 않는다 */ }
}

module.exports = { signal, notifyAdmins };
