// NativeWikiBar — 앱(iOS/Android) 안에서 /guide 를 열 때의 얇은 머리줄 (2026-11-29)
//   왜: 웹은 위키를 랜딩 GNB·푸터(LandingLayout)로 감싸는데, 거기엔 «요금제»·«시작 가이드»·가입 링크가 있다.
//   App Store 3.1.3(f) — 앱 안에는 가격·가입·구매로 가는 길을 두지 않는다(Fable 판정 가). 대신 돌아갈 길 하나만 둔다.
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

const NativeWikiBar: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t } = useTranslation('common');
  return (
    <>
      <Bar data-testid="native-wiki-bar">
        <Back to="/inbox">← {t('back', '뒤로')}</Back>
        <Brand>Plan<span>Q</span></Brand>
      </Bar>
      {children}
    </>
  );
};

export default NativeWikiBar;

const Bar = styled.div`
  position: sticky; top: 0; z-index: 20;
  display: flex; align-items: center; gap: 12px;
  min-height: 52px; padding: var(--pq-safe-top, 0px) 16px 0; box-sizing: border-box;
  background: #FFFFFF; border-bottom: 1px solid #E2E8F0;
`;
const Back = styled(Link)`
  display: inline-flex; align-items: center; min-height: 44px; padding: 0 4px;
  font-size: 0.875rem; font-weight: 600; color: #0F766E; text-decoration: none;
`;
const Brand = styled.div`
  font-size: 1.0625rem; font-weight: 800; color: #0F172A; letter-spacing: -0.3px;
  span { color: #14B8A6; }
`;
