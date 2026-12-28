// 결제 추적 — 회차별 임박/완료 큐 (실 API)
//   2026-12-15 (Irene «결제추적에서 눌렀는데 우측패널 열릴 때 왜 전체로 탭이 이동해? … 같은 우측패널 열려야지 · 리스트에도 액션버튼»)
//   — 줄을 누르면 이 탭 그대로 같은 상세(InvoiceDetailDrawer)가 열린다(?invoice= · 다시 누르면 닫힘).
//   — 줄마다 결제 완료·발행번호 버튼(InvoiceQuickButtons, 상세와 같은 판정·처리) · 실시간 갱신(§16).
import { useCallback, useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { joinRoom, leaveRoom, onSocket } from '../../services/socket';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { invoiceViewerOf, invoiceCapsOf } from './invoiceCaps';
import InvoiceDetailDrawer from './InvoiceDetailDrawer';
import InvoiceQuickButtons from './InvoiceQuickButtons';
import BankMatchModal from './BankMatchModal';
import ActionButton from '../../components/Common/ActionButton';
import { useInvoicePayActions } from './useInvoicePayActions';
import {
  listInvoices, formatMoney, installmentStatusColor,
  type ApiInstallment, type ApiInvoice,
} from '../../services/invoices';

type PaymentTab = 'upcoming' | 'completed' | 'all';

interface FlatRow {
  invoice: ApiInvoice;
  installment: ApiInstallment | null;  // 단일 청구서면 null
  amount: number;
  due_date: string | null;
  status: string;
  paid_at: string | null;
}

export default function PaymentsTab() {
  const { t } = useTranslation('qbill');
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const businessId = user?.business_id ? Number(user.business_id) : null;
  const viewer = invoiceViewerOf(user);
  const caps = invoiceCapsOf(viewer);
  const [tab, setTab] = useState<PaymentTab>('upcoming');
  const [invoices, setInvoices] = useState<ApiInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);   // 조회 실패를 «임박한 결제가 없습니다» 로 말하지 않는다(2026-12-28)
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  const [bankOpen, setBankOpen] = useState(false);

  useEffect(() => {
    if (!businessId) { setLoading(false); return; }
    let cancelled = false;
    // 처음 한 번만 «불러오는 중» — 다시 읽을 때 목록이 사라졌다 나타나면 보던 자리가 흔들린다
    if (reloadKey === 0) setLoading(true);
    listInvoices(businessId)
      .then(list => { if (!cancelled) { setInvoices(list); setFailed(false); } })
      .catch(() => { if (!cancelled) setFailed(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [businessId, reloadKey]);

  // 실시간 — 다른 창·사람이 결제 완료·발행을 하면 이 목록도 바로(InvoicesTab 과 같은 신호)
  useVisibilityRefresh(reload);
  useEffect(() => {
    if (!businessId) return;
    let pending: number | null = null;
    const debounced = () => {
      if (pending) return;
      pending = window.setTimeout(() => { pending = null; reload(); }, 250);
    };
    joinRoom(`business:${businessId}`);
    const offs = ['invoice:new', 'invoice:updated', 'invoice:deleted', 'inbox:refresh', 'client:updated'].map((ev) => onSocket(ev, debounced));
    return () => { if (pending) window.clearTimeout(pending); leaveRoom(`business:${businessId}`); offs.forEach((off) => off()); };
  }, [businessId, reload]);

  // 같은 상세를 이 탭에서 연다 — ?invoice=:id (다시 누르면 닫힘)
  const selectedId = useMemo(() => {
    const n = Number(new URLSearchParams(location.search).get('invoice'));
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [location.search]);
  const setSelected = useCallback((id: number | null) => {
    const sp = new URLSearchParams(location.search);
    if (id == null) sp.delete('invoice'); else sp.set('invoice', String(id));
    navigate(`${location.pathname}${sp.toString() ? `?${sp.toString()}` : ''}`, { replace: true });
  }, [location.pathname, location.search, navigate]);
  const selectedInvoice = selectedId ? invoices.find((i) => i.id === selectedId) || null : null;
  const pay = useInvoicePayActions(() => { reload(); });

  const allRows = useMemo(() => buildRows(invoices), [invoices]);

  const filtered = useMemo(() => {
    if (tab === 'all') return allRows;
    if (tab === 'completed') return allRows.filter(r => r.status === 'paid');
    // upcoming = pending + sent + overdue
    return allRows.filter(r => r.status === 'pending' || r.status === 'sent' || r.status === 'overdue');
  }, [tab, allRows]);

  return (
    <Wrap>
      {viewer === 'owner' && businessId && (
        <BankRow><ActionButton tone="secondary" size="sm" data-testid="bank-match-open" onClick={() => setBankOpen(true)}>{t('expense.bank.open')}</ActionButton></BankRow>
      )}
      {bankOpen && businessId && <BankMatchModal businessId={businessId} onClose={() => setBankOpen(false)} onDone={reload} />}
      <TabBar role="tablist">
        {(['upcoming', 'completed', 'all'] as PaymentTab[]).map(k => {
          const cnt = k === 'all' ? allRows.length :
            k === 'completed' ? allRows.filter(r => r.status === 'paid').length :
            allRows.filter(r => r.status !== 'paid' && r.status !== 'canceled').length;
          return (
            <TabBtn key={k} role="tab" aria-selected={tab === k} $active={tab === k} onClick={() => setTab(k)}>
              <span>{t(`payments.tabs.${k}`)}</span>
              {cnt > 0 && <TabCount $active={tab === k}>{cnt}</TabCount>}
            </TabBtn>
          );
        })}
      </TabBar>

      {loading ? (
        <Empty>{t('common.loading')}</Empty>
      ) : filtered.length === 0 ? (
        <Empty role={failed ? 'alert' : undefined}>{failed ? t('payments.loadFailed') : t(`payments.empty.${tab}`)}</Empty>
      ) : (
        <List>
          <ListHead>
            <Cell style={{ width: 130 }}>{t('payments.col.invoice')}</Cell>
            <Cell style={{ width: 100 }}>{t('payments.col.round')}</Cell>
            <Cell>{t('payments.col.client')}</Cell>
            <Cell style={{ width: 130 }}>{t('payments.col.due')}</Cell>
            <Cell style={{ width: 130, textAlign: 'right' }}>{t('payments.col.amount')}</Cell>
            <Cell style={{ width: 110 }}>{t('payments.col.status')}</Cell>
            {caps.canMarkPaid && <Cell style={{ width: 190 }}>{t('payments.col.actions')}</Cell>}
          </ListHead>
          {filtered.map((r, i) => {
            const sc = installmentStatusColor((r.status as any) || 'pending');
            const client = r.invoice.Client || r.invoice.client;
            return (
              <Row key={`${r.invoice.id}-${r.installment?.id || 'single'}-${i}`} $active={selectedId === r.invoice.id}
                data-testid={`payments-row-${r.invoice.id}-${r.installment?.installment_no || 0}`}
                onClick={() => setSelected(selectedId === r.invoice.id ? null : r.invoice.id)}>
                <Cell style={{ width: 130 }}>
                  <RowNum>{r.invoice.invoice_number}</RowNum>
                </Cell>
                <Cell style={{ width: 100 }}>
                  {r.installment ? (
                    <RoundChip>{t('payments.round', { no: r.installment.installment_no, label: r.installment.label || '', defaultValue: '{{no}}차 · {{label}}' })}</RoundChip>
                  ) : (
                    <SingleChip>{t('payments.single', '단일')}</SingleChip>
                  )}
                </Cell>
                <Cell>
                  <ClientName title={client?.display_name || client?.biz_name || client?.company_name || undefined}>{client?.display_name || client?.biz_name || client?.company_name || '—'}</ClientName>
                  <ClientTitle>{r.invoice.title}</ClientTitle>
                </Cell>
                <Cell style={{ width: 130 }}>
                  <DueDate>{r.due_date ? String(r.due_date).slice(0, 10) : '—'}</DueDate>
                  {r.status === 'overdue' && <Overdue>{t('payments.filter.overdue', '연체')}</Overdue>}
                </Cell>
                <Cell style={{ width: 130, textAlign: 'right' }}>
                  <Amt>{formatMoney(r.amount, r.invoice.currency)}</Amt>
                </Cell>
                <Cell style={{ width: 110 }}>
                  <StatusBadge $bg={sc.bg} $fg={sc.fg}>
                    <Dot $color={sc.dot} />
                    {t(`detail.installments.status.${r.status}` as any, { defaultValue: r.status })}
                  </StatusBadge>
                </Cell>
                {caps.canMarkPaid && (
                  <Cell style={{ width: 190 }}>
                    <InvoiceQuickButtons invoice={r.invoice} only={{ installment: r.installment }} busy={pay.busy}
                      onPay={(inv, ins) => pay.markPaid(inv, ins)}
                      onReceipt={(inv, st) => pay.openReceipt(inv, st.installment ? st.installment.id : null, st.kind)} />
                  </Cell>
                )}
              </Row>
            );
          })}
        </List>
      )}

      {caps.canMarkPaid && pay.dialogs}
      {/* 청구서 탭과 같은 우측 상세 — 여기서 열고 닫아도 결제 추적 탭에 그대로 있다 */}
      <InvoiceDetailDrawer
        invoice={selectedInvoice}
        onClose={() => setSelected(null)}
        onChanged={reload}
        onEdit={viewer === 'recipient' ? undefined : (id) => navigate(`/bills?tab=invoices&invoice=${id}`)}
      />
    </Wrap>
  );
}

function buildRows(invoices: ApiInvoice[]): FlatRow[] {
  const rows: FlatRow[] = [];
  for (const inv of invoices) {
    if (inv.status === 'draft' || inv.status === 'canceled') continue;
    const installments = inv.installments || [];
    if (installments.length > 0) {
      // 회차 연체 = 안 낸 회차의 기한이 지남(UTC 날짜 — 서버 services/invoiceOverdue 와 같은 기준). 회차 행에는 cron 이 상태를 쓰지 않는다.
      //   기한 없는 회차는 연체 아님 — 단 한 회차도 안 냈고 첫 미결제 회차면 청구서 기한(서버와 같은 폴백)
      const todayUtc = new Date().toISOString().slice(0, 10);
      const anyPaid = installments.some(i => i.status === 'paid');
      const firstOpen = [...installments].sort((a, b) => a.installment_no - b.installment_no).find(i => i.status !== 'paid' && i.status !== 'canceled');
      for (const ins of installments) {
        const open = ins.status !== 'paid' && ins.status !== 'canceled';
        const own = ins.due_date ? String(ins.due_date).slice(0, 10) : null;
        const due = own || (!anyPaid && firstOpen && firstOpen.id === ins.id && inv.due_date ? String(inv.due_date).slice(0, 10) : null);
        rows.push({
          invoice: inv, installment: ins,
          amount: Number(ins.amount || 0), due_date: ins.due_date,
          status: open && due && due < todayUtc ? 'overdue' : ins.status, paid_at: ins.paid_at,
        });
      }
    } else {
      rows.push({
        invoice: inv, installment: null,
        amount: Number(inv.grand_total || 0), due_date: inv.due_date,
        status: inv.status === 'overdue' ? 'overdue' : inv.status === 'paid' ? 'paid' : 'sent',
        paid_at: inv.paid_at,
      });
    }
  }
  return rows.sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''));
}

const Wrap = styled.div`display: flex; flex-direction: column; gap: 14px;`;
const BankRow = styled.div`display: flex; justify-content: flex-end;`;
const TabBar = styled.div`display: flex; gap: 4px; border-bottom: 1px solid #E2E8F0; padding: 0 4px;`;
const TabBtn = styled.button<{ $active: boolean }>`
  display: inline-flex; align-items: center; gap: 6px;
  padding: 9px 14px; margin-bottom: -1px;
  font-size: 0.8125rem; font-weight: 600;
  background: transparent; border: none; cursor: pointer;
  color: ${p => p.$active ? '#0F766E' : '#64748B'};
  border-bottom: 2px solid ${p => p.$active ? '#0D9488' : 'transparent'};
  &:hover { color: #0F172A; }
`;
const TabCount = styled.span<{ $active: boolean }>`
  font-size: 0.6875rem; font-weight: 700; padding: 1px 6px; border-radius: 999px;
  background: ${p => p.$active ? '#CCFBF1' : '#F1F5F9'};
  color: ${p => p.$active ? '#0F766E' : '#64748B'};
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
  min-width: 900px;
`;
const Row = styled.div<{ $active?: boolean }>`
  display: flex; gap: 12px; padding: 14px 16px; border-bottom: 1px solid #F1F5F9; align-items: center; cursor: pointer;
  background: ${p => (p.$active ? '#F0FDFA' : 'transparent')};
  &:last-child { border-bottom: none; }
  &:hover { background: ${p => (p.$active ? '#F0FDFA' : '#F8FAFC')}; }
  min-width: 900px;
`;
const Cell = styled.div`flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px;`;
const RowNum = styled.div`
  font-size: 0.75rem; font-weight: 700; color: #0F172A; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
`;
const RoundChip = styled.span`
  display: inline-block; align-self: flex-start;
  font-size: 0.6875rem; font-weight: 600; color: #0F766E;
  background: #F0FDFA; border: 1px solid #99F6E4;
  padding: 2px 8px; border-radius: 999px;
`;
const SingleChip = styled.span`
  display: inline-block; align-self: flex-start;
  font-size: 0.6875rem; font-weight: 600; color: #475569;
  background: #F1F5F9; padding: 2px 8px; border-radius: 999px;
`;
const ClientName = styled.div`white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
const ClientTitle = styled.div`font-size: 0.6875rem; color: #64748B; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
const DueDate = styled.div`font-size: 0.75rem; color: #475569; font-variant-numeric: tabular-nums;`;
const Overdue = styled.span`font-size: 0.625rem; font-weight: 700; color: #991B1B; align-self: flex-start;`;
const Amt = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A; font-variant-numeric: tabular-nums;`;
const StatusBadge = styled.span<{ $bg: string; $fg: string }>`
  display: inline-flex; align-items: center; gap: 5px; align-self: flex-start;
  padding: 3px 8px 3px 7px; font-size: 0.6875rem; font-weight: 700;
  background: ${p => p.$bg}; color: ${p => p.$fg}; border-radius: 999px;
`;
const Dot = styled.span<{ $color: string }>`width: 6px; height: 6px; border-radius: 50%; background: ${p => p.$color};`;
