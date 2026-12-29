#!/usr/bin/env node
// ChatGPT 광고 아침 한 줄 요약 — 읽기만 (2026-12-21 · Irene «매일 아침 한 줄 요약» · 방 d805b9d6)
//   숫자는 «광고 성과» 표와 같은 함수(services/adPerformanceStats.adPerformance) 한 벌 — 식을 여기 따로 두지 않는다.
//   판정 문구는 docs/marketing/AD_MEASUREMENT_DESIGN.md §5-4 기준(소재: 클릭 50 전엔 끄지 않음 · 그룹 비교: 가입 20 이후).
//
// 쓰는 법 (운영 — 배포 없이 표준입력으로 넘긴다, 쓰기 0):
//   ssh irene@<운영> "cd /opt/planq/backend && timeout 90 node - 2026-12-22 2027-01-03" < dev-backend/scripts/ad-campaign-brief.js
//   개발: cd dev-backend && node scripts/ad-campaign-brief.js 2026-12-22 2027-01-03
//   구글: node scripts/ad-campaign-brief.js 2027-01-04 2027-01-17 google 202701_search_kr — 키워드별 줄과 3·7·14일 권고(services/adVerdicts)가 더 붙는다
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
  const kw = (all.keywords || []).filter(mine);
  if (SOURCE === 'google') {
    const { trialVerdict } = require(path.join(base, 'services/adVerdicts'));
    const day = Math.round((new Date(to) - new Date(from)) / 86400000) + 1;
    const pc = (v) => (v == null ? '—' : `${v}%`);
    const n = { day, spend: camp.spend || 0, clicks: camp.clicks || 0, visits: camp.visits || 0, visitors: camp.ad_visitors || 0, cta: camp.cta || 0, conversions: camp.conversions || 0, calls: camp.calls || 0 };
    const TEXT = {
      grow: '늘리기 후보 — 증액은 Irene 승인 뒤', stop: '멈추기 권고', repeat_once: '같은 예산으로 2주 한 번 더', not_enough_search: '판정 불가(클릭 100 미만) — 네이버 1주로 옮겨 보기',
      check_arrival: '계속하되 도착률 70% 미만 — 랜딩 주소·추적 확인', continue: '계속 — 아직 끄지 않음',
    };
    console.log(`${day}일째 · 노출 ${camp.impressions ?? '—'} · 클릭 ${camp.clicks ?? '—'} · CTR ${pc(camp.ctr)} · CPC ${won(camp.cpc)} · 이탈 ${pc(camp.bounce_rate)} · 버튼 누름 ${n.cta} · 진단 신청 ${n.calls} · 전환 ${n.conversions}명 · 전환 단가 ${won(camp.conversion_cost)}`);
    // 광고비를 아직 안 넣었으면 판정하지 않는다 — 0원으로 읽으면 «계속» 이 거짓말이 된다
    console.log(`권고: ${camp.spend == null || camp.clicks == null ? '구글 보고서를 올리면 나옵니다(광고비·클릭 없음)' : TEXT[trialVerdict(n).code]}`);
    if (n.conversions === 0 && n.clicks > 0 && n.clicks < 100) console.log(`※ 클릭 ${n.clicks}번의 전환 0 은 실패 증거가 아니다(진짜 전환율 3% 여도 40클릭이면 0건일 확률 30%)`);
    const V = { keep: '유지', stop: '멈춤 후보', insufficient: '자료 부족' };
    for (const k of kw) console.log(`- ${k.adgroup}/${k.code || '코드 없음'} ${k.keyword || ''} · 클릭 ${k.clicks ?? '—'} · 비용 ${won(k.cost)} · 방문 ${k.visitors} · 이탈 ${pc(k.bounce_rate)} · 전환 ${k.conversions} · ${V[k.verdict] || '확인 필요(키워드 코드 빠짐)'}`);
  }
  process.exit(0);
})().catch((e) => { console.error('[ad-campaign-brief]', e.message); process.exit(1); });
