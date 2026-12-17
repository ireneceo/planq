// 앱 설치 권유 카드 — 데스크탑 앱 · 폰 앱 (2026-12-15 · docs/APP_INSTALL_NUDGE_DESIGN.md · Fable 설계 DESIGN-READY).
//   옛 PwaInstallBanner(데스크탑 브라우저에 PWA 만 권함)를 바꾼다. Irene: «웹 고객 → 데스크탑 앱, 데스크탑 → 폰 앱도.»
//
//   무엇을 띄우나(§A)
//   - 데스크탑 브라우저·직원: 이 OS 의 데스크탑 앱 주소가 있으면 앱(이미 PWA 를 깔았으면 «바꾸기»), 없으면 PWA(설치 가능할 때만)
//   - 데스크탑 카드가 없으면(설치됨·쉼·중단·설치 불가) 폰 카드(QR). 고객은 폰 카드만(3일째부터).
//   - 데스크탑 앱 안 직원 → 폰 카드(QR) · 넓은 태블릿 브라우저 → 폰 카드(스토어 버튼)
//   - 폰 폭(≤768)은 InstallPromptBanner 가 맡는다. 네이티브 앱은 이 컴포넌트를 아예 안 그린다(ChromeOverlays).
//   쉼·중단·«하루 한 카드» 는 서버(GET /api/app-nudge) 한 곳이 판정 — 기기끼리 같은 상태를 본다.
//   이 기기 방문 날 수(직원 2일째·고객 3일째부터)와 «뜨고 10초 뒤» 만 화면이 본다.
// ★ 크롬(MainLayout 아래)이라 react-router 훅을 쓰지 않는다.
// ★ 비모달이라 role="complementary"(dialog 금지 — 검사 하니스가 [role=dialog] 로 모달을 스코핑한다).
import { useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { usePwaInstall } from '../../contexts/PwaInstallContext';
import { isDesktopApp } from '../../services/native';
import { useAppDownloadLinks, isTestFlightUrl } from '../../config/appLinks';
import { detectDesktopOs, isIOSDevice } from '../../utils/device';
import AppQrCode, { appDownloadUrl } from './AppQrCode';
import { scopedStorage } from '../../services/accounts';
import { useBodyFlag } from '../../hooks/useBodyFlag';
import { usePushPromptVisible } from '../../hooks/usePushPromptVisible';

type Card = 'desktop' | 'phone';
type Variant = 'app' | 'pwa' | 'switch' | 'qr' | 'store';
type Surface = 'web' | 'pwa' | 'desktop' | 'tablet';
interface NudgeState { installed: { desktop: boolean; phone: boolean }; can_show: { desktop: boolean; phone: boolean } }
interface Pick { card: Card; variant: Variant; url: string | null; os: 'windows' | 'mac' | 'ios' | 'android' | null; beta: boolean }

const SHOW_DELAY_MS = 10_000;
const STAFF_ROLES = ['owner', 'admin', 'member'];

const seoulDay = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

/** 이 기기에서 PlanQ 를 쓴 «날» 수 — 오늘을 포함해 센다(첫 방문일 = 1). */
function countVisitDay(uid: number): number {
  const key = `planq.appnudge.days.${uid}`;   // 계정 접두는 scopedStorage 가 붙인다(한 기기 여러 계정)
  try {
    const raw = scopedStorage.get(key);
    const prev = raw ? JSON.parse(raw) as { last?: string; n?: number } : null;
    const today = seoulDay();
    if (prev && prev.last === today) return Number(prev.n) || 1;
    const n = (Number(prev?.n) || 0) + 1;
    scopedStorage.set(key, JSON.stringify({ last: today, n }));
    return n;
  } catch { return 0; }   // 저장소를 못 쓰면 «처음» 으로 본다(안 띄움)
}

function sendEvent(body: Record<string, string>) {
  apiFetch('/api/app-nudge/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
}

export default function AppInstallNudge() {
  const { t, i18n } = useTranslation('common');
  const { user } = useAuth();
  const { isStandalone, isRelatedInstalled, canPrompt, install } = usePwaInstall();
  const links = useAppDownloadLinks();
  const [state, setState] = useState<NudgeState | null>(null);
  const [ready, setReady] = useState(false);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);
  const noticeUp = useBodyFlag('serviceNoticeVisible');
  const pushUp = usePushPromptVisible();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const shownRef = useRef(false);

  const uid = Number(user?.id) || 0;
  const role = String(user?.business_role || '');
  const roleGroup: 'staff' | 'client' | null = STAFF_ROLES.includes(role) ? 'staff' : role === 'client' ? 'client' : null;
  const narrow = typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 768px)').matches;
  const touchOs: 'ios' | 'android' | null = isIOSDevice() ? 'ios'
    : (typeof navigator !== 'undefined' && /Android/.test(navigator.userAgent)) ? 'android' : null;
  const surface: Surface = isDesktopApp() ? 'desktop' : touchOs ? 'tablet' : isStandalone ? 'pwa' : 'web';
  const isEn = (i18n.language || '').startsWith('en');

  // 방문 날 수 + 서버 상태 — 사람이 바뀌면 다시
  const [visitDay, setVisitDay] = useState(0);
  useEffect(() => {
    if (!uid || !roleGroup || narrow) return;
    setVisitDay(countVisitDay(uid));
    let alive = true;
    apiFetch('/api/app-nudge').then((r) => r.json()).then((j) => {
      if (alive && j?.success) setState(j.data as NudgeState);
    }).catch(() => null);
    return () => { alive = false; };
  }, [uid, roleGroup, narrow]);

  const pick: Pick | null = useMemo(() => {
    if (!state || !links || !roleGroup) return null;
    const minDay = roleGroup === 'staff' ? 2 : 3;
    if (visitDay < minDay) return null;
    const phoneAny = !!(links.ios_url || links.android_url);
    if (surface === 'tablet') {
      const url = touchOs === 'ios' ? links.ios_url : links.android_url;
      if (!state.can_show.phone || !url) return null;
      return { card: 'phone', variant: 'store', url, os: touchOs, beta: isTestFlightUrl(url) };
    }
    if (surface === 'desktop') {
      if (roleGroup !== 'staff' || !state.can_show.phone || !phoneAny) return null;
      return { card: 'phone', variant: 'qr', url: null, os: null, beta: false };
    }
    // 데스크탑 브라우저(탭 또는 PWA 창)
    if (roleGroup === 'staff' && state.can_show.desktop) {
      const os = detectDesktopOs();
      const url = os === 'windows' ? links.windows_url : os === 'mac' ? links.mac_url : null;
      const pwaHere = isStandalone || isRelatedInstalled;
      if (url && (os === 'windows' || os === 'mac')) return { card: 'desktop', variant: pwaHere ? 'switch' : 'app', url, os, beta: false };
      // 데스크탑 앱 주소가 없을 때만 PWA — 주소가 생기는 순간 PWA 권유는 사라진다(/app «PWA 는 지워 주세요» 와 모순 없음)
      if (!url && canPrompt && !pwaHere) return { card: 'desktop', variant: 'pwa', url: null, os: null, beta: false };
    }
    if (state.can_show.phone && phoneAny) return { card: 'phone', variant: 'qr', url: null, os: null, beta: false };
    return null;
  }, [state, links, roleGroup, visitDay, surface, touchOs, isStandalone, isRelatedInstalled, canPrompt]);

  // 뜨고 10초 뒤, 탭이 보일 때만
  useEffect(() => {
    if (!pick) return;
    const id = window.setTimeout(() => setReady(true), SHOW_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [pick]);

  // «보임» 은 실제로 그려졌을 때만 센다(다른 권유·모달·입력 때문에 CSS 로 비켜 있으면 기다린다)
  useEffect(() => {
    if (!ready || !pick || gone || shownRef.current) return;
    const check = () => {
      const el = rootRef.current;
      if (!el || document.visibilityState !== 'visible') return false;
      if (getComputedStyle(el).display === 'none') return false;
      shownRef.current = true;
      sendEvent({ card: pick.card, variant: pick.variant, surface, role_group: roleGroup || '', event: 'shown' });
      return true;
    };
    if (check()) return;
    const id = window.setInterval(() => { if (check()) window.clearInterval(id); }, 5000);
    return () => window.clearInterval(id);
  }, [ready, pick, gone, surface, roleGroup]);

  // 띠는 한 번에 하나 — 서비스 알림 띠·알림 켜기 띠가 떠 있으면 이 카드는 비킨다(2026-12-17 docs/NOTICE_FATIGUE_DESIGN.md §2.4).
  //   «보임» 은 실제로 그려졌을 때만 세므로(위 check) 비킨 동안은 세지 않는다.
  if (!pick || !ready || gone || !roleGroup || noticeUp || pushUp) return null;

  const meta = { card: pick.card, variant: pick.variant, surface, role_group: roleGroup };
  const onLater = () => { sendEvent({ ...meta, event: 'later' }); setGone(true); };
  const onPrimary = async () => {
    sendEvent({ ...meta, event: 'click' });
    if (pick.variant === 'pwa') {
      setBusy(true);
      try { await install(); } finally { setBusy(false); }
    } else if (pick.url) {
      window.open(pick.url, '_blank', 'noopener');
    }
    setGone(true);
  };

  const who = roleGroup === 'client' ? 'client' : 'staff';
  let title = '';
  let desc = '';
  let cta = '';
  if (pick.card === 'desktop') {
    const key = pick.variant;   // app | pwa | switch
    title = t(`appNudge.desktop.${key}.title`);
    desc = t(`appNudge.desktop.${key}.desc`);
    cta = pick.variant === 'pwa' ? t('appNudge.desktop.pwa.cta') : t(`appNudge.desktop.cta.${pick.os}`);
  } else {
    title = t('appNudge.phone.title');
    if (pick.variant === 'store') {
      desc = t(`appNudge.phone.${who}.short`);
      cta = pick.beta ? t('appNudge.phone.cta.testflight') : t(`appNudge.phone.cta.${pick.os}`);
    } else {
      desc = t(`appNudge.phone.${who}.qr`);
    }
  }

  const qr = pick.variant === 'qr';
  return (
    <Root ref={rootRef} role="complementary" aria-label={title} data-testid="app-nudge"
      data-card={pick.card} data-variant={pick.variant} $qr={qr}>
      {qr
        ? <AppQrCode url={appDownloadUrl(isEn)} size={88} alt={t('appNudge.phone.qrAlt')} testId="app-nudge-qr" />
        : <Icon aria-hidden="true">{pick.card === 'desktop' ? <MonitorGlyph /> : <PhoneGlyph />}</Icon>}
      <Body>
        <Title>{title}</Title>
        <Desc>{desc}</Desc>
        {cta && (
          <CtaBtn type="button" onClick={onPrimary} disabled={busy} data-testid="app-nudge-cta">{cta}</CtaBtn>
        )}
      </Body>
      <CloseBtn type="button" onClick={onLater} aria-label={t('appNudge.later')} title={t('appNudge.later')} data-testid="app-nudge-later">×</CloseBtn>
    </Root>
  );
}

const MonitorGlyph = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="3" width="20" height="14" rx="2" /><line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" />
  </svg>
);
const PhoneGlyph = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="5" y="2" width="14" height="20" rx="2" /><line x1="12" y1="18" x2="12.01" y2="18" />
  </svg>
);

const Root = styled.div<{ $qr: boolean }>`
  position: fixed;
  /* ★ 우하단 도크 FAB(RightDock: right 20 / bottom 16 / 52×52) 위로 비켜선다 — bottom 16 이면 FAB 을 통째로 덮었다
     (2026-08-14 실측 5/5 페이지 도달 0). 80 = FAB top(68) + gap(12). 옛 PwaInstallBanner 규칙 그대로. */
  bottom: calc(80px + var(--pq-safe-bottom, 0px));
  right: 16px;
  z-index: 8500;
  display: grid;
  grid-template-columns: ${(p) => (p.$qr ? '88px' : '36px')} 1fr auto;
  gap: 12px;
  align-items: start;
  padding: 14px;
  background: #FFFFFF;
  border: 1px solid #E2E8F0;
  border-radius: 12px;
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.12);
  width: min(380px, calc(100vw - 32px));
  animation: pqNudgeUp 0.18s ease-out;
  @keyframes pqNudgeUp {
    from { transform: translateY(20px); opacity: 0; }
    to { transform: translateY(0); opacity: 1; }
  }
  /* 폰 폭은 InstallPromptBanner 하나만 */
  @media (max-width: 768px) { display: none; }
  /* 크게 보기·집중 편집 중에는 비킨다(2026-10-25 실측 1366) */
  body[data-focus-shell='1'] & { display: none; }
  /* 도크 퀵메뉴가 이 자리로 올라온다 */
  body[data-dock-open="1"] & { display: none; }
  /* 모달·드로어·다이얼로그 — 하단 버튼을 덮지 않는다 */
  body[data-overlay-open="true"] & { display: none; }
  body:has([aria-modal="true"]) & { display: none; }
  /* 입력 자리를 덮지 않는다(2026-10-20 1366 업무 설명란) */
  body:has([data-task-add-form]) & { display: none; }
  body:has(:is(input, textarea, [contenteditable="true"]):focus) & { display: none; }
  /* 다른 권유가 보이면 설치 카드가 양보한다(§A) — 알림 켜기 · 근무 시간 권유 · 시작 체크리스트 */
  body[data-push-prompt-visible='1'] & { display: none; }
  body:has([data-testid="work-hours-nudge"]) & { display: none; }
  body:has([data-testid="onboarding-checklist"]) & { display: none; }
`;
const Icon = styled.div`
  width: 36px; height: 36px;
  display: flex; align-items: center; justify-content: center;
  background: #F0FDFA; color: #0D9488; border-radius: 8px;
`;
const Body = styled.div`min-width: 0; display: flex; flex-direction: column; gap: 4px;`;
const Title = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A; line-height: 1.35;`;
const Desc = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.45;`;
const CtaBtn = styled.button`
  align-self: flex-start;
  margin-top: 6px;
  height: 32px; padding: 0 14px;
  background: #14B8A6; color: #FFFFFF; border: none; border-radius: 8px;
  font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover { background: #0D9488; }
  &:disabled { opacity: 0.6; cursor: default; }
`;
const CloseBtn = styled.button`
  width: 28px; height: 28px;
  background: transparent; border: none; cursor: pointer;
  color: #94A3B8; font-size: 1.125rem; line-height: 1;
  display: flex; align-items: center; justify-content: center;
  border-radius: 6px;
  &:hover { background: #F1F5F9; color: #0F172A; }
`;
