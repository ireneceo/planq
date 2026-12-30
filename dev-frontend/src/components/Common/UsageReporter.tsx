// 사용 통계 신호(2026-12-14, docs/ADMIN_USAGE_ANALYTICS_DESIGN.md · Fable 판정 «핑 계약»).
//   서버(services/usageAnalytics/ping)가 30분 간격 규칙으로 «방문» 을 세고, 사전에 있는 메뉴만 날짜별 횟수로 적는다.
//   보내는 때: ① 창이 앞으로 옴 ② 메뉴가 바뀌고 4초 머묾 ③ 보이는 동안 2분마다 — 입력이 있었으면 활동 신호, 없었으면 idle 신호.
//   2차(2026-12-16 · 설계 문서 «2차» · Fable): 활동 시간 = 300초 이하 틈만 더하므로 맥박 2분. idle 은 서버가 DB 에 안 쓴다(접속 상태만).
//   입력 = keydown·pointerdown·wheel·touchstart·scroll(capture) — pointermove 는 안 센다(마우스가 스치는 것은 활동이 아니다).
//   같은 메뉴는 60초 안에 다시 보내지 않는다. 서버는 늘 204 — 화면은 다시 보내지 않는다(실패는 버린다).
// ★ 크롬(MainLayout 아래)이라 react-router 훅을 쓰지 않는다 — useChromeLocation.
// ★ 고객·대리 로그인·AI 는 서버가 버린다. 화면에서도 직원 역할만 보낸다(헛호출 줄이기).
import { useEffect, useRef } from 'react';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { useChromeLocation } from '../../hooks/useChromeNav';
import { detectClientKind } from '../../services/native';
import { getDeviceKind } from '../../services/recorderDevice';
import { usageMenuOf } from '../../config/usageMenus';

const DWELL_MS = 4000;
const HEARTBEAT_MS = 2 * 60 * 1000;
const SAME_MENU_MS = 60 * 1000;
// 폰·태블릿·PC — 판정은 recorderDevice 한 곳(아이패드가 맥이라고 자칭하는 경우까지). 서버는 이 세 낱말만 받는다(services/usageAnalytics/devices).
const deviceOf = () => { const k = getDeviceKind(); return k === 'phone' || k === 'tablet' ? k : 'pc'; };

export default function UsageReporter() {
  const { user } = useAuth();
  const { pathname } = useChromeLocation();
  const biz = user?.business_id ? Number(user.business_id) : 0;
  const role = String(user?.business_role || '');
  const staff = !!biz && ['owner', 'admin', 'member'].includes(role);
  const menu = usageMenuOf(pathname);
  const lastSent = useRef<{ menu: string | null; at: number }>({ menu: null, at: 0 });
  const inputSince = useRef(false);

  const send = useRef((b: number, m: string | null, idle = false) => {
    if (!idle) {
      if (m && lastSent.current.menu === m && Date.now() - lastSent.current.at < SAME_MENU_MS) return;
      lastSent.current = { menu: m, at: Date.now() };
    }
    apiFetch('/api/usage/ping', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ business_id: b, client_kind: detectClientKind(), device: deviceOf(), menu: m, ...(idle ? { idle: true } : {}) }),
    }).catch(() => { /* 신호일 뿐 — 다시 보내지 않는다 */ });
  });

  // ② 메뉴 바뀜 + 4초
  useEffect(() => {
    if (!staff) return undefined;
    const timer = window.setTimeout(() => {
      if (document.visibilityState === 'visible') send.current(biz, menu);
    }, DWELL_MS);
    return () => window.clearTimeout(timer);
  }, [staff, biz, menu]);

  // ① 창이 앞으로 옴 · ③ 2분마다 — 입력 있었으면 활동, 없었으면 idle(메뉴 없이 — 메뉴 열기 횟수를 부풀리지 않는다)
  useEffect(() => {
    if (!staff) return undefined;
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      lastSent.current = { menu: null, at: 0 };
      send.current(biz, null);
    };
    const onInput = () => { inputSince.current = true; };
    const beat = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const active = inputSince.current;
      inputSince.current = false;
      send.current(biz, null, !active);
    }, HEARTBEAT_MS);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('keydown', onInput, { passive: true });
    window.addEventListener('pointerdown', onInput, { passive: true });
    window.addEventListener('wheel', onInput, { passive: true });
    window.addEventListener('touchstart', onInput, { passive: true });
    document.addEventListener('scroll', onInput, { passive: true, capture: true });
    return () => {
      window.clearInterval(beat);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('keydown', onInput);
      window.removeEventListener('pointerdown', onInput);
      window.removeEventListener('wheel', onInput);
      window.removeEventListener('touchstart', onInput);
      document.removeEventListener('scroll', onInput, { capture: true });
    };
  }, [staff, biz]);

  return null;
}
