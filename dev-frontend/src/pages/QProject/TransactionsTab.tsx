// 프로젝트 거래 통합 뷰 (Phase D3)
// 계약/견적/SOW posts + invoices + installments + tax invoices 한 번에
import { HolidaySend } from '../QBill/autoMail/ui';
import { useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { openPreviewWindow } from '../../utils/openPreviewWindow';
import { isEnterAction } from '../../utils/imeKey';
import { formatDay } from '../../utils/dateFormat';
import { TaxRateInput, TaxFormula } from '../QBill/TaxFields';
import { splitTax, type TaxMode } from '../../utils/taxCalc';
import { actsAsPlatformAdmin } from '../../utils/platformRole';

interface Signer {
  id: number; signer_email: string; signer_name: string | null;
  status: string; signed_at: string | null; rejected_at: string | null;
}
interface PostRow {
  id: number; title: string; category: string; status: string;
  created_at: string; shared_at: string | null; share_token: string | null;
  signatures: Signer[];
}
interface Installment {
  id: number; installment_no: number; label: string; percent: number;
  amount: number; due_date: string | null; status: string;
  paid_at: string | null; tax_invoice_no: string | null; tax_invoice_at: string | null;
  notify_paid_at: string | null;
}
interface InvoiceRow {
  id: number; invoice_number: string; title: string; status: string;
  installment_mode: 'single' | 'split';
  grand_total: number; paid_amount: number; currency: string;
  issued_at: string | null; due_date: string | null; sent_at: string | null;
  paid_at: string | null; notify_paid_at: string | null;
  source_post_id: number | null;
  client: { id: number; display_name?: string; biz_name?: string; company_name?: string; is_business: boolean } | null;
  installments: Installment[];
}
interface Stage {
  id: number;
  order: number;
  kind: 'quote' | 'proposal' | 'contract' | 'invoice' | 'tax_invoice' | 'custom';
  label: string;
  status: 'pending' | 'active' | 'completed' | 'skipped';
  linked_entity_type: string | null;
  linked_entity_id: number | null;
  metadata: { recurring?: boolean } | null;
  is_template_seeded: boolean;
}
interface NextAction {
  stage_id: number;
  stage_kind: string;
  stage_label: string;
  status: string;
  action_kind: 'create_post' | 'publish_post' | 'request_signature' | 'wait_signature' | 'review_signature'
            | 'create_invoice' | 'send_invoice' | 'mark_paid' | 'wait_payment' | 'mark_tax_invoice'
            | 'wait_or_proceed' | 'custom';
  label: string;
  hint: string | null;
  link: string | null;
}
interface SubscriptionInfo {
  monthly_fee: number;
  billing_day: number | null;
  auto_enabled: boolean;
  mode?: 'auto' | 'draft_review';
  last_billed_at: string | null;
  next_due_at: string | null;
  /** 자동 발행인데 그날이 공휴일이라 실제로 나가는 시각(공휴일이 아니면 null) */
  holiday_send_at?: string | null;
  currency: string;
  // 세금 (2026-10-24) — 엔진과 같은 값: 세율(분수)·기준·한 달 청구 금액 나눔
  vat_rate?: number; tax_mode?: TaxMode; charge?: { subtotal: number; tax: number; total: number };
}
interface BillingConfig {
  billing_type: string;
  monthly_fee: number;
  billing_day: number;
  auto_enabled: boolean;
  mode: 'auto' | 'draft_review';
  currency: string;
  vat_rate?: number; tax_mode?: TaxMode; charge?: { subtotal: number; tax: number; total: number };
  tax_enabled?: boolean;
  tax_label?: string | null;
}
interface TransactionsResponse {
  project: { id: number; name: string; status: string };
  subscription?: SubscriptionInfo | null;
  billingConfig?: BillingConfig | null;
  stages: Stage[];
  next_action: NextAction | null;
  summary: {
    contracts_count: number;
    invoices_count: number;
    total_invoiced: number;
    total_paid: number;
    total_unpaid: number;
    overdue_count: number;
    tax_pending: number;
    currency: string;
  };
  posts: PostRow[];
  invoices: InvoiceRow[];
}

function formatMoney(n: number, currency: string = 'KRW'): string {
  if (currency === 'KRW') return Number(n).toLocaleString('ko-KR') + '원';
  if (currency === 'USD') return '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${currency} ${Number(n).toLocaleString()}`;
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return formatDay(iso, { year: 'always' });
}

interface Props { projectId: number; }

const TransactionsTab: React.FC<Props> = ({ projectId }) => {
  const { t } = useTranslation('qproject');
  const { t: tBill } = useTranslation('qbill');
  const navigate = useNavigate();
  const { user } = useAuth();
  const isClient = user?.business_role === 'client';
  const isOwner = user?.business_role === 'owner' || actsAsPlatformAdmin(user);
  const [data, setData] = useState<TransactionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  // 단계 보드 편집 모드
  const [editing, setEditing] = useState(false);
  const [labelDrafts, setLabelDrafts] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [addingNew, setAddingNew] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Stage | null>(null);

  // 정기청구 설정 편집 (owner 전용)
  const [billOpen, setBillOpen] = useState(false);
  const [billSaving, setBillSaving] = useState(false);
  const [billNote, setBillNote] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const [billDraft, setBillDraft] = useState<{ enabled: boolean; fee: string; day: string; mode: 'auto' | 'draft_review'; vat: number; taxMode: TaxMode }>({ enabled: false, fee: '', day: '1', mode: 'draft_review', vat: 0.1, taxMode: 'exclusive' });
  const openBillEdit = (cfg: BillingConfig) => {
    setBillDraft({ enabled: cfg.auto_enabled, fee: String(cfg.monthly_fee || ''), day: String(cfg.billing_day || 1), mode: cfg.mode || 'draft_review',
      vat: Number(cfg.vat_rate ?? 0.1), taxMode: cfg.tax_mode === 'inclusive' ? 'inclusive' : 'exclusive' });
    setBillNote(null);
    setBillOpen(true);
  };
  const saveBilling = async () => {
    if (billSaving) return;
    const feeNum = Number(billDraft.fee);
    const dayNum = parseInt(billDraft.day, 10);
    if (billDraft.enabled && (!Number.isFinite(feeNum) || feeNum <= 0)) { setBillNote({ tone: 'warn', text: t('tx.sub.edit.feeInvalid', { defaultValue: '월 청구액을 올바르게 입력하세요' }) as string }); return; }
    if (billDraft.enabled && (!(dayNum >= 1 && dayNum <= 28))) { setBillNote({ tone: 'warn', text: t('tx.sub.edit.dayInvalid', { defaultValue: '청구일은 1~28 사이로 입력하세요' }) as string }); return; }
    setBillSaving(true); setBillNote(null);
    try {
      const body: Record<string, unknown> = {
        auto_invoice_enabled: billDraft.enabled,
        auto_invoice_mode: billDraft.mode,
      };
      if (billDraft.enabled) {
        body.billing_type = 'subscription'; body.monthly_fee = feeNum; body.invoice_billing_day = dayNum;
        body.monthly_vat_rate = billDraft.vat; body.monthly_tax_mode = billDraft.taxMode;   // 세율(분수)·기준 — 저장 시점 값으로 고정
      }
      const r = await apiFetch(`/api/projects/${projectId}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      if (!r.ok) throw new Error(String(r.status));
      await reloadStages();
      setBillOpen(false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      setBillNote({ tone: 'warn', text: msg.includes('403') ? (t('tx.sub.edit.ownerOnly', { defaultValue: '정기청구 설정은 워크스페이스 소유자만 변경할 수 있어요' }) as string) : (t('tx.sub.edit.failed', { defaultValue: '저장에 실패했어요. 잠시 후 다시 시도해 주세요' }) as string) });
    } finally {
      setBillSaving(false);
    }
  };

  const reloadStages = async () => {
    const r = await apiFetch(`/api/projects/${projectId}/transactions`);
    const j = await r.json();
    if (j.success) setData(j.data);
  };

  const saveLabel = async (stageId: number, label: string) => {
    if (!label.trim()) return;
    setSavingId(stageId);
    try {
      const r = await apiFetch(`/api/projects/${projectId}/stages/${stageId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: label.trim() }),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.message || 'save_failed');
      await reloadStages();
    } catch (e) { setErr((e as Error).message); }
    finally { setSavingId(null); }
  };

  const moveStage = async (stageId: number, direction: 'up' | 'down') => {
    setSavingId(stageId);
    try {
      const r = await apiFetch(`/api/projects/${projectId}/stages/${stageId}/move`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ direction }),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.message || 'move_failed');
      await reloadStages();
    } catch (e) { setErr((e as Error).message); }
    finally { setSavingId(null); }
  };

  const addCustomStage = async () => {
    if (!newLabel.trim()) { setAddingNew(false); return; }
    try {
      const r = await apiFetch(`/api/projects/${projectId}/stages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'custom', label: newLabel.trim() }),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.message || 'add_failed');
      setAddingNew(false); setNewLabel('');
      await reloadStages();
    } catch (e) { setErr((e as Error).message); }
  };

  const deleteStage = async () => {
    if (!deleteTarget) return;
    try {
      const r = await apiFetch(`/api/projects/${projectId}/stages/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.message || 'delete_failed');
      setDeleteTarget(null);
      await reloadStages();
    } catch (e) { setErr((e as Error).message); setDeleteTarget(null); }
  };

  // ① 단계 수동 상태 변경 — 모든 단계(템플릿 포함). 외부 체결 계약 등 PlanQ 밖 진행을 직접 반영.
  //   백엔드가 manual_locked 로 잠가 자동 엔진이 덮어쓰지 않음. pending 으로 되돌리면 자동 진행 재개.
  const setStageStatus = async (stage: Stage, status: 'completed' | 'skipped' | 'pending') => {
    if (isClient || savingId === stage.id) return;
    setSavingId(stage.id);
    try {
      const r = await apiFetch(`/api/projects/${projectId}/stages/${stage.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.message || 'toggle_failed');
      await reloadStages();
    } catch (e) { setErr((e as Error).message); }
    finally { setSavingId(null); }
  };

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    setLoading(true);
    apiFetch(`/api/projects/${projectId}/transactions`)
      .then(r => r.json())
      .then(j => {
        if (cancelled) return;
        if (!j.success) throw new Error(j.message || 'load_failed');
        setData(j.data);
        setErr(null);
      })
      .catch(e => { if (!cancelled) setErr((e as Error).message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [projectId]);

  const sortedEvents = useMemo(() => {
    if (!data) return [];
    type Event = { kind: string; time: string; ref_id: number; label: string; sub: string };
    const events: Event[] = [];
    for (const p of data.posts) {
      events.push({
        kind: `post.${p.category}`,
        time: p.created_at,
        ref_id: p.id,
        label: t(`tx.postCreated.${p.category}`, p.category) + `: ${p.title}`,
        sub: t('tx.created', '작성'),
      });
      for (const sg of p.signatures) {
        if (sg.signed_at) events.push({
          kind: 'signature.signed', time: sg.signed_at, ref_id: p.id,
          label: t('tx.signed', '서명 완료'), sub: `${sg.signer_name || sg.signer_email} · ${p.title}`,
        });
        if (sg.rejected_at) events.push({
          kind: 'signature.rejected', time: sg.rejected_at, ref_id: p.id,
          label: t('tx.rejected', '서명 거절'), sub: `${sg.signer_name || sg.signer_email} · ${p.title}`,
        });
      }
    }
    for (const inv of data.invoices) {
      if (inv.sent_at) events.push({
        kind: 'invoice.sent', time: inv.sent_at, ref_id: inv.id,
        label: t('tx.invoiceSent', '청구서 발송'),
        sub: `${inv.invoice_number} · ${formatMoney(inv.grand_total, inv.currency)}`,
      });
      if (inv.notify_paid_at) events.push({
        kind: 'invoice.notify_paid', time: inv.notify_paid_at, ref_id: inv.id,
        label: t('tx.notifyPaid', '송금 완료 알림'), sub: inv.invoice_number,
      });
      if (inv.paid_at) events.push({
        kind: 'invoice.paid', time: inv.paid_at, ref_id: inv.id,
        label: t('tx.invoicePaid', '결제 완료'),
        sub: `${inv.invoice_number} · ${formatMoney(inv.grand_total, inv.currency)}`,
      });
      for (const inst of inv.installments) {
        if (inst.paid_at) events.push({
          kind: 'installment.paid', time: inst.paid_at, ref_id: inv.id,
          label: t('tx.installmentPaid', '회차 결제'),
          sub: `${inv.invoice_number} · ${inst.label} · ${formatMoney(inst.amount, inv.currency)}`,
        });
        if (inst.notify_paid_at && !inst.paid_at) events.push({
          kind: 'installment.notify_paid', time: inst.notify_paid_at, ref_id: inv.id,
          label: t('tx.notifyPaid', '송금 완료 알림'),
          sub: `${inv.invoice_number} · ${inst.label}`,
        });
        if (inst.tax_invoice_at) events.push({
          kind: 'tax.issued', time: inst.tax_invoice_at, ref_id: inv.id,
          label: t('tx.taxIssued', '세금계산서 발행'),
          sub: `${inv.invoice_number} · ${inst.label} · ${inst.tax_invoice_no}`,
        });
      }
    }
    // 시각이 비어 온 사건이 하나 있어도 탭 전체가 죽지 않게(2026-11-03 — 문서 작성일이 빠져 «Something went wrong»)
    return events.filter(e => !!e.time).sort((a, b) => String(b.time).localeCompare(String(a.time)));
  }, [data, t]);

  if (loading) return <Loading>{t('common.loading', '불러오는 중...')}</Loading>;
  if (err) return <ErrorBanner>{err}</ErrorBanner>;
  if (!data) return <Loading>{t('common.loading', '불러오는 중...')}</Loading>;

  const { summary, posts, invoices, stages, next_action, subscription, billingConfig } = data;
  const currencyDisp = summary.currency;
  // 세금 이름 — 워크스페이스 설정(없으면 언어 기본). 훅 아님(위에 이른 return)
  const taxName = (billingConfig?.tax_label && billingConfig.tax_label.trim()) || (tBill('tax.defaultLabel') as string);
  const fmtMoney = (n: number) => currencyDisp === 'KRW' ? `${n.toLocaleString()}${t('tx.sub.won', '원')}` : `${currencyDisp} ${n.toLocaleString()}`;

  const handleAction = () => {
    if (!next_action || !next_action.link) return;
    // 외부(공개) 링크는 새 탭, 내부 라우트는 navigate
    if (next_action.link.startsWith('http') || next_action.link.startsWith('//')) {
      window.open(next_action.link, '_blank', 'noopener,noreferrer');
    } else {
      navigate(next_action.link);
    }
  };

  // 배너 내용(action_kind)에 맞춘 버튼 라벨 — "바로 가기" 대신 실제 할 일로
  const actionCtaLabel = (kind: NextAction['action_kind']): string => {
    const map: Record<string, string> = {
      create_post: t('tx.nextAction.cta.create_post', { defaultValue: '문서 작성' }) as string,
      publish_post: t('tx.nextAction.cta.publish_post', { defaultValue: '공유하기' }) as string,
      request_signature: t('tx.nextAction.cta.request_signature', { defaultValue: '서명 요청' }) as string,
      wait_signature: t('tx.nextAction.cta.wait_signature', { defaultValue: '서명 현황' }) as string,
      review_signature: t('tx.nextAction.cta.review_signature', { defaultValue: '서명 확인' }) as string,
      create_invoice: t('tx.nextAction.cta.create_invoice', { defaultValue: '청구서 발행' }) as string,
      send_invoice: t('tx.nextAction.cta.send_invoice', { defaultValue: '청구서 보내기' }) as string,
      mark_paid: t('tx.nextAction.cta.mark_paid', { defaultValue: '입금 확인' }) as string,
      wait_payment: t('tx.nextAction.cta.wait_payment', { defaultValue: '결제 현황' }) as string,
      mark_tax_invoice: t('tx.nextAction.cta.mark_tax_invoice', { defaultValue: '세금계산서 발행' }) as string,
      wait_or_proceed: t('tx.nextAction.cta.wait_or_proceed', { defaultValue: '진행하기' }) as string,
    };
    return map[kind] || (t('tx.nextAction.go', { defaultValue: '바로 가기' }) as string);
  };

  return (
    <Wrap>
      {/* ① 다음 할 일 — 가장 위 (지금 무얼 해야 하는지) */}
      {next_action && (
        <NextActionCard $kind={next_action.action_kind}>
          <NextActionLeft>
            <NextActionEyebrow>{t('tx.nextAction.eyebrow', '다음 할 일')} · {next_action.stage_label}</NextActionEyebrow>
            <NextActionTitle>{next_action.label}</NextActionTitle>
            {next_action.hint && <NextActionHint>{next_action.hint}</NextActionHint>}
          </NextActionLeft>
          {next_action.link && (
            <NextActionBtn type="button" onClick={handleAction}>
              {actionCtaLabel(next_action.action_kind)}
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
            </NextActionBtn>
          )}
        </NextActionCard>
      )}

      {/* ② 구독형 — 정기 청구 현황 + 설정 (월 금액·청구일·자동발행·발행 방식) */}
      {(subscription || (isOwner && billingConfig)) && (
        <SubCard $active={!!subscription && subscription.auto_enabled && subscription.monthly_fee > 0}>
          <SubHead>
            <SubBadge>{t('tx.sub.badge', '구독 정기청구')}</SubBadge>
            {subscription && subscription.auto_enabled && subscription.monthly_fee > 0
              ? <SubAuto $on>{t('tx.sub.autoOn', '자동 발행 켜짐')}</SubAuto>
              : <SubAuto>{t('tx.sub.autoOff', '자동 발행 꺼짐')}</SubAuto>}
            {subscription && subscription.auto_enabled && (
              <SubMode>{subscription.mode === 'auto' ? t('tx.sub.modeAuto', '매월 자동 발송') : t('tx.sub.modeReview', '검토 후 발행')}</SubMode>
            )}
            {isOwner && billingConfig && !billOpen && (
              <SubEditBtn type="button" onClick={() => openBillEdit(billingConfig)}>{t('tx.sub.edit.btn', '설정')}</SubEditBtn>
            )}
          </SubHead>

          {billOpen ? (
            <BillForm>
              <BillRow>
                <BillLabel htmlFor="bill-enabled">{t('tx.sub.edit.enable', '자동 정기청구')}</BillLabel>
                <Toggle
                  id="bill-enabled" type="button" role="switch" aria-checked={billDraft.enabled} $on={billDraft.enabled}
                  onClick={() => setBillDraft(d => ({ ...d, enabled: !d.enabled }))}
                ><ToggleKnob $on={billDraft.enabled} /></Toggle>
              </BillRow>
              {billDraft.enabled && (
                <>
                  <BillRow>
                    <BillLabel htmlFor="bill-fee">{t('tx.sub.monthly', '월 청구액')} ({tBill(billDraft.taxMode === 'inclusive' ? 'tax.mode_inclusive' : 'tax.mode_exclusive')})</BillLabel>
                    <BillInput id="bill-fee" type="number" inputMode="numeric" min={0} value={billDraft.fee}
                      onChange={(e) => setBillDraft(d => ({ ...d, fee: e.target.value }))} placeholder="0" />
                  </BillRow>
                  <BillRow>
                    <BillLabel htmlFor="bill-tax-rate">{tBill('tax.rate')}</BillLabel>
                    <BillDayWrap>
                      <TaxRateInput id="bill-tax-rate" testId="bill-tax-rate" value={billDraft.vat} onChange={(v) => setBillDraft(d => ({ ...d, vat: v }))} />
                    </BillDayWrap>
                  </BillRow>
                  <BillRow>
                    <BillLabel>{tBill('tax.mode')}</BillLabel>
                    <BillModeWrap>
                      <BillSeg type="button" data-testid="bill-tax-exclusive" $on={billDraft.taxMode === 'exclusive'} onClick={() => setBillDraft(d => ({ ...d, taxMode: 'exclusive' }))}>
                        {tBill('tax.mode_exclusive')}
                      </BillSeg>
                      <BillSeg type="button" data-testid="bill-tax-inclusive" $on={billDraft.taxMode === 'inclusive'} onClick={() => setBillDraft(d => ({ ...d, taxMode: 'inclusive' }))}>
                        {tBill('tax.mode_inclusive')}
                      </BillSeg>
                    </BillModeWrap>
                  </BillRow>
                  {Number(billDraft.fee) > 0 && (
                    <TaxFormula testId="bill-tax-formula" charge={splitTax({ amount: Number(billDraft.fee), rate: billDraft.vat, mode: billDraft.taxMode, currency: currencyDisp })}
                      rate={billDraft.vat} currency={currencyDisp} label={taxName} />
                  )}
                  <BillRow>
                    <BillLabel htmlFor="bill-day">{t('tx.sub.day', '청구일')}</BillLabel>
                    <BillDayWrap>
                      <BillInput id="bill-day" type="number" inputMode="numeric" min={1} max={28} value={billDraft.day}
                        onChange={(e) => setBillDraft(d => ({ ...d, day: e.target.value }))} />
                      <BillHint>{t('tx.sub.edit.dayHint', '매월 이 날짜에 청구 (1~28)')}</BillHint>
                    </BillDayWrap>
                  </BillRow>
                  <BillRow>
                    <BillLabel>{t('tx.sub.edit.mode', '발행 방식')}</BillLabel>
                    <BillModeWrap>
                      <BillSeg type="button" $on={billDraft.mode === 'draft_review'} onClick={() => setBillDraft(d => ({ ...d, mode: 'draft_review' }))}>
                        {t('tx.sub.modeReview', '검토 후 발행')}
                      </BillSeg>
                      <BillSeg type="button" $on={billDraft.mode === 'auto'} onClick={() => setBillDraft(d => ({ ...d, mode: 'auto' }))}>
                        {t('tx.sub.modeAuto', '매월 자동 발송')}
                      </BillSeg>
                    </BillModeWrap>
                  </BillRow>
                  <BillModeDesc>
                    {billDraft.mode === 'auto'
                      ? t('tx.sub.edit.autoDesc', '매월 청구일에 청구서가 자동 생성되어 고객에게 바로 발송됩니다.')
                      : t('tx.sub.edit.reviewDesc', '매월 청구일에 초안이 생성되고 "확인요청"에 뜹니다. 내용을 검토한 뒤 직접 발행합니다.')}
                  </BillModeDesc>
                </>
              )}
              {billNote && <BillNote $tone={billNote.tone}>{billNote.text}</BillNote>}
              <BillActions>
                <BillCancel type="button" onClick={() => { setBillOpen(false); setBillNote(null); }} disabled={billSaving}>{t('common.cancel', '취소')}</BillCancel>
                <BillSave type="button" onClick={saveBilling} disabled={billSaving}>{billSaving ? t('common.saving', '저장 중…') : t('common.save', '저장')}</BillSave>
              </BillActions>
            </BillForm>
          ) : subscription && subscription.monthly_fee > 0 ? (
            <SubGrid>
              {/* 월 청구액 = 세금 반영한 실제 청구 금액 + 꼬리표 — 공급가만 보여 주면 별도인지 포함인지 몰랐다(2026-10-24) */}
              <SubItem><SubK>{t('tx.sub.monthly', '월 청구액')}</SubK><SubV data-testid="tx-sub-monthly">{fmtMoney(subscription.charge?.total ?? subscription.monthly_fee)} <SubTag>({tBill(`tax.tag.${(subscription.charge?.tax ?? 0) > 0 ? 'included' : 'none'}`, { label: taxName })})</SubTag></SubV></SubItem>
              <SubItem><SubK>{t('tx.sub.day', '청구일')}</SubK><SubV>{subscription.billing_day ? t('tx.sub.dayVal', { defaultValue: '매월 {{d}}일', d: subscription.billing_day }) : '—'}</SubV></SubItem>
              <SubItem><SubK>{t('tx.sub.next', '다음 청구 예정')}</SubK><SubV>{subscription.next_due_at ? formatDate(subscription.next_due_at) : '—'}{subscription.holiday_send_at && <HolidaySend at={subscription.holiday_send_at} />}</SubV></SubItem>
              <SubItem><SubK>{t('tx.sub.last', '최근 청구')}</SubK><SubV>{subscription.last_billed_at ? formatDate(subscription.last_billed_at) : t('tx.sub.none', '없음')}</SubV></SubItem>
            </SubGrid>
          ) : (
            <SubSetup>{isOwner
              ? t('tx.sub.setupHintOwner', '아직 정기청구가 설정되지 않았습니다. "설정"에서 월 금액·청구일·발행 방식을 지정하면 매월 자동 청구됩니다.')
              : t('tx.sub.setupHint', '구독 정기청구가 설정되지 않았습니다 — 프로젝트 설정에서 월 금액·청구일·자동 발행을 켜면 매월 자동 청구됩니다.')}</SubSetup>
          )}
        </SubCard>
      )}

      {/* ② 거래 진행 단계 보드 */}
      {stages && stages.length > 0 && (
        <StageBoard>
          <StageBoardHead>
            <StageBoardTitle>{t('tx.stageBoard.title', '거래 진행 단계')}</StageBoardTitle>
            {!isClient && (
              <EditToggle
                type="button"
                $on={editing}
                onClick={() => { setEditing(!editing); setLabelDrafts({}); setAddingNew(false); }}
                aria-pressed={editing}
              >
                {editing ? t('tx.stageBoard.done', '완료') : (
                  <>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                    {t('tx.stageBoard.edit', '편집')}
                  </>
                )}
              </EditToggle>
            )}
          </StageBoardHead>

          {editing ? (
            <EditList>
              {stages.map((s, idx) => {
                const draft = labelDrafts[s.id] ?? s.label;
                return (
                  <EditRow key={s.id}>
                    <EditDot $status={s.status} $custom={s.kind === 'custom'} />
                    <EditLabelInput
                      type="text"
                      value={draft}
                      onChange={e => setLabelDrafts({ ...labelDrafts, [s.id]: e.target.value })}
                      onBlur={() => { if (draft.trim() && draft !== s.label) saveLabel(s.id, draft); }}
                      onKeyDown={e => { if (isEnterAction(e)) (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setLabelDrafts({ ...labelDrafts, [s.id]: s.label }); (e.target as HTMLInputElement).blur(); } }}
                      maxLength={80}
                      disabled={savingId === s.id}
                    />
                    <EditKindBadge $custom={s.kind === 'custom'}>
                      {s.kind === 'custom' ? t('tx.stageBoard.kindCustom', '사용자') : t('tx.stageBoard.kindTemplate', '기본')}
                    </EditKindBadge>
                    <MoveBtn type="button" onClick={() => moveStage(s.id, 'up')} disabled={idx === 0 || savingId === s.id} aria-label={t('tx.stageBoard.moveUp', '위로') as string} title={t('tx.stageBoard.moveUp', '위로') as string}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="18 15 12 9 6 15"/></svg>
                    </MoveBtn>
                    <MoveBtn type="button" onClick={() => moveStage(s.id, 'down')} disabled={idx === stages.length - 1 || savingId === s.id} aria-label={t('tx.stageBoard.moveDown', '아래로') as string} title={t('tx.stageBoard.moveDown', '아래로') as string}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
                    </MoveBtn>
                    {!s.is_template_seeded ? (
                      <DeleteBtn type="button" onClick={() => setDeleteTarget(s)} aria-label={t('tx.stageBoard.delete', '삭제') as string} title={t('tx.stageBoard.delete', '삭제') as string}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
                      </DeleteBtn>
                    ) : (
                      <DeleteBtn type="button" disabled title={t('tx.stageBoard.cannotDelete', '기본 단계는 삭제할 수 없습니다') as string}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                      </DeleteBtn>
                    )}
                  </EditRow>
                );
              })}

              {/* 단계 추가 */}
              {addingNew ? (
                <EditRow>
                  <EditDot $status="pending" $custom={true} />
                  <EditLabelInput
                    type="text"
                    autoFocus
                    value={newLabel}
                    onChange={e => setNewLabel(e.target.value)}
                    onBlur={() => addCustomStage()}
                    onKeyDown={e => { if (isEnterAction(e)) (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setNewLabel(''); setAddingNew(false); } }}
                    placeholder={t('tx.stageBoard.newStagePh', '예: 사후 점검, 포트폴리오 등록') as string}
                    maxLength={80}
                  />
                  <EditKindBadge $custom={true}>{t('tx.stageBoard.kindCustom', '사용자')}</EditKindBadge>
                </EditRow>
              ) : (
                <AddStageBtn type="button" onClick={() => { setAddingNew(true); setNewLabel(''); }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  {t('tx.stageBoard.addStage', '단계 추가')}
                </AddStageBtn>
              )}
            </EditList>
          ) : (
            <StageList $count={stages.length}>
              {stages.map(s => {
                const done = s.status === 'completed' || s.status === 'skipped';
                const canEdit = !isClient;
                const busy = savingId === s.id;
                return (
                  <StageItem key={s.id} $completed={done}>
                    <StageDot $status={s.status} />
                    <StageMeta>
                      <StageLabel $status={s.status}>
                        {s.label}
                        {s.metadata?.recurring && (
                          <RecurBadge title={t('tx.stageBoard.recurringTitle', '구독 주기마다 반복되는 단계') as string}>
                            {t('tx.stageBoard.recurring', '반복')}
                          </RecurBadge>
                        )}
                      </StageLabel>
                      <StageStatus $status={s.status}>
                        {s.metadata?.recurring
                          ? t('tx.stageStatus.ongoing', '진행 중 (반복)')
                          : (<>
                              {s.status === 'completed' && t('tx.stageStatus.completed', '완료')}
                              {s.status === 'active' && t('tx.stageStatus.active', '진행 중')}
                              {s.status === 'pending' && t('tx.stageStatus.pending', '대기')}
                              {s.status === 'skipped' && t('tx.stageStatus.skipped', '건너뜀')}
                            </>)}
                      </StageStatus>
                      {/* 이 단계가 보고 있는 문서 — «어느 계약서가 실계약인가» 를 화면에서 알 수 있게(2026-11-04, Irene «이 계약서가 우리 실계약임을 어떻게 프로젝트에서 알지?») */}
                      {s.linked_entity_type === 'post' && (() => {
                        const doc = posts.find(p => p.id === s.linked_entity_id);
                        return doc ? (
                          <WatchingDoc type="button" data-testid={`tx-stage-doc-${s.kind}`}
                            title={t('tx.stageBoard.watchingDocHint', '이 단계는 이 문서의 발행·서명 상태로 진행됩니다') as string}
                            onClick={() => navigate(`/projects/p/${projectId}?tab=docs&post=${doc.id}`)}>
                            {t('tx.stageBoard.watchingDoc', { defaultValue: '보는 문서: {{title}}', title: doc.title })}
                          </WatchingDoc>
                        ) : null;
                      })()}
                      {s.metadata?.recurring && s.kind === 'invoice' && invoices.length > 0 && (
                        <RecurCycle>
                          {t('tx.stageBoard.cycleSummary', { defaultValue: '{{paid}}/{{total}}건 결제 완료', paid: invoices.filter(i => i.status === 'paid').length, total: invoices.length })}
                        </RecurCycle>
                      )}
                      {/* ① 수동 완료/건너뛰기/되돌리기 — 외부 체결 등 PlanQ 밖 진행 직접 반영 */}
                      {canEdit && (
                        <StageActions>
                          {!done ? (
                            <>
                              <StageActBtn type="button" disabled={busy} onClick={() => setStageStatus(s, 'completed')}>
                                {t('tx.stageBoard.markDone', '완료 처리')}
                              </StageActBtn>
                              <StageActBtn type="button" $ghost disabled={busy} onClick={() => setStageStatus(s, 'skipped')}>
                                {t('tx.stageBoard.skip', '건너뛰기')}
                              </StageActBtn>
                            </>
                          ) : (
                            <StageActBtn type="button" $ghost disabled={busy} onClick={() => setStageStatus(s, 'pending')}>
                              {t('tx.stageBoard.revert', '되돌리기')}
                            </StageActBtn>
                          )}
                        </StageActions>
                      )}
                    </StageMeta>
                  </StageItem>
                );
              })}
            </StageList>
          )}
        </StageBoard>
      )}

      {/* 삭제 확인 */}
      {deleteTarget && (
        <ConfirmDialog
          isOpen={true}
          title={t('tx.stageBoard.deleteConfirmTitle', '단계 삭제') as string}
          message={t('tx.stageBoard.deleteConfirmMessage', '"{{label}}" 단계를 삭제할까요?', { label: deleteTarget.label }) as string}
          confirmText={t('tx.stageBoard.delete', '삭제') as string}
          cancelText={t('common.cancel', '취소') as string}
          variant="danger"
          onConfirm={deleteStage}
          onClose={() => setDeleteTarget(null)}
        />
      )}

      {/* ③ 요약 카드 */}
      <SummaryGrid>
        <SummaryCard $accent="#0F766E">
          <SummaryLabel>{t('tx.summary.contracts', '계약/문서')}</SummaryLabel>
          <SummaryValue>{summary.contracts_count + posts.length - summary.contracts_count}<Unit>{t('tx.summary.unitDocs', '건')}</Unit></SummaryValue>
          <SummarySub>{posts.length === 0 ? t('tx.summary.noDoc', '문서 없음') : `${posts.length}${t('tx.summary.unitDocs', '건')}`}</SummarySub>
        </SummaryCard>
        <SummaryCard $accent="#14B8A6">
          <SummaryLabel>{t('tx.summary.invoiced', '청구 총액')}</SummaryLabel>
          <SummaryValue>{formatMoney(summary.total_invoiced, currencyDisp)}</SummaryValue>
          <SummarySub>{t('tx.summary.invoicesCount', '{{n}}건', { n: summary.invoices_count })}</SummarySub>
        </SummaryCard>
        <SummaryCard $accent="#22C55E">
          <SummaryLabel>{t('tx.summary.paid', '결제 완료')}</SummaryLabel>
          <SummaryValue>{formatMoney(summary.total_paid, currencyDisp)}</SummaryValue>
          <SummarySub>
            {summary.total_invoiced > 0 ? `${Math.round(summary.total_paid / summary.total_invoiced * 100)}%` : '—'}
          </SummarySub>
        </SummaryCard>
        <SummaryCard $accent={summary.overdue_count > 0 ? '#F43F5E' : '#F59E0B'}>
          <SummaryLabel>{t('tx.summary.unpaid', '미수금')}</SummaryLabel>
          <SummaryValue>{formatMoney(summary.total_unpaid, currencyDisp)}</SummaryValue>
          <SummarySub>
            {summary.overdue_count > 0
              ? t('tx.summary.overdue', '연체 {{n}}건', { n: summary.overdue_count })
              : (summary.tax_pending > 0
                  ? t('tx.summary.taxPending', '세금계산서 대기 {{n}}건', { n: summary.tax_pending })
                  : t('tx.summary.normal', '정상'))}
          </SummarySub>
        </SummaryCard>
      </SummaryGrid>

      {/* 문서 보드 */}
      <Section>
        <SectionTitle>{t('tx.section.docs', '계약·견적·SOW·제안')}</SectionTitle>
        {posts.length === 0 ? (
          <Empty>{t('tx.empty.docs', '아직 발행된 문서가 없습니다')}</Empty>
        ) : (
          <DocList>
            {posts.map(p => {
              const allSigned = p.signatures.length > 0 && p.signatures.every(s => s.status === 'signed');
              const anyRejected = p.signatures.some(s => s.status === 'rejected');
              const pending = p.signatures.filter(s => s.status !== 'signed' && s.status !== 'rejected').length;
              const openDoc = () => p.share_token && openPreviewWindow(`/public/posts/${p.share_token}`);
              return (
                <DocCard
                  key={p.id}
                  role="button"
                  tabIndex={0}
                  onClick={openDoc}
                  onKeyDown={e => { if (isEnterAction(e) || e.key === ' ') openDoc(); }}
                >
                  <DocCat>{t(`tx.cat.${p.category}`, p.category)}</DocCat>
                  <DocTitle>{p.title}</DocTitle>
                  <DocMeta>
                    {formatDate(p.created_at)}
                    {p.signatures.length > 0 && (
                      <>
                        {' · '}
                        <SigBadge $tone={allSigned ? 'ok' : anyRejected ? 'reject' : 'pending'}>
                          {allSigned
                            ? t('tx.sigAll', '양사 서명 완료')
                            : anyRejected
                              ? t('tx.sigRejected', '거절됨')
                              : t('tx.sigPending', '서명 대기 {{n}}', { n: pending })}
                        </SigBadge>
                      </>
                    )}
                  </DocMeta>
                </DocCard>
              );
            })}
          </DocList>
        )}
      </Section>

      {/* 청구서 + 회차 */}
      <Section>
        <SectionTitle>{t('tx.section.invoices', '청구서')}</SectionTitle>
        {invoices.length === 0 ? (
          <Empty>{t('tx.empty.invoices', '청구서가 없습니다')}</Empty>
        ) : (
          <InvList>
            {invoices.map(inv => (
              <InvCard key={inv.id}>
                <InvHead
                  role="button"
                  tabIndex={0}
                  onClick={() => navigate(`/bills?tab=invoices&invoice=${inv.id}`)}
                  onKeyDown={e => { if (isEnterAction(e) || e.key === ' ') navigate(`/bills?tab=invoices&invoice=${inv.id}`); }}
                >
                  <InvNumber>{inv.invoice_number}</InvNumber>
                  <InvTitle>{inv.title}</InvTitle>
                  <StatusChip $status={inv.status}>{t(`tx.status.${inv.status}`, inv.status)}</StatusChip>
                  <InvAmount>{formatMoney(inv.grand_total, inv.currency)}</InvAmount>
                </InvHead>
                {inv.installment_mode === 'split' && inv.installments.length > 0 && (
                  <InstTable>
                    {inv.installments.map(i => (
                      <InstRow key={i.id} $paid={i.status === 'paid'}>
                        <InstLabel>{i.installment_no}/{inv.installments.length} · {i.label}</InstLabel>
                        <InstAmt>{formatMoney(i.amount, inv.currency)}</InstAmt>
                        <InstStatus $status={i.status}>{t(`tx.instStatus.${i.status}`, i.status)}</InstStatus>
                        {i.tax_invoice_no
                          ? <TaxBadge $tone="ok">{t('tx.taxIssued', '세금계산서 발행')}</TaxBadge>
                          : (i.status === 'paid' && inv.client?.is_business)
                            ? <TaxBadge $tone="warn">{t('tx.taxPending', '세금계산서 대기')}</TaxBadge>
                            : null}
                      </InstRow>
                    ))}
                  </InstTable>
                )}
              </InvCard>
            ))}
          </InvList>
        )}
      </Section>

      {/* 타임라인 */}
      <Section>
        <SectionTitle>{t('tx.section.timeline', '거래 타임라인')}</SectionTitle>
        {sortedEvents.length === 0 ? (
          <Empty>{t('tx.empty.timeline', '아직 이벤트가 없습니다')}</Empty>
        ) : (
          <Timeline>
            {sortedEvents.map((e, idx) => (
              <TimelineRow key={`${e.kind}-${e.ref_id}-${idx}`}>
                <TimelineTime>{formatDate(e.time)}</TimelineTime>
                <TimelineDot $kind={e.kind} />
                <TimelineBody>
                  <TimelineLabel>{e.label}</TimelineLabel>
                  <TimelineSub>{e.sub}</TimelineSub>
                </TimelineBody>
              </TimelineRow>
            ))}
          </Timeline>
        )}
      </Section>
    </Wrap>
  );
};

export default TransactionsTab;

// ─── styled ───
const Wrap = styled.div`display: flex; flex-direction: column; gap: 20px;`;

// ─── 다음 할 일 카드 (Phase D+1) ───
const SubCard = styled.section<{ $active: boolean }>`
  border: 1px solid ${p => p.$active ? '#99F6E4' : '#E2E8F0'};
  background: ${p => p.$active ? '#F0FDFA' : '#F8FAFC'};
  border-radius: 12px; padding: 14px 16px; margin-bottom: 16px;
`;
const SubHead = styled.div`display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;`;
const SubBadge = styled.span`font-size:0.75rem;font-weight:700;color:#0F766E;`;
const SubAuto = styled.span<{ $on?: boolean }>`
  font-size:0.6875rem;font-weight:600;padding:2px 8px;border-radius:999px;
  color:${p => p.$on ? '#15803D' : '#94A3B8'};background:${p => p.$on ? '#DCFCE7' : '#F1F5F9'};
`;
const SubGrid = styled.div`display:grid;grid-template-columns:repeat(4,1fr);gap:10px;@media (max-width:640px){grid-template-columns:repeat(2,1fr);}`;
const SubItem = styled.div`display:flex;flex-direction:column;gap:3px;`;
const SubK = styled.span`font-size:0.6875rem;color:#64748B;font-weight:500;`;
const SubV = styled.span`font-size:0.875rem;color:#0F172A;font-weight:700;`;
const SubTag = styled.span`font-size: 0.75rem; font-weight: 500; color: #64748B;`;
const SubSetup = styled.p`margin:0;font-size:0.75rem;color:#64748B;line-height:1.5;`;
const SubMode = styled.span`
  font-size:0.6875rem;font-weight:600;padding:2px 8px;border-radius:999px;color:#0284C7;background:#E0F2FE;
`;
const SubEditBtn = styled.button`
  margin-left:auto;font-size:0.75rem;font-weight:600;color:#0F766E;background:#fff;
  border:1px solid #99F6E4;border-radius:8px;padding:5px 12px;cursor:pointer;transition:background .15s;
  &:hover{background:#F0FDFA;}
`;
// ─ 정기청구 설정 편집 폼 ─
const BillForm = styled.div`display:flex;flex-direction:column;gap:12px;`;
const BillRow = styled.div`display:flex;align-items:center;gap:12px;`;
const BillLabel = styled.label`font-size:0.8125rem;font-weight:600;color:#334155;min-width:88px;`;
const Toggle = styled.button<{ $on?: boolean }>`
  position:relative;width:44px;height:24px;border-radius:999px;border:none;cursor:pointer;flex-shrink:0;
  background:${p => p.$on ? '#14B8A6' : '#CBD5E1'};transition:background .15s;
`;
const ToggleKnob = styled.span<{ $on?: boolean }>`
  position:absolute;top:2px;left:${p => p.$on ? '22px' : '2px'};width:20px;height:20px;border-radius:50%;
  background:#fff;transition:left .15s;box-shadow:0 1px 2px rgba(0,0,0,.15);
`;
const BillInput = styled.input`
  width:140px;height:36px;padding:0 12px;font-size:0.875rem;color:#0F172A;
  border:1px solid #E2E8F0;border-radius:8px;background:#fff;
  &:focus{outline:none;border-color:#14B8A6;box-shadow:0 0 0 3px rgba(20,184,166,.2);}
`;
const BillDayWrap = styled.div`display:flex;align-items:center;gap:10px;flex-wrap:wrap;`;
const BillHint = styled.span`font-size:0.6875rem;color:#94A3B8;`;
const BillModeWrap = styled.div`display:inline-flex;background:#F1F5F9;border:1px solid #E2E8F0;border-radius:8px;padding:2px;gap:2px;`;
const BillSeg = styled.button<{ $on?: boolean }>`
  font-size:0.75rem;font-weight:600;padding:6px 12px;border-radius:6px;cursor:pointer;border:none;transition:all .15s;
  color:${p => p.$on ? '#fff' : '#64748B'};background:${p => p.$on ? '#14B8A6' : 'transparent'};
`;
const BillModeDesc = styled.p`margin:0;font-size:0.75rem;color:#64748B;line-height:1.5;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:10px 12px;`;
const BillNote = styled.p<{ $tone: 'ok' | 'warn' }>`
  margin:0;font-size:0.75rem;font-weight:500;color:${p => p.$tone === 'ok' ? '#15803D' : '#DC2626'};
`;
const BillActions = styled.div`display:flex;justify-content:flex-end;gap:8px;`;
const BillCancel = styled.button`
  font-size:0.8125rem;font-weight:600;color:#64748B;background:#fff;border:1px solid #E2E8F0;border-radius:8px;padding:8px 16px;cursor:pointer;
  &:disabled{opacity:.5;cursor:default;}
`;
const BillSave = styled.button`
  font-size:0.8125rem;font-weight:600;color:#fff;background:#14B8A6;border:none;border-radius:8px;padding:8px 16px;cursor:pointer;transition:background .15s;
  &:hover{background:#0D9488;}&:disabled{opacity:.5;cursor:default;}
`;
const NextActionCard = styled.div<{ $kind: string }>`
  display: flex; align-items: center; gap: 16px;
  padding: 20px 22px;
  background: ${p => p.$kind === 'mark_paid' ? 'linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 100%)'
                  : p.$kind === 'wait_or_proceed' ? 'linear-gradient(135deg, #F0FDF4 0%, #DCFCE7 100%)'
                  : 'linear-gradient(135deg, #F0FDFA 0%, #CCFBF1 100%)'};
  border: 1px solid ${p => p.$kind === 'mark_paid' ? '#FCD34D'
                       : p.$kind === 'wait_or_proceed' ? '#86EFAC'
                       : '#5EEAD4'};
  border-radius: 14px;
  @media (max-width: 640px) { flex-direction: column; align-items: flex-start; gap: 12px; }
`;
const NextActionLeft = styled.div`flex: 1; display: flex; flex-direction: column; gap: 4px; min-width: 0;`;
const NextActionEyebrow = styled.div`
  font-size: 0.6875rem; font-weight: 700; color: #0F766E;
  text-transform: uppercase; letter-spacing: 0.6px;
`;
const NextActionTitle = styled.div`font-size: 1rem; font-weight: 700; color: #0F172A; letter-spacing: -0.2px;`;
const NextActionHint = styled.div`font-size: 0.8125rem; color: #475569;`;
const NextActionBtn = styled.button`
  display: inline-flex; align-items: center; gap: 6px;
  padding: 10px 18px; font-size: 0.8125rem; font-weight: 700;
  background: #0D9488; color: #FFF; border: none; border-radius: 10px;
  cursor: pointer; flex-shrink: 0; transition: background 0.15s, transform 0.1s;
  & svg { display: block; }
  &:hover { background: #0F766E; }
  &:active { transform: translateY(1px); }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 3px; }
`;

// ─── Stage Board (Phase D+1) ───
// 편집 모드 스타일
const StageBoardHead = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  margin-bottom: 14px;
`;
const EditToggle = styled.button<{ $on: boolean }>`
  display: inline-flex; align-items: center; gap: 4px;
  padding: 5px 10px; font-size: 0.6875rem; font-weight: 700;
  background: ${p => p.$on ? '#0D9488' : '#fff'};
  color: ${p => p.$on ? '#fff' : '#0F766E'};
  border: 1px solid ${p => p.$on ? '#0D9488' : '#5EEAD4'};
  border-radius: 6px; cursor: pointer; transition: all 0.12s;
  & svg { display: block; }
  &:hover { background: ${p => p.$on ? '#0F766E' : '#F0FDFA'}; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;
const EditList = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const EditRow = styled.div`
  display: flex; align-items: center; gap: 10px;
  padding: 8px 12px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px;
`;
const EditDot = styled.span<{ $status: string; $custom: boolean }>`
  width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0;
  background: ${p => p.$status === 'completed' ? '#22C55E'
                  : p.$status === 'active' ? '#14B8A6'
                  : p.$custom ? '#5EEAD4' : '#fff'};
  border: 2px solid ${p => p.$status === 'completed' ? '#15803D'
                       : p.$status === 'active' ? '#0D9488'
                       : '#CBD5E1'};
`;
const EditLabelInput = styled.input`
  flex: 1; min-width: 0;
  padding: 7px 10px; font-size: 0.8125rem; color: #0F172A;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 6px;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
  &:disabled { background: #F8FAFC; color: #94A3B8; }
`;
const EditKindBadge = styled.span<{ $custom: boolean }>`
  font-size: 0.625rem; font-weight: 700; padding: 2px 7px; border-radius: 4px;
  background: ${p => p.$custom ? '#FFF7ED' : '#F1F5F9'};
  color: ${p => p.$custom ? '#B45309' : '#64748B'};
  flex-shrink: 0;
`;
const MoveBtn = styled.button`
  display: inline-flex; align-items: center; justify-content: center;
  width: 26px; height: 26px; flex-shrink: 0;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 6px; cursor: pointer; color: #475569;
  transition: all 0.12s;
  &:hover:not(:disabled) { background: #F0FDFA; border-color: #14B8A6; color: #0F766E; }
  &:disabled { opacity: 0.4; cursor: not-allowed; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;
const DeleteBtn = styled.button`
  display: inline-flex; align-items: center; justify-content: center;
  width: 26px; height: 26px; flex-shrink: 0;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 6px; cursor: pointer; color: #B91C1C;
  transition: all 0.12s;
  &:hover:not(:disabled) { background: #FEF2F2; border-color: #FECACA; }
  &:disabled { opacity: 0.4; cursor: not-allowed; color: #94A3B8; }
  &:focus-visible { outline: 2px solid #DC2626; outline-offset: 2px; }
`;
const AddStageBtn = styled.button`
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  padding: 10px 14px; font-size: 0.75rem; font-weight: 700; color: #0F766E;
  background: #fff; border: 1px dashed #5EEAD4; border-radius: 8px; cursor: pointer;
  transition: all 0.12s;
  & svg { display: block; }
  &:hover { background: #F0FDFA; border-color: #14B8A6; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;

const StageBoard = styled.section`
  background: #fff; border: 1px solid #E2E8F0; border-radius: 12px; padding: 18px 20px;
`;
const StageBoardTitle = styled.h3`font-size: 0.75rem; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.4px; margin: 0 0 14px 0;`;
const StageList = styled.div<{ $count: number }>`
  display: grid;
  grid-template-columns: repeat(${p => p.$count}, 1fr);
  gap: 0;
  @media (max-width: 720px) {
    grid-template-columns: 1fr;
    gap: 12px;
  }
`;
const StageItem = styled.div<{ $completed: boolean }>`
  position: relative;
  display: flex; flex-direction: column; align-items: center;
  padding-top: 4px;

  /* connector line — 다음 stage 까지 (마지막 제외) */
  &:not(:last-child)::after {
    content: '';
    position: absolute;
    top: 13px;
    left: 50%;
    right: -50%;
    height: 2px;
    background: ${p => p.$completed ? '#22C55E' : '#E2E8F0'};
    z-index: 0;
  }
  @media (max-width: 720px) {
    flex-direction: row; align-items: center; gap: 12px;
    &:not(:last-child)::after { display: none; }
  }
`;
const StageDot = styled.span<{ $status: string }>`
  position: relative;
  z-index: 1;
  width: 16px; height: 16px; border-radius: 50%; flex-shrink: 0;
  background: ${p => p.$status === 'completed' ? '#22C55E'
                  : p.$status === 'active' ? '#14B8A6'
                  : p.$status === 'skipped' ? '#CBD5E1'
                  : '#fff'};
  border: 2px solid ${p => p.$status === 'completed' ? '#15803D'
                       : p.$status === 'active' ? '#0D9488'
                       : '#CBD5E1'};
  box-shadow: 0 0 0 4px #fff${p => p.$status === 'active' ? ', 0 0 0 7px rgba(20, 184, 166, 0.15)' : ''};
`;
const StageMeta = styled.div`
  display: flex; flex-direction: column; align-items: center; gap: 2px;
  padding-top: 10px; text-align: center;
  @media (max-width: 720px) { align-items: flex-start; padding-top: 0; text-align: left; }
`;
const StageLabel = styled.div<{ $status: string }>`
  font-size: 0.75rem; font-weight: ${p => p.$status === 'active' ? 700 : 600};
  color: ${p => p.$status === 'active' ? '#0F766E'
              : p.$status === 'completed' ? '#15803D'
              : p.$status === 'skipped' ? '#94A3B8'
              : '#64748B'};
  white-space: nowrap;
`;
const StageStatus = styled.div<{ $status: string }>`
  font-size: 0.625rem; font-weight: 600;
  color: ${p => p.$status === 'active' ? '#0D9488'
              : p.$status === 'completed' ? '#15803D'
              : p.$status === 'skipped' ? '#CBD5E1'
              : '#94A3B8'};
`;
const RecurBadge = styled.span`
  display:inline-block;margin-left:6px;padding:1px 6px;border-radius:999px;
  font-size:0.5625rem;font-weight:700;color:#0D9488;background:#F0FDFA;border:1px solid #99F6E4;vertical-align:middle;
`;
const WatchingDoc = styled.button`
  display:block;max-width:100%;margin-top:2px;padding:0;border:0;background:none;cursor:pointer;
  font-size:0.6875rem;font-weight:500;color:#475569;text-decoration:underline;text-underline-offset:2px;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:inherit;
  &:hover{color:#0F766E;}
`;
const RecurCycle = styled.div`font-size:0.625rem;font-weight:600;color:#0D9488;margin-top:2px;`;
const StageActions = styled.div`display:flex;gap:4px;margin-top:6px;flex-wrap:wrap;`;
const StageActBtn = styled.button<{ $ghost?: boolean }>`
  height:24px;padding:0 8px;border-radius:6px;font-size:0.6875rem;font-weight:600;cursor:pointer;white-space:nowrap;
  border:1px solid ${p => p.$ghost ? '#E2E8F0' : '#14B8A6'};
  background:${p => p.$ghost ? '#fff' : '#14B8A6'};
  color:${p => p.$ghost ? '#64748B' : '#fff'};
  &:hover:not(:disabled){ ${p => p.$ghost ? 'border-color:#CBD5E1;background:#F8FAFC;' : 'background:#0D9488;'} }
  &:disabled{opacity:0.5;cursor:not-allowed;}
`;
const Loading = styled.div`text-align: center; padding: 40px; color: #94A3B8; font-size: 0.8125rem;`;
const ErrorBanner = styled.div`padding: 10px 14px; background: #FEF2F2; border: 1px solid #FECACA; color: #991B1B; border-radius: 8px; font-size: 0.75rem;`;

const SummaryGrid = styled.div`
  display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px;
`;
const SummaryCard = styled.div<{ $accent: string }>`
  position: relative; background: #fff; border: 1px solid #E2E8F0; border-radius: 12px;
  padding: 16px 18px; overflow: hidden;
  &::before {
    content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 3px;
    background: ${p => p.$accent}; opacity: 0.6;
  }
`;
const SummaryLabel = styled.div`font-size: 0.75rem; font-weight: 600; color: #475569; text-transform: uppercase; letter-spacing: 0.4px;`;
const SummaryValue = styled.div`font-size: 1.375rem; font-weight: 700; color: #0F172A; margin-top: 8px; letter-spacing: -0.4px; display: flex; align-items: baseline; gap: 4px; font-variant-numeric: tabular-nums;`;
const Unit = styled.span`font-size: 0.8125rem; font-weight: 600; color: #64748B;`;
const SummarySub = styled.div`font-size: 0.75rem; color: #64748B; margin-top: 4px;`;

const Section = styled.section`
  background: #fff; border: 1px solid #E2E8F0; border-radius: 12px; padding: 18px 20px;
  display: flex; flex-direction: column; gap: 12px;
`;
const SectionTitle = styled.h3`font-size: 0.875rem; font-weight: 700; color: #0F172A; margin: 0;`;
const Empty = styled.div`padding: 24px; text-align: center; color: #94A3B8; font-size: 0.8125rem;`;

const DocList = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 10px;`;
const DocCard = styled.div`
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 12px 14px;
  cursor: pointer; transition: background 0.12s, border-color 0.12s;
  &:hover { background: #F0FDFA; border-color: #14B8A6; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;
const DocCat = styled.div`font-size: 0.6875rem; font-weight: 600; color: #0F766E; text-transform: uppercase; letter-spacing: 0.4px;`;
const DocTitle = styled.div`font-size: 0.8125rem; font-weight: 600; color: #0F172A; margin-top: 4px;`;
const DocMeta = styled.div`font-size: 0.6875rem; color: #64748B; margin-top: 4px; display: flex; align-items: center; gap: 4px;`;
const SigBadge = styled.span<{ $tone: 'ok' | 'pending' | 'reject' }>`
  font-size: 0.625rem; font-weight: 700; padding: 1px 6px; border-radius: 4px;
  background: ${p => p.$tone === 'ok' ? '#F0FDF4' : p.$tone === 'reject' ? '#FEF2F2' : '#FFFBEB'};
  color: ${p => p.$tone === 'ok' ? '#15803D' : p.$tone === 'reject' ? '#B91C1C' : '#B45309'};
`;

const InvList = styled.div`display: flex; flex-direction: column; gap: 8px;`;
const InvCard = styled.div`background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; overflow: hidden;`;
const InvHead = styled.div`
  display: grid; grid-template-columns: 110px 1fr auto 130px; gap: 12px; align-items: center;
  padding: 12px 14px; cursor: pointer;
  &:hover { background: #F0FDFA; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: -2px; }
  @media (max-width: 720px) { grid-template-columns: 1fr auto; gap: 6px; }
`;
const InvNumber = styled.div`font-size: 0.75rem; font-weight: 600; color: #0F766E; font-family: ui-monospace, monospace;`;
const InvTitle = styled.div`font-size: 0.8125rem; color: #0F172A; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
const StatusChip = styled.span<{ $status: string }>`
  font-size: 0.625rem; font-weight: 700; padding: 2px 8px; border-radius: 999px;
  background: ${p => {
    if (p.$status === 'paid') return '#F0FDF4';
    if (p.$status === 'partially_paid') return '#FFFBEB';
    if (p.$status === 'overdue') return '#FEF2F2';
    if (p.$status === 'sent') return '#F0FDFA';
    if (p.$status === 'canceled') return '#F1F5F9';
    return '#F8FAFC';
  }};
  color: ${p => {
    if (p.$status === 'paid') return '#15803D';
    if (p.$status === 'partially_paid') return '#B45309';
    if (p.$status === 'overdue') return '#B91C1C';
    if (p.$status === 'sent') return '#0F766E';
    if (p.$status === 'canceled') return '#64748B';
    return '#475569';
  }};
`;
const InvAmount = styled.div`font-size: 0.875rem; font-weight: 700; color: #0F172A; text-align: right; font-variant-numeric: tabular-nums;`;
const InstTable = styled.div`background: #fff; border-top: 1px solid #E2E8F0; padding: 8px 14px; display: flex; flex-direction: column; gap: 6px;`;
const InstRow = styled.div<{ $paid: boolean }>`
  display: grid; grid-template-columns: 1fr 110px 100px 110px; gap: 8px; align-items: center;
  font-size: 0.75rem; padding: 4px 0;
  opacity: ${p => p.$paid ? 0.85 : 1};
  @media (max-width: 720px) { grid-template-columns: 1fr 1fr; }
`;
const InstLabel = styled.div`color: #334155;`;
const InstAmt = styled.div`text-align: right; color: #0F172A; font-variant-numeric: tabular-nums;`;
const InstStatus = styled.div<{ $status: string }>`
  font-weight: 600;
  color: ${p => {
    if (p.$status === 'paid') return '#15803D';
    if (p.$status === 'overdue') return '#B91C1C';
    if (p.$status === 'canceled') return '#94A3B8';
    return '#475569';
  }};
`;
const TaxBadge = styled.span<{ $tone: 'ok' | 'warn' }>`
  font-size: 0.625rem; font-weight: 700; padding: 1px 6px; border-radius: 4px;
  background: ${p => p.$tone === 'ok' ? '#F0FDF4' : '#FFFBEB'};
  color: ${p => p.$tone === 'ok' ? '#15803D' : '#B45309'};
`;

const Timeline = styled.div`display: flex; flex-direction: column; gap: 4px; padding-left: 4px;`;
const TimelineRow = styled.div`display: grid; grid-template-columns: 90px 16px 1fr; gap: 12px; align-items: flex-start; padding: 6px 0;`;
const TimelineTime = styled.div`font-size: 0.6875rem; color: #94A3B8; font-variant-numeric: tabular-nums; padding-top: 2px;`;
const TimelineDot = styled.div<{ $kind: string }>`
  width: 10px; height: 10px; border-radius: 50%; margin-top: 5px;
  background: ${p => {
    if (p.$kind.startsWith('signature.signed')) return '#22C55E';
    if (p.$kind.startsWith('signature.rejected')) return '#F43F5E';
    if (p.$kind.startsWith('invoice.paid') || p.$kind === 'installment.paid') return '#15803D';
    if (p.$kind === 'invoice.notify_paid' || p.$kind === 'installment.notify_paid') return '#F59E0B';
    if (p.$kind === 'tax.issued') return '#0F766E';
    if (p.$kind === 'invoice.sent') return '#14B8A6';
    return '#94A3B8';
  }};
  box-shadow: 0 0 0 3px #fff;
`;
const TimelineBody = styled.div`display: flex; flex-direction: column; gap: 2px;`;
const TimelineLabel = styled.div`font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
const TimelineSub = styled.div`font-size: 0.75rem; color: #64748B;`;
