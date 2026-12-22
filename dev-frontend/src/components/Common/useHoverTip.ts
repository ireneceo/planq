// 마우스를 올려 두면(또는 키보드 초점) 말풍선을 띄울 요소를 알려 주는 훅 — 화면 전체에 듣는 귀 하나.
//   사이드바 메뉴 설명(NavHoverTip)과 잘린 업무 제목(TitleHoverTip)이 같이 쓴다. 모양·자리는 부르는 쪽이 정한다.
import { useCallback, useEffect, useRef, useState } from 'react';

export function useHoverTip(selector: string, delayMs: number, shouldOpen?: (el: HTMLElement) => boolean): { el: HTMLElement | null; hide: () => void } {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const timer = useRef<number | null>(null);
  const okRef = useRef(shouldOpen);
  okRef.current = shouldOpen;
  const clear = useCallback(() => { if (timer.current) { window.clearTimeout(timer.current); timer.current = null; } }, []);
  const hide = useCallback(() => { clear(); setEl(null); }, [clear]);

  useEffect(() => {
    const find = (target: EventTarget | null): HTMLElement | null =>
      target instanceof Element ? (target.closest(selector) as HTMLElement | null) : null;
    const open = (next: HTMLElement) => { if (next.isConnected && (!okRef.current || okRef.current(next))) setEl(next); };
    // 손가락 터치는 말풍선 대상이 아니다(누르면 바로 이동) — 기기 판정(media)이 아니라 그 이벤트의 포인터 종류로 가른다.
    //   터치 화면 노트북에서도 마우스로 올리면 뜨고, 손가락으로 누르면 안 뜬다.
    const onOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const hit = find(e.target);
      if (!hit) return;
      clear();
      timer.current = window.setTimeout(() => open(hit), delayMs);
    };
    const onOut = (e: PointerEvent) => {
      const hit = find(e.target);
      if (!hit) return;
      if (e.relatedTarget instanceof Node && hit.contains(e.relatedTarget)) return;   // 줄 안에서 아이콘↔글자 이동
      hide();
    };
    const onFocus = (e: FocusEvent) => {
      const hit = find(e.target);
      if (!hit || !(e.target as HTMLElement).matches?.(':focus-visible')) return;   // 마우스 클릭 초점엔 안 띄운다
      clear(); open(hit);
    };
    const onBlur = (e: FocusEvent) => { if (find(e.target)) hide(); };
    document.addEventListener('pointerover', onOver);
    document.addEventListener('pointerout', onOut);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', onBlur);
    document.addEventListener('click', hide, true);      // 누르면 닫는다
    window.addEventListener('scroll', hide, true);       // 굴리면 줄이 움직인다
    window.addEventListener('blur', hide);
    return () => {
      clear();
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerout', onOut);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', onBlur);
      document.removeEventListener('click', hide, true);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, [selector, delayMs, clear, hide]);

  // 말풍선이 떠 있는 줄이 사라지면(목록 새로고침·거르기) pointerout 이 오지 않는다 — 스스로 닫는다
  useEffect(() => {
    if (!el) return undefined;
    const id = window.setInterval(() => { if (!el.isConnected) hide(); }, 300);
    return () => window.clearInterval(id);
  }, [el, hide]);

  return { el, hide };
}
