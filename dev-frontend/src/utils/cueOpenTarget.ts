// Cue «○○ 열어 줘» — 서버가 준 키(services/cueOpenScreen)를 실제로 여는 한 곳.
//   별도 창 = 우하단 버튼과 같은 함수 · 메뉴 = 사이드바와 같은 표. 새 여는 길을 만들지 않는다.
import { visibleNavMenus, type NavMenuEntry } from '../config/navMenus';
import { launchDockTool } from '../components/Common/RightDock';
import { openPopout, type PinTool } from './pinHost';
import { canOpenSeparateWindow, isPopoutWindow } from './popout';
import { isNativeApp } from '../services/native';
import { closeQhelper } from './landingMenu';

export const CUE_POPOUTS: Record<string, PinTool> = { popout_task: 'qtask', popout_talk: 'qtalk', popout_note: 'qnote', popout_mail: 'qmail' };

/** 이 자리에서 «별도 창» 으로 뜨나 — 아니면(폰·앱) 같은 화면이 옮겨 간다.
 *  ★ Cue 창은 폭이 440 이라 canOpenSeparateWindow()(768 이하 = 못 연다)가 거짓이다 — 그대로 launchDockTool 을 부르면
 *    창이 안 열리고 Cue 창 자신이 /tasks 로 바뀐다. 분리 창 안에서는 창을 바로 연다. */
export const cueOpensWindow = (): boolean => canOpenSeparateWindow() || (isPopoutWindow() && !isNativeApp());

/** 별도 창을 연다. 열렸으면 true · 브라우저가 막았으면 false.
 *  폰·앱은 같은 화면이 옮겨 가므로 Cue 서랍·전체 검색창을 닫는다(안 닫으면 새 화면을 덮는다 — 2026-12-29). */
export function openCuePopout(tool: PinTool): boolean {
  if (cueOpensWindow()) return !!openPopout(tool);
  launchDockTool(tool);
  closeQhelper();
  return true;
}

/** 키 → 이 사람에게 보이는 메뉴. 안 보이는 메뉴(기능 꺼짐·권한 없음)면 null */
export function cueMenuTarget(key: string, opts: Omit<Parameters<typeof visibleNavMenus>[0], 'scope'>): NavMenuEntry | null {
  return visibleNavMenus({ ...opts, scope: 'workspace' }).find((m) => m.key === key) || null;
}

/** 저절로 열기는 답 하나에 한 번 — 창을 닫았다 열거나 화면이 다시 그려져도 또 열리지 않는다 */
const autoOpened = new Set<number>();
export function claimAutoOpen(at: number | undefined): boolean {
  if (!at || autoOpened.has(at) || Date.now() - at > 5000) return false;
  autoOpened.add(at);
  return true;
}
