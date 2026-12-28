// 비용 한 건 — 추가(CreateDrawer)와 고치기·지우기를 같은 서랍으로(칸이 같다).
//   홈택스에서 가져온 줄은 금액·날짜·거래처를 못 고친다(증빙과 같아야 한다) — 분류·프로젝트·셈 여부만.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import CreateDrawer from '../../components/Common/CreateDrawer';
import ActionButton from '../../components/Common/ActionButton';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import PlanQSelect from '../../components/Common/PlanQSelect';
import SingleDateField from '../../components/Common/SingleDateField';
import { Switch, SwitchKnob } from '../../components/Common/switchShell';
import { currencyDecimals, formatMoney, type Currency } from '../../services/invoices';
import { EXPENSE_CATEGORIES, createExpense, deleteExpense, updateExpense, type Expense } from '../../services/expenses';
import { Err, Field, Hint, Label, SwitchRow, TextInput, Two, expenseErrorText, readMoney } from './expenseUi';

interface Props {
  businessId: number; currency: string; today: string; row: Expense | null; projects: { value: string; label: string }[];
  onClose: () => void; onDone: () => void;
}

export default function ExpenseDrawer({ businessId, currency, today, row, projects, onClose, onDone }: Props) {
  const { t } = useTranslation('qbill');
  const imported = !!row && row.source !== 'manual';
  const [date, setDate] = useState(row?.incurred_on || today);
  const [total, setTotal] = useState(row ? String(row.total_amount) : '');
  const [vatOn, setVatOn] = useState(row ? row.vat_amount !== 0 : true);
  const [vat, setVat] = useState<string | null>(row ? String(row.vat_amount) : null);   // null = 합계에서 저절로
  const [category, setCategory] = useState(row?.category || 'other');
  const [vendor, setVendor] = useState(row?.vendor_name || '');
  const [memo, setMemo] = useState(row?.description || '');
  const [project, setProject] = useState(row?.project_id ? String(row.project_id) : '');
  const [counted, setCounted] = useState(row ? row.counted : true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const cur = (row?.currency || currency) as Currency;
  const unit = 10 ** currencyDecimals(cur);
  const n = readMoney(total);
  const autoVat = n === null ? 0 : (n * unit - Math.sign(n) * Math.round((Math.abs(n) * unit) / 1.1)) / unit;
  const vatShown = vat ?? (n === null ? '' : String(autoVat));
  const vatN = vatOn ? readMoney(vatShown || '0') : 0;
  const cats = EXPENSE_CATEGORIES.map((c) => ({ value: c as string, label: t(`expense.category.${c}`) as string }));

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setErr(null);
    try { await fn(); onDone(); } catch (e) { setErr(expenseErrorText(t, e)); setBusy(false); }
  };
  const save = () => {
    const common = { category, description: memo, project_id: project ? Number(project) : null };
    if (row && imported) return run(() => updateExpense(businessId, row.id, { ...common, counted, exclude_reason: counted ? null : row.exclude_reason || 'not_expense' }));
    const data = { ...common, incurred_on: date, total_amount: n, vat_amount: vatN, vendor_name: vendor };
    return run(() => (row ? updateExpense(businessId, row.id, data) : createExpense(businessId, data)));
  };

  return (
    <>
      <CreateDrawer
        open onClose={onClose} title={t(row ? 'expense.edit' : 'expense.add') as string} onSubmit={save} submitting={busy}
        submitDisabled={!imported && (!n || vatN === null)} submitTestId="expense-save" submitLabel={t('expense.save') as string}
        leftSlot={row ? <ActionButton tone="danger" size="md" disabled={busy} data-testid="expense-delete" onClick={() => setAsking(true)}>{t('expense.delete') as string}</ActionButton> : undefined}
      >
        {err && <Err role="alert">{err}</Err>}
        {imported && row ? (
          <Field>
            <Label as="span">{row.incurred_on} · {row.vendor_name || '—'}</Label>
            <b>{formatMoney(row.total_amount, cur)}</b>
            <Hint>{t('expense.vatPart', { amount: formatMoney(row.vat_amount, cur) }) as string} · {t('expense.importedLocked') as string}</Hint>
          </Field>
        ) : (
          <>
            <Field><Label as="span">{t('expense.date') as string}</Label><SingleDateField value={date} onChange={setDate} size="md" width="100%" /></Field>
            <Field>
              <Label htmlFor="expense-total">{t('expense.total') as string}</Label>
              <TextInput id="expense-total" data-testid="expense-total" inputMode="decimal" value={total} placeholder="0" onChange={(e) => { setTotal(e.target.value); setVat(null); }} />
            </Field>
            <SwitchRow>
              <span>{t('expense.vatIncluded') as string}</span>
              <Switch type="button" role="switch" aria-checked={vatOn} aria-label={t('expense.vatIncluded') as string} $on={vatOn} onClick={() => { setVatOn(!vatOn); setVat(null); }}><SwitchKnob $on={vatOn} /></Switch>
            </SwitchRow>
            {vatOn && (
              <Field>
                <Label htmlFor="expense-vat">{t('expense.vat') as string}</Label>
                <TextInput id="expense-vat" inputMode="decimal" value={vatShown} onChange={(e) => setVat(e.target.value)} />
                {n !== null && vatN !== null && <Hint>{t('expense.supplyPart', { amount: formatMoney(n - vatN, cur) }) as string}</Hint>}
              </Field>
            )}
            {/* draft-exempt: 거래처 이름 한 줄 — 숫자 옆 짧은 칸이라 남길 글이 아니다 */}
            <Field><Label htmlFor="expense-vendor">{t('expense.vendor') as string}</Label><TextInput id="expense-vendor" data-testid="expense-vendor" maxLength={200} value={vendor} onChange={(e) => setVendor(e.target.value)} /></Field>
          </>
        )}
        <Two>
          <Field><Label as="span">{t('expense.categoryLabel') as string}</Label><PlanQSelect size="md" options={cats} value={cats.find((c) => c.value === category)} onChange={(o) => setCategory((o as { value: string } | null)?.value || 'other')} /></Field>
          <Field><Label as="span">{t('expense.project') as string}</Label><PlanQSelect size="md" options={projects} value={projects.find((p) => p.value === project) || projects[0]} onChange={(o) => setProject((o as { value: string } | null)?.value || '')} /></Field>
        </Two>
        {/* draft-exempt: 내용 한 줄 — 숫자 옆 짧은 칸이라 남길 글이 아니다 */}
        <Field><Label htmlFor="expense-memo">{t('expense.description') as string}</Label><TextInput id="expense-memo" maxLength={300} value={memo} onChange={(e) => setMemo(e.target.value)} /></Field>
        {imported && (
          <SwitchRow>
            <span>{t('expense.countIt') as string}</span>
            <Switch type="button" role="switch" aria-checked={counted} aria-label={t('expense.countIt') as string} $on={counted} onClick={() => setCounted(!counted)}><SwitchKnob $on={counted} /></Switch>
          </SwitchRow>
        )}
      </CreateDrawer>
      {row && (
        <ConfirmDialog
          isOpen={asking} variant="danger" onClose={() => setAsking(false)} title={t('expense.delete') as string}
          message={t('expense.deleteAsk', { name: row.vendor_name || row.description || row.incurred_on, amount: formatMoney(row.total_amount, cur) }) as string}
          confirmText={t('expense.delete') as string} onConfirm={() => { setAsking(false); run(() => deleteExpense(businessId, row.id)); }}
        />
      )}
    </>
  );
}
