// 알림 설정 안 "디바이스 앱 설치" 섹션 — 영구 진입점.
// 상태별 UI:
//   - standalone (이미 설치됨)        → "이 디바이스에 설치됨" 배지 + 안내
//   - canPrompt (Android/Desktop OK) → "설치" 버튼
//   - iOS Safari                      → 공유 → 홈 화면 추가 안내 + 단계
//   - 그 외 (브라우저 미지원/이미 prompted) → 주소창 메뉴 안내
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { usePwaInstall } from '../../contexts/PwaInstallContext';
import { isNativeApp, isDesktopApp } from '../../services/native';
import AppQrCode, { appDownloadUrl } from '../../components/Common/AppQrCode';
import { getManualSteps } from '../../utils/pwaInstallSteps';
import { useAppDownloadLinks } from '../../config/appLinks';
import { macAppOfferUrl, openMacSwitchGuide } from '../../utils/macAppSwitch';

// 브라우저별 메뉴 위치는 OS·버전마다 달라 일반화된 안내 사용.
// 메뉴 명칭은 브라우저 한국어 UI 기준 (영어 환경에서는 i18n 분기로 영어 명칭 사용).
function getBrowserFallback(platform: string): string {
  switch (platform) {
    case 'android-chrome': return 'Chrome (Android)';
    case 'android-samsung': return 'Samsung Internet';
    case 'android-firefox': return 'Firefox (Android)';
    case 'desktop-chrome': return 'Chrome (데스크탑)';
    case 'desktop-edge': return 'Microsoft Edge';
    case 'desktop-firefox': return 'Firefox (데스크탑)';
    case 'desktop-safari': return 'Safari (데스크탑)';
    default: return '현재 브라우저';
  }
}

const PwaInstallSection: React.FC = () => {
  const { t, i18n } = useTranslation('settings');
  // 네이티브 앱(TestFlight/App Store/Play 설치본) 안에서는 "홈 화면에 추가" 안내가 무의미하다 —
  //   이미 앱으로 실행 중이라 사용자에게는 고장 난 안내로 읽힌다(2026-08-25 Irene).
  //   ★ 훅 호출 뒤에 둔다 — early return 을 훅 위에 두면 React #310 으로 화면이 깨진다
  //     (memory feedback_hooks_after_early_return).
  // 폰 앱은 이미 설치된 앱이다 — 이 칸을 그리지 않는다.
  // ★ 데스크탑 앱은 PWA 설치 칸만 숨기고 «폰 앱» QR 칸은 보인다(2026-12-15 docs/APP_INSTALL_NUDGE_DESIGN.md §B —
  //   데스크탑 앱 사용자에게 폰 앱을 권하는 길이 0 이었다). 사용자 메뉴 «폰 앱 받기» 가 이 칸(#settings-phone-app)으로 온다.
  const native = isNativeApp();
  const desktopApp = isDesktopApp();
  const { isStandalone, isRelatedInstalled, canPrompt, isIos, platform, install } = usePwaInstall();
  const [busy, setBusy] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  // 맥 브라우저 + 맥 앱 주소 있음 → PWA 설치 대신 맥 앱 받기(docs/MAC_APP_SWITCH_DESIGN.md C10). 주소 없으면 종전 그대로.
  const links = useAppDownloadLinks();
  const macUrl = macAppOfferUrl(links?.mac_url);

  // 이미 설치된 상태 — display-mode: standalone (PWA 로 실행 중) 또는
  // getInstalledRelatedApps 가 같은 origin PWA 를 보고함 (브라우저 탭에서 보고 있어도 true)
  const installed = isStandalone || isRelatedInstalled;

  const handleInstall = async () => {
    setBusy(true); setResultMsg(null);
    const r = await install();
    setBusy(false);
    if (r === 'accepted') setResultMsg(t('pwa.installedMsg', '설치되었습니다. 홈 화면에서 PlanQ 를 실행하세요.') as string);
    else if (r === 'dismissed') setResultMsg(t('pwa.dismissedMsg', '설치를 취소했습니다.') as string);
    else setResultMsg(t('pwa.unavailableMsg', '지금은 설치 프롬프트를 띄울 수 없습니다.') as string);
  };

  // 사용자 메뉴 «폰 앱 받기» 가 #settings-phone-app 으로 보낸다 — 그 칸을 화면에 맞춘다
  useEffect(() => {
    if (typeof window === 'undefined' || window.location.hash !== '#settings-phone-app') return;
    const id = window.setTimeout(() => document.getElementById('settings-phone-app')?.scrollIntoView({ block: 'center' }), 300);
    return () => window.clearTimeout(id);
  }, []);

  // 모든 훅이 호출된 뒤에 접는다 (훅 순서 보존).
  if (native) return null;

  const isEn = (i18n.language || '').startsWith('en');
  const phoneRow = (
    <PhoneRow data-testid="settings-app-qr-row">
      <AppQrCode url={appDownloadUrl(isEn)} size={120} alt={t('pwa.phoneQrAlt', '휴대폰으로 찍으면 PlanQ 앱 다운로드 화면이 열리는 QR 코드') as string} testId="settings-app-qr" />
      <PhoneText>
        <PhoneTitle>{t('pwa.phoneTitle', '휴대폰 앱')}</PhoneTitle>
        <Note>{t('pwa.phoneDesc', '휴대폰 카메라로 QR 을 찍으면 앱 다운로드 화면이 바로 열려요. iPhone·Android 에 맞는 설치로 안내합니다.')}</Note>
        <PhoneLink href={isEn ? '/en/app' : '/app'} target="_blank" rel="noopener noreferrer">{t('pwa.phoneOpen', '앱 다운로드 페이지 열기 →')}</PhoneLink>
      </PhoneText>
    </PhoneRow>
  );

  if (desktopApp) {
    return <Section id="settings-phone-app" data-testid="settings-phone-app">{phoneRow}</Section>;
  }

  if (macUrl) {
    return (
      <Section id="settings-phone-app" data-testid="settings-mac-app">
        <SectionHeader>
          <IconWrap>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>
            </svg>
          </IconWrap>
          <HeaderText>
            <Title>{t('pwa.mac.title', '맥 앱')}</Title>
            <Desc>{t('pwa.mac.desc', '창을 닫아도 알림을 계속 받아요. 맥에서는 웹앱 대신 맥 앱을 쓰세요.')}</Desc>
          </HeaderText>
        </SectionHeader>
        <Body>
          <Actions>
            <PrimaryBtn type="button" data-testid="settings-mac-app-get" onClick={() => window.open(macUrl, '_blank', 'noopener')}>
              {t('pwa.mac.get', '맥 앱 받기')}
            </PrimaryBtn>
          </Actions>
          {installed && (
            <Note data-testid="settings-mac-app-remove">
              {t('pwa.mac.removeNote', '이 맥에 설치한 PlanQ 웹앱은 맥 앱을 설치한 뒤 지워 주세요 — 둘 다 두면 알림이 두 번 올 수 있어요.')}{' '}
              <LinkBtn type="button" onClick={() => openMacSwitchGuide(i18n.language)}>{t('pwa.mac.howToRemove', '지우는 법')}</LinkBtn>
            </Note>
          )}
        </Body>
        {phoneRow}
      </Section>
    );
  }

  return (
    <Section id="settings-phone-app">
      <SectionHeader>
        <IconWrap>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="5" y="2" width="14" height="20" rx="2"/>
            <line x1="12" y1="18" x2="12.01" y2="18"/>
          </svg>
        </IconWrap>
        <HeaderText>
          <Title>{t('pwa.sectionTitle', 'PlanQ 앱으로 설치')}</Title>
          <Desc>{t('pwa.sectionDesc', '홈 화면에 추가하면 빠른 진입과 알림 수신이 가능합니다.')}</Desc>
        </HeaderText>
        {installed && <InstalledBadge>{t('pwa.installedBadge', '설치됨')}</InstalledBadge>}
      </SectionHeader>

      {isStandalone && (
        <Body>
          <Note>{t('pwa.installedNote', '지금 PlanQ 앱으로 실행 중입니다. 다른 디바이스에서 설치하려면 그 기기의 브라우저에서 PlanQ 를 다시 열어주세요.')}</Note>
        </Body>
      )}

      {!isStandalone && isRelatedInstalled && (
        <Body>
          <Note>{t('pwa.relatedInstalledNote', '이 디바이스에 PlanQ 앱이 이미 설치되어 있습니다. 지금은 브라우저 탭에서 보고 있어요.')}</Note>
          <Note>{t('pwa.openInAppHint', '주소창 우측의 "Open in app" / "앱으로 열기" 를 누르거나, 홈 화면 / 앱 서랍 / 시작 메뉴의 PlanQ 아이콘으로 진입하세요.')}</Note>
        </Body>
      )}

      {!installed && isIos && (
        <Body>
          <Steps>
            <Step><StepNum>1</StepNum>{t('pwa.iosStep1', 'Safari 하단의 공유 버튼을 누릅니다')}</Step>
            <Step><StepNum>2</StepNum>{t('pwa.iosStep2', '"홈 화면에 추가" 를 선택합니다')}</Step>
            <Step><StepNum>3</StepNum>{t('pwa.iosStep3', '"추가" 를 눌러 완료합니다')}</Step>
          </Steps>
          <Note>{t('pwa.iosNote', 'iOS 는 보안 정책상 브라우저에서 자동으로 설치 다이얼로그를 띄울 수 없어 직접 메뉴 조작이 필요합니다.')}</Note>
        </Body>
      )}

      {!installed && !isIos && canPrompt && (
        <Body>
          <Note>{t('pwa.promptNote', '아래 버튼을 누르면 브라우저가 설치 다이얼로그를 띄웁니다. 수락하면 홈 화면(또는 앱 서랍·시작 메뉴) 에 PlanQ 아이콘이 추가됩니다.')}</Note>
          <Actions>
            <PrimaryBtn type="button" onClick={handleInstall} disabled={busy}>
              {busy ? t('pwa.installing', '설치 중…') : t('pwa.installNow', '지금 설치')}
            </PrimaryBtn>
          </Actions>
        </Body>
      )}

      {!installed && !isIos && !canPrompt && (
        <Body>
          <BrowserName>{t(`pwa.browser.${platform}`, getBrowserFallback(platform)) as string}</BrowserName>
          <Steps>
            {getManualSteps(platform, t).map((step, i) => (
              <Step key={i}><StepNum>{i + 1}</StepNum>{step}</Step>
            ))}
          </Steps>
          <Troubleshoot>
            <TroubleTitle>{t('pwa.troubleTitle', '메뉴가 안 보이나요?')}</TroubleTitle>
            <TroubleItem>· {t('pwa.troubleAlready', '이미 설치하셨을 수 있습니다 — 홈 화면 / 앱 서랍 / 시작 메뉴에서 PlanQ 를 찾아보세요.')}</TroubleItem>
            <TroubleItem>· {t('pwa.troubleCooldown', '한 번 설치 안내를 닫으면 며칠간 메뉴가 표시되지 않을 수 있습니다 (브라우저 정책).')}</TroubleItem>
            <TroubleItem>· {t('pwa.troubleIncognito', '시크릿 / 게스트 모드에서는 PWA 설치가 동작하지 않습니다.')}</TroubleItem>
          </Troubleshoot>
        </Body>
      )}

      {/* 웹(데스크탑)에서 쓰다가 폰 앱을 받고 싶을 때 — 주소를 치지 않고 카메라로 찍어 /app 으로 (2026-10-12 Irene).
          랜딩 /app 과 같은 조각·같은 주소. 폰·태블릿에서는 찍을 일이 없어 그리지 않는다. */}
      {platform.startsWith('desktop') && phoneRow}

      {resultMsg && <ResultLine>{resultMsg}</ResultLine>}
    </Section>
  );
};

export default PwaInstallSection;

// ─── styled ───
const Section = styled.section`
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px;
  padding: 18px 20px; display: flex; flex-direction: column; gap: 14px;
`;
const LinkBtn = styled.button`
  background: none; border: none; padding: 0; cursor: pointer;
  color: #0D9488; font: inherit; font-weight: 600; text-decoration: underline;
`;
const SectionHeader = styled.div`
  display: flex; align-items: flex-start; gap: 12px;
`;
const IconWrap = styled.div`
  flex-shrink: 0; width: 40px; height: 40px;
  display: flex; align-items: center; justify-content: center;
  background: #F0FDFA; color: #0D9488; border-radius: 10px;
`;
const HeaderText = styled.div`
  flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px;
`;
const Title = styled.h3`font-size: 0.9375rem; font-weight: 700; color: #0F172A; margin: 0;`;
const Desc = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.4;`;
const InstalledBadge = styled.span`
  flex-shrink: 0;
  display: inline-flex; align-items: center; height: 24px; padding: 0 10px;
  background: #F0FDFA; color: #0D9488;
  border: 1px solid #99F6E4; border-radius: 999px;
  font-size: 0.6875rem; font-weight: 700; letter-spacing: 0.2px;
`;
const Body = styled.div`
  display: flex; flex-direction: column; gap: 10px;
`;
const Note = styled.div`
  font-size: 0.75rem; color: #475569; line-height: 1.6;
`;
const Steps = styled.div`
  display: flex; flex-direction: column; gap: 8px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px;
  padding: 12px 14px;
`;
const Step = styled.div`
  display: flex; align-items: center; gap: 10px;
  font-size: 0.8125rem; color: #0F172A;
`;
const StepNum = styled.span`
  flex-shrink: 0; width: 22px; height: 22px;
  display: inline-flex; align-items: center; justify-content: center;
  background: #14B8A6; color: #FFFFFF; border-radius: 50%;
  font-size: 0.6875rem; font-weight: 700;
`;
const Actions = styled.div`
  display: flex; gap: 8px;
`;
const PrimaryBtn = styled.button`
  height: 36px; padding: 0 18px;
  background: #14B8A6; color: #FFFFFF; border: none; border-radius: 8px;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  transition: background 0.15s;
  &:hover:not(:disabled) { background: #0D9488; }
  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;
const PhoneRow = styled.div`
  display: flex; align-items: center; gap: 16px;
  padding-top: 14px; border-top: 1px solid #E2E8F0;
`;
const PhoneText = styled.div` flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; `;
const PhoneTitle = styled.div` font-size: 0.8125rem; font-weight: 700; color: #0F172A; `;
const PhoneLink = styled.a`
  font-size: 0.8125rem; font-weight: 600; color: #0D9488; text-decoration: none; align-self: flex-start;
  &:hover { text-decoration: underline; }
`;
const ResultLine = styled.div`
  font-size: 0.75rem; color: #0D9488;
  padding-top: 4px; border-top: 1px dashed #E2E8F0;
`;
const BrowserName = styled.div`
  font-size: 0.6875rem; font-weight: 700; color: #0D9488;
  text-transform: uppercase; letter-spacing: 0.4px;
`;
const Troubleshoot = styled.div`
  display: flex; flex-direction: column; gap: 4px;
  margin-top: 4px; padding: 12px 14px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px;
`;
const TroubleTitle = styled.div`
  font-size: 0.75rem; font-weight: 700; color: #0F172A; margin-bottom: 2px;
`;
const TroubleItem = styled.div`
  font-size: 0.75rem; color: #475569; line-height: 1.6;
`;
