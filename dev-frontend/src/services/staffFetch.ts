// 직원 전용 요청 — 고객이면 보내지 않고 같은 403 을 돌려준다(까닭은 clientScope 머리말).
import { apiFetch } from '../contexts/AuthContext';
import { deniedResponse, isClientOf } from './clientScope';

export function staffFetch(bizId: number | string | null | undefined, url: string, init?: RequestInit): Promise<Response> {
  return isClientOf(bizId) ? Promise.resolve(deniedResponse()) : apiFetch(url, init);
}
