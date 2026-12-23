// Drive «새 창에서 고르기» 를 기다리는 동안의 자리 — 안내 · 숫자 입력(돌아오지 못한 기기) · 그만두기.
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { isEnterAction } from '../../utils/imeKey';
import ActionButton from './ActionButton';
import type { DrivePickPhase } from '../../hooks/useDrivePickWindow';

interface Props { phase: DrivePickPhase; onCode: (code: string) => Promise<string | null>; onCancel: () => void }

const DrivePickWaiting: React.FC<Props> = ({ phase, onCode, onCancel }) => {
  const { t } = useTranslation('common');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState(false);
  if (phase === 'idle') return null;
  const send = async () => {
    if (busy || code.length !== 6) return;
    setBusy(true); setBad(false);
    try { if (await onCode(code)) { setBad(true); setCode(''); } } catch { setBad(true); } finally { setBusy(false); }
  };
  return (
    <Box data-testid="drive-pick-waiting" role="status">
      <Text>{phase === 'code' ? t('attach.drive.pickCode') as string : t('attach.drive.pickWaiting') as string}</Text>
      {phase === 'code' && (
        <CodeInput value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="000000"
          aria-label={t('attach.drive.pickCodeLabel') as string} data-testid="drive-pick-code"
          onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          onKeyDown={e => { if (isEnterAction(e)) { e.preventDefault(); void send(); } }} />
      )}
      {bad && <Bad>{t('attach.drive.pickCodeBad') as string}</Bad>}
      <Btns>
        <ActionButton tone="secondary" size="sm" onClick={onCancel}>{t('attach.drive.pickCancel') as string}</ActionButton>
        {phase === 'code' && (
          <ActionButton tone="primary" size="sm" disabled={busy || code.length !== 6} onClick={() => { void send(); }}>
            {t('attach.drive.pickCodeSubmit') as string}
          </ActionButton>
        )}
      </Btns>
    </Box>
  );
};

const Box = styled.div`margin-bottom:8px;padding:10px;border:1px solid #CBD5E1;border-radius:8px;background:#fff;`;
const Text = styled.p`margin:0 0 8px;font-size:0.8125rem;line-height:1.5;color:#334155;`;
const Bad = styled.p`margin:0 0 8px;font-size:0.75rem;color:#B91C1C;`;
const CodeInput = styled.input`
  width:100%;box-sizing:border-box;margin-bottom:8px;padding:8px 10px;border:1px solid #CBD5E1;border-radius:8px;
  font-size:1.125rem;letter-spacing:4px;text-align:center;color:#0F172A;
  &:focus{outline:none;border-color:#14B8A6;}
`;
const Btns = styled.div`display:flex;justify-content:flex-end;gap:8px;`;
export default DrivePickWaiting;
