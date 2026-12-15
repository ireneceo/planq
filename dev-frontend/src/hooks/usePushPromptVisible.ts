import { useSyncExternalStore } from 'react';

/**
 * «알림 켜기 띠가 지금 보인다» 표식(body[data-push-prompt-visible='1'])을 구독한다.
 * 띠를 실제로 그릴 때만 PushPromptBanner 가 세우고 닫으면 내린다 — 설치 배너·시작 체크리스트가 이것을 보고 양보한다.
 * ★ 렌더 때 한 번만 읽으면 띠를 닫아도 다음 렌더 전까지 양보한 채로 남는다(2026-12-15 Fable 완료 검증 지적) — 그래서 구독한다.
 */
const subscribe = (cb: () => void) => {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return () => {};
  const mo = new MutationObserver(cb);
  mo.observe(document.body, { attributes: true, attributeFilter: ['data-push-prompt-visible'] });
  return () => mo.disconnect();
};
const read = () => typeof document !== 'undefined' && document.body.dataset.pushPromptVisible === '1';

export function usePushPromptVisible(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}
