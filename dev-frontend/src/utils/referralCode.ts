// 리퍼럴(추천) 링크 코드 — /r/<code> 로 들어오면 브라우저에 30일 들고 있다가 «시작하기» 에서 워크스페이스를 만들 때 서버로 보낸다.
//   ★ 혜택 판정은 서버(services/referral) 한 곳 — 여기 값은 «어느 링크로 왔나» 표식일 뿐이다.
//   ★ 저장소를 못 쓰는 창(사생활 보호 모드)에서도 화면은 그대로 돈다 — 그때는 시작하기의 추천 코드 칸에 직접 넣는다.
const KEY = 'planq:referral-code';
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function normalizeReferralCode(raw: string): string {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
}

export function saveReferralCode(raw: string): void {
  const code = normalizeReferralCode(raw);
  if (code.length < 6) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }));   // storage-ok: 로그인 전 «어느 링크로 왔나» 표식 — 사람 뜻 값 아님
  } catch { /* 저장소 없음 — 무시 */ }
}

export function readReferralCode(): string {
  try {
    const raw = localStorage.getItem(KEY);   // storage-ok: 위와 같음
    const v = JSON.parse(raw || 'null') as { code?: string; at?: number } | null;
    if (!v || !v.code || !v.at || Date.now() - v.at > TTL_MS) return '';
    return normalizeReferralCode(v.code);
  } catch { return ''; }
}

export function clearReferralCode(): void {
  try {
    localStorage.removeItem(KEY);   // storage-ok: 위와 같음
  } catch { /* noop */ }
}
