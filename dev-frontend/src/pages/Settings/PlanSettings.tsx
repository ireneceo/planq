// 구독 플랜 페이지 — 현재 플랜 카드 + 사용량 바 + 비교표 + Enterprise 문의 + 이력
import TrialRefundRequest from '../../components/Settings/TrialRefundRequest';
import PaymentHistory from '../../components/Settings/PaymentHistory';
import ReferralCard from '../../components/Settings/ReferralCard';
import SignupSurveyCard from '../../components/Common/SignupSurveyCard';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import {
  fetchCatalog, fetchStatus, changePlan, cancelScheduledChange, startTrial, switchTrialPlan,
  formatPrice, formatLimit, formatBytes, formatMinutes, usageColor, planDisplayName,
  type PlanDef, type PlanStatus, type PlanCode, type BillingCycle, type Currency, type PaymentLineItem,
} from '../../services/plan';
import { submitInquiry } from '../../services/inquiries';
import { useAuth, apiFetch } from '../../contexts/AuthContext';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import CheckoutModal from './CheckoutModal';
import PendingAddonInvoices from './PendingAddonInvoices';
import { PayDueCard, PayDueHead, PayDueLabel, PayDueRow, PayDueInfo, PayDuePlan, PayDueAmount, PayDueLines, PayDueHint, PayDueBtn, StateBadge } from './payDueStyles';
import AddonSection from './AddonSection';
import { browserRegion } from '../../utils/countries';
import BillingCountryPicker from './BillingCountryPicker';
import { Seg, SegBtn } from './planSegStyles';
import { CheckIcon } from '../../components/Common/Icons';
import { canPurchaseInApp } from '../../utils/purchase';
import { actsAsPlatformAdmin } from '../../utils/platformRole';

interface Props { businessId: number; }

const PlanSettings: React.FC<Props> = ({ businessId }) => {
  const { t, i18n } = useTranslation('plan');
  const { formatDate } = useTimeFormat();
  const { user } = useAuth();
  const isOwnerRole = user?.business_role === 'owner' || actsAsPlatformAdmin(user);

  const [catalog, setCatalog] = useState<PlanDef[]>([]);
  const [status, setStatus] = useState<PlanStatus | null>(null);
  // 결제 국가 — 통화는 서버 판정(status.billing)이 정한다. 잠기지 않았을 때만 사람이 나라를 고른다
  //   (KR = 원화 · 그 밖 = 달러 카드). 2026-12-08 해외 USD 결제(docs/OVERSEAS_USD_BILLING_DESIGN.md) — 옛 KRW/USD «참고 가격» 토글을 바꿈.
  const [countryPick, setCountryPick] = useState<string | null>(null);
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [actionPlan, setActionPlan] = useState<PlanCode | null>(null);  // 업그레이드/다운그레이드 모달 대상
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [cancelScheduleOpen, setCancelScheduleOpen] = useState(false);
  // P-2: bank info — PlanQ SaaS 결제 계좌 (워크스페이스 계좌 아님!)
  // 워크스페이스 owner 가 PlanQ 구독료를 송금할 PlanQ 자체 계좌 정보
  const [bankInfo, setBankInfo] = useState<{ name?: string; account?: string; holder?: string; name_en?: string | null; holder_en?: string | null; swift?: string | null } | null>(null);
  const [stripeEnabled, setStripeEnabled] = useState(false);
  useEffect(() => {
    apiFetch(`/api/plan/bank-info`)
      .then(r => r.json())
      .then(j => {
        if (j.success && j.data) {
          setStripeEnabled(!!j.data.stripe_enabled);
          setBankInfo({
            name: j.data.name || undefined,
            account: j.data.account || undefined,
            holder: j.data.holder || undefined,
            name_en: j.data.name_en || null,
            holder_en: j.data.holder_en || null,
            swift: j.data.swift || null,
          });
        } else {
          setBankInfo(null);
          setStripeEnabled(false);
        }
      })
      .catch(() => { setBankInfo(null); setStripeEnabled(false); });
  }, []);

  // ─── Enterprise 문의 ───
  const [inquiryOpen, setInquiryOpen] = useState(false);
  const [inquirySubmitting, setInquirySubmitting] = useState(false);
  const [inquirySuccess, setInquirySuccess] = useState<{ email: string } | null>(null);
  const [inquiryErr, setInquiryErr] = useState(false);
  const [inqName, setInqName] = useState('');
  const [inqEmail, setInqEmail] = useState('');
  const [inqCompany, setInqCompany] = useState('');
  const [inqPhone, setInqPhone] = useState('');
  const [inqMessage, setInqMessage] = useState('');

  // 환불 요청은 문의가 아니라 결제에 묶인 요청이다(components/Settings/RefundRequestModal — 2026-10-19)
  const openInquiry = useCallback((_mode: 'enterprise' = 'enterprise') => {
    // 로그인 사용자 정보 prefill
    setInqName(user?.name || '');
    setInqEmail(user?.email || '');
    setInqCompany(user?.business_name || '');
    setInqPhone('');
    setInqMessage('');
    setInquiryErr(false);
    setInquirySuccess(null);
    setInquiryOpen(true);
  }, [user]);

  const submitInquiryForm = useCallback(async () => {
    if (!inqName.trim() || !inqEmail.trim() || !inqMessage.trim()) return;
    setInquirySubmitting(true);
    setInquiryErr(false);
    const r = await submitInquiry({
      kind: 'enterprise',
      source: 'plan_page',
      business_id: businessId || null,
      from_name: inqName,
      from_email: inqEmail,
      from_company: inqCompany || undefined,
      from_phone: inqPhone || undefined,
      message: inqMessage,
    });
    setInquirySubmitting(false);
    if (r) setInquirySuccess({ email: inqEmail });
    else setInquiryErr(true);
  }, [inqName, inqEmail, inqCompany, inqPhone, inqMessage, businessId]);

  // 표에 표시할 플랜 — Enterprise 는 별도 섹션으로 이동 (Irene 요청)
  const comparisonPlans = useMemo(() => catalog.filter(p => p.code !== 'enterprise'), [catalog]);

  const load = useCallback(async () => {
    const [c, s] = await Promise.all([fetchCatalog(), fetchStatus(businessId)]);
    setCatalog(c); setStatus(s);
  }, [businessId]);
  useEffect(() => { setStatus(null); load(); }, [load]);   // 워크스페이스가 바뀌면 앞 곳 값을 남기지 않는다
  // 한도 창에서 체험 플랜을 바꾸면(LimitReachedDialog) 이 화면도 다시 읽는다
  useEffect(() => {
    const onChanged = () => { void load(); };
    window.addEventListener('planq:plan-changed', onChanged);
    return () => window.removeEventListener('planq:plan-changed', onChanged);
  }, [load]);

  const currentPlan = status?.plan;
  const usage = status?.usage;
  // 사용량 막대의 한도 = 실제로 적용되는 한도(체험 중 Cue·녹음 캡, add-on 합산). 없으면 플랜 정가 한도.
  const billing = status?.billing;
  const billingCountry = billing?.locked ? null
    : (countryPick || billing?.country || (billing?.suggested_country === 'KR' ? 'KR' : (browserRegion() || 'US')));
  const currency: Currency = billing?.locked ? billing.currency : (billingCountry === 'KR' ? 'KRW' : 'USD');
  const effLimits = currentPlan ? { ...currentPlan.limits, ...(status?.effective_limits || {}) } : null;

  // 금액 내역 줄(플랜 + 애드온) — 미결제 청구 카드와 현재 플랜 카드가 같이 쓴다.
  const renderChargeLines = (lines: PaymentLineItem[], cur: Currency, testId: string) => (
    <PayDueLines data-testid={testId}>
      {lines.map((l, i) => (
        <li key={`${l.kind}-${l.code}-${i}`}>
          <span>
            {l.kind === 'plan'
              ? t('payDue.linePlan', { name: planDisplayName(catalog.find(p => p.code === l.code)) || l.label, defaultValue: '{{name}} 플랜' })
              : l.kind === 'referral_discount'
              ? t('payDue.lineReferral', { pct: l.pct || 20, defaultValue: '추천 할인 {{pct}}%' })
              : l.kind === 'survey_discount'
              ? t('payDue.lineSurvey', { pct: l.pct || 20, defaultValue: '가입 설문 할인 {{pct}}%' })
              : t('payDue.lineAddon', {
                name: t(`payDue.addonName.${l.code}`, { defaultValue: l.label }),
                qty: l.quantity || 1,
                defaultValue: '{{name}} × {{qty}}',
              })}
            {l.kind === 'addon' && (l.months || 1) > 1 && t('payDue.lineMonths', { months: l.months, defaultValue: ' × {{months}}개월' })}
          </span>
          <span>{formatPrice(Number(l.amount), cur)}</span>
        </li>
      ))}
    </PayDueLines>
  );

  // ─── 미결제 청구 결제 흐름 (피드백: 배너 "결제하러 가기" → 플랜 재선택이 아니라 청구 내역 보고 결제) ───
  // 미결제 payment 가 있으면 그 구독 플랜으로 CheckoutModal(입금 안내 + mark-paid)을 직접 연다.
  // 미결제 청구가 무슨 플랜의 청구인가 — 그 청구의 플랜 줄이 정본(올리기 청구는 지금 쓰는 플랜과 다르다:
  //   «베이직 · 월간 83,900원» 아래 «프로 플랜 79,000원» 이 함께 보였다 · 2026-12-17)
  const pendingPlanCode = useMemo<PlanCode | null>(() => {
    const line = (status?.pending_payment?.line_items || []).find(l => l.kind === 'plan');
    return (line?.code as PlanCode) || (status?.subscription?.plan_code as PlanCode) || status?.plan?.code || null;
  }, [status]);
  const openPayDue = useCallback(() => {
    if (!status?.pending_payment) return;
    const code = pendingPlanCode;
    if (!code || code === 'free' || code === 'enterprise') return;
    if (status.pending_payment.cycle) setCycle(status.pending_payment.cycle as BillingCycle);
    setActionPlan(code);
    setPaymentOpen(true);
  }, [status, pendingPlanCode]);

  // 배너 CTA → /business/settings/plan?pay=1 로 진입 시 미결제 결제 모달 자동 오픈 (한 번만).
  const [searchParams, setSearchParams] = useSearchParams();
  const payParamHandled = useRef(false);
  useEffect(() => {
    if (payParamHandled.current) return;
    if (searchParams.get('pay') !== '1') return;
    if (!status?.pending_payment) return;
    payParamHandled.current = true;
    openPayDue();
    const sp = new URLSearchParams(searchParams);
    sp.delete('pay');
    setSearchParams(sp, { replace: true });
  }, [searchParams, status, openPayDue, setSearchParams]);

  // ─── 카드 결제(Stripe)에서 돌아왔을 때 (2026-12-17 · Irene «카드결제가 구독하는 형태로 잘 이어지는지») ───
  //   결제 확정은 웹훅이 한다 — 돌아온 순간엔 아직 «결제가 필요한 청구 · 계좌이체로 입금하신 뒤…» 가 보일 수 있었다.
  //   돌아온 주소(?stripe=success|cancel&payment_id=)를 읽어 «확인 중 → 완료(다음 결제일)» / «결제 안 됨 → 다시 결제» 를 보여 준다.
  type StripeReturn = { kind: 'checking' | 'done' | 'slow' | 'canceled'; paymentId: number };
  const [stripeReturn, setStripeReturn] = useState<StripeReturn | null>(null);
  const stripeParamHandled = useRef(false);
  useEffect(() => {
    if (stripeParamHandled.current) return;
    const kind = searchParams.get('stripe');
    if (kind !== 'success' && kind !== 'cancel') return;
    stripeParamHandled.current = true;
    const pid = Number(searchParams.get('payment_id') || 0);
    if (pid > 0) setStripeReturn({ kind: kind === 'success' ? 'checking' : 'canceled', paymentId: pid });
    const sp = new URLSearchParams(searchParams);
    sp.delete('stripe'); sp.delete('payment_id');
    setSearchParams(sp, { replace: true });
  }, [searchParams, setSearchParams]);
  // 돌아온 결제가 추가 구매 청구였는지 — 확정되면 목록에서 빠지므로 본 적 있는 번호를 기억한다(완료 문구를 가른다)
  const seenAddonPayIds = useRef<Set<number>>(new Set());
  useEffect(() => { (status?.pending_addon_payments || []).forEach(p => seenAddonPayIds.current.add(p.id)); }, [status]);
  const stillPending = useCallback((s: PlanStatus | null, pid: number) => (
    !!s && (s.pending_payment?.id === pid || (s.pending_addon_payments || []).some(p => p.id === pid))
  ), []);
  useEffect(() => {
    if (stripeReturn?.kind !== 'checking') return;
    const pid = stripeReturn.paymentId;
    let alive = true; let tries = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      tries += 1;
      try {
        const s = await fetchStatus(businessId);
        if (!alive) return;
        if (s) setStatus(s);
        if (s && !stillPending(s, pid)) { setStripeReturn({ kind: 'done', paymentId: pid }); return; }
      } catch { /* 다음 차례에 다시 */ }
      if (!alive) return;
      if (tries >= 20) { setStripeReturn({ kind: 'slow', paymentId: pid }); return; }
      timer = setTimeout(tick, 3000);
    };
    timer = setTimeout(tick, 1500);
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, [stripeReturn, businessId, stillPending]);

  // 업그레이드 여부 판별용 순서
  const planOrder: PlanCode[] = ['free', 'starter', 'basic', 'pro', 'enterprise'];
  const isUpgrade = (target: PlanCode) => {
    if (!currentPlan) return false;
    return planOrder.indexOf(target) > planOrder.indexOf(currentPlan.code);
  };

  const handleAction = async (target: PlanCode) => {
    if (target === 'enterprise') {
      // Enterprise 는 표에서 제외되었으므로 이 분기는 실행되지 않지만,
      // 혹시 남은 호출이 있어도 문의 모달로 안전하게 유도.
      openInquiry('enterprise');
      return;
    }
    if (isUpgrade(target)) {
      setActionPlan(target);
      setPaymentOpen(true);
    } else {
      // 다운그레이드 확인 모달
      setActionPlan(target);
    }
  };

  // ─── 체험 선택지 (2026-09-23) — 「지금 결제하면 1개월 추가」 ───
  // 보너스 개월·자격은 서버가 판정한다(status.prepay_bonus). 화면은 «선택지 코드»만 실어 보낸다.
  const [prepayOption, setPrepayOption] = useState<string | null>(null);
  const prepay = status?.prepay_bonus || null;
  const openPrepay = useCallback(() => {
    if (!status || !prepay?.available) return;
    const code = (status.plan?.code as PlanCode);
    if (!code || code === 'free' || code === 'enterprise') return;
    setCycle('monthly');           // 보너스는 월간 선불 상품이다
    setPrepayOption(prepay.option);
    setActionPlan(code);
    setPaymentOpen(true);
  }, [status, prepay]);

  // P-2 자체 결제 흐름 — CheckoutModal 의 onPaid 가 직접 status 갱신
  const handleCheckoutPaid = useCallback(async () => {
    setPaymentOpen(false);
    setActionPlan(null);
    setPrepayOption(null);
    await load();
  }, [load]);

  const [downgradeErr, setDowngradeErr] = useState('');
  const handleDowngradeConfirm = async () => {
    if (!actionPlan) return;
    setDowngradeErr('');
    const r = await changePlan(businessId, actionPlan, cycle);
    if (r && r.error) {
      setDowngradeErr(r.error === 'addon_not_available_on_target'
        ? t('confirm.downgradeAddonBlocked', '내릴 플랜에서는 쓸 수 없는 추가 구매(예: 멤버 추가)가 있습니다. 먼저 추가 구매를 정리해야 하니 문의해 주세요.')
        : t('confirm.downgradeFailed', '플랜을 바꾸지 못했습니다. 잠시 후 다시 시도해 주세요.'));
      return;
    }
    if (r) { setActionPlan(null); await load(); }
  };

  const handleCancelSchedule = async () => {
    await cancelScheduledChange(businessId);
    setCancelScheduleOpen(false);
    await load();
  };

  const handleStartTrial = async (target: Exclude<PlanCode, 'free' | 'enterprise'>) => {
    const ok = await startTrial(businessId, target);
    if (ok) await load();
  };

  // ─── 체험 중 플랜 바꾸기 (2026-10-09) — 결제 없이, 체험 종료일 그대로. 가능 여부는 서버 판정(status.trial_plan_switch) ───
  const isOwnerish = user?.business_role === 'owner' || actsAsPlatformAdmin(user);
  const canTrialSwitch = !!status?.trial_plan_switch?.available && isOwnerish;
  const [trialSwitching, setTrialSwitching] = useState<PlanCode | null>(null);
  const [trialSwitchErr, setTrialSwitchErr] = useState('');
  const handleTrialSwitch = async (target: Exclude<PlanCode, 'free' | 'enterprise'>) => {
    if (trialSwitching) return;
    setTrialSwitching(target); setTrialSwitchErr('');
    try {
      const r = await switchTrialPlan(businessId, target);
      if (r.ok) { await load(); return; }
      if (r.exceeds && r.exceeds.length) {
        const parts = r.exceeds.map((x) => `${t(`usage.${x.key === 'storage_bytes' ? 'storage' : x.key}`, x.key)} ${x.key === 'storage_bytes' ? formatBytes(x.used) : x.used} / ${x.key === 'storage_bytes' ? formatBytes(x.limit) : x.limit}`);
        setTrialSwitchErr(t('trialSwitch.overLimit', { items: parts.join(', '), defaultValue: '지금 사용량이 그 플랜 한도를 넘어 바꿀 수 없어요 — {{items}}' }) as string);
      } else if (r.error === 'card_payment_in_progress' || r.error === 'card_session_check_failed') {
        setTrialSwitchErr(t(r.error === 'card_payment_in_progress' ? 'checkout.errors.cardInProgress' : 'checkout.errors.cardCheckFailed') as string);
      } else {
        setTrialSwitchErr(t('trialSwitch.error', '바꾸지 못했어요. 잠시 뒤 다시 시도해 주세요.') as string);
      }
    } finally { setTrialSwitching(null); }
  };

  // 뼈대는 처음 한 번만 — 다시 읽을 때마다 화면을 걷어 내면 충전·추가 신청의 결과 문장과 스크롤 자리가 사라진다(2026-12-24)
  if (!status || !currentPlan || !usage) return <Skeleton />;

  return (
    <Wrap>
      {/* 결제 면제 안내 (운영 #275) — 내부 워크스페이스·테스터 고객.
          결제 CTA 를 그냥 숨기기만 하면 "왜 결제가 안 되지" 가 되므로 이유를 명시하고,
          한도 조정 경로(관리자 문의)를 같이 준다 — 쿼터 초과 시 막다른 길 방지. */}
      {status.exempt && (
        <ExemptCard role="status">
          <ExemptTitle>
            {t(`exempt.title.${status.exempt_kind || 'internal'}`, {
              defaultValue: t('exempt.title.internal', '내부 이용 워크스페이스 — 구독료가 청구되지 않습니다'),
            })}
          </ExemptTitle>
          <ExemptDesc>
            {t('exempt.desc', '결제·유예·강등 없이 계속 사용할 수 있습니다. 한도 조정이 필요하면 플랫폼 관리자에게 문의해 주세요.')}
            {status.exempt_until && ` · ${t('exempt.until', { date: formatDate(status.exempt_until) })}`}
          </ExemptDesc>
        </ExemptCard>
      )}

      {/* 미결제 청구 — 입금 통보 진입점. 통보 후엔 "입금 확인 대기중" 상태로 전환 (관리자 확인 후 활성화). */}
      {/* App Store 3.1.1 — 앱 안에서는 금액·입금 안내·결제 버튼을 띄우지 않는다(모달도 앱에선 없다) */}
      {/* 카드 결제에서 돌아옴 — 확인 중 · 완료(다음 결제일) · 늦어짐 · 결제 안 됨 */}
      {stripeReturn && (() => {
        const sr = stripeReturn;
        const done = sr.kind === 'done';
        const isPlanPay = !seenAddonPayIds.current.has(sr.paymentId);
        const nextAt = status.subscription?.next_billing_at || status.subscription?.current_period_end || null;
        const title = sr.kind === 'checking' ? t('stripeReturn.checkingTitle', '카드 결제를 확인하고 있습니다')
          : done ? t('stripeReturn.doneTitle', '카드 결제가 완료되었습니다')
          : sr.kind === 'slow' ? t('stripeReturn.slowTitle', '결제 확인이 늦어지고 있습니다')
          : t('stripeReturn.canceledTitle', '카드 결제가 끝나지 않았습니다');
        const desc = sr.kind === 'checking' ? t('stripeReturn.checkingDesc', '결제사에서 확인이 오면 이 화면이 저절로 바뀝니다. 다시 결제하지 마세요.')
          : done ? (isPlanPay && status.subscription?.status === 'active'
            ? t('stripeReturn.doneDescPlan', {
              plan: planDisplayName(catalog.find(p => p.code === status.subscription?.plan_code)) || planDisplayName(currentPlan),
              date: nextAt ? formatDate(nextAt) : '-',
              defaultValue: '{{plan}} 구독이 시작되었습니다. 다음 결제일은 {{date}} 입니다 — 그 전에 결제 안내를 보내 드리고, 이 화면에서 카드로 바로 결제할 수 있습니다.',
            })
            : t('stripeReturn.doneDesc', '결제가 반영되었습니다.'))
          : sr.kind === 'slow' ? t('stripeReturn.slowDesc', '결제는 접수되었을 수 있습니다. 몇 분 안에 저절로 반영되니 다시 결제하지 마시고, 계속 반영되지 않으면 support@planq.kr 로 알려 주세요.')
          : t('stripeReturn.canceledDesc', '청구는 그대로 남아 있습니다. 카드 결제를 다시 하거나 계좌이체로 낼 수 있습니다.');
        const canRetry = sr.kind === 'canceled' && status.pending_payment?.id === sr.paymentId;
        return (
          <PayDueCard data-testid="plan-stripe-return" data-state={sr.kind} role="status" $notified={sr.kind !== 'canceled'}>
            <PayDueHead>
              <PayDueLabel $notified={sr.kind !== 'canceled'}>{title}</PayDueLabel>
              {sr.kind === 'checking' && <StateBadge $kind="trial">{t('stripeReturn.checkingBadge', '확인 중')}</StateBadge>}
              {done && <StateBadge $kind="active">{t('stripeReturn.doneBadge', '완료')}</StateBadge>}
            </PayDueHead>
            <PayDueRow>
              <PayDueInfo><PayDueHint>{desc}</PayDueHint></PayDueInfo>
              {canRetry ? (
                <PayDueBtn type="button" data-testid="plan-stripe-retry" onClick={() => { setStripeReturn(null); openPayDue(); }}>
                  {t('stripeReturn.retry', '다시 결제하기')}
                </PayDueBtn>
              ) : sr.kind !== 'checking' && (
                <PayDueBtn type="button" $notified onClick={() => setStripeReturn(null)}>
                  {t('stripeReturn.close', '닫기')}
                </PayDueBtn>
              )}
            </PayDueRow>
          </PayDueCard>
        );
      })()}

      {canPurchaseInApp() && status.pending_payment && !(stripeReturn && stripeReturn.kind !== 'canceled' && stripeReturn.paymentId === status.pending_payment.id) && (() => {
        const notified = !!status.pending_payment.notify_paid_at;
        const upcoming = status.pending_payment.stage === 'upcoming';   // 기간 안 미리 청구 — 연체로 보이지 않게(renewalEarly)
        return (
        <PayDueCard id="pay-due" $notified={notified} $upcoming={upcoming}>
          <PayDueHead>
            <PayDueLabel $notified={notified} $upcoming={upcoming}>
              {notified ? t('payDue.waitingTitle', '입금 확인 대기중') : upcoming ? t('payDue.upcomingTitle', '다음 이용 기간 청구') : t('payDue.title', '결제가 필요한 청구')}
            </PayDueLabel>
            {notified
              ? <StateBadge $kind="grace">{t('payDue.waitingBadge', '확인 대기')}</StateBadge>
              : (status.in_grace && <StateBadge $kind="grace">{t('current.grace')}</StateBadge>)}
          </PayDueHead>
          <PayDueRow>
            <PayDueInfo>
              <PayDuePlan>
                {planDisplayName(catalog.find(p => p.code === (pendingPlanCode || currentPlan.code))) || planDisplayName(currentPlan)}
                {' · '}
                {status.pending_payment.cycle === 'yearly' ? t('comparison.yearly') : t('comparison.monthly')}
              </PayDuePlan>
              <PayDueAmount>
                {formatPrice(Number(status.pending_payment.amount), (status.pending_payment.currency as Currency) || 'KRW')}
              </PayDueAmount>
              {upcoming && status.pending_payment.due_at && <PayDueHint>{t('payDue.upcomingPeriod', { end: formatDate(status.pending_payment.due_at), next: status.pending_payment.period_end_preview ? formatDate(status.pending_payment.period_end_preview) : '-' })}</PayDueHint>}
              {/* 애드온이 실린 청구면 내역 — 플랜만 보이면 «멤버를 추가해도 금액이 같다» 로 읽힌다 */}
              {(status.pending_payment.line_items || []).some(l => l.kind !== 'plan') && (
                renderChargeLines(status.pending_payment.line_items || [], (status.pending_payment.currency as Currency) || 'KRW', 'paydue-lines')
              )}
              <PayDueHint>
                {notified
                  ? t('payDue.waitingHint', '입금 통보가 접수되었습니다. 관리자가 입금을 확인하면 자동으로 활성화됩니다.')
                  : (status.pending_payment.currency || 'KRW') !== 'KRW'
                    ? t('payDue.hintCardOnly', '카드로 결제하면 바로 활성화됩니다.')
                    : stripeEnabled
                      ? t('payDue.hintCard', '카드로 바로 결제하거나, 계좌이체 뒤 "입금했어요" 를 눌러 주세요. 카드 결제는 바로 활성화됩니다.')
                      : t('payDue.hint', '계좌이체로 입금하신 뒤 "입금했어요" 를 눌러주세요. 관리자가 입금을 확인하면 활성화됩니다.')}
              </PayDueHint>
            </PayDueInfo>
            <PayDueBtn type="button" onClick={openPayDue} $notified={notified} $upcoming={upcoming}>
              {notified ? t('payDue.ctaNotified', '다시 통보하기') : t('payDue.cta', '결제 진행하기')}
            </PayDueBtn>
          </PayDueRow>
        </PayDueCard>
        );
      })()}

      {/* 따로 발행된 추가 구매 청구(일할·별도) — 카드 + 입금 창(2026-11-29 Fable 설계 5) */}
      {canPurchaseInApp() && (
        <PendingAddonInvoices businessId={businessId} items={status.pending_addon_payments || []} plan={currentPlan} bankInfo={bankInfo} stripeEnabled={stripeEnabled} onPaid={load} />
      )}

      {/* 현재 플랜 카드 */}
      <CurrentCard $plan={currentPlan.code}>
        <CardHead>
          <PlanBadge $code={currentPlan.code}>{planDisplayName(currentPlan)}</PlanBadge>
          <PlanTitle>{currentPlan.name}</PlanTitle>
          <StatusBadges>
            {status.in_trial && <StateBadge $kind="trial">{t('current.trial')}</StateBadge>}
            {status.in_grace && <StateBadge $kind="grace">{t('current.grace')}</StateBadge>}
            {!status.in_trial && !status.in_grace && status.active && <StateBadge $kind="active">{t('current.active')}</StateBadge>}
          </StatusBadges>
        </CardHead>
        {/* App Store 3.1.1 — 앱 안에서는 금액을 보여주지 않는다. 결제 경로가 없는 화면에 가격만
            떠 있으면 "밖에서 사라" 는 안내로 읽힌다(마케팅 /pricing 을 앱에서 막은 것과 같은 이유).
            현재 플랜 이름·상태·사용량은 그대로 — 그건 구독 상태 표시라 규정 대상이 아니다. */}
        {canPurchaseInApp() && (
        <PriceRow>
          {currentPlan.code === 'enterprise' ? (
            <Price>{t('comparison.contact')}</Price>
          ) : currentPlan.price_monthly.KRW === 0 ? (
            <Price>{t('comparison.free')}</Price>
          ) : status.recurring_charge ? (
            // 정기 요금 = 플랜 + 지금 붙은 추가 슬롯(서버 billing.buildRenewalLines — 청구와 같은 내역)
            <>
              <Price data-testid="plan-current-price">{formatPrice(Number(status.recurring_charge.amount), status.recurring_charge.currency)}</Price>
              <PriceUnit>/ {status.recurring_charge.cycle === 'yearly' ? t('comparison.year') : t('comparison.month')}</PriceUnit>
            </>
          ) : (
            <>
              <Price>{formatPrice(currentPlan.price_monthly[currency], currency)}</Price>
              <PriceUnit>/ {t('comparison.month')}</PriceUnit>
            </>
          )}
        </PriceRow>
        )}
        {canPurchaseInApp() && status.recurring_charge && status.recurring_charge.line_items.some(l => l.kind !== 'plan') &&
          renderChargeLines(status.recurring_charge.line_items, status.recurring_charge.currency, 'plan-current-lines')}
        <MetaRow>
          {status.in_trial && status.trial_ends_at && (
            <Meta>{t('current.trialEnds', { days: Math.ceil((new Date(status.trial_ends_at).getTime() - Date.now()) / 86400000) })}</Meta>
          )}
          {status.plan_expires_at && !status.in_trial && (
            <Meta>{t('current.expires', { date: formatDate(status.plan_expires_at) })}</Meta>
          )}
          {status.scheduled_plan && (
            <Meta style={{ color: '#C2410C' }}>
              {t('current.scheduledDown', {
                plan: planDisplayName(catalog.find(p => p.code === status.scheduled_plan)) || status.scheduled_plan,
                date: status.plan_expires_at ? formatDate(status.plan_expires_at) : '-'
              })}
              <LinkBtn type="button" onClick={() => setCancelScheduleOpen(true)}>{t('current.cancelSchedule')}</LinkBtn>
            </Meta>
          )}
        </MetaRow>
      </CurrentCard>

      {/* 체험 중 결제 «해지하고 환불 요청» (2026-10-09 · docs/TRIAL_REFUND_DESIGN.md) — 자격은 서버 /status.trial_refund */}
      {businessId && (
        <TrialRefundRequest businessId={businessId} state={status.trial_refund} onChanged={load}
          formatMoney={(n, cur) => formatPrice(n, cur as Currency)} formatDate={(d) => formatDate(d)} />
      )}

      {/* 체험 선택지 — 「지금 결제하면 1개월 추가」 (2026-09-23).
          canPurchaseInApp(): App Store 3.1.1 — 앱 안에서는 구매 표면을 띄우지 않는다.
          자격(prepay.available)은 서버 판정이라 화면이 결제 이력을 따로 세지 않는다. */}
      {/* 무료(2026-11-25 — 체험 끝은 무료로 내려간다)에는 «지금 플랜» 이 유료가 아니라 이 카드가 고를 플랜이 없다 → 숨긴다.
          무료에서 결제는 아래 플랜 카드 «업그레이드» 로 고른다. 그 창에는 «1개월 추가» 보너스가 보이지 않는다
          (체험이 끝난 곳에 보너스를 줄지는 정책 선택 — 2026-11-25 Fable 비차단 지적, Irene 결정 전 그대로). */}
      {canPurchaseInApp() && prepay?.available && !status.exempt && prepay.months > 0 && status.plan?.code !== 'free' && (
        <PrepayCard id="prepay" data-testid="plan-prepay-card">
          <PrepayHead>
            <PrepayLabel>{t('prepay.label', '체험 선택')}</PrepayLabel>
          </PrepayHead>
          <PrepayRow>
            <PrepayInfo>
              <PrepayTitle>{t('prepay.title', { months: prepay.months, defaultValue: '지금 결제하면 {{months}}개월을 더 드립니다' })}</PrepayTitle>
              <PrepayHint>
                {/* 체험 중이면 유료 기간은 체험이 끝나는 날부터다(billing.resolvePeriodStart) — «지금부터 2개월» 로 읽히지 않게 말한다. */}
                {status.in_trial
                  ? t('prepay.descTrial', {
                    months: prepay.months,
                    total: prepay.months + 1,
                    defaultValue: '체험은 끝까지 그대로 쓰고, 체험이 끝나는 날부터 {{total}}개월 이용합니다(1개월 요금). 다음 결제는 그 뒤이고, 그 전에 해지하면 추가 청구가 없습니다.',
                  })
                  : t('prepay.desc', {
                    months: prepay.months,
                    total: prepay.months + 1,
                    defaultValue: '1개월 요금으로 {{total}}개월을 이용합니다. 다음 결제는 {{total}}개월 뒤이고, 그 전에 해지하면 추가 청구가 없습니다.',
                  })}
              </PrepayHint>
              {/* 체험이 끝난 곳에 «체험이 끝나기 전에 해지하면 전액 환불» 은 틀린 돈 안내다 — 체험 중에만 */}
              {status.in_trial && (
                <PrepayNote>
                  {t('prepay.refundNote', '체험이 끝나기 전에 해지하면 전액 환불됩니다. 체험이 끝난 뒤의 환불은 약관 제4조(환불 정책)를 따릅니다.')}
                </PrepayNote>
              )}
            </PrepayInfo>
            <PrepayBtn type="button" data-testid="plan-prepay-bonus" onClick={openPrepay}>
              {t('prepay.cta', '지금 결제하기')}
            </PrepayBtn>
          </PrepayRow>
        </PrepayCard>
      )}

      {/* 사용량 바 — #usage 앵커로 외부 링크 (UsageWarningCard / LimitReachedDialog) 에서 점프 가능. */}
      <Section id="usage">
        <SectionTitle>{t('usage.title')}</SectionTitle>
        <UsageGrid>
          <UsageRow
            label={t('usage.members')}
            seat
            current={usage.members}
            limit={effLimits!.members_max}
            t={t}
          />
          <UsageRow
            label={t('usage.clients')}
            seat
            current={usage.clients}
            limit={effLimits!.clients_max}
            t={t}
          />
          <UsageRow
            label={t('usage.projects')}
            seat
            current={usage.projects}
            limit={effLimits!.projects_max}
            t={t}
          />
          <UsageRow
            label={t('usage.conversations')}
            seat
            current={usage.conversations}
            limit={effLimits!.conversations_max}
            t={t}
          />
          <UsageRow
            label={t('usage.storage')}
            current={usage.storage_bytes}
            limit={effLimits!.storage_bytes}
            formatter={formatBytes}
            t={t}
          />
          <UsageRow
            label={t('usage.cue')}
            current={usage.cue_actions_this_month}
            limit={effLimits!.cue_actions_monthly}
            unit={t('usage.cueUnit')}
            t={t}
          />
          <UsageRow
            label={t('usage.qnote')}
            current={usage.qnote_minutes_this_month}
            limit={effLimits!.qnote_minutes_monthly}
            formatter={formatMinutes}
            t={t}
          />
        </UsageGrid>
        {/* 사이클 N+20 — Cue 사용량 기능별 breakdown.
            cue_actions_by_type 응답 있을 때만 (이번 달 사용 0 이면 객체 비어있을 수 있음). */}
        {usage.cue_actions_by_type && Object.keys(usage.cue_actions_by_type).length > 0 && (
          <CueBreakdown>
            <CueBreakdownTitle>{t('usage.cueBreakdown', 'Cue 사용 — 기능별 내역')}</CueBreakdownTitle>
            <CueBreakdownList>
              {Object.entries(usage.cue_actions_by_type)
                .sort((a, b) => b[1] - a[1])
                .map(([kind, count]) => (
                  <CueBreakdownRow key={kind}>
                    <CueBreakdownLabel>{t(`usage.cueKind.${kind}`, kind)}</CueBreakdownLabel>
                    <CueBreakdownBar>
                      <CueBreakdownFill style={{ width: `${Math.min(100, (count / Math.max(1, usage.cue_actions_this_month)) * 100)}%` }} />
                    </CueBreakdownBar>
                    <CueBreakdownCount>{count}</CueBreakdownCount>
                  </CueBreakdownRow>
                ))}
            </CueBreakdownList>
          </CueBreakdown>
        )}
      </Section>

      {/* 비교표 — 네이티브 앱에서는 통째로 숨긴다(App Store 3.1.1).
          가격·통화·월/연 토글이 모두 구매 유도 표면이고, 앱에는 결제 경로가 없어
          보여줄 이유도 없다. 웹·PWA 는 그대로. */}
      {canPurchaseInApp() && (
      <Section>
        <SectionHeadRow>
          <SectionTitle>{t('comparison.title')}</SectionTitle>
          <Controls>
            <BillingCountryPicker billing={billing} currency={currency} country={billingCountry} onPick={setCountryPick} />
            <Seg role="group" aria-label="cycle">
              <SegBtn $active={cycle === 'monthly'} type="button" onClick={() => setCycle('monthly')}>{t('comparison.monthly')}</SegBtn>
              <SegBtn $active={cycle === 'yearly'} type="button" onClick={() => setCycle('yearly')}>
                {t('comparison.yearly')} <SmallBadge>{t('comparison.yearlyDiscount')}</SmallBadge>
              </SegBtn>
            </Seg>
          </Controls>
        </SectionHeadRow>
        {/* 비교표 숫자는 그 플랜의 정가 한도 — 체험 중에는 AI·녹음이 체험 한도(서버 effective_limits)라 같이 말한다 */}
        {status.in_trial && status.effective_limits && (
          <UsdNote data-testid="plan-trial-cap-note">{t('comparison.trialCapNote', {
            cue: Number(status.effective_limits.cue_actions_monthly ?? 0).toLocaleString(),
            minutes: Number(status.effective_limits.qnote_minutes_monthly ?? 0).toLocaleString(),
            defaultValue: '체험 중에는 Cue 월 {{cue}}회 · 녹음 월 {{minutes}}분까지 쓸 수 있고, 결제하면 아래 플랜 한도로 늘어납니다.',
          })}</UsdNote>
        )}
        {currency === 'USD' && billing && !billing.methods.includes('card') && (
          <UsdNote data-testid="plan-usd-note">{t('comparison.usdCardSoon', '해외 카드 결제를 준비하고 있습니다. 지금 결제하시려면 support@planq.kr 로 문의해 주세요.')}</UsdNote>
        )}

        <PlanGrid $count={comparisonPlans.length} data-testid="plan-compare-grid">
          {comparisonPlans.map(p => {
            const isCurrent = p.code === currentPlan.code;
            const price = cycle === 'yearly' ? p.price_yearly[currency] : p.price_monthly[currency];
            const isScheduled = status.scheduled_plan === p.code;
            return (
              <PlanCol key={p.code} $current={isCurrent}>
                {isCurrent && <TopRibbon>{t('comparison.current')}</TopRibbon>}
                {isScheduled && <TopRibbon $warn>{t('comparison.scheduled')}</TopRibbon>}
                <PlanColHead>
                  <PlanName>{planDisplayName(p)}</PlanName>
                  <PlanEn>{p.name}</PlanEn>
                  <ColPriceRow>
                    {p.code === 'enterprise' ? (
                      <ColPrice>{t('comparison.contact')}</ColPrice>
                    ) : price === 0 ? (
                      <ColPrice>{t('comparison.free')}</ColPrice>
                    ) : (
                      <>
                        <ColPrice>{formatPrice(price, currency)}</ColPrice>
                        <ColPriceUnit>/ {cycle === 'yearly' ? t('comparison.year') : t('comparison.month')}</ColPriceUnit>
                      </>
                    )}
                  </ColPriceRow>
                  {price !== 0 && p.code !== 'enterprise' && <VatText>{currency === 'KRW' ? t('comparison.vat') : t('comparison.vatUsd', 'USD · VAT 별도 없음')}</VatText>}
                  <PlanTarget>{(i18n.language || '').startsWith('en') ? (p.target || p.target_ko) : p.target_ko}</PlanTarget>
                </PlanColHead>

                <FeatureList>
                  <FeatItem><FK>{t('features.members')}</FK><FV>{formatLimit(p.limits.members_max)}</FV></FeatItem>
                  <FeatItem><FK>{t('features.clients')}</FK><FV>{formatLimit(p.limits.clients_max)}</FV></FeatItem>
                  <FeatItem><FK>{t('features.projects')}</FK><FV>{formatLimit(p.limits.projects_max)}</FV></FeatItem>
                  <FeatItem><FK>{t('features.conversations')}</FK><FV>{formatLimit(p.limits.conversations_max)}</FV></FeatItem>
                  <FeatItem $hl><FK>{t('features.storage')}</FK><FV>{formatBytes(p.limits.storage_bytes)}</FV></FeatItem>
                  <FeatItem><FK>{t('features.fileSize')}</FK><FV>{formatBytes(p.limits.file_size_max_bytes)}</FV></FeatItem>
                  <FeatItem $hl><FK>{t('features.cue')}</FK><FV>{formatLimit(p.limits.cue_actions_monthly)}</FV></FeatItem>
                  <FeatItem $hl><FK>{t('features.qnote')}</FK><FV>{formatMinutes(p.limits.qnote_minutes_monthly)}</FV></FeatItem>
                  <FeatItem><FK>{t('features.externalCloud')}</FK><FV>{p.features.external_cloud ? <CheckIcon size={14} /> : '—'}</FV></FeatItem>
                  <FeatItem><FK>{t('features.dataExport')}</FK><FV>{p.features.data_export ? <CheckIcon size={14} /> : '—'}</FV></FeatItem>
                  <FeatItem><FK>{t('features.apiAccess')}</FK><FV>{p.features.api_access ? <CheckIcon size={14} /> : '—'}</FV></FeatItem>
                  <FeatItem><FK>{t('features.sso')}</FK><FV>{p.features.sso ? <CheckIcon size={14} /> : '—'}</FV></FeatItem>
                  <FeatItem><FK>{t('features.retention')}</FK><FV>{p.limits.trash_retention_days} {t('features.days')}</FV></FeatItem>
                  <FeatItem><FK>{t('features.support')}</FK><FV>{t(`support.${p.support}`)}</FV></FeatItem>
                  <FeatItem><FK>{t('features.sla')}</FK><FV>{p.sla ? `${p.sla}%` : '—'}</FV></FeatItem>
                </FeatureList>

                <ColCta>
                  {/* App Store 3.1.1 — 네이티브 앱에선 구매 표면 미노출 (utils/purchase). 현재 플랜만 표시.
                      결제 면제 워크스페이스(운영 #275)도 같은 경로로 구매 표면을 접는다 — 체크아웃이
                      서버에서 400 billing_exempt 라 버튼을 살려두면 막다른 길이 된다. */}
                  {(!canPurchaseInApp() || status.exempt) ? (
                    isCurrent ? <BtnGhost type="button" disabled>{t('comparison.current')}</BtnGhost> : null
                  ) : isCurrent ? (
                    <BtnGhost type="button" disabled>{t('comparison.current')}</BtnGhost>
                  ) : canTrialSwitch && (p.code === 'starter' || p.code === 'basic' || p.code === 'pro') ? (
                    <>
                      {/* 체험 중 — 결제 없이 이 플랜으로 체험을 바꾼다(체험 종료일 그대로). 올리는 쪽은 «지금 결제» 도 같이 둔다. */}
                      <BtnPrimary type="button" data-testid={`plan-trial-switch-${p.code}`} disabled={!!trialSwitching}
                        onClick={() => handleTrialSwitch(p.code as 'starter' | 'basic' | 'pro')}>
                        {t('trialSwitch.cta', '이 플랜으로 체험')}
                      </BtnPrimary>
                      {isUpgrade(p.code) && (
                        <BtnLink type="button" onClick={() => handleAction(p.code)}>{t('trialSwitch.payNow', '지금 결제하기')}</BtnLink>
                      )}
                    </>
                  ) : p.code === 'enterprise' ? (
                    <BtnGhost type="button" onClick={() => handleAction(p.code)}>{t('comparison.contactSales')}</BtnGhost>
                  ) : isUpgrade(p.code) ? (
                    <>
                      <BtnPrimary type="button" onClick={() => handleAction(p.code)}>
                        {t('comparison.upgrade')}
                      </BtnPrimary>
                      {/* 무료 → 체험. 체험을 이미 썼으면 «30일 팀 체험»(Basic·Pro) 한 번만 — 판정은 서버 status.team_trial */}
                      {currentPlan.code === 'free' && !status.trial_ends_at && (
                        <BtnLink type="button" onClick={() => handleStartTrial(p.code as 'starter' | 'basic' | 'pro')}>
                          {t('comparison.startTrial')}
                        </BtnLink>
                      )}
                      {currentPlan.code === 'free' && !!status.trial_ends_at && !!status.team_trial?.available
                        && (p.code === 'basic' || p.code === 'pro') && (
                        <BtnLink type="button" data-testid={`plan-team-trial-${p.code}`} onClick={() => handleStartTrial(p.code as 'basic' | 'pro')}>
                          {t('comparison.startTeamTrial', '30일 팀 체험')}
                        </BtnLink>
                      )}
                    </>
                  ) : (
                    <BtnGhost type="button" onClick={() => handleAction(p.code)}>{t('comparison.downgrade')}</BtnGhost>
                  )}
                </ColCta>
              </PlanCol>
            );
          })}
        </PlanGrid>
        {trialSwitchErr && <TrialSwitchErr role="alert" data-testid="plan-trial-switch-error">{trialSwitchErr}</TrialSwitchErr>}
        {canTrialSwitch && <TrialSwitchNote>{t('trialSwitch.note', '체험 중에는 결제 없이 플랜을 바꿔 써 볼 수 있어요. 체험 종료일은 바뀌지 않고, 체험 중 AI 실행·녹음 한도는 혼자 체험 월 150회·60분, 팀 체험 월 300회·300분이에요.')}</TrialSwitchNote>}
      </Section>
      )}

      {/* Enterprise — 별도 섹션 (표에서 분리). App Store 3.1.1 — 앱 안에서는 영업 문의(견적·계약 유도)도 숨긴다(2026-11-16 Fable 지적) */}
      {canPurchaseInApp() && (
      <EnterpriseCard>
        <EntContent>
          <EntTitle>{t('enterprise.title')}</EntTitle>
          <EntDesc>{t('enterprise.desc')}</EntDesc>
          <EntBullets>
            <li>{t('enterprise.bullets.sla')}</li>
            <li>{t('enterprise.bullets.support')}</li>
            <li>{t('enterprise.bullets.security')}</li>
            <li>{t('enterprise.bullets.custom')}</li>
          </EntBullets>
        </EntContent>
        <EntCta>
          <BtnPrimary type="button" onClick={() => openInquiry('enterprise')}>{t('enterprise.contactBtn')}</BtnPrimary>
        </EntCta>
      </EnterpriseCard>
      )}

      {/* 추가 슬롯 (Add-on) — 멤버·고객·Q Note·Cue·스토리지.
          App Store 3.1.1 — add-on 도 앱에서 소비하는 디지털 재화라 외부결제 신청 표면을
          네이티브에서 노출하면 안 된다. 플랜 CTA 와 같은 게이트. */}
      {canPurchaseInApp() && currentPlan.code !== 'free' && currentPlan.code !== 'enterprise' && businessId && (
        <Section>
          <AddonSection key={`${currentPlan.code}:${status.in_trial}`} businessId={businessId} isOwner={user?.business_role === 'owner' || user?.business_role === 'admin' || actsAsPlatformAdmin(user)} onChanged={load} />
        </Section>
      )}

      {/* 리퍼럴 — 내 추천 링크·현황·할인 기간(대표·관리자만 — 서버 403 이면 카드가 안 그려진다). 앱 안에서는 요금 표면이라 숨긴다(3.1.1) */}
      {canPurchaseInApp() && businessId && <ReferralCard businessId={businessId} />}
      {/* 가입 설문 — 안 답했으면 답하기 · 답했으면 첫 결제 할인(남은 날·조건). 서버 판정만 본다 */}
      {businessId && <SignupSurveyCard businessId={businessId} variant="plan" />}

      {/* P-2 결제 이력 — 영수증 PDF */}
      <Section>
        <SectionTitle>{t('billing.history.title', '결제 이력')}</SectionTitle>
        {businessId && (
          <PaymentHistory businessId={businessId} payments={status.recent_payments} isOwner={isOwnerRole}
            trialRefund={status.trial_refund} onChanged={load} />
        )}
      </Section>

      {/* 변경 이력 */}
      <Section>
        <SectionTitle>{t('history.title')}</SectionTitle>
        {status.history.length === 0 ? (
          <Dim>{t('history.empty')}</Dim>
        ) : (
          <HistoryList>
            {status.history.map(h => (
              <HistoryRow key={h.id}>
                <HistoryDate>{formatDate(h.effective_at)}</HistoryDate>
                <HistoryChange>
                  {h.from_plan && <><PlanInline>{h.from_plan}</PlanInline> → </>}
                  <PlanInline $to>{h.to_plan}</PlanInline>
                </HistoryChange>
                <HistoryReason>{t(`history.reason.${h.reason}`)}</HistoryReason>
                <HistoryActor>{h.changed_by || t('history.system')}</HistoryActor>
                {/* 메모는 서버가 한국어로 적는 내부 기록(«가입 체험 시작» 등) — 한국어 아닌 화면에선 한글 메모를 숨긴다(이유 칸은 이미 번역됨) */}
                {h.note && (String(i18n.language || '').startsWith('ko') || !/[\uAC00-\uD7A3]/.test(h.note)) && <HistoryNote title={h.note}>{h.note}</HistoryNote>}
              </HistoryRow>
            ))}
          </HistoryList>
        )}
      </Section>

      {/* P-2 자체 결제 — CheckoutModal (입금 안내 + mark-paid) */}
      {canPurchaseInApp() && paymentOpen && actionPlan && actionPlan !== 'free' && actionPlan !== 'enterprise' && (() => {
        const targetPlan = catalog.find(p => p.code === actionPlan);
        if (!targetPlan) return null;
        // 미결제 건은 같은 통화일 때만 다시 연다 — 나라를 바꿨으면 새 체크아웃(서버가 옛 미결제를 닫는다). 표는 $ 인데 결제창이 원화 계좌면 다른 값을 산 것처럼 보인다.
        const reusePending = !!status.pending_payment && (status.pending_payment.currency || 'KRW') === currency;
        return (
          <CheckoutModal
            open={paymentOpen}
            businessId={businessId}
            plan={targetPlan}
            cycle={cycle}
            bankInfo={bankInfo}
            stripeEnabled={stripeEnabled}
            currency={currency}
            billingCountry={reusePending ? null : billingCountry}
            existingPaymentId={reusePending ? status.pending_payment!.id : null}
            existingAmount={reusePending ? Number(status.pending_payment!.amount) : null}
            existingPeriodEnd={reusePending ? status.pending_payment!.period_end_preview || null : null}
            existingTrialDaysCarried={reusePending ? status.pending_payment!.trial_days_carried ?? null : null}
            trialOption={prepayOption}
            onClose={() => { setPaymentOpen(false); setActionPlan(null); setPrepayOption(null); }}
            onPaid={handleCheckoutPaid}
          />
        );
      })()}

      {/* 다운그레이드 확인 모달 */}
      {actionPlan && !paymentOpen && !isUpgrade(actionPlan) && actionPlan !== 'enterprise' && (
        <Modal onMouseDown={e => { if (e.target === e.currentTarget) setActionPlan(null); }}>
          <Dialog>
            <DTitle>{t('confirm.downgradeTitle', { plan: planDisplayName(catalog.find(p => p.code === actionPlan)) || actionPlan })}</DTitle>
            <DBody>
              <p>{t('confirm.downgradeDesc', {
                date: status.plan_expires_at ? formatDate(status.plan_expires_at) : t('confirm.nextBillingDate', '다음 결제일')
              })}</p>
              {(() => {
                const target = catalog.find(p => p.code === actionPlan);
                if (!target) return null;
                const exceeds: string[] = [];
                if (target.limits.members_max != null && usage.members > target.limits.members_max)
                  exceeds.push(`${t('features.members')}: ${usage.members} / ${target.limits.members_max}`);
                if (target.limits.clients_max != null && usage.clients > target.limits.clients_max)
                  exceeds.push(`${t('features.clients')}: ${usage.clients} / ${target.limits.clients_max}`);
                if (target.limits.projects_max != null && usage.projects > target.limits.projects_max)
                  exceeds.push(`${t('features.projects')}: ${usage.projects} / ${target.limits.projects_max}`);
                if (target.limits.storage_bytes != null && usage.storage_bytes > target.limits.storage_bytes)
                  exceeds.push(`${t('features.storage')}: ${formatBytes(usage.storage_bytes)} / ${formatBytes(target.limits.storage_bytes)}`);
                if (exceeds.length === 0) return null;
                return (
                  <WarnBox>
                    <WarnTitle>{t('confirm.downgradeWarn')}</WarnTitle>
                    <WarnList>{exceeds.map((e, i) => <li key={i}>{e}</li>)}</WarnList>
                  </WarnBox>
                );
              })()}
              {downgradeErr && <WarnBox role="alert" data-testid="plan-downgrade-error"><WarnTitle>{downgradeErr}</WarnTitle></WarnBox>}
            </DBody>
            <DFooter>
              <BtnGhost type="button" onClick={() => { setActionPlan(null); setDowngradeErr(''); }}>{t('confirm.cancel')}</BtnGhost>
              <BtnDanger type="button" onClick={handleDowngradeConfirm}>{t('confirm.confirm')}</BtnDanger>
            </DFooter>
          </Dialog>
        </Modal>
      )}

      {/* 예약 취소 모달 */}
      {cancelScheduleOpen && status.scheduled_plan && (
        <Modal onMouseDown={e => { if (e.target === e.currentTarget) setCancelScheduleOpen(false); }}>
          <Dialog>
            <DTitle>{t('confirm.cancelScheduleTitle')}</DTitle>
            <DBody>
              <p>{t('confirm.cancelScheduleDesc', { plan: planDisplayName(catalog.find(p => p.code === status.scheduled_plan)) || status.scheduled_plan })}</p>
            </DBody>
            <DFooter>
              <BtnGhost type="button" onClick={() => setCancelScheduleOpen(false)}>{t('confirm.cancel')}</BtnGhost>
              <BtnPrimary type="button" onClick={handleCancelSchedule}>{t('confirm.confirm')}</BtnPrimary>
            </DFooter>
          </Dialog>
        </Modal>
      )}

      {/* Enterprise 문의 모달 */}
      {inquiryOpen && (
        <Modal onMouseDown={e => { if (e.target === e.currentTarget && !inquirySubmitting) setInquiryOpen(false); }}>
          <Dialog>
            <DTitle>{t('inquiry.title')}</DTitle>
            {inquirySuccess ? (
              <>
                <DBody>
                  <SuccessBox>
                    <SuccessTitle>{t('inquiry.successTitle')}</SuccessTitle>
                    <SuccessDesc>{t('inquiry.successDesc', { email: inquirySuccess.email })}</SuccessDesc>
                  </SuccessBox>
                </DBody>
                <DFooter>
                  <BtnPrimary type="button" onClick={() => setInquiryOpen(false)}>{t('inquiry.close')}</BtnPrimary>
                </DFooter>
              </>
            ) : (
              <>
                <DBody>
                  <InqSub>{t('inquiry.subtitle')}</InqSub>
                  <InqGrid>
                    <InqField>
                      <InqLabel>{t('inquiry.name')}<Req>*</Req></InqLabel>
                      <InqInput value={inqName} onChange={e => setInqName(e.target.value)} placeholder={t('inquiry.namePh') as string} maxLength={100} />
                    </InqField>
                    <InqField>
                      <InqLabel>{t('inquiry.email')}<Req>*</Req></InqLabel>
                      <InqInput type="email" value={inqEmail} onChange={e => setInqEmail(e.target.value)} placeholder={t('inquiry.emailPh') as string} maxLength={200} />
                    </InqField>
                    <InqField>
                      <InqLabel>{t('inquiry.company')}</InqLabel>
                      <InqInput value={inqCompany} onChange={e => setInqCompany(e.target.value)} placeholder={t('inquiry.companyPh') as string} maxLength={200} />
                    </InqField>
                    <InqField>
                      <InqLabel>{t('inquiry.phone')}</InqLabel>
                      <InqInput value={inqPhone} onChange={e => setInqPhone(e.target.value)} placeholder={t('inquiry.phonePh') as string} maxLength={50} />
                    </InqField>
                    <InqField $span2>
                      <InqLabel>{t('inquiry.message')}<Req>*</Req></InqLabel>
                      <InqTextarea rows={5} value={inqMessage} onChange={e => setInqMessage(e.target.value)} placeholder={t('inquiry.messagePh') as string} maxLength={5000} />
                    </InqField>
                  </InqGrid>
                  {inquiryErr && <InqError>{t('inquiry.error')}</InqError>}
                </DBody>
                <DFooter>
                  <BtnGhost type="button" disabled={inquirySubmitting} onClick={() => setInquiryOpen(false)}>{t('inquiry.cancel')}</BtnGhost>
                  <BtnPrimary type="button" disabled={inquirySubmitting || !inqName.trim() || !inqEmail.trim() || !inqMessage.trim()} onClick={submitInquiryForm}>
                    {inquirySubmitting ? t('inquiry.submitting') : t('inquiry.submit')}
                  </BtnPrimary>
                </DFooter>
              </>
            )}
          </Dialog>
        </Modal>
      )}
    </Wrap>
  );
};

export default PlanSettings;

// ─── 사용량 바 서브 컴포넌트 ───

interface UsageRowProps {
  label: string;
  current: number;
  limit: number | null;
  formatter?: (n: number | null) => string;
  unit?: string;
  /** 멤버·고객·프로젝트·대화방 — 정해서 쓰는 자리. 꽉 찬 것은 정상(경고 X), 넘쳤을 때만 빨강. */
  seat?: boolean;
  t: (k: string) => string;
}
const UsageRow: React.FC<UsageRowProps> = ({ label, current, limit, formatter, unit, seat, t }) => {
  const isUnlimited = limit === null || limit === undefined;
  const ratio = isUnlimited ? 0 : Math.min(1, current / Math.max(1, limit as number));
  const over = !isUnlimited && current > (limit as number);
  // ★ 2026-11-17 — 6자리 사서 6명 쓰는 것은 «한도 초과 임박» 이 아니다. 자리는 넘쳤을 때만 경고색.
  const color: 'ok' | 'warn' | 'crit' = seat ? (over ? 'crit' : 'ok') : usageColor(ratio);
  const warnText = over
    ? t('usage.warningOver')
    : seat
      ? (ratio >= 1 ? t('usage.seatFull') : null)
      : color === 'crit'
        ? (ratio >= 1 ? t('usage.warningFull') : t('usage.warningSoon'))
        : color === 'warn' ? t('usage.warningSoon') : null;
  const fmt = formatter || ((n: number | null) => n === null ? '∞' : n.toLocaleString());
  // 영어 단위(«actions»)는 숫자와 띄운다 — «0actions» 로 붙어 보이던 것. 한국어 단위(«회»)는 붙인다.
  const u = unit ? (/^[A-Za-z]/.test(unit) ? ` ${unit}` : unit) : '';
  return (
    <UsageBlock>
      <UsageLabel>{label}</UsageLabel>
      <UsageValueRow>
        <UsageValue>{fmt(current)}{u}</UsageValue>
        <UsageDivider>/</UsageDivider>
        <UsageLimit>{fmt(limit)}{u}</UsageLimit>
        {!isUnlimited && (
          <UsagePct $color={color}>{Math.round(ratio * 100)}%</UsagePct>
        )}
      </UsageValueRow>
      {!isUnlimited && (
        <>
          <UsageBar>
            <UsageFill style={{ width: `${ratio * 100}%` }} $color={color} />
          </UsageBar>
          {warnText && (
            <UsageWarn $color={color}>{warnText}</UsageWarn>
          )}
        </>
      )}
    </UsageBlock>
  );
};

const Skeleton: React.FC = () => (
  <Wrap>
    <SkBar style={{ width: '40%', height: 18, marginBottom: 8 }} />
    <SkBar style={{ width: '80%', height: 12, marginBottom: 24 }} />
    <SkCard />
    <SkCard />
  </Wrap>
);
const shim = `@keyframes sk{0%{background-position:-200px 0}100%{background-position:calc(200px + 100%) 0}}`;
const SkBar = styled.div`${shim}background:linear-gradient(90deg,#F1F5F9 0,#E2E8F0 40px,#F1F5F9 80px);background-size:200px 100%;animation:sk 1.2s linear infinite;border-radius:6px;`;
const SkCard = styled(SkBar)`height:140px;margin-bottom:16px;border-radius:12px;`;

// ─── styled ───

const Wrap = styled.div`display:flex;flex-direction:column;gap:20px;`;

// 미결제 청구 카드 — 결제 진행 진입점 (배너 → ?pay=1)
// 결제 면제 안내 (운영 #275) — 경고가 아니라 상태 고지라 teal 계열. PayDueCard 규격 재사용.
const ExemptCard = styled.div`
  background:#F0FDFA;
  border:1px solid #5EEAD4;
  border-radius:14px;padding:20px 24px;
  display:flex;flex-direction:column;gap:6px;
`;
const ExemptTitle = styled.div`font-size:0.875rem;font-weight:700;color:#0F766E;letter-spacing:-0.1px;`;
const ExemptDesc = styled.div`font-size:0.75rem;color:#64748B;line-height:1.5;`;


const PrepayCard = styled.div`
  background:#F0FDFA;border:1px solid #5EEAD4;border-radius:14px;padding:20px 24px;
  display:flex;flex-direction:column;gap:10px;
`;
const PrepayHead = styled.div`display:flex;align-items:center;gap:10px;`;
const PrepayLabel = styled.div`font-size:0.8125rem;font-weight:700;color:#0F766E;letter-spacing:-0.1px;`;
const PrepayRow = styled.div`display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;`;
const PrepayInfo = styled.div`display:flex;flex-direction:column;gap:4px;min-width:0;`;
const PrepayTitle = styled.div`font-size:1rem;font-weight:700;color:#0F172A;letter-spacing:-0.2px;`;
const PrepayHint = styled.div`font-size:0.8125rem;color:#334155;line-height:1.5;`;
const PrepayNote = styled.div`font-size:0.75rem;color:#64748B;line-height:1.45;`;
const PrepayBtn = styled.button`
  flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;min-height:44px;
  padding:0 24px;border-radius:10px;border:none;background:#0F766E;color:#fff;
  font-size:0.875rem;font-weight:700;cursor:pointer;transition:background 0.15s;
  &:hover{background:#115E59;}
  &:active{transform:scale(0.98);}
`;

const CurrentCard = styled.div<{ $plan: PlanCode }>`
  background:#fff;border:1px solid #E2E8F0;border-radius:14px;padding:20px 24px;
  position:relative;overflow:hidden;
`;
const CardHead = styled.div`display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px;`;
const PlanBadge = styled.span<{ $code: PlanCode }>`
  padding:4px 12px;border-radius:999px;font-size:0.6875rem;font-weight:700;letter-spacing:0.3px;
  ${p => planBadge(p.$code)}
`;
const PlanTitle = styled.h3`margin:0;font-size:1.125rem;font-weight:700;color:#0F172A;`;
const StatusBadges = styled.div`margin-left:auto;display:flex;gap:6px;`;
const TrialSwitchErr = styled.div`
  margin-top: 12px; padding: 10px 12px; border-radius: 8px;
  background: #FEF2F2; border: 1px solid #FECACA; color: #B91C1C; font-size: 0.8125rem; line-height: 1.5;
`;
const TrialSwitchNote = styled.div`margin-top: 10px; font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const PriceRow = styled.div`display:flex;align-items:baseline;gap:6px;margin-top:4px;`;
const Price = styled.div`font-size:1.75rem;font-weight:800;color:#0F172A;`;
const PriceUnit = styled.div`font-size:0.8125rem;color:#64748B;`;
const MetaRow = styled.div`display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:8px;`;
const Meta = styled.div`font-size:0.75rem;color:#475569;display:inline-flex;align-items:center;gap:8px;`;
const LinkBtn = styled.button`background:none;border:none;color:#0D9488;font-size:0.75rem;font-weight:600;cursor:pointer;text-decoration:underline;
  &:hover{color:#0F766E;}
  &:focus-visible{outline:2px solid #14B8A6;outline-offset:2px;}`;

const Section = styled.div`background:#fff;border:1px solid #E2E8F0;border-radius:14px;padding:20px 24px;`;
const SectionTitle = styled.h3`margin:0 0 16px;font-size:0.875rem;font-weight:700;color:#0F172A;`;
const SectionHeadRow = styled.div`display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:16px;
  h3{margin:0;}`;
const Controls = styled.div`display:flex;gap:8px;flex-wrap:wrap;`;
const SmallBadge = styled.span`padding:1px 6px;background:#F43F5E;color:#fff;border-radius:4px;font-size:0.5625rem;font-weight:700;`;

/* 사용량 */
const UsageGrid = styled.div`display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px;`;
const UsageBlock = styled.div`display:flex;flex-direction:column;gap:6px;`;
const UsageLabel = styled.div`font-size:0.75rem;font-weight:600;color:#475569;`;
const UsageValueRow = styled.div`display:flex;align-items:baseline;gap:6px;`;
const UsageValue = styled.span`font-size:0.9375rem;font-weight:700;color:#0F172A;`;
const UsageDivider = styled.span`color:#CBD5E1;`;
const UsageLimit = styled.span`font-size:0.8125rem;color:#64748B;`;
const UsagePct = styled.span<{ $color: 'ok' | 'warn' | 'crit' }>`
  margin-left:auto;font-size:0.6875rem;font-weight:700;
  color:${p => p.$color === 'crit' ? '#DC2626' : p.$color === 'warn' ? '#C2410C' : '#0F766E'};
`;
const UsageBar = styled.div`height:6px;background:#F1F5F9;border-radius:4px;overflow:hidden;`;
const UsageFill = styled.div<{ $color: 'ok' | 'warn' | 'crit' }>`
  height:100%;transition:width .3s;
  background:${p => p.$color === 'crit' ? '#DC2626' : p.$color === 'warn' ? '#F59E0B' : '#14B8A6'};
`;
const UsageWarn = styled.div<{ $color: 'ok' | 'warn' | 'crit' }>`
  font-size:0.6875rem;font-weight:600;
  color:${p => p.$color === 'crit' ? '#DC2626' : p.$color === 'warn' ? '#C2410C' : '#64748B'};
`;

/* 비교표 */
const PlanGrid = styled.div<{ $count?: number }>`
  display:grid;grid-template-columns:repeat(${p => p.$count || 4}, minmax(0, 1fr));gap:14px;
  @media (max-width: 1180px){ grid-template-columns:repeat(2, minmax(0, 1fr)); }
  @media (max-width: 640px){ grid-template-columns:1fr; }
`;
const PlanCol = styled.div<{ $current: boolean }>`
  position:relative;display:flex;flex-direction:column;
  background:#fff;border:${p => p.$current ? '2px solid #14B8A6' : '1px solid #E2E8F0'};
  border-radius:14px;padding:20px 16px;gap:12px;
  ${p => p.$current ? 'box-shadow:0 4px 12px rgba(20,184,166,0.08);' : ''}
`;
const TopRibbon = styled.div<{ $warn?: boolean }>`
  position:absolute;top:-10px;left:50%;transform:translateX(-50%);
  padding:3px 12px;background:${p => p.$warn ? '#F59E0B' : '#14B8A6'};color:#fff;
  border-radius:999px;font-size:0.625rem;font-weight:700;letter-spacing:0.2px;
`;
const PlanColHead = styled.div`text-align:center;padding-bottom:12px;border-bottom:1px solid #F1F5F9;`;
const PlanName = styled.div`font-size:1rem;font-weight:700;color:#0F172A;`;
const PlanEn = styled.div`font-size:0.6875rem;color:#94A3B8;letter-spacing:0.3px;text-transform:uppercase;margin-top:2px;`;
const ColPriceRow = styled.div`margin-top:12px;display:flex;align-items:baseline;justify-content:center;gap:4px;min-height:32px;`;
const ColPrice = styled.div`font-size:1.375rem;font-weight:800;color:#0F172A;`;
const ColPriceUnit = styled.div`font-size:0.75rem;color:#64748B;`;
const VatText = styled.div`font-size:0.625rem;color:#94A3B8;margin-top:2px;`;
const PlanTarget = styled.div`font-size:0.75rem;color:#64748B;margin-top:8px;line-height:1.4;`;
const FeatureList = styled.div`display:flex;flex-direction:column;gap:6px;flex:1;`;
const FeatItem = styled.div<{ $hl?: boolean }>`
  display:flex;justify-content:space-between;gap:8px;font-size:0.75rem;align-items:center;
  ${p => p.$hl
    ? 'background:#F8FAFC;padding:8px 10px;border-radius:6px;margin:2px 0;'
    : 'padding:2px 10px;'}
`;
const FK = styled.span`color:#64748B;`;
const FV = styled.span`color:#0F172A;font-weight:600;`;
const ColCta = styled.div`display:flex;flex-direction:column;gap:6px;padding-top:8px;`;
const BtnPrimary = styled.button`
  height:36px;background:#14B8A6;color:#fff;border:none;border-radius:8px;
  font-size:0.8125rem;font-weight:600;cursor:pointer;
  &:hover:not(:disabled){background:#0D9488;}
  &:disabled{opacity:0.5;cursor:not-allowed;}
  &:focus-visible{outline:2px solid #0D9488;outline-offset:2px;}
`;
const BtnGhost = styled.button`
  height:36px;background:#fff;color:#0F172A;border:1px solid #CBD5E1;border-radius:8px;
  font-size:0.8125rem;font-weight:600;cursor:pointer;
  &:hover:not(:disabled){background:#F8FAFC;}
  &:disabled{opacity:0.5;cursor:not-allowed;color:#94A3B8;}
`;
const BtnDanger = styled.button`
  height:36px;background:#fff;color:#DC2626;border:1px solid #FCA5A5;border-radius:8px;
  font-size:0.8125rem;font-weight:600;cursor:pointer;
  &:hover{background:#FEF2F2;border-color:#DC2626;}
`;
const BtnLink = styled.button`
  height:30px;background:transparent;color:#0D9488;border:none;
  font-size:0.75rem;font-weight:600;cursor:pointer;text-decoration:underline;
  &:hover{color:#0F766E;}
`;

/* 이력 */
const HistoryList = styled.div`display:flex;flex-direction:column;gap:1px;`;
const HistoryRow = styled.div`
  display:grid;grid-template-columns:100px minmax(140px, 1fr) 80px 80px 1fr;
  gap:12px;padding:10px 8px;font-size:0.75rem;
  border-bottom:1px solid #F1F5F9;align-items:center;
  &:last-child{border-bottom:none;}
  @media (max-width: 768px){ grid-template-columns:1fr; gap:4px; padding:10px 0;}
`;
const HistoryDate = styled.div`color:#64748B;`;
const HistoryChange = styled.div`color:#0F172A;`;
const PlanInline = styled.span<{ $to?: boolean }>`
  padding:1px 6px;background:#F1F5F9;border-radius:4px;font-size:0.6875rem;font-weight:600;
  color:${p => p.$to ? '#0F766E' : '#475569'};
`;
const HistoryReason = styled.div`color:#475569;`;
const HistoryActor = styled.div`color:#64748B;`;
const HistoryNote = styled.div`color:#94A3B8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`;

const Dim = styled.div`padding:20px;text-align:center;font-size:0.75rem;color:#94A3B8;`;

/* 모달 */
const Modal = styled.div`
  position:fixed;inset:0;z-index:80;background:rgba(15,23,42,.24);
  display:flex;align-items:center;justify-content:center;padding:20px;
  @media (max-width: 640px) { padding:0; align-items:stretch; }
`;
const Dialog = styled.div`
  background:#fff;border-radius:14px;width:100%;max-width:520px;
  box-shadow:0 20px 50px rgba(15,23,42,.2);display:flex;flex-direction:column;overflow:hidden;
  @media (max-width: 640px) {
    max-width:none;border-radius:0;
    margin-top:var(--pq-chrome-bottom, 60px);max-height:calc(100vh - var(--pq-chrome-bottom, 60px));max-height:calc(100dvh - var(--pq-chrome-bottom, 60px));
    overflow-y:auto;
  }
`;
const DTitle = styled.div`padding:20px 22px 12px;font-size:1rem;font-weight:700;color:#0F172A;`;
const DBody = styled.div`padding:0 22px 16px;font-size:0.8125rem;color:#475569;line-height:1.6;p{margin:4px 0;}`;
const DFooter = styled.div`padding:12px 22px;border-top:1px solid #E2E8F0;display:flex;gap:8px;justify-content:flex-end;`;
const WarnBox = styled.div`margin-top:12px;padding:10px 12px;background:#FEF3C7;border:1px solid #F59E0B;border-radius:8px;`;
const WarnTitle = styled.div`font-size:0.75rem;font-weight:700;color:#92400E;margin-bottom:4px;`;
const WarnList = styled.ul`margin:0;padding-left:18px;font-size:0.75rem;color:#92400E;`;

/* Enterprise 카드 (표 아래 별도 섹션) */
const EnterpriseCard = styled.div`
  display:grid;grid-template-columns:1fr auto;gap:24px;align-items:center;
  background:linear-gradient(135deg,#0F172A 0%,#1E293B 100%);color:#fff;
  border-radius:14px;padding:28px 28px;
  @media (max-width: 768px){ grid-template-columns:1fr; gap:16px; padding:24px 20px; }
`;
const EntContent = styled.div`display:flex;flex-direction:column;gap:10px;`;
const EntTitle = styled.h3`margin:0;font-size:1.125rem;font-weight:700;letter-spacing:-0.2px;`;
const EntDesc = styled.p`margin:0;font-size:0.8125rem;line-height:1.6;color:#CBD5E1;`;
const EntBullets = styled.ul`
  margin:4px 0 0;padding:0;list-style:none;
  display:grid;grid-template-columns:1fr 1fr;gap:6px 20px;
  li{font-size:0.75rem;color:#E2E8F0;padding-left:16px;position:relative;}
  li::before{content:'';position:absolute;left:0;top:8px;width:6px;height:6px;border-radius:50%;background:#14B8A6;}
  @media (max-width: 560px){ grid-template-columns:1fr; }
`;
const EntCta = styled.div`display:flex;justify-content:flex-end;align-items:center;`;

/* 문의 모달 폼 */
const InqSub = styled.p`margin:0 0 16px;font-size:0.75rem;color:#64748B;`;
const InqGrid = styled.div`
  display:grid;grid-template-columns:1fr 1fr;gap:12px;
  @media (max-width: 560px){ grid-template-columns:1fr; }
`;
const InqField = styled.div<{ $span2?: boolean }>`
  display:flex;flex-direction:column;gap:6px;
  ${p => p.$span2 && 'grid-column: 1 / -1;'}
`;
const InqLabel = styled.label`font-size:0.75rem;font-weight:600;color:#334155;display:flex;align-items:center;gap:2px;`;
const Req = styled.span`color:#DC2626;font-weight:700;`;
const InqInput = styled.input`
  height:36px;padding:0 12px;font-size:0.8125rem;color:#0F172A;
  background:#fff;border:1px solid #CBD5E1;border-radius:8px;font-family:inherit;
  &:focus{outline:none;border-color:#14B8A6;box-shadow:0 0 0 3px rgba(20,184,166,0.12);}
  &::placeholder{color:#94A3B8;}
`;
const InqTextarea = styled.textarea`
  padding:10px 12px;font-size:0.8125rem;color:#0F172A;
  background:#fff;border:1px solid #CBD5E1;border-radius:8px;font-family:inherit;
  resize:vertical;min-height:100px;line-height:1.6;
  &:focus{outline:none;border-color:#14B8A6;box-shadow:0 0 0 3px rgba(20,184,166,0.12);}
  &::placeholder{color:#94A3B8;}
`;
const InqError = styled.div`margin-top:10px;padding:8px 12px;background:#FEF2F2;border:1px solid #FCA5A5;color:#B91C1C;border-radius:8px;font-size:0.75rem;`;
const SuccessBox = styled.div`padding:20px;background:#F0FDFA;border:1px solid #99F6E4;border-radius:10px;text-align:center;`;
const SuccessTitle = styled.div`font-size:0.9375rem;font-weight:700;color:#0F766E;margin-bottom:6px;`;
const SuccessDesc = styled.div`font-size:0.8125rem;color:#0F766E;line-height:1.6;`;

// ─── Plan 배지 색상 ───
function planBadge(code: PlanCode): string {
  switch (code) {
    case 'free':       return 'background:#F1F5F9;color:#64748B;';
    case 'starter':    return 'background:#DBEAFE;color:#1D4ED8;';
    case 'basic':      return 'background:#F0FDFA;color:#0F766E;';
    case 'pro':        return 'background:#F0FDFA;color:#6B21A8;';
    case 'enterprise': return 'background:#FEF3C7;color:#92400E;';
  }
}

// 사이클 N+20 — Cue 사용량 기능별 breakdown
const CueBreakdown = styled.div`
  margin-top: 16px;
  padding: 14px 16px;
  background: #F8FAFC;
  border: 1px solid #E2E8F0;
  border-radius: 10px;
`;
const CueBreakdownTitle = styled.div`
  font-size: 0.75rem; font-weight: 700; color: #64748B;
  text-transform: uppercase; letter-spacing: 0.4px;
  margin-bottom: 10px;
`;
const CueBreakdownList = styled.div`
  display: flex; flex-direction: column; gap: 8px;
`;
const CueBreakdownRow = styled.div`
  display: grid;
  grid-template-columns: 140px 1fr 60px;
  align-items: center;
  gap: 12px;
  @media (max-width: 640px) {
    grid-template-columns: 1fr 50px;
    grid-template-rows: auto auto;
    gap: 4px;
    & > :nth-child(2) { grid-column: 1 / -1; }
  }
`;
const CueBreakdownLabel = styled.div`
  font-size: 0.8125rem; color: #0F172A; font-weight: 500;
`;
const CueBreakdownBar = styled.div`
  height: 6px; background: #E2E8F0; border-radius: 999px; overflow: hidden;
`;
const CueBreakdownFill = styled.div`
  height: 100%; background: #14B8A6;
  transition: width 0.3s;
`;
const CueBreakdownCount = styled.div`
  font-size: 0.8125rem; color: #0F766E; font-weight: 700; text-align: right;
`;
const UsdNote = styled.p`margin: -4px 0 12px; font-size: 0.75rem; color: #64748B;`;
