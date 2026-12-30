// 이메일만 적어 할 일 맡기기 — 업무 상세와 첫날 완료 화면이 같이 쓴다 (docs/FIRST_DAY_DESIGN.md §4)
//   새 주소면 초대 메일이 나간다 → 보내기 전에 받는 주소·워크스페이스·할 일·늘어나는 멤버 수를 보이고 확인받는다(외부 발송 규칙).
//   이미 멤버이거나 이미 초대된 주소면 메일이 안 나가므로 묻지 않고 바로 맡긴다. 판정은 서버(dry_run) 한 곳.
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import ConfirmDialog from '../Common/ConfirmDialog';
import ActionButton from '../Common/ActionButton';
import { isEnterAction } from '../../utils/imeKey';

export type DelegateResult = { result: 'assigned' | 'waiting'; email: string };
interface Props {
  tasks: { id: number; title: string }[];
  workspaceName: string;
  onDone: (r: DelegateResult) => void;
  autoFocus?: boolean;
}
const ERRORS: Record<string, string> = {
  invalid_email: 'invalid', invite_owner_only: 'ownerOnly', invite_expired: 'expired', task_closed: 'closed', too_many_tasks: 'tooMany',
};

const DelegateByEmail: React.FC<Props> = ({ tasks, workspaceName, onDone, autoFocus }) => {
  const { t } = useTranslation('qtask');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState<{ email: string; members: number } | null>(null);

  const call = async (dryRun: boolean) => {
    const r = await apiFetch(`/api/tasks/${tasks[0].id}/delegate`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), task_ids: tasks.slice(1).map((x) => x.id), dry_run: dryRun }),
    });
    const j = await r.json().catch(() => null);
    if (r.ok && j?.success) return j.data as { result: string; email?: string; members?: number };
    const key = r.status === 422 ? 'quota' : r.status === 429 ? 'rate' : ERRORS[j?.message] || 'failed';
    setErr(t(`delegate.err.${key}`) as string);
    return null;
  };
  const run = async (step: 'check' | 'send') => {
    if (busy || !tasks.length) return;
    setAsk(null); setErr('');
    if (!email.trim()) { setErr(t('delegate.err.invalid') as string); return; }
    setBusy(true);
    try {
      if (step === 'check') {
        const p = await call(true);
        if (!p) return;
        if (p.result === 'new') { setAsk({ email: p.email || email.trim(), members: p.members || 1 }); return; }
      }
      const d = await call(false);
      if (d) { onDone({ result: d.result === 'assigned' ? 'assigned' : 'waiting', email: d.email || email.trim() }); setEmail(''); }
    } catch { setErr(t('delegate.err.failed') as string); } finally { setBusy(false); }
  };

  const id = `delegate-${tasks[0]?.id}`;
  return (
    <Box data-testid="delegate-box">
      <Label htmlFor={id}>{t('delegate.ask')}</Label>
      <Line>
        {/* draft-exempt: 이메일 한 줄 — 바로 보내는 칸 */}
        <Input id={id} type="email" inputMode="email" autoComplete="off" maxLength={200} value={email} autoFocus={autoFocus} placeholder={t('delegate.placeholder') as string}
          onChange={(e) => { setEmail(e.target.value); setErr(''); }}
          onKeyDown={(e) => { if (isEnterAction(e)) { e.preventDefault(); void run('check'); } }} data-testid="delegate-email" />
        <ActionButton tone="primary" size="md" loading={busy} onClick={() => { void run('check'); }} data-testid="delegate-go">{t('delegate.go')}</ActionButton>
      </Line>
      {err && <Err role="alert" data-testid="delegate-error">{err}</Err>}
      <ConfirmDialog isOpen={!!ask} onClose={() => setAsk(null)} onConfirm={() => { void run('send'); }}
        title={t('delegate.confirmTitle') as string} confirmText={t('delegate.confirmSend') as string}
        message={ask ? t('delegate.confirmBody', {
          email: ask.email, workspace: workspaceName, members: ask.members,
          task: tasks.length > 1 ? t('delegate.taskMore', { title: tasks[0].title, n: tasks.length - 1 }) : tasks[0].title,
          interpolation: { escapeValue: false },
        }) as string : ''} />
    </Box>
  );
};
export default DelegateByEmail;

const Box = styled.div`display: flex; flex-direction: column; gap: 8px; min-width: 0;`;
const Label = styled.label`font-size: 0.875rem; font-weight: 600; color: #0F172A; line-height: 1.5;`;
const Line = styled.div`display: flex; gap: 8px; align-items: center; flex-wrap: wrap;`;
const Input = styled.input`
  flex: 1 1 180px; min-width: 0; min-height: 40px; box-sizing: border-box; padding: 0 12px; font-size: 0.875rem;
  border: 1px solid #CBD5E1; border-radius: 8px; color: #0F172A; background: #FFFFFF; outline: none;
  &:focus { border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.18); }
`;
const Err = styled.div`font-size: 0.8125rem; color: #DC2626; line-height: 1.5;`;
