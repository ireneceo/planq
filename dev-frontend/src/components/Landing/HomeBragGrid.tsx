// 홈 «PlanQ 가 자랑하는 것» 카드 12장 (2026-12-11, Irene «랜딩페이지에 임팩트있게») — HomePage 800줄 래칫 때문에 따로 뺐다.
//   목록·순서 = details.ts HOME_DETAIL_IDS · 문구 = landing.json detailsPage.items.<id> (/details/ 와 같은 키 — 한 벌).
//   첫 3장은 짙은 바탕으로 크게. 번호는 순서 자체가 «자랑 순위» 라 붙인다.
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { HOME_DETAIL_IDS } from './details';

export default function HomeBragGrid() {
  const { t } = useTranslation('landing');
  return (
    <Grid>
      {HOME_DETAIL_IDS.map((id, i) => {
        const lead = i < 3;
        return (
          <Card key={id} data-testid={`landing-detail-${id}`} $lead={lead}>
            <Num $lead={lead}>{String(i + 1).padStart(2, '0')}</Num>
            <Name $lead={lead}>{t(`detailsPage.items.${id}.title`)}</Name>
            <Lead $lead={lead}>{t(`detailsPage.items.${id}.body`)}</Lead>
          </Card>
        );
      })}
    </Grid>
  );
}

const Grid = styled.div`
  margin-top: 8px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; text-align: left;
  @media (max-width: 1024px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  /* 폰은 앞 4장만 — 나머지는 바로 아래 «전부 보기»(/details) */
  @media (max-width: 640px) { grid-template-columns: minmax(0, 1fr); & > *:nth-child(n+5) { display: none; } }
`;
const Card = styled.div<{ $lead: boolean }>`
  padding: ${(p) => (p.$lead ? '28px 24px' : '22px 22px')};
  background: ${(p) => (p.$lead ? 'linear-gradient(160deg, #0F172A 0%, #134E4A 100%)' : '#FFFFFF')};
  border: 1px solid ${(p) => (p.$lead ? 'transparent' : '#E2E8F0')}; border-radius: 14px;
  display: flex; flex-direction: column; gap: 8px; min-width: 0;
  transition: border-color 0.2s, transform 0.2s;
  &:hover { border-color: #5EEAD4; transform: translateY(-2px); }
  @media (prefers-reduced-motion: reduce) { transition: none; &:hover { transform: none; } }
`;
const Num = styled.span<{ $lead: boolean }>`
  font-size: ${(p) => (p.$lead ? '1.75rem' : '1.25rem')}; font-weight: 800; line-height: 1;
  color: ${(p) => (p.$lead ? '#5EEAD4' : '#14B8A6')}; letter-spacing: -0.5px;
`;
const Name = styled.h3<{ $lead: boolean }>`
  font-size: ${(p) => (p.$lead ? '1.0625rem' : '0.9375rem')}; font-weight: 700; margin: 0; line-height: 1.5;
  color: ${(p) => (p.$lead ? '#FFFFFF' : '#0F172A')}; word-break: keep-all;
`;
const Lead = styled.p<{ $lead: boolean }>`
  font-size: 0.8125rem; line-height: 1.7; margin: 0; word-break: keep-all;
  color: ${(p) => (p.$lead ? '#CBD5E1' : '#64748B')};
`;
