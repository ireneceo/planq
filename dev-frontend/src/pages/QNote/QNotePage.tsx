import { useDetailOpenSignal } from '../../hooks/useDetailOpenSignal';
import React, { useState, useMemo, useEffect, useRef, useCallback, Suspense } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import HelpDot from '../../components/Common/HelpDot';
import { type VLevel } from '../../components/Common/VisibilityBadge';
import VisibilityChip from '../../components/Common/VisibilityChip';
import VisibilityChangeModal from '../../components/Common/VisibilityChangeModal';
import { PanelGridLayout, CollapsibleSidebar, SidebarBackdrop, Panel } from '../../components/Layout/PanelLayout';
import QNoteShareModal from '../../components/QNote/QNoteShareModal';
import SummaryDocSaveModal from './SummaryDocSaveModal';
import { purchaseCopyKeys } from '../../utils/purchase';
import TaskCandidateCard, { type CandidateData } from '../../components/Common/TaskCandidateCard';
import { useNoteTaskExtraction } from '../../hooks/useNoteTaskExtraction';
import styled from 'styled-components';
import { listRowTitleCss } from '../../theme/tokens';
import StartMeetingModal from './StartMeetingModal';
import QuotaBar, { type QuotaLeft } from './QuotaBar';
import TranslationSameLangBar from './TranslationSameLangBar';
import TranslationGapBar, { TranslationFailedMark } from './TranslationGapBar';
import AudioUploadModal from './AudioUploadModal';
import SaveToSaleModal from './SaveToSaleModal';
// 업무 추출 — 서버·서비스는 2026-06-05 부터 있었는데 부르는 화면이 없었다(운영 #382)
import CueTaskBar from '../../components/QTask/CueTaskBar';
import AiAssistButton from '../../components/Common/AiAssistButton';
// 새 노트 메뉴·＋ 버튼은 Q sale 과 **같은 한 벌**이다 — 여기서 다시 그리지 않는다
import { NewNoteMenu, NewSessionWrap, NewSessionBtn, resolveVoiceKind, type NewNoteKind } from '../../components/QNote/newNoteMenu';
import { usePopoverAnchor } from '../../components/Common/popoverAnchor';
import FloatingMenu from '../../components/Common/FloatingMenu';
import { getDefaultLanguageFromBrowser } from '../../constants/languages';
import type { StartConfig } from './StartMeetingModal';
import { getLanguageByCode } from '../../constants/languages';
import { useAuth, apiFetch } from '../../contexts/AuthContext';
import { useReallyVisible } from '../../contexts/TabActiveContext';
import { useRecordingLeaveGuard } from './useRecordingLeaveGuard';
import { useTabTitle } from '../../hooks/useTabTitle';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import {
  applySessionPatch,
  listSessions,
  getSession,
  createSession,
  updateSession,
  deleteSession,
  uploadDocument,
  linkWorkspaceFileToSession,
  addUrl,
  reassignUtteranceSpeaker,
  matchSpeaker,
  getSpeakerCandidates,
  getCachedAnswer,
  resetQuestionEdit,
  findAnswer,
  translateAnswer, type RetranslatedRow,
  createPriorityQA,
  uploadPriorityQACSV,
  listQAPairs,
  changeSessionVisibility,
  generateSessionSummary,
} from '../../services/qnote';
import type { QNoteSession, QNoteUtterance, QNoteSpeaker, SpeakerCandidate } from '../../services/qnote';
import { startRecorder, stopRecorder, getRecorderState, reloadRecorderSettings, isRecorderLive, recallLockToken } from '../../services/qnoteRecorder';
import { useRecorderBinding, recorderStopText, shouldShowPhoneTip } from './useRecorderBinding';
import RecorderLockBar from './RecorderLockBar';
import type { LiveEvent } from '../../services/qnoteLive';
import { mapApiError } from '../../utils/apiError';
import {
  MicIcon,
  StopIcon,
  PlusIcon,
  SettingsIcon,
  PowerIcon,
  UserIcon,
} from '../../components/Common/Icons';
import SharedEmptyState from '../../components/Common/EmptyState';
import DetailFallback from '../../components/Common/DetailFallback';
import { isOtherWorkspace } from '../../utils/workspaceMatch';
import { canSaveToSale, myRoleOf, QNOTE_MY_ROLES, type QNoteMyRole } from '../../utils/qnotePurpose';
import { QuestionInterpLine, displayQuestion, interpFromDetail, type QuestionInterp } from './questionInterpret';
import HighlightText from '../../components/Common/HighlightText';
import SearchBoxCommon from '../../components/Common/SearchBox';
import { PhoneListSectionsMenu, usePhoneListSections } from '../../components/Common/ListSectionsMenu';
import { useListKeyboardNav } from '../../hooks/useListKeyboardNav';
import { deriveMemoPreview } from '../../utils/qnoteBody';
import SessionTaxonomyBar from '../../components/QNote/SessionTaxonomyBar';
import SessionLinkBar from './SessionLinkBar';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { usePanelStack } from '../../hooks/usePanelStack';
// MemoView (PostEditor 풀모드 + 헤더) — 메모 신규/편집 시점에만 chunk fetch (vendor-tiptap lazy).
const MemoView = lazyRetry(() => import('./MemoView'));
// NewNoteModal — Q docs PostAiModal manual mode 패턴 동일 (탭 메모/음성 + 옵션). 사이클 N+17 hotfix.
import NewNoteModal, { type NewNoteKind as ModalNoteKind } from './NewNoteModal';
import FloatingPanelToggle from '../../components/Common/FloatingPanelToggle';
import PanelResizeHandle, { usePanelWidth } from '../../components/Layout/PanelResizeHandle';
// ★ 2026-09-18 — 프로젝트 탭 안에서는 **문서·파일·지식 탭과 같은 껍데기**로 그린다
//   (Irene: *"프로젝트 > 문서와 같은 스타일의 디자인으로 하라고 전에 요청했는데 왜 안한거야."*
//    · *"디자인 스타일이 다르다고 프로젝트 탭들은."*). 베끼지 않고 공용을 가져다 쓴다.
import SearchBox from '../../components/Common/SearchBox';
import { ProjBrowse, Toolbar as AtToolbar, ToolbarRight as AtToolbarRight, Grid as AtGrid,
  Card as AtCard, CardName as AtCardName, CardMeta as AtCardMeta } from '../../components/Docs/assetTabLayout';
import { PanelBackButton, PanelHeaderBar, DetailMetaBar } from '../../components/Layout/PanelHeader';
import { isEnterAction } from '../../utils/imeKey';
import { createInterimStore, LiveTypingLine, type InterimStore } from './liveInterim';
import NoteAskDock from './NoteAskDock';
import { withTimeout, isTimeoutError, MANUAL_TRANSLATE_TIMEOUT_MS, MANUAL_FIND_TIMEOUT_MS } from './manualQuestionTimeout';
import { formatDayTime } from '../../utils/dateFormat';
import { orderProjectsForMe } from '../../utils/projectOrder';
import { useLiveReload } from '../../hooks/useLiveReload';
import NoteAiRequest from '../../components/QNote/NoteAiRequest';
import PrepPanel from './PrepPanel';
import PrepReview from './PrepReview';
import PrepLiveLayout, { usePrepOpen, PrepModeNotice } from './PrepLiveLayout';
import { usePrepNotes } from './usePrepNotes';
import { findMyEventNote } from '../../services/qnotePrep';
import NoteExportMenu from '../../components/QNote/NoteExportMenu';
import OpenNoteWindowButton from '../../components/QNote/OpenNoteWindowButton';
import { goMainOr } from '../../components/Common/PopoutBridge';
import { noteExportLabels, noteDate, type NoteExportInput } from '../../utils/qnoteExportDoc';
import { lazyRetry } from '../../utils/lazyWithRetry';
import { SummaryPoints, SummaryFull } from '../../components/QNote/summaryView';

const QNOTE_EVENTS = ['qnote:changed'] as const;

/**
 * Q Note 페이지
 *
 * 색상 원칙:
 *   - Primary 딥틸: #14B8A6 #0D9488 #115E59 #F0FDFA #CCFBF1 #99F6E4
 *   - Point 코랄/로즈: #F43F5E #E11D48 #FFF1F2 #FFE4E6 #FECDD3 #9F1239
 *   - Neutral: #FFFFFF #F8FAFC #F1F5F9 #E2E8F0 #CBD5E1 #94A3B8 #64748B #475569 #0F172A
 *
 * 회의 상태 머신:
 *   empty → prepared → recording ⇄ paused → (회의 종료) → review
 *
 * 발화 블록 모델:
 *   일반 발화 → flat transcript 블록 (보더/배경 없음)
 *   질문      → 카드 (코랄 보더 + 수평 레이아웃 + 우측 답변 찾기)
 *
 * 커밋 규칙 (speech_final 기반):
 *   백엔드(live.py)가 Deepgram `speech_final=true` 이벤트에 대해서만 DB insert + `finalized`
 *   이벤트 발행. 그 전 `is_final=true && !speech_final` 은 interim 으로 취급.
 *   프론트는 `finalized` 를 받는 즉시 새 블록으로 승격 — 한 문장이 여러 카드로 쪼개지는
 *   "버벅거림" 을 원천 차단.
 *   2초 이내 같은 화자의 연속 finalized 는 직전 블록과 merge.
 *   질문 감지는 텍스트 끝 `?` 로 낙관 판정, enrichment 도착 후 백엔드 판정으로 덮어씀.
 */

/**
 * 녹음 설정이 아는 모드는 microphone / web_conference 둘뿐이다.
 * text(메모)·upload(녹음 파일)는 **녹음을 하지 않는** 노트라 그 설정값이 쓰이지 않는다 —
 * 타입을 넓히는 대신 여기서 한 번 환산한다(환산이 여러 곳에 흩어지면 반드시 갈라진다).
 */
function toRecordingCaptureMode(m: string | null | undefined): 'microphone' | 'web_conference' {
  return m === 'web_conference' ? 'web_conference' : 'microphone';
}

type Phase = 'empty' | 'prepared' | 'recording' | 'paused' | 'review';
type BlockKind = 'speech' | 'question';

interface BlockSegment {
  utteranceId: number;
  original: string;
  translation: string | null;
  start: number | null;
  end: number | null;
  detectedLanguage?: string | null;
  outOfScope?: boolean;
  /** 번역·정제가 실패했다. 조용히 비어 있는 것과 구별해 사용자에게 표시한다. */
  translationFailed?: boolean;
  /** 말하는 중 임시 번역을 이어 보여 주는 중 — enrichment 번역이 오면 덮인다(저장 안 됨) */
  translationProvisional?: boolean;
}

interface TranscriptBlock {
  id: string;
  kind: BlockKind;
  speakerRowId: number | null;
  speakerLabel: string;
  timestamp: string;
  segments: BlockSegment[];
  firstStart: number | null;
  lastEnd: number | null;
  lastDgSpeakerId: number | null;
  isManual?: boolean;  // 사용자가 직접 입력한 질문 블록 (hint 뱃지 표시용)
}

interface PendingBuffer {
  segments: BlockSegment[];
  firstStart: number | null;
  lastEnd: number | null;
  dgSpeakerId: number | null;
  speakerRowId: number | null;
  speakerLabel: string;
}

// ─── 질문 판정 (낙관적, 백엔드 enrichment 가 덮어씀) ───

function formatTime(sec: number | string | null | undefined): string {
  if (sec == null) return '';
  if (typeof sec === 'number') {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return '';
}

interface SpeakerLabelContext {
  speakers: QNoteSpeaker[];
  participants?: { name: string; role?: string | null }[] | null;
  labels: { self: string; other: string; numbered: (n: number) => string; otherNumbered: (n: number) => string };
}

// 화상회의 상대 채널의 화자 키 시작값 — q-note routers/live.py MC_REMOTE_BASE 와 같은 값이다(바꾸면 같이).
const MC_REMOTE_BASE = 100;

/** 화상회의에서 상대가 둘 이상 갈렸을 때만 «상대 1·2» — 하나뿐이면 그냥 «상대». 순서는 처음 말한 순서(행 id). */
function remoteOrdinal(speakers: QNoteSpeaker[], rowId: number): number | null {
  const remotes = speakers
    .filter((s) => !s.is_self && !s.participant_name && (s.deepgram_speaker_id ?? -1) >= MC_REMOTE_BASE)
    .sort((a, b) => a.id - b.id);
  if (remotes.length < 2) return null;
  const i = remotes.findIndex((s) => s.id === rowId);
  return i >= 0 ? i + 1 : null;
}

function speakerLabelFor(
  speakerRowId: number | null,
  dgSpeakerId: number | null,
  ctx: SpeakerLabelContext,
): string {
  const { speakers, participants, labels } = ctx;
  const pCount = participants?.length ?? 0;
  if (speakerRowId != null) {
    const match = speakers.find((s) => s.id === speakerRowId);
    if (match) {
      if (match.is_self) return labels.self;
      if (match.participant_name) return match.participant_name;
      // 참여자 1명만 등록 → 그 이름으로.
      // 그 외(미등록 or 다수 등록)는 그냥 "상대/화자" — Deepgram 화자 ID 신뢰도 낮아 번호 안 붙임.
      if (pCount === 1 && participants![0].name) return participants![0].name;
      // 화상회의 상대 채널은 탭 소리라 깨끗해 화자 번호를 믿을 수 있다 — 여럿이면 번호를 붙인다(대면 마이크는 종전대로)
      if ((match.deepgram_speaker_id ?? -1) >= MC_REMOTE_BASE) {
        const n = remoteOrdinal(speakers, match.id);
        if (n != null) return labels.otherNumbered(n);
      }
      return labels.other;
    }
  }
  if (dgSpeakerId != null) {
    if (pCount === 1 && participants![0].name) return participants![0].name;
    return labels.other;
  }
  return labels.other;
}

function joinText(segments: BlockSegment[]): string {
  return segments.map((s) => s.original).join(' ').replace(/\s+/g, ' ').trim();
}

function joinTranslation(segments: BlockSegment[]): { text: string; hasAny: boolean; allTranslated: boolean; failed: boolean } {
  const translated = segments.filter((s) => s.translation != null && s.translation !== '');
  const text = translated.map((s) => s.translation).join(' ').replace(/\s+/g, ' ').trim();
  return {
    text,
    hasAny: translated.length > 0,
    // ★ "아직 안 온 것" 과 "실패한 것" 은 다른 상태다. 실패를 안 알리면 영영 기다리게 된다.
    failed: segments.some((s) => s.translationFailed),
    allTranslated: translated.length === segments.length,
  };
}

// ★ 2026-09-13 (Irene: *"프로젝트 > 노트 탭은 문서 랑 완전히 똑같이 해서 Q note 기능 그대로 구현해."*)
//
//   문서 탭이 `<PostsPage scope={{type:'project',…}} />` 인 것과 **같은 방식**이다.
//   목록만 보여 주고 내용은 다른 탭에서 여는 식으로 베껴 두면, 프로젝트 안에서는 회의록을
//   만들지도 고치지도 못한다 — 같은 기능이 자리마다 다른 것을 사용자는 고장으로 읽는다.
//
//   embedded(project) 모드에서 달라지는 것은 **네 가지뿐**이다:
//     ① 세션 선택이 URL 이 아니라 내부 state 다 (프로젝트 탭은 자기 주소를 갖지 않는다)
//     ② 목록이 그 프로젝트로 걸린다 — `listSessions(..., { projectId })`.
//        범위 판정은 q-note 가 한다: 내 세션 + L3 + (내 프로젝트의) L2. **남의 개인 노트는 안 온다.**
//     ③ 새로 만드는 노트에 그 프로젝트가 미리 붙는다
//     ④ 탭 제목을 건드리지 않는다 (그 탭은 프로젝트 탭이다)
//   그 외 녹음·요약·업무추출·공유는 **같은 코드**가 그대로 돈다.
export interface QNotePageProps {
  scope?: { type: 'project'; businessId: number; projectId: number };
  /** embedded 모드에서 녹음이 도는 동안 부모(프로젝트 상세)가 이 탭을 언마운트하지 않게 알린다. */
  onRecordingChange?: (recording: boolean) => void;
  /** embedded — 노트·메모 상세가 열려 있는가(프로젝트 머리 접기, useDetailOpenSignal · 2026-12-21) */ onDetailOpenChange?: (open: boolean) => void;
  /** 노트 새 창(/note-popout/:id, NoteWindowPage) — 노트 이동은 창 안 상태로, 다른 화면은 본 창에 부탁한다 (2026-12-11) */
  windowMode?: boolean;
}

const QNotePage = ({ scope, onRecordingChange, onDetailOpenChange, windowMode = false }: QNotePageProps = {}) => {
  // 9b — 숨은 앱탭(멀티탭 비활성)·브라우저 백그라운드에선 준비상태/락 폴링을 멈춘다(불필요한 백엔드 부하 차단).
  //   녹음 heartbeat 는 별개로 항상 유지(백그라운드 녹음 지속). 단일탭에선 항상 true → 무회귀.
  const reallyVisible = useReallyVisible();
  const { t } = useTranslation('qnote');
  const { t: tErr } = useTranslation('errors');
  const { user } = useAuth();
  const { formatDate: fmtWsDate } = useTimeFormat();
  const embedded = scope?.type === 'project';
  const embedProjectId = scope?.type === 'project' ? scope.projectId : null;
  const businessId = (scope?.businessId ?? user?.business_id) ?? null;

  const speakerLabels = useMemo(() => ({
    self: t('page.speaker.self'),
    other: t('page.speaker.other'),
    numbered: (n: number) => t('page.speaker.numbered', { n }),
    otherNumbered: (n: number) => t('page.speaker.otherNumbered', { n, defaultValue: '상대 {{n}}' }),
  }), [t]);

  const { sessionId: routeSessionId } = useParams<{ sessionId?: string }>();
  const navigate = useNavigate();
  // 프로젝트 탭에는 자기 주소가 없다 — 선택은 내부 state 로 간다.
  //   새 창(windowMode)도 같은 길 — 창 주소 /note-popout/:id 는 처음 고른 노트이고, 옮기면 주소만 조용히 맞춘다.
  const [embedSessionId, setEmbedSessionId] = useState<string | undefined>(windowMode ? routeSessionId : undefined);
  const urlSessionId = embedded || windowMode ? embedSessionId : routeSessionId;
  // Q Note 안에서의 이동 한 곳. embedded 면 주소를 바꾸지 않고 선택만 바꾼다.
  //   ★ `/notes` 밖으로 나가는 이동(`/docs` 등)은 그대로 navigate 를 쓴다 — 그건 진짜 이동이다.
  const goNote = useCallback((path: string, opts?: { replace?: boolean }) => {
    if (embedded || windowMode) {
      const m = /^\/notes\/(\d+)/.exec(path);
      setEmbedSessionId(m ? m[1] : undefined);
      if (windowMode && m) { try { window.history.replaceState(window.history.state, '', `/note-popout/${m[1]}`); } catch { /* noop */ } }
      return;
    }
    navigate(path, opts);
  }, [embedded, windowMode, navigate]);

  // ── Refresh 성능 계측기 (일회성 진단용) ──
  // 브라우저 DevTools Console 에 [QNOTE-TIMING] 로 찍어 어디가 느린지 사용자가 공유 가능하게.
  useEffect(() => {
    const t0 = performance.now();
    const mark = (label: string) => {
      const ms = Math.round(performance.now() - t0);
      // eslint-disable-next-line no-console
      console.log(`[QNOTE-TIMING] ${ms}ms  ${label}`);
    };
    mark('QNotePage mounted');
    const onLoad = () => mark('window.load fired');
    if (document.readyState === 'complete') mark('already complete');
    else window.addEventListener('load', onLoad, { once: true });
    return () => { window.removeEventListener('load', onLoad); };
  }, []);

  const [showStartModal, setShowStartModal] = useState(false);
  // 새 회의의 녹음 방식 — + 메뉴(온라인 회의 / 대면 회의)에서 정해져 설정 창으로 간다.
  const [startCaptureMode, setStartCaptureMode] = useState<'web_conference' | 'microphone'>('web_conference');
  const openNewMeeting = (kind: NewNoteKind) => {
    const k = resolveVoiceKind(kind);
    setStartCaptureMode(k === 'voice_offline' ? 'microphone' : 'web_conference');
    setShowStartModal(true);
  };
  const [editingSession, setEditingSession] = useState<boolean>(false);
  const [phase, setPhase] = useState<Phase>('empty');
  const [sessions, setSessions] = useState<QNoteSession[]>([]);
  // 목록 페이지 — 옛: 첫 20건 고정이라 21번째부터는 찾을 길이 없었다(0-J). 서버 page·limit 그대로 쓴다.
  const SESSION_PAGE = 50;
  const [sessionPage, setSessionPage] = useState(1);
  const [sessionsHasMore, setSessionsHasMore] = useState(false);
  const [sessionsLoadingMore, setSessionsLoadingMore] = useState(false);
  const [sessionDeleteConfirmId, setSessionDeleteConfirmId] = useState<number | null>(null);
  const [sessionDeleting, setSessionDeleting] = useState(false);
  // 사이클 N+17 — text 메모 신규 작성 (페이지 안에서 빈 메모 → 우측 panel 에서 PostEditor 풀모드 편집)
  const [composingMemo, setComposingMemo] = useState(false);
  // 신규 작성 시 prefill 옵션 (NewNoteModal 에서 선택한 project/client)
  // 프로젝트 탭에서 만든 노트는 **그 프로젝트로 붙는다** — 사용자가 또 고르게 하지 않는다.
  const [composingPrefill, setComposingPrefill] = useState<{ project_id: number | null; client_id: number | null }>(
    { project_id: embedProjectId, client_id: null });
  // `/notes?prefill=<평문>` — 음성 캡처(VoiceCaptureSheet)·PWA 공유가 넘긴 본문.
  //   라우트만 맞춰 놓고 이 소비가 없으면 페이지는 뜨는데 받아쓴 텍스트는 그대로 버려진다.
  const [composingText, setComposingText] = useState<string | null>(null);
  // 사이클 N+17 hotfix — + 클릭 시 NewNoteModal 열림 (Q docs PostAiModal manual mode 패턴 통일)
  const [newNoteModalOpen, setNewNoteModalOpen] = useState(false);
  // ?prefill= 소비 — 마운트 시 한 번만. 신규 메모 작성 모드로 열고 URL 에서 파라미터를 걷는다
  //   (남겨두면 새로고침·뒤로가기마다 같은 텍스트로 빈 메모가 또 열린다).
  const [searchParams, setSearchParams] = useSearchParams();
  const prefillAppliedRef = useRef(false);
  useEffect(() => {
    if (prefillAppliedRef.current) return;
    const raw = searchParams.get('prefill');
    if (!raw) return;
    prefillAppliedRef.current = true;
    // VoiceCaptureSheet 은 encodeURIComponent 로 넣지만 useSearchParams 가 이미 디코드해 준다.
    const text = raw.trim();
    if (text) { setComposingText(text); setComposingMemo(true); setActiveSession(null); }
    const next = new URLSearchParams(searchParams); next.delete('prefill');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);
  // 사이클 N+22 — + 버튼 드롭다운 (메모 즉시 / 음성 모달) — Irene 요청
  // ★ 좌표·바깥클릭·Esc·포커스는 공용 usePopoverAnchor 한 벌 — 메뉴는 body 로 포털된다.
  //   절대위치였을 때 조상이 자르는 자리(Q sale 머리줄)에서 메뉴가 통째로 안 보였다.
  const noteAnchor = usePopoverAnchor();
  const newNoteDropdownOpen = noteAnchor.open;
  const setNewNoteDropdownOpen = noteAnchor.setOpen;
  // 노트 → Q sale 상담 기록으로 저장 (Irene 2026-09-18). 상담은 고객 축의 기록이다 — CLAUDE.md.
  const [saveToSaleOpen, setSaveToSaleOpen] = useState(false);
  const [audioUploadOpen, setAudioUploadOpen] = useState(false);   // #383 녹음 파일 업로드
  const handleSessionDelete = async (sessionId: number) => {
    if (sessionDeleting) return;
    setSessionDeleting(true);
    try {
      // 녹음 중인 세션을 지우는 경우 — 삭제 전에 먼저 마이크를 끄고 락을 반납한다.
      // 안 그러면 세션은 사라졌는데 녹음은 계속 도는 "정지 버튼 없는 좀비"가 되고,
      // 언마운트 cleanup 도 activeSession 이 null 이라 락을 영영 반납하지 못한다.
      if (getRecorderState()?.sessionId === sessionId) stopRecordingForNavigation();
      await deleteSession(sessionId);
      setSessions(prev => prev.filter(s => s.id !== sessionId));
      if (activeSession?.id === sessionId) { setActiveSession(null); setPhase('empty'); }
      setSessionDeleteConfirmId(null);
    } catch (e) {
      console.error('[QNotePage] delete session error:', e);
    } finally { setSessionDeleting(false); }
  };
  const [sessionQuery, setSessionQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');  // 운영 #54
  // 폰 목록 위 «보일 칸 고르기» — 검색·분류 칩을 각각 가린다(Irene 2026-11-18 «다른 곳에도 모바일에 있으면 좋은 거», 공용 ListSectionsMenu).
  const listSec = usePhoneListSections<'search' | 'category'>('planq:qnote:listSections', { search: true, category: true });
  const showSearch = listSec.shown('search');
  const showCategory = listSec.shown('category');
  const [activeSession, setActiveSession] = useState<QNoteSession | null>(null);
  // 다른 워크스페이스 노트를 /notes/:id 로 열었을 때 그 워크스페이스 — 내용 대신 전환 안내(WORKSPACE_SCOPE_DESIGN Q6)
  const [otherWsBizId, setOtherWsBizId] = useState<number | null>(null);
  // 탭 이름 = 열려 있는 회의 제목
  // 프로젝트 탭 안에서는 탭 이름이 **프로젝트의 것**이다 — 노트 제목으로 덮지 않는다.
  //   ★ 제목을 undefined 로 넘기는 것으로는 안 된다 — 그러면 빈 문자열을 써서 주인의 제목을
  //     지운다(2026-08-28 PostsPage 임베드가 프로젝트명을 지웠던 것과 같은 사고).
  //     훅에 있는 `enabled` 로 **아예 끈다**.
  useTabTitle(activeSession?.title, !embedded);
  // 새 창은 탭이 없다 — 창 제목에 노트 제목(작업 표시줄에서 어느 노트 창인지 보이게)
  useEffect(() => { if (windowMode) document.title = activeSession?.title ? `${activeSession.title} · Q note` : 'Q note'; }, [windowMode, activeSession?.title]);
  // ★ 2·3단 레이아웃 단일 계약 (hooks/usePanelStack). 페이지마다 각자 만든 모바일 규칙을
  //   여기로 모은다 — 구현이 다르면 동작도 달라진다("어떤 화면은 뒤로가기가 안 된다").
  //   Q Note 는 목록 + 상세(세션) 2단이고 보조 패널은 없다.
  const panel = usePanelStack(!!urlSessionId, false, () => goNote('/notes'));
  // 탭 안(embedded)에서는 목록과 상세가 **같은 칸**을 번갈아 쓴다 — 넓은 화면에서도 뒤로가 필요하다.
  //   전면 /notes 는 목록이 옆에 계속 있으므로 종전대로 좁은 화면에서만 나온다.
  const showBack = panel.canGoBack || (embedded && !!urlSessionId);
  // 사이클 N+14 — visibility 변경 모달 + 에러 표시
  const [visibilityModalOpen, setVisibilityModalOpen] = useState(false);
  // ★ 공개 범위 모달에 넘길 프로젝트 목록 (Irene 2026-09-03: "특정 프로젝트 검색 안되고 공개범위
  //   변경 기능이 제대로 작동 안해"). 여태 `projects={[]}` 로 **빈 배열이 하드코딩**돼 있어
  //   L2 를 고르려 해도 후보가 하나도 없었다. NewNoteModal 과 같은 엔드포인트를 쓴다.
  const [visProjects, setVisProjects] = useState<Array<{ id: number; name: string }>>([]);
  const [docVisOpen, setDocVisOpen] = useState(false);  // 요약 → 문서 저장 창(공개 범위 고르기)
  useEffect(() => {
    if (!(visibilityModalOpen || docVisOpen) || !businessId) return;
    let alive = true;
    apiFetch(`/api/projects?business_id=${businessId}&limit=200`)
      .then((r) => r.json())
      .then((j) => { if (alive && j?.success) setVisProjects(orderProjectsForMe((j.data || []) as Array<{ id: number; name: string }>).map((p) => ({ id: p.id, name: p.name }))); })
      .catch(() => { /* 실패하면 목록이 빈 채로 — L2 는 못 고르지만 나머지 범위는 바꿀 수 있다 */ });
    return () => { alive = false; };
  }, [visibilityModalOpen, docVisOpen, businessId]);
  // 사이클 N+24 — review 모드 헤더 버튼 모달 state
  // N+88 — 인라인 영속 요약 (review 상시 표시). 생성/재요약 시 activeSession.summary_* 갱신.
  const [summarizing, setSummarizing] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [reSummarizeOpen, setReSummarizeOpen] = useState(false);
  // ★ 2026-08-25 (Irene: "모든 곳에서 요약생성한 거 접었다 폈다할 수 있어야지")
  //   긴 요약이 원문을 밀어낸다. 접힘 여부는 기기에 기억한다(매번 다시 접지 않게).
  // 업무 추출 밴드 접기 — 요약과 같은 규칙(사람이 접으면 기억한다).
  const [tasksCollapsed, setTasksCollapsed] = useState<boolean>(() => {
    try { return localStorage.getItem('qnote_tasks_collapsed') === '1'; } catch { return false; }
  });
  const toggleTasksCollapsed = useCallback(() => {
    setTasksCollapsed((v) => {
      const next = !v;
      try { localStorage.setItem('qnote_tasks_collapsed', next ? '1' : '0'); } catch { /* quota */ }
      return next;
    });
  }, []);
  const [summaryCollapsed, setSummaryCollapsed] = useState<boolean>(() => {
    try { return localStorage.getItem('qnote_summary_collapsed') === '1'; } catch { return false; }
  });
  const toggleSummary = useCallback(() => {
    setSummaryCollapsed((v) => {
      const next = !v;
      try { localStorage.setItem('qnote_summary_collapsed', next ? '1' : '0'); } catch { /* quota */ }
      return next;
    });
  }, []);
  const [reSummarizeInput, setReSummarizeInput] = useState('');
  const [docSaved, setDocSaved] = useState(false);
  // 2026-11-20 — 문서 저장 창을 요약/AI 추가 요청 결과가 같이 쓴다. AI 결과 저장 여부는 «어느 노트의 어느 결과» 로 기억한다.
  const [docVisMode, setDocVisMode] = useState<'summary' | 'ai'>('summary');
  const [aiDocSavedKey, setAiDocSavedKey] = useState<string | null>(null);
  const [questionsModal, setQuestionsModal] = useState(false);
  const [settingsViewOpen, setSettingsViewOpen] = useState(false);
  // 녹음 중 [상담 저장] — 먼저 «종료하고 저장할까요?» 를 묻는다(종료는 되돌릴 수 없다)
  const [confirmEndSave, setConfirmEndSave] = useState(false);
  // 사이클 N+25 — 공유 모달 (visibility + share_token 통합)
  const [shareModalOpen, setShareModalOpen] = useState(false);
  // N+42 — 정리하기 분기 모달 (4 액션: 업무/지식/문서/공유)
  const [visibilityError, setVisibilityError] = useState<string | null>(null);
  // 운영 #283 — 모바일 master-detail. 여태 좁은 화면이면 **선택 여부와 무관하게 무조건 접어서**
  //   Q Note 에 들어가면 세션 리스트가 아예 안 보였다("큐노트 모바일로 가면 리스트가 안 나와").
  //   Q Mail 이 같은 문제를 이미 풀어놨다(#204, MailPage.tsx:495-499) — 선택이 없으면 리스트부터 보인다.
  //   ★ Q Note 의 선택은 쿼리스트링이 아니라 **path param**(`/notes/:sessionId`) 이다.
  //   ★ breakpoint 도 900 이 아니라 1024 — CollapsibleSidebar 의 오버레이 전환점과 맞춘다
  //     (900 이면 900~1024 구간에서 판정이 어긋난다).
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    if (window.innerWidth > 1024) return false;   // 데스크탑은 항상 펼침
    return !!urlSessionId;                        // 좁은 화면: 세션을 지목해 들어온 경우만 접음
  });
  // 좌측 리스트 폭 — 드래그로 조절 (다른 화면과 같은 방식, localStorage 저장)
  const { width: listWidth, startResize: startListResize } = usePanelWidth('qnote_list_width', 300, 'left');
  const [viewportNarrow, setViewportNarrow] = useState<boolean>(() => {
    // 1024px — PanelGridLayout/CollapsibleSidebar 의 오버레이 드로어 전환 breakpoint 와 일치.
    // (옛 900px 은 CSS 1024px 와 어긋나 900~1024 구간에서 사이드바가 백드롭 없이 본문 위 겹침)
    if (typeof window !== 'undefined') return window.innerWidth <= 1024;
    return false;
  });

  // #283 — 폭 변화 핸들러가 선택 상태를 봐야 한다. 값이 effect 클로저에 갇히면 안 되므로 ref 경유.
  const urlSessionIdRef = useRef(urlSessionId);
  urlSessionIdRef.current = urlSessionId;
  useEffect(() => {
    const mql = window.matchMedia('(max-width: 1024px)');
    const handler = (e: MediaQueryListEvent | MediaQueryList) => {
      const narrow = 'matches' in e ? e.matches : false;
      setViewportNarrow(narrow);
      // 좁아지면 **무조건 접지 않는다** — 세션을 고른 상태에서만 접어 본문을 보여준다(#283).
      setSidebarCollapsed(narrow ? !!urlSessionIdRef.current : false);
    };
    if (mql.addEventListener) mql.addEventListener('change', handler as (e: MediaQueryListEvent) => void);
    else mql.addListener(handler as (e: MediaQueryListEvent) => void);
    return () => {
      if (mql.removeEventListener) mql.removeEventListener('change', handler as (e: MediaQueryListEvent) => void);
      else mql.removeListener(handler as (e: MediaQueryListEvent) => void);
    };
  }, []);

  // #283 — 좁은 화면의 master-detail 전환: 세션 선택 → 본문(리스트 접기) / 선택 해제 → 리스트 복귀.
  //   Q Mail 의 setActive/clearSelection(#204) 과 같은 규칙. 데스크탑은 두 패널이 나란히라 건드리지 않는다.
  //   ★ 녹음 중에는 자동 전개를 보류한다 — 녹음 화면 위로 리스트가 덮이면 안 된다.
  useEffect(() => {
    if (!viewportNarrow) return;
    if (!urlSessionId && phase === 'recording') return;
    setSidebarCollapsed(!!urlSessionId);
  }, [urlSessionId, viewportNarrow, phase]);

  // ── 준비 상태 (phase='prepared' 일 때 폴링) ──
  type Readiness = {
    docsIndexed: number;
    docsTotal: number;
    docsFailed: number;
    pqTotal: number;
    pqEmbedded: number;
    keywordsCount: number;
    allReady: boolean;
  };
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  // 준비 패널 수동 expand 여부 (allReady=true 면 기본 collapsed, 사용자가 확장하면 열림)
  const [readinessExpanded, setReadinessExpanded] = useState(false);

  // 준비 상태 폴링 — prepared / paused 에서만, "모두 준비 완료" 되면 자동 중단.
  // 핵심 최적화: getSession 중복 호출 제거. 이미 activeSession 에 문서/키워드가 있음.
  // 오직 qa-pairs (has_embedding 갱신) + documents (status 변화) 만 필요 → 두 개만 폴링.
  // documents 는 인덱싱 중일 때만 바뀌므로 activeSession 상태로 초기값 잡고, 변경 감지 시만 getSession.
  const activeSessionId = activeSession?.id;
  useEffect(() => {
    if ((phase !== 'prepared' && phase !== 'paused') || !activeSessionId) {
      setReadiness(null);
      return;
    }
    if (!reallyVisible) return;  // 숨은 탭 — 폴링 정지(다시 활성되면 effect 재실행)
    let cancelled = false;
    let stopped = false;
    let timer: number | undefined;

    const fetchReadiness = async () => {
      if (stopped || cancelled) return;
      try {
        // activeSession 의 docs 가 전부 indexed 면 priority 만 확인 (getSession 생략 가능)
        const currentDocs = activeSessionRef.current?.documents || [];
        const docsAllDone = currentDocs.every(
          (d) => d.status === 'indexed' || d.status === 'failed'
        );
        // 인덱싱 중이면 getSession 도 함께, 아니면 qa-pairs 만.
        const [detail, pqsResult] = await Promise.all([
          docsAllDone ? Promise.resolve(null) : getSession(activeSessionId),
          listQAPairs(activeSessionId, 'priority').catch(() => [] as Array<{ has_embedding?: boolean }>),
        ]);
        if (cancelled) return;
        const pqs = pqsResult || [];
        const docs = detail?.documents || currentDocs;
        const docsIndexed = docs.filter((d) => d.status === 'indexed').length;
        const docsFailed = docs.filter((d) => d.status === 'failed').length;
        const pqTotal = pqs.length;
        const pqEmbedded = pqs.filter((p) => p.has_embedding).length;
        const keywordsCount = (detail?.keywords ?? activeSessionRef.current?.keywords ?? []).length;
        const allReady =
          docs.length === docsIndexed + docsFailed &&
          pqTotal === pqEmbedded;
        // equality 체크: 값이 달라질 때만 setState → 불필요한 re-render 제거
        setReadiness((prev) => {
          if (
            prev &&
            prev.docsIndexed === docsIndexed &&
            prev.docsTotal === docs.length &&
            prev.docsFailed === docsFailed &&
            prev.pqTotal === pqTotal &&
            prev.pqEmbedded === pqEmbedded &&
            prev.keywordsCount === keywordsCount &&
            prev.allReady === allReady
          ) {
            return prev;
          }
          return { docsIndexed, docsTotal: docs.length, docsFailed, pqTotal, pqEmbedded, keywordsCount, allReady };
        });
        if (allReady) {
          stopped = true;
          if (timer) window.clearInterval(timer);
        }
      } catch {
        /* ignore — 다음 폴링에서 재시도 */
      }
    };
    fetchReadiness();
    timer = window.setInterval(fetchReadiness, 5000);
    return () => {
      cancelled = true;
      stopped = true;
      if (timer) window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, activeSessionId, reallyVisible]);

  // 내 발화 처리 모드: 'skip' (기본 — 아예 블록 생성 안 함) | 'hide' (생성 후 숨김) | 'show' (다 보임)
  type SelfMode = 'skip' | 'hide' | 'show';
  const [selfMode, setSelfMode] = useState<SelfMode>(() => {
    try {
      const v = localStorage.getItem('qnote_self_mode');
      if (v === 'skip' || v === 'hide' || v === 'show') return v;
    } catch { /* ignore */ }
    return 'skip';
  });
  useEffect(() => {
    try { localStorage.setItem('qnote_self_mode', selfMode); } catch { /* ignore */ }
  }, [selfMode]);
  const selfModeRef = useRef<SelfMode>(selfMode);
  useEffect(() => { selfModeRef.current = selfMode; }, [selfMode]);
  const [pendingConfig, setPendingConfig] = useState<StartConfig | null>(null);

  const [blocks, setBlocks] = useState<TranscriptBlock[]>([]);
  const [pending, setPending] = useState<PendingBuffer | null>(null);

  // ── 수동 질문 입력 (사용자가 직접 질문 입력 → 답변 생성) ──
  // 제출 시점에 synthetic TranscriptBlock 을 `blocks` state 에 직접 push —
  // 그래야 이후 들어오는 live 이벤트가 자연스럽게 뒤에 붙어 시간 순서 보존.
  // 별도 manualQuestions state 금지. blocks 가 유일한 source of truth.
  // review 모드에서는 setBlocks 가 비어있으므로 reviewBlocks 뒤에 수동 블록만 표시.
  // 입력 글자는 ManualQuestionComposer 안에 있다(글자마다 이 화면 전체를 다시 그리지 않게 — 2026-12-08).
  const [manualSubmitting, setManualSubmitting] = useState(false);
  const manualSubmittingRef = useRef(false);
  const manualIdRef = useRef(-1);
  // 수동 질문 카드의 [다시 시도] — 시간 제한·오류로 멈춘 카드만 들어 있다(virtualId → 다시 찾기).
  const manualRetryRef = useRef<Record<number, () => void>>({});
  // 라이브 점진 표시 — 페이지 state 가 아니라 저장소(liveInterim.tsx). 그 줄만 구독해 다시 그린다.
  // - appendConfirmed: Deepgram 의 is_final=true && !speech_final 청크 누적 (확정된 mid-final)
  // - setVolatile: is_final=false 의 volatile partial (덮어쓰기)
  // 표시 = confirmed + ' ' + volatile. finalized/일시정지 시 clearInterim() 으로 비움.
  const interimStoreRef = useRef<InterimStore | null>(null);
  if (!interimStoreRef.current) interimStoreRef.current = createInterimStore();
  const interimStore = interimStoreRef.current;
  const clearInterim = useCallback(() => { interimStore.clear(); }, [interimStore]);
  const [liveError, setLiveError] = useState<string | null>(null);
  // AI 를 쓸 수 없어 번역이 멈춘 상태(잔액·한도) — 번역이 한 번 성공하면 풀린다
  const [quotaLeft, setQuotaLeft] = useState<QuotaLeft>(null);
  const [gapReason, setGapReason] = useState<'ai_unavailable' | null>(null);
  const [liveNotice, setLiveNotice] = useState<string | null>(null);
  // 녹음 중 바꾼 설정 중 «다시 시작해야 먹는 것»(받아쓰기 언어·어휘)이 있다 — 잠시 멈추고 [녹음 이어하기] 를 안내한다(2026-12-08).
  //   자동으로 바로 이어하지 않는다: 온라인 회의는 탭 공유 창이 사용자 클릭을 요구하고, 저장 뒤 비동기라 클릭 권한이 없다.
  const [settingsRestart, setSettingsRestart] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);

  // 회의 제목 인라인 수정 + 자동저장
  const handleTitleSave = useCallback(async (newTitle: string) => {
    const trimmed = newTitle.trim();
    setEditingTitle(false);
    const sess = activeSessionRef.current;
    if (!sess || !trimmed || trimmed === sess.title) return;
    try {
      await updateSession(sess.id, { title: trimmed });
      setActiveSession((prev) => prev ? { ...prev, title: trimmed } : prev);
      setSessions((prev) => prev.map((s) => s.id === sess.id ? { ...s, title: trimmed } : s));
    } catch {
      // 실패 시 무시 (원본 유지)
    }
  }, []);

  useEffect(() => {
    if (!liveNotice) return;
    const t = window.setTimeout(() => setLiveNotice(null), 5000);
    return () => window.clearTimeout(t);
  }, [liveNotice]);

  // 녹음(마이크·연결·잠금)은 화면 밖 엔진(services/qnoteRecorder)에 산다 — 폰에서 메뉴를 옮겨도 이어진다(2026-12-08 Fable U4).
  //   다른 기기 잠금·보는 연결은 useRecorderBinding(아래, handleLiveEvent 뒤).
  const speakersRef = useRef<QNoteSpeaker[]>([]);
  const activeSessionRef = useRef<QNoteSession | null>(null);
  const pendingRef = useRef<PendingBuffer | null>(null);  // 즉시 읽기용
  const blockCounterRef = useRef(0);
  const transcriptRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);

  const handleTranscriptScroll = useCallback(() => {
    const el = transcriptRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distance < 80;
  }, []);

  // activeSession 변경 시 ref 동기화 (useCallback 내부에서 stale closure 방지)
  useEffect(() => { activeSessionRef.current = activeSession; }, [activeSession]);

  const meetingLangLabels = useMemo(() => {
    const langs = activeSession?.meeting_languages || [];
    return langs.map((c) => getLanguageByCode(c)?.label || c).join(' + ');
  }, [activeSession]);

  // ── 세션 목록 로드 ────────────────────────────────────
  const loadSessions = useCallback(async () => {
    if (!businessId) return;
    const _t0 = performance.now();
    try {
      const data = await listSessions(businessId, 1, SESSION_PAGE, embedProjectId ? { projectId: embedProjectId } : undefined);
      setSessionPage(1);
      setSessionsHasMore(data.length >= SESSION_PAGE);
      // eslint-disable-next-line no-console
      console.log(`[QNOTE-TIMING] ${Math.round(performance.now() - _t0)}ms loadSessions done (${data.length} sessions)`);
      // 최신 우선 정렬 (created_at DESC)
      const sorted = [...data].sort((a, b) => {
        const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
        const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
        return tb - ta;
      });
      setSessions(sorted);
    } catch (err) {
      console.error('Failed to load sessions:', err);
    }
  }, [businessId, embedProjectId]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  // [더 보기] — 다음 페이지를 붙인다(이미 있는 id 는 건너뛴다 — 그 사이 새로 생긴 노트가 앞에 끼면 한 칸씩 밀린다).
  const loadMoreSessions = useCallback(async () => {
    if (!businessId || sessionsLoadingMore) return;
    setSessionsLoadingMore(true);
    try {
      const next = sessionPage + 1;
      const data = await listSessions(businessId, next, SESSION_PAGE, embedProjectId ? { projectId: embedProjectId } : undefined);
      setSessions((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...data.filter((x) => !seen.has(x.id))];
      });
      setSessionPage(next);
      setSessionsHasMore(data.length >= SESSION_PAGE);
    } catch (err) {
      console.error('Failed to load more sessions:', err);
    } finally {
      setSessionsLoadingMore(false);
    }
  }, [businessId, embedProjectId, sessionPage, sessionsLoadingMore]);

  // N+35 — 글로벌 sync. MemoPopup 자동저장/생성 시 list 즉시 갱신.
  // backend Q note 가 별도 FastAPI 라 socket.io 없음 → window CustomEvent 패턴.
  useEffect(() => {
    const onSync = () => { loadSessions(); };
    window.addEventListener('qnote-session-created', onSync);
    window.addEventListener('qnote-session-updated', onSync);
    return () => {
      window.removeEventListener('qnote-session-created', onSync);
      window.removeEventListener('qnote-session-updated', onSync);
    };
  }, [loadSessions]);
  // 다른 기기·AI 앱(create_memo)이 만든 메모 — 서버가 내 개인 방에 qnote:changed 를 보낸다(2026-11-03).
  useLiveReload(businessId, QNOTE_EVENTS, loadSessions);

  // URL 파라미터로 세션 자동 열기 (/notes/:sessionId)
  // handleStartMeeting 이 직접 navigate 했을 때는 openReview 를 다시 부르면 안 됨
  // → urlSessionIdHandled 를 navigate 전에 세팅 + activeSessionRef 가 이미 해당 id 이면 스킵
  const urlSessionIdHandled = useRef(false);
  useEffect(() => {
    if (!urlSessionId || urlSessionIdHandled.current) return;
    const id = parseInt(urlSessionId, 10);
    if (isNaN(id)) return;
    // 이미 같은 세션이 active 상태라면 URL 핸들러 스킵
    if (activeSessionRef.current?.id === id) {
      urlSessionIdHandled.current = true;
      return;
    }
    // phase 가 empty 가 아니어도 진행 — 사용자가 다른 세션을 URL 로 열었을 수 있음
    if (phase === 'empty') {
      urlSessionIdHandled.current = true;
      openReview(id);
    }
  }, [urlSessionId, phase]);

  // ── pending 을 블록으로 커밋 — 각 문장을 독립 블록으로 생성 (merge 없음) ──
  const commitPendingAsBlock = useCallback((p: PendingBuffer, kind: BlockKind) => {
    const dedup = (segs: BlockSegment[]) => {
      const seen = new Set<number>();
      return segs.filter((s) => {
        if (seen.has(s.utteranceId)) return false;
        seen.add(s.utteranceId);
        return true;
      });
    };
    const newBlock: TranscriptBlock = {
      id: `b${++blockCounterRef.current}`,
      kind,
      speakerRowId: p.speakerRowId,
      speakerLabel: p.speakerLabel,
      timestamp: formatTime(p.firstStart),
      segments: dedup(p.segments),
      firstStart: p.firstStart,
      lastEnd: p.lastEnd,
      lastDgSpeakerId: p.dgSpeakerId,
    };
    // 같은 발화가 두 번 오면(보는 기기: 다시 그린 본문 + 실시간 사건) 한 번만 — utterance_id 로 거른다(Fable U2)
    setBlocks((prev) => (newBlock.segments.some((n) => prev.some((b) => b.segments.some((x) => x.utteranceId === n.utteranceId))) ? prev : [...prev, newBlock]));
  }, []);

  // pending 강제 flush (pause/end/speaker-change/silence 시)
  const flushPending = useCallback(() => {
    const p = pendingRef.current;
    if (!p) return;
    commitPendingAsBlock(p, 'speech');
    pendingRef.current = null;
    setPending(null);
  }, [commitPendingAsBlock]);

  // ── 녹음 보호 가드 ────────────────────────────────────
  //   녹음을 죽이는 경로가 무경고로 열려 있었다. 실사고: 답변 카드를 접으면 포커스가 버튼으로 가고,
  //   그 상태에서 방향키를 누르면 useListKeyboardNav(window 전역 리스너)가 세션을 넘겨
  //   openReview → 마이크 stop 으로 **마이크가 그 자리에서 죽었다**.
  //   더 나쁜 경로도 있었다 — 활성 세션 행 재클릭(토글 해제)은 stop 도 없이 화면만 비워
  //   "정지 버튼 없는 좀비 녹음"을 만들었다.
  //   원칙: 녹음은 사용자가 명시적으로 확인해야만 끊긴다.
  const [recGuard, setRecGuard] = useState<null | { run: () => void }>(null);
  const isRecordingNow = () => phase === 'recording' && !!getRecorderState();

  // ★ 녹음 정리는 이 함수 하나 (2026-12-08 Fable 설계 U0 — docs/QNOTE_MULTIDEVICE_RECORDING_DESIGN.md)
  //   마이크 끄기 · 심박 멈춤 · 잠금 반납 · 기억해 둔 잠금 토큰 지우기 · ref 비우기. 일시 정지·연결 끊김·잠금 상실·
  //   시작 실패·종료·이동이 모두 이것을 부른다 — 경로마다 베끼면 한 곳(옛 closed)이 심박을 살려 둬 자기 잠금에 막혔다.
  //   phase 는 부르는 쪽이 정한다(종료는 review, 나머지는 paused).
  const teardownRecording = useCallback(() => {
    stopRecorder();
    clearInterim();
    flushPending();
  }, [clearInterim, flushPending]);

  // 확인 후 실제 중단 — 정리 + phase 내림
  const stopRecordingForNavigation = () => {
    teardownRecording();
    // phase 도 같이 내린다. 안 내리면 마이크는 죽었는데 빨간 뱃지·정지 버튼이 남고
    // (음성노트 모달을 취소한 경우) 방향키 nav 도 계속 잠긴 채로 남는다.
    // 이동 대상이 phase 를 다시 정하는 경로(openReview·토글 해제)는 그 값이 덮어쓴다.
    setPhase('paused');
  };

  // 녹음 중이면 확인 다이얼로그를 거치고, 아니면 즉시 실행.
  const guardRecording = (run: () => void) => {
    if (!isRecordingNow()) { run(); return; }
    setRecGuard({ run });
  };

  // 녹음 중에는 새 빌드 자동 reload 를 막는다 (BuildVersionGuard.isReloadSafe 가 이 플래그를 읽는다).
  //   web_conference 캡처는 사용자가 회의 탭에 가 있는 게 정상 사용이라 Q Note 탭은 hidden —
  //   "hidden + 입력 중 아님" 조건이 그대로 맞아떨어져 배포가 뜰 때마다 녹음이 소리 없이 죽었다.
  //   + 메뉴 이동·탭 닫기·새로고침·로그아웃·전환 보호(services/recordingGuard). 프로젝트 탭이면 부모에게도 알린다(트리 유지).
  useRecordingLeaveGuard(phase === 'recording', onRecordingChange);
  useDetailOpenSignal(!!urlSessionId || composingMemo, embedded ? onDetailOpenChange : undefined);

  // 새 메모 즉시 생성 (사이클 N+22 드롭다운 경로). guardRecording 이 감쌀 수 있게 함수로 분리.
  const createMemoSession = async () => {
    try {
      const emptyDoc = { type: 'doc', content: [{ type: 'paragraph' }] };
      const created = await createSession({
        business_id: Number(businessId),
        title: 'Untitled',
        input_type: 'text',
        body: JSON.stringify(emptyDoc),
        ...(embedProjectId ? { project_id: embedProjectId } : {}),
      } as any);
      setActiveSession(created);
      setComposingMemo(false);
      setSessions((prev) => [created, ...prev]);
      goNote(`/notes/${created.id}`, { replace: true });
    } catch (e) {
      // preCreate 실패 → lazy compose 폴백(MemoView 가 첫 입력 시 POST + 실패 시 error Dot 표면화).
      // 침묵 금지 — canonical onStart(memo) 경로와 동일하게 로그 남긴다.
      console.warn('[QNote] preCreate failed, falling back to lazy create', e);
      setActiveSession(null);
      setComposingPrefill({ project_id: embedProjectId, client_id: null });
      setComposingMemo(true);
      goNote('/notes', { replace: true });
    }
  };

  // ── 세션 클릭 → status 기반 phase 결정 ─────────────────
  //   completed → review (리뷰 모드)
  //   그 외     → paused (이어서 녹음 가능)
  // 리스트 재클릭 → 선택 해제 (토글). 통일된 UX 원칙.
  const handleSessionClick = (sessionId: number) => {
    // 사이클 N+17 — text 메모도 우측 detail panel 로 (popup 아님). composing 모드 해제.
    setComposingMemo(false);
    if (activeSession?.id === sessionId) {
      // ★ 토글 해제도 녹음을 끊는 행위다 — 여태 stop 없이 화면만 비워 좀비 녹음이 남았다.
      guardRecording(() => {
        setActiveSession(null);
        setPhase('empty');
        goNote('/notes', { replace: true });
      });
      return;
    }
    openReview(sessionId);
  };

  // 운영 #54 — 분류 필터 (메모·음성 공통). 세션들에서 실제 사용된 category 목록 도출.
  const sessionCategories = useMemo(() => {
    const set = new Set<string>();
    sessions.forEach((s) => { if (s.category && s.category.trim()) set.add(s.category.trim()); });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [sessions]);
  // 운영 #54 — 분류/태그 변경 시 activeSession + 리스트 즉시 동기화 (필터 칩도 갱신)
  const patchTaxonomy = (sessionId: number, patch: { category?: string | null; tags?: string[] }) => {
    setActiveSession((prev) => prev && prev.id === sessionId ? { ...prev, ...patch } : prev);
    setSessions((prev) => prev.map((s) => s.id === sessionId ? { ...s, ...patch } : s));
  };
  const filteredSessions = useMemo(() => {
    const q = sessionQuery.trim().toLowerCase();
    return sessions.filter((s) => {
      if (categoryFilter !== 'all' && (s.category || '') !== categoryFilter) return false;
      if (!q) return true;
      // 제목 + 분류 + 태그 검색 (메모·음성 동일)
      return (s.title || '').toLowerCase().includes(q)
        || (s.category || '').toLowerCase().includes(q)
        || (s.tags || []).some((tg) => tg.toLowerCase().includes(q));
    });
  }, [sessions, sessionQuery, categoryFilter]);
  const sessionItemIds = useMemo(() => filteredSessions.map((s) => s.id), [filteredSessions]);
  useListKeyboardNav<number>({
    itemIds: sessionItemIds,
    activeId: activeSession?.id ?? null,
    onChange: (id) => openReview(id),
    // ★ 녹음 중엔 방향키 세션 이동 자체를 끈다 (openReview 가드와 이중 방어).
    //   이 훅은 window 전역 keydown 이라 포커스가 버튼·body 에 있으면 그대로 통과한다.
    enabled: !sidebarCollapsed && phase !== 'recording',
    itemSelector: (id) => `[data-qnote-session="${id}"]`,
  });

  // 다른 세션 열기 = 녹음 중단. 확인을 거친 뒤에만 실제로 연다.
  //   (URL 핸들러는 phase==='empty' 일 때만 부르므로 이 가드에 걸리지 않는다.)
  const openReview = async (sessionId: number) => {
    if (isRecordingNow()) {
      setRecGuard({ run: () => { void doOpenReview(sessionId); } });
      return;
    }
    return doOpenReview(sessionId);
  };

  const doOpenReview = async (sessionId: number) => {
    const _t0 = performance.now();
    // eslint-disable-next-line no-console
    console.log(`[QNOTE-TIMING] openReview(${sessionId}) start`);
    flushPending();
    try {
      // 지난 실행에서 내가 쥐었던 잠금 토큰을 같이 보낸다 — 서버가 recorder_lock.mine 으로 «내 잠금» 을 가려 준다(D3).
      const detail = await getSession(sessionId, recallLockToken(sessionId));
      // eslint-disable-next-line no-console
      console.log(`[QNOTE-TIMING] ${Math.round(performance.now() - _t0)}ms getSession done (${detail.utterances?.length || 0} utt)`);
      // ★ 2026-09-11 (WORKSPACE_SCOPE_DESIGN Q6) — q-note 는 **본인 세션이면** 워크스페이스를 가리지 않고 돌려준다.
      //   Irene: "테스트 워크스페이스에 여전히 워프로랩 탭이 열려. 빠른 녹음 9/11 … 리스트엔 아무것도 없는데."
      //   옛 탭(/notes/52)이 새 워크스페이스에서 열려 목록은 비었는데 상세에 남의 노트가 그려졌다 → 내용 대신 전환 안내.
      if (isOtherWorkspace(detail.business_id, businessId)) {
        setActiveSession(null);
        setPhase('empty');
        setOtherWsBizId(Number(detail.business_id));
        return;
      }
      setOtherWsBizId(null);
      setActiveSession(detail);
      speakersRef.current = detail.speakers || [];
      // 운영 #400 — "상세에서 돌아갔을 때 … 뒤로가기가 통일 안 되었어."
      //   replace 로 열면 목록(`/notes`)이 히스토리에서 **사라져** 뒤로가기가 Q Note 밖
      //   (직전 화면, 실측 /dashboard)으로 나가 버렸다. 메일·채팅은 목록으로 돌아온다.
      //   목록에서 항목을 여는 것은 **한 단계 들어가는 것**이므로 push 가 맞다.
      //   ※ 새로 만들어 바로 여는 경로(아래 생성 흐름들)는 replace 를 유지한다 —
      //     거기서 뒤로 가면 반쯤 만들어진 상태로 돌아가는 셈이라 의미가 다르다.
      goNote(`/notes/${sessionId}`);

      setQuestionInterp(interpFromDetail(detail.question_interpretations));
      // 고쳐서 찾은 질문은 새로고침 뒤에도 고친 문장으로 보인다(답이 그 문장으로 찾아졌다).
      const editedInit: Record<number, string> = {};
      (detail.question_interpretations || []).forEach((q) => {
        if (q.answer_basis === 'edited' && q.question_edited) editedInit[q.utterance_id] = q.question_edited;
      });
      if (Object.keys(editedInit).length > 0) {
        setAnswerData((prev) => {
          const next = { ...prev };
          Object.entries(editedInit).forEach(([k, v]) => { next[Number(k)] = { ...next[Number(k)], editedQuestion: v }; });
          return next;
        });
      }
      // 저장된 답변 있는 질문들 → 초기 상태 세팅 (답변 보기 버튼으로 시작)
      if (detail.detected_questions && detail.detected_questions.length > 0) {
        const readySet = new Set<number>();
        const dataInit: Record<number, { tier: string; answer: string; collapsed: boolean }> = {};
        detail.detected_questions.forEach((dq) => {
          if (dq.utterance_id && dq.answer_text) {
            readySet.add(dq.utterance_id);
            dataInit[dq.utterance_id] = {
              tier: dq.answer_tier || 'cached',
              answer: dq.answer_text,
              collapsed: true,  // 새로고침 시 기본 접힘 → "답변 보기" 표시
            };
          }
        });
        setAnswerReadySet(readySet);
        setAnswerData((prev) => {
          const next = { ...prev };
          Object.entries(dataInit).forEach(([k, v]) => {
            next[Number(k)] = { ...next[Number(k)], ...v };
          });
          return next;
        });
      }

      // Phase 결정 정책 (데이터 우선):
      //   1. status='completed' → review 모드
      //   2. utterances 가 이미 있다 → paused (status 가 'prepared' 이어도 실제로 녹음된 데이터가 있으면 보여줌)
      //   3. status='prepared' + utterances 없음 → prepared
      //   4. status='recording'/'paused' → paused
      //
      // 이는 백엔드 status 생명주기 버그 또는 비정상 종료(탭닫힘 등) 상황에서도
      // 녹음된 텍스트가 화면에서 사라지지 않도록 하는 데이터 보존 장치.
      const hasUtterances = (detail.utterances?.length ?? 0) > 0;
      // ★ 업로드한 노트는 **녹음 컨트롤이 있을 수 없다** — 이어서 녹음할 원본 스트림이 없다.
      //   status 만으로 판정하면 처리 중(processing)·실패(failed) 가 기본값 paused 로 떨어져
      //   "녹음 이어하기 / 음성 노트 종료" 버튼이 뜬다 (Irene 2026-08-30 운영에서 발각).
      //   capture_mode 로 못을 박는다 — 상태값이 뭐가 되든 업로드는 읽기(review) 다.
      const isUpload = detail.capture_mode === 'upload';
      const nextPhase: Phase =
        isUpload ? 'review' :
        // ★ 2026-09-07 — 'ended' 도 끝난 것이다. 목록 라벨과 **같은 집합**이어야 한다 —
        //   한쪽만 알면 목록에는 "완료" 인데 상세에는 녹음 버튼이 뜨는 어긋남이 난다.
        (detail.status === 'completed' || detail.status === 'ended') ? 'review' :
        hasUtterances ? 'paused' :
        detail.status === 'prepared' ? 'prepared' : 'paused';
      setPhase(nextPhase);
      // 다른 탭/기기가 이 세션을 이미 녹음 중이면 lockedByOther = true
      // ★ 내 옛 잠금(앱을 다시 연 직후 12초 안)이면 막지 않는다 — 자기 잠금에 자기가 막히던 것(D3)
      setOtherLock(detail.recorder_lock?.active && !detail.recorder_lock?.mine ? detail.recorder_lock : null, sessionId);
      // paused 로 진입 시 서버 utterances 에서 blocks 재구성 → 화면에 바로 노출.
      // review 는 useMemo(reviewBlocks) 사용하므로 blocks 는 비움.
      if (nextPhase === 'paused') {
        setBlocks(buildBlocksFromSession(detail));
      } else {
        setBlocks([]);
      }
      clearInterim();
      setLiveError(null);
      // paused 진입 시, 재개를 위해 기본 pendingConfig 구성 (참여자/언어/캡처모드 원본 유지).
      // capture_mode 는 DB 에 영속화 되어 있음 — web_conference 면 재개 시 탭 공유 다이얼로그가
      // 다시 떠서 사용자가 재선택해야 함 (새로고침 시 브라우저 권한 소실되는 것과 동일).
      if (nextPhase === 'paused') {
        setPendingConfig({
          title: detail.title,
          brief: detail.brief || '',
          participants: (detail.participants || []).map((p) => ({ name: p.name, role: p.role || '' })),
          meetingLanguages: detail.meeting_languages || ['ko'],
          translateEnabled: !!detail.translate_enabled,
          translationLanguage: detail.translation_language || 'ko',
          answerLanguage: detail.answer_language || '',
          pastedContext: detail.pasted_context || '',
          documents: [],
          workspaceFileIds: [],
          urls: [],
          captureMode: toRecordingCaptureMode(detail.capture_mode),
          priorityQAs: [],
          priorityQACsv: null,
          meetingAnswerStyle: '',
          meetingAnswerLength: 'medium',
          purpose: detail.purpose || '',
          myRole: myRoleOf(detail),
        });
      } else {
        setPendingConfig(null);
      }
      pendingRef.current = null;
      setPending(null);
      // eslint-disable-next-line no-console
      console.log(`[QNOTE-TIMING] ${Math.round(performance.now() - _t0)}ms openReview done`);
    } catch (err) {
      console.error('Failed to load session:', err);
    }
  };

  // 비용폭탄 C1 — 서버 error 코드 → 사용자 안내(i18n). 미매핑 코드는 원문 유지.
  const liveErrorText = useCallback((msg: string): string => {
    const map: Record<string, string> = {
      qnote_quota_exceeded: 'page.errors.quotaExceeded',
      // 플랫폼 선불 크레딧 소진 — 사용자가 플랜을 올려도 해결되지 않는다. 안내를 갈라야 하는 이유.
      platform_credit_exhausted: 'page.errors.creditExhausted',
      not_workspace_member: 'page.errors.notMember',
      too_many_active_recordings: 'page.errors.tooManyRecordings',
      session_time_limit: 'page.errors.sessionTimeLimit',
      // 받아쓰기(Deepgram) 연결이 끊겨 서버가 3번 다시 잇다 실패 — 녹음은 멈춤(paused)으로 간다.
      stt_disconnected: 'page.errors.sttDisconnected',
    };
    // 한도 소진 안내는 네이티브에서 업그레이드를 권하면 안 된다 (App Store 3.1.1) — _native 변형 우선.
    return map[msg] ? (t(purchaseCopyKeys(map[msg])) as string) : msg;
  }, [t]);

  // ── WebSocket 이벤트 핸들러 ───────────────────────────
  const handleLiveEvent = useCallback((ev: LiveEvent) => {
    if (ev.type === 'transcript') {
      const text = (ev.transcript || '').trim();
      if (!text) return;
      if (ev.is_final) {
        // 확정된 mid-final 청크 — 누적. volatile 은 비움 (다음 partial 부터 새로).
        interimStore.appendConfirmed(text);
      } else {
        // volatile partial — 덮어쓰기.
        interimStore.setVolatile(text);
      }
      return;
    }

    if (ev.type === 'interim_translation') {
      // 말하는 중 임시 번역(2026-12-08 Irene «번역도 바로 바로 … 최종본은 마지막에서 수정» · Fable DESIGN-READY).
      //   화상회의 «내 발화 처리 안 함» 이면 채널 0(나)의 것은 무시한다.
      if (selfModeRef.current === 'skip' && ev.channel_index === 0
        && activeSessionRef.current?.capture_mode === 'web_conference') return;
      interimStore.setTranslation(ev.channel_index ?? 0, (ev.translation || '').trim());
      return;
    }

    if (ev.type === 'finalized') {
      // 말이 실제로 인식됐으면 «소리가 안 들어온다» 안내는 사실이 아니다 — 지운다(다른 오류는 그대로 둔다)
      const noAudioMsg = t('page.errors.noAudio', { defaultValue: '마이크에서 소리가 들어오지 않습니다. 다른 앱이 마이크를 쓰고 있는지, 입력 장치가 맞는지 확인해 주세요.' }) as string;
      setLiveError((prev) => (prev === noAudioMsg ? null : prev));
      // speech_final 기반 — 한 utterance = 한 문장. 즉시 블록으로 승격.
      //   지우기 전에 같은 채널의 임시 번역을 꺼내 둔다 — enrichment 가 올 때까지 블록 번역 줄을 비우지 않는다(깜빡임 방지).
      const carriedTr = interimStore.getTranslation();
      const provisionalTr = carriedTr && carriedTr.ch === (ev.channel_index ?? 0) ? carriedTr.text : null;
      clearInterim();
      pendingRef.current = null;
      setPending(null);

      // "내 발화 처리 안 함" 모드 — is_self 발화는 블록 자체를 만들지 않음
      if (selfModeRef.current === 'skip' && ev.is_self) {
        return;
      }

      const text = ev.transcript;
      const segStart = typeof ev.start === 'number' ? ev.start : null;
      const segEnd = typeof ev.end === 'number' ? ev.end : segStart;
      const dgSpeakerId = ev.deepgram_speaker_id ?? null;
      const speakerRowId = ev.speaker_id ?? null;

      // 서버가 보낸 is_self 로 speakersRef 즉시 갱신 (세션 새로고침 없이 "나" 라벨 반영)
      if (speakerRowId != null) {
        const existing = speakersRef.current.find((s) => s.id === speakerRowId);
        if (!existing) {
          const newSpeaker = {
            id: speakerRowId,
            deepgram_speaker_id: dgSpeakerId ?? 0,
            participant_name: null as string | null,
            is_self: ev.is_self ? 1 : 0,
          };
          speakersRef.current = [...speakersRef.current, newSpeaker];
          setActiveSession((prev) => prev ? { ...prev, speakers: speakersRef.current } : prev);
        } else if (ev.is_self && !existing.is_self) {
          speakersRef.current = speakersRef.current.map((s) =>
            s.id === speakerRowId ? { ...s, is_self: 1 } : s
          );
          setActiveSession((prev) => prev ? { ...prev, speakers: speakersRef.current } : prev);
        }
      }

      const newSegment: BlockSegment = {
        utteranceId: ev.utterance_id,
        original: text,
        translation: provisionalTr,
        translationProvisional: provisionalTr ? true : undefined,
        start: segStart,
        end: segEnd,
      };

      const buffer: PendingBuffer = {
        segments: [newSegment],
        firstStart: segStart,
        lastEnd: segEnd,
        dgSpeakerId,
        speakerRowId,
        speakerLabel: speakerLabelFor(speakerRowId, dgSpeakerId, { speakers: speakersRef.current, participants: activeSessionRef.current?.participants, labels: speakerLabels }),
      };
      // 질문 판정은 서버 enrichment 결과로만 (낙관 판정 제거 — 오판 방지)
      commitPendingAsBlock(buffer, 'speech');
      return;
    }

    if (ev.type === 'enrichment') {
      // ★ 실패 이벤트면 **아무것도 덮지 않는다.** 그대로 patch 하면 translation 이 undefined 로
      //   덮여 "번역이 조용히 사라진" 것처럼 보인다. 실패는 실패라고 표시한다.
      if (ev.error) {
        setGapReason(ev.reason === 'ai_unavailable' ? 'ai_unavailable' : null);
        setBlocks((prev) => prev.map((block) => {
          if (!block.segments.some((sg) => sg.utteranceId === ev.utterance_id)) return block;
          return {
            ...block,
            segments: block.segments.map((sg) =>
              sg.utteranceId === ev.utterance_id ? { ...sg, translationFailed: true } : sg),
          };
        }));
        return;
      }
      setGapReason(null);
      // 블록과 pending 모두에서 해당 utterance_id 를 찾아 번역/언어/정제 원문 주입
      const patch = (seg: BlockSegment): BlockSegment => ({
        ...seg,
        // GPT 가 정제한 원문(한국어 띄어쓰기 등)이 있으면 교체
        original: ev.formatted_original || seg.original,
        translation: ev.translation,
        translationProvisional: undefined,
        translationFailed: undefined,
        detectedLanguage: ev.detected_language ?? seg.detectedLanguage ?? null,
        outOfScope: ev.out_of_scope ?? seg.outOfScope ?? false,
      });
      // enrichment의 is_question으로 block.kind 교정 (낙관 판정 덮어씀)
      const enrichedKind: BlockKind = ev.is_question ? 'question' : 'speech';
      setBlocks((prev) =>
        prev.map((block) => {
          let changed = false;
          const newSegs = block.segments.map((seg) => {
            if (seg.utteranceId !== ev.utterance_id) return seg;
            changed = true;
            return patch(seg);
          });
          if (!changed) return block;
          return { ...block, segments: newSegs, kind: enrichedKind };
        })
      );
      setPending((prev) => {
        if (!prev) return prev;
        let changed = false;
        const newSegs = prev.segments.map((seg) => {
          if (seg.utteranceId !== ev.utterance_id) return seg;
          changed = true;
          return patch(seg);
        });
        if (!changed) return prev;
        const updated = { ...prev, segments: newSegs };
        pendingRef.current = updated;
        return updated;
      });
      return;
    }

    if ((ev as any).type === 'quick_question') {
      // Fast-path 질문 판정 — 즉시 해당 블록을 question 카드로 승격
      const uttId = (ev as any).utterance_id as number;
      setBlocks((prev) =>
        prev.map((block) => {
          const has = block.segments.some((seg) => seg.utteranceId === uttId);
          return has ? { ...block, kind: 'question' as BlockKind } : block;
        })
      );
      return;
    }

    if (ev.type === 'question_interpreted') {
      setQuestionInterp((prev) => ({
        ...prev,
        [ev.utterance_id]: { interpreted: ev.interpreted, interpret_status: ev.status, incomplete: !!ev.incomplete },
      }));
      return;
    }

    if ((ev as any).type === 'answer_ready') {
      const uttId = (ev as any).utterance_id as number;
      setAnswerReadySet((prev) => new Set(prev).add(uttId));
      // 이미 펼친 답이 있는데 더 나은 답(원문 → AI 정리문)이 오면 바꿔 끼운다. 고친 질문의 답은 건드리지 않는다.
      const cur = answerDataRef.current[uttId];
      const sessId = activeSessionRef.current?.id;
      if (cur?.answer && !cur.loading && !cur.editedQuestion && sessId) {
        getCachedAnswer(sessId, uttId).then((cached) => {
          setAnswerData((prev) => {
            const p = prev[uttId];
            if (!p || p.editedQuestion || p.answer === cached.answer) return prev;
            return { ...prev, [uttId]: { ...p, answer: cached.answer, tier: cached.answer_tier || p.tier, answer_translation: undefined } };
          });
        }).catch(() => {});
      }
      return;
    }

    if (ev.type === 'error') {
      setLiveError(liveErrorText(ev.message));
      return;
    }

    // ★ 소리가 한 조각도 안 들어옴. 녹음 중 표시만 뜨고 아무것도 안 담기던 사고(2026-08-29)를
    //   사용자가 바로 알 수 있게 한다. 녹음을 끊지는 않는다 — 마이크가 곧 붙는 경우도 있다.
    // 목소리 프로필로 이름이 붙음 — 새로고침 없이 이미 그려진 블록까지 이름을 바꾼다(녹음 중 세션 다시 읽기는 하지 않는다)
    if (ev.type === 'speaker_named') {
      const target = ev.speaker_id;
      const from = ev.merged_from;
      let list = speakersRef.current.filter((sp) => sp.id !== from);
      if (!list.some((sp) => sp.id === target)) {
        list = [...list, { id: target, deepgram_speaker_id: ev.deepgram_speaker_id, participant_name: null, is_self: 0 }];
      }
      list = list.map((sp) => (sp.id === target
        ? { ...sp, is_self: ev.is_self ? 1 : sp.is_self, participant_name: ev.is_self ? sp.participant_name : (ev.participant_name ?? sp.participant_name), name_source: sp.name_source || ev.name_source }
        : sp));
      speakersRef.current = list;
      setActiveSession((prev) => (prev ? { ...prev, speakers: list } : prev));
      setBlocks((prev) => prev.map((b) => {
        if (b.speakerRowId !== target && b.speakerRowId !== from) return b;
        return { ...b, speakerRowId: target, speakerLabel: speakerLabelFor(target, b.lastDgSpeakerId, { speakers: list, participants: activeSessionRef.current?.participants, labels: speakerLabels }) };
      }));
      return;
    }
    if (ev.type === 'warning' && ev.code === 'silent_input') {
      // 소리 조각은 오는데 계속 무음 — 마이크 음소거·다른 입력 장치·앱 마이크 권한. 같은 안내를 쓴다(원인이 같은 쪽이다).
      setLiveError(t('page.errors.noAudio', { defaultValue: '마이크에서 소리가 들어오지 않습니다. 다른 앱이 마이크를 쓰고 있는지, 입력 장치가 맞는지 확인해 주세요.' }) as string);
      return;
    }
    // 2026-12-08 «2중언어 … 다 멈춰버려» — 받아쓰기 연결이 끊기면 서버가 다시 잇는다. 그동안 안내를 띄우고, 이어지면 그 안내만 지운다.
    if (ev.type === 'warning' && ev.code === 'stt_reconnecting') {
      setLiveError(t('page.errors.sttReconnecting', '받아쓰기 연결이 끊겨 다시 잇는 중입니다…') as string);
      return;
    }
    if (ev.type === 'warning' && ev.code === 'stt_resumed') {
      const reconnectingMsg = t('page.errors.sttReconnecting', '받아쓰기 연결이 끊겨 다시 잇는 중입니다…') as string;
      setLiveError((prev) => (prev === reconnectingMsg ? null : prev));
      return;
    }
    if (ev.type === 'quota_ok') { setQuotaLeft(null); return; }
    if (ev.type === 'quota_warning') { setQuotaLeft({ seconds: Math.max(1, ev.remaining_seconds), grace: ev.grace }); return; }
    if (ev.type === 'settings_reloaded') {
      if (ev.needs_restart) setSettingsRestart(true);
      return;
    }
    if (ev.type === 'no_audio') {
      // 기본값은 t() 와 **같은 줄**에 둔다 — 줄을 나누면 한국어만 있는 줄이 생겨 i18n 가드가 잡는다(실제로 잡혔다).
      setLiveError(t('page.errors.noAudio', { defaultValue: '마이크에서 소리가 들어오지 않습니다. 다른 앱이 마이크를 쓰고 있는지, 입력 장치가 맞는지 확인해 주세요.' }) as string);
      return;
    }
    // 녹음 엔진(services/qnoteRecorder)이 이미 정리를 끝내고 보낸 사건들 — 화면은 안내와 phase 만.
    //   ★ 2026-12-08 (Irene «녹음하다 다시 키면 자꾸 다른 디바이스에서 하고 있대 … 앱을 닫았다 다시 열면 되고») 정리는 엔진 한 곳(D1).
    if (ev.type === 'closed' || ev.type === 'recorder_moved' || ev.type === 'recorder_needs_tap') {
      clearInterim();
      flushPending();
      setLiveError(ev.type === 'closed' && ev.code === 4030 ? null : recorderStopText(ev, t));   // 한도로 멈춘 것은 QuotaBar 가 말한다
      if (ev.type === 'closed' && ev.code === 4030) setQuotaLeft({ seconds: 0 });
      setPhase((p) => (p === 'recording' ? 'paused' : p));
      return;
    }
    if (ev.type === 'recorder_reconnecting') { setLiveError(t('page.errors.recorderReconnecting', '연결이 끊겨 다시 잇는 중이에요…') as string); return; }
    if (ev.type === 'recorder_resumed') {
      setLiveError(null);
      if (ev.gapSec >= 5) setLiveNotice(t('page.errors.recorderResumed', { defaultValue: '다시 이어서 녹음해요 — {{sec}}초 동안은 녹음되지 않았어요.', sec: ev.gapSec }) as string);
      return;
    }
  }, [commitPendingAsBlock, liveErrorText, t, clearInterim, flushPending]);

  // 녹음 엔진·다른 기기 잠금·보는 연결(받아쓰기 실시간) — pages/QNote/useRecorderBinding
  const { tabId, isMine, otherLock, setOtherLock, watching } = useRecorderBinding({
    activeSessionId: activeSession?.id ?? null, phase, setPhase, reallyVisible, onEvent: handleLiveEvent,
  });
  const lockedByOther = !!otherLock;
  // 왼쪽 목록의 열린 노트 줄도 «녹음 중» 을 따라간다 — 목록은 다른 기기의 녹음 시작을 다시 읽지 않아 «준비됨» 에 머물렀다(2026-12-10).
  //   다른 노트 줄은 범위 밖(다른 기기 녹음 시작 신호가 없음)
  const activeId = activeSession?.id ?? null;
  const liveNow = isMine || lockedByOther;
  //   false 는 «이 화면이 true 를 봤다가 꺼진» 때만 쓴다 — 노트를 막 열어 잠금을 아직 모를 때 서버 값을 덮지 않게
  const sawLive = useRef<number | null>(null);
  useEffect(() => {
    if (activeId == null) return;
    if (!liveNow && sawLive.current !== activeId) return;
    sawLive.current = liveNow ? activeId : null;
    setSessions((prev) => prev.some((x) => x.id === activeId && x.recorder_live !== liveNow)
      ? prev.map((x) => (x.id === activeId ? { ...x, recorder_live: liveNow } : x)) : prev);
  }, [activeId, liveNow]);

  // ── 녹음 시작 ──────────────────────────────────────────
  const startRecording = async (opts?: { takeover?: boolean }) => {
    if (!activeSession) {
      setLiveError(t('page.errors.noActiveSession'));
      return;
    }
    if (!pendingConfig) {
      const fallback: StartConfig = {
        title: activeSession.title,
        brief: activeSession.brief || '',
        participants: (activeSession.participants || []).map((p) => ({ name: p.name, role: p.role || '' })),
        meetingLanguages: activeSession.meeting_languages || ['ko'],
        translateEnabled: !!activeSession.translate_enabled,
        translationLanguage: activeSession.translation_language || 'ko',
        answerLanguage: activeSession.answer_language || '',
        pastedContext: activeSession.pasted_context || '',
        documents: [],
        workspaceFileIds: [],
        urls: [],
        captureMode: toRecordingCaptureMode(activeSession.capture_mode),
        priorityQAs: [],
        priorityQACsv: null,
        meetingAnswerStyle: '',
        meetingAnswerLength: 'medium',
        purpose: activeSession.purpose || '',
        myRole: myRoleOf(activeSession),
      };
      setPendingConfig(fallback);
    }
    setLiveError(null); setGapReason(null); setQuotaLeft(null);

    const rawCaptureMode = pendingConfig?.captureMode || activeSession.capture_mode || 'microphone';
    const captureMode: 'microphone' | 'web_conference' = toRecordingCaptureMode(rawCaptureMode);
    if (captureMode === 'web_conference' && phase === 'paused') {
      setLiveNotice(t('page.errors.reshareTab'));
    }

    // ── 잠금 + 마이크 + 연결은 엔진이 한다(services/qnoteRecorder). 409 = 다른 기기·탭이 녹음 중 → 배너 한 곳(RecorderLockBar)만.
    //   takeover = «이 기기로 옮겨 녹음»: 이 기기 마이크를 먼저 얻고, 잠금을 넘겨받고, 그 기기의 연결을 서버가 닫는다.
    try {
      await startRecorder({ sessionId: activeSession.id, captureMode, tabId, takeover: opts?.takeover });
      setOtherLock(null);
      setPhase('recording');
      if (shouldShowPhoneTip()) setLiveNotice(t('page.errors.phoneTip', '화면을 끄거나 앱을 내리면 녹음이 멈춰요. 녹음하는 동안 화면을 켜 둘게요.') as string);
    } catch (err: any) {
      if (err?.status === 409) { setOtherLock(err.lock || { active: true, heartbeat_at: err.heartbeat_at ?? null }); return; }
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[QNote] start recording failed:', err);
      let hint = mapApiError(err, tErr);
      if (/Permission denied|NotAllowedError/i.test(msg)) {
        hint = t('page.errors.permissionDenied');
      } else if (/tab|display/i.test(msg)) {
        hint = t('page.errors.shareCancelled');
      } else if (/WebSocket/i.test(msg)) {
        hint = t('page.errors.serverConnection');
      }
      setLiveError(t('page.errors.startPrefix', { hint }));
    }
  };

  // ── 녹음 일시 중지 ────────────────────────────────────
  const pauseRecording = async () => {
    teardownRecording();
    setPhase('paused');
  };

  // 설정이 바뀌어 다시 시작해야 하면: 녹음 중이면 잠시 멈춘다(옛 설정으로 계속 받아쓰는 것이 문제 그 자체다).
  //   이어하기로 다시 «녹음 중» 이 되면 안내를 내린다 — 새 연결은 DB 에서 새 설정을 읽는다.
  const pauseRecordingRef = useRef(pauseRecording);
  pauseRecordingRef.current = pauseRecording;
  const restartPausedRef = useRef(false);
  useEffect(() => {
    if (!settingsRestart) { restartPausedRef.current = false; return; }
    if (phase === 'recording' && !restartPausedRef.current) {
      restartPausedRef.current = true;
      void pauseRecordingRef.current();
      return;
    }
    if (phase === 'recording' && restartPausedRef.current) { setSettingsRestart(false); return; }
    if (phase === 'paused') { restartPausedRef.current = true; return; }   // 이미 멈춰 있다 — 이어하면 새 연결이 새 설정을 읽는다
    setSettingsRestart(false);
  }, [settingsRestart, phase]);

  // ── 회의 종료 ─────────────────────────────────────────
  // 종료 후 곧바로 [상담 저장] 을 열지 여부. 종료는 비동기 갱신이 뒤따르지만
  //   모달은 activeSession 만 있으면 되므로 기다리지 않는다.
  const endMeeting = async (opts?: { thenSaveToSale?: boolean }) => {
    if (opts?.thenSaveToSale) setSaveToSaleOpen(true);
    const sid = activeSession?.id ?? null;
    // 엔진이 **이 노트를** 녹음 중일 때만 멈춘다(폰에서 다른 노트를 녹음 중일 수 있다) — 잠금 반납도 엔진이
    if (sid != null && getRecorderState()?.sessionId === sid) stopRecorder();
    clearInterim();
    flushPending();
    // ── 슬로우 종료 fix (N+88, docs/QNOTE_POSTSESSION_REDESIGN §1-A) ──
    //   blocks(라이브 누적 transcript)가 이미 있어 review 가 즉시 렌더됨. DB 재조회(updateSession+getSession)를
    //   기다리지 않고 바로 전환 → 체감 지연 제거. status 변경·세션 새로고침·락 해제는 백그라운드.
    setPhase('review');
    setPendingConfig(null);
    if (sid != null) {
      void (async () => {
        try {
          await updateSession(sid, { status: 'completed' });
          const refreshed = await getSession(sid);
          // 종료 후 다른 세션으로 이동했으면 덮어쓰지 않음
          setActiveSession((prev) => (prev && prev.id === sid ? refreshed : prev));
          // ★ 목록도 같이 갱신한다 (운영 신고 2026-09-03 — Irene: "녹음 종료 했는데도 리스트에 녹음중이라고 나와").
          //   여태 activeSession 만 고쳐서, 상세는 종료로 바뀌는데 **왼쪽 목록의 빨간 '녹음 중' 뱃지는 그대로**였다.
          //   DB 는 completed 로 잘 바뀌어 있었다(운영 세션 50 실측) — 화면만 옛 값을 들고 있었다.
          setSessions((prev) => prev.map((x) => (x.id === sid ? { ...x, ...refreshed } : x)));
          speakersRef.current = refreshed.speakers || [];
        } catch (err) {
          console.error('End meeting background refresh failed:', err);
        } finally {
          // ★ 전체 재조회는 **상태를 바꾼 뒤에** 한다.
          //   옛 코드는 이 호출이 updateSession 보다 **먼저** 있어서, 목록을 아직 'recording' 인
          //   상태로 다시 읽어왔다. 순서가 뒤집혀 있었던 것이 이 버그의 절반이다.
          loadSessions();
        }
      })();
    } else {
      loadSessions();
    }
  };

  // N+88 — 요약 생성/재요약 (영속). textOverride 없으면 음성 transcript 사용 (메모는 body 전달).
  // 결과는 backend 가 sessions 에 영속 + activeSession.summary_* 즉시 갱신 → 인라인 섹션 반영.
  // 2026-11-16 — 줄 앞에 화자 이름을 붙여 보낸다. 요약이 «할 일 — 담당: 누구» 를 잡을 재료(전엔 말만 이어 붙여 담당을 알 수 없었다).
  //   요약과 AI 추가 요청(2026-11-20)이 같은 원문을 쓴다.
  const speakerTranscript = () => renderBlocks
    .filter((b) => b.kind === 'speech' || b.kind === 'question')
    .map((b) => {
      const said = b.segments.map((s) => s.original).join(' ');
      return b.speakerLabel ? `${b.speakerLabel}: ${said}` : said;
    })
    .join('\n');

  // 내려받기·인쇄 재료 — 화면에 보이는 그대로(화자 이름·번역·요약·AI 추가 요청 결과). 조립은 utils/qnoteExportDoc 한 곳.
  const buildExportInput = (): NoteExportInput => {
    const s = activeSession!;
    // 내려받은 문서는 밖으로 나간다 — 화면의 «나» 는 받는 사람에게 뜻이 없으니 내 이름으로 바꾼다
    const myName = user?.name || speakerLabels.self;
    return {
      title: s.title || (t('export.untitled', '노트') as string),
      date: noteDate(s.created_at),
      kind: t('export.kindVoice', '회의록') as string,
      subtitle: (s.participants || []).map((p) => p.name).filter(Boolean).join(', '),
      brief: s.brief,
      keyPoints: s.summary_key_points || [],
      summary: s.summary_full || '',
      aiRequest: s.ai_request_result ? { prompt: s.ai_request_text || null, result: s.ai_request_result } : null,
      lines: renderBlocks
        .filter((b) => b.kind === 'speech' || b.kind === 'question')
        .map((b) => {
          const tr = joinTranslation(b.segments);
          return { speaker: b.speakerLabel === speakerLabels.self ? myName : b.speakerLabel, text: joinText(b.segments), translation: tr.hasAny ? tr.text : null };
        })
        .filter((l) => l.text),
      labels: noteExportLabels(t),
    };
  };

  const runSummary = async (textOverride?: string, instruction?: string) => {
    if (!activeSession) return;
    const sid = activeSession.id;
    setSummaryError(null);
    setSummarizing(true);
    try {
      const text = (textOverride ?? speakerTranscript()).trim();
      if (!text) {
        setSummaryError(t('page.reviewBar.emptyTranscript') as string);
        return;
      }
      const data = await generateSessionSummary(sid, text, instruction);
      setActiveSession((prev) => (prev && prev.id === sid
        ? { ...prev, summary_key_points: data.key_points, summary_full: data.full_summary, summarized_at: new Date().toISOString() }
        : prev));
      setDocSaved(false);  // 새 요약 → 문서 저장 상태 리셋
    } catch (e) {
      setSummaryError((e as Error).message || (t('page.summary.failed') as string));
    } finally {
      setSummarizing(false);
    }
  };

  // N+88 — 업무 추출 (Q Note ↔ Q Task 브릿지). 공유 훅 (메모와 동일 구현).
  const noteTasks = useNoteTaskExtraction(
    businessId ? Number(businessId) : null,
    activeSession?.id ?? null,
    {
      enabled: phase === 'review' && !!activeSession && activeSession.input_type !== 'text',
      getText: () => (renderBlocks
        .filter((b) => b.kind === 'speech' || b.kind === 'question')
        .map((b) => b.segments.map((s) => s.original).join(' '))
        .join('\n').trim() || (activeSession?.summary_full || '')),
      title: activeSession?.title || '',
      emptyMsg: t('page.reviewBar.emptyTranscript') as string,
      failMsg: t('page.tasks.extractFailed') as string,
      noneMsg: t('extract.none', '추출할 업무를 찾지 못했어요.') as string,
      unavailableMsg: t('extract.aiUnavailable', 'AI 서비스를 잠시 사용할 수 없어요. 잠시 후 다시 시도해 주세요.') as string,
      limitMsg: t('extract.limit', 'Cue 사용 한도를 다 써서 업무를 뽑지 못했어요.') as string,
    },
  );

  // ── 설정 편집 저장 ───────────────────────────────────
  const handleSaveSessionEdit = async (cfg: StartConfig) => {
    if (!activeSession) return;
    // 서버가 옛 버전이라 settings_reloaded 가 안 와도 언어가 바뀐 것은 화면이 안다 — 같은 처리(서버 needs_restart 와 OR)
    const langChanged = JSON.stringify([...(activeSession.meeting_languages || [])].sort()) !== JSON.stringify([...(cfg.meetingLanguages || [])].sort());
    setShowStartModal(false);
    setEditingSession(false);
    try {
      // 세션 본문 PUT
      await updateSession(activeSession.id, {
        title: cfg.title || activeSession.title,
        brief: cfg.brief || undefined,
        participants: cfg.participants.length > 0
          ? cfg.participants.map((p) => ({ name: p.name, role: p.role || null }))
          : undefined,
        meeting_languages: cfg.meetingLanguages,
        // #241 — 번역 여부를 명시 전송. 안 보내면 서버 기본값에 맡겨져 옛 동작(항상 번역)으로 샌다.
        translate_enabled: cfg.translateEnabled,
        translation_language: cfg.translationLanguage,
        answer_language: cfg.answerLanguage,
        pasted_context: cfg.pastedContext || undefined,
        meeting_answer_style: cfg.meetingAnswerStyle || undefined,
        meeting_answer_length: cfg.meetingAnswerLength || undefined,
        // 목적 — 빈 문자열이면 서버가 해제(NULL). 설정에서 «상담» 으로 바꾸면 [상담 저장] 이 생긴다.
        purpose: cfg.purpose ?? '',
        my_role: cfg.myRole || 'answer',
      });
      // #241 — 녹음 중이면 서버의 번역 설정 캐시를 갱신시킨다.
      //   live.py 는 연결 시 1회만 읽으므로 이게 없으면 "회의 도중 켰는데 안 나온다" 가 된다.
      if (getRecorderState()?.sessionId === activeSession.id) reloadRecorderSettings();
      if (langChanged && isRecorderLive() && getRecorderState()?.sessionId === activeSession.id) setSettingsRestart(true);
      // 새로 추가된 Priority Q&A
      for (const pq of cfg.priorityQAs) {
        try {
          await createPriorityQA(activeSession.id, {
            question_text: pq.question, answer_text: pq.answer,
            short_answer: pq.shortAnswer, keywords: pq.keywords,
          });
        } catch (err) { console.error('Priority Q&A add failed:', err); }
      }
      if (cfg.priorityQACsv) {
        try { await uploadPriorityQACSV(activeSession.id, cfg.priorityQACsv); }
        catch (err) { console.error('Priority Q&A CSV upload failed:', err); }
      }
      // 새 문서/URL
      for (const file of cfg.documents) {
        try { await uploadDocument(activeSession.id, file); }
        catch (err) { console.error(`Upload failed: ${file.name}`, err); }
      }
      // 사이클 O4 — 워크스페이스 파일 link (재업로드 X)
      for (const fileId of cfg.workspaceFileIds || []) {
        try { await linkWorkspaceFileToSession(activeSession.id, fileId); }
        catch (err) { console.error(`Link workspace file failed: #${fileId}`, err); }
      }
      for (const url of cfg.urls) {
        try { await addUrl(activeSession.id, url); }
        catch (err) { console.error(`URL add failed: ${url}`, err); }
      }
      // 세션 상세 재조회 → 화면 동기화
      const detail = await getSession(activeSession.id);
      setActiveSession(detail);
      setSessions((prev) => prev.map((s) => s.id === detail.id ? detail : s));
    } catch (err) {
      setLiveError(mapApiError(err, tErr));
    }
  };

  // 회의 언어 = 번역 언어라 번역이 안 나오던 노트를 한 번에 고친다 — 녹음 중이면 그 연결도 새 설정을 읽는다.
  //   이미 받아쓴 줄은 «번역이 빠진 줄» 로 표시돼 [다시 번역] 이 뜬다(서버 untranslated_ids).
  const changeTranslationLang = async (lang: string) => {
    if (!activeSession) return;
    try {
      await updateSession(activeSession.id, { translate_enabled: true, translation_language: lang });
      if (getRecorderState()?.sessionId === activeSession.id) reloadRecorderSettings();
      const detail = await getSession(activeSession.id);
      setActiveSession(detail);
      setSessions((prev) => prev.map((s) => s.id === detail.id ? detail : s));
      const missing = new Set(detail.untranslated_ids || []);
      setBlocks((prev) => prev.map((b) => (b.segments.some((s) => missing.has(s.utteranceId)) ? {
        ...b, segments: b.segments.map((s) => (missing.has(s.utteranceId) ? { ...s, translationFailed: true } : s)),
      } : b)));
    } catch (err) {
      setLiveError(mapApiError(err, tErr));
    }
  };

  // ── 새 회의 생성 ──────────────────────────────────────
  // ── 음성메모 (구 "바로 녹음", Irene 2026-08-29 · 2026-09-11 이름 변경) ─────────────
  //   "번역없고 그냥 바로 짧은 미팅이나 통화할 때 열어두게 해야 하는데 바로 들어가는 버튼이 없어서."
  //   회의 준비 모달(제목·참석자·자료·언어)은 준비된 회의를 위한 것이다. 통화가 걸려온 순간에는
  //   그걸 채울 시간이 없다. 그래서 **준비 없이 시작하는 경로**를 따로 둔다.
  //   준비 모달을 건너뛸 뿐 세션 생성 경로는 완전히 같다(handleStartMeeting 단일 착지점) —
  //   따로 만들면 반드시 갈라진다. 제목·참석자·자료는 녹음 중/후에 얼마든지 채울 수 있다.
  const handleQuickStart = () => {
    const lang = user?.language || getDefaultLanguageFromBrowser();
    void handleStartMeeting({
      title: t('page.quickRecord.title', {
        defaultValue: '음성메모 {{time}}',
        time: formatDayTime(new Date()),
      }) as string,
      brief: '',
      participants: [],
      meetingLanguages: [lang],
      // 번역 없음 — 짧은 통화/미팅에 영어 번역이 딸려 나오면 방해만 된다(#241 과 같은 기본값).
      translateEnabled: false,
      translationLanguage: '',
      answerLanguage: lang,
      // 통화·대면 짧은 미팅이 대상이라 마이크. 화면공유(web_conference)는 준비가 필요하다.
      captureMode: 'microphone',
      documents: [],
      workspaceFileIds: [],
      pastedContext: '',
      urls: [],
      priorityQAs: [],
      priorityQACsv: null,
      meetingAnswerStyle: '',
      meetingAnswerLength: 'medium',
      purpose: '',
      myRole: 'answer',
    });
  };

  // ★ 2026-09-11 — 다른 창·화면에서 **새 노트 종류를 지목해** 들어오는 문 (`/notes?new=memo|quick|voice|upload`).
  //   Irene: "음성노트랑 녹음파일 링크로 가게 연결해주고" — 우측 하단 Q note 창의 링크가 여기로 온다.
  //   ★ 마운트 때 한 번만 읽지 않는다 — 이 화면은 keep-alive 탭이라 이미 열려 있으면 다시 마운트되지 않고,
  //     그러면 링크를 눌러도 아무 일이 없다(memory feedback_url_param_read_once_keepalive).
  //     값이 들어올 때마다 소비하고 URL 에서 걷는다(새로고침·뒤로가기로 또 열리지 않게).
  //   ★ businessId 가 오기 전에는 소비하지 않는다 — 녹음 시작이 noBusiness 오류로 조용히 끝난다.
  const newKindParam = searchParams.get('new');
  // 2026-12-14 미팅 준비 — 일정에서 연 음성 노트(?event=&title=). 그 일정의 내 노트가 있으면 그것을 열고, 없으면 제목을 채운 설정 창.
  //   만들 때 event_id 를 실어 보내면 서버가 같은 일정의 내 노트를 하나로 묶는다(두 번 눌러도 둘이 안 생긴다).
  const [pendingEvent, setPendingEvent] = useState<{ id: number; title: string } | null>(null);
  useEffect(() => {
    if (!newKindParam || !businessId) return;
    const evId = Number(searchParams.get('event') || 0) || null;
    const evTitle = (searchParams.get('title') || '').trim();
    const next = new URLSearchParams(searchParams); next.delete('new'); next.delete('event'); next.delete('title');
    setSearchParams(next, { replace: true });
    if (evId && (newKindParam === 'voice' || newKindParam === 'voice_online' || newKindParam === 'voice_offline')) {
      const k = newKindParam as NewNoteKind;
      void findMyEventNote(businessId, evId).then((found) => {
        if (found) { guardRecording(() => openReview(found.id)); return; }
        setPendingEvent({ id: evId, title: evTitle });
        guardRecording(() => openNewMeeting(k));
      });
      return;
    }
    if (newKindParam === 'memo') guardRecording(() => { void createMemoSession(); });
    // ★ 음성메모는 **자동으로 시작하지 않는다** — 다른 창에서 온 링크에는 이 창의 사용자 제스처가 없어
    //   브라우저가 AudioContext 를 잠근 채 두고, 마이크는 켜졌는데 오디오 0 인 세션이 된다
    //   (2026-08-29 PCMStreamer 실측 사고와 같은 계열). + 메뉴를 열어 한 번 누르게 한다.
    else if (newKindParam === 'quick') setNewNoteDropdownOpen(true);
    else if (newKindParam === 'voice' || newKindParam === 'voice_online' || newKindParam === 'voice_offline') {
      const k = newKindParam as NewNoteKind;
      guardRecording(() => openNewMeeting(k));
    }
    else if (newKindParam === 'upload') guardRecording(() => setAudioUploadOpen(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newKindParam, businessId]);

  const handleStartMeeting = async (cfg: StartConfig) => {
    if (!businessId) {
      setLiveError(t('page.errors.noBusiness'));
      return;
    }
    setShowStartModal(false);
    setLiveError(null);
    setBlocks([]);
    clearInterim();
    pendingRef.current = null;
    setPending(null);
    try {
      if (getRecorderState()) stopRecorder();

      const created = await createSession({
        business_id: businessId,
        title: cfg.title || t('startModal.defaultTitle'),
        brief: cfg.brief || undefined,
        participants: cfg.participants.length > 0
          ? cfg.participants.map((p) => ({ name: p.name, role: p.role || null }))
          : undefined,
        meeting_languages: cfg.meetingLanguages,
        // #241 — 번역 여부를 명시 전송. 안 보내면 서버 기본값에 맡겨져 옛 동작(항상 번역)으로 샌다.
        translate_enabled: cfg.translateEnabled,
        translation_language: cfg.translationLanguage,
        answer_language: cfg.answerLanguage,
        pasted_context: cfg.pastedContext || undefined,
        capture_mode: cfg.captureMode,
        // 사용자 프로필 스냅샷 — 답변을 "나"로서 생성하기 위한 배경
        user_name: user?.name || undefined,
        user_bio: user?.bio || undefined,
        user_expertise: user?.expertise || undefined,
        user_organization: user?.organization || undefined,
        user_job_title: user?.job_title || undefined,
        user_language_levels: user?.language_levels || undefined,
        user_expertise_level: user?.expertise_level || undefined,
        meeting_answer_style: cfg.meetingAnswerStyle || user?.answer_style_default || undefined,
        meeting_answer_length: cfg.meetingAnswerLength || user?.answer_length_default || 'medium',
        // 시작 창 «목적» — 상담일 때만 [상담 저장] 이 보인다(utils/qnotePurpose)
        ...(cfg.purpose ? { purpose: cfg.purpose } : {}),
        // «내 역할» — 듣는 쪽이면 서버가 질문 자동 답을 찾지 않는다
        my_role: cfg.myRole || 'answer',
        // keywords 는 서버가 자동 추출 — 프론트에서 전달하지 않음
        // ★ 프로젝트 안(embedded)에서 시작한 노트는 **그 프로젝트의 것**이다.
        //   여태 메모(createMemoSession)만 이 값을 실었고 음성메모·음성 노트·녹음 파일은 안 실어
        //   `project_id=NULL` 로 생겼다 — 목록이 `?project_id=` 로 거르므로 탭을 나갔다 오면
        //   **방금 만든 노트가 사라졌다**(Fable 2026-09-18 실측: 세션 99992846). embedded 계약 ③.
        ...(embedProjectId ? { project_id: embedProjectId } : {}),
        ...(pendingEvent ? { event_id: pendingEvent.id } : {}),
      });
      setPendingEvent(null);

      // Priority Q&A — 다른 자료보다 먼저 업로드해 prefetch 에 즉시 반영
      for (const pq of cfg.priorityQAs) {
        try {
          await createPriorityQA(created.id, {
            question_text: pq.question,
            answer_text: pq.answer,
            short_answer: pq.shortAnswer,
            keywords: pq.keywords,
          });
        } catch (err) { console.error('Priority Q&A add failed:', err); }
      }
      if (cfg.priorityQACsv) {
        try { await uploadPriorityQACSV(created.id, cfg.priorityQACsv); }
        catch (err) { console.error('Priority Q&A CSV upload failed:', err); }
      }

      for (const file of cfg.documents) {
        try { await uploadDocument(created.id, file); }
        catch (err) { console.error(`Upload failed: ${file.name}`, err); }
      }
      // 사이클 O4 — 워크스페이스 파일 link
      for (const fileId of cfg.workspaceFileIds || []) {
        try { await linkWorkspaceFileToSession(created.id, fileId); }
        catch (err) { console.error(`Link workspace file failed: #${fileId}`, err); }
      }
      for (const url of cfg.urls) {
        try { await addUrl(created.id, url); }
        catch (err) { console.error(`URL add failed: ${url}`, err); }
      }

      const detail = await getSession(created.id);
      // URL 핸들러가 이 새 세션을 openReview 하는 경합 방지 — navigate 전에 플래그 set
      urlSessionIdHandled.current = true;
      activeSessionRef.current = detail;
      setActiveSession(detail);
      speakersRef.current = detail.speakers || [];
      setSessions((prev) => [detail, ...prev]);
      setPendingConfig(cfg);
      setPhase('prepared');
      goNote(`/notes/${created.id}`, { replace: true });
    } catch (err) {
      setLiveError(mapApiError(err, tErr));
    }
  };

  // ── 서버 utterances 를 블록으로 재구성 (리뷰/paused 공용) ──
  const buildBlocksFromSession = useCallback(
    (sess: QNoteSession | null): TranscriptBlock[] => {
      if (!sess?.utterances) return [];
      const speakers = sess.speakers || [];
      const speakerById = new Map(speakers.map((s) => [s.id, s]));
      const untranslated = new Set(sess.untranslated_ids || []);
      const out: TranscriptBlock[] = [];
      let counter = 0;

    // 각 utterance를 독립 블록으로 생성 (merge 없음 — 문장별 분리)
    for (const u of sess.utterances as QNoteUtterance[]) {
      const start = typeof u.start_time === 'number' ? u.start_time : null;
      const end = typeof u.end_time === 'number' ? u.end_time : start;
      const dgSp = u.speaker_id != null
        ? (speakerById.get(u.speaker_id)?.deepgram_speaker_id ?? null)
        : null;
      const text = u.original_text || '';
      const seg: BlockSegment = {
        utteranceId: u.id,
        original: text,
        translation: u.translated_text,
        translationFailed: untranslated.has(u.id) || undefined,
        start,
        end,
      };
      const single: PendingBuffer = {
        segments: [seg],
        firstStart: start,
        lastEnd: end,
        dgSpeakerId: dgSp,
        speakerRowId: u.speaker_id,
        speakerLabel: speakerLabelFor(u.speaker_id, dgSp, { speakers, participants: sess.participants, labels: speakerLabels }),
      };
      const kind: BlockKind = u.is_question ? 'question' : 'speech';
      out.push({
        id: `r${++counter}`,
        kind,
        speakerRowId: single.speakerRowId,
        speakerLabel: single.speakerLabel,
        timestamp: formatTime(single.firstStart),
        segments: single.segments.slice(),
        firstStart: single.firstStart,
        lastEnd: single.lastEnd,
        lastDgSpeakerId: single.dgSpeakerId,
      });
    }

    return out;
  }, []);

  // 리뷰 모드용: activeSession 변경 시 자동 재계산
  const reviewBlocks = useMemo<TranscriptBlock[]>(
    () => buildBlocksFromSession(activeSession),
    [activeSession, buildBlocksFromSession]
  );

  // review 는 reviewBlocks (from DB) + blocks (추가된 수동 질문).
  // 그 외 (recording/paused/prepared) 는 blocks — live + 수동 질문이 시간 순 자동 정렬.
  const renderBlocks = useMemo<TranscriptBlock[]>(() => {
    if (phase === 'review') {
      return blocks.length > 0 ? [...reviewBlocks, ...blocks] : reviewBlocks;
    }
    return blocks;
  }, [phase, reviewBlocks, blocks]);
  const showRecordingUI = phase === 'prepared' || phase === 'recording' || phase === 'paused';

  // 참여자 + «내 발화»(처리 안 함·숨김·보기) 줄 — 녹음 화면과 다 끝난 노트 화면이 같이 쓴다.
  // ★ 2026-09-07 녹음 화면 쪽을 «중복» 으로 지웠는데 두 화면은 서로 배타(showRecordingUI ↔ review)라
  //   중복이 아니었다 → 녹음 중에 «내 발화» 설정이 사라졌다(2026-11-11 Irene 신고). 한 곳에서 그린다.
  const myRole = myRoleOf(activeSession);
  const isNoteOwner = !!activeSession && String(activeSession.user_id) === String(user?.id);
  // 2026-12-14 미팅 준비 — 사전 메모·자료(나만 보기). 상태·호출은 usePrepNotes, 자리는 PrepPanel/PrepLiveLayout/PrepReview.
  const prepOn = isNoteOwner && activeSession?.input_type !== 'text';
  const prep = usePrepNotes(prepOn ? (activeSession?.id ?? null) : null, prepOn);
  const prepMaterials = (activeSession?.documents?.length || 0) + ((activeSession?.pasted_context || '').trim() ? 1 : 0) + ((activeSession?.brief || '').trim() ? 1 : 0);
  const [prepOpen, setPrepOpen] = usePrepOpen(prepOn ? (activeSession?.id ?? null) : null, prep.list.items.length + prepMaterials > 0, prep.loaded);
  const prepNowSeconds = () => { const last = [...blocks].reverse().find((b) => b.lastEnd != null); return last?.lastEnd != null ? Math.floor(last.lastEnd) : null; };
  const prepJumpToSeconds = (sec: number) => {
    const b = renderBlocks.filter((x) => x.firstStart != null && (x.firstStart as number) <= sec + 1).pop() || renderBlocks[0];
    const el = b ? document.querySelector(`[data-block-id="${b.id}"]`) as HTMLElement | null : null;
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  const openPrepMaterials = () => { setEditingSession(true); setShowStartModal(true); };
  const [myRoleSaving, setMyRoleSaving] = useState(false);
  // 녹음 중 역할을 바꾸면 «다음 질문부터» 라는 사실을 한 줄로 4초(2026-12-08 Fable 완성 점검 6) — 지난 카드는 그대로다
  const [myRoleNotice, setMyRoleNotice] = useState<QNoteMyRole | null>(null);
  const myRoleNoticeTimer = useRef<number | null>(null);
  useEffect(() => () => { if (myRoleNoticeTimer.current) window.clearTimeout(myRoleNoticeTimer.current); }, []);
  // [내 질문이에요] 확인 — 그 화자의 질문 카드가 서버에서 지워지므로 몇 개인지 먼저 알린다(되돌릴 수 없다)
  const [markMineAsk, setMarkMineAsk] = useState<{ speakerRowId: number; count: number } | null>(null);
  const roleEditable = phase === 'recording' || phase === 'paused' || phase === 'prepared';
  const changeMyRole = async (next: QNoteMyRole) => {
    const sess = activeSessionRef.current;
    if (!sess || myRoleOf(sess) === next || myRoleSaving) return;
    setMyRoleSaving(true);
    try {
      const updated = await updateSession(sess.id, { my_role: next });
      setActiveSession((prev) => applySessionPatch(prev, updated));
      setSessions((prev) => prev.map((x) => (x.id === updated.id ? { ...x, ...updated } : x)));
      if (phase === 'recording' || phase === 'paused') {
        setMyRoleNotice(next);
        if (myRoleNoticeTimer.current) window.clearTimeout(myRoleNoticeTimer.current);
        myRoleNoticeTimer.current = window.setTimeout(() => setMyRoleNotice(null), 4000);
      }
    } catch { /* 실패면 칩이 그대로 — 바뀐 척하지 않는다 */ } finally {
      setMyRoleSaving(false);
    }
  };
  const confirmMarkMine = async () => {
    const ask = markMineAsk;
    const sess = activeSessionRef.current;
    setMarkMineAsk(null);
    if (!ask || !sess) return;
    setAssignSaving(true);
    try {
      await matchSpeaker(sess.id, ask.speakerRowId, { is_self: true });
      await refreshActiveSession();
    } catch { /* 실패면 카드 그대로 */ } finally {
      setAssignSaving(false);
    }
  };
  const renderParticipantBar = () => (activeSession ? (
    <ParticipantBar data-testid="qnote-participant-bar">
      <ParticipantBarLabel>{t('page.participantBar.label', { count: (activeSession.participants?.length ?? 0) + 1 })}</ParticipantBarLabel>
      <ParticipantPill key="self">{t('page.participantBar.self')}</ParticipantPill>
      {(activeSession.participants || []).map((p, i) => (
        <ParticipantPill key={i}>
          {p.name}
          {p.role && <ParticipantPillRole>{p.role}</ParticipantPillRole>}
        </ParticipantPill>
      ))}
      {/* «내 역할» — 노트 값(생성자만 바꾼다). 바꾸면 서버가 다음 질문부터 자동 답을 켜고 끈다(live._auto_answer_on) */}
      {!roleEditable ? (
        // 녹음이 끝난 노트 — 바꿔도 달라지는 동작이 없으니 글씨로만(Fable 완성 점검 9). 녹음 이어하기로 돌아오면 다시 토글
        <SelfModeGroup data-testid="qnote-my-role" data-readonly="1">
          <SelfModeLabel>{t('page.myRole.label', '내 역할')}</SelfModeLabel>
          <MyRoleReadonly data-testid="qnote-my-role-readonly" title={t(`startModal.myRole.${myRole}Hint`) as string}>{t(`startModal.myRole.${myRole}`)}</MyRoleReadonly>
        </SelfModeGroup>
      ) : (
      <SelfModeGroup data-testid="qnote-my-role" role="radiogroup" aria-label={t('page.myRole.label', '내 역할') as string}>
        <SelfModeLabel>{t('page.myRole.label', '내 역할')}</SelfModeLabel>
        {QNOTE_MY_ROLES.map((k) => (
          <SelfModeBtn
            key={k}
            type="button"
            role="radio"
            aria-checked={myRole === k}
            data-testid={`qnote-my-role-${k}`}
            $active={myRole === k}
            disabled={!isNoteOwner || myRoleSaving}
            title={t(`startModal.myRole.${k}Hint`) as string}
            onClick={() => changeMyRole(k)}
          >{t(`startModal.myRole.${k}`)}</SelfModeBtn>
        ))}
      </SelfModeGroup>
      )}
      <SelfModeGroup data-testid="qnote-self-mode" $follow>
        <SelfModeLabel>{t('page.selfMode.label', '내 발화')}</SelfModeLabel>
        <SelfModeBtn $active={selfMode === 'skip'} onClick={() => setSelfMode('skip')} title={t('page.selfMode.skipTitle', '내 발화는 아예 처리 안 함 (가장 빠름)')}>{t('page.selfMode.skip', '처리 안 함')}</SelfModeBtn>
        <SelfModeBtn $active={selfMode === 'hide'} onClick={() => setSelfMode('hide')} title={t('page.selfMode.hideTitle', '내 발화는 녹음·저장하되 화면에서 숨김')}>{t('page.selfMode.hide', '숨김')}</SelfModeBtn>
        <SelfModeBtn $active={selfMode === 'show'} onClick={() => setSelfMode('show')} title={t('page.selfMode.showTitle', '내 발화도 다 보여줌')}>{t('page.selfMode.show', '보기')}</SelfModeBtn>
      </SelfModeGroup>
      {myRoleNotice && (
        <MyRoleNotice role="status" data-testid="qnote-my-role-notice">
          {t(`page.myRole.notice.${myRoleNotice}`)}
        </MyRoleNotice>
      )}
    </ParticipantBar>
  ) : null);

  // #241 — 이 세션이 번역을 쓰는가. 자동 번역 호출과 "번역 중…" 표시를 전부 이 값으로 막는다.
  //   백엔드만 고치면 번역은 안 오는데 placeholder 가 남아 "영원히 번역 중" 으로 보인다.
  //   ★ 서버의 wants_translation 과 **같은 3조건**이어야 한다. 하나라도 빠지면 서버는 빈 번역을
  //     돌려주는데 화면은 기다리는 상태가 되어, 목적지 미지정·같은 언어 세션이 영영 "번역 중" 으로 남는다
  //     (한국어 회의에 한국어 목적지 = Irene 이 신고한 바로 그 경우).
  const translateOn = (() => {
    if (!activeSession?.translate_enabled) return false;
    const dest = activeSession.translation_language;
    if (!dest) return false;
    const contentLang = activeSession.answer_language || (activeSession.meeting_languages || [])[0] || '';
    return dest !== contentLang;
  })();

  // ── 수동 질문 submit — 사용자가 직접 입력한 질문을 회의언어로 자동 번역 후 답변 생성 ──
  // 정책: 입력 언어 감지 없이 LLM auto-detect + translate to meeting_language.
  // synthetic TranscriptBlock 을 `blocks` 에 직접 push → live 이벤트와 시간 순서로 자연스럽게 혼재.
  // 2026-12-08 «녹음하면서 노트에 입력하다가 자꾸 멈춰» — 각 호출에 시간 제한을 둔다(옛 코드는 무한 대기 → 입력칸이 잠긴 채).
  //   번역 확인은 넘으면 원문으로 넘어가고, 답 찾기는 넘으면 카드에 오류 + [다시 시도].
  const submitManualQuestion = useCallback((rawIn: string): boolean => {
    const raw = rawIn.trim();
    if (!raw || manualSubmittingRef.current) return false;
    const sess = activeSessionRef.current;
    if (!sess) return false;
    const sessId = sess.id;
    manualSubmittingRef.current = true;
    setManualSubmitting(true);
    void (async () => {

    // 회의 언어 두 슬롯 — 메인(굵게) + 서브(번역). 자동 감지 질문과 동일 형태.
    const langs = sess.meeting_languages || [];
    const mainLang = langs[0] || null;
    const subLang = langs[1] || null;

    // 입력 언어 휴리스틱 — 같은 언어로 LLM 호출하면 변덕 응답 (raw 그대로/살짝 변형/빈 응답) 발생.
    // 입력 언어 슬롯은 raw 그대로 두고, 다른 슬롯만 LLM 번역.
    const detectLang = (s: string): string | null => {
      if (/[가-힣]/.test(s)) return 'ko';
      if (/[ぁ-んァ-ン]/.test(s)) return 'ja';
      if (/[一-龥]/.test(s)) return 'zh';
      if (/[a-zA-Z]/.test(s)) return 'en';
      return null;
    };
    const inputLang = detectLang(raw);

    // 응답 언어 검증 — gpt-4.1-nano 가 가끔 영어→한국어 요청에 영어 paraphrase 반환.
    // 휴리스틱으로 검증: target lang 의 글자체가 응답에 있으면 OK, 아니면 실패로 간주.
    const verifyLang = (s: string, target: string): boolean => {
      const v = (s || '').trim();
      if (!v) return false;
      if (target === 'ko') return /[가-힣]/.test(v);
      if (target === 'ja') return /[ぁ-んァ-ン]/.test(v);
      if (target === 'zh') return /[一-龥]/.test(v) && !/[ぁ-んァ-ン]/.test(v);
      if (target === 'en') return !/[가-힣ぁ-んァ-ン一-龥]/.test(v) && /[a-zA-Z]/.test(v);
      return true;
    };
    // verify + 1회 재시도. 둘 다 실패 시 빈 문자열 반환.
    const translateVerified = async (target: string): Promise<string> => {
      for (let i = 0; i < 2; i++) {
        try {
          const res = await withTimeout(MANUAL_TRANSLATE_TIMEOUT_MS, (signal) => translateAnswer(sessId, raw, target, signal));
          const out = (res.translation || '').trim();
          if (out && verifyLang(out, target)) return out;
        } catch { /* retry */ }
      }
      return '';
    };

    const virtualId = manualIdRef.current--;

    // 슬롯별 채우기 전략:
    // - 입력 언어 == 슬롯 언어 → raw 그대로
    // - 입력 언어 != 슬롯 언어 → LLM 번역 (응답 언어 검증, 실패 시 빈 문자열)
    const needMain = !!mainLang && inputLang !== mainLang;
    const needSub = !!subLang && subLang !== mainLang && inputLang !== subLang;
    const [mainTransOk, subTransOk] = await Promise.all([
      needMain ? translateVerified(mainLang!) : Promise.resolve(''),
      needSub ? translateVerified(subLang!) : Promise.resolve(''),
    ]);
    // 메인은 비면 raw fallback (메인 슬롯은 항상 채워야 함)
    const mainText = needMain ? (mainTransOk || raw) : raw;
    // 서브는 비면 빈 문자열 → translation: null 처리
    let subText = '';
    if (subLang && subLang !== mainLang) {
      subText = needSub ? subTransOk : raw;
    }

    // 메인/서브 텍스트가 동일하면 translation null (자동 감지 카드와 동일 정책)
    const normalize = (s: string) => s.trim().toLowerCase().replace(/['']/g, "'").replace(/\s+/g, ' ');
    const translation = (subText && normalize(subText) !== normalize(mainText)) ? subText : null;

    // synthetic question block 을 blocks 끝에 push (isManual 로 좌측 라벨/뱃지 분기)
    const syntheticBlock: TranscriptBlock = {
      id: `manual-${virtualId}`,
      kind: 'question',
      speakerRowId: null,
      speakerLabel: '',
      timestamp: '',
      segments: [{
        utteranceId: virtualId,
        original: mainText,
        translation,
        start: null,
        end: null,
      }],
      firstStart: null,
      lastEnd: null,
      lastDgSpeakerId: null,
      isManual: true,
    };
    setBlocks((prev) => [...prev, syntheticBlock]);
    // 카드가 붙으면 단추를 푼다 — 답은 카드가 자기 «찾는 중» 으로 기다린다(다음 질문을 바로 보낼 수 있게).
    manualSubmittingRef.current = false;
    setManualSubmitting(false);

    // 3) 답변 생성 (utterance_id 없이 — detected_questions 에 저장 안 됨)
    const runFind = async () => {
    delete manualRetryRef.current[virtualId];
    setAnswerData((prev) => ({ ...prev, [virtualId]: { ...prev[virtualId], loading: true, error: undefined, collapsed: false } }));
    try {
      const result = await withTimeout(MANUAL_FIND_TIMEOUT_MS, (signal) => findAnswer(sessId, mainText, undefined, false, signal));
      setAnswerData((prev) => ({
        ...prev,
        [virtualId]: {
          ...prev[virtualId],
          tier: result.tier,
          answer: result.answer || '',
          answer_translation: result.answer_translation || undefined,
          loading: false,
          collapsed: false,
        },
      }));
      // 답변 번역이 없으면 백그라운드로 가져옴 (#241 — 번역 OFF 세션은 부르지 않는다)
      const answerText = result.answer;
      if (translateOn && answerText && !result.answer_translation) {
        try {
          const tres = await withTimeout(MANUAL_TRANSLATE_TIMEOUT_MS, (signal) => translateAnswer(sessId, answerText, undefined, signal));
          setAnswerData((prev) => ({
            ...prev,
            [virtualId]: { ...prev[virtualId], answer_translation: tres.translation || '' },
          }));
        } catch { /* ignore */ }
      }
    } catch (err) {
      manualRetryRef.current[virtualId] = () => { void runFind(); };
      setAnswerData((prev) => ({
        ...prev,
        [virtualId]: {
          ...prev[virtualId],
          loading: false,
          error: isTimeoutError(err)
            ? (t('page.manualQuestion.timeout', '답을 찾는 데 시간이 너무 걸려 멈췄어요.') as string)
            : mapApiError(err, tErr),
        },
      }));
    }
    };
    await runFind();
    })().catch(() => { /* 위에서 카드에 표시 */ }).finally(() => {
      manualSubmittingRef.current = false;
      setManualSubmitting(false);
    });
    return true;
  }, [translateOn, t, tErr]);

  // ─── 화자 인라인 할당 팝오버 상태 ───────────────────
  // 자동 인식 실패 시 수동 지정이 필요하므로 recording 중에도 허용.
  // (사용자 요청: "화자 선택이 안 됨" — 녹음 중에도 열려야 함)
  const speakerAssignAllowed = phase !== 'empty' && phase !== 'prepared';
  // 팝오버는 클릭한 **그 블록**에만 떠야 함. 같은 speakerRowId 여러 블록에 동시 렌더 금지.
  const [speakerPopoverFor, setSpeakerPopoverFor] = useState<string | null>(null); // block.id
  const [assignSaving, setAssignSaving] = useState(false);

  // ── 답변 찾기 상태 ──
  const [answerData, setAnswerData] = useState<Record<number, {
    loading?: boolean;
    tier?: string;
    answer?: string;
    answer_translation?: string;
    error?: string;
    collapsed?: boolean;
    editedQuestion?: string;          // 수정된 질문 (undefined면 원본)
    editedTranslation?: string;       // 수정된 질문의 번역 (editedQuestion 변경 시 재계산)
    mergedBlockIds?: string[];        // 합친 블록 ID 목록 (순서 유지)
  }>>({});
  const answerDataRef = useRef(answerData);
  answerDataRef.current = answerData;
  const [answerReadySet, setAnswerReadySet] = useState<Set<number>>(new Set());
  const [editingQuestionId, setEditingQuestionId] = useState<number | null>(null);
  // AI 가 정리한 질문(발화별) — 소켓 question_interpreted · 세션 상세 question_interpretations
  const [questionInterp, setQuestionInterp] = useState<Record<number, QuestionInterp>>({});

  // 현재 합쳐진(숨겨진) 블록 ID set — 렌더링 시 스킵
  const hiddenBlockIds = useMemo(() => {
    const set = new Set<string>();
    Object.values(answerData).forEach((ad) => {
      ad.mergedBlockIds?.forEach((id) => set.add(id));
    });
    return set;
  }, [answerData]);

  // 내 스크립트 숨기기 — 본인 speech 블록 필터 (질문 카드는 예외로 노출)
  const isSelfBlock = useCallback((block: TranscriptBlock): boolean => {
    if (block.speakerRowId == null) return false;
    return speakersRef.current.some((s) => s.id === block.speakerRowId && !!s.is_self);
  }, []);

  // 노트에게 묻기 근거 칩 → 그 발화 블록으로(지금 화면에 그려진 블록만 — 숨긴 내 발화 등은 null 이라 칩이 글로만).
  const resolveAskJump = (uttId: number): (() => void) | null => {
    const b = renderBlocks.find((x) => !hiddenBlockIds.has(x.id) && (selfMode === 'show' || !!x.isManual || !isSelfBlock(x)) && x.segments.some((sg) => sg.utteranceId === uttId));
    if (!b) return null;
    return () => { const el = document.querySelector(`[data-block-id="${b.id}"]`) as HTMLElement | null; if (!el) return; el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.animate?.([{ backgroundColor: '#FEF3C7' }, { backgroundColor: 'transparent' }], { duration: 1500 }); };
  };

  // ── Merge 상태 localStorage persistence ──
  // 세션별로 merge 정보만 저장/복원 (답변/로딩 상태는 저장 안 함)
  const mergeStorageKey = activeSession ? `qnote-merge-${activeSession.id}` : null;

  // 세션 변경 시 저장된 merge 상태 복원
  useEffect(() => {
    if (!mergeStorageKey) return;
    try {
      const raw = localStorage.getItem(mergeStorageKey);
      if (!raw) return;
      const saved: Record<number, { editedQuestion?: string; mergedBlockIds?: string[] }> = JSON.parse(raw);
      setAnswerData((prev) => {
        const next = { ...prev };
        Object.entries(saved).forEach(([uttId, data]) => {
          const id = Number(uttId);
          next[id] = { ...next[id], editedQuestion: data.editedQuestion, mergedBlockIds: data.mergedBlockIds };
        });
        return next;
      });
    } catch { /* ignore parse errors */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mergeStorageKey]);

  // answerData 의 merge 관련 필드가 변경되면 localStorage 저장
  useEffect(() => {
    if (!mergeStorageKey) return;
    const toSave: Record<number, { editedQuestion?: string; mergedBlockIds?: string[] }> = {};
    Object.entries(answerData).forEach(([uttId, data]) => {
      if (data.editedQuestion !== undefined || (data.mergedBlockIds && data.mergedBlockIds.length > 0)) {
        toSave[Number(uttId)] = {
          editedQuestion: data.editedQuestion,
          mergedBlockIds: data.mergedBlockIds,
        };
      }
    });
    try {
      if (Object.keys(toSave).length > 0) {
        localStorage.setItem(mergeStorageKey, JSON.stringify(toSave));
      } else {
        localStorage.removeItem(mergeStorageKey);
      }
    } catch { /* storage full or unavailable */ }
  }, [answerData, mergeStorageKey]);

  const refreshActiveSession = useCallback(async () => {
    const sess = activeSessionRef.current;
    if (!sess) return;
    const refreshed = await getSession(sess.id);
    setActiveSession(refreshed);
    speakersRef.current = refreshed.speakers || [];
    // blocks 의 speakerRowId 를 서버 utterances 기준으로 즉시 갱신
    if (refreshed.utterances) {
      const uttMap = new Map(
        (refreshed.utterances as QNoteUtterance[]).map((u) => [u.id, u])
      );
      setBlocks((prev) =>
        prev.map((block) => {
          const uttId = block.segments[0]?.utteranceId;
          if (!uttId) return block;
          const u = uttMap.get(uttId);
          if (!u) return block;
          const newKind: BlockKind = u.is_question ? 'question' : 'speech';
          if (block.speakerRowId === u.speaker_id && block.kind === newKind) return block;
          return { ...block, speakerRowId: u.speaker_id, kind: newKind };
        })
      );
    }
  }, []);

  // #383 — 업로드 STT 가 도는 동안 목록과 **열어 놓은 상세**를 같이 따라간다.
  //   새로고침을 눌러야 결과가 보이면 "안 됐다" 로 읽힌다(CLAUDE.md §16 실시간 반영).
  //   Q Note 는 별도 FastAPI 라 socket.io 가 없다 → 폴링. 처리 중이 0건이면 타이머를 아예 안 건다.
  //   ★ 선언 위치 주의 — 의존성 배열은 **렌더 시점에** 평가된다. loadSessions·refreshActiveSession
  //     선언 위에 두면 TDZ ReferenceError 다 (이 파일 sidebarCollapsed 주석이 경고하는 그 사고).
  const hasProcessing = sessions.some((s) => s.status === 'processing');
  const watchingProcessing = activeSession?.status === 'processing';
  useEffect(() => {
    if (!hasProcessing && !watchingProcessing) return;
    const id = window.setInterval(() => {
      void loadSessions();
      if (watchingProcessing) void refreshActiveSession();
    }, 5000);
    return () => window.clearInterval(id);
  }, [hasProcessing, watchingProcessing, loadSessions, refreshActiveSession]);

  // 라이브 자동 하단 스크롤 (sticky-to-bottom: 사용자가 위로 스크롤했으면 멈춤)
  useEffect(() => {
    if (phase !== 'recording' && phase !== 'paused') return;
    const el = transcriptRef.current;
    if (!el) return;
    if (!stickToBottomRef.current) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [blocks, pending, phase]);
  // 말하는 중 글자가 늘 때 — 아래 붙이기(smooth 를 초당 여러 번 다시 걸지 않는다)
  const stickLiveToBottom = useCallback(() => {
    const el = transcriptRef.current;
    if (!el || !stickToBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, []);

  // phase 전환 시 sticky 초기화
  useEffect(() => {
    if (phase === 'recording' || phase === 'paused') {
      stickToBottomRef.current = true;
    }
  }, [phase]);

  // 번역이 빠진 줄을 다시 채운 결과 — 저장된 노트(utterances)와 화면 블록에 같이 넣는다.
  const applyRetranslated = (rows: RetranslatedRow[]) => {
    const byId = new Map(rows.map((r) => [r.utterance_id, r]));
    setActiveSession((prev) => prev ? {
      ...prev,
      untranslated_ids: (prev.untranslated_ids || []).filter((id) => !byId.has(id)),
      utterances: prev.utterances?.map((u) => {
        const r = byId.get(u.id);
        return r ? { ...u, original_text: r.formatted_original, translated_text: r.translation } : u;
      }),
    } : prev);
    setBlocks((prev) => prev.map((b) => (b.segments.some((s) => byId.has(s.utteranceId)) ? {
      ...b,
      segments: b.segments.map((s) => {
        const r = byId.get(s.utteranceId);
        return r ? { ...s, original: r.formatted_original, translation: r.translation, translationFailed: undefined, translationProvisional: undefined } : s;
      }),
    } : b)));
  };
  const translationGapBar = activeSession ? (<>
    {activeSession.user_id === Number(user?.id) && <TranslationSameLangBar
      session={activeSession}
      userLanguage={user?.language}
      onPick={changeTranslationLang}
      onOpenSettings={openPrepMaterials}
    />}
    <TranslationGapBar
      key={`gap-${activeSession.id}`}
      sessionId={activeSession.id}
      count={(phase === 'review' ? reviewBlocks : blocks).reduce((n, b) => n + b.segments.filter((s) => s.translationFailed).length, 0)}
      recording={phase === 'recording'}
      aiUnavailable={gapReason === 'ai_unavailable'}
      onRows={applyRetranslated}
    />
  </>) : null;

  // ─── 블록 렌더 ─────────────────────────────────────
  const currentCaptureMode = pendingConfig?.captureMode || activeSession?.capture_mode || 'microphone';
  const isMicMode = currentCaptureMode === 'microphone';

  const renderBlock = (block: TranscriptBlock, _prevBlock: TranscriptBlock | null, blockIndex: number, visibleBlocks: TranscriptBlock[]) => {
    const originalText = joinText(block.segments);
    const { text: translatedText, hasAny, allTranslated, failed: translationFailed } = joinTranslation(block.segments);

    const allOutOfScope = block.segments.length > 0 && block.segments.every((s) => s.outOfScope);

    const speakerCtx = { speakers: activeSession?.speakers || [], participants: activeSession?.participants, labels: speakerLabels };

    // 마이크 모드: 수동 지정된 이름(participant_name / is_self)만 표시. 자동 라벨 안 붙음.
    let liveLabel = '';
    if (block.isManual) {
      // 사용자가 직접 입력한 질문 — "직접 입력" 라벨로 자동 감지(상대) 발화와 구분
      liveLabel = t('page.speaker.manual');
    } else if (isMicMode) {
      if (block.speakerRowId != null) {
        const match = speakerCtx.speakers.find((s) => s.id === block.speakerRowId);
        if (match?.is_self) liveLabel = speakerLabels.self;
        else if (match?.participant_name) liveLabel = match.participant_name;
      }
    } else {
      liveLabel = speakerLabelFor(block.speakerRowId, block.lastDgSpeakerId, speakerCtx);
    }

    const isSelfSpeaker = block.speakerRowId != null &&
      speakerCtx.speakers.some((s) => s.id === block.speakerRowId && s.is_self);
    // 목소리 프로필로 자동으로 붙은 이름 — name_source 는 생성자에게만 오므로 열람자에게는 표시가 안 생긴다(§4-1)
    const autoSpeaker = block.speakerRowId != null && !block.isManual
      ? speakerCtx.speakers.find((s) => s.id === block.speakerRowId && s.name_source === 'voice_auto') || null
      : null;
    const autoMark = autoSpeaker && liveLabel ? (
      <AutoMark
        data-testid="qnote-speaker-auto"
        title={t('page.speaker.autoTip', { sim: (autoSpeaker.match_similarity ?? 0).toFixed(2), defaultValue: '목소리 프로필로 인식됨 · 유사도 {{sim}}' }) as string}
      >{t('page.speaker.auto', '자동')}</AutoMark>
    ) : null;

    // 문장 단위 화자 변경 (utterance 기반)
    const uttId = block.segments[0]?.utteranceId;
    const renderAssignBtn = () => {
      if (!speakerAssignAllowed || !uttId) return null;
      // 현재 블록에 이미 지정된 화자 이름 (팝오버에서 제외하기 위해)
      const currentSpeaker = speakerCtx.speakers.find((s) => s.id === block.speakerRowId);
      const currentSpeakerName = currentSpeaker?.participant_name || null;
      const currentIsSelf = currentSpeaker?.is_self ?? false;
      return (
        <SpeakerAssignWrap>
          <SpeakerAssignBtn
            onClick={(e: React.MouseEvent) => {
              e.stopPropagation();
              setSpeakerPopoverFor((prev) => (prev === block.id ? null : block.id));
            }}
          >
            ▾
          </SpeakerAssignBtn>
          {speakerPopoverFor === block.id && (
            <SpeakerPopover
              currentSpeakerName={currentSpeakerName}
              currentIsSelf={currentIsSelf}
              participants={activeSession?.participants || []}
              onClose={() => setSpeakerPopoverFor(null)}
              onAssignName={async (name) => {
                const sess = activeSessionRef.current;
                if (!sess) return;
                setAssignSaving(true);
                try {
                  await reassignUtteranceSpeaker(sess.id, uttId, { participant_name: name });
                  await refreshActiveSession();
                  setSpeakerPopoverFor(null);
                } finally {
                  setAssignSaving(false);
                }
              }}
              onAssignSelf={async () => {
                const sess = activeSessionRef.current;
                if (!sess) return;
                setAssignSaving(true);
                try {
                  await reassignUtteranceSpeaker(sess.id, uttId, { is_self: true });
                  await refreshActiveSession();
                  setSpeakerPopoverFor(null);
                } finally {
                  setAssignSaving(false);
                }
              }}
              disabled={assignSaving}
              // 이 화자 전체에 사람 붙이기 · 이름 지우기 — 생성자만(서버도 write=생성자만 받는다)
              {...(activeSession && String(activeSession.user_id) === String(user?.id) && block.speakerRowId != null ? {
                loadCandidates: () => getSpeakerCandidates(activeSession.id),
                onPickPerson: async (userId: number) => {
                  setAssignSaving(true);
                  try {
                    await matchSpeaker(activeSession.id, block.speakerRowId as number, { matched_user_id: userId });
                    await refreshActiveSession();
                    setSpeakerPopoverFor(null);
                  } finally { setAssignSaving(false); }
                },
                onClearName: async () => {
                  setAssignSaving(true);
                  try {
                    await matchSpeaker(activeSession.id, block.speakerRowId as number, { clear: true });
                    await refreshActiveSession();
                    setSpeakerPopoverFor(null);
                  } finally { setAssignSaving(false); }
                },
              } : {})}
            />
          )}
        </SpeakerAssignWrap>
      );
    };

    // 내 질문은 카드 아님 — 두 녹음 방식 같은 규칙(서버 live.py `not is_self` 와 같은 술어).
    //   대면(마이크)은 화자를 «나» 로 지정하기 전까지는 모르므로 모든 질문이 카드이고, 카드의 [내가 한 질문] 으로
    //   그 화자를 나로 지정하면 일반 발화로 내려간다(2026-12-08 «내 역할» · Fable). 직접 입력한 질문은 늘 카드.
    const showAsQuestion = block.kind === 'question' && (block.isManual || !isSelfSpeaker);

    if (showAsQuestion) {
      const questionUttId = block.segments[0]?.utteranceId;
      const ad = questionUttId ? answerData[questionUttId] : undefined;
      const hasReadyAnswer = questionUttId ? answerReadySet.has(questionUttId) : false;
      const hasAnswer = ad && !ad.loading && ad.answer && !ad.error;
      const isCollapsed = ad?.collapsed ?? false;
      const isEditing = editingQuestionId === questionUttId;
      // 카드에 보일 질문 = AI 정리문(있으면) — 답도 그 문장으로 찾았다. 고치면(editedQuestion) 그것이 이긴다.
      const qi = questionUttId ? questionInterp[questionUttId] : undefined;
      const shownQuestion = displayQuestion(originalText, qi);

      const fetchTranslation = (sessId: number, uttId: number, answerText: string) => {
        if (!translateOn) return;   // #241 — 번역 OFF 세션은 자동 번역을 부르지 않는다
        translateAnswer(sessId, answerText)
          .then((res) => {
            if (res.translation) {
              setAnswerData((prev) => {
                const cur = prev[uttId];
                if (!cur) return prev;
                return { ...prev, [uttId]: { ...cur, answer_translation: res.translation } };
              });
            }
          })
          .catch(() => {});
      };

      // edited — 사용자가 고친(합친) 문장. 아니면 서버가 AI 정리문으로 찾는다.
      const doSearch = async (searchText: string, edited = false) => {
        if (!questionUttId || !activeSessionRef.current) return;
        const sessId = activeSessionRef.current.id;

        setAnswerData((prev) => ({ ...prev, [questionUttId]: { ...prev[questionUttId], loading: true, error: undefined, collapsed: false } }));

        // 수정 안 한 질문이면 캐시 시도
        if (!edited) {
          try {
            const cached = await getCachedAnswer(sessId, questionUttId);
            setAnswerData((prev) => ({
              ...prev,
              [questionUttId]: {
                ...prev[questionUttId],
                tier: cached.answer_tier || 'cached',
                answer: cached.answer,
                loading: false,
                collapsed: false,
              },
            }));
            fetchTranslation(sessId, questionUttId, cached.answer);
            return;
          } catch { /* 캐시 없음 */ }
        }

        try {
          const result = await findAnswer(sessId, searchText, questionUttId, edited);
          // 찾는 사이 질문이 바뀌었으면(되돌리기·다시 고침) 늦게 온 답은 버린다(Fable 2차 비차단 ①).
          const nowEdited = answerDataRef.current[questionUttId]?.editedQuestion;
          if ((edited ? searchText : undefined) !== nowEdited) return;
          if (result.tier === 'none') {
            setAnswerData((prev) => ({
              ...prev,
              [questionUttId]: { ...prev[questionUttId], answer: t('page.question.notFound'), tier: 'none', loading: false, collapsed: false },
            }));
          } else {
            setAnswerData((prev) => ({
              ...prev,
              [questionUttId]: {
                ...prev[questionUttId],
                tier: result.tier,
                answer: result.answer || '',
                answer_translation: result.answer_translation || undefined,
                loading: false,
                collapsed: false,
              },
            }));
            if (result.answer && !result.answer_translation) {
              fetchTranslation(sessId, questionUttId, result.answer);
            }
          }
        } catch (err) {
          setAnswerData((prev) => ({
            ...prev,
            [questionUttId]: { ...prev[questionUttId], error: mapApiError(err, tErr), loading: false },
          }));
        }
      };

      const handleBtnClick = () => {
        if (!questionUttId) return;
        if (ad?.loading) return;
        if (hasAnswer) {
          // 답변 있음 → 접기/펼치기 토글
          setAnswerData((prev) => ({
            ...prev,
            [questionUttId]: { ...prev[questionUttId], collapsed: !isCollapsed },
          }));
        } else {
          // 답변 없음 → 검색
          if (ad?.editedQuestion) doSearch(ad.editedQuestion, true);
          else doSearch(shownQuestion);
        }
      };

      // 질문 텍스트 수정 시작
      const startEdit = () => {
        if (!questionUttId) return;
        setEditingQuestionId(questionUttId);
      };

      // 질문 텍스트 번역 (편집/합침 시 재계산) — 기존 translate-answer 엔드포인트 재사용
      const retranslateQuestion = async (sessId: number, uttId: number, text: string) => {
        if (!translateOn) return;   // #241 — OFF 면 질문 편집·합침 때 번역 줄이 되살아나면 안 된다
        try {
          const res = await translateAnswer(sessId, text);
          setAnswerData((prev) => ({
            ...prev,
            [uttId]: { ...prev[uttId], editedTranslation: res.translation || '' },
          }));
        } catch { /* 실패 시 기존 segment 번역이 폴백으로 표시됨 */ }
      };

      const commitEdit = (newText: string) => {
        if (!questionUttId) return;
        setEditingQuestionId(null);
        const trimmed = newText.trim();
        if (!trimmed || trimmed === shownQuestion) {
          // 원본과 같거나 빈 값 → 수정 취소, editedQuestion/editedTranslation 제거 · 서버의 고친 문장·답도 되돌린다
          if (ad?.editedQuestion && activeSessionRef.current) {
            resetQuestionEdit(activeSessionRef.current.id, questionUttId).catch(() => {});
            setAnswerData((prev) => ({ ...prev, [questionUttId]: {} }));
            return;
          }
          setAnswerData((prev) => {
            const cur = { ...prev[questionUttId] };
            delete cur.editedQuestion;
            delete cur.editedTranslation;
            return { ...prev, [questionUttId]: cur };
          });
          return;
        }
        // 수정됨 → 기존 답변+번역 클리어 + 새 질문으로 자동 번역 + 자동 검색
        setAnswerData((prev) => ({
          ...prev,
          [questionUttId]: { editedQuestion: trimmed },
        }));
        if (activeSession) {
          retranslateQuestion(activeSession.id, questionUttId, trimmed);
        }
        doSearch(trimmed, true);
      };

      // 다음 블록 텍스트 합치기 (다음 블록은 숨김 처리)
      const handleMergeNext = () => {
        if (!questionUttId) return;
        const nextBlock = visibleBlocks[blockIndex + 1];
        if (!nextBlock) return;
        const nextText = joinText(nextBlock.segments);
        if (!nextText) return;
        const currentText = ad?.editedQuestion || originalText;
        const merged = currentText + ' ' + nextText;
        const prevMergedIds = ad?.mergedBlockIds || [];
        setAnswerData((prev) => ({
          ...prev,
          [questionUttId]: {
            ...prev[questionUttId],
            editedQuestion: merged,
            editedTranslation: undefined,  // 다시 계산하도록 초기화
            answer: undefined,
            answer_translation: undefined,
            tier: undefined,
            mergedBlockIds: [...prevMergedIds, nextBlock.id],
          },
        }));
        if (activeSession) {
          retranslateQuestion(activeSession.id, questionUttId, merged);
        }
        doSearch(merged, true);
      };

      // 합친 블록 분리 — 숨김 해제 + 질문 원본 복귀
      const handleUnmerge = () => {
        if (!questionUttId) return;
        if (activeSessionRef.current) resetQuestionEdit(activeSessionRef.current.id, questionUttId).catch(() => {});
        setAnswerData((prev) => {
          const cur = { ...prev[questionUttId] };
          delete cur.editedQuestion;
          delete cur.editedTranslation;
          delete cur.mergedBlockIds;
          delete cur.answer;
          delete cur.answer_translation;
          delete cur.tier;
          delete cur.collapsed;
          return { ...prev, [questionUttId]: cur };
        });
      };

      const hasNextBlock = blockIndex + 1 < visibleBlocks.length;
      const mergedCount = ad?.mergedBlockIds?.length || 0;
      // «내 역할» 배지 — 카드가 누구 질문인지 적는다(2026-12-08 Fable): 답하는 쪽 = «답할 질문»(빨강) · 듣는 쪽 = «들린 질문»(회색 —
      //   답을 찾아도 회색 그대로: 빨강 = 내가 답할 것) · 직접 입력 = 역할과 상관없이 «입력한 질문»(«내 질문» 은 «노트에게 묻기» 묶음 이름).
      //   역할은 지금 값 — 이미 받은 답은 역할이 바뀌어도 그대로 보인다.
      const roleBadgeKind = block.isManual ? 'manual' : (myRole === 'listen' ? 'heard' : 'toAnswer');
      const roleBadgeText = roleBadgeKind === 'manual' ? t('page.question.manualBadge', '입력한 질문')
        : roleBadgeKind === 'heard' ? t('page.question.roleBadge.heard', '들린 질문')
        : t('page.question.roleBadge.toAnswer', '답할 질문');
      const heardCard = roleBadgeKind === 'heard';
      // 대면 + 화자가 «나» 가 아닌 카드 — 내가 물은 질문이면 한 번 눌러 그 화자를 나로(기존 화자 지정과 같은 API)
      const canMarkMine = myRole === 'answer' && isMicMode && !block.isManual && block.speakerRowId != null
        && !isSelfSpeaker && isNoteOwner && speakerAssignAllowed;
      const markMine = () => {
        if (block.speakerRowId == null) return;
        const count = blocks.filter((b) => b.kind === 'question' && !b.isManual && b.speakerRowId === block.speakerRowId).length;
        setMarkMineAsk({ speakerRowId: block.speakerRowId, count: Math.max(1, count) });
      };

      return (
        <QuestionCard key={block.id} $heard={heardCard} data-answered={hasAnswer ? '1' : '0'} data-testid="qnote-question-card" data-role-badge={roleBadgeKind} data-block-id={block.id}>
          <QuestionLeadCol>
            {liveLabel && <SpeakerInline $self={isSelfSpeaker}>{liveLabel}</SpeakerInline>}{autoMark}
            {renderAssignBtn()}
          </QuestionLeadCol>
          <QuestionBodyCol>
            <QuestionTopRow>
              <ManualBadge $tone={heardCard ? 'muted' : 'accent'} data-testid="qnote-question-role-badge">{roleBadgeText}</ManualBadge>
              {isEditing ? (
                <QuestionEditInput
                  defaultValue={ad?.editedQuestion ?? shownQuestion}
                  autoFocus
                  onBlur={(e) => commitEdit(e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (isEnterAction(e)) { e.preventDefault(); commitEdit(e.currentTarget.value); }
                    if (e.key === 'Escape') {
                      setEditingQuestionId(null);
                    }
                  }}
                />
              ) : (
                <QuestionOriginal data-q-text onClick={startEdit} title={t('page.header.editTitleHint')} style={{ cursor: 'text' }}>
                  {ad?.editedQuestion || shownQuestion}
                  {ad?.editedQuestion && <EditedMark>{t('page.question.editedMark')}</EditedMark>}
                  {mergedCount > 0 && <MergedBadge>{t('page.question.mergedBadge', { count: mergedCount })}</MergedBadge>}
                </QuestionOriginal>
              )}
              <QuestionTopActions>
                {hasNextBlock && !isEditing && (
                  <MergeNextBtn onClick={handleMergeNext} title={t('page.question.mergeNextTitle')}>+</MergeNextBtn>
                )}
                {mergedCount > 0 && !isEditing && (
                  <UnmergeBtn onClick={handleUnmerge} title={t('page.question.unmergeTitle')}>{t('page.question.unmergeLabel')}</UnmergeBtn>
                )}
                {canMarkMine && !isEditing && (
                  <MarkMineBtn type="button" onClick={markMine} disabled={assignSaving} data-testid="qnote-question-mark-mine"
                    title={t('page.question.markMineTitle', '이 사람이 나예요 — 이 화자의 질문에는 답을 찾지 않아요') as string}>
                    <UserIcon size={12} />{t('page.question.markMine', '내 질문이에요')}
                  </MarkMineBtn>
                )}
                <InlineTime>{block.timestamp}</InlineTime>
                {hasAnswer ? (
                  <CollapseBtn onClick={handleBtnClick}>
                    {isCollapsed ? t('page.question.showAnswer') : t('page.question.hideAnswer')}
                  </CollapseBtn>
                ) : activeSession && String(activeSession.user_id) === String(user?.id) && (
                  // 답변 찾기는 쓰기(owner_only) — 공유받아 보는 사람에게는 눌러도 403 인 버튼을 보이지 않는다
                  <FindAnswerBtn
                    onClick={handleBtnClick}
                    disabled={ad?.loading}
                    $ready={hasReadyAnswer}
                    $quiet={heardCard}
                    data-testid="qnote-question-find"
                  >
                    {heardCard ? t('page.question.findAnswerListen', '답 찾기') : t('page.question.findAnswer')}
                  </FindAnswerBtn>
                )}
              </QuestionTopActions>
            </QuestionTopRow>
            {!isEditing && !ad?.editedQuestion && <QuestionInterpLine original={originalText} qi={qi} />}
            {!isEditing && (ad?.editedQuestion ? (
              ad?.editedTranslation !== undefined ? (
                ad.editedTranslation ? (
                  <QuestionTranslation>{ad.editedTranslation}</QuestionTranslation>
                ) : null
              ) : translateOn ? (
                <QuestionTranslation style={{ fontStyle: 'italic', color: '#94a3b8' }}>
                  {t('page.question.translating')}
                </QuestionTranslation>
              ) : null
            ) : ((hasAny || translationFailed) && (
              <QuestionTranslation>
                {translatedText}
                {translationFailed ? <TranslationFailedMark spaced={hasAny} /> : !allTranslated && <PendingHint> ...</PendingHint>}
              </QuestionTranslation>
            )))}
            {hasAnswer && !isCollapsed && (
              <AnswerPanel>
                <AnswerTierBadge $tier={ad.tier || 'general'}>
                  {ad.tier === 'priority' ? t('page.question.tier.priority') : ad.tier === 'custom' ? t('page.question.tier.custom') : ad.tier === 'session_reuse' ? t('page.question.tier.sessionReuse') : ad.tier === 'generated' ? t('page.question.tier.generated') : ad.tier === 'rag' ? t('page.question.tier.rag') : ad.tier === 'none' ? t('page.question.tier.none') : t('page.question.tier.general')}
                </AnswerTierBadge>
                <AnswerText>{ad.answer}</AnswerText>
                {ad.answer_translation ? (
                  <AnswerTranslation>{ad.answer_translation}</AnswerTranslation>
                ) : (translateOn && ad.tier !== 'none') ? (
                  <AnswerTranslation style={{ fontStyle: 'italic', color: '#94a3b8' }}>{t('page.question.translating')}</AnswerTranslation>
                ) : null}
              </AnswerPanel>
            )}
            {ad?.loading && <AnswerLoading>{t('page.question.searching')}</AnswerLoading>}
            {ad?.error && (
              <AnswerError>
                {ad.error}
                {questionUttId != null && manualRetryRef.current[questionUttId] && (
                  <AnswerRetryBtn type="button" onClick={() => manualRetryRef.current[questionUttId]?.()}>
                    {t('page.manualQuestion.retry', '다시 시도')}
                  </AnswerRetryBtn>
                )}
              </AnswerError>
            )}
          </QuestionBodyCol>
        </QuestionCard>
      );
    }

    return (
      <SpeechBlockWrap key={block.id} $dimmed={allOutOfScope} data-block-id={block.id}>
        {liveLabel && <SpeakerInline $self={isSelfSpeaker}>{liveLabel}</SpeakerInline>}{autoMark}
        {renderAssignBtn()}
        <SpeechTextCol>
          <SpeechRow>
            <SpeechOriginal>{originalText}</SpeechOriginal>
            <InlineTime>{block.timestamp}</InlineTime>
          </SpeechRow>
          {!allOutOfScope && (hasAny || translationFailed) && (
            <SpeechTranslation>
              {translatedText}
              {translationFailed ? <TranslationFailedMark spaced={hasAny} /> : !allTranslated && <PendingHint> ...</PendingHint>}
            </SpeechTranslation>
          )}
        </SpeechTextCol>
      </SpeechBlockWrap>
    );
  };

  // ─── Pending (미완성 문장) 렌더 — 유령 블록 ─────────
  const renderPending = () => {
    if (!pending) return null;
    const originalText = joinText(pending.segments);
    if (!originalText) return null;
    return (
      <PendingBlockWrap>
        <BlockHeader>
          <BlockSpeaker>{pending.speakerLabel}</BlockSpeaker>
          <BlockTime>{formatTime(pending.firstStart)}</BlockTime>
        </BlockHeader>
        <PendingOriginal>{originalText}</PendingOriginal>
      </PendingBlockWrap>
    );
  };

  // ★ 2026-09-18 — 새 노트 메뉴는 **한 벌**이다. 사이드바(전면 화면)와 프로젝트 탭 툴바가 같은 것을 쓴다.
  //   ★ 처음엔 프로젝트 툴바에 버튼만 놓고 메뉴는 사이드바 안에 두었다 — 프로젝트 탭에서는
  //     사이드바를 안 그리므로 **버튼이 눌려도 아무 일이 없는 죽은 컨트롤**이 됐다(Fable 실측:
  //     aria-expanded 는 true 인데 항목이 0개). 프로젝트 안에서 노트를 만들 방법이 사라진
  //     2026-09-13 신고로 그대로 되돌아간 회귀다. memory `feedback_ui_control_sends_nothing`.
  const newNoteMenu = newNoteDropdownOpen ? (
    <NewNoteMenu
      pos={noteAnchor.pos}
      panelRef={noteAnchor.panelRef}
      onMouseLeave={() => setNewNoteDropdownOpen(false)}
      onPick={(kind) => {
        setNewNoteDropdownOpen(false);
        // 녹음 중 새 노트 생성은 activeSession 을 바꿔 심박을 흔든다 → 확인 후에만.
        if (kind === 'memo') guardRecording(() => { void createMemoSession(); });
        else if (kind === 'quick') guardRecording(() => { handleQuickStart(); });
        else if (kind === 'upload') guardRecording(() => setAudioUploadOpen(true));
        else guardRecording(() => openNewMeeting(kind));
      }}
    />
  ) : null;

  return (
    <PanelGridLayout
      $cols={embedded ? '1fr' : (sidebarCollapsed ? '0px 1fr' : `${listWidth}px 1fr`)}
      $bg={embedded ? '#F8FAFC' : undefined}
      data-testid={embedded ? 'qnote-embedded-root' : undefined}
    >
      {/* 리스트 접기/펼치기 — 공통 FloatingPanelToggle(뷰포트 왼쪽 변 플로팅, 전 폭 동일 디자인).
          열림 시 실제 리스트 폭(listWidth)을 offset 으로 넘겨 리스트 안쪽 변에 붙인다. */}
      {/* 프로젝트 탭 안에서는 접기 손잡이를 두지 않는다 — 그 자리는 이미 탭 막대다. */}
      {!embedded && <FloatingPanelToggle
        side="left"
        open={!sidebarCollapsed}
        hideBelow={1024}   /* ≤1024 는 리스트↔본문 드릴다운이라 접기 핸들이 필요 없다 — 화살표만 둥 뜬다 */
        onToggle={() => setSidebarCollapsed((v) => !v)}
        offsetOpen={`${listWidth}px`}
        ariaLabel={(sidebarCollapsed ? t('page.sidebar.expand', '리스트 열기') : t('page.sidebar.collapse', '리스트 접기')) as string}
      />}
      {/* data-testid — 하니스가 "모바일 진입 시 리스트가 보이는가"(#283)를 판정하는 앵커.
          CLAUDE.md 운영안정성 §17: 인터랙티브/판정 대상 요소에 testid 부여. */}
      {/* 운영 #399·#400 — "큐노트는 리스트가 왜 우측까지 다 안열려? … 뒤로갔을 때야."
          $fullOnMobile 은 "지금 무엇을 보고 있나" 를 묻는 판정인데, 여기만 **로드된 세션 상태**를
          봤다. 뒤로가면 URL 은 /notes 로 돌아오지만 activeSession 은 그대로 남아, 목록이
          85vw 오버레이에 머물렀다(Q Mail 은 URL 파라미터를 봐서 정상이었다 — 그래서 "메뉴마다 달라").
          판정 축을 **URL** 로 맞춘다 — 뒤로가기가 바꾸는 것이 바로 그것이다. */}
      {!embedded && <CollapsibleSidebar data-testid="qnote-list" $collapsed={sidebarCollapsed} $w={listWidth} $fullOnMobile={!urlSessionId}>
        <PanelResizeHandle onMouseDown={startListResize} />
        <SidebarHeader data-testid="panel-header">
          <TitleGroup>
            <SidebarTitle>Q note</SidebarTitle>
            <HelpDot askCue={t('page.help.cuePrefill','Q note 의 회의 시작·녹음 모드·답변 찾기·화자 인식이 어떻게 작동하는지 알려줘') as string} topic="qnote">
              {t('page.help.body')}
            </HelpDot>
          </TitleGroup>
          {/* 사이클 N+22 — Irene 요청: NewNoteModal 모달 대신 즉시 드롭다운.
              메모 = 즉시 새 세션 + URL, 음성 = StartMeetingModal (회의 prep). */}
          <SidebarActions>
          <PhoneListSectionsMenu state={listSec} order={['search', 'category']} testId="qnote-list-sections"
            hiddenActive={(!showSearch && !!sessionQuery.trim()) || (!showCategory && categoryFilter !== 'all')} />
          <NewSessionWrap ref={noteAnchor.wrapRef}>
            <NewSessionBtn
              type="button"
              data-testid="qnote-new"
              onClick={() => setNewNoteDropdownOpen(v => !v)}
              title={t('page.newNoteOrMemo', { defaultValue: '새 노트' }) as string}
              aria-label={t('page.newNoteOrMemo', { defaultValue: '새 노트' }) as string}
              aria-expanded={newNoteDropdownOpen}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </NewSessionBtn>
            {newNoteMenu}
          </NewSessionWrap>
          </SidebarActions>
        </SidebarHeader>

        {showSearch && (
        <SearchWrap>
          <SearchBoxCommon
            value={sessionQuery}
            onChange={setSessionQuery}
            placeholder={t('page.sessionSearchPlaceholder') as string}
            width="100%"
          />
        </SearchWrap>
        )}

        {/* 운영 #54 — 분류 필터 칩 (메모·음성 공통). 분류가 하나라도 있을 때만 노출. */}
        {showCategory && sessionCategories.length > 0 && (
          <CatFilterRow>
            <CatChip type="button" $active={categoryFilter === 'all'} onClick={() => setCategoryFilter('all')}>
              {t('page.catAll', { defaultValue: '전체' }) as string}
            </CatChip>
            {sessionCategories.map((c) => (
              <CatChip key={c} type="button" $active={categoryFilter === c} onClick={() => setCategoryFilter(c)}>
                {c}
              </CatChip>
            ))}
          </CatFilterRow>
        )}

        <SessionList>
          {sessions.length === 0 && <EmptySessionMsg>{t('page.emptySessionList')}</EmptySessionMsg>}
          {filteredSessions.map((session) => {
            const isActive = activeSession?.id === session.id;
            const isTextMemo = session.input_type === 'text';
            // «녹음 중» 은 서버가 보는 살아 있는 녹음 연결로 판정한다(Fable M5 — 노트 상태값만 보면 끊긴 녹음도 두 기기에서 «녹음 중»)
            const st = session.recorder_live === true ? 'recording' : (session.status === 'recording' && session.recorder_live === false ? 'paused' : session.status);
            const statusLabel = isTextMemo
              ? t('page.memoStatus', { defaultValue: '메모' })
              : (st === 'recording' ? t('page.sessionStatus.recording') :
                 st === 'processing' ? t('page.sessionStatus.processing') :
                 st === 'failed' ? t('page.sessionStatus.failed') :
                 st === 'paused' ? t('page.sessionStatus.paused') :
                 // ★ 2026-09-07 — 'ended' 를 넣는다. q-note 는 종료된 세션을 'ended' 로도 쓰는데
                 //   (services/database.py:126 "share 활성화 조건: status='ended'") 이 사슬에 없어
                 //   **기본값 '대기' 로 떨어졌다** — 끝난 노트가 목록에서 "대기" 로 보였다.
                 //   CLAUDE.md 2026-08-30 사고와 같은 뿌리이고, 그때 상세 phase 만 고치고
                 //   **목록 라벨은 못 고친 채 남아 있었다**(오늘 코드로 확인).
                 (st === 'completed' || st === 'ended') ? t('page.sessionStatus.completed') :
                 st === 'prepared' ? t('page.sessionStatus.prepared') :
                 // ★ 모르는 값은 **보이게** 렌더한다. '대기' 로 삼키면 다음에 상태가 늘 때
                 //   또 조용히 틀린다(CLAUDE.md "알 수 없는 값은 보이게 렌더").
                 (st ? String(st) : t('page.sessionStatus.pending')));
            // Q Task 파스텔 pill 팔레트와 통일 (bg / fg 2톤)
            const statusStyle: { bg: string; fg: string } = isTextMemo
              ? { bg: '#F0FDFA', fg: '#0F766E' }   // teal — text 메모 표식 (MemoFab 와 같은 톤)
              : (st === 'recording' ? { bg: '#FEE2E2', fg: '#B91C1C' } :
                 st === 'processing' ? { bg: '#FEF3C7', fg: '#92400E' } :
                 st === 'failed' ? { bg: '#FEE2E2', fg: '#B91C1C' } :
                 st === 'paused' ? { bg: '#FEF3C7', fg: '#92400E' } :
                 (st === 'completed' || st === 'ended') ? { bg: '#E2E8F0', fg: '#475569' } :
                 st === 'prepared' ? { bg: '#CCFBF1', fg: '#0F766E' } :
                 { bg: '#F1F5F9', fg: '#64748B' });
            const participants = session.participants || [];
            const participantNames = participants.map((p) => p.name).join(', ');
            // text 메모는 utterance / participants 대신 본문 미리보기
            const memoPreview = isTextMemo ? deriveMemoPreview(session.body, 80) : '';
            return (
              <SessionItem
                key={session.id}
                data-qnote-session={session.id}
                data-qnote-kind={isTextMemo ? 'text' : 'voice'}
                data-qnote-status={session.status || ''}
                $active={isActive}
                onClick={() => handleSessionClick(session.id)}
              >
                <SessionItemRow>
                  <SessionItemTitle><HighlightText text={session.title} query={sessionQuery} /></SessionItemTitle>
                  <SessionStatusBadge style={{ background: statusStyle.bg, color: statusStyle.fg }}>{statusLabel}</SessionStatusBadge>
                  <SessionDelBtn type="button"
                    onClick={(e) => { e.stopPropagation(); setSessionDeleteConfirmId(session.id); }}
                    aria-label="delete"
                    title={t('page.sessionDelete', { defaultValue: '노트 삭제' }) as string}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>
                  </SessionDelBtn>
                </SessionItemRow>
                <SessionItemMeta>
                  <span>{fmtWsDate(session.created_at)}</span>
                  {isTextMemo ? (
                    memoPreview && (
                      <>
                        <Dot>·</Dot>
                        <SessionParticipants>{memoPreview}</SessionParticipants>
                      </>
                    )
                  ) : (
                    <>
                      {session.utterance_count > 0 && (
                        <>
                          <Dot>·</Dot>
                          <span>{t('page.sessionUtteranceCount', { count: session.utterance_count })}</span>
                        </>
                      )}
                      {participantNames && (
                        <>
                          <Dot>·</Dot>
                          <SessionParticipants>{participantNames}</SessionParticipants>
                        </>
                      )}
                    </>
                  )}
                </SessionItemMeta>
              </SessionItem>
            );
          })}
          {sessionsHasMore && (
            <SessMoreWrap>
              <SessMoreBtn type="button" data-testid="qnote-sessions-more" disabled={sessionsLoadingMore} onClick={() => { void loadMoreSessions(); }}>
                {sessionsLoadingMore ? t('page.loadingMore', { defaultValue: '불러오는 중…' }) : t('page.loadMore', { defaultValue: '더 보기' })}
              </SessMoreBtn>
            </SessMoreWrap>
          )}
        </SessionList>

        {sessionDeleteConfirmId !== null && (
          <SessDelBackdrop onClick={() => !sessionDeleting && setSessionDeleteConfirmId(null)}>
            <SessDelDialog onClick={(e) => e.stopPropagation()}>
              <SessDelTitle>{t('page.sessionDeleteTitle', { defaultValue: '이 노트를 삭제할까요?' }) as string}</SessDelTitle>
              <SessDelDesc>{t('page.sessionDeleteDesc', { defaultValue: '발화·문서·QA 등 모든 데이터가 함께 삭제됩니다. 되돌릴 수 없습니다.' }) as string}</SessDelDesc>
              {/* 지우려는 세션이 지금 녹음 중이면 그 사실을 같은 다이얼로그에서 알린다 (팝업 위 팝업 금지) */}
              {getRecorderState()?.sessionId === sessionDeleteConfirmId && (
                <SessDelDesc>{t('page.sessionDeleteRecording', { defaultValue: '이 노트는 녹음 중입니다. 삭제하면 녹음도 함께 중단됩니다.' }) as string}</SessDelDesc>
              )}
              <SessDelActions>
                <SessDelCancel type="button" onClick={() => setSessionDeleteConfirmId(null)} disabled={sessionDeleting}>
                  {t('common.cancel', { defaultValue: '취소' }) as string}
                </SessDelCancel>
                <SessDelConfirm type="button" onClick={() => handleSessionDelete(sessionDeleteConfirmId)} disabled={sessionDeleting}>
                  {sessionDeleting
                    ? (t('common.deleting', { defaultValue: '삭제 중...' }) as string)
                    : (t('common.delete', { defaultValue: '삭제' }) as string)}
                </SessDelConfirm>
              </SessDelActions>
            </SessDelDialog>
          </SessDelBackdrop>
        )}
      </CollapsibleSidebar>}

      {!embedded && viewportNarrow && !sidebarCollapsed && (
        <SidebarBackdrop onClick={() => setSidebarCollapsed(true)} />
      )}

      {/* ★ 프로젝트 탭의 «둘러보기» — 문서·파일·지식 탭과 **같은 공용 껍데기**(ProjBrowse + 툴바 + 카드).
          Q note 자체 화면(접히는 사이드바·자체 머리줄)은 프로젝트 안에서는 쓰지 않는다 —
          그 자리는 이미 탭 막대이고, 탭마다 디자인이 다르면 사용자는 고장으로 읽는다. */}
      {embedded && !urlSessionId && (
        <ProjBrowse data-testid="qnote-proj-browse">
          <AtToolbar>
            <SearchBox width={260} value={sessionQuery} onChange={setSessionQuery}
              placeholder={t('page.sessionSearchPlaceholder', { defaultValue: '노트 검색' }) as string} />
            <AtToolbarRight>
              <NewSessionWrap ref={noteAnchor.wrapRef}>
                <NewSessionBtn type="button" $wide data-testid="qnote-new-proj"
                  onClick={() => setNewNoteDropdownOpen(v => !v)}
                  aria-expanded={newNoteDropdownOpen}
                  title={t('page.newNoteOrMemo', { defaultValue: '새 노트' }) as string}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                  {t('page.newNoteOrMemo', { defaultValue: '새 노트' }) as string}
                </NewSessionBtn>
                {newNoteMenu}
              </NewSessionWrap>
            </AtToolbarRight>
          </AtToolbar>
          {filteredSessions.length === 0 ? (
            <ProjEmpty>{t('page.emptySessionList', { defaultValue: '아직 노트가 없습니다' }) as string}</ProjEmpty>
          ) : (
            <AtGrid>
              {filteredSessions.map((session) => (
                <AtCard key={session.id} data-qnote-session={session.id}
                  onClick={() => handleSessionClick(session.id)}>
                  <AtCardName><HighlightText text={session.title} query={sessionQuery} /></AtCardName>
                  <AtCardMeta>{fmtWsDate(session.created_at)}</AtCardMeta>
                </AtCard>
              ))}
            </AtGrid>
          )}
          {sessionsHasMore && (
            <SessMoreWrap>
              <SessMoreBtn type="button" disabled={sessionsLoadingMore} onClick={() => { void loadMoreSessions(); }}>
                {sessionsLoadingMore ? t('page.loadingMore', { defaultValue: '불러오는 중…' }) : t('page.loadMore', { defaultValue: '더 보기' })}
              </SessMoreBtn>
            </SessMoreWrap>
          )}
        </ProjBrowse>
      )}
      {/* ★ 2026-09-18 — embedded(프로젝트 탭)에서는 **세션을 고른 뒤에만** 본문을 그린다.
          고르기 전에는 아래 ProjBrowse(문서 탭과 같은 껍데기)가 목록을 대신한다. */}
      {(!embedded || !!urlSessionId) && (
      <Panel $grow $last $relative data-panel-main>
        {/* 자체 사이드바 토글 제거 — 공통 PanelEdgeHandle 과 같은 자리에 겹쳐 서로 가리고 있었다
            (닫고 열고 하는 아이콘이 뒤로 숨어버렸다는 지적). 접기 핸들은 레이아웃 레벨 하나로 통일. */}

        {/* 사이클 N+17 — 빈 상태 (메모 작성 중 X + 활성 세션 X).
            활성 text 메모가 있으면 숨김 — eager 생성 시 phase 는 voice 기준 empty 라
            빈 상태(노트 시작 안내)가 메모 에디터 위에 겹쳐 뜨던 회귀 fix (Irene). */}
        {/* 다른 워크스페이스 노트를 주소·옛 탭으로 열었다 — 내용 대신 전환 안내 (WORKSPACE_SCOPE_DESIGN Q6) */}
        {otherWsBizId && !activeSession && !composingMemo && (
          <DetailFallback status="other_workspace" businessId={otherWsBizId} />
        )}
        {phase === 'empty' && !composingMemo && !otherWsBizId && activeSession?.input_type !== 'text' && (
          <SharedEmptyState
            icon={<MicIcon size={36} />}
            title={t('page.empty.title')}
            description={<>{t('page.empty.line1')}<br />{t('page.empty.line2')}</>}
            ctaLabel={t('page.empty.ctaMemo', { defaultValue: '새 메모' }) as string}
            ctaIcon={<PlusIcon size={16} />}
            onCta={async () => {
              try {
                const emptyDoc = { type: 'doc', content: [{ type: 'paragraph' }] };
                const created = await createSession({
                  business_id: Number(businessId),
                  title: 'Untitled',
                  input_type: 'text',
                  body: JSON.stringify(emptyDoc),
                } as any);
                setActiveSession(created);
                setComposingMemo(false);
                setSessions(prev => [created, ...prev]);
                goNote(`/notes/${created.id}`, { replace: true });
              } catch (e) {
                console.warn('[QNote] preCreate failed, falling back to lazy create', e);
                setActiveSession(null);
                setComposingPrefill({ project_id: embedProjectId, client_id: null });
                setComposingMemo(true);
                goNote('/notes', { replace: true });
              }
            }}
            secondaryCtaLabel={t('page.empty.ctaVoice', { defaultValue: '새 음성노트' }) as string}
            onSecondaryCta={() => openNewMeeting('voice')}
          />
        )}

        {/*
          사이클 N+17 — text 메모 풀모드 편집 view.
          composingMemo (신규 빈 메모) OR activeSession.input_type === 'text' (기존 메모 클릭).
          PostEditor (TipTap RichEditor) borderless=false 풀모드 — toolbar + 코드블록 + 서식.
        */}
        {(composingMemo || (activeSession?.input_type === 'text')) && (
          <Suspense fallback={null}>
            <MemoView
              key={composingMemo ? 'new' : `s-${activeSession?.id}`}
              session={composingMemo ? null : (activeSession || null)}
              businessId={businessId ? Number(businessId) : 0}
              prefillProjectId={composingMemo ? composingPrefill.project_id : embedProjectId}
              prefillClientId={composingMemo ? composingPrefill.client_id : null}
              prefillText={composingMemo ? composingText : null}
              onCreated={(s) => { setActiveSession(s); setComposingMemo(false); setComposingText(null); setComposingPrefill({ project_id: embedProjectId, client_id: null }); loadSessions(); goNote(`/notes/${s.id}`, { replace: true }); }}
              onUpdated={(s) => { setActiveSession((prev) => applySessionPatch(prev, s)); setSessions(prev => prev.map(x => x.id === s.id ? { ...x, ...s } : x)); }}
              onDelete={async (id) => {
                await deleteSession(id);
                setSessions(prev => prev.filter(s => s.id !== id));
                setActiveSession(null);
                setComposingMemo(false);
                setPhase('empty');
                goNote('/notes', { replace: true });
              }}
              onClose={() => { setComposingMemo(false); setComposingText(null); setActiveSession(null); goNote('/notes', { replace: true }); }}
            />
          </Suspense>
        )}

        {showRecordingUI && activeSession && activeSession.input_type !== 'text' && (
          <>
            {/* ★ 2026-09-07 — **헤더 접기를 없앴다.**
                Irene: "1줄인 헤더에 왜 접기가 나와? 접으면 아이콘되고 펼치면 글자나오는 버튼 차이
                말고 안보여. 접기를 요청한 건 요약내용이 있을 경우 본문을 볼 수 없기 때문이었어.
                요약이랑 업무추출영역 말한거였어."
                한 줄짜리 헤더를 접어 봐야 라벨이 아이콘이 될 뿐 얻는 세로 공간이 거의 없었다.
                접기는 요약·업무 두 밴드로 옮겼다(위). */}
            {(

              <HeaderBand>
              <MainHeader data-testid="panel-header">
                <HeaderLeft>
                  {/* 표준 뒤로가기 — 좁은 화면에서 목록으로. 버튼은 ≤1024px 에서만 보인다(PanelHeader 계약) */}
                  {showBack && <PanelBackButton always={embedded} onClick={() => panel.goBack()} label={t('page.backToList', { defaultValue: '목록으로' }) as string} />}
                  {editingTitle ? (
                    <SessionTitleInput
                      defaultValue={activeSession.title}
                      autoFocus
                      onBlur={(e) => handleTitleSave(e.currentTarget.value)}
                      onKeyDown={(e) => {
                        if (isEnterAction(e)) { e.preventDefault(); handleTitleSave(e.currentTarget.value); }
                        if (e.key === 'Escape') setEditingTitle(false);
                      }}
                    />
                  ) : (
                    <SessionTitle onClick={() => setEditingTitle(true)} title={t('page.header.editTitleHint')}>
                      {activeSession.title}
                    </SessionTitle>
                  )}
                  <SessionMeta>
                    {meetingLangLabels && <Badge>{meetingLangLabels}</Badge>}
                    {/* 다른 기기가 녹음 중이면 «녹음 대기·일시 중지» 대신 그 사실 하나 (2026-12-10 방 3bdbede9 발견) */}
                    {lockedByOther && phase !== 'recording' && <Badge data-testid="qnote-phase-chip">{t('page.phase.recordingElsewhere')}</Badge>}
                    {phase === 'prepared' && !lockedByOther && <Badge data-testid="qnote-phase-chip">{t('page.phase.prepared')}</Badge>}
                    {phase === 'recording' && <Badge data-testid="qnote-phase-chip">{t('page.phase.recording')}</Badge>}
                    {phase === 'paused' && !lockedByOther && <Badge data-testid="qnote-phase-chip">{t('page.phase.paused')}</Badge>}
                  </SessionMeta>
                </HeaderLeft>
                <HeaderRight>
                  {/* ★ 2026-10-04 (Irene: "상단 버튼이 너무 많은데 길어서 … 상세에서 제목이 제대로 안 보여")
                      설정·종료는 아이콘만(뜻은 title·aria-label), 상담 저장은 한 버튼 — 녹음 중이면 «종료하고 저장할까요?» 를 묻는다.
                      옛 [종료하고 상담 저장] 은 라벨만 있는 버튼이라 1100px 이하에서 라벨이 접히면 **빈 버튼**이 됐다. */}
                  {!windowMode && <OpenNoteWindowButton sessionId={activeSession.id} as={HeaderIconBtn} />}
                  {prepOn && (phase === 'recording' || phase === 'paused') && (
                    <PrepToggleBtn type="button" $on={prepOpen} data-testid="qnote-prep-toggle" aria-pressed={prepOpen}
                      onClick={() => setPrepOpen(!prepOpen)} title={t('prep.toggleHint') as string}>
                      {prep.list.asks_total > 0 ? t('prep.toggleProgress', { done: prep.list.asks_checked, total: prep.list.asks_total }) : t('prep.toggle')}
                    </PrepToggleBtn>
                  )}
                  <HeaderIconBtn type="button" data-testid="qnote-settings" onClick={() => { setEditingSession(true); setShowStartModal(true); }} title={t('page.controls.settings')} aria-label={t('page.controls.settings')}>
                    <SettingsIcon size={16} />
                  </HeaderIconBtn>
                  {/* 글자 버튼이라 $compact(폰에서 36px 정사각으로 접힘)를 쓰지 않는다 — 접히면 글자가 넘친다 */}
                  {canSaveToSale(activeSession) && (
                  <SecondaryBtn data-testid="qnote-save-sale"
                    onClick={() => {
                      if (phase === 'recording' || phase === 'paused') { setConfirmEndSave(true); return; }
                      setSaveToSaleOpen(true);
                    }}
                    title={t('saveToSale.saveOnly', { defaultValue: '상담 저장' }) as string}
                    aria-label={t('saveToSale.saveOnly', { defaultValue: '상담 저장' }) as string}>
                    {t('saveToSale.saveOnly', { defaultValue: '상담 저장' }) as string}
                  </SecondaryBtn>
                  )}
                  {/* 다른 기기가 녹음 중이면 시작·이어하기·종료를 숨긴다 — 입구는 RecorderLockBar [이 기기로 옮겨 녹음] 하나(확인창 뒤).
                      옛날엔 disabled 만 걸어 켜진 색 그대로 보였고, 종료는 남의 녹음을 끝난 노트로 바꿔 버렸다 (2026-12-10) */}
                  {phase === 'prepared' && !lockedByOther && (
                    <PrimaryBtn $compact onClick={() => startRecording()} title={t('page.controls.startRecording')} aria-label={t('page.controls.startRecording')}>
                      <MicIcon size={14} />
                      <BtnLabel>{t('page.controls.startRecording')}</BtnLabel>
                    </PrimaryBtn>
                  )}
                  {phase === 'recording' && (
                    <>
                      {/* «녹음 중» 글자는 제목 옆 상태 칩이 이미 말한다 — 여기는 깜빡이는 점만 */}
                      <RecordingIndicator title={t('page.controls.recordingNow')} aria-label={t('page.controls.recordingNow')}>
                        <RecordDot />
                      </RecordingIndicator>
                      <SecondaryBtn $compact onClick={pauseRecording} title={t('page.controls.pause')} aria-label={t('page.controls.pause')}>
                        <StopIcon size={14} />
                        <BtnLabel>{t('page.controls.pause')}</BtnLabel>
                      </SecondaryBtn>
                    </>
                  )}
                  {phase === 'paused' && !lockedByOther && (
                    <PrimaryBtn $compact onClick={() => startRecording()} title={t('page.controls.resume')} aria-label={t('page.controls.resume')}>
                      <MicIcon size={14} />
                      <BtnLabel>{t('page.controls.resume')}</BtnLabel>
                    </PrimaryBtn>
                  )}
                  {(phase === 'recording' || (phase === 'paused' && !lockedByOther)) && (
                    <HeaderIconBtn type="button" $danger data-testid="qnote-end" onClick={() => { void endMeeting(); }} title={t('page.controls.endMeeting')} aria-label={t('page.controls.endMeeting')}>
                      <PowerIcon size={16} />
                    </HeaderIconBtn>
                  )}
                </HeaderRight>
              </MainHeader>
              </HeaderBand>
            )}

            {/* 참여자 + «내 발화» — 녹음 화면(여기)과 끝난 노트 화면은 서로 배타라 각자 한 번씩 그린다. */}
            {renderParticipantBar()}

            {liveError && <ErrorBar>{liveError}</ErrorBar>}
            {liveNotice && <NoticeBar>{liveNotice}</NoticeBar>}
            <QuotaBar left={quotaLeft} businessId={activeSession?.business_id} onApproved={() => { const stopped = quotaLeft?.seconds === 0; setQuotaLeft(null); if (stopped) void startRecording(); }} />
            {translationGapBar}
            {settingsRestart && phase === 'paused' && (
              <NoticeBar role="status" data-testid="qnote-settings-restart">
                {t('page.notices.settingsRestart', '받아쓰기 언어·어휘 설정이 바뀌어 녹음을 잠시 멈췄어요. [녹음 이어하기]를 누르면 새 설정으로 이어서 녹음해요.')}
              </NoticeBar>
            )}
            {lockedByOther && phase !== 'recording' && otherLock && (
              <RecorderLockBar lock={otherLock} watching={watching} onTakeover={() => startRecording({ takeover: true })} />
            )}

            {(phase === 'prepared' || phase === 'paused') && readiness && (() => {
              // allReady 면 기본 collapsed (한 줄 요약만). 클릭/토글로 펼침.
              // 준비 중이면 항상 펼쳐서 진행 상황 표시.
              const collapsed = readiness.allReady && !readinessExpanded;
              const summary = readiness.allReady
                ? t('page.readiness.summaryReady', {
                    docs: `${readiness.docsIndexed}/${readiness.docsTotal || 0}`,
                    qa: `${readiness.pqEmbedded}/${readiness.pqTotal}`,
                    voc: readiness.keywordsCount,
                  })
                : t('page.readiness.summaryPending', '자료 준비 중...');
              return (
                <ReadinessPanel
                  $ready={readiness.allReady}
                  $collapsed={collapsed}
                  onClick={() => readiness.allReady && setReadinessExpanded((v) => !v)}
                  title={readiness.allReady ? t('page.readiness.toggleTitle', '클릭하여 펼치기/접기') : ''}
                >
                  <ReadinessHeader $collapsed={collapsed}>
                    <ReadinessDot $ready={readiness.allReady} />
                    {collapsed ? summary : (readiness.allReady ? t('page.readiness.allReady', '모든 자료 준비 완료 — 녹음 시작 가능') : t('page.readiness.pending', '자료 준비 중...'))}
                    {readiness.allReady && (
                      <ReadinessToggleHint>{collapsed ? t('page.readiness.expand', '자세히 ▾') : t('page.readiness.collapse', '접기 ▴')}</ReadinessToggleHint>
                    )}
                  </ReadinessHeader>
                  {!collapsed && (
                    <>
                      <ReadinessGrid>
                        <ReadinessItem>
                          <ReadinessLabel>{t('page.readiness.docsLabel', '참고 문서')}</ReadinessLabel>
                          <ReadinessValue $ok={readiness.docsTotal === 0 || readiness.docsIndexed === readiness.docsTotal}>
                            {readiness.docsTotal === 0
                              ? t('page.readiness.docsNone', '없음')
                              : t('page.readiness.docsIndexed', { indexed: readiness.docsIndexed, total: readiness.docsTotal })}
                            {readiness.docsFailed > 0 && <FailedBadge>{t('page.readiness.docsFailed', { count: readiness.docsFailed })}</FailedBadge>}
                          </ReadinessValue>
                        </ReadinessItem>
                        <ReadinessItem>
                          <ReadinessLabel>{t('page.readiness.priorityLabel', '최우선 Q&A')}</ReadinessLabel>
                          <ReadinessValue $ok={readiness.pqTotal === readiness.pqEmbedded}>
                            {readiness.pqTotal === 0 ? t('page.readiness.priorityNone', '없음') : t('page.readiness.priorityEmbedded', { embedded: readiness.pqEmbedded, total: readiness.pqTotal })}
                          </ReadinessValue>
                        </ReadinessItem>
                        <ReadinessItem>
                          <ReadinessLabel>{t('page.readiness.vocabLabel', '어휘사전 (STT 교정)')}</ReadinessLabel>
                          <ReadinessValue $ok={readiness.keywordsCount > 0}>
                            {readiness.keywordsCount > 0 ? t('page.readiness.vocabCount', { count: readiness.keywordsCount }) : t('page.readiness.vocabNone', '미생성')}
                          </ReadinessValue>
                        </ReadinessItem>
                      </ReadinessGrid>
                      <ReadinessHint>
                        {t('page.readiness.hintLine1', '"설정" 버튼에서 자료·Q&A·어휘사전을 확인·편집할 수 있습니다.')}
                        {' '}
                        {t('page.readiness.hintLine2', '인덱싱은 파일 크기에 따라 10초~1분 걸릴 수 있어요.')}
                      </ReadinessHint>
                    </>
                  )}
                </ReadinessPanel>
              );
            })()}

            {prepOn && phase === 'prepared' && !lockedByOther && renderBlocks.length === 0 && (
              <PrepModeNotice captureMode={activeSession.capture_mode} onSwitch={async () => {
                const sid = activeSession.id;
                try {
                  const upd = await updateSession(sid, { capture_mode: 'microphone' });
                  setActiveSession((prev) => applySessionPatch(prev, upd));
                  setPendingConfig((prev) => (prev ? { ...prev, captureMode: 'microphone' } : prev));
                } catch (e) { setLiveError(mapApiError(e, tErr)); }
              }} />
            )}
            {prepOn && phase === 'prepared' && !lockedByOther && renderBlocks.length === 0 && !pending ? (
              <PrepPanel api={prep} session={activeSession} variant="prepare" onAddMaterial={openPrepMaterials} />
            ) : (
            <PrepLiveLayout api={prep} session={activeSession} enabled={prepOn && (phase === 'recording' || phase === 'paused')}
              open={prepOpen} setOpen={setPrepOpen} nowSeconds={prepNowSeconds} onJumpToSeconds={prepJumpToSeconds} onAddMaterial={openPrepMaterials}>
            <Transcript ref={transcriptRef} onScroll={handleTranscriptScroll} data-testid="qnote-transcript">
              {renderBlocks.length === 0 && !pending && phase === 'prepared' && !lockedByOther && (
                <EmptyTranscript>
                  {t('page.prepared.ready')}
                  <br />
                  {t('page.prepared.hint')}
                </EmptyTranscript>
              )}

              {renderBlocks
                .filter((b) => !hiddenBlockIds.has(b.id))
                .filter((b) => selfMode === 'show' || !!b.isManual || !isSelfBlock(b))
                .map((block, idx, arr) => renderBlock(block, idx > 0 ? arr[idx - 1] : null, idx, arr))}
              {renderPending()}

              {(phase === 'recording' || watching) && (
                // 2026-12-08 Irene «미리보기 말고 입력이 제대로 되고 마지막에 잘못되면 그냥 바꾸면» —
                //   말하는 중인 글자를 회색 미리보기 줄이 아니라 **확정 블록과 같은 본문 모양**으로 바로 찍는다.
                //   문장이 끝나면(finalized) 같은 자리에서 블록이 되고, enrichment 의 정제 원문·번역이 마지막에 덮어 고친다.
                //   이 줄만 중간 결과를 구독한다 — 화면 전체는 다시 그리지 않는다(liveInterim.tsx).
                <LiveTypingLine
                  store={interimStore}
                  onChange={stickLiveToBottom}
                  renderIdle={() => (
                    <InterimLine>
                      <InterimDot />
                      {t('page.interim.listening')}
                    </InterimLine>
                  )}
                  renderLive={(liveText, liveTr) => (
                    <SpeechBlockWrap data-testid="qnote-live-typing">
                      <SpeechTextCol>
                        <SpeechOriginal>
                          {liveText}
                          <LiveCaret aria-hidden="true" />
                        </SpeechOriginal>
                        {liveTr && (
                          // 말하는 중 임시 번역 — 확정 블록 번역 줄과 같은 모양. 문장이 끝나면 최종 번역이 덮는다.
                          <SpeechTranslation data-testid="qnote-live-translation">{liveTr}</SpeechTranslation>
                        )}
                      </SpeechTextCol>
                    </SpeechBlockWrap>
                  )}
                />
              )}
            </Transcript>

            {phase !== 'prepared' && activeSession && (
              <NoteAskDock key={activeSession.id} sessionId={activeSession.id} isOwner={String(activeSession.user_id) === String(user?.id)}
                inProgress={phase === 'recording' || phase === 'paused'} listenRole={myRole === 'listen'}
                onSaySubmit={submitManualQuestion} sayBusy={manualSubmitting} resolveJump={resolveAskJump} />
            )}
            </PrepLiveLayout>
            )}
          </>
        )}

        {phase === 'review' && activeSession && activeSession.input_type !== 'text' && (
          <>
            <MainHeader data-testid="panel-header">
              <HeaderLeft>
                {showBack && <PanelBackButton always={embedded} onClick={() => panel.goBack()} label={t('page.backToList', { defaultValue: '목록으로' }) as string} />}
                {editingTitle ? (
                  <SessionTitleInput
                    defaultValue={activeSession.title}
                    autoFocus
                    onBlur={(e) => handleTitleSave(e.currentTarget.value)}
                    onKeyDown={(e) => {
                      if (isEnterAction(e)) { e.preventDefault(); handleTitleSave(e.currentTarget.value); }
                      if (e.key === 'Escape') setEditingTitle(false);
                    }}
                  />
                ) : (
                  <SessionTitle onClick={() => setEditingTitle(true)} title={t('page.header.editTitleHint')}>
                    {activeSession.title}
                  </SessionTitle>
                )}
                <SessionMeta>
                  <Badge>{t('page.phase.review')}</Badge>
                  <Badge>{t('page.sessionUtteranceCount', { count: activeSession.utterance_count })}</Badge>
                </SessionMeta>
              </HeaderLeft>
              <HeaderRight>
                {/* N+88 — Q docs 문서 상세 상단과 통일: 공개 chip + 공유 Primary + IconBtn 클러스터 */}
                {String(activeSession.user_id) === String(user?.id) && (
                  <VisibilityChip
                    data-testid="qnote-visibility-chip"
                    level={(activeSession.visibility as VLevel) || 'L1'}
                    onClick={() => setVisibilityModalOpen(true)}
                  />
                )}
                {visibilityError && <span style={{ fontSize: '0.6875rem', color: '#B91C1C' }}>{visibilityError}</span>}
                {/* 끝난 노트의 [상담 저장] — 녹음 머리줄의 같은 버튼과 같은 문(setSaveToSaleOpen). 2026-10-04 까지 끝난 노트에는
                    이 문이 아예 없었다(Fable 실측 — 머리줄 주석은 «끝난 노트는 [상담 저장]» 이라고 적혀 있었다). */}
                {canSaveToSale(activeSession) && (
                <ReviewSecondaryBtn type="button" data-testid="qnote-save-sale"
                  onClick={() => setSaveToSaleOpen(true)}
                  title={t('saveToSale.saveOnly', { defaultValue: '상담 저장' }) as string}>
                  {t('saveToSale.saveOnly', { defaultValue: '상담 저장' }) as string}
                </ReviewSecondaryBtn>
                )}
                {/* 공유 — Primary (Q docs PrimaryBtn 패턴) */}
                {String(activeSession.user_id) === String(user?.id) && (
                  <ReviewPrimaryBtn type="button" onClick={() => setShareModalOpen(true)} title={t('page.reviewBar.shareTitle', '회의록 공유') as string}>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 4 }}><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                    {t('page.reviewBar.share', '공유')}
                  </ReviewPrimaryBtn>
                )}
                {/* 설정 보기 — IconBtn (가끔 쓰는 액션) */}
                <IconBtn type="button" onClick={() => setSettingsViewOpen(true)} title={t('page.reviewBar.settings', '설정 보기') as string} aria-label={t('page.reviewBar.settings', '설정 보기') as string}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
                </IconBtn>
                {/* 질문 보기 — 아이콘 + 카운트 칩 */}
                <QuestionChip type="button" onClick={() => setQuestionsModal(true)} title={t('page.reviewBar.questions') as string} aria-label={t('page.reviewBar.questions') as string}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                  <IconCount>{(activeSession.detected_questions || []).length}</IconCount>
                </QuestionChip>
                {/* PDF·워드·인쇄 — 문서 상세 ⋯ 와 같은 세 항목 (2026-12-08). 읽을 수 있는 사람이면 누구나(보는 화면을 파일로) */}
                <NoteExportMenu getInput={buildExportInput} businessId={businessId} />
                {!windowMode && <OpenNoteWindowButton sessionId={activeSession.id} as={IconBtn} />}
              </HeaderRight>
            </MainHeader>
            {/* ★ 밴드2 — 이 노트가 **무엇에 속하는가**(분류·태그·프로젝트·고객).
                Irene 2026-09-06: "프로젝트 고객 연결이 이상하게 들어가 있어" / "제목 잘 안보이고".
                여태 이것들이 헤더의 제목 칸(HeaderLeft) 안에 같이 들어가 제목과 폭을 다퉜다 —
                CLAUDE.md 금지 항목(헤더 안에 여러 줄 쌓기) 그대로였다. 상세 두 밴드 계약대로
                제목은 밴드1 에 혼자 두고, 속성은 밴드2 로 내린다. */}
            <NoteMetaBand>
              {/* 넘치면 감기지 않고 가로로 흘린다 — 태그가 늘 때마다 밴드가 두 줄이 되면
                  "상세는 두 밴드" 계약이 데이터에 따라 조용히 깨진다. */}
              <NoteMetaLeft>
                <SessionTaxonomyBar
                  sessionId={activeSession.id}
                  category={activeSession.category ?? null}
                  tags={activeSession.tags ?? null}
                  editable={String(activeSession.user_id) === String(user?.id)}
                  onChange={(patch) => patchTaxonomy(activeSession.id, patch)}
                />
                {/* 프로젝트·고객 연결 — 이게 없어서 회의록이 어느 일의 것인지 남지 않았다.
                    분류·태그와 같은 성격(이 노트가 무엇에 속하는가)이라 같은 줄에 둔다. */}
                {businessId && (
                  <SessionLinkBar
                    session={activeSession}
                    businessId={businessId}
                    editable={String(activeSession.user_id) === String(user?.id)}
                    onChange={(updated) => {
                      // PUT 응답에는 전사·자료·화자가 없다 — 덮어쓰면 화면에서 내용이 사라진다
                      setActiveSession((prev) => applySessionPatch(prev, updated));
                      setSessions((prev) => prev.map((x) => (x.id === updated.id
                        ? { ...x, project_id: updated.project_id, client_id: updated.client_id }
                        : x)));
                    }}
                  />
                )}
              </NoteMetaLeft>
            </NoteMetaBand>

            {/* #383 — 업로드한 녹음이 아직 변환 중일 때. 빈 화면을 내면 "고장" 으로 읽힌다
                (memory feedback_fixed_but_unreachable: 기다림을 고장으로 읽는다).
                ★ 이 자리여야 한다 — 업로드 노트는 phase 가 항상 review 라, liveError 계열이
                  있는 녹음 화면 블록에 넣으면 **영영 렌더되지 않는다**(1차 시도에서 그랬다). */}
            {activeSession.capture_mode === 'upload' && activeSession.status === 'processing' && (
              <NoticeBar>{t('audioUpload.processingNotice')}</NoticeBar>
            )}
            {activeSession.capture_mode === 'upload' && activeSession.status === 'failed' && (
              <ErrorBar>{t('audioUpload.failedNotice')}</ErrorBar>
            )}
            {translationGapBar}

            {/* ★ 2026-11-12 (Irene «녹음하고 요약한 후 스크롤 안되고 멈춰있어») — 요약·업무·녹취를 **한 스크롤 상자**에 담는다.
                여태 요약(약 300px)·업무(최대 320px) 밴드는 고정 높이로 서 있고 녹취만 스스로 스크롤했다 — 요약이 길면
                녹취 칸이 안쪽 여백 높이(144px)까지 눌리고(태블릿·폰은 그것마저 화면 밖, 바깥은 overflow:hidden) 어디를 굴려도
                안 움직였다. 이제 요약·업무는 내리면 위로 지나가고, 직접 질문 줄만 바닥에 남는다. */}
            <ReviewScroll data-testid="qnote-review-scroll">
            {/* N+88 — 인라인 영속 요약. 항상 표시, 비었으면 생성 CTA. */}
            <SummarySection>
              <SummaryHead>
                {/* ★ 2026-09-08 (Irene: "업무추출은 접고 닫고 제대로 될거 아니면 실제 내용을
                    전체보기 있던지 해야하지 않아? 제대로 내용을 볼 수가 없어.")
                    여태 **내용이 없으면 접기 버튼이 비활성**이었다. 그런데 자리를 먹는 것은
                    내용이 아니라 밴드(빈 안내 + 생성 버튼)다 — 접을 수 없으니 폰에서 본문(전사)이
                    계속 밀렸다. 비어 있어도 접을 수 있게 한다. */}
                <SummaryToggle type="button" onClick={toggleSummary}
                  aria-expanded={!summaryCollapsed}>
                  <SummaryCaret $open={!summaryCollapsed} aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
                  </SummaryCaret>
                  <SummaryHeadTitle>{t('page.summary.title', '요약')}</SummaryHeadTitle>
                </SummaryToggle>
                {activeSession.summary_full && (
                  <SummaryActions>
                    {docSaved ? (
                      <SummarySavedRow>
                        <SummarySavedText>{t('page.summary.savedDoc', '문서 저장됨')}</SummarySavedText>
                        <SummaryLink type="button" onClick={() => goMainOr('/docs', navigate)}>{t('page.summary.viewDoc', '보기')}</SummaryLink>
                      </SummarySavedRow>
                    ) : (
                      <SummaryDocBtn type="button" data-testid="qnote-save-doc" onClick={() => { setSummaryError(null); setDocVisMode('summary'); setDocVisOpen(true); }}>
                        {t('page.summary.saveDoc', '문서로 저장')}
                      </SummaryDocBtn>
                    )}
                    <SummaryRegenBtn type="button" onClick={() => setReSummarizeOpen((v) => !v)} disabled={summarizing}>
                      {t('page.summary.regenerate', '재요약')}
                    </SummaryRegenBtn>
                  </SummaryActions>
                )}
              </SummaryHead>
              {reSummarizeOpen && activeSession.summary_full && (
                <ReSummarizeRow>
                  <ReSummarizeInput
                    value={reSummarizeInput}
                    onChange={(e) => setReSummarizeInput(e.target.value)}
                    placeholder={t('page.summary.reInstructionPh', '어떻게 다시 요약할까요? (예: 더 짧게 · 결정사항 위주 · 액션 아이템 강조)') as string}
                    onKeyDown={(e) => { if (isEnterAction(e) && !e.nativeEvent.isComposing) { e.preventDefault(); if (!summarizing) { runSummary(undefined, reSummarizeInput); setReSummarizeOpen(false); setReSummarizeInput(''); } } }}
                  />
                  <SummaryDocBtn type="button" disabled={summarizing} onClick={() => { runSummary(undefined, reSummarizeInput); setReSummarizeOpen(false); setReSummarizeInput(''); }}>
                    {summarizing ? t('page.summary.generating', '생성 중...') : t('page.summary.reSubmit', '다시 요약')}
                  </SummaryDocBtn>
                  <SummaryRegenBtn type="button" onClick={() => { setReSummarizeOpen(false); setReSummarizeInput(''); }}>
                    {t('common.cancel', '취소') as string}
                  </SummaryRegenBtn>
                </ReSummarizeRow>
              )}
              {summaryError && <SummaryError>{summaryError}</SummaryError>}
              {/* ★ 2026-09-07 (Irene: "닫으면 요약 펼치기라는 불필요한 버튼이 나오네.
                  다시 화살표 누르면 되는 건데.") — 접힌 자리에 **또 하나의 버튼**을 두지 않는다.
                  여는 문은 제목 옆 화살표 하나다. 접히면 그냥 접힌 채로 둔다. */}
              {summaryCollapsed ? null : activeSession.summary_full ? (
                (
                <>
                  {(activeSession.summary_key_points || []).length > 0 && (
                    <SummaryPoints>
                      {(activeSession.summary_key_points || []).map((p, i) => <li key={i}>{p}</li>)}
                    </SummaryPoints>
                  )}
                  <SummaryFull>{activeSession.summary_full}</SummaryFull>
                </>
                )
              ) : (
                <SummaryEmpty>
                  <SummaryEmptyText>{t('page.summary.emptyHint', 'AI가 이 회의의 핵심을 요약합니다.')}</SummaryEmptyText>
                  <SummaryGenerateBtn type="button" onClick={() => runSummary()} disabled={summarizing}>
                    {summarizing ? t('page.summary.generating', '생성 중...') : t('page.summary.generate', 'AI 요약 생성')}
                  </SummaryGenerateBtn>
                </SummaryEmpty>
              )}
              {/* 2026-11-20 — 기본 요약은 그대로, 그 아래 «AI 추가 요청»(메일 답장 AI 요청과 같은 흐름). 요약을 접으면 같이 접힌다. */}
              {!summaryCollapsed && (
                <NoteAiRequest
                  key={activeSession.id}
                  sessionId={activeSession.id}
                  value={activeSession}
                  getText={speakerTranscript}
                  summary={activeSession.summary_full}
                  emptyTextMsg={t('page.reviewBar.emptyTranscript') as string}
                  canRequest={String(activeSession.user_id) === String(user?.id)}
                  onChange={(next) => {
                    const sid = activeSession.id;
                    setActiveSession((prev) => (prev && prev.id === sid ? { ...prev, ...next } : prev));
                  }}
                  onSaveDoc={businessId ? () => { setSummaryError(null); setDocVisMode('ai'); setDocVisOpen(true); } : undefined}
                  docSaved={aiDocSavedKey === `${activeSession.id}:${activeSession.ai_request_at || ''}`}
                  onViewDoc={() => goMainOr('/docs', navigate)}
                />
              )}
            </SummarySection>

            {/* 2026-12-14 미팅 준비 — «준비한 것 점검»(나만 보기). 요약과 따로 돈다 — 내 메모는 요약에 섞이지 않는다 */}
            {prepOn && (
              <PrepReview api={prep} resolveJump={resolveAskJump} hasSummary={!!activeSession.summary_full}
                renderPanel={() => <PrepPanel api={prep} session={activeSession} variant="live" />} />
            )}

            {/* N+88 — 업무 추출 (transcript → 후보 → 등록). TaskCandidateCard 통일 재사용.
                ★ 2026-10-15 (Irene: *"업무추출버튼이 두번 나오고 없을 경우 따로 입력하는 Cue에게 말해서 업무 추가하는 입력란이 없어.
                  이메일 우측패널을 참고해서"*) — 2026-09-19 에 따로 얹은 NoteTaskExtract 와 이 칸이 같은 일을 두 번 했다.
                  이 칸 하나로 합치고, 메일 작업대처럼 «못 찾으면 한 줄로 Cue 에게» 입력란(CueTaskBar)을 붙인다. */}
            <TasksSection>
              {/* ★ 2026-09-07 — 요약과 **같은 접기**를 여기에도 둔다.
                  Irene: "접기를 요청한 건 요약내용이 있을 경우 본문을 볼 수 없기 때문이었어.
                  요약이랑 업무추출영역 말한거였어." 본문(전사)을 보려면 이 두 밴드가 접혀야 한다.
                  여는 문은 제목 옆 화살표 하나 — 요약과 같은 컴포넌트를 쓴다(모양이 갈리지 않게). */}
              <SummaryHead>
                <SummaryToggle type="button" onClick={toggleTasksCollapsed}
                  aria-expanded={!tasksCollapsed}>
                  <SummaryCaret $open={!tasksCollapsed} aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
                  </SummaryCaret>
                  <SummaryHeadTitle>{t('page.tasks.title', '업무')}</SummaryHeadTitle>
                </SummaryToggle>
                {/* 메일 작업대·메모와 같은 AI 버튼(모양이 자리마다 갈리지 않게) */}
                <AiAssistButton
                  onClick={noteTasks.extract}
                  loading={noteTasks.extracting}
                  label={noteTasks.extracting ? (t('page.tasks.extracting', '추출 중...') as string) : (t('page.tasks.extract', '업무 추출') as string)}
                  title={t('page.tasks.emptyHint', '회의에서 실행할 업무를 AI가 찾아 후보로 제안합니다.') as string}
                />
              </SummaryHead>
              {noteTasks.error && <SummaryError>{noteTasks.error}</SummaryError>}
              {!tasksCollapsed && noteTasks.notice && <SummaryEmptyText role="status">{noteTasks.notice}</SummaryEmptyText>}
              {tasksCollapsed ? null : noteTasks.candidates.length > 0 ? (
                <TaskCandidateList>
                  {noteTasks.candidates.map((c) => {
                    const cd: CandidateData = {
                      id: c.id,
                      title: c.title,
                      description: c.description,
                      guessed_assignee: c.guessedAssignee ? { user_id: c.guessedAssignee.id, name: c.guessedAssignee.name } : null,
                      guessed_due_date: c.guessed_due_date,
                      similar_task_id: c.similar_task_id,
                    };
                    return (
                      <TaskCandidateCard
                        key={c.id}
                        candidate={cd}
                        members={noteTasks.members}
                        myUserId={user?.id ? Number(user.id) : undefined}
                        onRegister={noteTasks.register}
                        onReject={noteTasks.reject}
                        busy={noteTasks.busy === c.id}
                      />
                    );
                  })}
                </TaskCandidateList>
              ) : (
                !noteTasks.extracting && !noteTasks.notice && !noteTasks.error && <SummaryEmptyText>{t('page.tasks.emptyHint', '회의에서 실행할 업무를 AI가 찾아 후보로 제안합니다.')}</SummaryEmptyText>
              )}
              {!tasksCollapsed && businessId && (
                <TaskQuickAdd data-testid="qnote-task-quickadd">
                  <TaskQuickAddHint>{t('page.tasks.quickAdd', 'AI 가 못 찾은 업무는 Cue 에게 한 줄로 말해 바로 추가하세요.')}</TaskQuickAddHint>
                  <CueTaskBar
                    businessId={Number(businessId)}
                    members={noteTasks.members}
                    projectId={activeSession.project_id ?? null}
                    compact
                  />
                </TaskQuickAdd>
              )}
            </TasksSection>

            {/* N+88 — 참여자/내 발화 모드: 녹음 transcript 바로 위 (요약·업무 아래) */}
            {renderParticipantBar()}

            <ReviewTranscript>
              {renderBlocks.length === 0 && <EmptyTranscript>{t('page.reviewEmpty')}</EmptyTranscript>}
              {renderBlocks
                .filter((b) => !hiddenBlockIds.has(b.id))
                .filter((b) => selfMode === 'show' || !!b.isManual || !isSelfBlock(b))
                .map((block, idx, arr) => renderBlock(block, idx > 0 ? arr[idx - 1] : null, idx, arr))}
            </ReviewTranscript>
            </ReviewScroll>

            <NoteAskDock key={activeSession.id} sessionId={activeSession.id} isOwner={String(activeSession.user_id) === String(user?.id)}
              inProgress={false} listenRole={myRole === 'listen'}
              onSaySubmit={submitManualQuestion} sayBusy={manualSubmitting} resolveJump={resolveAskJump} />
          </>
        )}
      </Panel>
      )}

      <ConfirmDialog
        isOpen={!!markMineAsk}
        onClose={() => setMarkMineAsk(null)}
        onConfirm={() => { void confirmMarkMine(); }}
        variant="warning"
        title={t('page.question.markMineConfirmTitle', '이 화자를 «나» 로 지정할까요?') as string}
        message={t('page.question.markMineConfirmMessage', { count: markMineAsk?.count ?? 1 }) as string}
        confirmText={t('page.question.markMineConfirm', '나로 지정') as string}
      />
      {/* 녹음 보호 — 녹음을 끊는 모든 경로가 이 문을 지난다 (window.confirm 금지) */}
      <ConfirmDialog
        isOpen={confirmEndSave}
        onClose={() => setConfirmEndSave(false)}
        onConfirm={() => { setConfirmEndSave(false); void endMeeting({ thenSaveToSale: true }); }}
        variant="warning"
        title={t('saveToSale.endConfirmTitle', '회의를 종료할까요?') as string}
        message={t('saveToSale.endConfirmMessage', '상담으로 저장하려면 먼저 회의를 종료해야 해요. 종료하면 녹음이 멈추고, 지금까지 기록된 내용으로 상담을 저장합니다.') as string}
        confirmText={t('saveToSale.endConfirm', '종료하고 저장') as string}
      />
      <ConfirmDialog
        isOpen={!!recGuard}
        onClose={() => setRecGuard(null)}
        onConfirm={() => {
          const g = recGuard;
          setRecGuard(null);
          stopRecordingForNavigation();
          g?.run();
        }}
        variant="warning"
        title={t('page.recordingGuard.title', '녹음이 진행 중입니다') as string}
        message={t('page.recordingGuard.message', '이동하면 녹음이 중단됩니다. 지금까지 기록된 내용은 저장되어 있습니다.') as string}
        confirmText={t('page.recordingGuard.confirm', '중단하고 이동') as string}
        cancelText={t('page.recordingGuard.cancel', '녹음 계속하기') as string}
      />

      {/* #383 — 녹음 파일 올려 텍스트로. 서버가 즉시 session_id 를 주고 STT 는 백그라운드라
          모달은 기다리지 않고 닫힌다. 목록의 그 노트가 "처리 중" 으로 서 있다가 완성된다. */}
      {activeSession && businessId && (
        <SaveToSaleModal
          open={saveToSaleOpen}
          onClose={() => setSaveToSaleOpen(false)}
          session={activeSession}
          businessId={Number(businessId)}
          onSessionChange={(updated) => {
            setActiveSession((prev) => applySessionPatch(prev, updated));
            setSessions((prev) => prev.map((x) => (x.id === updated.id ? { ...x, ...updated } : x)));
          }}
        />
      )}

      <AudioUploadModal
        open={audioUploadOpen}
        businessId={businessId ?? 0}
        projectId={embedProjectId}
        userLanguage={user?.language ?? undefined}
        onClose={() => setAudioUploadOpen(false)}
        onUploaded={(sessionId) => {
          // ★ 올리자마자 그 노트를 연다. 목록만 갱신하면 사용자에겐 **아무 반응이 없는 것**으로
          //   보인다 (Irene 2026-08-30: "선택하기 전 화면이 뜨고 아무 반응이 없어").
          void loadSessions();
          openReview(sessionId);   // 목록 클릭과 **같은 단일 착지점** — 따로 만들면 갈라진다
        }}
      />

      <StartMeetingModal
        open={showStartModal && !editingSession}
        presetCaptureMode={startCaptureMode}
        presetTitle={pendingEvent?.title || undefined}
        userLanguage={user?.language ?? undefined}
        onClose={() => { setShowStartModal(false); setPendingEvent(null); }}
        onStart={handleStartMeeting}
      />

      <StartMeetingModal
        open={showStartModal && editingSession}
        editMode
        captureHidden={activeSession?.capture_mode === 'upload'}
        recordingActive={phase === 'recording' || phase === 'paused'}
        userLanguage={user?.language ?? undefined}
        editingSessionId={activeSession?.id}
        initialConfig={activeSession ? {
          title: activeSession.title,
          brief: activeSession.brief || '',
          participants: (activeSession.participants || []).map((p) => ({ name: p.name, role: p.role || '' })),
          meetingLanguages: activeSession.meeting_languages || [],
          translateEnabled: !!activeSession.translate_enabled,
          translationLanguage: activeSession.translation_language || '',
          answerLanguage: activeSession.answer_language || '',
          // 이 자리는 기본값이 web_conference 다(위 toRecordingCaptureMode 와 기본값이 다르므로
          //   헬퍼로 바꾸면 기존 동작이 바뀐다). microphone 만 그대로 두고 나머지는 종전대로 —
          //   upload 도 여기에 묶인다(업로드 노트는 녹음 설정을 쓰지 않는다).
          captureMode: (activeSession.capture_mode === 'microphone' ? 'microphone' : 'web_conference'),
          pastedContext: activeSession.pasted_context || '',
          urls: [],
          priorityQAs: [],
          priorityQACsv: null,
          meetingAnswerStyle: activeSession.meeting_answer_style || '',
          meetingAnswerLength: (activeSession.meeting_answer_length as 'short'|'medium'|'long') || 'medium',
          purpose: activeSession.purpose || '',
          myRole: myRoleOf(activeSession),
        } : undefined}
        onClose={() => { setShowStartModal(false); setEditingSession(false); }}
        onStart={handleSaveSessionEdit}
      />
      {/* 사이클 N+14 — visibility 변경 모달 (통합 컴포넌트 사용) */}
      {/* ★ 세 인자가 모두 빠져 있어 L2 가 구조적으로 불가능했다 (Irene 신고 2026-09-03):
            ① canChooseL2 가 **이미 연결된 세션**만 허용 → 연결할 방법이 없으니 영영 false
            ② projects 가 빈 배열로 하드코딩 → 고를 후보 0개
            ③ onConfirm 이 projectId 를 **안 보냄** → 골라도 백엔드가 project_id_required_for_L2 로 거절
            셋 다 고친다. 정상 사례는 components/Docs/PostsPage.tsx 의 같은 모달 사용부. */}
      {activeSession && (
        <VisibilityChangeModal
          open={visibilityModalOpen}
          current={(activeSession.visibility as VLevel) || 'L1'}
          currentProjectId={activeSession.project_id ?? null}
          canChooseL2
          projects={visProjects}
          onConfirm={async ({ level, projectId }) => {
            setVisibilityError(null);
            try {
              const updated = await changeSessionVisibility(activeSession.id, {
                visibility: level,
                ...(level === 'L2' && projectId ? { project_id: projectId } : {}),
              });
              // 공개 범위 저장 응답에도 전사·자료·화자가 없다 — 덮어쓰면 내용이 사라진다(연결과 같은 계열)
              setActiveSession((prev) => applySessionPatch(prev, updated));
              setSessions((prev) => prev.map((s) => (s.id === updated.id ? { ...s, visibility: updated.visibility, project_id: updated.project_id } : s)));
            } catch (e) {
              // status=recording / external_consent_required 등 backend 에러
              const msg = (e as Error).message;
              setVisibilityError(msg);
              console.warn('[visibility]', msg);
              throw e; // VisibilityChangeModal 이 닫히지 않게 (사용자가 에러 보고 재시도 가능)
            }
          }}
          onClose={() => { setVisibilityModalOpen(false); setVisibilityError(null); }}
        />
      )}

      {activeSession && businessId && (
        <SummaryDocSaveModal open={docVisOpen} businessId={Number(businessId)} session={activeSession} projects={visProjects}
          content={docVisMode === 'ai' ? {
            titleSuffix: t('aiRequest.docTitle', 'AI 요청 결과') as string,
            keyPoints: [],
            full: activeSession.ai_request_result || '',
            fullLabel: (activeSession.ai_request_text || t('aiRequest.docTitle', 'AI 요청 결과')) as string,
          } : undefined}
          onSaved={() => {
            if (docVisMode === 'ai') setAiDocSavedKey(`${activeSession.id}:${activeSession.ai_request_at || ''}`);
            else setDocSaved(true);
          }}
          onError={setSummaryError} onClose={() => setDocVisOpen(false)} />
      )}
      {/* N+42 — 정리하기 분기 모달 (4 액션) */}
      {/* 사이클 N+25 — Q Note 공유 모달 (visibility + share_token 통합) */}
      {shareModalOpen && activeSession && (
        <QNoteShareModal
          open={shareModalOpen}
          sessionId={activeSession.id}
          currentVisibility={(activeSession.visibility as VLevel) || 'L1'}
          hasProject={!!activeSession.project_id}
          shareToken={activeSession.share_token || null}
          sessionTitle={activeSession.title}
          onClose={() => setShareModalOpen(false)}
          onChanged={(next) => {
            setActiveSession((prev) => prev ? { ...prev, visibility: next.visibility, share_token: next.share_token ?? null } : prev);
            setSessions((prev) => prev.map((s) => (s.id === activeSession.id ? { ...s, visibility: next.visibility, share_token: next.share_token ?? null } : s)));
          }}
        />
      )}

      {/* 사이클 N+24 — 질문 목록 모달 (detected_questions read-only) */}
      {questionsModal && activeSession && (
        <ModalBackdrop onClick={() => setQuestionsModal(false)}>
          <ModalCard onClick={(e) => e.stopPropagation()}>
            <ModalHeader>
              <ModalTitle>{t('page.questionsModal.title', '질문 목록')} ({(activeSession.detected_questions || []).length})</ModalTitle>
              <ModalCloseBtn type="button" onClick={() => setQuestionsModal(false)}>×</ModalCloseBtn>
            </ModalHeader>
            <ModalBody>
              {(activeSession.detected_questions || []).length === 0 ? (
                <ModalDim>{t('page.questionsModal.empty', '감지된 질문이 없습니다.')}</ModalDim>
              ) : (
                (activeSession.detected_questions || []).map((q, i) => (
                  <div key={q.id ?? q.utterance_id ?? i} style={{ padding: '12px 0', borderBottom: '1px solid #E2E8F0' }}>
                    {q.question_text && <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#0F172A', marginBottom: 6 }}>{q.question_text}</div>}
                    {q.answer_text && <div style={{ fontSize: '0.75rem', color: '#475569', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{q.answer_text}</div>}
                  </div>
                ))
              )}
            </ModalBody>
          </ModalCard>
        </ModalBackdrop>
      )}

      {/* 사이클 N+24 — 회의 설정 read-only 보기 (종료 후 어떻게 설정했는지 확인) */}
      {settingsViewOpen && activeSession && (
        <ModalBackdrop onClick={() => setSettingsViewOpen(false)}>
          <ModalCard onClick={(e) => e.stopPropagation()}>
            <ModalHeader>
              <ModalTitle>{t('page.settingsView.title', '회의 설정')}</ModalTitle>
              <ModalCloseBtn type="button" onClick={() => setSettingsViewOpen(false)}>×</ModalCloseBtn>
            </ModalHeader>
            <ModalBody>
              <SettingsViewRow><SettingsViewLabel>{t('page.settingsView.brief', '회의 안내')}</SettingsViewLabel><SettingsViewValue>{activeSession.brief || '—'}</SettingsViewValue></SettingsViewRow>
              <SettingsViewRow><SettingsViewLabel>{t('page.settingsView.participants', '참여자')}</SettingsViewLabel><SettingsViewValue>{(activeSession.participants || []).map((p) => p.role ? `${p.name} (${p.role})` : p.name).join(', ') || '—'}</SettingsViewValue></SettingsViewRow>
              <SettingsViewRow><SettingsViewLabel>{t('page.settingsView.meetingLanguages', '회의 언어')}</SettingsViewLabel><SettingsViewValue>{(activeSession.meeting_languages || []).map((c) => getLanguageByCode(c)?.label || c).join(' · ') || '—'}</SettingsViewValue></SettingsViewRow>
              <SettingsViewRow><SettingsViewLabel>{t('page.settingsView.translationLanguage', '번역 언어')}</SettingsViewLabel><SettingsViewValue>{activeSession.translation_language ? (getLanguageByCode(activeSession.translation_language)?.label || activeSession.translation_language) : '—'}</SettingsViewValue></SettingsViewRow>
              <SettingsViewRow><SettingsViewLabel>{t('page.settingsView.answerLanguage', '답변 언어')}</SettingsViewLabel><SettingsViewValue>{activeSession.answer_language ? (getLanguageByCode(activeSession.answer_language)?.label || activeSession.answer_language) : '—'}</SettingsViewValue></SettingsViewRow>
              <SettingsViewRow><SettingsViewLabel>{t('page.settingsView.answerStyle', '답변 스타일')}</SettingsViewLabel><SettingsViewValue>{activeSession.meeting_answer_style || '—'}</SettingsViewValue></SettingsViewRow>
              <SettingsViewRow><SettingsViewLabel>{t('page.settingsView.answerLength', '답변 길이')}</SettingsViewLabel><SettingsViewValue>{activeSession.meeting_answer_length || '—'}</SettingsViewValue></SettingsViewRow>
              <SettingsViewRow><SettingsViewLabel>{t('page.settingsView.context', '회의 컨텍스트')}</SettingsViewLabel><SettingsViewValue>{activeSession.pasted_context || '—'}</SettingsViewValue></SettingsViewRow>
              <SettingsViewEditBtn type="button" onClick={() => { setSettingsViewOpen(false); setEditingSession(true); setShowStartModal(true); }}>
                {t('page.settingsView.edit', '설정 수정하기')}
              </SettingsViewEditBtn>
            </ModalBody>
          </ModalCard>
        </ModalBackdrop>
      )}

      {/*
        사이클 N+17 — text 메모는 페이지 안 우측 panel 에서 풀모드 편집 (popup 안 띄움).
        popup 은 우하단 FAB / ⌘+Shift+M 글로벌 quick capture 전용으로 분리.
        양쪽 동기화: popup 작성 후 페이지 진입 시 listMyRecentMemos 자동 갱신.
      */}

      {/* 사이클 N+17 hotfix — Q docs PostAiModal manual mode 패턴 통일 진입 모달 */}
      {newNoteModalOpen && businessId && (
        <NewNoteModal
          open={newNoteModalOpen}
          onClose={() => setNewNoteModalOpen(false)}
          businessId={Number(businessId)}
          onStart={async (kind: ModalNoteKind, opts) => {
            setNewNoteModalOpen(false);
            setComposingPrefill({ project_id: opts.project_id, client_id: opts.client_id });
            if (kind === 'memo') {
              // 사이클 N+17 hotfix — 진입 즉시 빈 메모 row 생성 → URL 즉시 /notes/{id} 갱신.
              // "실시간 저장" UX 원칙 — 사용자가 본문 작성 안 하고 닫으면 MemoView 의 onClose 가
              // isDocEmpty 검사로 자동 delete (양산 차단). createSession 의 default doc 은 빈 paragraph.
              try {
                const emptyDoc = { type: 'doc', content: [{ type: 'paragraph' }] };
                const created = await createSession({
                  business_id: Number(businessId),
                  title: 'Untitled',
                  input_type: 'text',
                  body: JSON.stringify(emptyDoc),
                  ...(opts.project_id ? { project_id: opts.project_id } : {}),
                } as any);
                setActiveSession(created);
                setComposingMemo(false);
                setSessions(prev => [created, ...prev]);
                goNote(`/notes/${created.id}`, { replace: true });
              } catch (e) {
                // 실패 시 옛 흐름 (composing 모드 + 첫 글자 입력 시 POST) 으로 fallback
                console.warn('[QNote] preCreate failed, falling back to lazy create', e);
                setActiveSession(null);
                setComposingMemo(true);
                goNote('/notes', { replace: true });
              }
            } else {
              // 음성 노트 — 옛 흐름: StartMeetingModal 열림. project/client prefill 은 차후 사이클.
              setShowStartModal(true);
            }
          }}
        />
      )}
    </PanelGridLayout>
  );
};

export default QNotePage;

// 사이클 N+24 — review 모드 모달들 (요약 / 질문 / 설정 보기) — 공통 styled
const ModalBackdrop = styled.div`
  position: fixed; inset: var(--pq-popup-top, 0px) 0 0; background: rgba(15, 23, 42, 0.4);
  display: flex; align-items: center; justify-content: center;
  z-index: 100; padding: 24px;
`;
const ModalCard = styled.div`
  background: #FFFFFF; border-radius: 14px;
  width: 100%; max-width: 600px; max-height: 80vh;
  display: flex; flex-direction: column; overflow: hidden;
  box-shadow: 0 24px 48px rgba(15, 23, 42, 0.18);
`;
const ModalHeader = styled.div`
  display: flex; align-items: center; justify-content: space-between;
  padding: 16px 20px; border-bottom: 1px solid #E2E8F0;
`;
const ModalTitle = styled.h3`
  margin: 0; font-size: 1rem; font-weight: 700; color: #0F172A;
`;
const ModalCloseBtn = styled.button`
  width: 28px; height: 28px; border: none; background: transparent;
  border-radius: 6px; cursor: pointer; font-size: 1.25rem; color: #64748B;
  display: inline-flex; align-items: center; justify-content: center;
  &:hover { background: #F1F5F9; color: #0F172A; }
`;
const ModalBody = styled.div`
  padding: 20px; overflow-y: auto; flex: 1; min-height: 0;
`;
const ModalDim = styled.div`color: #64748B; font-size: 0.8125rem; padding: 8px 0;`;
const SettingsViewRow = styled.div`
  display: grid; grid-template-columns: 110px 1fr; gap: 12px;
  padding: 10px 0; border-bottom: 1px solid #F1F5F9;
  &:last-of-type { border-bottom: none; }
`;
const SettingsViewLabel = styled.div`
  font-size: 0.75rem; font-weight: 600; color: #64748B; padding-top: 2px;
`;
const SettingsViewValue = styled.div`
  font-size: 0.8125rem; color: #0F172A; line-height: 1.6; white-space: pre-wrap; word-break: break-word;
`;
const SettingsViewEditBtn = styled.button`
  margin-top: 16px; width: 100%; padding: 10px;
  background: #0F766E; color: #FFFFFF;
  border: none; border-radius: 8px; cursor: pointer;
  font-size: 0.8125rem; font-weight: 600;
  &:hover { background: #115E59; }
`;

// ─────────────────────────────────────────────────────────
// SpeakerPopover — 발화 블록의 [화자 N ▾] 클릭 시 인라인 팝오버
//   참여자/나 선택 시 즉시 적용. 같은 이름/나가 이미 있으면 자동 병합.
// ─────────────────────────────────────────────────────────
interface ParticipantLite {
  name: string;
  role?: string | null;
}

interface SpeakerPopoverProps {
  currentSpeakerName: string | null;
  currentIsSelf: boolean | number;
  participants: ParticipantLite[];
  onClose: () => void;
  onAssignName: (name: string) => Promise<void>;
  onAssignSelf: () => Promise<void>;
  disabled: boolean;
  /** 2026-10-05 목소리 프로필 — 이 **화자 전체**에 사람을 붙인다(세션 생성자만 넘긴다). 없으면 섹션을 그리지 않는다 */
  loadCandidates?: () => Promise<SpeakerCandidate[]>;
  onPickPerson?: (userId: number) => Promise<void>;
  onClearName?: () => Promise<void>;
}

const PeopleList = styled.div`
  display: flex; flex-direction: column; max-height: 180px; overflow-y: auto;
`;

const SpeakerPopover = ({ currentSpeakerName, currentIsSelf, participants, onClose, onAssignName, onAssignSelf, disabled, loadCandidates, onPickPerson, onClearName }: SpeakerPopoverProps) => {
  const { t } = useTranslation('qnote');
  const [customName, setCustomName] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const [people, setPeople] = useState<SpeakerCandidate[] | null>(null);
  const [peopleErr, setPeopleErr] = useState(false);
  useEffect(() => {
    if (!loadCandidates) return;
    let alive = true;
    loadCandidates().then((r) => { if (alive) setPeople(r); }).catch(() => { if (alive) setPeopleErr(true); });
    return () => { alive = false; };
    // 팝오버가 열릴 때 한 번만 — 부모가 매 렌더 새 함수를 넘기므로 deps 에 넣으면 녹음 중 계속 다시 부른다
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const t = window.setTimeout(() => document.addEventListener('click', onDocClick), 0);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('click', onDocClick);
    };
  }, [onClose]);

  // 이미 지정된 화자 제외: 현재 블록의 화자 이름과 같은 참여자는 숨김
  const filteredParticipants = participants.filter(
    (p) => p.name !== currentSpeakerName
  );

  // "나" 버튼: 이미 "나"로 지정된 블록이면 숨김
  const showSelfBtn = !currentIsSelf;

  return (
    // 화자 목록 맨 아래 줄에서 열면 목록 끝에 잘렸다 — body 로 꺼내 공용 자리 계산(2026-10-27 드롭다운 잘림 통합)
    <FloatingMenu><PopoverWrap ref={ref} onClick={(e) => e.stopPropagation()}>
      {onPickPerson && (
        <>
          <PopoverLabel>{t('page.speaker.wholeSpeaker', '이 화자 전체')}</PopoverLabel>
          {people === null && !peopleErr && <PopoverHint>{t('page.speaker.loadingPeople', '불러오는 중…')}</PopoverHint>}
          {peopleErr && <PopoverHint>{t('page.speaker.peopleFailed', '사람 목록을 불러오지 못했어요.')}</PopoverHint>}
          {people && people.length > 0 && (
            <PeopleList data-testid="qnote-speaker-people">
              {people.map((p) => (
                <PopoverBtn key={p.user_id} onClick={() => onPickPerson(p.user_id)} disabled={disabled}>
                  {p.is_me ? t('page.popover.self') : (p.display_name || '—')}
                </PopoverBtn>
              ))}
            </PeopleList>
          )}
          {onClearName && (currentSpeakerName || currentIsSelf) && (
            <PopoverBtn data-testid="qnote-speaker-clear" onClick={onClearName} disabled={disabled}>
              {t('page.speaker.clearName', '이름 지우기')}
            </PopoverBtn>
          )}
          <PopoverDivider />
        </>
      )}
      <PopoverTitle>{t('page.popover.title')}</PopoverTitle>
      {showSelfBtn && (
        <PopoverBtn onClick={onAssignSelf} disabled={disabled} $primary>
          {t('page.popover.self')}
        </PopoverBtn>
      )}
      {filteredParticipants.length > 0 && (
        <>
          <PopoverDivider />
          <PopoverLabel>{t('page.popover.registered')}</PopoverLabel>
          {filteredParticipants.map((p) => (
            <PopoverBtn
              key={p.name}
              onClick={() => onAssignName(p.name)}
              disabled={disabled}
            >
              {p.name}
              {p.role && <PopoverRole>{p.role}</PopoverRole>}
            </PopoverBtn>
          ))}
        </>
      )}
      {!showSelfBtn && filteredParticipants.length === 0 && (
        <PopoverHint>{t('page.popover.hintRegister')}</PopoverHint>
      )}
      <PopoverDivider />
      <PopoverLabel>{t('page.popover.custom')}</PopoverLabel>
      <PopoverInputRow>
        <PopoverInput
          type="text"
          placeholder={t('page.popover.namePlaceholder')}
          value={customName}
          onChange={(e) => setCustomName(e.target.value)}
          onKeyDown={(e) => {
            if (isEnterAction(e) && customName.trim()) {
              onAssignName(customName.trim());
            }
          }}
          disabled={disabled}
          autoFocus
        />
        <PopoverInputBtn
          onClick={() => customName.trim() && onAssignName(customName.trim())}
          disabled={disabled || !customName.trim()}
        >
          {t('page.popover.save')}
        </PopoverInputBtn>
      </PopoverInputRow>
    </PopoverWrap></FloatingMenu>
  );
};

const PopoverWrap = styled.div`
  /* 자리(fixed·위아래·높이)는 FloatingMenu(공용 placeFloating) 가 준다 — 2026-10-27 드롭다운 잘림 통합 */
  min-width: 200px;
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

const PopoverTitle = styled.div`
  font-size: 0.625rem;
  font-weight: 700;
  color: #94a3b8;
  padding: 4px 8px 2px;
  letter-spacing: 0.05em;
  text-transform: uppercase;
`;

const PopoverLabel = styled.div`
  font-size: 0.625rem;
  font-weight: 600;
  color: #94a3b8;
  padding: 2px 8px;
`;

const PopoverHint = styled.div`
  font-size: 0.6875rem;
  color: #94a3b8;
  padding: 6px 8px;
  line-height: 1.4;
`;

const PopoverDivider = styled.div`
  height: 1px;
  background: #f1f5f9;
  margin: 4px 0;
`;

const PopoverBtn = styled.button<{ $primary?: boolean }>`
  text-align: left;
  font-size: 0.8125rem;
  font-weight: ${(p) => (p.$primary ? 700 : 500)};
  color: ${(p) => (p.$primary ? '#0d9488' : '#0f172a')};
  background: ${(p) => (p.$primary ? '#f0fdfa' : 'transparent')};
  border: 1px solid ${(p) => (p.$primary ? '#99f6e4' : 'transparent')};
  border-radius: 6px;
  padding: 8px 10px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;

  &:hover:not(:disabled) { background: ${(p) => (p.$primary ? '#ccfbf1' : '#f8fafc')}; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;

const PopoverRole = styled.span`
  font-size: 0.625rem;
  font-weight: 500;
  color: #94a3b8;
`;

const PopoverInputRow = styled.div`
  display: flex;
  gap: 4px;
  padding: 0 4px 4px;
`;

const PopoverInput = styled.input`
  flex: 1;
  min-width: 0;
  font-size: 0.75rem;
  padding: 6px 8px;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  outline: none;
  color: #0f172a;
  &:focus { border-color: #14b8a6; }
  &:disabled { background: #f1f5f9; }
`;

const PopoverInputBtn = styled.button`
  font-size: 0.6875rem;
  font-weight: 600;
  padding: 6px 10px;
  background: #0d9488;
  color: #fff;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  &:hover:not(:disabled) { background: #0f766e; }
  &:disabled { background: #cbd5e1; cursor: not-allowed; }
`;

// ─────────────────────────────────────────────────────────
// PRIMARY: #14B8A6 #0D9488 #115E59 #F0FDFA #CCFBF1 #99F6E4
// POINT:   #F43F5E #E11D48 #FFF1F2 #FFE4E6 #FECDD3 #9F1239
// NEUTRAL: #FFFFFF #F8FAFC #F1F5F9 #E2E8F0 #CBD5E1 #94A3B8 #64748B #334155 #0F172A
// ─────────────────────────────────────────────────────────

// ★ 좌측 리스트 헤더도 공용 밴드를 상속한다 — 우측 상세 헤더와 **같은 y** 에 밑줄이 서야 한다.
//   2026-09-06 실측: 여기만 `min-height: 60px` 이라 안쪽 32px 버튼 + padding 28 + 밑줄 1 = **61px**,
//   우측 상세는 `height: 60px` 이라 60px — 좌우 회색 선이 1px 어긋나 있었다.
//   (밑줄 색만 다르게 유지한다 — 리스트 쪽은 옅은 #F1F5F9.)
const SidebarHeader = styled(PanelHeaderBar)`
  border-bottom-color: #F1F5F9;
`;

const TitleGroup = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
`;

const SidebarTitle = styled.h1`
  font-size: 1.125rem;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
  letter-spacing: -0.2px;
`;

// 사이클 N+22 — Irene 요청: + 클릭 = 드롭다운 (메모 즉시 / 음성 모달)

// ★ 밴드2 규격 — 12(위) + 36(검색 박스) + 8(아래) + 1(밑줄) = 57.
//   아래 padding 이 12 였어서 **61px**, 우측 상세의 밴드2(57)와 4px 어긋나 있었다
//   (2026-09-06 Fable 실측: 좌 251 / 우 247). 숫자를 바꾸려면 DetailMetaBar 와 함께 바꿀 것.
// 밴드1 자식은 둘(제목 칸 / 액션 칸)만 — 보일 칸 버튼과 새 노트(+)를 한 칸에 묶는다.
const SidebarActions = styled.div`
  display: flex; align-items: center; gap: 6px; flex-shrink: 0;
`;
const SearchWrap = styled.div`
  box-sizing: border-box;
  min-height: 57px;
  padding: 12px 20px 8px;
  border-bottom: 1px solid #F1F5F9;
  flex-shrink: 0;
`;

// 운영 #54 — 분류 필터 칩
const CatFilterRow = styled.div`
  display: flex; flex-wrap: wrap; gap: 6px;
  padding: 0 20px 12px;
  border-bottom: 1px solid #F1F5F9;
  flex-shrink: 0;
`;
const CatChip = styled.button<{ $active: boolean }>`
  padding: 4px 12px; border-radius: 999px; cursor: pointer;
  font-size: 0.75rem; font-weight: ${p => p.$active ? 700 : 500};
  border: 1px solid ${p => p.$active ? '#14B8A6' : '#E2E8F0'};
  background: ${p => p.$active ? '#F0FDFA' : '#FFFFFF'};
  color: ${p => p.$active ? '#0F766E' : '#64748B'};
  &:hover { border-color: #14B8A6; color: #0F766E; }
`;

// [더 보기] — 알림 페이지(NotificationsPage MoreBtn)와 같은 모양
const SessMoreWrap = styled.div` display: flex; justify-content: center; padding: 12px 0 4px; `;
const SessMoreBtn = styled.button`
  padding: 9px 18px; border-radius: 8px; cursor: pointer;
  background: #fff; border: 1px solid #E2E8F0; color: #475569;
  font-size: 0.8125rem; font-weight: 600;
  &:hover:not(:disabled) { background: #F8FAFC; border-color: #CBD5E1; }
  &:disabled { opacity: 0.6; cursor: default; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;

const SessionList = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: 6px 10px 12px;
  &::-webkit-scrollbar { width: 6px; }
  &::-webkit-scrollbar-thumb { background: #E2E8F0; border-radius: 3px; }
`;

const EmptySessionMsg = styled.div`
  padding: 32px 20px;
  text-align: center;
  color: #94A3B8;
  font-size: 0.75rem;
`;

const SessionItem = styled.div<{ $active: boolean }>`
  padding: 10px 12px;
  margin: 2px 0;
  border-radius: 10px;
  cursor: pointer;
  transition: background 0.1s;
  background: ${(p) => (p.$active ? '#F0FDFA' : 'transparent')};
  ${(p) => p.$active && 'box-shadow: inset 3px 0 0 #0D9488;'}
  &:hover {
    ${(p) => !p.$active && 'background: #F8FAFC;'}
  }
`;

const SessionItemRow = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 2px;
`;
const SessionDelBtn = styled.button`
  display: inline-flex; align-items: center; justify-content: center;
  width: 22px; height: 22px;
  background: transparent; border: 1px solid transparent; border-radius: 5px;
  color: #94A3B8; cursor: pointer;
  flex-shrink: 0;
  transition: background 0.15s, border-color 0.15s, color 0.15s;
  &:hover { background: #FEF2F2; border-color: #FECACA; color: #DC2626; }
`;
const SessDelBackdrop = styled.div`
  position: fixed; inset: var(--pq-popup-top, 0px) 0 0; background: rgba(15,23,42,0.4);
  display: flex; align-items: center; justify-content: center; z-index: 1100; padding: 20px;
`;
const SessDelDialog = styled.div`
  background: #fff; border-radius: 12px; max-width: 420px; width: 100%;
  padding: 24px; box-shadow: 0 20px 60px rgba(15,23,42,0.2);
`;
const SessDelTitle = styled.h2`font-size: 1rem; font-weight: 700; color: #0F172A; margin: 0 0 8px;`;
const SessDelDesc = styled.p`font-size: 0.8125rem; color: #64748B; line-height: 1.6; margin: 0 0 20px;`;
const SessDelActions = styled.div`display: flex; gap: 8px; justify-content: flex-end;`;
const SessDelCancel = styled.button`
  padding: 8px 14px; font-size: 0.8125rem; font-weight: 600; color: #475569;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 8px; cursor: pointer;
  &:hover:not(:disabled) { background: #F8FAFC; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
const SessDelConfirm = styled.button`
  padding: 8px 14px; font-size: 0.8125rem; font-weight: 700; color: #fff;
  background: #DC2626; border: none; border-radius: 8px; cursor: pointer;
  &:hover:not(:disabled) { background: #B91C1C; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;

const SessionItemTitle = styled.div`
  ${listRowTitleCss}
  color: #0F172A;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
  min-width: 0;
`;

const SessionStatusBadge = styled.span`
  flex-shrink: 0;
  font-size: 0.625rem;
  font-weight: 600;
  border: none;
  border-radius: 8px;
  padding: 2px 8px;
  white-space: nowrap;
`;

const SessionParticipants = styled.span`
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 120px;
`;

const SessionItemMeta = styled.div`
  font-size: 0.6875rem;
  color: #94A3B8;
  display: flex;
  gap: 6px;
  align-items: center;
`;

const Dot = styled.span`
  color: #cbd5e1;
`;

/* Q Note 사이드바(세션 리스트) 접기 — Q Talk/Secondary 와 동일한 엣지 바 디자인 */

// ★ 공용 PanelHeaderBar 를 상속한다 — 규격을 여기서 다시 쓰지 않는다.
//   2026-09-06: 여태 여기에 규격을 **베껴** 두었고(주석에는 "표준과 같은 자식 계약" 이라고
//   써 있었다) 그 사이 표준이 두 번 고쳐지는 동안 이쪽만 옛 규칙으로 남았다:
//     · ≤640px `flex-direction: column`  — 표준은 2026-08-25 에 row 로 되돌렸다
//       (Irene "버튼 2개뿐인데 2줄"). 좌우 패널의 밑줄이 폰에서만 어긋나 있었다.
//     · `min-height: 0`                  — 표준은 56 하한(제목이 길면 헤더가 같이 자란다)
//   Irene 2026-09-06 "노트는 틀어지네" 가 이것이다.
//   position:relative 는 헤더 접기 손잡이(HeaderEdgeHandle)를 위한 것인데, 손잡이는
//   밴드 **밖**(HeaderBand)으로 옮겼다 — 밴드 안에 두면 `:last-child` 계약을 가로채
//   액션 칸이 flex-shrink 를 잃는다(버튼이 눌려 찌그러지던 자리).
const MainHeader = styled(PanelHeaderBar)`
  /* ★ 제목이 두 줄이 되면 밴드도 같이 자란다 — 고정 60px 이면 둘째 줄이 잘린다.
     하한은 그대로 60(좌우 밑줄 정렬), 위로만 늘어난다. */
  height: auto;
  min-height: 60px;
  align-items: center;
  /* ★ 폰에서만 2행 — **이 화면만의 예외이고, 되돌리지 말 것.**
     Irene 2026-08-25: "제목 제대로 나오고 버튼 나오려면 2행이어야 하겠는데."
     이 화면은 드릴다운이라 옆에 나란히 설 패널이 없다 = 60px 정렬 계약을 지킬 상대가 없다.
     녹음 상태에 따라 액션이 최대 3개(재개·일시정지·종료)까지 붙어서, 한 줄로 두면
     제목 칸이 짜부라진다 — 2026-09-06 실측: 이 예외를 없앴더니 22자 제목이 **84px**(scrollW 286)
     로 눌려 "모눈스터…" 만 남았다(Fable F3). 공용 규격을 상속하되 이 한 줄만 덮는다. */
  @media (max-width: 640px) {
    flex-direction: column;
    align-items: stretch;
    height: auto;
    min-height: 0;
    gap: 8px;
    padding: 10px 12px;
    /* ★ 공용 Bar 의 ≤640 자식 규칙(제목 칸에 flex: 1 1 0)을 **반드시 덮는다**.
       그 규칙은 **가로 배치** 전제다 — 제목 칸이 남는 폭을 채우도록 basis 를 0 으로 둔다.
       세로(column)로 바꾼 이 화면에서 basis 0 은 곧 **높이 0** 이라, 제목이 rect 로는 176×24 인데
       부모가 높이 0 + overflow:hidden 이라 **한 픽셀도 그려지지 않았다**
       (2026-09-06 Fable 재게이트 F3 — 나는 폭만 재고 "고쳤다" 고 보고했다.
        memory feedback_measure_the_screen_not_innertext: 화면은 좌표로, 그리고 **보이는지**까지 재라). */
    > *:not(button):not(:last-child) { flex: 0 0 auto; }
    > *:first-child { width: 100%; }
    > *:last-child { width: 100%; justify-content: flex-end; flex-wrap: wrap; }
  }
`;

// 헤더 밴드 + 접기 손잡이를 함께 감싸는 자리. 손잡이는 absolute 라 레이아웃을 먹지 않는다.
const HeaderBand = styled.div`position: relative;`;

// 노트 상세 밴드2 — 규격은 공용 DetailMetaBar (좌우 패널 밑줄이 같은 y 에서 이어진다).
const NoteMetaBand = styled(DetailMetaBar)`
  justify-content: flex-start;
  gap: 10px;
`;
const NoteMetaLeft = styled.div`
  display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1 1 0;
  overflow-x: auto; scrollbar-width: none;
  &::-webkit-scrollbar { display: none; }
  > * { flex-shrink: 0; }
  /* ★ 밴드 안에서는 **감기지 않는다.** SessionTaxonomyBar 와 SessionLinkBar 는 각자 루트가
     flex-wrap: wrap 이라 그대로 두면 밴드가 두 줄이 된다 — 2026-09-06 실측 **99px**(57 이어야).
     태그가 늘거나 프로젝트·고객 이름이 길수록 더 벌어져, "상세는 두 밴드" 계약이 데이터에
     따라 조용히 깨진다. 넘치면 감지 말고 가로로 흘린다(다른 밴드와 같은 처리). */
  > * { flex-wrap: nowrap; }
  /* 넘쳤다는 신호 — 스크롤바를 숨겼으므로 오른쪽 끝을 흐린다. 안 넘치면 빈 자리에 얹혀 안 보인다. */
  mask-image: linear-gradient(to right, #000 calc(100% - 20px), transparent 100%);
  -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 20px), transparent 100%);
  @media (max-width: 640px) {
    flex-wrap: wrap; overflow-x: visible;
    mask-image: none; -webkit-mask-image: none;
    > * { flex-wrap: wrap; }
  }
`;

/* 수평 엣지 바 — Q Note 헤더 높이 접기 (Q Talk 세로 엣지 바와 같은 디자인, 방향만 가로) */


const BtnLabel = styled.span`
  /* ★ 2026-09-07 — 접히는 폭을 768 → 1100 으로 올렸다. Irene: "버튼들 아이콘으로만 써서
     공간확보하던지 아래에 배치해야 하는지 판단해서 제목 잘리지 않게 보완해줘."
     3컬럼 레이아웃이라 이 패널은 1440px 화면에서도 실폭 600~700px 이다 —
     라벨 3개(재개·일시정지·종료)가 200px 넘게 먹어 제목 칸을 짜부라뜨린다.
     아이콘에는 title·aria-label 이 그대로 붙어 있어 뜻은 사라지지 않는다. */
  @media (max-width: 1100px) {
    display: none;
  }
`;

const IconBtn = styled.button<{ $primary?: boolean; $danger?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  background: ${(p) => p.$primary ? '#14b8a6' : '#ffffff'};
  color: ${(p) => p.$primary ? '#ffffff' : p.$danger ? '#9f1239' : '#475569'};
  border: 1px solid ${(p) => p.$primary ? 'transparent' : p.$danger ? '#fecdd3' : '#e2e8f0'};
  border-radius: 8px;
  cursor: pointer;
  &:hover {
    background: ${(p) => p.$primary ? '#0d9488' : p.$danger ? '#fff1f2' : '#f0fdfa'};
    border-color: ${(p) => p.$primary ? 'transparent' : p.$danger ? '#f43f5e' : '#14b8a6'};
    color: ${(p) => p.$primary ? '#ffffff' : p.$danger ? '#9f1239' : '#0d9488'};
  }
`;

// 녹음 화면 머리줄의 아이콘 버튼 — 같은 줄의 글자 버튼(36px)과 높이를 맞춘다(한 줄 안 컨트롤은 같은 높이)
// 녹음 중 «준비 n/m» — 옆 패널 여닫기(데스크탑). 태블릿·폰은 «다음 물어볼 것» 줄이 문이라 숨긴다(밴드 버튼을 늘리지 않는다 · 11-27)
const PrepToggleBtn = styled.button<{ $on: boolean }>`
  height: 36px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid ${(p) => (p.$on ? '#fecdd3' : '#e2e8f0')};
  background: ${(p) => (p.$on ? '#fff1f2' : '#ffffff')};
  color: ${(p) => (p.$on ? '#be123c' : '#334155')};
  font-size: 0.8125rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  @media (max-width: 1024px) { display: none; }
`;
const HeaderIconBtn = styled(IconBtn)`
  width: 36px;
  height: 36px;
  flex-shrink: 0;
`;

// N+88 — 공유 Primary 버튼 (Q docs PrimaryBtn 패턴 통일)
const ReviewPrimaryBtn = styled.button`
  height: 32px; padding: 0 14px;
  background: #14B8A6; color: #FFFFFF; border: none; border-radius: 8px;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer; white-space: nowrap;
  display: inline-flex; align-items: center;
  transition: background 0.15s;
  &:hover:not(:disabled) { background: #0D9488; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
// 끝난 노트 머리줄의 보조 버튼 — 같은 줄 [공유](32px)와 같은 높이, 색만 보조 톤
const ReviewSecondaryBtn = styled(ReviewPrimaryBtn)`
  background: #FFFFFF; color: #334155; border: 1px solid #E2E8F0;
  &:hover:not(:disabled) { background: #F8FAFC; border-color: #CBD5E1; }  /* 부모의 :hover:not(:disabled) 와 같은 강도로 덮는다 */
`;
// 질문 보기 칩 (아이콘 + 카운트, auto-width)
const QuestionChip = styled.button`
  height: 32px; padding: 0 10px;
  display: inline-flex; align-items: center; gap: 5px;
  background: #FFFFFF; color: #475569;
  border: 1px solid #E2E8F0; border-radius: 8px;
  cursor: pointer; transition: all 0.15s;
  &:hover { border-color: #14B8A6; color: #0D9488; background: #F0FDFA; }
`;
const IconCount = styled.span`
  font-size: 0.75rem; font-weight: 700; color: #0F766E;
`;

const HeaderLeft = styled.div`
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 10px;
  flex-wrap: nowrap;
  min-width: 0;
  flex: 1 1 auto;
  /* ★ 2026-09-07 — 'overflow: hidden' 을 걷었다. 제목이 두 줄로 자라는데 이 칸이
     자르고 있으면 둘째 줄이 안 보인다(= 제목이 여전히 "다 안 나온다"). */
`;

const HeaderRight = styled.div`
  display: flex;
  gap: 8px;
  align-items: center;
  flex-shrink: 0;
`;

const SessionTitle = styled.h2`
  font-size: 1rem;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
  cursor: text;
  /* ★ 2026-08-25 (Irene: "모바일에서 q note 상세 들어가면 상단이 다 깨져서 제목이 세로로 보이고")
     flex item 의 min-width 기본값은 auto(=min-content) 다. nowrap 이 없으면 한국어의 min-content 는
     **한 글자 폭**이라(음절 어디서나 줄바꿈 가능) 옆 버튼 묶음이 폭을 다 가져가는 순간 제목이
     한 글자씩 세로로 쌓인다. 같은 Q Note 안에서도 메모 상세(MemoView Title)와 공통 PanelSubTitle 은
     이 방어가 있어 멀쩡했다 — 음성 세션 헤더만 4월 목업 이후 그 수리를 못 받았다. */
  min-width: 0;
  /* ★ 2026-09-07 (Irene: "제목이 다 안나와. 제목은 상세에서는 다 나와야 해.")
     여태 'nowrap + ellipsis' 라 긴 제목이 "모눈스터…" 로 잘렸다. 상세 화면에서 제목은
     **그 화면이 무엇인지**를 말하는 유일한 글자다 — 자르지 않는다(CLAUDE.md 밴드1 계약:
     "제목 (자르지 않는다)").
     ★ 대신 2026-08-25 회귀(한 글자씩 세로로 쌓임)를 다시 부르지 않아야 한다. 그 원인은
       flex item 의 min-content 가 한국어에서 **한 글자 폭**이라는 것이었다.
       'word-break: keep-all' 이 min-content 를 **어절 단위**로 올려 그 사고를 막는다.
       (nowrap 을 지우는 대신 이 한 줄로 방어한다 — 자르지 않으면서 세로로도 안 쌓인다.) */
  white-space: normal;
  word-break: keep-all;
  overflow-wrap: anywhere;
  line-height: 1.35;
`;

const SessionTitleInput = styled.input`
  font-size: 1rem;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
  border: 1px solid #14b8a6;
  border-radius: 4px;
  padding: 0 4px;
  outline: none;
  background: #f0fdfa;
  min-width: 200px;
  &:focus { border-color: #0d9488; }
  /* 좁은 화면에서 200px 고정은 헤더를 두 번째로 터뜨린다 */
  @media (max-width: 640px) {
    min-width: 0;
    width: 100%;
    flex: 1 1 auto;
  }
`;


const SessionMeta = styled.div`
  display: flex;
  gap: 8px;
  align-items: center;
  flex-shrink: 0;
`;

const Badge = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 10px;
  white-space: nowrap;
  background: #f1f5f9;
  color: #475569;
  border-radius: 12px;
  font-size: 0.75rem;
  font-weight: 500;
`;

const RecordingIndicator = styled.div`
  /* 2026-10-04 — 점만. «녹음 중» 글자는 제목 옆 상태 칩이 말한다(제목 자리를 돌려준다) */
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 32px;
  flex-shrink: 0;
`;

const RecordDot = styled.span`
  width: 8px;
  height: 8px;
  background: #0d9488;
  border-radius: 50%;
  animation: pulse 1.6s ease-in-out infinite;
  @keyframes pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.4; transform: scale(0.85); }
  }
`;

const compactResponsive = `
  @media (max-width: 768px) {
    width: 36px;
    padding: 0;
    gap: 0;
  }
`;

const PrimaryBtn = styled.button<{ $compact?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 36px;
  padding: 0 18px;
  background: #14b8a6;
  color: #ffffff;
  border: none;
  border-radius: 8px;
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
  &:hover:not(:disabled) { background: #0d9488; }
  &:disabled { opacity: .5; cursor: not-allowed; }
  ${(p) => p.$compact ? compactResponsive : ''}
`;

const SecondaryBtn = styled.button<{ $compact?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 36px;
  padding: 0 16px;
  background: #ffffff;
  color: #0d9488;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
  &:hover {
    background: #f0fdfa;
    border-color: #14b8a6;
  }
  ${(p) => p.$compact ? compactResponsive : ''}
`;


const ParticipantBar = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin: 4px 32px 0;
  padding: 4px 10px;
  background: #f8fafc;
  border-radius: 6px;
  font-size: 0.75rem;
`;

const ReadinessPanel = styled.div<{ $ready: boolean; $collapsed: boolean }>`
  margin: ${(p) => (p.$collapsed ? '6px 32px 0' : '12px 32px 0')};
  padding: ${(p) => (p.$collapsed ? '6px 12px' : '14px 18px')};
  background: ${(p) => (p.$ready ? '#f0fdfa' : '#fffbeb')};
  border: 1px solid ${(p) => (p.$ready ? '#99f6e4' : '#fde68a')};
  border-left: 3px solid ${(p) => (p.$ready ? '#0d9488' : '#f59e0b')};
  border-radius: ${(p) => (p.$collapsed ? '6px' : '10px')};
  cursor: ${(p) => (p.$ready ? 'pointer' : 'default')};
  transition: all 0.15s ease;
  &:hover {
    ${(p) => p.$ready && 'background: #ccfbf1;'}
  }
`;

const ReadinessHeader = styled.div<{ $collapsed?: boolean }>`
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: ${(p) => (p.$collapsed ? '0.75rem' : '0.8125rem')};
  font-weight: 700;
  color: #0f172a;
  margin-bottom: ${(p) => (p.$collapsed ? '0' : '10px')};
`;

const ReadinessToggleHint = styled.span`
  margin-left: auto;
  font-size: 0.6875rem;
  font-weight: 500;
  color: #64748b;
`;

const ReadinessDot = styled.span<{ $ready: boolean }>`
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${(p) => (p.$ready ? '#0d9488' : '#f59e0b')};
  ${(p) => !p.$ready && 'animation: pulse 1.2s ease-in-out infinite;'}
  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.4; }
  }
`;

const ReadinessGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  @media (max-width: 768px) { grid-template-columns: 1fr; }
`;

const ReadinessItem = styled.div`
  padding: 8px 12px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
`;

const ReadinessLabel = styled.div`
  font-size: 0.6875rem;
  font-weight: 600;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  margin-bottom: 3px;
`;

const ReadinessValue = styled.div<{ $ok: boolean }>`
  font-size: 0.8125rem;
  font-weight: 600;
  color: ${(p) => (p.$ok ? '#0d9488' : '#d97706')};
  display: flex;
  align-items: center;
  gap: 6px;
`;

const FailedBadge = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  font-size: 0.625rem;
  font-weight: 700;
  color: #ffffff;
  background: #dc2626;
  border-radius: 3px;
`;

const ReadinessHint = styled.div`
  margin-top: 10px;
  font-size: 0.6875rem;
  color: #64748b;
  line-height: 1.5;
`;

const ParticipantBarLabel = styled.span`
  font-size: 0.6875rem;
  font-weight: 600;
  color: #94a3b8;
  letter-spacing: 0.03em;
`;

const SelfModeGroup = styled.div<{ $follow?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: ${(p) => (p.$follow ? '0' : 'auto')};
  padding-left: 8px;
  border-left: 1px solid #e2e8f0;
`;

const SelfModeLabel = styled.span`
  font-size: 0.6875rem;
  color: #64748b;
  margin-right: 4px;
`;

const SelfModeBtn = styled.button<{ $active?: boolean }>`
  font-size: 0.6875rem;
  padding: 3px 8px;
  border-radius: 4px;
  border: 1px solid ${(p) => (p.$active ? '#0d9488' : '#e2e8f0')};
  background: ${(p) => (p.$active ? '#0d9488' : '#ffffff')};
  color: ${(p) => (p.$active ? '#ffffff' : '#64748b')};
  cursor: pointer;
  white-space: nowrap;
  transition: all 120ms;
  &:hover:not(:disabled) {
    border-color: ${(p) => (p.$active ? '#0f766e' : '#cbd5e1')};
  }
  &:disabled { cursor: default; opacity: 0.7; }
  @media (max-width: 640px) {
    /* 폰 — 녹음 중 누르는 조작이라 높이 32px 이상(Fable 완성 점검 7) */
    padding: 7px 10px;
    font-size: 0.75rem;
  }
`;

const MyRoleReadonly = styled.span`
  font-size: 0.6875rem;
  font-weight: 600;
  color: #334155;
  @media (max-width: 640px) { font-size: 0.75rem; }
`;

const MyRoleNotice = styled.div`
  flex-basis: 100%;
  font-size: 0.75rem;
  color: #0f766e;
  padding: 2px 2px 0;
`;

const ParticipantPill = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.75rem;
  font-weight: 500;
  color: #115e59;
  background: #f0fdfa;
  border: 1px solid #ccfbf1;
  border-radius: 12px;
  padding: 3px 10px;
`;

const ParticipantPillRole = styled.span`
  font-size: 0.625rem;
  font-weight: 400;
  color: #64748b;
`;

const ErrorBar = styled.div`
  margin: 12px 32px 0;
  padding: 10px 14px;
  background: #fff1f2;
  color: #9f1239;
  border: 1px solid #fecdd3;
  border-radius: 8px;
  font-size: 0.8125rem;
`;

const NoticeBar = styled.div`
  margin: 12px 32px 0;
  padding: 10px 14px;
  background: #f0fdfa;
  color: #0f766e;
  border: 1px solid #99f6e4;
  border-radius: 8px;
  font-size: 0.8125rem;
  animation: fadeOut 4s forwards;
  @keyframes fadeOut {
    0%, 70% { opacity: 1; }
    100% { opacity: 0; visibility: hidden; }
  }
`;

// N+88 — 인라인 영속 요약 섹션 (review 상단 밴드)
const SummarySection = styled.section`
  flex-shrink: 0;
  padding: 16px 32px;
  border-bottom: 1px solid #E2E8F0;
  background: #F8FAFC;
  @media (max-width: 640px) { padding: 14px 16px; }
`;
const SummaryToggle = styled.button`
  display: inline-flex; align-items: center; gap: 6px;
  padding: 4px 6px; margin-left: -6px;
  background: transparent; border: none; border-radius: 6px;
  cursor: pointer; min-height: 2.25rem;
  &:hover:not(:disabled) { background: #F1F5F9; }
  &:disabled { cursor: default; }
  &:focus-visible { outline: 2px solid #0D9488; outline-offset: 2px; }
`;
const SummaryCaret = styled.span<{ $open: boolean }>`
  /* ★ 2026-09-07 — 옛 '▸' 텍스트는 폰트마다 크기가 달라 아주 작게 보였다
     (Irene: "요약에 이상하게 화살표 작게 나오고"). 이 화살표가 **요약을 여는 유일한 문**이라
     손가락으로 누를 크기(24)와 또렷한 굵기를 갖는다. */
  display: inline-flex; align-items: center; justify-content: center;
  width: 24px; height: 24px; margin-left: -4px;
  color: #64748B;
  svg { width: 1rem; height: 1rem; }
  transition: transform .15s;
  transform: rotate(${p => (p.$open ? '90deg' : '0deg')});
`;

const SummaryHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
`;
const SummaryHeadTitle = styled.h3`
  margin: 0;
  font-size: 0.8125rem;
  font-weight: 700;
  color: #0F172A;
  letter-spacing: -0.2px;
  display: flex;
  align-items: center;
  gap: 8px;
  &::before {
    content: '';
    width: 3px;
    height: 14px;
    background: #14B8A6;
    border-radius: 2px;
  }
`;
const SummaryRegenBtn = styled.button`
  border: 1px solid #E2E8F0;
  background: #FFFFFF;
  color: #475569;
  font-size: 0.75rem;
  font-weight: 600;
  padding: 6px 12px;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s ease;
  &:hover:not(:disabled) { border-color: #CBD5E1; background: #F8FAFC; }
  &:disabled { opacity: 0.5; cursor: default; }
`;
const SummaryActions = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
`;
const SummaryDocBtn = styled.button`
  border: 1px solid #14B8A6;
  background: #F0FDFA;
  color: #0F766E;
  font-size: 0.75rem;
  font-weight: 600;
  padding: 6px 12px;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s ease;
  &:hover:not(:disabled) { background: #CCFBF1; }
  &:disabled { opacity: 0.5; cursor: default; }
`;
const SummarySavedRow = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
`;
const SummarySavedText = styled.span`
  font-size: 0.75rem;
  font-weight: 600;
  color: #0F766E;
`;
const SummaryLink = styled.button`
  border: none;
  background: transparent;
  color: #0D9488;
  font-size: 0.75rem;
  font-weight: 600;
  text-decoration: underline;
  cursor: pointer;
  padding: 0;
`;
const SummaryError = styled.div`
  font-size: 0.75rem;
  color: #B91C1C;
  margin-bottom: 8px;
`;
// N+88 — 재요약 요구사항 입력 row
const ReSummarizeRow = styled.div`
  display: flex; align-items: center; gap: 8px; margin: 4px 0 10px;
  flex-wrap: wrap;
`;
const ReSummarizeInput = styled.input`
  flex: 1; min-width: 200px;
  height: 32px; padding: 0 12px;
  border: 1px solid #CBD5E1; border-radius: 8px;
  font-size: 0.8125rem; color: #0F172A;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
  &::placeholder { color: #94A3B8; }
`;
// 요약 목록·본문 모양은 components/QNote/summaryView 한 곳(공유 링크와 같이 쓴다)
const SummaryEmpty = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
`;
const SummaryEmptyText = styled.div`
  font-size: 0.8125rem;
  color: #64748B;
`;
const SummaryGenerateBtn = styled.button`
  border: none;
  background: #14B8A6;
  color: #FFFFFF;
  font-size: 0.8125rem;
  font-weight: 600;
  padding: 8px 16px;
  border-radius: 8px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s ease;
  &:hover:not(:disabled) { background: #0D9488; }
  &:active:not(:disabled) { background: #0F766E; }
  &:disabled { opacity: 0.6; cursor: default; }
`;

// N+88 — 업무 추출 섹션 (요약 밑 밴드)
const TasksSection = styled.section`
  flex-shrink: 0;
  padding: 16px 32px;
  border-bottom: 1px solid #E2E8F0;
  background: #FFFFFF;
  max-height: 320px;
  overflow-y: auto;
  @media (max-width: 640px) { padding: 14px 16px; }
`;
const TaskCandidateList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;
// 못 찾았을 때 직접 적는 줄 — 메일 작업대 «한 줄 업무 등록» 과 같은 CueTaskBar
const TaskQuickAdd = styled.div`
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
`;
const TaskQuickAddHint = styled.div`
  font-size: 0.75rem;
  color: #94A3B8;
`;

const Transcript = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: 24px 32px 120px;
  display: flex;
  flex-direction: column;
  gap: 18px;
`;

// 다 끝난 노트(review) — 요약·업무·녹취를 함께 굴리는 상자. 녹취는 그 안에서 제 높이대로 선다(스스로 스크롤하지 않음).
const ReviewScroll = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
`;
const ReviewTranscript = styled(Transcript)`
  flex: none;
  overflow: visible;
`;

const EmptyTranscript = styled.div`
  padding: 48px 24px;
  text-align: center;
  color: #94a3b8;
  font-size: 0.875rem;
  line-height: 1.6;
`;

// ─── 직접 질문 입력 바 ─────────────────────────────



// ─── Speech 블록 (평문 transcript) ────────────────
const SpeechBlockWrap = styled.div<{ $dimmed?: boolean }>`
  display: flex;
  align-items: baseline;
  gap: 0;
  opacity: ${(p) => (p.$dimmed ? 0.45 : 1)};
`;

const SpeechTextCol = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
`;

const SpeakerInline = styled.span<{ $self: boolean }>`
  flex-shrink: 0;
  font-size: 0.75rem;
  font-weight: 700;
  color: ${(p) => (p.$self ? '#0d9488' : '#6366f1')};
  margin-right: 6px;
`;

const SpeechRow = styled.div`
  display: flex;
  align-items: baseline;
  gap: 8px;
`;

const InlineTime = styled.span`
  font-size: 0.6875rem;
  color: #cbd5e1;
  white-space: nowrap;
  flex-shrink: 0;
`;

const SpeakerAssignWrap = styled.span`
  position: relative;
  display: inline-flex;
  flex-shrink: 0;
  margin-right: 8px;
`;

const SpeakerAssignBtn = styled.button`
  font-size: 0.6875rem;
  color: #94a3b8;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 4px;
  cursor: pointer;
  padding: 2px 6px;
  white-space: nowrap;
  &:hover { color: #0d9488; border-color: #99f6e4; background: #f0fdfa; }
`;

const BlockHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 2px;
`;

const AutoMark = styled.span`
  display: inline-flex; align-items: center; padding: 1px 5px; line-height: 14px; margin-left: 4px;
  border-radius: 4px; background: #F0FDFA; color: #0F766E; font-size: 0.625rem; font-weight: 700;
  vertical-align: middle; cursor: help;
`;
const BlockSpeaker = styled.span<{ $clickable?: boolean }>`
  font-size: 0.75rem;
  font-weight: 700;
  color: #0d9488;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: ${(p) => (p.$clickable ? '3px 7px' : '0')};
  border-radius: 6px;
  background: ${(p) => (p.$clickable ? '#f0fdfa' : 'transparent')};
  border: ${(p) => (p.$clickable ? '1px solid #99f6e4' : 'none')};
  cursor: ${(p) => (p.$clickable ? 'pointer' : 'default')};
  transition: background 120ms, border-color 120ms;

  &:hover {
    ${(p) => p.$clickable && 'background: #ccfbf1; border-color: #5eead4;'}
  }
`;

const BlockTime = styled.span`
  font-size: 0.6875rem;
  color: #94a3b8;
`;

const SpeechOriginal = styled.div`
  font-size: 0.9375rem;
  color: #0f172a;
  line-height: 1.65;
  word-break: break-word;
`;

const SpeechTranslation = styled.div`
  font-size: 0.8125rem;
  color: #64748b;
  line-height: 1.55;
  word-break: break-word;
`;

// ─── 질문 카드 — 좌측 화자열 + 우측 본문열 (원문·번역·답변 동일 좌측정렬) ─
// 듣는 쪽 카드는 답을 찾아도 회색 그대로(빨강 = 내가 답할 것 · b4a79eb2f 약속) — 답 유무로 배경을 가르지 않는다.
//   2026-12-10 고침: 옛 식 `$heard && !$answered` 는 답을 찾는 순간 흰색이 됐다. 카나리 qnotemyrole ⑥ 이 잰다.
const QuestionCard = styled.div<{ $heard?: boolean }>`
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  gap: 10px;
  background: ${(p) => (p.$heard ? '#f8fafc' : '#ffffff')};
  border: 1px solid ${(p) => (p.$heard ? '#e2e8f0' : '#fecdd3')};
  border-left: 4px solid ${(p) => (p.$heard ? '#94a3b8' : '#f43f5e')};
  border-radius: 10px;
  padding: 12px 16px;
  box-shadow: ${(p) => (p.$heard ? 'none' : '0 1px 3px rgba(244, 63, 94, 0.06)')};
`;

const QuestionLeadCol = styled.div`
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  padding-top: 2px;
`;

const QuestionBodyCol = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

const QuestionTopRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  /* 폰: 배지·버튼 줄 위, 질문 글은 아래 한 줄 전체 — 배지가 생겨 글이 한 낱말 폭으로 접히던 것(2026-12-08 «내 역할») */
  @media (max-width: 640px) {
    flex-wrap: wrap;
    row-gap: 6px;
    & > [data-q-text], & > input { order: 3; flex-basis: 100%; }
  }
`;

const QuestionTopActions = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  margin-left: auto;
`;

const CollapseBtn = styled.button`
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  white-space: nowrap;
  background: #ffffff;
  color: #64748b;
  border: 1px solid #e2e8f0;
  height: 34px;
  padding: 0 14px;
  border-radius: 8px;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 120ms;
  &:hover { background: #f8fafc; color: #475569; border-color: #cbd5e1; }
`;

const QuestionOriginal = styled.div`
  font-size: 0.9375rem;
  font-weight: 600;
  color: #0f172a;
  line-height: 1.55;
  word-break: break-word;
  flex: 1;
`;

const QuestionEditInput = styled.input`
  font-size: 0.9375rem;
  font-weight: 600;
  color: #0f172a;
  line-height: 1.55;
  flex: 1;
  border: 1px solid #f43f5e;
  border-radius: 4px;
  padding: 2px 6px;
  outline: none;
  background: #fff1f2;
  &:focus { border-color: #e11d48; }
`;

const EditedMark = styled.span`
  font-size: 0.6875rem;
  font-weight: 400;
  color: #f43f5e;
  margin-left: 6px;
`;

const ManualBadge = styled.span<{ $tone?: 'accent' | 'muted' }>`
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  font-size: 0.625rem;
  font-weight: 700;
  color: ${(p) => (p.$tone === 'muted' ? '#475569' : '#ffffff')};
  background: ${(p) => (p.$tone === 'muted' ? '#e2e8f0' : '#F43F5E')};
  border-radius: 10px;
  letter-spacing: 0.03em;
  margin-right: 6px;
  flex-shrink: 0;
`;

const MarkMineBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.6875rem;
  font-weight: 600;
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid #99f6e4;
  background: #ffffff;
  color: #0f766e;
  cursor: pointer;
  white-space: nowrap;
  &:hover:not(:disabled) { border-color: #5eead4; background: #f0fdfa; }
  &:focus-visible { outline: 2px solid #14b8a6; outline-offset: 1px; }
  &:disabled { opacity: 0.6; cursor: default; }
`;

const MergeNextBtn = styled.button`
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  border-radius: 4px;
  border: 1px solid #fecdd3;
  background: #fff1f2;
  color: #f43f5e;
  font-size: 0.875rem;
  font-weight: 700;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  &:hover { background: #fecdd3; }
`;

const UnmergeBtn = styled.button`
  flex-shrink: 0;
  height: 22px;
  padding: 0 8px;
  border-radius: 4px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #64748b;
  font-size: 0.6875rem;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  line-height: 1;
  &:hover { background: #f8fafc; color: #475569; border-color: #cbd5e1; }
`;

const MergedBadge = styled.span`
  display: inline-flex;
  align-items: center;
  margin-left: 6px;
  padding: 1px 6px;
  font-size: 0.625rem;
  font-weight: 700;
  color: #9f1239;
  background: #ffe4e6;
  border-radius: 4px;
  vertical-align: middle;
`;

const QuestionTranslation = styled.div`
  font-size: 0.8125rem;
  color: #64748b;
  line-height: 1.5;
  word-break: break-word;
`;

// TranslationPending 제거 — 번역이 없으면 영역 자체를 숨김 (placeholder 대신)

const PendingHint = styled.span`
  color: #cbd5e1;
  font-style: italic;
`;

const FindAnswerBtn = styled.button<{ $ready?: boolean; $quiet?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  white-space: nowrap;
  background: ${(p) => (p.$quiet ? '#ffffff' : p.$ready ? '#e11d48' : '#f43f5e')};
  color: ${(p) => (p.$quiet ? '#475569' : '#ffffff')};
  border: ${(p) => (p.$quiet ? '1px solid #cbd5e1' : 'none')};
  height: 34px;
  padding: 0 14px;
  border-radius: 8px;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 120ms;
  ${(p) => p.$ready && 'animation: pulse-ready 1.5s ease-in-out 2;'}
  &:hover:not(:disabled) { background: ${(p) => (p.$quiet ? '#f1f5f9' : '#e11d48')}; }
  &:disabled {
    background: ${(p) => (p.$quiet ? '#f8fafc' : '#fecdd3')};
    color: ${(p) => (p.$quiet ? '#94a3b8' : '#ffffff')};
    cursor: not-allowed;
  }
  @keyframes pulse-ready {
    0%, 100% { box-shadow: none; }
    50% { box-shadow: 0 0 0 3px rgba(244, 63, 94, 0.3); }
  }
`;

// ─── 답변 표시 패널 ─────
const AnswerPanel = styled.div`
  margin-top: 8px;
  padding: 10px 12px;
  background: #fefce8;
  border: 1px solid #fef08a;
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

const AnswerTierBadge = styled.span<{ $tier: string }>`
  font-size: 0.625rem;
  font-weight: 700;
  color: ${(p) =>
    p.$tier === 'priority' ? '#f43f5e' :
    p.$tier === 'custom' ? '#15803d' :
    p.$tier === 'session_reuse' ? '#0891b2' :
    p.$tier === 'generated' ? '#1d4ed8' :
    p.$tier === 'rag' ? '#9333ea' :
    p.$tier === 'none' ? '#94a3b8' : '#64748b'};
  text-transform: uppercase;
  letter-spacing: 0.04em;
`;

const AnswerText = styled.div`
  font-size: 0.875rem;
  color: #0f172a;
  line-height: 1.6;
  white-space: pre-wrap;
`;

const AnswerTranslation = styled.div`
  font-size: 0.8125rem;
  color: #64748b;
  line-height: 1.55;
  border-top: 1px solid #fef08a;
  padding-top: 6px;
  margin-top: 2px;
`;

const AnswerLoading = styled.div`
  margin-top: 6px;
  font-size: 0.75rem;
  color: #94a3b8;
  font-style: italic;
`;

const AnswerError = styled.div`
  margin-top: 6px;
  font-size: 0.75rem;
  color: #dc2626;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
`;

const AnswerRetryBtn = styled.button`
  padding: 4px 10px;
  font-size: 0.75rem;
  font-weight: 600;
  color: #334155;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  cursor: pointer;
  &:hover { background: #f8fafc; }
`;


// ─── Pending (미완성 문장) 렌더 — 유령 블록 ─────
const PendingBlockWrap = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  opacity: 0.55;
`;

const PendingOriginal = styled.div`
  font-size: 0.9375rem;
  color: #475569;
  line-height: 1.65;
  font-style: italic;
  word-break: break-word;
  &::after {
    content: ' …';
    color: #cbd5e1;
  }
`;

// ─── 라이브 interim 라인 ──────────────────────────
const InterimLine = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 0.875rem;
  color: #94a3b8;
  font-style: italic;
  padding: 4px 0;
`;

// 말하는 중 표시 — 본문 끝의 얇은 깜빡이는 커서(글자는 확정 본문과 같은 모양)
const LiveCaret = styled.span`
  display: inline-block;
  width: 2px;
  height: 1em;
  margin-left: 2px;
  vertical-align: text-bottom;
  background: #14b8a6;
  animation: liveCaretBlink 1s steps(2, start) infinite;
  @keyframes liveCaretBlink {
    to { visibility: hidden; }
  }
`;

const InterimDot = styled.span`
  width: 6px;
  height: 6px;
  background: #cbd5e1;
  border-radius: 50%;
  animation: blink 1.2s ease-in-out infinite;
  @keyframes blink {
    0%, 100% { opacity: 0.3; }
    50% { opacity: 1; }
  }
`;

// 프로젝트 탭 둘러보기의 빈 상태 — 문서 탭과 같은 톤.
const ProjEmpty = styled.div`
  padding: 28px 12px; text-align: center; color: #94A3B8; font-size: 0.8125rem;
`;
