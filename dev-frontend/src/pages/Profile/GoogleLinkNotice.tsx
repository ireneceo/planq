// GoogleLinkNotice — «내 외부 연동» 맨 위 한 줄: 구글 로그인 연결 결과·권유 (2026-12-15).
//
// 왜: 로그인 화면에서 누른 구글이 아무 계정과도 안 맞으면 서버가 «새 계정 만들기 전 확인» 화면을 띄운다
//   (/oauth/new-account). 거기서 «이미 다른 메일로 가입했어요» 를 고른 사람은 그 메일로 로그인한 뒤 여기로 온다
//   (?suggest=google) — 그 구글을 이 계정에 붙여 두면 다음부터 구글로 바로 들어온다.
//   연결 콜백(routes/oauth/login.js linkGoogleToSignedInUser)은 결과를 ?linked=google · ?oauth_link_error= 로 돌려준다.
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';

interface Props {
  /** 이미 구글이 연결돼 있으면 권유 줄은 안 보인다 */
  hasGoogle: boolean;
}

const GoogleLinkNotice: React.FC<Props> = ({ hasGoogle }) => {
  const { t } = useTranslation('profile');
  const q = new URLSearchParams(useLocation().search);
  const linkErr = q.get('oauth_link_error');
  if (q.get('linked') === 'google') {
    return <Line $tone="ok" role="status" data-testid="google-link-notice">{t('integrations.linkDone') as string}</Line>;
  }
  if (linkErr) {
    return (
      <Line $tone="bad" role="alert" data-testid="google-link-notice">
        {linkErr === 'already_linked_other'
          ? t('integrations.linkTakenOther') as string
          : linkErr === 'already_has_google'
            ? t('integrations.linkHasOther') as string
            : t('integrations.linkFailed') as string}
      </Line>
    );
  }
  if (q.get('suggest') === 'google' && !hasGoogle) {
    return <Line $tone="info" role="status" data-testid="google-link-notice">{t('integrations.linkSuggest') as string}</Line>;
  }
  return null;
};

export default GoogleLinkNotice;

const Line = styled.div<{ $tone: 'ok' | 'bad' | 'info' }>`
  padding: 10px 14px; margin-bottom: 16px; border-radius: 8px; font-size: 0.8125rem; line-height: 1.5;
  background: ${p => p.$tone === 'ok' ? '#F0FDFA' : p.$tone === 'bad' ? '#FEF2F2' : '#F8FAFC'};
  border: 1px solid ${p => p.$tone === 'ok' ? '#99F6E4' : p.$tone === 'bad' ? '#FECACA' : '#CBD5E1'};
  color: ${p => p.$tone === 'ok' ? '#0F766E' : p.$tone === 'bad' ? '#B91C1C' : '#334155'};
`;
