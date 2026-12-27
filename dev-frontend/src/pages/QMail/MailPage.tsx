// autosave-exempt: ✓ 뱃지 대신 **상태줄**로 말한다(DraftStatusLine).
//   초안 저장의 대상은 컨트롤 하나가 아니라 **폼 전체**(받는사람·제목·본문·첨부)라,
//   어느 칸에 배지를 붙여도 "이 칸이 저장됐다" 는 거짓이 된다. 폼 단위는 줄이 맞다(Q docs 와 같은 모양).
//   실패도 말한다 — 여태 `.catch(() => {})` 로 삼켜서 쓰던 글이 저장 안 돼도 아무 표시가 없었다.
// Q mail M2 — 인박스 read-only UI (사이클 N+75-D 박제)
//
// 3컬럼 구조 (Q_MAIL_SPEC §4.1 정합):
//   좌: MailFolderTree (폴더 선택 — 답변필요/인박스/스팸/보관)
//   중: MailThreadList (스레드 리스트 — 필터된 결과 + pagination)
//   우: MailThreadDetail (스레드 상세 — 모든 message + iframe sandbox HTML)
//
// read-only: 답장/전송 X (M3 후속), 라벨/스타/할당 X (M3 후속)
// 가능: 폴더 전환, 스레드 조회, 읽음 처리 (open 시 자동), 스팸 마킹

import { scopedStorage } from '../../services/accounts';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useTabTitle } from '../../hooks/useTabTitle';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import { plainToHtml } from '../../utils/plainToHtml';
import { takeVoiceHandoff, type VoiceHandoff } from '../../utils/voiceHandoff';
import PageShell from '../../components/Layout/PageShell';
import PanelHeader, { PanelTitle, PanelSubTitle, PanelMetaTitle, DetailMetaBar, DetailMetaLeft, DetailMetaRight, PanelBackButton } from '../../components/Layout/PanelHeader';
import { DetailHeadBar, DetailHeadMain, DetailHeadTitle, DetailHeadMeta, DetailHeadActions, fitHeadActions, useElementWidth } from '../../components/Layout/DetailHead';
import OverflowMenu, { type OverflowItem } from '../../components/Common/OverflowMenu';
import MailAttachmentsMenu from './MailAttachmentsMenu';
import ChipPopover from '../../components/Common/ChipPopover';
import MailReplyOwnerChip from './MailReplyOwnerChip';
import MailReadStatusChip from './MailReadStatusChip';
import DetailFallback from '../../components/Common/DetailFallback';
import type { DetailStatus } from '../../hooks/useDetailResource';
import { findOtherWorkspaceOf } from '../../utils/workspaceMatch';
import { PanelGridLayout, CollapsibleSidebar, SidebarBackdrop, Panel } from '../../components/Layout/PanelLayout';
import { actsAsPlatformAdmin } from '../../utils/platformRole';
import { useAuth, apiFetch } from '../../contexts/AuthContext';
import { fetchMembers } from '../../services/memberList';
import MailImpersonationNote from './MailImpersonationNote';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { useReallyVisible } from '../../contexts/TabActiveContext';
import { joinRoom, leaveRoom, onSocket, getSocket } from '../../services/socket';
import RichEditor from '../../components/Common/RichEditor';
import FocusBlock, { useFocusBlock, FocusBlockToggle } from '../../components/Common/FocusBlock';
import AttachmentField from '../../components/Common/AttachmentField';
import ActionButton from '../../components/Common/ActionButton';
import PlanQSelect from '../../components/Common/PlanQSelect';
import { uploadMyFile } from '../../services/files';
import { markMailReview, type MailMarkLearning } from '../../services/mail';
import { MailLearnBar, useMailRowTask, type LearnNote } from './MailRowNotes';
import MailContextPanel, { requestExtractTasks } from './MailContextPanel';
import { PanelCueToggle, setPanelTab } from '../../components/Common/PanelCueTabs';
import RecipientInput, { type RecipientSuggestion } from './RecipientInput';
import CcField, { ccList, invalidCc } from './CcField';
import { computeReplyRecipients, hasReplyAllExtra, type ReplyMode } from './replyRecipients';
import { useInlineCidImages } from './useInlineCidImages';
import { useLocalDraft, useDraftKey } from '../../hooks/useLocalDraft';
import { migrateLegacyDraft } from '../../services/draftStore';
import PanelResizeHandle, { usePanelWidth } from '../../components/Layout/PanelResizeHandle';
import EmptyState from '../../components/Common/EmptyState';
import AiActionButton from '../../components/Common/AiActionButton';
import ComposeAiRow from './ComposeAiRow';
import MailAiBar from './MailAiBar';
import SignatureBadge from './SignatureBadge';
import ThreadMessages from './ThreadMessages';
import { makePendingMessage, nextTempId, insertPending, removePending, replacePending } from './optimisticOutbound';
import { useThreadMessageExpansion } from './useThreadMessageExpansion';
import FloatingPanelToggle from '../../components/Common/FloatingPanelToggle';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useBackToClose } from '../../hooks/useBackToClose';
import HelpDot from '../../components/Common/HelpDot';
import { useReceivedAddressGuard } from './MailReplyReceivedGuard';
import MailMessageBody from './MailMessageBody';
import { isEnterAction } from '../../utils/imeKey';
import { onFlushPendingSaves } from '../../services/pendingSaves';
import { keepaliveJson } from '../../services/keepaliveFetch';
import { promoteInboxItem, promoteErrorKey } from '../../services/sale';
import { readComposeIntent, returnAfterCompose } from './composeReturn';
import { goMainOr } from '../../components/Common/PopoutBridge';
import { launchDockTool } from '../../components/Common/RightDock';
import { canOpenSeparateWindow } from '../../utils/popout';
import { useMailClientAdd, openClientTab } from './useMailClientAdd';
import { guessLangFromText, pickTranslateTarget } from './mailLang';
import MailThreadRow from './MailThreadRow';
import { PhoneListSectionsMenu, usePhoneListSections } from '../../components/Common/ListSectionsMenu';
import { toAddrList, type Folder, type MailAccount, type Thread, type Message, type ThreadDetail, type MailLabel, type MailMember } from './mailTypes';

import {
  AcctFilterRow,
  FilterToggleRow,
  FilterToggleBtn,
  FilterChevron,
  FilterCount,
  AcctSelectWrap,
  AddLabelChip,
  LabelPickList,
  LabelPickEmpty,
  ClipIcon,
  CloseBtn,
  ComposeBody,
  ComposeAttachSlot,
  ComposeBtn,
  ComposeField,
  ComposeFoot,
  ComposeInput,
  ComposeLabel,
  ComposeFull,
  ComposeTitle,
  Composer,
  ComposerActions,
  KeepNeededRow,
  ComposerError, AiWorkingLine, AiDot,
  ComposerFrom,
  ComposerHint,
  ReplyAddrLabel,
  ReplyModeRow,
  ReplyToRow,
  ReplyToGrow,
  AddrAddRow,
  CtrlBtn,
  CtxBackdrop,
  CtxResizeHandle,
  DetailFooter,
  DetailHeaderLeft,
  DetailHeaderRight,
  Empty,
  EmptyIcon,
  EmptyList,
  EmptyText,
  ErrorBar,
  ExpandBtn,
  ExpandBtnInline,
  FaqActions,
  FaqAnswer,
  FaqCount,
  FaqDismissBtn,
  FaqItem,
  FaqOcc,
  FaqQ,
  FaqQText,
  FaqRegisterBtn,
  FaqSuggestBox,
  FaqSuggestHead,
  FaqUsedBadge,
  AddressBanner,
  SpamProviderNote,
  AddressBannerText,
  AddressBannerHint,
  AddressBannerClose,
  FolderTab,
  FolderTabs,
  FromLbl,
  FromManage,
  FromSelect,
  FwdAttachHint,
  LabelChip,
  ListMoreRow,
  Loading,
  DetailSkeleton,
  SkelLine,
  SkelCard,
  MessagesScroll,
  DetailScroll,
  MetaChip, ClientBadge, ClientBadgeKind, ClientBadgeName, ClientBadgeStage,
  NewLabelInput,
  NoAcctBtn,
  NoAcctHint,
  ReplyBar,
  SearchClear,
  SearchIcon,
  SearchInput,
  SearchRow,
  ListControls,
  Spinner,
  TabCount,
  ThreadList,
  HeaderActions,
  AcctManageIcon,
  BulkAction,
  BulkCappedNote,
  BulkSharedNote,
  FwdPreview, FwdPreviewHead, FwdChevron, FwdPreviewBody, FwdPreviewMeta,
  KeptDraftNote, RestoredDraftNote, RestoredDraftDiscard,
  DraftStatusLine, DraftReloadBtn,
  ComposeDraftStatus,
  PromoteErrTag, InquiryFilterBar, InquiryFilterClear, SentViaBar, SentViaHint,
} from './MailPage.styles';
import { loadServerDraft } from './draftLoad';
import { pickableMembers } from '../../utils/pickableMembers';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { BP } from '../../theme/breakpoints';
import { isPanelToggleKey } from '../../utils/panelShortcut';



// 탭 순서 (Irene 확정 2026-07-12): 할 일 → 애매한 것 → 나머지.
//   '내 담당' 제거 — 이름이 들어갔다는 이유로 따로 뺄 근거가 약하고, 그런 메일은 어차피 답변 필요다.
type MailListSectionKey = 'search' | 'filter';
const MAIL_LIST_SECTION_DEFAULTS: Record<MailListSectionKey, boolean> = { search: true, filter: true };
const MAIL_LIST_SECTION_ORDER: MailListSectionKey[] = ['search', 'filter'];

const FOLDERS: Array<{ key: Folder; defaultLabel: string }> = [
  { key: 'reply_needed', defaultLabel: '답변 필요' },
  // 확인 권장 = 애매한 메일 + 자동이지만 내용이 업무인 것(결제·보고서·업무 안내).
  // '처리 완료' 탭은 성격이 같아서 여기에 합쳤다 (Irene: "같은 의미 같은데. 확인권장만 남기자").
  // ★ 2026-09-01 #402 — **내가 답장한 메일은 여기 없다.** 답변필요/확인권장의 공통 의미는
  //   "내가 아직 뭔가 해야 하는 것" 이라, 내가 마지막에 답장했으면 둘 다 아니고 전체·보낸메일에만 남는다
  //   (Irene: "답변필요와 확인권장에는 겹쳐서 리스팅되지 않아야 해. 전체메일에 다 나오면 되는거고").
  //   술어는 서버 단일 원천 — services/mailFolders.js. 여기에 사본을 만들지 말 것.
  { key: 'uncertain', defaultLabel: '확인 권장' },
  { key: 'all', defaultLabel: '전체' },          // 스팸·보관 뺀 모든 메일 (자동·마케팅 포함)
  // ★ 2026-09-07 (Irene: "팔로우탭 순서는 전체탭 옆으로. 그 다음 보낸메일")
  //   앞 세 탭이 "내가 뭔가 해야 하는 것" 이고, 팔로우는 그 다음으로 자주 본다.
  { key: 'following', defaultLabel: '팔로우' },
  { key: 'sent', defaultLabel: '보낸메일' },      // #186 — 내가 마지막으로 보낸(outbound) 스레드
  { key: 'marketing', defaultLabel: '자동·마케팅' },
  { key: 'spam', defaultLabel: '스팸' },
  { key: 'archived', defaultLabel: '보관' },
];


// 메일 본문 문서 만들기 — 정화된 원본 문서에 높이 보고 스크립트만 덧붙인다.
//   원본에 <html>/<body> 가 있으면 그대로 쓰고(배경·정렬·템플릿 CSS 보존), 조각 HTML 이면 최소 골격만 씌운다.
//   우리 폰트·여백을 강제하지 않는다 — 강제하면 발신자가 만든 레이아웃이 깨진다.


// #384 — 후속 알림 기간 프리셋. 백엔드는 1~365 를 받지만 화면은 자주 쓰는 값만 준다.
//   'default' = 서버 기본(3일) · '0' = 이 대화 알림 끔.
const FOLLOW_UP_OPTIONS = (t: (k: string, o?: Record<string, unknown>) => unknown) => ([
  { value: 'default', label: t('followUp.opt.default', { defaultValue: '3일 뒤(기본)' }) as string },
  { value: '7', label: t('followUp.opt.d7', { defaultValue: '7일 뒤' }) as string },
  { value: '14', label: t('followUp.opt.d14', { defaultValue: '14일 뒤' }) as string },
  { value: '30', label: t('followUp.opt.d30', { defaultValue: '30일 뒤' }) as string },
  { value: '0', label: t('followUp.opt.off', { defaultValue: '알리지 않음' }) as string },
]);

const MailPage: React.FC = () => {
  const { t, i18n } = useTranslation('qmail');
  const { t: tSale } = useTranslation('qsale');
  const { user } = useAuth();
  // 운영 #213 — 필터 접기. 기본 닫힘(Irene: "그냥 닫혀있게"), 사용자가 연 상태는 기억한다.
  const [filtersOpen, setFiltersOpen] = useState<boolean>(() => {
    try { return localStorage.getItem('planq.mail.filtersOpen') === '1'; } catch { return false; }
  });
  const { formatTimeAgo, formatDateTime } = useTimeFormat();   // formatDateTime — 불러온 임시저장 시각(새 메일)
  const [sp, setSp] = useSearchParams();
  const location = useLocation();
  const businessId = user?.business_id ? Number(user.business_id) : null;
  const myUserId = user?.id ? Number(user.id) : null;

  // 탭·계정 선택은 방문 간 유지된다 (URL 파라미터 > 지난번 선택 > 기본값 '답변 필요').
  // 메일함의 첫 화면은 "인박스" 가 아니라 "내가 답해야 하는 메일" 이다.
  const savedFolder = (() => {
    try { const v = scopedStorage.get('qmail_folder') as Folder | null; return v && FOLDERS.some(f => f.key === v) ? v : null; } catch { return null; }
  })();
  const folderParam = (sp.get('folder') as Folder) || savedFolder || 'reply_needed';
  const folder: Folder = useMemo(
    () => (FOLDERS.find(f => f.key === folderParam)?.key || 'reply_needed'),
    [folderParam],
  );
  const threadIdParam = sp.get('thread');
  // #449 — 「문의 후보만」(Q sales 안내 줄에서 넘어온다). URL 이 정본 — keep-alive 탭에서도 매번 다시 읽는다.
  const inquiryOnly = sp.get('inquiry') === '1';
  // 보낸메일함 «어디서 보냈나» (2026-10-12) — '' 전체 / planq PlanQ 에서 보냄 / other 다른 곳(Gmail·다른 앱·AI)에서 보냄.
  //   URL 이 정본(keep-alive 탭에서도 매번 다시 읽는다). 서버 술어는 services/mailFolders sentViaWhere 한 곳.
  const viaParam = sp.get('via');
  const sentVia: '' | 'planq' | 'other' = folder === 'sent' && (viaParam === 'planq' || viaParam === 'other') ? viaParam : '';
  const setSentVia = (v: '' | 'planq' | 'other') => {
    const nsp = new URLSearchParams(sp);
    if (v) nsp.set('via', v); else nsp.delete('via');
    nsp.delete('thread');
    setSp(nsp, { replace: true });
  };
  // «전체» 탭 «안 읽음만» (2026-11-19, Irene «전체적으로 안 본 거 보고 싶을 수 있잖아. 놓친 거 걱정돼서») —
  //   URL 이 정본(sentVia 와 같은 방식). 서버 술어는 email-threads ?unread=true → services/mailRead 한 곳(탭 배지 allUnread 와 같은 축).
  const unreadOnly = folder === 'all' && sp.get('unread') === '1';
  const setUnreadOnly = (v: boolean) => {
    const nsp = new URLSearchParams(sp);
    if (v) nsp.set('unread', '1'); else nsp.delete('unread');
    nsp.delete('thread');
    setSp(nsp, { replace: true });
  };
  const activeId = threadIdParam ? Number(threadIdParam) : null;
  const navigate = useNavigate();
  // 계정(회사/개인) 필터 — null = 전체
  const savedAccount = (() => {
    try { const v = scopedStorage.get('qmail_account'); return v ? Number(v) : null; } catch { return null; }
  })();
  const accountParam = sp.get('account');
  const accountFilter = sp.has('account') ? (Number(accountParam) || null) : savedAccount;
  useEffect(() => {
    try {
      // 사람마다 다른 값(그 사람의 메일함 번호) — 계정별 키(services/accounts.scopedStorage)
      scopedStorage.set('qmail_folder', folder);
      if (accountFilter) scopedStorage.set('qmail_account', String(accountFilter));
      else scopedStorage.remove('qmail_account');
    } catch { /* 사파리 프라이빗 모드 등 — 저장 실패해도 화면은 정상 */ }
  }, [folder, accountFilter]);

  const [threads, setThreads] = useState<Thread[]>([]);
  const threadsRef = useRef<Thread[]>([]);
  threadsRef.current = threads;
  const [listLoading, setListLoading] = useState(false);
  // 무한스크롤 — 현재 페이지 + 더 있음 + 추가로딩
  const pageRef = useRef(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [detail, setDetail] = useState<ThreadDetail | null>(null);
  // 탭 이름 = 열려 있는 메일 제목
  useTabTitle(detail?.subject);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailStatus, setDetailStatus] = useState<DetailStatus>('idle');
  // Q6 — 다른 워크스페이스 스레드를 id 로 열었을 때 그 워크스페이스(전환 안내용)
  const [threadOtherBiz, setThreadOtherBiz] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // 우측 맥락 패널 — 리사이즈 + 접기 (Q Task 패턴 통일). localStorage 저장 · ⌘/ · Ctrl+\
  const [rightWidth, setRightWidth] = useState<number>(() => {
    try { const v = localStorage.getItem('qmail_right_width'); return v ? Math.max(280, Math.min(560, Number(v))) : 320; } catch { return 320; }
  });
  const rightResizingRef = useRef(false);
  const [rightCollapsed, setRightCollapsed] = useState<boolean>(() => {
    try { return localStorage.getItem('qmail_right_collapsed') === '1'; } catch { return false; }
  });
  const startRightResize = (e: React.MouseEvent) => {
    e.preventDefault(); rightResizingRef.current = true;
    document.body.style.userSelect = 'none'; document.body.style.cursor = 'col-resize';
  };
  useEffect(() => {
    const onMove = (e: MouseEvent) => { if (rightResizingRef.current) setRightWidth(Math.max(280, Math.min(560, window.innerWidth - e.clientX))); };
    const onUp = () => { if (rightResizingRef.current) { rightResizingRef.current = false; try { localStorage.setItem('qmail_right_width', String(rightWidth)); } catch { /* quota */ } document.body.style.userSelect = ''; document.body.style.cursor = ''; } };
    window.addEventListener('mousemove', onMove); window.addEventListener('mouseup', onUp);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
  }, [rightWidth]);
  const toggleRightCollapsed = useCallback(() => {
    setRightCollapsed((v) => { const next = !v; try { localStorage.setItem('qmail_right_collapsed', next ? '1' : '0'); } catch { /* quota */ } return next; });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isPanelToggleKey(e)) { e.preventDefault(); toggleRightCollapsed(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleRightCollapsed]);
  const [folderCounts, setFolderCounts] = useState<Record<Folder, number>>({
    reply_needed: 0, uncertain: 0, all: 0, sent: 0, marketing: 0, following: 0, spam: 0, archived: 0,
  });
  // 전체 탭 배지 = 미읽음 수 ("모두 읽음" 이 지운다). folderCounts.all(총 스레드 수)는 빈 상태 판정용으로만 유지.
  const [allUnread, setAllUnread] = useState(0);
  // 탭 배지 정책 — 그 탭의 액션이 지우는 수만 노출. 액션 없는 탭(자동·마케팅/팔로우/스팸/보관)은 배지 없음.
  const tabBadge = useCallback((key: Folder): number => {
    if (key === 'all') return allUnread;                          // 미읽음 (모두 읽음이 지움)
    if (key === 'reply_needed' || key === 'uncertain') return folderCounts[key] || 0;  // pending (일괄 액션이 비움)
    return 0;                                                     // 그 외 — 배지 없음
  }, [allUnread, folderCounts]);
  // ★ 2026-09-17 — **배지는 자기 축을 말한다.**
  //   Fable 17차가 판정 밖으로 짚었고 Irene 이 *"손봐"* 라고 했다: 「답변 필요 48」·「확인 권장 3051」 은
  //   **그 폴더의 건수**인데 「전체 3475」 만 **안 읽음 수**다. 축이 다른데 화면에 단서가 하나도 없어
  //   "전체 메일이 3475개" 로 읽힌다(실측: all=3522 · unread=3475 · 읽은 것 47).
  //
  //   ★ **숫자는 그대로 둔다.** 배지 정책(그 탭의 일괄 액션이 지울 수)은 옳고, 바꿔 달라는 것도 아니다
  //     (memory `feedback_fix_the_number_not_the_look` — 숫자 얘기에 색·모양을 건드리지 않는다).
  //     모자란 것은 **뜻**이라서 뜻만 붙인다. 색·크기·자리는 손대지 않았다.
  const tabBadgeLabel = useCallback((key: Folder, n: number): string => (
    key === 'all'
      ? t('folders.badgeUnread', { n, defaultValue: '안 읽음 {{n}}건' }) as string
      : t('folders.badgePending', { n, defaultValue: '처리할 것 {{n}}건' }) as string
  ), [t]);
  const [accounts, setAccounts] = useState<MailAccount[]>([]);
  // 좌측 리스트 폭 — 우측 패널처럼 드래그로 조절 (제목이 길면 300px 는 답답하다)
  // 훅은 콜백(IIFE) 안에서 부르지 않는다 — 동작은 같지만 eslint rules-of-hooks 위반이고,
  //   나중에 그 IIFE 에 조건이 붙는 순간 훅 순서가 깨진다(React #310). 직접 호출로 편다.
  const { width: listWidth, startResize: startListResize } = usePanelWidth('qmail_list_width', 300, 'left');
  const [labelMaster, setLabelMaster] = useState<MailLabel[]>([]);
  // 라벨(태그)·프로젝트 필터 — 태그는 스레드에 붙는 진짜 태그이고, 여기서 리스트 필터로도 쓴다.
  // 프로젝트/채팅방 연결은 우측 맥락 패널에서 걸고, 이 셀렉트로 "그 프로젝트 메일만" 볼 수 있다.
  const [labelFilter, setLabelFilter] = useState<string>('');
  // 프로젝트 필터 — URL(?project=)로도 받는다. 프로젝트 화면에서 "프로젝트 메일" 로 바로 올 수 있게.
  const [projectFilter, setProjectFilter] = useState<number>(() => Number(sp.get('project')) || 0);
  // ★ 2026-09-10 (Irene: "프로젝트 메일 버튼 누르면 이상한 리스트업 되고 있어")
  //   초기값으로만 URL 을 읽으면 **이 화면이 이미 떠 있을 때** 프로젝트가 바뀌어도 필터가 안 걸린다.
  //   탭은 keep-alive 라 언마운트되지 않는다(TabPane 은 display:none 으로 살려 둔다) — 그래서
  //   다른 프로젝트에서 "프로젝트 메일" 을 눌러도 **필터 없는 메일함 전체**가 그대로 보였다.
  //   URL 이 곧 이 화면의 상태다 — 바뀌면 따라간다.
  useEffect(() => {
    const next = Number(sp.get('project')) || 0;
    setProjectFilter((prev) => (prev === next ? prev : next));
  }, [sp]);
  const [projectOpts, setProjectOpts] = useState<Array<{ id: number; name: string }>>([]);
  const [frameH, setFrameH] = useState<Record<number, number>>({});
  // #184 — 메시지별 번역 상태 (원본보기/번역하기 토글). target 기본 = UI 언어.
  // 메시지마다 원문 언어가 다를 수 있으므로 **메시지별**로 둔다. 값이 없으면 원문에서 추정한 기본값.
  const [transLangByMsg, setTransLangByMsg] = useState<Record<number, string>>({});
  const [msgTrans, setMsgTrans] = useState<Record<number, { text?: string; lang?: string; showing: boolean; loading: boolean; error?: boolean }>>({});
  // #202 — 번역은 LLM 호출이라 긴 본문이면 수십 초가 걸린다. 취소 수단이 없으면 사용자는 그 동안
  //   "번역 중…" 에 갇힌다(버튼 disabled). 메시지별 AbortController 를 잡아두고, 로딩 중 버튼을
  //   "취소" 로 바꿔 abort 시킨다. abort 는 실패가 아니므로 에러 문구 없이 idle 로 되돌린다.
  const transAbortRef = useRef<Record<number, AbortController>>({});
  const cancelTranslate = useCallback((msgId: number) => {
    const ac = transAbortRef.current[msgId];
    if (ac) { ac.abort(); delete transAbortRef.current[msgId]; }
    setMsgTrans(prev => ({ ...prev, [msgId]: { ...(prev[msgId] || {}), showing: false, loading: false, error: false } }));
  }, []);
  const translateMsg = useCallback(async (msgId: number, threadId: number, targetLang?: string) => {
    // 로딩 동안에는 showing 을 켜지 않는다. 켜면 버튼 삼항이 즉시 "원본 보기" 로 뒤집혀
    // "번역 중…" 로딩 표시가 사라지고, 번역문은 아직 없어 화면이 무반응처럼 보인다(#197).
    // 번역문이 도착한 뒤에만 showing:true 로 전환해 해당 메시지 바로 밑에 표시.
    transAbortRef.current[msgId]?.abort();          // 앞선 요청이 남아 있으면 정리
    const ac = new AbortController();
    transAbortRef.current[msgId] = ac;
    setMsgTrans(prev => ({ ...prev, [msgId]: { ...(prev[msgId] || {}), showing: false, loading: true, error: false } }));
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-threads/${threadId}/messages/${msgId}/translate`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target_lang: targetLang || 'en' }),
        signal: ac.signal,
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.success || !j.data?.translated) {
        setMsgTrans(prev => ({ ...prev, [msgId]: { ...(prev[msgId] || {}), showing: false, loading: false, error: true } }));
        return;
      }
      setMsgTrans(prev => ({ ...prev, [msgId]: { text: j.data.translated, lang: j.data.target_lang, showing: true, loading: false, error: false } }));
    } catch (e) {
      // 사용자가 누른 취소는 실패가 아니다 — cancelTranslate 가 이미 idle 로 되돌렸으므로 건드리지 않는다.
      if ((e as { name?: string })?.name === 'AbortError') return;
      setMsgTrans(prev => ({ ...prev, [msgId]: { ...(prev[msgId] || {}), showing: false, loading: false, error: true } }));
    } finally {
      if (transAbortRef.current[msgId] === ac) delete transAbortRef.current[msgId];
    }
  }, [businessId]);
  // 스레드를 떠나거나 화면을 닫을 때 남은 번역 요청 정리 (좀비 요청·언마운트 후 setState 차단)
  useEffect(() => () => {
    Object.values(transAbortRef.current).forEach(ac => ac.abort());
    transAbortRef.current = {};
  }, []);
  // ★ 2026-09-09 (Irene: "번역하기는 나갔다 들어오면 저장되어 있을 필요 없지 않아?")
  //   스레드를 옮기면 **펼침 상태**는 버린다 — 다시 들어오면 접혀 있다.
  //   ★ 2026-10-30 번역문 자체는 서버가 저장한다(email_messages.translations) — 다시 들어오면 버튼이 «번역 보기» 이고
  //   누르면 AI 없이 편다(Irene: "매번 ai 토큰 쓰는 거 아니야?").
  //   (요약은 반대다 — ThreadMessages 가 스레드별로 들고 있는다.)
  useEffect(() => {
    Object.values(transAbortRef.current).forEach(ac => ac.abort());
    transAbortRef.current = {};
    setMsgTrans({});
    setTransLangByMsg({});
  }, [detail?.id]);
  const [members, setMembers] = useState<MailMember[]>([]);
  // 메일 검색 (제목·미리보기·본문) — 300ms 디바운스
  const [searchQ, setSearchQ] = useState('');
  // #213 — 접힌 상태에서도 "지금 뭐가 걸려 있는지" 는 알려야 한다. 검색어는 접힘 밖(검색줄)이라 세지 않는다.
  const activeFilterCount = (accountFilter ? 1 : 0) + (labelFilter ? 1 : 0) + (projectFilter ? 1 : 0);
  // 폰 목록 위 «보일 칸 고르기» — 검색 줄·필터 줄을 각각 가린다(Irene 2026-11-18, 공용 ListSectionsMenu 머리말).
  //   폰(≤640)에서만 적용 — 태블릿·데스크탑은 지금 그대로. 가린 칸의 값은 그대로 두고, 가린 칸이 목록을 거르고 있으면 버튼에 점.
  //   ★ 일괄 버튼(«모두 읽음 (n)»)은 필터가 아니다 — 필터를 가려도 남긴다(FilterToggleRow 머리말).
  const listSec = usePhoneListSections<MailListSectionKey>('planq:mail:listSections', MAIL_LIST_SECTION_DEFAULTS);
  const showSearch = listSec.shown('search');
  const showFilter = listSec.shown('filter');
  const [qDebounced, setQDebounced] = useState('');
  // 지울 때는 기다리지 않는다 — 비운 뒤 300ms 안에 탭을 옮기면 옛 검색어로 한 번 더 읽어 혼란스러웠다.
  useEffect(() => {
    const q = searchQ.trim();
    if (!q) { setQDebounced(''); return undefined; }
    const id = window.setTimeout(() => setQDebounced(q), 300);
    return () => window.clearTimeout(id);
  }, [searchQ]);
  // M4 — FAQ 자동 클러스터링 제안
  const [faqSuggestions, setFaqSuggestions] = useState<Array<{ id: number; question: string; answer: string; occurrence_count: number }>>([]);
  const [faqExpandId, setFaqExpandId] = useState<number | null>(null);
  const [faqBusyId, setFaqBusyId] = useState<number | null>(null);

  // #261 — ?address= 가 있으면 그 주소와 오간 메일만 본다(보관 포함).
  const addressMode = sp.get('address');
  const clearAddressMode = () => {
    const nsp = new URLSearchParams(sp);
    nsp.delete('address');
    setSp(nsp, { replace: true });
  };

  // ★ 2026-10-12 (Irene: *"메일 탭을 이동할 때 이전 탭에 열고 있던 메일이 그대로 열리게 … 다시 리셋되는 거 불편해"*)
  //   폴더 탭마다 «마지막에 연 메일» 을 기억해 두었다가 그 탭으로 돌아오면 다시 연다.
  //   키에 워크스페이스·계정 필터를 넣는다 — 목록이 다르면 섞지 않는다. 메모리만(keep-alive 탭이라 메뉴를 오가도 남는다).
  //   선택을 **사람이 푼 경우**(재클릭·처리완료·닫기)와 열 수 없게 된 메일(404/403)은 기록을 지운다.
  const lastThreadByFolder = useRef<Map<string, number>>(new Map());
  const folderMemoKey = (f: string) => `${businessId ?? 0}|${accountFilter ?? 0}|${f}`;
  useEffect(() => {
    if (activeId) lastThreadByFolder.current.set(folderMemoKey(folder), activeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, folder, accountFilter, businessId]);
  const forgetFolderThread = () => { lastThreadByFolder.current.delete(folderMemoKey(folder)); };
  // 그 메일을 가리키는 기록을 모두 지운다(처리완료·열 수 없음) — ref 만 읽으므로 useCallback 안에서도 안전하다.
  const dropRememberedThread = (id: number) => {
    lastThreadByFolder.current.forEach((v, k) => { if (v === id) lastThreadByFolder.current.delete(k); });
  };
  const dropRememberedRef = useRef(dropRememberedThread);

  const setFolder = (f: Folder) => {
    const nsp = new URLSearchParams(sp);
    nsp.set('folder', f);
    if (f === folder) forgetFolderThread();   // 지금 탭을 다시 누름 = 열린 메일 닫기(종전 동작) — 기록도 지운다
    const remembered = f === folder ? null : lastThreadByFolder.current.get(folderMemoKey(f));
    if (remembered) nsp.set('thread', String(remembered));
    else nsp.delete('thread');
    setSp(nsp, { replace: true });
  };

  // ★ 2026-09-16 (Irene: *"확인필요에서 메일 누르면 메일상세로 잘 가는데 리스트가 안맞아.
  //   답변필요나 확인권장이면 제대로 리스트 선택된 상태로 나와야지."*)
  //   밖에서 `?thread=` 로 들어오면 **폴더는 직전에 보던 것 그대로**라, 연 메일이 그 목록에 없다.
  //   상세는 맞는데 좌측이 딴 곳을 보고 있으니 사용자에게는 "리스트가 안 맞는" 화면이다.
  //   → 그 메일이 **실제로 속한 폴더**로 좌측을 맞춘다. 판정은 스레드 자신이 들고 있는 값이다
  //     (답변 필요 → reply_needed · 확인 권장 → uncertain). 보내는 쪽마다 폴더를 적어 보내면
  //     새 진입점이 생길 때마다 빠진다 — 받는 쪽 한 곳에서 판정한다.
  //   ★ `setFolder` 를 쓰지 않는다 — 그건 `thread` 를 지워서 **방금 연 메일을 닫는다.**
  const folderSyncedFor = useRef<number | null>(null);
  useEffect(() => {
    if (!detail || !threadIdParam) return;
    if (sp.get('folder')) return;                 // 사람이 폴더를 명시했으면 존중한다
    if (folderSyncedFor.current === detail.id) return;
    folderSyncedFor.current = detail.id;
    const want: Folder | null = detail.reply_needed ? 'reply_needed'
      : detail.status === 'uncertain' ? 'uncertain'
        : null;                                    // 그 외에는 지금 폴더를 그대로 둔다(전체가 맞다)
    if (!want || want === folder) return;
    const nsp = new URLSearchParams(sp);
    nsp.set('folder', want);                       // thread 는 **지우지 않는다**
    setSp(nsp, { replace: true });
  }, [detail, threadIdParam, folder, sp, setSp]);

  // 첫 화면은 "일이 있는 곳" 으로 — 답변 필요가 있으면 거기서 시작하고, 없으면 확인 권장.
  //   사람이 고른 탭에 내용이 있으면 그 선택을 존중한다(지난 선택 유지). 빈 탭에 떨어뜨리지 않는다.
  const autoFolderDone = useRef(false);
  useEffect(() => {
    if (autoFolderDone.current) return;
    if (sp.get('folder')) { autoFolderDone.current = true; return; }   // URL 로 명시했으면 건드리지 않음
    const counts = folderCounts;
    if (counts.reply_needed === 0 && counts.uncertain === 0) return;   // 아직 카운트 로딩 전
    autoFolderDone.current = true;
    const currentEmpty = (counts[folder] ?? 0) === 0;
    if (!currentEmpty) return;                                          // 지금 탭에 내용이 있으면 그대로
    const next: Folder = counts.reply_needed > 0 ? 'reply_needed' : 'uncertain';
    if (next !== folder) setFolder(next);
  }, [folderCounts, folder, sp]);


  // ── 좌측 리스트 접기 상태 ──
  // #130 — 좌측 리스트를 Q Note·Q docs 와 같은 표준으로: 300px 그리드 + 접기(태블릿/모바일 오버레이).
  // #204 — 좁은 화면에서 리스트를 기본 접힘으로 시작하면, 메일에 들어온 사용자가 보는 건
  //   빈 상세 패널과 작은 `>` 버튼뿐이다("모바일 PWA 에서 메일 리스트가 안 나온다").
  //   모바일 메일 표준은 목록 우선 — 목록 → 탭 → 상세 → 뒤로 목록. 그래서 기본은 펼침으로 두고,
  //   ?thread= 로 바로 들어온 경우(알림 클릭 등)만 상세가 목적이므로 접은 채 시작한다.
  //   ★ 선언 위치 주의 — setActive·clearSelection 이 이 값을 쓰고, clearSelection 은 useCallback
  //     의존성 배열에서 렌더 시점에 참조한다. 아래쪽에 두면 TDZ ReferenceError 가 난다.
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    if (window.innerWidth > 1024) return false;   // 데스크탑은 오버레이가 아니라 항상 펼침
    return new URLSearchParams(window.location.search).has('thread');
  });
  const [viewportNarrow, setViewportNarrow] = useState<boolean>(() => (
    typeof window !== 'undefined' ? window.innerWidth <= 1024 : false
  ));
  // addressActions 는 [businessId] 로만 메모된다 — 거기서 폭을 읽으려면 ref 로(낡은 값을 보지 않게).
  const viewportNarrowRef = useRef(viewportNarrow);
  // 2026-11-27 Irene «상단에 버튼들이 너무 많아서 보기가 어려운데» — 폰(≤640) 밴드2 는 한 줄: [업무 추출] 만 남기고
  //   팔로우는 ⋯ 맨 위로, 상담으로 보내기는 ⋯ 에 이미 있는 문만 쓴다(Fable 설계 — 같은 폭에서 같은 문을 두 곳에 두지 않는다).
  const isPhone = useMediaQuery(`(max-width: ${BP.phone}px)`);
  viewportNarrowRef.current = viewportNarrow;
  useEffect(() => {
    const mql = window.matchMedia('(max-width: 1024px)');
    const handler = (e: MediaQueryListEvent | MediaQueryList) => setViewportNarrow('matches' in e ? e.matches : false);
    handler(mql);
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, []);

  // 스레드 선택의 실제 이동 — compose 처리와 분리했다. 저장이 끝난 **뒤에도** 같은 이동을 해야 하므로
  //   한 곳에 두지 않으면 "폼은 닫혔는데 스레드가 안 열리는" 반쪽 동작이 된다.
  const navigateToThread = (id: number | null) => {
    const nsp = new URLSearchParams(sp);
    const deselect = id === null || activeId === id;   // 재클릭 토글 해제 (공통 UX 규칙)
    // 재클릭으로 닫았다 — 이 탭으로 돌아와도 다시 열지 않는다. 좁은 화면의 [‹ 목록](id=null)은 «목록 보기» 라 기억을 둔다
    //   (폰·태블릿은 탭이 목록 안에 있어 그 길로만 탭을 바꿀 수 있다 — 여기서 지우면 이 기능이 폰에선 없는 것이 된다).
    if (id !== null && activeId === id) forgetFolderThread();
    if (deselect) nsp.delete('thread');
    else nsp.set('thread', String(id));
    setSp(nsp, { replace: true });
    // #204 — 좁은 화면에서 리스트는 본문 위를 덮는 오버레이 드로어다. 스레드를 고르면 접어야
    //   본문이 보이고, 선택을 풀면 다시 목록으로 돌아와야 한다. 데스크탑은 두 패널이 나란히
    //   놓이므로 건드리지 않는다.
    if (viewportNarrow) setSidebarCollapsed(!deselect);
  };

  const setActive = (id: number | null) => {
    // 운영 #222 — 새 메일 폼이 열려 있으면 본문 자리를 그 폼이 차지하고 있어서, 목록을 눌러도
    //   아무 일도 안 일어나는 것처럼 보였다("밖에 리스트 누르면 안나가져").
    //   초안은 1.5초 자동저장 + 다음에 열 때 복원되므로, 확정 저장 후 닫고 보내주면 된다.
    if (composeOpen && id !== null) {
      const hasContent = !!(cTo.trim() || cCc.trim() || cBcc.trim() || cSubject.trim() || !isEmptyHtml(cBody) || cFileIds.length);
      // 전달(forward) 은 이 브라우저에 초안이 남는다(위 fwdDraft) → **이동을 막지 않는다.**
      //   옛 동작은 쓴 게 있으면 이탈 자체를 차단했다 — 사용자에겐 "안 나가져" 로 보였다.
      if (fwdFromMsgId) {
        // 폼도 비운다 — 닫기만 하면 전달 표식(fwdFromMsgId)이 살아 있어 다음 [+ 새 메일] 이 다시 전달로 열렸다.
        setComposeOpen(false); resetComposeFields();
        navigateToThread(id);
        return;
      }
      if (businessId && hasContent) {
        // ★ apiFetch 는 throw 하지 않는다 — res.ok 를 봐야 실패를 안다.
        //   이 저장이 실패하면 최근 1.5초분(자동저장 주기)이 날아간다. 조용히 닫지 않는다.
        apiFetch(`/api/businesses/${businessId}/email-drafts`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to_emails: cTo.split(/[,;\s]+/).map(x => x.trim()).filter(Boolean), cc_emails: ccList(cCc), bcc_emails: ccList(cBcc),
            subject: cSubject, body_html: cBody, attachment_file_ids: cFileIds, account_id: cAccountId,
          }),
        }).then((r) => {
          if (!r.ok) {
            setCError(t('compose.draftSaveFailed', { defaultValue: '작성 중인 내용을 저장하지 못해 폼을 닫지 않았습니다. 잠시 후 다시 시도하거나 내용을 복사해 두세요.' }) as string);
            return;
          }
          setComposeOpen(false); resetComposeFields();
          navigateToThread(id);
        }).catch(() => {
          setCError(t('compose.draftSaveFailed', { defaultValue: '작성 중인 내용을 저장하지 못해 폼을 닫지 않았습니다. 잠시 후 다시 시도하거나 내용을 복사해 두세요.' }) as string);
        });
        return;   // 저장 결과를 본 뒤에 닫고 이동한다
      }
      // 다 지우고 바로 옮기면 «비운 상태» 가 아직 걸려 있다 — 그것부터 보낸다
      if (!fwdFromMsgId) void sendPendingDraft(composePendingRef);
      setComposeOpen(false); resetComposeFields();
    }
    navigateToThread(id);
  };
  // 선택 해제 — 현재 URL 기준(함수형 업데이트라 stale 안전). 상세 패널 닫힘(activeId 파생).
  const clearSelection = useCallback(() => {
    setSp((prev) => {
      const tid = Number(prev.get('thread'));
      if (tid) dropRememberedRef.current(tid);   // 처리완료·닫기 — 그 탭으로 돌아와도 다시 열지 않는다
      const n = new URLSearchParams(prev); n.delete('thread'); return n;
    }, { replace: true });
    // #204 — 좁은 화면에서 선택을 풀면(처리 완료·상세 닫기) 빈 상세가 아니라 목록으로 돌아와야 한다.
    if (viewportNarrow) setSidebarCollapsed(false);
  }, [setSp, viewportNarrow]);

  // 계정 필터 토글 (재클릭 해제 — 공통 UX 규칙)
  const setAccount = (id: number | null) => {
    const nsp = new URLSearchParams(sp);
    // '전체'는 0 으로 명시한다 — 파라미터를 지우면 지난번 선택(localStorage)이 되살아나 되돌아간다.
    if (id === null || accountFilter === id) nsp.set('account', '0');
    else nsp.set('account', String(id));
    nsp.delete('thread');
    setSp(nsp, { replace: true });
  };

  // 폴더 list fetch (계정·라벨·프로젝트 필터 반영) — page 1 (replace). 무한스크롤은 loadMore 가 append.
  const PAGE_SIZE = 30;
  // 한 번에 받는 최대 개수 — 서버 email-threads 의 maxLimit(200)과 같은 값. 넘기면 서버가 조용히 자른다.
  const LIST_MAX_CHUNK = 200;
  const filterQuery = useCallback(() => {
    let s2 = '';
    if (labelFilter) s2 += `&label=${encodeURIComponent(labelFilter)}`;
    if (projectFilter) s2 += `&project_id=${projectFilter}`;
    if (inquiryOnly) s2 += '&inquiry=1';
    if (sentVia) s2 += `&sent_via=${sentVia}`;
    if (unreadOnly) s2 += '&unread=true';
    return s2;
  }, [labelFilter, projectFilter, inquiryOnly, sentVia, unreadOnly]);
  // ★ 2026-10-21 (Irene: *"메일 검색 후 답변한 다음 탭을 이동해도 리스트가 맞게 안나왔어. 검색을 지웠는데도"*)
  //   답장 발송·일괄 처리처럼 await 뒤에 목록을 다시 읽는 곳은 **누른 순간의** loadList(그때 검색어·탭)를 쥐고 있다.
  //   그 사이 검색을 지우고 탭을 옮기면, 늦게 도착한 옛 loadList 가 가장 새 순번을 받아 지금 화면 목록을 덮어썼다.
  //   → 목록 조건을 한 키로 두고, 옛 조건의 호출은 지금 조건의 loadList 로 돌린다(loadMore 는 버린다).
  const listKey = `${businessId ?? 0}|${folder}|${addressMode ?? ''}|${accountFilter ?? 0}|${qDebounced}|${filterQuery()}`;
  const listKeyRef = useRef(listKey);
  listKeyRef.current = listKey;
  // «안 읽음만» 에서 연 메일 — 열면 읽음이 되어 서버 결과에서 빠지지만, 눈앞의 행이 사라지면 «눌렀더니 없어졌다» 가 된다.
  //   이 보기에서 연 행은 실시간 갱신(silent) 때 제자리에 읽음 모양으로 남긴다(목록 조건이 바뀌거나 새로 읽으면 빠진다).
  const keepReadIdsRef = useRef<Set<number>>(new Set());
  const keepKeyRef = useRef(listKey);
  if (keepKeyRef.current !== listKey) { keepKeyRef.current = listKey; keepReadIdsRef.current = new Set(); }
  const loadListRef = useRef<(opts?: { silent?: boolean }) => Promise<void>>(async () => {});
  // 목록 갱신 — **읽고 있던 자리를 지킨다**.
  //   여태 무조건 1페이지(30건)만 다시 받아 threads 를 통째로 교체했다. 그래서 무한스크롤로 90건을
  //   내려본 상태에서 "확인 완료" 를 누르면(→ socket mail:updated → silentReload) 목록이 30건으로
  //   줄며 스크롤이 위로 튀었다 (Irene: "그 자리에 그대로 있어야 해").
  //   → 이미 읽은 페이지 수만큼 다시 받고, 스크롤 위치를 복원한다.
  const listRef = useRef<HTMLDivElement>(null);

  // ★ 2026-09-16 — 목록 행 우클릭 [상담으로 보내기]. 메뉴 껍데기는 AppContextMenu 하나이고,
  //   **무엇을 할지**만 여기서 정한다. 이벤트는 그 행에서 올라오므로 이 목록만 받는다.
  const [promoteDone, setPromoteDone] = useState<number | null>(null);
  // #449 D1 — 실패는 **사유를 말한다**(그 행·그 버튼 옆). 조용히 삼키면 400 이 «아무 일도 안 일어남» 이다.
  const [promoteErr, setPromoteErr] = useState<{ id: number; key: string } | null>(null);
  const promoteThread = useCallback(async (threadId: number) => {
    if (!businessId || !threadId) return;
    setPromoteErr(null);
    try {
      await promoteInboxItem(businessId, 'email_thread', threadId);
      setPromoteDone(threadId);
      window.setTimeout(() => setPromoteDone((v) => (v === threadId ? null : v)), 2500);
      // 상담 목록을 보고 있는 다른 화면도 즉시 따라온다(확인필요·Q sale 공통 신호)
      window.dispatchEvent(new CustomEvent('inbox:refresh'));
    } catch (e) {
      setPromoteErr({ id: threadId, key: promoteErrorKey(e) });
      window.setTimeout(() => setPromoteErr((v) => (v && v.id === threadId ? null : v)), 6000);
    }
  }, [businessId]);
  useEffect(() => {
    const el = listRef.current;
    if (!el) return undefined;
    const onAct = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (!d || d.action !== 'sale-promote') return;
      const row = (e.target as HTMLElement)?.closest?.('[data-ctx-thread-id]');
      const id = Number(row?.getAttribute('data-ctx-thread-id') || 0);
      if (id) void promoteThread(id);
    };
    el.addEventListener('pq:context-action', onAct);
    return () => el.removeEventListener('pq:context-action', onAct);
  }, [promoteThread]);
  // #205 — 목록 요청 순번. 응답이 순서를 바꿔 도착하면(느린 silent 요청이 뒤늦게 옴) 옛 응답이
  //   최신 상태를 덮어써 방금 내린 행이 되살아난다. 최신 요청의 응답만 반영한다.
  const listSeqRef = useRef(0);

  // #200 — 스크롤 앵커. 실시간 갱신은 **서버 순서를 그대로 채택**하고(답장이 온 스레드가 최상단으로
  //   올라와야 한다 — Irene: "최근 다시 온 메일이 최상단이 아니야"), 화면이 튀는 문제는 여기서 푼다.
  //   갱신 직전 뷰포트 최상단 행의 위치를 기억해 두고, 렌더 직후 같은 행이 같은 자리에 오도록 보정한다.
  //   측정·보정은 useLayoutEffect 에서 즉시 (RAF 지연 금지 — 첫 paint 가 옛 위치로 그려진다).
  const anchorRef = useRef<Array<{ id: number; top: number }> | null>(null);
  const captureAnchor = useCallback(() => {
    const el = listRef.current;
    if (!el) { anchorRef.current = null; return; }
    // 맨 위에 있으면 앵커 없이 0 유지 — 새 메일이 위에 나타나는 게 사용자가 기대하는 움직임이다
    if (el.scrollTop <= 8) { anchorRef.current = []; return; }
    const elTop = el.getBoundingClientRect().top;
    const rows = Array.from(el.querySelectorAll<HTMLElement>('[data-thread-id]'));
    const out: Array<{ id: number; top: number }> = [];
    for (const row of rows) {
      const r = row.getBoundingClientRect();
      if (r.bottom <= elTop + 1) continue;            // 뷰포트 위로 지나간 행
      out.push({ id: Number(row.dataset.threadId), top: r.top - elTop });
      if (out.length >= 3) break;                     // 후보 3개 — 첫 후보가 최상단으로 점프한 경우 대비
    }
    anchorRef.current = out;
  }, []);
  useLayoutEffect(() => {
    const anchors = anchorRef.current;
    if (!anchors) return;
    anchorRef.current = null;
    const el = listRef.current;
    if (!el) return;
    if (anchors.length === 0) { el.scrollTop = 0; return; }
    const elTop = el.getBoundingClientRect().top;
    for (const a of anchors) {
      const row = el.querySelector<HTMLElement>(`[data-thread-id="${a.id}"]`);
      if (!row) continue;                                        // 사라진 행 → 다음 후보
      if (row === el.querySelector('[data-thread-id]')) continue; // 이 행이 최상단으로 올라감 → 따라가면 화면이 점프
      const delta = (row.getBoundingClientRect().top - elTop) - a.top;
      if (delta) el.scrollTop += delta;
      return;
    }
    // 후보가 전부 사라졌거나 전부 최상단으로 이동 → scrollTop 그대로 둔다 (튐 방지 최선)
  }, [threads]);
  const loadList = useCallback(async (opts: { silent?: boolean } = {}) => {
    if (!businessId) return;
    if (listKey !== listKeyRef.current) return loadListRef.current(opts);   // 옛 조건으로 불렸다 — 지금 조건으로
    // 실시간 갱신(silent)은 이미 읽은 페이지 수만큼 다시 받아 **서버 상태를 그대로 반영**한다.
    //   (Irene: "리프레시 아무것도 안 되고 움직임 없이 바로바로 적용되는 형태여야 해")
    //   순서·소멸은 서버가 정하고(#200·#205), 화면이 튀지 않게 하는 건 스크롤 앵커의 몫이다.
    const silent = !!opts.silent;
    const pages = silent ? Math.max(1, pageRef.current) : 1;
    if (!silent) setListLoading(true);
    setErrorMsg(null);
    const seq = ++listSeqRef.current;
    try {
      const acctQ = accountFilter ? `&account_id=${accountFilter}` : '';
      const qP = qDebounced ? `&q=${encodeURIComponent(qDebounced)}` : '';
      const fP = filterQuery();
      // #261 — 주소 모드: 그 사람과 오간 메일을 **보관까지 포함해** 모아 본다.
      //   폴더 목록으로는 못 찾는다 — '전체' 도 보관을 빼기 때문이다. 신고된 "안 들어온 메일" 이
      //   실제로는 보관함에 있었던 건이라, 이 경로가 없으면 같은 일이 반복된다.
      // ★ 2026-10-12 (Irene: *"확인권장이 529개로 나오는데 리스트에서는 다 볼 수가 없어 … 날짜로 끊기는 것 같아"*)
      //   다시 받는 양(30 × 읽은 페이지)을 한 번에 달라고 하면 서버 상한(email-threads maxLimit 200,
      //   routes/email_threads.js)에서 **조용히 잘린다.** 목록이 200개로 줄었는데 pageRef 는 그대로라
      //   다음 스크롤이 그 뒤 페이지를 받아 **사이 구간이 영영 빠졌다**(«어느 날짜에서 끊긴다»).
      //   → 상한 이하 조각(offset)으로 끝까지 이어 받는다. 주소 모드(상한 500)도 같은 조각이면 안전하다.
      const target = PAGE_SIZE * pages;
      const fresh: Thread[] = [];
      let more = false;
      while (fresh.length < target) {
        const lim = Math.min(LIST_MAX_CHUNK, target - fresh.length);
        const r = addressMode
          ? await apiFetch(`/api/businesses/${businessId}/email-addresses/${encodeURIComponent(addressMode)}/threads?limit=${lim}&offset=${fresh.length}`)
          : await apiFetch(`/api/businesses/${businessId}/email-threads?folder=${folder}&limit=${lim}&offset=${fresh.length}${acctQ}${qP}${fP}`);
        const j = await r.json();
        if (seq !== listSeqRef.current) return;   // 더 최신 요청이 떠 있다 — 이 응답은 버린다
        if (!j.success) { setErrorMsg(j.message || (t('errors.loadList', { defaultValue: '인박스 로딩 실패' }) as string)); return; }
        const chunk: Thread[] = j.data || [];
        fresh.push(...chunk);
        more = !!j.pagination?.has_more;
        if (!more || chunk.length === 0) break;
      }
      setHasMore(more);
      if (!silent) {
        setThreads(fresh);
        pageRef.current = 1;
        return;
      }
      // ★ #200 — 서버 순서를 그대로 채택한다(서버는 last_message_at DESC).
      //   여태 prev 순서를 유지하고 새 id 만 위에 얹었더니, **기존 스레드에 답장이 와도 자리가
      //   그대로**여서 F5 전엔 최신 메일이 최상단에 오지 않았다(Irene #200).
      //   #205(서버가 안 주는 행은 내린다)도 이 방식이면 자동으로 충족된다.
      //   스크롤 튐은 순서를 왜곡해서가 아니라 앵커 보정(captureAnchor + useLayoutEffect)으로 막는다.
      captureAnchor();
      if (unreadOnly && keepReadIdsRef.current.size > 0) {
        const keep = keepReadIdsRef.current;
        const freshIds = new Set(fresh.map(x => x.id));
        const prev = threadsRef.current;
        const merged = [...fresh];
        prev.forEach((row, i) => {
          if (!keep.has(row.id) || freshIds.has(row.id)) return;
          merged.splice(Math.min(i, merged.length), 0, { ...row, unread_count: 0 });
        });
        setThreads(merged);
        return;
      }
      setThreads(fresh);
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      if (!silent) setListLoading(false);
    }
  }, [businessId, folder, addressMode, accountFilter, qDebounced, filterQuery, captureAnchor, t, listKey, unreadOnly]);
  loadListRef.current = loadList;

  // 무한스크롤 — 다음 페이지 append
  //
  // ★ 2026-09-08 (Irene: "어떤 주소로 온 메일 다보기 하니까 Too many requests")
  //   여기가 **주소 모드를 몰랐다.** 첫 로드는 주소 라우트로 가는데 다음 페이지부터는
  //   폴더 라우트(`?folder=all&page=2…`)를 불렀다. 그래서
  //     ① 그 주소와 무관한 메일이 목록에 섞여 붙고,
  //     ② hasMore 가 **폴더 전체 기준**이라 수천 건짜리 메일함에서는 끝나지 않아
  //        센티넬이 계속 보이고 → 페이지 요청이 줄줄이 나가 rate limit(600/분)에 닿았다.
  //   목록을 여는 두 경로가 갈라져 있으면 반드시 이런 식으로 어긋난다 — 같은 분기를 쓴다.
  const loadMore = useCallback(async () => {
    if (!businessId || loadingMore || !hasMore) return;
    if (listKey !== listKeyRef.current) return;   // 옛 조건의 다음 쪽 — 지금 목록에 붙이지 않는다
    setLoadingMore(true);
    try {
      const next = pageRef.current + 1;
      const acctQ = accountFilter ? `&account_id=${accountFilter}` : '';
      const qP = qDebounced ? `&q=${encodeURIComponent(qDebounced)}` : '';
      // «안 읽음만» 은 읽는 사이 서버 집합이 줄어든다 — page 오프셋이면 그만큼 건너뛰어 **안 읽은 메일을 못 보여 준다.**
      //   지금 목록에서 아직 안 읽음인 행 수부터 이어 받는다(겹치는 행은 아래 seen 이 거른다).
      const pageQ = unreadOnly
        ? `offset=${threadsRef.current.filter(x => x.unread_count > 0).length}`
        : `page=${next}`;
      const url = addressMode
        ? `/api/businesses/${businessId}/email-addresses/${encodeURIComponent(addressMode)}/threads?limit=${PAGE_SIZE}&page=${next}`
        : `/api/businesses/${businessId}/email-threads?folder=${folder}&limit=${PAGE_SIZE}&${pageQ}${acctQ}${qP}${filterQuery()}`;
      const r = await apiFetch(url);
      const j = await r.json();
      if (listKey !== listKeyRef.current) return;   // 받는 사이 검색·탭이 바뀌었다 — 버린다
      if (j.success) {
        const fresh: Thread[] = j.data || [];
        // ★ 2026-10-12 — «새로 붙은 수» 를 setThreads 업데이터 **안에서** 세면 안 된다. React 18 은 업데이터를
        //   렌더 때 실행하므로 아래 setHasMore 시점엔 아직 0 이었다 → 2쪽(60건)에서 무한 스크롤이 영영 멈췄다
        //   (Irene: *"확인권장이 529개인데 리스트에서는 다 볼 수가 없어 … 날짜로 끊기는 것 같아"* — 실측 늘 60행).
        //   지금 화면 목록(ref)으로 미리 센다.
        const seen = new Set(threadsRef.current.map(t => t.id));
        const add = fresh.filter(t => !seen.has(t.id));
        const added = add.length;
        setThreads(prev => {
          const seenNow = new Set(prev.map(t => t.id));
          return [...prev, ...add.filter(t => !seenNow.has(t.id))];
        });
        pageRef.current = next;
        // ★ 새로 붙은 행이 0 이면 **여기서 멈춘다.** 서버가 has_more 를 참으로 주더라도
        //   더 못 받는 상태이고, 그대로 두면 센티넬이 계속 보여 같은 요청이 무한히 나간다
        //   (이번 429 의 실제 모양). "더 있다" 는 서버 말과 "더 받았다" 는 사실은 다르다.
        setHasMore(added > 0 && !!j.pagination?.has_more);
      } else {
        setHasMore(false);   // 실패를 무한 재시도로 바꾸지 않는다
      }
    } catch { setHasMore(false); } finally { setLoadingMore(false); }
  }, [businessId, folder, addressMode, accountFilter, qDebounced, filterQuery, loadingMore, hasMore, listKey, unreadOnly]);

  // 메일 계정 목록 (회사/개인 그룹 + unread)
  const loadAccounts = useCallback(async () => {
    if (!businessId) return;
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/mail-accounts`);
      const j = await r.json();
      if (j.success) setAccounts(j.data || []);
    } catch { /* silent — 계정 그룹은 부가 */ }
  }, [businessId]);

  // 폴더 카운트 fetch (병렬)
  //   계정 필터를 같이 태운다 — 안 그러면 특정 주소를 골라도 탭 숫자는 전 계정 합계라
  //   "회사 메일만 보는데 개인 메일까지 센 숫자" 가 뜬다 (리스트와 숫자 불일치).
  const loadCounts = useCallback(async () => {
    if (!businessId) return;
    const acctQs = accountFilter ? `&account_id=${accountFilter}` : '';
    const results = await Promise.all(
      FOLDERS.map(async ({ key }) => {
        try {
          const r = await apiFetch(`/api/businesses/${businessId}/email-threads?folder=${key}&limit=1${acctQs}`);
          const j = await r.json();
          return [key, j.pagination?.total || 0] as [Folder, number];
        } catch { return [key, 0] as [Folder, number]; }
      })
    );
    setFolderCounts(Object.fromEntries(results) as Record<Folder, number>);
    // 전체 탭 배지용 미읽음 수 (unread=true) — "모두 읽음" 시 0 이 되어 배지가 사라진다.
    try {
      const ur = await apiFetch(`/api/businesses/${businessId}/email-threads?folder=all&unread=true&limit=1${acctQs}`);
      const uj = await ur.json();
      setAllUnread(ur.ok ? (uj.pagination?.total || 0) : 0);
    } catch { setAllUnread(0); }
  }, [businessId, accountFilter]);

  // 라벨 마스터 + 멤버 (M3-B 라벨/할당용)
  const loadLabels = useCallback(async () => {
    if (!businessId) return;
    try {
      const j = await apiFetch(`/api/businesses/${businessId}/email-labels`).then(r => r.json());
      if (j.success) setLabelMaster(j.data || []);
    } catch { /* silent */ }
  }, [businessId]);
  // M4 — FAQ 제안 로드
  const loadFaqSuggestions = useCallback(async () => {
    if (!businessId) return;
    try {
      const j = await apiFetch(`/api/businesses/${businessId}/email-faq-suggestions`).then(r => r.json());
      if (j.success) setFaqSuggestions(j.data || []);
    } catch { /* silent */ }
  }, [businessId]);
  const acceptFaq = useCallback(async (id: number) => {
    if (!businessId) return;
    setFaqBusyId(id);
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-faq-suggestions/${id}/accept`, { method: 'POST' });
      if (r.ok) setFaqSuggestions(prev => prev.filter(s => s.id !== id));
    } catch { /* silent */ } finally { setFaqBusyId(null); }
  }, [businessId]);
  const dismissFaq = useCallback(async (id: number) => {
    if (!businessId) return;
    setFaqBusyId(id);
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-faq-suggestions/${id}/dismiss`, { method: 'POST' });
      if (r.ok) setFaqSuggestions(prev => prev.filter(s => s.id !== id));
    } catch { /* silent */ } finally { setFaqBusyId(null); }
  }, [businessId]);
  const loadMembers = useCallback(async () => {
    if (!businessId) return;
    try {
      const j = await fetchMembers(businessId).then(r => r.json());
      // 표시명은 공용 헬퍼가 정본이다 (#263). 백엔드 GET /:businessId/members 는 소문자 alias `user` 에
      //   워크스페이스 표시명(display_name·display_name_localized)을 enrich 해서 내려준다
      //   (routes/businesses.js). 여태 대문자 `User` 를 읽어 **항상 undefined** 였고, 워크스페이스
      //   표시명이 따로 없는 멤버는 전원 `#1` `#2` 로 보였다 — Irene 이 본 "이상한 1, 2" 가 이것이다.
      //   이 members 는 맥락 패널의 업무 후보 카드·담당자 선택기로 그대로 흐른다.
      // 2026-11-12 — 초대 대기 행(«#null») 제외. Cue 는 업무 후보 담당자로 남긴다 → utils/pickableMembers
      if (j.success) setMembers(pickableMembers(j.data, i18n.language, { includeAi: true }).map((m) => ({ user_id: m.user_id, name: m.name })));
    } catch { /* silent */ }
  }, [businessId, i18n.language]);

  // 메일함 책임자 표시명 — 멤버 목록에 없으면(떠남) 그리지 않는다(설정한 경우에만 보인다)
  const respName = (uid?: number | null) => (uid ? members.find(m => m.user_id === uid)?.name : undefined);
  const respLabel = (uid?: number | null) => { const n = respName(uid); return n ? ` · ${t('responsible.chip', { name: n }) as string}` : ''; };
  // 자동 접수 확인이 켜진 메일함 — 고르기 라벨 끝에 «· 자동»(새 줄·새 밴드를 만들지 않는다, 설계 §8.2)
  const autoLabel = (a: { auto_ack?: boolean }) => (a.auto_ack ? ` · ${t('autoAck.mark') as string}` : '');

  // 스레드 부분 수정 (스타/라벨/보관) — 낙관적 갱신
  // #384 — 이 대화의 후속 알림 기간. 전용 라우트(POST .../follow-up)를 쓴다 —
  //   일반 PUT 은 이 필드를 받지 않고, 값 검증(0~365)도 그 라우트에 있다.
  const setFollowUpDays = useCallback(async (id: number, days: number | null) => {
    if (!businessId) return;
    setThreads(prev => prev.map(t => (t.id === id ? { ...t, follow_up_days: days } as Thread : t)));
    setDetail(prev => (prev && prev.id === id ? { ...prev, follow_up_days: days } as ThreadDetail : prev));
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-threads/${id}/follow-up`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ days }),
      });
      // apiFetch 는 non-2xx 에 throw 하지 않는다 — 낙관적 갱신을 되돌리려면 직접 확인해야 한다.
      if (!r.ok) silentReloadRef.current?.();
    } catch { silentReloadRef.current?.(); }
  }, [businessId]);

  const patchThread = useCallback(async (id: number, patch: Record<string, unknown>) => {
    if (!businessId) return;
    setThreads(prev => prev.map(t => (t.id === id ? { ...t, ...patch } as Thread : t)));
    setDetail(prev => (prev && prev.id === id ? { ...prev, ...patch } as ThreadDetail : prev));
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-threads/${id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch),
      });
      // apiFetch 는 non-2xx 에 throw 안 함 — !ok 도 명시 검사해야 별/라벨 낙관적 갱신이 서버 fresh 로 복원된다.
      if (!r.ok) { silentReloadRef.current?.(); return; }
      loadCounts();
    } catch { /* 실패 시 silentReload 로 복원 */ silentReloadRef.current?.(); }
  }, [businessId, loadCounts]);

  // ★ 2026-09-07 — **별표를 화면에서 걷어냈다.** 정렬에 전혀 관여하지 않아(목록은 언제나
  //   last_message_at DESC · routes/email_threads.js:245) "상단고정" 이 아니었고, 남는 쓸모는
  //   "별표만 보기" 필터 하나뿐이었다. 그 일은 태그가 이미 더 잘 한다
  //   (Irene: "별표는 삭제하고 태그별로 하는 게 나을 듯 해").
  //   `is_starred` 컬럼과 PUT 경로는 **그대로 둔다** — 기존 값이 살아 있어야 되돌릴 때 복구된다.

  // 답변 필요 해제 — 밖(Gmail·맥 메일)에서 이미 답장했거나 답장이 불필요한 메일
  const [dismissingId, setDismissingId] = useState<number | null>(null);
  // 처리한 메일은 **목록에서 빼지 않는다** — 행이 사라지면 아래 내용이 그만큼 위로 밀려
  //   읽던 자리가 흔들린다 (Irene: "그 자리에 그대로 있어야 해. 스크롤 되면 안돼").
  //   그 자리에 흐리게 "처리됨" 으로 남겼다가, 폴더를 바꾸거나 다시 들어오면 사라진다.
  const [handledIds, setHandledIds] = useState<Set<number>>(new Set());
  const handledRef = useRef(handledIds);
  useEffect(() => { handledRef.current = handledIds; }, [handledIds]);
  // 처리(답변불필요) → 리스트에서 즉시 제거 + 선택 해제 + 리스트 리프레시(처음 들어온 상태로).
  //   (옛 handledIds '처리됨 자리 유지'는 Irene 요청으로 폐지 — "처리되면 그냥 없어지고 아무것도 선택 안된 처음 상태로".)
  // 2026-10-15 학습 안내 · 2026-12-08 묻고 적용 + 행에서 업무 등록 — MailRowNotes.tsx
  const [learnNote, setLearnNote] = useState<LearnNote | null>(null);
  const rowTask = useMailRowTask(businessId);
  const afterTriage = useCallback((threadId: number) => {
    setThreads(prev => prev.filter(t => t.id !== threadId));   // 즉시 사라짐(플래시 없음)
    clearSelection();                                          // 아무것도 선택 안된 상태 + 상세 닫힘
    loadCounts();
    loadList();                                                // 서버 fresh — 처음 들어온 리스트로
    window.dispatchEvent(new CustomEvent('inbox:refresh'));    // 사이드바 Q mail 뱃지 즉시 갱신
  }, [clearSelection, loadCounts, loadList]);
  const dismissReply = useCallback(async (e: React.MouseEvent, threadId: number) => {
    e.stopPropagation();
    if (!businessId) return;
    setDismissingId(threadId);
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-threads/${threadId}/dismiss-reply`, { method: 'POST' });
      if (!r.ok) throw new Error('dismiss_failed');
      const j = await r.json().catch(() => null);
      if (j?.data?.learning) setLearnNote({ ...(j.data.learning as MailMarkLearning), thread_id: threadId });
      afterTriage(threadId);
    } catch { /* 실패 시 목록 유지 — 다음 로드에서 복원 */ }
    finally { setDismissingId(null); }
  }, [businessId, afterTriage]);

  // 확인 완료 — 확인 권장에서 내린다. "관리하려면 아닌 건 배제할 수 있어야 한다" (Irene).
  //   원본은 그대로, 분류만 바뀐다(보관). 전체 탭에서는 계속 보인다.
  const markHandled = useCallback(async (e: React.MouseEvent, threadId: number) => {
    e.stopPropagation();
    if (!businessId) return;
    setDismissingId(threadId);
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-threads/${threadId}/mark-handled`, { method: 'POST' });
      if (!r.ok) throw new Error('handled_failed');
      afterTriage(threadId);
    } catch { /* 실패 시 목록 유지 — 다음 로드에서 복원 */ }
    finally { setDismissingId(null); }
  }, [businessId, afterTriage]);

  // 운영 #314 — "다른 메일 탭에서 답변필요로 보낼 수도 있어야 할 것 같아. 내가 판단할 때
  //   나중에 답변해야 한다고 판단하면 말이지." 탭을 옮기는 게 아니라 **보고 있는 자리에서** 올린다.
  //   서버가 상태까지 같이 되돌린다(archived 는 플래그만 켜면 답변필요 탭에 안 뜬다).
  // 2026-10-15 — 손으로 옮기면 PlanQ 가 배운다(같은 보낸 사람 2회 → 규칙). 그 사실을 **폴더 머리 한 줄**로 알린다
  //   (토스트 금지 — 설정에서 보기 · 되돌리기 를 같이 준다). docs/MAIL_CRITERIA_DESIGN.md §5.
  const markReplyNeeded = useCallback(async (e: React.MouseEvent, threadId: number) => {
    e.stopPropagation();
    if (!businessId) return;
    setDismissingId(threadId);
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-threads/${threadId}/mark-reply-needed`, { method: 'POST' });
      if (!r.ok) throw new Error('mark_reply_needed_failed');
      const j = await r.json().catch(() => null);
      if (j?.data?.learning) setLearnNote({ ...(j.data.learning as MailMarkLearning), thread_id: threadId });
      afterTriage(threadId);
    } catch { /* 실패 시 목록 유지 — 다음 로드에서 복원 */ }
    finally { setDismissingId(null); }
  }, [businessId, afterTriage]);

  // 2026-10-15 — «확인 권장으로»: 자동·마케팅에 묻힌 것을 사람이 올리는 문(답변 필요로 올리는 문의 짝).
  const markReviewRow = useCallback(async (e: React.MouseEvent, threadId: number) => {
    e.stopPropagation();
    if (!businessId) return;
    setDismissingId(threadId);
    try {
      const d = await markMailReview(businessId, threadId);
      if (d.learning) setLearnNote({ ...d.learning, thread_id: threadId });
      afterTriage(threadId);
    } catch { /* 유지 */ }
    finally { setDismissingId(null); }
  }, [businessId, afterTriage]);


  // 스팸으로 (리스트에서 바로) — 광고·스팸은 여기서 끝낸다
  const markSpamRow = useCallback(async (e: React.MouseEvent, threadId: number) => {
    e.stopPropagation();
    if (!businessId) return;
    setDismissingId(threadId);
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-threads/${threadId}/mark-spam`, { method: 'POST' });
      if (!r.ok) throw new Error('spam_failed');
      const j = await r.json().catch(() => null);
      if (j?.data?.learning) setLearnNote({ ...(j.data.learning as MailMarkLearning), thread_id: threadId });
      afterTriage(threadId);
    } catch { /* 유지 */ }
    finally { setDismissingId(null); }
  }, [businessId, afterTriage]);

  // #154 — 폴더 맥락 일괄 처리(Fable 설계): 폴더별 단일 액션 + 폴더 전체({all,folder}) + 2단계 인라인 확인.
  const [bulkConfirm, setBulkConfirm] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkCapped, setBulkCapped] = useState(false);   // 상한에 걸려 일부만 처리됨
  const bulkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 폴더 → 일괄 액션. 확인권장/전체는 bulk-read 재사용(읽음=알람 해제). 그 외 폴더는 액션 없음.
  // ★ 2026-09-17 — **일괄 버튼이 «몇 건을 지우는지» 를 적는다.**
  //   배지가 세는 수는 곧 이 버튼이 지울 수다. 그런데 「전체 3475」 만 축이 «안 읽음» 이라
  //   폰에서는 "전체 메일이 3475개" 로 읽혔다. 배지에 붙인 `title` 은 **터치 기기에서 한 번도
  //   안 뜬다**(Fable 19차 ⑥ 실측: 375px 스크린샷에 시각 단서 0). 그래서 **이미 화면에 있는**
  //   이 버튼에 수를 적어 숫자와 뜻을 잇는다 — 배지의 숫자·색·크기·자리는 그대로 둔다.
  const bulkBase: { path: string; label: string } | null =
    folder === 'reply_needed' ? { path: 'bulk-dismiss', label: t('bulk.dismissAll', { defaultValue: '모두 답변 불필요' }) as string }
    : folder === 'uncertain' ? { path: 'bulk-handled', label: t('bulk.confirmDone', { defaultValue: '모두 확인완료' }) as string }
    : folder === 'all' ? { path: 'bulk-read', label: t('bulk.markRead', { defaultValue: '모두 읽음' }) as string }
    : null;
  //   0 건이면 수를 적지 않는다 — «모두 읽음 (0)» 은 누를 이유가 없는 버튼을 설명만 길게 만든다.
  //   (`bulkBase` 는 렌더마다 새 객체라 useMemo 를 씌워도 매번 다시 계산된다 — 그냥 계산한다.)
  const bulkCount = bulkBase ? tabBadge(folder) : 0;
  const bulkAction: { path: string; label: string } | null = !bulkBase ? null
    : !bulkCount ? bulkBase
    : { ...bulkBase, label: t('bulk.withCount', { label: bulkBase.label, n: bulkCount, defaultValue: '{{label}} ({{n}})' }) as string };
  // 「모두 답변 불필요」·「모두 확인완료」는 메일 자체의 상태라 공용 메일함이면 같이 보는 사람 모두에게 바뀐다
  //   (읽음만 사람별). 대상에 공용 메일함이 섞일 때만 확인 단계에서 보이는 글자로 알린다 — title 은 폰에서 안 뜬다(2026-11-10 Fable).
  const bulkTouchesTeamInbox = !!bulkBase && bulkBase.path !== 'bulk-read'
    && (accountFilter ? accounts.some((a) => a.id === accountFilter && !a.is_personal) : accounts.some((a) => !a.is_personal));
  const armBulk = useCallback(() => {
    setBulkConfirm(true);
    if (bulkTimer.current) clearTimeout(bulkTimer.current);
    bulkTimer.current = setTimeout(() => setBulkConfirm(false), 4000);  // 4초 후 자동 원복
  }, []);
  const doBulk = useCallback(async () => {
    if (!businessId || bulkBusy || !bulkAction) return;
    if (bulkTimer.current) clearTimeout(bulkTimer.current);
    setBulkBusy(true);
    try {
      // ★ 계정 필터를 같이 보낸다 — 수를 세는 쪽(`loadCounts`)은 이 필터를 태우는데 실행하는 쪽이
      //   안 태워서, "이 계정만" 을 골라 두면 **적힌 수와 지우는 대상이 달랐다**(Fable 20차 ③).
      const r = await apiFetch(`/api/businesses/${businessId}/email-threads/${bulkAction.path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ all: true, folder, ...(accountFilter ? { account_id: accountFilter } : {}) }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok) return;  // 실패 시 확인 버튼 유지(거짓 완료 방지) — 4초 후 자동 원복
      // 상한에 닿았으면 조용히 넘어가지 않는다 — 남은 것이 있다는 사실이 화면에 남아야 한다
      //   (다음 로드에서 배지가 그대로면 사용자는 "안 먹었다" 로 읽는다).
      // 성공하면 그 사실로 갱신한다 — 한 번 켜 두고 폴더를 바꿀 때까지 놔두면
      //   이미 다 끝난 뒤에도 "일부만 처리했다" 가 남는다(Fable 21차 소견3).
      setBulkCapped(!!j?.data?.capped);
      setBulkConfirm(false);
      await loadList();
      loadCounts();
    } catch { /* 무시 — 실패 시 목록 그대로 */ } finally { setBulkBusy(false); }
  }, [businessId, bulkBusy, bulkAction, folder, accountFilter, loadList, loadCounts]);
  useEffect(() => { setBulkConfirm(false); setBulkCapped(false); }, [folder]);  // 폴더 바뀌면 확인 상태 리셋

  // 라벨 토글 (상세) — 현재 라벨 배열에 추가/제거
  const toggleLabel = useCallback((name: string) => {
    if (!detail) return;
    const cur = detail.labels || [];
    const next = cur.includes(name) ? cur.filter(l => l !== name) : [...cur, name];
    patchThread(detail.id, { labels: next });
  }, [detail, patchThread]);

  // 팔로우 토글 (상세)
  const toggleFollow = useCallback(async () => {
    if (!detail || !businessId) return;
    const next = !detail.my_following;
    const prevFollowing = detail.my_following;
    setDetail(prev => (prev ? { ...prev, my_following: next } : prev));
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-threads/${detail.id}/follow`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ follow: next }),
      });
      if (!r.ok) { setDetail(prev => (prev ? { ...prev, my_following: prevFollowing } : prev)); return; }  // 실패 시 되돌림
      loadCounts();
    } catch { setDetail(prev => (prev ? { ...prev, my_following: prevFollowing } : prev)); }
  }, [detail, businessId, loadCounts]);

  const labelColor = useCallback((name: string) => labelMaster.find(l => l.name === name)?.color || '#14B8A6', [labelMaster]);

  // 담당자 지정 — 상세 밴드2 의 담당 칩 팝오버가 부른다(멤버 목록 버튼).
  // 답변 담당 — 지정하면 서버가 «메일 답변» 업무를 만든다(services/mailReplyTask). 실패하면 되돌리고 **이유를 칩 안에 말한다**
  //   (업무 작성자·관리자만 담당을 바꿀 수 있다 — 403 을 조용히 삼키면 «눌러도 안 바뀜» 이 된다).
  const [assignError, setAssignError] = useState<string | null>(null);
  useEffect(() => { setAssignError(null); }, [detail?.id]);
  const assignTo = useCallback(async (uid: number | null) => {
    if (!detail || !businessId) return;
    const prevUid = detail.assignee_user_id; const prevName = detail.assignee_name;
    const threadId = detail.id;
    setAssignError(null);
    setDetail(prev => (prev ? { ...prev, assignee_user_id: uid, assignee_name: uid ? (members.find(m => m.user_id === uid)?.name || null) : null } : prev));
    const revert = (msg: string) => {
      setDetail(prev => (prev && prev.id === threadId ? { ...prev, assignee_user_id: prevUid, assignee_name: prevName } : prev));
      setAssignError(msg);
    };
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-threads/${threadId}/assign`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: uid }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const code = String(j?.message || '');
        revert(code === 'cannot_reassign_task'
          ? t('replyOwner.errReassign', { defaultValue: '연결된 업무를 만든 사람이나 관리자만 담당을 바꿀 수 있어요.' }) as string
          : code === 'assignee_cannot_see_mail'
            ? t('replyOwner.errCannotSee', { defaultValue: '그 멤버는 이 메일함을 볼 수 없어요.' }) as string
            : t('replyOwner.errGeneric', { defaultValue: '담당을 바꾸지 못했어요. 다시 시도해 주세요.' }) as string);
        return;
      }
      // 업무를 못 만들었으면(업무 메뉴 권한 없음 등) 담당만 정해진 것 — 그 사실을 말한다.
      if (uid && j?.data && !j.data.task_id) setAssignError(t('replyOwner.errNoTask', { defaultValue: '담당은 정했지만 업무는 만들지 못했어요(업무 메뉴 권한).' }) as string);
      if (j?.data?.task_id) setDetail(prev => (prev && prev.id === threadId ? { ...prev, reply_task: { id: j.data.task_id, status: prev.reply_task && prev.reply_task.id === j.data.task_id ? prev.reply_task.status : 'not_started', assignee_id: uid } } : prev));
      loadCounts();
    } catch { revert(t('replyOwner.errGeneric', { defaultValue: '담당을 바꾸지 못했어요. 다시 시도해 주세요.' }) as string); }
  }, [detail, businessId, members, loadCounts, t]);

  // 새 라벨 생성 (마스터 추가 후 현재 스레드에 적용)
  const [newLabelName, setNewLabelName] = useState('');
  const [labelBusy, setLabelBusy] = useState(false);
  const createLabel = useCallback(async () => {
    const nm = newLabelName.trim();
    if (!nm || !businessId || labelBusy) return;
    setLabelBusy(true);
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-labels`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: nm }),
      });
      const j = await r.json();
      if (j.success) {
        setLabelMaster(j.data || []);
        setNewLabelName('');
        if (detail && !(detail.labels || []).includes(nm)) toggleLabel(nm);
      }
    } catch { /* noop */ } finally { setLabelBusy(false); }
  }, [newLabelName, businessId, labelBusy, detail, toggleLabel]);


  // 스레드 detail fetch + auto mark-read
  // ★ 마지막으로 연 스레드만 화면에 반영한다 (2026-10-07 순찰 실측). 알림에서 다른 메일을 열면 keep-alive 탭의
  //   옛 스레드 요청과 새 요청이 **동시에** 날아갔고(7980·8057), 늦게 온 옛 응답이 새 상세를 덮거나
  //   옛 요청의 실패가 새 화면을 «오류» 로 만들 수 있었다.
  const detailReqRef = useRef(0);
  // 직전에 자동 읽음을 판단한 스레드 — 같은 메일을 신호로 다시 읽을 때(silentReload·재시도)는 «새로 여는» 것이 아니다.
  //   «안 읽음으로 표시» 한 메일을 열어 둔 다른 탭이 신호 한 번에 표시를 풀지 않게 한다(docs/QMAIL_MARK_UNREAD_DESIGN.md §6).
  const autoReadIdRef = useRef<number | null>(null);
  useEffect(() => { if (!activeId) autoReadIdRef.current = null; }, [activeId]);
  // 방금 «안 읽음으로 표시» 한 스레드 — 닫은 뒤 늦게 도착한 상세 응답·신호 재조회가 표시를 풀지 못하게 한다.
  //   실제로 다시 열 때(activeId 가 다시 서는 순간, 아래 상세 effect)만 지운다(Fable 완료 검증 1차 B1, 2026-11-13).
  const justMarkedRef = useRef<number | null>(null);
  const loadDetail = useCallback(async (id: number) => {
    if (!businessId) return;
    // 방금 «안 읽음으로 표시» 하고 닫은 메일 — 신호 재조회(옛 activeId 를 쥔 silentReload)가 닫힌 상세를 다시 그리지 않게.
    //   실제로 다시 열면 상세 effect 가 이 표를 먼저 지운다.
    if (justMarkedRef.current === id) return;
    const reqNo = ++detailReqRef.current;
    const stale = () => reqNo !== detailReqRef.current;
    setDetailLoading(true);
    setDetailStatus('loading');
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-threads/${id}`);
      if (stale()) return;
      // ★ 실패를 삼키지 않는다 (2026-08-30). 여태는 `if (j.success)` 만 처리해서
      //   404·403·429·500 이 전부 아래 **"메일에서 시작해 보세요" 온보딩**으로 떨어졌다 —
      //   알림을 눌러 들어온 사용자에게 그 문구는 거짓말이다.
      if (r.status === 404) {
        // Q6 — URL 이 현재 워크스페이스라 다른 워크스페이스 스레드는 404 다. 내 다른 워크스페이스 것이면 "찾을 수 없음" 이 거짓말이다.
        const other = await findOtherWorkspaceOf('email_thread', id, businessId);
        if (stale()) return;
        setDetail(null);
        setThreadOtherBiz(other);
        setDetailStatus(other ? 'other_workspace' : 'not_found');
        dropRememberedRef.current(id);   // 열 수 없는 메일은 탭을 오갈 때 다시 열지 않는다
        return;
      }
      if (r.status === 403) { dropRememberedRef.current(id); setDetailStatus('forbidden'); setDetail(null); return; }
      if (!r.ok) { setDetailStatus('error'); setDetail(null); return; }
      const j = await r.json().catch(() => null);
      if (stale()) return;
      if (!j || j.success === false) { setDetailStatus('error'); setDetail(null); return; }
      if (j.success) {
        // 합쳐진 스레드의 옛 번호로 열었다(알림·메일 링크) — 서버가 새 스레드를 돌려준다. 주소를 새 번호로 바꾸면
        //   위 activeId 효과가 새 번호로 다시 연다(같은 상세를 두 번 그리지 않게 여기서는 멈춘다).
        if (j.data && j.data.redirected_from && Number(j.data.id) !== id) {
          setSp((prev) => { const n = new URLSearchParams(prev); n.set('thread', String(j.data.id)); return n; }, { replace: true });
          return;
        }
        setDetailStatus('ready');
        setDetail(j.data);
        // 자동 읽음 처리 (unread_count 있을 때만) — 내가 «안 읽음으로 표시» 한 메일은 **새로 열 때만** 읽음으로 돌린다
        const freshOpen = autoReadIdRef.current !== id;
        autoReadIdRef.current = id;
        if (j.data.unread_count > 0 && justMarkedRef.current !== id && (!j.data.marked_unread || freshOpen)) {
          const mr = await apiFetch(`/api/businesses/${businessId}/email-threads/${id}/mark-read`, { method: 'POST' });
          // 지금 연 사람(나)은 읽은 것이다 — «읽음 n/m» 명단이 연 직후에도 나를 «안 읽음» 에 두지 않게(받아 온 명단은 읽기 전 것).
          if (mr.ok && myUserId) {
            const at = new Date().toISOString();
            setDetail(prev => (prev && prev.id === j.data.id && prev.read_status ? {
              ...prev, unread_count: 0,
              read_status: { ...prev.read_status, readers: prev.read_status.readers.map(r => (r.user_id === myUserId && !r.read ? { ...r, read: true, read_at: at } : r)) },
            } : prev));
          }
          // ★ 2R-1 — silent 로 부른다. 일반 loadList 는 좌측 목록을 로딩 상태로 되돌려,
          //   **미읽음 메일을 클릭할 때마다** 목록이 깜빡이고 스크롤이 리셋됐다
          //   (Irene: "리스트에서 다른 이메일 클릭하면 계속 제대로 안나와").
          loadList({ silent: true });
          loadCounts();
        }
      }
    } catch (e) {
      if (stale()) return;
      setDetailStatus('error');
      setErrorMsg((e as Error).message);
    } finally {
      if (!stale()) setDetailLoading(false);
    }
  }, [businessId, loadList, loadCounts, setSp, myUserId]);

  useEffect(() => { setHandledIds(new Set()); }, [folder, accountFilter, qDebounced, labelFilter, projectFilter]);
  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => { loadCounts(); }, [loadCounts]);
  useEffect(() => { loadAccounts(); }, [loadAccounts]);
  useEffect(() => { loadLabels(); }, [loadLabels]);
  useEffect(() => {
    if (!businessId) return;
    let alive = true;
    (async () => {
      try {
        const r = await apiFetch(`/api/projects/?business_id=${businessId}&status=active`);
        const j = await r.json();
        if (!alive || !j.success) return;
        setProjectOpts((j.data || []).map((p: { id: number; name: string }) => ({ id: p.id, name: p.name })));
      } catch { /* 필터는 부가 기능 — 실패해도 리스트는 뜬다 */ }
    })();
    return () => { alive = false; };
  }, [businessId]);
  // 메일 본문(iframe)은 내용만큼 커져야 한다 — 고정 높이면 긴 메일이 잘려 보인다.
  // sandbox 안(스크립트 격리)에서 높이만 postMessage 로 알려준다. 본문은 DOMPurify 로 정제된 것.
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { planqMailFrame?: number; h?: number } | null;
      if (!d || typeof d.planqMailFrame !== 'number' || typeof d.h !== 'number') return;
      const id = d.planqMailFrame;
      const h = Math.min(Math.max(d.h, 32), 6000);
      setFrameH(prev => (prev[id] === h ? prev : { ...prev, [id]: h }));
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);
  useEffect(() => { loadMembers(); }, [loadMembers]);
  useEffect(() => { loadFaqSuggestions(); }, [loadFaqSuggestions]);
  // ★ 2026-12-21 — 상세 effect 는 **연 메일(activeId)이 바뀔 때만** 돈다. loadDetail 을 deps 에 두면 그 함수가 새로 만들어질
  //   때마다(loadList ← 폴더·필터·t, loadCounts ← 계정 필터 …) 같은 메일을 비우고(뼈대) 다시 읽었다 — AI 답장 초안 링크
  //   (?reply=1)로 들어오면 답장창이 떴다가 뼈대로 돌아가 다시 그려져 «안 열린다» 로 보였다(운영 12:04 기록: 같은 상세 2번 ·
  //   답장 폼 부품 2번 · 초안 PUT). 최신 loadDetail 은 ref 로 읽는다.
  const loadDetailRef = useRef(loadDetail);
  loadDetailRef.current = loadDetail;
  useEffect(() => {
    // ★ 2R-1 — 옛 스레드 내용을 **즉시** 지운다. 여태는 새 데이터가 도착할 때까지 옛 본문이
    //   그대로 떠 있어서 클릭해도 화면이 안 바뀌는 것처럼 보였다
    //   (Irene: "리스트 클릭해도 상세내용이 너무 늦게 나와"). silentReload 는 이 effect 를
    //   타지 않으므로 열려 있는 화면이 깜빡이지 않는다.
    setDetail(null);
    if (activeId) {
      if (unreadOnly) keepReadIdsRef.current.add(activeId);   // «안 읽음만» 에서 연 행은 읽어도 제자리에 남긴다
      justMarkedRef.current = null; void loadDetailRef.current(activeId);     // 새로 여는 것 — 방금 표시한 메일도 열면 읽음
    }
  }, [activeId, businessId]);   // eslint-disable-line react-hooks/exhaustive-deps -- unreadOnly 가 바뀌면 thread 가 지워진다 · loadDetail 은 ref(위)

  const onMarkSpam = async () => {
    if (!detail || !businessId) return;
    const path = detail.status === 'spam' ? 'mark-not-spam' : 'mark-spam';
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-threads/${detail.id}/${path}`, { method: 'POST' });
      const j = await r.json();
      if (j.success) {
        setActive(null);
        loadList();
        loadCounts();
      }
    } catch (e) {
      setErrorMsg((e as Error).message);
    }
  };

  // 상세 헤더 ⋯ — **가끔 쓰는** 액션만 접는다. 자주 쓰는 둘(팔로우·업무 추출)은 밴드2 에 남는다.
  //   ★ "답 없으면" 은 값이 하나뿐인 택일이라 셀렉트 대신 체크 항목으로 편다.
  //     옛 구조는 라벨 + PlanQSelect 로 툴바에서 150px 를 상시 먹었고, 그것이 밴드가
  //     3줄로 감기던 주된 원인이었다(실측 137px).
  // «안 읽음으로 표시»(나만) — 성공하면 상세를 닫는다(열어 둔 채면 자동 읽음이 바로 다시 푼다). docs/QMAIL_MARK_UNREAD_DESIGN.md §6·§7
  const markUnread = useCallback(async (threadId: number) => {
    if (!businessId) return;
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-threads/${threadId}/mark-unread`, { method: 'POST' });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) throw new Error('mark_unread_failed');
      // 날아가 있는 상세 응답을 버린다 — 닫은 뒤 늦게 와서 상세를 다시 그리고 자동 읽음으로 표시를 풀던 길(B1)
      detailReqRef.current += 1;
      setDetailLoading(false);
      justMarkedRef.current = threadId;
      setDetail(null);
      clearSelection();
      loadList({ silent: true });
      loadCounts();
    } catch {
      setErrorMsg(t('actions.markUnreadFailed', { defaultValue: '안 읽음으로 표시하지 못했습니다. 다시 시도해 주세요.' }) as string);
    }
  }, [businessId, clearSelection, loadList, loadCounts, t]);

  // «고객으로 등록» — 상대 주소·드로어(addressActions)는 아래에서 만들어지므로 ref 로 잇는다.
  const registerClientRef = useRef<() => void>(() => {});
  const detailMenuItems = useMemo<OverflowItem[]>(() => {
    if (!detail) return [];
    const cur = String(detail.follow_up_days ?? 'default');
    const items: OverflowItem[] = [
      // ★ 2026-11-27 (Irene: "상담으로 보내기가 아니라 이 이메일주소를 고객으로 등록하기가 중요") — 맨 위.
      //   고객에 연결된 스레드는 등록할 것이 없으니 «고객 보기» 로 바꾼다.
      detail.client ? {
        key: 'client-view',
        label: t('actions.viewClient', { defaultValue: '고객 보기' }) as string,
        onClick: () => { if (detail.client) openClientTab(detail.client.id); },
        testId: 'mail-detail-view-client',
      } : {
        key: 'client-register',
        label: t('actions.registerClient', { defaultValue: '고객으로 등록' }) as string,
        onClick: () => { registerClientRef.current(); },
        testId: 'mail-detail-register-client',
      },
      // 폰에서는 밴드2 의 [팔로우] 가 여기로 온다(밴드에서는 빠진다)
      ...(isPhone ? [{
        key: 'follow',
        label: (detail.my_following
          ? t('actions.following', { defaultValue: '팔로우 중' })
          : t('actions.follow', { defaultValue: '팔로우' })) as string,
        checked: !!detail.my_following,
        onClick: () => { void toggleFollow(); },
        testId: 'mail-detail-follow-menu',
      }] : []),
      ...(detail.can_mark_unread ? [{
        key: 'mark-unread',
        label: t('actions.markUnread', { defaultValue: '안 읽음으로 표시' }) as string,
        onClick: () => { void markUnread(detail.id); },
        testId: 'mail-detail-mark-unread',
      }] : []),
    ];
    // ★ 2026-09-16 — [상담으로 보내기]. 자동 유입 기준을 «관계가 증명된 것만» 으로 좁혔으므로
    //   기계가 놓친 문의를 사람이 올리는 문이 필요하다(services/saleMailCriteria 와 한 벌).
    //   이미 고객에 연결된 스레드는 상담이 아니라 그 고객의 이력이다 — 그때는 내지 않는다.
    if (!detail.client) {
      items.push({
        key: 'sale-promote',
        label: t('actions.promoteToSale', { defaultValue: '상담으로 보내기' }) as string,
        onClick: () => { void promoteThread(detail.id); },
        testId: 'mail-detail-promote-sale',
      });
    }
    // 스팸은 구분선 뒤로 — 자주 쓰는 팔로우와 빨간 «스팸으로» 가 붙어 있지 않게(Fable 검증 2026-11-28 S5)
    items.push({
      key: 'spam',
      label: detail.status === 'spam'
        ? t('actions.notSpam', { defaultValue: '스팸 해제' }) as string
        : t('actions.markSpam', { defaultValue: '스팸으로' }) as string,
      onClick: () => { void onMarkSpam(); },
      danger: detail.status !== 'spam',
      dividerBefore: true,
      testId: 'mail-detail-spam',
    });
    // ★ 2026-09-09 (Irene: "... 메뉴의 3일 뒤, 7일 뒤, 14일 뒤... 이게 뭐야? 답 없으면이 누가?
    //   받은 메일에서 이게 무슨 알림인지 이해가 안가.")
    //   이 기능(#384)은 **내가 보낸 메일에 상대가 답을 안 하면 나에게 알리는** 것이다.
    //   ① 그런데 마지막 메시지가 '받은 메일' 인 스레드에도 똑같이 떴다 — 거기서는 답을 기다리는 쪽이
    //      내가 아니라 상대라 뜻이 없다. **내가 마지막으로 보낸 스레드에만** 보인다.
    //   ② 라벨이 "답 없으면" 이라 **누가 누구를 기다리는지** 가 빠져 있었다. 문장으로 말한다.
    if (detail.last_message_direction === 'outbound') {
      FOLLOW_UP_OPTIONS(t).forEach((o, i) => {
        items.push({
          key: 'fu-' + o.value,
          label: o.label,
          checked: cur === o.value,
          groupLabel: i === 0 ? (t('followUp.label', { defaultValue: '상대가 답장하지 않으면 알려주기' }) as string) : undefined,
          dividerBefore: i === 0,
          onClick: () => setFollowUpDays(detail.id, o.value === 'default' ? null : Number(o.value)),
        });
      });
    }
    return items;
    // onMarkSpam 은 매 렌더 새로 만들어지는 평범한 함수라 deps 에 넣으면 메모가 무의미해진다.
    //   detail.id·status·follow_up_days 가 바뀔 때만 다시 만들면 충분하다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail?.id, detail?.status, detail?.client, detail?.follow_up_days, detail?.last_message_direction, detail?.can_mark_unread, detail?.my_following, isPhone, toggleFollow, t, setFollowUpDays, promoteThread, markUnread]);

  // ── 실시간 silent 갱신 (socket / visibility) — 스피너 없이 list+counts+열린 detail 갱신
  const lastSilentAt = useRef(0);
  const silentReload = useCallback(() => {
    lastSilentAt.current = Date.now();
    loadList({ silent: true });   // 제자리 병합 — 스크롤도 순서도 흔들지 않는다
    loadCounts();
    loadAccounts();
    if (activeId) loadDetail(activeId);
  }, [loadList, loadCounts, loadAccounts, activeId, loadDetail]);
  const silentReloadRef = useRef(silentReload);
  useEffect(() => { silentReloadRef.current = silentReload; }, [silentReload]);

  // ★ 보이지 않을 때 온 신호는 «다시 읽을 것 있음» 표시만 하고, 다시 보이는 순간 한 번 읽는다 (2026-10-21).
  //   Irene: *"요즘 좀 느리고 불안정하게 데스크탑앱이 버벅거리는데"* — 실측: 숨은 메일 탭(탭 모드 keep-alive)·
  //   내린 창이 메일 신호 한 번마다 목록·폴더 수 10건·계정을 통째로 다시 읽었다(신호 3번 = 메일 요청 30건).
  //   신호는 워크스페이스 방 전체로 가서(누가 읽음·확인완료만 눌러도) 메일 탭을 열어 둔 사람 모두에게 곱해진다.
  //   보고 있을 때는 그대로 즉시 갱신한다(§16 실시간 계약).
  const reallyVisible = useReallyVisible();
  const reallyVisibleRef = useRef(reallyVisible);
  reallyVisibleRef.current = reallyVisible;
  const staleWhileHidden = useRef(false);
  useEffect(() => {
    if (!user || !businessId) return;
    let pending: number | null = null;
    const debounced = () => {
      if (!reallyVisibleRef.current) { staleWhileHidden.current = true; return; }
      if (pending) return;
      pending = window.setTimeout(() => { pending = null; silentReloadRef.current(); }, 250);
    };
    // 다른 워크스페이스의 신호는 이 화면과 무관하다 — 소켓은 소속 워크스페이스 방에 전부 든다(개인 메일은 user 방).
    const onSignal = (p: unknown) => {
      const bid = p && typeof p === 'object' ? Number((p as { business_id?: unknown }).business_id) : NaN;
      if (Number.isFinite(bid) && bid > 0 && bid !== businessId) return;
      debounced();
    };
    joinRoom(`business:${businessId}`);
    const offNew = onSocket('mail:new', onSignal);
    const offUpdated = onSocket('mail:updated', onSignal);
    // 자동 접수 확인이 나갔다 — 열린 스레드의 «자동 접수 확인» 줄·메일함 «자동» 표시를 다시 읽는다(신호만, 설계 §3)
    const offAutoAck = onSocket('mail:auto_ack', onSignal);
    const onLocal = () => debounced();
    window.addEventListener('mail:refresh', onLocal);
    // 소켓이 끊겼다 다시 붙으면 그 사이 도착한 메일은 신호가 다시 오지 않는다 — 서버에서 다시 읽는다.
    window.addEventListener('socket:reconnected', onLocal);
    return () => {
      if (pending) window.clearTimeout(pending);
      window.removeEventListener('mail:refresh', onLocal);
      window.removeEventListener('socket:reconnected', onLocal);
      leaveRoom(`business:${businessId}`);
      offNew(); offUpdated(); offAutoAck();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, businessId]);

  useVisibilityRefresh(useCallback(() => {
    staleWhileHidden.current = false;
    silentReloadRef.current();
    const s = getSocket();
    if (s && !s.connected) s.connect();
  }, []));
  // 숨은 동안 신호가 있었는데 위 복귀 갱신이 간격 제한(5초)으로 건너뛰었으면 여기서 한 번 읽는다.
  useEffect(() => {
    if (!reallyVisible || !staleWhileHidden.current) return;
    staleWhileHidden.current = false;
    if (Date.now() - lastSilentAt.current > 1000) silentReloadRef.current();
  }, [reallyVisible]);

  // ── 답장 컴포저 ──
  const [replyOpen, setReplyOpen] = useState(false);
  // 답장 «크게 쓰기» — 본문 칸만 화면 가운데 판으로(components/Common/FocusBlock). 답장 창을 닫거나 다른 메일로 가면 닫는다.
  const replyFocus = useFocusBlock();
  const { exit: replyFocusExit } = replyFocus;
  // 답장창 안에서 초안이 들어간 자리(에디터 머리)로 스크롤하라는 신호 — AI 초안·Cue 초안을 채운 뒤 올린다.
  const [replyScrollTick, setReplyScrollTick] = useState(0);
  const replyComposerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!replyScrollTick) return;
    const id = requestAnimationFrame(() => {
      const c = replyComposerRef.current;
      const ed = c?.querySelector('.pq-rich-editor');
      const footer = c?.closest('[data-pq-writing]') as HTMLElement | null;
      if (!ed || !footer) return;
      // 폰에서는 답장 줄이 제 상자로 스크롤하지 않는다 — 바깥 상세 칸(DetailScroll)이 굴린다.
      const sc = getComputedStyle(footer).overflowY === 'visible' ? (footer.parentElement as HTMLElement | null) : footer;
      if (!sc) return;
      sc.scrollTop += ed.getBoundingClientRect().top - sc.getBoundingClientRect().top - 8;
    });
    return () => cancelAnimationFrame(id);
  }, [replyScrollTick]);
  // 보내는 주소의 최신값 — aiSuggest 가 선언보다 앞에 있어 상태를 직접 못 읽는다(아래 fromAliasId 선언 뒤에서 맞춘다).
  const fromAliasRef = useRef<number | null>(null);
  // 답장을 보낼 메일함 — null = 이 메일이 온 메일함(기본). 다른 메일함(회사·개인)을 고르면 그 id
  //   (2026-11-04 Irene «답장하기에 보내는 사람에 왜 개인메일만 나와? … 등록된 모든 메일이 보내는 메일로 나와야지»).
  //   서버(POST …/messages · mail-outgoing-identity)가 같은 account_id 를 받아 접근 가능 메일함인지 다시 본다.
  const [replyAccountId, setReplyAccountId] = useState<number | null>(null);
  const replyAccountRef = useRef<number | null>(null);
  replyAccountRef.current = replyAccountId;
  const [replyHtml, setReplyHtml] = useState('');
  const [replyCc, setReplyCc] = useState('');   // 답장 참조(CC) — 콤마 문자열(CcField)
  // 답장 받는 사람·숨은참조 — 콤마 문자열. 받는 사람은 «보낸 사람에게만 / 전체 답장» 이 채우고 사람이 고칠 수 있다(2026-11-13).
  const [replyTo, setReplyTo] = useState('');
  const [replyBcc, setReplyBcc] = useState('');
  const [replyMode, setReplyMode] = useState<ReplyMode>('sender');
  const replyModeAsk = useRef<ReplyMode | null>(null);   // «전체 답장» 버튼으로 열 때 — 열린 뒤 그 범위로 채운다
  const replyAutoCc = useRef<string[]>([]);              // 전체 답장이 넣은 참조 — 범위를 되돌리면 이것만 뺀다
  const [replyUploads, setReplyUploads] = useState<File[]>([]);
  const [replyFileIds, setReplyFileIds] = useState<number[]>([]);
  const [cSignature, setCSignature] = useState(true);
  // #262 — 이 발송에만 서명 빼기. 계정 설정(signature_enabled)은 건드리지 않는다.
  const [replySignature, setReplySignature] = useState(true);
  // ★ 2026-09-10 (Irene): "제가 곧 답변드리겠습니다" 처럼 **임시 답변**을 보내는 경우가 있다.
  //   그때는 답장을 보냈어도 답변 필요에 남아 있어야 한다. 기본은 꺼짐 — 체크한 사람만.
  //   (모든 답장을 남기면 답변 필요 목록이 곧 전체 메일이 되어 숫자가 뜻을 잃는다.)
  const [keepReplyNeeded, setKeepReplyNeeded] = useState(false);
  const [sending, setSending] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  // AI 요청 바의 오류는 **바 바로 아래**에 말한다(2026-11-23 Irene «답변을 수정할 수 없어. 아예 안나와») —
  //   옛 코드는 보내기 오류와 같은 줄(첨부 칸 아래)에 띄워, 저장된 초안이 있어 막힌 경우 등 화면 밖에서 조용했다.
  const [aiError, setAiError] = useState<string | null>(null);
  // 60초가 넘으면 «오래 걸린다» 고 말한다. 침묵은 고장과 구별되지 않는다.
  const [aiSlow, setAiSlow] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiFaqSources, setAiFaqSources] = useState<string[]>([]); // M4 — AI 답변이 활용한 등록 FAQ
  const [aiInstruction, setAiInstruction] = useState(''); // #192 — 초안 수정 요청(추가 지시)

  // AI 답변 제안 (Cue) — 마지막 inbound 기반 초안 → 컴포저 채움
  const aiSuggest = useCallback(async () => {
    if (!detail || !businessId || aiBusy) return;
    // #192 — 수정 요청이 있으면 그 지시 + 현재 초안을 함께 보내 다듬는다(원샷 재생성 대신 refine).
    const instruction = aiInstruction.trim();
    // #262 — **초안이 있는데 지시가 없으면 재생성하지 않는다.** 옛 동작은 빈 body 를 보내
    //   원샷 전체 재생성이라, 사용자가 손본 초안이 통째로 날아갔다.
    //   Irene: "두번째는 ai에게 원하는 요청을 넣게 해줘. 처음 작성한거에서 마음대로 또 바꾸고 바꾸고 해서 뭐해."
    //   첫 생성(초안 없음)은 그대로 지시 없이 동작한다 — 마찰을 늘리지 않는다.
    if (!instruction && !isEmptyHtml(replyHtml)) {
      setAiError(t('reply.aiInstructionRequired', {
        defaultValue: '이미 초안이 있어요. 어떻게 고칠지 위 Cue 요청란에 적어 주세요.',
      }) as string);
      aiInstructionRef.current?.focus();
      return;
    }
    setAiBusy(true);
    setAiError(null);
    setAiSlow(false);
    const slowTimer = window.setTimeout(() => setAiSlow(true), 60_000);
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-threads/${detail.id}/ai-suggest`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        // 보내는 주소 — 맺음 이름을 이 답장이 실제로 나갈 신원에 맞춘다(서버 services/mailClosing)
        body: JSON.stringify({
          // 초안 없이 요청만 = «이런 답장을 써 줘» (서버가 초안 유무로 문장을 가른다)
          ...(instruction ? { instruction, current_draft: isEmptyHtml(replyHtml) ? undefined : replyHtml } : {}),
          ...(fromAliasRef.current ? { from_alias_id: fromAliasRef.current } : {}),
          ...(replyAccountRef.current ? { account_id: replyAccountRef.current } : {}),
        }),
      });
      const j = await r.json();
      if (!j.success) {
        const map: Record<string, string> = {
          cue_usage_limit_exceeded: t('reply.aiLimitExceeded', { defaultValue: '이번 달 Cue 사용량을 모두 썼어요.' }) as string,
          ai_unavailable: t('reply.aiUnavailable', { defaultValue: 'Cue 를 잠시 사용할 수 없어요.' }) as string,
          no_inbound_message: t('reply.aiNoInbound', { defaultValue: '답장할 받은 메일이 없어요.' }) as string,
          // 받은 메일을 그대로 베낀 초안은 서버가 막는다. 무엇을 쓸지 알려주면 제대로 나온다.
          // 빈 초안 — 서버가 조용히 성공으로 내보내던 것을 422 로 바꿨다(2026-09-16)
          ai_empty: t('reply.aiEmpty', {
            defaultValue: 'Cue 가 이번엔 초안을 만들지 못했어요. 다시 시도하거나 위 Cue 요청란에 요청을 적어 주세요.',
          }) as string,
          ai_echoed_inbound: t('reply.aiEchoed', {
            defaultValue: '받은 메일을 되풀이하는 초안만 나왔어요. 어떤 답을 보내고 싶은지 위 Cue 요청란에 적어 주세요.',
          }) as string,
        };
        setAiError(map[j.message] || (t('reply.aiFailed', { defaultValue: 'Cue 초안을 만들지 못했어요' }) as string));
        // 이 둘은 «요청을 적어 주세요» 로 끝난다 — 요청 바(본문 위, 늘 보인다)로 커서를 옮긴다.
        if (j.message === 'ai_echoed_inbound' || j.message === 'ai_empty') {
          window.setTimeout(() => aiInstructionRef.current?.focus(), 0);
        }
        return;
      }
      // ★ 빈 초안이 와도 **말한다.** 예전엔 여기서 조용히 지나가 "아무 반응 없음" 이 됐다.
      // ★ 채운 자리로 데려간다 — [AI 초안 다시 생성] 은 답장창 맨 아래라, 그 자리에 머물면 새 초안이 위쪽 화면 밖에서
      //   바뀌어 «어디에 들어갔는지 모르겠다» 가 된다(2026-10-12 Irene).
      if (j.data?.suggestion) { setReplyHtml(j.data.suggestion); setReplyScrollTick((n) => n + 1); }
      else {
        setAiError(t('reply.aiEmpty', {
          defaultValue: 'Cue 가 이번엔 초안을 만들지 못했어요. 다시 시도하거나 위 Cue 요청란에 요청을 적어 주세요.',
        }) as string);
        return;
      }
      setAiFaqSources(j.data?.faq_used ? (j.data.faq_sources || []) : []);
      if (instruction) setAiInstruction(''); // 반영됐으니 요청란 비움
    } catch (e) {
      setAiError((e as Error).message);
    } finally { window.clearTimeout(slowTimer); setAiSlow(false); setAiBusy(false); }
  }, [detail, businessId, aiBusy, t, aiInstruction, replyHtml]);

  // 스레드 전환 시 컴포저 초기화 — 답장창은 닫힌 채로. 먼저 내용을 읽고, 답장하기를 누르면 열린다.
  useEffect(() => {
    void sendPendingDraft(replyPendingRef);   // 떠나는 스레드에 걸려 있던 답장 초안부터 보낸다(아래 D-C3)
    setReplyOpen(false); setReplyHtml(''); setReplyCc(''); setReplyUploads([]); setReplyFileIds([]); setReplyError(null); setAiError(null); setAiFaqSources([]);
    setReplyTo(''); setReplyBcc(''); setReplyMode('sender'); replyAutoCc.current = [];
    replyLoadFailed.current = false; setReplyDraftStatus((st) => (st === 'loadFailed' ? 'idle' : st));
  }, [activeId]);

  // ?reply=1 — AI 앱(ChatGPT·Claude)이 만든 답장 초안의 링크(설계 docs/AI_AGENT_M3_DESIGN.md §3.4).
  //   그 스레드가 열리면 답장 폼을 연 채 시작한다 — 초안 본문은 아래 복원 effect 가 서버에서 가져오고,
  //   받는 사람은 폼이 원 스레드에서 계산한다(초안에 주소를 싣지 않는다). 보내기는 사람이 누른다.
  //   한 번 열면 주소에서 뺀다 — 남겨 두면 새로고침·뒤로가기마다 폼이 다시 열린다.
  //   ★ 여는 것과 주소에서 빼는 것을 **다른 커밋**에서 한다 — 같은 커밋에 위 «폴더 맞추기» effect 가 주소를 바꾸면
  //     여기 setSp 가 그 전 주소를 기준으로 덮어써 폴더 동기화가 사라진다(setSearchParams 는 렌더 시점 주소를 본다).
  //   ★ 2026-10-12 — 주소에 ?reply=1 이 **올 때마다** 연다(같은 메일·이미 열린 답장창이어도). Cue 패널에서 보던 메일에
  //     초안을 만들면 주소만 바뀌는데, 옛 코드는 «이 메일에서 한 번 열었다» 로 건너뛰어 답장창이 그대로였고
  //     초안도 다시 안 읽어 «어디에 들어갔는지 모르겠다» 가 됐다. 그래서 초안 다시 읽기 신호(replyDraftReload)도 같이 준다.
  const replyParam = sp.get('reply') === '1';
  const replyParamHandled = useRef(false);
  const [replyDraftReload, setReplyDraftReload] = useState(0);
  useEffect(() => {
    if (!replyParam) { replyParamHandled.current = false; return; }
    if (!activeId || detail?.id !== activeId) return;
    if (!replyParamHandled.current) {
      replyParamHandled.current = true;
      setReplyOpen(true); setReplyDraftReload((n) => n + 1); setReplyScrollTick((n) => n + 1);
      return;
    }
    setSp((prev) => { const n = new URLSearchParams(prev); n.delete('reply'); return n; }, { replace: true });
  }, [replyParam, activeId, detail?.id, replyOpen, replyDraftReload, setSp]);

  // ★ 2026-09-09 — 초안 자동저장의 **결과**를 화면이 말한다
  //   (Irene: "저장된 거 바로 바로 알게 ... 다 통일해줘").
  //   여기는 ✓ 뱃지를 쓰지 않는다 — 저장 대상이 컨트롤 하나가 아니라 **폼 전체**(받는사람·제목·
  //   본문·첨부)라, 어느 칸에 배지를 붙여도 거짓이 된다. 폼 단위는 상태줄이 맞다(Q docs 와 같은 모양).
  //   ★ 실패를 반드시 말한다 — 두 저장 모두 `.catch(() => {})` 로 삼키고 있었다.
  //     쓰던 글이 저장 안 돼도 아무 말이 없으면, 창을 닫는 순간 사라진다.
  type DraftStatus = 'idle' | 'saving' | 'saved' | 'error' | 'loadFailed';
  const [composeDraftStatus, setComposeDraftStatus] = useState<DraftStatus>('idle');
  const [replyDraftStatus, setReplyDraftStatus] = useState<DraftStatus>('idle');
  // 두 컴포저가 **같은 문구**를 쓴다 — 베껴 두면 한쪽만 고쳐진다.
  const draftStatusText = (st: DraftStatus) => (
    st === 'saving' ? (t('compose.draftSaving', { defaultValue: '임시저장 중…' }) as string)
      : st === 'saved' ? (t('compose.draftSaved', { defaultValue: '임시저장됨' }) as string)
      : st === 'error' ? (t('compose.draftFailed', { defaultValue: '임시저장 실패 — 보내기 전에 내용을 복사해 두세요' }) as string)
      : st === 'loadFailed' ? (t('compose.draftLoadFailed', { defaultValue: '저장된 초안을 불러오지 못했어요. 다시 불러올 때까지 지금 쓰는 글은 저장되지 않아요.' }) as string)
      : ''
  );
  // 임시저장(reply) — 답장 컴포저 열 때 해당 스레드 초안 복원 + 1.5s 디바운스 자동저장. 발송 시 삭제.
  const replyDraftReady = useRef(false);
  const replyLoadFailed = useRef(false);
  // 서버에 «이 폼의 글» 이 저장돼 있는가 (2026-12-27, 지운 답장이 되살아남) — 내용을 다 지웠을 때 서버 초안도 비울지를 가른다.
  //   여태 «다 비었으면 저장 안 함» 이라 지운 것만 저장되지 않아 옛 글이 돌아왔다. 그렇다고 늘 빈 값을 보내면
  //   초안을 불러오기 전의 빈 화면·«이 주소로 새 메일»(남겨 둔 초안)이 저장된 글을 지운다.
  //   → 불러와 폼에 채웠거나 이 폼이 저장한 적이 있을 때만 true.
  const replyOnServer = useRef(false);
  const composeOnServer = useRef(false);
  const [replyLateTick, setReplyLateTick] = useState(0);
  useEffect(() => {
    if (!replyOpen || !businessId || !activeId) { replyDraftReady.current = false; return; }
    replyDraftReady.current = false; replyOnServer.current = false;
    let alive = true;
    void loadServerDraft(`/api/businesses/${businessId}/email-drafts?thread_id=${activeId}`, () => alive).then((res) => {
      if (!alive) return;   // 다른 메일로 옮겼다 — 늦은 응답이 그 폼을 채우지 않게
      // 못 읽었으면 자동저장을 계속 잠근다 — 보지 못한 서버 초안을 덮지 않는다
      if (!res.ok) { replyLoadFailed.current = true; setReplyDraftStatus('loadFailed'); return; }
      const late = res.late || replyLoadFailed.current;
      replyLoadFailed.current = false;
      setReplyDraftStatus((st) => (st === 'loadFailed' ? 'idle' : st));
      const d = res.draft;
      if (d) {
        // 늦게 읽혔으면 그사이 쓴 글이 있을 수 있다 — 어느 쪽도 버리지 않고 쓴 글 아래에 초안을 붙인다
        const body = d.body_html;
        if (body) setReplyHtml((cur) => (late && !isEmptyHtml(cur) ? `${cur}${body}` : body));
        if (Array.isArray(d.cc_emails) && d.cc_emails.length) setReplyCc(toAddrList(d.cc_emails).join(', '));
        // 초안의 받는 사람이 있으면 그대로(사람이 고친 것) — 범위 표시는 받는 사람 수로 짐작한다
        if (Array.isArray(d.to_emails) && d.to_emails.length) {
          const restoredTo = toAddrList(d.to_emails);
          setReplyTo(restoredTo.join(', '));
          setReplyMode(restoredTo.length > 1 ? 'all' : 'sender');
          replyModeAsk.current = null;
        }
        if (Array.isArray(d.bcc_emails) && d.bcc_emails.length) setReplyBcc(toAddrList(d.bcc_emails).join(', '));
        if (Array.isArray(d.attachment_file_ids) && d.attachment_file_ids.length) setReplyFileIds(d.attachment_file_ids);
      }
      replyOnServer.current = !!d;
      replyDraftReady.current = true;
      if (late) setReplyLateTick((n) => n + 1);   // 잠겨 있던 동안 쓴 글을 이제 저장한다
    });
    return () => { alive = false; };
  }, [replyOpen, businessId, activeId, replyDraftReload]);
  // ★ 나갈 때 확정 저장 (docs/DRAFT_PERSISTENCE_DESIGN.md D-C3) — 스레드 전환·취소·로그아웃·창 닫기 때
  //   1.5초 debounce 에 걸린 초안이 **타이머와 함께 사라졌다**(서버엔 안 갔고 폼은 비워졌다).
  //   걸려 있는 PUT 을 스냅샷으로 들고 있다가 떠날 때 보낸다. 성공하면·발송을 시작하면 비운다.
  type PendingDraft = { url: string; body: Record<string, unknown> };
  const replyPendingRef = useRef<PendingDraft | null>(null);
  const composePendingRef = useRef<PendingDraft | null>(null);
  const sendPendingDraft = (ref: { current: PendingDraft | null }, keepalive = false): Promise<unknown> => {
    const snap = ref.current;
    if (!snap) return Promise.resolve();
    ref.current = null;
    (ref === replyPendingRef ? replyOnServer : composeOnServer).current = true;
    if (keepalive) { keepaliveJson(snap.url, 'PUT', snap.body); return Promise.resolve(); }
    return apiFetch(snap.url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(snap.body) }).catch(() => null);
  };
  useEffect(() => {
    if (!replyOpen || !businessId || !activeId || !replyDraftReady.current) return;
    const empty = isEmptyHtml(replyHtml) && !replyFileIds.length && !replyCc.trim() && !replyBcc.trim();
    // 저장된 적 없는 빈 폼 — 보낼 것이 없다. 1.5초 안에 지운 글이 걸려 있으면 그것도 버린다(떠날 때 저장되면 되살아난다)
    if (empty && !replyOnServer.current) { replyPendingRef.current = null; return; }
    const snap: PendingDraft = {
      url: `/api/businesses/${businessId}/email-drafts`,
      body: { thread_id: activeId, body_html: replyHtml, attachment_file_ids: replyFileIds, cc_emails: ccList(replyCc), bcc_emails: ccList(replyBcc),
        // 다 비운 답장은 받는 사람도 비운다 — 남기면 다음에 열 때 [답장]·[전체 답장] 이 고른 범위를 이긴다(그림만 남은 본문은 빈 것이 아니다)
        to_emails: empty && !/<img/i.test(replyHtml) ? [] : ccList(replyTo) },
    };
    replyPendingRef.current = snap;
    const tid = setTimeout(async () => {
      replyOnServer.current = true;
      setReplyDraftStatus('saving');
      try {
        // ★ apiFetch 는 throw 하지 않는다 — res.ok 를 봐야 실패를 안다.
        const r = await apiFetch(snap.url, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(snap.body),
        });
        if (r.ok && replyPendingRef.current === snap) replyPendingRef.current = null;
        setReplyDraftStatus(r.ok ? 'saved' : 'error');
      } catch { setReplyDraftStatus('error'); }
    }, 1500);
    return () => clearTimeout(tid);
  }, [replyOpen, businessId, activeId, replyHtml, replyFileIds, replyCc, replyBcc, replyTo, replyLateTick]);
  // 로그아웃·워크스페이스 전환(flush 프로토콜) · 창 닫기(pagehide keepalive) · 메일 화면째 떠남(언마운트)
  useEffect(() => {
    const off = onFlushPendingSaves((waitUntil) => {
      if (replyPendingRef.current || composePendingRef.current) {
        waitUntil(Promise.all([sendPendingDraft(replyPendingRef), sendPendingDraft(composePendingRef)]));
      }
    });
    const onPageHide = () => { void sendPendingDraft(replyPendingRef, true); void sendPendingDraft(composePendingRef, true); };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      off();
      window.removeEventListener('pagehide', onPageHide);
      void sendPendingDraft(replyPendingRef); void sendPendingDraft(composePendingRef);
    };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  // 보내는 주소(Send-as) — 이 계정에 등록된 별칭. 주소가 하나뿐이면 셀렉트를 숨긴다
  //   (없는 선택지를 보여주지 않는다).
  const aiInstructionRef = useRef<HTMLTextAreaElement | null>(null);
  // [AI 답변 초안] 은 바로 생성하지 않고 답장창의 AI 요청 바로 데려온다 — 의도를 적고 Enter, 비우고 Enter 면 알아서(2026-10-22 Irene).
  const aiBarFocusPending = useRef(false);
  useEffect(() => {
    if (replyOpen && aiBarFocusPending.current) { aiBarFocusPending.current = false; aiInstructionRef.current?.focus(); }
  }, [replyOpen]);
  useEffect(() => { if (!replyOpen) replyFocusExit(); }, [replyOpen, replyFocusExit]);
  useEffect(() => { replyFocusExit(); }, [activeId, replyFocusExit]);
  const [aliases, setAliases] = useState<Array<{ id: number; email: string; display_name: string | null; is_default: boolean }>>([]);
  // 3상태: null = 미지정(서버가 "받은 주소로" 자동 결정) / 0 = 계정 주소 **명시 선택** / N = 별칭 명시.
  //   ★ 여태 미지정과 명시선택이 둘 다 0 이었다. 별칭 목록이 아직 안 실렸거나 매칭이 빗나가면 0 이 나갔고,
  //     서버는 그걸 "사용자가 계정 주소를 골랐다" 로 존중해 받은 주소 자동 선택을 건너뛰었다.
  //     그래서 별칭을 등록해 두고도 답장이 계정 주소로 나갔다(운영 실사례).
  const [fromAliasId, setFromAliasId] = useState<number | null>(null);
  fromAliasRef.current = fromAliasId;
  // 사용자가 셀렉트를 직접 건드렸는가 — 건드렸으면 자동 계산이 덮지 않는다.
  const fromAliasTouched = useRef(false);
  // 서버가 실제로 쓸 발신 주소 — SignatureBadge 가 이미 조회하는 값을 받아 표시에 쓴다(중복 조회 없음).
  const [outgoingFrom, setOutgoingFrom] = useState<string>('');
  useEffect(() => {
    const accId = detail?.account?.id;
    if (!businessId || !accId) { setAliases([]); return; }
    let alive = true;
    (async () => {
      try {
        const r = await apiFetch(`/api/businesses/${businessId}/email-accounts/${accId}/aliases`);
        const j = await r.json();
        if (alive && j.success) setAliases(j.data || []);
      } catch { /* 별칭은 부가 — 실패해도 계정 주소로 보낸다 */ }
    })();
    return () => { alive = false; };
  }, [businessId, detail?.account?.id]);

  // 이 메일이 도착한 주소 — 답장은 여기로 보내야 한다 (도메인이 여러 개인 메일함)
  //   ★ 2026-10-01 — 서버(services/mailIdentity.receivedAddressesOf + emailSend.resolveSender ②)와 **같은 규칙**:
  //     To 먼저, 그다음 Cc 에서 **처음 나오는 우리 주소**(계정 본주소 또는 등록 별칭). 우리 주소가 없으면 To 첫 주소
  //     (등록 안 된 주소 — 아래 «별칭으로 등록» 안내의 대상). 화면이 다른 규칙을 쓰면 표시≠실발신이 된다.
  const receivedList = useMemo(() => {
    if (!detail) return [] as string[];
    const lastInbound = [...detail.messages].reverse().find(m => m.direction === 'inbound');
    return [...toAddrList(lastInbound?.to_emails), ...toAddrList(lastInbound?.cc_emails)].map((x) => x.toLowerCase());
  }, [detail]);
  //   ★ 2026-11-03 (Irene: *"보낸 사람 이메일이 왜 우리 보내는 주소로 … 말이 이상하잖아"*) — 우리 주소가 To·Cc 어디에도
  //     없으면(= 숨은참조로 받은 메일) To 첫 주소는 **보낸 고객 본인·그 회사 동료**일 수 있다. 그 주소를 «받은 주소» 로 삼으면
  //     고객 주소를 우리 보내는 주소로 추가하라고 권한다. 대체 후보에서 보낸 사람과 같은 도메인 주소는 뺀다(없으면 '' = 안내 없음,
  //     서버 규칙대로 기본 주소에서 발송).
  const receivedAt = useMemo(() => {
    const acct = String(detail?.account?.email || '').toLowerCase();
    const own = receivedList.find((x) => x === acct || aliases.some((a) => a.email.toLowerCase() === x));
    if (own) return own;
    const lastInbound = detail ? [...detail.messages].reverse().find(m => m.direction === 'inbound') : undefined;
    const sender = String(lastInbound?.from_email || '').toLowerCase();
    const domainOf = (e: string) => e.split('@')[1] || '';
    const senderDomain = domainOf(sender);
    return receivedList.find((x) => x !== sender && (!senderDomain || domainOf(x) !== senderDomain)) || '';
  }, [receivedList, detail, aliases]);
  // 받은 주소가 계정 주소도, 등록된 별칭도 아니면 → 한 번에 등록해서 그 주소로 보낼 수 있게
  const unknownReceived = !!receivedAt
    && receivedAt !== String(detail?.account?.email || '').toLowerCase()
    && !aliases.some(a => a.email.toLowerCase() === receivedAt);

  // 미등록 받은 주소 — 경고 줄·보내기 전 확인·등록(MailReplyReceivedGuard). 발신 규칙은 서버(resolveSender) 그대로.
  const recvGuard = useReceivedAddressGuard({ businessId, accountId: detail?.account?.id, accountEmail: String(detail?.account?.email || ''), messages: detail?.messages, receivedAt, unknownReceived, fromAliasId, outgoingFrom,
    onAdded: (a) => { setAliases(prev => [...prev.filter(x => x.id !== a.id), a]); setFromAliasId(a.id); } });

  // 답장 기본 발신 주소 — 화면 **표시**용 계산. 못 찾으면 null(미지정)로 두어 서버가 결정하게 한다.
  //   0 으로 떨어뜨리면 그 순간 서버의 자동 선택이 죽는다.
  useEffect(() => {
    if (!detail) { setFromAliasId(null); fromAliasTouched.current = false; return; }
    if (fromAliasTouched.current) return;   // 사용자가 고른 값을 목록 재로딩이 덮지 않게
    // 받은 주소(위 receivedAt — 서버와 같은 순서 규칙)가 별칭이면 그 별칭, 본주소·미등록이면 미지정(서버가 같은 답을 낸다)
    const hit = aliases.find(a => a.email.toLowerCase() === receivedAt);
    setFromAliasId(hit ? hit.id : null);
  }, [detail, aliases, receivedAt]);

  // 스레드를 바꾸면 사용자 선택 흔적을 지운다 (다음 스레드는 다시 자동 결정)
  useEffect(() => { fromAliasTouched.current = false; setReplyAccountId(null); }, [activeId]);

  // 맥락 패널 «이 사람과 오간 메일» 의 상대 — 마지막 받은 메일의 보낸 사람, 없으면(우리가 먼저 보낸 대화) 마지막 보낸 메일의 첫 받는 사람.
  //   우리 메일함 주소는 상대가 아니다.
  const peerEmail = useMemo(() => {
    if (!detail) return null;
    const mine = String(detail.account?.email || '').toLowerCase();
    const ok = (e: string | null | undefined) => { const v = String(e || '').trim().toLowerCase(); return v && v.includes('@') && v !== mine ? v : null; };
    const msgs = [...detail.messages].reverse();
    const lastIn = msgs.find(m => m.direction === 'inbound' && ok(m.from_email));
    if (lastIn) return ok(lastIn.from_email);
    for (const m of msgs) {
      if (m.direction !== 'outbound') continue;
      for (const x of m.to_emails || []) { const e = ok(typeof x === 'string' ? x : x?.email); if (e) return e; }
    }
    return null;
  }, [detail]);
  // 넓은 폭 상세 머리(DetailHead) — 머리 칸 폭으로 몇 개의 글자 버튼을 둘지 정하고(fitHeadActions · 제목 ≥ max(240, 40%) 보호)
  //   나머지는 ⋯ 맨 위로(같은 문 두 곳 X). 우선순위: 고객으로 등록 > 업무 추출 > 팔로우. 폰(≤640)은 종전 밴드2(D32).
  const [mailHeadEl, setMailHeadEl] = useState<HTMLDivElement | null>(null);
  const mailHeadW = useElementWidth(isPhone ? null : mailHeadEl);
  type MailHeadKey = 'register' | 'extract' | 'follow';
  const mailHeadAvail: MailHeadKey[] = !detail ? [] : ([
    !detail.client && peerEmail ? 'register' : null, 'extract', 'follow',
  ].filter(Boolean) as MailHeadKey[]);
  // 겉폭 어림 — 글자 버튼(12px 여백 · 0.75rem) · 첨부 클립·⋯ 와 여백은 reserved
  const mailHeadShown = new Set<MailHeadKey>(fitHeadActions(mailHeadW, mailHeadAvail, { register: 96, extract: 80, follow: 76 }, 140));
  const mailShows = (k: MailHeadKey) => (isPhone
    ? (k === 'extract')
    : mailHeadShown.has(k));


  // 우리 주소(메일함 본주소·별칭) — 전체 답장에서 뺀다(내가 나에게 보내지 않게)
  const selfEmails = useMemo(() => [
    ...accounts.map((a) => a.email),
    ...aliases.map((a) => a.email),
    String(detail?.account?.email || ''),
  ].filter(Boolean), [accounts, aliases, detail?.account?.email]);
  const replyAllAvailable = useMemo(() => hasReplyAllExtra(detail?.messages, selfEmails), [detail?.messages, selfEmails]);
  const replyAllCount = useMemo(() => {
    const r = computeReplyRecipients(detail?.messages, selfEmails, 'all');
    return r.to.length + r.cc.length;
  }, [detail?.messages, selfEmails]);
  // 범위 바꾸기 — 받는 사람은 그 범위로 다시 채우고, 참조는 «전체 답장이 넣었던 것» 만 갈아 끼운다(사람이 넣은 참조는 남긴다)
  const applyReplyMode = useCallback((mode: ReplyMode) => {
    const r = computeReplyRecipients(detail?.messages, selfEmails, mode);
    setReplyMode(mode);
    setReplyTo(r.to.join(', '));
    setReplyCc((prev) => {
      const prevAuto = new Set(replyAutoCc.current.map((x) => x.toLowerCase()));
      const kept = ccList(prev).filter((x) => !prevAuto.has(x.toLowerCase()));
      const keptSet = new Set(kept.map((x) => x.toLowerCase()));
      const add = r.cc.filter((x) => !keptSet.has(x.toLowerCase()));
      replyAutoCc.current = add;
      return [...kept, ...add].join(', ');
    });
  }, [detail?.messages, selfEmails]);
  // 답장창이 열리면 받는 사람을 채운다 — 이미 있으면(초안·실패 후 다시 열림) 두고, «전체 답장» 으로 열었으면 그 범위로
  useEffect(() => {
    if (!replyOpen || !detail) return;
    const ask = replyModeAsk.current;
    replyModeAsk.current = null;
    if (ask) { applyReplyMode(ask); return; }
    setReplyTo((prev) => (prev.trim() ? prev : computeReplyRecipients(detail.messages, selfEmails, 'sender').to.join(', ')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replyOpen, detail?.id]);

  const isEmptyHtml = (h: string) =>
    !h.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim();

  // ★ #378 — 서버가 돌려주는 본문 이미지 오류 코드를 사용자가 읽을 말로 옮긴다.
  //   코드가 그대로 뜨면 무엇을 고쳐야 할지 알 수 없다. 모르는 코드는 원문 그대로 둔다.
  const mailErrorText = (msg: string): string => {
    const code = String(msg || '').trim();
    if (!code.startsWith('mail_image_')) return msg;
    return t(`sendError.${code}`, {
      defaultValue: t('sendError.mail_image_generic', { defaultValue: '본문 이미지를 메일에 실을 수 없습니다.' }) as string,
    }) as string;
  };

  // 본문 인라인 이미지를 개인으로 저장할지. **모르면 개인이다.**
  //   `!!accounts.find(...)?.is_personal` 은 "모름" 과 "회사계정" 을 같은 값으로 접는다 —
  //   계정 목록이 아직 안 왔거나(작성창을 먼저 연 경우), 초안 복원이 목록보다 빨리 도착하거나,
  //   워크스페이스를 막 바꿔 옛 목록이 남아 있으면 **개인메일인데 워크스페이스 등급**이 된다.
  //   비대칭이라 기본값이 정해진다: 잘못 개인이면 **깨지는 화면이 0**(메일 이미지는 발송 시
  //   CID 로 바뀌어 등급이 수신자와 무관하고, 앱 안 서빙도 아직 등급을 안 본다),
  //   잘못 워크스페이스면 개인메일의 그림이 팀 파일 목록에 샌다. (Fable 판정 2026-09-01)
  const inlineIsPrivate = (accountId: number | null, ownerUserId?: number | null): boolean => {
    // 스레드 상세가 계정 주인을 직접 알려주면 목록에 의존하지 않는다.
    if (ownerUserId !== undefined) return ownerUserId != null;
    const acc = accounts.find((a) => a.id === accountId);
    return acc ? !!acc.is_personal : true;   // 모르면 개인
  };

  const sendReply = async (aliasOverride?: number) => {
    if (!detail || !businessId || sending) return;
    if (isEmptyHtml(replyHtml)) {
      setReplyError(t('reply.emptyBody', { defaultValue: '내용을 입력해 주세요' }) as string);
      return;
    }
    if (!ccList(replyTo).length) { setReplyError(t('reply.toRequired', { defaultValue: '받는 사람을 넣어 주세요' }) as string); return; }
    if (invalidCc(replyTo).length) { setReplyError(t('reply.toInvalid', { list: invalidCc(replyTo).join(', '), defaultValue: '받는 사람 주소 형식을 확인해 주세요: {{list}}' }) as string); return; }
    if (invalidCc(replyCc).length) { setReplyError(t('compose.ccInvalid', { list: invalidCc(replyCc).join(', '), defaultValue: '참조 주소 형식을 확인해 주세요: {{list}}' }) as string); return; }
    if (invalidCc(replyBcc).length) { setReplyError(t('compose.bccInvalid', { list: invalidCc(replyBcc).join(', '), defaultValue: '숨은참조 주소 형식을 확인해 주세요: {{list}}' }) as string); return; }
    setSending(true);
    setReplyError(null);
    // ★ 2R-2 — 클릭 즉시 임시 카드를 넣고 컴포저를 닫는다. 운영의 POST 는 실 SMTP 왕복을 포함해
    //   수 초가 걸리는데, 그동안 보낸 메일이 어디에도 없으면 사용자는 발송 자체를 의심한다
    //   (Irene: "메일 보낸 후 보낸 내용이 바로 화면 안바뀌고 늦어").
    //   작성 내용(replyHtml)은 **성공할 때까지 지우지 않는다** — 실패 시 그대로 돌려주기 위해.
    const threadId = detail.id;
    const tempId = nextTempId();
    const pending = makePendingMessage({
      tempId,
      bodyHtml: replyHtml,
      bodyText: replyHtml.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(),
      toEmails: ccList(replyTo),
      subject: detail.subject || '',
      myUserId: user ? Number(user.id) : null,
    });
    setDetail((prev) => insertPending(prev, pending));
    replyPendingRef.current = null;   // 보내는 중 — 걸려 있던 초안을 떠날 때 다시 쓰지 않는다
    setReplyOpen(false);
    try {
      // 새 업로드 먼저 올려 file id 확보 → 기존 선택 파일과 합침
      const fileIds = [...replyFileIds];
      for (const f of replyUploads) {
        const up = await uploadMyFile(businessId, f);
        if (up.success && up.file) fileIds.push(Number(String(up.file.id).replace('direct-', '')));
        else throw new Error(up.message || (t('reply.uploadFailed', { defaultValue: '첨부 업로드 실패' }) as string));
      }
      const r = await apiFetch(`/api/businesses/${businessId}/email-threads/${threadId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // 3상태 — null 이면 **키를 생략**해 서버가 "받은 주소로" 결정하게 한다(JSON.stringify 가 undefined 키를 뺀다).
        //   0 은 사용자가 계정 주소를 직접 고른 경우에만 나간다.
        body: JSON.stringify({ body_html: replyHtml, to: ccList(replyTo), cc: ccList(replyCc), bcc: ccList(replyBcc), attachment_file_ids: fileIds, account_id: replyAccountId || undefined, from_alias_id: typeof aliasOverride === 'number' ? aliasOverride : (fromAliasId === null ? undefined : fromAliasId), signature: replySignature, keep_reply_needed: keepReplyNeeded }),
      });
      const j = await r.json();
      if (!j.success) throw new Error(mailErrorText(j.message) || (t('reply.sendFailed', { defaultValue: '발송 실패' }) as string));
      // 성공 — 임시 카드를 서버가 확정한 값으로 **치환**(추가하면 같은 메일이 두 장이 된다).
      //   응답은 평면 객체(id·delivery_status·sent_at…)라 임시 카드 위에 덮어쓴다.
      //   본문 정본(서명·표 인라인이 반영된 저장본)은 뒤따르는 loadDetail 이 가져온다.
      setDetail((prev) => replacePending(prev, tempId, {
        ...pending,
        id: Number(j.data?.id ?? tempId),
        delivery_status: j.data?.delivery_status ?? 'sent',
        delivery_error: j.data?.delivery_error ?? null,
        sent_at: j.data?.sent_at ?? pending.sent_at,
      }));
      apiFetch(`/api/businesses/${businessId}/email-drafts?thread_id=${threadId}`, { method: 'DELETE' }).catch(() => {});
      setReplyHtml(''); setReplyCc(''); setReplyUploads([]); setReplyFileIds([]); setKeepReplyNeeded(false);
      setReplyTo(''); setReplyBcc(''); setReplyMode('sender'); replyAutoCc.current = [];
      // 권위 동기화(서명·표 인라인 반영)는 배경에서 — 화면을 막지 않는다.
      loadDetail(threadId);
      loadList();
      loadCounts();
    } catch (e) {
      // 실패 — 임시 카드를 걷어내고 컴포저를 다시 연다. 작성 내용은 그대로 남아 있다.
      setDetail((prev) => removePending(prev, tempId));
      setReplyOpen(true);
      setReplyError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const onComposerKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && isEnterAction(e)) {
      e.preventDefault();
      recvGuard.guardSend(sendReply);
    }
  };

  // ── 새 메일 작성 (compose) ──

  const [composeOpen, setComposeOpen] = useState(false);
  // 받는 사람 추천 — 이 워크스페이스에서 내가 볼 수 있는 메일에 나온 상대 주소(최근순). 작성창을 열 때 한 번만 부른다
  //   (키 입력마다 부르지 않는다 — 라우트가 메시지를 전수 집계한다). 실패는 추천 없이 그대로 쓴다.
  const [toSuggestions, setToSuggestions] = useState<RecipientSuggestion[]>([]);
  useEffect(() => {
    if ((!composeOpen && !replyOpen) || !businessId) return;   // 답장 참조 칸도 같은 추천을 쓴다
    let alive = true;
    (async () => {
      try {
        // 메일에 나온 상대(최근순) + 우리 멤버·고객(2026-11-04 Irene «받는 사람에 우리 멤버랑 고객 안나오는 것 같아»).
        //   둘 중 하나가 실패해도 남은 쪽으로 추천한다. 같은 주소는 메일 쪽 줄(최근순 자리)을 쓰고 멤버·고객 표시만 더한다.
        const read = async (url: string) => {
          try { const j = await (await apiFetch(url)).json(); return j?.success && Array.isArray(j.data) ? j.data as RecipientSuggestion[] : []; }
          catch { return [] as RecipientSuggestion[]; }
        };
        const [seen, people] = await Promise.all([
          read(`/api/businesses/${businessId}/email-addresses?limit=500`),
          read(`/api/businesses/${businessId}/email-addresses/people`),
        ]);
        const byEmail = new Map<string, RecipientSuggestion>();
        for (const x of seen) byEmail.set(x.email.toLowerCase(), { email: x.email, name: x.name || null, client: x.client || null });
        for (const x of people) {
          const k = x.email.toLowerCase();
          const cur = byEmail.get(k);
          if (cur) byEmail.set(k, { ...cur, name: cur.name || x.name || null, client: cur.client || x.client || null, member: !!x.member });
          else byEmail.set(k, { email: x.email, name: x.name || null, client: x.client || null, member: !!x.member });
        }
        if (alive) setToSuggestions([...byEmail.values()]);
      } catch { /* 추천 없이 진행 */ }
    })();
    return () => { alive = false; };
  }, [composeOpen, replyOpen, businessId]);
  const [cAccountId, setCAccountId] = useState<number | null>(null);
  // 컴포저(새 메일·전달)용 별칭 — 답장(detail.account)과 계정이 다를 수 있어 따로 로딩한다.
  const [cAliases, setCAliases] = useState<Array<{ id: number; email: string; display_name: string | null; is_default: boolean; account_id: number }>>([]);
  const [cFromAliasId, setCFromAliasId] = useState<number>(0);   // 0 = 계정 기본 주소
  const [cTo, setCTo] = useState('');
  const [cCc, setCCc] = useState('');   // 새 메일·전달 참조(CC) — 콤마 문자열(CcField)
  const [cBcc, setCBcc] = useState('');   // 새 메일·전달 숨은참조(BCC) — 같은 계약(2026-11-13)

  // #261 — 주소를 누르면 할 수 있는 일들. 행동의 주인은 이 페이지다(메뉴는 표시만 한다).
  //   "이 주소의 메일 보기" 는 **보관된 것도 포함**해서 찾는다 — 운영에서 못 찾은 메일이
  //   실은 보관함에 있었기 때문이다(#261 실측).
  // "이 주소로 새 메일" 로 열렸는지. 열릴 때 한 번만 쓰이고 닫히면 비워진다.
  //   ref 인 이유: addressActions 는 [businessId] 로만 메모돼 있어 state 를 읽으면 낡은 값을 본다.
  const composeFreshToRef = useRef<string | null>(null);
  // 사람 화면의 이메일로 열린 작성인가(?back=1) — 닫힐 때 보던 곳으로 돌아간다(closeCompose)
  //   값: '1' = 뒤로(폰) · 그 밖 = 연 탭의 id(탭 모드 — 작성 탭을 닫고 그 탭으로)
  const composeBackRef = useRef<string | null>(null);
  // 그 경로에서 **건드리지 않고 남겨 둔** 초안이 있으면 화면이 그렇게 말한다 —
  //   말하지 않으면 사용자는 "내가 쓰던 메일이 날아갔나" 로 읽는다.
  const [keptDraftNotice, setKeptDraftNotice] = useState(false);
  // 새 메일을 열 때 서버 초안을 **불러왔으면** 그 저장 시각 — 폼 위에 «불러왔어요 · 언제 저장» + [지우고 새로 쓰기].
  //   (2026-11-08, Irene: "새메일 쓰기 하면 저장되어 있는 내용이 나오는데 … 뭐가 저장된 건지")
  //   새 메일 초안은 (워크스페이스 × 사람) 한 칸이라 말없이 채워지면 언제·무엇인지 알 수 없고, ✕·취소는 보존이라 버릴 길이 없었다.
  const [restoredDraftAt, setRestoredDraftAt] = useState<string | null>(null);
  const [discardDraftAsk, setDiscardDraftAsk] = useState(false);
  // 주소 메뉴 «고객으로 저장» 이 열린 메일 번호를 읽는다 — addressActions 는 businessId 로만 다시 만든다(ref 로 최신값)
  const detailIdRef = useRef<number | null>(null);
  detailIdRef.current = detail?.id ?? null;

  const canMakeRules = user?.business_role === 'owner' || user?.business_role === 'admin' || actsAsPlatformAdmin(user);
  const clientAdd = useMailClientAdd(businessId, (id) => { void loadDetail(id); }); const clientAddOpenRef = useRef(clientAdd.open); clientAddOpenRef.current = clientAdd.open;
  const addressActions = React.useMemo(() => ({
    onViewMail: (email: string) => {
      const nsp = new URLSearchParams(window.location.search);
      nsp.set('address', email);
      nsp.delete('thread');
      setSp(nsp, { replace: false });
      // 좁은 화면은 메일을 열면 목록 칸이 접힌다 — 그대로 두면 주소 목록을 불러 놓고도 «메일에서 시작해 보세요» 빈 화면이 보였다(2026-10-20 실측).
      if (viewportNarrowRef.current) setSidebarCollapsed(false);
    },
    onCompose: (email: string) => {
      // ★ 2026-09-09 (Irene: "이 주소로 새메일 눌러도 전에 쓰던 임시저장된 메일이 그대로 나와.")
      //   compose 를 열면 서버 초안(`/email-drafts`)을 불러 폼을 채우는데, 그 복원이 방금 고른
      //   **주소까지 덮어썼다.** "이 주소로 새 메일" 은 받는 사람을 지목한 명시적 의도다 —
      //   초안 복원이 그것을 이길 수 없다.
      //   → 이 경로는 **빈 폼 + 그 주소**로 연다. 초안은 서버에 그대로 두므로(지우지 않는다)
      //     상단 '새 메일' 로 열면 종전대로 이어 쓸 수 있다.
      resetComposeFields();
      composeFreshToRef.current = email;
      setCTo(email);
      setComposeOpen(true);
    },
    onSaveClient: (email: string, name?: string | null) => {
      // 2026-10-23 — 메일을 떠나지 않고 이 자리에서 고객 추가 드로어를 연다(useMailClientAdd)
      clientAddOpenRef.current(email, name || null, detailIdRef.current);
    },
    onViewClient: openClientTab,
    // 주소를 스팸 규칙으로 = 규칙 만들기 — 대표·관리자만(D71 C · 서버 mail-rules POST 와 같은 선). 아니면 항목을 넘기지 않는다
    onBlock: canMakeRules ? async (email: string) => {
      if (!businessId) return;
      const r = await apiFetch(`/api/businesses/${businessId}/mail-rules`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pattern: email, verdict: 'spam', source: 'manual' }),
      });
      if (r.ok) await loadList({ silent: true });
    } : undefined,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [businessId, canMakeRules]);
  // 상대 이름 — peerEmail 과 같은 사람의 메일 헤더 이름(드로어 이름 칸 기본값)
  const peerName = useMemo(() => {
    if (!detail || !peerEmail) return null;
    const m = [...detail.messages].reverse().find(x => String(x.from_email || '').toLowerCase() === peerEmail && x.from_name);
    return m?.from_name || null;
  }, [detail, peerEmail]);
  registerClientRef.current = () => { addressActions.onSaveClient(peerEmail || '', peerName); };
  const [cSubject, setCSubject] = useState('');
  const [cBody, setCBody] = useState('');
  // ★ 서명 언어 판정용 — 타이핑마다 서버를 부르지 않게 **debounce** 한 본문을 뱃지에 넘긴다.
  //   판정 자체는 서버(detectLang, AI 초안과 같은 함수)가 한다 — 화면은 원천만 전달한다.
  const [sigLangSrc, setSigLangSrc] = useState({ body: '', subject: '' });
  // 작성창이면 작성 본문, 답장창이면 답장 본문 — 열려 있는 쪽이 원천이다.
  //   ★ **자르지도 텍스트화하지도 않는다.** 원본 HTML 을 그대로 넘기고 서버가 발송과 같은
  //     함수로 판정한다 — 화면이 stripHtml 로 2,000자만 보내던 탓에 장문 이중언어에서
  //     «미리보기 en / 실발송 ko» 가 났다(Fable 실측).
  //   ★ 인용문·전달 원문은 본문 state 에 안 들어 있다(서버가 붙인다) — 남의 글이 내 서명
  //     언어를 정하지 않는다. 발송 라우트도 같은 `langHtml` 을 쓴다.
  //   ★ 답장 제목은 **안 보낸다** — 서버가 `Re: 원제목` 을 만든다(replySubjectOf 한 공식).
  useEffect(() => {
    const srcHtml = composeOpen ? cBody : replyHtml;
    const srcSubject = composeOpen ? cSubject : '';
    const id = window.setTimeout(() => {
      setSigLangSrc({ body: srcHtml || '', subject: srcSubject });
    }, 400);
    return () => window.clearTimeout(id);
  }, [composeOpen, cBody, cSubject, replyHtml]);
  const [cUploads, setCUploads] = useState<File[]>([]);
  const [cFileIds, setCFileIds] = useState<number[]>([]);
  const [cSending, setCSending] = useState(false);
  const [cError, setCError] = useState<string | null>(null);
  // 전달(forward) 모드 — set 이면 compose 모달이 전달용. message_id 로 서버가 원본 첨부 재유지.
  const [fwdFromMsgId, setFwdFromMsgId] = useState<number | null>(null);
  // 전달 원문 미리보기 — 기본 펼침. 무엇을 보내는지 바로 보여야 한다.
  const [fwdPreviewOpen, setFwdPreviewOpen] = useState(true);
  const [fwdAttachCount, setFwdAttachCount] = useState(0);
  // 열 때 발신 계정 기본값 = 첫 계정
  useEffect(() => {
    if (composeOpen && cAccountId == null && accounts.length) setCAccountId(accounts[0].id);
  }, [composeOpen, cAccountId, accounts]);
  // ★ 보낼 수 있는 **모든 주소**를 한 목록으로 모은다 (Irene: "그냥 보내는 주소 정하면 알아서
  //   보내는 계정 정해지는 거 아니야?"). 여태 화면이 `보내는 계정` / `보내는 주소` 두 칸이었는데,
  //   그건 우리 저장 구조(계정 → 별칭)일 뿐 사용자에게는 "내가 보낼 수 있는 주소" 하나의 목록이다.
  //   개인 메일함은 별칭이 아니라 **별개 계정**이라 주소 칸에 영영 안 나왔다 — 그것이 신고 내용.
  //   그래서 계정별 별칭을 **전부** 모아 평평한 목록으로 만들고, 고르면 계정이 따라 정해진다.
  useEffect(() => {
    // 답장창도 같은 목록을 쓴다 — 다른 메일함의 별칭까지 보내는 사람으로 고를 수 있게(replyFromOptions)
    if (!(composeOpen || replyOpen) || !businessId || !accounts.length) { setCAliases([]); return; }
    let alive = true;
    (async () => {
      const all = [];
      for (const acc of accounts) {
        try {
          const r = await apiFetch(`/api/businesses/${businessId}/email-accounts/${acc.id}/aliases`);
          const j = await r.json();
          if (j.success) for (const a of (j.data || [])) all.push({ ...a, account_id: acc.id });
        } catch { /* 별칭은 부가 — 실패해도 계정 주소로 보낸다 */ }
      }
      if (alive) setCAliases(all);
    })();
    return () => { alive = false; };
  }, [composeOpen, replyOpen, businessId, accounts]);
  // 음성 캡처가 넘긴 내용. compose=1 effect 안에서 **setSp 전에** 잡아둔다 —
  //   setSp(replace) 는 state 를 넘기지 않아 그 순간 location.state 가 사라지므로,
  //   초안 fetch 의 .finally 에서 읽으면 이미 null 이다.
  const pendingVoiceRef = useRef<VoiceHandoff | null>(null);
  // 음성 내용을 심은 뒤 **사용자가 실제로 손대기 전까지** 자동저장을 막는 표식.
  //   막지 않으면, 사용자가 아무것도 안 하고 닫아도 1.5초 뒤 자동저장이
  //   서버의 단일 초안 row 를 음성 내용으로 영구 재작성한다 (되돌릴 수 없음).
  const composeVoiceUntouched = useRef(false);
  // #80 — 퀵메뉴 '+메일' 진입 시 작성 모달 자동 오픈
  //   ★ 2026-10-22 사람 화면의 이메일(components/People/EmailLink)이 `&to=<주소>&back=1` 을 붙여 연다
  //     (Fable 판정 2). 받는 사람은 «이 주소로 새 메일» 과 **같은 길**(onCompose — 빈 폼 + 그 주소, 서버 초안이 덮지 않음)로.
  //     back=1 이면 보내거나 닫을 때 보던 곳으로 돌아간다(closeCompose). 소비한 인자는 주소에서 지운다.
  useEffect(() => {
    if (sp.get('compose') === '1') {
      const voice = (location.state as { voice?: VoiceHandoff } | null)?.voice ?? takeVoiceHandoff('mail');
      if (voice) pendingVoiceRef.current = voice;
      const intent = readComposeIntent(sp);
      composeBackRef.current = intent.back;
      if (intent.to && !voice) addressActions.onCompose(intent.to);
      else setComposeOpen(true);
      // 좁은 폭은 목록 칸이 작성 패널을 덮는다 — [+ 새 메일] 과 같이 목록을 접는다(Fable 완료 검증 FAIL 1, 2026-10-22)
      if (viewportNarrowRef.current) setSidebarCollapsed(true);
      const next = new URLSearchParams(sp); next.delete('compose'); next.delete('to'); next.delete('back'); setSp(next, { replace: true });
    }
  }, [sp, setSp, location.state, addressActions]);
  // ── 전달(forward) 초안 — **이 브라우저에 보존** ──
  //   서버 초안(email_drafts)에는 "어느 메일을 전달 중인지" 를 담을 자리가 없다(in_reply_to 만 있다).
  //   그래서 전달은 초안 저장에서 통째로 빠져 있었고, 쓴 게 있으면 **이동 자체를 막았다**
  //   ("밖에 리스트 누르면 안나가져" 의 남은 절반). 컬럼을 늘리는 대신 로컬에 남긴다 —
  //   스키마 변경 없이 이탈 차단을 없애고 다시 열면 복원된다.
  //   ★ 한계: 이 브라우저에만 남는다(서버 초안처럼 다른 기기로 따라가지 않는다). 전달은 원본 메일이
  //     있는 자리에서 이어 쓰는 흐름이라 수용 가능한 절충으로 본다.
  //   ★ 2026-09-11 — 키는 useDraftKey 한 곳(사용자·워크스페이스·메일). 옛 `qmail-fwd-{uid}-{msgId}` 는 열 때 한 번 옮긴다.
  const fwdDraftKey = useDraftKey('mail-forward', fwdFromMsgId || null, businessId) || '';
  const fwdDraft = useLocalDraft({
    key: fwdDraftKey,
    value: { to: cTo, cc: cCc, bcc: cBcc, subject: cSubject, body: cBody, fileIds: cFileIds, accountId: cAccountId },
    debounceMs: 800,
    enabled: !!fwdDraftKey && composeOpen,
    isEmpty: (v) => !v.to.trim() && !(v.cc || '').trim() && !(v.bcc || '').trim() && !v.subject.trim() && isEmptyHtml(v.body) && !v.fileIds.length,
  });
  // 전달 폼을 다시 열면 쓰던 내용을 되살린다. 값이 있는 필드만 덮는다.
  //   ★ `fwdDraft.restored` 를 쓰면 안 된다 — 그 값은 **훅이 마운트될 때의 키**로 한 번만 읽는다.
  //     전달 모드는 화면이 뜬 뒤 버튼 클릭으로만 들어오므로 마운트 시점 키는 언제나
  //     'qmail-fwd-none' 이고, 따라서 restored 는 **영원히 null** 이다(Fable 실측).
  //     그러면 이탈 차단(보호막)만 없어지고 복원은 안 되는, 가장 나쁜 조합이 된다.
  //     → 폼이 **열리는 시점의 실제 키**로 localStorage 를 직접 읽는다.
  const fwdRestoredRef = useRef<string>('');
  useEffect(() => {
    if (!composeOpen || !fwdDraftKey || fwdRestoredRef.current === fwdDraftKey) return;
    fwdRestoredRef.current = fwdDraftKey;
    if (user?.id && fwdFromMsgId) migrateLegacyDraft(`qmail-fwd-${user.id}-${fwdFromMsgId}`, fwdDraftKey, user.id);
    let r: { value: { to: string; cc?: string; bcc?: string; subject: string; body: string; fileIds: number[]; accountId: number | null } } | null = null;
    try {
      const raw = localStorage.getItem(fwdDraftKey);
      if (raw) r = JSON.parse(raw);
    } catch { /* 손상된 값 — 복원하지 않는다(빈 폼이 낫다) */ }
    if (!r || !r.value) return;
    const v = r.value;
    if (v.to) setCTo(v.to);
    if (v.cc) setCCc(v.cc);
    if (v.bcc) setCBcc(v.bcc);
    if (v.subject) setCSubject(v.subject);
    if (v.body && !isEmptyHtml(v.body)) setCBody(v.body);
    if (Array.isArray(v.fileIds) && v.fileIds.length) setCFileIds(v.fileIds);
    if (v.accountId) setCAccountId(v.accountId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [composeOpen, fwdDraftKey]);

  // 임시저장(compose) — 새 메일 모달 열 때 본인 초안 복원 + 입력 시 1.5s 디바운스 자동저장.
  //   forward 는 위 로컬 초안이 담당한다(서버 초안 대상 아님). 발송 시 sendCompose 가 삭제.
  const composeDraftReady = useRef(false);
  const composeLoadFailed = useRef(false);
  const [composeDraftReload, setComposeDraftReload] = useState(0);
  const [composeLateTick, setComposeLateTick] = useState(0);
  useEffect(() => {
    if (!composeOpen || fwdFromMsgId || !businessId) { composeDraftReady.current = false; return; }
    composeDraftReady.current = false; composeOnServer.current = false;
    let alive = true;
    void loadServerDraft(`/api/businesses/${businessId}/email-drafts`, () => alive).then((res) => {
      if (!alive) return;
      if (!res.ok) { composeLoadFailed.current = true; setComposeDraftStatus('loadFailed'); return; }   // 자동저장은 잠긴 채(답장과 같은 규칙)
      const late = res.late || composeLoadFailed.current;
      composeLoadFailed.current = false;
      setComposeDraftStatus((st) => (st === 'loadFailed' ? 'idle' : st));
      const keep = (v: string) => (cur: string) => (late && cur.trim() ? cur : v);   // 늦게 읽혔으면 그사이 적은 칸은 그대로
      const d = res.draft;
      let hadSubject = false;
      let restoredBody = '';
      // ★ "이 주소로 새 메일" 로 열렸으면 초안을 **폼에 적용하지 않는다** (2026-09-09).
      //   받는 사람을 지목한 명시적 의도가 초안 복원보다 앞선다. 초안은 서버에 그대로 둔다 —
      //   지우면 쓰다 만 메일을 말없이 날리는 것이 되므로, 대신 남아 있다고 화면이 말한다.
      if (composeFreshToRef.current) {
        const hasContent = !!(d && ((d.subject || '').trim() || !isEmptyHtml(d.body_html || '')
          || (Array.isArray(d.attachment_file_ids) && d.attachment_file_ids.length)));
        setKeptDraftNotice(hasContent);
        composeDraftReady.current = true;
        return;
      }
      if (d) {
        const restoredHas = !!((Array.isArray(d.to_emails) && d.to_emails.length) || (Array.isArray(d.cc_emails) && d.cc_emails.length) || (d.subject || '').trim()
          || !isEmptyHtml(d.body_html || '') || (Array.isArray(d.attachment_file_ids) && d.attachment_file_ids.length));
        if (restoredHas) setRestoredDraftAt(String(d.updated_at || d.updatedAt || ''));
        if (Array.isArray(d.to_emails) && d.to_emails.length) setCTo(keep(toAddrList(d.to_emails).join(', ')));
        if (Array.isArray(d.cc_emails) && d.cc_emails.length) setCCc(keep(toAddrList(d.cc_emails).join(', ')));
        if (Array.isArray(d.bcc_emails) && d.bcc_emails.length) setCBcc(keep(toAddrList(d.bcc_emails).join(', ')));
        if (d.subject) { setCSubject(keep(d.subject)); hadSubject = true; }
        const body = d.body_html;
        if (body) { setCBody((cur) => (late && !isEmptyHtml(cur) ? `${cur}${body}` : body)); restoredBody = body; }
        if (Array.isArray(d.attachment_file_ids) && d.attachment_file_ids.length) setCFileIds(d.attachment_file_ids);
        // ★ 계정이 바뀌면 **별칭도 같이 초기화**한다. 초안에는 계정만 저장되는데, 화면에 남아 있던
        //   별칭이 다른 계정 것이면 서버가 `alias_not_owned` 로 502 를 낸다 — 사용자는 이유 모를 실패를 본다.
        //   (주소 한 칸 통합 때 별칭 초기화 effect 를 없앴고, 이 복원 경로가 그 빈틈이다. Fable B-1 지적.)
        if (d.account_id) {
          setCAccountId((prev) => { if (prev !== d.account_id) setCFromAliasId(0); return Number(d.account_id); });
        }
      }
      // ★ 음성 내용은 초안 복원이 **끝난 뒤** 적용한다 (순서를 안 잡으면 복원이 뒤늦게 도착해 덮어쓴다).
      //   그리고 기존 초안을 지우지 않는다 — 쓰다 만 메일을 말 한 마디로 날려버리면 안 된다.
      //   제목은 비어 있을 때만 채우고, 본문은 맨 위에 문단으로 얹고, 받는 사람은 건드리지 않는다.
      const voice = pendingVoiceRef.current;
      if (voice) {
        pendingVoiceRef.current = null;
        const block = plainToHtml(voice.detail || voice.text || '');
        if (block) {
          setCBody(restoredBody && !isEmptyHtml(restoredBody) ? `${block}${restoredBody}` : block);
          composeVoiceUntouched.current = true;
        }
        if (!hadSubject && voice.title) { setCSubject(voice.title); composeVoiceUntouched.current = true; }
      }
      composeOnServer.current = !!d;
      composeDraftReady.current = true;
      if (late) setComposeLateTick((n) => n + 1);
    });
    return () => { alive = false; };
  }, [composeOpen, fwdFromMsgId, businessId, composeDraftReload]);
  useEffect(() => {
    if (!composeOpen || fwdFromMsgId || !businessId || !composeDraftReady.current) return;
    // 음성이 심어놓은 상태 그대로면 아직 사용자의 글이 아니다 — 서버 초안을 덮어쓰지 않는다.
    if (composeVoiceUntouched.current) return;
    // 다 비웠다 — 이 폼의 글이 서버에 있으면 빈 값으로 덮는다(답장과 같은 규칙 · replyOnServer 설명)
    if (!cTo.trim() && !cCc.trim() && !cBcc.trim() && !cSubject.trim() && isEmptyHtml(cBody) && !cFileIds.length && !composeOnServer.current) { composePendingRef.current = null; return; }
    const snap: PendingDraft = {
      url: `/api/businesses/${businessId}/email-drafts`,
      body: { to_emails: cTo.split(/[,;\s]+/).map(s => s.trim()).filter(Boolean), cc_emails: ccList(cCc), bcc_emails: ccList(cBcc), subject: cSubject, body_html: cBody, attachment_file_ids: cFileIds, account_id: cAccountId },
    };
    composePendingRef.current = snap;   // 떠날 때 보낼 것(위 D-C3)
    const tid = setTimeout(async () => {
      composeOnServer.current = true;
      setComposeDraftStatus('saving');
      try {
        const r = await apiFetch(snap.url, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(snap.body),
        });
        if (r.ok && composePendingRef.current === snap) composePendingRef.current = null;
        setComposeDraftStatus(r.ok ? 'saved' : 'error');
      } catch { setComposeDraftStatus('error'); }
    }, 1500);
    return () => clearTimeout(tid);
  }, [composeOpen, fwdFromMsgId, businessId, cTo, cCc, cBcc, cSubject, cBody, cFileIds, cAccountId, composeLateTick]);

  // 보낼 수 있는 주소 = (계정 기본 주소 + 그 계정의 별칭) 을 계정마다 이어붙인 것.
  //   값은 `${accountId}:${aliasId}` — 하나만 고르면 계정과 별칭이 동시에 정해진다.
  //   라벨은 **표시 이름과 주소를 같이** 보여준다 (Irene: "메일주소는 메일주소랑 표시이름 같이 보여줘야지").
  const composeFromOptions = useMemo(() => {
    const label = (name: string | null | undefined, email: string, personal: boolean) => {
      const who = String(name || '').trim();
      const base = who ? `${who} <${email}>` : email;
      return personal ? `${base} · ${t('account.personal', { defaultValue: '개인' }) as string}` : base;
    };
    const out: Array<{ value: string; label: string }> = [];
    for (const acc of accounts) {
      out.push({ value: `${acc.id}:0`, label: label(acc.display_name, acc.email, !!acc.is_personal) });
      for (const al of cAliases.filter(x => x.account_id === acc.id)) {
        out.push({ value: `${acc.id}:${al.id}`, label: label(al.display_name, al.email, !!acc.is_personal) });
      }
    }
    return out;
  }, [accounts, cAliases, t]);
  const composeFromValue = `${cAccountId || accounts[0]?.id || 0}:${cFromAliasId || 0}`;
  // 답장 «보내는 사람» — 이 메일이 온 메일함(+별칭)을 맨 위에, 그다음 **내가 쓸 수 있는 다른 메일함 전부**(+별칭).
  //   여태 이 메일이 온 메일함 것만 나와서, 개인 메일함으로 온 메일은 회사 메일로 답할 길이 없었다(Irene 2026-11-04).
  //   값은 새 메일과 같은 `계정id:별칭id`(0 = 메일함 주소).
  const replyFromOptions = useMemo(() => {
    const thr = detail?.account;
    if (!thr?.id) return [] as Array<{ value: string; label: string }>;
    const label = (name: string | null | undefined, email: string, personal: boolean) => {
      const who = String(name || '').trim();
      const base = who ? `${who} <${email}>` : email;
      return personal ? `${base} · ${t('account.personal', { defaultValue: '개인' }) as string}` : base;
    };
    const thrPersonal = !!accounts.find(a => a.id === thr.id)?.is_personal;
    const out: Array<{ value: string; label: string }> = [
      { value: `${thr.id}:0`, label: label(thr.display_name, thr.email || '', thrPersonal) },
      ...aliases.map(a => ({ value: `${thr.id}:${a.id}`, label: label(a.display_name, a.email, thrPersonal) })),
    ];
    for (const acc of accounts) {
      if (acc.id === thr.id) continue;
      out.push({ value: `${acc.id}:0`, label: label(acc.display_name, acc.email, !!acc.is_personal) });
      for (const al of cAliases.filter(x => x.account_id === acc.id)) {
        out.push({ value: `${acc.id}:${al.id}`, label: label(al.display_name, al.email, !!acc.is_personal) });
      }
    }
    return out;
  }, [detail?.account, accounts, aliases, cAliases, t]);
  // 모바일·태블릿(≤1024px) — 작업대는 오버레이 드로어로 연다.
  //   여태 $hideTablet 으로 통째로 숨겨서, 폰에서는 메일의 업무·메모·연결을 아예 쓸 수 없었다.
  const ctxNarrow = viewportNarrow;
  // 맥락(우측) 패널을 쓸 수 있는 상태인가 — **한 술어로 4곳이 같이 움직여야 한다.**
  //   여태 grid 컬럼만 `!composeOpen` 으로 접고 토글은 안 접어서, 새 메일 쓰기를 열면
  //   패널은 없는데 세로바+화살표만 허공에 떠 있었다(Irene 신고). 분기마다 낱개로 끼워넣으면 또 어긋난다.
  const ctxAvailable = !!detail && !!businessId && !composeOpen;
  const [ctxOverlayOpen, setCtxOverlayOpen] = useState(false);
  useBodyScrollLock(ctxNarrow && ctxOverlayOpen);
  // 좁은 폭 맥락 패널 오버레이: 뒤로 가기 = 닫기 (#437)
  const closeCtxOverlay = useCallback(() => setCtxOverlayOpen(false), []);
  useBackToClose(ctxNarrow && ctxOverlayOpen, closeCtxOverlay);
  // 폰 작성 창도 뒤로 가기 = 닫기 (2026-11-06, Irene «우측 하단 채팅아이콘으로 … 뒤로가기 취소 다 작동 안하고») —
  //   [+ 새 메일]·우하단 [+메일] 로 연 작성 창은 화면 상태라 뒤로 가도 그대로 남았다(메일 화면에서 열면 주소가 안 바뀜).
  //   사람 화면 이메일로 연 작성(back=1)은 닫을 때 returnAfterCompose 가 스스로 뒤로 간다 — 여기서 칸을 또 쌓으면 둘이 엇갈린다.
  useBackToClose(viewportNarrow && composeOpen && !composeBackRef.current, () => closeCompose('user'));
  // #262 M2 — 최신 메시지만 펼친 채 시작 (접기 상태·스크롤 앵커). 훅으로 절출.
  const { expandedMsgIds, toggleMsg, scrollRef } = useThreadMessageExpansion(
    detail ? detail.id : null,
    detail ? detail.messages : null,
    folder,
  );

  // 2R-1 — 화면 표시는 **최신이 위**. 서버 응답(detail.messages)은 오름차순 정본 그대로 두고
  //   여기서만 뒤집는다 — 답장 인용 원본·references 체인이 오름차순을 전제하기 때문.
  const displayMessages = useMemo(
    () => (detail ? [...detail.messages].reverse() : []),
    [detail],
  );
  // 인용 접기 토글 문구 — iframe 안에서는 t() 를 쓸 수 없어 문자열로 넘긴다.
  //   객체 신원이 매 렌더 바뀌면 srcDoc memo 가 깨지므로 useMemo 로 고정한다.
  //   ★ 점 세 개(⋯)를 쓰지 않는다 (2026-09-09). 같은 화면에서 ⋯ 는 **오버플로 메뉴**를 뜻하는데
  //     이 토글이 같은 글자를 "더 있다" 는 뜻으로 써서 두 가지가 섞였다
  //     (Irene: "... 아이콘도 왜 점점점인지 이해가 안가네"). 펼침/접힘은 방향(▾▴)으로 말한다.
  const foldLabels = useMemo(() => ({
    show: t('quoteFold.show', { defaultValue: '이전 대화 보기 ▾' }) as string,
    hide: t('quoteFold.hide', { defaultValue: '이전 대화 숨기기 ▴' }) as string,
  }), [t]);

  // 전달할 원문 — 미리보기에 쓴다. detail.messages 에서 그 메시지를 찾는다.
  const fwdOriginal = useMemo(
    () => (fwdFromMsgId && detail ? detail.messages.find(m => m.id === fwdFromMsgId) || null : null),
    [fwdFromMsgId, detail],
  );

  // #215-H — 본문 cid: 이미지 → data: URI 맵 (본문 렌더 srcDoc 치환 재료).
  //   펼쳐진 메시지만 받는다 — 접힌 본문의 인라인 이미지를 미리 받으면 긴 스레드에서 낭비다.
  const msgCidData = useInlineCidImages(detail ? detail.messages : null, businessId, expandedMsgIds, detail ? detail.id : null);

  // 사용자가 컴포저를 실제로 편집했다 — 이 시점부터 자동저장이 정상 동작한다.
  const markComposeTouched = () => { composeVoiceUntouched.current = false; };
  // 작성 폼 값을 비운다(여닫기는 부르는 쪽이 정한다). 새 메일 ↔ 전달처럼 **모드를 바꾸는 모든 문**이 이것을 먼저 부른다 —
  //   문마다 손으로 지우면 한 곳씩 빠져 전달 제목·첨부·발신 주소가 다른 모드로 넘어간다(2026-10-15).
  //   setter·ref 만 쓰므로 [businessId] 로 메모된 addressActions 안에서 불러도 낡은 값을 보지 않는다.
  function resetComposeFields() {
    setCTo(''); setCCc(''); setCBcc(''); setCSubject(''); setCBody(''); setCUploads([]); setCFileIds([]); setCError(null);
    setCFromAliasId(0);
    setFwdFromMsgId(null); setFwdAttachCount(0);
    fwdRestoredRef.current = '';   // 같은 메일을 다시 전달하면 로컬 초안을 다시 읽는다
    composeFreshToRef.current = null; setKeptDraftNotice(false); composeLoadFailed.current = false; setComposeDraftStatus('idle'); setRestoredDraftAt(null); setDiscardDraftAsk(false);
    pendingVoiceRef.current = null; composeVoiceUntouched.current = false;
  }


  // [지우고 새로 쓰기] — 서버 새 메일 초안을 지우고 같은 폼을 빈 채로 둔다(닫지 않는다).
  //   ★ 지우기 전에 걸린 저장분(composePendingRef)을 버린다 — 안 버리면 떠날 때 지운 글을 다시 PUT 한다.
  //   apiFetch 는 throw 하지 않는다 — r.ok 를 본다. 실패면 폼을 그대로 두고 말한다(지운 척하지 않는다).
  const discardRestoredDraft = async () => {
    setDiscardDraftAsk(false);
    if (!businessId) return;
    const r = await apiFetch(`/api/businesses/${businessId}/email-drafts`, { method: 'DELETE' }).catch(() => null);
    if (!r || !r.ok) {
      setCError(t('compose.discardFailed', { defaultValue: '임시저장 메일을 지우지 못했어요. 잠시 후 다시 시도해 주세요.' }) as string);
      return;
    }
    composePendingRef.current = null; composeOnServer.current = false;
    resetComposeFields();
    composeDraftReady.current = true;
  };
  // reason — 'user'(✕·취소): 걸려 있던 초안을 먼저 보낸다(다시 열면 서버 초안이 복원된다) · 'sent': 버린다
  const closeCompose = (reason: 'user' | 'sent') => {
    if (reason === 'user') void sendPendingDraft(composePendingRef); else composePendingRef.current = null;
    setComposeOpen(false); resetComposeFields();
    // 사람 화면의 이메일로 열린 작성(back=1) — 보내거나 닫으면 보던 곳으로(Irene: "모바일은 보내고 뒤로가게").
    //   폰(미러) = 뒤로 · 탭 모드 = 이 작성 탭을 닫는다(EmailLink 가 새 탭으로 열었다). 메일 목록에 남겨 두지 않는다.
    const back = composeBackRef.current;
    if (back) { composeBackRef.current = null; returnAfterCompose(back); }
  };
  // 새 메일 열기 — [+ 새 메일]·빈 화면 CTA 가 같이 쓰는 문.
  //   ★ 2026-10-15 (Irene: "전달 눌렀다가 다시 새메일 쓰려고 + 누르면 리셋 안되고 전달한 내용이 남아있어")
  //     작성 폼 하나를 새 메일·전달이 같이 쓰는데, + 가 `setComposeOpen(true)` 만 해서 전달 폼이 그대로 남았다.
  //     전달 중이었으면 폼을 비우고 새 메일로 연다(전달 글은 로컬 초안으로 남아 다시 전달하면 복원된다).
  //     이미 새 메일을 쓰는 중이면 건드리지 않는다 — 쓰던 것을 지우지 않는다.
  const openNewCompose = () => {
    if (fwdFromMsgId) resetComposeFields();
    else if (composeOpen) return;
    composeFreshToRef.current = null; setKeptDraftNotice(false);
    setComposeOpen(true);
  };
  // 전달 시작 — compose 모달을 전달 모드로 열고 제목/인용본문 prefill
  const startForward = (m: Message) => {
    const baseSubj = detail?.subject || '';
    const subj = /^fwd:/i.test(baseSubj.trim()) ? baseSubj : `Fwd: ${baseSubj}`;
    // 인용 헤더는 **서버가** 만든다(원문과 같은 자리에서 붙어야 하므로). 여기서는 만들지 않는다.
    // 새 메일을 쓰던 중이었으면 걸린 서버 초안부터 보내고, 폼을 통째로 비운다 — 새 메일 첨부·발신 주소가
    //   전달로 섞이지 않게(2026-10-15). 다른 메일 전달 중이었으면 그 글은 로컬 초안으로 남는다.
    if (composeOpen && !fwdFromMsgId) void sendPendingDraft(composePendingRef);
    resetComposeFields();
    setFwdFromMsgId(m.id);
    setFwdAttachCount((m.attachments || []).length);
    setCSubject(subj);
    // ★ 2026-08-24 (Irene) — 원문을 **에디터에 넣지 않는다.**
    //   리치 에디터(TipTap)는 메일의 <table>·인라인 스타일을 자기 노드로 재해석해 표를 박스로 만들고
    //   align/width/colspan 을 떨어뜨린다("이상한 라운드 박스가 죄다 생기네"). cid: 참조도 함께 유실돼
    //   이미지가 사라졌다. 원문은 서버가 include_original 로 **손대지 않고** 이어붙인다.
    //   컴포저에는 사용자가 덧붙일 말만 쓴다(비워 두고 보내도 된다).
    setCBody('');
    setComposeOpen(true);
  };
  const sendCompose = async () => {
    if (!businessId || cSending) return;
    if (!cTo.trim()) { setCError(t('compose.toRequired', { defaultValue: '받는 사람을 입력해 주세요' }) as string); return; }
    // 전달은 원문이 서버에서 붙으므로 덧붙일 말이 없어도 보낼 수 있다.
    if (invalidCc(cCc).length) { setCError(t('compose.ccInvalid', { list: invalidCc(cCc).join(', '), defaultValue: '참조 주소 형식을 확인해 주세요: {{list}}' }) as string); return; }
    if (invalidCc(cBcc).length) { setCError(t('compose.bccInvalid', { list: invalidCc(cBcc).join(', '), defaultValue: '숨은참조 주소 형식을 확인해 주세요: {{list}}' }) as string); return; }
    if (!fwdFromMsgId && isEmptyHtml(cBody)) { setCError(t('compose.bodyRequired', { defaultValue: '내용을 입력해 주세요' }) as string); return; }
    const accId = cAccountId || accounts[0]?.id;
    if (!accId) { setCError(t('compose.noAccount', { defaultValue: '보낼 메일 계정이 없어요' }) as string); return; }
    setCSending(true); setCError(null);
    try {
      const fileIds = [...cFileIds];
      for (const f of cUploads) {
        const up = await uploadMyFile(businessId, f);
        if (up.success && up.file) fileIds.push(Number(String(up.file.id).replace('direct-', '')));
        else throw new Error(up.message || (t('reply.uploadFailed', { defaultValue: '첨부 업로드 실패' }) as string));
      }
      const to = cTo.split(/[,;\s]+/).map(s => s.trim()).filter(Boolean);
      const r = fwdFromMsgId && activeId
        ? await apiFetch(`/api/businesses/${businessId}/email-threads/${activeId}/forward`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ account_id: accId, message_id: fwdFromMsgId, to, cc: ccList(cCc), bcc: ccList(cBcc), subject: cSubject, body_html: cBody, include_original: true, attachment_file_ids: fileIds, from_alias_id: cFromAliasId, signature: cSignature }),
        })
        : await apiFetch(`/api/businesses/${businessId}/email-compose`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ account_id: accId, to, cc: ccList(cCc), bcc: ccList(cBcc), subject: cSubject, body_html: cBody, attachment_file_ids: fileIds, from_alias_id: cFromAliasId, signature: cSignature }),
        });
      const j = await r.json();
      if (!j.success) throw new Error(mailErrorText(j.message) || (t('compose.sendFailed', { defaultValue: '발송 실패' }) as string));
      // 발송 성공 — 초안 삭제. 새 메일은 서버 초안, 전달은 이 브라우저의 로컬 초안이다.
      //   보낸 뒤에도 남아 있으면 다음에 전달 폼을 열 때 보낸 내용이 되살아난다.
      if (fwdFromMsgId) fwdDraft.clear();
      else apiFetch(`/api/businesses/${businessId}/email-drafts`, { method: 'DELETE' }).catch(() => {});
      closeCompose('sent');
      loadList(); loadCounts(); loadAccounts();
      // ★ setActive 가 아니라 navigateToThread (2026-11-08, Irene: "새메일 쓰기 하면 저장되어 있는 내용이 나오는데 … 보내기 전 거 아닌 것 같아").
      //   setActive 는 «작성 폼이 열려 있으면 쓰던 것을 초안으로 저장하고 이동» 한다. 이 함수 안의 setActive 는
      //   보내기 누를 때의 렌더 값(composeOpen=true · cTo/cSubject/cBody = 방금 보낸 내용)을 보므로, 위 DELETE 와
      //   거의 같은 순간에 **보낸 메일을 다시 새 메일 초안으로 PUT** 했다(실측 DELETE 뒤 4ms PUT). 다음 [+ 새 메일] 에
      //   이미 보낸 메일이 되살아났다. 폼은 이미 닫았으니 저장 없이 이동만 한다.
      if (j.data?.thread_id) navigateToThread(j.data.thread_id);
    } catch (e) {
      setCError((e as Error).message);
    } finally { setCSending(false); }
  };

  if (!businessId) return <PageShell title="Q mail"><Empty>{t('selectWorkspace', { defaultValue: '워크스페이스를 선택해 주세요.' }) as string}</Empty></PageShell>;

  // 3단 그리드 — 목록 | 상세 | 맥락.
  // 2열로 두면 맥락 패널이 갈 자리가 없어 상세를 덮고, 우측엔 화살표만 남는다
  // (#130 사이드바 통일 때 만든 회귀). 맥락은 스레드를 열었고 접지 않았을 때만 폭을 가진다.
  return (
    <PanelGridLayout
      $cols={[
        sidebarCollapsed ? '0px' : `${listWidth}px`,
        '1fr',
        (ctxAvailable && !rightCollapsed) ? `${rightWidth}px` : '0px',
      ].join(' ')}
    >
      {/* #130 — 좌측 리스트: 300px 접이식 (여태 340px 고정·접기 없음이라 Q mail 만 다른 화면처럼 보였다) */}
      {/* 아무 스레드도 안 고른 상태의 리스트는 오버레이가 아니라 화면 그 자체다 — 백드롭을 깔면
          그 뒤의 빈 본문을 어둡게 비추고, 눌러 닫으면 빈 화면만 남는다. */}
      {!sidebarCollapsed && viewportNarrow && activeId != null && <SidebarBackdrop onClick={() => setSidebarCollapsed(true)} />}
      {/* 좌측 리스트 접기 — 공통 FloatingPanelToggle(뷰포트 왼쪽 변 플로팅, 전 폭 동일 디자인). */}
      <FloatingPanelToggle
        side="left"
        open={!sidebarCollapsed}
        hideBelow={1024}   /* ≤1024 는 리스트↔본문 드릴다운이라 접기 핸들이 필요 없다 — 화살표만 둥 뜬다 */
        onToggle={() => setSidebarCollapsed((v) => !v)}
        offsetOpen={`${listWidth}px`}
        ariaLabel={(sidebarCollapsed ? t('sidebar.expand', { defaultValue: '목록 열기' }) : t('sidebar.collapse', { defaultValue: '목록 접기' })) as string}
      />
      <CollapsibleSidebar $collapsed={sidebarCollapsed} $w={listWidth} $fullOnMobile={activeId == null}>
        <PanelResizeHandle onMouseDown={startListResize} />
        <PanelHeader>
          <PanelTitle>Q mail</PanelTitle>
          <HeaderActions>
            {accounts.length >= 1 && (
              <AcctManageIcon type="button" onClick={() => goMainOr('/business/settings/mail-accounts', navigate)}
                title={t('accounts.manageTitle', { defaultValue: '메일 계정 추가·설정' }) as string}
                aria-label={t('accounts.manage', { defaultValue: '계정 관리' }) as string}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
              </AcctManageIcon>
            )}
            {/* 새 창으로 — 메일을 다른 창 옆에 두고 관리(2026-11-17 Irene). 창을 못 여는 곳(폰 폭·앱)과 이미 분리 창이면 숨긴다 */}
            {canOpenSeparateWindow() && location.pathname !== '/mail-popout' && (
              <AcctManageIcon type="button" data-testid="mail-popout-open" onClick={() => launchDockTool('qmail', { url: `/mail-popout?ws=${businessId}`, name: `pq-qmail-${businessId}` })}
                title={t('popout.open', { defaultValue: '새 창으로 열기' }) as string}
                aria-label={t('popout.open', { defaultValue: '새 창으로 열기' }) as string}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></svg>
              </AcctManageIcon>
            )}
            <PhoneListSectionsMenu state={listSec} order={MAIL_LIST_SECTION_ORDER} testId="mail-list-sections"
              hiddenActive={(!showSearch && !!searchQ.trim()) || (!showFilter && (activeFilterCount > 0 || sentVia !== '' || unreadOnly))} />
            <ComposeBtn type="button" data-testid="mail-compose-open" onClick={() => { openNewCompose(); if (viewportNarrow) setSidebarCollapsed(true); }} title={t('compose.new', { defaultValue: '새 메일' }) as string} aria-label={t('compose.new', { defaultValue: '새 메일' }) as string}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </ComposeBtn>
          </HeaderActions>
        </PanelHeader>
        <FolderTabs>
          {addressMode && (
            <AddressBanner role="status">
              <AddressBannerText>
                {t('address.viewing', { email: addressMode, defaultValue: '{{email}} 와(과) 오간 메일' }) as string}
                <AddressBannerHint>{t('address.includesArchived', { defaultValue: '보관한 메일도 함께 보입니다' }) as string}</AddressBannerHint>
              </AddressBannerText>
              <AddressBannerClose type="button" onClick={clearAddressMode}>
                {t('address.exit', { defaultValue: '나가기' }) as string}
              </AddressBannerClose>
            </AddressBanner>
          )}
          {FOLDERS.map(({ key, defaultLabel }) => (
            <FolderTab
              key={key}
              type="button"
              $active={folder === key}
              data-testid={`mail-folder-${key}`}
              onClick={() => setFolder(key)}
              // 탭 전체에 붙인다 — 배지에만 붙이면 좁은 화면에서 손가락이 닿는 대상과 설명이 어긋난다.
              title={tabBadge(key) > 0 ? tabBadgeLabel(key, tabBadge(key)) : undefined}
            >
              {t(`folders.${key}`, { defaultValue: defaultLabel }) as string}
              {tabBadge(key) > 0 && (
                // 보조기술에는 숫자만 읽히면 «무슨 3475» 인지 알 수 없다 — 축을 함께 읽힌다.
                <TabCount $active={folder === key} aria-label={tabBadgeLabel(key, tabBadge(key))}>
                  {tabBadge(key)}
                </TabCount>
              )}
            </FolderTab>
          ))}
        </FolderTabs>
        {/* 탭 다음 검색 — Q docs 식 전폭 단독 줄. */}
        {(showSearch || showFilter || (bulkAction && folderCounts[folder] > 0) || bulkCapped) && (
        <ListControls>
          {showSearch && (
          <SearchRow>
            <SearchIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
            </SearchIcon>
            <SearchInput
              enterKeyHint="search"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder={t('search.placeholder', { defaultValue: '메일 검색 (제목·내용·보낸사람)' }) as string}
              aria-label={t('search.placeholder', { defaultValue: '메일 검색' }) as string}
            />
            {searchQ && (
              <SearchClear type="button" onClick={() => setSearchQ('')} aria-label={t('search.clear', { defaultValue: '검색 지우기' }) as string}>×</SearchClear>
            )}
          </SearchRow>
          )}
          {/* 운영 #213 — 필터가 상시 펼쳐져 세로 공간을 크게 먹고 있었다. 기본 접힘 + 토글.
              ★ 접었을 때 적용 중인 필터가 몇 개인지 반드시 보여준다 — 안 보이면 "왜 목록이 이상하지" 가 된다.
              ★ 일괄 액션(모두 확인완료 등)은 필터가 아니므로 접힘 밖에 둔다. 같이 숨기면 기능이 사라진다. */}
          {(showFilter || (bulkAction && folderCounts[folder] > 0) || bulkCapped) && (
          <FilterToggleRow>
            {showFilter && (
            <FilterToggleBtn type="button" aria-expanded={filtersOpen}
              onClick={() => { const v = !filtersOpen; setFiltersOpen(v); try { localStorage.setItem('planq.mail.filtersOpen', v ? '1' : '0'); } catch { /* private mode */ } }}>
              <FilterChevron $open={filtersOpen} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></FilterChevron>
              {t('filters.toggle', { defaultValue: '필터' }) as string}
              {activeFilterCount > 0 && <FilterCount>{activeFilterCount}</FilterCount>}
            </FilterToggleBtn>
            )}
            {bulkAction && folderCounts[folder] > 0 && (
              <BulkAction type="button" $confirm={bulkConfirm} disabled={bulkBusy} title={bulkAction.label}
                onClick={bulkConfirm ? doBulk : armBulk}>
                {!bulkBusy && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                )}
                <span>{bulkBusy
                  ? (t('bulk.working', { defaultValue: '처리 중…' }) as string)
                  : bulkConfirm
                    // ★ 2026-09-17 — **라벨과 같은 수를 쓴다.** 여기만 `folderCounts[folder]` 를 읽고 있어서
                    //   「모두 읽음 (3475)」 을 누르면 「3522개 처리?」 가 떴다 — 같은 값의 공식이 두 벌이면
                    //   이미 갈라져 있다(memory `feedback_same_value_multiple_formulas`).
                    ? (t('bulk.confirmN', { defaultValue: '{{n}}개 처리?', n: bulkCount }) as string)
                    : bulkAction.label}</span>
              </BulkAction>
            )}
            {bulkConfirm && !bulkBusy && bulkTouchesTeamInbox && (
              <BulkSharedNote role="note" data-testid="mail-bulk-shared-note">
                {t('bulk.sharedNote', { defaultValue: '공용 메일함의 메일은 같이 보는 사람 모두에게 함께 처리됩니다. 읽음 표시만 나에게만 적용됩니다.' }) as string}
              </BulkSharedNote>
            )}
            {/* 상한에 걸려 일부만 처리된 경우 — 조용히 넘어가지 않는다. 다시 누르면 이어서 처리된다. */}
            {bulkCapped && (
              <BulkCappedNote>
                {t('bulk.capped', { defaultValue: '많아서 일부만 처리했습니다. 다시 누르면 이어서 처리합니다.' }) as string}
              </BulkCappedNote>
            )}
          </FilterToggleRow>
          )}
        </ListControls>
        )}
        {/* 스팸 탭 — 업체 스팸함에서 가져온 메일의 규칙을 짧게 알린다(기준·조건은 화면이 말한다). */}
        {folder === 'spam' && (
          <SpamProviderNote role="note" $inList data-testid="mail-spam-folder-note">
            {t('spamFolder.note', { defaultValue: 'Gmail·네이버 스팸함에서 가져온 메일은 30일 뒤 지워집니다. 여기서 스팸 해제해도 업체 쪽은 그대로이니, Gmail·네이버에서도 스팸 해제해 주세요.' }) as string}
          </SpamProviderNote>
        )}
        {/* 학습 안내 — 손으로 옮긴 결과(진행 · 문턱에 닿으면 묻기 · 학습됨 · 되돌림) + 행에서 등록한 업무. 토스트가 아니라 목록 위 한 줄이다. */}
        <MailLearnBar businessId={businessId} note={learnNote} setNote={setLearnNote}
          onApplied={() => { loadCounts(); loadList(); window.dispatchEvent(new CustomEvent('inbox:refresh')); }}
          onSettings={() => goMainOr('/business/settings/mail-accounts', navigate)} />
        {rowTask.bar}
        {/* 계정(이메일주소) 선택 — 같은 줄. */}
        {showFilter && filtersOpen && accounts.length >= 1 && (
          <AcctFilterRow>
            <AcctSelectWrap>
              <PlanQSelect
                size="sm"
                isSearchable={accounts.length > 5}
                value={
                  accountFilter
                    ? (() => {
                        const a = accounts.find((x) => x.id === accountFilter);
                        return a
                          ? { value: a.id, label: `${a.is_personal ? (t('accounts.personal', { defaultValue: '개인' }) as string) : (t('accounts.team', { defaultValue: '회사' }) as string)} · ${a.email}${respLabel(a.responsible_user_id)}${autoLabel(a)}` }
                          : null;
                      })()
                    : { value: 0, label: t('accounts.all', { defaultValue: '메일 전체' }) as string }
                }
                onChange={(opt) => {
                  const v = Number((opt as { value?: number } | null)?.value || 0);
                  setAccount(v > 0 ? v : null);
                }}
                options={[
                  { value: 0, label: t('accounts.all', { defaultValue: '메일 전체' }) as string },
                  ...accounts.map((a) => ({
                    value: a.id,
                    label: `${a.is_personal ? (t('accounts.personal', { defaultValue: '개인' }) as string) : (t('accounts.team', { defaultValue: '회사' }) as string)} · ${a.email}${respLabel(a.responsible_user_id)}${autoLabel(a)}${a.unread > 0 ? ` (${a.unread})` : ''}`,
                  })),
                ]}
              />
            </AcctSelectWrap>
          </AcctFilterRow>
        )}
        {/* 마지막 줄 — 태그 + 프로젝트 필터. */}
        {showFilter && filtersOpen && (labelMaster.length > 0 || projectOpts.length > 0) && (
          <AcctFilterRow>
            {labelMaster.length > 0 && (
              <AcctSelectWrap>
                <PlanQSelect
                  size="sm"
                  isSearchable={labelMaster.length > 5}
                  value={{
                    value: labelFilter,
                    label: labelFilter || (t('filters.allLabels', { defaultValue: '태그 전체' }) as string),
                  }}
                  onChange={(opt) => setLabelFilter(String((opt as { value?: string } | null)?.value || ''))}
                  options={[
                    { value: '', label: t('filters.allLabels', { defaultValue: '태그 전체' }) as string },
                    ...labelMaster.map((l) => ({ value: l.name, label: l.name })),
                  ]}
                />
              </AcctSelectWrap>
            )}
            {projectOpts.length > 0 && (
              <AcctSelectWrap>
                <PlanQSelect
                  size="sm"
                  isSearchable={projectOpts.length > 5}
                  value={{
                    value: projectFilter,
                    label: projectOpts.find((p) => p.id === projectFilter)?.name
                      || (t('filters.allProjects', { defaultValue: '프로젝트 전체' }) as string),
                  }}
                  onChange={(opt) => setProjectFilter(Number((opt as { value?: number } | null)?.value || 0))}
                  options={[
                    { value: 0, label: t('filters.allProjects', { defaultValue: '프로젝트 전체' }) as string },
                    ...projectOpts.map((p) => ({ value: p.id, label: p.name })),
                  ]}
                />
              </AcctSelectWrap>
            )}
          </AcctFilterRow>
        )}
          {faqSuggestions.length > 0 && (
            <FaqSuggestBox>
              <FaqSuggestHead>
                {t('faq.title', { defaultValue: 'FAQ 후보' }) as string}
                <FaqCount>{faqSuggestions.length}</FaqCount>
              </FaqSuggestHead>
              {faqSuggestions.slice(0, 5).map(s => (
                <FaqItem key={s.id}>
                  <FaqQ type="button" onClick={() => setFaqExpandId(faqExpandId === s.id ? null : s.id)}>
                    <FaqQText>{s.question}</FaqQText>
                    <FaqOcc>{t('faq.occurrence', { count: s.occurrence_count, defaultValue: `${s.occurrence_count}건` }) as string}</FaqOcc>
                  </FaqQ>
                  {faqExpandId === s.id && <FaqAnswer>{s.answer}</FaqAnswer>}
                  <FaqActions>
                    <FaqRegisterBtn type="button" disabled={faqBusyId === s.id} onClick={() => acceptFaq(s.id)}>
                      {t('faq.register', { defaultValue: '등록' }) as string}
                    </FaqRegisterBtn>
                    <FaqDismissBtn type="button" disabled={faqBusyId === s.id} onClick={() => dismissFaq(s.id)}>
                      {t('faq.dismiss', { defaultValue: '무시' }) as string}
                    </FaqDismissBtn>
                  </FaqActions>
                </FaqItem>
              ))}
            </FaqSuggestBox>
          )}
          {errorMsg && <ErrorBar>{errorMsg}</ErrorBar>}
          {showFilter && folder === 'sent' && !addressMode && (
            <SentViaBar data-testid="mail-sent-via">
              <SegmentedToggle role="tablist" aria-label={t('sentVia.label', { defaultValue: '보낸 곳' }) as string}>
                {(['', 'planq', 'other'] as const).map((v) => (
                  <SegmentedBtn key={v || 'all'} type="button" role="tab" aria-selected={sentVia === v}
                    data-testid={`mail-sent-via-${v || 'all'}`} $active={sentVia === v}
                    onClick={() => setSentVia(v)}>
                    {t(`sentVia.${v || 'all'}`, { defaultValue: v === 'planq' ? 'PlanQ에서' : v === 'other' ? '다른 곳에서' : '전체' }) as string}
                  </SegmentedBtn>
                ))}
              </SegmentedToggle>
              <SentViaHint>{t(`sentVia.hint.${sentVia || 'all'}`) as string}</SentViaHint>
            </SentViaBar>
          )}
          {showFilter && folder === 'all' && !addressMode && (
            <SentViaBar data-testid="mail-unread-only">
              <SegmentedToggle role="tablist" aria-label={t('unreadOnly.label', { defaultValue: '읽음 상태' }) as string}>
                {([false, true] as const).map((v) => (
                  <SegmentedBtn key={v ? 'unread' : 'all'} type="button" role="tab" aria-selected={unreadOnly === v}
                    data-testid={`mail-unread-only-${v ? 'unread' : 'all'}`} $active={unreadOnly === v}
                    onClick={() => setUnreadOnly(v)}>
                    {t(`unreadOnly.${v ? 'unread' : 'all'}`, { defaultValue: v ? '안 읽음' : '전체' }) as string}
                  </SegmentedBtn>
                ))}
              </SegmentedToggle>
              <SentViaHint>{t(`unreadOnly.hint.${unreadOnly ? 'unread' : 'all'}`) as string}</SentViaHint>
            </SentViaBar>
          )}
          {inquiryOnly && (
            <InquiryFilterBar data-testid="mail-inquiry-filter" role="status">
              <span>{t('filter.inquiryOnly', { defaultValue: '문의 후보만' }) as string}</span>
              <InquiryFilterClear type="button" onClick={() => { const n = new URLSearchParams(sp); n.delete('inquiry'); setSp(n, { replace: true }); }}>
                {t('filter.clear', { defaultValue: '해제' }) as string}
              </InquiryFilterClear>
            </InquiryFilterBar>
          )}
          {listLoading && threads.length === 0 ? (
            <Loading>
              <Spinner />
              {t('loading', { defaultValue: '불러오는 중…' }) as string}
            </Loading>
          ) : (accounts.length === 0 && !qDebounced) ? (
            /* 운영 #55 — 연결된 메일 계정이 없을 때: 어디서·어떻게 가져오는지 명확히 안내 + 연결 CTA */
            <EmptyList>
              <EmptyIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M22 6l-10 7L2 6" /><rect x="2" y="4" width="20" height="16" rx="2" />
              </EmptyIcon>
              <EmptyText>{t('noAccount.title', { defaultValue: '아직 연결된 메일 계정이 없어요' }) as string}</EmptyText>
              <NoAcctHint>{t('noAccount.desc', { defaultValue: 'Gmail 또는 IMAP 메일 계정을 연결하면 Q mail에서 받은 메일을 함께 보고 답장할 수 있어요. 여러 계정을 연결하면 주소별로도 볼 수 있어요.' }) as string}</NoAcctHint>
              <NoAcctBtn type="button" onClick={() => goMainOr('/business/settings/mail-accounts', navigate)}>
                {t('noAccount.cta', { defaultValue: '메일 계정 연결하기' }) as string}
              </NoAcctBtn>
            </EmptyList>
          ) : threads.length === 0 ? (
            <EmptyList>
              <EmptyIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M22 6l-10 7L2 6" /><rect x="2" y="4" width="20" height="16" rx="2" />
              </EmptyIcon>
              <EmptyText>{qDebounced
                ? (t('search.empty', { defaultValue: '검색 결과가 없어요' }) as string)
                : unreadOnly
                ? (t('unreadOnly.empty', { defaultValue: '안 읽은 메일이 없어요' }) as string)
                : (t('emptyFolder', { defaultValue: '이 폴더에 메일이 없어요' }) as string)}</EmptyText>
            </EmptyList>
          ) : (
            <ThreadList ref={listRef} onScroll={(e) => {
              const el = e.currentTarget;
              if (hasMore && !loadingMore && el.scrollHeight - el.scrollTop - el.clientHeight < 300) loadMore();
            }}>
              {threads.map(mt => (
                <MailThreadRow
                  key={mt.id}
                  mt={mt}
                  active={activeId === mt.id}
                  handled={handledIds.has(mt.id)}
                  promoted={promoteDone === mt.id}
                  promoteErr={promoteErr}
                  folder={folder}
                  qDebounced={qDebounced}
                  addressMode={addressMode}
                  dismissingId={dismissingId}
                  onOpen={setActive}
                  dismissReply={dismissReply}
                  markHandled={markHandled}
                  markReplyNeeded={markReplyNeeded}
                  markReviewRow={markReviewRow}
                  markSpamRow={markSpamRow}
                  createTask={rowTask.createTask}
                  taskBusy={rowTask.busyId === mt.id}
                  labelColor={labelColor}
                  formatTimeAgo={formatTimeAgo}
                  responsibleName={mt.account?.owner_user_id ? undefined : respName(mt.account?.responsible_user_id)}
                />
              ))}
              {loadingMore && <ListMoreRow><Spinner /></ListMoreRow>}
            </ThreadList>
          )}
        </CollapsibleSidebar>

        {/* 우: 상세 — 모바일(≤1024)에서 본문 패널이 전체를 채운다(data-panel-main). 좌측 리스트는 오버레이 드로어.
            여태 $hideTablet 이라 모바일서 본문이 통째로 숨어 흰 화면이 됐다(#173/174/159/178). */}
        <Panel $grow $relative $last={!detail && !composeOpen} data-panel-main>
          {/* 태블릿 이하 전용 — 그 폭에서는 사이드바가 오버레이 드로어라 경계선 핸들이 없다.
              데스크탑 접기/펼치기는 PanelEdgeHandle 이 담당. */}
          {/* 운영 #283 — 이 플로팅 버튼은 상세 **제목 위에 겹쳐** 그려져 "메일 상세 상단이 잘린" 것처럼
              보였다. 상세일 때는 아래 PanelHeader 안 인라인 버튼이 대신하고, 여기서는 작성·빈 상태에서만
              띄운다(그 두 화면에는 헤더가 없어 목록 복귀 수단이 사라지면 안 된다). */}
          {/* ★ 2026-09-07 (Irene: "아이콘이 제목에 들러붙었어") — 작성 화면에서는 이 떠 있는 버튼을
              쓰지 않는다. `position:absolute; top:16px; left:12px` 이라 ComposeHead 의 제목(y≈14,
              left 20) 바로 위에 겹쳐 앉았다. 작성 화면에는 헤더가 있으므로 **헤더 안 뒤로가기**가
              그 일을 한다 — 상세와 같은 모양(돌아가기 + 닫기)이 된다.
              헤더가 없는 빈 상태에서만 남긴다(목록으로 돌아갈 수단이 사라지면 안 된다). */}
          {sidebarCollapsed && !detail && !composeOpen && (
            <ExpandBtn
              type="button"
              data-testid="mail-list-expand"
              onClick={() => setSidebarCollapsed(false)}
              title={t('sidebar.expand', { defaultValue: '목록 열기' }) as string}
              aria-label={t('sidebar.expand', { defaultValue: '목록 열기' }) as string}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 18l6-6-6-6" /></svg>
            </ExpandBtn>
          )}
          {composeOpen ? (
            /* 메일 작성 — 중앙 패널 풀페이지(센터모달 폐기, Fable 승인). 좌측 리스트 유지·맥락패널 숨김. */
            <ComposeFull data-testid="mail-compose-panel" data-pq-writing="">
              {/* ★ 2026-09-07 — 상세와 **같은 밴드1**(PanelHeader 60px)로 통일한다.
                  Irene: "우측패널은 돌아가기 있고 닫기도 나온다. 이게 좋겠네. 다 통일하는 거."
                  좁은 화면에서 목록이 접혀 있을 때만 돌아가기를 띄운다 — 데스크탑은 목록이
                  이미 옆에 있어 돌아갈 곳이 없다. */}
              <PanelHeader
                onBack={sidebarCollapsed ? () => setSidebarCollapsed(false) : undefined}
                backLabel={t('sidebar.expand', { defaultValue: '목록 열기' }) as string}
              >
                <ComposeTitle>{t('compose.new', { defaultValue: '새 메일' }) as string}</ComposeTitle>
                <CloseBtn type="button" data-testid="mail-compose-close" onClick={() => closeCompose('user')} aria-label={t('common.close', { defaultValue: '닫기' }) as string}>✕</CloseBtn>
              </PanelHeader>
              <ComposeBody>
                {/* 남겨 둔 초안이 있다는 것을 화면이 말한다 — 말하지 않으면 "쓰던 메일이 날아갔나" 가 된다.
                    지운 것이 아니므로 상단 '새 메일' 로 열면 그대로 이어 쓸 수 있다. */}
                {restoredDraftAt !== null && !fwdFromMsgId && (
                  <RestoredDraftNote role="status" data-testid="mail-compose-restored" data-pq-writing-hide="">
                    <span>
                      {(restoredDraftAt
                        ? t('compose.restoredDraftAt', { time: formatDateTime(restoredDraftAt), defaultValue: '임시저장된 메일을 불러왔어요 · {{time}} 저장' })
                        : t('compose.restoredDraft', { defaultValue: '임시저장된 메일을 불러왔어요' })) as string}
                    </span>
                    <RestoredDraftDiscard type="button" data-testid="mail-compose-discard" onClick={() => setDiscardDraftAsk(true)}>
                      {t('compose.discardDraft', { defaultValue: '지우고 새로 쓰기' }) as string}
                    </RestoredDraftDiscard>
                  </RestoredDraftNote>
                )}
                <ConfirmDialog
                  isOpen={discardDraftAsk}
                  onClose={() => setDiscardDraftAsk(false)}
                  onConfirm={() => { void discardRestoredDraft(); }}
                  title={t('compose.discardTitle', { defaultValue: '임시저장 메일 지우기' }) as string}
                  message={t('compose.discardMsg', { defaultValue: '불러온 임시저장 메일을 지우고 빈 메일로 시작할까요? 지운 내용은 되돌릴 수 없어요.' }) as string}
                  confirmText={t('compose.discardConfirm', { defaultValue: '지우기' }) as string}
                  cancelText={t('common.cancel', { defaultValue: '취소' }) as string}
                  variant="danger"
                />
                {keptDraftNotice && (
                  <KeptDraftNote role="status">
                    {t('compose.keptDraft', { defaultValue: '쓰던 임시저장 메일은 그대로 있습니다. 위 “새 메일” 로 열면 이어 쓸 수 있어요.' }) as string}
                  </KeptDraftNote>
                )}
                {composeFromOptions.length > 1 && (
                  <ComposeField data-pq-editor-hide="">
                    <ComposeLabel>{t('compose.fromAddress') as string}</ComposeLabel>
                    <PlanQSelect
                      size="sm"
                      value={composeFromOptions.find(o => o.value === composeFromValue) || composeFromOptions[0]}
                      onChange={(opt: unknown) => {
                        const v = (opt as { value?: string } | null)?.value;
                        if (!v) return;
                        markComposeTouched();
                        const [accId, aliasId] = v.split(':').map(Number);
                        // 순서 주의 — 계정을 먼저 바꾸면 별칭 초기화 effect 가 선택을 지운다.
                        //   그래서 계정 변경 effect 를 없애고 여기서 둘을 함께 정한다.
                        setCAccountId(accId);
                        setCFromAliasId(aliasId);
                      }}
                      options={composeFromOptions}
                      isSearchable  /* 계정·별칭이 많을 때 주소로 찾는다(2026-10-15) */
                      menuPlacement="bottom"
                    />
                  </ComposeField>
                )}
                <ComposeField data-pq-editor-hide="">
                  <ComposeLabel>{t('compose.to', { defaultValue: '받는 사람' }) as string}</ComposeLabel>
                  {/* 칩 입력 — 콤마·엔터로 하나씩 확정. 바깥 계약은 그대로 콤마 문자열이다
                      (cTo 를 읽는 6곳이 전부 split 으로 쓴다 — 배열로 바꾸면 한 곳만 놓쳐도 주소가 사라진다) */}
                  <RecipientInput
                    data-testid="compose-to"
                    value={cTo}
                    onChange={(next) => { markComposeTouched(); setCTo(next); }}
                    placeholder="name@example.com"
                    suggestions={toSuggestions}
                  />
                </ComposeField>
                <AddrAddRow>
                  <CcField testId="compose-cc" value={cCc} onChange={(next) => { markComposeTouched(); setCCc(next); }} suggestions={toSuggestions} />
                  <CcField testId="compose-bcc" kind="bcc" value={cBcc} onChange={(next) => { markComposeTouched(); setCBcc(next); }} suggestions={toSuggestions} />
                </AddrAddRow>
                <ComposeField data-pq-editor-hide="">
                  <ComposeLabel>{t('compose.subject', { defaultValue: '제목' }) as string}</ComposeLabel>
                  <ComposeInput data-testid="mail-compose-subject" value={cSubject} onChange={(e) => { markComposeTouched(); setCSubject(e.target.value); }} placeholder={t('compose.subjectPh', { defaultValue: '제목을 입력하세요' }) as string} />
                </ComposeField>
                {/* 첨부는 받는 사람·제목 바로 아래, 본문 위 — 2026-12-15 Irene «메일에서 파일첨부하면 아래로 가버려서 헷갈려».
                    맨 아래(본문·전달 원문·서명 다음)에 있어 본문이 길수록 화면 밖으로 밀렸다. 전달 원본 첨부 안내도 같은 자리에. */}
                <ComposeAttachSlot data-pq-editor-hide="" data-testid="mail-compose-attach">
                  <AttachmentField collapsible businessId={businessId} uploads={cUploads} onUploadsChange={(u) => { markComposeTouched(); setCUploads(u); }} existingFileIds={cFileIds} onExistingFileIdsChange={(ids) => { markComposeTouched(); setCFileIds(ids); }} />
                  {fwdFromMsgId && fwdAttachCount > 0 && (
                    <FwdAttachHint><ClipIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></ClipIcon> {t('forward.origAttach', { defaultValue: '원본 첨부 {{n}}개 포함', n: fwdAttachCount }) as string}</FwdAttachHint>
                  )}
                </ComposeAttachSlot>
                {/* #221 — 새 메일도 AI 로 쓴다. 생성 결과에는 markComposeTouched() 를 부르지 않는다 —
                    시스템이 채운 값이라, 사용자가 손대지 않고 닫아도 단일 초안 row 가 덮어써진다. */}
                <ComposeAiRow
                  businessId={businessId}
                  to={cTo}
                  subject={cSubject}
                  body={cBody}
                  isEmptyBody={isEmptyHtml(cBody)}
                  sending={cSending}
                  onBody={setCBody}
                  onError={setCError}
                  accountId={cAccountId}
                  fromAliasId={cFromAliasId}
                />
                <RichEditor value={cBody} onChange={(v: string) => { markComposeTouched(); setCBody(v); }} toolbar placeholder={t('compose.bodyPh', { defaultValue: '메일 내용을 입력하세요…' }) as string} uploadUrl={businessId ? `/api/files/${businessId}` : undefined}
                  privateInline={inlineIsPrivate(cAccountId)}
                  /* 본문에 끌어놓거나 붙여넣은 이미지 아닌 파일은 위 첨부 칸으로 — 그림은 본문 미리보기로 들어간다 */
                  onAttachFiles={(fs) => { markComposeTouched(); setCUploads((prev) => [...prev, ...fs]); }} />
                {fwdFromMsgId && (
                  <FwdAttachHint>{t('forward.originalIncluded', { defaultValue: '원본 메일이 아래에 그대로 붙어 전달됩니다 — 위에 덧붙일 말만 쓰시면 돼요 (비워도 됩니다)' }) as string}</FwdAttachHint>
                )}
                {/* ★ 운영 신고(Irene 2026-08-28): "전달버튼 누르면 빈화면 돼. 그리고 다 그래."
                    크래시가 아니라, 읽고 있던 메일 자리를 **빈 작성칸**이 덮어 무엇을 보내는지
                    아무것도 안 보였던 것이다(모바일은 화면 전체를 덮으니 더 그렇다).
                    원문은 여전히 에디터에 넣지 않는다(표·인라인 스타일·cid: 가 깨진다) —
                    대신 스레드에서 쓰는 **같은 안전한 렌더러**로 읽기 전용 미리보기만 보여준다. */}
                {fwdFromMsgId && fwdOriginal && (
                  <FwdPreview>
                    <FwdPreviewHead type="button" onClick={() => setFwdPreviewOpen(v => !v)} aria-expanded={fwdPreviewOpen}>
                      <span>{t('forward.previewTitle', { defaultValue: '전달할 원문' }) as string}</span>
                      <FwdChevron $open={fwdPreviewOpen} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <path d="M6 9l6 6 6-6" />
                      </FwdChevron>
                    </FwdPreviewHead>
                    {fwdPreviewOpen && (
                      <FwdPreviewBody>
                        <FwdPreviewMeta>
                          {fwdOriginal.from_name || fwdOriginal.from_email} · {fwdOriginal.subject || cSubject}
                        </FwdPreviewMeta>
                        <MailMessageBody
                          id={fwdOriginal.id}
                          bodyHtml={fwdOriginal.body_html || ''}
                          bodyText={fwdOriginal.body_text}
                          foldLabels={foldLabels}
                        />
                      </FwdPreviewBody>
                    )}
                  </FwdPreview>
                )}
                <SignatureBadge
                  businessId={businessId}
                  accountId={cAccountId || null}
                  fromAliasId={cFromAliasId}
                  bodyHtml={sigLangSrc.body}
                  subject={sigLangSrc.subject}
                  enabled={cSignature}
                  onToggle={setCSignature}
                />
                {cError && <ComposerError>{cError}</ComposerError>}
              </ComposeBody>
              <ComposeFoot>
                {/* 좌측부터 [보내기][취소] — 답장 컴포저와 같은 자리. 화면마다 순서가 다르면 손이 헷갈린다.
                    ★ 상태줄은 버튼 **뒤**에 둔다 — 앞에 두면 그 auto 여백이 한 글자 쓰는 순간 버튼을 오른쪽 끝
                    (Cue 버튼 자리)으로 밀었다(2026-10-15 Irene «작성만 보내기가 우측에 있어»). */}
                <ActionButton tone="primary" size="md" loading={cSending} onClick={sendCompose} data-testid="mail-compose-send">
                  {t('compose.send', { defaultValue: '보내기' }) as string}
                </ActionButton>
                <ActionButton tone="secondary" size="md" onClick={() => closeCompose('user')} disabled={cSending}>
                  {t('compose.cancel', { defaultValue: '취소' }) as string}
                </ActionButton>
                {composeDraftStatus !== 'idle' && (
                  <ComposeDraftStatus $err={composeDraftStatus === 'error' || composeDraftStatus === 'loadFailed'} role="status">
                    {draftStatusText(composeDraftStatus)}
                    {composeDraftStatus === 'loadFailed' && (
                      <DraftReloadBtn type="button" onClick={() => setComposeDraftReload((n) => n + 1)}>
                        {t('compose.draftReload', { defaultValue: '다시 불러오기' }) as string}
                      </DraftReloadBtn>
                    )}
                  </ComposeDraftStatus>
                )}
              </ComposeFoot>
            </ComposeFull>
          ) : detailLoading && !detail ? (
            /* 2R-1 — 스레드 전환 즉시 나타나는 스켈레톤. 옛 스레드 잔상을 지운 자리를 채운다. */
            <DetailSkeleton aria-busy="true" aria-live="polite">
              <SkelLine $w="62%" $h={18} />
              <SkelCard><SkelLine $w="38%" /><SkelLine /><SkelLine $w="86%" /></SkelCard>
              <SkelCard><SkelLine $w="44%" /><SkelLine /><SkelLine $w="72%" /></SkelCard>
            </DetailSkeleton>
          ) : !detail && (detailStatus === 'not_found' || detailStatus === 'forbidden' || detailStatus === 'error' || detailStatus === 'other_workspace') ? (
            /* 상세를 못 불러온 것 — "아직 안 골랐음"(아래 온보딩)과 **다른 상태**다. */
            <DetailFallback
              status={detailStatus}
              businessId={threadOtherBiz}
              onRetry={activeId ? () => { void loadDetail(activeId); } : undefined}
              onBack={viewportNarrow ? () => navigateToThread(null) : undefined}
            />
          ) : !detail ? (
            /* 빈 상태 — Q docs·Q Note·Q Talk 와 같은 공통 EmptyState (여태 Q mail 만 13px 회색 한 줄) */
            <EmptyState
              icon={(
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="4" width="20" height="16" rx="2" /><path d="M22 6l-10 7L2 6" />
                </svg>
              )}
              title={t('empty.title', { defaultValue: '메일에서 시작해 보세요' }) as string}
              /* #204 — 좁은 화면에는 "왼쪽 목록" 이 없다(리스트가 오버레이 드로어). 문구가 거짓이
                 되지 않도록 뷰포트별로 안내를 나눈다. */
              description={`${t('empty.line1', { defaultValue: '고객 문의 · 견적 요청 · 계약 회신 — 대화의 절반은 메일에서 옵니다.' }) as string}\n${
                viewportNarrow
                  ? (t('empty.line2Narrow', { defaultValue: '위 목록 열기 버튼으로 메일을 선택하거나, 새 메일을 보내보세요.' }) as string)
                  : (t('empty.line2', { defaultValue: '왼쪽 목록에서 메일을 선택하거나, 새 메일을 보내보세요.' }) as string)
              }`}
              ctaLabel={accounts.length > 0 ? (t('compose.new', { defaultValue: '새 메일' }) as string) : undefined}
              onCta={accounts.length > 0 ? openNewCompose : undefined}
            />
          ) : (
            <>
              {/* 넓은 폭(≥641) = 머리 한 덩어리 DetailHead 60(제목 한 줄 말줄임 / 메타 칩 한 줄 / 오른쪽 액션 · 첨부 · ⋯) — 2026-12-21 Fable 설계 C6.
                  폰은 두 밴드(D32) 그대로. 메타·액션 JSX 는 한 벌(mailMetaChips·mailHeadActs)을 두 배치가 같이 쓴다. */}
              {(() => {
              const mailMetaChips = (<>
                  {/* ★ 2026-09-07 — 좁은 폰에서는 감춘다. 밴드2 를 한 줄로 만들려면 여기서 자리를
                      내줘야 하는데(실측 390px: 좌 243 + 우 145 = 388 > 쓸 수 있는 362), 이 칩이
                      **가장 덜 필요한 정보**다 — 바로 아래 메시지들이 그 수만큼 실제로 나열된다.
                      액션(담당·태그·팔로우·업무추출)을 줄이는 것보다 이쪽이 낫다. */}
                  {detail.message_count > 1 && <MetaChip $hidePhone>{t('messageCount', { defaultValue: '{{n}}개 메시지', n: detail.message_count }) as string}</MetaChip>}
                  {/* 등록된 고객의 메일 — 이름만 있던 회색 칩을 «고객» 배지로(누르면 고객 상세 새 탭). 등록 버튼 대신 이것이 보인다. */}
                  {detail.client && (
                    <ClientBadge type="button" data-testid="mail-detail-client-badge"
                      onClick={() => { if (detail.client) openClientTab(detail.client.id); }}
                      title={t('client.viewHint', { defaultValue: '고객 상세 열기' }) as string}>
                      <ClientBadgeKind>{t('client.badge', { defaultValue: '고객' }) as string}</ClientBadgeKind>
                      <ClientBadgeName>{detail.client.display_name || detail.client.company_name}</ClientBadgeName>
                      {detail.client.sales_stage && detail.client.sales_stage !== 'none' && (
                        <ClientBadgeStage>{tSale(`stage.${detail.client.sales_stage}`, { defaultValue: detail.client.sales_stage }) as string}</ClientBadgeStage>
                      )}
                    </ClientBadge>
                  )}
                  {!detail.account?.owner_user_id && respName(detail.account?.responsible_user_id) && (
                    <MetaChip $hidePhone data-testid="mail-detail-responsible">{t('responsible.chip', { name: respName(detail.account?.responsible_user_id) }) as string}</MetaChip>
                  )}
                  {/* 담당자 — 값이 곧 칩이다. 고치는 셀렉트는 누를 때만 꺼낸다.
                      옛 구조는 PlanQSelect 를 툴바에 그대로 세워 150px 를 상시 점유했다. */}
                  <MailReplyOwnerChip
                    assigneeId={detail.assignee_user_id}
                    assigneeName={detail.assignee_name}
                    replyTask={detail.reply_task}
                    members={members}
                    myUserId={myUserId}
                    personal={!!detail.account?.owner_user_id}
                    error={assignError}
                    onAssign={assignTo}
                  />
                  <MailReadStatusChip status={detail.read_status} myUserId={myUserId} />
                  {/* ★ '+ 라벨' 을 라벨칩들 **앞**에 둔다 — 이 칸은 넘치면 오른쪽부터
                      스크롤 밖으로 나간다. 뒤에 두면 라벨 3개부터 붙이는 입구가 사라진다
                      (2026-09-06 Fable 실측: 패널 600px·라벨 4개에서 보이는 폭 0). */}
                  {/* 라벨 붙이기 — 마스터 전체를 상시 나열하지 않는다. 라벨이 늘수록 툴바가
                      길어져 밴드가 조용히 두 줄, 세 줄이 되던 자리다. */}
                  <ChipPopover
                    data-testid="mail-label-chip"
                    label={t('actions.addLabel', { defaultValue: '+ 태그' }) as string}
                    ariaLabel={t('actions.addLabelAria', { defaultValue: '태그 붙이기' }) as string}
                    width={260}
                  >
                    {() => (
                      <>
                        <LabelPickList>
                          {labelMaster.filter(lm => !(detail.labels || []).includes(lm.name)).map(lm => (
                            <AddLabelChip key={lm.name} type="button" $color={lm.color} onClick={() => toggleLabel(lm.name)}>+ {lm.name}</AddLabelChip>
                          ))}
                          {labelMaster.filter(lm => !(detail.labels || []).includes(lm.name)).length === 0 && (
                            <LabelPickEmpty>{t('actions.noMoreLabels', { defaultValue: '붙일 태그가 더 없습니다' }) as string}</LabelPickEmpty>
                          )}
                        </LabelPickList>
                        <NewLabelInput
                          value={newLabelName}
                          disabled={labelBusy}
                          onChange={(e) => setNewLabelName(e.target.value)}
                          onKeyDown={(e) => { if (isEnterAction(e)) { e.preventDefault(); createLabel(); } }}
                          placeholder={t('actions.newLabel', { defaultValue: '+ 새 태그' }) as string}
                        />
                      </>
                    )}
                  </ChipPopover>
                  {(detail.labels || []).map(l => (
                    <LabelChip key={l} $color={labelColor(l)} $clickable onClick={() => toggleLabel(l)} title={t('actions.removeLabel', { defaultValue: '태그 제거' }) as string}>
                      {l} ✕
                    </LabelChip>
                  ))}
                </>);
              const mailHeadActs = (<>
                  {mailShows('follow') && (
                  <CtrlBtn type="button" data-testid="mail-detail-follow" $on={!!detail.my_following} onClick={toggleFollow}>
                    {detail.my_following
                      ? t('actions.following', { defaultValue: '팔로우 중' }) as string
                      : t('actions.follow', { defaultValue: '팔로우' }) as string}
                  </CtrlBtn>
                  )}
                  {/* #263 — 업무추출 진입점. 여태 우측 맥락 패널 안에만 있어서, 패널을 접었거나
                      폰·태블릿에서 오버레이를 안 열면 진입점이 0개였다 (Irene: "업무추출이 제대로
                      버튼이 안뜨는 곳이 많아"). 상세 툴바에서 패널을 열고 추출까지 바로 건다. */}
                  {mailShows('extract') && <CtrlBtn
                    type="button"
                    $on={false}
                    data-testid="mail-extract-task"
                    onClick={() => {
                      if (ctxNarrow) setCtxOverlayOpen(true);
                      else if (rightCollapsed) toggleRightCollapsed();
                      // #377 — 직접 dispatch 하면 패널이 아직 마운트 전이라 이벤트가 사라진다.
                      //   requestExtractTasks 는 모듈 스코프에 요청을 남겨 늦게 뜬 패널도 받게 한다.
                      requestExtractTasks(detail.id);
                    }}
                    title={t('actions.extractTasksHint', { defaultValue: '이 메일에서 업무를 뽑아 후보로 만듭니다' }) as string}
                  >
                    {t('actions.extractTasks', { defaultValue: '업무 추출' }) as string}
                  </CtrlBtn>}
                  {/* 상담 승격 진입점 — 여태 ⋯ 메뉴·우클릭·채팅 툴바 셋뿐이라 메일 상세를 보고 있는
                      사람에게는 보이지 않았다 (Irene: "상담으로 저장이 업무추출 옆에 있거나 하면 좋겠는데").
                      핸들러는 promoteThread 하나 — ⋯ 메뉴와 같은 문이다(베끼지 않는다).
                      ★ 2026-11-27 — ⋯ 항목과 같은 술어(고객에 연결된 스레드엔 내지 않음). 폰에서는 ⋯ 에만 두고,
                      보낸 결과(«상담으로 보냄»)만 밴드에 남긴다(Fable 설계). */}
                  {/* ★ 2026-11-27 (Irene: "이메일에서도 상담으로 보내기가 아니라 이 이메일주소를 고객으로 등록하기가 중요") —
                      고객에 안 붙은 메일의 주 버튼은 «고객으로 등록»(주소 메뉴와 같은 드로어 · 이 메일과 같은 주소 메일이 그 고객에 붙는다).
                      «상담으로 보내기» 문은 ⋯ 메뉴·목록 우클릭에 남는다. 폰은 ⋯ 맨 위(밴드2 한 줄 계약). */}
                  {mailShows('register') && (
                  <CtrlBtn
                    type="button"
                    $on={false}
                    $primary
                    data-testid="mail-detail-register-client-inline"
                    onClick={() => { registerClientRef.current(); }}
                    title={t('actions.registerClientHint', { defaultValue: '이 주소를 고객으로 등록합니다 — 이 주소로 오는 메일은 모두 그 고객의 메일이 됩니다' }) as string}
                  >
                    {t('actions.registerClient', { defaultValue: '고객으로 등록' }) as string}
                  </CtrlBtn>
                  )}
                  {!detail.client && promoteDone === detail.id && (
                    <MetaChip data-testid="mail-detail-promoted-mark">{t('actions.promotedToSale', { defaultValue: '상담으로 보냄' }) as string}</MetaChip>
                  )}
                  {promoteErr && promoteErr.id === detail.id && (
                    <PromoteErrTag data-testid="mail-detail-promote-error" role="status">
                      {tSale(`promoteError.${promoteErr.key}`) as string}
                    </PromoteErrTag>
                  )}
                </>);
              // 넓은 폭 머리에 못 선 글자 버튼 → ⋯ 맨 위(고객으로 등록은 원래 ⋯ 맨 위에 늘 있다)
              const headOverflow: OverflowItem[] = isPhone ? [] : [
                ...(!mailShows('extract') ? [{ key: 'extract', testId: 'mail-extract-task-menu',
                  label: t('actions.extractTasks', { defaultValue: '업무 추출' }) as string,
                  onClick: () => { if (ctxNarrow) setCtxOverlayOpen(true); else if (rightCollapsed) toggleRightCollapsed(); requestExtractTasks(detail.id); } }] : []),
                ...(!mailShows('follow') ? [{ key: 'follow', testId: 'mail-detail-follow-menu',
                  label: (detail.my_following ? t('actions.following', { defaultValue: '팔로우 중' }) : t('actions.follow', { defaultValue: '팔로우' })) as string,
                  checked: !!detail.my_following, onClick: () => { void toggleFollow(); } }] : []),
              ];
              const mailMore = (<>
                  {/* 첨부 모아 보기 — ⋯ 앞(Irene 지시, 밴드1 «⋯ 하나만» 의 예외). 첨부 0개면 그리지 않는다 */}
                  {businessId && <MailAttachmentsMenu businessId={businessId} messages={displayMessages} />}
                  <OverflowMenu
                    label={t('actions.more', { defaultValue: '더보기' }) as string}
                    data-testid="mail-detail-more"
                    items={headOverflow.length ? [...headOverflow, ...detailMenuItems] : detailMenuItems}
                  />
              </>);
              if (!isPhone) return (
              <DetailHeadBar ref={setMailHeadEl} data-testid="panel-header" data-pq-head="mail-detail-head">
                {viewportNarrow && activeId != null ? (
                  <PanelBackButton onClick={() => navigateToThread(null)} label={t('list.backToList', { defaultValue: '목록으로' }) as string} />
                ) : sidebarCollapsed ? (
                    <ExpandBtnInline
                      type="button"
                      data-testid="mail-list-expand"
                      onClick={() => setSidebarCollapsed(false)}
                      title={t('sidebar.expand', { defaultValue: '목록 열기' }) as string}
                      aria-label={t('sidebar.expand', { defaultValue: '목록 열기' }) as string}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M15 18l-6-6 6-6" /></svg>
                    </ExpandBtnInline>
                ) : null}
                <DetailHeadMain>
                  <DetailHeadTitle data-testid="mail-detail-subject">
                    <span className="pq-head-title-text" title={detail.subject || '(no subject)'}>{detail.subject || '(no subject)'}</span>
                  </DetailHeadTitle>
                  <DetailHeadMeta data-testid="detail-meta-bar">{mailMetaChips}</DetailHeadMeta>
                </DetailHeadMain>
                <DetailHeadActions data-testid="mail-detail-head-actions">
                  {mailHeadActs}
                  {mailMore}
                </DetailHeadActions>
              </DetailHeadBar>
              );
              return (<>
              <PanelHeader
                onBack={viewportNarrow && activeId != null ? () => navigateToThread(null) : undefined}
                backLabel={t('list.backToList', { defaultValue: '목록으로' }) as string}
              >
                {/* ★ 밴드1 = **제목 자리**. 액션은 ⋯ 하나만 둔다 (CLAUDE.md 페이지 레이아웃 표준 3).
                    Irene 2026-09-06: "이 영역의 모든 게 잘 정돈되어서 2줄에서 끝날 방법 없어?"
                    실측(패널 600px): 옛 구조는 제목 60 + 액션·라벨 **137**(3줄로 감김) = 197px 를
                    본문에서 빼앗았다. 짧은 메일이면 그 아래가 통째로 흰 바닥이 된다
                    (= "흰 여백이 너무 많고 정작 내용은 적게 나온다" 신고와 같은 뿌리). */}
                {/* #283 — 버튼과 제목을 한 Row 로 묶는다. PanelHeader 는 ≤640px 에서
                    flex-direction:column 이라 직계 자식으로 넣으면 제목 **위에 한 줄로 쌓인다**. */}
                <DetailHeaderLeft>
                  {/* ★ 2026-08-25 (Irene: "Q mail 은 상세 가고 나면 되돌아오는 버튼 2개야.
                      박스 안에 있는게 없어야 다른 페이지랑 통일되는 것 같지")
                      좁은 화면에서는 PanelBackButton 이 이미 왼쪽 화살표로 서 있다.
                      박스형 '목록 열기' 까지 나오면 뒤로가기가 둘로 보인다 → 좁을 땐 숨긴다.
                      데스크탑은 뒤로가기가 없으므로 접힌 목록을 여는 통로로 그대로 둔다. */}
                  {sidebarCollapsed && !viewportNarrow && (
                    <ExpandBtnInline
                      type="button"
                      data-testid="mail-list-expand"
                      onClick={() => setSidebarCollapsed(false)}
                      title={t('sidebar.expand', { defaultValue: '목록 열기' }) as string}
                      aria-label={t('sidebar.expand', { defaultValue: '목록 열기' }) as string}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M15 18l-6-6 6-6" /></svg>
                    </ExpandBtnInline>
                  )}
                  <PanelSubTitle data-testid="mail-detail-subject">{detail.subject || '(no subject)'}</PanelSubTitle>
                </DetailHeaderLeft>
                <DetailHeaderRight>
                  {mailMore}
                </DetailHeaderRight>
              </PanelHeader>
              {/* 밴드2 — 좌: 이 스레드의 **상태**(메시지 수·고객·담당·라벨) / 우: 자주 쓰는 액션 3개. */}
              <DetailMetaBar $phoneOneLine data-testid="detail-meta-bar" data-pq-writing-hide="">
                <DetailMetaLeft>{mailMetaChips}</DetailMetaLeft>
                <DetailMetaRight>{mailHeadActs}</DetailMetaRight>
              </DetailMetaBar>
              </>);
              })()}
              <DetailScroll data-testid="mail-detail-scroll">
              <MessagesScroll ref={scrollRef}>
                {/* 업체 스팸함에서 온 스레드 — 여기서 해제해도 업체 쪽 스팸 표시는 그대로다. 버튼을 누르는 화면에서 말한다(폰은 목록이 안 보인다). */}
                {/* 사칭 의심 — 왜 그런지 신호별 한 줄(docs/MAIL_IMPERSONATION_DESIGN.md §3). 격리본은 링크가 꺼져 있다고 말한다. */}
                {detail.impersonation && businessId && (
                  <MailImpersonationNote thread={detail} businessId={businessId} onChanged={() => { loadDetail(detail.id); }} />
                )}
                {detail.status === 'spam' && detail.spam_origin === 'provider' && (
                  <SpamProviderNote role="note" data-testid="mail-spam-provider-note">
                    {t('spamFolder.detailNote', { defaultValue: '업체(Gmail·네이버) 스팸함에서 가져온 메일이에요. 스팸이 아니면 ⋯ 메뉴에서 «스팸 해제» 하고, Gmail·네이버에서도 스팸 해제해 주세요. 들어온 지 30일이 지나면 자동으로 지워집니다.' }) as string}
                  </SpamProviderNote>
                )}
                <ThreadMessages
                  messages={displayMessages}
                  autoAcks={detail.auto_acks}
                  threadId={detail.id}
                  linksDisabled={detail.status === 'spam' && detail.spam_origin === 'impersonation'}
                  accountEmail={detail.account?.email || ''}
                  subject={detail.subject || ''}
                  myUserId={user ? Number(user.id) : null}
                  businessId={businessId as number}
                  addressActions={addressActions}
                  linkedClientId={detail.client?.id ?? null}
                  expandedMsgIds={expandedMsgIds}
                  toggleMsg={toggleMsg}
                  frameH={frameH}
                  msgCidData={msgCidData}
                  msgTrans={msgTrans}
                  setMsgTrans={setMsgTrans}
                  transLangByMsg={transLangByMsg}
                  setTransLangByMsg={setTransLangByMsg}
                  guessLangFromText={guessLangFromText}
                  pickTranslateTarget={pickTranslateTarget}
                  uiLang={i18n.language || 'ko'}
                  translateMsg={translateMsg}
                  cancelTranslate={cancelTranslate}
                  startForward={startForward}
                  foldLabels={foldLabels}
                  toAddrList={toAddrList}
                  formatTimeAgo={formatTimeAgo}
                  t={t}
                />
              </MessagesScroll>
              <DetailFooter data-pq-writing="">
                {!replyOpen ? (
                  <ReplyBar>
                    <ActionButton tone="primary" size="md" data-testid="mail-reply-open" onClick={() => setReplyOpen(true)}>
                      {t('reply.button', { defaultValue: '답장하기' }) as string}
                    </ActionButton>
                    {/* 전체 답장 — 받은 메일의 받는 사람·참조에 다른 사람이 있을 때만(없으면 «답장하기» 와 같다) */}
                    {replyAllAvailable && (
                      <ActionButton tone="secondary" size="md" data-testid="mail-reply-all-open"
                        onClick={() => { replyModeAsk.current = 'all'; setReplyOpen(true); }}>
                        {t('reply.buttonAll', { defaultValue: '전체 답장' }) as string}
                      </ActionButton>
                    )}
                    {/* AI 답변 초안 — 플랫폼 기능은 'AI' 로 통일한다 (Cue 는 팀원으로 존재할 때만 Cue).
                      * 누르면 작성창을 열고 AI 요청 바에 커서를 둔다(바로 생성하면 의도를 적을 틈이 없었다).
                      * ★ 운영 #251·#221 — 옛 코드는 triage 가 human/unknown 일 때만 노출해서,
                      *   자동·마케팅으로 분류된 메일에서는 버튼이 사라졌다. 그 결과 사용자에게는
                      *   "답변 필요 탭에만 나온다" 로 보였다. 분류는 우선순위 힌트이지
                      *   답장 가능 여부가 아니다 — 오분류된 메일에 답장하려는 순간 도구가 없어진다.
                      *   Irene: "답변을 어디서든 할 수는 있어야지." → 모든 탭·모든 분류에서 노출. */}
                    {(
                      <AiActionButton
                        size="md"
                        loading={aiBusy}
                        onClick={() => { aiBarFocusPending.current = true; setReplyOpen(true); }}
                        label={aiBusy
                          ? (t('reply.aiThinking', { defaultValue: 'Cue 작성 중…' }) as string)
                          : (t('reply.aiDraft', { defaultValue: 'Cue 초안' }) as string)}
                        title={t('reply.aiHint', { defaultValue: '하고 싶은 말을 적으면 Cue 가 그 뜻대로 답장 초안을 써 줘요 · 비워 두면 알아서' }) as string}
                      />
                    )}
                    {/* Cue — 맥락 패널을 펴고 [Cue] 탭을 연다. «다음에 할 일» 은 그 안의 시작 단추(2026-12-23 — 이름이 «Cue» 인 버튼이 누르자마자
                        질문을 보내면 놀란다). 고객·게스트는 이 화면에 오지 않는다(메일은 멤버 이상). */}
                    {ctxAvailable && (
                      <ActionButton
                        tone="secondary"
                        size="md"
                        data-testid="mail-cue-advice"
                        onClick={() => {
                          if (ctxNarrow) setCtxOverlayOpen(true);
                          else if (rightCollapsed) toggleRightCollapsed();
                          setPanelTab('qmail', 'cue');
                        }}
                        title={t('reply.cueAdviceHint', { defaultValue: '이 메일과 첨부를 Cue 와 이야기해요 — 다음에 할 일·답장·서명 문서' }) as string}
                      >
                        {t('reply.cueAdvice', { defaultValue: 'Cue' }) as string}
                      </ActionButton>
                    )}
                  </ReplyBar>
                ) : (
                  <Composer ref={replyComposerRef} onKeyDown={onComposerKeyDown} data-testid="mail-reply-composer">
                    {(
                      <ComposerFrom>
                        <FromLbl>{t('reply.from', { defaultValue: '보내는 사람' }) as string}</FromLbl>
                        <FromSelect>
                          <PlanQSelect
                            size="sm"
                            isSearchable={replyFromOptions.length > 5}
                            value={replyAccountId && replyAccountId !== detail.account?.id ? (
                              replyFromOptions.find(o => o.value === `${replyAccountId}:${fromAliasId || 0}`)
                                || { value: `${replyAccountId}:0`, label: accounts.find(a => a.id === replyAccountId)?.email || '' }
                            ) : {
                              value: `${detail.account?.id || 0}:${fromAliasId ?? 0}`,
                              // 미지정(null)이면 **서버가 실제로 쓸 주소**를 보여준다 — 화면과 실발송이 어긋나면
                              //   그 자체가 사고다. 아직 못 받았으면 받은 주소, 그것도 없으면 계정 주소.
                              label: (() => {
                                const withName = (n: string | null | undefined, e: string) =>
                                  (n && String(n).trim()) ? `${n} <${e}>` : e;
                                if (fromAliasId) {
                                  const a = aliases.find(x => x.id === fromAliasId);
                                  return a ? withName(a.display_name, a.email) : '';
                                }
                                if (fromAliasId === null) {
                                  const e = outgoingFrom || receivedAt || detail.account?.email || '';
                                  const a = aliases.find(x => String(x.email).toLowerCase() === String(e).toLowerCase());
                                  if (a) return withName(a.display_name, a.email);
                                  return withName(detail.account?.display_name, e);
                                }
                                return withName(detail.account?.display_name, detail.account?.email || '');
                              })(),
                            }}
                            onChange={(opt) => {
                              const v = (opt as { value?: string } | null)?.value;
                              if (!v) return;
                              fromAliasTouched.current = true;   // 사용자가 직접 골랐다 — 자동 계산이 못 덮게
                              const [accId, aliasId] = v.split(':').map(Number);
                              setReplyAccountId(accId && accId !== detail.account?.id ? accId : null);
                              setFromAliasId(aliasId || 0);
                            }}
                            // 표시 이름과 주소를 같이 — 새 메일 쪽 목록과 같은 형식 · 등록된 메일함 전부(replyFromOptions)
                            options={replyFromOptions}
                            menuPlacement="top"
                          />
                        </FromSelect>
                        {!replyAccountId && receivedAt && receivedAt !== String(detail?.account?.email || '').toLowerCase() && !unknownReceived && (
                          <HelpDot>{t('reply.aliasHelp', { defaultValue: '고객이 {{addr}} 로 보낸 메일이라 답장도 이 주소에서 나가요.', addr: receivedAt }) as string}</HelpDot>
                        )}
                        {unknownReceived ? (!recvGuard.willMiss && recvGuard.notice) : aliases.length === 0 ? (
                          <FromManage type="button" onClick={() => goMainOr('/business/settings/mail-accounts', navigate)}>
                            {t('reply.addAlias', { defaultValue: '보내는 주소 추가' }) as string}
                          </FromManage>
                        ) : null}
                        <FocusBlockToggle on={replyFocus.on} onToggle={replyFocus.toggle} testId="mail-reply-focus-toggle" />
                      </ComposerFrom>
                    )}
                    {recvGuard.willMiss && recvGuard.notice}
                    {recvGuard.dialog}
                    {/* 받는 사람 — «보낸 사람에게만 / 전체 답장» 이 채우고 사람이 고칠 수 있다(2026-11-13, Irene
                        «참조까지 넣어서 모두에게 가게 할지 그냥 당사자에게만 답장할지 선택»). 옛 화면은 고칠 수 없는 글자 한 줄이었다. */}
                    {replyAllAvailable && (
                      <ReplyModeRow data-pq-editor-hide="">
                        <ReplyAddrLabel as="span">{t('reply.modeLabel', { defaultValue: '답장 범위' }) as string}</ReplyAddrLabel>
                        <SegmentedToggle role="radiogroup" aria-label={t('reply.modeLabel', { defaultValue: '답장 범위' }) as string}>
                          <SegmentedBtn type="button" role="radio" aria-checked={replyMode === 'sender'} $active={replyMode === 'sender'}
                            data-testid="reply-mode-sender" disabled={sending} onClick={() => applyReplyMode('sender')}>
                            {t('reply.modeSender', { defaultValue: '보낸 사람에게만' }) as string}
                          </SegmentedBtn>
                          <SegmentedBtn type="button" role="radio" aria-checked={replyMode === 'all'} $active={replyMode === 'all'}
                            data-testid="reply-mode-all" disabled={sending} onClick={() => applyReplyMode('all')}
                            title={t('reply.modeAllHint', { defaultValue: '받은 메일의 받는 사람·참조에 있던 사람도 함께 받아요' }) as string}>
                            {t('reply.modeAll', { n: replyAllCount, defaultValue: '전체 답장 ({{n}}명)' }) as string}
                          </SegmentedBtn>
                        </SegmentedToggle>
                      </ReplyModeRow>
                    )}
                    <ReplyToRow data-pq-editor-hide="">
                      <ReplyAddrLabel>{t('reply.to', { defaultValue: '받는 사람' }) as string}</ReplyAddrLabel>
                      <ReplyToGrow>
                        <RecipientInput data-testid="reply-to" value={replyTo} onChange={setReplyTo} placeholder="name@example.com" suggestions={toSuggestions} disabled={sending} />
                      </ReplyToGrow>
                    </ReplyToRow>
                    <AddrAddRow>
                      <CcField testId="reply-cc" variant="inline" value={replyCc} onChange={setReplyCc} suggestions={toSuggestions} disabled={sending} />
                      <CcField testId="reply-bcc" kind="bcc" variant="inline" value={replyBcc} onChange={setReplyBcc} suggestions={toSuggestions} disabled={sending} />
                    </AddrAddRow>
                    {/* 첨부는 받는 사람 아래, 본문 위 — 새 메일과 같은 자리(2026-12-15). */}
                    <ComposeAttachSlot data-pq-editor-hide="" data-testid="mail-reply-attach">
                      <AttachmentField
                        collapsible
                        businessId={businessId}
                        uploads={replyUploads}
                        onUploadsChange={setReplyUploads}
                        existingFileIds={replyFileIds}
                        onExistingFileIdsChange={setReplyFileIds}
                      />
                    </ComposeAttachSlot>
                    {/* ★ 2026-09-16 (Irene: *"이 이메일이 AI답변 초안을 눌러도 아무 반응이 없어."*)
                        누르는 순간 답장창으로 바뀌면서 **누른 버튼(스피너·"AI 작성 중…")이 사라진다.**
                        진행 표시가 답장창 맨 아래에만 있어, 본문이 긴 메일에서는 화면 밖이었다.
                        그래서 **쓰는 자리 바로 위**에서 말한다.
                        ★ 정정 — 처음엔 "응답이 5분 넘게 걸린다" 고 봤는데 **내 측정이 틀렸다**
                          (DB 풀을 안 닫아 프로세스가 안 끝났고, 파이프 뒤 tail 이 출력을 안 내놨다).
                          실측은 gpt-5.1 **1.9초**다. 이 줄은 여전히 쓸모가 있지만(느린 날은 있다),
                          이 신고의 원인은 아니었다 — 원인은 `echoed_inbound` 막다른 길이다. */}
                    {/* AI 요청 바 — 쓰는 자리 바로 위, 답장창이 열려 있으면 늘 보인다(2026-10-12 Irene: «처음부터 요청을
                        남기는 방식도 필요» · «다시 생성할 때 입력 위치가 애매» · «엔터로 넘어가게»). 입력과 실행이 한 줄이다.
                        규칙은 aiSuggest 그대로 — 초안 없음+빈 요청 = 알아서 작성 / 초안 있음+빈 요청 = 막음(#262) / 요청 = 반영. */}
                    <MailAiBar
                      testId="mail-reply-ai-bar" cueAction="email_reply"
                      inputRef={aiInstructionRef}
                      value={aiInstruction}
                      onChange={setAiInstruction}
                      onSubmit={() => { void aiSuggest(); }}
                      onEmptySubmit={() => { void aiSuggest(); }}
                      busy={aiBusy}
                      disabled={sending}
                      allowEmpty={isEmptyHtml(replyHtml)}
                      placeholder={(isEmptyHtml(replyHtml)
                        ? t('reply.aiRequestPlaceholderEmpty', { defaultValue: 'Cue 에게 어떤 답장을 쓸지 알려 주세요 · 비워 두고 Enter 면 알아서 작성' })
                        : t('reply.aiInstructionPlaceholder', { defaultValue: 'Cue 에게 수정 요청 (예: 더 정중하게 · 가격 강조 · 짧게) · Enter' })) as string}
                      ariaLabel={t('reply.aiInstructionLabel', { defaultValue: 'Cue 에게 요청' }) as string}
                      sendLabel={(isEmptyHtml(replyHtml)
                        ? t('reply.aiDraft', { defaultValue: 'Cue 초안' })
                        : t('reply.aiRefine', { defaultValue: 'Cue 다듬기' })) as string}
                    />
                    {aiBusy && (
                      <AiWorkingLine role="status" data-testid="mail-ai-working">
                        <AiDot aria-hidden />
                        {aiSlow
                          ? (t('reply.aiSlow', { defaultValue: 'Cue 가 아직 쓰고 있어요. 조금 더 걸릴 수 있습니다 — 그냥 직접 쓰셔도 됩니다.' }) as string)
                          : (t('reply.aiWorking', { defaultValue: 'Cue 가 답장 초안을 쓰는 중이에요…' }) as string)}
                      </AiWorkingLine>
                    )}
                    {aiError && !aiBusy && <ComposerError role="alert" data-testid="mail-reply-ai-error">{aiError}</ComposerError>}
                    <FocusBlock on={replyFocus.on} onExit={replyFocus.exit} testId="mail-reply-focus"
                      title={t('reply.focusTitle', { defaultValue: '답장 — {{subject}}', subject: detail?.subject || '' }) as string}>
                    <RichEditor
                      value={replyHtml}
                      onChange={setReplyHtml}
                      toolbar
                      placeholder={t('reply.placeholder', { defaultValue: '답장 내용을 입력하세요…' }) as string}
                      /* #378 — Q info·Q Task 와 **같은 주소**를 쓴다. 발송 직전 emailImageEmbed 가
                         CID 첨부로 바꾼다(URL 을 그대로 내보내면 영구 공개된다). */
                      uploadUrl={businessId ? `/api/files/${businessId}` : undefined}
                      /* 개인메일이면 본문 이미지도 개인 — 메일은 안 보이는데 그림만 새면 안 된다 */
                      privateInline={inlineIsPrivate(detail?.account?.id ?? null, detail?.account?.owner_user_id ?? undefined)}
                      /* 본문에 올린 이미지 아닌 파일은 첨부 칸으로 */
                      onAttachFiles={(fs) => setReplyUploads((prev) => [...prev, ...fs])}
                    />
                    </FocusBlock>
                    {replyError && <ComposerError>{replyError}</ComposerError>}
                    {aiFaqSources.length > 0 && (
                      <FaqUsedBadge title={aiFaqSources.join(', ')}>
                        {t('reply.faqUsed', { defaultValue: '등록된 FAQ 기반 답변' }) as string}
                        {aiFaqSources[0] ? ` · ${aiFaqSources[0]}` : ''}
                      </FaqUsedBadge>
                    )}
                    {/* #262 — 이 메일에 실제로 붙을 서명이 무엇인지 보내기 전에 보인다 */}
                    <SignatureBadge
                      businessId={businessId}
                      threadId={detail.id}
                      accountId={replyAccountId}
                      fromAliasId={fromAliasId}
                      bodyHtml={sigLangSrc.body}
                      enabled={replySignature}
                      onToggle={setReplySignature}
                      onIdentity={(id) => setOutgoingFrom(id?.from_email || '')}
                    />
                    {/* 버튼 자리는 고정 — 좌측부터 [보내기] [취소]. 답장창을 열고 닫아도 좌우가 뒤바뀌지 않는다.
                        (여태 AI 가 왼쪽, 보내기/취소가 오른쪽 끝이라 열 때마다 위치가 바뀌어 보였다) */}
                    {replyDraftStatus !== 'idle' && (
                      <DraftStatusLine $err={replyDraftStatus === 'error' || replyDraftStatus === 'loadFailed'} role="status">
                        {draftStatusText(replyDraftStatus)}
                        {replyDraftStatus === 'loadFailed' && (
                          <DraftReloadBtn type="button" onClick={() => setReplyDraftReload((n) => n + 1)}>
                            {t('compose.draftReload', { defaultValue: '다시 불러오기' }) as string}
                          </DraftReloadBtn>
                        )}
                      </DraftStatusLine>
                    )}
                    {/* 임시 답변 — 보내도 답변 필요에 남긴다. 기본 꺼짐(위 keepReplyNeeded 주석). */}
                    <KeepNeededRow>
                      <input
                        type="checkbox" id="mail-keep-reply-needed"
                        checked={keepReplyNeeded}
                        onChange={(e) => setKeepReplyNeeded(e.target.checked)}
                        disabled={sending}
                      />
                      <label htmlFor="mail-keep-reply-needed">
                        {t('reply.keepNeeded', { defaultValue: '보낸 뒤에도 “답변 필요” 에 남겨두기 (임시 답변)' }) as string}
                      </label>
                    </KeepNeededRow>
                    <ComposerActions>
                      <ActionButton tone="primary" size="md" loading={sending} onClick={() => recvGuard.guardSend(sendReply)}>
                        {t('reply.send', { defaultValue: '보내기' }) as string}
                      </ActionButton>
                      {/* [AI 초안 다시 생성] 은 여기서 뺐다 — 실행은 본문 위 AI 요청 바(Enter·화살표) 한 곳이다.
                          입력(위)과 실행(아래)이 떨어져 있어 «어디에 쓰고 무엇을 누르나» 가 애매했다(2026-10-12 Irene). */}
                      <ActionButton tone="secondary" size="md" onClick={() => { void sendPendingDraft(replyPendingRef); setReplyOpen(false); }} disabled={sending}>
                        {t('reply.cancel', { defaultValue: '취소' }) as string}
                      </ActionButton>
                      <ComposerHint>{t('reply.shortcut', { defaultValue: '⌘/Ctrl + Enter 로 보내기' }) as string}</ComposerHint>
                    </ComposerActions>
                  </Composer>
                )}
              </DetailFooter>
              </DetailScroll>
            </>
          )}
        </Panel>

        {/* 우측 맥락 패널 접기 — 공통 FloatingPanelToggle(뷰포트 오른쪽 변 플로팅). 데스크탑·태블릿 컬럼용
            (좁은 폭 오버레이는 아래 ctxNarrow 분기가 담당 — 둘은 상호배타). (⌘/ · Ctrl+\) */}
        {ctxAvailable && !ctxNarrow && (
          <FloatingPanelToggle
            side="right"
            open={!rightCollapsed}
            onToggle={toggleRightCollapsed}
            offsetOpen={`${rightWidth}px`}
            ariaLabel={`${(rightCollapsed ? t('context.expand', { defaultValue: '맥락 패널 펼치기' }) : t('context.collapse', { defaultValue: '맥락 패널 접기' })) as string} (⌘/)`}
          />
        )}
        {/* 작업대 — 데스크탑은 우측 컬럼, 태블릿·폰은 오버레이 드로어 (Q Task 와 같은 패턴) */}
        {ctxAvailable && ctxNarrow && ctxOverlayOpen && (
          <CtxBackdrop onClick={() => setCtxOverlayOpen(false)} />
        )}
        {ctxAvailable && ctxNarrow && (
          <FloatingPanelToggle
            open={ctxOverlayOpen}
            onToggle={() => setCtxOverlayOpen((v) => !v)}
            ariaLabel={t('context.panelTitle', { defaultValue: '맥락' }) as string}
          />
        )}
        {ctxAvailable && ((!ctxNarrow && !rightCollapsed) || (ctxNarrow && ctxOverlayOpen)) && (
          <Panel $width={rightWidth} $last $relative $overlay={ctxNarrow}>
            {!ctxNarrow && <CtxResizeHandle onMouseDown={startRightResize} />}
            <PanelHeader>
              <PanelMetaTitle>{t('context.panelTitle', { defaultValue: '맥락' }) as string}</PanelMetaTitle>
              <PanelCueToggle surface="qmail" />
            </PanelHeader>
            <MailContextPanel businessId={businessId} thread={detail} members={members} myUserId={myUserId} onLinked={() => loadDetail(detail.id)}
              counterpartEmail={peerEmail} onOpenThread={(id) => setActive(id)} onViewAddress={addressActions.onViewMail} onAddClient={() => addressActions.onSaveClient(peerEmail || '', null)} />
          </Panel>
        )}
      {clientAdd.node}

    </PanelGridLayout>
  );
};

export default MailPage;








// 리스트 행의 스팸 버튼 — 파괴적이지 않지만 되돌릴 수 있음을 알리는 톤(회색 → hover 시 danger)
