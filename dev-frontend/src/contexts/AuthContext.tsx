import { noteClientScope } from '../services/clientScope';
import { SecondFactorNeeded, secondFactorToken } from '../utils/secondFactor';
import { resolveStepUp, stepUpCancelled, type StepUpStage } from '../utils/stepUp';
import { holdForFirstScreen } from '../utils/firstScreen';
import { signalLimitReached, MEMBER_CAP_HEADER } from '../utils/limitSignal';
import { confirmLeaveAsync } from '../services/recordingGuard';
import type { NavPrefs } from '../config/navPrefs';
import type { NavFavorites } from '../config/navFavorites';
import { purgeRecentOf } from '../stores/recentVisits';
import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import type { ReactNode } from 'react';
import i18n from '../i18n';
import { publicPathLang } from '../utils/englishPath';
import { rememberLanguage } from '../utils/langPreference';
import { detectClientKind, isNativeApp } from '../services/native';
import { setDatePrefs, type DateFormatPref, type TimeFormatPref, type WeekStartPref } from '../utils/dateFormat';
import { clearPageCache } from '../lib/pageCache';
import {
  getPinnedWorkspace, clearPinnedWorkspace, getTabPinnedWorkspace, clearTabPin,
  resolveViewScope, reconcileDeviceWorkspace, readDeviceWorkspace, writeDeviceWorkspace, clearDeviceWorkspace, readDeviceWorkspaceMap,
  type ViewScope,
} from '../utils/popout';
import {
  purgeDraftsNotOwnedBy, purgeDraftsOf, setDraftOwner, sweepExpiredDrafts, setDraftsSuppressed, listLeaveBlockers,
  DRAFT_OWNER_KEY,
} from '../services/draftStore';
import { markSwitching, clearSwitching, broadcastWorkspaceSwitch } from '../services/workspaceSync';
import { flushPendingSaves, LOGOUT_BLOCKED_EVENT } from '../services/pendingSaves';
import { setCurrentAccountId, getCurrentAccountId, knownDeviceAccountIds, rebootForAccount, broadcastAccountSwitch } from '../services/accounts';

// ⑥ 멀티탭 P1 선행(Fable BLOCKER #1) — AuthProvider 는 라우터 조상 위에 놓이므로 react-router 훅을
//   쓰면 안 된다(트리 스왑 후 첫 렌더 크래시). 세션 종료(로그아웃·토큰만료) 이동은 window.location 로.
//   풀 이동이 오히려 메모리 상태를 깨끗이 비워 안전. 현재 단일탭에서도 동작 동일(무회귀).
// next — 로그인 뒤 돌아올 곳(초대 화면의 «다른 계정으로 로그인»). 같은 출처 경로만 받는다.
// 다른 기기에서 이 기기를 로그아웃했다(보안 화면) — 로그인 화면이 까닭을 말한다
let cutFromOtherDevice = false;
const goLogin = (next?: string) => {
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '';
  if (safeNext) { window.location.assign(`/login?redirect=${encodeURIComponent(safeNext)}`); return; }
  if (window.location.pathname !== '/login') window.location.assign(cutFromOtherDevice ? '/login?oauth_error=device_revoked' : '/login');
};

export type UserRole = 'platform_admin' | 'business_owner' | 'business_member' | 'client';

export type LanguageSkillLevel = 1 | 2 | 3 | 4 | 5 | 6;
export interface LanguageLevelBlock {
  reading?: LanguageSkillLevel;
  speaking?: LanguageSkillLevel;
  listening?: LanguageSkillLevel;
  writing?: LanguageSkillLevel;
}
export type LanguageLevels = Record<string, LanguageLevelBlock>;
export type ExpertiseLevel = 'layman' | 'practitioner' | 'expert';
export type AnswerLength = 'short' | 'medium' | 'long';

export interface WorkspaceMembership {
  business_id: number;
  brand_name: string;
  brand_logo_url?: string | null;
  slug: string;
  plan: string;
  role: 'owner' | 'member' | 'client' | 'ai';
  is_active: boolean;
}

export interface User {
  id: string;
  email: string;
  username?: string | null;
  name: string;
  // 다국어 이름 (사이클 F) — viewer 의 i18n 언어 기준으로 displayName 헬퍼가 표시 이름 결정
  name_localized?: Record<string, string> | null;
  // 워크스페이스 컨텍스트 표시명 (현재 active business 의 BusinessMember.name 또는 Client.name)
  // 계정 (name) vs 워크스페이스 (display_name) 분리. 사이드바·헤더·UserChip 모두 워크스페이스 표시명 우선.
  display_name?: string | null;
  display_name_localized?: Record<string, string> | null;
  // 프로필 사진 — `/api/users/:id/avatar?v=…`(인증 필요) 또는 외부 URL(구글 등). 없으면 null
  avatar_url?: string | null;
  platform_role: string;
  business_id?: number | null;
  business_name?: string | null;
  business_role?: string | null;
  // 메뉴 권한(0-E E-2) — 현재 워크스페이스에서 내 메뉴별 수준. owner/admin 은 전부 'write', 고객·없음은 null.
  menu_levels?: Record<string, 'none' | 'read' | 'write'> | null;
  // 워크스페이스 기능 켜기/끄기(서버 services/modules — 메뉴가 서버 가드와 같은 값을 본다) + 급여 관리자 여부
  modules?: { payroll: boolean; attendance?: boolean; doc_billing_terms?: boolean } | null;
  /** Cue 에이전트(내 PC) — 켜진 워크스페이스의 직원에게만 서버가 true 를 싣는다. 꺼지면 키 자체가 없다(4단계 B1). */
  cue_agent?: boolean;
  account_security?: boolean;   // «보안» 메뉴·본인 확인이 켜진 사람 — 서버 services/twoFactor.manages
  /** 지금 워크스페이스에서 출퇴근을 기록하는가 — false = 대표·관리자가 «출퇴근 안 함» 으로 정함(utils/workspaceModules.attendanceTrackedHere) */
  attendance_tracked?: boolean;
  setup_prompt?: 'pending' | 'done' | 'skipped' | null;
  first_request?: 'pending' | 'done' | 'skipped' | null;
  can_manage_payroll?: boolean;
  /** 받을 수 있는 데스크탑 앱 세션이 살아 있다 — 브라우저 «데스크탑 앱에서 열기» 띠(utils/desktopHandoff · 서버 getUserWithBusiness 가 싣는다) */
  desktop_open_links?: boolean;
  // 고정 창(브라우저 탭 고정·메일 팝아웃)이면 true — business_id 는 이 창 범위, canonical_business_id 는 정본
  view_pinned?: boolean;
  canonical_business_id?: number | null;
  // 사이드바 «메뉴 편집» — 이 워크스페이스에서 내가 고른 순서·숨김(서버 services/navPrefs). null = 기본 그대로
  nav_prefs?: NavPrefs | null;
  // 표 열 설정(순서·폭·숨김) — 사람 × 워크스페이스(서버 services/tablePrefs). null = 전부 기본
  table_prefs?: { v: 1; tables: Record<string, unknown> } | null;
  // 사이드바 «빠른 이동» 즐겨찾기 — 사람 × 워크스페이스(서버 services/navFavorites). 고객은 늘 null
  nav_favorites?: NavFavorites | null;
  workspaces?: WorkspaceMembership[];
  language?: string | null;
  // Q note 답변 생성용 프로필
  bio?: string | null;
  expertise?: string | null;
  organization?: string | null;
  job_title?: string | null;
  language_levels?: LanguageLevels | null;
  expertise_level?: ExpertiseLevel | null;
  answer_style_default?: string | null;
  answer_length_default?: AnswerLength | null;
  // 타임존 (개인)
  timezone?: string | null;
  reference_timezones?: string[] | null;
  // active workspace 의 타임존 (표시 전용 — 워크스페이스 수정 API 로만 변경)
  workspace_timezone?: string | null;
  workspace_reference_timezones?: string[] | null;
  // 날짜·시간 표시 형식 — null = 화면 언어별 자동 (utils/dateFormat.ts 가 정본)
  date_format?: DateFormatPref | null;
  time_format?: TimeFormatPref | null;
  week_start?: WeekStartPref | null;
  // 약관 동의 시점·버전 (재동의 모달 트리거용)
  terms_accepted_at?: string | null;
  terms_version?: string | null;
  privacy_accepted_at?: string | null;
  privacy_version?: string | null;
  // 이메일 인증 시각
  email_verified_at?: string | null;
  // 플랫폼 정보 (announcement + 현재 약관 버전) — /me 응답이 같이 줌
  platform?: {
    announcement_text: string | null;
    announcement_text_en?: string | null;
    announcement_dismissible: boolean;
    announcement_severity: 'info' | 'warn' | 'critical';
    current_terms_version: string;
    current_privacy_version: string;
    // 처리방침 개정 공지(ChatGPT 광고 측정 픽셀) 시행일 'YYYY-MM-DD' — 공지 시작 + 7일(서버 services/openaiPixel). 없으면 null.
    privacy_openai_effective?: string | null;
  } | null;
}

/** 로그인이 열렸을 때 서버가 주는 것 */
export interface SignInData { token: string; user: Record<string, unknown>; next?: string | null }

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string, remember?: boolean) => Promise<boolean>;
  // 이메일 6자리 코드 로그인(docs/EMAIL_CODE_LOGIN_DESIGN.md) — 실패는 한 가지(false)
  loginWithCode: (challenge: string, code: string, remember?: boolean) => Promise<boolean>;
  completeSignIn: (data: SignInData) => Promise<void>;
  register: (name: string, email: string, password: string, businessName: string, opts?: { terms_accepted?: boolean; privacy_accepted?: boolean; invite_token?: string; plan_code?: string }) => Promise<boolean>;
  /** flush:false — 계정 삭제 뒤처럼 대기 중인 자동저장을 보내면 안 되는 경우(확인도 건너뛴다)
   *  discardUnsaved — 로그아웃 확인창에서 "버리고 로그아웃" 을 고른 경우 */
  logout: (opts?: { flush?: boolean; discardUnsaved?: boolean; next?: string; all?: boolean }) => Promise<void>;
  updateUser: (userData: Partial<User>) => void;
  refreshUser: () => Promise<void>;
  hasRole: (...roles: string[]) => boolean;
  /** onSwitched — 전환이 끝난 새 사용자 상태(역할·메뉴 권한·기능)를 받는다. 착지 주소를 새 워크스페이스 기준으로 고를 때 쓴다 */
  switchWorkspace: (businessId: number, onSwitched?: (u: User) => void) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

// Access token은 메모리에만 저장 (XSS 안전)
let accessToken: string | null = null;

// 클라이언트 종류 감지는 services/native.ts 단일 원천 (세션 만드는 곳이 여러 곳이라 사본 금지).

export const getAccessToken = () => accessToken;

// 사칭 중인가 — 액세스 토큰의 `impersonator` 클레임(서명 검증은 서버 몫, 여기선 판정만) 또는 사칭 대기 표식.
//   초안 장치(hooks/useDraftText)가 사칭 창에서 대상 사용자 이름으로 관리자 브라우저에 글을 남기지 않게 한다.
export function isImpersonatingNow(): boolean {
  try { if (window.sessionStorage.getItem('impersonate_pending')) return true; } catch { /* noop */ }
  const tk = accessToken;
  if (!tk) return false;
  try {
    const part = tk.split('.')[1];
    if (!part) return false;
    const json = decodeURIComponent(atob(part.replace(/-/g, '+').replace(/_/g, '/')).split('')
      .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''));
    return !!JSON.parse(json)?.impersonator;
  } catch { return false; }
}

// 이 창이 믿는 워크스페이스 — 모든 인증 요청에 `X-Workspace-Id` 로 싣는다 (WORKSPACE_SCOPE_DESIGN C2).
//   ★ apiFetch 는 모듈 함수라 React 상태를 못 읽는다 → accessToken 처럼 **모듈 변수로 미러**한다.
//   값을 바꾸는 곳은 AuthProvider 의 setUser **한 곳**(모든 user 갱신이 그곳을 지난다). 효과(useEffect)로
//   맞추면 자식 화면의 첫 요청이 부모 effect 보다 먼저 나가 헤더 없이 간다(React effect 는 자식부터 돈다).
let requestWorkspaceId: number | null = null;
export const getRequestWorkspaceId = () => requestWorkspaceId;
// 이 창의 워크스페이스를 «이 창은 여기» 라고 밝힌다 — X-Workspace-Pinned: 1 을 같이 싣는다(워크스페이스가 있으면 언제나).
//   워크스페이스는 기기마다 따로다(docs/WORKSPACE_PER_DEVICE_DESIGN.md) — 서버 정본(마지막에 고른 곳)과 달라도 이 창 범위로 답해야 한다.
//   서버가 요청마다 멤버십을 다시 보므로 잘못 실려도 새는 쪽이 아니라 닫힌 쪽이다.
let requestWorkspacePinned = false;
export const isRequestWorkspacePinned = () => requestWorkspacePinned;
// 같은 출처로 가는 요청에만 싣는다 — 제3자 주소에 워크스페이스 번호를 흘리지 않는다.
const isSameOrigin = (url: string): boolean => {
  if (url.startsWith('/')) return !url.startsWith('//');
  try { return new URL(url, window.location.href).origin === window.location.origin; } catch { return false; }
};
// 서버가 "이 창은 옛 워크스페이스다"(409 workspace_stale)라고 하면 WorkspaceSyncGuard 가 전환을 따라간다.
const signalWorkspaceStale = async (res: Response): Promise<void> => {
  if (res.status !== 409 && res.status !== 404) return;
  try {
    const j = await res.clone().json();
    if (res.status === 409 && j?.code === 'workspace_stale' && Number(j.business_id) > 0) {
      window.dispatchEvent(new CustomEvent('planq:workspace-stale', { detail: { business_id: Number(j.business_id) } }));
    }
    // 404 workspace_deleted — 대표가 워크스페이스를 지웠는데 소켓 신호를 놓친 창(WORKSPACE_DELETION ④ 안전망).
    //   WorkspaceSyncGuard 가 «지금 보는 곳» 일 때만 옮긴다(다른 워크스페이스 항목 링크의 404 는 무시).
    if (res.status === 404 && j?.code === 'workspace_deleted' && Number(j.business_id) > 0) {
      window.dispatchEvent(new CustomEvent('planq:workspace-deleted', { detail: { business_id: Number(j.business_id) } }));
    }
  } catch { /* 본문이 JSON 이 아니면 무시 */ }
};
// 사칭(impersonate) 모드에서 token swap 할 때만 export. 일반 흐름은 register/login/refresh 가 내부에서 호출.
export const _impersonateSetAccessToken = (token: string | null) => {
  accessToken = token;
};

const setAccessToken = (token: string | null) => {
  accessToken = token;
};
/** 비밀번호·이메일 변경처럼 서버가 새 접속 토큰을 준 응답 — 옛 토큰은 이미 닫혔다. */
export const adoptAccessToken = (token?: string | null) => { if (token) accessToken = token; };

// JWT exp 디코딩 — payload 의 exp (sec) 를 ms 로 변환. 실패 시 null.
//   서명 검증은 서버가 함. 여기서는 만료시각 추출만 (능동 refresh 트리거용).
const decodeJWTExpMs = (token: string): number | null => {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    // base64url → base64
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
};

// 만료까지 남은 시간 (ms). 토큰 없거나 디코딩 실패 시 0.
const tokenRemainingMs = (): number => {
  if (!accessToken) return 0;
  const exp = decodeJWTExpMs(accessToken);
  if (!exp) return 0;
  return exp - Date.now();
};

// 단일 in-flight refresh promise — parallel 요청이 동시에 401 받아도 refresh 호출은 1회만.
let refreshInflight: Promise<RefreshResult> | null = null;

// #244 — refresh 실패 사유. **세션을 끝낼 수 있는 것은 'unauthorized' 뿐이다.**
//
//   여태는 boolean 만 돌려줘서 호출자가 "인증이 진짜 끝났다"와 "지금 서버에 못 닿았다"를
//   구별할 수 없었고, 세 곳(타이머·visibility·session-expired) 모두 실패면 무조건 로그아웃했다.
//   절전 복귀·오프라인 wake·배포 중 재시작이 일상인 PWA 에서 이 구조는 오탐 로그아웃을 만든다.
//
//   'ratelimited'(429) 를 별도로 두는 이유: 옛 코드의 재시도 조건이 `status >= 500` 이라
//   429 를 포함한 **모든 non-401 4xx 가 즉시 영구 로그아웃**이었다. 공용 IP 사무실에서
//   한 명이 한도를 채우면 옆 사람이 로그아웃되는 실 발화 경로다.
export type RefreshFailReason = 'unauthorized' | 'network' | 'server' | 'ratelimited';
// ok 일 때 서버가 같이 준 user 를 실어 보낸다 — 부팅 왕복을 줄이기 위한 통로.
//   /api/auth/refresh 는 원래부터 user 를 함께 응답했는데 프론트가 token 만 쓰고 버려서
//   부팅 때 /api/auth/me 를 한 번 더 불렀다. 한국↔독일 왕복이 통째로 하나 더 붙는 구간이었다.
//   deviceAsked — 이 요청에 실은 기기 값 지도. 받은 답이 «거절» 인지 «그 사이 다른 창이 바꾼 것» 인지 가른다.
type RefreshResult = { ok: true; user?: unknown; deviceAsked?: Record<string, number> } | { ok: false; reason: RefreshFailReason; code?: string };

const isTerminal = (r: RefreshResult) => !r.ok && r.reason === 'unauthorized';

// 마지막으로 refresh 가 성공한 시각 — 세션 종결 비콘에 실어 "얼마나 버티다 죽었는지"를 남긴다.
let lastRefreshSuccessAt: string | null = null;

// #244 (D3) — 세션이 끝나는 그 순간의 클라이언트 상태를 서버에 한 줄 남긴다.
//   #244 조사에서 서버 로그만으로는 "쿠키가 사라졌다"까지가 한계였고 무엇이 지웠는지 알 수 없었다.
//   다음 재발 때 원인이 바로 특정되도록 계측한다. keepalive — 곧 페이지가 /login 으로 떠나므로
//   일반 fetch 는 중간에 취소된다. 실패해도 무시(진단이 사용자 흐름을 막으면 안 된다).
const reportSessionEnd = (reason: string, code?: string) => {
  try {
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    fetch('/api/auth/session-diag', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      keepalive: true,
      body: JSON.stringify({
        reason, code,
        last_success_at: lastRefreshSuccessAt,
        client_kind: detectClientKind(),
        standalone: !!standalone,
      }),
    }).catch(() => { /* noop */ });
  } catch { /* noop */ }
};

// 백오프 상한 — 무한히 촘촘한 재시도로 서버를 두드리지 않되, 복귀는 빠르게.
const BACKOFF_MS = [5_000, 15_000, 60_000];
const BACKOFF_MAX_MS = 5 * 60 * 1000;
// 부팅 세션 복원의 일시 실패 재시도 간격 — 합 약 5.6초(+요청 시간) 뒤에도 안 되면 게스트로 부팅(checkSession).
const BOOT_REFRESH_RETRY_MS = [800, 1600, 3200];

// Refresh 시도. 동시 호출은 동일 promise 공유.
//   1회 호출의 결과만 돌려준다 — 재시도 정책은 호출자(세션 유지 루프)가 결정한다.
const tryRefresh = (): Promise<RefreshResult> => {
  if (refreshInflight) return refreshInflight;
  refreshInflight = (async (): Promise<RefreshResult> => {
    try {
      const clientKind = detectClientKind();
      const deviceAsked = isImpersonatingNow() ? {} : readDeviceWorkspaceMap();
      // headers 와 body 양쪽에 client_kind 전달 — CORS 가 헤더 막을 경우 body 가 백업
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Client-Kind': clientKind },
        credentials: 'include',
        // 한 기기 여러 계정 — 이 창이 쓰던 계정을 싣는다. 다른 창에서 계정을 바꿨으면 서버가 409 account_stale(회전 없음).
        //   사칭 창은 싣지 않는다(액세스 토큰만 바꾼 창이라 기기의 지금 계정과 다르다).
        body: JSON.stringify({
          client_kind: clientKind,
          ...(getCurrentAccountId() && !isImpersonatingNow() ? { user_id: getCurrentAccountId() } : {}),
          ...(Object.keys(deviceAsked).length ? { device_ws: deviceAsked } : {}),
        }),
      });
      if (res.status === 409) {
        let code: string | undefined;
        try { code = (await res.clone().json())?.code; } catch { /* 본문 없음 */ }
        if (code === 'account_stale') {
          // 세션 종결이 아니다 — 이 기기는 다른 계정으로 바뀌었다. AccountSyncGuard 가 안전할 때 다시 부팅한다.
          try { window.dispatchEvent(new Event('planq:account-stale')); } catch { /* noop */ }
          return { ok: false, reason: 'server', code };
        }
      }
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.data?.token) {
          setAccessToken(data.data.token);
          lastRefreshSuccessAt = new Date().toISOString();
          return { ok: true, user: data.data.user, deviceAsked };
        }
        // 200 인데 형식이 어긋남 — 서버 이상으로 취급(세션 종결 사유 아님)
        return { ok: false, reason: 'server' };
      }
      if (res.status === 401) {
        // 서버가 준 기계판독 code (no_cookie / jwt_invalid / no_row / stale_reuse / expired)
        let code: string | undefined;
        try { code = (await res.clone().json())?.code; } catch { /* 본문 없음 */ }
        console.warn('[auth.refresh] 401 code=' + (code || 'unknown') + ' — 세션 종료.');
        setAccessToken(null);
        cutFromOtherDevice = code === 'device_revoked';
        return { ok: false, reason: 'unauthorized', code };
      }
      if (res.status === 429) {
        console.warn('[auth.refresh] 429 rate limited — 세션 유지하고 재시도.');
        return { ok: false, reason: 'ratelimited' };
      }
      console.warn('[auth.refresh] status=' + res.status + ' — 서버 일시 오류, 재시도.');
      return { ok: false, reason: 'server' };
    } catch (e) {
      console.warn('[auth.refresh] network error', (e as Error).message);
      return { ok: false, reason: 'network' };
    }
  })();
  // 끝나면 슬롯 비우기 (다음 만료 사이클에서 새로 시도 가능)
  refreshInflight.finally(() => {
    refreshInflight = null;
  });
  return refreshInflight;
};

// 세션을 지키며 refresh 를 성사시킨다.
//   - 성공 → true
//   - 401 → false (진짜 종료. 호출자가 로그아웃 처리)
//   - 그 외(network/server/429) → 백오프 재시도. `online` 이벤트가 오면 즉시 앞당긴다.
//     retry 상한은 없다 — 끝낼 수 있는 사유는 401 뿐이라는 원칙 그대로.
const refreshWithRetry = async (): Promise<boolean> => {
  let attempt = 0;
  for (;;) {
    const r = await tryRefresh();
    if (r.ok) return true;
    if (isTerminal(r)) {
      reportSessionEnd('refresh_unauthorized', (r as { code?: string }).code);
      return false;
    }
    const delay = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)] ?? BACKOFF_MAX_MS;
    attempt += 1;
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        window.removeEventListener('online', finish);
        resolve();
      };
      const timer = setTimeout(finish, Math.min(delay, BACKOFF_MAX_MS));
      // 네트워크가 돌아오면 백오프를 기다리지 않고 즉시 재시도
      window.addEventListener('online', finish);
    });
  }
};

// API 호출 헬퍼.
//   1) 능동적 만료 검사: 토큰 만료 30초 이내면 호출 전 refresh
//      (슬립/탭드리프트로 setTimeout 타이머 놓친 케이스 흡수)
//   2) 정상 fetch
//   3) 401 응답 시 (서버가 token_expired/invalid_token 등) refresh 후 재시도
//   4) 단일 in-flight refresh 로 thundering herd 방지
const PROACTIVE_REFRESH_MS = 30 * 1000;

// ★ 2026-08-24 운영 사고 — 콘솔이 `net::ERR_INSUFFICIENT_RESOURCES` 로 뒤덮였다.
//   이건 서버 문제가 아니라 **브라우저가 같은 요청을 폭주시켜 자원이 고갈된 것**이다.
//   시작점은 Google Drive 토큰 만료(invalid_grant) → 첨부 라우트 502 → 그 실패를 계속 재시도하는
//   화면 로직이었다. 폭주가 연결 슬롯을 다 먹어 **멀쩡한 요청까지 전부 실패**했고,
//   사용자에게는 "여기저기 Failed to fetch" 로만 보였다(서버는 30ms 로 정상 응답 중이었다).
//
//   어느 화면이 범인이든 **폭주 자체를 여기서 끊는다.** 같은 URL 이 짧은 시간에 반복 실패하면
//   잠시 차단하고, **범인 URL 을 콘솔에 이름으로 남긴다**(다음에 바로 잡을 수 있게).
//   정상 재시도(사용자 조작)는 쿨다운이 지나면 다시 나간다 — 기능을 죽이지 않는다.
const FAIL_WINDOW_MS = 10_000;   // 이 창 안의 반복 실패를 센다
const FAIL_TRIP = 8;             // 8회 연속 실패면 폭주로 본다
const COOLDOWN_MS = 30_000;      // 차단 유지 시간
const failLog = new Map<string, { n: number; first: number; until: number }>();

function circuitKey(url: string): string {
  try { return new URL(url, window.location.origin).pathname; } catch { return url.split('?')[0]; }
}
/** 차단 중이면 true (요청을 내보내지 않는다) */
function circuitOpen(url: string): boolean {
  const e = failLog.get(circuitKey(url));
  return !!e && e.until > Date.now();
}
function noteFailure(url: string): void {
  const key = circuitKey(url);
  const now = Date.now();
  const e = failLog.get(key);
  if (!e || now - e.first > FAIL_WINDOW_MS) { failLog.set(key, { n: 1, first: now, until: 0 }); return; }
  e.n += 1;
  if (e.n >= FAIL_TRIP && e.until <= now) {
    e.until = now + COOLDOWN_MS;
    // ★ 이 한 줄이 다음 사고의 범인을 알려준다 — 어떤 경로가 폭주했는지 이름으로 남는다.
    console.error(`[apiFetch] 요청 폭주 차단: ${key} — ${e.n}회 연속 실패. ${COOLDOWN_MS / 1000}초 대기.`);
  }
}
function noteSuccess(url: string): void { failLog.delete(circuitKey(url)); }

// 네트워크 수준 실패(요청이 서버에 닿지도 못함)에 한해 다시 보낸다.
//
// ★ 무엇을 다시 보내도 되는가 — **멱등한 것만**.
//   POST/PUT/PATCH/DELETE 는 서버에 닿은 뒤 응답만 유실된 경우 재전송이 중복 생성이 된다.
//   그래서 기본은 **GET 만** 켠다(조회는 몇 번 보내도 같다). 쓰기는 명시적으로 opt-in.
//
// 왜 필요한가 (Irene 2026-08-31: "자꾸 네트워크 끊겨. Failed to fetch")
//   운영 PM2 가 **fork 모드**라 `pm2 reload` 가 무중단이 아니다 — 배포마다 프로세스가 새로 뜨고
//   그 창에서 **진행 중이던 요청이 전부 끊긴다**(실측: 이 세션에만 배포 5회).
//   서버는 곧 정상으로 돌아오므로, 조회는 잠깐 뒤 다시 보내면 사용자가 끊김을 아예 못 느낀다.
//   재시도로 못 덮는 것(쓰기 요청·긴 AI 호출)은 문구와 [다시 시도]가 받는다.
export type ApiFetchOptions = RequestInit & { retryOnNetworkError?: boolean; stepUpStage?: StepUpStage };
// 재기동 창(수 초)을 덮도록 점점 늦게. 그 이상은 진짜 네트워크 문제로 본다.
// ★ 2026-09-08 실측: dev 에서 `pm2 reload` 한 번의 **끊긴 구간이 2.4초**였다 —
//   옛 사다리(600+1800=2.4초)와 정확히 같아서 덮느냐 마느냐가 동전 던지기였다.
//   "수 초를 덮는다" 는 원래 의도를 값이 못 따라가고 있었으므로 여유를 준다(총 6초).
const NET_RETRY_DELAYS_MS = [600, 1800, 3600];

// ★ 2026-09-08 운영 실측 — 재시도가 **사고를 키운다**.
//   콘솔에 net::ERR_INSUFFICIENT_RESOURCES 가 수백 줄 찍혔다: 화면 여러 개가 동시에 붙어
//   같은 엔드포인트를 수십 번 부르는 상태에서 브라우저 연결 슬롯이 먼저 고갈됐다.
//   그때 실패 1건마다 3번을 더 보내면 압력이 4배가 된다 — 전형적인 재시도 폭풍이고,
//   내가 재시도 사다리를 늘리면서 그 폭풍을 키웠다.
//   그래서 **이미 많이 날아가 있으면 재시도하지 않는다.** 재기동 순단(요청 몇 개)에는 그대로 듣고,
//   폭주 상황(요청 수십 개)에서는 조용히 한 번만 보내고 끝낸다.
const RETRY_INFLIGHT_LIMIT = 12;
let inFlight = 0;
// ★ 2026-12-29 — 그런데 화면을 처음 열 때는 **정상이어도 40개가 한꺼번에** 나간다. 위 규칙대로면 그때 끊긴 한 건은
//   재시도 없이 바로 «Failed to fetch» 가 됐다(메일 링크가 14번 중 1번 안 뜬 까닭 — nginx 가 연결 하나를 1000번째 요청에서
//   닫는 순간과 겹친 요청을 크롬이 버린다). 끊김은 한두 건, 폭풍은 수백 건이라 **개수로** 가른다:
//   몰려 있을 때는 조회 한 건당 한 번만, 앱 전체로 10초에 8건까지만 다시 보낸다. 넘으면 종전처럼 바로 던진다.
const BURST_WINDOW_MS = 10_000;
const BURST_BUDGET = 8;
let burstRetries: number[] = [];
function takeBurstRetry(): boolean {
  const now = Date.now();
  burstRetries = burstRetries.filter((at) => now - at < BURST_WINDOW_MS);
  if (burstRetries.length >= BURST_BUDGET) return false;
  burstRetries.push(now);
  return true;
}

// 403 step_up_required → 본인 확인 창 → 원래 요청을 한 번 다시(utils/stepUp). 그 밖의 403 은 그대로.
const afterStepUp = async (res: Response, url: string, options: ApiFetchOptions, stage?: StepUpStage): Promise<Response> => {
  const next = await resolveStepUp(res, stage, tryRefresh);
  if (!next) return res;
  return next === 'cancelled' ? stepUpCancelled(i18n.t('common:stepUp.cancelled') as string) : apiFetch(url, { ...options, stepUpStage: next });
};

const apiFetch = async (url: string, options: ApiFetchOptions = {}): Promise<Response> => {
  // 폭주 차단 중 — 네트워크로 내보내지 않고 즉시 실패 응답을 만든다(호출부는 !r.ok 로 처리).
  if (circuitOpen(url)) {
    return new Response(JSON.stringify({ success: false, message: 'request_throttled' }),
      { status: 503, headers: { 'Content-Type': 'application/json' } });
  }
  // 메일 초안 링크로 처음 연 화면 — 초안보다 먼저 필요 없는 조회는 초안이 뜬 뒤에(utils/firstScreen)
  const hold = holdForFirstScreen(url, options.method);
  if (hold) await hold;
  const isAuthEndpoint =
    url.includes('/api/auth/refresh') ||
    url.includes('/api/auth/login') ||
    url.includes('/api/auth/register') ||
    url.includes('/api/auth/logout');

  // 능동 refresh — auth 엔드포인트 자신은 스킵
  if (!isAuthEndpoint && accessToken) {
    const remaining = tokenRemainingMs();
    if (remaining > 0 && remaining < PROACTIVE_REFRESH_MS) {
      await tryRefresh();
    }
  }

  const headers = new Headers(options.headers || {});
  if (accessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }
  if (accessToken && requestWorkspaceId && !headers.has('X-Workspace-Id') && isSameOrigin(url)) {
    headers.set('X-Workspace-Id', String(requestWorkspaceId));
    if (requestWorkspacePinned) headers.set('X-Workspace-Pinned', '1');
  }

  const { retryOnNetworkError, stepUpStage, ...init } = options;
  // 기본값 — GET(및 method 미지정)은 멱등하므로 자동 재시도. 쓰기는 명시할 때만.
  const method = String(init.method || 'GET').toUpperCase();
  const mayRetry = retryOnNetworkError ?? (method === 'GET' || method === 'HEAD');
  const startedAt = Date.now();
  const send = async () => {
    inFlight += 1;
    try { return await fetch(url, { ...init, headers, credentials: 'include' /* HttpOnly cookie 전송 */ }); }
    finally { inFlight -= 1; }
  };

  // 재기동 창은 **두 얼굴로 온다.** (2026-09-08 운영 신고 "플랫폼 대시보드 — Failed to fetch")
  //   ① 아무도 안 받는다 → fetch 가 throw 한다("Failed to fetch")
  //   ② nginx 는 살아 있고 upstream(node)만 죽었다 → **502/504 + HTML 본문**
  //   옛 코드는 ①만 다시 보냈다. 그래서 ②는 그대로 호출부에 내려가 r.json() 이 HTML 을 씹고
  //   "Unexpected token '<'" 로 화면에 떨어졌다(양성 대조군으로 재현함).
  //   ★ 503 은 **일부러 제외한다** — 점검 모드와 위 폭주 차단이 쓰는 코드다. 다시 보내면
  //     점검 중이라는 사실을 6초 동안 감추게 된다.
  const isGatewayDown = (st: number) => st === 502 || st === 504;
  let response!: Response;
  let netErr: unknown = null;
  for (let attempt = 0; ; attempt++) {
    netErr = null;
    try {
      response = await send();
      if (!mayRetry || !isGatewayDown(response.status)) {
        if (attempt > 0) console.warn(`[apiFetch] 재시도 성공(${attempt}번째): ${circuitKey(url)}`);
        break;
      }
    } catch (e) {
      netErr = e;
      // ★ 진단 근거를 남긴다. 이 실패는 **서버에 닿지 못한 것**이라 서버 로그엔 아무것도 안 남는다 —
      //   여기서 안 남기면 "가끔 네트워크 오류가 난다" 가 영원히 추적 불가능한 신고로만 존재한다.
      const el = Date.now() - startedAt;
      console.warn(`[apiFetch] 요청이 완료되지 못함: ${circuitKey(url)} · ${el}ms · ${(e as Error).name}: ${(e as Error).message} · online=${navigator.onLine} · ${new Date().toISOString()}`);
      if (!mayRetry) { noteFailure(url); throw e; }   // 쓰기 요청은 재전송이 중복 생성이 된다
    }
    // 정말 오프라인이면 기다릴 이유가 없다 — 끊긴 사람을 6초 세워두지 않는다.
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    // 연결이 이미 몰려 있으면 재시도가 곧 폭풍이다(위 설명). 끊긴 조회 몇 건만 예산 안에서 한 번 더.
    const flooded = inFlight >= RETRY_INFLIGHT_LIMIT;
    if (flooded && !offline && netErr && attempt === 0 && (method === 'GET' || method === 'HEAD') && takeBurstRetry()) {
      await new Promise((r) => setTimeout(r, 150 + Math.random() * 250));
      continue;
    }
    if (offline || flooded || attempt >= NET_RETRY_DELAYS_MS.length - 1) {
      if (netErr) { noteFailure(url); throw netErr; }
      break;   // 502/504 를 끝내 못 넘겼다 — 응답을 그대로 돌려준다(호출부가 상태로 판단)
    }
    await new Promise((r) => setTimeout(r, NET_RETRY_DELAYS_MS[attempt]));
  }
  if (response.ok) noteSuccess(url);
  else if (response.status >= 500) noteFailure(url);   // 5xx 반복 = 서버가 못 주는 것 — 계속 때리지 않는다

  // 401 reactive refresh — 서버가 token_expired/invalid_token 등으로 401 보낸 경우
  if (response.status === 401 && !isAuthEndpoint) {
    const r = await tryRefresh();
    if (r.ok) {
      const retryHeaders = new Headers(options.headers || {});
      retryHeaders.set('Authorization', `Bearer ${accessToken}`);
      if (requestWorkspaceId && !retryHeaders.has('X-Workspace-Id') && isSameOrigin(url)) {
        retryHeaders.set('X-Workspace-Id', String(requestWorkspaceId));
        if (requestWorkspacePinned) retryHeaders.set('X-Workspace-Pinned', '1');
      }
      const retried = await fetch(url, { ...init, headers: retryHeaders, credentials: 'include' });
      if (retried.status === 403) return afterStepUp(retried, url, options, stepUpStage);
      await signalWorkspaceStale(retried);
      return retried;
    }
    // refresh 실패 = 세션이 끝났다. 여기서 응답을 그대로 돌려주면 호출자(예: 확인필요/인박스
    //   fetchTodo)가 백엔드 원문("Access token required")을 화면에 렌더해 사용자가 로그인
    //   화면으로 못 가고 영문 에러에 갇힌다. 전역 신호를 발행해 AuthProvider 가 (로그인 세션이
    //   있었을 때만) 정리 후 /login 으로 이동시킨다. 게스트/공개 표면(user 없음)은 gate 에서 무시.
    //
    // #244 — **발행측 게이트**. 소비자 3곳만 고치면 여기서 우회된다.
    //   장기 네트워크 단절 중 access token 이 만료되면 API 가 401 → 여기 reactive refresh 도
    //   network 실패 → 옛 코드는 그대로 session-expired 를 쏴 로그아웃시켰다.
    //   세션을 끝낼 수 있는 것은 서버가 401 로 "인증이 끝났다"고 말한 경우뿐이다.
    if (isTerminal(r)) {
      reportSessionEnd('api_401_then_refresh_unauthorized', (r as { code?: string }).code);
      try { window.dispatchEvent(new Event('planq:session-expired')); } catch { /* noop */ }
    }
  }

  if (response.status === 403) response = await afterStepUp(response, url, options, stepUpStage);

  // 한도에 막힌 응답 → 한도 창(utils/limitSignal). 호출자는 그대로 응답 받음.
  await signalLimitReached(response);
  // 409 workspace_stale — 다른 창·기기에서 워크스페이스가 바뀌었다. 호출자는 그대로 응답 받음.
  if (!isAuthEndpoint) await signalWorkspaceStale(response);

  return response;
};

// apiFetch를 전역에 노출 (다른 컴포넌트에서 import해서 사용)
export { apiFetch };

// ─── 업로드 게이트웨이 (진행률) ────────────────────────────────────────────────
// ★ fetch 는 **업로드 진행 이벤트를 제공하지 않는다** (ReadableStream 요청 본문은 HTTP/2 전용 +
//   Safari/iOS 미지원). 그래서 파일 업로드만은 XMLHttpRequest 를 쓴다 — `xhr.upload.onprogress`
//   가 유일한 진행률 원천이다. 인증·능동 refresh·401 재시도·폭주 차단은 apiFetch 와 같은 계약을
//   따른다(게이트웨이를 두 벌로 가르지 않는다).
export interface UploadProgress {
  loaded: number;
  total: number;
  /** 0~100. total 을 모르면 -1 */
  pct: number;
}

export interface ApiUploadOptions {
  onProgress?: (p: UploadProgress) => void;
  signal?: AbortSignal;
}

function xhrSend(url: string, body: FormData, token: string | null, opts?: ApiUploadOptions): Promise<Response> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.withCredentials = true;             // HttpOnly refresh 쿠키 — apiFetch 의 credentials:'include' 와 동일
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    if (token && requestWorkspaceId && isSameOrigin(url)) xhr.setRequestHeader('X-Workspace-Id', String(requestWorkspaceId));
    if (token && requestWorkspaceId && requestWorkspacePinned && isSameOrigin(url)) xhr.setRequestHeader('X-Workspace-Pinned', '1');

    if (opts?.onProgress) {
      xhr.upload.onprogress = (e) => {
        opts.onProgress!({
          loaded: e.loaded,
          total: e.lengthComputable ? e.total : 0,
          pct: e.lengthComputable && e.total > 0 ? Math.round((e.loaded / e.total) * 100) : -1,
        });
      };
    }

    const onAbort = () => xhr.abort();
    if (opts?.signal) {
      if (opts.signal.aborted) { reject(new DOMException('Aborted', 'AbortError')); return; }
      opts.signal.addEventListener('abort', onAbort, { once: true });
    }
    const cleanup = () => { if (opts?.signal) opts.signal.removeEventListener('abort', onAbort); };

    xhr.onload = () => {
      cleanup();
      // 서버 응답을 Response 로 감싸 호출부가 fetch 와 같은 방식으로 읽게 한다.
      const headers = new Headers();
      const ct = xhr.getResponseHeader('Content-Type');
      if (ct) headers.set('Content-Type', ct);
      // ★ 2026-09-24 — **rate-limit 헤더도 넘긴다.** 여기서 Content-Type 만 베껴 주고 있었다.
      //   업로드 큐는 429 를 받으면 «언제 다시 시도할지» 를 이 헤더로 정하는데(services/files
      //   `retryAfterMsOf`), 값이 안 와서 늘 기본 15초로 떨어졌다 — 서버가 실제로 준 값은 54초였다.
      //   실측으로 잡았다: 리셋 3초를 주입했는데 화면이 «15초 후» 라고 말했다.
      //   ★ 열거식이라 새 헤더를 쓰려면 여기 한 줄을 늘려야 한다. 그게 보이도록 이름을 적어 둔다.
      for (const h of ['RateLimit-Reset', 'RateLimit-Remaining', 'Retry-After', MEMBER_CAP_HEADER]) {
        const v = xhr.getResponseHeader(h);
        if (v) headers.set(h, v);
      }
      resolve(new Response(xhr.responseText, { status: xhr.status, headers }));
    };
    xhr.onerror = () => { cleanup(); reject(new TypeError('Network request failed')); };
    xhr.onabort = () => { cleanup(); reject(new DOMException('Aborted', 'AbortError')); };
    xhr.ontimeout = () => { cleanup(); reject(new TypeError('Upload timed out')); };

    xhr.send(body);
  });
}

/**
 * 파일 업로드 — 진행률 콜백 + 취소 지원.
 * apiFetch 와 같은 인증 계약: 능동 refresh → Authorization 부착 → 401 이면 refresh 후 1회 재시도.
 */
const apiUpload = async (url: string, body: FormData, opts?: ApiUploadOptions): Promise<Response> => {
  if (accessToken) {
    const remaining = tokenRemainingMs();
    if (remaining > 0 && remaining < PROACTIVE_REFRESH_MS) await tryRefresh();
  }
  const res = await xhrSend(url, body, accessToken, opts);
  if (res.status === 401) {
    const r = await tryRefresh();
    if (r.ok) return xhrSend(url, body, accessToken, opts);
    if (isTerminal(r)) {
      reportSessionEnd('upload_401_then_refresh_unauthorized', (r as { code?: string }).code);
      try { window.dispatchEvent(new Event('planq:session-expired')); } catch { /* noop */ }
    }
  }
  await signalLimitReached(res);   // 업로드 쿼터는 413 — apiFetch 와 같은 술어
  await signalWorkspaceStale(res);
  return res;
};

export { apiUpload };

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUserState] = useState<User | null>(null);
  // 모든 user 갱신이 지나는 한 곳 — 요청 헤더 사본(requestWorkspaceId)을 **렌더보다 먼저** 맞춘다(위 C2 주석).
  const setUser = useCallback((next: User | null) => {
    requestWorkspaceId = next?.business_id ? Number(next.business_id) : null;
    requestWorkspacePinned = !!next?.business_id;
    // 이 창의 계정 — refresh 가 «이 창은 누구» 를 실어 보내고(기기 계정이 바뀌었으면 409), 사람별 저장값 래퍼가 읽는다.
    setCurrentAccountId(next?.id ? Number(next.id) : null);
    // 날짜 형식도 같은 이유로 모듈 사본 — 포맷터는 훅 밖(유틸·서비스)에서도 불린다. 렌더보다 먼저.
    setDatePrefs({ date_format: next?.date_format ?? null, time_format: next?.time_format ?? null, week_start: next?.week_start ?? null });
    setUserState(next);
  }, []);
  const [isLoading, setIsLoading] = useState(true);
  // /me 한 벌 — 고정 창(메일 팝아웃)이면 «이 창의 워크스페이스» 범위로, 보통 창이면 «이 기기의 워크스페이스» 로 묻는다(utils/popout resolveViewScope).
  //   서버가 403 view_ws_denied(멤버 해제·삭제·고객)면 고정을 풀고 정본으로 다시 묻는다 — 못 보는 워크스페이스를
  //   붙든 채 빈 화면·오류로 남지 않게. 실패·비정상 응답은 null(호출자 종전 동작).
  const fetchMe = async (): Promise<Record<string, unknown> | null> => (await fetchMeOnce()).data;
  // transient = 서버가 거절한 것이 아니라 잠깐 못 준 것(429·5xx) — 부팅(checkSession)만 이 값으로 다시 묻는다.
  //   uidHint — 부팅처럼 아직 setUser 전이라 이 창이 계정을 모를 때 넘긴다(기기 값은 계정마다 따로).
  const fetchMeOnce = async (uidHint?: number | null, again = false): Promise<{ data: Record<string, unknown> | null; transient: boolean }> => {
    const imp = isImpersonatingNow();
    const uid = uidHint ?? getCurrentAccountId();
    // 메일 팝아웃은 직원만(종전) · 탭 고정·기기 값은 고객 역할도 받는다(전환과 같은 범위)
    const ask = (v: ViewScope | null) => apiFetch(v ? `/api/auth/me?view_ws=${v.ws}${v.kind === 'mail' ? '' : `&view_scope=${v.kind}`}` : '/api/auth/me');
    let view = resolveViewScope(uid, imp);
    let res = await ask(view);
    // 거절(403 view_ws_denied) — 고정이면 풀고 기기 값으로, 기기 값이면(그 값을 모르는 옛 서버) 지우고 정본으로. 많아야 두 번.
    for (let i = 0; i < 2 && view && res.status === 403; i += 1) {
      const j = await res.clone().json().catch(() => null);
      if (j?.code !== 'view_ws_denied') break;
      if (view.kind === 'device') {
        if (readDeviceWorkspace(uid) === view.ws) clearDeviceWorkspace(uid);
        view = null;
      } else {
        clearPinnedWorkspace();
        view = resolveViewScope(uid, imp);
      }
      res = await ask(view);
    }
    if (!res.ok) return { data: null, transient: res.status === 429 || res.status >= 500 };
    const result = await res.json().catch(() => null);
    const data = result?.success && result.data ? result.data as Record<string, unknown> : null;
    if (!data || imp) return { data, transient: false };
    const owner = Number(data.id);
    if (view?.kind === 'device') {
      // 옛 서버는 기기 범위를 고정 창으로 답한다 — 고정 창이 아니다(세팅 첫 화면·띠·스위처가 틀어지지 않게)
      delete data.view_pinned; delete data.canonical_business_id;
    }
    // 계정을 모르고 물었는데 그 계정의 기기 값이 따로 있다 — 그 값으로 한 번만 다시
    const dev = readDeviceWorkspace(owner);
    if (!view && !again && dev && dev !== Number(data.business_id || 0)) return fetchMeOnce(owner, true);
    reconcileDeviceWorkspace(owner, view, data);
    // 기기 값이 없던 탭 고정이 곧 정본이면 고정할 까닭이 없다(기기 값이 있으면 resolveViewScope 가 같은 일을 한다)
    if (dev == null && getTabPinnedWorkspace() && data.view_pinned && Number(data.business_id) === Number(data.canonical_business_id || 0)) {
      clearTabPin();
    }
    return { data, transient: false };
  };
  // 로그인·refresh 응답의 user(정본 범위일 수 있다)를 이 기기의 워크스페이스로 맞춘다. 규칙 하나: 기기 값이 있으면 언제나 그것.
  //   asked — 그 응답을 받을 때 실어 보낸 지도. 물은 값 그대로인데 다른 곳으로 답했으면 «거절» 이라 기기 값을 고친다.
  const sessionUserFrom = async (inline: Record<string, unknown>, asked?: Record<string, number>): Promise<Record<string, unknown>> => {
    if (isImpersonatingNow()) return inline;
    const uid = Number(inline.id);
    const got = Number(inline.business_id || 0) || null;
    const dev = readDeviceWorkspace(uid);
    if (dev == null) { if (got) writeDeviceWorkspace(uid, got); return inline; }
    if (dev === got) return inline;
    if (inline.view_scope === 'device' && asked?.[String(uid)] === dev) { writeDeviceWorkspace(uid, got); return inline; }
    const me = await fetchMeOnce(uid).catch(() => null);
    return me?.data ?? inline;
  };
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 유저 데이터 정규화
  const normalizeUser = (apiUser: Record<string, unknown>): User => { noteClientScope(apiUser); return ({
    id: String(apiUser.id),
    email: apiUser.email as string,
    username: (apiUser.username as string) || null,
    name: (apiUser.name || (apiUser.email as string)?.split('@')[0]) as string,
    name_localized: (apiUser.name_localized as Record<string, string>) || null,
    display_name: (apiUser.display_name as string) || null,
    display_name_localized: (apiUser.display_name_localized as Record<string, string>) || null,
    // ★ 2026-10-04 #455 — 서버는 실어 보내는데 여기서 버려서, 새로고침하면 사진이 사라졌다
    avatar_url: (apiUser.avatar_url as string) || null,
    platform_role: apiUser.platform_role as string,
    business_id: (apiUser.business_id as number) || null,
    business_name: (apiUser.business_name as string) || null,
    business_role: (apiUser.business_role as string) || null,
    menu_levels: (apiUser.menu_levels as Record<string, 'none' | 'read' | 'write'>) || null,
    modules: (apiUser.modules as { payroll: boolean; attendance?: boolean; doc_billing_terms?: boolean }) || null,
    // Cue 에이전트(내 PC) — 서버가 켰을 때만 오는 키. 꺼지면 키 자체를 만들지 않는다(4단계 B1)
    ...(apiUser.cue_agent === true ? { cue_agent: true } : {}),
    ...(apiUser.account_security === true && !isImpersonatingNow() ? { account_security: true } : {}),   // «보안» 메뉴
    attendance_tracked: apiUser.attendance_tracked !== false,
    // 세팅 초안 첫 화면 상태(pending·done·skipped · 옛 워크스페이스 null) — 값만. «대표 ∧ pending» 판정은 utils/setupGate
    setup_prompt: (apiUser.setup_prompt as User['setup_prompt']) || null,
    first_request: (apiUser.first_request as User['first_request']) || null,   // 첫날 3단계 — 판정은 utils/firstGate
    can_manage_payroll: !!apiUser.can_manage_payroll,
    desktop_open_links: apiUser.desktop_open_links === true,
    // 고정 창(브라우저 탭 고정·메일 팝아웃) — 서버가 이 창 범위로 답했다 · 정본(다른 창·데스크탑 앱이 보는 곳)
    view_pinned: apiUser.view_pinned === true,
    canonical_business_id: (apiUser.canonical_business_id as number) || null,
    nav_prefs: (apiUser.nav_prefs as NavPrefs) || null,
    table_prefs: (apiUser.table_prefs as User['table_prefs']) || null,
    nav_favorites: (apiUser.nav_favorites as NavFavorites) || null,
    workspaces: (apiUser.workspaces as WorkspaceMembership[]) || [],
    language: (apiUser.language as string) || null,
    bio: (apiUser.bio as string) || null,
    expertise: (apiUser.expertise as string) || null,
    organization: (apiUser.organization as string) || null,
    job_title: (apiUser.job_title as string) || null,
    language_levels: (apiUser.language_levels as LanguageLevels) || null,
    expertise_level: (apiUser.expertise_level as ExpertiseLevel) || null,
    answer_style_default: (apiUser.answer_style_default as string) || null,
    answer_length_default: (apiUser.answer_length_default as AnswerLength) || null,
    timezone: (apiUser.timezone as string) || null,
    reference_timezones: (apiUser.reference_timezones as string[]) || null,
    workspace_timezone: (apiUser.workspace_timezone as string) || null,
    terms_accepted_at: (apiUser.terms_accepted_at as string) || null,
    terms_version: (apiUser.terms_version as string) || null,
    privacy_accepted_at: (apiUser.privacy_accepted_at as string) || null,
    privacy_version: (apiUser.privacy_version as string) || null,
    email_verified_at: (apiUser.email_verified_at as string) || null,
    platform: (apiUser.platform as User['platform']) || null,
    workspace_reference_timezones: (apiUser.workspace_reference_timezones as string[]) || null,
    date_format: (apiUser.date_format as DateFormatPref) || null,
    time_format: (apiUser.time_format as TimeFormatPref) || null,
    week_start: (apiUser.week_start as WeekStartPref) || null,
  }); };

  // (이전 getUserRole 은 platform_admin 을 business_role 보다 우선시켜 멀티 롤 체크를 망가뜨렸음.
  //  hasRole 이 두 role 을 독립 검사하는 방식으로 재작성됐으므로 제거.)

  // Access Token 자동 갱신 타이머 (만료 1분 전 갱신)
  //   #244 — 실패해도 곧바로 끝내지 않는다. refreshWithRetry 는 401 을 받을 때만 false 를 돌려주고,
  //   네트워크/서버/429 는 백오프하며 버틴다(네트워크 복귀 시 즉시 재시도). 절전 복귀·배포 중
  //   재시작 같은 일시 장애로 세션이 죽던 경로를 차단.
  const scheduleRefresh = useCallback(() => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    // 14분 후 갱신 (15분 만료 기준 1분 전)
    refreshTimerRef.current = setTimeout(async () => {
      const success = await refreshWithRetry();
      if (success) {
        scheduleRefresh();
      } else {
        setUser(null);
        setAccessToken(null);
        goLogin();
      }
    }, 14 * 60 * 1000);
  }, []);

  // 아이폰 위젯 열쇠 · 폰의 사무실 도착 확인 열쇠(아이폰·안드로이드) 맞추기 — 사람·워크스페이스·역할이 바뀔 때 + 앱이 앞으로 올 때(하루 지났으면 새로).
  //   user=null(로그아웃·refresh 401 강제 로그아웃)이면 키체인을 비운다(Fable 필수 2). 앱이 아니면 아무것도 안 한다.
  const widgetUid = user?.id ?? null;
  const widgetBid = user?.business_id ?? null;
  const widgetRole = user?.business_role ?? null;
  useEffect(() => {
    if (!isNativeApp()) return;
    // ★ 세션 복원 전에는 user 가 아직 null 이다 — 그때 돌면 켤 때마다 키체인·캐시를 지운다(Fable 완료 검증 차단 2)
    if (isLoading) return;
    const who = widgetUid ? { id: widgetUid, business_id: widgetBid, business_role: widgetRole } : null;
    const run = () => {
      import('../services/nativeWidget').then(({ syncWidgetCredential }) => syncWidgetCredential(who, getAccessToken())).catch(() => {});
      import('../services/nativePresence').then(({ syncPresence }) => syncPresence(who, getAccessToken())).catch(() => {});
    };
    run();
    const onVis = () => { if (document.visibilityState === 'visible') run(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [isLoading, widgetUid, widgetBid, widgetRole]);

  // 초기 세션 확인 — refresh token cookie로 복원 시도
  useEffect(() => {
    // #93-ⓐ 팝아웃 재로그인 방지 — 부모 창(window.opener)이 자기 access token getter 를 노출.
    //   window.open 분리 창은 메모리 accessToken 이 비어 있어 부팅 refresh 라운드트립에 의존 →
    //   느린 응답/컨텍스트 어긋남 시 로그인 게이트로 떨어짐. opener 의 in-memory 토큰을 즉시 상속해
    //   round-trip/플래시 제거. 같은 origin 만 접근 가능(cross-origin opener 는 throw → catch).
    (window as unknown as { __pqGetToken?: () => string | null }).__pqGetToken = getAccessToken;
    //   계정 번호도 같이 — 새 창이 처음 묻는 /me 부터 이 기기의 워크스페이스로 묻게 한다(왕복 1회 절약).
    (window as unknown as { __pqGetUid?: () => number | null }).__pqGetUid = getCurrentAccountId;

    const checkSession = async () => {
      try {
        // 기존 localStorage 토큰 마이그레이션
        const legacyToken = localStorage.getItem('auth_token');
        if (legacyToken) {
          setAccessToken(legacyToken);
          localStorage.removeItem('auth_token');
        }

        // #93-ⓐ 팝아웃: 부모 창의 in-memory access token 즉시 상속 시도 (refresh 라운드트립 회피)
        let seeded = false;
        let openerUid: number | null = null;
        try {
          const opener = window.opener as (Window & { __pqGetToken?: () => string | null; __pqGetUid?: () => number | null }) | null;
          const inherited = opener && typeof opener.__pqGetToken === 'function' ? opener.__pqGetToken() : null;
          if (inherited) { setAccessToken(inherited); seeded = true; openerUid = opener?.__pqGetUid?.() ?? null; }
        } catch { /* cross-origin opener — 무시하고 일반 refresh 경로로 */ }

        if (seeded) {
          // 상속 토큰으로 즉시 검증 (만료면 apiFetch 가 401→refresh 자동 복구)
          const meData = (await fetchMeOnce(openerUid)).data;
          if (meData) {
            setUser(normalizeUser(meData));
            scheduleRefresh();
            setIsLoading(false);
            return;
          }
        }

        // 일반 경로 (또는 상속 실패) — refresh cookie 로 세션 복원.
        //   게스트는 쿠키가 없어 곧바로 401 — 기다리지 않고 게스트로 부팅한다.
        //   ★ 401 이 아닌 일시 실패(429·5xx·끊김)는 짧게 몇 번 더 묻는다(#244 원칙 «세션을 끝낼 수 있는 것은 401 뿐»).
        //     한 번에 게스트로 떨어뜨리면 로그인된 사람이 새로고침 한 번에 로그인 화면으로 튕기고, 뒤이은 refresh 가
        //     성공해도 ModeGate 는 이미 shell 로 정해져 데스크탑 탭 막대 없이 굳었다(2026-12-16 · 밤 검사 tabs F5 빨강 ·
        //     첫 refresh 만 503/429/끊김으로 막아 셋 다 재현). 상한을 둬 오프라인이면 몇 초 뒤 종전대로 게스트로 간다.
        //     account_stale(409)은 다시 물어도 같다 — AccountSyncGuard 몫이라 기다리지 않는다.
        let refreshRes = await tryRefresh();
        for (const wait of BOOT_REFRESH_RETRY_MS) {
          if (refreshRes.ok || isTerminal(refreshRes) || refreshRes.code === 'account_stale') break;
          await new Promise<void>((resolve) => setTimeout(resolve, wait));
          refreshRes = await tryRefresh();
        }
        if (refreshRes.ok) {
          // refresh 응답에 user 가 실려 있으면 그것으로 부팅을 끝낸다(왕복 1회 절약).
          //   payload 는 /api/auth/me 와 같은 단일 원천(getUserWithBusiness)이 만든다.
          //   폴백을 남겨두는 이유: 옛 백엔드(배포 시차)나 응답 형식 변화로 user 가 없을 때
          //   부팅이 통째로 죽으면 안 되기 때문이다 — 없으면 종전대로 /me 를 부른다.
          const inline = refreshRes.user as Record<string, unknown> | undefined;
          // ★ 고정 창은 refresh 의 user(정본 범위)를 쓰지 않는다 — 자기 워크스페이스 범위로 다시 묻는다.
          if (inline && typeof inline === 'object' && inline.id && !getPinnedWorkspace()) {
            setUser(normalizeUser(await sessionUserFrom(inline, refreshRes.deviceAsked)));
            scheduleRefresh();
          } else {
            // ★ 여기도 «세션을 끝낼 수 있는 것은 401 뿐» — refresh 는 됐는데 이 한 번이 429·5xx·끊김이면
            //   로그인된 사람이 로그인 화면으로 갔다(2026-12-23 `?ws=` 링크 연속 열기로 재현). 위 refresh 와 같은 간격으로 다시 묻는다.
            //   끝내 안 되면 종전대로 — refresh 의 user(정본 범위)로 대신 열지 않는다(다른 워크스페이스가 섞인다).
            const askMe = () => fetchMeOnce(inline?.id ? Number(inline.id) : null).catch(() => ({ data: null, transient: true }));
            let me = await askMe();
            for (const wait of BOOT_REFRESH_RETRY_MS) {
              if (me.data || !me.transient) break;
              await new Promise<void>((resolve) => setTimeout(resolve, wait));
              me = await askMe();
            }
            const meData = me.data;
            if (meData) {
              setUser(normalizeUser(meData));
              scheduleRefresh();
            }
          }
        }
      } catch { /* ignore */ }
      setIsLoading(false);
    };

    checkSession();

    // 슬립/탭전환 복귀 시 토큰 검사 — setTimeout 드리프트 흡수.
    // visibilitychange 가 fired 됐는데 토큰이 만료되었거나 곧 만료면 즉시 refresh 후 타이머 재예약.
    const onVisibilityChange = async () => {
      if (document.visibilityState !== 'visible') return;
      if (!accessToken) return;
      const remaining = tokenRemainingMs();
      // 60초 이하 남았으면 즉시 refresh (만료 직후 포함). 0 이면 이미 만료.
      //   #244 — 여기가 PWA 절전 복귀의 첫 착지점이다. 복귀 직후엔 네트워크가 아직 안 붙어 있는
      //   경우가 흔해, 1회 실패로 로그아웃시키면 정상 사용자가 죽는다. 401 일 때만 종결.
      if (remaining < 60 * 1000) {
        const ok = await refreshWithRetry();
        if (ok) {
          scheduleRefresh();
        } else {
          // refresh token 도 만료됐다면 강제 로그인
          setUser(null);
          setAccessToken(null);
          if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
          goLogin();
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 세션 만료 전역 신호 — apiFetch 반응형 refresh 실패(refresh 쿠키 만료·무효) 시 발행됨.
  //   로그인 세션이 실제로 있었던 경우에만(user 존재) 정리 후 /login 이동. 게스트/공개 표면
  //   (공유 링크 등 user 없음)은 무시해 오리다이렉트를 막는다. scheduleRefresh/visibility 실패
  //   경로와 동일한 종결 처리(goLogin)로 일관.
  useEffect(() => {
    const onSessionExpired = () => {
      if (!user) return;
      setUser(null);
      setAccessToken(null);
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      goLogin();
    };
    window.addEventListener('planq:session-expired', onSessionExpired);
    return () => window.removeEventListener('planq:session-expired', onSessionExpired);
  }, [user]);

  /** 서버가 로그인을 열어 준 뒤 — 비밀번호·이메일 코드·두 번째 확인·패스키가 같이 쓴다. next = 연결 확인 화면이 넘겨준 돌아갈 곳 */
  const completeSignIn = async (data: SignInData): Promise<void> => {
    if (data.next && data.next.startsWith('/') && !data.next.startsWith('//')) { window.location.replace(data.next); return; }
    setAccessToken(data.token);
    setUser(normalizeUser(getPinnedWorkspace() ? data.user : await sessionUserFrom(data.user)));
    scheduleRefresh();
  };

  // remember 기본값 true (기존 동작 호환). false 면 백엔드가 session cookie 설정 → 브라우저
  // 닫으면 refresh_token 사라져 자동 로그아웃. 공용 PC 사용자가 명시적 OFF 시 안전.
  const login = async (email: string, password: string, remember: boolean = true): Promise<boolean> => {
    const clientKind = detectClientKind();
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Client-Kind': clientKind },
      credentials: 'include',
      body: JSON.stringify({ email, password, remember, client_kind: clientKind }),
    });

    if (res.ok) {
      const result = await res.json();
      if (result.success && result.data) {
        await completeSignIn(result.data);
        return true;
      }
      // 비밀번호는 맞다 — 2단계 인증을 켠 사람이라 한 번 더 확인한다(화면이 잡아 두 번째 확인을 연다)
      const sf = secondFactorToken(result);
      if (sf) throw new SecondFactorNeeded(sf);
    }

    const errorResult = await res.json().catch(() => null);
    if (errorResult?.message) {
      throw new Error(errorResult.message);
    }
    return false;
  };

  // 이메일 코드 로그인 — 세션 받는 모양은 비번 로그인과 같다(서버도 같은 issueLoginSession).
  const loginWithCode = async (challenge: string, code: string, remember: boolean = true): Promise<boolean> => {
    const clientKind = detectClientKind();
    const res = await fetch('/api/auth/login-code/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Client-Kind': clientKind },
      credentials: 'include',
      body: JSON.stringify({ challenge, code, remember, client_kind: clientKind }),
    });
    if (res.status === 429) throw new Error('too_many_code_attempts');
    if (!res.ok) return false;
    const result = await res.json().catch(() => null);
    const sf = secondFactorToken(result);
    if (sf) throw new SecondFactorNeeded(sf);
    if (!result?.success || !result.data) return false;
    await completeSignIn(result.data);
    return true;
  };

  const register = async (name: string, email: string, password: string, businessName: string, opts?: { terms_accepted?: boolean; privacy_accepted?: boolean; invite_token?: string; plan_code?: string }): Promise<boolean> => {
    const clientKind = detectClientKind();
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Client-Kind': clientKind },
      credentials: 'include',
      body: JSON.stringify({
        email, password, name, business_name: businessName || undefined,
        client_kind: clientKind,
        // 가입 화면에 보이던 언어로 계정·워크스페이스를 만든다 — 빠지면 서버 기본(ko)이 되어
        //   영어 화면으로 가입한 사람이 첫 화면부터 한국어를 봤다(2026-11-03 첫 길 점검).
        default_language: (i18n.language || '').startsWith('en') ? 'en' : 'ko',
        terms_accepted: opts?.terms_accepted ?? false,
        privacy_accepted: opts?.privacy_accepted ?? false,
        // 초대 가입 — 워크스페이스 생성 skip (초대된 워크스페이스에 고객으로 합류)
        ...(opts?.invite_token ? { invite_token: opts.invite_token } : {}),
        // 체험 플랜(혼자 starter · 팀 basic · 큰 팀 pro) — 서버가 다시 거른다(모르는 값 → starter)
        ...(opts?.plan_code ? { plan_code: opts.plan_code } : {}),
      }),
    });

    if (res.ok) {
      const result = await res.json();
      if (result.success && result.data) {
        setAccessToken(result.data.token);
        setUser(normalizeUser(getPinnedWorkspace() ? result.data.user : await sessionUserFrom(result.data.user)));
        scheduleRefresh();
        return true;
      }
    }

    const errorResult = await res.json().catch(() => null);
    if (errorResult?.message) {
      throw new Error(errorResult.message);
    }
    return false;
  };

  // 로그아웃은 한 번만 돈다 — 이중 클릭·여러 경로가 겹쳐도 저장·POST·삭제가 두 번 나가지 않게 (D-C3 I2)
  const logoutInFlightRef = useRef<Promise<void> | null>(null);
  const logout = (opts?: { flush?: boolean; discardUnsaved?: boolean; next?: string; all?: boolean }): Promise<void> => {
    if (logoutInFlightRef.current) return logoutInFlightRef.current;
    const run = (async () => {
      const leavingUserId = user?.id;
      // ⓪ Q note 녹음 중이면 먼저 묻는다(services/recordingGuard). 지워진 계정(flush:false)은 막지 않는다
      if (opts?.flush !== false && !(await confirmLeaveAsync('logout'))) return;
      // ① 토큰이 살아 있는 동안 대기 중인 자동저장부터 보낸다(services/pendingSaves — 상한 3초, 넘기면 진행).
      //   여태는 입력 직후 로그아웃하면 debounce 에 걸린 입력이 타이머와 함께 사라졌다.
      if (opts?.flush !== false) await flushPendingSaves();
      // ② 범위를 골라야 저장되는 글(반복 업무 설명)이 남았으면 **멈추고 묻는다** — 아래 ④ 가 그 사람 초안을 지우므로
      //   그대로 가면 조용히 사라진다. Irene 2026-09-11 결정: "로그아웃 전에 확인" (components/Common/LeaveDecisionGuard)
      if (opts?.flush !== false && !opts?.discardUnsaved) {
        const blockers = listLeaveBlockers(leavingUserId);
        if (blockers.length) {
          try { window.dispatchEvent(new CustomEvent(LOGOUT_BLOCKED_EVENT, { detail: { count: blockers.length } })); } catch { /* noop */ }
          return;
        }
      }
      // 한 기기 여러 계정 — 이 계정만 로그아웃(이 기기의 그 계정 푸시만 지움). 다른 계정이 남으면 그 계정으로 다시 부팅.
      let remaining: number[] = [];
      // 아이폰 위젯 열쇠 — 옛 JWT 가 살아 있을 때 서버에서 끊고 키체인을 비운다(docs/IOS_WIDGET_DESIGN.md 필수 2 · 아이폰 앱만)
      try { const { revokeWidgetOnServer } = await import('../services/nativeWidget'); await revokeWidgetOnServer(getAccessToken()); } catch { /* noop */ }
      try { await (await import('../services/nativePresence')).revokePresenceOnServer(getAccessToken()); } catch { /* noop */ }
      try {
        const { currentPushTarget } = await import('../services/push');
        const target = await currentPushTarget();
        const r = await fetch('/api/auth/logout', {
          method: 'POST', credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...(opts?.all ? { all: true } : leavingUserId ? { user_id: Number(leavingUserId) } : {}), ...target }),
        });
        const j = await r.json().catch(() => null);
        remaining = Array.isArray(j?.data?.remaining) ? j.data.remaining.map(Number) : [];
      } catch { /* ignore */ }
      // 초안 — 정지(이후 언마운트 flush 가 다시 쓰지 않게) → 그 사람 초안 삭제 → 센티널 비움(같은 사람의 옛 탭·팝아웃도 멈춤)
      //   docs/DRAFT_PERSISTENCE_DESIGN.md D-C5. 공용 PC 에서 다음 사람에게 쓰던 글이 남지 않게.
      setDraftsSuppressed(true);
      purgeDraftsOf(leavingUserId);
      if (opts?.all) for (const id of knownDeviceAccountIds()) purgeDraftsOf(id);   // 모든 계정 로그아웃 — 이 기기의 다른 계정 초안도
      setDraftOwner('');
      clearPageCache();   // 다음 사용자에게 남의 목록이 한 프레임도 비치지 않게
      clearTabPin();      // 브라우저 탭 고정은 그 사람의 것 — 다음 계정이 물려받지 않게
      // 이 기기가 기억한 워크스페이스 — 다음 로그인은 «마지막에 고른 곳» 에서 새로 시작한다
      clearDeviceWorkspace(leavingUserId ? Number(leavingUserId) : null);
      if (opts?.all) for (const id of knownDeviceAccountIds()) clearDeviceWorkspace(id);
      purgeRecentOf(leavingUserId);   // 사이드바 «최근 연 것»(이 기기 기록) — 다음 사람에게 남지 않게
      if (opts?.all) for (const id of knownDeviceAccountIds()) purgeRecentOf(id);
      setUser(null);
      setAccessToken(null);
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      // 남은 계정이 있으면 그 계정으로 — 갈 곳(next)을 받았으면 버리지 않는다(Fable 2026-11-04 B11)
      if (remaining.length) { broadcastAccountSwitch(remaining[0]); rebootForAccount(opts?.next); return; }
      goLogin(opts?.next);
    })();
    logoutInFlightRef.current = run;
    return run.finally(() => { logoutInFlightRef.current = null; });
  };

  const updateUser = (userData: Partial<User>) => {
    if (!user) return;
    setUser({ ...user, ...userData });
  };

  // 서버에서 최신 유저 정보 다시 가져오기 (약관 재동의 등에서 사용)
  const refreshUser = async (): Promise<void> => {
    try {
      const meData = await fetchMe();
      if (meData) setUser(normalizeUser(meData));
    } catch (e) {
      console.error('[refreshUser] failed', e);
    }
  };

  // user.language 가 DB 에 설정돼있으면 화면 언어 자동 적용 (서버 = source of truth).
  // 새 디바이스 로그인 / 다른 브라우저 로그인 시 자동 적용. 사용자가 프로필에서 변경하면
  // ─── 초안 정리 — 정체가 확정되는 **한 곳** (docs/DRAFT_PERSISTENCE_DESIGN.md D-C5) ───
  //   login·register·OAuth(부팅 checkSession)·사칭 종료·부팅 복원이 모두 여기를 지난다.
  //   로그인 함수에만 두면 세션 만료 뒤 다른 사람 로그인·OAuth 경로가 빠진다.
  const draftSweptRef = useRef(false);
  const draftPrevUserRef = useRef<string | null>(null);
  useEffect(() => {
    if (!draftSweptRef.current) { draftSweptRef.current = true; sweepExpiredDrafts(); }
    if (!user?.id) return;                 // 로그아웃·만료는 logout() 이 처리
    if (isImpersonatingNow()) return;      // 사칭 창은 관리자 본인 초안을 지우거나 다른 탭을 멈추지 않는다
    setDraftsSuppressed(false);
    if (draftPrevUserRef.current !== String(user.id)) {
      draftPrevUserRef.current = String(user.id);
      purgeDraftsNotOwnedBy(user.id, knownDeviceAccountIds());   // 이 기기의 다른 계정 초안은 남긴다(MULTI_ACCOUNT)
      setDraftOwner(user.id);
    }
  }, [user?.id]);
  // 다른 탭에서 사용자가 바뀌면(센티널) 이 탭은 초안 저장을 멈춘다 — 같은 사람이 재로그인하면 풀린다(양방향)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== DRAFT_OWNER_KEY || !user?.id || isImpersonatingNow()) return;
      setDraftsSuppressed(String(e.newValue ?? '') !== String(user.id));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [user?.id]);

  // PUT /api/users/:id 가 user.language 를 갱신 → 이 effect 가 새 언어로 다시 changeLanguage.
  useEffect(() => {
    if (!user?.language) return;
    const lng = String(user.language).toLowerCase();
    if (lng !== 'ko' && lng !== 'en') return;
    rememberLanguage(lng);
    // 공개 주소는 계정 언어와 상관없이 주소의 언어 — 다음에 열 때의 언어만 남긴다(나갈 때 PathLanguage 가 되돌린다).
    if (publicPathLang(window.location.pathname)) return;
    if (i18n.language === lng) return;
    i18n.changeLanguage(lng);
  }, [user?.language]);

  // 멀티 롤 체크: platform_role 과 business_role 은 독립 권한. 하나라도 일치하면 통과.
  // 예: platform_admin + business_owner 겸임자는 둘 중 어느 쪽으로도 체크 가능.
  const hasRole = (...roles: string[]): boolean => {
    if (!user) return false;
    if (user.platform_role === 'platform_admin' && roles.includes('platform_admin')) return true;
    if (user.business_role === 'owner' && roles.includes('business_owner')) return true;
    if (user.business_role === 'member' && roles.includes('business_member')) return true;
    // #424 — 워크스페이스 admin(BusinessMember.role) 은 **멤버이면서 관리 권한**이 있다. 여태 어느 분기에도
    //   안 걸려 멤버 화면(설정 전체 포함)이 「접근 권한 없음」 이었다 — 서버는 admin 을 이미 허용하고 있었다.
    if (user.business_role === 'admin' && roles.includes('business_member')) return true;
    if (user.business_role === 'client' && roles.includes('client')) return true;
    // business_role 이 전혀 없는 유저도 client 로 간주 (하위 호환)
    if (!user.business_role && user.platform_role !== 'platform_admin' && roles.includes('client')) return true;
    return false;
  };

  // 워크스페이스 전환 — 백엔드에 active_business_id 영구 저장 + user 상태 갱신
  const switchWorkspace = async (businessId: number, onSwitched?: (u: User) => void): Promise<boolean> => {
    if (!user) return false;
    // 브라우저 탭 고정 중이면 «이 탭의 워크스페이스» 가 정본이 아니다 — 같은 곳을 골라도 진짜 전환(고정 풀기)으로 간다
    const tabPinned = getTabPinnedWorkspace();
    if (user.business_id === businessId && !tabPinned) return true; // 이미 active
    // Q note 녹음 중이면 먼저 묻는다 — 전환은 탭 목록·화면을 통째로 바꿔 녹음이 멈춘다(services/recordingGuard)
    if (!(await confirmLeaveAsync('workspace'))) return false;
    // 전환 POST 전에 대기 중인 자동저장을 **지금 워크스페이스로** 보낸다 — 전환 뒤에 나가면 새 범위로 가거나 409 로 막힌다
    await flushPendingSaves();
    // ★ 요청을 보내기 **전에** 표시한다(2026-10-09). 응답 뒤에 표시하면 그 사이 도착한 신호를
    //   WorkspaceSyncGuard 가 "다른 곳에서 바뀌었다" 로 읽고 이 창을 다시 부팅한다 — 관리자 화면에서는
    //   **제자리** 재부팅이라 워크스페이스를 골랐는데 /admin 에 남았다(--suite crash185 간헐 실패).
    markSwitching();
    // 고정을 먼저 푼다 — 응답 user 는 정본 범위다. 실패하면 되돌린다.
    if (tabPinned) clearTabPin();
    const restorePin = () => { if (tabPinned) { try { sessionStorage.setItem('pq_tab_ws', String(tabPinned)); } catch { /* noop */ } } };
    try {
      const res = await apiFetch('/api/auth/switch-workspace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ business_id: businessId }),
      });
      if (!res.ok) { clearSwitching(); restorePin(); return false; }
      const body = await res.json();
      if (!body.success || !body.data) { clearSwitching(); restorePin(); return false; }
      clearPageCache();   // 워크스페이스가 바뀌면 앞 워크스페이스 캐시는 전부 무효
      // ★ 2026-09-11 (C4) — 누른 창은 자기가 보낸 전파를 다시 받지 않는다(이중 리로드 방지).
      //   같은 브라우저의 다른 창(팝아웃·핀·다른 탭)에는 채널로 즉시 간다. 다른 기기는 바뀌지 않는다(기기별 워크스페이스).
      markSwitching();
      writeDeviceWorkspace(Number(user.id), businessId);   // 알리기 **전에** — 따라오는 창이 다시 뜰 때 이 값을 읽는다
      broadcastWorkspaceSwitch(Number(user.id), businessId);
      const nextUser = normalizeUser(body.data);
      setUser(nextUser);
      onSwitched?.(nextUser);
      return true;
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error('[switchWorkspace] failed', e);
      clearSwitching();
      restorePin();
      return false;
    }
  };

  const isAuthenticated = !!user;

  return (
    <AuthContext.Provider value={{ user, isAuthenticated, isLoading, login, loginWithCode, completeSignIn, register, logout, updateUser, refreshUser, hasRole, switchWorkspace }}>
      {children}
    </AuthContext.Provider>
  );
};

export default AuthContext;
