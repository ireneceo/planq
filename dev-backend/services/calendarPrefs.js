// 새 일정 기본 등록처 — (사람 × 워크스페이스) 설정 · 생성 때 공개 범위 판정 · «구글에 올라갔나» 보고.
//   설계 docs/CALENDAR_DEFAULT_DEST_DESIGN.md (Fable DESIGN-FIX 14건 반영).
//
//   ★ 이 값은 **새로 만들 때만** 읽는다(Fable 9) — update_event·회차 분리·예약·업무→일정·채팅 화상 미팅은 읽지 않는다.
//   ★ 바꾸는 문은 화면 PUT 하나(Fable 10) — AI 도구·Cue 허용목록에 넣지 않는다.
//   ★ NULL(안 정함) = 지금 동작 그대로(Fable Q1=B): 화면 팀·체크 둘 다 · AI 나만.
const { BusinessMember, CalendarEventGcalLink, BusinessCloudToken } = require('../models');

const VIS = new Set(['team', 'private']);
const BUILTIN = {
  screen: { visibility: 'team', gcal_workspace: true, gcal_personal: true },
  ai: { visibility: 'private', gcal_workspace: true, gcal_personal: true },
};

/** 저장 값 정규화. 모양이 틀리면 throw('invalid_calendar_prefs'). private 이면 팀 구글 체크는 false(Fable 11 — #126). */
function normalize(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('invalid_calendar_prefs');
  if (!VIS.has(input.visibility)) throw new Error('invalid_calendar_prefs');
  for (const k of ['gcal_workspace', 'gcal_personal']) {
    if (input[k] !== undefined && typeof input[k] !== 'boolean') throw new Error('invalid_calendar_prefs');
  }
  const visibility = input.visibility;
  return {
    v: 1,
    visibility,
    gcal_workspace: visibility === 'private' ? false : input.gcal_workspace !== false,
    gcal_personal: input.gcal_personal !== false,
  };
}

/** 저장된 값 읽기(모양이 깨졌으면 null — 안 정함으로 본다). */
function parseStored(raw) {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return null; } }
  if (!v) return null;
  try { return normalize(v); } catch { return null; }
}

async function storedFor(userId, businessId) {
  if (!userId || !businessId) return null;
  const bm = await BusinessMember.findOne({ where: { user_id: userId, business_id: businessId, removed_at: null }, attributes: ['id', 'calendar_prefs'] });
  return bm ? parseStored(bm.calendar_prefs) : null;
}

/** 이 사람이 이 입구(screen|ai)에서 새 일정을 만들 때 쓸 값. is_default = 안 정함. */
async function effective(userId, businessId, entry = 'screen') {
  const s = await storedFor(userId, businessId);
  if (s) return { visibility: s.visibility, gcal_workspace: s.gcal_workspace, gcal_personal: s.gcal_personal, is_default: false };
  return { ...BUILTIN[entry === 'ai' ? 'ai' : 'screen'], is_default: true };
}

/**
 * AI create_event 의 공개 범위 — **한 곳**(Fable 1·2). 미리보기·실행·Cue 카드가 이 값만 읽는다.
 *   requested 가 있으면(이번에 사용자가 말함) 그대로 → user_request. 없으면 설정 → user_default, 설정 없으면 builtin(나만).
 * @returns {Promise<{visibility:'team'|'private', source:'user_request'|'user_default'|'builtin', gcal_workspace:boolean, gcal_personal:boolean}>}
 */
async function resolveCreateVisibility(userId, businessId, requested) {
  const eff = await effective(userId, businessId, 'ai');
  const defSource = eff.is_default ? 'builtin' : 'user_default';
  // 기본이 «나만» 이면 저장된 팀 구글 false 는 사람이 고른 값이 아니라 정규화 값(#126)이다 — 팀으로 풀리면 켠 것으로 읽는다(Fable 완료 검증 2).
  const teamGcal = eff.visibility === 'private' ? true : eff.gcal_workspace;
  const visibility = VIS.has(requested) ? requested : eff.visibility;
  // Cue 카드는 기본값을 미리 박아 실행하므로, 말한 값이 기본과 같으면 출처는 기본이다(Fable 완료 검증 비차단 1).
  const source = VIS.has(requested) && requested !== eff.visibility ? 'user_request' : defSource;
  return { visibility, source, gcal_workspace: visibility === 'private' ? false : teamGcal, gcal_personal: eff.gcal_personal };
}

/**
 * 일정이 구글 어디에 올라갔는지 — reconcile 뒤 **링크 행**에서 만든다(Fable 3 — Meet 경로는 updated 로 잡혀 out.added 로는 못 센다).
 *   고정 코드만 싣는다(Fable 4): 오류 원문·계정 이메일·팀 토큰 상태는 싣지 않는다.
 * @param event 저장된 일정 행(created_by·vlevel·visibility·gcal_sync_*)
 * @param syncOut reconcile 결과({errors:[{target}]}) 또는 null(reconcile 자체 실패)
 */
async function gcalReport(event, businessId, syncOut) {
  const gcal = require('./google_calendar');
  const personalCalendar = require('./personalCalendar');
  const calendarSync = require('./calendarSync');
  const links = await CalendarEventGcalLink.findAll({ where: { event_id: event.id }, attributes: ['target'] });
  const failed = syncOut ? [...new Set((syncOut.errors || []).map((e) => e.target).filter(Boolean))].sort() : ['unknown'];
  // 링크가 있어도 이번에 실패한 목적지(수정 실패 — 구글은 옛 내용)는 «올라감» 이 아니다(Fable 완료 검증 3).
  const synced = [...new Set(links.map((l) => l.target))].filter((t) => !failed.includes(t)).sort();
  if (synced.length) return { synced_to: synced, failed_targets: failed, not_synced_reason: null };
  if (failed.length) return { synced_to: [], failed_targets: failed, not_synced_reason: 'push_failed' };

  const isPrivate = gcal.isPrivateForGcal(event);
  const wantTeam = !isPrivate && calendarSync.wantsWorkspace(event);
  const wantMine = calendarSync.wantsPersonal(event);
  if (!wantTeam && !wantMine) return { synced_to: [], failed_targets: [], not_synced_reason: 'sync_off' };

  // 왜 못 갔나 — 원하는 목적지들의 상태 중 가장 앞선 이유 하나
  const reasons = [];
  if (wantMine) {
    const conn = await calendarSync.pickPersonalConn(event.created_by, businessId);
    if (!conn) reasons.push(isPrivate ? 'private_no_personal_connection' : 'no_connection');
    else if (conn.sync_enabled === false) reasons.push('sync_disabled');
    else if (!personalCalendar.hasCalendarWrite(conn)) reasons.push('scope_missing');
  }
  if (wantTeam) {
    const token = await BusinessCloudToken.findOne({ where: { business_id: businessId, provider: 'gcal' }, attributes: ['id', 'scope', 'sync_enabled'] });
    if (!token) reasons.push('no_connection');
    else if (token.sync_enabled === false) reasons.push('sync_disabled');
    else if (!gcal.hasWriteScope(token.scope)) reasons.push('scope_missing');
  }
  const order = ['private_no_personal_connection', 'scope_missing', 'sync_disabled', 'no_connection'];
  const reason = order.find((r) => reasons.includes(r)) || 'no_connection';
  return { synced_to: [], failed_targets: [], not_synced_reason: reason };
}

module.exports = { normalize, parseStored, effective, resolveCreateVisibility, gcalReport, BUILTIN };
