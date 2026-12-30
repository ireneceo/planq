// 상담·가입 깔때기 — 관리자 «유입 › 깔때기» 탭과 월요일 요약이 같이 쓰는 숫자 한 곳 (docs/START_CALL_DESIGN.md C · [Fable] calc).
//
// 정의(바꾸려면 Fable calc 다시):
//   · 주 = 한국 시간 월~일. 숫자는 전부 «곳(사람) 수». 분모 10 미만이면 비율 null.
//   · 내부 제외 = adPerformanceStats 의 insiderWhere·INVITED_SQL + 플랫폼 관리자·게스트·AI. 신청은 내부 이메일 도메인 ∨ 로그인 신청자의 같은 술어 ∨ 스팸.
//   · 1 방문 = landing_visits 조회 합(source≠internal) — 사람이 아니라 조회 수.  2 신청 = kind onboarding_call ∧ source ∈ CALL_SOURCES, 사람 = 소문자 이메일.
//   · 3 완료 = call_status 'done'. 분모 = 상담 시각이 지난 «시간 잡은» 신청(취소 제외) + 이미 완료·안 옴으로 처리한 신청.
//        주는 상담 시각의 주(희망 시간 신청은 시각이 없어 신청일의 주). 미처리 = 끝난 지 24시간 넘게 booked.
//   · 4 가입 = 가입일의 주.  5 첫 부탁 = 가입 후 168시간 안에 대표 워크스페이스에서 사람이 등록한 업무 1건(created_via NULL·manual·paste(첫날 붙여 넣기), 후보 등록 포함, 정기 회차 제외).
//   · 6 2주째 = 가입 후 168~336시간에 사람이 남긴 audit_logs 가 서로 다른 한국 날짜 2일 이상(auth.* 과 서버가 사람 이름으로 남기는 자동 행 제외).
//   · 7 유료 = 대표 워크스페이스에 payments paid·plan·is_revenue. 분모 = 가입 후 PAID_MATURE_DAYS 지난 사람.
//   · 두 길: 신청이 가입보다 먼저 = 상담 길 / 나머지 = 바로 가입 길(가입 뒤 앱에서 신청했으면 called 로만 표시).
//   · 신청↔가입 연결: 로그인 신청 → 같은 이메일 → 관리자가 고른 linked_business_id. 도메인만 같은 것은 잇지 않는다.
//   · 막힌 단계: 최근 8주, 성숙한 것만, 이웃 두 단계의 «앞 − 뒤» 가 가장 큰 곳. 동률이면 뒤쪽. 앞이 3곳 미만이면 후보에서 뺀다.
//        3→4 의 성숙 = 상담 시각(없으면 신청) 뒤 168시간 — 어제 상담한 사람을 «가입 안 함» 으로 세지 않는다.
//   응답에 이메일·이름은 싣지 않는다.
const { sequelize } = require('../config/database');
const { insiderWhere, INVITED_SQL, PAID_MATURE_DAYS, TEST_SLUGS, loadSettings } = require('./adPerformanceStats');
const { KIND, CALL_SOURCES, APP_CALL_SOURCE } = require('./onboardingCall');

const HOUR = 3600000; const DAY = 24 * HOUR; const KST = 9 * HOUR;
const MIN_BASE = 10; const MIN_FRONT = 3; const WEEKS = 8;
const CUMULATIVE_FROM = '2026-12-29';
const FIRST_H = 168; const WEEK2_H = 336;
const GROUPS = ['direct', 'search', 'sns', 'ai', 'article', 'referral', 'other'];

const dayStart = (d) => new Date(`${d}T00:00:00+09:00`).getTime();
const ymd = (ms) => new Date(ms + KST).toISOString().slice(0, 10);
const rate = (n, d) => (d >= MIN_BASE ? Math.round((n / d) * 1000) / 10 : null);
/** 그 시각이 든 주의 월요일 0시(한국) */
function weekStart(ms) {
  const d0 = dayStart(ymd(ms));
  return d0 - ((new Date(d0 + KST).getUTCDay() + 6) % 7) * DAY;
}

// 권고는 단계별 고정 문장(규칙 기반, AI 생성 아님) — 화면과 월요일 메일이 같은 표를 쓴다. 원문은 설계 문서 C 끝.
const ADVICE = {
  call_done: { ko: '신청은 왔는데 상담까지 못 갔습니다. 안 온 분께 다른 시간을 먼저 제안하세요.', en: 'Requests came in but the calls did not happen. Offer another time to the people who missed theirs.' },
  signup: { ko: '상담은 했는데 가입으로 이어지지 않았습니다. 상담 끝에 그 자리에서 워크스페이스를 같이 여세요.', en: 'Calls happened but sign-ups did not follow. Open the workspace together before the call ends.' },
  first_request: { ko: '가입은 했는데 첫 부탁을 올리지 않았습니다. 가입한 분께 최근에 놓친 부탁 하나를 같이 올려 보자고 하세요.', en: 'People signed up but added no first request. Offer to add one recently missed request together.' },
  week2: { ko: '첫 부탁은 올렸는데 다음 주에 다시 오지 않았습니다. 그 부탁이 어떻게 됐는지 물어보세요.', en: 'They added a first request but did not come back the next week. Ask how that request went.' },
  paid: { ko: '계속 쓰는데 결제로 이어지지 않았습니다. 체험이 끝나기 전에 쓰는 사람 수와 맞는 요금제를 짚어 주세요.', en: 'They keep using it but have not paid. Before the trial ends, point out the plan that fits their team size.' },
  no_leads: { ko: '4주 동안 상담 신청이 한 건도 없습니다. 신청 길(/start-call)로 가는 링크부터 늘리세요.', en: 'No call requests in 4 weeks. Start by adding more links to /start-call.' },
  hold: { ko: '아직 표본이 적어 막힌 단계를 고르지 않습니다. 신청과 가입을 더 모은 뒤 판단하세요.', en: 'The sample is still too small to name a stuck step. Collect more requests and sign-ups first.' },
  none: { ko: '두드러지게 막힌 단계가 없습니다.', en: 'No step stands out as stuck.' },
};
const STEPS = ['call_done', 'signup', 'first_request', 'week2', 'paid'];

/** 유입 이름(services/adChannel 이 낸 값) → 묶음 */
function groupOf(channel) {
  const c = String(channel || '').toLowerCase();
  if (!c || c === 'direct' || c === '(unknown)') return 'direct';
  if (c.startsWith('paid:')) return 'other';
  const s = c.replace(/^utm:/, '');
  if (s === 'direct_invite') return 'referral';
  if (/^(lab|entry|naver:blog|naver_blog)$/.test(s) || /(^|\.)(tistory\.com|brunch\.co\.kr|velog\.io|medium\.com)$/.test(s)) return 'article';
  if (/chatgpt|openai|perplexity|claude|gemini|copilot/.test(s)) return 'ai';
  if (/threads|instagram|facebook|linkedin|twitter|youtube|tiktok/.test(s) || /^(t\.co|x\.com|x|lnkd\.in|naver:cafe|naver_cafe)$/.test(s)) return 'sns';
  if (/^(google|naver|bing|daum\/kakao)$/.test(s)) return 'search';
  return 'other';
}

const parse = (v) => { if (typeof v !== 'string') return v || {}; try { return JSON.parse(v) || {}; } catch { return {}; } };

async function loadLeads(domains) {
  const [rows] = await sequelize.query(
    `SELECT ci.id, LOWER(TRIM(ci.from_email)) email, ci.source, ci.created_at, ci.details, la.channel,
            COALESCE(u.id, eu.id) uid, COALESCE(u.created_at, eu.created_at) u_at
       FROM contact_inquiries ci
       LEFT JOIN users u ON u.id = ci.from_user_id
       LEFT JOIN users eu ON u.id IS NULL AND eu.email = ci.from_email AND eu.is_guest = 0 AND eu.is_ai = 0
       LEFT JOIN lead_attributions la ON la.lead_kind = 'inquiry' AND la.lead_id = ci.id AND la.touch = 'first'
      WHERE ci.kind = :kind AND ci.source IN (:sources) AND ci.status <> 'spam' AND ci.from_email IS NOT NULL
        ${domains.length ? "AND SUBSTRING_INDEX(LOWER(TRIM(ci.from_email)), '@', -1) NOT IN (:domains)" : ''}
        AND (u.id IS NULL OR (u.platform_role <> 'platform_admin' AND u.is_guest = 0 AND u.is_ai = 0 AND NOT ${INVITED_SQL} AND NOT ${insiderWhere(domains)}))
      ORDER BY ci.created_at, ci.id`,
    { replacements: { kind: KIND, sources: CALL_SOURCES, domains, testSlugs: TEST_SLUGS } },
  );
  const leads = rows.map((r) => {
    const d = parse(r.details);
    const at = new Date(r.created_at).getTime();
    const start = d.mode === 'slot' && d.start_at ? new Date(d.start_at).getTime() : null;
    return { email: r.email, app: r.source === APP_CALL_SOURCE, at, slot: d.mode === 'slot', start, end: start ? start + 30 * 60000 : null, status: d.call_status || null,
      callAt: start || at, channel: r.channel, uid: r.uid ? Number(r.uid) : null, uAt: r.u_at ? new Date(r.u_at).getTime() : null, linked: Number(d.linked_business_id) || null };
  });
  const need = [...new Set(leads.filter((l) => !l.uid && l.linked).map((l) => l.linked))];
  if (need.length) {
    const [own] = await sequelize.query('SELECT b.id bid, u.id uid, u.created_at FROM businesses b JOIN users u ON u.id = b.owner_id WHERE b.id IN (:need)', { replacements: { need } });
    const m = new Map(own.map((o) => [Number(o.bid), o]));
    leads.forEach((l) => { const o = !l.uid && m.get(l.linked); if (o) { l.uid = Number(o.uid); l.uAt = new Date(o.created_at).getTime(); } });
  }
  return leads;
}

/** 가입자 — L3 가입 술어(adPerformanceStats.cohort 와 같다) + 5·6·7단계 깃발 */
async function loadSignups(fromMs, domains) {
  const [rows] = await sequelize.query(
    `SELECT u.id, u.created_at, COALESCE(fa.channel, u.signup_source) channel,
            EXISTS (SELECT 1 FROM businesses ob WHERE ob.owner_id = u.id AND ob.deleted_at IS NULL) owned,
            EXISTS (SELECT 1 FROM businesses tb JOIN tasks t ON t.business_id = tb.id JOIN users cu ON cu.id = t.created_by
                     WHERE tb.owner_id = u.id AND tb.deleted_at IS NULL AND t.recurrence_parent_id IS NULL AND cu.is_ai = 0
                       AND (t.created_via IS NULL OR t.created_via IN ('manual', 'paste'))
                       AND t.created_at BETWEEN u.created_at AND u.created_at + INTERVAL ${FIRST_H} HOUR) first_req,
            (SELECT COUNT(DISTINCT DATE(a.created_at + INTERVAL 9 HOUR)) FROM businesses ab JOIN audit_logs a ON a.business_id = ab.id JOIN users au ON au.id = a.user_id
              WHERE ab.owner_id = u.id AND ab.deleted_at IS NULL AND au.is_ai = 0 AND au.platform_role <> 'platform_admin'
                AND a.action NOT LIKE 'auth.%' AND a.action NOT LIKE '%auto\\_%' AND a.action NOT LIKE '%midnight%' AND a.action NOT LIKE '%purge'
                AND a.created_at >= u.created_at + INTERVAL ${FIRST_H} HOUR AND a.created_at < u.created_at + INTERVAL ${WEEK2_H} HOUR) week2_days,
            EXISTS (SELECT 1 FROM businesses pb JOIN payments p ON p.business_id = pb.id
                     WHERE pb.owner_id = u.id AND p.status = 'paid' AND p.kind = 'plan' AND p.is_revenue = 1) paid
       FROM users u
       LEFT JOIN signup_attributions fa ON fa.user_id = u.id AND fa.touch = 'first'
      WHERE u.created_at >= :from AND u.platform_role <> 'platform_admin' AND u.is_guest = 0 AND u.is_ai = 0
        AND NOT ${INVITED_SQL} AND NOT ${insiderWhere(domains)}`,
    { replacements: { from: new Date(fromMs), domains, testSlugs: TEST_SLUGS } },
  );
  return rows.map((r) => ({ id: Number(r.id), at: new Date(r.created_at).getTime(), channel: r.channel, owned: !!Number(r.owned), first: !!Number(r.first_req), week2: Number(r.week2_days) >= 2, paid: !!Number(r.paid) }));
}

const step = (n, base, open) => ({ n, base, open, rate: rate(n, base) });

/** 기간 [a, b) 의 단계별 곳 수 */
function sliceOf(a, b, { leads, signups, visits }, now) {
  const inR = (t) => t >= a && t < b;
  const uniq = (list) => new Set(list.map((l) => l.email)).size;
  const req = leads.filter((l) => inR(l.at));
  const due = leads.filter((l) => inR(l.callAt) && isDue(l, now));
  const done = due.filter((l) => l.status === 'done');
  const v = visits.filter((x) => inR(x.at));
  const path = (list) => {
    const own = list.filter((u) => u.owned);
    const b5 = own.filter((u) => now - u.at >= FIRST_H * HOUR); const b6 = own.filter((u) => now - u.at >= WEEK2_H * HOUR); const b7 = list.filter((u) => now - u.at >= PAID_MATURE_DAYS * DAY);
    return {
      signups: list.length, called: list.filter((u) => u.called).length,
      first_request: step(b5.filter((u) => u.first).length, b5.length, own.length - b5.length),
      week2: step(b6.filter((u) => u.week2).length, b6.length, own.length - b6.length),
      paid: step(b7.filter((u) => u.paid).length, b7.length, list.length - b7.length),
    };
  };
  const su = signups.filter((u) => inR(u.at));
  return {
    from: ymd(a), to: ymd(b - 1),
    visits: v.reduce((s, x) => s + x.entry, 0), start_call_views: v.reduce((s, x) => s + x.startCall, 0),
    requests: { n: uniq(req), slot: uniq(req.filter((l) => l.slot)), request: uniq(req.filter((l) => !l.slot)), app: uniq(req.filter((l) => l.app)), signed_up: uniq(req.filter((l) => l.uid)) },
    call_done: step(uniq(done), uniq(due), 0),
    call: path(su.filter((u) => u.path === 'call')), direct: path(su.filter((u) => u.path === 'direct')),
  };
}
/** 상담 시각이 지난 신청(취소 제외) + 이미 완료·안 옴으로 처리한 신청 */
function isDue(l, now) {
  if (l.status === 'done' || l.status === 'no_show') return true;
  return l.status === 'booked' && !!l.end && l.end < now;
}

function blockedStep({ leads, signups }, from, now) {
  // 사람 = 이메일 하나(그 창에서 신청한 것). 상담 길만 — 가입한 뒤 앱에서 신청한 사람은 가입 단계를 이미 지났다.
  const people = new Map();
  leads.filter((l) => l.at >= from && !(l.uAt && l.uAt <= l.at)).forEach((l) => {
    const p = people.get(l.email) || { due: false, done: false, signed: false, doneAt: 0 };
    if (isDue(l, now)) p.due = true;
    if (l.status === 'done') { p.done = true; p.doneAt = Math.max(p.doneAt, l.callAt); }
    if (l.uid) p.signed = true;
    people.set(l.email, p);
  });
  const P = [...people.values()];
  const su = signups.filter((u) => u.at >= from && u.owned);
  const old = (h) => (u) => now - u.at >= h * HOUR;
  const pair = (key, front, back) => ({ step: key, front: front.length, back: back.length, lost: front.length - back.length });
  const due = P.filter((p) => p.due);
  const done = P.filter((p) => p.done && (p.signed || now - p.doneAt >= FIRST_H * HOUR));
  const s4 = su.filter(old(FIRST_H)); const s5 = su.filter(old(WEEK2_H)).filter((u) => u.first); const s6 = su.filter(old(PAID_MATURE_DAYS * 24)).filter((u) => u.first && u.week2);
  const pairs = [
    pair('call_done', due, due.filter((p) => p.done)),
    pair('signup', done, done.filter((p) => p.signed)),
    pair('first_request', s4, s4.filter((u) => u.first)),
    pair('week2', s5, s5.filter((u) => u.week2)),
    pair('paid', s6, s6.filter((u) => u.paid)),
  ].map((p) => ({ ...p, held: p.front < MIN_FRONT }));
  const usable = pairs.filter((p) => !p.held);
  let worst = null;
  usable.forEach((p) => { if (p.lost > 0 && (!worst || p.lost >= worst.lost)) worst = p; });   // 동률이면 뒤쪽
  const key = worst ? worst.step : (usable.length ? 'none' : 'hold');
  return { key, advice: ADVICE[key], pairs };
}

/** @returns 깔때기 전체 — 주간 8줄(마지막 줄 = 이번 주) · 누적(2026-12-29~) · 채널 · 막힌 단계 · 처리할 상담 */
async function funnel(now = Date.now()) {
  const settings = await loadSettings();
  const domains = settings.internal_email_domains;
  const thisWeek = weekStart(now);
  const cum = dayStart(CUMULATIVE_FROM);
  const eight = thisWeek - WEEKS * 7 * DAY;                 // 끝난 8주
  const from = Math.min(cum, eight);
  const [leads, signups, [vr], [cr], [[vs]]] = await Promise.all([
    loadLeads(domains), loadSignups(from, domains),
    sequelize.query(`SELECT visit_date d, SUM(IF(source <> 'internal', views, 0)) entry, SUM(IF(path IN ('/start-call', '/en/start-call'), views, 0)) sc
                       FROM landing_visits WHERE visit_date >= ? GROUP BY visit_date`, { replacements: [ymd(from)] }),
    sequelize.query("SELECT source, SUM(views) v FROM landing_visits WHERE visit_date >= ? AND source <> 'internal' GROUP BY source", { replacements: [ymd(eight)] }),
    sequelize.query('SELECT COUNT(*) n FROM landing_visitors WHERE visit_date >= ?', { replacements: [ymd(eight)] }),
  ]);
  const visits = vr.map((r) => ({ at: dayStart(typeof r.d === 'string' ? r.d.slice(0, 10) : r.d.toISOString().slice(0, 10)), entry: Number(r.entry), startCall: Number(r.sc) }));
  const byUser = new Map();
  leads.forEach((l) => { if (l.uid && !byUser.has(l.uid)) byUser.set(l.uid, l); });   // 가장 이른 신청
  signups.forEach((u) => {
    const l = byUser.get(u.id);
    u.path = l && l.at < u.at ? 'call' : 'direct';
    u.called = !!l;
    if (u.path === 'call') u.channel = l.channel || u.channel;   // 신청이 먼저면 신청 접점이 그 사람의 첫 접점
  });
  const data = { leads, signups, visits };
  const weeks = [];
  for (let i = WEEKS - 1; i >= 0; i -= 1) { const a = thisWeek - i * 7 * DAY; weeks.push(sliceOf(a, a + 7 * DAY, data, now)); }

  const chan = Object.fromEntries(GROUPS.map((g) => [g, { group: g, visits: 0, requests: 0, signups: 0, first_request: 0, paid: 0 }]));
  cr.forEach((r) => { chan[groupOf(r.source)].visits += Number(r.v); });
  const seen = new Set();
  leads.filter((l) => l.at >= eight).forEach((l) => { if (!seen.has(l.email)) { seen.add(l.email); chan[groupOf(l.channel)].requests += 1; } });
  signups.filter((u) => u.at >= eight).forEach((u) => { const c = chan[groupOf(u.channel)]; c.signups += 1; if (u.owned && u.first) c.first_request += 1; if (u.paid) c.paid += 1; });

  const blocked = blockedStep(data, eight, now);
  const noLeads = !leads.some((l) => l.at >= now - 28 * DAY);
  return {
    weeks, last_week: sliceOf(thisWeek - 7 * DAY, thisWeek, data, now), cumulative: sliceOf(cum, now + 1, data, now),
    channels: { from: ymd(eight), visitor_days: Number(vs.n), rows: GROUPS.map((g) => chan[g]) },
    blocked, no_leads: noLeads ? ADVICE.no_leads : null,
    pending: {
      unhandled: leads.filter((l) => l.status === 'booked' && l.end && l.end < now - DAY).length,
      waiting: leads.filter((l) => !l.slot && !l.status).length,
    },
    min_base: MIN_BASE, paid_mature_days: PAID_MATURE_DAYS,
    start_call: await require('./startCall').status(),
  };
}

const STEP_KO = { call_done: '신청 → 상담 완료', signup: '상담 완료 → 가입', first_request: '가입 → 첫 부탁', week2: '첫 부탁 → 2주째 사용', paid: '2주째 사용 → 유료' };

/** 월요일 요약 본문 — 플랫폼 관리자(내부)에게만 간다. */
function weeklyText(f) {
  const s = (x) => (x.base ? `${x.n}곳(대상 ${x.base})` : x.open ? '집계 중' : '0곳');
  const block = (w) => [
    `방문 ${w.visits}회(조회 수) · 상담 신청 ${w.requests.n}곳 · 상담 완료 ${w.call_done.n}곳(시각 지난 상담 ${w.call_done.base})`,
    `상담 뒤 가입 ${w.call.signups}곳 → 첫 부탁 ${s(w.call.first_request)} → 2주째 ${s(w.call.week2)} → 유료 ${s(w.call.paid)}`,
    `바로 가입 ${w.direct.signups}곳 → 첫 부탁 ${s(w.direct.first_request)} → 2주째 ${s(w.direct.week2)} → 유료 ${s(w.direct.paid)}`,
  ];
  const b = f.blocked; const p = b.pairs.find((x) => x.step === b.key);
  return [
    `지난주 (${f.last_week.from} ~ ${f.last_week.to})`, ...block(f.last_week), '',
    `누적 (${f.cumulative.from}부터)`, ...block(f.cumulative), '',
    p ? `막힌 단계: ${STEP_KO[b.key]} — ${p.front}곳 중 ${p.lost}곳이 못 넘어감` : `막힌 단계: ${b.key === 'hold' ? '표본 부족 — 판단 보류' : '없음'}`,
    b.advice.ko, ...(f.no_leads ? [`신청 길 막힘: ${f.no_leads.ko}`] : []), '',
    `처리 안 한 상담 ${f.pending.unhandled}건 · 시간 확정 전 신청 ${f.pending.waiting}건`,
  ].join('\n');
}

async function sendWeekly() {
  const f = await funnel();
  const { notifyPlatformAdmins, APP_URL } = require('./platformNotify');
  return notifyPlatformAdmins({
    eventKind: 'inquiry', title: `[주간 깔때기] 상담 신청 ${f.last_week.requests.n}곳 · 가입 ${f.last_week.call.signups + f.last_week.direct.signups}곳`,
    body: weeklyText(f), link: `${APP_URL}/admin/landing-visits?tab=funnel`, ctaLabel: '깔때기 보기',
  });
}

module.exports = { funnel, weeklyText, sendWeekly, groupOf, blockedStep, sliceOf, weekStart, ADVICE, STEPS, GROUPS };
