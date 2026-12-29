// 일정 고객 초대 — 계정 없는 고객에게도 «내용 + 화상 링크» 를 메일(.ics)·프로젝트 고객 대화방으로 보낸다.
//   (2026-12-14 Irene «공유도 초대자에게 바로 내용이랑 화상링크 가야하는데 안물어보고 안가. 이메일이나 채팅방에 보내야지»
//    · Fable 설계 판정 B · docs/CALENDAR_INVITE_DESIGN.md)
//
//   ★ 받는 주소는 clientInviteTargets **한 함수**가 정한다 — 확인창(미리보기)과 실제 발송이 같은 함수다.
//     화면이 확인한 {client_id, email} 을 실어 보내고, 서버는 다시 계산해 **일치하는 주소에만** 보낸다(불일치 = 건너뜀).
//   ★ 화면(사람) 길에서만 부른다 — 라우트가 부른다. 행동 계층(createEvent·updateEvent·addMeeting)은 부르지 않으므로
//     Cue·외부 AI·서버 열쇠로는 고객 메일·대화방 글이 나가지 않는다.
//   ★ 상담 예약(booking_status 있음)은 services/booking.js 가 고객 메일을 맡는다 — 여기서는 0건.
//   원장 = calendar_event_attendees.invite_mail_* (같은 주소 × 같은 지문은 다시 안 보냄) + EmailLog + 감사.
const crypto = require('crypto');
const { Op } = require('sequelize');
const { isEn } = require('./notifyCopy');

const M = () => require('../models');
const MAIL_PER_HOUR = 30;      // 사용자당 1시간 고객 메일 상한
const MAX_CLIENTS = 20;        // 일정당 고객 수 상한
const EMAIL_RE = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;

const normEmail = (e) => String(e || '').trim().toLowerCase();
const validEmail = (e) => !!e && e.length <= 200 && EMAIL_RE.test(e);

/** 일정 지문 — 시간·종일·장소·화상 주소. 같으면 «같은 초대» 다. */
function fingerprintOf(ev) {
  const t = (v) => (v ? new Date(v).getTime() : '');
  return crypto.createHash('sha256')
    .update([t(ev.start_at), t(ev.end_at), ev.all_day ? 1 : 0, String(ev.location || ''), String(ev.meeting_url || '')].join('|'))
    .digest('hex').slice(0, 32);
}

/**
 * 고객별 받는 주소 — ① 확인된 창구 개인 링크 주소 ② 계정 이메일(게스트 그림자 아님) ③ 초대 메일 주소.
 *   청구 담당 주소(billing_contact_email)는 다른 사람일 수 있어 쓰지 않는다.
 * @returns {Promise<Array<{client_id, name, email:string|null, via:string|null, reason:string|null, locale}>>}
 */
async function clientInviteTargets(businessId, clientIds) {
  const { Client, User, GuestLink } = M();
  const ids = [...new Set((clientIds || []).map(Number).filter(Boolean))].slice(0, MAX_CLIENTS);
  if (!ids.length) return [];
  const clients = await Client.findAll({
    where: { id: ids, business_id: businessId },
    attributes: ['id', 'display_name', 'company_name', 'user_id', 'invite_email'],
  });
  const out = [];
  for (const c of clients) {
    const name = c.display_name || c.company_name || `#${c.id}`;
    const link = await GuestLink.findOne({
      where: {
        business_id: businessId, client_id: c.id, kind: 'personal', scope: 'workspace',
        revoked_at: null, email_verified_at: { [Op.ne]: null }, contact_email: { [Op.ne]: null },
      },
      order: [['id', 'DESC']], attributes: ['contact_email', 'locale'],
    });
    if (link && validEmail(normEmail(link.contact_email))) {
      out.push({ client_id: c.id, name, email: normEmail(link.contact_email), via: 'guest_link', reason: null, locale: isEn(link.locale) ? 'en' : 'ko' });
      continue;
    }
    if (c.user_id) {
      const u = await User.findByPk(c.user_id, { attributes: ['email', 'is_guest', 'language'] });
      if (u && !u.is_guest && validEmail(normEmail(u.email))) {
        out.push({ client_id: c.id, name, email: normEmail(u.email), via: 'account', reason: null, locale: isEn(u.language) ? 'en' : 'ko' });
        continue;
      }
    }
    if (validEmail(normEmail(c.invite_email))) {
      out.push({ client_id: c.id, name, email: normEmail(c.invite_email), via: 'invite_email', reason: null, locale: await require('./emailService').resolveRecipientLang({ email: normEmail(c.invite_email), businessId }) });
      continue;
    }
    out.push({ client_id: c.id, name, email: null, via: null, reason: 'no_email', locale: 'ko' });
  }
  return out;
}

/**
 * 고객 대화방 — 프로젝트 고객 방(보관 아님) 중 이 고객들의 방(client_id 가 그중 하나이거나 비어 있음)이 **정확히 1개**이고,
 *   보내는 사람이 글을 쓸 수 있을 때만(chat_actions.prepareChatPost — 화면과 같은 판정). 아니면 null(선택지를 숨긴다).
 */
async function inviteRoomOf(businessId, projectId, clientIds, userId) {
  if (!projectId) return null;
  const { Conversation } = M();
  const ids = (clientIds || []).map(Number).filter(Boolean);
  if (!ids.length) return null;
  const rooms = await Conversation.findAll({
    where: {
      business_id: businessId, project_id: projectId, channel_type: 'customer', status: 'active',
      [Op.and]: [{ [Op.or]: [{ client_id: ids }, { client_id: null }] }, require('../middleware/access_scope').notPlatformConversation()],
    },
    attributes: ['id', 'title', 'client_id'],
  });
  if (rooms.length !== 1) return null;
  const prep = await require('./actions/chat_actions').prepareChatPost({ userId }, { conversationId: rooms[0].id, businessId });
  if (!prep.ok) return null;
  return { id: rooms[0].id, name: rooms[0].title || null, prep };
}

/** 미리보기(확인창) — 보낼 주소와 방. 발송과 같은 함수를 쓴다. */
async function preview({ businessId, userId, clientIds, projectId }) {
  const targets = await clientInviteTargets(businessId, clientIds);
  const room = await inviteRoomOf(businessId, projectId, clientIds, userId);
  return {
    clients: targets.map(({ locale, ...t }) => t),
    room: room ? { id: room.id, name: room.name } : null,
  };
}

/** 화면이 보낸 선택 { client_mail, client_chat, confirmed:[{client_id,email}] } 을 읽는다. 없으면 null(보내지 않음). */
function readClientChoice(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const confirmed = Array.isArray(raw.confirmed)
    ? raw.confirmed.slice(0, MAX_CLIENTS).map((x) => ({ client_id: Number(x && x.client_id), email: normEmail(x && x.email) }))
      .filter((x) => x.client_id && validEmail(x.email))
    : [];
  // room_id = 확인창에 적힌 대화방 — 서버가 다시 고른 방과 다르면 올리지 않는다(확인창 = 실제 발송, Fable 검증 비차단 5)
  return { mail: raw.client_mail === true, chat: raw.client_chat === true, roomId: Number(raw.room_id) || null, confirmed, message: String(raw.message || '').trim().slice(0, 300) || null };
}

async function mailsSentLastHour(userId) {
  const { AuditLog } = M();
  return AuditLog.count({
    where: {
      user_id: userId, action: { [Op.in]: ['event.invite_mailed', 'event.change_mailed', 'event.cancel_mailed'] },
      created_at: { [Op.gte]: new Date(Date.now() - 60 * 60 * 1000) },
    },
  });
}

function placeTextOf(ev) {
  const loc = String(ev.location || '').trim();
  return loc && !/^https?:\/\//i.test(loc) ? loc : null;
}

/** 고객에게 싣는 화상 주소는 https 만(메일 본문·.ics·대화방 같은 술어). */
function httpsOnly(u) {
  try { const x = new URL(String(u || '')); return x.protocol === 'https:' ? x.toString() : null; } catch { return null; }
}

function buildIcs(ev, { kind, seq, workspaceName, meetingUrl }) {
  const host = require('../utils/appUrl').appUrl().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const esc = (v) => String(v || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
  const ts = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const dt = ev.all_day
    ? (() => {
      const { allDayDateOf } = require('../utils/allDayDate');
      const s = allDayDateOf(ev.start_at).replace(/-/g, '');
      const endD = new Date(`${allDayDateOf(ev.end_at || ev.start_at)}T00:00:00Z`); endD.setUTCDate(endD.getUTCDate() + 1);
      return [`DTSTART;VALUE=DATE:${s}`, `DTEND;VALUE=DATE:${endD.toISOString().slice(0, 10).replace(/-/g, '')}`];
    })()
    : [`DTSTART:${ts(ev.start_at)}`, `DTEND:${ts(ev.end_at || ev.start_at)}`];
  const place = placeTextOf(ev);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PlanQ//Calendar//EN', 'CALSCALE:GREGORIAN',
    `METHOD:${kind === 'cancel' ? 'CANCEL' : 'PUBLISH'}`,
    'BEGIN:VEVENT',
    `UID:event-${ev.id}@${host}`,
    `SEQUENCE:${seq}`,
    `DTSTAMP:${ts(new Date())}`,
    ...dt,
    `SUMMARY:${esc(workspaceName ? `${workspaceName} · ${ev.title}` : ev.title)}`,
    ...(place ? [`LOCATION:${esc(place)}`] : (meetingUrl ? [`LOCATION:${esc(meetingUrl)}`] : [])),
    ...(meetingUrl ? [`URL:${esc(meetingUrl)}`, `DESCRIPTION:${esc(meetingUrl)}`] : []),
    `STATUS:${kind === 'cancel' ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT', 'END:VCALENDAR',
  ];
  return `${lines.join('\r\n')}\r\n`;
}

/**
 * 보내기 — kind 'invite'(새 초대 · 새로 들어온 고객) / 'change'(시간·장소·화상 주소가 바뀜 — 초대 메일을 받았던 주소로만)
 *   / 'cancel'(삭제 — 받았던 주소로만, 일정 행이 지워지기 **전**에 부른다).
 * @param {{ event, kind, choice, businessId, userId, req, onlyClientIds? }} o
 * @returns {Promise<{ mail:{sent:number, skipped:Array<{client_id, reason}>}, chat:{posted:boolean, reason?:string}|null }>}
 */
async function sendClientInvites({ event, kind, choice, businessId, userId, req = null, onlyClientIds = null }) {
  const out = { mail: { sent: 0, skipped: [] }, chat: null };
  if (!choice || !event) return out;
  if (event.booking_status) return out;   // 상담 예약 — booking.js 가 맡는다
  const { CalendarEventAttendee, Business } = M();
  const atts = await CalendarEventAttendee.unscoped().findAll({ where: { event_id: event.id, client_id: { [Op.ne]: null } } });
  const live = atts.filter((a) => a.response !== 'declined' && (!onlyClientIds || onlyClientIds.has(Number(a.client_id))));
  if (!live.length) return out;
  const biz = await Business.findByPk(businessId, { attributes: ['name', 'brand_name', 'timezone'] });
  const wsName = biz?.brand_name || biz?.name || 'PlanQ';
  const tz = biz?.timezone || 'Asia/Seoul';
  const fp = fingerprintOf(event);
  const { logAudit } = require('./auditService');

  if (choice.mail) {
    const targets = await clientInviteTargets(businessId, live.map((a) => a.client_id));
    const byClient = new Map(targets.map((t) => [t.client_id, t]));
    const confirmed = new Map(choice.confirmed.map((c) => [c.client_id, c.email]));
    let budget = MAIL_PER_HOUR - await mailsSentLastHour(userId);
    const { sendEventInviteEmail } = require('./emailService');
    const { fromName, replyTo } = await require('./workspaceSender').loadWorkspaceSender(businessId);
    for (const att of live) {
      const cid = Number(att.client_id);
      const tgt = byClient.get(cid);
      if (!tgt || !tgt.email) { out.mail.skipped.push({ client_id: cid, reason: 'no_email' }); continue; }
      // 변경·취소는 받은 적 없는 고객이면 먼저 걸러 낸다 — «못 보냄» 으로 세지 않게(아래 같은 판정을 앞당긴 것).
      if (kind !== 'invite' && (!att.invite_mail_to || att.invite_mail_to !== tgt.email) && !confirmed.has(cid)) { out.mail.skipped.push({ client_id: cid, reason: 'not_invited' }); continue; }
      // 확인창에 보인 주소와 같아야 보낸다(확인 = 실제 발송 주소).
      if (confirmed.get(cid) !== tgt.email) { out.mail.skipped.push({ client_id: cid, reason: 'not_confirmed' }); continue; }
      if (kind !== 'invite') {
        // 변경·취소는 초대 메일을 받았던 주소로만.
        if (!att.invite_mail_to || att.invite_mail_to !== tgt.email) { out.mail.skipped.push({ client_id: cid, reason: 'not_invited' }); continue; }
      }
      if (kind !== 'cancel' && att.invite_mail_to === tgt.email && att.invite_mail_fp === fp) {
        out.mail.skipped.push({ client_id: cid, reason: 'already_sent' }); continue;
      }
      if (budget <= 0) { out.mail.skipped.push({ client_id: cid, reason: 'rate_limited' }); continue; }
      const seq = kind === 'invite' && !att.invite_mail_to ? 0 : Number(att.invite_mail_seq || 0) + 1;
      const whenText = require('./eventNotify').whenTextOf(event, tgt.locale, tz);
      let r;
      try {
        r = await sendEventInviteEmail({
          to: tgt.email, kind, title: event.title, whenText, placeText: placeTextOf(event),
          meetingUrl: httpsOnly(event.meeting_url), message: choice.message,
          ics: buildIcs(event, { kind, seq, workspaceName: wsName, meetingUrl: httpsOnly(event.meeting_url), tz }),
          workspaceName: wsName, fromName, replyTo, businessId, eventId: event.id, locale: tgt.locale,
        });
      } catch (e) { r = { status: 'failed', error: e.message }; }
      if (!r || r.status !== 'sent') { out.mail.skipped.push({ client_id: cid, reason: r && r.error === 'sending_disabled' ? 'sending_disabled' : 'send_failed' }); continue; }
      budget -= 1;
      out.mail.sent += 1;
      if (kind !== 'cancel') await att.update({ invite_mail_to: tgt.email, invite_mail_at: new Date(), invite_mail_fp: fp, invite_mail_seq: seq });
      logAudit(req, {
        action: `event.${kind}_mailed`, targetType: 'calendar_event', targetId: event.id, businessId, userId,
        newValue: { client_id: cid, email: tgt.email, via: tgt.via, channel: 'email', seq },
      });
    }
  }

  if (choice.chat) {
    const room = await inviteRoomOf(businessId, event.project_id, live.map((a) => a.client_id), userId);
    if (!room) out.chat = { posted: false, reason: 'no_room' };
    else if (choice.roomId !== room.id) out.chat = { posted: false, reason: 'not_confirmed' };
    else {
      const { AuditLog } = M();
      const prev = await AuditLog.findAll({
        where: { action: 'event.invite_chat_posted', target_type: 'calendar_event', target_id: event.id },
        attributes: ['new_value'], order: [['id', 'DESC']], limit: 20,
      });
      const dup = prev.some((p) => {
        const v = typeof p.new_value === 'string' ? JSON.parse(p.new_value) : p.new_value;
        return v && v.room_id === room.id && v.kind === kind && v.fp === fp;
      });
      if (dup) out.chat = { posted: false, reason: 'already_sent' };
      else {
        const content = chatTextOf(event, kind, tz, choice.message);
        try {
          await require('./actions/chat_actions').postChatMessage(room.prep, {
            senderId: userId, content, io: req?.app?.get ? req.app.get('io') : null, req,
          });
          out.chat = { posted: true, room_id: room.id };
          logAudit(req, {
            action: 'event.invite_chat_posted', targetType: 'calendar_event', targetId: event.id, businessId, userId,
            newValue: { room_id: room.id, kind, fp, channel: 'chat' },
          });
        } catch (e) {
          console.warn('[eventClientInvite chat]', e.message);
          out.chat = { posted: false, reason: 'send_failed' };
        }
      }
    }
  }
  return out;
}

/** 대화방 글 — 보내는 사람 이름으로 들어가므로 짧게. 언어는 워크스페이스 기본(한국어) — 고객 화면 번역이 따로 돈다. */
function chatTextOf(ev, kind, tz, message) {
  const head = { invite: '📅 일정 안내', change: '📅 일정 변경', cancel: '📅 일정 취소' }[kind];
  const lines = [`${head} · ${ev.title}`, `일시: ${require('./eventNotify').whenTextOf(ev, 'ko', tz)}`];
  const place = placeTextOf(ev);
  if (place) lines.push(`장소: ${place}`);
  if (kind !== 'cancel' && httpsOnly(ev.meeting_url)) lines.push(`화상 회의: ${httpsOnly(ev.meeting_url)}`);
  if (message) lines.push('', message);
  return lines.join('\n');
}

/**
 * 초대 메일을 받았던 고객 — 변경·취소 확인창에 적을 주소. 지금 계산한 주소가 받았던 주소와 같을 때만(발송 판정과 같은 조건).
 * @returns {Promise<Array<{client_id, name, email}>>}
 */
async function mailedClientsOf(event) {
  if (!event || event.booking_status) return [];
  const { CalendarEventAttendee } = M();
  const atts = await CalendarEventAttendee.unscoped().findAll({ where: { event_id: event.id, client_id: { [Op.ne]: null }, invite_mail_to: { [Op.ne]: null } } });
  const live = atts.filter((a) => a.response !== 'declined');
  if (!live.length) return [];
  const targets = await clientInviteTargets(event.business_id, live.map((a) => a.client_id));
  const sentTo = new Map(live.map((a) => [Number(a.client_id), a.invite_mail_to]));
  return targets.filter((t) => t.email && sentTo.get(t.client_id) === t.email).map((t) => ({ client_id: t.client_id, name: t.name, email: t.email }));
}

module.exports = { mailedClientsOf, clientInviteTargets, inviteRoomOf, preview, readClientChoice, sendClientInvites, fingerprintOf, buildIcs, httpsOnly, MAX_CLIENTS };
