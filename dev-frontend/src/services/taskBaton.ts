// 이어지는 업무(바통) — 화면이 쓰는 주소 한 곳 (docs/TASK_BATON_DESIGN.md §6-8)
//   칩·열림 판정은 서버가 한다. 여기서는 받은 값을 그대로 넘긴다(같은 식을 화면에 또 두지 않는다).
import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../contexts/AuthContext';
import { onSocket } from './socket';

export type BatonState = 'locked' | 'ready' | 'slip';
export const BATON_STATES: readonly BatonState[] = ['locked', 'ready', 'slip'];

/** 어긋난 까닭(서버 판정) — 앞이 끝났다고 했는데 완료를 안 누름 · 이 업무가 먼저 진행 중 · 시작일이 됨 */
export type BatonReason = 'prev_not_closed' | 'started_early' | 'start_passed';
/** 목록·상세 업무에 서버가 붙이는 칸. blocker = 아직 안 끝난 앞 업무 하나(못 보는 업무면 hidden) */
export interface BatonFields {
  baton_state?: string | null;
  baton_reason?: string | null;
  baton_blocker?: { id?: number; title?: string; hidden?: boolean } | null;
}
export interface BatonSlipBlocker {
  hidden?: boolean;
  id?: number;
  title?: string;
  status?: string;
  progress_percent?: number;
  due_date?: string | null;
  assignee?: { id: number; name: string } | null;
  is_mine?: boolean;
  can_nudge?: boolean;
  nudged_at?: string | null;
}
export interface BatonSlip {
  task: { id: number; title: string; status: string; start_date: string | null; due_date: string | null; assignee: { id: number; name: string } | null };
  reason: BatonReason;
  can_revert: boolean;
  can_postpone: boolean;
  suggest_start: string | null;
  blockers: BatonSlipBlocker[];
}

export interface BatonNode {
  key: string;
  id: number | null;
  hidden: boolean;
  title?: string;
  status?: string;
  done: boolean;
  canceled: boolean;
  assignee?: { id: number; name: string } | null;
  start_date?: string | null;
  due_date?: string | null;
  baton_state?: BatonState | null;
}
export interface BatonFlow {
  current: string;
  nodes: BatonNode[];
  edges: { from: string; to: string }[];
  truncated: boolean;
  can_edit: boolean;
  from: { id: number; title: string; status: string; done: boolean; assignee_name: string | null } | null;
  slip?: BatonSlip | null;
}
export interface BatonCandidate {
  id: number;
  title: string;
  status: string;
  project_id: number | null;
  project_name: string | null;
  start_date: string | null;
  due_date: string | null;
  assignee: { id: number; name: string } | null;
  same_project: boolean;
  blocked: 'already' | 'cycle' | 'done' | null;
}

async function json<T>(r: Response): Promise<T> {
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) {
    const e = new Error(j?.message || 'failed') as Error & { code?: string };
    e.code = j?.message || 'failed';
    throw e;
  }
  return j.data as T;
}

export async function fetchFlow(taskId: number, fromId?: number | null): Promise<BatonFlow> {
  return json<BatonFlow>(await apiFetch(`/api/tasks/${taskId}/baton${fromId ? `?from=${fromId}` : ''}`));
}
export async function fetchProjectSlips(projectId: number): Promise<BatonSlip[]> {
  return json<BatonSlip[]>(await apiFetch(`/api/tasks/baton/slips?project_id=${projectId}`));
}
export type BatonFix = { action: 'revert' } | { action: 'postpone'; start_date: string } | { action: 'nudge'; prev_task_id: number };
export async function fixSlip(taskId: number, body: BatonFix): Promise<{ sent_to?: string | null }> {
  return json(await apiFetch(`/api/tasks/${taskId}/baton/fix`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
}
export async function fetchCandidates(taskId: number, side: 'prev' | 'next', q: string): Promise<BatonCandidate[]> {
  const qs = new URLSearchParams({ side });
  if (q.trim()) qs.set('q', q.trim());
  return json<BatonCandidate[]>(await apiFetch(`/api/tasks/${taskId}/baton/candidates?${qs.toString()}`));
}
export async function linkTask(taskId: number, side: 'prev' | 'next', otherId: number): Promise<void> {
  await json(await apiFetch(`/api/tasks/${taskId}/baton`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(side === 'prev' ? { prev_task_id: otherId } : { next_task_id: otherId }),
  }));
}
export async function unlinkTask(taskId: number, side: 'prev' | 'next', otherId: number): Promise<void> {
  await json(await apiFetch(`/api/tasks/${taskId}/baton/${otherId}?side=${side}`, { method: 'DELETE' }));
}

// 같은 업무를 상세 두 자리(흐름 줄·빈 상태 단추)가 같이 본다 — 한 번만 읽고 나눠 쓴다.
type Entry = { data: BatonFlow | null; inflight: Promise<BatonFlow> | null; subs: Set<() => void> };
const store = new Map<string, Entry>();
const keyOf = (taskId: number, fromId?: number | null) => `${taskId}:${fromId || 0}`;

function load(taskId: number, fromId?: number | null, force = false): Promise<BatonFlow> {
  const k = keyOf(taskId, fromId);
  let e = store.get(k);
  if (!e) { e = { data: null, inflight: null, subs: new Set() }; store.set(k, e); }
  if (e.inflight && !force) return e.inflight;
  const ent = e;
  ent.inflight = fetchFlow(taskId, fromId).then((d) => {
    ent.data = d; ent.inflight = null;
    ent.subs.forEach((f) => f());
    return d;
  }, (err) => { ent.inflight = null; throw err; });
  return ent.inflight;
}

/**
 * 상세의 흐름 줄 데이터. 흐름에 든 업무가 바뀌면(task:updated) 다시 읽는다(§16 실시간).
 * @returns { flow, loading, error, reload }
 */
export function useBatonFlow(taskId: number | null, fromId?: number | null) {
  const k = taskId ? keyOf(taskId, fromId) : '';
  const [, tick] = useState(0);
  const [error, setError] = useState(false);
  const reload = useCallback(() => {
    if (!taskId) return;
    load(taskId, fromId, true).then(() => setError(false), () => setError(true));
  }, [taskId, fromId]);
  useEffect(() => {
    if (!taskId) return undefined;
    let e = store.get(k);
    if (!e) { e = { data: null, inflight: null, subs: new Set() }; store.set(k, e); }
    const f = () => tick((n) => n + 1);
    e.subs.add(f);
    if (!e.data) load(taskId, fromId).then(() => setError(false), () => setError(true));
    else load(taskId, fromId, true).catch(() => setError(true));
    const ent = e;
    return () => { ent.subs.delete(f); };
  }, [k, taskId, fromId]);
  // 흐름 안 업무가 바뀌면 다시 읽기(250ms 묶음)
  useEffect(() => {
    if (!taskId) return undefined;
    let timer: number | null = null;
    const off = onSocket<{ id?: number }>('task:updated', (row) => {
      const id = Number(row?.id);
      const data = store.get(k)?.data;
      const inFlow = id === taskId || !!data?.nodes.some((n) => n.id === id);
      if (!inFlow) return;
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(reload, 250);
    });
    const onLocal = () => reload();
    window.addEventListener('baton:changed', onLocal);
    window.addEventListener('socket:reconnected', onLocal);
    return () => { off(); if (timer) window.clearTimeout(timer); window.removeEventListener('baton:changed', onLocal); window.removeEventListener('socket:reconnected', onLocal); };
  }, [k, taskId, reload]);
  return { flow: taskId ? store.get(k)?.data ?? null : null, error, reload };
}

/** 걸기·풀기 뒤 — 같은 탭의 흐름 줄·목록이 바로 다시 읽게 */
export function signalBatonChanged() {
  try {
    window.dispatchEvent(new CustomEvent('baton:changed'));
    window.dispatchEvent(new CustomEvent('inbox:refresh'));
  } catch { /* noop */ }
}
