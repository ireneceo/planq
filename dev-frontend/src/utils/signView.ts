// utils/signView.ts — 서명·확인 링크 «본문도 인증번호 뒤에» 의 화면 쪽 한 곳 (2026-12-10, docs/SIGN_VIEW_OTP_DESIGN.md)
//
// 열람 열쇠는 인증번호 확인 뒤 서버가 준다. 이 탭(sessionStorage)에만 두고 — 탭을 닫으면 사라진다 —
//   공개 서명 경로를 부를 때 헤더 X-Sign-View 로 싣는다(주소에는 싣지 않는다 · Fable F4).
//   <a href> 로 여는 별첨·PDF 는 서버에서 5분짜리 표(dl-key)를 받아 ?dl= 로 연다.
// 로그인한 우리 쪽 서명자는 Authorization 이 곧 열쇠다 — 그래서 apiFetch(토큰 자동)를 쓴다.
import { apiFetch } from '../contexts/AuthContext';

const k = (token: string) => `planq:sign-vk:${token}`;

export function getSignViewKey(token: string): string | null {
  try { return sessionStorage.getItem(k(token)); } catch { return null; }
}
export function setSignViewKey(token: string, key: string | null | undefined): void {
  try { if (key) sessionStorage.setItem(k(token), key); else sessionStorage.removeItem(k(token)); } catch { /* 저장 못 하면 이번 화면 동안만 */ }
}

/** 공개 서명 경로 호출 — 열쇠(있으면)와 로그인 토큰(있으면)을 싣는다. */
export function signFetch(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  const vk = getSignViewKey(token);
  if (vk) headers.set('X-Sign-View', vk);
  return apiFetch(url, { ...init, headers });
}

/** 별첨·PDF 를 연다 — 잠긴 문서면 5분 표를 받아 주소에 붙인다. 새 창은 클릭 순간에 먼저 연다(팝업 차단 피하기). */
export async function openSignSub(token: string, url: string, what: string, opts: { newTab: boolean; locked: boolean }): Promise<void> {
  if (!opts.locked) {
    if (opts.newTab) window.open(url, '_blank', 'noopener'); else window.location.assign(url);
    return;
  }
  const w = opts.newTab ? window.open('', '_blank') : null;
  try {
    const r = await signFetch(token, `/api/sign/${token}/dl-key`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ what }),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.success || !j.data?.dl) throw new Error('dl_failed');
    const full = `${url}${url.includes('?') ? '&' : '?'}dl=${encodeURIComponent(j.data.dl)}`;
    if (w) { w.opener = null; w.location.href = full; } else window.location.assign(full);
  } catch {
    if (w) w.close();
  }
}
