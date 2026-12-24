// 관리자 «환불 요청 처리» 창 — docs/TRIAL_REFUND_DESIGN.md §4·§5
//
//   요청이 둘이다(2026-10-19 — 일반 환불 요청도 결제에 묶여 여기로 온다, routes/plan_refund):
//     · trial  — 체험 중 결제. 처리 = mode 'trial'(구독이 체험으로 돌아간다).
//     · general — 그 밖의 결제. 약관 제4조 기준으로 판단해 처리 = mode 'manual'(결제만 환불 — 구독은 그대로) 또는 [반려](사유 → 대표 알림).
//     어느 쪽인지는 서버가 판정한 refund_request_trial 을 읽는다(화면이 고르지 않는다).
//
//   카드(Stripe 결제): «Stripe 로 카드 환불 실행» 기본 켬 — 끄면 이미 Stripe 대시보드에서 돌려준 건으로 기록만 한다.
//   계좌이체: 사용자가 적은 환불 계좌를 보여 주고(읽는 문 GET refund-account — 열람이 감사에 남는다),
//            «이체를 마쳤습니다» 를 확인해야 처리한다(돈 먼저, 장부 나중).
//   처리 = POST /api/admin/payments/:id/refund { mode:'trial', via_stripe } — 구독이 체험 상태로 돌아간다.
import { creditEffectText, topupEffectText, type TopupRefund } from './creditRefundText';
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../Common/StandardModal';
import ActionButton from '../Common/ActionButton';
import { apiFetch } from '../../contexts/AuthContext';

export interface TrialRefundTarget {
  id: number;
  amount: number;
  currency: string;
  method: string;
  businessName: string | null;
  requestedAt: string | null;
  note: string | null;
  hasStripeIntent: boolean;
  taxIssued: boolean;
  /** 서버 판정 — 체험 중 결제 환불이면 true */
  trial: boolean;
  /** 서버 판정 — 일반 환불이 구독 해지(무료 전환)를 부르는가 (docs/REFUND_CANCEL_DESIGN.md §5-1) */
  cancelsSubscription?: boolean;
  /** 애드온 결제면 돌아가는 한도 수 */
  addonUnits?: number | null;
  /** 알림 크레딧 충전이면 그 묶음 크레딧 수 · 지금 남은 충전분 */
  credits?: number | null;
  /** 한 번 충전(녹음·Cue)이면 묶음 크기·남은 몫 */
  topup?: TopupRefund | null;
  creditsLeft?: number | null;
  /** 카드 결제 — Stripe 대시보드에서 이 결제를 여는 주소(서버가 만든다, 결제 번호 없으면 대표 이메일 검색) */
  stripeDashboardUrl?: string | null;
  /** 체험 환불이면 같이 환불·취소될 애드온 청구(서버 billing.trialPeriodAddonPayments — 처리와 같은 술어) */
  trialAddons?: { paid_count: number; paid_total: number; pending_count: number; notified_count: number; card_count: number } | null;
}

// Stripe 가 환불을 거절한 코드 — 받으면 창이 «Stripe 에서 직접 환불하는 순서» 로 넘어간다(같은 버튼을 다시 눌러도 같은 거절이다)
const STRIPE_REFUSED = new Set(['stripe_payment_not_found', 'charge_already_refunded', 'more_permissions_required', 'stripe_auth_failed',
  'stripe_not_configured', 'stripe_error', 'stripe_refund_failed', 'stripe_intent_missing']);

interface Props {
  target: TrialRefundTarget | null;
  onClose: () => void;
  onDone: () => void;
  fmtMoney: (n: number, cur: string) => string;
  fmtDate: (s: string | null) => string;
}

const TrialRefundModal: React.FC<Props> = ({ target, onClose, onDone, fmtMoney, fmtDate }) => {
  const { t } = useTranslation('admin');
  const isCard = !!target && (target.method === 'stripe' || target.method === 'card');
  const [viaStripe, setViaStripe] = useState(true);
  const [transferred, setTransferred] = useState(false);
  // 카드 결제를 Stripe 없이 기록할 때의 확인 — 없으면 «환불» 로 적히고 대표 알림까지 나가는데 돈은 안 돌아간다(2026-11-03 운영)
  const [outsideDone, setOutsideDone] = useState(false);
  const [account, setAccount] = useState<{ bank: string; number: string; holder: string } | null>(null);
  const [accountLoaded, setAccountLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [declining, setDeclining] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [keepSubscription, setKeepSubscription] = useState(false);
  // 입금 통보(«입금했어요»)가 있는 애드온 미결제 — 돈이 안 들어온 것을 확인해야 같이 닫는다(서버 409 addon_payment_notified)
  const [cancelNotified, setCancelNotified] = useState(false);

  useEffect(() => {
    setViaStripe(true); setTransferred(false); setOutsideDone(false); setAccount(null); setAccountLoaded(false); setError(null);
    setDeclining(false); setDeclineReason(''); setKeepSubscription(false); setCancelNotified(false);
    if (!target || isCard) return;
    let alive = true;
    (async () => {
      try {
        const r = await apiFetch(`/api/admin/payments/${target.id}/refund-account`);
        const j = await r.json();
        if (alive && j?.success) setAccount(j.data?.account || null);
      } catch { /* 아래 «계좌 없음» 으로 보인다 */ }
      if (alive) setAccountLoaded(true);
    })();
    return () => { alive = false; };
  }, [target, isCard]);

  if (!target) return null;
  const trial = target.trial;
  // 요청 없는 카드 결제도 이 창으로 연다(목록 [환불]) — Stripe 가 거절했을 때 «이미 환불했습니다» 로 기록할 길이 여기뿐이다(Fable 2026-11-03)
  const hasRequest = !!target.requestedAt;
  const stripeRuns = isCard && target.hasStripeIntent && viaStripe;
  const notifiedBlock = !!trial && !!target.trialAddons && target.trialAddons.notified_count > 0 && !cancelNotified;
  const canSubmit = declining ? !!declineReason.trim() : (!notifiedBlock && (isCard ? (stripeRuns || outsideDone) : transferred));
  // 돌려줄 금액 = 플랜 + 같은 기간에 낸 애드온(체험 환불은 «전액»)

  const decline = async () => {
    if (!declineReason.trim() || busy) return;
    setBusy(true); setError(null);
    try {
      const r = await apiFetch(`/api/admin/payments/${target.id}/refund-request/decline`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: declineReason.trim() }),
      });
      const j = await r.json();
      if (!j?.success) throw new Error(j?.message || 'failed');
      onDone();
    } catch (e) {
      setError(t('payments.trialRefundFailed', { code: (e as Error).message, defaultValue: '환불 처리 실패 ({{code}})' }) as string);
    } finally { setBusy(false); }
  };

  const submit = async () => {
    if (!canSubmit || busy) return;
    setBusy(true); setError(null);
    try {
      const r = await apiFetch(`/api/admin/payments/${target.id}/refund`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: trial ? 'trial' : 'manual',
          via_stripe: stripeRuns,
          ...(isCard && !stripeRuns ? { refunded_outside: outsideDone } : {}),
          ...(trial ? { cancel_notified_addons: cancelNotified } : { keep_subscription: keepSubscription }),
          ...(!trial && target.credits != null && (target.creditsLeft ?? 0) < target.credits ? { allow_credit_partial: true } : {}),
          reason: trial ? t('payments.trialRefundReason', '체험 중 환불')
            : hasRequest ? t('payments.requestRefundReason', '고객 요청 환불') : t('payments.refundReason', '관리자 환불'),
        }),
      });
      const j = await r.json();
      if (!j?.success) throw new Error(j?.message || 'failed');
      onDone();
    } catch (e) {
      if (STRIPE_REFUSED.has((e as Error).message)) { setViaStripe(false); setOutsideDone(false); }
      setError(t(`payments.trialRefundErr.${(e as Error).message}`, {
        defaultValue: t('payments.trialRefundFailed', { code: (e as Error).message, defaultValue: '환불 처리 실패 ({{code}})' }) as string,
      }) as string);
    } finally { setBusy(false); }
  };

  const title = (trial ? t('payments.trialRefundTitle', '체험 중 결제 환불')
    : hasRequest ? t('payments.requestRefundTitle', '환불 요청 처리') : t('payments.cardRefundTitle', '카드 결제 환불')) as string;
  return (
    <StandardModal open onClose={onClose} size="sm"
      title={title}
      ariaLabel={title}
      footer={declining ? (
        <>
          <ActionButton tone="secondary" size="md" onClick={() => setDeclining(false)}>{t('payments.back', '돌아가기') as string}</ActionButton>
          <ActionButton tone="danger" size="md" loading={busy} disabled={!canSubmit} onClick={decline} data-testid="admin-refund-decline-submit">
            {t('payments.declineSubmit', '요청 반려') as string}
          </ActionButton>
        </>
      ) : (
        <>
          {hasRequest && (
            <ActionButton tone="secondary" size="md" onClick={() => { setError(null); setDeclining(true); }} data-testid="admin-refund-decline-open">
              {t('payments.decline', '반려') as string}
            </ActionButton>
          )}
          <ActionButton tone="danger" size="md" loading={busy} disabled={!canSubmit} onClick={submit} data-testid="admin-trial-refund-submit">
            {(isCard && !stripeRuns ? t('payments.recordOnlySubmit', 'Stripe 환불 완료') : t('payments.trialRefundSubmit', '환불 처리')) as string}
          </ActionButton>
        </>
      )}>
      <Lead>
        {trial ? t('payments.trialRefundLead', {
          biz: target.businessName || '', amount: fmtMoney(target.amount + (target.trialAddons?.paid_total || 0), target.currency),
          defaultValue: '{{biz}} 의 {{amount}} 결제를 전액 환불합니다. 처리하면 구독이 체험 상태로 돌아갑니다(체험 종료일은 그대로).',
        }) as string : !hasRequest ? t('payments.cardRefundLead', {
          biz: target.businessName || '', amount: fmtMoney(target.amount, target.currency),
          defaultValue: '{{biz}} 의 {{amount}} 카드 결제를 환불합니다.',
        }) as string : t('payments.requestRefundLead', {
          biz: target.businessName || '', amount: fmtMoney(target.amount, target.currency),
          defaultValue: '{{biz}} 가 {{amount}} 결제의 환불을 요청했습니다. 약관 제4조(월간 7일·연간 14일 이내 전액, 그 뒤 일할)로 확인한 뒤 처리하거나 반려하세요.',
        }) as string}
      </Lead>
      {trial && target.trialAddons && (target.trialAddons.paid_count > 0 || target.trialAddons.pending_count > 0) && (
        <Effect data-testid="admin-trial-refund-addons">
          {t('payments.trialRefundAddons', {
            paid: target.trialAddons.paid_count, amount: fmtMoney(target.trialAddons.paid_total, target.currency),
            pending: target.trialAddons.pending_count,
            defaultValue: '같은 기간의 추가 구매도 함께 정리됩니다 — 같이 환불 {{paid}}건 {{amount}} · 같이 취소(미결제) {{pending}}건. 한도는 체험 중 무료라 그대로 둡니다.',
          }) as string}
        </Effect>
      )}
      {trial && !declining && target.trialAddons && target.trialAddons.notified_count > 0 && (
        <Check>
          <input type="checkbox" checked={cancelNotified} onChange={(e) => setCancelNotified(e.target.checked)} data-testid="admin-trial-refund-cancel-notified" />
          <span>{t('payments.trialRefundCancelNotified', { n: target.trialAddons.notified_count, defaultValue: '«입금했어요» 를 누른 추가 구매 청구 {{n}}건은 입금이 안 들어온 것을 확인했습니다 — 같이 취소합니다. (들어왔으면 먼저 입금 확인하세요. 그러면 같이 환불됩니다.)' }) as string}</span>
        </Check>
      )}
      {!trial && (
        <Effect data-testid="admin-refund-effect">
          {target.credits != null
            ? creditEffectText(t, target.credits, target.creditsLeft ?? 0)
            : target.topup
            ? (keepSubscription ? t('payments.refundEffectTopupKept') : topupEffectText(t, target.topup))
            : target.cancelsSubscription
            ? (keepSubscription ? t('payments.refundEffectKept', '결제만 환불로 기록되고 구독은 그대로입니다(보상성 환불).') : t('payments.refundEffectCancel', '처리하면 전액 환불되고 워크스페이스가 무료 플랜으로 바뀝니다(구독 해지).'))
            : target.addonUnits != null
              ? (keepSubscription ? t('payments.refundEffectKept', '결제만 환불로 기록되고 구독은 그대로입니다(보상성 환불).') : t('payments.refundEffectAddon', { units: target.addonUnits, defaultValue: '애드온 한도 {{units}} 이 돌아갑니다(줄어듭니다).' }))
              : t('payments.refundEffectKeep', '지금 구독의 결제가 아니라 구독은 그대로입니다.')}
        </Effect>
      )}
      {!trial && !declining && (target.cancelsSubscription || target.addonUnits != null || target.topup) && (
        <Check>
          <input type="checkbox" checked={keepSubscription} onChange={(e) => setKeepSubscription(e.target.checked)} data-testid="admin-refund-keep" />
          <span>{(target.topup ? t('payments.refundKeepTopup') : t('payments.refundKeepSub', '구독은 유지 — 보상성 환불')) as string}</span>
        </Check>
      )}
      <Meta>
        <span>{isCard ? t('payments.method.card', '카드') : t('payments.method.bank_transfer', '계좌이체')}</span>
        {hasRequest && <span>{t('payments.trialRefundRequested', { date: fmtDate(target.requestedAt), defaultValue: '{{date}} 요청' }) as string}</span>}
      </Meta>
      {target.note && <Note>{t('payments.requestReason', { note: target.note, defaultValue: '고객 사유: {{note}}' }) as string}</Note>}
      {declining ? (
        <DeclineBox>
          <label htmlFor="rf-decline">{t('payments.declineReason', '반려 사유 (대표에게 알림으로 갑니다)') as string}</label>
          {/* draft-exempt: 창 안에서 바로 보내는 짧은 사유 */}
          <textarea id="rf-decline" rows={3} maxLength={255} value={declineReason} onChange={(e) => setDeclineReason(e.target.value)} data-testid="admin-refund-decline-reason"
            placeholder={t('payments.declineReasonPh', '예: 결제일로부터 7일이 지나 전액 환불 대상이 아닙니다. 일할 환불은 고객 지원 이메일로 안내드립니다.') as string} />
          {error && <Err role="alert">{error}</Err>}
        </DeclineBox>
      ) : (<>
      {target.taxIssued && <Warn>{t('payments.trialRefundTaxIssued', '세금계산서가 이미 발행됐습니다 — 수정세금계산서를 따로 발행하세요.') as string}</Warn>}

      {isCard ? (<>
        {target.hasStripeIntent ? (
          <Check>
            <input type="checkbox" checked={viaStripe} onChange={(e) => setViaStripe(e.target.checked)} data-testid="admin-trial-refund-stripe" />
            <span>{t('payments.trialRefundViaStripe', 'Stripe 로 카드 환불 실행 (끄면 Stripe 에서는 아무것도 안 함 — 이미 돌려준 경우만)') as string}</span>
          </Check>
        ) : (
          <Hint>{t('payments.trialRefundNoIntent', '이 결제에는 Stripe 결제 번호가 없습니다 — 카드사·Stripe 에서 직접 환불한 뒤 처리하세요.') as string}</Hint>
        )}
        {!stripeRuns && (<>
          {/* 플랫폼 관리자가 이 창만 보고 따라 할 수 있게 — 돈은 Stripe 에서 나가고, 여기 버튼은 그 뒤에 누르는 «완료» 기록이다 */}
          <Guide data-testid="admin-refund-stripe-guide">
            <b>{t('payments.stripeGuideTitle', 'Stripe 에서 직접 환불하는 순서') as string}</b>
            <ol>
              <li>{t('payments.stripeGuide1', '결제를 받은 Stripe 계정으로 로그인합니다 — Stripe 계정을 바꿨다면 옛 계정입니다.') as string}</li>
              <li>{target.stripeDashboardUrl ? (
                <a href={target.stripeDashboardUrl} target="_blank" rel="noopener noreferrer" data-testid="admin-refund-stripe-open">
                  {(/\/payments\/pi_/.test(target.stripeDashboardUrl) ? t('payments.stripeGuideOpen', 'Stripe 에서 이 결제 열기 ↗') : t('payments.stripeGuideSearch', 'Stripe 에서 대표 이메일로 결제 찾기 ↗')) as string}
                </a>
              ) : t('payments.stripeGuideFind', 'Stripe 대시보드 «결제» 에서 이 금액·날짜의 결제를 찾습니다.') as string}</li>
              <li>{t('payments.stripeGuide3', '오른쪽 위 «환불» → 전액 → «환불» 을 누릅니다.') as string}</li>
              <li>{t('payments.stripeGuide4', '결제 상태가 «환불됨» 또는 «대기 중» 이면 아래를 체크하고 «Stripe 환불 완료» 를 누릅니다. «실패» 면 누르지 마세요.') as string}</li>
            </ol>
          </Guide>
          <Check>
            <input type="checkbox" checked={outsideDone} onChange={(e) => setOutsideDone(e.target.checked)} data-testid="admin-trial-refund-outside" />
            <span>{t('payments.trialRefundOutside', 'Stripe 에서 이 결제를 환불했고 상태를 확인했습니다') as string}</span>
          </Check>
        </>)}
      </>) : (
        <>
          <AccountBox data-testid="admin-trial-refund-account">
            {!accountLoaded ? t('payments.loading', '불러오는 중…') as string
              : account ? (<><b>{account.bank}</b> {account.number} · {account.holder}</>)
                : t('payments.trialRefundNoAccount', '받은 환불 계좌가 없습니다 — 고객에게 연락해 받으세요.') as string}
          </AccountBox>
          <Check>
            <input type="checkbox" checked={transferred} onChange={(e) => setTransferred(e.target.checked)} data-testid="admin-trial-refund-transferred" />
            <span>{t('payments.trialRefundTransferred', '위 계좌로 이체를 마쳤습니다') as string}</span>
          </Check>
        </>
      )}
      {error && <Err role="alert">{error}</Err>}
      </>)}
    </StandardModal>
  );
};

export default TrialRefundModal;

const Lead = styled.div`font-size: 0.875rem; color: #0F172A; line-height: 1.6;`;
const Meta = styled.div`display: flex; gap: 10px; font-size: 0.8125rem; color: #64748B;`;
const Note = styled.div`font-size: 0.8125rem; color: #475569; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 8px 10px; white-space: pre-wrap;`;
const Warn = styled.div`font-size: 0.8125rem; color: #92400E; background: #FFFBEB; border: 1px solid #FDE68A; border-radius: 8px; padding: 8px 10px;`;
const Hint = styled.div`font-size: 0.8125rem; color: #64748B; line-height: 1.5;`;
const AccountBox = styled.div`font-size: 0.875rem; color: #0F172A; background: #F0FDFA; border: 1px solid #99F6E4; border-radius: 8px; padding: 10px 12px;`;
const Check = styled.label`display: flex; align-items: flex-start; gap: 8px; font-size: 0.8125rem; color: #0F172A; cursor: pointer; line-height: 1.5;
  input { margin-top: 2px; }`;
const DeclineBox = styled.div`display: flex; flex-direction: column; gap: 6px;
  label { font-size: 0.75rem; font-weight: 600; color: #334155; }
  textarea { padding: 8px 12px; border: 1px solid #E2E8F0; border-radius: 8px; font-size: 0.875rem; font-family: inherit; resize: vertical; }
  textarea:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.12); }`;
const Effect = styled.div`font-size: 0.8125rem; font-weight: 600; color: #BE123C; background: #FFF1F2; border: 1px solid #FECDD3; border-radius: 8px; padding: 8px 10px; line-height: 1.5;`;
const Guide = styled.div`font-size: 0.8125rem; color: #0F172A; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 10px 12px; line-height: 1.6;
  ol { margin: 6px 0 0; padding-left: 18px; }
  li + li { margin-top: 4px; }
  a { color: #0F766E; font-weight: 600; text-decoration: underline; word-break: break-all; }`;
const Err = styled.div`font-size: 0.8125rem; color: #DC2626;`;
