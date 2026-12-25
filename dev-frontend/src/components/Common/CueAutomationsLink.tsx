// «Cue 가 알아서 하는 일 전체 보기» — 방·메일함·노트의 자동 스위치 옆 링크 한 벌 (docs/CUE_UNIFY_DESIGN.md 5-5).
//   고객에게는 그리지 않는다 — 설정 화면이 직원 것이다.
import styled from 'styled-components';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';

// «#» 는 앱 안 탭이 버린다(경로+? 만 기억) — ? 로 알린다
const CUE_AUTOMATIONS_PATH = '/business/settings/cue?view=auto';

export default function CueAutomationsLink({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation('common');
  const { user } = useAuth();
  if (!user?.business_id || user.business_role === 'client') return null;
  return <A to={CUE_AUTOMATIONS_PATH} onClick={onNavigate} data-testid="cue-automations-link">{t('cueAuto.viewAll')}</A>;
}

const A = styled(Link)`
  align-self: flex-start; display: inline-flex; align-items: center; min-height: 32px;
  font-size: 0.75rem; font-weight: 600; color: #0F766E; text-decoration: none;
  &:hover { text-decoration: underline; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; border-radius: 4px; }
  @media (max-width: 640px) { min-height: 44px; }
`;
