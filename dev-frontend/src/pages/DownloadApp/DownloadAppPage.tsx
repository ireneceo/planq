// 모바일 앱 다운로드 페이지 — 공개(비인증). planq.kr/app
//   환경 감지(iOS/Android/데스크탑) → 해당 스토어/파일로 안내. 링크는 platform_settings(관리자) 값.
//   데스크탑은 지금 기기(OS 감지 — Windows PC·Mac…, 모르면 «데스크탑 앱») 카드(PWA 설치)가 맨 위 — 2026-10-15 Irene «데스크탑 다운로드는 왜 없어? PWA 다운받게».
//   출시 전이면 "출시 준비 중". 네이티브 앱 안에서 열면 "이미 앱에서 실행 중".
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { isEnglishPublicPath, publicPathFor } from '../../utils/englishPath';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { usePwaInstall } from '../../contexts/PwaInstallContext';
import { isNativeApp, isDesktopApp } from '../../services/native';
import { macAppOfferUrl, openMacSwitchGuide } from '../../utils/macAppSwitch';
import { track } from '../../services/marketingTags';
import LandingLayout from '../../components/Landing/LandingLayout';
import AppQrCode, { appDownloadUrl } from '../../components/Common/AppQrCode';
import { isIOSDevice, detectDesktopOs, type DesktopOs } from '../../utils/device';
import { fetchAppDownloadLinks, isTestFlightUrl } from '../../config/appLinks';

type Platform = 'ios' | 'android' | 'desktop';

/** 이 주소가 Apple TestFlight 인가 — 안내 문구를 주소에서 파생(판정은 config/appLinks 한 곳). */
const viaTestFlight = isTestFlightUrl;

function detectPlatform(): Platform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (isIOSDevice()) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'desktop';
}

// 데스크탑 OS 판정은 utils/device.detectDesktopOs 한 곳(설치 카드와 같이 쓴다 · 2026-12-15)
/** 시작 메뉴·Dock 처럼 OS 마다 다른 문구는 windows/mac 만 따로, 나머지는 공통(other). */
const launchKey = (os: DesktopOs | null) => (os === 'windows' || os === 'mac' ? os : 'other');

interface DownloadInfo { ios_url: string | null; android_url: string | null; windows_url?: string | null; mac_url?: string | null; }

export default function DownloadAppPage() {
  const { t, i18n } = useTranslation('appdownload');
  const navigate = useNavigate();
  const [info, setInfo] = useState<DownloadInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const platform = detectPlatform();
  const desktopOs = detectDesktopOs();
  // 폰 앱·데스크탑 앱 안 — 이미 설치된 앱이라 받을 것이 없다
  const inApp = isNativeApp() || isDesktopApp();

  useEffect(() => {
    let cancelled = false;
    // 배너·설치 카드와 같은 원천(config/appLinks — 창마다 한 번 받는다)
    fetchAppDownloadLinks()
      .then((l) => { if (!cancelled) setInfo(l); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  // 이미 네이티브 앱 안 — 다운로드 불필요.
  if (inApp) {
    return (
      <Screen>
        <Card>
          <Brand>PlanQ</Brand>
          <InAppTitle>{t('inApp.title')}</InAppTitle>
          {/* 네이티브 앱 안 — 마케팅 홈(/)이 아니라 워크스페이스(/inbox)로. 비로그인이면 /inbox 가드가 로그인으로 보냄 */}
          <PrimaryBtn as="button" type="button" onClick={() => navigate('/inbox')}>{t('inApp.cta')}</PrimaryBtn>
        </Card>
      </Screen>
    );
  }

  const iosUrl = info?.ios_url || null;
  const qrUrl = appDownloadUrl(typeof window !== 'undefined' && window.location.pathname.startsWith('/en/'));
  const androidUrl = info?.android_url || null;
  // 데스크탑 앱(2026-11-07 docs/DESKTOP_APP_DESIGN.md §3-9) — 이 컴퓨터 OS 의 설치 파일만. 주소가 비면 버튼 없음(PWA 설치만, 종전 그대로)
  const desktopAppUrl = desktopOs === 'windows' ? (info?.windows_url || null) : desktopOs === 'mac' ? (info?.mac_url || null) : null;
  // 맥 브라우저 + 맥 앱 주소 → PWA 설치 블록은 숨기고 맥 앱만(docs/MAC_APP_SWITCH_DESIGN.md C10). 주소가 비면 종전 그대로.
  const macOffer = !!macAppOfferUrl(info?.mac_url);

  const StoreCard = ({ p, url }: { p: 'ios' | 'android'; url: string | null }) => (
    <Platform_ $highlight={platform === p}>
      <PlatIcon>{p === 'ios' ? <AppleGlyph /> : <AndroidGlyph />}</PlatIcon>
      <PlatLabel>{t(`${p}.label`)}</PlatLabel>
      {url ? (
        <>
          <PrimaryBtn href={url} target="_blank" rel="noopener noreferrer" onClick={() => track('pq_app_download', { platform: p })}>{t(`${p}.cta`)}</PrimaryBtn>
          {/* 링크가 App Store 가 아니면 무엇을 거치는지 미리 알린다. 문구를 박지 않고
              **주소에서 파생**시켜, 나중에 App Store 주소로 바꾸면 이 줄이 저절로 사라진다.
              (2026-09-04 — TestFlight 언급을 전부 걷었더니 사용자가 예고 없이 그 화면을 만났다) */}
          {viaTestFlight(url) && <ViaHint>{t('ios.viaTestFlight')}</ViaHint>}
        </>
      ) : p === 'android' ? (
        /* ★ 2026-09-21 — Play 스토어 심사 중에는 **PWA 설치**로 받게 한다. Irene: "안드로이드 pwa 다운받게
           조치해 놔야 하지 않아? 링크만 나중에 바꾸면 되는 거 아니야?" — 맞다. 관리자 화면에
           app_android_url 을 넣는 순간 위 분기(스토어 버튼)로 저절로 바뀐다. 여기는 코드 수정 없이 사라진다. */
        <AndroidPwaInstall onThisDevice={platform === 'android'} />
      ) : (
        <ComingSoon>{t('comingSoon')}</ComingSoon>
      )}
    </Platform_>
  );

  // ★ 2026-09-07 — 웹에서는 **사이트 껍데기(LandingLayout)를 쓴다.**
  //   여태 이 페이지만 헤더·푸터 없는 낱장이라, 여기로 들어온 사람은 기능·요금제·문의로
  //   갈 문이 없었다(Irene: "화면상으로는 앱페이지가 웹에 맞는데?" — 그 앱 페이지가
  //   LandingLayout 을 쓰던 쪽이다). 네이티브 앱 안(위 inApp 분기)에서는 마케팅 헤더를
  //   띄우지 않으므로 이 아래에만 씌운다.
  return (
    <LandingLayout transparentTop={false}>
    <Screen>
      <Card>
        <Brand>PlanQ</Brand>
        <Title>{t('title')}</Title>
        <Subtitle>{t('subtitle')}</Subtitle>

        {loading ? (
          <Skeleton />
        ) : platform === 'desktop' ? (
          <>
            {/* 지금 보고 있는 기기 — 맨 위 한 줄 전체(460px 카드에 3칸은 좁다). 설치 장치는 워크스페이스 배너·설정과 같은 usePwaInstall */}
            <DesktopCard $highlight data-testid="app-desktop-card">
              <PlatIcon><MonitorGlyph /></PlatIcon>
              <PlatLabel>{t(`desktopPwa.label.${desktopOs ?? 'other'}`)}</PlatLabel>
              {desktopAppUrl && (
                <>
                  <PrimaryBtn href={desktopAppUrl} data-testid="app-desktop-native" onClick={() => track('pq_app_download', { platform: `desktop_${desktopOs}` })}>
                    {t(`desktopApp.cta.${desktopOs === 'windows' ? 'windowsStore' : desktopOs}`)}
                  </PrimaryBtn>
                  {/* 윈도우는 Microsoft Store 주소만 온다(2026-12-01 Irene — 서명 인증서 보류, 서버 routes/app_download.js 가 거름).
                      Store 가 서명하므로 SmartScreen 안내는 없다. */}
                  {/* 브라우저 PWA 와 앱을 둘 다 쓰면 알림이 양쪽에서 온다(설계 §9) */}
                  <ViaHint>
                    {t('desktopApp.pwaNote')}
                    {macOffer && (
                      <>{' '}<GuideLink type="button" data-testid="app-mac-remove-guide" onClick={() => openMacSwitchGuide(i18n.language)}>{t('desktopApp.howToRemove')}</GuideLink></>
                    )}
                  </ViaHint>
                  {!macOffer && <DesktopHint>{t('desktopApp.orBrowser')}</DesktopHint>}
                </>
              )}
              {!macOffer && <DesktopPwaInstall />}
            </DesktopCard>
            <DesktopHint>{t('desktop.or')}</DesktopHint>
            <Grid>
              <StoreCard p="ios" url={iosUrl} />
              <StoreCard p="android" url={androidUrl} />
            </Grid>
            {/* 폰 카메라로 찍어 바로 이 페이지로 — 폰에서 열면 위 분기가 폰 종류에 맞는 카드 하나만 보여 준다.
                글자 주소도 손으로 적지 않는다(dev 에서 planq.kr 로 보이던 거짓 주소). */}
            <QrWrap><AppQrCode url={qrUrl} alt={t('desktop.qrAlt')} /></QrWrap>
            <UrlHint>{t('desktop.hint')}</UrlHint>
            <UrlBox>{qrUrl.replace(/^https?:\/\//, '')}</UrlBox>
          </>
        ) : (
          <SingleWrap>
            <StoreCard p={platform} url={platform === 'ios' ? iosUrl : androidUrl} />
          </SingleWrap>
        )}

        <NotifyNote>{t('notifyNote')}</NotifyNote>
        <WebLink href={publicPathFor('/', isEnglishPublicPath(window.location.pathname) ? 'en' : 'ko')}>{t('webContinue')}</WebLink>
      </Card>
    </Screen>
    </LandingLayout>
  );
}

/** 안드로이드 — 스토어 링크가 생기기 전까지의 설치 문. 공용 usePwaInstall 을 쓴다(설정 > 앱 설치와 같은 원천). */
function AndroidPwaInstall({ onThisDevice }: { onThisDevice: boolean }) {
  const { t } = useTranslation('appdownload');
  const pwa = usePwaInstall();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!onThisDevice) {
    // 데스크탑에서 보고 있다 — 폰으로 옮겨 설치하게 한다
    return <PwaNote>{t('androidPwa.onPhone')}</PwaNote>;
  }
  if (pwa.isStandalone || pwa.isRelatedInstalled) {
    return <PwaNote>{t('androidPwa.installed')}</PwaNote>;
  }
  const doInstall = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await pwa.install();
      if (r === 'accepted') track('pq_app_download', { platform: 'android_pwa' });
      setMsg(r === 'accepted' ? t('androidPwa.done') as string : r === 'dismissed' ? t('androidPwa.dismissed') as string : null);
    } finally { setBusy(false); }
  };
  return (
    <>
      {pwa.canPrompt ? (
        <PrimaryBtn as="button" type="button" data-testid="app-android-pwa-install" onClick={doInstall} disabled={busy}>
          {t('androidPwa.cta')}
        </PrimaryBtn>
      ) : (
        <PwaSteps>
          {/* 브라우저가 설치 창을 못 띄우는 경우(이미 거절했거나 삼성 인터넷 등) — 메뉴 경로를 알려 준다 */}
          <li>{pwa.platform === 'android-samsung' ? t('androidPwa.stepSamsung') : t('androidPwa.stepChrome')}</li>
          <li>{t('androidPwa.stepConfirm')}</li>
        </PwaSteps>
      )}
      {msg && <PwaNote>{msg}</PwaNote>}
      <ViaHint>{t('androidPwa.storeSoon')}</ViaHint>
    </>
  );
}

/** 데스크탑 — 브라우저 PWA 설치. 크롬·엣지는 버튼 하나(2026-10-20 Irene «그냥 다운로드 해서 pwa 설치되잖아» —
 *  메뉴 찾기 3줄 안내를 없앴다). 설치 창을 아직 못 받았으면(이미 설치·잠시 늦음) 누를 때 한 줄만 알려 준다.
 *  Safari·Firefox 는 설치 창 자체가 없어 버튼 대신 한 줄. */
function DesktopPwaInstall() {
  const { t } = useTranslation('appdownload');
  const { t: ts } = useTranslation('settings');
  const pwa = usePwaInstall();
  const os = detectDesktopOs();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (pwa.isStandalone || pwa.isRelatedInstalled) {
    return <PwaNote data-testid="app-desktop-pwa-installed">{t(`desktopPwa.installed.${launchKey(os)}`)}</PwaNote>;
  }
  const doInstall = async () => {
    if (busy) return;
    if (!pwa.canPrompt) { setMsg(t('desktopPwa.notReady') as string); return; }
    setBusy(true);
    try {
      const r = await pwa.install();
      if (r === 'accepted') track('pq_app_download', { platform: 'desktop_pwa' });
      setMsg(r === 'accepted' ? t(`desktopPwa.done.${launchKey(os)}`) as string
        : r === 'dismissed' ? t('desktopPwa.dismissed') as string
        : t('desktopPwa.notReady') as string);
    } finally { setBusy(false); }
  };
  if (pwa.platform === 'desktop-safari') {
    return <PwaNote data-testid="app-desktop-pwa-hint">{ts('pwa.steps.desktopSafari.1')}</PwaNote>;
  }
  if (pwa.platform !== 'desktop-chrome' && pwa.platform !== 'desktop-edge') {
    return <PwaNote data-testid="app-desktop-pwa-hint">{t('desktopPwa.otherBrowser')}</PwaNote>;
  }
  return (
    <>
      <PrimaryBtn as="button" type="button" data-testid="app-desktop-pwa-install" onClick={doInstall} disabled={busy}>
        {t(`desktopPwa.cta.${os ?? 'other'}`)}
      </PrimaryBtn>
      {msg && <PwaNote data-testid="app-desktop-pwa-msg">{msg}</PwaNote>}
    </>
  );
}

// ── 아이콘 (인라인 SVG — 외부 의존 0) ──
const DesktopCard = styled.div<{ $highlight?: boolean }>`
  border: 1px solid #14B8A6; background: #F0FDFA;
  border-radius: 12px; padding: 20px 16px; margin-bottom: 16px;
  display: flex; flex-direction: column; align-items: center; gap: 10px;
`;
const MonitorGlyph = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="2" y="3" width="20" height="14" rx="2" /><line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" />
  </svg>
);
const PwaSteps = styled.ol`
  margin: 4px 0 0; padding-left: 18px; text-align: left;
  font-size: 0.8125rem; line-height: 1.6; color: #334155;
`;
const PwaNote = styled.p`margin: 6px 0 0; font-size: 0.8125rem; color: #475569; line-height: 1.5;`;
const AppleGlyph = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M16.365 1.43c0 1.14-.42 2.2-1.13 3.02-.86.99-2.28 1.75-3.42 1.66-.14-1.1.42-2.28 1.09-3.02.75-.83 2.06-1.47 3.11-1.53.02.06.02.11.02.17-.02-.11 0 0 .26-.3zM20.9 17.02c-.55 1.27-.82 1.84-1.53 2.96-.99 1.57-2.39 3.52-4.12 3.53-1.54.01-1.93-1.01-4.02-1-2.09.01-2.52 1.02-4.06 1.01-1.73-.02-3.05-1.78-4.04-3.35-2.77-4.4-3.06-9.56-1.35-12.31 1.21-1.95 3.13-3.09 4.93-3.09 1.84 0 2.99 1.01 4.51 1.01 1.47 0 2.37-1.01 4.5-1.01 1.61 0 3.32.88 4.53 2.39-3.98 2.18-3.33 7.86.65 9.86z"/>
  </svg>
);
const AndroidGlyph = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M17.6 9.48l1.84-3.18a.4.4 0 00-.15-.55.4.4 0 00-.54.15l-1.86 3.22a11.36 11.36 0 00-8.78 0L6.25 5.9a.4.4 0 00-.54-.15.4.4 0 00-.15.55L7.4 9.48A10.78 10.78 0 002 18.5h20a10.78 10.78 0 00-5.4-9.02zM7 15.25a1 1 0 110-2 1 1 0 010 2zm10 0a1 1 0 110-2 1 1 0 010 2z"/>
  </svg>
);

const Screen = styled.div`
  /* ★ 사이트 헤더 아래에 들어가므로 뷰포트 전체 높이를 잡지 않는다 —
     100dvh 를 그대로 두면 헤더 높이만큼 넘쳐 페이지 아래에 빈 띠가 생긴다. */
  min-height: 60vh;
  display: flex; align-items: center; justify-content: center;
  background: #F8FAFC; padding: 24px;
  padding-bottom: calc(24px + var(--pq-safe-bottom, 0px));
`;
const Card = styled.div`
  width: 100%; max-width: 460px; background: #fff;
  border: 1px solid #E2E8F0; border-radius: 16px;
  padding: 32px 28px; text-align: center;
  box-shadow: 0 4px 12px rgba(0,0,0,0.06);
`;
const Brand = styled.div` font-size: 1.25rem; font-weight: 700; color: #0F766E; letter-spacing: -0.3px; `;
const Title = styled.h1` margin: 16px 0 8px; font-size: 1.375rem; font-weight: 700; color: #0F172A; `;
const Subtitle = styled.p` margin: 0 0 24px; font-size: 0.875rem; line-height: 1.6; color: #334155; `;
const SingleWrap = styled.div` display: flex; justify-content: center; `;
const Grid = styled.div` display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px; @media (max-width: 420px) { grid-template-columns: 1fr; } `;
const Platform_ = styled.div<{ $highlight?: boolean }>`
  border: 1px solid ${(p) => (p.$highlight ? '#14B8A6' : '#E2E8F0')};
  background: ${(p) => (p.$highlight ? '#F0FDFA' : '#fff')};
  border-radius: 12px; padding: 20px 16px; min-width: 180px;
  display: flex; flex-direction: column; align-items: center; gap: 10px;
`;
const PlatIcon = styled.div` color: #0F172A; display: flex; `;
const PlatLabel = styled.div` font-size: 0.8125rem; font-weight: 600; color: #334155; `;
const PrimaryBtn = styled.a`
  display: inline-flex; align-items: center; justify-content: center;
  padding: 11px 18px; border-radius: 8px; font-size: 0.875rem; font-weight: 600;
  background: #14B8A6; color: #fff; text-decoration: none; border: none; cursor: pointer;
  transition: background 0.15s; width: 100%;
  &:hover { background: #0D9488; }
  &:active { background: #0F766E; }
`;
const ComingSoon = styled.div`
  padding: 11px 14px; border-radius: 8px; font-size: 0.8125rem; font-weight: 500;
  color: #64748B; background: #F1F5F9; width: 100%;
`;
const GuideLink = styled.button`
  background: none; border: none; padding: 0; cursor: pointer;
  color: #0D9488; font: inherit; font-weight: 600; text-decoration: underline;
`;
const ViaHint = styled.div`
  margin-top: 8px; font-size: 0.75rem; line-height: 1.5; color: #94A3B8; text-align: center;
`;
const DesktopHint = styled.div` font-size: 0.8125rem; font-weight: 500; color: #64748B; margin-bottom: 12px; `;
const QrWrap = styled.div` display: flex; justify-content: center; margin-top: 20px; `;
const UrlHint = styled.div` font-size: 0.8125rem; color: #64748B; margin-top: 8px; `;
const UrlBox = styled.div`
  margin-top: 8px; padding: 10px 16px; border-radius: 8px; background: #F1F5F9;
  font-size: 0.9375rem; font-weight: 600; color: #0F766E; letter-spacing: 0.2px; display: inline-block;
`;
const NotifyNote = styled.p` margin: 20px 0 0; font-size: 0.75rem; color: #94A3B8; line-height: 1.5; `;
const WebLink = styled.a` display: inline-block; margin-top: 16px; font-size: 0.8125rem; color: #64748B; text-decoration: underline; `;
const InAppTitle = styled.h1` margin: 16px 0 24px; font-size: 1.125rem; font-weight: 700; color: #0F172A; `;
const Skeleton = styled.div` height: 120px; border-radius: 12px; background: #F1F5F9; `;
