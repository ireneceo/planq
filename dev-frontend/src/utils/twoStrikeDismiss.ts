// 띠 닫기 규칙 한 벌 — 첫 번째 닫기 = 14일 쉼 · 두 번째 = 이 기기에서 다시 안 뜸 (D54 · docs/NOTICE_FATIGUE_DESIGN.md).
//   알림 켜기 띠(PushPromptBanner)에서 뺐다(2026-12-28) — 폰 «앱으로 보기» · 데스크탑 «앱에서 열기» 띠가 같은 규칙을 쓴다.
//   기기(브라우저) 단위 값이다: 앱이 깔렸나·알림 권한은 사람이 아니라 기기의 문제.
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;
const STOP_AFTER = 2;

/** 몇 번 · 언제 닫았나(기록 없음 = 0). */
function readDismiss(key: string): { n: number; at: number } {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '{}') as { n?: number; at?: number }; // storage-ok: 기기 단위 닫기(D54)
    return { n: Number(v.n) || 0, at: Number(v.at) || 0 };
  } catch { return { n: 0, at: 0 }; }
}

/** 닫아 둔 상태인가 — 2번 닫았으면 영구, 1번이면 14일. */
export function dismissSnoozed(key: string, now = Date.now()): boolean {
  const { n, at } = readDismiss(key);
  return n >= STOP_AFTER || (n >= 1 && now - at < SNOOZE_MS);
}

/** 한 번 닫은 **뒤에** 생긴 일이면 14일을 기다리지 않고 남은 한 번을 지금 쓴다(멘션을 놓친 순간). 두 번 닫았으면 다시는 안 뜬다 — 총 횟수는 그대로 2번. */
export function secondAskReady(key: string, eventAt: number): boolean {
  const { n, at } = readDismiss(key);
  return n === 1 && eventAt > at;
}

export function recordDismiss(key: string): void {
  try {
    localStorage.setItem(key, JSON.stringify({ n: readDismiss(key).n + 1, at: Date.now() })); // storage-ok: 위와 같은 기기 단위 값
  } catch { /* 저장 안 돼도 이번 화면에선 닫는다 */ }
}

export function clearDismiss(key: string): void {
  try { localStorage.removeItem(key); } catch { /* 저장소를 못 쓰면 지울 것도 없다 */ } // storage-ok: 위와 같은 기기 단위 값
}
