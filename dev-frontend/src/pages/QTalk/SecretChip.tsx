// 채팅 메시지 안 «🔒 비밀값 · 눌러서 보기» 조각 (2026-12-17 · docs/CHAT_SECRET_MESSAGE_DESIGN.md · Fable DESIGN-FIX)
//
// 누르면 서버가 그때 풀어 준다(볼 때마다 기록). 연 값은 이 컴포넌트 state 에만 — 30초 뒤·탭 숨김·방 이동(언마운트) 때 버린다(FIX 10).
// 보낸 사람·대표·관리자: ⋯ «열람 기록»(직원만) · «값 지우기».
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../../components/Common/StandardModal';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { revealSecret, fetchSecretViews, eraseSecret, type SecretView } from '../../services/qtalk';

const HIDE_AFTER_MS = 30_000;

interface Props {
  businessId: number;
  conversationId: number;
  messageId: number;
  state: 'active' | 'erased';
  /** 보낸 사람 본인 */
  mine: boolean;
  /** 직원(대표·관리자·멤버) */
  staff: boolean;
  /** 대표·관리자 */
  admin: boolean;
  /** 어두운 거품(내 글) 위인가 */
  onDark?: boolean;
}

const SecretChip: React.FC<Props> = ({ businessId, conversationId, messageId, state, mine, staff, admin, onDark }) => {
  const { t } = useTranslation('qtalk');
  const { formatDateTime } = useTimeFormat();
  const [value, setValue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [viewsOpen, setViewsOpen] = useState(false);
  const [views, setViews] = useState<SecretView[] | null>(null);
  const [eraseAsk, setEraseAsk] = useState(false);
  const timer = useRef<number | null>(null);

  const hide = useCallback(() => {
    if (timer.current) { window.clearTimeout(timer.current); timer.current = null; }
    setValue(null); setCopied(false);
  }, []);

  // 탭을 숨기면·언마운트(방 이동)하면 버린다
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'hidden') hide(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); hide(); };
  }, [hide]);
  // 다른 기기·사람이 값을 지웠으면 연 값도 버린다
  useEffect(() => { if (state === 'erased') hide(); }, [state, hide]);

  const reveal = async () => {
    if (busy) return;
    if (value !== null) { hide(); return; }
    setBusy(true); setErr(null);
    try {
      const v = await revealSecret(businessId, conversationId, messageId);
      setValue(v);
      timer.current = window.setTimeout(hide, HIDE_AFTER_MS);
    } catch (e) {
      const code = (e as Error).message;
      setErr(code === 'secret_erased' ? t('secret.erased', '비밀값이 지워졌어요') as string : t('secret.err.revealFailed', '열지 못했어요') as string);
    } finally { setBusy(false); }
  };

  const copy = async () => {
    if (value === null) return;
    try { await navigator.clipboard.writeText(value); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { /* 복사 막힘 — 값은 보이므로 손으로 */ }
  };

  const openViews = async () => {
    setViewsOpen(true); setViews(null);
    try { setViews(await fetchSecretViews(businessId, conversationId, messageId)); } catch { setViews([]); }
  };

  const doErase = async () => {
    setEraseAsk(false);
    try { await eraseSecret(businessId, conversationId, messageId); hide(); } catch { setErr(t('secret.err.eraseFailed', '지우지 못했어요') as string); }
  };

  const canErase = state === 'active' && (mine || admin);
  const canViews = staff && (mine || admin);

  if (state === 'erased') {
    return (
      <Wrap>
        <Chip as="span" $dark={!!onDark} $muted data-testid={`secret-chip-${messageId}`}>🔒 {t('secret.erased', '비밀값이 지워졌어요')}</Chip>
        {canViews && <Link type="button" $dark={!!onDark} onClick={() => void openViews()}>{t('secret.views', '열람 기록')}</Link>}
        {viewsModal()}
      </Wrap>
    );
  }

  function viewsModal() {
    return (
      <StandardModal open={viewsOpen} onClose={() => setViewsOpen(false)} title={t('secret.viewsTitle', '비밀값 열람 기록')} size="sm">
        {views === null && <Muted aria-busy="true">…</Muted>}
        {views !== null && views.length === 0 && <Muted>{t('secret.viewsEmpty', '아직 아무도 열어 보지 않았어요')}</Muted>}
        {views !== null && views.length > 0 && (
          <ViewList data-testid="secret-views">
            {views.map((v, i) => (
              <li key={`${v.user_id}-${i}`}><b>{v.name || '—'}</b><span>{formatDateTime(v.viewed_at)}</span></li>
            ))}
          </ViewList>
        )}
      </StandardModal>
    );
  }

  return (
    <Wrap>
      <Chip type="button" $dark={!!onDark} onClick={() => void reveal()} aria-pressed={value !== null} disabled={busy}
        data-testid={`secret-chip-${messageId}`} title={t('secret.chipTitle', '누르면 보이고, 열어 본 기록이 남아요') as string}>
        🔒 {value === null ? t('secret.chip', '비밀값 · 눌러서 보기') : t('secret.hide', '가리기')}
      </Chip>
      {value !== null && (
        <Revealed $dark={!!onDark}>
          <Code data-testid={`secret-value-${messageId}`}>{value}</Code>
          <Link type="button" $dark={!!onDark} onClick={() => void copy()}>{copied ? t('secret.copied', '복사됨') : t('secret.copy', '복사')}</Link>
        </Revealed>
      )}
      {(canViews || canErase) && (
        <Tools>
          {canViews && <Link type="button" $dark={!!onDark} onClick={() => void openViews()} data-testid={`secret-views-${messageId}`}>{t('secret.views', '열람 기록')}</Link>}
          {canErase && <Link type="button" $dark={!!onDark} onClick={() => setEraseAsk(true)} data-testid={`secret-erase-${messageId}`}>{t('secret.erase', '값 지우기')}</Link>}
        </Tools>
      )}
      {err && <ErrLine role="alert" $dark={!!onDark}>{err}</ErrLine>}
      {viewsModal()}
      <ConfirmDialog isOpen={eraseAsk} onClose={() => setEraseAsk(false)} onConfirm={() => void doErase()} variant="danger"
        title={t('secret.eraseTitle', '비밀값을 지울까요?')}
        message={t('secret.eraseMessage', '지우면 아무도 다시 열 수 없어요. 메시지에는 «비밀값이 지워졌어요» 로 남습니다.')}
        confirmText={t('secret.erase', '값 지우기')} cancelText={t('secret.cancel', '취소')} />
    </Wrap>
  );
};
export default SecretChip;

const Wrap = styled.div`display: flex; flex-direction: column; align-items: flex-start; gap: 6px; margin-top: 6px; max-width: 100%;`;
const Chip = styled.button<{ $dark: boolean; $muted?: boolean }>`
  display: inline-flex; align-items: center; gap: 4px; min-height: 32px; padding: 0 12px; box-sizing: border-box;
  border-radius: 999px; font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  border: 1px solid ${(p) => (p.$dark ? 'rgba(255,255,255,0.5)' : '#CBD5E1')};
  background: ${(p) => (p.$dark ? 'rgba(255,255,255,0.15)' : '#F8FAFC')};
  color: ${(p) => (p.$dark ? '#FFFFFF' : (p.$muted ? '#64748B' : '#0F172A'))};
  ${(p) => (p.$muted ? 'cursor: default; font-weight: 500;' : '')}
  &:disabled { opacity: 0.7; }
`;
const Revealed = styled.div<{ $dark: boolean }>`
  display: flex; align-items: center; gap: 8px; max-width: 100%; padding: 6px 10px; border-radius: 8px;
  background: ${(p) => (p.$dark ? 'rgba(0,0,0,0.18)' : '#F1F5F9')};
`;
const Code = styled.code`font-family: ui-monospace, Menlo, monospace; font-size: 0.875rem; word-break: break-all; white-space: pre-wrap; user-select: all;`;
const Tools = styled.div`display: flex; gap: 12px;`;
const Link = styled.button<{ $dark: boolean }>`
  border: 0; background: none; padding: 2px 0; min-height: 32px; font-size: 0.75rem; cursor: pointer; text-decoration: underline;
  color: ${(p) => (p.$dark ? 'rgba(255,255,255,0.9)' : '#475569')};
`;
const ErrLine = styled.div<{ $dark: boolean }>`font-size: 0.75rem; color: ${(p) => (p.$dark ? '#FECDD3' : '#B91C1C')};`;
const Muted = styled.div`font-size: 0.8125rem; color: #94A3B8; padding: 8px 0;`;
const ViewList = styled.ul`
  list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px;
  li { display: flex; justify-content: space-between; gap: 12px; font-size: 0.875rem; color: #0F172A; }
  span { color: #64748B; font-size: 0.8125rem; white-space: nowrap; }
`;
