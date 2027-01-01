// 로그인의 두 번째 확인 — 서버가 «비밀번호는 맞다, 한 번 더 확인하라» 고 답했을 때의 표식을 다루는 한 곳.
//   표식은 이 브라우저에서 10분·한 번만 쓸 수 있고 이것만으로는 로그인되지 않는다(서버 services/secondFactor).
//   길이 둘이다: 로그인 화면의 요청은 답으로 받고(SecondFactorNeeded), 구글·애플처럼 주소가 옮겨 오는 길은 /login#sf=… 로 온다.
import { detectClientKind } from '../services/native';

export class SecondFactorNeeded extends Error {
  token: string;
  constructor(token: string) { super('second_factor_required'); this.name = 'SecondFactorNeeded'; this.token = token; }
}
interface Answer { code?: string; second_factor?: { token?: string } }
export const secondFactorToken = (j: unknown): string | null => {
  const a = j as Answer | null;
  return a?.code === 'second_factor_required' && a.second_factor?.token ? a.second_factor.token : null;
};
/** 다른 화면(연결 확인·앱 복귀)이 받았을 때 — 로그인 화면으로 넘긴다. */
export const secondFactorPath = (token: string) => `/login#sf=${encodeURIComponent(token)}`;
export const secondFactorFromHash = (hash: string): string | null => new URLSearchParams(hash.replace(/^#/, '')).get('sf');

export interface ApiAnswer<T> { ok: boolean; status: number; code: string; data: T | null }
/** 로그인 전 요청 — 표식은 주소가 아니라 본문으로만 보낸다. path = /api/auth/… */
export async function postAuth<T>(path: string, body: Record<string, unknown>): Promise<ApiAnswer<T>> {
  try {
    const kind = detectClientKind();
    const r = await fetch(path, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-Client-Kind': kind }, body: JSON.stringify({ ...body, client_kind: kind }) });
    const j = await r.json().catch(() => null);
    return { ok: r.ok && !!j?.success, status: r.status, code: j?.code || j?.message || '', data: j?.data ?? null };
  } catch { return { ok: false, status: 0, code: 'network', data: null }; }
}
