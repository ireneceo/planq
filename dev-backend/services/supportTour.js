// PlanQ 안내방 «기능 안내» — 새로 온 워크스페이스에 Cue 가 먼저 말을 건다 (2026-12-11)
// 설계 정본: docs/GUIDE_ROOM_FEATURE_TOUR_DESIGN.md (Fable DESIGN-FIX 반영). 자랑 목록: config/featureHighlights.js.
//
// Irene: «무슨 사업인지 말하면 어떤 기능이 탁월한지 알려줄게 · 자랑하는 기능 알려줄까? … 귀찮지 않은 정도만 … 살펴본 메뉴가 있으면
//         이거 봤지, 거기에서 이렇게까지 돼 … 적극적으로»
//
// ★ 사람 단위다(2026-12-15 안내방을 사람마다 1:1 로 — docs/GUIDE_ROOM_PER_USER_DESIGN.md · Fable PER-USER) — 방 = 그 사람과 PlanQ 팀만 보는 방.
//   메뉴 팁은 «사람마다 메뉴당 한 번» · Cue 가 먼저 거는 말은 **사람당 하루 1줄**(첫 말 걸기도 그날의 1줄).
//   «새로 온 사람» = 그 사람이 이 워크스페이스에 들어온 날부터 30일(워크스페이스 생성일이 아니다).
//   팁에 그 사람 이름을 붙인다(본인만 보는 방). 메뉴 열람 자체는 저장하지 않는다 — 기록은 받은 팁 키 목록뿐(support_rooms.tour_tips_sent).
//   (옛 «방 단위·이름 없음»(Fable 차단 1·2)은 팀이 같이 보는 방이라서였다 — 1:1 이 되며 사라졌다.)
// ★ 판정은 전부 조건부 UPDATE 한 문(Fable 차단 4) — 여러 탭이 동시에 불러도 한 줄만 나간다. 메시지 쓰기가 실패하면 되돌린다.
// ★ 조용시간은 따로 두지 않는다 — 팁은 본인이 그 메뉴를 연 순간에만 나가고, 첫 말 걸기는 본인이 PlanQ 를 쓰는 중에만 나간다.
const { Op, QueryTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const { HIGHLIGHTS, MENU_TIPS, BY_KEY, catalogText } = require('../config/featureHighlights');

const FRESH_DAYS = 30;                       // 워크스페이스·사람이 새로 온 지 30일 안에만 먼저 말을 건다
const DAY_GATE_MS = 20 * 60 * 60 * 1000;     // 사람(방)당 하루 1줄(20시간 — 매일 같은 시각 근처에 써도 다음 날 나가게)
// 2026-12-17 (Irene «권고대로» · Fable 설계 docs/NOTICE_FATIGUE_DESIGN.md §2.5-8) — 메뉴 팁은 주 2줄까지 · 3줄 연속 안 읽으면 스스로 멈춘다.
//   안 읽어서 멈춘 것은 그 방을 읽으면 다시 열린다(끄기가 아니라 «듣고 있지 않으니 기다린다»). 첫 말 걸기는 이 셈에 넣지 않는다.
const WEEK_TIPS_MAX = 2;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const UNREAD_STOP = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

function M() { return require('../models'); }
const isMenu = (k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(MENU_TIPS, k);   // «constructor»·«__proto__» 같은 키가 통과하지 않게(Fable 2회차)

const INTRO_TEXT = {
  ko: '어떤 일을 하시는지 한 줄로 알려 주시면, 그 일에 특히 잘 맞는 PlanQ 기능을 골라 드릴게요.\n\n아니면 PlanQ 가 자랑하는 기능을 하나씩 보여 드릴까요? «네» 라고만 답해 주세요.',
  en: "Tell me in one line what kind of work you do, and I'll pick the PlanQ features that fit it best.\n\nOr shall I show you the features PlanQ is proudest of? Just reply «yes».",
};
const TIP_HEAD = {
  ko: (label, name) => `${name ? `${name} 님, ` : ''}방금 «${label}» 메뉴를 살펴보셨죠? 거기선 이렇게까지 돼요.`,
  en: (label, name) => `${name ? `${name}, you've` : "You've"} just been looking at ${label}. Here's how far it goes:`,
};
const TIP_MORE = { ko: '자세한 사용법', en: 'How-to' };
const TIP_TAIL_FIRST = {
  ko: '이런 안내는 일주일에 두 번까지만 드려요. 그만 받으시려면 이 방 위의 [기능 안내 끄기] 를 눌러 주세요.',
  en: 'You will get at most two tips like this a week. To stop them, press [Turn off feature tips] at the top of this room.',
};
const FALLBACK_HEAD = {
  ko: 'PlanQ 가 자랑하는 기능 몇 가지부터 보여 드릴게요.',
  en: 'Here are a few features PlanQ is proud of:',
};
const FALLBACK_TAIL = { ko: '더 볼까요? 하시는 일을 알려 주시면 그 일에 맞는 것부터 골라 드릴게요.', en: 'Want more? Tell me what you do and I will pick the ones that fit you first.' };

function lang2(l) { return String(l || '').startsWith('en') ? 'en' : 'ko'; }
function guideUrl(slug, lang) {
  const { appUrl } = require('../utils/appUrl');
  return `${appUrl()}${lang === 'en' ? '/en' : ''}/guide/a/${slug}`;
}

/** 메뉴 팁 본문 — 본인만 보는 방이라 이름을 붙인다(name 없으면 이름 없이). */
function tipText(menu, lang, first, name = null) {
  const L = lang2(lang);
  const def = MENU_TIPS[menu];
  const lines = def.keys.map((k) => BY_KEY.get(k)).filter(Boolean);
  const parts = [TIP_HEAD[L](def.label[L], name), lines.map((h) => `• ${h[L]}`).join('\n'), `${TIP_MORE[L]}: ${guideUrl(lines[0].wiki, L)}`];
  if (first) parts.push(TIP_TAIL_FIRST[L]);
  return parts.join('\n\n');
}

// «네·응·좋아요·yes» 같은 단순 승낙 — LLM 을 부르지 않고 확인된 목록에서 바로 다음 묶음을 보여 준다
//   (2026-12-11 실측: Cue 에 맡기니 목록에 없는 설명을 지어냈다 — «Q sales: 고객 문의와 영업 관리…»). 업종 답만 Cue 가 고른다.
// 승낙 말(네·응·yes…) + 요청 말(알려주세요·보여줘·please…) 조합 — 앞에서부터 아는 말을 하나씩 벗겨 남는 것이 없으면 승낙.
//   «네 알려주세요»·«응 알려줘»·«yes please»·«네, 보여주세요» 가 LLM 길로 새서 조건 빠진 답이 나갔다(Fable 2회차 차단 1).
//   «네 근데 메일은 어떻게…»·«인테리어 회사예요» 는 남는 말이 있어 승낙이 아니다.
const YES_WORDS = /^(네+|넵|넹|예|응+|웅|ㅇㅇ|좋아요?|좋습니다|좋네요|그래요?|물론이?죠|yes|yeah|yep|yup|sure|ok(ay)?)(\s|$)/i;
const ASK_WORDS = /^(please|plz|좀|한번|한 번|더|계속|부탁(해요|드려요|합니다)?|(알려|보여|소개해)\s*(주세요|줘요|줘|주실래요|주시겠어요|주십시오)|알려줘|보여줘|궁금해요?|볼래요?|보고 싶어요|go ahead|show me|tell me|more|let'?s see|thanks?|thank you)(\s|$)/i;
function isYes(text) {
  let t = String(text || '').trim().toLowerCase().replace(/[.!~?ㅎㅋ^…,·]+/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 30) return false;
  let sawWord = false;
  for (let i = 0; i < 8 && t; i += 1) {
    const m = t.match(YES_WORDS) || t.match(ASK_WORDS);
    if (!m) return false;
    sawWord = true;
    t = t.slice(m[0].length).trim();
  }
  return sawWord && !t;
}
const BATCH = 5;
const BATCH_HEAD = { ko: 'PlanQ 가 자랑하는 기능이에요.', en: 'Here is what PlanQ is proud of:' };
const BATCH_MORE = { ko: '더 볼까요? «네» 라고 답해 주세요. 하시는 일을 알려 주시면 그 일에 맞는 것부터 골라 드려요.', en: 'Want more? Reply «yes». Or tell me what you do and I will pick the ones that fit you first.' };
const BATCH_DONE = {
  ko: '자랑할 기능은 여기까지예요. 전체 정리는 이 글에 있어요',
  en: "That's the whole list. Everything in one place",
};

/** 이 방에 이미 소개한 자랑 키 — 첫 말 걸기(since) 이후의 메뉴 팁(그 메뉴의 키들) + 앞선 목록 답(meta.tour_keys). 한 방 = 한 번의 안내 흐름. */
async function introducedKeys(convId, since) {
  const from = since ? new Date(since) : new Date(Date.now() - FRESH_DAYS * 2 * DAY_MS);
  const rows = await M().Message.findAll({
    where: { conversation_id: convId, is_ai: true, is_deleted: false, created_at: { [Op.gte]: from } },
    attributes: ['meta'], order: [['id', 'DESC']], limit: 200,
  });
  const seen = new Set();
  for (const r of rows) {
    const m = r.meta || {};
    if (isMenu(m.tour_tip)) MENU_TIPS[m.tour_tip].keys.forEach((k) => seen.add(k));
    if (Array.isArray(m.tour_keys)) m.tour_keys.forEach((k) => seen.add(k));
  }
  return seen;
}

/** «네» 에 대한 답 — 아직 소개하지 않은 자랑 5개(목록 순서). 다 소개했으면 정리 글 안내. @returns {{content, keys}} */
async function nextBatch(convId, lang, since) {
  const L = lang2(lang);
  const seen = await introducedKeys(convId, since);
  const pick = HIGHLIGHTS.filter((h) => !seen.has(h.key)).slice(0, BATCH);
  if (!pick.length) return { content: `${BATCH_DONE[L]}: ${guideUrl('planq-highlights', L)}`, keys: [] };
  const left = HIGHLIGHTS.filter((h) => !seen.has(h.key)).length - pick.length;
  const parts = [BATCH_HEAD[L], pick.map((h) => `• ${h[L]}`).join('\n')];
  parts.push(left > 0 ? BATCH_MORE[L] : `${BATCH_DONE[L]}: ${guideUrl('planq-highlights', L)}`);
  return { content: parts.join('\n\n'), keys: pick.map((h) => h.key) };
}

/** 업종 답에 Cue 가 답하지 못했을 때의 고정 답(차단 6: cue_failed 로 넘기지 않는다). */
function fallbackText(lang) {
  const L = lang2(lang);
  return [FALLBACK_HEAD[L], HIGHLIGHTS.slice(0, 5).map((h) => `• ${h[L]}`).join('\n'), FALLBACK_TAIL[L]].join('\n\n');
}

function isFresh(date, now = Date.now()) {
  if (!date) return false;
  return now - new Date(date).getTime() <= FRESH_DAYS * DAY_MS;
}

/** 지금 Cue 가 먼저 말을 걸면 안 되는 방 상태 — 끔·PlanQ 팀 대화 중·사람 답 기다리는 중(비차단 7). */
function roomQuiet(room) {
  if (room.nudges_off_at) return 'off';
  if (room.cue_muted_until && new Date(room.cue_muted_until) > new Date()) return 'muted';
  if (room.human_requested_at) return 'human';
  return null;
}

// ★ underscored 모델의 생성일은 인스턴스 속성 `created_at` 으로 읽히지 않는다(undefined — 2026-12-11 실측: 그래서 «새 워크스페이스» 가
//   늘 거짓이었다). raw 로 읽는다.
async function cueUserOf(bizId) {
  return M().Business.findOne({ where: { id: bizId, deleted_at: null }, attributes: ['id', 'cue_user_id', 'created_at'], raw: true });
}
/** 이 사람이 이 워크스페이스에 들어온 날(합류일 · 없으면 멤버 행 생성일 — 비차단 9). raw 로 읽는다(위 ★). */
async function joinedAtOf(bizId, userId) {
  const bm = await M().BusinessMember.findOne({ where: { business_id: bizId, user_id: userId, removed_at: null }, attributes: ['joined_at', 'created_at'], raw: true });
  return bm ? (bm.joined_at || bm.created_at) : null;
}

async function postCue(conv, cueUserId, content, meta, io) {
  const { Message } = M();
  const msg = await Message.create({
    conversation_id: conv.id, sender_id: cueUserId, content, kind: 'text', is_ai: true, is_internal: false,
    meta: { support_room: true, ai_mode_used: 'qhelper', ...meta },
  });
  await conv.update({ last_message_at: new Date() });
  // Cue 글은 앱 안 배지만 — notify 를 부르지 않는다(안내방 Irene 결정 3).
  if (io) {
    const sr = require('./supportRoom');
    await sr._broadcastMessage(io, conv, msg.id);
  }
  return msg;
}

/**
 * 첫 말 걸기 — 사람(방)마다 한 번(조건부 UPDATE). 새 방이면 welcome 바로 뒤, 옛 방이면 그 사람이 들어온 지 30일 안일 때 다음 열 때.
 * @returns {Promise<boolean>} 이번에 썼는가
 */
async function tryIntro({ room, conv, io, lang }) {
  const { SupportRoom } = M();
  if (!room || !conv || room.tour_intro_at) return false;
  if (roomQuiet(room)) return false;
  const biz = await cueUserOf(room.business_id);
  if (!biz || !biz.cue_user_id || !room.user_id) return false;
  if (!isFresh(await joinedAtOf(room.business_id, room.user_id))) return false;
  const now = new Date();
  const prevTip = room.last_tip_at || null;
  const [affected] = await SupportRoom.update(
    { tour_intro_at: now, last_tip_at: now },
    { where: { id: room.id, tour_intro_at: null, nudges_off_at: null } },
  );
  if (affected !== 1) return false;
  try {
    await postCue(conv, biz.cue_user_id, INTRO_TEXT[lang2(lang)], { support_notice: 'tour_intro' }, io);
  } catch (e) {
    await SupportRoom.update({ tour_intro_at: null, last_tip_at: prevTip }, { where: { id: room.id } }).catch(() => {});
    throw e;
  }
  room.tour_intro_at = now; room.last_tip_at = now;
  return true;
}

/**
 * 화면이 «이 메뉴를 열었다» 고 알린다 — 조건이 다 맞으면 방에 팁 한 줄.
 * @returns {Promise<null | { status: 'sent'|'later'|'never', reason?: string }>} null = 이 워크스페이스 사람 멤버가 아님(403)
 *   later = 오늘은 아님(화면이 내일 다시 알린다) · never = 이 메뉴는 다시 알릴 필요 없음
 */
async function onSeen({ businessId, userId, menu, io }) {
  const sr = require('./supportRoom');
  const bizId = Number(businessId);
  const role = await sr._memberRole(bizId, userId);
  if (!role) return null;
  if (!isMenu(menu)) return { status: 'never', reason: 'unknown_menu' };

  // 새로 온 사람만(차단 5 · 비차단 9: joined_at 이 비면 행 생성일)
  if (!isFresh(await joinedAtOf(bizId, userId))) return { status: 'never', reason: 'not_fresh' };

  // 방이 없으면 만든다(Q talk 를 안 연 사람에게도 닿게 — 차단 5 · 이제 멤버도 자기 방이 있다).
  const lang = await sr._langOf(userId);
  const st = await sr.roomForMember(bizId, userId, io, { lang });
  if (!st) return { status: 'never', reason: 'no_room' };
  if (st.intro_sent_now) return { status: 'later', reason: 'intro_today' };

  const { SupportRoom, Conversation } = M();
  const room = await SupportRoom.findOne({ where: { business_id: bizId, user_id: userId } });
  if (!room) return { status: 'never', reason: 'no_room' };
  const quiet = roomQuiet(room);
  // 끈 상태도 later — never 로 주면 화면이 그 기기에 영구히 적어 둬서 [다시 받기] 뒤에도 그 메뉴 신호가 안 온다(Fable 2회차).
  if (quiet) return { status: 'later', reason: quiet };
  const sent = Array.isArray(room.tour_tips_sent) ? room.tour_tips_sent : [];
  if (sent.includes(menu)) return { status: 'never', reason: 'already' };
  const biz = await cueUserOf(bizId);
  if (!biz || !biz.cue_user_id) return { status: 'never', reason: 'no_cue' };
  const tipGate = await tipFatigue(room.conversation_id, userId, new Date());
  if (tipGate) return { status: 'later', reason: tipGate };

  // 원자적 하루 문 — 오늘 아직 한 줄도 안 나갔고 이 팁을 받은 적 없을 때만 1행이 바뀐다.
  //   ★ 시각은 전부 JS 값으로 넣는다 — DB NOW() 는 세션 시간대라 Sequelize 가 쓴 UTC 값과 섞이면 문이 열린 채가 된다
  //     (2026-12-11 실측: 동시 3요청 중 2줄이 나갔다).
  const now = new Date();
  const cutoff = new Date(now.getTime() - DAY_GATE_MS);
  const [, meta] = await sequelize.query(
    `UPDATE support_rooms
        SET last_tip_at = :now, tour_tips_sent = JSON_ARRAY_APPEND(COALESCE(tour_tips_sent, JSON_ARRAY()), '$', :menu), updated_at = :now
      WHERE id = :id AND nudges_off_at IS NULL
        AND (last_tip_at IS NULL OR last_tip_at < :cutoff)
        AND (tour_tips_sent IS NULL OR NOT JSON_CONTAINS(tour_tips_sent, JSON_QUOTE(:menu)))`,
    { replacements: { id: room.id, menu, cutoff, now } },
  );
  const affected = meta && typeof meta.affectedRows === 'number' ? meta.affectedRows : 0;
  if (affected !== 1) return { status: 'later', reason: 'day_gate' };

  const conv = await Conversation.findByPk(room.conversation_id);
  try {
    const who = await require('./displayName').getMemberDisplayNameByUser(bizId, userId).catch(() => ({ name: null }));
    const msg = await postCue(conv, biz.cue_user_id, tipText(menu, lang, sent.length === 0, who.name), { tour_tip: menu }, io);
    return { status: 'sent', message_id: msg.id };
  } catch (e) {
    // 되돌림 — 하루 문을 지난 것은 이 요청뿐이라 앞 값으로 덮어도 남의 쓰기를 지우지 않는다.
    await SupportRoom.update({ last_tip_at: room.last_tip_at, tour_tips_sent: sent.length ? sent : null }, { where: { id: room.id } }).catch(() => {});
    throw e;
  }
}

/**
 * 팁 피로 문 — 주 2줄 · 3줄 연속 안 읽음(§2.5-8). null = 보내도 됨, 문자열 = later 사유.
 *   «최근 팁» = 이 방의 Cue 메뉴 팁 메시지(meta.tour_tip). 읽음 = 그 사람의 읽음 커서(conversation_participants.last_read_at).
 *   하루 문(아래 원자적 UPDATE)이 동시 요청을 하나로 줄이므로 여기서는 읽기만 한다.
 */
async function tipFatigue(convId, userId, now) {
  const rows = await sequelize.query(
    `SELECT id, created_at FROM messages
      WHERE conversation_id = :c AND is_ai = 1 AND is_deleted = 0
        AND JSON_EXTRACT(meta, '$.tour_tip') IS NOT NULL
      ORDER BY id DESC LIMIT :n`,
    { replacements: { c: convId, n: Math.max(WEEK_TIPS_MAX, UNREAD_STOP) }, type: QueryTypes.SELECT },
  );
  const weekFrom = now.getTime() - WEEK_MS;
  if (rows.filter((r) => new Date(r.created_at).getTime() >= weekFrom).length >= WEEK_TIPS_MAX) return 'week_gate';
  if (rows.length >= UNREAD_STOP) {
    const oldest = rows[UNREAD_STOP - 1];
    const [p] = await sequelize.query(
      'SELECT last_read_at FROM conversation_participants WHERE conversation_id = :c AND user_id = :u LIMIT 1', // own-row: 그 사람 자신의 읽음 커서
      { replacements: { c: convId, u: userId }, type: QueryTypes.SELECT },
    );
    const readAt = p && p.last_read_at ? new Date(p.last_read_at).getTime() : 0;
    if (readAt < new Date(oldest.created_at).getTime()) return 'unread_stop';
  }
  return null;
}

/** [기능 안내 끄기]/[다시 받기] — 내 방만(다른 사람에게는 영향 없음). PlanQ 가 먼저 거는 말 전부(기능 안내 + 앞으로의 제안 메시지)를 멈춘다. */
async function setOff({ businessId, userId, off }) {
  const sr = require('./supportRoom');
  const bizId = Number(businessId);
  const role = await sr._memberRole(bizId, userId);
  if (!role) return null;
  // 알림 설정의 «기능 안내·팁» 줄과 한 값(2026-12-31) — 방이 아직 없어도 꺼 둘 수 있고, 방이 생길 때 그 값을 따른다(supportRoom.ensureRoom).
  const prefs = require('./notificationPrefs');
  const room = await M().SupportRoom.findOne({ where: { business_id: bizId, user_id: userId } });
  const was = room ? !!room.nudges_off_at : !(await prefs.isAllowed(userId, bizId, 'planq_guide', 'inbox'));
  await prefs.writePref({ userId, businessId: bizId, eventKind: 'planq_guide', channel: 'inbox', enabled: !off });
  if (was !== !!off) {
    await require('./auditService').writeAudit({
      userId, businessId: bizId, action: off ? 'support.tour_off' : 'support.tour_on',
      targetType: 'support_room', targetId: room ? room.id : null, oldValue: { off: was }, newValue: { off: !!off },
    }).catch((e) => console.warn('[supportTour audit]', e.message));
  }
  return { tour_off: !!off };
}

/**
 * Cue 답 직전 — 바로 앞 Cue 글이 기능 안내(첫 말 걸기·팁·기능 안내 답)면 «투어 턴» 이다(Fable 차단 6).
 * @returns {Promise<null | { prevText: string }>}
 */
async function tourTurnOf(convId, beforeId, senderId) {
  // 바로 앞의 «남이 쓴 글» 을 본다(AI 만 골라 보면 PlanQ 팀 사람 답 뒤의 «네» 에도 자랑 목록이 나간다 — Fable 2회차).
  //   내 연속 글(«네» 두 번 등)은 건너뛴다.
  const prev = await M().Message.findOne({
    where: { conversation_id: convId, id: { [Op.lt]: beforeId }, is_deleted: false, ...(senderId ? { sender_id: { [Op.ne]: senderId } } : {}) },
    attributes: ['id', 'content', 'meta', 'created_at', 'is_ai'], order: [['id', 'DESC']],
  });
  if (!prev || !prev.is_ai) return null;
  const m = prev.meta || {};
  if (!(m.support_notice === 'tour_intro' || m.tour_tip || m.tour_reply)) return null;
  if (Date.now() - new Date(prev.created_at).getTime() > 7 * DAY_MS) return null;
  return { prevText: String(prev.content || '').slice(0, 1500) };
}

/** 투어 턴에 qhelper 에 더하는 문맥 — 지시 + 자랑 목록(확인된 사실). */
function tourContext(prevText, lang) {
  const L = lang2(lang);
  return [
    `- 답은 반드시 ${LANG_NAME[L]} 로 쓴다.`,
    '# 기능 안내 대화 (이번 글은 아래 안내에 대한 답일 수 있다)',
    `바로 앞 안내방 글: «${prevText}»`,
    '- 사용법 질문이면 평소처럼 답한다. 아래 목록은 확인된 사실이라 도움말 문서가 없어도 근거로 쓴다(그때 분류 태그 ok=1).',
    '- 목록에 없는 기능·화면 위치는 지어내지 않는다. 괄호 안 조건(플랫폼·유료 플랜)은 빼지 않는다.',
    '# PlanQ 자랑 기능 목록',
    catalogText(lang),
  ].join('\n');
}

// 업종 답(«인테리어 디자인 회사예요») — LLM 은 «목록 키 + 왜 좋은지 한 마디» 만 고르고 문장은 서버가 목록에서 그대로 붙인다.
//   (2026-12-11 실측: qhelper 에 목록을 주고 «문장 그대로» 를 지시해도 메뉴 소개 투로 지어냈다 — 0/4.) 업종 말이 아니면 null → 평소 Cue 답.
const PICK_SYSTEM = [
  '너는 PlanQ(업무 협업 SaaS) 안내 도우미다. 사용자가 보낸 글이 «자기가 하는 일·업종·팀 소개» 인지 먼저 판단한다.',
  '그렇다면 아래 기능 목록에서 그 일에 특히 잘 맞는 것 3~4개를 고르고, 각각 그 일에서 왜 좋은지 한 마디(사용자 언어, 25자 안팎, 목록에 없는 기능을 약속하지 않는다)를 쓴다.',
  '업종·일 소개가 아니면(사용법 질문·잡담 등) work=false.',
  'JSON 만 출력: {"work": true|false, "label": "<그 일 — 짧게, 사용자 언어>", "picks": [{"key": "<목록 key>", "why": "<한 마디>"}]}',
].join('\n');
const LANG_NAME = { ko: '한국어', en: 'English' };
const PICK_HEAD = { ko: (l) => `${l}에 특히 좋은 기능이에요.`, en: (l) => `Features that work especially well for ${l}:` };
async function pickForWork(text, lang, businessId = null) {
  const L = lang2(lang);
  const list = HIGHLIGHTS.map((h) => `${h.key}: ${h[L]}`).join('\n');
  const { callLLM } = require('./llm');
  const r = await callLLM({
    ctx: { businessId },
    purpose: 'kb_help', json: true, temperature: 0.2, fallback: '',
    messages: [{ role: 'system', content: `${PICK_SYSTEM}\n★ label·why 는 반드시 ${LANG_NAME[L]} 로 쓴다(사용자 글의 언어와 달라도 — 화면 언어가 ${LANG_NAME[L]}).\n\n# 기능 목록 (key: 문장)\n${list}` }, { role: 'user', content: String(text || '').slice(0, 500) }],
  });
  let j = null;
  try { j = JSON.parse(r.content || ''); } catch { return null; }
  if (!j || j.work !== true || !Array.isArray(j.picks)) return null;
  const picks = [];
  for (const p of j.picks) {
    const h = BY_KEY.get(String(p && p.key));
    if (!h || picks.some((x) => x.h.key === h.key)) continue;
    picks.push({ h, why: String((p && p.why) || '').replace(/\s+/g, ' ').replace(/https?:\S+/gi, '').trim().slice(0, 60) });
    if (picks.length === 4) break;
  }
  if (picks.length < 2) return null;
  const label = String(j.label || '').replace(/\s+/g, ' ').trim().slice(0, 30) || (L === 'en' ? 'your work' : '하시는 일');
  const body = picks.map(({ h, why }) => `• ${h[L]}${why ? `\n   → ${why}` : ''}`).join('\n');
  return { content: [PICK_HEAD[L](label), body, BATCH_MORE[L]].join('\n\n'), keys: picks.map((x) => x.h.key) };
}

module.exports = {
  _tipFatigue: tipFatigue,
  tryIntro, onSeen, setOff, tourTurnOf, tourContext, fallbackText, tipText, roomQuiet, isFresh, isYes, nextBatch, pickForWork,
  INTRO_TEXT, FRESH_DAYS, DAY_GATE_MS,
};
