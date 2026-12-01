// 청구서 상세 우측 드로어 — 실 API
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { deliveryLabel, deliveryTone, isDeliveryInFlight } from '../../utils/invoiceDelivery';
import { ReportProblemLink } from '../../components/Common/ReportProblem';
import { onSocket } from '../../services/socket';
import { useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import { backButtonLook, BackChevron } from '../../components/Layout/PanelHeader';
import DetailDrawer from '../../components/Common/DetailDrawer';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { invoiceViewerOf, invoiceCapsOf } from './invoiceCaps';
import { invoiceErrorText } from './invoiceErrors';
import { CheckIcon } from '../../components/Common/Icons';
import {
  formatMoney, invoiceStatusColor, installmentStatusColor,
  getInvoice, markInstallmentPaid, unmarkInstallmentPaid, unmarkInvoicePaid,
  markInstallmentTaxInvoice, cancelInstallment, updateInvoiceStatus,
  markInvoiceTaxInvoice, markInvoiceCashReceipt, setReceiptIssueMode, type ReceiptIssueMode,
  findConversationForClient, deleteInvoice, sendInvoiceReminder, sendInvoicePreview, resendInvoice, downloadInvoicePdf,
  sendInvoice, duplicateInvoice,
  setInvoiceOverdueNotify,
  listInvoiceCorrections, getInvoiceStatusHistory, getInvoiceTimeline,
  type ApiInvoice, type ApiInstallment, type ApiReceiptCorrection, type ApiInvoiceStatusEvent, type ApiBillEvent,
} from '../../services/invoices';
import { formatRate } from '../../utils/taxCalc';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import RecurringBillingNote from '../../components/QBill/RecurringBillingNote';
import InvoiceDatesSection from './InvoiceDatesSection';
import CardPayLinkSection, { cardPayLinkVisible } from './CardPayLinkSection';
import PayerCodeEditor from './PayerCodeEditor';
import InvoiceAttachmentsField from '../../components/QBill/InvoiceAttachmentsField';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { isEnterAction } from '../../utils/imeKey';

interface ConfirmState {
  open: boolean;
  title: string;
  message: string;
  tone?: 'danger' | 'warning' | 'default';
  onConfirm: () => void;
}

interface Props {
  invoice: ApiInvoice | null;
  onClose: () => void;
  onChanged?: () => void;
  /** draft 재편집 — 발행 모달을 edit 모드로 연다 */
  onEdit?: (invoiceId: number) => void;
}


function daysSinceIso(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
}

// Q Bill 타임라인 이벤트 → i18n 키·기본문구·점 색상. 색상은 COLOR_GUIDE 토큰만 사용.
function billEventMeta(type: ApiBillEvent['event_type'], detail: Record<string, unknown> | null): { key: string; fallback: string; color: string } {
  const kind = detail && typeof detail.kind === 'string' ? detail.kind : null;
  switch (type) {
    case 'created': return { key: 'created', fallback: '청구서 생성', color: '#94A3B8' };
    case 'sent': return { key: 'sent', fallback: '발행', color: '#14B8A6' };
    case 'viewed': return { key: 'viewed', fallback: '공개 링크 열람', color: '#0284C7' };
    case 'paid_partial': return { key: 'paid_partial', fallback: '일부 결제 완료', color: '#22C55E' };
    case 'paid_full': return { key: 'paid_full', fallback: '결제 완료', color: '#22C55E' };
    case 'overdue': return { key: 'overdue', fallback: '결제 기한 경과', color: '#DC2626' };
    case 'canceled': return { key: 'canceled', fallback: '취소', color: '#DC2626' };
    case 'refunded': return { key: 'refunded', fallback: '환불', color: '#DC2626' };
    case 'tax_issued':
      return kind === 'cash'
        ? { key: 'cash_issued', fallback: '현금영수증 발행', color: '#6B21A8' }
        : { key: 'tax_issued', fallback: '세금계산서 발행', color: '#6B21A8' };
    case 'commented':
      if (kind === 'payment_notified') return { key: 'payment_alert', fallback: '송금 완료 알림', color: '#F59E0B' };
      if (kind === 'correction') return { key: 'correction', fallback: '증빙 정정', color: '#DC2626' };
      return { key: 'commented', fallback: '코멘트', color: '#94A3B8' };
    default: return { key: type, fallback: type, color: '#94A3B8' };
  }
}

export default function InvoiceDetailDrawer({ invoice: initialInvoice, onClose, onChanged, onEdit }: Props) {
  const { t } = useTranslation('qbill');
  const { user } = useAuth();
  // 운영 #274 — 권한 판정은 invoiceCaps 단일 착지점에서만. 버튼마다 조건을 흩뿌리면
  //   다음에 추가되는 버튼이 또 빠진다(실제로 8개 중 3개가 빠져 고객 화면에 노출됐다).
  const viewer = invoiceViewerOf(user);
  const caps = invoiceCapsOf(viewer);
  // #91 — 결제 완료 마킹(상태 변경)은 백엔드에서 owner/platform_admin 전용
  const isOwner = caps.canMarkPaid;
  const navigate = useNavigate();
  const [copiedAcct, setCopiedAcct] = useState(false);
  const [copiedMemo, setCopiedMemo] = useState(false);
  const [chatConvId, setChatConvId] = useState<number | null>(null);
  const [corrections, setCorrections] = useState<ApiReceiptCorrection[]>([]);
  const [statusHistory, setStatusHistory] = useState<ApiInvoiceStatusEvent[]>([]);
  const [timeline, setTimeline] = useState<ApiBillEvent[]>([]);
  const { formatDateTime } = useTimeFormat();
  const [invoice, setInvoice] = useState<ApiInvoice | null>(initialInvoice);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [deleting, setDeleting] = useState(false);

  // 복사 — 문서·업무와 같은 계약. 만든 뒤 **그 청구서를 연다**(어디 갔는지 찾게 만들지 않는다).
  const [dupBusy, setDupBusy] = useState(false);
  const handleDuplicate = async () => {
    if (!invoice || dupBusy) return;
    setDupBusy(true);
    try {
      const copy = await duplicateInvoice(invoice.business_id, invoice.id);
      onChanged?.();
      setInvoice(copy);       // 복사본으로 갈아 끼운다 — 드로어가 그대로 그 청구서를 보여준다
    } catch (e) {
      setConfirm({
        open: true,
        title: t('detail.duplicate.failedTitle', { defaultValue: '복사하지 못했습니다' }) as string,
        message: (e as Error).message || (t('detail.duplicate.failed', { defaultValue: '잠시 후 다시 시도해주세요.' }) as string),
        tone: 'default',
        onConfirm: async () => {},
      });
    } finally { setDupBusy(false); }
  };

  const handleDelete = () => {
    if (!invoice) return;
    setConfirm({
      open: true,
      title: t('detail.delete.title', { defaultValue: '청구서를 삭제할까요?' }) as string,
      message: t('detail.delete.message', { defaultValue: '되돌릴 수 없습니다. 발송된 청구서는 삭제 대신 "취소" 처리하세요.' }) as string,
      tone: 'danger',
      onConfirm: async () => {
        if (deleting) return;
        setDeleting(true);
        try {
          await deleteInvoice(invoice.business_id, invoice.id);
          setConfirm(null);
          onChanged?.();
          onClose();
        } catch (e) {
          console.error('[InvoiceDetailDrawer] delete error:', e);
          setConfirm(null);
        } finally { setDeleting(false); }
      },
    });
  };
  const [taxModal, setTaxModal] = useState<{ installmentId: number | null; kind?: 'tax' | 'cash' } | null>(null);
  const [taxNoInput, setTaxNoInput] = useState('');
  const [taxFile, setTaxFile] = useState<File | null>(null);
  const [taxFileDropOver, setTaxFileDropOver] = useState(false); // #77 — 발행 파일 첨부
  const [remindBusy, setRemindBusy] = useState(false);
  const [remindNote, setRemindNote] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewNote, setPreviewNote] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const [resendBusy, setResendBusy] = useState(false);
  const [resendNote, setResendNote] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [overdueNotifyBusy, setOverdueNotifyBusy] = useState(false);
  // 발송 진행을 실시간으로 받는다 — 발송은 백그라운드로 도는데 드로어가 구독을 안 하면
  //   사용자는 드로어를 닫았다 열어야 결과를 본다(그때까지는 "보내는 중" 그대로).
  //   ★ 이 청구서 것만 반영한다. 남의 청구서 이벤트로 화면을 다시 그리면
  //     보고 있던 자리가 흔들린다(memory feedback_background_refresh_must_not_repaint).
  useEffect(() => {
    // 방송은 신호(id)만 온다(2026-10-09 보안점검 — 금액·고객을 워크스페이스 방에 싣지 않는다) → 내 권한으로 다시 읽는다.
    const off = onSocket<{ id?: number; business_id?: number }>('invoice:updated', (data) => {
      if (!data || !invoice || Number(data.id) !== Number(invoice.id)) return;
      getInvoice(invoice.business_id, invoice.id)
        .then((fresh) => setInvoice((prev) => (prev && prev.id === fresh.id ? { ...prev, ...fresh } : prev)))
        .catch(() => { /* 보던 내용 유지 */ });
    });
    // 이 청구서 고객을 Q sale·고객 상세에서 고치면 받는 쪽 칸(상호·번호·대표·주소·발송 메일)을 다시 읽는다
    const offClient = onSocket<{ id?: number }>('client:updated', (data) => {
      if (!data || !invoice || !invoice.client_id || Number(data.id) !== Number(invoice.client_id)) return;
      getInvoice(invoice.business_id, invoice.id)
        .then((fresh) => setInvoice((prev) => (prev && prev.id === fresh.id ? { ...prev, ...fresh } : prev)))
        .catch(() => { /* 보던 내용 유지 */ });
    });
    return () => { off(); offClient(); };
    // invoice.id·client_id 만 의존한다 — invoice 전체를 넣으면 setInvoice 마다 구독이 재생성된다
  }, [invoice?.id, invoice?.client_id]);

  // 발송(draft → sent) 중복 제출 가드. ★ 훅은 반드시 early return(`if (!invoice) return null`) **위**에
  //   선언한다 — 이 드로어는 InvoicesTab 에서 invoice={selected|null} 로 **항상 mount** 되므로,
  //   아래쪽에 두면 열리는 순간 훅 개수가 변해 React #310 으로 드로어 전체가 크래시한다.
  const [sendBusy, setSendBusy] = useState(false);

  const onDownloadPdf = async () => {
    if (!invoice || pdfBusy) return;
    setPdfBusy(true);
    setRemindNote(null);
    try {
      await downloadInvoicePdf(invoice.business_id, invoice.id, invoice.invoice_number);
    } catch (e) {
      setRemindNote({ tone: 'warn', text: (e as Error).message || (t('detail.header.actions.pdfError', { defaultValue: 'PDF 생성 실패' }) as string) });
    } finally {
      setPdfBusy(false);
    }
  };

  // 외부에서 invoice prop 변경 시 동기화 + 최신 데이터 fetch
  useEffect(() => {
    setInvoice(initialInvoice);
    setChatConvId(null);
    setCorrections([]);
    setStatusHistory([]);
    setTimeline([]);
    if (initialInvoice) {
      // 상세 fetch (include 풀세트)
      getInvoice(initialInvoice.business_id, initialInvoice.id)
        .then(fresh => setInvoice(fresh))
        .catch(() => {/* fallback to initial */});
      // 증빙 정정 이력 (수정세금계산서/취소) — best-effort
      listInvoiceCorrections(initialInvoice.business_id, initialInvoice.id)
        .then(setCorrections)
        .catch(() => setCorrections([]));
      // 운영 #274 — 상태이력·타임라인은 **내부 정보**다. 고객에게는 백엔드가 403 을 주므로
      //   호출 자체를 하지 않는다(무의미한 403 을 매번 만들지 않는다).
      if (caps.canViewInternalHistory) {
        // 상태 변경 이력 (기본 히스토리) — best-effort
        getInvoiceStatusHistory(initialInvoice.business_id, initialInvoice.id)
          .then(setStatusHistory)
          .catch(() => setStatusHistory([]));
        // Q Bill 이벤트 타임라인 (생애주기) — best-effort
        getInvoiceTimeline(initialInvoice.business_id, initialInvoice.id)
          .then(setTimeline)
          .catch(() => setTimeline([]));
      }
      // 발송된 청구서면 연결된 채팅방 자동 검색 (best-effort)
      if (initialInvoice.client_id && (initialInvoice.status === 'sent' || initialInvoice.status === 'partially_paid' || initialInvoice.status === 'paid' || initialInvoice.status === 'overdue')) {
        findConversationForClient(initialInvoice.business_id, initialInvoice.client_id, initialInvoice.project_id || undefined)
          .then(r => { if (r?.conversation?.id) setChatConvId(r.conversation.id); })
          .catch(() => {/* noop */});
      }
    }
    // ★ caps.canViewInternalHistory 를 조건으로 썼으므로 deps 에도 넣는다.
    //   가드 변수를 만들고 deps 를 안 좁히면 스스로 무력화된다(박제된 함정).
  }, [initialInvoice?.id, initialInvoice?.client_id, initialInvoice?.project_id, initialInvoice?.status, caps.canViewInternalHistory]);

  if (!invoice) return null;
  const client = invoice.Client || invoice.client;
  // 받는 쪽 — 서버 services/invoiceRecipient 가 계산한 값(발송·PDF 와 같은 함수)을 그대로 그린다.
  //   목록 행으로 먼저 그릴 때(상세 응답 전)는 같은 순서로 임시 계산 — 등록 고객이면 지금 고객 값이 먼저,
  //   청구서에 적힌 값은 빈자리만. 옛 화면은 청구서 값을 먼저 읽어 Q sale 에서 고친 상호가 여기만 옛 값이었다.
  const rcp = invoice.recipient || (client ? {
    name: client.biz_name || invoice.recipient_business_name || client.company_name || client.display_name || null,
    tax_id: client.biz_tax_id || invoice.recipient_business_number || null,
    ceo: client.biz_ceo || null,
    address: client.biz_address || client.biz_address_en || null,
    email: client.tax_invoice_email || client.billing_contact_email || (client as { invite_email?: string }).invite_email || invoice.recipient_email || null,
  } : {
    name: invoice.recipient_business_name || null, tax_id: invoice.recipient_business_number || null,
    ceo: null, address: null, email: invoice.recipient_email || null,
  });
  const sendEmail = rcp.email;
  const sc = invoiceStatusColor(invoice.status);
  const grandTotal = Number(invoice.grand_total || 0);
  const paidAmount = Number(invoice.paid_amount || 0);
  const outstanding = grandTotal - paidAmount;
  const isSplit = invoice.installment_mode === 'split';
  const sourcePost = invoice.sourcePost;
  const items = invoice.items || [];
  const installments = invoice.installments || [];
  const bank = invoice.bank_snapshot || {};
  const subtotal = Number(invoice.subtotal ?? invoice.total_amount ?? 0);
  const vatAmount = Number(invoice.tax_amount || 0);
  const vatRate = Number(invoice.vat_rate || 0);
  // 세금 표기 — 항목 금액이 세금 포함가/별도가인지 표 머리에, 세율은 정수로 자르지 않는다(2026-10-24)
  const taxLabel = (invoice.tax_label && invoice.tax_label.trim()) || (t('tax.defaultLabel') as string);   // 훅 아님 — 위에 이른 return 이 있다
  const itemBasis = vatAmount > 0 ? ` (${t(invoice.tax_mode === 'inclusive' ? 'tax.tag.included' : 'tax.tag.excluded', { label: taxLabel })})` : '';

  const refresh = async () => {
    try {
      const fresh = await getInvoice(invoice.business_id, invoice.id);
      setInvoice(fresh);
      onChanged?.();
      // 드로어 내 액션(발송·결제·증빙 등) 후 타임라인·정정·상태이력 즉시 갱신
      getInvoiceTimeline(invoice.business_id, invoice.id).then(setTimeline).catch(() => {/* keep */});
      getInvoiceStatusHistory(invoice.business_id, invoice.id).then(setStatusHistory).catch(() => {/* keep */});
      listInvoiceCorrections(invoice.business_id, invoice.id).then(setCorrections).catch(() => {/* keep */});
    } catch {/* noop */}
  };

  // 재무 헬퍼는 throw 함(403 owner_only·400 등) — catch 없으면 uncaught rejection + 사용자 피드백 0.
  //   서버 거절 코드는 invoiceErrorText 로 옮긴다 — 원문(영어)을 그대로 띄우던 것(2026-10-16 신고).
  const financeErr = (e: unknown) => setRemindNote({ tone: 'warn', text: invoiceErrorText(e, t) || (t('detail.financeError', { defaultValue: '처리에 실패했습니다' }) as string) });
  const handleMarkPaid = async (installmentId: number) => {
    if (busy) return;
    setBusy(true); setRemindNote(null);
    try { await markInstallmentPaid(invoice.business_id, invoice.id, installmentId, { paid_at: new Date().toISOString() }); await refresh(); }
    catch (e) { financeErr(e); }
    finally { setBusy(false); }
  };
  const handleUnmarkPaid = async (installmentId: number) => {
    if (busy) return;
    setBusy(true); setRemindNote(null);
    try { await unmarkInstallmentPaid(invoice.business_id, invoice.id, installmentId); await refresh(); }
    catch (e) { financeErr(e); }
    finally { setBusy(false); }
  };
  // Q Bill — 단일 invoice 결제 취소 (실수로 결제 확인한 것 되돌림)
  const handleUnmarkInvoicePaid = async () => {
    if (busy) return;
    setBusy(true); setRemindNote(null);
    try { await unmarkInvoicePaid(invoice.business_id, invoice.id); await refresh(); }
    catch (e) { financeErr(e); }
    finally { setBusy(false); }
  };
  const handleMarkTax = (installmentId: number) => {
    setTaxNoInput(''); setTaxFile(null);
    setTaxModal({ installmentId, kind: 'tax' });
  };
  // 분할 세금계산서 발행 방식 확정 — 선택 자체가 결과인 액션(저장 버튼 없음). 서버가 잠금(409)을 판정한다.
  const handleIssueMode = async (mode: ReceiptIssueMode) => { // autosave-exempt: 두 값 중 고르는 즉시 확정되는 액션
    if (busy || !invoice.receipt_issue || invoice.receipt_issue.mode === mode && invoice.receipt_issue.by === 'issuer') return;
    setBusy(true);
    try { await setReceiptIssueMode(invoice.business_id, invoice.id, mode); await refresh(); }
    catch (e) { financeErr(e); }
    finally { setBusy(false); }
  };
  const handleMarkInvoiceReceipt = (kind: 'tax' | 'cash') => {
    setTaxNoInput(''); setTaxFile(null);
    setTaxModal({ installmentId: null, kind });
  };
  const submitTaxNo = async () => {
    if (!taxModal || !taxNoInput.trim() || busy) return;
    setBusy(true);
    try {
      // #77 — 발행 파일(선택) 업로드 → file_id
      let fileId: number | undefined;
      if (taxFile) {
        const fd = new FormData();
        fd.append('file', taxFile);
        const ur = await apiFetch(`/api/files/${invoice.business_id}`, { method: 'POST', body: fd });
        const uj = await ur.json();
        if (!uj.success || !uj.data?.id) throw new Error(uj.message || 'file_upload_failed');
        fileId = Number(uj.data.id);
      }
      if (taxModal.installmentId != null) {
        await markInstallmentTaxInvoice(invoice.business_id, invoice.id, taxModal.installmentId, { tax_invoice_no: taxNoInput.trim(), file_id: fileId });
      } else if (taxModal.kind === 'cash') {
        await markInvoiceCashReceipt(invoice.business_id, invoice.id, { cash_receipt_no: taxNoInput.trim(), file_id: fileId });
      } else {
        await markInvoiceTaxInvoice(invoice.business_id, invoice.id, { tax_invoice_no: taxNoInput.trim(), file_id: fileId });
      }
      setTaxModal(null);
      setTaxNoInput(''); setTaxFile(null);
      await refresh();
    } catch (e) { financeErr(e); }
    finally { setBusy(false); }
  };
  const doCancelInst = async (installmentId: number) => {
    if (busy) return;
    setBusy(true); setRemindNote(null);
    try { await cancelInstallment(invoice.business_id, invoice.id, installmentId); await refresh(); }
    catch (e) { financeErr(e); }
    finally { setBusy(false); }
  };
  const handleCancelInst = (installmentId: number) => {
    setConfirm({
      open: true,
      title: t('detail.confirm.cancelInstallmentTitle', { defaultValue: '회차 취소' }) as string,
      message: t('detail.confirm.cancelInstallmentMsg', { defaultValue: '이 회차를 취소하시겠습니까? 결제 완료된 회차는 취소할 수 없습니다.' }) as string,
      tone: 'danger',
      onConfirm: () => { setConfirm(null); doCancelInst(installmentId); },
    });
  };
  const doCancelInvoice = async () => {
    if (busy) return;
    setBusy(true);
    try { await updateInvoiceStatus(invoice.business_id, invoice.id, 'canceled'); await refresh(); }
    finally { setBusy(false); }
  };
  const handleCancelInvoice = () => {
    setConfirm({
      open: true,
      title: t('detail.confirm.cancelInvoiceTitle', { defaultValue: '청구서 취소' }) as string,
      message: t('detail.confirm.cancelInvoiceMsg', { defaultValue: '이 청구서를 취소 상태로 변경하시겠습니까?' }) as string,
      tone: 'danger',
      onConfirm: () => { setConfirm(null); doCancelInvoice(); },
    });
  };
  // ── 발송 (draft → sent) ──────────────────────────────────────────────
  //   여태 발송은 **편집 모달 안에서만** 가능했다 (모달의 "임시저장 아님" 저장 경로).
  //   그래서 정기청구 draft_review 알림이 "검토 후 발송해주세요" 라며 이 드로어를 열어주는데
  //   정작 여기엔 발송 버튼이 없어, 보내려면 반드시 편집을 거쳐야 했다 (운영 피드백 2026-08-03).
  //   권한은 재무 액션 정책대로 owner 만 (서버도 assertInvoiceMutationOwner 로 강제).
  //   (sendBusy 훅 선언은 위 useState 블록 — early return 위 — 에 있다)
  // 수신처가 없으면 보낼 곳이 없다 — 버튼을 비활성화하고 이유를 붙인다.
  const canSendTo = !!(invoice.client_id || invoice.recipient_email);
  const doSendInvoice = async () => {
    if (sendBusy) return;
    setSendBusy(true); setRemindNote(null);
    try {
      // 채팅으로는 보내지 않는다 — 대화방이 없으면 «채팅 · 실패» 만 남고, 있으면 고객은 «확인 필요» 로 안다(2026-10-23)
      await sendInvoice(invoice.business_id, invoice.id, { send_email: true, send_chat: false });
      await refresh();
      onChanged?.();
    }
    // 위 :201 주석의 규칙 — 재무 헬퍼는 throw 한다(403 owner_only·400 invalid_state 등).
    //   catch 가 없으면 다른 탭이 먼저 발송했을 때 스피너만 풀리고 draft 인 채로 침묵한다.
    catch (e) { financeErr(e); }
    finally { setSendBusy(false); }
  };
  const handleSendInvoice = () => {
    setConfirm({
      open: true,
      title: t('detail.confirm.sendTitle', { defaultValue: '청구서 발송' }) as string,
      // 외부 발송 확인은 보낼 주소를 적는다(CLAUDE.md «외부 발송은 확인을 받는다») — 주소가 없으면 메일이 안 나간다는 것을 미리 말한다.
      //   예전엔 «고객에게 보냅니다» 뿐이라, 메일 없는 고객(계정만 연결)에게 누르면 메일이 조용히 실패로 남았다(2026-11-03 실측).
      message: (sendEmail
        ? t('detail.confirm.sendMsgTo', { email: sendEmail, defaultValue: '{{email}} 로 청구서 메일을 보냅니다. 보낸 뒤에는 되돌릴 수 없습니다. 계속할까요?' })
        : t('detail.confirm.sendMsgNoEmail', { defaultValue: '이 고객은 이메일 주소가 없어 메일은 나가지 않습니다. 계속할까요?' })) as string,
      onConfirm: () => { setConfirm(null); doSendInvoice(); },
    });
  };

  const doMarkInvoicePaid = async () => {
    if (busy) return;
    setBusy(true);
    try { await updateInvoiceStatus(invoice.business_id, invoice.id, 'paid'); await refresh(); }
    catch (e) { financeErr(e); }
    finally { setBusy(false); }
  };
  const handleMarkInvoicePaid = () => {
    setConfirm({
      open: true,
      title: t('detail.confirm.markPaidTitle', { defaultValue: '결제 완료 처리' }) as string,
      message: t('detail.confirm.markPaidMsg', { defaultValue: '입금을 확인했다면 이 청구서를 결제 완료로 표시합니다. 계속할까요?' }) as string,
      tone: 'default',
      onConfirm: () => { setConfirm(null); doMarkInvoicePaid(); },
    });
  };
  const handleSendPreview = async () => {
    if (!invoice || previewBusy) return;
    setPreviewBusy(true);
    setPreviewNote(null);
    try {
      const r = await sendInvoicePreview(invoice.business_id, invoice.id);
      // ★ 발송은 백그라운드다 — "보냈어요" 는 아직 사실이 아니다(memory feedback_new_behavior_makes_copy_lie)
      setPreviewNote({ tone: 'ok', text: t('detail.preview.queued', { defaultValue: '내 이메일({{to}})로 보내는 중입니다. 잠시 뒤 메일함을 확인해 주세요', to: r.to }) as string });
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      setPreviewNote({
        tone: 'warn',
        text: msg.includes('no_email')
          ? (t('detail.preview.noEmail', { defaultValue: '내 계정 이메일이 없어 보낼 수 없어요' }) as string)
          : (t('detail.preview.failed', { defaultValue: '미리보기 발송에 실패했어요. 잠시 후 다시 시도해 주세요' }) as string),
      });
    } finally {
      setPreviewBusy(false);
    }
  };
  const handleSendReminder = async () => {
    if (!invoice || remindBusy) return;
    setRemindBusy(true);
    setRemindNote(null);
    try {
      await sendInvoiceReminder(invoice.business_id, invoice.id);
      setRemindNote({ tone: 'ok', text: t('detail.reminder.sent', { defaultValue: '독촉 메일을 보냈습니다' }) as string });
      await refresh();
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      if (msg.includes('cooldown')) {
        setRemindNote({ tone: 'warn', text: t('detail.reminder.cooldown', { defaultValue: '최근에 보냈어요. 잠시 후 다시 시도해 주세요' }) as string });
      } else if (msg.includes('no_recipient')) {
        setRemindNote({ tone: 'warn', text: t('detail.reminder.noRecipient', { defaultValue: '고객 이메일이 없어 보낼 수 없어요' }) as string });
      } else {
        setRemindNote({ tone: 'warn', text: t('detail.reminder.failed', { defaultValue: '발송에 실패했어요. 잠시 후 다시 시도해 주세요' }) as string });
      }
    } finally {
      setRemindBusy(false);
    }
  };
  const handleToggleOverdueNotify = async () => {
    if (!invoice || overdueNotifyBusy) return;
    setOverdueNotifyBusy(true);
    try {
      await setInvoiceOverdueNotify(invoice.business_id, invoice.id, Boolean(invoice.meta?.overdue_notify_off));
      await refresh();
    } catch {
      setRemindNote({ tone: 'warn', text: t('detail.overdueNotify.failed', { defaultValue: '알림 설정을 바꾸지 못했어요. 잠시 후 다시 시도해 주세요' }) as string });
    } finally {
      setOverdueNotifyBusy(false);
    }
  };
  const handleResend = async () => {
    if (!invoice || resendBusy) return;
    setResendBusy(true);
    setResendNote(null);
    try {
      const r = await resendInvoice(invoice.business_id, invoice.id);
      // 백그라운드 발송 — 결과는 위 발송 상태 줄이 말한다
      setResendNote({ tone: 'ok', text: t('detail.resend.queued', { to: r.to, defaultValue: `${r.to} 로 다시 보내는 중입니다` }) as string });
      await refresh();
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      if (msg.includes('no_recipient')) {
        setResendNote({ tone: 'warn', text: t('detail.resend.noRecipient', { defaultValue: '고객 이메일이 없어 보낼 수 없어요' }) as string });
      } else if (msg.includes('cooldown') || msg.includes('rate')) {
        setResendNote({ tone: 'warn', text: t('detail.resend.cooldown', { defaultValue: '최근에 보냈어요. 잠시 후 다시 시도해 주세요' }) as string });
      } else {
        setResendNote({ tone: 'warn', text: t('detail.resend.failed', { defaultValue: '재발송에 실패했어요. 잠시 후 다시 시도해 주세요' }) as string });
      }
    } finally {
      setResendBusy(false);
    }
  };

  const APP_URL = window.location.origin;
  const shareUrl = invoice.share_token ? `${APP_URL}/public/invoices/${invoice.share_token}` : null;

  const copyAccount = () => {
    if (!bank.account_number) return;
    navigator.clipboard.writeText(String(bank.account_number)).then(() => { setCopiedAcct(true); setTimeout(() => setCopiedAcct(false), 1500); }).catch(() => {/* noop */});
  };
  const copyShareLink = () => {
    if (!shareUrl) return;
    navigator.clipboard.writeText(shareUrl).then(() => { setCopiedMemo(true); setTimeout(() => setCopiedMemo(false), 1500); }).catch(() => {/* noop */});
  };

  return (
    <DetailDrawer
      open={!!invoice}
      onClose={onClose}
      ariaLabel={t('detail.confirm.aria', { number: invoice.invoice_number, defaultValue: '청구서 {{number}}' }) as string}
    >
      {/* ─── 헤더 ─── */}
      <DrawerHeader>
        <HeaderTop>
          {/* 폰·태블릿은 전면 패널이라 ✕ 보다 «뒤로» 로 읽힌다 — 공용 DetailDrawer.Header 와 같은 자리·모양(2026-10-13).
              이 화면만 공용 머리를 안 써서 뒤로 버튼이 없었다. */}
          <BackBtn type="button" onClick={onClose} aria-label={t('common.back', { defaultValue: '뒤로' }) as string} data-testid="invoice-detail-back">
            <BackChevron />
          </BackBtn>
          <NumWrap>
            <NumBadge>{invoice.invoice_number}</NumBadge>
            <StatusBadge $bg={sc.bg} $fg={sc.fg}>
              <StatusDot $color={sc.dot} />
              {t(`invoices.status.${invoice.status}`)}
            </StatusBadge>
          </NumWrap>
          <CloseBtn onClick={onClose} aria-label={t('common.close') as string}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </CloseBtn>
        </HeaderTop>
        <HeaderTitle>{invoice.title}</HeaderTitle>
        {invoice.notes && <HeaderSub>{invoice.notes}</HeaderSub>}
        <RecurringBillingNote recurring={invoice.recurring} showEditScope />

        {/* 액션 바 — 운영 #274: **블록 단위** 분기.
            버튼 단위로 조건을 달면 다음에 추가되는 버튼이 또 새 나간다.
            고객(recipient)에게는 이 블록을 통째로 그리지 않고 아래 수신자 액션바를 대신 그린다. */}
        {caps.showIssuerActions && (<>
        <ActionRow>
          {(invoice.status === 'draft' || invoice.status === 'canceled') && onEdit && (
            <ActionBtn onClick={() => { const id = invoice.id; onClose(); onEdit(id); }}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              {invoice.status === 'canceled'
                ? t('detail.header.actions.editReissue', { defaultValue: '편집·재발행' }) as string
                : t('detail.header.actions.edit', { defaultValue: '편집' }) as string}
            </ActionBtn>
          )}
          {/* 복사 — 문서·업무와 **같은 계약**(내용만, 이력은 두고 온다)·같은 아이콘.
              발행된 청구서도 복사할 수 있다: 다음 달 같은 내용으로 다시 청구하는 것이 흔한 일이다. */}
          <ActionBtn
            data-testid="invoice-duplicate"
            onClick={handleDuplicate}
            disabled={dupBusy}
            title={t('detail.header.actions.duplicateHint', { defaultValue: '같은 내용으로 새 청구서 만들기 (번호는 새로 매겨지고 발행·결제·증빙 이력은 복사되지 않습니다)' }) as string}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            {dupBusy
              ? t('detail.header.actions.duplicating', { defaultValue: '복사 중…' }) as string
              : t('detail.header.actions.duplicate', { defaultValue: '복사' }) as string}
          </ActionBtn>
          {/* 발송 — draft 를 고객에게 보낸다. 편집을 거치지 않고 여기서 바로. */}
          {isOwner && invoice.status === 'draft' && (
            <ActionBtn
              onClick={handleSendInvoice}
              disabled={sendBusy || !canSendTo}
              $primary
              title={canSendTo
                ? t('detail.send.hint', { defaultValue: '고객에게 청구서를 발송합니다' }) as string
                : t('detail.send.noRecipient', { defaultValue: '받는 사람이 없어 발송할 수 없습니다' }) as string}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
              {sendBusy
                ? t('detail.send.sending', { defaultValue: '보내는 중…' }) as string
                : t('detail.send.action', { defaultValue: '발송' }) as string}
            </ActionBtn>
          )}
          {isOwner && invoice.status === 'draft' && (
            <ActionBtn onClick={handleSendPreview} disabled={previewBusy} title={t('detail.preview.hint', { defaultValue: '고객에게 보내기 전 내 이메일로 미리보기 발송' }) as string}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>
              {previewBusy
                ? t('detail.preview.busy', { defaultValue: '보내는 중…' }) as string
                : t('detail.preview.btn', { defaultValue: '나에게 미리보기' }) as string}
            </ActionBtn>
          )}
          {(invoice.status === 'draft' || invoice.status === 'canceled') && (
            <ActionBtn onClick={handleDelete} style={{ color: '#DC2626', borderColor: '#FECACA' }}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
              {t('detail.header.actions.delete', { defaultValue: '삭제' }) as string}
            </ActionBtn>
          )}
          <ActionBtn onClick={copyShareLink} disabled={!shareUrl}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.72"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.72-1.72"/></svg>
            {copiedMemo ? t('detail.header.actions.linkCopied') : t('detail.header.actions.copyLink')}
          </ActionBtn>
          <ActionBtn onClick={onDownloadPdf} disabled={pdfBusy}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><polyline points="9 15 12 12 15 15"/></svg>
            {pdfBusy ? t('detail.header.actions.pdfBusy', { defaultValue: 'PDF 생성 중…' }) : t('detail.header.actions.downloadPdf', 'PDF 다운로드')}
          </ActionBtn>
          {chatConvId && (
            <ActionBtn onClick={() => { onClose(); navigate(`/talk/${chatConvId}`); }} title={t('detail.header.actions.goChatHint', '이 청구서가 공유된 채팅방으로') as string}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
              {t('detail.header.actions.goChat', '채팅방 가기')}
            </ActionBtn>
          )}
          {isOwner && !isSplit && (invoice.status === 'sent' || invoice.status === 'partially_paid' || invoice.status === 'overdue') && (
            <ActionBtn
              onClick={handleMarkInvoicePaid}
              disabled={busy}
              $primary
              title={t('detail.markPaid.hint', { defaultValue: '입금 확인 후 결제 완료로 표시' }) as string}
            >
              <CheckIcon size={13} style={{ verticalAlign: '-1px' }} />
              {t('detail.markPaid.action', { defaultValue: '결제 완료' })}
            </ActionBtn>
          )}
          {/* 단일 invoice 결제 취소 — 실수로 결제 확인한 것 되돌림 (paid → sent + payment 회수) */}
          {isOwner && !isSplit && invoice.status === 'paid' && (
            <ActionBtn
              onClick={handleUnmarkInvoicePaid}
              disabled={busy}
              title={t('detail.unmarkPaid.hint', { defaultValue: '결제 완료를 취소하고 미결제로 되돌립니다' }) as string}
            >
              {t('detail.unmarkPaid.action', { defaultValue: '결제 취소' })}
            </ActionBtn>
          )}
          {invoice.status !== 'draft' && invoice.status !== 'canceled' && (invoice.client_id || invoice.recipient_email) && (
            <ActionBtn
              onClick={handleResend}
              disabled={resendBusy}
              title={invoice.meta?.last_resent_at
                ? t('detail.resend.lastSent', { days: daysSinceIso(invoice.meta.last_resent_at), defaultValue: '최근 재발송함' }) as string
                : t('detail.resend.hint', { defaultValue: '원본 청구서 메일(PDF 포함)을 고객에게 다시 보냅니다 — 독촉 아님' }) as string}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/></svg>
              {resendBusy ? t('detail.resend.sending', { defaultValue: '보내는 중…' }) : t('detail.resend.action', { defaultValue: '재발송' })}
            </ActionBtn>
          )}
          {(invoice.status === 'sent' || invoice.status === 'partially_paid' || invoice.status === 'overdue') && invoice.client_id && (
            <ActionBtn
              onClick={handleSendReminder}
              disabled={remindBusy}
              title={invoice.meta?.last_reminder_at
                ? t('detail.reminder.lastSent', { days: daysSinceIso(invoice.meta.last_reminder_at), defaultValue: '최근 발송함' }) as string
                : t('detail.reminder.hint', { defaultValue: '고객에게 결제 안내 메일을 보냅니다' }) as string}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
              {remindBusy ? t('detail.reminder.sending', { defaultValue: '보내는 중…' }) : t('detail.reminder.action', { defaultValue: '결제 독촉 보내기' })}
            </ActionBtn>
          )}
          {invoice.status !== 'canceled' && (
            <ActionBtn onClick={handleCancelInvoice} disabled={busy}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
              {t('detail.header.actions.cancel')}
            </ActionBtn>
          )}
        </ActionRow>
        {/* 발송 진행 — 서버가 백그라운드로 보내며 갱신하고 socket 으로 밀어준다.
            누르자마자 응답이 오므로(51ms 실측), 진행 상황은 여기서 봐야 한다. */}
        {(invoice.meta?.email_delivery || invoice.meta?.chat_delivery) && (
          <DeliveryRow>
            {invoice.meta?.chat_delivery && (
              <DeliveryChip $tone={deliveryTone(invoice.meta.chat_delivery.status)}>
                {isDeliveryInFlight(invoice.meta.chat_delivery) && <TinySpinner aria-hidden />}
                {t('detail.delivery.chat', { defaultValue: '채팅' })} · {deliveryLabel(invoice.meta.chat_delivery, (k, d) => t(`detail.${k}`, { defaultValue: d }) as string)}
              </DeliveryChip>
            )}
            {invoice.meta?.email_delivery && (
              <DeliveryChip $tone={deliveryTone(invoice.meta.email_delivery.status)}>
                {isDeliveryInFlight(invoice.meta.email_delivery) && <TinySpinner aria-hidden />}
                {t('detail.delivery.email', { defaultValue: '메일' })} · {deliveryLabel(invoice.meta.email_delivery, (k, d) => t(`detail.${k}`, { defaultValue: d }) as string)}
                {invoice.meta.email_delivery.to ? ` (${invoice.meta.email_delivery.to})` : ''}
              </DeliveryChip>
            )}
            {/* 발송이 실패했으면 그 자리에서 바로 신고할 수 있어야 한다.
                고객에게 돈을 청구하는 일이라 "왜 안 갔는지" 를 우리가 빨리 알아야 한다. */}
            {(invoice.meta?.email_delivery?.status === 'failed' || invoice.meta?.chat_delivery?.status === 'failed') && (
              <ReportProblemLink context={{
                area: 'qbill', action: 'invoice_send',
                entity_type: 'invoice', entity_id: invoice.id,
                code: invoice.meta?.email_delivery?.reason || invoice.meta?.chat_delivery?.reason,
                message: t('detail.delivery.reportMsg', { invoiceNumber: invoice.invoice_number, defaultValue: '{{invoiceNumber}} 발송 실패' }) as string,
              }} />
            )}
          </DeliveryRow>
        )}
        {remindNote && <RemindNote $tone={remindNote.tone}>{remindNote.text}</RemindNote>}
        {resendNote && <RemindNote $tone={resendNote.tone}>{resendNote.text}</RemindNote>}
        {previewNote && <RemindNote $tone={previewNote.tone}>{previewNote.text}</RemindNote>}
        {(invoice.status === 'sent' || invoice.status === 'partially_paid' || invoice.status === 'overdue') && (
          <OverdueNotifyRow>
            <span>
              {invoice.meta?.overdue_notify_off
                ? t('detail.overdueNotify.offHint', { defaultValue: '마감이 지나도 알리지 않습니다. 독촉 메일은 위 버튼으로만 나갑니다.' })
                : t('detail.overdueNotify.onHint', { defaultValue: '마감이 지나면 독촉 메일을 보낼지 알림으로 물어봅니다. 자동 발송은 하지 않습니다.' })}
            </span>
            <LinkBtn type="button" onClick={handleToggleOverdueNotify} disabled={overdueNotifyBusy}>
              {invoice.meta?.overdue_notify_off
                ? t('detail.overdueNotify.turnOn', { defaultValue: '알림 다시 받기' })
                : t('detail.overdueNotify.turnOff', { defaultValue: '알림 끄기' })}
            </LinkBtn>
          </OverdueNotifyRow>
        )}
        </>)}

        {/* 운영 #274 — 수신자(고객) 액션바. 발행자 액션과 **다른 블록**이라 서로 섞이지 않는다. */}
        {viewer === 'recipient' && (
          <ActionRow>
            {shareUrl && (
              // ★ 공개 결제 페이지 URL 은 위에서 이미 만든 shareUrl 정본을 쓴다.
              //   여기서 경로를 다시 조립하면(`/pay/...`) 라우트가 바뀔 때 조용히 죽는 링크가 된다.
              <ActionBtn onClick={() => window.open(shareUrl, '_blank', 'noopener')}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                {t('detail.recipient.openPayPage', { defaultValue: '결제 안내 페이지 열기' }) as string}
              </ActionBtn>
            )}
            <ActionBtn onClick={onDownloadPdf} disabled={pdfBusy}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              {t('detail.recipient.pdf', { defaultValue: 'PDF 내려받기' }) as string}
            </ActionBtn>
            {chatConvId && (
              <ActionBtn onClick={() => { onClose(); navigate(`/talk?conv=${chatConvId}`); }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
                {t('detail.recipient.chat', { defaultValue: '담당자에게 문의' }) as string}
              </ActionBtn>
            )}
          </ActionRow>
        )}
      </DrawerHeader>

      {/* ─── 본문 (스크롤) ─── */}
      <Body>
        {/* 출처 문서 (계약/견적/SOW/제안) */}
        {sourcePost && (
          <SourceCard>
            <SourceLeft>
              <SourceKindBadge $kind={sourcePost.category || ''}>
                {sourcePost.category ? t(`kind.${sourcePost.category}`, { defaultValue: sourcePost.category }) : t('kind.document', { defaultValue: '문서' })}
              </SourceKindBadge>
              <SourceText>
                <SourceTitle>{sourcePost.title}</SourceTitle>
                {sourcePost.sign?.state === 'completed' && (
                  <SourceSigned>{t('detail.source.signed', { defaultValue: '서명 완료' })}</SourceSigned>
                )}
                <SourceMeta>
                  {t('detail.source.note', { defaultValue: '본 청구서는 위 문서에 따른 청구입니다' })}
                  {sourcePost.shared_at && ` · ${t('detail.source.sharedPrefix', { defaultValue: '공유' })} ${sourcePost.shared_at.split('T')[0]}`}
                </SourceMeta>
              </SourceText>
            </SourceLeft>
            <SourceLink href={`/docs?post=${sourcePost.id}`}>
              {t('detail.source.viewDoc', { defaultValue: '문서 보기' })}
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>
            </SourceLink>
          </SourceCard>
        )}

        {/* 첨부(파일·문서) — 우리 쪽은 붙이기·떼기·«고객에게 보이기», 고객은 보이는 것만(없으면 안 그린다) */}
        <InvoiceAttachmentsField
          key={invoice.id}
          businessId={invoice.business_id}
          invoiceId={invoice.id}
          canEdit={caps.showIssuerActions && invoice.status !== 'canceled'}
          isStaff={caps.showIssuerActions}
          projectId={invoice.project_id ?? null}
          hideWhenEmpty
        />

        {/* 진행 stepper */}
        <ProgressStepper status={invoice.status} />

        {/* 발신 / 수신 */}
        <Parties>
          <PartyCard>
            <PartyLabel>{t('detail.parties.from')}</PartyLabel>
            <PartyName>{bank.account_holder || '—'}</PartyName>
            <PartyMeta>
              <MetaRow><MetaKey>{t('detail.parties.bank', { defaultValue: '은행' })}</MetaKey><MetaVal>{bank.bank_name || '—'}</MetaVal></MetaRow>
            </PartyMeta>
          </PartyCard>
          <PartyCard>
            <PartyLabel>
              {t('detail.parties.to')}
              {!client && <ExtBadge title={t('detail.parties.externalHint', { defaultValue: '내부 고객과 연동되지 않은 외부 청구' }) as string}>{t('detail.parties.external', { defaultValue: '외부' }) as string}</ExtBadge>}
            </PartyLabel>
            <PartyName>{rcp.name || '—'}</PartyName>
            <PartyMeta>
              {/* «발송 이메일» 은 보내는 쪽 안내다 — 청구서를 받은 고객에게 «이메일 없음 · 발송 불가» 를 보이면 뜻이 없다(2026-11-03) */}
              {caps.showIssuerActions && (
                <MetaRow>
                  <MetaKey>{t('detail.parties.sendEmail', { defaultValue: '발송 이메일' }) as string}</MetaKey>
                  <MetaVal>{sendEmail || <Missing>{t('detail.parties.noEmail', { defaultValue: '이메일 없음 · 발송 불가' })}</Missing>}</MetaVal>
                </MetaRow>
              )}
              {client?.is_business ? (
                <>
                  <MetaRow>
                    <MetaKey>{t('detail.parties.taxId')}</MetaKey>
                    <MetaVal>{rcp.tax_id || <Missing>{t('detail.parties.missingInfo')}</Missing>}</MetaVal>
                  </MetaRow>
                  <MetaRow>
                    <MetaKey>{t('detail.parties.rep')}</MetaKey>
                    <MetaVal>{rcp.ceo || '—'}</MetaVal>
                  </MetaRow>
                  <MetaRow>
                    <MetaKey>{t('detail.parties.address')}</MetaKey>
                    <MetaVal>{rcp.address || '—'}</MetaVal>
                  </MetaRow>
                </>
              ) : (
                <MetaRow><MetaKey>{t('detail.parties.country')}</MetaKey><MetaVal>{t('detail.parties.individual')}</MetaVal></MetaRow>
              )}
            </PartyMeta>
          </PartyCard>
        </Parties>

        {/* 날짜 — 발행일·결제 기한·회차 기한. 보낸 청구서도 여기서 바로 고친다(대표만 · 메일 안 감, 2026-12-01) */}
        {caps.showIssuerActions && <InvoiceDatesSection key={invoice.id} invoice={invoice} canEdit={isOwner} onSaved={refresh} />}

        {/* 항목 */}
        <Section>
          <SectionTitle>{t('detail.items.title')}</SectionTitle>
          <ItemTable>
            <ItemHead>
              <ItemHeadCell $col="no">#</ItemHeadCell>
              <ItemHeadCell $col="desc">{t('detail.items.description')}</ItemHeadCell>
              <ItemHeadCell $col="qty">{t('detail.items.qty')}</ItemHeadCell>
              <ItemHeadCell $col="unit">{t('detail.items.unitPrice')}{itemBasis}</ItemHeadCell>
              <ItemHeadCell $col="sub">{t('detail.items.subtotal')}{itemBasis}</ItemHeadCell>
            </ItemHead>
            {items.map((it, idx) => (
              <ItemRow key={it.id}>
                <ItemCell $col="no">{idx + 1}</ItemCell>
                <ItemCell $col="desc">
                  {it.description}
                  {it.detail && <ItemDetailText>{it.detail}</ItemDetailText>}
                  {/* 폰에서는 단가 칸을 접고 여기 한 줄로 — 칸 다섯을 유지하면 금액이 «100,000 / 원» 두 줄로 깨졌다 */}
                  <ItemUnitLine>{it.quantity} × {formatMoney(it.unit_price, invoice.currency)}</ItemUnitLine>
                </ItemCell>
                <ItemCell $col="qty">{it.quantity}</ItemCell>
                <ItemCell $col="unit">{formatMoney(it.unit_price, invoice.currency)}</ItemCell>
                <ItemCell $col="sub">{formatMoney(it.amount, invoice.currency)}</ItemCell>
              </ItemRow>
            ))}
          </ItemTable>

          <Summary>
            <SummaryRow>
              <SumKey>{t('tax.subtotal', { label: taxLabel })}</SumKey>
              <SumVal>{formatMoney(subtotal, invoice.currency)}</SumVal>
            </SummaryRow>
            <SummaryRow data-testid="invoice-detail-tax-line">
              <SumKey>{vatAmount > 0 || vatRate > 0 ? t('tax.taxLine', { label: taxLabel, rate: formatRate(vatRate) }) : t('tax.noTax', { label: taxLabel })}</SumKey>
              <SumVal>{formatMoney(vatAmount, invoice.currency)}</SumVal>
            </SummaryRow>
            <SummaryDiv />
            <SummaryRow>
              <SumKey style={{ fontWeight: 700, color: '#0F172A' }}>{vatAmount > 0 ? t('tax.total', { label: taxLabel }) : t('tax.totalNoTax')}</SumKey>
              <SumVal style={{ fontSize: '1rem', fontWeight: 700 }}>{formatMoney(grandTotal, invoice.currency)}</SumVal>
            </SummaryRow>
            {paidAmount > 0 && (
              <>
                <SummaryRow>
                  <SumKey style={{ color: '#166534' }}>{t('detail.summary.paid')}</SumKey>
                  <SumVal style={{ color: '#166534' }}>{formatMoney(paidAmount, invoice.currency)}</SumVal>
                </SummaryRow>
                {outstanding > 0 && (
                  <SummaryRow>
                    <SumKey style={{ color: '#92400E' }}>{t('detail.summary.outstanding')}</SumKey>
                    <SumVal style={{ color: '#92400E', fontWeight: 700 }}>{formatMoney(outstanding, invoice.currency)}</SumVal>
                  </SummaryRow>
                )}
              </>
            )}
          </Summary>
        </Section>

        {/* 분할 일정 */}
        {isSplit && installments.length > 0 && (
          <Section>
            <SectionTitleRow>
              <SectionTitle>{t('detail.installments.title')}</SectionTitle>
              <SectionMeta>{t('detail.installments.subtitle', { count: installments.length })}</SectionMeta>
            </SectionTitleRow>
            <InstallmentList>
              {installments.map((ins) => (
                <InstallmentRow
                  key={ins.id}
                  ins={ins}
                  currency={invoice.currency}
                  busy={busy}
                  onMarkPaid={handleMarkPaid}
                  onUnmarkPaid={handleUnmarkPaid}
                  onMarkTax={handleMarkTax}
                  taxOnce={invoice.receipt_issue?.mode === 'once'}
                  onCancel={handleCancelInst}
                  // #274 — 회차 ⋮ 메뉴(결제완료·발행 마킹·결제취소·회차취소)는 전부 발행자 액션이다.
                  //   분할 청구서를 받은 고객에게 "결제 완료로 표시" 가 보이면 안 된다.
                  canManage={caps.canMarkPaid}
                />
              ))}
            </InstallmentList>
          </Section>
        )}

        {/* 카드 결제 링크 — 국내 결제 대행사 링크를 단일/회차에 건다(owner). 고객 화면 «카드로 결제» 버튼 */}
        {cardPayLinkVisible(invoice, installments, caps.canMarkPaid) && (
          <Section>
            <CardPayLinkSection invoice={invoice} installments={installments} canEdit={caps.canMarkPaid} onSaved={() => { void refresh(); }} />
          </Section>
        )}

        {/* 입금 안내 */}
        <Section>
          <SectionTitle>{t('detail.bank.title')}</SectionTitle>
          <BankCard>
            <BankRow>
              <BankKey>{t('detail.bank.bank')}</BankKey>
              <BankVal>{bank.bank_name || '—'}</BankVal>
            </BankRow>
            <BankRow>
              <BankKey>{t('detail.bank.account')}</BankKey>
              <BankValRow>
                <BankVal style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>{bank.account_number || '—'}</BankVal>
                {bank.account_number && (
                  <CopyChip onClick={copyAccount}>
                    {copiedAcct ? t('detail.bank.copied') : t('detail.bank.copy')}
                  </CopyChip>
                )}
              </BankValRow>
            </BankRow>
            <BankRow>
              <BankKey>{t('detail.bank.holder')}</BankKey>
              <BankVal>{bank.account_holder || '—'}</BankVal>
            </BankRow>
            {/* 운영 #274 — 은행 "받는 분 통장 표시" 는 한글 5~8자에서 뒷부분이 잘린다.
                옛 문자열(`INV-2026-0042 상호명`)은 번호만 13자라 이름이 나오기도 전에 잘렸다.
                식별번호를 선두에 둔 짧은 코드로 바꾸고, 값은 **서버 계산(payer_code)** 을 쓴다
                — 드로어·공개페이지·메일이 각자 조립하면 갈라진다. */}
            <PayerHint>
              <PayerHintTitle>{t('detail.bank.payerMemoHelp', { defaultValue: '입금자명(보내는 분 표시)에 아래 코드를 넣어 주세요. 은행에 따라 글자 수가 제한되어 짧게 만들었습니다.' }) as string}</PayerHintTitle>
              <PayerCodeEditor
                key={invoice.id}
                invoice={invoice}
                fallbackName={client?.biz_name || client?.company_name || client?.display_name || ''}
                canEdit={caps.showIssuerActions}
                onSaved={(payer_code, label) => setInvoice((prev) => (prev ? {
                  ...prev, payer_code,
                  meta: { ...(prev.meta || {}), payer_label: label || undefined },
                } : prev))}
              />
              {caps.showIssuerActions && invoice.status !== 'canceled' && (
                <PayerHintNote>{t('detail.bank.payerEditNote', { defaultValue: '번호 뒤 이름은 눌러서 바꿀 수 있습니다(예: 경리 담당·약칭).' }) as string}</PayerHintNote>
              )}
              <PayerHintNote>{t('detail.bank.payerMemoNote', { defaultValue: '입금 후 결제 안내 페이지에서 \'송금 완료 알림\'을 보내면 더 빨리 확인됩니다.' }) as string}</PayerHintNote>
            </PayerHint>
          </BankCard>
        </Section>

        {/* 증빙 — 세금계산서 / 현금영수증 */}
        {(client?.is_business || (invoice.receipt_type && invoice.receipt_type !== 'none') || invoice.receipt_profile_effective || invoice.receipt_profile) && (() => {
          // ★ 2026-09-01 — `receipt_profile` 은 **고객이 공개 결제 페이지에서 직접 입력한** 값이다.
          //   계좌이체로만 결제하는 정기 구독 고객은 그 페이지를 거치지 않아 영영 NULL 이라,
          //   여기만 그것을 보고 있어서 사업자 정보가 저장돼 있어도 상자 자체가 안 그려졌다
          //   (Irene: "몇 개월 결제 중인 구독 고객인데 세금계산서 정보가 왜 안 나와?").
          //   서버가 폴백까지 끝낸 값을 쓴다 — 증빙 큐·PDF·메일과 같은 공식(resolveReceiptProfile).
          const rp = invoice.receipt_profile_effective || invoice.receipt_profile;
          const rpSource = invoice.receipt_profile_source
            || (invoice.receipt_profile ? 'customer' : (rp ? 'client' : null));
          // 증빙 종류는 **서버 판정(receipt_kind)** 을 따른다 — 증빙 큐와 같은 단일 원천.
          //   폴백은 옛 응답(파생 필드 없는 캐시/구버전) 대비용.
          const isCash = invoice.receipt_kind
            ? invoice.receipt_kind === 'cash'
            : (invoice.receipt_type === 'cash_receipt' || rp?.biz_type === 'individual');
          // 발행 상태. 'none' 인데 서버가 발행 대상(receipt_kind)이라고 판정했으면 **대기중**으로 본다.
          //   여태 이 분기가 없어 정기 청구서가 "발행 대상 아님" 으로 떴다 (운영 피드백 2026-08-03).
          const rawStatus = isCash ? (invoice.cash_receipt_status || 'none') : invoice.tax_invoice_status;
          const status = (rawStatus === 'none' && invoice.receipt_kind) ? 'pending' : rawStatus;
          const issuedNo = isCash ? invoice.cash_receipt_no : invoice.tax_invoice_external_id;
          // 분할 + 세금계산서: 발행 방식(회차마다 / 완납 뒤 한 번에). 회차마다면 상태는 회차 발행 수로 말한다 —
          //   청구서 단위 상태(tax_invoice_status)는 회차 발행을 모른다.
          const ri = invoice.receipt_issue || null;
          const perInst = !!ri && ri.mode === 'per_installment';
          const liveInsts = installments.filter(i => i.status !== 'canceled');
          const instIssued = liveInsts.filter(i => !!i.tax_invoice_no).length;
          const dueDays = (() => {
            const ds = liveInsts.map(i => i.due_date).filter(Boolean).map(d => new Date(String(d).split('T')[0]).getTime());
            return ds.length >= 2 ? (Math.max(...ds) - Math.min(...ds)) / 86400000 : 0;
          })();
          return (
            <Section>
              <SectionTitle>{isCash ? t('detail.tax.titleCash', { defaultValue: '현금영수증' }) : t('detail.tax.title')}</SectionTitle>
              {/* 고객이 공개 페이지에서 입력·확인한 증빙 정보 */}
              {rp && (
                <ReceiptInfoBox>
                  {/* 출처를 밝힌다 — 고객이 직접 확인한 값인지, 우리가 등록해 둔 값인지에 따라
                      발행 전에 확인할 책임이 달라진다. */}
                  <ReceiptInfoHead>
                    {rpSource === 'customer'
                      ? t('detail.tax.customerSubmitted', { defaultValue: '고객 확인 정보' })
                      : t('detail.tax.clientRegistered', { defaultValue: '고객 등록 정보' })}
                  </ReceiptInfoHead>
                  {rp.biz_type === 'individual' ? (
                    <>
                      <ReceiptRow><span>{t('detail.tax.crPurpose', { defaultValue: '용도' })}</span><b>{rp.cr_purpose === 'expense_proof' ? t('detail.tax.crExpense', { defaultValue: '지출증빙' }) : t('detail.tax.crIncome', { defaultValue: '소득공제' })}</b></ReceiptRow>
                      <ReceiptRow><span>{t('detail.tax.crIdentifier', { defaultValue: '번호' })}</span><b>{rp.cr_identifier || '—'}</b></ReceiptRow>
                    </>
                  ) : (
                    <>
                      <ReceiptRow><span>{t('detail.tax.bizTaxId', { defaultValue: '사업자등록번호' })}</span><b>{rp.biz_tax_id || '—'}</b></ReceiptRow>
                      <ReceiptRow><span>{t('detail.tax.bizName', { defaultValue: '상호' })}</span><b>{rp.biz_name || '—'}</b></ReceiptRow>
                      {rp.biz_ceo && <ReceiptRow><span>{t('detail.tax.bizCeo', { defaultValue: '대표자' })}</span><b>{rp.biz_ceo}</b></ReceiptRow>}
                      {(rp.biz_category || rp.biz_item) && <ReceiptRow><span>{t('detail.tax.bizCatItem', { defaultValue: '업태/종목' })}</span><b>{[rp.biz_category, rp.biz_item].filter(Boolean).join(' / ') || '—'}</b></ReceiptRow>}
                      {rp.biz_address && <ReceiptRow><span>{t('detail.tax.bizAddress', { defaultValue: '주소' })}</span><b>{rp.biz_address}</b></ReceiptRow>}
                      {rp.tax_email && <ReceiptRow><span>{t('detail.tax.taxEmail', { defaultValue: '수취 이메일' })}</span><b>{rp.tax_email}</b></ReceiptRow>}
                    </>
                  )}
                </ReceiptInfoBox>
              )}
              {ri && (
                <IssueModeBox data-testid="invoice-receipt-issue">
                  <IssueModeHead>
                    <span>{t('detail.tax.issueMode.title')}</span>
                    {ri.by && <IssueModeBy>{t(`detail.tax.issueMode.by.${ri.by}`)}</IssueModeBy>}
                  </IssueModeHead>
                  {caps.canMarkReceipt && !ri.locked_reason ? (
                    <SegmentedToggle role="radiogroup" aria-label={t('detail.tax.issueMode.title') as string}>
                      {(['per_installment', 'once'] as const).map(m => (
                        <SegmentedBtn key={m} type="button" role="radio" aria-checked={ri.mode === m}
                          $active={ri.mode === m} disabled={busy}
                          data-testid={`invoice-receipt-issue-${m}`}
                          onClick={() => { void handleIssueMode(m); }}>
                          {t(`detail.tax.issueMode.${m}`)}
                        </SegmentedBtn>
                      ))}
                    </SegmentedToggle>
                  ) : (
                    <IssueModeValue>{t(`detail.tax.issueMode.${ri.mode}`)}</IssueModeValue>
                  )}
                  {ri.locked_reason && <IssueModeNote>{t(`detail.tax.issueMode.locked.${ri.locked_reason}`)}</IssueModeNote>}
                  {caps.canMarkReceipt && <IssueModeNote>{t('detail.tax.issueMode.hint')}</IssueModeNote>}
                  {caps.canMarkReceipt && ri.mode === 'once' && dueDays >= 183 && (
                    <IssueModeWarn>{t('detail.tax.issueMode.longSpan')}</IssueModeWarn>
                  )}
                </IssueModeBox>
              )}
              {perInst ? (
                <TaxBox $status={instIssued >= liveInsts.length && liveInsts.length > 0 ? 'issued' : 'pending'}>
                  <TaxIcon $status={instIssued >= liveInsts.length && liveInsts.length > 0 ? 'issued' : 'pending'}>
                    {instIssued >= liveInsts.length && liveInsts.length > 0 ? <CheckIcon size={14} /> : '!'}
                  </TaxIcon>
                  <TaxBody>
                    <TaxLabel>{t('detail.tax.issueMode.perInstStatus', { issued: instIssued, total: liveInsts.length })}</TaxLabel>
                    <TaxDesc>{viewer === 'recipient'
                      ? t('detail.tax.issueMode.perInstDescRecipient')
                      : t('detail.tax.issueMode.perInstDesc')}</TaxDesc>
                  </TaxBody>
                </TaxBox>
              ) : (
              <TaxBox $status={status}>
                <TaxIcon $status={status}>
                  {status === 'issued' ? <CheckIcon size={14} /> : status === 'pending' ? '!' : ''}
                </TaxIcon>
                <TaxBody>
                  <TaxLabel>
                    {/* 운영 #274 — 같은 상태라도 **받는 사람에겐 다른 말**이어야 한다.
                        "발행 필요" 는 발행 의무자(우리)의 할 일이지 고객이 알 바가 아니다.
                        고객에겐 "발행 예정" 으로 — 무엇을 받게 되는지를 말한다. */}
                    {status === 'issued' ? (issuedNo ? t('detail.tax.issuedNo', { no: issuedNo, defaultValue: `발행완료 · ${issuedNo}` }) : t('detail.tax.issued')) :
                     status === 'pending' ? (viewer === 'recipient'
                       ? t('detail.tax.willIssue', { defaultValue: '발행 예정' }) as string
                       : t('detail.tax.required')) :
                     t('detail.tax.notRequired')}
                  </TaxLabel>
                  {/* 운영 #274 — 이 설명은 **발행자용 작업 지시**다("외부에서 발행한 후 발행번호를 입력하세요").
                    라벨만 "발행 예정" 으로 갈고 이 줄을 놓쳐서, 고객이 바로 아래에서 그대로 읽고 있었다.
                    고객에겐 무엇을 받게 되는지만 말한다. */}
                {status === 'pending' && (viewer === 'recipient'
                  ? <TaxDesc>{t('detail.tax.willIssueDesc', { defaultValue: '입금이 확인되면 발행해 드립니다.' }) as string}</TaxDesc>
                  : <TaxDesc>{ri && ri.mode === 'once'
                      ? t('detail.tax.issueMode.onceDesc')
                      : t('detail.tax.issuePromptDesc')}</TaxDesc>)}
                </TaxBody>
              </TaxBox>
              )}
              {/* 단건 청구서 발행 마킹 (분할은 회차별로)
                  운영 #274 — **발행자 액션이다.** 액션바만 막고 여기를 놓쳐서, 한국 사업자 고객이
                  "세금계산서 발행번호 입력" 버튼을 그대로 보고 있었다(Fable 게이트 적발).
                  member 도 백엔드에서 403 이므로 owner 에게만 보인다. */}
              {caps.canMarkReceipt && !isSplit && status !== 'issued' && (
                <ReceiptMarkRow>
                  <ReceiptMarkBtn type="button" onClick={() => handleMarkInvoiceReceipt('tax')}>
                    {t('detail.tax.markTaxBtn', { defaultValue: '세금계산서 발행번호 입력' })}
                  </ReceiptMarkBtn>
                  <ReceiptMarkBtn type="button" onClick={() => handleMarkInvoiceReceipt('cash')}>
                    {t('detail.tax.markCashBtn', { defaultValue: '현금영수증 번호 입력' })}
                  </ReceiptMarkBtn>
                </ReceiptMarkRow>
              )}
              {/* 분할 «완납 뒤 한 번에» — 총액 1장을 청구서 단위로 단다(서버가 회차 발행과 상호 차단). */}
              {caps.canMarkReceipt && isSplit && ri && ri.mode === 'once' && status !== 'issued' && (
                <ReceiptMarkRow>
                  <ReceiptMarkBtn type="button" data-testid="invoice-receipt-once-mark" onClick={() => handleMarkInvoiceReceipt('tax')}>
                    {t('detail.tax.markTaxBtn', { defaultValue: '세금계산서 발행번호 입력' })}
                  </ReceiptMarkBtn>
                </ReceiptMarkRow>
              )}
              {/* 정정 이력 (수정세금계산서 / 현금영수증 취소) */}
              {corrections.length > 0 && (
                <CorrHistory>
                  <CorrHistTitle>{t('detail.tax.correctionHistory', { defaultValue: '정정 이력' })}</CorrHistTitle>
                  {corrections.map(c => (
                    <CorrItem key={c.id}>
                      <CorrTop>
                        <CorrReason>{t(`taxInvoices.corrections.reason.${c.reason}`, { defaultValue: c.reason, ns: 'qbill' }) as string}</CorrReason>
                        <CorrNo>{c.corrected_no}</CorrNo>
                      </CorrTop>
                      <CorrMeta>
                        {c.written_at ? c.written_at.slice(0, 10) : '—'}
                        {c.amount_delta != null && ` · ${formatMoney(Number(c.amount_delta), invoice.currency)}`}
                        {c.original_no && ` · ${t('taxInvoices.corrections.original', { defaultValue: '원', ns: 'qbill' })} ${c.original_no}`}
                      </CorrMeta>
                    </CorrItem>
                  ))}
                </CorrHistory>
              )}
            </Section>
          );
        })()}

        {/* 상태 변경 이력 (기본 히스토리) */}
        {statusHistory.length > 0 && (
          <Section>
            <SectionTitle>{t('detail.statusHistory.title', { defaultValue: '상태 이력' })}</SectionTitle>
            <StatusHistList>
              {statusHistory.map(ev => (
                <StatusHistRow key={ev.id}>
                  <StatusHistDot />
                  <StatusHistBody>
                    <StatusHistMain>
                      {ev.from_status && (
                        <>
                          <StatusHistChip>{t(`status.${ev.from_status}`, { defaultValue: ev.from_status })}</StatusHistChip>
                          <StatusHistArrow>→</StatusHistArrow>
                        </>
                      )}
                      <StatusHistChip $to>{t(`status.${ev.to_status}`, { defaultValue: ev.to_status })}</StatusHistChip>
                    </StatusHistMain>
                    <StatusHistMeta>
                      {formatDateTime(ev.created_at)}
                      {ev.changed_by_name && ` · ${ev.changed_by_name}`}
                      {ev.note && ` · ${ev.note}`}
                    </StatusHistMeta>
                  </StatusHistBody>
                </StatusHistRow>
              ))}
            </StatusHistList>
          </Section>
        )}

        {/* Q Bill 이벤트 타임라인 (생애주기: 생성→발행→고객열람→(부분)결제→증빙→정정) */}
        {timeline.length > 0 && (
          <Section>
            <SectionTitle>{t('detail.events.title', { defaultValue: '활동' })}</SectionTitle>
            <TlList>
              {timeline.map(ev => {
                const meta = billEventMeta(ev.event_type, ev.detail);
                const actorName = ev.actor?.name || t('detail.events.customer', { defaultValue: '고객' });
                const d = (ev.detail || {}) as Record<string, unknown>;
                const suffixParts: string[] = [];
                if (typeof d.label === 'string' && d.label) suffixParts.push(d.label);
                if (typeof d.amount === 'number') suffixParts.push(formatMoney(d.amount, invoice.currency));
                if (typeof d.no === 'string' && d.no) suffixParts.push(d.no);
                if (typeof d.payer_name === 'string' && d.payer_name) suffixParts.push(d.payer_name);
                // 발송처 — 어느 이메일·어느 채팅방에 보냈는지 무조건 표시 (sent 이벤트)
                const isResend = ev.event_type === 'sent' && d.resend === true;
                if (isResend) suffixParts.unshift(t('detail.events.resendTag', { defaultValue: '재발송' }) as string);
                const suffix = suffixParts.join(' · ');
                const destParts: string[] = [];
                if (ev.event_type === 'sent') {
                  const emailTo = (typeof d.email_to === 'string' && d.email_to) ? d.email_to : (typeof d.to === 'string' ? d.to : '');
                  if (emailTo) destParts.push(t('detail.events.sentEmail', { email: emailTo, defaultValue: `📧 ${emailTo}` }) as string);
                  if (typeof d.chat_title === 'string' && d.chat_title) destParts.push(t('detail.events.sentChat', { name: d.chat_title, defaultValue: `💬 ${d.chat_title}` }) as string);
                  else if (d.chat_conversation_id) destParts.push(t('detail.events.sentChatGeneric', { defaultValue: '💬 채팅방' }) as string);
                }
                return (
                  <TlRow key={ev.id}>
                    <TlDot $c={meta.color} />
                    <TlBody>
                      <TlMain>
                        <TlLabel>{t(`detail.events.types.${meta.key}`, { defaultValue: meta.fallback })}</TlLabel>
                        {suffix && <TlSuffix>{suffix}</TlSuffix>}
                      </TlMain>
                      {destParts.length > 0 && <TlDest>{destParts.join('  ·  ')}</TlDest>}
                      <TlMeta>
                        {formatDateTime(ev.created_at)} · {actorName}
                      </TlMeta>
                    </TlBody>
                  </TlRow>
                );
              })}
            </TlList>
          </Section>
        )}
      </Body>
      {confirm?.open && (
        <ConfirmDialog
          isOpen={confirm.open}
          title={confirm.title}
          message={confirm.message}
          variant={confirm.tone === 'danger' ? 'danger' : confirm.tone === 'warning' ? 'warning' : 'info'}
          onConfirm={confirm.onConfirm}
          onClose={() => setConfirm(null)}
        />
      )}
      {/* #274 — 오프너(증빙 마킹 버튼·회차 ⋮)가 이미 게이트돼 있지만 모달 자체에도 건다.
          "오프너가 막혀 있으니 안전" 은 이번 사건에서 두 번 틀린 가정이다(fail-closed). */}
      {caps.canMarkReceipt && taxModal && (
        <TaxModalBackdrop onClick={() => setTaxModal(null)}>
          <TaxModalDialog onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={t('detail.tax.issuePromptTitle') as string}>
            <TaxModalHead>
              <TaxModalTitle>{taxModal.kind === 'cash' ? t('detail.tax.cashPromptTitle', { defaultValue: '현금영수증 번호 입력' }) : t('detail.tax.issuePromptTitle')}</TaxModalTitle>
              <TaxModalClose type="button" onClick={() => setTaxModal(null)} aria-label={t('common.close') as string}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
              </TaxModalClose>
            </TaxModalHead>
            <TaxModalBody>
              <TaxModalDesc>{t('detail.tax.issuePromptDesc')}</TaxModalDesc>
              <TaxModalLabel htmlFor="tax-no-input">{t('detail.tax.issueNo')}</TaxModalLabel>
              <TaxModalInput
                id="tax-no-input"
                type="text"
                value={taxNoInput}
                onChange={e => setTaxNoInput(e.target.value)}
                placeholder={t('detail.tax.issueNoPh') as string}
                autoFocus
                onKeyDown={e => { if (isEnterAction(e) && (e.metaKey || e.ctrlKey)) submitTaxNo(); }}
              />
              {/* #77 — 발행 파일 첨부 (선택) */}
              <TaxModalLabel htmlFor="tax-file-input" style={{ marginTop: 12 }}>
                {t('detail.tax.fileLabel', { defaultValue: '발행 파일 첨부 (선택)' }) as string}
              </TaxModalLabel>
              {/* #232 — 버튼만 있던 첨부를 드롭 가능하게. */}
              <TaxFileRow
                $over={taxFileDropOver}
                onDragOver={e => { e.preventDefault(); setTaxFileDropOver(true); }}
                onDragLeave={() => setTaxFileDropOver(false)}
                onDrop={e => { e.preventDefault(); setTaxFileDropOver(false); const f = e.dataTransfer?.files?.[0]; if (f) setTaxFile(f); }}
              >
                <TaxFileBtn type="button" onClick={() => document.getElementById('tax-file-input')?.click()}>
                  {t('detail.tax.filePick', { defaultValue: '파일 선택' }) as string}
                </TaxFileBtn>
                <TaxFileName>{taxFile ? taxFile.name : (t('detail.tax.fileNone', { defaultValue: '선택된 파일 없음' }) as string)}</TaxFileName>
                {taxFile && <TaxFileClear type="button" onClick={() => setTaxFile(null)} aria-label="clear">×</TaxFileClear>}
                <input id="tax-file-input" type="file" accept=".pdf,.jpg,.jpeg,.png" style={{ display: 'none' }}
                  onChange={e => setTaxFile(e.target.files?.[0] || null)} />
              </TaxFileRow>
              <TaxFileHint>{t('detail.tax.fileHint', { defaultValue: '첨부하면 고객이 공개 청구서 페이지에서 다운로드할 수 있어요.' }) as string}</TaxFileHint>
            </TaxModalBody>
            <TaxModalFooter>
              <TaxModalSecondary type="button" onClick={() => setTaxModal(null)}>{t('common.cancel')}</TaxModalSecondary>
              <TaxModalPrimary type="button" onClick={submitTaxNo} disabled={!taxNoInput.trim() || busy}>
                {busy ? t('common.issuing') : t('detail.tax.issueAction')}
              </TaxModalPrimary>
            </TaxModalFooter>
          </TaxModalDialog>
        </TaxModalBackdrop>
      )}
    </DetailDrawer>
  );
}

// ─── 회차 행 ───
interface InstallmentRowProps {
  ins: ApiInstallment;
  currency: ApiInvoice['currency'];
  busy: boolean;
  onMarkPaid: (id: number) => void;
  onUnmarkPaid: (id: number) => void;
  onMarkTax: (id: number) => void;
  /** 세금계산서를 «완납 뒤 한 번에» 발행 — 회차 발행 메뉴를 숨긴다(서버도 400). */
  taxOnce?: boolean;
  onCancel: (id: number) => void;
  /** #274 — 발행자 액션(⋮ 메뉴)을 그릴지. 고객·member 는 false. 없으면 **안 그리는 쪽**이 기본(fail-closed). */
  canManage?: boolean;
}
function InstallmentRow({ ins, currency, busy, onMarkPaid, onUnmarkPaid, onMarkTax, onCancel, canManage = false, taxOnce = false }: InstallmentRowProps) {
  const { t } = useTranslation('qbill');
  const sc = installmentStatusColor(ins.status);
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <InstRowWrap data-testid={`invoice-installment-${ins.installment_no}`}>
      <InstNo>{ins.installment_no}</InstNo>
      {/* 좌: 회차 이름 + (마일스톤 · 기한 · 비율) 한 줄 / 우: 금액 위·상태 아래.
          480px 패널에 6칸(번호·이름·기한·금액·상태·메뉴)을 한 줄로 세우면 이름 칸이 30px 남짓이라
          «선금(미팅 후)» 가 글자 단위로 꺾였다(2026-12-01 Irene «분할일정 배열이 이상해»). */}
      <InstInfo>
        <InstLabel>{ins.label}</InstLabel>
        <InstMilestone>
          {[
            ins.milestone_ref,
            ins.due_date
              ? t('detail.installments.dueOn', { date: ins.due_date.split('T')[0] })
              : t('detail.installments.dueNone'),
            `${Number(ins.percent).toFixed(Number(ins.percent) % 1 ? 1 : 0)}%`,
          ].filter(Boolean).join(' · ')}
        </InstMilestone>
        {ins.status === 'paid' && ins.paid_at && (
          <InstSubMeta>
            <CheckIcon size={11} style={{ verticalAlign: '-1px' }} /> {t('detail.installments.paidAt', { date: ins.paid_at.split('T')[0] })}
            {ins.tax_invoice_no && ` · ${t('detail.installments.taxNo', { no: ins.tax_invoice_no })}`}
          </InstSubMeta>
        )}
      </InstInfo>
      <InstRight>
        <InstAmt>{formatMoney(ins.amount, currency)}</InstAmt>
        <InstStatus $bg={sc.bg} $fg={sc.fg}>
          <StatusDot $color={sc.dot} />
          {t(`detail.installments.status.${ins.status}`)}
        </InstStatus>
      </InstRight>
      {/* #274 — ⋮ 메뉴 전체가 발행자 액션이다. 고객에게는 메뉴 버튼조차 그리지 않는다. */}
      {canManage && (
      <InstMenuWrap>
        <InstMenuBtn type="button" onClick={() => setMenuOpen(o => !o)} aria-label="actions" disabled={busy}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="6" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="18" r="1.5"/></svg>
        </InstMenuBtn>
        {menuOpen && (
          <>
            <MenuBackdrop onClick={() => setMenuOpen(false)} />
            <Menu role="menu">
              {ins.status !== 'paid' && ins.status !== 'canceled' && (
                <MenuItem type="button" onClick={() => { setMenuOpen(false); onMarkPaid(ins.id); }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                  {t('detail.installments.menu.markPaid')}
                </MenuItem>
              )}
              {ins.status === 'paid' && !ins.tax_invoice_no && !taxOnce && (
                <MenuItem type="button" onClick={() => { setMenuOpen(false); onMarkTax(ins.id); }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                  {t('detail.installments.menu.markTax')}
                </MenuItem>
              )}
              {ins.status === 'paid' && (
                <MenuItem type="button" onClick={() => { setMenuOpen(false); onUnmarkPaid(ins.id); }}>
                  {t('detail.installments.menu.unmarkPaid')}
                </MenuItem>
              )}
              <MenuDivider />
              <MenuItem type="button" $danger onClick={() => { setMenuOpen(false); onCancel(ins.id); }}>
                {t('detail.installments.menu.cancel')}
              </MenuItem>
            </Menu>
          </>
        )}
      </InstMenuWrap>
      )}
    </InstRowWrap>
  );
}

// ─── Stepper ───
function ProgressStepper({ status }: { status: ApiInvoice['status'] }) {
  const { t } = useTranslation('qbill');
  // 마지막 칸은 일부 결제면 «일부 결제» 로 — 결제 칸이 비어 보이면 받은 돈이 없는 것처럼 읽힌다.
  const steps = [
    { key: 'issued', label: t('detail.progress.issued') },
    { key: 'sent', label: t('detail.progress.sent') },
    { key: 'paid', label: status === 'partially_paid' ? t('detail.progress.partiallyPaid') : t('detail.progress.paid') },
  ];
  // 끝낸 칸 수(체크) · 지금 칸. 작성중(draft)은 아직 발행 전이라 체크 없이 첫 칸만 «지금».
  const doneCount = status === 'draft' ? 0 :
    (status === 'sent' || status === 'partially_paid' || status === 'overdue') ? 2 :
    status === 'paid' ? 3 : 0;
  const currentIdx = status === 'draft' ? 0 :
    (status === 'sent' || status === 'overdue') ? 1 :
    status === 'partially_paid' ? 2 :
    status === 'paid' ? 2 : -1;

  return (
    <Stepper>
      <StepsRow>
        {steps.map((s, i) => {
          const reached = i < doneCount;
          const active = i === currentIdx;
          return (
            <StepWrap key={s.key}>
              <StepNode $active={active} $reached={reached}>
                {reached ? (
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                ) : (
                  i + 1
                )}
              </StepNode>
              <StepLabel $active={active} $reached={reached || active} title={s.label}>{s.label}</StepLabel>
              {i < steps.length - 1 && <StepLine $reached={i + 1 < doneCount} />}
            </StepWrap>
          );
        })}
      </StepsRow>
      {status === 'overdue' && (
        <OverdueChip>⚠ {t('detail.progress.overdue')}</OverdueChip>
      )}
    </Stepper>
  );
}

// (eventColor / formatDateTime — 활동 타임라인 백엔드 API 추가 후 재도입)

// ─── styled (세금계산서 마킹 모달) ───
const TaxModalBackdrop = styled.div`
  overflow-y: auto;
  position: fixed; inset: var(--pq-popup-top, 0px) 0 0; background: rgba(15, 23, 42, 0.5);
  display: flex; align-items: center; justify-content: center; z-index: 1100; padding: 20px;
`;
const TaxModalDialog = styled.div`
  max-height: calc(100vh - 40px);
  background: #fff; border-radius: 12px; max-width: 460px; width: 100%;
  display: flex; flex-direction: column; box-shadow: 0 24px 64px rgba(0, 0, 0, 0.2);
`;
const TaxModalHead = styled.div`
  display: flex; justify-content: space-between; align-items: center;
  padding: 16px 20px; border-bottom: 1px solid #F1F5F9;
`;
const TaxModalTitle = styled.h3`
  font-size: 0.9375rem; font-weight: 700; color: #0F172A; margin: 0;
`;
const TaxModalClose = styled.button`
  width: 26px; height: 26px; display: inline-flex; align-items: center; justify-content: center;
  background: transparent; border: none; cursor: pointer; color: #64748B; border-radius: 4px;
  &:hover { background: #F1F5F9; }
`;
const TaxModalBody = styled.div`
  overflow-y: auto; min-height: 0;
  padding: 18px 20px; display: flex; flex-direction: column; gap: 10px;
`;
const TaxModalDesc = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const TaxModalLabel = styled.label`font-size: 0.6875rem; font-weight: 600; color: #475569;`;
const TaxModalInput = styled.input`
  width: 100%; padding: 9px 12px; font-size: 0.8125rem; color: #0F172A;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 8px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
`;
// #77 — 발행 파일 첨부
const TaxFileRow = styled.div<{ $over?: boolean }>`display: flex; align-items: center; gap: 8px; margin-top: 4px;
  padding: 10px;
  border: 1px dashed ${p => (p.$over ? '#14B8A6' : '#CBD5E1')};
  border-radius: 8px;
  background: ${p => (p.$over ? '#F0FDFA' : '#F8FAFC')};
  transition: border-color 0.15s, background 0.15s;
`;
const TaxFileBtn = styled.button`
  flex-shrink: 0; padding: 7px 12px; font-size: 0.75rem; font-weight: 600;
  color: #334155; background: #fff; border: 1px solid #E2E8F0; border-radius: 6px; cursor: pointer;
  &:hover { border-color: #14B8A6; color: #0F766E; }
`;
const TaxFileName = styled.span`flex: 1; min-width: 0; font-size: 0.75rem; color: #64748B; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const TaxFileClear = styled.button`
  flex-shrink: 0; width: 22px; height: 22px; border: none; background: transparent;
  color: #94A3B8; font-size: 1rem; cursor: pointer; border-radius: 4px;
  &:hover { background: #F1F5F9; color: #EF4444; }
`;
const TaxFileHint = styled.div`font-size: 0.6875rem; color: #94A3B8; line-height: 1.5; margin-top: 4px;`;
const TaxModalFooter = styled.div`
  display: flex; justify-content: flex-end; gap: 8px; padding: 12px 20px;
  border-top: 1px solid #F1F5F9;
`;
const TaxModalPrimary = styled.button`
  padding: 8px 16px; font-size: 0.8125rem; font-weight: 700; color: #fff; background: #14B8A6;
  border: none; border-radius: 6px; cursor: pointer;
  &:hover:not(:disabled) { background: #0D9488; }
  &:disabled { background: #CBD5E1; cursor: not-allowed; }
`;
const TaxModalSecondary = styled.button`
  padding: 8px 14px; font-size: 0.8125rem; font-weight: 600; color: #334155;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 6px; cursor: pointer;
  &:hover { background: #F8FAFC; }
`;

// ─── styled ───
const DrawerHeader = styled.div`
  flex-shrink: 0; padding: 18px 22px 14px; border-bottom: 1px solid #F1F5F9; background: #fff;
  /* 폰 좌우 여백은 다른 상세 머리줄과 같은 14 — 뒤로 ‹ 가 같은 x 에 선다(2026-10-19). */
  @media (max-width: 640px) { padding-left: 14px; padding-right: 14px; }
`;
const HeaderTop = styled.div`
  display: flex; align-items: center; gap: 8px; margin-bottom: 12px;
`;
const NumWrap = styled.div`
  display: inline-flex; align-items: center; gap: 8px; min-width: 0; flex: 1;
`;
const BackBtn = styled.button`
  /* 모양은 공용 뒤로 버튼(backButtonLook) — 다른 상세와 같은 ‹ (2026-10-19). */
  ${backButtonLook}
  display: none;
  @media (max-width: 1024px) { display: inline-flex; }
`;
const NumBadge = styled.span`
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.75rem; font-weight: 700; color: #0F172A;
  background: #F1F5F9; padding: 3px 8px; border-radius: 6px;
`;
const StatusBadge = styled.span<{ $bg: string; $fg: string }>`
  display: inline-flex; align-items: center; gap: 5px;
  padding: 3px 8px 3px 7px; font-size: 0.6875rem; font-weight: 700;
  background: ${p => p.$bg}; color: ${p => p.$fg}; border-radius: 999px;
`;
const StatusDot = styled.span<{ $color: string }>`
  width: 6px; height: 6px; border-radius: 50%; background: ${p => p.$color};
`;
const CloseBtn = styled.button`
  /* touch-target-44: 폰 터치 타깃 (theme/tokens CONTROL.touchMin). 데스크탑 크기는 그대로. */
  @media (max-width: 640px) { min-width: 44px; min-height: 44px; }
  /* 폰은 ✕ 를 그리지 않는다 — 왼쪽 ‹ 가 같은 일을 한다(업무 상세·공용 우측 패널과 같은 규칙, 2026-10-19). */
  @media (max-width: 640px) { display: none !important; }

  width: 30px; height: 30px; display: inline-flex; align-items: center; justify-content: center;
  background: transparent; border: none; border-radius: 6px; cursor: pointer; color: #64748B;
  &:hover { background: #F1F5F9; color: #0F172A; }
`;
const HeaderTitle = styled.h2`
  font-size: 1.125rem; font-weight: 700; color: #0F172A; margin: 0; letter-spacing: -0.3px;
`;
const HeaderSub = styled.div`
  font-size: 0.8125rem; color: #64748B; margin-top: 4px;
`;
const ActionRow = styled.div`
  display: flex; gap: 6px; margin-top: 14px; flex-wrap: wrap;
`;
const ActionBtn = styled.button<{ $primary?: boolean }>`
  display: inline-flex; align-items: center; gap: 5px;
  padding: 7px 12px; font-size: 0.75rem; font-weight: 600;
  background: ${p => p.$primary ? '#14B8A6' : '#fff'};
  color: ${p => p.$primary ? '#fff' : '#334155'};
  border: 1px solid ${p => p.$primary ? '#14B8A6' : '#E2E8F0'};
  border-radius: 8px; cursor: pointer;
  transition: all 0.15s;
  &:hover:not(:disabled) {
    background: ${p => p.$primary ? '#0D9488' : '#F8FAFC'};
    border-color: ${p => p.$primary ? '#0D9488' : '#CBD5E1'};
  }
  &:disabled { opacity: 0.5; cursor: default; }
`;
// 발송 진행 줄 — 채팅·메일 각각의 상태를 나란히. 값 목록은 utils/invoiceDelivery.ts 가 단일 원천.
const DeliveryRow = styled.div`
  display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px;
`;
const DeliveryChip = styled.span<{ $tone: 'progress' | 'good' | 'bad' | 'muted' }>`
  display: inline-flex; align-items: center; gap: 5px;
  font-size: 0.75rem; font-weight: 600; border-radius: 6px; padding: 4px 9px;
  ${p => p.$tone === 'good' ? 'background:#ECFDF5;color:#047857;'
    : p.$tone === 'bad' ? 'background:#FEF2F2;color:#B91C1C;'
    : p.$tone === 'progress' ? 'background:#F0F9FF;color:#0369A1;'
    : 'background:#F1F5F9;color:#64748B;'}
`;
const TinySpinner = styled.span`
  /* 컨트롤이 아니라 칩 안의 장식이다 — px 로 고정하면 글자 크기와 따로 논다(가드도 컨트롤로 오인). */
  width: 0.72em; height: 0.72em; border-radius: 50%;
  border: 2px solid currentColor; border-top-color: transparent;
  animation: pqSpin 0.7s linear infinite; flex-shrink: 0;
  @keyframes pqSpin { to { transform: rotate(360deg); } }
`;

const RemindNote = styled.div<{ $tone: 'ok' | 'warn' }>`
  margin-top: 8px; font-size: 0.75rem; font-weight: 600;
  color: ${p => p.$tone === 'ok' ? '#0F766E' : '#B45309'};
`;
const OverdueNotifyRow = styled.div`
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  margin-top: 10px; font-size: 0.75rem; line-height: 1.5; color: #64748B;
`;
const LinkBtn = styled.button`
  background: none; border: none; padding: 0;
  font-size: 0.75rem; font-weight: 600; color: #475569;
  text-decoration: underline; cursor: pointer;
  &:hover:not(:disabled) { color: #0F766E; }
  &:disabled { opacity: 0.5; cursor: default; }
`;
const Body = styled.div`
  flex: 1; overflow-y: auto; padding: 18px 22px 32px;
  display: flex; flex-direction: column; gap: 22px;
  background: #FAFBFC;
`;
// 세 칸이 상자 안에 들어가야 한다 — 옛 마지막 칸 `flex: 0` 이 0px 로 줄어 «결제 완료» 가 상자 밖으로 한 글자씩 넘쳤다(375·820·1440 모두).
const Stepper = styled.div`
  display: flex; flex-direction: column; gap: 8px; padding: 14px 18px;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 10px;
  min-width: 0;
  @media (max-width: 480px) { padding: 12px; }
`;
const StepsRow = styled.div`
  display: flex; align-items: center; min-width: 0;
`;
const StepWrap = styled.div`
  display: flex; align-items: center; flex: 1 1 0; min-width: 0;
  &:last-child { flex: 0 1 auto; }
`;
const StepNode = styled.div<{ $active: boolean; $reached: boolean }>`
  width: 22px; height: 22px; border-radius: 50%; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: ${p => p.$reached ? '#14B8A6' : '#fff'};
  color: ${p => p.$reached ? '#fff' : p.$active ? '#0F766E' : '#94A3B8'};
  border: 2px solid ${p => p.$reached || p.$active ? '#14B8A6' : '#E2E8F0'};
  font-size: 0.6875rem; font-weight: 700;
  ${p => p.$active && `box-shadow: 0 0 0 4px rgba(20, 184, 166, 0.15);`}
`;
const StepLabel = styled.span<{ $active: boolean; $reached: boolean }>`
  font-size: 0.75rem; font-weight: ${p => p.$active ? 700 : 500};
  color: ${p => p.$reached ? '#0F766E' : '#94A3B8'};
  margin-left: 8px; white-space: nowrap; min-width: 0;
  overflow: hidden; text-overflow: ellipsis;
  @media (max-width: 480px) { margin-left: 6px; }
`;
const StepLine = styled.div<{ $reached: boolean }>`
  flex: 1 1 0; height: 2px; min-width: 12px;
  background: ${p => p.$reached ? '#14B8A6' : '#E2E8F0'}; margin: 0 10px;
  @media (max-width: 480px) { margin: 0 6px; }
`;
const OverdueChip = styled.span`
  align-self: flex-start;
  font-size: 0.6875rem; font-weight: 700; color: #991B1B; background: #FEE2E2;
  padding: 3px 8px; border-radius: 999px;
`;
// 발신·수신은 위아래로 — 이 패널은 어느 폭에서도 480~560px 이라 옆으로 두면 수신 칸이 200px 남짓으로 줄어
//   상호·메일이 한 글자씩 끊겼다(데스크탑 1440 실측). 옛 기준 «화면 720px 이하» 는 패널 폭이 아니라 화면 폭이었다.
const Parties = styled.div`
  display: grid; grid-template-columns: 1fr; gap: 12px;
`;
const PartyCard = styled.div`
  background: #fff; border: 1px solid #E2E8F0; border-radius: 10px; padding: 12px 14px;
`;
const PartyLabel = styled.div`
  font-size: 0.625rem; font-weight: 700; color: #94A3B8; text-transform: uppercase; letter-spacing: 0.4px;
  margin-bottom: 6px; display: flex; align-items: center; gap: 6px;
`;
// 외부(미연동) 청구 배지 (운영 #11)
const ExtBadge = styled.span`
  font-size: 0.625rem; font-weight: 700; color: #92400E; text-transform: none; letter-spacing: 0;
  background: #FEF3C7; border-radius: 999px; padding: 1px 7px;
`;
const PartyName = styled.div`
  font-size: 0.875rem; font-weight: 700; color: #0F172A; margin-bottom: 8px; overflow-wrap: anywhere;
`;
const PartyMeta = styled.div`
  display: flex; flex-direction: column; gap: 4px;
`;
const MetaRow = styled.div`
  display: flex; gap: 6px; font-size: 0.75rem;
`;
const MetaKey = styled.span`
  color: #94A3B8; min-width: 60px; flex-shrink: 0;
`;
const MetaVal = styled.span`
  color: #334155; flex: 1; min-width: 0; overflow-wrap: anywhere;
`;
const Missing = styled.span`
  color: #DC2626; font-weight: 500; font-size: 0.6875rem;
`;
const Section = styled.div`
  background: #fff; border: 1px solid #E2E8F0; border-radius: 10px; padding: 14px 16px;
`;
const SectionTitle = styled.div`
  font-size: 0.75rem; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.4px;
  margin-bottom: 10px;
`;
const SectionTitleRow = styled.div`
  display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 10px;
  ${SectionTitle} { margin-bottom: 0; }
`;
const SectionMeta = styled.span`
  font-size: 0.6875rem; color: #94A3B8;
`;
const ItemTable = styled.div`
  display: flex; flex-direction: column; border: 1px solid #F1F5F9; border-radius: 8px; overflow: hidden;
`;
const ItemHead = styled.div`
  display: flex; gap: 8px; padding: 8px 12px; background: #F8FAFC;
  border-bottom: 1px solid #F1F5F9;
  font-size: 0.6875rem; font-weight: 600; color: #64748B;
`;
// 항목 칸 — 숫자 칸은 글자 폭만큼(줄바꿈 없음), 내역 칸이 남는 폭을 다 쓴다. 폰(≤480)은 # · 단가 칸을 접는다.
type ItemCol = 'no' | 'desc' | 'qty' | 'unit' | 'sub';
const itemColCss = (c: ItemCol) => c === 'desc'
  ? 'flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere;'
  : `flex: 0 0 auto; white-space: nowrap; text-align: right;
     min-width: ${c === 'no' ? 20 : c === 'qty' ? 36 : c === 'unit' ? 84 : 92}px;
     ${c === 'no' ? 'text-align: left; color: #94A3B8;' : ''}
     ${c === 'sub' ? 'font-weight: 700;' : ''}
     ${c === 'no' || c === 'unit' ? '@media (max-width: 480px) { display: none; }' : ''}`;
const ItemHeadCell = styled.div<{ $col: ItemCol }>`
  ${p => itemColCss(p.$col)}
  ${p => p.$col === 'sub' ? 'font-weight: 600;' : ''}
`;
const ItemUnitLine = styled.div`
  display: none; margin-top: 2px; font-size: 0.6875rem; color: #94A3B8;
  font-variant-numeric: tabular-nums;
  @media (max-width: 480px) { display: block; }
`;
const ItemRow = styled.div`
  display: flex; gap: 8px; padding: 10px 12px;
  border-bottom: 1px solid #F1F5F9;
  font-size: 0.8125rem; color: #0F172A;
  &:last-child { border-bottom: none; }
`;
const ItemCell = styled.div<{ $col: ItemCol }>`
  ${p => itemColCss(p.$col)}
  font-variant-numeric: tabular-nums;
`;
// 항목 상세내용 (운영 #2)
const ItemDetailText = styled.div`
  margin-top: 2px; font-size: 0.6875rem; color: #94A3B8; line-height: 1.4; white-space: pre-wrap; word-break: break-word;
`;
const Summary = styled.div`
  display: flex; flex-direction: column; gap: 6px; padding-top: 12px; margin-top: 8px;
  border-top: 1px solid #F1F5F9;
`;
const SummaryRow = styled.div`
  display: flex; justify-content: space-between; align-items: baseline;
  font-size: 0.8125rem;
`;
const SumKey = styled.span`color: #64748B;`;
const SumVal = styled.span`color: #0F172A; font-variant-numeric: tabular-nums;`;
const SummaryDiv = styled.div`height: 1px; background: #F1F5F9; margin: 4px 0;`;
const InstallmentList = styled.div`
  display: flex; flex-direction: column; gap: 6px;
`;
const InstRowWrap = styled.div`
  display: grid; grid-template-columns: 24px minmax(0, 1fr) auto 28px;
  gap: 10px; align-items: center;
  padding: 12px 12px;
  background: #F8FAFC; border: 1px solid #F1F5F9; border-radius: 8px;
`;
const IssueModeBox = styled.div`
  display: flex; flex-direction: column; gap: 8px; align-items: flex-start;
  padding: 12px; margin-bottom: 8px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px;
`;
const IssueModeHead = styled.div`
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  font-size: 0.75rem; font-weight: 700; color: #334155;
`;
const IssueModeBy = styled.span`
  font-size: 0.6875rem; font-weight: 600; color: #0F766E;
  background: #F0FDFA; border: 1px solid #CCFBF1; border-radius: 999px; padding: 1px 8px;
`;
const IssueModeValue = styled.div`font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
const IssueModeNote = styled.div`font-size: 0.6875rem; color: #64748B; line-height: 1.5;`;
const IssueModeWarn = styled.div`font-size: 0.6875rem; color: #92400E; line-height: 1.5;`;
const InstRight = styled.div`
  display: flex; flex-direction: column; align-items: flex-end; gap: 4px;
`;
const InstNo = styled.div`
  width: 24px; height: 24px; border-radius: 50%;
  background: #fff; color: #475569; border: 1px solid #E2E8F0;
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 0.6875rem; font-weight: 700;
`;
const InstInfo = styled.div`
  display: flex; flex-direction: column; gap: 2px; min-width: 0;
`;
const InstLabel = styled.div`
  font-size: 0.8125rem; font-weight: 600; color: #0F172A; overflow-wrap: anywhere;
`;
const InstMilestone = styled.div`
  font-size: 0.6875rem; color: #64748B;
`;
const InstSubMeta = styled.div`
  font-size: 0.6875rem; color: #166534; margin-top: 2px;
`;
const InstAmt = styled.div`
  font-size: 0.8125rem; font-weight: 700; color: #0F172A; text-align: right;
  font-variant-numeric: tabular-nums; white-space: nowrap;
`;
const InstStatus = styled.span<{ $bg: string; $fg: string }>`
  display: inline-flex; align-items: center; gap: 4px; justify-content: center;
  padding: 3px 8px; font-size: 0.6875rem; font-weight: 700;
  background: ${p => p.$bg}; color: ${p => p.$fg}; border-radius: 999px;
`;
const InstMenuWrap = styled.div`
  position: relative;
`;
const InstMenuBtn = styled.button`
  width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center;
  background: transparent; border: 1px solid transparent; border-radius: 6px; cursor: pointer; color: #64748B;
  &:hover { background: #fff; border-color: #E2E8F0; color: #0F172A; }
`;
const MenuBackdrop = styled.div`
  position: fixed; inset: 0; z-index: 1000;
`;
const Menu = styled.div`
  position: absolute; right: 0; top: 32px; z-index: 51;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 8px;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.12);
  min-width: 180px; padding: 4px; display: flex; flex-direction: column; gap: 1px;
`;
const MenuItem = styled.button<{ $danger?: boolean }>`
  display: inline-flex; align-items: center; gap: 8px;
  padding: 8px 10px; font-size: 0.75rem; font-weight: 500;
  color: ${p => p.$danger ? '#DC2626' : '#334155'};
  background: transparent; border: none; border-radius: 6px; cursor: pointer; text-align: left;
  &:hover { background: ${p => p.$danger ? '#FEF2F2' : '#F8FAFC'}; }
`;
const MenuDivider = styled.div`
  height: 1px; background: #F1F5F9; margin: 4px 0;
`;
const BankCard = styled.div`
  display: flex; flex-direction: column; gap: 6px;
`;
const BankRow = styled.div`
  display: flex; gap: 10px; padding: 4px 0;
  font-size: 0.75rem;
`;
const BankKey = styled.span`
  color: #94A3B8; min-width: 60px; flex-shrink: 0;
`;
const BankVal = styled.span`
  color: #0F172A; font-weight: 500;
`;
const BankValRow = styled.span`
  display: inline-flex; gap: 8px; align-items: center;
`;
const CopyChip = styled.button`
  display: inline-flex; align-items: center; gap: 3px;
  font-size: 0.625rem; font-weight: 700; color: #0F766E;
  background: #F0FDFA; border: 1px solid #14B8A6;
  padding: 2px 8px; border-radius: 999px; cursor: pointer; white-space: nowrap;
  &:hover { background: #14B8A6; color: #fff; }
`;
// ─── 증빙 — 고객 확인 정보 + 발행 마킹 ───
const ReceiptInfoBox = styled.div`
  margin-bottom: 8px; padding: 12px 14px; background: #F8FAFC;
  border: 1px solid #E2E8F0; border-radius: 10px;
`;
const ReceiptInfoHead = styled.div`
  font-size: 0.6875rem; font-weight: 700; color: #475569; margin-bottom: 8px;
`;
const ReceiptRow = styled.div`
  display: flex; justify-content: space-between; gap: 12px; padding: 3px 0;
  font-size: 0.75rem;
  span { color: #94A3B8; flex-shrink: 0; }
  b { color: #334155; font-weight: 600; text-align: right; word-break: break-all; }
`;
const ReceiptMarkRow = styled.div`display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap;`;
const ReceiptMarkBtn = styled.button`
  flex: 1; min-width: 140px; min-height: 40px; padding: 9px 12px;
  font-size: 0.75rem; font-weight: 600; color: #0F766E;
  background: #FFF; border: 1.5px solid #0D9488; border-radius: 8px; cursor: pointer;
  &:hover { background: #F0FDFA; }
`;
const CorrHistory = styled.div`
  margin-top: 12px; padding: 12px; background: #FEF2F2; border: 1px solid #FECACA; border-radius: 10px;
  display: flex; flex-direction: column; gap: 8px;
`;
const CorrHistTitle = styled.div`font-size: 0.6875rem; font-weight: 700; color: #991B1B; text-transform: uppercase; letter-spacing: 0.4px;`;
const CorrItem = styled.div`display: flex; flex-direction: column; gap: 2px; padding-bottom: 8px; border-bottom: 1px solid #FECACA; &:last-child { border-bottom: none; padding-bottom: 0; }`;
const CorrTop = styled.div`display: flex; justify-content: space-between; align-items: baseline; gap: 8px;`;
const CorrReason = styled.span`font-size: 0.75rem; font-weight: 600; color: #0F172A;`;
const CorrNo = styled.span`font-size: 0.75rem; font-weight: 700; color: #991B1B; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;`;
const CorrMeta = styled.div`font-size: 0.6875rem; color: #B91C1C;`;

// 상태 변경 이력 타임라인 (기본 히스토리)
const StatusHistList = styled.div`display: flex; flex-direction: column; gap: 12px;`;
const StatusHistRow = styled.div`display: flex; gap: 10px; align-items: flex-start;`;
const StatusHistDot = styled.div`
  width: 8px; height: 8px; border-radius: 999px; background: #14B8A6; margin-top: 5px; flex-shrink: 0;
`;
const StatusHistBody = styled.div`display: flex; flex-direction: column; gap: 2px; min-width: 0;`;
const StatusHistMain = styled.div`display: flex; align-items: center; gap: 6px; flex-wrap: wrap;`;
const StatusHistChip = styled.span<{ $to?: boolean }>`
  font-size: 0.75rem; font-weight: 600; padding: 2px 8px; border-radius: 999px;
  background: ${p => (p.$to ? '#F0FDFA' : '#F1F5F9')};
  color: ${p => (p.$to ? '#0F766E' : '#64748B')};
`;
const StatusHistArrow = styled.span`font-size: 0.75rem; color: #94A3B8;`;
const StatusHistMeta = styled.div`font-size: 0.6875rem; color: #94A3B8;`;

// Q Bill 이벤트 타임라인 (생애주기) — 좌측 점 + 세로 연결선
const TlList = styled.div`display: flex; flex-direction: column;`;
const TlRow = styled.div`
  display: flex; gap: 10px; align-items: flex-start; position: relative; padding-bottom: 12px;
  &:not(:last-child)::before { content: ''; position: absolute; left: 3.5px; top: 12px; bottom: 0; width: 1px; background: #E2E8F0; }
  &:last-child { padding-bottom: 0; }
`;
const TlDot = styled.div<{ $c: string }>`
  width: 8px; height: 8px; border-radius: 999px; background: ${p => p.$c}; margin-top: 4px; flex-shrink: 0; z-index: 1;
`;
const TlBody = styled.div`display: flex; flex-direction: column; gap: 2px; min-width: 0;`;
const TlMain = styled.div`display: flex; align-items: center; gap: 6px; flex-wrap: wrap;`;
const TlLabel = styled.span`font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
const TlSuffix = styled.span`font-size: 0.75rem; color: #64748B;`;
const TlDest = styled.div`font-size: 0.75rem; color: #0F766E; font-weight: 600; margin-top: 2px; word-break: break-all;`;
const TlMeta = styled.div`font-size: 0.6875rem; color: #94A3B8;`;
const PayerHint = styled.div`
  margin-top: 8px; padding: 10px 12px;
  background: #FEF3C7; border-radius: 8px;
  border: 1px dashed #F59E0B;
`;
const PayerHintTitle = styled.div`
  font-size: 0.6875rem; font-weight: 700; color: #92400E; margin-bottom: 6px;
`;
// #274 — 입금자명을 못 바꾸는 은행도 있다. 그 경우의 대안을 같이 말해준다.
const PayerHintNote = styled.div`
  margin-top: 6px; font-size: 0.6875rem; line-height: 1.5; color: #A16207;
`;
const TaxBox = styled.div<{ $status: string }>`
  display: flex; align-items: center; gap: 12px; padding: 12px 14px;
  background: ${p => p.$status === 'issued' ? '#F0FDF4' : p.$status === 'required' ? '#FEF3C7' : '#F8FAFC'};
  border: 1px solid ${p => p.$status === 'issued' ? '#86EFAC' : p.$status === 'required' ? '#FDE68A' : '#E2E8F0'};
  border-radius: 10px;
`;
const TaxIcon = styled.div<{ $status: string }>`
  width: 28px; height: 28px; border-radius: 50%; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 0.875rem; font-weight: 700;
  background: ${p => p.$status === 'issued' ? '#22C55E' : p.$status === 'required' ? '#F59E0B' : '#CBD5E1'};
  color: #fff;
`;
const TaxBody = styled.div`
  flex: 1; min-width: 0;
`;
const TaxLabel = styled.div`
  font-size: 0.8125rem; font-weight: 700; color: #0F172A;
`;
const TaxDesc = styled.div`
  font-size: 0.6875rem; color: #64748B; margin-top: 2px;
`;

// 출처 카드
const SourceCard = styled.div`
  display: flex; gap: 12px; align-items: center; justify-content: space-between;
  padding: 12px 14px; background: #F0FDFA; border: 1px solid #99F6E4; border-radius: 10px;
`;
const SourceLeft = styled.div`display: flex; gap: 10px; align-items: center; min-width: 0; flex: 1;`;
const SourceKindBadge = styled.span<{ $kind: string }>`
  font-size: 0.625rem; font-weight: 700; flex-shrink: 0;
  padding: 3px 8px; border-radius: 4px;
  background: ${p =>
    p.$kind === 'contract' ? '#FEF3C7' :
    p.$kind === 'quote' ? '#E0F2FE' :
    p.$kind === 'sow' ? '#F0FDFA' :
    '#FEE2E2'};
  color: ${p =>
    p.$kind === 'contract' ? '#92400E' :
    p.$kind === 'quote' ? '#0284C7' :
    p.$kind === 'sow' ? '#6B21A8' :
    '#991B1B'};
`;
const SourceText = styled.div`display: flex; flex-direction: column; gap: 2px; min-width: 0;`;
const SourceSigned = styled.span`
  display: inline-block; margin-top: 2px; padding: 1px 8px; border-radius: 999px;
  font-size: 0.6875rem; font-weight: 600; color: #047857; background: #ECFDF5;
`;
const SourceTitle = styled.div`
  font-size: 0.8125rem; font-weight: 700; color: #0F172A;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
`;
const SourceMeta = styled.div`font-size: 0.6875rem; color: #64748B;`;
const SourceLink = styled.a`
  display: inline-flex; align-items: center; gap: 4px;
  font-size: 0.75rem; font-weight: 700; color: #0F766E;
  background: #fff; border: 1px solid #14B8A6; padding: 6px 12px; border-radius: 6px;
  text-decoration: none; flex-shrink: 0;
  &:hover { background: #14B8A6; color: #fff; }
`;
