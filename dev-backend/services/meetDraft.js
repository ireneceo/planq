// Meet 링크 초안 — 일정을 저장하기 **전에** 새 일정 창에서 Google Meet 링크를 바로 만든다(2026-12-14 Irene
//   «구글링크를 만드는게 왜 일정을 먼저 생성한 다음에 되는 거야? 헷갈려» · Fable 설계 판정 A(c) · docs/CALENDAR_INVITE_DESIGN.md).
//
//   Meet 링크는 구글 일정에 딸려야 나온다(지금 권한 calendar.events). 그래서 «링크 만들기» 를 누르면 구글에 임시 일정을
//   만들고, 그 구글 일정 id 는 **서버가 기억한다**(ephemeral_tokens kind meet_draft) — 화면은 초안 번호만 들고 있다가
//   저장할 때 넘긴다. 화면이 보낸 구글 id 는 믿지 않는다(남의 회의를 자기 일정에 붙이는 길이 된다).
//
//   버림: 창 취소·«링크 지우기» = 바로 삭제 · 탭을 닫아 버린 초안 = 2시간 지나면 청소(sweepStale)가 구글 일정을 지운다.
//   구글 삭제가 실패하면 행을 남겨 다음 회차에 다시 한다. 행 자체 수명(expires_at)은 26시간 — 공용 sweep 이 그 뒤에야 지운다.
const crypto = require('crypto');
const { Op } = require('sequelize');
const store = require('./ephemeralStore');
const calendarSync = require('./calendarSync');

const KIND = 'meet_draft';
const STALE_MS = 2 * 60 * 60 * 1000;          // 2시간 — 이 뒤로는 저장에 못 쓰고 청소 대상
const ROW_TTL_MS = 26 * 60 * 60 * 1000;       // 행 수명 — 청소가 실패해도 하루는 다시 시도할 수 있게

const keyOf = (businessId, userId, draftKey) => `${businessId}:${userId}:${draftKey}`;

function model() { return require('../models').EphemeralToken; }

/** 초안의 구글 일정 위치 — calendarSync.removeAt 이 받는 링크 모양(target·connection_id·gcal_event_id·gcal_calendar_id). */
function linkShapeOf(p) {
  return { target: p.source_kind === 'personal' ? 'personal' : 'workspace', connection_id: p.conn_id || null,
    gcal_event_id: p.gcal_event_id, gcal_calendar_id: p.calendar_id || 'primary' };
}

/** 초안에 담긴 소스를 다시 만든다 — 저장할 때 linkMeeting 이 받는 모양(resolveMeetSource 와 같은 shape). */
async function sourceOf(p, businessId) {
  const { ExternalConnection, BusinessCloudToken } = require('../models');
  if (p.source_kind === 'personal') {
    const conn = p.conn_id ? await ExternalConnection.findByPk(p.conn_id) : null;
    return conn ? { kind: 'personal', conn } : null;
  }
  const token = await BusinessCloudToken.findOne({ where: { business_id: businessId, provider: 'gcal' } });
  return token ? { kind: 'workspace', token } : null;
}

/**
 * 초안 만들기. 같은 draftKey 로 다시 부르면 같은 초안을 돌려준다(두 번 눌러도 구글 일정 1개).
 * @returns {{ok:true, data:{draft_id, meet_url}} | {ok:false, code, http}}
 */
async function create({ businessId, userId, draftKey, title, startAt, endAt, prefer = null }) {
  const dk = String(draftKey || '').trim();
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(dk)) return { ok: false, code: 'invalid_draft_key', http: 400 };
  const key = keyOf(businessId, userId, dk);
  const prev = await store.get(KIND, key);
  if (prev && prev.payload && !prev.payload.consumed && Date.now() < Number(prev.payload.stale_at || 0)) {
    return { ok: true, data: { draft_id: prev.payload.draft_id, meet_url: prev.payload.meet_url } };
  }
  const source = await calendarSync.resolveMeetSource({ businessId, userId, prefer });
  if (!source.kind) return { ok: false, code: source.reason, http: 400 };
  let sd = startAt ? new Date(startAt) : null;
  let ed = endAt ? new Date(endAt) : null;
  if (!sd || isNaN(sd.getTime())) sd = new Date(Date.now() + 60 * 60 * 1000);
  if (!ed || isNaN(ed.getTime()) || ed <= sd) ed = new Date(sd.getTime() + 60 * 60 * 1000);
  const t = String(title || '').trim().slice(0, 200);
  let meeting;
  try {
    meeting = await calendarSync.createMeeting(source, { title: t || null, summary: t || null, startAt: sd, endAt: ed });
  } catch (e) {
    console.error('[meetDraft.create]', e.message);
    await calendarSync.recordMeetError(source, e);
    return { ok: false, code: 'gcal_meeting_create_failed', http: 502 };
  }
  if (!meeting?.meetUrl || !meeting.id) return { ok: false, code: 'gcal_meeting_create_failed', http: 502 };
  const payload = {
    draft_id: crypto.randomBytes(12).toString('hex'),
    business_id: businessId, user_id: userId,
    source_kind: source.kind, conn_id: source.kind === 'personal' ? source.conn.id : null,
    gcal_event_id: meeting.id, calendar_id: meeting.calendarId || 'primary',
    meet_url: meeting.meetUrl, stale_at: Date.now() + STALE_MS, consumed: false,
  };
  await store.set(KIND, key, payload, ROW_TTL_MS);
  return { ok: true, data: { draft_id: payload.draft_id, meet_url: payload.meet_url } };
}

async function findByDraftId(businessId, userId, draftId) {
  const id = String(draftId || '').trim();
  if (!/^[a-f0-9]{24}$/.test(id)) return null;
  const rows = await model().findAll({
    where: { kind: KIND, token_key: { [Op.like]: `${businessId}:${userId}:%` } },
  });
  return rows.find((r) => r.payload && r.payload.draft_id === id) || null;
}

async function removeGoogle(row) {
  const p = row.payload || {};
  await calendarSync.removeAt(linkShapeOf(p), p.business_id);
}

/** 초안 지우기 — 본인·같은 워크스페이스만. 구글 일정도 지운다(실패하면 청소가 다시). */
async function discard({ businessId, userId, draftId }) {
  const row = await findByDraftId(businessId, userId, draftId);
  if (!row) return { ok: false, code: 'meet_draft_not_found', http: 404 };
  if (row.payload?.consumed) return { ok: true, data: { removed: false } };
  try {
    await removeGoogle(row);
    await row.destroy();
    return { ok: true, data: { removed: true } };
  } catch (e) {
    console.warn('[meetDraft.discard]', e.message);
    await row.update({ payload: { ...row.payload, stale_at: 0 } }).catch(() => {});   // 청소가 다시 한다
    return { ok: true, data: { removed: false } };
  }
}

/**
 * 저장 때 소비 — 본인·같은 워크스페이스·미만료·1회. 성공하면 { source, gcalEventId, meetUrl }.
 *   ★ 행 삭제가 곧 소비다(store.consume — 원자). 동시에 두 번 저장해도 한 번만 통과해 두 일정이 같은 회의를 갖지 않는다.
 *     소비된 초안은 행이 없으니 30분 청소도 그 구글 일정을 지우지 않는다(일정이 가진다).
 */
async function consume({ businessId, userId, draftId }) {
  const row = await findByDraftId(businessId, userId, draftId);
  if (!row) return { ok: false, code: 'meet_draft_not_found' };
  const p = row.payload || {};
  if (p.consumed) return { ok: false, code: 'meet_draft_used' };
  if (Date.now() >= Number(p.stale_at || 0)) return { ok: false, code: 'meet_draft_expired' };
  // 원자 1회 — 행을 지운 쪽만 이긴다(store.consume 과 같은 판단: DB 한 문장).
  const n = await store.consume(KIND, row.token_key);
  if (n !== 1) return { ok: false, code: 'meet_draft_used' };
  const source = await sourceOf(p, businessId);
  if (!source) {
    // 연동이 사라졌다 — 구글 일정은 지울 수 없으니(토큰 없음) 링크만 버린다.
    return { ok: false, code: 'gcal_not_connected' };
  }
  return { ok: true, source, gcalEventId: p.gcal_event_id, meetUrl: p.meet_url, row: p };
}

/** 소비에 실패했거나 나만 보기 저장처럼 거절할 때 — 남은 초안을 정리한다. */
async function discardQuietly(businessId, userId, draftId) {
  try { await discard({ businessId, userId, draftId }); } catch (e) { console.warn('[meetDraft.discardQuietly]', e.message); }
}

/** 청소 — 2시간 지난 초안의 구글 일정을 지운다. 실패하면 행을 남겨 다음 회차에 다시. */
async function sweepStale({ limit = 50 } = {}) {
  const rows = await model().findAll({ where: { kind: KIND }, limit: 500 });
  let removed = 0; let failed = 0;
  for (const row of rows.filter((r) => Date.now() >= Number(r.payload?.stale_at || 0)).slice(0, limit)) {
    try { await removeGoogle(row); await row.destroy(); removed++; }
    catch (e) { failed++; console.warn('[meetDraft.sweep]', e.message); }
  }
  return { removed, failed };
}

// 30분마다 — 버려진 초안의 구글 일정 지우기.
// cronalive-exempt: 지운 워크스페이스의 초안도 구글 쪽 임시 일정은 지워야 한다(남기면 구글 캘린더에 고아 회의). 행 수명 26시간.
function initMeetDraftCron() {
  const cron = require('node-cron');
  cron.schedule('*/30 * * * *', () => {
    sweepStale().then((r) => { if (r.removed || r.failed) console.log('[meetDraftCron]', r); })
      .catch((e) => console.warn('[meetDraftCron]', e.message));
  });
}

module.exports = { initMeetDraftCron, create, discard, consume, discardQuietly, sweepStale, STALE_MS };
