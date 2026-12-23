// 채팅 입력줄 «+» 메뉴의 항목 — ChatPanel 에서 뗌 (2026-12-23). 순서·조건은 여기 한 곳.
//   맨 위 두 줄(사진 찍기 · 사진·영상 고르기)은 폰·태블릿에만 — 파일 창을 거치지 않고 카메라·보관함을 바로 연다.
//   입력줄에 버튼을 늘리지 않고 여기 항목으로 넣는다(폰 입력칸 폭 — 2026-10-23 기준).
import type { TFunction } from 'i18next';
import type { OverflowItem } from '../../components/Common/OverflowMenu';
import type { ProfileCardRoom } from '../../services/profileCards';
import type { ChatAttachKind } from './ChatAttachEntityModal';
import { canTakePhoto, isTouchAttach } from '../../hooks/useDevicePick';

interface Args {
  t: TFunction<'qtalk'>;
  isClient: boolean;
  /** 워크스페이스와 방이 정해졌다 */
  inRoom: boolean;
  secretRoomOk: boolean;
  isSupportRoom: boolean;
  profileRoom: ProfileCardRoom | null;
  onCamera: () => void; onPhotos: () => void; onFile: () => void;
  onSecret: () => void; onCard: () => void; onProfile: () => void;
  onEntity: (k: ChatAttachKind) => void; onAi: () => void; onMeeting: () => void;
}

export function chatPlusItems(p: Args): OverflowItem[] {
  const { t, inRoom, profileRoom } = p;
  return [
    ...(canTakePhoto() ? [{
      key: 'camera',
      label: t('chat.input.takePhoto', '사진 찍기') as string,
      testId: 'chat-plus-camera',
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" />
        </svg>
      ),
      onClick: p.onCamera,
    }] : []),
    ...(isTouchAttach() ? [{
      key: 'photos',
      label: t('chat.input.choosePhotos', '사진·영상 고르기') as string,
      testId: 'chat-plus-photos',
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" />
        </svg>
      ),
      onClick: p.onPhotos,
    }] : []),
    {
      key: 'file',
      label: t('chat.input.attach', '파일 첨부') as string,
      testId: 'chat-plus-file',
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
        </svg>
      ),
      onClick: p.onFile,
    },
    ...(inRoom && p.secretRoomOk ? [{
      key: 'secret',
      label: t('secret.menu', '비밀값 보내기') as string,
      testId: 'chat-plus-secret',
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
      ),
      onClick: p.onSecret,
    }] : []),
    ...(!p.isClient && inRoom ? [{
      key: 'card',
      label: t('cards:sendCard.button') as string,
      testId: 'chat-send-name-card',
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="2" y="5" width="20" height="14" rx="2" /><circle cx="8" cy="12" r="2.2" /><path d="M13 10h5M13 14h4" />
        </svg>
      ),
      onClick: p.onCard,
    }, {
      key: 'profile',
      // 고객·게스트가 있는 방은 비활성 + 이유(사람 소개는 명함으로 — docs/CHAT_PROFILE_CARDS_DESIGN.md)
      label: (profileRoom && !profileRoom.allowed
        ? t('chat.profile.menuTeamOnly', '고객·멤버 정보 (팀 방에서만)')
        : t('chat.profile.menu', '고객·멤버 정보 보내기')) as string,
      testId: 'chat-plus-profile',
      disabled: !profileRoom || !profileRoom.allowed,
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M19 14.5c1.6.8 2.5 2.6 2.5 5.5" />
        </svg>
      ),
      onClick: p.onProfile,
    }, {
      key: 'task',
      label: t('chat.attach.task', '업무 첨부') as string,
      testId: 'chat-plus-task',
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />
        </svg>
      ),
      onClick: () => p.onEntity('task'),
    }, {
      key: 'event',
      label: t('chat.attach.event', '일정 첨부') as string,
      testId: 'chat-plus-event',
      icon: (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      ),
      onClick: () => p.onEntity('event'),
    }, {
      key: 'ai', label: t('chat.ai.menu', 'AI 로 쓰기') as string, testId: 'chat-plus-ai',
      icon: (<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8 5.8 21.3l2.4-7.4L2 9.4h7.6L12 2z" /></svg>),
      onClick: p.onAi,
    }, ...(p.isSupportRoom ? [] : [{
      key: 'meeting',
      label: t('chat.meeting.menu', '화상 미팅 만들기') as string,
      testId: 'chat-plus-meeting',
      icon: (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="2" y="6" width="14" height="12" rx="2" /><path d="M16 10l6-3v10l-6-3" /></svg>),
      onClick: p.onMeeting,
    }])] : []),
  ];
}
