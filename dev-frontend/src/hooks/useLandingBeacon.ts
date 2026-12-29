// 랜딩 방문 기록 — 쿠키 없음 · 숫자만 (2026-09-21). 서버: dev-backend/routes/landing_visits.js
//   랜딩 틀(LandingLayout)에서만 부른다 — 워크스페이스(그룹웨어) 화면은 세지 않는다(서버도 랜딩 주소만 받는다).
//   로그인한 사용자는 세지 않는다 — 우리 고객이 랜딩을 보는 것은 마케팅 방문이 아니다.
//   처음 들어온 페이지만 어디서 왔는지(document.referrer)를 싣고, 사이트 안 이동은 'internal'.
import { useEffect } from 'react';
import { entryAdParams } from '../services/firstTouch';
import { isStartCallHref } from '../config/startCall';

let firstInSession = true;

function sendBeaconJson(payload: string) {
  const body = new Blob([payload], { type: 'application/json' });
  if (!navigator.sendBeacon || !navigator.sendBeacon('/api/landing-visits', body)) {
    void fetch('/api/landing-visits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true }).catch(() => {});
  }
}

// ── 광고 랜딩(/for/…)에 광고로 들어온 사람이 한 일 (2026-12-29 · docs/ads/GOOGLE_SEARCH_2W_DESIGN.md §3) ──
//   engaged = 화면이 보이는 상태로 합쳐 10초 · cta_diag = 상담 신청 단추(값 이름은 옛것 그대로) · cta_signup = 가입 단추. 사건마다 한 번만 보낸다(서버도 하루 한 번만 센다).
//   보내는 것은 진입 때와 같은 utm 다섯 칸·클릭 id 종류뿐 — 새 식별자·쿠키 없음.
const ENGAGED_SEC = 10;
let watching = false;
function watchAdEntry(p: string, ad: ReturnType<typeof entryAdParams>) {
  if (watching || !/^(\/en)?\/for\//.test(p) || !(ad.u.medium || '').startsWith('paid_')) return;
  watching = true;
  const sent = new Set<string>();
  const once = (ev: string) => { if (sent.has(ev)) return; sent.add(ev); try { sendBeaconJson(JSON.stringify({ ev, p, ...ad })); } catch { /* 집계 실패는 화면과 무관 */ } };
  let sec = 0;
  const timer = window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    sec += 1;
    if (sec >= ENGAGED_SEC) { window.clearInterval(timer); once('engaged'); }
  }, 1000);
  document.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a) return;
    try {
      const u = new URL(a.href, window.location.href);
      if (u.origin !== window.location.origin) return;
      if (isStartCallHref(u)) once('cta_diag');
      else if (/^(\/en)?\/register\/?$/.test(u.pathname)) once('cta_signup');
    } catch { /* noop */ }
  }, true);
}

export function useLandingBeacon(pathname: string, loggedIn: boolean) {
  useEffect(() => {
    if (loggedIn) return;
    const first = firstInSession;
    const r = first ? (document.referrer || '') : 'internal';
    firstInSession = false;
    try {
      // 진입 방문만 utm 다섯 칸·클릭 id 종류(값 아님)를 싣는다 — 광고 방문 집계(docs/marketing/AD_MEASUREMENT_DESIGN.md §3-2)
      const ad = first ? entryAdParams() : null;
      sendBeaconJson(JSON.stringify(ad ? { p: pathname, r, ...ad } : { p: pathname, r }));
      if (ad) watchAdEntry(pathname, ad);
    } catch { /* 집계 실패는 화면과 무관 */ }
  }, [pathname, loggedIn]);
}
