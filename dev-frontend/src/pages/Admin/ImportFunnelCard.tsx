// 노션에서 옮기기 — 단계별 사람 수 (docs/NOTION_IMPORT_DESIGN.md §10). 숫자는 서버 services/importFunnel 한 곳.
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { Card, CardTitle, Grid, Note, Scroll } from './funnelShell';

interface Data { days: number; steps: { key: string; people: number; times: number }[]; places: { key: string; people: number }[] }

const ImportFunnelCard: React.FC = () => {
  const { t } = useTranslation('admin');
  const T = (k: string, o?: Record<string, unknown>) => t(`landingVisits.importFunnel.${k}`, o) as string;
  const [d, setD] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      const r = await apiFetch('/api/landing-visits/admin/import-funnel'); const j = await r.json();
      if (!r.ok || !j?.success) throw new Error('load');
      setD(j.data); setFailed(false);
    } catch { setFailed(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });
  if (!d) return failed ? <Card><Note role="alert">{T('loadFailed')}</Note></Card> : null;
  return (
    <Card data-testid="import-funnel">
      <CardTitle>{T('title', { days: d.days })}</CardTitle>
      <Scroll>
        <Grid>
          <thead><tr><th scope="col" /><th scope="col">{T('people')}</th><th scope="col">{T('times')}</th></tr></thead>
          <tbody>{d.steps.map((s) => <tr key={s.key}><th scope="row">{T(`step.${s.key}`)}</th><td>{s.people.toLocaleString()}</td><td>{s.times.toLocaleString()}</td></tr>)}</tbody>
        </Grid>
      </Scroll>
      {d.places.length > 0 && <Note>{T('places')}: {d.places.map((p) => `${T(`place.${p.key}`)} ${p.people}`).join(' · ')}</Note>}
      <Note>{T('note')}</Note>
    </Card>
  );
};
export default ImportFunnelCard;
