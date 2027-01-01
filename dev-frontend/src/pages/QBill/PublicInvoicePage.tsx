// 공개 결제 페이지 — share_token 기반 (인증 없음)
// 라우트: /public/invoices/:token
// 기능: 청구서 본문 + 입금 안내 + 입금자명 가이드 + 송금 완료 알림 보내기
import { useEffect, useMemo, useState, useCallback } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { uiPublicPath } from '../../utils/uiPublicPath';
import { useParams, useNavigate } from 'react-router-dom';
import { PublicToolbar, PublicBtn } from '../../components/Layout/PublicPageShell';
import AttachThumb from '../../components/Common/AttachThumb';
import ExpiredShareLink from '../../components/Common/ExpiredShareLink';
import RecurringBillingNote from '../../components/QBill/RecurringBillingNote';
import type { InvoiceRecurring } from '../../services/invoices';
import { apiFetch, getAccessToken } from '../../contexts/AuthContext';
import { openAppLink } from '../../utils/workspaceLink';
import { openExternalUrl } from '../../services/native';
// 링크를 열어 둔 채 원본이 바뀌면 보이는 것도 바뀐다(공개 페이지 공통 계약)
import { usePublicRevalidate } from '../../hooks/usePublicRevalidate';
import i18next from 'i18next';
import { formatRate, taxTagKey } from '../../utils/taxCalc';
import { PublicReceiptIssueBlock, PublicReceiptIssueChoice, PublicReceiptTimingChoice, PublicReceiptTimingLine, RcToggleRow, RcToggleBtn, type IssueMode, type PublicTiming, type ReceiptTimingMode } from './PublicReceiptIssue';

interface Installment {
  id: number;
  installment_no: number;
  label: string;
  percent: number;
  amount: number;
  due_date: string | null;
  status: 'pending' | 'sent' | 'paid' | 'overdue' | 'canceled';
  paid_at: string | null;
  notify_paid_at: string | null;
  notify_payer_name: string | null;
  card_pay_url?: string | null;   // 외부 카드 결제 링크(회차)
  // 회차 증빙 — 서버 파생값(승인번호는 오지 않는다). 공급가·세액은 증빙 큐와 같은 함수.
  tax_issued?: boolean;
  tax_invoice_at?: string | null;
  cash_issued?: boolean;
  tax_invoice_file?: boolean;
  cash_receipt_file?: boolean;
  supply?: number | null;
  vat?: number | null;
}


// 카드 결제 «대금 받는 곳» — 수단별. 서버 services/cardPayLink.payeesForPublic
interface CardPayee { name: string | null; reg_no: string | null }

interface PublicInvoice {
  id: number;
  invoice_number: string;
  title: string;
  status: 'sent' | 'partially_paid' | 'paid' | 'overdue' | 'canceled';
  installment_mode: 'single' | 'split';
  grand_total: number;
  // 금액 표기 (2026-10-24) — 공급가·세액·세율·기준
  subtotal?: number | string | null;
  tax_amount?: number | string | null;
  vat_rate?: number | string | null;
  tax_mode?: 'exclusive' | 'inclusive';
  paid_amount: number;
  currency: string;
  issued_at: string | null;
  due_date: string | null;
  paid_at: string | null;
  notes: string | null;
  payment_terms: string | null;
  recurring?: InvoiceRecurring | null;
  stripe_enabled?: boolean;   // 워크스페이스가 Stripe 키 설정 시 "카드로 결제" 노출
  card_pay_url?: string | null;   // 외부 카드 결제 링크(국내 결제 대행사) — 결제 결과는 받지 않는다
  card_payees?: { stripe: CardPayee | null; link: CardPayee | null };
  notify_paid_at: string | null;
  notify_payer_name: string | null;
  items: Array<{ id: number; description: string; detail?: string | null; quantity: number; unit_price: number; amount: number }>;
  installments: Installment[];
  client: { display_name?: string; company_name?: string; biz_name?: string } | null;
  recipient_business_name?: string | null;
  sender: {
    name?: string;
    tax_label?: string | null;
    biz_name?: string;
    biz_name_en?: string;
    biz_ceo?: string;
    bank_name?: string;
    bank_account_number?: string;
    bank_account_name?: string;
    // 외화 청구서 노출용
    swift_code?: string;
    bank_name_en?: string;
    bank_account_name_en?: string;
    // 2026-09-03 — 여태 응답에 없어서 그릴 수가 없던 것들 (Irene: "회사 정보 다 들어있는데도")
    tax_id?: string | null;          // 사업자등록번호 (받는 쪽 recipient_business_number 와 짝)
    biz_ceo_en?: string | null;
    address?: string | null;
    address_en?: string | null;
    biz_type?: string | null;        // 업태
    biz_item?: string | null;        // 종목
    phone?: string | null;
    email?: string | null;
  } | null;
  source_post: { id: number; category: string; title: string } | null;   // 출처 문서 토큰은 싣지 않는다(FIX_0AB B-④)
  // 첨부 — 발행자가 «고객에게 보이기» 를 켠 것 중 지금도 내보낼 수 있는 것만(서버 services/invoiceAttachments.publicList)
  attachments?: Array<{ id: number; kind: 'file' | 'post'; name: string; size?: number; download_url?: string | null; preview_url?: string; url?: string }>;
  receipt?: {
    payment_method: 'bank_transfer' | 'card' | 'other';
    receipt_type: 'none' | 'tax_invoice' | 'cash_receipt';
    tax_invoice_status: 'none' | 'pending' | 'issued' | 'failed' | 'canceled';
    cash_receipt_status: 'none' | 'pending' | 'issued' | 'failed' | 'canceled';
    requested_at: string | null;
    profile: ReceiptProfile | null;
    profile_source?: 'customer' | 'history' | 'client' | 'recipient' | null;   // 표시는 안 한다(B-⑤ 타입만)
    applicable?: boolean;   // 한국 증빙을 신청할 수 있나(서버 services/receiptCountry)
    receipt_kind?: 'tax' | 'cash' | null;
    is_registered_client: boolean;
    client_country: string | null;
    tax_invoice_file?: boolean;   // #77 — 발행 파일 첨부 여부
    cash_receipt_file?: boolean;
    // 분할 + 세금계산서 발행 방식 — mode null 이면 선택 대상 아님. 고객 선택은 «희망», 발행자가 확정.
    issue?: { mode: IssueMode | null; can_choose: boolean; locked_reason: string | null };
    // 세금계산서 결제 전 발행(선발행) — null 이면 대상 아님(세금계산서 아님)
    timing?: PublicTiming | null;
  };
}

interface ReceiptProfile {
  biz_type?: 'business' | 'individual';
  biz_name?: string | null;
  biz_tax_id?: string | null;
  biz_ceo?: string | null;
  biz_category?: string | null;
  biz_item?: string | null;
  biz_address?: string | null;
  tax_email?: string | null;
  cr_purpose?: 'income_deduction' | 'expense_proof';
  cr_identifier?: string | null;
  requested_by_name?: string | null;
  contact_phone?: string | null;
}

/** 보는 사람의 언어. 공개 청구서는 **고객사 브라우저**가 열기 때문에 화면 언어를 따라간다
 *  (Irene 2026-09-14: *"고객사 브라우저가 영어면 영어기준으로, 한글이면 한글 기준으로"*).
 *  i18next 인스턴스를 직접 읽는 이유: 아래 두 포맷터가 컴포넌트 밖(모듈 레벨)이라 훅을 못 쓴다. */
function viewLng(): 'ko' | 'en' {
  return String(i18next.language || 'ko').toLowerCase().startsWith('ko') ? 'ko' : 'en';
}

function formatMoney(amount: number, currency: string = 'KRW'): string {
  // 한국어 화면은 "1,000,000원", 영어 화면은 "₩1,000,000" — 같은 금액, 그 나라 표기.
  if (currency === 'KRW') {
    return viewLng() === 'ko'
      ? Number(amount).toLocaleString('ko-KR') + '원'
      : '₩' + Number(amount).toLocaleString('en-US');
  }
  if (currency === 'USD') return '$' + Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (currency === 'EUR') return '€' + Number(amount).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${currency} ${Number(amount).toLocaleString()}`;
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  // YYYY/M/D — locale/timezone 의존 없이 날짜 문자열 직접 파싱 (M/D/YYYY 역전 방지).
  //   이 표기는 두 언어 모두에서 뜻이 하나뿐이라 그대로 둔다(영어권 M/D/YYYY 와 헷갈리지 않는다).
  const ymd = String(iso).slice(0, 10).split('-');
  if (ymd.length === 3 && ymd[0].length === 4) return `${ymd[0]}/${Number(ymd[1])}/${Number(ymd[2])}`;
  return new Date(iso).toLocaleDateString(viewLng() === 'ko' ? 'ko-KR' : 'en-US');
}

const PublicInvoicePage: React.FC = () => {
  const { t } = useTranslation('qbill');
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const [invoice, setInvoice] = useState<PublicInvoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  // N+44 — 410 share_expired 분기
  const [expired, setExpired] = useState<{ at: string | null } | null>(null);

  // 알림 모달
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [notifyTarget, setNotifyTarget] = useState<Installment | null>(null);
  const [payerName, setPayerName] = useState('');
  const [payerMemo, setPayerMemo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [cardLoading, setCardLoading] = useState<number | 'single' | null>(null); // 카드결제 진행 중(회차 id 또는 'single')
  const [copyHit, setCopyHit] = useState<string | null>(null);

  // 증빙(세금계산서/현금영수증) 신청 모달
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [rcBizType, setRcBizType] = useState<'business' | 'individual'>('business');
  const [rcForm, setRcForm] = useState({
    biz_name: '', biz_tax_id: '', biz_ceo: '', biz_category: '', biz_item: '', biz_address: '', tax_email: '',
    cr_purpose: 'income_deduction' as 'income_deduction' | 'expense_proof', cr_identifier: '', requested_by_name: '', contact_phone: '',
  });
  const [rcSubmitting, setRcSubmitting] = useState(false);
  const [rcErr, setRcErr] = useState<string | null>(null);
  // 확인-only 뷰 (Fable 설계): 프리필이 충분하면 읽기전용 요약(confirm), 아니면 전체 폼(edit).
  const [rcMode, setRcMode] = useState<'confirm' | 'edit'>('edit');
  const [rcIssueMode, setRcIssueMode] = useState<IssueMode>('per_installment');
  // 세금계산서 «결제 전에 먼저 받기» 희망 — 고객이 바꿨을 때만 싣는다(그대로 보내면 고객 기본값을 «희망» 으로 덮는다)
  const [rcTiming, setRcTiming] = useState<ReceiptTimingMode>('after_payment');
  const [rcTimingTouched, setRcTimingTouched] = useState(false);
  const [rcCanConfirm, setRcCanConfirm] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!token) return;
    if (!silent) setLoading(true);
    try {
      // apiFetch: 로그인 상태면 토큰 자동 첨부 → 백엔드가 내부(발신자) 조회로 인식해
      // '고객 열람'으로 잘못 기록하지 않음. 게스트(고객)는 토큰 없이 그대로 통과.
      const r = await apiFetch(`/api/invoices/public/${token}`);
      const j = await r.json().catch(() => ({}));
      if (r.status === 410 && j.code === 'share_expired') {
        setExpired({ at: j.expired_at || null });
      } else if (!j.success) {
        throw new Error(j.message || 'load_failed');
      } else {
        setInvoice(j.data); setErr(null);
      }
    } catch (e) {
      if (!silent) setErr((e as Error).message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);
  // 결제·증빙 상태가 바뀌면 링크를 보고 있는 고객에게도 바로 보인다(공개 페이지 공통 계약).
  //   ★ 모달(알림 신청·증빙 신청)이 열려 있는 동안에는 멈춘다 — 입력 중 갱신 금지.
  usePublicRevalidate(() => load(true), { enabled: !!invoice && !notifyOpen && !receiptOpen });

  // N+47 — Smart Routing. PlanQ 로그인된 사용자면 in-app 으로 자동 redirect.
  useEffect(() => {
    if (!token || !invoice) return;
    if (!getAccessToken()) return;
    apiFetch(`/api/invoices/public/${token}/auth-check`)
      .then(r => r.json())
      .then(j => {
        if (j.success && j.data?.canAccess && j.data?.appUrl) {
          setTimeout(() => openAppLink(j.data.appUrl, (p) => navigate(p)), 300);
        }
      })
      .catch(() => { /* silent */ });
  }, [token, invoice, navigate]);

  // 모달 열림 동안 body scroll lock + Esc 닫기 (알림 모달 + 증빙 신청 모달 공용)
  useEffect(() => {
    if (!notifyOpen && !receiptOpen) return;
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (receiptOpen) setReceiptOpen(false);
      else if (notifyOpen) setNotifyOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = original;
      document.removeEventListener('keydown', onKey);
    };
  }, [notifyOpen, receiptOpen]);

  const isSplit = invoice?.installment_mode === 'split';
  // 금액 내역 한 줄 + 꼬리표 — 서버 값 그대로(화면이 다시 계산하지 않는다). 세금 이름은 공급자 설정, 없으면 언어 기본
  const taxName = (invoice?.sender?.tax_label && invoice.sender.tax_label.trim()) || (t('tax.defaultLabel') as string);
  const taxAmt = Number(invoice?.tax_amount || 0);
  const taxTag = t(`tax.tag.${taxTagKey(taxAmt, 'exclusive') === 'none' ? 'none' : 'included'}`, { label: taxName }) as string;
  const taxBreakdownText = !invoice ? '' : taxAmt > 0
    ? t('tax.formula', {
      subtotal: formatMoney(Number(invoice.subtotal ?? Number(invoice.grand_total) - taxAmt), invoice.currency), label: taxName,
      rate: formatRate(invoice.vat_rate), tax: formatMoney(taxAmt, invoice.currency), total: formatMoney(Number(invoice.grand_total), invoice.currency),
    }) as string
    : t('tax.formulaNoTax', { total: formatMoney(Number(invoice.grand_total), invoice.currency), label: taxName }) as string;
  const targetable = useMemo(() => {
    if (!invoice) return [];
    if (!isSplit) return [];
    return invoice.installments.filter(i => i.status !== 'paid' && i.status !== 'canceled');
  }, [invoice, isSplit]);

  const recipientLine = useMemo(() => {
    const c = invoice?.client;
    return (c && (c.biz_name || c.company_name || c.display_name)) || invoice?.recipient_business_name || '';
  }, [invoice]);

  const senderName = useMemo(() => {
    const s = invoice?.sender;
    if (!s) return '';
    return s.biz_name || s.name || '';
  }, [invoice]);

  // 운영 #274 — 입금자명은 **서버 계산(payer_code)** 을 그대로 쓴다.
  //   여태 이 화면만 수신처 라벨을 하나 더 붙여 드로어·메일과 문자열이 이미 달랐다.
  //   은행 "받는 분 통장 표시" 는 한글 5~8자에서 잘리는데 옛 값은 번호만 13자였다.
  //   분할 회차가 선택돼 있으면 회차를 붙인다(0042-2홍길동).
  const payerGuide = useMemo(() => {
    if (!invoice) return '';
    const base = (invoice as { payer_code?: string | null }).payer_code || '';
    if (!base) return String(invoice.invoice_number || '');   // 서버가 아직 안 내려줄 때만
    const no = notifyTarget?.installment_no;
    if (!no) return base;
    // 0042홍길동 → 0042-2홍길동 (숫자 머리 뒤에 회차)
    return base.replace(/^(\d+)/, `$1-${no}`);
  }, [invoice, notifyTarget]);

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyHit(key);
      setTimeout(() => setCopyHit(null), 1500);
    } catch {}
  };

  const openNotify = (inst: Installment | null) => {
    setNotifyTarget(inst);
    setPayerName('');
    setPayerMemo('');
    setNotifyOpen(true);
  };

  // 프리필이 "제출 검증 임계치"를 넘으면 확인-only 가능 (submitReceipt 와 동일 기준).
  const rcPrefillSufficient = (f: typeof rcForm, type: 'business' | 'individual') =>
    type === 'individual'
      ? f.cr_identifier.replace(/[^0-9]/g, '').length >= 8
      : f.biz_tax_id.replace(/[^0-9]/g, '').length === 10 && !!f.biz_name.trim();

  const openReceipt = () => {
    setRcTimingTouched(false);
    setRcTiming(invoice?.receipt?.timing?.mode || 'after_payment');
    const p = invoice?.receipt?.profile;
    const type: 'business' | 'individual' = p?.biz_type === 'individual' ? 'individual' : 'business';
    const nextForm = {
      biz_name: p?.biz_name || '',
      biz_tax_id: p?.biz_tax_id || '',
      biz_ceo: p?.biz_ceo || '',
      biz_category: p?.biz_category || '',
      biz_item: p?.biz_item || '',
      biz_address: p?.biz_address || '',
      tax_email: p?.tax_email || '',
      cr_purpose: (p?.cr_purpose === 'expense_proof' ? 'expense_proof' : 'income_deduction') as 'income_deduction' | 'expense_proof',
      cr_identifier: p?.cr_identifier || '',
      requested_by_name: p?.requested_by_name || '',
      contact_phone: p?.contact_phone || '',
    };
    setRcBizType(type);
    setRcForm(nextForm);
    setRcIssueMode(invoice?.receipt?.issue?.mode === 'once' ? 'once' : 'per_installment');
    const sufficient = rcPrefillSufficient(nextForm, type);
    setRcCanConfirm(sufficient);
    setRcMode(sufficient ? 'confirm' : 'edit');   // 충분하면 요약(확인-only), 아니면 전체 폼
    setRcErr(null);
    setReceiptOpen(true);
  };

  const submitReceipt = async () => {
    if (!token || rcSubmitting) return;
    setRcErr(null);
    if (rcBizType === 'business') {
      if (rcForm.biz_tax_id.replace(/[^0-9]/g, '').length !== 10) { setRcErr(t('public.receipt.errBizTaxId', '사업자등록번호 10자리를 정확히 입력해주세요') as string); return; }
      if (!rcForm.biz_name.trim()) { setRcErr(t('public.receipt.errBizName', '상호를 입력해주세요') as string); return; }
    } else {
      if (rcForm.cr_identifier.replace(/[^0-9]/g, '').length < 8) { setRcErr(t('public.receipt.errCrId', '휴대폰번호 또는 사업자번호를 정확히 입력해주세요') as string); return; }
    }
    setRcSubmitting(true);
    try {
      const body = rcBizType === 'business'
        ? { biz_type: 'business', biz_name: rcForm.biz_name, biz_tax_id: rcForm.biz_tax_id, biz_ceo: rcForm.biz_ceo, biz_category: rcForm.biz_category, biz_item: rcForm.biz_item, biz_address: rcForm.biz_address, tax_email: rcForm.tax_email, requested_by_name: rcForm.requested_by_name, contact_phone: rcForm.contact_phone }
        : { biz_type: 'individual', cr_purpose: rcForm.cr_purpose, cr_identifier: rcForm.cr_identifier, requested_by_name: rcForm.requested_by_name, contact_phone: rcForm.contact_phone };
      // 분할 세금계산서 발행 방식(희망) — 고를 수 있을 때만 싣는다. 잠겼으면 서버도 무시한다.
      if (rcBizType === 'business' && invoice?.receipt?.issue?.mode && invoice.receipt.issue.can_choose) {
        (body as Record<string, unknown>).issue_mode = rcIssueMode;
      }
      if (rcBizType === 'business' && rcTimingTouched && invoice?.receipt?.timing?.can_choose) {
        (body as Record<string, unknown>).timing = rcTiming;
      }
      const r = await fetch(`/api/invoices/public/${token}/receipt-request`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.message || 'receipt_failed');
      const r2 = await fetch(`/api/invoices/public/${token}`);
      const j2 = await r2.json();
      if (j2.success) setInvoice(j2.data);
      setReceiptOpen(false);
    } catch (e) {
      setRcErr((e as Error).message);
    } finally {
      setRcSubmitting(false);
    }
  };

  const sendNotify = async () => {
    if (!token || submitting) return;
    setSubmitting(true);
    try {
      const r = await fetch(`/api/invoices/public/${token}/notify-paid`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          installment_id: notifyTarget?.id || null,
          payer_name: payerName.trim() || null,
          payer_memo: payerMemo.trim() || null,
        }),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.message || 'notify_failed');
      // 응답 후 invoice 다시 로드
      const r2 = await fetch(`/api/invoices/public/${token}`);
      const j2 = await r2.json();
      if (j2.success) setInvoice(j2.data);
      setNotifyOpen(false);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  // 카드결제 — 분할=회차 / 단일=invoice(installmentId=null). Stripe Checkout 리다이렉트(성공은 webhook 착지).
  const payByCard = async (installmentId: number | null) => {
    if (!token || cardLoading) return;
    setCardLoading(installmentId ?? 'single');
    setErr(null);
    try {
      const r = await fetch(`/api/invoices/public/${token}/stripe-checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ installment_id: installmentId }),
      });
      const j = await r.json();
      if (j.success && j.data?.url) { await openExternalUrl(j.data.url); return; } // 웹=리다이렉트/네이티브=인앱 브라우저
      setErr(j.message === 'stripe_not_configured'
        ? t('public.card.notConfigured', '카드 결제가 아직 준비되지 않았습니다. 계좌이체를 이용해 주세요.')
        : t('public.card.failed', '카드 결제를 시작하지 못했습니다. 잠시 후 다시 시도해 주세요.'));
      setCardLoading(null);
    } catch (e) {
      setErr((e as Error).message);
      setCardLoading(null);
    }
  };

  if (loading) return <Center>{t('public.loading', '청구서 로드 중...')}</Center>;
  if (expired) return <ExpiredShareLink expiredAt={expired.at} />;
  // 서버 코드를 고객 화면에 그대로 걸지 않는다 — 2026-09-14
  if (err || !invoice) return <Center>{(err && !/^[a-z0-9_]+$/.test(err)) ? err : t('public.notFound', '공개되지 않았거나 만료된 링크입니다')}</Center>;

  const isFullyPaid = invoice.status === 'paid';
  const isCanceled = invoice.status === 'canceled';

  return (
    <Page>
      {/* 머리줄은 공개 화면 공용(PublicToolbar) — 웹으로 보기·서명 화면과 한 벌 */}
      <PublicToolbar actions={(
        <PublicBtn type="button" onClick={() => window.open(`/api/invoices/public/${token}/pdf`, '_blank')}>{t('public.downloadPdf', 'PDF 다운로드')}</PublicBtn>
      )} />

      <Frame>
        {/* 헤더 */}
        <Header>
          <Title>{t('public.headline', '결제 요청')}</Title>
          <Meta>
            {senderName}{recipientLine && <> <Arrow>›</Arrow> {recipientLine}</>}
          </Meta>
        </Header>

        {/* 청구서 카드 */}
        <Card>
          <CardTitle>{invoice.title}</CardTitle>
          <CardNumber>{invoice.invoice_number}</CardNumber>
          <RecurringBillingNote recurring={invoice.recurring} />
          {!isSplit && (
            <Total>{formatMoney(Number(invoice.grand_total), invoice.currency)}</Total>
          )}
          {/* 금액 내역 — 받는 사람도 세금이 포함인지·얼마인지 본다(세액 0 이면 «VAT 없음»). 세율은 정수로 자르지 않는다 */}
          <TaxBreakdown data-testid="public-invoice-tax">{taxBreakdownText}</TaxBreakdown>
          {!isSplit && invoice.due_date && (
            <DueRow>{t('public.due', '기한')}: {formatDate(invoice.due_date)}</DueRow>
          )}

          {/* 분할 회차 표 */}
          {isSplit && (
            <InstallList>
              {invoice.installments.map(inst => {
                const paid = inst.status === 'paid';
                const canceled = inst.status === 'canceled';
                const notified = !!inst.notify_paid_at && !paid;
                return (
                  <InstallRow key={inst.id} $paid={paid} $canceled={canceled}>
                    <InstallLeft>
                      <InstallLabel>{inst.label}</InstallLabel>
                      <InstallSub>
                        {inst.installment_no}/{invoice.installments.length} · {Number(inst.percent).toFixed(1)}%
                        {inst.due_date && <> · {t('public.due', '기한')}: {formatDate(inst.due_date)}</>}
                      </InstallSub>
                    </InstallLeft>
                    <InstallRight>
                      <InstallAmt $paid={paid}>{formatMoney(Number(inst.amount), invoice.currency)}</InstallAmt>
                      <InstallStatus $paid={paid} $notified={notified} $canceled={canceled}>
                        {paid && t('public.statusPaid', '결제 완료')}
                        {canceled && t('public.statusCanceled', '취소됨')}
                        {notified && t('public.statusNotified', '입금 알림 받음')}
                        {!paid && !canceled && !notified && t('public.statusPending', '결제 대기')}
                      </InstallStatus>
                      {!paid && !canceled && (
                        <BtnRow>
                          {invoice.stripe_enabled && (
                            <CardPayBtnSm
                              type="button"
                              disabled={isFullyPaid || isCanceled || cardLoading === inst.id}
                              onClick={() => payByCard(inst.id)}
                            >
                              {cardLoading === inst.id ? t('public.card.starting', '이동 중…') : t('public.card.payThis', '이 회차 카드결제')}
                            </CardPayBtnSm>
                          )}
                          {inst.card_pay_url && !isFullyPaid && !isCanceled && (
                            <LinkPayBtnSm href={inst.card_pay_url} target="_blank" rel="noopener noreferrer" data-testid={`public-card-link-${inst.id}`}>
                              {invoice.stripe_enabled ? t('public.cardLink.payThisDomestic', '이 회차 국내 카드결제') : t('public.card.payThis', '이 회차 카드결제')}
                            </LinkPayBtnSm>
                          )}
                          <NotifyBtnSm
                            type="button"
                            disabled={isFullyPaid || isCanceled}
                            onClick={() => openNotify(inst)}
                          >
                            {t('public.notifyForThis', '이 회차 입금 알림')}
                          </NotifyBtnSm>
                        </BtnRow>
                      )}
                    </InstallRight>
                  </InstallRow>
                );
              })}
            </InstallList>
          )}
          {/* 분할 — 카드 대금 받는 곳은 회차마다 같으므로 목록 아래 한 번 */}
          {isSplit && !isFullyPaid && !isCanceled && (
            <>
              {invoice.stripe_enabled && <PayeeLine payee={invoice.card_payees?.stripe} label={invoice.installments.some(i => i.card_pay_url) ? t('public.payee.stripe', '해외 카드 결제(Stripe) 대금 받는 곳') as string : undefined} />}
              {invoice.installments.some(i => i.card_pay_url) && <PayeeLine payee={invoice.card_payees?.link} label={invoice.stripe_enabled ? t('public.payee.link', '국내 카드 결제 대금 받는 곳') as string : undefined} />}
            </>
          )}
        </Card>

        {/* 공급자 정보 — 운영 신고 2026-09-03 (Irene): "청구내용에 워크스페이스 회사정보가
            받는 쪽 처럼 제대로 정보가 있어야 하는데 회사이름이랑 국민은행이라고 은행이름만 나와."
            원인은 두 겹이었다 — ① 응답이 주소·전화·사업자번호를 안 실었고 ② 화면은 은행 블록만 그렸다.
            PDF 는 이미 같은 항목을 그리고 있었으므로(pdfTemplates.js) 위계를 그대로 맞춘다.
            ★ 빈 값은 줄 자체를 없앤다 — 빈 라벨이나 대시를 남기면 "정보 없는 회사" 로 보인다. */}
        {(() => {
          const sd = invoice.sender;
          if (!sd) return null;
          const foreign = invoice.currency !== 'KRW';
          const rows: Array<[string, string]> = [];
          const nm = (foreign && sd.biz_name_en) || sd.biz_name || sd.name;
          if (nm) rows.push([t('public.sender.name', '상호') as string, nm]);
          if (sd.tax_id) rows.push([t('public.sender.taxId', '사업자등록번호') as string, sd.tax_id]);
          if (sd.biz_ceo) rows.push([t('public.sender.ceo', '대표자') as string, (foreign && sd.biz_ceo_en) || sd.biz_ceo]);
          const addr = (foreign && sd.address_en) || sd.address;
          if (addr) rows.push([t('public.sender.address', '주소') as string, addr]);
          if (!foreign && sd.biz_type) rows.push([t('public.sender.bizType', '업태') as string, sd.biz_type]);
          if (!foreign && sd.biz_item) rows.push([t('public.sender.bizItem', '종목') as string, sd.biz_item]);
          if (sd.phone) rows.push([t('public.sender.phone', '전화') as string, sd.phone]);
          if (sd.email) rows.push([t('public.sender.email', '이메일') as string, sd.email]);
          if (rows.length <= 1) return null;   // 상호만 있으면 이미 헤더에 있다 — 중복 블록을 만들지 않는다
          return (
            <Section>
              <SectionTitle>{t('public.senderInfo', '공급자') as string}</SectionTitle>
              <BankCard data-testid="invoice-sender-info">
                {rows.map(([label, val]) => (
                  <BankRow key={label}>
                    <BankLabel>{label}</BankLabel>
                    <BankValue>{val}</BankValue>
                  </BankRow>
                ))}
              </BankCard>
            </Section>
          );
        })()}

        {/* 입금 안내 */}
        {invoice.sender?.bank_name && (
          <Section>
            <SectionTitle>{t('public.bankInfo', '입금 안내')}</SectionTitle>
            <BankCard>
              <BankRow>
                <BankLabel>{t('public.bank', '은행')}</BankLabel>
                <BankValue>{invoice.sender.bank_name}</BankValue>
              </BankRow>
              <BankRow>
                <BankLabel>{t('public.account', '계좌번호')}</BankLabel>
                <BankValueRow>
                  <BankValueMono>{invoice.sender.bank_account_number || '—'}</BankValueMono>
                  {invoice.sender.bank_account_number && (
                    <CopyBtn type="button" onClick={() => copy(invoice.sender!.bank_account_number || '', 'acct')}>
                      {copyHit === 'acct' ? t('public.copied', '복사됨') : t('public.copy', '복사')}
                    </CopyBtn>
                  )}
                </BankValueRow>
              </BankRow>
              <BankRow>
                <BankLabel>{t('public.holder', '예금주')}</BankLabel>
                <BankValue>{invoice.sender.bank_account_name || invoice.sender.biz_name || invoice.sender.name || '—'}</BankValue>
              </BankRow>
              {/* 외화 청구서 — SWIFT + 영문 정보 자동 노출 */}
              {invoice.currency !== 'KRW' && (invoice.sender.swift_code || invoice.sender.bank_name_en || invoice.sender.bank_account_name_en) && (
                <>
                  <BankDivider />
                  {invoice.sender.swift_code && (
                    <BankRow>
                      <BankLabel>{t('public.swift', 'SWIFT')}</BankLabel>
                      <BankValueRow>
                        <BankValueMono>{invoice.sender.swift_code}</BankValueMono>
                        <CopyBtn type="button" onClick={() => copy(invoice.sender!.swift_code || '', 'swift')}>
                          {copyHit === 'swift' ? t('public.copied', '복사됨') : t('public.copy', '복사')}
                        </CopyBtn>
                      </BankValueRow>
                    </BankRow>
                  )}
                  {invoice.sender.bank_name_en && (
                    <BankRow>
                      <BankLabel>{t('public.bankEn', 'Bank (EN)')}</BankLabel>
                      <BankValue>{invoice.sender.bank_name_en}</BankValue>
                    </BankRow>
                  )}
                  {invoice.sender.bank_account_name_en && (
                    <BankRow>
                      <BankLabel>{t('public.holderEn', 'Holder (EN)')}</BankLabel>
                      <BankValue>{invoice.sender.bank_account_name_en}</BankValue>
                    </BankRow>
                  )}
                </>
              )}
            </BankCard>
          </Section>
        )}

        {/* 입금자명 가이드 */}
        <Section>
          <SectionTitle>{t('public.payerGuideTitle', '입금자명 가이드')}</SectionTitle>
          <SectionDesc>{t('public.payerGuideDesc', '입금 시 입금자명에 다음을 기재해주세요')}</SectionDesc>
          <PayerGuideRow>
            <PayerGuideMono>{payerGuide || invoice.invoice_number}</PayerGuideMono>
            <CopyBtn type="button" onClick={() => copy(payerGuide || invoice.invoice_number, 'payer')}>
              {copyHit === 'payer' ? t('public.copied', '복사됨') : t('public.copy', '복사')}
            </CopyBtn>
          </PayerGuideRow>
          <PayerGuideFree>{t('public.payerGuideFree', '번호만 그대로면 이름 부분은 보내는 분(회사·담당자) 이름으로 바꿔 써도 됩니다.')}</PayerGuideFree>
        </Section>

        {/* 첨부 — 있을 때만. 파일은 내려받기, 문서는 그 문서의 공개 링크(새 탭) */}
        {(invoice.attachments?.length ?? 0) > 0 && (
          <Section data-testid="public-invoice-attachments">
            <SectionTitle>{t('attach.title', '첨부')}</SectionTitle>
            <AttachList>
              {invoice.attachments!.map((a) => (
                <li key={a.id}>
                  <AttachThumb url={a.preview_url} name={a.name} session={false} />
                  <AttachLink href={a.kind === 'post' ? a.url : (a.download_url || undefined)} target={a.kind === 'post' ? '_blank' : undefined} rel="noopener noreferrer">
                    <AttachKind>{a.kind === 'post' ? t('attach.docKind', '문서') : t('attach.fileKind', '파일')}</AttachKind>
                    <AttachName>{a.name}</AttachName>
                  </AttachLink>
                </li>
              ))}
            </AttachList>
          </Section>
        )}

        {/* 메모 */}
        {invoice.notes && (
          <Section>
            <SectionTitle>{t('public.note', '메모')}</SectionTitle>
            <Memo>{invoice.notes}</Memo>
          </Section>
        )}

        {/* 단일 발행 카드결제 (Stripe) — 활성 시. 즉시 확정(webhook). */}
        {!isSplit && !isFullyPaid && !isCanceled && invoice.stripe_enabled && (
          <NotifyArea>
            <CardPayBtn type="button" disabled={cardLoading === 'single'} onClick={() => payByCard(null)}>
              {cardLoading === 'single' ? t('public.card.starting', '이동 중…') : t('public.card.pay', '카드로 결제')}
            </CardPayBtn>
            <NotifyHint>{t('public.card.hint', 'Stripe 보안 결제 페이지로 이동하며, 결제 완료 시 즉시 확정됩니다.')}</NotifyHint>
            <PayeeLine payee={invoice.card_payees?.stripe} />
          </NotifyArea>
        )}

        {/* 단일 발행 — 외부 카드 결제 링크(국내 결제 대행사). 결제 결과는 PlanQ 로 오지 않는다 → 발행자가 확인 후 완료 표시. */}
        {!isSplit && !isFullyPaid && !isCanceled && invoice.card_pay_url && (
          <NotifyArea>
            <LinkPayBtn href={invoice.card_pay_url} target="_blank" rel="noopener noreferrer" data-testid="public-card-link">
              {invoice.stripe_enabled ? t('public.cardLink.payDomestic', '국내 카드로 결제') : t('public.card.pay', '카드로 결제')}
            </LinkPayBtn>
            <NotifyHint>{t('public.cardLink.hint', '결제 대행사의 결제 화면이 새 창으로 열립니다. 결제가 확인되면 발행자가 결제 완료로 표시합니다.')}</NotifyHint>
            <PayeeLine payee={invoice.card_payees?.link} />
          </NotifyArea>
        )}

        {/* 송금 완료 알림 (단일 발행 또는 분할 일괄) */}
        {!isSplit && !isFullyPaid && !isCanceled && (
          <NotifyArea>
            {invoice.notify_paid_at ? (
              <NotifyDoneBox>
                <DoneIcon>✓</DoneIcon>
                <NotifyDoneText>
                  <NotifyDoneTitle>{t('public.notifySent', '송금 완료 알림을 보냈습니다')}</NotifyDoneTitle>
                  <NotifyDoneSub>{new Date(invoice.notify_paid_at).toLocaleString()} · {t('public.waitingConfirm', '발행자 확인 대기 중')}</NotifyDoneSub>
                </NotifyDoneText>
              </NotifyDoneBox>
            ) : (
              <NotifyBtn type="button" onClick={() => openNotify(null)}>
                {t('public.notifyButton', '송금 완료 알림 보내기')}
              </NotifyBtn>
            )}
            <NotifyHint>{t('public.notifyHint', '버튼을 누르면 발행자에게 알림이 전송됩니다.')}</NotifyHint>
          </NotifyArea>
        )}

        {/* 증빙 신청 (세금계산서 / 현금영수증) — 고객이 직접 정보 입력·확인.
            한국 증빙이라 원화 청구서에만 보인다(2026-12-08 외국인 사용성 — 달러 청구서를 받은 해외 고객에게 사업자번호·010 칸이 떴다).
            우리 회사·고객이 해외면 신청 칸을 그리지 않는다 — 이미 발행한 증빙은 그대로 받는다(receipt_kind 가 남는다). */}
        {!isCanceled && invoice.receipt && (invoice.receipt.applicable !== false || invoice.receipt.receipt_kind) && (invoice.currency || 'KRW') === 'KRW' && (() => {
          const rc = invoice.receipt;
          const taxIssued = rc.tax_invoice_status === 'issued';
          const cashIssued = rc.cash_receipt_status === 'issued';
          // 고객이 실제로 증빙정보를 제출했을 때만 "제출함" 표시 — 발행자가 토글만 켠 상태(status=pending)와 구분.
          const submitted = !!rc.requested_at;
          const issuedLabel = taxIssued
            ? t('public.receipt.taxIssued', '세금계산서가 발행되었습니다')
            : t('public.receipt.cashIssued', '현금영수증이 발행되었습니다');
          return (
            <Section>
              <SectionTitle>{t('public.receipt.title', '증빙 발행 (세금계산서 · 현금영수증)')}</SectionTitle>
              {/* 분할 + 세금계산서 — 발행 방식과 회차별 발행 상태(서버 파생값만 읽는다) */}
              <PublicReceiptTimingLine timing={rc.timing} />
              {rc.issue?.mode && <PublicReceiptIssueBlock fmt={formatMoney} issue={rc.issue} installments={invoice.installments} grandTotal={invoice.grand_total} currency={invoice.currency} token={token || ''} />}
              {(taxIssued || cashIssued) ? (
                <>
                  <NotifyDoneBox>
                    <DoneIcon>✓</DoneIcon>
                    <NotifyDoneText>
                      <NotifyDoneTitle>{issuedLabel as string}</NotifyDoneTitle>
                      <NotifyDoneSub>{t('public.receipt.issuedSub', '등록하신 정보로 발행 완료되었습니다.')}</NotifyDoneSub>
                    </NotifyDoneText>
                  </NotifyDoneBox>
                  {/* #77 — 발행자가 첨부한 증빙 파일 다운로드 */}
                  {((taxIssued && rc.tax_invoice_file) || (cashIssued && rc.cash_receipt_file)) && (
                    <ReceiptDownloadBtn
                      href={`/api/invoices/public/${token}/receipt-file?kind=${taxIssued && rc.tax_invoice_file ? 'tax' : 'cash'}`}
                      target="_blank" rel="noopener noreferrer"
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>
                      {t('public.receipt.download', '발행 파일 다운로드') as string}
                    </ReceiptDownloadBtn>
                  )}
                </>
              ) : rc.applicable === false ? null : submitted ? (
                <>
                  <NotifyDoneBox>
                    <DoneIcon>✓</DoneIcon>
                    <NotifyDoneText>
                      <NotifyDoneTitle>{t('public.receipt.requested', '증빙 발행 정보를 제출했습니다')}</NotifyDoneTitle>
                      <NotifyDoneSub>{t('public.receipt.requestedSub', '발행자가 확인 후 발행합니다.')}</NotifyDoneSub>
                    </NotifyDoneText>
                  </NotifyDoneBox>
                  <NotifyHint as="button" type="button" onClick={openReceipt} style={{ cursor: 'pointer', background: 'none', border: 'none' }}>
                    {t('public.receipt.editInfo', '입력 정보 수정하기')}
                  </NotifyHint>
                </>
              ) : (
                <>
                  <SectionDesc>{t('public.receipt.desc', '세금계산서(사업자) 또는 현금영수증(개인) 발행을 원하시면 정보를 입력·확인해주세요. 발행자가 확인 후 발행합니다.')}</SectionDesc>
                  <NotifyBtn type="button" onClick={openReceipt}>
                    {t('public.receipt.button', '세금계산서 · 현금영수증 신청')}
                  </NotifyBtn>
                </>
              )}
            </Section>
          );
        })()}

        {isFullyPaid && (
          <PaidBanner>
            <DoneIcon>✓</DoneIcon>
            {t('public.fullyPaid', '결제가 완료된 청구서입니다')}
            {invoice.paid_at && <> · {new Date(invoice.paid_at).toLocaleDateString()}</>}
          </PaidBanner>
        )}

        {invoice.payment_terms && (
          <Section>
            <SectionTitle>{t('public.paymentTerms', '결제 조건')}</SectionTitle>
            <Memo>{invoice.payment_terms}</Memo>
          </Section>
        )}

        <Footer>
          <FooterText>{t('public.footer', '이 페이지는 PlanQ 를 통해 제공됩니다.')}</FooterText>
          <FooterContact href={uiPublicPath('/contact')} target="_blank" rel="noopener noreferrer">
            {t('public.contact', '문의하기')}
          </FooterContact>
        </Footer>
      </Frame>

      {/* 알림 모달 */}
      {notifyOpen && (
        <ModalBackdrop onClick={() => setNotifyOpen(false)}>
          <ModalBox
            role="dialog"
            aria-modal="true"
            aria-labelledby="phaseC-notify-title"
            onClick={e => e.stopPropagation()}
          >
            <ModalHead>
              <ModalTitle id="phaseC-notify-title">{t('public.modalTitle', '송금 완료 알림 보내기')}</ModalTitle>
              <ModalClose type="button" onClick={() => setNotifyOpen(false)} aria-label={t('common.close', '닫기')}>×</ModalClose>
            </ModalHead>
            <ModalBody>
              {notifyTarget && (
                <ModalLine>
                  <strong>{notifyTarget.label}</strong> · {formatMoney(Number(notifyTarget.amount), invoice.currency)}
                </ModalLine>
              )}
              <ModalLine $muted>{t('public.modalDesc', '입금자명을 알려주시면 발행자가 더 빨리 확인할 수 있습니다.')}</ModalLine>
              <FormField>
                <FormLabel>{t('public.payerName', '입금자명')} <FormHint>({t('public.optional', '선택')})</FormHint></FormLabel>
                <FormInput
                  type="text"
                  value={payerName}
                  onChange={e => setPayerName(e.target.value)}
                  placeholder={recipientLine}
                  maxLength={80}
                />
              </FormField>
              <FormField>
                <FormLabel>{t('public.payerMemo', '메모')} <FormHint>({t('public.optional', '선택')})</FormHint></FormLabel>
                <FormTextarea
                  value={payerMemo}
                  onChange={e => setPayerMemo(e.target.value)}
                  rows={3}
                  maxLength={200}
                  placeholder={t('public.memoPlaceholder', '예: 우리은행에서 송금했습니다.')}
                />
              </FormField>
            </ModalBody>
            <ModalFoot>
              <ModalCancelBtn type="button" onClick={() => setNotifyOpen(false)}>{t('common.cancel', '취소')}</ModalCancelBtn>
              <ModalSendBtn type="button" disabled={submitting} onClick={sendNotify}>
                {submitting ? t('public.sending', '전송 중...') : t('public.send', '알림 보내기')}
              </ModalSendBtn>
            </ModalFoot>
          </ModalBox>
        </ModalBackdrop>
      )}

      {targetable.length > 0 && !notifyOpen && (
        // 분할의 경우 카드 안에 회차별 버튼이 있으므로 페이지 하단에는 노출 X
        null
      )}

      {/* 증빙 신청 모달 */}
      {receiptOpen && (
        <ModalBackdrop onClick={() => setReceiptOpen(false)}>
          <ModalBox role="dialog" aria-modal="true" aria-labelledby="receipt-title" onClick={e => e.stopPropagation()}>
            <ModalHead>
              <ModalTitle id="receipt-title">{t('public.receipt.modalTitle', '증빙 발행 신청')}</ModalTitle>
              <ModalClose type="button" onClick={() => setReceiptOpen(false)} aria-label={t('common.close', '닫기') as string}>×</ModalClose>
            </ModalHead>
            <ModalBody>
              {rcMode === 'confirm' ? (
                <RcRegisteredBanner>{t('public.receipt.registeredNotice', '고객님 정보로 발행됩니다 — 아래는 고객정보에 등록된 내용이에요. 확인 후 신청하시면 되고, 다르면 수정할 수 있어요.')}</RcRegisteredBanner>
              ) : (
                <ModalLine $muted>{t('public.receipt.modalDesc', '발행 유형을 선택하고 정보를 정확히 입력해주세요. 입력하신 정보 그대로 발행됩니다.')}</ModalLine>
              )}
              <RcAmountBox>
                <span>{t('public.receipt.requestAmount', '신청 금액')}</span>
                <strong>{formatMoney(invoice.grand_total, invoice.currency)} <em>({taxTag})</em></strong>
              </RcAmountBox>
              {/* 분할 + 사업자 — 세금계산서를 회차마다 받을지, 완납 뒤 한 번에 받을지(희망). 발행자가 확정한다. */}
              {rcBizType === 'business' && invoice.receipt?.timing && (
                <PublicReceiptTimingChoice timing={invoice.receipt.timing} value={rcTimingTouched ? rcTiming : invoice.receipt.timing.mode}
                  onChange={(m) => { setRcTiming(m); setRcTimingTouched(true); }} />
              )}
              {rcBizType === 'business' && invoice.receipt?.issue?.mode && (
                <PublicReceiptIssueChoice fmt={formatMoney} issue={invoice.receipt.issue} value={rcIssueMode} onChange={setRcIssueMode}
                  installments={invoice.installments} currency={invoice.currency} />
              )}
              {rcMode === 'confirm' ? (
                <>
                  <RcSummary>
                    <RcSumRow><dt>{t('public.receipt.typeRow', '발행 유형')}</dt>
                      <dd>{rcBizType === 'business' ? t('public.receipt.typeBusiness', '사업자 · 세금계산서') : t('public.receipt.typeIndividual', '개인 · 현금영수증')}</dd></RcSumRow>
                    {rcBizType === 'business' ? (
                      <>
                        <RcSumRow><dt>{t('public.receipt.bizName', '상호 (사업자명)')}</dt><dd>{rcForm.biz_name || '—'}</dd></RcSumRow>
                        <RcSumRow><dt>{t('public.receipt.bizTaxId', '사업자등록번호')}</dt><dd>{rcForm.biz_tax_id || '—'}</dd></RcSumRow>
                        <RcSumRow><dt>{t('public.receipt.bizCeo', '대표자')}</dt><dd>{rcForm.biz_ceo || '—'}</dd></RcSumRow>
                        <RcSumRow><dt>{t('public.receipt.bizCategory', '업태')} · {t('public.receipt.bizItem', '종목')}</dt><dd>{[rcForm.biz_category, rcForm.biz_item].filter(Boolean).join(' · ') || '—'}</dd></RcSumRow>
                        <RcSumRow><dt>{t('public.receipt.bizAddress', '사업장 주소')}</dt><dd>{rcForm.biz_address || '—'}</dd></RcSumRow>
                        <RcSumRow><dt>{t('public.receipt.taxEmail', '세금계산서 수취 이메일')}</dt><dd>{rcForm.tax_email || '—'}</dd></RcSumRow>
                      </>
                    ) : (
                      <>
                        <RcSumRow><dt>{t('public.receipt.crPurpose', '발급 용도')}</dt><dd>{rcForm.cr_purpose === 'expense_proof' ? t('public.receipt.crExpense', '지출증빙') : t('public.receipt.crIncome', '소득공제')}</dd></RcSumRow>
                        <RcSumRow><dt>{rcForm.cr_purpose === 'expense_proof' ? t('public.receipt.crIdBiz', '사업자번호') : t('public.receipt.crIdPhone', '휴대폰번호')}</dt><dd>{rcForm.cr_identifier || '—'}</dd></RcSumRow>
                      </>
                    )}
                    <RcSumRow><dt>{t('public.receipt.contactName', '담당자명')}</dt><dd>{[rcForm.requested_by_name, rcForm.contact_phone].filter(Boolean).join(' · ') || '—'}</dd></RcSumRow>
                  </RcSummary>
                  <RcEditToggle type="button" aria-expanded={false} onClick={() => setRcMode('edit')}>{t('public.receipt.editInfo', '정보 수정')}</RcEditToggle>
                </>
              ) : (
              <>
              {rcCanConfirm && (
                <RcEditToggle type="button" onClick={openReceipt}>{t('public.receipt.editCancel', '← 확인 화면으로 돌아가기')}</RcEditToggle>
              )}
              <RcToggleRow>
                <RcToggleBtn type="button" $active={rcBizType === 'business'} onClick={() => setRcBizType('business')}>
                  {t('public.receipt.typeBusiness', '사업자 · 세금계산서')}
                </RcToggleBtn>
                <RcToggleBtn type="button" $active={rcBizType === 'individual'} onClick={() => setRcBizType('individual')}>
                  {t('public.receipt.typeIndividual', '개인 · 현금영수증')}
                </RcToggleBtn>
              </RcToggleRow>

              {rcBizType === 'business' ? (
                <>
                  <FormField>
                    <FormLabel>{t('public.receipt.bizTaxId', '사업자등록번호')}</FormLabel>
                    <FormInput type="text" inputMode="numeric" value={rcForm.biz_tax_id} maxLength={12}
                      onChange={e => setRcForm(f => ({ ...f, biz_tax_id: e.target.value }))} placeholder="123-45-67890" />
                  </FormField>
                  <FormField>
                    <FormLabel>{t('public.receipt.bizName', '상호 (사업자명)')}</FormLabel>
                    <FormInput type="text" value={rcForm.biz_name} maxLength={200}
                      onChange={e => setRcForm(f => ({ ...f, biz_name: e.target.value }))} />
                  </FormField>
                  <FormField>
                    <FormLabel>{t('public.receipt.bizCeo', '대표자')} <FormHint>({t('public.optional', '선택')})</FormHint></FormLabel>
                    <FormInput type="text" value={rcForm.biz_ceo} maxLength={100}
                      onChange={e => setRcForm(f => ({ ...f, biz_ceo: e.target.value }))} />
                  </FormField>
                  <RcTwoCol>
                    <FormField>
                      <FormLabel>{t('public.receipt.bizCategory', '업태')} <FormHint>({t('public.optional', '선택')})</FormHint></FormLabel>
                      <FormInput type="text" value={rcForm.biz_category} maxLength={100}
                        onChange={e => setRcForm(f => ({ ...f, biz_category: e.target.value }))} />
                    </FormField>
                    <FormField>
                      <FormLabel>{t('public.receipt.bizItem', '종목')} <FormHint>({t('public.optional', '선택')})</FormHint></FormLabel>
                      <FormInput type="text" value={rcForm.biz_item} maxLength={100}
                        onChange={e => setRcForm(f => ({ ...f, biz_item: e.target.value }))} />
                    </FormField>
                  </RcTwoCol>
                  <FormField>
                    <FormLabel>{t('public.receipt.bizAddress', '사업장 주소')} <FormHint>({t('public.optional', '선택')})</FormHint></FormLabel>
                    <FormInput type="text" value={rcForm.biz_address} maxLength={500}
                      onChange={e => setRcForm(f => ({ ...f, biz_address: e.target.value }))} />
                  </FormField>
                  <FormField>
                    <FormLabel>{t('public.receipt.taxEmail', '세금계산서 수취 이메일')} <FormHint>({t('public.optional', '선택')})</FormHint></FormLabel>
                    <FormInput type="email" value={rcForm.tax_email} maxLength={200}
                      onChange={e => setRcForm(f => ({ ...f, tax_email: e.target.value }))} placeholder="tax@company.com" />
                  </FormField>
                </>
              ) : (
                <>
                  <FormField>
                    <FormLabel>{t('public.receipt.crPurpose', '발급 용도')}</FormLabel>
                    <RcToggleRow>
                      <RcToggleBtn type="button" $active={rcForm.cr_purpose === 'income_deduction'} onClick={() => setRcForm(f => ({ ...f, cr_purpose: 'income_deduction' }))}>
                        {t('public.receipt.crIncome', '소득공제')}
                      </RcToggleBtn>
                      <RcToggleBtn type="button" $active={rcForm.cr_purpose === 'expense_proof'} onClick={() => setRcForm(f => ({ ...f, cr_purpose: 'expense_proof' }))}>
                        {t('public.receipt.crExpense', '지출증빙')}
                      </RcToggleBtn>
                    </RcToggleRow>
                  </FormField>
                  <FormField>
                    <FormLabel>{rcForm.cr_purpose === 'expense_proof' ? t('public.receipt.crIdBiz', '사업자번호') : t('public.receipt.crIdPhone', '휴대폰번호')}</FormLabel>
                    <FormInput type="text" inputMode="numeric" value={rcForm.cr_identifier} maxLength={20}
                      onChange={e => setRcForm(f => ({ ...f, cr_identifier: e.target.value }))}
                      placeholder={rcForm.cr_purpose === 'expense_proof' ? '123-45-67890' : '010-1234-5678'} />
                  </FormField>
                </>
              )}

              <RcTwoCol>
                <FormField>
                  <FormLabel>{t('public.receipt.contactName', '담당자명')} <FormHint>({t('public.optional', '선택')})</FormHint></FormLabel>
                  <FormInput type="text" value={rcForm.requested_by_name} maxLength={80}
                    onChange={e => setRcForm(f => ({ ...f, requested_by_name: e.target.value }))} />
                </FormField>
                <FormField>
                  <FormLabel>{t('public.receipt.contactPhone', '담당자 연락처')} <FormHint>({t('public.optional', '선택')})</FormHint></FormLabel>
                  <FormInput type="tel" inputMode="tel" value={rcForm.contact_phone} maxLength={40}
                    onChange={e => setRcForm(f => ({ ...f, contact_phone: e.target.value }))} placeholder="010-1234-5678" />
                </FormField>
              </RcTwoCol>
              <RcSaveHint>{t('public.receipt.willSaveNotice', '입력하신 정보는 고객정보에 저장되어 다음 발행 때 자동으로 채워져요.')}</RcSaveHint>
              </>
              )}

              {rcErr && <RcErr>{rcErr}</RcErr>}
            </ModalBody>
            <ModalFoot>
              <ModalCancelBtn type="button" onClick={() => setReceiptOpen(false)}>{t('common.cancel', '취소') as string}</ModalCancelBtn>
              <ModalSendBtn type="button" disabled={rcSubmitting} onClick={submitReceipt}>
                {rcSubmitting ? (t('public.sending', '전송 중...') as string) : (t('public.receipt.submit', '신청하기') as string)}
              </ModalSendBtn>
            </ModalFoot>
          </ModalBox>
        </ModalBackdrop>
      )}
    </Page>
  );
};

export default PublicInvoicePage;

// ─── styled ───
const Page = styled.div`
  min-height: 100vh; background: #F8FAFC; padding: 0 0 40px 0;
  @media print { background: #FFF; padding: 0; }
`;
const Frame = styled.div`
  max-width: 720px; margin: 32px auto; display: flex; flex-direction: column; gap: 16px;
  padding: 0 16px;
  @media (max-width: 640px) { margin: 16px auto; gap: 12px; }
  @media print { max-width: 100%; margin: 0; padding: 0; }
`;
const Header = styled.header`
  text-align: center; padding: 8px 0 4px;
`;
const Title = styled.h1`
  font-size: 1.375rem; font-weight: 700; color: #0F172A; margin: 0 0 6px 0; letter-spacing: -0.3px;
`;
const Meta = styled.div`
  font-size: 0.8125rem; color: #64748B;
`;
const Arrow = styled.span`color: #CBD5E1; margin: 0 6px;`;
const Card = styled.div`
  background: #FFF; border: 1px solid #E2E8F0; border-radius: 12px; padding: 24px;
  display: flex; flex-direction: column; gap: 8px;
  @media (max-width: 640px) { padding: 18px 16px; }
`;
const CardTitle = styled.h2`
  font-size: 1.125rem; font-weight: 700; color: #0F172A; margin: 0;
`;
const CardNumber = styled.div`
  font-size: 0.75rem; color: #64748B; font-family: ui-monospace, monospace;
`;
const Total = styled.div`
  font-size: 2rem; font-weight: 700; color: #0F172A; margin-top: 8px; letter-spacing: -0.5px;
  font-variant-numeric: tabular-nums;
`;
const TaxBreakdown = styled.div`
  font-size: 0.8125rem; color: #64748B; font-variant-numeric: tabular-nums; overflow-wrap: anywhere;
`;
const DueRow = styled.div`
  font-size: 0.8125rem; color: #64748B;
`;
const InstallList = styled.div`
  display: flex; flex-direction: column; margin-top: 12px;
  border-top: 1px solid #F1F5F9;
`;
const InstallRow = styled.div<{ $paid: boolean; $canceled: boolean }>`
  display: flex; align-items: center; justify-content: space-between;
  gap: 16px; padding: 14px 0; border-bottom: 1px solid #F1F5F9;
  &:last-child { border-bottom: none; }
  opacity: ${p => p.$canceled ? 0.5 : 1};
  text-decoration: ${p => p.$canceled ? 'line-through' : 'none'};
  background: ${p => p.$paid ? '#F0FDF4' : 'transparent'};
  padding-left: ${p => p.$paid ? '12px' : '0'};
  border-radius: ${p => p.$paid ? '8px' : '0'};
  margin-bottom: ${p => p.$paid ? '4px' : '0'};
  @media (max-width: 640px) {
    flex-direction: column; align-items: flex-start; gap: 6px;
    padding: 12px 0;
  }
`;
const InstallLeft = styled.div`display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1;`;
const InstallLabel = styled.div`font-size: 0.875rem; font-weight: 600; color: #0F172A;`;
const InstallSub = styled.div`font-size: 0.75rem; color: #64748B;`;
const InstallRight = styled.div`
  display: flex; flex-direction: column; gap: 4px; align-items: flex-end;
  @media (max-width: 640px) { align-items: flex-start; width: 100%; }
`;
const InstallAmt = styled.div<{ $paid: boolean }>`
  font-size: 1rem; font-weight: 700; color: ${p => p.$paid ? '#15803D' : '#0F172A'};
  font-variant-numeric: tabular-nums;
`;
const InstallStatus = styled.div<{ $paid: boolean; $notified: boolean; $canceled: boolean }>`
  font-size: 0.6875rem; font-weight: 600;
  color: ${p => p.$paid ? '#15803D' : p.$canceled ? '#94A3B8' : p.$notified ? '#B45309' : '#64748B'};
`;
const NotifyBtnSm = styled.button`
  display: inline-flex; align-items: center; min-height: 36px;
  padding: 6px 12px; font-size: 0.6875rem; font-weight: 600;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 6px; color: #0F766E; cursor: pointer;
  &:hover:not(:disabled) { background: #F0FDFA; border-color: #14B8A6; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
// 카드결제 버튼 — Stripe 브랜드 보라(#635BFF)
const BtnRow = styled.div`display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end;`;
const CardPayBtnSm = styled.button`
  display: inline-flex; align-items: center; min-height: 36px;
  padding: 6px 12px; font-size: 0.6875rem; font-weight: 700;
  background: #635BFF; border: none; border-radius: 6px; color: #fff; cursor: pointer;
  &:hover:not(:disabled) { background: #524DE0; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
// 외부 카드 결제 링크 버튼 — 다른 결제창(대행사)으로 나가므로 새 창 링크(<a>). Stripe 보라와 구별되는 Primary 톤.
const LinkPayBtnSm = styled.a`
  display: inline-flex; align-items: center; min-height: 36px;
  padding: 6px 12px; font-size: 0.6875rem; font-weight: 700; text-decoration: none;
  background: #14B8A6; border-radius: 6px; color: #fff;
  &:hover { background: #0D9488; }
`;
const LinkPayBtn = styled.a`
  display: inline-flex; align-items: center; justify-content: center; min-height: 46px; box-sizing: border-box;
  padding: 0 20px; font-size: 0.875rem; font-weight: 700; text-decoration: none;
  background: #14B8A6; border-radius: 10px; color: #fff; width: 100%;
  &:hover { background: #0D9488; }
`;
const PayeeText = styled.div`font-size: 0.75rem; color: #334155; text-align: center; line-height: 1.5;`;
const PayeeMuted = styled.span`color: #64748B;`;
const CardPayBtn = styled.button`
  display: inline-flex; align-items: center; justify-content: center; min-height: 46px;
  padding: 0 20px; font-size: 0.875rem; font-weight: 700;
  background: #635BFF; border: none; border-radius: 10px; color: #fff; cursor: pointer; width: 100%;
  &:hover:not(:disabled) { background: #524DE0; }
  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;
const Section = styled.section`
  background: #FFF; border: 1px solid #E2E8F0; border-radius: 12px; padding: 18px 20px;
  display: flex; flex-direction: column; gap: 8px;
`;
const SectionTitle = styled.h3`font-size: 0.8125rem; font-weight: 700; color: #0F172A; margin: 0;`;
const SectionDesc = styled.div`font-size: 0.75rem; color: #64748B;`;
const BankCard = styled.div`
  display: flex; flex-direction: column; gap: 8px;
  background: #F8FAFC; border-radius: 8px; padding: 14px 16px; margin-top: 4px;
`;
const BankRow = styled.div`display: flex; gap: 16px; align-items: center;`;
const BankDivider = styled.div`height: 1px; background: #E2E8F0; margin: 4px 0;`;
const BankLabel = styled.div`font-size: 0.75rem; color: #64748B; width: 80px; flex-shrink: 0;`;
const BankValue = styled.div`font-size: 0.875rem; color: #0F172A; font-weight: 500;`;
const BankValueRow = styled.div`display: flex; gap: 8px; align-items: center; flex: 1;`;
const BankValueMono = styled.div`
  font-size: 0.875rem; color: #0F172A; font-weight: 600;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-variant-numeric: tabular-nums;
`;
const CopyBtn = styled.button`
  display: inline-flex; align-items: center; min-height: 36px;
  padding: 6px 12px; font-size: 0.6875rem; font-weight: 600; color: #0F766E;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 6px; cursor: pointer;
  &:hover { background: #F0FDFA; border-color: #14B8A6; }
`;
const PayerGuideFree = styled(SectionDesc)`margin-top: 6px;`;
const PayerGuideRow = styled.div`
  display: flex; gap: 8px; align-items: center;
  background: #F0FDFA; border: 1px dashed #5EEAD4; border-radius: 8px; padding: 12px 14px; margin-top: 4px;
`;
const PayerGuideMono = styled.div`
  flex: 1; font-size: 0.875rem; color: #0F766E; font-weight: 600;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
`;
const Memo = styled.div`
  font-size: 0.8125rem; color: #475569; line-height: 1.6; white-space: pre-wrap;
`;
const NotifyArea = styled.div`
  display: flex; flex-direction: column; gap: 6px; align-items: stretch; margin-top: 4px;
`;
const NotifyBtn = styled.button`
  width: 100%; min-height: 44px; padding: 14px 20px; font-size: 0.875rem; font-weight: 700;
  background: #0D9488; color: #FFF; border: none; border-radius: 10px; cursor: pointer;
  transition: background 0.15s;
  &:hover { background: #0F766E; }
`;
const NotifyHint = styled.div`font-size: 0.6875rem; color: #64748B; text-align: center;`;
const NotifyDoneBox = styled.div`
  display: flex; gap: 12px; align-items: center;
  background: #FFFBEB; border: 1px solid #FCD34D; border-radius: 10px; padding: 14px 18px;
`;
const DoneIcon = styled.div`
  font-size: 1.125rem; font-weight: 700; color: #B45309;
`;
const NotifyDoneText = styled.div`display: flex; flex-direction: column; gap: 2px;`;
// #77 — 발행 파일 다운로드 (공개 페이지, 외부 고객용 — 터치 타겟 44px)
const AttachList = styled.ul`list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px;
  li { display: flex; align-items: center; gap: 8px; min-width: 0; }
`;
const AttachLink = styled.a`
  flex: 1;
  display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 12px; min-width: 0;
  border: 1px solid #E2E8F0; border-radius: 8px; text-decoration: none; color: #0F172A; background: #fff;
  &:hover { border-color: #14B8A6; background: #F0FDFA; }
`;
const AttachKind = styled.span`flex-shrink: 0; font-size: 0.6875rem; font-weight: 700; color: #0F766E; background: #F0FDFA; border-radius: 4px; padding: 2px 6px;`;
const AttachName = styled.span`font-size: 0.8125rem; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const ReceiptDownloadBtn = styled.a`
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  margin-top: 10px; min-height: 44px; padding: 0 18px;
  font-size: 0.8125rem; font-weight: 600; text-decoration: none;
  color: #0F766E; background: #F0FDFA; border: 1px solid #99F6E4; border-radius: 8px;
  transition: background 0.15s, border-color 0.15s;
  &:hover { background: #CCFBF1; border-color: #14B8A6; }
`;
const NotifyDoneTitle = styled.div`font-size: 0.875rem; font-weight: 600; color: #92400E;`;
const NotifyDoneSub = styled.div`font-size: 0.75rem; color: #78716C;`;
const PaidBanner = styled.div`
  display: flex; gap: 10px; align-items: center;
  background: #F0FDF4; border: 1px solid #86EFAC; border-radius: 10px; padding: 14px 18px;
  font-size: 0.875rem; font-weight: 600; color: #15803D;
  & ${DoneIcon} { color: #15803D; }
`;
const Footer = styled.footer`
  margin-top: 8px; padding-top: 12px;
  text-align: center;
`;
const FooterText = styled.div`font-size: 0.6875rem; color: #94A3B8;`;
const FooterContact = styled.a`
  display: inline-block; margin-top: 8px; font-size: 0.75rem; font-weight: 600;
  color: #0D9488; text-decoration: none;
  &:hover { text-decoration: underline; }
`;

const Center = styled.div`
  min-height: 60vh; display: flex; align-items: center; justify-content: center;
  color: #64748B; font-size: 0.875rem;
`;

// 모달
const ModalBackdrop = styled.div`
  position: fixed; inset: 0; background: rgba(15,23,42,0.5);
  display: flex; align-items: center; justify-content: center; padding: 16px; z-index: 100;
`;
const ModalBox = styled.div`
  background: #FFF; border-radius: 12px; width: 100%; max-width: 460px;
  display: flex; flex-direction: column; max-height: 90vh;
  box-shadow: 0 20px 60px rgba(15,23,42,0.25);
`;
const ModalHead = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 16px 20px; border-bottom: 1px solid #E2E8F0;
`;
const ModalTitle = styled.h3`font-size: 0.9375rem; font-weight: 700; color: #0F172A; margin: 0;`;
const ModalClose = styled.button`
  display: inline-flex; align-items: center; justify-content: center; min-width: 36px; min-height: 36px;
  background: none; border: none; font-size: 1.375rem; line-height: 1; color: #94A3B8; cursor: pointer; padding: 0 4px;
  &:hover { color: #475569; }
`;
const ModalBody = styled.div`
  padding: 18px 20px; display: flex; flex-direction: column; gap: 14px; overflow-y: auto;
`;
const ModalLine = styled.div<{ $muted?: boolean }>`
  font-size: 0.8125rem; color: ${p => p.$muted ? '#64748B' : '#0F172A'};
`;
const FormField = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const FormLabel = styled.label`font-size: 0.75rem; font-weight: 600; color: #475569;`;
const FormHint = styled.span`font-weight: 400; color: #94A3B8;`;
const FormInput = styled.input`
  padding: 9px 12px; font-size: 0.8125rem; color: #0F172A;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 8px;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
`;
const FormTextarea = styled.textarea`
  padding: 9px 12px; font-size: 0.8125rem; color: #0F172A; font-family: inherit;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 8px; resize: vertical;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
`;
const ModalFoot = styled.div`
  display: flex; gap: 8px; justify-content: flex-end; padding: 14px 20px;
  border-top: 1px solid #E2E8F0;
`;
const ModalCancelBtn = styled.button`
  display: inline-flex; align-items: center; min-height: 44px;
  padding: 9px 16px; font-size: 0.8125rem; font-weight: 600; color: #334155;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 8px; cursor: pointer;
  &:hover { background: #F8FAFC; border-color: #CBD5E1; }
`;
const ModalSendBtn = styled.button`
  display: inline-flex; align-items: center; min-height: 44px;
  padding: 9px 16px; font-size: 0.8125rem; font-weight: 600; color: #FFF;
  background: #0D9488; border: none; border-radius: 8px; cursor: pointer;
  &:hover:not(:disabled) { background: #0F766E; }
  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;

// ─── 증빙 신청 모달 — 사업자/개인 토글 + 레이아웃 ───
const RcAmountBox = styled.div`
  display: flex; align-items: center; justify-content: space-between;
  padding: 12px 14px; margin-bottom: 4px;
  background: #F0FDFA; border: 1px solid #99F6E4; border-radius: 10px;
  span { font-size: 0.8125rem; font-weight: 600; color: #0F766E; }
  strong { font-size: 1rem; font-weight: 700; color: #0F172A; }
  em { font-size: 0.75rem; font-weight: 500; color: #64748B; font-style: normal; }
`;
const RcRegisteredBanner = styled.div`
  padding: 10px 14px; margin-bottom: 4px;
  background: #F0FDFA; border: 1px solid #99F6E4; border-radius: 10px;
  font-size: 0.8125rem; font-weight: 500; line-height: 1.5; color: #0F766E;
`;
const RcSaveHint = styled.div`
  font-size: 0.75rem; color: #64748B; line-height: 1.5; margin-top: 8px; text-align: center;
`;
const RcSummary = styled.dl`
  display: flex; flex-direction: column; gap: 0; margin: 0;
  border: 1px solid #E2E8F0; border-radius: 12px; overflow: hidden; background: #FFFFFF;
`;
const RcSumRow = styled.div`
  display: flex; gap: 12px; padding: 11px 14px;
  &:not(:last-child) { border-bottom: 1px solid #F1F5F9; }
  dt { flex: 0 0 104px; font-size: 0.8125rem; font-weight: 500; color: #64748B; margin: 0; }
  dd { flex: 1; min-width: 0; font-size: 0.8125rem; font-weight: 600; color: #0F172A; margin: 0; word-break: break-all; }
`;
const RcEditToggle = styled.button`
  align-self: flex-start; margin-top: 2px;
  background: transparent; border: none; padding: 6px 2px;
  font-size: 0.8125rem; font-weight: 600; color: #0F766E; cursor: pointer;
  &:hover { color: #0D9488; text-decoration: underline; }
  &:focus-visible { outline: 2px solid rgba(15,118,110,0.35); outline-offset: 2px; border-radius: 4px; }
`;
const RcTwoCol = styled.div`display: grid; grid-template-columns: 1fr 1fr; gap: 10px;`;
const RcErr = styled.div`
  margin-top: 4px; padding: 9px 12px; font-size: 0.75rem; font-weight: 500;
  color: #B91C1C; background: #FEF2F2; border: 1px solid #FECACA; border-radius: 8px;
`;

// 카드 결제 «대금 받는 곳» 한 줄 — 설정에 넣은 값(서버 card_payees). 값이 없으면 그리지 않는다(이름을 지어내지 않는다).
function PayeeLine({ payee, label }: { payee?: CardPayee | null; label?: string }) {
  const { t } = useTranslation('qbill');
  if (!payee || (!payee.name && !payee.reg_no)) return null;
  return (
    <PayeeText data-testid="public-card-payee">
      <PayeeMuted>{label || t('public.payee.label', '대금 받는 곳')}: </PayeeMuted>
      {payee.name}
      {payee.reg_no && <PayeeMuted> · {t('public.payee.regNo', '등록번호')} {payee.reg_no}</PayeeMuted>}
    </PayeeText>
  );
}
