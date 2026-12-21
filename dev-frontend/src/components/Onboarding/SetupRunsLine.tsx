// 설정 > 워크스페이스(브랜드 탭) — 세팅 초안 적용 기록·되돌리기 줄 (2026-12-21 · docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §5-2)
//   «12월 21일 11개 만듦 [되돌리기]» → ConfirmDialog(«쓰고 있는 것은 남깁니다») → 결과(되돌린 수·남긴 수).
//   기록은 GET /setup runs(최근 3) · 되돌리기는 POST runs/:id/revert — 대표만(서버도 owner_only 403). 관리자는 줄만 본다.
//   적용 기록이 없고 아직 안 한(pending·skipped) 워크스페이스는 «세팅 초안 만들기» 한 줄 → /setup.
import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../Common/ConfirmDialog';
import { formatDay } from '../../utils/dateFormat';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { getSetupState, revertSetupRun, SetupApiError, type SetupState, type SetupRun } from '../../pages/Welcome/setupDraftApi';

const SetupRunsLine: React.FC<{ businessId: number | null | undefined; isOwner: boolean }> = ({ businessId, isOwner }) => {
  const { t } = useTranslation('setup');
  const [state, setState] = useState<SetupState | null>(null);
  const [target, setTarget] = useState<SetupRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!businessId) return;
    try { setState(await getSetupState(businessId)); } catch { setState(null); }   // 멤버(403)·실패 — 줄을 안 그린다
  }, [businessId]);
  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });

  const revert = async () => {
    if (!businessId || !target || busy) return;
    const run = target;
    setTarget(null); setBusy(true); setMsg(null);
    try {
      const r = await revertSetupRun(businessId, run.id);
      const removed = r.results.filter((x) => x.result === 'removed' || x.result === 'restored').length;
      const kept = r.results.length - removed;
      setMsg({ ok: true, text: t('runs.result', { removed, kept }) as string });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: (e instanceof SetupApiError && e.status === 403 ? t('runs.ownerOnly') : t('runs.failed')) as string });
    } finally { setBusy(false); }
  };

  if (!state) return null;
  const runs = state.runs || [];
  const canStart = isOwner && !runs.length && (state.prompt === 'pending' || state.prompt === 'skipped');
  if (!runs.length && !canStart) return null;

  return (
    <Box data-testid="setup-runs">
      <Head>{t('runs.title')}</Head>
      {canStart && (
        <Line>
          <Text>{t('runs.startDesc')}</Text>
          <StartLink href="/setup" data-testid="setup-runs-start">{t('runs.start')}</StartLink>
        </Line>
      )}
      {runs.map((r) => (
        <Line key={r.id} data-testid="setup-run">
          <Text>
            {t('runs.line', { date: formatDay(r.created_at), n: r.applied_count })}
            {r.status === 'reverted' && <Badge>{t('runs.reverted')}</Badge>}
            {r.status === 'partly_reverted' && <Badge>{t('runs.partly')}</Badge>}
          </Text>
          {isOwner && r.status !== 'reverted' && r.applied_count > 0 && (
            <Btn type="button" disabled={busy} onClick={() => setTarget(r)} data-testid="setup-run-revert">{t('runs.revert')}</Btn>
          )}
        </Line>
      ))}
      {msg && <Msg $ok={msg.ok} role={msg.ok ? 'status' : 'alert'}>{msg.text}</Msg>}
      <ConfirmDialog
        isOpen={!!target}
        onClose={() => setTarget(null)}
        onConfirm={() => { void revert(); }}
        title={t('runs.confirmTitle') as string}
        message={t('runs.confirmMsg') as string}
        confirmText={t('runs.confirmBtn') as string}
        variant="warning"
      />
    </Box>
  );
};

export default SetupRunsLine;

const Box = styled.section`
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px; padding: 14px 16px; margin-bottom: 16px;
  display: flex; flex-direction: column; gap: 8px;
`;
const Head = styled.div`font-size: 0.875rem; font-weight: 700; color: #0F172A;`;
const Line = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;`;
const Text = styled.span`flex: 1 1 220px; min-width: 0; font-size: 0.8125rem; color: #334155; line-height: 1.6;`;
const Badge = styled.span`
  margin-left: 8px; font-size: 0.6875rem; font-weight: 700; color: #475569; background: #F1F5F9;
  border: 1px solid #E2E8F0; border-radius: 999px; padding: 1px 8px;
`;
const Btn = styled.button`
  padding: 0 14px; min-height: 36px; font-size: 0.8125rem; font-weight: 600; color: #334155;
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px; cursor: pointer;
  &:hover:not(:disabled) { background: #F8FAFC; } &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
const StartLink = styled.a`
  display: inline-flex; align-items: center; padding: 0 14px; min-height: 36px; font-size: 0.8125rem; font-weight: 700;
  color: #FFFFFF; background: #0D9488; border-radius: 8px; text-decoration: none;
  &:hover { background: #0F766E; }
`;
const Msg = styled.div<{ $ok: boolean }>`font-size: 0.8125rem; color: ${(p) => (p.$ok ? '#0F766E' : '#DC2626')};`;
