// 이사 견적·결과의 이름 목록 — 50개씩. onPick 이 있으면 하나씩 넣고 뺀다 (docs/NOTION_IMPORT_DESIGN.md §8)
import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from '../../components/Common/ActionButton';
import { listItems, type ImportItem } from '../../services/notionImport';

interface Props { biz: number; jobId: number; filter: string; reload: number | string; onPick?: (id: number, selected: boolean) => Promise<void> }

const ImportItemList: React.FC<Props> = ({ biz, jobId, filter, reload, onPick }) => {
  const { t } = useTranslation('import');
  const [rows, setRows] = useState<ImportItem[] | null>(null);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState(false);
  const [more, setMore] = useState(false);
  const load = useCallback(async (offset: number) => {
    try { const r = await listItems(biz, jobId, filter, offset); setRows((old) => (offset ? [...(old || []), ...r.rows] : r.rows)); setTotal(r.total); setErr(false); } catch { setErr(true); }
  }, [biz, jobId, filter]);
  useEffect(() => { void load(0); }, [load, reload]);

  if (err && !rows) return <Box><Note>{t('loadFailed')} <Again type="button" onClick={() => { void load(0); }}>{t('retryLoad')}</Again></Note></Box>;
  if (!rows) return <Box aria-busy="true"><Note>…</Note></Box>;
  if (!rows.length) return <Box><Note>{t('listEmpty')}</Note></Box>;
  const href = (r: ImportItem) => (!r.target_id ? null : r.target_type === 'file' ? `/files?file=${r.target_id}` : `/docs?post=${r.target_id}`);
  const why = (r: ImportItem) => (r.error_code ? [r.error_code] : Object.keys(r.reasons || {})).map((k) => t(`why.${k}`, { defaultValue: k })).join(' · ');
  return (
    <Box data-testid={`import-list-${filter}`}>
      {rows.map((r) => {
        const name = r.title || (t('untitled') as string); const to = href(r);
        const pickable = onPick && r.kind !== 'file' && !r.in_table;
        const text = <><Kind>{t(`kind.${r.kind}`)}</Kind>{to ? <a href={to}>{name}</a> : <span>{name}</span>}{r.kind === 'table' && r.row_count != null && <Dim> {t('rowsN', { n: r.row_count.toLocaleString() })}</Dim>}</>;
        return (
          <Item key={r.id}>
            {pickable ? <label><input type="checkbox" checked={r.selected} onChange={(e) => { void onPick(r.id, e.target.checked); }} /> <Name>{text}</Name></label> : <Name>{text}</Name>}
            {(why(r) || (r.root_title && r.root_title !== r.title)) && <Dim as="div">{[r.root_title !== r.title ? r.root_title : '', why(r)].filter(Boolean).join(' — ')}</Dim>}
          </Item>
        );
      })}
      {rows.length < total && <ActionButton tone="secondary" size="xs" loading={more} onClick={() => { setMore(true); void load(rows.length).finally(() => setMore(false)); }}>{t('more', { n: total - rows.length })}</ActionButton>}
    </Box>
  );
};
export default ImportItemList;

const Box = styled.div`margin: 12px 0; padding: 4px 12px 10px; border: 1px solid #E2E8F0; border-radius: 10px; max-height: 360px; overflow-y: auto; background: #FFFFFF;`;
const Item = styled.div`padding: 8px 0; border-bottom: 1px solid #F1F5F9; font-size: 0.8125rem; color: #0F172A; label { display: flex; gap: 8px; align-items: flex-start; cursor: pointer; } input { margin-top: 3px; accent-color: #0F766E; } a { color: #0F766E; }`;
const Name = styled.span`overflow-wrap: anywhere; line-height: 1.5;`;
const Kind = styled.span`display: inline-block; margin-right: 6px; padding: 0 6px; border-radius: 4px; background: #F1F5F9; color: #475569; font-size: 0.6875rem; line-height: 1.6;`;
const Dim = styled.span`font-size: 0.75rem; color: #64748B; line-height: 1.5; overflow-wrap: anywhere;`;
const Note = styled.p`margin: 8px 0; font-size: 0.8125rem; color: #64748B;`;
const Again = styled.button`border: none; background: none; font: inherit; color: #0F766E; text-decoration: underline; cursor: pointer;`;
