// utils/device.ts — 기기 판정 **한 곳** (2026-11-28, 아이패드 느림·문제 반복 신고).
//
// ★ 아이패드는 iPadOS 13 부터 «데스크탑 사이트» 가 기본이라 UA 에 iPad 가 없다 — 맥과 똑같이
//   `Macintosh; Intel Mac OS X` 로 온다. PlanQ 앱(WKWebView) 도 마찬가지다(운영 로그 실측:
//   `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)`).
//   그래서 UA 에서 /iPad/ 만 찾던 곳들은 아이패드를 **맥으로** 봤다 — 웹 푸시 안내·설치 안내·앱 링크·
//   진단 OS 가 아이패드에서 맥 것으로 떴다. 맥과 가르는 것은 터치 점 수다(맥은 0, 아이패드는 5).
//   main.tsx(확대 막기)·services/push.ts 가 이미 이 방식이었고, 나머지가 UA 만 봤다.
//
// 새 코드에서 `/iPad|iPhone|iPod/.test(navigator.userAgent)` 를 다시 쓰지 말고 여기 함수를 쓴다.

function nav(): Navigator | null {
  return typeof navigator === 'undefined' ? null : navigator;
}

/** 아이패드인가 — UA 에 iPad 가 있거나(구형·모바일 사이트 모드) 맥처럼 보이는데 터치가 있다(iPadOS 13+). */
export function isIPadOS(): boolean {
  const n = nav();
  if (!n) return false;
  if (/iPad/.test(n.userAgent || '')) return true;
  return n.platform === 'MacIntel' && (n.maxTouchPoints || 0) > 1;
}

/** iOS 기기인가(아이폰·아이팟·아이패드). 브라우저 종류(Safari·Chrome·앱 안 WebView)는 묻지 않는다. */
export function isIOSDevice(): boolean {
  const n = nav();
  if (!n) return false;
  return /iPhone|iPod/.test(n.userAgent || '') || isIPadOS();
}

/** 손가락이 주 입력인 기기인가 — 마우스가 없는 태블릿·폰. 폭이 아니라 입력으로 가른다.
 *  CSS `(hover: none) and (pointer: coarse)` 와 같은 술어(TabStrip·ChatPanel)에 아이패드를 더한다 —
 *  아이패드에 트랙패드·키보드를 붙이면 미디어쿼리는 fine 으로 바뀌지만 메모리 한도는 그대로라서. */
export function isTouchPrimary(): boolean {
  if (isIPadOS()) return true;
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none) and (pointer: coarse)').matches;
  } catch { return false; }
}
