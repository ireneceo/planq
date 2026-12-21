#!/usr/bin/env node
// ChatGPT 광고 아침 한 줄 요약 — 읽기만 (2026-12-21 · Irene «매일 아침 한 줄 요약» · 방 d805b9d6)
//   숫자는 «광고 성과» 표와 같은 함수(services/adPerformanceStats.adPerformance) 한 벌 — 식을 여기 따로 두지 않는다.
//   판정 문구는 docs/marketing/AD_MEASUREMENT_DESIGN.md §5-4 기준(소재: 클릭 50 전엔 끄지 않음 · 그룹 비교: 가입 20 이후).
//
// 쓰는 법 (운영 — 배포 없이 표준입력으로 넘긴다, 쓰기 0):
//   ssh irene@<운영> "cd /opt/planq/backend && timeout 90 node - 2026-12-22 2027-01-03" < dev-backend/scripts/ad-campaign-brief.js
//   개발: cd dev-backend && node scripts/ad-campaign-brief.js 2026-12-22 2027-01-03
// 인자: from to [source=chatgpt] [campaign=planq_campaign]. to 가 오늘 뒤면 오늘까지.
const path = require('path');
const base = process.argv[1] && process.argv[1] !== '-' ? path.join(__dirname, '..') : process.cwd();
const { adPerformance } = require(path.join(base, 'services/adPerformanceStats'));

const [from = '2026-12-22', toArg = '2027-01-03', SOURCE = 'chatgpt', CAMPAIGN = 'planq_campaign'] = process.argv.slice(2);
const kst = (t = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(t);
const today = kst();
const to = toArg > today ? today : toArg;
const yesterday = kst(new Date(Date.now() - 86400000));
const won = (n) => (n == null ? '—' : `₩${Math.round(n).toLocaleString('ko-KR')}`);
const LABEL = { a: 'A', b: 'B', c: 'C' };

(async () => {
  if (from > to) { console.log(`광고 요약 — ${from} 시작 전(오늘 ${today})`); process.exit(0); }
  const [all, yd] = await Promise.all([
    adPerformance({ from, to, attr: 'last' }),
    yesterday >= from && yesterday <= to ? adPerformance({ from: yesterday, to: yesterday, attr: 'last' }) : null,
  ]);
  const mine = (r) => r.source === SOURCE && r.campaign === CAMPAIGN;
  const groups = all.rows.filter((r) => r.level === 'adgroup' && mine(r) && r.adgroup !== '(unregistered)');
  const creatives = all.rows.filter((r) => r.level === 'creative' && mine(r));
  const camp = all.rows.find((r) => r.level === 'campaign' && mine(r)) || {};
  const ydCamp = yd ? (yd.rows.find((r) => r.level === 'campaign' && mine(r)) || {}) : null;
  const unreg = all.rows.filter((r) => r.level === 'adgroup' && mine(r) && r.adgroup === '(unregistered)').reduce((s, r) => s + r.visits, 0);
  const g = (k) => groups.find((r) => r.adgroup === k) || { visits: 0, signups: 0, leads: 0, spend: null, clicks: null };
  const shown = ['a', 'c', ...groups.map((r) => r.adgroup).filter((k) => k !== 'a' && k !== 'c')].filter((k, i, a) => a.indexOf(k) === i && (k !== 'b' || g('b').visits));

  const per = (key) => shown.map((k) => `${LABEL[k] || k} ${g(k)[key] || 0}`).join(' / ');
  const cr = creatives.filter((r) => r.creative && r.creative !== '(none)')
    .sort((x, y) => x.creative.localeCompare(y.creative)).map((r) => `${r.creative.toUpperCase()} ${r.visits}`).join('·') || '0';
  const totalSignups = shown.reduce((s, k) => s + (g(k).signups || 0), 0);
  const minCreativeVisits = creatives.length ? Math.min(...creatives.map((r) => r.visits)) : 0;
  const verdict = [];
  verdict.push(minCreativeVisits >= 50 ? '소재 비교 가능(Ads Manager CTR 과 함께)' : '소재: 방문 50 전 — 끄기 제안 안 함');
  verdict.push(totalSignups >= 20 ? '그룹 비교 가능' : `그룹: 가입 ${totalSignups}/20 — 방향만`);

  const parts = [
    `광고 ${from.slice(5)}~${to.slice(5)}`,
    `광고비 ${won(camp.spend)}${camp.spend == null ? '(입력 전)' : ''}`,
    `방문 ${per('visits')}${ydCamp ? ` (어제 ${ydCamp.visits || 0})` : ''}`,
    `가입 ${per('signups')}`,
    `문의 ${per('leads')}`,
    `소재 방문 ${cr}`,
    camp.signup_cost != null ? `가입 단가 ${won(camp.signup_cost)}` : null,
    unreg ? `⚠ 대장 밖 방문 ${unreg}` : null,
    verdict.join(' · '),
  ].filter(Boolean);
  console.log(parts.join(' · '));
  process.exit(0);
})().catch((e) => { console.error('[ad-campaign-brief]', e.message); process.exit(1); });
