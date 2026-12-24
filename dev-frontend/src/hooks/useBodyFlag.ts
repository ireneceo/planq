import { useEffect, useSyncExternalStore } from 'react';

/**
 * body[data-<name>='1'] 표식 — «이 띠가 지금 보인다» 를 다른 권유가 보고 양보한다(띠는 한 번에 하나 · 2026-12-17 docs/NOTICE_FATIGUE_DESIGN.md §2.4).
 * 세우는 쪽은 실제로 그릴 때만 `<BodyFlagMark name=… />` 를 그린다. 읽는 쪽은 구독한다(렌더 때 한 번 읽으면 닫아도 양보한 채 남는다).
 * 표식 이름은 dataset 키(camelCase) — 'serviceNoticeVisible' ↔ data-service-notice-visible.
 */
const attrOf = (name: string) => 'data-' + name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());

export function useBodyFlag(name: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return () => {};
      const mo = new MutationObserver(cb);
      mo.observe(document.body, { attributes: true, attributeFilter: [attrOf(name)] });
      return () => mo.disconnect();
    },
    () => typeof document !== 'undefined' && document.body.dataset[name] === '1',
    () => false,
  );
}

/** 조건이 참인 동안만 표식을 세운다 — 그릴 것이 없는 훅에서 쓴다. */
export function useBodyFlagMark(name: string, on: boolean): void {
  useEffect(() => {
    if (!on) return undefined;
    document.body.dataset[name] = '1';
    return () => { delete document.body.dataset[name]; };
  }, [name, on]);
}

export function BodyFlagMark({ name }: { name: string }) {
  useBodyFlagMark(name, true);
  return null;
}
