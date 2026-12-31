import { useMemo, useState, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import { dateStrInTz } from '../../utils/timezones';
import { useAuth } from '../../contexts/AuthContext';
import { invoiceViewerOf, invoiceCapsOf } from './invoiceCaps';
import InvoiceQuickButtons from './InvoiceQuickButtons';
import { useInvoicePayActions } from './useInvoicePayActions';
import { joinRoom, leaveRoom, onSocket } from '../../services/socket';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import {
  listInvoices, formatMoney, invoiceStatusColor, countByStatus,
  type ApiInvoice, type InvoiceStatus,
} from '../../services/invoices';
import InvoiceDetailDrawer from './InvoiceDetailDrawer';
import DetailFallbackDrawer from '../../components/Common/DetailFallbackDrawer';
import { useDirectDetail } from '../../hooks/useDirectDetail';
import NewInvoiceModal from './NewInvoiceModal';
import AccountingExportButton from './AccountingExportButton';
import { ChipBar, Chip, ChipCount } from '../../components/QBill/FilterChips';
import HighlightText from '../../components/Common/HighlightText';
import { phoneIconOnly } from '../../components/Common/headerCta';

type Filter = InvoiceStatus | 'all';

const FILTER_KEYS: Filter[] = ['all', 'draft', 'sent', 'partially_paid', 'paid', 'overdue', 'canceled'];
// 운영 #274 — 고객에게 'draft' 칩은 **항상 빈 목록**을 내는 죽은 컨트롤이다(백엔드가 draft 를 숨긴다).
//   빈 화면은 사용자에게 고장으로 읽힌다 — 아예 보여주지 않는다.
const RECIPIENT_FILTER_KEYS: Filter[] = FILTER_KEYS.filter((k) => k !== 'draft');

export default function InvoicesTab() {
  const { t } = useTranslation('qbill');
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const businessId = user?.business_id ? Number(user.business_id) : null;
  const isClient = user?.business_role === 'client';
  // #274 — 뷰어 판정은 invoiceCaps 단일 착지점(이 화면은 이미 isClient 를 쓰고 있어 그것과 일치).
  const isRecipient = invoiceViewerOf(user) === 'recipient';
  const filterKeys = isRecipient ? RECIPIENT_FILTER_KEYS : FILTER_KEYS;

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [showNew, setShowNew] = useState(false);
  const [editInvoiceId, setEditInvoiceId] = useState<number | null>(null);  // draft 재편집 대상
  const [invoices, setInvoices] = useState<ApiInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // URL 싱크: ?invoice=:id
  const selectedId = useMemo(() => {
    const v = new URLSearchParams(location.search).get('invoice');
    if (!v) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }, [location.search]);

  // followup 카드 진입: ?new=1&split=1&from_post=:id → 발행 모달 자동 오픈
  const sp = new URLSearchParams(location.search);
  const autoNew = sp.get('new') === '1';
  const prefillSplit = sp.get('split') === '1';
  const prefillPostId = (() => {
    const v = sp.get('from_post');
    if (!v) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  })();
  // Q sale 상담에서 발행 진입: ?client=:id → 받는 고객 자동 선택
  //   ★ 받는 쪽이 이 값을 읽지 않으면 버튼은 **죽은 링크**다(고객이 안 실린 빈 화면으로 간다).
  const prefillClientId = (() => {
    const v = sp.get('client');
    if (!v) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  })();
  // 프로젝트에서 발행 진입: ?project=:id → invoice.project_id 자동 연결
  const prefillProjectId = (() => {
    const v = sp.get('project');
    if (!v) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  })();
  useEffect(() => {
    if (autoNew) setShowNew(true);
  }, [autoNew]);

  // 실 API
  useEffect(() => {
    if (!businessId) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    listInvoices(businessId)
      .then(list => { if (!cancelled) { setInvoices(list); setError(null); } })
      .catch(err => { if (!cancelled) setError(err.message || 'load failed'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [businessId, reloadKey]);

  const reload = useCallback(() => setReloadKey(k => k + 1), []);
  // 목록에서 바로 결제 완료·발행번호 — 상세와 같은 처리 한 벌(대표만 · 서버도 대표 전용)
  const caps = invoiceCapsOf(invoiceViewerOf(user));
  const pay = useInvoicePayActions(() => { reload(); });

  // N+39 — PWA visibility 안전망
  useVisibilityRefresh(reload);

  // N+38 — 실시간 동기화 (CLAUDE.md 운영 안정성 16번 박제).
  // 다른 사용자가 청구서 추가/수정/삭제 시 본인이 페이지 열고 있으면 즉시 보임.
  useEffect(() => {
    if (!businessId) return;
    let pending: number | null = null;
    const debouncedReload = () => {
      if (pending) return;
      pending = window.setTimeout(() => { pending = null; reload(); }, 250);
    };
    joinRoom(`business:${businessId}`);
    const offNew = onSocket('invoice:new', debouncedReload);
    const offUpdated = onSocket('invoice:updated', debouncedReload);
    // 고객 정보(상호·메일)는 청구서가 지금 고객 값으로 그린다 — Q sale·고객 상세에서 고치면 여기도 다시 읽는다
    const offClient = onSocket('client:updated', debouncedReload);
    const offDeleted = onSocket('invoice:deleted', debouncedReload);
    const offInbox = onSocket('inbox:refresh', debouncedReload);  // 기존 invoice 의 6 라우트 inbox:refresh 도 catch
    return () => {
      if (pending) window.clearTimeout(pending);
      leaveRoom(`business:${businessId}`);
      offNew(); offUpdated(); offDeleted(); offInbox(); offClient();
    };
  }, [businessId, reload]);

  const counts = useMemo(() => countByStatus(invoices), [invoices]);

  const filtered = useMemo(() => {
    let list = [...invoices];
    if (filter !== 'all') list = list.filter(i => i.status === filter);
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter(i => {
        const c = i.Client || i.client;
        return (
          i.invoice_number.toLowerCase().includes(q) ||
          i.title.toLowerCase().includes(q) ||
          (c?.display_name || c?.company_name || c?.biz_name || '').toLowerCase().includes(q)
        );
      });
    }
    // 발행일은 날짜라 같은 날이면 값이 같다 → id 로 가른다
    return list.sort((a, b) => (b.issued_at || b.created_at).localeCompare(a.issued_at || a.created_at) || b.id - a.id);
  }, [query, filter, invoices]);

  const openDetail = useCallback((id: number) => {
    if (selectedId === id) {
      // 재클릭 토글 — 닫기
      const sp = new URLSearchParams(location.search);
      sp.delete('invoice');
      navigate(`${location.pathname}${sp.toString() ? `?${sp.toString()}` : ''}`, { replace: true });
      return;
    }
    const sp = new URLSearchParams(location.search);
    sp.set('invoice', String(id));
    navigate(`${location.pathname}?${sp.toString()}`, { replace: true });
  }, [selectedId, location, navigate]);

  const closeDetail = useCallback(() => {
    const sp = new URLSearchParams(location.search);
    sp.delete('invoice');
    navigate(`${location.pathname}${sp.toString() ? `?${sp.toString()}` : ''}`, { replace: true });
  }, [location, navigate]);

  const listedInvoice = selectedId ? invoices.find(i => i.id === selectedId) || null : null;
  // Q6 — 목록에 없는 ?invoice=(다른 워크스페이스·삭제·권한)는 그 id 로 직접 묻는다 — 여태 드로어가 null 이라 아무 일도 안 일어났다.
  const directInvoice = useDirectDetail<ApiInvoice>('invoice', selectedId,
    selectedId && businessId ? `/api/invoices/${businessId}/${selectedId}` : null, businessId, loading || !!listedInvoice);
  const selectedInvoice = listedInvoice || directInvoice?.data || null;

  return (
    <Wrap>
      {/* 도구바: 검색 + 새 청구서 */}
      <Toolbar>
        <SearchInputWrap>
          <SearchIcon>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          </SearchIcon>
          <SearchInput
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={t(isRecipient ? 'invoices.searchPhClient' : 'invoices.searchPh') as string}
          />
          {query && (
            <ClearBtn onClick={() => setQuery('')} aria-label="clear">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </ClearBtn>
          )}
        </SearchInputWrap>
        {caps.canMarkReceipt && businessId && <AccountingExportButton businessId={businessId} />}
        {!isClient && (
          <NewBtn data-testid="bill-new-invoice" $phoneIcon aria-label={t('invoices.newInvoice') as string} title={t('invoices.newInvoice') as string}
            onClick={() => { setEditInvoiceId(null); setShowNew(true); }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            <span data-cta-label>{t('invoices.newInvoice')}</span>
          </NewBtn>
        )}
      </Toolbar>

      {/* 상태 chip */}
      <ChipBar role="tablist">
        {filterKeys.map(k => {
          const cnt = counts[k] || 0;
          const active = filter === k;
          return (
            <Chip
              key={k}
              role="tab"
              aria-selected={active}
              $active={active}
              onClick={() => setFilter(k)}
            >
              <span>{t(`invoices.${isRecipient ? 'statusClient' : 'filter'}.${k}`)}</span>
              {cnt > 0 && <ChipCount $active={active}>{cnt}</ChipCount>}
            </Chip>
          );
        })}
      </ChipBar>

      {/* 로딩/에러 */}
      {loading && <Loading>{t('common.loading')}</Loading>}
      {error && <ErrorBanner>{error}</ErrorBanner>}

      {/* 리스트 */}
      {/* 조회가 실패했으면 «없습니다» 라고 말하지 않는다 — 오류 줄만(2026-12-28) */}
      {!loading && error && filtered.length === 0 ? null : !loading && filtered.length === 0 ? (
        <Empty>
          <EmptyTitle>{t('invoices.empty')}</EmptyTitle>
          <EmptyDesc>{isClient ? t('invoices.emptyClient', '받은 청구서가 생기면 여기에 모이고, 바로 확인·결제할 수 있어요') : t('invoices.emptyCta')}</EmptyDesc>
          {!isClient && (
            <NewBtn onClick={() => { setEditInvoiceId(null); setShowNew(true); }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              {t('invoices.newInvoice')}
            </NewBtn>
          )}
        </Empty>
      ) : (
        <List>
          <ListHead>
            <ColNum>{t('invoices.col.number')}</ColNum>
            {!isRecipient && <ColClient>{t('invoices.col.client')}</ColClient>}
            <ColTitle>{t('invoices.col.title')}</ColTitle>
            <ColAmt>{t('invoices.col.amount')}</ColAmt>
            <ColMode>{t(isRecipient ? 'invoices.colClient.mode' : 'invoices.col.mode')}</ColMode>
            <ColStatus>{t('invoices.col.status')}</ColStatus>
            <ColDue>{t('invoices.col.due')}</ColDue>
          </ListHead>
          {filtered.map(inv => {
            const client = inv.Client || inv.client;
            const installments = inv.installments || [];
            const sc = invoiceStatusColor(inv.status);
            return (
            <Row
              key={inv.id}
              $active={selectedId === inv.id}
              onClick={() => openDetail(inv.id)}
            >
              <ColNum>
                <Num><HighlightText text={inv.invoice_number} query={query} /></Num>
                <Issued>{inv.issued_at ? inv.issued_at.split('T')[0] : '—'}</Issued>
              </ColNum>
              {!isRecipient && <ColClient>
                {client ? (
                  <ClientName><ClientNameText><HighlightText text={client.display_name || client.biz_name || client.company_name || '—'} query={query} /></ClientNameText></ClientName>
                ) : (
                  <ClientName>
                    <ClientNameText>{inv.recipient_business_name || inv.recipient_email || '—'}</ClientNameText>
                    <ExternalBadge title={t('invoices.externalHint', { defaultValue: '내부 고객과 연동되지 않은 외부 청구' }) as string}>
                      {t('invoices.external', { defaultValue: '외부' }) as string}
                    </ExternalBadge>
                  </ClientName>
                )}
              </ColClient>}
              <ColTitle>
                <TitleText><HighlightText text={inv.title} query={query} /></TitleText>
              </ColTitle>
              <ColAmt>
                <Amt>{formatMoney(inv.grand_total, inv.currency)}</Amt>
                <VatHint>{Number(inv.tax_amount) > 0 ? t('invoices.list.vatIncluded') : t('invoices.list.vatNone')}</VatHint>
              </ColAmt>
              <ColMode>
                {inv.installment_mode === 'split' ? (
                  <SplitView>
                    <ModeLabel>{t(isRecipient ? 'invoices.modeClient.split' : 'invoices.mode.split', { count: installments.length })}</ModeLabel>
                    <DotRow>
                      {installments.map(ins => (
                        <Dot
                          key={ins.id}
                          $color={ins.status === 'paid' ? '#22C55E' : ins.status === 'sent' ? '#0EA5E9' : ins.status === 'overdue' ? '#DC2626' : '#CBD5E1'}
                          aria-label={ins.label}
                        />
                      ))}
                    </DotRow>
                  </SplitView>
                ) : (
                  <ModeLabel>{t(isRecipient ? 'invoices.modeClient.single' : 'invoices.mode.single')}</ModeLabel>
                )}
              </ColMode>
              <ColStatus>
                <StatusBadge $bg={sc.bg} $fg={sc.fg}>
                  <StatusDot $color={sc.dot} />
                  {t(`invoices.${isRecipient ? 'statusClient' : 'status'}.${inv.status}`)}
                </StatusBadge>
                {caps.canMarkPaid && (
                  <InvoiceQuickButtons invoice={inv} short busy={pay.busy}
                    onPay={(i, ins) => pay.markPaid(i, ins)}
                    onReceipt={(i, st) => pay.openReceipt(i, st.installment ? st.installment.id : null, st.kind)} />
                )}
                {!isRecipient && ['sent', 'partially_paid', 'overdue'].includes(inv.status) && (
                  <ViewedTag $seen={!!inv.viewed_at} title={inv.viewed_at ? dateStrInTz(new Date(inv.viewed_at), user?.workspace_timezone || 'Asia/Seoul') : undefined}>
                    <ViewedDot $seen={!!inv.viewed_at} />
                    {inv.viewed_at ? t('invoices.viewed', { defaultValue: '열람' }) : t('invoices.notViewed', { defaultValue: '미열람' })}
                  </ViewedTag>
                )}
              </ColStatus>
              <ColDue>
                {/* 분할 청구서의 열린 기한은 회차 기준(서버 next_due_date) — 청구서 전체 기한은 낸 회차를 모른다(2026-12-19) */}
                {(() => {
                  const openSplit = inv.installment_mode === 'split' && ['sent', 'partially_paid', 'overdue'].includes(inv.status);
                  const shown = openSplit ? (inv.next_due_date ?? null) : inv.due_date;
                  const overOn = inv.overdue_due_date || (inv.installment_mode === 'split' ? null : inv.due_date);
                  return (
                    <>
                      <DueDate>{shown ? shown.split('T')[0] : '—'}</DueDate>
                      {inv.status === 'overdue' && overOn && (
                        <DueOverdue>{t('invoices.list.overdueDays', { days: Math.abs(daysSince(overOn)) })}</DueOverdue>
                      )}
                    </>
                  );
                })()}
              </ColDue>
            </Row>
            );
          })}
        </List>
      )}

      {caps.canMarkPaid && pay.dialogs}

      {/* Q6 — 목록에 없는 ?invoice= 를 못 열었을 때 이유를 말한다 */}
      <DetailFallbackDrawer state={directInvoice} onClose={closeDetail} />

      {/* 우측 상세 Drawer */}
      <InvoiceDetailDrawer
        invoice={selectedInvoice}
        onClose={closeDetail}
        onChanged={reload}
        // #274 — 고객에겐 편집 진입점을 아예 넘기지 않는다(드로어 caps 게이트와 이중 안전).
        onEdit={isRecipient ? undefined : (id) => { closeDetail(); setEditInvoiceId(id); setShowNew(true); }}
      />

      {/* 발행 / 편집 모달 */}
      <NewInvoiceModal
        open={showNew}
        onClose={() => {
          setShowNew(false);
          setEditInvoiceId(null);
          // followup 진입 query 정리
          const sp2 = new URLSearchParams(location.search);
          let dirty = false;
          if (sp2.has('new')) { sp2.delete('new'); dirty = true; }
          if (sp2.has('split')) { sp2.delete('split'); dirty = true; }
          if (sp2.has('from_post')) { sp2.delete('from_post'); dirty = true; }
          if (sp2.has('project')) { sp2.delete('project'); dirty = true; }
          if (sp2.has('client')) { sp2.delete('client'); dirty = true; }
          if (dirty) navigate(`${location.pathname}${sp2.toString() ? `?${sp2.toString()}` : ''}`, { replace: true });
          reload();
        }}
        prefillSplit={prefillSplit}
        prefillPostId={prefillPostId}
        prefillProjectId={prefillProjectId}
        prefillClientId={prefillClientId}
        editInvoiceId={editInvoiceId}
      />
    </Wrap>
  );
}

function daysSince(dateStr: string): number {
  const target = new Date(dateStr);
  return Math.floor((Date.now() - target.getTime()) / (1000 * 60 * 60 * 24));
}

// ─── styled ───
const Wrap = styled.div`
  display: flex; flex-direction: column; gap: 14px;
`;
const Loading = styled.div`
  text-align: center; padding: 40px 20px; color: #94A3B8; font-size: 0.8125rem;
`;
const ErrorBanner = styled.div`
  padding: 10px 14px; background: #FEF2F2; border: 1px solid #FECACA;
  color: #991B1B; border-radius: 8px; font-size: 0.75rem;
`;
const Toolbar = styled.div`
  display: flex; gap: 10px; align-items: center; flex-wrap: wrap;
`;
const SearchInputWrap = styled.div`
  position: relative; flex: 1; max-width: 420px;
`;
const SearchIcon = styled.div`
  position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: #94A3B8;
`;
const SearchInput = styled.input`
  width: 100%; padding: 9px 32px 9px 32px;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 8px;
  font-size: 0.8125rem; color: #0F172A;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.15); }
  &::placeholder { color: #94A3B8; }
`;
const ClearBtn = styled.button`
  position: absolute; right: 6px; top: 50%; transform: translateY(-50%);
  width: 22px; height: 22px; border: none; background: transparent;
  display: inline-flex; align-items: center; justify-content: center;
  color: #94A3B8; cursor: pointer; border-radius: 4px;
  &:hover { color: #0F172A; background: #F1F5F9; }
`;
// 머리줄 것만 폰에서 + 아이콘으로 접는다($phoneIcon) — 빈 화면 안내 버튼은 글자가 곧 안내라 그대로.
const NewBtn = styled.button<{ $phoneIcon?: boolean }>`
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: 36px; padding: 0 14px; background: #14B8A6; color: #fff;
  font-size: 0.8125rem; font-weight: 700; line-height: 1;
  border: none; border-radius: 8px; cursor: pointer; white-space: nowrap;
  transition: background 0.15s;
  & > svg { display: block; flex-shrink: 0; }
  &:hover { background: #0D9488; }
  ${p => p.$phoneIcon ? phoneIconOnly(36) : ''}
`;
const Empty = styled.div`
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 80px 20px; text-align: center; gap: 12px;
  background: #fff; border: 1px dashed #E2E8F0; border-radius: 12px;
`;
const EmptyTitle = styled.div`
  font-size: 0.875rem; font-weight: 700; color: #475569;
`;
const EmptyDesc = styled.div`
  font-size: 0.75rem; color: #94A3B8; margin-bottom: 4px;
`;
const List = styled.div`
  background: #fff; border: 1px solid #E2E8F0; border-radius: 12px; overflow: hidden;
  container: invlist / inline-size;
`;
// 노트북 폭(1025~1200)은 메뉴 옆이라 목록이 980px 이 안 된다 — 고정 칸 720px 을 빼면 제목이 0~14px 이었다(2026-12-25).
//   그때는 제목을 고객 이름 아래 줄에 둔다.
const NARROW_COLS = '112px minmax(0, 1fr) 110px 84px 110px 92px';
const ListHead = styled.div`
  display: grid;
  grid-template-columns: 130px 180px minmax(0, 1.5fr) 130px 100px 140px 110px;
  gap: 12px; padding: 10px 16px; background: #F8FAFC;
  border-bottom: 1px solid #E2E8F0;
  font-size: 0.6875rem; font-weight: 700; color: #64748B; text-transform: uppercase; letter-spacing: 0.4px;
  @media (max-width: 1280px) {
    grid-template-columns: 130px 160px minmax(0, 1fr) 110px 90px 130px 100px;
  }
  @media (min-width: 901px) {
    @container invlist (max-width: 980px) { grid-template-columns: ${NARROW_COLS}; > :nth-child(3) { display: none; } }
  }
  @media (max-width: 900px) { display: none; }
`;
const Row = styled.div<{ $active: boolean }>`
  display: grid;
  grid-template-columns: 130px 180px minmax(0, 1.5fr) 130px 100px 140px 110px;
  gap: 12px; padding: 14px 16px; cursor: pointer;
  border-bottom: 1px solid #F1F5F9;
  background: ${p => p.$active ? '#F0FDFA' : 'transparent'};
  transition: background 0.12s;
  &:hover { background: ${p => p.$active ? '#F0FDFA' : '#F8FAFC'}; }
  &:last-child { border-bottom: none; }
  @media (max-width: 1280px) {
    grid-template-columns: 130px 160px minmax(0, 1fr) 110px 90px 130px 100px;
  }
  @media (min-width: 901px) {
    @container invlist (max-width: 980px) {
      grid-template-columns: ${NARROW_COLS};
      grid-template-rows: auto 1fr; row-gap: 4px;
      > * { grid-row: 1 / 3; }
      > :nth-child(2) { grid-area: 1 / 2; }
      > :nth-child(3) { grid-area: 2 / 2; }
    }
  }
  @media (max-width: 900px) {
    /* minmax(0,…) — 그냥 1fr 은 최소 폭이 글자 폭이라 긴 고객 이름이 카드 밖으로 밀려 잘렸다(폰 375 실측) */
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 8px;
  }
`;
const ColNum = styled.div`
  display: flex; flex-direction: column; gap: 2px; min-width: 0;
`;
const ColClient = styled.div`
  display: flex; flex-direction: column; gap: 4px; min-width: 0;
`;
const ColTitle = styled.div`
  display: flex; flex-direction: column; gap: 2px; min-width: 0;
`;
const ColAmt = styled.div`
  display: flex; flex-direction: column; gap: 2px; align-items: flex-end;
  text-align: right;
`;
const ColMode = styled.div`
  display: flex; flex-direction: column; gap: 6px; align-items: flex-start;
`;
const ColStatus = styled.div`
  display: flex; flex-direction: column; align-items: flex-start; gap: 4px;
`;
// 고객 열람 여부 — 발행된 청구서에서 "고객이 봤나?" 한눈에 (viewed_at 기반)
const ViewedTag = styled.span<{ $seen: boolean }>`
  display: inline-flex; align-items: center; gap: 4px;
  font-size: 0.625rem; font-weight: 700; padding: 2px 7px; border-radius: 999px;
  background: ${p => (p.$seen ? '#E0F2FE' : '#FEF3C7')};
  color: ${p => (p.$seen ? '#0284C7' : '#B45309')};
`;
const ViewedDot = styled.span<{ $seen: boolean }>`
  width: 5px; height: 5px; border-radius: 999px;
  background: ${p => (p.$seen ? '#0284C7' : '#F59E0B')};
`;
const ColDue = styled.div`
  display: flex; flex-direction: column; gap: 2px; align-items: flex-end;
`;
const Num = styled.div`
  font-size: 0.75rem; font-weight: 700; color: #0F172A;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
`;
const Issued = styled.div`
  font-size: 0.6875rem; color: #94A3B8;
`;
const ClientName = styled.div`
  font-size: 0.8125rem; font-weight: 600; color: #0F172A;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  display: flex; align-items: center; gap: 6px;
`;
// 이름 글자 — ClientName 이 flex 라 «…» 는 글자를 감싼 이 칸이 맡는다(글자 그대로 두면 잘리기만 하고 … 가 안 붙는다)
const ClientNameText = styled.span`
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
`;
// 외부(미연동) 청구 배지 (운영 #11)
const ExternalBadge = styled.span`
  flex-shrink: 0; font-size: 0.625rem; font-weight: 700; color: #92400E;
  background: #FEF3C7; border-radius: 999px; padding: 1px 7px; line-height: 1.5;
`;
const TitleText = styled.div`
  font-size: 0.8125rem; color: #0F172A; font-weight: 500;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
`;
const Amt = styled.div`
  font-size: 0.8125rem; font-weight: 700; color: #0F172A;
  font-variant-numeric: tabular-nums;
`;
const VatHint = styled.div`
  font-size: 0.625rem; color: #94A3B8;
`;
const SplitView = styled.div`
  display: flex; flex-direction: column; gap: 4px;
`;
const ModeLabel = styled.span`
  font-size: 0.6875rem; font-weight: 600; color: #475569;
`;
const DotRow = styled.div`
  display: flex; gap: 3px;
`;
const Dot = styled.span<{ $color: string }>`
  width: 6px; height: 6px; border-radius: 50%; background: ${p => p.$color};
`;
const StatusBadge = styled.span<{ $bg: string; $fg: string }>`
  display: inline-flex; align-items: center; gap: 5px;
  padding: 3px 8px 3px 7px; font-size: 0.6875rem; font-weight: 700;
  background: ${p => p.$bg}; color: ${p => p.$fg};
  border-radius: 999px;
`;
const StatusDot = styled.span<{ $color: string }>`
  width: 6px; height: 6px; border-radius: 50%; background: ${p => p.$color};
`;
const DueDate = styled.div`
  font-size: 0.75rem; color: #475569; font-variant-numeric: tabular-nums;
`;
const DueOverdue = styled.div`
  font-size: 0.625rem; font-weight: 700; color: #991B1B;
`;
