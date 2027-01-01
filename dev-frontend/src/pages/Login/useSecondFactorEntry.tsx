// 로그인 화면의 2단계 인증 묶음 — 두 번째 확인으로 들어오는 문 · «패스키로 로그인» · 로그인 뒤 한 번 권하기.
//   LoginPage 는 이 훅이 준 것을 자리에 끼우기만 한다.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { apiFetch, useAuth, type SignInData } from '../../contexts/AuthContext';
import { fetchProviders } from '../../components/Auth/GoogleAuthButton';
import { scopedStorage } from '../../services/accounts';
import { askPasskey, canUsePasskey } from '../../utils/passkey';
import { postAuth, secondFactorFromHash, SecondFactorNeeded } from '../../utils/secondFactor';
import { Button, CodeHint, ModeSwitch } from './loginFormParts';
import SecondFactorStep from './SecondFactorStep';

// 표식은 이 탭에만 둔다 — 폰에서 인증 앱을 보고 돌아오면 브라우저가 화면을 새로 여는 일이 있어, 메모리에만 두면 처음부터 다시 해야 한다.
//   주소의 표식은 읽자마자 지운다(기록·화면 공유에 남지 않게). 10분·한 번·이 브라우저에서만 쓸 수 있고 이것만으로는 로그인되지 않는다.
const HELD_KEY = 'pq_sf';
let held: string | null = (() => { try { return sessionStorage.getItem(HELD_KEY); } catch { return null; } })();
const hold = (v: string | null) => { held = v; try { if (v) sessionStorage.setItem(HELD_KEY, v); else sessionStorage.removeItem(HELD_KEY); } catch { /* 저장 못 하면 이 화면에서만 산다 */ } };
const NUDGE_KEY = 'pq_2fa_nudge'; const NUDGE_MS = 30 * 24 * 60 * 60 * 1000;
const nudgedLately = () => Date.now() - Number(scopedStorage.get(NUDGE_KEY) || 0) < NUDGE_MS;

export function useSecondFactorEntry(opts: { before: () => Promise<boolean>; setError: (s: string) => void; error: string; remember: boolean; adding: boolean }) {
  const { before, setError, error, remember, adding } = opts;
  const { t } = useTranslation('auth');
  const { user, isAuthenticated, completeSignIn } = useAuth();
  const location = useLocation(); const navigate = useNavigate();
  const [token, setToken] = useState<string | null>(() => held);
  const [lost, setLost] = useState(false);
  const [offer, setOffer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [nudge, setNudge] = useState<'off' | 'armed' | 'show'>('off');
  const checked = useRef(false);

  useEffect(() => {
    const sf = secondFactorFromHash(location.hash);
    if (!sf) return;
    hold(sf); setToken(sf);
    navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: location.state });
  }, [location, navigate]);
  useEffect(() => { if (canUsePasskey()) void fetchProviders().then((p) => setOffer(p.passkey)); }, []);

  const open = (sf: string) => { hold(sf); setError(''); setToken(sf); };
  const close = (why?: 'expired') => { hold(null); setToken(null); setLost(false); setError(why ? t('second.expired') as string : ''); };
  /** 로그인 요청이 던진 것이 «한 번 더 확인» 이면 그 화면을 열고 true. */
  const caught = (e: unknown): boolean => { if (!(e instanceof SecondFactorNeeded)) return false; setNudge('off'); open(e.token); return true; };

  const withPasskey = async () => {
    setBusy(true); setError('');
    try {
      if (!(await before())) return;
      const o = await postAuth<{ options: unknown }>('/api/auth/passkey/login/options', {});
      if (!o.ok || !o.data) { setError(t('second.err.generic') as string); return; }
      const p = await askPasskey(o.data.options);
      if (!p.ok) { setError(t(p.why === 'cancelled' ? 'second.err.passkeyNone' : 'second.err.generic') as string); return; }
      const r = await postAuth<SignInData>('/api/auth/passkey/login', { response: p.response, remember });
      if (r.ok && r.data) await completeSignIn(r.data); else setError(t(r.code === 'passkey_invalid' ? 'second.err.passkey' : 'second.err.generic') as string);
    } finally { setBusy(false); }
  };

  // ─── 로그인 뒤 한 번 권하기 — 켤 수 있는데 안 켠 사람에게만, «나중에» 면 30일 동안 묻지 않는다 ───
  const arm = useCallback(() => { if (!adding) setNudge('armed'); }, [adding]);
  useEffect(() => {
    if (nudge !== 'armed' || !isAuthenticated || !user || checked.current) return;
    checked.current = true;
    if (!user.account_security || nudgedLately()) { setNudge('off'); return; }
    void apiFetch('/api/auth/security').then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((j) => setNudge(j?.data?.two_factor?.can_set_up && !j.data.two_factor.on && j.data.email_verified ? 'show' : 'off'));
  }, [nudge, isAuthenticated, user]);
  const disarm = () => setNudge('off');
  const answer = (go: boolean) => {
    scopedStorage.set(NUDGE_KEY, String(Date.now()));
    if (go) navigate('/profile/security', { replace: true }); else setNudge('off');
  };

  const screen: React.ReactNode = token ? <SecondFactorStep token={token} before={before} onBack={close} onPassed={() => hold(null)} onLost={setLost} outerError={error} />
    : nudge === 'show' ? (
      <Box data-testid="two-factor-nudge">
        <CodeHint>{t('second.nudge.body')}</CodeHint>
        <Button type="button" data-testid="two-factor-nudge-go" onClick={() => answer(true)}>{t('second.nudge.go')}</Button>
        <ModeSwitch type="button" data-testid="two-factor-nudge-later" onClick={() => answer(false)}>{t('second.nudge.later')}</ModeSwitch>
      </Box>
    ) : null;
  const passkeyButton: React.ReactNode = offer && !screen ? (
    <ModeSwitch type="button" disabled={busy} data-testid="login-passkey" onClick={() => { void withPasskey(); }}>{t('second.signInPasskey')}</ModeSwitch>
  ) : null;
  return { screen, passkeyButton, caught, open, arm, disarm, nudging: nudge !== 'off', /** 이 동안은 착지하지 않는다 — 다른 계정으로 들어와 있는 창에 두 번째 확인이 왔을 때도 */ holding: () => nudge !== 'off' || !!held, title: token ? t(lost ? 'recovery.title' : 'second.title') as string : nudge === 'show' ? t('second.nudge.title') as string : null };
}

const Box = styled.div`display: flex; flex-direction: column; gap: 14px;`;
