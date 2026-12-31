// PlanQ 안내방 — 사람 × 워크스페이스마다 하나, Cue(PlanQ 사용법) + PlanQ 팀(플랫폼 관리자)이 함께 안내한다.
// 설계 정본: docs/PLANQ_GUIDE_ROOM_DESIGN.md (Fable DESIGN-FIX 2026-10-30) · 기획 docs/PLANQ_GUIDE_ROOM_PLAN.md.
// ★ 2026-12-15 사람마다 1:1 로 바꿨다(Irene «유저마다가 맞는 기능 같은데» · Fable PER-USER · docs/GUIDE_ROOM_PER_USER_DESIGN.md) —
//   방 = (business_id, user_id). 참여자는 그 사람 한 명뿐 · 대표·관리자도 남의 안내방을 보지 않는다(본인 + PlanQ 팀만).
//   방을 찾는 열쇠는 늘 (워크스페이스, 사람) 또는 conversation_id — `business_id` 하나로 방을 찾지 않는다(남의 방 상태로 판정된다).
//
// ★ 대화는 conversations(channel_type 'platform'), 운영 상태는 support_rooms. 이 두 표를 쓰는 곳은 이 파일 하나다.
// ★ 참여자는 방 주인 한 사람 — 워크스페이스 사람 멤버(대표·관리자·멤버)가 Q talk 을 열 때 자기 방이 저절로 생긴다. 고객·게스트는 없다.
//   플랫폼 관리자는 참여자 행을 만들지 않는다(읽음 분모·참여자 목록 밖) — 관리자 화면은 /api/admin/support/* 만 쓴다.
// ★ Cue 는 Q helper 두뇌(services/qhelperAnswer)로만 답한다 — 워크스페이스 업무·대화·문서를 읽지 않고 «사용 모양» 만 받는다.
//   비용은 플랫폼 몫(워크스페이스 Cue 사용량에서 빼지 않는다 — Irene 결정 2). 상한: 사람당 분 10 · 사람(방)당 하루 60 · 워크스페이스 합계 하루 300.
// ★ 알림: PlanQ 팀(사람) 답은 푸시, Cue 답은 앱 안 배지만(Irene 결정 3). 관리자에게는 «사람 연결 요청» 과 Cue 실패만 알린다.
const { Op, UniqueConstraintError } = require('sequelize');
const { sequelize } = require('../config/database');
const { PLATFORM_CHANNEL, isPlatformConversation } = require('../middleware/access_scope');

const HUMAN_ROLES = ['owner', 'admin', 'member'];
const CUE_MUTE_MS = 4 * 60 * 60 * 1000;   // PlanQ 팀이 말한 뒤 Cue 가 끼어들지 않는 시간(설계 §2)
const CUE_PER_USER_PER_MIN = 10;
const CUE_PER_ROOM_PER_DAY = 60;       // 방 = 사람 한 명(2026-12-15 · Fable 제안값 — 운영 사용량으로 조정)
const CUE_PER_BUSINESS_PER_DAY = 300;  // 워크스페이스 안내방 전체 합계(50명 팀 최악 3,000 을 막는다)
const HISTORY_TURNS = 3;

function M() { return require('../models'); }

/** 화면이 i18n 으로 그리는 안내 줄 — content 는 옛 화면·알림 미리보기용 한국어. */
//   저장되는 글이라 받는 사람 언어(users.language)로 한 번 고른다 — 화면은 meta.support_notice 로 i18n 을 다시 그릴 수 있다.
const NOTICE_TEXT = {
  ko: {
    welcome: 'PlanQ 안내방이에요. PlanQ 쓰다가 궁금한 것을 여기에 물어보세요. Cue 가 바로 답하고, PlanQ 팀도 함께 봅니다. 이 방은 나와 PlanQ 팀만 봐요 — 같은 워크스페이스의 대표·동료에게는 보이지 않아요.',
    human_requested: 'PlanQ 팀에 알렸어요. 확인하는 대로 여기서 답드릴게요.',
    cue_failed: '지금은 Cue 가 답을 찾지 못했어요. PlanQ 팀에 넘겼어요.',
    visibility_rules: '보기 권한 안내: ① «나만 보기»·«특정 멤버» 자료는 고른 사람만 봅니다(대표·관리자 포함 안 됨). ② 프로젝트·고객 대화와 프로젝트 자료는 대표·관리자가 볼 수 있습니다. ③ 팀 대화(프로젝트·고객 없는 대화)는 참여자만 봅니다.',
  },
  en: {
    welcome: 'This is your PlanQ help room. Ask anything about using PlanQ here — Cue answers right away and the PlanQ team reads along. Only you and the PlanQ team can see this room — not your workspace owner or teammates.',
    human_requested: "We've let the PlanQ team know. They'll reply here as soon as they can.",
    cue_failed: "Cue couldn't find an answer this time. We've passed it to the PlanQ team.",
    visibility_rules: 'Who can see what: ① Private and selected-member items — only the people chosen (not owners/admins). ② Project and customer chats and project items — owners and admins can see them. ③ Team chats (no project or customer) — participants only.',
  },
};
async function langOf(userId) {
  if (!userId) return 'ko';
  const u = await M().User.findByPk(userId, { attributes: ['language'] }).catch(() => null);
  return u && String(u.language || '').startsWith('en') ? 'en' : 'ko';
}

// ─── 방 ─────────────────────────────────────────────

/** 주인 아닌 참여자 행(열어 봄 포함)을 치운다 — 옛 코드(배포 reload 전 창의 joinManagers)·실수로 들어온 행의 자가 치유.
 *  읽기·목록은 access_scope 가 이미 주인만 보지만, 방송(emitConvWide)·알림은 참여자 행을 따라가므로 행 자체를 지운다.
 *  지웠으면 감사 support.room_prune. (2026-12-15 Fable 완료 검증 차단 1) */
async function pruneStrangers(room) {
  if (!room || !room.user_id || !room.conversation_id) return 0;
  const cp = require('./convParticipants');
  const strangers = (await cp.participantRows(room.conversation_id, ['id', 'user_id', 'role', 'is_viewer'], { includeViewers: true }))
    .filter((x) => Number(x.user_id) !== Number(room.user_id));
  if (!strangers.length) return 0;
  const n = await cp.removeRows({ id: { [Op.in]: strangers.map((x) => x.id) } });
  await require('./auditService').writeAudit({
    businessId: room.business_id, action: 'support.room_prune', targetType: 'support_room', targetId: room.id,
    oldValue: { conversation_id: room.conversation_id, removed_participants: strangers }, newValue: { user_id: room.user_id },
  }).catch((e) => console.warn('[supportRoom prune audit]', e.message));
  console.warn(`[supportRoom] 안내방 ${room.id} 주인 아닌 참여자 ${n}행 치움`);
  return n;
}

/** 이 사람의 안내방을 돌려준다(없으면 만든다). 지운 워크스페이스·사람 멤버가 아니면 null.
 *  만들 때 그 사람만 참여자로 넣고 환영 글 + «기능 안내» 첫 말 걸기(그 사람이 새로 왔으면). */
async function ensureRoom(businessId, userId) {
  const { SupportRoom, Conversation, Business } = M();
  const bizId = Number(businessId);
  const uid = Number(userId);
  if (!bizId || !uid) return null;
  const found = await SupportRoom.findOne({ where: { business_id: bizId, user_id: uid } });
  if (found) {
    const conv = await Conversation.findByPk(found.conversation_id);
    if (conv) { await pruneStrangers(found); return { room: found, conv, created: false }; }
  }
  const biz = await Business.findOne({ where: { id: bizId, deleted_at: null }, attributes: ['id', 'cue_user_id'] });
  if (!biz) return null;
  if (!(await memberRole(bizId, uid))) return null;

  // 방이 생기기 전에 알림 설정에서 «기능 안내·팁» 을 꺼 둔 사람 — 첫 말 걸기부터 하지 않는다
  const guideOff = !(await require('./notificationPrefs').isAllowed(uid, bizId, 'planq_guide', 'inbox'));
  let room; let conv;
  try {
    await sequelize.transaction(async (transaction) => {
      conv = await Conversation.create({
        business_id: bizId, channel_type: PLATFORM_CHANNEL, title: 'PlanQ',
        // 워크스페이스 Cue 자동답변(고객 채널 전용)·대화 업무 추출이 이 방을 건드리지 않게 꺼 둔다. Cue 는 아래 afterMessage 가 부른다.
        cue_enabled: false, auto_extract_enabled: false, last_message_at: new Date(),
      }, { transaction });
      room = found
        ? await found.update({ conversation_id: conv.id }, { transaction })
        : await SupportRoom.create({ business_id: bizId, user_id: uid, conversation_id: conv.id, ...(guideOff ? { nudges_off_at: new Date() } : {}) }, { transaction });
    });
  } catch (e) {
    if (!(e instanceof UniqueConstraintError)) throw e;
    // 동시에 두 창이 처음 열었다 — 먼저 만든 쪽을 쓴다(트랜잭션이 이쪽 대화방을 되돌렸다).
    const again = await SupportRoom.findOne({ where: { business_id: bizId, user_id: uid } });
    if (!again) throw e;
    return { room: again, conv: await Conversation.findByPk(again.conversation_id), created: false };
  }
  await require('./convParticipants').joinParticipant(conv.id, uid, 'member');
  if (biz.cue_user_id) {
    const lang = await langOf(uid);
    await postNotice(conv, biz.cue_user_id, 'welcome', null, lang);
    // «기능 안내» 첫 말 걸기 — 새로 온 사람이면 welcome 바로 뒤(services/supportTour · 그날의 1줄).
    await require('./supportTour').tryIntro({ room, conv, io: null, lang }).catch((e) => console.warn('[supportRoom intro]', e.message));
  }
  return { room, conv, created: true };
}

/** 새로 생긴 방을 그 사람의 Q talk 목록이 다시 읽게(QTalkPage 가 이 신호로 목록을 다시 받는다). */
function signalJoined(io, convId, userIds) {
  if (!io) return;
  for (const id of userIds) io.to(`user:${id}`).emit('conversation:participants', { conversation_id: convId });
}

/** 이 사람이 안내방을 가질 수 있는가 — 워크스페이스 사람 멤버. */
async function memberRole(bizId, userId) {
  const { BusinessMember, User } = M();
  const bm = await BusinessMember.findOne({
    where: { business_id: bizId, user_id: userId, removed_at: null, role: HUMAN_ROLES },
    attributes: ['role'],
    include: [{ model: User, as: 'user', attributes: ['id'], where: { is_ai: false }, required: true }],
  });
  return bm ? bm.role : null;
}

/** 워크스페이스 쪽 «내 안내방» — 화면이 Q talk 맨 위 칸을 그린다. 멤버가 아니면 null.
 *  joined 는 늘 참(내 방) — can_join 은 옛 화면 호환으로 false 를 싣는다. */
async function roomForMember(bizId, userId, io, opts = {}) {
  const role = await memberRole(bizId, userId);
  if (!role) return null;
  const r = await ensureRoom(bizId, userId);
  if (!r) return null;
  if (r.created) signalJoined(io, r.conv.id, [Number(userId)]);
  else {
    // 주인은 늘 참여자 — 옛 방을 넘겨받았거나 행이 빠졌으면 다시 넣는다(멱등).
    const j = await require('./convParticipants').joinParticipant(r.conv.id, Number(userId), 'member');
    if (j.created || j.promoted) signalJoined(io, r.conv.id, [Number(userId)]);
  }
  // 옛 방(«기능 안내» 전에 만든 방·사람마다로 바꾸기 전 방) — 이 사람이 새로 왔으면 열 때 첫 말 걸기를 한 번(조건부 UPDATE 라 여러 탭이어도 1줄).
  let introNow = false;
  if (!r.created && !r.room.tour_intro_at) {
    introNow = await require('./supportTour').tryIntro({ room: r.room, conv: r.conv, io, lang: opts.lang || await langOf(userId) })
      .catch((e) => { console.warn('[supportRoom intro]', e.message); return false; });
  }
  return {
    conversation_id: r.conv.id, joined: true, can_join: false, human_requested: !!r.room.human_requested_at,
    tour_off: !!r.room.nudges_off_at, notify_off: await notifyOff(bizId, userId), intro_sent_now: introNow || (r.created && !!r.room.tour_intro_at),
  };
}

/** 안내방 알림(PlanQ 팀 답)이 꺼져 있나 — 알림 설정의 «PlanQ 팀 메시지» 줄과 **같은 값**(방 음소거 muted_at 을 쓰지 않는다: 숫자 배지는 남는다). */
async function notifyOff(bizId, userId) {
  return !(await require('./notificationPrefs').isAllowed(Number(userId), Number(bizId), 'planq_support', 'push'));
}
/** 안내방 [알림 끄기]/[켜기] — 푸시·앱 안 카드·메일을 한 번에. 종 기록은 남는다(끄려면 알림 설정에서). */
async function setNotifyOff(bizId, userId, off) {
  if (!(await memberRole(bizId, userId))) return null;
  const prefs = require('./notificationPrefs');
  await sequelize.transaction(async (transaction) => {
    for (const channel of ['push', 'chat', 'email']) {
      await prefs.writePref({ userId: Number(userId), businessId: Number(bizId), eventKind: 'planq_support', channel, enabled: !off }, transaction);
    }
  });
  return { notify_off: !!off };
}

/** 옛 화면의 [들어가기] — 이제 내 방을 돌려주기만 한다(참여자 = 나). */
async function join(bizId, userId, io) {
  const r = await roomForMember(bizId, userId, io);
  return r ? { conversation_id: r.conversation_id, joined: true } : null;
}

/** 대화방 → 안내방 행(주인 포함). 안내방이 아니면 null. */
async function roomOfConversation(convId) {
  if (!convId) return null;
  return M().SupportRoom.findOne({ where: { conversation_id: convId } });
}

/** 관리자 쪽 방 고르기 — userId 가 있으면 그 사람 방, 없으면 대표 방(워크스페이스 전체에 보내는 팔로업·규칙 제안). */
async function ownerUserId(bizId) {
  const b = await M().Business.findOne({ where: { id: bizId, deleted_at: null }, attributes: ['owner_id'] });
  if (!b) return null;
  if (b.owner_id && await memberRole(bizId, b.owner_id)) return Number(b.owner_id);
  // 대표가 사람 멤버가 아니면 첫 대표/관리자
  const { BusinessMember, User } = M();
  const bm = await BusinessMember.findOne({
    where: { business_id: bizId, removed_at: null, role: ['owner', 'admin'] }, attributes: ['user_id', 'role'],
    include: [{ model: User, as: 'user', attributes: ['id'], where: { is_ai: false }, required: true }],
    order: [['id', 'ASC']],
  });
  return bm ? Number(bm.user_id) : null;
}
async function roomForAdmin(businessId, userId) {
  const bizId = Number(businessId);
  if (!bizId) return null;
  const uid = userId ? Number(userId) : await ownerUserId(bizId);
  if (!uid) return null;
  return ensureRoom(bizId, uid);
}

// ─── 메시지 ───────────────────────────────────────────

async function loadForEmit(msgId, bizId) {
  const { Message, User } = M();
  const full = await Message.findByPk(msgId, {
    include: [{ model: User, as: 'sender', attributes: ['id', 'name', 'name_localized', 'is_guest', 'is_ai'] }],
  });
  const json = full.toJSON();
  // PlanQ 팀 글은 displayName 이 meta.platform_staff 를 보고 «PlanQ 팀 · 계정 이름» 으로 덮는다(워크스페이스 표시명 규칙의 예외).
  try { await require('./displayName').applyMemberDisplayNameOne(json, bizId, ['sender']); } catch { /* best-effort */ }
  return json;
}

async function broadcast(io, conv, payload) {
  if (!io) return;
  io.to(`conv:${conv.id}`).emit('message:new', payload);
  // 안내방은 사적 방과 같은 줄 — 참여자 user 방에만(목록 배지·토스터).
  await require('./convBroadcast').emitConvWide(io, conv, 'message:new', payload).catch(() => {});
}

/** 플랫폼 관리자 화면(받은편지함) 다시 읽기 신호 — 내용 없이 번호만. */
let adminCache = { at: 0, ids: [] };
async function signalAdmins(io, conv) {
  if (!io) return;
  try {
    const owner = await roomOfConversation(conv.id);
    if (Date.now() - adminCache.at > 60_000) {
      const rows = await M().User.findAll({ where: { platform_role: 'platform_admin', status: 'active' }, attributes: ['id'], raw: true });
      adminCache = { at: Date.now(), ids: rows.map((r) => r.id) };
    }
    for (const id of adminCache.ids) io.to(`user:${id}`).emit('support:updated', { business_id: conv.business_id, user_id: owner ? owner.user_id : null, conversation_id: conv.id });
  } catch (e) { console.warn('[supportRoom signal]', e.message); }
}

async function postNotice(conv, cueUserId, notice, io, lang = 'ko', extraMeta = {}) {
  const { Message } = M();
  const msg = await Message.create({
    conversation_id: conv.id, sender_id: cueUserId, content: (NOTICE_TEXT[lang] || NOTICE_TEXT.ko)[notice] || notice,
    kind: 'text', is_ai: true, is_internal: false,
    meta: { support_room: true, support_notice: notice, ai_mode_used: 'qhelper', ...extraMeta },
  });
  await conv.update({ last_message_at: new Date() });
  if (io) await broadcast(io, conv, await loadForEmit(msg.id, conv.business_id));
  return msg;
}

/**
 * 한 번짜리 안내 줄(2026-12-15 ADMIN_VISIBILITY «보기 권한 안내») — 그 사람 안내방에 Cue 이름으로 1줄.
 *   멱등: 같은 notice 가 그 방에 이미 있으면 건너뛴다(다시 돌려도 0). 방이 없으면 만든다(ensureRoom — 열 때 생기는 것과 같은 방).
 *   알림(푸시·메일)은 보내지 않는다 — 안내방 안 배지만(Cue 줄 규칙과 같다). 돌려주는 값: 'sent' | 'already' | 'no_room' | 'no_cue'.
 */
async function postOnceNotice(businessId, userId, notice, io = null) {
  if (!NOTICE_TEXT.ko[notice]) throw new Error(`unknown notice ${notice}`);
  const r = await ensureRoom(businessId, userId);
  if (!r) return 'no_room';
  if (r.room.nudges_off_at) return 'off';   // 일괄 안내도 «기능 안내·팁» — 끈 사람에게는 쓰지 않는다(2026-12-31)
  const { Message, Business } = M();
  const biz = await Business.findByPk(Number(businessId), { attributes: ['id', 'cue_user_id'] });
  if (!biz?.cue_user_id) return 'no_cue';
  const dup = await Message.findOne({
    where: { conversation_id: r.conv.id, [Op.and]: [sequelize.literal(`JSON_UNQUOTE(JSON_EXTRACT(meta, '$.support_notice')) = ${sequelize.escape(notice)}`)] },
    attributes: ['id'],
  });
  if (dup) return 'already';
  await postNotice(r.conv, biz.cue_user_id, notice, io, await langOf(userId));
  return 'sent';
}

/** 지금 이 사람의 «사용 모양» 한 덩어리 — 단계·안 끝난 줄·안 한 설정(키만, 제목·본문 없음). */
async function usageContextFor(bizId, userId) {
  try {
    const role = await memberRole(bizId, userId);
    if (!role) return '';
    const [stages, setup] = await Promise.all([
      require('./adoptionStages').getAdoptionStages({ businessId: bizId, userId, role }),
      require('./onboarding').personalSetup(userId, bizId),
    ]);
    const open = stages.steps.filter((s) => s.core && s.done === false).map((s) => `${s.stage}단계 ${s.key}`);
    const todo = setup.filter((s) => !s.done).map((s) => s.key);
    return [
      `역할: ${role}`,
      `지금 적응 단계: ${stages.current == null ? '모든 단계 완료' : `${stages.current} / ${stages.stage_count}`}`,
      open.length ? `아직 안 한 핵심 줄: ${open.join(', ')}` : '',
      todo.length ? `아직 안 한 개인 설정: ${todo.join(', ')}` : '',
    ].filter(Boolean).join('\n');
  } catch (e) { console.warn('[supportRoom usage ctx]', e.message); return ''; }
}

/** 앞선 대화(사람 질문 → Cue 답) 최근 몇 턴. */
async function recentHistory(convId, beforeId) {
  const { Message } = M();
  const rows = await Message.findAll({
    where: { conversation_id: convId, id: { [Op.lt]: beforeId }, is_deleted: false, kind: 'text' },
    attributes: ['id', 'content', 'is_ai', 'meta'], order: [['id', 'DESC']], limit: HISTORY_TURNS * 4,
  });
  const asc = rows.reverse();
  const out = [];
  for (let i = 0; i < asc.length - 1; i += 1) {
    const a = asc[i]; const b = asc[i + 1];
    if (!a.is_ai && !(a.meta && a.meta.platform_staff) && b.is_ai && !(b.meta && b.meta.support_notice)) {
      out.push({ q: String(a.content || '').slice(0, 1000), a: String(b.content || '').slice(0, 2000) });
    }
  }
  return out.slice(-HISTORY_TURNS);
}

function startOfToday() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }

/**
 * 메시지 라우트 두 곳(routes/projects.js · routes/conversations.js)이 저장·방송 뒤에 부른다 — 안내방이 아니면 아무 일 없다.
 * 워크스페이스 사람이 쓴 글에 Cue 가 답한다(멈춤·상한·PlanQ 팀 대화 중이면 건너뜀).
 */
async function afterMessage({ conv, message, io }) {
  if (!isPlatformConversation(conv)) return { skipped: 'not_platform' };
  if (!message || message.is_ai) return { skipped: 'ai' };
  if (message.is_internal) return { skipped: 'internal' };   // 워크스페이스 내부 메모 — Cue 도 PlanQ 팀도 끼지 않는다
  await signalAdmins(io, conv);
  const meta = message.meta || {};
  if (meta.platform_staff) return { skipped: 'staff' };
  if ((message.kind || 'text') !== 'text' || !String(message.content || '').trim()) return { skipped: 'empty' };

  const { SupportRoom, Business, Message, HelpQuestionLog } = M();
  const room = await roomOfConversation(conv.id);
  if (!room) return { skipped: 'no_room' };
  await pruneStrangers(room);
  if (Number(room.user_id) !== Number(message.sender_id)) return { skipped: 'not_owner' };   // 참여자 = 주인 한 명 — 안전망
  if (room.cue_muted_until && new Date(room.cue_muted_until) > new Date()) return { skipped: 'muted' };
  const biz = await Business.findByPk(conv.business_id, { attributes: ['id', 'cue_user_id'] });
  if (!biz || !biz.cue_user_id) return { skipped: 'no_cue' };

  const bizConvIds = (await SupportRoom.findAll({ where: { business_id: conv.business_id }, attributes: ['conversation_id'], raw: true }))
    .map((x) => x.conversation_id);
  const [perMin, perDay, bizDay] = await Promise.all([
    Message.count({ where: { conversation_id: conv.id, sender_id: message.sender_id, created_at: { [Op.gte]: new Date(Date.now() - 60_000) } } }),
    Message.count({ where: { conversation_id: conv.id, is_ai: true, created_at: { [Op.gte]: startOfToday() } } }),
    Message.count({ where: { conversation_id: bizConvIds, is_ai: true, created_at: { [Op.gte]: startOfToday() } } }),
  ]);
  if (perMin > CUE_PER_USER_PER_MIN || perDay >= CUE_PER_ROOM_PER_DAY || bizDay >= CUE_PER_BUSINESS_PER_DAY) return { skipped: 'rate' };

  const tour = require('./supportTour');
  const [history, usageContext, tourTurn] = await Promise.all([
    recentHistory(conv.id, message.id),
    usageContextFor(conv.business_id, message.sender_id),
    tour.tourTurnOf(conv.id, message.id, message.sender_id),
  ]);
  let r;
  const lang = await langOf(message.sender_id);
  // «네» 는 목록에서 바로(LLM 없음) · 업종 답은 LLM 이 키만 고르고 문장은 목록 그대로 · 그 밖은 평소 Cue 답
  let yesBatch = null;
  if (tourTurn) {
    if (tour.isYes(message.content)) yesBatch = await tour.nextBatch(conv.id, lang, room.tour_intro_at);
    else yesBatch = await tour.pickForWork(message.content, lang, conv.business_id).catch((e) => { console.warn('[supportTour pick]', e.message); return null; });
  }
  if (!yesBatch) try {
    r = await require('./qhelperAnswer').answerQhelper({
      businessId: conv.business_id, question: message.content, history, usageContext,
      extraContext: tourTurn ? tour.tourContext(tourTurn.prevText, lang) : '',
    });
  } catch (e) { console.warn('[supportRoom cue]', e.message); r = { ok: false }; }

  // «기능 안내» 에 대한 답(«네»·«인테리어 회사예요»)은 질문이 아니다 — 목록 답을 쓰고 질문 기록·사람 연결로 보내지 않는다
  //   (docs/GUIDE_ROOM_FEATURE_TOUR_DESIGN.md · Fable 차단 6). 투어 중에 온 진짜 질문은 아래 평소 길(기록·못 답하면 사람 연결).
  if (yesBatch) {
    const tm = await Message.create({
      conversation_id: conv.id, sender_id: biz.cue_user_id, content: yesBatch.content, kind: 'text', is_ai: true, is_internal: false,
      meta: { support_room: true, ai_mode_used: 'tour_list', reply_to_message_id: message.id, tour_reply: true, tour_keys: yesBatch.keys },
    });
    await conv.update({ last_message_at: new Date() });
    await broadcast(io, conv, await loadForEmit(tm.id, conv.business_id));
    await signalAdmins(io, conv);
    return { replied: tm.id, tour: true };
  }

  // 질문 기록 — 위키 보완 흐름(못 답한 질문 묶음)이 같이 본다(설계 §6 단계 6).
  HelpQuestionLog.create({
    user_id: message.sender_id, business_id: conv.business_id, mode: 'support_room',
    question: String(message.content).slice(0, 1000), lang: null,
    answered: !!(r && r.answered), top_article_id: (r && r.topArticleId) || null,
  }).catch((e) => console.warn('[supportRoom log]', e.message));

  if (!r || !r.ok) {
    await markHuman(room, conv, biz, io, 'cue_failed', message.sender_id);
    return { skipped: 'cue_failed' };
  }
  const msg = await Message.create({
    conversation_id: conv.id, sender_id: biz.cue_user_id, content: r.answer,
    kind: 'text', is_ai: true, is_internal: false,
    meta: { support_room: true, ai_mode_used: 'qhelper', reply_to_message_id: message.id },
  });
  await conv.update({ last_message_at: new Date() });
  // Cue 답은 앱 안 배지만 — notify 를 부르지 않는다(Irene 결정 3).
  await broadcast(io, conv, await loadForEmit(msg.id, conv.business_id));
  await signalAdmins(io, conv);
  return { replied: msg.id };
}

/** 메시지 라우트 두 곳이 응답 전에 부른다 — 기다리지 않는다(Cue 답은 뒤에서). */
function afterMessageSoon(conv, message, io) {
  if (!isPlatformConversation(conv)) return;
  setImmediate(() => afterMessage({ conv, message, io }).catch((e) => console.warn('[support room]', e.message)));
}

/** 워크스페이스 메시지 라우트로 안내방에 쓰려는 사람이 그 워크스페이스 멤버가 아니면(= PlanQ 팀) 막는다 —
 *  그 길로 쓰면 참여자 행이 생기고 «PlanQ 팀» 표시가 빠진다. 관리자는 /api/admin/support 로만 쓴다. */
async function staffWriteBlocked(conv, userId) {
  if (!isPlatformConversation(conv)) return false;
  const bm = await M().BusinessMember.findOne({ where: { business_id: conv.business_id, user_id: userId, removed_at: null }, attributes: ['id'] });
  return !bm;
}

/** 사람에게 넘김 — 방에 한 줄 + 관리자 알림(«확인 필요»). 이미 요청 중이면 다시 알리지 않는다. */
async function markHuman(room, conv, biz, io, notice, userId) {
  const already = !!room.human_requested_at;
  if (!already) await room.update({ human_requested_at: new Date() });
  if (biz.cue_user_id) await postNotice(conv, biz.cue_user_id, notice, io, await langOf(userId));
  await signalAdmins(io, conv);
  if (already) return;
  try {
    const b = await M().Business.findByPk(conv.business_id, { attributes: ['name', 'brand_name'] });
    const { notifyPlatformAdmins, APP_URL } = require('./platformNotify');
    await notifyPlatformAdmins({
      eventKind: 'inquiry',
      title: `PlanQ 안내방 — ${b?.brand_name || b?.name || `#${conv.business_id}`} 사람 답 필요`,
      body: notice === 'cue_failed' ? 'Cue 가 답을 찾지 못한 질문이 있습니다.' : '고객이 PlanQ 팀 연결을 요청했습니다.',
      link: `${APP_URL}/admin/support?business=${conv.business_id}${room.user_id ? `&user=${room.user_id}` : ''}`,
      ctaLabel: '안내방 열기',
      relatedEntityId: conv.id,
    });
  } catch (e) { console.warn('[supportRoom notify admins]', e.message); }
}

/** 워크스페이스 사람이 [PlanQ 팀에게 묻기] — 참여자만. */
async function requestHuman(bizId, userId, io) {
  const role = await memberRole(bizId, userId);
  if (!role) return null;
  const r = await ensureRoom(bizId, userId);
  if (!r) return null;
  const biz = await M().Business.findByPk(bizId, { attributes: ['id', 'cue_user_id'] });
  await markHuman(r.room, r.conv, biz, io, 'human_requested', userId);
  return { conversation_id: r.conv.id, human_requested: true };
}

/** PlanQ 팀(플랫폼 관리자)이 쓴다 — 관리자 라우트만 부른다. 사람 답이라 푸시가 간다. */
async function postStaffMessage({ businessId, userId = null, adminUser, content, io, ruleKey = null }) {
  const text = String(content || '').trim().slice(0, 5000);
  if (!text) return { error: 'content_required' };
  const r = await roomForAdmin(businessId, userId);
  if (!r) return { error: 'business_not_found' };
  const { Message } = M();
  // 묻지 않은 사람에게 먼저 거는 말인가 — 답을 쓰면 human_requested_at 이 지워지므로 **쓰기 전에** 본다.
  //   팔로업 규칙 글이거나, 사람 연결 요청도 최근 7일 본인 글도 없으면 «먼저 건 말» = PlanQ 푸시 공통 상한 대상(services/planqPushCap).
  const asked = !!r.room.human_requested_at || !!(await Message.findOne({
    where: { conversation_id: r.conv.id, sender_id: r.room.user_id, created_at: { [Op.gte]: new Date(Date.now() - 7 * 24 * 3600_000) } }, attributes: ['id'],
  }));
  const msg = await Message.create({
    conversation_id: r.conv.id, sender_id: adminUser.id, content: text,
    kind: 'text', is_ai: false, is_internal: false,
    // 서버가 찍는다 — 요청 본문의 meta 는 받지 않는다. followup_rule = 팔로업 규칙 초안으로 쓴 글(라우트가 키를 검사).
    meta: { support_room: true, platform_staff: true, ...(ruleKey ? { followup_rule: ruleKey } : {}) },
  });
  const now = new Date();
  await r.conv.update({ last_message_at: now });
  await r.room.update({ cue_muted_until: new Date(now.getTime() + CUE_MUTE_MS), human_requested_at: null, admin_last_read_at: now });
  const payload = await loadForEmit(msg.id, r.conv.business_id);
  await broadcast(io, r.conv, payload);
  await signalAdmins(io, r.conv);

  await require('./auditService').writeAudit({
    userId: adminUser.id, businessId: r.conv.business_id, action: 'support.admin_send',
    targetType: 'message', targetId: msg.id, newValue: { conversation_id: r.conv.id, ...(ruleKey ? { rule_key: ruleKey } : {}) },
  }).catch((e) => console.warn('[supportRoom audit]', e.message));

  try {
    // 알림은 방 주인 한 사람에게만(참여자 행을 따라가지 않는다 — 남은 행이 있어도 새지 않게)
    const userIds = [Number(r.room.user_id)].filter((id) => id && id !== adminUser.id);
    if (userIds.length) {
      const { notifyMany } = require('../routes/notifications');
      await notifyMany({
        userIds, businessId: r.conv.business_id, eventKind: 'planq_support', planqInitiated: !!ruleKey || !asked,
        titleSpec: { feature: 'chat', action: 'chat_message', subject: 'PlanQ' },
        body: text.slice(0, 140), link: `/talk?conv=${r.conv.id}`,
        previewPolicy: 'excerpt', tag: `conv:${r.conv.id}`,
        entityType: 'conversation', entityId: r.conv.id, actorUserId: adminUser.id,
        skipChannels: ['email'],
      });
    }
  } catch (e) { console.warn('[supportRoom notify]', e.message); }
  return { message: payload, conversation_id: r.conv.id };
}

// ─── 관리자 받은편지함 ─────────────────────────────────

/** 안내방 목록 — 사람 연결 요청 → 안 읽은 것 → 최근 순. 내용은 마지막 한 줄 미리보기만(관리자가 그 방을 볼 권한이 있다). */
async function listRoomsForAdmin({ limit = 50, offset = 0 } = {}) {
  const lim = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const off = Math.max(Number(offset) || 0, 0);
  const notStaff = "(m.meta IS NULL OR JSON_EXTRACT(m.meta, '$.platform_staff') IS NULL)";
  const rows = await sequelize.query(`
    SELECT sr.business_id, sr.user_id, sr.conversation_id, sr.human_requested_at, sr.admin_last_read_at,
           b.name AS business_name, b.brand_name, c.last_message_at,
           u.name AS user_account_name, bm.name AS user_display_name, bm.role AS user_role,
           (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = sr.conversation_id AND m.is_ai = 0 AND m.is_deleted = 0 AND m.is_internal = 0
              AND ${notStaff} AND (sr.admin_last_read_at IS NULL OR m.created_at > sr.admin_last_read_at)) AS unread,
           (SELECT m.content FROM messages m WHERE m.conversation_id = sr.conversation_id AND m.is_deleted = 0 AND m.is_internal = 0 ORDER BY m.id DESC LIMIT 1) AS last_content
      FROM support_rooms sr
      JOIN businesses b ON b.id = sr.business_id AND b.deleted_at IS NULL
      JOIN conversations c ON c.id = sr.conversation_id
      JOIN users u ON u.id = sr.user_id
      LEFT JOIN business_members bm ON bm.business_id = sr.business_id AND bm.user_id = sr.user_id
     ORDER BY (sr.human_requested_at IS NULL), unread = 0, c.last_message_at DESC, sr.conversation_id DESC
     LIMIT :lim OFFSET :off`, { replacements: { lim, off }, type: sequelize.QueryTypes.SELECT });
  const [[{ total }]] = await sequelize.query(
    'SELECT COUNT(*) total FROM support_rooms sr JOIN businesses b ON b.id = sr.business_id AND b.deleted_at IS NULL JOIN conversations c ON c.id = sr.conversation_id JOIN users u ON u.id = sr.user_id');
  return {
    rows: rows.map((r) => ({
      business_id: r.business_id, user_id: r.user_id, conversation_id: r.conversation_id,
      business_name: r.brand_name || r.business_name,
      // 사람 이름은 워크스페이스 표시명 먼저(security-detail «사람 이름은 워크스페이스 표시명»)
      user_name: r.user_display_name || r.user_account_name || null, user_role: r.user_role || null,
      human_requested: !!r.human_requested_at, unread: Number(r.unread) || 0,
      last_message_at: r.last_message_at, last_preview: r.last_content ? String(r.last_content).slice(0, 120) : '',
    })),
    total: Number(total) || 0, limit: lim, offset: off,
  };
}

/** 관리자가 한 사람의 안내방을 연다(없으면 만든다 · userId 없으면 대표 방) — 최근 메시지 + 읽음 처리 + 감사. */
async function openForAdmin(businessId, adminUser, userId = null) {
  const r = await roomForAdmin(businessId, userId);
  if (!r) return null;
  const { Message, User, Business } = M();
  const rows = await Message.findAll({
    // 워크스페이스의 내부 메모(is_internal)는 PlanQ 팀에게 보이지 않는다.
    where: { conversation_id: r.conv.id, is_internal: false },
    include: [{ model: User, as: 'sender', attributes: ['id', 'name', 'name_localized', 'is_guest', 'is_ai'] }],
    order: [['id', 'DESC']], limit: 200,
  });
  let list = rows.reverse().map((m) => m.toJSON());
  try { await require('./displayName').applyMemberDisplayName(list, r.conv.business_id, ['sender']); } catch { /* best-effort */ }
  list = require('../utils/deletedMessage').maskDeletedMessages(list);
  await r.room.update({ admin_last_read_at: new Date() });
  await require('./auditService').writeAudit({
    userId: adminUser.id, businessId: r.conv.business_id, action: 'support.admin_read',
    targetType: 'conversation', targetId: r.conv.id,
  }).catch((e) => console.warn('[supportRoom audit]', e.message));
  const biz = await Business.findByPk(r.conv.business_id, { attributes: ['id', 'name', 'brand_name'] });
  // 보내면 알림이 가는 사람 수(참여자 — «열어 봄» 행은 모델 기본 범위에서 빠진다) · 입력칸 위 설명줄용
  const participants = await M().ConversationParticipant.count({ where: { conversation_id: r.conv.id } });
  const who = await require('./displayName').getMemberDisplayNameByUser(r.conv.business_id, r.room.user_id);
  return {
    participants, user_id: r.room.user_id, user_name: who.name || null,
    business_id: r.conv.business_id, business_name: biz?.brand_name || biz?.name || null,
    conversation_id: r.conv.id, human_requested: !!r.room.human_requested_at,
    cue_muted_until: r.room.cue_muted_until, messages: list,
  };
}

/** services/supportTour 가 쓰는 안쪽 문(같은 방송·멤버 판정·언어를 한 벌로). */
async function broadcastMessage(io, conv, msgId) { await broadcast(io, conv, await loadForEmit(msgId, conv.business_id)); }

module.exports = {
  ensureRoom, roomForMember, join, requestHuman, afterMessage, afterMessageSoon, staffWriteBlocked,
  postStaffMessage, postOnceNotice, notifyOff, setNotifyOff, listRoomsForAdmin, openForAdmin, roomForAdmin, roomOfConversation, ownerUserId, NOTICE_TEXT,
  _memberRole: memberRole, _langOf: langOf, _broadcastMessage: broadcastMessage,
};
