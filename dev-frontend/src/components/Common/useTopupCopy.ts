// 한 번 충전의 양·묶음·금액·막힌 이유 문구 — 확인창·설정 카드·한도 창·결제 이력·관리자가 같은 한 벌을 쓴다.
import { useTranslation } from 'react-i18next';
import type { LimitApproval, LimitKind } from '../../services/plan';
import { useAddonCopy } from './useAddonCopy';

export const TOPUP_KIND: Record<string, LimitKind> = { qnote_5h: 'qnote', cue_200_once: 'cue', agent_10k: 'agent', qnote_10h: 'qnote', cue_200: 'cue' };   // 뒤 둘 = 이미 나간 옛 알림 링크

export function useTopupCopy() {
  const { t } = useTranslation('common');
  const { addonName, money } = useAddonCopy();
  /** 녹음 = 분 → «6시간 42분», Cue = «200회», Cue 에이전트 = 원 */
  const amountOf = (kind: LimitKind, v: number): string => {
    if (kind === 'agent') return `₩${Math.round(v).toLocaleString()}`;
    if (kind === 'cue') return t('limit.topup.times', { n: v.toLocaleString() }) as string;
    const h = Math.floor(v / 60); const m = v % 60;
    return (h ? t(m ? 'limit.topup.hm' : 'limit.topup.h', { h, m }) : t('limit.topup.m', { m })) as string;
  };
  const packOf = (kind: LimitKind, units: number) => t('limit.topup.pack', { amount: amountOf(kind, units) }) as string;
  const blockedText = (reason: LimitApproval['blocked_reason']): string => (reason
    ? t([`limit.topup.blocked.${reason}`, 'limit.topup.blocked.not_available']) as string : '');
  return { amountOf, packOf, money, addonName, blockedText };
}
