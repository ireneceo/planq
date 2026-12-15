// services/calendarReverseSync.js — 역방향 동기화 (구글 → PlanQ). 운영 피드백 #242 ②.
//
// 문제
//   PlanQ 일정은 구글로 잘 나갔지만(push), **구글에서 고친 내용이 PlanQ 로 돌아오지 않았다.**
//   역방향 코드가 아예 없었다 — `events.list` 는 읽기 전용 오버레이 1곳뿐이었고 그마저
//   `isPlanqOrigin()` 으로 PlanQ 일정을 명시적으로 걸러내는 구조라, 구조상 되돌아올 수 없었다.
//
// v1 범위 (★ 절단면)
//   **PlanQ 가 만든 일정만** 되돌려 받는다 = `calendar_event_gcal_links` 에 링크가 있는 것만.
//   구글에서 새로 만든 일정을 PlanQ 일정으로 **가져오지 않는다** — 그건 "가져오기(import)" 라는
//   별개 기능이고, 이미 있는 읽기 전용 오버레이와 화면에서 **같은 일정이 두 번 그려진다**.
//   Irene 요구 원문도 "Q calendar에서 생성된 일정을 구글에서 수정하면 반영 안 됨" 이다.
//
// 전달 방식 — watch(push) 가 아니라 syncToken 증분 폴링
//   watch 채널은 수신 도메인 검증·7일 만료 재등록·중복 수신 처리가 붙는다. v1 과잉.
//
// 무한 루프를 막는 두 겹
//   ① etag 1차 필터 — 우리가 민 버전의 etag(`link.last_pushed_etag`)와 같으면 내 변경이므로 무시.
//      ★ etag 만으로는 부족하다. 구글 etag 는 참석자 응답·리마인더처럼 **우리가 안 미는
//        메타데이터 변화로도 바뀐다** → 그때마다 "남의 변경" 으로 오인해 되돌리기가 발동한다.
//   ② 멱등 가드(정본) — 화이트리스트 필드를 비교해 **실제로 다른 게 없으면 no-op**.
//      이게 있으면 etag 가 어긋나도 루프가 자생할 수 없다.
//
// 되돌려 받는 필드 (화이트리스트)
//   title / description / location / start_at / end_at / all_day / rrule
//   ★ 되돌려 받지 않는 것: 공개범위(vlevel)·참석자·담당자 등 PlanQ 고유 필드.
//     구글에는 이 개념이 없어 되돌리면 PlanQ 권한 모델이 파괴된다.
const { Op } = require('sequelize');
const { google } = require('googleapis');
const {
  CalendarEvent, CalendarEventGcalLink, ExternalConnection, BusinessCloudToken, BusinessMember,
} = require('../models');
const personalOauth = require('./personalOauth');
const personalCalendar = require('./personalCalendar');
const gcal = require('./google_calendar');
const calendarSync = require('./calendarSync');
const calendarPermission = require('./calendarPermission');
const { createAuditLog } = require('./auditService');

// 부트스트랩(최초 전체 1회)에서 훑을 페이지 상한. 초과분은 **조용히 버리지 않고 로그로 남긴다** —
//   말없이 자르면 "전부 커버했다" 로 읽힌다.
const BOOTSTRAP_PAGE_CAP = 20;
const PAGE_SIZE = 250;

/** 구글 종일 end.date(배타적) → PlanQ 마지막 날 23:59:59 (쓰기측 +1 과 정확히 대칭) */
function toPlanqTimes(item) {
  const start = item.start || {};
  const end = item.end || {};
  const allDay = !!start.date && !start.dateTime;
  if (allDay) {
    const endDate = end.date ? personalCalendar.exclusiveEndToInclusive(end.date) : start.date;
    // 종일 = UTC 자정 부호화(utils/allDayDate). Z 를 명시한다 — 없으면 Node 로컬 파싱이라 서버 TZ 가 UTC 일 때만 우연히 맞는다.
    return { all_day: true, start_at: new Date(`${start.date}T00:00:00Z`), end_at: new Date(`${endDate}T23:59:59Z`) };
  }
  return {
    all_day: false,
    start_at: start.dateTime ? new Date(start.dateTime) : null,
    end_at: end.dateTime ? new Date(end.dateTime) : null,
  };
}

/** 구글 recurrence 배열 → PlanQ rrule 단일 문자열 (RRULE: 접두 제거). 없으면 null. */
function toPlanqRrule(item) {
  const arr = Array.isArray(item.recurrence) ? item.recurrence : null;
  if (!arr || !arr.length) return null;
  const r = arr.find((x) => String(x).toUpperCase().startsWith('RRULE:'));
  return r ? String(r).replace(/^RRULE:/i, '') : null;
}

/** 구글 이벤트 → PlanQ 화이트리스트 patch 후보 */
function toPatch(item) {
  const times = toPlanqTimes(item);
  return {
    title: item.summary || '(제목 없음)',
    description: item.description ?? null,
    location: item.location ?? null,
    start_at: times.start_at,
    end_at: times.end_at,
    all_day: times.all_day,
    rrule: toPlanqRrule(item),
  };
}

const sameTime = (a, b) => {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return new Date(a).getTime() === new Date(b).getTime();
};

/**
 * 멱등 가드(정본) — 실제로 달라진 화이트리스트 필드만 남긴다. 비면 no-op.
 * etag 가 흔들려도 이 diff 가 비면 아무 일도 일어나지 않으므로 루프가 자생할 수 없다.
 */
function diffAgainstEvent(event, patch) {
  const out = {};
  if ((event.title || '') !== (patch.title || '')) out.title = patch.title;
  if ((event.description || '') !== (patch.description || '')) out.description = patch.description;
  if ((event.location || '') !== (patch.location || '')) out.location = patch.location;
  if (!!event.all_day !== !!patch.all_day) out.all_day = patch.all_day;
  if (patch.start_at && !sameTime(event.start_at, patch.start_at)) out.start_at = patch.start_at;
  if (patch.end_at && !sameTime(event.end_at, patch.end_at)) out.end_at = patch.end_at;
  if ((event.rrule || null) !== (patch.rrule || null)) out.rrule = patch.rrule;
  return out;
}

/**
 * 제외 사유 고정 어휘 — **코드 분기와 1:1**.
 *
 * ★ 분기 없는 어휘를 추가하지 말 것. 설계 초안에 `sync_disabled` 가 있었는데 reverse 경로에는
 *   그 분기가 없었다(`sync_enabled` 는 push 전용 축이다). 어휘만 있고 분기가 없으면 "사유가 다 있다"
 *   는 착시가 생겨, **이 관찰성 장치가 잡으려던 바로 그 침묵을 스스로 재생산한다**.
 */
const EXCLUSION_REASONS = Object.freeze(['no_links', 'no_calendar_scope', 'sync_error', 'inactive']);

/**
 * 폴링 대상 **분류** — 포함과 제외를 한 함수가 함께 결정한다.
 *
 * 왜 분류인가 (설계 C5): 예전에는 `continue` 로 조용히 빠뜨렸다. 그러면 "소스 ≥1 인데 idle" 이
 * 무로그라, **정상 idle 과 특정 소스의 조용한 탈락을 구분할 수 없다**. 이번 사고의 본질이 그 침묵이었다
 * (운영에서 감사로그 0건으로야 역방향이 죽어 있음을 알았다).
 * if/else 사슬의 **끝만 포함**이라, 사유 없는 제외가 구조상 불가능하다.
 *
 * ★ `is_active` 를 쿼리 where 에서 뺐다 — 빼지 않으면 걸러진 연결이 후보 집합에서 사라져
 *   `inactive` 사유를 애초에 산출할 수 없다(빠진 줄도 모른다). 필터가 아니라 분류로 옮긴 이유다.
 * ★ 워크스페이스에는 is_active 축이 없다(BusinessCloudToken 에 그 컬럼이 없다) — 비대칭은 의도다.
 *
 * 판정 순서는 근본적인 것부터: inactive(연결 자체가 꺼짐) → 권한 → 오류 → 링크 0.
 *
 * health-check 가 **이 함수를 그대로 재사용**한다. 별도 근사 구현을 두면 두 벌로 갈라져
 * 가드가 실제 동작이 아니라 자기 사본을 검사하게 된다.
 *
 * @returns {Promise<{sources: Array, excluded: Array<{kind, id, businessId, reason}>}>}
 */
async function classifySources() {
  const sources = [];
  const excluded = [];

  const conns = await ExternalConnection.findAll({
    where: { provider: 'google_calendar', owner_scope: 'user' },
  });
  for (const conn of conns) {
    const at = { kind: 'personal', id: conn.id, businessId: conn.business_id };
    if (!conn.is_active) { excluded.push({ ...at, reason: 'inactive' }); continue; }
    if (!personalCalendar.hasCalendarWrite(conn)) { excluded.push({ ...at, reason: 'no_calendar_scope' }); continue; }
    // 죽은 연결은 제외 — 5분 cron 이 계속 부딪히면 fail_count 가 하루 288 씩 오른다.
    if (conn.last_sync_error) { excluded.push({ ...at, reason: 'sync_error' }); continue; }
    // 링크가 하나도 없는 연결은 부를 이유가 없다(구글 쿼터·로그 낭비).
    const n = await CalendarEventGcalLink.count({ where: { target: 'personal', connection_id: conn.id } });
    if (n === 0) { excluded.push({ ...at, reason: 'no_links' }); continue; }
    sources.push({ kind: 'personal', conn, businessId: conn.business_id });
  }

  const tokens = await BusinessCloudToken.findAll({ where: { provider: 'gcal' } });
  for (const token of tokens) {
    const at = { kind: 'workspace', id: token.id, businessId: token.business_id };
    if (!gcal.hasWriteScope(token.scope)) { excluded.push({ ...at, reason: 'no_calendar_scope' }); continue; }
    if (token.last_error) { excluded.push({ ...at, reason: 'sync_error' }); continue; }
    // ★ 반드시 business_id 로 좁힌다. 워크스페이스 링크는 connection_id 가 NULL 이라
    //   `{ target:'workspace' }` 만으로 세면 **다른 워크스페이스의 링크까지 센다** —
    //   링크가 0인 워크스페이스를 남의 데이터 때문에 폴링 대상으로 올리게 된다.
    //   테넌트 축은 link 에 없고 CalendarEvent 에 있으므로 조인으로 좁힌다.
    const n = await CalendarEventGcalLink.count({
      where: { target: 'workspace' },
      include: [{ model: CalendarEvent, as: 'event', required: true, attributes: [], where: { business_id: token.business_id } }],
    });
    if (n === 0) { excluded.push({ ...at, reason: 'no_links' }); continue; }
    sources.push({ kind: 'workspace', token, businessId: token.business_id });
  }

  return { sources, excluded };
}

async function clientFor(source) {
  if (source.kind === 'personal') {
    const auth = await personalOauth.getAuthedClient(source.conn);
    return google.calendar({ version: 'v3', auth });
  }
  return await gcal.getCalendarClient(source.token);
}

const cursorOf = (source) => (source.kind === 'personal' ? source.conn.gcal_sync_token : source.token.gcal_sync_token);
const saveCursor = (source, tokenStr) => (source.kind === 'personal'
  ? source.conn.update({ gcal_sync_token: tokenStr })
  : source.token.update({ gcal_sync_token: tokenStr }));

/**
 * 이 소스가 실제로 들여다볼 gcal_event_id 집합.
 *
 * 부트스트랩은 캘린더 **전체**를 훑으므로(수천 건일 수 있다) 항목마다 DB 를 두드리면 안 된다.
 * 링크 집합을 먼저 한 번 읽어 메모리에서 거른다 — DB 부하가 링크 수에 비례하고,
 * **남의 사생활 일정은 조회조차 하지 않는다**(링크 없는 항목은 애초에 손대지 않는다는 계약과 정합).
 */
async function linkedGcalIds(source) {
  const rows = source.kind === 'personal'
    ? await CalendarEventGcalLink.findAll({
      where: { target: 'personal', connection_id: source.conn.id }, attributes: ['gcal_event_id'],
    })
    : await CalendarEventGcalLink.findAll({
      where: { target: 'workspace' },
      attributes: ['gcal_event_id'],
      include: [{ model: CalendarEvent, as: 'event', required: true, attributes: [], where: { business_id: source.businessId } }],
    });
  return new Set(rows.map((r) => r.gcal_event_id));
}

/**
 * 변경분 수집.
 *
 * ★ `singleEvents: false` 가 계약이다. true 로 두면 정기일정 변경이 **인스턴스 단위로 쏟아져**
 *   PlanQ 의 "rrule 단일 row" 모델과 맞지 않는다. false 면 시리즈 수정은 부모 이벤트 1건으로 오고,
 *   단일 회차 예외는 `recurringEventId` 를 단 별도 이벤트로 와서 링크가 없어 자연히 무시된다.
 *
 * ★ 커서가 없는 첫 회차(**부트스트랩**)도 변경을 **적용한다**. 여기를 버리면 안 된다 —
 *   2026-08-13 운영 실측: 연동 06:18 → 구글에서 제목 수정 06:19:37 → 첫 cron 회차가 그 변경을
 *   수집만 하고 버린 채 커서를 저장 → 구글 "PlanQ수정1234" vs PlanQ "연동 테스트_PlanQ수정" 로
 *   **영구 불일치**(감사로그 `event.reverse_sync` 운영 누적 0건). 연동 직후가 사용자가 반드시
 *   테스트하는 순간이라, 이 창이 곧 "역방향은 아예 안 된다" 는 경험이었다.
 *
 *   버릴 이유였던 "구글의 옛 상태로 PlanQ 를 덮는다" 는 **이미 세 겹이 막고 있다**:
 *     ① 링크 없는 항목은 손대지 않는다(구글에서 새로 만든 일정은 범위 밖)
 *     ② 화이트리스트 diff 가 비면 no-op
 *     ③ 시각 비교 — PlanQ 가 같거나 더 최신이면 skip (구글의 오래된 상태는 여기서 걸린다)
 *   즉 "적용"은 **구글이 더 최신이고 실제로 다른** 항목에만 일어난다. 그게 이 기능의 정의다.
 */
async function collectChanges(cal, source, linkedIds) {
  const syncToken = cursorOf(source);
  // 개인 연결은 사람이 골라 둔 캘린더를 본다(personalCalendar.calendarIdOf — 기본 primary). 캘린더를 바꾸면
  //   라우트가 커서(gcal_sync_token)를 비워 새 캘린더를 처음부터(부트스트랩) 읽는다. 옛 캘린더에 남은 링크는
  //   더 이상 되돌려 받지 않는다(PlanQ → 구글 갱신은 링크의 gcal_calendar_id 로 계속된다).
  //   팀 연결도 같다 — 대표가 고른 캘린더(gcal.calendarIdOf, 기본 primary). 바꾸면 routes/cloud.js 가 커서를 비운다.
  const calendarId = source.kind === 'personal' ? personalCalendar.calendarIdOf(source.conn) : gcal.calendarIdOf(source.token);
  const base = { calendarId, singleEvents: false, maxResults: PAGE_SIZE, showDeleted: true };
  const items = [];
  let unlinked = 0;
  let pageToken = null;
  let pages = 0;
  let nextSyncToken = null;
  const bootstrap = !syncToken;

  do {
    let resp;
    try {
      resp = await cal.events.list(
        { ...base, ...(syncToken ? { syncToken } : {}), ...(pageToken ? { pageToken } : {}) },
        { timeout: 15000 },
      );
    } catch (e) {
      const code = e && (e.code || e.status);
      if (code === 410) {
        // 커서 만료 — 토큰을 버리고 다음 회차에 재부트스트랩. 토큰은 캐시지 원장이 아니다.
        await saveCursor(source, null);
        return { items: [], nextSyncToken: null, expired: true, bootstrap, unlinked: 0 };
      }
      throw e;
    }
    for (const item of (resp.data.items || [])) {
      if (linkedIds.has(item.id)) items.push(item);
      else unlinked += 1;
    }
    pageToken = resp.data.nextPageToken || null;
    nextSyncToken = resp.data.nextSyncToken || nextSyncToken;
    pages += 1;
    if (bootstrap && pages >= BOOTSTRAP_PAGE_CAP && pageToken) {
      // 상한 도달 — 커서를 못 만든 채 끊는다. 조용히 자르지 않고 남긴다.
      //   ★ 여기까지 모은 항목은 **버리지 않고 적용한다** — 가드가 멱등이라 다음 회차가 다시
      //     훑어도 같은 결과다. 버리면 커서를 영영 못 만드는 캘린더에서 역방향이 영구 정지한다.
      console.warn(`[reverseSync] 부트스트랩 페이지 상한(${BOOTSTRAP_PAGE_CAP}) 초과 — 커서 미확보, 다음 회차 재시도`);
      return { items, nextSyncToken: null, truncated: true, bootstrap, unlinked };
    }
  } while (pageToken);

  return { items, nextSyncToken, bootstrap, unlinked };
}

/** 이 링크의 소유자가 이 일정을 편집할 수 있는가 — 라우트와 **같은 헬퍼**로 판정한다. */
async function ownerCanEdit(event, userId, businessId) {
  if (!userId) return false;
  const bm = await BusinessMember.findOne({ where: { user_id: userId, business_id: businessId } });
  return calendarPermission.canEditEvent(event, bm, userId);
}

/**
 * 역방향 반영 후, **같은 일정의 다른 목적지 사본**을 최신으로 맞춘다.
 *
 * ★ 이게 없으면 다른 사본이 영구 stale 이다. "다음 push 때 정렬된다" 는 거짓 —
 *   다음 push 는 사용자가 PlanQ 에서 직접 편집해야만 발생한다.
 *   etag 가드가 있으므로 여기서 미는 것은 루프를 만들지 않는다(자기 etag 로 기록되므로).
 */
async function propagateToOtherLinks(event, businessId, sourceLinkId) {
  const links = await CalendarEventGcalLink.findAll({
    where: { event_id: event.id, ...(sourceLinkId ? { id: { [Op.ne]: sourceLinkId } } : {}) },
  });
  let n = 0;
  for (const link of links) {
    try {
      if (await calendarSync.updateAtLink(link, event, businessId, null)) n += 1;
    } catch (e) {
      console.error(`[reverseSync] 사본 전파 실패 link#${link.id}: ${e.message}`);
    }
  }
  return n;
}

// ── 소스별 폴링 상태 (in-memory) ────────────────────────────────────────────
//
// ★ 왜 여기인가: 겹침 가드가 여태 `calendarReverseSyncCron` 모듈 로컬 `running` 하나였다.
//   cron 밖에서 폴링을 부르는 경로(수동 "지금 동기화")가 생기면 그 가드를 **우회**해
//   같은 커서로 동시 폴링 → 감사로그 중복 · etag 경합 · 더 오래된 nextSyncToken 저장이 난다.
//   그래서 관문을 **폴링 함수 자신**에게 내린다. cron 과 수동 호출이 같은 문을 지난다.
// ★ 전제: PM2 **fork 모드 · instances 1**. cluster 로 바꾸면 이 in-memory 락은 무효가 되므로
//   그때는 DB 행 잠금(SELECT … FOR UPDATE)이나 Redis 로 올려야 한다.
const inFlight = new Set();
/** 소스별 마지막 "확인" 시각·연속 빈 회차. 사용자에게 보여줄 값이라 반영 시각과 구분한다. */
const pollState = new Map();   // key → { lastCheckedAt:Date, emptyStreak:number, nextPollAt:number }

const sourceKey = (source) => `${source.kind}:${source.kind === 'personal' ? source.conn.id : source.token.id}`;

/** 백오프 — 기본 1분, 연속 빈 회차 10회부터 5분. 변경·수동호출·화면복귀 시 즉시 1분으로 복귀. */
const FAST_MS = 60 * 1000;
const SLOW_MS = 5 * 60 * 1000;
const EMPTY_STREAK_TO_SLOW = 10;

/** 이 소스를 지금 폴링할 차례인가 (cron 이 매 1분 돌면서 이걸로 거른다). */
function isDue(source, now = Date.now()) {
  const st = pollState.get(sourceKey(source));
  return !st || !st.nextPollAt || st.nextPollAt <= now;
}

/** 다음 회차를 앞당긴다 — 수동 동기화·화면 복귀·재연결 직후. */
function markActive(source) {
  const key = sourceKey(source);
  const st = pollState.get(key) || { emptyStreak: 0 };
  st.emptyStreak = 0;
  st.nextPollAt = 0;
  pollState.set(key, st);
}

/** 화면에 보여줄 폴링 상태 — 라우트가 읽는다(“마지막 확인 N분 전”). */
function getPollState(source) {
  const st = pollState.get(sourceKey(source));
  return st ? { last_checked_at: st.lastCheckedAt || null, interval_ms: st.emptyStreak >= EMPTY_STREAK_TO_SLOW ? SLOW_MS : FAST_MS } : null;
}

/**
 * 한 소스(개인 연결 또는 워크스페이스 토큰)의 변경분을 PlanQ 에 반영한다.
 * @returns {Promise<{applied:number, skipped:number, unlinked:number, errors:Array, busy?:boolean}>}
 */
async function pollSource(source, { io = null } = {}) {
  const out = { applied: 0, skipped: 0, unlinked: 0, errors: [] };
  const key = sourceKey(source);
  // ★ 같은 소스를 두 경로가 동시에 돌지 않게 한다. 잡지 못하면 **조용히 넘기지 않고** busy 로 알린다.
  if (inFlight.has(key)) return { ...out, busy: true };
  inFlight.add(key);
  try {
    return await pollSourceInner(source, { io, key, out });
  } finally {
    inFlight.delete(key);
  }
}

async function pollSourceInner(source, { io, key, out }) {
  const cal = await clientFor(source);
  const linkedIds = await linkedGcalIds(source);
  const {
    items, nextSyncToken, expired, truncated, bootstrap, unlinked,
  } = await collectChanges(cal, source, linkedIds);
  // 커서 만료는 이번 회차에 볼 게 없다(다음 회차가 재부트스트랩). 상한 초과는 **모은 만큼 적용**하고
  //   커서만 못 만든 상태이므로 여기서 끊지 않는다.
  if (expired) return finishPoll(key, { ...out, note: 'sync_token_expired' });
  out.unlinked += unlinked;

  for (const item of items) {
    try {
      // ★ 워크스페이스 링크는 connection_id 가 NULL 이라 그것만으로는 테넌트가 좁혀지지 않는다.
      //   CalendarEvent 조인으로 business_id 를 강제한다 (멀티테넌트 격리 — 모든 조회에 필수).
      const link = source.kind === 'personal'
        ? await CalendarEventGcalLink.findOne({
          where: { gcal_event_id: item.id, target: 'personal', connection_id: source.conn.id },
        })
        : await CalendarEventGcalLink.findOne({
          where: { gcal_event_id: item.id, target: 'workspace' },
          include: [{ model: CalendarEvent, as: 'event', required: true, attributes: [], where: { business_id: source.businessId } }],
        });
      // 링크 없음 = PlanQ 가 만든 일정이 아니다 → v1 범위 밖.
      //   ★ 내용을 로그·DB 에 남기지 않는다 — 사용자 개인 캘린더의 사생활이다.
      if (!link) { out.unlinked += 1; continue; }

      if (item.status === 'cancelled') {
        // 구글에서 지워짐 → **PlanQ 일정은 지우지 않는다.** 파괴를 자동화하지 않는다.
        //   링크만 회수해 다음 저장 때 다시 만들어지게 한다.
        await link.destroy();
        // 개인 캘린더에서 사람이 지운 것 — 묘비를 남겨 백필·청소가 되살리지 않게 한다(사람이 PlanQ 에서 저장하면 다시 올라간다).
        //   감사는 사건 코드만(제목·내용 없음 — 개인 캘린더의 사생활).
        try {
          const ev = await CalendarEvent.findByPk(link.event_id);
          if (ev) {
            if (link.target === 'personal') await calendarSync.markPersonalRemoved(ev);
            createAuditLog({ action: 'calendar.gcal_link_dropped', targetType: 'calendar_event', targetId: ev.id, businessId: ev.business_id, userId: null, newValue: { event_id: ev.id, target: link.target, reason: 'google_cancelled' } });
          }
        } catch (te) { console.warn('[reverseSync] 묘비 기록 실패:', te.message); }
        out.applied += 1;
        continue;
      }

      // ① etag 1차 필터 — 내가 민 버전 그대로면 내 변경이다.
      if (item.etag && link.last_pushed_etag && item.etag === link.last_pushed_etag) { out.skipped += 1; continue; }

      const event = await CalendarEvent.findByPk(link.event_id);
      if (!event) { await link.destroy(); out.unlinked += 1; continue; }

      // ② 멱등 가드(정본) — 화이트리스트 diff 가 비면 아무것도 하지 않는다.
      const patch = diffAgainstEvent(event, toPatch(item));
      if (!Object.keys(patch).length) {
        if (item.etag && item.etag !== link.last_pushed_etag) await link.update({ last_pushed_etag: item.etag });
        out.skipped += 1;
        continue;
      }

      // 권한 — 링크 소유자가 이 일정을 편집할 수 있어야 한다(라우트와 같은 헬퍼).
      //   ★ 워크스페이스 링크는 `user_id` 가 **항상 NULL** 이다(reconcile 이 그렇게 만든다 —
      //     워크스페이스 목적지는 사람이 아니라 워크스페이스 하나뿐이라 소유자 개념이 없다).
      //     그래서 link.user_id 만 보면 actor 가 null 이 되어 `ownerCanEdit` 이 무조건 false →
      //     **워크스페이스 캘린더에서 고친 변경이 전부 조용히 폐기된다**(운영 링크 6/8 이 워크스페이스).
      //     워크스페이스 연결을 실제로 맺은 사람 = `BusinessCloudToken.connected_by` 를 actor 로 쓴다.
      const actorId = link.user_id
        || (source.kind === 'personal'
          ? source.conn.user_id
          : (source.token && source.token.connected_by) || null);
      if (!(await ownerCanEdit(event, actorId, event.business_id))) {
        out.skipped += 1;
        console.warn(`[reverseSync] 권한 없음 — event#${event.id} actor#${actorId} 변경 무시`);
        continue;
      }

      // 충돌 — 구글 updated(ms) vs PlanQ updated_at(DATETIME(3)). 최신 우선, 동률이면 PlanQ 우선.
      //   PlanQ 가 공개범위·권한을 들고 있으므로 동률에서 우리 쪽을 남긴다.
      const gUpdated = item.updated ? new Date(item.updated).getTime() : 0;
      const pUpdated = event.updatedAt ? new Date(event.updatedAt).getTime() : 0;
      if (pUpdated >= gUpdated) { out.skipped += 1; continue; }

      const before = {
        title: event.title, description: event.description, location: event.location,
        start_at: event.start_at, end_at: event.end_at, all_day: event.all_day, rrule: event.rrule,
      };
      // ★ 서비스 레벨에서 직접 갱신한다 — push 는 라우트가 reconcile 을 부를 때만 일어나므로
      //   여기서는 애초에 발화하지 않는다(에코 차단).
      await event.update(patch);
      if (item.etag) await link.update({ last_pushed_etag: item.etag });

      // 나머지 목적지 사본 정렬 (stale 방지)
      await propagateToOtherLinks(event, event.business_id, link.id);

      await createAuditLog({
        user_id: actorId, business_id: event.business_id,
        action: 'event.reverse_sync',
        target_type: 'calendar_event', target_id: event.id,
        old_value: before,
        new_value: { ...patch, source: 'gcal_reverse_sync', gcal_event_id: item.id },
      });

      // CLAUDE.md 16번 — 열려 있는 캘린더 화면이 새로고침 없이 갱신돼야 한다.
      //   notify(푸시/메일)는 **하지 않는다** — 구글에서 글자 하나 고칠 때마다 알림이 가면 소음이다.
      //   결정: broadcast 만.
      if (io && event.business_id) {
        const full = await CalendarEvent.findByPk(event.id);
        io.to(`business:${event.business_id}`).emit('event:updated', { id: full.id, business_id: full.business_id, project_id: full.project_id || null });   // 신호만(2026-09-27 점검)
      }
      out.applied += 1;
    } catch (e) {
      out.errors.push({ gcal_event_id: item.id, message: e.message });
    }
  }

  if (nextSyncToken) await saveCursor(source, nextSyncToken);
  return finishPoll(key, { ...out, bootstrap: !!bootstrap, ...(truncated ? { note: 'bootstrap_truncated' } : {}) });
}

/**
 * 회차 종료 기록 — "마지막 확인 시각" 과 백오프.
 * ★ 확인(checked) 과 반영(applied) 을 구분한다. 건강한 워크스페이스는 며칠간 반영이 0인 게 정상인데
 *   "마지막 반영 5일 전" 만 보여주면 사용자는 고장으로 읽는다(이번 신고의 심리 그대로).
 */
function finishPoll(key, result) {
  const st = pollState.get(key) || { emptyStreak: 0 };
  st.lastCheckedAt = new Date();
  const didSomething = (result.applied || 0) > 0 || (result.skipped || 0) > 0;
  st.emptyStreak = didSomething ? 0 : (st.emptyStreak || 0) + 1;
  st.nextPollAt = Date.now() + (st.emptyStreak >= EMPTY_STREAK_TO_SLOW ? SLOW_MS : FAST_MS);
  pollState.set(key, st);
  return result;
}

/**
 * cron 진입점 — 폴링할 차례가 된 소스만 1회 폴링. 개별 소스 실패는 삼키고 계속한다.
 * @param {boolean} force  차례(백오프)를 무시하고 전부 돈다 — 수동 "지금 동기화" 경로.
 * @param {function} filter  소스 부분집합만 (수동 호출이 자기 워크스페이스·자기 연결만 돌 때)
 */
async function runAll({ io = null, force = false, filter = null } = {}) {
  const total = {
    sources: 0, applied: 0, skipped: 0, unlinked: 0, errors: 0, busy: 0, deferred: 0, excluded: [],
  };
  let sources = [];
  try {
    const c = await classifySources();
    sources = c.sources;
    total.excluded = c.excluded;
  } catch (e) {
    console.error('[reverseSync] 소스 조회 실패:', e.message);
    return total;
  }
  // 지운 워크스페이스(유예 중)의 연결은 구글을 부르지 않는다(WORKSPACE_DELETION ⑦). 워크스페이스 없는 개인 연결은 그대로.
  const alive = await require('./workspaceAlive').aliveBusinessIds(sources.map((s) => s.businessId));
  for (const source of sources) {
    if (filter && !filter(source)) continue;
    if (source.businessId && !alive.has(Number(source.businessId))) { total.deferred += 1; continue; }
    // 백오프 — 조용한 소스는 1분마다 부르지 않는다(구글 쿼터). 수동 호출은 force 로 건너뛴다.
    if (!force && !isDue(source)) { total.deferred += 1; continue; }
    if (force) markActive(source);
    total.sources += 1;
    try {
      const r = await pollSource(source, { io });
      if (r.busy) { total.busy += 1; continue; }
      total.applied += r.applied; total.skipped += r.skipped;
      total.unlinked += r.unlinked; total.errors += r.errors.length;
      // 변경이 있었으면 다음 회차를 빠르게 — 사람이 연달아 고치는 중일 가능성이 높다.
      if (r.applied > 0) markActive(source);
    } catch (e) {
      total.errors += 1;
      // AUTH 계열만 연결에 기록한다 — 일시적 네트워크 오류로 fail_count 가 하루 288 오르면 안 된다.
      if (/invalid_grant|unauthorized|insufficient|invalid_credentials/i.test(e.message || '')) {
        if (source.kind === 'personal') await personalCalendar.recordConnError(source.conn, e);
        else await gcal.recordPushError(source.token, e);
      }
      console.error(`[reverseSync] ${source.kind} 폴링 실패:`, e.message);
    }
  }
  // ★ **조건 없이 매 회차 남긴다** (설계 Q2 확정).
  //   변화 시에만 남기면 ①배포마다 PM2 재시작이 기준선을 리셋하고 ②로그 로테이션이 유일한 전이 라인을
  //   지울 수 있으며 ③무엇보다 **"로그 없음 = 프로세스 죽음" 이라는 판정 불변식이 사라진다**.
  //   288줄/일은 무시할 수 있는 양이고, 그 대가로 "조용한 정상" 과 "조용한 죽음" 이 구분된다.
  //   제외를 사유별로 세어 붙인다 — 소스가 2개 이상일 때 한 소스의 죽음이 다시 침묵에 가리지 않도록.
  const byReason = {};
  for (const e of total.excluded) byReason[e.reason] = (byReason[e.reason] || 0) + 1;
  const exText = total.excluded.length
    ? ` · 제외 ${total.excluded.length}(${Object.entries(byReason).map(([k, v]) => `${k}:${v}`).join(', ')})`
    : ' · 제외 0';
  const extra = `${total.deferred ? ` · 대기 ${total.deferred}` : ''}${total.busy ? ` · 중복skip ${total.busy}` : ''}`;
  console.log(`[reverseSync] 소스 ${total.sources} · 반영 ${total.applied} · 무시 ${total.skipped} · 비링크 ${total.unlinked} · 오류 ${total.errors}${exText}${extra}`);
  return total;
}

module.exports = {
  runAll, pollSource, linkedGcalIds,
  // 폴링 상태 — 라우트가 "마지막 확인 N분 전" 을 내려주고, 재연결·화면복귀가 다음 회차를 앞당긴다.
  getPollState, markActive, sourceKey, isDue,
  POLL_FAST_MS: FAST_MS, POLL_SLOW_MS: SLOW_MS,
  // ★ health-check 가 이 둘을 **그대로** 재사용한다(설계 C5). 근사 구현을 따로 두지 말 것.
  classifySources, EXCLUSION_REASONS,
  // 테스트·검증용 — 순수 함수라 실호출 없이 단위 검증할 수 있다.
  //   collectChanges 는 구글 클라이언트를 주입받으므로 스텁으로 수집 계약을 반증할 수 있다.
  collectChanges, toPatch, diffAgainstEvent, toPlanqTimes, toPlanqRrule,
};
