import React, { useState, useEffect, useRef } from 'react';
import LangSwitch from '../../components/Common/LangSwitch';
import { useNavigate, useLocation, Link, Navigate } from 'react-router-dom';
import { isNativeApp, isDesktopApp } from '../../services/native';
import { useTranslation } from 'react-i18next';
import { uiPublicPath } from '../../utils/uiPublicPath';
import TrustNote from '../../components/Common/TrustNote';
import { startAuthRedirect } from '../../services/oauth';
import { finishSignup } from '../../services/marketingTags';
import GoogleAuthButton from '../../components/Auth/GoogleAuthButton';
import { parseTrialPlan } from '../../components/Auth/TrialPlanPicker';
import { isSignupStartPath } from '../../utils/welcomeGate';
import styled from 'styled-components';
import { useAuth } from '../../contexts/AuthContext';
import { mapApiError } from '../../utils/apiError';
import { useAddAccountMode, AddAccountCancel, useAddAccountErrors } from '../Login/addAccountMode';
import { rebootForAccount, forgetBootScope } from '../../services/accounts';
import { readReferralCode } from '../../utils/referralCode';
import { REFERRAL_PUBLIC } from '../../utils/referralPolicy';

const Container = styled.div`
  min-height: 100vh;
  background: linear-gradient(180deg, #F8FAFC 0%, #E2E8F0 100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 20px;
  /* 동의 카드(MarketingTags)가 떠 있으면 그 높이만큼 바닥 여백 — 카드가 약관·버튼을 덮지 않게 */
  padding-bottom: calc(20px + var(--pq-consent-h, 0px));

  /* 모바일: 내용이 뷰포트보다 크면 flex 중앙정렬은 상단이 잘려(스크롤로 위로 못 감)
     회원가입 폼 상단이 사라진다. 상단정렬 + 상하 여백으로 폼 전체 도달 가능하게. */
  @media (max-width: 768px) {
    justify-content: flex-start;
    padding: 16px 12px calc(24px + var(--pq-safe-bottom, 0px) + var(--pq-consent-h, 0px));
  }
`;

// 언어 바꾸기 줄 — 카드 위 오른쪽. 고른 언어가 가입 때 계정 언어(default_language)로 간다. 2026-12-08 외국인 사용성.
const LangRow = styled.div`
  width: 100%; max-width: 900px;
  display: flex; justify-content: flex-end;
  margin-bottom: 8px;
`;

const RegisterBox = styled.div`
  background: white;
  border-radius: 20px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
  width: 100%;
  max-width: 900px;
  display: flex;
  overflow: hidden;

  @media (max-width: 768px) {
    flex-direction: column;
    max-width: 440px;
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

  /* 모바일: 폼이 먼저 보이도록 브랜드 헤더를 컴팩트하게. FeatureList 는 숨김
     (회원가입 란이 위 마케팅에 밀려 안 보인다는 피드백). */
  @media (max-width: 768px) {
    /* 로그인과 같은 이유 — 헤더 없는 화면이라 상단 안전영역을 여기서 비켜준다(2026-09-04) */
    /* 2026-10-22 로그인과 같은 높이로 줄였다 — 폰에서 머리가 폼을 아래로 밀지 않게 */
    padding: calc(14px + var(--pq-safe-top, 0px)) 24px 14px;
  }
`;

const BrandLogo = styled.div`
  font-size: 2.5rem;
  font-weight: 800;
  color: #FFFFFF;
  letter-spacing: -1px;
  margin-bottom: 16px;
  @media (max-width: 768px) { font-size: 2rem; margin-bottom: 4px; }

  span {
    color: #5EEAD4;
  }
`;

const BrandTagline = styled.p`
  color: #CCFBF1;
  font-size: 1rem;
  line-height: 1.6;
  margin: 0;
  max-width: 280px;
`;

const FeatureList = styled.ul`
  /* 모바일에서는 상단 마케팅이 폼을 밀어내지 않도록 숨김 */
  @media (max-width: 768px) { display: none; }
  list-style: none;
  padding: 0;
  margin: 32px 0 0 0;
  text-align: left;
`;

const FeatureItem = styled.li`
  color: #CCFBF1;
  font-size: 0.875rem;
  padding: 8px 0;
  display: flex;
  align-items: center;
  gap: 10px;

  svg {
    color: #5EEAD4;
    flex-shrink: 0;
  }
`;

const RightSection = styled.div`
  flex: 1;
  padding: 48px;
  display: flex;
  flex-direction: column;
  justify-content: center;

  @media (max-width: 768px) {
    padding: 28px 24px 32px;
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
  margin: 0 0 28px 0;
`;

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 18px;
`;

const InputGroup = styled.div`
  display: flex;
  flex-direction: column;
`;

const Input = styled.input<{ $hasError?: boolean }>`
  padding: 12px 16px;
  border: 1px solid ${props => props.$hasError ? '#DC2626' : '#E2E8F0'};
  border-radius: 50px;
  font-size: 0.9375rem;
  transition: all 0.2s;
  width: 100%;
  box-sizing: border-box;
  background: ${props => props.$hasError ? '#FEF2F2' : '#F8FAFC'};
  color: #0F172A;

  &::placeholder {
    color: #94A3B8;
  }

  &:hover {
    border-color: ${props => props.$hasError ? '#DC2626' : '#CBD5E1'};
  }

  &:focus {
    outline: none;
    border-color: ${props => props.$hasError ? '#DC2626' : '#14B8A6'};
    box-shadow: 0 0 0 3px ${props => props.$hasError ? 'rgba(220, 38, 38, 0.1)' : 'rgba(20, 184, 166, 0.1)'};
    background: #FFFFFF;
  }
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

  &:hover { color: #475569; }
  svg { width: 20px; height: 20px; }
`;

const FieldError = styled.div`
  font-size: 0.75rem;
  color: #DC2626;
  margin-top: 2px;
`;
const ConsentRow = styled.div`
  display: flex; flex-direction: column; gap: 8px;
  padding: 12px 14px;
  background: #F8FAFC;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
`;
const ConsentItem = styled.div`
  display: flex; align-items: center; gap: 8px;
  font-size: 0.8125rem; color: #334155;
  input { width: 16px; height: 16px; accent-color: #14B8A6; cursor: pointer; }
  label { cursor: pointer; }
  a { color: #0D9488; font-weight: 600; text-decoration: underline; }
  a:hover { color: #0F766E; }
`;

const Button = styled.button`
  padding: 14px 24px;
  background: #0D9488;
  color: white;
  border: none;
  border-radius: 50px;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  margin-top: 4px;

  &:hover {
    background: #0F766E;
    transform: translateY(-2px);
    box-shadow: 0 10px 20px rgba(13, 148, 136, 0.3);
  }

  &:active {
    transform: translateY(0);
    background: #115E59;
  }

  &:disabled {
    background: #99F6E4;
    cursor: not-allowed;
    transform: none;
    box-shadow: none;
  }
`;

const ReferralBand = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 8px 12px; flex-wrap: wrap;
  margin: 0 0 16px; padding: 10px 14px;
  font-size: 0.8125rem; font-weight: 600; line-height: 1.5; color: #0F766E;
  background: #F0FDFA; border: 1px solid #99F6E4; border-radius: 10px;
`;
const ReferralTerms = styled.a`
  font-size: 0.75rem; font-weight: 600; color: #0F766E; white-space: nowrap; text-decoration: underline;
  &:hover { color: #115E59; }
`;
const ErrorMessage = styled.div`
  background: #FEF2F2;
  color: #DC2626;
  padding: 12px 16px;
  border-radius: 8px;
  font-size: 0.875rem;
  border: 1px solid #FEE2E2;
`;

const Divider = styled.div`
  width: 100%;
  height: 1px;
  background: #E2E8F0;
  margin: 20px 0;
`;

const TrustWrap = styled.div`margin-top: 16px; display: flex; justify-content: center;`;

const BottomLinks = styled.div`
  text-align: center;
  font-size: 0.875rem;
  color: #475569;

  a {
    color: #0D9488;
    text-decoration: none;
    font-weight: 500;
    &:hover { text-decoration: underline; color: #0F766E; }
  }
`;

const CheckIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

// «로그인» 링크 — 계정 추가 중이면 로그인 화면도 계정 추가로(LoginPage registerHref 와 짝)
function loginHref(redirect: string | null, adding: boolean): string {
  const q = new URLSearchParams();
  if (adding) q.set('add', '1');
  if (redirect) q.set('redirect', redirect);
  const qs = q.toString();
  return qs ? `/login?${qs}` : '/login';
}

const RegisterPage: React.FC = () => {
  const { t } = useTranslation('auth');
  const { t: tErr } = useTranslation('errors');
  const navigate = useNavigate();
  const location = useLocation();
  const { register, isAuthenticated, isLoading: authLoading, user } = useAuth();
  // 가입 전환 측정(services/marketingTags) — 이 화면에서 방금 가입했는가 · 완료 처리를 이미 시작했는가
  const justRegisteredRef = useRef(false);
  const finishingRef = useRef(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // 가입 = 계정만(2026-11-06 · docs/SIGNUP_START_JOIN_DESIGN.md D1) — 워크스페이스 이름·체험 플랜은 «시작하기»(/welcome) 에서 고른다.
  //   요금제 화면에서 ?plan= 으로 왔으면 시작하기의 만들기 칸에 그대로 넘긴다.
  //   시작 목적지(?redirect=/work-check)로 왔으면 만든 뒤 그리로 가게 next 로 싣는다(utils/welcomeGate SIGNUP_START_PATHS).
  const welcomePath = (() => {
    const qs = new URLSearchParams(location.search);
    const q = new URLSearchParams();
    const p = parseTrialPlan(qs.get('plan'));
    if (p) q.set('plan', p);
    const r = qs.get('redirect');
    if (isSignupStartPath(r)) q.set('next', r as string);
    const str = q.toString();
    return str ? `/welcome?${str}` : '/welcome';
  })();
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  // 약관 동의 (필수, 2026-05-05)
  const [termsAgreed, setTermsAgreed] = useState(false);
  const [privacyAgreed, setPrivacyAgreed] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(false);

  // 한 기기 여러 계정 — «계정 추가» 중 새 계정 만들기(/register?add=1, 로그인 화면 «회원가입» 링크가 싣는다).
  //   로그인된 채 머물고(아래 effect 가 대시보드로 돌려보내지 않는다), 가입되면 전환 측정 뒤 새 계정으로 다시 부팅.
  //   서버는 가입도 afterLogin 을 거쳐 rt_add 가 있으면 지금 계정을 지우지 않는다(services/deviceAccounts).
  const add = useAddAccountMode(user, isAuthenticated, authLoading, (newId) => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    if (!justRegisteredRef.current) {
      // 초대·공유 링크에서 온 가입 — 돌아갈 곳으로(같은 출처 경로만 — rebootForAccount 가 다시 거른다)
      const back = redirectParam && !redirectParam.startsWith('/login') && !redirectParam.startsWith('/register') ? redirectParam : undefined;
      rebootForAccount(back);
      return;
    }
    forgetBootScope();   // 측정 뒤 finishSignup 이 주소를 직접 바꿀 수도 있어 먼저 비운다
    void finishSignup({ method: 'email' }, newId, welcomePath, (p) => rebootForAccount(p));
  });

  const addErr = useAddAccountErrors();
  const addGate = async (): Promise<boolean> => {
    if (!add.active) return true;
    if (add.isCurrentEmail(email)) { setError(addErr.same); return false; }
    const r = await add.ensureIntent();
    if (r) { setError(r === 'limit' ? addErr.limit : addErr.failed); return false; }
    return true;
  };

  // 돌아갈 곳(?redirect) — 구글·애플 가입과 «로그인» 링크에도 그대로 실어 보낸다(0-F F-2). 서버가 다시 거른다.
  const redirectParam = new URLSearchParams(location.search).get('redirect') || null;
  // 초대 가입 모드 — redirect=/invite/:token 으로 도착하면 워크스페이스 생성 없이 초대된 곳으로 합류.
  const inviteToken = (() => {
    const rq = new URLSearchParams(location.search).get('redirect') || '';
    const m = rq.match(/^\/invite\/([^/?#]+)/);
    return m ? m[1] : null;
  })();

  // 초대 가입이면 어느 팀에 합류하는지 보여 주고, 초대받은 메일 주소를 채워 둔다(2026-10-09 새 팀 첫 길 점검 —
  //   «14일 무료 체험 · 무료로 시작하기» 만 보여 팀원이 새 회사를 만드는 줄 알았다). 실패하면 보통 가입 화면 그대로.
  const [inviteWorkspace, setInviteWorkspace] = useState<string | null>(null);
  // 추천 링크로 왔나(브라우저가 30일 들고 있는 코드) — 초대 가입·계정 추가·앱에서는 띠를 안 낸다
  const [referralCode] = useState(() => (inviteToken || isNativeApp() ? '' : readReferralCode()));
  // 고객 초대(프로젝트·워크스페이스 고객)인지 — 고객에게 «팀원으로 합류» 라고 쓰면 자기가 그 회사 직원이 되는 줄 안다(2026-11-03).
  //   누가 불렀는지는 왼쪽 판(폰은 위 띠)이 말하므로 부제는 할 일만 — 같은 문장을 두 번 쓰지 않는다.
  const [inviteIsClient, setInviteIsClient] = useState(false);
  useEffect(() => {
    if (!inviteToken) return;
    let alive = true;
    (async () => {
      try {
        const r = await fetch(`/api/invites/${encodeURIComponent(inviteToken)}`);
        const j = await r.json();
        if (!alive || !j?.success) return;
        if (j.data?.workspace_name) setInviteWorkspace(String(j.data.workspace_name));
        if (j.data?.type && j.data.type !== 'workspace_member') setInviteIsClient(true);
        if (j.data?.contact_email) setEmail((prev) => prev || String(j.data.contact_email));
      } catch { /* 보통 가입 화면 그대로 */ }
    })();
    return () => { alive = false; };
  }, [inviteToken]);

  useEffect(() => {
    if (add.active) return;   // 계정 추가 — 머무른다. 새 계정으로 들어오면 useAddAccountMode 가 맡는다
    if (!authLoading && isAuthenticated) {
      // 가입 완료 — 이메일 가입이 방금 성공했거나 구글·애플 신규 가입 착지(/register?done=1, 서버 oauth/finish 가 붙인다).
      //   가입 전환을 한 번 재고 앱으로 간다(services/marketingTags.finishSignup — 측정이 꺼져 있으면 바로 이동).
      const qs = new URLSearchParams(location.search);
      if (justRegisteredRef.current || qs.get('done') === '1') {
        if (finishingRef.current) return;
        finishingRef.current = true;
        const method = justRegisteredRef.current ? 'email' : (qs.get('method') === 'apple' ? 'apple' : 'google');
        const to = welcomePath;   // 가입 = 계정만 — 어디서 일할지 «시작하기» 에서 고른다
        void finishSignup({ method }, user?.id, to,
          (p) => navigate(p, { replace: true }));
        return;
      }
      const redirectQuery = new URLSearchParams(location.search).get('redirect');
      const isValidPath = redirectQuery && redirectQuery.startsWith('/') && !redirectQuery.startsWith('//') && !redirectQuery.includes('javascript:');
      if (isValidPath && redirectQuery !== '/login' && redirectQuery !== '/register') {
        navigate(redirectQuery, { replace: true });
      } else {
        navigate('/dashboard', { replace: true });
      }
    }
  }, [authLoading, isAuthenticated, navigate, location, user?.id, welcomePath, add.active]);

  const validate = (): boolean => {
    const errors: Record<string, string> = {};

    if (!name.trim()) errors.name = t('register.validation.nameRequired');
    if (!email.trim()) {
      errors.email = t('register.validation.emailRequired');
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.email = t('register.validation.emailInvalid');
    }
    if (!password) {
      errors.password = t('register.validation.passwordRequired');
    } else if (password.length < 8) {
      errors.password = t('register.validation.passwordTooShort');
    } else if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
      errors.password = t('register.validation.passwordComplexity');
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!validate()) return;

    setIsLoading(true);
    try {
      if (!termsAgreed || !privacyAgreed) {
        setError(t('register.termsRequired', '이용약관과 개인정보 처리방침에 동의해주세요'));
        setIsLoading(false);
        return;
      }
      // 초대 가입·돌아갈 곳이 있는 가입(공유 링크 → 로그인 → 가입)은 전환으로 세지 않고 종전대로 돌아간다 —
      //   서버 oauth/finish 의 `!inviteResolved && !redirect` 와 같은 술어. 성공하면 위 effect 가 완료 처리를 한다.
      if (!(await addGate())) { setIsLoading(false); return; }
      //   시작 목적지(무료 점검 입구)는 돌아갈 곳이 아니라 «가입 뒤 갈 곳» 이다 — 보통 가입으로 센다.
      justRegisteredRef.current = !inviteToken && (!redirectParam || isSignupStartPath(redirectParam));
      const success = await register(name.trim(), email.trim(), password, '',
        { terms_accepted: termsAgreed, privacy_accepted: privacyAgreed, ...(inviteToken ? { invite_token: inviteToken } : {}) });
      if (!success) {
        justRegisteredRef.current = false;
        setError(t('register.errorGeneric'));
      }
    } catch (err: unknown) {
      justRegisteredRef.current = false;
      setError(mapApiError(err, tErr));
    } finally {
      setIsLoading(false);
    }
  };

  // App Store 3.1.3(f) — 앱에서는 공개 가입을 받지 않는다(조직 계정 로그인 전용). 초대 링크 가입만 연다.
  //   훅은 전부 위에 있다 — 이 return 아래로 훅을 옮기지 말 것. 2026-11-29 Fable 판정 가)
  if (isNativeApp() && !inviteToken) return <Navigate to="/login" replace />;

  return (
    <Container>
      <LangRow><LangSwitch /></LangRow>
      <RegisterBox>
        <LeftSection>
          <BrandLogo>Plan<span>Q</span></BrandLogo>
          <BrandTagline>
            {/* 초대 가입은 우리 제품 홍보가 아니라 «누가 불렀는지» 를 말한다(2026-11-03 첫 길 점검 · Fable) */}
            {inviteToken && inviteWorkspace
              ? t('brand.inviteDescription', { name: inviteWorkspace, defaultValue: '{{name}} 의 초대로 들어왔어요. 계정만 만들면 대화·자료·일정을 한곳에서 봅니다.' })
              : t('brand.description')}
          </BrandTagline>
          {!inviteToken && <FeatureList>
            <FeatureItem><CheckIcon /> {t('brand.featureTalk')}</FeatureItem>
            <FeatureItem><CheckIcon /> {t('brand.featureTask')}</FeatureItem>
            <FeatureItem><CheckIcon /> {t('brand.featureNote')}</FeatureItem>
            <FeatureItem><CheckIcon /> {t('brand.featureFile')}</FeatureItem>
            <FeatureItem><CheckIcon /> {t('brand.featureBill')}</FeatureItem>
          </FeatureList>}
        </LeftSection>

        <RightSection>
          <FormTitle>{add.active ? t('register.addTitle', '새 계정 만들기') : t('register.title')}</FormTitle>
          <FormSubtitle>
            {add.active
              ? t('register.addSubtitle', { name: add.fromName, defaultValue: '{{name}} 계정은 그대로 두고 새 계정을 만들어요. 프로필 메뉴에서 눌러 바꿀 수 있어요.' })
              : inviteToken
              ? (inviteWorkspace && inviteIsClient
                ? t('register.inviteSubtitleClient', { name: inviteWorkspace, defaultValue: '이름과 비밀번호만 정하면 바로 들어갑니다.' })
                : inviteWorkspace
                ? t('register.inviteSubtitle', { name: inviteWorkspace, defaultValue: '{{name}} 에 팀원으로 합류합니다. 계정만 만들면 바로 들어갑니다.' })
                : t('register.inviteSubtitleNoName', '초대받은 워크스페이스에 합류합니다. 계정만 만들면 바로 들어갑니다.'))
              : t('register.subtitle')}
          </FormSubtitle>
          {add.active && <AddAccountCancel />}
          {/* 추천 링크(/r/:code)로 왔으면 혜택을 가입 전에 말한다 — 혜택 판정은 서버(services/referral) · 앱에서는 숨김(요금제 카드와 같음) */}
          {referralCode && !add.active && (
            <ReferralBand data-testid="register-referral-band">
              <span>{t('register.referralBand', { months: REFERRAL_PUBLIC.invitee_bonus_months, defaultValue: '소개로 오셨어요 — 가입하고 첫 결제 때 {{months}}개월을 무료로 더 받아요.' })}</span>
              <ReferralTerms href={uiPublicPath('/pricing#referral')} target="_blank" rel="noopener noreferrer">{t('register.referralTerms', '조건 보기')}</ReferralTerms>
            </ReferralBand>
          )}

          <Form onSubmit={handleSubmit}>
            <InputGroup>
              <Input
                type="text"
                value={name}
                onChange={(e) => { setName(e.target.value); setFieldErrors(prev => ({ ...prev, name: '' })); }}
                placeholder={t('register.namePlaceholder')}
                $hasError={!!fieldErrors.name}
                autoComplete="name"
              />
              {fieldErrors.name && <FieldError>{fieldErrors.name}</FieldError>}
            </InputGroup>

            <InputGroup>
              <Input
                type="email"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setFieldErrors(prev => ({ ...prev, email: '' })); }}
                placeholder={t('register.emailPlaceholder')}
                $hasError={!!fieldErrors.email}
                autoComplete="email"
              />
              {fieldErrors.email && <FieldError>{fieldErrors.email}</FieldError>}
            </InputGroup>

            <InputGroup>
              <PasswordWrapper>
                <Input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); setFieldErrors(prev => ({ ...prev, password: '' })); }}
                  placeholder={t('register.passwordPlaceholder')}
                  $hasError={!!fieldErrors.password}
                  autoComplete="new-password"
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
              {fieldErrors.password && <FieldError>{fieldErrors.password}</FieldError>}
            </InputGroup>

            {/* 약관 동의 (필수) — 한국 개인정보보호법 + GDPR */}
            <ConsentRow>
              <ConsentItem>
                <input type="checkbox" id="terms-agree" checked={termsAgreed} onChange={e => setTermsAgreed(e.target.checked)} />
                <label htmlFor="terms-agree">
                  <Link to="/terms" target="_blank" rel="noopener">{t('register.termsLink', '이용약관')}</Link>
                  {t('register.termsAgree', '에 동의합니다 (필수)')}
                </label>
              </ConsentItem>
              <ConsentItem>
                <input type="checkbox" id="privacy-agree" checked={privacyAgreed} onChange={e => setPrivacyAgreed(e.target.checked)} />
                <label htmlFor="privacy-agree">
                  <Link to="/privacy" target="_blank" rel="noopener">{t('register.privacyLink', '개인정보 처리방침')}</Link>
                  {t('register.privacyAgree', '에 동의합니다 (필수)')}
                </label>
              </ConsentItem>
            </ConsentRow>

            {error && <ErrorMessage>{error}</ErrorMessage>}

            {/* 약관 미동의로 버튼을 잠그지 않는다 — 잠그면 왜 안 눌리는지 말할 곳이 없다. 누르면 handleSubmit 이 이유를 띄운다. */}
            <Button type="submit" disabled={isLoading}>
              {isLoading ? t('register.submitting') : (inviteToken ? t('register.inviteSubmit', '가입하고 합류하기') : t('register.submit'))}
            </Button>
          </Form>

          {/* Irene 2026-08-24 — 회원가입 화면에도 구글. 백엔드 callback 3분기 중 "둘 다 없음" 이
              **신규 가입**(사용자 + 워크스페이스 + Cue + 14일 trial + 약관 동의 기록)이라
              같은 버튼 하나로 가입까지 끝난다. 여태 로그인 화면에만 있어서 그 경로를 찾을 수 없었다.
              ★ 약관 동의 체크와 무관하게 노출한다 — 구글 가입 경로는 백엔드가 동의 시점을 기록하고,
                동의 화면 전에 버튼을 잠그면 "왜 안 눌리지" 가 된다. */}
          <GoogleAuthButton
            onStart={(u) => { void (async () => { setError(''); const ok = await addGate(); if (ok) await startAuthRedirect(u); })(); }}
            disabled={isLoading}
            dividerLabel={t('register.or', { defaultValue: '또는' }) as string}
            redirect={redirectParam}
            plan={null}
            intent="signup"
          />

          {/* 안심 한 줄 — 문구 원천 common.trust 한 벌(docs/TRUST_SERVICES_DESIGN.md D2) */}
          <TrustWrap><TrustNote spot="signup" /></TrustWrap>

          <Divider />

          <BottomLinks>
            {t('register.hasAccount')} <Link data-testid="register-login-link" to={loginHref(redirectParam, add.active)}>{t('register.signIn')}</Link>
            {/* 로그인 화면과 같은 이유 — 좁은 화면에서는 왼쪽 브랜드 패널이 숨어 홈으로 갈 길이 없다. */}
            {!isDesktopApp() && <span style={{ marginLeft: 10 }}><Link to="/">{t('register.backHome', { defaultValue: '← PlanQ 홈으로' }) as string}</Link></span>}
          </BottomLinks>
        </RightSection>
      </RegisterBox>
    </Container>
  );
};

export default RegisterPage;
