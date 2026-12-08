// services/recorderDevice.ts — «이 기기» 표지 (2026-12-08 · Fable U1 · docs/QNOTE_MULTIDEVICE_RECORDING_DESIGN.md)
//   녹음 잠금에 «어느 기기에서 녹음 중인가» 를 싣는다. 서버는 정해진 낱말만 받는다(자유 글 X) — 화면이 i18n 으로 그린다.
//   device_id 는 설치(브라우저 저장소)당 고정 값 — «이 기기의 다른 탭» 판정에만 쓰고 응답으로 돌아오지 않는다.
import { isNativeApp, isDesktopApp, nativePlatform } from './native';

export type RecorderDeviceKind = 'phone' | 'tablet' | 'desktop_app' | 'browser';
export type RecorderPlatform = 'ios' | 'android' | 'windows' | 'mac' | 'web';

const KEY = 'planq_device_id';
let memo: string | null = null;

export function getDeviceId(): string {
  if (memo) return memo;
  try {
    const got = localStorage.getItem(KEY);   // storage-ok: 기기 표지 — 사람이 아니라 설치(기기) 값
    if (got) { memo = got; return got; }
    const fresh = (crypto as any).randomUUID ? (crypto as any).randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(KEY, fresh);   // storage-ok: 기기 표지 — 사람이 아니라 설치(기기) 값
    memo = fresh;
    return fresh;
  } catch {
    // 저장소를 못 쓰면 이 창 동안만 — «이 기기» 판정이 약해질 뿐 녹음은 된다
    memo = memo || `mem-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return memo;
  }
}

function isTabletLike(): boolean {
  const ua = navigator.userAgent || '';
  if (/iPad/i.test(ua)) return true;
  // iPadOS 13+ 는 맥으로 자칭한다 — 터치가 있으면 태블릿
  if (/Macintosh/i.test(ua) && (navigator as any).maxTouchPoints > 1) return true;
  if (/Android/i.test(ua) && !/Mobile/i.test(ua)) return true;
  return false;
}

export function getDeviceKind(): RecorderDeviceKind {
  if (isDesktopApp()) return 'desktop_app';
  if (isNativeApp()) return isTabletLike() ? 'tablet' : 'phone';
  const ua = navigator.userAgent || '';
  if (isTabletLike()) return 'tablet';
  if (/Mobi|iPhone|Android/i.test(ua)) return 'phone';
  return 'browser';
}

export function getPlatform(): RecorderPlatform {
  const np = nativePlatform();
  if (np === 'ios' || np === 'android') return np;
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad/i.test(ua) || (/Macintosh/i.test(ua) && (navigator as any).maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  if (isDesktopApp()) {
    if (/Windows/i.test(ua)) return 'windows';
    if (/Mac/i.test(ua)) return 'mac';
  }
  return 'web';
}

export function deviceInfo() {
  return { device_id: getDeviceId(), device_kind: getDeviceKind(), platform: getPlatform() };
}
