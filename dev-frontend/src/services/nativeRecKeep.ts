// 폰 화면이 꺼지거나 앱을 내려도 음성 기록이 이어지게 — 앱(네이티브)과 잇는 문 (2026-12-31 · docs/QNOTE_BACKGROUND_RECORDING_DESIGN.md)
//
//   녹음은 services/qnoteRecorder 가 웹으로 그대로 한다. 앱은 «마이크를 쓰는 중» 을 OS 에 알리고(안드로이드 전경 서비스 · 아이폰 audio 모드) 알림을 보인다.
//   쓸 수 있는지는 여기 canKeep 한 곳에서만 정한다 — 앱에 박아 두면 문제가 생겨도 새 앱 없이 끌 수 없다.
//   이 플러그인이 없는 옛 앱·웹·데스크탑은 아무것도 부르지 않는다(옛 동작: 화면 켜 두기).
//   네이티브: android/…/RecordingKeepPlugin.java · ios/App/App/RecordingKeep.swift
import type { PluginListenerHandle } from '@capacitor/core';
import i18n from '../i18n';
import { nativePlatform } from './native';
import { getDeviceKind } from './recorderDevice';

/** 문제가 생기면 여기를 false 로 — 웹 배포만으로 모든 폰에서 꺼진다 */
const ENABLED = true;
/** 이 미만의 아이폰은 audio 모드가 있어도 WebKit 이 음소거한다는 보고가 있다 */
const MIN_IOS = 17;
const REMIND_EVERY_MS = 60 * 60 * 1000;

export type KeepAlert = 'lost' | 'silence';
interface KeepInfo { platform: 'ios' | 'android'; osVersion: string; backgroundAudio: boolean; notifications: string }
interface KeepPlugin {
  getInfo(): Promise<KeepInfo>;
  start(o: { path: string; startedAtMs: number; remindEveryMs: number; holdPage: boolean; labels: Record<string, string> }): Promise<{ ok: boolean }>;
  beat(): Promise<{ active: boolean }>;
  stop(o: { alert?: KeepAlert }): Promise<void>;
  addListener(name: 'stopRequested', cb: () => void): Promise<PluginListenerHandle>;
  addListener(name: 'interrupted', cb: (d: { reason: string }) => void): Promise<PluginListenerHandle>;
  addListener(name: 'screenHidden', cb: (d: { hidden: boolean; released: boolean }) => void): Promise<PluginListenerHandle>;
  addListener(name: 'openPath', cb: (d: { path: string }) => void): Promise<PluginListenerHandle>;
}

// 플러그인 프록시를 async 로 그대로 돌려주지 않는다 — nativeWidget.ts 의 같은 줄 설명 참고(then 함정)
let loaded: Promise<{ p: KeepPlugin; info: KeepInfo } | null> | null = null;
function load() {
  loaded = loaded || (async () => {
    const os = nativePlatform();
    if (os !== 'ios' && os !== 'android') return null;
    const { Capacitor, registerPlugin } = await import('@capacitor/core');
    if (!Capacitor.isPluginAvailable('RecordingKeep')) return null;
    const p = registerPlugin<KeepPlugin>('RecordingKeep');
    await p.addListener('screenHidden', overrideVisibility);
    return { p, info: await p.getInfo() };
  })().catch(() => null);
  return loaded;
}

/**
 * 안드로이드는 숨은 페이지를 약 5분 뒤 얼려 기록이 멎는다(실측) → 기록 중에는 앱이 엔진에 «보임» 을 유지한다(KeepWebView).
 * 그동안 document 가 «보임» 이라고 거짓말하지 않게 여기 한 곳에서 덮는다 — 푸시 억제·자동 새로고침·숨은 화면 재연결 금지가 모두 이 값을 본다.
 */
function overrideVisibility({ hidden, released }: { hidden: boolean; released: boolean }): void {
  const d = document as unknown as Record<string, unknown>;
  if (hidden && !released) {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  } else {
    if (!Object.prototype.hasOwnProperty.call(document, 'visibilityState')) return;
    delete d.visibilityState; delete d.hidden;   // 원래(prototype) 값으로
    if (released) return;   // 숨은 채 기록이 끝났다 — 엔진이 진짜 «숨음» 을 스스로 알린다
  }
  document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
}

function switchedOff(): boolean {
  if (!ENABLED) return true;
  try { return localStorage.getItem('planq_reckeep_off') === '1'; } catch { return false; }   // storage-ok: 측정 대조군·긴급 끄기 — 기기 값
}

function usable(info: KeepInfo): boolean {
  if (switchedOff() || !info.backgroundAudio) return false;
  if (info.platform === 'ios' && !(parseInt(info.osVersion, 10) >= MIN_IOS)) return false;
  const kind = getDeviceKind();
  return kind === 'phone' || kind === 'tablet';
}

/** 서버 측정 줄에 싣는 OS 이름 — «ios 18.1». 앱이 아니면 null */
export async function keepOsLabel(): Promise<string | null> {
  const l = await load();
  return l ? `${l.info.platform} ${l.info.osVersion}` : null;
}

/** 앱에 «기록 중» 을 알린다. true = 화면이 꺼져도 이어진다. 실패는 녹음 실패가 아니다(옛 동작으로). ★ 화면이 보일 때만 부른다. */
export async function keepStart(sessionId: number, startedAtMs: number, onLate: () => void): Promise<boolean> {
  const l = await load();
  if (!l || !usable(l.info)) return false;
  const t = (k: string) => i18n.t(`qnote:keep.${k}`) as string;
  const labels: Record<string, string> = {};
  for (const k of ['title', 'body', 'stop', 'stoppedTitle', 'stoppedLost', 'stoppedSilence', 'remindTitle', 'remindBody', 'channelKeep', 'channelAlert']) labels[k] = t(k);
  // 앱이 답을 늦게 하면 기다리지 않는다 — 녹음 시작을 붙잡지 않게. 뒤늦게 켜졌으면 onLate 로 받아들인다
  //   (끄면 느린 폰에서 사용자가 모르는 채 «화면을 끄면 멈춤» 이 된다 — 안드로이드 16 에뮬레이터 실측)
  let late = false;
  const started = l.p.start({ path: `/notes/${sessionId}`, startedAtMs, remindEveryMs: REMIND_EVERY_MS, holdPage: true, labels })
    .then((r) => { if (late && r?.ok) onLate(); return !!r?.ok; }, () => false);
  let timer = 0;
  const timeout = new Promise<boolean>((r) => { timer = window.setTimeout(() => { late = true; r(false); }, 2000); });
  return Promise.race([started, timeout]).finally(() => window.clearTimeout(timer));
}

/** 맥박 — 소리 조각을 받았을 때만. 끊기면 앱이 «멈췄습니다» 를 띄운다 */
export function keepBeat(): void { void load().then((l) => l?.p.beat()).catch(() => { /* noop */ }); }

export function keepStop(alert?: KeepAlert): void { void load().then((l) => l?.p.stop(alert ? { alert } : {})).catch(() => { /* noop */ }); }

/** 알림의 [기록 멈추기] · 마이크 끼어듦(전화 등) — 녹음 엔진이 한 번 건다 */
export function bindKeepEvents(h: { onStop: () => void; onInterrupted: () => void }): void {
  void load().then(async (l) => {
    if (!l) return;
    await l.p.addListener('stopRequested', h.onStop);
    await l.p.addListener('interrupted', h.onInterrupted);
  }).catch(() => { /* noop */ });
}

/** 알림을 눌러 열었다 — 그 노트로 */
export async function bindKeepOpen(go: (path: string) => void): Promise<() => void> {
  const l = await load();
  if (!l) return () => { /* noop */ };
  const h = await l.p.addListener('openPath', ({ path }) => { if (/^\/notes(\/\d+)?$/.test(path)) go(path); });
  return () => { void h.remove(); };
}
