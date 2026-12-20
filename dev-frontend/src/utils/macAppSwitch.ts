// 맥 앱 «갈아타기» — 판정 한 곳 (2026-12-21 · docs/MAC_APP_SWITCH_DESIGN.md · Fable 설계 DESIGN-READY).
//   설치 권유 카드(AppInstallNudge)·설정 앱 칸(PwaInstallSection)·/app 다운로드·온보딩 «앱 설치» 가 같이 쓴다.
//   따로 가르면 한 화면은 맥 앱을, 다른 화면은 PWA 설치를 권하게 된다(C10).
import { isDesktopApp, isNativeApp, openExternalUrl } from '../services/native';
import { detectDesktopOs, isIOSDevice } from './device';

/** «예전 웹앱 지우는 법» Q위키 글 slug(dev-backend/seed-wiki-content.js). */
export const MAC_SWITCH_GUIDE_SLUG = 'mac-app-switch';

/** 맥의 보통 브라우저·PWA 창인가 — 데스크탑 앱·폰 앱·아이패드(UA 가 Macintosh 라도) 아님. */
export function isMacBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (isDesktopApp() || isNativeApp() || isIOSDevice()) return false;
  return detectDesktopOs() === 'mac';
}

/** 맥 데스크탑 앱 안인가(껍데기 UA 에 Macintosh). */
export function isMacDesktopApp(): boolean {
  if (typeof navigator === 'undefined' || !isDesktopApp()) return false;
  return /Macintosh|Mac OS X/.test(navigator.userAgent || '');
}

/** 맥 브라우저이고 맥 앱 받기 주소가 있으면 그 주소 — 이때는 PWA 설치 대신 맥 앱을 권한다(C10). 없으면 null(종전 그대로). */
export function macAppOfferUrl(macUrl: string | null | undefined): string | null {
  return macUrl && isMacBrowser() ? macUrl : null;
}

/** «지우는 법» 글 주소(언어 따라). */
export function macSwitchGuidePath(lang: string | undefined): string {
  const en = (lang || '').startsWith('en');
  return `${en ? '/en' : ''}/guide/a/${MAC_SWITCH_GUIDE_SLUG}`;
}

/** «지우는 법» 열기 — 브라우저는 새 탭, 데스크탑 앱은 기본 브라우저(창 안 탐색 잠금 · 지우는 화면을 보며 따라 하도록). */
export function openMacSwitchGuide(lang: string | undefined): void {
  const path = macSwitchGuidePath(lang);
  if (isDesktopApp()) { void openExternalUrl(`${window.location.origin}${path}`); return; }
  window.open(path, '_blank', 'noopener');
}
