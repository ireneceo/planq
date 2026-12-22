// 앞 업무를 끝낸 직후 한 줄 — «다음 차례: ○○○ 님 «업무»에 알렸어요» (docs/TASK_BATON_DESIGN.md §12-1, 2026-12-22)
//   완료하는 길이 여럿이라 서버가 실제로 알린 때 끝낸 사람에게만 신호(task:baton_handoff)를 보낸다. 크롬 자리 — react-router 훅을 쓰지 않는다.
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { onSocket } from '../../../services/socket';
import { SyncBar } from '../../Common/syncBarShell';

interface Handoff { task_id: number | null; title: string | null; assignee_name: string | null; is_self: boolean; told: boolean }
const SHOW_MS = 7000;

const BatonHandoffBar: React.FC = () => {
  const { t } = useTranslation('qtask');
  const [items, setItems] = useState<Handoff[]>([]);
  useEffect(() => {
    let timer: number | null = null;
    const off = onSocket<Handoff>('task:baton_handoff', (h) => {
      if (!h) return;
      setItems((v) => [...v, h].slice(-3));   // 한 업무 뒤에 다음이 여럿이면 줄을 쌓는다
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => setItems([]), SHOW_MS);
    });
    return () => { off(); if (timer) window.clearTimeout(timer); };
  }, []);
  if (!items.length) return null;
  const line = (h: Handoff) => {
    if (h.is_self) return t(h.title ? 'baton.handoff.self' : 'baton.handoff.selfNoTitle', { title: h.title });
    const who = h.assignee_name || t('baton.handoff.someone');
    return t(`baton.handoff.${h.told ? 'told' : 'notTold'}${h.title ? '' : 'NoTitle'}`, { who, title: h.title });
  };
  return (
    <Bar role="status" data-testid="baton-handoff">
      <Lines>{items.map((h, i) => <div key={`${h.task_id}-${i}`}>{line(h)}</div>)}</Lines>
      <Close type="button" aria-label={t('baton.handoff.close') as string} onClick={() => setItems([])}>×</Close>
    </Bar>
  );
};

export default BatonHandoffBar;

/* 이름이 길어도 «알렸어요» 가 잘리지 않게 줄을 바꾼다 */
const Bar = styled(SyncBar)`width: max-content;`;
const Lines = styled.div`min-width: 0; display: flex; flex-direction: column; gap: 4px; line-height: 1.45; overflow-wrap: anywhere;`;
const Close = styled.button`
  flex-shrink: 0; width: 32px; height: 32px; border: none; border-radius: 6px; background: transparent; color: #CBD5E1; font-size: 1rem; cursor: pointer;
  &:hover { background: #1E293B; color: #FFFFFF; }
`;
