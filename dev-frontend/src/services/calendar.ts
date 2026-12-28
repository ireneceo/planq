import { staffFetch } from './staffFetch';
import { apiFetch } from '../contexts/AuthContext';
import type { CalendarEvent, CalendarEventMaterial, AttendeeResponse } from '../pages/QCalendar/types';

// 업무 목록 (캘린더 통합용) — by-business 엔드포인트 재사용
export async function listTasksForCalendar(bizId: number): Promise<Array<{
  id: number; business_id: number; project_id: number | null; title: string;
  description: string | null; status: string; assignee_id: number | null;
  start_date: string | null; due_date: string | null; progress_percent: number;
  assignee?: { id: number; name: string } | null;
  Project?: { id: number; name: string; color?: string | null } | null;
}>> {
  const res = await apiFetch(`/api/tasks/by-business/${bizId}`);
  return handle(res);
}

async function handle<T>(res: Response): Promise<T> {
  const json = await res.json().catch(() => null) as { success?: boolean; data?: T; message?: string; request_id?: string } | null;
  if (!res.ok || !json?.success) {
    // 상태와 요청 번호를 같이 싣는다 — 화면이 «왜» 와 «무엇을 알려 주면 되는지» 를 말할 수 있게 (mapApiError)
    const err = new Error(json?.message || `HTTP ${res.status}`) as Error & { status?: number; requestId?: string };
    err.status = res.status;
    if (json?.request_id) err.requestId = json.request_id;
    throw err;
  }
  return json.data as T;
}

export interface RangeQuery {
  start: string;           // ISO
  end: string;             // ISO
  project_id?: number;
  scope?: 'all' | 'mine' | 'tasks' | 'events';
}

export async function listEvents(bizId: number, q: RangeQuery): Promise<CalendarEvent[]> {
  const qs = new URLSearchParams({ start: q.start, end: q.end });
  if (q.project_id != null) qs.set('project_id', String(q.project_id));
  if (q.scope) qs.set('scope', q.scope);
  const res = await apiFetch(`/api/calendar/by-business/${bizId}?${qs.toString()}`);
  return handle<CalendarEvent[]>(res);
}

export async function createEvent(bizId: number, payload: Partial<CalendarEvent> & { attendees?: Array<{ user_id?: number; client_id?: number }> }): Promise<CalendarEvent> {
  const res = await apiFetch(`/api/calendar/by-business/${bizId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handle<CalendarEvent>(res);
}

// N+63 P2a — scope option. master event (rrule) 의 시간/title 변경 시:
//   scope='single' + recurrence_id (YYYY-MM-DD): 이 회차만 (child exception 생성)
//   scope='future' + from_date: 이 날짜 이후 모두 (master split)
//   scope='all' (default): 모든 회차 (기존 동작)
export async function updateEvent(
  bizId: number,
  id: number,
  patch: Partial<CalendarEvent> & { recurrence_id?: string | null; from_date?: string | null },
  scope: 'single' | 'future' | 'all' = 'all',
): Promise<CalendarEvent> {
  const qs = scope !== 'all' ? `?scope=${scope}` : '';
  const res = await apiFetch(`/api/calendar/by-business/${bizId}/${id}${qs}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return handle<CalendarEvent>(res);
}

export async function deleteEvent(
  bizId: number,
  id: number,
  scope: 'single' | 'future' | 'all' = 'all',
  recurrenceId?: string,
  notify?: { client_mail: true; confirmed: Array<{ client_id: number; email: string }> },
): Promise<{ client_invite?: ClientInviteResult } | null> {
  const qs = scope !== 'all'
    ? `?scope=${scope}&recurrence_id=${encodeURIComponent(recurrenceId || '')}`
    : '';
  // notify — 초대 메일을 받았던 고객에게 취소 안내(삭제 확인 줄에서 고른 때만 · 서버가 같은 주소인지 다시 본다)
  const res = await apiFetch(`/api/calendar/by-business/${bizId}/${id}${qs}`, {
    method: 'DELETE', ...(notify ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ notify }) } : {}),
  });
  return handle<{ client_invite?: ClientInviteResult } | null>(res);
}

// 사이클 N+13 — Daily.co 완전 교체, Google Meet (Google Calendar API) 채택.
// gcal_configured  서버 .env 에 Google OAuth credentials 있는지 (전역)
// gcal_connected   해당 워크스페이스가 Google Calendar OAuth 완료했는지
export async function getVideoStatus(bizId?: number): Promise<{
  gcal_configured: boolean;
  /** 팀 축 — 팀 캘린더 동기화·"구글 캘린더로 보내기" 는 워크스페이스 연동에서만 가능하다.
   *  아래 gcal_* 는 Meet 축(개인 연동 포함)으로 의미가 넓으므로, 팀 기능은 반드시 이 값을 봐야 한다. */
  workspace_connected: boolean;
  workspace_can_write: boolean;
  workspace_account_email: string | null;
  /** 팀 연결이 올리는 캘린더 이름 — null = 기본 캘린더. */
  workspace_calendar_summary?: string | null;
  /** 개인 축 — 본인 Google 계정 연동. 배너가 "누구의 연동을 고쳐야 하는지" 를 가리키는 근거.
   *  워크스페이스 연동은 오너만 할 수 있으므로, 직원에게는 이 축만이 실행 가능한 경로다. */
  personal_connected: boolean;
  personal_can_write: boolean;
  /** 일정 추가 창이 «어디로 올라가는지» 를 적는다 — 개인 연결 계정·캘린더 이름(null = 기본 캘린더). */
  personal_account_email?: string | null;
  personal_calendar_summary?: string | null;
  /** Meet 축 — 워크스페이스 **또는** 개인 연동 중 하나라도 연결/발급 가능하면 true. */
  gcal_connected: boolean;
  /** #242 — 토큰이 있어도 캘린더 쓰기 권한이 없을 수 있다. Meet UI 는 이 값으로 게이트한다. */
  gcal_can_write: boolean;
  /** 회의가 실제로 만들어질 계정의 종류 — 'personal' 이면 본인 구글 계정으로 개설된다. */
  meet_source: 'personal' | 'workspace' | null;
  account_email: string | null;
  /** ── 동기화 상태 (#242) — 배너가 상태를 말하고 행동으로 잇는다. 새 라우트를 만들지 않고 여기에 얹었다. */
  workspace_needs_reconnect: boolean;
  workspace_last_error_at: string | null;
  /** 팀 연동은 오너만 고칠 수 있다 — 아니면 배너가 "오너가 해야 한다" 로 말을 바꾼다. */
  can_reconnect_workspace: boolean;
  /** 폴링 주기(초). "최대 N분 내 반영" 문구가 이 값을 쓴다 — 코드와 문구가 갈라지지 않게. */
  poll_interval_seconds: number;
  /** 마지막 **확인** 시각. 마지막 반영이 아니다 — 건강해도 반영은 며칠 없을 수 있다. */
  last_checked_at: string | null;
  last_reverse_sync_at: string | null;
}> {
  const qs = bizId ? `?business_id=${bizId}` : '';
  const res = await staffFetch(bizId, `/api/calendar/video/status${qs}`);
  return handle(res);
}

/** 구글 변경분을 지금 당겨온다. 화면 진입·복귀 시 자동 호출(사용자가 눌러야 최신인 것은 떠넘기기다). */
export async function syncCalendarNow(bizId: number): Promise<{
  sources: number; applied: number; skipped: number; busy: number; errors: number;
  excluded: Array<{ kind: string; id: number; businessId: number; reason: string }>;
}> {
  const res = await staffFetch(bizId, `/api/calendar/sync-now/${bizId}`, { method: 'POST' });
  return handle(res);
}

export interface GcalOrphan {
  gcal_event_id: string;
  title: string;
  start: string | null;
  html_link: string | null;
  /** 인스턴스 표식이 없는 옛 사본 — 일괄 삭제 금지, 건별 선택만 허용한다. */
  legacy: boolean;
}

/** 구글에 남은 PlanQ 고아 사본 목록 (오너 전용). */
export async function listGcalOrphans(bizId: number): Promise<{
  supported: boolean; reason: string | null; scanned: number; orphans: GcalOrphan[]; max_per_call: number;
}> {
  const res = await apiFetch(`/api/calendar/gcal-orphans/${bizId}`);
  return handle(res);
}

/** 선택된 고아 사본만 구글에서 삭제 (오너 전용). */
export async function cleanupGcalOrphans(bizId: number, ids: string[]): Promise<{
  deleted: number; skipped: number; failed: number;
}> {
  const res = await apiFetch(`/api/calendar/gcal-orphans/${bizId}/cleanup`, {
    method: 'POST', body: JSON.stringify({ gcal_event_ids: ids }),
  });
  return handle(res);
}

/** 재연결 직후 — 권한이 죽어 있던 기간의 일정을 팀 캘린더로 올려보낸다 (오너 전용). */
export async function backfillWorkspaceCalendar(bizId: number): Promise<{
  eligible: number; pushed: number; failed: number; remaining: number; skipped: string | null;
}> {
  const res = await apiFetch(`/api/calendar/workspace-backfill/${bizId}`, { method: 'POST' });
  return handle(res);
}

export async function createMeetingRoom(bizId: number, eventId: number): Promise<CalendarEvent> {
  const res = await apiFetch(`/api/calendar/by-business/${bizId}/${eventId}/meeting`, { method: 'POST' });
  return handle<CalendarEvent>(res);
}

export async function respondAttendee(
  bizId: number, eventId: number, attendeeId: number, response: AttendeeResponse,
): Promise<void> {
  const res = await apiFetch(`/api/calendar/by-business/${bizId}/${eventId}/attendees/${attendeeId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ response }),
  });
  await handle<unknown>(res);
}

// 미팅자료(#411) — 붙이기·떼기·참석자에게 알리기. 붙일 수 있는가는 서버 한 곳(services/eventAttachments)이 정한다.
export async function addEventMaterials(bizId: number, eventId: number, attachments: Array<{ file_id?: number; post_id?: number }>): Promise<{ added: number; attachments: CalendarEventMaterial[] }> {
  const res = await apiFetch(`/api/calendar/by-business/${bizId}/${eventId}/attachments`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ attachments }),
  });
  return handle<{ added: number; attachments: CalendarEventMaterial[] }>(res);
}

export async function removeEventMaterial(bizId: number, eventId: number, attId: number): Promise<{ attachments: CalendarEventMaterial[] }> {
  const res = await apiFetch(`/api/calendar/by-business/${bizId}/${eventId}/attachments/${attId}`, { method: 'DELETE' });
  return handle<{ attachments: CalendarEventMaterial[] }>(res);
}

/** dry=true 면 보내지 않고 받을 사람만 돌려준다 — 묻는 문구와 실제 대상이 같은 함수에서 나온다. */
export async function notifyEventMaterials(bizId: number, eventId: number, dry: boolean): Promise<{ count?: number; names?: string[]; notified?: number }> {
  const res = await apiFetch(`/api/calendar/by-business/${bizId}/${eventId}/notify-materials`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dry }),
  });
  return handle<{ count?: number; names?: string[]; notified?: number }>(res);
}

// 일정 «위치» 칸 장소 자동완성 (2026-10-29 · 서버 프록시 /api/places — 카카오 로컬 · 11-23 해외는 구글 Places, 서버가 고른다)
//   opts.session = 구글 세션 토큰(한 번 고를 때까지 같은 값) · opts.lang = 결과 언어 · opts.near = «내 주변» 버튼으로 받은 위치(그때만)
//   disabled = 서버에 키 없음(세션 동안 다시 묻지 않는다) · degraded = 잠깐 못 씀(잠시 뒤 다시)
export interface PlaceSuggestion { id: string; name: string; road_address: string; address: string; provider: string; distance_m?: number | null }
export async function searchPlaces(q: string, signal?: AbortSignal, opts: { session?: string; lang?: string; near?: { lat: number; lng: number } | null } = {}): Promise<{ data: PlaceSuggestion[]; disabled?: boolean; degraded?: boolean }> {
  const qs = new URLSearchParams({ q });
  if (opts.session) qs.set('st', opts.session);
  if (opts.lang) qs.set('lang', opts.lang);
  if (opts.near) qs.set('near', `${opts.near.lat.toFixed(3)},${opts.near.lng.toFixed(3)}`);
  const res = await apiFetch(`/api/places/search?${qs.toString()}`, { signal });
  const json = await res.json().catch(() => null) as { success?: boolean; data?: PlaceSuggestion[]; disabled?: boolean; degraded?: boolean } | null;
  if (!res.ok || !json?.success) return { data: [], degraded: true };
  return { data: Array.isArray(json.data) ? json.data : [], disabled: json.disabled, degraded: json.degraded };
}

// 일정 Meet 링크 초안·고객 초대 미리보기 (2026-12-14 · docs/CALENDAR_INVITE_DESIGN.md)
//   초안 = 저장 전에 만든 Meet 링크. 서버가 구글 일정 id 를 기억하고 화면은 draft_id 만 들고 있다가 저장 때 넘긴다.
export async function createMeetDraft(bizId: number, body: { draft_key: string; title?: string; start_at?: string; end_at?: string }): Promise<{ draft_id: string; meet_url: string }> {
  const res = await apiFetch(`/api/calendar/invite/${bizId}/meeting-draft`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return handle<{ draft_id: string; meet_url: string }>(res);
}
export async function discardMeetDraft(bizId: number, draftId: string): Promise<void> {
  const res = await apiFetch(`/api/calendar/invite/${bizId}/meeting-draft/${encodeURIComponent(draftId)}`, { method: 'DELETE', keepalive: true });
  await handle<unknown>(res);
}
// 채팅 «+ 화상 미팅» (2026-12-14 · docs/CHAT_MEETING_DESIGN.md) — Meet + 일정 + 방에 카드 한 번에.
export interface ChatMeetingSource { available: boolean; account_email: string | null; calendar_summary?: string | null }
export interface ChatMeetingOptions {
  sources: { workspace: ChatMeetingSource; personal: ChatMeetingSource; scope_missing: boolean };
  customer_room: boolean; room_title: string; project: { id: number; name: string } | null;
}
export async function getChatMeetingOptions(bizId: number, conversationId: number): Promise<ChatMeetingOptions> {
  const res = await apiFetch(`/api/calendar/invite/${bizId}/chat-meeting/options?conversation_id=${conversationId}`);
  return handle<ChatMeetingOptions>(res);
}
export interface ChatMeetingResult { event_id: number; message: { id: number; conversation_id: number } | null; meet_url: string | null; meet_source: 'workspace' | 'personal'; chat_posted: boolean }
export async function createChatMeeting(bizId: number, body: {
  conversation_id: number; request_key: string; title: string; start_at: string | null; duration_min: number;
  meet_source?: 'workspace' | 'personal'; customer_ack?: boolean;
}): Promise<ChatMeetingResult> {
  const res = await apiFetch(`/api/calendar/invite/${bizId}/chat-meeting`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return handle<ChatMeetingResult>(res);
}
export interface InvitePreviewClient { client_id: number; name: string; email: string | null; via: string | null; reason: string | null }
export interface InvitePreview { clients: InvitePreviewClient[]; room: { id: number; name: string | null } | null }
export async function previewEventInvite(bizId: number, body: { client_ids: number[]; project_id: number | null }): Promise<InvitePreview> {
  const res = await apiFetch(`/api/calendar/invite/${bizId}/preview`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return handle<InvitePreview>(res);
}
/** 저장·삭제 응답의 고객 발송 결과(services/eventClientInvite). */
export interface ClientInviteResult { mail: { sent: number; skipped: Array<{ client_id: number; reason: string }> }; chat: { posted: boolean; reason?: string } | null }

/** 새 일정 기본 등록처 — 이 워크스페이스에서 내 것(docs/CALENDAR_DEFAULT_DEST_DESIGN.md). is_default = 아직 안 정함(화면 기본 = 팀·둘 다). */
export interface CalendarPrefs {
  visibility: 'team' | 'private';
  gcal_workspace: boolean;
  gcal_personal: boolean;
  is_default: boolean;
}
export async function getCalendarPrefs(bizId: number): Promise<CalendarPrefs> {
  const res = await apiFetch(`/api/calendar/by-business/${bizId}/prefs`);
  return handle<CalendarPrefs>(res);
}
export async function putCalendarPrefs(bizId: number, body: Omit<CalendarPrefs, 'is_default'>): Promise<CalendarPrefs> {
  const res = await apiFetch(`/api/calendar/by-business/${bizId}/prefs`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return handle<CalendarPrefs>(res);
}

/** 일정 저장 응답의 구글 반영 결과(서버 services/calendarPrefs.gcalReport — 고정 코드만). */
export interface GcalSyncResult {
  synced_to: Array<'workspace' | 'personal'>;
  failed_targets: string[];
  not_synced_reason: null | 'push_failed' | 'sync_off' | 'private_no_personal_connection' | 'no_connection' | 'scope_missing' | 'sync_disabled';
}
