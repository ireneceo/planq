// 사이드바 «빠른 이동» 즐겨찾기에 밖에서 보내는 신호 한 곳 (2026-12-19) — 우클릭 메뉴·검색 줄 [☆] 가 보낸다.
//   저장은 components/Layout/QuickNav 한 곳이 받는다(가벼운 모듈로 둔다 — 우클릭 메뉴 청크가 QuickNav 를 끌어오지 않게).
export type QuickNavSignal =
  | { action: 'open'; anchor?: HTMLElement | null }
  | { action: 'add-path'; path: string; label?: string | null }
  | { action: 'add-menu'; key: string }
  | { action: 'edit'; id: string }
  | { action: 'remove'; id: string };

export const QUICKNAV_EVENT = 'pq:quicknav';

export function sendQuickNav(detail: QuickNavSignal) {
  try { window.dispatchEvent(new CustomEvent<QuickNavSignal>(QUICKNAV_EVENT, { detail })); } catch { /* SSR */ }
}
