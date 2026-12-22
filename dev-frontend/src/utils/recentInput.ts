// «방금 사람이 손을 댔나» — 사무실 자동 출근 전용 (docs/ATTENDANCE_ARRIVAL_DESIGN.md §4-1)
//   근태 화면은 보이는 동안 5분마다 스스로 다시 읽는다. 켜 둔 PC 가 그 읽기로 출근을 찍지 않게, 최근 2분 안의 입력이 있을 때만 참.
//   폰 앱은 앱을 켜거나 돌아온 것 자체가 사람의 동작이다(백그라운드에선 웹 화면이 멈춘다).
import { isNativeApp } from '../services/native';

const WINDOW_MS = 2 * 60 * 1000;
const INPUTS = ['pointerdown', 'keydown', 'touchstart'] as const;
let last = 0;
const mark = () => { last = Date.now(); };

if (typeof window !== 'undefined') {
  INPUTS.forEach((n) => window.addEventListener(n, mark, { capture: true, passive: true }));
  if (isNativeApp()) {
    mark();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') mark(); }, true);
  }
}

export const hadRecentInput = (): boolean => Date.now() - last < WINDOW_MS;

/** 다음 입력 한 번에 부른다. 돌려준 함수로 푼다. */
export function onNextInput(fn: () => void): () => void {
  const off = () => INPUTS.forEach((n) => window.removeEventListener(n, h, true));
  const h = () => { off(); fn(); };
  INPUTS.forEach((n) => window.addEventListener(n, h, { capture: true, passive: true }));
  return off;
}
