// 우측 패널 접기 단축키 — ⌘/ (mac) · Ctrl+\ (윈도우). 판정은 이 한 함수(Q task·Q talk·Q mail).
// ★ 2026-12-05 (UX 점검 A12): 세 화면이 «Ctrl 또는 ⌘ + / 또는 \» 를 다 받아, 윈도우의 Ctrl+/(= Cue 도움말 단축키,
//   CueHelpDrawer)가 패널 접기와 도움말 열기를 **같이** 했다. 윈도우에서는 Ctrl+\ 만 패널이다.
export const isMacPlatform = (): boolean =>
  typeof navigator !== 'undefined' && navigator.platform.toUpperCase().includes('MAC');

export function isPanelToggleKey(e: KeyboardEvent): boolean {
  if (isMacPlatform()) return e.metaKey && (e.key === '/' || e.key === '\\');
  return e.ctrlKey && !e.metaKey && e.key === '\\';
}
