// 검색칸에서 엔터 = 화면 키보드 내리기 — 앱 전체 한 곳 (2026-12-17)
//
// Irene: *"메일에서 검색하고 엔터치면 모바일에서 키보드 내려가야 해. 이렇게 안되는 곳 너무 많아."*
//   실측: 검색칸 70여 곳 중 엔터에 키보드를 내리는 곳 0. 대부분 글자마다 걸러 보이는 «바로 검색» 이라
//   엔터에 할 일이 없었고, 키보드가 결과 목록 절반을 덮은 채 남았다.
//
// 화면마다 onKeyDown 을 붙이지 않는다 — 새 검색칸이 생길 때마다 빠진다. 여기 한 곳에서:
//   ① 검색칸 판정 `isSearchField` — enterkeyhint/type/inputmode=search · data-pq-search ·
//      아니면 placeholder·aria-label 에 «검색·찾기·search·find» (표식을 안 단 옛 칸도 잡는다).
//      빼려면 조상에 `data-pq-keep-keyboard`(엔터로 여러 개를 연달아 넣는 칸 등).
//   ② 처음 누를 때 enterkeyhint="search" 를 달아 키보드 엔터 키가 «검색» 으로 보이게 한다.
//   ③ 엔터 → 그 칸의 원래 처리(검색 실행·결과 열기)가 다 돈 뒤 blur.
//      한글 조합 중 엔터는 조합이 끝난 뒤 내린다(조합 확정과 동시에 blur 하면 마지막 글자가 빠지는 기기가 있다).
//   ④ 화면 키보드 기기에서만 — 데스크탑은 엔터 뒤에도 칸에 남아 이어 치거나 ↑↓ 로 고른다.
import { isComposingEvent, TOUCH_INPUT_MEDIA } from './imeKey';

const SEARCH_WORDS = /검색|찾기|search|find/i;
const TEXT_TYPES = new Set(['', 'text', 'search']);

export function isSearchField(el: EventTarget | null): el is HTMLInputElement {
  if (!(el instanceof HTMLInputElement)) return false;
  if (!TEXT_TYPES.has((el.getAttribute('type') || '').toLowerCase())) return false;
  if (el.readOnly || el.disabled) return false;
  if (el.closest('[data-pq-keep-keyboard]')) return false;
  const hint = (el.getAttribute('enterkeyhint') || '').toLowerCase();
  if (hint === 'search' || el.type === 'search' || el.inputMode === 'search' || el.hasAttribute('data-pq-search')) return true;
  if (hint) return false; // 다른 뜻(send·next·done)을 단 칸은 그 뜻대로
  const words = `${el.getAttribute('placeholder') || ''} ${el.getAttribute('aria-label') || ''}`;
  return SEARCH_WORDS.test(words);
}

function onScreenKeyboard(): boolean {
  if (document.body?.getAttribute('data-keyboard-up') === '1') return true;
  return window.matchMedia?.(TOUCH_INPUT_MEDIA).matches ?? false;
}

export function installSearchEnterBlur(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('focusin', (e) => {
    const el = e.target;
    if (isSearchField(el) && !el.hasAttribute('enterkeyhint')) el.setAttribute('enterkeyhint', 'search');
  }, true);
  // 버블 단계(window) — 칸 자신의 onKeyDown(React 루트 위임)이 먼저 돈다.
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
    const el = e.target;
    if (!isSearchField(el) || !onScreenKeyboard()) return;
    const blur = () => { if (document.activeElement === el) el.blur(); };
    if (isComposingEvent(e)) {
      let done = false;
      const fin = () => { if (done) return; done = true; el.removeEventListener('compositionend', fin); setTimeout(blur, 0); };
      el.addEventListener('compositionend', fin);
      setTimeout(fin, 400);
      return;
    }
    setTimeout(blur, 0);
  });
}
