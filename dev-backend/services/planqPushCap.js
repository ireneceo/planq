// PlanQ 가 «먼저» 거는 푸시의 공통 상한 — 계수기 한 곳 (2026-12-31 · docs/NOTICE_FATIGUE_DESIGN.md §2.4 · D56)
//
//   대상 = 사람이 묻지 않았는데 PlanQ 가 보낸 것: 종류 planq_guide·planq_news·planq_promo, 그리고 호출부가 planqInitiated 를 준 것
//     (안내방 PlanQ 팀 글 중 그 사람이 묻지 않은 것 — services/supportRoom). 거래·보안·내 문의 답·업무 알림은 대상이 아니다.
//   규칙 — 사람당 24시간에 1번 · 7일에 2번(워크스페이스 합계) · 현지 21~08시와 근무 시간 밖엔 잡아 두었다가(held_at) 풀릴 때 묶어서.
//     상한에 걸리면 **푸시만** 안 간다(종 기록은 남는다). 바로 나가는 메일은 늘 없다.
//     5분 안 읽음 메일 — 안내·소식·광고 종류는 없음(동의 칸이 생기기 전까지 0), 사람이 직접 쓴 안내방 글(planq_support)은 **간다**(D76 «안내방 글의 5분 메일은 허용»).
//   왜 달력 하루가 아니라 24시간인가 — 밤에 잡힌 것이 아침에 나가므로 달력으로 세면 하루에 두 번이 된다. 풀 때 touch() 로 시각을 다시 찍는다.
//   표 planq_push_caps(사람당 한 행 · last_at·prev_at 두 시각이면 «하루 1·주 2» 가 된다) — 조건부 UPDATE 하나가 문이라 동시 요청도 하나만 통과.
const { sequelize } = require('../config/database');

const SELF_KINDS = new Set(['planq_guide', 'planq_news', 'planq_promo']);
// 밤에 풀지 않는 종류(푸는 크론) — 사람 답(planq_support)도 여기 있다: 행만 보고는 «먼저 건 말» 과 가를 수 없고, 아침에 받아도 되는 글이다.
const NIGHT_KINDS = [...SELF_KINDS, 'planq_support'];
const DAY_MS = 24 * 60 * 60 * 1000;
const NIGHT_FROM = 21;
const NIGHT_TO = 8;

const isInitiated = ({ eventKind, planqInitiated }) => !!planqInitiated || SELF_KINDS.has(eventKind);

/** 받는 사람 현지 21~08시인가. 시간대 = 사람 → 워크스페이스 → 서울. 판정 실패는 «밤» — 먼저 거는 말은 늦어도 된다. */
async function quietNow(userId, businessId, at = new Date()) {
  try {
    const { User, Business } = require('../models');
    const wh = require('./notifyWorkHours');
    const u = await User.findByPk(userId, { attributes: ['timezone'] });
    let tz = u && wh.isValidTimezone(u.timezone) ? u.timezone : null;
    if (!tz && businessId) {
      const b = await Business.findByPk(businessId, { attributes: ['timezone'] });
      if (b && wh.isValidTimezone(b.timezone)) tz = b.timezone;
    }
    const { min } = wh.wallClock(at, tz || 'Asia/Seoul');
    return min >= NIGHT_FROM * 60 || min < NIGHT_TO * 60;
  } catch (e) {
    console.warn('[planqPushCap quiet]', userId, e.message);
    return true;
  }
}

/** 한 자리 잡기 — true 면 보내도 된다. 오류는 보내지 않는 쪽(상한은 귀찮게 하지 않으려고 있다). */
async function claim(userId, now = new Date()) {
  try {
    await sequelize.query('INSERT IGNORE INTO planq_push_caps (user_id) VALUES (:u)', { replacements: { u: userId } });
    const [, meta] = await sequelize.query(
      `UPDATE planq_push_caps SET prev_at = last_at, last_at = :now
        WHERE user_id = :u AND (last_at IS NULL OR last_at <= :day) AND (prev_at IS NULL OR prev_at <= :week)`,
      { replacements: { u: userId, now, day: new Date(now.getTime() - DAY_MS), week: new Date(now.getTime() - 7 * DAY_MS) } });
    return Number(meta && meta.affectedRows) === 1;
  } catch (e) {
    console.warn('[planqPushCap claim]', userId, e.message);
    return false;
  }
}

/** 잡아 두었던 것이 지금 나갔다 — 마지막 시각을 지금으로(횟수는 그대로). */
async function touch(userId, now = new Date()) {
  await sequelize.query('UPDATE planq_push_caps SET last_at = :now WHERE user_id = :u AND last_at IS NOT NULL', { replacements: { u: userId, now } })
    .catch((e) => console.warn('[planqPushCap touch]', userId, e.message));
}

/**
 * notify() 가 근무 시간 관문 바로 뒤에 부른다 — 먼저 거는 말이 아니면 받은 wh 를 그대로 돌려준다.
 *   skip(이번 호출에서 끌 채널 묶음)에 email 을 늘 넣고, 상한에 걸리면 push 도 넣는다.
 */
async function apply({ userId, businessId, eventKind, planqInitiated, title, skip, wh, isAllowed }) {
  if (!isInitiated({ eventKind, planqInitiated })) return { wh, initiated: false, capped: false, noMail: false };
  const noMail = SELF_KINDS.has(eventKind);   // 5분 재알림까지 막는가 — 사람이 쓴 글은 막지 않는다(D76)
  skip.add('email');
  const pushWanted = !skip.has('push') && await isAllowed(userId, businessId, eventKind, 'push');
  if (pushWanted && !(await claim(userId))) {
    skip.add('push');
    try {
      const { PushLog } = require('../models');
      await PushLog.create({ user_id: userId, status: 'skipped', error_message: 'planq_cap', category: eventKind, payload_title: title || null });
    } catch { /* 기록 실패해도 안 보내는 것은 그대로 */ }
    // 잡아 두지 않는다 — 잡힌 행은 풀 때 요약 푸시 숫자에 든다(상한을 넘겨 나가는 길이 된다). 쉬는 시간이면 카드만 조용히.
    return { wh: { held: false, pass: wh.pass || null, quiet: wh.held }, initiated: true, capped: true, noMail };
  }
  if (!wh.held && await module.exports.quietNow(userId, businessId)) return { wh: { held: true, pass: null, reason: 'planq_night' }, initiated: true, capped: false, noMail };
  return { wh, initiated: true, capped: false, noMail };
}

module.exports = { SELF_KINDS, NIGHT_KINDS, isInitiated, quietNow, claim, touch, apply };
