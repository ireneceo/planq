// «사람이 직접 알림을 켰다» 신호 — 근무 시간 권유 창(WorkHoursNudgeHost)이 이것만 듣는다.
//   2026-12-15 · Irene «처음 들어오는 고객에게 모바일 알림설정할 때 근무일이나 기본 알림설정 하게 유도해. 싫을 수 있어.» · Fable UX 설계 DESIGN-READY.
//   ★ 쏘는 곳은 «사람이 눌러서(또는 OS 허락 창에서 허용해서) subscribe 가 ok» 인 때뿐이다:
//     PushPromptBanner [지금 켜기] · OnboardingChecklist «알림 켜기» · 로그인 직후 허락 창(권한이 묻기 상태였다가 허용된 때 — MainLayout).
//   조용한 재등록(네이티브 자가복구·granted-off 복구·이미 허용된 기기의 자동 구독)에서는 쏘지 않는다 — 그건 사람이 켠 것이 아니다.
//   설정 > 알림의 켜기는 쏘지 않는다 — 같은 화면에 근무 시간 설정이 이미 있다.
export const PUSH_ENABLED_BY_USER = 'planq:push-enabled-by-user';

export function emitPushEnabledByUser(): void {
  try { window.dispatchEvent(new CustomEvent(PUSH_ENABLED_BY_USER)); } catch { /* 신호일 뿐 */ }
}
