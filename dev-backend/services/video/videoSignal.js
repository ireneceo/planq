// 영상 공방 화면 신호 — 요청 상태가 바뀌면 플랫폼 관리자 user: 방에 id 만 보낸다(받는 화면이 다시 읽는다).
//   관리자 전용 방이 없어 admin_social signal() 과 같은 방식. 트랜잭션 안이면 커밋 뒤에 보낸다.
const { User } = require('../../models');

async function emitNow(payload) {
  try {
    const io = global.__planqIo || null;
    if (!io) return;
    const admins = await User.findAll({ where: { platform_role: 'platform_admin', status: 'active' }, attributes: ['id'] });
    for (const a of admins) io.to(`user:${a.id}`).emit('video:changed', payload);
  } catch { /* 신호 실패가 저장을 실패시키지 않는다 */ }
}

function videoSignal(payload, t) {
  if (t && typeof t.afterCommit === 'function') t.afterCommit(() => { void emitNow(payload); });
  else void emitNow(payload);
}

module.exports = { videoSignal };
