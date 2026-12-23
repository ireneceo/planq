import { onSocket } from '../../services/socket';
import React, { Suspense, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { BetaChip } from '../Common/BetaChip';   // #449 베타 메뉴 표시(navMenus maturity 한 곳)
import { visibleNavMenus, permKeyForPath } from '../../config/navMenus';
import QuickNav, { QuickNavStarButton } from './QuickNav';   // 사이드바 «빠른 이동» 즐겨찾기 (2026-12-19)   // 0-E — «보이는가» 의 정본
import MenuHiddenPage from '../Common/MenuHiddenPage';
import EditableNavSection, { type MoreRowProps } from './EditableNavSection';   // 사이드바 «메뉴 편집»(2026-10-16)
import { useNavPrefsSave } from '../../hooks/useNavPrefsSave';
import styled, { css } from 'styled-components';
import ContentSkeleton from './ContentSkeleton';
// ⑥ 멀티탭 chrome RR 탈피 — MainLayout 은 router-less zone 후보라 react-router 훅/Link 미사용.
//   TabStore 소비로 전환(미러 모드에서 단일탭 동작 동일). Link → ChromeLink, useLocation/Navigate → chromeNav.
import ChromeLink from '../Tab/ChromeLink'; import MobileTopBar from './MobileTopBar'; import { useMirrorRecording, NoteNavRecording } from '../QNote/RecordingPill'; import { withNavDesc, NavHoverTip } from './SidebarNavDesc'; import TitleHoverTip from '../Common/TitleHoverTip';
import { useChromeLocation, useChromeNav } from '../../hooks/useChromeNav';
import { useWorkspaceShortcut } from '../../hooks/useWorkspaceShortcut';
import { useSearchShortcut } from '../../hooks/useSearchShortcut';
import { useTranslation } from 'react-i18next';
import { displayName } from '../../utils/displayName';
import { useAuth } from '../../contexts/AuthContext';
import LanguageSelector from '../Common/LanguageSelector';
import WorkspaceSwitcher from './WorkspaceSwitcher';
import GlobalSearchModal from '../Common/GlobalSearchModal';
import { launchDockTool } from '../Common/RightDock';
import SidebarStatusSummary from './SidebarStatusSummary';
import TeamPresenceRow from './TeamPresenceRow';
import WorkspaceBillingBanner from './WorkspaceBillingBanner';
import AnnouncementBanner from '../Common/AnnouncementBanner';
import TopNoticeStack from './TopNoticeStack';
import SidebarClock from './SidebarClock';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useNavPressFeedback, useNavWidthVar } from '../../hooks/useNavPressFeedback';
import { useAuthedImageSrc } from '../../hooks/useAuthedImageSrc';
import FocusWidget from '../Focus/FocusWidget';
import { useCueAgentEnabled } from '../../hooks/useCueAgentEnabled';
import { CueSidebarRow } from '../CueAgent/lazy';
import AttendanceWidget from '../Attendance/AttendanceWidget';   // #208 출퇴근
import AttendancePromptHost from '../Attendance/AttendancePromptHost';   // «출근하셨어요?» 묻는 창 — 위젯은 여러 벌이라 메인 창 한 곳(AnnouncementBanner 아래)
import WorkHoursNudgeHost from '../Common/WorkHoursNudgeHost';   // 알림 켠 직후 «근무 시간에만 받을까요?» 한 번(앱·폰 폭 · 직원만)
import FeatureTourReporter from '../Common/FeatureTourReporter';   // 안내방 «기능 안내» — 연 메뉴 신호만(그리는 것 없음)
import UsageReporter from '../Common/UsageReporter';   // 사용 통계 신호(접속·메뉴) — 그리는 것 없음
import PanelHeader, { PanelTitle } from './PanelHeader';
import TabStrip from '../Tab/TabStrip';
import { TABSTRIP_H } from '../../theme/layout';
import { isTabsBeta } from '../../utils/tabsBeta';
import { useTimezones } from '../../hooks/useTimezones';
import { useInboxCount } from '../../hooks/useInboxCount';
import { useAdminInboxCounts } from '../../hooks/useAdminInboxCounts';
import { useNotificationCountState } from '../../hooks/useNotifications';
import NotificationDropdown from '../Common/NotificationDropdown';
import { useWhatsNew } from '../../hooks/useWhatsNew';
import WhatsNewDropdown from '../Common/WhatsNewDropdown';
import { useUnreadTotal } from '../../hooks/useUnreadTotal';
import { useGlobalBadge } from '../../hooks/useGlobalBadge';
import { setTabScope, setTabScopeBusiness, tabScopeOf, isAdminContext } from '../../stores/tabStore'; import AccountSwitcher from './AccountSwitcher'; import { useRememberWorkspacePath } from '../../hooks/useRememberWorkspacePath';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useEscapeStack } from '../../hooks/useEscapeStack';
import { useAppShellLock } from '../../hooks/useAppShellLock';
import { mediaTablet } from '../../theme/breakpoints';
import InstallPromptBanner from '../Common/InstallPromptBanner'; import WidgetGuideCard from '../Common/WidgetGuideCard'; import ArrivalCheckNotice from '../Common/ArrivalCheckNotice';
import PushPromptBanner from '../Common/PushPromptBanner';
import { isNativeApp, isDesktopApp } from '../../services/native';
import i18n from '../../i18n';
import {
  IconDashboard, IconTodo, IconTalk, TALK_BUBBLE_PATH, IconTask,
  IconProject, IconCalendar, IconNote, IconFile, IconDownload, IconDocs,
  IconBill, IconMail, IconSale, IconInsights, IconGear, IconShield,
  IconBell, IconBuilding, IconReceipt, IconCreditCard, IconMembers, IconUsers,
  IconPlug, IconIdCard, IconSliders, IconInbox, IconBusinesses, IconStatsTime,
  IconInfo, IconVault, IconSignature, IconAttendance, IconPayroll, IconFeedback,
  IconStatsProfit, IconStatsTeam, IconStatsFinance, IconStatsReports, IconStatsOverview, IconChevronLeft,
  IconChevronRight, IconLogout, IconClose,
} from './navIcons';
import { actsAsPlatformAdmin } from '../../utils/platformRole';

// ─────────────────────────────────────────────────────────────
// localStorage
// ─────────────────────────────────────────────────────────────
const LS_COLLAPSED = 'planq.sidebar.collapsed';
const readLS = (key: string, defaultValue: boolean): boolean => {
  try {
    const v = localStorage.getItem(key);
    return v === null ? defaultValue : v === 'true';
  } catch { return defaultValue; }
};
const writeLS = (key: string, value: boolean) => {
  try { localStorage.setItem(key, String(value)); } catch { /* noop */ }
};

// ─────────────────────────────────────────────────────────────
// Width constants
// ─────────────────────────────────────────────────────────────
const SIDEBAR_W_OPEN = 220;
const SIDEBAR_W_COLLAPSED = 64;
const SECONDARY_W = 220;
const SECONDARY_COLLAPSED_W = 56;   // 아이콘 strip 모드 폭
const SECONDARY_COLLAPSED_KEY = 'planq.secondaryCollapsed';

// ─────────────────────────────────────────────────────────────
// Styled — Sidebar (1뎁스)
// ─────────────────────────────────────────────────────────────

const LayoutContainer = styled.div`
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  background-color: #F8FAFC;
  -webkit-font-smoothing: antialiased;
  /* N+31 — viewport 단위 vvh 일관화.
     N+29 가 height:100% 로 toolbar 흔들림은 잡았으나 모바일 PWA 에서
     body(정적 layout viewport) ≠ Layout(동적 vvh) 으로 빈 공간 회귀.
     LayoutContainer 도 vvh 단위로 맞춰 자식 Layout 과 동기화. */
  height: var(--vvh, 100dvh);
  display: flex;
  flex-direction: column;
  overflow: hidden;
`;

const Sidebar = styled.div<{ $isOpen?: boolean; $isCollapsed?: boolean; $tabMode?: boolean }>`
  position: fixed; top: 0; left: 0;   /* 사이드바는 위→아래 통짜 (탭바가 덮지 않음). 탭바는 사이드바 오른쪽부터 */
  /* 데스크탑/태블릿에서도 상태바 자리를 비운다 — 옛 규칙은 모바일 드로어(mediaTablet)에만 있어
     태블릿 가로에서 로고가 시계·배터리에 겹쳤다 (2026-09-06). 웹은 safe-top 0 이라 무변화. */
  padding-top: var(--pq-safe-top, 0px);
  box-sizing: border-box;
  width: ${props => props.$isCollapsed ? `${SIDEBAR_W_COLLAPSED}px` : `${SIDEBAR_W_OPEN}px`};
  height: 100vh;
  background: linear-gradient(180deg, #115E59 0%, #134E4A 100%);
  z-index: 100; display: flex; flex-direction: column;
  transition: width 0.25s ease; overflow-x: hidden;
  ${mediaTablet} {
    transform: translateX(${props => props.$isOpen ? '0' : '-100%'});
    /* ★ 2026-09-29 #441 — 열린 메뉴는 **맨 위**다. 헤더의 햄버거는 우측패널(130)·Q helper(1001)가
       떠 있어도 보이므로 누를 수 있는데, 메뉴가 100 층이면 그 패널들 **뒤로** 열려 아무 일이
       없는 것처럼 보였다. 가운데 모달(1100↑)은 헤더까지 덮어 햄버거를 누를 수 없으니 그 아래면 된다. */
    /* ★ 10-18 — 폰은 위로 뜨는 창도 머리줄 아래(--pq-popup-top)라 햄버거가 눌린다 → 열린 메뉴는 그 창들(최고 9999)보다 위. */
    ${props => props.$isOpen ? 'z-index: 10060;' : ''}
    width: 240px; transition: transform 0.3s, width 0.3s ease;
    /* 높이는 --vvh(=visualViewport.height, main.tsx 가 계속 sync) 하나로 잡는다.
       ★ -webkit-fill-available 을 쓰지 않는다 — WKWebView 에서 이 값은 가시영역이 아니라
       다른 박스를 따라가, 메뉴 아래가 잘리고(흰 띠) 남는 공간이 생겼다(2026-08-25 iOS 앱 실측).
       상단 상태바·하단 홈 인디케이터 영역까지 배경(teal 그라데이션)이 닿도록 padding 으로 확장. */
    /* ★ 높이를 계산하지 않는다 — 위아래 끝에 고정한다.
       뷰포트 값(100dvh·-webkit-fill-available·--vvh)이 실제 WebView 높이와 1px 이라도 다르면
       그 차이가 아래쪽 흰 여백으로 보인다. top/bottom 을 둘 다 박으면 계산 자체가 사라진다
       (Irene: "좌측메뉴 열면 아래 흰여백"). 배경 그라데이션도 끝까지 닿는다. */
    top: 0;
    bottom: 0;
    height: auto;
    /* ★ 2026-08-25 (Irene: "좌측메뉴 열면 좌측 로고가 올라가버려서 안보여")
       위아래 끝에 박으면 배경은 끝까지 닿지만, **내용까지 상태바 밑으로 들어간다.**
       아래쪽(safe-bottom)만 처리하고 위쪽을 빼 둬서 로고가 노치에 가렸다.
       모바일 헤더(MobileHeader)가 쓰는 것과 **같은 규칙**을 적용한다 — 그래야 로고가
       앱 헤더와 같은 높이에 선다. 규칙을 한쪽에만 넣으면 이렇게 어긋난다. */
    padding-top: var(--pq-safe-top, 0px);
    padding-bottom: var(--pq-safe-bottom, 0px);
    box-sizing: border-box;
  }
`;

const SidebarHeader = styled.div<{ $isCollapsed?: boolean }>`
  padding: 14px 16px;   /* 워크스페이스 선택 위아래 선 제거(Irene) — 콘텐츠 라인과 연결 안 돼 빼는 게 맞음 */
  flex-shrink: 0; height: 60px;
  display: flex; align-items: center;
  justify-content: ${props => props.$isCollapsed ? 'center' : 'space-between'};
  gap: 8px;
  ${mediaTablet} { justify-content: space-between; }
`;

const Logo = styled.img`
  width: 80px; height: auto; max-height: 32px; object-fit: contain;
  display: block; user-select: none; flex-shrink: 0;
`;

/* N+63 — 사이드바 헤더 우측 버튼 그룹 (종 + 토글). 묶음 정렬 + 작은 gap. */
const HeaderActions = styled.div`
  display: flex; align-items: center; gap: 2px;
  margin-left: auto;
`;

/* N+63 — 시인성·세련도 강화. circle bg + 굵은 chevron + hover scale/translate.
   옛: 18×18 stroke 2.2 + subtle hover → 사용자 호소 "너무 얇아서 알기 어려움".
   새: 32×32 클릭 영역 + 28×28 circle bg (always visible) + 20×20 chevron stroke 2.6 + hover 시 scale 1.08 + 화살표 방향 살짝 translate. */
/* N+63 — 사이드바 헤더 종 모양 (알림 feed dropdown trigger). 좌측 메뉴 숫자 (확인필요) 와 분리.
   심플 디자인 — circle bg 제거, transparent 평소 + subtle hover. 옆 SidebarToggleButton 과 페어. */
const BellButton = styled.button`
  position: relative;
  width: 32px; height: 32px;
  /* #406 — 폰에서는 44×44. 같은 헤더 줄의 닫기 버튼(MobileCloseButton)이 44 라
     32 로 두면 나란한 아이콘의 높이가 눈에 띄게 어긋난다(실측: 알림 32px ↔ 메뉴 닫기 44px,
     전 페이지 공통). 터치 타겟 최소치(44)도 이쪽이 맞다 — CLAUDE.md 반응형 원칙 2. */
  ${mediaTablet} { width: 44px; height: 44px; }
  background: transparent;
  border: none;
  cursor: pointer; padding: 0;
  display: flex; align-items: center; justify-content: center;
  color: #99F6E4;
  border-radius: 8px;
  transition: background 0.15s, color 0.15s;
  &:hover { background: rgba(255, 255, 255, 0.10); color: #FFFFFF; }
  &:active { background: rgba(255, 255, 255, 0.18); }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;
const BellBadge = styled.span`
  position: absolute; top: 0; right: 0;
  min-width: 14px; height: 14px; padding: 0 3px;
  background: #F43F5E; color: #FFFFFF;
  border-radius: 999px;
  font-size: 0.5625rem; font-weight: 700; line-height: 14px;
  display: inline-flex; align-items: center; justify-content: center;
  border: 1.5px solid #115E59;
`;

/* N+63 — 사이드바 헤더 토글. BellButton 과 페어 — 동일 톤 (transparent + subtle hover bg).
   옛 circle bg 두 개 무거움 → 심플 transparent. chevron nudge 시인성 유지. */
const SidebarToggleButton = styled.button`
  width: 32px; height: 32px;
  /* #406 — 폰에서는 44×44. 같은 헤더 줄의 닫기 버튼(MobileCloseButton)이 44 라
     32 로 두면 나란한 아이콘의 높이가 눈에 띄게 어긋난다(실측: 알림 32px ↔ 메뉴 닫기 44px,
     전 페이지 공통). 터치 타겟 최소치(44)도 이쪽이 맞다 — CLAUDE.md 반응형 원칙 2. */
  ${mediaTablet} { width: 44px; height: 44px; }
  background: transparent;
  border: none;
  cursor: pointer; padding: 0;
  display: flex; align-items: center; justify-content: center;
  color: #99F6E4;
  border-radius: 8px;
  transition: background 0.15s, color 0.15s;
  &:hover {
    background: rgba(255, 255, 255, 0.10);
    color: #FFFFFF;
  }
  &:hover svg { animation: chevronNudge 0.6s ease infinite; }
  &:active { background: rgba(255, 255, 255, 0.18); }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
  svg { width: 16px; height: 16px; transition: transform 0.15s ease; }
  @keyframes chevronNudge {
    0%, 100% { transform: translateX(0); }
    50% { transform: translateX(2px); }
  }
  @media (prefers-reduced-motion: reduce) {
    &:hover svg { animation: none; }
  }
  ${mediaTablet} { display: none; }
`;

const MobileCloseButton = styled.button`
  display: none;
  background: none; border: none; cursor: pointer; padding: 6px;
  align-items: center; justify-content: center;
  color: #CCFBF1; border-radius: 6px; transition: all 0.2s;
  min-width: 44px; min-height: 44px;
  &:hover { background: rgba(255, 255, 255, 0.08); color: #FFFFFF; }
  svg { width: 20px; height: 20px; }
  ${mediaTablet} { display: flex; }
`;

const SidebarNav = styled.nav`
  padding: 8px 0 24px 0; flex: 1; overflow-y: auto; overflow-x: hidden;
  /* 폰에서는 아래 24px 이 메뉴 한 줄만큼의 손실이다. 스크롤 영역이라 여백이 없어도 답답하지 않다. */
  ${mediaTablet} { padding-bottom: 8px; }
  &::-webkit-scrollbar { width: 6px; }
  &::-webkit-scrollbar-track { background: transparent; }
  &::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.2); border-radius: 3px; }
`;

// 검색 + Cue 한 줄 — 위쪽 여백은 행이 갖는다(개별 버튼이 아니라).
const QuickRow = styled.div`
  display: flex; align-items: stretch; width: 100%; margin-top: 8px;
`;
const QuickDivider = styled.span`
  width: 1px; flex-shrink: 0; margin: 6px 0;
  background: rgba(255,255,255,0.14);
`;

// 통합 검색 — NavItem 과 동일한 메뉴 항목 스타일 (input 형태 X, 클릭만 하는 메뉴)
const GlobalSearchTrigger = styled.button`
  display: flex; align-items: center;
  flex: 1; min-width: 0;
  padding: 4px 8px 4px 16px;
  min-height: 28px;
  background: transparent;
  border: none;
  color: #CCFBF1; cursor: pointer;
  font-size: 0.8125rem; font-weight: 500;
  transition: all 0.15s;
  text-align: left;
  white-space: nowrap;
  &:hover { background: rgba(255,255,255,0.08); color: #FFFFFF; }
  &:focus-visible { outline: 2px solid rgba(94,234,212,0.4); outline-offset: -2px; }
  ${mediaTablet} { padding: 6px 8px 6px 16px; min-height: 40px; font-size: 0.875rem; }
`;
// Cue — 검색과 같은 높이·같은 톤. 색만 포인트(Coral)로 구분한다.
const CueTrigger = styled.button`
  display: flex; align-items: center; gap: 6px;
  flex-shrink: 0;
  padding: 4px 14px 4px 12px;
  background: transparent; border: none;
  color: #FDA4AF; cursor: pointer;
  font-size: 0.8125rem; font-weight: 600;
  transition: all 0.15s;
  white-space: nowrap;
  &:hover { background: rgba(255,255,255,0.08); color: #FFFFFF; }
  &:focus-visible { outline: 2px solid rgba(253,164,175,0.5); outline-offset: -2px; }
  ${mediaTablet} { padding: 6px 14px; min-height: 40px; font-size: 0.875rem; }
`;
const CueIconSvg = styled.svg` width: 17px; height: 17px; flex-shrink: 0; `;
const CueLabel = styled.span` line-height: 1; `;

const SearchIconSvg = styled.svg`
  width: 20px; flex-shrink: 0;
  margin-right: 10px;
  color: #5EEAD4;
`;
// 이름 + ⌘K — 자리가 모자라면(별 버튼이 같이 설 때) ⌘K 가 둘째 줄로 밀려 잘려 안 보인다. 옆 버튼 밑으로 삐져나가지 않는다.
const SearchText = styled.span`
  flex: 1; min-width: 0; height: 1.25rem; line-height: 1.25rem; overflow: hidden;
  display: flex; flex-wrap: wrap; align-items: center; align-content: flex-start; justify-content: space-between; column-gap: 8px;
  > span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
`;
const SearchKbd = styled.kbd`
  font-size: 0.625rem; font-family: inherit; font-weight: 600;
  padding: 1px 5px;
  background: rgba(94,234,212,0.10);
  border: 1px solid rgba(94,234,212,0.18);
  border-radius: 4px;
  color: rgba(94,234,212,0.8); line-height: 0.875rem;
  /* 키보드 단축키 힌트 — 터치/모바일에선 무의미하므로 숨김 */
  @media (hover: none), (max-width: 640px) { display: none; }
`;

const NavSection = styled.div`
  margin-bottom: 0;
  /* 메뉴 편집 연필 — 데스크탑은 칸에 마우스를 올릴 때만(평소엔 조용히). 태블릿·폰은 늘 보인다(올릴 마우스가 없다).
     ★ 터치 기기는 폭이 넓어도(iPad 가로 1180~1366) 뺀다 — 탭이 :hover 를 켜 연필이 나타나면 iPad Safari 는 그 탭을
       «마우스 올림» 으로 먹고 click 을 안 보낸다(메뉴를 두 번 눌러야 이동, 2026-10-22). 술어는 ChatPanel 도구줄과 같은 뜻(Level 4 문법 — 못 읽는 옛 브라우저는 규칙을 버려 연필이 늘 보인다). */
  @media (min-width: 1025px) and (not ((hover: none) and (pointer: coarse))) {
    .pq-nav-edit { opacity: 0; transition: opacity 0.15s; }
    &:hover .pq-nav-edit, &:focus-within .pq-nav-edit, .pq-nav-edit:focus-visible { opacity: 1; }
  }
`;

// 칸 제목 + 편집 버튼 한 줄 — 제목만 있을 때(NavTitle 단독)와 높이가 같게 여백을 나눈다
const NavTitleRow = styled.div`
  display: flex; align-items: center; justify-content: space-between;
  margin-top: 15px; margin-bottom: 1px; padding-right: 8px;
  & > div { margin: 0; flex: 1; min-width: 0; }
  ${mediaTablet} { margin-top: 6px; margin-bottom: 0; }
`;

const NavTitle = styled.div<{ $isCollapsed?: boolean }>`
  color: rgba(204, 251, 241, 0.5); font-size: 0.6875rem; font-weight: 600;
  text-transform: uppercase; letter-spacing: 0.5px;
  padding: 0 16px; margin-bottom: 6px; margin-top: 20px;
  ${props => props.$isCollapsed && css`
    @media (min-width: 769px) {
      padding: 0;
      margin-top: 12px;
      margin-bottom: 4px;
      height: 1px;
      background: rgba(255, 255, 255, 0.08);
      color: transparent;
      overflow: hidden;
    }
  `}
`;

const navItemCss = css<{ $active?: boolean; $isCollapsed?: boolean }>`
  position: relative;
  display: flex; align-items: center;
  padding: ${props => props.$isCollapsed ? '6px 0' : '4px 16px'};
  justify-content: ${props => props.$isCollapsed ? 'center' : 'flex-start'};
  color: #CCFBF1; text-decoration: none; transition: all 0.15s;
  font-size: 0.8125rem; font-weight: 500;
  min-height: ${props => props.$isCollapsed ? '36px' : '28px'};
  white-space: nowrap;
  &:hover { background: rgba(255, 255, 255, 0.08); color: #FFFFFF; }
  ${props => props.$active && `
    color: #FFFFFF;
    background: #0F766E;
    font-weight: 600;
  `}
  /* 손가락이 닿는 순간 눌린 티 — 회색 탭 번쩍임 대신 메뉴 색으로. 폭이 아니라 터치 기기로 가른다(iPad 가로는 1025px 이상) */
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  @media (hover: none) and (pointer: coarse) { &:active { background: rgba(255, 255, 255, 0.16); } }
  /* 서랍(≤1024) 한 줄 40px — 44 는 줄 사이가 너무 떠 보였다(2026-12-20 Irene «위아래 간격이 너무 넓은 거 아니야?»). 터치 하한 40 은 지킨다 */
  ${mediaTablet} {
    padding: 6px 16px;
    justify-content: flex-start;
    min-height: 40px;
    font-size: 0.875rem;
    &:active { background: rgba(255, 255, 255, 0.16); }
  }
`;
const NavItem = withNavDesc(styled(ChromeLink).attrs({ paintFirst: true })<{ $active?: boolean; $isCollapsed?: boolean }>`${navItemCss}`);   // 메뉴 설명 표식(SidebarNavDesc)
// «더보기 (n)» 줄 — 메뉴 줄과 같은 모양(같은 css 한 벌)의 버튼
const NavMoreBtn = styled.button<{ $active?: boolean; $isCollapsed?: boolean }>`
  ${navItemCss}
  width: 100%; border: none; background: transparent; cursor: pointer; font-family: inherit; text-align: left;
  color: rgba(204, 251, 241, 0.7);
`;

const NavIcon = styled.span<{ $isCollapsed?: boolean }>`
  width: 20px;
  margin-right: ${props => props.$isCollapsed ? '0' : '10px'};
  display: flex;
  align-items: center; justify-content: center; font-size: 0.9375rem;
  color: #5EEAD4;
  ${mediaTablet} { margin-right: 10px; }
`;

const NavLabel = styled.span<{ $isCollapsed?: boolean }>`
  ${props => props.$isCollapsed && css`
    @media (min-width: 1025px) { display: none; }
  `}
`;

// 메뉴 이름 옆 보조 표시(작은 회색 글씨) — 이름을 길게 만들지 않고 성격만 알린다
const NavSubTag = styled.span`
  margin-left: 6px; font-size: 0.6875rem; font-weight: 500; color: #94a3b8;
`;

// 인박스 미처리 카운트 — pill 배지 (확장 상태) / 작은 dot (collapsed 상태)
// 통일 정책: 모든 알림 카운트는 숫자만 표시. 점 표시 X (Irene 명시).
// 사이드바 expanded — 메뉴 라벨 우측 inline. collapsed — 아이콘 우상단 absolute (NavItem 안).
// data-nav-badge — 메뉴 편집 줄(EditableNavSection)이 숫자를 감추는 손잡이(편집 중엔 숫자가 화살표를 가린다)
const InboxBadge = styled.span.attrs(() => ({ 'data-nav-badge': '' } as React.HTMLAttributes<HTMLSpanElement>))<{ $collapsed?: boolean }>`
  margin-left: auto;
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 20px; height: 18px; padding: 0 6px;
  background: #F43F5E; color: #FFFFFF;
  font-size: 0.625rem; font-weight: 700; line-height: 1;
  border-radius: 999px;
  ${p => p.$collapsed && `
    position: absolute;
    top: 2px;
    right: 2px;
    margin-left: 0;
    min-width: 16px;
    height: 14px;
    padding: 0 4px;
    font-size: 0.5625rem;
    pointer-events: none;
  `}
`;

// 사이드바 «메뉴 편집»에서 숨긴 메뉴를 모아 둔 줄. 접혀 있으면 숨긴 메뉴들의 숫자 합을 배지로 보인다
//   (숨겼다고 숫자가 사라지면 «확인 필요» 와 메뉴 배지 합이 어긋나 보인다 — 숫자 배지 계약).
function NavMoreRow({ expanded, hiddenCount, badge, onClick, section, isCollapsed }: MoreRowProps & { section: string; isCollapsed: boolean }) {
  const { t } = useTranslation('layout');
  const label = expanded ? t('nav.lessMenus', '접기') : t('nav.moreMenus', { count: hiddenCount, defaultValue: '더보기 ({{count}})' });
  return (
    <NavMoreBtn type="button" $isCollapsed={isCollapsed} onClick={onClick} aria-expanded={expanded}
      data-testid={`nav-more-${section}`} title={isCollapsed ? label : undefined}>
      <NavIcon $isCollapsed={isCollapsed}>
        {expanded ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="18 15 12 9 6 15"/></svg>
        ) : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg>
        )}
      </NavIcon>
      <NavLabel $isCollapsed={isCollapsed}>{label}</NavLabel>
      {badge > 0 && (
        <InboxBadge $collapsed={isCollapsed} data-testid={`nav-badge-more-${section}`}
          aria-label={t('nav.moreBadge', { count: badge, defaultValue: '숨긴 메뉴 {{count}}건' }) as string}>
          {badge > 99 ? '99+' : badge}
        </InboxBadge>
      )}
    </NavMoreBtn>
  );
}

// ─────────────────────────────────────────────────────────────
// SecondaryPanel — 2뎁스 (통계·분석 / 워크스페이스 전용)
// ─────────────────────────────────────────────────────────────

const SecondaryPanel = styled.aside<{ $sidebarW: number; $collapsed: boolean; $tabMode?: boolean }>`
  position: fixed; top: ${props => (props.$tabMode ? 'var(--pq-chrome-top, 40px)' : 'var(--pq-safe-top, 0px)')};
  left: ${props => props.$sidebarW}px;
  width: ${props => props.$collapsed ? SECONDARY_COLLAPSED_W : SECONDARY_W}px;
  height: ${props => (props.$tabMode ? 'calc(100vh - var(--pq-chrome-top, 40px))' : 'calc(100vh - var(--pq-safe-top, 0px))')};
  background: #FFFFFF;
  border-right: 1px solid #E2E8F0;
  z-index: 90;
  display: flex; flex-direction: column;
  transition: left 0.25s ease, width 0.25s ease;
  ${mediaTablet} { display: none; }
`;

const SecondaryBody = styled.div`
  flex: 1; overflow-y: auto; padding: 10px 0;
  &::-webkit-scrollbar { width: 6px; }
  &::-webkit-scrollbar-track { background: transparent; }
  &::-webkit-scrollbar-thumb { background: rgba(15, 23, 42, 0.12); border-radius: 3px; }
`;

// SecondaryPanel(데스크탑 설정) 그룹 구분 라벨 — 워크스페이스 설정 / 개인 설정
const SecondaryGroupLabel = styled.div`
  display: flex; align-items: center; gap: 7px;
  padding: 12px 16px 6px 20px;
  font-size: 0.6875rem; font-weight: 800; letter-spacing: 0.5px; text-transform: uppercase;
  color: #64748B;
  &::before { content: ''; width: 5px; height: 5px; border-radius: 50%; background: #14B8A6; flex-shrink: 0; }
  &:not(:first-child) { margin-top: 8px; border-top: 1px solid #F1F5F9; padding-top: 14px; }
`;

const SecondaryNavItem = styled(ChromeLink)<{ $active?: boolean; $collapsed?: boolean }>`
  display: flex; align-items: center; gap: 10px;
  padding: 9px 20px;
  color: #334155; text-decoration: none;
  font-size: 0.8125rem; font-weight: 500;
  transition: all 0.15s;
  border-left: 3px solid transparent;
  svg { width: 16px; height: 16px; color: #64748B; flex-shrink: 0; }
  &:hover { background: #F1F5F9; color: #0F172A; }
  ${props => props.$active && css`
    background: #F0FDFA;
    color: #0F766E;
    font-weight: 600;
    border-left-color: #0F766E;
    svg { color: #0F766E; }
  `}
  /* collapsed 모드: 아이콘만 가운데, 텍스트는 font-size:0 으로 숨김 */
  ${props => props.$collapsed && css`
    justify-content: center;
    padding: 10px 0;
    gap: 0;
    font-size: 0;
    svg { font-size: initial; width: 18px; height: 18px; }
    border-left-width: 0;
    border-right: 3px solid transparent;
    ${props.$active && css`border-right-color: #0F766E;`}
  `}
`;

/* N+63 — light bg 위 circle + hover scale/nudge. SidebarToggleButton 의 light variant. */
const SecondaryCloseButton = styled.button`
  width: 32px; height: 32px;
  flex-shrink: 0;
  background: #F8FAFC;
  border: 1px solid #E2E8F0;
  cursor: pointer; padding: 0;
  display: flex; align-items: center; justify-content: center;
  color: #475569; border-radius: 50%;
  transition: background 0.18s ease, border-color 0.18s ease, color 0.18s ease, transform 0.18s ease;
  &:hover {
    background: #F0FDFA;
    border-color: #5EEAD4;
    color: #0F766E;
    transform: scale(1.08);
  }
  &:hover svg { animation: chevronNudge 0.6s ease infinite; }
  &:active { transform: scale(0.96); }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
  svg { width: 16px; height: 16px; transition: transform 0.18s ease; }
  @keyframes chevronNudge {
    0%, 100% { transform: translateX(0); }
    50% { transform: translateX(2px); }
  }
  @media (prefers-reduced-motion: reduce) {
    transition: none;
    &:hover { transform: none; }
    &:hover svg { animation: none; }
    &:active { transform: none; }
  }
`;

// ─────────────────────────────────────────────────────────────
// Footer / Mobile
// ─────────────────────────────────────────────────────────────

const SidebarFooter = styled.div<{ $isCollapsed?: boolean }>`
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  padding: ${props => props.$isCollapsed ? '10px 6px' : '12px 16px'};
  flex-shrink: 0;
  ${props => props.$isCollapsed && css`
    @media (min-width: 1025px) {
      display: flex; flex-direction: column; align-items: center; gap: 8px;
    }
  `}
  ${mediaTablet} {
    padding: 10px 16px;
    /* ★ safe-bottom 을 여기서 **다시** 더하지 않는다 — Sidebar 가 이미
       padding-bottom: var(--pq-safe-bottom) 을 갖고 있어 두 번 잡혔다.
       홈 인디케이터가 있는 기기에서 그 차이가 그대로 아래 빈 공간이 된다
       (Irene: "좌측메뉴 하단에 여백이 너무 많아"). */
    display: block;
  }
`;

// 하단 블록 접기 손잡이 — 메뉴 항목과 글자 시작선을 맞춘다(좌우 여백은 SidebarFooter 가 갖는다).
// 펼친 카드 아래 접기 — 화살표 대신 글자(무엇을 하는지 바로 읽힌다)
const StatusCollapse = styled.button`
  display: block; margin: 2px 0 4px auto; padding: 2px 4px;
  background: none; border: none; cursor: pointer;
  color: rgba(255,255,255,0.55); font-size: 0.6875rem; font-weight: 500;
  &:hover { color: rgba(255,255,255,0.9); text-decoration: underline; }
  &:focus-visible { outline: 2px solid rgba(255,255,255,0.5); outline-offset: 2px; border-radius: 4px; }
`;
// 펼쳐도 하단이 화면을 다 먹지 않게 — 넘치면 **이 안에서** 스크롤한다.
//   이것이 없으면 창을 줄였을 때 메뉴가 다시 밀려난다(접기만으로는 부족하다).
const StatusSlot = styled.div`
  max-height: min(46vh, 260px);
  overflow-y: auto; overflow-x: hidden;
  &::-webkit-scrollbar { width: 6px; }
  &::-webkit-scrollbar-track { background: transparent; }
  &::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.2); border-radius: 3px; }
`;

const UserAvatar = styled.div`
  width: 32px; height: 32px; border-radius: 9px;
  background: #0F766E; color: #FFFFFF;
  display: flex; align-items: center; justify-content: center;
  font-size: 0.8125rem; font-weight: 600; flex-shrink: 0;
  overflow: hidden;
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
`;
// N+63 — 옛 UserInfo/UserName/UserRoleText/LogoutButton 제거 (UserMenuButton 통합으로 대체)

const CollapsedAvatarButton = styled.button`
  background: none; border: none; padding: 0; cursor: pointer;
  width: 36px; height: 36px; border-radius: 10px;
  background: #0F766E; color: #FFFFFF;
  display: flex; align-items: center; justify-content: center;
  font-size: 0.875rem; font-weight: 600;
  overflow: hidden;
  transition: all 0.15s;
  &:hover { background: #0D5E56; }
  img { width: 100%; height: 100%; object-fit: cover; display: block; }
`;

const CollapsedLogoutIcon = styled.button`
  background: none; border: 1px solid rgba(255, 255, 255, 0.15);
  padding: 8px; cursor: pointer; border-radius: 6px;
  color: #CCFBF1; display: flex; align-items: center; justify-content: center;
  transition: all 0.15s;
  &:hover { background: rgba(220, 38, 38, 0.15); color: #FCA5A5; border-color: rgba(220, 38, 38, 0.3); }
  svg { width: 14px; height: 14px; }
`;

// N+63 — UserMenu 통합 컴포넌트
const UserMenuWrap = styled.div`
  position: relative;
`;
const UserMenuButton = styled.button`
  width: 100%; padding: 6px 8px;
  display: flex; align-items: center; gap: 8px;
  background: transparent; border: 1px solid transparent;
  border-radius: 8px; cursor: pointer; color: #FFFFFF;
  transition: background 0.15s, border-color 0.15s;
  &:hover { background: rgba(255, 255, 255, 0.06); }
  &:focus-visible { outline: none; border-color: rgba(255, 255, 255, 0.2); }
`;
const UserMenuName = styled.span`
  flex: 1; min-width: 0;
  font-size: 0.8125rem; font-weight: 500; color: #FFFFFF;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  text-align: left;
`;
const UserMenuChevron = styled.span<{ $open: boolean }>`
  width: 14px; height: 14px;
  display: flex; align-items: center; justify-content: center;
  /* «시계·근무» ∨ 와 같은 색 — 열렸을 때만 밝게(회전 대신: 위아래 화살표는 돌리면 뜻이 없다) */
  color: ${({ $open }) => ($open ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.62)')}; flex-shrink: 0;
  transition: color 0.15s;
  svg { width: 14px; height: 14px; }
`;
const UserMenuPopover = styled.div.attrs<{ 'data-popover'?: string }>({ 'data-popover': 'true' })`
  position: absolute; bottom: calc(100% + 6px); left: 0; right: 0;
  background: #115E59;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
  padding: 8px;
  z-index: 50;
  display: flex; flex-direction: column; gap: 2px;
`;
const UserMenuMeta = styled.div`
  padding: 6px 10px 8px;
`;
const UserMenuMetaName = styled.div`
  font-size: 0.8125rem; font-weight: 600; color: #FFFFFF;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
`;
const UserMenuMetaRole = styled.div`
  font-size: 0.6875rem; color: #5EEAD4; margin-top: 2px;
`;
const UserMenuDivider = styled.div`
  height: 1px; background: rgba(255, 255, 255, 0.1); margin: 4px 0;
`;
const UserMenuLangRow = styled.div`
  padding: 4px 6px;
`;
const UserMenuItemBase = css<{ $danger?: boolean }>`
  display: flex; align-items: center;
  padding: 8px 10px; border-radius: 6px;
  font-size: 0.8125rem; font-weight: 500;
  text-decoration: none;
  background: transparent; border: none; cursor: pointer; width: 100%;
  text-align: left;
  color: ${({ $danger }) => $danger ? '#FCA5A5' : '#CCFBF1'};
  transition: background 0.15s, color 0.15s;
  &:hover {
    background: ${({ $danger }) => $danger ? 'rgba(220, 38, 38, 0.18)' : 'rgba(255, 255, 255, 0.08)'};
    color: ${({ $danger }) => $danger ? '#FECACA' : '#FFFFFF'};
  }
  &:focus-visible { outline: 2px solid rgba(94, 234, 212, 0.5); outline-offset: -2px; }
`;
const UserMenuItemLink = styled(ChromeLink)<{ $danger?: boolean }>`${UserMenuItemBase}`;
const UserMenuItemBtn = styled.button<{ $danger?: boolean }>`${UserMenuItemBase}`;

const MainContent = styled.div<{ $marginLeft: number; $tabMode?: boolean }>`
  margin-left: ${props => props.$marginLeft}px;
  /* ⑥ 멀티탭 — 탭바(fixed, 사이드바 오른쪽 top:0)만큼 본문 상단 여백 */
  /* 탭 모드면 탭바+상태바, 아니면 상태바만 비운다. 웹은 safe-top 0 이라 종전과 같다. */
  padding-top: ${props => (props.$tabMode ? 'var(--pq-chrome-top, 40px)' : 'var(--pq-safe-top, 0px)')};
  /* 콘텐츠 좌측 인셋(앱 네비 폭)을 CSS 변수로 노출 — 좌측 플로팅 패널 핸들이 뷰포트가 아닌
     콘텐츠 왼쪽 변 기준으로 붙도록(FloatingPanelToggle side='left'). 태블릿에선 네비가 오버레이라 0. */
  --pq-content-left: ${props => props.$marginLeft}px;
  /* 운영 #34 — flex column 앱 셸: 배너(flex-shrink:0) + PageScroll(flex:1).
     배너가 페이지 높이 컨텍스트 밖에 있어, 배너가 떠도 PageScroll(=뷰포트−배너)만큼만 페이지가 차지.
     PanelLayout 페이지(height:100%)가 정확히 가용 높이를 채워 채팅입력란 넘침·레이아웃 점프 차단.
     모바일 fixed MobileHeader (56px) 는 padding-top 으로 보정. */
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transition: margin-left 0.25s ease;
  /* ★ 2026-08-27 — **양보의 주체는 앱 셸이 아니라 하단 고정 UI 요소다.**
     2026-08-25 에는 여기(앱 셸 전체)가 하단 인셋만큼 자리를 비웠다. 그 결과 모든 화면의
     콘텐츠가 물리적 바닥에서 34px 위에 끝나고 그 밑에 띠만 남았다
     (Irene: "회색으로 바꾼 거야? 내용들은 그대로 위로 올라가 있어").
     정책: **스크롤 콘텐츠는 홈 인디케이터 밑까지 흐르고**, 입력줄·드로어 푸터·FAB 같은
     하단 고정 UI 만 자신이 --pq-safe-bottom 을 존중한다(대부분 이미 그렇게 돼 있다).
     상단(상태바)은 사정이 반대라 지금처럼 헤더가 자리를 양보한다.
     ⚠️ 여기에 padding-bottom 을 다시 넣지 말 것 — 그것이 위 신고의 원인이었다. */
  box-sizing: border-box;
  ${mediaTablet} {
    margin-left: 0; --pq-content-left: 0px;
    /* 탭 모드면 위에서 이미 --pq-chrome-top(탭바+상태바)을 줬다 — 모바일 헤더 높이를 또 더하면
       상단이 두 번 비어 내용이 96px 아래에서 시작한다(2026-09-06). */
    ${p => (p.$tabMode ? '' : 'padding-top: var(--pq-mobile-chrome, 56px);')}
  }
`;

/* 페이지 스크롤 영역 — 배너 아래 남은 공간(flex:1). 흐름형 페이지는 여기서 스크롤,
   PanelLayout 형(height:100%) 페이지는 이 영역을 꽉 채움. */
// ★ -webkit-overflow-scrolling:touch 를 쓰지 않는다 (2026-10-17, Irene «모바일에서 우측패널 상세 열어도 좌측 헤더가 나와 … 업무명 못봐»).
//   아이폰(WebKit)은 이 값이 있는 스크롤 상자를 **따로 층(stacking context)** 으로 만든다 — 그 안에 그려지는 상세 패널
//   (position:fixed · z 130)이 상자 밖 앱 머리줄(z 99) **아래**에 깔려 제목·칩이 가려졌다. 크롬은 이 값을 무시해 재현되지 않는다.
//   iOS 13 부터 관성 스크롤은 기본이라 남은 효과는 이 부작용뿐이다. 가드 --category=iosstack.
const PageScroll = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
`;

/* 폰·태블릿 상단 머리줄 — MobileTopBar.tsx 로 옮김(2026-12-12 · 메일 바로가기 추가) */

const Overlay = styled.div<{ $show?: boolean }>`
  display: ${props => props.$show ? 'block' : 'none'};
  position: fixed; top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(0,0,0,0.4); z-index: 95;
  /* 열린 메뉴(10060) 바로 밑 — 우측패널·Q helper 위를 덮어야 바깥 탭이 메뉴를 닫는다 (#441) */
  ${mediaTablet} { z-index: 10055; }
`;

const MobileContentPadding = styled.div`
  /* 높이 체인 통과용 — 박스를 만들지 않아 PanelLayout(height:100%)이 PageScroll 기준으로 해석됨.
     흐름형 페이지는 그대로 PageScroll 안에서 스크롤. */
  display: contents;
`;

// N+72-6 — PushPromptBanner 의 외부 wrap. 좌우 padding 정렬 + 페이지 콘텐츠 위 적정 간격
const PushPromptWrap = styled.div`
  flex-shrink: 0;
  padding: 12px 20px 0;
  ${mediaTablet} { padding: 8px 12px 0; }
  /* 내부 PushPromptBanner 가 null 일 때(이미 구독 등) 빈 div 가 12px 공백을 만들어
     콘텐츠 헤더가 밀려 헤더 밑줄(회색 라인)이 사이드 패널과 안 맞던 회귀 → 비면 숨김. */
  &:empty { display: none; padding: 0; }
  /* 모바일 키보드 업 시 억제 — 키보드가 vvh 를 337px 로 줄인 상태에서 이 배너(~138px)가 세로공간을 잠식하면
     /tasks 같은 고정크롬(overflow:hidden) 패널의 하단 입력줄(CueTaskBar)이 뷰포트 밖으로 밀려 가려진다.
     ensureFocusedVisible 이 스크롤로 구제할 수 없는 구조적 가림. 키보드가 올라온 순간 이 배너는 UX상으로도
     죽은 공간이므로 숨긴다. main.tsx 가 세팅하는 body[data-keyboard-up='1'] 계약 재사용.
     ★ (max-width:768px) 게이트 필수 — main.tsx:51 의 flag 는 width 게이트 없이 세로축소만으로도 켜지므로,
        데스크탑 창 세로축소 시 배너가 사라지는 회귀를 이 미디어쿼리로 차단(main.tsx ensureFocusedVisible 가드와 동일 범위). */
  @media (max-width: 768px) {
    body[data-keyboard-up='1'] & { display: none; padding: 0; }
  }
`;

// 모바일 인라인 아코디언 — Stats / Settings 서브 메뉴
// 데스크탑(>=1025px) 에서는 SecondaryPanel 이 표시되므로 숨김
const AccordionWrap = styled.div`
  display: none;
  background: rgba(0, 0, 0, 0.18);
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  padding: 8px 0;
  ${mediaTablet} { display: block; }
`;

const AccordionItem = styled(ChromeLink)<{ $active?: boolean }>`
  display: flex; align-items: center; gap: 10px;
  padding: 10px 16px 10px 48px;
  color: #CCFBF1; text-decoration: none;
  font-size: 0.8125rem; font-weight: 500;
  min-height: 44px;
  transition: all 0.15s;
  &:hover { background: rgba(255, 255, 255, 0.08); color: #FFFFFF; }
  ${props => props.$active && `
    color: #FFFFFF;
    background: rgba(15, 118, 110, 0.5);
    font-weight: 600;
  `}
  svg { width: 16px; height: 16px; flex-shrink: 0; opacity: 0.8; }
`;

// 아코디언 안 그룹 구분 라벨 (워크스페이스 설정 / 개인 설정)
const AccordionGroupLabel = styled.div`
  display: flex; align-items: center; gap: 8px;
  padding: 8px 16px 6px 48px;
  color: rgba(204, 251, 241, 0.92);
  font-size: 0.6875rem; font-weight: 800;
  letter-spacing: 0.5px; text-transform: uppercase;
  &::before {
    content: ''; width: 5px; height: 5px; border-radius: 50%;
    background: #2DD4BF; flex-shrink: 0; margin-left: -12px;
  }
  &:not(:first-child) {
    margin-top: 10px;
    border-top: 1px solid rgba(255, 255, 255, 0.10);
    padding-top: 14px;
  }
`;

interface MainLayoutProps { children: React.ReactNode; tabMode?: boolean; }

type SecondarySection = 'reports' | 'settings' | 'account' | null;

const MainLayout: React.FC<MainLayoutProps> = ({ children, tabMode: tabModeProp }) => {
  // 모바일·앱 전용 뒤로 가기 (브라우저 뒤로가기가 없는 환경). 갈 곳이 있을 때만 버튼이 뜬다.
  useAppShellLock();  // 모바일 뷰포트 고정 락 — 앱 셸에서만 (공개 페이지는 body 스크롤)
  const { t } = useTranslation('layout');
  const { user, logout, hasRole, refreshUser } = useAuth();
  const cueAgentOn = useCueAgentEnabled();   // Cue 에이전트(내 PC) — 꺼지면 조각을 싣지 않는다
  const userDisplayName = displayName(user, i18n.language);
  // 프로필 사진(#455) — 우리 API 주소는 인증이 필요해 받아서 그린다. 없거나 실패하면 첫 글자
  const userPhoto = useAuthedImageSrc(user?.avatar_url);
  const userInitial = userDisplayName?.charAt(0)?.toUpperCase() || 'U';
  const userAvatarContent = userPhoto ? <img src={userPhoto} alt="" /> : userInitial;
  const location = useChromeLocation();
  useWorkspaceShortcut(location.pathname);   // 데스크탑 앱 Ctrl/Cmd+1~9 워크스페이스 전환
  const mirrorRecording = useMirrorRecording();
  const navigate = useChromeNav();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // 폰/태블릿에서는 시계·근태 블록을 푸터에 고정하지 않고 메뉴 스크롤 안으로 넣는다.
  //   기준은 Sidebar 가 오버레이로 바뀌는 mediaTablet(≤1024) 과 같은 값 — 다르면 두 규칙이 어긋난다.
  const isMobileNav = useMediaQuery('(max-width: 1024px)');
  const [isCollapsed, setIsCollapsed] = useState(() => readLS(LS_COLLAPSED, false));
  const [searchOpen, setSearchOpen] = useState(false);
  // 검색을 여는 길은 이 함수 하나 — 폰·태블릿에서 열린 메뉴를 닫고 연다(docs/CUE_HISTORY_SYNC_DESIGN.md §5 · Irene 2026-12-14
  //   «검색팝업 열면 좌측 메뉴가 팝업 뒤로 열리는데»). 검색 막은 ≤1024 에서 메뉴(10060) 아래(10050)라 검색 중 햄버거를 누르면 메뉴가 위로 온다.
  const openSearch = useCallback(() => { setSidebarOpen(false); setSearchOpen(true); }, []);
  // N+63 — 사이드바 user 메뉴 (avatar 클릭 popover). LanguageSelector + 프로필 link + 로그아웃 통합.
  // 옛 SidebarFooter 가 3블록 (Language + UserInfo + Logout) 으로 공간 차지 → avatar 1줄로 압축.
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!userMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) setUserMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setUserMenuOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [userMenuOpen]);
  // 모바일 (≤1024) 에서 통계·분석/설정 NavItem 첫 클릭 = 펼침만, 두 번째 = 이동.
  // 데스크탑은 SecondaryPanel 이 있어 즉시 이동 (기존 동작).
  const [mobileExpandedSection, setMobileExpandedSection] = useState<SecondarySection>(null);
  const { workspaceTz, workspaceRefs, userTz, userRefs, userTzExplicit } = useTimezones();

  // 시계 + 근태/포커스 — 한 벌만 만든다. 데스크탑은 푸터에, 폰은 메뉴 스크롤 끝에 **같은 것**을 건다.
  //   두 벌로 만들면 반드시 갈라진다 — 한쪽만 고쳐지는 일이 이 파일에서 이미 여러 번 있었다.
  const statusBlock = (
    <>
      <SidebarClock
        workspaceTz={workspaceTz}
        workspaceLabel={user?.business_name || undefined}
        userTz={userTz}
        userTzExplicit={userTzExplicit}
        referenceTzs={[...workspaceRefs, ...userRefs]}
        locale={(i18n.language === 'ko' ? 'ko' : 'en')}
        isWorkspaceAdmin={hasRole('business_owner') || actsAsPlatformAdmin(user)}
      />
      {/* #208 — 근태와 업무 흐름을 한 카드로. 위=오늘 근무(관리자도 봄) / 아래=지금 이 업무(나만 봄). */}
      <WorkBlock>
        <AttendanceWidget variant="sidebar" embedded />
        <FocusWidget isCollapsed={false} embedded />
        {cueAgentOn && <CueSidebarRow />}
      </WorkBlock>
      {/* #429 — 동료 오늘 상태(상태만, 고객에겐 없음) */}
      <TeamPresenceRow />
    </>
  );

  // ★ 좌측 하단 블록(시계·근무·지금 이 업무)은 **접힌다** (2026-09-14)
  //   Irene: *"높이값이 작을 때 데스크탑앱에서 메뉴들이 다 가려져서."*
  //   실측(1440px): 이 블록이 창 높이와 무관하게 **213px 를 고정으로** 먹는다 —
  //   창 높이 900 에서 메뉴 14/20, 760 에서 11/20, 560 에서 **4/20** 만 보였다.
  //   `SidebarFooter` 가 `flex-shrink:0` 이라 줄어들지 않고 메뉴 쪽만 계속 깎였다.
  //   고른 방법: ①접을 수 있게 하고 ②사용자가 고른 적 없으면 **짧은 창에서는 기본 접힘**
  //   ③펼친 상태여도 하단이 화면의 절반을 넘지 않게(그 안에서 스크롤). 셋 다 있어야
  //   "창을 줄였더니 메뉴가 사라졌다" 가 다시 안 난다.
  const STATUS_KEY = 'planq:sidebar-status';
  const [statusOpen, setStatusOpen] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem(STATUS_KEY);
      if (v === 'open') return true;
      if (v === 'closed') return false;
    } catch { /* 접근 불가 브라우저 — 기본값으로 */ }
    return typeof window === 'undefined' ? true : window.innerHeight >= 800;
  });
  const statusChosenRef = React.useRef<boolean>((() => {
    try { return !!localStorage.getItem(STATUS_KEY); } catch { return false; }
  })());
  const toggleStatus = useCallback(() => {
    setStatusOpen((v) => {
      const next = !v;
      statusChosenRef.current = true;
      try { localStorage.setItem(STATUS_KEY, next ? 'open' : 'closed'); } catch { /* noop */ }
      return next;
    });
  }, []);
  // 사용자가 고른 적이 **없을 때만** 창 높이를 따라간다. 고른 뒤에는 건드리지 않는다 —
  //   내가 편 것을 창을 줄였다고 시스템이 접으면 그건 고장으로 읽힌다.
  useEffect(() => {
    const onResize = () => {
      if (statusChosenRef.current) return;
      setStatusOpen(window.innerHeight >= 800);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => { setSidebarOpen(false); }, [location.pathname]);
  // ★ 폰 메뉴는 **누르는 순간** 닫는다 (2026-10-20, Irene «좌측메뉴에서 눌러도 메뉴 이동이 바로 바로 안되고 자꾸 안눌려»).
  //   위 이펙트만 있으면 메뉴는 새 화면이 **다 그려진 뒤에야** 닫힌다 — 화면 이동은 transition 으로 그려져
  //   주소는 0.1초 안에 바뀌어도 location 이 그 렌더 끝에 넘어온다. 느린 폰(CPU ×6 실측)에서 0.8~1.5초 동안
  //   메뉴가 그대로 열려 있어 «안 눌렸다» 로 보였고, 다시 누르면 엉뚱한 메뉴가 눌렸다.
  //   닫기는 급한 업데이트라 먼저 그려지고, 새 화면은 그 뒤에 이어 그려진다.
  //   첫 누름이 «펼치기만» 인 메뉴(통계·설정·계정)는 열어 둔다(navStayRef). 포털로 뜬 드롭다운 안 링크는 건드리지 않는다.
  const navStayRef = useRef(false);
  const { pressedPath, notePress } = useNavPressFeedback(location.pathname, user?.business_id ? Number(user.business_id) : null);   // 누른 메뉴 먼저 강조 · 실기기 측정
  const closeMenuOnNav = (e: React.MouseEvent<HTMLDivElement>) => {
    const stay = navStayRef.current;
    navStayRef.current = false;
    if (!stay) notePress(e);
    if (!sidebarOpen || !isMobileNav || stay) return;
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element | null)?.closest?.('a[href]');
    if (!a || !e.currentTarget.contains(a)) return;
    setSidebarOpen(false);
  };

  // #405 — 탭은 워크스페이스별로 따로 보관한다. 워크스페이스를 바꾸거나 플랫폼 관리자로
  //   들어가면 그 범위의 탭으로 갈아 끼운다 (앞 범위 것은 그 키에 그대로 남는다).
  //   전환이 페이지 리로드 없이 일어나므로(AuthContext.switchWorkspace) 여기서 명시적으로 건다.
  //   ★ 2026-09-08 — effect 는 **유일한 문이 아니다.** 경로가 먼저 바뀌고 이 effect 가 나중에
  //   돌기 때문에, 그 사이에 기록된 탭이 옛 범위에 박혔다(관리자 탭이 워크스페이스 목록에 남던 것).
  //   그래서 store 가 기록 시점에 스스로 범위를 정할 수 있도록 워크스페이스를 먼저 알려준다.
  //   이 effect 는 경로가 안 바뀌는 변화(워크스페이스 전환·로그인 완료)를 위해 그대로 둔다.
  setTabScopeBusiness(user?.business_id ?? null);   // 렌더 중 동기 — effect 보다 먼저 필요하다
  useEffect(() => {
    setTabScopeBusiness(user?.business_id ?? null);
    setTabScope(tabScopeOf(location.pathname, user?.business_id ?? null));
  }, [location.pathname, user?.business_id]);
  useRememberWorkspacePath(user?.business_id, location.pathname, location.search);   // 워크스페이스별 마지막 화면(전환 착지)

  // 운영 #397 — "모바일에서 비용재무에 들어가면 위에부터 열리는게 아니라 아래에 열려."
  //   스크롤 컨테이너가 body 가 아니라 이 PageScroll 이라 **화면을 바꿔도 스크롤이 그대로 남는다.**
  //   앞 화면에서 아래까지 내려 봤으면 다음 화면이 그 위치에서 열린다 — 사용자에겐 "잘못 열린다".
  //   ★ useLayoutEffect 로 **즉시** 되돌린다. RAF 로 미루면 첫 페인트가 옛 위치로 그려진 뒤
  //     한 프레임 뒤에 튄다("위에 갔다 옴" 회귀, CLAUDE.md 운영안정성 12).
  const pageScrollRef = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (pageScrollRef.current) pageScrollRef.current.scrollTop = 0;
  }, [location.pathname]);
  // 경로 변경 시 펼침 state reset (메뉴 안에서 하위 클릭 후 다른 페이지 가면 자동 접힘)
  useEffect(() => { setMobileExpandedSection(null); }, [location.pathname]);

  const handleSecondaryNavClick = (section: SecondarySection) => (e: React.MouseEvent) => {
    // 데스크탑은 기존 즉시 이동 동작 유지 — SecondaryPanel 이 옆에 펼쳐지므로 충분.
    if (typeof window === 'undefined') return;
    if (!window.matchMedia('(max-width: 1024px)').matches) return;
    // 이미 펼쳐있으면 (두 번째 클릭) → 이동 진행
    if (mobileExpandedSection === section) return;
    // 첫 클릭 → 펼침만, 이동 차단 (메뉴도 열어 둔다 — closeMenuOnNav)
    e.preventDefault();
    navStayRef.current = true;
    setMobileExpandedSection(section);
  };
  useEffect(() => { writeLS(LS_COLLAPSED, isCollapsed); }, [isCollapsed]);
  // 접힌 아래칸 상태 아이콘(근태·업무 흐름)을 누르면 펼친다 — components/Layout/CollapsedStatusIcon
  useEffect(() => { const h = () => setIsCollapsed(false); window.addEventListener('pq:sidebar-expand', h); return () => window.removeEventListener('pq:sidebar-expand', h); }, []);

  useSearchShortcut(openSearch);   // ⌘K / Ctrl+K — hooks/useSearchShortcut

  // 모바일 사이드바 열림 시 배경 스크롤 잠금
  useBodyScrollLock(sidebarOpen);
  // ★ 2026-09-13 실측 — 사이드바 드로어가 **Esc 로 닫히지 않았다.** 햄버거(tabstrip-menu)를 누르면
  //   전면 백드롭(fixed · z-index 95 · pointer-events:auto)이 깔리는데, Esc 를 눌러도 그대로 남아
  //   앱 전체 클릭이 막혔다. 바깥을 한 번 눌러야 풀린다 — 그 사이 사용자에겐 "앱이 멈춘" 것이다.
  //   CLAUDE.md 드로어 접근성은 Esc 닫기를 필수로 못 박고 있다. 표준 스택을 쓴다(중첩 안전).
  useEscapeStack(sidebarOpen, () => setSidebarOpen(false));

  const activePath = pressedPath || location.pathname;
  const isActive = (path: string) => activePath === path || activePath.startsWith(path + '/');
  // ★ 2026-09-13 — **경로만 보면 안 된다.** 여태 `/admin/*` 경로이기만 하면 관리자 사이드바를
  //   그렸다. 그래서 `platform_role='user'` 계정이 주소를 직접 치면 관리자 메뉴 17개가 그대로
  //   보였다(데이터는 서버가 403 으로 막았지만, 관리자 기능 목록은 노출됐고 "권한 없음" 안내는 없었다).
  //   경로는 **의도**이고 역할이 **자격**이다 — 둘 다 맞아야 관리자 모드다.
  const isAdminMode = location.pathname.startsWith('/admin') && user?.platform_role === 'platform_admin';
  // 관리자 범위(경로) — RightDock·CueHelpDrawer 와 같은 술어. 관리자 범위에는 워크스페이스 도구(Cue·워크스페이스 검색)가 없다
  // (10-22 결정 · 12-17 «플랫폼관리자에서 Cue 열었는데 워크스페이스 Cue 가 나와»).
  const adminScope = isAdminContext(location.pathname);
  const inboxCounts = useInboxCount(user?.business_id ? Number(user.business_id) : null);
  const inboxCount = inboxCounts.total;
  const taskMenuCount = inboxCounts.task;  // Q Task 메뉴 뱃지 — 받은 요청·수정 요청·내가 컨펌·보낸 요청
  const billMenuCount = inboxCounts.bill;  // Q Bill 메뉴 뱃지 — 청구 액션 대기 건수
  // Q mail 메뉴 뱃지 — 답변 필요 메일. "확인 필요"(total) 에는 합산하지 않는다:
  //   확인 필요는 '나에게 귀속된, 내가 완료할 수 있는 액션' 만 담는 신뢰 자산이고,
  //   회사 공용 메일함은 담당자 미지정이 기본이라 멤버 전원 뱃지가 같은 메일로 동시에 오른다.
  const mailMenuCount = inboxCounts.mail;
  // 2026-10-15 — 확인필요에만 잡히고 메뉴 숫자가 없던 넷. 서버 all.filter 한 공식(routes/dashboard.js).
  const signMenuCount = inboxCounts.signReceived;
  const docsMenuCount = inboxCounts.docs;
  const calendarMenuCount = inboxCounts.calendar;
  const attendanceMenuCount = inboxCounts.attendance;
  const saleMenuCount = inboxCounts.sale;  // Q sale 메뉴 뱃지 — 내게 귀속된 영업 확인 항목(확인 필요 total 의 부분집합)
  // N+63 — platform_admin 좌측 inbox badge (feedback + inquiries)
  const adminCounts = useAdminInboxCounts();
  // 관리자 사이드바 «숫자 붙은 메뉴» 한 줄 — 접힌 사이드바 title·배지(99+)·aria 를 한 곳에서(같은 모양이 줄마다 13줄씩 베껴져 있었다).
  const adminCountItem = (to: string, label: string, count: number, testid: string, icon: React.ReactNode) => (
    <NavItem to={to} $isCollapsed={isCollapsed} $active={isActive(to)} title={isCollapsed ? `${label}${count > 0 ? ` (${count})` : ''}` : undefined}>
      <NavIcon $isCollapsed={isCollapsed}>{icon}</NavIcon>
      <NavLabel $isCollapsed={isCollapsed}>{label}</NavLabel>
      {count > 0 && <InboxBadge $collapsed={isCollapsed} data-testid={testid} aria-label={`${label} ${count}`}>{count > 99 ? '99+' : count}</InboxBadge>}
    </NavItem>
  );
  // N+63 — 알림 feed (Activity Feed) 미읽음 카운트. 확인필요 (Action Queue) 와 분리.
  const { count: notifCount, others: notifOthers, scopeBizId: notifScopeBizId } = useNotificationCountState();
  const [notifOpen, setNotifOpen] = useState(false);
  const bellRef = useRef<HTMLButtonElement>(null);
  // #194 — 제품 공지/체인지로그 "새 소식" (사이드바 메가폰 + 드로어)
  const { items: whatsNewItems, unreadCount: whatsNewUnread, loading: whatsNewLoading, markSeen: markWhatsNewSeen, markRead: markWhatsNewRead } = useWhatsNew();
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  // 운영 #306 — 드롭다운은 아이콘 아래에 뜬다. 바깥 클릭 판정에 그 아이콘이 필요하다.
  const megaphoneRef = useRef<HTMLButtonElement>(null);
  // 재클릭 토글 (공통 UI 규칙) — 알림 종과 같은 동작.
  //   ★ 2026-09-11 Irene: "드롭다운하면 알림처럼 모두 읽음 표시 나오게 해야지 그냥 왜 다 읽은 걸로 돼? 알림이랑 똑같이 해."
  //     열기만 해서는 읽음이 되지 않는다 — 항목을 누르면 그것만, [모두 읽음] 을 누르면 전부(WhatsNewDropdown).
  const openWhatsNew = () => {
    setWhatsNewOpen((prev) => !prev);
  };
  // 안 읽은 **메시지** 수 두 가지 — OS 아이콘 계산에만 쓴다(사이드바 배지는 아래 방 수를 쓴다).
  //   인자 없음 = 전 워크스페이스 합계 · 인자 있음 = 그 워크스페이스만 (hooks/useUnreadTotal 계약).
  const talkUnreadAllWorkspaces = useUnreadTotal();
  const currentWorkspaceUnread = useUnreadTotal(user?.business_id ? Number(user.business_id) : null);
  // 사이드바 Q Talk 배지 = 안 읽은 **대화방 수** (2026-09-15, Irene: "채팅방 기준으로 1개 채팅방이면 1개").
  //   ★ 확인필요(todo)가 만든 것만 쓴다 — 다른 메뉴 배지와 같은 공식이라 부분집합 계약이 유지된다.
  //     옛 배지는 메시지 수였고 확인필요에 없는 값이라 좌측 합이 확인필요보다 커 보였다("12 인데 10").
  //   ★ 채팅 **리스트**의 방별 숫자는 종전대로 안 읽은 메시지 수다. 거기선 그게 맞다.
  const talkUnreadCount = inboxCounts.talk;
  // OS app badge (데스크탑 dock / 모바일 홈스크린 아이콘) — **인박스(확인 필요) + 다른 워크스페이스 안읽음**.
  //   2026-05-08 Irene 피드백으로 정해진 규칙이다("앱 열면 뱃지 숫자가 사라짐. 실제로 봐야 사라지는 게 맞아").
  //   좌측 메뉴에 뜨는 그 두 숫자와 같다. 알림 수가 아니고, Q Mail·Q Bill 을 더하지도 않는다
  //   (Q Bill 은 확인 필요에 이미 포함돼 있어 더하면 두 번 세어진다).
  //
  //   ★ 세 번째 인자 `loaded` 만 2026-09-04 에 더했다 — 규칙 변경이 아니라 **0 의 뜻을 가리는 것**이다.
  //     "아직 안 불러온 0" 에 배지를 지워서 앱을 접어만 놔도 숫자가 사라지던 것을 막는다.
  //   ★ 2026-09-15 — 채팅이 확인필요 **안으로** 들어오면서, 여기에 안읽음을 그대로 더하면
  //     현재 워크스페이스 몫이 **두 번** 세어진다(Q Bill 이 이미 포함돼 더하지 않는 것과 같은 이유).
  //     그래서 **다른 워크스페이스 몫만** 더한다 — 앱 아이콘은 전 워크스페이스 합산이어야 한다는
  //     2026-05-26 결정("앱 아이콘 = 모든 워크스페이스 합산")을 지키면서 이중 계수만 뺀다.
  const otherWorkspaceUnread = Math.max(0, talkUnreadAllWorkspaces - currentWorkspaceUnread);
  useGlobalBadge(inboxCount, otherWorkspaceUnread, inboxCounts.loaded);

  // 로그인 직후 자동 push 구독 시도 (Slack 패턴 — granted 면 조용히, default 면 7일 1회 prompt)
  useEffect(() => {
    if (!user?.id) return;
    (async () => {
      // ★ 2026-12-15 — 권한이 «아직 안 물음» 이었다가 이 호출에서 허락 창이 떠 사람이 «허용» 을 누른 때만
      //   «사람이 켰다» 신호를 쏜다(근무 시간 권유 — WorkHoursNudgeHost). 앱은 첫 실행 허락 창이 곧 알림 켜기다.
      //   이미 허용된 기기의 조용한 재구독은 쏘지 않는다.
      let askedBefore = false;
      try {
        if (isNativeApp()) {
          const { nativePushStatus } = await import('../../services/nativePush');
          askedBefore = (await nativePushStatus()) === 'prompt';
        } else if (typeof Notification !== 'undefined') {
          askedBefore = Notification.permission === 'default';
        }
      } catch { askedBefore = false; }
      const m = await import('../../services/push');
      const r = await m.autoSubscribeIfPossible().catch(() => null);
      if (askedBefore && r && r.ok) {
        const { emitPushEnabledByUser } = await import('../../utils/pushEnabledEvent');
        emitPushEnabledByUser();
      }
    })().catch(() => null);
  }, [user?.id]);

  // ★ #424 — 워크스페이스 `admin` 역할(서버 BusinessMember.role)은 **멤버이면서 관리 권한이 있다**.
  //   여태 타입이 'owner'|'member'|'client' 뿐이라 admin 은 `hasBiz('owner','member')` 항목까지 전부 못 봤다
  //   (승인 권한은 서버 isManager = owner ∥ admin 인데 메뉴가 없었다). admin 은 'member' 요구를 만족하고,
  //   관리 메뉴는 `hasBiz('owner','admin')` 로 명시한다. owner 전용(플랜·청구 등)은 그대로 'owner' 하나.
  const hasBiz = (...roles: Array<'owner' | 'admin' | 'member' | 'client'>) => {
    const r = user?.business_role as 'owner' | 'admin' | 'member' | 'client' | undefined;
    if (!r) return false;
    if (roles.includes(r)) return true;
    return r === 'admin' && roles.includes('member');
  };

  // ★ 0-E E-2 — 사이드바 «보이는가» 의 정본은 config/navMenus.visibleNavMenus 하나다(통합검색·탭 + 와 같은 함수).
  //   역할 + 멤버 메뉴 권한(menu_levels 'none' = 숨김). 표에 없는 경로는 show() 가 거짓이라 **구조적으로** 안 보인다
  //   (가드 --category=navregistry 가 이 파일의 to="…" 가 표에 있는지 잰다). 키는 `to` 전체(쿼리 포함) —
  //   쿼리를 떼면 ws-backup(오너)과 me-data(멤버)가 같은 키가 되어 멤버에게 오너 메뉴가 보인다.
  const wsMenus = useMemo(() => visibleNavMenus({
    businessRole: user?.business_role, isPlatformAdmin: user?.platform_role === 'platform_admin',
    scope: 'workspace', menuLevels: user?.menu_levels, modules: user?.modules, canManagePayroll: user?.can_manage_payroll,
  }), [user?.business_role, user?.platform_role, user?.menu_levels, user?.modules, user?.can_manage_payroll]);
  const visiblePaths = useMemo(() => new Set(wsMenus.map((m) => m.to)), [wsMenus]);
  // 사이드바 «빠른 이동» 즐겨찾기(2026-12-19 · components/Layout/QuickNav) — 멤버·대표만, 관리자 범위 밖에서만
  const quickNavOn = !isAdminMode && !adminScope && hasBiz('owner', 'member');
  const hasFavorites = (user?.nav_favorites?.items?.length || 0) > 0;
  const show = (to: string) => visiblePaths.has(to);
  const saveNavPrefs = useNavPrefsSave();   // 사이드바 «메뉴 편집» 저장
  // 워크스페이스 기능이 켜지고 꺼지면(PUT /modules) 메뉴를 다시 그린다 — 신호만 오고 값은 /api/auth/me 가 다시 준다
  const refreshUserRef = useRef(refreshUser); refreshUserRef.current = refreshUser;   // 매 렌더 새 함수라 ref 로 — 구독을 다시 걸지 않는다
  useEffect(() => onSocket('workspace:modules', () => { refreshUserRef.current().catch(() => null); }), []);
  // 주소로 바로 들어온 숨긴 메뉴 — 본문 대신 안내(서버는 403 이라 빈 화면이 된다)
  const hiddenKey = isAdminMode ? null : permKeyForPath(location.pathname);
  const menuHidden = !!(hiddenKey && user?.menu_levels && user.menu_levels[hiddenKey] === 'none');

  const getRoleLabel = (u: typeof user) => {
    if (!u) return '';
    // /admin/* 페이지에서만 platform_admin 우선 표시. 일반 페이지는 워크스페이스 역할 우선.
    // (메모: profile 에서 워크스페이스 프로필 변경 후 사이드바도 워크스페이스 컨텍스트로 보여야)
    if (isAdminMode && u.platform_role === 'platform_admin') return t('role.platform_admin');
    if (u.business_role === 'owner') return t('role.business_owner');
    if (u.business_role === 'member') return t('role.business_member');
    if (u.business_role === 'admin') return t('role.business_admin');
    if (u.business_role === 'client') return t('role.client', '고객');
    if (u.platform_role === 'platform_admin') return t('role.platform_admin');
    return t('role.user');
  };

  // 현재 경로가 어느 Secondary 섹션에 속하는가
  // - reports: /stats/*
  // - account (내 계정): /profile*, /me/work-settings*, 그리고 개인 스코프로 접근한 알림·메일계정·데이터
  // - settings (워크스페이스): 그 외 /business·/settings
  const accountScope = new URLSearchParams(location.search).get('scope') === 'personal';
  const isAccountPath =
    location.pathname.startsWith('/profile')
    || location.pathname.startsWith('/me/work-settings')
    || location.pathname.startsWith('/me/cards')
    || location.pathname === '/business/settings/notifications'
    || (location.pathname === '/business/settings/data-export' && accountScope)
    || (location.pathname === '/business/settings/mail-accounts' && accountScope);
  const currentSecondary: SecondarySection =
    location.pathname.startsWith('/stats') ? 'reports' :
    isAccountPath ? 'account' :
    (location.pathname.startsWith('/business')
      || location.pathname.startsWith('/settings')) ? 'settings' :
    null;

  const sidebarW = isCollapsed ? SIDEBAR_W_COLLAPSED : SIDEBAR_W_OPEN;
  // ⑥ 멀티탭 — tabMode prop(트리 스왑 TabAppShell) 우선, 없으면 beta 플래그(미러 모드 strip). 세션 1회 확정.
  const [tabModeLocal] = useState(isTabsBeta);
  const tabMode = tabModeProp ?? tabModeLocal;

  // ★ 크롬 상단 오프셋 단일 원천 — 탭스트립은 브라우저 크롬이므로 앱 내부 오버레이(드로어·백드롭)가
  //   그 위를 덮으면 안 된다(#199). CSS 변수 하나로 계약화해 드로어들이 tabMode 를 알 필요가 없게 한다.
  //   모바일은 탭모드가 아니므로 0 — 기존 --vvh 키보드 계약과 충돌하지 않는다.
  //
  // ★★ 값을 **숫자로 계산하지 않고 토큰을 가리킨다** (2026-09-06, Irene: "우측패널로 업무상세
  //    열면 가로 세로 모두 상단 헤더에 딱 안맞고 틀어져 … 기준점 자체를 헤더 끝나는 위치에 맞추면
  //    어떤 디바이스든 어떤 사이즈든 잘 맞지 않을까?"). 정확히 그 말대로다.
  //    옛 코드는 TABSTRIP_H(=40) 만 썼는데 탭바의 **실제** 높이는
  //    --pq-chrome-top = 40 + 상태바(--pq-safe-top) 다. 네이티브 태블릿에서 상태바가 24px 라
  //    드로어가 24px 위에서 시작해 탭바를 파고들었다(웹은 safe-top 0 이라 여태 안 드러났다).
  //    var() 를 값으로 넣으면 **쓰이는 순간** 해석되므로, 상태바가 기기·회전마다 달라져도
  //    드로어는 언제나 "크롬이 끝나는 자리" 에 선다. 숫자를 다시 넣지 말 것.
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--chrome-top', tabMode ? `var(--pq-chrome-top, ${TABSTRIP_H}px)` : '0px');
    // --pq-chrome-bottom(= 상단 크롬이 끝나는 y)의 분기는 index.css 가 한다. 여기서는
    // **같은 술어(tabMode)로 클래스만** 켠다 — 값을 두 번 계산하면 그 순간 갈라진다.
    root.classList.toggle('pq-tabmode', !!tabMode);
    root.classList.add('pq-main-shell');   // 앱 머리줄이 있는 화면 — 위로 뜨는 창 기준선(--pq-popup-top)이 본다(index.css)
    return () => { root.style.setProperty('--chrome-top', '0px'); root.classList.remove('pq-tabmode', 'pq-main-shell'); };
  }, [tabMode]);

  // Secondary 접힘 — 아이콘 strip 모드 (완전 숨김 아님). localStorage 유지.
  const [secondaryCollapsed, setSecondaryCollapsed] = useState<boolean>(() => {
    try { return localStorage.getItem(SECONDARY_COLLAPSED_KEY) === '1'; } catch { return false; }
  });
  const toggleSecondary = () => {
    setSecondaryCollapsed(prev => {
      const next = !prev;
      try { localStorage.setItem(SECONDARY_COLLAPSED_KEY, next ? '1' : '0'); } catch { /* quota */ }
      return next;
    });
  };

  const secondaryW = currentSecondary
    ? (secondaryCollapsed ? SECONDARY_COLLAPSED_W : SECONDARY_W)
    : 0;
  const mainMarginLeft = sidebarW + secondaryW;
  useNavWidthVar(isMobileNav ? 0 : mainMarginLeft);   // 드로어 막이 고정 메뉴를 덮지 않게(hooks/useNavWidthVar)

  return (
    <LayoutContainer>
      {/* ⑥ 멀티탭 탭 스트립 — 사이드바 오른쪽부터(본문 영역 위). beta·데스크탑에서만. off 면 렌더 X(무회귀) */}
      {tabMode && <TabStrip leftOffset={sidebarW} onMenu={() => setSidebarOpen(true)} />}
      {/* N+63 — 알림 dropdown (사이드바 종 모양 trigger) */}
      <NotificationDropdown open={notifOpen} onClose={() => setNotifOpen(false)} anchorRef={bellRef} scopeBizId={notifScopeBizId} others={notifOthers} />
      {/* #194 — 제품 공지/체인지로그 새 소식 드로어 (사이드바 메가폰 trigger) */}
      {/* 운영 #306 — 우측 상세 드로어 → 알림과 같은 popover 드롭다운 */}
      <WhatsNewDropdown open={whatsNewOpen} onClose={() => setWhatsNewOpen(false)} anchorRef={megaphoneRef}
        items={whatsNewItems} loading={whatsNewLoading}
        onMarkAllRead={markWhatsNewSeen} onItemRead={markWhatsNewRead} />
      {/* 폰·태블릿 머리줄 — [메뉴] 로고 [메일][Q talk]. 배지·보이는가는 사이드바와 같은 값(MobileTopBar 머리말) */}
      <MobileTopBar tabMode={tabMode} onMenu={() => setSidebarOpen(true)} recording={!!mirrorRecording}
        showCue={!adminScope && hasBiz('owner', 'member', 'client')}
        onCue={() => { setSidebarOpen(false); launchDockTool('qhelper', { toggle: true }); }}
        showTalk={show('/talk')} showMail={show('/mail')} talkCount={talkUnreadCount} mailCount={mailMenuCount} />

      <Overlay $show={sidebarOpen} onClick={() => setSidebarOpen(false)} /><NavHoverTip /><TitleHoverTip />

      <Sidebar data-pq-sidebar="" $isOpen={sidebarOpen} $isCollapsed={isCollapsed} $tabMode={tabMode} onClick={closeMenuOnNav}>
        <SidebarHeader $isCollapsed={isCollapsed}>
          {isCollapsed ? (
            <SidebarToggleButton
              type="button"
              onClick={() => setIsCollapsed(false)}
              aria-label={t('nav.expandSidebar')}
              title={t('nav.expandSidebar')}
            >
              <IconChevronRight />
            </SidebarToggleButton>
          ) : (
            <>
              <Logo src="/planQ_white_new.svg" alt="PlanQ" />
              <HeaderActions>
                <BellButton
                  ref={megaphoneRef}
                  data-testid="header-whatsnew"
                  type="button"
                  onClick={openWhatsNew}
                  aria-label={t('whatsNew.title', '새 소식') as string}
                  title={t('whatsNew.title', '새 소식') as string}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 11l18-5v12L3 14v-3z" />
                    <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
                  </svg>
                  {whatsNewUnread > 0 && <BellBadge>{whatsNewUnread > 99 ? '99+' : whatsNewUnread}</BellBadge>}
                </BellButton>
                <BellButton
                  ref={bellRef}
                  data-testid="header-notifications"
                  type="button"
                  onClick={() => setNotifOpen(v => !v)}
                  aria-label={t('notifications.title', '알림') as string}
                  title={t('notifications.title', '알림') as string}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
                    <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
                  </svg>
                  {notifCount > 0 && <BellBadge>{notifCount > 99 ? '99+' : notifCount}</BellBadge>}
                </BellButton>
                <SidebarToggleButton
                  type="button"
                  onClick={() => setIsCollapsed(true)}
                  aria-label={t('nav.collapseSidebar')}
                  title={t('nav.collapseSidebar')}
                >
                  <IconChevronLeft />
                </SidebarToggleButton>
              </HeaderActions>
            </>
          )}
          <MobileCloseButton
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label={t('nav.closeSidebar', '메뉴 닫기')}
            title={t('nav.closeSidebar', '메뉴 닫기')}
          >
            <IconClose />
          </MobileCloseButton>
        </SidebarHeader>

        {!isCollapsed && <WorkspaceSwitcher />}
        {/* 검색은 "찾기", Cue 는 "물어보기" — 같은 성격이라 같은 자리에 나란히 둔다.
            Irene: "Cue 채팅을 바로 들어갈 수 있어야 할 것 같아. 통합검색이랑 옆에 배치하면 어때?"
            Cue 는 새 화면을 만들지 않고 **기존 Q helper 팝아웃을 그대로** 연다(openDockTool 단일 진입점 —
            모바일에서는 드로어로 폴백하는 분기까지 이미 그 안에 있다). */}
        {!isCollapsed && hasBiz('owner', 'member', 'client') && (
          <QuickRow>
            <GlobalSearchTrigger
              type="button"
              data-testid="nav-search"
              onClick={openSearch}
              title={`${t('nav.globalSearch', '통합 검색')} (⌘K)`}
            >
              <SearchIconSvg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8"/>
                <line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </SearchIconSvg>
              <SearchText><span>{t('nav.globalSearchShort', '통합 검색')}</span><SearchKbd>⌘K</SearchKbd></SearchText>
            </GlobalSearchTrigger>
            {/* 폰·태블릿(머리줄이 보일 때)은 머리줄 «Cue» 버튼이 같은 문 — 여기서는 숨긴다(index.css data-pq-topbar-dup · D16) */}
            {/* 즐겨찾기가 0개면 줄 대신 [☆] 하나 — 메뉴 칸 높이를 먹지 않는다(설계 §2-1 · Fable) */}
            {quickNavOn && !hasFavorites && (<>
              <QuickDivider aria-hidden="true" />
              <QuickNavStarButton label={t('nav.fav.quick', '빠른 이동') as string} />
            </>)}
            {!adminScope && (<>
            <QuickDivider aria-hidden="true" data-pq-topbar-dup="" />
            <CueTrigger
              type="button"
              data-pq-topbar-dup=""
              data-testid="nav-cue"
              /* 메뉴에서 Cue 를 열면 메뉴는 닫는다 — 열린 채로 두면 헤더에 X(메뉴 닫기)가 남은 채
                 Cue 창이 떠서 무엇을 닫는 버튼인지 알 수 없었다 (#441). */
              onClick={() => { setSidebarOpen(false); launchDockTool('qhelper'); }}
              title={t('nav.askCue', 'Cue 에게 묻기') as string}
              aria-label={t('nav.askCue', 'Cue 에게 묻기') as string}
            >
              <CueIconSvg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d={TALK_BUBBLE_PATH} />
              </CueIconSvg>
              <CueLabel>{t('nav.cue', 'Cue')}</CueLabel>
            </CueTrigger>
            </>)}
          </QuickRow>
        )}

        {/* 시계 · 근태/포커스 — 데스크탑은 푸터 고정, 폰은 메뉴 안 끝(스크롤).
            폰에서 이걸 푸터에 고정하면 213px 를 늘 차지해 메뉴가 261px 만 남는다(실측 375×667:
            19개 중 5개만 보였다). Irene: "하단에 여백이 너무 많아. 아래까지 내려가게 해서
            메뉴가 조금이라도 많이 보이게". 숨기지 않고 **자리만 옮긴다** — 기능은 그대로다. */}
        {quickNavOn && <QuickNav menus={wsMenus} collapsed={isCollapsed} onNavigate={() => setSidebarOpen(false)} />}

        <SidebarNav>
          {isAdminMode ? (
            <>
              {/* nav-registry:admin:start — 이 구간의 링크 경로는 해시를 떼고 ADMIN_MENUS 에 있어야 한다 */}
              <NavSection>
                <NavItem to="/admin/dashboard" $isCollapsed={isCollapsed}
                  $active={isActive('/admin/dashboard') || location.pathname === '/admin'}
                  title={isCollapsed ? t('nav.dashboard') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}><IconDashboard /></NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.dashboard')}</NavLabel>
                </NavItem>
                {/* 확인 필요 — 관리자가 처리할 일(입금 통보·세금계산서·문의·피드백). 숫자는 /api/admin/todo 한 곳에서 온다. */}
                <NavItem to="/admin/inbox" $isCollapsed={isCollapsed} $active={isActive('/admin/inbox')} data-testid="nav-admin-inbox"
                  title={isCollapsed ? `${t('nav.inbox', '확인 필요')}${adminCounts.total > 0 ? ` (${adminCounts.total})` : ''}` : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}><IconTodo /></NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.inbox', '확인 필요')}</NavLabel>
                  {adminCounts.total > 0 && (
                    <InboxBadge $collapsed={isCollapsed} data-testid="nav-badge-admin-inbox"
                      aria-label={t('nav.inboxCount', { count: adminCounts.total, defaultValue: '미처리 {{count}}건' }) as string}>
                      {adminCounts.total > 99 ? '99+' : adminCounts.total}
                    </InboxBadge>
                  )}
                </NavItem>
                {/* AI 사용량(2026-12-05, Irene «좌측 메뉴 상단 즈음») — 워크스페이스·사용자별 실비 장부 */}
                <NavItem to="/admin/ai-usage" $isCollapsed={isCollapsed} $active={isActive('/admin/ai-usage')} data-testid="nav-admin-ai-usage"
                  title={isCollapsed ? t('nav.aiUsage', 'AI 사용량') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg></NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.aiUsage', 'AI 사용량')}</NavLabel>
                </NavItem>
                {/* 사용 통계(2026-12-14) — 워크스페이스·멤버 접속·메뉴·흐름·AI 몫 (docs/ADMIN_USAGE_ANALYTICS_DESIGN.md) */}
                <NavItem to="/admin/usage-stats" $isCollapsed={isCollapsed} $active={isActive('/admin/usage-stats')} data-testid="nav-admin-usage-stats"
                  title={isCollapsed ? t('nav.usageStats', '사용 통계') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.usageStats', '사용 통계')}</NavLabel>
                </NavItem>
              </NavSection>
              <NavSection>
                <NavTitle $isCollapsed={isCollapsed}>{t('nav.adminSecSupport','고객 응대')}</NavTitle>
                {adminCountItem('/admin/inquiries', t('nav.inquiries', '문의 인박스'), adminCounts.inquiriesPending, 'nav-badge-admin-inquiries',
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>)}
                {adminCountItem('/admin/feedback', t('nav.feedback', '사용자 피드백'), adminCounts.feedbackPending, 'nav-badge-admin-feedback',
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>)}
                {/* PlanQ 안내방 받은편지함(2026-11-04) — 워크스페이스마다 하나인 PlanQ 방. 사람 연결 요청은 «확인 필요» 알림으로도 온다. */}
                {adminCountItem('/admin/support', t('nav.support', '안내방'), 0, 'nav-badge-admin-support',
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>)}
                {/* 신규 고객 팔로업(2026-11-06) — 가입·체험 중 워크스페이스 상태·도울 일·안내방 메시지 */}
                {adminCountItem('/admin/followup', t('nav.followup', '신규 고객'), 0, 'nav-badge-admin-followup',
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg>)}
                {adminCountItem('/admin/public-pages', t('nav.publicPages', '공개 페이지 심사'), 0, 'nav-badge-admin-public-pages', <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>)}
              </NavSection>
              <NavSection>
                <NavTitle $isCollapsed={isCollapsed}>{t('nav.adminSecBilling','결제·구독')}</NavTitle>
                <NavItem to="/admin/subscriptions" $isCollapsed={isCollapsed} $active={isActive('/admin/subscriptions')}
                  title={isCollapsed ? `${t('nav.subscriptions', '구독 관리')}${adminCounts.subscriptions > 0 ? ` (${adminCounts.subscriptions})` : ''}` : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>
                  </NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.subscriptions', '구독 관리')}</NavLabel>
                  {adminCounts.subscriptions > 0 && (
                    <InboxBadge $collapsed={isCollapsed} data-testid="nav-badge-admin-subscriptions" aria-label={`${t('nav.subscriptions', '구독 관리')} ${adminCounts.subscriptions}`}>
                      {adminCounts.subscriptions > 99 ? '99+' : adminCounts.subscriptions}
                    </InboxBadge>
                  )}
                </NavItem>
                {/* 배지가 있으면 그 배지의 행만 모은 «처리 필요» 탭으로 연다 — 전체 목록에선 무엇이 1건인지 찾을 수 없었다(2026-10-23) */}
                <NavItem to={adminCounts.payments > 0 ? '/admin/payments?todo=1' : '/admin/payments'} $isCollapsed={isCollapsed} $active={isActive('/admin/payments')}
                  title={isCollapsed ? `${t('nav.payments', '결제 이력')}${adminCounts.payments > 0 ? ` (${adminCounts.payments})` : ''}` : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                  </NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.payments', '결제 이력')}</NavLabel>
                  {adminCounts.payments > 0 && (
                    <InboxBadge $collapsed={isCollapsed} data-testid="nav-badge-admin-payments" aria-label={`${t('nav.payments', '결제 이력')} ${adminCounts.payments}`}>
                      {adminCounts.payments > 99 ? '99+' : adminCounts.payments}
                    </InboxBadge>
                  )}
                </NavItem>
                {/* 추천(리퍼럴) 관리 — 보류 건 승인·무효(2026-12-08). 배지 없음(보통은 cron 이 처리) */}
                <NavItem to="/admin/referrals" $isCollapsed={isCollapsed} $active={isActive('/admin/referrals')}
                  title={isCollapsed ? t('nav.referrals', '추천 관리') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/></svg>
                  </NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.referrals', '추천 관리')}</NavLabel>
                </NavItem>
                <NavItem to="/admin/signup-surveys" $isCollapsed={isCollapsed} $active={isActive('/admin/signup-surveys')}
                  title={isCollapsed ? t('nav.signupSurveys', '가입 설문') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/></svg></NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.signupSurveys', '가입 설문')}</NavLabel>
                </NavItem>
              </NavSection>
              <NavSection>
                <NavTitle $isCollapsed={isCollapsed}>{t('nav.adminSecPeople','사용자·워크스페이스')}</NavTitle>
                <NavItem to="/admin/users" $isCollapsed={isCollapsed} $active={isActive('/admin/users')}
                  title={isCollapsed ? t('nav.users') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}><IconUsers /></NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.users')}</NavLabel>
                </NavItem>
                <NavItem to="/admin/businesses" $isCollapsed={isCollapsed} $active={isActive('/admin/businesses')}
                  title={isCollapsed ? t('nav.businesses') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}><IconBusinesses /></NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.businesses')}</NavLabel>
                </NavItem>
              </NavSection>
              <NavSection>
                <NavTitle $isCollapsed={isCollapsed}>{t('nav.adminSecContent','콘텐츠')}</NavTitle>
                {/* 도움말(Q위키) — 개발 사이클이 seed-wiki-content.js 로 채우는 쪽. 여기서는 확인·수정. */}
                <NavItem to="/admin/guide" $isCollapsed={isCollapsed} $active={isActive('/admin/guide')}
                  title={isCollapsed ? t('nav.wiki', '도움말 관리') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
                  </NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.wiki', '도움말 관리')}</NavLabel>
                </NavItem>
                {/* 새소식·인사이트 — 사람이 쓰는 쪽(릴리즈 노트·제품 소식). 사용자는 /insights 에서 본다. */}
                <NavItem to="/admin/updates" $isCollapsed={isCollapsed} $active={isActive('/admin/updates')}
                  title={isCollapsed ? t('nav.updates', '새소식·인사이트') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 11a9 9 0 0 1 9 9"/><path d="M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1"/></svg>
                  </NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.updates', '새소식·인사이트')}</NavLabel>
                </NavItem>
                {/* SNS 발송 — 인사이트 글을 채널별 소재로(2026-10-22, docs/SNS_PUBLISH_DESIGN.md 단계 1) */}
                <NavItem to="/admin/social" $isCollapsed={isCollapsed} $active={isActive('/admin/social')}
                  title={isCollapsed ? t('nav.social', 'SNS 발송') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                  </NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.social', 'SNS 발송')}</NavLabel>
                </NavItem>
                {/* 영상 공방 — 기능 영상 계획표·제작·유튜브 링크·발행(2026-12-06, docs/DEMO_VIDEO_DESIGN.md §20.9·§21) */}
                <NavItem to="/admin/videos" $isCollapsed={isCollapsed} $active={isActive('/admin/videos')}
                  title={isCollapsed ? t('nav.videos', '영상 공방') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="15" height="14" rx="2"/><path d="m17 10 5-3v10l-5-3z"/></svg>
                  </NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.videos', '영상 공방')}</NavLabel>
                </NavItem>
                {/* 공지 배너 — 플랫폼 설정 안에 묻혀 있어 찾지 못했다(Irene). 진입점을 메뉴로 올린다. */}
                <NavItem to="/admin/platform-settings#announcement" $isCollapsed={isCollapsed} $active={false}
                  title={isCollapsed ? t('nav.announcement', '공지 배너') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 11v3a1 1 0 0 0 1 1h3l4 4V6L7 10H4a1 1 0 0 0-1 1z"/><path d="M16 8a5 5 0 0 1 0 8"/></svg>
                  </NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.announcement', '공지 배너')}</NavLabel>
                </NavItem>
              </NavSection>
              <NavSection>
                <NavTitle $isCollapsed={isCollapsed}>{t('nav.adminSecMonitor','분석·모니터링')}</NavTitle>
                {/* 개발 현황 — 배포마다 무엇을 했고 무엇이 열려 있는지. 사용자용 릴리즈노트와 다른 화면이다. */}
                <NavItem to="/admin/dev-status" $isCollapsed={isCollapsed} $active={isActive('/admin/dev-status')}
                  title={isCollapsed ? t('nav.devStatus', '개발 현황') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>
                  </NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.devStatus', '개발 현황')}</NavLabel>
                </NavItem>
                {/* 랜딩 방문 — 쿠키 없는 우리 집계(공개 소개·인사이트·Q위키만). 2026-09-21 */}
                <NavItem to="/admin/landing-visits" $isCollapsed={isCollapsed} $active={isActive('/admin/landing-visits')}
                  title={isCollapsed ? t('nav.landingVisits', '랜딩 방문') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
                  </NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.landingVisits', '랜딩 방문')}</NavLabel>
                </NavItem>
                {/* Cue 질문 분석 — 주제 통계 + 가명 원문(30일). user/business id 없는 원장. 2026-10-07 */}
                <NavItem to="/admin/cue-questions" $isCollapsed={isCollapsed} $active={isActive('/admin/cue-questions')}
                  title={isCollapsed ? t('nav.cueQuestions', 'Cue 질문 분석') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                  </NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.cueQuestions', 'Cue 질문 분석')}</NavLabel>
                </NavItem>
                <NavItem to="/admin/email-logs" $isCollapsed={isCollapsed} $active={isActive('/admin/email-logs')}
                  title={isCollapsed ? t('nav.emailLogs', '메일 발송 모니터링') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
                  </NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.emailLogs', '메일 발송 모니터링')}</NavLabel>
                </NavItem>
                <NavItem to="/admin/push-logs" $isCollapsed={isCollapsed} $active={isActive('/admin/push-logs')}
                  title={isCollapsed ? (t('nav.pushLogs', { defaultValue: 'Push 발송 모니터링' }) as string) : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                  </NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.pushLogs', { defaultValue: 'Push 발송 모니터링' }) as string}</NavLabel>
                </NavItem>
                <NavItem to="/admin/audit-logs" $isCollapsed={isCollapsed} $active={isActive('/admin/audit-logs')}
                  title={isCollapsed ? t('nav.adminAuditLogs', '감사 로그') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="15" y2="17"/></svg>
                  </NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.adminAuditLogs', '감사 로그')}</NavLabel>
                </NavItem>
              </NavSection>
              <NavSection>
                <NavTitle $isCollapsed={isCollapsed}>{t('nav.adminSecSettings','설정')}</NavTitle>
                <NavItem to="/admin/platform-settings" $isCollapsed={isCollapsed} $active={isActive('/admin/platform-settings')}
                  title={isCollapsed ? t('nav.platformSettings', '플랫폼 설정') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
                  </NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.platformSettings', '플랫폼 설정')}</NavLabel>
                </NavItem>
                <NavItem to="/admin/billing-settings" $isCollapsed={isCollapsed} $active={isActive('/admin/billing-settings')}
                  title={isCollapsed ? t('nav.billingSettings', '결제 설정') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
                  </NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.billingSettings', '결제 설정')}</NavLabel>
                </NavItem>
                <NavItem to="/admin/notifications" $isCollapsed={isCollapsed} $active={isActive('/admin/notifications')}
                  title={isCollapsed ? t('nav.adminNotifications', '내 알림 설정') : undefined}>
                  <NavIcon $isCollapsed={isCollapsed}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                  </NavIcon>
                  <NavLabel $isCollapsed={isCollapsed}>{t('nav.adminNotifications', '내 알림 설정')}</NavLabel>
                </NavItem>
              </NavSection>
              {/* nav-registry:admin:end */}
            </>
          ) : (
            <>
              {/* nav-registry:workspace:start — 이 구간의 링크 경로는 전부 config/navMenus WORKSPACE_MENUS 에 있어야 한다(가드 navregistry) */}
              <NavSection>
                {/* P3 — 고객의 첫 화면(창구의 app 모드). 메뉴 표(navMenus 'home')와 같은 값·같은 역할 */}
                {show('/home') && (
                  <NavItem to="/home" $isCollapsed={isCollapsed} $active={isActive('/home')}
                    data-testid="nav-home" title={isCollapsed ? t('nav.home', '홈') : undefined}>
                    <NavIcon $isCollapsed={isCollapsed}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9.5 12 3l9 6.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>
                    </NavIcon>
                    <NavLabel $isCollapsed={isCollapsed}>{t('nav.home', '홈')}</NavLabel>
                  </NavItem>
                )}
                {show('/dashboard') && (
                  <NavItem to="/dashboard" $isCollapsed={isCollapsed} $active={isActive('/dashboard')}
                    title={isCollapsed ? t('nav.dashboard') : undefined}>
                    <NavIcon $isCollapsed={isCollapsed}><IconDashboard /></NavIcon>
                    <NavLabel $isCollapsed={isCollapsed}>{t('nav.dashboard')}</NavLabel>
                  </NavItem>
                )}
                {show('/inbox') && (
                  <NavItem to="/inbox" $isCollapsed={isCollapsed} $active={isActive('/inbox') || isActive('/todo')}
                    title={isCollapsed ? `${t('nav.inbox', '확인 필요')}${inboxCount > 0 ? ` (${inboxCount})` : ''}` : undefined}>
                    <NavIcon $isCollapsed={isCollapsed}><IconTodo /></NavIcon>
                    <NavLabel $isCollapsed={isCollapsed}>{t('nav.inbox', '확인 필요')}</NavLabel>
                    {inboxCount > 0 && (
                      <InboxBadge $collapsed={isCollapsed} data-testid="nav-badge-inbox"
                        aria-label={t('nav.inboxCount', { count: inboxCount, defaultValue: '미처리 {{count}}건' }) as string}>
                        {inboxCount > 99 ? '99+' : inboxCount}
                      </InboxBadge>
                    )}
                  </NavItem>
                )}
              </NavSection>

              {hasBiz('owner', 'member', 'client') && (
                <NavSection>
                  
                  <EditableNavSection section="features" prefs={user?.nav_prefs} editable={hasBiz('owner', 'member')} isCollapsed={isCollapsed} onSave={saveNavPrefs}
                    renderTitle={(action) => action
                      ? <NavTitleRow><NavTitle $isCollapsed={isCollapsed}>{t('nav.sectionFeatures')}</NavTitle>{action}</NavTitleRow>
                      : <NavTitle $isCollapsed={isCollapsed}>{t('nav.sectionFeatures')}</NavTitle>}
                    renderMore={(m) => <NavMoreRow {...m} section="features" isCollapsed={isCollapsed} />}
                    items={[
                    { key: 'talk', label: t('nav.talk', 'Q talk') as string, count: talkUnreadCount, active: isActive('/talk'), node: show('/talk') && (
                      <NavItem to="/talk" $isCollapsed={isCollapsed} $active={isActive('/talk')}
                        title={isCollapsed ? `${t('nav.talk')}${talkUnreadCount > 0 ? ` (${talkUnreadCount})` : ''}` : undefined}>
                        <NavIcon $isCollapsed={isCollapsed}><IconTalk /></NavIcon>
                        <NavLabel $isCollapsed={isCollapsed}>{t('nav.talk')}</NavLabel>
                        {talkUnreadCount > 0 && (
                          <InboxBadge $collapsed={isCollapsed} data-testid="nav-badge-talk"
                            aria-label={`${t('nav.talk')} ${talkUnreadCount}`}>
                            {talkUnreadCount > 99 ? '99+' : talkUnreadCount}
                          </InboxBadge>
                        )}
                      </NavItem>
                    ) },
                    { key: 'mail', label: t('nav.qmail', 'Q mail') as string, count: mailMenuCount, active: isActive('/mail'), node: show('/mail') && (
                      <NavItem to="/mail" $isCollapsed={isCollapsed}
                        $active={isActive('/mail')}
                        title={isCollapsed ? `${t('nav.qmail', 'Q mail')}${mailMenuCount > 0 ? ` (${mailMenuCount})` : ''}` : undefined}>
                        <NavIcon $isCollapsed={isCollapsed}><IconMail /></NavIcon>
                        <NavLabel $isCollapsed={isCollapsed}>{t('nav.qmail', 'Q mail')}</NavLabel>
                        {mailMenuCount > 0 && (
                          <InboxBadge $collapsed={isCollapsed} aria-label={`${t('nav.qmail', 'Q mail')} ${mailMenuCount}`}>
                            {mailMenuCount > 99 ? '99+' : mailMenuCount}
                          </InboxBadge>
                        )}
                      </NavItem>
                    ) },
                    { key: 'sale', label: t('nav.qsale', 'Q sales') as string, count: saleMenuCount, active: isActive('/sale'), node: show('/sale') && (
                      <NavItem to="/sale" $isCollapsed={isCollapsed}
                        $active={isActive('/sale')}
                        title={isCollapsed ? `${t('nav.qsale', 'Q sales')}${saleMenuCount > 0 ? ` (${saleMenuCount})` : ''}` : undefined}>
                        <NavIcon $isCollapsed={isCollapsed}><IconSale /></NavIcon>
                        <NavLabel $isCollapsed={isCollapsed}>{t('nav.qsale', 'Q sales')}</NavLabel>
                        {!isCollapsed && <BetaChip path="/sale" />}
                        {saleMenuCount > 0 && (
                          <InboxBadge $collapsed={isCollapsed} data-testid="nav-badge-sale"
                            aria-label={`${t('nav.qsale', 'Q sales')} ${saleMenuCount}`}>
                            {saleMenuCount > 99 ? '99+' : saleMenuCount}
                          </InboxBadge>
                        )}
                      </NavItem>
                    ) },
                    { key: 'task', label: t('nav.task') as string, count: taskMenuCount, active: isActive('/tasks'), node: show('/tasks') && (
                      <NavItem to="/tasks" $isCollapsed={isCollapsed} $active={isActive('/tasks')}
                        title={isCollapsed ? `${t('nav.task')}${taskMenuCount > 0 ? ` (${taskMenuCount})` : ''}` : undefined}>
                        <NavIcon $isCollapsed={isCollapsed}><IconTask /></NavIcon>
                        <NavLabel $isCollapsed={isCollapsed}>{t('nav.task')}</NavLabel>
                        {taskMenuCount > 0 && (
                          <InboxBadge $collapsed={isCollapsed} data-testid="nav-badge-task"
                            aria-label={`${t('nav.task')} ${taskMenuCount}`}>
                            {taskMenuCount > 99 ? '99+' : taskMenuCount}
                          </InboxBadge>
                        )}
                      </NavItem>
                    ) },
                    { key: 'project', label: t('nav.project') as string, count: 0, active: isActive('/projects'), node: show('/projects') && (
                      <NavItem to="/projects" $isCollapsed={isCollapsed} $active={isActive('/projects')}
                        title={isCollapsed ? t('nav.project') : undefined}>
                        <NavIcon $isCollapsed={isCollapsed}><IconProject /></NavIcon>
                        <NavLabel $isCollapsed={isCollapsed}>{t('nav.project')}</NavLabel>
                      </NavItem>
                    ) },
                    { key: 'calendar', label: t('nav.calendar') as string, count: calendarMenuCount, active: isActive('/calendar'), node: show('/calendar') && (
                      <NavItem to="/calendar" $isCollapsed={isCollapsed} $active={isActive('/calendar')}
                        title={isCollapsed ? t('nav.calendar') : undefined}>
                        <NavIcon $isCollapsed={isCollapsed}><IconCalendar /></NavIcon>
                        <NavLabel $isCollapsed={isCollapsed}>{t('nav.calendar')}</NavLabel>
                        {calendarMenuCount > 0 && (
                          <InboxBadge $collapsed={isCollapsed} data-testid="nav-badge-calendar"
                            aria-label={`${t('nav.calendar')} ${calendarMenuCount}`}>
                            {calendarMenuCount > 99 ? '99+' : calendarMenuCount}
                          </InboxBadge>
                        )}
                      </NavItem>
                    ) },
                    { key: 'note', label: t('nav.note') as string, count: 0, active: isActive('/notes'), node: show('/notes') && (
                      <NavItem to="/notes" $isCollapsed={isCollapsed} $active={isActive('/notes')}
                        title={isCollapsed ? t('nav.note') : undefined}>
                        <NavIcon $isCollapsed={isCollapsed}><IconNote /></NavIcon>
                        <NavLabel $isCollapsed={isCollapsed}>{t('nav.note')}</NavLabel>
                        <NoteNavRecording collapsed={isCollapsed} />
                      </NavItem>
                    ) },
                    { key: 'docs', label: t('nav.docs') as string, count: docsMenuCount, active: isActive('/docs'), node: show('/docs') && (
                      <NavItem to="/docs" $isCollapsed={isCollapsed} $active={isActive('/docs')}
                        title={isCollapsed ? t('nav.docs') : undefined}>
                        <NavIcon $isCollapsed={isCollapsed}><IconDocs /></NavIcon>
                        <NavLabel $isCollapsed={isCollapsed}>{t('nav.docs')}</NavLabel>
                        {docsMenuCount > 0 && (
                          <InboxBadge $collapsed={isCollapsed} data-testid="nav-badge-docs"
                            aria-label={`${t('nav.docs')} ${docsMenuCount}`}>
                            {docsMenuCount > 99 ? '99+' : docsMenuCount}
                          </InboxBadge>
                        )}
                      </NavItem>
                    ) },
                    { key: 'info', label: t('nav.qinfo', 'Q info') as string, count: 0, active: isActive('/info') || isActive('/knowledge'), node: show('/info') && (
                      <NavItem to="/info" $isCollapsed={isCollapsed} $active={isActive('/info') || isActive('/knowledge')}
                        title={isCollapsed ? t('nav.qinfo', 'Q info') : undefined}>
                        <NavIcon $isCollapsed={isCollapsed}>
                          <IconInfo />
                        </NavIcon>
                        <NavLabel $isCollapsed={isCollapsed}>{t('nav.qinfo', 'Q info')}</NavLabel>
                      </NavItem>
                    ) },
                    { key: 'files', label: t('nav.file') as string, count: 0, active: isActive('/files'), node: show('/files') && (
                      <NavItem to="/files" $isCollapsed={isCollapsed} $active={isActive('/files')}
                        title={isCollapsed ? t('nav.file') : undefined}>
                        <NavIcon $isCollapsed={isCollapsed}><IconFile /></NavIcon>
                        <NavLabel $isCollapsed={isCollapsed}>{t('nav.file')}</NavLabel>
                      </NavItem>
                    ) },
                    { key: 'bill', label: t('nav.qbill', 'Q Bill') as string, count: billMenuCount, active: isActive('/bills') || isActive('/billing'), node: show('/bills') && (
                      <NavItem to="/bills" $isCollapsed={isCollapsed}
                        $active={isActive('/bills') || isActive('/billing')}
                        title={isCollapsed ? `${t('nav.qbill', 'Q Bill')}${billMenuCount > 0 ? ` (${billMenuCount})` : ''}` : undefined}>
                        <NavIcon $isCollapsed={isCollapsed}><IconBill /></NavIcon>
                        <NavLabel $isCollapsed={isCollapsed}>{t('nav.qbill', 'Q Bill')}</NavLabel>
                        {billMenuCount > 0 && (
                          <InboxBadge $collapsed={isCollapsed} aria-label={`${t('nav.qbill', 'Q Bill')} ${billMenuCount}`}>
                            {billMenuCount > 99 ? '99+' : billMenuCount}
                          </InboxBadge>
                        )}
                      </NavItem>
                    ) },
                    ]} />
                </NavSection>
              )}

              {/* ─── 개인 (Personal) — 사이클 N+9 — VISIBILITY_VOCABULARY §5 ─── */}
              {hasBiz('owner', 'member') && (
                <NavSection>
                  
                  <EditableNavSection section="personal" prefs={user?.nav_prefs} editable={hasBiz('owner', 'member')} isCollapsed={isCollapsed} onSave={saveNavPrefs}
                    renderTitle={(action) => action
                      ? <NavTitleRow><NavTitle $isCollapsed={isCollapsed}>{t('nav.sectionPersonal', '개인')}</NavTitle>{action}</NavTitleRow>
                      : <NavTitle $isCollapsed={isCollapsed}>{t('nav.sectionPersonal', '개인')}</NavTitle>}
                    renderMore={(m) => <NavMoreRow {...m} section="personal" isCollapsed={isCollapsed} />}
                    items={[
                    { key: 'personal-vault', label: t('nav.personalVault', '개인 보관함') as string, count: 0, active: isActive('/personal-vault'), node: show('/personal-vault') && (
                      <NavItem to="/personal-vault" $isCollapsed={isCollapsed} $active={isActive('/personal-vault')}
                        title={isCollapsed ? t('nav.personalVault', '개인 보관함') : undefined}>
                        <NavIcon $isCollapsed={isCollapsed}><IconVault />
                        </NavIcon>
                        <NavLabel $isCollapsed={isCollapsed}>{t('nav.personalVault', '개인 보관함')}</NavLabel>
                      </NavItem>
                    ) },
                    /* ★ 2026-09-21 (#423) — 새 소식·알림을 개인 메뉴에서 **뺐다.** Irene: *"개인 메뉴에서
                        새소식 알림 그냥 빼. 이상해."* 둘은 헤더의 스피커·종 아이콘이 여는 화면이다.
                        탭 이름은 config/navMenus.ts EXTRA_PAGE_LABELS 가 계속 준다. */
                    { key: 'received-signatures', label: t('nav.signatures', '받은·보낸 서명') as string, count: signMenuCount, active: isActive('/signatures/received') || isActive('/signatures/sent'), node: show('/signatures/received') && (
                      <NavItem to="/signatures/received" $isCollapsed={isCollapsed} $active={isActive('/signatures/received') || isActive('/signatures/sent')}
                        title={isCollapsed ? t('nav.signatures', '받은·보낸 서명') : undefined}>
                        <NavIcon $isCollapsed={isCollapsed}><IconSignature />
                        </NavIcon>
                        <NavLabel $isCollapsed={isCollapsed}>{t('nav.signatures', '받은·보낸 서명')}</NavLabel>
                        {signMenuCount > 0 && (
                          <InboxBadge $collapsed={isCollapsed} data-testid="nav-badge-sign-received"
                            aria-label={`${t('nav.receivedSignatures', '받은 서명')} ${signMenuCount}`}>
                            {signMenuCount > 99 ? '99+' : signMenuCount}
                          </InboxBadge>
                        )}
                      </NavItem>
                    ) },
                    /* #208 — 내 출퇴근·내 휴가는 **개인** 것이다. 승인·팀 현황·통계는
                        설정 > 근태 관리(관리자)로 따로 나갔다 — 성격이 다른 둘을 한 화면에 묶지 않는다. */
                    { key: 'attendance', label: t('nav.attendance', '근태·휴가') as string, count: attendanceMenuCount, active: isActive('/attendance'), node: show('/attendance') && (
                      <NavItem to="/attendance" $isCollapsed={isCollapsed} $active={isActive('/attendance')}
                        title={isCollapsed ? t('nav.attendance', '근태·휴가') : undefined}>
                        <NavIcon $isCollapsed={isCollapsed}>
                          <IconAttendance />
                        </NavIcon>
                        <NavLabel $isCollapsed={isCollapsed}>{t('nav.attendance', '근태·휴가')}</NavLabel>
                        {attendanceMenuCount > 0 && (
                          <InboxBadge $collapsed={isCollapsed} data-testid="nav-badge-attendance"
                            aria-label={`${t('nav.attendance', '근태·휴가')} ${attendanceMenuCount}`}>
                            {attendanceMenuCount > 99 ? '99+' : attendanceMenuCount}
                          </InboxBadge>
                        )}
                      </NavItem>
                    ) },
                    /* 급여·계약 — 메뉴 하나: 기능이 켜져 있으면 누구나(관리자는 관리 탭, 직원은 내 명세서 — docs/PAYROLL_DESIGN.md §9) */
                    { key: 'payroll', label: t('nav.payroll', '급여·계약') as string, count: 0, active: isActive('/payroll'), node: show('/payroll') && (
                      <NavItem to="/payroll" $isCollapsed={isCollapsed} $active={isActive('/payroll')}
                        data-testid="nav-payroll" title={isCollapsed ? t('nav.payroll', '급여·계약') : undefined}>
                        <NavIcon $isCollapsed={isCollapsed}>
                          <IconPayroll />
                        </NavIcon>
                        <NavLabel $isCollapsed={isCollapsed}>{t('nav.payroll', '급여·계약')}</NavLabel>
                      </NavItem>
                    ) },
                    /* 2026-09-21 — 문의·피드백은 개인 섹션 맨 아래(근태·휴가 다음). 솔루션에 대한 것이라 나의 일 메뉴들 뒤에 둔다 */
                    { key: 'my-feedback', label: t('nav.myFeedback', '문의·피드백') as string, count: 0, active: isActive('/me/feedback'), node: show('/me/feedback') && (
                      <NavItem to="/me/feedback" $isCollapsed={isCollapsed} $active={isActive('/me/feedback')}
                        title={isCollapsed ? t('nav.myFeedback', '문의·피드백') : undefined}>
                        <NavIcon $isCollapsed={isCollapsed}>
                          <IconFeedback />
                        </NavIcon>
                        <NavLabel $isCollapsed={isCollapsed}>
                          {t('nav.myFeedback', '문의·피드백')}
                          {/* 메뉴명에는 넣지 않고 보조로 — 워크스페이스 안이지만 **솔루션(PlanQ)** 에 대한 문의다 (Irene 2026-09-21) */}
                          <NavSubTag>{t('nav.myFeedbackSub', 'PlanQ')}</NavSubTag>
                        </NavLabel>
                      </NavItem>
                    ) },
                    ]} />
                </NavSection>
              )}

              {/* 통계·분석 + 설정 — 단일 NavItem, 클릭 시 첫 하위로 이동 → SecondaryPanel 자동 표시 */}
              {/* 모바일에서는 SecondaryPanel 이 숨겨지므로 NavItem 아래 인라인 아코디언으로 서브 메뉴 펼침 */}
              {hasBiz('owner', 'member') && (
                <NavSection>
                  <NavTitle $isCollapsed={isCollapsed}>{t('nav.sectionManage', '관리')}</NavTitle>
                  {show('/stats/overview') && (
                    <NavItem
                      to="/stats/overview"
                      onClick={handleSecondaryNavClick('reports')}
                      $isCollapsed={isCollapsed}
                      $active={isActive('/stats')}
                      title={isCollapsed ? t('nav.sectionReports', '통계·분석') : undefined}
                    >
                      <NavIcon $isCollapsed={isCollapsed}><IconInsights /></NavIcon>
                      <NavLabel $isCollapsed={isCollapsed}>{t('nav.sectionReports', '통계·분석')}</NavLabel>
                    </NavItem>
                  )}
                  {(isActive('/stats') || mobileExpandedSection === 'reports') && (
                    <AccordionWrap>
                      {show('/stats/overview') && (
                        <AccordionItem to="/stats/overview" $active={isActive('/stats/overview')}>
                          <IconStatsOverview /> {t('nav.statsOverview', '개요')}
                        </AccordionItem>
                      )}
                      {show('/stats/tasks') && (
                        <AccordionItem to="/stats/tasks" $active={isActive('/stats/tasks')}>
                          <IconStatsTime /> {t('nav.statsTaskTime', '업무·시간')}
                        </AccordionItem>
                      )}
                      {show('/stats/weekly') && (
                        <AccordionItem to="/stats/weekly" $active={isActive('/stats/weekly')}>
                          <IconStatsTime /> {t('nav.statsWeekly', { defaultValue: '주간 추세' }) as string}
                        </AccordionItem>
                      )}
                      {show('/stats/profit') && (
                        <AccordionItem to="/stats/profit" $active={isActive('/stats/profit')}>
                          <IconStatsProfit /> {t('nav.statsProfit', '프로젝트 수익성')}
                        </AccordionItem>
                      )}
                      {show('/stats/team') && (
                        <AccordionItem to="/stats/team" $active={isActive('/stats/team')}>
                          <IconStatsTeam /> {t('nav.statsTeam', '팀 생산성')}
                        </AccordionItem>
                      )}
                      {show('/stats/attendance') && (
                        <AccordionItem to="/stats/attendance" data-testid="nav-stats-attendance" $active={isActive('/stats/attendance')}>
                          <IconAttendance /> {t('nav.statsAttendance', '근태·휴가')}
                        </AccordionItem>
                      )}
                      {show('/stats/finance') && (
                        <AccordionItem to="/stats/finance" $active={isActive('/stats/finance')}>
                          <IconStatsFinance /> {t('nav.statsFinance', '비용·재무')}
                        </AccordionItem>
                      )}
                      {show('/stats/entry') && (
                        <AccordionItem to="/stats/entry" $active={isActive('/stats/entry')}>
                          <IconStatsTeam /> {t('nav.statsEntry', '고객 유입')}
                        </AccordionItem>
                      )}
                      {show('/stats/reports') && (
                        <AccordionItem to="/stats/reports" $active={isActive('/stats/reports')}>
                          <IconStatsReports /> {t('nav.statsReports', '보고서')}
                        </AccordionItem>
                      )}
                    </AccordionWrap>
                  )}
                  {show('/business/settings') && (
                    <NavItem
                      to="/business/settings"
                      onClick={handleSecondaryNavClick('settings')}
                      $isCollapsed={isCollapsed}
                      $active={currentSecondary === 'settings'}
                      title={isCollapsed ? t('nav.settings') : undefined}
                    >
                      <NavIcon $isCollapsed={isCollapsed}><IconGear /></NavIcon>
                      <NavLabel $isCollapsed={isCollapsed}>{t('nav.settings')}</NavLabel>
                    </NavItem>
                  )}
                  {(currentSecondary === 'settings' || mobileExpandedSection === 'settings') && (
                    <AccordionWrap>
                      {show('/business/settings') && (
                        <AccordionItem
                          to="/business/settings"
                          $active={
                            location.pathname === '/business/settings'
                            || location.pathname === '/settings'
                            || location.pathname === '/business/settings/brand'
                            || location.pathname === '/business/settings/legal'
                          }
                        >
                          <IconBuilding /> {t('nav.workspaceSettings', '워크스페이스')}
                        </AccordionItem>
                      )}
                      {show('/business/settings/plan') && (
                        <AccordionItem
                          to="/business/settings/plan"
                          $active={location.pathname.includes('/plan')}
                        >
                          <IconCreditCard /> {t('nav.plan', '구독 플랜')}
                        </AccordionItem>
                      )}
                      {show('/business/settings/attendance') && (
                        <AccordionItem
                          to="/business/settings/attendance"
                          $active={location.pathname.includes('/business/settings/attendance')}
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>
                          {t('nav.attendanceAdmin', '근태 관리')}
                        </AccordionItem>
                      )}
                      {/* 급여 설정 — 기능 켜기·끄기·급여 담당자(대표만) */}
                      {show('/business/settings/payroll') && (
                        <AccordionItem
                          to="/business/settings/payroll"
                          data-testid="nav-payroll-settings"
                          $active={location.pathname.includes('/business/settings/payroll')}
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/></svg>
                          {t('nav.payrollSettings', '급여 설정')}
                        </AccordionItem>
                      )}
                      {/* 활동 기록 — 누가 언제 무엇을 했는지(삭제 포함). owner/admin 만.
                          (Irene 2026-08-31: "잘못해서 삭제하고 문제되면 책임여부 문제") */}
                      {show('/business/settings/activity') && (
                        <AccordionItem
                          to="/business/settings/activity"
                          data-testid="nav-activity-log"
                          $active={location.pathname.includes('/business/settings/activity')}
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v18h18"/><polyline points="7 14 11 10 15 13 21 7"/></svg>
                          {t('nav.activityLog', { defaultValue: '활동 기록' })}
                        </AccordionItem>
                      )}
                      {/* 서명 관리 — 워크스페이스의 서명·확인 요청 전체(요청자·상태). owner/admin(2026-10-23) */}
                      {show('/business/settings/signatures') && (<AccordionItem to="/business/settings/signatures" data-testid="nav-signature-manage"
                        $active={location.pathname.includes('/business/settings/signatures')}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></svg>{t('nav.signatureManage', { defaultValue: '서명 관리' })}</AccordionItem>)}
                      {show('/business/settings/work-env') && (
                        <AccordionItem
                          to="/business/settings/work-env"
                          $active={location.pathname.includes('/work-env') || location.pathname.includes('/language') || location.pathname.includes('/timezone') || location.pathname.includes('/work-flow')}
                        >
                          <IconSliders /> {t('nav.workEnv', '업무 환경')}
                        </AccordionItem>
                      )}

                      {show('/business/settings/public-page') && (<AccordionItem to="/business/settings/public-page" data-testid="nav-public-page"
                        $active={location.pathname.includes('/business/settings/public-page')}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>{t('nav.publicPage', { defaultValue: '공개 페이지' })}</AccordionItem>)}
                      {show('/business/settings/permissions') && (
                        <AccordionItem
                          to="/business/settings/permissions"
                          $active={location.pathname.includes('/permissions')}
                        >
                          <IconShield /> {t('nav.permissions', '권한')}
                        </AccordionItem>
                      )}
                      {show('/business/settings/billing') && (
                        <AccordionItem
                          to="/business/settings/billing"
                          $active={location.pathname.includes('/billing')}
                        >
                          <IconReceipt /> {t('nav.billing', '청구')}
                        </AccordionItem>
                      )}

                      {/* 〈구성원〉 */}
                      {hasBiz('owner', 'member') && (
                        <AccordionGroupLabel>{t('nav.subMembers', '구성원')}</AccordionGroupLabel>
                      )}
                      {show('/business/org') && (
                        <AccordionItem
                          to="/business/org"
                          $active={isActive('/business/org')}
                        >
                          <IconMembers /> {t('nav.org', '조직')}
                        </AccordionItem>
                      )}
                      {show('/business/members') && (
                        <AccordionItem
                          to="/business/members"
                          $active={isActive('/business/members')}
                        >
                          <IconMembers /> {t('nav.members')}
                        </AccordionItem>
                      )}
                      {show('/business/settings/cue') && (
                        <AccordionItem
                          to="/business/settings/cue"
                          $active={location.pathname.includes('/cue')}
                        >
                          <IconInsights /> {t('nav.cue', 'Cue')}
                        </AccordionItem>
                      )}

                      {/* 〈연동〉 */}
                      {hasBiz('owner', 'member') && (
                        <AccordionGroupLabel>{t('nav.subIntegration', '연동')}</AccordionGroupLabel>
                      )}
                      {show('/business/settings/mail-accounts') && (
                        <AccordionItem
                          to="/business/settings/mail-accounts"
                          $active={location.pathname.includes('/mail-accounts') && !accountScope}
                        >
                          <IconInbox /> {t('nav.companyMail', '회사 메일함')}
                        </AccordionItem>
                      )}
                      {show('/business/settings/email') && (
                        <AccordionItem
                          to="/business/settings/email"
                          $active={location.pathname.includes('/email')}
                        >
                          <IconMail /> {t('nav.email', '자동 발송 메일')}
                        </AccordionItem>
                      )}
                      {show('/business/settings/storage') && (
                        <AccordionItem
                          to="/business/settings/storage"
                          $active={location.pathname.includes('/storage')}
                        >
                          <IconFile /> {t('nav.storage', '파일·외부 연동')}
                        </AccordionItem>
                      )}

                      {show('/business/settings/data-export') && (
                        <AccordionItem
                          to="/business/settings/data-export"
                          $active={location.pathname.includes('/data-export')}
                        >
                          <IconDownload /> {t('nav.wsBackup', '워크스페이스 백업')}
                        </AccordionItem>
                      )}
                    </AccordionWrap>
                  )}

                  {/* 내 계정 — 개인 2뎁스 */}
                  {show('/profile') && (
                    <NavItem
                      to="/profile"
                      onClick={handleSecondaryNavClick('account')}
                      $isCollapsed={isCollapsed}
                      $active={currentSecondary === 'account'}
                      title={isCollapsed ? t('nav.myAccount', '내 계정') : undefined}
                    >
                      <NavIcon $isCollapsed={isCollapsed}><IconUsers /></NavIcon>
                      <NavLabel $isCollapsed={isCollapsed}>{t('nav.myAccount', '내 계정')}</NavLabel>
                    </NavItem>
                  )}
                  {(currentSecondary === 'account' || mobileExpandedSection === 'account') && (
                    <AccordionWrap>
                      {show('/profile') && (
                        <AccordionItem to="/profile" $active={location.pathname === '/profile'}>
                          <IconUsers /> {t('user.profile')}
                        </AccordionItem>
                      )}
                      {show('/me/cards') && <AccordionItem to="/me/cards" $active={location.pathname.startsWith('/me/cards')}><IconIdCard /> {t('nav.myCards', '내 명함')}</AccordionItem>}
                      {show('/profile/integrations') && (
                        <AccordionItem to="/profile/integrations" $active={location.pathname.startsWith('/profile/integrations')}>
                          <IconPlug /> {t('nav.myIntegrations', '내 외부 연동')}
                        </AccordionItem>
                      )}
                      {show('/business/settings/mail-accounts?scope=personal') && (
                        <AccordionItem
                          to="/business/settings/mail-accounts?scope=personal"
                          $active={location.pathname.includes('/mail-accounts') && accountScope}
                        >
                          <IconMail /> {t('nav.myMailAccounts', '내 메일 계정')}
                        </AccordionItem>
                      )}
                      {show('/me/work-settings') && (
                        <AccordionItem to="/me/work-settings" $active={location.pathname.startsWith('/me/work-settings')}>
                          <IconSliders /> {t('nav.myWorkEnv', '내 업무 환경')}
                        </AccordionItem>
                      )}
                      {show('/business/settings/notifications') && (
                        <AccordionItem
                          to="/business/settings/notifications"
                          $active={location.pathname.includes('/notifications')}
                        >
                          <IconBell /> {t('nav.myNotifications', '내 알림')}
                        </AccordionItem>
                      )}
                      {show('/business/settings/data-export?scope=personal') && (
                        <AccordionItem
                          to="/business/settings/data-export?scope=personal"
                          $active={location.pathname.includes('/data-export') && accountScope}
                        >
                          <IconDownload /> {t('nav.myData', '내 데이터')}
                        </AccordionItem>
                      )}
                    </AccordionWrap>
                  )}
                </NavSection>
              )}
              {hasBiz('client') && (
                <NavSection>
                  <NavTitle $isCollapsed={isCollapsed} />
                  {show('/profile') && (
                    <NavItem
                      to="/profile"
                      $isCollapsed={isCollapsed}
                      $active={
                        location.pathname.startsWith('/profile') ||
                        location.pathname.startsWith('/business/settings/notifications')
                      }
                      title={isCollapsed ? t('nav.settings') : undefined}
                    >
                      <NavIcon $isCollapsed={isCollapsed}><IconGear /></NavIcon>
                      <NavLabel $isCollapsed={isCollapsed}>{t('nav.settings')}</NavLabel>
                    </NavItem>
                  )}
                  {(location.pathname.startsWith('/profile')
                    || location.pathname.startsWith('/business/settings/notifications')) && (
                    <AccordionWrap>
                      {show('/profile') && (
                        <AccordionItem to="/profile" $active={isActive('/profile')}>
                          <IconUsers /> {t('user.profile')}
                        </AccordionItem>
                      )}
                      {show('/business/settings/notifications') && (
                        <AccordionItem
                          to="/business/settings/notifications"
                          $active={location.pathname.includes('/notifications')}
                        >
                          <IconBell /> {t('nav.notifications', '알림')}
                        </AccordionItem>
                      )}
                    </AccordionWrap>
                  )}
                </NavSection>
              )}
              {/* nav-registry:workspace:end */}
            </>
          )}
          {/* 폰에서만 — 시계·근태를 메뉴 끝에 붙여 스크롤에 태운다.
              접힌 사이드바(데스크탑)는 해당 없음. */}
          {isMobileNav && !isCollapsed && (
            <MobileStatusSlot>{statusBlock}</MobileStatusSlot>
          )}
        </SidebarNav>

        <SidebarFooter $isCollapsed={isCollapsed}>
          {!isCollapsed && (
            <>
              {/* 폰에서는 이 블록이 메뉴 안(스크롤 영역 끝)으로 옮겨간다 — 아래 statusBlock 참조 */}
              {!isMobileNav && (
                <>
                  {/* ★ 2026-09-21 — 제목(«시계 · 근무»)·화살표 줄을 없앴다. 접힌 상태는 요약 한 줄(누르면 펼침),
                      펼친 상태는 카드 + 아래 [간단히 보기]. Irene: "화살표 말고 다른 방법으로 열리게" */}
                  {statusOpen ? (
                    <StatusSlot id="pq-sidebar-status">
                      {statusBlock}
                      <StatusCollapse type="button" data-testid="sidebar-status-collapse" onClick={toggleStatus} aria-expanded>
                        {t('sidebar.statusCollapseShort', '간단히 보기')}
                      </StatusCollapse>
                    </StatusSlot>
                  ) : (
                    <SidebarStatusSummary workspaceTz={workspaceTz} onOpen={toggleStatus} />
                  )}
                </>
              )}
              {/* N+63 — UserMenu 통합: avatar+이름 1줄 + 클릭 popover (Language + 프로필 + 로그아웃).
                  옛 3블록 (LanguageSelector + UserInfo + LogoutButton) 합쳐 공간 절약 (모바일 호소 fix). */}
              <UserMenuWrap ref={userMenuRef}>
                {userMenuOpen && (
                  <UserMenuPopover role="menu">
                    <UserMenuMeta>
                      <UserMenuMetaName>{userDisplayName}</UserMenuMetaName>
                      <UserMenuMetaRole>{getRoleLabel(user)}</UserMenuMetaRole>
                    </UserMenuMeta>
                    <UserMenuDivider />
                    <AccountSwitcher onClose={() => setUserMenuOpen(false)} />{/* 한 기기 여러 계정 — 아래 구분선 포함(docs/MULTI_ACCOUNT_DESIGN.md) */}
                    <UserMenuLangRow>
                      <LanguageSelector variant="sidebar" />
                    </UserMenuLangRow>
                    <UserMenuDivider />
                    <UserMenuItemLink to="/profile" onClick={() => setUserMenuOpen(false)} role="menuitem">
                      {t('user.profile')}
                    </UserMenuItemLink>
                    {isDesktopApp() && <UserMenuItemLink to="/business/settings/notifications#settings-phone-app" onClick={() => setUserMenuOpen(false)} role="menuitem" data-testid="user-menu-phone-app">{t('user.getPhoneApp')}</UserMenuItemLink>}{/* 데스크탑 앱 안 — 폰 앱 QR 칸으로(2026-12-15 docs/APP_INSTALL_NUDGE_DESIGN.md §B) */}
                    {!isNativeApp() && !isDesktopApp() && <UserMenuItemBtn type="button" role="menuitem" data-testid="user-menu-download" onClick={() => { setUserMenuOpen(false); window.open(i18n.language?.startsWith('en') ? '/en/app' : '/app', '_blank', 'noopener'); }}>{t('user.downloadApp')}</UserMenuItemBtn>}{/* 앱 다운로드 — /app 은 랜딩 껍데기라 새 탭. 앱 안에선 쓸모없어 숨김 */}
                    <UserMenuItemBtn type="button" $danger data-testid="user-menu-logout" onClick={() => { setUserMenuOpen(false); logout(); }} role="menuitem">
                      {t('user.logout')}
                    </UserMenuItemBtn>
                  </UserMenuPopover>
                )}
                <UserMenuButton
                  type="button"
                  data-testid="user-menu-open"
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                  aria-label={`${userDisplayName} — ${t('user.menu', { defaultValue: '계정 메뉴' }) as string}`}
                  onClick={() => setUserMenuOpen(v => !v)}
                >
                  <UserAvatar>{userAvatarContent}</UserAvatar>
                  <UserMenuName>{userDisplayName}</UserMenuName>
                  {/* 위로 **메뉴가 뜬다** — 제자리에서 펼치는 «시계·근무» 의 ∨ 와 같은 모양이면 뜻이 섞인다.
                      위아래 화살표(계정·메뉴 선택기의 관례)로 구분한다. 크기·굵기·색은 위 ∨ 와 같다. */}
                  <UserMenuChevron $open={userMenuOpen} aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="7 9 12 4 17 9"/><polyline points="7 15 12 20 17 15"/></svg>
                  </UserMenuChevron>
                </UserMenuButton>
              </UserMenuWrap>
            </>
          )}
          {isCollapsed && (
            <>
              <AttendanceWidget variant="sidebar" isCollapsed />
              <FocusWidget isCollapsed />
              <CollapsedAvatarButton
                onClick={() => navigate('/profile')}
                title={`${userDisplayName || ''} — ${t('user.profile')}`}
                aria-label={t('user.profile')}
              >
                {userAvatarContent}
              </CollapsedAvatarButton>
              <CollapsedLogoutIcon
                onClick={() => logout()}
                title={t('user.logout')}
                aria-label={t('user.logout')}
              >
                <IconLogout />
              </CollapsedLogoutIcon>
            </>
          )}
        </SidebarFooter>
      </Sidebar>

      {/* nav-registry:secondary:start */}
      {/* Secondary 2뎁스 패널 — /stats/* 또는 /business/settings·/settings·/profile 경로에서만 */}
      {currentSecondary === 'reports' && (
        <SecondaryPanel $sidebarW={sidebarW} $collapsed={secondaryCollapsed} $tabMode={tabMode} aria-label={t('nav.sectionReports', '통계·분석')}>
          <PanelHeader>
            {!secondaryCollapsed && <PanelTitle>{t('nav.sectionReports', '통계·분석')}</PanelTitle>}
            <SecondaryCloseButton
              type="button"
              onClick={toggleSecondary}
              aria-label={secondaryCollapsed ? t('nav.expandSecondary', '메뉴 펼치기') : t('nav.collapseSecondary', '메뉴 접기')}
              title={secondaryCollapsed ? t('nav.expandSecondary', '메뉴 펼치기') : t('nav.collapseSecondary', '메뉴 접기')}
            >
              {secondaryCollapsed ? <IconChevronRight /> : <IconChevronLeft />}
            </SecondaryCloseButton>
          </PanelHeader>
          <SecondaryBody>
            {show('/stats/overview') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed} to="/stats/overview" $active={isActive('/stats/overview')}>
                <IconStatsOverview /> {t('nav.statsOverview', '개요')}
              </SecondaryNavItem>
            )}
            {show('/stats/tasks') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed} to="/stats/tasks" $active={isActive('/stats/tasks')}>
                <IconStatsTime /> {t('nav.statsTaskTime', '업무·시간')}
              </SecondaryNavItem>
            )}
            {show('/stats/weekly') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed} to="/stats/weekly" $active={isActive('/stats/weekly')}>
                <IconStatsTime /> {t('nav.statsWeekly', { defaultValue: '주간 추세' }) as string}
              </SecondaryNavItem>
            )}
            {show('/stats/profit') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed} to="/stats/profit" $active={isActive('/stats/profit')}>
                <IconStatsProfit /> {t('nav.statsProfit', '프로젝트 수익성')}
              </SecondaryNavItem>
            )}
            {show('/stats/team') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed} to="/stats/team" $active={isActive('/stats/team')}>
                <IconStatsTeam /> {t('nav.statsTeam', '팀 생산성')}
              </SecondaryNavItem>
            )}
            {show('/stats/attendance') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed} to="/stats/attendance" data-testid="nav-stats-attendance" $active={isActive('/stats/attendance')}>
                <IconAttendance /> {t('nav.statsAttendance', '근태·휴가')}
              </SecondaryNavItem>
            )}
            {show('/stats/finance') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed} to="/stats/finance" $active={isActive('/stats/finance')}>
                <IconStatsFinance /> {t('nav.statsFinance', '비용·재무')}
              </SecondaryNavItem>
            )}
            {show('/stats/entry') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed} to="/stats/entry" $active={isActive('/stats/entry')}>
                <IconStatsTeam /> {t('nav.statsEntry', '고객 유입')}
              </SecondaryNavItem>
            )}
            {show('/stats/reports') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed} to="/stats/reports" $active={isActive('/stats/reports')}>
                <IconStatsReports /> {t('nav.statsReports', '보고서')}
              </SecondaryNavItem>
            )}
          </SecondaryBody>
        </SecondaryPanel>
      )}

      {currentSecondary === 'settings' && (
        <SecondaryPanel $sidebarW={sidebarW} $collapsed={secondaryCollapsed} $tabMode={tabMode} aria-label={t('nav.settings')}>
          <PanelHeader>
            {!secondaryCollapsed && <PanelTitle>{t('nav.settings')}</PanelTitle>}
            <SecondaryCloseButton
              type="button"
              onClick={toggleSecondary}
              aria-label={secondaryCollapsed ? t('nav.expandSecondary', '메뉴 펼치기') : t('nav.collapseSecondary', '메뉴 접기')}
              title={secondaryCollapsed ? t('nav.expandSecondary', '메뉴 펼치기') : t('nav.collapseSecondary', '메뉴 접기')}
            >
              {secondaryCollapsed ? <IconChevronRight /> : <IconChevronLeft />}
            </SecondaryCloseButton>
          </PanelHeader>
          <SecondaryBody>
            {show('/business/settings') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed}
                to="/business/settings"
                $active={
                  // brand / legal 탭은 워크스페이스 메뉴 안 — 다 active 표시
                  location.pathname === '/business/settings'
                  || location.pathname === '/settings'
                  || location.pathname === '/business/settings/brand'
                  || location.pathname === '/business/settings/legal'
                }
              >
                <IconBuilding /> {t('nav.workspaceSettings', '워크스페이스')}
              </SecondaryNavItem>
            )}
            {show('/business/settings/plan') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed}
                to="/business/settings/plan"
                $active={location.pathname.includes('/plan')}
              >
                <IconCreditCard /> {t('nav.plan', '구독 플랜')}
              </SecondaryNavItem>
            )}
            {/* #424 — 근태 관리·활동 기록은 폰 아코디언에만 있었다(데스크탑 보조 패널에서는 owner 도 못 갔다).
                두 목록이 같은 항목을 같은 조건으로 갖는다 — owner/admin(서버 isManager·activity 와 같은 술어). */}
            {show('/business/settings/attendance') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed}
                to="/business/settings/attendance"
                $active={location.pathname.includes('/business/settings/attendance')}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>
                {t('nav.attendanceAdmin', '근태 관리')}
              </SecondaryNavItem>
            )}
            {/* 급여 설정 — 폰 아코디언과 같은 항목·같은 조건(대표만) */}
            {show('/business/settings/payroll') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed}
                to="/business/settings/payroll"
                $active={location.pathname.includes('/business/settings/payroll')}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/></svg>
                {t('nav.payrollSettings', '급여 설정')}
              </SecondaryNavItem>
            )}
            {show('/business/settings/activity') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed}
                to="/business/settings/activity"
                $active={location.pathname.includes('/business/settings/activity')}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v18h18"/><polyline points="7 14 11 10 15 13 21 7"/></svg>
                {t('nav.activityLog', { defaultValue: '활동 기록' })}
              </SecondaryNavItem>
            )}
            {show('/business/settings/signatures') && (<SecondaryNavItem $collapsed={secondaryCollapsed} to="/business/settings/signatures"
              $active={location.pathname.includes('/business/settings/signatures')}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></svg>{t('nav.signatureManage', { defaultValue: '서명 관리' })}</SecondaryNavItem>)}
            {show('/business/settings/work-env') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed}
                to="/business/settings/work-env"
                $active={location.pathname.includes('/work-env') || location.pathname.includes('/language') || location.pathname.includes('/timezone') || location.pathname.includes('/work-flow')}
              >
                <IconSliders /> {t('nav.workEnv', '업무 환경')}
              </SecondaryNavItem>
            )}

            {/* 권한 — 투명성 원칙상 member 도 조회 가능. 편집은 owner 만 (탭 내부에서 disabled 처리) */}
            {show('/business/settings/public-page') && (<SecondaryNavItem $collapsed={secondaryCollapsed} to="/business/settings/public-page"
              $active={location.pathname.includes('/business/settings/public-page')}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>{t('nav.publicPage', { defaultValue: '공개 페이지' })}</SecondaryNavItem>)}
            {show('/business/settings/permissions') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed}
                to="/business/settings/permissions"
                $active={location.pathname.includes('/permissions')}
              >
                <IconShield /> {t('nav.permissions', '권한')}
              </SecondaryNavItem>
            )}
            {show('/business/settings/billing') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed}
                to="/business/settings/billing"
                $active={location.pathname.includes('/billing')}
              >
                <IconReceipt /> {t('nav.billing', '청구')}
              </SecondaryNavItem>
            )}

            {/* 〈구성원〉 */}
            {!secondaryCollapsed && hasBiz('owner', 'member') && (
              <SecondaryGroupLabel>{t('nav.subMembers', '구성원')}</SecondaryGroupLabel>
            )}
            {show('/business/org') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed}
                to="/business/org"
                $active={isActive('/business/org')}
              >
                <IconMembers /> {t('nav.org', '조직')}
              </SecondaryNavItem>
            )}
            {show('/business/members') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed}
                to="/business/members"
                $active={isActive('/business/members')}
              >
                <IconMembers /> {t('nav.members')}
              </SecondaryNavItem>
            )}
            {show('/business/settings/cue') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed}
                to="/business/settings/cue"
                $active={location.pathname.includes('/cue')}
              >
                <IconInsights /> {t('nav.cue', 'Cue')}
              </SecondaryNavItem>
            )}

            {/* 〈연동〉 */}
            {!secondaryCollapsed && hasBiz('owner', 'member') && (
              <SecondaryGroupLabel>{t('nav.subIntegration', '연동')}</SecondaryGroupLabel>
            )}
            {show('/business/settings/mail-accounts') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed}
                to="/business/settings/mail-accounts"
                $active={location.pathname.includes('/mail-accounts') && !accountScope}
              >
                <IconInbox /> {t('nav.companyMail', '회사 메일함')}
              </SecondaryNavItem>
            )}
            {show('/business/settings/email') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed}
                to="/business/settings/email"
                $active={location.pathname.includes('/email')}
              >
                <IconMail /> {t('nav.email', '자동 발송 메일')}
              </SecondaryNavItem>
            )}
            {show('/business/settings/storage') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed}
                to="/business/settings/storage"
                $active={location.pathname.includes('/storage')}
              >
                <IconFile /> {t('nav.storage', '파일·외부 연동')}
              </SecondaryNavItem>
            )}

            {show('/business/settings/data-export') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed}
                to="/business/settings/data-export"
                $active={location.pathname.includes('/data-export')}
              >
                <IconDownload /> {t('nav.wsBackup', '워크스페이스 백업')}
              </SecondaryNavItem>
            )}
          </SecondaryBody>
        </SecondaryPanel>
      )}

      {/* 내 계정 — 개인 2뎁스 SecondaryPanel */}
      {currentSecondary === 'account' && (
        <SecondaryPanel $sidebarW={sidebarW} $collapsed={secondaryCollapsed} $tabMode={tabMode} aria-label={t('nav.myAccount', '내 계정')}>
          <PanelHeader>
            {!secondaryCollapsed && <PanelTitle>{t('nav.myAccount', '내 계정')}</PanelTitle>}
            <SecondaryCloseButton
              type="button"
              onClick={toggleSecondary}
              aria-label={secondaryCollapsed ? t('nav.expandSecondary', '메뉴 펼치기') : t('nav.collapseSecondary', '메뉴 접기')}
              title={secondaryCollapsed ? t('nav.expandSecondary', '메뉴 펼치기') : t('nav.collapseSecondary', '메뉴 접기')}
            >
              {secondaryCollapsed ? <IconChevronRight /> : <IconChevronLeft />}
            </SecondaryCloseButton>
          </PanelHeader>
          <SecondaryBody>
            {show('/profile') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed} to="/profile" $active={location.pathname === '/profile'}>
                <IconUsers /> {t('user.profile')}
              </SecondaryNavItem>
            )}
            {show('/me/cards') && <SecondaryNavItem $collapsed={secondaryCollapsed} to="/me/cards" $active={location.pathname.startsWith('/me/cards')}><IconIdCard /> {t('nav.myCards', '내 명함')}</SecondaryNavItem>}
            {/* 개인 외부 연동 — 내 Google Drive/Calendar (워크스페이스 파일·외부연동과 별개) */}
            {show('/profile/integrations') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed} to="/profile/integrations" $active={location.pathname.startsWith('/profile/integrations')}>
                <IconPlug /> {t('nav.myIntegrations', '내 외부 연동')}
              </SecondaryNavItem>
            )}
            {show('/business/settings/mail-accounts?scope=personal') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed}
                to="/business/settings/mail-accounts?scope=personal"
                $active={location.pathname.includes('/mail-accounts') && accountScope}
              >
                <IconMail /> {t('nav.myMailAccounts', '내 메일 계정')}
              </SecondaryNavItem>
            )}
            {/* N+32 — 내 업무 환경 (타임존 + 업무 흐름). ProfilePage 와 분리. */}
            {show('/me/work-settings') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed} to="/me/work-settings" $active={isActive('/me/work-settings')}>
                <IconSliders /> {t('nav.myWorkEnv', '내 업무 환경')}
              </SecondaryNavItem>
            )}
            {show('/business/settings/notifications') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed}
                to="/business/settings/notifications"
                $active={location.pathname.includes('/notifications')}
              >
                <IconBell /> {t('nav.myNotifications', '내 알림')}
              </SecondaryNavItem>
            )}
            {show('/business/settings/data-export?scope=personal') && (
              <SecondaryNavItem $collapsed={secondaryCollapsed}
                to="/business/settings/data-export?scope=personal"
                $active={location.pathname.includes('/data-export') && accountScope}
              >
                <IconDownload /> {t('nav.myData', '내 데이터')}
              </SecondaryNavItem>
            )}
          </SecondaryBody>
        </SecondaryPanel>
      )}

      {/* nav-registry:secondary:end */}
      <MainContent $marginLeft={mainMarginLeft} $tabMode={tabMode}>
        <TopNoticeStack>
        <WorkspaceBillingBanner />
        {/* 운영 공지 — 본문 **위**(2026-10-22). 여태 화면 맨 아래 줄이라 닫기(×)가 우하단 도크 버튼 밑에 깔렸다
            (Irene: "공지배너가 사용자가 직접 닫을 수 있는 기능을 넣어두고는 우측 하단 채팅아이콘으로 가려버리는데").
            ChromeOverlays·App.tsx 에서는 뺐다 — 두 곳에 두면 두 번 뜬다. */}
        <AnnouncementBanner /><AttendancePromptHost /><ArrivalCheckNotice><WidgetGuideCard /></ArrivalCheckNotice><WorkHoursNudgeHost /><FeatureTourReporter /><UsageReporter />
        {/* N+72-6 — 알림 안내 모든 페이지 mount (옛: TodoPage 만). granted-off 자동 silent re-subscribe + iOS 비-PWA 안내 */}
        {/* ★ 안내 배너는 콘텐츠 흐름 안에 둔다 — 화면에 떠 있으면 목록의 마지막 항목을 덮는다
            (2026-08-25: "말풍선 옆이 하얗게 가려진다" 의 정체가 하단 플로팅 설치 배너였다).
            그리고 알림 안내와 설치 안내가 **동시에** 뜨면 모바일 상단을 250px 잡아먹는다 —
            둘 다 "앱처럼 쓰기" 라는 같은 이야기라 한 번에 하나만 노출한다. */}
        {!isNativeApp() && user && (
          <PushPromptWrap>
            <PushPromptBanner />
            <InstallPromptBanner />
          </PushPromptWrap>
        )}
        </TopNoticeStack>
        {/* ⑥ 멀티탭 tabMode — children = TabPanes(각자 PaneScroll 소유). PageScroll 로 감싸면 이중 스크롤 +
            탭 간 스크롤 오염(Fable §D). 그래서 tabMode 는 직결. 단일탭(shell)은 기존 PageScroll 유지. */}
        {menuHidden && <MenuHiddenPage />}
        {tabMode ? (
          // 탭 본문은 keep-alive — 숨긴 메뉴 탭이 활성이어도 다른 탭을 언마운트하지 않게 감추기만 한다
          <TabPanesGate $hidden={menuHidden}>{children}</TabPanesGate>
        ) : menuHidden ? null : (
          <PageScroll ref={pageScrollRef} data-pq-content="1" /* 검사(버튼 순찰)가 «화면 본문» 을 머리줄·탭바와 가르는 손잡이 */>
            {/* 페이지 청크 로딩은 **본문 안에서만** 일어난다.
                여태 Suspense 가 라우트 전체를 감싸고 있어서, 페이지가 로드되는 동안 사이드바·헤더까지
                통째로 사라지고 하얀 화면에 스피너만 남았다 (Irene: "느리더라도 고정 레이아웃은 그대로
                보여야 답답함이 덜하다"). 여기 경계를 두면 껍데기는 그대로 있고 본문만 스켈레톤이 된다. */}
            <MobileContentPadding>
              <Suspense fallback={<ContentSkeleton />}>{children}</Suspense>
            </MobileContentPadding>
          </PageScroll>
        )}
      </MainContent>
      {user?.business_id && (
        <GlobalSearchModal
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          businessId={Number(user.business_id)}
          scope={adminScope ? 'admin' : 'workspace'}
        />
      )}
    </LayoutContainer>
  );
};

export default MainLayout;

// #208 — 근무 상태 한 덩어리 (근태 + 업무 흐름)
// 폰에서 시계·근태가 메뉴 스크롤 끝에 붙을 때의 자리.
//   좌우 패딩은 SidebarFooter 와 같은 16px — 그래야 위 메뉴 항목들과 글자 시작선이 맞는다.
const MobileStatusSlot = styled.div`
  padding: 8px 16px 4px;
  margin-top: 8px;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
`;

const WorkBlock = styled.div`
  /* ★ 박스를 쓰지 않는다 (2026-08-25 Irene). 카드 배경·테두리·라운드는 그 자체로 세로 공간을
     먹고, 위 SidebarClock 도 같은 폭에 선으로만 구분돼 있어 상자 하나만 튀어 보였다.
     메뉴가 주인공인 영역이므로 구분선 하나로 끝낸다 — 데스크탑·모바일 모두에서 메뉴가 밀렸다.
     margin 좌우 -16px 은 사이드바 가로 패딩 상쇄 → 구분선이 패널 폭 전체를 지난다. */
  &:empty { display: none; }
  margin: 0 -16px 8px;
  padding: 6px 16px 8px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  /* 세로가 짧은 화면(노트북 720p 등)에서는 더 줄인다 — 근태·설정 메뉴가 fold 밖으로 밀렸던 실측. */
  @media (max-height: 820px) {
    margin-bottom: 6px; padding: 4px 16px 6px;
    font-size: 0.6875rem;
  }
`;

// 0-E — 숨긴 메뉴 탭이 활성일 때 본문만 감춘다(contents = 레이아웃에 상자를 더하지 않는다)
const TabPanesGate = styled.div<{ $hidden: boolean }>`
  display: ${(p) => (p.$hidden ? 'none' : 'contents')};
`;
