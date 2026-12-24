// 대시보드 «준비 끝 — 만든 것 N개» 띠 — 세팅 초안을 끝낸 직후 한 번만 (2026-12-24 · docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §5-1 끝)
//   /setup 의 끝 버튼이 sessionStorage 에 남기고, 여기서 화면에 붙는 순간 지운다(새로고침하면 없다). 되돌리기는 설정 브랜드 탭 SetupRunsLine 한 곳.
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { mediaPhone } from '../../theme/breakpoints';
import ActionButton from '../Common/ActionButton';

const KEY = 'planq:setup-done';
interface Done { biz: number; n: number }

export function markSetupDone(biz: number, n: number): void {
  if (!(n > 0)) return;
  try { sessionStorage.setItem(KEY, JSON.stringify({ biz, n })); } catch { /* 못 남기면 띠만 안 뜬다 */ }
}
function takeSetupDone(): Done | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KEY);
    const v = JSON.parse(raw) as Done;
    return Number(v?.biz) > 0 && Number(v?.n) > 0 ? v : null;
  } catch { return null; }
}

const SetupDoneBand: React.FC<{ businessId: number | null | undefined }> = ({ businessId }) => {
  const { t } = useTranslation('dashboard');
  const navigate = useNavigate();
  const [done, setDone] = useState<Done | null>(null);
  // 화면에 붙은 뒤에 꺼낸다 — 첫 렌더에서 꺼내 지우면, 번역을 기다리다(Suspense) 버려진 렌더가 값을 먹고 띠가 안 뜬다
  useEffect(() => { const v = takeSetupDone(); if (v) setDone(v); }, []);
  if (!done || done.biz !== Number(businessId)) return null;
  return (
    <Band role="status" data-testid="setup-done-band">
      <Text>{t('setupDone.text', { n: done.n })}</Text>
      <Btns>
        <ActionButton tone="secondary" size="sm" onClick={() => navigate('/business/settings/brand')} data-testid="setup-done-view">
          {t('setupDone.view')}
        </ActionButton>
        <ActionButton tone="secondary" size="sm" onClick={() => setDone(null)} data-testid="setup-done-close">
          {t('setupDone.close')}
        </ActionButton>
      </Btns>
    </Band>
  );
};

export default SetupDoneBand;

const Band = styled.section`
  display: flex; align-items: center; justify-content: space-between; gap: 8px 12px; flex-wrap: wrap;
  background: #F0FDFA; border: 1px solid #99F6E4; border-radius: 12px; padding: 10px 16px; margin-bottom: 16px;
`;
const Text = styled.div`flex: 1 1 auto; min-width: 0; font-size: 0.875rem; font-weight: 700; color: #0F766E;`;
const Btns = styled.div`display: flex; gap: 6px; ${mediaPhone} { width: 100%; justify-content: flex-end; }`;
