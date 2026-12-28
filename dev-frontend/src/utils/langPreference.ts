// 사람의 언어 — «주소가 정하는 언어»(utils/englishPath)와 따로 둔다 (2026-12-28).
//   저장(i18nextLng)은 사람이 고른 때와 계정 언어뿐이다. 주소 때문에 바뀐 언어를 저장하면
//   영어 사용자가 한국어 소개 화면을 한 번 봤다고 가입·앱 화면까지 한국어가 된다.
import type { PageLang } from './englishPath';

const KEY = 'i18nextLng';
const pick = (v: unknown): PageLang | null => {
  const b = String(v || '').toLowerCase().split('-')[0];
  return b === 'ko' || b === 'en' ? b : null;
};

export function rememberLanguage(lng: string): void {
  const l = pick(lng);
  try { if (l) localStorage.setItem(KEY, l); } catch { /* 저장 막힘 — 이번 화면에만 적용 */ }   // storage-ok: 로그인 전 화면의 기기 단위 언어(계정 언어는 서버에 있다)
}

/** 계정 언어(로그인) → 고른 언어 → 브라우저 언어 → 영어 */
export function preferredLanguage(accountLang?: string | null): PageLang {
  const account = pick(accountLang);
  if (account) return account;
  try { const s = pick(localStorage.getItem(KEY)); if (s) return s; } catch { /* 저장 막힘 */ }   // storage-ok: 로그인 전 화면의 기기 단위 언어(계정 언어는 서버에 있다)
  const nav = typeof navigator === 'undefined' ? [] : (navigator.languages?.length ? navigator.languages : [navigator.language]);
  for (const n of nav) { const l = pick(n); if (l) return l; }
  return 'en';
}
