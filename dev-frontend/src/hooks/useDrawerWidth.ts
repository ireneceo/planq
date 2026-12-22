// 우측 서랍 폭 — 사람이 끌어 정한 값 (2026-12-22, Irene: «우측패널 사이즈 변경이 되는 기능이 안되네»).
//
//   공용 서랍(DetailDrawer)은 **모두 같은 폭 하나**를 쓴다 — 2026-09-13 «우측패널들 가로 사이즈 … 다 똑같이» 를 지킨 채
//   그 하나를 사람이 바꾼다. 화면마다 따로 저장하지 않는다(그러면 다시 «이랬다 저랬다» 가 된다).
//   업무 상세(TaskDetailDrawer)는 원래부터 자기 저장값(qtask_drawer_width)을 쓴다 — 여는 화면이 어디든 useTaskDrawerWidth 로 같은 값.
//   데스크탑(≥1025px)에서만 적용된다 — 태블릿·폰 폭은 DetailDrawer 의 CSS 가 정한다.
import { useCallback, useSyncExternalStore } from 'react';
import type React from 'react';
import { OVERLAY_DRAWER } from '../theme/panelWidth';
import { responsiveDrawerWidth } from '../utils/responsiveDrawer';

const KEY = 'pq_drawer_width';
const TASK_KEY = 'qtask_drawer_width';
/** 넓혀도 왼쪽에 뒤 화면이 이만큼은 남는다(눌러 닫는 자리) — DetailDrawer 의 CSS 와 같은 값 */
export const DRAWER_STRIP = 56;

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
// 끄는 동안의 값(저장 전). 저장소를 못 쓰는 브라우저에서는 이 값이 창이 닫힐 때까지 남는다.
let live: number | null = null;

const clamp = (w: number) => Math.round(Math.min(OVERLAY_DRAWER.savedMax, Math.max(OVERLAY_DRAWER.savedMin, w)));
const save = (key: string, w: number) => { try { localStorage.setItem(key, String(w)); } catch { /* 사파리 프라이빗 */ } }; // storage-ok: 기기 화면 폭 취향
const read = (): number => {
  if (live != null) return live;
  try {
    const v = Number(localStorage.getItem(KEY)); // storage-ok: 기기 화면 폭 취향(사람·워크스페이스와 무관)
    return v > 0 ? clamp(v) : OVERLAY_DRAWER.default;
  } catch { return OVERLAY_DRAWER.default; }
};
const onStorage = (e: StorageEvent) => { if (e.key === KEY) live = null; emit(); };
const subscribe = (fn: () => void) => {
  if (!listeners.size) window.addEventListener('storage', onStorage);
  listeners.add(fn);
  return () => { listeners.delete(fn); if (!listeners.size) window.removeEventListener('storage', onStorage); };
};

/** 공용 서랍 폭 + 왼쪽 끝 손잡이의 끌기 시작 핸들러. 놓을 때 한 번만 저장한다. */
export function useDrawerWidth() {
  const width = useSyncExternalStore(subscribe, read, () => OVERLAY_DRAWER.default);
  const startResize = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    const panel = handle.parentElement;
    if (!panel) return;
    // 포인터를 손잡이가 붙잡는다 — 미리보기(iframe) 위로 지나가도 안 끊기고, 덮개 위에서 놓아도 «바깥 클릭» 이 되지 않는다.
    handle.setPointerCapture(e.pointerId);
    const grab = e.clientX - panel.getBoundingClientRect().left;
    const right = panel.getBoundingClientRect().right;
    const nav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--pq-nav-w')) || 0;
    const room = Math.max(OVERLAY_DRAWER.savedMin, right - nav - DRAWER_STRIP);
    let moved = false;
    document.body.style.userSelect = 'none';
    const onMove = (ev: PointerEvent) => {
      moved = true;
      live = clamp(Math.min(room, right - (ev.clientX - grab)));
      emit();
    };
    const onEnd = () => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('lostpointercapture', onEnd);
      document.body.style.userSelect = '';
      if (moved && live != null) save(KEY, live);
    };
    handle.addEventListener('pointermove', onMove);
    // 놓기·취소·손잡이가 사라짐 — 모두 «붙잡기가 풀림» 하나로 온다
    handle.addEventListener('lostpointercapture', onEnd);
  }, []);
  return { width, startResize };
}

const readTask = () => responsiveDrawerWidth(TASK_KEY);
/** 업무 상세 서랍 폭 — 확인 필요·캘린더에서 열어도 Q Task 와 같은 저장값을 읽고 쓴다. */
export function useTaskDrawerWidth(): [number, (w: number) => void] {
  const width = useSyncExternalStore(subscribe, readTask, () => OVERLAY_DRAWER.default);
  const setWidth = useCallback((w: number) => { save(TASK_KEY, w); emit(); }, []);
  return [width, setWidth];
}
