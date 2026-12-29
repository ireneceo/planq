// 노트 아래 «질문 줄» + «나만 보는 질문» 묶음 (2026-12-08 · Fable DESIGN-READY).
//
// Irene: «녹음하면서 노트에 저장하다가 내가 개인질문 해서 지금까지 녹음한 것중에서 ai가 답하게 못할까?» ·
//        «다 저장한 후에도 물어보고 싶어.»
//
// - 같은 질문 줄에 두 모드 — **범위는 둘 다 이 노트(녹취 + 자료 + 등록 답), 다른 것은 답의 모양**(2026-12-24 Irene · Fable):
//   «말할 답»(듣는 쪽 «AI 설명») = 대신 답해 준다, 노트에 없으면 일반 지식(표지) — find-answer, 녹취 카드
//   «노트에게 묻기» = 노트에 뭐라고 돼 있는지 근거와 함께, 없으면 «없어요» — note_asks.
//   기본값: 듣는 쪽이거나 녹음이 끝난 노트 = 묻기 · 답하는 쪽 + 녹음 중 = 말할 답. 직접 누르면 이 노트를 연 동안 유지(저장 안 함).
// - 묻기 답은 녹취 흐름 안이 아니라 입력줄 위 «나만 보는 질문» 묶음에 — 녹취(요약·문서 저장 재료)에 섞이지 않고 자동 스크롤에 밀리지 않게.
// - 생성자가 아니면(공개 범위로 연 사람) 알약·묶음을 통째로 숨기고 목록도 부르지 않는다. 옛 «말할 답» 줄은 그대로.
// - 근거 칩은 서버가 DB 로 채운 화자·시각. 누르면 그 발화 블록으로 스크롤(블록이 화면에 없으면 글로만).
import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ManualQuestionComposer, { type ComposerMode } from './ManualQuestionComposer';
import { useNoteAsks } from './useNoteAsks';
import type { NoteAsk, NoteAskCitation } from '../../services/qnote';
import { askCue } from '../../utils/cueAsk';

interface Props {
  sessionId: number;
  /** Cue 창의 «보고 있는 것» 에 쓰는 노트 제목 */
  title?: string | null;
  isOwner: boolean;
  /** 녹음 중(일시정지 포함) — 기본 모드·안내 문구 */
  inProgress: boolean;
  listenRole: boolean;
  onSaySubmit: (text: string) => boolean;
  sayBusy: boolean;
  /** 그 발화 블록으로 가는 함수 — 화면에 없으면 null(칩은 글로만) */
  resolveJump: (utteranceId: number) => (() => void) | null;
}

const ERR_KEYS: Record<string, string> = {
  empty_transcript: 'page.noteAsk.errEmpty',
  ai_budget_blocked: 'page.noteAsk.errBudget',
  rate_limited: 'page.noteAsk.errRate',
  rate_limited_daily: 'page.noteAsk.errRate',
  // AI 쪽이 멈춤(잔액 0·장애) — 앞단이 본문을 바꾸거나 노트 서버가 다시 켜지는 중이면 상태 번호만 온다
  ai_unavailable: 'page.noteAsk.errUnavailable',
  'HTTP 502': 'page.noteAsk.errUnavailable',
  'HTTP 503': 'page.noteAsk.errUnavailable',
  'HTTP 504': 'page.noteAsk.errUnavailable',
};

const NoteAskDock: React.FC<Props> = ({ sessionId, title, isOwner, inProgress, listenRole, onSaySubmit, sayBusy, resolveJump }) => {
  const { t } = useTranslation('qnote');
  const [userMode, setUserMode] = useState<ComposerMode | null>(null);
  const mode: ComposerMode = !isOwner ? 'say' : (userMode ?? (listenRole || !inProgress ? 'ask' : 'say'));
  const { asks, pending, busy, ask, retry, dismiss, remove } = useNoteAsks(sessionId, isOwner);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const bodyRef = useRef<HTMLDivElement>(null);
  const lastId = asks.length ? asks[asks.length - 1].id : null;

  // 새 답이 오거나 찾기 시작하면 맨 아래(최신)로
  useEffect(() => {
    const el = bodyRef.current;
    if (el && open) el.scrollTop = el.scrollHeight;
  }, [lastId, pending, open]);

  const submit = (text: string): boolean => {
    if (mode === 'say') {
      const sent = onSaySubmit(text);
      if (sent) setOpen(false);   // 답은 위 녹취 카드에 뜬다 — 펼친 목록이 그 자리를 막지 않게(제목줄은 남는다)
      return sent;
    }
    const okd = ask(text);
    if (okd) setOpen(true);
    return okd;
  };

  // Cue 로 이어 묻기 — 질문 글자만 넘긴다(답·근거는 «나만 보여요» 라 싣지 않는다). 보내는 것은 사용자가 Cue 창에서.
  const toCue = (q: string) => askCue(q, 'cue', { path: `/notes/${sessionId}`, label: title || (t('page.noteAsk.cueThisNote', '이 노트') as string) });

  const sayPlaceholder = listenRole
    ? t('page.noteAsk.placeholderSayListen', '이 노트(녹취·자료)를 보고 설명해요 — 노트에 없으면 일반 지식으로')
    : t('page.noteAsk.placeholderSay', '이 노트(녹취·자료)를 보고 말할 답을 만들어요 — 어떤 언어든 OK');
  const askPlaceholder = inProgress
    ? t('page.noteAsk.placeholderLive', '지금까지의 녹취와 자료에서 찾아 답해요 — 예: 아까 견적 얼마라고 했지?')
    : t('page.noteAsk.placeholderSaved', '이 노트의 녹취와 자료에서 찾아 답해요');

  const count = asks.length + (pending ? 1 : 0);
  const showPanel = isOwner && count > 0;

  const citeLabel = (c: NoteAskCitation): string => {
    if (c.kind === 'doc') return c.name == null ? t('page.noteAsk.citeDeleted', '삭제된 자료') as string : t('page.noteAsk.citeDoc', '자료 · {{name}}', { name: c.name }) as string;
    if (c.kind === 'qa') return c.name == null ? t('page.noteAsk.citeDeleted', '삭제된 자료') as string : t('page.noteAsk.citeQa', 'Q&A · {{title}}', { title: c.name }) as string;
    if (c.kind === 'text') return t('page.noteAsk.citeText', '노트에 적은 글') as string;
    return [c.speaker, c.time].filter(Boolean).join(' · ');
  };

  const renderAsk = (a: NoteAsk) => {
    const isOpen = a.id === lastId || expanded.has(a.id);
    const toggle = () => setExpanded((prev) => {
      const n = new Set(prev);
      if (n.has(a.id)) n.delete(a.id); else n.add(a.id);
      return n;
    });
    return (
      <AskItem key={a.id} data-testid="qnote-ask-item">
        <QRow>
          <QBtn type="button" onClick={a.id === lastId ? undefined : toggle} aria-expanded={isOpen} $static={a.id === lastId}>
            <QMark>Q</QMark><QText $clip={!isOpen}>{a.question}</QText>
          </QBtn>
          <DelBtn type="button" aria-label={t('page.noteAsk.delete', '이 질문 지우기') as string}
            title={t('page.noteAsk.delete', '이 질문 지우기') as string} onClick={() => { void remove(a.id); }}
            data-testid="qnote-ask-delete">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" /></svg>
          </DelBtn>
        </QRow>
        {isOpen && (
          <>
            {a.found ? (
              <Answer data-testid="qnote-ask-answer">{a.answer}</Answer>
            ) : (
              <Answer data-testid="qnote-ask-answer" $muted>
                {a.during_recording
                  ? t('page.noteAsk.notFoundLive', '지금까지의 녹취와 자료에는 그 내용이 없어요.')
                  : t('page.noteAsk.notFoundSaved', '이 노트(녹취·자료)에 그 내용이 없어요.')}
                {a.answer ? <Extra>{a.answer}</Extra> : null}
              </Answer>
            )}
            {a.citations.length > 0 && (
              <Chips>
                {a.citations.map((c, i) => {
                  const go = c.utterance_id != null ? resolveJump(c.utterance_id) : null;
                  const label = citeLabel(c);
                  const body = c.quote ? `${label} — “${c.quote}”` : label;
                  return go
                    ? <Chip key={i} as="button" type="button" onClick={go} data-testid="qnote-ask-cite" $link>{body}</Chip>
                    : <Chip key={i} data-testid="qnote-ask-cite" data-kind={c.kind} title={body}>{body}</Chip>;
                })}
              </Chips>
            )}
            {a.flags?.unverified_numbers && a.flags.unverified_numbers.length > 0 && (
              <Warn>{t('page.noteAsk.unverified', '노트에서 확인되지 않은 수치가 있어요: {{nums}}', { nums: a.flags.unverified_numbers.join(', ') })}</Warn>
            )}
            {a.flags?.truncated && (
              <Foot>{t('page.noteAsk.truncated', '녹취가 길어 {{time}} 이후만 봤어요', { time: a.flags.from_time || '' })}</Foot>
            )}
            {a.flags?.materials_only && (
              <Foot>{t('page.noteAsk.materialOnly', '아직 녹취가 없어 자료만 봤어요')}</Foot>
            )}
            {a.during_recording && a.until_time && (
              <Foot>{t('page.noteAsk.until', '{{time}}까지 기록한 내용 기준', { time: a.until_time })}</Foot>
            )}
            <CueRow>
              {a.found
                ? <CueLink type="button" onClick={() => toCue(a.question)} data-testid="qnote-ask-to-cue">{t('page.noteAsk.askCue', 'Cue 에게 묻기')}</CueLink>
                : <SmallBtn type="button" onClick={() => toCue(a.question)} data-testid="qnote-ask-to-cue">{t('page.noteAsk.askCue', 'Cue 에게 묻기')}</SmallBtn>}
            </CueRow>
          </>
        )}
      </AskItem>
    );
  };

  return (
    <Dock data-testid="qnote-ask-dock">
      {showPanel && (
        <Panel data-testid="qnote-ask-panel">
          <PanelHead type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} data-testid="qnote-ask-toggle">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
            <span>{t('page.noteAsk.title', '내 질문 {{n}}', { n: count })}</span>
            <HeadHint>{t('page.noteAsk.private', '나만 보여요')}</HeadHint>
            <Chevron $open={open} aria-hidden="true">▾</Chevron>
          </PanelHead>
          {open && (
            <PanelBody ref={bodyRef}>
              {asks.map(renderAsk)}
              {pending && (
                <AskItem data-testid="qnote-ask-pending">
                  <QRow><QBtn type="button" $static><QMark>Q</QMark><QText>{pending.question}</QText></QBtn></QRow>
                  {pending.error ? (
                    <ErrRow>
                      <span>{t(ERR_KEYS[pending.error] || 'page.noteAsk.errGeneric', '답을 만들지 못했어요.')}</span>
                      {pending.error !== 'empty_transcript' && (
                        <SmallBtn type="button" onClick={retry}>{t('page.manualQuestion.retry', '다시 시도')}</SmallBtn>
                      )}
                      <SmallBtn type="button" onClick={dismiss}>{t('page.noteAsk.dismiss', '닫기')}</SmallBtn>
                    </ErrRow>
                  ) : (
                    <Answer $muted>{t('page.noteAsk.finding', '노트에서 찾는 중…')}</Answer>
                  )}
                </AskItem>
              )}
            </PanelBody>
          )}
        </Panel>
      )}
      <ManualQuestionComposer
        onSubmit={submit}
        busy={mode === 'ask' ? busy : sayBusy}
        placeholder={mode === 'ask' ? askPlaceholder : sayPlaceholder}
        mode={isOwner ? mode : undefined}
        sayLabel={listenRole ? (t('page.noteAsk.modeSayListen', '설명') as string) : undefined}
        saySubmitLabel={listenRole ? (t('page.noteAsk.submitListen', '설명 받기') as string) : undefined}
        onModeChange={isOwner ? setUserMode : undefined}
        onCue={toCue}
      />
    </Dock>
  );
};

export default NoteAskDock;

/* 남은 높이에 맞춰 줄어든다 — 펼친 질문 목록만 줄고(안에서 스크롤) 입력줄·제목줄은 줄지 않는다.
   옛 flex-shrink: 0 은 폰에서 화면을 넘겨 [중지]·[종료] 나 입력칸을 잘랐다(2026-12-25) */
const Dock = styled.div`
  display: flex;
  flex-direction: column;
  flex: 0 1 auto;
  min-height: 0;
  container: qnask / inline-size;
  & > * { flex-shrink: 0; }
`;

const Panel = styled.div`
  && { flex: 0 1 auto; }
  min-height: 38px;
  display: flex;
  flex-direction: column;
  margin: 0 32px 8px;
  @media (max-width: 1024px) { margin: 0 16px 8px; }
  @media (min-width: 1025px) { margin-right: var(--pq-fab-clearance, 88px); }  /* 아래 질문 줄과 같은 오른쪽 끝 */
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
  overflow: hidden;
`;

const PanelHead = styled.button`
  width: 100%;
  flex-shrink: 0;
  min-height: 36px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 12px;
  background: #f8fafc;
  border: none;
  cursor: pointer;
  font-size: 0.8125rem;
  font-weight: 600;
  color: #0f172a;
  text-align: left;
`;

const HeadHint = styled.span`
  font-weight: 400;
  color: #94a3b8;
  font-size: 0.75rem;
`;

const Chevron = styled.span<{ $open: boolean }>`
  margin-left: auto;
  color: #64748b;
  transform: rotate(${(p) => (p.$open ? '180deg' : '0deg')});
  transition: transform 0.15s;
`;

const PanelBody = styled.div`
  flex: 0 1 auto;
  min-height: 0;
  max-height: 40vh;
  @media (max-width: 640px) { max-height: 45vh; }
  overflow-y: auto;
  border-top: 1px solid #e2e8f0;
`;

const AskItem = styled.div`
  padding: 10px 12px;
  & + & { border-top: 1px solid #f1f5f9; }
`;

const QRow = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 6px;
`;

const QBtn = styled.button<{ $static?: boolean }>`
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 0;
  background: none;
  border: none;
  text-align: left;
  cursor: ${(p) => (p.$static ? 'default' : 'pointer')};
  font-size: 0.8125rem;
  font-weight: 600;
  color: #0f172a;
`;

const QMark = styled.span`
  flex-shrink: 0;
  padding: 2px 5px;
  line-height: 1.2;
  border-radius: 4px;
  background: #ccfbf1;
  color: #0f766e;
  font-size: 0.6875rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
`;

const QText = styled.span<{ $clip?: boolean }>`
  min-width: 0;
  line-height: 1.4;
  ${(p) => (p.$clip ? 'white-space: nowrap; overflow: hidden; text-overflow: ellipsis;' : 'word-break: break-word;')}
`;

const DelBtn = styled.button`
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  margin: -7px -8px 0 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: none;
  border: none;
  border-radius: 6px;
  color: #94a3b8;
  cursor: pointer;
  &:hover { background: #f1f5f9; color: #e11d48; }
`;

const Answer = styled.div<{ $muted?: boolean }>`
  margin: 6px 0 0 26px;
  font-size: 0.8125rem;
  line-height: 1.55;
  color: ${(p) => (p.$muted ? '#64748b' : '#1e293b')};
  white-space: pre-wrap;
  word-break: break-word;
`;

const Extra = styled.div`
  margin-top: 4px;
  color: #334155;
`;

const Chips = styled.div`
  margin: 6px 0 0 26px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
`;

const Chip = styled.span<{ $link?: boolean }>`
  max-width: 100%;
  padding: 3px 8px;
  font-size: 0.75rem;
  line-height: 1.4;
  color: ${(p) => (p.$link ? '#0f766e' : '#64748b')};
  background: ${(p) => (p.$link ? '#f0fdfa' : '#f8fafc')};
  border: 1px solid ${(p) => (p.$link ? '#99f6e4' : '#e2e8f0')};
  border-radius: 6px;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: ${(p) => (p.$link ? 'pointer' : 'default')};
  font-family: inherit;
  &:hover { ${(p) => (p.$link ? 'background: #ccfbf1;' : '')} }
`;

const CueRow = styled.div`margin: 6px 0 0 26px;`;

const CueLink = styled.button`
  padding: 4px 0; background: none; border: none; font-size: 0.75rem; font-family: inherit; color: #64748b; cursor: pointer;
  &:hover { color: #0f766e; text-decoration: underline; }
  @media (max-width: 1024px) { min-height: 32px; }
`;

const Warn = styled.div`
  margin: 6px 0 0 26px;
  font-size: 0.75rem;
  color: #b45309;
`;

const Foot = styled.div`
  margin: 4px 0 0 26px;
  font-size: 0.75rem;
  color: #94a3b8;
`;

const ErrRow = styled.div`
  margin: 6px 0 0 26px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 0.8125rem;
  color: #b91c1c;
`;

const SmallBtn = styled.button`
  padding: 4px 10px;
  font-size: 0.75rem;
  font-weight: 600;
  color: #334155;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  cursor: pointer;
  &:hover { background: #f1f5f9; }
`;
