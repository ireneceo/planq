// components/Common/CueTurnList.tsx — Cue 대화 **렌더 단일 원천** (#227).
//
// Q helper 드로어와 채팅·메일 우측 패널이 **같은 것**을 그린다. 표면마다 다시 그리면
// 확인 카드·근거 링크·피드백 버튼이 한쪽에만 붙는 일이 생긴다 — 이 저장소가 여러 번 겪었다.
//
// 동작(상태·API)은 hooks/useCueChat.ts 가 갖는다. 여기는 그리기만 한다.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cueGcalText } from './cueGcalText';
import { isEnterAction } from '../../utils/imeKey';
import CueActionCard from './CueActionCard';
import CueOpenCard from './CueOpenCard';
import CueTaskBatch, { isTaskBatch } from '../QTask/CueTaskBatch';
import CueMeetingLink from './CueMeetingLink';
import CueConvertResult from './CueConvertResult';
import CueAnswerText from './CueAnswerText';
import { CueTurnFiles } from './CueAttach';
import type { CueTurn, CueTurnAction } from '../../hooks/useCueChat';
import type { CueActionResult } from './CueActionCard';
import { CueTasksSummary, CueTaskStateList, type CueThreadTasks } from './CueTaskStates';

interface Props {
  turns: CueTurn[];
  /** 'workspace' 면 Cue(실행 제안 카드 노출), 'qhelper' 면 Q위키(근거 링크 노출) */
  mode: string;
  /** 사용법 답의 머리글 — 고객에게는 «Cue» 라 쓰지 않는다(D124) */
  guideLabel?: string;
  businessId: number | null;
  onFeedback: (turnIdx: number, feedback: 'helpful' | 'not_helpful') => void;
  onActionExecuted: (turnIdx: number, cardIdx: number, r: CueActionResult) => void;
  onActionDismiss: (turnIdx: number, cardIdx: number) => void;
  /** 만든 것을 여는 방법 — 드로어는 이동+닫기, 패널은 새 탭. 표면이 정한다. */
  onOpenResult: (r: CueActionResult) => void;
  /** Q위키 근거 링크 클릭 — 표면마다 여는 방식이 다르다 */
  onOpenSource?: (slug: string) => void;
  /** «틀렸어요» — 워크스페이스 답에 맞는 내용을 보내 지식 카드로(설계 §3 ⑤). 없으면 버튼을 안 그린다 */
  onCorrect?: (turnIdx: number, correct: string, businessId: number) => Promise<{ ok: boolean; message?: string }>;
  /** 이 대화에서 만든 업무의 지금 상태(서버가 읽을 때마다 권한을 다시 본 값) */
  tasks?: CueThreadTasks | null;
  /** 이 대화에 한마디 보내기 — [나머지 담기] */
  onAsk?: (text: string) => void;
}

/** 카드가 만든 업무 번호 — 옛 묶음 기록(첫 번호와 개수만)은 아는 번호가 없는 것으로 본다(지어내지 않는다) */
function madeIds(act: CueTurnAction): number[] {
  if (act.created_ids?.length) return act.created_ids;
  const r = act.status === 'done' ? act.result : undefined;
  if (!r || r.entity_type !== 'task') return [];
  if (r.task_ids) return r.task_ids;
  return r.entity_id && (r.tool === 'create_task' || (r.tool === 'task_batch' && r.count === 1)) ? [r.entity_id] : [];
}

export default function CueTurnList({
  turns, mode, guideLabel, businessId, onFeedback, onActionExecuted, onActionDismiss, onOpenResult, onOpenSource, onCorrect, tasks, onAsk,
}: Props) {
  const { t } = useTranslation('common');
  const { t: tw } = useTranslation('wiki');

  return (
    <>
      {mode === 'workspace' && turns.length > 0 && <CueTasksSummary tasks={tasks} />}
      {turns.map((tn, i) => (
        <TurnRow key={i}>
          <Q>
            <QuLabel>{t('qhelper.you', '나')}</QuLabel>
            <QText>{tn.q}</QText>
            <CueTurnFiles files={tn.files} />
          </Q>
          <A $variant="qhelper">
            <ALabel $variant="qhelper">
              {mode === 'workspace' ? t('qhelper.cueLabel', 'Cue') : (guideLabel || t('qhelper.guideLabel', 'Cue'))}
            </ALabel>
            {/* 답이 흘러오는 중이면 글을 바로 그린다(docs/CUE_STREAMING_DESIGN.md) — 카드·출처·피드백은 끝난 뒤에만.
                오류가 글 뒤에 오면 흘린 글은 남기고 오류 한 줄을 붙인다. */}
            {tn.a && (tn.loading || tn.error) && <CueAnswerText testId="cue-answer-streaming" text={tn.a} />}
            {tn.loading
              ? (!tn.a && <Loading>{tn.phase === 'searching'
                  ? t('qhelper.searching', '워크스페이스에서 찾는 중…')
                  : t('qhelper.thinking', '생각 중…')}</Loading>)
              : tn.error
                ? <ErrorText>{tn.error}</ErrorText>
                : <CueAnswerText testId="cue-answer" text={tn.a} />}
            {/* #81 — Cue 실행 제안 확인 카드 (workspace 모드) */}
            {/* 한 답에 카드 여러 장(최대 3, 서로 독립) — 카드마다 따로 실행·취소한다(Fable 2026-10-12 D2). 업무 2개 이상은 목록 한 덩이 */}
            {mode === 'workspace' && !tn.loading && !tn.error && (tn.actions || []).map((act, k) => act.status === 'dismissed' && !act.created_ids?.length ? null : (
              <ActionSlot key={`${tn.id || 'local'}-${k}`} data-testid="cue-action-slot">
              {act.status === 'dismissed' ? null : act.status === 'pending' && act.expired ? (
                /* 저장된 오래된 제안 — 실행 대신 한 줄(서버 판정 · docs/CUE_HISTORY_SYNC_DESIGN.md §1-4) */
                <ActionNote data-testid="cue-card-expired">{tw('history.cardExpired', '오래된 제안이라 실행할 수 없어요. 다시 물어봐 주세요.')}</ActionNote>
              ) : act.status === 'done' && act.result ? (
                <>
                  <ActionDone>
                    <span>✓ {act.result.tool === 'task_batch'
                      ? t('qhelper.toolDone.task_batch', { n: act.result.count || 0, defaultValue: `업무 ${act.result.count || 0}개를 추가했어요` })
                      : act.result.replayed
                      ? t('qhelper.action.replayed', '이미 처리된 요청이에요')
                      : act.result.card_status
                        ? t(`qhelper.toolDone.remember_${act.result.card_status}`, { defaultValue: t('qhelper.toolDone.remember_for_cue', '기억해 두었어요') as string })
                      : act.result.moved_ids
                        ? t('qhelper.action.movedDone', { count: act.result.moved_ids.length, defaultValue: `일정 ${act.result.moved_ids.length}건을 옮겼어요` })
                        : t(`qhelper.toolDone.${act.result.tool}`, { defaultValue: t('qhelper.action.doneGeneric', '처리했어요') as string })}</span>
                    <ActionOpen type="button" onClick={() => onOpenResult(act.result!)}>
                      {t('qhelper.action.open', '열기')} ↗
                    </ActionOpen>
                  </ActionDone>
                  {!!act.result.source_file_id && <CueConvertResult result={act.result} onOpen={onOpenResult} />}
                  {/* 만든 화상회의 링크 — 글 답은 실행 전에 쓰여 링크를 말할 수 없다 */}
                  {act.result.meeting_url && <CueMeetingLink url={act.result.meeting_url} />}
                  {/* 화상회의를 만들지 못했으면(일정은 저장됨) · 참석자에게 알렸으면 말한다 */}
                  {act.result.meet_warning && (
                    <ActionNote>{t('qhelper.action.meetWarn', '일정은 저장했지만 화상회의 링크는 만들지 못했어요 — 구글 캘린더 연결을 확인해 주세요.')}</ActionNote>
                  )}
                  {/* 구글 캘린더 — 어디에 올라갔는지/왜 안 올라갔는지. 글 답은 실행 전에 쓰여 말할 수 없다 */}
                  {act.result.google_calendar && <ActionNote data-testid="cue-result-gcal">{cueGcalText(t as never, act.result.google_calendar)}</ActionNote>}
                  {!!act.result.notified && (
                    <ActionNote>{t('qhelper.action.notifiedN', { count: act.result.notified, defaultValue: `참석자 ${act.result.notified}명에게 알렸어요` })}</ActionNote>
                  )}
                  {/* 일정 옮기기 — 일부를 못 옮겼으면 조용히 넘기지 않는다 */}
                  {!!act.result.failed?.length && (
                    <ActionNote>
                      {t('qhelper.action.movedSomeFailed', { count: act.result.failed.length, defaultValue: `${act.result.failed.length}건은 옮기지 못했어요 — 권한이 없거나 반복·상담 예약 일정이에요. 캘린더에서 확인해 주세요.` })}
                    </ActionNote>
                  )}
                  {/* 만들면서 넣은 컨펌자 중 못 넣은 사람 — 업무는 만들어졌다(Fable D1) */}
                  {!!act.result.reviewers_failed && (
                    <ActionNote>
                      {t('qhelper.action.reviewersFailed', { count: act.result.reviewers_failed, defaultValue: `컨펌자 ${act.result.reviewers_failed}명은 넣지 못했어요 — 업무 상세에서 추가해 주세요.` })}
                    </ActionNote>
                  )}
                  {!!act.result.watchers_failed && (
                    <ActionNote>
                      {t('qhelper.action.watchersFailed', { count: act.result.watchers_failed, defaultValue: `참조 ${act.result.watchers_failed}명은 넣지 못했어요 — 업무 상세에서 추가해 주세요.` })}
                    </ActionNote>
                  )}
                  {/* #237 — 업무는 만들었지만 '완료' 까지는 못 간 경우. 조용히 넘기면 완료된 줄 안다. */}
                  {act.result.completed_skipped && (
                    <ActionNote>
                      {act.result.completed_skipped === 'only_assignee'
                        ? t('qhelper.action.completedSkipAssignee', '담당자가 다른 분이라 완료 처리는 하지 않았어요 — 업무만 추가했습니다')
                        : act.result.completed_skipped === 'not_ready_for_complete'
                          ? t('qhelper.action.completedSkipReview', '컨펌자가 있는 업무라 완료 처리는 하지 않았어요 — 업무만 추가했습니다')
                          : t('qhelper.action.completedSkipGeneric', '완료 처리는 하지 못했어요 — 업무만 추가했습니다')}
                    </ActionNote>
                  )}
                </>
              ) : act.proposal.tool === 'open_screen' ? (
                <CueOpenCard target={String(act.proposal.params?.target || '')} autoAt={act.autoAt} onOpen={onOpenResult} />
              ) : isTaskBatch(act.proposal) ? (
                /* 업무 2개 이상 = 후보 목록 한 덩이(Cue 바와 같은 카드) — Fable 2026-10-12 (다) */
                <CueTaskBatch
                  proposal={act.proposal}
                  businessId={businessId}
                  cardRef={tn.id ? { turnId: tn.id, cardIdx: k } : undefined}
                  onFillRest={onAsk && i === turns.length - 1 ? onAsk : undefined}
                  onDone={(r) => onActionExecuted(i, k, r)}
                  onDismiss={() => onActionDismiss(i, k)}
                />
              ) : (
                <CueActionCard
                  proposal={act.proposal}
                  businessId={businessId}
                  cardRef={tn.id ? { turnId: tn.id, cardIdx: k } : undefined}
                  onExecuted={(r) => {
                    onActionExecuted(i, k, r);
                    // ★ 메일 답장 초안은 만든 곳으로 바로 데려간다 (2026-10-12, Irene: *"쓴 후에 보이는 곳이 자동으로
                    //   작성한 곳이어야 하는데 그냥 있던 곳에 머물러서 어디에 들어갔는지 모르겠어"*).
                    //   초안은 보내기 전에 사람이 받는 사람·본문을 봐야 끝나는 일이라, 거기까지 가야 일이 이어진다.
                    if (r.entity_type === 'mail_draft' && !r.replayed) onOpenResult(r);
                  }}
                  onDismiss={() => onActionDismiss(i, k)}
                />
              )}
              {/* 이 카드로 만든 업무의 지금 상태 — 줄을 누르면 업무가 열린다 */}
              {tasks && madeIds(act).length > 0 && (
                <CueTaskStateList ids={madeIds(act)} tasks={tasks} onOpen={(id) => onOpenResult({ tool: 'create_task', entity_type: 'task', entity_id: id })} />
              )}
              </ActionSlot>
            ))}
            {mode === 'qhelper' && !tn.loading && !tn.error && tn.sources && tn.sources.length > 0 && onOpenSource && (
              <Sources>
                <SourcesLabel>{tw('drawer.sources')}</SourcesLabel>
                {tn.sources.map((s) => (
                  <SourceLink key={s.slug} type="button" onClick={() => onOpenSource(s.slug)}>
                    {s.title}
                  </SourceLink>
                ))}
              </Sources>
            )}
            {/* KNOWLEDGE_LOOP 축2 — 답변 피드백. 미답변·불만족이 위키 초안 제안으로 되먹임 */}
            {!tn.loading && !tn.error && tn.a && tn.logId != null && (
              <FeedbackRow>
                {tn.feedback ? (
                  <FeedbackDone>{t('qhelper.feedbackThanks', '피드백 감사합니다')}</FeedbackDone>
                ) : (
                  <>
                    <FeedbackBtn type="button" onClick={() => onFeedback(i, 'helpful')}>
                      {t('qhelper.feedbackHelpful', '도움됐어요')}
                    </FeedbackBtn>
                    <FeedbackBtn type="button" onClick={() => onFeedback(i, 'not_helpful')}>
                      {t('qhelper.feedbackNotHelpful', '아니요')}
                    </FeedbackBtn>
                  </>
                )}
              </FeedbackRow>
            )}
            {tn.saved === false && !tn.loading && (
              <ActionNote data-testid="cue-turn-not-saved">{tw('history.notSaved', '이 답은 저장되지 못했어요')}</ActionNote>
            )}
            {mode === 'workspace' && onCorrect && businessId != null && !tn.loading && !tn.error && tn.a && (
              <CorrectionRow turnIdx={i} done={tn.correction} onCorrect={(ti, c) => onCorrect(ti, c, businessId)} />
            )}
          </A>
        </TurnRow>
      ))}
    </>
  );
}

/** «틀렸어요» 한 버튼 → 한 줄 입력(맞는 내용). 보낸 뒤에는 반영됨 / 확인 기다림 한 줄. */
function CorrectionRow({ turnIdx, done, onCorrect }: { turnIdx: number; done?: 'active' | 'pending'; onCorrect: (turnIdx: number, correct: string) => Promise<{ ok: boolean; message?: string }> }) {
  const { t } = useTranslation('common');
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (done) {
    return <FeedbackDone data-testid="cue-correction-done">{done === 'active'
      ? t('qhelper.correction.doneActive', '고쳐 두었어요 — 이제 Cue 가 이 내용을 씁니다')
      : t('qhelper.correction.donePending', '보냈어요 — 대표·관리자가 확인하면 Cue 가 씁니다')}</FeedbackDone>;
  }
  if (!open) {
    return (
      <FeedbackRow>
        <FeedbackBtn type="button" data-testid="cue-correction-open" onClick={() => setOpen(true)}>{t('qhelper.correction.open', '틀렸어요')}</FeedbackBtn>
      </FeedbackRow>
    );
  }
  const send = async () => {
    if (busy || !text.trim()) return;
    setBusy(true); setErr(null);
    const r = await onCorrect(turnIdx, text);
    setBusy(false);
    if (!r.ok) {
      setErr(r.message === 'secret_not_allowed' ? t('qhelper.correction.errSecret', '비밀번호·토큰·키처럼 보이는 값은 저장할 수 없어요.') as string
        : r.message === 'staff_only' ? t('qhelper.correction.errStaff', '팀 멤버만 고칠 수 있어요.') as string
          : t('qhelper.correction.errGeneric', '보내지 못했어요. 잠시 후 다시 시도해 주세요.') as string);
    }
  };
  return (
    <CorrectionBox>
      {/* draft-exempt: 답 한 개에 붙는 한 줄 바로잡음 — 그 답(턴)이 사라지면 고칠 대상도 없다 */}
      <CorrectionInput
        data-testid="cue-correction-input" autoFocus value={text} maxLength={1000}
        placeholder={t('qhelper.correction.ph', '맞는 내용을 한 줄로 알려 주세요') as string}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (isEnterAction(e)) { e.preventDefault(); void send(); } }}
      />
      <FeedbackBtn type="button" data-testid="cue-correction-send" disabled={busy || !text.trim()} onClick={() => void send()}>{t('qhelper.correction.send', '보내기')}</FeedbackBtn>
      <FeedbackBtn type="button" onClick={() => { setOpen(false); setErr(null); }}>{t('qhelper.correction.cancel', '취소')}</FeedbackBtn>
      {err && <CorrectionErr role="alert">{err}</CorrectionErr>}
    </CorrectionBox>
  );
}

import styled from 'styled-components';

const CorrectionBox = styled.div`display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 4px;`;
const CorrectionInput = styled.input`
  flex: 1 1 200px; min-width: 0; height: 32px; padding: 0 10px; font-size: 0.8125rem;
  border: 1px solid #E2E8F0; border-radius: 8px; background: #fff;
  &:focus { outline: none; border-color: #14B8A6; }
`;
const CorrectionErr = styled.div`flex-basis: 100%; font-size: 0.75rem; color: #B91C1C;`;

const TurnRow = styled.div`
  margin-bottom: 16px;
  display: flex; flex-direction: column; gap: 6px;
`;
const Q = styled.div`
  display: flex; flex-direction: column; gap: 2px;
  padding: 8px 10px;
  background: #F8FAFC;
  border-radius: 8px;
`;
const QuLabel = styled.span`
  font-size: 0.625rem; font-weight: 700; color: #94A3B8;
  text-transform: uppercase; letter-spacing: 0.4px;
`;
const QText = styled.span`
  font-size: 0.8125rem; color: #0F172A; line-height: 1.55;
  white-space: pre-wrap; word-break: break-word;
`;
const A = styled.div<{ $variant?: 'qhelper' | 'workspace' }>`
  display: flex; flex-direction: column; gap: 4px;
  background: ${p => p.$variant === 'workspace' ? '#FFF1F2' : '#F0FDFA'};
  border-left: 3px solid ${p => p.$variant === 'workspace' ? '#F43F5E' : '#14B8A6'};
  border-radius: 0 8px 8px 0;
  padding: 10px 12px;
`;
const ALabel = styled.span<{ $variant?: 'qhelper' | 'workspace' }>`
  font-size: 0.625rem; font-weight: 700;
  color: ${p => p.$variant === 'workspace' ? '#9F1239' : '#0D9488'};
  text-transform: uppercase; letter-spacing: 0.4px;
`;
const Loading = styled.span`
  font-size: 0.8125rem; color: #64748B; font-style: italic;
`;
const ErrorText = styled.span`
  font-size: 0.8125rem; color: #DC2626;
`;
const ActionSlot = styled.div`
  display: flex; flex-direction: column;
`;
const ActionDone = styled.div`
  margin-top: 8px; display: flex; align-items: center; gap: 10px;
  font-size: 0.8125rem; color: #0f766e; font-weight: 600;
`;
const ActionOpen = styled.button`
  border: 1px solid #99f6e4; background: #f0fdfa; color: #0f766e;
  border-radius: 8px; padding: 4px 10px; font-size: 0.75rem; font-weight: 700; cursor: pointer;
  &:hover { background: #ccfbf1; }
`;
const ActionNote = styled.div`
  margin-top: 5px; font-size: 0.6875rem; color: #b45309;
  background: #fffbeb; border-radius: 6px; padding: 5px 8px;
`;
const Sources = styled.div`
  margin-top: 8px; padding-top: 8px; border-top: 1px dashed #CCFBF1;
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px;
`;
const SourcesLabel = styled.span`
  font-size: 0.625rem; font-weight: 700; color: #0D9488;
  text-transform: uppercase; letter-spacing: 0.4px;
`;
const SourceLink = styled.button`
  all: unset; cursor: pointer;
  padding: 3px 8px; border-radius: 999px;
  background: #FFFFFF; border: 1px solid #5EEAD4;
  font-size: 0.6875rem; font-weight: 600; color: #0F766E;
  &:hover { background: #F0FDFA; }
`;
const FeedbackRow = styled.div`
  margin-top: 8px; display: flex; align-items: center; gap: 6px;
`;
const FeedbackDone = styled.span`
  font-size: 0.6875rem; color: #94A3B8;
`;
const FeedbackBtn = styled.button`
  all: unset; cursor: pointer;
  padding: 3px 10px; border-radius: 999px;
  background: #FFFFFF; border: 1px solid #E2E8F0;
  font-size: 0.6875rem; font-weight: 600; color: #64748B;
  &:hover { background: #F8FAFC; border-color: #CBD5E1; }
`;
