// 노트 요약 칸 — 머리 오른쪽(NoteSummaryActions) · 본문(NoteSummaryBody). 음성 노트와 글 메모가 같이 쓴다. (2026-12-24)
//
// 제목·접기 화살표·닫기는 부르는 화면이 그린다(업무 칸과 같은 껍데기라서). 상태는 useNoteSummary 한 벌.
// 요약에 관한 입력은 [AI로 수정] 을 눌렀을 때만 열린다 — 늘 보이는 입력 바는 아래 «AI 추가 요청» 하나다.
import CueHint from '../Common/CueHint';
import { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import MailAiBar from '../../pages/QMail/MailAiBar';
import { SegmentedToggle, SegmentedBtn } from '../Common/segmentedToggle';
import { copyRichContent } from '../../utils/copyRich';
import { parsePipeBlocks, pipeBlocksToHtml } from '../../utils/pipeTable';
import type { NoteSummaryMode } from '../../services/qnote';
import type { NoteSummaryApi } from './useNoteSummary';
import { SummaryPoints, SummaryFull, SummaryText } from './summaryView';
import { Btn, SavedRow, SavedText, LinkBtn, Working, Dot, Err } from './noteAiShell';

export function NoteSummaryActions({ api, onSaveDoc, savingDoc, docSaved, onViewDoc, onReveal }: {
  api: NoteSummaryApi;
  /** 보는 쪽을 문서로 — 없으면 단추를 안 보인다 */
  onSaveDoc?: (mode: NoteSummaryMode) => void;
  savingDoc?: boolean;
  docSaved?: boolean;
  onViewDoc: () => void;
  /** 칸이 접혀 있을 때 알약·수정을 누르면 펼친다 — 눌러도 아무 일 없어 보이지 않게 */
  onReveal?: () => void;
}) {
  const { t } = useTranslation('qnote');
  const { session: s, mode, isOwner, busy } = api;
  const [copied, setCopied] = useState(false);
  if (!s?.summary_full) return null;
  const shown = mode === 'brief' ? (s.summary_brief || '') : s.summary_full;

  const copy = async () => {
    const points = mode === 'full' ? (s.summary_key_points || []).map((p) => `- ${p}`).join('\n') : '';
    const text = [points, shown].filter(Boolean).join('\n\n');
    // 표가 있으면 HTML 도 같이 — 메일·문서에 붙이면 표로 들어간다
    const blocks = parsePipeBlocks(text);
    const ok = await copyRichContent({ text, html: blocks.some((b) => b.kind === 'table') ? pipeBlocksToHtml(blocks) : null });
    setCopied(ok);
    if (ok) window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Row data-testid="note-summary-actions">
      {api.canSwitch && (
        <SegmentedToggle role="group" aria-label={t('noteSummary.modeLabel', '요약 방식') as string}>
          {(['brief', 'full'] as const).map((m) => (
            <SegmentedBtn key={m} type="button" $active={mode === m} aria-pressed={mode === m}
              data-testid={`note-summary-mode-${m}`} onClick={() => { api.setMode(m); onReveal?.(); }}>
              {m === 'brief' ? t('noteSummary.modeBrief', '간략요약') : t('noteSummary.modeFull', '총정리')}
            </SegmentedBtn>
          ))}
        </SegmentedToggle>
      )}
      {shown && (
        <Buttons>
          <Btn type="button" onClick={copy} data-testid="note-summary-copy">
            {copied ? t('noteSummary.copied', '복사됨') : t('noteSummary.copy', '복사')}
          </Btn>
          {onSaveDoc && (docSaved ? (
            <SavedRow>
              <SavedText>{t('page.summary.savedDoc', '문서 저장됨')}</SavedText>
              <LinkBtn type="button" onClick={onViewDoc}>{t('page.summary.viewDoc', '보기')}</LinkBtn>
            </SavedRow>
          ) : (
            <Btn type="button" onClick={() => onSaveDoc(mode)} disabled={savingDoc} data-testid="qnote-save-doc">
              {savingDoc ? t('page.summary.savingDoc', '저장 중...') : t('page.summary.saveDoc', '문서로 저장')}
            </Btn>
          ))}
          {/* 낡은 간략은 고치지 않는다 — [다시 만들기] 가 먼저(서버도 400 brief_stale) */}
          {isOwner && !(mode === 'brief' && s.summary_brief_stale) && (
            <Btn type="button" onClick={() => { api.setEditOpen(!api.editOpen); onReveal?.(); }} disabled={!!busy}
              aria-expanded={api.editOpen} data-testid="note-summary-edit">
              {t('noteSummary.edit', 'Cue 수정')}
            </Btn>
          )}
        </Buttons>
      )}
    </Row>
  );
}

export function NoteSummaryBody({ api, sourceKind, extraError }: {
  api: NoteSummaryApi;
  sourceKind: 'voice' | 'memo';
  /** 문서 저장 실패처럼 화면 쪽에서 난 오류 */
  extraError?: string | null;
}) {
  const { t } = useTranslation('qnote');
  const { session: s, mode, isOwner, busy, notice } = api;
  const [input, setInput] = useState('');
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const { editOpen } = api;
  useEffect(() => { if (editOpen) inputRef.current?.focus(); }, [editOpen]);
  useEffect(() => { setInput(''); }, [s?.id]);
  if (!s) return null;
  const full = s.summary_full || '';
  const change = s.summary_last_change;

  const submit = async () => {
    if (await api.revise(input)) { setInput(''); api.setEditOpen(false); }
  };

  const changedText = !change ? '' : (change.op === 'revise_full' || change.op === 'revise_brief')
    ? t('noteSummary.changedEdit', { request: change.instruction || '', defaultValue: 'Cue 가 고침: «{{request}}»' })
    : change.op === 'brief' ? t('noteSummary.changedBrief', '간략요약을 다시 만들었어요.')
      : t('noteSummary.changedRegen', '처음부터 다시 만들었어요.');
  const workingText = busy === 'revise' ? t('noteSummary.revising', 'Cue 가 요약을 고치는 중이에요…')
    : busy === 'brief' ? t('noteSummary.briefWorking', 'Cue 가 간략요약을 만드는 중이에요…')
      : t('noteSummary.working', 'Cue 가 요약을 만드는 중이에요… 긴 회의는 1분쯤 걸려요.');
  const error = api.error || extraError;

  return (
    <Stack data-testid="note-summary-body">
      {editOpen && !(mode === 'brief' && (!s.summary_brief || s.summary_brief_stale)) && (
        <Edit>
          <Hint>{mode === 'brief'
            ? t('noteSummary.editTargetBrief', '지금 보는 «간략요약» 만 고칩니다. 금액·날짜가 틀렸으면 총정리에서 고쳐 주세요 — 둘 다 바뀌어요.')
            : t('noteSummary.editTargetFull', '지금 보는 «총정리» 를 고칩니다. 간략요약도 함께 새로 만들어요.')}</Hint>
          <MailAiBar
            testId="note-summary-edit-bar"
            inputRef={inputRef}
            value={input}
            onChange={(v) => setInput(v.slice(0, 500))}
            onSubmit={() => { void submit(); }}
            onEmptySubmit={() => { void api.revise(''); }}
            busy={busy === 'revise'}
            disabled={!!busy && busy !== 'revise'}
            placeholder={t('noteSummary.editPh', '어떻게 고칠까요? (예: 할 일을 담당자별로 · 논의 내용은 빼고 · 금액은 1,500만 원이 맞아) · Enter') as string}
            ariaLabel={t('noteSummary.editLabel', '요약 Cue 수정') as string}
            sendLabel={t('noteSummary.editSend', '수정하기') as string}
          />
          <Regen>
            <LinkBtn type="button" onClick={api.generate} disabled={!!busy} data-testid="note-summary-regen">
              {sourceKind === 'memo'
                ? t('noteSummary.regenMemo', '본문에서 처음부터 다시 만들기')
                : t('noteSummary.regenVoice', '녹취에서 처음부터 다시 만들기')}
            </LinkBtn>
            <Hint>{t('noteSummary.regenHint', 'Cue 로 고친 내용은 사라져요. 되돌리기로 되살릴 수 있어요.')}</Hint>
          </Regen>
        </Edit>
      )}
      {busy && busy !== 'undo' && <Working role="status" data-testid="note-summary-working"><Dot aria-hidden />{workingText}</Working>}
      {error && <Err role="alert" data-testid="note-summary-error">{error}</Err>}
      {!busy && notice?.kind === 'undone' && <Hint role="status">{t('noteSummary.undone', '이전 요약으로 되돌렸어요.')}</Hint>}
      {!busy && notice?.kind === 'reloaded' && <Hint role="status">{t('noteSummary.syncReloaded', '다른 곳에서 요약이 바뀌어 최신 내용을 불러왔어요.')}</Hint>}
      {!busy && isOwner && s.summary_can_undo && change && (
        <Change data-testid="note-summary-change">
          <ChangeText title={change.instruction || undefined}>{changedText}</ChangeText>
          <LinkBtn type="button" onClick={api.undo} data-testid="note-summary-undo">{t('noteSummary.undo', '되돌리기')}</LinkBtn>
        </Change>
      )}
      {!busy && !!notice?.dropped && <Warn role="status">{t('noteSummary.dropped', { count: notice.dropped, defaultValue: '이번 수정으로 수치 {{count}}개가 빠졌어요.' })}</Warn>}
      {!busy && !!notice?.unverified?.length && (
        <Warn role="status">{t('noteSummary.unverified', { list: notice.unverified.join(', '), defaultValue: '녹취에서 확인되지 않은 수치가 있어요: {{list}} — 확인해 주세요.' })}</Warn>
      )}
      {!busy && notice?.briefFailed && mode === 'full' && <Warn role="status">{t('noteSummary.briefFailed', '총정리는 만들었지만 간략요약은 만들지 못했어요.')}</Warn>}

      {!full ? (
        !busy && (
          <Empty>
            <EmptyText>{isOwner
              ? t('noteSummary.emptyOwner', 'Cue 가 총정리와 간략요약을 함께 만듭니다.')
              : t('noteSummary.emptyReader', '아직 요약이 없어요.')}</EmptyText>
            {isOwner && <Primary type="button" onClick={api.generate} data-testid="note-summary-generate">{t('page.summary.generate', 'Cue 요약')}</Primary>}
            {isOwner && <CueHint unit="recording" />}
          </Empty>
        )
      ) : mode === 'full' ? (
        <div data-testid="note-summary-full">
          {(s.summary_key_points || []).length > 0 && (
            <SummaryPoints $compact={sourceKind === 'memo'}>
              {(s.summary_key_points || []).map((p, i) => <li key={i}>{p}</li>)}
            </SummaryPoints>
          )}
          <SummaryFull><SummaryText text={full} /></SummaryFull>
        </div>
      ) : (
        <>
          {!busy && (!s.summary_brief || s.summary_brief_stale) && (
            <Empty>
              <EmptyText>{s.summary_brief
                ? t('noteSummary.briefStale', '총정리가 바뀐 뒤 간략요약을 다시 만들지 못했어요. 아래는 이전 간략요약이에요.')
                : t('noteSummary.briefMissing', '이 노트에는 아직 간략요약이 없어요.')}</EmptyText>
              <Primary type="button" onClick={api.makeBrief} data-testid="note-summary-make-brief">
                {s.summary_brief ? t('noteSummary.briefRemake', '다시 만들기') : t('noteSummary.briefMake', '간략요약 만들기')}
              </Primary>
            </Empty>
          )}
          {s.summary_brief && <SummaryFull data-testid="note-summary-brief"><SummaryText text={s.summary_brief} /></SummaryFull>}
        </>
      )}
    </Stack>
  );
}

const Row = styled.div`
  display: flex; align-items: center; justify-content: flex-end; gap: 8px; flex-wrap: wrap;
  /* 폰 — 제목 아래 둘째 줄: 알약 왼쪽 · 단추 오른쪽(부모 머리 줄이 감싼다) */
  @media (max-width: 640px) { flex: 1 1 100%; justify-content: space-between; }
`;
const Buttons = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap;`;
const Stack = styled.div`display: flex; flex-direction: column; gap: 10px;`;
const Edit = styled.div`display: flex; flex-direction: column; gap: 8px;`;
const Regen = styled.div`display: flex; align-items: center; gap: 4px 10px; flex-wrap: wrap;`;
const Hint = styled.div`font-size: 0.75rem; color: #64748B;`;
const Warn = styled.div`font-size: 0.75rem; color: #B45309; overflow-wrap: anywhere;`;
const Change = styled.div`display: flex; align-items: center; gap: 8px; font-size: 0.75rem; color: #64748B; min-width: 0;`;
const ChangeText = styled.span`min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const Empty = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 12px 16px; flex-wrap: wrap;`;
const EmptyText = styled.div`font-size: 0.8125rem; color: #64748B;`;
const Primary = styled.button`
  border: none; background: #14B8A6; color: #FFFFFF; font-size: 0.8125rem; font-weight: 600;
  padding: 8px 16px; min-height: 36px; border-radius: 8px; cursor: pointer;
  &:hover:not(:disabled) { background: #0D9488; }
  &:disabled { opacity: 0.5; cursor: default; }
`;
