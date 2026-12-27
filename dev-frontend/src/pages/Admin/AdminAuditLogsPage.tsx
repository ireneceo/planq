// platform_admin 감사 로그 조회 — 누가 언제 뭘 바꿨나 추적
// 라우트: /admin/audit-logs?action=<액션> — 액션 필터는 주소가 정본이다(링크·새로고침이 같은 목록을 연다)
// 백엔드: GET /api/admin/audit-logs?user_id=&action=&target_type=&from=&to=&tz=&limit=
import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PageShell from '../../components/Layout/PageShell';
import PlanQSelect, { type PlanQSelectOption } from '../../components/Common/PlanQSelect';
import SingleDateField from '../../components/Common/SingleDateField';
import DetailDrawer from '../../components/Common/DetailDrawer';
import EmptyState from '../../components/Common/EmptyState';
import { FilterBar } from '../../components/Common/filterBar';
import { apiFetch } from '../../contexts/AuthContext';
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
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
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

  // 사이클 N+59 — auto-paginate (N+55 패턴). 5 페이지 × 500 = 2500 audit row 까지 누적.
  // 사이클 N+62 — target_type filter 추가
  // 여러 쪽을 이어 읽는 동안 필터가 바뀌면 먼저 시작한 읽기는 버린다(늦게 끝난 옛 목록이 새 목록을 덮지 않게)
  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const baseParams = new URLSearchParams();
      if (filterAction !== 'all') baseParams.set('action', filterAction);
      if (filterTargetType !== 'all') baseParams.set('target_type', filterTargetType);
      if (filterUserId.trim()) baseParams.set('user_id', filterUserId.trim());
      if (filterFrom) baseParams.set('from', filterFrom);
      if (filterTo) baseParams.set('to', filterTo);
      // 날짜는 이 화면이 시각을 그리는 시간대의 하루다 — 서버가 같은 시간대로 잘라야 보이는 날짜와 맞는다
      if (filterFrom || filterTo) baseParams.set('tz', tf.tz);
      const collected: AuditRow[] = [];
      const MAX_PAGES = 5;
      const LIMIT = 500;
      for (let page = 1; page <= MAX_PAGES; page++) {
        const p = new URLSearchParams(baseParams);
        p.set('page', String(page));
        p.set('limit', String(LIMIT));
        const r = await apiFetch(`/api/admin/audit-logs?${p.toString()}`);
        const j = await r.json();
        if (seq !== loadSeq.current) return;
        if (!j.success) break;
        collected.push(...((j.data || []) as AuditRow[]));
        if (!j.pagination || !j.pagination.has_more) break;
      }
      setRows(collected);
    } finally { if (seq === loadSeq.current) setLoading(false); }
  }, [filterAction, filterTargetType, filterUserId, filterFrom, filterTo, tf.tz]);

  useEffect(() => { void load(); }, [load]);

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

  return (
    <PageShell
      title={t('adminAudit.title', '감사 로그') as string}
      count={rows.length}
      actions={filtersInHeader ? filters : undefined}
    >
      {!filtersInHeader && filters}
      {loading ? (
        <Loading>{t('common.loading', '불러오는 중...')}</Loading>
      ) : rows.length === 0 ? (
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
