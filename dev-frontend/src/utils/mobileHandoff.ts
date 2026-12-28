// 폰·태블릿 브라우저 → PlanQ 앱 «앱으로 보기» 판정·주소 한 곳 (2026-12-28 Irene «웹으로 열렸을 때 … 앱으로 보기를 불편하지 않게 표시해줘야지. 선택하게. 아니면 닫아버리게»).
//   유니버설 링크가 앱 화면 주소를 이미 앱으로 보내지만 주소창에 직접 치거나 메신저 안 브라우저로 열면 웹에 남는다 — 그때의 문이다.
//   ★ 자동으로 쏘지 않는다(누를 때만). 받는 쪽은 services/nativeOpenLink(NativeBridge appUrlOpen).
//   같은 도메인의 https 링크를 눌러서는 iOS 가 앱을 열지 않는다 → planq:// 로 넘긴다. 안드로이드는 intent:// 로 — 앱이 없으면 스토어로 떨어진다.
//   앱 화면 목록은 desktopHandoff 의 isAppLinkPath 를 그대로 쓴다(복사 금지).
import { isNativeApp, isDesktopApp } from '../services/native';
import { isIOSDevice } from './device';
import { getPinKind } from './popout';
import { buildOpenUrl, isAppLinkPath } from './desktopHandoff';

export type PhoneOs = 'ios' | 'android';
const ANDROID_PACKAGE = 'app.planq';   // capacitor.config.ts appId

/** 폰·태블릿 «브라우저 탭» 이면 그 OS. 앱 안·설치형 PWA·데스크탑·iframe·팝업이면 null. */
export function phoneBrowserOs(): PhoneOs | null {
  if (typeof window === 'undefined' || isNativeApp() || isDesktopApp()) return null;
  try {
    if (window.top !== window.self || window.opener) return null;
    if (window.matchMedia?.('(display-mode: standalone)').matches) return null;
    if ((navigator as Navigator & { standalone?: boolean }).standalone === true) return null;
  } catch { return null; }
  if (isIOSDevice()) return 'ios';
  return /Android/.test(navigator.userAgent || '') ? 'android' : null;
}

/** 지금 화면을 앱으로 넘길 수 있나 — 앱 화면만(공유 미리보기 /public·/sign·/g·/invite 는 아니다). */
export function canOpenHereInApp(): boolean {
  if (getPinKind() === 'tab') return false;   // 다른 워크스페이스로 고정된 탭 — 앱의 워크스페이스를 건드리지 않는다
  const q = new URLSearchParams(window.location.search);
  if (q.has('code') || q.has('state')) return false;
  return isAppLinkPath(window.location.pathname);
}

/** 앱을 여는 주소 — iOS planq:// · 안드로이드 intent://(앱이 없으면 storeUrl 로) */
export function buildPhoneOpenUrl(os: PhoneOs, href: string, userId: string | number, businessId: number | null, storeUrl: string | null): string {
  const planq = buildOpenUrl(href, userId, businessId);
  if (os === 'ios') return planq;
  const fallback = storeUrl ? `S.browser_fallback_url=${encodeURIComponent(storeUrl)};` : '';
  return `${planq.replace(/^planq:/, 'intent:')}#Intent;scheme=planq;package=${ANDROID_PACKAGE};${fallback}end`;
}
