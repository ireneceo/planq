// [홈택스 일괄발급 파일] — 발행할 세금계산서를 골라 홈택스 양식 엑셀을 만든다.
//   PlanQ 는 발행하지 않는다. 파일을 홈택스에 올려 발급하고 승인번호를 묶음 카드(HometaxBatchCard)에 적는다.
import { useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import StandardModal from '../../components/Common/StandardModal';
import ActionButton from '../../components/Common/ActionButton';
import SingleDateField from '../../components/Common/SingleDateField';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import { formatMoney, type Currency } from '../../services/invoices';
import {
  createHometaxBatch, downloadHometaxFile, getHometaxCandidates, type HometaxCandidates, type HometaxUnit,
} from '../../services/invoiceExports';
import { exportErrorText } from './exportError';

const CLIENT_FIX = ['no_tax_id', 'no_name', 'no_ceo'];

export default function HometaxExportModal({ businessId, onClose, onCreated }: { businessId: number; onClose: () => void; onCreated: () => void }) {
  const { t } = useTranslation('qbill');
  const navigate = useNavigate();
  const [data, setData] = useState<HometaxCandidates | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [oneDate, setOneDate] = useState<string | null>(null);   // null = 건마다(입금일·오늘)
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getHometaxCandidates(businessId)
      .then(d => { if (!cancelled) { setData(d); setPicked(new Set(d.units.slice(0, d.max_units).map(u => u.key))); } })
      .catch(e => { if (!cancelled) setErr(exportErrorText(t, e)); });
    return () => { cancelled = true; };
  }, [businessId, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const chosen = useMemo(() => (data?.units || []).filter(u => picked.has(u.key)), [data, picked]);
  const sum = (k: 'supply' | 'vat') => chosen.reduce((a, u) => a + u[k], 0);
  const blocked = !data ? null
    : data.supplier_missing.length ? 'supplier'
      : chosen.length === 0 ? 'none'
        : chosen.length > data.max_units ? 'tooMany'
          : oneDate && oneDate > data.today ? 'future' : null;

  const toggle = (key: string) => setPicked(s => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const allOn = !!data && data.units.length > 0 && chosen.length === data.units.length;
  const toggleAll = () => setPicked(allOn ? new Set() : new Set((data?.units || []).map(u => u.key)));

  const create = async () => {
    setBusy(true); setErr(null);
    let made: string;
    try {
      made = (await createHometaxBatch(businessId, chosen, oneDate)).batch_key;
    } catch (e) {
      setErr(exportErrorText(t, e)); setBusy(false); setReloadKey(k => k + 1);   // 그 사이 바뀐 목록을 다시 읽는다
      return;
    }
    // 묶음은 이미 생겼다 — 내려받기가 실패해도 카드에서 다시 받을 수 있으니 창은 닫는다
    await downloadHometaxFile(businessId, made).catch(() => null);
    onCreated();
  };

  const nameOf = (u: HometaxUnit) => `${u.invoice_number}${u.installment_no ? ` · ${t('taxInvoices.misc.roundSuffix', { n: u.installment_no })}` : ''}`;

  return (
    <StandardModal
      open onClose={onClose} title={t('exports.hometax.button') as string} size="xl"
      footer={(
        <Foot>
          <Total data-testid="hometax-total">
            {t('exports.hometax.total', { n: chosen.length, supply: formatMoney(sum('supply'), 'KRW'), vat: formatMoney(sum('vat'), 'KRW') }) as string}
            {blocked && blocked !== 'supplier' && <Why>{t(`exports.hometax.blocked.${blocked}`, { max: data?.max_units }) as string}</Why>}
          </Total>
          <ActionButton tone="secondary" size="md" onClick={onClose}>{t('exports.cancel') as string}</ActionButton>
          <ActionButton tone="primary" size="md" loading={busy} disabled={!data || !!blocked} data-testid="hometax-create" onClick={create}>{t('exports.hometax.create') as string}</ActionButton>
        </Foot>
      )}
    >
      <Steps>
        {['step1', 'step2', 'step3'].map(k => <li key={k}>{t(`exports.hometax.${k}`) as string}</li>)}
      </Steps>
      {err && <Err role="alert">{err}</Err>}
      {!data && !err && <Muted>{t('common.loading') as string}</Muted>}
      {data && data.supplier_missing.length > 0 && (
        <Err role="alert">
          {t('exports.hometax.supplierMissing', { items: data.supplier_missing.map(k => t(`exports.hometax.supplier.${k}`)).join(' · ') }) as string}{' '}
          <LinkBtn type="button" onClick={() => { onClose(); navigate('/business/settings/legal'); }}>{t('exports.hometax.fixSupplier') as string}</LinkBtn>
        </Err>
      )}
      {data && data.units.length === 0 && <Muted>{t('exports.hometax.empty') as string}</Muted>}
      {data && data.units.length > 0 && (
        <>
          <DateRow>
            <b>{t('exports.hometax.writtenDate') as string}</b>
            <SegmentedToggle role="group">
              <SegmentedBtn type="button" $active={!oneDate} aria-pressed={!oneDate} onClick={() => setOneDate(null)}>{t('exports.hometax.datePer') as string}</SegmentedBtn>
              <SegmentedBtn type="button" $active={!!oneDate} aria-pressed={!!oneDate} onClick={() => setOneDate(d => d || data.today)}>{t('exports.hometax.dateOne') as string}</SegmentedBtn>
            </SegmentedToggle>
            {oneDate && <SingleDateField value={oneDate} onChange={setOneDate} size="md" />}
          </DateRow>
          <Table>
            <HeadRow>
              <label><input type="checkbox" checked={allOn} onChange={toggleAll} aria-label={t('exports.hometax.selectAll') as string} /></label>
              <span>{t('taxInvoices.col.recipient') as string}</span><span>{t('exports.hometax.writtenDate') as string}</span>
              <i>{t('taxInvoices.issueModal.supplyAmt') as string}</i><i>{t('taxInvoices.issueModal.vat') as string}</i><span>{t('exports.hometax.code') as string}</span>
            </HeadRow>
            {data.units.map(u => (
              <UnitRow key={u.key} data-testid="hometax-unit">
                <input type="checkbox" checked={picked.has(u.key)} onChange={() => toggle(u.key)} />
                <Who><b>{u.recipient_name}</b><small>{nameOf(u)}{u.email_blank ? ` · ${t('exports.hometax.emailBlank')}` : ''}</small></Who>
                <span>{oneDate || u.written_date}</span>
                <i>{formatMoney(u.supply, 'KRW')}</i><i>{formatMoney(u.vat, 'KRW')}</i>
                <span>{t(`exports.hometax.codes.${u.receipt_code}`) as string}</span>
              </UnitRow>
            ))}
          </Table>
        </>
      )}
      {data && data.excluded.length > 0 && (
        <div>
          <SubTitle>{t('exports.hometax.excluded', { n: data.excluded.length }) as string}</SubTitle>
          <Table>
            {data.excluded.map(u => (
              <OutRow key={u.key}>
                <Who><b>{u.recipient_name || '—'}</b><small>{nameOf(u)} · {formatMoney(u.amount, u.currency as Currency)}</small></Who>
                <span>
                  {t(`exports.hometax.reason.${u.reason}`) as string}{' '}
                  {u.client_id && CLIENT_FIX.includes(u.reason || '') && (
                    <LinkBtn type="button" onClick={() => { onClose(); navigate(`/sale/${u.client_id}`); }}>{t('exports.hometax.fixClient') as string}</LinkBtn>
                  )}
                </span>
              </OutRow>
            ))}
          </Table>
        </div>
      )}
    </StandardModal>
  );
}

const GRID = '20px minmax(0, 1fr) 96px 112px 100px 48px';
const Steps = styled.ol`
  flex-shrink: 0; margin: 0; padding: 12px 14px 12px 32px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px;
  font-size: 0.8125rem; line-height: 1.7; color: #334155;
`;
const Err = styled.div`font-size: 0.8125rem; line-height: 1.6; color: #991B1B; background: #FEF2F2; padding: 10px 12px; border-radius: 8px;`;
const Muted = styled.div`font-size: 0.8125rem; color: #64748B; text-align: center; padding: 24px 12px;`;
const LinkBtn = styled.button`border: none; background: none; padding: 0; color: #0F766E; font: inherit; font-weight: 600; text-decoration: underline; cursor: pointer;`;
const DateRow = styled.div`display: flex; align-items: center; flex-wrap: wrap; gap: 10px; font-size: 0.8125rem; color: #0F172A;`;
/* 창 본문은 세로 flex 라 overflow:hidden 인 표가 먼저 눌린다 — 줄어들지 않게 */
const Table = styled.div`flex-shrink: 0; border: 1px solid #E2E8F0; border-radius: 10px; overflow: hidden;`;
const HeadRow = styled.div`
  display: grid; grid-template-columns: ${GRID}; gap: 10px; align-items: center; padding: 8px 12px;
  background: #F8FAFC; font-size: 0.6875rem; font-weight: 700; color: #64748B;
  i { font-style: normal; text-align: right; }
  @media (max-width: 640px) { grid-template-columns: 20px 1fr; & > :nth-child(n+3) { display: none; } }
`;
const UnitRow = styled.label`
  display: grid; grid-template-columns: ${GRID}; gap: 10px; align-items: center; padding: 10px 12px;
  border-top: 1px solid #F1F5F9; font-size: 0.8125rem; color: #0F172A; cursor: pointer;
  &:hover { background: #F8FAFC; }
  input { width: 1rem; height: 1rem; accent-color: #14B8A6; }
  i { font-style: normal; text-align: right; font-variant-numeric: tabular-nums; }
  @media (max-width: 640px) {
    grid-template-columns: 20px auto auto 1fr;
    & > :nth-child(2) { grid-column: 2 / -1; }
    & > :nth-child(3) { grid-column: 2; font-size: 0.75rem; color: #64748B; }
    & > :nth-child(6) { display: none; }
  }
`;
const Who = styled.span`
  display: flex; flex-direction: column; gap: 2px; min-width: 0;
  b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  small { font-size: 0.6875rem; color: #64748B; }
`;
const SubTitle = styled.div`font-size: 0.75rem; font-weight: 700; color: #64748B; margin-bottom: 6px;`;
const OutRow = styled.div`
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 10px; align-items: center; padding: 10px 12px;
  font-size: 0.75rem; color: #64748B; & + & { border-top: 1px solid #F1F5F9; }
  @media (max-width: 640px) { grid-template-columns: 1fr; gap: 4px; }
`;
const Foot = styled.div`display: flex; align-items: center; gap: 8px; width: 100%; @media (max-width: 640px) { flex-wrap: wrap; justify-content: flex-end; }`;
const Total = styled.div`
  flex: 1; font-size: 0.8125rem; font-weight: 600; color: #0F172A; font-variant-numeric: tabular-nums;
  @media (max-width: 640px) { flex: 1 0 100%; }
`;
const Why = styled.div`font-size: 0.75rem; font-weight: 500; color: #B45309; margin-top: 2px;`;
