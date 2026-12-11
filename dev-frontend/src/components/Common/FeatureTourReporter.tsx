// «기능 안내» 신호 — 지금 연 메뉴를 서버에 알린다(2026-12-11, docs/GUIDE_ROOM_FEATURE_TOUR_DESIGN.md · Fable DESIGN-FIX 반영).
//   서버(services/supportTour.onSeen)가 «새로 온 워크스페이스 · 방당 하루 1줄 · 메뉴당 한 번» 을 판정해 PlanQ 안내방에
//   Cue 팁 한 줄(«Q task 메뉴를 살펴보셨네요. 거기선 이렇게까지 돼요»)을 쓴다. 화면은 신호만 보낸다 — 그리는 것 없음.
//
// ★ 크롬(MainLayout 아래)이라 react-router 훅을 쓰지 않는다 — useChromeLocation(두 번 데스크탑 전체를 죽였다, memory).
// ★ 서버 답에 따라 적는다(Fable 차단 3): never = 이 사용자·워크스페이스·메뉴는 다시 안 보냄 / later = 오늘만 안 보냄(내일 다시).
//   키에 사용자·워크스페이스가 들어가 전환하면 새 워크스페이스에서 다시 보낸다. 데스크탑 앱처럼 오래 사는 창도 다음 날 다시 시도한다.
// ★ 경로가 4초 머문 뒤에만 보낸다 — 메뉴를 훑고 지나간 것은 «살펴봤다» 가 아니다.
import { useEffect } from 'react';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { useChromeLocation } from '../../hooks/useChromeNav';

// 경로 앞부분 → 서버 메뉴 키(dev-backend/config/featureHighlights.js MENU_TIPS 와 한 벌 — 검사 scripts/check-feature-tour.js)
export const TOUR_MENU_BY_PATH: Array<[string, string]> = [
  ['/profile/integrations', 'integrations'],
  ['/dashboard', 'dashboard'],
  ['/inbox', 'inbox'],
  ['/tasks', 'task'],
  ['/mail', 'mail'],
  ['/notes', 'note'],
  ['/talk', 'talk'],
  ['/projects', 'project'],
  ['/docs', 'docs'],
  ['/bills', 'bill'],
  ['/attendance', 'attendance'],
];

export function tourMenuOf(pathname: string): string | null {
  for (const [prefix, key] of TOUR_MENU_BY_PATH) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return key;
  }
  return null;
}

const DWELL_MS = 4000;
const today = () => new Date().toISOString().slice(0, 10);
const keyOf = (uid: number, biz: number, menu: string) => `planq:tour-seen:${uid}:${biz}:${menu}`;

function shouldSend(k: string): boolean {
  try {
    const v = localStorage.getItem(k); // storage-ok: 기기별 «이미 알림» 표시(서버가 정본, 지워져도 서버가 다시 거른다)
    return !(v === 'never' || v === today());
  } catch { return true; }
}
function mark(k: string, status: string) {
  try { localStorage.setItem(k, status === 'later' ? today() : 'never'); } catch { /* 시크릿 모드 */ } // storage-ok: 위와 같음
}

export default function FeatureTourReporter() {
  const { user } = useAuth();
  const { pathname } = useChromeLocation();
  const uid = user?.id ? Number(user.id) : 0;
  const biz = user?.business_id ? Number(user.business_id) : 0;
  const role = String(user?.business_role || '');
  const menu = tourMenuOf(pathname);

  useEffect(() => {
    if (!uid || !biz || !menu || !['owner', 'admin', 'member'].includes(role)) return undefined;
    const k = keyOf(uid, biz, menu);
    if (!shouldSend(k)) return undefined;
    const timer = window.setTimeout(() => {
      apiFetch('/api/support-room/seen', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ business_id: biz, menu }),
      })
        .then((r) => (r.ok ? r.json() : r.status === 403 ? { success: true, data: { status: 'never' } } : null))
        .then((j) => { if (j?.success && j.data?.status) mark(k, j.data.status); })
        .catch(() => { /* 신호일 뿐 — 실패하면 다음에 다시 */ });
    }, DWELL_MS);
    return () => window.clearTimeout(timer);
  }, [uid, biz, role, menu]);

  return null;
}
