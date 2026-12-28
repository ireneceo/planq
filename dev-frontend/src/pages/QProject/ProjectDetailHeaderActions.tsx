// 프로젝트 상세 머리 액션 — 즐겨찾기 · 프로젝트 채팅 · 프로젝트 메일 · 외부 열람 링크.
//
// ★ 폰(≤640)은 ⋮ 하나로 접어 머리줄 오른쪽에 둔다 (2026-12-21, Irene «권고대로» 가) · docs/HEADER_FOCUS_DESIGN.md).
//   옛 폰 화면은 진행 흐름 줄 + 이 넷이 머리 아래 자기 줄(PhoneActionRow)을 하나 더 먹어 개요 본문이 225 에서 시작했다.
//   진행 흐름은 개요 탭 본문 맨 위로 옮기고(개요에서 보는 정보), 액션은 ⋮ — 다른 탭에서는 머리 공간이 더 중요하다.
//   폭 판정은 JS 한 곳(호출부 isPhone) — CSS 로 숨기고 ⋮ 에 늘 넣으면 넓은 폭에서 같은 문이 두 곳이 된다.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import StarToggle from '../../components/Common/StarToggle';
import OverflowMenu, { type OverflowItem } from '../../components/Common/OverflowMenu';
import ProjectShareLinkButton from './ProjectShareLinkButton';
import { HeaderActions, HeaderBtn, BtnNone } from './QProjectDetailPage.styles';

type Share = {
  projectId: number;
  projectName: string;
  businessId: number;
  clients: Array<{ id: number; name: string }>;
  overviewThin: boolean;
};

type Props = {
  isPhone: boolean;
  pinned: boolean;
  onTogglePin: (next: boolean) => void;
  chatCount: number;
  /** null = 아직 모름(누를 수 있게 둔다 — 옛 동작) */
  mailCount: number | null;
  /** 업무 메일함은 직원 것 — 고객에게는 단추를 두지 않는다(눌러도 «권한 없음» 이었다) */
  showMail: boolean;
  onOpenChat: () => void;
  onOpenMail: () => void;
  /** 고객(client)에게는 없음 — 고객이 스스로 외부 링크의 문을 열면 안 된다(서버도 403). */
  share: Share | null;
};

export default function ProjectDetailHeaderActions({ isPhone, pinned, onTogglePin, chatCount, mailCount, showMail, onOpenChat, onOpenMail, share }: Props) {
  const { t } = useTranslation('qproject');
  const [shareSignal, setShareSignal] = useState(0);
  const chatNone = chatCount === 0;
  const mailNone = mailCount === 0;

  if (isPhone) {
    const none = t('header.none', '없음') as string;
    const items: OverflowItem[] = [
      { key: 'star', testId: 'project-detail-star-menu', onClick: () => onTogglePin(!pinned),
        label: (pinned ? t('header.starRemove', '즐겨찾기 해제') : t('header.starAdd', '즐겨찾기에 추가')) as string, checked: pinned },
      { key: 'chat', testId: 'project-open-chat-menu', disabled: chatNone, onClick: () => { if (!chatNone) onOpenChat(); },
        label: chatNone ? `${t('header.openChat', '프로젝트 채팅')} · ${none}` : (t('header.openChat', '프로젝트 채팅') as string) },
      ...(showMail ? [{ key: 'mail', testId: 'project-open-mail-menu', disabled: mailNone, onClick: () => { if (!mailNone) onOpenMail(); },
        label: mailNone ? `${t('header.openMail', '프로젝트 메일')} · ${none}` : (t('header.openMail', '프로젝트 메일') as string) }] : []),
      ...(share ? [{ key: 'share', testId: 'project-share-link-menu', onClick: () => setShareSignal((n) => n + 1),
        label: t('share.projectLink', '외부 열람 링크') as string }] : []),
    ];
    return (
      <>
        <OverflowMenu items={items} label={t('header.more', '프로젝트 메뉴') as string} data-testid="project-detail-more" />
        {/* 창은 공유 버튼이 그대로 띄운다 — 아이콘만 그리지 않는다(문은 ⋮ 한 곳) */}
        {share && <ProjectShareLinkButton {...share} hideTrigger openSignal={shareSignal} />}
      </>
    );
  }

  return (
    <HeaderActions>
      {/* 내 즐겨찾기(별) — 목록 카드·Q talk 대화방과 같은 별(공용 StarToggle). 켜면 프로젝트 목록·고르는 칸에서 맨 위. */}
      <StarToggle pinned={pinned} onToggle={onTogglePin}
        data-testid="project-detail-star"
        labelOn={t('star.on', '즐겨찾기') as string} labelOff={t('star.off', '즐겨찾기 해제') as string} />
      {/* 소통 창구로 바로 — 채팅과 메일이 PlanQ 의 두 창구다.
          ★ 없는 곳으로 보내지 않는다 (Irene 2026-08-31 «가기 전부터 프로젝트에서 없다고 알려야지»):
          연결된 것이 0이면 누를 수 없게 하고, 왜 못 누르는지를 그 자리에서 말한다. */}
      <HeaderBtn type="button" disabled={chatNone}
        data-testid="project-open-chat"
        title={(chatNone ? t('header.openChatNone', '연결된 채팅방이 없습니다') : t('header.openChat', '프로젝트 채팅')) as string}
        onClick={() => { if (!chatNone) onOpenChat(); }}>
        {t('header.openChat', '프로젝트 채팅')}
        {chatNone && <BtnNone>{t('header.none', '없음')}</BtnNone>}
      </HeaderBtn>
      {showMail && <HeaderBtn type="button" disabled={mailNone}
        data-testid="project-open-mail"
        title={(mailNone ? t('header.openMailNone', '이 프로젝트에 연결된 메일이 없습니다') : t('header.openMail', '프로젝트 메일')) as string}
        onClick={() => { if (!mailNone) onOpenMail(); }}>
        {t('header.openMail', '프로젝트 메일')}
        {mailNone && <BtnNone>{t('header.none', '없음')}</BtnNone>}
      </HeaderBtn>}
      {/* 외부 열람 링크 (docs/PROJECT_EXTERNAL_VIEW_DESIGN.md) */}
      {share && <ProjectShareLinkButton {...share} />}
    </HeaderActions>
  );
}
