// 근태 통계(요약·기록부) — 주소 상태 · 기간 계산 · 조회 한 곳 (2026-12-15 Fable 설계 · docs/ATTENDANCE_FIXED_SCHEDULE_DESIGN.md §12)
//   보기·단위·기간·필터는 주소 쿼리에 둔다(새로고침·링크 유지). 숫자는 서버 /api/attendance/report(·/records) 가 정본 — 화면은 표시만.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiFetch } from '../../../contexts/AuthContext';
import { joinRoom, leaveRoom, onSocket } from '../../../services/socket';
import { useVisibilityRefresh } from '../../../hooks/useVisibilityRefresh';
import type { Punct } from '../../../hooks/useAttendance';

export type ReportView = 'summary' | 'ledger' | 'calendar';
export type ReportUnit = 'day' | 'week' | 'month' | 'range';
export type ReportGroup = 'user' | 'day' | 'week' | 'month';
export const STATUS_KEYS = ['late', 'early', 'no_show', 'leave', 'overtime', 'off_work', 'auto_closed', 'outside', 'working'] as const;
export type ReportStatus = typeof STATUS_KEYS[number];
export const MAX_DAYS = 366;

export interface Person { user_id: number; name: string; department_id: number | null; team_id: number | null; tracked: boolean; removed: boolean }
export interface Dept { id: number; name: string; name_en: string | null; teams: { id: number; name: string; name_en: string | null }[] }
export interface Totals {
  people: number; work_days: number; work_sec: number; break_sec: number; avg_work_sec: number | null;
  overtime_sec: number; overtime_days: number; overtime_people?: number; off_work_days: number; off_work_sec: number;
  auto_closed_count: number; leave_used_paid: number; leave_used_unpaid: number;
  avg_clock_in: string | null; avg_clock_out: string | null;
  late_count: number | null; early_count: number | null; no_show_count: number | null; excused_count: number | null;
}
export interface UserRow extends Totals {
  user_id: number; name: string; department_id: number | null; tracked: boolean; removed: boolean;
  applicable_days: number | null; late_minutes: number | null; early_minutes: number | null; late_rate: number | null;
  weeks_over_ref: number;
  office_days: number | null; outside_days?: number; unknown_days?: number; outside_remote?: number; outside_field?: number; outside_trip?: number; outside_no_reason?: number;
}
export interface PeriodRow extends Totals { key: string; from: string; to: string; week_work_sec?: number; week_over_ref?: boolean }
export interface LeaveUnit { unit: 'full_day' | 'half_day' | 'hours' | string; half_kind: string | null; hours: number | null; pay: 'paid' | 'unpaid' }
export interface Fact {
  user_id: number; name: string; department_id: number | null; removed: boolean; work_date: string; has_record: boolean;
  clock_in: string | null; clock_in_continued: boolean; clock_out: string | null; clock_out_next_day: boolean; clock_out_continued: boolean; open: boolean;
  work_sec: number; break_sec: number; basis_kind: string; basis_sec: number; deemed_break_sec: number; unpunched_break_sec: number;
  overtime_sec: number; auto_closed: boolean; place: string | null; place_reason: string | null; place_reason_due: boolean;
  punct: Punct | null; leave_paid: number; leave_unpaid: number; leave_units: LeaveUnit[];
}
export interface Meta { people: Person[]; departments: Dept[]; flags: { fixed: boolean; office: boolean }; scope: 'team' | 'me' }

// ── 날짜 ─────────────────────────────────────────────
const pad = (n: number) => String(n).padStart(2, '0');
export const todayYmd = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const toDate = (s: string) => new Date(`${s}T00:00:00Z`);
const fromDate = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => { const d = toDate(s); d.setUTCDate(d.getUTCDate() + n); return fromDate(d); };
export const dowOf = (s: string) => toDate(s).getUTCDay();
export const mondayOf = (s: string) => addDays(s, -((dowOf(s) + 6) % 7));
export const monthEnd = (ym: string) => fromDate(new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)));
export const daysBetween = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / 86400000) + 1;
const VALID = /^\d{4}-\d{2}-\d{2}$/;

/** 단위·기준일 → [from, to] */
export function periodOf(unit: ReportUnit, anchor: string): [string, string] {
  if (unit === 'day') return [anchor, anchor];
  if (unit === 'week') { const m = mondayOf(anchor); return [m, addDays(m, 6)]; }
  if (unit === 'month') return [`${anchor.slice(0, 7)}-01`, monthEnd(anchor.slice(0, 7))];
  return [anchor, anchor];
}
/** ‹ › 한 칸 */
export function shiftPeriod(unit: ReportUnit, from: string, to: string, dir: -1 | 1): [string, string] {
  if (unit === 'day') return periodOf('day', addDays(from, dir));
  if (unit === 'week') return periodOf('week', addDays(from, 7 * dir));
  if (unit === 'month') {
    const d = toDate(`${from.slice(0, 7)}-01`); d.setUTCMonth(d.getUTCMonth() + dir);
    return periodOf('month', fromDate(d));
  }
  const n = daysBetween(from, to);
  return [addDays(from, n * dir), addDays(to, n * dir)];
}

// ── 주소 상태 ─────────────────────────────────────────
export interface ReportState {
  view: ReportView; unit: ReportUnit; from: string; to: string; group: ReportGroup;
  dept: number | null; team: number | null; users: number[]; status: ReportStatus | ''; sort: string; q: string;
}
export function useReportState(): [ReportState, (patch: Partial<ReportState>) => void] {
  const [params, setParams] = useSearchParams();
  const state = useMemo<ReportState>(() => {
    const unit = (['day', 'week', 'month', 'range'].includes(params.get('unit') || '') ? params.get('unit') : 'month') as ReportUnit;
    let [from, to] = periodOf(unit === 'range' ? 'month' : unit, todayYmd());
    const pf = params.get('from') || ''; const pt = params.get('to') || '';
    if (VALID.test(pf) && VALID.test(pt) && pf <= pt) {
      if (unit === 'range') { from = pf; to = pt; } else [from, to] = periodOf(unit, pf);
    }
    const st = params.get('status') || '';
    return {
      view: (['ledger', 'calendar'].includes(params.get('view') || '') ? params.get('view') : 'summary') as ReportView,
      unit, from, to,
      group: (['user', 'day', 'week', 'month'].includes(params.get('group') || '') ? params.get('group') : 'user') as ReportGroup,
      dept: Number(params.get('dept')) || null,
      team: Number(params.get('team')) || null,
      users: (params.get('users') || '').split(',').map(Number).filter((n) => n > 0),
      status: (STATUS_KEYS as readonly string[]).includes(st) ? st as ReportStatus : '',
      sort: params.get('sort') || '',
      q: params.get('q') || '',
    };
  }, [params]);
  const update = useCallback((patch: Partial<ReportState>) => {
    const next = new URLSearchParams(params);
    const merged = { ...state, ...patch };
    const set = (k: string, v: string | null) => { if (v) next.set(k, v); else next.delete(k); };
    set('view', merged.view === 'summary' ? null : merged.view);
    set('unit', merged.unit === 'month' ? null : merged.unit);
    set('from', merged.from); set('to', merged.to);
    set('group', merged.group === 'user' ? null : merged.group);
    set('dept', merged.dept ? String(merged.dept) : null);
    set('team', merged.team ? String(merged.team) : null);
    set('users', merged.users.length ? merged.users.join(',') : null);
    set('status', merged.status || null);
    set('sort', patch.view && patch.view !== state.view ? null : merged.sort || null);   // 보기를 바꾸면 정렬은 그 보기 기본으로
    set('q', merged.q || null);
    setParams(next, { replace: true });
  }, [params, setParams, state]);
  return [state, update];
}

// ── 조회 ─────────────────────────────────────────────
/** 이름 검색 → 서버에 넘길 user_ids. 검색어가 아무에게도 안 맞으면 'none'(서버를 부르지 않는다). */
export function effectiveUsers(s: ReportState, people: Person[]): number[] | 'none' {
  let ids = s.users;
  const q = s.q.trim().toLowerCase();
  if (q) {
    const hit = people.filter((p) => p.name.toLowerCase().includes(q)).map((p) => p.user_id);
    ids = ids.length ? ids.filter((i) => hit.includes(i)) : hit;
    if (!ids.length) return 'none';
  }
  return ids;
}

export function reportQuery(bizId: number, s: ReportState, users: number[], extra: Record<string, string | number> = {}) {
  const q = new URLSearchParams({ business_id: String(bizId), from: s.from, to: s.to });
  if (s.dept) q.set('department_id', String(s.dept));
  if (s.team) q.set('team_id', String(s.team));
  if (users.length) q.set('user_ids', users.join(','));
  if (s.status) q.set('status', s.status);
  for (const [k, v] of Object.entries(extra)) q.set(k, String(v));
  return q.toString();
}

interface Loaded<T> { data: T | null; error: string | null; loading: boolean }

/** 실시간(출퇴근·휴가·일정·판정) + 창 복귀 + 재연결 — 250ms 로 묶어 다시 읽는다(realtime 16). */
function useLiveReload(bizId: number, reload: () => void) {
  const ref = useRef(reload); ref.current = reload;
  useEffect(() => {
    const room = `business:${bizId}`;
    joinRoom(room);
    let timer: number | null = null;
    const debounced = () => { if (timer) window.clearTimeout(timer); timer = window.setTimeout(() => ref.current(), 250); };
    const offs = ['attendance:updated', 'leave:updated', 'attendance:schedule', 'attendance:exception'].map((ev) => onSocket(ev, debounced));
    window.addEventListener('socket:reconnected', debounced);
    return () => {
      if (timer) window.clearTimeout(timer);
      offs.forEach((off) => off()); leaveRoom(room);
      window.removeEventListener('socket:reconnected', debounced);
    };
  }, [bizId]);
}

export interface SummaryData extends Meta { from: string; to: string; group: ReportGroup; rows: (UserRow | PeriodRow)[]; totals: Totals }
export interface LedgerData extends Meta { rows: Fact[]; totals: Totals; total: number; page: number; limit: number }

/** 한 요청 = 한 결과 — 늦게 온 옛 응답이 새 화면을 덮지 않게(요청 번호). */
export function useReport<T>(url: string | null, map: (j: any) => T): Loaded<T> & { reload: () => void } {   // eslint-disable-line @typescript-eslint/no-explicit-any
  const [st, setSt] = useState<Loaded<T>>({ data: null, error: null, loading: true });
  const seq = useRef(0);
  const mapRef = useRef(map); mapRef.current = map;
  const load = useCallback(async (silent: boolean) => {
    const my = ++seq.current;
    if (!url) { setSt({ data: null, error: null, loading: false }); return; }
    if (!silent) setSt((p) => ({ ...p, loading: true }));
    try {
      const r = await apiFetch(url);
      const j = await r.json().catch(() => null);
      if (my !== seq.current) return;
      if (r.ok && j?.success) setSt({ data: mapRef.current(j), error: null, loading: false });
      else setSt((p) => ({ data: silent ? p.data : null, error: j?.message || 'load_failed', loading: false }));
    } catch {
      if (my === seq.current) setSt((p) => ({ data: silent ? p.data : null, error: 'load_failed', loading: false }));
    }
  }, [url]);
  useEffect(() => { void load(false); }, [load]);
  const silent = useCallback(() => { void load(true); }, [load]);
  useVisibilityRefresh(silent);
  return { ...st, reload: silent };
}
export { useLiveReload };
