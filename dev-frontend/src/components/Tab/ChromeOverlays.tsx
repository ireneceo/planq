// components/Tab/ChromeOverlays.tsx — ⑥ 트리 스왑 모드 전역 오버레이 (router-less zone)
//
// shell(App.tsx)이 렌더하던 오버레이를 tree-swap TabAppShell 에서도 렌더(기능 패리티). 전부 RR 탈피됨.
// TabMirror 제외(트리 스왑은 미러 아님). 조건부/idle mount 라 fallback={null} 안전.
// ★ WorkspaceSyncGuard 는 여기·ShellApp 어느 쪽에도 두지 않는다 — App 루트(ModeGate 옆)에 한 번. 두 벌이면 한쪽이 빠진다.
import { Suspense } from 'react';
import NativeBridge from '../NativeBridge';
import DesktopBridge from '../DesktopBridge';
import { isNativeApp } from '../../services/native';
import { lazyRetry } from '../../utils/lazyWithRetry';

const CueHelpDrawer = lazyRetry(() => import('../Common/CueHelpDrawer'));
const MemoFab = lazyRetry(() => import('../QNote/MemoFab'));
const RightDock = lazyRetry(() => import('../Common/RightDock'));
const NotificationToaster = lazyRetry(() => import('../Common/NotificationToaster'));
const BatonHandoffBar = lazyRetry(() => import('../QTask/baton/BatonHandoffBar'));
// 앱 설치 권유(데스크탑 앱·폰 앱) — 옛 PwaInstallBanner 를 바꿈(2026-12-15 docs/APP_INSTALL_NUDGE_DESIGN.md)
const AppInstallNudge = lazyRetry(() => import('../Common/AppInstallNudge'));
const OpenInAppBanner = lazyRetry(() => import('../Common/OpenInAppBanner'));
const DesktopHandoffBand = lazyRetry(() => import('../Common/DesktopHandoffBand'));
const DesktopNotifyPermission = lazyRetry(() => import('../Common/DesktopNotifyPermission'));
const DesktopUpdateBand = lazyRetry(() => import('../Common/DesktopUpdateBand'));
const BuildVersionGuard = lazyRetry(() => import('../Common/BuildVersionGuard'));
const LimitReachedDialog = lazyRetry(() => import('../Common/LimitReachedDialog'));
const TermsReacceptModal = lazyRetry(() => import('../Common/TermsReacceptModal'));
const ImpersonateBanner = lazyRetry(() => import('../Common/ImpersonateBanner'));
// #258 — 팝아웃/PiP 요청 수신자. 트리 스왑이 데스크탑 기본 경로라 여기 없으면 실사용자에게 수신자가 0 이다.
//   router-less zone 이므로 useNavigate 대신 tabStore 를 쓰는 chrome 변종을 마운트한다.
const PopoutBridgeChrome = lazyRetry(() => import('../Common/PopoutBridge').then((m) => ({ default: m.PopoutBridgeChrome })));

export default function ChromeOverlays() {
  return (
    <Suspense fallback={null}>
      <CueHelpDrawer />
      <MemoFab />
      <RightDock />
      {/* App.tsx 와 같은 계약 — 네이티브(예: iPad 가로, ≥1025px 라 탭 모드)에서는 OS 알림이 담당 */}
      {!isNativeApp() && <NotificationToaster />}
      <BatonHandoffBar />
      <NativeBridge />
      <DesktopBridge />
      {/* 데스크탑 앱은 이미 설치된 앱이다 — PWA 설치 안내를 띄우지 않는다 */}
      {/* 데스크탑 앱 안에서도 뜬다 — 그곳에선 폰 앱 카드(QR) */}
      {!isNativeApp() && <AppInstallNudge />}
      {!isNativeApp() && <OpenInAppBanner />}
      {/* 브라우저 앱 화면 링크 → 데스크탑 앱(띠) · 데스크탑 앱 안 «다른 계정 링크» 안내 */}
      {!isNativeApp() && <DesktopHandoffBand />}
        {/* 데스크탑 앱 OS 알림 허락 — 첫 로그인 스스로 묻기 · 꺼짐 띠(안에서 데스크탑 메인 창만 가른다) */}
        <DesktopNotifyPermission />
        {/* 데스크탑 앱 «새 버전» — 받아 두고도 종료를 안 해 옛 버전으로 남던 것 */}
        <DesktopUpdateBand />
      <PopoutBridgeChrome />
      <BuildVersionGuard />
      <LimitReachedDialog />
      <TermsReacceptModal />
      <ImpersonateBanner />
    </Suspense>
  );
}
