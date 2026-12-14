// 사용 통계 신호(2026-12-14, docs/ADMIN_USAGE_ANALYTICS_DESIGN.md · Fable 판정 «핑 계약»).
//   서버(services/usageAnalytics/ping)가 30분 간격 규칙으로 «방문» 을 세고, 사전에 있는 메뉴만 날짜별 횟수로 적는다.
//   보내는 때: ① 창이 앞으로 옴 ② 메뉴가 바뀌고 4초 머묾 ③ 보이는 동안 입력이 있었으면 10분마다.
//   같은 메뉴는 60초 안에 다시 보내지 않는다. 서버는 늘 204 — 화면은 다시 보내지 않는다(실패는 버린다).
// ★ 크롬(MainLayout 아래)이라 react-router 훅을 쓰지 않는다 — useChromeLocation.
// ★ 고객·대리 로그인·AI 는 서버가 버린다. 화면에서도 직원 역할만 보낸다(헛호출 줄이기).
import { useEffect, useRef } from 'react';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { useChromeLocation } from '../../hooks/useChromeNav';
import { detectClientKind } from '../../services/native';
import { usageMenuOf } from '../../config/usageMenus';

const DWELL_MS = 4000;
const HEARTBEAT_MS = 10 * 60 * 1000;
const SAME_MENU_MS = 60 * 1000;

export default function UsageReporter() {
  const { user } = useAuth();
  const { pathname } = useChromeLocation();
  const biz = user?.business_id ? Number(user.business_id) : 0;
  const role = String(user?.business_role || '');
  const staff = !!biz && ['owner', 'admin', 'member'].includes(role);
  const menu = usageMenuOf(pathname);
  const lastSent = useRef<{ menu: string | null; at: number }>({ menu: null, at: 0 });
  const inputSince = useRef(false);

  const send = useRef((b: number, m: string | null) => {
    if (m && lastSent.current.menu === m && Date.now() - lastSent.current.at < SAME_MENU_MS) return;
    lastSent.current = { menu: m, at: Date.now() };
    apiFetch('/api/usage/ping', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ business_id: b, client_kind: detectClientKind(), menu: m }),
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

  // ① 창이 앞으로 옴 · ③ 입력이 있었으면 10분마다(메뉴 없이 — 메뉴 열기 횟수를 부풀리지 않는다)
  useEffect(() => {
    if (!staff) return undefined;
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      lastSent.current = { menu: null, at: 0 };
      send.current(biz, null);
    };
    const onInput = () => { inputSince.current = true; };
    const beat = window.setInterval(() => {
      if (document.visibilityState === 'visible' && inputSince.current) {
        inputSince.current = false;
        send.current(biz, null);
      }
    }, HEARTBEAT_MS);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('keydown', onInput, { passive: true });
    window.addEventListener('pointerdown', onInput, { passive: true });
    return () => {
      window.clearInterval(beat);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('keydown', onInput);
      window.removeEventListener('pointerdown', onInput);
    };
  }, [staff, biz]);

  return null;
}
