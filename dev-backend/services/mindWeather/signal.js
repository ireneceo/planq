// 내 다른 기기에게 «바뀌었다» 만 알린다 — 내용 없음. 같은 사람 방에 들어와 있는 대리 로그인 창에는 보내지 않는다.
'use strict';
async function changed(io, userId) {
  try {
    if (!io) return;
    for (const s of await io.in(`user:${userId}`).fetchSockets()) if (!s.data.impersonator) s.emit('mind_weather:changed');
  } catch (e) { console.warn('[mind-weather] signal', e.code || e.name); }
}
module.exports = { changed };
