import React, { useState, useEffect } from 'react';
import { startAuthRedirect } from '../../services/oauth';
import { useAddAccountMode, AddAccountCancel, useAddAccountErrors } from './addAccountMode';
import GoogleAuthButton from '../../components/Auth/GoogleAuthButton';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { mapApiError } from '../../utils/apiError';
import styled from 'styled-components';
import { useAuth } from '../../contexts/AuthContext';
import { isNativeApp, isDesktopApp } from '../../services/native';
import LangSwitch from '../../components/Common/LangSwitch';
import { foreignWorkspaceOf, enterWorkspaceLink, splitWorkspaceParam } from '../../utils/workspaceLink';
import { isAppSurface } from '../../utils/popout';
import { Form, InputGroup, Input, Button, ErrorMessage, ModeSwitch } from './loginFormParts';
import EmailCodeLogin from './EmailCodeLogin';
import { useSecondFactorEntry } from './useSecondFactorEntry';
import { secondFactorToken } from '../../utils/secondFactor';

const Container = styled.div`
  /* dvh (dynamic viewport height) — iOS Safari 의 가변 주소창 포함 정확한 화면 높이.
     vh fallback 은 옛 브라우저 안전망. */
  min-height: 100vh;
  min-height: 100dvh;
  background: linear-gradient(180deg, #F8FAFC 0%, #E2E8F0 100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 20px;

  @media (max-width: 768px) {
    /* 모바일은 카드 박스 없이 풀스크린 — Container 자체가 폼 배경.
       padding 0 으로 LoginBox 가 가장자리까지 차지. */
    padding: 0;
    background: #FFFFFF;
    /* 모바일은 정확히 "가시영역" 만큼. 100dvh 는 네이티브 WebView 에서 실제보다 몇 px 커져
       body 를 스크롤 가능하게 만들고 iOS 고무줄을 유발한다(운영 실측 2026-08-25).
       --vvh 는 main.tsx 가 visualViewport.height 로 계속 sync 하는 값이라 항상 정확하다.
       height 고정 대신 min-height — 키보드가 올라와 가시영역이 줄면 내용이 잘리지 않고
       스크롤로 넘어가야 한다. */
    height: auto;
    min-height: var(--vvh, 100dvh);
  }
`;

// 언어 바꾸기 줄 — 카드 위 오른쪽(폰은 풀스크린 카드 위, 상태바 아래). 2026-12-08 외국인 사용성.
const LangRow = styled.div`
  width: 100%; max-width: 900px;
  display: flex; justify-content: flex-end;
  margin-bottom: 8px;
  @media (max-width: 768px) {
    padding: calc(var(--pq-safe-top, 0px) + 8px) 12px 0;
    margin-bottom: 0;
  }
`;

const LoginBox = styled.div`
  background: white;
  border-radius: 20px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
  width: 100%;
  max-width: 900px;
  display: flex;
  overflow: hidden;

  @media (max-width: 768px) {
    flex-direction: column;
    max-width: 100%;
    /* 모바일 풀스크린 — 카드 시각 효과 제거 */
    border-radius: 0;
    box-shadow: none;
    height: 100%;
  }
`;

const LeftSection = styled.div`
  flex: 1;
  background: linear-gradient(180deg, #0D9488 0%, #134E4A 100%);
  padding: 60px 48px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  text-align: center;
  min-height: 480px;

  @media (max-width: 768px) {
    /* 모바일 — 짧은 헤더로 (로고만). 폼이 주인. */
    /* ★ 헤더가 없는 화면이라 상단 안전영역을 **여기서** 비켜줘야 한다.
       노치(47~59px) 아래로 로고가 내려오지 않으면 잘려 보인다(2026-09-04 Irene 신고).
       웹·PWA 는 --pq-safe-top 이 0 이라 회귀 0. */
    /* ★ 2026-10-22 (Irene: "로그인 화면이 상단이 쓸데없이 높아서 로그인 입력과 연결 버튼들이 아래로 가려지는데")
       — 폰 머리가 185px(앱은 상태바까지 240px 이상)이라 375×667 에서 구글 버튼이 화면 끝에 걸렸다.
       로고 한 줄(약 80px)로 줄이고 설명 문단은 폰에서 뺀다(회원가입 화면과 같은 판단 — 폼이 주인). */
    padding: calc(14px + var(--pq-safe-top, 0px)) 24px 14px;
    min-height: auto;
    flex: 0 0 auto;
  }
`;

const BrandHome = styled(Link)`
  display: inline-block;
  border-radius: 8px;
  &:focus-visible { outline: 2px solid #fff; outline-offset: 4px; }
`;
const BrandLogo = styled.img`
  width: 100%;
  max-width: 200px;
  height: auto;
  display: block;
  margin: 0 auto 16px;
  user-select: none;

  @media (max-width: 768px) {
    max-width: 120px;
    margin-bottom: 0;
  }
`;

const BrandDescription = styled.p`
  color: rgba(204, 251, 241, 0.6);
  font-size: 0.8125rem;
  margin-top: 24px;
  max-width: 260px;
  line-height: 1.5;
  @media (max-width: 768px) { display: none; }
`;

const RightSection = styled.div`
  flex: 1;
  padding: 60px 48px;
  display: flex;
  flex-direction: column;
  justify-content: center;

  @media (max-width: 768px) {
    /* 폼이 길어도 RightSection 안에서만 스크롤 — Container 자체는 fixed.
       safe-area-inset-bottom 으로 iOS 홈바 영역 보정. */
    /* 아래 여백 — 우하단 도움말 버튼(FAB)이 마지막 줄(구글·애플 버튼·링크)을 덮지 않게 끝까지 올릴 수 있는 만큼 */
    padding: 22px 24px calc(88px + var(--pq-safe-bottom, 0px));
    flex: 1 1 auto;
    overflow-y: auto;
    justify-content: flex-start;
  }
`;

const FormTitle = styled.h2`
  font-size: 1.5rem;
  font-weight: 700;
  color: #0F172A;
  margin: 0 0 8px 0;
`;

const FormSubtitle = styled.p`
  font-size: 0.875rem;
  color: #475569;
  margin: 0 0 32px 0;
  @media (max-width: 768px) { margin-bottom: 20px; }
`;

const RecoverBanner = styled.div`
  display: flex; flex-direction: column; gap: 10px;
  background: #fffbeb; border: 1px solid #fde68a; border-radius: 10px;
  padding: 14px 16px; margin: 0 0 20px;
`;
const RecoverText = styled.p`font-size: 0.8125rem; color: #92400e; margin: 0; line-height: 1.5;`;
const RecoverBtn = styled.button`
  align-self: flex-start; height: 38px; padding: 0 16px; border-radius: 8px;
  border: none; background: #d97706; color: #fff; font-size: 0.8125rem; font-weight: 700; cursor: pointer;
  &:hover:not(:disabled) { background: #b45309; }
  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;




const PasswordWrapper = styled.div`
  position: relative;
  display: flex;
  align-items: center;
`;

const PasswordToggle = styled.button`
  position: absolute;
  right: 14px;
  background: none;
  border: none;
  cursor: pointer;
  padding: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #94A3B8;
  transition: color 0.2s;

  &:hover {
    color: #475569;
  }

  svg {
    width: 20px;
    height: 20px;
  }
`;



const RememberRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: -8px;
`;
const RememberCheckbox = styled.input`
  width: 16px;
  height: 16px;
  accent-color: #14B8A6;
  cursor: pointer;
  margin: 0;
`;
const RememberLabel = styled.label`
  font-size: 0.8125rem;
  font-weight: 500;
  color: #334155;
  cursor: pointer;
  user-select: none;
`;
const RememberHint = styled.p`
  margin: -16px 0 0 24px;
  font-size: 0.6875rem;
  color: #94A3B8;
  line-height: 1.4;
`;

const DevPanel = styled.div`
  margin-top: 20px;
  padding: 16px;
  background: #FFF7ED;
  border: 1px dashed #FB923C;
  border-radius: 12px;
`;

const DevPanelTitle = styled.div`
  font-size: 0.75rem;
  font-weight: 700;
  color: #9A3412;
  margin-bottom: 4px;
  letter-spacing: 0.5px;
  text-transform: uppercase;
`;

const DevPanelHint = styled.div`
  font-size: 0.6875rem;
  color: #9A3412;
  opacity: 0.8;
  margin-bottom: 12px;
`;

const DevRoleGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
`;

const DevRoleBtn = styled.button`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 8px 10px;
  background: #FFFFFF;
  border: 1px solid #FED7AA;
  border-radius: 8px;
  cursor: pointer;
  text-align: left;
  font-size: 0.75rem;
  color: #0F172A;
  transition: all 0.15s;

  strong {
    font-weight: 600;
    color: #0F172A;
    font-size: 0.75rem;
    margin-bottom: 1px;
  }
  span {
    color: #64748B;
    font-size: 0.625rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }

  &:hover {
    border-color: #FB923C;
    background: #FFF7ED;
    transform: translateY(-1px);
  }
  &:active { transform: translateY(0); }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;

const Divider = styled.div`
  width: 100%;
  height: 1px;
  background: #E2E8F0;
  margin: 24px 0;
`;

const BottomLinks = styled.div`
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: center;
  font-size: 0.875rem;
  color: #475569;

  a {
    color: #0D9488;
    text-decoration: none;
    font-weight: 500;
    &:hover { text-decoration: underline; color: #0F766E; }
  }
`;

// «회원가입» 링크 — 계정 추가(?add=1) 중이면 가입 화면도 계정 추가로 연다(지금 계정을 남긴 채 새 계정을 만든다).
//   빠뜨리면 가입 화면이 «이미 로그인됨» 으로 보고 대시보드로 돌려보내 새 계정을 만들 길이 없었다(2026-11-03).
function registerHref(redirect: string | null, adding: boolean): string {
  const q = new URLSearchParams();
  if (adding) q.set('add', '1');
  if (redirect) q.set('redirect', redirect);
  const qs = q.toString();
  return qs ? `/register?${qs}` : '/register';
}

const LoginPage: React.FC = () => {
  const { t } = useTranslation('auth');
  const { t: tErr } = useTranslation('errors');
  const navigate = useNavigate();
  const location = useLocation();
  // 돌아갈 곳(?redirect · 공개 페이지가 보내는 ?next) — 구글·애플 로그인과 «회원가입» 링크에도 실어 보낸다(0-F F-2).
  //   검증은 아래 착지 로직과 서버(safeRedirectPath)가 한다. 여기서는 나르기만 한다.
  //   주소에 없으면 ProtectedRoute 가 router state(from)에 실어 보낸 곳을 쓴다 — 빠지면 구글·애플 로그인 뒤 /inbox 로 떨어져
  //   AI 앱 연결 팝업(/connect/agent)에 앱 전체가 팝업 크기로 떴다(2026-12-07).
  const redirectParam = (() => {
    const q = new URLSearchParams(location.search);
    const fromLoc = (location.state as { from?: { pathname?: string; search?: string; hash?: string } } | null)?.from;
    const fromPath = fromLoc?.pathname ? `${fromLoc.pathname}${fromLoc.search || ''}${fromLoc.hash || ''}` : null;
    return q.get('redirect') || q.get('next') || fromPath || null;
  })();
  const { login, logout, user, isAuthenticated, isLoading: authLoading, switchWorkspace } = useAuth();
  const wsSwitchingRef = React.useRef(false);   // 전환 뒤 다시 로드되기 전에 이 effect 가 또 이동하지 않게
  // 한 기기 여러 계정 — «계정 추가»(?add=1). 로그인된 채로 이 화면을 쓴다(기존 계정은 그대로 남는다).
  const add = useAddAccountMode(user, isAuthenticated, authLoading);
  const addErr = useAddAccountErrors();
  // 계정 추가 중이면 제출 직전에 의도를 다시 남긴다 — 못 남기면 보통 로그인이 되어 다른 계정이 지워지므로 멈춘다
  const addGate = async (forEmail?: string): Promise<boolean> => {
    if (!add.active) return true;
    if (forEmail && add.isCurrentEmail(forEmail)) { setError(addErr.same); return false; }
    const r = await add.ensureIntent();
    if (r) { setError(r === 'limit' ? addErr.limit : addErr.failed); return false; }
    return true;
  };
  const startOauth = async (url: string) => { setError(''); if (await addGate()) await startAuthRedirect(url); };
  const [email, setEmail] = useState(() => add.prefillEmail);
  const [password, setPassword] = useState('');
  // 로그인 상태 유지 — default ON (Slack/Google/GitHub 표준).
  // OFF 시 백엔드가 session cookie 발급 → 브라우저 닫으면 자동 로그아웃 (공용 PC 안전).
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  // 탈퇴 유예 중 복구 (account_deleted_pending)
  const [recoverPending, setRecoverPending] = useState(false);
  const [recovering, setRecovering] = useState(false);
  // 이메일 6자리 코드 로그인 모드(docs/EMAIL_CODE_LOGIN_DESIGN.md) — 비밀번호·구글·애플은 그대로
  const [codeMode, setCodeMode] = useState(false);
  // 2단계 인증 — 두 번째 확인·패스키 로그인·켜기 권하기(useSecondFactorEntry)
  const second = useSecondFactorEntry({ before: () => addGate(), setError, error, remember, adding: add.active });

  // ★ OAuth 실패 사유를 **화면이 말한다** (2026-09-06).
  //   서버는 실패하면 `/login?oauth_error=…` 로 보내고, 프론트도 세 곳(no_token·storage_failed·
  //   native_exchange)에서 같은 파라미터를 붙인다. 그런데 **읽는 곳이 0곳**이라 로그인 화면이
  //   아무 말 없이 되돌아왔다 — 사용자에겐 "그냥 안 됨" 이다
  //   (memory feedback_produced_link_no_consumer: 만드는 곳 4곳, 읽는 곳 0곳).
  //   ★ 서버 코드를 그대로 뿌리지 않는다 — 뜻 없는 영어 한 단어가 된다. 사유별 우리말/영어로.
  useEffect(() => {
    const code = new URLSearchParams(location.search).get('oauth_error');
    if (!code) return;
    const known: Record<string, string> = {
      invalid_state: t('login.oauthErr.invalidState', { defaultValue: '로그인 시간이 초과됐어요. 다시 시도해 주세요.' }) as string,
      access_denied: t('login.oauthErr.denied', { defaultValue: 'Google 로그인이 취소됐습니다.' }) as string,
      email_not_verified: t('login.oauthErr.unverified', { defaultValue: '이메일이 확인되지 않은 Google 계정입니다.' }) as string,
      code_already_used: t('login.oauthErr.used', { defaultValue: '이미 사용된 로그인 링크예요. 다시 시도해 주세요.' }) as string,
      invalid_or_expired_code: t('login.oauthErr.expired', { defaultValue: '로그인 링크가 만료됐어요. 다시 시도해 주세요.' }) as string,
      account_unavailable: t('login.oauthErr.unavailable', { defaultValue: '사용할 수 없는 계정입니다. 관리자에게 문의해 주세요.' }) as string,
      account_suspended: t('login.oauthErr.unavailable', { defaultValue: '사용할 수 없는 계정입니다. 관리자에게 문의해 주세요.' }) as string,
      not_linked: t('login.oauthErr.notLinked') as string,
      device_revoked: t('login.oauthErr.deviceRevoked') as string,
      native_exchange: t('login.oauthErr.nativeExchange', { defaultValue: '앱으로 로그인 정보를 넘기지 못했어요. 다시 시도해 주세요.' }) as string,
      invalid_request: t('login.oauthErr.generic', { defaultValue: 'Google 로그인을 마치지 못했어요. 다시 시도해 주세요.' }) as string,
    };
    // 애플 로그인(2026-09-21) — 서버가 `oauth_provider=apple` 을 같이 붙인다. 문구가 "Google" 이면 거짓이다.
    const isApple = new URLSearchParams(location.search).get('oauth_provider') === 'apple';
    const appleKnown: Record<string, string> = {
      user_cancelled_authorize: t('login.oauthErr.appleDenied', { defaultValue: 'Apple 로그인이 취소됐습니다.' }) as string,
      email_missing: t('login.oauthErr.emailMissing', { defaultValue: 'Apple 계정의 이메일을 받지 못했어요. 다시 시도해 주세요.' }) as string,
      apple_not_configured: t('login.oauthErr.appleOff', { defaultValue: 'Apple 로그인이 아직 준비되지 않았어요. 다른 방법으로 로그인해 주세요.' }) as string,
      invalid_state: known.invalid_state,
      account_suspended: known.account_suspended,
      not_linked: known.not_linked,
    };
    const genericMsg = isApple
      ? t('login.oauthErr.appleGeneric', { defaultValue: 'Apple 로그인을 마치지 못했어요. 다시 시도해 주세요.' }) as string
      : t('login.oauthErr.generic', { defaultValue: 'Google 로그인을 마치지 못했어요. 다시 시도해 주세요.' }) as string;
    setError((isApple ? appleKnown[code] : known[code]) || genericMsg);
    // 한 번 보여준 뒤 주소에서 지운다 — 새로고침 때마다 다시 뜨지 않게.
    const next = new URLSearchParams(location.search);
    next.delete('oauth_error');
    next.delete('oauth_provider');
    navigate({ pathname: location.pathname, search: next.toString() }, { replace: true });
  }, [location.search, location.pathname, navigate, t]);

  // dev 환경에서만 퀵로그인 패널 노출. 프로덕션(planq.kr)에서는 숨김.
  const isDev = typeof window !== 'undefined' && (
    window.location.hostname === 'dev.planq.kr' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1'
  );
  const DEV_ACCOUNTS = [
    { label: t('login.devPanel.admin', '플랫폼 관리자'), email: 'admin@test.planq.kr' },
    { label: t('login.devPanel.owner', '워크스페이스 관리자'), email: 'owner@test.planq.kr' },
    { label: t('login.devPanel.member1', '멤버 · 이디자'), email: 'member1@test.planq.kr' },
    { label: t('login.devPanel.member2', '멤버 · 박개발'), email: 'member2@test.planq.kr' },
    { label: t('login.devPanel.client', '고객 · 최고객'), email: 'client@test.planq.kr' },
  ];
  const DEV_PASSWORD = 'Test1234!';

  const handleQuickLogin = async (devEmail: string) => {
    setEmail(devEmail);
    setPassword(DEV_PASSWORD);
    setError('');
    setIsLoading(true);
    try {
      // 기존 세션이 남아있으면 선 제거 (쿠키/토큰 충돌 방지) — logout API 실패해도 진행
      //   계정 추가(?add=1)에서는 지우지 않는다 — 지금 계정을 남긴 채 하나 더 넣는 화면이다.
      if (isAuthenticated && !add.active) {
        try { await logout(); } catch { /* noop */ }
      }
      if (!(await addGate(devEmail))) { setIsLoading(false); return; }
      // 직접 fetch — AuthContext state 경합 피함
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: devEmail, password: DEV_PASSWORD }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || `HTTP ${res.status}`);
      }
      const sf = secondFactorToken(await res.clone().json().catch(() => null));
      if (sf) { second.open(sf); setIsLoading(false); return; }
      // full page nav — SPA state 전부 리셋 (세션 쿠키는 그대로 유지)
      //   돌아갈 곳(redirectParam)이 있으면 그리로 — 아래 착지 effect 와 같은 검증. 늘 /dashboard 로 가면
      //   폰 폭(셸 모드)에서는 AI 앱 연결 동의(/connect/agent)로 돌아오지 못했다(탭 모드만 ModeGate 가 딥링크를 다시 열었다, 2026-12-10).
      const quickTarget = redirectParam && redirectParam.startsWith('/') && !redirectParam.startsWith('//')
        && !redirectParam.includes('javascript:') && !redirectParam.startsWith('/login') && !redirectParam.startsWith('/register')
        ? redirectParam : '/dashboard';
      window.location.href = quickTarget;
    } catch (err: unknown) {
      // eslint-disable-next-line no-console
      console.error('[DevQuickLogin] failed', { email: devEmail, err });
      setError(mapApiError(err, tErr));
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (second.holding()) return;   // 2단계 인증을 권하는 중 — 고르면 이어서 간다
    if (add.active) return;   // 계정 추가 — 머무르고, 새 계정으로 들어오면 useAddAccountMode 가 다시 부팅한다
    if (!authLoading && isAuthenticated && user) {
      // 사이클 N+52 — state.from 의 pathname + search + hash 모두 보존.
      // PWA Share Target 시나리오: 미인증 사용자가 외부 앱에서 공유 → /share-receive?shared=1
      // 진입 → 로그인 후 ?shared=1 query 잃으면 SW Cache 안 읽어 빈 페이지 노출.
      // 돌아갈 곳 = redirectParam(?redirect · ?next · state.from 순) — 구글·애플 버튼과 같은 한 벌.
      // `redirect` 가 정본이지만 공개 페이지 몇 곳(PublicFilePage·PublicTaskPage·PublicCalendarEventPage)이
      //   `?next=` 로 보낸다 — 여태 읽지 않아 로그인 뒤 조용히 대시보드로 떨어졌다(2026-09-24 Fable 보안 점검 관찰).
      //   모두 **아래 같은 검증**(`/` 시작 · `//` 금지 · `javascript:` 금지)을 지난다 — 인자 이름만 여럿이다.
      const target = redirectParam;
      const isValidPath = target && target.startsWith('/') && !target.startsWith('//') && !target.includes('javascript:');
      if (isValidPath && !target.startsWith('/login') && !target.startsWith('/register')) {
        // 다른 워크스페이스 링크(?ws=)를 들고 로그인했으면 그 워크스페이스로 전환해 연다(utils/workspaceLink — ModeGate 와 같은 판정)
        if (wsSwitchingRef.current) return;
        if (foreignWorkspaceOf(target, user)) {
          wsSwitchingRef.current = true;
          // 브라우저 탭 — 전환하지 않고 그 주소로 문서를 다시 연다. 부팅 판정 한 곳(utils/popout seedTabPinFromBootUrl)이
          //   이 탭만 그 워크스페이스로 고정한다(정본·데스크탑 앱 그대로 · 2026-12-15).
          if (!isAppSurface()) { window.location.replace(target); return; }
          void enterWorkspaceLink(target, user, switchWorkspace).then((reloading) => {
            if (reloading) return;
            wsSwitchingRef.current = false;
            navigate(splitWorkspaceParam(target).clean, { replace: true });
          });
          return;
        }
        navigate(splitWorkspaceParam(target).clean, { replace: true });
      } else {
        // P3 — 고객의 착지는 홈(창구의 app 모드)이다. 멤버·오너는 종전대로 대시보드.
        navigate(user.business_role === 'client' ? '/home' : '/dashboard', { replace: true });
      }
    }
  }, [authLoading, isAuthenticated, user, navigate, location, redirectParam, switchWorkspace, add.active, second.nudging]);   // eslint-disable-line react-hooks/exhaustive-deps

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      if (!(await addGate(email))) return;
      second.arm();
      const success = await login(email, password, remember);
      if (!success) {
        second.disarm();
        // 탈퇴 유예 중인지 확인 — 맞으면 복구 안내 (login 은 boolean 만 반환하므로 직접 조회)
        try {
          const res = await fetch('/api/auth/login', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password }),
          });
          const body = await res.json().catch(() => ({}));
          if (res.status === 403 && body?.code === 'account_deleted_pending') {
            setRecoverPending(true);
            setError('');
            return;
          }
        } catch { /* noop */ }
        setError(t('login.errorInvalid'));
      }
    } catch (err: unknown) {
      second.disarm();
      if (!second.caught(err)) setError(mapApiError(err, tErr));
    } finally {
      setIsLoading(false);
    }
  };

  const handleRecover = async () => {
    setRecovering(true);
    setError('');
    try {
      const res = await fetch('/api/auth/deletion-recover', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) { setError(t('login.recoverFailed', '복구하지 못했습니다. 이메일·비밀번호를 확인하세요.')); return; }
      // 복구 성공 → 정상 로그인
      const success = await login(email, password, remember);
      if (!success) setError(t('login.errorInvalid'));
    } catch (err: unknown) {
      if (!second.caught(err)) setError(t('login.recoverFailed', '복구하지 못했습니다. 이메일·비밀번호를 확인하세요.'));
    } finally { setRecovering(false); }
  };

  return (
    <Container>
      <LangRow><LangSwitch /></LangRow>
      <LoginBox>
        <LeftSection>
          {/* ★ 로고는 홈으로 가는 길이다 (Irene 2026-09-05 "로그인 페이지에서 다시 홈으로 갈 수가 없어").
              왼쪽 패널은 좁은 화면에서 숨으므로 아래 BottomLinks 에도 같은 길을 둔다. */}
          <BrandHome to="/" aria-label="PlanQ">
            <BrandLogo src="/planQ-slogan_white.svg" alt="PlanQ" />
          </BrandHome>
          <BrandDescription>
            {t('brand.description')}
          </BrandDescription>
        </LeftSection>

        <RightSection>
          <FormTitle>{second.title || (add.active ? t('login.addTitle', '계정 추가') : t('login.title'))}</FormTitle>
          {second.title ? null : <FormSubtitle>{add.active ? t('login.addSubtitle', { name: add.fromName, defaultValue: '{{name}} 계정은 그대로 두고 다른 계정으로 로그인해요. 프로필 메뉴에서 눌러 바꿀 수 있어요.' }) : t('login.subtitle')}</FormSubtitle>}
          {add.active && <AddAccountCancel />}

          {second.screen || (<>
          {codeMode ? (
            <EmailCodeLogin
              initialEmail={email}
              remember={remember}
              beforeVerify={async (em) => { const ok = await addGate(em); if (ok) second.arm(); return ok; }}
              onBack={(em) => { if (em) setEmail(em); setError(''); setCodeMode(false); }}
              onThrown={second.caught}
              outerError={error}
            />
          ) : (<>
          {recoverPending && (
            <RecoverBanner>
              <RecoverText>{t('login.recoverPending', '이 계정은 탈퇴 유예 중입니다. 지금 복구하면 계속 사용할 수 있습니다.')}</RecoverText>
              <RecoverBtn type="button" onClick={handleRecover} disabled={recovering}>
                {recovering ? t('login.recovering', '복구 중…') : t('login.recoverNow', '계정 복구하기')}
              </RecoverBtn>
            </RecoverBanner>
          )}

          <Form onSubmit={handleSubmit}>
            <InputGroup>
              <Input
                type="text"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('login.emailPlaceholder')}
                required
                autoComplete="username"
              />
            </InputGroup>

            <InputGroup>
              <PasswordWrapper>
                <Input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('login.passwordPlaceholder')}
                  required
                  autoComplete="current-password"
                />
                <PasswordToggle type="button" onClick={() => setShowPassword(!showPassword)} tabIndex={-1}>
                  {showPassword ? (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24"/>
                      <line x1="1" y1="1" x2="23" y2="23"/>
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                      <circle cx="12" cy="12" r="3"/>
                    </svg>
                  )}
                </PasswordToggle>
              </PasswordWrapper>
            </InputGroup>

            <RememberRow>
              <RememberCheckbox
                type="checkbox"
                id="login-remember"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
              <RememberLabel htmlFor="login-remember">
                {t('login.rememberMe', '로그인 상태 유지')}
              </RememberLabel>
            </RememberRow>
            <RememberHint>
              {t('login.rememberHint', '공용 컴퓨터에서는 해제하세요. 해제 시 브라우저 닫으면 자동 로그아웃.')}
            </RememberHint>

            {error && <ErrorMessage>{error}</ErrorMessage>}

            <Button type="submit" disabled={isLoading}>
              {isLoading ? t('login.submitting') : t('login.submit')}
            </Button>
          </Form>
          <ModeSwitch type="button" onClick={() => { setError(''); setRecoverPending(false); setCodeMode(true); }} data-testid="login-mode-code">
            {t('login.code.useCode', '이메일로 코드 받아 로그인')}
          </ModeSwitch>
          </>)}
          {second.passkeyButton}

          {/* OAuth 로그인 (Google) — N+70.
              네이티브 앱: initiate 에 ?client=native → callback 이 일회용 code-exchange 딥링크로 분기(H-2).
              시스템 브라우저(SFSafariViewController)로 로그인 후 앱 복귀 시 세션이 WebView 에 심긴다. */}
          {/* 로그인·회원가입 공용 버튼 — components/Auth/GoogleAuthButton */}
          <GoogleAuthButton onStart={(u) => { void startOauth(u); }} disabled={isLoading} redirect={redirectParam} />
          </>)}

          {isDev && !second.screen && (
            <DevPanel>
              <DevPanelTitle>{t('login.devPanel.title', '개발 테스트 계정')}</DevPanelTitle>
              <DevPanelHint>{t('login.devPanel.hint', '클릭하면 즉시 로그인됩니다 · 비밀번호: Test1234!')}</DevPanelHint>
              <DevRoleGrid>
                {DEV_ACCOUNTS.map((a) => (
                  <DevRoleBtn
                    key={a.email}
                    type="button"
                    disabled={isLoading}
                    onClick={() => handleQuickLogin(a.email)}
                  >
                    <strong>{a.label}</strong>
                    <span>{a.email}</span>
                  </DevRoleBtn>
                ))}
              </DevRoleGrid>
            </DevPanel>
          )}

          {!second.screen && <><Divider />

          <BottomLinks>
            {/* App Store 3.1.3(f) — 앱은 조직 계정용 로그인 전용이다. 앱에서는 공개 가입 길을 두지 않는다
                (초대 링크 가입은 /register?redirect=/invite/… 로 그대로 — RegisterPage). 2026-11-29 Fable 판정 가) */}
            {isNativeApp()
              ? <span data-testid="login-native-note">{t('login.nativeMembersOnly', 'PlanQ 계정이 있는 조직 구성원용 앱입니다. 계정으로 로그인하세요.')}</span>
              : <span>{t('login.noAccount')} <Link data-testid="login-register-link" to={registerHref(redirectParam, add.active)}>{t('login.signUp')}</Link></span>}
            <span><Link to="/forgot-password">{t('login.forgotPassword', '비밀번호를 잊으셨나요?')}</Link></span>
            {/* 좁은 화면에서는 왼쪽 브랜드 패널이 숨는다 — 홈으로 가는 길을 여기에도 둔다(앱에는 홈이 없다 — 로그인으로 돌아온다). */}
            {!isNativeApp() && !isDesktopApp() && <span><Link to="/">{t('login.backHome', { defaultValue: '← PlanQ 홈으로' }) as string}</Link></span>}
          </BottomLinks></>}
        </RightSection>
      </LoginBox>
    </Container>
  );
};

export default LoginPage;
