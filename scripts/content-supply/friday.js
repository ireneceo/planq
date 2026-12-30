#!/usr/bin/env node
// 금요일 보고 숫자 — 운영을 읽기만 한다(SELECT · services/leadFunnel). 이메일·이름·문의 내용은 찍지 않는다.
//   신청 수의 정의는 services/leadFunnel 한 곳(내부·스팸 제외). 그 파일이 아직 운영에 없으면 문의함을 그대로 세고 «정의 전» 이라고 적는다.
//   글별 반응은 social_posts.metrics 에 숫자가 있을 때만 — 없으면 «아직 못 읽음».
//   사용: node scripts/content-supply/friday.js
const { spawnSync } = require('child_process');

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
  console.log('@@' + JSON.stringify(out, null, 2));
  process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
`;

const r = spawnSync('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', '87.106.78.146', 'cd /opt/planq/backend && node -'], { input: REMOTE, encoding: 'utf8', timeout: 60_000 });
const at = String(r.stdout || '').indexOf('@@{');
if (r.status !== 0 || at < 0) { console.error(`운영 읽기 실패: ${String(r.stderr || r.error || '').slice(-300)}`); process.exit(1); }
console.log(r.stdout.slice(at + 2).trim());
