import { useState, useMemo, useRef, useEffect } from 'react';
import styled from 'styled-components';
import { useTranslation, Trans } from 'react-i18next';
import PlanQSelect from '../../components/Common/PlanQSelect';
import { suggestTranslationLang } from './TranslationSameLangBar';
import { QNOTE_PURPOSES, QNOTE_MY_ROLES, defaultMyRoleFor, type QNoteMyRole } from '../../utils/qnotePurpose';
import {
  CloseIcon,
  PlusIcon,
  FileTextIcon,
  UserIcon,
  HelpCircleIcon,
  GlobeIcon,
  ChatIcon,
  NoteIcon,
  BookIcon,
} from '../../components/Common/Icons';
import { CaptureModeBar, SettingCard, MoreSectionTitle, FooterNote } from './startMeetingCards';
import { LANGUAGES, getDefaultLanguageFromBrowser } from '../../constants/languages';
import { webConferenceCapability } from '../../services/audio';
import type { CaptureMode } from '../../services/audio';
import {
  downloadPriorityQATemplate,
  uploadPriorityQAFile,
  getSession,
  listQAPairs,
  deletePriorityQA,
  deletePriorityQAByFile,
  refreshSessionVocabulary,
  getVoiceFingerprints,
  getMultilangEnabled,
} from '../../services/qnote';
import type { QAPair, QNoteDocument } from '../../services/qnote';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { draftStorageKey } from '../../services/draftStore';
import FilePicker, { type FilePickerResult } from '../../components/Common/FilePicker';
import { fetchWorkspaceFiles } from '../../services/files';
import { mapApiError } from '../../utils/apiError';
import { isEnterAction } from '../../utils/imeKey';
import { pickableMembers, type RawMemberRow } from '../../utils/pickableMembers';
import { listWorkspaceClients, type WorkspaceClientRow } from '../../services/qtalk';

interface Props {
  open: boolean;
  userLanguage?: string; // 사용자 프로필 language (회의 시작 시 자동으로 번역 대상 됨)
  // 편집 모드 — 기존 세션 수정. onStart 대신 onSave 가 호출되고 "회의 진행" 버튼이 "저장" 으로 바뀜
  editMode?: boolean;
  initialConfig?: Partial<StartConfig>;
  // 편집 모드에서 세션이 이미 존재하므로 파일 drop/select 시 바로 업로드 가능
  editingSessionId?: number;
  // 새 노트 — + 메뉴(온라인 회의 / 대면 회의)에서 정한 녹음 방식. 초안의 값보다 우선한다(Fable 판정 1).
  presetCaptureMode?: CaptureMode;
  // 일정에서 연 새 노트 — 제목 칸 시작값(초안보다 앞선다 · 2026-12-14 미팅 준비)
  presetTitle?: string;
  // 업로드 노트처럼 녹음 방식이 없는 노트는 녹음 방식 줄을 그리지 않는다.
  captureHidden?: boolean;
  // 편집을 녹음 중(또는 멈춤)에 열었다 — 언어·어휘는 다시 시작해야 먹는다는 것을 미리 알린다(2026-12-08)
  recordingActive?: boolean;
  onClose: () => void;
  /** 편집 저장은 Promise — 실패(던짐)면 창을 닫지 않고 창 안에서 말한다 */
  onStart: (config: StartConfig) => void | Promise<void>;
}

export interface Participant {
  name: string;
  role: string;
}

export interface PriorityQAItem {
  question: string;
  answer: string;
  shortAnswer?: string;
  keywords?: string;
}

export interface StartConfig {
  title: string;
  brief: string;
  participants: Participant[];
  meetingLanguages: string[];
  // #241 — 번역은 명시적으로 켤 때만. 여태 항상 켜져 있어 "다 영어번역이 나와" 가 됐다.
  translateEnabled: boolean;
  translationLanguage: string;
  answerLanguage: string;
  captureMode: CaptureMode;
  documents: File[];
  // 사이클 O4 — 워크스페이스에서 link 한 기존 파일 IDs (재업로드 X)
  workspaceFileIds: number[];
  pastedContext: string;
  urls: string[];
  priorityQAs: PriorityQAItem[];
  priorityQACsv: File | null;
  meetingAnswerStyle: string;
  meetingAnswerLength: 'short' | 'medium' | 'long';
  // 목적 칩(meeting·consultation·lecture·interview·memo·other, '' = 안 고름) — 서버 sessions.purpose.
  //   «상담» 일 때만 [상담 저장] 이 보인다(utils/qnotePurpose). 여태 화면 상태로만 있고 버려졌다.
  purpose: string;
  // «내 역할» — answer(답하는 쪽·기본) / listen(듣는 쪽 — 질문은 표시만, 자동 답 안 함). 서버 sessions.my_role (2026-12-08 Fable)
  myRole: QNoteMyRole;
  // NOTE: STT 보정용 어휘 사전은 서버가 세션 생성 시 자동 추출 (UI 노출 없음)
}

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
const MAX_FILES = 5;
const MAX_TEXT_CHARS = 100_000;

const ACCEPTED_TYPES = ['.pdf', '.docx', '.txt', '.md'];
const ACCEPTED_MIME = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/markdown',
];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// 언어를 PlanQSelect 옵션으로 변환 (텍스트만)
function langToOption() {
  return LANGUAGES.filter((l) => l.deepgram).map((lang) => ({
    value: lang.code,
    label: lang.label,
    description: lang.native !== lang.label ? lang.native : undefined,
  }));
}

// 사용자 모국어 라벨 lookup (Hint 표시용)
function getLanguageLabel(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.label || code;
}

const StartMeetingModal = ({ open, userLanguage, editMode, initialConfig, editingSessionId, presetCaptureMode, presetTitle, captureHidden, recordingActive, onClose, onStart }: Props) => {
  const { t } = useTranslation('qnote');
  const { t: tErr } = useTranslation('errors');
  const effectiveUserLanguage = userLanguage || getDefaultLanguageFromBrowser();
  const [title, setTitle] = useState('');
  const [brief, setBrief] = useState('');
  const [purpose, setPurpose] = useState<string>('');
  const [myRole, setMyRole] = useState<QNoteMyRole>('answer');
  // 역할 칩을 직접 누른 뒤에는 목적을 바꿔도 따라가지 않는다(Fable D3)
  const myRoleTouchedRef = useRef(false);
  const [voiceRegistered, setVoiceRegistered] = useState<boolean | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [pName, setPName] = useState('');
  const [pRole, setPRole] = useState('');
  const [meetingLang, setMeetingLang] = useState<string>('');
  // 다국어 회의(2026-12-08 · docs/QNOTE_MULTILANG_MEETING.md) — 두 번째 언어(없으면 ''). 최대 2개 — 서버도 2개로 자른다.
  const [extraLang, setExtraLang] = useState<string>('');
  const [translationLang, setTranslationLang] = useState<string>(effectiveUserLanguage);
  const [answerLang, setAnswerLang] = useState<string>('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  // #241 — 기본 OFF. 체크해야 번역 언어 셀렉트가 나온다.
  const [translateEnabled, setTranslateEnabled] = useState(false);
  const [captureMode, setCaptureMode] = useState<CaptureMode>('web_conference');
  // «더 정확하게» 카드 — 여러 개 동시에 열린다(아코디언 X). 열 때마다 전부 접힌 채 시작(편집 포함 — Fable 판정 a·b).
  const [openCards, setOpenCards] = useState<Set<string>>(() => new Set());
  const toggleCard = (id: string) => setOpenCards((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const onlineAvailable = useMemo(() => {
    try { return webConferenceCapability.isAvailable(); } catch { return false; }
  }, []);
  const [documents, setDocuments] = useState<File[]>([]);
  // 사이클 O4 — 워크스페이스 파일 link (재업로드 X)
  const [workspaceFileIds, setWorkspaceFileIds] = useState<number[]>([]);
  const [workspaceFileMeta, setWorkspaceFileMeta] = useState<Record<number, { name: string; size: number }>>({});
  const [filePickerOpen, setFilePickerOpen] = useState(false);
  const { user } = useAuth();
  const businessId = user?.business_id ? Number(user.business_id) : null;
  const handleWorkspaceFilePick = async (result: FilePickerResult) => {
    if (!result.existingFileIds || result.existingFileIds.length === 0 || !businessId) return;
    setWorkspaceFileIds(prev => [...new Set([...prev, ...result.existingFileIds!])]);
    try {
      const all = await fetchWorkspaceFiles(businessId);
      setWorkspaceFileMeta(prev => {
        const next = { ...prev };
        for (const id of result.existingFileIds!) {
          const f = all.find(x => x.id === `direct-${id}`);
          if (f) next[id] = { name: f.file_name, size: f.file_size };
        }
        return next;
      });
    } catch { /* skip */ }
  };
  const removeWorkspaceFile = (id: number) => {
    setWorkspaceFileIds(prev => prev.filter(x => x !== id));
    setWorkspaceFileMeta(prev => { const next = { ...prev }; delete next[id]; return next; });
  };
  const [pastedContext, setPastedContext] = useState('');
  const [urls, setUrls] = useState<string[]>([]);
  const [urlInput, setUrlInput] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Priority Q&A (최우선 답변)
  const [priorityQAs, setPriorityQAs] = useState<PriorityQAItem[]>([]);
  const [pqQuestion, setPqQuestion] = useState('');
  const [pqAnswer, setPqAnswer] = useState('');
  const [pqShortAnswer, setPqShortAnswer] = useState('');
  const [pqKeywords, setPqKeywords] = useState('');
  const [priorityCsv, setPriorityCsv] = useState<File | null>(null);
  const [priorityCsvDragging, setPriorityCsvDragging] = useState(false);
  const [priorityCsvUploading, setPriorityCsvUploading] = useState(false);
  const [priorityCsvResult, setPriorityCsvResult] = useState<string | null>(null);
  const priorityCsvInputRef = useRef<HTMLInputElement>(null);

  // 회의별 답변 스타일 + 길이
  const [meetingAnswerStyle, setMeetingAnswerStyle] = useState('');
  const [meetingAnswerLength, setMeetingAnswerLength] = useState<'short' | 'medium' | 'long'>('medium');

  // 초안 자동저장 (localStorage) — 모달 닫아도 입력 보존
  //   ★ 2026-09-11 — 키에 사용자·워크스페이스 축(services/draftStore.draftStorageKey). 옛 키 `qnote_meeting_draft_v1` 은
  //     축이 없어 공용 PC·워크스페이스 전환 때 남의 초안이 복원됐다 — 이관하지 않고 로그인 시 정리된다.
  //     저장 형식은 draftStore v2(`{v:2, value, editedAt}`) — 부팅 만료 청소가 형식을 알아보게.
  const DRAFT_KEY = draftStorageKey('qnote-meeting-start', user?.id, user?.business_id, 'new') || '';
  // 초안 유효 기간 — 24시간. 그 이상 지난 것은 오늘의 의도가 아니다.
  const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
  const [draftRestored, setDraftRestored] = useState(false);
  const hasDraftRef = useRef(false);

  // 편집 모드 — 기존에 저장된 자료 (DB 에서 로드)
  const [existingPriorityQAs, setExistingPriorityQAs] = useState<QAPair[]>([]);
  const [existingDocuments, setExistingDocuments] = useState<QNoteDocument[]>([]);
  const [loadingExisting, setLoadingExisting] = useState(false);

  // 편집 모드 — 어휘사전 (STT 교정용). 서버가 자동 추출한 것 + 사용자 수동 편집
  const [sessionKeywords, setSessionKeywords] = useState<string[]>([]);
  const [keywordInput, setKeywordInput] = useState('');
  const [refreshingVocab, setRefreshingVocab] = useState(false);

  // 본인 음성 핑거프린트 등록 여부 — 미등록이면 본인 자동 인식 불가능 → 배너로 안내

  const allLangOptions = useMemo(() => langToOption(), []);

  // 모달 열릴 때 localStorage 초안 복원 (있으면) 또는 초기화
  useEffect(() => {
    if (!open) {
      setDraftRestored(false);
      return;
    }
    // 먼저 전부 리셋
    setPName('');
    setPRole('');
    setPqQuestion('');
    setPqAnswer('');
    setPqShortAnswer('');
    setPqKeywords('');
    setUrlInput('');
    setFileError(null);
    setIsDragging(false);
    setDocuments([]);
    setPriorityCsv(null);
    setOpenCards(new Set());

    // 편집 모드 — initialConfig 로 채우고 초안 복원 건너뜀
    if (editMode && initialConfig) {
      setTitle(initialConfig.title || '');
      setBrief(initialConfig.brief || '');
      setPurpose(initialConfig.purpose || '');
      setMyRole(initialConfig.myRole === 'listen' ? 'listen' : 'answer');
      myRoleTouchedRef.current = true;
      setParticipants(initialConfig.participants || []);
      setMeetingLang(initialConfig.meetingLanguages?.[0] || '');
      setExtraLang(initialConfig.meetingLanguages?.[1] || '');
      setTranslateEnabled(!!initialConfig.translateEnabled);
      setTranslationLang(initialConfig.translationLanguage || effectiveUserLanguage);
      setAnswerLang(initialConfig.answerLanguage || '');
      setShowAdvanced(true);
      setCaptureMode(initialConfig.captureMode || 'web_conference');
      setPastedContext(initialConfig.pastedContext || '');
      setUrls(initialConfig.urls || []);
      setPriorityQAs(initialConfig.priorityQAs || []);
      setMeetingAnswerStyle(initialConfig.meetingAnswerStyle || '');
      setMeetingAnswerLength(initialConfig.meetingAnswerLength || 'medium');
      hasDraftRef.current = false;
      setDraftRestored(false);

      // 기존 자료를 DB 에서 로드 (documents + priority Q&A + keywords)
      if (editingSessionId) {
        setLoadingExisting(true);
        (async () => {
          try {
            const [sess, pqs] = await Promise.all([
              getSession(editingSessionId),
              listQAPairs(editingSessionId, 'priority'),
            ]);
            setExistingDocuments(sess.documents || []);
            setExistingPriorityQAs(pqs || []);
            setSessionKeywords(Array.isArray(sess.keywords) ? sess.keywords : []);
          } catch (err) {
            console.error('Failed to load existing materials:', err);
          } finally {
            setLoadingExisting(false);
          }
        })();
      }
      return;
    }

    // 신규 생성 모드 — 기존 자료 상태 비움
    setExistingDocuments([]);
    setExistingPriorityQAs([]);
    setSessionKeywords([]);
    setKeywordInput('');

    // 저장된 초안 복원 시도
    try {
      const raw = DRAFT_KEY ? localStorage.getItem(DRAFT_KEY) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        const d = parsed && parsed.v === 2 ? { ...(parsed.value || {}), savedAt: parsed.editedAt } : parsed;
        // ★ 오래된 초안은 버린다. 초안은 "쓰다가 멈춘 것을 이어서" 를 위한 것이지
        //   **며칠 전 설정이 오늘 회의의 언어·번역을 계속 정하라는 뜻이 아니다.**
        //   실제로 계정 언어가 한국어인데 세션이 영어로 시작된 사례를 조사하다 이 창구를 발견했다
        //   (초안에 meetingLang·translateEnabled 가 같이 실려 복원된다).
        //   savedAt 이 없는 옛 초안도 만료로 본다 — 언제 것인지 모르는 것을 믿지 않는다.
        const savedAt = typeof d.savedAt === 'number' ? d.savedAt : 0;
        if (!savedAt || Date.now() - savedAt > DRAFT_MAX_AGE_MS) {
          try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
          throw new Error('draft_expired');   // 아래 catch → 초안 없음 경로로 떨어진다
        }
        setTitle(d.title || '');
        setBrief(d.brief || '');
        setParticipants(Array.isArray(d.participants) ? d.participants : []);
        setMeetingLang(d.meetingLang || effectiveUserLanguage);
        setExtraLang(typeof d.extraLang === 'string' && d.extraLang !== (d.meetingLang || effectiveUserLanguage) ? d.extraLang : '');
        setTranslateEnabled(!!d.translateEnabled);
        setTranslationLang(d.translationLang || effectiveUserLanguage);
        setAnswerLang(d.answerLang || '');
        setShowAdvanced(!!d.showAdvanced);
        // 메뉴에서 고른 녹음 방식이 초안을 이긴다 — «대면 회의» 를 눌렀는데 초안의 «온라인» 으로 열리면 안 된다.
        setCaptureMode(presetCaptureMode || d.captureMode || 'web_conference');
        setPastedContext(d.pastedContext || '');
        setUrls(Array.isArray(d.urls) ? d.urls : []);
        setPriorityQAs(Array.isArray(d.priorityQAs) ? d.priorityQAs : []);
        setMeetingAnswerStyle(d.meetingAnswerStyle || '');
        setMeetingAnswerLength((['short','medium','long'].includes(d.meetingAnswerLength) ? d.meetingAnswerLength : 'medium') as 'short'|'medium'|'long');
        setPurpose(typeof d.purpose === 'string' ? d.purpose : '');
        setMyRole(d.myRole === 'listen' ? 'listen' : defaultMyRoleFor(typeof d.purpose === 'string' ? d.purpose : ''));
        myRoleTouchedRef.current = !!d.myRoleTouched;
        hasDraftRef.current = true;
        setDraftRestored(true);
        return;
      }
    } catch { /* ignore parse errors */ }

    // 초안 없으면 전부 빈 값 (사용언어만 예외 — 사용자 언어를 기본으로 채운다)
    hasDraftRef.current = false;
    setTitle('');
    setBrief('');
    setParticipants([]);
    setMeetingLang(effectiveUserLanguage);
    setExtraLang('');
    setTranslateEnabled(false);
    setTranslationLang(effectiveUserLanguage);
    setAnswerLang('');
    setShowAdvanced(false);
    setCaptureMode(presetCaptureMode || 'web_conference');
    setPastedContext('');
    setUrls([]);
    setPriorityQAs([]);
    setMeetingAnswerStyle('');
    setMeetingAnswerLength('medium');
    setPurpose('');
    setMyRole('answer');
    myRoleTouchedRef.current = false;
  }, [open, effectiveUserLanguage]);
  // 일정에서 연 새 노트 — 제목은 일정 제목(초안 복원 뒤에 덮는다 — 위 효과보다 뒤에 둔다)
  useEffect(() => {
    if (open && !editMode && presetTitle) setTitle(presetTitle);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, presetTitle]);

  // 대면 + 목소리 미등록이면 «내 질문 구분» 안내 한 줄 — 등록 여부만 본다(실패면 안내 안 함)
  useEffect(() => {
    if (!open) return;
    let alive = true;
    getVoiceFingerprints()
      .then((s) => { if (alive) setVoiceRegistered(!!s.registered); })
      .catch(() => { if (alive) setVoiceRegistered(null); });
    return () => { alive = false; };
  }, [open]);

  // 초안 자동 저장 — 필드 변경 시 debounce 500ms. 편집 모드는 저장 안 함.
  useEffect(() => {
    if (!open || editMode || !DRAFT_KEY) return;
    const handle = setTimeout(() => {
      try {
        const draft = {
          title, brief, participants,
          meetingLang, extraLang, translateEnabled, translationLang, answerLang, showAdvanced,
          captureMode, pastedContext, urls,
          priorityQAs, meetingAnswerStyle, meetingAnswerLength, purpose,
          myRole, myRoleTouched: myRoleTouchedRef.current,
          // 초안이 언제 것인지 — 오래된 초안이 오늘 회의 설정을 지배하지 않게 한다.
          savedAt: Date.now(),
        };
        // 전부 비어있으면 저장하지 않음 (빈 초안 유령 방지)
        // meetingLang/translationLang 은 사용자 언어로 자동 프리필되는 값이라 판정에서 뺀다.
        // 넣으면 아무것도 입력하지 않아도 초안이 저장돼 매번 "초안 복원됨" 배지가 뜨고,
        // 초안 지우기(clearDraft)가 다시 프리필 → 즉시 재저장이라 사실상 무효가 된다.
        const hasAny = title || brief || participants.length ||
          pastedContext || urls.length || priorityQAs.length || meetingAnswerStyle || purpose;
        if (hasAny) {
          localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 2, value: draft, editedAt: draft.savedAt }));
          hasDraftRef.current = true;
        } else {
          localStorage.removeItem(DRAFT_KEY);
          hasDraftRef.current = false;
        }
      } catch { /* ignore quota errors */ }
    }, 500);
    return () => clearTimeout(handle);
  }, [open, title, brief, participants, meetingLang, extraLang, translationLang, answerLang,
      showAdvanced, translateEnabled, captureMode, pastedContext, urls, priorityQAs, meetingAnswerStyle, meetingAnswerLength, purpose, myRole]);

  const clearDraft = () => {
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
    hasDraftRef.current = false;
    setDraftRestored(false);
    setTitle('');
    setBrief('');
    setPurpose('');
    setMyRole('answer');
    myRoleTouchedRef.current = false;
    setParticipants([]);
    setPName('');
    setPRole('');
    setExtraLang('');
    setMeetingLang(effectiveUserLanguage);   // 초안 지우기도 공란이 아니라 사용자 언어로 복귀
    setTranslateEnabled(false);
    setTranslationLang(effectiveUserLanguage);
    setAnswerLang('');
    setShowAdvanced(false);
    setCaptureMode('web_conference');
    setDocuments([]);
    setPastedContext('');
    setUrls([]);
    setUrlInput('');
    setPriorityQAs([]);
    setPqQuestion('');
    setPqAnswer('');
    setPqShortAnswer('');
    setPqKeywords('');
    setPriorityCsv(null);
    setPriorityCsvResult(null);
    setMeetingAnswerStyle('');
    setMeetingAnswerLength('medium');
  };

  // 다국어 회의(언어 2개)는 사람 녹음 실측 전까지 열린 워크스페이스에서만(서버와 같은 판정 — q-note services/multilang_gate).
  //   닫힌 곳은 옛 한 칸 셀렉트 그대로 · 두 번째 언어는 보내지 않는다(서버도 옛 길로 받는다).
  const [multilangOn, setMultilangOn] = useState(false);
  useEffect(() => {
    if (!open || !businessId) return;
    let alive = true;
    getMultilangEnabled(businessId).then((v) => { if (alive) setMultilangOn(v); }).catch(() => { if (alive) setMultilangOn(false); });
    return () => { alive = false; };
  }, [open, businessId]);

  // 참여자 고르기 — 멤버·고객 목록(캘린더 새 일정 창과 같은 원천: pickableMembers · listWorkspaceClients).
  //   고객 목록은 Q sale 읽기 권한이 없으면 403 → 멤버만 보인다(막지 않는다). 직접 입력은 그대로 둔다(외부 사람·그룹).
  const [pickMembers, setPickMembers] = useState<Array<{ user_id: number; name: string; role: string }>>([]);
  const [pickClients, setPickClients] = useState<WorkspaceClientRow[]>([]);
  useEffect(() => {
    if (!open || !businessId) return;
    let dead = false;
    apiFetch(`/api/businesses/${businessId}/members`).then((r) => r.json()).then((j) => {
      if (dead || !j?.success || !Array.isArray(j.data)) return;
      const raw = j.data as Array<RawMemberRow & { job_title?: string | null; default_role?: string | null }>;
      setPickMembers(pickableMembers(raw).map((m) => {
        const r = raw.find((x) => x.user_id === m.user_id);
        return { user_id: m.user_id, name: m.name, role: r?.job_title || r?.default_role || m.team || m.department || '' };
      }));
    }).catch(() => {});
    listWorkspaceClients(businessId)
      .then((c) => { if (!dead) setPickClients(c.filter((x) => x.status !== 'archived')); })
      .catch(() => {});
    return () => { dead = true; };
  }, [open, businessId]);
  const participantPickOptions = useMemo(() => {
    const taken = new Set(participants.map((p) => p.name.trim()));
    const me = Number(user?.id);
    const mem = pickMembers
      // 이름이 없어 «#id» 로 떨어진 계정은 말한 사람 이름으로 쓸 수 없다 — 후보에서 뺀다
      .filter((m) => m.user_id !== me && !taken.has(m.name) && !/^#\d+$/.test(m.name))
      .map((m) => ({ value: `u:${m.user_id}`, label: m.name, name: m.name, role: m.role }));
    const cli = pickClients
      .map((c) => {
        const name = c.display_name || c.company_name || c.biz_name || `#${c.id}`;
        const company = c.company_name || c.biz_name || '';
        return { value: `c:${c.id}`, label: `${name} · ${t('startModal.participantClientTag')}`, name, role: company && company !== name ? company : '' };
      })
      .filter((o) => !taken.has(o.name));
    return [...mem, ...cli];
  }, [pickMembers, pickClients, participants, user?.id, t]);
  const pickParticipant = (opt: { name?: string; role?: string } | null) => {
    if (!opt?.name) return;
    const name = opt.name;
    setParticipants((prev) => (prev.some((p) => p.name.trim() === name) ? prev : [...prev, { name, role: opt.role || '' }]));
  };

  if (!open) return null;

  const selectedMeetingOpts = [meetingLang, extraLang].filter(Boolean)
    .map((v) => allLangOptions.find((o) => o.value === v)).filter(Boolean) as typeof allLangOptions;
  const selectedTranslationOpt = allLangOptions.find((o) => o.value === translationLang) || null;

  const canStart = !!meetingLang;
  // 회의 언어가 하나이고 번역 언어와 같으면 서버(live._want_translate)가 번역하지 않는다 — 조용히 안 나오지 않게 고르는 자리에서 알린다.
  const translationSameAsMeeting = translateEnabled && !!meetingLang && translationLang === meetingLang
    && !(multilangOn && extraLang && extraLang !== meetingLang);
  const sameLangFix = translationSameAsMeeting ? suggestTranslationLang(meetingLang, effectiveUserLanguage, answerLang) : null;

  const showFileError = (msg: string) => {
    setFileError(msg);
    setTimeout(() => setFileError(null), 4000);
  };

  const addFiles = (files: FileList | File[]) => {
    const incoming = Array.from(files);
    const accepted: File[] = [];
    for (const f of incoming) {
      const ext = '.' + (f.name.split('.').pop() || '').toLowerCase();

      if (!ACCEPTED_TYPES.includes(ext) && !ACCEPTED_MIME.includes(f.type)) {
        showFileError(t('startModal.fileError.unsupported', { name: f.name }));
        continue;
      }
      if (f.size === 0) {
        showFileError(t('startModal.fileError.empty', { name: f.name }));
        continue;
      }
      if (f.size > MAX_FILE_SIZE) {
        showFileError(t('startModal.fileError.tooLarge', { name: f.name }));
        continue;
      }
      if (documents.length + accepted.length >= MAX_FILES) {
        showFileError(t('startModal.fileError.tooMany', { max: MAX_FILES }));
        break;
      }
      // 중복 검사 (이름 + 크기)
      if (
        documents.some((d) => d.name === f.name && d.size === f.size) ||
        accepted.some((d) => d.name === f.name && d.size === f.size)
      ) {
        showFileError(t('startModal.fileError.duplicate', { name: f.name }));
        continue;
      }
      accepted.push(f);
    }
    if (accepted.length > 0) setDocuments((prev) => [...prev, ...accepted]);
  };

  const removeFile = (index: number) => {
    setDocuments((prev) => prev.filter((_, i) => i !== index));
  };

  const addParticipant = () => {
    const name = pName.trim();
    if (!name) return;
    setParticipants((prev) => [...prev, { name, role: pRole.trim() }]);
    setPName('');
    setPRole('');
  };

  const removeParticipant = (idx: number) => {
    setParticipants((prev) => prev.filter((_, i) => i !== idx));
  };

  const addUrl = () => {
    const url = urlInput.trim();
    if (!url) return;
    if (!/^https?:\/\//.test(url)) {
      showFileError(t('startModal.fileError.urlInvalid'));
      return;
    }
    if (urls.includes(url)) {
      showFileError(t('startModal.fileError.urlDuplicate'));
      return;
    }
    setUrls((prev) => [...prev, url]);
    setUrlInput('');
  };

  const removeUrl = (idx: number) => {
    setUrls((prev) => prev.filter((_, i) => i !== idx));
  };

  const addPriorityQA = () => {
    const q = pqQuestion.trim();
    const a = pqAnswer.trim();
    if (!q || !a) return;
    const sa = pqShortAnswer.trim();
    const kw = pqKeywords.trim();
    setPriorityQAs((prev) => [...prev, {
      question: q, answer: a,
      shortAnswer: sa || undefined,
      keywords: kw || undefined,
    }]);
    setPqQuestion('');
    setPqAnswer('');
    setPqShortAnswer('');
    setPqKeywords('');
  };

  const removePriorityQA = (idx: number) => {
    setPriorityQAs((prev) => prev.filter((_, i) => i !== idx));
  };

  const PQ_ALLOWED_EXT = ['csv', 'tsv', 'xlsx', 'xls', 'json', 'txt', 'md', 'pdf', 'docx', 'doc'];

  const handlePriorityCsvSelect = async (f: File | null) => {
    if (!f) {
      setPriorityCsv(null);
      setPriorityCsvResult(null);
      return;
    }
    if (f.size > 10 * 1024 * 1024) {
      showFileError(t('startModal.fileError.priorityTooLarge', '파일이 너무 큽니다 (최대 10MB)'));
      return;
    }
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    if (!PQ_ALLOWED_EXT.includes(ext)) {
      showFileError(t('startModal.fileError.priorityUnsupported', { name: f.name, formats: PQ_ALLOWED_EXT.join(', ') }));
      return;
    }
    setPriorityCsv(f);
    setPriorityCsvResult(null);

    // 편집 모드 + 세션 ID 있으면 **즉시 업로드**
    if (editMode && editingSessionId) {
      setPriorityCsvUploading(true);
      try {
        const res = await uploadPriorityQAFile(editingSessionId, f);
        const parts = [];
        if (res.created) parts.push(t('startModal.priority.uploadResultCreated', { count: res.created }));
        if (res.updated) parts.push(t('startModal.priority.uploadResultUpdated', { count: res.updated }));
        let msg = parts.length ? parts.join(', ') + t('startModal.priority.uploadResultRegister', ' 등록') : t('startModal.priority.uploadResultNoChange', '변경 없음');
        if (res.errors && res.errors.length > 0) msg += t('startModal.priority.uploadResultWarnings', { count: res.errors.length });
        setPriorityCsvResult(msg);
        // 성공 시 드롭존 파일 상태 비움 (파일 박스는 "기존 파일 목록"으로 넘어감)
        if (res.created || res.updated) {
          setPriorityCsv(null);
        }
      } catch (err) {
        const detail = mapApiError(err, tErr);
        setPriorityCsvResult(t('startModal.priority.uploadFail', { msg: detail }));
        showFileError(t('startModal.priority.uploadFailShort', { msg: detail }));
      } finally {
        setPriorityCsvUploading(false);
      }
      // 업로드 후 기존 목록 재조회
      if (editingSessionId) {
        try {
          const pqs = await listQAPairs(editingSessionId, 'priority');
          setExistingPriorityQAs(pqs || []);
        } catch { /* ignore */ }
      }
    }
  };

  const handleDeleteExistingPriorityFile = async (filename: string) => {
    if (!editingSessionId) return;
    try {
      await deletePriorityQAByFile(editingSessionId, filename);
      setExistingPriorityQAs((prev) => prev.filter((q) => q.source_filename !== filename));
    } catch (err) {
      showFileError(mapApiError(err, tErr));
    }
  };

  const handleDeleteExistingPriority = async (qaId: number) => {
    if (!editingSessionId) return;
    try {
      await deletePriorityQA(editingSessionId, qaId);
      setExistingPriorityQAs((prev) => prev.filter((q) => q.id !== qaId));
    } catch (err) {
      showFileError(mapApiError(err, tErr));
    }
  };

  const handleDeleteExistingDocument = async (docId: number) => {
    if (!editingSessionId) return;
    try {
      const res = await apiFetch(`/qnote/api/sessions/${editingSessionId}/documents/${docId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setExistingDocuments((prev) => prev.filter((d) => d.id !== docId));
    } catch (err) {
      showFileError(mapApiError(err, tErr));
    }
  };

  // 어휘사전 — 즉시 PUT session.keywords
  const saveKeywords = async (next: string[]) => {
    setSessionKeywords(next);
    if (!editingSessionId) return;
    try {
      const res = await apiFetch(`/qnote/api/sessions/${editingSessionId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keywords: next }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      showFileError(mapApiError(err, tErr));
    }
  };

  const addSessionKeyword = () => {
    const items = keywordInput.split(/[,\n]/).map((s) => s.trim()).filter((s) => s.length >= 2 && s.length <= 80);
    if (items.length === 0) return;
    const seen = new Set(sessionKeywords.map((k) => k.toLowerCase()));
    const next = [...sessionKeywords];
    for (const k of items) {
      if (!seen.has(k.toLowerCase())) {
        seen.add(k.toLowerCase());
        next.push(k);
      }
    }
    saveKeywords(next.slice(0, 200));
    setKeywordInput('');
  };

  const removeSessionKeyword = (idx: number) => {
    saveKeywords(sessionKeywords.filter((_, i) => i !== idx));
  };

  // 어휘 재추출 — 현재 인덱싱된 문서 기반으로 다시 뽑고 기존에 합침
  const handleRefreshVocab = async () => {
    if (!editingSessionId) return;
    setRefreshingVocab(true);
    try {
      const res = await refreshSessionVocabulary(editingSessionId);
      setSessionKeywords(res.keywords || []);
    } catch (err) {
      showFileError(mapApiError(err, tErr));
    } finally {
      setRefreshingVocab(false);
    }
  };


  // 카드 머리줄의 «지금 값» — 실제 값으로 보인다(Fable 판정 6). 편집이면 이미 저장된 것도 센다.
  const cardSummary = (() => {
    const none = t('startModal.summary.none') as string;
    const off = t('startModal.summary.off') as string;
    const people = participants.length + (pName.trim() ? 1 : 0);
    const firstName = participants[0]?.name || pName.trim();
    const fileCount = documents.length + workspaceFileIds.length + existingDocuments.length;
    const matParts = [
      fileCount ? t('startModal.summary.files', { count: fileCount }) : '',
      urls.length ? t('startModal.summary.links', { count: urls.length }) : '',
      pastedContext.trim() ? t('startModal.summary.text') : '',
    ].filter(Boolean) as string[];
    const qaCount = priorityQAs.length + existingPriorityQAs.length;
    const qaParts = [
      qaCount ? t('startModal.summary.qa', { count: qaCount }) : '',
      priorityCsv ? priorityCsv.name : '',
    ].filter(Boolean) as string[];
    const lengthLabel = t(`startModal.summary.length.${meetingAnswerLength}`) as string;
    return {
      people: { filled: people > 0, text: people === 0 ? none
        : people === 1 ? firstName : (t('startModal.summary.people', { name: firstName, count: people - 1 }) as string) },
      materials: { filled: matParts.length > 0, text: matParts.length ? matParts.join(' · ') : none },
      priority: { filled: qaParts.length > 0, text: qaParts.length ? qaParts.join(' · ') : none },
      translate: { filled: translateEnabled, text: translateEnabled ? getLanguageLabel(translationLang) : off },
      answer: { filled: meetingAnswerLength !== 'medium' || !!meetingAnswerStyle.trim(),
        text: meetingAnswerStyle.trim() ? `${lengthLabel} · ${t('startModal.summary.styleSet')}` : lengthLabel },
      brief: { filled: !!brief.trim(), text: brief.trim() ? (t('startModal.summary.written') as string) : none },
      vocab: { filled: sessionKeywords.length > 0, text: sessionKeywords.length ? (t('startModal.summary.words', { count: sessionKeywords.length }) as string) : none },
    };
  })();

  const handleStart = async () => {
    // 입력 중인 참여자 이름이 "+ 추가" 없이 남아있으면 자동으로 포함.
    // 사용자가 한 명만 입력하고 엔터/버튼 없이 바로 "회의 시작"을 눌러도 저장되도록.
    const pendingName = pName.trim();
    const pendingRole = pRole.trim();
    const finalParticipants = pendingName
      ? [...participants, { name: pendingName, role: pendingRole }]
      : participants;

    // 입력 중인 priority Q&A 자동 포함
    const pendingPQ = pqQuestion.trim() && pqAnswer.trim()
      ? [{
          question: pqQuestion.trim(),
          answer: pqAnswer.trim(),
          shortAnswer: pqShortAnswer.trim() || undefined,
          keywords: pqKeywords.trim() || undefined,
        }]
      : [];
    const finalPriorityQAs = [...priorityQAs, ...pendingPQ];

    // 회의 시작 성공 → 초안 삭제
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
    hasDraftRef.current = false;

    const config: StartConfig = {
      title: title.trim() || t('startModal.defaultTitle'),
      brief: brief.trim(),
      participants: finalParticipants,
      meetingLanguages: multilangOn && extraLang && extraLang !== meetingLang ? [meetingLang, extraLang] : [meetingLang],
      // #241 — 목적지를 지어내지 않는다. 체크 안 했으면 빈 값 그대로 보낸다.
      translateEnabled,
      translationLanguage: translateEnabled ? translationLang : '',
      answerLanguage: answerLang || meetingLang,
      captureMode,
      documents,
      workspaceFileIds: workspaceFileIds,
      pastedContext: pastedContext.trim(),
      urls,
      priorityQAs: finalPriorityQAs,
      priorityQACsv: priorityCsv,
      meetingAnswerStyle: meetingAnswerStyle.trim(),
      meetingAnswerLength,
      purpose,
      myRole,
    };
    if (!editMode) { void onStart(config); return; }
    setSaving(true); setSaveError(null);
    try { await onStart(config); } catch (err) { setSaveError(mapApiError(err, tErr)); } finally { setSaving(false); }
  };

  return (
    <Backdrop onClick={onClose}>
      <ModalBox role="dialog" aria-modal="true" aria-label={editMode ? (t('startModal.editHeader', '회의 설정 편집') as string) : (t('startModal.header') as string)} onClick={(e) => e.stopPropagation()}>
        <Header>
          <Title data-testid="qnote-start-title">{editMode
            ? t('startModal.editHeaderTitle', '회의 설정 편집')
            : (captureMode === 'microphone' ? t('startModal.headerOffline') : t('startModal.headerOnline'))}</Title>
          <HeaderRight>
            {!editMode && draftRestored && (
              <>
                <DraftBadge>{t('startModal.draftRestored', '초안 복원됨')}</DraftBadge>
                <DraftResetBtn type="button" onClick={clearDraft} title={t('startModal.draftClearTitle', '저장된 초안을 지우고 처음부터 새로 시작') as string}>
                  {t('startModal.draftClear', '초안 지우기')}
                </DraftResetBtn>
              </>
            )}
            <CloseBtn onClick={onClose} aria-label={t('startModal.closeLabel')}>
              <CloseIcon size={18} />
            </CloseBtn>
          </HeaderRight>
        </Header>

        <Body>
          {/* 녹음 방식이 창을 열면 처음 보이는 것이다 — 프로필 안내보다 위(Fable 비차단 1) */}
          {!captureHidden && (
            <CaptureModeBar mode={captureMode} onChange={setCaptureMode} locked={!!editMode} onlineAvailable={onlineAvailable} />
          )}
          {/* 프로필 미완성 안내 — Q Note 답변 품질 향상 위해 */}
          {!editMode && (() => {
            const u = user as { bio?: string | null; expertise?: string | null; organization?: string | null; job_title?: string | null } | null;
            const incomplete = !u?.bio || !u?.expertise || !u?.organization || !u?.job_title;
            if (!incomplete) return null;
            return (
              <ProfileBanner>
                <ProfileBannerText>{t('startModal.profileFillHint', '내 프로필의 조직·전문분야·언어 레벨을 채우면 답변 품질이 크게 향상됩니다.')}</ProfileBannerText>
                <ProfileBannerLink href="/profile" target="_blank" rel="noreferrer">
                  {t('startModal.profileFillCta', '프로필 완성하기 →')}
                </ProfileBannerLink>
              </ProfileBanner>
            );
          })()}
          {editMode && (
            <EditModeBanner>
              <strong>{t('startModal.editBanner.prefix', '편집 모드')}</strong>{t('startModal.editBanner.body', ' — 기존 자료는 DB 에 안전하게 저장되어 있습니다. 여기서 ')}<strong>{t('startModal.editBanner.addHighlight', '추가한 항목은 기존 자료에 합쳐')}</strong>{t('startModal.editBanner.middle', '지며, ')}<strong>{t('startModal.editBanner.removeHighlight', 'X 버튼으로 개별 삭제')}</strong>{t('startModal.editBanner.suffix', '할 수 있습니다.')}
              {loadingExisting && <span style={{ marginLeft: 8, color: '#0d9488' }}>{t('startModal.editBanner.loading', '(기존 자료 불러오는 중...)')}</span>}
            </EditModeBanner>
          )}
          {editMode && recordingActive && (
            <EditModeBanner data-testid="qnote-edit-recording-hint">
              {captureMode === 'microphone'
                ? t('startModal.editRecordingHintMic', '녹음 중이에요 — 저장하면 바꾼 설정이 바로 적용되고 녹음은 이어져요. 언어·어휘를 바꾸면 1~2초쯤 끊길 수 있어요.')
                : t('startModal.editRecordingHint', '녹음 중이에요 — 받아쓰기 언어·어휘를 바꾸면 녹음이 잠시 멈추고, [녹음 이어하기]를 누르면 새 설정으로 녹음돼요. 번역·회의 목적·참석자는 바로 적용돼요.')}
            </EditModeBanner>
          )}
          <Field>
            <Label>{t('startModal.titleLabel')}</Label>
            <Input
              type="text"
              placeholder={t('startModal.titlePlaceholder')}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={100}
            />
          </Field>

          <Field>
            <Label>{t('startModal.purposeLabel', '목적')}</Label>
            <PurposeRow>
              {QNOTE_PURPOSES.map(k => (
                <PurposeChip
                  key={k}
                  type="button"
                  $active={purpose === k}
                  onClick={() => {
                    const next = purpose === k ? '' : k;
                    setPurpose(next);
                    if (!myRoleTouchedRef.current) setMyRole(defaultMyRoleFor(next));
                  }}
                >
                  {t(`startModal.purpose.${k}`)}
                </PurposeChip>
              ))}
            </PurposeRow>
          </Field>

          <Field>
            <Label>{t('startModal.myRole.label', '내 역할')}</Label>
            <PurposeRow role="radiogroup" aria-label={t('startModal.myRole.label', '내 역할') as string}>
              {QNOTE_MY_ROLES.map(k => (
                <PurposeChip
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={myRole === k}
                  data-testid={`qnote-start-role-${k}`}
                  $active={myRole === k}
                  onClick={() => { myRoleTouchedRef.current = true; setMyRole(k); }}
                >
                  {t(`startModal.myRole.${k}`)}
                </PurposeChip>
              ))}
            </PurposeRow>
            <Hint data-testid="qnote-start-role-hint">{t(`startModal.myRole.${myRole}Hint`)}</Hint>
            {myRole === 'answer' && captureMode === 'microphone' && voiceRegistered === false && (
              <VoiceHintRow data-testid="qnote-start-role-voice">
                <span>{t('startModal.myRole.voiceHint', '목소리를 등록하면 내 질문을 자동으로 구분합니다')}</span>
                <ProfileBannerLink href="/profile" target="_blank" rel="noreferrer">{t('startModal.myRole.voiceCta', '목소리 등록 →')}</ProfileBannerLink>
              </VoiceHintRow>
            )}
          </Field>

          <Field>
            <Label>
              {t('startModal.meetingLanguageLabel')} <Required>*</Required>
            </Label>
            {multilangOn ? (
              <>
                <div data-testid="qnote-start-langs">
                  <PlanQSelect
                    isMulti
                    isClearable={false}
                    options={allLangOptions}
                    value={selectedMeetingOpts}
                    isOptionDisabled={() => selectedMeetingOpts.length >= 2}
                    onChange={(opts: any) => {
                      const vals = ((opts || []) as Array<{ value: string }>).map((o) => o.value).slice(0, 2);
                      setMeetingLang(vals[0] || '');
                      setExtraLang(vals[1] || '');
                    }}
                    placeholder={t('startModal.meetingLanguagePlaceholder')}
                  />
                </div>
                <Hint data-testid="qnote-start-langs-hint">
                  {!extraLang
                    ? t('startModal.multiLang.oneHint', '고른 언어만 받아씁니다 — 회의에서 두 언어를 섞어 쓰면 두 번째 언어도 고르세요 (최대 2개)')
                    : captureMode === 'web_conference'
                      ? t('startModal.multiLang.twoHintOnline', '두 언어를 따로 받아써서 합칩니다 · 언어 2개 — 녹음 시간이 1.5배로 차감됩니다 (온라인 회의는 내 소리·상대 소리 두 채널이라 합쳐 3배)')
                      : t('startModal.multiLang.twoHint', '두 언어를 따로 받아써서 합칩니다 · 언어 2개 — 녹음 시간이 1.5배로 차감됩니다')}
                </Hint>
              </>
            ) : (
              <div data-testid="qnote-start-langs-single">
                <PlanQSelect
                  options={allLangOptions}
                  value={selectedMeetingOpts[0] || null}
                  onChange={(opt: any) => { setMeetingLang(opt?.value || ''); setExtraLang(''); }}
                  placeholder={t('startModal.meetingLanguagePlaceholder')}
                />
              </div>
            )}
          </Field>

          <MoreSectionTitle />
          <SettingCard id="people" icon={<UserIcon size={16} />} title={t('startModal.card.people.title')} benefit={t('startModal.card.people.benefit')}
            summary={cardSummary.people.text} filled={cardSummary.people.filled} open={openCards.has('people')} onToggle={() => toggleCard('people')}>
          <Field>
            <Hint>{t('startModal.participantsHint')}</Hint>
            {/* 2026-10-05 목소리 프로필 — 기준은 화면이 짧게 알려준다 */}
            <Hint data-testid="qnote-start-voice-hint">{t('startModal.voiceHint', '목소리를 등록한 참석자는 회의 기록에 이름이 자동으로 붙습니다 (내 프로필에서 등록)')}</Hint>
            {participants.length > 0 && (
              <ParticipantList>
                {participants.map((p, idx) => (
                  <ParticipantRow key={idx}>
                    <ParticipantName>{p.name}</ParticipantName>
                    {p.role && <ParticipantRole>{p.role}</ParticipantRole>}
                    <RemoveBtn onClick={() => removeParticipant(idx)} aria-label={t('startModal.removeLabel')}>
                      <CloseIcon size={14} />
                    </RemoveBtn>
                  </ParticipantRow>
                ))}
              </ParticipantList>
            )}
            {participantPickOptions.length > 0 && (
              <ParticipantPick data-testid="qnote-start-participant-pick">
                <PlanQSelect
                  options={participantPickOptions}
                  value={null}
                  isSearchable
                  onChange={(opt: any) => pickParticipant(opt)}
                  placeholder={t('startModal.participantPickPlaceholder')}
                  noOptionsMessage={() => t('startModal.participantPickEmpty')}
                />
                <Hint>{t('startModal.participantManualLabel')}</Hint>
              </ParticipantPick>
            )}
            <ParticipantInputs>
              <ParticipantInput
                data-testid="qnote-start-participant-name"
                placeholder={t('startModal.participantNamePlaceholder')}
                value={pName}
                onChange={(e) => setPName(e.target.value)}
                onKeyDown={(e) => {
                  if (isEnterAction(e)) {
                    e.preventDefault();
                    addParticipant();
                  }
                }}
              />
              <ParticipantInput
                placeholder={t('startModal.participantRolePlaceholder')}
                value={pRole}
                onChange={(e) => setPRole(e.target.value)}
                onKeyDown={(e) => {
                  if (isEnterAction(e)) {
                    e.preventDefault();
                    addParticipant();
                  }
                }}
              />
              <AddRowBtn type="button" onClick={addParticipant} disabled={!pName.trim()}>
                <PlusIcon size={14} />
              </AddRowBtn>
            </ParticipantInputs>
          </Field>
          </SettingCard>
          <SettingCard id="materials" icon={<FileTextIcon size={16} />} title={t('startModal.card.materials.title')} benefit={t('startModal.card.materials.benefit')}
            summary={cardSummary.materials.text} filled={cardSummary.materials.filled} open={openCards.has('materials')} onToggle={() => toggleCard('materials')}>
          <Field>
            <Hint>
              <Trans i18nKey="startModal.materialsHintLine2" ns="qnote" components={{ 1: <strong /> }} />
              <br />
              {t('startModal.materialsHintLine3')}
            </Hint>

            {/* 편집 모드: 기존 문서 목록 (읽기 + 삭제) */}
            {editMode && existingDocuments.length > 0 && (
              <FileList>
                {existingDocuments.map((doc) => (
                  <FileRow key={doc.id}>
                    <FileIcon>
                      <FileTextIcon size={14} />
                    </FileIcon>
                    <FileName>{doc.original_filename || doc.title || t('startModal.docName', { id: doc.id })}</FileName>
                    <FileSize>{doc.status === 'indexed' ? t('startModal.chunkUnit', { count: doc.chunk_count || 0 }) : doc.status}</FileSize>
                    <RemoveBtn onClick={() => handleDeleteExistingDocument(doc.id)} aria-label={t('startModal.removeLabel')}>
                      <CloseIcon size={14} />
                    </RemoveBtn>
                  </FileRow>
                ))}
              </FileList>
            )}

            {fileError && <ErrorBanner>{fileError}</ErrorBanner>}
            <Dropzone
              $dragging={isDragging}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                addFiles(e.dataTransfer.files);
              }}
            >
              <DropzoneIcon>
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                  <polyline points="17 8 12 3 7 8"/>
                  <line x1="12" y1="3" x2="12" y2="15"/>
                </svg>
              </DropzoneIcon>
              <DropzoneText>
                {t('startModal.dropzoneText')}
                <DropzoneSubText>{t('startModal.dropzoneSub')}</DropzoneSubText>
              </DropzoneText>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ACCEPTED_TYPES.join(',')}
                hidden
                onChange={(e) => {
                  if (e.target.files) addFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </Dropzone>

            <PickerRow>
              <WorkspaceFileBtn type="button" onClick={() => setFilePickerOpen(true)}>
                {t('startModal.fromWorkspace', '+ 워크스페이스 파일에서')}
              </WorkspaceFileBtn>
              <PickerHint>{t('startModal.fromWorkspaceHint', '재업로드 없이 기존 파일을 회의 자료로 연결')}</PickerHint>
            </PickerRow>
            {workspaceFileIds.length > 0 && (
              <FileList>
                {workspaceFileIds.map(id => {
                  const meta = workspaceFileMeta[id];
                  return (
                    <FileRow key={`ws-${id}`}>
                      <FileIcon><FileTextIcon size={14} /></FileIcon>
                      <FileName>{meta?.name || `#${id}`}</FileName>
                      {meta?.size != null && <FileSize>{formatFileSize(meta.size)}</FileSize>}
                      <WorkspaceTag>{t('startModal.workspaceTag', '기존')}</WorkspaceTag>
                      <RemoveBtn onClick={() => removeWorkspaceFile(id)} aria-label={t('startModal.removeLabel')}>
                        <CloseIcon size={14} />
                      </RemoveBtn>
                    </FileRow>
                  );
                })}
              </FileList>
            )}
            {documents.length > 0 && (
              <FileList>
                {documents.map((file, idx) => (
                  <FileRow key={`${file.name}-${idx}`}>
                    <FileIcon>
                      <FileTextIcon size={14} />
                    </FileIcon>
                    <FileName>{file.name}</FileName>
                    <FileSize>{formatFileSize(file.size)}</FileSize>
                    <RemoveBtn onClick={() => removeFile(idx)} aria-label={t('startModal.removeLabel')}>
                      <CloseIcon size={14} />
                    </RemoveBtn>
                  </FileRow>
                ))}
              </FileList>
            )}

            <Divider>
              <DividerText>{t('startModal.dividerText')}</DividerText>
            </Divider>

            <TextArea
              placeholder={t('startModal.pastedPlaceholder')}
              value={pastedContext}
              onChange={(e) => setPastedContext(e.target.value)}
              maxLength={MAX_TEXT_CHARS}
              rows={4}
            />
            <CharCount>
              {pastedContext.length.toLocaleString()} / {MAX_TEXT_CHARS.toLocaleString()}
            </CharCount>

            <Divider>
              <DividerText>{t('startModal.dividerUrl')}</DividerText>
            </Divider>

            <UrlRow>
              <ParticipantInput
                placeholder={t('startModal.urlPlaceholder')}
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (isEnterAction(e)) {
                    e.preventDefault();
                    addUrl();
                  }
                }}
              />
              <AddRowBtn type="button" onClick={addUrl} disabled={!urlInput.trim()}>
                <PlusIcon size={14} />
              </AddRowBtn>
            </UrlRow>
            <Hint>{t('startModal.urlHint')}</Hint>

            {urls.length > 0 && (
              <FileList>
                {urls.map((u, idx) => (
                  <FileRow key={u}>
                    <FileIcon>
                      <FileTextIcon size={14} />
                    </FileIcon>
                    <FileName>{u}</FileName>
                    <UrlStatus>{t('startModal.urlStatusPending')}</UrlStatus>
                    <RemoveBtn onClick={() => removeUrl(idx)} aria-label={t('startModal.removeLabel')}>
                      <CloseIcon size={14} />
                    </RemoveBtn>
                  </FileRow>
                ))}
              </FileList>
            )}
          </Field>
          </SettingCard>
          <SettingCard id="priority" icon={<HelpCircleIcon size={16} />} title={t('startModal.card.priority.title')} benefit={t('startModal.card.priority.benefit')}
            summary={cardSummary.priority.text} filled={cardSummary.priority.filled} open={openCards.has('priority')} onToggle={() => toggleCard('priority')}>
          <Field>

            {/* ── 1) 파일 업로드 영역 (먼저) ── */}
            <input
              ref={priorityCsvInputRef}
              type="file"
              accept=".csv,.tsv,.xlsx,.xls,.json,.txt,.md,.pdf,.docx,.doc"
              hidden
              onChange={(e) => {
                handlePriorityCsvSelect(e.target.files?.[0] || null);
                if (e.target) e.target.value = '';
              }}
            />
            <CSVDropzone
              $dragging={priorityCsvDragging}
              $uploading={priorityCsvUploading}
              onClick={() => !priorityCsvUploading && priorityCsvInputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setPriorityCsvDragging(true); }}
              onDragLeave={() => setPriorityCsvDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setPriorityCsvDragging(false);
                const f = e.dataTransfer.files?.[0];
                if (f) handlePriorityCsvSelect(f);
              }}
            >
              <DropzoneIcon>
                <FileTextIcon size={20} />
              </DropzoneIcon>
              <DropzoneText>
                {priorityCsvUploading
                  ? t('startModal.priority.uploading', '업로드 중... (PDF/DOCX 는 LLM 추출로 20~30초 걸릴 수 있습니다)')
                  : priorityCsv
                    ? priorityCsv.name
                    : t('startModal.priority.dropHint', '파일 끌어다 놓거나 클릭해서 선택')}
                <DropzoneSubText>
                  {priorityCsvResult
                    ? priorityCsvResult
                    : editMode
                      ? t('startModal.priority.uploadNowSub', 'CSV · Excel · JSON · TXT · MD · PDF · DOCX — 선택 즉시 업로드')
                      : t('startModal.priority.uploadLaterSub', 'CSV · Excel · JSON · TXT · MD · PDF · DOCX — 회의 시작 시 업로드')}
                </DropzoneSubText>
              </DropzoneText>
              {priorityCsv && !priorityCsvUploading && (
                <RemoveBtn
                  onClick={(e) => { e.stopPropagation(); handlePriorityCsvSelect(null); }}
                  aria-label={t('startModal.removeLabel')}
                >
                  <CloseIcon size={14} />
                </RemoveBtn>
              )}
            </CSVDropzone>

            {/* ── 2) 업로드된 파일 목록 (드롭존 바로 아래 — 업로드 즉시 여기서 확인) ── */}
            {editMode && existingPriorityQAs.filter((p) => p.source_filename).length > 0 && (() => {
              const byFile = new Map<string, QAPair[]>();
              for (const pq of existingPriorityQAs) {
                if (pq.source_filename) {
                  const arr = byFile.get(pq.source_filename) || [];
                  arr.push(pq);
                  byFile.set(pq.source_filename, arr);
                }
              }
              return (
                <FileList>
                  {Array.from(byFile.entries()).map(([fname, items]) => (
                    <FileRow key={`file:${fname}`}>
                      <FileIcon>
                        <FileTextIcon size={14} />
                      </FileIcon>
                      <PQQuestionText title={items.map((i) => i.question_text).join('\n')}>
                        {fname} <span style={{ color: '#888', fontWeight: 400 }}>· {t('startModal.priority.itemCount', { count: items.length })}</span>
                      </PQQuestionText>
                      <RemoveBtn
                        onClick={() => handleDeleteExistingPriorityFile(fname)}
                        aria-label={t('startModal.removeLabel')}
                      >
                        <CloseIcon size={14} />
                      </RemoveBtn>
                    </FileRow>
                  ))}
                </FileList>
              );
            })()}

            <TemplateLink
              type="button"
              onClick={async () => {
                try {
                  await downloadPriorityQATemplate();
                } catch (err) {
                  showFileError(mapApiError(err, tErr));
                }
              }}
            >
              {t('startModal.priority.templateDownload', '샘플 CSV 다운로드 (컬럼명은 question/질문 · answer/답변 · short_answer · keywords · category 중 어떤 이름이든 OK)')}
            </TemplateLink>

            {/* ── 3) 직접 입력 영역 ── */}
            <Divider>
              <DividerText>{t('startModal.priority.divider', '또는 직접 입력')}</DividerText>
            </Divider>

            <PQRow>
              <ParticipantInput
                placeholder={t('startModal.priority.questionPlaceholder', '질문 예: 왜 이 주제를 선택했나요?') as string}
                value={pqQuestion}
                onChange={(e) => setPqQuestion(e.target.value)}
              />
            </PQRow>
            <PQRow>
              <TextArea
                placeholder={t('startModal.priority.answerPlaceholder', '정확한 답변 (말할 그대로, 길어도 OK)') as string}
                value={pqAnswer}
                onChange={(e) => setPqAnswer(e.target.value)}
                rows={2}
              />
            </PQRow>
            <PQRow>
              <ParticipantInput
                placeholder={t('startModal.priority.shortAnswerPlaceholder', "1문장 버전 (선택, 회의 답변 길이가 '짧게'일 때 우선 사용)") as string}
                value={pqShortAnswer}
                onChange={(e) => setPqShortAnswer(e.target.value)}
                maxLength={500}
              />
            </PQRow>
            <PQRow>
              <ParticipantInput
                placeholder={t('startModal.priority.keywordsPlaceholder', '핵심 키워드 (선택, 쉼표 구분 — 검색 속도·정확도 ↑)') as string}
                value={pqKeywords}
                onChange={(e) => setPqKeywords(e.target.value)}
                maxLength={500}
              />
              <AddRowBtn type="button" onClick={addPriorityQA} disabled={!pqQuestion.trim() || !pqAnswer.trim()}>
                <PlusIcon size={14} />
              </AddRowBtn>
            </PQRow>

            {/* ── 직접 입력한 것 (신규 + 기존 수동) 목록 ── */}
            {(() => {
              const manualExisting = editMode
                ? existingPriorityQAs.filter((p) => !p.source_filename)
                : [];
              if (manualExisting.length === 0 && priorityQAs.length === 0) return null;
              return (
                <FileList>
                  {manualExisting.map((pq) => (
                    <FileRow key={`existing:${pq.id}`}>
                      <FileIcon>
                        <FileTextIcon size={14} />
                      </FileIcon>
                      <PQQuestionText>{pq.question_text}</PQQuestionText>
                      <RemoveBtn onClick={() => handleDeleteExistingPriority(pq.id)} aria-label={t('startModal.removeLabel')}>
                        <CloseIcon size={14} />
                      </RemoveBtn>
                    </FileRow>
                  ))}
                  {priorityQAs.map((qa, idx) => (
                    <FileRow key={`new:${idx}`}>
                      <FileIcon>
                        <FileTextIcon size={14} />
                      </FileIcon>
                      <PQQuestionText>{qa.question}</PQQuestionText>
                      <RemoveBtn onClick={() => removePriorityQA(idx)} aria-label={t('startModal.removeLabel')}>
                        <CloseIcon size={14} />
                      </RemoveBtn>
                    </FileRow>
                  ))}
                </FileList>
              );
            })()}
          </Field>
          </SettingCard>
          <SettingCard id="translate" icon={<GlobeIcon size={16} />} title={t('startModal.card.translate.title')} benefit={t('startModal.card.translate.benefit')}
            summary={cardSummary.translate.text} filled={cardSummary.translate.filled} open={openCards.has('translate')} onToggle={() => toggleCard('translate')}>
          <div>
            <Field>
              <CheckboxLabel>
                <input
                  type="checkbox"
                  checked={translateEnabled}
                  onChange={(e) => setTranslateEnabled(e.target.checked)}
                />
                <span>{t('startModal.translateNeeded', '번역 필요')}</span>
              </CheckboxLabel>
            </Field>
            <LangRow>
              {translateEnabled && (
                <Field>
                  <Label>{t('startModal.translationLanguageLabel')}</Label>
                  <PlanQSelect
                    options={allLangOptions}
                    value={selectedTranslationOpt}
                    onChange={(opt: any) => setTranslationLang(opt?.value || effectiveUserLanguage)}
                    placeholder={t('startModal.translationLanguagePlaceholder')}
                  />
                  {translationSameAsMeeting
                    ? <SameLangWarn role="alert" data-testid="qnote-translate-same-lang">{t('startModal.translationSameLang', { lang: getLanguageLabel(translationLang) })}
                      {sameLangFix && (
                        <SameLangFixBtn type="button" data-testid="qnote-translate-same-lang-fix" onClick={() => setTranslationLang(sameLangFix)}>
                          {t('page.sameLang.fix', { lang: getLanguageLabel(sameLangFix) })}
                        </SameLangFixBtn>
                      )}</SameLangWarn>
                    : <Hint>{t('startModal.translationHint', { lang: getLanguageLabel(effectiveUserLanguage) })}</Hint>}
                </Field>
              )}
              <Field>
                <Label>{t('startModal.answerLanguageLabel')}</Label>
                <PlanQSelect
                  options={allLangOptions}
                  value={allLangOptions.find((o) => o.value === answerLang) || null}
                  onChange={(opt: any) => setAnswerLang(opt?.value || meetingLang)}
                  placeholder={t('startModal.answerLanguagePlaceholder')}
                />
              </Field>
            </LangRow>
          </div>
          </SettingCard>
          <SettingCard id="answer" icon={<ChatIcon size={16} />} title={t('startModal.card.answer.title')} benefit={t('startModal.card.answer.benefit')}
            summary={cardSummary.answer.text} filled={cardSummary.answer.filled} open={openCards.has('answer')} onToggle={() => toggleCard('answer')}>
          <Field>
            <LengthRow>
              <LengthBtn type="button" $active={meetingAnswerLength === 'short'} onClick={() => setMeetingAnswerLength('short')}>
                {t('startModal.answerStyle.short', '짧게 (1-2문장)')}
              </LengthBtn>
              <LengthBtn type="button" $active={meetingAnswerLength === 'medium'} onClick={() => setMeetingAnswerLength('medium')}>
                {t('startModal.answerStyle.medium', '보통 (2-3문장)')}
              </LengthBtn>
              <LengthBtn type="button" $active={meetingAnswerLength === 'long'} onClick={() => setMeetingAnswerLength('long')}>
                {t('startModal.answerStyle.long', '길게 (3-4문장)')}
              </LengthBtn>
            </LengthRow>
            <TextArea
              placeholder={t('startModal.answerStyle.stylePlaceholder', '예시: 짧고 자신감 있게. 전문용어 금지. 구체적 숫자 포함. 반드시 질문을 되묻지 말 것.') as string}
              value={meetingAnswerStyle}
              onChange={(e) => setMeetingAnswerStyle(e.target.value)}
              rows={3}
              maxLength={2000}
            />
          </Field>
          </SettingCard>
          <SettingCard id="brief" icon={<NoteIcon size={16} />} title={t('startModal.card.brief.title')} benefit={t('startModal.card.brief.benefit')}
            summary={cardSummary.brief.text} filled={cardSummary.brief.filled} open={openCards.has('brief')} onToggle={() => toggleCard('brief')}>
          <Field>
            <TextArea
              placeholder={t('startModal.briefPlaceholder')}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              maxLength={2000}
              rows={4}
            />
            <CharCount>{brief.length} / 2000</CharCount>
          </Field>
          </SettingCard>
          {editMode && (
          <SettingCard id="vocab" icon={<BookIcon size={16} />} title={t('startModal.card.vocab.title')} benefit={t('startModal.card.vocab.benefit')}
            summary={cardSummary.vocab.text} filled={cardSummary.vocab.filled} open={openCards.has('vocab')} onToggle={() => toggleCard('vocab')}>
            <Field>
              <Hint>
                {t('startModal.vocabulary.hintPart1', '여기 등록된 단어는 ')}<strong>{t('startModal.vocabulary.hintStrong1', 'Deepgram 이 음성인식 시 우선 매칭')}</strong>{t('startModal.vocabulary.hintPart2', '하고, AI 가 "remote work" 같은 구절을 잘못 듣는 문제를 고쳐줍니다.')}
                <br />
                <strong>{t('startModal.vocabulary.hintStrong2', '업로드한 문서가 최우선 소스')}</strong>{t('startModal.vocabulary.hintPart3', '입니다. 문서 인덱싱이 끝나면 자동으로 재추출되며, 그 전이면 아래 "문서 기반 재추출" 버튼으로 즉시 뽑을 수 있습니다.')}
              </Hint>
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <GenerateKeywordsBtn
                  type="button"
                  onClick={handleRefreshVocab}
                  disabled={refreshingVocab}
                  title={t('startModal.vocabulary.refreshTitle', '현재 인덱싱된 문서에서 어휘를 다시 추출 (기존 수동 추가 키워드는 유지)') as string}
                >
                  {refreshingVocab ? t('startModal.vocabulary.refreshing', '재추출 중...') : t('startModal.vocabulary.refresh', '문서 기반 재추출')}
                </GenerateKeywordsBtn>
              </div>

              {sessionKeywords.length > 0 ? (
                <KeywordChipList>
                  {sessionKeywords.map((kw, idx) => (
                    <KeywordChip key={idx}>
                      <span>{kw}</span>
                      <KeywordChipRemove onClick={() => removeSessionKeyword(idx)} aria-label={t('startModal.removeLabel')}>
                        <CloseIcon size={11} />
                      </KeywordChipRemove>
                    </KeywordChip>
                  ))}
                </KeywordChipList>
              ) : (
                <EmptyHint>{t('startModal.vocabulary.empty', '자동 추출된 어휘가 없습니다. 아래에서 직접 추가하세요.')}</EmptyHint>
              )}

              <KeywordAddRow>
                <ParticipantInput
                  placeholder={t('startModal.vocabulary.addPlaceholder', '단어/구절 추가 (쉼표나 엔터로 여러 개 한번에)') as string}
                  value={keywordInput}
                  onChange={(e) => setKeywordInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (isEnterAction(e)) {
                      e.preventDefault();
                      addSessionKeyword();
                    }
                  }}
                />
                <AddRowBtn type="button" onClick={addSessionKeyword} disabled={!keywordInput.trim()}>
                  <PlusIcon size={14} />
                </AddRowBtn>
              </KeywordAddRow>
            </Field>
          </SettingCard>
          )}
        </Body>

        {saveError && <SaveErrorSlot role="alert"><ErrorBanner>{saveError}</ErrorBanner></SaveErrorSlot>}
        <Footer>
          <FooterNote>{t('startModal.footerNote')}</FooterNote>
          <SecondaryBtn onClick={onClose}>{t('startModal.cancel')}</SecondaryBtn>
          <PrimaryBtn onClick={() => { void handleStart(); }} disabled={!canStart || saving}>
            {editMode ? t('startModal.saveBtn', '저장') : t('startModal.start')}
          </PrimaryBtn>
        </Footer>
      </ModalBox>
      {businessId && (
        <FilePicker
          open={filePickerOpen}
          onClose={() => setFilePickerOpen(false)}
          businessId={businessId}
          onPick={handleWorkspaceFilePick}
          title={t('startModal.fromWorkspace', '+ 워크스페이스 파일에서') as string}
          mode="existing"
          variant="modal"
          multiple
        />
      )}
    </Backdrop>
  );
};

export default StartMeetingModal;

// ─────────────────────────────────────────────────────────
// styled
// ─────────────────────────────────────────────────────────
const Backdrop = styled.div`
  position: fixed;
  inset: var(--pq-popup-top, 0px) 0 0;
  background: rgba(15, 23, 42, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2000;
  padding: 20px;
`;

const ModalBox = styled.div`
  width: 100%;
  max-width: 640px;
  background: #ffffff;
  border-radius: 16px;
  box-shadow: 0 24px 64px rgba(15, 23, 42, 0.2);
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - 40px);
  overflow: hidden;

  /* mobile: top/bottom 고정으로 GNB 피하고 화면 안에 확실히 배치 */
  @media (max-width: 640px) {
    position: fixed;
    top: calc(var(--pq-chrome-bottom, 56px) + 14px);
    bottom: auto;
    left: 16px;
    right: 16px;
    width: auto;
    max-width: none;
    max-height: calc(var(--vvh, 100vh) - 90px);
  }
`;

const Header = styled.div`
  padding: 24px 28px 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid #f1f5f9;
  flex-shrink: 0;
`;

const Title = styled.h2`
  font-size: 1.25rem;
  font-weight: 700;
  color: #0f172a;
  margin: 0;
`;

const CloseBtn = styled.button`
  /* touch-target-44: 폰 터치 타깃 (theme/tokens CONTROL.touchMin). 데스크탑 크기는 그대로. */
  @media (max-width: 640px) { min-width: 44px; min-height: 44px; }

  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: #64748b;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  &:hover {
    background: #f1f5f9;
    color: #0f172a;
  }
`;

const Body = styled.div`
  padding: 24px 28px;
  display: flex;
  flex-direction: column;
  gap: 22px;
  overflow-y: auto;
  flex: 1;
  min-height: 0;
`;

const Field = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const PurposeRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`;
const PurposeChip = styled.button<{ $active?: boolean }>`
  padding: 6px 14px;
  font-size: 0.75rem;
  font-weight: 600;
  color: ${(p) => (p.$active ? '#FFFFFF' : '#334155')};
  background: ${(p) => (p.$active ? '#14B8A6' : '#FFFFFF')};
  border: 1px solid ${(p) => (p.$active ? '#14B8A6' : '#CBD5E1')};
  border-radius: 999px;
  cursor: pointer;
  transition: all 0.15s;
  &:hover { background: ${(p) => (p.$active ? '#0D9488' : '#F8FAFC')}; }
  &:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(20,184,166,0.3); }
`;
const ProfileBanner = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 14px;
  background: #F0FDFA;
  border: 1px solid #99F6E4;
  border-radius: 10px;
  margin-bottom: 4px;
`;
const ProfileBannerText = styled.div`
  flex: 1;
  font-size: 0.78125rem;
  color: #0F766E;
  line-height: 1.5;
`;
const ProfileBannerLink = styled.a`
  flex-shrink: 0;
  padding: 4px 10px;
  font-size: 0.75rem;
  font-weight: 600;
  color: #0F766E;
  background: #fff;
  border: 1px solid #99F6E4;
  border-radius: 999px;
  text-decoration: none;
  white-space: nowrap;
  &:hover { background: #F0FDFA; border-color: #14B8A6; }
`;



const CheckboxLabel = styled.label`
  display: inline-flex; align-items: center; gap: 6px; cursor: pointer;
  font-size: 0.8125rem; color: #334155;
  input { accent-color: #14B8A6; cursor: pointer; }
`;
const LangRow = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  @media (max-width: 600px) {
    grid-template-columns: 1fr;
  }
`;

const Label = styled.label`
  font-size: 0.8125rem;
  font-weight: 600;
  color: #334155;
`;

const Required = styled.span`
  color: #dc2626;
`;

// 안내 문장 + [목소리 등록 →] — 폭이 모자라면 알약이 문장 아래 줄로 내려간다(폰에서 겹치던 것 — 2026-12-08 Fable 완성 점검 1)
const VoiceHintRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  font-size: 0.75rem;
  color: #94a3b8;
  margin-top: 4px;
  & > span { min-width: 0; }
`;

const SameLangFixBtn = styled.button`
  display: block; min-height: 36px; margin-top: 8px; padding: 0 12px;
  background: #ffffff; color: #92400e; border: 1px solid #fcd34d; border-radius: 8px;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover { background: #fef3c7; }
`;
const SameLangWarn = styled.div`margin: 6px 0 0; font-size: 0.75rem; line-height: 1.5; color: #B45309;`;
const Hint = styled.div`
  font-size: 0.75rem;
  color: #94a3b8;
  margin-top: 2px;
`;

const Input = styled.input`
  height: 44px;
  padding: 0 14px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  font-size: 0.875rem;
  color: #0f172a;
  transition: border-color 120ms, box-shadow 120ms;
  &::placeholder {
    color: #94a3b8;
  }
  &:focus {
    outline: none;
    border-color: #14b8a6;
    box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.15);
  }
`;

const TextArea = styled.textarea`
  padding: 12px 14px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  font-size: 0.875rem;
  color: #0f172a;
  font-family: inherit;
  line-height: 1.55;
  resize: vertical;
  min-height: 100px;
  transition: border-color 120ms, box-shadow 120ms;
  &::placeholder {
    color: #94a3b8;
    white-space: pre-line;
  }
  &:focus {
    outline: none;
    border-color: #14b8a6;
    box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.15);
  }
`;

const CharCount = styled.div`
  font-size: 0.6875rem;
  color: #94a3b8;
  text-align: right;
  margin-top: -2px;
`;

// KnowledgePage 새 지식 등록 폼과 동일 스타일 (UI 일관성)
const Dropzone = styled.div<{ $dragging: boolean }>`
  border: 2px dashed ${(p) => (p.$dragging ? '#14B8A6' : '#CBD5E1')};
  background: ${(p) => (p.$dragging ? '#F0FDFA' : '#F8FAFC')};
  border-radius: 12px;
  padding: 28px 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  cursor: pointer;
  transition: all 0.15s;
  text-align: center;
  &:hover {
    border-color: #14B8A6;
    background: #F0FDFA;
  }
`;

const DropzoneIcon = styled.div`
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #94A3B8;
`;

const DropzoneText = styled.div`
  font-size: 0.8125rem;
  color: #334155;
  font-weight: 600;
  text-align: center;
`;

const DropzoneSubText = styled.div`
  font-size: 0.6875rem;
  color: #94A3B8;
  font-weight: 400;
  margin-top: 2px;
`;

const Divider = styled.div`
  position: relative;
  text-align: center;
  margin: 4px 0;
  &::before {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    border-top: 1px solid #e2e8f0;
  }
`;


const EditModeBanner = styled.div`
  margin: -4px 0 12px;
  padding: 12px 14px;
  background: #f0fdfa;
  border: 1px solid #99f6e4;
  border-left: 3px solid #0d9488;
  border-radius: 8px;
  font-size: 0.75rem;
  color: #134e4a;
  line-height: 1.55;
  strong { color: #0f766e; font-weight: 700; }
`;


const GenerateKeywordsBtn = styled.button`
  padding: 8px 14px;
  background: #ffffff;
  color: #0d9488;
  border: 1px solid #99f6e4;
  border-radius: 8px;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 120ms;
  &:hover:not(:disabled) {
    background: #f0fdfa;
    border-color: #0d9488;
  }
  &:disabled {
    color: #cbd5e1;
    border-color: #e2e8f0;
    cursor: not-allowed;
  }
`;

const KeywordAddRow = styled.div`
  display: flex;
  gap: 6px;
  margin-top: 8px;
`;

const KeywordChipList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
  padding: 10px;
  background: #f8fafc;
  border-radius: 8px;
  max-height: 200px;
  overflow-y: auto;
`;

const KeywordChip = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 4px 4px 10px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  font-size: 0.75rem;
  color: #0f172a;
`;

const KeywordChipRemove = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  background: none;
  border: none;
  border-radius: 50%;
  color: #94a3b8;
  cursor: pointer;
  &:hover { color: #dc2626; background: #fef2f2; }
`;

const EmptyHint = styled.div`
  padding: 12px;
  margin-top: 8px;
  background: #f8fafc;
  color: #94a3b8;
  font-size: 0.75rem;
  text-align: center;
  border-radius: 8px;
`;


const PQRow = styled.div`
  display: flex;
  gap: 6px;
  margin-top: 4px;
  align-items: flex-start;
`;

const PQQuestionText = styled.div`
  flex: 1;
  font-size: 0.8125rem;
  color: #0f172a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const CSVDropzone = styled.div<{ $dragging?: boolean; $uploading?: boolean }>`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border: 2px dashed ${(p) => (p.$dragging ? '#0d9488' : '#cbd5e1')};
  background: ${(p) => (p.$dragging ? '#f0fdfa' : p.$uploading ? '#f8fafc' : '#ffffff')};
  color: #475569;
  border-radius: 10px;
  cursor: ${(p) => (p.$uploading ? 'wait' : 'pointer')};
  transition: border-color 120ms, background 120ms;
  &:hover {
    ${(p) => !p.$uploading && 'border-color: #0d9488; background: #f0fdfa;'}
  }
`;

const LengthRow = styled.div`
  display: flex;
  gap: 6px;
  margin-bottom: 4px;
`;

const LengthBtn = styled.button<{ $active?: boolean }>`
  flex: 1;
  padding: 10px 12px;
  border: 1px solid ${(p) => (p.$active ? '#0d9488' : '#e2e8f0')};
  background: ${(p) => (p.$active ? '#0d9488' : '#ffffff')};
  color: ${(p) => (p.$active ? '#ffffff' : '#475569')};
  font-size: 0.75rem;
  font-weight: 600;
  border-radius: 8px;
  cursor: pointer;
  transition: all 120ms;
  &:hover {
    border-color: ${(p) => (p.$active ? '#0f766e' : '#0d9488')};
  }
`;

const TemplateLink = styled.button`
  display: inline-block;
  margin-top: 6px;
  padding: 0;
  background: none;
  border: none;
  font-size: 0.6875rem;
  color: #0d9488;
  text-decoration: none;
  cursor: pointer;
  &:hover { text-decoration: underline; }
`;

const HeaderRight = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 10px;
`;

const DraftBadge = styled.span`
  display: inline-flex;
  align-items: center;
  padding: 3px 8px;
  font-size: 0.625rem;
  font-weight: 700;
  color: #0f766e;
  background: #ccfbf1;
  border-radius: 4px;
  letter-spacing: 0.03em;
`;

const DraftResetBtn = styled.button`
  padding: 5px 10px;
  background: #ffffff;
  color: #64748b;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  font-size: 0.6875rem;
  font-weight: 500;
  cursor: pointer;
  transition: all 120ms;
  &:hover {
    background: #f8fafc;
    color: #dc2626;
    border-color: #fecaca;
  }
`;

const DividerText = styled.span`
  position: relative;
  background: #ffffff;
  padding: 0 12px;
  font-size: 0.6875rem;
  color: #94a3b8;
  font-weight: 500;
`;

const PickerRow = styled.div`
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 8px;
`;
const WorkspaceFileBtn = styled.button`
  height: 32px; padding: 0 12px;
  background: #FFFFFF; color: #0F766E;
  border: 1px solid #14B8A6; border-radius: 6px;
  font-size: 0.75rem; font-weight: 600; cursor: pointer;
  transition: all 0.15s;
  &:hover { background: #F0FDFA; }
`;
const PickerHint = styled.div`
  font-size: 0.6875rem; color: #94A3B8;
`;
const WorkspaceTag = styled.span`
  flex-shrink: 0;
  padding: 1px 6px; border-radius: 4px;
  background: #F0FDFA; color: #0F766E;
  font-size: 0.625rem; font-weight: 600;
`;
const FileList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
`;

const FileRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
`;

const FileIcon = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  background: #f0fdfa;
  color: #0d9488;
  border-radius: 6px;
  flex-shrink: 0;
`;

const FileName = styled.div`
  flex: 1;
  font-size: 0.8125rem;
  color: #0f172a;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const FileSize = styled.div`
  font-size: 0.6875rem;
  color: #94a3b8;
  flex-shrink: 0;
`;

const RemoveBtn = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  background: transparent;
  border: none;
  border-radius: 4px;
  color: #94a3b8;
  cursor: pointer;
  flex-shrink: 0;
  &:hover {
    background: #f1f5f9;
    color: #475569;
  }
`;








const Footer = styled.div`
  padding: 16px 28px 24px;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  border-top: 1px solid #f1f5f9;
  flex-shrink: 0;
`;

const SecondaryBtn = styled.button`
  height: 42px;
  padding: 0 22px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #475569;
  border-radius: 8px;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  &:hover {
    background: #f8fafc;
    border-color: #cbd5e1;
  }
`;

const PrimaryBtn = styled.button`
  height: 42px;
  padding: 0 26px;
  border: none;
  background: #14b8a6;
  color: #ffffff;
  border-radius: 8px;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 120ms;
  &:hover:not(:disabled) {
    background: #0d9488;
  }
  &:active:not(:disabled) {
    background: #0f766e;
  }
  &:disabled {
    background: #cbd5e1;
    cursor: not-allowed;
  }
`;

const ParticipantList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 4px;
`;

const ParticipantRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
`;

const ParticipantName = styled.div`
  font-size: 0.875rem;
  font-weight: 600;
  color: #0f172a;
  flex-shrink: 0;
`;

const ParticipantRole = styled.div`
  flex: 1;
  font-size: 0.75rem;
  color: #64748b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const ParticipantPick = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 6px;
  min-width: 0;
`;

const ParticipantInputs = styled.div`
  display: grid;
  grid-template-columns: 1fr 1.4fr auto;
  gap: 6px;
`;

const ParticipantInput = styled.input`
  height: 38px;
  padding: 0 12px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  font-size: 0.8125rem;
  color: #0f172a;
  &::placeholder {
    color: #94a3b8;
  }
  &:focus {
    outline: none;
    border-color: #14b8a6;
    box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.15);
  }
`;

const AddRowBtn = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  background: #14b8a6;
  color: #ffffff;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  &:hover:not(:disabled) {
    background: #0d9488;
  }
  &:disabled {
    background: #cbd5e1;
    cursor: not-allowed;
  }
`;

const UrlRow = styled.div`
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 6px;
`;

const UrlStatus = styled.span`
  font-size: 0.6875rem;
  color: #94a3b8;
  flex-shrink: 0;
  padding: 2px 8px;
  background: #f1f5f9;
  border-radius: 10px;
`;

const SaveErrorSlot = styled.div`padding: 0 24px;`;
const ErrorBanner = styled.div`
  padding: 10px 12px;
  background: #fff1f2;
  color: #9f1239;
  border: 1px solid #fecdd3;
  border-radius: 8px;
  font-size: 0.8125rem;
  font-weight: 500;
`;
