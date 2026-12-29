// 순서 어긋남 한 건 — 까닭 한 줄 + 푸는 단추 (docs/TASK_BATON_DESIGN.md §12-3, 2026-12-22)
//   까닭·누를 수 있는 단추·제안 날짜는 서버가 정한다(services/taskBaton/fix). 업무 상세와 프로젝트 모아 보기가 같이 쓴다.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import ActionButton from '../../Common/ActionButton';
import SingleDateField from '../../Common/SingleDateField';
import { formatDay } from '../../../utils/dateFormat';
import { getStatusLabel } from '../../../utils/taskLabel';
import { fixSlip, signalBatonChanged, type BatonFix, type BatonSlip } from '../../../services/taskBaton';

interface Props {
  slip: BatonSlip;
  onOpenTask: (id: number) => void;
  /** 업무 상세 안 — 이 업무 이름을 또 쓰지 않는다 */
  inTask?: boolean;
}

const KNOWN = ['start_must_be_future', 'already_nudged', 'already_done', 'not_in_progress', 'not_delivered', 'no_assignee'];

const BatonSlipFix: React.FC<Props> = ({ slip, onOpenTask, inTask }) => {
  const { t } = useTranslation('qtask');
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [date, setDate] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [nudged, setNudged] = useState<number[]>([]);
  const status = (s?: string) => (s ? getStatusLabel({ status: s }, 'observer', '', (k, f) => t(k, f || k) as string) : '');

  const run = async (body: BatonFix) => {
    if (busy) return;
    setBusy(true); setMsg(null);
    try {
      const r = await fixSlip(slip.task.id, body);
      if (body.action === 'nudge') {
        setNudged((v) => [...v, body.prev_task_id]);
        setMsg({ ok: true, text: r.sent_to ? t('baton.fix.nudged', { who: r.sent_to }) : t('baton.fix.nudgedNoWho') });
      } else { setPicking(false); signalBatonChanged(); }
    } catch (e) {
      const code = (e as { code?: string }).code || '';
      setMsg({ ok: false, text: /^forbidden|^menu_forbidden|baton_forbidden/.test(code) ? t('baton.fix.error.forbidden')
        : KNOWN.includes(code) ? t(`baton.fix.error.${code}`) : t('baton.error.failed') });
      if (['already_done', 'not_in_progress'].includes(code)) signalBatonChanged();
    } finally { setBusy(false); }
  };

  const reason = slip.reason === 'start_passed'
    ? t(slip.task.start_date ? 'baton.reason.start_passed' : 'baton.reason.due_passed', { date: formatDay(slip.task.start_date || slip.task.due_date || '') })
    : t(`baton.reason.${slip.reason}`);
  // 완료를 안 누른 것이 까닭이면 «완료 부탁» 이 첫 단추, 아니면 보조
  const nudgeTone = slip.reason === 'prev_not_closed' ? 'primary' : 'secondary';

  return (
    <Card data-testid={`baton-slip-${slip.task.id}`} data-reason={slip.reason}>
      {!inTask && (
        <TitleBtn type="button" onClick={() => onOpenTask(slip.task.id)}>
          <b>{slip.task.title}</b><small>{[slip.task.assignee?.name, status(slip.task.status)].filter(Boolean).join(' · ')}</small>
        </TitleBtn>
      )}
      <Reason data-testid="baton-slip-reason">{reason}</Reason>
      {slip.blockers.length > 0 && (
        <Blockers>
          {slip.blockers.map((b, i) => {
            const act = b.is_mine && b.id
              ? <ActionButton tone={nudgeTone} size="xs" onClick={() => onOpenTask(b.id!)}>{t('baton.fix.openMine')}</ActionButton>
              : b.can_nudge && b.id ? (
                b.nudged_at || nudged.includes(b.id)
                  ? <Sent>{t('baton.fix.sent')}</Sent>
                  : <ActionButton tone={nudgeTone} size="xs" disabled={busy} data-testid="baton-fix-nudge" onClick={() => void run({ action: 'nudge', prev_task_id: b.id! })}>{t('baton.fix.nudge')}</ActionButton>
              ) : null;
            const who = [b.assignee?.name, status(b.status)].filter(Boolean).join(' · ');
            return (
              <Blocker key={b.id ?? `h${i}`} data-testid="baton-slip-blocker">
                <Side data-testid="baton-slip-side">{t('baton.flow.prev')}</Side>
                <BlockerBody>
                  {b.hidden || !b.id
                    ? <span data-testid="baton-slip-title">{t('baton.flow.hidden')}</span>
                    : <Link type="button" data-testid="baton-slip-title" onClick={() => onOpenTask(b.id!)}>{b.title}</Link>}
                  {!b.hidden && (who || b.due_date) && (
                    <Meta data-testid="baton-slip-meta">
                      {who}{who && b.due_date ? ' · ' : ''}{b.due_date && <NoBreak>{t('popout.due', { date: formatDay(b.due_date) })}</NoBreak>}
                    </Meta>
                  )}
                </BlockerBody>
                {act && <Act>{act}</Act>}
              </Blocker>
            );
          })}
        </Blockers>
      )}
      {(slip.can_revert || slip.can_postpone) && (
        <Row>
          {slip.can_revert && (
            <ActionButton size="xs" disabled={busy} data-testid="baton-fix-revert" onClick={() => void run({ action: 'revert' })}>{t('baton.fix.revert')}</ActionButton>
          )}
          {slip.can_postpone && !picking && (
            <ActionButton size="xs" disabled={busy} data-testid="baton-fix-postpone" onClick={() => { setDate(slip.suggest_start || ''); setPicking(true); setMsg(null); }}>{t('baton.fix.postpone')}</ActionButton>
          )}
          {slip.can_postpone && picking && (
            <>
              <PickLabel>{t('baton.fix.newStart')}</PickLabel>
              <SingleDateField value={date} onChange={setDate} />
              <ActionButton size="xs" disabled={busy || !date} data-testid="baton-fix-postpone-ok" onClick={() => void run({ action: 'postpone', start_date: date })}>{t('baton.fix.postponeOk')}</ActionButton>
              <ActionButton size="xs" tone="secondary" disabled={busy} onClick={() => setPicking(false)}>{t('baton.picker.cancel')}</ActionButton>
              <PickHint>{t(slip.task.start_date && slip.task.due_date ? 'baton.fix.postponeHint' : 'baton.fix.postponeHintSingle')}</PickHint>
            </>
          )}
        </Row>
      )}
      {msg && <Msg $ok={msg.ok} role={msg.ok ? 'status' : 'alert'}>{msg.text}</Msg>}
    </Card>
  );
};

export default BatonSlipFix;

const Card = styled.div`
  margin-top: 8px; padding: 10px 7px; display: flex; flex-direction: column; gap: 8px;
  background: #FEF2F2; border: 1px solid #FECACA; border-radius: 8px;
`;
const Reason = styled.div`font-size: 0.8125rem; font-weight: 600; color: #B91C1C; line-height: 1.4;`;
const TitleBtn = styled.button`
  display: flex; flex-wrap: wrap; align-items: baseline; align-content: center; gap: 2px 8px; min-width: 0; min-height: 32px; padding: 0; border: none; background: transparent; text-align: left;
  font-family: inherit; cursor: pointer;
  b { font-size: 0.8125rem; font-weight: 700; color: #0F172A; overflow-wrap: anywhere; }
  small { font-size: 0.71875rem; color: #64748B; }
  &:hover b { color: #0F766E; }
`;
/* 위 목록(TaskFlowLine 의 nodeInner)과 같은 칸 — «앞» 28px · 이름 + 그 아래 담당·상태 · 단추.
   접힘 기준은 이 묶음의 폭 — Card 에 걸면 안의 날짜 고르기 기준점이 바뀔 수 있다 */
const Blockers = styled.div`display: flex; flex-direction: column; gap: 8px; container: batonslip / inline-size;`;
const Blocker = styled.div`
  display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; column-gap: 8px; align-items: baseline; min-width: 0;
  @container batonslip (max-width: 419px) { grid-template-columns: 28px minmax(0, 1fr); row-gap: 6px; }
`;
const Side = styled.span`font-size: 0.6875rem; font-weight: 600; white-space: nowrap; color: #64748B;`;
const BlockerBody = styled.div`
  display: flex; flex-direction: column; align-items: flex-start; gap: 2px; min-width: 0;
  font-size: 0.8125rem; color: #475569; line-height: 1.4; word-break: keep-all; overflow-wrap: anywhere;
`;
const Link = styled.button`
  display: block; max-width: 100%; padding: 0; border: none; background: transparent; font: inherit; font-weight: 600; color: #0F172A; cursor: pointer; text-align: left;
  word-break: inherit; overflow-wrap: inherit;
  &:hover { color: #0F766E; text-decoration: underline; }
`;
const Meta = styled.span`font-size: 0.75rem; color: #64748B;`;
const NoBreak = styled.span`white-space: nowrap;`;
const Act = styled.div`
  align-self: center;
  @container batonslip (max-width: 419px) { grid-column: 2; justify-self: start; }
`;
const Row = styled.div`display: flex; flex-wrap: wrap; align-items: center; gap: 6px;`;
const PickLabel = styled.span`font-size: 0.75rem; color: #475569;`;
const PickHint = styled.span`flex-basis: 100%; font-size: 0.6875rem; color: #64748B;`;
const Sent = styled.span`font-size: 0.75rem; font-weight: 600; color: #166534;`;
const Msg = styled.div<{ $ok: boolean }>`font-size: 0.75rem; color: ${(p) => (p.$ok ? '#166534' : '#B91C1C')};`;
