// 워크스페이스로 «진짜 전환» 하고 그 워크스페이스에서 마지막에 보던 화면으로 간다 — 한 곳.
//   부르는 곳: 사이드바 스위처(WorkspaceSwitcher) · 데스크탑 앱 단축키 Ctrl/Cmd+1~9(useWorkspaceShortcut).
//   (2026-12-21 · 스위처 안에만 있던 착지 계산을 단축키와 같이 쓰려고 뺐다 — 두 벌이면 착지가 갈린다.)
import { useCallback } from 'react';
import { useAuth, type WorkspaceMembership } from '../contexts/AuthContext';
import { workspaceSwitchLanding, workspaceMenuHome } from '../config/navMenus';
import { lastWorkspacePath, rememberWorkspacePath } from '../utils/workspaceLastPath';

/** @returns 전환 성공 여부. 성공이면 착지 주소로 문서를 다시 연다. */
export function useWorkspaceSwitchTo() {
  const { switchWorkspace } = useAuth();
  return useCallback(async (target: WorkspaceMembership, opts: { from: string; fromAdmin: boolean }): Promise<boolean> => {
    // 플랫폼 관리자 화면에서 고르면 관리자에서 빠져나와 대화로
    if (opts.fromAdmin) {
      const ok = await switchWorkspace(target.business_id);
      if (ok) window.location.href = '/talk';
      return ok;
    }
    // 새 워크스페이스에서 **마지막에 보던 화면**으로 간다(2026-11-26 Irene — 11-18 «보던 메뉴» 를 바꿈).
    //   기억이 없으면 보던 메뉴 첫 화면 → 그것도 안 보이면 /talk. 판정은 전환 응답의 새 역할·메뉴 권한·기능으로.
    const remembered = lastWorkspacePath(target.business_id);
    // 기억이 없으면 후보(보던 메뉴 첫 화면)를 **전환 요청 전에** 남긴다 — 서버의 소켓 알림이 이 창의 응답보다 먼저
    //   다른 창에 닿아, 그 창이 빈 기억을 읽고 /talk 로 가던 것(wssync ① 실측). 권한 판정 뒤 아래에서 확정값으로 고친다.
    if (!remembered) rememberWorkspacePath(target.business_id, workspaceMenuHome(opts.from) || '/talk');
    let landing = '/talk';
    const ok = await switchWorkspace(target.business_id, (u) => {
      landing = workspaceSwitchLanding(opts.from, {
        businessRole: u.business_role || target.role,
        menuLevels: u.menu_levels,
        modules: u.modules,
        canManagePayroll: u.can_manage_payroll, accountSecurity: u.account_security,
      }, '/talk', remembered);
      // 확정 착지를 남긴다(후보가 새 워크스페이스에서 안 보이는 메뉴였으면 여기서 /talk 등으로 고쳐진다)
      rememberWorkspacePath(target.business_id, landing);
    });
    if (ok) window.location.href = landing;
    return ok;
  }, [switchWorkspace]);
}
