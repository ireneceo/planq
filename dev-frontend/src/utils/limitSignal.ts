// 한도에 막힌 응답 → 한도 창(LimitReachedDialog). apiFetch·apiUpload 가 같이 쓰는 한 벌.
//   422 = 플랜 한도 · 413 = 저장 공간. 크기 초과(file_size_exceeded)는 업로드 줄에 인라인으로 붙어 여기서 뺀다
//   (해결책이 «플랜 업그레이드» 가 아니라 «Drive 연결·프로젝트에 올리기» 라 창이 거짓말이 된다).
//   멤버별 월 한도(D90 ⑥)는 라우트마다 상태값이 달라(409·422·429) 서버가 붙인 표지로 알아본다 — 오류 응답일 때만.
export const MEMBER_CAP_HEADER = 'X-Planq-Member-Cap';   // dev-backend/services/memberLimit.js HEADER

export function openLimitDialog(detail: Record<string, unknown>): void {
  window.dispatchEvent(new CustomEvent('planq:limit-reached', { detail }));
}

export async function signalLimitReached(res: Response): Promise<void> {
  if (res.ok) return;
  const cap = res.headers.get(MEMBER_CAP_HEADER);
  if (cap) {
    const [kind, limit, current] = cap.split(';');
    openLimitDialog({ code: 'member_cap_exceeded', kind, limit: Number(limit), current: Number(current) });
    return;
  }
  if (res.status !== 422 && res.status !== 413) return;
  try {
    const j = await res.clone().json();
    const quotaRe = res.status === 413 ? /storage_quota_exceeded/ : /quota_exceeded|feature_not_in_plan|subscription_inactive/;
    if (j?.code && quotaRe.test(String(j.code))) openLimitDialog(j);
  } catch { /* 본문이 JSON 이 아니다 — 호출자가 처리한다 */ }
}
