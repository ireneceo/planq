// 디바이스 알림 안내 — 모든 페이지 상단 (MainLayout 통합).
//   - default-off / granted-off / denied / iOS-not-pwa 표시
//   - granted-off: 자동 silent re-subscribe 시도 — 실패 시 명시 banner
//   - 닫기(×)는 이 기기에 영구 저장 — 1번째 × 뒤 14일 쉬고 한 번 더, 2번째 × 면 다시 안 뜬다
//     (2026-12-17 D54 · Irene «권고대로» · Fable 설계 docs/NOTICE_FATIGUE_DESIGN.md — 옛 «세션마다 다시(적극 유도)» 를 바꿈.
//      알림 권한은 기기에 딸린 것이라 기기 저장 · 다시 켜는 길은 설정 › 내 알림에만)
//   - 맥락 권유(2026-12-31) — 푸시가 꺼진 사람이 멘션을 놓쳤으면 같은 띠를 «나를 부른 메시지를 놓쳤어요» 로 띄운다. 새 띠가 아니라 **같은 2번** 안에서:
//     한 번 닫은 사람은 그 뒤에 놓친 멘션이 있으면 14일을 안 기다리고 남은 한 번을 쓴다 · 두 번 닫았으면 놓쳐도 안 뜬다
//   - 서비스 알림 띠(AnnouncementBanner)가 떠 있으면 양보한다(띠는 한 번에 하나)
//   - iOS Safari (PWA 아님) — push 자체 미지원이지만 사용자 안내 + "홈 화면에 추가" 유도
import { useState, useEffect, useRef } from 'react';
import ChromeLink from '../Tab/ChromeLink';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { usePushStatus } from '../../hooks/usePushStatus';
import { isNativeApp, nativePlatform, openAppNotificationSettings } from '../../services/native';
import { nativePushStatus } from '../../services/nativePush';
import { isIOSDevice } from '../../utils/device';
import { emitPushEnabledByUser } from '../../utils/pushEnabledEvent';
import { useBodyFlag } from '../../hooks/useBodyFlag';
import { usePhoneAppHere } from '../../hooks/useAppNudgeState';
import { useMissedMention } from '../../hooks/useMissedMention';
import { dismissSnoozed, recordDismiss, secondAskReady } from '../../utils/twoStrikeDismiss';

const SESSION_DISMISS_KEY = 'pq_push_prompt_dismiss_session';
const DISMISS_KEY = 'pq_push_prompt_dismiss';          // {n: 닫은 횟수, at: 마지막 닫은 시각}
/** 이 기기에서 닫아 둔 상태인가 — 2번 닫았으면 영구, 1번이면 14일(utils/twoStrikeDismiss). */
export function pushPromptSnoozed(now = Date.now()): boolean { return dismissSnoozed(DISMISS_KEY, now); }
const recordPushPromptDismiss = () => recordDismiss(DISMISS_KEY);
// 이 브라우저의 첫 세션에는 띄우지 않는다(웹) — 막 가입·초대 수락한 사람의 첫 화면에 주황 «알림이 꺼져/차단되어 있어요» 가
//   설치 카드·체험 카드와 겹쳐 «뭔가 고장났다» 로 읽혔다(2026-11-03 첫 길 점검 · Fable «한 번에 권유 하나»).
//   둘째 세션(탭을 닫고 다시 온 때)부터 종전대로 적극 유도한다. 앱(네이티브)은 그대로 — 앱을 깐 이유가 알림이다.
const FIRST_SEEN_KEY = 'pq_push_prompt_first_seen';
const FIRST_SESSION_KEY = 'pq_push_prompt_first_session';
function isFirstWebSession(): boolean {
  try {
    if (sessionStorage.getItem(FIRST_SESSION_KEY) === '1') return true;
    if (localStorage.getItem(FIRST_SEEN_KEY)) return false; // storage-ok: 알림 권한은 기기 단위 — 사람과 무관한 «이 기기에서 처음 본 때»
    localStorage.setItem(FIRST_SEEN_KEY, String(Date.now())); // storage-ok: 위와 같은 기기 단위 값
    sessionStorage.setItem(FIRST_SESSION_KEY, '1');
    return true;
  } catch { return false; }
}

// iOS Safari 비-PWA 감지 — push 미지원이지만 별도 안내 ("홈 화면에 추가 후")
function isIosNotPwa(): boolean {
  // 아이패드 데스크탑 모드(UA 가 맥)도 iOS 다 — 맥으로 보면 웹 푸시 켜기 띠가 떠서 눌러도 안 된다(utils/device).
  const isIos = isIOSDevice() && !/crios|fxios/i.test(navigator.userAgent);
  if (!isIos) return false;
  const standalone = window.matchMedia('(display-mode: standalone)').matches
    || (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return !standalone;
}

/** «알림 켜기 띠가 지금 보인다» 표식 — 설치 안내(폰 배너·설치 카드)가 이것을 보고 양보한다.
 *  ★ 2026-12-15 — 여태 이 표식을 **컴포넌트가 붙는 순간** 세웠다(08-25). 이 컴포넌트는 로그인한 웹 화면에 늘 붙어 있고
 *    알림이 이미 켜졌거나 닫았으면 아무것도 안 그리는데도 표식은 '1' 이라, 폰 설치 배너(InstallPromptBanner)가
 *    **늘 양보해 한 번도 안 떴다.** 이제 띠를 실제로 그리는 세 갈래 안에서만 세운다. */
function VisibleMark() {
  useEffect(() => {
    document.body.dataset.pushPromptVisible = '1';
    return () => { delete document.body.dataset.pushPromptVisible; };
  }, []);
  return null;
}

export default function PushPromptBanner() {
  const { t } = useTranslation('settings');
  const { status, refresh } = usePushStatus();
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try { return sessionStorage.getItem(SESSION_DISMISS_KEY) === '1' || pushPromptSnoozed(); } catch { return false; }
  });
  const noticeUp = useBodyFlag('serviceNoticeVisible');
  // 폰 브라우저 + 그 OS 앱을 쓰는 계정 → «앱으로 보기» 띠가 먼저다. null = 확인 중(번갈아 뜨지 않게 기다린다)
  const appHere = usePhoneAppHere();
  const appBandUp = useBodyFlag('appOpenBandVisible');
  const [firstSession] = useState<boolean>(() => !isNativeApp() && isFirstWebSession());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const iosNotPwa = isIosNotPwa();
  // ★ 디바이스 인지: 네이티브앱(Capacitor)은 웹 push 상태(usePushStatus)가 부정확 → 네이티브 OS 권한 기준.
  const native = isNativeApp();
  const [nativeStatus, setNativeStatus] = useState<'loading' | 'granted' | 'denied' | 'prompt' | 'unknown'>('loading');
  useEffect(() => {
    if (!native) return;
    let alive = true;
    nativePushStatus().then((s) => { if (alive) setNativeStatus(s); }).catch(() => { if (alive) setNativeStatus('unknown'); });
    return () => { alive = false; };
  }, [native]);

  const pushOff = native ? (nativeStatus === 'denied' || nativeStatus === 'prompt') : (status === 'default-off' || status === 'denied');
  const missedAt = useMissedMention(pushOff && !firstSession);
  const [sessionHidden, setSessionHidden] = useState<boolean>(() => {
    try { return sessionStorage.getItem(SESSION_DISMISS_KEY) === '1'; } catch { return false; }
  });
  const askAgain = missedAt !== null && !sessionHidden && secondAskReady(DISMISS_KEY, missedAt);

  const nativeEnable = async () => {
    setBusy(true); setErr(null);
    const { subscribe } = await import('../../services/push'); // 네이티브면 registerNative(APNs/FCM)
    const r = await subscribe();
    setBusy(false);
    if (r.ok) { setNativeStatus('granted'); await refresh(); emitPushEnabledByUser(); } // 사람이 직접 켰다 → 근무 시간 권유(한 번)
    else setErr(t('pushPrompt.errMsg', '알림 켜기 실패: {{r}}', { r: r.reason || '' }) as string);
  };
  // × — 횟수를 세고 이 탭에서도 내린다. sessionHidden 까지 바꿔야 «한 번 더» 로 다시 뜬 띠(dismissed 가 이미 true)가 사라진다.
  const dismiss = () => { recordPushPromptDismiss(); setDismissed(true); setSessionHidden(true); };

  // ★ 네이티브 자가복구 — OS 권한이 granted 여도 **서버에 토큰이 없으면 알림은 안 온다.**
  //   웹에는 아래 granted-off 복구가 있는데 네이티브에는 없었다: usePushStatus 는 웹 Push API 기준이라
  //   Capacitor WebView 에서 'unsupported' 로 떨어지고, 네이티브 분기는 granted 면 배너를 숨기고 끝이었다.
  //   실측 2026-09-02(운영): iOS 앱 로그인 사용자 2명 중 apns 구독 보유는 1명, 마지막 등록 8/25.
  //   등록이 한 번 실패한 사용자는 영영 복구되지 않는다 — 앱을 만든 이유가 iOS 알림이었다.
  //   registerNative 는 멱등(같은 토큰이면 갱신)이라 세션당 1회 조용히 재등록한다. 권한이 이미
  //   granted 일 때만 부르므로 사용자에게 프롬프트가 다시 뜨지 않는다.
  const nativeHealedRef = useRef(false);
  useEffect(() => {
    if (!native || nativeStatus !== 'granted' || nativeHealedRef.current) return;
    nativeHealedRef.current = true;
    (async () => {
      const { subscribe } = await import('../../services/push');
      const r = await subscribe({ auto: true }).catch(() => ({ ok: false }));
      if (r && r.ok) await refresh();
    })();
  }, [native, nativeStatus, refresh]);

  // N+72-6 — granted-off (OS 권한 OK + browser sub 없음) 자동 silent re-subscribe
  // 사용자가 명시 "지금 켜기" 누르지 않아도 자동 복구 (1회 시도)
  useEffect(() => {
    if (status !== 'granted-off') return;
    (async () => {
      const { subscribe } = await import('../../services/push');
      // 자동 경로 — «이 기기 알림 끔»(맥 앱 갈아타기 E18)이면 되살리지 않는다
      const r = await subscribe({ auto: true });
      if (r.ok) await refresh();  // banner 자동 사라짐
    })();
  }, [status, refresh]);

  if ((dismissed && !askAgain) || firstSession || noticeUp || appBandUp || appHere === null) return null;

  // ★ 네이티브앱: OS 권한 기준으로 표시 (웹 문구/상태 사용 안 함).
  if (native) {
    if (nativeStatus === 'loading' || nativeStatus === 'granted') return null; // 허용됨/판정중 → 숨김
    const denied = nativeStatus === 'denied';
    return (
      <Banner role="status" data-pq-writing-hide="" data-testid="push-prompt">
        <VisibleMark />
        <BellIcon>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>
          </svg>
        </BellIcon>
        <Body>
          <Title data-missed={missedAt !== null || undefined}>{missedAt !== null ? t('pushPrompt.missedTitle') as string : denied
            ? t('pushPrompt.nativeDeniedTitle', { defaultValue: '알림이 꺼져 있어요' }) as string
            : t('pushPrompt.title', '디바이스 알림이 꺼져 있어요') as string}</Title>
          <Desc>{denied
            ? t('pushPrompt.nativeDeniedDesc', { defaultValue: '기기 설정 > PlanQ > 알림에서 허용해주세요. 소리가 안 들리면 같은 화면의 "사운드" 도 함께 켜주세요.' }) as string
            : missedAt !== null ? t('pushPrompt.missedDesc') as string
            : t('pushPrompt.desc', 'PlanQ 를 안 보고 있을 때도 새 메시지·업무 알림을 받으려면 켜주세요.') as string}</Desc>
          {err && <Err>{err}</Err>}
        </Body>
        {/* ★ 2026-09-07 (Irene: "알림설정으로 유도하는 거 봤어?") — 거부된 뒤에는 앱이 다시 물어볼 수
            없다(iOS 는 창조차 안 뜬다). 글로만 "설정에서 허용해주세요" 라고 두면 사용자가 설정 앱을
            뒤져야 한다. iOS 는 그 화면으로 바로 보낸다. 못 여는 플랫폼에서는 **버튼을 만들지 않고**
            경로를 글로 남긴다(눌러도 아무 일 없는 버튼 금지). */}
        {denied ? (
          nativePlatform() === 'ios' && (
            <CtaBtn type="button" disabled={busy} onClick={async () => {
              const ok = await openAppNotificationSettings();
              if (!ok) setErr(t('pushPrompt.openSettingsFailed', { defaultValue: '설정을 열지 못했습니다. 기기 설정 > PlanQ > 알림에서 켜주세요.' }) as string);
            }}>
              {t('pushPrompt.openSettings', { defaultValue: '설정 열기' }) as string}
            </CtaBtn>
          )
        ) : (
          <CtaBtn type="button" onClick={nativeEnable} disabled={busy}>
            {busy ? t('pushPrompt.enabling', '켜는 중…') as string : t('pushPrompt.enable', '지금 켜기') as string}
          </CtaBtn>
        )}
        <CloseBtn type="button" data-testid="push-prompt-close" onClick={dismiss} aria-label={t('common.close', '닫기') as string}>×</CloseBtn>
      </Banner>
    );
  }

  // iOS PWA 안 + push 안 됨 (default-off / granted-off) — 둘 다 banner 노출
  if (iosNotPwa && appHere) return null;   // 앱을 이미 쓴다 — 알림은 앱이 받는다. «홈 화면에 추가» 를 시키지 않는다
  if (iosNotPwa && status !== 'denied') {
    // iOS Safari (PWA 아님) — "홈 화면에 추가" 유도 banner
    return (
      <Banner role="status" data-pq-writing-hide="" data-testid="push-prompt">
        <VisibleMark />
        <BellIcon>📱</BellIcon>
        <Body>
          <Title>{t('pushPrompt.iosTitle', { defaultValue: 'iPhone·iPad 알림은 PlanQ 앱 설치 후 가능' }) as string}</Title>
          <Desc>{t('pushPrompt.iosDesc', { defaultValue: 'Safari 하단 공유 버튼 → "홈 화면에 추가" → 추가된 PlanQ 앱에서 알림이 작동해요' }) as string}</Desc>
        </Body>
        <CloseBtn type="button" data-testid="push-prompt-close" onClick={dismiss} aria-label={t('common.close', { defaultValue: '닫기' }) as string}>×</CloseBtn>
      </Banner>
    );
  }
  // 이 배너가 실제로 보이는 동안만 플래그를 세운다 — 설치 배너(InstallPromptBanner)가 이걸 보고 양보한다.
  //   ★ 훅은 항상 같은 순서로 호출돼야 하므로 early return 위에 둔다(feedback_hooks_after_early_return).
  if (status === 'loading' || status === 'unsupported' || status === 'granted-on') return null;
  // granted-off 자동 silent subscribe 시도 중 — banner 안 보임 (사용자 noise 차단)
  if (status === 'granted-off') return null;

  // 설정으로 가는 링크는 «닫기» 가 아니다 — 이번 탭에서만 비킨다(횟수에 안 센다)
  const hideForSession = () => {
    try { sessionStorage.setItem(SESSION_DISMISS_KEY, '1'); } catch { /* */ }
    setDismissed(true); setSessionHidden(true);
  };

  const handleEnable = async () => {
    setBusy(true); setErr(null);
    const { subscribe } = await import('../../services/push');
    const r = await subscribe();
    setBusy(false);
    if (r.ok) {
      await refresh();
      emitPushEnabledByUser(); // 사람이 직접 켰다 → 근무 시간 권유(한 번) — 위 자동 복구 두 곳은 쏘지 않는다
    } else {
      setErr(t('pushPrompt.errMsg', '알림 켜기 실패: {{r}}', { r: r.reason || '' }) as string);
    }
  };

  const isDenied = status === 'denied';

  return (
    <Banner role="status" data-pq-writing-hide="" data-testid="push-prompt">
        <VisibleMark />
      <BellIcon>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
          <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
        </svg>
      </BellIcon>
      <Body>
        <Title data-missed={missedAt !== null || undefined}>
          {missedAt !== null ? t('pushPrompt.missedTitle') : isDenied
            ? t('pushPrompt.deniedTitle', '디바이스 알림이 차단되어 있습니다')
            : t('pushPrompt.title', '디바이스 알림이 꺼져 있어요')}
        </Title>
        <Desc>
          {isDenied
            ? t('pushPrompt.deniedDesc', '브라우저 사이트 설정에서 알림을 "허용" 으로 변경하면 받을 수 있습니다.')
            : missedAt !== null ? t('pushPrompt.missedDesc')
            : t('pushPrompt.desc', 'PlanQ 를 안 보고 있을 때도 새 메시지·업무 알림을 받으려면 켜주세요.')}
        </Desc>
        {err && <Err>{err}</Err>}
      </Body>
      {!isDenied && (
        <CtaBtn type="button" onClick={handleEnable} disabled={busy}>
          {busy ? t('pushPrompt.enabling', '켜는 중…') : t('pushPrompt.enable', '지금 켜기')}
        </CtaBtn>
      )}
      <SettingsLink to="/business/settings/notifications" onClick={hideForSession}>
        {t('pushPrompt.settings', '알림 설정')}
      </SettingsLink>
      <CloseBtn type="button" data-testid="push-prompt-close" onClick={dismiss} aria-label={t('common.close', '닫기') as string}>×</CloseBtn>
    </Banner>
  );
}

const Banner = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  padding: 12px 14px;
  background: #FFF7ED;
  border: 1px solid #FED7AA;
  border-radius: 10px;
  margin-bottom: 16px;
  position: relative;
  /* 데스크탑: 한 줄 (아이콘·본문·CTA·설정·닫기) */
  @media (min-width: 641px) { flex-wrap: nowrap; }
  /* 모바일: 컴팩트 — 아이콘+제목 한 줄, 설명 숨김, 버튼은 작게(full-width 강제 제거).
     넛지 유지하되 콘텐츠 잠식 최소화 (~180px→~90px). */
  @media (max-width: 640px) {
    padding: 10px 40px 10px 12px;
    margin-bottom: 12px;
    gap: 8px;
  }
  /* ★ #406 (2026-09-04) — 한 번 더 조인다. 폰 실측에서 이 배너가 **78px** 를 먹고 있었고,
     메일 화면은 헤더 56 + 배너 78 + 패널헤더 56 + 탭 43 + 검색·필터 52 를 지나야 첫 메일이 나왔다
     (667px 중 285px). Irene: "정작 중요한 메일 내용 나오는 영역이 좁아."
     넛지 자체는 남긴다 — 아이폰 웹에서는 앱을 깔아야 알림이 오고, 그것을 알릴 자리가 여기뿐이다.
     대신 아이콘과 여백만 줄여 한 줄 높이로 만든다(78 → 약 52). 문구·동작·닫기는 그대로다. */
  @media (max-width: 640px) {
    padding: 8px 36px 8px 10px;
    margin-bottom: 8px;
  }
  /* 키보드가 올라온 동안에는 숨긴다 — 인플로우 배너가 세로를 먹으면 입력칸이 밀려난다(CLAUDE.md §17,
     InstallPromptBanner 와 같은 계약). #436 메일 답장에서 이 배너가 보이는 영역 337 중 52 를 먹고 있었다. */
  @media (max-width: 768px) {
    body[data-keyboard-up='1'] & { display: none; }
  }
  /* 공유 받기 화면에선 숨긴다 — 폰에서 «어디로 보낼까» 가 크롬(헤더·배너·제목 180px) 아래로 밀렸다(2026-10-16 Fable UX). */
  body[data-share-receive='1'] & { display: none; }
`;
const BellIcon = styled.div`
  width: 36px; height: 36px; flex-shrink: 0;
  /* #406 — 폰에서는 아이콘 상자를 없애고 글자 앞의 이모지처럼 흘린다.
     px 높이를 새로 박지 않는다 — 컨트롤 높이 토큰(36/40/44) 밖의 숫자가 늘면 가드가 잡고,
     그 숫자가 늘어나는 것을 막는 것이 그 가드의 일이다. 여긴 누르는 것이 아니라 표시다. */
  @media (max-width: 640px) {
    width: auto; height: auto; padding: 0;
    background: none; border-radius: 0;
    font-size: 1rem; line-height: 1;
  }
  display: flex; align-items: center; justify-content: center;
  background: #FFEDD5;
  color: #C2410C;
  border-radius: 8px;
`;
const Body = styled.div`
  min-width: 0; flex: 1 1 auto;
  display: flex; flex-direction: column; gap: 2px;
`;
const Title = styled.div`font-size: 0.8125rem; font-weight: 700; color: #9A3412; line-height: 1.3;
  @media (max-width: 640px) { font-size: 0.78125rem; }`;
const Desc = styled.div`font-size: 0.75rem; color: #7C2D12; line-height: 1.4;
  /* ★ 폰에서는 설명을 접는다 — 3줄짜리 안내가 화면 상단 250px 를 먹어 정작 페이지가 안 보였다
     (2026-08-25 실측 스크린샷). 제목과 버튼만 남기면 ~90px 로 줄어든다.
     내용은 '알림 설정' 링크에서 그대로 볼 수 있다. */
  @media (max-width: 640px) { display: none; }`;
const Err = styled.div`font-size: 0.6875rem; color: #B91C1C; margin-top: 4px;`;
const CtaBtn = styled.button`
  height: 32px; padding: 0 14px;
  background: #14B8A6; color: #FFFFFF; border: none; border-radius: 8px;
  font-size: 0.75rem; font-weight: 600; cursor: pointer;
  transition: background 0.15s;
  &:hover:not(:disabled) { background: #0D9488; }
  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;
const SettingsLink = styled(ChromeLink)`
  height: 32px; padding: 0 12px;
  display: inline-flex; align-items: center;
  background: transparent; color: #9A3412;
  border: 1px solid #FED7AA; border-radius: 8px;
  font-size: 0.75rem; font-weight: 600; text-decoration: none;
  transition: background 0.15s;
  &:hover { background: #FFEDD5; }
`;
const CloseBtn = styled.button`
  /* touch-target-44: 폰 터치 타깃 (theme/tokens CONTROL.touchMin). 데스크탑 크기는 그대로. */
  @media (max-width: 640px) { min-width: 44px; min-height: 44px; }

  width: 28px; height: 28px; flex-shrink: 0;
  background: transparent; border: none; cursor: pointer;
  color: #C2410C; font-size: 1.125rem; line-height: 1;
  display: flex; align-items: center; justify-content: center;
  border-radius: 4px;
  &:hover { background: #FED7AA; }
  /* 모바일: 오른쪽 끝에 세로 가운데로 (본문/버튼 흐름에서 빠짐).
     ★ 2026-10-09 — top:8px 이면 44px 터치 상자가 한 줄짜리 배너(약 36px)보다 커서 × 가 아래 테두리에 걸쳐 보였다. */
  @media (max-width: 640px) { position: absolute; top: 50%; right: 0; transform: translateY(-50%); }
`;
