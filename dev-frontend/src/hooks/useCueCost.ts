import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../contexts/AuthContext';
import { isTouchPrimary } from '../utils/device';

/**
 * Cue 횟수 — 화면의 «Cue N회» 는 전부 여기서 읽는다 (docs/CUE_UNIFY_DESIGN.md 5-4 · 2026-12-24).
 *   숫자의 정본은 서버 config/plans.js CUE_ACTION_WEIGHTS(기록·한도 검사와 같은 표). 화면·문구에 숫자를 적지 않는다.
 *   못 읽으면 null — 숫자를 지어내지 않고 아무것도 안 보인다. 10분 캐시(탭 전체에 요청 하나).
 */
interface Table { weights: Record<string, number>; default: number }
const TTL = 10 * 60_000;
let table: Table | null = null;
let at = 0;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();

function refresh() {
  if (pending || (table && Date.now() - at < TTL)) return;
  pending = apiFetch('/api/plan/cue-weights')
    .then((r) => r.json())
    .then((j) => {
      if (j?.success && j.data?.weights) { table = j.data; at = Date.now(); listeners.forEach((l) => l()); }
    })
    .catch(() => { /* 숫자 없이 둔다 — 다음에 그려질 때 다시 읽는다 */ })
    .finally(() => { pending = null; });
}

export type CueUnit = 'each' | 'bundle' | 'saved' | 'recording' | 'ask' | 'reply' | 'item';

/** 이 기능 1번의 횟수. action 이 없거나 아직 못 읽었으면 null */
export function useCueCost(action?: string | null): number | null {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!action) return undefined;
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    refresh();
    return () => { listeners.delete(l); };
  }, [action]);
  if (!action || !table) return null;
  const w = table.weights[action];
  return Number.isInteger(w) && w >= 0 ? w : table.default;
}

/** «Cue 1회» · «묶음마다 Cue 1회» · «Cue 횟수 안 씀» · «녹음 시간에 포함» — 표기는 이 함수 한 벌 */
export function useCueCostText(action?: string | null, unit?: CueUnit): string | null {
  const { t } = useTranslation('common');
  const cost = useCueCost(unit === 'recording' ? null : action);
  if (unit === 'recording') return t('cueCost.recording') as string;
  if (cost === null) return null;
  if (cost === 0) return t('cueCost.none') as string;
  if (unit === 'ask') return t('cueCost.ask', { n: cost }) as string;
  if (unit === 'each') return t('cueCost.each', { n: cost }) as string;
  if (unit === 'reply') return t('cueCost.reply', { n: cost }) as string;
  if (unit === 'item') return t('cueCost.item', { n: cost }) as string;
  if (unit === 'bundle') return t('cueCost.bundle', { n: cost }) as string;
  if (unit === 'saved') return `${t('cueCost.n', { n: cost })} · ${t('cueCost.savedFree')}`;
  return t('cueCost.n', { n: cost }) as string;
}

/**
 * 누르면 바로 도는 단추의 표시 — 설명은 말풍선(마우스·키보드 초점, TitleHoverTip 이 그린다), 글자 뒤 숫자는
 *   ① 2회 이상이면 늘(누르기 전에 반드시 보인다) ② 손가락 화면은 도는 동안. action 이 없으면 옛 title 그대로.
 */
export function useCueButton(p: { action?: string | null; unit?: CueUnit; title?: string; loading?: boolean }) {
  const { t } = useTranslation('common');
  const full = useCueCostText(p.action, p.unit);
  const cost = useCueCost(p.unit === 'recording' ? null : p.action);
  const tip = full ? { 'data-cue-tip': p.title || full, 'data-cue-tip-hint': p.title ? full : undefined, 'aria-description': [p.title, full].filter(Boolean).join(' · ') } : { title: p.title };
  const show = cost !== null && (cost >= 2 || (cost === 1 && !!p.loading && isTouchPrimary()));
  return { tip, suffix: show ? ` · ${t('cueCost.n', { n: cost })}` : '' };
}
