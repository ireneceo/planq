// 네이티브·데스크탑 앱 배포 링크 — 단일 원천은 서버 `/api/app-download`(관리자가 platform_settings 에 넣는 값).
//
// ★ 2026-12-15 — 여기 있던 하드코딩 상수(TestFlight·App Store·Play)를 걷었다. 09-03 이후 갱신이 안 돼
//   운영에 App Store·Play 주소가 들어간 뒤에도 폰 배너가 iPhone 을 TestFlight 베타로, Android 를 PWA 로 보냈다.
//   이제 배너·/app·설치 카드가 모두 같은 응답을 쓴다. 주소가 없거나 못 받으면 PWA 안내로 떨어진다 —
//   하드코딩 주소로 떨어지는 길은 두지 않는다 (docs/APP_INSTALL_NUDGE_DESIGN.md §E).
import { useEffect, useState } from 'react';
import { isIOSDevice } from '../utils/device';

export interface AppDownloadLinks {
  ios_url: string | null;
  android_url: string | null;
  windows_url: string | null;
  mac_url: string | null;
}

const EMPTY: AppDownloadLinks = { ios_url: null, android_url: null, windows_url: null, mac_url: null };

let cache: Promise<AppDownloadLinks> | null = null;

/** 창 하나에 한 번만 받는다(공개 라우트). 실패하면 전부 null — 다음 호출에서 다시 시도한다. */
export function fetchAppDownloadLinks(): Promise<AppDownloadLinks> {
  if (cache) return cache;
  const p = fetch('/api/app-download')
    .then((r) => r.json())
    .then((j) => ({ ...EMPTY, ...(j?.data || {}) }) as AppDownloadLinks)
    .catch(() => { cache = null; return EMPTY; });
  cache = p;
  return p;
}

/** null = 아직 받는 중. */
export function useAppDownloadLinks(): AppDownloadLinks | null {
  const [links, setLinks] = useState<AppDownloadLinks | null>(null);
  useEffect(() => {
    let alive = true;
    fetchAppDownloadLinks().then((l) => { if (alive) setLinks(l); });
    return () => { alive = false; };
  }, []);
  return links;
}

/** TestFlight(베타) 주소인가 — 문구를 박지 않고 주소에서 파생한다. */
export function isTestFlightUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try { return new URL(url).hostname.toLowerCase() === 'testflight.apple.com'; } catch { return false; }
}

/** 이 기기에 권할 폰 앱 링크. 없으면 null(= PWA 안내로 떨어진다). */
export function nativeAppLink(links: AppDownloadLinks | null): { url: string; beta: boolean; os: 'ios' | 'android' } | null {
  if (!links || typeof navigator === 'undefined') return null;
  if (isIOSDevice()) {   // 아이패드 데스크탑 모드(UA 가 맥)도 iOS 로 (utils/device)
    return links.ios_url ? { url: links.ios_url, beta: isTestFlightUrl(links.ios_url), os: 'ios' } : null;
  }
  if (/Android/.test(navigator.userAgent) && links.android_url) {
    return { url: links.android_url, beta: false, os: 'android' };
  }
  return null;
}
