// 화면 그림 두 장이 얼마나 달라졌나 — 도움말 그림(wiki-shots.js)과 영상 다시 만들기(video-refresh.js)가 같은 자로 잰다.
const sharp = require('/opt/planq/dev-backend/node_modules/sharp');

/** 달라진 넓이 비율(0~1) — 작게 줄여 흑백으로 견준다 */
async function changedRatio(a, b) {
  const px = (x) => sharp(x).resize(360, 225, { fit: 'fill' }).greyscale().raw().toBuffer();
  const [p, q] = await Promise.all([px(a), px(b)]);
  let n = 0;
  for (let i = 0; i < p.length; i++) if (Math.abs(p[i] - q[i]) > 24) n += 1;
  return n / p.length;
}

module.exports = { changedRatio };
