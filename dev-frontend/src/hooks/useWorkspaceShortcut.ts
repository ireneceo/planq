// 데스크탑 앱 — Ctrl+1~9(맥 Cmd+1~9)로 워크스페이스 바로 전환 (2026-12-21)
//   Irene «데스크탑앱에서 워크스페이스별로 따로 열어둘 수 있으면 … 계속 왔다갔다 하는 거 불편해» → Fable 검토
//   (docs/DESKTOP_WORKSPACE_WINDOWS_DESIGN.md) → Irene «권고대로»: 전용 창(A)은 보류, 단축키 빠른 전환(B)만.
//   - 데스크탑 앱 메인 창만: 브라우저에서 Ctrl+1~9 는 브라우저 탭 이동이라 빼앗지 않는다. 팝아웃·고정 창은 제외.
//   - 순서 = 사이드바 워크스페이스 목록 순서(스위처가 같은 번호를 옆에 보인다 — workspaceShortcutLabel).
//   - 전환은 스위처와 같은 한 함수(useWorkspaceSwitchTo) — 착지·저장 대기분 처리 동일.
//   - 입력칸 안에서도 된다(글자를 넣는 키가 아니다). 한글 조합 중·길게 누름은 무시.
import { useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { isDesktopApp } from '../services/native';
import { isPopoutWindow, getPinnedWorkspace } from '../utils/popout';
import { isComposingEvent } from '../utils/imeKey';
import { isAdminContext } from '../stores/tabStore';
import { useWorkspaceSwitchTo } from './useWorkspaceSwitchTo';

function isMacUA(): boolean {
  return typeof navigator !== 'undefined' && /Macintosh|Mac OS X/.test(navigator.userAgent || '');
}

/** 이 창에서 워크스페이스 단축키가 켜지는가 — 데스크탑 앱 메인 창(팝아웃·고정 창 아님) */
export function workspaceShortcutEnabled(): boolean {
  try { return isDesktopApp() && !isPopoutWindow() && !getPinnedWorkspace(); } catch { return false; }
}

/** 목록 index(0부터)의 단축키 표시 — 켜지지 않는 창이거나 10번째부터는 null */
export function workspaceShortcutLabel(index: number): string | null {
  if (index < 0 || index > 8 || !workspaceShortcutEnabled()) return null;
  return isMacUA() ? `⌘${index + 1}` : `Ctrl+${index + 1}`;
}

/** Ctrl/Cmd + 숫자 1~9 인가 → 숫자, 아니면 null */
export function workspaceShortcutIndex(e: KeyboardEvent, mac = isMacUA()): number | null {
  const mod = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
  if (!mod || e.altKey || e.shiftKey) return null;
  const m = /^Digit([1-9])$/.exec(e.code) || /^Numpad([1-9])$/.exec(e.code);
  return m ? Number(m[1]) - 1 : null;
}

/** MainLayout 에서 한 번 — pathname 은 지금 보는 화면(착지 계산용) */
export function useWorkspaceShortcut(pathname: string): void {
  const { user } = useAuth();
  const switchTo = useWorkspaceSwitchTo();
  const state = useRef({ user, pathname, switchTo, busy: false });
  state.current.user = user; state.current.pathname = pathname; state.current.switchTo = switchTo;

  useEffect(() => {
    if (!workspaceShortcutEnabled()) return;
    const onKey = (e: KeyboardEvent) => {
      const idx = workspaceShortcutIndex(e);
      if (idx === null) return;
      if (isComposingEvent(e)) return;
      const s = state.current;
      const list = s.user?.workspaces || [];
      const target = list[idx];
      if (!target) return;
      e.preventDefault();
      if (e.repeat || s.busy) return;
      const fromAdmin = isAdminContext(s.pathname);
      const current = list.find((w) => w.is_active);
      if (!fromAdmin && current && current.business_id === target.business_id) return;   // 이미 여기
      s.busy = true;
      s.switchTo(target, { from: s.pathname, fromAdmin }).finally(() => { s.busy = false; });
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}
