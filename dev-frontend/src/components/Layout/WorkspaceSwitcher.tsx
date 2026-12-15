import React, { useEffect, useRef, useState } from 'react';
import { isAdminContext } from '../../stores/tabStore';
import { isNativeApp } from '../../services/native';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useChromeLocation, useChromeNav } from '../../hooks/useChromeNav';
import { useAuth, type WorkspaceMembership } from '../../contexts/AuthContext';
import { workspaceSwitchLanding, workspaceMenuHome } from '../../config/navMenus';
import { lastWorkspacePath, rememberWorkspacePath } from '../../utils/workspaceLastPath';
import PageLinkDialog from '../WorkspacePage/PageLinkDialog';

/**
 * WorkspaceSwitcher (사이드바 전용)
 *
 * 설계 원칙:
 *   - 사이드바 dark teal 팔레트 (#115E59 → #134E4A) 에 녹아드는 투명 버튼
 *   - NavItem 과 동일한 hit area 패턴 (full-width, 16px 좌우 패딩, rgba(255,255,255,0.08) hover)
 *   - 흰 카드 배경 금지 — 사이드바 컨텍스트에 카드가 뜨면 이질적
 *   - 드롭다운도 dark teal 팔레트 유지 (#0B3B36 + 민트 border)
 *   - 역할은 색상 dot + 라벨로만 표시, 컬러풀한 배경 뱃지 없음
 *   - 1개면 read-only 헤드라인, 2개 이상이면 드롭다운
 *   - 전환 시 백엔드 active_business_id 영구 저장 + 페이지 reload (워크스페이스 의존 데이터 리셋)
 */

const ROLE_LABEL_KEY: Record<WorkspaceMembership['role'], string> = {
  owner: 'switcher.role.owner',
  member: 'switcher.role.member',
  client: 'switcher.role.client',
  ai: 'switcher.role.ai',
};
const ROLE_LABEL_FALLBACK: Record<WorkspaceMembership['role'], string> = {
  owner: '관리자',
  member: '멤버',
  client: '고객',
  ai: 'AI',
};
// 역할별 accent dot — 사이드바 민트 팔레트에 어울리는 톤
const ROLE_DOT: Record<WorkspaceMembership['role'], string> = {
  owner: '#FB7185',  // 코랄 (관리자 = 주인 강조)
  member: '#5EEAD4', // 민트 (사이드바 accent 일치)
  client: '#FCD34D', // 황금 (고객 = 외부)
  ai: '#5EEAD4',     // 라벤더
};

// 28px 자리에 원본(운영 916×920 · 55KB)을 받지 않는다 — 우리 심볼 주소면 서버의 작은 webp(`?w=`, 1.5KB).
//   다른 주소(브랜드 설정에 직접 넣은 외부 URL)는 그대로 둔다.
const symbolThumb = (url: string) => (url.startsWith('/api/businesses/symbol/') && !/\.(svg|gif)$/i.test(url) ? `${url}?w=200` : url);

interface Props {
  collapsed?: boolean;
}

const WorkspaceSwitcher: React.FC<Props> = ({ collapsed }) => {
  const { t } = useTranslation('layout');
  const { user, switchWorkspace } = useAuth();
  const location = useChromeLocation();
  const navigate = useChromeNav();
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [pageLinkOpen, setPageLinkOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const handle = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', handle);
    return () => window.removeEventListener('mousedown', handle);
  }, [open]);

  if (!user) return null;
  const workspaces = user.workspaces || [];
  // ★ Fable 감사 F3 (2026-08-28) — 여기서 return null 하면 **좌초 계정이 앱 안에서 빠져나올 수 없다.**
  //   초대 수락 체인이 끊기면(토큰 재사용·만료·쿼터 거부) 로그인은 되는데 워크스페이스가 0개가 된다.
  //   그런데 '새 워크스페이스 만들기' 로 가는 **유일한 문**이 이 컴포넌트 안에 있어서(아래 MenuItem),
  //   그 문을 닫아버리면 사용자는 CS 로만 복구된다. 0개일 때는 숨기지 말고 **만들기로 안내**한다.
  const noWorkspace = workspaces.length === 0 && user.platform_role !== 'platform_admin';

  const isAdminMode = isAdminContext(location.pathname);
  const isPlatformAdmin = user.platform_role === 'platform_admin';
  // 고정 창(브라우저 탭 고정)은 «이 탭의 워크스페이스»(user.business_id)가 지금이다 — is_active 는 정본(다른 창·데스크탑 앱)이다.
  //   보통 창은 둘이 같다. 고정 탭에서 정본 워크스페이스를 고르면 switchWorkspace 가 고정을 풀고 그리로 간다.
  const activeWs = (user.view_pinned ? workspaces.find((w) => w.business_id === Number(user.business_id)) : null)
    || workspaces.find((w) => w.is_active) || workspaces[0] || null;

  // 트리거 표시 — 플랫폼 관리자 모드면 가상 컨텍스트, 아니면 활성 워크스페이스
  const currentDot = isAdminMode ? '#FB7185' : (activeWs ? ROLE_DOT[activeWs.role] : '#94A3B8');
  const currentName = isAdminMode
    ? t('switcher.platformAdmin', '플랫폼 관리자')
    : noWorkspace
      ? t('switcher.noWorkspace', '워크스페이스 없음')
      : (activeWs?.brand_name || '—');
  const currentSub = isAdminMode
    ? t('switcher.platformAdminSub', '전체 워크스페이스·사용자')
    : noWorkspace
      ? t('switcher.noWorkspaceSub', '눌러서 새로 만들기')
      : (activeWs ? t(ROLE_LABEL_KEY[activeWs.role], ROLE_LABEL_FALLBACK[activeWs.role]) : '');

  // 옵션이 2개 이상이면 드롭다운 (워크스페이스 여러 개 OR platform_admin 추가)
  const multiple = workspaces.length > 1 || (isPlatformAdmin && workspaces.length >= 1);

  // ★ 2026-09-11 Irene: "워크스페이스 선택하는 곳에는 알림숫자 필요없어" — 트리거·드롭다운 숫자 모두 제거.
  //   (N+72-6 의 "다른 워크스페이스 unread" 합계는 무엇을 세는지 화면이 설명하지 못했고 목록과도 어긋났다.)

  const roleLabel = (w: WorkspaceMembership) => t(ROLE_LABEL_KEY[w.role], ROLE_LABEL_FALLBACK[w.role]);

  const handleSwitchWs = async (target: WorkspaceMembership) => {
    // 플랫폼 관리자 모드에서 워크스페이스 선택 시: admin 에서 빠져나옴 + 필요시 워크스페이스 전환
    if (isAdminMode) {
      if (activeWs && target.business_id === activeWs.business_id) {
        setOpen(false);
        navigate('/talk');
        return;
      }
      setBusyId(target.business_id);
      const ok = await switchWorkspace(target.business_id);
      setBusyId(null);
      setOpen(false);
      if (ok) window.location.href = '/talk';
      return;
    }
    // 일반 모드 — 기존 동작
    if (activeWs && target.business_id === activeWs.business_id) {
      setOpen(false);
      return;
    }
    // 새 워크스페이스에서 **마지막에 보던 화면**으로 간다(2026-11-26 Irene — 11-18 «보던 메뉴» 를 바꿈).
    //   기억이 없으면 보던 메뉴 첫 화면 → 그것도 안 보이면 /talk. 판정은 전환 응답의 새 역할·메뉴 권한·기능으로.
    const from = location.pathname;
    const remembered = lastWorkspacePath(target.business_id);
    // 기억이 없으면 후보(보던 메뉴 첫 화면)를 **전환 요청 전에** 남긴다 — 서버의 소켓 알림이 이 창의 응답보다 먼저
    //   다른 창에 닿아, 그 창이 빈 기억을 읽고 /talk 로 가던 것(wssync ① 실측). 권한 판정 뒤 아래에서 확정값으로 고친다.
    if (!remembered) rememberWorkspacePath(target.business_id, workspaceMenuHome(from) || '/talk');
    let landing = '/talk';
    setBusyId(target.business_id);
    const ok = await switchWorkspace(target.business_id, (u) => {
      landing = workspaceSwitchLanding(from, {
        businessRole: u.business_role || target.role,
        menuLevels: u.menu_levels,
        modules: u.modules,
        canManagePayroll: u.can_manage_payroll,
      }, '/talk', remembered);
      // 확정 착지를 남긴다(후보가 새 워크스페이스에서 안 보이는 메뉴였으면 여기서 /talk 등으로 고쳐진다)
      rememberWorkspacePath(target.business_id, landing);
    });
    setBusyId(null);
    setOpen(false);
    if (ok) window.location.href = landing;
  };

  const handleSwitchAdmin = () => {
    setOpen(false);
    if (!isAdminMode) navigate('/admin/dashboard');
  };

  // 새 워크스페이스는 «시작하기»(/welcome) 한 화면에서 만든다 — 체험 안내 문장·플랜 고르기가 두 곳에서 갈리지 않게
  //   (2026-11-06 · docs/SIGNUP_START_JOIN_DESIGN.md §2-2 — 옛 만들기 모달은 지웠다). 앱 셸 밖 화면이라 문서 이동.
  const goWelcome = () => { setOpen(false); window.location.assign('/welcome?from=switcher'); };

  return (
    <Container ref={containerRef}>
      <Trigger
        type="button"
        data-testid="ws-switcher-trigger"
        $multiple={!collapsed}
        $collapsed={!!collapsed}
        $admin={isAdminMode}
        onClick={() => {
          if (collapsed) return;
          // 0개면 고를 것이 없다 — 드롭다운을 여는 대신 곧장 만들기로.
          if (noWorkspace) { goWelcome(); return; }
          setOpen((v) => !v);
        }}
        title={t('switcher.tooltip', '워크스페이스 전환') as string}
      >
        {isAdminMode ? (
          <AdminBadge>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2 4l3 12h14l3-12-6 4-4-8-4 8-6-4z"/>
            </svg>
          </AdminBadge>
        ) : activeWs?.brand_logo_url ? (
          <LogoImg src={symbolThumb(activeWs.brand_logo_url)} alt={currentName} />
        ) : (
          <InitialBadge $color={currentDot}>{(currentName || '·').charAt(0).toUpperCase()}</InitialBadge>
        )}
        {!collapsed && (
          <>
            <Info>
              <Name $admin={isAdminMode}>{currentName}</Name>
              <RolePill $admin={isAdminMode}>{currentSub}</RolePill>
            </Info>
            {multiple && (
              <Chevron viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" $open={open}>
                <polyline points="6 9 12 15 18 9" />
              </Chevron>
            )}
          </>
        )}
      </Trigger>

      {open && !collapsed && (
        <Menu role="listbox">
          {workspaces.length > 0 && (
            <>
              <MenuLabel>{t('switcher.menuTitle', '내 워크스페이스')}</MenuLabel>
              {workspaces.map((w) => {
                const isCurrent = !isAdminMode && activeWs && w.business_id === activeWs.business_id;
                const isBusy = busyId === w.business_id;
                return (
                  <MenuItem
                    key={w.business_id}
                    type="button"
                    data-testid={`ws-switcher-item-${w.business_id}`}
                    $current={!!isCurrent}
                    disabled={isBusy}
                    onClick={() => handleSwitchWs(w)}
                  >
                    {w.brand_logo_url ? (
                      <MenuLogoImg src={symbolThumb(w.brand_logo_url)} alt={w.brand_name} />
                    ) : (
                      <MenuInitial $color={ROLE_DOT[w.role]}>{(w.brand_name || '·').charAt(0).toUpperCase()}</MenuInitial>
                    )}
                    <ItemBody>
                      <ItemName>{w.brand_name}</ItemName>
                      <ItemSub>{roleLabel(w)}</ItemSub>
                    </ItemBody>
                    {isCurrent && (
                      <Check viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <polyline points="20 6 9 17 4 12" />
                      </Check>
                    )}
                    {isBusy && <Spinner />}
                  </MenuItem>
                );
              })}
            </>
          )}

          {/* 우리 공개 페이지 — 고객에게 줄 링크를 어디서든(docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §7 ② ⓒ). 고객 역할·관리자 모드에는 없다 */}
          {!isAdminMode && activeWs && activeWs.role !== 'client' && (
            <>
              <MenuDivider />
              <MenuItem type="button" $current={false} data-testid="ws-switcher-public-page"
                onClick={() => { setOpen(false); setPageLinkOpen(true); }}>
                <PlusBadge>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
                </PlusBadge>
                <ItemBody>
                  <ItemName>{t('switcher.publicPage', '우리 공개 페이지')}</ItemName>
                  <ItemSub>{t('switcher.publicPageSub', '고객에게 줄 링크 · QR')}</ItemSub>
                </ItemBody>
              </MenuItem>
            </>
          )}
          {/* App Store 3.1.3(f) — 앱에서는 워크스페이스를 만들지 않는다(2026-11-29 Fable 판정 가) */}
          {!isNativeApp() && (
            <>
              <MenuDivider />
              <MenuItem type="button" $current={false} onClick={goWelcome}>
                <PlusBadge>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                </PlusBadge>
                <ItemBody><ItemName>{t('switcher.createWorkspace', '새 워크스페이스 만들기')}</ItemName></ItemBody>
              </MenuItem>
            </>
          )}

          {isPlatformAdmin && (
            <>
              <MenuDivider />
              <MenuLabel>{t('switcher.adminSection', '시스템')}</MenuLabel>
              <MenuItem
                type="button"
                data-testid="ws-switcher-admin"
                $current={isAdminMode}
                $admin
                onClick={handleSwitchAdmin}
              >
                <Dot $color="#5EEAD4" />
                <ItemBody>
                  <ItemName>{t('switcher.platformAdmin', '플랫폼 관리자')}</ItemName>
                  <ItemSub>{t('switcher.platformAdminSub', '전체 워크스페이스·사용자')}</ItemSub>
                </ItemBody>
                {isAdminMode && (
                  <Check viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="20 6 9 17 4 12" />
                  </Check>
                )}
              </MenuItem>
            </>
          )}
        </Menu>
      )}

      {activeWs && <PageLinkDialog open={pageLinkOpen} onClose={() => setPageLinkOpen(false)} businessId={activeWs.business_id} />}
    </Container>
  );
};

export default WorkspaceSwitcher;

// ─────────────────────────────────────────────
// styles — dark teal sidebar 환경, full-width hit area, 흰 카드 없음
// ─────────────────────────────────────────────
const Container = styled.div`
  position: relative;
`;

// 워크스페이스 카드 — 사이드바에서 살짝 분리된 카드 (border + bg)
// 다크 사이드바(#115E59) 위에 떠있는 형태. 통합검색과 함께 시각적 분리.
// Trigger — 워크스페이스 / 플랫폼 관리자 모드 모두 동일한 teal 톤 (사이드바 일관성)
const Trigger = styled.button<{ $multiple: boolean; $collapsed: boolean; $admin: boolean }>`
  display: flex;
  align-items: center;
  gap: 10px;
  width: calc(100% - 16px);
  margin: 8px;
  padding: 10px 12px;
  background: rgba(255,255,255,0.06);
  border: 1px solid rgba(94,234,212,0.18);
  border-radius: 10px;
  cursor: ${(p) => (p.$multiple ? 'pointer' : 'default')};
  transition: background 0.15s, border-color 0.15s;
  text-align: left;
  color: #FFFFFF;
  ${(p) => p.$collapsed && 'justify-content: center; padding: 8px;'}
  &:hover {
    ${(p) => p.$multiple && 'background: rgba(255,255,255,0.10); border-color: rgba(94,234,212,0.32);'}
  }
`;

// 워크스페이스 로고 (있으면 우선) — 28×28 라운드 8px
const LogoImg = styled.img`
  width: 28px; height: 28px;
  flex-shrink: 0;
  object-fit: cover;
  border-radius: 8px;
  background: #FFFFFF;
  box-shadow: 0 1px 2px rgba(0,0,0,0.15);
`;

// 워크스페이스 이니셜 박스 — 점(Dot) 대체. 역할 색을 반영하면서도 informative
const InitialBadge = styled.span<{ $color: string }>`
  width: 28px; height: 28px;
  flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: ${(p) => p.$color};
  color: #0B3B36;
  border-radius: 8px;
  font-size: 0.8125rem; font-weight: 700;
  letter-spacing: -0.2px;
  box-shadow: 0 1px 2px rgba(0,0,0,0.15);
`;

// AdminBadge — 일반 InitialBadge 와 동일 teal 톤 (사용자 요청: 다른 워크스페이스와 같이)
const AdminBadge = styled.span`
  width: 28px; height: 28px;
  flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #0D9488 0%, #0F766E 100%);
  color: #FFFFFF;
  border-radius: 8px;
  box-shadow: 0 1px 2px rgba(0,0,0,0.15);
`;

// 드롭다운 메뉴 안에서 사용하는 작은 점 (각 워크스페이스 식별)
// 드롭다운 메뉴 안의 심볼 (각 워크스페이스 식별)
const MenuLogoImg = styled.img`
  width: 24px; height: 24px;
  flex-shrink: 0;
  object-fit: cover;
  border-radius: 6px;
  background: #FFFFFF;
  box-shadow: 0 1px 2px rgba(0,0,0,0.15);
`;
const MenuInitial = styled.span<{ $color: string }>`
  width: 24px; height: 24px;
  flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: ${(p) => p.$color};
  color: #0B3B36;
  border-radius: 6px;
  font-size: 0.75rem; font-weight: 700;
  letter-spacing: -0.2px;
  box-shadow: 0 1px 2px rgba(0,0,0,0.15);
`;

const Dot = styled.span<{ $color: string }>`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${(p) => p.$color};
  flex-shrink: 0;
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.06);
`;

const Info = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
`;

const Name = styled.div<{ $admin?: boolean }>`
  font-size: 0.875rem;
  font-weight: 600;
  color: #FFFFFF;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  letter-spacing: -0.1px;
`;

// 역할 pill — 이름 아래 작은 chip 형태로 분리. admin 도 일반 워크스페이스와 동일 teal.
const RolePill = styled.span<{ $admin?: boolean }>`
  display: inline-flex; align-items: center;
  margin-top: 2px;
  padding: 1px 7px;
  font-size: 0.625rem; font-weight: 600;
  color: #5EEAD4;
  background: rgba(94,234,212,0.14);
  border: 1px solid rgba(94,234,212,0.22);
  border-radius: 999px;
  letter-spacing: 0.2px;
  white-space: nowrap;
  align-self: flex-start;
`;

const Chevron = styled.svg<{ $open: boolean }>`
  width: 16px;
  height: 16px;
  color: #5EEAD4;
  transform: rotate(${(p) => (p.$open ? 180 : 0)}deg);
  transition: transform 0.15s;
  flex-shrink: 0;
  opacity: 0.8;
`;

// 드롭다운: 사이드바 풀폭에서 좌우 8px 만 안쪽으로, dark teal 팔레트 유지
const Menu = styled.div`
  position: absolute;
  top: calc(100% + 6px);
  left: 8px;
  right: 8px;
  background: #0B3B36;
  border: 1px solid rgba(94, 234, 212, 0.2);
  border-radius: 12px;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.4);
  padding: 6px;
  z-index: 1100;
  max-height: 360px;
  overflow-y: auto;
  animation: fadeIn 0.12s ease-out;
  @keyframes fadeIn {
    from { opacity: 0; transform: translateY(-4px); }
    to { opacity: 1; transform: translateY(0); }
  }

  &::-webkit-scrollbar { width: 6px; }
  &::-webkit-scrollbar-thumb { background: rgba(94, 234, 212, 0.2); border-radius: 3px; }
`;

const MenuLabel = styled.div`
  padding: 8px 12px 6px;
  font-size: 0.625rem;
  color: rgba(94, 234, 212, 0.6);
  text-transform: uppercase;
  letter-spacing: 0.8px;
  font-weight: 600;
`;

// MenuItem — admin 항목도 일반 워크스페이스와 동일 teal 톤
const MenuItem = styled.button<{ $current: boolean; $admin?: boolean }>`
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 10px 12px;
  background: ${(p) => p.$current ? 'rgba(94, 234, 212, 0.16)' : 'transparent'};
  border: none;
  border-radius: 8px;
  cursor: pointer;
  text-align: left;
  color: ${(p) => (p.$current ? '#FFFFFF' : '#CCFBF1')};
  transition: background 0.1s, color 0.1s;
  &:hover {
    background: ${(p) => p.$current ? 'rgba(94, 234, 212, 0.22)' : 'rgba(255, 255, 255, 0.10)'};
    color: #FFFFFF;
  }
  &:disabled { opacity: 0.6; cursor: wait; }
`;

const MenuDivider = styled.div`
  height: 1px; background: rgba(94, 234, 212, 0.12); margin: 6px 4px;
`;

const ItemBody = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
`;
const ItemName = styled.div`
  font-size: 0.8125rem;
  font-weight: 600;
  color: inherit;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;
const ItemSub = styled.div`
  font-size: 0.6875rem;
  color: #5EEAD4;
  opacity: 0.85;
`;
const Check = styled.svg`
  width: 14px;
  height: 14px;
  color: #5EEAD4;
  flex-shrink: 0;
`;
const Spinner = styled.div`
  width: 12px;
  height: 12px;
  border: 2px solid rgba(94, 234, 212, 0.3);
  border-top-color: #5EEAD4;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  @keyframes spin { to { transform: rotate(360deg); } }
`;

// 새 워크스페이스 만들기 — 메뉴 + 모달
const PlusBadge = styled.span`
  width: 24px; height: 24px; border-radius: 8px; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: rgba(94,234,212,0.16); color: #5EEAD4;
`;
