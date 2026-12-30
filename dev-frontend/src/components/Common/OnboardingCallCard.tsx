// 대시보드 «무료 시작 상담 30분» 카드 + 신청 창 (docs/ONBOARDING_CALL_DESIGN.md · Fable 설계 PASS).
//
// ★ 보일지는 서버가 정한다 — /api/plan/:biz/status.onboarding_call (체험 중 ∧ 면제 아님 ∧ 대표·관리자 ∧ 열린 신청 0건).
//   화면이 역할·체험을 스스로 판정하지 않는다(접수 라우트와 같은 함수 services/onboardingCall.availability).
// ★ 결제·유료 전환·가격 이야기를 싣지 않는다(앱 심사 3.1 — 이 카드는 구매 유도가 아니다).
// ★ 시간이 열려 있으면 여기서 바로 잡히고, 아니면 희망 시간으로 받는다 — 랜딩 /start-call 과 같은 훅·부품(docs/START_CALL_DESIGN.md B⑥).
import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { fetchStatus } from '../../services/plan';
import { mapApiError } from '../../utils/apiError';
import CreateDrawer from './CreateDrawer';
import OnboardingCallFields, {
  emptyOnboardingCall, hasValidSlot, type OnboardingCallValue,
} from './OnboardingCallFields';
import { StartCallBooked, StartCallTrap } from './StartCallParts';
import { useStartCall, type CallResult } from '../../hooks/useStartCall';
import { useAccountDismiss } from '../../hooks/useAccountDismiss';

interface CallStatus { available: boolean; requested_at: string | null; booked?: { start_at: string; meet: boolean; mail: boolean } | null }
const OnboardingCallCard: React.FC<{ businessId: number | null | undefined }> = ({ businessId }) => {
  const { t, i18n } = useTranslation('common');
  const { t: tErr } = useTranslation('errors');
  const { user } = useAuth();
  const [status, setStatus] = useState<CallStatus | null>(null);
  // 닫기는 계정 단위(서버) — 14일 뒤 한 번 더, 두 번 닫으면 끝(2026-12-17 docs/NOTICE_FATIGUE_DESIGN.md §2.4 · 옛: 기기마다 영구).
  //   시작 설문에서 «화상 안내 원해요» 를 고르면(아래 이벤트) 닫은 기록과 무관하게 연다 — 사람이 직접 고른 것이다.
  const acct = useAccountDismiss('onboarding_call', businessId);
  const [forceShow, setForceShow] = useState(false);
  const [localClosed, setLocalClosed] = useState(false);
  const dismissed = !forceShow && (!acct.loaded || acct.hidden || localClosed);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<OnboardingCallValue>(emptyOnboardingCall);
  const { state: slotState, busy: submitting, submit: send, trap } = useStartCall({ enabled: open, fetcher: apiFetch, value, setValue });
  const [result, setResult] = useState<CallResult | null>(null);   // 방금 잡은 것 — 메일이 못 나갔을 때의 회의 링크는 이 응답에만 있다
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!businessId) return;
    fetchStatus<{ onboarding_call?: CallStatus | null }>(businessId)
      .then(d => { if (d) setStatus(d.onboarding_call || null); })
      .catch(() => {});
  }, [businessId]);

  useEffect(() => { load(); }, [load]);
  // 시작 설문에서 «화상 안내 원해요» 를 고르면 이 신청 창을 연다(SignupSurveyCard OPEN_ONBOARDING_CALL_EVENT)
  useEffect(() => {
    const onOpen = () => { setErr(null); setForceShow(true); setOpen(true); };
    window.addEventListener('planq:open-onboarding-call', onOpen);
    return () => window.removeEventListener('planq:open-onboarding-call', onOpen);
  }, []);
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible') load(); };
    window.addEventListener('focus', load);
    document.addEventListener('visibilitychange', onVis);
    return () => { window.removeEventListener('focus', load); document.removeEventListener('visibilitychange', onVis); };
  }, [load]);

  const submit = async () => {
    if (!businessId || submitting) return;
    if (!hasValidSlot(value, slotState.mode)) { setErr(t('onboardingCall.errSlot', '희망 시간을 하나 이상 골라 주세요.') as string); return; }
    setErr(null);
    try {
      setResult(await send({
        source: 'app_dashboard',
        business_id: businessId,
        from_name: user?.name || user?.email || '',
        from_email: user?.email || '',
        from_company: user?.business_name || undefined,
        locale: i18n.language,
      }));
      setOpen(false);
      setValue(emptyOnboardingCall());
      load();
    } catch (e) {
      setErr(mapApiError(e, tErr));
    }
  };

  if (!status) return null;
  const requested = !!status.requested_at;
  if (!status.available && !requested) return null;
  if (!requested && dismissed) return null;
  const booked = requested ? (result?.start_at ? { ...result, start_at: result.start_at } : status.booked || null) : null;
  if (booked && new Date(booked.start_at).getTime() + 30 * 60000 < Date.now()) return null;   // 지난 상담을 «만나요» 라고 하지 않는다

  return (
    <>
      <Card data-testid="onboarding-call-card" role="complementary">
        <Texts>
          <Title>{booked ? t('onboardingCall.booked.title') : requested
            ? t('onboardingCall.card.requestedTitle', '신청 받았습니다')
            : t('onboardingCall.card.title', '무료 시작 상담 30분')}</Title>
          <Desc>{booked ? <StartCallBooked result={booked} /> : requested
            ? t('onboardingCall.card.requestedDesc')
            : t('onboardingCall.card.desc')}</Desc>
        </Texts>
        {!requested && (
          <Actions>
            <OpenBtn type="button" data-testid="onboarding-call-open" onClick={() => { setErr(null); setOpen(true); }}>
              {t('onboardingCall.card.cta', '신청하기')}
            </OpenBtn>
            <CloseBtn type="button" aria-label={t('onboardingCall.card.dismiss', '닫기') as string}
              title={t('onboardingCall.card.dismiss', '닫기') as string}
              onClick={() => { acct.dismiss(); setForceShow(false); setLocalClosed(true); }}>×</CloseBtn>
          </Actions>
        )}
      </Card>
      {/* autosave-exempt: 제출형 신청서 — 한 번에 보내는 요청이라 칸마다 저장하지 않는다 */}
      <CreateDrawer open={open} onClose={() => setOpen(false)}
        title={t('onboardingCall.drawerTitle', '무료 시작 상담 30분')}
        onSubmit={submit} submitting={submitting} submitDisabled={!hasValidSlot(value, slotState.mode)}
        submitLabel={slotState.mode === 'request' ? t('onboardingCall.submit', '신청하기') : t('onboardingCall.bookSubmit')} submitTestId="onboarding-call-submit">
        <Form>
          <Lead>{t('onboardingCall.lead')}</Lead>
          <Who>{t('onboardingCall.who', { email: user?.email || '', defaultValue: '안내 메일 받을 주소: {{email}}' })}</Who>
          <OnboardingCallFields value={value} onChange={setValue} idPrefix="app-call" slotState={slotState} />
          <StartCallTrap store={trap} />
          {err && <Err role="alert">{err}</Err>}
        </Form>
      </CreateDrawer>
    </>
  );
};

export default OnboardingCallCard;

const Card = styled.div`
  display: flex; align-items: center; gap: 16px;
  padding: 14px 18px; margin-bottom: 16px;
  background: #FFFFFF; border: 1px solid #99F6E4; border-radius: 10px;
  @media (max-width: 640px) { flex-direction: column; align-items: flex-start; }
`;
const Texts = styled.div`flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px;`;
const Title = styled.div`font-size: 0.875rem; font-weight: 700; color: #0F172A;`;
const Desc = styled.div`font-size: 0.8125rem; color: #475569; line-height: 1.5;`;
const Actions = styled.div`display: flex; align-items: center; gap: 8px; flex-shrink: 0;`;
const OpenBtn = styled.button`
  height: 36px; padding: 0 16px; border-radius: 8px;
  background: #14B8A6; color: #FFFFFF; border: none;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover { background: #0D9488; }
  @media (max-width: 640px) { height: 40px; }
`;
const CloseBtn = styled.button`
  width: 36px; height: 36px; border-radius: 8px;
  background: none; border: none; color: #94A3B8; font-size: 1.125rem; cursor: pointer;
  &:hover { color: #475569; background: #F1F5F9; }
  @media (max-width: 640px) { width: 40px; height: 40px; }
`;
const Form = styled.div`position: relative; display: flex; flex-direction: column; gap: 18px;`;
const Lead = styled.p`margin: 0; font-size: 0.8125rem; color: #475569; line-height: 1.6;`;
const Who = styled.div`font-size: 0.75rem; color: #64748B;`;
const Err = styled.div`font-size: 0.8125rem; color: #B91C1C;`;
