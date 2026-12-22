// 프로젝트 «순서 어긋남 n건» — 누르면 그 자리에서 목록과 푸는 단추 (docs/TASK_BATON_DESIGN.md §12-3)
//   없으면 그리지 않는다. 고객 화면에는 없다(서버도 404).
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { useAuth } from '../../../contexts/AuthContext';
import { onSocket } from '../../../services/socket';
import { fetchProjectSlips, type BatonSlip } from '../../../services/taskBaton';
import BatonSlipFix from './BatonSlipFix';

interface Props { projectId: number; onOpenTask: (id: number) => void }

const BatonSlipBand: React.FC<Props> = ({ projectId, onOpenTask }) => {
  const { t } = useTranslation('qtask');
  const { user } = useAuth();
  const isClient = user?.business_role === 'client';
  const [slips, setSlips] = useState<BatonSlip[]>([]);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    if (isClient) return;
    try { setSlips(await fetchProjectSlips(projectId)); }
    catch (e) { console.warn('[BatonSlipBand]', (e as Error).message); }   // 보조 정보 — 못 읽으면 지난 값을 둔다
  }, [projectId, isClient]);

  useEffect(() => {
    void load();
    let timer: number | null = null;
    const later = () => { if (timer) window.clearTimeout(timer); timer = window.setTimeout(() => void load(), 400); };
    const offs = ['task:new', 'task:updated', 'task:deleted'].map((ev) => onSocket(ev, later));
    window.addEventListener('baton:changed', later);
    window.addEventListener('socket:reconnected', later);
    return () => {
      offs.forEach((off) => off()); if (timer) window.clearTimeout(timer);
      window.removeEventListener('baton:changed', later); window.removeEventListener('socket:reconnected', later);
    };
  }, [load]);

  if (!slips.length) return null;
  return (
    <Wrap data-testid="baton-slip-band">
      <Head type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Count>{t('baton.band.count', { count: slips.length })}</Count>
        <Toggle>{open ? t('baton.band.close') : t('baton.band.open')}</Toggle>
      </Head>
      {open && slips.map((s) => <BatonSlipFix key={s.task.id} slip={s} onOpenTask={onOpenTask} />)}
    </Wrap>
  );
};

export default BatonSlipBand;

const Wrap = styled.div`margin-bottom: 12px;`;
const Head = styled.button`
  display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-height: 40px; padding: 0 12px;
  background: #FFFFFF; border: 1px solid #FECACA; border-radius: 8px; cursor: pointer; font-family: inherit; text-align: left;
  &:hover { background: #FEF2F2; }
`;
const Count = styled.span`font-size: 0.8125rem; font-weight: 700; color: #B91C1C;`;
const Toggle = styled.span`font-size: 0.75rem; font-weight: 600; color: #475569;`;
