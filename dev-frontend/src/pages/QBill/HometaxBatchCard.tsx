// 홈택스 일괄발급 — 증빙 탭의 [파일 만들기] 단추와 «내려받은 파일 · 번호 대기» 카드.
//   번호 저장은 기존 발행 표시 문(mark-tax-invoice)을 줄마다 부른다 — 새 발행 처리 길을 만들지 않는다.
//   고객 알림 메일은 보내지 않는다(홈택스가 고객 메일로 직접 보낸다).
import { useCallback, useEffect, useState, type ClipboardEvent } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from '../../components/Common/ActionButton';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { formatMoney, markInstallmentTaxInvoice, markInvoiceTaxInvoice } from '../../services/invoices';
import { downloadHometaxFile, ExportApiError, listHometaxBatches, releaseHometaxBatch, type HometaxBatch, type HometaxLine } from '../../services/invoiceExports';
import { dateStrInTz } from '../../utils/timezones';
import { invoiceErrorText } from './invoiceErrors';
import HometaxExportModal from './HometaxExportModal';
import { exportErrorText } from './exportError';

const kstDay = (v: string | Date) => dateStrInTz(new Date(v), 'Asia/Seoul');

/** 승인번호 앞 8자리는 발급한 날(YYYYMMDD) — 읽히면 그 날, 아니면 오늘 */
function issuedDateOf(no: string): string {
  const today = kstDay(new Date());
  const m = /^(20\d{2})(\d{2})(\d{2})/.exec(no.replace(/[\s-]/g, ''));
  if (!m) return today;
  const s = `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && s <= today ? s : today;
}

/** onFiles — 파일에 담겨 번호를 기다리는 단위(`청구서:회차`) → 받은 날. 증빙 목록이 «파일로 받음» 을 적는다. */
export function HometaxSection({ businessId, pendingCount, reloadKey, onChanged, onFiles }: {
  businessId: number; pendingCount: number; reloadKey: number; onChanged: () => void; onFiles: (m: Record<string, string>) => void;
}) {
  const { t } = useTranslation('qbill');
  const [open, setOpen] = useState(false);
  const [batches, setBatches] = useState<HometaxBatch[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [hidden, setHidden] = useState(false);   // 서버가 이 워크스페이스에 아직 안 열었다(hometax_not_open)

  useEffect(() => {
    let cancelled = false;
    listHometaxBatches(businessId)
      .then(b => {
        if (cancelled) return;
        setBatches(b.filter(x => x.open)); setErr(null);
        onFiles(Object.fromEntries(b.flatMap(x => x.lines.filter(l => l.state === 'waiting').map(l => [`${l.invoice_id}:${l.installment_id || 0}`, kstDay(x.created_at)]))));
      })
      .catch(e => {
        if (cancelled) return;
        if (e instanceof ExportApiError && e.code === 'hometax_not_open') setHidden(true); else setErr(exportErrorText(t, e));
      });
    return () => { cancelled = true; };
  }, [businessId, reloadKey, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const changed = useCallback(() => { setTick(k => k + 1); onChanged(); }, [onChanged]);

  if (hidden) return null;
  return (
    <>
      <Bar>
        <BarText>{(pendingCount !== 0 ? t('exports.hometax.barDesc') : t('exports.hometax.nonePending')) as string}</BarText>
        <ActionButton tone="secondary" size="sm" disabled={pendingCount <= 0} data-testid="hometax-open" onClick={() => setOpen(true)}>{t('exports.hometax.button') as string}</ActionButton>
      </Bar>
      {err && <Err role="alert">{err}</Err>}
      {batches.map(b => <BatchCard key={b.batch_key} businessId={businessId} batch={b} onChanged={changed} />)}
      {open && <HometaxExportModal businessId={businessId} onClose={() => setOpen(false)} onCreated={() => { setOpen(false); changed(); }} />}
    </>
  );
}

function BatchCard({ businessId, batch, onChanged }: { businessId: number; batch: HometaxBatch; onChanged: () => void }) {
  const { t } = useTranslation('qbill');
  const [expanded, setExpanded] = useState(false);
  const [nos, setNos] = useState<Record<number, string>>({});
  const [lineErr, setLineErr] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<'save' | 'file' | 'release' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const waiting = batch.lines.filter(l => l.state === 'waiting');
  const filled = waiting.filter(l => (nos[l.id] || '').trim());

  // 홈택스 목록의 번호 열을 복사해 첫 칸에 붙이면 아래로 차례대로 채운다
  const onPaste = (from: HometaxLine) => (e: ClipboardEvent<HTMLInputElement>) => {
    const list = e.clipboardData.getData('text').split(/[\r\n\t]+/).map(s => s.trim()).filter(Boolean);
    if (list.length < 2) return;
    e.preventDefault();
    const at = waiting.findIndex(l => l.id === from.id);
    setNos(cur => { const n = { ...cur }; list.forEach((v, i) => { const l = waiting[at + i]; if (l) n[l.id] = v.slice(0, 50); }); return n; });
  };

  const save = async () => {
    const seen = new Set<string>();
    const dup = filled.filter(l => { const v = nos[l.id].trim(); if (seen.has(v)) return true; seen.add(v); return false; });
    if (dup.length) { setLineErr(Object.fromEntries(dup.map(l => [l.id, t('exports.hometax.dupNo') as string]))); return; }
    setBusy('save'); setErr(null); setLineErr({});
    const failed: Record<number, string> = {};
    for (const l of filled) {
      const no = nos[l.id].trim();
      const payload = { tax_invoice_no: no, tax_invoice_at: issuedDateOf(no), notify_customer: false };
      try {
        if (l.installment_id) await markInstallmentTaxInvoice(businessId, l.invoice_id, l.installment_id, payload);
        else await markInvoiceTaxInvoice(businessId, l.invoice_id, payload);
      } catch (e) { failed[l.id] = invoiceErrorText(e, t) || (t('exports.err.failed') as string); }
    }
    setLineErr(failed);
    setNos(cur => Object.fromEntries(Object.entries(cur).filter(([id]) => failed[Number(id)])));
    setBusy(null);
    onChanged();
  };
  const act = async (kind: 'file' | 'release', fn: () => Promise<void>) => {
    setBusy(kind); setErr(null);
    try { await fn(); if (kind === 'release') onChanged(); } catch (e) { setErr(exportErrorText(t, e)); } finally { setBusy(null); }
  };

  return (
    <Card data-testid="hometax-batch">
      <CardHead type="button" aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>
        <b>{t('exports.hometax.cardTitle', { n: batch.waiting }) as string}</b>
        <span>
          {kstDay(batch.created_at)} · {t('exports.hometax.cardCount', { n: batch.lines.length }) as string}
          {batch.changed > 0 && <Warn> · {t('exports.hometax.cardChanged', { n: batch.changed }) as string}</Warn>}
        </span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ transform: expanded ? 'rotate(180deg)' : undefined }}><path d="M6 9l6 6 6-6" /></svg>
      </CardHead>
      {expanded && (
        <CardBody>
          <Hint>{t('exports.hometax.pasteHint') as string}</Hint>
          {batch.lines.map(l => (
            <Line key={l.id} data-state={l.state}>
              <Who><b>{l.recipient_name}</b><small>{l.label} · {l.written_date} · {formatMoney(l.supply + l.vat, 'KRW')}</small></Who>
              {l.state === 'waiting' ? (
                <span>
                  <NoInput
                    value={nos[l.id] || ''} maxLength={50} placeholder={t('exports.hometax.noPlaceholder') as string}
                    aria-label={`${l.label} ${t('exports.hometax.noPlaceholder')}`}
                    onPaste={onPaste(l)} onChange={e => { const v = e.target.value; setNos(c => ({ ...c, [l.id]: v })); }}
                  />
                  {lineErr[l.id] && <LineErr>{lineErr[l.id]}</LineErr>}
                </span>
              ) : (
                <State $warn={l.state === 'changed'}>{l.state === 'issued' ? `${t('exports.hometax.state.issued')} · ${l.issued_no || ''}` : t(`exports.hometax.state.${l.state}`) as string}</State>
              )}
            </Line>
          ))}
          {err && <Err role="alert">{err}</Err>}
          <Actions>
            <ActionButton tone="secondary" size="sm" loading={busy === 'release'} disabled={!!busy} data-testid="hometax-release" onClick={() => setAsking(true)}>{t('exports.hometax.release') as string}</ActionButton>
            {waiting.length > 0 && <ActionButton tone="secondary" size="sm" loading={busy === 'file'} disabled={!!busy} onClick={() => act('file', () => downloadHometaxFile(businessId, batch.batch_key))}>{t('exports.hometax.redownload') as string}</ActionButton>}
            {waiting.length > 0 && <ActionButton tone="primary" size="sm" loading={busy === 'save'} disabled={!!busy || filled.length === 0} data-testid="hometax-save" onClick={save}>{t('exports.hometax.save', { n: filled.length }) as string}</ActionButton>}
          </Actions>
        </CardBody>
      )}
      <ConfirmDialog
        isOpen={asking} onClose={() => setAsking(false)} variant="warning"
        title={t('exports.hometax.release') as string} message={t('exports.hometax.releaseAsk', { n: batch.waiting + batch.changed }) as string}
        confirmText={t('exports.hometax.releaseYes') as string}
        onConfirm={() => { setAsking(false); act('release', () => releaseHometaxBatch(businessId, batch.batch_key)); }}
      />
    </Card>
  );
}

const Bar = styled.div`display: flex; align-items: center; gap: 12px; flex-wrap: wrap;`;
const BarText = styled.div`flex: 1 1 200px; font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const Card = styled.section`background: #fff; border: 1px solid #99F6E4; border-radius: 12px; overflow: hidden;`;
const CardHead = styled.button`
  display: flex; align-items: center; gap: 4px 10px; width: 100%; padding: 12px 14px; border: none; background: #F0FDFA; cursor: pointer; text-align: left; color: #0F766E;
  b { font-size: 0.8125rem; } span { flex: 1; font-size: 0.75rem; color: #64748B; } svg { flex-shrink: 0; }
  @media (max-width: 640px) { flex-wrap: wrap; b { flex: 1; } span { order: 3; flex: 1 0 100%; } }
`;
const Warn = styled.em`font-style: normal; font-weight: 600; color: #B45309;`;
const CardBody = styled.div`display: flex; flex-direction: column; gap: 10px; padding: 12px 14px;`;
const Hint = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.6;`;
const Line = styled.div`
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 300px); gap: 10px; align-items: center;
  & > span:last-child { min-width: 0; }
  @media (max-width: 640px) { grid-template-columns: 1fr; gap: 6px; padding-bottom: 10px; border-bottom: 1px solid #F1F5F9; }
`;
const Who = styled.span`
  display: flex; flex-direction: column; gap: 2px; min-width: 0; font-size: 0.8125rem; color: #0F172A;
  b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  small { font-size: 0.6875rem; color: #64748B; }
`;
const NoInput = styled.input`
  width: 100%; box-sizing: border-box; height: 36px; padding: 0 10px; font-size: 0.8125rem; border: 1px solid #E2E8F0; border-radius: 8px; background: #fff;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
`;
const LineErr = styled.span`display: block; margin-top: 4px; font-size: 0.6875rem; color: #991B1B;`;
const State = styled.span<{ $warn: boolean }>`font-size: 0.75rem; font-weight: 600; line-height: 1.5; color: ${p => (p.$warn ? '#B45309' : '#64748B')};`;
const Actions = styled.div`display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px;`;
const Err = styled.div`font-size: 0.75rem; color: #991B1B; background: #FEF2F2; padding: 8px 10px; border-radius: 6px;`;
