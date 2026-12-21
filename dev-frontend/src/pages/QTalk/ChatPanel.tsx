import { openPopout } from '../../utils/pinHost';
import { withW } from '../../utils/imageWidth';
import { canOpenSeparateWindow } from '../../utils/popout';
import { goMainOr } from '../../components/Common/PopoutBridge';
import { tabStore } from '../../stores/tabStore';
import React, { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import { downloadFromApi } from '../../utils/download';
import { createPortal } from 'react-dom';
import styled from 'styled-components';
import { SharedCard, SharedCardIcon, DocCardBody, DocCardTitle, DocCardLabel, DocCardArrow } from './chatCardShell';
import { renderTextWithLinks as linkify } from '../../utils/linkify';
import SupportTourToggle from './SupportTourToggle';
import SupportAppCard from './SupportAppCard';
import { buildMentionMatcher, renderMentions } from './chatMention';
import { useTranslation } from 'react-i18next';
import { STATUS_COLOR, type StatusCode } from '../../utils/taskLabel';
import { useSearchParams } from 'react-router-dom';
import {
  type MockMessage, type MockProject, type MockConversation, type PostCardMeta,
} from './types';
import { useAuth, apiFetch } from '../../contexts/AuthContext';
import { attendanceOn } from '../../utils/workspaceModules';
import * as qtalkApi from '../../services/qtalk';
import { useMutedConversations, setConversationMutedLocal } from '../../hooks/useMutedConversations';
import { promoteInboxItem, promoteErrorKey } from '../../services/sale';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import LetterAvatar from '../../components/Common/LetterAvatar';
import { placeFloating, anchorStyle } from '../../components/Common/popoverAnchor';
import EmptyState from '../../components/Common/EmptyState';
import DetailFallback from '../../components/Common/DetailFallback';
import PostPreviewModal from '../../components/Docs/PostPreviewModal';
import { openDocWindow } from '../../utils/docWindow';
import SignatureLinkModal from '../../components/QTalk/SignatureLinkModal';
import FilePicker, { type FilePickerResult } from '../../components/Common/FilePicker';
import SendNameCardModal from '../../components/NameCard/SendNameCardModal';
import SendProfileCardModal from './SendProfileCardModal';
import SecretSendModal from './SecretSendModal';
import SecretChip from './SecretChip';
import ProfileCardBubble from './ProfileCardBubble';
import InvoiceRefBubble from './InvoiceRefBubble';
import { getProfileCardRoom, type ProfileCardRoom } from '../../services/profileCards';
import ChatAttachEntityModal, { type ChatAttachKind } from './ChatAttachEntityModal';
import ChatMeetingModal from './ChatMeetingModal';
import ChatAiBar from './ChatAiBar';   // «+» AI 로 쓰기(입력칸 채우기만)
import OverflowMenu, { type OverflowItem } from '../../components/Common/OverflowMenu';
import UserInfoPopover from '../../components/Common/UserInfoPopover';
import ChatPinnedBar, { AnnouncementHead } from './ChatPinnedBar';
import NameCardViewDrawer from '../../components/NameCard/NameCardViewDrawer';
import { fetchWorkspaceFiles, uploadMyFile, isImage as isRenderableImage } from '../../services/files';
import AttachmentPreviewDrawer, { type PreviewAttachment } from '../../components/Common/AttachmentPreviewDrawer';
import { DownloadAllButton, RemovedAttachNote } from '../../components/Common/AttachmentList';
import CueHandoffNote from './CueHandoffNote';
import { mediaTablet } from '../../theme/breakpoints';
import { mapApiError } from '../../utils/apiError';
import { uploadErrorText } from '../../utils/uploadError';
import { useImageLightbox } from '../../components/Common/ImageLightbox';
import { useNavigate } from 'react-router-dom';
import MessageReactions from './MessageReactions';   // #138 이모지 리액션 (메시지에 다는 것)
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import ReactionPickerPopover from './ReactionPickerPopover';   // 반응 고르기 — 도구줄에서 떠 있는 팝오버
import EmojiPickerButton from './EmojiPickerButton';
import { ReplyQuote, ReplyComposerBand, ReplyIcon } from './ReplyQuote';   // 답장(인용)
import { AttachRow, AttachImageBtn, AttachImage, AttachFileLink, AttachIcon, AttachName, AttachSize, AttachDl, AttachAllWrap } from './chatAttachStyles';
import { useAttachRemove, AttachItemWrap, AttachRemoveX, RemoveAllButton } from './ChatAttachRemove';   // 첨부 하나씩·한꺼번에 빼기(2026-12-14)
import { ForwardFlow, ForwardedLabel, ForwardIcon } from './ForwardFlow';   // 다른 방으로 전달(docs/QTALK_FORWARD_DESIGN.md)
import ChatSearchPanel from './ChatSearchPanel';   // 대화 안 찾기   // #380 입력창 이모지 (보내는 것)
import { PanelBackButton, PanelHeaderBar, DetailMetaBar, DetailMetaLeft, DetailMetaRight } from '../../components/Layout/PanelHeader';
import CareChips from './CareChips';
import { CueStatusChip } from './CueReplySetting';
import type { ConvCare } from './careList';
import { openPreviewWindow } from '../../utils/openPreviewWindow';
import { isEnterAction, enterSends, isComposingEvent } from '../../utils/imeKey';
import GuestLinkButton from '../../components/QTalk/GuestLinkButton';
import GuestLinkPrompt from '../../components/QTalk/GuestLinkPrompt';
import { isNativeApp } from '../../services/native';
import CalendarEventBubble from './CalendarEventBubble';
import { useTeamPresence, PRESENCE_DOT } from '../../hooks/useTeamPresence';
import { registerViewing } from '../../services/socket';
import { useTypingSender, useConversationTyping, TypingIndicator } from './ChatTyping';
import { SystemLineRow, UnreadDivider, DateDividerRow, dayKeyOf, dayOffsetOf } from './chatLines';   // 가운데 한 줄들 — 시스템 안내줄·«여기까지 읽음»
import { useSecretSendGuard } from './useSecretSendGuard';
import { useBand2Collapse, Band2ToggleBtn, band2Css } from './ChatBand2Toggle';
import { useMessageCopy, CopyButtonContent, CopyIcon, CopyLiveRegion, copyBtnTone, copyFlashCss } from './messageCopy';   // 밴드2 접기(한 줄)   // 보내기 전 «비밀번호·키처럼 보여요» 안내(막지 않음)

// 운영 #367 — 작성 중 메시지 초안의 저장 키. **사용자별로 갈라야 한다** — 한 브라우저를 둘이
//   나눠 쓰면(공용 PC·로그아웃 후 재로그인) 앞사람이 쓰다 만 글이 뒷사람 입력칸에 그대로 떴다.
const draftKey = (userId: string | number | undefined, convId: number | null | undefined) =>
  `qtalk_draft_${userId || 0}_${convId}`;

// 터치 기기 — 손가락으로 쓰는 기기. 판정은 **한 곳**이다(탭-툴바 · 진입 포커스 · 알림 탭이 같이 쓴다).
//   `(hover: none)` 하나만 보면 헤드리스 데스크탑도 참이 된다(2026-09-11 실측) —
//   거친 포인터까지 같이 본다. 앱 껍데기는 기기와 무관하게 터치다.
const isTouchDevice = () =>
  (typeof window !== 'undefined' && window.matchMedia('(hover: none) and (pointer: coarse)').matches) || isNativeApp();

interface Props {
  project: MockProject | null;
  conversations: MockConversation[];
  messages: Record<number, MockMessage[]>;
  activeConversationId: number | null;
  onSelectConversation: (conversationId: number) => void;
  onOpenExtract: () => void;
  /** 반환이 false 면 전송 실패 — 비웠던 입력·첨부를 되돌린다. void(옛 호출부)는 성공으로 본다. */
  onSendMessage: (body: string, files?: File[], existingFileIds?: number[], existingPostIds?: number[], replyToId?: number) => void | boolean | Promise<void | boolean>;
  onCueDraftSend: (messageId: number, editedBody?: string) => void;
  onCueDraftReject: (messageId: number) => void;
  onToggleAutoExtract: (conversationId: number, enabled: boolean) => void;
  onRenameConversation: (conversationId: number, name: string) => void;
  /** 응대 상태·담당 낙관 갱신·되돌리기(QTalkPage 목록 상태에 합친다) */
  onCareChange?: (conversationId: number, care: ConvCare | null) => void;
  onOpenSettings?: () => void;
  candidatesCount: number;
  extracting?: boolean;
  onFocusCandidates?: () => void; // (legacy — 배너에서 더 이상 사용 안 함, 호출자 호환 유지)
  onOpenNewChat?: () => void;
  /** 대화 목록이 아직 오는 중 — 그동안 «대화를 시작해 보세요» 빈 판을 그리지 않는다(있는 방이 곧 열린다) */
  listLoading?: boolean;
  /** 모바일(<=tablet) 에서 리스트로 돌아가기 */
  onMobileBack?: () => void;
  /** 모바일에서 대화가 선택되지 않은 경우 ChatPanel 을 숨김 */
  mobileHidden?: boolean;
  /** 위로 스크롤 시 과거 메시지 로드 (무한 스크롤 업) */
  onLoadOlder?: () => void;
  onLoadUntilMessage?: (messageId: number) => Promise<boolean>;   // 검색 결과가 아직 안 불러온 옛 메시지일 때
  hasMoreOlder?: boolean;
  loadingOlder?: boolean;
  /** 히스토리 로드가 끝내 실패 — 스켈레톤 대신 오류·다시 시도(0-J) */
  loadFailed?: boolean;
  onRetryLoad?: () => void;
  /** N+93 — 팝아웃/분리 창 embedded 모드.
   *  ★ 2026-09-09 부터 **헤더에는 영향이 없다** — 헤더가 두 밴드 표준으로 통일되어
   *    팝아웃도 같은 구조를 쓴다(모드마다 밴드 수가 다르면 창을 옮길 때 가로 실선이 튄다).
   *    호출부 호환을 위해 prop 은 남긴다. */
  embedded?: boolean;
  /** 팝아웃 창의 핀(항상 위) 버튼. **좁은 폭에서만** 그린다 —
   *  넓은 폭에서는 리스트 헤더(LeftPanel)에 이미 있어 둘로 보인다.
   *  ★ 이게 없으면 520px 팝아웃에서 대화를 열자마자 리스트가 숨어 **핀이 사라진다**
   *    (Fable 검증 중 발견: "창을 1024 넘게 넓혀야 핀이 나온다"). */
  pinSlot?: React.ReactNode;
  /** 값이 바뀔 때마다 최신 메시지로 내리고 바닥에 고정한다 — 알림으로 들어온 진입(같은 대화가 이미 열려 있어도).
   *  QTalkPage 가 주소의 일회용 `jump` 표식을 보고 올린다(utils/notificationLink withJumpToLatest). */
  jumpToLatestSignal?: number;
}

// 채널 표시명 — **가공하지 않는다.**
//
// 옛 동작: 제목이 프로젝트명으로 시작하면 그 prefix 를 떼어 "고객"/"내부" 만 표시했다.
//   자동 생성 제목("{프로젝트명} 내부")의 중복을 줄이려는 의도였는데,
//   **사용자가 직접 입력한 제목도 똑같이 잘라먹었다.**
//   운영 실측 2026-08-21: conv 18 title="K-DINE 고객", project 6 name="K-DINE"
//   → 헤더에 "고객" 만 표시. 사용자 신고: "나는 K-DINE 고객이라고 채팅방 이름 넣었는데".
//   자동 생성분과 사용자 입력분은 문자열로 구분할 수 없다(둘 다 "{프로젝트명} 고객" 형태).
//   중복 표기보다 **이름이 틀리게 나오는 쪽이 훨씬 나쁘다** — 저장된 이름을 그대로 보여준다.
//   (프로젝트는 아래 "소속: {프로젝트명}" 줄에서 따로 링크로 보여준다.)
// 같은 프로젝트의 다른 방 바로가기 — 바로 앞에 «소속: 프로젝트» 가 이미 있으니 방 이름 앞의 프로젝트 이름은 뺀다
//   (2026-12-10 Irene «불필요하게 왜 프로젝트 이름을 다 넣어?» — «성주재단 홈페이지 리뉴얼 · 김은우» → «김은우»).
//   방 이름(DB 제목)은 그대로 둔다 — 목록·알림·검색처럼 프로젝트가 안 보이는 곳에서는 전체 이름이 필요하다.
//   남는 것이 없으면(사용자가 프로젝트 이름 그대로 지은 방) 원래 이름.
function channelLabel(name: string, projectName?: string | null): string {
  const p = (projectName || '').trim();
  // 경계가 있어야 뺀다 — «리뉴얼2차» 처럼 이름이 이어 붙은 방은 그대로.
  if (!p || !name.startsWith(p) || !/^[\s·\-–—/|:]/.test(name.slice(p.length))) return name;
  const rest = name.slice(p.length).replace(/^[\s·\-–—/|:]+/, '').trim();
  return rest || name;
}


// 대화방별 분리 창 — 크기·자리는 utils/pinHost 단일 원천을 쓴다.
//   여기 features 문자열을 따로 적어두던 것이 "팝아웃마다 위치가 제각각" 의 원인이었다
//   (옛 값: 480×760, 위치 지정 없음 → 브라우저가 좌상단에 띄움).
//   여러 대화방을 동시에 빼면 계단식으로 어긋나게 연다(창 이름이 대화방별이라 겹칠 수 있다).
// 대화방별 분리 창 — 자리 규칙은 utils/pinHost.openPopout 단일 진입점.
//   창 이름이 대화방별이라 여러 방을 빼면 계단으로 어긋난다(같은 방 재클릭은 그 창 재사용).
function openConvPopout(convId: number) {
  openPopout('qtalk', { url: `/talk-popout?conv=${convId}`, name: `pq-talk-${convId}` });
}

const ChatPanel: React.FC<Props> = ({
  project, conversations, messages, activeConversationId, onSelectConversation,
  onSendMessage, onCueDraftSend, onCueDraftReject, onRenameConversation, onCareChange, onOpenSettings,
  candidatesCount,
  onOpenNewChat, onMobileBack, mobileHidden = false, pinSlot,
  onLoadOlder, onLoadUntilMessage, hasMoreOlder = false, loadingOlder = false, jumpToLatestSignal = 0, listLoading = false,
  loadFailed = false, onRetryLoad,
}) => {
  const { t } = useTranslation('qtalk');
  const navigate = useNavigate();
  const { t: tErr } = useTranslation('errors');
  const { t: tCommon } = useTranslation('common');   // 업로드 실패 문장(common:upload.err.*)
  const { t: tq } = useTranslation('qtask');   // #206 — 업무 상태 라벨 단일 원천
  const { t: tSale } = useTranslation('qsale');   // #449 — [상담으로 보내기] 실패 사유
  const { user } = useAuth();
  const { t: tAtt } = useTranslation('attendance');
  // #429 — 멤버 이름 옆 오늘 상태 점. 고객이 보는 화면에서는 부르지도 않는다(서버도 403).
  const presence = useTeamPresence(user?.business_role !== 'client' && user?.business_id && attendanceOn(user?.modules) ? Number(user.business_id) : null);   // 근태 꺼짐 = 이름 옆 근무 점 없음
  const { formatTime, tz } = useTimeFormat();
  const isClient = user?.business_role === 'client';

  // 첨부 이미지 라이트박스 — 같은 메시지 안 이미지들이 갤러리로 묶임
  const { open: openImageLightbox, lightbox: imageLightbox } = useImageLightbox();
  // 채팅 첨부 미리보기 — 이미지 외(PDF·텍스트·CSV·마크다운·ZIP)는 공용 드로어로 연다.
  const [previewAttach, setPreviewAttach] = useState<PreviewAttachment | null>(null);

  // Hangouts/Slack 패턴 — 그룹 헤더에서 풍부한 시각 표시
  //   오늘 → 14:18 / 어제 → 어제 14:18 / 7일내 → 월 14:18 / 그 외 → 5/3 14:18
  const formatGroupTime = (iso: string) => {
    // 날 판정은 워크스페이스 tz(시각·날짜 구분선과 같은 기준) — 옛 코드는 기기 tz 라 «오늘» 구분선 아래에 «어제 00:02» 가 섰다.
    const off = iso ? dayOffsetOf(iso, tz) : null;
    if (!off) return '';
    const time = formatTime(iso);
    if (off.diff === 0) return time;
    if (off.diff === 1) return `${t('chat.yesterday', '어제')} ${time}`;
    const wd = new Date(`${off.key}T00:00:00Z`).getUTCDay();
    if (off.diff > 1 && off.diff < 7) {
      const wkKey = ['sun','mon','tue','wed','thu','fri','sat'][wd];
      return `${t(`chat.weekday.${wkKey}`, ['일','월','화','수','목','금','토'][wd])} ${time}`;
    }
    return `${Number(off.key.slice(5, 7))}/${Number(off.key.slice(8, 10))} ${time}`;
  };

  // 두 메시지를 한 그룹으로 묶을지 — 같은 발신자 + 5분 이내
  const GROUP_GAP_MS = 5 * 60 * 1000;
  const isContinuation = (cur: { sender_id: number; created_at: string; system?: unknown }, prev: { sender_id: number; created_at: string; system?: unknown } | undefined) => {
    if (!prev) return false;
    if (cur.system || prev.system) return false;   // 시스템 안내줄 앞뒤는 묶지 않는다(docs/CHAT_JOIN_NOTICE_DESIGN.md §3)
    if (prev.sender_id !== cur.sender_id) return false;
    if (dayKeyOf(cur.created_at, tz) !== dayKeyOf(prev.created_at, tz)) return false;   // 날짜 구분선 아래는 새 묶음
    const cur_t = new Date(cur.created_at).getTime();
    const prev_t = new Date(prev.created_at).getTime();
    if (Number.isNaN(cur_t) || Number.isNaN(prev_t)) return false;
    return (cur_t - prev_t) <= GROUP_GAP_MS;
  };
  // 읽음 표시 종류 — 내가 보낸 메시지만(삭제·Cue 제외). 이웃 메시지와 같은지 비교하려고 문자열로 돌려준다.
  const readMarkOf = (m: MockMessage): string | null => {
    if (m.is_deleted || !user || Number(m.sender_id) !== Number(user.id) || m.sender_role === 'cue') return null;
    if (typeof m.other_count !== 'number' || m.other_count <= 0) return null;
    const read = Math.min(m.read_by_count ?? 0, m.other_count);
    if (m.other_count <= 1) return read >= 1 ? 'read' : 'unread';
    return read >= m.other_count ? 'all' : `n${read}`;
  };
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [previewCard, setPreviewCard] = useState<PostCardMeta | null>(null);
  // 서명 카드 — 링크를 방에 올리지 않고 본인 이메일로 보낸다(설계 §4)
  const [signLinkCard, setSignLinkCard] = useState<import('./types').SignatureCardMeta | null>(null);

  // 메시지 본문 안 URL 자동 링크 — 정규식·앵커는 utils/linkify 단일 원천 (Q Task 댓글과 공유, #270).
  // #68 — @멘션 강조 + 누르면 아바타와 같은 사람 카드 (chatMention.tsx)
  const highlightSeg = (seg: string, keyBase: string): React.ReactNode[] =>
    renderMentions(seg, keyBase, mentionMatcher, t('chat.openUserInfo', '프로필 보기') as string,
      isClient ? null : (userId, anchorEl) => { if (!selectionMode) setUserPopover({ userId, anchorEl }); });

  // 멘션 강조는 이 화면 고유(멤버 이름 집합이 필요)라 세그먼트 렌더러로 주입한다.
  const renderTextWithLinks = (text: string): React.ReactNode[] =>
    linkify(text, { renderSegment: highlightSeg });


  // candidatesCount 가 변할 때마다 dismiss 리셋 (새 후보가 들어왔으니)
  useEffect(() => {
    setBannerDismissed(false);
  }, [candidatesCount]);

  const channels = useMemo(() => {
    // project 가 있으면 = 같은 프로젝트의 모든 채널이 형제 (빠른 전환 후보).
    // project 가 없으면 = 독립 채팅. 다른 독립 대화와 묶이지 않음 — 자기 자신만.
    const base = project
      ? conversations.filter((c) => c.project_id === project.id)
      : (activeConversationId ? conversations.filter((c) => c.id === activeConversationId) : []);
    return base.filter((c) => !isClient || c.channel_type !== 'internal'); // 고객은 internal 숨김
  }, [project, conversations, isClient, activeConversationId]);

  // 독립 대화가 방금 생성됐을 수 있으므로 conversations 전체에서도 한번 더 찾는다 — project 상태 동기화 전에도 렌더 가능.
  const activeConv = channels.find((c) => c.id === activeConversationId)
    || (activeConversationId ? conversations.find((c) => c.id === activeConversationId) : null)
    || channels[0]
    || null;
  const convMessages: MockMessage[] = activeConv ? messages[activeConv.id] || [] : [];
  const band2 = useBand2Collapse([activeConv?.id, channels.length, project?.id, activeConv?.care]);
  // 사이클 N+15-A — 활성 대화 메시지 lazy-load 진행 중 (undefined). 빈 conv (배열은 있되 길이 0) 와 구분.
  const messagesLoading = activeConv ? messages[activeConv.id] === undefined : false;
  // 사이클 N+15-E — 스크롤-바닥 floating 버튼 노출 여부 + 새 메시지 카운트.
  // distance > 240px 일 때 표시 (sticky threshold 와 일치). 새 메시지 +N 뱃지.
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [pendingNewCount, setPendingNewCount] = useState(0);
  // '여기까지 읽음' 구분선 — 대화 진입 시점의 last_read 를 freeze (markRead 로 갱신돼도 고정).
  const [frozenLastRead, setFrozenLastRead] = useState<string | null>(null);
  // 구분선을 그 '앞'에 표시할 메시지 id — 진입 시점 기준 첫 '안 읽은 타인 메시지'.
  const unreadDividerBeforeId = React.useMemo(() => {
    if (!frozenLastRead) return null;
    const lr = new Date(frozenLastRead).getTime();
    if (Number.isNaN(lr)) return null;
    const myId = user?.id;
    const first = convMessages.find((msg) =>
      !msg.system && Number(msg.sender_id) !== Number(myId) && new Date(msg.created_at).getTime() > lr);   // 안내줄은 «안 읽은 글» 이 아니다
    return first ? first.id : null;
  }, [convMessages, frozenLastRead, user?.id]);
  const [input, setInput] = useState('');
  // #68 — @멘션 자동완성. 워크스페이스 멤버(User.name)로 후보 제시 → "@name" 삽입.
  //   백엔드 resolveMentions(mention_parser) 가 본문에서 @name/@username 파싱 → 'mention' 알림.
  const [mentionMembers, setMentionMembers] = useState<Array<{ user_id: number; name: string }>>([]);
  const [mentionActive, setMentionActive] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionStart, setMentionStart] = useState(-1);
  const [mentionIdx, setMentionIdx] = useState(0);
  // textarea ref — 채팅방 진입 시 자동 포커스 + 입력 시 auto-resize (2줄 가려짐 방지)
  const textInputRef = React.useRef<HTMLTextAreaElement | null>(null);

  // #68 — 워크스페이스 멤버 로드. **하이라이트 검증 전용** (지난 메시지의 @이름 강조).
  //   자동완성 후보로는 쓰지 않는다 — 아래 참여자 목록이 후보의 정본이다.
  const mentionBizId = (user as { business_id?: number } | null)?.business_id || null;
  useEffect(() => {
    if (!mentionBizId) return;
    let cancelled = false;
    import('../../services/workspace')
      .then(({ listMembers }) => listMembers(mentionBizId))
      .then((ms) => {
        if (cancelled) return;
        const arr = (ms || [])
          .filter((m) => m.user_id && (m.user?.display_name || m.user?.name) && !m.user?.is_ai)
          // 본문 @멘션은 워크스페이스 표시명으로 들어간다 — 강조 검증도 같은 이름으로.
          .map((m) => ({ user_id: m.user!.id, name: m.user!.display_name || m.user!.name }));
        setMentionMembers(arr);
      })
      .catch(() => { /* best-effort */ });
    return () => { cancelled = true; };
  }, [mentionBizId]);

  // ★ 자동완성 후보 = **이 대화의 참여자** (운영 신고 2026-08-21).
  //   여태 워크스페이스 멤버 전체를 띄웠다. 그래서
  //     · 이 대화에 없는 사람이 후보로 나오고(신고: "넣지도 않은 한수정이 표시돼")
  //     · 정작 참여 중인 **고객은 후보에 없었다** (고객은 BusinessMember 가 아니다).
  //   운영 실측: conv 18 참여자 = irene(owner) · Cue(ai) · Kate(client) 인데
  //             @ 목록은 irene · 한수정 이었다.
  const [mentionParticipants, setMentionParticipants] = useState<Array<{ user_id: number; name: string }>>([]);
  // 참여자가 바뀌면 다시 읽는다 — 방 id 가 그대로라 한 번 읽고 끝내면 나중에 초대한 사람이
  //   새로고침 전까지 @ 후보에 없었다(2026-10-15 신고). 신호: 설정 창(같은 탭) · 서버 소켓(QTalkPage 가 중계) · 탭 복귀.
  const [participantsTick, setParticipantsTick] = useState(0);
  useEffect(() => {
    const onChanged = (e: Event) => {
      const cid = (e as CustomEvent<{ conversation_id?: number }>).detail?.conversation_id;
      if (!cid || cid === activeConversationId) setParticipantsTick((n) => n + 1);
    };
    window.addEventListener('qtalk:participants-changed', onChanged);
    window.addEventListener('socket:reconnected', onChanged);
    return () => {
      window.removeEventListener('qtalk:participants-changed', onChanged);
      window.removeEventListener('socket:reconnected', onChanged);
    };
  }, [activeConversationId]);
  useVisibilityRefresh(useCallback(() => { setParticipantsTick((n) => n + 1); }, []));
  useEffect(() => {
    if (!mentionBizId || !activeConversationId) { setMentionParticipants([]); return; }
    let cancelled = false;
    import('../../services/qtalk')
      .then(({ fetchParticipantPanel }) => fetchParticipantPanel(mentionBizId, activeConversationId))
      .then((panel) => {
        if (cancelled) return;
        const arr = (panel?.participants || [])
          .filter((pt) => pt.user_id && pt.name && !pt.is_ai)   // Cue 는 @ 대상 아님
          .map((pt) => ({ user_id: pt.user_id, name: pt.name }));
        setMentionParticipants(arr);
      })
      .catch(() => { setMentionParticipants([]); });   // 실패 시 후보 없음 — 멤버 전체로 새지 않게
    return () => { cancelled = true; };
  }, [mentionBizId, activeConversationId, participantsTick]);

  // 하이라이트용 이름 set — 참여자 + 워크스페이스 멤버 합집합.
  //   지난 메시지에는 지금 나간 사람의 @이름도 남아 있어서, 참여자만 보면 옛 멘션 강조가 풀린다.
  //   이름 → 사람 번호(누르면 그 사람 카드). 같은 이름이면 이 대화 참여자를 앞세운다.
  const mentionMatcher = useMemo(() => buildMentionMatcher(mentionMembers, mentionParticipants), [mentionMembers, mentionParticipants]);

  // 자동완성 후보 — 현재 query 로 필터. 옛 상한 6 은 20~30명 방에서 «@» 만 치면 앞 6명만 보이고
  //   나머지가 있다는 표시도 없었다(2026-11-12). 목록은 220px 안에서 스크롤하고, 화살표로 고른 줄은 보이게 굴린다.
  const mentionCandidates = useMemo(() => {
    if (!mentionActive) return [];
    const q = mentionQuery.toLowerCase();
    return mentionParticipants
      .filter((m) => !q || m.name.toLowerCase().includes(q))
      .slice(0, 50);
  }, [mentionActive, mentionQuery, mentionParticipants]);
  const mentionListRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = mentionListRef.current?.querySelector('[aria-selected="true"]') as HTMLElement | null;
    el?.scrollIntoView({ block: 'nearest' });
  }, [mentionIdx, mentionCandidates]);

  // 커서 직전 "@토큰" 컨텍스트 감지 — @ 앞이 공백/줄머리이고 토큰에 허용문자만.
  const detectMention = (value: string, caret: number) => {
    const upto = value.slice(0, caret);
    const at = upto.lastIndexOf('@');
    if (at < 0) return null;
    const before = at === 0 ? '' : upto[at - 1];
    if (before && !/\s/.test(before)) return null; // 이메일 등 단어 중간 @ 제외
    const token = upto.slice(at + 1);
    if (!/^[A-Za-z0-9_가-힣.\-]*$/.test(token) || token.length > 30) return null;
    return { start: at, query: token };
  };

  const closeMention = () => { setMentionActive(false); setMentionStart(-1); setMentionQuery(''); setMentionIdx(0); };

  const insertMention = (member: { name: string }) => {
    const el = textInputRef.current;
    const caret = el ? el.selectionStart : input.length;
    const start = mentionStart >= 0 ? mentionStart : input.lastIndexOf('@');
    if (start < 0) { closeMention(); return; }
    const next = `${input.slice(0, start)}@${member.name} ${input.slice(caret)}`;
    setInput(next);
    if (activeConversationId) {
      try { localStorage.setItem(draftKey(user?.id, activeConversationId), next); } catch { /* quota */ }
    }
    closeMention();
    // 삽입 위치 뒤로 커서 이동 + 포커스 유지
    const newCaret = start + member.name.length + 2;
    window.setTimeout(() => {
      const ta = textInputRef.current;
      if (ta) { ta.focus(); try { ta.setSelectionRange(newCaret, newCaret); } catch { /* */ } }
    }, 0);
  };

  // 입력 변경 시 멘션 컨텍스트 재계산
  const refreshMention = (value: string, caret: number) => {
    const d = detectMention(value, caret);
    if (d) { setMentionActive(true); setMentionStart(d.start); setMentionQuery(d.query); setMentionIdx(0); }
    else if (mentionActive) closeMention();
  };
  // N+63 — auto-resize 정합. min-height 46px (CSS) 와 일치하는 floor 보장.
  // 빈 input + 긴 placeholder 시 scrollHeight 가 1줄로 측정되어 textarea 가 1줄 높이로
  // 고정되던 회귀 — Math.max(46, ...) 로 차단. placeholder wrap 도 안에서 다 보임.
  // 운영 #398 — 이 floor 는 **CSS min-height 와 같은 값이어야 한다.**
  //   CSS 만 폰에서 36 으로 낮추고 여기를 46 으로 두면, 자동높이가 인라인 style 로 46 을 다시
  //   써 넣어 CSS 가 무력화된다(실측: 버튼 44 · 입력칸 54 로 여전히 어긋남).
  //   폰에서는 버튼 높이(44) − 세로 padding(8) = 36 에 맞춘다. 2줄부터는 종전대로 자란다.
  const MIN_H_PHONE = 36;
  const MIN_H = 46;
  const MAX_H = 120;
  //   ★ 공식은 한 벌만 둔다 — 아래 리사이즈 경로가 따로 계산하고 있어서, 한쪽만 고치면
  //     회전·키보드 때 옛 값으로 되돌아간다(memory: 같은 값의 공식이 여러 벌이면 이미 갈라져 있다).
  const fitTextarea = React.useCallback(() => {
    const el = textInputRef.current;
    if (!el) return;
    // ★ 2026-09-11 운영 #409 "대화할 때 쳐지는대로 화면스크롤이 안돼" — 목록 위치를 **같이** 잡는다.
    //   높이를 'auto' 로 접었다 펴는 순간 목록이 잠깐 커지며 브라우저가 scrollTop 을 깎고(clamp),
    //   다시 펴지면 깎인 만큼 마지막 메시지가 입력란 뒤로 들어간다. 여러 줄일 때 **한 글자마다** 그랬다.
    //   아래 ResizeObserver 는 scrollHeight 만 비교해서 이 변화(목록 높이만 줄어듦)를 못 봤다.
    //   → 고정 중이면 바닥에, 아니면 보던 위치에 되돌려 놓는다. (ref 는 아래에서 선언 — 호출 시점엔 있다)
    const list = messageListRef.current;
    const prevTop = list ? list.scrollTop : 0;
    const narrow = window.matchMedia('(max-width: 1024px)').matches;
    const floor = narrow ? MIN_H_PHONE : MIN_H;
    // ★ 2026-09-11 — 키보드가 올라온 폰에서 입력란이 **보이는 높이의 28%** 를 넘지 않는다.
    //   고정 120px 이면 가시 높이 337px(키보드 up) 에서 헤더 두 밴드 + 입력줄이 열을 채워
    //   목록이 패딩(32px)만 남고, 넘친 10px 만큼 입력란 아랫단이 키보드 뒤로 들어갔다
    //   (caret 카나리 실측: MAIN scrollHeight 291 > 281, overflow:hidden). 카톡도 몇 줄 뒤엔 안에서 스크롤한다.
    const vvH = window.visualViewport?.height ?? window.innerHeight;
    const cap = narrow ? Math.max(floor, Math.min(MAX_H, Math.floor(vvH * 0.28))) : MAX_H;
    el.style.height = 'auto';
    el.style.height = `${Math.max(floor, Math.min(el.scrollHeight, cap))}px`;
    if (!list) return;
    if (pinBottomRef.current) list.scrollTop = list.scrollHeight;
    else list.scrollTop = prevTop;
  }, []);
  React.useLayoutEffect(() => {
    const el = textInputRef.current;
    if (!el) return;
    const measure = fitTextarea;
    measure();
    const raf = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(raf);
  }, [input, fitTextarea]);
  // 폭 변경(회전·사이드바 토글·키보드 등) 시 재측정
  React.useEffect(() => {
    const measure = fitTextarea;
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, [fitTextarea]);
  // 활성 대화방 변경 시 자동 포커스 — **마우스 기기에서만**. 터치 기기는 키보드를 대신 띄우지 않는다.
  React.useEffect(() => {
    if (!activeConversationId) return;
    const isMobile = typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches;
    // 사이클 N+17 — 모바일 채팅 알림 진입 시: vvh 초기 sync 보장 + 마지막 메시지 즉시 스크롤.
    // 알림 클릭으로 진입 시 첫 layout 에서 vvh 가 setProperty 안 됐을 수 있음 (visualViewport
    // resize 가 아직 fire X). 진입 즉시 강제 setProperty + scrollToBottom 두 번 (다음 paint).
    if (isMobile && typeof window !== 'undefined' && window.visualViewport) {
      const vv = window.visualViewport;
      document.documentElement.style.setProperty('--vvh', `${vv.height}px`);
    }
    // ★ 2026-09-11 Irene: "알람왔을 때 가면 키보드는 열지 말자. 보통 말하려고 할 때 알아서 클릭하지 않아?"
    //   카톡·행아웃도 방에 들어가면 키보드가 닫혀 있다. 여태 판정이 **폭(≤640)** 이라 태블릿은 자동
    //   포커스를 받았고, 폰은 skip 만 할 뿐 **이전 방에서 쥐고 있던 포커스를 놓지 않았다** —
    //   ChatPanel 은 방을 바꿔도 다시 마운트되지 않아 입력란이 그대로 포커스를 들고 있고, 알림으로
    //   다른 방에 들어가도 키보드가 따라 올라왔다. 판정을 기기 성격(터치)으로 바꾸고, 쥔 포커스를 놓는다.
    if (isTouchDevice()) {
      const el = textInputRef.current;
      if (el && document.activeElement === el) el.blur();
      return;
    }
    // N+93 — 채팅방 진입 시 바로 타이핑 가능하게 입력란 자동 포커스 (클릭 불필요).
    //   옛 코드: 80ms 1회 — 메시지 로딩으로 textarea 가 아직 mount 안 됐으면 ref null → no-op (포커스 실패).
    //   새 코드: mount 될 때까지 50ms 간격 재시도(최대 ~600ms) 후 1회 포커스. 사용자가 이미 다른 곳을
    //   의도적으로 focus(메시지 선택/검색 등) 중이면 뺏지 않음(body/null 일 때만 포커스).
    let cancelled = false;
    let attempts = 0;
    const tryFocus = () => {
      if (cancelled) return;
      const el = textInputRef.current;
      if (el) {
        const ae = document.activeElement;
        if (!ae || ae === document.body || ae === el) el.focus();
        return;
      }
      if (attempts++ < 12) window.setTimeout(tryFocus, 50);
    };
    const tm = window.setTimeout(tryFocus, 60);
    return () => { cancelled = true; window.clearTimeout(tm); };
  }, [activeConversationId]);

  // 작성 중 메시지 임시저장 — 대화 전환 시 해당 대화의 draft 복원 (localStorage, 대화별 분리).
  //   다른 대화로 갔다 와도 입력 중이던 내용 유지. 대화 간 입력 누수도 차단(각 대화 자기 draft 만).
  React.useEffect(() => {
    setActiveToolbarMsgId(null); // N+93 — 대화 전환 시 tap-to-reveal 툴바 해제
    if (!activeConversationId) { setInput(''); return; }
    let d = '';
    try { d = localStorage.getItem(draftKey(user?.id, activeConversationId)) || ''; } catch { /* quota/unavailable */ }
    setInput(d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversationId]);
  // «○○님이 입력 중…» — 보내기·받기 모두 ChatTyping 한 곳(왓츠앱처럼, 2026-12-07)
  useTypingSender(activeConversationId, input, textInputRef);
  const typingNames = useConversationTyping(activeConversationId, user?.id ? Number(user.id) : null);

  // 모바일 키보드 가림 fix — 사이클 N+28 (점프 진동 회귀 fix):
  // 옛 코드: scrollIntoView({block:'end', behavior:'smooth'}) 를 visualViewport.resize once + setTimeout 350ms 두 번 호출.
  // 키보드 펼치는 progressive 애니메이션 도중 smooth scroll 이 부모 컨테이너를 흔들어 focus blur → 키보드 내림 → 다시 올라옴 진동.
  // 새 코드: block:'nearest' + behavior:'auto' (instant) — 이미 보이면 안 움직임. textarea 가 안 보일 때만 최소 스크롤. setTimeout fallback 만 유지 (350ms 한 번).
  // vvh CSS sync 가 Container/InputBar 위치를 키보드 위로 정확히 잡으므로 강제 scrollIntoView 는 보조 역할.
  const handleInputFocus = React.useCallback(() => {
    const el = textInputRef.current;
    if (!el) return;
    window.setTimeout(() => {
      const node = textInputRef.current;
      if (!node) return;
      node.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
    }, 350);
  }, []);

  // N+31 — vvh sync 글로벌 이동 (main.tsx). ChatPanel 마운트 race 차단.
  // 옛 cleanup 의 removeProperty('--vvh') 가 다른 페이지/모달 viewport 까지 깨뜨리던 회귀도 같이 정리.
  const [editingDraftId, setEditingDraftId] = useState<number | null>(null);
  const [draftBody, setDraftBody] = useState('');
  // 사이클 N+15-E — 발신자 정보 popover. open 상태 + anchor + userId 저장.
  const [userPopover, setUserPopover] = useState<{ userId: number; anchorEl: HTMLElement } | null>(null);
  const [cardUserId, setCardUserId] = useState<number | null>(null);   // 팝오버 [명함 보기] — 팝오버가 닫혀도 남는 드로어

  // 사이클 N+16-E — 메시지 액션 (수정 / 삭제 / 핀 / 묶음 선택).
  const [editingMsgId, setEditingMsgId] = useState<number | null>(null);
  // 답장(인용) 대상 — 방을 바꾸면 비운다
  const [replyTarget, setReplyTarget] = useState<MockMessage | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);   // 대화 안 찾기 칸
  useEffect(() => { setReplyTarget(null); setSearchOpen(false); }, [activeConversationId]);
  const [editingMsgDraft, setEditingMsgDraft] = useState('');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<Set<number>>(new Set());
  const canForwardHere = !isClient && activeConv?.channel_type !== 'platform';   // 서버: 직원만 · 안내방 제외
  const [forwardIds, setForwardIds] = useState<number[] | null>(null);   // 전달 창(ForwardFlow)에 넘길 메시지 — null 이면 닫힘
  // N+93 — 터치(hover:none) tap-to-reveal: 탭한 메시지만 액션 툴바 노출 (평소엔 0개 → 글 안 가림).
  //   데스크탑은 hover 동작이라 무관(이 state 미사용). 대화 전환·바깥 탭 시 해제.
  const [activeToolbarMsgId, setActiveToolbarMsgId] = useState<number | null>(null);
  // 사이클 N+16-F — 더보기 메뉴는 anchor 함께 저장 → portal 렌더 + fixed 좌표
  const [moreMenu, setMoreMenu] = useState<{ msgId: number; anchorEl: HTMLElement } | null>(null);
  const moreMenuMsgId = moreMenu?.msgId ?? null;
  // 반응 고르기 팝오버 — 도구줄의 😊 에서 연다(메시지 아래 줄에 따로 두지 않는다, ReactionPickerPopover 머리말).
  const [reactionPicker, setReactionPicker] = useState<{ msgId: number; anchorEl: HTMLElement } | null>(null);
  const closeReactionPicker = React.useCallback(() => setReactionPicker(null), []);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [pinnedBarFlashId, setPinnedBarFlashId] = useState<number | null>(null);

  const isOwnerOrAdmin = user?.business_role === 'owner' || actsAsPlatformAdmin(user);
  const canPinMessage = isOwnerOrAdmin; // 프로젝트 owner 도 가능하지만 UI 단순화 (backend 가 검사)

  // 복사 — 눌렀을 때 ✓·«복사됨»·줄 반짝으로 결과를 보인다(messageCopy.tsx · 2026-12-21)
  const msgCopy = useMessageCopy();
  const copyToneOf = (id: number): 'idle' | 'ok' | 'fail' => (msgCopy.state?.msgId === id ? (msgCopy.state.ok ? 'ok' : 'fail') : 'idle');

  const handleEditStart = (m: MockMessage) => {
    setEditingMsgId(m.id);
    setEditingMsgDraft(m.body);
    setMoreMenu(null);
  };
  const handleEditSave = async () => {
    if (!editingMsgId || !businessId || !activeConv) return;
    const next = editingMsgDraft.trim();
    if (!next) return;
    try {
      await qtalkApi.editMessage(Number(businessId), activeConv.id, editingMsgId, next);
      // socket 이 자동 갱신. 옵티미스틱 미적용 (서버 반영 후 시각 즉시)
    } catch { /* 실패시 그대로 유지 */ }
    setEditingMsgId(null);
    setEditingMsgDraft('');
  };
  const handleEditCancel = () => { setEditingMsgId(null); setEditingMsgDraft(''); };

  const handleDelete = async (msgId: number) => {
    if (!businessId || !activeConv) return;
    try {
      await qtalkApi.deleteMessage(Number(businessId), activeConv.id, msgId);
      // socket 이 갱신
    } catch { /* skip */ }
    setConfirmDeleteId(null);
  };

  const handleTogglePinMsg = async (msg: MockMessage) => {
    if (!businessId || !activeConv) return;
    try {
      if (msg.pinned_at) {
        await qtalkApi.unpinMessage(Number(businessId), activeConv.id, msg.id);
      } else {
        await qtalkApi.pinMessage(Number(businessId), activeConv.id, msg.id);
      }
    } catch { /* skip */ }
    setMoreMenu(null);
  };

  const toggleSelected = (id: number) => {
    setSelectedMsgIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const exitSelection = () => { setSelectionMode(false); setSelectedMsgIds(new Set()); };
  const handleBulkCopy = async () => {
    const selected = convMessages
      .filter((m) => selectedMsgIds.has(m.id) && !m.is_deleted)
      .map((m) => `[${m.sender_name} ${formatGroupTime(m.created_at)}] ${m.body || (m.attachments?.length ? t('preview.attachments', { defaultValue: '[첨부 {{count}}개]', count: m.attachments.length }) : '')}`)
      .join('\n');
    await msgCopy.copyMany(selected, selectedMsgIds.size, t('chat.selection.copiedLive', { count: selectedMsgIds.size, defaultValue: '{{count}}개 메시지를 복사했어요' }), t('chat.selection.copyFailed', '복사하지 못했어요'), exitSelection);
  };
  const handleBulkDelete = async () => {
    if (!businessId || !activeConv) return;
    const ids = [...selectedMsgIds];
    for (const id of ids) {
      try { await qtalkApi.deleteMessage(Number(businessId), activeConv.id, id); }
      catch { /* skip */ }
    }
    exitSelection();
    setConfirmDeleteId(null);
  };

  // 핀 메시지 클릭 → 본문으로 스크롤 + 잠시 하이라이트
  const scrollToMessage = (msgId: number) => {
    const el = document.querySelector(`[data-msg-id="${msgId}"]`);
    if (el && el instanceof HTMLElement) {
      pinBottomRef.current = false;   // 옛 메시지로 간 것 — 이미지·번역이 늦게 커져도 바닥으로 끌려가지 않게
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setPinnedBarFlashId(msgId);
      window.setTimeout(() => setPinnedBarFlashId(null), 1800);
    }
  };

  // 검색 결과로 이동 — 아직 안 불러왔으면 부모가 거기까지 불러온 뒤 그린 다음에 굴린다
  const jumpToSearchHit = async (msgId: number) => {
    if (!document.querySelector(`[data-msg-id="${msgId}"]`) && onLoadUntilMessage) {
      pinBottomRef.current = false;
      const ok = await onLoadUntilMessage(msgId).catch(() => false);
      if (!ok) return;
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    }
    scrollToMessage(msgId);
  };

  const pinnedMessages = useMemo(() =>
    convMessages.filter((m) => m.pinned_at && !m.is_deleted).sort((a, b) =>
      (new Date(b.pinned_at || 0).getTime()) - (new Date(a.pinned_at || 0).getTime())
    ),
  [convMessages]);

  // more 메뉴 외부 클릭 + Esc 닫기 (portal 렌더 → anchor + popover 영역 모두 검사)
  React.useEffect(() => {
    if (!moreMenu) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const popover = document.querySelector('[data-more-menu-popover="1"]');
      if (popover?.contains(target)) return;
      if (moreMenu.anchorEl?.contains(target)) return;
      setMoreMenu(null);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMoreMenu(null); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreMenu]);

  // 사이클 N+58 — meta batch fetch 용 businessId. effect 보다 위로 이동 (TS hoisting).
  const businessIdForPrefill = user?.business_id ? Number(user.business_id) : null;

  // PWA Share Target 등에서 ?prefill= 으로 본문 전달받음. 마운트 시 한 번만 적용 + URL 정리.
  // 사이클 N+57 — ?attachFileIds=1,2,3 도 같이 받아 stagedExistingIds 에 prefill.
  // 사이클 N+58 — chip 에 파일 이름·크기 표시 위해 backend batch meta fetch.
  // 사용자가 채팅방 선택 시 input + chip(이름+크기) 자동 노출. send 시 자동 첨부.
  const [searchParams, setSearchParams] = useSearchParams();
  const prefillAppliedRef = useRef(false);
  // 공유로 담겨 온 내용이 입력칸에 있다는 표시 — 보내기는 사람이 누른다. 안내가 목록 맨 아래 회색 한 줄이라
  //   «보냈다» 고 믿고 닫았다(2026-10-16 Fable UX). 보내거나 비우면 사라진다.
  const [sharedStaged, setSharedStaged] = useState(false);
  const sharedStagedRef = useRef(false);
  sharedStagedRef.current = sharedStaged;
  useEffect(() => {
    if (prefillAppliedRef.current) return;
    const prefill = searchParams.get('prefill');
    const attachFileIds = searchParams.get('attachFileIds');
    if (prefill || attachFileIds) {
      if (prefill) {
        setInput((prev) => prev || decodeURIComponent(prefill));
      }
      if (attachFileIds && businessIdForPrefill) {
        const ids = attachFileIds.split(',').map(s => Number(s)).filter(n => Number.isFinite(n) && n > 0);
        if (ids.length > 0) {
          addStagedInOrder(ids, ++uploadSeqRef.current);
          // 사이클 N+58 — batch meta fetch (이름·크기) — chip 에 "#id" 대신 실제 메타 노출
          import('../../contexts/AuthContext').then(({ apiFetch }) => {
            apiFetch(`/api/files/${businessIdForPrefill}?ids=${ids.join(',')}&limit=${ids.length}`)
              .then(r => r.json())
              .then(j => {
                if (!j.success || !Array.isArray(j.data)) return;
                const metaUpdate: Record<number, { name: string; size: number }> = {};
                for (const f of j.data) {
                  if (f && f.id) metaUpdate[Number(f.id)] = { name: String(f.file_name || `#${f.id}`), size: Number(f.file_size || 0) };
                }
                if (Object.keys(metaUpdate).length > 0) {
                  setStagedExistingMeta(prev => ({ ...prev, ...metaUpdate }));
                }
              })
              .catch(() => { /* meta fetch 실패해도 chip 은 #id fallback 으로 정상 */ });
          });
        }
      }
      const next = new URLSearchParams(searchParams);
      next.delete('prefill');
      next.delete('attachFileIds');
      setSearchParams(next, { replace: true });
      prefillAppliedRef.current = true;
      setSharedStaged(true);
    }
  }, [searchParams, setSearchParams, businessIdForPrefill]);

  // 채팅방 이름 인라인 편집
  const [editingName, setEditingName] = useState(false);
  // PlanQ 안내방(channel_type 'platform') — 이름 고정·설정 없음·[PlanQ 팀에게 묻기]. 방을 바꾸면 버튼을 되돌린다.
  const isSupportRoom = activeConv?.channel_type === 'platform';
  const [humanAsked, setHumanAsked] = useState(false);
  const [nameDraft, setNameDraft] = useState(activeConv?.name || '');
  React.useEffect(() => {
    setNameDraft(activeConv?.name || '');
    setEditingName(false);
    setEditingDraftId(null);
  }, [activeConv?.id]);
  const commitNameEdit = () => {
    const next = nameDraft.trim();
    setEditingName(false);
    if (activeConv && next && next !== activeConv.name) {
      onRenameConversation(activeConv.id, next);
    } else {
      setNameDraft(activeConv?.name || '');
    }
  };

  // 업로드 진행 중 상태 — 픽 즉시 업로드 → 완료 시 stagedExistingIds 로 이동
  const [uploadingFiles, setUploadingFiles] = useState<Array<{ tempId: string; name: string; size: number; error?: string }>>([]);
  const [stagedExistingIds, setStagedExistingIds] = useState<number[]>([]);
  const [stagedExistingMeta, setStagedExistingMeta] = useState<Record<number, { name: string; size: number }>>({});
  // ★ 2026-11-06 고객(client)은 워크스페이스 파일함(`POST /api/files/:biz`)에 올릴 수 없다(서버 403 «Use chat attachments instead»).
  //   그래서 고객이 고른 파일은 **보낼 때까지 화면에만** 들고 있다가, 메시지를 만든 뒤 메시지 첨부 라우트
  //   (`/api/message-attachments/:conv/:msg` — 대화방 접근·용량 집계·고객 소켓 술어가 이미 있다)로 고른 순서대로 올린다.
  const [stagedRawFiles, setStagedRawFiles] = useState<Array<{ key: string; file: File }>>([]);
  const [stagedPostIds, setStagedPostIds] = useState<number[]>([]);
  const [stagedPostMeta, setStagedPostMeta] = useState<Record<number, { title: string }>>({});
  const [filePickerOpen, setFilePickerOpen] = useState(false);
  const [nameCardOpen, setNameCardOpen] = useState(false);
  // 고객·멤버 정보 카드 — 팀 방에서만(서버 판정 한 곳). 방이 바뀌면 다시 묻는다.
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileRoom, setProfileRoom] = useState<ProfileCardRoom | null>(null);
  const [addKind, setAddKind] = useState<ChatAttachKind | null>(null);   // «+» 업무·일정 첨부(이미 있는 것을 골라 카드로)
  const [meetingOpen, setMeetingOpen] = useState(false);   // «+» 화상 미팅 만들기(ChatMeetingModal)
  const [aiConvId, setAiConvId] = useState<number | null>(null);   // «+» AI 로 쓰기 — 연 방에서만 보인다(방을 바꾸면 닫힌 셈)
  // 입력칸 + 그 방 임시저장(비면 삭제)을 한 번에 — 타이핑·이모지·AI 채우기가 같은 draft 계약을 쓴다.
  const putInput = (v: string) => {
    setInput(v);
    if (activeConversationId) {
      try { if (v) localStorage.setItem(draftKey(user?.id, activeConversationId), v); else localStorage.removeItem(draftKey(user?.id, activeConversationId)); } catch { /* quota */ }
    }
  };
  const [dragOver, setDragOver] = useState(false);
  // 드래그 enter/leave 깊이 카운터 — 자식 요소 경계마다 leave 가 fire 돼도 0 일 때만 해제.
  const dragDepthRef = useRef(0);
  // 드래그가 창 밖으로 빠지거나 다른 곳에 드롭돼 onDragLeave/onDrop 이 누락돼도 오버레이 강제 해제.
  useEffect(() => {
    const clear = () => { dragDepthRef.current = 0; setDragOver(false); };
    window.addEventListener('drop', clear);
    window.addEventListener('dragend', clear);
    return () => {
      window.removeEventListener('drop', clear);
      window.removeEventListener('dragend', clear);
    };
  }, []);
  // FilePicker 의 businessId — useAuth() 의 user.business_id 사용 (MockProject 에는 business_id 없음)
  const businessId = user?.business_id ? Number(user.business_id) : null;
  // 첨부 하나씩·한꺼번에 빼기(2026-12-14) — 확인창·호출은 ChatAttachRemove 한 곳
  const attachRemove = useAttachRemove(businessId ? Number(businessId) : null, activeConv?.id ?? null);
  // 고객·멤버 정보 카드 «+» 항목 — 이 방에 보낼 수 있나(서버 판정 한 곳). 방이 바뀌면 다시 묻는다.
  useEffect(() => {
    setProfileRoom(null);
    if (isClient || !businessId || !activeConversationId) return undefined;
    let alive = true;
    getProfileCardRoom(Number(businessId), Number(activeConversationId))
      .then((r) => { if (alive) setProfileRoom(r); })
      .catch(() => { if (alive) setProfileRoom({ allowed: false, reason: 'load_failed', can_send_client: false }); });
    return () => { alive = false; };
  }, [isClient, businessId, activeConversationId]);
  // 대화방 알림 끄기(나만) — docs/QTALK_MUTE_DESIGN.md. 끈 방 묶음은 한 벌(useMutedConversations) — 토스트·사이드바 숫자와 같은 값.
  const { isMuted } = useMutedConversations();
  const [muteNotice, setMuteNotice] = useState<{ kind: 'hint' | 'error'; text: string } | null>(null);
  const muteNoticeTimer = useRef<number | null>(null);
  const showMuteNotice = (n: { kind: 'hint' | 'error'; text: string }) => {
    setMuteNotice(n);
    if (muteNoticeTimer.current) window.clearTimeout(muteNoticeTimer.current);
    muteNoticeTimer.current = window.setTimeout(() => setMuteNotice(null), 5000);
  };
  useEffect(() => () => { if (muteNoticeTimer.current) window.clearTimeout(muteNoticeTimer.current); }, []);
  useEffect(() => { setMuteNotice(null); }, [activeConversationId]);
  const toggleMute = async (convId: number) => {
    if (!businessId) return;
    const next = !isMuted(convId);
    setConversationMutedLocal(convId, next);   // 바로 바뀐다 — 실패하면 되돌린다
    const res = await qtalkApi.setConversationMuted(businessId, convId, next).catch(() => null);
    if (!res) {
      setConversationMutedLocal(convId, !next);
      showMuteNotice({ kind: 'error', text: t('mute.failed', '알림 설정을 바꾸지 못했어요. 다시 시도해 주세요') as string });
      return;
    }
    if (next) showMuteNotice({ kind: 'hint', text: t('mute.hint', '나를 @부른 메시지는 계속 알려 드려요') as string });
    else setMuteNotice(null);
  };
  useEffect(() => {
    setHumanAsked(false);
    if (!isSupportRoom || !businessId) return;
    // 이미 PlanQ 팀에 요청 중이면 버튼을 «알렸어요» 로(새로고침 뒤에도 — Fable 비차단 지적)
    let alive = true;
    apiFetch(`/api/support-room?business_id=${businessId}`).then((r) => r.json()).then((j) => { if (alive && j?.success && j.data?.human_requested) setHumanAsked(true); }).catch(() => {});
    return () => { alive = false; };
  }, [activeConv?.id, isSupportRoom, businessId]);

  // ★ 2026-09-16 (Irene: *"채팅 메시지에서 … 상담리스트로 보내기 기능이 있어야 할 것 같아. 그치?"*)
  //   Q sale 상담은 기계 기준(외부 발화 있음 · 고객 미등록)으로 모으는데, 그 기준이 놓치는 방이 있다.
  //   사람이 그 자리에서 올린다 — **근거가 된 메시지 id 도 함께** 남긴다(왜 올렸는지가 원장에 남는다).
  //   ★ 서버와 **같은 술어**로 막는다: 고객 대화방이고 아직 고객으로 등록되지 않은 방만
  //     (팀 대화방을 올리면 상담 목록의 "누구" 가 우리 멤버가 되어 목록의 뜻이 무너진다).
  const canPromoteConv = !!activeConv && activeConv.channel_type === 'customer'
    && !activeConv.client && !isClient && !!businessId;
  const [promotedMsgId, setPromotedMsgId] = useState<number | null>(null);
  // #449 D1 — 실패 사유를 그 메시지 아래에 한 줄로(조용히 삼키면 «눌렀는데 아무 일도 없다»).
  const [promoteErr, setPromoteErr] = useState<{ id: number; key: string } | null>(null);
  const handlePromoteToSale = useCallback(async (messageId: number) => {
    if (!canPromoteConv || !activeConv || !businessId) return;
    setPromoteErr(null);
    try {
      await promoteInboxItem(Number(businessId), 'conversation', Number(activeConv.id), messageId);
      setPromotedMsgId(messageId);
      window.setTimeout(() => setPromotedMsgId((v) => (v === messageId ? null : v)), 2500);
      window.dispatchEvent(new CustomEvent('inbox:refresh'));
    } catch (e) {
      setPromoteErr({ id: messageId, key: promoteErrorKey(e) });
      window.setTimeout(() => setPromoteErr((v) => (v && v.id === messageId ? null : v)), 6000);
    }
  }, [canPromoteConv, activeConv, businessId]);


  // 한 개 파일을 즉시 워크스페이스에 업로드 → fileId 받아서 stagedExistingIds 에 추가.
  // 진행 중엔 uploadingFiles 에 임시 chip 으로 노출 (이름 + 크기 + 스피너).
  // **Drive 라우팅:** 활성 대화/프로젝트 컨텍스트를 함께 보내 워크스페이스가 Drive 연동되어 있으면
  // 자동으로 Drive 의 Conversations/프로젝트 폴더로 업로드 (자체 스토리지 쿼터·사이즈 한도 우회).
  // ★ 2026-11-06 «3개 넣었는데 1개 · 넣지 않은 그림이 붙음» (정찰 qmw4pptbb B·D)
  //   ① 순서 — 동시 업로드는 끝나는 순서가 제각각이다. 고른 순번(seq)을 잡아 두고 staged 를 그 순번으로 정렬한다.
  //   ② 취소 — [×]·방 전환으로 뺀 업로드는 «죽은 것» 으로 표시하고, 늦게 끝나도 staged 에 넣지 않는다
  //      (옛: 칩만 지우고 업로드는 계속 → 끝나면 다음 메시지·다른 방에 붙었다).
  const uploadSeqRef = useRef(0);
  const stagedSeqRef = useRef<Record<number, number>>({});
  const uploadCtlRef = useRef<Map<string, AbortController>>(new Map());
  const addStagedInOrder = (ids: number[], seq: number) => {
    for (const id of ids) if (stagedSeqRef.current[id] === undefined) stagedSeqRef.current[id] = seq;
    setStagedExistingIds(prev => {
      const add = ids.filter(id => !prev.includes(id));
      if (add.length === 0) return prev;
      const seqOf = (id: number) => stagedSeqRef.current[id] ?? Number.MAX_SAFE_INTEGER;
      return [...prev, ...add].sort((a, b) => seqOf(a) - seqOf(b));
    });
  };
  const uploadOne = async (file: File, name?: string) => {
    if (isClient) {
      const f = name && name !== file.name ? new File([file], name, { type: file.type, lastModified: file.lastModified }) : file;
      setStagedRawFiles(prev => [...prev, { key: `raw-${Date.now()}-${Math.random().toString(36).slice(2)}`, file: f }]);
      return;
    }
    if (!businessId) return;
    const tempId = `up-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const seq = ++uploadSeqRef.current;
    const convAtStart = activeConversationId;
    const ctl = new AbortController();
    uploadCtlRef.current.set(tempId, ctl);
    const sendFile = name && name !== file.name ? new File([file], name, { type: file.type, lastModified: file.lastModified }) : file;
    // 이 업로드가 아직 «살아 있는가» — [×] 로 빼지 않았고, 시작한 방을 그대로 보고 있다
    const alive = () => uploadCtlRef.current.get(tempId) === ctl && !ctl.signal.aborted && activeConvRef.current === convAtStart;
    setUploadingFiles(prev => [...prev, { tempId, name: sendFile.name, size: sendFile.size }]);
    try {
      const r = await uploadMyFile(businessId, sendFile, {
        conversationId: activeConv?.id ?? null,
        projectId: project?.id ?? null,
        // ★ 요청 자체는 끊지 않는다 — 끊으면 서버(multer)가 쓰던 조각 파일을 디스크에 남긴다(Fable 11-06 실측 11MB 고아).
        //   대신 끝나도 alive() 가 거짓이라 첨부에 넣지 않는다.
      });
      if (!alive()) return;
      if (!r.success || !r.file) {
        // 사유 코드(file_size_exceeded·needs_drive_for_large_file …)를 그대로 그리면 사람이 못 읽는다 —
        //   폰 영상이 플랜 한도를 넘어 «needs_drive_for_large_file» 만 보이던 것(2026-11-10). 다른 첨부 화면과 같은 문장 함수.
        const msg = r.message ? uploadErrorText(r.message, tCommon, r.limitBytes) : t('chat.upload.failed', '업로드 실패') as string;
        setUploadingFiles(prev => prev.map(x => x.tempId === tempId ? { ...x, error: msg } : x));
        return;
      }
      const fid = Number(String(r.file.id).replace(/^direct-/, ''));
      if (fid) {
        addStagedInOrder([fid], seq);
        setStagedExistingMeta(prev => ({ ...prev, [fid]: { name: sendFile.name, size: sendFile.size } }));
      }
      setUploadingFiles(prev => prev.filter(x => x.tempId !== tempId));
    } catch (e) {
      if (!alive()) return;
      setUploadingFiles(prev => prev.map(x => x.tempId === tempId ? { ...x, error: mapApiError(e, tErr) } : x));
    } finally {
      if (uploadCtlRef.current.get(tempId) === ctl) uploadCtlRef.current.delete(tempId);
    }
  };

  // 여러 파일 동시 업로드 (Promise.allSettled — 일부 실패해도 나머지 진행). 순서는 addStagedInOrder 가 지킨다.
  //   붙여넣기는 이름이 다 «image.png» 라 칩·확대 보기에서 구별이 안 됐다 → pasted 면 시각+순번 이름.
  const uploadMany = async (files: File[], opts?: { pasted?: boolean }) => {
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    await Promise.allSettled(files.map((f, i) => {
      if (!opts?.pasted) return uploadOne(f);
      const ext = (f.name.match(/\.[A-Za-z0-9]{1,6}$/)?.[0]) || (f.type.startsWith('image/') ? `.${f.type.slice(6).replace('jpeg', 'jpg').replace(/\+.*$/, '')}` : '');
      return uploadOne(f, `pasted-${stamp}${files.length > 1 ? `-${i + 1}` : ''}${ext}`);
    }));
  };
  // 방을 옮기면 고르던·올리던 첨부를 버린다(옛: A 방에서 고른 그림이 B 방 입력칸에 남아 B 방으로 갔다).
  //   글 초안은 방별로 남지만 첨부는 그 방 폴더에 올라간 것이라 다른 방으로 옮길 수 없다.
  const prevConvForStageRef = useRef(activeConversationId);
  useEffect(() => {
    if (prevConvForStageRef.current === activeConversationId) return;
    prevConvForStageRef.current = activeConversationId;
    for (const c of uploadCtlRef.current.values()) c.abort();
    uploadCtlRef.current.clear();
    setUploadingFiles([]);
    setStagedRawFiles([]);
    // 공유로 담겨 온 파일은 방을 고르기 전에 담긴 것이다(방을 골라야 보낸다) — 그건 버리지 않는다.
    if (sharedStagedRef.current) return;
    stagedSeqRef.current = {};
    setStagedExistingIds([]);
    setStagedExistingMeta({});
    setStagedPostIds([]);
    setStagedPostMeta({});
  }, [activeConversationId]);

  useEffect(() => {
    if (sharedStaged && !input.trim() && stagedExistingIds.length === 0) setSharedStaged(false);
  }, [sharedStaged, input, stagedExistingIds.length]);
  // 비밀값으로 보내기 창(docs/CHAT_SECRET_MESSAGE_DESIGN.md) — 안내창에서 넘어오면 그 글로 설명·값을 미리 나눈다.
  const [secretSend, setSecretSend] = useState<{ text: string } | null>(null);
  const secretRoomOk = !!activeConv && activeConv.channel_type !== 'platform';
  const openSecretFromInput = (text: string) => {
    // 원문 초안을 바로 지운다 — 비밀이 입력칸·초안 저장(localStorage)에 남지 않게(Fable FIX 10)
    putInput('');   // 입력칸 + 그 방 초안을 같이 비운다
    setSecretSend({ text });
  };
  const secretGuard = useSecretSendGuard(!isClient, secretRoomOk ? openSecretFromInput : undefined);
  // 비밀처럼 보이면 한 번 알리고 «비밀값으로 보내기»·«그대로 보내기» 를 준다(설계 PLATFORM_SECURITY_DESIGN §5 ①②)
  const handleSend = () => { if (secretGuard.check(input, sendNow)) sendNow(); };
  const sendNow = () => {
    setSharedStaged(false);
    const hasFiles = stagedExistingIds.length > 0 || stagedRawFiles.length > 0;
    const hasPosts = stagedPostIds.length > 0;
    const hasUploading = uploadingFiles.some(x => !x.error);
    if (hasUploading) return; // 업로드 진행 중엔 전송 X (UI 도 disabled)
    if (!input.trim() && !hasFiles && !hasPosts) return;
    // ★ 2026-10-08 0-J — 응답 전에 입력을 비우는 것은 그대로 두되(즉시 반응), **실패하면 되돌린다.**
    //   옛: 실패해도 비운 채라 쓴 글이 사라졌다. 되돌릴 때 그 사이 새로 쓴 글이 있으면 덮지 않는다.
    const sent = {
      convId: activeConversationId, text: input,
      fileIds: stagedExistingIds, fileMeta: stagedExistingMeta, rawFiles: stagedRawFiles, postIds: stagedPostIds, postMeta: stagedPostMeta,
      reply: replyTarget,
    };
    Promise.resolve(onSendMessage(
      input,
      // 멤버는 고르는 즉시 파일함에 올려 existingIds 로 보낸다. 고객만 raw File(메시지 생성 뒤 메시지 첨부로 업로드).
      stagedRawFiles.length > 0 ? stagedRawFiles.map((x) => x.file) : undefined,
      stagedExistingIds.length > 0 ? stagedExistingIds : undefined,
      stagedPostIds.length > 0 ? stagedPostIds : undefined,
      replyTarget ? replyTarget.id : undefined,
    )).then((ok) => {
      if (ok !== false) return;
      if (activeConvRef.current !== sent.convId) {
        // 다른 방으로 옮겼으면 그 방의 초안으로만 남긴다(지금 화면의 입력을 건드리지 않는다)
        if (sent.convId && sent.text.trim()) { try { localStorage.setItem(draftKey(user?.id, sent.convId), sent.text); } catch { /* */ } }
        return;
      }
      setInput((cur) => (cur.trim() ? cur : sent.text));
      if (sent.convId && sent.text.trim()) { try { localStorage.setItem(draftKey(user?.id, sent.convId), sent.text); } catch { /* */ } }
      setStagedExistingIds((cur) => (cur.length ? cur : sent.fileIds));
      setStagedExistingMeta((cur) => (Object.keys(cur).length ? cur : sent.fileMeta));
      setStagedRawFiles((cur) => (cur.length ? cur : sent.rawFiles));
      setStagedPostIds((cur) => (cur.length ? cur : sent.postIds));
      setStagedPostMeta((cur) => (Object.keys(cur).length ? cur : sent.postMeta));
      setReplyTarget((cur) => cur || sent.reply);
    }).catch(() => { /* onSendMessage 가 자기 실패를 알린다 */ });
    setInput('');
    setReplyTarget(null);
    // 전송 → 해당 대화 draft 제거 (실패하면 위에서 입력을 되돌리고, 입력 변화가 draft 를 다시 쓴다)
    if (activeConversationId) { try { localStorage.removeItem(draftKey(user?.id, activeConversationId)); } catch { /* */ } }
    setStagedExistingIds([]);
    setStagedExistingMeta({});
    setStagedRawFiles([]);
    setStagedPostIds([]);
    setStagedPostMeta({});
    stagedSeqRef.current = {};
    // 실패한 칩은 남긴다 — 지우면 «3장 골랐는데 2장만 갔다» 를 사람이 알 길이 없다(정찰 D). [×] 로 직접 뺀다.
    setUploadingFiles(prev => prev.filter(x => !!x.error));
    pinBottomRef.current = true;   // 내가 보냈으면 언제나 바닥 (고정이 풀려 있었어도 다시 고정)
    scrollToBottom();
    // 사이클 N+15-B + N+17 — 전송 후 키보드 유지 (Hangouts/iMessage 패턴).
    // iOS Safari 는 value reset + reflow 만으로 dismiss 하는 케이스가 있어 명시적 focus 재호출.
    // N+17 추가: textarea height 가 1줄로 줄면서 InputBar 위치 변경 → viewport 재계산 후
    // 한 번 더 scrollToBottom 으로 마지막 메시지 시야 보장 (키보드 유지 + 입력란 바로 위 정확 위치).
    requestAnimationFrame(() => {
      const el = textInputRef.current;
      if (el && document.activeElement !== el) el.focus({ preventScroll: true });
      // textarea 1줄 reset 후 layout 안정화 + 마지막 메시지 가시 보장
      window.setTimeout(() => scrollToBottom(false), 50);
    });
  };
  const handleFilePicked = async (result: FilePickerResult) => {
    if (result.uploaded && result.uploaded.length > 0) {
      uploadMany(result.uploaded);
    }
    if (result.existingFileIds && result.existingFileIds.length > 0 && businessId) {
      addStagedInOrder(result.existingFileIds, ++uploadSeqRef.current);
      // 메타 fetch (이름·크기 표시)
      try {
        const all = await fetchWorkspaceFiles(Number(businessId));
        setStagedExistingMeta(prev => {
          const next = { ...prev };
          for (const id of result.existingFileIds!) {
            const f = all.find(x => x.id === `direct-${id}`);
            if (f) next[id] = { name: f.file_name, size: f.file_size };
          }
          return next;
        });
      } catch { /* skip */ }
    }
    if (result.existingPostIds && result.existingPostIds.length > 0 && businessId) {
      setStagedPostIds(prev => [...new Set([...prev, ...result.existingPostIds!])]);
      // 메타 fetch (post title)
      try {
        const { fetchPosts } = await import('../../services/posts');
        const ps = await fetchPosts(Number(businessId), {});
        setStagedPostMeta(prev => {
          const next = { ...prev };
          for (const id of result.existingPostIds!) {
            const p = ps.find(x => x.id === id);
            if (p) next[id] = { title: p.title };
          }
          return next;
        });
      } catch { /* skip */ }
    }
  };
  const removeUploading = (tempId: string) => {
    uploadCtlRef.current.get(tempId)?.abort();
    uploadCtlRef.current.delete(tempId);
    setUploadingFiles(prev => prev.filter(x => x.tempId !== tempId));
  };
  const removeExisting = (id: number) => {
    setStagedExistingIds(prev => prev.filter(x => x !== id));
    setStagedExistingMeta(prev => { const next = { ...prev }; delete next[id]; return next; });
  };
  const removeRaw = (key: string) => setStagedRawFiles(prev => prev.filter(x => x.key !== key));
  const removePost = (id: number) => {
    setStagedPostIds(prev => prev.filter(x => x !== id));
    setStagedPostMeta(prev => { const next = { ...prev }; delete next[id]; return next; });
  };

  // 비이미지 첨부 다운로드 — Authorization 헤더 동반 fetch + blob 트리거
  // (img 와 달리 클릭 다운로드는 직접 JS 로 받아야 401 안 남)
  //   ★ 2026-10-04 — 받는 일은 다운로드 매니저 한 곳(downloadFromApi): 우측 하단 트레이에 %·MB·[취소]·실패 문구.
  //     여태 console 로만 실패를 삼켜 큰 파일은 «눌러도 안 된다» 로 보였다.
  const downloadAttachment = async (attId: number, filename: string) => {
    try {
      await downloadFromApi(`/api/message-attachments/${attId}/download`, filename);
    } catch (e) {
      console.warn('[downloadAttachment]', e);   // 사용자에게는 트레이가 말한다
    }
  };

  // 메시지 리스트 스크롤 컨테이너 + 위치 영속
  const messageListRef = React.useRef<HTMLDivElement | null>(null);
  // 도구줄을 마지막으로 띄운 메시지 — 스크롤하면 세로 자리를 다시 잰다(placeMsgToolbar)
  const tbItemRef = React.useRef<HTMLElement | null>(null);
  // 과거 메시지 prepend 시 스크롤 위치 보존용 — 로드 직전 scrollHeight/scrollTop 기록.
  const prependPendingRef = React.useRef<{ h: number; t: number } | null>(null);
  // 과거 로드 직후 ResizeObserver/MutationObserver 가 바닥으로 끌어내리는 경합 차단 (타임스탬프 가드).
  const lastPrependAtRef = React.useRef(0);
  // 메시지 리스트 끝의 sentinel. ★ 2026-09-11 부터 **스크롤에는 쓰지 않는다** — scrollIntoView 가
  //   조상 스크롤러까지 굴려 모바일에서 튀었다(scrollToBottom 주석). 목록 끝 표식으로만 남긴다.
  const messagesEndRef = React.useRef<HTMLDivElement | null>(null);
  // 이 방을 «보고 있다» 고 서버에 알린다 — 같은 사람의 다른 기기(폰)로 가는 채팅 푸시를 생략하는 근거(services/presence).
  //   보임 판정은 목록 상자 기준: keep-alive 로 숨은 탭·모바일에서 목록으로 물러난 상태는 보고 있지 않은 것이다.
  React.useEffect(() => {
    const convId = activeConv?.id;
    if (!convId || mobileHidden) return;
    return registerViewing(convId, () => {
      const el = messageListRef.current;
      if (!el || !el.isConnected) return false;
      const cv = (el as HTMLElement & { checkVisibility?: (o?: object) => boolean }).checkVisibility;
      return cv ? cv.call(el, { visibilityProperty: true }) : el.getClientRects().length > 0;
    });
  }, [activeConv?.id, mobileHidden]);
  // 대화방 입력줄이 떠 있다고 body 에 알린다 — 고객·게스트용 Q helper 둥근 버튼(CueHelpDrawer)이 폰·태블릿에서
  //   보내기 버튼 위에 겹쳤다(2026-11-03 첫 길 점검 · Fable). 직원용 도크(RightDock)는 주소(?conv)로 같은 일을 이미 한다.
  React.useEffect(() => {
    if (!activeConv?.id || mobileHidden) return;
    document.body.dataset.chatComposerOpen = '1';
    return () => { delete document.body.dataset.chatComposerOpen; };
  }, [activeConv?.id, mobileHidden]);

  const scrollKey = (convId: number | null | undefined) => convId ? `qtalk_scroll_${convId}` : null;

  // ★ 2026-09-10 — **바닥 고정은 하나의 술어다.**
  //   Irene: "채팅방 열면 무조건 딱 가장 아래 최신댓글이 보여야 하는데. 이건 다양한 디바이스에서
  //   다양한 상황에서 계속 그래."
  //   여태 바닥 추적 판정이 세 갈래로 흩어져 있었고 전부 **추정**이었다:
  //     ① 진입 후 2.5초 시간창 — 이미지·번역·폰트가 그 뒤에 자리잡으면 그대로 위에 남는다
  //     ② `grew`(높이가 늘 때만) — 목록이 **줄어들면** 아무 보정이 없다. 알림을 눌러 앱이
  //        포그라운드로 오면 visibility 복원이 메시지를 최신 50개로 통째 교체하는데(QTalkPage),
  //        과거를 불러온 방은 목록이 짧아지고 scrollTop 은 남아 **목록 중간**을 가리켰다
  //     ③ `distance < 240` — 교체 직후의 distance 는 옛 스크롤 위치에 대한 값이라 뜻이 없다
  //   → 판정을 하나로 바꾼다. **진입하면 고정(pin), 사용자가 손으로 올리면 해제, 손으로 바닥에
  //     돌아오면 다시 고정.** 고정된 동안에는 시간·증감·거리를 보지 않고 언제나 바닥이다.
  //   ★ 해제는 **사용자 제스처가 있었을 때만** 한다. 프로그램 스크롤·콘텐츠 증감이 만드는
  //     scroll 이벤트로 풀리면 진입 순간에 고정이 풀려 같은 버그가 돌아온다.
  const pinBottomRef = React.useRef(true);
  // 전송 실패 되돌리기가 «지금 보고 있는 방» 인지 판정한다(0-J).
  const activeConvRef = useRef(activeConversationId);
  useEffect(() => { activeConvRef.current = activeConversationId; }, [activeConversationId]);
  const userGestureAtRef = React.useRef(0);
  const markUserScrollGesture = React.useCallback(() => { userGestureAtRef.current = Date.now(); }, []);

  // ★ 2026-09-11 운영 #410 "메시지가 딱 딱 안올라가. 누가 보내든 새 메시지 올라오면 안정적이게"
  //   따라가는 스크롤은 **즉시**다. 여태 기본값이 smooth 였고 방식이 sentinel.scrollIntoView 였다:
  //   ① 부드러운 스크롤 도중에 옵티미스틱→서버 id 교체·RO·MO 가 즉시 스크롤을 또 걸어 애니메이션이
  //      중간에 끊기거나 되감겼다 — 사용자에게는 "올라가다 멈춘다".
  //   ② scrollIntoView 는 **조상 스크롤러까지** 굴린다. 모바일 앱 셸은 main.tsx 가 그 조상 스크롤을
  //      scrollTo(0,0) 으로 되돌리므로 한 번 더 튄다.
  //   카톡·행아웃도 새 메시지는 애니메이션 없이 바닥에 붙는다. smooth 는 사용자가 누른 "↓" 버튼만 쓴다.
  //   그리고 **목록 자신만** 굴린다(scrollTop 직접 — 브라우저가 최대값으로 자른다).
  const scrollToBottom = React.useCallback((smooth = false) => {
    const doIt = () => {
      const el = messageListRef.current;
      if (!el) return;
      if (smooth && typeof el.scrollTo === 'function') {
        el.scrollTo({ top: el.scrollHeight - el.clientHeight, behavior: 'smooth' });
      } else {
        el.scrollTop = el.scrollHeight;
      }
    };
    // useLayoutEffect 안에서 호출 시 DOM commit 직후 layout phase 라 즉시 호출 가능 —
    // 옛 코드는 RAF x 2 지연으로 "첫 paint top 0 → 2 frame 후 bottom 점프" 회귀 발생.
    // 박제: 사이클 N+12 — 채팅방 진입 시 위에 갔다 옴 회귀. 비동기 콘텐츠 보정은 ResizeObserver 가 별도 처리.
    doIt();
    // 후속 보정 1회 — 이미지/번역 박스가 nextTick 에 추가될 때 따라가기. (smooth 는 애니메이션을 끊지 않게 1회만)
    if (!smooth) window.requestAnimationFrame(doIt);
  }, []);

  // 크기 변화 감지 — 이미지 / 번역 박스 / 카드 같은 비동기 로드로 내용이 늘거나,
  // 입력란·첨부 칩·키보드 때문에 **목록 창 자체가 줄 때** 고정 중이면 바닥을 유지한다.
  React.useEffect(() => {
    const list = messageListRef.current;
    if (!list || typeof ResizeObserver === 'undefined') return;
    // ★ 2026-09-11 (#409) — 비교 키에 clientHeight 를 넣는다. scrollHeight 만 보면 입력란이 자라
    //   **목록 창만 줄어든** 경우 값이 같아 여기서 돌아가 버렸고, 마지막 메시지가 입력란 뒤로 들어갔다.
    let lastKey = '';
    const onSizeChange = () => {
      const key = `${list.scrollHeight}:${list.clientHeight}`;
      if (key === lastKey) return;
      lastKey = key;
      // 과거 메시지 prepend 로 인한 높이 변화는 바닥 yank 금지 (위 읽던 위치 유지)
      if (Date.now() - lastPrependAtRef.current < 800) return;
      // 고정 중이면 늘었든 줄었든 바닥이다 — 시간창·증감 판정 없음(위 pinBottomRef 주석).
      if (pinBottomRef.current) { scrollToBottom(); return; }
      const distance = list.scrollHeight - list.scrollTop - list.clientHeight;
      if (distance < 240) scrollToBottom();
    };
    const ro = new ResizeObserver(onSizeChange);
    ro.observe(list);
    // 자식 변화도 감지 (메시지 카드 추가/제거)
    const mo = new MutationObserver(onSizeChange);
    mo.observe(list, { childList: true, subtree: true });
    return () => { ro.disconnect(); mo.disconnect(); };
  }, [scrollToBottom]);

  // 모바일 키보드 펼침 시 마지막 메시지 가림 방지 — 고정 중이면 뷰포트가 어떻게 바뀌든 즉시 바닥.
  // 고정이 풀려 있으면 60px 이상 줄 때(키보드 up)만 바닥 근처 판정. smooth 금지(N+28 진동 회귀).
  React.useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    let prevH = vv.height;
    const onResize = () => {
      const shrinkAmount = prevH - vv.height;
      prevH = vv.height;
      if (pinBottomRef.current) { requestAnimationFrame(() => scrollToBottom()); return; }
      if (shrinkAmount < 60) return; // 키보드 up 만 (toolbar 흔들림 무시)
      const list = messageListRef.current;
      if (!list) return;
      // 키보드가 viewport 를 shrinkAmount 만큼 줄이면 바닥에 있던 콘텐츠도 그만큼 가려져
      // distance 가 키보드 높이(~376)만큼 커진다. 그래서 near-bottom 판정에 shrinkAmount 를
      // 더해 보정 — 안 그러면 distance>240 이라 키보드 열릴 때 바닥 스크롤이 스킵됨.
      // (clientHeight 가 아직 안 줄었을 수도 있어 RAF 로 layout settle 후 측정.)
      requestAnimationFrame(() => {
        if (pinBottomRef.current) { scrollToBottom(false); return; }
        const distance = list.scrollHeight - list.scrollTop - list.clientHeight;
        if (distance < 240 + shrinkAmount) scrollToBottom(false);
      });
    };
    vv.addEventListener('resize', onResize);
    return () => vv.removeEventListener('resize', onResize);
  }, [scrollToBottom]);

  // ★ 2026-09-11 Irene: "알림왔을 때 채팅 가면 바로 가장 아래 나오는 것도 해주고 … 키보드는 열지 말자"
  //   알림 탭은 `planq:navigate`(nativePush → NativeBridge) 로 온다. 이미 그 방을 보고 있었다면
  //   activeConv 가 안 바뀌어 진입 초기화(pin 재설정)가 돌지 않는다 — 위로 올려 둔 채 그대로였다.
  //   그래서 이 문을 직접 듣는다: 고정을 되살리고 바닥으로, 터치 기기면 쥐고 있던 포커스를 놓는다.
  //   그리고 앱이 **뒤로 갈 때** 터치 기기에서는 포커스를 놓는다 — iOS 는 앱이 다시 앞으로 올 때
  //   포커스가 남아 있으면 JS 가 알림 탭을 받기도 전에 키보드부터 올린다.
  React.useEffect(() => {
    const releaseInput = () => {
      if (!isTouchDevice()) return;
      const el = textInputRef.current;
      if (el && document.activeElement === el) el.blur();
    };
    const onNavigate = (e: Event) => {
      const path = String((e as CustomEvent<{ path?: string }>).detail?.path || '');
      if (!path.includes('/talk')) return;
      pinBottomRef.current = true;
      userGestureAtRef.current = 0;
      setShowScrollToBottom(false);
      setPendingNewCount(0);
      releaseInput();
      requestAnimationFrame(() => scrollToBottom());
    };
    const onVisibility = () => { if (document.visibilityState === 'hidden') releaseInput(); };
    window.addEventListener('planq:navigate', onNavigate);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('planq:navigate', onNavigate);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [scrollToBottom]);

  // 스크롤 위치 localStorage 저장 (throttled via rAF) + floating "↓" 버튼 노출 결정.
  const saveScrollRaf = React.useRef(0);
  const handleScrollSave = React.useCallback(() => {
    if (saveScrollRaf.current) return;
    saveScrollRaf.current = window.requestAnimationFrame(() => {
      saveScrollRaf.current = 0;
      const el = messageListRef.current;
      const tbItem = tbItemRef.current;
      if (tbItem?.isConnected) placeMsgToolbar(tbItem, tbItem.dataset.mine === '1');
      if (!el || !activeConv) return;
      const key = scrollKey(activeConv.id);
      if (!key) return;
      try { localStorage.setItem(key, String(el.scrollTop)); } catch { /* quota */ }
      // 위로 스크롤 → 과거 메시지 무한 로드. prepend 직전 scrollHeight/Top 기록(anchor 보존).
      if (el.scrollTop < 120 && hasMoreOlder && !loadingOlder && onLoadOlder && !prependPendingRef.current) {
        prependPendingRef.current = { h: el.scrollHeight, t: el.scrollTop };
        lastPrependAtRef.current = Date.now();
        onLoadOlder();
      }
      // 사이클 N+15-E — 바닥 거리 측정 → floating 버튼 토글.
      const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
      // 바닥 고정 해제/재고정 — **사용자가 직접 스크롤한 직후에만** 판정한다.
      //   프로그램 스크롤(smooth 애니메이션 중간 프레임)·콘텐츠 증감이 만든 이벤트로 풀리면
      //   진입 순간에 고정이 풀려 "맨 아래가 아닌 곳" 이 그대로 돌아온다.
      if (Date.now() - userGestureAtRef.current < 1200) {
        pinBottomRef.current = distance <= 240;
      }
      setShowScrollToBottom((cur) => {
        const next = distance > 240;
        // 바닥 근처로 돌아가면 pending count 도 리셋
        if (cur && !next) setPendingNewCount(0);
        return next;
      });
    });
  }, [activeConv?.id, hasMoreOlder, loadingOlder, onLoadOlder]); // eslint-disable-line react-hooks/exhaustive-deps

  // 대화 전환 시 "초기 스크롤 미완료" 플래그 리셋
  // 사이클 N+27 회귀 fix — useEffect 였을 때 paint 이후 실행되어
  // useLayoutEffect (scroll) 가 옛 true 값으로 if 블록 건너뜀 → "첫 paint 위에 있다가 점프" 회귀.
  // useLayoutEffect 로 변경 — paint 전에 ref reset + 같은 phase 의 scroll useLayoutEffect 가 fresh false 값으로 즉시 scrollToBottom 호출.
  const initialScrolledRef = React.useRef(false);
  const prevMessageCount = React.useRef(0);
  React.useLayoutEffect(() => {
    initialScrolledRef.current = false;
    prevMessageCount.current = 0;
    // 진입 = 바닥 고정. (옛 2.5초 force-stick 윈도우를 대신한다 — 시간이 아니라 상태다.)
    pinBottomRef.current = true;
    userGestureAtRef.current = 0;
    setShowScrollToBottom(false);
    setPendingNewCount(0);
    // 진입 시점 last_read freeze — 이후 markRead 가 서버 값을 올려도 구분선 위치는 고정.
    setFrozenLastRead(activeConv?.my_last_read_at || null);
  }, [activeConv?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 알림으로 들어온 진입 — **같은 대화가 이미 열려 있어도** 최신 메시지로 내리고 바닥에 고정한다.
  //   2026-09-11 Irene: "채팅 알림 눌러서 가면 새로 온 거 위에 전에 이미 본 기준으로 위치가 잡혀".
  //   위 진입 리셋은 대화 id 가 바뀔 때만 돌아, keep-alive 탭에 그 대화가 열려 있으면 옛 자리에 섰다.
  //   useLayoutEffect — 첫 페인트가 옛 위치로 그려진 뒤 점프하지 않게(운영 안정성 규칙 12).
  React.useLayoutEffect(() => {
    if (!jumpToLatestSignal) return;
    pinBottomRef.current = true;
    userGestureAtRef.current = 0;
    setPendingNewCount(0);
    setShowScrollToBottom(false);
    scrollToBottom(false);
  }, [jumpToLatestSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  // 메시지 렌더 시 스크롤 처리
  // - 초기 로드: localStorage 에 저장된 위치 복원 (없으면 바닥)
  // - 이후 새 메시지: sticky-to-bottom (바닥 근처면 자동 스크롤, 위 읽는 중이면 유지)
  React.useLayoutEffect(() => {
    const next = convMessages.length;
    const prev = prevMessageCount.current;
    prevMessageCount.current = next;

    if (next === 0) return;

    // 과거 메시지 prepend 직후 — 바닥으로 스크롤하지 않고 사용자가 보던 위치 유지(anchor 보존).
    //   list 가 (newHeight - oldHeight) 만큼 위로 커졌으므로 scrollTop 도 그만큼 더해 시야 고정.
    if (prependPendingRef.current) {
      const { h, t } = prependPendingRef.current;
      prependPendingRef.current = null;
      const list = messageListRef.current;
      if (list) list.scrollTop = list.scrollHeight - h + t;
      return;
    }

    if (!initialScrolledRef.current) {
      initialScrolledRef.current = true;
      // 채팅방 진입 시 — 항상 마지막 메시지로 (옛 스크롤 위치 복원 X).
      // 사용자가 채팅방을 새로 클릭하면 마지막 대화부터 보는 게 자연스러움.
      scrollToBottom(false);
      return;
    }

    // ★ 고정 중이면 **목록이 어떻게 바뀌었든** 바닥이다.
    //   개수가 줄거나 그대로인 교체(visibility 복원의 최신 50개 통째 교체)도 여기로 들어온다 —
    //   여태 `next > prev` 만 봐서 그 경우 아무 보정이 없었고, 알림을 눌러 앱을 열면
    //   옛 scrollTop 이 짧아진 목록의 중간을 가리켰다.
    if (pinBottomRef.current) {
      scrollToBottom();
      return;
    }

    if (next > prev) {
      // 새 메시지 도착 — 본인이 보낸 메시지면 무조건 바닥, 타인 메시지면 sticky-to-bottom (가까울 때만)
      const last = convMessages[convMessages.length - 1];
      const isMine = user && last && Number(last.sender_id) === Number(user.id);
      const list = messageListRef.current;
      if (isMine || !list) { pinBottomRef.current = true; scrollToBottom(); return; }
      const distance = list.scrollHeight - list.scrollTop - list.clientHeight;
      // NEAR_BOTTOM 240px 통일 — ResizeObserver(자동추적)·handleScrollSave(버튼 노출)와 동일 임계.
      // 옛 120px 불일치: 150px 거리에 타인 메시지 → 이 분기는 pending +1, 동시에 RO(240)는 바닥 스크롤
      // → "바닥인데 새 메시지 뱃지" 모순. 같은 임계로 통일해 둘 중 하나만 동작.
      if (distance < 240) {
        pinBottomRef.current = true;
        scrollToBottom();
      } else {
        // 사이클 N+15-E — 사용자가 위로 스크롤 중일 때 새 타인 메시지 도착: pending count +1.
        // floating ↓ 버튼에 뱃지로 노출됨. 바닥 도달 시 자동 리셋.
        // 시스템 안내줄(«초대했어요»)은 세지 않는다 — 안읽음과 같은 규칙(docs/CHAT_JOIN_NOTICE_DESIGN.md · Fable 비차단 1)
        const added = convMessages.slice(prev).filter((mm) => !mm.system).length;
        if (added) setPendingNewCount((c) => c + added);
      }
    }
  }, [convMessages, scrollToBottom, activeConv?.id, user]);

  // 번역 도착 시 sticky-to-bottom — 마지막 메시지의 translations 가 추가/변경되면
  // 메시지 카드 높이가 늘어 마지막 메시지가 가려질 수 있음. 가까이 있으면 다시 바닥.
  const lastMsgTranslationKey = convMessages.length > 0
    ? `${convMessages[convMessages.length - 1].id}:${convMessages[convMessages.length - 1].translations ? Object.keys(convMessages[convMessages.length - 1].translations || {}).join(',') : ''}`
    : '';
  React.useEffect(() => {
    if (!lastMsgTranslationKey) return;
    const list = messageListRef.current;
    if (!list) return;
    if (pinBottomRef.current) { scrollToBottom(false); return; }
    const distance = list.scrollHeight - list.scrollTop - list.clientHeight;
    // NEAR_BOTTOM 240px 통일 (번역 박스 추가로 높이 늘어도 바닥 근처면 따라가기)
    if (distance < 240) scrollToBottom();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastMsgTranslationKey]);

  // 한글 IME 조합 상태 추적 — composition 중 Enter 는 확정 trigger 라서 전송하면 안 됨
  const composingRef = React.useRef(false);
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // e.nativeEvent.isComposing 또는 keyCode 229 는 IME 조합 중임을 의미
    // composingRef 까지 병행 체크 (브라우저/OS 조합에 따라 isComposing 이 false 로 들어올 수 있음)
    if (isComposingEvent(e) || composingRef.current) {
      return;
    }
    // #68 — 멘션 드롭다운 열림 시 키보드 우선 처리 (전송 가로채기)
    if (mentionActive && mentionCandidates.length > 0) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setMentionIdx((i) => (i + 1) % mentionCandidates.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setMentionIdx((i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length); return; }
      if (isEnterAction(e) || e.key === 'Tab') { e.preventDefault(); insertMention(mentionCandidates[mentionIdx] || mentionCandidates[0]); return; }
      if (e.key === 'Escape') { e.preventDefault(); closeMention(); return; }
    }
    if (e.key === 'Escape' && replyTarget) { e.preventDefault(); setReplyTarget(null); return; }   // 답장 띠 닫기
    if (isEnterAction(e) && !e.shiftKey) {
      // #110 — 터치 기기에서는 Enter = 줄바꿈(기본 동작 유지), 전송은 Send 버튼만.
      //   판정은 입력 장치로 한다(utils/imeKey enterSends — 폭으로 가르면 팝아웃이 폰이 된다, #428).
      if (enterSends()) {
        e.preventDefault();
        handleSend();
      }
    }
  };
  const handleCompositionStart = () => { composingRef.current = true; };
  const handleCompositionEnd = () => { composingRef.current = false; };

  const handleDraftSendAsIs = (messageId: number) => {
    onCueDraftSend(messageId);
  };

  const handleDraftEdit = (messageId: number) => {
    const msg = convMessages.find((m) => m.id === messageId);
    if (msg?.cue_draft) {
      setEditingDraftId(messageId);
      setDraftBody(msg.cue_draft.body);
    }
  };

  const handleDraftEditSave = (messageId: number) => {
    onCueDraftSend(messageId, draftBody);
    setEditingDraftId(null);
    setDraftBody('');
  };

  // Cue 답변 대기 카운트 — 담당자에게만 노출
  const cueDraftCount = convMessages.filter((m) => m.cue_draft).length;

  // Cue draft 뱃지 클릭 시 첫 draft 메시지로 스크롤
  const scrollToFirstDraft = () => {
    const firstDraft = convMessages.find((m) => m.cue_draft);
    if (!firstDraft) return;
    const el = document.querySelector(`[data-msg-id="${firstDraft.id}"]`);
    if (el && el instanceof HTMLElement) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.style.transition = 'background 0.3s';
      el.style.background = 'rgba(244, 63, 94, 0.08)';
      setTimeout(() => { el.style.background = ''; }, 1500);
    }
  };

  // 활성 대화가 없을 때만 EmptyState. 독립 대화(project null)도 activeConv 가 있으면 그대로 렌더.
  if (!activeConv && !project) {
    // 목록이 오는 중이면 빈 판만 — 곧 열릴 방 앞에 «대화를 시작해 보세요» 가 1~2초 떴다(2026-11-03 첫 길 점검)
    if (listLoading) return <Container $mobileHidden={mobileHidden} aria-busy="true" />;
    // 고객은 대화방을 만들지 않는다 — 버튼 없이 «담당 팀과의 대화방» 안내
    if (isClient) {
      return (
        <Container $mobileHidden={mobileHidden}>
          <EmptyState
            icon={
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            }
            title={t('chat.clientEmptyTitle', '대화방을 골라 주세요')}
            description={t('left.noChatsClient', '담당 팀과의 대화방이 여기에 보여요')}
          />
        </Container>
      );
    }
    return (
      <Container $mobileHidden={mobileHidden}>
        <EmptyState
          icon={
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
          }
          title={t('chat.noProject', '대화를 시작해 보세요')}
          description={<>
            {t('chat.noProjectLine1', '프로젝트·고객별 대화방이 여기에 모여요.')}
            <br />
            {t('chat.noProjectLine2', '팀원·고객과 첫 대화방을 만들어 보세요.')}
          </>}
          ctaLabel={onOpenNewChat ? t('chat.noProjectCta', '새 대화 시작') : undefined}
          ctaIcon={
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          }
          onCta={onOpenNewChat}
        />
      </Container>
    );
  }

  if (!activeConv && project) {
    return (
      <Container $mobileHidden={mobileHidden}>
        <HeaderBar data-testid="panel-header">
          <HeaderLeft>
            {onMobileBack && (
              <PanelBackButton onClick={onMobileBack} label={t('chat.back', '리스트로 돌아가기') as string} />
            )}
            <ChatNameRow>
              <ChatName $editable={false}>{project.name}</ChatName>
            </ChatNameRow>
          </HeaderLeft>
        </HeaderBar>
        <EmptyState
          icon={
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
          }
          title={t('chat.noChannel', '대화 채널이 없습니다')}
          description={t('chat.noChannelDesc', '좌측에서 채널을 선택하거나 새 채널을 만드세요.')}
        />
      </Container>
    );
  }

  return (
    <Container
      $mobileHidden={mobileHidden}
      onDragEnter={(e) => {
        if (!activeConversationId) return;
        // 파일 드래그만 반응 (텍스트/링크는 무시)
        const types = e.dataTransfer?.types;
        if (types && Array.from(types).includes('Files')) {
          e.preventDefault();
          dragDepthRef.current += 1;
          setDragOver(true);
        }
      }}
      onDragOver={(e) => {
        if (!activeConversationId) return;
        const types = e.dataTransfer?.types;
        if (types && Array.from(types).includes('Files')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }
      }}
      onDragLeave={() => {
        // 자식 요소 경계마다 leave 가 fire → depth 카운터로 0 일 때만 해제.
        // (옛 currentTarget===target 검사는 자식 위에서 창 밖으로 나가면 stuck 됐음)
        if (dragDepthRef.current > 0) dragDepthRef.current -= 1;
        if (dragDepthRef.current <= 0) {
          dragDepthRef.current = 0;
          setDragOver(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepthRef.current = 0;
        setDragOver(false);
        if (!activeConversationId) return;
        const files = Array.from(e.dataTransfer?.files || []);
        if (files.length > 0) uploadMany(files);
      }}
    >
      {dragOver && <DropOverlay>{t('chat.dropHere', '여기에 놓아 업로드') as string}</DropOverlay>}
      {/* 헤더: 채팅방 이름이 주인공, 프로젝트는 서브라벨 */}
      {/* ★ 상세 헤더는 **두 밴드**로 끝낸다 (CLAUDE.md 페이지 레이아웃 표준 3).
          2026-09-09 Irene: "모바일에서 Q talk 채팅창 상세 가면 좌측 내용이 2-3줄로 길어지는데
          고객링크 만드는 아이콘을 설정이랑 같이 배치하고 다른 거 정리해서 2줄이 최대 되게.
          제목 옆에 아이콘들, 그 아래 정보관련 정보들 나열하게. 데스크탑에서도 고객링크 아이콘이
          혼자 네모박스 있고 좌측에 있어서 이상해 보이기도 해."
          옛 구조는 제목 칸 **안에** 이름줄·소속줄·모바일 채널줄을 세로로 쌓아 폰에서 3줄이었고,
          고객링크 버튼이 제목 옆에 끼어 있어 액션인데 제목처럼 보였다.
          → 밴드1 = 제목 + 액션 아이콘(핀·팝아웃·고객링크·설정) · 밴드2 = 정보(분류·소속·고객·다른 채널).
          ★ 규격은 각자 쓰지 않는다 — 밴드1은 PanelHeaderBar, 밴드2는 DetailMetaBar 를 **상속**한다.
            이 파일은 여태 그 둘을 안 쓰고 손으로 다시 써서 좌우 패널 밑줄이 어긋나 있었다. */}
      <HeaderBar data-testid="panel-header" data-band="chat-header-band1">
        <HeaderLeft>
          {onMobileBack && (
            <PanelBackButton onClick={onMobileBack} label={t('chat.back', '리스트로 돌아가기') as string} />
          )}
          {editingName ? (
            <ChatNameInput
              autoFocus
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={commitNameEdit}
              onKeyDown={(e) => {
                if (isEnterAction(e)) { e.preventDefault(); commitNameEdit(); }
                if (e.key === 'Escape') { setNameDraft(activeConv.name); setEditingName(false); }
              }}
            />
          ) : (
            <ChatNameRow>
              <ChatName
                onClick={() => !isClient && !isSupportRoom && setEditingName(true)}
                title={!isClient && !isSupportRoom ? t('chat.rename', '클릭해서 이름 수정') : undefined}
                $editable={!isClient && !isSupportRoom}
              >
                {isSupportRoom ? t('supportRoom.name', 'PlanQ 안내') : channelLabel(activeConv.name)}
              </ChatName>
              {/* 분류 칩(내부·고객)은 제목 옆 — 밴드2 를 이 칩 하나 때문에 세우지 않는다(2026-12-07 Irene
                  «[내부][고객] 이것만 표시하라고 상단에 한 행이 불필요하게 있잖아»). 고객에게는 안 보인다(2026-11-03). */}
              {!isClient && !isSupportRoom && (activeConv.channel_type === 'customer'
                ? <CustomerTag data-testid="chat-channel-tag">{t('channelBadge.customer', '고객')}</CustomerTag>
                : <InternalTag data-testid="chat-channel-tag">{t('channelBadge.internal', '내부')}</InternalTag>)}
              {/* 대표·관리자 열람 표시 (2026-12-15 ADMIN_VISIBILITY · Fable 설계) — 프로젝트·고객 대화는 업무 기록이라
                  참여자가 아니어도 대표·관리자가 읽는다. 막지 않고 «보인다» 를 상시 적는다. 판정은 서버 access_scope
                  isPrivateConversation 의 반대(프로젝트·고객 연결 ∨ 사적 채널 아님). 누르면 방 정보(설정 › 참여자 아래 명단). */}
              {!isSupportRoom && (!!activeConv.project_id || !!activeConv.client || !['internal', 'group', 'platform'].includes(activeConv.channel_type)) && (
                isClient
                  ? <AdminViewTag as="span" data-testid="chat-admin-visible" $client
                      title={t('adminVisible.clientNote', { company: user?.business_name || '', defaultValue: '이 대화는 {{company}} 담당 팀이 함께 봅니다.' }) as string}>
                      <EyeIcon /><AdminViewText>{t('adminVisible.clientChip', '담당 팀 공유')}</AdminViewText>
                    </AdminViewTag>
                  : <AdminViewTag type="button" data-testid="chat-admin-visible" onClick={onOpenSettings}
                      title={t('adminVisible.note', '프로젝트·고객 대화는 업무 기록이라, 참여자가 아니어도 대표·관리자가 볼 수 있어요. 참여자만 보는 대화는 팀 대화에서 만드세요.') as string}
                      aria-label={t('adminVisible.chip', '대표·관리자 열람 가능') as string}>
                      <EyeIcon /><AdminViewText>{t('adminVisible.chip', '대표·관리자 열람 가능')}</AdminViewText>
                    </AdminViewTag>
              )}
            </ChatNameRow>
          )}
        </HeaderLeft>
        <HeaderRight>
          {/* 좁은 폭(단일 컬럼)에서만 — 리스트가 숨어도 핀에 닿을 수 있어야 한다 */}
          {pinSlot && <NarrowPinSlot>{pinSlot}</NarrowPinSlot>}
          {/* N+93 (#9) — 새 창으로 분리 (데스크탑앱 밖에서 채팅). 이미 팝아웃 창이면 숨김. */}
          {window.location.pathname !== '/talk-popout' && canOpenSeparateWindow() && (
            <PopoutBtn
              type="button"
              onClick={() => openConvPopout(activeConv.id)}
              title={t('chat.popout', '새 창으로 분리') as string}
              aria-label={t('chat.popout', '새 창으로 분리') as string}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 3h6v6"/><path d="M10 14L21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
              </svg>
            </PopoutBtn>
          )}
          {/* #259 — 고객 대화방에만. 로그인 없이 이 대화를 보고 답할 수 있는 링크를 만든다.
              내부 대화방에는 붙이지 않는다 — 내부 대화를 밖으로 여는 버튼이 되면 안 된다.
              ★ `activeConv.client` 조건은 뺐다 (2026-09-02). 고객이 연결 안 된 고객 대화방이
                운영에 절반이었고, 그 방에서는 버튼이 아예 안 보였다. 링크는 **사람이 아니라 방**에 붙는다.
              ★ 서버(`routes/guest_admin.js`)가 같은 술어를 fail-closed 로 다시 본다.
              ★ 자리는 **액션 칸**이다 (2026-09-09) — 제목 옆에 두면 제목의 일부처럼 읽힌다. */}
          {/* PlanQ 안내방 — Cue 대신 사람(PlanQ 팀)에게 묻기. 서버가 관리자 «확인 필요» 로 알린다(services/supportRoom.requestHuman). */}
          {isSupportRoom && businessId && (
            <HumanAskBtn type="button" data-testid="chat-support-ask-human" disabled={humanAsked}
              onClick={() => { setHumanAsked(true); apiFetch('/api/support-room/human', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ business_id: businessId }) }).catch(() => setHumanAsked(false)); }}>
              {humanAsked ? t('supportRoom.askedHuman', 'PlanQ 팀에 알렸어요') : t('supportRoom.askHuman', 'PlanQ 팀에게 묻기')}
            </HumanAskBtn>
          )}
          {activeConv.channel_type === 'customer' && !isClient && businessId && (
            <GuestLinkButton
              businessId={businessId}
              conversationId={activeConv.id}
              clientName={activeConv.client?.name || activeConv.name} />
          )}
          {/* 알림 끄기/켜기 — 나만 바뀐다(다른 사람에게 영향·표시 없음). 끈 방도 @멘션·담당 배정은 온다. */}
          {!isSupportRoom && (() => {
            const on = isMuted(activeConv.id);
            const label = (on ? t('mute.off', '알림 켜기') : t('mute.on', '알림 끄기')) as string;
            return (
              <IconBtn type="button" data-testid="chat-mute-toggle" aria-pressed={on}
                onClick={() => { void toggleMute(activeConv.id); }} title={label} aria-label={label}>
                {on ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" /><path d="M18.63 13A17.89 17.89 0 0 1 18 8" /><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14" /><path d="M18 8a6 6 0 0 0-9.33-5" /><line x1="1" y1="1" x2="23" y2="23" />
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                )}
              </IconBtn>
            );
          })()}
          <IconBtn type="button" data-testid="chat-search-open" onClick={() => setSearchOpen((v) => !v)} aria-pressed={searchOpen}
            title={t('search.open', '이 대화에서 찾기') as string} aria-label={t('search.open', '이 대화에서 찾기') as string}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.35-4.35" /></svg>
          </IconBtn>
          {!isClient && !isSupportRoom && onOpenSettings && (
            <IconBtn type="button" data-testid="chat-open-settings" onClick={onOpenSettings} title={t('chat.openSettings', '채팅 설정') as string} aria-label={t('chat.openSettings', '채팅 설정') as string}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3"/>
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
              </svg>
            </IconBtn>
          )}
          {/* 작업대 열기 버튼은 두지 않는다 — 표준 핸들이 전 구간을 이미 덮는다. */}
        </HeaderRight>
      </HeaderBar>

      {/* 밴드2 — **정보만**. 액션은 위 밴드에 있다.
          ★ 보여 줄 정보가 있을 때만 세운다(2026-12-07). 옛 계약은 «분류 칩 하나라도 남겨 밴드 수를 고정» 이었는데,
            그 결과 독립 내부 방은 «내부» 한 글자짜리 57px 줄이 됐다(Irene «불필요하게 한 행»). 분류 칩은 밴드1 제목 옆으로 옮겼다. */}
      {(() => {
        const hasBand2 = (!isClient && isSupportRoom)
          || (!isClient && !isSupportRoom && activeConv.channel_type === 'customer' && !!businessId)
          || (!isClient && activeConv.channel_type === 'customer' && !!activeConv.client)
          || !!project
          || channels.some((c) => c.id !== activeConv.id);
        if (!hasBand2) return null;
        return (
      <ChatMetaBar data-testid="chat-header-band2" data-collapsed={band2.collapsed ? '1' : '0'} $collapsed={band2.collapsed} $overflowing={band2.showToggle}>
        <DetailMetaLeft ref={band2.leftRef}>
          {/* 고객에게는 자기 이름 링크(→ 직원용 Q sales, 고객은 403)를 보이지 않는다(2026-11-03 첫 길 점검) */}
          {!isClient && isSupportRoom && <><InternalTag>{t('supportRoom.band', '나와 PlanQ 팀만 보는 PlanQ 사용법 안내방')}</InternalTag>{businessId && <SupportTourToggle businessId={Number(businessId)} />}</>}
          {/* 응대 상태·담당(직원 · 고객 방만 — docs/QTALK_CARE_DESIGN.md). 칩·팝오버는 CareChips 한 곳 */}
          {!isClient && !isSupportRoom && activeConv.channel_type === 'customer' && businessId && (
            <><CareChips businessId={businessId} conversationId={activeConv.id} care={activeConv.care} myUserId={user?.id ? Number(user.id) : null} onCareChange={onCareChange} />
            <CueStatusChip businessId={businessId} conversationId={activeConv.id} onOpen={onOpenSettings} /></>
          )}
          {!isClient && activeConv.channel_type === 'customer' && activeConv.client && (
            <CustomerLink
              type="button"
              onClick={() => navigate(`/sale/${activeConv.client!.id}`)}
              title={t('chat.openClientTimeline', '{{name}} 의 통합 타임라인 열기', { name: activeConv.client.name }) as string}
            >
              {activeConv.client.name}
              <span aria-hidden>›</span>
            </CustomerLink>
          )}
          {project && (
            <ProjectSublabel>
              <SublabelIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              </SublabelIcon>
              <span>{t('chat.inProject', '소속')}:</span>
              <ProjectLink>{project.name}</ProjectLink>
            </ProjectSublabel>
          )}
          {/* 같은 프로젝트의 다른 채널로 가는 링크 — 폭에 따라 두 벌로 갈라져 있던 것을 하나로 합쳤다
              (옛 ChannelQuickSwitch=데스크탑 · MobileChannelRow=폰. 같은 것이 두 군데 있으면 갈라진다). */}
          {channels.filter((c) => c.id !== activeConv.id).map((c) => (
            <QuickSwitchBtn key={c.id} onClick={() => onSelectConversation(c.id)} title={c.name}>
              <QuickHash $type={c.channel_type}>
                {c.channel_type === 'customer' ? '#' : '·'}
              </QuickHash>
              {channelLabel(c.name, project?.name)}
              {c.unread_count > 0 && <QuickBadge>{c.unread_count}</QuickBadge>}
            </QuickSwitchBtn>
          ))}
        </DetailMetaLeft>
        {band2.showToggle && <DetailMetaRight><Band2ToggleBtn collapsed={band2.collapsed} onClick={band2.toggle} /></DetailMetaRight>}
      </ChatMetaBar>
        );
      })()}
      {!isClient && isSupportRoom && <SupportAppCard />}
      {muteNotice && (
        <MuteNoticeLine role="status" data-testid="chat-mute-notice" $error={muteNotice.kind === 'error'}>{muteNotice.text}</MuteNoticeLine>
      )}
      {searchOpen && (
        <ChatSearchPanel conversationId={activeConv.id} onJump={jumpToSearchHit} onClose={() => setSearchOpen(false)} />
      )}

      {/* 핀 공지 띠 + «전체» 방 공지 목록·올리기 — ChatPinnedBar(2026-11-16 분리) */}
      <ChatPinnedBar pinnedMessages={pinnedMessages} canPin={canPinMessage} onJump={scrollToMessage} onUnpin={handleTogglePinMsg} formatTime={formatGroupTime}
        team={activeConv.is_team && businessId && user ? { businessId: Number(businessId), conversationId: activeConv.id, myUserId: Number(user.id), canAnnounce: ['owner', 'admin'].includes(String(user.business_role)) || actsAsPlatformAdmin(user) } : null} />

      <CopyLiveRegion text={msgCopy.live} />
      {/* 사이클 N+16-E — 묶음 선택 모드 액션 바 */}
      {selectionMode && (
        <SelectionBar>
          <SelectionCount>{t('chat.selection.count', { count: selectedMsgIds.size, defaultValue: `${selectedMsgIds.size}개 선택됨` })}</SelectionCount>
          <SelectionActions>
            <SelectionBtn type="button" data-testid="chat-selection-copy" $tone={msgCopy.bulk ? (msgCopy.bulk.ok ? 'ok' : 'fail') : 'idle'} disabled={selectedMsgIds.size === 0} onClick={() => { if (!msgCopy.bulk) void handleBulkCopy(); }}>
              <CopyIcon state={msgCopy.bulk ? (msgCopy.bulk.ok ? 'ok' : 'fail') : 'idle'} />
              {msgCopy.bulk ? (msgCopy.bulk.ok ? t('chat.selection.copied', { count: msgCopy.bulk.count, defaultValue: '{{count}}개 복사됨' }) : t('chat.selection.copyFailed', '복사하지 못했어요')) : t('chat.selection.copy', '복사')}
            </SelectionBtn>
            {canForwardHere && <SelectionBtn type="button" data-testid="chat-selection-forward" disabled={!convMessages.some((m) => selectedMsgIds.has(m.id) && m.forwardable)} onClick={() => setForwardIds([...selectedMsgIds])}>
              <ForwardIcon />{t('chat.action.forward', '전달')}
            </SelectionBtn>}
            <SelectionBtn type="button" $danger disabled={selectedMsgIds.size === 0} onClick={() => setConfirmDeleteId(-1)}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="3 6 5 6 21 6"/><path d="M19 6l-2 14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>
              </svg>
              {t('chat.selection.delete', '삭제')}
            </SelectionBtn>
            <SelectionCancel type="button" onClick={exitSelection}>{t('chat.selection.cancel', '취소')}</SelectionCancel>
          </SelectionActions>
        </SelectionBar>
      )}

      {/* 업무 후보 알림 배너 — pending 후보가 있을 때만 (안내 전용 — 우측 패널이 이미 열려 있으니 X 로 닫기만) */}
      {!isClient && candidatesCount > 0 && !bannerDismissed && (
        <CandidatesBannerWrap>
          <CandidatesBanner>
            <BannerText>
              {t('chat.banner.candidatesPending', { count: candidatesCount })}
            </BannerText>
            <BannerCloseBtn type="button" onClick={() => setBannerDismissed(true)} aria-label={t('chat.banner.dismiss', '닫기') as string}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </BannerCloseBtn>
          </CandidatesBanner>
        </CandidatesBannerWrap>
      )}

      {/* 고객 진입 안내 — 이 방에 살아 있는 링크가 없으면 "고객이 아직 못 들어옵니다".
          조건은 헤더의 GuestLinkButton 과 **같다**(고객방 · 내가 고객 아님 · businessId).
          링크 유무만 배너가 따로 본다 — 판정은 components/QTalk/guestLink.ts 단일 원천. */}
      {activeConv?.channel_type === 'customer' && !isClient && businessId && (
        <GuestLinkPrompt
          businessId={businessId}
          conversationId={activeConv.id}
          clientName={activeConv.client?.name || activeConv.name}
        />
      )}

      {/* 메시지 흐름 */}
      {/* data-testid — #245 가로 잠금 카나리가 이 영역을 확정적으로 집는다 (CLAUDE.md §17).
          휴리스틱(가장 큰 스크롤러 등)으로 찾으면 ChatPanel 이 안 뜬 상태에서 좌측 대화 리스트를
          대신 굴려 **거짓 PASS** 가 난다 — 실제로 그렇게 났다. */}
      {/* 제스처 표식 — 바닥 고정을 푸는 것은 **사람의 스크롤**뿐이다(pinBottomRef 주석).
          휠·터치·스크롤바 드래그 셋만 표식하면 프로그램 스크롤과 구별된다. */}
      <MessageList
        ref={messageListRef}
        data-testid="qtalk-messages"
        onScroll={handleScrollSave}
        onWheel={markUserScrollGesture}
        onTouchMove={markUserScrollGesture}
        onMouseDown={markUserScrollGesture}
      >
        {/* 과거 메시지 무한 로드 — 상단 로딩 인디케이터 */}
        {loadingOlder && convMessages.length > 0 && (
          <OlderLoadingRow aria-live="polite">
            <OlderSpinner /> {t('chat.loadingOlder', { defaultValue: '이전 메시지 불러오는 중…' }) as string}
          </OlderLoadingRow>
        )}
        {/* 사이클 N+15-A — 메시지 lazy-load 중일 때 skeleton 3행. 빈 conv 와 분리. */}
        {messagesLoading && convMessages.length === 0 && loadFailed && (
          <DetailFallback status="error" onRetry={onRetryLoad} />
        )}
        {messagesLoading && convMessages.length === 0 && !loadFailed && (
          <SkeletonMessages aria-busy="true" aria-label="loading messages">
            <SkelMsgRow $align="left">
              <SkelMsgAvatar />
              <SkelMsgBubble $width="60%" />
            </SkelMsgRow>
            <SkelMsgRow $align="right">
              <SkelMsgBubble $width="45%" $mine />
            </SkelMsgRow>
            <SkelMsgRow $align="left">
              <SkelMsgAvatar />
              <SkelMsgBubble $width="70%" />
            </SkelMsgRow>
          </SkeletonMessages>
        )}
        {!messagesLoading && convMessages.length === 0 && (
          <NoMsgBox>{t('chat.noMessages', '첫 메시지를 보내세요')}</NoMsgBox>
        )}
        {convMessages.map((m, idx) => {
          // 시스템 안내줄(«A님이 B님을 초대했어요») — 가운데 회색 한 줄만. 아바타·이름·시간·툴바·반응·선택·읽음 없음.
          const prev = idx > 0 ? convMessages[idx - 1] : undefined;
          // 날짜 구분선 — 날(워크스페이스 tz)이 바뀌는 첫 줄 위(맨 위 글 포함). 순서: 날짜 → 여기까지 읽음 → 글.
          const dayLine = (!prev || dayKeyOf(prev.created_at, tz) !== dayKeyOf(m.created_at, tz)) ? <DateDividerRow iso={m.created_at} tz={tz} /> : null;
          if (m.system) return <React.Fragment key={m.id}>{dayLine}<SystemLineRow id={m.id} system={m.system} body={m.body} /></React.Fragment>;
          // #209 — 안읽음 구분선 바로 아래 메시지는 그룹을 끊는다 (구분선 뒤에 이름·시간 없는 행이 오면 발신자 불명)
          const continuation = m.id === unreadDividerBeforeId ? false : isContinuation(m, prev);
          // 읽음 표시 묶기 — 다음 메시지가 이 묶음에 이어지고 표시가 같으면 여기는 숨긴다(문장마다 «읽음» 이 붙지 않게).
          const nextMsg = convMessages[idx + 1];
          const hideReadMark = !!nextMsg && nextMsg.id !== unreadDividerBeforeId && isContinuation(nextMsg, m)
            && readMarkOf(nextMsg) !== null && readMarkOf(nextMsg) === readMarkOf(m);
          // 사이클 N+16-E — 메시지 액션 권한 + 상태
          const isSender = user && Number(m.sender_id) === Number(user.id);
          // 내가 보낸 글은 오른쪽(카톡·왓츠앱처럼 — 2026-11-27 Irene «내가 보낸 건 우측으로 … 헷갈리지 않게»).
          //   게스트 화면(GuestChatPanel is_mine)·로딩 뼈대(SkelMsgBubble $mine)와 같은 규칙. Cue 글은 늘 왼쪽.
          const isMine = !!isSender && m.sender_role !== 'cue';
          const isDeleted = !!m.is_deleted;
          const isEditing = editingMsgId === m.id;
          const isPinned = !!m.pinned_at;
          const isSelected = selectedMsgIds.has(m.id);
          const isFlash = pinnedBarFlashId === m.id;
          const canEditThis = isSender && !isDeleted && m.sender_role !== 'cue' && !m.card;
          const canPinThis = canPinMessage && !isDeleted;
          return (
          <React.Fragment key={m.id}>
            {dayLine}
            {m.id === unreadDividerBeforeId && (
              <UnreadDivider><span>{t('chat.unreadDivider', { defaultValue: '여기까지 읽음' }) as string}</span></UnreadDivider>
            )}
          <MessageItem
            data-msg-id={m.id}
            data-cont={continuation ? '1' : '0'}   /* #209 — 하니스가 연속 메시지 간격을 판정 */
            $continuation={continuation}
            $selected={selectionMode && isSelected}
            $flashing={isFlash}
            $copyFlash={msgCopy.state?.msgId === m.id && msgCopy.state.ok}
            $pinned={isPinned}
            $mine={isMine}
            data-mine={isMine ? '1' : '0'}
            onMouseEnter={(e) => { tbItemRef.current = e.currentTarget; placeMsgToolbar(e.currentTarget, isMine); }}
            onPointerDown={(e) => { tbItemRef.current = e.currentTarget; placeMsgToolbar(e.currentTarget, isMine); }}
            onClick={
              selectionMode && !isDeleted
                ? () => toggleSelected(m.id)
                : (!isDeleted && m.sender_role !== 'cue')
                  // N+93 — 터치에서만 탭으로 액션 툴바 토글 (데스크탑은 hover). 같은 메시지 재탭 시 해제.
                  ? () => { if (isTouchDevice()) setActiveToolbarMsgId((cur) => (cur === m.id ? null : m.id)); }
                  : undefined
            }
            $clickable={selectionMode && !isDeleted}
          >
            {selectionMode && (
              <MsgCheckbox $checked={isSelected} $disabled={isDeleted} aria-hidden="true">
                {isSelected && (
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
              </MsgCheckbox>
            )}
            {isMine ? null : continuation ? (
              <AvatarSpacer aria-hidden="true" />
            ) : m.sender_role === 'cue' ? (
              // Cue 는 AI — 프로필 popover 없음
              <LetterAvatar name={m.sender_name} size={36} variant="cue" />
            ) : (
              // 사이클 N+16-D — 아바타 클릭 시 발신자 정보 popover (SenderName 과 동일 동작)
              <AvatarBtn
                type="button"
                onClick={(e) => { e.stopPropagation(); if (selectionMode) return; setUserPopover({ userId: m.sender_id, anchorEl: e.currentTarget }); }}
                title={t('chat.openUserInfo', '프로필 보기') as string}
                aria-label={t('chat.openUserInfo', '프로필 보기') as string}
              >
                <LetterAvatar name={m.sender_name} size={36} variant="neutral" />
              </AvatarBtn>
            )}
            <MessageBody $mine={isMine} data-msg-body="1">
              {!continuation && (
                <MessageHeader>
                  {isMine ? null : m.sender_role === 'cue' || m.sender_role === 'guest' ? (
                    // Cue 는 AI — 정보 popover 없음
                    <SenderName as="span" style={{ cursor: 'default' }}>{m.sender_name}</SenderName>
                  ) : (
                    <SenderName
                      type="button"
                      onClick={(e) => { e.stopPropagation(); if (selectionMode) return; setUserPopover({ userId: m.sender_id, anchorEl: e.currentTarget }); }}
                      title={t('chat.openUserInfo', '프로필 보기') as string}
                    >
                      {m.sender_name}
                    </SenderName>
                  )}
                  {!isMine && (m.sender_role === 'owner' || m.sender_role === 'member') && (() => {
                    const st = presence.map.get(Number(m.sender_id))?.state;
                    // 미출근은 점을 찍지 않는다 — 근태를 안 쓰는 워크스페이스에선 모두가 회색 점이 되어 소음이다
                    if (!st || st === 'none' || st === 'untracked') return null;   // «출퇴근 안 함» 도 점 없음
                    const label = tAtt(`state.${st}`) as string;
                    return <PresenceDot data-testid="chat-presence-dot" style={{ background: PRESENCE_DOT[st] }} title={label} aria-label={label} role="img" />;
                  })()}
                  <TimeStamp>{formatGroupTime(m.created_at)}</TimeStamp>
                  {m.is_edited && !m.is_deleted && <EditedMark>({t('chat.edited', '수정됨')})</EditedMark>}
                  {/* 고객 화면에는 안 그린다 — 서버가 고객 응답·고객 방송에서 빼지만, 직원이 고친 글 방송 등 다른 문으로 와도 고객에겐 보이지 않게 두 겹 */}
                  {m.via_agent && !m.is_deleted && !isClient && (
                    <EditedMark data-testid="chat-via-agent">{t('chat.viaAgent', { app: m.via_agent === 'openai' ? 'ChatGPT' : m.via_agent === 'anthropic' ? 'Claude' : t('chat.viaAgentGeneric', 'AI 앱'), defaultValue: '{{app}} 로 보냄' })}</EditedMark>
                  )}
                  {m.sender_role === 'cue' && <CueBadge>Cue</CueBadge>}
                  {m.sender_role === 'guest' && (
                    <GuestBadge title={t('chat.guestBadgeHint', '로그인 없이 초대 링크로 들어온 상대입니다') as string}>
                      {t('chat.guestBadge', '게스트')}
                    </GuestBadge>
                  )}
                </MessageHeader>
              )}
              {!isDeleted && m.forwarded && <ForwardedLabel />}
              {!isDeleted && !!m.reply_to_message_id && (
                <ReplyQuote target={convMessages.find((x) => x.id === m.reply_to_message_id)} onJump={scrollToMessage} />
              )}
              {isDeleted ? (
                <DeletedPlaceholder>{t('chat.deleted', '삭제된 메시지입니다')}</DeletedPlaceholder>
              ) : isEditing ? (
                <EditFormWrap>
                  <EditTextArea
                    value={editingMsgDraft}
                    autoFocus
                    rows={Math.min(8, Math.max(2, editingMsgDraft.split('\n').length))}
                    onChange={(e) => setEditingMsgDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') { e.preventDefault(); handleEditCancel(); }
                      if (isEnterAction(e) && (e.metaKey || e.ctrlKey)) { e.preventDefault(); handleEditSave(); }
                    }}
                  />
                  <EditActions>
                    <EditBtn type="button" onClick={handleEditCancel}>{t('chat.editCancel', '취소')}</EditBtn>
                    <EditBtn type="button" $primary disabled={!editingMsgDraft.trim()} onClick={handleEditSave}>
                      {t('chat.editSave', '저장')}
                    </EditBtn>
                    <EditHint>{t('chat.editHint', 'Esc 취소 · ⌘+Enter 저장')}</EditHint>
                  </EditActions>
                </EditFormWrap>
              ) : m.card?.card_type === 'signature_request' ? (
                // ★ 2026-09-22 — 카드로 서명 화면에 바로 들어가지 않는다. 방에 있는 누구나
                //   남의 서명 링크를 여는 것과 같았다. 본인 이메일로 링크를 받는다(설계 §4).
                //   옛 카드에 남아 있는 sign_url 도 **쓰지 않는다** — 안 쓰면 노출이 멈춘다.
                <SignCard
                  data-testid="chat-sign-card"
                  onClick={() => setSignLinkCard(m.card as import('./types').SignatureCardMeta)}
                >
                  <SignCardIcon>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></svg>
                  </SignCardIcon>
                  <DocCardBody>
                    <DocCardTitle>{(m.card as { title: string }).title}</DocCardTitle>
                    <DocCardLabel>{t('chat.card.signLabel', '서명 요청')} · {(m.card as { signers: { status: string }[] }).signers.length}{t('chat.card.signerSuffix', '명')}</DocCardLabel>
                  </DocCardBody>
                  <DocCardArrow>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                  </DocCardArrow>
                </SignCard>
              ) : m.card?.card_type === 'invoice' ? (
                (() => {
                  const ic = m.card as import('./types').InvoiceCardMeta;
                  const paid = ic.status === 'paid';
                  const partial = ic.status === 'partially_paid';
                  const canceled = ic.status === 'canceled';
                  const notified = !!ic.last_notify_at && !paid;
                  const fmt = (n: number) =>
                    ic.currency === 'KRW' ? Number(n).toLocaleString('ko-KR') + '원' :
                    `${ic.currency} ${Number(n).toLocaleString()}`;
                  return (
                    <InvoiceCard
                      type="button"
                      $paid={paid}
                      $notified={notified}
                      $canceled={canceled}
                      onClick={() => openPreviewWindow(ic.share_url, ic.title)}
                    >
                      <InvCardIcon $paid={paid} $notified={notified}>
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="2" y="5" width="20" height="14" rx="2"/>
                          <line x1="2" y1="10" x2="22" y2="10"/>
                          <line x1="6" y1="15" x2="10" y2="15"/>
                        </svg>
                      </InvCardIcon>
                      <DocCardBody>
                        <DocCardTitle>{ic.title}</DocCardTitle>
                        <InvCardSub>
                          {ic.invoice_number} · {fmt(ic.total)}
                          {ic.installment_mode === 'split' && <> · {t('chat.card.invoiceSplit', '분할')}</>}
                        </InvCardSub>
                        <InvCardStatus $paid={paid} $notified={notified} $canceled={canceled}>
                          {paid && t('chat.card.invoicePaid', '결제 완료')}
                          {!paid && partial && t('chat.card.invoicePartial', '부분 결제')}
                          {!paid && !partial && canceled && t('chat.card.invoiceCanceled', '취소됨')}
                          {!paid && !partial && !canceled && notified && t('chat.card.invoiceNotified', '송금 완료 알림 받음')}
                          {!paid && !partial && !canceled && !notified && t('chat.card.invoiceLabel', '결제 요청')}
                        </InvCardStatus>
                      </DocCardBody>
                      <DocCardArrow>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                      </DocCardArrow>
                    </InvoiceCard>
                  );
                })()
              ) : m.card?.card_type === 'task' ? (
                (() => {
                  const tc = m.card as import('./types').TaskCardMeta;
                  return (
                    <SharedCard type="button" data-testid="chat-task-card" onClick={() => {
                      // 멤버는 폭과 무관하게 진짜 업무 상세로(상태·댓글까지). 고객만 공유 미리보기.
                      //   2026-12-16 Irene «연결들이 잘 안된 듯» — 옛 코드는 데스크탑 멤버도 공개 미리보기로 보내 상태·댓글을 못 했다.
                      //   대화 팝아웃 창이면 메인 창에서 연다(goMainOr — 팝아웃 안에 업무 화면을 띄우지 않는다).
                      if (!isClient && tc.task_id) { goMainOr(`/tasks?task=${tc.task_id}`, (p) => tabStore.openInNewTab(p)); return; }
                      openPreviewWindow(tc.share_url, tc.title);
                    }}>
                      <SharedCardIcon $tone="task">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
                      </SharedCardIcon>
                      <DocCardBody>
                        <DocCardTitle>{tc.title}</DocCardTitle>
                        <DocCardLabel>
                          {t('chat.card.taskLabel', { defaultValue: '업무' }) as string}
                          {/* #206 — status 를 받아만 놓고 안 그렸다. 보류된 업무 카드가 살아있는 업무와
                              똑같이 보이면 대화에서 잘못된 기대가 생긴다(전 상태 일괄 표시). */}
                          {tc.status && <> · <TaskCardStatus
                            $bg={(STATUS_COLOR[tc.status as StatusCode] || STATUS_COLOR.not_started).bg}
                            $fg={(STATUS_COLOR[tc.status as StatusCode] || STATUS_COLOR.not_started).fg}>
                            {tq(`status.${tc.status}.observer`, { defaultValue: tc.status }) as string}
                          </TaskCardStatus></>}
                          {tc.due_date && <> · {String(tc.due_date).slice(0, 10)}</>}
                          {tc.has_password && <> · {t('chat.card.locked', { defaultValue: '🔒 비번 보호' }) as string}</>}
                        </DocCardLabel>
                      </DocCardBody>
                      <DocCardArrow>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                      </DocCardArrow>
                    </SharedCard>
                  );
                })()
              ) : m.card?.card_type === 'file' ? (
                (() => {
                  const fc = m.card as import('./types').FileCardMeta;
                  const fmt = (b: number) => {
                    if (b < 1024) return `${b} B`;
                    if (b < 1024 * 1024) return `${(b/1024).toFixed(1)} KB`;
                    return `${(b/1024/1024).toFixed(1)} MB`;
                  };
                  return (
                    <SharedCard type="button" onClick={() => openPreviewWindow(fc.share_url, fc.title)}>
                      <SharedCardIcon $tone="file">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/></svg>
                      </SharedCardIcon>
                      <DocCardBody>
                        <DocCardTitle>{fc.title}</DocCardTitle>
                        <DocCardLabel>
                          {t('chat.card.fileLabel', { defaultValue: '파일' }) as string}
                          {typeof fc.file_size === 'number' && fc.file_size > 0 && <> · {fmt(fc.file_size)}</>}
                          {fc.has_password && <> · {t('chat.card.locked', { defaultValue: '🔒 비번 보호' }) as string}</>}
                        </DocCardLabel>
                      </DocCardBody>
                      <DocCardArrow>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                      </DocCardArrow>
                    </SharedCard>
                  );
                })()
              ) : m.card?.card_type === 'kb_document' ? (
                (() => {
                  const kc = m.card as import('./types').KbDocCardMeta;
                  return (
                    <SharedCard type="button" onClick={() => openPreviewWindow(kc.share_url, kc.title)}>
                      <SharedCardIcon $tone="kb">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
                      </SharedCardIcon>
                      <DocCardBody>
                        <DocCardTitle>{kc.title}</DocCardTitle>
                        <DocCardLabel>
                          {t('chat.card.kbLabel', { defaultValue: '대화 자료' }) as string}
                          {kc.source_type && <> · {kc.source_type}</>}
                          {kc.has_password && <> · {t('chat.card.locked', { defaultValue: '🔒 비번 보호' }) as string}</>}
                        </DocCardLabel>
                      </DocCardBody>
                      <DocCardArrow>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                      </DocCardArrow>
                    </SharedCard>
                  );
                })()
              ) : m.card?.card_type === 'calendar_event' ? (
                <CalendarEventBubble card={m.card as import('./types').CalendarEventCardMeta} staff={!isClient} />
              ) : (m.card?.card_type === 'client_profile' || m.card?.card_type === 'member_profile') && businessId ? (
                <ProfileCardBubble businessId={Number(businessId)} kind={m.card.card_type === 'client_profile' ? 'client' : 'member'}
                  targetId={Number(m.card.card_type === 'client_profile' ? (m.card as import('./types').ProfileCardMeta).client_id : (m.card as import('./types').ProfileCardMeta).user_id)} />
              ) : m.card?.card_type === 'invoice_ref' && businessId ? (
                <InvoiceRefBubble businessId={Number(businessId)} invoiceId={Number((m.card as import('./types').InvoiceRefCardMeta).invoice_id)} />
              ) : m.card?.card_type === 'name_card' ? (
                (() => {
                  const nc = m.card as import('./types').NameCardMeta;
                  return (
                    <SharedCard type="button" data-testid="chat-name-card" disabled={!nc.url} onClick={() => { if (nc.url) window.open(nc.url, '_blank', 'noopener'); }}>
                      <SharedCardIcon $tone="file">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="8" cy="12" r="2.2"/><path d="M13 10h5M13 14h4"/></svg>
                      </SharedCardIcon>
                      <DocCardBody>
                        <DocCardTitle>{nc.title}</DocCardTitle>
                        <DocCardLabel>{t('chat.card.nameCardLabel', { defaultValue: '명함' }) as string}{nc.subtitle && <> · {nc.subtitle}</>}</DocCardLabel>
                      </DocCardBody>
                      <DocCardArrow>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                      </DocCardArrow>
                    </SharedCard>
                  );
                })()
              ) : m.card ? (
                <DocCard type="button" onClick={() => { const c = m.card as import('./types').PostCardMeta; if (!openDocWindow(c.post_id)) setPreviewCard(c); }}>
                  <DocCardIcon>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
                  </DocCardIcon>
                  <DocCardBody>
                    <DocCardTitle>{m.card.title}</DocCardTitle>
                    <DocCardLabel>{t('chat.card.docLabel', 'PlanQ 문서')}</DocCardLabel>
                  </DocCardBody>
                  <DocCardArrow>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                  </DocCardArrow>
                </DocCard>
              ) : (
                // 초안(cue_draft)은 말풍선 본문으로 보여주지 않는다 — 아직 고객에게 보내지 않았는데
                // 보낸 것처럼 보이면 안 된다. 본문은 아래 승인 카드 안에서 보여준다.
                m.body && m.body.trim() && !m.cue_draft && (() => {
                  // 번역 표시 — robust fallback:
                  // 1) detected_language 가 있으면 그것 외 키
                  // 2) 없으면 m.body 와 다른 첫 번째 번역
                  // 3) 그래도 없으면 미표시
                  // ★ 원문과 같은 글(띄어쓰기·줄바꿈만 다른 것 포함)은 번역이 아니다 — 그대로 두 번 보였다
                  //   (2026-11-04 «같은 문장이 두 번씩» · 모델이 원문 언어 사본을 줄바꿈만 바꿔 돌려준 행 실측).
                  const tr = m.translations;
                  let translated: string | undefined;
                  if (tr) {
                    const norm = (s: string | null | undefined) => (s || '').replace(/\s+/g, ' ').trim();
                    const bodyN = norm(m.body);
                    const validKeys = Object.keys(tr).filter(k => {
                      const v = tr[k as keyof typeof tr];
                      return !!v && norm(v) !== bodyN;
                    });
                    const detected = m.detected_language;
                    const otherKey = (detected && validKeys.find(k => k !== detected)) || validKeys[0];
                    if (otherKey) translated = tr[otherKey as keyof typeof tr];
                  }
                  return (
                    <>
                      {m.announcement && <AnnouncementHead title={m.announcement.title} />}
                      <MessageText $question={!isClient && !!m.is_question} $mine={isMine} data-testid="chat-msg-bubble">{renderTextWithLinks(m.body)}</MessageText>
                      {translated && <TranslatedText>{renderTextWithLinks(translated)}</TranslatedText>}
                    </>
                  );
                })()
              )}
              {!isDeleted && m.card?.note && <CardNote>{m.card.note}</CardNote>}
              {/* 비밀값 칩은 말풍선 밖(밝은 바탕)에 그린다 — onDark 를 주지 않는다 */}
              {!isDeleted && m.secret && businessId && (
                <SecretChip businessId={Number(businessId)} conversationId={m.conversation_id} messageId={m.id} state={m.secret.state}
                  mine={!!isSender} staff={!isClient} admin={isOwnerOrAdmin || user?.business_role === 'admin'} />
              )}

              {!isDeleted && m.attachments && m.attachments.length > 0 && (() => {
                // 같은 메시지의 이미지 첨부만 갤러리로 묶음 — 한 이미지 클릭 후 ← → 로 이동 가능
                const imgAttachs = (m.attachments || []).filter(a => isRenderableImage(a.mime_type || '', a.file_name));
                // ★ 주소는 **서버가 준 preview_url** 만 쓴다. id 로 조립하던 옛 경로(`/:id/raw`)는
                //   무인증 + 순차 정수 id 라 번호만 바꾸면 타 워크스페이스 이미지가 열렸다(삭제됨).
                const lightboxItems = imgAttachs
                  .filter(a => !!a.preview_url)
                  // 확대 보기 첫 화면은 리사이즈본(1600), 원본은 «원본 보기» 때만(Irene 2026-10-23 — 옛 «라이트박스는 원본» 을 뒤집음)
                  .map(a => ({ src: withW(a.preview_url, 1600) as string, fullSrc: a.preview_url as string, alt: a.file_name }));
                // 보낸 사람·관리자만(메시지 삭제와 같은 선 — 서버가 다시 본다). Cue 글·초안은 뺄 수 없다.
                const canRemoveAtt = (!!isSender || isOwnerOrAdmin) && m.sender_role !== 'cue' && !m.cue_draft;
                const hasText = !!(m.body && m.body.trim());
                return (
                <AttachRow>
                  {m.attachments.map((a) => {
                    // 사이클 N+23: HEIC/HEIF/TIFF 같이 브라우저 미지원 포맷은 isRenderableImage=false
                    //   → 파일 카드. 깨진 이미지 아이콘 노출 차단. <img onError> 도 같은 fallback.
                    // preview_url 이 없으면(비이미지·서빙 불가) 파일 카드로 떨어진다.
                    const isImg = isRenderableImage(a.mime_type || '', a.file_name) && !!a.preview_url;
                    const imgSrc = `${a.preview_url}?w=800`; // #97 — 채팅 표시는 리사이즈본(라이트박스는 1600 + 원본 보기)
                    const removeX = canRemoveAtt ? <AttachRemoveX name={a.file_name} onClick={() => attachRemove.ask(m.id, [a], (m.attachments || []).length === 1, hasText)} /> : null;
                    return isImg ? (
                      <AttachItemWrap key={a.id}>
                      <AttachImageBtn
                        type="button"
                        onClick={() => {
                          // ★ 목록(lightboxItems)과 같은 기준으로 찾는다 — preview_url 없는 그림이 섞이면 한 칸씩 밀려 옆 그림이 열렸다
                          const idx = imgAttachs.filter(x => !!x.preview_url).findIndex(x => x.id === a.id);
                          openImageLightbox(lightboxItems, idx < 0 ? 0 : idx);
                        }}
                        title={a.file_name}
                      >
                        <AttachImage
                          src={imgSrc}
                          alt={a.file_name}
                          loading="lazy"
                          decoding="async"
                          onLoad={() => {
                            const list = messageListRef.current;
                            if (!list) return;
                            if (pinBottomRef.current) { scrollToBottom(); return; }
                            const distance = list.scrollHeight - list.scrollTop - list.clientHeight;
                            if (distance < 240) scrollToBottom();
                          }}
                          onError={(e) => {
                            // 미리보기 실패 — 파일 카드 형태로 in-place 교체. 깨진 아이콘 X.
                            const img = e.currentTarget;
                            const parent = img.parentElement?.parentElement; // AttachImageBtn 의 부모
                            if (!parent) { img.style.display = 'none'; return; }
                            const card = document.createElement('button');
                            card.type = 'button';
                            card.className = 'attach-fallback-card';
                            card.title = a.file_name;
                            card.onclick = () => downloadAttachment(a.id, a.file_name);
                            card.style.cssText = 'display:inline-flex;align-items:center;gap:10px;padding:10px 12px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;cursor:pointer;font:inherit;color:#0F172A;max-width:280px;';
                            const ext = (a.file_name.split('.').pop() || 'FILE').slice(0, 4).toUpperCase();
                            card.innerHTML = `<span style="display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;background:#E2E8F0;color:#475569;border-radius:6px;font-size:0.625rem;font-weight:700;flex-shrink:0">${ext}</span><span style="display:flex;flex-direction:column;min-width:0;text-align:left"><span style="font-size:0.8125rem;font-weight:600;color:#0F172A;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:200px">${a.file_name.replace(/</g,'&lt;')}</span><span style="font-size:0.6875rem;color:#64748B">${(a.file_size/1024).toFixed(0)}KB · 미리보기 불가</span></span>`;
                            img.parentElement?.replaceWith(card);
                          }}
                        />
                      </AttachImageBtn>
                      {removeX}
                      </AttachItemWrap>
                    ) : (
                      // ★ 2026-09-07 — 여태 비이미지는 **누르면 곧바로 내려받았다.**
                      //   Q File·Q Mail 엔 PDF·텍스트 미리보기가 있는데 채팅만 없어서
                      //   같은 파일이 화면마다 다르게 열렸다(Irene: "솔루션 전체에 미리보는게 불편해").
                      //   → 공용 미리보기(AttachmentPreviewDrawer)를 그대로 쓴다. 내려받기는 그 안에 있다.
                      <AttachItemWrap key={a.id}>
                      <AttachFileLink as="button" type="button" title={a.file_name}
                        onClick={() => setPreviewAttach({
                          id: a.id,
                          original_name: a.file_name,
                          file_size: a.file_size,
                          mime_type: a.mime_type || null,
                          download_url: `/api/message-attachments/${a.id}/download`,
                          preview_url: a.preview_url || null,
                          file_id: a.file_id ?? null,
                          drive_editable: !!a.drive_editable,
                        })}>
                        <AttachIcon>{a.file_name.split('.').pop()?.slice(0, 4).toUpperCase() || 'FILE'}</AttachIcon>
                        <AttachName>{a.file_name}</AttachName>
                        <AttachSize>{(a.file_size / 1024).toFixed(0)}KB</AttachSize>
                        {/* 카드에서 바로 내려받기 — 업무 첨부와 같은 규칙(2026-10-02). 카드 자체는 미리보기를 연다. */}
                        <AttachDl role="button" tabIndex={0} title={t('attachList.download', { ns: 'common', defaultValue: '내려받기' }) as string}
                          aria-label={`${t('attachList.download', { ns: 'common', defaultValue: '내려받기' })}: ${a.file_name}`}
                          onClick={(e) => { e.stopPropagation(); void downloadAttachment(a.id, a.file_name); }}
                          onKeyDown={(e) => { if (isEnterAction(e) || e.key === ' ') { e.preventDefault(); e.stopPropagation(); void downloadAttachment(a.id, a.file_name); } }}>
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                            <path d="M12 3v12" /><polyline points="7 10 12 15 17 10" /><path d="M5 21h14" />
                          </svg>
                        </AttachDl>
                      </AttachFileLink>
                      {removeX}
                      </AttachItemWrap>
                    );
                  })}
                  {m.attachments.length > 1 && businessId && (
                    <AttachAllWrap>
                      <DownloadAllButton businessId={Number(businessId)} zipIds={m.attachments.map((a) => `chat-${a.id}`)} />
                      {canRemoveAtt && <RemoveAllButton count={m.attachments.length} onClick={() => attachRemove.ask(m.id, m.attachments || [], true, hasText)} />}
                    </AttachAllWrap>
                  )}
                </AttachRow>
                );
              })()}
              {!isDeleted && !isClient && <RemovedAttachNote count={m.removed_attachment_count} />}{!isDeleted && !isClient && <CueHandoffNote handoff={m.cue_handoff} />}{/* 원본 휴지통으로 빠진 첨부(직원만 · 2026-12-08) */}
              {/* 출처 인용 (Cue 메시지일 때) */}
              {!isDeleted && m.ai_sources && m.ai_sources.length > 0 && (
                <SourceBox>
                  <SourceLabel>{t('chat.draft.sourceLabel', '출처')}</SourceLabel>
                  {m.ai_sources.map((s, i) => (
                    <SourceItem key={i}>{s.title} · {s.section}</SourceItem>
                  ))}
                </SourceBox>
              )}

              {/* Cue 답변 평가 — 아직 보내지 않은 초안엔 평가할 게 없다 */}
              {!isDeleted && m.is_ai && !m.cue_draft && (
                <CueRatingRow>
                  <CueRatingLabel>{t('chat.cueRating.label', '이 답변 어땠나요?')}</CueRatingLabel>
                  <CueRatingBtn
                    type="button"
                    $active={m.cue_rating === 1}
                    onClick={async () => {
                      const next = m.cue_rating === 1 ? 0 : 1;
                      await apiFetch(`/api/projects/messages/${m.id}/cue-rating`, {
                        method: 'POST', headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ rating: next }),
                      });
                    }}
                    title={t('chat.cueRating.up', '도움됨') as string}
                    aria-label={t('chat.cueRating.up', '도움됨') as string}
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/></svg>
                  </CueRatingBtn>
                  <CueRatingBtn
                    type="button"
                    $active={m.cue_rating === -1}
                    $danger
                    onClick={async () => {
                      const next = m.cue_rating === -1 ? 0 : -1;
                      await apiFetch(`/api/projects/messages/${m.id}/cue-rating`, {
                        method: 'POST', headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ rating: next }),
                      });
                    }}
                    title={t('chat.cueRating.down', '아쉬움') as string}
                    aria-label={t('chat.cueRating.down', '아쉬움') as string}
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17"/></svg>
                  </CueRatingBtn>
                </CueRatingRow>
              )}

              {/* Cue 답변 대기 카드 (담당자만) — 초안 메시지 자신에게 붙인다.
                  여태 조건이 m.is_question && m.cue_draft 였는데, is_question 은 사람이 보낸 메시지에만
                  붙는 값이라(!is_ai) 카드가 뜰 수 없었다 → 초안이 그냥 보낸 말풍선처럼 보였다. */}
              {!isDeleted && m.cue_draft && !isClient && (
                <CueDraftCard $locked={!!m.cue_draft.processing_by}>
                  <DraftHeader>
                    <DraftLabel>
                      <DraftDot />
                      {t('chat.draft.title', 'Cue 답변 대기')}
                      <Confidence>{Math.round(m.cue_draft.confidence * 100)}%</Confidence>
                    </DraftLabel>
                    {m.cue_draft.processing_by && (
                      <LockInfo>
                        <LockDot />
                        {m.cue_draft.processing_by.name} {t('chat.draft.processing', '처리 중')}
                      </LockInfo>
                    )}
                  </DraftHeader>
                  {editingDraftId === m.id ? (
                    <DraftEditArea
                      value={draftBody}
                      onChange={(e) => setDraftBody(e.target.value)}
                      autoFocus
                      rows={4}
                    />
                  ) : (
                    <DraftBody>{m.cue_draft.body}</DraftBody>
                  )}
                  {m.cue_draft.source && (
                    <DraftSource>
                      {m.cue_draft.source.title} · {m.cue_draft.source.section}
                    </DraftSource>
                  )}
                  <DraftActions>
                    {editingDraftId === m.id ? (
                      <>
                        <DraftBtn $primary onClick={() => handleDraftEditSave(m.id)}>
                          {t('chat.draft.sendEdited', '수정본 전송')}
                        </DraftBtn>
                        <DraftBtn $ghost onClick={() => setEditingDraftId(null)}>
                          {t('chat.draft.cancel', '취소')}
                        </DraftBtn>
                      </>
                    ) : (
                      <>
                        <DraftBtn
                          $primary
                          disabled={!!m.cue_draft.processing_by}
                          onClick={() => handleDraftSendAsIs(m.id)}
                        >
                          {t('chat.draft.send', '그대로 전송')}
                        </DraftBtn>
                        <DraftBtn
                          disabled={!!m.cue_draft.processing_by}
                          onClick={() => handleDraftEdit(m.id)}
                        >
                          {t('chat.draft.edit', '수정')}
                        </DraftBtn>
                        <DraftBtn $ghost onClick={() => onCueDraftReject(m.id)}>
                          {t('chat.draft.reject', '거절')}
                        </DraftBtn>
                      </>
                    )}
                  </DraftActions>
                </CueDraftCard>
              )}
              {/* #138 — 이모지 리액션 (삭제된 메시지 제외) — 말풍선 바로 아래(내 글이면 오른쪽 끝).
                  옛 자리(본문 옆 형제)는 말풍선이 좁아지면 글과 떨어져 줄 끝에 홀로 섰다. */}
              {!isDeleted && user && (
                <MessageReactions
                  businessId={Number(businessId)}
                  messageId={m.id}
                  reactions={m.reactions}
                  myUserId={Number(user.id)}
                />
              )}
              {/* 사이클 N+15-C — 읽음 표시. 내가 보낸 메시지만, 시스템 메시지/Cue 제외.
                  1:1 (other_count <= 1): «읽음» / «안 읽음».
                  그룹 (other_count >= 2): «N명 읽음» (모두면 «모두 읽음», 분모는 title). «전송됨» 은 읽음 0명인지 모호해서 뺐다.
                  시간 표시처럼 묶는다 — 이어지는 다음 메시지가 같은 표시면 그쪽에만 붙인다(hideReadMark). */}
              {!hideReadMark && readMarkOf(m) && (() => {
                const read = Math.min(m.read_by_count ?? 0, m.other_count ?? 0);
                const total = m.other_count ?? 0;
                if (total <= 1) {
                  return <ReadMark $read={read >= 1} data-testid="chat-read-mark">{read >= 1 ? t('chat.read.read', '읽음') : t('chat.read.unread', '안 읽음')}</ReadMark>;
                }
                const ratio = t('chat.read.ratio', { read, total, defaultValue: '{{total}}명 중 {{read}}명 읽음' }) as string;
                if (read >= total) return <ReadMark $read title={ratio} data-testid="chat-read-mark">{t('chat.read.allRead', '모두 읽음')}</ReadMark>;
                return <ReadMark $read={read > 0} title={ratio} data-testid="chat-read-mark">{t('chat.read.countRead', { count: read, defaultValue: '{{count}}명 읽음' }) as string}</ReadMark>;
              })()}
              {promoteErr && promoteErr.id === m.id && (
                <PromoteErrLine data-testid="chat-promote-error" role="status">
                  {tSale(`promoteError.${promoteErr.key}`) as string}
                </PromoteErrLine>
              )}
            </MessageBody>
            {/* 사이클 N+16-E — hover toolbar (Slack 패턴). 데스크탑 hover / 모바일 long-press 패턴은 추후 추가.
                선택 모드 / 편집 모드 / 삭제된 메시지 / Cue 메시지는 toolbar 숨김. */}
            {!selectionMode && !isEditing && !isDeleted && m.sender_role !== 'cue' && (
              <MessageToolbar $mine={isMine} $touchActive={activeToolbarMsgId === m.id || reactionPicker?.msgId === m.id || copyToneOf(m.id) !== 'idle'} $pinnedOpen={reactionPicker?.msgId === m.id || copyToneOf(m.id) !== 'idle'}>
                {user && (
                  <ToolBarBtn type="button"
                    data-testid={`chat-reaction-open-${m.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      const el = e.currentTarget;
                      setReactionPicker((cur) => (cur?.msgId === m.id ? null : { msgId: m.id, anchorEl: el }));
                    }}
                    title={t('reaction.add', { defaultValue: '반응 남기기' }) as string}
                    aria-label={t('reaction.add', { defaultValue: '반응 남기기' }) as string}
                    $active={reactionPicker?.msgId === m.id}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <circle cx="12" cy="12" r="9" /><path d="M8 14s1.5 2 4 2 4-2 4-2" /><path d="M9 9h.01M15 9h.01" />
                    </svg>
                  </ToolBarBtn>
                )}
                {m.id > 0 && !m.cue_draft && (
                  <ToolBarBtn type="button"
                    data-testid={`chat-reply-${m.id}`}
                    onClick={(e) => { e.stopPropagation(); setReplyTarget(m); setActiveToolbarMsgId(null); textInputRef.current?.focus(); }}
                    title={t('reply.action', { defaultValue: '답장' }) as string}
                    aria-label={t('reply.action', { defaultValue: '답장' }) as string}>
                    <ReplyIcon />
                  </ToolBarBtn>
                )}
                {!!m.body?.trim() && <ToolBarBtn type="button" data-testid={`chat-copy-${m.id}`} $tone={copyToneOf(m.id)} onClick={(e) => { e.stopPropagation(); void msgCopy.copyOne(m.id, m.body || '', t('chat.action.copiedLive', '메시지를 복사했어요'), t('chat.action.copyFailed', '복사하지 못했어요 — 글을 길게 눌러 직접 선택해 주세요')); }} title={t('chat.action.copy', '메시지 복사') as string} aria-label={t('chat.action.copy', '메시지 복사') as string}>
                  <CopyButtonContent state={copyToneOf(m.id)} />
                </ToolBarBtn>}
                {canPromoteConv && (
                  <ToolBarBtn type="button"
                    data-testid={`chat-promote-sale-${m.id}`}
                    onClick={(e) => { e.stopPropagation(); void handlePromoteToSale(m.id); }}
                    title={promotedMsgId === m.id
                      ? t('chat.action.promotedToSale', '상담으로 보냄') as string
                      : t('chat.action.promoteToSale', '상담으로 보내기') as string}
                    aria-label={t('chat.action.promoteToSale', '상담으로 보내기') as string}>
                    {/* 보냈다는 것은 아이콘의 체크로 조용히 알린다 — 성공 토스트는 쓰지 않는다 */}
                    {promotedMsgId === m.id ? (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
                    ) : (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg>
                    )}
                  </ToolBarBtn>
                )}
                {canEditThis && (
                  <ToolBarBtn type="button" onClick={(e) => { e.stopPropagation(); handleEditStart(m); }} title={t('chat.action.edit', '수정') as string} aria-label={t('chat.action.edit', '수정') as string}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                    </svg>
                  </ToolBarBtn>
                )}
                {canPinThis && (
                  <ToolBarBtn
                    type="button"
                    onClick={(e) => { e.stopPropagation(); handleTogglePinMsg(m); }}
                    title={isPinned ? t('chat.action.unpin', '고정 해제') as string : t('chat.action.pin', '고정') as string}
                    aria-label={isPinned ? t('chat.action.unpin', '고정 해제') as string : t('chat.action.pin', '고정') as string}
                    $active={isPinned}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill={isPinned ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M14 4l-1 1 1 1-4 4-4-1-1 1 4 4-5 5 1 1 5-5 4 4 1-1-1-4 4-4 1 1 1-1z"/>
                    </svg>
                  </ToolBarBtn>
                )}
                <ToolBarBtn
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    // ★ 요소를 먼저 잡는다 — 갱신 함수는 이벤트가 끝난 뒤에 돌 수 있고 그때 e.currentTarget 은 null 이다
                    //   (운영 2026-10-05 크래시: 렌더 중 anchorEl.getBoundingClientRect of null). 반응 버튼과 같은 방식.
                    const el = e.currentTarget;
                    setMoreMenu((cur) => cur?.msgId === m.id ? null : { msgId: m.id, anchorEl: el });
                  }}
                  title={t('chat.action.more', '더보기') as string}
                  aria-label={t('chat.action.more', '더보기') as string}
                  $active={moreMenuMsgId === m.id}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg>
                </ToolBarBtn>
              </MessageToolbar>
            )}
          </MessageItem>
          </React.Fragment>
          );
        })}
        {/* 스크롤 sentinel — scrollHeight 계산 없이 안정적으로 마지막 위치로 점프 가능 */}
        <div ref={messagesEndRef} aria-hidden="true" style={{ height: 1 }} />
      </MessageList>
      {/* 사이클 N+15-E — 스크롤-바닥 floating 버튼. 위로 240px+ 떨어졌을 때만 노출.
          새 타인 메시지 도착 시 pending count 뱃지. 클릭 → smooth scroll 바닥. */}
      {showScrollToBottom && (
        <ScrollToBottomBtn
          type="button"
          onClick={() => { pinBottomRef.current = true; scrollToBottom(true); setPendingNewCount(0); }}
          aria-label={t('chat.scrollToBottom', '맨 아래로') as string}
          title={t('chat.scrollToBottom', '맨 아래로') as string}
        >
          {pendingNewCount > 0 && (
            <ScrollPendingBadge>{pendingNewCount > 99 ? '99+' : pendingNewCount}</ScrollPendingBadge>
          )}
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </ScrollToBottomBtn>
      )}

      {/* 입력창 */}
      <InputBar>
        <TypingIndicator names={typingNames} />
        {replyTarget && <ReplyComposerBand target={replyTarget} onCancel={() => setReplyTarget(null)} />}
        {!isClient && businessId && activeConversationId && aiConvId === activeConversationId && (
          <ChatAiBar businessId={Number(businessId)} conversationId={activeConversationId} draft={input} onClose={() => { setAiConvId(null); textInputRef.current?.focus(); }}
            onFill={putInput} />
        )}
        {sharedStaged && (
          <SharedBand role="status" data-testid="chat-shared-band">
            {t('chat.sharedBand', { defaultValue: '공유한 내용이 담겨 있어요 — 확인하고 보내기를 누르세요' })}
          </SharedBand>
        )}
        {mentionActive && mentionCandidates.length > 0 && (
          <MentionDropdown ref={mentionListRef} role="listbox" aria-label={t('chat.mention.aria', { defaultValue: '멤버 멘션' }) as string}>
            {mentionCandidates.map((mc, i) => (
              <MentionItem
                key={mc.user_id} type="button" role="option" aria-selected={i === mentionIdx}
                $active={i === mentionIdx}
                onMouseDown={(e) => { e.preventDefault(); insertMention(mc); }}
                onMouseEnter={() => setMentionIdx(i)}
              >
                <LetterAvatar name={mc.name} size={22} />
                <span>{mc.name}</span>
              </MentionItem>
            ))}
          </MentionDropdown>
        )}
        {/* 자동추출 토글 + 업무 추출 버튼은 우측 작업대로 옮겼다 (Q mail 과 같은 자리).
            입력란은 쓰는 곳이고, 업무는 작업대에서 다룬다. 여기 남는 건 대화 흐름에 필요한
            Cue 답변 대기 뱃지뿐 — 지금 답이 대기 중이라는 사실은 채팅 중에 알아야 한다. */}
        {!isClient && cueDraftCount > 0 && (
          <InputToolbar>
            <CueBadgeInline
              type="button"
              onClick={scrollToFirstDraft}
              title={t('chat.input.cueWaitingHint', 'Cue 답변 대기 — 클릭하면 해당 메시지로 이동')}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="18 15 12 9 6 15" />
              </svg>
              {t('chat.input.cueWaiting', { count: cueDraftCount })}
            </CueBadgeInline>
          </InputToolbar>
        )}
        {(uploadingFiles.length > 0 || stagedExistingIds.length > 0 || stagedRawFiles.length > 0 || stagedPostIds.length > 0) && (
          <StagedRow>
            {uploadingFiles.map((u) => (
              u.error ? (
                <UploadErrorChip key={u.tempId} role="alert">
                  <ErrorDot />
                  <UploadErrorBody>
                    <UploadErrorName title={u.name}>{u.name}</UploadErrorName>
                    <UploadErrorMsg title={u.error}>{u.error}</UploadErrorMsg>
                  </UploadErrorBody>
                  <StagedX type="button" onClick={() => removeUploading(u.tempId)} aria-label="dismiss">×</StagedX>
                </UploadErrorChip>
              ) : (
                <StagedChip key={u.tempId} title={t('chat.input.uploading', '업로드 중...') as string}>
                  <UploadSpinner />
                  <StagedName title={u.name}>{u.name}</StagedName>
                  <StagedSize>{(u.size / 1024).toFixed(0)}KB</StagedSize>
                  <StagedX type="button" onClick={() => removeUploading(u.tempId)} aria-label="remove">×</StagedX>
                </StagedChip>
              )
            ))}
            {stagedRawFiles.map(({ key, file }) => (
              <StagedChip key={key} data-testid="qtalk-staged-raw">
                <ExistingDot />
                <StagedName title={file.name}>{file.name}</StagedName>
                <StagedSize>{(file.size / 1024).toFixed(0)}KB</StagedSize>
                <StagedX type="button" onClick={() => removeRaw(key)} aria-label="remove">×</StagedX>
              </StagedChip>
            ))}
            {stagedExistingIds.map(id => {
              const meta = stagedExistingMeta[id];
              return (
                <StagedChip key={`ex-${id}`} title={t('chat.input.attachExisting', '기존 파일 (재업로드 X)') as string}>
                  <ExistingDot />
                  <StagedName title={meta?.name}>{meta?.name || `#${id}`}</StagedName>
                  {meta?.size != null && <StagedSize>{(meta.size / 1024).toFixed(0)}KB</StagedSize>}
                  <StagedX type="button" onClick={() => removeExisting(id)} aria-label="remove">×</StagedX>
                </StagedChip>
              );
            })}
            {stagedPostIds.map(id => {
              const meta = stagedPostMeta[id];
              return (
                <StagedChip key={`post-${id}`} title={t('chat.input.attachPost', '문서 카드') as string}>
                  <PostDot />
                  <StagedName title={meta?.title}>{meta?.title || `#${id}`}</StagedName>
                  <StagedX type="button" onClick={() => removePost(id)} aria-label="remove">×</StagedX>
                </StagedChip>
              );
            })}
          </StagedRow>
        )}
        {/*
          사이클 N+17 — form 태그 제거 (iOS InputAccessoryView 위/아래 화살표 + 완료 바 트리거 차단).
          handleKeyDown 가 Enter 시 handleSend 호출하므로 form submit 의존 없음. SendBtn 도 type="button".
        */}
        <InputWrap>
          <InputTools>
          {/* «+» 하나에 파일·명함(앞으로 생길 것도)을 모은다 — 이모지만 따로 (2026-10-23, Irene «왓츠앱에서 + 누르면 나오는 것처럼»).
              명함 보내기는 멤버만(docs/NAME_CARD_V3_STRATEGY.md 9절 결정 4). 고객은 «파일» 하나뿐이지만 같은 + 로 둔다 —
              자리마다 모양이 다르면 고장으로 읽힌다. 입력줄은 화면 맨 아래라 메뉴는 위로, 트리거가 왼쪽이라 왼쪽 맞춤. */}
          <OverflowMenu
            data-testid="chat-plus"
            placement="up"
            align="start"
            triggerVariant="ghost"
            label={t('chat.input.more', '보내기·추가') as string}
            triggerIcon={(
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M12 5v14M5 12h14" />
              </svg>
            )}
            items={([
              {
                key: 'file',
                label: t('chat.input.attach', '파일 첨부') as string,
                testId: 'chat-plus-file',
                icon: (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
                  </svg>
                ),
                onClick: () => setFilePickerOpen(true),
              },
              ...(businessId && activeConversationId && secretRoomOk ? [{
                key: 'secret',
                label: t('secret.menu', '비밀값 보내기') as string,
                testId: 'chat-plus-secret',
                icon: (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                ),
                onClick: () => setSecretSend({ text: '' }),
              }] : []),
              ...(!isClient && businessId && activeConversationId ? [{
                key: 'card',
                label: t('cards:sendCard.button') as string,
                testId: 'chat-send-name-card',
                icon: (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <rect x="2" y="5" width="20" height="14" rx="2" /><circle cx="8" cy="12" r="2.2" /><path d="M13 10h5M13 14h4" />
                  </svg>
                ),
                onClick: () => setNameCardOpen(true),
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
                onClick: () => setProfileOpen(true),
              }, {
                key: 'task',
                label: t('chat.attach.task', '업무 첨부') as string,
                testId: 'chat-plus-task',
                icon: (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />
                  </svg>
                ),
                onClick: () => setAddKind('task'),
              }, {
                key: 'event',
                label: t('chat.attach.event', '일정 첨부') as string,
                testId: 'chat-plus-event',
                icon: (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" />
                  </svg>
                ),
                onClick: () => setAddKind('event'),
              }, {
                key: 'ai', label: t('chat.ai.menu', 'AI 로 쓰기') as string, testId: 'chat-plus-ai',
                icon: (<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8 5.8 21.3l2.4-7.4L2 9.4h7.6L12 2z" /></svg>),
                onClick: () => setAiConvId(activeConversationId),
              }, ...(isSupportRoom ? [] : [{
                key: 'meeting',
                label: t('chat.meeting.menu', '화상 미팅 만들기') as string,
                testId: 'chat-plus-meeting',
                icon: (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="2" y="6" width="14" height="12" rx="2" /><path d="M16 10l6-3v10l-6-3" /></svg>),
                onClick: () => setMeetingOpen(true),
              }])] : []),
            ] as OverflowItem[])}
          />
          {/* #380 — 입력창 이모지. 커서 위치에 삽입하고 draft·포커스를 그대로 유지한다. */}
          <EmojiPickerButton
            onPick={(emoji) => {
              const ta = textInputRef.current;
              const start = ta?.selectionStart ?? input.length;
              const end = ta?.selectionEnd ?? input.length;
              const next = input.slice(0, start) + emoji + input.slice(end);
              putInput(next);   // 입력과 같은 draft 계약 — 빠지면 새로고침 때 이모지만 사라진다.
              // 커서를 삽입된 이모지 뒤로 — 안 하면 매번 맨 끝으로 튀어 연속 입력이 어긋난다.
              //   이모지 판은 고른 뒤에도 열려 있다(여러 개 연속). 터치 기기에서 매번 focus 하면
              //   자판이 올라와 판을 가리므로 마우스 기기에서만 focus — 커서 위치는 둘 다 옮긴다.
              requestAnimationFrame(() => {
                if (!ta) return;
                if (window.matchMedia?.('(pointer: fine)').matches) ta.focus({ preventScroll: true });
                const pos = start + emoji.length;
                try { ta.setSelectionRange(pos, pos); } catch { /* 일부 IME */ }
              });
            }}
          />
          </InputTools>
          <TextInput
            ref={textInputRef}
            data-testid="qtalk-input"
            value={input}
            onChange={(e) => {
              const v = e.target.value;
              putInput(v);   // 임시저장까지 — 입력하는 즉시 현재 대화 draft 갱신 (비면 삭제)
              // #68 — @멘션 컨텍스트 감지 (커서 기준)
              refreshMention(v, e.target.selectionStart ?? v.length);
            }}
            onKeyDown={handleKeyDown}
            onFocus={handleInputFocus}
            onCompositionStart={handleCompositionStart}
            onCompositionEnd={handleCompositionEnd}
            /* IME 안전장치 — 일부 안드로이드/IME 에서 compositionend 가 누락되면 composingRef 가
               영구 true 로 남아 Enter 전송이 영영 막히는 회귀 방지. blur 시 강제 리셋. */
            onBlur={() => { composingRef.current = false; }}
            aria-label={t('chat.input.aria', { defaultValue: '메시지 입력' }) as string}
            /* 2026-11-06 Irene «폰 문장 자동완성이 우리 앱에서 안 돼» — 키보드 추천 단어·자동 수정은 켠다.
               옛(N+15-B) autoCorrect=off · autoComplete=off · spellCheck=false 가 iOS QuickType 줄과
               안드로이드(Gboard·삼성) 추천 줄을 통째로 껐다. 다시 끄지 말 것.
               spellCheck 는 터치 기기에서만 켠다 — 데스크탑은 한글에 빨간 밑줄만 생긴다.
               사이클 N+23 — lang="ko" + autoCapitalize=off — 일부 안드로이드/iOS 한글 키보드에서 첫
               글자 누락 (예: "나" → "ㅏ") 회귀의 흔한 원인은 자동 대소문자 처리. autoCapitalize=sentences
               가 한글 IME 첫 자모와 race condition. 한글 입력에는 영향 없는 sentences 를 off 로(유지). */
            autoCapitalize="off"
            spellCheck={!enterSends()}
            inputMode="text"
            enterKeyHint="send"
            lang="ko"
            onPaste={(e) => {
              // 클립보드의 이미지(스크린샷 등) 즉시 업로드
              const items = e.clipboardData?.items;
              if (!items) return;
              const files: File[] = [];
              for (const it of items) {
                if (it.kind === 'file') {
                  const f = it.getAsFile();
                  if (f) files.push(f);
                }
              }
              if (files.length > 0) {
                e.preventDefault();
                uploadMany(files, { pasted: true });
              }
            }}
            placeholder={t('chat.input.placeholder', '메시지 입력') as string}
            title={t('chat.input.hint', 'Enter 전송 · Shift+Enter 줄바꿈') as string}
            /* 운영 #398 — rows=2 면 비어 있어도 내재 높이가 2줄(실측 54px)이라
               min-height(36) 도 자동높이도 이 값을 못 내리고, 같은 줄의 버튼(44)과 어긋난다.
               높이는 min-height + 자동높이가 정하게 두고 여기서는 1줄로 시작한다. */
            rows={1}
          />
          <SendBtn
            type="button"
            data-testid="qtalk-send"
            disabled={
              uploadingFiles.some(x => !x.error) ||
              (!input.trim() && stagedExistingIds.length === 0 && stagedRawFiles.length === 0 && stagedPostIds.length === 0)
            }
            onClick={handleSend}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          </SendBtn>
        </InputWrap>
      </InputBar>
      <SignatureLinkModal
        open={!!signLinkCard}
        onClose={() => setSignLinkCard(null)}
        entityType={signLinkCard?.entity_type || 'post'}
        entityId={signLinkCard?.entity_id || 0}
        docTitle={signLinkCard?.title || ''}
      />
      {previewCard && (
        <PostPreviewModal postId={previewCard.post_id} title={previewCard.title} onClose={() => setPreviewCard(null)} />
      )}
      {businessId && (
        <FilePicker
          open={filePickerOpen}
          onClose={() => setFilePickerOpen(false)}
          businessId={Number(businessId)}
          onPick={handleFilePicked}
          title={t('chat.input.attach', '파일·문서 첨부') as string}
          // 고객은 파일함 검색·Drive·문서 카드를 쓰지 않는다(그 라우트들이 고객에게 닫혀 있다) — 내 기기 파일만.
          mode={isClient ? 'upload' : 'both'}
          variant="modal"
          multiple
          includePosts={!isClient}
        />
      )}
      {!isClient && businessId && activeConversationId && (
        <SendNameCardModal
          open={nameCardOpen}
          onClose={() => setNameCardOpen(false)}
          businessId={Number(businessId)}
          conversationId={Number(activeConversationId)}
        />
      )}
      {businessId && activeConversationId && secretSend && (
        <SecretSendModal open onClose={() => setSecretSend(null)} businessId={Number(businessId)} conversationId={Number(activeConversationId)}
          initialText={secretSend.text} staff={!isClient}
          customerEars={!!activeConv && (activeConv.channel_type === 'customer' || !!activeConv.client)}
          replyToMessageId={replyTarget ? replyTarget.id : null}
          onSent={() => { setReplyTarget(null); pinBottomRef.current = true; scrollToBottom(); }} />
      )}
      {businessId && activeConversationId && profileOpen && (
        <SendProfileCardModal open onClose={() => setProfileOpen(false)} businessId={Number(businessId)}
          conversationId={Number(activeConversationId)} canSendClient={!!profileRoom?.can_send_client} />
      )}
      {businessId && activeConversationId && meetingOpen && (
        <ChatMeetingModal businessId={Number(businessId)} conversationId={Number(activeConversationId)} onClose={() => setMeetingOpen(false)} />
      )}
      {businessId && activeConversationId && addKind && (
        <ChatAttachEntityModal kind={addKind} businessId={Number(businessId)} conversationId={Number(activeConversationId)}
          projectId={activeConv?.project_id ?? null} customerVisible={activeConv?.channel_type !== 'internal'}
          onClose={() => setAddKind(null)} />
      )}
      {businessId && userPopover && (
        <UserInfoPopover
          open
          userId={userPopover.userId}
          businessId={Number(businessId)}
          anchorEl={userPopover.anchorEl}
          onClose={() => setUserPopover(null)}
          onOpenCard={setCardUserId}
        />
      )}
      {businessId && cardUserId && <NameCardViewDrawer businessId={Number(businessId)} userId={cardUserId} onClose={() => setCardUserId(null)} />}
      {/* 사이클 N+16-F — 더보기 메뉴 portal 렌더 (overflow 클립 회피, InputBar 위로 노출 보장).
          anchor 버튼 rect 기준 fixed 좌표. 아래 공간 부족하면 위로 flip. */}
      {reactionPicker && user && (() => {
        const m = convMessages.find((x) => x.id === reactionPicker.msgId);
        if (!m) return null;
        return (
          <ReactionPickerPopover
            anchorEl={reactionPicker.anchorEl}
            businessId={Number(businessId)}
            messageId={m.id}
            reactions={m.reactions}
            myUserId={Number(user.id)}
            onClose={() => { closeReactionPicker(); setActiveToolbarMsgId(null); }}
          />
        );
      })()}
      {moreMenu && (() => {
        const m = convMessages.find((x) => x.id === moreMenu.msgId);
        if (!m) return null;
        const isSenderM = user && Number(m.sender_id) === Number(user.id);
        const canDeleteM = (isSenderM || isOwnerOrAdmin) && !m.is_deleted && m.sender_role !== 'cue';
        // 기준 요소가 사라졌으면(목록 재렌더로 떼어짐) 메뉴를 그리지 않는다 — 화면 전체를 죽이지 않는다.
        if (!moreMenu.anchorEl || !moreMenu.anchorEl.isConnected) return null;
        const rect = moreMenu.anchorEl.getBoundingClientRect();
        const MENU_W = 200;
        const MENU_H_EST = (canDeleteM ? 84 : 44) + (m.forwardable ? 42 : 0); // 항목 수 * 42 + padding
        // 자리는 공용 placeFloating(아래가 모자라면 위로 · 보이는 화면 기준 — 2026-10-27 드롭다운 잘림 통합)
        const place = placeFloating(rect, { width: MENU_W, height: MENU_H_EST }, { align: 'end', gap: 6 });
        return createPortal(
          <ToolBarMore role="menu" data-more-menu-popover="1" style={anchorStyle(place)}>
            <ToolBarMoreItem type="button" onClick={(e) => { e.stopPropagation(); setMoreMenu(null); setSelectionMode(true); setSelectedMsgIds(new Set([m.id])); }}>
              {t('chat.action.selectMulti', '여러 메시지 선택')}
            </ToolBarMoreItem>
            {m.forwardable && canForwardHere && <ToolBarMoreItem type="button" data-testid="chat-more-forward" onClick={(e) => { e.stopPropagation(); setMoreMenu(null); setForwardIds([m.id]); }}>
              {t('chat.action.forward', '전달')}
            </ToolBarMoreItem>}
            {canDeleteM && (
              <ToolBarMoreItem type="button" $danger onClick={(e) => { e.stopPropagation(); setMoreMenu(null); setConfirmDeleteId(m.id); }}>
                {t('chat.action.delete', '삭제')}
              </ToolBarMoreItem>
            )}
          </ToolBarMore>,
          document.body
        );
      })()}

      {attachRemove.dialog}
      {secretGuard.dialog}
      <ForwardFlow businessId={businessId ? Number(businessId) : null} sourceConversationId={activeConv?.id ?? null}
        messages={forwardIds ? convMessages.filter((m) => forwardIds.includes(m.id)) : null}
        onClose={() => setForwardIds(null)} onSent={exitSelection} />
      {/* 사이클 N+16-E — 메시지 삭제 확인. confirmDeleteId === -1 이면 묶음 삭제 의미. */}
      {confirmDeleteId !== null && (
        <ConfirmBackdrop onClick={() => setConfirmDeleteId(null)}>
          <ConfirmDialog onClick={(e) => e.stopPropagation()}>
            <ConfirmTitle>{t('chat.confirmDelete.title', '메시지를 삭제할까요?')}</ConfirmTitle>
            <ConfirmBody>
              {confirmDeleteId === -1
                ? t('chat.confirmDelete.bulkBody', { count: selectedMsgIds.size, defaultValue: `선택한 ${selectedMsgIds.size}개 메시지가 모두에게 안 보이게 됩니다. 첨부 파일은 그대로 보관됩니다.` })
                : t('chat.confirmDelete.singleBody', '이 메시지는 모두에게 안 보이게 됩니다. 원본은 보관되지만 채팅창엔 "삭제된 메시지" 로만 표시됩니다.')}
            </ConfirmBody>
            <ConfirmActions>
              <ConfirmCancel type="button" onClick={() => setConfirmDeleteId(null)}>
                {t('common.cancel', '취소')}
              </ConfirmCancel>
              <ConfirmDanger type="button" onClick={() => confirmDeleteId === -1 ? handleBulkDelete() : handleDelete(confirmDeleteId)}>
                {t('common.delete', '삭제')}
              </ConfirmDanger>
            </ConfirmActions>
          </ConfirmDialog>
        </ConfirmBackdrop>
      )}

      {/* 첨부 이미지 라이트박스 — 같은 메시지의 이미지들이 갤러리로 묶임 */}
      {imageLightbox}
      <AttachmentPreviewDrawer
        attachment={previewAttach}
        businessId={Number(businessId)}
        onClose={() => setPreviewAttach(null)}
        onDownload={(a) => downloadAttachment(a.id, a.original_name)}
      />
    </Container>
  );
};

export default ChatPanel;

// ─────────────────────────────────────────────
const Container = styled.main<{ $mobileHidden?: boolean }>`
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;            /* flex column 자식 (메시지 리스트) 가 줄어들 수 있게 */
  background: #FFFFFF;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  ${mediaTablet} {
    display: ${(p) => (p.$mobileHidden ? 'none' : 'flex')};
    width: 100%;
  }
  /* 모바일 키보드 대응 — 사이클 N+28 (회귀 fix):
     ChatPanel 은 부모 QTalkPage Layout (height: calc(var(--vvh) - 56px)) 안에서 flex:1 로 자동 fill.
     자식이 var(--vvh) 를 강제 적용하면 부모보다 56px 커져 InputBar 가 Layout overflow:hidden 으로 잘려 "입력란이 화면 아래로 가려짐" 회귀.
     모바일 미디어쿼리에서 height 명시 제거 — flex grow 만 의존. */
`;



// ★ 공용 규격을 **상속**한다 (2026-09-09). 여태 손으로 다시 써서 좌우 패널 밑줄이 어긋나 있었다
//   — 좌측 리스트 헤더는 60px, 이 헤더는 min-height 라 내용에 따라 61·74px 로 자랐다.
//   제목 아래 정보는 밴드2(ChatMetaBar)로 내렸으므로 이 밴드는 자랄 이유가 없다.
const HeaderBar = styled(PanelHeaderBar)``;
// 밴드2 — DetailMetaBar 상속. 정보만 담는다(액션은 밴드1).
const ChatMetaBar = styled(DetailMetaBar)<{ $collapsed: boolean; $overflowing: boolean }>`
  ${(p) => band2Css(p.$collapsed, p.$overflowing)}
  /* 폰 입력 중에는 정보 밴드(분류·소속·고객)를 접어 메시지 자리를 돌려준다 — 메일 쓰기 모드(#436)와 같은 계약 */
  @media (max-width: 768px) { body[data-keyboard-up='1'] & { display: none; } }
`;

// 좁은 폭 전용 핀 자리 — 넓은 폭에서는 리스트 헤더의 핀과 중복되므로 숨긴다.
const NarrowPinSlot = styled.span`
  display: none;
  ${mediaTablet} { display: inline-flex; align-items: center; }
`;


const ChatNameRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex-shrink: 1;
  /* ★ 줄바꿈 금지 (2026-09-02). wrap 이면 우측 패널을 열어 폭이 줄 때 뱃지·버튼이
     아래로 떨어져 **헤더가 2줄**이 되고 좌우 패널 헤더의 border-bottom 이 어긋난다
     (Irene: "헤더 2줄이 되어야 하나…. 정돈 안되어 보이는데").
     줄을 늘리는 대신 **제목을 줄인다** — 제목은 아래에서 flex-basis:0 으로 먼저 양보한다. */
  flex-wrap: nowrap;
  @media (max-width: 640px) {
    gap: 4px;
  }
`;

const ChatName = styled.h2<{ $editable: boolean }>`
  font-size: 1rem;
  font-weight: 700;
  color: #0F172A;
  margin: 0;
  letter-spacing: -0.2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  /* ★ basis 0 으로 먼저 줄어든다. content 폭을 기준으로 두면 긴 제목이 옆 요소를 밀어내
     wrap 이 없을 때 뱃지가 잘려 나간다 (memory feedback_flex_wrap_basis_not_content). */
  flex: 1 1 0;
  min-width: 0;
  ${(p) => p.$editable && `
    cursor: text;
    padding: 2px 6px;
    margin: -2px -6px;
    border-radius: 5px;
    transition: background 0.1s;
    &:hover { background: #F1F5F9; }
  `}
`;

const ChatNameInput = styled.input`
  font-size: 1rem;
  font-weight: 700;
  color: #0F172A;
  letter-spacing: -0.2px;
  padding: 2px 6px;
  margin: -2px -6px;
  background: #FFFFFF;
  border: 1px solid #14B8A6;
  border-radius: 5px;
  outline: none;
  width: 100%;
  max-width: 320px;
  box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.12);
  font-family: inherit;
`;

// '내부' 는 default 라 라벨 제거. '고객' 만 PlanQ 포인트 컬러 (coral) 로 강조.
const CustomerLink = styled.button`
  display: inline-flex; align-items: center; gap: 3px;
  padding: 2px 8px; border-radius: 999px; cursor: pointer;
  font-size: 0.6875rem; font-weight: 700;
  color: #0F766E; background: #F0FDFA; border: 1px solid #99F6E4;
  /* 제목이 먼저 줄어든다 — 이 뱃지는 안 줄어들되, 고객명이 길면 자기 안에서 자른다. */
  flex-shrink: 0; max-width: 40%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  &:hover { background: #CCFBF1; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
  span { font-size: 0.8125rem; line-height: 1; }
`;
// 내부 대화방 분류 칩 — 밴드1 제목 옆(2026-12-07). 고객 칩과 같은 모양·중립 색.
const InternalTag = styled.span`
  padding: 1px 7px;
  background: #F1F5F9;
  color: #475569;
  font-size: 0.625rem;
  font-weight: 700;
  border-radius: 10px;
  letter-spacing: 0.2px;
  flex-shrink: 0;
`;
// 대표·관리자 열람 표시 — 분류 칩과 같은 높이·글자. 폰(≤640)에선 눈 아이콘만(제목 줄 폭).
const AdminViewTag = styled.button<{ $client?: boolean }>`
  display: inline-flex; align-items: center; gap: 3px;
  padding: 1px 7px; border: 0; border-radius: 10px;
  background: #F1F5F9; color: #475569;
  font-size: 0.625rem; font-weight: 700; letter-spacing: 0.2px; line-height: 1.6;
  flex-shrink: 0; white-space: nowrap;
  cursor: ${p => (p.$client ? 'default' : 'pointer')};
  &:hover { background: ${p => (p.$client ? '#F1F5F9' : '#E2E8F0')}; }
  && svg { width: 1.1em; height: 1.1em; min-width: 1.1em; flex-shrink: 0; }
  @media (max-width: 640px) { padding: 3px 6px; }
`;
const AdminViewText = styled.span`
  @media (max-width: 640px) { display: none; }
`;
const EyeIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" /><circle cx="12" cy="12" r="3" />
  </svg>
);
const CustomerTag = styled.span`
  padding: 1px 7px;
  background: rgba(244, 63, 94, 0.10);
  color: #BE123C;
  font-size: 0.625rem;
  font-weight: 700;
  border-radius: 10px;
  letter-spacing: 0.2px;
  flex-shrink: 0;
`;

const ProjectSublabel = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.75rem;
  color: #94A3B8;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
  flex-shrink: 1;
  padding-left: 10px;
  border-left: 1px solid #E2E8F0;
  span { color: #94A3B8; }
  /* 모바일에서 구분자 제거 */
  @media (max-width: 640px) {
    padding-left: 0;
    border-left: none;
  }
`;

const SublabelIcon = styled.svg`
  width: 12px;
  height: 12px;
  color: #CBD5E1;
`;

const ProjectLink = styled.button`
  background: transparent;
  border: none;
  color: #0D9488;
  font-size: 0.6875rem;
  font-weight: 600;
  padding: 0;
  cursor: pointer;
  &:hover { text-decoration: underline; color: #0F766E; }
`;


/* 모바일 전용 채널 빠른 전환 — 채팅방 이름 아래 인라인 */

const QuickSwitchBtn = styled.button`
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  background: #F8FAFC;
  border: 1px solid #E2E8F0;
  border-radius: 14px;
  font-size: 0.6875rem;
  font-weight: 500;
  color: #64748B;
  cursor: pointer;
  transition: all 0.1s;
  white-space: nowrap;
  flex-shrink: 0;
  &:hover {
    background: #F0FDFA;
    border-color: #99F6E4;
    color: #0F766E;
  }
`;

const QuickHash = styled.span<{ $type: 'customer' | 'internal' | 'group' | 'platform' }>`
  color: ${(p) =>
    p.$type === 'customer' ? '#F59E0B' :
    p.$type === 'internal' || p.$type === 'platform' ? '#94A3B8' : '#0F766E'};
  font-weight: 700;
`;

const QuickBadge = styled.span`
  min-width: 14px;
  height: 14px;
  padding: 0 4px;
  background: #F43F5E;
  color: #FFFFFF;
  border-radius: 8px;
  font-size: 0.5625rem;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
`;

const HeaderLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1;
  min-width: 0;
`;

const HeaderRight = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
  /* ★ 액션 칸은 **줄어들지 않는다** (공용 PanelHeaderBar 의 자식 계약과 같은 규칙).
     이 값이 없어서 폭이 좁아지면 제목과 액션이 같이 줄어들었고, 아이콘 버튼이 30px 아래로
     눌렸다. 제목 쪽(HeaderLeft)이 flex:1 · min-width:0 이라 먼저 말줄임되는 것이 맞다.
     ★ 이 헤더는 공용 PanelHeaderBar 를 상속하지 않는다 — 프로젝트 부제·모바일 채널 줄이
     들어오면 자라야 해서 height 고정(60px)이 아니라 min-height 다. 그 예외는 유지하되,
     자식 계약만 표준과 맞춘다. (2026-09-06) */
  flex-shrink: 0;
`;

const MuteNoticeLine = styled.div<{ $error: boolean }>`
  padding: 6px 16px; font-size: 0.75rem; line-height: 1.4;
  color: ${(p) => (p.$error ? '#B91C1C' : '#475569')};
  background: ${(p) => (p.$error ? '#FEF2F2' : '#F8FAFC')};
  border-bottom: 1px solid #E2E8F0;
`;
const IconBtn = styled.button`
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: none;
  border-radius: 6px;
  color: #64748B;
  cursor: pointer;
  &:hover { background: #F1F5F9; color: #0F172A; }
`;
// N+93 (#9) — 새 창 분리 버튼. 데스크탑 전용 (모바일은 새창 의미 X → 숨김).
const HumanAskBtn = styled.button`
  height: 32px; padding: 0 12px; border-radius: 8px; border: 1px solid #CBD5E1; background: #fff;
  font-size: 0.75rem; font-weight: 600; color: #0F766E; cursor: pointer; white-space: nowrap;
  &:hover:not(:disabled) { border-color: #14B8A6; } &:disabled { color: #94A3B8; cursor: default; }
`;
const PopoutBtn = styled(IconBtn)`
  @media (max-width: 768px) { display: none; }
`;


// 배너 외부 wrapper — MessageList 와 동일한 연회색 배경으로 채팅 내용과 색상 일관성 유지
const CandidatesBannerWrap = styled.div`
  padding: 10px 16px 0;
  background: #F8FAFC;
`;
const CandidatesBanner = styled.div`
  padding: 10px 14px;
  background: #FFFBEB;
  border: 1px solid #FDE68A;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
`;

const BannerText = styled.div`
  font-size: 0.75rem;
  color: #92400E;
  font-weight: 500;
`;

const BannerCloseBtn = styled.button`
  display: inline-flex; align-items: center; justify-content: center;
  width: 24px; height: 24px; flex-shrink: 0;
  background: transparent; border: none; border-radius: 6px; cursor: pointer;
  color: #92400E;
  transition: background 0.12s;
  &:hover { background: rgba(146, 64, 14, 0.1); }
  &:focus-visible { outline: 2px solid #F59E0B; outline-offset: 2px; }
`;

const MessageList = styled.div`
  flex: 1;
  overflow-y: auto;
  /* #245 — 모바일 "채팅창이 좌우로 흔들린다" 의 메커니즘.
     CSS 규칙상 한 축만 auto 로 두면 **반대축 계산값이 visible → auto 로 강제**된다.
     즉 overflow-y:auto 만 선언해도 실제로는 overflow-x 도 auto 가 되어, 콘텐츠가 1px 만
     넘쳐도 채팅창 전체가 가로로 스크롤된다(트랙패드 가로휠 실측: scrollLeft 0 → 120).
     세로만 스크롤하면 되는 영역이므로 가로를 명시적으로 잠근다.
     overscroll-behavior-x:none 은 경계에서 가로 제스처가 부모/브라우저 히스토리 스와이프로
     번지는 것(elastic overscroll)까지 끊는다. */
  overflow-x: hidden;
  overscroll-behavior-x: none;
  padding: 16px;
  display: flex;
  flex-direction: column;
  /* #209 — 행 간격은 flex gap 이 아니라 각 행의 margin 이 정한다.
     gap 은 연속 메시지에도 똑같이 16px 를 강제해 연속으로 보낸 메시지가 띄엄띄엄 보이던 원인. */
  gap: 0;
  background: #F8FAFC;
  &::-webkit-scrollbar { width: 6px; }
  &::-webkit-scrollbar-thumb { background: #E2E8F0; border-radius: 3px; }
`;

const NoMsgBox = styled.div`
  padding: 40px 20px; text-align: center; color: #94A3B8; font-size: 0.8125rem;
`;
const OlderLoadingRow = styled.div`
  display: flex; align-items: center; justify-content: center; gap: 8px;
  padding: 10px 0; color: #94A3B8; font-size: 0.75rem;
`;
const OlderSpinner = styled.span`
  width: 14px; height: 14px; border-radius: 50%;
  border: 2px solid #E2E8F0; border-top-color: #14B8A6;
  display: inline-block; animation: olderSpin 0.7s linear infinite;
  @keyframes olderSpin { to { transform: rotate(360deg); } }
`;

// 사이클 N+15-C — 읽음 표시 라벨.
// 본인 메시지 우측 하단 작은 11px 톤. read=true 면 teal, false 면 회색 (Slack/iMessage 패턴).
// 영문 노트: 상대 디바이스가 알림만 받고 conv 진입 전이면 last_read_at 갱신 안 됨 → '안 읽음' 유지.
const ReadMark = styled.div<{ $read: boolean }>`
  margin-top: 2px;
  align-self: flex-end;
  font-size: 0.6875rem;
  font-weight: 500;
  color: ${(p) => (p.$read ? '#0D9488' : '#94A3B8')};
  letter-spacing: -0.1px;
`;

// 사이클 N+15-E — 스크롤-바닥 floating 버튼.
// Container 의 absolute 자식 — MessageList 위에 떠 있는 형태. 위로 240px+ 스크롤 시 등장.
// 데스크탑: 우측 하단 (InputBar 위), 모바일: 같은 위치 — InputBar 높이 + 12px 마진.
const ScrollToBottomBtn = styled.button`
  position: absolute;
  right: 18px;
  bottom: 90px;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: #FFFFFF;
  color: #334155;
  border: 1px solid #E2E8F0;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  z-index: 20;
  transition: transform 0.15s, background 0.15s, border-color 0.15s;
  animation: pq-scrolltop-in 0.18s ease-out;
  @keyframes pq-scrolltop-in {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: translateY(0); }
  }
  &:hover { background: #F8FAFC; border-color: #14B8A6; color: #0D9488; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
  @media (max-width: 640px) {
    right: 14px;
    bottom: 84px;
  }
`;
const ScrollPendingBadge = styled.span`
  position: absolute;
  top: -6px;
  right: -6px;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 10px;
  background: #F43F5E;
  color: #FFFFFF;
  font-size: 0.6875rem;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 0 0 2px #FFFFFF;
`;

// 사이클 N+15-A — 메시지 lazy-load skeleton.
// shimmer 만 사용 (pulse 안 씀 — 채팅 박스 안 노이즈 최소). 좌/우 정렬 번갈아 → 실 메시지 흐름 인상.
const SkeletonMessages = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 8px 0;
`;
const SkelMsgRow = styled.div<{ $align: 'left' | 'right' }>`
  display: flex;
  flex-direction: ${(p) => (p.$align === 'right' ? 'row-reverse' : 'row')};
  align-items: flex-start;
  gap: 12px;
  margin-top: 16px;                 /* #209 — 옛 MessageList flex gap 대체 */
  &:first-child { margin-top: 0; }
`;
const SkelMsgAvatar = styled.div`
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: linear-gradient(90deg, #F1F5F9 0%, #E2E8F0 50%, #F1F5F9 100%);
  background-size: 200% 100%;
  animation: pq-msgskel-shimmer 1.4s linear infinite;
  flex-shrink: 0;
  @keyframes pq-msgskel-shimmer {
    0% { background-position: 200% 0; }
    100% { background-position: -200% 0; }
  }
`;
const SkelMsgBubble = styled.div<{ $width: string; $mine?: boolean }>`
  width: ${(p) => p.$width};
  height: 36px;
  border-radius: 12px;
  background: linear-gradient(90deg,
    ${(p) => (p.$mine ? '#E0F7F4 0%, #CCFBF1 50%, #E0F7F4 100%' : '#F1F5F9 0%, #E2E8F0 50%, #F1F5F9 100%')});
  background-size: 200% 100%;
  animation: pq-msgskel-shimmer 1.4s linear infinite;
`;

// Hangouts/Slack 패턴 — 그룹 첫 메시지는 윗 마진 (그룹 간격), 연속(같은 발신자 + 5분 이내) 은
// 이름·시간만 숨기고 말풍선끼리 살짝 띄운다 (2026-12-15 Irene «들러붙어 … 조금 떨어지게, 시간만 안 나오게»).
const MessageItem = styled.div<{ $continuation?: boolean; $selected?: boolean; $flashing?: boolean; $copyFlash?: boolean; $pinned?: boolean; $clickable?: boolean; $mine?: boolean }>`
  position: relative;
  display: flex;
  /* 내 글은 오른쪽 — 선택 체크박스만 왼쪽에 남긴다(order) */
  ${(p) => p.$mine && `
    flex-direction: row-reverse;
    & > .pq-msg-check { order: 99; }
  `}
  gap: 12px;
  align-items: flex-start;
  /* #209 — 같은 발신자 연속 메시지(이름·시간 헤더 없음)는 한 덩어리로 붙인다.
     비연속은 28px(옛 flex gap 16 + margin 12 과 동일), 연속은 6px — 말풍선이 붙지 않게(2026-12-15) */
  margin-top: ${(p) => (p.$continuation ? '6px' : '28px')};
  padding: ${(p) => (p.$continuation ? '1px 6px' : '4px 6px')};
  margin-left: -6px;
  margin-right: -6px;
  border-radius: 8px;
  cursor: ${(p) => (p.$clickable ? 'pointer' : 'default')};
  transition: background 0.15s;
  &:first-child { margin-top: 0; }
  /* 핀 메시지 좌측 액센트 — 미세한 노란 막대 */
  ${(p) => p.$pinned && `
    box-shadow: inset ${p.$mine ? '-3px' : '3px'} 0 0 #F59E0B;
  `}
  /* 선택된 상태 */
  ${(p) => p.$selected && `
    background: rgba(20, 184, 166, 0.08);
    box-shadow: inset ${p.$mine ? '-3px' : '3px'} 0 0 #14B8A6;
  `}
  /* PinnedBar 클릭 시 잠시 강조 */
  ${(p) => p.$flashing && `
    background: rgba(245, 158, 11, 0.18);
    transition: background 0.4s;
  `}
  ${(p) => p.$copyFlash && copyFlashCss}
  /* ★ hover 로 여는 것은 **마우스 기기에서만** (2026-09-28 실측).
     폰은 탭하는 순간 :hover 가 켜진다 → 도구줄이 **손가락 바로 밑에** 나타나고, 이어지는 click 이
     메시지가 아니라 도구줄 버튼(복사·반응…)에 떨어졌다. Irene: "다른 메뉴랑 누르는게 겹쳐서 제대로
     누를 수가 없어." 조건은 위 isTouchDevice 와 **같은 술어** — (hover:none AND pointer:coarse) 만 뺀다.
     '(hover:hover),(pointer:fine)' 로 쓰면 pointer:none 환경(헤드리스 등)에서 JS 와 답이 갈린다(실측). */
  @media not all and (hover: none) and (pointer: coarse) {
    &:hover button.pq-msg-toolbar-btn { opacity: 1; }
    &:hover > .pq-msg-toolbar { opacity: 1; pointer-events: auto; transform: translateY(0); }
  }
  /* N+93 (#7) — 모바일: 간격 압축으로 채팅 더 많이 보이게 */
  @media (max-width: 640px) {
    gap: 8px;
    margin-top: ${(p) => (p.$continuation ? '6px' : '24px')};   /* 옛 gap 16 + margin 8 · 연속 6px(붙지 않게) */
    padding: ${(p) => (p.$continuation ? '0 6px' : '2px 6px')};
  }
`;

// 그룹 연속 메시지에서 Avatar 자리 차지 (들여쓰기 정렬용 빈 박스)
const AvatarSpacer = styled.div`
  width: 36px;
  height: 1px;
  flex-shrink: 0;
`;

// 사이클 N+16-D — 아바타 클릭 → 발신자 정보 popover. 시각적으로 LetterAvatar 그대로 보이도록 button 은 wrapper.
const AvatarBtn = styled.button`
  flex-shrink: 0;
  background: transparent;
  border: none;
  padding: 0;
  cursor: pointer;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.1s, box-shadow 0.15s;
  &:hover { transform: scale(1.04); box-shadow: 0 0 0 2px rgba(20,184,166,0.18); }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;

const MessageBody = styled.div<{ $mine?: boolean }>`
  flex: 1;
  min-width: 0;
  /* 내 글 — 머리줄(시간)·답장 인용·말풍선·카드·첨부·반응·읽음이 모두 오른쪽 끝에 선다 */
  ${(p) => p.$mine && `
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    & > * { max-width: 100%; }
  `}
`;

// 사이클 N+16-E — 묶음 선택 체크박스
const MsgCheckbox = styled.div.attrs({ className: 'pq-msg-check' })<{ $checked: boolean; $disabled?: boolean }>`
  width: 20px;
  height: 20px;
  border-radius: 6px;
  border: 1.6px solid ${(p) => (p.$checked ? '#14B8A6' : '#CBD5E1')};
  background: ${(p) => (p.$checked ? '#14B8A6' : 'transparent')};
  color: #FFFFFF;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 8px;
  opacity: ${(p) => (p.$disabled ? 0.4 : 1)};
  transition: background 0.15s, border-color 0.15s;
`;

// (수정됨) 라벨
const EditedMark = styled.span`
  font-size: 0.625rem;
  color: #94A3B8;
  font-style: italic;
`;

// 삭제된 메시지 placeholder (CLAUDE.md 운영 정책)
const DeletedPlaceholder = styled.div`
  font-size: 0.75rem;
  color: #94A3B8;
  font-style: italic;
  padding: 6px 12px;
  background: #F8FAFC;
  border: 1px dashed #CBD5E1;
  border-radius: 8px;
  margin-top: 4px;
  width: fit-content;
  max-width: 100%;
`;

// 인라인 편집 폼
const EditFormWrap = styled.div`
  align-self: stretch;   /* 내 글(오른쪽 정렬 열)에서도 편집칸은 폭을 다 쓴다 */
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
`;
const EditTextArea = styled.textarea`
  width: 100%;
  resize: vertical;
  min-height: 60px;
  padding: 10px 12px;
  border: 1px solid #14B8A6;
  border-radius: 8px;
  background: #FFFFFF;
  font-family: inherit;
  font-size: 0.8125rem;
  line-height: 1.5;
  color: #0F172A;
  outline: none;
  box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.1);
`;
const EditActions = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`;
const EditBtn = styled.button<{ $primary?: boolean }>`
  height: 28px;
  padding: 0 12px;
  border-radius: 6px;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid ${(p) => (p.$primary ? '#0D9488' : '#CBD5E1')};
  background: ${(p) => (p.$primary ? '#14B8A6' : '#FFFFFF')};
  color: ${(p) => (p.$primary ? '#FFFFFF' : '#334155')};
  transition: background 0.15s;
  &:hover:not(:disabled) {
    background: ${(p) => (p.$primary ? '#0D9488' : '#F8FAFC')};
  }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
const EditHint = styled.span`
  font-size: 0.6875rem;
  color: #94A3B8;
  margin-left: auto;
`;

// 도구줄 세로 자리 — 기본은 메시지 위 끝(데스크탑)·아래 끝(터치 — CSS 와 같은 (hover:none) 술어). 긴 메시지라 그 끝이 목록 밖(스크롤에 가림)이면
// 보이는 목록 끝 안쪽에 붙잡는다(Slack 방식). 메시지 밖으로는 나가지 않는다.
// (2026-12-01 Irene «내용이 길면 있는지 모르게 맨 위에 떠버려서 못 봐»)
function placeMsgToolbar(item: HTMLElement, mine: boolean) {
  const tb = item.querySelector<HTMLElement>(':scope > .pq-msg-toolbar');
  if (!tb) return;
  let list: HTMLElement | null = item.parentElement;
  while (list && getComputedStyle(list).overflowY !== 'auto' && getComputedStyle(list).overflowY !== 'scroll') list = list.parentElement;
  const ir = item.getBoundingClientRect();
  const h = tb.offsetHeight;
  const pad = 4;
  if (list && h > 0) {
    const lr = list.getBoundingClientRect();
    const touch = window.matchMedia('(hover: none)').matches;
    if (!touch && ir.top < lr.top + pad) {
      // 마우스를 올린 동안 도구줄 위 끝 = top 자리(MessageItem :hover 가 translateY(0)) — 보이는 위 끝 바로 아래, 메시지 아래는 넘지 않게
      const top = Math.min(lr.top + pad - ir.top, ir.height - h);
      item.style.setProperty('--pq-tb-top', `${Math.round(top)}px`);
    } else item.style.removeProperty('--pq-tb-top');
    if (touch && ir.bottom > lr.bottom - pad) {
      const bottom = Math.min(ir.bottom - lr.bottom + pad, ir.height - h); // floatplace-ok: 떠 있는 창이 아니라 메시지 줄 안 absolute 도구줄의 세로 자리(목록 경계 안에 붙잡기)
      item.style.setProperty('--pq-tb-bottom', `${Math.round(Math.max(2, bottom))}px`);
    } else item.style.removeProperty('--pq-tb-bottom');
  }
  if (mine) placeMineToolbar(item, tb);
}

// 내 글 도구줄 자리 — 말풍선(머리줄·인용·첨부·반응 포함) 왼쪽 끝 바로 옆. 들어갈 자리가 없으면 변수를 지워 줄 왼쪽 끝으로.
function placeMineToolbar(item: HTMLElement, tb: HTMLElement) {
  const body = item.querySelector<HTMLElement>(':scope > [data-msg-body]');
  if (!body) return;
  let contentLeft = Infinity;
  for (const c of Array.from(body.children)) {
    const r = c.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) contentLeft = Math.min(contentLeft, r.left);
  }
  const ir = item.getBoundingClientRect();
  const gap = 8;
  if (Number.isFinite(contentLeft) && contentLeft - gap - tb.offsetWidth >= ir.left + gap) {
    item.style.setProperty('--pq-mine-tb-left', 'auto');
    item.style.setProperty('--pq-mine-tb-right', `${Math.round(ir.right - contentLeft + gap)}px`);
  } else {
    item.style.removeProperty('--pq-mine-tb-left');
    item.style.removeProperty('--pq-mine-tb-right');
  }
}

// hover toolbar (Slack 패턴). MessageItem 우측 상단 absolute, hover 시 등장.
// 터치(hover:none)는 tap-to-reveal — $touchActive(탭된 메시지)일 때만 노출.
const MessageToolbar = styled.div.attrs({ className: 'pq-msg-toolbar' })<{ $touchActive?: boolean; $pinnedOpen?: boolean; $mine?: boolean }>`
  position: absolute;
  top: var(--pq-tb-top, 0);
  /* 내 글은 말풍선이 오른쪽이라 도구줄을 **말풍선 바로 왼쪽**에 둔다(글·시간을 덮지 않게).
     자리는 placeMineToolbar 가 마우스를 올릴 때 재서 변수로 준다 — 자리가 모자라면 줄 왼쪽 끝(옛 자리).
     (2026-11-30 Irene «내 메시지는 우측인데 마우스오버 기능은 그대로 좌측에 있어서 이상해») */
  ${(p) => (p.$mine ? 'left: var(--pq-mine-tb-left, 8px); right: var(--pq-mine-tb-right, auto);' : 'right: 8px;')}
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  gap: 1px;
  background: #FFFFFF;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
  padding: 2px;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.15s, transform 0.15s;
  z-index: 5;
  /* 반응 팝오버가 열린 동안은 마우스가 도구줄을 벗어나도 기준(😊)이 사라지지 않게 */
  ${(p) => (p.$pinnedOpen ? 'opacity: 1; pointer-events: auto;' : '')}
  @media (hover: none) {
    /* N+93 — 터치 기기(마우스 없음): tap-to-reveal. 평소엔 숨김(opacity 0)이라 글 안 가림,
       메시지 탭 시 그 메시지만 우측 하단 컴팩트 오버레이로 노출. (max-width:640px) 제거 —
       좁은 데스크탑 팝아웃 창은 마우스가 있어 hover 동작 유지. */
    position: absolute;
    top: auto;
    bottom: var(--pq-tb-bottom, 2px);
    ${(p) => (p.$mine ? 'left: var(--pq-mine-tb-left, 4px); right: var(--pq-mine-tb-right, auto);' : 'right: 4px;')}
    transform: none;
    margin-top: 0;
    opacity: ${(p) => (p.$touchActive ? 1 : 0)};
    pointer-events: ${(p) => (p.$touchActive ? 'auto' : 'none')};
    background: rgba(255, 255, 255, 0.96);
    border: 1px solid #E2E8F0;
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.16);
    padding: 1px;
    gap: 0;
    transition: opacity 0.12s;
    /* 손가락 목표 — 28px 는 이웃 버튼과 겹쳐 눌렸다(운영 신고 2026-09-28) */
    & > button { width: 36px; height: 36px; }
  }
`;
const ToolBarBtn = styled.button<{ $active?: boolean; $tone?: 'idle' | 'ok' | 'fail' }>`
  position: relative;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 6px;
  background: ${(p) => (p.$active ? '#F0FDFA' : 'transparent')};
  color: ${(p) => (p.$active ? '#0F766E' : '#64748B')};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
  &:hover { background: #F1F5F9; color: #0F172A; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 1px; }
  ${(p) => copyBtnTone(p.$tone || 'idle')}
`;
// 사이클 N+16-F — portal 렌더, fixed 좌표는 inline style 로 주입. 최상단 stacking.
const ToolBarMore = styled.div`
  min-width: 200px;
  max-width: 240px;
  background: #FFFFFF;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.16);
  padding: 4px;
  z-index: 2400;
  animation: pq-toolbar-more-in 0.12s ease-out;
  @keyframes pq-toolbar-more-in {
    from { opacity: 0; transform: translateY(-4px); }
    to { opacity: 1; transform: translateY(0); }
  }
`;
const ToolBarMoreItem = styled.button<{ $danger?: boolean }>`
  display: block;
  width: 100%;
  text-align: left;
  padding: 8px 12px;
  background: transparent;
  border: none;
  border-radius: 6px;
  font-size: 0.8125rem;
  font-weight: 500;
  color: ${(p) => (p.$danger ? '#B91C1C' : '#334155')};
  cursor: pointer;
  transition: background 0.1s;
  &:hover { background: ${(p) => (p.$danger ? '#FEF2F2' : '#F8FAFC')}; }
`;


// SelectionBar — 묶음 선택 모드 상단 액션 바
const SelectionBar = styled.div`
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 16px;
  background: #F0FDFA;
  border-bottom: 1px solid #99F6E4;
`;
const SelectionCount = styled.span`
  font-size: 0.75rem;
  font-weight: 700;
  color: #0F766E;
`;
const SelectionActions = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
`;
const SelectionBtn = styled.button<{ $danger?: boolean; $tone?: 'idle' | 'ok' | 'fail' }>`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border-radius: 6px;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid ${(p) => (p.$danger ? '#FCA5A5' : '#CBD5E1')};
  background: #FFFFFF;
  color: ${(p) => (p.$danger ? '#B91C1C' : '#334155')};
  transition: background 0.15s, border-color 0.15s;
  &:hover:not(:disabled) {
    background: ${(p) => (p.$danger ? '#FEF2F2' : '#F8FAFC')};
    border-color: ${(p) => (p.$danger ? '#DC2626' : '#94A3B8')};
  }
  &:disabled { opacity: 0.4; cursor: not-allowed; }
  ${(p) => copyBtnTone(p.$tone || 'idle')}
`;
const SelectionCancel = styled.button`
  height: 30px;
  padding: 0 12px;
  background: transparent;
  border: none;
  font-size: 0.75rem;
  font-weight: 600;
  color: #64748B;
  cursor: pointer;
  border-radius: 6px;
  &:hover { background: #FFFFFF; color: #0F172A; }
`;

const ConfirmBackdrop = styled.div`
  position: fixed; inset: var(--pq-popup-top, 0px) 0 0;
  background: rgba(15, 23, 42, 0.35);
  z-index: 2500;
  display: flex; align-items: center; justify-content: center;
  padding: 20px;
`;
const ConfirmDialog = styled.div`
  background: #FFFFFF;
  border-radius: 12px;
  width: 100%;
  max-width: 420px;
  padding: 20px 22px;
  box-shadow: 0 20px 50px rgba(15, 23, 42, 0.2);
  display: flex; flex-direction: column; gap: 12px;
`;
const ConfirmTitle = styled.div`
  font-size: 0.9375rem; font-weight: 700; color: #0F172A;
`;
const ConfirmBody = styled.div`
  font-size: 0.8125rem; color: #475569; line-height: 1.55;
`;
const ConfirmActions = styled.div`
  display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px;
`;
const ConfirmCancel = styled.button`
  height: 36px; padding: 0 14px;
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px;
  font-size: 0.8125rem; font-weight: 600; color: #475569; cursor: pointer;
  &:hover { background: #F8FAFC; }
`;
const ConfirmDanger = styled.button`
  height: 36px; padding: 0 14px;
  background: #DC2626; border: none; border-radius: 8px;
  font-size: 0.8125rem; font-weight: 700; color: #FFFFFF; cursor: pointer;
  &:hover { background: #B91C1C; }
`;

const MessageHeader = styled.div`
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 4px;
`;

const PresenceDot = styled.span`
  width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; display: inline-block; align-self: center;
  box-shadow: 0 0 0 1.5px #FFFFFF;
`;
const SenderName = styled.button`
  /* 사이클 N+15-E — 발신자 이름 클릭 시 유저 정보 popover. button 으로 변경 (a11y + hover 영향). */
  background: transparent;
  border: none;
  padding: 0;
  font-size: 0.8125rem;
  font-weight: 600;
  color: #0F172A;
  font-family: inherit;
  cursor: pointer;
  text-align: left;
  transition: color 0.15s;
  &:hover { color: #0D9488; text-decoration: underline; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; border-radius: 4px; }
`;

const TimeStamp = styled.span`
  font-size: 0.6875rem;
  color: #94A3B8;
`;

// 게스트 뱃지 — 링크로 들어온 상대. Cue(그라데이션)와 구별되게 중립 회색 외곽선으로,
// "사람이긴 한데 우리가 신원을 보증하지 않는다" 를 보여준다 (#259).
const GuestBadge = styled.span`
  font-size: 0.625rem;
  font-weight: 700;
  padding: 1px 6px;
  background: #F1F5F9;
  color: #475569;
  border: 1px solid #CBD5E1;
  border-radius: 10px;
  letter-spacing: 0.3px;
`;

const CueBadge = styled.span`
  font-size: 0.625rem;
  font-weight: 700;
  padding: 1px 6px;
  background: linear-gradient(135deg, #F43F5E 0%, #C026D3 100%);
  color: #FFFFFF;
  border-radius: 10px;
  letter-spacing: 0.3px;
`;

// 메시지 본문 안 URL 자동링크 — Primary teal, hover 시 진하게. word-break 강제 (긴 URL 줄바꿈)
// (MsgLink 는 utils/linkify 의 AutoLink 로 이관 — 링크 모양이 채팅·댓글에서 갈리지 않게)

// 말풍선 — 내 글 옅은 민트(#E0F7F4) · 상대 글 옅은 회색(#F1F5F9). 로딩 뼈대(SkelMsgBubble)·게스트 화면과 같은 규칙.
//   폭은 글 길이만큼(fit-content), 최대 75%(폰 85%) — 좌우가 한눈에 갈린다.
const MessageText = styled.div<{ $question: boolean; $mine?: boolean }>`
  font-size: 0.875rem;
  color: #1E293B;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
  /* 공백 없는 긴 문자열(URL 등)도 강제 줄바꿈 → 모바일 가로 스크롤 차단 */
  overflow-wrap: anywhere;
  width: fit-content;
  max-width: 75%;
  padding: 7px 12px;
  border-radius: 12px;
  background: ${(p) => (p.$mine ? '#E0F7F4' : '#F1F5F9')};
  @media (max-width: 640px) { max-width: 85%; }
  /* 질문(빨간 박스)은 앞뒤 말풍선과 위아래로 조금 띄운다 — 연속 글은 줄 간격이 1px 라
     박스가 위·아래 말풍선에 붙어 보였다(2026-12-14 Irene «위아래 조금여백 … 붙어버려»). */
  ${(p) => p.$question && `
    margin: 6px 0;
    padding: 10px 12px;
    background: #FFF1F2;
    ${p.$mine ? 'border-right' : 'border-left'}: 3px solid #F43F5E;
    border-radius: 6px;
  `}
`;

// 번역 표시 — Conversation.translation_enabled 일 때 발송 시점에 캐시된 번역.
// 원문 아래에 옅은 톤으로 표시 (Q note 패턴).
const TranslatedText = styled.div`
  margin-top: 4px;
  padding: 6px 10px;
  font-size: 0.8125rem;
  color: #64748B;
  background: #F8FAFC;
  border-left: 2px solid #CBD5E1;
  border-radius: 6px;
  line-height: 1.5;
  white-space: pre-wrap;
  /* #245 — pre-wrap 만으로는 공백 없는 장문 토큰(긴 URL·로그 한 줄)이 안 접힌다.
     MessageText 는 이 두 줄을 갖고 있는데 여기만 빠져 있었다(잠복). 가로 오버플로 실측 10~62px. */
  word-break: break-word;
  overflow-wrap: anywhere;
`;

// 문서 카드 (kind='card', card_type='post')
const DocCard = styled.button`
  all: unset; cursor: pointer; display: flex; align-items: center; gap: 10px;
  padding: 10px 12px; max-width: 380px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px;
  transition: background 0.15s, border-color 0.15s, transform 0.15s;
  &:hover { background: #F0FDFA; border-color: #14B8A6; transform: translateY(-1px); }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;
const SignCard = styled.div`
  display: flex; align-items: center; gap: 10px;
  padding: 10px 12px; max-width: 380px;
  background: linear-gradient(135deg, #F0FDFA 0%, #FFF7ED 100%);
  border: 1px solid #14B8A6; border-radius: 10px; cursor: pointer;
  transition: border-color 0.15s, transform 0.15s, box-shadow 0.15s;
  &:hover { border-color: #0D9488; transform: translateY(-1px); box-shadow: 0 4px 12px rgba(20,184,166,0.15); }
`;
const InvoiceCard = styled.button<{ $paid: boolean; $notified: boolean; $canceled: boolean }>`
  all: unset; cursor: pointer; display: flex; align-items: center; gap: 10px;
  padding: 10px 12px; max-width: 380px;
  background: ${p => p.$paid ? '#F0FDF4' : p.$notified ? '#FFFBEB' : '#F8FAFC'};
  border: 1px solid ${p => p.$paid ? '#86EFAC' : p.$notified ? '#FCD34D' : '#E2E8F0'};
  border-radius: 10px;
  opacity: ${p => p.$canceled ? 0.6 : 1};
  transition: background 0.15s, border-color 0.15s, transform 0.15s;
  &:hover { transform: translateY(-1px); border-color: ${p => p.$paid ? '#22C55E' : p.$notified ? '#F59E0B' : '#0D9488'}; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;
const InvCardIcon = styled.span<{ $paid: boolean; $notified: boolean }>`
  width: 36px; height: 36px; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: #fff;
  color: ${p => p.$paid ? '#15803D' : p.$notified ? '#B45309' : '#0F766E'};
  border: 1px solid ${p => p.$paid ? '#86EFAC' : p.$notified ? '#FCD34D' : '#E2E8F0'};
  border-radius: 8px;
`;
const InvCardSub = styled.span`
  font-size: 0.6875rem; color: #64748B; font-weight: 500;
  font-variant-numeric: tabular-nums;
`;
const InvCardStatus = styled.span<{ $paid: boolean; $notified: boolean; $canceled: boolean }>`
  font-size: 0.6875rem; font-weight: 700;
  color: ${p => p.$paid ? '#15803D' : p.$canceled ? '#94A3B8' : p.$notified ? '#B45309' : '#0F766E'};
`;
const SignCardIcon = styled.span`
  width: 36px; height: 36px; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: #fff; color: #0F766E; border: 1px solid #14B8A6; border-radius: 8px;
`;
const DocCardIcon = styled.span`
  width: 36px; height: 36px; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: #fff; color: #0F766E; border: 1px solid #E2E8F0; border-radius: 8px;
`;
const TaskCardStatus = styled.span<{ $bg: string; $fg: string }>`
  display:inline-block;font-size:0.625rem;font-weight:700;padding:1px 6px;border-radius:999px;
  background:${p => p.$bg};color:${p => p.$fg};`;
const CardNote = styled.div`
  margin-top: 6px; padding: 8px 10px;
  font-size: 0.8125rem; color: #334155; line-height: 1.5;
  background: #fff; border-left: 3px solid #14B8A6; border-radius: 0 6px 6px 0;
  /* #245 — 줄바꿈 가드 부재(잠복). 장문 토큰이 카드를 밀어 가로 오버플로를 만든다. */
  word-break: break-word; overflow-wrap: anywhere;
`;

const SourceBox = styled.div`
  margin-top: 6px;
  padding: 8px 10px;
  background: #F8FAFC;
  border: 1px solid #E2E8F0;
  border-radius: 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
`;
const SourceLabel = styled.div`
  font-size: 0.625rem;
  font-weight: 700;
  color: #94A3B8;
  text-transform: uppercase;
  letter-spacing: 0.5px;
`;
const SourceItem = styled.div`
  font-size: 0.6875rem;
  color: #475569;
`;

// Cue 답변 평가 — 사이클 N+27 Phase 5-4
const CueRatingRow = styled.div`
  display: inline-flex; align-items: center; gap: 6px;
  margin-top: 6px;
`;
const CueRatingLabel = styled.span`
  font-size: 0.6875rem; color: #94A3B8; font-weight: 500;
`;
const CueRatingBtn = styled.button<{ $active?: boolean; $danger?: boolean }>`
  width: 24px; height: 24px; padding: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: ${p => p.$active ? (p.$danger ? '#FEE2E2' : '#F0FDFA') : 'transparent'};
  color: ${p => p.$active ? (p.$danger ? '#DC2626' : '#0F766E') : '#94A3B8'};
  border: 1px solid ${p => p.$active ? (p.$danger ? '#FECACA' : '#CCFBF1') : '#E2E8F0'};
  border-radius: 4px; cursor: pointer;
  transition: background 0.12s, color 0.12s, border-color 0.12s;
  &:hover { background: ${p => p.$danger ? '#FEF2F2' : '#F0FDFA'}; color: ${p => p.$danger ? '#DC2626' : '#0F766E'}; }
  &:focus-visible { outline: 2px solid rgba(20,184,166,0.4); outline-offset: 1px; }
`;

const CueDraftCard = styled.div<{ $locked: boolean }>`
  margin-top: 10px;
  padding: 12px;
  background: ${(p) => (p.$locked ? '#F8FAFC' : '#FFF1F2')};
  border: 1px solid ${(p) => (p.$locked ? '#E2E8F0' : '#FECDD3')};
  border-radius: 10px;
  ${(p) => p.$locked && 'opacity: 0.7;'}
`;

const DraftHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
`;

const DraftLabel = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.6875rem;
  font-weight: 700;
  color: #9F1239;
  text-transform: uppercase;
  letter-spacing: 0.5px;
`;

const DraftDot = styled.span`
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #F43F5E;
  animation: pulse 2s infinite;
  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.4; }
  }
`;

const Confidence = styled.span`
  padding: 1px 6px;
  background: #FECDD3;
  border-radius: 8px;
  font-size: 0.625rem;
`;

const LockInfo = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.625rem;
  color: #94A3B8;
  font-weight: 500;
`;

const LockDot = styled.span`
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #F59E0B;
`;

const DraftBody = styled.div`
  font-size: 0.8125rem;
  color: #1E293B;
  line-height: 1.5;
  margin-bottom: 8px;
  /* 초안 본문의 줄바꿈을 그대로 — 수정 칸(textarea)과 같은 모양으로 보이게 */
  white-space: pre-wrap;
  overflow-wrap: anywhere;
`;

const DraftEditArea = styled.textarea`
  width: 100%;
  font-size: 0.8125rem;
  color: #1E293B;
  line-height: 1.5;
  margin-bottom: 8px;
  padding: 8px 10px;
  border: 1px solid #FECDD3;
  border-radius: 6px;
  background: #FFFFFF;
  resize: vertical;
  font-family: inherit;
  &:focus {
    outline: none;
    border-color: #F43F5E;
    box-shadow: 0 0 0 3px rgba(244, 63, 94, 0.1);
  }
`;

const DraftSource = styled.div`
  font-size: 0.6875rem;
  color: #9F1239;
  margin-bottom: 8px;
  padding: 4px 8px;
  background: #FFE4E6;
  border-radius: 4px;
  display: inline-block;
`;

const DraftActions = styled.div`
  display: flex;
  gap: 6px;
`;

const DraftBtn = styled.button<{ $primary?: boolean; $ghost?: boolean }>`
  padding: 5px 12px;
  font-size: 0.6875rem;
  font-weight: 600;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.1s;
  ${(p) => p.$primary ? `
    background: #F43F5E;
    color: #FFFFFF;
    border: none;
    &:hover:not(:disabled) { background: #E11D48; }
  ` : p.$ghost ? `
    background: transparent;
    color: #94A3B8;
    border: none;
    &:hover:not(:disabled) { color: #475569; }
  ` : `
    background: #FFFFFF;
    color: #9F1239;
    border: 1px solid #FECDD3;
    &:hover:not(:disabled) { background: #FFE4E6; }
  `}
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;

// #68 — @멘션 강조 + 자동완성 드롭다운
const MentionDropdown = styled.div`
  position: absolute;
  left: 16px;
  bottom: calc(100% + 6px);
  z-index: 30;
  min-width: 200px; max-width: 320px;
  background: #FFFFFF;
  border: 1px solid #E2E8F0;
  border-radius: 12px;
  box-shadow: 0 4px 16px rgba(15,23,42,0.12);
  padding: 6px;
  display: flex; flex-direction: column; gap: 2px;
  max-height: 220px; overflow-y: auto;
  @media (max-width: 640px) { left: 12px; right: 12px; max-width: none; }
`;
const MentionItem = styled.button<{ $active: boolean }>`
  all: unset; box-sizing: border-box; cursor: pointer;
  display: flex; align-items: center; gap: 8px;
  padding: 7px 10px; border-radius: 8px;
  font-size: 0.8125rem; color: #0F172A;
  background: ${(p) => (p.$active ? '#F0FDFA' : 'transparent')};
  &:hover { background: #F0FDFA; }
  span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
`;
const SharedBand = styled.div`
  margin: 0 0 8px; padding: 8px 12px; border-radius: 8px;
  background: #F0FDFA; border: 1px solid #99F6E4; color: #0F766E;
  font-size: 0.8125rem; font-weight: 600; line-height: 1.4;
`;
const InputBar = styled.div`
  position: relative;
  border-top: 1px solid #E2E8F0;
  padding: 10px 16px 14px;
  background: #FFFFFF;
  flex-shrink: 0;
  /* iOS 노치/홈 인디케이터 영역 보호 + 키보드 위에 안전하게 떠 있게.
     N+93 — 데스크탑 입력란이 화면 하단에 너무 붙어 보인다는 호소 → 하단 여백 확대(14→20). */
  padding-bottom: max(20px, var(--pq-safe-bottom, 0px));
  @media (max-width: 640px) {
    padding: 8px 12px;
    padding-bottom: max(8px, var(--pq-safe-bottom, 0px));
  }
  /* 사이클 N+15-B — 모바일 키보드 up 시 safe-area 무시. 일부 iOS 가 키보드 위에서도 34px 잔존하는 버그 회피.
     InputBar 가 키보드에 딱 붙어 Hangouts/iMessage 와 동일한 인상. */
  body[data-keyboard-up="1"] & {
    padding-bottom: 6px;
  }
`;

const InputToolbar = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
`;







const CueBadgeInline = styled.button`
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  background: #FFF1F2;
  color: #9F1239;
  border: 1px solid #FECDD3;
  border-radius: 12px;
  font-size: 0.6875rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s;
  &:hover { background: #FFE4E6; }
`;

const InputWrap = styled.div`
  display: flex;
  align-items: flex-end;
  gap: 8px;
  padding: 8px 10px;
  /* 폰 — 버튼 3개(+ · 😊 · 보내기, 44×3=132)가 이미 폭을 크게 쓴다. 실측 입력칸이 181px(화면의 48%)이었다.
     여백을 줄여 그만큼 입력칸에 돌려준다(버튼 크기는 터치 타겟이라 줄이지 않는다).
     파일·명함 등 기능이 늘어도 버튼은 늘리지 않는다 — + 메뉴에 항목으로 넣는다(2026-10-23). */
  @media (max-width: 640px) { gap: 4px; padding: 6px 8px; }
  background: #F8FAFC;
  border: 1px solid #E2E8F0;
  border-radius: 10px;
  &:focus-within {
    border-color: #14B8A6;
    background: #FFFFFF;
    box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.1);
  }
`;

/* «+»·😊 두 버튼 묶음 — 버튼 칸을 좁히고 서로 붙인다(2026-10-26, Irene «좌측 아이콘 두개가 서로 너무 멀리 …
   불필요한 공백차지가 너무 커»). 36/44 정사각 칸 + 줄 간격이라 아이콘 사이가 25~33px 비어 보였다.
   높이(터치 44)는 그대로 두고 폭만 줄인다 — 폭 36 은 반응형 원칙 2 의 최소 터치 타겟. */
const InputTools = styled.div`
  display: flex;
  align-items: flex-end;
  flex-shrink: 0;
  gap: 0;
  & > * > button { width: 30px; }
  @media (max-width: 1024px) { & > * > button { width: 36px; } }
`;

const TextInput = styled.textarea`
  flex: 1;
  border: none;
  background: transparent;
  resize: none;
  font-size: 0.875rem;
  /* iOS 는 font-size < 16px 인 input 포커스 시 자동 줌(화면 확대) → 키보드 뜰 때 레이아웃 튐.
     모바일/태블릿에선 16px 로 올려 자동 줌 차단 (데스크탑은 14px 유지). */
  @media (max-width: 1024px) { font-size: 1rem; }
  line-height: 1.45;
  color: #0F172A;
  font-family: inherit;
  padding: 4px 0;
  /* N+63 — min-height 명시. scrollHeight 만 의존하면 빈 input + 긴 placeholder 가
     1줄 wrap 으로 가려지는 회귀 차단. line-height 1.45 × 2줄 + padding 8 ≈ 46px.
     입력 시 useLayoutEffect 가 max(46, min(scrollHeight, 120)) 로 동작. */
  min-height: 46px;
  /* 운영 #398 — 모바일에서 버튼은 44px 인데 이 칸은 46+padding 8 = 54px 이라
     같은 줄에서 10px 이 어긋났다(실측). 아이콘은 아래, 글자는 위로 보이는 정체.
     버튼 높이(44) − 세로 padding(8) = 36 으로 맞추면 1줄일 때 정확히 한 줄에 선다.
     2줄 이상은 종전대로 scrollHeight 로 자란다(입력 공간은 줄지 않는다). */
  @media (max-width: 1024px) { min-height: 36px; }
  max-height: 120px;
  &:focus { outline: none; }
  &::placeholder { color: #94A3B8; line-height: 1.45; }
`;

const SendBtn = styled.button`
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: #0D9488;
  color: #FFFFFF;
  border: none;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  touch-action: manipulation;
  /* 모바일 터치 타겟 44px 확보 */
  @media (max-width: 1024px) { width: 44px; height: 44px; }
  &:hover:not(:disabled) { background: #0F766E; }
  &:disabled { background: #E2E8F0; color: #94A3B8; cursor: not-allowed; }
`;

// ─── 첨부 UI ───
const StagedRow = styled.div`
  display: flex; flex-wrap: wrap; gap: 6px;
  justify-content: flex-start;
  /* InputWrap 의 콘텐츠 시작 x 와 정확히 맞춤: InputBar(좌16px) + InputWrap border(1px) + InputWrap padding-left(10px) = 27px.
     StagedRow 자체는 InputBar 자식이므로 좌16px 은 이미 적용됨 → 추가로 11px(border+padding) 만큼만 들여쓰기. */
  padding: 8px 11px 10px;
  border-bottom: 1px solid #F1F5F9;
`;
const StagedChip = styled.div`
  /* chip 자체의 좌측 padding 을 0 으로 — 아이콘이 InputWrap 콘텐츠 좌측과 시각적으로 정렬되도록 */
  display: inline-flex; align-items: center; gap: 6px; padding: 4px 8px 4px 6px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 6px;
  font-size: 0.6875rem; color: #475569; max-width: 220px;
  min-width: 0;
`;
const StagedName = styled.span`white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 140px; text-align: left;`;
const StagedSize = styled.span`color: #94A3B8; font-size: 0.625rem;`;
const ExistingDot = styled.span`
  width: 6px; height: 6px; border-radius: 50%;
  background: #14B8A6; flex-shrink: 0;
`;
const PostDot = styled.span`
  width: 6px; height: 6px; border-radius: 50%;
  background: #F43F5E; flex-shrink: 0;
`;
const ErrorDot = styled.span`
  width: 6px; height: 6px; border-radius: 50%;
  background: #EF4444; flex-shrink: 0;
`;
// 업로드 실패 — 에러 메시지를 chip 안에 명시적으로 노출 (모바일에선 hover 가 없어 title 만으론 부족)
const UploadErrorChip = styled.div`
  display: inline-flex; align-items: flex-start; gap: 8px;
  padding: 6px 8px 6px 10px;
  background: #FEF2F2; border: 1px solid #FECACA; border-radius: 6px;
  color: #B91C1C; font-size: 0.6875rem;
  min-width: 0; max-width: 320px;
`;
const UploadErrorBody = styled.div`
  display: flex; flex-direction: column; gap: 2px;
  min-width: 0; flex: 1;
`;
const UploadErrorName = styled.span`
  font-weight: 600; color: #991B1B;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  max-width: 240px;
`;
const UploadErrorMsg = styled.span`
  color: #B91C1C; line-height: 1.4;
  white-space: normal; word-break: keep-all;
`;
const UploadSpinner = styled.span`
  width: 10px; height: 10px; border-radius: 50%;
  border: 2px solid #CBD5E1; border-top-color: #14B8A6;
  animation: spin 0.8s linear infinite; flex-shrink: 0;
  @keyframes spin { to { transform: rotate(360deg); } }
`;
const DropOverlay = styled.div`
  position: absolute; inset: 0; z-index: 20;
  display: flex; align-items: center; justify-content: center;
  background: rgba(20, 184, 166, 0.06);
  border: 2px dashed #14B8A6; border-radius: 8px;
  pointer-events: none;
  font-size: 0.875rem; font-weight: 600; color: #0F766E;
`;
const StagedX = styled.button`
  background: transparent; border: none; color: #94A3B8; cursor: pointer;
  font-size: 0.875rem; line-height: 1; padding: 0 2px;
  &:hover { color: #DC2626; }
`;

// 첨부 줄 모양(AttachRow·AttachImageBtn·AttachFileLink …)은 ./chatAttachStyles 로 옮겼다(2026-12-14 god-file 래칫)

// #449 D1 — [상담으로 보내기] 실패 사유 한 줄(메시지 아래)
const PromoteErrLine = styled.div`
  margin-top: 4px; font-size: 0.75rem; color: #B91C1C; line-height: 1.4;
`;

import { actsAsPlatformAdmin } from '../../utils/platformRole';