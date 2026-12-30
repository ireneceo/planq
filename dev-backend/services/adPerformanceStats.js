// 광고 성과 — 플랫폼 관리자 «광고 성과» 표의 숫자 한 곳 (2026-12-14 · docs/marketing/AD_MEASUREMENT_DESIGN.md §2·§5-2 · [Fable] calc).
//
// 정의(바꾸려면 Fable calc 다시):
//   · L3 가입 = 기간(가입일, 한국 날짜) 안 계정 ∧ 플랫폼 관리자·게스트·AI 아님 ∧ **초대 수락으로 만든 계정 아님**
//               (그 사람의 멤버·고객 초대 시각이 계정 생성보다 앞섬) ∧ **내부 계정 아님**(insiderWhere).
//               기존 «가입 출처»·«나라별» 카드 술어는 그대로 — 이 표만 좁은 술어.
//   · 귀속 = 기본 «마지막 광고 접점, 없으면 첫 접점»(attr=last) / 토글 «첫 접점»(attr=first). 접점 기록 없는 가입은 users.signup_source.
//   · 활성 = services/activationStats(168시간 · 대표 워크스페이스). 분모 = 가입 후 168시간 지났고 대표 워크스페이스가 있는 사람.
//   · 유료 = 대표 워크스페이스에 payments paid·plan·is_revenue=1 ≥1 (landingCountryStats 와 같은 정의).
//            성숙 = 가입 후 (가장 긴 체험 + 7일) — 그 전 코호트는 «집계 중»(비율·CAC 를 내지 않는다).
//   · 매출 = 가입 후 90일 안 결제(plan+addon) paid·is_revenue 합, KRW 만 · 부가세 제외(원화 요금은 부가세 포함가 → ÷1.1).
//            다른 통화는 건수만 따로. 90일 안 지난 코호트는 진행 중.
//   · 단가 = 분자(광고비)·분모의 가입일 범위를 같게: 가입 단가 = 기간 광고비 ÷ 가입 · 활성 단가 = [from, 활성 성숙 끝] 광고비 ÷ 그 코호트 활성 ·
//            CAC = [from, 유료 성숙 끝] 광고비 ÷ 그 코호트 유료. 광고비는 매체·캠페인·광고그룹까지만(소재는 없음).
//   · 귀속 커버리지 = L3 광고 귀속 가입 ÷ 플랫폼 보고 가입 전환(ad_spend.platform_conversions 합) — 매체별, 60% 미만 경고.
//   · 분모 10 미만 = 비율 null(화면 «—»).
//   2026-12-29 검색광고(Fable calc · docs/ads/GOOGLE_SEARCH_2W_DESIGN.md §5):
//   · 이탈률 = 1 − 머문 사람(engaged: 10초 또는 버튼) ÷ 순방문(visit) — 둘 다 landing_ad_events 한 표. 순방문은 (날짜·해시) 중복 제거.
//   · 전환한 사람 = 신청(문의)과 가입을 **이메일로 합친** 사람 수 — 둘 다 한 사람은 1명. 전환 단가 = 광고비 ÷ 전환한 사람. 이메일은 응답에 싣지 않는다.
//   · 키워드 표의 노출·클릭·비용은 ad_keyword_stats 만, 그룹 위 단가는 ad_spend 만 — 두 표를 더하지 않는다.
const { sequelize } = require('../config/database');
const { TRIAL_DAYS_BY_PLAN } = require('../config/plans');
const { activationFlags, isActive, WINDOW_H } = require('./activationStats');
const { registry, keywordRegistry, foldTerm } = require('./adTouch');
const { keywordVerdict } = require('./adVerdicts');
const { UNREGISTERED } = require('./adChannel');

const MIN_BASE = 10;
const DAY = 86400000;
const PAID_MATURE_DAYS = Math.max(...Object.values(TRIAL_DAYS_BY_PLAN)) + 7;
const REVENUE_DAYS = 90;
const VAT_DIVISOR = 1.1;
const TEST_SLUGS = ['planq-test', 'brand-partners-test'];
const COVERAGE_WARN = 0.6;
const { DIAGNOSIS_CALL_SOURCE, START_CALL_SOURCE } = require('./onboardingCall');
const CALL_FORMS = [START_CALL_SOURCE, DIAGNOSIS_CALL_SOURCE];   // «무료 시작 상담 30분» 신청 — 옛 이름(업무 진단)과 같이 센다

const rate = (n, d) => (d >= MIN_BASE ? Math.round((n / d) * 1000) / 10 : null);
const per = (money, n) => (n > 0 && money > 0 ? Math.round(money / n) : null);
const kstStart = (d) => new Date(`${d}T00:00:00+09:00`);
const kstDate = (t = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(t);
const minDate = (a, b) => (a < b ? a : b);

// ── 판정 결정값(Irene) — 관리자 설정 platform_settings.ad_measurement_settings ──
const DEFAULT_SETTINGS = { retention_months: 6, contribution_margin: null, target_multiple: 3, internal_email_domains: [] };
const DOMAIN_RE = /^[a-z0-9.-]+\.[a-z]{2,}$/;
function settingsOf(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
  return {
    retention_months: num(o.retention_months, 1, 60) ?? DEFAULT_SETTINGS.retention_months,
    contribution_margin: num(o.contribution_margin, 0.01, 1),
    target_multiple: num(o.target_multiple, 1, 10) ?? DEFAULT_SETTINGS.target_multiple,
    internal_email_domains: Array.isArray(o.internal_email_domains)
      ? [...new Set(o.internal_email_domains.map((d) => String(d || '').trim().toLowerCase().replace(/^@/, '')).filter((d) => DOMAIN_RE.test(d)))].slice(0, 20)
      : [],
  };
}
async function loadSettings() {
  const [[row]] = await sequelize.query('SELECT ad_measurement_settings s FROM platform_settings ORDER BY id LIMIT 1');
  let raw = row ? row.s : null;
  if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { raw = null; } }
  return settingsOf(raw);
}

/** 내부 계정 술어 SQL(u = users 별칭) — 시험 워크스페이스 소속 ∨ 내부 이메일 도메인 ∨ 대표 워크스페이스가 면제(billing_exempt). */
function insiderWhere(domains) {
  const parts = [
    `EXISTS (SELECT 1 FROM business_members im JOIN businesses ib ON ib.id = im.business_id
       WHERE im.user_id = u.id AND ib.slug IN (:testSlugs))`,
    'EXISTS (SELECT 1 FROM businesses eb WHERE eb.owner_id = u.id AND eb.billing_exempt = 1)',
  ];
  if (domains.length) parts.push(`SUBSTRING_INDEX(LOWER(u.email), '@', -1) IN (:domains)`);
  return `(${parts.join(' OR ')})`;
}
/** 초대 수락으로 만든 계정 — 그 사람에게 온 멤버·고객 초대가 계정 생성보다 앞선다. */
const INVITED_SQL = `(EXISTS (SELECT 1 FROM business_members vm WHERE vm.user_id = u.id AND vm.invited_at IS NOT NULL AND vm.invited_at <= u.created_at)
  OR EXISTS (SELECT 1 FROM clients vc WHERE vc.user_id = u.id AND vc.invited_at IS NOT NULL AND vc.invited_at <= u.created_at)
  OR EXISTS (SELECT 1 FROM project_clients vp WHERE vp.contact_user_id = u.id AND vp.invited_at IS NOT NULL AND vp.invited_at <= u.created_at))`;
// ★ 프로젝트 고객 초대 수락(services/invites.js)은 invited_at 을 project_clients 에만 남긴다 — 세 칸을 다 본다(Fable 완료 검증 차단 2).

/** 허용 단가 — 실측 평균 월 결제액 × 유지 개월 × 공헌이익률 ÷ 목표 배수. 전환율은 운영 실측(성숙 코호트). */
async function thresholds(settings, baseCohort) {
  const [[avg]] = await sequelize.query(
    `SELECT COUNT(*) n, AVG(CASE WHEN cycle = 'yearly' THEN amount / 12 ELSE amount END) m FROM payments
      WHERE status = 'paid' AND kind = 'plan' AND is_revenue = 1 AND currency = 'KRW' AND paid_at >= NOW() - INTERVAL 180 DAY`,
  );
  const monthly = avg && avg.m ? Math.round(Number(avg.m) / VAT_DIVISOR) : null;
  const { signups, paid, active, active_paid } = baseCohort;
  const p_signup = signups ? paid / signups : null;           // 가입 → 유료
  const p_active = active ? active_paid / active : null;      // 활성 → 유료(활성인 사람 중 유료)
  const cac = monthly && settings.contribution_margin
    ? Math.round((monthly * settings.retention_months * settings.contribution_margin) / settings.target_multiple) : null;
  return {
    avg_monthly_payment: monthly, payment_sample: Number(avg ? avg.n : 0),
    allowed_cac: cac,
    allowed_activation_cost: cac && p_active != null ? Math.round(cac * p_active) : null,
    allowed_signup_cost: cac && p_signup != null ? Math.round(cac * p_signup) : null,
    signup_to_paid: p_signup != null ? Math.round(p_signup * 1000) / 10 : null,
    active_to_paid: p_active != null ? Math.round(p_active * 1000) / 10 : null,
    assumed: signups < MIN_BASE || active < MIN_BASE,   // 표본 10 미만 — 가정값
    payback_ok: cac && monthly && settings.contribution_margin ? cac <= monthly * settings.contribution_margin * 12 : null,
    needs_margin: !settings.contribution_margin,
  };
}

/** 가입자 한 명씩 — 귀속·활성·유료·매출. */
async function cohort(fromD, toD, attr, settings) {
  const domains = settings.internal_email_domains;
  const [users] = await sequelize.query(
    `SELECT u.id, u.email, u.created_at, u.signup_source,
            fa.channel f_channel, fa.source f_source, fa.medium f_medium, fa.campaign f_campaign, fa.adgroup f_adgroup, fa.creative f_creative, fa.term f_term,
            la.channel l_channel, la.source l_source, la.medium l_medium, la.campaign l_campaign, la.adgroup l_adgroup, la.creative l_creative, la.term l_term,
            EXISTS (SELECT 1 FROM businesses ob WHERE ob.owner_id = u.id AND ob.deleted_at IS NULL) has_owned,
            EXISTS (SELECT 1 FROM businesses pb JOIN payments p ON p.business_id = pb.id
                     WHERE pb.owner_id = u.id AND p.status = 'paid' AND p.kind = 'plan' AND p.is_revenue = 1) paid,
            (SELECT COALESCE(SUM(p2.amount), 0) FROM businesses rb JOIN payments p2 ON p2.business_id = rb.id
              WHERE rb.owner_id = u.id AND p2.status = 'paid' AND p2.is_revenue = 1 AND p2.currency = 'KRW'
                AND p2.paid_at <= u.created_at + INTERVAL ${REVENUE_DAYS} DAY) rev_krw,
            (SELECT COUNT(*) FROM businesses xb JOIN payments p3 ON p3.business_id = xb.id
              WHERE xb.owner_id = u.id AND p3.status = 'paid' AND p3.is_revenue = 1 AND p3.currency <> 'KRW'
                AND p3.paid_at <= u.created_at + INTERVAL ${REVENUE_DAYS} DAY) rev_other_n
       FROM users u
       LEFT JOIN signup_attributions fa ON fa.user_id = u.id AND fa.touch = 'first'
       LEFT JOIN signup_attributions la ON la.user_id = u.id AND la.touch = 'last_paid'
      WHERE u.created_at >= :from AND u.created_at < :to
        AND u.platform_role <> 'platform_admin' AND u.is_guest = 0 AND u.is_ai = 0
        AND NOT ${INVITED_SQL}
        AND NOT ${insiderWhere(domains)}`,
    { replacements: { from: kstStart(fromD), to: new Date(kstStart(toD).getTime() + DAY), testSlugs: TEST_SLUGS, domains } },
  );
  const flags = await activationFlags(users.map((r) => r.id));
  const now = Date.now();
  return users.map((r) => {
    const created = new Date(r.created_at).getTime();
    const useLast = attr === 'last' && r.l_channel;
    const p = useLast ? 'l_' : 'f_';
    const hasAttr = !!(r[`${p}channel`]);
    const channel = hasAttr ? r[`${p}channel`] : (r.signup_source || '(unknown)');
    const f = flags.get(Number(r.id));
    return {
      id: Number(r.id),
      day: kstDate(new Date(created)),
      channel,
      paid_channel: channel.startsWith('paid:'),
      source: hasAttr ? r[`${p}source`] : null,
      campaign: hasAttr ? r[`${p}campaign`] : null,
      adgroup: hasAttr ? r[`${p}adgroup`] : null,
      creative: hasAttr ? r[`${p}creative`] : null,
      term: hasAttr ? r[`${p}term`] : null,
      email: r.email ? String(r.email).trim().toLowerCase() : null,
      has_owned: !!Number(r.has_owned),
      active_mature: now - created >= WINDOW_H * 3600 * 1000,
      paid_mature: now - created >= PAID_MATURE_DAYS * DAY,
      rev_mature: now - created >= REVENUE_DAYS * DAY,
      flags: f || { a: false, b: false, c: false, d: false },
      active: isActive(f),
      paid: !!Number(r.paid),
      rev: Math.round(Number(r.rev_krw || 0) / VAT_DIVISOR),
      rev_other_n: Number(r.rev_other_n || 0),
    };
  });
}

function emptyAgg() {
  return { signups: 0, owned: 0, active_base: 0, active: 0, a: 0, b: 0, c: 0, d: 0, paid_base: 0, paid: 0, rev: 0, rev_other_n: 0, rev_open: 0 };
}
function addUser(g, u) {
  g.signups += 1;
  if (u.has_owned && u.active_mature) {
    g.active_base += 1;
    if (u.active) g.active += 1;
    if (u.flags.a) g.a += 1; if (u.flags.b) g.b += 1; if (u.flags.c) g.c += 1; if (u.flags.d) g.d += 1;
  }
  if (u.paid_mature) { g.paid_base += 1; if (u.paid) g.paid += 1; }
  g.rev += u.rev; g.rev_other_n += u.rev_other_n;
  if (!u.rev_mature) g.rev_open += 1;
}

/**
 * @param {{from:string,to:string,attr:'last'|'first'}} q — 한국 날짜 'YYYY-MM-DD'
 */
async function adPerformance({ from, to, attr = 'last' }) {
  const settings = await loadSettings();
  const today = kstDate();
  const activeEnd = kstDate(new Date(Date.now() - WINDOW_H * 3600 * 1000));
  const paidEnd = kstDate(new Date(Date.now() - PAID_MATURE_DAYS * DAY));
  const users = await cohort(from, to, attr, settings);

  // 광고 방문 · 순방문자 (진입 방문만 — landing_ad_visits)
  const [visits] = await sequelize.query(
    `SELECT source, campaign, adgroup, creative, SUM(views) v FROM landing_ad_visits
      WHERE visit_date BETWEEN ? AND ? GROUP BY source, campaign, adgroup, creative`, { replacements: [from, to] },
  );
  const [visitors] = await sequelize.query(
    `SELECT source, campaign, adgroup, COUNT(*) n FROM landing_ad_visitors
      WHERE visit_date BETWEEN ? AND ? GROUP BY source, campaign, adgroup`, { replacements: [from, to] },
  );
  // 광고비 — 세 범위(가입 기간 · 활성 성숙까지 · 유료 성숙까지)
  const spendIn = async (a, b) => {
    if (b < a) return [];
    const [r] = await sequelize.query(
      `SELECT source, campaign, adgroup, SUM(amount_krw) amt, SUM(impressions) impr, SUM(clicks) clicks, SUM(platform_conversions) conv
         FROM ad_spend WHERE spend_date BETWEEN ? AND ? GROUP BY source, campaign, adgroup`, { replacements: [a, b] },
    );
    return r;
  };
  const [spendAll, spendActive, spendPaid] = await Promise.all([
    spendIn(from, to), spendIn(from, minDate(to, activeEnd)), spendIn(from, minDate(to, paidEnd)),
  ]);
  // 문의(리드) 한 건씩 — 문의는 스팸 제외, 진단은 메일 받기를 한 것만. 귀속은 가입과 같은 규칙(last = 마지막 광고, 없으면 첫 접점).
  const [touches] = await sequelize.query(
    `SELECT la.lead_kind, la.lead_id, la.touch, la.source, la.campaign, la.adgroup, la.creative, la.term, la.channel,
            LOWER(TRIM(COALESCE(ci.from_email, dr.email))) email, ci.source form
       FROM lead_attributions la
       LEFT JOIN contact_inquiries ci ON la.lead_kind = 'inquiry' AND ci.id = la.lead_id
       LEFT JOIN diagnosis_responses dr ON la.lead_kind = 'diagnosis' AND dr.id = la.lead_id
      WHERE la.created_at >= :from AND la.created_at < :to
        AND ((la.lead_kind = 'inquiry' AND ci.id IS NOT NULL AND ci.status <> 'spam') OR (la.lead_kind = 'diagnosis' AND dr.email IS NOT NULL))`,
    { replacements: { from: kstStart(from), to: new Date(kstStart(to).getTime() + DAY) } },
  );
  const byLead = new Map();
  for (const r of touches) {
    const id = `${r.lead_kind}:${r.lead_id}`; const prev = byLead.get(id);
    if (attr === 'first') { if (r.touch === 'first') byLead.set(id, r); } else if (!prev || r.touch === 'last_paid') byLead.set(id, r);
  }
  let leadRows = [...byLead.entries()].map(([id, r]) => ({ ...r, id, n: 1, call: CALL_FORMS.includes(r.form) }));

  // 가입·문의 귀속도 방문과 같은 양동이로 접는다 — 대장에 없는 값(오타·임의 문자열)은 «(대장에 없음)» 한 줄(Fable 완료 검증 비차단 3).
  const reg = await registry();
  const kwReg = await keywordRegistry();
  const U = UNREGISTERED;
  const fold = (r) => {
    if (!r.source) return r;
    const g = reg.get(`${r.source}|${r.campaign}`);
    if (!g) {
      const known = [...reg.keys()].some((k) => k.startsWith(`${r.source}|`));
      return { ...r, source: known ? r.source : U, campaign: U, adgroup: null, creative: null, term: '' };
    }
    const ag = r.adgroup || '';
    if (!g.has(ag)) return { ...r, adgroup: U, creative: null, term: '' };
    return { ...r, creative: g.get(ag).has(r.creative || '') ? r.creative : U, term: foldTerm(kwReg, r, r.term) };
  };
  for (let i = 0; i < users.length; i += 1) if (users[i].paid_channel) users[i] = fold(users[i]);
  leadRows = leadRows.map((r) => (r.channel && r.channel.startsWith('paid:') ? fold(r) : r));

  // ── 나무: 광고(매체 › 캠페인 › 광고그룹 › 소재) + 자연(유입 이름) ──
  const nodes = new Map();
  const node = (level, key) => {
    const id = `${level}|${key.source || ''}|${key.campaign || ''}|${key.adgroup || ''}|${key.creative || ''}|${key.channel || ''}`;
    if (!nodes.has(id)) nodes.set(id, { level, ...key, ...emptyAgg(), visits: 0, visitors: 0, leads: 0, spend: 0, spend_active: 0, spend_paid: 0, clicks: 0, impr: null, platform_conv: 0, has_spend: false, calls: 0, people: new Set(), ev: { visit: 0, engaged: 0, cta: 0 } });
    return nodes.get(id);
  };
  const paidKeys = (r) => {
    const s = r.source || '(unknown)'; const c = r.campaign || '(none)'; const g = r.adgroup || '(none)'; const cr = r.creative || '(none)';
    return [
      ['source', { source: s }], ['campaign', { source: s, campaign: c }],
      ['adgroup', { source: s, campaign: c, adgroup: g }], ['creative', { source: s, campaign: c, adgroup: g, creative: cr }],
    ];
  };
  const isPaidSource = (row) => (row.channel ? row.channel.startsWith('paid:') : true);
  for (const u of users) {
    if (u.paid_channel) for (const [lv, k] of paidKeys(u)) { const n = node(lv, k); addUser(n, u); n.people.add(u.email || `u:${u.id}`); }
    else { const n = node('natural', { channel: u.channel }); addUser(n, u); n.people.add(u.email || `u:${u.id}`); }
  }
  // 우리 직원이 낸 시험 신청은 «문의» 줄에는 남되(종전 그대로) 전환·진단 수에는 넣지 않는다 — 늘리기/멈추기 판정에 섞인다. 가입은 cohort 가 이미 뺀다.
  const isInternal = (r) => settings.internal_email_domains.some((d) => String(r.email || '').endsWith(`@${d}`));
  const addLead = (n, r) => { n.leads += 1; if (isInternal(r)) return; if (r.call) n.calls += 1; n.people.add(r.email || r.id); };
  for (const r of leadRows) {
    if (isPaidSource(r) && r.channel && r.channel.startsWith('paid:')) for (const [lv, k] of paidKeys(r)) addLead(node(lv, k), r);
    else addLead(node('natural', { channel: r.channel || '(unknown)' }), r);
  }
  for (const r of visits) {
    for (const [lv, k] of paidKeys({ source: r.source, campaign: r.campaign || null, adgroup: r.adgroup || null, creative: r.creative || null })) node(lv, k).visits += Number(r.v);
  }
  for (const r of visitors) {
    for (const [lv, k] of paidKeys({ source: r.source, campaign: r.campaign || null, adgroup: r.adgroup || null }).slice(0, 3)) node(lv, k).visitors += Number(r.n);
  }
  // 광고 랜딩에서 한 일 — 층마다 «사람(날짜·해시)» 을 다시 센다(그룹 합 ≠ 캠페인: 한 사람이 두 그룹으로 들어올 수 있다)
  const eventsBy = async (cols) => {
    const who = "CONCAT(visit_date, visitor_hash)";
    const [r] = await sequelize.query(
      `SELECT ${cols.join(', ')}, COUNT(DISTINCT CASE WHEN event = 'visit' THEN ${who} END) visit, COUNT(DISTINCT CASE WHEN event = 'engaged' THEN ${who} END) engaged,
              COUNT(DISTINCT CASE WHEN event IN ('cta_diag','cta_signup') THEN ${who} END) cta
         FROM landing_ad_events WHERE visit_date BETWEEN ? AND ? GROUP BY ${cols.join(', ')}`, { replacements: [from, to] },
    );
    return r.map((x) => ({ ...x, visit: Number(x.visit), engaged: Number(x.engaged), cta: Number(x.cta) }));
  };
  const LV = ['source', 'campaign', 'adgroup', 'creative'];
  for (let i = 0; i < LV.length; i += 1) {
    for (const r of await eventsBy(LV.slice(0, i + 1))) {
      const [lv, k] = paidKeys({ source: r.source, campaign: r.campaign || null, adgroup: r.adgroup || null, creative: r.creative || null })[i];
      node(lv, k).ev = { visit: r.visit, engaged: r.engaged, cta: r.cta };
    }
  }
  const addSpend = (rows, field) => {
    for (const r of rows) {
      for (const [lv, k] of paidKeys({ source: r.source, campaign: r.campaign, adgroup: r.adgroup || null }).slice(0, 3)) {
        const n = node(lv, k);
        n[field] += Number(r.amt || 0); n.has_spend = true;
        if (field === 'spend') { n.clicks += Number(r.clicks || 0); if (r.impr != null) n.impr = (n.impr || 0) + Number(r.impr); n.platform_conv += Number(r.conv || 0); }
      }
    }
  };
  addSpend(spendAll, 'spend'); addSpend(spendActive, 'spend_active'); addSpend(spendPaid, 'spend_paid');

  const finish = (n) => ({
    level: n.level, source: n.source || null, campaign: n.campaign || null, adgroup: n.adgroup || null, creative: n.creative || null, channel: n.channel || null,
    visits: n.visits, visitors: n.visitors, leads: n.leads,
    signups: n.signups, signup_rate: rate(n.signups, n.visitors),
    active: n.active, active_base: n.active_base, active_rate: rate(n.active, n.active_base), by_condition: { a: n.a, b: n.b, c: n.c, d: n.d },
    paid: n.paid, paid_base: n.paid_base, paid_rate: n.paid_base ? rate(n.paid, n.paid_base) : null, paid_pending: n.paid_base === 0 && n.signups > 0,
    revenue: n.rev, revenue_other_n: n.rev_other_n, revenue_open: n.rev_open > 0,
    spend: n.has_spend ? n.spend : null,
    signup_cost: n.has_spend ? per(n.spend, n.signups) : null,
    activation_cost: n.has_spend ? per(n.spend_active, n.active) : null,
    cac: n.has_spend && n.paid_base ? per(n.spend_paid, n.paid) : null,
    roas: n.has_spend && n.spend > 0 && n.rev_open === 0 ? Math.round((n.rev / n.spend) * 100) / 100 : null,
    clicks: n.has_spend ? n.clicks : null,
    arrival_rate: n.has_spend && n.clicks ? rate(n.visits, n.clicks) : null,
    impressions: n.impr, ctr: n.impr != null ? rate(n.clicks, n.impr) : null, cpc: n.has_spend ? per(n.spend, n.clicks) : null,
    bounce_rate: rate(n.ev.visit - n.ev.engaged, n.ev.visit), ad_visitors: n.ev.visit, cta: n.ev.cta,
    calls: n.calls, conversions: n.people.size, conversion_cost: n.has_spend ? per(n.spend, n.people.size) : null, lead_cost: n.has_spend ? per(n.spend, n.leads) : null,
    platform_conversions: n.has_spend ? n.platform_conv : null,
    coverage: n.has_spend && n.platform_conv ? Math.round((n.signups / n.platform_conv) * 1000) / 10 : null,
  });
  const rows = [...nodes.values()].map(finish).map((r) => ({
    ...r,
    warn_arrival: r.arrival_rate != null && r.arrival_rate < 70,
    warn_coverage: r.coverage != null && r.coverage < COVERAGE_WARN * 100,
  }));
  const order = { source: 0, campaign: 1, adgroup: 2, creative: 3, natural: 4 };
  rows.sort((a, b) => (order[a.level] - order[b.level]) || ((b.signups + b.visits) - (a.signups + a.visits)));

  // ── 키워드 — 대장에 키워드가 있는 캠페인만 ──
  const kws = new Map();
  const kwNode = (r) => {
    if (!kwReg.has(`${r.source}|${r.campaign}|${r.adgroup || ''}`)) return null;
    const id = `${r.source}|${r.campaign}|${r.adgroup}|${r.term || ''}`;
    if (!kws.has(id)) kws.set(id, { source: r.source, campaign: r.campaign, adgroup: r.adgroup, code: r.term || '', visitors: 0, engaged: 0, cta: 0, leads: 0, signups: 0, people: new Set(), impr: null, clicks: null, cost: null });
    return kws.get(id);
  };
  for (const r of await eventsBy(['source', 'campaign', 'adgroup', 'term'])) { const n = kwNode(r); if (n) { n.visitors = r.visit; n.engaged = r.engaged; n.cta = r.cta; } }
  for (const r of leadRows) { if (!(r.channel || '').startsWith('paid:')) continue; const n = kwNode(r); if (n) { n.leads += 1; if (!isInternal(r)) n.people.add(r.email || r.id); } }
  for (const u of users) { if (!u.paid_channel) continue; const n = kwNode(u); if (n) { n.signups += 1; n.people.add(u.email || `u:${u.id}`); } }
  const [kwStats] = await sequelize.query(
    `SELECT source, campaign, adgroup, keyword_code term, SUM(impressions) impr, SUM(clicks) clicks, SUM(cost_krw) cost FROM ad_keyword_stats
      WHERE stat_date BETWEEN ? AND ? GROUP BY source, campaign, adgroup, keyword_code`, { replacements: [from, to] },
  );
  for (const r of kwStats) { const n = kwNode(r); if (n) { n.impr = Number(r.impr); n.clicks = Number(r.clicks); n.cost = Math.round(Number(r.cost)); } }
  const keywords = [...kws.values()].map((n) => {
    const meta = kwReg.get(`${n.source}|${n.campaign}|${n.adgroup || ''}`)?.get(n.code) || null;
    const conversions = n.people.size;
    return {
      source: n.source, campaign: n.campaign, adgroup: n.adgroup, code: n.code, keyword: meta ? meta.keyword : null, match_type: meta ? meta.match_type : null,
      impressions: n.impr, clicks: n.clicks, ctr: n.impr != null ? rate(n.clicks, n.impr) : null, cpc: n.cost != null ? per(n.cost, n.clicks) : null, cost: n.cost,
      visitors: n.visitors, bounce_rate: rate(n.visitors - n.engaged, n.visitors), cta: n.cta, leads: n.leads, signups: n.signups,
      conversions, conversion_cost: n.cost != null ? per(n.cost, conversions) : null,
      verdict: meta && meta.match_type !== 'default' ? keywordVerdict({ visitors: n.visitors, engaged: n.engaged, conversions }) : null,
    };
  }).sort((a, b) => (b.conversions - a.conversions) || ((b.cost || 0) - (a.cost || 0)) || (b.visitors - a.visitors));

  // 허용 단가 — 기준 코호트 = 최근 180일 가입 중 성숙한 사람(채널 무관, 같은 술어)
  const baseFrom = kstDate(new Date(Date.now() - 180 * DAY));
  const base = await cohort(baseFrom, today, 'first', settings);
  const bAgg = { signups: 0, paid: 0, active: 0, active_paid: 0 };
  for (const u of base) {
    if (!u.paid_mature) continue;
    bAgg.signups += 1; if (u.paid) bAgg.paid += 1;
    if (u.has_owned && u.active) { bAgg.active += 1; if (u.paid) bAgg.active_paid += 1; }
  }
  const th = await thresholds(settings, bAgg);
  const unregistered = rows.filter((r) => r.level === 'campaign' && r.campaign === '(unregistered)').reduce((s, r) => s + r.visits, 0);

  return {
    from, to, attr, today,
    matured: { active_until: activeEnd, paid_until: paidEnd, paid_mature_days: PAID_MATURE_DAYS, revenue_days: REVENUE_DAYS },
    settings, thresholds: th,
    totals: users.reduce((g, u) => { addUser(g, u); return g; }, emptyAgg()),
    rows, keywords,
    warnings: { unregistered_visits: unregistered },
  };
}

module.exports = { adPerformance, settingsOf, loadSettings, insiderWhere, INVITED_SQL, PAID_MATURE_DAYS, TEST_SLUGS };
