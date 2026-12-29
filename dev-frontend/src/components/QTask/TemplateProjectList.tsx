// 템플릿 창 «다른 프로젝트» — 저장한 템플릿이 없어도 지난 프로젝트의 일정을 골라 바로 가져온다 (2026-12-29).
//   종료된 프로젝트도 보인다(지난 일정을 다시 쓰는 것이 주 용도). 볼 수 있는 프로젝트·업무 수는 서버가 가른다.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SearchBox from '../Common/SearchBox';
import HighlightText from '../Common/HighlightText';
import FilteredEmpty from '../Common/FilteredEmpty';
import { apiFetch } from '../../contexts/AuthContext';
import { mapApiError } from '../../utils/apiError';
import { ListToolbar, ResultCount, Loading, Empty, Grid, Card, CardName, CardDesc, CardMeta, SystemBadge, ErrorMsg } from './templateCard';

interface SourceProject { id: number; name: string; status: 'active' | 'paused' | 'closed'; client_company: string | null; task_count: number; }

interface Props {
  businessId: number;
  excludeProjectId?: number | null;
  search: string;
  onSearch: (v: string) => void;
  onPick: (p: SourceProject) => void;
}

export default function TemplateProjectList({ businessId, excludeProjectId, search, onSearch, onPick }: Props) {
  const { t } = useTranslation('qtask');
  const { t: tp } = useTranslation('qproject');
  const { t: tErr } = useTranslation('errors');
  const [rows, setRows] = useState<SourceProject[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const q = search.trim();

  useEffect(() => {
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ business_id: String(businessId), limit: '500', q });
        if (excludeProjectId) qs.set('exclude_project_id', String(excludeProjectId));
        const r = await apiFetch(`/api/task-templates/from-project?${qs}`);
        const j = await r.json();
        if (!alive) return;
        if (!j.success) throw new Error(j.message || 'failed');
        setRows(j.data || []); setTotal(j.pagination?.total || 0); setError(null);
      } catch (e) { if (alive) setError(mapApiError(e, tErr)); }
    }, q ? 250 : 0);
    return () => { alive = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId, excludeProjectId, q]);

  return (
    <>
      <ListToolbar>
        <SearchBox value={search} onChange={onSearch} placeholder={t('tpl.projSearchPh') as string} width="100%" size="md" />
        {rows && <ResultCount>{q ? t('tpl.searchResult', { n: total }) : t('tpl.totalCount', { n: total })}</ResultCount>}
      </ListToolbar>
      <CardDesc as="p" style={{ margin: 0, WebkitLineClamp: 'unset' }}>{t('tpl.projHint')}</CardDesc>
      {!rows && !error && <Loading>{t('tpl.projLoading')}</Loading>}
      {rows && rows.length === 0 && (q ? <FilteredEmpty size="sm" onClear={() => onSearch('')} /> : <Empty>{t('tpl.projEmpty')}</Empty>)}
      {rows && rows.length > 0 && (
        <Grid data-testid="tpl-project-list">
          {rows.map(p => (
            <Card key={p.id} type="button" data-testid={`tpl-project-${p.id}`} onClick={() => onPick(p)}>
              <CardName><HighlightText text={p.name} query={search} /></CardName>
              {p.client_company && <CardDesc><HighlightText text={p.client_company} query={search} /></CardDesc>}
              <CardMeta>
                <span>{t('tpl.itemCount', { n: p.task_count })}</span>
                <SystemBadge>{tp(`filter.${p.status}`, p.status)}</SystemBadge>
              </CardMeta>
            </Card>
          ))}
        </Grid>
      )}
      {error && <ErrorMsg>{error}</ErrorMsg>}
    </>
  );
}
