// 증빙 발행 큐 — 세금계산서 + 현금영수증 통합 (실 API, 단일 진실 원천 /receipts-due)
//   백엔드 services/receiptsDue 가 발행 의무를 산출 → 대시보드 인박스와 숫자 일치.
//   법정 발행기한(세금계산서 익월10일 / 현금영수증 권장) 임박·초과 신호 + 단건/분할 인라인 발행.
import { useCallback, useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth, apiFetch } from '../../contexts/AuthContext';
import { invoiceViewerOf, invoiceCapsOf } from './invoiceCaps';
import { HometaxSection } from './HometaxBatchCard';
import { joinRoom, leaveRoom, onSocket } from '../../services/socket';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import {
  listReceiptsDue, formatMoney,
  markInstallmentTaxInvoice, markInstallmentCashReceipt, markInvoiceTaxInvoice, markInvoiceCashReceipt,
  markReceiptCorrection,
  type ReceiptDueRow, type CorrectionReason, type ReceiptScope,
} from '../../services/invoices';
import { kstDay, kstDaysUntil, kstToday } from '../../utils/receiptDay';
import SingleDateField from '../../components/Common/SingleDateField';
import PlanQSelect from '../../components/Common/PlanQSelect';
import { ChipBar, Chip, ChipCount } from '../../components/QBill/FilterChips';

type Tab = 'pending' | 'issued' | 'all';

export default function TaxInvoicesTab({ scope }: { scope: ReceiptScope | null }) {
  const { t } = useTranslation('qbill');
  // 운영 #274 — 이 탭은 고객(recipient)도 연다(QBillPage CLIENT_TABS 에 포함).
  //   고객에게 "홈택스에서 발행하고 번호만 마킹" 같은 **발행자 운영 안내**와 가산세 배너,
  //   발행/수정취소 버튼이 그대로 보이고 있었다. 고객에겐 '받을 증빙' 만 보여준다.
  const { user } = useAuth();
  const isRecipient = invoiceViewerOf(user) === 'recipient';
  const businessId = user?.business_id ? Number(user.business_id) : null;
  const [tab, setTab] = useState<Tab>('pending');
  const [issuingFor, setIssuingFor] = useState<ReceiptDueRow | null>(null);
  const [correctingFor, setCorrectingFor] = useState<ReceiptDueRow | null>(null);
  const [rows, setRows] = useState<ReceiptDueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [fileDays, setFileDays] = useState<Record<string, string>>({});   // 홈택스 파일에 담긴 단위 → 받은 날

  useEffect(() => {
    if (!businessId) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    listReceiptsDue(businessId)
      .then(list => { if (!cancelled) setRows(list); })
      .catch(() => { if (!cancelled) setRows([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [businessId, reloadKey]);

  const reload = useCallback(() => setReloadKey(k => k + 1), []);
  useVisibilityRefresh(reload);

  // 실시간 동기화 (CLAUDE.md 운영 안정성 16번) — 증빙 신청·발행 마킹의 inbox:refresh 즉시 반영
  useEffect(() => {
    if (!businessId) return;
    let pending: number | null = null;
    const debouncedReload = () => {
      if (pending) return;
      pending = window.setTimeout(() => { pending = null; reload(); }, 250);
    };
    joinRoom(`business:${businessId}`);
    const offUpdated = onSocket('invoice:updated', debouncedReload);
    // 고객 정보(상호·메일)는 청구서가 지금 고객 값으로 그린다 — Q sale·고객 상세에서 고치면 여기도 다시 읽는다
    const offClient = onSocket('client:updated', debouncedReload);
    const offInbox = onSocket('inbox:refresh', debouncedReload);
    return () => {
      if (pending) window.clearTimeout(pending);
      leaveRoom(`business:${businessId}`);
      offUpdated(); offInbox(); offClient();
    };
  }, [businessId, reload]);

  const filtered = useMemo(() => {
    if (tab === 'all') return rows;
    return rows.filter(r => r.status === tab);
  }, [tab, rows]);

  const pendingCount = rows.filter(r => r.status === 'pending').length;
  // 가산세 안내는 법정 기한 행만 — 결제 전 발행 행의 기한은 «권장» 이다(Fable 2026-12-07)
  const overdueCount = rows.filter(r => r.status === 'pending' && r.urgency === 'overdue' && r.due_kind !== 'pre_payment').length;

  const onIssued = () => { setIssuingFor(null); reload(); };

  const rowKey = (r: ReceiptDueRow) => `${r.invoice_id}-${r.installment_id || 'single'}-${r.kind}`;

  return (
    <Wrap>
      <InfoBox>
        <InfoIcon>ⓘ</InfoIcon>
        <div>
          <InfoTitle>{isRecipient
            ? t('taxInvoices.info.recipientTitle', { defaultValue: '받으실 증빙 내역입니다' }) as string
            : t('taxInvoices.info.title', '증빙은 외부(홈택스/팝빌)에서 발행하고 발행번호만 마킹합니다')}</InfoTitle>
          <InfoDesc>{isRecipient
            ? t('taxInvoices.info.recipientDesc', { defaultValue: '결제하신 청구서의 세금계산서·현금영수증 발행 상태입니다. 발행이 완료되면 여기에서 확인하실 수 있어요.' }) as string
            : t('taxInvoices.info.desc', '입금 완료된 청구서의 세금계산서·현금영수증 발행 대기 목록입니다. 발행기한이 임박하거나 지난 건이 위로 정렬됩니다.')}</InfoDesc>
        </div>
      </InfoBox>

      {/* 가산세는 **발행 의무자(우리)** 의 사정이다 — 고객에게 보일 이유가 없다. */}
      {!isRecipient && overdueCount > 0 && (
        <OverdueBanner>
          {t('taxInvoices.overdueBanner', { count: overdueCount, defaultValue: '발행기한이 지난 증빙이 {{count}}건 있습니다. 가산세가 발생할 수 있으니 우선 발행해주세요.' }) as string}
        </OverdueBanner>
      )}

      {/* 홈택스 일괄발급 파일 — 발행 표시와 같은 권한(대표만) */}
      {scope?.ask_country && invoiceCapsOf(invoiceViewerOf(user)).canMarkReceipt && (
        <AskCountry data-testid="receipt-ask-country">
          {t('taxInvoices.askCountry')} <Link to="/business/settings/legal">{t('taxInvoices.askCountryLink')}</Link>
        </AskCountry>
      )}
      {businessId && scope?.applicable !== false && invoiceCapsOf(invoiceViewerOf(user)).canMarkReceipt && (
        <HometaxSection businessId={businessId} reloadKey={reloadKey} onChanged={reload} onFiles={setFileDays}
          pendingCount={loading && !rows.length ? -1 : rows.filter(r => r.kind === 'tax' && r.status === 'pending').length} />
      )}

      <ChipBar role="tablist">
        {(['all', 'pending', 'issued'] as Tab[]).map(k => {
          const cnt = k === 'all' ? rows.length : (k === 'pending' ? pendingCount : rows.filter(r => r.status === k).length);
          return (
            <Chip key={k} role="tab" aria-selected={tab === k} $active={tab === k} onClick={() => setTab(k)}>
              <span>{t(`taxInvoices.tabs.${k}`)}</span>
              {cnt > 0 && <ChipCount $active={tab === k}>{cnt}</ChipCount>}
            </Chip>
          );
        })}
      </ChipBar>

      {loading ? (
        <Empty>{t('common.loading')}</Empty>
      ) : filtered.length === 0 ? (
        <Empty>{t(`taxInvoices.empty.${tab}`)}</Empty>
      ) : (
        <List>
          <ListHead>
            <Cell style={{ width: 96 }}>{t('taxInvoices.col.kind', '구분')}</Cell>
            <Cell style={{ width: 124 }}>{t('taxInvoices.col.invoice')}</Cell>
            <Cell style={{ width: 76 }}>{t('taxInvoices.col.round')}</Cell>
            {/* 고객에게는 자기 이름·사업자번호·직원의 발행기한을 되읽어 주지 않는다 */}
            {!isRecipient && <Cell>{t('taxInvoices.col.recipient', '수취자')}</Cell>}
            {!isRecipient && <Cell style={{ width: 124 }}>{t('taxInvoices.col.taxId')}</Cell>}
            <Cell style={{ width: 112, textAlign: 'right' }}>{t('taxInvoices.col.amount')}</Cell>
            <Cell style={{ width: 100 }}>{t('taxInvoices.col.paidAt')}</Cell>
            {!isRecipient && <Cell style={{ width: 120 }}>{t('taxInvoices.col.dueAt', '발행기한')}</Cell>}
            <Cell style={{ width: 130 }}>{t('taxInvoices.col.issueNo')}</Cell>
            <Cell style={{ width: 92, textAlign: 'right' }}>{t(isRecipient ? 'invoices.col.status' : 'taxInvoices.col.actions')}</Cell>
          </ListHead>
          {filtered.map(r => (
            <Row key={rowKey(r)}>
              <Cell style={{ width: 96 }}>
                <KindBadge $cash={r.kind === 'cash'}>
                  {r.kind === 'cash' ? t('taxInvoices.kind.cash', '현금영수증') : t('taxInvoices.kind.tax', '세금계산서')}
                </KindBadge>
              </Cell>
              <Cell style={{ width: 124 }}><Num>{r.invoice_number}</Num></Cell>
              <Cell style={{ width: 76 }}>
                {r.installment_no ? (t('taxInvoices.misc.roundSuffix', { n: r.installment_no, defaultValue: '{{n}}차' }) as string) : '—'}
              </Cell>
              {!isRecipient && <Cell><ClientName>{r.recipient_name || '—'}</ClientName></Cell>}
              {!isRecipient && <Cell style={{ width: 124 }}><TaxId>{r.tax_id || '—'}</TaxId></Cell>}
              <Cell style={{ width: 112, textAlign: 'right' }}>
                <Amt>{formatMoney(r.amount, r.currency)}</Amt>
              </Cell>
              <Cell style={{ width: 100 }}>
                {r.paid_at ? kstDay(r.paid_at) : r.stage === 'before_payment' ? (
                  <PrePayWrap data-testid="tax-row-before-payment">
                    <PrePayPill>{t('taxInvoices.prePay.badge') as string}</PrePayPill>
                    {!isRecipient && r.timing_by === 'client' && <PrePaySub>{t('taxInvoices.prePay.clientRequest') as string}</PrePaySub>}
                  </PrePayWrap>
                ) : '—'}
              </Cell>
              {!isRecipient && <Cell style={{ width: 120 }}><DueCell row={r} t={t} /></Cell>}
              <Cell style={{ width: 130 }}>
                {r.effective === 'correction_pending'
                  ? <CorrPendingBadge>{t('taxInvoices.corrections.needed', '수정 필요')}</CorrPendingBadge>
                  : r.correction
                    ? <CorrBadge title={r.correction.corrected_no} $canceled={r.effective === 'canceled'}>
                        {t(`taxInvoices.corrections.eff.${r.effective}`, { defaultValue: r.effective })} · {r.correction.corrected_no}
                      </CorrBadge>
                    : r.issued_no ? (
                      <>
                        <IssueNo>{r.issued_no}</IssueNo>
                        {/* 발행 후 7일 넘게 미입금 — 법 판정이 아니라 중립 안내(계약서 지급 조건 확인) */}
                        {!isRecipient && (r.unpaid_days_after_issue ?? -1) >= 7 && (
                          <UnpaidWarn data-testid="tax-row-unpaid-after-issue" title={t('taxInvoices.prePay.unpaidHint') as string}>
                            {t('taxInvoices.prePay.unpaidAfterIssue', { n: r.unpaid_days_after_issue }) as string}
                          </UnpaidWarn>
                        )}
                      </>
                    ) : fileDays[`${r.invoice_id}:${r.installment_id || 0}`] && r.kind === 'tax'
                      ? <PrePaySub data-testid="tax-row-in-file">{t('exports.hometax.inFile', { date: fileDays[`${r.invoice_id}:${r.installment_id || 0}`] }) as string}</PrePaySub>
                      : <Pending>{t('taxInvoices.misc.pending', '대기')}</Pending>}
              </Cell>
              <Cell style={{ width: 92, textAlign: 'right' }}>
                {/* 발행·정정은 발행자 액션이다. 고객에겐 상태 문구만 보여준다. */}
                {isRecipient && (
                  <RecipientState>{r.status === 'issued'
                    ? t('taxInvoices.recipient.issued', { defaultValue: '발행 완료' }) as string
                    : t('taxInvoices.recipient.willIssue', { defaultValue: '발행 예정' }) as string}</RecipientState>
                )}
                {!isRecipient && r.status === 'pending' && (
                  <ActionBtn type="button" $primary onClick={() => setIssuingFor(r)}>{t('taxInvoices.actions.issue')}</ActionBtn>
                )}
                {!isRecipient && r.effective === 'correction_pending' && (
                  <ActionBtn type="button" $danger onClick={() => setCorrectingFor(r)}>{t('taxInvoices.corrections.action', '수정·취소')}</ActionBtn>
                )}
                {!isRecipient && r.status === 'issued' && r.effective === 'issued' && (
                  <ActionBtn type="button" onClick={() => setCorrectingFor(r)}>{t('taxInvoices.corrections.action', '수정·취소')}</ActionBtn>
                )}
              </Cell>
            </Row>
          ))}
        </List>
      )}

      {issuingFor && <IssueModal row={issuingFor} onClose={() => setIssuingFor(null)} onIssued={onIssued} />}
      {correctingFor && <CorrectionModal row={correctingFor} onClose={() => setCorrectingFor(null)} onDone={() => { setCorrectingFor(null); reload(); }} />}
    </Wrap>
  );
}

// 발행기한 셀 — 발행완료는 발행일, 대기는 임박/초과 뱃지
function DueCell({ row, t }: { row: ReceiptDueRow; t: (k: string, opts?: any) => unknown }) {
  if (row.status === 'issued') {
    return <DueMuted>{row.issued_at ? kstDay(row.issued_at) : '—'}</DueMuted>;
  }
  if (!row.due_at) return <DueMuted>—</DueMuted>;
  const dateStr = kstDay(row.due_at);
  const days = kstDaysUntil(row.due_at);
  // 결제 전 발행 — 법정 기한이 아니라 «권장일»(발송 3일 뒤 · 지급기한 7일 전 중 늦은 날). «기한 지남» 을 쓰지 않는다.
  if (row.due_kind === 'pre_payment') {
    if (row.urgency === 'overdue') return <DuePill $tone="soon" title={t('taxInvoices.prePay.dueHint') as string}>{t('taxInvoices.prePay.duePassed') as string}</DuePill>;
    return <DueMuted title={t('taxInvoices.prePay.dueHint') as string}>{t('taxInvoices.prePay.dueOn', { date: dateStr }) as string}</DueMuted>;
  }
  if (row.urgency === 'overdue') {
    return <DuePill $tone="overdue">{t('taxInvoices.due.overdue', '기한 지남') as string}</DuePill>;
  }
  if (row.urgency === 'soon') {
    return <DuePill $tone="soon">{t('taxInvoices.due.dday', { n: Math.max(days, 0), defaultValue: 'D-{{n}}' }) as string}</DuePill>;
  }
  return <DueMuted>{dateStr}</DueMuted>;
}

interface TaxParty { name: string | null; tax_id: string | null; ceo: string | null; address: string | null; phone?: string | null; biz_type: string | null; biz_item: string | null; tax_email?: string | null; }
interface TaxBreakdown {
  invoice_number: string; currency: string; supply_date: string | null;
  supplier: TaxParty; recipient: TaxParty;
  // supply·vat = 줄마다 넣을 공급가액·세액(서버가 합이 맞게 나눠 준다). 세금 포함 청구서는 unit_price·amount 가 포함가
  items: { description: string; detail: string | null; quantity: number; unit_price: number; amount: number; supply?: number; vat?: number }[];
  amounts: { supply: number; vat: number; vat_rate: number; total: number };
  tax_mode?: 'exclusive' | 'inclusive';
}

function IssueModal({ row, onClose, onIssued }: { row: ReceiptDueRow; onClose: () => void; onIssued: () => void }) {
  const { t } = useTranslation('qbill');
  const isCash = row.kind === 'cash';
  const [no, setNo] = useState('');
  const [date, setDate] = useState(kstToday);
  const [file, setFile] = useState<File | null>(null);
  const [fileDropOver, setFileDropOver] = useState(false);
  // #217 — 고객 통지. Irene 결정: **기본 켬**. 수신 주소가 없으면 켤 수 없다.
  const notifyEmail = row.receipt_notify_email || null;
  const [notifyCustomer, setNotifyCustomer] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // #75 — 세금계산서 발행 내역 (공급자·공급받는자·품목·금액). 홈택스/팝빌 옮겨적기용.
  const [bd, setBd] = useState<TaxBreakdown | null>(null);
  useEffect(() => {
    if (isCash) return;
    let cancelled = false;
    apiFetch(`/api/invoices/${row.business_id}/${row.invoice_id}/tax-breakdown`)
      .then(r => r.json())
      .then(j => { if (!cancelled && j.success) setBd(j.data); })
      .catch(() => { /* 내역 조회 실패 — 발행 자체는 가능 */ });
    return () => { cancelled = true; };
  }, [isCash, row.business_id, row.invoice_id]);

  const submit = async () => {
    if (!no.trim() || busy) return;
    setBusy(true);
    setErr(null);
    // 수신 주소가 없으면 체크 상태와 무관하게 보내지 않는다 (서버도 같은 판정을 한다)
    const sendNotify = !!notifyEmail && notifyCustomer;
    try {
      // #77 — 발행 파일(선택) 업로드 → file_id (고객이 공개 페이지에서 다운로드)
      let fileId: number | undefined;
      if (file) {
        const fd = new FormData();
        fd.append('file', file);
        const ur = await apiFetch(`/api/files/${row.business_id}`, { method: 'POST', body: fd });
        const uj = await ur.json();
        if (!uj.success || !uj.data?.id) throw new Error(uj.message || (t('taxInvoices.issueModal.fileUploadFailed', { defaultValue: '파일 업로드 실패' }) as string));
        fileId = Number(uj.data.id);
      }
      if (isCash && row.installment_id) {
        await markInstallmentCashReceipt(row.business_id, row.invoice_id, row.installment_id, { cash_receipt_no: no.trim(), cash_receipt_at: date, file_id: fileId, notify_customer: sendNotify });
      } else if (isCash) {
        await markInvoiceCashReceipt(row.business_id, row.invoice_id, { cash_receipt_no: no.trim(), cash_receipt_at: date, file_id: fileId, notify_customer: sendNotify });
      } else if (row.installment_id) {
        await markInstallmentTaxInvoice(row.business_id, row.invoice_id, row.installment_id, { tax_invoice_no: no.trim(), tax_invoice_at: date, file_id: fileId, notify_customer: sendNotify });
      } else {
        await markInvoiceTaxInvoice(row.business_id, row.invoice_id, { tax_invoice_no: no.trim(), tax_invoice_at: date, file_id: fileId, notify_customer: sendNotify });
      }
      onIssued();
    } catch (e) {
      setErr((e as Error).message || (t('taxInvoices.misc.issueFailed', { defaultValue: '발행 실패' }) as string));
    } finally {
      setBusy(false);
    }
  };

  const title = isCash
    ? t('taxInvoices.issueModal.titleCash', '현금영수증 발행 마킹')
    : t('taxInvoices.issueModal.title');
  const desc = isCash
    ? t('taxInvoices.issueModal.descCash', '외부에서 발행한 현금영수증 승인번호를 입력하세요')
    : t('taxInvoices.issueModal.desc');
  const noLabel = isCash
    ? t('taxInvoices.issueModal.noCash', '승인번호')
    : t('taxInvoices.issueModal.no');
  const noPh = isCash
    ? t('taxInvoices.issueModal.noCashPh', '예: 8자리 승인번호')
    : t('taxInvoices.issueModal.noPh');
  // #75 — 업태/종목 조립 (JSX 인라인 배열 회피)
  const supTypeItem = bd ? [bd.supplier.biz_type, bd.supplier.biz_item].filter(Boolean).join(' / ') : '';
  const recTypeItem = bd ? [bd.recipient.biz_type, bd.recipient.biz_item].filter(Boolean).join(' / ') : '';

  return (
    <ModalBackdrop onClick={onClose}>
      <ModalDialog onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <ModalHead>
          <ModalTitle>{title as string}</ModalTitle>
          <ModalClose type="button" onClick={onClose}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </ModalClose>
        </ModalHead>
        <ModalBody>
          <ModalDesc>{desc as string}</ModalDesc>
          <ModalField>
            <ModalLabel>{noLabel as string}</ModalLabel>
            <ModalInput value={no} autoFocus onChange={e => setNo(e.target.value)} placeholder={noPh as string} />
          </ModalField>
          <ModalField>
            <ModalLabel>{t('taxInvoices.issueModal.date')}</ModalLabel>
            <SingleDateField value={date} onChange={setDate} size="md" />
          </ModalField>
          <ModalField>
            <ModalLabel>{t('taxInvoices.issueModal.fileLabel', { defaultValue: '발행 파일 첨부 (선택)' }) as string}</ModalLabel>
            {/* #232 — 버튼만 있던 첨부를 드롭 가능하게. 회색 라운드 점선 = 드롭 대상 표시. */}
            <FileRow
              $over={fileDropOver}
              onDragOver={e => { e.preventDefault(); setFileDropOver(true); }}
              onDragLeave={() => setFileDropOver(false)}
              onDrop={e => { e.preventDefault(); setFileDropOver(false); const f = e.dataTransfer?.files?.[0]; if (f) setFile(f); }}
            >
              <FileBtn type="button" onClick={() => document.getElementById('receipt-file-input')?.click()}>
                {t('taxInvoices.issueModal.filePick', { defaultValue: '파일 선택' }) as string}
              </FileBtn>
              <FileName>{file ? file.name : (t('taxInvoices.issueModal.fileNone', { defaultValue: '선택된 파일 없음' }) as string)}</FileName>
              {file && <FileClear type="button" onClick={() => setFile(null)} aria-label="clear">×</FileClear>}
              <input id="receipt-file-input" type="file" accept=".pdf,.jpg,.jpeg,.png" style={{ display: 'none' }}
                onChange={e => setFile(e.target.files?.[0] || null)} />
            </FileRow>
            <FileHint>{t('taxInvoices.issueModal.fileHint', { defaultValue: '첨부하면 고객이 공개 청구서 페이지에서 다운로드할 수 있어요. (PDF·이미지)' }) as string}</FileHint>
          </ModalField>

          {/* #217 — 여태 마킹하면 고객에게 조건 없이 메일이 나갔다. 보낼지 고르고, 누구에게 가는지 보여준다. */}
          <ModalField>
            <NotifyRow>
              <NotifyCheck
                type="checkbox"
                id="receipt-notify-customer"
                checked={!!notifyEmail && notifyCustomer}
                disabled={!notifyEmail}
                onChange={e => setNotifyCustomer(e.target.checked)}
              />
              <NotifyLabel htmlFor="receipt-notify-customer" $disabled={!notifyEmail}>
                {t('taxInvoices.issueModal.notifyLabel', { defaultValue: '고객에게 발행 알림 메일 보내기' }) as string}
              </NotifyLabel>
            </NotifyRow>
            <FileHint>
              {notifyEmail
                ? (t('taxInvoices.issueModal.notifyTo', { defaultValue: '받는 곳: {{email}}', email: notifyEmail }) as string)
                : (t('taxInvoices.issueModal.notifyNone', { defaultValue: '등록된 수신 주소가 없어 발송할 수 없어요. 고객 정보에 세금계산서 이메일을 등록해 주세요.' }) as string)}
            </FileHint>
          </ModalField>

          {/* #75 — 발행 내역 (홈택스/팝빌 옮겨적기용, 세금계산서만) */}
          {!isCash && bd && (
            <BdBox>
              <BdHead>{t('taxInvoices.issueModal.bdTitle', { defaultValue: '발행 내역 (아래 내용으로 홈택스/팝빌에서 발행하세요)' }) as string}</BdHead>
              <BdGrid>
                <BdParty>
                  <BdPartyLabel>{t('taxInvoices.issueModal.supplier', { defaultValue: '공급자 (을)' }) as string}</BdPartyLabel>
                  <BdRow><span>{t('taxInvoices.issueModal.bizName', { defaultValue: '상호' }) as string}</span><b>{bd.supplier.name || '—'}</b></BdRow>
                  <BdRow><span>{t('taxInvoices.issueModal.bizNo', { defaultValue: '사업자번호' }) as string}</span><b>{bd.supplier.tax_id || '—'}</b></BdRow>
                  <BdRow><span>{t('taxInvoices.issueModal.ceo', { defaultValue: '대표자' }) as string}</span><b>{bd.supplier.ceo || '—'}</b></BdRow>
                  <BdRow><span>{t('taxInvoices.issueModal.addr', { defaultValue: '주소' }) as string}</span><b>{bd.supplier.address || '—'}</b></BdRow>
                  <BdRow><span>{t('taxInvoices.issueModal.typeItem', { defaultValue: '업태/종목' }) as string}</span><b>{supTypeItem || '—'}</b></BdRow>
                </BdParty>
                <BdParty>
                  <BdPartyLabel>{t('taxInvoices.issueModal.recipient', { defaultValue: '공급받는자 (갑)' }) as string}</BdPartyLabel>
                  <BdRow><span>{t('taxInvoices.issueModal.bizName', { defaultValue: '상호' }) as string}</span><b>{bd.recipient.name || '—'}</b></BdRow>
                  <BdRow><span>{t('taxInvoices.issueModal.bizNo', { defaultValue: '사업자번호' }) as string}</span><b>{bd.recipient.tax_id || '—'}</b></BdRow>
                  <BdRow><span>{t('taxInvoices.issueModal.ceo', { defaultValue: '대표자' }) as string}</span><b>{bd.recipient.ceo || '—'}</b></BdRow>
                  <BdRow><span>{t('taxInvoices.issueModal.addr', { defaultValue: '주소' }) as string}</span><b>{bd.recipient.address || '—'}</b></BdRow>
                  <BdRow><span>{t('taxInvoices.issueModal.typeItem', { defaultValue: '업태/종목' }) as string}</span><b>{recTypeItem || '—'}</b></BdRow>
                  <BdRow><span>{t('taxInvoices.issueModal.taxEmail', { defaultValue: '계산서 이메일' }) as string}</span><b>{bd.recipient.tax_email || '—'}</b></BdRow>
                </BdParty>
              </BdGrid>
              <BdItems>
                {/* 홈택스·팝빌 줄 입력 = 공급가액·세액 — 세금 포함 청구서는 항목 금액이 포함가라 그대로 옮기면 틀린다(2026-10-24) */}
                <BdItemsHead><span>{t('taxInvoices.issueModal.item', { defaultValue: '품목' }) as string}</span><i>{t('taxInvoices.issueModal.qty', { defaultValue: '수량' }) as string}</i><i>{t('taxInvoices.issueModal.unit', { defaultValue: '단가' }) as string}{bd.tax_mode === 'inclusive' ? '*' : ''}</i><i>{t('taxInvoices.issueModal.supplyAmt', { defaultValue: '공급가액' }) as string}</i><i>{t('taxInvoices.issueModal.vatShort', { defaultValue: '세액' }) as string}</i></BdItemsHead>
                {bd.items.map((it, idx) => (
                  <BdItemRow key={idx}><span>{it.description}</span><i>{it.quantity}</i><i>{formatMoney(it.unit_price, row.currency)}</i><i>{formatMoney(it.supply ?? it.amount, row.currency)}</i><i>{formatMoney(it.vat ?? 0, row.currency)}</i></BdItemRow>
                ))}
                {bd.tax_mode === 'inclusive' && <BdNote>{t('taxInvoices.issueModal.inclusiveNote', { defaultValue: '* 단가는 세금 포함가예요 — 줄마다 공급가액·세액을 옮겨 적으세요' }) as string}</BdNote>}
              </BdItems>
              <BdAmt><span>{t('taxInvoices.issueModal.supplyAmt', { defaultValue: '공급가액' }) as string}</span><b>{formatMoney(bd.amounts.supply, row.currency)}</b></BdAmt>
              <BdAmt><span>{t('taxInvoices.issueModal.vat', { defaultValue: '세액 (VAT)' }) as string}</span><b>{formatMoney(bd.amounts.vat, row.currency)}</b></BdAmt>
              <BdAmt $total><span>{t('taxInvoices.issueModal.total', { defaultValue: '합계' }) as string}</span><b>{formatMoney(bd.amounts.total, row.currency)}</b></BdAmt>
            </BdBox>
          )}
          <Hint>
            <KindBadge $cash={isCash} style={{ marginRight: 6 }}>
              {isCash ? t('taxInvoices.kind.cash', '현금영수증') : t('taxInvoices.kind.tax', '세금계산서')}
            </KindBadge>
            {row.invoice_number}
            {row.installment_no ? ` · ${t('taxInvoices.misc.roundSuffix', { n: row.installment_no, defaultValue: '{{n}}차' })}${row.installment_label ? ` · ${row.installment_label}` : ''}` : ''}
            {row.issue_mode === 'once' ? ` · ${t('taxInvoices.misc.onceTotal')}` : ''}
            {' · '}{formatMoney(row.amount, row.currency)}
            {row.supply != null && row.installment_no ? ` (${t('taxInvoices.issueModal.supplyAmt', { defaultValue: '공급가액' })} ${formatMoney(row.supply, row.currency)} · ${t('taxInvoices.issueModal.vatShort', { defaultValue: '세액' })} ${formatMoney(row.vat ?? 0, row.currency)})` : ''}
            {row.recipient_name ? ` · ${row.recipient_name}` : ''}
          </Hint>
          {err && <ErrLine>! {err}</ErrLine>}
        </ModalBody>
        <ModalFooter>
          <SecondaryBtn type="button" onClick={onClose}>{t('taxInvoices.issueModal.cancel')}</SecondaryBtn>
          <PrimaryBtn type="button" disabled={!no.trim() || busy} onClick={submit}>
            {busy ? t('common.issuing') : t('taxInvoices.issueModal.submit')}
          </PrimaryBtn>
        </ModalFooter>
      </ModalDialog>
    </ModalBackdrop>
  );
}

// 수정·취소 발행 마킹 (수정세금계산서 / 현금영수증 취소) — 부가세법 §70 6 사유
const REASONS: CorrectionReason[] = ['cancel', 'amount_change', 'return', 'clerical', 'duplicate', 'other'];

function CorrectionModal({ row, onClose, onDone }: { row: ReceiptDueRow; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation('qbill');
  const isCash = row.kind === 'cash';
  // 취소건(correction_pending)은 cancel 기본, 그 외는 amount_change 기본
  const [reason, setReason] = useState<CorrectionReason>(row.effective === 'correction_pending' ? 'cancel' : 'amount_change');
  const [no, setNo] = useState('');
  const [date, setDate] = useState(kstToday);
  const [delta, setDelta] = useState('');
  const [note, setNote] = useState('');
  // #217 — 정정 통지도 여태 조건 없이 나갔다(운영 발송 0건이라 지금이 고칠 적기 — Fable 판정).
  const corrNotifyEmail = row.receipt_notify_email || null;
  const [corrNotify, setCorrNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // 사유 변경 시 금액부호 기본값 prefill (전액취소/반품/중복=음수)
  const fullNeg = -Math.abs(Number(row.amount || 0));
  useEffect(() => {
    if (reason === 'cancel' || reason === 'duplicate') setDelta(String(fullNeg));
    else if (reason === 'return') setDelta(String(fullNeg));
    else setDelta('');
  }, [reason]); // eslint-disable-line react-hooks/exhaustive-deps

  const reasonOptions = REASONS.map(r => ({ value: r, label: t(`taxInvoices.corrections.reason.${r}`) as string }));
  const submit = async () => {
    if (!no.trim() || busy) return;
    setBusy(true); setErr(null);
    try {
      await markReceiptCorrection(row.business_id, row.invoice_id, row.installment_id, {
        kind: row.kind, reason,
        corrected_no: no.trim(), written_at: date,
        amount_delta: delta !== '' ? Number(delta) : undefined,
        customer_note: note.trim() || undefined,
        notify_customer: !!corrNotifyEmail && corrNotify,
      });
      onDone();
    } catch (e) {
      setErr((e as Error).message || (t('taxInvoices.corrections.failed', { defaultValue: '정정 실패' }) as string));
    } finally { setBusy(false); }
  };

  const noLabel = isCash ? t('taxInvoices.corrections.cancelNo', '취소 승인번호') : t('taxInvoices.corrections.amendNo', '수정세금계산서 발행번호');

  return (
    <ModalBackdrop onClick={onClose}>
      <ModalDialog onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <ModalHead>
          <ModalTitle>{isCash ? t('taxInvoices.corrections.titleCash', '현금영수증 취소 마킹') : t('taxInvoices.corrections.title', '수정세금계산서 발행 마킹')}</ModalTitle>
          <ModalClose type="button" onClick={onClose}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </ModalClose>
        </ModalHead>
        <ModalBody>
          <ModalField>
            <ModalLabel>{t('taxInvoices.corrections.reasonLabel', '수정 사유')}</ModalLabel>
            <PlanQSelect
              options={reasonOptions}
              value={reasonOptions.find(o => o.value === reason) || null}
              onChange={(opt) => { const o = opt as { value: string } | null; if (o) setReason(o.value as CorrectionReason); }}
              size="md"
            />
          </ModalField>
          <GuideBox>{t(`taxInvoices.corrections.guide.${reason}`, { defaultValue: '외부(홈택스/팝빌)에서 발행 후 번호를 입력하세요.' }) as string}</GuideBox>
          <ModalField>
            <ModalLabel>{noLabel as string}</ModalLabel>
            <ModalInput value={no} autoFocus onChange={e => setNo(e.target.value)} placeholder={t('taxInvoices.corrections.noPh', { defaultValue: '발행/승인 번호' }) as string} />
          </ModalField>
          <ModalField>
            <ModalLabel>{t('taxInvoices.corrections.writtenAt', '작성일자')}</ModalLabel>
            <SingleDateField value={date} onChange={setDate} size="md" />
          </ModalField>
          {!isCash && (
            <ModalField>
              <ModalLabel>{t('taxInvoices.corrections.delta', '증감액 (취소·반품은 음수)')}</ModalLabel>
              <ModalInput value={delta} onChange={e => setDelta(e.target.value)} inputMode="numeric" placeholder="-1100000" />
            </ModalField>
          )}
          <ModalField>
            <ModalLabel>{t('taxInvoices.corrections.note', '고객 안내 메모 (선택)')}</ModalLabel>
            <ModalInput value={note} onChange={e => setNote(e.target.value)} placeholder={t('taxInvoices.corrections.notePh', { defaultValue: '예: 계약 해지에 따른 취소' }) as string} />
          </ModalField>
          <ModalField>
            <NotifyRow>
              <NotifyCheck
                type="checkbox"
                id="correction-notify-customer"
                checked={!!corrNotifyEmail && corrNotify}
                disabled={!corrNotifyEmail}
                onChange={e => setCorrNotify(e.target.checked)}
              />
              <NotifyLabel htmlFor="correction-notify-customer" $disabled={!corrNotifyEmail}>
                {t('taxInvoices.corrections.notifyLabel', { defaultValue: '고객에게 정정 알림 메일 보내기' }) as string}
              </NotifyLabel>
            </NotifyRow>
            <FileHint>
              {corrNotifyEmail
                ? (t('taxInvoices.issueModal.notifyTo', { defaultValue: '받는 곳: {{email}}', email: corrNotifyEmail }) as string)
                : (t('taxInvoices.issueModal.notifyNone', { defaultValue: '등록된 수신 주소가 없어 발송할 수 없어요. 고객 정보에 세금계산서 이메일을 등록해 주세요.' }) as string)}
            </FileHint>
          </ModalField>
          <Hint>
            <KindBadge $cash={isCash} style={{ marginRight: 6 }}>
              {isCash ? t('taxInvoices.kind.cash', '현금영수증') : t('taxInvoices.kind.tax', '세금계산서')}
            </KindBadge>
            {row.invoice_number}{row.installment_no ? ` · ${t('taxInvoices.misc.roundSuffix', { n: row.installment_no, defaultValue: '{{n}}차' })}` : ''} · {formatMoney(row.amount, row.currency)}
            {row.issued_no ? ` · ${t('taxInvoices.corrections.original', { defaultValue: '원' })} ${row.issued_no}` : ''}
          </Hint>
          {err && <ErrLine>! {err}</ErrLine>}
        </ModalBody>
        <ModalFooter>
          <SecondaryBtn type="button" onClick={onClose}>{t('taxInvoices.issueModal.cancel')}</SecondaryBtn>
          <PrimaryBtn type="button" disabled={!no.trim() || busy} onClick={submit}>
            {busy ? t('common.issuing') : t('taxInvoices.corrections.submit', '정정 마킹')}
          </PrimaryBtn>
        </ModalFooter>
      </ModalDialog>
    </ModalBackdrop>
  );
}

const Wrap = styled.div`display: flex; flex-direction: column; gap: 14px;`;
const GuideBox = styled.div`
  font-size: 0.6875rem; color: #1E40AF; background: #EFF6FF; border: 1px solid #BFDBFE;
  border-radius: 8px; padding: 8px 10px; line-height: 1.5;
`;
const ErrLine = styled.div`font-size: 0.75rem; color: #991B1B; background: #FEF2F2; padding: 6px 10px; border-radius: 6px;`;
const InfoBox = styled.div`
  display: flex; gap: 10px; align-items: flex-start;
  background: #EFF6FF; border: 1px solid #BFDBFE; border-radius: 10px; padding: 12px 14px;
`;
const InfoIcon = styled.div`
  width: 22px; height: 22px; border-radius: 50%; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: #2563EB; color: #fff; font-size: 0.75rem; font-weight: 700;
`;
const InfoTitle = styled.div`font-size: 0.75rem; font-weight: 700; color: #1E40AF;`;
const InfoDesc = styled.div`font-size: 0.6875rem; color: #1E40AF; line-height: 1.5; margin-top: 2px;`;
const AskCountry = styled.div`font-size: 0.8125rem; color: #475569; line-height: 1.5; a { color: #0F766E; font-weight: 600; }`;
const OverdueBanner = styled.div`
  font-size: 0.75rem; font-weight: 600; color: #991B1B;
  background: #FEF2F2; border: 1px solid #FECACA; border-radius: 10px; padding: 10px 14px;
`;
const Empty = styled.div`
  text-align: center; padding: 60px 20px; color: #94A3B8; font-size: 0.8125rem;
  background: #fff; border: 1px dashed #E2E8F0; border-radius: 12px;
`;
const List = styled.div`
  background: #fff; border: 1px solid #E2E8F0; border-radius: 12px;
  overflow-x: auto;
  &::-webkit-scrollbar { height: 6px; }
  &::-webkit-scrollbar-thumb { background: #CBD5E1; border-radius: 3px; }
`;
const ListHead = styled.div`
  display: flex; gap: 12px; padding: 10px 16px; background: #F8FAFC; border-bottom: 1px solid #E2E8F0;
  font-size: 0.6875rem; font-weight: 700; color: #64748B; text-transform: uppercase; letter-spacing: 0.4px;
  min-width: 940px;
`;
const Row = styled.div`
  display: flex; gap: 12px; padding: 12px 16px; border-bottom: 1px solid #F1F5F9; align-items: center;
  &:last-child { border-bottom: none; }
  &:hover { background: #F8FAFC; }
  min-width: 940px;
`;
const Cell = styled.div`flex: 1; min-width: 0;`;
const KindBadge = styled.span<{ $cash?: boolean }>`
  display: inline-block; font-size: 0.6875rem; font-weight: 700; padding: 3px 8px; border-radius: 6px;
  white-space: nowrap;
  background: ${p => p.$cash ? '#ECFDF5' : '#EFF6FF'};
  color: ${p => p.$cash ? '#047857' : '#1D4ED8'};
  border: 1px solid ${p => p.$cash ? '#A7F3D0' : '#BFDBFE'};
`;
const Num = styled.div`font-size: 0.75rem; font-weight: 700; color: #0F172A; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;`;
const ClientName = styled.div`font-size: 0.8125rem; color: #0F172A; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const TaxId = styled.div`font-size: 0.75rem; color: #475569; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;`;
const Amt = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A; font-variant-numeric: tabular-nums;`;
const DueMuted = styled.span`font-size: 0.75rem; color: #64748B;`;
const DuePill = styled.span<{ $tone: 'overdue' | 'soon' }>`
  font-size: 0.6875rem; font-weight: 700; padding: 3px 8px; border-radius: 4px; white-space: nowrap;
  background: ${p => p.$tone === 'overdue' ? '#FEE2E2' : '#FEF3C7'};
  color: ${p => p.$tone === 'overdue' ? '#991B1B' : '#92400E'};
`;
const IssueNo = styled.span`
  font-size: 0.6875rem; font-weight: 600; color: #166534; background: #DCFCE7;
  padding: 3px 8px; border-radius: 4px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
`;
const PrePayWrap = styled.span`display: inline-flex; flex-direction: column; gap: 2px; align-items: flex-start;`;
const PrePayPill = styled.span`
  font-size: 0.6875rem; font-weight: 700; color: #0F766E; background: #F0FDFA; border: 1px solid #99F6E4;
  padding: 2px 7px; border-radius: 4px; white-space: nowrap;
`;
const PrePaySub = styled.span`font-size: 0.6875rem; color: #64748B; white-space: nowrap;`;
const UnpaidWarn = styled.span`
  display: block; margin-top: 3px; font-size: 0.6875rem; font-weight: 600; color: #92400E; white-space: normal; word-break: keep-all;
`;
const Pending = styled.span`
  font-size: 0.6875rem; font-weight: 700; color: #92400E; background: #FEF3C7;
  padding: 3px 8px; border-radius: 4px;
`;
const ActionBtn = styled.button<{ $primary?: boolean; $danger?: boolean }>`
  padding: 6px 12px; font-size: 0.75rem; font-weight: 600; white-space: nowrap;
  background: ${p => p.$primary ? '#14B8A6' : '#fff'};
  color: ${p => p.$danger ? '#B91C1C' : p.$primary ? '#fff' : '#334155'};
  border: 1px solid ${p => p.$danger ? '#FCA5A5' : p.$primary ? '#14B8A6' : '#E2E8F0'};
  border-radius: 6px; cursor: pointer;
  &:hover { background: ${p => p.$primary ? '#0D9488' : p.$danger ? '#FEF2F2' : '#F8FAFC'}; }
`;
const CorrPendingBadge = styled.span`
  font-size: 0.6875rem; font-weight: 700; color: #991B1B; background: #FEE2E2;
  padding: 3px 8px; border-radius: 4px; white-space: nowrap;
`;
const CorrBadge = styled.span<{ $canceled?: boolean }>`
  font-size: 0.6875rem; font-weight: 600; padding: 3px 8px; border-radius: 4px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace; white-space: nowrap;
  display: inline-block; max-width: 120px; overflow: hidden; text-overflow: ellipsis;
  color: ${p => p.$canceled ? '#991B1B' : '#92400E'};
  background: ${p => p.$canceled ? '#FEE2E2' : '#FEF3C7'};
`;
const ModalBackdrop = styled.div`
  overflow-y: auto;
  position: fixed; inset: var(--pq-popup-top, 0px) 0 0; background: rgba(15,23,42,0.5);
  display: flex; align-items: center; justify-content: center; z-index: 1100; padding: 20px;
`;
const ModalDialog = styled.div`
  max-height: calc(100vh - 40px);
  background: #fff; border-radius: 12px; max-width: 460px; width: 100%;
  display: flex; flex-direction: column; box-shadow: 0 24px 64px rgba(0,0,0,0.2);
`;
const ModalHead = styled.div`
  display: flex; justify-content: space-between; align-items: center;
  padding: 16px 20px; border-bottom: 1px solid #F1F5F9;
`;
const ModalTitle = styled.h3`font-size: 0.9375rem; font-weight: 700; color: #0F172A; margin: 0;`;
const ModalClose = styled.button`
  width: 26px; height: 26px; display: inline-flex; align-items: center; justify-content: center;
  background: transparent; border: none; cursor: pointer; color: #64748B; border-radius: 4px;
  &:hover { background: #F1F5F9; }
`;
// #216 — overflow-y·min-height 가 있어야 다이얼로그의 max-height 안에서 **본문이** 스크롤된다.
//   없으면 내용이 흰 카드 밖(백드롭 위)으로 흘러나와 요약칩·푸터가 떠 보인다(Fable 실측 스필 133~273px).
const ModalBody = styled.div`padding: 18px 20px; display: flex; flex-direction: column; gap: 12px; overflow-y: auto; min-height: 0;`;
const ModalDesc = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const ModalField = styled.div`display: flex; flex-direction: column; gap: 4px;`;
const ModalLabel = styled.label`font-size: 0.6875rem; font-weight: 600; color: #475569;`;
const ModalInput = styled.input`
  width: 100%; padding: 8px 10px; font-size: 0.8125rem;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 6px;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
`;
const Hint = styled.div`font-size: 0.6875rem; color: #94A3B8; padding: 8px 10px; background: #F8FAFC; border-radius: 6px; line-height: 1.7;`;
// #77 — 발행 파일 첨부
const FileRow = styled.div<{ $over?: boolean }>`display: flex; align-items: center; gap: 8px;
  padding: 10px;
  border: 1px dashed ${p => (p.$over ? '#14B8A6' : '#CBD5E1')};
  border-radius: 8px;
  background: ${p => (p.$over ? '#F0FDFA' : '#F8FAFC')};
  transition: border-color 0.15s, background 0.15s;
`;
const NotifyRow = styled.div`display: flex; align-items: center; gap: 8px;`;
const NotifyCheck = styled.input`width: 16px; height: 16px; accent-color: #14B8A6; cursor: pointer;
  &:disabled { cursor: not-allowed; opacity: 0.5; }`;
const NotifyLabel = styled.label<{ $disabled?: boolean }>`
  font-size: 0.8125rem; font-weight: 600; cursor: ${p => (p.$disabled ? 'not-allowed' : 'pointer')};
  color: ${p => (p.$disabled ? '#94A3B8' : '#0F172A')};`;
const FileBtn = styled.button`
  flex-shrink: 0; padding: 7px 12px; font-size: 0.75rem; font-weight: 600;
  color: #334155; background: #fff; border: 1px solid #E2E8F0; border-radius: 6px; cursor: pointer;
  &:hover { border-color: #14B8A6; color: #0F766E; }
`;
const FileName = styled.span`flex: 1; min-width: 0; font-size: 0.75rem; color: #64748B; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const FileClear = styled.button`
  flex-shrink: 0; width: 22px; height: 22px; border: none; background: transparent;
  color: #94A3B8; font-size: 1rem; cursor: pointer; border-radius: 4px;
  &:hover { background: #F1F5F9; color: #EF4444; }
`;
const FileHint = styled.div`font-size: 0.6875rem; color: #94A3B8; line-height: 1.5;`;
// #75 — 발행 내역 패널 (read-only, 홈택스 복사용)
const BdBox = styled.div`border: 1px solid #E2E8F0; border-radius: 10px; padding: 12px 14px; background: #F8FAFC; display: flex; flex-direction: column; gap: 10px;`;
const BdHead = styled.div`font-size: 0.75rem; font-weight: 700; color: #0F766E;`;
const BdGrid = styled.div`display: grid; grid-template-columns: 1fr 1fr; gap: 12px; @media (max-width: 560px) { grid-template-columns: 1fr; }`;
const BdParty = styled.div`display: flex; flex-direction: column; gap: 3px; background: #fff; border: 1px solid #E2E8F0; border-radius: 8px; padding: 8px 10px;`;
const BdPartyLabel = styled.div`font-size: 0.6875rem; font-weight: 700; color: #475569; margin-bottom: 2px;`;
const BdRow = styled.div`display: flex; gap: 6px; font-size: 0.6875rem; line-height: 1.5; span { color: #94A3B8; flex-shrink: 0; min-width: 56px; } b { color: #0F172A; font-weight: 600; word-break: break-all; }`;
const BdItems = styled.div`display: flex; flex-direction: column; background: #fff; border: 1px solid #E2E8F0; border-radius: 8px; overflow: hidden;`;
const BdItemsHead = styled.div`display: grid; grid-template-columns: minmax(0, 1fr) 36px 80px 84px 72px; gap: 6px; padding: 6px 10px; background: #F1F5F9; font-size: 0.625rem; font-weight: 700; color: #64748B; i { text-align: right; font-style: normal; }`;
const BdItemRow = styled.div`display: grid; grid-template-columns: minmax(0, 1fr) 36px 80px 84px 72px; gap: 6px; padding: 6px 10px; border-top: 1px solid #F1F5F9; font-size: 0.6875rem; color: #0F172A; span { word-break: break-all; } i { text-align: right; font-style: normal; }`;
const BdNote = styled.div`padding: 6px 10px; border-top: 1px solid #F1F5F9; font-size: 0.625rem; color: #64748B;`;
const BdAmt = styled.div<{ $total?: boolean }>`display: flex; justify-content: flex-end; gap: 12px; font-size: ${p => (p.$total ? '0.8125rem' : '0.6875rem')}; span { color: #64748B; } b { color: ${p => (p.$total ? '#0F766E' : '#0F172A')}; font-weight: ${p => (p.$total ? 700 : 600)}; min-width: 96px; text-align: right; }`;
const ModalFooter = styled.div`
  display: flex; justify-content: flex-end; gap: 8px; padding: 12px 20px;
  border-top: 1px solid #F1F5F9;
`;
const PrimaryBtn = styled.button`
  padding: 8px 16px; font-size: 0.8125rem; font-weight: 700; color: #fff; background: #14B8A6;
  border: none; border-radius: 6px; cursor: pointer;
  &:hover:not(:disabled) { background: #0D9488; }
  &:disabled { background: #CBD5E1; cursor: not-allowed; }
`;
const SecondaryBtn = styled.button`
  padding: 8px 14px; font-size: 0.8125rem; font-weight: 600; color: #334155;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 6px; cursor: pointer;
  &:hover { background: #F8FAFC; }
`;

// #274 — 고객에게 보이는 증빙 상태(발행 예정/완료). 발행자 액션 버튼 자리를 대신한다.
const RecipientState = styled.span`
  display: inline-flex; align-items: center; padding: 2px 8px;
  font-size: 0.6875rem; font-weight: 600; color: #475569;
  background: #F1F5F9; border: 1px solid #E2E8F0; border-radius: 999px;
`;
