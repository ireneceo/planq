// «Cue 가 알아서 하는 일» — 서버 services/cueAutomations 의 응답 그대로 (docs/CUE_UNIFY_DESIGN.md 5-5)
import { apiFetch } from '../contexts/AuthContext';
import type { CueRoomMode } from './qtalk';

export type CueRoomKind = 'reply' | 'extract' | 'translation';
export interface CueAutomations {
  reply: { mode: 'auto' | 'draft'; paused: boolean; rooms_on: number };
  extract: { rooms_on: number };
  mail: { accounts_on: number; daily_cap: number };
  translation: { rooms_on: number };
  estimate: { on: boolean };
  can_manage: boolean;
}
export interface CueAutoRoom { id: number; name: string | null; is_team: boolean; project_name: string | null; room_mode?: CueRoomMode }

async function read<T>(r: Response): Promise<T> {
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.success) throw new Error(j.message || `HTTP ${r.status}`);
  return j.data as T;
}
export const getCueAutomations = async (biz: number) => read<CueAutomations>(await apiFetch(`/api/businesses/${biz}/cue/automations`));
export const getCueAutomationRooms = async (biz: number, kind: CueRoomKind) =>
  read<{ rooms: CueAutoRoom[]; others: number }>(await apiFetch(`/api/businesses/${biz}/cue/automations/rooms?kind=${kind}`));
export const setAutoEstimate = async (biz: number, on: boolean) => read<{ auto_estimate: boolean }>(await apiFetch(`/api/businesses/${biz}/cue`, {
  method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ auto_estimate: on }),
}));
