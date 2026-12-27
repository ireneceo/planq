/**
 * Cue 일감 카드 부품 — Cue 방·업무 상세 «Cue 일감»·업무 목록 팝오버가 같이 쓴다(한 곳).
 *   JobActions   : 상태별 버튼(못 함 → 대안·다시 맡기기·내가 하기 / 결과 → 확인·다시 하기·본문에 넣기 / 하는 중 → 중지)
 *   QuestionCard : Cue 의 질문 + 답 칸(내 답 기다릴 때만 열림)
 *   ApprovalCard : 서버가 그린 미리보기만 보여 주는 읽기 전용 카드(화면이 미리보기를 짓지 않는다 · B6)
 * ★ 화면은 지시를 만들지 않는다 — 대안은 번호만 보내고(서버가 저장된 글을 쓴다), 답·다시 하기는 사람이 친 글만.
 */
import { useDraftKey, useDraftText } from '../../hooks/useDraftText';
import { useEffect, useState } from 'react';
import styled from 'styled-components';
import ActionButton from '../Common/ActionButton';
import ConfirmDialog from '../Common/ConfirmDialog';
import StandardModal from '../Common/StandardModal';
import { cueAgentApi, type CueApprovalCard, type CueJobStatus } from '../../services/cueAgent';
import { cueAgentStore } from '../../hooks/useCueAgentJobs';
import { isComposingEvent } from '../../utils/imeKey';
import { useChromeNav } from '../../hooks/useChromeNav';
import { useCueAgentMe } from '../../hooks/useCueAgentMe';
import { cueAgentAdminApi } from '../../services/cueAgentAdmin';
import { useCueT, errorText, ago, ACTIVE_STATUSES, CUE_SETTINGS_PATH, LIMIT_STOPS, RESUMABLE_STOPS } from './common';

export interface JobLike {
  id: number; status: CueJobStatus | string; task_id: number | null;
  alternatives?: string[] | null; decline_reason?: string | null;
  result_summary?: string | null; appended?: boolean; stop_reason?: string | null;
}

/** 한도에 닿아 멈춘 일감 — 왜 멈췄는지와 풀리는 길 하나(대표·관리자 = 사용량 화면 · 그 밖 = 더 요청) */
function LimitNote({ biz, reason, size }: { biz: number; reason: string; size: 'xs' | 'sm' }) {
  const { t } = useCueT();
  const nav = useChromeNav();
  const { me } = useCueAgentMe(biz);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ask = async () => {
    if (busy) return;
    setBusy(true);
    try { const r = await cueAgentAdminApi.requestLimit(biz); setMsg(t(r.already_today ? 'card.askedToday' : 'card.askedMore')); } catch (e) { setMsg(errorText(t, e)); }
    setBusy(false);
  };
  return (
    <LimitBox data-testid="cue-limit-note" role="status">
      <span>{t(reason === 'limit_pool' ? 'card.limitPool' : 'card.limitDaily')}</span>
      {msg ? <Hint>{msg}</Hint> : !me ? null : me.can_manage
        ? <ActionButton tone="secondary" size={size} onClick={() => nav(CUE_SETTINGS_PATH)}>{t('card.topUp')}</ActionButton>
        : <ActionButton tone="secondary" size={size} loading={busy} disabled={busy} data-testid="cue-limit-ask" onClick={() => void ask()}>{t('card.askMore')}</ActionButton>}
    </LimitBox>
  );
}

export function JobActions({ biz, job, compact, onDone }: { biz: number; job: JobLike; compact?: boolean; onDone?: () => void }) {
  const { t } = useCueT();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [redo, setRedo] = useState(false);
  const redoDraft = useDraftText(useDraftKey('cue-job-redo', job.id, biz));
  const redoText = redoDraft.text;
  const [appendOpen, setAppendOpen] = useState(false);
  const run = async (key: string, fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(key); setErr(null);
    try { await fn(); cueAgentStore.refresh(); onDone?.(); } catch (e) { setErr(errorText(t, e)); }
    setBusy(null);
  };
  const alts = Array.isArray(job.alternatives) ? job.alternatives : [];
  const size = compact ? 'xs' : 'sm';
  return (
    <ActWrap>
      {job.status === 'declined' && (
        <>
          {job.decline_reason && <Reason><b>{t('card.reason')}</b> {job.decline_reason}</Reason>}
          {alts.length > 0 && <AltTitle>{t('card.alternatives')}</AltTitle>}
          {alts.map((a, i) => (
            <AltRow key={i}>
              <AltText>{a}</AltText>
              <ActionButton tone="secondary" size={size} loading={busy === `alt${i}`} disabled={!!busy}
                data-testid={`cue-alt-${job.id}-${i}`} onClick={() => run(`alt${i}`, () => cueAgentApi.retry(biz, job.id, i))}>
                {t('card.pickAlt')}
              </ActionButton>
            </AltRow>
          ))}
          <Row>
            <ActionButton tone="secondary" size={size} loading={busy === 'retry'} disabled={!!busy} data-testid={`cue-retry-${job.id}`}
              onClick={() => run('retry', () => cueAgentApi.retry(biz, job.id))}>{t('card.retry')}</ActionButton>
            <ActionButton tone="secondary" size={size} loading={busy === 'dismiss'} disabled={!!busy} data-testid={`cue-dismiss-${job.id}`}
              onClick={() => run('dismiss', () => cueAgentApi.dismiss(biz, job.id))}>{t('card.dismiss')}</ActionButton>
          </Row>
        </>
      )}
      {job.status === 'stopped' && LIMIT_STOPS.includes(String(job.stop_reason)) && <LimitNote biz={biz} reason={String(job.stop_reason)} size={size} />}
      {job.status === 'stopped' && RESUMABLE_STOPS.includes(String(job.stop_reason)) && (
        <Row>
          <ActionButton tone="secondary" size={size} loading={busy === 'retry'} disabled={!!busy} data-testid={`cue-retry-${job.id}`}
            onClick={() => run('retry', () => cueAgentApi.retry(biz, job.id))}>{t('card.retry')}</ActionButton>
        </Row>
      )}
      {job.status === 'failed' && (
        <Row>
          <ActionButton tone="secondary" size={size} loading={busy === 'retry'} disabled={!!busy}
            onClick={() => run('retry', () => cueAgentApi.retry(biz, job.id))}>{t('card.retry')}</ActionButton>
          <ActionButton tone="secondary" size={size} loading={busy === 'dismiss'} disabled={!!busy}
            onClick={() => run('dismiss', () => cueAgentApi.dismiss(biz, job.id))}>{t('card.dismiss')}</ActionButton>
        </Row>
      )}
      {job.status === 'review' && (
        <>
          <Row>
            <ActionButton tone="primary" size={size} loading={busy === 'confirm'} disabled={!!busy} data-testid={`cue-confirm-${job.id}`}
              onClick={() => run('confirm', () => cueAgentApi.confirmResult(biz, job.id))}>{t('card.confirm')}</ActionButton>
            <ActionButton tone="secondary" size={size} disabled={!!busy} onClick={() => setRedo((v) => !v)}>{t('card.redo')}</ActionButton>
            {job.task_id && job.result_summary && (
              <ActionButton tone="secondary" size={size} disabled={!!busy || !!job.appended} data-testid={`cue-append-${job.id}`}
                onClick={() => setAppendOpen(true)}>{job.appended ? t('card.appended') : t('card.appendBody')}</ActionButton>
            )}
          </Row>
          {redo && (
            <AnswerBox>
              <TextArea {...redoDraft.bind} placeholder={t('card.redoPlaceholder')} rows={2} maxLength={2000} />
              <ActionButton tone="primary" size={size} loading={busy === 'redo'} disabled={!!busy || !redoText.trim()}
                onClick={() => run('redo', async () => { await cueAgentApi.redo(biz, job.id, redoText.trim()); setRedo(false); redoDraft.clear(); })}>
                {t('card.redo')}
              </ActionButton>
            </AnswerBox>
          )}
        </>
      )}
      {job.status === 'done' && job.task_id && job.result_summary && !job.appended && (
        <Row>
          <ActionButton tone="secondary" size={size} disabled={!!busy} onClick={() => setAppendOpen(true)}>{t('card.appendBody')}</ActionButton>
        </Row>
      )}
      {ACTIVE_STATUSES.includes(String(job.status)) && job.status !== 'review' && (
        <Row>
          <ActionButton tone="danger" size={size} loading={busy === 'stop'} disabled={!!busy} data-testid={`cue-stop-${job.id}`}
            onClick={() => run('stop', () => cueAgentApi.stop(biz, job.id))}>{t('card.stop')}</ActionButton>
        </Row>
      )}
      {err && <Err role="alert">{err}</Err>}
      <StandardModal
        open={appendOpen}
        onClose={() => !busy && setAppendOpen(false)}
        title={t('card.appendTitle')}
        size="md"
        footer={(
          <>
            <ActionButton tone="secondary" size="md" disabled={!!busy} onClick={() => setAppendOpen(false)}>{t('common:button.cancel')}</ActionButton>
            <ActionButton tone="primary" size="md" loading={busy === 'append'} disabled={!!busy} data-testid={`cue-append-confirm-${job.id}`}
              onClick={() => run('append', async () => { await cueAgentApi.appendResult(biz, job.id); setAppendOpen(false); })}>{t('card.appendBody')}</ActionButton>
          </>
        )}
      >
        <Hint>{t('card.appendHint')}</Hint>
        <Preview>{job.result_summary || ''}</Preview>
      </StandardModal>
    </ActWrap>
  );
}

export function QuestionCard({ biz, jobId, text, open }: { biz: number; jobId: number; text: string; open: boolean }) {
  const { t } = useCueT();
  const answerDraft = useDraftText(useDraftKey('cue-job-answer', jobId, biz));
  const v = answerDraft.text;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const send = async () => {
    if (!v.trim() || busy) return;
    setBusy(true); setErr(null);
    try { await cueAgentApi.answer(biz, jobId, v.trim()); answerDraft.clear(); cueAgentStore.refresh(); } catch (e) { setErr(errorText(t, e)); }
    setBusy(false);
  };
  return (
    <Card $tone="info" data-testid={`cue-question-${jobId}`}>
      <CardHead>{t('card.question')}</CardHead>
      <CardText>{text}</CardText>
      {open && (
        <AnswerBox>
          <TextArea {...answerDraft.bind} placeholder={t('card.answerPlaceholder')} rows={2} maxLength={2000}
            onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !isComposingEvent(e)) { e.preventDefault(); void send(); } }} />
          <ActionButton tone="primary" size="sm" loading={busy} disabled={busy || !v.trim()} onClick={send}>{t('card.answer')}</ActionButton>
        </AnswerBox>
      )}
      {err && <Err role="alert">{err}</Err>}
    </Card>
  );
}

// 미리보기 안 «AI 에게 주는 안내» 칸은 사람에게 보이지 않는다(영어 지시문) — 값만 보인다
const HIDDEN_PREVIEW_KEYS = new Set(['first_time_recipients', 'warning', 'note', 'hint', 'files_note', 'confirmation_token', 'draft_version', 'draft_id', 'draft_made_by', 'url', 'body_html']);

function previewRows(preview: unknown): Array<{ k: string; v: string }> {
  if (!preview || typeof preview !== 'object') return [];
  const out: Array<{ k: string; v: string }> = [];
  for (const [k, raw] of Object.entries(preview as Record<string, unknown>)) {
    if (HIDDEN_PREVIEW_KEYS.has(k) || raw == null || raw === '') continue;
    let v: string;
    if (typeof raw === 'string' || typeof raw === 'number') v = String(raw);
    else if (typeof raw === 'boolean') continue;
    else if (Array.isArray(raw)) v = raw.map((x) => (typeof x === 'object' && x ? String((x as Record<string, unknown>).name || (x as Record<string, unknown>).email || (x as Record<string, unknown>).title || JSON.stringify(x)) : String(x))).join(', ');
    else v = JSON.stringify(raw);
    if (v) out.push({ k, v });
  }
  return out;
}

function destOf(preview: unknown): string | null {
  if (!preview || typeof preview !== 'object') return null;
  const p = preview as Record<string, unknown>;
  const to = Array.isArray(p.to) ? p.to.map((x) => (typeof x === 'string' ? x : String((x as Record<string, unknown>)?.email || ''))).filter(Boolean).join(', ') : (typeof p.to === 'string' ? p.to : '');
  if (to) return to;
  if (typeof p.room_title === 'string' && p.room_title) return p.room_title;
  return null;
}

export function ApprovalCard({ biz, approvalId }: { biz: number; approvalId: number }) {
  const { t } = useCueT();
  const [card, setCard] = useState<CueApprovalCard | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const [revise, setRevise] = useState(false);
  const [newOk, setNewOk] = useState(false);   // 처음 보내는 주소를 직접 확인했나
  const noteDraft = useDraftText(useDraftKey('cue-approval-note', approvalId, biz));
  const note = noteDraft.text;
  const [tick, setTick] = useState(0);
  const snapTick = cueAgentStore.get().tick;
  useEffect(() => {
    let alive = true;
    cueAgentApi.approval(biz, approvalId).then((c) => { if (alive) { setCard(c); setLoadErr(false); } }).catch(() => { if (alive) setLoadErr(true); });
    return () => { alive = false; };
  }, [biz, approvalId, tick, snapTick]);
  if (loadErr && !card) return <Card $tone="neutral"><Err>{t('room.loadError')}</Err><ActionButton tone="secondary" size="xs" onClick={() => setTick((n) => n + 1)}>{t('room.retry')}</ActionButton></Card>;
  if (!card) return <Card $tone="neutral" aria-busy="true"><CardText>…</CardText></Card>;
  const pending = card.state === 'pending';
  const locked = pending && (card.stale || !!card.preview_error);
  const fresh = card.new_recipients || [];
  const rows = previewRows(card.preview);
  const dest = destOf(card.preview);
  const visibleToClient = !!(card.preview && typeof card.preview === 'object' && (card.preview as Record<string, unknown>).visible_to_customer);
  const lockKey = card.preview_error === 'target_unresolved' ? 'target_unresolved'
    : card.preview_error === 'runner_scope_missing' ? 'missing_scope'
    : card.preview_error ? 'other' : 'stale';
  const decide = async (decision: 'approved' | 'revise' | 'rejected', n?: string) => {
    setBusy(decision); setErr(null);
    try { await cueAgentApi.decide(biz, card.id, decision, n, decision === 'approved' && fresh.length > 0 && newOk); setAsk(false); setRevise(false); noteDraft.clear(); setTick((x) => x + 1); cueAgentStore.refresh(); }
    catch (e) { setErr(errorText(t, e)); }
    setBusy(null);
  };
  const toolName = t(`tool.${card.tool}`, { defaultValue: t('tool.other') as string });
  // 번역이 없어도 도구·칸의 내부 이름은 보이지 않는다
  const fieldName = (k: string) => t(`approval.field.${k}`, { defaultValue: t(`common:qhelper.field.${k}`, { defaultValue: t('approval.field.other') as string }) as string }) as string;
  return (
    <Card $tone={pending ? 'warning' : 'neutral'} data-testid={`cue-approval-${card.id}`} data-state={card.state}>
      <CardHead>
        {t('approval.title')} · {toolName}
        <StateTag $state={card.state}>{t(`approval.state.${card.server && card.state === 'rejected' ? 'rejectedServer' : card.state}`, { defaultValue: card.state })}</StateTag>
      </CardHead>
      {card.target && card.target.length > 0 && (
        <Kv><dt>{t('approval.target')}</dt><dd>{card.target.map((x) => x.title).join(', ')}</dd></Kv>
      )}
      {pending && card.external_content && <ExternalBand role="note" data-testid={`cue-approval-external-${card.id}`}>{t('approval.external')}</ExternalBand>}
      {visibleToClient && <ClientWarn>{t('approval.visibleToClient')}</ClientWarn>}
      {rows.length === 0 && card.full_text ? (
        <PreviewBox as="div" aria-label={t('approval.preview')} data-testid={`cue-approval-full-${card.id}`}><FullText>{card.full_text}</FullText></PreviewBox>
      ) : rows.length > 0 ? (
        <PreviewBox aria-label={t('approval.preview')}>
          {rows.map((r) => (
            <Kv key={r.k}><dt>{fieldName(r.k)}</dt><dd>{r.v}</dd></Kv>
          ))}
        </PreviewBox>
      ) : (
        <>
          <Hint>{t('approval.argsNote')}</Hint>
          <PreviewBox aria-label={t('approval.args')}>
            {Object.entries(card.arguments || {}).map(([k, v]) => (
              <Kv key={k}><dt>{fieldName(k)}</dt><dd>{typeof v === 'string' ? v : JSON.stringify(v)}</dd></Kv>
            ))}
          </PreviewBox>
        </>
      )}
      <Meta>
        {t('approval.requestedAt', { when: ago(t, card.requested_at) })}
        {card.decided_at ? ` · ${t('approval.decidedAt', { when: ago(t, card.decided_at) })}` : ''}
      </Meta>
      {locked && <Err role="status">{t('approval.locked')} — {t(`approval.lockReason.${lockKey}`)}</Err>}
      {pending && !locked && fresh.length > 0 && (
        <NewTo data-testid={`cue-approval-new-${card.id}`}>
          <b>{t('approval.newRecipients', { list: fresh.join(', ') })}</b>
          <label><input type="checkbox" checked={newOk} disabled={!!busy} onChange={(e) => setNewOk(e.target.checked)} />{t('approval.newConfirm')}</label>
        </NewTo>
      )}
      {pending && (
        <Row>
          <ActionButton tone="primary" size="sm" disabled={!!busy || locked || (fresh.length > 0 && !newOk)} data-testid={`cue-approve-${card.id}`} onClick={() => setAsk(true)}>
            {dest ? t('approval.approveTo', { to: dest }) : t('approval.approve')}
          </ActionButton>
          <ActionButton tone="secondary" size="sm" disabled={!!busy} onClick={() => setRevise((v) => !v)}>{t('approval.revise')}</ActionButton>
          <ActionButton tone="danger" size="sm" loading={busy === 'rejected'} disabled={!!busy} data-testid={`cue-reject-${card.id}`} onClick={() => decide('rejected')}>{t('approval.reject')}</ActionButton>
        </Row>
      )}
      {pending && revise && (
        <AnswerBox>
          <TextArea {...noteDraft.bind} placeholder={t('approval.revisePlaceholder')} rows={2} maxLength={1000} />
          <ActionButton tone="primary" size="sm" loading={busy === 'revise'} disabled={!!busy || !note.trim()} onClick={() => decide('revise', note.trim())}>{t('approval.revise')}</ActionButton>
        </AnswerBox>
      )}
      {err && <Err role="alert">{err}</Err>}
      <ConfirmDialog
        isOpen={ask}
        onClose={() => !busy && setAsk(false)}
        onConfirm={() => decide('approved')}
        title={t('approval.confirmTitle')}
        message={t('approval.confirmBody', { tool: toolName, dest: dest ? t('approval.to', { to: dest }) + (visibleToClient ? ` · ${t('approval.visibleToClient')}` : '') : t(card.server ? 'approval.confirmServer' : 'approval.confirmNoDest') })}
        confirmText={t('approval.approve')}
        variant="warning"
      />
    </Card>
  );
}

const ActWrap = styled.div`display: flex; flex-direction: column; gap: 6px; min-width: 0;`;
const Row = styled.div`display: flex; flex-wrap: wrap; gap: 6px; align-items: center;`;
const Reason = styled.div`font-size: 0.8125rem; color: #334155; line-height: 1.5; b { font-weight: 600; color: #0F172A; margin-right: 4px; }`;
const AltTitle = styled.div`font-size: 0.75rem; font-weight: 600; color: #64748B; margin-top: 2px;`;
const AltRow = styled.div`
  display: flex; gap: 8px; align-items: center; justify-content: space-between;
  padding: 6px 8px; border: 1px solid #E2E8F0; border-radius: 8px; background: #FFFFFF;
  @media (max-width: 640px) { flex-direction: column; align-items: stretch; }
`;
const AltText = styled.span`font-size: 0.8125rem; color: #0F172A; min-width: 0; overflow-wrap: anywhere;`;
const AnswerBox = styled.div`display: flex; gap: 6px; align-items: flex-end; @media (max-width: 640px) { flex-direction: column; align-items: stretch; }`;
const TextArea = styled.textarea`
  flex: 1; min-width: 0; resize: vertical; min-height: 40px;
  border: 1px solid #CBD5E1; border-radius: 8px; padding: 8px 10px; font: inherit; font-size: 0.875rem; color: #0F172A;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.15); }
`;
const Err = styled.div`font-size: 0.75rem; color: #B91C1C;`;
const Hint = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const Preview = styled.div`
  margin-top: 10px; padding: 10px 12px; border: 1px solid #E2E8F0; border-radius: 8px; background: #F8FAFC;
  font-size: 0.875rem; color: #0F172A; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 50vh; overflow: auto;
`;
export const Card = styled.div<{ $tone: 'info' | 'warning' | 'neutral' | 'danger' }>`
  display: flex; flex-direction: column; gap: 8px; min-width: 0;
  padding: 12px 14px; border-radius: 10px; border: 1px solid;
  background: ${(p) => ({ info: '#F0FDFA', warning: '#FFFBEB', neutral: '#FFFFFF', danger: '#FEF2F2' }[p.$tone])};
  border-color: ${(p) => ({ info: '#CCFBF1', warning: '#FDE68A', neutral: '#E2E8F0', danger: '#FECACA' }[p.$tone])};
`;
const CardHead = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
const CardText = styled.div`font-size: 0.875rem; color: #0F172A; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere;`;
const StateTag = styled.span<{ $state: string }>`
  margin-left: auto; padding: 2px 8px; border-radius: 999px; font-size: 0.75rem; font-weight: 600;
  background: ${(p) => (p.$state === 'pending' ? '#FEF3C7' : p.$state === 'rejected' ? '#FEE2E2' : '#F1F5F9')};
  color: ${(p) => (p.$state === 'pending' ? '#92400E' : p.$state === 'rejected' ? '#B91C1C' : '#475569')};
`;
const PreviewBox = styled.dl`
  margin: 0; padding: 8px 10px; border: 1px solid #E2E8F0; border-radius: 8px; background: #FFFFFF;
  display: flex; flex-direction: column; gap: 6px; max-height: 360px; overflow: auto;
`;
const Kv = styled.div`
  display: grid; grid-template-columns: minmax(72px, 110px) 1fr; gap: 8px; font-size: 0.8125rem;
  dt { margin: 0; color: #64748B; } dd { margin: 0; color: #0F172A; white-space: pre-wrap; overflow-wrap: anywhere; }
  @media (max-width: 640px) { grid-template-columns: 1fr; gap: 2px; }
`;
const FullText = styled.div`font-size: 0.8125rem; color: #0F172A; white-space: pre-wrap; overflow-wrap: anywhere;`;
const ExternalBand = styled.div`padding: 8px 10px; border-radius: 8px; background: #FEF3C7; border: 1px solid #FDE68A; font-size: 0.8125rem; line-height: 1.5; color: #92400E;`;
const NewTo = styled.div`
  display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; border: 1px solid #FECACA; border-radius: 8px; background: #FEF2F2; font-size: 0.8125rem; color: #B91C1C; overflow-wrap: anywhere;
  label { display: inline-flex; align-items: center; gap: 8px; min-height: 32px; color: #0F172A; cursor: pointer; }
  input { accent-color: #14B8A6; margin: 0; }
  @media (max-width: 640px) { label { min-height: 44px; } }
`;
const LimitBox = styled.div`display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 8px 10px; border: 1px solid #FDE68A; border-radius: 8px; background: #FFFBEB; font-size: 0.8125rem; color: #92400E;`;
const ClientWarn = styled.div`font-size: 0.75rem; font-weight: 600; color: #9F1239;`;
const Meta = styled.div`font-size: 0.75rem; color: #94A3B8;`;
