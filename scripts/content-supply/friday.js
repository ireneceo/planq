#!/usr/bin/env node
// 금요일 보고 숫자 — 운영을 읽기만 한다(SELECT · services/leadFunnel). 이메일·이름·문의 내용은 찍지 않는다.
//   신청 수의 정의는 services/leadFunnel 한 곳(내부·스팸 제외). 그 파일이 아직 운영에 없으면 문의함을 그대로 세고 «정의 전» 이라고 적는다.
//   글별 반응은 social_posts.metrics 에 숫자가 있을 때만 — 없으면 «아직 못 읽음».
//   «반응 좋은 글» 은 올린 지 48시간이 지난 글끼리만 견준다(지난주 금요일 글부터). 합계 = 좋아요+답글+다시 올림+인용+공유, 같으면 조회 수.
//   숫자 있는 글이 3편이 안 되면 순위를 내지 않는다(짐작으로 만들지 않는다).
//   사용: node scripts/content-supply/friday.js
const { spawnSync } = require('child_process');

const SUM = ['likes', 'replies', 'reposts', 'quotes', 'shares'];
/** 반응 좋은 글 3편 — 합계와 받은 숫자를 그대로 같이 준다. 3편이 안 되면 «아직 못 읽음» */
function rank(posts) {
  const got = posts.filter((p) => p.metrics && typeof p.metrics === 'object' && SUM.some((k) => Number.isFinite(p.metrics[k])));
  if (got.length < 3) return `아직 못 읽음(48시간 지난 글 ${posts.length}편 중 숫자 있는 글 ${got.length}편 — 3편부터 고른다)`;
  // 우리가 단 링크 답글 1개는 반응이 아니다 · 반응도 조회도 0 인 글은 «좋았던 글» 로 뽑지 않는다
  const score = (p) => SUM.reduce((n, k) => n + (Number(p.metrics[k]) || 0), 0) - (p.own_reply && Number(p.metrics.replies) > 0 ? 1 : 0);
  const live = got.map((p) => ({ ...p, sum: score(p) })).filter((p) => p.sum > 0 || Number(p.metrics.views) > 0);
  if (!live.length) return `반응 없음(숫자 있는 글 ${got.length}편 모두 0)`;
  return live.sort((a, b) => b.sum - a.sum || (Number(b.metrics.views) || 0) - (Number(a.metrics.views) || 0)).slice(0, 3);
}
module.exports = { rank };

const REMOTE = `
require('dotenv').config({ quiet: true });
const { sequelize } = require('./config/database');
const q = async (s, replacements) => (await sequelize.query(s, { replacements, logging: false }))[0];
(async () => {
  const KST = 9 * 3600000, DAY = 86400000;
  const k = new Date(Date.now() + KST);
  const mon = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - ((k.getUTCDay() + 6) % 7) * DAY - KST);
  const day = new Date(mon.getTime() + KST).toISOString().slice(0, 10);
  const out = { week_from: day };
  let lf = null;
  try { lf = require('./services/leadFunnel'); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
  if (lf) {
    const f = await lf.funnel();
    const w = f.weeks[f.weeks.length - 1];
    Object.assign(out, { requests: w.requests, signups: w.call.signups + w.direct.signups, start_call_views: w.start_call_views });
  } else {
    const [r] = await q("SELECT COUNT(DISTINCT LOWER(from_email)) n FROM contact_inquiries WHERE kind='onboarding_call' AND status<>'spam' AND created_at>=:mon", { mon });
    const [u] = await q("SELECT COUNT(*) n FROM users WHERE created_at>=:mon AND is_guest=0 AND is_ai=0", { mon });
    Object.assign(out, { requests: { n: r.n }, signups: u.n, note: '정의 전(내부·시험 계정이 섞일 수 있음)' });
  }
  out.visits = await q("SELECT source, SUM(views) views FROM landing_visits WHERE visit_date>=:day AND source REGEXP 'threads|instagram|facebook|linkedin|youtube|naver|lab' GROUP BY source ORDER BY views DESC", { day });
  const posts = await q("SELECT id, provider, sent_at, metrics, body FROM social_posts WHERE lang='ko' AND provider<>'youtube' AND status='sent' AND sent_at>=:mon ORDER BY sent_at", { mon });
  out.posts = posts.map((p) => ({ id: p.id, provider: p.provider, sent_at: p.sent_at, first_line: String(p.body || '').split('\\n')[0].slice(0, 120), metrics: p.metrics || '아직 못 읽음' }));
  const ripe = await q("SELECT id, provider, sent_at, metrics, metrics_at, reply_state, body FROM social_posts WHERE lang='ko' AND provider='threads' AND status='sent' AND sent_at >= :from AND sent_at < :to ORDER BY sent_at", { from: new Date(mon.getTime() - 3 * DAY), to: new Date(Date.now() - 2 * DAY) });
  out.ripe = ripe.map((p) => ({ id: p.id, sent_at: p.sent_at, first_line: String(p.body || '').split('\\n')[0].slice(0, 120), metrics: p.metrics, metrics_at: p.metrics_at, own_reply: p.reply_state === 'done' }));
  // 다음 주 글 — 아직 안 나간 장면 글 앞 3편(뺀 것 제외). 서버에 장면 글 길이 나가기 전이면 파일의 앞 3편
  let scenes = null;
  try { scenes = require('./services/social/socialScene').SCENES; } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
  if (scenes) {
    const done = new Set((await q("SELECT supply_ref FROM social_posts WHERE supply_ref LIKE 'scene:%' AND (status IN ('sent','canceled') OR supply_hold='skipped_by_admin')")).map((r) => Number(r.supply_ref.slice(6))));
    out.next_scenes = scenes.filter((x) => !done.has(x.n)).slice(0, 3).map((x) => ({ n: x.n, first_line: x.body.split('\\n')[0] }));
  } else out.next_scenes = '서버에 장면 글 길이 아직 없음 — scene/posts.json 앞 3편';
  console.log('@@' + JSON.stringify(out, null, 2));
  process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
`;

if (require.main !== module) return;
const r = spawnSync('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', '87.106.78.146', 'cd /opt/planq/backend && node -'], { input: REMOTE, encoding: 'utf8', timeout: 60_000 });
const at = String(r.stdout || '').indexOf('@@{');
if (r.status !== 0 || at < 0) { console.error(`운영 읽기 실패: ${String(r.stderr || r.error || '').slice(-300)}`); process.exit(1); }
const { ripe, ...out } = JSON.parse(r.stdout.slice(at + 2));
console.log(JSON.stringify({ ...out, best: rank(ripe) }, null, 2));
