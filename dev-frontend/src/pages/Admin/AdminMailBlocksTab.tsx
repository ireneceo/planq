// 플랫폼 관리자 > 메일 발송 모니터링 > «막힌 메일 서버» (2027-01-02 · docs/MAIL_BLOCK_GUIDE_DESIGN.md)
//   어느 회사의 어떤 메일 서버가 우리 접속을 막고 있는지 · 처음 감지 · 마지막 재시도. 읽기만 한다.
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import EmptyState from '../../components/Common/EmptyState';
import { useAdminPagedList } from '../../hooks/useAdminPagedList';
import AdminMoreRow from '../../components/Admin/AdminMoreRow';
import { formatDayTime } from '../../utils/dateFormat';

interface Row {
  id: number; business_id: number; business_name: string | null; email: string; scope: 'team' | 'personal';
  stage: string; imap_host: string | null; imap_port: number | null; smtp_host: string | null; smtp_port: number | null;
  imap_blocked: boolean; smtp_blocked: boolean;
  first_detected_at: string; last_tried_at: string; notified_at: string | null; resolved_at: string | null;
}

export default function AdminMailBlocksTab() {
  const { t } = useTranslation('admin');
  const [state, setState] = useState<'open' | 'resolved'>('open');
  const { items, remaining, loading, loadingMore, loadMore } = useAdminPagedList<Row>({ path: '/api/admin/mail-blocks', query: `state=${state}`, pageSize: 50 });
  const when = (v: string | null) => (v ? formatDayTime(v) : '—');
  const server = (r: Row) => [
    (r.imap_blocked || state === 'resolved') && r.imap_host ? `${r.imap_host}:${r.imap_port || 993}` : null,
    (r.smtp_blocked || state === 'resolved') && r.smtp_host ? `${r.smtp_host}:${r.smtp_port || 587}` : null,
  ].filter(Boolean) as string[];
  return (
    <div data-testid="admin-mail-blocks">
      <Desc>{t('emailLogs.blocks.desc') as string}</Desc>
      <Switch role="group" aria-label={t('emailLogs.blocks.tab') as string}>
        {(['open', 'resolved'] as const).map((s) => (
          <SwitchBtn key={s} type="button" $on={state === s} aria-pressed={state === s} onClick={() => setState(s)} data-testid={`admin-mail-blocks-${s}`}>
            {t(`emailLogs.blocks.${s}`) as string}
          </SwitchBtn>
        ))}
      </Switch>
      {loading ? <Hint>{t('emailLogs.loading') as string}</Hint> : items.length === 0 ? (
        <EmptyState title={t(`emailLogs.blocks.${state}Empty`) as string} description={t('emailLogs.blocks.emptyDesc') as string} />
      ) : (
        <Scroll>
          <Table>
            <thead><tr>
              {['workspace', 'email', 'server', 'first', 'last', state === 'open' ? 'stage' : 'resolvedAt'].map((k) => <Th key={k}>{t(`emailLogs.blocks.col.${k}`) as string}</Th>)}
            </tr></thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id} data-testid={`admin-mail-block-${r.id}`}>
                  <Td>{r.business_name || `#${r.business_id}`}</Td>
                  <Td>{r.email}</Td>
                  <Td>{server(r).map((s) => <div key={s}>{s}</div>)}</Td>
                  <Td $nowrap>{when(r.first_detected_at)}</Td>
                  <Td $nowrap>{when(r.last_tried_at)}</Td>
                  <Td $nowrap>{state === 'open' ? t(`emailLogs.blocks.stage.${r.stage}`, r.stage) as string : when(r.resolved_at)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Scroll>
      )}
      {!loading && <AdminMoreRow remaining={remaining} loading={loadingMore} onMore={() => { void loadMore(); }} testId="admin-mail-blocks-more" />}
    </div>
  );
}

const Desc = styled.p`margin: 0 0 12px; font-size: 0.8125rem; line-height: 1.6; color: #64748B;`;
const Hint = styled.div`font-size: 0.75rem; color: #94A3B8; padding: 16px 0;`;
const Switch = styled.div`display: flex; gap: 6px; margin-bottom: 12px;`;
const SwitchBtn = styled.button<{ $on: boolean }>`
  height: 32px; padding: 0 12px; border-radius: 6px; cursor: pointer; font-size: 0.75rem; font-weight: 600;
  background: ${(p) => (p.$on ? '#CCFBF1' : '#FFFFFF')}; color: ${(p) => (p.$on ? '#0F766E' : '#475569')};
  border: 1px solid ${(p) => (p.$on ? '#14B8A6' : '#E2E8F0')};
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;
const Scroll = styled.div`overflow-x: auto;`;
const Table = styled.table`width: 100%; min-width: 760px; border-collapse: collapse; font-size: 0.8125rem;`;
const Th = styled.th`text-align: left; padding: 10px 12px; font-size: 0.6875rem; font-weight: 700; color: #64748B; background: #F8FAFC; white-space: nowrap;`;
const Td = styled.td<{ $nowrap?: boolean }>`
  padding: 10px 12px; vertical-align: top; color: #0F172A; border-bottom: 1px solid #F1F5F9; overflow-wrap: anywhere;
  ${(p) => p.$nowrap && 'white-space: nowrap;'}
`;
