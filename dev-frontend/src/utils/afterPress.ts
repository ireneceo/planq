// afterPress — 누르고 있는 동안에는 화면을 움직이지 않는다 (2026-12-25)
//
// 입력칸은 다른 곳을 **누르는 순간**(mousedown) 포커스를 잃는다. 그때 빈 «추가» 줄을 없애거나 오류 줄을 만들면
//   누르던 단추가 손 밑에서 움직여, 떼는 자리(mouseup)가 단추 밖이 되고 클릭이 사라진다(첫 클릭이 빗나감).
// 저장·확정은 미루지 않는다 — **줄이 바뀌는 상태만** 여기로 넘긴다. 눌린 것이 없으면(Tab 이동) 바로 한다.
let pressed = false;
let timer: number | undefined;
let queue: Array<() => void> = [];

const release = () => {
  window.clearTimeout(timer);
  pressed = false;
  const q = queue;
  queue = [];
  q.forEach((f) => f());
};
const releaseIn = (ms: number) => { window.clearTimeout(timer); timer = window.setTimeout(release, ms); };

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => { window.clearTimeout(timer); pressed = true; }, true);
  // 터치는 손을 뗀 뒤에야 mousedown·blur·click 이 이어서 온다 — click 이 끝을 알리고, 안 오면(길게 누름) 시간으로 푼다
  window.addEventListener('pointerup', (e) => { if (pressed) releaseIn(e.pointerType === 'mouse' ? 30 : 400); }, true);
  window.addEventListener('click', () => { if (pressed) releaseIn(0); }, true);
  window.addEventListener('pointercancel', () => { if (pressed) releaseIn(0); }, true);
  window.addEventListener('dragend', () => { if (pressed) releaseIn(0); }, true);
}

export function afterPress(fn: () => void): void {
  if (pressed) queue.push(fn); else fn();
}
