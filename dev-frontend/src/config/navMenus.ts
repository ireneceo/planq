// config/navMenus.ts — 이동 가능한 메뉴(페이지) 레지스트리
//
// #210 — "상단 탭 + 누르면 메뉴들 선택도 되게. 검색해도 메뉴명이 안 나와서 갈 방법이 없어."
//   통합 검색(GlobalSearchModal)이 데이터(업무·문서·파일…)만 검색하고 메뉴 자체는 결과에 없었다.
//   → 이 파일이 메뉴 목록의 단일 원천. 사이드바(MainLayout)와 같은 경로·같은 i18n 키·같은 역할 조건.
//   ⚠ 사이드바에 메뉴를 추가/삭제하면 이 파일도 같이 갱신할 것.
//
//   문구는 전부 i18n(layout ns) — 이 파일에는 사용자 노출 문자열을 두지 않는다.
//   검색 동의어도 언어별 콘텐츠라 locales 의 `nav.searchAliases.<key>`(쉼표 구분)에 둔다.

import type { MenuKey } from '../services/permissions';
import { attendanceOn } from '../utils/workspaceModules';
import { isNativeApp } from '../services/native';

// admin = 워크스페이스 관리자. roles 에 'admin' **또는** 'member' 가 있으면 보인다(멤버이면서 관리 권한, 0-E E-2).
export type NavRole = 'owner' | 'admin' | 'member' | 'client';
export type MenuLevels = Partial<Record<string, 'none' | 'read' | 'write'>> | null | undefined;

export type NavSection = 'main' | 'features' | 'personal' | 'manage' | 'settings' | 'account' | 'admin';

export interface NavMenuEntry {
  key: string;              // 고유 키 (검색 보조 매칭 + searchAliases 키)
  to: string;               // 라우트
  labelKey: string;         // layout 네임스페이스 i18n 키 (사이드바와 동일)
  section: NavSection;
  // 워크스페이스 역할 조건 — any 는 로그인만 하면 노출
  roles: NavRole[] | 'any';
  /** #449 — 다듬는 중인 메뉴. **여기 한 곳**에 적으면 사이드바·통합검색·그 페이지 머리 안내가 같이 붙는다
   *  (Irene 결정 2026-10-02: 아이콘이 아니라 글자 칩). 워크스페이스별이 아니라 제품 단위다. */
  maturity?: 'beta';
  /** 멤버 메뉴 권한 키(services/permissions MenuKey) — 그 사람의 수준이 'none' 이면 사이드바·검색·탭 + 에서 숨고,
   *  주소로 들어오면 «숨겨진 메뉴» 안내가 뜬다(0-E E-2). weekly_team 은 묶지 않는다(기본 none 이라 묶으면 전원에게서 사라진다). */
  permKey?: MenuKey;
  /** 워크스페이스 기능이 켜져 있어야 보이는 메뉴(2026-10-15 — 서버 services/modules 와 같은 값, /api/auth/me 의 modules).
   *  'payroll' 은 켜져 있고 **급여 관리자**(owner + 지정 담당자 — can_manage_payroll)일 때만 보인다. */
  /** 'payroll_self' = 기능이 켜져 있으면 누구나(본인 급여명세서) — 관리자 술어 없음 */
  /** 'attendance' = 근태·휴가 기능이 켜져 있을 때만(기본 켜짐 — utils/workspaceModules.attendanceOn) */
  module?: 'payroll' | 'payroll_self' | 'attendance' | 'account_security';
}

/** 섹션 헤더 i18n 키 (layout ns) */
export const SECTION_LABEL_KEY: Record<NavSection, string> = {
  main: 'nav.sectionMain',
  features: 'nav.sectionFeatures',
  personal: 'nav.sectionPersonal',
  manage: 'nav.sectionManage',
  settings: 'nav.settings',
  account: 'nav.myAccount',
  admin: 'nav.sectionAdmin',
};

// ── 워크스페이스 메뉴 (사이드바 일반 모드) ──
export const WORKSPACE_MENUS: NavMenuEntry[] = [
  // 고객이 보는 이 회사의 소개 페이지 «회사 소개»(D141) — 로그인 첫 화면. 고객에게만 보인다(직원의 공개 페이지 설정은 ws-public-page).
  { key: 'home', to: '/home', labelKey: 'nav.home', section: 'main', roles: ['client'] },
  { key: 'dashboard', to: '/dashboard', labelKey: 'nav.dashboard', section: 'main', roles: 'any' },
  { key: 'inbox', to: '/inbox', labelKey: 'nav.inbox', section: 'main', roles: 'any' },

  { key: 'talk', to: '/talk', labelKey: 'nav.talk', section: 'features', roles: ['owner', 'member', 'client'], permKey: 'qtalk' },
  { key: 'mail', to: '/mail', labelKey: 'nav.qmail', section: 'features', roles: ['owner', 'member'], permKey: 'qmail' },
  { key: 'sale', to: '/sale', labelKey: 'nav.qsale', section: 'features', roles: ['owner', 'member'], maturity: 'beta', permKey: 'qsale' },
  { key: 'task', to: '/tasks', labelKey: 'nav.task', section: 'features', roles: ['owner', 'member', 'client'], permKey: 'qtask' },
  { key: 'project', to: '/projects', labelKey: 'nav.project', section: 'features', roles: ['owner', 'member', 'client'] },
  { key: 'calendar', to: '/calendar', labelKey: 'nav.calendar', section: 'features', roles: ['owner', 'member', 'client'], permKey: 'qcalendar' },
  { key: 'note', to: '/notes', labelKey: 'nav.note', section: 'features', roles: ['owner', 'member'], permKey: 'qnote' },
  { key: 'docs', to: '/docs', labelKey: 'nav.docs', section: 'features', roles: ['owner', 'member'], permKey: 'qdocs' },
  { key: 'info', to: '/info', labelKey: 'nav.qinfo', section: 'features', roles: ['owner', 'member'], permKey: 'qinfo' },
  { key: 'files', to: '/files', labelKey: 'nav.file', section: 'features', roles: ['owner', 'member'], permKey: 'qfile' },
  { key: 'bill', to: '/bills', labelKey: 'nav.qbill', section: 'features', roles: ['owner', 'member', 'client'], permKey: 'qbill' },

  { key: 'personal-vault', to: '/personal-vault', labelKey: 'nav.personalVault', section: 'personal', roles: ['owner', 'member'] },
  // ★ 2026-09-17 (#414) — **새 소식·알림을 메뉴 표에 올린다.** Irene:
  //   *"스피커랑 알림을 좌측 상단 아이콘에서 전체보기를 열면 탭이 설정으로 떠. …
  //     아님 내문의, 피드백이랑 묶어서 4개 다 같은 메뉴 될 수 있지 않나"*
  //   여태 이 둘은 헤더 아이콘으로만 여는 화면이라 **표에 없었다** — 소속이 없으니 탭에서
  //   좌측 2뎁스도 안 열리고 이름도 기본값으로 떨어졌다.
  //   자리는 «설정» 이 아니라 **개인**이다: 알림·새 소식·내 문의는 워크스페이스 설정이 아니라
  //   **나에게 온 것**이고, 그 섹션에 이미 내 문의·피드백이 있다(Irene 의 두 번째 안).
  //   ★ 표에 올렸으니 EXTRA_PAGE_LABELS 에서는 뺀다 — 같은 값을 두 곳에 두면 갈라진다.
  // ★ 2026-09-21 (#423) — 위 두 줄(새 소식·알림)을 사이드바와 **같이** 뺐다. Irene: "개인 메뉴에서 새소식 알림 그냥 빼."
  //   헤더 아이콘으로만 연다. 탭 이름은 EXTRA_PAGE_LABELS 로 옮겼다(안 옮기면 탭이 «설정» 으로 떨어진다 — #414).
  { key: 'received-signatures', to: '/signatures/received', labelKey: 'nav.signatures', section: 'personal', roles: ['owner', 'member'] },
  { key: 'my-feedback', to: '/me/feedback', labelKey: 'nav.myFeedback', section: 'personal', roles: ['owner', 'member'] },
  // 0-E — 사이드바에 있는데 표에 없던 것(가드 navregistry 가 막는다)
  { key: 'attendance', to: '/attendance', labelKey: 'nav.attendance', section: 'personal', roles: ['owner', 'member'], module: 'attendance' },
  // ↑ 근태·휴가를 끄면 이 메뉴만 숨는다. 설정 › 근태 관리(ws-attendance-admin)는 남는다 — 맨 위 스위치가 켜는 문이다(급여 설정과 같은 모양).

  { key: 'stats-overview', to: '/stats/overview', labelKey: 'nav.statsOverview', section: 'manage', roles: ['owner', 'member'], permKey: 'insights' },
  { key: 'stats-tasks', to: '/stats/tasks', labelKey: 'nav.statsTaskTime', section: 'manage', roles: ['owner', 'member'], permKey: 'insights' },
  { key: 'stats-weekly', to: '/stats/weekly', labelKey: 'nav.statsWeekly', section: 'manage', roles: ['owner', 'member'], permKey: 'insights' },
  { key: 'stats-profit', to: '/stats/profit', labelKey: 'nav.statsProfit', section: 'manage', roles: ['owner', 'member'], permKey: 'insights' },
  { key: 'stats-team', to: '/stats/team', labelKey: 'nav.statsTeam', section: 'manage', roles: ['owner', 'member'], permKey: 'insights' },
  // 근태·휴가 통계(2026-12-13 · 설정 › 근태 관리의 «월 통계» 를 옮김, Fable 설계 판정) — 남의 근무시간이라 관리자(owner·admin)만.
  //   permKey 를 두지 않는다: 통계 읽기 권한(insights)을 받은 멤버에게 열면 권한 표면 확장이다. 서버도 isManager 로 막는다.
  { key: 'stats-attendance', to: '/stats/attendance', labelKey: 'nav.statsAttendance', section: 'manage', roles: ['owner', 'admin'], module: 'attendance' },
  { key: 'stats-finance', to: '/stats/finance', labelKey: 'nav.statsFinance', section: 'manage', roles: ['owner', 'member'], permKey: 'insights' },
  { key: 'stats-entry', to: '/stats/entry', labelKey: 'nav.statsEntry', section: 'manage', roles: ['owner', 'member'], permKey: 'insights' },
  { key: 'stats-reports', to: '/stats/reports', labelKey: 'nav.statsReports', section: 'manage', roles: ['owner', 'member'], permKey: 'insights' },

  { key: 'ws-settings', to: '/business/settings', labelKey: 'nav.workspaceSettings', section: 'settings', roles: ['owner', 'member'] },
  { key: 'ws-plan', to: '/business/settings/plan', labelKey: 'nav.plan', section: 'settings', roles: ['owner'] },
  { key: 'ws-attendance-admin', to: '/business/settings/attendance', labelKey: 'nav.attendanceAdmin', section: 'settings', roles: ['owner', 'admin'] },
  { key: 'ws-activity', to: '/business/settings/activity', labelKey: 'nav.activityLog', section: 'settings', roles: ['owner', 'admin'] },
  { key: 'ws-signatures', to: '/business/settings/signatures', labelKey: 'nav.signatureManage', section: 'settings', roles: ['owner', 'admin'] },
  { key: 'ws-work-env', to: '/business/settings/work-env', labelKey: 'nav.workEnv', section: 'settings', roles: ['owner', 'member'] },
  // 공개 페이지 — 고객에게 주는 우리 회사 페이지(2026-11-20 · 권한 탭 안 카드에서 이사). 멤버는 보기·주소 복사
  { key: 'ws-public-page', to: '/business/settings/public-page', labelKey: 'nav.publicPage', section: 'settings', roles: ['owner', 'member'] },
  { key: 'ws-permissions', to: '/business/settings/permissions', labelKey: 'nav.permissions', section: 'settings', roles: ['owner', 'member'] },
  // 관리자에게는 «자동 메일» 칸만 보인다 — 청구 설정(계좌·카드·세금)은 대표 고정 그대로(PERMISSION_MATRIX · 2027-01-01 Irene)
  { key: 'ws-billing', to: '/business/settings/billing', labelKey: 'nav.billing', section: 'settings', roles: ['owner', 'admin'] },
  { key: 'ws-org', to: '/business/org', labelKey: 'nav.org', section: 'settings', roles: ['owner'] },
  { key: 'ws-members', to: '/business/members', labelKey: 'nav.members', section: 'settings', roles: ['owner'] },
  // 급여·계약 — 메뉴 하나(2026-10-20 Irene «합쳐야 할 것 같은데 왜 나눠?»). 기능이 켜져 있으면 직원 누구나 —
  //   관리자(owner + 지정 담당자)에게는 회차·대상자·항목·내 명세서 탭, 그 밖의 직원에게는 내 명세서만(화면이 가르고 서버가 다시 거른다).
  { key: 'payroll', to: '/payroll', labelKey: 'nav.payroll', section: 'personal', roles: ['owner', 'admin', 'member'], module: 'payroll_self' },
  // 급여 설정 — 기능 켜기·끄기 · 급여 담당자 지정. 대표의 결정이라 owner 만(docs/PAYROLL_DESIGN.md §2.1). 기능이 꺼져 있어도 보인다(켜는 문)
  { key: 'ws-payroll', to: '/business/settings/payroll', labelKey: 'nav.payrollSettings', section: 'settings', roles: ['owner'] },
  // (2026-10-16) 'ws-clients'(설정 > 고객) 는 없앴다 — 고객 관리는 Q sale > 고객 탭 하나다(docs/CLIENT_SCREENS_MERGE_DESIGN.md)
  // Cue — 멤버에게는 «Cue 가 알아서 하는 일» 과 본인 «내 Cue 기억» 만 그린다(2026-12-25 · docs/CUE_UNIFY_DESIGN.md 5-5). 나머지 칸은 화면이 대표에게만 그린다
  { key: 'ws-cue', to: '/business/settings/cue', labelKey: 'nav.cue', section: 'settings', roles: ['owner', 'member'] },
  // 회사 메일함 — Q mail 메뉴 «없음» 이면 설정도 없다(D71 · rules/qmail.md ⑭). 개인 메일(me-mail-accounts)은 주인 것이라 permKey 를 달지 않는다
  { key: 'ws-company-mail', to: '/business/settings/mail-accounts', labelKey: 'nav.companyMail', section: 'settings', roles: ['owner', 'member'], permKey: 'qmail' },
  { key: 'ws-email', to: '/business/settings/email', labelKey: 'nav.email', section: 'settings', roles: ['owner'] },
  { key: 'ws-storage', to: '/business/settings/storage', labelKey: 'nav.storage', section: 'settings', roles: ['owner'] },
  { key: 'ws-backup', to: '/business/settings/data-export', labelKey: 'nav.wsBackup', section: 'settings', roles: ['owner'] },

  { key: 'me-profile', to: '/profile', labelKey: 'user.profile', section: 'account', roles: 'any' },
  // 내 명함 — 계정 것(워크스페이스 데이터 아님, docs/BUSINESS_CARD_DESIGN.md). 고객 계정은 «내 계정» 칸 자체가 좁아 owner/member 만.
  // 보안 — 켜진 사람만(서버 services/accountSecurityFlag · docs/ACCOUNT_SECURITY_DESIGN.md)
  { key: 'me-security', to: '/profile/security', labelKey: 'nav.mySecurity', section: 'account', roles: 'any', module: 'account_security' },
  { key: 'me-cards', to: '/me/cards', labelKey: 'nav.myCards', section: 'account', roles: ['owner', 'member'] },
  { key: 'me-integrations', to: '/profile/integrations', labelKey: 'nav.myIntegrations', section: 'account', roles: ['owner', 'member'] },
  { key: 'me-mail-accounts', to: '/business/settings/mail-accounts?scope=personal', labelKey: 'nav.myMailAccounts', section: 'account', roles: ['owner', 'member'] },
  { key: 'me-work-env', to: '/me/work-settings', labelKey: 'nav.myWorkEnv', section: 'account', roles: ['owner', 'member'] },
  { key: 'me-notifications', to: '/business/settings/notifications', labelKey: 'nav.myNotifications', section: 'account', roles: 'any' },
  { key: 'me-data', to: '/business/settings/data-export?scope=personal', labelKey: 'nav.myData', section: 'account', roles: ['owner', 'member'] },
];

// ── 플랫폼 관리 메뉴 (사이드바 /admin 모드) ──
export const ADMIN_MENUS: NavMenuEntry[] = [
  // 순서 = 사이드바 순서 (2026-10-08 정리 — 확인 필요 · 고객 응대 · 결제·구독 · 사용자 · 콘텐츠 · 모니터링 · 설정)
  { key: 'admin-dashboard', to: '/admin/dashboard', labelKey: 'nav.dashboard', section: 'admin', roles: 'any' },
  { key: 'admin-inbox', to: '/admin/inbox', labelKey: 'nav.inbox', section: 'admin', roles: 'any' },
  // AI 사용량(2026-12-05) — 워크스페이스·사용자별 실비. Irene «좌측 메뉴 상단 즈음»
  // 사용 통계(2026-12-14) — 워크스페이스·멤버 접속·메뉴·흐름·AI 몫. docs/ADMIN_USAGE_ANALYTICS_DESIGN.md
  { key: 'admin-usage-stats', to: '/admin/usage-stats', labelKey: 'nav.usageStats', section: 'admin', roles: 'any' },
  { key: 'admin-ai-usage', to: '/admin/ai-usage', labelKey: 'nav.aiUsage', section: 'admin', roles: 'any' },
  { key: 'admin-inquiries', to: '/admin/inquiries', labelKey: 'nav.inquiries', section: 'admin', roles: 'any' },
  { key: 'admin-feedback', to: '/admin/feedback', labelKey: 'nav.feedback', section: 'admin', roles: 'any' },
  { key: 'admin-support', to: '/admin/support', labelKey: 'nav.support', section: 'admin', roles: 'any' },
  { key: 'admin-followup', to: '/admin/followup', labelKey: 'nav.followup', section: 'admin', roles: 'any' },
  // 공개 페이지 심사(2026-11-20) — «회사 찾기» 첫 공개 승인·돌려보내기·내리기·전체 끄기
  { key: 'admin-public-pages', to: '/admin/public-pages', labelKey: 'nav.publicPages', section: 'admin', roles: 'any' },
  { key: 'admin-subscriptions', to: '/admin/subscriptions', labelKey: 'nav.subscriptions', section: 'admin', roles: 'any' },
  { key: 'admin-payments', to: '/admin/payments', labelKey: 'nav.payments', section: 'admin', roles: 'any' },
  // 추천(리퍼럴) 관리(2026-12-08) — 보류 건 승인·무효
  { key: 'admin-referrals', to: '/admin/referrals', labelKey: 'nav.referrals', section: 'admin', roles: 'any' },
  // 가입 설문 결과(2026-12-15) — 어떻게 알고 왔나·가장 불편한 것·첫 결제 할인 사용
  { key: 'admin-signup-surveys', to: '/admin/signup-surveys', labelKey: 'nav.signupSurveys', section: 'admin', roles: 'any' },
  { key: 'admin-users', to: '/admin/users', labelKey: 'nav.users', section: 'admin', roles: 'any' },
  { key: 'admin-businesses', to: '/admin/businesses', labelKey: 'nav.businesses', section: 'admin', roles: 'any' },
  { key: 'admin-wiki', to: '/admin/guide', labelKey: 'nav.wiki', section: 'admin', roles: 'any' },
  // ★ 사이드바(MainLayout)에는 있는데 이 표에 없었다 — 표가 단일 원천이므로 빠지면
  //   탭 이름도 `+` 검색 목록도 같이 빠진다(2026-09-17 전수 검사로 발견).
  { key: 'admin-updates', to: '/admin/updates', labelKey: 'nav.updates', section: 'admin', roles: 'any' },
  { key: 'admin-social', to: '/admin/social', labelKey: 'nav.social', section: 'admin', roles: 'any' },
  { key: 'admin-videos', to: '/admin/videos', labelKey: 'nav.videos', section: 'admin', roles: 'any' },
  { key: 'admin-dev-status', to: '/admin/dev-status', labelKey: 'nav.devStatus', section: 'admin', roles: 'any' },
  { key: 'admin-landing-visits', to: '/admin/landing-visits', labelKey: 'nav.landingVisits', section: 'admin', roles: 'any' },
  { key: 'admin-cue-questions', to: '/admin/cue-questions', labelKey: 'nav.cueQuestions', section: 'admin', roles: 'any' },
  { key: 'admin-email-logs', to: '/admin/email-logs', labelKey: 'nav.emailLogs', section: 'admin', roles: 'any' },
  { key: 'admin-push-logs', to: '/admin/push-logs', labelKey: 'nav.pushLogs', section: 'admin', roles: 'any' },
  { key: 'admin-audit-logs', to: '/admin/audit-logs', labelKey: 'nav.adminAuditLogs', section: 'admin', roles: 'any' },
  { key: 'admin-platform-settings', to: '/admin/platform-settings', labelKey: 'nav.platformSettings', section: 'admin', roles: 'any' },
  { key: 'admin-billing-settings', to: '/admin/billing-settings', labelKey: 'nav.billingSettings', section: 'admin', roles: 'any' },
  { key: 'admin-notifications', to: '/admin/notifications', labelKey: 'nav.adminNotifications', section: 'admin', roles: 'any' },
];

/**
 * 현재 사용자가 볼 수 있는 메뉴 — 사이드바와 동일한 역할 조건.
 *
 * ★ `scope` 는 **선택이 아니라 격리선**이다. 예전엔 인자가 없어서 platform_admin 이면
 *   *어디에 있든* 워크스페이스 메뉴 + 관리자 메뉴를 합쳐서 돌려줬다. 그래서 관리자 화면의
 *   탭 `+` 목록에 Q Talk·확인 필요 같은 워크스페이스 메뉴가 섞여 나왔고, 그걸 누르면
 *   `tabStore.newTab` → `ensureScopeFor` 가 **말없이 범위를 워크스페이스로 갈아끼워**
 *   직전 워크스페이스의 탭 목록이 통째로 되살아났다.
 *   Irene 2026-09-10: *"탭을 열면 다른 워크스페이스 탭이 열려."* — 그 문이 여기다.
 *   생략하면 종전대로(둘 다) 이므로, 부르는 쪽은 **자기가 어느 범위인지 반드시 넘긴다.**
 */
export function visibleNavMenus(opts: {
  businessRole?: string | null;
  isPlatformAdmin?: boolean;
  /** 'admin' = 플랫폼 관리자 범위(관리자 메뉴만) · 'workspace' = 워크스페이스 범위(워크스페이스 메뉴만) */
  scope?: 'admin' | 'workspace';
  /** 멤버 메뉴 권한(GET /api/auth/me 의 menu_levels). 'none' 인 permKey 메뉴는 뺀다 (0-E E-2) */
  menuLevels?: MenuLevels;
  /** 워크스페이스 기능(GET /api/auth/me 의 modules) — module 이 달린 메뉴는 켜져 있을 때만 */
  modules?: { payroll?: boolean; attendance?: boolean } | null;
  /** 급여 관리자(GET /api/auth/me 의 can_manage_payroll) */
  canManagePayroll?: boolean;
  /** «보안» 이 켜진 사람(GET /api/auth/me 의 account_security) */
  accountSecurity?: boolean;
}): NavMenuEntry[] {
  // #424 — 워크스페이스 admin 은 멤버 메뉴를 그대로 본다 + roles 에 'admin' 이 명시된 관리 메뉴도 본다.
  const role = (opts.businessRole || null) as NavRole | null;
  const ws = WORKSPACE_MENUS.filter((m) => {
    if (m.permKey && opts.menuLevels && opts.menuLevels[m.permKey] === 'none') return false;
    if (m.module === 'payroll' && !(opts.modules?.payroll && opts.canManagePayroll)) return false;
    if (m.module === 'payroll_self' && !opts.modules?.payroll) return false;
    if (m.module === 'account_security' && !opts.accountSecurity) return false;
    if (m.module === 'attendance' && !attendanceOn(opts.modules)) return false;
    // App Store 3.1.3(f) — 앱 안에서는 «구독 플랜» 메뉴를 두지 않는다(2026-11-29 Fable 판정 가). 직접 주소는 App.tsx 가 돌려보낸다
    if (m.key === 'ws-plan' && isNativeApp()) return false;
    if (m.roles === 'any') return true;
    if (!role) return false;
    const roles = m.roles as NavRole[];
    return roles.includes(role) || (role === 'admin' && roles.includes('member'));
  });
  if (opts.scope === 'admin') return opts.isPlatformAdmin ? ADMIN_MENUS : [];
  if (opts.scope === 'workspace') return ws;
  return opts.isPlatformAdmin ? [...ws, ...ADMIN_MENUS] : ws;
}

/**
 * 관리자 경로 → 사이드바와 **같은** i18n 라벨 키. 탭 제목이 여기서 온다.
 *
 * ★ 화면마다 `useTabTitle` 을 부르게 하지 않는다 — 관리자 화면 15개 중 하나만 빠뜨려도
 *   그 탭만 조용히 "설정" 으로 떨어진다(기본값으로 떨어지는 것이 곧 버그다).
 *   표가 이미 단일 원천이니 표를 읽는다. 메뉴를 추가하면 탭 이름도 자동으로 따라온다.
 * 접두어가 가장 긴 항목을 고른다 — `/admin/guide/123` 같은 하위 경로도 부모 라벨을 받는다.
 */

/**
 * 메뉴 표에 **없는데** 탭으로 열리는 화면들. 여기 없으면 탭 이름이 기본값으로 떨어진다.
 * (사이드바 메뉴가 아니라 헤더 아이콘·딥링크로만 여는 화면들이다.)
 */
const EXTRA_PAGE_LABELS: Array<[string, string]> = [
  ['/todo', 'nav.inbox'],
  ['/settings', 'nav.settings'],
  ['/profile', 'user.profile'],
  ['/knowledge', 'nav.qinfo'],
  ['/guide', 'nav.helpCenter'],
  ['/billing', 'nav.billing'],
  ['/records', 'nav.records'],
  ['/personal-vault', 'nav.personalVault'],
  ['/me/feedback', 'nav.myFeedback'],
  ['/me/payslips', 'nav.payroll'],
  ['/whats-new', 'nav.whatsNew'],
  ['/notifications', 'nav.notifications'],
  ['/me/work-settings', 'nav.myWorkEnv'],
  ['/import/notion', 'nav.notionImport'],
  ['/signatures/received', 'nav.signatures'],
  ['/access-requests', 'nav.accessRequests'],
  ['/signatures/sent', 'nav.signatures'],
  // 인덱스 경로 — 하위로 리다이렉트되지만 탭은 이 경로로 먼저 만들어진다(짧은 순간 "설정" 이 보인다).
  ['/stats', 'nav.statsOverview'],
  ['/admin', 'nav.sectionAdmin'],
  ['/', 'nav.dashboard'],
];

/** 경로 판정 한 벌 — 탭 이름(navLabelKeyForPath)과 메뉴 아이콘(menuKeyForPath)이 같이 쓴다. 가장 잘 맞는 항목 하나. */
function bestPathMatch<T>(path: string, entries: Array<[string, T]>): T | null {
  const [rawPath, rawQuery = ''] = (path || '').split('?');
  const p = rawPath.replace(/\/+$/, '') || '/';
  const here = new URLSearchParams(rawQuery);
  // ★ 메뉴 주소에 붙은 쿼리(`?scope=personal`)도 판정에 쓴다 (2026-12-02, Irene «내 메일 계정을 가면 탭에 회사메일함이라고 나와»).
  //   여태 쿼리를 버리고 경로만 견줘서 «내 메일 계정»(…/mail-accounts?scope=personal)과 «회사 메일함»(…/mail-accounts)이
  //   같은 길이로 비겼고, 표에서 먼저 나온 «회사 메일함» 이 이겼다(«내 데이터» → «워크스페이스 백업» 도 같은 모양).
  //   쿼리가 붙은 메뉴는 그 값이 다 맞을 때만 후보가 되고, 맞으면 같은 경로의 쿼리 없는 메뉴보다 앞선다.
  let best: { len: number; q: number; value: T } | null = null;
  for (const [to, value] of entries) {
    const [base, q = ''] = to.split('?');
    if (!(p === base || p.startsWith(`${base}/`))) continue;
    const want = [...new URLSearchParams(q)];
    if (want.some(([k, v]) => here.get(k) !== v)) continue;
    if (!best || base.length > best.len || (base.length === best.len && want.length > best.q)) best = { len: base.length, q: want.length, value };
  }
  return best ? best.value : null;
}

/**
 * **모든** 경로 → 탭 이름 i18n 키. 관리자·워크스페이스 메뉴 표와 위 보충표를 한 번에 읽는다.
 *
 * ★ 왜 표인가 — 화면마다 `useTabTitle` 을 부르게 하면 **하나만 빠뜨려도 그 탭만** 조용히
 *   기본값으로 떨어진다. 2026-09-10 에 `/admin` 만 이 방식으로 고쳤는데 나머지 30여 경로는
 *   그대로 남아서 Irene 이 다시 신고했다 — *"전체보기를 열면 탭이 설정으로 떠"*(#414).
 *   기본값으로 떨어지는 것이 곧 버그다(상태값 규약과 같은 계열).
 * 접두어가 가장 긴 항목을 고른다.
 */
export function navLabelKeyForPath(path: string): string | null {
  return bestPathMatch(path, [
    ...ADMIN_MENUS.map((m): [string, string] => [m.to, m.labelKey]),
    ...WORKSPACE_MENUS.map((m): [string, string] => [m.to, m.labelKey]),
    ...EXTRA_PAGE_LABELS,
  ]);
}

/** 사이드바에서 다른 메뉴에 속하는 주소(옛 주소·메뉴 한 칸을 같이 쓰는 화면) → 그 메뉴 key */
const MENU_ALIASES: Array<[string, string]> = [
  ['/todo', 'inbox'],
  ['/knowledge', 'info'],
  ['/billing', 'bill'],
  ['/records', 'docs'],
  ['/signatures/sent', 'received-signatures'],
  ['/me/payslips', 'payroll'],
  ['/stats', 'stats-overview'],
  ['/settings', 'ws-settings'],
  ['/notifications', 'me-notifications'],
];

/** 경로 → 그 화면이 속한 워크스페이스 메뉴의 key(쿼리까지 봐서 «회사 메일함»/«내 메일 계정» 을 가른다). 메뉴 밖이면 null */
export function menuKeyForPath(path: string): string | null {
  return bestPathMatch(path, [...WORKSPACE_MENUS.map((m): [string, string] => [m.to, m.key]), ...MENU_ALIASES]);
}

export function adminLabelKeyForPath(path: string): string | null {
  const p = (path || '').split('?')[0].replace(/\/+$/, '') || '/';
  let best: NavMenuEntry | null = null;
  for (const m of ADMIN_MENUS) {
    if (p === m.to || p.startsWith(`${m.to}/`)) {
      if (!best || m.to.length > best.to.length) best = m;
    }
  }
  return best ? best.labelKey : null;
}

/** 이 경로가 베타 메뉴(또는 그 하위)인가 — 사이드바·검색·페이지 안내가 같은 표를 읽는다(#449). */
export function isBetaPath(path: string): boolean {
  const p = String(path || '').split('?')[0];
  return WORKSPACE_MENUS.some((m) => m.maturity === 'beta' && (p === m.to || p.startsWith(`${m.to}/`)));
}

/**
 * 경로 → 그 메뉴의 권한 키(MenuKey). navLabelKeyForPath 와 같은 «가장 긴 접두어» 규칙 (0-E E-2).
 *   주소로 바로 들어온 경우 본문 게이트가 쓴다 — 사이드바에서만 숨기면 주소창으로는 그대로 열린다.
 *   쿼리까지 넘긴다 — «회사 메일함»(권한 있음)과 «내 메일 계정»(?scope=personal · 권한 없음)이 같은 경로다.
 */
export function permKeyForPath(path: string): MenuKey | null {
  return bestPathMatch(path, WORKSPACE_MENUS.map((m): [string, MenuKey | null] => [m.to, m.permKey ?? null]));
}

/** 다른 설정 화면의 «메일 계정» 링크가 갈 곳 — Q mail 메뉴 «없음» 이면 회사 메일함이 닫혀 있으니 내 메일 계정으로 */
export function mailAccountsLink(menuLevels?: MenuLevels): string {
  const key = menuLevels?.qmail === 'none' ? 'me-mail-accounts' : 'ws-company-mail';
  return WORKSPACE_MENUS.find((m) => m.key === key)!.to;
}

/** 경로가 속한 워크스페이스 메뉴(가장 긴 접두어). 메뉴 밖 경로면 null */
function workspaceMenuForPath(path: string): NavMenuEntry | null {
  const p = (path || '').split('?')[0].replace(/\/+$/, '') || '/';
  let best: NavMenuEntry | null = null;
  for (const m of WORKSPACE_MENUS) {
    const base = m.to.split('?')[0];
    if (p === base || p.startsWith(`${base}/`)) {
      if (!best || base.length > best.to.split('?')[0].length) best = m;
    }
  }
  return best;
}

/** 경로가 속한 워크스페이스 메뉴의 첫 화면(`to`). 메뉴 밖이면 null — 권한은 보지 않는다(전환 전 후보용) */
export function workspaceMenuHome(path: string): string | null {
  const m = workspaceMenuForPath(path);
  return m ? m.to : null;
}

/** 이 경로가 워크스페이스 메뉴 화면인가 — «워크스페이스별 마지막 화면» 기록 대상(utils/workspaceLastPath) */
export function isWorkspaceMenuPath(path: string): boolean {
  return workspaceMenuForPath(path) !== null;
}

/**
 * 워크스페이스를 바꿀 때 착지할 주소.
 * ① **그 워크스페이스에서 마지막에 보던 화면**(2026-11-26, Irene «왜 이전 워크스페이스에서 있던 메뉴로 맞춰서
 *    새 워크스페이스로 가는 거야? 각각 워크스페이스에서 보던 마지막 메뉴에 들어가 있는 상태로 이동해야지») —
 *    `remembered` 는 그 워크스페이스 자기 경로라(항목 id·쿼리 포함) 범위가 섞이지 않는다(.claude/rules/workspace.md 5 는
 *    «앞 워크스페이스 경로를 싣지 않는다» 이고, 이것은 새 워크스페이스 자기 것). 그 메뉴가 지금은 안 보이면 버린다.
 * ② 기억이 없으면(처음 들어가는 워크스페이스·다른 기기) 종전(2026-11-18): **보던 메뉴의 첫 화면** — 항목 id·쿼리는
 *    앞 워크스페이스의 것이라 싣지 않는다.
 * ③ 그 메뉴도 안 보이면(역할·메뉴 권한 none·기능 꺼짐) `fallback`(/talk).
 *   판정은 사이드바와 같은 `visibleNavMenus` 를 쓴다 — 술어를 두 벌로 만들지 않는다.
 */
export function workspaceSwitchLanding(currentPath: string, target: {
  businessRole?: string | null;
  menuLevels?: MenuLevels;
  modules?: { payroll?: boolean; attendance?: boolean } | null;
  canManagePayroll?: boolean;
  accountSecurity?: boolean;
}, fallback = '/talk', remembered?: string | null): string {
  const visible = visibleNavMenus({ ...target, scope: 'workspace' });
  const isVisible = (m: NavMenuEntry | null) => !!m && visible.some((v) => v.key === m.key);
  if (remembered && remembered.startsWith('/') && !remembered.startsWith('//')) {
    if (isVisible(workspaceMenuForPath(remembered))) return remembered;
  }
  const best = workspaceMenuForPath(currentPath);
  return isVisible(best) ? (best as NavMenuEntry).to : fallback;
}

/**
 * 사이드바 메뉴 줄의 «무엇을 하는 곳인지» 설명 (2026-12-05, Irene «좌측 메뉴에 마우스 오버하면 … 실제 메뉴의 역할과 목적을 보이게»).
 *   문구는 layout 네임스페이스 `nav.desc.<메뉴 key>`(설명 한 줄) · `nav.role.<메뉴 key>`(제품 이름 메뉴만 — «상담 관리» 같은 짧은 뜻).
 *   메뉴 key 를 정본으로 쓰므로 표에 메뉴를 더하면 설명 키도 같이 생긴다 — 빠뜨리면 가드 navregistry 가 막는다.
 *   사이드바 링크는 메뉴의 첫 화면(`to`)과 똑같은 주소라 **정확히 같은 것만** 짝짓는다(하위 경로 X — 관리 화면 링크가 엉뚱한 설명을 받지 않게).
 */
export function sidebarMenuDescKeys(to: string): { descKey: string; roleKey: string } | null {
  const m = WORKSPACE_MENUS.find((x) => x.to === to);
  return m ? { descKey: `nav.desc.${m.key}`, roleKey: `nav.role.${m.key}` } : null;
}
