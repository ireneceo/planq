// 채팅 «+ → 화상 미팅 만들기» (2026-12-14, Irene «채팅에서 +버튼에 화상미팅 만들기 넣어서 바로 구글화상 생성 …
//   공용으로 할지 개인으로 할지 … 디폴트 공용, 없으면 개인, 둘다면 묻기 … 채팅창에 바로 일정이랑 링크» · Fable 설계 DESIGN-READY
//   docs/CHAT_MEETING_DESIGN.md).
//
//   한 번 호출로: 판정 → Meet 초안(services/meetDraft — 고른 구글 계정) → 일정(행동 계층 createEvent, L3) → 방에 카드 글 1건.
//   ★ 새 판정을 만들지 않는다 — 방은 chat_actions.prepareChatPost·agentPostTarget, 일정은 createEvent, 카드는 chatPost.postCardMessage.
//   ★ 참석자 0명 · 고객 메일 0통(방 글이 곧 초대). 행동 계층·AI 도구에는 넣지 않는다(사람 화면만).
//   ★ 중복 클릭 — ephemeral `chat_meeting` 원장을 DB 유니크로 먼저 잡는다(pending → event_created → done).
const store = require('./ephemeralStore');
const calendarSync = require('./calendarSync');

const KIND = 'chat_meeting';
const LEDGER_TTL_MS = 30 * 60 * 1000;
const DURATIONS = new Set([30, 60, 120]);
const KEY_RE = /^[A-Za-z0-9_-]{8,64}$/;

const keyOf = (businessId, userId, requestKey) => `${businessId}:${userId}:${requestKey}`;
const fail = (code, http = 400) => ({ ok: false, code, http });

/** 방 판정 — 화면 options 와 POST 가 같은 함수. */
async function roomGate({ businessId, userId, conversationId }) {
  const cid = Number(conversationId);
  if (!Number.isInteger(cid) || cid <= 0) return fail('conversation_id_required');
  const { prepareChatPost, agentPostTarget } = require('./actions/chat_actions');
  const prep = await prepareChatPost({ kind: 'user', userId }, { conversationId: cid, businessId });
  if (!prep.ok) return fail(prep.code, prep.http || 403);
  if (prep.isClient) return fail('forbidden', 403);
  const conv = prep.conv;
  const target = await agentPostTarget(conv, { allowCustomer: true });
  if (!target.ok) return fail('forbidden', 403);   // 플랫폼 방·알 수 없는 종류
  return { ok: true, conv, customer: !!target.customer };
}

function roomTitleOf(conv) {
  return String(conv.display_name || conv.title || '').trim().slice(0, 100);
}

/** 창을 열 때 — 쓸 수 있는 구글 계정·고객 방 여부·방 이름. */
async function options({ businessId, userId, conversationId }) {
  const g = await roomGate({ businessId, userId, conversationId });
  if (!g.ok) return g;
  const sources = await calendarSync.meetSourceOptions({ businessId, userId });
  let project = null;
  if (g.conv.project_id) {
    const { Project } = require('../models');
    const prj = await Project.findOne({ where: { id: g.conv.project_id, business_id: businessId }, attributes: ['id', 'name'] });
    if (prj) project = { id: prj.id, name: prj.name };
  }
  return { ok: true, data: { sources, customer_room: g.customer, room_title: roomTitleOf(g.conv), project } };
}

/** 소스 고르기 — 하나만 있으면 그것, 둘 다면 반드시 골라 와야 한다(서버가 «묻기» 를 지킨다). */
function pickSource(sources, requested) {
  const ws = sources.workspace.available; const ps = sources.personal.available;
  if (!ws && !ps) return fail(sources.scope_missing ? 'gcal_scope_missing' : 'gcal_not_connected');
  if (requested) {
    if (requested !== 'workspace' && requested !== 'personal') return fail('meet_source_unavailable');
    if (!sources[requested].available) return fail('meet_source_unavailable');
    return { ok: true, prefer: requested };
  }
  if (ws && ps) return fail('meet_source_required');
  return { ok: true, prefer: ws ? 'workspace' : 'personal' };
}

/** 본문 한 줄 — 워크스페이스 언어·시간대. 푸시·옛 번들·앱에서도 링크가 열리게 본문에 주소를 싣는다. */
async function contentOf({ businessId, title, startAt, meetUrl }) {
  const { Business } = require('../models');
  const biz = await Business.findByPk(businessId, { attributes: ['timezone', 'default_language'] });
  const en = String(biz?.default_language || 'ko').startsWith('en');
  const tz = biz?.timezone || 'Asia/Seoul';
  let when = '';
  try {
    when = new Intl.DateTimeFormat(en ? 'en-US' : 'ko-KR', {
      timeZone: tz, month: 'short', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit',
    }).format(startAt);
  } catch { when = startAt.toISOString(); }
  const label = en ? '[Video meeting]' : '[화상 미팅]';
  return `${label} ${title} · ${when}${meetUrl ? ` — ${meetUrl}` : ''}`;
}

/** 방에 카드 1건 — share.js 와 같은 모양(calendar_event 카드) + meeting_url. */
async function postCard({ conv, userId, event, io }) {
  const { applyShareUpdate } = require('./share_helper');
  const { httpsOnly } = require('./eventClientInvite');
  const { appUrl } = require('../utils/appUrl');
  const r = await applyShareUpdate(event, {});
  const shareUrl = `${appUrl()}/public/calendar/${r.token}`;
  const meetUrl = httpsOnly(event.meeting_url);
  const content = await contentOf({ businessId: conv.business_id, title: event.title, startAt: new Date(event.start_at), meetUrl });
  return require('./chatPost').postCardMessage({
    conv, senderId: userId, content, io,
    meta: {
      card_type: 'calendar_event',
      share_token: r.token,
      share_url: shareUrl,
      title: String(event.title || ''),
      note: null,
      has_password: !!event.share_password_hash,
      event_id: event.id, start_at: event.start_at, end_at: event.end_at,
      meeting_url: meetUrl,
      meeting_provider: meetUrl ? (event.meeting_provider || 'google_meet') : null,
    },
  });
}

/** Meet 이 일정에 안 붙었을 때 — 이 기능은 Meet 이 본체라 일정을 지운다(구글 사본 먼저). */
async function removeEventQuietly(event, businessId, io) {
  try {
    await calendarSync.removeEverywhere(event.id, businessId);
  } catch (e) { console.warn('[chatMeeting remove gcal]', e.message); }
  try {
    await event.destroy();
    if (io) io.to(`business:${businessId}`).emit('event:deleted', { id: event.id, business_id: businessId, project_id: event.project_id || null });
  } catch (e) { console.warn('[chatMeeting remove]', e.message); }
}

/**
 * 만들기.
 * @param b { conversation_id, request_key, title, start_at|null, duration_min, meet_source?, customer_ack? }
 */
async function create({ businessId, userId, platformRole, req, body }) {
  const b = body || {};
  const requestKey = String(b.request_key || '').trim();
  if (!KEY_RE.test(requestKey)) return fail('invalid_request_key');
  const io = req?.app?.get('io') || null;

  const g = await roomGate({ businessId, userId, conversationId: b.conversation_id });
  if (!g.ok) return g;
  if (g.customer && b.customer_ack !== true) return fail('customer_ack_required');

  // 원장 — 같은 키 재호출
  const key = keyOf(businessId, userId, requestKey);
  const { CalendarEvent } = require('../models');
  const prev = await store.get(KIND, key);
  if (prev) {
    const p = prev.payload || {};
    if (Number(p.conversation_id) !== Number(g.conv.id)) return fail('request_key_reused', 409);
    if (p.state === 'done') {
      const ev = await CalendarEvent.findOne({ where: { id: p.event_id, business_id: businessId } });
      return { ok: true, data: { event_id: p.event_id, message: { id: p.message_id, conversation_id: g.conv.id },
        meet_url: ev?.meeting_url || null, meet_source: p.meet_source, chat_posted: true, replayed: true } };
    }
    if (p.state === 'event_created') {
      const ev = await CalendarEvent.findOne({ where: { id: p.event_id, business_id: businessId } });
      if (!ev) { await store.del(KIND, key); return fail('event_not_found', 404); }
      return await finishPost({ key, conv: g.conv, userId, event: ev, io, meetSource: p.meet_source, customer: g.customer, req, businessId });
    }
    return fail('in_progress', 409);
  }

  // 입력
  const title = String(b.title || '').trim().slice(0, 200);
  if (!title) return fail('title_required');
  const dur = Number(b.duration_min);
  if (!DURATIONS.has(dur)) return fail('invalid_duration');
  const isNow = !b.start_at;
  let startAt = isNow ? new Date() : new Date(b.start_at);
  if (isNaN(startAt.getTime())) return fail('invalid_start_at');
  if (!isNow && startAt.getTime() < Date.now() - 5 * 60 * 1000) return fail('start_in_past');
  const endAt = new Date(startAt.getTime() + dur * 60 * 1000);

  const sources = await calendarSync.meetSourceOptions({ businessId, userId });
  const pick = pickSource(sources, b.meet_source || null);
  if (!pick.ok) return pick;

  // 원장 먼저(DB 유니크 — 동시에 두 번 눌러도 하나만 지나간다)
  const won = await store.setIfAbsent(KIND, key, { state: 'pending', conversation_id: g.conv.id }, LEDGER_TTL_MS);
  if (!won) return fail('in_progress', 409);

  // ② Meet 초안(고른 계정)
  const meetDraft = require('./meetDraft');
  const d = await meetDraft.create({ businessId, userId, draftKey: requestKey, title, startAt, endAt, prefer: pick.prefer });
  if (!d.ok) { await store.del(KIND, key); return fail(d.code, d.http || 400); }

  // ③ 일정 — 행동 계층(권한·메뉴·분류·동기화·방송·감사)
  const cat = await require('./calendarCategories').resolveByCode(businessId, 'meeting');
  const { createEvent } = require('./actions/event_actions');
  const params = {
    businessId, title, startAt, endAt, allDay: false,
    categoryId: cat ? cat.id : undefined,
    meetingDraftId: d.data.draft_id,
    visibility: 'business', vlevel: 'L3',
    projectId: g.conv.project_id || null,
    attendees: [],
    reminderMinutes: isNow ? null : 10,
  };
  const actor = { kind: 'user', userId, platformRole, req };
  let r = await createEvent(actor, params);
  if (!r.ok && params.projectId && (r.code === 'not_project_member' || r.code === 'invalid_project')) {
    // 프로젝트를 못 보는 사람(초대받은 방) — 연결 없이 만든다. 초안은 아직 안 소비됐다.
    r = await createEvent(actor, { ...params, projectId: null });
  }
  if (!r.ok) {
    await meetDraft.discardQuietly(businessId, userId, d.data.draft_id);
    await store.del(KIND, key);
    return fail(r.code, r.http || 400);
  }
  const event = r.data.event;
  if (r.data.meetWarning || !event.meeting_url) {
    await removeEventQuietly(event, businessId, io);
    await store.del(KIND, key);
    return fail('gcal_meeting_create_failed', 502);
  }
  await store.set(KIND, key, { state: 'event_created', conversation_id: g.conv.id, event_id: event.id, meet_source: pick.prefer }, LEDGER_TTL_MS);
  return await finishPost({ key, conv: g.conv, userId, event, io, meetSource: pick.prefer, customer: g.customer, req, businessId });
}

async function finishPost({ key, conv, userId, event, io, meetSource, customer, req, businessId }) {
  let msg = null;
  try {
    msg = await postCard({ conv, userId, event, io });
  } catch (e) {
    console.warn('[chatMeeting post]', e.message);
  }
  if (!msg) {
    return { ok: true, data: { event_id: event.id, message: null, meet_url: event.meeting_url, meet_source: meetSource, chat_posted: false } };
  }
  await store.set(KIND, key, { state: 'done', conversation_id: conv.id, event_id: event.id, message_id: msg.id, meet_source: meetSource }, LEDGER_TTL_MS);
  require('./auditService').logAudit(req, {
    action: 'event.chat_meeting_posted', targetType: 'calendar_event', targetId: event.id, businessId,
    newValue: { conversation_id: conv.id, message_id: msg.id, meet_source: meetSource, customer_room: !!customer },
  });
  return { ok: true, data: { event_id: event.id, message: { id: msg.id, conversation_id: conv.id },
    meet_url: event.meeting_url, meet_source: meetSource, chat_posted: true } };
}

module.exports = { options, create, pickSource, KIND };
