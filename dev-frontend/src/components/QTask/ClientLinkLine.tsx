// 고객에게 링크 보내기 — 보낼 문장을 통째로 복사한다 (docs/FIRST_DAY_DESIGN.md · 문구 Irene 확정). 업무 상세와 첫날 완료 화면이 같이 쓴다.
//   메일·문자를 보내지 않는다. 사람이 복사해서 쓰던 곳에 붙인다. 방 고르기·발급은 서버 services/guestClientLink 한 곳.
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import { copyText } from '../../utils/shareLink';
import ActionButton from '../Common/ActionButton';

interface Made { url: string; client_name: string; room_title: string; room_created: boolean }

const ClientLinkLine: React.FC<{ businessId: number; clientId: number }> = ({ businessId, clientId }) => {
  const { t } = useTranslation('qtask');
  const [made, setMade] = useState<Made | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState<'text' | 'url' | null>(null);

  const make = async () => {
    if (busy) return;
    setBusy(true); setErr('');
    try {
      const r = await apiFetch(`/api/conversations/${businessId}/client-link/${clientId}`, { method: 'POST' });
      const j = await r.json().catch(() => null);
      if (r.ok && j?.success && j.data?.url) setMade(j.data);
      else setErr(t(j?.message === 'guest_links_disabled' ? 'clientLink.off' : 'clientLink.failed') as string);
    } catch { setErr(t('clientLink.failed') as string); } finally { setBusy(false); }
  };
  const text = made ? t('clientLink.message', { name: made.client_name, link: made.url, interpolation: { escapeValue: false } }) as string : '';
  const copy = async (what: 'text' | 'url') => {
    if (!made) return;
    setErr('');
    if (await copyText(what === 'text' ? text : made.url)) { setCopied(what); window.setTimeout(() => setCopied(null), 2000); } else setErr(t('clientLink.copyFailed') as string);
  };

  if (!made) {
    return (
      <Wrap>
        <Opener type="button" onClick={() => { void make(); }} disabled={busy} data-testid="client-link-open">{t('clientLink.open')}</Opener>
        {err && <Err role="alert">{err}</Err>}
      </Wrap>
    );
  }
  return (
    <Box data-testid="client-link-box">
      <Text data-testid="client-link-text">{text}</Text>
      <Note>{t(made.room_created ? 'clientLink.roomNew' : 'clientLink.room', { room: made.room_title, interpolation: { escapeValue: false } })}</Note>
      {err && <Err role="alert">{err}</Err>}
      <Btns>
        <ActionButton tone="primary" size="sm" onClick={() => { void copy('text'); }} data-testid="client-link-copy">{t(copied === 'text' ? 'clientLink.copied' : 'clientLink.copy')}</ActionButton>
        <ActionButton tone="secondary" size="sm" onClick={() => { void copy('url'); }} data-testid="client-link-copy-url">{t(copied === 'url' ? 'clientLink.copied' : 'clientLink.copyUrl')}</ActionButton>
      </Btns>
    </Box>
  );
};
export default ClientLinkLine;

const Wrap = styled.div`display: flex; flex-direction: column; align-items: flex-start; gap: 2px;`;
const Opener = styled.button`
  background: none; border: none; padding: 0; min-height: 36px; cursor: pointer; font-size: 0.8125rem; font-weight: 600; color: #0F766E;
  &:hover:not(:disabled) { text-decoration: underline; } &:disabled { opacity: 0.5; cursor: default; }
`;
const Box = styled.div`
  display: flex; flex-direction: column; gap: 8px; margin-top: 8px; padding: 12px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; min-width: 0;
`;
const Text = styled.div`font-size: 0.8125rem; line-height: 1.6; color: #0F172A; overflow-wrap: anywhere; user-select: text;`;
const Note = styled.div`font-size: 0.75rem; line-height: 1.5; color: #64748B; overflow-wrap: anywhere;`;
const Err = styled.div`font-size: 0.75rem; color: #DC2626;`;
const Btns = styled.div`display: flex; flex-wrap: wrap; gap: 8px;`;
