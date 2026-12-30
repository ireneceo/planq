// 이사 도우미 — 노션에서 옮기기 (/import/notion · docs/NOTION_IMPORT_DESIGN.md §8)
//   한 화면이 서버 상태로 모양을 바꾼다: 연결 → 찾는 중 → 견적 → 옮기는 중 → 맞춰 보기. 사람이 누르는 것은 셋(연결 · 옮기기 · 확인).
//   숫자는 전부 서버가 센 것 — 화면에서 다시 세지 않는다.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import PageShell from '../../components/Layout/PageShell';
import ActionButton from '../../components/Common/ActionButton';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { Section, SectionTitle } from '../Profile/integrationStyles';
import { useAuth } from '../../contexts/AuthContext';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { useTabTitle } from '../../hooks/useTabTitle';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { onSocket } from '../../services/socket';
import { formatBytes } from '../../services/files';
import { usesSystemBrowserAuth } from '../../services/native';
import { canPurchaseInApp } from '../../utils/purchase';
import { recordOnboarding } from '../../services/onboardingEvents';
import { mediaPhone } from '../../theme/breakpoints';
import { actImport, connectNotion, getImport, selectItems, type ImportAction, type ImportEstimate, type ImportHold, type ImportState } from '../../services/notionImport';
import ImportItemList from './ImportItemList';

const HOLDS: ImportHold[] = ['old', 'empty', 'secret'];
const STEP_OF: Record<string, number> = { scanning: 2, ready: 2, moving: 3, done: 4, undoing: 4, undone: 4 };

const NotionImportPage: React.FC = () => {
  const { t } = useTranslation('import');
  const { formatDate } = useTimeFormat();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const biz = user?.business_id ? Number(user.business_id) : null;
  useTabTitle(t('title') as string);

  const [data, setData] = useState<ImportState | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [open, setOpen] = useState<string | null>(null);     // 펼친 목록
  const [level, setLevel] = useState<'L1' | 'L3'>('L1');
  const [ask, setAsk] = useState<'undo' | 'share-team' | 'stop' | null>(null);
  const [pastId, setPastId] = useState<number | null>(null);   // 지난 이사 되돌리기 — 묻는 중인 것
  const seq = useRef(0);
  const seenEstimate = useRef(0);

  const load = useCallback(async () => {
    if (!biz) return;
    const n = ++seq.current;
    try { const d = await getImport(biz); if (n === seq.current) { setData(d); setLoadErr(false); } } catch { if (n === seq.current) setLoadErr(true); }
  }, [biz]);
  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(load);
  useEffect(() => { if (biz) recordOnboarding('import_view', undefined, biz); }, [biz]);
  useEffect(() => onSocket('import:updated', () => { void load(); }), [load]);

  const job = data?.job || null;
  const status = job?.status;
  const running = status === 'scanning' || status === 'moving' || status === 'undoing';
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 5000);
    return () => clearInterval(id);
  }, [running, load]);
  useEffect(() => {
    if (status === 'ready' && job && seenEstimate.current !== job.id) { seenEstimate.current = job.id; recordOnboarding('import_estimate_view', undefined, biz); }
    setOpen(null);
  }, [status, job?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  // 노션에서 돌아온 까닭(?r=) — 한 번 보여 주고 주소에서 지운다
  useEffect(() => {
    const r = new URLSearchParams(location.search).get('r');
    if (!r) return;
    if (['expired', 'denied', 'failed', 'forbidden', 'busy'].includes(r)) setErr(t(`back.${r}`) as string);
    navigate(location.pathname, { replace: true });
  }, [location.search, location.pathname, navigate, t]);

  const fail = (e: unknown) => { const code = (e as Error)?.message || ''; setErr(t(`err.${code}`, { defaultValue: t('err.generic') }) as string); void load(); };
  const connect = async () => {
    if (!biz) return;
    setErr(''); setBusy('connect');
    try { window.location.assign((await connectNotion(biz)).url); } catch (e) { fail(e); setBusy(''); }
  };
  const act = async (a: ImportAction, body: unknown = {}, id = job?.id) => {
    if (!biz || !id) return;
    setAsk(null); setErr(''); setBusy(a);
    try { await actImport(biz, id, a, body); await load(); } catch (e) { fail(e); } finally { setBusy(''); }
  };
  const pick = async (body: { ids?: number[]; hold?: ImportHold; selected: boolean }) => {
    if (!biz || !job) return;
    setErr('');
    try { const estimate = await selectItems(biz, job.id, body); setData((d) => (d ? { ...d, estimate } : d)); } catch (e) { fail(e); }
  };
  const list = (filter: string, reload: number | string = 0, pickable = false) => (open === filter && biz && job
    ? <ImportItemList key={`${filter}-${job.id}`} biz={biz} jobId={job.id} filter={filter} reload={reload} onPick={pickable ? (id, selected) => pick({ ids: [id], selected }) : undefined} /> : null);
  const toggle = (k: string) => setOpen((o) => (o === k ? null : k));

  const onWebOnly = usesSystemBrowserAuth();
  const connectBtn = (label: string) => (onWebOnly
    ? <Muted data-testid="import-web-only">{t('connect.webOnly')}</Muted>
    : <ActionButton size="lg" loading={busy === 'connect'} onClick={() => { void connect(); }} data-testid="import-connect">{label}</ActionButton>);
  const cannotNote = <Fine>{t('cannotAlways')}<br /><b>{t('keepNotion')}</b></Fine>;

  let body: React.ReactNode;
  if (loadErr && !data) body = <Section><Text>{t('loadFailed')}</Text><ActionButton tone="secondary" onClick={() => { void load(); }}>{t('retryLoad')}</ActionButton></Section>;
  else if (!data) body = <Section aria-busy="true"><Text>…</Text></Section>;
  else if (!job) {
    body = (
      <Section data-testid="import-start">
        <SectionTitle>{t('connect.title')}</SectionTitle>
        <Text>{t('connect.body')}</Text>
        <Steps>{[1, 2, 3].map((n) => <li key={n}>{t(`connect.step${n}`)}</li>)}</Steps>
        {data.available ? connectBtn(t('connect.btn') as string) : <Muted data-testid="import-not-ready">{t('connect.notReady')}</Muted>}
        <Fine>{t('connect.tip')}</Fine>
        {cannotNote}
      </Section>
    );
  } else if (status === 'scanning') {
    const p = data.progress;
    body = (
      <Section data-testid="import-scanning">
        <SectionTitle>{t('scan.title', { name: job.workspace_name })}</SectionTitle>
        <Text aria-live="polite">{t('scan.found', { pages: p?.pages || 0, tables: p?.tables || 0, files: p?.files || 0 })}</Text>
        <Bar><Fill style={{ width: `${p?.found ? Math.round(((p.read || 0) / p.found) * 100) : 0}%` }} /></Bar>
        <Fine>{(data.others || 0) > 0 && <>{t('queue')}<br /></>}{t('closeOk')}</Fine>
        <Row><ActionButton tone="secondary" loading={busy === 'stop'} onClick={() => setAsk('stop')}>{t('stop')}</ActionButton></Row>
      </Section>
    );
  } else if (status === 'ready' && data.estimate) {
    body = estimateView(data.estimate);
  } else if (status === 'moving' || status === 'undoing') {
    const p = data.progress; const total = p?.total || 0;
    body = (
      <Section data-testid={`import-${status}`}>
        <SectionTitle>{t(status === 'moving' ? 'move.title' : 'undo.title')}</SectionTitle>
        <Text aria-live="polite">{t('move.progress', { done: p?.done || 0, total })}</Text>
        <Bar><Fill style={{ width: `${total ? Math.round(((p?.done || 0) / total) * 100) : 0}%` }} /></Bar>
        <Fine>{(data.others || 0) > 0 && <>{t('queue')}<br /></>}{t('closeOk')}</Fine>
        {status === 'moving' && <Row><ActionButton tone="secondary" loading={busy === 'stop'} onClick={() => setAsk('stop')}>{t('move.stop')}</ActionButton></Row>}
      </Section>
    );
  } else if (status === 'failed') {
    const again = job.error_code === 'reconnect' || !job.connected;
    body = (
      <Section data-testid="import-failed">
        <SectionTitle>{t('failed.title')}</SectionTitle>
        <Text>{t(again && job.phase !== 'undo' ? 'failed.reconnect' : 'failed.wait')}</Text>
        <Row>
          {again && job.phase !== 'undo' ? connectBtn(t('failed.reconnectBtn') as string) : <ActionButton size="md" loading={busy === 'retry'} onClick={() => { void act('retry'); }}>{t('failed.retryBtn')}</ActionButton>}
          {job.phase !== 'undo' && <ActionButton tone="secondary" size="md" onClick={() => setAsk('stop')}>{t('stop')}</ActionButton>}
        </Row>
      </Section>
    );
  } else if (data.result) body = resultView();

  function estimateView(e: ImportEstimate) {
    const none = e.page + e.table + e.file === 0;
    if (none) {
      return (
        <Section data-testid="import-empty"><SectionTitle>{t('est.none')}</SectionTitle><Text>{t('est.noneBody')}</Text>
          <Row>{connectBtn(t('est.pickAgain') as string)}</Row></Section>
      );
    }
    const why = (box: Record<string, number>) => (
      <Whys>{Object.entries(box).sort((a, b) => b[1] - a[1]).map(([k, n]) => <li key={k}>{t(`why.${k}`, { defaultValue: k })} <Num>{t('n', { n })}</Num></li>)}</Whys>
    );
    return (
      <>
        <Section data-testid="import-estimate">
          <SectionTitle>{t('est.title', { name: job?.workspace_name })}</SectionTitle>
          <Text data-testid="import-found">{t('est.found', { pages: e.page, tables: e.table, rows: e.rows.toLocaleString(), files: e.file, size: formatBytes(e.bytes) })}</Text>
          <Tiles>
            {(['as_is', 'changed', 'cannot'] as const).map((k) => (
              <Tile key={k} type="button" aria-expanded={open === k} onClick={() => toggle(k)} data-testid={`import-tile-${k}`}>
                <TileN>{e[k].toLocaleString()}</TileN><span>{t(`est.${k}`)}</span><TileMore>{t(open === k ? 'close' : 'see')}</TileMore>
              </Tile>
            ))}
          </Tiles>
          {open === 'changed' && why(e.reasons.changed)}
          {open === 'cannot' && why(e.reasons.cannot)}
          {['as_is', 'changed', 'cannot'].map((k) => <React.Fragment key={k}>{list(k, `${e.selected}`, k !== 'cannot')}</React.Fragment>)}
          {cannotNote}
        </Section>

        {HOLDS.some((h) => e.holds[h]?.n) && (
          <Section data-testid="import-holds">
            <SectionTitle>{t('hold.title')}</SectionTitle>
            <Text>{t('hold.body')}</Text>
            {HOLDS.filter((h) => e.holds[h]?.n).map((h) => {
              const v = e.holds[h] as { n: number; selected: number }; const all = v.selected >= v.n;
              return (
                <React.Fragment key={h}>
                  <HoldRow>
                    <HoldText><b>{t(`hold.${h}`)}</b> <Num>{t('n', { n: v.n })}</Num>{v.selected > 0 && <Num> · {t('hold.in', { n: v.selected })}</Num>}{h === 'secret' && <Fine as="span"> {t('hold.secretNote')}</Fine>}</HoldText>
                    <Row $tight>
                      <ActionButton tone="secondary" size="xs" onClick={() => toggle(h)} aria-expanded={open === h}>{t(open === h ? 'close' : 'see')}</ActionButton>
                      <ActionButton tone="secondary" size="xs" onClick={() => { void pick({ hold: h, selected: !all }); }} data-testid={`import-hold-${h}`}>{t(all ? 'hold.remove' : 'hold.add')}</ActionButton>
                    </Row>
                  </HoldRow>
                  {list(h, `${v.selected}`, true)}
                </React.Fragment>
              );
            })}
          </Section>
        )}

        <Section data-testid="import-go">
          {e.storage.free !== null && (
            <Store $warn={e.storage.over_files > 0} data-testid="import-storage">
              {t('storage.line', { need: formatBytes(e.storage.need), free: formatBytes(e.storage.free) })}
              {e.storage.over_files > 0 && <><br /><b>{t('storage.over', { n: e.storage.over_files, size: formatBytes(e.storage.over_bytes) })}</b> {user?.business_role === 'owner' && canPurchaseInApp() && <Link type="button" onClick={() => navigate('/business/settings/plan')}>{t('storage.plan')}</Link>}</>}
            </Store>
          )}
          <Who role="radiogroup" aria-label={t('who.title') as string}>
            <b>{t('who.title')}</b>
            {(['L1', 'L3'] as const).map((v) => (
              <label key={v}><input type="radio" name="import-who" checked={level === v} onChange={() => setLevel(v)} data-testid={`import-who-${v}`} /> <span>{t(`who.${v}`)}<Fine as="span"> {t(`who.${v}note`)}</Fine></span></label>
            ))}
          </Who>
          <ActionButton size="lg" loading={busy === 'move'} disabled={!e.selected} onClick={() => { void act('move', { vlevel: level }); }} data-testid="import-move">{t('est.go', { n: (e.selected + e.selected_files).toLocaleString() })}</ActionButton>
          <Fine><b>{t('keepNotion')}</b> {t('est.undoable')}</Fine>
          <Row><Link type="button" onClick={() => { void connect(); }} hidden={onWebOnly}>{t('est.pickAgain')}</Link><Link type="button" onClick={() => setAsk('stop')} data-testid="import-cancel">{t('stop')}</Link></Row>
        </Section>
      </>
    );
  }

  function resultView() {
    const r = data!.result!; const undone = status === 'undone'; const miss = r.total.picked - r.total.moved;
    if (undone) {
      return (
        <Section data-testid="import-undone"><SectionTitle>{t('undone.title')}</SectionTitle>
          <Text>{t('undone.body', { n: r.undone })}{r.kept > 0 && <> {t('undone.kept', { n: r.kept })}</>}</Text>
          {r.kept > 0 && <Row><ActionButton tone="secondary" size="sm" onClick={() => toggle('kept')}>{t(open === 'kept' ? 'close' : 'see')}</ActionButton></Row>}
          {list('kept')}
          <Row>{connectBtn(t('again') as string)}</Row></Section>
      );
    }
    return (
      <>
        <Section data-testid="import-result">
          <SectionTitle>{t(miss > 0 ? 'res.titleMiss' : 'res.title', { n: miss })}</SectionTitle>
          <Table>
            <thead><tr><th /><th>{t('res.picked')}</th><th>{t('res.moved')}</th></tr></thead>
            <tbody>
              {(['page', 'table', 'rows', 'file'] as const).filter((k) => r[k].picked > 0).map((k) => (
                <tr key={k} data-testid={`import-res-${k}`}><th scope="row">{t(`res.${k}`)}</th><td>{r[k].picked.toLocaleString()}</td><td>{r[k].moved.toLocaleString()}{!!r[k].already && <Num> ({t('res.already', { n: r[k].already })})</Num>}</td></tr>
              ))}
            </tbody>
          </Table>
          {miss > 0 && (
            <>
              <Whys>{Object.entries(r.missing).map(([k, n]) => <li key={k}>{t(`why.${k}`, { defaultValue: k })} <Num>{t('n', { n })}</Num></li>)}</Whys>
              <Row>
                <ActionButton tone="secondary" size="sm" onClick={() => toggle('missing')} data-testid="import-missing">{t(open === 'missing' ? 'close' : 'res.seeMissing')}</ActionButton>
                {job?.can_retry && <ActionButton tone="secondary" size="sm" loading={busy === 'retry'} onClick={() => { void act('retry'); }} data-testid="import-retry">{t('res.retry')}</ActionButton>}
              </Row>
              {list('missing')}
            </>
          )}
          {r.links_kept > 0 && <Fine>{t('res.linksKept', { n: r.links_kept })}</Fine>}
          <Row>
            <ActionButton size="md" onClick={() => navigate('/docs')} data-testid="import-open-docs">{t('res.open')}</ActionButton>
            <ActionButton tone="secondary" size="md" onClick={() => toggle('moved')}>{t(open === 'moved' ? 'close' : 'res.seeMoved')}</ActionButton>
          </Row>
          {list('moved')}
        </Section>
        <Section>
          {r.private_docs > 0 && (
            <HoldRow><HoldText>{t('res.private', { n: r.private_docs })}{r.private_secret > 0 && <Fine as="span"> {t('res.privateSecret', { n: r.private_secret })}</Fine>}</HoldText>
              <ActionButton tone="secondary" size="sm" loading={busy === 'share-team'} onClick={() => setAsk('share-team')} data-testid="import-share">{t('res.share')}</ActionButton></HoldRow>
          )}
          <Fine>{t(job?.connected ? 'res.stillConnected' : 'res.disconnected')} <b>{t('keepNotion')}</b></Fine>
          <Row>
            {data?.can_undo && r.total.moved > 0 && <Link type="button" onClick={() => setAsk('undo')} data-testid="import-undo">{t('undo.btn')}</Link>}
            {!onWebOnly && <Link type="button" onClick={() => { void connect(); }} data-testid="import-again">{t('again')}</Link>}
          </Row>
        </Section>
      </>
    );
  }

  const step = job ? (STEP_OF[status as string] || (job.phase === 'scan' ? 2 : 3)) : 1;
  return (
    <PageShell title={t('title')}>
      <Wrap>
        <Track aria-label={t('stepsLabel') as string}>{[1, 2, 3, 4].map((n) => <li key={n} aria-current={n === step ? 'step' : undefined} data-on={n <= step}>{t(`steps.${n}`)}</li>)}</Track>
        {err && <Err role="alert" data-testid="import-err">{err}</Err>}
        {body}
        {!!data?.past?.length && !running && (
          <Section data-testid="import-past">
            <SectionTitle>{t('past.title')}</SectionTitle>
            {data.past.map((x) => (
              <HoldRow key={x.id}><HoldText>{t('past.line', { name: x.workspace_name, n: x.moved, date: formatDate(x.finished_at) })}</HoldText>
                {['done', 'undone'].includes(status || '') && <ActionButton tone="secondary" size="xs" onClick={() => setPastId(x.id)}>{t('ask.undo.ok')}</ActionButton>}</HoldRow>
            ))}
            {!['done', 'undone'].includes(status || '') && <Fine>{t('past.wait')}</Fine>}
          </Section>
        )}
      </Wrap>
      {pastId !== null && (
        <ConfirmDialog isOpen onClose={() => setPastId(null)} onConfirm={() => { const id = pastId; setPastId(null); void act('undo', {}, id); }} variant="warning"
          title={t('ask.undo.title') as string} confirmText={t('ask.undo.ok') as string} message={t('ask.undo.body') as string} />
      )}
      {ask && (
        <ConfirmDialog isOpen onClose={() => setAsk(null)} onConfirm={() => { void act(ask); }} variant={ask === 'share-team' ? 'info' : 'warning'}
          title={t(`ask.${ask}.title`) as string} confirmText={t(`ask.${ask}.ok`) as string}
          message={t(ask === 'stop' && status === 'moving' ? 'ask.stop.bodyMoving' : `ask.${ask}.body`, { n: data?.result?.private_docs || 0 }) as string} />
      )}
    </PageShell>
  );
};
export default NotionImportPage;

const Wrap = styled.div`max-width: 720px; margin: 0 auto;`;
const Track = styled.ol`
  list-style: none; margin: 0 0 16px; padding: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px;
  li { font-size: 0.8125rem; color: #64748B; padding-top: 8px; border-top: 3px solid #E2E8F0; }
  li[data-on='true'] { border-color: #14B8A6; }
  li[aria-current='step'] { color: #0F172A; font-weight: 700; }
`;
const Text = styled.p`margin: 0 0 14px; font-size: 0.875rem; color: #334155; line-height: 1.6; word-break: keep-all;`;
const Fine = styled.p`margin: 12px 0 0; font-size: 0.8125rem; color: #64748B; line-height: 1.6; word-break: keep-all; b { color: #334155; } span& { margin: 0; }`;
const Muted = styled.div`padding: 12px 14px; border-radius: 8px; background: #F8FAFC; border: 1px solid #E2E8F0; font-size: 0.875rem; color: #475569; line-height: 1.6;`;
const Steps = styled.ol`margin: 0 0 16px; padding-left: 20px; font-size: 0.875rem; color: #334155; line-height: 1.9;`;
const Row = styled.div<{ $tight?: boolean }>`display: flex; flex-wrap: wrap; gap: ${(p) => (p.$tight ? '6px' : '10px 14px')}; margin-top: ${(p) => (p.$tight ? '0' : '14px')}; align-items: center;`;
const Bar = styled.div`height: 8px; border-radius: 4px; background: #E2E8F0; overflow: hidden;`;
const Fill = styled.div`height: 100%; background: #14B8A6; transition: width 0.4s;`;
const Tiles = styled.div`display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px;`;
const Tile = styled.button`
  display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 12px; border: 1px solid #E2E8F0; border-radius: 10px; background: #F8FAFC;
  font: inherit; font-size: 0.8125rem; color: #334155; cursor: pointer; text-align: left; word-break: keep-all; min-width: 0;
  &:hover { border-color: #94A3B8; } &[aria-expanded='true'] { border-color: #14B8A6; background: #F0FDFA; }
  &:focus-visible { outline: 2px solid #0F766E; outline-offset: 2px; }
`;
const TileN = styled.span`font-size: 1.375rem; font-weight: 700; color: #0F172A; font-variant-numeric: tabular-nums;`;
const TileMore = styled.span`font-size: 0.75rem; color: #0F766E; font-weight: 600;`;
const Whys = styled.ul`margin: 12px 0 0; padding-left: 18px; font-size: 0.8125rem; color: #334155; line-height: 1.8; word-break: keep-all;`;
const Num = styled.span`color: #64748B; font-weight: 400; white-space: nowrap;`;
const HoldRow = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 0; border-top: 1px solid #F1F5F9; &:first-child { border-top: none; padding-top: 0; } ${mediaPhone} { flex-wrap: wrap; }`;
const HoldText = styled.div`font-size: 0.875rem; color: #334155; line-height: 1.5; min-width: 0; flex: 1 1 200px; word-break: keep-all;`;
const Store = styled.div<{ $warn: boolean }>`padding: 10px 12px; border-radius: 8px; margin-bottom: 14px; font-size: 0.8125rem; line-height: 1.6; background: ${(p) => (p.$warn ? '#FFFBEB' : '#F8FAFC')}; color: ${(p) => (p.$warn ? '#92400E' : '#475569')};`;
const Who = styled.div`display: flex; flex-direction: column; gap: 8px; margin-bottom: 16px; font-size: 0.875rem; color: #334155; label { display: flex; gap: 8px; align-items: flex-start; cursor: pointer; line-height: 1.5; padding: 4px 0; } input { margin-top: 3px; accent-color: #0F766E; }`;
const Link = styled.button`border: none; background: none; padding: 6px 0; font: inherit; font-size: 0.8125rem; font-weight: 600; color: #0F766E; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; &[hidden] { display: none; }`;
const Err = styled.div`margin-bottom: 14px; padding: 10px 14px; border-radius: 8px; background: #FEF2F2; color: #B91C1C; font-size: 0.875rem; line-height: 1.5;`;
const Table = styled.table`
  width: 100%; border-collapse: collapse; font-size: 0.875rem; color: #0F172A; font-variant-numeric: tabular-nums;
  th, td { padding: 8px 6px; border-bottom: 1px solid #F1F5F9; text-align: right; font-weight: 600; }
  thead th { font-size: 0.75rem; color: #64748B; } tbody th { text-align: left; font-weight: 500; color: #334155; }
`;
