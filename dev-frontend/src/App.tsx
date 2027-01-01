import { Suspense, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { PwaInstallProvider } from './contexts/PwaInstallContext';
import { lazyRetry } from './utils/lazyWithRetry';
// 첫 paint 에 반드시 필요한 eager — Auth/PWA context, Layout, ErrorBoundary, ProtectedRoute, prefetch
import ProtectedRoute from './components/ProtectedRoute';
import ErrorBoundary from './components/Common/ErrorBoundary';
import { isPopoutWindow, isAppSurface } from './utils/popout';
import { isPublicSurfacePath, isPublicViewPath } from './utils/publicSurface';
import PublicScrollManager from './components/Landing/PublicScrollManager';
import PathLanguage from './components/Landing/PathLanguage';
import { useAppI18nReady } from './hooks/useAppI18nReady';
import { isNonAppPath } from './utils/nonAppPath';
import TabMirror from './components/Tab/TabMirror';
import TabAppShell from './components/Tab/TabAppShell';
import { isTabsSpike } from './utils/tabsBeta';
import { tabStore, setTabScopeBusiness } from './stores/tabStore';
import { isNativeApp, isDesktopApp } from './services/native';
import { takeDeepLinkTarget } from './services/nativePush';
import NativeBridge from './components/NativeBridge';
import DesktopBridge from './components/DesktopBridge';
import { splitWorkspaceParam, foreignWorkspaceOf, stripWorkspaceParamFromLocation, enterWorkspaceLink } from './utils/workspaceLink';
import PairCodePrompt from './components/Auth/PairCodePrompt';
import { installRoutePrefetch } from './lib/routePrefetch';
import MainLayout from './components/Layout/MainLayout';
import { APP_REDIRECTS } from './routes/appRedirects';
import { STAFF_ROLES } from './routes/clientAccess';

// 사이클 N+17 — 조건부 표시 / idle 시점 mount 컴포넌트는 모두 lazy.
// 첫 paint 에 안 보이는 (조건 X) 또는 비활성 (toast/alert/PWA banner) 컴포넌트가 main bundle 부담.
// lazy 화 → entry preload ↓ 첫 로드 시간 ↓. Suspense fallback={null} 로 invisible 동안 무영향.
const NotificationToaster = lazyRetry(() => import('./components/Common/NotificationToaster'));
const BatonHandoffBar = lazyRetry(() => import('./components/QTask/baton/BatonHandoffBar'));
const OtherAccountBand = lazyRetry(() => import('./components/Common/OtherAccountBand'));
const DesktopHandoffBand = lazyRetry(() => import('./components/Common/DesktopHandoffBand'));
const DesktopNotifyPermission = lazyRetry(() => import('./components/Common/DesktopNotifyPermission'));
const DesktopUpdateBand = lazyRetry(() => import('./components/Common/DesktopUpdateBand'));
const BuildVersionGuard = lazyRetry(() => import('./components/Common/BuildVersionGuard'));
// 다른 창·기기의 워크스페이스 전환을 이 창에 반영 (docs/WORKSPACE_SCOPE_DESIGN.md C4)
const WorkspaceSyncGuard = lazyRetry(() => import('./components/Common/WorkspaceSyncGuard'));
// 브라우저 탭 고정(다른 워크스페이스 링크 — 이 탭만) 안내 한 줄 · utils/popout getPinKind 'tab'
const PinnedTabBand = lazyRetry(() => import('./components/Common/PinnedTabBand'));
const StepUpDialog = lazyRetry(() => import('./components/Common/StepUpDialog'));
const AccountSyncGuard = lazyRetry(() => import('./components/Common/AccountSyncGuard'));
const SignupSourceReporter = lazyRetry(() => import('./components/Common/SignupSourceReporter'));
const MarketingTags = lazyRetry(() => import('./components/Landing/MarketingTags'));
const LeaveDecisionGuard = lazyRetry(() => import('./components/Common/LeaveDecisionGuard'));
const PersonCardHost = lazyRetry(() => import('./components/Common/PersonName').then((m) => ({ default: m.PersonCardHost })));
const RecordingLeaveGuard = lazyRetry(() => import('./components/Common/RecordingLeaveGuard'));
const KeyboardDismissButton = lazyRetry(() => import('./components/Common/KeyboardDismissButton'));
const DownloadTray = lazyRetry(() => import('./components/Common/DownloadTray'));
const AppContextMenu = lazyRetry(() => import('./components/Common/AppContextMenu'));
const PopoutBridge = lazyRetry(() => import('./components/Common/PopoutBridge'));
const LimitReachedDialog = lazyRetry(() => import('./components/Common/LimitReachedDialog'));
const TermsReacceptModal = lazyRetry(() => import('./components/Common/TermsReacceptModal'));
const ImpersonateBanner = lazyRetry(() => import('./components/Common/ImpersonateBanner'));
const CueHelpDrawer = lazyRetry(() => import('./components/Common/CueHelpDrawer'));
const MemoFab = lazyRetry(() => import('./components/QNote/MemoFab'));
const RightDock = lazyRetry(() => import('./components/Common/RightDock'));

// Eager — 자주 진입하거나 첫 화면 (Login). 분리해도 의미 작음
import LoginPage from './pages/Login/LoginPage';
import I18nReady from './components/Common/I18nReady';
import ModuleGate from './components/Common/ModuleGate';
// 공유 미리보기 앱 안 창 — lazy 로 두면 첫 카드 누름(이벤트)이 청크가 오기 전에 사라진다. 작아서 바로 싣는다.
import SharePreviewSheet from './components/Common/SharePreviewSheet';
import { needsWelcome } from './utils/welcomeGate';
import { needsSetup, SETUP_PATH } from './utils/setupGate';
import { needsFirst, needsPick, FIRST_PATH, PICK_PATH } from './utils/firstGate';
import LeaveGate from './components/Tab/LeaveGate';

// Route-based code splitting — 페이지별 별도 chunk 로 첫 로드 번들 축소.
// 이전: 모든 페이지 eager import → main bundle 2.75MB. 새로고침 시 모두 파싱·실행.
// 변경: 페이지 진입 시점에 해당 chunk 만 로드. 첫 로드 ~800KB, 후속 진입 ~30KB 페이지별.
const RegisterPage = lazyRetry(() => import('./pages/Register/RegisterPage'));
const ForgotPasswordPage = lazyRetry(() => import('./pages/Login/ForgotPasswordPage'));
const ResetPasswordPage = lazyRetry(() => import('./pages/Login/ResetPasswordPage'));
const SecurityLinkPage = lazyRetry(() => import('./pages/Login/SecurityLinkPage'));
const VerifyEmailPage = lazyRetry(() => import('./pages/Login/VerifyEmailPage'));
const OAuthCallbackPage = lazyRetry(() => import('./pages/Login/OAuthCallbackPage'));
const NativeReturnPage = lazyRetry(() => import('./pages/Login/NativeReturnPage'));
// 상황판 «시험 계정으로 열기» 착지 — 개발 호스트에서만 동작(그 밖은 / 로). 서버 라우트도 운영엔 없다.
const DevLoginPage = lazyRetry(() => import('./pages/Login/DevLoginPage'));
const DownloadAppPage = lazyRetry(() => import('./pages/DownloadApp/DownloadAppPage'));
const OauthConnectConfirmPage = lazyRetry(() => import('./pages/Login/OauthConnectConfirmPage'));
const OauthNewAccountPage = lazyRetry(() => import('./pages/Login/OauthNewAccountPage'));
const QNotePage = lazyRetry(() => import('./pages/QNote/QNotePage'));
// 사이클 N+17 hotfix — 메모 분리 창 전용 minimal page (MainLayout 우회)
const MemoStandalonePage = lazyRetry(() => import('./pages/QNote/MemoStandalonePage'));
const NoteCaptureStandalonePage = lazyRetry(() => import('./pages/QNote/NoteCaptureStandalonePage'));
const NoteWindowPage = lazyRetry(() => import('./pages/QNote/NoteWindowPage'));
const HelpStandalonePage = lazyRetry(() => import('./pages/Help/HelpStandalonePage'));
// 위키를 감쌀 랜딩 GNB/푸터 (WikiShell). 라우트가 Suspense 안이라 lazy 안전.
const LandingLayout = lazyRetry(() => import('./components/Landing/LandingLayout'));
const NativeWikiBar = lazyRetry(() => import('./components/Layout/NativeWikiBar'));
const WikiPage = lazyRetry(() => import('./pages/Wiki/WikiPage'));
const WikiArticlePage = lazyRetry(() => import('./pages/Wiki/WikiArticlePage'));
const ProfilePage = lazyRetry(() => import('./pages/Profile/ProfilePage'));
const ProfileSecurityPage = lazyRetry(() => import('./pages/Profile/ProfileSecurityPage'));
const ProfileIntegrationsPage = lazyRetry(() => import('./pages/Profile/ProfileIntegrationsPage'));
const MyWorkSettingsPage = lazyRetry(() => import('./pages/Profile/MyWorkSettingsPage'));
const WorkspaceSettingsPage = lazyRetry(() => import('./pages/Settings/WorkspaceSettingsPage'));
const QTalkPage = lazyRetry(() => import('./pages/QTalk/QTalkPage'));
const QTalkStandalonePage = lazyRetry(() => import('./pages/QTalk/QTalkStandalonePage'));
const QTaskStandalonePage = lazyRetry(() => import('./pages/QTask/QTaskStandalonePage'));
const MailStandalonePage = lazyRetry(() => import('./pages/QMail/MailStandalonePage'));
const DocStandalonePage = lazyRetry(() => import('./pages/QDocs/DocStandalonePage'));
const PersonalVaultPage = lazyRetry(() => import('./pages/PersonalVault/PersonalVaultPage'));
const MyFeedbackPage = lazyRetry(() => import('./pages/MyFeedback/MyFeedbackPage'));
const QTaskPage = lazyRetry(() => import('./pages/QTask/QTaskPage'));
const QProjectPage = lazyRetry(() => import('./pages/QProject/QProjectPage'));
const QProjectDetailPage = lazyRetry(() => import('./pages/QProject/QProjectDetailPage'));
const OrgPage = lazyRetry(() => import('./pages/Settings/OrgPage'));
const LegacyClientsRedirect = lazyRetry(() => import('./components/Clients/LegacyClientsRedirect'));
const InvitePage = lazyRetry(() => import('./pages/Invite/InvitePage'));
const WelcomePage = lazyRetry(() => import('./pages/Welcome/WelcomePage'));
const SetupDraftPage = lazyRetry(() => import('./pages/Welcome/SetupDraftPage'));
const FirstMenusPage = lazyRetry(() => import('./pages/Welcome/FirstMenusPage'));
const FirstRequestPage = lazyRetry(() => import('./pages/Welcome/FirstRequestPage'));
const ReferralLanding = lazyRetry(() => import('./pages/Referral/ReferralLanding'));
const AgentConsentPage = lazyRetry(() => import('./pages/Connect/AgentConsentPage'));
const QCalendarPage = lazyRetry(() => import('./pages/QCalendar/QCalendarPage'));
const QDocsPage = lazyRetry(() => import('./pages/QDocs/QDocsPage'));
const BriefViewerPage = lazyRetry(() => import('./pages/QDocs/BriefViewerPage'));
const ReceivedSignaturesPage = lazyRetry(() => import('./pages/Signatures/ReceivedSignaturesPage'));
const AccessRequestsPage = lazyRetry(() => import('./pages/AccessRequests/AccessRequestsPage'));
const PublicDocPage = lazyRetry(() => import('./pages/QDocs/PublicDocPage'));
const PublicPostPage = lazyRetry(() => import('./pages/QDocs/PublicPostPage'));
const PublicTaskPage = lazyRetry(() => import('./pages/Public/PublicTaskPage'));
// #259 무로그인 게스트 링크 — 고객이 카톡·메일로 받은 링크로 들어오는 자리.
const GuestConversationPage = lazyRetry(() => import('./pages/Guest/GuestConversationPage'));
const PublicFilePage = lazyRetry(() => import('./pages/Public/PublicFilePage'));
const PublicFolderPage = lazyRetry(() => import('./pages/Public/PublicFolderPage'));   // 폴더 공유 링크(#469)
const PublicKbDocumentPage = lazyRetry(() => import('./pages/Public/PublicKbDocumentPage'));
const PublicKbBundlePage = lazyRetry(() => import('./pages/Public/PublicKbBundlePage'));
const PublicCalendarEventPage = lazyRetry(() => import('./pages/Public/PublicCalendarEventPage'));
const NoticeStopPage = lazyRetry(() => import('./pages/Public/NoticeStopPage'));   // 안내 메일 더 받지 않기 (무로그인)
const PublicSurveyPage = lazyRetry(() => import('./pages/Public/PublicSurveyPage'));   // #460 설문 응답 (무로그인)
const PublicCardPage = lazyRetry(() => import('./pages/Public/PublicCardPage'));
// 공개 회사 페이지 /w/:slug · 회사 찾기 /directory (2026-11-20 · docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md P3)
const PublicWorkspacePage = lazyRetry(() => import('./pages/Public/PublicWorkspacePage'));
const LandingDirectory = lazyRetry(() => import('./pages/Landing/DirectoryPage'));
const AdminPublicPagesPage = lazyRetry(() => import('./pages/Admin/AdminPublicPagesPage'));   // 내 명함 공개 페이지 (무로그인, 2026-10-17)
const MyCardsPage = lazyRetry(() => import('./pages/MyCards/MyCardsPage'));   // 내 명함·받은 명함 (2026-10-17)
const PublicSignPage = lazyRetry(() => import('./pages/QDocs/PublicSignPage'));
const PublicInvoicePage = lazyRetry(() => import('./pages/QBill/PublicInvoicePage'));
const PublicQNoteSessionPage = lazyRetry(() => import('./pages/QNote/PublicQNoteSessionPage'));
const PublicReportPage = lazyRetry(() => import('./pages/Public/PublicReportPage'));
const QFilePage = lazyRetry(() => import('./pages/QFile/QFilePage'));
const AdminDashboardPage = lazyRetry(() => import('./pages/Admin/AdminDashboardPage'));
const AdminBusinessesPage = lazyRetry(() => import('./pages/Admin/AdminBusinessesPage'));
const AdminFeedbackPage = lazyRetry(() => import('./pages/Admin/AdminFeedbackPage'));
const DevStatusPage = lazyRetry(() => import('./pages/Admin/DevStatusPage'));
const AdminLandingVisitsPage = lazyRetry(() => import('./pages/Admin/AdminLandingVisitsPage'));
const AdminSocialPage = lazyRetry(() => import('./pages/Admin/AdminSocialPage'));
const AdminVideosPage = lazyRetry(() => import('./pages/Admin/AdminVideosPage'));
const AdminCueQuestionsPage = lazyRetry(() => import('./pages/Admin/AdminCueQuestionsPage'));
const AdminAiUsagePage = lazyRetry(() => import('./pages/Admin/AdminAiUsagePage'));
const AdminUsageStatsPage = lazyRetry(() => import('./pages/Admin/AdminUsageStatsPage'));
const AdminWikiPage = lazyRetry(() => import('./pages/Admin/AdminWikiPage'));
const AdminEmailLogsPage = lazyRetry(() => import('./pages/Admin/AdminEmailLogsPage'));
const AdminPushLogsPage = lazyRetry(() => import('./pages/Admin/AdminPushLogsPage'));
const AdminPlatformSettingsPage = lazyRetry(() => import('./pages/Admin/AdminPlatformSettingsPage'));
const AdminSubscriptionsPage = lazyRetry(() => import('./pages/Admin/AdminSubscriptionsPage'));
const AdminPaymentsPage = lazyRetry(() => import('./pages/Admin/AdminPaymentsPage'));
const AdminReferralsPage = lazyRetry(() => import('./pages/Admin/AdminReferralsPage'));
const AdminSignupSurveysPage = lazyRetry(() => import('./pages/Admin/AdminSignupSurveysPage'));
const AdminInboxPage = lazyRetry(() => import('./pages/Admin/AdminInboxPage'));
const AdminSupportPage = lazyRetry(() => import('./pages/Admin/AdminSupportPage'));
const AdminFollowupPage = lazyRetry(() => import('./pages/Admin/AdminFollowupPage'));
const AdminBillingSettingsPage = lazyRetry(() => import('./pages/Admin/AdminBillingSettingsPage'));
const AdminInquiriesPage = lazyRetry(() => import('./pages/Admin/AdminInquiriesPage'));
const AdminNotificationsPage = lazyRetry(() => import('./pages/Admin/AdminNotificationsPage'));
const AdminAuditLogsPage = lazyRetry(() => import('./pages/Admin/AdminAuditLogsPage'));
const AdminUsersPage = lazyRetry(() => import('./pages/Admin/AdminUsersPage'));
const ShareReceivePage = lazyRetry(() => import('./pages/ShareReceive/ShareReceivePage'));
const InsightsPage = lazyRetry(() => import('./pages/Insights/InsightsPage'));
const PrivacyPolicy = lazyRetry(() => import('./pages/Legal/PrivacyPolicy'));
const AccountDeletion = lazyRetry(() => import('./pages/Legal/AccountDeletion'));
const TermsOfService = lazyRetry(() => import('./pages/Legal/TermsOfService'));
// N+75-D Q mail M2 — 인박스 read-only (옛 ComingSoonPage 자리 대체)
const MailPage = lazyRetry(() => import('./pages/QMail/MailPage'));
// Q sale — 영업 뷰(같은 clients). docs/Q_SALE_DESIGN.md
const SalePage = lazyRetry(() => import('./pages/QSale/SalePage'));
const SaleDetailPage = lazyRetry(() => import('./pages/QSale/SaleDetailPage'));
// Landing — 비로그인 외부 트래픽이 보는 영역 (HomePage 는 RootRoute 에서 직접 import)
const LandingFeatures = lazyRetry(() => import('./pages/Landing/FeaturesPage'));
const LandingPricing = lazyRetry(() => import('./pages/Landing/PricingPage'));
const LandingDetails = lazyRetry(() => import('./pages/Landing/DetailsPage'));
const LandingSecurity = lazyRetry(() => import('./pages/Landing/SecurityPage'));
const LandingCompare = lazyRetry(() => import('./pages/Landing/ComparePage'));
const LandingCompareHub = lazyRetry(() => import('./pages/Landing/CompareHubPage'));
const LandingNotFound = lazyRetry(() => import('./pages/Landing/NotFoundPage'));
const LandingAdLanding = lazyRetry(() => import('./pages/Landing/AdLandingPage'));
const LandingStart = lazyRetry(() => import('./pages/Landing/StartPage'));
const LandingStartCall = lazyRetry(() => import('./pages/Landing/StartCallPage'));
const LandingBrochure = lazyRetry(() => import('./pages/Landing/BrochurePage'));
const LandingEnterprise = lazyRetry(() => import('./pages/Landing/EnterprisePage'));   // 구축형 안내 (2026-12-25)
const LandingService = lazyRetry(() => import('./pages/Landing/ServicePage'));
const LandingDiagnosis = lazyRetry(() => import('./pages/Landing/DiagnosisPage'));
const LandingWorkCheck = lazyRetry(() => import('./pages/Landing/WorkCheckLandingPage'));
const NotionImportPage = lazyRetry(() => import('./pages/Import/NotionImportPage'));
const WorkCheckPage = lazyRetry(() => import('./pages/WorkCheck/WorkCheckPage'));
const LandingAbout = lazyRetry(() => import('./pages/Landing/AboutPage'));
const LandingContact = lazyRetry(() => import('./pages/Landing/ContactPage'));
const LandingBlog = lazyRetry(() => import('./pages/Landing/BlogPage'));
const LandingBlogPost = lazyRetry(() => import('./pages/Landing/BlogPostPage'));
const RootRoute = lazyRetry(() => import('./pages/Landing/RootRoute'));
const DashboardPage = lazyRetry(() => import('./pages/Dashboard/DashboardPage'));
// P3 — 로그인 고객 홈(창구의 app 모드). 고객이 아니면 페이지가 /dashboard 로 보낸다.
const ClientHomePage = lazyRetry(() => import('./pages/ClientHome/ClientHomePage'));
const TodoPage = lazyRetry(() => import('./pages/Todo/TodoPage'));
const AttendancePage = lazyRetry(() => import('./pages/Attendance/AttendancePage'));
const PayrollPage = lazyRetry(() => import('./pages/Payroll/PayrollPage'));
const PayrollRunPage = lazyRetry(() => import('./pages/Payroll/PayrollRunPage'));
const MyPayslipsPage = lazyRetry(() => import('./pages/Payroll/MyPayslipsPage'));
const NotificationsPage = lazyRetry(() => import('./pages/Notifications/NotificationsPage'));
const WhatsNewPage = lazyRetry(() => import('./pages/WhatsNew/WhatsNewPage'));
const QBillPage = lazyRetry(() => import('./pages/QBill/QBillPage'));
const KnowledgePage = lazyRetry(() => import('./pages/Knowledge/KnowledgePage'));
// ── 이름 대응 (2026-09-01 정리) ──────────────────────────────────────────
//   제품에 **'Q record' 라는 메뉴는 없다.** 예전에 잠깐 있었고 지금은 없다.
//   · Q knowledge → **Q info** 로 이름이 바뀌었다 (kb_documents). 경로 /knowledge → /info.
//   · Q record 는 폐지되고, 그 동적 테이블은 Q docs 문서 안의 **표**(post kind='table')가 됐다.
//   서버 쪽 이름(q_records 테이블 · QRecord 모델 · /api/records)은 그대로 둔다 —
//   businesses→워크스페이스 와 같은 정책이다(스키마 rename 은 고비용, 사용자 가치 0).
//   ★ 그래서 코드에서 'record' 를 보면 그것은 **Q docs 의 표**다. Q info 가 아니다.
//     이 대응을 적어두지 않아 실제로 오독이 발생했다 (#360 분석 중).
// /records → /docs redirect. 이전 record id 직접 진입은 연결된 post 로 (RecordToDocRedirect).
const RecordToDocRedirect = lazyRetry(() => import('./pages/Records/RecordToDocRedirect'));
import './App.css';

// 페이지 chunk 로딩 중 표시 — 빠르고 가벼운 fallback (CLS 방지 위해 viewport 채움)
const PageLoadingFallback = () => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 'calc(100vh - 64px)', background: '#F8FAFC' }}>
    <div style={{ width: 32, height: 32, border: '3px solid #E2E8F0', borderTopColor: '#14B8A6', borderRadius: '50%', animation: 'planq-spin 0.8s linear infinite' }} />
    <style>{'@keyframes planq-spin { to { transform: rotate(360deg); } }'}</style>
  </div>
);

// Placeholder pages - will be replaced per phase
const PlaceholderPage = ({ title }: { title: string }) => (
  <div style={{ padding: '32px', background: '#F8FAFC', minHeight: 'calc(100vh - 64px)' }}>
    <h1 style={{ color: '#0F172A', fontSize: '1.5rem', fontWeight: 700 }}>{title}</h1>
    <p style={{ color: '#475569', marginTop: '8px' }}>Coming soon</p>
  </div>
);

// 없는 주소 — 로그인 안 한 사람·검색 로봇에게는 «없는 페이지»(noindex). 전에는 홈으로 보내 아무 주소나 홈의 사본으로 색인될 수 있었다(2026-12-31).
//   로그인한 사람과 데스크탑 앱은 종전대로 홈(앱은 거기서 앱 첫 화면으로) — 낡은 앱 링크를 눌러도 막다른 길이 아니다.
function UnknownRoute() {
  const { user, isLoading } = useAuth();
  if (isDesktopApp() || user) return <Navigate to="/" replace />;
  if (isLoading) return <PageLoadingFallback />;
  return <LandingNotFound />;
}

// 옛 /blog/:slug → /insights/:slug 파라미터 보존 리다이렉트 (SEO·외부 링크)
function BlogSlugRedirect() {
  const { slug } = useParams();
  return <Navigate to={`/insights/${slug || ''}`} replace />;
}

// 옛 /wiki/a/:slug → /guide/a/:slug (2026-09-25 「Q위키」→「도움말」 개명).
//   리다이렉트가 없으면 색인된 옛 글 32건이 **랜딩 홈**으로 떨어진다(SPA catch-all) —
//   사용자에게는 «링크가 엉뚱한 데로 간다» 로 보인다. Fable 실측으로 잡았다.
function WikiSlugRedirect() {
  const { slug } = useParams();
  return <Navigate to={`/guide/a/${slug || ''}`} replace />;
}

/**
 * NativeMarketingRedirect — 네이티브 앱(iOS/Android WebView)에서 마케팅 랜딩 라우트 봉쇄.
 *
 * Remote URL 방식이라 앱 WebView 가 planq.kr SPA 전체를 로드한다. 랜딩(/pricing·/features·홈 등)에는
 * 플랜 가격·애드온 가격·"결제 전에 확인하세요" 표면이 있어 App Store 3.1.1(외부결제 유도) 리젝 사유가 된다.
 * 앱 내부 구매 표면(utils/purchase.canPurchaseInApp)은 이미 봉쇄했으므로, 마케팅 랜딩만 남은 뒷문을 막는다.
 * 로그인 상태면 워크스페이스(/inbox), 비로그인이면 /login 으로 보낸다.
 */
function NativeMarketingRedirect() {
  const { isAuthenticated, isLoading, user, switchWorkspace } = useAuth();
  const wsRef = useRef(false);
  // 알림을 눌러 켜졌으면 확인필요를 거치지 않고 그 자리로 바로 간다(#431 — 중간 화면이 차례로 보였다).
  //   보관값은 꺼내면서 지우므로 렌더마다 부르지 않고 **인증이 확정된 첫 렌더에 한 번** 꺼낸다.
  const targetRef = useRef<string | null | undefined>(undefined);
  if (isLoading) return null;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (targetRef.current === undefined) targetRef.current = takeDeepLinkTarget();
  const target = targetRef.current;
  // 다른 워크스페이스 알림(?ws=)이면 전환하고 그 자리로 다시 연다 — 옛 워크스페이스 목록을 거치지 않는다(utils/workspaceLink)
  if (target && (wsRef.current || foreignWorkspaceOf(target, user))) {
    if (!wsRef.current) {
      wsRef.current = true;
      void enterWorkspaceLink(target, user, switchWorkspace).then((reloading) => {
        if (!reloading) { targetRef.current = splitWorkspaceParam(target).clean; wsRef.current = false; window.dispatchEvent(new CustomEvent('planq:navigate', { detail: { path: targetRef.current } })); }
      });
    }
    return <PageLoadingFallback />;
  }
  return <Navigate to={target ? splitWorkspaceParam(target).clean : '/inbox'} replace />;
}

/**
 * WikiShell — /guide 를 랜딩 GNB/푸터로 감싼다.
 *
 * 여태 /guide 는 레이아웃 없는 standalone 이라 홈·로그인·워크스페이스로 갈 방법이 없는 막다른 길이었다.
 * LandingLayout 의 GNB 가 비로그인엔 로그인/가입을, 로그인엔 "내 워크스페이스"(→/inbox)를 이미 제공한다.
 * transparentTop=false — 위키는 다크 Hero 가 없어 흰 sticky GNB 로 시작해야 한다.
 *
 * 팝아웃 창(help-popout 등에서 위키로 이동)에선 GNB 를 붙이지 않는다 — 창 자체가 소형 도구다.
 */
function WikiShell({ children }: { children: React.ReactNode }) {
  if (isPopoutWindow()) return <>{children}</>;
  // 앱: 랜딩 GNB·푸터(요금제·가입 링크) 대신 돌아가기 줄만 — App Store 3.1.3(f), 2026-11-29 Fable 판정 가)
  if (isNativeApp()) return <NativeWikiBar>{children}</NativeWikiBar>;
  return <LandingLayout transparentTop={false}>{children}</LandingLayout>;
}

// ShellApp — 기존 App 본문 (BrowserRouter 안에서 렌더. useLocation/Routes/오버레이). 단일탭(shell) 경로.
function ShellApp() {
  // 라우트 청크 prefetch — idle 시점 핵심 페이지 + 전역 hover/focus delegation
  useEffect(() => installRoutePrefetch(), []);
  // 팝아웃/standalone 창(#31) + 공개 미리보기 페이지(#33)에선 메인 chrome(토스터·FAB·Dock·헬프드로어) 숨김.
  //   공개 공유/미리보기는 외부 열람용 — 로그인 사용자의 인앱 알림이 뜨면 안 됨.
  const _loc = useLocation();
  const isPopout = /\/(talk-popout|task-popout|note-popout|help-popout|doc-popout|mail-popout)(\/|$)/.test(_loc.pathname)
    || _loc.pathname.startsWith('/memo/')
    || isPublicViewPath(_loc.pathname)   // 공유 링크 + 서명 화면 — utils/publicSurface 한 곳
    || isPopoutWindow(); // #84 — 팝아웃 창 안에서 /guide 등으로 이동해도 chrome 숨김 유지
  // #71 — 공개 표면(랜딩/마케팅 + Q위키). 비로그인 외부 트래픽 영역이라
  // 로그인 상태로 방문해도 인앱 chrome(토스터·공지배너·Dock)을 안 띄운다.
  // 판정은 utils/publicSurface 단일 원천 — 새 공개 페이지는 거기만 갱신.
  const isPublicSurface = isPublicSurfacePath(_loc.pathname);
  // 게스트 대화 표면 — 공개 표면 중에서도 **PlanQ 안내를 일절 띄우지 않는** 곳.
  // /w/ (공개 회사 페이지)도 같다 — 방문자가 보는 것은 그 회사지 PlanQ 안내가 아니다(Fable U1 · 문의를 PlanQ 로 보내지 않게)
  const isGuestSurface = _loc.pathname.startsWith('/g/') || /^\/(en\/)?w\//.test(_loc.pathname);
  // «시작하기»(/welcome) 는 워크스페이스가 없을 수 있는 착지 — 업무·도구 크롬(FAB·Dock)을 띄우지 않는다
  const hideAppChrome = isPopout || isPublicSurface || _loc.pathname === '/welcome' || _loc.pathname === SETUP_PATH || _loc.pathname === FIRST_PATH || _loc.pathname === PICK_PATH;
  // 앱 로그인 마무리 프롬프트 — 이미 로그인돼 있으면 띄우지 않는다.
  const { isAuthenticated: isAuthenticatedForPair } = useAuth();
  // 공개 표면의 Q helper 는 tabStore(useChromeNav) 가 아니라 RR navigate 로 이동해야 한다.
  // TabMirror 가 언마운트라 navigateDelegate 가 null → chrome nav 는 silent no-op (Fable 검증).
  const rrNavigate = useNavigate();
  return (
    <>
      {/* 랜딩 마케팅 측정(GTM) — 랜딩·가입 화면은 로그인 전이라 언제나 이 셸 트리다(services/marketingTags) */}
      <Suspense fallback={null}><MarketingTags /></Suspense>
      <PublicScrollManager />
      <Suspense fallback={<PageLoadingFallback />}>
      {/* 공개 주소는 주소가 언어를 정한다(/en = 영어 · 그 밖 = 한국어) — utils/englishPath */}
      <PathLanguage fallback={<PageLoadingFallback />}>
      <Routes>
        {/* Public routes */}
        <Route path="/login" element={<I18nReady ns={['auth', 'errors', 'common']}><LoginPage /></I18nReady>} />
        {/* 앱 복귀 착지 — App Link(https)가 앱에 안 잡혔을 때 여기로 떨어진다.
            이 라우트가 없으면 catch-all 이 잡아 랜딩으로 가고 일회용 code 가 사라진다. */}
        <Route path="/oauth/native-return" element={<NativeReturnPage />} />
        <Route path="/app" element={<DownloadAppPage />} />
        <Route path="/en/app" element={<DownloadAppPage />} />
        <Route path="/oauth/callback" element={<OAuthCallbackPage />} />
        <Route path="/dev-login" element={<DevLoginPage />} />
        <Route path="/oauth/connect-confirm" element={<OauthConnectConfirmPage />} />
        <Route path="/oauth/new-account" element={<OauthNewAccountPage />} />
        <Route path="/register" element={<I18nReady ns={['auth', 'errors', 'common', 'landing']}><RegisterPage /></I18nReady>} />
        {/* 추천 링크 — 코드를 브라우저에 들고 가입/시작하기로(2026-12-08 리퍼럴) */}
        <Route path="/r/:code" element={<ReferralLanding />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
        {/* 보안 메일의 한 번 쓰는 링크 — 여는 것만으로는 아무 일도 하지 않는다 */}
        <Route path="/security-not-me/:token" element={<SecurityLinkPage kind="not-me" />} />
        <Route path="/security-undo-email/:token" element={<SecurityLinkPage kind="undo-email" />} />
        <Route path="/security-stop-recovery/:token" element={<SecurityLinkPage kind="stop-recovery" />} />
        <Route path="/verify-email/:token" element={<VerifyEmailPage />} />
        {/* 앱 베타 받기 — 공개. 네이티브 앱 안에서는 의미가 없으므로(이미 앱이다) 마케팅 리다이렉트. */}
        {/* ★ 2026-09-07 — `/beta` 와 `/app` 이 **같은 일을 하는 두 페이지**였다.
            둘 다 platform_settings 의 app_ios_url/app_android_url 하나를 읽어 스토어로 보낸다
            (Irene: "웹에 앱다운로드와 앱 두 페이지가 있어. 이게 뭐야? 하나만 나와야지").
            `/app` 하나로 모으고 옛 주소는 그리로 보낸다 — 이미 나간 링크가 죽지 않게 라우트는 남긴다. */}
        <Route path="/beta" element={<Navigate to="/app" replace />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        {/* 계정 삭제 안내 — 스토어(구글플레이·애플)가 요구하는 공개 주소. 로그인 없이 열려야 한다. */}
        <Route path="/account-deletion" element={<AccountDeletion />} />
        <Route path="/terms" element={<TermsOfService />} />
        {/* 도움말 — 게스트 허용 공개 라우트 (public article) + 로그인 시 전체.
            WikiShell 로 GNB/푸터를 붙여 막다른 길 해소 (랜딩·로그인·가입·내 워크스페이스 진입로). */}
        <Route path="/guide" element={<WikiShell><WikiPage /></WikiShell>} />
        <Route path="/guide/a/:slug" element={<WikiShell><WikiArticlePage /></WikiShell>} />
        {/* 영어 도움말·업무 가이드 (2026-12-08 해외 영어권 먼저) — 같은 화면을 en 으로. 검색용 영어 HTML 은 seoArtifacts */}
        <Route path="/en/guide" element={<WikiShell><WikiPage /></WikiShell>} />
        <Route path="/en/guide/a/:slug" element={<WikiShell><WikiArticlePage /></WikiShell>} />
        {/* 옛 주소 — 개명 전 링크·색인을 살린다 (위 WikiSlugRedirect 주석) */}
        <Route path="/wiki" element={<Navigate to="/guide" replace />} />
        <Route path="/wiki/a/:slug" element={<WikiSlugRedirect />} />

        {/* Authenticated routes with MainLayout */}
        <Route path="/dashboard" element={
          <ProtectedRoute>
            <MainLayout><DashboardPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/home" element={
          <ProtectedRoute>
            <MainLayout><ClientHomePage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/inbox" element={
          <ProtectedRoute>
            <MainLayout><TodoPage /></MainLayout>
          </ProtectedRoute>
        } />
        {/* 하위 호환 redirect: 이전 북마크 */}
        {/* N+63 — 알림 feed (Activity Feed). 확인 필요 (/inbox = Action Queue) 와 별도. */}
        <Route path="/notifications" element={
          <ProtectedRoute>
            <MainLayout><NotificationsPage /></MainLayout>
          </ProtectedRoute>
        } />
        {/* 운영 #306 — 새 소식 전체 보기. 알림(/notifications)과 같은 자리·같은 모양의 인앱 페이지.
            (여태 "전체 보기" 는 마케팅 블로그를 새 탭으로 열어 앱 밖으로 나갔다) */}
        <Route path="/whats-new" element={
          <ProtectedRoute requiredRole={STAFF_ROLES}>
            <MainLayout><WhatsNewPage /></MainLayout>
          </ProtectedRoute>
        } />

        {/* PWA Share Target — 외부 공유 시트 → PlanQ 진입 */}
        <Route path="/share-receive" element={
          <ProtectedRoute>
            <MainLayout><ShareReceivePage /></MainLayout>
          </ProtectedRoute>
        } />

        {/* 통계·분석 redirect 만 (실제 라우트는 아래 /stats/:tab 단일 정의) */}
        {/* NOTE: 공개 마케팅 /insights 는 아래 Landing 블록에서 렌더. 인앱 통계는 /stats/* 로만 진입. */}

        {/* 알림 설정은 client 도 접근 가능 — :tab 보다 먼저 매칭 */}
        <Route path="/business/settings/notifications" element={
          <ProtectedRoute requiredRole={['business_owner', 'business_member', 'client']}>
            <MainLayout><WorkspaceSettingsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/business/settings" element={
          <ProtectedRoute requiredRole={['business_owner', 'business_member']}>
            <MainLayout><WorkspaceSettingsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/business/settings/:tab" element={
          <ProtectedRoute requiredRole={['business_owner', 'business_member']}>
            <MainLayout><WorkspaceSettingsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/business/members" element={
          <ProtectedRoute requiredRole={['business_owner', 'business_member']}>
            <MainLayout><WorkspaceSettingsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/business/members/:tab" element={
          <ProtectedRoute requiredRole={['business_owner', 'business_member']}>
            <MainLayout><WorkspaceSettingsPage /></MainLayout>
          </ProtectedRoute>
        } />
        {/* 2026-10-16 설정 > 고객 은 Q sale 로 합쳤다 — 옛 주소는 쿼리째 넘긴다 */}
        <Route path="/business/clients" element={
          <ProtectedRoute requiredRole={['business_owner', 'business_member']}>
            <MainLayout><LegacyClientsRedirect /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/business/org" element={
          <ProtectedRoute requiredRole={['business_owner', 'business_member']}>
            <MainLayout><OrgPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/business/clients/:clientId/timeline" element={
          <ProtectedRoute requiredRole={['business_owner', 'business_member']}>
            <MainLayout><LegacyClientsRedirect /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/business/*" element={
          <ProtectedRoute requiredRole={['business_owner', 'business_member']}>
            <Navigate to="/business/settings" replace />
          </ProtectedRoute>
        } />

        <Route path="/talk" element={
          <ProtectedRoute>
            <MainLayout><QTalkPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/talk/:conversationId" element={
          <ProtectedRoute>
            <MainLayout><QTalkPage /></MainLayout>
          </ProtectedRoute>
        } />

        <Route path="/tasks" element={
          <ProtectedRoute>
            <MainLayout><QTaskPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/tasks/:scope" element={
          <ProtectedRoute>
            <MainLayout><QTaskPage /></MainLayout>
          </ProtectedRoute>
        } />

        <Route path="/attendance" element={
          <ProtectedRoute requiredRole={STAFF_ROLES}>
            <MainLayout><ModuleGate module="attendance"><AttendancePage /></ModuleGate></MainLayout>
          </ProtectedRoute>
        } />

        {/* 급여·계약 — 기능이 꺼졌거나 관리자가 아니면 없는 화면(ModuleGate). 서버도 404/403 */}
        <Route path="/payroll" element={
          <ProtectedRoute requiredRole={['business_owner', 'business_member']}>
            <MainLayout><ModuleGate module="payroll_self"><PayrollPage /></ModuleGate></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/payroll/runs/:id" element={
          <ProtectedRoute requiredRole={['business_owner', 'business_member']}>
            <MainLayout><ModuleGate module="payroll"><PayrollRunPage /></ModuleGate></MainLayout>
          </ProtectedRoute>
        } />
        {/* 내 급여명세서 — 기능이 켜져 있으면 직원 누구나(서버가 «자기 것» 만 준다) */}
        <Route path="/me/payslips" element={
          <ProtectedRoute requiredRole={['business_owner', 'business_member']}>
            <MainLayout><ModuleGate module="payroll_self"><MyPayslipsPage /></ModuleGate></MainLayout>
          </ProtectedRoute>
        } />

        <Route path="/info" element={
          <ProtectedRoute requiredRole={STAFF_ROLES}>
            <MainLayout><KnowledgePage /></MainLayout>
          </ProtectedRoute>
        } />
        {/* 호환: 이전 URL /knowledge → /info */}
        {/* ★ 쿼리를 보존한다 — `<Navigate to="/info">` 는 search 를 **버려서**
            전역검색의 `/knowledge?doc=N` 딥링크가 항상 죽어 있었다 (2026-08-30 실측). */}
        <Route path="/knowledge" element={<Navigate to={{ pathname: '/info', search: window.location.search }} replace />} />

        {/* 폐지된 옛 경로 — 위 '이름 대응' 주석 참조 */}
        <Route path="/records/:id" element={<RecordToDocRedirect />} />

        <Route path="/projects" element={
          <ProtectedRoute>
            <MainLayout><QProjectPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/projects/p/:id" element={
          <ProtectedRoute>
            <MainLayout><QProjectDetailPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/projects/:view" element={
          <ProtectedRoute>
            <MainLayout><QProjectPage /></MainLayout>
          </ProtectedRoute>
        } />

        <Route path="/calendar" element={
          <ProtectedRoute>
            <MainLayout><QCalendarPage /></MainLayout>
          </ProtectedRoute>
        } />

        <Route path="/notes" element={
          <ProtectedRoute requiredRole={STAFF_ROLES}>
            <MainLayout><QNotePage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/notes/:sessionId" element={
          <ProtectedRoute requiredRole={STAFF_ROLES}>
            <MainLayout><QNotePage /></MainLayout>
          </ProtectedRoute>
        } />
        {/* 사이클 N+17 hotfix — 메모 분리 창 (Document PiP / window.open). MainLayout 우회 = popup 디자인 그대로 */}
        <Route path="/memo/:id" element={
          <ProtectedRoute>
            <MemoStandalonePage />
          </ProtectedRoute>
        } />
        {/* N+93 (#9) — 통합 런처(RightDock) 분리 창. 모두 MainLayout 우회 = 도구를 자기 창으로 띄워 일하면서 사용 */}
        <Route path="/talk-popout" element={
          <ProtectedRoute>
            <QTalkStandalonePage />
          </ProtectedRoute>
        } />
        <Route path="/task-popout" element={
          <ProtectedRoute>
            <QTaskStandalonePage />
          </ProtectedRoute>
        } />
        <Route path="/note-popout" element={
          <ProtectedRoute>
            <NoteCaptureStandalonePage />
          </ProtectedRoute>
        } />
        {/* 노트 하나를 새 창으로 — 열어 두고 다른 일은 본 창에서(2026-12-11 Irene). 녹음 노트 머리줄 [새 창으로 열기] */}
        <Route path="/note-popout/:sessionId" element={
          <ProtectedRoute>
            <NoteWindowPage />
          </ProtectedRoute>
        } />
        {/* 문서 하나만 보는 분리 창 — 업무·채팅 첨부 문서(utils/docWindow) */}
        <Route path="/doc-popout" element={
          <ProtectedRoute>
            <DocStandalonePage />
          </ProtectedRoute>
        } />
        {/* Q mail 분리 창 — 메일을 다른 창 옆에 두고 관리(2026-11-17 Irene · Fable 설계 1단계). 권한은 /mail 과 같다 */}
        <Route path="/mail-popout" element={
          <ProtectedRoute requiredRole={['business_owner', 'business_member']}>
            <MailStandalonePage />
          </ProtectedRoute>
        } />
        <Route path="/help-popout" element={
          <ProtectedRoute>
            <HelpStandalonePage />
          </ProtectedRoute>
        } />

        <Route path="/files" element={
          <ProtectedRoute requiredRole={STAFF_ROLES}>
            <MainLayout><QFilePage /></MainLayout>
          </ProtectedRoute>
        } />

        {/* 개인 보관함 — 사이클 N+9 (VISIBILITY_VOCABULARY §5) */}
        <Route path="/personal-vault" element={
          <ProtectedRoute requiredRole={STAFF_ROLES}>
            <MainLayout><PersonalVaultPage /></MainLayout>
          </ProtectedRoute>
        } />

        <Route path="/me/feedback" element={
          <ProtectedRoute>
            <MainLayout><MyFeedbackPage /></MainLayout>
          </ProtectedRoute>
        } />

        <Route path="/docs" element={
          <ProtectedRoute>
            <MainLayout><QDocsPage /></MainLayout>
          </ProtectedRoute>
        } />

        {/* 자료정리 (Brief) 결과 뷰어 — 시점/자료별 토글 + 추천 후속 문서 CTA */}
        <Route path="/docs/brief/:id" element={
          <ProtectedRoute>
            <MainLayout><BriefViewerPage /></MainLayout>
          </ProtectedRoute>
        } />

        {/* 받은 «열람 요청» — 승인·거절·회수 (2026-11-25 · docs/FILE_SEARCH_DISCOVERY_DESIGN.md §3) */}
        <Route path="/access-requests" element={
          <ProtectedRoute requiredRole={STAFF_ROLES}>
            <MainLayout><AccessRequestsPage /></MainLayout>
          </ProtectedRoute>
        } />
        {/* 받은 서명 archive — 이전 /docs?tab=received-signatures 에서 분리 (2026-05-03) */}
        <Route path="/signatures/received" element={
          <ProtectedRoute>
            <MainLayout><ReceivedSignaturesPage /></MainLayout>
          </ProtectedRoute>
        } />
        {/* 보낸 서명 — 같은 화면의 둘째 탭(2026-10-23, docs/SIGNATURE_MANAGE_DESIGN.md) */}
        <Route path="/signatures/sent" element={
          <ProtectedRoute>
            <MainLayout><ReceivedSignaturesPage /></MainLayout>
          </ProtectedRoute>
        } />

        <Route path="/profile" element={
          <ProtectedRoute>
            <MainLayout><ProfilePage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/profile/security" element={
          <ProtectedRoute>
            <MainLayout><ProfileSecurityPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/profile/integrations" element={
          <ProtectedRoute requiredRole={STAFF_ROLES}>
            <MainLayout><ProfileIntegrationsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/me/work-settings" element={
          <ProtectedRoute requiredRole={STAFF_ROLES}>
            <MainLayout><MyWorkSettingsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/me/cards" element={
          <ProtectedRoute requiredRole={STAFF_ROLES}>
            <MainLayout><MyCardsPage /></MainLayout>
          </ProtectedRoute>
        } />

        <Route path="/settings" element={
          <ProtectedRoute requiredRole={STAFF_ROLES}>
            <MainLayout><WorkspaceSettingsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/settings/:tab" element={
          <ProtectedRoute requiredRole={STAFF_ROLES}>
            <MainLayout><WorkspaceSettingsPage /></MainLayout>
          </ProtectedRoute>
        } />

        {/* 기존 /billing URL 은 /bills 로 흡수 (북마크 호환) */}

        {/* 무료 «내 업무 점검» (2026-12-11, docs/diagnosis/WORK_CHECK_DESIGN.md) — 워크스페이스 멤버 본인 것만 */}
        {/* 이사 도우미 — 노션에서 옮기기 (2026-12-30, docs/NOTION_IMPORT_DESIGN.md) */}
        <Route path="/import/notion" element={
          <ProtectedRoute requiredRole={['business_owner', 'business_member']}>
            <MainLayout><NotionImportPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/work-check" element={
          <ProtectedRoute requiredRole={['business_owner', 'business_member']}>
            <MainLayout><WorkCheckPage /></MainLayout>
          </ProtectedRoute>
        } />
        {/* Q mail M2 — 인박스 read-only UI (사이클 N+75-D) */}
        <Route path="/mail" element={
          <ProtectedRoute requiredRole={['business_owner', 'business_member']}>
            <MainLayout><MailPage /></MainLayout>
          </ProtectedRoute>
        } />
        {/* Q sale — 같은 clients 의 영업 뷰. 고객(client) 역할은 서버·프론트 같은 술어로 막는다 */}
        <Route path="/sale" element={
          <ProtectedRoute requiredRole={['business_owner', 'business_member']}>
            <MainLayout><SalePage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/sale/:clientId" element={
          <ProtectedRoute requiredRole={['business_owner', 'business_member']}>
            <MainLayout><SaleDetailPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/bills" element={
          <ProtectedRoute>
            <MainLayout><QBillPage /></MainLayout>
          </ProtectedRoute>
        } />

        {/* 📊 통계·분석 — Q-G 사이클 InsightsPage. useParams<{tab}> 가 동작하려면 path 에 :tab 필요 */}
        <Route path="/stats/:tab" element={<ProtectedRoute requiredRole={STAFF_ROLES}><MainLayout><InsightsPage /></MainLayout></ProtectedRoute>} />

        {/* 옛 주소 → 새 주소 (/todo·/stats·/records·/billing·/admin) — 탭 pane 과 같은 표 한 벌(routes/appRedirects.ts) */}
        {APP_REDIRECTS.map((r) => <Route key={r.from} path={r.from} element={<Navigate to={r.to} replace />} />)}
        <Route path="/admin/dashboard" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminDashboardPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/businesses" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminBusinessesPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/feedback" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminFeedbackPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/dev-status" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><DevStatusPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/landing-visits" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminLandingVisitsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/ai-usage" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminAiUsagePage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/usage-stats" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminUsageStatsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/cue-questions" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminCueQuestionsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/guide" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminWikiPage /></MainLayout>
          </ProtectedRoute>
        } />
        {/* 새소식·인사이트 — 도움말(자동 채움)과 성격이 달라 진입점을 나눈다. 화면은 같은 것을 재사용. */}
        <Route path="/admin/social" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminSocialPage /></MainLayout>
          </ProtectedRoute>
        } />
        {/* 영상 공방 — 기능 영상 계획표·제작·유튜브 링크·발행(2026-12-06, docs/DEMO_VIDEO_DESIGN.md §20.9·§21) */}
        <Route path="/admin/videos" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminVideosPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/updates" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminWikiPage mode="blog" /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/email-logs" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminEmailLogsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/push-logs" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminPushLogsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/platform-settings" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminPlatformSettingsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/subscriptions" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminSubscriptionsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/inbox" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminInboxPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/support" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminSupportPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/followup" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminFollowupPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/public-pages" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminPublicPagesPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/payments" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminPaymentsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/referrals" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminReferralsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/signup-surveys" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminSignupSurveysPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/billing-settings" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminBillingSettingsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/inquiries" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminInquiriesPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/notifications" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminNotificationsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/audit-logs" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminAuditLogsPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/users" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><AdminUsersPage /></MainLayout>
          </ProtectedRoute>
        } />
        <Route path="/admin/*" element={
          <ProtectedRoute requiredRole={['platform_admin']}>
            <MainLayout><PlaceholderPage title="Admin" /></MainLayout>
          </ProtectedRoute>
        } />

        {/* Invite (public — no auth required) */}
        <Route path="/invite/:token" element={<InvitePage />} />
        {/* «시작하기» — 워크스페이스 0개 계정의 착지 · 새 워크스페이스 만들기 한 곳 (docs/SIGNUP_START_JOIN_DESIGN.md) */}
        <Route path="/welcome" element={<ProtectedRoute><WelcomePage /></ProtectedRoute>} />
        <Route path="/setup" element={<ProtectedRoute><SetupDraftPage /></ProtectedRoute>} />
        <Route path="/first/menus" element={<ProtectedRoute><FirstMenusPage /></ProtectedRoute>} />
        <Route path="/first" element={<ProtectedRoute><FirstRequestPage /></ProtectedRoute>} />
        {/* #439 AI 앱(ChatGPT·Claude) 연결 동의 — 앱 틀 밖 단독 화면. 로그인 안 했으면 로그인 후 돌아온다 */}
        <Route path="/connect/agent" element={<ProtectedRoute><AgentConsentPage /></ProtectedRoute>} />
        <Route path="/public/docs/:token" element={<PublicDocPage />} />
        <Route path="/public/posts/:token" element={<PublicPostPage />} />
        <Route path="/public/tasks/:token" element={<PublicTaskPage />} />
        {/* #259 — 짧은 경로. 카톡·문자로 전달되는 링크라 길면 잘리고 미리보기가 지저분해진다. */}
        <Route path="/g/:token" element={<GuestConversationPage />} />
        <Route path="/public/files/:token" element={<PublicFilePage />} />
        <Route path="/public/folders/:token" element={<PublicFolderPage />} />
        <Route path="/public/kb/:token" element={<PublicKbDocumentPage />} />
        <Route path="/public/kb-bundle/:token" element={<PublicKbBundlePage />} />
        <Route path="/public/calendar/:token" element={<PublicCalendarEventPage />} />
        <Route path="/public/survey/:token" element={<PublicSurveyPage />} />
        <Route path="/notice/stop/:token" element={<NoticeStopPage />} />
        {/* 내 명함 — 주소를 짧게(QR 밀도). 색인 차단은 서버(nginx location ^~ /c/ · ogMeta) — docs/BUSINESS_CARD_DESIGN.md */}
        <Route path="/c/:token" element={<PublicCardPage />} />
        {/* 공개 회사 페이지 — 공개를 켜고 PlanQ 가 승인한 워크스페이스만(서버 404 = 없는 주소). 앱 안에서도 열린다(요금 표면 아님) */}
        <Route path="/w/:slug" element={<PublicWorkspacePage />} />
        <Route path="/en/w/:slug" element={<PublicWorkspacePage />} />
        <Route path="/public/invoices/:token" element={<PublicInvoicePage />} />
        <Route path="/public/qnote-sessions/:token" element={<PublicQNoteSessionPage />} />
        <Route path="/public/report/:token" element={<PublicReportPage />} />
        <Route path="/sign/:token" element={<PublicSignPage />} />

        {/* Landing 라우트 — 비로그인 외부 트래픽 (PWA 사용자는 start_url=/inbox 라 안 봄).
            네이티브 앱에서는 마케팅 랜딩(가격 표면)이 App Store 3.1.1 뒷문이라 전부 redirect 봉쇄. */}
        {/* 앱의 첫 화면은 랜딩이 아니다 — 폰 앱은 마케팅 전부, 데스크탑 앱은 뿌리(/·/en)만 돌린다(로고·«홈» 링크·모르는 주소가 모두 / 로 온다).
            데스크탑은 /pricing 등은 그대로 — 앱 안 구매 안내(CueHelpDrawer)가 쓴다. 2026-12-21 Irene «맥 앱이 랜딩으로 열림» */}
        <Route path="/" element={isNativeApp() || isDesktopApp() ? <NativeMarketingRedirect /> : <RootRoute />} />
        <Route path="/features" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingFeatures />} />
        <Route path="/pricing" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingPricing />} />
        <Route path="/enterprise" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingEnterprise />} />
        <Route path="/en/enterprise" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingEnterprise />} />
        <Route path="/details" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingDetails />} />
        {/* 보안·데이터 정책 (2026-10-23, docs/TRUST_SERVICES_DESIGN.md D2) */}
        <Route path="/security" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingSecurity />} />
        {/* 비교 페이지 (2026-12-09 · docs/EN_POSITIONING_DRAFT_2026-12-09.md §5 — 상대 제품 사실은 공식 페이지 확인 날짜와 함께) */}
        <Route path="/compare" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingCompareHub />} />
        <Route path="/compare/:slug" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingCompare />} />
        {/* 광고 그룹 전용 랜딩 (2026-12-14 · noindex — docs/marketing/AD_MEASUREMENT_DESIGN.md Q2) */}
        <Route path="/for/:slug" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingAdLanding />} />
        {/* 처음 시작하는 팀의 5단계 적응 안내 (2026-10-09, docs/TEAM_ADOPTION_STAGES_DESIGN.md) */}
        <Route path="/start" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingStart />} />
        {/* 무료 시작 상담 30분 신청 (2026-12-29, docs/START_CALL_DESIGN.md) */}
        <Route path="/start-call" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingStartCall />} />
        <Route path="/brochure" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingBrochure />} />
        {/* 영어 공개 페이지 /en/… — 같은 화면을 언어만 en 으로(검색·AI 용 영어 HTML 은 seoArtifacts 가 만든다) */}
        <Route path="/en" element={isNativeApp() || isDesktopApp() ? <NativeMarketingRedirect /> : <RootRoute />} />
        <Route path="/en/features" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingFeatures />} />
        <Route path="/en/details" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingDetails />} />
        <Route path="/en/security" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingSecurity />} />
        <Route path="/en/compare" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingCompareHub />} />
        <Route path="/en/compare/:slug" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingCompare />} />
        <Route path="/en/for/:slug" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingAdLanding />} />
        <Route path="/en/start" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingStart />} />
        <Route path="/en/start-call" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingStartCall />} />
        <Route path="/en/brochure" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingBrochure />} />
        <Route path="/en/pricing" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingPricing />} />
        <Route path="/en/service" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingService />} />
        <Route path="/en/service/diagnosis" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingDiagnosis />} />
        <Route path="/en/service/check" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingWorkCheck />} />
        <Route path="/en/about" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingAbout />} />
        <Route path="/en/contact" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingContact />} />
        {/* 서비스 — 업무체계 설계·시스템 구축 (2026-08-24) */}
        <Route path="/service" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingService />} />
        {/* #426 무료 업무체계 자가진단 — 공개 */}
        <Route path="/service/diagnosis" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingDiagnosis />} />
        <Route path="/service/check" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingWorkCheck />} />
        {/* 회사 찾기 — 랜딩(요금 CTA 가 있어 앱에서는 막는다) */}
        <Route path="/directory" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingDirectory />} />
        <Route path="/directory/:category" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingDirectory />} />
        <Route path="/en/directory" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingDirectory />} />
        <Route path="/en/directory/:category" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingDirectory />} />
        <Route path="/insights" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingBlog />} />
        <Route path="/insights/:slug" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingBlogPost />} />
        {/* 영어 인사이트 (2026-12-08) — 글은 이미 title_en·body_en 이 있다. 주소가 없어 한국어 홈으로 떨어지던 것 */}
        <Route path="/en/insights" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingBlog />} />
        <Route path="/en/insights/:slug" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingBlogPost />} />
        {/* 옛 /blog URL → /insights 영구 이전 (SEO·외부 링크 보존) */}
        <Route path="/blog" element={<Navigate to="/insights" replace />} />
        <Route path="/blog/:slug" element={<BlogSlugRedirect />} />
        {/* #194 — /changelog → 인사이트 블로그 updates 탭 (제품 소식). 네이티브는 마케팅 봉쇄 */}
        <Route path="/changelog" element={isNativeApp() ? <NativeMarketingRedirect /> : <Navigate to="/insights?category=updates" replace />} />
        <Route path="/about" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingAbout />} />
        <Route path="/contact" element={isNativeApp() ? <NativeMarketingRedirect /> : <LandingContact />} />

        {/* 없는 주소 — 네이티브는 마케팅 봉쇄 redirect, 웹은 UnknownRoute */}
        <Route path="*" element={isNativeApp() ? <NativeMarketingRedirect /> : <UnknownRoute />} />
      </Routes>
      </PathLanguage>
      </Suspense>
      {/*
        사이클 N+17 — 전역 overlay/banner 컴포넌트 lazy 일괄 wrap.
        모두 첫 paint 에 invisible 또는 조건부 표시 — fallback={null} 안전.
        idle 시점 또는 조건 발동 시 chunk 받음 → entry preload 부담 감소.
      */}
      <Suspense fallback={null}>
        {/* ⑥ 멀티탭 미러 어댑터 (M0) — location↔TabStore 동기. 렌더 없음(null). chrome 전환의 기반 */}
        {!hideAppChrome && <TabMirror />}
        {/*
          Q helper 만 hideAppChrome 의 예외 — 공개 표면에서도 마운트한다.
          마케팅 경로에서 통째로 언마운트돼 게스트 퀵메뉴가 소멸했던 회귀(#71 부작용) 복구.
          publicSurface 일 때는 게스트 프레젠테이션(Q위키+문의 2탭) + RR navigate 주입.
          나머지 chrome(TabMirror·MemoFab·RightDock·Toaster)은 숨김 유지. 공지 배너는 MainLayout 안(본문 위).
        */}
        {/* ★ #259 — 게스트 대화(`/g/`)에는 이것도 띄우지 않는다.
            폰에서 FAB 이 "보내기" 버튼을 58% 덮어 **고객이 답을 못 보낸다**(Fable 실측 1672px²).
            게다가 눌리면 "About PlanQ · Q Wiki · 문의" 가 대화를 덮는다 — 고객이 보는 것은
            "우리 회사와의 대화" 지 PlanQ 제품 안내가 아니다. publicSurface 로는 부족하다. */}
        {!isPopout && !isGuestSurface && <CueHelpDrawer publicSurface={isPublicSurface} routerNavigate={rrNavigate} />}
        {!hideAppChrome && <MemoFab />}
        {!hideAppChrome && <RightDock />}
        {/* 네이티브 앱에서는 OS 알림이 담당한다 — 인앱 토스터를 띄우면 폰에 데스크탑식 배너가 뜬다.
            컴포넌트 내부 early-return 이 아니라 **마운트 지점**에서 가른다(훅 순서 사고 방지). */}
        {!hideAppChrome && !isNativeApp() && <NotificationToaster />}
        {/* 업무 팝아웃에서 끝내도 «다음 차례» 한 줄이 보인다 */}
        {isAuthenticatedForPair && (!hideAppChrome || _loc.pathname.includes('/task-popout')) && <BatonHandoffBar />}
        {/* 딥링크/알림탭/OAuth 복귀 브리지 (웹/네이티브 공용, MOBILE_APP_DESIGN §5.4·§7.2) */}
        <NativeBridge />
        {/* 데스크탑 앱(Electron) 다리 — planq:// 복귀·OS 알림 클릭. 웹·폰 앱에선 아무것도 안 함 */}
        <DesktopBridge />
        {/* 앱 로그인 마무리 — 딥링크가 앱을 못 열었을 때 브라우저에 뜬 6자리로 세션을 받는다.
            네이티브 + 진행 중인 페어링이 있을 때만 스스로 뜬다(내부 판정). */}
        <PairCodePrompt authed={isAuthenticatedForPair} />
        {/* PWA/웹 전용 안내 배너 — 네이티브 앱에서는 숨김 (MOBILE_APP_DESIGN §6.6) */}
        {/* ★ 하단 설치 배너는 **하나만** 둔다 (2026-08-25).
            PwaInstallBanner(여기)와 InstallPromptBanner(MainLayout)가 서로 다른 사이클에 각자 만들어져
            둘 다 화면 하단 80px 에 떠 있었다 — 모바일에서 리스트를 덮어 "말풍선 옆이 하얗게 가려진다"
            는 신고의 정체다. 앱 셸 안쪽(MainLayout)의 것을 정본으로 남기고 이쪽을 걷는다.
            설치 안내 자체는 설정 > 알림의 PwaInstallSection 이 상시 진입점으로 유지한다. */}
        {/* 브라우저 앱 화면 링크 → 데스크탑 앱(띠) · 앱 안 «다른 계정 링크» 안내(데스크탑·폰 앱) */}
        <OtherAccountBand />
        {!isNativeApp() && <DesktopHandoffBand />}
        {/* 데스크탑 앱 OS 알림 허락 — 첫 로그인 스스로 묻기 · 꺼짐 띠(안에서 데스크탑 메인 창만 가른다) */}
        <DesktopNotifyPermission />
        {/* 데스크탑 앱 «새 버전» — 받아 두고도 종료를 안 해 옛 버전으로 남던 것 */}
        <DesktopUpdateBand />
        {/* #258 — 팝아웃/PiP 가 메인 탭에 보내는 요청의 수신자.
            ★ hideAppChrome 게이트를 걸지 않는다 — 도크가 언마운트되는 경로에서도 살아 있어야 한다
              (Fable 설계 C-1). 자기 자신이 팝아웃이면 컴포넌트가 내부에서 스스로 빠진다. */}
        <PopoutBridge />
        <BuildVersionGuard />
        {/* WorkspaceSyncGuard 는 여기가 아니라 App 루트(ModeGate 옆)에 있다 — 탭 모드 트리에도 걸려야 한다 */}
        <LimitReachedDialog />
        <TermsReacceptModal />
        <ImpersonateBanner />
      </Suspense>
    </>
  );
}

// 초기 URL 이 앱경로(공개/마케팅/로그인/팝아웃 아님)인가 — tree-swap 진입 조건.
function isAppInitialPath(): boolean {
  const p = window.location.pathname;
  // 공개 표면(마케팅·위키)은 isPublicSurfacePath 단일 원천을 그대로 쓴다.
  // 여기에 목록을 한 벌 더 두면 갈라진다 — 실제로 /insights 가 이 목록에만 빠져 있어서
  // 로그인 데스크탑이 /insights 를 열면 인사이츠 마케팅 페이지 대신 워크스페이스 셸이 떴다.
  // 그 밖의 비앱 경로(로그인·초대·팝아웃 등)는 utils/nonAppPath 한 곳 — 알림 클릭도 같은 목록을 읽는다.
  return !(isPublicSurfacePath(p) || isNonAppPath(p));
}

// 데스크탑 앱이 스스로 연 첫 주소(껍데기 START_PATH=/login)를 로그인된 채 열었는가 — 그러면 로그인 화면을 거치지 않고
//   바로 탭 모드로 들어간다. 직원은 앱이 여는 기본 경로(/inbox — tabStore RELAUNCH_DEFAULT)라 마지막 자리 복원이 이긴다.
//   고객은 늘 고객 홈(/home)으로 켜진다 — 기본 경로 목록에 없어 복원되지 않는다.
//   ★ 여기서 가르지 않으면 «로그인 화면 = 앱 경로 아님» 이라 앱이 켜져 있는 내내 단일 페이지(미러)로 굳는다(2026-12-27).
//   쿼리가 있으면(계정 추가 ?add=1 · 돌아갈 곳 ?redirect= · 로그인 오류) 사람이 온 길이라 로그인 화면이 받는다.
function desktopLaunchPath(user: { business_role?: string | null } | null): string | null {
  if (!isDesktopApp() || window.location.pathname !== '/login' || window.location.search) return null;
  return user?.business_role === 'client' ? '/home' : '/inbox';
}

// ModeGate — auth 로딩 해소 후 1회 확정(세션 불변, Fable §3). AuthProvider 아래 · Router 위.
//   tab: 로그인+데스크탑+spike 플래그+앱경로 → TabAppShell(keep-alive, router-less).
//   pending/shell: BrowserRouter + ShellApp(기존 동작). flag off 는 항상 이 경로 = 무변화(회귀 0).
function ModeGate() {
  const { isAuthenticated, isLoading, user, switchWorkspace } = useAuth();
  const [mode, setMode] = useState<'pending' | 'tab' | 'shell'>('pending');
  // 워크스페이스가 실린 링크(?ws=) — 다른 워크스페이스면 **그리기 전에** 전환하고 그 주소로 다시 연다(utils/workspaceLink).
  //   null = 아직 판정 전 · 'switching' = 전환 중(곧 다시 로드) · 'done' = 판정 끝(ws 는 주소에서 지웠다)
  const [wsLink, setWsLink] = useState<null | 'switching' | 'done'>(null);
  useEffect(() => {
    if (wsLink !== null || isLoading) return;
    const here = window.location.pathname + window.location.search + window.location.hash;
    if (!isAuthenticated || !splitWorkspaceParam(here).had) {
      // 로그인 전이면 ws 를 남긴다 — 로그인 뒤 돌아올 주소(planq_boot_deeplink)에 실려 다시 판정된다
      setWsLink('done');
      return;
    }
    // 브라우저 탭(앱 표면 아님)은 전환하지 않는다 — 부팅 때 이미 이 탭만 고정했다(utils/popout seedTabPinFromBootUrl ·
    //   2026-12-15 Irene «다른 워크스페이스 링크는 그 탭에서만»). 고정이 거절됐으면 ws 만 떼고 종전 «다른 워크스페이스» 안내가 받는다.
    if (!foreignWorkspaceOf(here, user) || !isAppSurface()) { stripWorkspaceParamFromLocation(); setWsLink('done'); return; }
    setWsLink('switching');
    void enterWorkspaceLink(here, user, switchWorkspace).then((reloading) => {
      if (reloading) return;                       // 이 창은 곧 새 워크스페이스로 다시 뜬다
      stripWorkspaceParamFromLocation();           // 전환 실패 — 지금 워크스페이스에서 그대로 연다
      setWsLink('done');
    });
  }, [wsLink, isLoading, isAuthenticated, user, switchWorkspace]);
  useEffect(() => {
    if (mode !== 'pending' || isLoading || wsLink !== 'done') return;
    // 세팅 초안 첫 화면 — 새 워크스페이스의 대표가 앱 경로로 들어오면 /setup 으로(utils/setupGate 한 곳 · 설계 §5-1)
    const launch = isAuthenticated ? desktopLaunchPath(user) : null;
    const onAppPath = isAppInitialPath() || !!launch;
    // 첫날 3단계 — 새로 만든 워크스페이스의 대표(utils/firstGate 한 곳 · docs/FIRST_DAY_DESIGN.md §3)
    if (isAuthenticated && onAppPath && needsPick(user, window.location.pathname)) { window.location.replace(PICK_PATH); return; }
    if (isAuthenticated && onAppPath && needsFirst(user, window.location.pathname)) { window.location.replace(FIRST_PATH); return; }
    if (isAuthenticated && onAppPath && needsSetup(user)) { window.location.replace(SETUP_PATH); return; }
    let ts = false;
    // 워크스페이스 0개 계정은 셸로 — ProtectedRoute 가 «시작하기»(/welcome) 로 보낸다(utils/welcomeGate)
    try { ts = isTabsSpike() && isAuthenticated && onAppPath && !needsWelcome(user); } catch { /* noop */ }
    if (ts) {
      // 트리 스왑 진입 — 미러 끄고 부팅 탭 seed(deeplink > 현재 URL > /dashboard). sessionStorage 복원분 있으면 유지.
      try {
        if (launch) {
          window.history.replaceState(null, '', launch);   // 탭 범위·주소 판정이 /login 을 보지 않게
          // 워크스페이스를 먼저 알린다 — 복원 판정(applyBootPath)과 범위 맞추기가 한 번에 끝나야 마지막 자리가 산다.
          //   안 알리면 MainLayout 이 뒤늦게 범위를 맞추면서 주소(/inbox)로 덮는다. 다른 워크스페이스의 탭도 섞이지 않는다.
          setTabScopeBusiness(user?.business_id ?? null);
        }
        tabStore.setMirror(false);
        let boot = window.location.pathname + (window.location.search || '');
        const dl = sessionStorage.getItem('planq_boot_deeplink');
        if (dl) { boot = dl; sessionStorage.removeItem('planq_boot_deeplink'); }
        // 앱 틀 밖 화면(AI 앱 연결 동의 /connect 등)을 탭 안에 넣지 않는다 — 단독 화면으로 다시 연다(2026-12-07 팝업 잘림)
        if (dl && (isNonAppPath(dl.split('?')[0]) || isPublicSurfacePath(dl.split('?')[0]))) { window.location.replace(dl); return; }
        // 부팅 경로 판정은 store 단일 착지점(applyBootPath) — 여기서 분기하지 않는다.
        //   딥링크(explicit)는 언제나 이기고, 앱이 스스로 여는 start_url 은 복원된 마지막 위치를 못 이긴다.
        tabStore.applyBootPath(boot || '/dashboard', { explicit: !!dl });
      } catch { /* noop */ }
    }
    // 이미 그 주소에 와 있으면 «돌아갈 주소» 는 다 쓴 것 — 안 지우면 /setup 을 끝내고 대시보드로 갈 때 다시 /setup 으로 끌려간다
    else if (isAuthenticated) { try { if (sessionStorage.getItem('planq_boot_deeplink')?.split('?')[0] === window.location.pathname) sessionStorage.removeItem('planq_boot_deeplink'); } catch { /* noop */ } }
    setMode(ts ? 'tab' : 'shell');
  }, [isLoading, isAuthenticated, mode, wsLink, user]);
  // 전환 중에는 옛 워크스페이스 화면을 한 프레임도 그리지 않는다 — 목록이 잠깐 떴다 바뀌는 것이 «이상하게 보이는» 모양이었다
  //   판정 effect 가 돌기 전 첫 렌더도 막는다(effect 는 그린 뒤에 돈다).
  // 로그인 뒤 앱 화면은 번역이 다 온 뒤 처음 그린다(hooks/useAppI18nReady — 번역 이름이 1~2초 보이던 것).
  const i18nReady = useAppI18nReady(!isLoading && isAuthenticated && !isPublicSurfacePath(window.location.pathname));
  const needsSwitch = wsLink === null && !isLoading && isAuthenticated && isAppSurface()
    && !!foreignWorkspaceOf(window.location.pathname + window.location.search, user);
  if (wsLink === 'switching' || needsSwitch || !i18nReady) return <PageLoadingFallback />;
  if (mode === 'tab') return <TabAppShell />;
  // LeaveGate — 미러 모드(폰·좁은 폭)의 모든 이동이 녹음 보호를 지나게(services/recordingGuard)
  return <BrowserRouter><LeaveGate><ShellApp /></LeaveGate></BrowserRouter>;
}

function App() {
  return (
    <ErrorBoundary>
    <AuthProvider>
    <PwaInstallProvider>
      <ModeGate />
      {/* 워크스페이스 전환 전파 — **모든 창 한 곳**. ModeGate 가 tab(TabAppShell)·shell(팝아웃 등) 두 트리로 갈라지므로
          트리 안쪽에 두면 한쪽에만 걸린다(2026-09-11 실측: ShellApp 에만 있어 데스크탑 메인 탭 창이 전부 무반응).
          Router 를 쓰지 않는다(재부팅은 window.location). */}
      <Suspense fallback={null}><WorkspaceSyncGuard /></Suspense>
      <Suspense fallback={null}><PinnedTabBand /></Suspense>
      {/* 한 기기 여러 계정 — 다른 창·알림이 계정을 바꾸면 이 창도 따라간다(docs/MULTI_ACCOUNT_DESIGN.md) */}
      <Suspense fallback={null}><AccountSyncGuard /></Suspense>
      {/* 본인 확인 창 — 두 렌더 트리와 단독 화면(/connect 동의 등)이 같이 쓴다 */}
      <Suspense fallback={null}><StepUpDialog /></Suspense>
      {/* 가입 출처 보고(로그인된 순간 한 번) — 같은 이유로 루트 한 곳 */}
      <Suspense fallback={null}><SignupSourceReporter /></Suspense>
      {/* 로그아웃 전 확인 — 범위를 골라야 저장되는 글이 남았을 때. 같은 이유로 **루트 한 곳**(두 렌더 트리 공통) */}
      <Suspense fallback={null}><LeaveDecisionGuard /></Suspense>
      {/* Q note 녹음 중 이탈 확인창 — 두 트리 공통이라 여기 한 곳 */}
      <Suspense fallback={null}><RecordingLeaveGuard /></Suspense>
      {/* 우리 우클릭 메뉴 — 링크는 "새 탭에서 열기 · 링크 복사", 탭은 "복제 · 복사 · 닫기".
          같은 이유로 **루트 한 곳**: 탭 모드(TabAppShell)와 미러 모드 두 트리에서 다 돌아야 한다. */}
      <Suspense fallback={null}><AppContextMenu /></Suspense>
      {/* 다운로드 진행 트레이 — 어느 화면에서 눌렀든 같은 카드·같은 숫자(services/downloadManager). 같은 이유로 **루트 한 곳** */}
      <Suspense fallback={null}><DownloadTray /></Suspense>
      {/* 사람 이름 → 사람 카드(components/Common/PersonName) — 어느 화면의 이름이든 카드는 여기 하나. 같은 이유로 **루트 한 곳** (2026-12-06) */}
      <Suspense fallback={null}><PersonCardHost /></Suspense>
      {/* 키보드 내리기 단추 — 앱(아이폰·아이패드·안드로이드)에서 화면 키보드가 떠 있을 때만. 같은 이유로 **루트 한 곳** (2026-11-02) */}
      {isNativeApp() && <Suspense fallback={null}><KeyboardDismissButton /></Suspense>}
      {/* 공유 미리보기(업무·파일·Q info·일정·청구서 카드) — 폰·앱에서 앱 안 창으로(utils/openPreviewWindow). 같은 이유로 **루트 한 곳** (2026-11-04) */}
      <SharePreviewSheet />
    </PwaInstallProvider>
    </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
