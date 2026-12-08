// MemoView — Q Note 페이지의 우측 panel 에서 text 메모 풀모드 편집 (사이클 N+17).
//
// 정책:
//  - composingMemo (신규 빈 메모) OR activeSession.input_type === 'text' (기존 메모 클릭) 시 노출
//  - PostEditor (TipTap RichEditor) 풀모드 — 코드블록·서식·이미지·table 모두
//  - 헤더: 제목 (자동 추출 / 클릭 편집) + 저장 상태 dot + visibility chip + 삭제
//  - 자동저장 1초 debounce — popup 과 동일 패턴
//
// popup (우하단 FAB) vs MemoView (페이지 안 우측 panel):
//  - popup: 다른 페이지 작업 중 빠른 캡처. 작은 floating window.
//  - MemoView: Q Note 페이지 안 메모 전용 작업. 넓은 영역 풀모드 편집.
//  - 양쪽 같은 sessions.body 컬럼 (JSON.stringify(doc)) 사용 → 즉시 동기화.
import React, { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { createSession, updateSession, generateSessionSummary } from '../../services/qnote';
import type { QNoteSession } from '../../services/qnote';
import { useAuth } from '../../contexts/AuthContext';
import NoteAiRequest from '../../components/QNote/NoteAiRequest';
import NoteExportMenu from '../../components/QNote/NoteExportMenu';
import { noteExportLabels } from '../../utils/qnoteExportDoc';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { saveSummaryAsDoc } from '../../utils/qnoteSummaryDoc';
import { useNoteTaskExtraction } from '../../hooks/useNoteTaskExtraction';
import TaskCandidateCard, { type CandidateData } from '../../components/Common/TaskCandidateCard';
import CueTaskBar from '../../components/QTask/CueTaskBar';
import { parseBodyToDoc, deriveTitleFromDoc, isDocEmpty } from '../../utils/qnoteBody';
import VisibilityChip from '../../components/Common/VisibilityChip';
import FocusBlock, { useFocusBlock, FocusBlockToggle } from '../../components/Common/FocusBlock';
import { PanelHeaderBar, DetailMetaBar, DetailMetaLeft, DetailMetaRight } from '../../components/Layout/PanelHeader';
import AiAssistButton from '../../components/Common/AiAssistButton';
import type { VLevel } from '../../components/Common/VisibilityBadge';
import SessionTaxonomyBar from '../../components/QNote/SessionTaxonomyBar';
import QNoteShareModal from '../../components/QNote/QNoteShareModal';
import { isEnterAction } from '../../utils/imeKey';
import { useLeaveSave } from '../../hooks/useLeaveSave';
import { lazyRetry } from '../../utils/lazyWithRetry';

const PostEditor = lazyRetry(() => import('../../components/Docs/PostEditor'));

interface Props {
  session: QNoteSession | null;
  businessId: number;
  // 사이클 N+17 hotfix — NewNoteModal 에서 선택한 project/client prefill (신규 메모일 때만)
  prefillProjectId?: number | null;
  prefillClientId?: number | null;
  // 본문 prefill — 음성 캡처(`/notes?prefill=`)·PWA 공유로 들어온 평문. 신규 메모일 때만.
  //   이게 없으면 받아쓴 텍스트가 페이지 전환과 함께 버려진다(옛 `/memo?voice=` 의 실제 증상).
  prefillText?: string | null;
  onCreated: (session: QNoteSession) => void;
  onUpdated: (session: QNoteSession) => void;
  onDelete: (id: number) => void;
  onClose: () => void;
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error';
const SAVE_DEBOUNCE_MS = 1000;

function timeAgo(t: (k: string, opts?: any) => string, savedAt: number | null): string {
  if (!savedAt) return '';
  const sec = Math.floor((Date.now() - savedAt) / 1000);
  if (sec < 5) return t('memoPopup.savedJustNow') as string;
  if (sec < 60) return t('memoPopup.savedAt', { ago: `${sec}s` }) as string;
  const min = Math.floor(sec / 60);
  if (min < 60) return t('memoPopup.savedAt', { ago: `${min}m` }) as string;
  return t('memoPopup.savedAt', { ago: `${Math.floor(min / 60)}h` }) as string;
}

// TipTap doc → plain text (요약 입력용). 블록 단위 줄바꿈.
function docToPlainText(doc: unknown): string {
  if (!doc || typeof doc !== 'object') return '';
  const blockText = (node: any): string => {
    if (!node) return '';
    if (typeof node.text === 'string') return node.text;
    if (Array.isArray(node.content)) return node.content.map(blockText).join('');
    return '';
  };
  const content = Array.isArray((doc as any).content) ? (doc as any).content : [];
  const lines: string[] = [];
  for (const block of content) {
    const txt = blockText(block).trim();
    if (txt) lines.push(txt);
  }
  return lines.join('\n');
}

const MemoView: React.FC<Props> = ({ session, businessId, prefillProjectId, prefillClientId, prefillText, onCreated, onUpdated, onDelete, onClose }) => {
  // prefillClientId — sessions 컬럼 X. 다음 사이클 source_meta 등에 보존 예정 (props interface 만 받아둠).
  void prefillClientId;
  const { t } = useTranslation('qnote');
  // 기존 메모면 그 body 가 우선. 신규(session=null)일 때만 prefill 평문을 초기 doc 으로 쓴다 —
  //   섞으면 저장된 메모를 열었을 때 옛 공유 텍스트가 본문을 덮어쓴다.
  const [doc, setDoc] = useState<unknown>(() => parseBodyToDoc(session ? session.body : (prefillText || null)));
  const [sessionId, setSessionId] = useState<number | null>(session?.id ?? null);
  const { user } = useAuth();
  const [saveState, setSaveState] = useState<SaveState>(session ? 'saved' : 'idle');
  const [savedAt, setSavedAt] = useState<number | null>(session ? Date.now() : null);
  const [tick, setTick] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // 메모 «크게 쓰기» — 본문만 화면 가운데 판으로(components/Common/FocusBlock). 메모마다 이 화면이 새로 그려진다(QNotePage key).
  const memoFocus = useFocusBlock();
  const [shareOpen, setShareOpen] = useState(false);

  // ★ 메모를 쓰는 동안은 새 빌드 자동 새로고침을 막는다 (BuildVersionGuard 계약).
  //   메모도 자동저장이라, 저장이 끝나는 순간 "미저장 없음" 이 되어 reload 가 열린다.
  //   문서 편집에서 실제로 그렇게 화면이 닫혔다(운영 신고 2026-08-21) — 같은 구멍을 여기서도 막는다.
  useEffect(() => {
    document.body.dataset.editingActive = '1';
    return () => { delete document.body.dataset.editingActive; };
  }, []);

  // N+88 — 메모 요약 (body 기반, 영속). session.summary_* 로 표시.
  const navigate = useNavigate();
  const [summarizing, setSummarizing] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [reSummarizeOpen, setReSummarizeOpen] = useState(false);
  const [reSummarizeInput, setReSummarizeInput] = useState('');
  const [savingDoc, setSavingDoc] = useState(false);
  const [docSaved, setDocSaved] = useState(false);
  const [aiDocSavedKey, setAiDocSavedKey] = useState<string | null>(null);  // 2026-11-20 AI 추가 요청 결과 → 문서
  const [savingAiDoc, setSavingAiDoc] = useState(false);
  // ★ 2026-10-16 (Irene: *"메모쓰기 가면 모바일에서 커서가 안보여 … AI 요약 생성, 업무추출 … 너무 길게 내용을 잡아먹어.
  //   버튼들로 모아서"*) — 요약·업무 두 밴드가 에디터 위에 늘 펼쳐져(스크롤 밖 고정) 폰에서 키보드가 뜨면
  //   본문 자리가 남지 않았다. 이제 밴드2 오른쪽 버튼 두 개가 «하나의 칸» 을 연다. 칸은 본문 스크롤 안이라
  //   글을 쓰면 위로 밀려 사라진다. 한 번에 하나만 연다(둘을 같이 펼치면 옛 상태와 같다).
  const [aiPanel, setAiPanel] = useState<'summary' | 'tasks' | null>(null);

  // N+88 — 메모 업무 추출 (음성 review 와 동일 공유 훅, getText=body 평문)
  const noteTasks = useNoteTaskExtraction(businessId || null, sessionId, {
    enabled: !!sessionId,
    getText: () => docToPlainText(doc),
    title: deriveTitleFromDoc(doc) || '',
    emptyMsg: t('page.summary.emptyHint') as string,
    failMsg: t('page.tasks.extractFailed') as string,
    noneMsg: t('extract.none', '추출할 업무를 찾지 못했어요.') as string,
    unavailableMsg: t('extract.aiUnavailable', 'AI 서비스를 잠시 사용할 수 없어요. 잠시 후 다시 시도해 주세요.') as string,
    limitMsg: t('extract.limit', 'Cue 사용 한도를 다 써서 업무를 뽑지 못했어요.') as string,
  });

  const saveMemoSummaryAsDoc = async () => {
    if (!session?.summary_full || !businessId) return;
    setSavingDoc(true);
    setSummaryError(null);
    try {
      await saveSummaryAsDoc({
        businessId,
        title: `${session.title || 'Q Note'} — ${t('page.summary.title')}`,
        keyPoints: session.summary_key_points || [],
        full: session.summary_full || '',
        labels: { keyPoints: t('page.summary.keyPointsLabel') as string, full: t('page.summary.fullLabel') as string },
      });
      setDocSaved(true);
    } catch (e) {
      setSummaryError((e as Error).message || (t('page.summary.saveDocFailed') as string));
    } finally {
      setSavingDoc(false);
    }
  };

  // 2026-11-20 — AI 추가 요청 결과 → 문서(요약 저장과 같은 사적 기본)
  const saveMemoAiAsDoc = async () => {
    if (!session?.ai_request_result || !businessId || !sessionId) return;
    setSavingAiDoc(true);
    setSummaryError(null);
    try {
      const docTitle = t('aiRequest.docTitle', 'AI 요청 결과') as string;
      await saveSummaryAsDoc({
        businessId,
        title: `${session.title || 'Q Note'} — ${docTitle}`,
        keyPoints: [],
        full: session.ai_request_result || '',
        labels: { keyPoints: t('page.summary.keyPointsLabel') as string, full: session.ai_request_text || docTitle },
      });
      setAiDocSavedKey(`${sessionId}:${session.ai_request_at || ''}`);
    } catch (e) {
      setSummaryError((e as Error).message || (t('page.summary.saveDocFailed') as string));
    } finally {
      setSavingAiDoc(false);
    }
  };

  const runMemoSummary = async (instruction?: string) => {
    if (!sessionId) return;
    setSummaryError(null);
    setSummarizing(true);
    try {
      const text = docToPlainText(doc).trim();
      if (!text) { setSummaryError(t('page.summary.emptyHint') as string); return; }
      const data = await generateSessionSummary(sessionId, text, instruction);
      if (session) {
        onUpdated({ ...session, summary_key_points: data.key_points, summary_full: data.full_summary, summarized_at: new Date().toISOString() });
      }
      setDocSaved(false);  // 새 요약 → 문서 저장 상태 리셋
    } catch (e) {
      setSummaryError((e as Error).message || (t('page.summary.failed') as string));
    } finally {
      setSummarizing(false);
    }
  };

  const dirtyRef = useRef(false);
  // ★ "안 고친 상태" 의 표현은 둘이다 — 서버가 준 값과, 에디터가 스키마 기본값을 붙여 내놓은 값.
  //   둘 중 어느 쪽이든 그대로면 저장하지 않는다. 이게 없으면 **메모를 열기만 해도 저장이 나가**
  //   수정일이 오늘로 바뀐다(Q docs 와 같은 사고, 2026-09-05).
  //   정규화본은 PostEditor 의 onReady(=onCreate)가 알려준다 — 포커스 같은 추측치를 쓰지 않는다.
  const baseDocRef = useRef<string | null>(JSON.stringify(parseBodyToDoc(session ? session.body : (prefillText || null))));
  const normDocRef = useRef<string | null>(null);
  const savedOnceRef = useRef(false);
  const isUnchanged = useCallback((next: unknown) => {
    const j = JSON.stringify(next);
    if (j === baseDocRef.current) return true;
    // 정규화본 예외는 **첫 저장 전까지만** — 저장 뒤에는 되돌린 것도 반영돼야 한다.
    return !savedOnceRef.current && j === normDocRef.current;
  }, []);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionIdRef = useRef<number | null>(sessionId);
  sessionIdRef.current = sessionId;

  // session prop 변경 시 (다른 메모 click) doc 갱신
  //   ★ 첫 실행은 건너뛴다 — useState 초기화가 이미 doc 을 세웠고, 이 effect 는 mount 시에도
  //     한 번 도는데 신규 메모(session=null)면 빈 doc 으로 덮어써 **prefill 을 지운다.**
  const didInitRef = useRef(false);
  useEffect(() => {
    if (!didInitRef.current) { didInitRef.current = true; return; }
    const nextDoc = parseBodyToDoc(session?.body);
    baseDocRef.current = JSON.stringify(nextDoc);
    normDocRef.current = null;
    savedOnceRef.current = false;
    setDoc(nextDoc);
    setSessionId(session?.id ?? null);
    setSaveState(session ? 'saved' : 'idle');
    setSavedAt(session ? Date.now() : null);
    dirtyRef.current = false;
    setAiPanel(null);
  }, [session?.id]);  // eslint-disable-line react-hooks/exhaustive-deps

  // leaving — 나가며 저장(hooks/useLeaveSave: 언마운트·pagehide·로그아웃/전환). 부모 콜백을 부르지 않는다 —
  //   onCreated/onUpdated 는 활성 메모·주소를 **이 메모로** 되돌리므로 방금 누른 다른 메모에서 끌려온다.
  //   목록 갱신은 메모 팝업과 같은 전역 이벤트로 알린다.
  const saveDoc = useCallback(async ({ leaving }: { leaving: boolean }) => {
    if (isDocEmpty(doc)) return undefined;
    const title = deriveTitleFromDoc(doc);
    const bodyJson = JSON.stringify(doc);
    setSaveState('saving');
    try {
      if (sessionIdRef.current) {
        const updated = await updateSession(sessionIdRef.current, { title, body: bodyJson } as any);
        setSavedAt(Date.now()); setSaveState('saved');
        dirtyRef.current = false;
        baseDocRef.current = bodyJson; savedOnceRef.current = true;
        if (leaving) { try { window.dispatchEvent(new CustomEvent('qnote-session-updated', { detail: { id: updated.id } })); } catch { /* noop */ } }
        // savemerge-exempt: 받는 쪽(QNotePage)이 applySessionPatch 로 덧입힌다
        else onUpdated(updated);
        return updated;
      }
      // 사이클 N+17 hotfix — NewNoteModal prefill (project_id) 반영.
      // project_id 가 있으면 visibility L2 자동 설정. client_id 는 sessions 테이블 컬럼 X
      // (다음 사이클 컬럼 추가 후 메타 보존).
      const created = await createSession({
        business_id: businessId, title, input_type: 'text', body: bodyJson,
        ...(prefillProjectId ? { project_id: prefillProjectId } : {}),
      } as any);
      sessionIdRef.current = created.id;   // 언마운트 뒤엔 렌더가 없다 — 다음 저장이 또 만들지 않게(useLeaveSave 주석)
      setSessionId(created.id);
      setSavedAt(Date.now()); setSaveState('saved');
      dirtyRef.current = false;
      baseDocRef.current = bodyJson; savedOnceRef.current = true;
      if (leaving) { try { window.dispatchEvent(new CustomEvent('qnote-session-created', { detail: { id: created.id } })); } catch { /* noop */ } }
      else onCreated(created);
      return created;
    } catch (e) {
      setSaveState('error'); throw e;
    }
  }, [doc, businessId, onCreated, onUpdated]);
  const { persist } = useLeaveSave(saveDoc, dirtyRef, debounceRef, { label: 'MemoView' });

  useEffect(() => {
    if (!dirtyRef.current) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => { persist().catch(() => null); }, SAVE_DEBOUNCE_MS);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [doc, persist]);
  useEffect(() => {
    if (saveState !== 'saved') return;
    const id = setInterval(() => setTick(x => x + 1), 10_000);
    return () => clearInterval(id);
  }, [saveState]);
  void tick;

  const titleDisplay = deriveTitleFromDoc(doc) || (t('memoPopup.idleNew') as string);
  const { formatDate: fmtWsDate } = useTimeFormat();
  const buildExportInput = () => ({   // 내려받기·인쇄 재료 — 편집기 본문(doc) 그대로 + 요약·AI 추가 요청 결과 (2026-12-08)
    title: titleDisplay,
    subtitle: session?.created_at ? fmtWsDate(session.created_at) : '',
    keyPoints: session?.summary_key_points || [],
    summary: session?.summary_full || '',
    aiRequest: session?.ai_request_result ? { prompt: session.ai_request_text || null, result: session.ai_request_result } : null,
    body: doc,
    labels: noteExportLabels(t),
  });

  return (
    <Wrap>
      {/* ★ 상세는 **두 밴드**로 끝낸다 (CLAUDE.md 페이지 레이아웃 표준 3).
          2026-09-06 이전에는 제목·저장상태·분류/태그를 헤더 **안에 세로로 쌓아** 헤더가
          60px 계약을 넘겼다 — 좌우 패널의 밑줄이 서로 다른 y 에 서서 "틀어져" 보인다
          (Irene 2026-09-06 "노트는 틀어지네"). 표준의 금지 항목 그대로였다:
          "헤더 안에 여러 줄(제목+부제) 쌓기 금지 — 부제/메타는 헤더 밖(아래)으로". */}
      <Header data-testid="panel-header">
        <TitleArea>
          <Title>{titleDisplay}</Title>
        </TitleArea>
        <HeaderActions>
          {/* N+88 — 메모도 공개 chip + 공유 (음성 review·Q docs 와 통일) */}
          {sessionId && session && (
            <VisibilityChip level={(session.visibility as VLevel) || 'L1'} onClick={() => setShareOpen(true)} />
          )}
          {sessionId && (
            <IconBtn
              type="button"
              onClick={() => setShareOpen(true)}
              title={t('memoPopup.share', { defaultValue: '공유' }) as string}
              aria-label={t('memoPopup.share', { defaultValue: '공유' }) as string}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
              </svg>
            </IconBtn>
          )}
          {/* PDF·워드·인쇄 + 삭제 — 음성 노트·문서 상세와 같은 ⋯ (2026-12-08). 삭제를 ⋯ 안으로 옮겨 머리줄 아이콘 버튼이 4개가 되지 않게(상세 헤더 규칙) */}
          {sessionId && (
            <NoteExportMenu getInput={buildExportInput} businessId={businessId} extraItems={[{
                key: 'delete', testId: 'memo-delete', dividerBefore: true, danger: true,
                label: t('memoPopup.delete', { defaultValue: '메모 삭제' }) as string,
                icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>,
                onClick: () => setConfirmDelete(true),
              }]} />
          )}
          <IconBtn
            type="button"
            onClick={() => {
              // 사이클 N+17 hotfix — 빈 메모 닫기 시 자동 delete (URL 즉시 생성 정책의 cleanup).
              if (sessionId && isDocEmpty(doc)) {
                onDelete(sessionId);
                return;
              }
              onClose();
            }}
            title={t('memoPopup.close') as string}
            aria-label={t('memoPopup.close') as string}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </IconBtn>
        </HeaderActions>
      </Header>
      {/* 밴드2 — 저장 상태와 분류/태그. 제목 줄에서 내려온 것들이다. */}
      <MetaBand data-pq-writing-hide="">
        <DetailMetaLeft>
          <Status>
            <Dot $tone={saveState} />
            {saveState === 'saving' && (t('memoPopup.savingNow') as string)}
            {saveState === 'saved' && timeAgo(t as any, savedAt)}
            {saveState === 'error' && (t('memoPopup.errorRetry') as string)}
            {saveState === 'idle' && !sessionId && (t('memoPopup.idleNew') as string)}
          </Status>
          {/* 운영 #54 — 메모 분류/태그 (음성 review 와 동일 컴포넌트) */}
          {sessionId && session && (
            <SessionTaxonomyBar
              sessionId={sessionId}
              category={session.category ?? null}
              tags={session.tags ?? null}
              editable
              onChange={(patch) => onUpdated({ ...session, ...patch })}
            />
          )}
        </DetailMetaLeft>
        {/* AI 도구 — 요약·업무를 버튼 두 개로 모았다. 저장된 메모일 때만(요약·추출은 세션에 붙는다).
            크게 쓰기 — 메모 본문만 화면 가운데 판으로(FocusBlock). 새 메모에서도 쓴다. */}
          <DetailMetaRight>
            {sessionId && (<>
            <AiAssistButton
              testId="memo-ai-summary"
              pressed={aiPanel === 'summary'}
              loading={summarizing}
              onClick={() => {
                if (aiPanel === 'summary') { setAiPanel(null); return; }
                setAiPanel('summary');
                // 요약이 아직 없으면 누르는 것이 곧 «만들기» 다 — 빈 칸을 열고 또 누르게 하지 않는다.
                if (!session?.summary_full && !summarizing) runMemoSummary();
              }}
              label={summarizing ? (t('page.summary.generating', '생성 중...') as string) : (t('memoAi.summary', 'AI 요약') as string)}
              title={t('page.summary.emptyHint', 'AI가 이 회의의 핵심을 요약합니다.') as string}
              icon={SummaryIcon}
            />
            <AiAssistButton
              testId="memo-ai-tasks"
              pressed={aiPanel === 'tasks'}
              onClick={() => setAiPanel((v) => (v === 'tasks' ? null : 'tasks'))}
              label={t('page.tasks.title', '업무') as string}
              count={noteTasks.candidates.length}
              title={t('memoAi.tasksHint', 'AI 업무 추출 · Cue 에게 업무 추가') as string}
            />
            </>)}
            <FocusBlockToggle on={memoFocus.on} onToggle={memoFocus.toggle} testId="memo-focus-toggle" />
          </DetailMetaRight>
      </MetaBand>

      <Body>
        {/* AI 칸은 본문 스크롤 **안** — 에디터 툴바(sticky)가 그 위로 붙고, 글을 쓰면 칸은 위로 밀려 사라진다. */}
          {aiPanel === 'summary' && (
            <AiPanelSection data-pq-writing-hide="" data-testid="memo-ai-panel" aria-label={t('page.summary.title', '요약') as string}>
              <MemoSummaryTop>
                <MemoSummaryTitle>{t('page.summary.title', '요약')}</MemoSummaryTitle>
                <MemoSummaryActions>
                  {session?.summary_full && (docSaved ? (
                    <MemoSummarySaved>
                      <MemoSummarySavedText>{t('page.summary.savedDoc', '문서 저장됨')}</MemoSummarySavedText>
                      <MemoSummaryLink type="button" onClick={() => navigate('/docs')}>{t('page.summary.viewDoc', '보기')}</MemoSummaryLink>
                    </MemoSummarySaved>
                  ) : (
                    <MemoSummaryDocBtn type="button" onClick={saveMemoSummaryAsDoc} disabled={savingDoc}>
                      {savingDoc ? t('page.summary.savingDoc', '저장 중...') : t('page.summary.saveDoc', '문서로 저장')}
                    </MemoSummaryDocBtn>
                  ))}
                  {session?.summary_full && (
                    <MemoSummaryRegen type="button" onClick={() => setReSummarizeOpen((v) => !v)} disabled={summarizing}>
                      {t('page.summary.regenerate', '재요약')}
                    </MemoSummaryRegen>
                  )}
                  <PanelClose type="button" onClick={() => setAiPanel(null)}
                    title={t('memoPopup.close') as string} aria-label={t('memoPopup.close') as string}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  </PanelClose>
                </MemoSummaryActions>
              </MemoSummaryTop>
              {reSummarizeOpen && session?.summary_full && (
                <MemoReRow>
                  <MemoReInput
                    value={reSummarizeInput}
                    onChange={(e) => setReSummarizeInput(e.target.value)}
                    placeholder={t('page.summary.reInstructionPh', '어떻게 다시 요약할까요?') as string}
                    onKeyDown={(e) => { if (isEnterAction(e) && !e.nativeEvent.isComposing) { e.preventDefault(); if (!summarizing) { runMemoSummary(reSummarizeInput); setReSummarizeOpen(false); setReSummarizeInput(''); } } }}
                  />
                  <MemoSummaryDocBtn type="button" disabled={summarizing} onClick={() => { runMemoSummary(reSummarizeInput); setReSummarizeOpen(false); setReSummarizeInput(''); }}>
                    {summarizing ? t('page.summary.generating', '생성 중...') : t('page.summary.reSubmit', '다시 요약')}
                  </MemoSummaryDocBtn>
                </MemoReRow>
              )}
              {session?.summary_full ? (
                <>
                  {(session.summary_key_points || []).length > 0 && (
                    <MemoSummaryPoints>
                      {(session.summary_key_points || []).map((p, i) => <li key={i}>{p}</li>)}
                    </MemoSummaryPoints>
                  )}
                  <MemoSummaryFull>{session.summary_full}</MemoSummaryFull>
                </>
              ) : (
                !summaryError && (
                  <MemoSummaryHint role="status">
                    {summarizing ? t('page.summary.generating', '생성 중...') : t('page.summary.emptyHint', 'AI가 이 회의의 핵심을 요약합니다.')}
                  </MemoSummaryHint>
                )
              )}
              {summaryError && <MemoSummaryError>{summaryError}</MemoSummaryError>}
              {!session?.summary_full && !summarizing && summaryError && (
                <MemoSummaryRetry>
                  <MemoSummaryDocBtn type="button" onClick={() => runMemoSummary()}>
                    {t('page.summary.generate', 'AI 요약 생성')}
                  </MemoSummaryDocBtn>
                </MemoSummaryRetry>
              )}
              {/* 2026-11-20 — 기본 요약 아래 «AI 추가 요청»(음성 노트와 같은 컴포넌트) */}
              {sessionId && session && (
                <NoteAiRequest
                  key={sessionId}
                  sessionId={sessionId}
                  value={session}
                  getText={() => docToPlainText(doc)}
                  summary={session.summary_full}
                  emptyTextMsg={t('aiRequest.errEmptyMemo', '메모에 내용이 없어요. 먼저 내용을 적어 주세요.') as string}
                  canRequest={String(session.user_id) === String(user?.id)}
                  onChange={(next) => onUpdated({ ...session, ...next })}
                  onSaveDoc={businessId ? saveMemoAiAsDoc : undefined}
                  docSaved={aiDocSavedKey === `${sessionId}:${session.ai_request_at || ''}`}
                  savingDoc={savingAiDoc}
                  onViewDoc={() => navigate('/docs')}
                />
              )}
            </AiPanelSection>
          )}

          {/* N+88 — 메모 업무 추출 (음성 review 와 동일 TaskCandidateCard) */}
          {aiPanel === 'tasks' && (
            <AiPanelSection data-pq-writing-hide="" data-testid="memo-ai-panel" aria-label={t('page.tasks.title', '업무') as string}>
              <MemoSummaryTop>
                <MemoSummaryTitle>{t('page.tasks.title', '업무')}</MemoSummaryTitle>
                <MemoSummaryActions>
                  <AiAssistButton
                    onClick={noteTasks.extract}
                    loading={noteTasks.extracting}
                    label={noteTasks.extracting ? (t('page.tasks.extracting', '추출 중...') as string) : (t('page.tasks.extract', '업무 추출') as string)}
                    title={t('page.tasks.emptyHint', '회의에서 실행할 업무를 AI가 찾아 후보로 제안합니다.') as string}
                  />
                  <PanelClose type="button" onClick={() => setAiPanel(null)}
                    title={t('memoPopup.close') as string} aria-label={t('memoPopup.close') as string}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  </PanelClose>
                </MemoSummaryActions>
              </MemoSummaryTop>
              {noteTasks.error && <MemoSummaryError>{noteTasks.error}</MemoSummaryError>}
              {noteTasks.notice && <MemoSummaryHint role="status">{noteTasks.notice}</MemoSummaryHint>}
              {noteTasks.candidates.length > 0 ? (
                <MemoTaskList>
                  {noteTasks.candidates.map((c) => {
                    const cd: CandidateData = {
                      id: c.id, title: c.title, description: c.description,
                      guessed_assignee: c.guessedAssignee ? { user_id: c.guessedAssignee.id, name: c.guessedAssignee.name } : null,
                      guessed_due_date: c.guessed_due_date, similar_task_id: c.similar_task_id,
                    };
                    return (
                      <TaskCandidateCard key={c.id} candidate={cd} members={noteTasks.members}
                        onRegister={noteTasks.register} onReject={noteTasks.reject} busy={noteTasks.busy === c.id} />
                    );
                  })}
                </MemoTaskList>
              ) : (
                !noteTasks.extracting && !noteTasks.notice && !noteTasks.error && <MemoSummaryHint>{t('page.tasks.emptyHint', '회의에서 실행할 업무를 AI가 찾아 후보로 제안합니다.')}</MemoSummaryHint>
              )}
              {/* 2026-10-15 — 음성 노트와 같은 «못 찾으면 한 줄로 Cue 에게» (메일 작업대 «한 줄 업무 등록» 과 같은 CueTaskBar) */}
              {businessId && (
                <MemoTaskQuickAdd data-testid="qnote-task-quickadd">
                  <MemoSummaryHint>{t('page.tasks.quickAdd', 'AI 가 못 찾은 업무는 Cue 에게 한 줄로 말해 바로 추가하세요.')}</MemoSummaryHint>
                  <CueTaskBar businessId={Number(businessId)} members={noteTasks.members}
                    projectId={session?.project_id ?? null} compact />
                </MemoTaskQuickAdd>
              )}
            </AiPanelSection>
          )}
        <Suspense fallback={<EditorLoading>{t('memoPopup.searchLoading') as string}</EditorLoading>}>
          {/* #127 — 풀블리드: 외곽 박스 제거하고 편집기가 영역 전체를 차지 */}
          <FocusBlock on={memoFocus.on} onExit={memoFocus.exit} testId="memo-focus" title={titleDisplay}>
          <PostEditor
            value={doc}
            /* ★ "사람이 친 것만" 을 포커스로 거르지 않는다 — TipTap 의 focus() 는 rAF 로 지연돼
               툴바 클릭이 isFocused=false 로 도착하고, 그 편집이 통째로 유실된다(2026-09-05 실측).
               대신 **값을 비교**한다: 기준선(서버본·정규화본) 중 어느 쪽과도 다르면 진짜 편집이다. */
            onChange={(next) => { if (!isUnchanged(next)) dirtyRef.current = true; setDoc(next); }}
            onReady={(json) => { normDocRef.current = JSON.stringify(json); }}
            placeholder={t('memoPopup.bodyPlaceholder') as string}
            editable
            businessId={businessId}
            borderless
          />
          </FocusBlock>
        </Suspense>
      </Body>

      {confirmDelete && sessionId && (
        <ConfirmBackdrop onClick={() => setConfirmDelete(false)}>
          <ConfirmDialog onClick={(e) => e.stopPropagation()}>
            <ConfirmTitle>{t('memoPopup.deleteConfirmTitle', { defaultValue: '메모를 삭제할까요?' }) as string}</ConfirmTitle>
            <ConfirmDesc>{t('memoPopup.deleteConfirmDesc', { defaultValue: '이 메모가 영구 삭제됩니다. 되돌릴 수 없어요.' }) as string}</ConfirmDesc>
            <ConfirmActions>
              <SecondaryBtn type="button" onClick={() => setConfirmDelete(false)}>
                {t('common.cancel', { defaultValue: '취소' }) as string}
              </SecondaryBtn>
              <DangerBtn type="button" onClick={() => { setConfirmDelete(false); onDelete(sessionId); }}>
                {t('memoPopup.delete', { defaultValue: '삭제' }) as string}
              </DangerBtn>
            </ConfirmActions>
          </ConfirmDialog>
        </ConfirmBackdrop>
      )}

      {/* N+88 — 메모 공유 (visibility + share_token 통합, 음성 review 와 동일 모달) */}
      {shareOpen && sessionId && session && (
        <QNoteShareModal
          open={shareOpen}
          sessionId={sessionId}
          currentVisibility={(session.visibility as VLevel) || 'L1'}
          hasProject={!!session.project_id}
          shareToken={session.share_token || null}
          sessionTitle={session.title}
          onClose={() => setShareOpen(false)}
          onChanged={(next) => onUpdated({ ...session, visibility: next.visibility, share_token: next.share_token ?? null } as QNoteSession)}
        />
      )}
    </Wrap>
  );
};

export default MemoView;

// ─── styled ───
const Wrap = styled.div`
  flex: 1; min-height: 0;
  display: flex; flex-direction: column;
  background: #FFFFFF;
`;
// 요약·업무 칸 — 본문 스크롤 안, 에디터 위. 버튼으로 열 때만 그린다.
const AiPanelSection = styled.section`
  flex-shrink: 0;
  padding: 14px 20px;
  border-bottom: 1px solid #E2E8F0;
  background: #F8FAFC;
  @media (max-width: 768px) {
    padding: 12px 14px;
    /* 폰에서 본문을 쓰는 중(키보드 위)에는 접는다 — 칸 안 입력(Cue 한 줄·재요약)을 쓰는 중이면 그대로 둔다. */
    body[data-keyboard-up='1'] &:not(:focus-within) { display: none; }
  }
`;
const PanelClose = styled.button`
  width: 32px; height: 32px; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: transparent; color: #64748B;
  border: none; border-radius: 6px; cursor: pointer;
  &:hover { background: #E2E8F0; color: #0F172A; }
  &:focus-visible { outline: 2px solid rgba(15,118,110,0.5); outline-offset: 2px; }
  @media (max-width: 640px) { width: 36px; height: 36px; }
`;
const MemoSummaryRetry = styled.div`margin-top: 8px;`;
const SummaryIcon = (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
    <line x1="4" y1="6" x2="20" y2="6" /><line x1="4" y1="12" x2="16" y2="12" /><line x1="4" y1="18" x2="12" y2="18" />
  </svg>
);
const MemoSummaryTop = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  margin-bottom: 8px;
`;
const MemoSummaryTitle = styled.h3`
  margin: 0; font-size: 0.8125rem; font-weight: 700; color: #0F172A; letter-spacing: -0.2px;
  display: flex; align-items: center; gap: 8px;
  &::before { content: ''; width: 3px; height: 14px; background: #14B8A6; border-radius: 2px; }
`;
const MemoSummaryRegen = styled.button`
  border: 1px solid #E2E8F0; background: #FFFFFF; color: #475569;
  font-size: 0.75rem; font-weight: 600; padding: 6px 12px; border-radius: 8px; cursor: pointer;
  transition: all 0.15s ease;
  &:hover:not(:disabled) { border-color: #CBD5E1; background: #F8FAFC; }
  &:disabled { opacity: 0.5; cursor: default; }
`;
const MemoTaskQuickAdd = styled.div`
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
`;
const MemoTaskList = styled.div`
  display: flex; flex-direction: column; gap: 10px;
`;
const MemoSummaryActions = styled.div`
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
`;
const MemoReRow = styled.div`
  display: flex; align-items: center; gap: 8px; margin: 4px 0 10px; flex-wrap: wrap;
`;
const MemoReInput = styled.input`
  flex: 1; min-width: 180px; height: 32px; padding: 0 12px;
  border: 1px solid #CBD5E1; border-radius: 8px; font-size: 0.8125rem; color: #0F172A;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
  &::placeholder { color: #94A3B8; }
`;
const MemoSummaryDocBtn = styled.button`
  border: 1px solid #14B8A6; background: #F0FDFA; color: #0F766E;
  font-size: 0.75rem; font-weight: 600; padding: 6px 12px; border-radius: 8px; cursor: pointer;
  transition: all 0.15s ease;
  &:hover:not(:disabled) { background: #CCFBF1; }
  &:disabled { opacity: 0.5; cursor: default; }
`;
const MemoSummarySaved = styled.div`
  display: inline-flex; align-items: center; gap: 8px;
`;
const MemoSummarySavedText = styled.span`
  font-size: 0.75rem; font-weight: 600; color: #0F766E;
`;
const MemoSummaryLink = styled.button`
  border: none; background: transparent; color: #0D9488;
  font-size: 0.75rem; font-weight: 600; text-decoration: underline; cursor: pointer; padding: 0;
`;
const MemoSummaryPoints = styled.ul`
  margin: 0 0 8px; padding-left: 18px; display: flex; flex-direction: column; gap: 4px;
  li { font-size: 0.8125rem; line-height: 1.6; color: #0F172A; }
`;
const MemoSummaryFull = styled.div`
  font-size: 0.8125rem; line-height: 1.7; color: #334155; white-space: pre-wrap;
  /* 2026-11-16 — 절로 나뉜 긴 요약을 작은 상자에 가두지 않는다(음성 노트 SummaryFull 과 같게). */
`;
const MemoSummaryHint = styled.div`
  font-size: 0.8125rem; color: #64748B;
`;
const MemoSummaryError = styled.div`
  font-size: 0.75rem; color: #B91C1C; margin-top: 8px; flex-basis: 100%;
`;
// ★ 규격은 공용 PanelHeaderBar 에서 온다 — 여기서 60px·padding 을 다시 쓰지 않는다.
//   각자 쓰면 반드시 갈라진다(Q Note 음성 세션 헤더가 그렇게 갈라져 있었다).
const Header = styled(PanelHeaderBar)``;
// 밴드2 — 규격은 공용 DetailMetaBar. 메타는 한 줄이고, 넘치면 가로로 흘린다.
const MetaBand = styled(DetailMetaBar)`
  justify-content: flex-start;
  gap: 10px;
  /* 폰에서 본문을 쓰는 중(키보드 위)에는 접는다 — 좁은 폰(360)에선 이 밴드가 두 줄(81px)이라 본문 자리를 먹는다.
     분류·태그 입력을 쓰는 중이면 그대로 둔다. 키보드를 내리면 돌아온다. */
  @media (max-width: 768px) {
    body[data-keyboard-up='1'] &:not(:focus-within) { display: none; }
  }
`;
const TitleArea = styled.div`
  flex: 1 1 0; min-width: 0;
  display: flex; align-items: center; gap: 8px;
`;
const Title = styled.h2`
  margin: 0;
  font-size: 1rem; font-weight: 700; color: #0F172A;
  letter-spacing: -0.2px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
`;
const Status = styled.div`
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 0.6875rem; color: #94A3B8;
`;
const Dot = styled.span<{ $tone: SaveState }>`
  display: inline-block;
  width: 6px; height: 6px; border-radius: 50%;
  background: ${(p) =>
    p.$tone === 'saved' ? '#22C55E' :
    p.$tone === 'saving' ? '#F59E0B' :
    p.$tone === 'error' ? '#EF4444' :
    '#CBD5E1'};
`;
const HeaderActions = styled.div`
  display: flex; align-items: center; gap: 4px;
  flex-shrink: 0;
`;
const IconBtn = styled.button`
  width: 32px; height: 32px;
  display: inline-flex; align-items: center; justify-content: center;
  background: transparent; color: #64748B;
  border: none; border-radius: 8px; cursor: pointer;
  transition: background 0.15s, color 0.15s;
  &:hover { background: #F1F5F9; color: #0F172A; }
  &:focus-visible { outline: 2px solid rgba(15,118,110,0.5); outline-offset: 2px; }
`;
const Body = styled.div`
  flex: 1; min-height: 0;
  display: flex; flex-direction: column;
  /* #127 — 풀블리드(카드 없음). 좌우 0 — 에디터 툴바가 좌우 끝까지 풀폭. 글자 안쪽 여백은 에디터 본문이 24px 담당. */
  padding: 0;
  background: #fff;
  overflow-y: auto;
`;
const EditorLoading = styled.div`
  display: flex; align-items: center; justify-content: center;
  height: 100%; min-height: 200px;
  font-size: 0.8125rem; color: #94A3B8;
`;

// 삭제 확인
const ConfirmBackdrop = styled.div`
  position: fixed; inset: var(--pq-popup-top, 0px) 0 0;
  background: rgba(15, 23, 42, 0.45);
  z-index: 2400;
  display: flex; align-items: center; justify-content: center;
`;
const ConfirmDialog = styled.div`
  background: #FFFFFF; border-radius: 12px;
  padding: 20px 24px;
  width: min(420px, 90vw);
  box-shadow: 0 20px 50px -12px rgba(15,23,42,0.3);
`;
const ConfirmTitle = styled.div`
  font-size: 0.9375rem; font-weight: 700; color: #0F172A; margin-bottom: 8px;
`;
const ConfirmDesc = styled.div`
  font-size: 0.8125rem; color: #64748B; line-height: 1.55; margin-bottom: 16px;
`;
const ConfirmActions = styled.div`
  display: flex; justify-content: flex-end; gap: 8px;
`;
const SecondaryBtn = styled.button`
  padding: 8px 16px;
  font-size: 0.8125rem; font-weight: 600; color: #475569;
  background: transparent; border: 1px solid #E2E8F0;
  border-radius: 6px; cursor: pointer;
  &:hover { background: #F8FAFC; border-color: #CBD5E1; }
`;
const DangerBtn = styled.button`
  padding: 8px 16px;
  font-size: 0.8125rem; font-weight: 600; color: #FFFFFF;
  background: #EF4444; border: 1px solid #EF4444;
  border-radius: 6px; cursor: pointer;
  &:hover { background: #DC2626; border-color: #DC2626; }
`;
