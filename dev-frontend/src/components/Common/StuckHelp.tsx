// «여기서 막히셨나요?» — 화면마다 같은 한 벌 (docs/FIRST_DAY_DESIGN.md §7). 문구는 Irene 확정 원본.
//   누르면 그 자리에서 한 줄 칸이 펴진다(창을 띄우지 않는다). 보내면 어느 화면인지와 한 줄이 PlanQ 팀에 간다.
//   ★ 앱(iOS·Android)에는 «같이 해 주세요» 를 보이지 않는다 — 앱은 로그인 전용이라 밖의 신청 화면으로 보내지 않는다.
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { isNativeApp } from '../../services/native';
import { sendStuckLine, stashStartCallPrefill, type OnboardingScreen } from '../../services/onboardingEvents';
import { inFirstDayWorkspace } from '../../utils/firstGate';
import { isEnterAction } from '../../utils/imeKey';

const StuckHelp: React.FC<{ screen: OnboardingScreen; businessId?: number | null; firstDayOnly?: boolean }> = ({ screen, businessId, firstDayOnly }) => {
  const { t, i18n } = useTranslation('common');
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [line, setLine] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const send = async (): Promise<boolean> => {
    const v = line.trim();
    if (!v) { setNote({ ok: false, text: t('stuck.empty') as string }); return false; }
    setBusy(true); setNote(null);
    const r = await sendStuckLine(screen, v, businessId);
    setBusy(false);
    if (r === 'ok') { setLine(''); setNote({ ok: true, text: t('stuck.sent') as string }); return true; }
    setNote({ ok: false, text: t(r === 'rate' ? 'stuck.rate' : 'stuck.failed') as string });
    return false;
  };
  // 한 줄을 적었으면 먼저 남기고 간다. 못 남겨도 신청은 막지 않는다(그 한 줄은 신청 칸에 그대로 실린다).
  const together = async () => {
    const focus = line.trim();
    const w = (user?.workspaces || []).find((x) => Number(x.business_id) === Number(businessId));
    stashStartCallPrefill({ name: user?.name || '', email: user?.email || '', company: w?.brand_name || '', focus });
    if (focus) { setBusy(true); await sendStuckLine(screen, focus, businessId); }
    window.location.assign(i18n.language?.startsWith('en') ? '/en/start-call' : '/start-call');
  };

  // 앱 안 화면(대시보드·업무) — 이미 쓰는 워크스페이스에는 띄우지 않는다(설계 §7)
  if (firstDayOnly && !inFirstDayWorkspace(user)) return null;
  if (!open) {
    return <Opener type="button" onClick={() => setOpen(true)} data-testid="stuck-open">{t('stuck.open')}</Opener>;
  }
  return (
    <Box data-testid="stuck-box">
      <Ask htmlFor={`stuck-line-${screen}`}>{t('stuck.ask')}</Ask>
      {/* draft-exempt: 한 줄 보내기 칸 — 바로 보내는 짧은 글 */}
      <Input id={`stuck-line-${screen}`} value={line} maxLength={200} autoFocus autoComplete="off"
        onChange={(e) => { setLine(e.target.value); setNote(null); }}
        onKeyDown={(e) => { if (isEnterAction(e)) { e.preventDefault(); if (!busy) void send(); } }}
        data-testid="stuck-line" />
      <Row>
        <Send type="button" disabled={busy} onClick={() => { void send(); }} data-testid="stuck-send">{t('stuck.send')}</Send>
        {!isNativeApp() && (
          <Together type="button" disabled={busy} onClick={() => { void together(); }} data-testid="stuck-together">{t('stuck.together')}</Together>
        )}
      </Row>
      {note && <Note role="status" $ok={note.ok} data-testid="stuck-note">{note.text}</Note>}
    </Box>
  );
};

export default StuckHelp;

const Opener = styled.button`
  display: block; margin: 0 auto; align-self: center; background: none; border: none; cursor: pointer; padding: 0 12px; min-height: 44px;
  font-size: 0.8125rem; font-weight: 600; color: #475569; text-decoration: underline; text-underline-offset: 3px;
  &:hover { color: #0F766E; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; border-radius: 6px; }
`;
const Box = styled.div`
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 14px; padding: 16px 18px;
  display: flex; flex-direction: column; gap: 10px;
`;
const Ask = styled.label`font-size: 0.875rem; font-weight: 600; color: #0F172A;`;
const Input = styled.input`
  width: 100%; box-sizing: border-box; padding: 11px 13px; font-size: 0.875rem; min-height: 44px;
  border: 1px solid #CBD5E1; border-radius: 8px; color: #0F172A; outline: none;
  &:focus { border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.18); }
`;
const Row = styled.div`display: flex; gap: 8px; flex-wrap: wrap;`;
const Send = styled.button`
  padding: 0 16px; min-height: 44px; font-size: 0.8125rem; font-weight: 700; color: #FFFFFF;
  background: #0D9488; border: none; border-radius: 8px; cursor: pointer;
  &:hover:not(:disabled) { background: #0F766E; } &:disabled { background: #CBD5E1; cursor: not-allowed; }
`;
const Together = styled.button`
  padding: 0 14px; min-height: 44px; font-size: 0.8125rem; font-weight: 600; color: #334155;
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px; cursor: pointer;
  &:hover:not(:disabled) { background: #F8FAFC; } &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
const Note = styled.div<{ $ok: boolean }>`font-size: 0.8125rem; line-height: 1.5; color: ${(p) => (p.$ok ? '#0F766E' : '#DC2626')};`;
