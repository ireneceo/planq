/**
 * F5 — [Cue에게 맡기기] 창(업무 목록 ⋮ · 업무 상세 «Cue 일감»). 고정 틀 하나 + 직접 지시(선택) → POST /jobs.
 * ★ 지시 = 고른 틀 키 + 사람이 친 글뿐(원칙 4). 업무 제목·본문을 지시 칸에 넣지 않는다.
 * 맡길 수 있나는 서버 한 함수(delegateError)가 정한다 — 화면은 그 답(code)을 그대로 옮긴다(B10).
 */
import { useDraftKey, useDraftText } from '../../hooks/useDraftText';
import { useState } from 'react';
import styled from 'styled-components';
import StandardModal from '../Common/StandardModal';
import ActionButton from '../Common/ActionButton';
import { useChromeNav } from '../../hooks/useChromeNav';
import { useCueAgentBusinessId } from '../../hooks/useCueAgentEnabled';
import { cueAgentStore } from '../../hooks/useCueAgentJobs';
import { cueAgentApi, type CueTemplate } from '../../services/cueAgent';
import { useCueT, errorText, cueRoomJobPath } from './common';

const TEMPLATES: CueTemplate[] = ['do_task', 'draft_reply', 'summarize'];

export default function CueDelegateDialog({ taskId, onClose }: { taskId: number; onClose: () => void }) {
  const { t, ready } = useCueT();
  const biz = useCueAgentBusinessId();
  const nav = useChromeNav();
  const [tpl, setTpl] = useState<CueTemplate>('do_task');
  const textDraft = useDraftText(useDraftKey('cue-delegate-instruction', taskId, biz));
  const text = textDraft.text;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [doneJob, setDoneJob] = useState<number | null>(null);
  if (!ready || !biz) return null;
  const submit = async () => {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const job = await cueAgentApi.create(biz, { task_id: taskId, instruction_template: tpl, ...(text.trim() ? { instruction: text.trim() } : {}) });
      setDoneJob(Number(job.id)); cueAgentStore.refresh();
    } catch (e) { setErr(errorText(t, e)); }
    setBusy(false);
  };
  return (
    <StandardModal open onClose={() => !busy && onClose()} title={t('delegate.title')} size="sm"
      footer={doneJob ? (
        <>
          <ActionButton tone="secondary" size="md" onClick={onClose}>{t('common:button.close')}</ActionButton>
          <ActionButton tone="primary" size="md" data-testid="cue-delegate-open-room" onClick={() => { onClose(); nav(cueRoomJobPath(doneJob)); }}>{t('delegate.openRoom')}</ActionButton>
        </>
      ) : (
        <>
          <ActionButton tone="secondary" size="md" disabled={busy} onClick={onClose}>{t('common:button.cancel')}</ActionButton>
          <ActionButton tone="primary" size="md" loading={busy} disabled={busy} data-testid="cue-delegate-submit" onClick={submit}>{t('delegate.submit')}</ActionButton>
        </>
      )}>
      <div data-testid="cue-delegate-dialog">
        {doneJob ? (
          <Done role="status">{t('delegate.done')} — {t('room.waitTrigger')}</Done>
        ) : (
          <>
            <Label>{t('delegate.template')}</Label>
            <Opts role="radiogroup" aria-label={t('delegate.template')}>
              {TEMPLATES.map((k) => (
                <Opt key={k} $on={tpl === k}>
                  <input type="radio" name="cue-tpl" checked={tpl === k} onChange={() => setTpl(k)} />
                  {t(`delegate.tpl.${k}`)}
                </Opt>
              ))}
            </Opts>
            <Label htmlFor="cue-delegate-text">{t('delegate.instruction')}</Label>
            <Area id="cue-delegate-text" {...textDraft.bind} placeholder={t('delegate.instructionPlaceholder')} rows={3} maxLength={2000} />
            {err && <Err role="alert" data-testid="cue-delegate-error">{err}</Err>}
          </>
        )}
      </div>
    </StandardModal>
  );
}

const Label = styled.label`display: block; margin: 4px 0 6px; font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
const Opts = styled.div`display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px;`;
const Opt = styled.label<{ $on: boolean }>`
  display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 12px; border-radius: 8px; cursor: pointer; font-size: 0.875rem; color: #0F172A;
  border: 1px solid ${(p) => (p.$on ? '#14B8A6' : '#E2E8F0')}; background: ${(p) => (p.$on ? '#F0FDFA' : '#FFFFFF')};
  input { accent-color: #14B8A6; }
`;
const Area = styled.textarea`
  width: 100%; box-sizing: border-box; resize: vertical; border: 1px solid #CBD5E1; border-radius: 8px; padding: 8px 10px; font: inherit; font-size: 0.875rem;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.15); }
`;
const Err = styled.div`margin-top: 8px; font-size: 0.8125rem; color: #B91C1C;`;
const Done = styled.div`font-size: 0.875rem; color: #0F766E; line-height: 1.6;`;
