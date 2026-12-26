// /admin/support — PlanQ 안내방 받은편지함 (2026-11-04, docs/PLANQ_GUIDE_ROOM_DESIGN.md §2)
// 사람마다 하나인 «PlanQ 안내» 방 목록(2026-12-15 — 줄 = 워크스페이스 · 사람) → 방을 열면 우측 패널에 대화 + PlanQ 팀 답 쓰기.
// ★ 이 화면은 /api/admin/support/* 만 부른다(워크스페이스 대화 라우트 금지 — 설계 §2). URL 싱크 ?business=:id&user=:id.
// 실시간: 서버가 안내방에 글이 오갈 때 관리자 user 방으로 'support:updated'(번호만) → 목록·열린 방을 서버 값으로 다시 읽는다.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import PageShell from '../../components/Layout/PageShell';
import DetailDrawer from '../../components/Common/DetailDrawer';
import EmptyState from '../../components/Common/EmptyState';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import ChromeLink from '../../components/Tab/ChromeLink';
import { onSocket } from '../../services/socket';
import { listRowTitleCss } from '../../theme/tokens';
import AdminMoreRow from '../../components/Admin/AdminMoreRow';
import { fetchSupportRooms, SUPPORT_PAGE, type SupportRoomRow } from '../../services/admin';
import { useSupportRoom, SupportThread, SupportComposer } from './AdminSupportThread';

export default function AdminSupportPage() {
  const { t } = useTranslation('admin');
  const { formatDateTime } = useTimeFormat();
  const [params, setParams] = useSearchParams();
  const activeId = params.get('business') ? Number(params.get('business')) : null;
  const activeUser = params.get('user') ? Number(params.get('user')) : null;

  const [rows, setRows] = useState<SupportRoomRow[]>([]);
  const [total, setTotal] = useState(0);
  const [shown, setShown] = useState(SUPPORT_PAGE);   // «더 보기» 로 펼친 만큼(실시간 갱신에도 유지)
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const { room, roomError, reload: loadRoom } = useSupportRoom(activeId, activeUser);

  const seqRef = useRef(0);
  const loadList = useCallback(async () => {
    const seq = ++seqRef.current;
    try {
      const first = await fetchSupportRooms();
      const byRoom = new Map(first.rows.map((r) => [r.conversation_id, r]));
      for (let off = SUPPORT_PAGE; off < shown && off < first.total; off += SUPPORT_PAGE) {
        (await fetchSupportRooms(off)).rows.forEach((r) => { if (!byRoom.has(r.conversation_id)) byRoom.set(r.conversation_id, r); });
      }
      if (seq !== seqRef.current) return;   // 늦게 온 옛 응답이 펼친 목록을 줄이지 않게
      setRows([...byRoom.values()]); setTotal(first.total); setError(false);
    } catch { if (seq === seqRef.current) setError(true); }
    finally { if (seq === seqRef.current) { setLoading(false); setLoadingMore(false); } }
  }, [shown]);
  useEffect(() => { void loadList(); }, [loadList]);

  // 실시간 — 번호 신호만 오므로 서버 값으로 덮는다(250ms 묶기). 열린 방이면 그 방도.
  const activeRef = useRef(activeId);
  activeRef.current = activeId;
  const activeUserRef = useRef(activeUser);
  activeUserRef.current = activeUser;
  useEffect(() => {
    let timer: number | null = null;
    const off = onSocket<{ business_id: number; user_id?: number | null }>('support:updated', (p) => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void loadList();
        if (activeRef.current && p && p.business_id === activeRef.current
          && (!activeUserRef.current || !p.user_id || p.user_id === activeUserRef.current)) void loadRoom();
      }, 250);
    });
    return () => { off(); if (timer) window.clearTimeout(timer); };
  }, [loadList, loadRoom]);
  useVisibilityRefresh(useCallback(() => { void loadList(); if (activeRef.current) void loadRoom(); }, [loadList, loadRoom]));

  const select = (bizId: number, userId: number) => {
    if (activeId === bizId && activeUser === userId) { params.delete('business'); params.delete('user'); }
    else { params.set('business', String(bizId)); params.set('user', String(userId)); }
    setParams(params, { replace: true });
  };
  const close = () => { params.delete('business'); params.delete('user'); setParams(params, { replace: true }); };

  const activeRow = useMemo(() => rows.find((r) => r.business_id === activeId && (!activeUser || r.user_id === activeUser)) || null, [rows, activeId, activeUser]);
  const personLabel = (name: string | null | undefined, role: string | null | undefined) =>
    [name, role ? t(`support.role.${role}`, role) : null].filter(Boolean).join(' · ');

  return (
    <PageShell title={t('support.title', '안내방')} count={total}>
      <Desc>{t('support.desc', '사람마다 하나인 «PlanQ 안내» 방입니다(그 사람과 PlanQ 팀만 봄). Cue 가 먼저 답하고, PlanQ 팀이 이어서 답할 수 있습니다.')}</Desc>
      {loading && <Dim>{t('support.loading', '불러오는 중…')}</Dim>}
      {error && <ErrorText>{t('support.loadFailed', '목록을 불러오지 못했어요')}</ErrorText>}
      {!loading && !error && rows.length === 0 && (
        <EmptyState title={t('support.empty', '아직 열린 안내방이 없어요')} description={t('support.emptyDesc', '워크스페이스 사람이 Q talk 에서 «PlanQ 안내» 를 열면 여기에 보입니다.')} />
      )}
      <List data-testid="admin-support-list">
        {rows.map((r) => (
          <Row key={r.conversation_id} type="button" $active={r.business_id === activeId && r.user_id === activeUser} onClick={() => select(r.business_id, r.user_id)} data-testid={`admin-support-row-${r.business_id}-${r.user_id}`}>
            <RowMain>
              <RowTitle>{r.business_name || `#${r.business_id}`}</RowTitle>
              {(r.user_name || r.user_role) && <RowPerson>{personLabel(r.user_name, r.user_role)}</RowPerson>}
              <RowPreview>{r.last_preview || t('support.noMessages', '아직 대화가 없어요')}</RowPreview>
            </RowMain>
            <RowSide>
              {r.human_requested && <HumanBadge>{t('support.humanRequested', 'PlanQ 팀 답 필요')}</HumanBadge>}
              {r.unread > 0 && <Unread aria-label={t('support.unread', { count: r.unread, defaultValue: '안 읽음 {{count}}' }) as string}>{r.unread > 99 ? '99+' : r.unread}</Unread>}
              {r.last_message_at && <Dim>{formatDateTime(r.last_message_at)}</Dim>}
            </RowSide>
          </Row>
        ))}
      </List>
      {!loading && <AdminMoreRow remaining={shown >= total ? 0 : total - rows.length} loading={loadingMore} onMore={() => { setLoadingMore(true); setShown((n) => n + SUPPORT_PAGE); }} testId="admin-support-more" />}

      <DetailDrawer open={activeId != null} onClose={close} ariaLabel={t('support.title', '안내방') as string}>
        <DetailDrawer.Header onClose={close}>
          <DrawerTitle>
            {room?.business_name || activeRow?.business_name || (activeId ? `#${activeId}` : '')}
            {(room?.user_name || activeRow?.user_name) && <DrawerPerson>{personLabel(room?.user_name || activeRow?.user_name, activeRow?.user_role)}</DrawerPerson>}
          </DrawerTitle>
          {room?.human_requested && <HumanBadge>{t('support.humanRequested', 'PlanQ 팀 답 필요')}</HumanBadge>}
        </DetailDrawer.Header>
        <DetailDrawer.Body>
          {activeId && (
            <JourneyLink to={`/admin/businesses?workspace=${activeId}`} data-testid="admin-support-journey">
              {t('support.openJourney', '이 워크스페이스 여정 보기')}
            </JourneyLink>
          )}
          <SupportThread room={room} roomError={roomError} />
        </DetailDrawer.Body>
        <DetailDrawer.Footer>
          <SupportComposer businessId={activeId} userId={activeUser} room={room} onClose={close}
            onSent={async () => { await Promise.all([loadRoom(), loadList()]); }} />
        </DetailDrawer.Footer>
      </DetailDrawer>
    </PageShell>
  );
}

const Desc = styled.p`margin: 0 0 12px; font-size: 0.8125rem; color: #64748B;`;
const Dim = styled.span`color: #94A3B8; font-size: 0.75rem;`;
const ErrorText = styled.div`font-size: 0.8125rem; color: #DC2626; padding: 8px 0;`;
const List = styled.div`display: flex; flex-direction: column; gap: 8px;`;
const Row = styled.button<{ $active: boolean }>`
  display: flex; gap: 12px; align-items: center; width: 100%; text-align: left; cursor: pointer;
  padding: 12px 14px; border-radius: 10px; background: #fff;
  border: 1px solid ${(p) => (p.$active ? '#14B8A6' : '#E2E8F0')};
  &:hover { border-color: #94A3B8; }
`;
const RowMain = styled.div`flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px;`;
const RowTitle = styled.div`${listRowTitleCss} overflow-wrap: anywhere;`;
const RowPerson = styled.div`overflow-wrap: anywhere; font-size: 0.75rem; color: #0F766E; font-weight: 600;`;
const DrawerPerson = styled.div`overflow-wrap: anywhere; font-size: 0.75rem; font-weight: 600; color: #0F766E; margin-top: 2px;`;
const RowPreview = styled.div`font-size: 0.75rem; color: #64748B; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const RowSide = styled.div`display: flex; flex-direction: column; align-items: flex-end; gap: 4px; flex-shrink: 0;`;
const HumanBadge = styled.span`font-size: 0.6875rem; font-weight: 700; padding: 2px 8px; border-radius: 6px; background: #FEF3C7; color: #92400E;`;
const Unread = styled.span`min-width: 20px; padding: 2px 6px; line-height: 1.45; border-radius: 10px; background: #F43F5E; color: #fff; font-size: 0.6875rem; font-weight: 700; display: inline-flex; align-items: center; justify-content: center;`;
const DrawerTitle = styled.div`overflow-wrap: anywhere; font-size: 1rem; font-weight: 700; color: #0F172A;`;
const JourneyLink = styled(ChromeLink)`display: inline-block; align-self: flex-start; font-size: 0.75rem; color: #0F766E; text-decoration: underline;`;
