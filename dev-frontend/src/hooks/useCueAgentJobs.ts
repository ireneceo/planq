/**
 * Cue 에이전트 — 화면이 같이 쓰는 데이터 한 벌(상태·업무별 최신 일감).
 * ★ Cue 조각(components/CueAgent/*) 안에서만 쓴다 — 꺼지면 이 파일이 실리지 않는다.
 * 실시간: 소켓 `cue_agent:job_changed`(번호만) → 250ms 묶어 HTTP 로 다시 읽는다 · 창 복귀 · `socket:reconnected`.
 * 같은 탭 안 행동 뒤에는 cueAgentStore.refresh() — 소켓을 기다리지 않는다.
 * 사이드바·업무 목록 칩·업무 상세·Cue 방이 모두 이 한 곳을 본다(화면마다 따로 세지 않는다).
 */
import { useEffect, useSyncExternalStore } from 'react';
import { cueAgentApi, type CueStatus, type CueTaskLine } from '../services/cueAgent';
import { onSocket } from '../services/socket';
import { useVisibilityRefresh } from './useVisibilityRefresh';

export interface CueSnapshot {
  businessId: number | null;
  loaded: boolean;
  error: string | null;
  status: CueStatus | null;
  byTask: Map<number, CueTaskLine>;
  /** job_changed 가 올 때마다 1씩 — Cue 방처럼 자기 목록을 따로 읽는 화면이 이것을 보고 다시 읽는다 */
  tick: number;
}

let snap: CueSnapshot = { businessId: null, loaded: false, error: null, status: null, byTask: new Map(), tick: 0 };
const subs = new Set<() => void>();
let users = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let seq = 0;
let unSock: Array<() => void> = [];

function emit(next: Partial<CueSnapshot>) { snap = { ...snap, ...next }; subs.forEach((f) => f()); }

async function load() {
  const b = snap.businessId;
  if (!b) return;
  const my = ++seq;
  try {
    const [st, bt] = await Promise.all([cueAgentApi.status(b), cueAgentApi.byTask(b)]);
    if (my !== seq || b !== snap.businessId) return;
    const m = new Map<number, CueTaskLine>();
    for (const it of bt.items || []) m.set(Number(it.task_id), it);
    // 서버 응답 전체로 바꾼다(merge 하지 않는다 — rules/ops-frontend 9)
    emit({ loaded: true, error: null, status: st, byTask: m });
  } catch (e) {
    if (my !== seq) return;
    emit({ loaded: true, error: (e as Error).message || 'load_failed' });
  }
}

function schedule(delay = 250) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; void load(); }, delay);
}

export const cueAgentStore = {
  refresh: () => schedule(0),
  get: () => snap,
};

function attach(businessId: number) {
  users += 1;
  if (snap.businessId !== businessId) {
    seq += 1;
    snap = { businessId, loaded: false, error: null, status: null, byTask: new Map(), tick: snap.tick };
    schedule(0);
  } else if (!snap.loaded) schedule(0);
  if (users === 1) {
    const onChanged = (d: { business_id?: number } | undefined) => {
      if (d && d.business_id && Number(d.business_id) !== snap.businessId) return;
      emit({ tick: snap.tick + 1 });
      schedule(250);
      // 확인 필요 «못 한 일» 버킷이 같이 움직인다(§7-3 9)
      window.dispatchEvent(new CustomEvent('inbox:refresh'));
    };
    const onRe = () => { emit({ tick: snap.tick + 1 }); schedule(0); };
    unSock = [onSocket('cue_agent:job_changed', onChanged)];
    window.addEventListener('socket:reconnected', onRe);
    unSock.push(() => window.removeEventListener('socket:reconnected', onRe));
  }
}

function detach() {
  users = Math.max(0, users - 1);
  if (users === 0) { unSock.forEach((f) => f()); unSock = []; }
}

export function useCueAgentJobs(businessId: number | null): CueSnapshot {
  useEffect(() => {
    if (!businessId) return undefined;
    attach(businessId);
    return () => detach();
  }, [businessId]);
  useVisibilityRefresh(cueAgentStore.refresh);
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => snap, () => snap);
}
