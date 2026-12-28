// 앱이 넘겨받은 링크가 다른 계정 것일 때 «열지 않은 까닭» — 데스크탑 앱·폰 앱 공용 (2026-12-28 DesktopHandoffBand 에서 뺐다).
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BandWrap, BandBody, BandTitle, BandSub, BandGhost } from './cornerBandShell';
import { isDesktopApp, isNativeApp } from '../../services/native';
import { OTHER_ACCOUNT_EVENT, takeOtherAccount } from '../../utils/desktopHandoff';

export default function OtherAccountBand() {
  const { t } = useTranslation('common');
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!isDesktopApp() && !isNativeApp()) return undefined;
    const check = () => { if (takeOtherAccount()) setOn(true); };
    check();
    window.addEventListener(OTHER_ACCOUNT_EVENT, check);
    return () => window.removeEventListener(OTHER_ACCOUNT_EVENT, check);
  }, []);
  if (!on) return null;
  return (
    <BandWrap role="status" data-testid="desktop-handoff-other">
      <BandBody>
        <BandTitle>{t('desktopHandoff.otherTitle', '다른 계정의 링크예요')}</BandTitle>
        <BandSub>{t('desktopHandoff.otherSub', '브라우저와 다른 계정으로 로그인돼 있어 열지 않았어요. 계정을 바꾼 뒤 다시 열어 주세요.')}</BandSub>
      </BandBody>
      <BandGhost type="button" onClick={() => setOn(false)}>{t('desktopHandoff.close', '닫기')}</BandGhost>
    </BandWrap>
  );
}
