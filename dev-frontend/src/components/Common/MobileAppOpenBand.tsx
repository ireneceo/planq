// 폰·태블릿 브라우저로 PlanQ 화면을 열었을 때 «앱으로 볼까요?» 한 줄 (2026-12-28 · D125).
//   Irene «웹으로 열렸을 때 그냥 웹미리보기 화면이 아닌 경우에는 앱으로 보기를 불편하지 않게 표시해줘야지. 선택하게. 아니면 닫아버리게»
//   - 이 OS 의 앱을 쓰는 계정에게만(서버 installed.phone_ios/_android) — 앱이 없는 사람은 종전 «앱 받기» 배너.
//   - 본문 위 흐름 안에 놓는다(덮지 않는다) · 앱 화면에서만 · 누를 때만 넘긴다 · × 두 번이면 끝(utils/twoStrikeDismiss)
//   - 앱이 정말 열렸는지는 브라우저가 알려 주지 않는다 → 2초 뒤에도 화면이 보이면 «안 열리면 앱 받기» 를 보인다.
import { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useChromeLocation } from '../../hooks/useChromeNav';
import { BodyFlagMark, useBodyFlag } from '../../hooks/useBodyFlag';
import { usePhoneAppHere } from '../../hooks/useAppNudgeState';
import { nativeAppLink, useAppDownloadLinks } from '../../config/appLinks';
import { buildPhoneOpenUrl, canOpenHereInApp, phoneBrowserOs } from '../../utils/mobileHandoff';
import { dismissSnoozed, recordDismiss } from '../../utils/twoStrikeDismiss';
import { BannerRow, BannerIcon, BannerBody, BannerTitle, BannerDesc, BannerActions, PrimaryBtn, DismissBtn } from './noticeRowShell';

const DISMISS_KEY = 'pq_mobile_open_dismiss';
const CHECK_MS = 2000;

export default function MobileAppOpenBand() {
  const { t } = useTranslation('common');
  const { user } = useAuth();
  const appHere = usePhoneAppHere();
  const noticeUp = useBodyFlag('serviceNoticeVisible');   // 띠는 한 번에 하나
  const links = useAppDownloadLinks();
  const [closed, setClosed] = useState(() => dismissSnoozed(DISMISS_KEY));
  const [stuck, setStuck] = useState(false);
  const timer = useRef(0);
  void useChromeLocation();   // 화면을 옮기면 다시 본다(canOpenHereInApp 은 지금 주소를 읽는다)
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const os = phoneBrowserOs();
  if (!os || !user || appHere !== true || closed || noticeUp || !canOpenHereInApp()) return null;

  const store = nativeAppLink(links)?.url || null;
  const open = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { if (document.visibilityState === 'visible') setStuck(true); }, CHECK_MS);
    window.location.href = buildPhoneOpenUrl(os, window.location.href, user.id, user.business_id ? Number(user.business_id) : null, store);
  };
  return (
    <Band role="region" aria-label={t('mobileHandoff.title') as string} data-pq-writing-hide="" data-testid="mobile-app-open">
      <BodyFlagMark name="appOpenBandVisible" />
      <BannerRow>
        <BannerIcon><img src="/favicon.svg" alt="" width={28} height={28} /></BannerIcon>
        <BannerBody>
          <BannerTitle>{t('mobileHandoff.title')}</BannerTitle>
          {stuck && (
            <BannerDesc role="status">
              {store
                ? <>{t('mobileHandoff.stuck')} <StoreLink href={store} target="_blank" rel="noopener noreferrer" data-testid="mobile-app-store">{t('mobileHandoff.getApp')}</StoreLink></>
                : t('mobileHandoff.stuckNoStore')}
            </BannerDesc>
          )}
        </BannerBody>
        <BannerActions>
          <OpenBtn type="button" onClick={open} data-testid="mobile-app-open-go">{t('mobileHandoff.open')}</OpenBtn>
          <CloseBtn type="button" onClick={() => { recordDismiss(DISMISS_KEY); setClosed(true); }} data-testid="mobile-app-open-close"
            aria-label={t('mobileHandoff.close') as string} title={t('mobileHandoff.close') as string}>×</CloseBtn>
        </BannerActions>
      </BannerRow>
    </Band>
  );
}

const Band = styled.div`
  margin: 0 0 10px; padding: 4px 4px 4px 10px; box-sizing: border-box;
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px;
  @media (max-width: 768px) { body[data-keyboard-up='1'] & { display: none; } }
  body[data-share-receive='1'] & { display: none; }
`;
const OpenBtn = styled(PrimaryBtn)`min-height: 44px; white-space: nowrap;`;
const CloseBtn = styled(DismissBtn)`width: 44px; height: 44px;`;
const StoreLink = styled.a`color: #0F766E; font-weight: 600; text-decoration: underline;`;
