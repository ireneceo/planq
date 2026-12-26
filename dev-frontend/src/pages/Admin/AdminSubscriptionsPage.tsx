// 플랫폼 → 워크스페이스 PlanQ 구독 관리 — platform_admin 만.
// 라우트: /admin/subscriptions
// 기능: 상태별 탭 (전체/active/pending/past_due/grace/demoted) + 검색 + mark-paid + 강제 강등

import { useEffect, useState, useCallback, useMemo } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PageShell from '../../components/Layout/PageShell';
import SearchBox from '../../components/Common/SearchBox';
import EmptyState from '../../components/Common/EmptyState';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import HighlightText from '../../components/Common/HighlightText';
import MatchReason from '../../components/Common/MatchReason';
import { pickMatch } from '../../utils/searchMatch';
import { apiFetch } from '../../contexts/AuthContext';
import { formatDay } from '../../utils/dateFormat';
import { useSearchParams } from 'react-router-dom';
import { useAdminPagedList } from '../../hooks/useAdminPagedList';
import AdminMoreRow from '../../components/Admin/AdminMoreRow';
import PendingPaymentAction from '../../components/Admin/PendingPaymentAction';
import { refreshAdminTodo } from '../../hooks/useAdminInboxCounts';

type SubStatus = 'all' | 'trialing' | 'active' | 'pending' | 'past_due' | 'grace' | 'demoted' | 'canceled';

interface PendingPayment {
  id: number;
  amount: number;
  method: string;
  period_start: string | null;
  period_end: string | null;
  created_at: string;
  // 고객 입금 통보 — 관리자 확인 우선순위 표시용
  notify_paid_at: string | null;
  notify_payer_name: string | null;
}

interface SubscriptionRow {
  // 구독 행이면 숫자 id, 구독 행 없는 워크스페이스(가입만 하고 결제 전·면제)면 'biz-<id>' — 서버 kind 로 가른다
  id: number | string;
  kind: 'subscription' | 'workspace';
  business: {
    id: number; name: string; slug: string; plan: string; subscription_status: string | null;
    // 결제 면제 (운영 #275) — 면제 워크스페이스의 옛 강등/연체 행이 현재 상태처럼 보이면 안 된다.
    billing_exempt?: boolean;
    billing_exempt_kind?: 'internal' | 'tester' | 'partner' | null;
    owner?: { id: number; name: string | null; email: string } | null;
    joined_at?: string | null;
  } | null;
  plan_code: string;
  cycle: 'monthly' | 'yearly' | null;
  status: 'pending' | 'active' | 'past_due' | 'grace' | 'demoted' | 'canceled' | 'replaced' | 'trialing' | 'no_subscription';
  price: number | null;
  currency: string | null;
  trial_ends_at?: string | null;
  started_at: string | null;
  current_period_start?: string | null;
  current_period_end: string | null;
  past_due_at?: string | null;
  next_billing_at: string | null;
  grace_ends_at: string | null;
  demoted_at: string | null;
  canceled_at: string | null;
  cancel_reason: string | null;
  created_at: string;
  pending_payment: PendingPayment | null;
}

interface Summary {
  active: number; pending: number; past_due: number; grace: number; demoted: number; canceled: number; total: number;
  // 면제 워크스페이스의 구독 — 연체/유예/강등 집계에서 빠지고 여기로 모인다.
  exempt?: number;
  // 구독 행 없는 워크스페이스 — 체험 중(결제 전) / 그 밖(면제·옛 이관)
  trialing?: number;
  no_subscription?: number;
}

const STATUS_TABS: SubStatus[] = ['all', 'trialing', 'active', 'pending', 'past_due', 'grace', 'demoted'];

const AdminSubscriptionsPage = () => {
  const { t, i18n } = useTranslation('admin');
  const [summary, setSummary] = useState<Summary | null>(null);
  const [activeStatus, setActiveStatus] = useState<SubStatus>('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<number | string | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'pay' | 'demote'; sub: SubscriptionRow } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // ?status=pending — 확인 필요·알림 메일의 «구독 확인» 이 여기로 온다. 초기값으로만 읽으면 keep-alive 탭에서 안 걸린다.
  // ?sub=:id — 입금 통보 알림·확인 필요가 가리키는 그 구독. 통보 없는 체험 체크아웃(결제대기)이 여럿 섞여 있어
  //   목록만 열면 어느 행에서 [입금 확인] 을 눌러야 할지 모른다(2026-10-09 Irene: "어디서 입금완료해야 하는지 모르겠어").
  //   결제 이력의 ?payment= 와 같은 방식 — 그 행으로 스크롤하고 테두리로 표시한다.
  const [params] = useSearchParams();
  const focusId = Number(params.get('sub')) || null;
  const listQuery = useMemo(() => {
    const sp = new URLSearchParams();
    if (activeStatus !== 'all') sp.set('status', activeStatus);
    if (search.trim()) sp.set('q', search.trim());
    return sp.toString();
  }, [activeStatus, search]);
  const { items, total, remaining, loading, loadingMore, failed, reload, loadMore } = useAdminPagedList<SubscriptionRow>({ path: '/api/admin/subscriptions', query: listQuery, focusId });
  const loadSummary = useCallback(async () => {
    try {
      const sj = await (await apiFetch('/api/admin/subscriptions/summary')).json();
      if (sj.success) setSummary(sj.data);
    } catch { /* 숫자만 옛 값 — 목록 실패는 failed 가 말한다 */ }
  }, []);
  useEffect(() => { void loadSummary(); }, [loadSummary, listQuery]);
  const load = useCallback(async () => { await Promise.all([reload(), loadSummary()]); }, [reload, loadSummary]);
  useEffect(() => {
    const st = params.get('status') as SubStatus | null;
    if (st && (STATUS_TABS as string[]).includes(st)) setActiveStatus(st);
  }, [params]);
  useEffect(() => {
    if (!focusId || loading) return;
    const el = document.querySelector(`[data-sub-id="${focusId}"]`);
    if (el) el.scrollIntoView({ block: 'center' });
  }, [focusId, loading]);   // items 는 넣지 않는다 — «더 보기» 마다 이 행으로 되돌아간다

  const fmtKRW = (n: number) => new Intl.NumberFormat('ko-KR').format(Math.round(n));
  const fmtDate = (s: string | null) =>
    s ? formatDay(s, { locale: i18n.language === 'ko' ? 'ko-KR' : 'en-US', tz: 'Asia/Seoul', year: 'always' }) : '—';

  const statusLabel = (s: SubscriptionRow['status']) => {
    const fallback: Record<SubscriptionRow['status'], string> = {
      pending: '결제대기', active: '활성', past_due: '연체', grace: '유예중', demoted: '강등됨',
      canceled: '취소', replaced: '교체됨', trialing: '체험 중', no_subscription: '구독 기록 없음',
    };
    return t(`subs.status.${s}`, fallback[s]) as string;
  };

  const statusColor = (s: SubscriptionRow['status']): { bg: string; fg: string } => {
    switch (s) {
      case 'active': return { bg: '#CCFBF1', fg: '#0F766E' };
      case 'pending': return { bg: '#F1F5F9', fg: '#64748B' };
      case 'past_due': return { bg: '#FEE2E2', fg: '#B91C1C' };
      case 'grace': return { bg: '#FEF3C7', fg: '#92400E' };
      case 'demoted': return { bg: '#FECACA', fg: '#7F1D1D' };
      case 'trialing': return { bg: '#FEF3C7', fg: '#92400E' };
      default: return { bg: '#F1F5F9', fg: '#64748B' };
    }
  };

  const handleMarkPaid = async (sub: SubscriptionRow) => {
    setBusyId(sub.id); setError(null);
    try {
      const r = await apiFetch(`/api/admin/subscriptions/${sub.id}/mark-paid`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const j = await r.json();
      if (!j.success) throw new Error(j.message || 'failed');
      await load();
      refreshAdminTodo();
      setConfirm(null);
    } catch (e: unknown) {
      setError((e as Error).message || (t('subs.markPaidFailed', 'mark-paid 실패') as string));
    } finally { setBusyId(null); }
  };

  const handleDemote = async (sub: SubscriptionRow) => {
    setBusyId(sub.id); setError(null);
    try {
      const r = await apiFetch(`/api/admin/subscriptions/${sub.id}/demote`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'admin manual demote' }),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.message || 'failed');
      await load();
      setConfirm(null);
    } catch (e: unknown) {
      setError((e as Error).message || (t('subs.demoteFailed', '강등 실패') as string));
    } finally { setBusyId(null); }
  };

  const tabCount = useMemo(() => (s: SubStatus) => {
    if (!summary) return 0;
    if (s === 'all') return summary.total;
    return (summary as unknown as Record<string, number>)[s] || 0;
  }, [summary]);

  return (
    <PageShell
      title={t('subs.title', '구독 관리')}
      count={total}
      actions={<SearchBox value={search} onChange={setSearch} placeholder={t('subs.searchPh', '워크스페이스·이메일 검색') as string} />}
    >
      <Wrap>
        {/* 면제 워크스페이스 안내 — 탭 카운트에서 빠진 이유를 화면에서 알 수 있어야 한다.
            숫자를 조용히 빼면 "왜 숫자가 안 맞지" 가 된다 (숨기지 않고 분리한다). */}
        {!!summary?.exempt && (
          <ExemptNotice role="status">
            {t('subs.exemptNotice', '결제 면제 워크스페이스 {{n}}건은 연체·유예·강등 집계에서 제외했습니다. 면제 설정은 워크스페이스 관리에서 변경합니다.', { n: summary.exempt })}
          </ExemptNotice>
        )}

        <TabBar role="tablist">
          {STATUS_TABS.map((s) => {
            const tabLabels: Record<SubStatus, string> = {
              all: '전체', trialing: '체험', active: '활성', pending: '결제대기', past_due: '연체', grace: '유예', demoted: '강등', canceled: '취소',
            };
            return (
              <TabBtn key={s} role="tab" type="button" $active={activeStatus === s}
                aria-selected={activeStatus === s} onClick={() => setActiveStatus(s)}>
                <span>{t(`subs.tab.${s}`, tabLabels[s]) as string}</span>
                {tabCount(s) > 0 && <Count $active={activeStatus === s}>{tabCount(s)}</Count>}
              </TabBtn>
            );
          })}
        </TabBar>

        {(error || failed) && <ErrorBox>{error || t('subs.loadFailed', '목록을 불러오지 못했습니다')}</ErrorBox>}

        {loading ? (
          <Skeleton />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>}
            title={t('subs.empty', '해당 상태의 구독이 없습니다') as string}
            description={t('subs.emptyDesc', '필터를 바꿔서 확인하거나 검색해 보세요.') as string}
          />
        ) : (
          <List>
            {items.map((s) => {
              const c = statusColor(s.status);
              const notified = !!s.pending_payment?.notify_paid_at;
              const exempt = !!s.business?.billing_exempt;
              // 서버 검색은 워크스페이스 name·brand_name·slug — slug 는 행에 없다
              const owner = s.business?.owner;
              const hit = pickMatch([
                { field: 'name', text: s.business?.name, shown: true },
                { field: 'email', text: owner?.email, shown: true },
                { field: 'name', text: owner?.name, shown: true },
                { field: 'url', text: s.business?.slug },
              ], search);
              return (
                <Row key={s.id} data-sub-id={s.id} $focus={focusId === s.id} $notified={notified}>
                  <RowLeft>
                    <BizName>{s.business?.name ? <HighlightText text={s.business.name} query={search} /> : `(workspace ${s.business?.id})`}</BizName>
                    {/* 주인(가입자) — 누구의 워크스페이스인지 알아야 연락·확인을 한다 */}
                    <OwnerLine data-testid={`admin-sub-owner-${s.id}`}>
                      {owner ? (
                        <>
                          {owner.name && <><HighlightText text={owner.name} query={search} /> · </>}
                          <HighlightText text={owner.email} query={search} />
                        </>
                      ) : t('subs.noOwner', '주인 정보 없음')}
                    </OwnerLine>
                    {hit && !hit.shown && <MatchReason field={hit.field} snippet={hit.snippet} query={search} />}
                    <RowMeta>
                      <PlanBadge>{s.plan_code}{s.cycle ? ` · ${s.cycle === 'monthly' ? t('subs.monthly', '월간') : t('subs.yearly', '연간')}` : ''}</PlanBadge>
                      {/* 면제 워크스페이스는 옛 상태 라벨(강등/연체)이 **현재 사실이 아니다**.
                          라벨은 이력이라 지우지 않고 흐리게 두되, 면제 뱃지를 앞에 세워
                          "지금은 면제 중" 이 먼저 읽히게 한다 (운영 신고: "왜 이거 강등으로 나와?"). */}
                      {exempt && (
                        <ExemptBadge>
                          {t(`exemptKind.${s.business?.billing_exempt_kind || 'internal'}`)} · {t('subs.exempt', '면제')}
                        </ExemptBadge>
                      )}
                      <StatusBadge $bg={c.bg} $fg={c.fg} $muted={exempt}>
                        {statusLabel(s.status)}{exempt ? ` (${t('subs.pastRecord', '지난 기록')})` : ''}
                      </StatusBadge>
                      {s.price != null && <Price>{s.currency} {fmtKRW(s.price)}</Price>}
                      {notified && <NotifyBadge>{t('subs.notified', '입금 통보')}</NotifyBadge>}
                    </RowMeta>
                    <RowDates>
                      {notified && (
                        <NotifyLine>
                          {t('subs.notifiedAt', '입금 통보')}: {fmtDate(s.pending_payment!.notify_paid_at)}
                          {s.pending_payment!.notify_payer_name ? ` · ${t('subs.payer', '입금자')} ${s.pending_payment!.notify_payer_name}` : ''}
                        </NotifyLine>
                      )}
                      {/* 어느 상태든 «언제 들어왔나» 가 먼저 — 결제대기·활성 카드에 날짜가 하나도 없었다(2026-11-06 Irene). */}
                      {(s.business?.joined_at || s.kind === 'workspace') && (
                        <span data-testid={`admin-sub-joined-${s.id}`}>{t('subs.joinedAt', '가입')}: {fmtDate(s.business?.joined_at || s.created_at)}</span>
                      )}
                      {s.trial_ends_at && <span>{t('subs.trialEnd', '체험 종료')}: {fmtDate(s.trial_ends_at)}</span>}
                      {s.kind === 'subscription' && <span>{t('subs.requestedAt', '결제 신청')}: {fmtDate(s.created_at)}</span>}
                      {s.pending_payment && (
                        <span data-testid={`admin-sub-billed-${s.id}`}>
                          {t('subs.billedAt', '청구')}: {fmtDate(s.pending_payment.created_at)}
                          {s.pending_payment.period_start && ` · ${t('subs.billPeriod', '기간')} ${fmtDate(s.pending_payment.period_start)} ~ ${fmtDate(s.pending_payment.period_end)}`}
                        </span>
                      )}
                      {s.started_at && <span>{t('subs.startedAt', '시작')}: {fmtDate(s.started_at)}</span>}
                      {s.current_period_end && <span>{t('subs.periodEnd', '기간 종료')}: {fmtDate(s.current_period_end)}</span>}
                      {s.next_billing_at && s.next_billing_at !== s.current_period_end && <span>{t('subs.nextBilling', '다음 결제')}: {fmtDate(s.next_billing_at)}</span>}
                      {s.past_due_at && <span>{t('subs.pastDueAt', '연체 시작')}: {fmtDate(s.past_due_at)}</span>}
                      {s.grace_ends_at && <span>{t('subs.graceEnd', '유예 종료')}: {fmtDate(s.grace_ends_at)}</span>}
                      {s.demoted_at && <span>{t('subs.demotedAt', '강등')}: {fmtDate(s.demoted_at)}</span>}
                      {s.canceled_at && <span>{t('subs.canceledAt', '해지')}: {fmtDate(s.canceled_at)}</span>}
                    </RowDates>
                  </RowLeft>
                  <RowRight>
                    {s.pending_payment && (
                      <PendingPaymentAction notified={notified} deposit={(s.currency || 'KRW') === 'KRW' && !['stripe', 'card'].includes(s.pending_payment.method)}
                        disabled={busyId === s.id} testId={`admin-sub-${s.id}`} onForce={() => setConfirm({ kind: 'pay', sub: s })}>
                        <PrimaryBtn type="button" disabled={busyId === s.id} data-testid={`admin-sub-markpaid-${s.id}`}
                          onClick={() => setConfirm({ kind: 'pay', sub: s })}>
                          {t('subs.markPaid', '입금 확인')}
                        </PrimaryBtn>
                      </PendingPaymentAction>
                    )}
                    {/* 면제 중에는 강등 버튼을 숨긴다 — 누르면 면제와 모순되는 상태가 된다.
                        해제하려면 워크스페이스 관리에서 면제를 먼저 끄는 것이 정합이다. */}
                    {!exempt && s.kind === 'subscription' && (s.status === 'active' || s.status === 'past_due' || s.status === 'grace') && (
                      <DangerBtn type="button" disabled={busyId === s.id}
                        onClick={() => setConfirm({ kind: 'demote', sub: s })}>
                        {t('subs.demote', '강등')}
                      </DangerBtn>
                    )}
                  </RowRight>
                </Row>
              );
            })}
          </List>
        )}
        {!loading && <AdminMoreRow remaining={remaining} loading={loadingMore} onMore={() => { void loadMore(); }} testId="admin-sub-more" />}

        {confirm && (
          <ConfirmDialog
            isOpen
            title={confirm.kind === 'pay' ? t('subs.confirmPayTitle', '입금 확인') as string : t('subs.confirmDemoteTitle', '강등 처리') as string}
            message={confirm.kind === 'pay' && !confirm.sub.pending_payment?.notify_paid_at
              ? t('payments.confirmNoNoticeMsg', { biz: confirm.sub.business?.name, amount: `${confirm.sub.currency || 'KRW'} ${fmtKRW(confirm.sub.pending_payment?.amount ?? 0)}`, defaultValue: '고객이 아직 입금했다고 알리지 않았습니다. 통장에서 {{biz}} 의 {{amount}} 입금을 확인하셨나요? 확인하면 결제 완료로 바뀝니다.' }) as string
              : confirm.kind === 'pay' ? t('subs.confirmPayMsg', { biz: confirm.sub.business?.name, defaultValue: '{{biz}} 의 결제 대기 건을 입금 확인 처리합니다. 구독이 활성화됩니다.' }) as string
              : t('subs.confirmDemoteMsg', { biz: confirm.sub.business?.name, defaultValue: '{{biz}} 를 Free 플랜으로 강등합니다. 데이터는 보존됩니다.' }) as string}
            confirmText={confirm.kind === 'pay' ? t('subs.markPaid', '입금 확인') as string : t('subs.demote', '강등') as string}
            variant={confirm.kind === 'demote' ? 'danger' : 'info'}
            onConfirm={() => confirm.kind === 'pay' ? handleMarkPaid(confirm.sub) : handleDemote(confirm.sub)}
            onClose={() => setConfirm(null)}
          />
        )}
      </Wrap>
    </PageShell>
  );
};

export default AdminSubscriptionsPage;

const Wrap = styled.div`display: flex; flex-direction: column; gap: 16px; padding: 0 20px 20px;`;
const TabBar = styled.div`
  display: flex; gap: 4px; padding: 0 4px;
  border-bottom: 1px solid #E2E8F0;
  overflow-x: auto;
  &::-webkit-scrollbar { display: none; }
`;
const TabBtn = styled.button<{ $active: boolean }>`
  display: inline-flex; align-items: center; gap: 6px;
  padding: 10px 14px; background: transparent; border: none;
  border-bottom: 2px solid ${p => p.$active ? '#14B8A6' : 'transparent'};
  color: ${p => p.$active ? '#0F766E' : '#64748B'};
  font-size: 0.8125rem; font-weight: ${p => p.$active ? 700 : 500};
  cursor: pointer; white-space: nowrap;
  &:hover { color: #0F172A; }
`;
const Count = styled.span<{ $active: boolean }>`
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 20px; padding: 1px 7px; font-size: 0.6875rem; font-weight: 700;
  background: ${p => p.$active ? '#14B8A6' : '#E2E8F0'};
  color: ${p => p.$active ? '#FFFFFF' : '#64748B'};
  border-radius: 999px;
`;
const ErrorBox = styled.div`
  padding: 10px 14px; border-radius: 8px;
  background: #FEF2F2; color: #B91C1C;
  font-size: 0.8125rem; border: 1px solid #FECACA;
`;
const List = styled.div`display: flex; flex-direction: column; gap: 8px;`;
const Row = styled.article<{ $focus?: boolean; $notified?: boolean }>`
  display: flex; gap: 16px; align-items: center;
  padding: 14px 16px;
  background: ${p => p.$notified ? '#F0FDFA' : '#FFFFFF'};
  border: 1px solid ${p => p.$focus ? '#14B8A6' : p.$notified ? '#5EEAD4' : '#E2E8F0'};
  border-radius: 10px;
  ${p => p.$focus ? 'box-shadow: 0 0 0 3px rgba(20,184,166,0.15);' : ''}
  @media (max-width: 768px) { flex-direction: column; align-items: stretch; }
`;
const NotifyBadge = styled.span`
  padding: 2px 8px; font-size: 0.6875rem; font-weight: 700;
  background: #0D9488; color: #FFFFFF; border-radius: 4px;
`;
const NotifyLine = styled.span`
  color: #0F766E !important; font-weight: 600;
`;
const RowLeft = styled.div`flex: 1; display: flex; flex-direction: column; gap: 6px; min-width: 0;`;
const BizName = styled.div`overflow-wrap: anywhere; font-size: 0.875rem; font-weight: 700; color: #0F172A;`;
const OwnerLine = styled.div`font-size: 0.75rem; color: #475569; overflow-wrap: anywhere;`;
const RowMeta = styled.div`display: flex; gap: 6px; flex-wrap: wrap; align-items: center;`;
const PlanBadge = styled.span`
  padding: 2px 8px; font-size: 0.6875rem; font-weight: 600;
  background: #F0FDFA; color: #0F766E; border-radius: 4px;
`;
const StatusBadge = styled.span<{ $bg: string; $fg: string ; $muted?: boolean }>`
  padding: 2px 8px; font-size: 0.6875rem; font-weight: 700;
  background: ${p => p.$bg}; color: ${p => p.$fg}; border-radius: 4px;
  opacity: ${p => (p.$muted ? 0.45 : 1)};
`;
const Price = styled.span`font-size: 0.75rem; color: #64748B; font-weight: 500;`;
const RowDates = styled.div`
  display: flex; gap: 12px; flex-wrap: wrap;
  font-size: 0.6875rem; color: #94A3B8;
`;
const RowRight = styled.div`display: flex; gap: 8px; flex-shrink: 0;`;
const PrimaryBtn = styled.button`
  padding: 8px 14px; font-size: 0.8125rem; font-weight: 600;
  background: #14B8A6; color: #FFFFFF;
  border: none; border-radius: 8px; cursor: pointer;
  &:hover:not(:disabled) { background: #0D9488; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
const DangerBtn = styled.button`
  padding: 8px 14px; font-size: 0.8125rem; font-weight: 600;
  background: #FFFFFF; color: #DC2626;
  border: 1px solid #FECACA; border-radius: 8px; cursor: pointer;
  &:hover:not(:disabled) { background: #FEF2F2; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
const Skeleton = styled.div`
  height: 200px;
  background: linear-gradient(90deg, #F1F5F9 0%, #E2E8F0 50%, #F1F5F9 100%);
  background-size: 200% 100%;
  border-radius: 10px;
  animation: shimmer 1.5s infinite;
  @keyframes shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
`;

// 결제 면제 뱃지 — adminModalKit 과 같은 규격(teal). 상태 뱃지보다 앞에 선다.
const ExemptBadge = styled.span`
  display:inline-flex;align-items:center;
  padding:2px 8px;border-radius:999px;
  background:#F0FDFA;color:#0F766E;border:1px solid #5EEAD4;
  font-size:0.6875rem;font-weight:700;letter-spacing:-0.1px;white-space:nowrap;
`;

const ExemptNotice = styled.div`
  padding: 10px 14px; border-radius: 10px;
  background: #F0FDFA; border: 1px solid #5EEAD4; color: #0F766E;
  font-size: 0.75rem; font-weight: 600; line-height: 1.5;
`;
