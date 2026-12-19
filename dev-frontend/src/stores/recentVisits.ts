// 최근 연 것 — 이 기기에서 내가 방금 있던 화면 (2026-12-19 · docs/SIDEBAR_QUICKNAV_DESIGN.md §5 · Fable 판정 A «기기»)
//   서버에 열람 기록을 쌓지 않는다(화면 이동마다 쓰기 · 개인 기록 보관 의무). 기기 간 이어가기는 즐겨찾기(서버)가 맡는다.
//   키 = 사람 × 워크스페이스. **방문 순간의 키에 쓴다** — 전환 직후 늦게 쓰면 A 의 주소가 B 에 들어간다.
//   로그아웃은 그 사람의 기록을 지운다(AuthContext.logout).
import { cleanFavPath } from '../config/navFavorites';

export interface RecentVisit { path: string; label: string; kind: string; at: number }

const PREFIX = 'pq_recent_v1::';
const MAX = 30;
export const RECENT_EVENT = 'pq:recent-changed';
// 늘 맨 위에 있는 메뉴 — 최근 목록에 넣어도 쓸모가 없다
const SKIP_FIRST = new Set(['dashboard', 'inbox']);

const keyOf = (uid: number | string, biz: number | string) => `${PREFIX}u${uid}::b${biz}`;

export function listRecent(uid: number | string | null | undefined, biz: number | string | null | undefined): RecentVisit[] {
  if (!uid || !biz) return [];
  try {
    const raw = JSON.parse(localStorage.getItem(keyOf(uid, biz)) || '[]');   // storage-ok: 키에 사람(u<id>)·워크스페이스가 이미 들어 있다 — 방문 순간의 사람으로 쓰고 로그아웃이 그 사람 것만 지운다
    return Array.isArray(raw) ? raw.filter((x) => x && typeof x.path === 'string' && cleanFavPath(x.path) === x.path) : [];
  } catch { return []; }
}

/** 화면 하나를 기록한다 — 같은 주소는 맨 앞으로 올리고 이름만 새로. 정리할 수 없는 주소(허용 밖·팝아웃)는 버린다. */
export function recordVisit(uid: number | string | null | undefined, biz: number | string | null | undefined, rawPath: string, label: string, kind: string) {
  if (!uid || !biz) return;
  const path = cleanFavPath(rawPath);
  if (!path) return;
  if (SKIP_FIRST.has(path.split(/[/?#]/)[1] || '')) return;
  const list = listRecent(uid, biz).filter((x) => x.path !== path);
  list.unshift({ path, label: (label || '').slice(0, 80), kind, at: Date.now() });
  try { localStorage.setItem(keyOf(uid, biz), JSON.stringify(list.slice(0, MAX))); } catch { /* quota 무시 */ }   // storage-ok: 키에 사람(u<id>)·워크스페이스가 이미 들어 있다 — 방문 순간의 사람으로 쓰고 로그아웃이 그 사람 것만 지운다
  try { window.dispatchEvent(new Event(RECENT_EVENT)); } catch { /* noop */ }
}

export function clearRecent(uid: number | string | null | undefined, biz: number | string | null | undefined) {
  if (!uid || !biz) return;
  try { localStorage.removeItem(keyOf(uid, biz)); } catch { /* noop */ }   // storage-ok: 키에 사람(u<id>)·워크스페이스가 이미 들어 있다 — 방문 순간의 사람으로 쓰고 로그아웃이 그 사람 것만 지운다
  try { window.dispatchEvent(new Event(RECENT_EVENT)); } catch { /* noop */ }
}

/** 로그아웃 — 그 사람의 모든 워크스페이스 기록을 지운다(공용 PC 에서 다음 사람에게 남지 않게) */
export function purgeRecentOf(uid: number | string | null | undefined) {
  if (!uid) return;
  try {
    const pre = `${PREFIX}u${uid}::`;
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(pre)) localStorage.removeItem(k);   // storage-ok: 키에 사람(u<id>)·워크스페이스가 이미 들어 있다 — 방문 순간의 사람으로 쓰고 로그아웃이 그 사람 것만 지운다
    }
  } catch { /* noop */ }
}
