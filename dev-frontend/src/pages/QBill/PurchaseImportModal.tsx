// 매입 자료 가져오기 — 홈택스 매입 세금계산서 목록을 비용으로. 줄마다 고른 뒤에만 저장한다.
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../../components/Common/StandardModal';
import ActionButton from '../../components/Common/ActionButton';
import PlanQSelect from '../../components/Common/PlanQSelect';
import { formatMoney } from '../../services/invoices';
import {
  EXPENSE_CATEGORIES, applyPurchases, previewPurchases, type PurchaseAction, type PurchaseLine, type PurchasePreview, type PurchaseResult,
} from '../../services/expenses';
import TableInputStep from './TableInputStep';
import { Chip, Err, Hint, expenseErrorText } from './expenseUi';

type Opt = { value: string; label: string };
const SHOW = 200;

export default function PurchaseImportModal({ businessId, projects, onClose, onDone }: { businessId: number; projects: Opt[]; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation('qbill');
  const [data, setData] = useState<PurchasePreview | null>(null);
  const [lines, setLines] = useState<PurchaseLine[]>([]);
  const [shown, setShown] = useState(SHOW);
  const [result, setResult] = useState<PurchaseResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const actions: Opt[] = (['add', 'overhead', 'not_expense', 'skip'] as PurchaseAction[]).map((a) => ({ value: a, label: t(`expense.import.action.${a}`) as string }));
  const cats: Opt[] = EXPENSE_CATEGORIES.map((c) => ({ value: c, label: t(`expense.category.${c}`) as string }));
  const open = lines.filter((l) => l.status !== 'exists');
  const chosen = open.filter((l) => l.action !== 'skip');
  const same = open.filter((l) => l.remembered && l.action !== 'skip').length;
  const patch = (key: string, p: Partial<PurchaseLine>) => setLines((ls) => ls.map((l) => (l.key === key && l.status !== 'exists' ? { ...l, ...p } : l)));

  const save = async () => {
    setBusy(true); setErr(null);
    try { setResult(await applyPurchases(businessId, chosen)); onDone(); } catch (e) { setErr(expenseErrorText(t, e)); } finally { setBusy(false); }
  };
  const footer = result ? <ActionButton tone="primary" size="md" onClick={onClose}>{t('expense.table.close') as string}</ActionButton>
    : data ? (
      <>
        <ActionButton tone="secondary" size="md" onClick={() => { setData(null); setErr(null); }}>{t('expense.table.back') as string}</ActionButton>
        <ActionButton tone="primary" size="md" loading={busy} disabled={!chosen.length} data-testid="purchase-save" onClick={save}>{t('expense.import.save', { n: chosen.length }) as string}</ActionButton>
      </>
    ) : undefined;

  return (
    <StandardModal open onClose={onClose} title={t('expense.import.title') as string} size="xl" footer={footer}>
      {!data && <TableInputStep<PurchasePreview> kind="purchase" preview={(i) => previewPurchases(businessId, i)} onRead={(r) => { setData(r); setLines(r.lines); setShown(SHOW); }} />}
      {err && <Err role="alert">{err}</Err>}
      {data && result && <Hint as="div" data-testid="purchase-result">{t('expense.import.result', { created: result.created, excluded: result.excluded, exists: result.exists, skipped: result.skipped }) as string}</Hint>}
      {data && !result && (
        <>
          <Hint as="div" data-testid="purchase-counts">
            {([['read', data.read], ['fresh', data.counts.new], ['exists', data.counts.exists], ['same', data.counts.same_as_manual], ['bad', data.skipped.unreadable], ['zero', data.skipped.zero], ['remembered', same]] as [string, number][])
              .filter(([k, n]) => n > 0 || k === 'read' || k === 'fresh').map(([k, n]) => t(`expense.import.count.${k}`, { n }) as string).join(' · ')}
          </Hint>
          {open.length === 0 && <Hint as="div">{t('expense.import.nothing') as string}</Hint>}
          {open.length > 0 && (
            <Box>
              {open.slice(0, shown).map((l) => (
                <Line key={l.key} data-testid="purchase-line">
                  <Who>
                    <b>{l.vendor_name || l.vendor_biz_no || '—'}</b>
                    <small>
                      {l.date}{l.description ? ` · ${l.description}` : ''}
                      {l.status === 'same_as_manual' && <Chip $warn>{t('expense.import.sameAsManual') as string}</Chip>}
                      {l.remembered && <Chip>{t('expense.import.asLast') as string}</Chip>}
                      {l.total_differs && <Chip $warn>{t('expense.import.totalDiffers') as string}</Chip>}
                    </small>
                  </Who>
                  <Money>{formatMoney(l.total, 'KRW')}</Money>
                  <Pick><PlanQSelect size="sm" isSearchable={false} options={actions} value={actions.find((o) => o.value === l.action)} onChange={(o) => patch(l.key, { action: (o as Opt).value as PurchaseAction })} /></Pick>
                  {l.action !== 'skip' && <Pick><PlanQSelect size="sm" options={cats} value={cats.find((o) => o.value === l.category)} onChange={(o) => patch(l.key, { category: (o as Opt).value })} /></Pick>}
                  {l.action === 'add' && <Pick><PlanQSelect size="sm" options={projects} value={projects.find((o) => o.value === String(l.project_id || '')) || projects[0]} onChange={(o) => patch(l.key, { project_id: Number((o as Opt).value) || null })} /></Pick>}
                </Line>
              ))}
            </Box>
          )}
          {open.length > shown && <ActionButton tone="secondary" size="sm" onClick={() => setShown((n) => n + SHOW)}>{t('expense.more', { n: open.length - shown }) as string}</ActionButton>}
        </>
      )}
    </StandardModal>
  );
}

const Box = styled.div`flex-shrink: 0; border: 1px solid #E2E8F0; border-radius: 10px;`;
const Line = styled.div`
  display: grid; grid-template-columns: minmax(0, 1fr) 110px 150px 140px 150px; gap: 8px; align-items: center; padding: 10px 12px;
  & + & { border-top: 1px solid #F1F5F9; }
  @media (max-width: 860px) { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); & > :first-child { grid-column: 1 / -1; } }
`;
const Who = styled.div`
  min-width: 0; display: flex; flex-direction: column; gap: 3px;
  b { font-size: 0.8125rem; font-weight: 600; color: #0F172A; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  small { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; font-size: 0.6875rem; color: #64748B; }
`;
const Money = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A; text-align: right; font-variant-numeric: tabular-nums; @media (max-width: 860px) { text-align: left; }`;
const Pick = styled.div`min-width: 0;`;
