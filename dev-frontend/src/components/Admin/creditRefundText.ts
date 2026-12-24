// 알림 크레딧 환불이 무엇을 바꾸는지 — 확인 창·처리 창이 같은 문장을 쓴다(Fable 완료 검증 B2: 쓴 것까지 모르고 전액 환불하지 않게)
export function creditEffectText(t: (k: string, o?: Record<string, unknown>) => unknown, credits: number, left: number): string {
  const used = Math.max(0, credits - left);
  return used > 0
    ? t('payments.refundEffectCreditUsed', { credits, left, used, defaultValue: '이 충전분 {{credits}} 중 {{used}} 을 이미 썼습니다(남은 {{left}}). 환불하면 남은 {{left}} 만 거두고 금액은 전부 돌아갑니다 — 약관상 전액 환불 대상(7일·미사용)이 아닙니다.' }) as string
    : t('payments.refundEffectCreditUnused', { credits, defaultValue: '이 충전분 {{credits}} 은 하나도 쓰지 않았습니다 — 환불하면 {{credits}} 을 모두 거둡니다.' }) as string;
}

/** 한 번 충전(녹음 = 분, Cue = 횟수) — 묶음 전체와 지금 남은 몫 */
export interface TopupRefund { kind: 'qnote' | 'cue'; units: number; left: number }
export function topupEffectText(t: (k: string, o?: Record<string, unknown>) => unknown, x: TopupRefund): string {
  const show = (v: number) => (x.kind === 'cue' ? t('payments.topupTimes', { n: v }) : t('payments.topupMinutes', { n: v })) as string;
  return t('payments.refundEffectTopup', { units: show(x.units), used: show(Math.max(0, x.units - x.left)), left: show(x.left) }) as string;
}
