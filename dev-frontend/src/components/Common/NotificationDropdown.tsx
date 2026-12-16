// N+63 — 알림 dropdown (사이드바 종 모양 클릭 시 popover).
//   **안 읽은 것만** 최근 10건. 클릭 시 link 이동 + 자동 읽음. "모두 읽음" + "전체 보기" 버튼.
//   ★ 2026-12-16 운영 #480 — 읽은 알림까지 늘어놓으니 채팅을 읽어도 «알림이 남아 있다» 로 보였고(읽음 표시는 글자 굵기 차이뿐),
//     읽은 채팅 알림 10건이 칸을 채워 정작 안 읽은 알림(종 숫자)이 목록에서 밀려 안 보였다.
//     지난 알림은 «전체 알림 보기»(/notifications)·대시보드 카드에서 그대로 본다.
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation, Trans } from 'react-i18next';
import {
  MenuPopover, Header, HeaderTitle, HeaderAction, List, Loading, Empty, EmptyIcon, EmptyTitle, EmptyHint,
  ItemButton, ItemIcon, ItemBody, ItemTitle, ItemDesc, ItemMeta, UnreadDot, Footer, FooterLink,
  OthersSection, OtherRow, OtherLabel, OtherSwitch, OtherMore,
} from './dropdownShell';
import { useNotifications, type NotificationItem, type OtherWorkspaceUnread } from '../../hooks/useNotifications';
import { useAuth } from '../../contexts/AuthContext';

// 다른 워크스페이스 줄은 많아야 3줄 — 넘치면 «외 N곳»(전환기를 쓰면 된다).
const OTHERS_MAX = 3;
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { resolveNotificationLink, openNotificationTarget } from '../../utils/notificationLink';
import NotificationTypeIcon from './NotificationTypeIcon';

interface Props {
  open: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  /** 이 종이 보는 범위(현재 워크스페이스, 관리자 범위면 null) — 머리 제목이 범위를 말한다(P1). */
  scopeBizId?: number | null;
  /** 다른 워크스페이스의 안 읽은 알림 — 종 숫자 훅(useNotificationCountState)이 같이 센다. */
  others?: OtherWorkspaceUnread[];
}

const NotificationDropdown: React.FC<Props> = ({ open, onClose, anchorRef, scopeBizId = null, others = [] }) => {
  const { t } = useTranslation('layout');
  const { user, switchWorkspace } = useAuth();
  const [switchingId, setSwitchingId] = useState<number | null>(null);
  const { items, loading, markRead, markAllRead } = useNotifications({ limit: 10, unreadOnly: true, autoRefresh: open });
  const popoverRef = useRef<HTMLDivElement>(null);
  const { formatTimeAgo } = useTimeFormat();

  // 외부 클릭 + Esc 닫기
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, anchorRef]);

  if (!open) return null;

  const handleClick = (item: NotificationItem) => {
    if (!item.read_at) markRead(item.id);
    // 대상이 지워진 알림은 이동하지 않는다 — 열면 «찾을 수 없음» 화면이라 알림이 고장 난 것처럼 보였다(2026-10-07 순찰).
    if (item.target_missing) return;
    // N+73 — Toaster 와 같은 라우팅 helper 사용. link 누락 시 entity_type/event_kind fallback.
    // 보던 탭을 덮지 않는다 — 알림은 하던 일 위에 얹히는 진입점이다
    //   (Irene: "드롭다운에서 갑자기 탭 내용 바뀌면 하던 일 문제될 것 같아").
    openNotificationTarget(resolveNotificationLink(item));
    onClose();
  };

  const unreadCount = items.filter(i => !i.read_at).length;

  // ★ P1 (2026-10-15 Fable 결정 B) — 종은 «현재 워크스페이스 + 플랫폼 공지» 만 보여 준다(Q7). 그런데 화면이 범위를
  //   말하지 않아 «모든 워크스페이스가 다 나온다» 로 읽혔다. 머리에 범위를, 바닥에 다른 워크스페이스의 새 알림 수를 둔다.
  //   전환기 숫자는 계속 없다(2026-09-11 Irene «알림숫자 필요없어»).
  const scopeName = scopeBizId
    ? (user?.workspaces || []).find((w) => Number(w.business_id) === Number(scopeBizId))?.brand_name || null
    : null;
  const headerTitle = scopeBizId
    ? (scopeName ? t('notifications.scopedTitle', { name: scopeName, defaultValue: '{{name}} 알림' }) : t('notifications.title', '알림'))
    : t('notifications.platformTitle', '플랫폼 알림');
  const shownOthers = others.slice(0, OTHERS_MAX);
  const hiddenOthers = others.length - shownOthers.length;
  // 전환하면 알림 전체보기에 착지한다 — 왜 전환했는지가 «알림» 이다(전환기는 /talk). 실패하면 줄 그대로.
  const handleSwitch = async (bizId: number) => {
    if (switchingId) return;
    setSwitchingId(bizId);
    const ok = await switchWorkspace(bizId);
    if (ok) { window.location.href = '/notifications'; return; }
    setSwitchingId(null);
  };

  return (
    <MenuPopover ref={popoverRef} role="menu" aria-label={t('notifications.title', '알림') as string}>
      <Header>
        <HeaderTitle>{headerTitle}</HeaderTitle>
        {unreadCount > 0 && (
          <HeaderAction type="button" onClick={markAllRead}>
            {t('notifications.markAllRead', '모두 읽음')}
          </HeaderAction>
        )}
      </Header>
      <List>
        {loading && items.length === 0 ? (
          <Loading>{t('notifications.loading', '불러오는 중…')}</Loading>
        ) : items.length === 0 ? (
          <Empty>
            <EmptyIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
            </EmptyIcon>
            <EmptyTitle>{t('notifications.emptyTitle', '새 알림이 없어요')}</EmptyTitle>
            <EmptyHint>{t('notifications.emptyHint', '댓글·일정·결제 등 알림이 여기로 모입니다.')}</EmptyHint>
          </Empty>
        ) : (
          items.map(it => (
            <ItemButton key={it.id} type="button" onClick={() => handleClick(it)} $unread={!it.read_at} data-target-missing={it.target_missing ? "1" : undefined}>
              {/* 운영 #287 — 종류 아이콘. 여태 이 목록엔 아이콘이 아예 없어 메일·채팅·업무가 구분되지 않았다. */}
              <ItemIcon aria-hidden="true"><NotificationTypeIcon kind={it.event_kind} size={14} /></ItemIcon>
              <ItemBody>
                <ItemTitle $unread={!it.read_at}>{it.title}</ItemTitle>
                {it.body && <ItemDesc>{it.body.slice(0, 100)}</ItemDesc>}
                <ItemMeta>
                  {formatTimeAgo(it.created_at)}
                  {it.target_missing && <> · {t('notifications.targetMissing', '삭제된 항목이라 열 수 없어요')}</>}
                </ItemMeta>
              </ItemBody>
              {!it.read_at && <UnreadDot />}
            </ItemButton>
          ))
        )}
      </List>
      {shownOthers.length > 0 && (
        <OthersSection data-testid="notif-other-ws">
          {shownOthers.map((o) => (
            <OtherRow key={o.business_id} data-testid={`notif-other-ws-${o.business_id}`}>
              <OtherLabel>
                <Trans t={t} i18nKey="notifications.otherWs" values={{ name: o.name, count: o.unread > 99 ? '99+' : o.unread }}
                  components={{ 1: <b /> }} />
              </OtherLabel>
              <OtherSwitch type="button" disabled={switchingId !== null} onClick={() => handleSwitch(o.business_id)}>
                {t('notifications.switchTo', '전환')}
              </OtherSwitch>
            </OtherRow>
          ))}
          {hiddenOthers > 0 && <OtherMore>{t('notifications.otherWsMore', { n: hiddenOthers, defaultValue: '외 {{n}}곳' })}</OtherMore>}
        </OthersSection>
      )}
      <Footer>
        <FooterLink to="/notifications" newTab onClick={onClose}>
          {t('notifications.viewAll', '전체 알림 보기')} →
        </FooterLink>
      </Footer>
    </MenuPopover>
  );
};

export default NotificationDropdown;
