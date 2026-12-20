/**
 * F7 — Q task 오른쪽 «Cue 제안»: «N건 맡기면 약 Xh» + [한 번에 검토] → 체크 목록 → 고른 것을 차례로 POST /jobs(건마다 결과).
 *   일감 N개(한 일감에 여러 업무 아님 · Q4-3) · 고른 고정 틀 하나 · 상한 20 · suggest 0 = 섹션 없음.
 * 숫자는 서버 /suggest 한 곳(화면에서 다시 세지 않는다).
 */
import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import WorkbenchSection from '../Workbench/WorkbenchSection';
import StandardModal from '../Common/StandardModal';
import ActionButton from '../Common/ActionButton';
import { useCueAgentBusinessId } from '../../hooks/useCueAgentEnabled';
import { useCueAgentJobs, cueAgentStore } from '../../hooks/useCueAgentJobs';
import { cueAgentApi, type CueSuggest, type CueTemplate } from '../../services/cueAgent';
import { useCueT, errorText } from './common';

const MAX = 20;
const TEMPLATES: CueTemplate[] = ['do_task', 'draft_reply', 'summarize'];

export default function CueSuggestSection() {
  const { t, ready } = useCueT();
  const biz = useCueAgentBusinessId();
  const snap = useCueAgentJobs(biz);
  const [sg, setSg] = useState<CueSuggest | null>(null);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [tpl, setTpl] = useState<CueTemplate>('do_task');
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Map<number, string | true> | null>(null);
  const load = useCallback(async () => {
    if (!biz) return;
    try { setSg(await cueAgentApi.suggest(biz)); } catch { setSg(null); }
  }, [biz]);
  useEffect(() => { void load(); }, [load, snap.tick]);
  if (!ready || !biz || !sg || sg.total.count === 0) return null;
  const items = sg.items.slice(0, MAX);
  const hours = Math.round(sg.total.hours * 10) / 10;
  const run = async () => {
    if (busy || !picked.size) return;
    setBusy(true);
    const out = new Map<number, string | true>();
    for (const id of items.map((x) => x.id).filter((id) => picked.has(id))) {   // 차례로 — 한꺼번에 쏘지 않는다
      try { await cueAgentApi.create(biz, { task_id: id, instruction_template: tpl }); out.set(id, true); }
      catch (e) { out.set(id, errorText(t, e)); }
      setResults(new Map(out));
    }
    setBusy(false); cueAgentStore.refresh(); void load();
  };
  const ok = results ? [...results.values()].filter((v) => v === true).length : 0;
  const fail = results ? results.size - ok : 0;
  return (
    <WorkbenchSection title={t('suggest.title')} count={sg.total.count}>
      <div data-testid="qtask-cue-suggest">
        <Line>{t('suggest.line', { count: sg.total.count, hours })}{sg.total.hours_unknown > 0 ? t('suggest.unknown', { n: sg.total.hours_unknown }) : ''}</Line>
        <ActionButton tone="secondary" size="sm" data-testid="qtask-cue-suggest-review"
          onClick={() => { setPicked(new Set(items.map((x) => x.id))); setResults(null); setOpen(true); }}>{t('suggest.review')}</ActionButton>
      </div>
      <StandardModal open={open} onClose={() => !busy && setOpen(false)} title={t('suggest.modalTitle')} size="md"
        footer={(
          <>
            <ActionButton tone="secondary" size="md" disabled={busy} onClick={() => setOpen(false)}>{t('common:button.close')}</ActionButton>
            {!results && <ActionButton tone="primary" size="md" loading={busy} disabled={busy || !picked.size} data-testid="qtask-cue-suggest-submit" onClick={run}>{t('suggest.submit', { count: picked.size })}</ActionButton>}
          </>
        )}>
        <Hint>{t('suggest.modalHint', { max: MAX })}</Hint>
        <Tpls role="radiogroup" aria-label={t('delegate.template')}>
          {TEMPLATES.map((k) => (
            <TplOpt key={k} $on={tpl === k}><input type="radio" name="cue-batch-tpl" checked={tpl === k} disabled={busy || !!results} onChange={() => setTpl(k)} />{t(`delegate.tpl.${k}`)}</TplOpt>
          ))}
        </Tpls>
        <SelAll><input type="checkbox" checked={picked.size === items.length} disabled={busy || !!results}
          onChange={(e) => setPicked(e.target.checked ? new Set(items.map((x) => x.id)) : new Set())} /> {t('suggest.selectAll')}</SelAll>
        <List>
          {items.map((it) => {
            const r = results?.get(it.id);
            return (
              <Item key={it.id}>
                <input type="checkbox" checked={picked.has(it.id)} disabled={busy || !!results}
                  onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(it.id); else n.delete(it.id); return n; })} />
                <ItTitle>{it.title}</ItTitle>
                {it.estimated_hours != null && <Hrs>{it.estimated_hours}h</Hrs>}
                {r === true && <Ok>{t('suggest.itemOk')}</Ok>}
                {typeof r === 'string' && <Bad title={r}>{t('suggest.itemFail', { reason: r })}</Bad>}
              </Item>
            );
          })}
        </List>
        {results && !busy && <Sum role="status">{t('suggest.result', { ok, fail })}</Sum>}
      </StandardModal>
    </WorkbenchSection>
  );
}

const Line = styled.div`font-size: 0.8125rem; color: #334155; margin-bottom: 8px; line-height: 1.5;`;
const Hint = styled.div`font-size: 0.8125rem; color: #64748B; margin-bottom: 10px;`;
const Tpls = styled.div`display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px;`;
const TplOpt = styled.label<{ $on: boolean }>`
  display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 10px; border-radius: 8px; cursor: pointer; font-size: 0.8125rem;
  border: 1px solid ${(p) => (p.$on ? '#14B8A6' : '#E2E8F0')}; background: ${(p) => (p.$on ? '#F0FDFA' : '#FFFFFF')}; input { accent-color: #14B8A6; }
`;
const SelAll = styled.label`display: flex; align-items: center; gap: 6px; font-size: 0.8125rem; color: #334155; margin-bottom: 6px;`;
const List = styled.div`display: flex; flex-direction: column; max-height: 50vh; overflow: auto; border: 1px solid #E2E8F0; border-radius: 8px;`;
const Item = styled.label`
  display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 4px 10px; border-bottom: 1px solid #F1F5F9; font-size: 0.875rem; cursor: pointer;
  &:last-child { border-bottom: none; }
`;
const ItTitle = styled.span`flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #0F172A;`;
const Hrs = styled.span`font-size: 0.75rem; color: #64748B;`;
const Ok = styled.span`font-size: 0.75rem; color: #0F766E; font-weight: 600;`;
const Bad = styled.span`font-size: 0.75rem; color: #B91C1C; max-width: 45%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
const Sum = styled.div`margin-top: 10px; font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
