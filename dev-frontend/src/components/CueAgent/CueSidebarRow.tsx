/**
 * F11 — 사이드바 «Cue 작업 중 · N건» 줄(MainLayout WorkBlock).
 * 진행 0 ∧ 내 확인 0 = 줄 없음. 크롬(MainLayout 아래)이라 react-router 훅 금지 — useChromeNav 만(feedback_global_chrome_two_modes).
 */
import { useState } from 'react';
import styled from 'styled-components';
import ConfirmDialog from '../Common/ConfirmDialog';
import { useChromeNav } from '../../hooks/useChromeNav';
import { useCueAgentBusinessId } from '../../hooks/useCueAgentEnabled';
import { useCueAgentJobs, cueAgentStore } from '../../hooks/useCueAgentJobs';
import { cueAgentApi } from '../../services/cueAgent';
import { useCueT, ago, CUE_ROOM_PATH } from './common';

export default function CueSidebarRow() {
  const { t, ready } = useCueT();
  const biz = useCueAgentBusinessId();
  const snap = useCueAgentJobs(biz);
  const nav = useChromeNav();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const st = snap.status;
  if (!ready || !biz || !st) return null;
  if (st.working === 0 && st.needs_me === 0) return null;
  const dev = st.device;
  const devLine = st.waiting_trigger > 0 && st.working === st.waiting_trigger
    ? t('room.waitTrigger')
    : `${dev && dev.label ? t('room.device', { label: dev.label }) : t('room.deviceUnknown')}${dev && dev.last_seen_at ? ` · ${t('room.lastSeen', { when: ago(t, dev.last_seen_at) })}` : ''}`;
  const stopAll = async () => {
    setBusy(true);
    try { await cueAgentApi.stopAll(biz); } catch { /* 줄이 그대로면 사용자가 다시 누른다 */ }
    setBusy(false); setAsk(false); cueAgentStore.refresh();
  };
  return (
    <Wrap data-testid="cue-sidebar-row">
      <Head>
        <Dot $on={st.working > 0} />
        <Label>{st.working > 0 ? t('sidebar.working', { count: st.working }) : t('sidebar.needsMe', { count: st.needs_me })}</Label>
        {st.working > 0 && st.needs_me > 0 && <Sub>{t('sidebar.needsMe', { count: st.needs_me })}</Sub>}
      </Head>
      <DevLine title={devLine}>{devLine}</DevLine>
      <Actions>
        <Btn type="button" data-testid="cue-sidebar-room" onClick={() => nav(CUE_ROOM_PATH)}>{t('sidebar.room')}</Btn>
        {st.working > 0 && <Btn type="button" data-testid="cue-sidebar-stop" onClick={() => setAsk(true)}>{t('sidebar.stop')}</Btn>}
      </Actions>
      <ConfirmDialog
        isOpen={ask}
        onClose={() => !busy && setAsk(false)}
        onConfirm={stopAll}
        title={t('sidebar.stopTitle')}
        message={t('sidebar.stopBody', { count: st.working })}
        confirmText={t('sidebar.stopConfirm')}
        variant="danger"
      />
    </Wrap>
  );
}

const Wrap = styled.div`
  display: flex; flex-direction: column; gap: 4px;
  margin: 6px 0 0; padding: 6px 0 0;
  border-top: 1px solid rgba(255, 255, 255, 0.12);
`;
const Head = styled.div`display: flex; align-items: center; gap: 6px; min-width: 0;`;
const Dot = styled.span<{ $on: boolean }>`
  width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0;
  background: ${(p) => (p.$on ? '#5EEAD4' : '#FCD34D')};
`;
const Label = styled.span`
  font-size: 0.6875rem; font-weight: 700; letter-spacing: 0.2px; color: rgba(255, 255, 255, 0.85);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
`;
const Sub = styled.span`
  margin-left: auto; font-size: 0.625rem; font-weight: 600; color: #FCD34D; white-space: nowrap;
`;
const DevLine = styled.div`
  font-size: 0.6875rem; color: rgba(255, 255, 255, 0.6);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
`;
const Actions = styled.div`display: flex; gap: 6px; margin-top: 2px;`;
const Btn = styled.button`
  flex: 1; min-width: 0; height: 32px; padding: 0 10px; border-radius: 6px;
  display: inline-flex; align-items: center; justify-content: center; white-space: nowrap;
  font-size: 0.6875rem; font-weight: 600; cursor: pointer; border: 1px solid transparent;
  background: rgba(255, 255, 255, 0.1); color: #FFFFFF;
  &:hover:not(:disabled) { background: rgba(255, 255, 255, 0.18); }
  &:focus-visible { outline: 2px solid rgba(94, 234, 212, 0.5); outline-offset: 1px; }
`;
