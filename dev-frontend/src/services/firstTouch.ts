// 가입·문의 유입 기록 — 처음 들어온 곳과 마지막 광고 클릭을 이 브라우저에 적어 두고, 가입 직후·문의 때 한 번 보낸다.
//   (2026-10-01 첫 접점 → 2026-12-14 광고 측정: 마지막 광고 접점·캠페인 다섯 칸·클릭 id 종류 · docs/marketing/AD_MEASUREMENT_DESIGN.md §3-3)
//   서버: dev-backend/routes/landing_visits.js POST /api/landing-visits/signup-source · services/adTouch(모양 검사·판정 한 곳)
//   (가입 24시간 안일 때만 쓴다 — 기존 계정이 보내는 값은 서버가 버린다).
//
// ★ 가입 라우트마다 출처를 받지 않는 이유: 이메일 가입과 구글·애플 가입(리다이렉트)이 다른 길이라
//   한쪽이 반드시 빠진다. 로그인된 뒤의 «한 문» 으로 모은다.
// ★ 저장하는 것: referrer 의 **origin 하나**(경로·쿼리 버림 — 토큰이 섞일 수 있다) · utm 다섯 칸 · 클릭 id 의 **종류**(값 아님) ·
//   처음 연 경로 · 시각. 쿠키·IP 없음. 보고가 끝나면 다시는 적지 않는다(done 표식).
import { apiFetch } from '../contexts/AuthContext';

const KEY = 'planq:first-touch';
const KEY_LAST = 'planq:last-paid-touch';
const KEY_EVENT = 'planq:signup-event-id';
const DONE = 'planq:first-touch-done';
const TTL_MS = 30 * 24 * 3600 * 1000;
const UTM_KEYS = ['source', 'medium', 'campaign', 'content', 'term'] as const;
const CLICK_KINDS = ['oppref', 'gclid', 'gbraid', 'wbraid', 'fbclid'] as const;

type Utm = Partial<Record<typeof UTM_KEYS[number], string>>;
interface Touch { r: string; u: Utm; c?: string; p?: string; at: number }

function readTouch(key: string): Touch | null {
  try {
    const raw = localStorage.getItem(key); // storage-ok: 로그인 전 이 브라우저의 유입 기록(사람·워크스페이스 뜻 값 아님)
    if (!raw) return null;
    const v = JSON.parse(raw) as Touch & { utm?: string };
    if (!v || typeof v.at !== 'number' || Date.now() - v.at > TTL_MS) return null;
    // 옛 모양 {r, utm, at} — utm 문자열을 source 로
    if (!v.u) return { r: v.r || '', u: v.utm ? { source: v.utm } : {}, at: v.at };
    return v;
  } catch { return null; }
}

/** 지금 주소에서 접점 하나를 만든다. 값은 자르기만 하고 판정은 서버(services/adChannel)가 한다. */
function touchHere(): Touch {
  let r = '';
  try {
    if (document.referrer) {
      const u = new URL(document.referrer);
      if (u.host !== window.location.host) r = u.origin;
    }
  } catch { r = ''; }
  const q = new URLSearchParams(window.location.search);
  const u: Utm = {};
  for (const k of UTM_KEYS) {
    const v = (q.get(`utm_${k}`) || '').trim().toLowerCase().slice(0, 60);
    if (v) u[k] = v;
  }
  const c = CLICK_KINDS.find((k) => q.get(k));
  const p = (window.location.pathname || '/').toLowerCase().replace(/[^a-z0-9/_-]/g, '').slice(0, 190) || '/';
  return { r, u, ...(c ? { c } : {}), p, at: Date.now() };
}

const isPaid = (t: Touch | null) => !!t && typeof t.u.medium === 'string' && t.u.medium.startsWith('paid_');

/** 앱이 처음 뜰 때 부른다. 첫 접점은 30일에 한 번, 광고로 들어온 방문은 마지막 광고 접점을 덮는다. 보고를 마친 브라우저는 아무것도 안 한다. */
export function captureFirstTouch(): void {
  try {
    if (localStorage.getItem(DONE) === '1') return; // storage-ok: 로그인 전 이 브라우저의 유입 기록(사람·워크스페이스 뜻 값 아님)
    const here = touchHere();
    if (!readTouch(KEY)) localStorage.setItem(KEY, JSON.stringify(here)); // storage-ok: 로그인 전 이 브라우저의 유입 기록(사람·워크스페이스 뜻 값 아님)
    if (isPaid(here)) localStorage.setItem(KEY_LAST, JSON.stringify(here)); // storage-ok: 로그인 전 이 브라우저의 유입 기록(사람·워크스페이스 뜻 값 아님)
  } catch { /* 저장소를 못 쓰면 출처를 모를 뿐이다 */ }
}

/** 가입 이벤트 id — 한 가입에 하나. 나중에 광고 픽셀(브라우저)과 서버 전송이 같은 값으로 짝을 맞춘다(설계 §4-1). */
export function signupEventId(): string {
  try {
    const v = localStorage.getItem(KEY_EVENT); // storage-ok: 로그인 전 이 브라우저의 유입 기록(사람·워크스페이스 뜻 값 아님)
    if (v && /^su_[a-z0-9]{16}$/.test(v)) return v;
    const b = new Uint8Array(8);
    crypto.getRandomValues(b);
    const id = `su_${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`;
    localStorage.setItem(KEY_EVENT, id); // storage-ok: 로그인 전 이 브라우저의 유입 기록(사람·워크스페이스 뜻 값 아님)
    return id;
  } catch { return ''; }
}

/** 문의·진단 폼이 함께 보낼 접점 묶음(없으면 undefined). */
export function touchesPayload(): { first: Touch; last_paid?: Touch } | undefined {
  const first = readTouch(KEY);
  if (!first) return undefined;
  const last = readTouch(KEY_LAST);
  return { first, ...(isPaid(last) && last ? { last_paid: last } : {}) };
}

let sending = false;
/** 로그인된 뒤 한 번 부른다. 성공하면 다시 보내지 않는다(서버도 한 번만 쓴다). */
export async function reportFirstTouch(): Promise<void> {
  if (sending) return;
  try { if (localStorage.getItem(DONE) === '1') return; } catch { return; } // storage-ok: 로그인 전 이 브라우저의 유입 기록(사람·워크스페이스 뜻 값 아님)
  const touches = touchesPayload();
  if (!touches) return;
  sending = true;
  try {
    const r = await apiFetch('/api/landing-visits/signup-source', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      // r·utm = 옛 «가입 출처» 칸(첫 접점 한 칸) · touches·event_id = 광고 귀속 두 벌
      body: JSON.stringify({ r: touches.first.r, utm: touches.first.u.source || '', touches, event_id: signupEventId() }),
    });
    if (r.ok) {
      try {
        localStorage.removeItem(KEY); localStorage.removeItem(KEY_LAST); localStorage.removeItem(KEY_EVENT); // storage-ok: 로그인 전 이 브라우저의 유입 기록(사람·워크스페이스 뜻 값 아님)
        localStorage.setItem(DONE, '1'); // storage-ok: 로그인 전 이 브라우저의 유입 기록(사람·워크스페이스 뜻 값 아님)
      } catch { /* noop */ }
    }
  } catch { /* 다음 로그인 때 다시 */ } finally { sending = false; }
}

/** 랜딩 비콘이 진입 방문에 실을 utm·클릭 id 종류(값 아님). */
export function entryAdParams(): { u: Utm; c?: string } {
  const t = touchHere();
  return { u: t.u, ...(t.c ? { c: t.c } : {}) };
}
