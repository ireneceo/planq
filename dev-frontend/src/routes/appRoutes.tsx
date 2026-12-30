// routes/appRoutes.tsx — ⑥ 공유 인증 라우트 테이블 (MainLayout 래핑되는 앱 페이지)
//
// 트리 스왑(커밋8) 시 각 탭 pane 의 MemoryRouter 가 이 테이블을 MainLayout 없이 렌더한다.
// 현재(커밋6)는 shell(App.tsx)이 계속 자기 라우트를 쓰고, 여기는 pane 용 원천으로 대기 + drift 가드가
//   App.tsx 의 MainLayout 라우트 목록과 이 목록이 일치하는지 자동 대조(scripts/guard-app-routes.js).
//   → shell/pane 두 벌이 어긋나 한쪽만 404 나는 사고를 기계로 차단(Fable 지적).
//
// 비페이지 라우트(redirect·팝아웃·standalone·wildcard·public·landing)는 App.tsx 전용(여기 없음).

import { STAFF_ROLES, type PlatformRole } from './clientAccess';
import type { ReactElement } from 'react';
import ModuleGate from '../components/Common/ModuleGate';
import { lazyRetry } from '../utils/lazyWithRetry';

const DashboardPage = lazyRetry(() => import('../pages/Dashboard/DashboardPage'));
const TodoPage = lazyRetry(() => import('../pages/Todo/TodoPage'));
// P3 — 로그인 고객 홈(창구의 app 모드). App.tsx 의 /home 과 **같은 목록**이어야 한다(guard-app-routes).
const ClientHomePage = lazyRetry(() => import('../pages/ClientHome/ClientHomePage'));
const NotificationsPage = lazyRetry(() => import('../pages/Notifications/NotificationsPage'));
const ShareReceivePage = lazyRetry(() => import('../pages/ShareReceive/ShareReceivePage'));
const WorkspaceSettingsPage = lazyRetry(() => import('../pages/Settings/WorkspaceSettingsPage'));
const OrgPage = lazyRetry(() => import('../pages/Settings/OrgPage'));
const LegacyClientsRedirect = lazyRetry(() => import('../components/Clients/LegacyClientsRedirect'));
const QTalkPage = lazyRetry(() => import('../pages/QTalk/QTalkPage'));
const QTaskPage = lazyRetry(() => import('../pages/QTask/QTaskPage'));
const KnowledgePage = lazyRetry(() => import('../pages/Knowledge/KnowledgePage'));
const QProjectPage = lazyRetry(() => import('../pages/QProject/QProjectPage'));
const QProjectDetailPage = lazyRetry(() => import('../pages/QProject/QProjectDetailPage'));
const QCalendarPage = lazyRetry(() => import('../pages/QCalendar/QCalendarPage'));
const AttendancePage = lazyRetry(() => import('../pages/Attendance/AttendancePage'));
const PayrollPage = lazyRetry(() => import('../pages/Payroll/PayrollPage'));
const PayrollRunPage = lazyRetry(() => import('../pages/Payroll/PayrollRunPage'));
const MyPayslipsPage = lazyRetry(() => import('../pages/Payroll/MyPayslipsPage'));
const WhatsNewPage = lazyRetry(() => import('../pages/WhatsNew/WhatsNewPage'));
const QNotePage = lazyRetry(() => import('../pages/QNote/QNotePage'));
const QFilePage = lazyRetry(() => import('../pages/QFile/QFilePage'));
const PersonalVaultPage = lazyRetry(() => import('../pages/PersonalVault/PersonalVaultPage'));
const MyFeedbackPage = lazyRetry(() => import('../pages/MyFeedback/MyFeedbackPage'));
const MyCardsPage = lazyRetry(() => import('../pages/MyCards/MyCardsPage'));
const QDocsPage = lazyRetry(() => import('../pages/QDocs/QDocsPage'));
const BriefViewerPage = lazyRetry(() => import('../pages/QDocs/BriefViewerPage'));
const ReceivedSignaturesPage = lazyRetry(() => import('../pages/Signatures/ReceivedSignaturesPage'));
const AccessRequestsPage = lazyRetry(() => import('../pages/AccessRequests/AccessRequestsPage'));
const ProfilePage = lazyRetry(() => import('../pages/Profile/ProfilePage'));
const ProfileSecurityPage = lazyRetry(() => import('../pages/Profile/ProfileSecurityPage'));
const ProfileIntegrationsPage = lazyRetry(() => import('../pages/Profile/ProfileIntegrationsPage'));
const MyWorkSettingsPage = lazyRetry(() => import('../pages/Profile/MyWorkSettingsPage'));
const MailPage = lazyRetry(() => import('../pages/QMail/MailPage'));
const NotionImportPage = lazyRetry(() => import('../pages/Import/NotionImportPage'));
const WorkCheckPage = lazyRetry(() => import('../pages/WorkCheck/WorkCheckPage'));
const SalePage = lazyRetry(() => import('../pages/QSale/SalePage'));
const SaleDetailPage = lazyRetry(() => import('../pages/QSale/SaleDetailPage'));
const QBillPage = lazyRetry(() => import('../pages/QBill/QBillPage'));
const InsightsPage = lazyRetry(() => import('../pages/Insights/InsightsPage'));
const AdminDashboardPage = lazyRetry(() => import('../pages/Admin/AdminDashboardPage'));
const AdminBusinessesPage = lazyRetry(() => import('../pages/Admin/AdminBusinessesPage'));
const AdminFeedbackPage = lazyRetry(() => import('../pages/Admin/AdminFeedbackPage'));
const DevStatusPage = lazyRetry(() => import('../pages/Admin/DevStatusPage'));
const AdminLandingVisitsPage = lazyRetry(() => import('../pages/Admin/AdminLandingVisitsPage'));
const AdminSocialPage = lazyRetry(() => import('../pages/Admin/AdminSocialPage'));
const AdminVideosPage = lazyRetry(() => import('../pages/Admin/AdminVideosPage'));
const AdminCueQuestionsPage = lazyRetry(() => import('../pages/Admin/AdminCueQuestionsPage'));
const AdminAiUsagePage = lazyRetry(() => import('../pages/Admin/AdminAiUsagePage'));
const AdminUsageStatsPage = lazyRetry(() => import('../pages/Admin/AdminUsageStatsPage'));
const AdminWikiPage = lazyRetry(() => import('../pages/Admin/AdminWikiPage'));
const AdminEmailLogsPage = lazyRetry(() => import('../pages/Admin/AdminEmailLogsPage'));
const AdminPushLogsPage = lazyRetry(() => import('../pages/Admin/AdminPushLogsPage'));
const AdminPlatformSettingsPage = lazyRetry(() => import('../pages/Admin/AdminPlatformSettingsPage'));
const AdminSubscriptionsPage = lazyRetry(() => import('../pages/Admin/AdminSubscriptionsPage'));
const AdminPaymentsPage = lazyRetry(() => import('../pages/Admin/AdminPaymentsPage'));
const AdminReferralsPage = lazyRetry(() => import('../pages/Admin/AdminReferralsPage'));
const AdminSignupSurveysPage = lazyRetry(() => import('../pages/Admin/AdminSignupSurveysPage'));
const AdminInboxPage = lazyRetry(() => import('../pages/Admin/AdminInboxPage'));
const AdminSupportPage = lazyRetry(() => import('../pages/Admin/AdminSupportPage'));
const AdminFollowupPage = lazyRetry(() => import('../pages/Admin/AdminFollowupPage'));
const AdminPublicPagesPage = lazyRetry(() => import('../pages/Admin/AdminPublicPagesPage'));
const AdminBillingSettingsPage = lazyRetry(() => import('../pages/Admin/AdminBillingSettingsPage'));
const AdminInquiriesPage = lazyRetry(() => import('../pages/Admin/AdminInquiriesPage'));
const AdminNotificationsPage = lazyRetry(() => import('../pages/Admin/AdminNotificationsPage'));
const AdminAuditLogsPage = lazyRetry(() => import('../pages/Admin/AdminAuditLogsPage'));
const AdminUsersPage = lazyRetry(() => import('../pages/Admin/AdminUsersPage'));

export type { PlatformRole };
export interface AppRouteDef {
  path: string;
  roles?: PlatformRole[];   // ProtectedRoute requiredRole (미지정 = 인증만)
  element: ReactElement;
}

const BIZ: PlatformRole[] = ['business_owner', 'business_member'];
const STAFF = STAFF_ROLES;

// App.tsx 의 MainLayout 래핑 인증 라우트와 1:1 (drift 가드가 대조). 순서·path 동일 유지.
export const APP_ROUTES: AppRouteDef[] = [
  { path: '/dashboard', element: <DashboardPage /> },
  { path: '/home', element: <ClientHomePage /> },
  { path: '/inbox', element: <TodoPage /> },
  { path: '/notifications', element: <NotificationsPage /> },
  // 드리프트 가드가 찾아낸 누락 — 탭 모드에서는 빈 화면이 될 자리였다(#306 과 같은 계열).
  { path: '/whats-new', roles: STAFF, element: <WhatsNewPage /> },
  { path: '/share-receive', element: <ShareReceivePage /> },
  { path: '/business/settings/notifications', roles: ['business_owner', 'business_member', 'client'], element: <WorkspaceSettingsPage /> },
  { path: '/business/settings', roles: BIZ, element: <WorkspaceSettingsPage /> },
  { path: '/business/settings/:tab', roles: BIZ, element: <WorkspaceSettingsPage /> },
  { path: '/business/members', roles: BIZ, element: <WorkspaceSettingsPage /> },
  { path: '/business/members/:tab', roles: BIZ, element: <WorkspaceSettingsPage /> },
  // 2026-10-16 설정 > 고객 은 Q sale 로 합쳤다 — 옛 주소는 쿼리째 넘긴다(components/Clients/LegacyClientsRedirect)
  { path: '/business/clients', roles: BIZ, element: <LegacyClientsRedirect /> },
  { path: '/business/org', roles: BIZ, element: <OrgPage /> },
  { path: '/business/clients/:clientId/timeline', roles: BIZ, element: <LegacyClientsRedirect /> },
  { path: '/talk', element: <QTalkPage /> },
  { path: '/talk/:conversationId', element: <QTalkPage /> },
  { path: '/tasks', element: <QTaskPage /> },
  { path: '/tasks/:scope', element: <QTaskPage /> },
  { path: '/info', roles: STAFF, element: <KnowledgePage /> },
  { path: '/projects', element: <QProjectPage /> },
  { path: '/projects/p/:id', element: <QProjectDetailPage /> },
  { path: '/projects/:view', element: <QProjectPage /> },
  { path: '/calendar', element: <QCalendarPage /> },
  // ★ 이 표에 없으면 탭 모드에서 **빈 화면**이 된다. App.tsx 에만 등록하면 탭에서는 안 열린다
  //   (운영 2026-08-22: 근태 메뉴를 눌러도 아무것도 안 나왔다 — 원인이 정확히 이것이었다).
  { path: '/attendance', roles: BIZ, element: <AttendancePage /> },
  { path: '/payroll', roles: BIZ, element: <ModuleGate module="payroll_self"><PayrollPage /></ModuleGate> },
  { path: '/payroll/runs/:id', roles: BIZ, element: <ModuleGate module="payroll"><PayrollRunPage /></ModuleGate> },
  { path: '/me/payslips', roles: BIZ, element: <ModuleGate module="payroll_self"><MyPayslipsPage /></ModuleGate> },
  { path: '/notes', roles: STAFF, element: <QNotePage /> },
  { path: '/notes/:sessionId', roles: STAFF, element: <QNotePage /> },
  { path: '/files', roles: STAFF, element: <QFilePage /> },
  { path: '/personal-vault', roles: STAFF, element: <PersonalVaultPage /> },
  { path: '/me/feedback', element: <MyFeedbackPage /> },
  { path: '/docs', element: <QDocsPage /> },
  { path: '/docs/brief/:id', element: <BriefViewerPage /> },
  { path: '/access-requests', roles: STAFF, element: <AccessRequestsPage /> },   // 받은 «열람 요청» (2026-11-25)
  { path: '/signatures/received', element: <ReceivedSignaturesPage /> },
  { path: '/signatures/sent', element: <ReceivedSignaturesPage /> },
  { path: '/profile', element: <ProfilePage /> },
  { path: '/profile/security', element: <ProfileSecurityPage /> },
  { path: '/profile/integrations', roles: STAFF, element: <ProfileIntegrationsPage /> },
  { path: '/me/work-settings', roles: STAFF, element: <MyWorkSettingsPage /> },
  { path: '/me/cards', roles: STAFF, element: <MyCardsPage /> },
  { path: '/settings', roles: STAFF, element: <WorkspaceSettingsPage /> },
  { path: '/settings/:tab', roles: STAFF, element: <WorkspaceSettingsPage /> },
  { path: '/import/notion', roles: BIZ, element: <NotionImportPage /> },   // 이사 도우미 (2026-12-30)
  { path: '/work-check', roles: BIZ, element: <WorkCheckPage /> },
  { path: '/mail', roles: BIZ, element: <MailPage /> },
  { path: '/sale', roles: BIZ, element: <SalePage /> },
  { path: '/sale/:clientId', roles: BIZ, element: <SaleDetailPage /> },
  { path: '/bills', element: <QBillPage /> },
  { path: '/stats/:tab', roles: STAFF, element: <InsightsPage /> },
  { path: '/admin/dashboard', roles: ['platform_admin'], element: <AdminDashboardPage /> },
  { path: '/admin/businesses', roles: ['platform_admin'], element: <AdminBusinessesPage /> },
  { path: '/admin/feedback', roles: ['platform_admin'], element: <AdminFeedbackPage /> },
  { path: '/admin/dev-status', roles: ['platform_admin'], element: <DevStatusPage /> },
  { path: '/admin/landing-visits', roles: ['platform_admin'], element: <AdminLandingVisitsPage /> },
  { path: '/admin/ai-usage', roles: ['platform_admin'], element: <AdminAiUsagePage /> },
  { path: '/admin/usage-stats', roles: ['platform_admin'], element: <AdminUsageStatsPage /> },
  { path: '/admin/cue-questions', roles: ['platform_admin'], element: <AdminCueQuestionsPage /> },
  { path: '/admin/guide', roles: ['platform_admin'], element: <AdminWikiPage /> },
  // ★ 라우트 표는 두 벌이다(App.tsx = shell / 여기 = 탭 모드). 한쪽만 넣으면 탭에서 빈 화면이 된다
  //   (memory feedback_unwired_guard_is_no_guard).
  { path: '/admin/updates', roles: ['platform_admin'], element: <AdminWikiPage mode="blog" /> },
  { path: '/admin/social', roles: ['platform_admin'], element: <AdminSocialPage /> },
  { path: '/admin/videos', roles: ['platform_admin'], element: <AdminVideosPage /> },
  { path: '/admin/email-logs', roles: ['platform_admin'], element: <AdminEmailLogsPage /> },
  { path: '/admin/push-logs', roles: ['platform_admin'], element: <AdminPushLogsPage /> },
  { path: '/admin/platform-settings', roles: ['platform_admin'], element: <AdminPlatformSettingsPage /> },
  { path: '/admin/subscriptions', roles: ['platform_admin'], element: <AdminSubscriptionsPage /> },
  { path: '/admin/inbox', roles: ['platform_admin'], element: <AdminInboxPage /> },
  { path: '/admin/support', roles: ['platform_admin'], element: <AdminSupportPage /> },
  { path: '/admin/followup', roles: ['platform_admin'], element: <AdminFollowupPage /> },
  { path: '/admin/public-pages', roles: ['platform_admin'], element: <AdminPublicPagesPage /> },
  { path: '/admin/payments', roles: ['platform_admin'], element: <AdminPaymentsPage /> },
  { path: '/admin/referrals', roles: ['platform_admin'], element: <AdminReferralsPage /> },
  { path: '/admin/signup-surveys', roles: ['platform_admin'], element: <AdminSignupSurveysPage /> },
  { path: '/admin/billing-settings', roles: ['platform_admin'], element: <AdminBillingSettingsPage /> },
  { path: '/admin/inquiries', roles: ['platform_admin'], element: <AdminInquiriesPage /> },
  { path: '/admin/notifications', roles: ['platform_admin'], element: <AdminNotificationsPage /> },
  { path: '/admin/audit-logs', roles: ['platform_admin'], element: <AdminAuditLogsPage /> },
  { path: '/admin/users', roles: ['platform_admin'], element: <AdminUsersPage /> },
];

// drift 가드용 — path 목록 (App.tsx MainLayout 라우트와 대조)
export const AUTH_ROUTE_PATHS = APP_ROUTES.map((r) => r.path);
