import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { installCrashTrail } from './utils/crashTrail'
import './i18n'
import './index.css'
// 글씨 크기 배율 — 첫 페인트 전에 적용해야 글자가 커지며 튀지 않는다.
import { initFontScale } from './services/fontScale'
import { captureFirstTouch } from './services/firstTouch'
import App from './App.tsx'
import { healStrayPopoutMark, seedTabPinFromBootUrl } from './utils/popout'
import { bindPermissionSync } from './services/push.ts'
import { isNativeApp, isDesktopApp, nativePlatform } from './services/native'
import { isIOSDevice } from './utils/device';
import { installSearchEnterBlur } from './utils/searchEnterBlur';

// 검색칸 엔터 = 화면 키보드 내리기 (앱 전체 한 곳 — utils/searchEnterBlur 머리말)
installSearchEnterBlur();

// iOS 입력 자동확대 끄기 (운영 #435, 2026-09-28).
//   Irene: *"업무상세를 입력하려고 하니 입력창이 확대되고 위아래 제대로 안보여 … 확대된 채로 다른 모든
//   페이지가 확대되어서 레이아웃 다 망가졌더라."*
//   index.css 의 «폰 입력칸 1rem» 규칙은 input·textarea·select 만 덮는다. 업무 설명·결과물(TipTap)은
//   contenteditable 이라 그 밖이었고, 태블릿 폭(>640px)도 밖이었다. iOS 는 확대한 뒤 스스로 되돌리지 않는다.
//   → **iOS 에만** maximum-scale=1. iOS 10+ Safari 는 이 값을 손가락 확대에는 적용하지 않고 포커스
//     자동확대에만 적용한다(접근성 유지). Android 는 이 값이 손가락 확대까지 막으므로 건드리지 않는다
//     (2026-08-30 에 그 이유로 걷어냈다 — Android 는 1rem 규칙이 계속 맡는다).
{
  const isIOS = isIOSDevice();
  const vp = document.querySelector('meta[name="viewport"]');
  if (isIOS && vp && !/maximum-scale/.test(vp.getAttribute('content') || '')) {
    vp.setAttribute('content', `${vp.getAttribute('content')}, maximum-scale=1`);
  }
}

// Service Worker 등록 — Push 알림 + Share Target POST + PWA install 모두 SW 필요.
// updateViaCache:'none' — 브라우저가 sw.js 자체를 캐시하지 않게 강제 (옛 SW 잔류 방지).
// 새 SW 가 install 되면 activate 단계에서 모든 client 자동 navigate (옛 chunk 잔재 정리).
// 네이티브 앱(Capacitor)에서는 SW 를 등록하지 않는다: iOS WKWebView 는 SW 미지원이라 자연 skip
// 되지만 Android WebView 는 SW 를 지원하므로 명시 가드 필요(MOBILE_APP_DESIGN §6.6). 네이티브는
// 웹 푸시 대신 APNs/FCM(Phase 2) 을 쓰고, 빌드 갱신은 remote URL 로 자동 반영된다.
// 데스크탑 앱(Electron)도 등록하지 않는다 — 웹 푸시가 안 되고(알림은 소켓 → OS 알림), 옛 SW 가 옛 화면 조각을
//   불러 «Something went wrong» 이 나던 PWA 불편을 껍데기에서 없앤다(docs/DESKTOP_APP_DESIGN.md §3-6).
if (!isNativeApp() && !isDesktopApp() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((reg) => {
      // 30분 주기 update 체크 — 새 SW 발견 시 install→activate 자동 진행
      setInterval(() => { reg.update().catch(() => {}); }, 30 * 60 * 1000);
    }).catch(() => { /* silent */ });
  });
}

// 알림 권한 동기화 — focus 복귀 시 OS 권한 OFF 면 backend 의 좀비 endpoint 자동 정리.
// 웹 푸시 전용 로직이라 네이티브 앱에서는 skip (네이티브 푸시는 Phase 2 nativePush 가 담당).
if (!isNativeApp() && !isDesktopApp()) {
  bindPermissionSync();
}

// 네이티브 앱 부트스트랩 — 상태바 스타일(흰 배경 + 어두운 글자). 웹/PWA 에는 영향 0.
if (isNativeApp()) {
  // `pq-native` — WKWebView/Android WebView 전용 CSS 훅. 웹·PWA 에는 절대 붙지 않는다.
  //   WebView 는 브라우저와 달리 주소창이 없고 contentInset 을 스스로 조정해,
  //   100dvh 가 실제 가시영역보다 몇 px 커지는 순간 body 가 스크롤 가능해지고
  //   iOS 고무줄(bounce) 이 발동한다 — 사용자에겐 "화면이 위아래로 흔들림" 으로 보인다.
  document.documentElement.classList.add('pq-native');
  // 알림 탭 리스너를 부팅 즉시 — 콜드 스타트(앱 꺼진 상태 탭)에서 링크가 유실되지 않게.
  import('./services/nativePush').then(({ bindNativePushTapEarly }) => { void bindNativePushTapEarly(); }).catch(() => {});
  // ★ 이 앱 빌드가 실제로 화면 끝까지 그리는가(edge-to-edge)를 **재서** 판단한다.
  //   capacitor.config 의 contentInset 은 앱에 컴파일돼 들어가므로, 서버가 내려주는 이 JS 는
  //   구버전 앱(contentInset:'automatic')에서도 돌아간다. 그 앱은 WebView 가 이미 상태바 아래로
  //   밀려 있어서, CSS 가 safe-area 를 또 더하면 "헤더 위 여백만 두꺼워진다"(2026-08-25 실기기).
  //   화면 높이와 뷰포트 높이 차이가 크면 = 아직 인셋된 구버전 → safe-area 보정을 0 으로 끈다.
  //   새 빌드(contentInset:'never')에서는 둘이 같아져 보정이 정상 적용된다.
  //   ★ 2026-09-01 — **한 번만 재고, 켜지기만 하던 것을 고쳤다.** (Irene: "모바일 알림에서
  //     메일보기 누르면 헤더가 올라간 상태로 열리고, 하단 푸터 아래 여백이 넓다")
  //     옛 코드는 모듈 로드 시점에 딱 한 번 재고 `add` 만 했다. 그런데 이 측정이 가장
  //     못 믿을 순간이 바로 **알림 탭으로 인한 콜드 스타트**다 — WKWebView 가 레이아웃을
  //     마치기 전이면 innerHeight 가 실제보다 작게 나오고, 그러면 inset 이 커져
  //     `pq-native-inset` 이 붙는다. 그 클래스는 `--pq-safe-top/bottom` 을 0 으로 만들어
  //     **헤더가 상태바 자리를 양보하지 않게** 한다 = "헤더가 올라간 상태로 열린다".
  //     한 번 붙으면 떼는 코드가 없어 그 세션 내내 그대로였다.
  //     가로/세로 전환도 같은 사고를 냈다 — 가로에서는 screen.height 와 innerHeight 차이가
  //     원래 크므로 무조건 붙었다.
  //   조치: ①레이아웃이 자리잡은 뒤에 재고 ②orientationchange·resize 때 다시 재고
  //        ③조건이 아니면 **뗀다**(자기 교정) ④키보드가 올라온 동안에는 판단하지 않는다
  //        (innerHeight 가 줄어 있어 오판의 원인이 된다).
  //   조건이 정상인 기기에서는 결과가 옛 코드와 같다 = 회귀 0.
  const syncNativeInset = () => {
    try {
      // ★ 이 판정은 **iOS 전용**이다 (2026-09-06 실기기: 갤럭시 탭 A8).
      //   안드로이드에서는 상태바만 오버레이되고 **하단 내비게이션 바(48dp)는 창을 밀어낸다.**
      //   그래서 screen.height - innerHeight ≈ 48 > 20 이 **항상** 성립해 `pq-native-inset` 이
      //   붙었고, 그 클래스가 `--pq-safe-top` 을 0 으로 만들어 **상단 보정이 통째로 지워졌다.**
      //   Irene: "바뀐게 없어" — 코드는 배포됐는데 이 한 줄이 매번 무효화하고 있었다.
      //   원래 목적(옛 iOS 빌드가 contentInset:'automatic' 이라 이미 인셋된 경우)은 iOS 뿐이다.
      if (nativePlatform() !== 'ios') return;
      if (document.body && document.body.getAttribute('data-keyboard-up') === '1') return;
      const screenH = window.screen && window.screen.height ? window.screen.height : 0;
      const innerH = window.innerHeight;
      if (!screenH || !innerH) return;   // 아직 못 잴 때는 **판단을 미룬다** (기본=보정 적용)
      const inset = screenH - innerH;
      document.documentElement.classList.toggle('pq-native-inset', inset > 20);
    } catch { /* 접근 불가 — 기본(보정 적용) 유지 */ }
  };
  syncNativeInset();
  requestAnimationFrame(() => requestAnimationFrame(syncNativeInset));   // 첫 레이아웃 뒤 재측정
  window.addEventListener('orientationchange', () => setTimeout(syncNativeInset, 300));
  window.addEventListener('resize', () => setTimeout(syncNativeInset, 150));
  // ★ 안드로이드 표식 — CSS 가 안전영역을 **직접 채워야** 한다 (2026-09-06 운영, Irene 태블릿:
  //   "상단 디바이스 표시 날짜 같은게 우리 헤더라 바로 붙어버려. 세로 가로 다").
  //   안드로이드 WebView 는 `env(safe-area-inset-top)` 을 **디스플레이 컷아웃에만** 채운다 —
  //   노치 없는 태블릿에서는 0 이다. 그런데 targetSdk 36(Android 15+)은 edge-to-edge 가
  //   강제라 콘텐츠가 상태바 밑으로 들어간다. iOS 는 safe-area 가 채워져 안 보이던 문제다.
  //   → 안드로이드에서는 우리가 **상태바 높이(24dp 표준)** 를 하한으로 깐다. 컷아웃이 더 크면
  //     max() 가 그쪽을 쓴다. WebView 가 이미 인셋된 기기는 syncNativeInset 이
  //     `pq-native-inset` 을 붙여 0 으로 되돌리므로 **이중 여백이 생기지 않는다.**
  try {
    if (nativePlatform() === 'android') document.documentElement.classList.add('pq-android');
  } catch { /* 판정 불가 — 기본(iOS 계약) 유지 */ }
  import('@capacitor/status-bar').then(({ StatusBar, Style }) => {
    // overlay=true — 상태바가 WebView 위에 겹친다. contentInset:'never' 와 한 쌍(edge-to-edge).
    //   이래야 헤더의 teal 이 상태바 뒤까지 이어지고 흰 띠가 사라진다.
    StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
    // Style.Dark = 어두운 배경용(흰 글자). 우리 헤더는 #115E59 진한 teal 이라 흰 글자가 맞다.
    StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
  }).catch(() => {});
}

// N+31 — 글로벌 viewport sync. visualViewport.height 를 --vvh CSS var 로 즉시 sync.
// 옛 코드는 ChatPanel useEffect 안에서만 sync 했음 → 첫 paint race + 다른 페이지에서 --vvh 부재.
// 글로벌로 옮겨 모든 페이지가 진입 직후부터 정확한 viewport 사용. iOS PWA standalone 의
// 100dvh 지연 회귀 + body(정적 layout viewport) 와 자식(동적 vvh) 불일치 차단.
if (typeof window !== 'undefined' && window.visualViewport) {
  const vv = window.visualViewport;
  // ★ 2026-10-12 — 폰만이 아니라 **터치 태블릿**(아이패드·안드로이드 태블릿)도 화면 키보드 기기다.
  //   (Irene: "아이패드에서 수정/컨펌요청 입력하는데 키보드가 올라오고 이상한 공간이 키보드 위에 또 생겨서
  //    입력할 수가 없어 … 태블릿 피씨 아이패드, 안드로이드 다")
  //   여태 키보드 보정(유령 스크롤 되돌리기·가려진 입력 올리기·캐럿 추적)과 index.css 의 앱 셸 고정이
  //   전부 (max-width:768px) 게이트라 태블릿(폭 810~1366)은 하나도 받지 못했다. 그래서 키보드가 뜨면
  //   iOS·안드로이드 크롬이 보이는 영역을 아래로 민 만큼(offsetTop) 화면이 위로 올라가고, --vvh 로 줄어든
  //   패널·셸의 바닥이 키보드 위에서 그만큼 떠서 **빈 띠**가 됐다. 폰은 이 보정을 받아 멀쩡했다.
  //   판정은 «손가락이 주 포인터인가»(pointer: coarse) — 폭이 아니다. 데스크탑 마우스(fine)는 종전 그대로.
  //   index.css 의 같은 쿼리와 **같은 문자열**이어야 한다(한쪽만 넓히면 셸은 안 고정되고 보정만 돈다).
  const mq = window.matchMedia('(max-width: 768px), (pointer: coarse)');
  const coarse = window.matchMedia('(pointer: coarse)');
  // 키보드 판정 안정 기준 높이. iOS PWA standalone 은 키보드 up 시 innerHeight 자체가
  // 줄어드는 경우가 있어 (실측 VVDIAG: iH 793→417) live innerHeight 로 isUp 판정하면
  // 오판. orientation/툴바 복귀로만 갱신되는 최대값을 기준으로 사용.
  let fullH = window.innerHeight;
  // ★ 성능 — 값이 "바뀔 때만" 쓴다.
  //   :root 의 CSS 변수를 건드리면 문서 전체 스타일이 재계산된다. 이 update() 는
  //   visualViewport 의 scroll 마다 불리는데, 네이티브 WebView 는 고무줄 때문에 스크롤이
  //   초당 수십 번 발생한다 → 같은 값을 계속 다시 써서 재계산 폭풍이 됐다
  //   ("쓸수록 느려진다", 2026-08-25 iOS 앱 실측). 같은 값이면 아무것도 하지 않는다.
  let lastVvh = -1;
  let lastKb = -1;
  let lastVvTop = -1;
  let touching = false;
  window.addEventListener('touchstart', () => { touching = true; }, { passive: true });
  // ★ 2026-10-23 — 손을 뗀 순간 **한 번 더** 되돌린다 (Irene: "아이폰에서 상단 서브페이지들이 다 가려져.
  //   메인헤더에 가려졌어" → 잠시 뒤 "지금 또 괜찮아").
  //   iOS 가 문서를 밀어 올리는(유령 스크롤) 순간 손가락이 화면에 닿아 있으면 아래 보정은 건너뛰고,
  //   다시 부를 사건(visualViewport scroll/resize)이 올 때까지 **문서가 밀린 채** 남았다 — 고정된 앱 머리줄 밑으로
  //   페이지 머리줄·서브헤더가 들어가 가려진다. 다음 키보드·스크롤 사건에 저절로 풀려 «잠시 오류» 로 보였다.
  const settleAfterTouch = () => { touching = false; requestAnimationFrame(() => maybeFixPhantomScroll()); };
  window.addEventListener('touchend', settleAfterTouch, { passive: true });
  window.addEventListener('touchcancel', settleAfterTouch, { passive: true });

  // ★ 2026-08-27 — **IME 조합 중에는 뷰포트를 건드리지 않는다.** (운영 #299 · #389)
  //   증상: 한글을 치면 자모가 따로 찍힌다 — "노션이나 슬랙" → "ㄴㅗㅅㅕㄴㅇㅣㄴㅏ ㅅㅡㄹㄹㅐㄱ".
  //   원인: iOS 는 조합이 열려 있는 동안 visualViewport 의 scroll/resize 를 계속 쏜다.
  //     그때마다 아래 maybeFixPhantomScroll 이 window.scrollTo(0,0) 을 부르고,
  //     **WebKit 은 스크롤이 일어나면 열려 있던 조합을 취소한다** → 자모가 낱개로 확정된다.
  //   반증: 조합 한복판에 scrollTo 를 넣은 검사기가 신고와 똑같은 문자열을 재현했다
  //     (`scripts/e2e/canary-hangul-ime.js`, 양성 대조군과 같은 출력).
  //   데스크탑 브라우저는 조합 중 visualViewport 이벤트를 안 쏘므로 **웹에서는 재현되지 않는다** —
  //   그래서 한 달 동안 "재현이 안 되는 신고" 로 남아 있었다.
  //   조치: 조합이 열려 있는 동안 스크롤 보정을 미루고, 조합이 끝나면 한 번만 실행한다
  //   (보정 자체를 없애면 아이폰 유령 스크롤 회귀가 돌아온다 — 미루는 것이지 버리는 것이 아니다).
  let composing = false;
  document.addEventListener('compositionstart', () => { composing = true; }, true);
  document.addEventListener('compositionend', () => {
    composing = false;
    // 조합 중 밀린 보정을 여기서 한 번 갚는다.
    requestAnimationFrame(() => { maybeFixPhantomScroll(); ensureFocusedVisible(); });
  }, true);
  // ★ 2026-11-02 — «글 쓰는 중» 표식 <html data-pq-compose> (index.css «글 쓰는 중» 블록이 읽는다 · Fable 설계 판정).
  //   Irene: "아이패드에서 가로사이즈로 보면 문서 편집을 할 수가 없어 … 헤더가 온갖게 다 있어서 편집화면이 너무 적어".
  //   여태 «키보드가 뜨면 접기» 는 폰 폭(≤768) CSS 에만 있어 아이패드 가로(1180)는 보정만 받고 접기를 못 받았다 —
  //   키보드 뒤 보이는 415px 를 탭줄·배너·제목·분류 줄·서식 도구가 다 먹어 글 쓰는 칸이 0 이었다(실측).
  //   판정 = 화면 키보드가 떴다 ∧ 포커스가 편집기 안 ∧ (폰 폭 ∨ 보이는 높이 < 560). 폭·포인터로 태블릿을 가르지 않는다.
  //   하드웨어 키보드(단축키 줄만)는 data-keyboard-up 이 안 켜지므로 그대로다. 채팅 입력줄은 편집기 표식이 없다.
  //   값이 둘이다(Fable 완료 검증 FAIL 반영): 'editor' = 본문 편집기 안 · 'field' = 쓰기 영역의 다른 칸(메일 받는 사람·제목, 문서 제목).
  //   메일 머리 칸은 'editor' 일 때만 접는다 — 받는 사람을 쓰는 중에 제목 칸이 사라지면 다음 칸으로 갈 수 없다.
  const EDITOR_SEL = '[data-pq-editor-wrap], .pq-rich-editor, [data-pq-editor]';
  const WRITING_SEL = '[data-pq-writing]';
  const phoneW = window.matchMedia('(max-width: 768px)');
  let kbUp = false;
  let crampedRetries = 0;
  let composeOn = '';
  function syncCompose() {
    const ae = document.activeElement as HTMLElement | null;
    const canClosest = !!(ae && typeof ae.closest === 'function');
    const kind = canClosest && ae!.closest(EDITOR_SEL) ? 'editor' : (canClosest && ae!.closest(WRITING_SEL) ? 'field' : '');
    // 높이 문턱 640 — 아이패드 13″ 가로(키보드 뒤 약 590~600)도 들어오고, 세로(850 이상)는 그대로 둔다.
    const on = (mq.matches && kbUp && kind && (phoneW.matches || vv.height < 640)) ? kind : '';
    if (on === composeOn) return;
    composeOn = on;
    crampedRetries = 0;
    if (on) document.documentElement.setAttribute('data-pq-compose', on);
    else document.documentElement.removeAttribute('data-pq-compose');
    // 접힌 뒤(또는 펴진 뒤) 레이아웃이 바뀌었으니 캐럿을 한 번 다시 본다.
    requestAnimationFrame(() => requestAnimationFrame(() => ensureFocusedVisible(0)));
  }
  // 키보드 크기 변화가 멈춘 뒤 한 번 캐럿을 본다 — 여태 focusin·타이핑 때만 봐서, 키보드가 다 올라온 뒤
  //   캐럿이 키보드 뒤에 있다가 첫 키 입력에 한꺼번에 ~360px 뛰었다(실측 «첫 Enter 점프»).
  let settleTimer = 0;
  const settleAfterResize = () => {
    if (settleTimer) window.clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => { settleTimer = 0; ensureFocusedVisible(0); }, 80);
  };
  const update = () => {
    if (window.innerHeight > fullH) fullH = window.innerHeight;
    // 비율만 보면 큰 태블릿(아이패드 프로 세로 1366)은 키보드가 떠도 70% 를 안 넘는다 — 터치 기기는
    //   줄어든 높이(150px 넘게)로도 판정한다. 하드웨어 키보드의 단축키 줄(약 55~70px)은 키보드가 아니다.
    const isUp = vv.height < fullH * 0.70 || (coarse.matches && fullH - vv.height > 150);
    if (isUp) document.body.setAttribute('data-keyboard-up', '1');
    else document.body.removeAttribute('data-keyboard-up');
    kbUp = isUp;
    syncCompose();
    // ★ iOS 는 키보드가 올라올 때 visual viewport 를 아래로 민다(offsetTop). position:fixed 요소는
    //   layout viewport 에 붙어 있으므로 그만큼 화면 **위로 밀려 나간다** — 드로어 헤더·제목이
    //   사라지는 정체다 (Irene: "업무추가버튼 누르면 상단 제목이 가려져").
    //   아래 maybeFixPhantomScroll 의 scrollTo(0,0) 은 앱 셸에서 스크롤할 것이 없어 이 값을 못 되돌린다.
    //   그래서 fixed 오버레이가 이 값만큼 내려오도록 CSS 변수로 내보낸다.
    //   데스크탑·안드로이드·키보드 없음 = 0 이라 기존 동작과 완전히 동일(회귀 0).
    //   ★ 높이 early-return 보다 위에 둔다 — 키보드가 이미 뜬 뒤 스크롤만 움직이면 높이는 그대로이고
    //     offsetTop 만 바뀌는데, 아래에 두면 그 경우를 놓친다.
    const vtop = Math.max(0, Math.round(vv.offsetTop));
    if (vtop !== lastVvTop) {
      lastVvTop = vtop;
      document.documentElement.style.setProperty('--vv-top', vtop + 'px');
    }
    if (vv.height === lastVvh) {
      // 높이가 그대로면 CSS 변수도 그대로다 — 아래 phantom scroll 보정만 판단하고 끝낸다.
      maybeFixPhantomScroll();
      return;
    }
    lastVvh = vv.height;
    document.documentElement.style.setProperty('--vvh', `${vv.height}px`);
    settleAfterResize();
    // 키보드 높이 — fixed 바닥바/FAB 가 필요 시 이만큼 리프트하는 데 사용.
    const kb = Math.max(0, fullH - vv.height);
    if (kb !== lastKb) {
      lastKb = kb;
      document.documentElement.style.setProperty('--keyboard-height', `${kb}px`);
    }
    // iOS PWA standalone phantom scroll 차단 (근본 fix). 입력란 focus 시 iOS 가
    // document 를 키보드 높이만큼 스크롤 (실측 VVDIAG: 깨진 focus 는 window.scrollY/
    // visualViewport.offsetTop=376, 정상 focus 는 0). position:fixed body 가 이를
    // 못 되돌려 콘텐츠가 위로 밀리고 아래 흰 여백 → 강제로 0 정렬해 고정 레이아웃을
    // visual viewport 에 맞춤. 모바일 고정 레이아웃에서만 (데스크탑 정상 스크롤 보호).
    // 단, 앱 셸(pq-app-shell)에서만 — 랜딩/회원가입/공개 페이지는 body 스크롤이
    // 정상 동작이라 scrollTo(0,0) 가 사용자 스크롤을 위로 튕겨내면 안 됨.
    maybeFixPhantomScroll();
  };
  // ★ 손가락이 화면에 닿아 있는 동안에는 되돌리지 않는다.
  //   고무줄로 튕기는 중에 매 프레임 scrollTo(0,0) 을 부르면 관성과 싸우며 프레임을 태운다.
  //   손을 뗀 뒤 한 번만 정렬하면 결과는 같고 훨씬 가볍다.
  function maybeFixPhantomScroll() {
    if (touching) return;
    if (composing) return;   // 조합 중 스크롤 = 조합 취소 = 자모 분리 (위 주석)
    if (mq.matches && document.documentElement.classList.contains('pq-app-shell')
        && (window.scrollY !== 0 || vv.offsetTop !== 0)) {
      window.scrollTo(0, 0);
    }
  }
  update();
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  // 문서 자체가 밀린 것(window.scrollY)도 듣는다 — visualViewport 사건 없이 문서만 밀리는 경우가 있다(위 settleAfterTouch 주석).
  //   앱 셸은 문서가 스크롤하지 않으므로(목록은 안쪽 상자가 스크롤) 평소엔 불리지 않는다.
  window.addEventListener('scroll', () => { if (window.scrollY !== 0) requestAnimationFrame(() => maybeFixPhantomScroll()); }, { passive: true });
  window.addEventListener('orientationchange', () => { fullH = window.innerHeight; requestAnimationFrame(update); });
  // focusin/focusout — textarea/input focus 가 visualViewport.resize 보다 늦게 fire 되는 iOS 케이스 보정
  // #79 — 모바일에서 focus 된 입력이 키보드에 가리지 않게, 스크롤 컨테이너(모달 body 등) 안에서
  //   가운데로 올린다. 모달은 대부분 --vvh 로 바운드돼 있어(StandardModal/NewEventModal 등) scrollIntoView
  //   가 window 가 아닌 그 컨테이너를 스크롤 → 입력이 키보드 위 가시영역으로. 키보드 애니메이션(~320ms)
  //   + --vvh 갱신 후 실행. 편집 가능한 필드만, 모바일만 (데스크탑 불필요 스크롤 방지).
  // #79/#111 — focus 된 입력(또는 contentEditable 캐럿)이 키보드에 "가려졌을 때만" 최소 스크롤.
  //   옛 코드는 focus 마다 scrollIntoView({block:'center'}) 로 화면을 홱 당겨(#111 "문서편집이 자꾸
  //   아래로 내려감", 표 열추가 시 점프) UX 를 해쳤다. 이제 (a) 가시영역(vv.height) 밖일 때만,
  //   (b) contentEditable 은 요소가 아닌 캐럿(selection) rect 기준, (c) 넘친 만큼만 스크롤한다.
  const findScrollParent = (node: HTMLElement | null): HTMLElement | null => {
    let el = node?.parentElement || null;
    while (el) {
      const oy = getComputedStyle(el).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight) return el;
      el = el.parentElement;
    }
    return null;
  };
  const ensureFocusedVisible = (delay = 320) => {
    if (!mq.matches) return;
    if (composing) return;   // scrollIntoView·scrollTop 도 조합을 끊는다 — 조합이 끝난 뒤에 한다
    const el = document.activeElement as HTMLElement | null;
    if (!el) return;
    const tag = el.tagName;
    const editable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    if (!editable) return;
    setTimeout(() => {
      try {
        if (document.activeElement !== el) return;
        if (composing) return;   // 타이머가 조합 도중에 터진 경우 — 여기서도 막는다
        // 기준 rect: contentEditable 은 캐럿, 그 외는 요소.
        let rect = el.getBoundingClientRect();
        if (el.isContentEditable) {
          const sel = window.getSelection();
          if (!sel || sel.rangeCount === 0) return;
          const rects = sel.getRangeAt(0).getClientRects();
          if (rects.length) rect = rects[rects.length - 1];
          else {
            // 빈 문단(엔터 직후)의 접힌 캐럿은 사각형이 0개다 — 편집기 전체 상자로 떨어지면 긴 문서에서
            //   «가려졌다» 로 보고 문서 끝 쪽으로 튄다. 캐럿이 든 줄 상자를 쓰고, 그것도 못 구하면 스크롤하지 않는다.
            const n = sel.focusNode;
            let box: HTMLElement | null = null;
            if (n && n.nodeType === 1) {
              const child = n.childNodes[sel.focusOffset];
              box = (child && child.nodeType === 1 ? child : n) as HTMLElement;
            } else box = n?.parentElement || null;
            if (box && !box.getBoundingClientRect().height) box = box.parentElement;
            // 편집기가 화면보다 작으면 종전대로 편집기 상자(빈 업무 설명칸 등 — 칸 전체가 보이게). 크면 줄 상자, 그것도 없으면 추측하지 않는다.
            if (rect.height > vv.height) {
              const boxRect = box && box !== el && el.contains(box) ? box.getBoundingClientRect() : null;
              if (!boxRect || !boxRect.height || boxRect.height > vv.height) return;
              rect = boxRect;
            }
          }
        }
        const margin = 24;
        const scroller = findScrollParent(el);
        // ★ 2026-09-30 — «보이는 아래 끝» 은 키보드만이 아니다. (Irene: "입력란 누르면 전후 확인하면서
        //   입력하는데 문제 없게") 실측 폰 390/360 — 청구서 발행·업무 추가에서 입력이 화면(vvh) 안에 있는데도
        //   ①모달의 스크롤 상자 경계 밖(아래 버튼 줄 뒤)이거나 ②sticky 하단 줄([취소][추가])에 덮여 있었다.
        //   옛 판정은 vv.height 만 봐서 "보인다" 고 끝냈다. 그래서 아래 끝을 셋 중 가장 위로 잡는다:
        //   키보드 위 · 스크롤 상자의 아래 경계 · 입력을 덮고 있는 떠 있는 줄(sticky/fixed)의 위 끝.
        // 보이는 영역 = [offsetTop, offsetTop + vv.height] (rect 는 레이아웃 뷰포트 좌표). 앱 셸에선 유령 스크롤
        //   보정이 offsetTop 을 0 으로 되돌리지만, 되돌리기 전(손가락이 닿아 있는 동안·조합 중)에도 맞게 잰다.
        const vvTop = Math.max(0, vv.offsetTop);
        let visibleBottom = vvTop + vv.height;
        let visibleTop = vvTop;
        if (scroller) {
          const sr = scroller.getBoundingClientRect();
          visibleBottom = Math.min(visibleBottom, sr.bottom);
          visibleTop = Math.max(visibleTop, sr.top);
        }
        const cover = (() => {
          // 입력 자리를 찍어 본다 — 입력(또는 그 안/바깥 조상)이 아닌 것이 잡히면 덮인 것이다
          const x = rect.left + Math.min(rect.width / 2, 40);
          for (const y of [rect.bottom - 3, rect.top + 2, rect.top + Math.min(rect.height, 20) / 2]) {
            if (y <= vvTop || y >= vvTop + vv.height) continue;
            const hit = document.elementFromPoint(x, y) as HTMLElement | null;
            if (!hit || hit === el || el.contains(hit) || hit.contains(el)) continue;
            for (let q: HTMLElement | null = hit; q && q !== document.body; q = q.parentElement) {
              if (q.contains(el)) break;               // 입력을 품은 상자까지 올라오면 덮개가 아니다
              const pos = getComputedStyle(q).position;
              if (pos === 'sticky' || pos === 'fixed') return q.getBoundingClientRect();
            }
          }
          return null;
        })();
        // ★ 2026-10-01 (Fable FAIL) — 덮개가 **위에서** 덮었는지 **아래에서** 덮었는지 가른다.
        //   여태 위 끝만 받아 "입력 한 칸 위까지" 를 아래 덮개로 쳤다 → sticky 머리줄에 26px 걸친 입력을
        //   아래로 +22 밀어 48px 숨겼다(악화). 위에서 덮으면 그 아래 끝이 «보이는 위 끝» 이다.
        if (cover) {
          if (cover.top <= rect.top && cover.bottom < rect.bottom) visibleTop = Math.max(visibleTop, cover.bottom);
          else if (cover.top > rect.top) visibleBottom = Math.min(visibleBottom, cover.top);
        }
        // ★ 2026-11-02 (Fable) — 보이는 칸이 캐럿 한 줄 + 여백보다 작으면 «보인다» 로 끝내지 않는다.
        //   여태는 아래 끝만 맞춰서, 위쪽 줄이 화면을 다 먹은 아이패드 가로(보이는 칸 0)에서 캐럿을 분류 줄·버튼 줄
        //   **뒤에** 두고 끝냈다. 이제는 스크롤하지 않고, «글 쓰는 중» 접기가 먹은 뒤(두 프레임) 다시 본다 — 두 번까지.
        if (visibleBottom - visibleTop < Math.min(rect.height, 40) + 48) {
          if (crampedRetries < 2) {
            crampedRetries++;
            requestAnimationFrame(() => requestAnimationFrame(() => ensureFocusedVisible(0)));
          }
          return;
        }
        crampedRetries = 0;
        if (rect.bottom > visibleBottom - margin) {
          // 가려짐 — 넘친 만큼만 스크롤 컨테이너를 내린다(과도한 center 점프 방지).
          const delta = rect.bottom - (visibleBottom - margin);
          if (scroller) scroller.scrollTop += delta;
          else if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
        } else if (scroller && rect.height < visibleBottom - visibleTop && rect.top < visibleTop) {
          // 스크롤 상자 위 경계(머리줄) 밑으로 숨음 — 숨은 만큼만 올린다
          scroller.scrollTop -= (visibleTop - rect.top) + 8;
        }
        // 이미 보이면 아무것도 안 함 (#111 자동 스크롤 방지).
      } catch { /* noop */ }
    }, delay);
  };

  // ★ 2026-09-01 — **타이핑하는 동안에도 캐럿을 따라간다.** (Irene: "모바일에서 메일 답변 쓸 때
  //   커서 위치 작동이 안 되고 엉망")
  //   여태 ensureFocusedVisible 은 focusin 과 visualViewport resize/scroll 에서만 불렸다.
  //   즉 **입력란을 처음 누른 그 순간에만** 보정하고, 그 뒤로는 아무도 캐럿을 보지 않았다.
  //   글을 몇 줄 쓰면 캐럿이 한 줄씩 내려가는데 그때는 focus 이벤트도, 뷰포트 변화도 없다 →
  //   캐럿이 키보드 뒤로 들어가 **자기가 뭘 치는지 안 보이는** 상태가 된다.
  //   이것이 "화면마다 한 곳씩 고쳐도 끝없이 나오던" 정체다 — 컨테이너를 --vvh 로 옳게 묶어도
  //   (ChatPanel·StandardModal 처럼) 캐럿 추적이 없으면 타이핑 중엔 똑같이 가려진다.
  //   그래서 개별 화면이 아니라 **여기 한 곳**에 붙인다.
  //   지켜야 할 것:
  //   · 조합(IME) 중엔 절대 스크롤하지 않는다 — 스크롤이 조합을 취소해 자모가 분리된다(위 #299 주석).
  //   · 가려졌을 때만, 넘친 만큼만 (#111 "문서편집이 자꾸 내려감" 회귀 금지).
  //   · rAF 로 합친다 — selectionchange 는 타이핑마다 쏟아진다.
  //   · 캐럿 위치를 **정확히 알 수 있을 때만** 따라간다:
  //       contentEditable → selection rect (정확)
  //       input/textarea  → 캐럿 rect 를 못 읽으므로 요소 rect. 요소가 가시영역보다 크면
  //                         캐럿이 어디인지 알 수 없어 **건드리지 않는다** (가운데 편집 중
  //                         화면이 아래로 끌려가는 오작동 방지). 자동 확장 textarea 는
  //                         캐럿이 사실상 끝에 있어 요소 rect 로 충분하다.
  let caretRaf = 0;
  const trackCaret = () => {
    if (!mq.matches) return;
    if (composing) return;
    const el = document.activeElement as HTMLElement | null;
    if (!el) return;
    const tag = el.tagName;
    if (!(tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable)) return;
    if (!el.isContentEditable) {
      // 캐럿을 못 읽는 필드 — 요소가 가시영역보다 크면 추측하지 않는다.
      const r = el.getBoundingClientRect();
      if (r.height > vv.height * 0.6) return;
    }
    if (caretRaf) return;
    caretRaf = requestAnimationFrame(() => { caretRaf = 0; ensureFocusedVisible(0); });
  };
  document.addEventListener('selectionchange', trackCaret);
  document.addEventListener('input', trackCaret, true);

  // 늦게 온 카드가 입력 칸 위에 끼어들어 칸을 키보드 뒤로 밀었을 때 — 그 카드가 이 신호를 보낸다(2026-12-22 설정 «시작 안내» 391px).
  window.addEventListener('planq:content-shift', settleAfterResize);
  window.addEventListener('focusin', () => { crampedRetries = 0; requestAnimationFrame(update); syncCompose(); ensureFocusedVisible(); });
  window.addEventListener('focusout', () => requestAnimationFrame(() => { update(); syncCompose(); }));
}

// (제거) UpdateBanner 시스템 — version.json 폴링 + Socket build_id broadcast + 자동 reload.
// 사이클 N+3 에서 회귀 발생 (cache-bust query 무한 누적 + 빌드 잦은 dev 환경에서 banner 짜증) →
// 시스템 통째 제거. 새 빌드는 사용자 일반 reload 시 nginx HTML no-cache + SW updateViaCache:'none'
// 으로 충분히 받음. SW activate 가 옛 client 자동 정리.

// ⑥ 멀티탭 — BrowserRouter 는 App 내부 ModeGate 가 shell 경로에서만 감싼다(tree-swap 은 router-less zone).
initFontScale();
// 가입 출처 — 처음 들어온 곳을 한 번 적어 둔다(services/firstTouch). 렌더 전에 — referrer·utm 이 아직 그대로일 때.
captureFirstTouch();
// 메인 창에 잘못 남은 «팝아웃» 표식 지우기 — 첫 렌더 전에(출근 묻는 창·도크가 표식을 보고 숨는다, 2026-11-23).
healStrayPopoutMark();
// 브라우저 탭으로 연 다른 워크스페이스 링크(?ws=) — 이 탭만 그 워크스페이스로 고정(utils/popout · 정본·데스크탑 앱 그대로). 첫 렌더 전 한 번.
seedTabPinFromBootUrl();

// 크래시 직전 조작을 남긴다 — 보고에 '어디서' 뿐 아니라 '무엇을 눌렀을 때' 가 실린다.
installCrashTrail();

// 앱 첫 실행 «불러오는 중» 화면 걷기 — index.html 의 #pq-boot(앱·설치형에서만 켜진다).
//   root 에 «읽을 것»(글자나 입력칸)이 그려지면 걷는다. 빈 로딩 스피너(PageLoadingFallback)만 있을 때는 남겨 둔다 —
//   그 사이에 흰 화면으로 바뀌면 다시 «멈췄다» 로 읽힌다.
{
  const boot = document.getElementById('pq-boot');
  const rootEl = document.getElementById('root');
  if (boot && rootEl && boot.style.display !== 'none') {
    const ready = () => !!rootEl.querySelector('input, textarea, [contenteditable="true"]') || (rootEl.textContent || '').trim().length > 0;
    const done = () => { obs.disconnect(); boot.remove(); };
    const obs = new MutationObserver(() => { if (ready()) done(); });
    obs.observe(rootEl, { childList: true, subtree: true, characterData: true });
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
