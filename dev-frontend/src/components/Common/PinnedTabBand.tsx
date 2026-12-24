// PinnedTabBand — «이 탭만 다른 워크스페이스로 보고 있다» 는 한 줄 (2026-12-15 · Irene «다른 워크스페이스 링크는 그 브라우저 탭에서만» · Fable 설계)
//   브라우저 탭으로 연 다른 워크스페이스 링크(?ws=)는 그 탭만 고정된다(utils/popout getPinKind 'tab') — 정본·다른 창·데스크탑 앱은 그대로.
//   사람이 그 사실을 알고 고를 수 있게: [이 워크스페이스로 전환](진짜 전환 — 모든 창이 따라감) · [내 워크스페이스로 돌아가기](고정 풀기).
//   App 루트(WorkspaceSyncGuard 옆)에 둔다 — MainLayout 아래(react-router 훅)에 두지 않는다. 껍데기는 syncBarShell.
//   아래쪽 가운데 — 위쪽은 화면 머리줄(제목·액션)을 가린다. × 로 이 탭에서만 접는다(고정은 그대로).
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { getPinKind, clearTabPin, isPopoutWindow, readDeviceWorkspace } from '../../utils/popout';
import { lastWorkspacePath } from '../../utils/workspaceLastPath';
import { SyncBar, SyncApplyBtn } from './syncBarShell';

const HIDE_KEY = 'pq_tab_ws_band_hidden';

const PinnedTabBand: React.FC = () => {
  const { t } = useTranslation('layout');
  const { user, switchWorkspace } = useAuth();
  const [busy, setBusy] = useState(false);
  // 접은 워크스페이스 번호(이 탭) — 다른 워크스페이스로 다시 고정되면 다시 보인다
  const [hiddenFor, setHiddenFor] = useState<string | null>(() => {
    try { return sessionStorage.getItem(HIDE_KEY); } catch { return null; }
  });

  if (!user || !user.view_pinned || getPinKind() !== 'tab' || isPopoutWindow()) return null;
  const bid = Number(user.business_id);
  if (hiddenFor === String(bid)) return null;
  // «내 워크스페이스» = 이 기기가 보는 곳(기기 값) — 없으면 정본
  const home = readDeviceWorkspace(Number(user.id)) ?? Number(user.canonical_business_id || 0);
  if (!bid || bid === home) return null;
  const name = (user.workspaces || []).find((w) => Number(w.business_id) === bid)?.brand_name || '';

  const onSwitch = async () => {
    if (busy) return;
    setBusy(true);
    const ok = await switchWorkspace(bid);
    if (ok) { window.location.reload(); return; }
    setBusy(false);
  };
  const onBack = () => {
    clearTabPin();
    // '/' 는 로그인한 사람에게도 홍보 첫 화면이다 — 이 기기의 워크스페이스에서 마지막에 보던 화면으로(따라가는 창과 같은 착지)
    window.location.replace(lastWorkspacePath(home) || '/talk');
  };
  const onHide = () => {
    try { sessionStorage.setItem(HIDE_KEY, String(bid)); } catch { /* 이번만 */ }
    setHiddenFor(String(bid));
  };

  return (
    <Band role="status" aria-live="polite" data-testid="pinned-tab-band">
      <Text>{t('pinnedTab.band', { name, defaultValue: '«{{name}}» 워크스페이스를 이 탭에서만 보고 있어요. 다른 창과 데스크탑 앱은 그대로예요.' }) as string}</Text>
      <Btns>
        <SyncApplyBtn type="button" onClick={onSwitch} disabled={busy} data-testid="pinned-tab-switch">
          {t('pinnedTab.switch', '이 워크스페이스로 전환') as string}
        </SyncApplyBtn>
        <Ghost type="button" onClick={onBack} data-testid="pinned-tab-back">
          {t('pinnedTab.back', '내 워크스페이스로 돌아가기') as string}
        </Ghost>
        <Close type="button" onClick={onHide} aria-label={t('pinnedTab.hide', '접기') as string} data-testid="pinned-tab-hide">×</Close>
      </Btns>
    </Band>
  );
};

export default PinnedTabBand;

const Band = styled(SyncBar)`
  top: auto;
  bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  flex-wrap: wrap; row-gap: 8px;
  @media (max-width: 640px) { width: calc(100vw - 32px); }
`;
const Text = styled.div`
  flex: 1 1 260px; min-width: 0; line-height: 1.4;
`;
const Btns = styled.div`
  display: flex; align-items: center; gap: 6px; flex-shrink: 0; margin-left: auto;
`;
const Ghost = styled.button`
  flex-shrink: 0; min-height: 36px; padding: 0 12px; border-radius: 8px;
  border: 1px solid rgba(248, 250, 252, 0.35); background: transparent; color: #F8FAFC;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover { background: rgba(255, 255, 255, 0.10); }
  &:focus-visible { outline: 2px solid #99F6E4; outline-offset: 2px; }
`;
const Close = styled.button`
  flex-shrink: 0; width: 36px; height: 36px; border-radius: 8px;
  border: none; background: transparent; color: #CBD5E1;
  font-size: 1.125rem; line-height: 1; cursor: pointer;
  &:hover { background: rgba(255, 255, 255, 0.10); color: #FFFFFF; }
  &:focus-visible { outline: 2px solid #99F6E4; outline-offset: 2px; }
`;
