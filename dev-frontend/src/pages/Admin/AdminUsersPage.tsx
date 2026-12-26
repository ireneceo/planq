// platform_admin 사용자 관리 — 검색·사칭·데이터 export
// 라우트: /admin/users
import { useMemo, useState } from 'react';
import { downloadBlob } from '../../utils/download';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PageShell from '../../components/Layout/PageShell';
import SearchBox from '../../components/Common/SearchBox';
import EmptyState from '../../components/Common/EmptyState';
import { useAdminPagedList } from '../../hooks/useAdminPagedList';
import AdminMoreRow from '../../components/Admin/AdminMoreRow';
import HighlightText from '../../components/Common/HighlightText';
import MatchReason from '../../components/Common/MatchReason';
import { pickMatch } from '../../utils/searchMatch';
import { apiFetch, getAccessToken, useAuth } from '../../contexts/AuthContext';
import { useTimeFormat } from '../../hooks/useTimeFormat';

interface UserRow {
  id: number;
  email: string;
  name: string | null;
  username: string | null;
  platform_role: 'platform_admin' | 'user';
  status: 'active' | 'suspended' | 'deleted';
  email_verified_at: string | null;
  /** 사람이 아닌 계정 — Cue AI 팀원 / 게스트 링크 그림자. 메일박스가 없어 영영 미인증이다. */
  is_ai?: boolean;
  is_guest?: boolean;
  created_at: string;
  last_login_at: string | null;
  /** 로그인 ∨ 세션 갱신 중 늦은 쪽 — 서버 services/lastActive. last_login_at 은 로그인 순간에만 찍혀 몇 주 전에 멈춘다 */
  last_active_at?: string | null;
}

const AdminUsersPage = () => {
  const { t } = useTranslation('common');
  const tf = useTimeFormat();
  const { user: currentUser } = useAuth();
  const [search, setSearch] = useState('');

  const listQuery = useMemo(() => (search.trim() ? new URLSearchParams({ q: search.trim() }).toString() : ''), [search]);
  const { items: rows, total, remaining, loading, loadingMore, loadMore } = useAdminPagedList<UserRow>({ path: '/api/admin/users', query: listQuery, pageSize: 100 });

  const onImpersonate = async (target: UserRow) => {
    // 클릭 = 의도 명확 + AuditLog 강제 기록이라 별도 confirm 모달 불필요
    try {
      const r = await apiFetch(`/api/admin/users/${target.id}/impersonate`, { method: 'POST' });
      const j = await r.json();
      if (!j.success) throw new Error(j.message || 'failed');
      // 새 탭에서 사칭 토큰으로 진입 — sessionStorage 에 저장 후 새 탭 열기
      const token = j.data.access_token;
      window.sessionStorage.setItem('impersonate_pending', JSON.stringify({
        token, target_id: target.id, target_email: target.email, original_token: getAccessToken(),
      }));
      window.open('/dashboard?_impersonate=1', '_blank', 'noopener');
    } catch (e) {
      console.warn('impersonate failed', e);
    }
  };

  const onDataExport = async (target: UserRow) => {
    try {
      const r = await apiFetch(`/api/admin/users/${target.id}/data-export`);
      const j = await r.json();
      if (!j.success) throw new Error(j.message || 'failed');
      // JSON 다운로드
      const blob = new Blob([JSON.stringify(j.data, null, 2)], { type: 'application/json' });
      await downloadBlob(blob, `planq-user-${target.id}-data-${new Date().toISOString().slice(0,10)}.json`);
    } catch (e) {
      console.warn('export failed', e);
    }
  };

  return (
    <PageShell
      title={t('adminUsers.title', '사용자 관리') as string}
      count={total}
      actions={
        <SearchBox value={search} onChange={setSearch} placeholder={t('adminUsers.searchPh', '이메일·이름 검색') as string} width={240} />
      }
    >
      {loading ? (
        <Loading>{t('common.loading', '불러오는 중...')}</Loading>
      ) : rows.length === 0 ? (
        <EmptyState icon={<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>} title={t('adminUsers.empty', '사용자가 없습니다') as string} />
      ) : (
        <TableScroll>
        <Table>
          <thead>
            <tr>
              <Th>{t('adminUsers.col.email', '이메일')}</Th>
              <Th>{t('adminUsers.col.name', '이름')}</Th>
              <Th>{t('adminUsers.col.role', '역할')}</Th>
              <Th title={t('adminUsers.col.verifiedTip', '가입 시 보낸 이메일 인증 링크를 눌렀는지') as string}>
                {t('adminUsers.col.verified', '인증')}
              </Th>
              <Th>{t('adminUsers.col.created', '가입')}</Th>
              <Th title={t('adminUsers.col.lastActiveTip', '마지막으로 PlanQ 를 쓴 때 — 로그인한 날과 로그인 유지로 이어 쓴 날 중 늦은 쪽') as string}>
                {t('adminUsers.col.lastActive', '최근 접속')}
              </Th>
              <Th>{t('adminUsers.col.actions', '액션')}</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map(u => {
              // 서버 검색은 email·name·username — username 은 표에 없으니 맞았을 때만 이유를 붙인다
              const hit = pickMatch([
                { field: 'email', text: u.email, shown: true },
                { field: 'name', text: u.name, shown: true },
                { field: 'name', text: u.username },
              ], search);
              return (
              <Row key={u.id}>
                <Td><EmailText><HighlightText text={u.email} query={search} /></EmailText></Td>
                <NameTd>
                  {u.name ? <HighlightText text={u.name} query={search} /> : '—'}
                  {hit && !hit.shown && <MatchReason field={hit.field} snippet={hit.snippet} query={search} />}
                </NameTd>
                <Td>
                  <RoleTag $admin={u.platform_role === 'platform_admin'}>
                    {u.platform_role === 'platform_admin' ? t('adminUsers.roleAdmin', '관리자') : t('adminUsers.roleUser', '사용자')}
                  </RoleTag>
                  {u.status !== 'active' && <StatusTag>{u.status}</StatusTag>}
                </Td>
                <Td>
                  {u.is_ai || u.is_guest
                    ? <SystemTag title={t('adminUsers.systemTip', '사람 계정이 아닙니다 — 메일박스가 없어 인증 대상이 아닙니다') as string}>
                        {u.is_ai ? t('adminUsers.kindCue', '시스템') : t('adminUsers.kindGuest', '게스트')}
                      </SystemTag>
                    : u.email_verified_at
                      ? '✓'
                      : <UnverifiedTag>{t('adminUsers.unverified', '미인증')}</UnverifiedTag>}
                </Td>
                <Td>{tf.formatDate(u.created_at)}</Td>
                <Td title={u.last_login_at ? t('adminUsers.lastLoginAt', { date: tf.formatDate(u.last_login_at), defaultValue: '마지막 로그인 {{date}}' }) as string : undefined}>
                  {(u.last_active_at || u.last_login_at) ? tf.formatDate((u.last_active_at || u.last_login_at) as string) : '—'}
                </Td>
                <Td>
                  <ActionRow>
                    {String(u.id) !== String(currentUser?.id) && u.status === 'active' && (
                      <ActionBtn type="button" onClick={() => onImpersonate(u)} title={t('adminUsers.impersonateTip', '이 사용자로 보기 (30분)') as string}>
                        {t('adminUsers.impersonate', '사칭')}
                      </ActionBtn>
                    )}
                    <ActionBtn type="button" onClick={() => onDataExport(u)} title={t('adminUsers.exportTip', '개인정보 데이터 다운로드 (GDPR)') as string}>
                      {t('adminUsers.export', '데이터')}
                    </ActionBtn>
                  </ActionRow>
                </Td>
              </Row>
              );
            })}
          </tbody>
        </Table>
        </TableScroll>
      )}
      {!loading && <AdminMoreRow remaining={remaining} loading={loadingMore} onMore={() => { void loadMore(); }} testId="admin-users-more" />}
    </PageShell>
  );
};

export default AdminUsersPage;

const Loading = styled.div`padding: 40px; text-align: center; color: #64748B;`;
// 좁은 폭에서는 표를 눌러 담지 않고 옆으로 민다 — 긴 이메일이 화면 밖으로 나가 볼 길이 없었다(2026-12-25)
const TableScroll = styled.div`overflow-x: auto;`;
const Table = styled.table`width: 100%; min-width: 760px; border-collapse: collapse; margin-top: 12px; font-size: 0.8125rem;`;
const Th = styled.th`padding: 10px 12px; text-align: left; background: #F8FAFC; border-bottom: 1px solid #E2E8F0; font-weight: 700; font-size: 0.6875rem; color: #64748B; text-transform: uppercase; letter-spacing: 0.4px;`;
const Row = styled.tr`&:hover { background: #F8FAFC; }`;
const Td = styled.td`padding: 10px 12px; border-bottom: 1px solid #F1F5F9; color: #334155; vertical-align: middle; white-space: nowrap;`;
const NameTd = styled(Td)`min-width: 96px; white-space: normal; overflow-wrap: anywhere;`;
const EmailText = styled.span`display: inline-block; min-width: 180px; max-width: 320px; white-space: normal; overflow-wrap: anywhere; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.75rem;`;
const RoleTag = styled.span<{ $admin: boolean }>`
  display: inline-block; padding: 2px 8px;
  background: ${p => p.$admin ? '#FFF1F2' : '#F0FDFA'};
  color: ${p => p.$admin ? '#9F1239' : '#0F766E'};
  border: 1px solid ${p => p.$admin ? '#FECDD3' : '#99F6E4'};
  border-radius: 999px; font-size: 0.6875rem; font-weight: 700;
`;
const StatusTag = styled.span`
  display: inline-block; margin-left: 4px; padding: 2px 8px;
  background: #FEF2F2; color: #B91C1C; border: 1px solid #FECACA;
  border-radius: 999px; font-size: 0.6875rem; font-weight: 600;
`;
// 사람이 아닌 계정 — 경고색(노랑)을 쓰지 않는다. 조치할 것이 없는 정상 상태다.
const SystemTag = styled.span`
  display: inline-block; padding: 2px 6px;
  background: #F1F5F9; color: #64748B; border: 1px solid #E2E8F0;
  border-radius: 4px; font-size: 0.6875rem; font-weight: 600; cursor: help;
`;
const UnverifiedTag = styled.span`
  display: inline-block; padding: 2px 6px;
  background: #FEF3C7; color: #92400E; border: 1px solid #FDE68A;
  border-radius: 4px; font-size: 0.6875rem; font-weight: 600;
`;
const ActionRow = styled.div`display: flex; gap: 6px;`;
const ActionBtn = styled.button`
  padding: 4px 10px; font-size: 0.6875rem; font-weight: 600; color: #475569;
  border: 1px solid #E2E8F0; background: #FFFFFF; border-radius: 6px; cursor: pointer;
  &:hover { border-color: #14B8A6; color: #0F766E; background: #F0FDFA; }
`;
