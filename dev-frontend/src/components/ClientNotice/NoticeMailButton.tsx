// [안내 메일] — Q sales 고객 탭. 대표·관리자에게만 그린다(서버 routes/client_notices.js 와 같은 조건).
//   머리줄(head)이 기본. 폰은 머리줄이 이미 꽉 차 [고객 추가] 를 화면 밖으로 밀어내므로(실측 x=410/390) 검색 줄(list)에 아이콘으로 둔다.
import { Suspense, lazy, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { canManageClients } from '../Clients/clientPermissions';
import ActionButton from '../Common/ActionButton';
import { phoneIconOnly } from '../Common/headerCta';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import styled from 'styled-components';

const ClientNoticeModal = lazy(() => import('./ClientNoticeModal'));

const NoticeMailButton: React.FC<{ businessId: number | null; place: 'head' | 'list' }> = ({ businessId, place }) => {
  const { t } = useTranslation('qsale');
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const isPhone = useMediaQuery('(max-width: 640px)');
  if (!businessId || !(canManageClients(user) || user?.business_role === 'admin')) return null;
  const here = isPhone === (place === 'list');
  if (!here && !open) return null;   // 창을 연 채 폰을 돌려도 쓰던 창은 닫지 않는다
  const label = t('action.noticeMail') as string;
  return (
    <>
      {here && <Btn tone="secondary" size="xs" data-testid="sale-notice-mail" aria-label={label} title={label} onClick={() => setOpen(true)}>
        <svg width="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" />
        </svg>
        <span data-cta-label>{label}</span>
      </Btn>}
      {open && <Suspense fallback={null}><ClientNoticeModal businessId={businessId} onClose={() => setOpen(false)} /></Suspense>}
    </>
  );
};

export default NoticeMailButton;

const Btn = styled(ActionButton)`
  flex-shrink: 0;
  & > span { display: inline-flex; align-items: center; gap: 6px; }
  /* 폰은 검색 줄(36)에 아이콘만 */
  @media (max-width: 640px) { height: 36px; min-height: 36px; }
  ${phoneIconOnly(36)}
`;
