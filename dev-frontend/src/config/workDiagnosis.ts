// «무료 업무 진단 30분» 신청 주소 — 광고 랜딩·소개 페이지의 주 단추가 모두 여기를 쓴다 (2026-12-29 · docs/ads/GOOGLE_SEARCH_2W_DESIGN.md §7).
//   신청 동선을 바꾸면(대기열 «PlanQ 진단 신청 동선 구축») 이 줄만 고친다. 무료 자가진단(/service/diagnosis)과 다른 것이다.
//   ★ 주소를 바꾸면 버튼 측정(hooks/useLandingBeacon 의 isWorkDiagnosisHref)도 같이 맞는지 본다.
export const WORK_DIAGNOSIS_TYPE = 'diagnosis-call';
export const WORK_DIAGNOSIS_URL = `/contact?type=${WORK_DIAGNOSIS_TYPE}`;
export function isWorkDiagnosisHref(u: URL): boolean {
  return /^(\/en)?\/contact\/?$/.test(u.pathname) && u.searchParams.get('type') === WORK_DIAGNOSIS_TYPE;
}
