// platform_admin 감사 로그 조회 — 누가 언제 뭘 바꿨나 추적
// 라우트: /admin/audit-logs?action=<액션> — 액션 필터는 주소가 정본이다(링크·새로고침이 같은 목록을 연다)
// 백엔드: GET /api/admin/audit-logs?user_id=&action=&target_type=&from=&to=&tz=&limit=&offset=
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PageShell from '../../components/Layout/PageShell';
import PlanQSelect, { type PlanQSelectOption } from '../../components/Common/PlanQSelect';
import SingleDateField from '../../components/Common/SingleDateField';
import DetailDrawer from '../../components/Common/DetailDrawer';
import EmptyState from '../../components/Common/EmptyState';
import { FilterBar } from '../../components/Common/filterBar';
import AdminMoreRow from '../../components/Admin/AdminMoreRow';
import { useAdminPagedList } from '../../hooks/useAdminPagedList';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { useMediaQuery } from '../../hooks/useMediaQuery';

interface AuditRow {
  id: number;
  user_id: number | null;
  business_id: number | null;
  action: string;
  target_type: string | null;
  target_id: number | null;
  old_value: unknown;
  new_value: unknown;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
  retain_until: string | null;   // NULL = 기한 없이 보존(자동 삭제 대상 아님 — models/AuditLog)
  User?: { id: number; name: string; email: string } | null;
}

// 사이클 N+62 — 카테고리 그룹화. N+51/54/59 추가 action 반영 + target_type filter.
// 운영자가 보안 사고 분석 시 빠르게 필터링 가능하도록 그룹별 정리.
const ACTION_GROUPS: { labelKey: string; actions: string[] }[] = [
  {
    labelKey: 'adminAudit.group.security',  // 보안·권한
    actions: [
      'user.impersonate', 'user.data_export', 'user.status_change',
      'user.secondary_email_change', 'user.secondary_email_remove',
      'platform_settings.update', 'member_permission.update',
      'task.reviewer_add', 'task.reviewer_remove', 'task.policy_change',
    ],
  },
  {
    labelKey: 'adminAudit.group.finance',   // 재무
    actions: [
      'invoice.create', 'invoice.send', 'invoice.delete',
      'invoice.installment.mark_paid', 'invoice.installment.unmark_paid',
      'invoice.installment.mark_tax_invoice', 'invoice.installment.cancel',
      'invoice.status.change',
      'payment.mark_paid', 'subscription.checkout',
      'addon.mark_paid', 'addon.cancel',
      'plan.trial_start', 'plan.upgrade', 'plan.downgrade_schedule', 'plan.cancel_schedule',
      'business.default_billing_owner.update',
    ],
  },
  {
    labelKey: 'adminAudit.group.content',   // 콘텐츠
    actions: [
      'post.create', 'post.update', 'post.delete', 'post.brief.create',
      'kb.document_create', 'kb.document_update', 'kb.document_delete', 'kb.document_upload',
      'document.public_sign', 'document.archive',
      'document.share', 'document.share_revoke', 'document_template.archive',
      'record.delete', 'task_template.delete',
    ],
  },
  {
    labelKey: 'adminAudit.group.files',     // 파일
    actions: [
      'file.upload', 'file.delete', 'file.visibility_change',
      'file.share_link_create', 'file.share_link_revoke', 'file.bulk_delete',
    ],
  },
  {
    labelKey: 'adminAudit.group.signature', // 서명
    actions: ['signature.request', 'signature.sign'],
  },
  {
    labelKey: 'adminAudit.group.workspace', // 워크스페이스
    actions: [
      'business.create', 'business.weekly_finalize_update',
      'workspace_weekly_report.create', 'workspace_weekly_report.update',
      'workspace_weekly_report.overwrite', 'workspace_weekly_report.delete',
      'project.client_added', 'conversation.archive', 'conversation.unlink_project',
    ],
  },
];

// 자주 쓰는 target_type — DB 통계 기준 (사이클 N+62)
const COMMON_TARGET_TYPES = [
  'Post', 'KbDocument', 'file', 'calendar_event', 'conversation', 'Message',
  'business', 'Task', 'client', 'document', 'SignatureRequest', 'payment',
  'invoice', 'q_record', 'User', 'business_member_permission', 'project_client',
];

const AdminAuditLogsPage = () => {
  const { t } = useTranslation('common');
  const tf = useTimeFormat();
  const [params, setParams] = useSearchParams();
  const filterAction = params.get('action')?.trim() || 'all';
  const setFilterAction = (action: string) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (action === 'all') next.delete('action'); else next.set('action', action);
    return next;
  }, { replace: true });
  // 넓은 화면만 필터가 머리줄 한 줄에 들어간다 — 그보다 좁으면 본문 위에서 줄을 바꾼다(칸을 찌그러뜨리지 않는다)
  const filtersInHeader = useMediaQuery('(min-width: 1360px)');
  const [filterTargetType, setFilterTargetType] = useState<string>('all'); // N+62
  const [filterUserId, setFilterUserId] = useState<string>('');
  const [filterFrom, setFilterFrom] = useState<string>('');
  const [filterTo, setFilterTo] = useState<string>('');
  const [detailId, setDetailId] = useState<number | null>(null);

  // 조건이 바뀌면 첫 쪽부터 다시 받고, 나머지는 «더 보기» 로 잇는다. 제목 숫자는 받은 줄 수가 아니라 서버가 센 전체 건수
  //   (2026-12-28: 2,500건에서 멈추고 그것이 전부처럼 보였다).
  const listQuery = useMemo(() => {
    const p = new URLSearchParams();
    if (filterAction !== 'all') p.set('action', filterAction);
    if (filterTargetType !== 'all') p.set('target_type', filterTargetType);
    if (filterUserId.trim()) p.set('user_id', filterUserId.trim());
    if (filterFrom) p.set('from', filterFrom);
    if (filterTo) p.set('to', filterTo);
    // 날짜는 이 화면이 시각을 그리는 시간대의 하루다 — 서버가 같은 시간대로 잘라야 보이는 날짜와 맞는다
    if (filterFrom || filterTo) p.set('tz', tf.tz);
    return p.toString();
  }, [filterAction, filterTargetType, filterUserId, filterFrom, filterTo, tf.tz]);
  const { items: rows, total, remaining, loading, loadingMore, failed, loadMore } = useAdminPagedList<AuditRow>({ path: '/api/admin/audit-logs', query: listQuery, pageSize: 200 });

  const detail = useMemo(() => rows.find(r => r.id === detailId) || null, [rows, detailId]);

  // 사이클 N+62 — 그룹별 action options (재무/콘텐츠/보안 등)
  const actionOptions: PlanQSelectOption[] = useMemo(() => {
    const opts: PlanQSelectOption[] = [
      { value: 'all', label: t('adminAudit.actionAll', '전체 액션') as string },
    ];
    for (const group of ACTION_GROUPS) {
      const groupLabel = t(group.labelKey, group.labelKey) as string;
      for (const a of group.actions) {
        opts.push({ value: a, label: `[${groupLabel}] ${a}` });
      }
    }
    // 주소로 온 액션이 목록에 없어도(예: auth.login) 고르기 칸에 그 값이 보여야 한다
    if (!opts.some(o => o.value === filterAction)) opts.push({ value: filterAction, label: filterAction });
    return opts;
  }, [t, filterAction]);

  const targetTypeOptions: PlanQSelectOption[] = useMemo(() => [
    { value: 'all', label: t('adminAudit.targetTypeAll', '전체 대상') as string },
    ...COMMON_TARGET_TYPES.map(tt => ({ value: tt, label: tt })),
  ], [t]);

  const filters = (
    <FilterRow $inHeader={filtersInHeader}>
      <ActionSlot data-testid="audit-filter-action"><PlanQSelect size="sm" isSearchable={true}
        value={actionOptions.find(o => o.value === filterAction)}
        options={actionOptions}
        onChange={(opt) => setFilterAction((opt as PlanQSelectOption | null)?.value as string || 'all')}
      /></ActionSlot>
      <TargetSlot data-testid="audit-filter-target"><PlanQSelect size="sm" isSearchable={false}
        value={targetTypeOptions.find(o => o.value === filterTargetType)}
        options={targetTypeOptions}
        onChange={(opt) => setFilterTargetType((opt as PlanQSelectOption | null)?.value as string || 'all')}
      /></TargetSlot>
      <SmallInput type="number" placeholder={t('adminAudit.userIdPh', 'user ID') as string}
        value={filterUserId} onChange={e => setFilterUserId(e.target.value)} />
      <SingleDateField value={filterFrom} onChange={setFilterFrom} placeholder={t('adminAudit.fromPh', '시작') as string} size="sm" width={130} />
      <SingleDateField value={filterTo} onChange={setFilterTo} placeholder={t('adminAudit.toPh', '끝') as string} size="sm" width={130} minDate={filterFrom || undefined} />
    </FilterRow>
  );

  const loadError = <LoadError role="alert">{t('adminAudit.loadFailed', '목록을 불러오지 못했습니다')}</LoadError>;

  return (
    <PageShell
      title={t('adminAudit.title', '감사 로그') as string}
      count={total}
      actions={filtersInHeader ? filters : undefined}
    >
      {!filtersInHeader && filters}
      {failed && !loading && loadError}
      {loading ? (
        <Loading>{t('common.loading', '불러오는 중...')}</Loading>
      ) : rows.length === 0 ? (failed ? null :
        <EmptyState icon={<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>} title={t('adminAudit.empty', '조건에 맞는 로그가 없습니다') as string} />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{t('adminAudit.col.when', '시각')}</Th>
              <Th>{t('adminAudit.col.user', '사용자')}</Th>
              <Th>{t('adminAudit.col.action', '액션')}</Th>
              <Th>{t('adminAudit.col.target', '대상')}</Th>
              <Th>{t('adminAudit.col.ip', 'IP')}</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <Row key={r.id} onClick={() => setDetailId(r.id)} $selected={r.id === detailId}>
                <Td>{tf.formatDateTime(r.created_at)}</Td>
                <Td>{r.User ? `${r.User.name} (${r.User.email})` : (r.user_id ? `#${r.user_id}` : '—')}</Td>
                <Td><ActionTag>{r.action}</ActionTag></Td>
                <Td>{r.target_type ? `${r.target_type} #${r.target_id}` : '—'}</Td>
                <Td><IpText>{r.ip_address || '—'}</IpText></Td>
              </Row>
            ))}
          </tbody>
        </Table>
      )}
      {/* 이어 받기가 실패하면 맨 위 안내는 화면 밖이다 — 누른 단추 옆에도 보인다 */}
      {failed && !loading && remaining > 0 && loadError}
      {!loading && <AdminMoreRow remaining={remaining} loading={loadingMore} onMore={() => { void loadMore(); }} testId="admin-audit-more" />}

      {detail && (
        <DetailDrawer open={!!detail} onClose={() => setDetailId(null)} ariaLabel={t('adminAudit.detail', '로그 상세') as string}>
          <DetailDrawer.Header onClose={() => setDetailId(null)}>
            <DTitle>#{detail.id} — {detail.action}</DTitle>
          </DetailDrawer.Header>
          <DetailDrawer.Body>
            <DSection>
              <DLabel>{t('adminAudit.col.when', '시각')}</DLabel>
              <DValue>{tf.formatDateTime(detail.created_at)}</DValue>
            </DSection>
            <DSection>
              <DLabel>{t('adminAudit.col.retainUntil', '보관 기한')}</DLabel>
              <DValue data-testid="audit-retain-until">{detail.retain_until ? tf.formatDate(detail.retain_until) : t('adminAudit.retainNone', '기한 없음 — 자동으로 지우지 않음')}</DValue>
            </DSection>
            <DSection>
              <DLabel>{t('adminAudit.col.user', '사용자')}</DLabel>
              <DValue>{detail.User ? `${detail.User.name} (${detail.User.email})` : (detail.user_id ? `#${detail.user_id}` : t('adminAudit.system', '시스템'))}</DValue>
            </DSection>
            <DSection>
              <DLabel>{t('adminAudit.col.target', '대상')}</DLabel>
              <DValue>{detail.target_type ? `${detail.target_type} #${detail.target_id}` : '—'}</DValue>
            </DSection>
            <DSection>
              <DLabel>{t('adminAudit.col.ip', 'IP')}</DLabel>
              <DValue>{detail.ip_address || '—'}</DValue>
            </DSection>
            {detail.user_agent && (
              <DSection>
                <DLabel>{t('adminAudit.col.ua', 'User Agent')}</DLabel>
                <DValueSmall>{detail.user_agent}</DValueSmall>
              </DSection>
            )}
            {detail.old_value !== null && detail.old_value !== undefined && (
              <DSection>
                <DLabel>{t('adminAudit.oldValue', 'Before')}</DLabel>
                <DJson>{JSON.stringify(detail.old_value, null, 2)}</DJson>
              </DSection>
            )}
            {detail.new_value !== null && detail.new_value !== undefined && (
              <DSection>
                <DLabel>{t('adminAudit.newValue', 'After')}</DLabel>
                <DJson>{JSON.stringify(detail.new_value, null, 2)}</DJson>
              </DSection>
            )}
          </DetailDrawer.Body>
        </DetailDrawer>
      )}
    </PageShell>
  );
};

export default AdminAuditLogsPage;

const FilterRow = styled(FilterBar)<{ $inHeader: boolean }>`
  margin: 0; ${p => p.$inHeader && 'flex-wrap: nowrap;'}
`;
// 폭을 칸이 준다 — 폭 없이 두면 좁은 줄에서 셀렉트가 글자보다 작게 줄어 화살표가 아랫줄로 떨어졌다(폰 390)
const ActionSlot = styled.div`
  flex: 0 0 auto; width: 290px;
  @media (max-width: 640px) { width: 100%; }
`;
const TargetSlot = styled.div`
  flex: 0 0 auto; width: 140px;
  @media (max-width: 640px) { flex: 1 1 calc(50% - 4px); }
`;
const SmallInput = styled.input`
  height: 36px; width: 110px; padding: 0 10px;
  border: 1px solid #E2E8F0; border-radius: 6px;
  font-size: 0.8125rem; color: #0F172A;
  @media (max-width: 640px) { flex: 1 1 calc(50% - 4px); min-width: 0; }
  &:focus { outline: none; border-color: #14B8A6; }
`;
const Loading = styled.div`padding: 40px; text-align: center; color: #64748B;`;
const LoadError = styled.div`margin-top: 12px; padding: 10px 12px; background: #FEF2F2; border: 1px solid #FECACA; border-radius: 8px; color: #B91C1C; font-size: 0.8125rem;`;
const Table = styled.table`
  width: 100%; border-collapse: collapse; margin-top: 12px;
  font-size: 0.8125rem;
`;
const Th = styled.th`
  padding: 10px 12px; text-align: left; background: #F8FAFC;
  border-bottom: 1px solid #E2E8F0; font-weight: 700; font-size: 0.6875rem; color: #64748B;
  text-transform: uppercase; letter-spacing: 0.4px;
`;
const Row = styled.tr<{ $selected: boolean }>`
  cursor: pointer;
  background: ${p => p.$selected ? '#F0FDFA' : 'transparent'};
  &:hover { background: ${p => p.$selected ? '#F0FDFA' : '#F8FAFC'}; }
`;
const Td = styled.td`
  padding: 10px 12px; border-bottom: 1px solid #F1F5F9;
  color: #334155; vertical-align: middle;
  &:first-child { white-space: nowrap; }  /* 시각이 42px 로 눌려 세 줄로 섰다(1152 이하) */
`;
const ActionTag = styled.span`
  display: inline-block; padding: 2px 8px;
  background: #F0FDFA; color: #0F766E;
  border: 1px solid #99F6E4; border-radius: 999px;
  font-size: 0.6875rem; font-weight: 600;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
`;
const IpText = styled.span`font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.6875rem; color: #64748B;`;

const DTitle = styled.h3`margin: 0; font-size: 0.875rem; font-weight: 700; color: #0F172A; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;`;
const DSection = styled.section`margin-bottom: 16px;`;
const DLabel = styled.div`font-size: 0.6875rem; font-weight: 700; color: #64748B; text-transform: uppercase; letter-spacing: 0.4px; margin-bottom: 4px;`;
const DValue = styled.div`font-size: 0.8125rem; color: #0F172A;`;
const DValueSmall = styled.div`font-size: 0.6875rem; color: #64748B; word-break: break-all;`;
const DJson = styled.pre`
  margin: 0; padding: 12px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px;
  font-size: 0.6875rem; color: #0F172A;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  overflow-x: auto;
  max-height: 320px; overflow-y: auto;
`;
