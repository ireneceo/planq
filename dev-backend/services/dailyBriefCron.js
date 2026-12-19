// 매일 아침 요약 알림 (2026-12-14 · Irene «매일아침 알림 받을지 말지 … 업무 몇 개 요청 몇 개 … 워크스페이스마다 각각»)
//   설계 정본 docs/DAILY_BRIEF_DESIGN.md (Fable 설계 판정 DESIGN-READY) — 여기서 조건을 바꾸지 않는다.
//
// (사람 × 워크스페이스)당 하루 최대 1건 · 종(inbox)+푸시만 · 0건이면 안 보냄 · 기본 켜짐(notification_prefs 'daily_brief').
//   시각: 근무시간 맞춤 알림을 켠 사람 = 그 시간표의 오늘 시작 시각(그 설정 시간대) · 그 밖 = 워크스페이스 시간대 09:00.
//         창 = 시작 ~ +3시간. 놓치면 그날은 안 보낸다(오후 요약은 낡은 숫자).
//   숫자: services/todayBrief.briefCounts 한 벌(오늘 리뷰·확인 필요 배지와 같은 함수).
//   멱등: daily_brief_sends UNIQUE(user, business, brief_date) 를 먼저 INSERT 로 잡고, 잡았을 때만 notify(at-most-once).
//   ★ notify() 의 근무시간 게이트에 맡겨 잡아 두지 않는다 — 크론이 직접 판정한다(잡혔다 월요일에 낡은 숫자로 풀리면 안 된다).
const cron = require('node-cron');
const { Op } = require('sequelize');
const { Business, BusinessMember, User, DailyBriefSend } = require('../models');
const { aliveBusinessWhere } = require('./workspaceAlive');
const workHours = require('./notifyWorkHours');
const { appUrl: getAppUrl } = require('../utils/appUrl');

const DEFAULT_START_MIN = 9 * 60;
const WINDOW_MIN = 180;
const RECENT_GUARD_MS = 12 * 3600 * 1000;   // 시간대가 바뀐 사람의 날짜 경계 중복 방지(창 3시간 · 다음 창은 ≥ 21시간 뒤라 12시간이면 충분)
const KEEP_DAYS = 30;

const TEXT = {
  ko: {
    todayTasks: (n) => `오늘 업무 ${n}개`,
    todo: (n) => `확인 필요 ${n}개`,
    events: (n) => `오늘 일정 ${n}개`,
    recurring: (n) => `새 정기업무 ${n}건`,
    fallback: '확인 필요에서 오늘 할 일을 확인하세요',
    cta: '확인 필요 보기',
  },
  en: {
    todayTasks: (n) => `${n} task${n === 1 ? '' : 's'} today`,
    todo: (n) => `${n} to check`,
    events: (n) => `${n} event${n === 1 ? '' : 's'} today`,
    recurring: (n) => `${n} new recurring task${n === 1 ? '' : 's'}`,
    fallback: 'See what to do today in To check',
    cta: 'Open To check',
  },
};

/** 숫자만 싣는다(업무 제목·사람이 쓴 글 금지 — 푸시 미리보기 규칙). 0 토막은 뺀다.
 *  wsName — 이 사람이 살아 있는 워크스페이스 2곳 이상 멤버일 때만 준다(2026-12-15 Irene «워크스페이스가 여러 개인 경우 표시 · 어딘지 모르게 여러 개 와»).
 *  본문 앞 `[이름] ` — notifyTitle 규약(워크스페이스명은 제목에 넣지 않고 본문 접두가 담당). 대표가 정한 이름이라 «사람이 쓴 글» 금지 대상이 아니다(도착 카드도 싣는다). */
function composeBrief(c, lang, wsName = null) {
  const T = TEXT[lang === 'en' ? 'en' : 'ko'];
  const head = [];
  if (c.today_tasks > 0) head.push(T.todayTasks(c.today_tasks));
  if (c.todo_total > 0) head.push(T.todo(c.todo_total));
  const tail = [];
  if (c.today_events > 0) tail.push(T.events(c.today_events));
  if (c.recurring_new > 0) tail.push(T.recurring(c.recurring_new));
  const tail2 = head.length ? tail : tail.filter((x) => x !== T.recurring(c.recurring_new));
  const title = head.length ? head.join(' · ') : T.recurring(c.recurring_new);   // 둘 다 0 → «새 정기업무 R건» 이 제목
  const body = tail2.length ? tail2.join(' · ') : T.fallback;
  const name = wsName ? String(wsName).trim() : '';
  return { title, body: name ? `[${name}] ${body}` : body, cta: T.cta };
}

/** 보내는 조건 — 근무일: N+M+R>0 · (근무시간 설정 없는 사람의) 비근무일: N+R>0. 일정만 있는 날은 안 보냄. */
function shouldSend(c, workday) {
  if (workday) return c.today_tasks + c.todo_total + c.recurring_new > 0;
  return c.today_tasks + c.recurring_new > 0;
}

/**
 * 이 사람 × 워크스페이스가 지금 요약 창 안인가.
 * @returns {null | { workday:boolean }}  null = 창 밖이거나 건너뛸 날(근무시간 사람의 비근무일·휴일·휴가)
 */
async function windowState(setting, biz, userId, now, deps = {}) {
  const isHoliday = deps.isHoliday || workHours.isHoliday;
  const isOnLeave = deps.isOnLeave || workHours.isOnLeave;
  if (setting && setting.enabled) {
    const wc = workHours.wallClock(now, setting.timezone);
    const day = setting.schedule[workHours.DAY_KEYS[wc.dow]];
    if (!day) return null;                                         // 비근무일
    const start = day[0] * 60;
    if (wc.min < start || wc.min >= start + WINDOW_MIN) return null;
    const st = await workHours.offState({ ...setting, skip_holidays: true, skip_leave: true }, biz.id, now, deps);
    if (st.off) return null;                                       // 근무 밖·휴일·휴가
    return { workday: true };
  }
  const tz = biz.timezone || 'Asia/Seoul';
  const wc = workHours.wallClock(now, tz);
  if (wc.min < DEFAULT_START_MIN || wc.min >= DEFAULT_START_MIN + WINDOW_MIN) return null;
  if (await isOnLeave(biz.id, userId, wc.ymd)) return { skip: 'skipped_leave' };
  const weekend = wc.dow === 0 || wc.dow === 6;
  const holiday = !weekend && await isHoliday(biz.id, wc.ymd);
  return { workday: !weekend && !holiday };
}

function inDefaultWindow(biz, now) {
  const wc = workHours.wallClock(now, biz.timezone || 'Asia/Seoul');
  return wc.min >= DEFAULT_START_MIN && wc.min < DEFAULT_START_MIN + WINDOW_MIN;
}

/** 자정 직후 매일 정기업무 생성이 아직이면 그 틱은 쉰다(§2 순서 — 30분 넘으면 진행, fail-open). */
function waitForRecurringGen(now) {
  const minOfDay = now.getHours() * 60 + now.getMinutes();      // 서버 시계(자정 연쇄와 같은 시계)
  if (minOfDay >= 30) return false;
  const last = require('./recurringTaskGenerator').getLastDailyRunDate();
  const pad = (n) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return last !== today;
}

async function claim(userId, businessId, briefDate, now) {
  const recent = await DailyBriefSend.findOne({
    // ★ 첫 배포 표시(skipped_rollout)는 세지 않는다 — 그 행의 created_at 은 배포 시각이라 저녁 배포가 다음 날 아침을 막았다(Fable FAIL ②).
    //   그 날짜는 UNIQUE(brief_date)가 막는다.
    where: { user_id: userId, business_id: businessId, status: { [Op.ne]: 'skipped_rollout' }, created_at: { [Op.gt]: new Date(now.getTime() - RECENT_GUARD_MS) } },
    attributes: ['id'],
  });
  if (recent) return null;
  try {
    return await DailyBriefSend.create({ user_id: userId, business_id: businessId, brief_date: briefDate, status: 'claimed', created_at: now });
  } catch (e) {
    if (e && e.name === 'SequelizeUniqueConstraintError') return null;   // 다른 틱·프로세스가 먼저 잡음
    throw e;
  }
}

async function briefOne({ user, biz, setting, now, io, deps, multiWs = false }) {
  const ws = await windowState(setting, biz, user.id, now, deps);
  if (!ws) return 'outside';
  const { dateStrInTz } = require('../utils/datetime');
  const briefDate = dateStrInTz(now, biz.timezone || 'Asia/Seoul');
  const row = await claim(user.id, biz.id, briefDate, now);
  if (!row) return 'already';
  if (ws.skip) { await row.update({ status: ws.skip }); return ws.skip; }

  // 이어지는 업무 «순서 어긋남» 아침 묶음(docs/TASK_BATON_DESIGN.md §5-3) — 요약이 나가면 한 줄로 합치고, 안 나가면 따로 한 통.
  //   요약의 «0건이면 안 보냄» 판정에는 넣지 않는다. 실패해도 요약은 그대로.
  let slip = null;
  try { slip = await require('./taskBaton/digest').collectFor(user.id, biz.id, briefDate, deps && deps.batonCache); }
  catch (e) { console.warn('[dailyBrief baton]', e.message); }
  const sendSlipAlone = () => (slip ? require('./taskBaton/digest').sendAlone(user.id, biz.id, slip, io).catch((e) => console.warn('[dailyBrief baton alone]', e.message)) : null);

  const { isAllowed, notify } = require('../routes/notifications');
  const [inbox, push] = await Promise.all([
    isAllowed(user.id, biz.id, 'daily_brief', 'inbox'),
    isAllowed(user.id, biz.id, 'daily_brief', 'push'),
  ]);
  if (!inbox && !push) { await sendSlipAlone(); await row.update({ status: 'skipped_off' }); return 'skipped_off'; }

  const counts = await require('./todayBrief').briefCounts(user, biz.id, biz.timezone || 'Asia/Seoul', now);
  if (!shouldSend(counts, ws.workday)) { await sendSlipAlone(); await row.update({ status: 'skipped_zero', counts }); return 'skipped_zero'; }

  const wsLabel = multiWs ? (biz.brand_name || biz.name || null) : null;
  await notify({
    userId: user.id, businessId: biz.id, eventKind: 'daily_brief',
    title: (lang) => composeBrief(counts, lang, wsLabel).title,
    body: (lang) => {
      const b = composeBrief(counts, lang, wsLabel).body;
      return slip ? `${b} · ${require('./taskBaton/messages').slipLine(slip.count, lang)}` : b;
    },
    ctaLabel: (lang) => composeBrief(counts, lang, wsLabel).cta,
    link: `${getAppUrl()}/todo`,
    tag: `daily-brief-${biz.id}`,
    workspaceName: biz.brand_name || biz.name || null,
    skipChannels: ['email', 'chat', 'kakao', 'whatsapp'],
    suppressEscalation: true,                                    // 푸시 실패 메일 재알림 금지
    ioApp: io || null,
  });
  await row.update({ status: 'sent', counts });
  return 'sent';
}

/**
 * 한 틱. now 를 주입할 수 있다(검사 — 가짜 시각). 반환: 상태별 수.
 * opts.onlyUserIds — 검사용 좁히기(개발 검증 중 실사용자 발송 금지).
 */
async function runDailyBrief(now = new Date(), opts = {}) {
  const out = { sent: 0, skipped_zero: 0, skipped_off: 0, skipped_leave: 0, already: 0, outside: 0, fail: 0, waited: false };
  if (!opts.ignoreRecurringWait && waitForRecurringGen(now)) { out.waited = true; return out; }

  // 이어지는 업무 — 훅이 놓친 열림 대조(서버 하루 한 번 · docs/TASK_BATON_DESIGN.md §4-5)
  if (!opts.onlyUserIds) await require('./taskBaton/reconcile').reconcile(now).catch((e) => console.warn('[dailyBrief baton reconcile]', e.message));
  const batonCache = new Map();
  opts = { ...opts, deps: { ...(opts.deps || {}), batonCache } };
  const whIds = await workHours.enabledUserIds();
  const bizWhere = { ...aliveBusinessWhere() };
  if (opts.onlyBusinessIds) bizWhere.id = { [Op.in]: opts.onlyBusinessIds };   // 검사용 좁히기
  const bizs = await Business.findAll({ where: bizWhere, attributes: ['id', 'name', 'brand_name', 'timezone'] });
  const settingCache = new Map();
  const wsCountCache = new Map();   // user_id → 살아 있는 워크스페이스 멤버십 수(이번 틱 한 번)
  const wsCountOf = async (userId) => {
    if (!wsCountCache.has(userId)) {
      const n = await BusinessMember.count({
        where: { user_id: userId, removed_at: null },
        include: [{ model: Business, required: true, attributes: [], where: aliveBusinessWhere() }],
      });
      wsCountCache.set(userId, n);
    }
    return wsCountCache.get(userId);
  };

  for (const biz of bizs) {
    const open = inDefaultWindow(biz, now);
    // 창이 닫힌 워크스페이스는 근무시간 맞춤 사람만 본다(그 사람 시작 시각이 다를 수 있다)
    if (!open && !whIds.size) continue;
    const memberWhere = { business_id: biz.id, removed_at: null, user_id: { [Op.ne]: null } };
    if (!open) memberWhere.user_id = { [Op.in]: [...whIds] };
    if (opts.onlyUserIds) memberWhere.user_id = { [Op.in]: opts.onlyUserIds.filter((id) => open || whIds.has(id)) };
    const members = await BusinessMember.findAll({
      where: memberWhere, attributes: ['user_id'],
      include: [{ model: User, as: 'user', required: true, attributes: ['id', 'email', 'language', 'platform_role', 'is_ai', 'is_guest', 'status'] }],
    });
    for (const m of members) {
      const user = m.user;
      if (!user || user.is_ai || user.is_guest || (user.status && user.status !== 'active')) continue;
      try {
        let setting = null;
        if (whIds.has(Number(user.id))) {
          if (!settingCache.has(user.id)) settingCache.set(user.id, workHours.plain(await workHours.loadSetting(user.id)));
          setting = settingCache.get(user.id);
        }
        const multiWs = (await wsCountOf(user.id)) >= 2;
        const r = await briefOne({ user, biz, setting, now, io: opts.io, deps: opts.deps, multiWs });
        out[r] = (out[r] || 0) + 1;
      } catch (e) {
        out.fail += 1;
        console.warn('[dailyBrief] user', user.id, 'biz', biz.id, e.message);
      }
    }
  }
  return out;
}

async function prune(now = new Date()) {
  return DailyBriefSend.destroy({ where: { created_at: { [Op.lt]: new Date(now.getTime() - KEEP_DAYS * 86400000) } } });
}

function initDailyBriefCron(io = null) {
  cron.schedule('5,35 * * * *', async () => {
    try {
      const r = await runDailyBrief(new Date(), { io });
      if (r.sent || r.fail || r.waited) console.log('[dailyBrief]', JSON.stringify(r));
      if (new Date().getMinutes() < 10 && new Date().getHours() === 3) await prune();
    } catch (e) { console.warn('[dailyBrief] tick failed', e.message); }
  });
  console.log('[dailyBrief] initialized — runs at :05 and :35 every hour');
}

module.exports = { initDailyBriefCron, runDailyBrief, composeBrief, shouldSend, windowState, prune };
