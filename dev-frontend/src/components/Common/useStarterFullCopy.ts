// Starter 인원이 다 찼을 때의 안내 한 벌 — 추가 구매 카드(AddonSection)와 멤버 한도 창(LimitReachedDialog)이 같이 쓴다 (D134).
//   숫자는 서버 요금표(GET /plan/catalog) 값만 쓴다. «Basic 이 더 저렴» 은 쓰지 않는다 — 4·5명 총액은 Basic 이 더 비싸다.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchCatalog, type Currency, type PlanDef } from '../../services/plan';
import { useAddonCopy } from './useAddonCopy';
import { useTopupCopy } from './useTopupCopy';

/** enabled 일 때만 요금표를 읽는다. 돌려주는 함수는 추가 상한(max_units)을 받아 안내 문장을 만든다. */
export function useStarterFullCopy(enabled: boolean) {
  const { t } = useTranslation('common');
  const { money } = useAddonCopy();
  const { amountOf } = useTopupCopy();
  const [basic, setBasic] = useState<PlanDef | null>(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    fetchCatalog().then((plans) => { if (alive) setBasic(plans.find((p) => p.code === 'basic') || null); }).catch(() => { /* 못 읽으면 짧은 문장 */ });
    return () => { alive = false; };
  }, [enabled]);
  return (maxUnits: number, currency: Currency): string => {
    const max = 1 + maxUnits;   // Starter 기본 1명 + 추가 상한
    const l = basic?.limits;
    if (!basic || l?.members_max == null || l.cue_actions_monthly == null || l.qnote_minutes_monthly == null) return t('limit.members.starterFullShort', { max, next: max + 1 }) as string;
    return t('limit.members.starterFull', {
      max, next: max + 1, included: l.members_max, price: money(basic.price_monthly[currency], currency),
      cue: l.cue_actions_monthly.toLocaleString(), rec: amountOf('qnote', l.qnote_minutes_monthly),
    }) as string;
  };
}
