// 띠 닫기 규칙 한 벌 — 첫 번째 닫기 = 14일 쉼 · 두 번째 = 이 기기에서 다시 안 뜸 (D54 · docs/NOTICE_FATIGUE_DESIGN.md).
//   알림 켜기 띠(PushPromptBanner)에서 뺐다(2026-12-28) — 폰 «앱으로 보기» · 데스크탑 «앱에서 열기» 띠가 같은 규칙을 쓴다.
//   기기(브라우저) 단위 값이다: 앱이 깔렸나·알림 권한은 사람이 아니라 기기의 문제.
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;
const STOP_AFTER = 2;

/** 닫아 둔 상태인가 — 2번 닫았으면 영구, 1번이면 14일. */
export function dismissSnoozed(key: string, now = Date.now()): boolean {
  try {
    const raw = localStorage.getItem(key); // storage-ok: 기기 단위 닫기(D54)
    if (!raw) return false;
    const v = JSON.parse(raw) as { n?: number; at?: number };
    const n = Number(v.n) || 0;
    if (n >= STOP_AFTER) return true;
    return n >= 1 && now - (Number(v.at) || 0) < SNOOZE_MS;
  } catch { return false; }
}

export function recordDismiss(key: string): void {
  try {
    const raw = localStorage.getItem(key); // storage-ok: 위와 같은 기기 단위 값
    const n = raw ? (Number((JSON.parse(raw) as { n?: number }).n) || 0) : 0;
    localStorage.setItem(key, JSON.stringify({ n: n + 1, at: Date.now() })); // storage-ok: 위와 같은 기기 단위 값
  } catch { /* 저장 안 돼도 이번 화면에선 닫는다 */ }
}

export function clearDismiss(key: string): void {
  try { localStorage.removeItem(key); } catch { /* 저장소를 못 쓰면 지울 것도 없다 */ } // storage-ok: 위와 같은 기기 단위 값
}
