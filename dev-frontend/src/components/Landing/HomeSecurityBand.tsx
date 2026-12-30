// 홈 «보안 신뢰 띠» — 한 줄 3칸 + 보안 정책 링크 (2026-12-15 · docs/PLATFORM_SECURITY_DESIGN.md §7-3).
//   문구는 운영에 반영된 사실만 — 암호화 범위가 바뀌면 /security «보관 기준» 과 같이 고친다.
import { PublicLink as Link } from './PublicLink';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { LT } from './landingType';

const CELLS = ['encrypt', 'isolate', 'export'] as const;

const HomeSecurityBand: React.FC = () => {
  const { t } = useTranslation('landing');
  return (
    <Band data-testid="home-security-band">
      <BandTitle>{t('homeSecurity.title')}</BandTitle>
      <Cells>
        {CELLS.map((k) => <Cell key={k}>{t(`homeSecurity.${k}`)}</Cell>)}
      </Cells>
      <More to="/security" data-testid="home-security-link">{t('homeSecurity.link')}</More>
    </Band>
  );
};

export default HomeSecurityBand;

const Band = styled.div`
  margin-top: 24px; padding: 24px 28px;
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 16px;
  display: flex; flex-direction: column; gap: 14px;
  @media (max-width: 768px) { padding: 20px 16px; }
`;
const BandTitle = styled.h3`${LT.card} font-weight: 700; color: #0F172A; margin: 0; word-break: keep-all;`;
const Cells = styled.ul`
  list-style: none; margin: 0; padding: 0;
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px;
  @media (max-width: 768px) { grid-template-columns: minmax(0, 1fr); }
`;
const Cell = styled.li`
  ${LT.body} color: #334155; line-height: 1.5; word-break: keep-all;
  padding-left: 22px; position: relative;
  &::before { content: ''; position: absolute; left: 0; top: 6px; padding: 6px; border-radius: 3px; background: #14B8A6; }
`;
const More = styled(Link)`
  align-self: flex-start; ${LT.body} font-weight: 600; color: #0D9488; text-decoration: none;
  &:hover { text-decoration: underline; }
`;
