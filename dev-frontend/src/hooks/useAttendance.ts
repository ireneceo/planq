// 오늘의 출퇴근 상태 — 사이드바 위젯·모바일 카드·근태 페이지가 **같은 한 벌**을 쓴다 (#208).
//
// 세 표면이 각자 fetch 하면 한 곳에서 출근을 눌렀을 때 나머지가 옛 상태로 남는다.
// 그래서 액션 후 window CustomEvent 로 같은 탭의 다른 표면을 깨우고(§10 (e)),
// socket 으로 다른 기기·다른 사람의 변경을 받고(§10 (b)(c)), 복귀 시 다시 읽는다(§10 (d)).
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../contexts/AuthContext';
import { joinRoom, leaveRoom, onSocket } from '../services/socket';
import { useVisibilityRefresh } from './useVisibilityRefresh';
import { hadRecentInput } from '../utils/recentInput';

export type AttendanceState = 'working' | 'on_break' | 'done' | null;

export interface AttendanceDay {
  id: number;
  user_id: number;
  work_date: string;
  state: Exclude<AttendanceState, null>;
  clock_in_at: string | null;
  clock_out_at: string | null;
  break_started_at: string | null;
  work_sec: number;
  break_sec: number;
  auto_closed: boolean;
  /** 자동 마감 시각을 본인이 «맞아요» 했거나 고쳤다 */
  close_confirmed?: boolean;
  admin_fixed: boolean;
  note: string | null;
  /** 그날 가장 최근 «본인 수정» 요청(거둔 것 제외) — docs/ATTENDANCE_CHECKIN_PROMPT_DESIGN.md §5 */
  self_fix?: SelfFix | null;
  /** 고정 근무 지각·조퇴·미출근 판정 — 유연 근무면 null (docs/ATTENDANCE_FIXED_SCHEDULE_DESIGN.md §3.4) */
  punct?: Punct | null;
  /** 사무실 네트워크 판정(docs/ATTENDANCE_OFFICE_NETWORK_DESIGN.md) — null = 판정 안 함. 모르는 값은 그대로 보인다 */
  place?: 'office' | 'outside' | 'unknown' | string | null;
  place_reason?: 'remote' | 'field' | 'trip' | string | null;
  place_reason_due?: boolean;
  /** 서버가 정한 «사유 고르기가 필요한가» — 화면은 다시 계산하지 않는다 */
  place_reason_needed?: boolean;
}
/** /today 의 사무실 네트워크 상태 — notice = 직원 1회 안내를 띄울 때 */
export interface OfficeToday { mode: 'off' | 'mark' | 'reason' | string; exempt?: boolean; notice: boolean; arrival?: boolean }

/** 서버 services/attendancePunctuality.judgeOne 모양. 값 이름은 화면이 모르면 그대로 보인다(status-values 규약). */
export interface Punct {
  applicable: boolean;
  why?: string;
  expected_in?: string; expected_out?: string; grace_min?: number;
  in_status?: 'on_time' | 'late' | 'not_yet' | 'missing' | 'no_show' | string | null;
  out_status?: 'ok' | 'early' | 'open' | 'unverified' | string | null;
  late_min?: number; early_min?: number;
  excused?: boolean; reason?: string | null; excuse_note?: string | null;
  flags?: { self_fix_unconfirmed?: boolean; self_fix_pending?: boolean; midnight_tail?: boolean };
}
/** /today 의 내 오늘 기준 시각 — 유연이면 null */
export interface TodaySchedule { mode: 'fixed'; source: string; expected_in: string | null; expected_out: string | null; grace_min: number; day_off: boolean }

export type SelfFixStatus = 'applied' | 'pending' | 'confirmed' | 'approved' | 'rejected' | 'withdrawn';
export interface SelfFix {
  request_id: number;
  status: SelfFixStatus | string;
  origin: 'prompt_in' | 'prompt_out' | 'manual' | string;
  before: { clock_in_at: string | null; clock_out_at: string | null; work_total_sec: number } | null;
  events: { kind: string; at: string }[];
  reason: string | null;
  decided_by_name: string | null;
  decided_at: string | null;
  decide_note: string | null;
}

/** 서버가 판정한 «출근하셨어요?» — 화면은 조건을 다시 계산하지 않는다 */
export interface CheckInPrompt { kind: 'check_in'; proposed_at: string; first_seen_at: string | null; at_office?: boolean }
/** 어제(가장 최근 근무일) 자동 마감 확인 */
export interface CloseCheck { day_id: number; work_date: string; clock_out_at: string | null }
/** 지금 묻는가·왜 안 묻는가 — 서버 services/attendancePrompt.promptFor 가 정한 값 그대로(화면은 다시 계산하지 않는다). */
export type PromptStatusState = 'asking' | 'off' | 'snoozed' | 'not_today' | 'checked_in' | 'day_off' | 'leave' | 'before' | 'after' | 'error';
export interface PromptStatus { state: PromptStatusState; from?: string; until?: string | null }

/** 시스템이 대신 상태를 바꿨을 때 화면에 알릴 재료 (#208) */
export interface AutoNotice { source: 'auto_focus' | 'auto_office' | string; at: string; can_undo: boolean; first_seen_at?: string }

export const ATTENDANCE_REFRESH_EVENT = 'attendance:refresh';

export function useAttendance(businessId: number | null) {
  const [day, setDay] = useState<AttendanceDay | null>(null);
  const [state, setState] = useState<AttendanceState>(null);
  const [autoNotice, setAutoNotice] = useState<AutoNotice | null>(null);
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [prompt, setPrompt] = useState<CheckInPrompt | null>(null);
  // «사무실에서 앱을 열면 자동 출근» 을 켰는데 아직 손을 안 댔다 — 묻는 창(AttendancePromptHost)이 첫 손길에 다시 읽는다
  const [autoOfficeWaiting, setAutoOfficeWaiting] = useState(false);
  const [closeCheck, setCloseCheck] = useState<CloseCheck | null>(null);
  const [promptStatus, setPromptStatus] = useState<PromptStatus | null>(null);
  const [fixApproval, setFixApproval] = useState(false);
  const [schedule, setSchedule] = useState<TodaySchedule | null>(null);
  const [todayPunct, setTodayPunct] = useState<Punct | null>(null);
  const [office, setOffice] = useState<OfficeToday | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  // 초 카운터의 기준점 — 서버에서 받은 값과 그 시각. 매초 state 를 갱신하지 않고
  // 화면이 tick 마다 이 기준에서 다시 계산한다(FocusWidget 이 같은 이유로 쓰는 방식).
  const baseRef = useRef<{ work: number; brk: number; at: number } | null>(null);
  const [, setTick] = useState(0);

  const load = useCallback(async () => {
    if (!businessId) { setLoading(false); return; }
    try {
      // 보이는 상태로 부를 때만 visible=1 — 서버가 «그날 첫 진입» 을 남긴다(숨은 탭의 소켓 재조회는 진입이 아니다).
      const visible = typeof document !== 'undefined' && document.visibilityState === 'visible' ? `&visible=1${hadRecentInput() ? '&active=1' : ''}` : '';
      const r = await apiFetch(`/api/attendance/today?business_id=${businessId}${visible}`);
      // ★ apiFetch 는 실패해도 throw 하지 않는다 — res.ok 를 직접 본다.
      if (!r.ok) return;
      const j = await r.json();
      if (!j.success) return;
      setDay(j.data?.day || null);
      setState(j.data?.state || null);
      setAutoNotice(j.data?.auto_notice || null);
      setPrompt(j.data?.prompt || null);
      setAutoOfficeWaiting(!!j.data?.auto_office_waiting);
      setCloseCheck(j.data?.close_check || null);
      setPromptStatus(j.data?.prompt_status || null);
      setFixApproval(!!j.data?.fix_approval);
      setSchedule(j.data?.schedule || null);
      setTodayPunct(j.data?.punct || null);
      setOffice(j.data?.office || null);
      baseRef.current = j.data?.day
        ? { work: j.data.day.work_sec, brk: j.data.day.break_sec, at: Date.now() }
        : null;
    } catch { /* 네트워크 끊김 — 다음 복귀·소켓 이벤트에서 다시 읽는다 */ }
    finally { setLoading(false); }
  }, [businessId]);

  useEffect(() => { void load(); }, [load]);

  // 근태 상태를 카드 안의 업무 위젯이 알아야 한다(멈춤 사유를 "휴게" 로 적기 위해).
  //   훅을 한 벌 더 띄우는 대신 상태만 흘린다 — 소켓·요청이 늘지 않는다.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('attendance:state', { detail: { state } }));
  }, [state]);

  // 다른 사람·다른 기기의 변경
  useEffect(() => {
    if (!businessId) return;
    const room = `business:${businessId}`;
    joinRoom(room);
    const off = onSocket('attendance:updated', () => { void load(); });
    // 본인 수정 요청·묻기 답(내 다른 기기 포함) — 개인 방 신호. 묻는 창이 다른 기기에서 답하면 여기서도 닫힌다.
    const offFix = onSocket('attendance:fix_updated', () => { void load(); });
    // 근무 일정 변경(워크스페이스 방)·사유/인정(개인 방) — 오늘 기준 시각·판정을 다시 읽는다
    const offSched = onSocket('attendance:schedule', () => { void load(); });
    const offExc = onSocket('attendance:exception', () => { void load(); });
    // 사무실 네트워크 설정이 바뀜(켜기·끄기·예외) — 안내·사유 고르기 여부를 다시 읽는다
    const offOffice = onSocket('attendance:office', () => { void load(); });
    return () => { off(); offFix(); offSched(); offExc(); offOffice(); leaveRoom(room); };
  }, [businessId, load]);

  // 같은 탭의 다른 표면(위젯 ↔ 카드 ↔ 페이지)
  useEffect(() => {
    const h = () => { void load(); };
    window.addEventListener(ATTENDANCE_REFRESH_EVENT, h);
    return () => window.removeEventListener(ATTENDANCE_REFRESH_EVENT, h);
  }, [load]);

  // 업무 시작·재개·상태 변경이 근태를 바꾼다(서버 autoClockInOnFocus — 미출근·퇴근이면 근무중).
  //   그 결과를 business 방 `attendance:updated` 하나에만 기대면, 소켓이 끊겼다 붙은 사이(폰 PWA·배포 직후·
  //   오래 연 탭)에 놓쳐 «업무는 진행 중인데 사이드바는 미출근/[근무 시작]» 으로 남았다(2026-10-12 Irene 신고).
  //   → 같은 탭의 업무 신호(focus:refresh) · 내 다른 기기(focus:updated, user 방) · 재연결(socket:reconnected)에도
  //     다시 읽는다. 연속 신호는 250ms 로 합친다.
  useEffect(() => {
    let timer: number | null = null;
    const debounced = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => { timer = null; void load(); }, 250);
    };
    window.addEventListener('focus:refresh', debounced);
    window.addEventListener('socket:reconnected', debounced);
    const offFocus = onSocket('focus:updated', debounced);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('focus:refresh', debounced);
      window.removeEventListener('socket:reconnected', debounced);
      offFocus();
    };
  }, [load]);

  useVisibilityRefresh(load);

  // 근무·휴게 중일 때만 초를 센다 — 퇴근 후에는 흐르지 않아야 한다.
  useEffect(() => {
    if (state !== 'working' && state !== 'on_break') return;
    const id = window.setInterval(() => setTick((v) => v + 1), 1000);
    return () => window.clearInterval(id);
  }, [state]);

  const act = useCallback(async (path: string, extra?: Record<string, unknown>) => {
    if (!businessId || submitting) return null;
    setSubmitting(true);
    try {
      const r = await apiFetch(`/api/attendance/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ business_id: businessId, ...(extra || {}) }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) return { error: j?.message || 'error' };
      setDay(j.data);
      setState(j.data.state);
      baseRef.current = { work: j.data.work_sec, brk: j.data.break_sec, at: Date.now() };
      window.dispatchEvent(new CustomEvent(ATTENDANCE_REFRESH_EVENT));
      // ★ 근태 액션은 업무 세션도 바꾼다(퇴근→종료, 휴게→일시정지). 그런데 업무 위젯은
      //   30초 폴링이라 그때까지 옛 상태가 남는다 — 사용자에게는 "퇴근했는데 업무는 그대로" 다.
      //   같은 카드 안에 있으니 즉시 같이 움직여야 한다.
      window.dispatchEvent(new CustomEvent('focus:refresh'));
      setPrompt(null);
      return { ok: true, pending: !!j.data?.pending };
    } catch { return { error: 'network' }; }
    finally { setSubmitting(false); }
  }, [businessId, submitting]);

  // 지금까지 몇 초 — 진행 중이면 기준점에서 흐른 만큼 더한다.
  const live = (() => {
    const b = baseRef.current;
    if (!b) return { work: 0, brk: 0 };
    const elapsed = Math.floor((Date.now() - b.at) / 1000);
    if (state === 'working') return { work: b.work + elapsed, brk: b.brk };
    if (state === 'on_break') return { work: b.work, brk: b.brk + elapsed };
    return { work: b.work, brk: b.brk };
  })();

  /** 자동 출근을 취소하고 미출근으로 되돌린다. 되돌릴 수 있을 때만 화면이 부른다. */
  const undoAuto = useCallback(async () => {
    if (!businessId) return;
    const r = await apiFetch('/api/attendance/undo-auto-clock-in', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ business_id: businessId }),
    });
    if (!r.ok) return;
    setNoticeDismissed(false);
    await load();
    window.dispatchEvent(new CustomEvent(ATTENDANCE_REFRESH_EVENT));
  }, [businessId, load]);

  /** 묻는 창 «아직이에요»(later) · «오늘은 안 해요»(not_today) · 근태 페이지 «지금 다시 묻기»(ask_again) */
  const answerPrompt = useCallback(async (answer: 'later' | 'not_today' | 'ask_again') => {
    if (!businessId) return;
    if (answer !== 'ask_again') { setPrompt(null); setCloseCheck(null); }
    const r = await apiFetch('/api/attendance/prompt-answer', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ business_id: businessId, answer }),
    }).catch(() => null);
    // 다른 표면(묻는 창 · 근태 페이지 상태 줄)이 같은 답을 보게 — 서버가 개인 방에도 신호를 보내지만 같은 탭은 즉시.
    if (r && r.ok) window.dispatchEvent(new CustomEvent(ATTENDANCE_REFRESH_EVENT));
  }, [businessId]);

  /** 어제 자동 마감 «맞아요» / 시각 고치기(at = ISO) */
  const answerClose = useCallback(async (dayId: number, at?: string) => {
    const r = await apiFetch(`/api/attendance/days/${dayId}/${at ? 'fix-close' : 'confirm-close'}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(at ? { at } : {}),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.success) return { error: j?.message || 'error' };
    setCloseCheck(null);
    window.dispatchEvent(new CustomEvent(ATTENDANCE_REFRESH_EVENT));
    return { ok: true, pending: !!j.data?.pending };
  }, []);

  /** 사무실 밖 사유(재택·외근·출장) — 본인 · 한 번(바꾸기는 관리자) */
  const setPlaceReason = useCallback(async (dayId: number, reason: 'remote' | 'field' | 'trip') => {
    const r = await apiFetch(`/api/attendance/days/${dayId}/place-reason`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.success) return { error: j?.message || 'error' };
    setDay(j.data);
    window.dispatchEvent(new CustomEvent(ATTENDANCE_REFRESH_EVENT));
    return { ok: true };
  }, []);
  /** 직원 안내 «알겠어요» */
  const ackOfficeNotice = useCallback(async () => {
    if (!businessId) return;
    setOffice((o) => (o ? { ...o, notice: false } : o));
    await apiFetch('/api/attendance/office-notice/ack', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ business_id: businessId }),
    }).catch(() => null);
    window.dispatchEvent(new CustomEvent(ATTENDANCE_REFRESH_EVENT));
  }, [businessId]);

  return {
    day, state, loading,
    office, setPlaceReason, ackOfficeNotice, submitting, live, reload: load,
    autoOfficeWaiting, prompt, closeCheck, promptStatus, fixApproval, answerPrompt, answerClose,
    /** 고정 근무 — 내 오늘 기준 시각·판정(유연이면 null) */
    schedule, todayPunct,
    /** 묻는 창 «09:12 부터 출근»(observed) · «시각 고치기»(at) */
    clockInObserved: () => act('clock-in', { observed: true }),
    clockInAt: (at: string) => act('clock-in', { at }),
    autoNotice: noticeDismissed ? null : autoNotice,
    dismissNotice: () => setNoticeDismissed(true),
    undoAuto,
    clockIn: () => act('clock-in'),
    breakStart: () => act('break-start'),
    breakEnd: () => act('break-end'),
    clockOut: () => act('clock-out'),
  };
}

/** 초 → "3:42" (시:분). 근태는 초 단위까지 볼 이유가 없다 — 몰입시간과 다른 점이다. */
export function formatHm(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}`;
}
/** 초 → "7.5h" (통계·요약용) */
export function formatHours(sec: number): string {
  return `${Math.round((sec / 3600) * 10) / 10}h`;
}
