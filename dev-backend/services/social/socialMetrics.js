// 스레드 글 반응 숫자 — 읽기 전용 (docs/marketing/scene/STAGE2_DESIGN.md 9 · 금요일 보고 scripts/content-supply/friday.js 가 읽는다).
//   출처: https://developers.facebook.com/docs/threads/insights — GET /{media}/insights?metric=… · 권한 threads_basic + threads_manage_insights ·
//         응답 data[].{name, values[0].value}.
//   social_posts.metrics = {views, likes, replies, reposts, quotes, shares} 중 **받은 것만**(없는 칸을 0 으로 채우지 않는다) + metrics_at.
//   권한 거절·오류 = 아무것도 안 적는다(보고는 «아직 못 읽음»). 발송·준비됨·하루 몫·계정 상태에 영향 0.
//   인스타그램·페이스북·링크드인은 권한이 확인되지 않아 읽지 않는다.
const { Op } = require('sequelize');
const { SocialAccount, SocialPost } = require('../../models');
const { request, scrub } = require('./socialHttp');

const METRICS = ['views', 'likes', 'replies', 'reposts', 'quotes', 'shares'];
const EVERY_MS = 6 * 3600_000;
const DAYS = 30;

function parse(body) {
  const out = {};
  for (const m of (body && Array.isArray(body.data) ? body.data : [])) {
    const v = m && Array.isArray(m.values) && m.values[0] ? m.values[0].value : undefined;
    if (METRICS.includes(m && m.name) && Number.isInteger(v) && v >= 0) out[m.name] = v;
  }
  return Object.keys(out).length ? out : null;
}

async function collect(now = new Date()) {
  const { HOSTS, THREADS_VER } = require('./socialProviders');
  const { accessTokenOf } = require('./socialTokens');
  const res = { read: 0, failed: 0 };
  for (const a of await SocialAccount.findAll({ where: { provider: 'threads', status: 'active' } })) {
    if (!a.getDataValue('access_token_enc')) continue;
    const token = accessTokenOf(a);
    const posts = await SocialPost.findAll({ where: { account_id: a.id, status: 'sent', external_post_id: { [Op.ne]: null }, sent_at: { [Op.gte]: new Date(now.getTime() - DAYS * 86_400_000) } }, attributes: ['id', 'external_post_id'], order: [['sent_at', 'DESC']], limit: 100 });
    for (const p of posts) {
      try {
        const r = await request('GET', `${HOSTS.threadsGraph}/${THREADS_VER}/${encodeURIComponent(p.external_post_id)}/insights`, { query: { metric: METRICS.join(','), access_token: token }, timeoutMs: 10_000, step: 'insights' });
        const m = parse(r.body);
        if (!m) { res.failed += 1; continue; }
        await SocialPost.update({ metrics: m, metrics_at: now }, { where: { id: p.id }, silent: true });
        res.read += 1;
      } catch (e) {
        res.failed += 1; res.why = scrub(e.message);
        if (/^.{0,40}Unsupported get request/i.test(e.message)) continue;   // 스레드에서 지운 글(문구에 «missing permissions» 가 섞여 온다 — 운영 4번 글 실측 2027-01-01). 다음 글은 읽는다
        if (e.tokenInvalid || e.status === 403 || /permission|scope/i.test(e.message)) break;   // 권한이 없으면 나머지도 같다
      }
    }
  }
  return res;
}

let last = 0;
async function collectIfDue() {
  if (Date.now() - last < EVERY_MS) return null;
  last = Date.now();
  return collect();
}

module.exports = { collect, collectIfDue, parse, METRICS };
