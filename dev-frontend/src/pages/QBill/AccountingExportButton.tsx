// [회계용 엑셀] — 기간을 골라 청구·입금·증빙·거래처를 엑셀 한 파일로 받는다(대표만 · 서버도 대표 전용).
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../../components/Common/StandardModal';
import ActionButton from '../../components/Common/ActionButton';
import SingleDateField from '../../components/Common/SingleDateField';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import { downloadAccountingFile } from '../../services/invoiceExports';
import { exportErrorText } from './exportError';

type Preset = 'thisMonth' | 'lastMonth' | 'thisQuarter' | 'custom';
const PRESETS: Preset[] = ['thisMonth', 'lastMonth', 'thisQuarter', 'custom'];
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function rangeOf(p: Preset): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = p === 'lastMonth' ? now.getMonth() - 1 : p === 'thisQuarter' ? Math.floor(now.getMonth() / 3) * 3 : now.getMonth();
  return { from: ymd(new Date(y, m, 1)), to: ymd(new Date(y, m + (p === 'thisQuarter' ? 3 : 1), 0)) };
}

export default function AccountingExportButton({ businessId }: { businessId: number }) {
  const { t, i18n } = useTranslation('qbill');
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState<Preset>('lastMonth');
  const [range, setRange] = useState(() => rangeOf('lastMonth'));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const choose = (p: Preset) => { setPreset(p); setErr(null); if (p !== 'custom') setRange(rangeOf(p)); };
  const setDay = (k: 'from' | 'to') => (v: string) => { setPreset('custom'); setErr(null); setRange(r => ({ ...r, [k]: v })); };
  const run = async () => {
    setBusy(true); setErr(null);
    try {
      await downloadAccountingFile(businessId, range.from, range.to, i18n.language || 'ko');
      setOpen(false);
    } catch (e) { setErr(exportErrorText(t, e)); } finally { setBusy(false); }
  };

  return (
    <>
      <ActionButton tone="secondary" size="sm" data-testid="accounting-export-open" onClick={() => setOpen(true)}>{t('exports.accounting.button') as string}</ActionButton>
      <StandardModal
        open={open} onClose={() => setOpen(false)} title={t('exports.accounting.button') as string} size="md"
        footer={(
          <>
            <ActionButton tone="secondary" size="md" onClick={() => setOpen(false)}>{t('exports.cancel') as string}</ActionButton>
            <ActionButton tone="primary" size="md" loading={busy} disabled={!range.from || !range.to} data-testid="accounting-export-run" onClick={run}>{t('exports.accounting.download') as string}</ActionButton>
          </>
        )}
      >
        <Desc>{t('exports.accounting.desc') as string}</Desc>
        <Scroll>
          <SegmentedToggle role="group">
            {PRESETS.map(p => <SegmentedBtn key={p} type="button" $active={preset === p} aria-pressed={preset === p} onClick={() => choose(p)}>{t(`exports.accounting.preset.${p}`) as string}</SegmentedBtn>)}
          </SegmentedToggle>
        </Scroll>
        <Dates>
          <SingleDateField value={range.from} onChange={setDay('from')} size="md" />
          <span>~</span>
          <SingleDateField value={range.to} onChange={setDay('to')} size="md" />
        </Dates>
        <Hint>{t('exports.accounting.hint') as string}</Hint>
        {err && <Err role="alert">{err}</Err>}
      </StandardModal>
    </>
  );
}

const Desc = styled.div`font-size: 0.8125rem; color: #334155; line-height: 1.6;`;
const Scroll = styled.div`overflow-x: auto;`;
const Dates = styled.div`display: flex; align-items: center; gap: 8px; color: #94A3B8;`;
const Hint = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.6;`;
const Err = styled.div`font-size: 0.75rem; color: #991B1B; background: #FEF2F2; padding: 8px 10px; border-radius: 6px;`;
