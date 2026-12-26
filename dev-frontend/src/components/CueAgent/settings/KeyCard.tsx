/**
 * 회사 API 키 — 넣기(확인 창 → 서버가 Anthropic 에 확인 → 암호화 저장)·지우기. 대표만.
 * ★ 키 글자는 화면 상태에만 있고 저장 뒤 바로 비운다. 초안 보관 장치를 쓰지 않는다 — 비밀번호와 같은 입력이다.
 */
import { useState } from 'react';
import styled from 'styled-components';
import ActionButton from '../../Common/ActionButton';
import ConfirmDialog from '../../Common/ConfirmDialog';
import { cueAgentAdminApi, type CueKeyState } from '../../../services/cueAgentAdmin';
import { useCueT, errorText } from '../common';
import { Err, Hint, WonInput, Label } from './shell';

export default function KeyCard({ biz, state, canEdit, onChanged }: { biz: number; state: CueKeyState; canEdit: boolean; onChanged: () => void | Promise<void> }) {
  const { t } = useCueT();
  const [text, setText] = useState('');
  const [ask, setAsk] = useState<'save' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const go = async (fn: () => Promise<unknown>) => {
    setAsk(null); setBusy(true); setErr(null);
    try { await fn(); setText(''); await onChanged(); } catch (e) { setErr(errorText(t, e)); }
    setBusy(false);
  };
  return (
    <div data-testid="cue-key-card">
      <Label as="div">{t('set.keyTitle')}</Label>
      <State $bad={state.status === 'invalid'} data-testid="cue-key-state">
        {state.status === 'ok' ? t('set.keyOk', { last4: state.last4 }) : state.status === 'invalid' ? t('set.keyInvalid', { last4: state.last4 }) : t('set.keyNone')}
      </State>
      {!canEdit ? <Hint>{t('set.keyOwner')}</Hint> : (
        <Line>
          <KeyInput type="password" autoComplete="off" spellCheck={false} aria-label={t('set.keyLabel')} placeholder={`${t('set.keyLabel')} (sk-ant-…)`} value={text} disabled={busy}
            data-testid="cue-key-input" onChange={(e) => setText(e.target.value.trim())} />
          <ActionButton tone="secondary" size="md" loading={busy} disabled={busy || !text} data-testid="cue-key-save" onClick={() => setAsk('save')}>{t('set.keySave')}</ActionButton>
          {state.status !== 'none' && <ActionButton tone="danger" size="md" disabled={busy} data-testid="cue-key-delete" onClick={() => setAsk('delete')}>{t('set.keyDelete')}</ActionButton>}
        </Line>
      )}
      {err && <Err role="alert">{err}</Err>}
      <ConfirmDialog isOpen={ask === 'save'} onClose={() => setAsk(null)} title={t('set.keyAskTitle')} message={t('set.keyTerms')} confirmText={t('set.keySave')}
        onConfirm={() => void go(() => cueAgentAdminApi.saveKey(biz, text))} />
      <ConfirmDialog isOpen={ask === 'delete'} onClose={() => setAsk(null)} title={t('set.keyDelTitle')} message={t('set.keyDelBody')} confirmText={t('set.keyDelete')} variant="danger"
        onConfirm={() => void go(() => cueAgentAdminApi.deleteKey(biz))} />
    </div>
  );
}
const State = styled.div<{ $bad: boolean }>`margin: 4px 0 8px; font-size: 0.8125rem; color: ${(p) => (p.$bad ? '#B91C1C' : '#475569')};`;
const Line = styled.div`display: flex; gap: 8px; flex-wrap: wrap; align-items: center;`;
const KeyInput = styled(WonInput)`flex: 1 1 240px; width: auto; min-width: 0; padding-right: 12px;`;
