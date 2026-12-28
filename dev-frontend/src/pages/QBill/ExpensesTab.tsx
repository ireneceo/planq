// Q bill «비용» 탭 — 나간 돈 입력·고정비·매입 자료 가져오기 (대표에게만 보임 · docs/EXPENSE_BANK_MATCH_DESIGN.md §9.1)
import { useCallback, useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { joinRoom, leaveRoom, onSocket } from '../../services/socket';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import ActionButton from '../../components/Common/ActionButton';
import EmptyState from '../../components/Common/EmptyState';
import PlanQSelect from '../../components/Common/PlanQSelect';
import SearchBox from '../../components/Common/SearchBox';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import { CheckFilter, FilterBar, FilterCollapsible, FilterMoreToggle, FilterSearchSlot, FilterSlot, axisOption } from '../../components/Common/filterBar';
import { formatMoney, type Currency } from '../../services/invoices';
import { todayInTz } from '../../utils/timezones';
import { listProjects } from '../../services/qtalk';
import { EXPENSE_CATEGORIES, listExpenses, type Expense, type ExpenseList } from '../../services/expenses';
import ExpenseDrawer from './ExpenseDrawer';
import OverheadList from './OverheadList';
import PurchaseImportModal from './PurchaseImportModal';
import { Chip, Err, expenseErrorText } from './expenseUi';
import { Amount, ListBox, Loading, Main, Meta, Note, PhoneOnly, Row, Summary, Title, When } from './ExpenseRow';

const PAGE = 50;
const PERIODS = ['month', 'prev', 'year', 'all'] as const;
type Opt = { value: string; label: string };

function periodOf(kind: string, today: string): { from: string; to: string } {
  const [y, m] = today.split('-').map(Number);
  const iso = (a: number, b: number, c: number) => new Date(Date.UTC(a, b, c)).toISOString().slice(0, 10);
  if (kind === 'prev') return { from: iso(y, m - 2, 1), to: iso(y, m - 1, 0) };
  if (kind === 'year') return { from: `${y}-01-01`, to: `${y}-12-31` };
  if (kind === 'all') return { from: '', to: '' };
  return { from: iso(y, m - 1, 1), to: iso(y, m, 0) };
}

export default function ExpensesTab() {
  const { t } = useTranslation('qbill');
  const { user } = useAuth();
  const businessId = Number(user?.business_id) || 0;
  const today = todayInTz('Asia/Seoul');
  const [view, setView] = useState<'expenses' | 'overheads'>('expenses');
  const [period, setPeriod] = useState('month');
  const [category, setCategory] = useState('');
  const [project, setProject] = useState('');
  const [word, setWord] = useState('');
  const [query, setQuery] = useState('');
  const [excluded, setExcluded] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [data, setData] = useState<ExpenseList | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [importing, setImporting] = useState(false);
  const [projects, setProjects] = useState<Opt[]>([]);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => { const id = window.setTimeout(() => setQuery(word.trim()), 300); return () => window.clearTimeout(id); }, [word]);
  useEffect(() => {
    if (!businessId) return;
    listProjects(businessId).then((ps) => setProjects(ps.map((p) => ({ value: String(p.id), label: p.name })))).catch(() => setProjects([]));
  }, [businessId]);
  useEffect(() => {
    if (!businessId || view !== 'expenses') return;
    let cancelled = false;
    listExpenses(businessId, { ...periodOf(period, today), category, project_id: project, q: query, show_excluded: excluded ? 1 : '', limit: Math.min(limit, 200) })
      .then((d) => { if (!cancelled) { setData(d); setErr(null); } })
      .catch((e) => { if (!cancelled) setErr(expenseErrorText(t, e)); });
    return () => { cancelled = true; };
  }, [businessId, view, period, category, project, query, excluded, limit, today, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useVisibilityRefresh(reload);
  useEffect(() => {
    if (!businessId) return;
    let timer: number | null = null;
    const room = `business:${businessId}`;
    joinRoom(room);
    const off = onSocket('expense:updated', () => { if (timer) window.clearTimeout(timer); timer = window.setTimeout(reload, 250); });
    return () => { if (timer) window.clearTimeout(timer); off(); leaveRoom(room); };
  }, [businessId, reload]);

  const periodOpts = useMemo<Opt[]>(() => PERIODS.map((p) => ({ value: p, label: t(`expense.period.${p}`) as string })), [t]);
  const catOpts = useMemo<Opt[]>(() => [axisOption(t('expense.categoryLabel') as string), ...EXPENSE_CATEGORIES.map((c) => ({ value: c as string, label: t(`expense.category.${c}`) as string }))], [t]);
  const noProject = t('expense.noProject') as string;
  const projOpts = useMemo<Opt[]>(() => [axisOption(t('expense.project') as string), { value: 'none', label: noProject }, ...projects], [t, projects, noProject]);
  const pickOpts = useMemo<Opt[]>(() => [{ value: '', label: noProject }, ...projects], [projects, noProject]);
  const pick = (set: (v: string) => void) => (o: unknown) => { set((o as Opt | null)?.value || ''); setLimit(PAGE); };
  const active = [category, project].filter(Boolean).length + (excluded ? 1 : 0);
  const filtered = !!(category || project || query);
  const cur = (data?.totals.currency || 'KRW') as Currency;
  const done = () => { setAdding(false); setEditing(null); reload(); };

  return (
    <div data-testid="expenses-tab">
      <Top>
        <SegmentedToggle role="group">
          {(['expenses', 'overheads'] as const).map((v) => (
            <SegmentedBtn key={v} type="button" $active={view === v} aria-pressed={view === v} data-testid={`expense-view-${v}`} onClick={() => { setView(v); setAdding(false); }}>{t(`expense.view.${v}`) as string}</SegmentedBtn>
          ))}
        </SegmentedToggle>
        <Buttons>
          {view === 'expenses' && <ActionButton tone="secondary" size="sm" data-testid="purchase-import-open" onClick={() => setImporting(true)}>{t('expense.import.open') as string}</ActionButton>}
          <ActionButton tone="primary" size="sm" data-testid="expense-add" onClick={() => setAdding(true)}>{t(view === 'expenses' ? 'expense.add' : 'expense.overhead.add') as string}</ActionButton>
        </Buttons>
      </Top>

      {view === 'overheads' ? (
        <OverheadList businessId={businessId} today={today} reloadKey={reloadKey} adding={adding} onAdd={() => setAdding(true)} onCloseAdd={() => setAdding(false)} />
      ) : (
        <>
          <FilterBar>
            <FilterSearchSlot><SearchBox value={word} onChange={setWord} placeholder={t('expense.search') as string} /></FilterSearchSlot>
            <FilterMoreToggle open={filtersOpen} onToggle={() => setFiltersOpen((o) => !o)} activeCount={active} label={t('expense.filter') as string} />
            <FilterCollapsible $open={filtersOpen}>
              <FilterSlot width={130} testId="expense-period"><PlanQSelect size="sm" isSearchable={false} options={periodOpts} value={periodOpts.find((o) => o.value === period)} onChange={pick(setPeriod)} /></FilterSlot>
              <FilterSlot width={160}><PlanQSelect size="sm" options={catOpts} value={catOpts.find((o) => o.value === category)} onChange={pick(setCategory)} /></FilterSlot>
              <FilterSlot width={180}><PlanQSelect size="sm" options={projOpts} value={projOpts.find((o) => o.value === project)} onChange={pick(setProject)} /></FilterSlot>
              <CheckFilter><input type="checkbox" checked={excluded} onChange={(e) => { setExcluded(e.target.checked); setLimit(PAGE); }} />{t('expense.onlyExcluded', { n: data?.totals.excluded_count || 0 }) as string}</CheckFilter>
            </FilterCollapsible>
          </FilterBar>
          {err && <Err role="alert">{err}</Err>}
          {!data && !err && <Loading>{t('common.loading') as string}</Loading>}
          {data && <Summary data-testid="expense-summary">{t('expense.summary', { amount: formatMoney(data.totals.counted_total, cur), n: data.totals.count }) as string}</Summary>}
          {data && data.rows.length === 0 && (filtered || excluded || period !== 'month'
            ? <Loading>{t('expense.noMatch') as string}</Loading>
            : <EmptyState title={t('expense.empty') as string} description={t('expense.emptyDesc') as string} ctaLabel={t('expense.add') as string} onCta={() => setAdding(true)} />)}
          {data && data.rows.length > 0 && (
            <ListBox>
              {data.rows.map((e) => (
                <Row key={e.id} type="button" data-testid="expense-row" onClick={() => setEditing(e)}>
                  <When>{e.incurred_on}</When>
                  <Main>
                    <Title>{e.vendor_name || e.description || (t(`expense.category.${e.category}`) as string)}</Title>
                    <Meta>
                      <PhoneOnly>{e.incurred_on}</PhoneOnly>
                      <span>{t(`expense.category.${e.category}`, { defaultValue: e.category }) as string}</span>
                      {e.vendor_name && e.description && <span>{e.description}</span>}
                      {e.project_name && <span>{e.project_name}</span>}
                      {e.source === 'hometax' && <Chip>{t('expense.fromHometax') as string}</Chip>}
                      {!e.counted && <Chip $warn>{t(`expense.excluded.${e.exclude_reason || 'not_expense'}`) as string}</Chip>}
                    </Meta>
                  </Main>
                  <Amount><b>{formatMoney(e.total_amount, e.currency as Currency)}</b>{e.vat_amount !== 0 && <small>{t('expense.vatPart', { amount: formatMoney(e.vat_amount, e.currency as Currency) }) as string}</small>}</Amount>
                </Row>
              ))}
            </ListBox>
          )}
          {data && data.total > data.rows.length && data.rows.length < 200 && <More><ActionButton tone="secondary" size="sm" onClick={() => setLimit((l) => l + PAGE)}>{t('expense.more', { n: data.total - data.rows.length }) as string}</ActionButton></More>}
          {data && data.total > data.rows.length && data.rows.length >= 200 && <Note>{t('expense.tooMany', { n: data.total }) as string}</Note>}
          <Note>{t('expense.vatBasis') as string}</Note>
        </>
      )}

      {view === 'expenses' && (adding || editing) && <ExpenseDrawer key={editing?.id || 'new'} businessId={businessId} currency={cur} today={today} row={editing} projects={pickOpts} onClose={() => { setAdding(false); setEditing(null); }} onDone={done} />}
      {importing && <PurchaseImportModal businessId={businessId} projects={pickOpts} onClose={() => setImporting(false)} onDone={reload} />}
    </div>
  );
}

const Top = styled.div`display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; margin-bottom: 10px;`;
const Buttons = styled.div`display: flex; gap: 8px; flex-wrap: wrap; margin-left: auto;`;
const More = styled.div`display: flex; justify-content: center; margin-top: 12px;`;
