/**
 * F6 — Q task 필터 «Cue»(전체 / 맡긴 일 / 맡길 수 있음). 고른 값의 업무 id 집합을 부모에 올린다(null = 거르지 않음).
 *   맡긴 일 = 업무별 최신 일감이 아직 열려 있는 것(by-task · done·stopped 아님)
 *   맡길 수 있음 = 서버 한 함수의 답 그대로(GET /suggest?ids=1 — 잘리지 않은 id 목록 · B10)
 */
import { useEffect, useState } from 'react';
import PlanQSelect from '../Common/PlanQSelect';
import { useCueAgentBusinessId } from '../../hooks/useCueAgentEnabled';
import { useCueAgentJobs } from '../../hooks/useCueAgentJobs';
import { cueAgentApi } from '../../services/cueAgent';
import { useCueT } from './common';

type Mode = '' | 'delegated' | 'delegable';

export default function CueTaskFilter({ onIdsChange }: { onIdsChange: (ids: Set<number> | null) => void }) {
  const { t, ready } = useCueT();
  const biz = useCueAgentBusinessId();
  const snap = useCueAgentJobs(biz);
  const [mode, setMode] = useState<Mode>('');
  useEffect(() => {
    let alive = true;
    if (!mode || !biz) { onIdsChange(null); return undefined; }
    if (mode === 'delegated') {
      const ids = new Set<number>();
      snap.byTask.forEach((l, id) => { if (!['done', 'stopped'].includes(l.status)) ids.add(id); });
      onIdsChange(ids);
    } else {
      cueAgentApi.suggest(biz, true).then((s) => { if (alive) onIdsChange(new Set((s.ids || []).map(Number))); }).catch(() => { if (alive) onIdsChange(new Set()); });
    }
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, biz, snap.byTask, snap.tick]);
  useEffect(() => () => onIdsChange(null), [onIdsChange]);
  if (!ready || !biz) return null;
  const options = [{ value: 'delegated', label: t('filter.delegated') }, { value: 'delegable', label: t('filter.delegable') }];
  return (
    <div style={{ minWidth: 140 }} data-testid="qtask-cue-filter">
      <PlanQSelect size="sm" isClearable
        placeholder={`${t('filter.label')} · ${t('filter.all')}`}
        value={mode ? { value: mode, label: `${t('filter.label')} · ${options.find((o) => o.value === mode)?.label}` } : null}
        onChange={(v) => setMode(((v as { value?: string } | null)?.value || '') as Mode)}
        options={options} />
    </div>
  );
}
