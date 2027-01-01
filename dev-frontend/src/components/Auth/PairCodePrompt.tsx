// 앱 로그인 마무리 — 브라우저에 뜬 6자리를 입력받는다.
//
// ★ 왜 (2026-09-06 운영, Irene 안드로이드 태블릿): "앱에서 로그인해도 돌아가지 않아."
//   planq:// 스킴도 https App Link 도 앱을 열지 못했다(설치된 앱의 필터/서명 — 서버로는 못 고침).
//   딥링크가 둘 다 실패해도 로그인이 끝나게 하는 **마지막 길**이다.
//
// ★ 왜 하필 사용자가 입력하나: 코드는 **로그인을 마친 그 브라우저 화면에서만** 생겨난다.
//   앱이 비밀을 만들어 보내는 방식(첫 설계)은 계정 탈취가 됐다 — 비밀을 고르는 쪽이 곧
//   공격자가 될 수 있었다. 사람이 자기 화면에서 읽어 자기 앱에 넣는 이 경로는 그 벡터가 없다.
//   (dev-backend/services/oauthPairing.js 머리말)
//
// 노출 조건: 네이티브 앱 + 진행 중인 페어링이 **로그인을 마쳐 코드가 생겼고**(서버 pair/status) + 아직 로그인되지 않았을 때만.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { usesSystemBrowserAuth } from '../../services/native';
import { pendingPairId, clearPair, claimWithCode, pairReadyForCode } from '../../services/oauth';
import { useEscapeStack } from '../../hooks/useEscapeStack';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { isEnterAction } from '../../utils/imeKey';

// 앱으로 돌아온 뒤 딥링크(planq://oauth/native-return)가 도착할 틈. 그 안에 오면 이 창은 한 번도 그려지지 않는다.
const RETURN_GRACE_MS = 2500;

const PairCodePrompt: React.FC<{ authed: boolean }> = ({ authed }) => {
  const { t } = useTranslation('auth');
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // 이 페어링으로는 더 진행할 수 없다(만료·횟수 초과) — 입력을 막고 '다시 로그인' 만 남긴다.
  const [dead, setDead] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  // 앱이 앞으로 나올 때마다 진행 중인 흐름이 있는지 본다 (브라우저에서 돌아온 순간).
  useEffect(() => {
    if (!usesSystemBrowserAuth() || authed) return;
    // ★ 흐름이 열려 있는 것만으로 띄우지 않는다 — 로그인이 끝나 코드가 생겼을 때만(서버에 묻는다).
    //   창을 그냥 닫으면 입력할 코드가 없다(2026-10-16 Irene 아이패드).
    //   ★ 바로 띄우지 않고 잠깐(RETURN_GRACE_MS) 기다린다 (2026-12-21 Irene 맥 앱: 구글 로그인 뒤 «번호 넣는 창» 이 잠깐 떴다 사라짐).
    //     딥링크로 정상 복귀할 때도 창이 앞으로 오는 focus/visible 이 딥링크보다 먼저 와서, 서버가 'ready' 라고 답하는 순간
    //     이 창이 떴다가 딥링크 교환(clearPair → /inbox)에 밀려 사라졌다. 딥링크가 오면 그 사이 흐름이 지워지므로
    //     기다린 뒤에도 같은 흐름이 남아 있을 때(= 딥링크가 실패했을 때)만 띄운다.
    let alive = true;
    let graceTimer: number | null = null;
    const check = () => {
      if (graceTimer !== null) { window.clearTimeout(graceTimer); graceTimer = null; }
      const pairId = pendingPairId();
      if (!pairId) { setOpen(false); return; }
      pairReadyForCode().then((ready) => {
        if (!alive) return;
        if (!ready) { setOpen(false); return; }
        graceTimer = window.setTimeout(() => {
          graceTimer = null;
          if (alive && pendingPairId() === pairId) setOpen(true);
        }, RETURN_GRACE_MS);
      });
    };
    const onCleared = () => {
      if (graceTimer !== null) { window.clearTimeout(graceTimer); graceTimer = null; }
      setOpen(false);
    };
    check();
    const onVis = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVis);
    // 데스크탑 앱은 브라우저로 갔다 와도 창이 «보이는» 채라 visibilitychange 가 안 온다 — 창이 앞으로 오는 focus 로도 본다
    window.addEventListener('focus', check);
    window.addEventListener('planq:oauth-dismissed', check);
    window.addEventListener('planq:oauth-pair-cleared', onCleared);
    return () => {
      alive = false;
      if (graceTimer !== null) window.clearTimeout(graceTimer);
      window.removeEventListener('planq:oauth-pair-cleared', onCleared);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', check);
      window.removeEventListener('planq:oauth-dismissed', check);
    };
  }, [authed]);

  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);

  const close = useCallback(() => { clearPair(); setOpen(false); setCode(''); setErr(null); setDead(false); }, []);
  // CLAUDE.md 드로어 접근성 — 세 훅은 필수. (2026-09-06 Fable 지적)
  useEscapeStack(open, close);
  useBodyScrollLock(open);
  useFocusTrap(cardRef, open);

  const submit = useCallback(async () => {
    if (busy || code.replace(/\D/g, '').length !== 6) return;
    setBusy(true); setErr(null);
    const r = await claimWithCode(code);
    setBusy(false);
    if (r.ok) { window.location.replace(r.next || '/inbox'); return; }
    // 사유별로 다르게 말한다 — "틀렸다" 와 "만료됐다" 는 사용자가 할 일이 다르다.
    const msg: Record<string, string> = {
      bad_code: t('pair.errBad', { defaultValue: '코드가 맞지 않습니다. 다시 확인해 주세요.' }) as string,
      not_ready: t('pair.errNotReady', { defaultValue: '아직 로그인이 끝나지 않았습니다.' }) as string,
      too_many_attempts: t('pair.errTooMany', { defaultValue: '시도 횟수를 넘겼습니다. 처음부터 다시 로그인해 주세요.' }) as string,
      expired_or_unknown: t('pair.errExpired', { defaultValue: '코드가 만료됐습니다. 다시 로그인해 주세요.' }) as string,
    };
    setErr(msg[r.reason || ''] || (t('pair.errGeneric', { defaultValue: '로그인을 마치지 못했습니다.' }) as string));
    // ★ 되돌릴 수 없는 실패(만료·횟수 초과)여도 **모달을 닫지 않는다.** 2026-09-10 이전엔 여기서
    //   닫아 버려 사유가 화면에 한 번도 안 보였다 — Irene(아이폰): "그 번호를 넣으라는 곳에 넣었더니
    //   반응이 없어". 사유를 보여주고 '다시 로그인' 으로 흐름을 정리하게 한다(아래 dead 판정).
    if (r.reason === 'too_many_attempts' || r.reason === 'expired_or_unknown') { setDead(true); setCode(''); }
  }, [busy, code, t]);

  if (!open) return null;
  return (
    <Backdrop role="dialog" aria-modal="true" aria-label={t('pair.title', { defaultValue: '로그인 마무리' }) as string}>
      <Card ref={cardRef}>
        <Title>{t('pair.title', { defaultValue: '로그인 마무리' }) as string}</Title>
        <Desc>{t('pair.desc', { defaultValue: '로그인 창의 ‘앱이 열리지 않나요?’ 아래에 있는 6자리 코드를 입력해 주세요.' }) as string}</Desc>
        {!dead && <CodeInput
          ref={inputRef}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          onKeyDown={(e) => { if (isEnterAction(e)) void submit(); }}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="000000"
          aria-label={t('pair.codeLabel', { defaultValue: '6자리 코드' }) as string}
        />}
        {err && <ErrText role="alert">{err}</ErrText>}
        {dead ? (
          <Primary type="button" onClick={close}>{t('pair.retryLogin', { defaultValue: '다시 로그인' }) as string}</Primary>
        ) : (
          <>
            <Primary type="button" disabled={busy || code.length !== 6} onClick={() => void submit()}>
              {busy ? (t('pair.submitting', { defaultValue: '확인 중…' }) as string)
                    : (t('pair.submit', { defaultValue: '로그인 완료' }) as string)}
            </Primary>
            <Ghost type="button" onClick={close}>{t('pair.cancel', { defaultValue: '취소' }) as string}</Ghost>
          </>
        )}
      </Card>
    </Backdrop>
  );
};

export default PairCodePrompt;

const Backdrop = styled.div`
  position: fixed; inset: 0; z-index: 9500;
  background: rgba(15,23,42,0.45);
  display: flex; align-items: center; justify-content: center; padding: 24px;
`;
const Card = styled.div`
  width: 100%; max-width: 340px; background: #fff; border-radius: 14px;
  padding: 22px 20px; text-align: center;
  box-shadow: 0 12px 32px rgba(15,23,42,0.18);
  /* 안전영역은 토큰으로만 — 원시 env() 는 키보드 up override 를 통과해 빈 띠를 만든다
     (memory feedback_safe_area_token_not_raw_env). */
  padding-bottom: calc(22px + var(--pq-safe-bottom, 0px));
`;
const Title = styled.h2`margin: 0 0 6px; font-size: 1.0625rem; font-weight: 700; color: #0F172A;`;
const Desc = styled.p`margin: 0 0 16px; font-size: 0.8125rem; line-height: 1.6; color: #475569;`;
const CodeInput = styled.input`
  width: 100%; box-sizing: border-box; height: 52px;
  border: 1px solid #CBD5E1; border-radius: 10px; background: #F8FAFC;
  font-size: 1.5rem; font-weight: 800; letter-spacing: 8px; text-align: center;
  color: #0F172A; font-variant-numeric: tabular-nums;
  &::placeholder { color: #CBD5E1; letter-spacing: 8px; }
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
`;
const ErrText = styled.p`margin: 10px 0 0; font-size: 0.75rem; color: #DC2626; line-height: 1.5;`;
const Primary = styled.button`
  width: 100%; height: 44px; margin-top: 14px;
  background: #115E59; color: #fff; border: none; border-radius: 10px;
  font-size: 0.9375rem; font-weight: 600; cursor: pointer;
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
const Ghost = styled.button`
  width: 100%; height: 40px; margin-top: 6px;
  background: none; border: none; color: #64748B;
  font-size: 0.8125rem; cursor: pointer;
`;
