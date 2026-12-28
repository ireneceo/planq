// 플랫폼 SaaS 구독 결제 요청 모달 — PlanQ → 워크스페이스 (Irene 결정 2026-06-08)
// ⚠️ 여기 계좌는 PlanQ 결제 계좌(getPlanqBankInfo, /plan/bank-info)다. Q Bill 워크스페이스 계좌(Business.bank_*)가 아님.
//    분리 canonical: docs/SAAS_BILLING_VS_QBILL_SEPARATION.md — bankInfo 출처를 Business.bank_* 로 바꾸지 말 것.
//
// step 1 (instructions): 입금 안내 (PlanQ 계좌·금액·결제 ID) + "입금했어요" 버튼 (owner)
// 사용자가 PlanQ 계좌로 송금 → owner 가 "입금했어요" 통보 → 상태 "입금 확인 대기중"
// step 2 (notified): 통보 완료 안내. 실제 활성화는 PlanQ 운영팀(platform_admin)이 입금 확인 후. (owner 자가 활성화 불가)
//
// 결제 수단: 현재 송금(무통장입금) 단일. 카드 PG(토스페이먼츠)는 보류 — 정보 오면 얹기(SUBSCRIPTION_PAYMENT_DESIGN.md).

import PlanChangeNote from './PlanChangeNote';
import { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { modalFooterRadius, phoneSheetFlow } from '../../components/Common/modalShell';
import { useTranslation } from 'react-i18next';
import { billingEntityVars } from '../../config/legalEntities';
import { checkout, notifyPaymentPaid, startStripeCheckout, formatPrice, planDisplayName, type PlanCode, type BillingCycle, type PlanDef, type TaxInvoiceInput, type Currency } from '../../services/plan';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useEscapeStack } from '../../hooks/useEscapeStack';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { openExternalUrl } from '../../services/native';

interface Props {
  open: boolean;
  businessId: number;
  plan: PlanDef;
  cycle: BillingCycle;
  bankInfo?: { name?: string; account?: string; holder?: string; name_en?: string | null; holder_en?: string | null; swift?: string | null } | null;
  // 카드 결제(Stripe) 활성 시에만 "카드로 결제" 버튼 노출 ("설정하면 켜짐")
  stripeEnabled?: boolean;
  // 결제 통화 — 서버 판정(status.billing) 또는 기존 결제 건의 통화. 달러 = 카드만(계좌·입금 통보·세금계산서 없음).
  currency?: Currency;
  // 청구 국가(통화가 잠기지 않았을 때만) — 체크아웃이 서버에 넘긴다. 통화는 서버가 정한다.
  billingCountry?: string | null;
  // 기존 pending payment 가 있으면 재사용 (또 만들지 않음)
  existingPaymentId?: number | null;
  existingAmount?: number | null;
  // 기존 pending 의 확정 시 기간 끝·체험 승계 일수 — 서버(/status)가 확정과 같은 함수로 계산한 값(FIX_0AB A-⑤)
  existingPeriodEnd?: string | null;
  existingTrialDaysCarried?: number | null;
  // 체험 선택지 코드 (예: 'prepay_1m_bonus'). 보너스 개월은 **서버**가 정한다 — 여기로 숫자를 보내지 않는다.
  trialOption?: string | null;
  // 따로 발행된 추가 구매 청구를 낼 때(existingPaymentId 와 함께) — 요약 첫 줄이 플랜 대신 이 항목을 말한다. 카드 결제는 플랜 결제에만.
  itemLabel?: string | null;
  // 지금과 다른 요금제를 결제한다 — 추가 인원·남은 기간 안내를 보인다(PlanChangeNote)
  changingPlan?: boolean;
  onClose: () => void;
  onPaid: () => void;
}

type Step = 'instructions' | 'notified';

export default function CheckoutModal({
  open, businessId, plan, cycle, bankInfo, stripeEnabled: stripeEnabledProp, currency: currencyProp = 'KRW', billingCountry = null, existingPaymentId, existingAmount, existingPeriodEnd, existingTrialDaysCarried, trialOption, itemLabel, changingPlan = false, onClose, onPaid,
}: Props) {
  const { t, i18n } = useTranslation('plan');
  const { formatDate } = useTimeFormat();
  // 영어권 고객이면 영문 은행 표기(값 있을 때만, 없으면 국문 fallback). 계좌번호는 언어 무관.
  const isEn = (i18n.language || 'ko').slice(0, 2) === 'en';
  const bankName = (isEn && bankInfo?.name_en) ? bankInfo.name_en : bankInfo?.name;
  const bankHolder = (isEn && bankInfo?.holder_en) ? bankInfo.holder_en : bankInfo?.holder;
  const ref = useRef<HTMLDivElement>(null);
  // 서버가 돌려준 실제 통화가 정본 — 열 때는 prop, 체크아웃 응답이 오면 그 값.
  const [currency, setCurrency] = useState<Currency>(currencyProp);
  const cardOnly = currency !== 'KRW';
  // 카드: 플랜 결제 · 달러 애드온 청구(달러는 카드가 유일한 길). 원화 애드온은 종전대로 계좌이체만.
  const stripeEnabled = !!stripeEnabledProp && (!itemLabel || cardOnly);
  useBodyScrollLock(open);
  useEscapeStack(open, onClose);
  useFocusTrap(ref, open);

  const [step, setStep] = useState<Step>('instructions');
  const [paymentId, setPaymentId] = useState<number | null>(existingPaymentId ?? null);
  const [amount, setAmount] = useState<number>(
    existingAmount != null ? Number(existingAmount) :
    cycle === 'monthly' ? plan.price_monthly[currencyProp] || 0 : plan.price_yearly[currencyProp] || 0
  );
  const [payerName, setPayerName] = useState('');
  // 서버가 붙인 보너스 개월 (0 이면 안내를 띄우지 않는다 — 자격 미달이면 거짓말이 된다)
  const [bonusMonths, setBonusMonths] = useState(0);
  // 다음 결제일·남은 체험 승계 일수 — 서버 값만 쓴다(화면이 기간을 따로 계산하면 확정값과 갈라진다)
  const [periodEnd, setPeriodEnd] = useState<string | null>(null);
  const [trialCarry, setTrialCarry] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 복사 피드백 — Q Bill PublicInvoicePage 패턴 재사용 (계좌·금액 클립보드 복사)
  const [copyHit, setCopyHit] = useState<string | null>(null);
  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyHit(key);
      setTimeout(() => setCopyHit(null), 1500);
    } catch { /* 클립보드 차단 환경 — 무시 */ }
  };
  // 세금계산서 옵션 (한국 사업자) — 입력 시 mark-paid 와 함께 발행 신청
  const [taxOpen, setTaxOpen] = useState(false);
  const [tax, setTax] = useState<TaxInvoiceInput>({ biz_no: '', biz_name: '', ceo_name: '', address: '', biz_type: '', biz_item: '', email: '', contact_name: '', contact_phone: '' });
  const taxValid = taxOpen ? !!(tax.biz_no.trim() && tax.biz_name.trim() && tax.ceo_name.trim() && tax.email.trim()) : true;

  // 모달 진입 시: pending payment 가 없으면 checkout 호출하여 신규 생성
  useEffect(() => {
    if (!open) return;
    setStep('instructions');
    setError(null);
    setPayerName('');
    setBonusMonths(0);
    setPeriodEnd(null);
    setTrialCarry(0);
    setCurrency(currencyProp);
    if (existingPaymentId) {
      setPaymentId(existingPaymentId);
      setAmount(Number(existingAmount || 0));
      setPeriodEnd(existingPeriodEnd || null);
      setTrialCarry(Number(existingTrialDaysCarried || 0));
      return;
    }
    if (plan.code === 'free' || plan.code === 'enterprise') return;
    let alive = true;
    setSubmitting(true);
    checkout(businessId, plan.code as Exclude<PlanCode, 'free' | 'enterprise'>, cycle, billingCountry, trialOption)
      .then(res => {
        if (!alive) return;
        if ('error' in res) {
          setError(res.error === 'payment_in_progress'
            ? t('checkout.errors.paymentInProgress')
            : res.error === 'downgrade_owner_only'
              ? t('checkout.errors.downgradeOwnerOnly')
              : res.error === 'usd_card_unavailable'
                ? t('checkout.errors.usdCardUnavailable', '해외 카드 결제를 준비하고 있습니다. 지금 결제하시려면 support@planq.kr 로 문의해 주세요.')
                : res.error === 'currency_locked'
                  ? t('checkout.errors.currencyLocked', '이미 결제한 통화가 있어 결제 국가를 바꿀 수 없습니다. support@planq.kr 로 문의해 주세요.')
                  : res.error === 'card_payment_in_progress'
                    ? t('checkout.errors.cardInProgress')
                    : res.error === 'card_session_check_failed'
                      ? t('checkout.errors.cardCheckFailed')
                    : res.error === 'over_limit'
                      ? t('checkout.errors.overLimit')
                      : t('checkout.errors.checkoutFailed'));
          return;
        }
        setPaymentId(res.payment_id);
        setAmount(Number(res.amount || 0));
        if (res.currency) setCurrency(res.currency);
        // 서버가 실제로 보너스를 붙였는지는 응답이 말한다 — 화면이 추정하지 않는다.
        setBonusMonths(Number(res.bonus_months || 0));
        setPeriodEnd(res.period_end_preview || null);
        setTrialCarry(Number(res.trial_days_carried || 0));
      })
      .catch(() => { if (alive) setError(t('checkout.errors.checkoutFailed')); })
      .finally(() => { if (alive) setSubmitting(false); });
    return () => { alive = false; };
  }, [open, businessId, plan.code, cycle, billingCountry, currencyProp, existingPaymentId, existingAmount, existingPeriodEnd, existingTrialDaysCarried, trialOption, t]);

  if (!open) return null;

  const handleNotify = async () => {
    if (!paymentId || submitting) return;
    if (taxOpen && !taxValid) {
      setError(t('checkout.tax.requiredFields', '사업자번호·상호·대표자·이메일은 필수입니다.'));
      return;
    }
    setSubmitting(true);
    setError(null);
    const taxPayload: TaxInvoiceInput | null = taxOpen ? {
      biz_no: tax.biz_no.trim(), biz_name: tax.biz_name.trim(),
      ceo_name: tax.ceo_name.trim(), address: tax.address?.trim() || '',
      biz_type: tax.biz_type?.trim() || '', biz_item: tax.biz_item?.trim() || '',
      email: tax.email.trim(),
      contact_name: tax.contact_name?.trim() || '', contact_phone: tax.contact_phone?.trim() || '',
    } : null;
    const ok = await notifyPaymentPaid(businessId, paymentId, payerName.trim() || undefined, undefined, taxPayload);
    setSubmitting(false);
    if (!ok) {
      setError(t('checkout.errors.notifyFailed', '입금 통보 실패. 잠시 후 다시 시도해 주세요.'));
      return;
    }
    // 통보 완료 — 상태 "입금 확인 대기중". 확인 패널 표시 (확인 누르면 부모 status 갱신 + 닫기).
    setStep('notified');
  };

  // 카드 결제 — Stripe Hosted Checkout 로 리다이렉트. 성공은 webhook 이 활성화(진실원천).
  const handleStripe = async () => {
    if (!paymentId || submitting) return;
    setSubmitting(true);
    setError(null);
    const res = await startStripeCheckout(businessId, paymentId);
    if (res.ok) {
      await openExternalUrl(res.url); // 웹=리다이렉트 / 네이티브=인앱 브라우저. submitting 유지(버튼 잠금)
      return;
    }
    setSubmitting(false);
    setError(res.code === 'stripe_not_configured'
      ? t('checkout.stripe.notConfigured', '카드 결제가 아직 준비되지 않았습니다. 계좌이체를 이용해 주세요.')
      : t('checkout.stripe.failed', '카드 결제를 시작하지 못했습니다. 잠시 후 다시 시도해 주세요.'));
  };

  const fmtAmount = currency === 'KRW' ? t('amountKrw', { amount: Number(amount || 0).toLocaleString() }) : formatPrice(Number(amount || 0), currency);
  const cycleLabel = cycle === 'monthly' ? t('checkout.cycle.monthly') : t('checkout.cycle.yearly');

  return (
    <Backdrop onClick={onClose}>
      <Dialog ref={ref} role="dialog" aria-modal="true" aria-label={t('checkout.title')}
        onClick={(e) => e.stopPropagation()}>
        <ModalHeader>
          <Title>{t('checkout.title')}</Title>
          <CloseBtn type="button" onClick={onClose} aria-label="close">×</CloseBtn>
        </ModalHeader>

        {step === 'notified' ? (
          <>
            <Body>
              <NotifiedBox>
                <NotifiedIcon aria-hidden>
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                </NotifiedIcon>
                <NotifiedTitle>{t('checkout.notified.title', '입금 통보가 접수되었습니다')}</NotifiedTitle>
                <NotifiedDesc>{itemLabel ? t('checkout.notified.descAddon', 'PlanQ 운영팀이 입금을 확인하면 이 청구가 결제 완료로 바뀝니다. 한도는 이미 적용돼 있습니다.') : t('checkout.notified.desc', 'PlanQ 운영팀이 입금을 확인하면 구독이 활성화됩니다. 확인까지 잠시 시간이 걸릴 수 있습니다.')}</NotifiedDesc>
                <NotifiedMeta>
                  <span>{itemLabel || `${planDisplayName(plan)} · ${cycleLabel}`}</span>
                  <strong>{fmtAmount}</strong>
                </NotifiedMeta>
              </NotifiedBox>
            </Body>
            <Footer>
              <PrimaryBtn type="button" onClick={() => { onPaid(); onClose(); }}>
                {t('checkout.notified.ok', '확인')}
              </PrimaryBtn>
            </Footer>
          </>
        ) : (
        <>
        <Body>
          <Summary>
            <SummaryRow>
              <SummaryLabel>{itemLabel ? t('checkout.summary.item', '항목') : t('checkout.summary.plan')}</SummaryLabel>
              <SummaryValue>{itemLabel || `${planDisplayName(plan)} · ${cycleLabel}`}</SummaryValue>
            </SummaryRow>
            <SummaryRow>
              <SummaryLabel>{t('checkout.summary.amount')}</SummaryLabel>
              <AmountWrap>
                <SummaryAmount>{fmtAmount}</SummaryAmount>
                <CopyIconBtn
                  type="button"
                  onClick={() => copy(String(amount || 0), 'amt')}
                  aria-label={t('checkout.copy', '복사') as string}
                  title={t('checkout.copy', '복사') as string}
                >
                  {copyHit === 'amt' ? <CheckIcon /> : <ClipIcon />}
                </CopyIconBtn>
                {copyHit === 'amt' && <CopiedTag>{t('checkout.copied', '복사됨')}</CopiedTag>}
              </AmountWrap>
            </SummaryRow>
            {paymentId && (
              <SummaryRow>
                <SummaryLabel>{t('checkout.summary.paymentId')}</SummaryLabel>
                <SummaryValue>#{paymentId}</SummaryValue>
              </SummaryRow>
            )}
            {/* 보너스는 **서버 응답이 1 이상일 때만** 적는다. 자격 미달인데 띄우면 그 문구가 거짓이 된다. */}
            {bonusMonths > 0 && (
              <SummaryRow>
                <SummaryLabel>{t('checkout.summary.period', '이용 기간')}</SummaryLabel>
                <BonusValue>
                  {/* 연간이면 12개월 요금 + 보너스(추천 1개월은 연간에도 붙는다 — 2026-12-08) */}
                  {cycle === 'yearly'
                    ? t('checkout.bonusPeriodYearly', { total: bonusMonths + 12, bonus: bonusMonths, defaultValue: '{{total}}개월 (12개월 요금 + {{bonus}}개월 추가)' })
                    : t('checkout.bonusPeriod', {
                      total: bonusMonths + 1,
                      bonus: bonusMonths,
                      defaultValue: '{{total}}개월 (1개월 요금 + {{bonus}}개월 추가)',
                    })}
                </BonusValue>
              </SummaryRow>
            )}
            {/* 다음 결제일 — 보너스가 없어도 **항상** 적는다. 값은 서버 미리보기(확정과 같은 공식). */}
            {periodEnd && (
              <SummaryRow>
                <SummaryLabel>{t('checkout.summary.nextBillingLabel', '다음 결제')}</SummaryLabel>
                <SummaryValue data-testid="checkout-next-billing">
                  {t('checkout.nextBilling', {
                    date: formatDate(periodEnd),
                    defaultValue: '다음 결제일 {{date}}',
                  })}
                  {trialCarry > 0 && (
                    <TrialCarryNote>
                      {t('checkout.trialCarry', { days: trialCarry, defaultValue: '남은 체험 {{days}}일은 그대로 이어집니다' })}
                    </TrialCarryNote>
                  )}
                </SummaryValue>
              </SummaryRow>
            )}
          </Summary>

          {changingPlan && !itemLabel && <PlanChangeNote businessId={businessId} toPlan={plan.code} />}

          {/* 달러 = 카드만 — 계좌·입금자명·세금계산서·입금 통보가 없다(docs/OVERSEAS_USD_BILLING_DESIGN.md §2). */}
          {cardOnly ? (
            <CardOnlyNote data-testid="checkout-card-only">{stripeEnabled
              ? t('checkout.cardOnly', '해외 결제는 카드로만 받습니다. 결제가 끝나면 바로 활성화됩니다.')
              : t('checkout.errors.usdCardUnavailable', '해외 카드 결제를 준비하고 있습니다. 지금 결제하시려면 support@planq.kr 로 문의해 주세요.')}</CardOnlyNote>
          ) : (
          <BankBox>
            <BankLabel>{t('checkout.bank.title')}</BankLabel>
            {bankName && bankInfo?.account ? (
              <BankInfo>
                <BankRow>
                  <BankRowLabel>{t('checkout.bank.bankName', '은행')}</BankRowLabel>
                  <BankRowVal>{bankName}</BankRowVal>
                </BankRow>
                <BankRow>
                  <BankRowLabel>{t('checkout.bank.account', '계좌번호')}</BankRowLabel>
                  <BankRowVal>
                    <Mono>{bankInfo.account}</Mono>
                    <CopyIconBtn
                      type="button"
                      onClick={() => copy(bankInfo.account || '', 'acct')}
                      aria-label={t('checkout.copy', '복사') as string}
                      title={t('checkout.copy', '복사') as string}
                    >
                      {copyHit === 'acct' ? <CheckIcon /> : <ClipIcon />}
                    </CopyIconBtn>
                    {copyHit === 'acct' && <CopiedTag>{t('checkout.copied', '복사됨')}</CopiedTag>}
                  </BankRowVal>
                </BankRow>
                {bankHolder && (
                  <BankRow>
                    <BankRowLabel>{t('checkout.bank.holder')}</BankRowLabel>
                    <BankRowVal>{bankHolder}</BankRowVal>
                  </BankRow>
                )}
                {isEn && bankInfo?.swift && (
                  <BankRow>
                    <BankRowLabel>{t('checkout.bank.swift', 'SWIFT')}</BankRowLabel>
                    <BankRowVal>
                      <Mono>{bankInfo.swift}</Mono>
                      <CopyIconBtn
                        type="button"
                        onClick={() => copy(bankInfo.swift || '', 'swift')}
                        aria-label={t('checkout.copy', '복사') as string}
                        title={t('checkout.copy', '복사') as string}
                      >
                        {copyHit === 'swift' ? <CheckIcon /> : <ClipIcon />}
                      </CopyIconBtn>
                      {copyHit === 'swift' && <CopiedTag>{t('checkout.copied', '복사됨')}</CopiedTag>}
                    </BankRowVal>
                  </BankRow>
                )}
              </BankInfo>
            ) : (
              <BankFallback>{t('checkout.bank.contactSupport')}</BankFallback>
            )}
            <BankHint>{t('checkout.bank.memoHint', { paymentId: paymentId || '—' })}</BankHint>
          </BankBox>
          )}

          {/* 카드 결제 (Stripe) — 활성 시에만. 즉시 활성화(webhook). 은행송금과 택일. */}
          {stripeEnabled && paymentId && (
            <StripeBlock>
              {!cardOnly && <OrDivider><span>{t('checkout.or', '또는')}</span></OrDivider>}
              {/* ★ 세금계산서를 요청한 상태에서는 카드 결제를 막는다 (2026-09-14).
                  세금계산서는 **계좌이체를 수취하는 한국 법인**만 발행할 수 있다 —
                  카드 결제는 말레이시아 법인이 수취하므로 발행 주체가 아니다.
                  그 전에는 눌리게 두고 `handleStripe` 가 세금계산서 입력을 **조용히 버렸다**
                  (그 함수는 tax 를 아예 안 보낸다) — 사용자에게는 "신청했는데 안 나옴" 이 된다.
                  눌리게 두고 서버가 거절하는 것도, 눌리게 두고 버리는 것도 확인이 아니다. */}
              <CardPayBtn type="button" onClick={handleStripe} disabled={submitting || taxOpen}
                title={taxOpen ? (t('checkout.stripe.taxBlocked') as string) : undefined}>
                <CardIcon aria-hidden>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="1" y="4" width="22" height="16" rx="2" ry="2" /><line x1="1" y1="10" x2="23" y2="10" />
                  </svg>
                </CardIcon>
                {t('checkout.stripe.payWithCard', '카드로 결제')}
              </CardPayBtn>
              {/* ★ 법인명은 문구에 박지 않고 `config/legalEntities.ts` 에서 보간한다 —
                  약관·방침·푸터가 같은 값을 써야 한다. 폴백 문구에도 박지 않는다
                  (폴백이 뜨는 순간 화면마다 다른 법인명이 보이게 된다). */}
              <StripeHint>{taxOpen
                ? t('checkout.stripe.taxBlocked')
                : t('checkout.stripe.hint', { ...billingEntityVars() })}</StripeHint>
            </StripeBlock>
          )}

          {!cardOnly && (<>
          <Field>
            <FieldLabel>{t('checkout.payerName.label')}</FieldLabel>
            <Input
              type="text"
              value={payerName}
              onChange={(e) => setPayerName(e.target.value)}
              placeholder={t('checkout.payerName.placeholder')}
              maxLength={80}
            />
            <FieldHint>{t('checkout.payerName.hint')}</FieldHint>
          </Field>

          {/* 세금계산서 — 한국 사업자 옵션 (체크 시 펼침) */}
          <TaxToggle>
            <input type="checkbox" id="tax-toggle" checked={taxOpen} onChange={e => setTaxOpen(e.target.checked)} />
            <label htmlFor="tax-toggle">{t('checkout.tax.toggle', '사업자 — 세금계산서 발행 받기')}</label>
          </TaxToggle>
          {taxOpen && (
            <TaxFields>
              <Field>
                <FieldLabel>{t('checkout.tax.bizNo', '사업자등록번호')} *</FieldLabel>
                <Input value={tax.biz_no} onChange={e => setTax({ ...tax, biz_no: e.target.value })}
                  placeholder="123-45-67890" maxLength={20} />
              </Field>
              <Field>
                <FieldLabel>{t('checkout.tax.bizName', '상호')} *</FieldLabel>
                <Input value={tax.biz_name} onChange={e => setTax({ ...tax, biz_name: e.target.value })} maxLength={200} />
              </Field>
              <Field>
                <FieldLabel>{t('checkout.tax.ceoName', '대표자')} *</FieldLabel>
                <Input value={tax.ceo_name} onChange={e => setTax({ ...tax, ceo_name: e.target.value })} maxLength={80} />
              </Field>
              <Field>
                <FieldLabel>{t('checkout.tax.address', '사업장 주소')}</FieldLabel>
                <Input value={tax.address} onChange={e => setTax({ ...tax, address: e.target.value })} maxLength={500} />
              </Field>
              <Field>
                <FieldLabel>{t('checkout.tax.bizType', '업태')}</FieldLabel>
                <Input value={tax.biz_type} onChange={e => setTax({ ...tax, biz_type: e.target.value })} maxLength={100} placeholder={t('checkout.tax.bizTypePh', '예: 서비스업') as string} />
              </Field>
              <Field>
                <FieldLabel>{t('checkout.tax.bizItem', '종목')}</FieldLabel>
                <Input value={tax.biz_item} onChange={e => setTax({ ...tax, biz_item: e.target.value })} maxLength={100} placeholder={t('checkout.tax.bizItemPh', '예: 소프트웨어 개발') as string} />
              </Field>
              <Field>
                <FieldLabel>{t('checkout.tax.email', '세금계산서 받을 이메일')} *</FieldLabel>
                <Input type="email" value={tax.email} onChange={e => setTax({ ...tax, email: e.target.value })} maxLength={200} />
                <FieldHint>{t('checkout.tax.emailHint', '세금계산서 PDF 가 발행 후 이 주소로 발송됩니다.')}</FieldHint>
              </Field>
              <Field>
                <FieldLabel>{t('checkout.tax.contactName', '담당자명')}</FieldLabel>
                <Input value={tax.contact_name} onChange={e => setTax({ ...tax, contact_name: e.target.value })} maxLength={80} />
              </Field>
              <Field>
                <FieldLabel>{t('checkout.tax.contactPhone', '담당자 연락처')}</FieldLabel>
                <Input type="tel" value={tax.contact_phone} onChange={e => setTax({ ...tax, contact_phone: e.target.value })} maxLength={40} placeholder="010-1234-5678" />
              </Field>
            </TaxFields>
          )}
          </>)}

          {error && <ErrorBox>{error}</ErrorBox>}

          {!cardOnly && <Notice>{itemLabel
            ? t('checkout.noticeAddon', 'PlanQ 계좌로 입금하신 뒤 "입금했어요" 를 눌러 통보해 주세요. PlanQ 운영팀이 입금을 확인하면 이 청구가 결제 완료로 바뀝니다.')
            : t('checkout.notice', 'PlanQ 계좌로 입금하신 뒤 "입금했어요" 를 눌러 통보해 주세요. PlanQ 운영팀이 입금을 확인하면 구독이 활성화됩니다.')}</Notice>}
        </Body>

        <Footer>
          <SecondaryBtn type="button" onClick={onClose} disabled={submitting}>
            {t('checkout.cancel')}
          </SecondaryBtn>
          {/* 달러는 «입금했어요» 가 없다 — 카드 버튼이 본문에 있다(카드가 꺼져 있으면 서버가 결제 건을 만들지 않아 오류 문구만). */}
          {!cardOnly && (
          <PrimaryBtn type="button" onClick={handleNotify} disabled={submitting || !paymentId}>
            {submitting ? t('checkout.processing') : t('checkout.notify', '입금했어요')}
          </PrimaryBtn>
          )}
        </Footer>
        </>
        )}
      </Dialog>
    </Backdrop>
  );
}

const CardOnlyNote = styled.div`
  padding: 12px 14px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px;
  font-size: 0.8125rem; color: #475569; line-height: 1.6;
`;
const NotifiedBox = styled.div`
  display: flex; flex-direction: column; align-items: center; text-align: center;
  gap: 12px; padding: 24px 8px;
`;
const NotifiedIcon = styled.div`
  width: 56px; height: 56px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  background: #F0FDFA; color: #0D9488;
`;
const NotifiedTitle = styled.div`font-size: 1rem; font-weight: 700; color: #0F172A;`;
const NotifiedDesc = styled.div`font-size: 0.8125rem; color: #64748B; line-height: 1.6; max-width: 340px;`;
const NotifiedMeta = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  width: 100%; margin-top: 4px; padding: 12px 16px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px;
  span { font-size: 0.8125rem; color: #475569; font-weight: 600; }
  strong { font-size: 1rem; color: #0F172A; font-weight: 700; }
`;
const TaxToggle = styled.div`
  display: flex; align-items: center; gap: 8px;
  padding: 10px 12px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px;
  font-size: 0.8125rem; color: #334155;
  input { width: 16px; height: 16px; }
  label { cursor: pointer; user-select: none; }
`;
const TaxFields = styled.div`
  display: flex; flex-direction: column; gap: 12px;
  padding: 12px;
  background: #F0FDFA; border: 1px solid #99F6E4; border-radius: 8px;
`;
const Backdrop = styled.div`
  position: fixed; inset: var(--pq-popup-top, 0px) 0 0; background: rgba(15,23,42,0.5);
  display: flex; align-items: center; justify-content: center;
  z-index: 1200; padding: 16px;
  @media (max-width: 640px) { padding: 0; align-items: stretch; }
`;
const Dialog = styled.div`
  background: #FFFFFF; border-radius: 14px; width: min(480px, 100%);
  max-height: 90vh; display: flex; flex-direction: column;
  box-shadow: 0 20px 60px rgba(0,0,0,0.25);
  @media (max-width: 640px) {
    width: 100%; max-height: none; border-radius: 0;
    height: calc(var(--vvh, 100vh) - var(--pq-popup-top, 0px));
    /* 폰 전면 — 버튼 줄을 화면에 고정하지 않는다(modalShell phoneSheetFlow, 2026-10-22). */
    ${() => phoneSheetFlow(ModalHeader, Body)}
  }
`;
const ModalHeader = styled.div`
  display: flex; justify-content: space-between; align-items: center;
  padding: 16px 20px; border-bottom: 1px solid #E2E8F0;
  flex-shrink: 0;
`;
const Title = styled.h2`margin: 0; font-size: 1rem; font-weight: 700; color: #0F172A;`;
const CloseBtn = styled.button`
  /* touch-target-44: 폰 터치 타깃 (theme/tokens CONTROL.touchMin). 데스크탑 크기는 그대로. */
  @media (max-width: 640px) { min-width: 44px; min-height: 44px; }

  background: transparent; border: none; cursor: pointer; color: #64748B;
  font-size: 1.25rem; padding: 4px 8px; border-radius: 6px;
  &:hover { background: #F1F5F9; color: #0F172A; }
`;
const Body = styled.div`padding: 20px; display: flex; flex-direction: column; gap: 16px; flex: 1; overflow-y: auto; min-height: 0;`;

const Summary = styled.div`
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px;
  padding: 14px 16px; display: flex; flex-direction: column; gap: 8px;
`;
const SummaryRow = styled.div`display: flex; justify-content: space-between; align-items: baseline;`;
const SummaryLabel = styled.span`font-size: 0.75rem; color: #64748B; font-weight: 500;`;
const SummaryValue = styled.span`font-size: 0.8125rem; color: #0F172A; font-weight: 600;`;
const SummaryAmount = styled.span`font-size: 1.125rem; color: #0F172A; font-weight: 700;`;
const BonusValue = styled.span`font-size: 0.875rem; color: #0F766E; font-weight: 700;`;

const BankBox = styled.div`
  background: #F0FDFA; border: 1px solid #5EEAD4; border-radius: 10px;
  padding: 14px 16px; display: flex; flex-direction: column; gap: 8px;
`;
const TrialCarryNote = styled.span`
  display: block;
  margin-top: 2px;
  font-size: 0.75rem;
  font-weight: 500;
  color: #64748B;
`;
const BankLabel = styled.div`
  font-size: 0.6875rem; font-weight: 700; color: #0F766E;
  text-transform: uppercase; letter-spacing: 0.5px;
`;
const BankInfo = styled.div`display: flex; flex-direction: column; gap: 4px;`;
const BankFallback = styled.div`font-size: 0.8125rem; color: #64748B;`;
const BankHint = styled.div`font-size: 0.6875rem; color: #64748B; line-height: 1.5;`;

// ─── 카드 결제 (Stripe) 블록 — 은행송금과 택일. "또는" 구분선 + 카드 버튼 ───
const StripeBlock = styled.div`display: flex; flex-direction: column; gap: 10px;`;
const OrDivider = styled.div`
  display: flex; align-items: center; gap: 12px;
  color: #94A3B8; font-size: 0.75rem; font-weight: 600;
  &::before, &::after { content: ''; flex: 1; height: 1px; background: #E2E8F0; }
  span { flex-shrink: 0; }
`;
const CardPayBtn = styled.button`
  display: flex; align-items: center; justify-content: center; gap: 8px;
  width: 100%; min-height: 44px; padding: 0 16px;
  background: #635BFF; color: #FFFFFF;
  border: none; border-radius: 8px; font-size: 0.875rem; font-weight: 700; cursor: pointer;
  transition: background 120ms;
  &:hover:not(:disabled) { background: #524DE0; }
  &:disabled { background: #A5A1F0; cursor: not-allowed; }
`;
const CardIcon = styled.span`display: inline-flex; svg { width: 18px; height: 18px; }`;
const StripeHint = styled.div`font-size: 0.6875rem; color: #94A3B8; line-height: 1.5; text-align: center;`;

const Field = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const FieldLabel = styled.div`font-size: 0.75rem; font-weight: 600; color: #475569;`;
const FieldHint = styled.div`font-size: 0.6875rem; color: #94A3B8;`;
const Input = styled.input`
  width: 100%; padding: 10px 12px; border: 1px solid #E2E8F0;
  border-radius: 8px; font-size: 0.875rem; color: #0F172A;
  outline: none; transition: border-color 120ms;
  &:focus { border-color: #14B8A6; }
`;
const ErrorBox = styled.div`
  padding: 10px 12px; background: #FEF2F2; border: 1px solid #FECACA;
  border-radius: 8px; color: #B91C1C; font-size: 0.75rem;
`;
const Notice = styled.div`
  font-size: 0.6875rem; color: #94A3B8; line-height: 1.6;
`;

const Footer = styled.div`
  display: flex; justify-content: flex-end; gap: 8px;
  padding: 14px 20px; border-top: 1px solid #F1F5F9;
  flex-shrink: 0; background: #fff;
  /* 하단 라운드 — 배경이 껍데기 라운드를 덮지 않게. 규격은 Common/modalShell 하나다. */
  ${modalFooterRadius}
`;
const PrimaryBtn = styled.button`
  padding: 10px 20px; background: #0D9488; color: #FFFFFF;
  border: none; border-radius: 8px; font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { background: #0F766E; }
  &:disabled { background: #94A3B8; cursor: not-allowed; }
`;
const SecondaryBtn = styled.button`
  padding: 10px 16px; background: #FFFFFF; color: #334155;
  border: 1px solid #CBD5E1; border-radius: 8px; font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { background: #F8FAFC; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;

// ─── 복사 UI (금액·계좌) — Q Bill PublicInvoicePage 와 동일 상호작용, 아이콘 버튼 ───
const AmountWrap = styled.div`display: flex; align-items: center; gap: 8px;`;
const CopyIconBtn = styled.button`
  display: inline-flex; align-items: center; justify-content: center;
  width: 28px; height: 28px; flex-shrink: 0;
  background: #FFFFFF; border: 1px solid #CBD5E1; border-radius: 7px;
  color: #0F766E; cursor: pointer; padding: 0;
  transition: background 120ms, border-color 120ms;
  &:hover { background: #F0FDFA; border-color: #5EEAD4; }
  svg { width: 15px; height: 15px; }
`;
const CopiedTag = styled.span`font-size: 0.6875rem; font-weight: 600; color: #0D9488;`;
const BankRow = styled.div`display: flex; align-items: center; gap: 10px; min-height: 28px;`;
const BankRowLabel = styled.div`font-size: 0.75rem; color: #0F766E; font-weight: 600; width: 64px; flex-shrink: 0;`;
const BankRowVal = styled.div`display: flex; align-items: center; gap: 8px; font-size: 0.875rem; color: #0F172A; flex-wrap: wrap;`;
const Mono = styled.span`font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 700; letter-spacing: 0.2px;`;

function ClipIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}
function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}
