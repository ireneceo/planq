// [노션에서 옮기기] — 공개 화면·가입 직후에 같이 쓰는 한 줄 (docs/NOTION_IMPORT_DESIGN.md §9)
//   서버가 «열림» 이라고 할 때만 그린다(services/notionImport.notionImportOpen). 신청서가 아니라 바로 연결 → 견적으로 간다.
//   되는 것과 못 옮기는 것, «원래 노션은 지우지 않습니다» 를 **같은 자리에** 적는다.
import React, { useEffect, useState } from 'react';
import styled, { css } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { notionImportOpen } from '../../services/notionImport';
import { recordOnboarding } from '../../services/onboardingEvents';
import { usesSystemBrowserAuth } from '../../services/native';
import { LT } from './landingType';

export type NotionMovePlace = 'home' | 'pricing' | 'compare' | 'welcome' | 'first';
const PATH = '/import/notion';

function recordClick(place: NotionMovePlace, signedIn: boolean) {
  if (signedIn) { recordOnboarding('import_click', { place }); return; }
  const payload = JSON.stringify({ ev: 'import_click', place, p: window.location.pathname });
  try {
    if (!navigator.sendBeacon?.('/api/landing-visits', new Blob([payload], { type: 'application/json' }))) {
      void fetch('/api/landing-visits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true }).catch(() => {});
    }
  } catch { /* 집계 실패는 화면과 무관 */ }
}

/** @param pending 아직 워크스페이스가 없는 가입 직후 — 만든 뒤 이사 화면으로 가도록 ?next 만 싣는다 */
const NotionMove: React.FC<{ place: NotionMovePlace; dark?: boolean; pending?: boolean }> = ({ place, dark = false, pending = false }) => {
  const { t } = useTranslation('common');
  const { isAuthenticated } = useAuth();
  const [open, setOpen] = useState(false);
  useEffect(() => { let on = true; void notionImportOpen().then((v) => { if (on) setOpen(v); }); return () => { on = false; }; }, []);
  if (!open || usesSystemBrowserAuth()) return null;
  const to = pending ? `/welcome?next=${encodeURIComponent(PATH)}` : isAuthenticated ? PATH : `/register?redirect=${encodeURIComponent(PATH)}`;
  return (
    <Box $dark={dark} data-testid={`notion-move-${place}`}>
      <Line>{t(pending ? 'notionMove.linePending' : 'notionMove.line')} <Btn href={to} $dark={dark} data-pq-cta="notion-move" onClick={() => recordClick(place, isAuthenticated)}>{t('notionMove.btn')} →</Btn></Line>
      <Note $dark={dark}>{t('notionMove.note')}</Note>
    </Box>
  );
};
export default NotionMove;

const Box = styled.div<{ $dark: boolean }>`
  margin: 20px auto 0; max-width: 640px; text-align: center; word-break: keep-all;
  color: ${(p) => (p.$dark ? '#E2E8F0' : '#334155')};
`;
const Line = styled.p`margin: 0; ${LT.lead} line-height: 1.7;`;
const Btn = styled.a<{ $dark: boolean }>`
  display: inline-block; padding: 4px 2px; font-weight: 700; text-decoration: underline; text-underline-offset: 4px; white-space: nowrap;
  ${(p) => (p.$dark ? css`color: #5EEAD4;` : css`color: #0F766E;`)}
`;
const Note = styled.p<{ $dark: boolean }>`margin: 2px 0 0; ${LT.small} line-height: 1.6; color: ${(p) => (p.$dark ? '#94A3B8' : '#475569')};`;
