// 표 넣기 — 붙여 넣기 또는 엑셀 파일, 칸을 못 알아보면 사람이 맞춘다. 매입 가져오기와 통장 대조가 같이 쓴다.
//   은행·홈택스 양식마다 칸 이름이 달라 자동으로 못 찾을 수 있다. 고른 칸은 이 브라우저에만, 머리줄 글로 기억한다.
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from '../../components/Common/ActionButton';
import PlanQSelect from '../../components/Common/PlanQSelect';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import { scopedStorage } from '../../services/accounts';
import type { ColumnMapping, NeedsMapping, TableInput } from '../../services/expenses';
import { Err, Hint, expenseErrorText } from './expenseUi';

type Opt = { value: number; label: string };
type Saved = { header_row: number; mapping: ColumnMapping };
const colName = (i: number) => (i < 26 ? '' : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + (i % 26));
const storeKey = (kind: string, head: string[]) => `planq:table-map:${kind}:${head.join('|').slice(0, 300)}`;
const readSaved = (k: string): Saved | null => { try { return JSON.parse(scopedStorage.get(k) || 'null'); } catch { return null; } };

export default function TableInputStep<T extends object>({ kind, preview, onRead }: {
  kind: 'purchase' | 'bank'; preview: (i: TableInput) => Promise<T | NeedsMapping>; onRead: (r: T) => void;
}) {
  const { t } = useTranslation('qbill');
  const [mode, setMode] = useState<'paste' | 'file'>('paste');
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [ask, setAsk] = useState<NeedsMapping | null>(null);
  const [head, setHead] = useState(0);
  const [map, setMap] = useState<ColumnMapping>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const read = async (chosen?: Saved) => {
    setBusy(true); setErr(null);
    const src: TableInput = mode === 'file' ? { file } : { text };
    try {
      let r = await preview(chosen ? { ...src, ...chosen } : src);
      if (!chosen && 'needs_mapping' in r && r.needs_mapping) {   // 전에 맞춰 둔 표면 그대로 쓴다
        const saved = readSaved(storeKey(kind, r.sample[r.header_row] || []));
        if (saved) r = await preview({ ...src, ...saved });
      }
      if ('needs_mapping' in r && r.needs_mapping) {
        if (chosen) setErr(t('expense.table.stillNot') as string);
        else { setAsk(r); setHead(Math.max(r.header_row, 0)); setMap(r.mapping); }
        return;
      }
      if (chosen && ask) { try { scopedStorage.set(storeKey(kind, ask.sample[ask.header_row] || []), JSON.stringify(chosen)); } catch { /* 기억 못 해도 된다 */ } }
      onRead(r as T);
    } catch (e) { setErr(expenseErrorText(t, e)); } finally { setBusy(false); }
  };

  if (ask) {
    const width = Math.max(...ask.sample.map((r) => r.length));
    const colOpts: Opt[] = [{ value: -1, label: t('expense.table.none') as string }, ...Array.from({ length: width }, (_, i) => ({ value: i, label: `${colName(i)} ${ask.sample[head]?.[i] || ''}`.trim() }))];
    const rowOpts: Opt[] = ask.sample.map((r, i) => ({ value: i, label: `${t('expense.table.line', { n: i + 1 })} ${r.filter(Boolean).slice(0, 3).join(' · ')}` }));
    const has = (k: string) => { const v = map[k]; return Array.isArray(v) ? v.length > 0 : v !== undefined; };
    const ready = ask.roles.every((r) => !r.required || has(r.key)) && (kind === 'purchase' || has('deposit') || has('amount'));
    return (
      <>
        <Hint>{t('expense.table.mapHint') as string}</Hint>
        {err && <Err role="alert">{err}</Err>}
        <MapGrid data-testid="table-mapping">
          <MapCell><b>{t('expense.table.header') as string}</b><PlanQSelect size="sm" options={rowOpts} value={rowOpts[head]} onChange={(o) => setHead((o as Opt).value)} /></MapCell>
          {ask.roles.map((r) => {
            const v = map[r.key];
            return (
              <MapCell key={r.key} data-testid={`map-${r.key}`}>
                <b>{t(`expense.table.role.${kind}.${r.key}`) as string}{r.required ? ' *' : ''}</b>
                {r.multi
                  ? <PlanQSelect size="sm" isMulti options={colOpts.slice(1)} value={colOpts.filter((o) => Array.isArray(v) && v.includes(o.value))} onChange={(o) => setMap((m) => ({ ...m, [r.key]: ((o || []) as Opt[]).map((x) => x.value) }))} />
                  : <PlanQSelect size="sm" options={colOpts} value={colOpts.find((o) => o.value === (v ?? -1))} onChange={(o) => setMap((m) => { const n = { ...m }; const c = (o as Opt).value; if (c < 0) delete n[r.key]; else n[r.key] = c; return n; })} />}
              </MapCell>
            );
          })}
        </MapGrid>
        <Sample>
          <table><tbody>{ask.sample.map((r, i) => <tr key={i} data-head={i === head || undefined}><th>{i + 1}</th>{Array.from({ length: width }, (_, c) => <td key={c}>{r[c] || ''}</td>)}</tr>)}</tbody></table>
        </Sample>
        <Actions>
          <ActionButton tone="secondary" size="md" onClick={() => { setAsk(null); setErr(null); }}>{t('expense.table.back') as string}</ActionButton>
          <ActionButton tone="primary" size="md" loading={busy} disabled={!ready} data-testid="table-map-read" onClick={() => read({ header_row: head, mapping: map })}>{t('expense.table.read') as string}</ActionButton>
        </Actions>
      </>
    );
  }
  return (
    <>
      <SegmentedToggle role="group" style={{ alignSelf: 'flex-start' }}>
        {(['paste', 'file'] as const).map((m) => <SegmentedBtn key={m} type="button" $active={mode === m} aria-pressed={mode === m} data-testid={`table-mode-${m}`} onClick={() => setMode(m)}>{t(`expense.table.${m}`) as string}</SegmentedBtn>)}
      </SegmentedToggle>
      <Hint>{t(`expense.table.guide.${kind}`) as string}</Hint>
      {err && <Err role="alert">{err}</Err>}
      {mode === 'paste'
        // draft-exempt: 통장·매입 표를 통째로 붙이는 칸 — 어디에도 남기지 않는 것이 약속이다(설계 §10)
        ? <Paste value={text} onChange={(e) => setText(e.target.value)} placeholder={t('expense.table.pastePlaceholder') as string} aria-label={t('expense.table.paste') as string} data-testid="table-paste" />
        : <FileBox><input type="file" accept=".xlsx" onChange={(e) => setFile(e.target.files?.[0] || null)} data-testid="table-file" /><span>{file ? file.name : (t('expense.table.pickFile') as string)}</span></FileBox>}
      <Actions><ActionButton tone="primary" size="md" loading={busy} disabled={mode === 'paste' ? !text.trim() : !file} data-testid="table-read" onClick={() => read()}>{t('expense.table.read') as string}</ActionButton></Actions>
    </>
  );
}

const Paste = styled.textarea`
  flex-shrink: 0; width: 100%; box-sizing: border-box; min-height: 200px; padding: 12px; border: 1px solid #E2E8F0; border-radius: 10px; resize: vertical;
  font-family: inherit; font-size: 0.8125rem; line-height: 1.5; color: #0F172A; white-space: pre; overflow: auto;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
`;
const FileBox = styled.label`
  flex-shrink: 0; position: relative; display: flex; align-items: center; justify-content: center; min-height: 120px; padding: 16px; border: 1px dashed #CBD5E1; border-radius: 10px;
  background: #F8FAFC; font-size: 0.8125rem; font-weight: 600; color: #0F766E; cursor: pointer; text-align: center; word-break: break-all;
  input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
  &:focus-within { border-color: #14B8A6; }
`;
const Actions = styled.div`display: flex; justify-content: flex-end; gap: 8px;`;
const MapGrid = styled.div`display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; @media (max-width: 640px) { grid-template-columns: minmax(0, 1fr); }`;
const MapCell = styled.div`display: flex; flex-direction: column; gap: 6px; min-width: 0; b { font-size: 0.75rem; font-weight: 600; color: #475569; }`;
const Sample = styled.div`
  flex-shrink: 0; max-height: 260px; overflow: auto; border: 1px solid #E2E8F0; border-radius: 10px;
  table { border-collapse: collapse; font-size: 0.6875rem; color: #475569; }
  td, th { padding: 6px 8px; border-bottom: 1px solid #F1F5F9; white-space: nowrap; text-align: left; }
  tr[data-head] { background: #F0FDFA; font-weight: 700; color: #0F766E; }
`;
