// Q Task 상단 상시 "Cue에게 말하기" 바.
// 캐주얼하게 한마디 → Cue(AI 팀원)가 업무로 정리 → 인라인 미리보기 → [추가].
// 모달 아님(제자리 인라인). 백엔드는 분해 모달과 동일 재사용: /api/tasks/ai-create(+/confirm).
// 생성 후 socket task:new 가 리스트 자동 반영 (실시간 §16). 카드는 AiCandidateCard 공유.
import CueHint from '../Common/CueHint';
import React, { useCallback, useEffect, useRef, useState } from 'react';
// styled 는 이 파일에 더 남아 있지 않다 — 껍데기는 Common/cueBarShell 한 곳이다
import { useTranslation } from 'react-i18next';
import { i18nArray } from '../../utils/i18nArray';
import ModalActionButton from '../Common/ModalActionButton';
import AiRegenerateBar from '../Common/AiRegenerateBar';
import { apiFetch } from '../../contexts/AuthContext';
import { mapApiError } from '../../utils/apiError';
import AiCandidateCard, { type AiCandidate, type AiCardMember } from './AiCandidateCard';
import { isEnterAction } from '../../utils/imeKey';
import type { TaskCreateInitial } from './TaskCreateForm';
import { candidateToTaskParams, taskParamsToInitial } from '../../utils/cueFormSeed';
import {
  Wrap, BarRow, Sparkle, Field, SendBtn, AddedBadge, Check,
  SubHint, ErrorMsg, NoticeMsg, Drop, CueLine, CardList, Actions, Thinking, Dots,
} from '../Common/cueBarShell';

interface Props {
  businessId: number;
  members: AiCardMember[];
  projectId?: number | null;
  /** 채팅·메일 작업대에서 쓸 때 — 등록된 업무가 그 대화/스레드에 연결된다 (안 붙으면 그 자리 리스트에 안 보인다) */
  context?: { conversation_id?: number | null; email_thread_id?: number | null } | null;
  /** 좁은 패널(320~440px)용 — 여백 축소 */
  compact?: boolean;
  /** 탭 문맥 기본값 — "오늘/이번 주 나의 업무" 에서 만들면 그 목록 안에 남아야 한다.
   *  안 넘기면 종전 동작 그대로(채팅·메일 작업대는 탭 개념이 없어 안 넘긴다). */
  defaults?: { due_date?: string | null; planned_week_start?: string | null } | null;
  onCreated?: (created: Array<{ id: number; title: string }>) => void;
  /** [자세히 편집] — 후보가 하나일 때 표준 업무 추가 폼을 이 값으로 연다(2026-11-18, Cue 카드 [자세히 편집] 과 같은 일).
   *  안 넘기면 버튼이 없다 — 대화·메일 작업대는 context(연결)를 폼에 실을 계약이 없어(Fable 설계 범위 밖) 넘기지 않는다. */
  onEditInForm?: (init: TaskCreateInitial) => void;
}

type Stage = 'idle' | 'loading' | 'preview';

// 서버 응답 전 임시값 — 기기 **로컬** 날짜(toISOString 은 UTC 라 한국 00~09시에 어제가 됐다).
//   실제 기준은 ai-create 응답의 today(워크스페이스 오늘) — 서버 offset 이 그 날 기준이다.
function localTodayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function CueTaskBar({ businessId, members, projectId = null, context = null, compact = false, defaults = null, onCreated, onEditInForm }: Props) {
  const { t } = useTranslation('qtask');
  const { t: tErr } = useTranslation('errors');
  const [stage, setStage] = useState<Stage>('idle');
  const [prompt, setPrompt] = useState('');
  const [candidates, setCandidates] = useState<AiCandidate[]>([]);
  const [reasoning, setReasoning] = useState('');
  // 나열한 N개 중 M개만 정리됐을 때(서버 재요구 뒤에도) — 조용히 줄이지 않고 말한다
  const [shortfall, setShortfall] = useState<{ expected: number; got: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  // #237 — 에러가 아니라 안내(업무는 만들어졌다). error 와 톤이 달라 별도 상태로 둔다.
  const [notice, setNotice] = useState<string | null>(null);
  const [phIdx, setPhIdx] = useState(0);
  const taRef = useRef<HTMLTextAreaElement | null>(null);
  const [baseDate, setBaseDate] = useState<string>(localTodayISO);

  // 예시 placeholder 회전 (idle + 비어있을 때만). 언어별 예시 문장.
  const examples = i18nArray<string>(t('ai.bar.examples', {
    returnObjects: true,
    defaultValue: ['내일까지 메인 시안 완성', '이번 주 안에 경쟁사 비교표 작성', '다음 주 월요일 발표자료 초안'],
  }));
  useEffect(() => {
    if (stage !== 'idle' || prompt) return;
    const id = setInterval(() => setPhIdx(i => (i + 1) % (examples.length || 1)), 4000);
    return () => clearInterval(id);
  }, [stage, prompt, examples.length]);

  // textarea 자동 높이
  const autoGrow = useCallback(() => {
    const el = taRef.current;
    if (!el) return;
    if (!el.value) { el.style.height = ''; return; }   // 비면 한 줄 — 안내 문구 길이로 늘지 않는다(#447)
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 140) + 'px';
  }, []);
  useEffect(() => { autoGrow(); }, [prompt, autoGrow]);

  // ★ 2026-10-08 0-J — ⌘T / Ctrl+T 단축키를 없앴다. 브라우저의 «새 탭» 키라 Chrome 은 페이지가 막지 못해 동작하지
  //   않았고, 막을 수 있는 브라우저(Safari·Firefox)에서는 사용자가 새 탭을 못 열게 했다. 표시(⌘T 칩)도 같이 뺐다.

  const send = async (instruction?: string) => {
    if (!prompt.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    setStage('loading');
    try {
      const r = await apiFetch('/api/tasks/ai-create', {
        method: 'POST',
        // 미리보기(저장 없음) — 순단 1회 자동 재시도. confirm 은 저장이라 켜지 않는다.
        retryOnNetworkError: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ business_id: businessId, project_id: projectId, prompt: prompt.trim(), mode: 'quick', instruction: instruction || undefined }),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.message || 'failed');
      const list: AiCandidate[] = (j.data?.candidates || []).map((c: AiCandidate) => ({ ...c, selected: true }));
      if (list.length === 0) {
        setError(t('ai.noCandidates', '업무를 추출하지 못했어요. 더 구체적으로 입력해 주세요.') as string);
        setStage('idle');
        return;
      }
      if (typeof j.data?.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(j.data.today)) setBaseDate(j.data.today);
      setCandidates(list);
      setReasoning(j.data?.reasoning || '');
      setShortfall(j.data?.enumerated_shortfall || null);
      setStage('preview');
    } catch (e) {
      setError(mapApiError(e, tErr));
      setStage('idle');
    } finally {
      setSubmitting(false);
    }
  };

  const updateCand = (idx: number, patch: Partial<AiCandidate>) => {
    setCandidates(prev => prev.map(c => c.idx === idx ? { ...c, ...patch } : c));
  };

  const reset = () => {
    setStage('idle');
    setPrompt('');
    setCandidates([]);
    setReasoning('');
    setShortfall(null);
    setError(null);
  };

  const confirm = async () => {
    const selected = candidates.filter(c => c.selected);
    if (selected.length === 0 || submitting) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const r = await apiFetch('/api/tasks/ai-create/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business_id: businessId, project_id: projectId, candidates: selected,
          base_date: baseDate, context: context || undefined,
          // 탭 기본값 — 서버는 후보가 날짜를 안 정했을 때만 쓴다(LLM 이 정한 날짜를 안 덮는다)
          default_due_date: defaults?.due_date || undefined,
          default_planned_week_start: defaults?.planned_week_start || undefined,
        }),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.message || 'failed');
      const created = (j.data?.created || []) as Array<{ id: number; title: string; completed_skipped?: string }>;
      // #237 — "완료로 추가" 했는데 완료까지 못 간 건이 있으면 알려준다. 조용히 넘기면 완료된 줄 안다.
      const skipped = created.filter(c => c.completed_skipped).length;
      // ※ `count` 를 쓰면 i18next 가 복수 접미사 키(_one/_other)를 찾는다 — 패리티 가드가 모르는 형태라
      //   일부러 평범한 보간 `{{n}}` 을 쓴다.
      setNotice(skipped > 0
        ? t('ai.completedSkipped', { n: skipped, defaultValue: '{{n}}건은 담당자가 달라 완료 처리하지 않고 업무만 추가했어요' }) as string
        : null);
      onCreated?.(created);
      reset();
      setJustAdded(true);
      window.setTimeout(() => setJustAdded(false), 2200);
    } catch (e) {
      setError(mapApiError(e, tErr));
    } finally {
      setSubmitting(false);
    }
  };

  const handleKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (isEnterAction(e) && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const selectedCount = candidates.filter(c => c.selected).length;
  // [자세히 편집] — 고른 후보가 정확히 하나일 때만(여러 건 묶음은 Fable 설계 범위 밖). 넘긴 뒤 카드를 닫는다 — 폼 저장은 confirm 을 안 거쳐 두 번 만들 길을 없앤다.
  const editTarget = onEditInForm && selectedCount === 1 ? candidates.find(c => c.selected) || null : null;
  const editInForm = () => {
    if (!editTarget || !onEditInForm || submitting) return;
    onEditInForm(taskParamsToInitial(candidateToTaskParams(editTarget, baseDate, projectId)));
    reset();
  };
  const placeholder = `${t('ai.bar.lead', 'Cue')} — "${examples[phIdx] || ''}"`;

  return (
    <Wrap $compact={compact}>
      <BarRow $active={stage !== 'idle' || !!prompt}>
        <Sparkle aria-hidden>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8 5.8 21.3l2.4-7.4L2 9.4h7.6L12 2z" /></svg>
        </Sparkle>
        <Field
          ref={taRef}
          rows={1}
          value={prompt}
          onChange={e => setPrompt(e.target.value)}
          onKeyDown={handleKey}
          placeholder={placeholder}
          disabled={stage === 'loading'}
          aria-label={t('ai.bar.lead', 'Cue') as string}
        />
        {prompt.trim() ? (
          <SendBtn type="button" onClick={() => send()} disabled={submitting} aria-label={t('ai.bar.send', '보내기') as string}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="19" x2="12" y2="5" /><polyline points="5 12 12 5 19 12" /></svg>
          </SendBtn>
        ) : justAdded ? (
          <AddedBadge role="status"><Check viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></Check>{t('ai.bar.added', '추가됐어요')}</AddedBadge>
        ) : null}
      </BarRow>

      {stage === 'idle' && prompt && (
        <SubHint><CueHint action="ai_task_create" lead={t('ai.bar.hintEnter', 'Enter 로 Cue 에게 보내기 · @이름을 넣으면 그 사람에게 배정 · Shift+Enter 줄바꿈')} testId="cue-bar-cost" /></SubHint>
      )}
      {stage === 'idle' && error && <ErrorMsg role="alert">{error}</ErrorMsg>}
      {stage === 'idle' && notice && <NoticeMsg role="status">{notice}</NoticeMsg>}

      {stage === 'loading' && (
        <Drop>
          <Thinking>
            <Dots><i /><i /><i /></Dots>
            {t('ai.bar.thinking', 'Cue 가 정리하는 중...')}
          </Thinking>
        </Drop>
      )}

      {stage === 'preview' && (
        <Drop role="region" aria-label={t('ai.title', 'Cue 업무 추가') as string}>
          <CueLine>
            <Sparkle aria-hidden><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8 5.8 21.3l2.4-7.4L2 9.4h7.6L12 2z" /></svg></Sparkle>
            {reasoning || t('ai.bar.organized', 'Cue 가 이렇게 정리했어요')}
          </CueLine>
          {shortfall && (
            <NoticeMsg role="status" data-testid="cue-enumerated-shortfall">
              {t('ai.bar.shortfall', { expected: shortfall.expected, got: shortfall.got, defaultValue: '적어 주신 {{expected}}개 중 {{got}}개만 정리됐어요 — 빠진 항목은 다시 보내 주세요' })}
            </NoticeMsg>
          )}
          <CardList>
            {candidates.map(c => (
              <AiCandidateCard
                key={c.idx}
                candidate={c}
                members={members}
                baseDate={baseDate}
                onChange={(patch) => updateCand(c.idx, patch)}
                hasProject={!!projectId}
              />
            ))}
          </CardList>
          {error && <ErrorMsg role="alert">{error}</ErrorMsg>}
          <Actions>
            <ModalActionButton variant="ai" onClick={confirm} disabled={selectedCount === 0 || submitting}>
              {submitting
                ? t('ai.confirming', '추가 중...')
                : selectedCount === 1
                  ? t('ai.confirmOne', '추가')
                  : t('ai.confirm', '{{n}}개 추가', { n: selectedCount, defaultValue: `${selectedCount}개 추가` })}
            </ModalActionButton>
            {/* 운영 — AI 재생성 UX 통일: 지시 기반 재생성 (인라인) */}
            {editTarget && (
              <ModalActionButton variant="secondary" onClick={editInForm} disabled={submitting} data-testid="cue-bar-edit-form">
                {t('ai.bar.editInForm', '자세히 편집')}
              </ModalActionButton>
            )}
            <AiRegenerateBar busy={submitting} size="sm" cueAction="ai_task_create" onRegenerate={(ins) => send(ins)} />
            <ModalActionButton variant="secondary" onClick={reset} disabled={submitting}>{t('ai.bar.close', '닫기')}</ModalActionButton>
          </Actions>
        </Drop>
      )}
    </Wrap>
  );
}

/* ★ 껍데기(스타일)는 `components/Common/cueBarShell` 로 옮겼다 — Q sale 이 같은 것을 쓴다.
   베껴 두면 갈라진다(2026-09-13 실제로 갈라져 있었다). 값은 하나도 바꾸지 않고 옮겼다. */
