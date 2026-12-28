// 통장 내역으로 입금 확인 — 입금 줄과 받을 청구를 견주어 제안하고, 대표가 고른 것만 결제 완료로 바꾼다.
//   통장 내역은 저장하지 않는다. 확정은 손으로 [결제 완료]를 누른 것과 같은 길(services/invoicePayments).
import { useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../../components/Common/StandardModal';
import ActionButton from '../../components/Common/ActionButton';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import PlanQSelect from '../../components/Common/PlanQSelect';
import { formatMoney } from '../../services/invoices';
import { applyBank, previewBank, type BankApplyResult, type BankLine, type BankPreview, type BankResult, type BankUnit } from '../../services/expenses';
import TableInputStep from './TableInputStep';
import { Chip, Err, Hint, expenseErrorText } from './expenseUi';

type Opt = { value: string; label: string };
const OPEN: BankResult[] = ['sure', 'candidate', 'bundle', 'amount_differs'];
const FOLDED: BankResult[] = ['none', 'paid', 'used'];

export default function BankMatchModal({ businessId, onClose, onDone }: { businessId: number; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation('qbill');
  const [data, setData] = useState<BankPreview | null>(null);
  const [on, setOn] = useState<Set<string>>(new Set());
  const [pick, setPick] = useState<Record<string, string>>({});       // 후보가 여럿인 줄에서 고른 청구
  const [folded, setFolded] = useState<Set<BankResult>>(new Set(FOLDED));
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<BankApplyResult | null>(null);

  const units = useMemo(() => new Map((data?.units || []).map((u) => [u.key, u])), [data]);
  const read = (r: BankPreview) => { setData(r); setOn(new Set(r.lines.filter((l) => l.result === 'sure').map((l) => l.bank_ref))); setPick({}); };
  const keysOf = (l: BankLine): string[] => (l.result === 'candidate' && l.units.length > 1 ? (pick[l.bank_ref] ? [pick[l.bank_ref]] : []) : l.units);
  const chosen = (data?.lines || []).filter((l) => on.has(l.bank_ref) && keysOf(l).length > 0);
  const sum = chosen.reduce((s, l) => s + l.amount, 0);
  // 같은 청구를 두 줄에 고르면 하나만 된다 — 미리 막는다
  const taken = new Map<string, number>();
  chosen.forEach((l) => keysOf(l).forEach((k) => taken.set(k, (taken.get(k) || 0) + 1)));
  const clash = [...taken.values()].some((n) => n > 1);
  const toggle = (ref: string) => setOn((s) => { const n = new Set(s); if (n.has(ref)) n.delete(ref); else n.add(ref); return n; });
  const unitText = (u: BankUnit) => `${u.invoice_number}${u.installment_no ? ` · ${t('taxInvoices.misc.roundSuffix', { n: u.installment_no })}` : ''} · ${u.client_name}`;

  const apply = async () => {
    setAsking(false); setBusy(true); setErr(null);
    try {
      const r = await applyBank(businessId, chosen.map((l) => ({
        bank_ref: l.bank_ref, date: l.date, time: l.time, amount: l.amount, text: l.text,
        units: keysOf(l).map((k) => { const u = units.get(k) as BankUnit; return { invoice_id: u.invoice_id, installment_id: u.installment_id }; }),
      })));
      setResult(r); onDone();
    } catch (e) { setErr(expenseErrorText(t, e)); } finally { setBusy(false); }
  };

  const target = (l: BankLine) => {
    if (l.result === 'candidate' && l.units.length > 1) {
      const opts: Opt[] = l.units.map((k) => { const u = units.get(k) as BankUnit; return { value: k, label: `${unitText(u)}${u.due_date ? ` · ${t('expense.bank.due', { date: u.due_date })}` : ''}` }; });
      return <PlanQSelect size="sm" options={opts} value={opts.find((o) => o.value === pick[l.bank_ref]) || null} placeholder={t('expense.bank.choose') as string}
        onChange={(o) => { const v = (o as Opt | null)?.value || ''; setPick((p) => ({ ...p, [l.bank_ref]: v })); if (v) setOn((s) => new Set(s).add(l.bank_ref)); }} />;
    }
    return l.units.map((k) => { const u = units.get(k); return u ? <span key={k}>{unitText(u)}{l.result !== 'sure' ? ` · ${formatMoney(u.amount, 'KRW')}` : ''}</span> : null; });
  };

  const footer = result ? <ActionButton tone="primary" size="md" onClick={onClose}>{t('expense.table.close') as string}</ActionButton>
    : data ? (
      <>
        <ActionButton tone="secondary" size="md" onClick={() => { setData(null); setErr(null); }}>{t('expense.table.back') as string}</ActionButton>
        <ActionButton tone="primary" size="md" loading={busy} disabled={!chosen.length || clash} data-testid="bank-apply" onClick={() => setAsking(true)}>{t('expense.bank.apply', { n: chosen.length, amount: formatMoney(sum, 'KRW') }) as string}</ActionButton>
      </>
    ) : undefined;

  return (
    <StandardModal open onClose={onClose} title={t('expense.bank.title') as string} size="lg" footer={footer}>
      {!data && <><Hint>{t('expense.bank.privacy') as string}</Hint><TableInputStep<BankPreview> kind="bank" preview={(i) => previewBank(businessId, i)} onRead={read} /></>}
      {err && <Err role="alert">{err}</Err>}
      {result && (
        <Hint as="div" data-testid="bank-result">
          {t('expense.bank.result', { n: result.applied, amount: formatMoney(result.amount, 'KRW') }) as string}
          {result.skipped.map((s) => { const l = data?.lines.find((x) => x.bank_ref === s.bank_ref); return <div key={s.bank_ref}>{l ? `${l.date} ${l.text} ${formatMoney(l.amount, 'KRW')} — ` : ''}{t(`expense.bank.skip.${s.reason}`, { defaultValue: s.reason }) as string}</div>; })}
        </Hint>
      )}
      {data && !result && (
        <>
          <Hint as="div" data-testid="bank-counts">{t('expense.bank.counts', { n: data.lines.length, out: data.skipped.withdrawal, bad: data.skipped.unreadable }) as string}</Hint>
          {clash && <Err role="alert">{t('expense.bank.clash') as string}</Err>}
          {data.lines.length === 0 && <Hint as="div">{t('expense.bank.nothing') as string}</Hint>}
          {[...OPEN, ...FOLDED].filter((k) => data.counts[k] > 0).map((k) => (
            <Group key={k} data-testid={`bank-group-${k}`}>
              <GroupHead type="button" aria-expanded={!folded.has(k)} onClick={() => setFolded((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; })}>
                <b>{t(`expense.bank.group.${k}`) as string} {data.counts[k]}</b><span>{t(`expense.bank.groupHint.${k}`) as string}</span>
              </GroupHead>
              {!folded.has(k) && data.lines.filter((l) => l.result === k).map((l) => {
                const can = k === 'sure' || k === 'candidate' || k === 'bundle';
                return (
                  <Line key={l.bank_ref} data-testid="bank-line">
                    {can ? <input type="checkbox" checked={on.has(l.bank_ref) && keysOf(l).length > 0} disabled={!keysOf(l).length} onChange={() => toggle(l.bank_ref)} aria-label={`${l.date} ${l.text}`} /> : <i />}
                    <From><b>{l.text || '—'}</b><small>{l.date}{l.time ? ` ${l.time.slice(0, 5)}` : ''}</small></From>
                    <Money>{formatMoney(l.amount, 'KRW')}</Money>
                    <To>
                      {target(l)}
                      {l.duplicate && <Chip $warn>{t('expense.bank.duplicate') as string}</Chip>}
                      {l.diff !== null && <Chip $warn>{t('expense.bank.diff', { amount: `${l.diff > 0 ? '+' : ''}${formatMoney(l.diff, 'KRW')}` }) as string}</Chip>}
                    </To>
                  </Line>
                );
              })}
            </Group>
          ))}
        </>
      )}
      <ConfirmDialog
        isOpen={asking} variant="info" onClose={() => setAsking(false)} onConfirm={apply} title={t('expense.bank.title') as string}
        message={t('expense.bank.ask', { n: chosen.length, amount: formatMoney(sum, 'KRW') }) as string} confirmText={t('expense.bank.confirm') as string}
      />
    </StandardModal>
  );
}

const Group = styled.div`flex-shrink: 0; border: 1px solid #E2E8F0; border-radius: 10px;`;
const GroupHead = styled.button`
  width: 100%; display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; padding: 10px 12px; border: none; background: #F8FAFC; border-radius: 10px; cursor: pointer; text-align: left; font-family: inherit;
  b { font-size: 0.8125rem; color: #0F172A; } span { font-size: 0.75rem; color: #64748B; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: -2px; }
`;
const Line = styled.div`
  display: grid; grid-template-columns: 18px minmax(0, 1fr) 104px minmax(0, 1.4fr); gap: 10px; align-items: center; padding: 10px 12px; border-top: 1px solid #F1F5F9;
  input { width: 1rem; height: 1rem; margin: 0; accent-color: #14B8A6; }
  @media (max-width: 640px) { grid-template-columns: 18px minmax(0, 1fr) auto; & > :nth-child(4) { grid-column: 2 / -1; } }
`;
const From = styled.div`
  min-width: 0; display: flex; flex-direction: column; gap: 2px;
  b { font-size: 0.8125rem; font-weight: 600; color: #0F172A; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  small { font-size: 0.6875rem; color: #64748B; }
`;
const Money = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A; text-align: right; font-variant-numeric: tabular-nums;`;
const To = styled.div`min-width: 0; display: flex; flex-direction: column; align-items: stretch; gap: 4px; font-size: 0.75rem; color: #475569; & > ${Chip} { align-self: flex-start; }`;
