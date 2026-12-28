// 폰 앱이 받은 planq://open?url=<https 전체 주소>&u=<사용자 번호> 판정 한 곳 (2026-12-28 · 보내는 쪽 utils/mobileHandoff).
//   ★ 이 주소는 밖의 누구나 부를 수 있다 — 데스크탑 껍데기 desktop/src/openLink.js judgeOpenLink 와 같은 규칙:
//     같은 출처 + 앱 화면 접두어만 · 정규화를 우회하려는 모양은 통째로 버림 · 화면 이동만 한다.
import { isAppLinkPath } from '../utils/desktopHandoff';

// eslint-disable-next-line no-control-regex
const BAD = /[\u0000-\u001f\u007f\\]|%2e|%2f|%5c/i;

export function isOpenLink(u: URL): boolean {
  return u.protocol === 'planq:' && u.host === 'open';
}

export function judgeOpenLink(u: URL): { path: string; u: number | null } | null {
  if (!isOpenLink(u) || !/^\/?$/.test(u.pathname) || u.href.length > 4000) return null;
  const target = u.searchParams.get('url');
  if (!target || BAD.test(target)) return null;
  let t: URL;
  try { t = new URL(target); } catch { return null; }
  if (t.origin !== window.location.origin || t.username || t.password) return null;
  if (!isAppLinkPath(t.pathname)) return null;
  const raw = u.searchParams.get('u');
  return { path: (t.pathname + t.search + t.hash).slice(0, 1000), u: raw && /^\d{1,12}$/.test(raw) ? Number(raw) : null };
}
