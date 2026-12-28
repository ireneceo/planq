// 고정비 — 매달·분기·해마다 나가는 돈. 인사이트가 날 수만큼 나눠 센다(services/expenseLedger).
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import CreateDrawer from '../../components/Common/CreateDrawer';
import ActionButton from '../../components/Common/ActionButton';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import EmptyState from '../../components/Common/EmptyState';
import PlanQSelect from '../../components/Common/PlanQSelect';
import SingleDateField from '../../components/Common/SingleDateField';
import { formatMoney, type Currency } from '../../services/invoices';
import {
  OVERHEAD_CATEGORIES, OVERHEAD_CYCLES, createOverhead, deleteOverhead, listOverheads, updateOverhead, type Overhead,
} from '../../services/expenses';
import { Chip, Err, Field, Hint, Label, TextInput, Two, expenseErrorText, readMoney } from './expenseUi';
import { Amount, ListBox, Loading, Main, Meta, Note, Row, Summary, Title } from './ExpenseRow';

type Data = { items: Overhead[]; monthly_total: number; currency: string };

export default function OverheadList({ businessId, today, reloadKey, adding, onAdd, onCloseAdd }: {
  businessId: number; today: string; reloadKey: number; adding: boolean; onAdd: () => void; onCloseAdd: () => void;
}) {
  const { t } = useTranslation('qbill');
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState<Overhead | null>(null);
  const load = useCallback(() => listOverheads(businessId).then((d) => { setData(d); setErr(null); }).catch((e) => setErr(expenseErrorText(t, e))), [businessId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load, reloadKey]);
  const close = () => { setEditing(null); onCloseAdd(); };

  return (
    <>
      <Hint>{t('expense.overhead.hint') as string}</Hint>
      {err && <Err role="alert">{err}</Err>}
      {!data && !err && <Loading>{t('common.loading') as string}</Loading>}
      {data && data.items.length === 0 && <EmptyState title={t('expense.overhead.empty') as string} description={t('expense.overhead.emptyDesc') as string} ctaLabel={t('expense.overhead.add') as string} onCta={onAdd} />}
      {data && data.items.length > 0 && (
        <>
          <Summary data-testid="overhead-summary">{t('expense.overhead.monthly', { amount: formatMoney(data.monthly_total, data.currency as Currency) }) as string}</Summary>
          <ListBox>
            {data.items.map((o) => (
              <Row key={o.id} type="button" data-testid="overhead-row" onClick={() => setEditing(o)}>
                <Main>
                  <Title>{o.name}</Title>
                  <Meta>
                    <span>{t(`expense.overhead.category.${o.category}`) as string}</span>
                    {(o.starts_at || o.ends_at) && <span>{o.starts_at || ''} ~ {o.ends_at || ''}</span>}
                    {o.ends_at && o.ends_at < today && <Chip>{t('expense.overhead.ended') as string}</Chip>}
                  </Meta>
                </Main>
                <Amount><b>{formatMoney(o.amount, data.currency as Currency)}</b><small>{t(`expense.overhead.cycle.${o.cycle}`) as string}</small></Amount>
              </Row>
            ))}
          </ListBox>
          <Note>{t('expense.overhead.payrollHint') as string}</Note>
        </>
      )}
      {(adding || editing) && <OverheadDrawer key={editing?.id || 'new'} businessId={businessId} row={editing} onClose={close} onDone={() => { close(); load(); }} />}
    </>
  );
}

function OverheadDrawer({ businessId, row, onClose, onDone }: { businessId: number; row: Overhead | null; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation('qbill');
  const [name, setName] = useState(row?.name || '');
  const [category, setCategory] = useState(row?.category || 'other');
  const [amount, setAmount] = useState(row ? String(row.amount) : '');
  const [cycle, setCycle] = useState(row?.cycle || 'monthly');
  const [from, setFrom] = useState(row?.starts_at || '');
  const [to, setTo] = useState(row?.ends_at || '');
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const cats = OVERHEAD_CATEGORIES.map((c) => ({ value: c as string, label: t(`expense.overhead.category.${c}`) as string }));
  const cycles = OVERHEAD_CYCLES.map((c) => ({ value: c as string, label: t(`expense.overhead.cycle.${c}`) as string }));
  const n = readMoney(amount);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setErr(null);
    try { await fn(); onDone(); } catch (e) { setErr(expenseErrorText(t, e)); setBusy(false); }
  };
  const save = () => {
    const data = { name, category, amount: n, cycle, starts_at: from || null, ends_at: to || null };
    return run(() => (row ? updateOverhead(businessId, row.id, data) : createOverhead(businessId, data)));
  };
  return (
    <>
      <CreateDrawer
        open onClose={onClose} title={t(row ? 'expense.overhead.edit' : 'expense.overhead.add') as string} onSubmit={save} submitting={busy}
        submitDisabled={!name.trim() || !n || n < 0} submitTestId="overhead-save" submitLabel={t('expense.save') as string}
        leftSlot={row ? <ActionButton tone="danger" size="md" disabled={busy} onClick={() => setAsking(true)}>{t('expense.delete') as string}</ActionButton> : undefined}
      >
        {err && <Err role="alert">{err}</Err>}
        {/* draft-exempt: 고정비 이름 한 줄 — 남길 글이 아니다 */}
        <Field><Label htmlFor="overhead-name">{t('expense.overhead.name') as string}</Label><TextInput id="overhead-name" data-testid="overhead-name" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field>
          <Label htmlFor="overhead-amount">{t('expense.overhead.amount') as string}</Label>
          <TextInput id="overhead-amount" data-testid="overhead-amount" inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Hint>{t('expense.overhead.amountHint') as string}</Hint>
        </Field>
        <Two>
          <Field><Label as="span">{t('expense.overhead.cycleLabel') as string}</Label><PlanQSelect size="md" options={cycles} value={cycles.find((c) => c.value === cycle)} onChange={(o) => setCycle((o as { value: string } | null)?.value || 'monthly')} /></Field>
          <Field><Label as="span">{t('expense.categoryLabel') as string}</Label><PlanQSelect size="md" options={cats} value={cats.find((c) => c.value === category)} onChange={(o) => setCategory((o as { value: string } | null)?.value || 'other')} /></Field>
        </Two>
        {category === 'payroll' && <Field><Hint>{t('expense.overhead.payrollHint') as string}</Hint></Field>}
        <Two>
          <Field><Label as="span">{t('expense.overhead.from') as string}</Label><SingleDateField value={from} onChange={setFrom} size="md" width="100%" placeholder={t('expense.overhead.fromAny') as string} /></Field>
          <Field><Label as="span">{t('expense.overhead.to') as string}</Label><SingleDateField value={to} onChange={setTo} size="md" width="100%" placeholder={t('expense.overhead.toAny') as string} /></Field>
        </Two>
        {(from || to) && <ActionButton tone="secondary" size="sm" onClick={() => { setFrom(''); setTo(''); }}>{t('expense.overhead.clearDates') as string}</ActionButton>}
      </CreateDrawer>
      {row && (
        <ConfirmDialog
          isOpen={asking} variant="danger" onClose={() => setAsking(false)} title={t('expense.delete') as string}
          message={t('expense.overhead.deleteAsk', { name: row.name }) as string} confirmText={t('expense.delete') as string}
          onConfirm={() => { setAsking(false); run(() => deleteOverhead(businessId, row.id)); }}
        />
      )}
    </>
  );
}
