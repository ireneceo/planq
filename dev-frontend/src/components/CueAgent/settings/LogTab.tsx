/** 기록 — 맡긴 일 1건 = 1줄: 누가·무엇을·어떤 자료로·얼마·누가 승인했나. 결과 본문은 없다(업무를 볼 수 있으면 업무로 간다). */
import { useEffect, useState } from 'react';
import styled from 'styled-components';
import PlanQSelect from '../../Common/PlanQSelect';
import ActionButton from '../../Common/ActionButton';
import EmptyState from '../../Common/EmptyState';
import { useChromeNav } from '../../../hooks/useChromeNav';
import { useTimeFormat } from '../../../hooks/useTimeFormat';
import { cueAgentAdminApi, type CueAuditRow, type CueSettingMember } from '../../../services/cueAgentAdmin';
import { useCueT, statusText, won } from '../common';
import { Card, Desc, H, Hint } from './shell';

const PAGE = 20;
const MATERIAL: Record<string, string> = { task: 'task', mail_thread: 'mail', mail_message: 'mail', document: 'document', chat_room: 'chat', client: 'client', project: 'project', meeting_note: 'meeting', event: 'event', file: 'file', knowledge: 'knowledge' };

export default function LogTab({ biz, members }: { biz: number; members: CueSettingMember[] }) {
  const { t } = useCueT();
  const nav = useChromeNav();
  const { formatDateTime } = useTimeFormat();
  const [page, setPage] = useState(1);
  const [who, setWho] = useState<number | null>(null);
  const [rows, setRows] = useState<CueAuditRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let dead = false;
    cueAgentAdminApi.audit(biz, page, PAGE, who || undefined).then((r) => { if (!dead) { setRows(r); setFailed(false); } }).catch(() => { if (!dead) setFailed(true); });
    return () => { dead = true; };
  }, [biz, page, who, again]);
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  // 읽은 자료 — «종류 — 이름». 셋까지 보이고 나머지는 눌러서 편다. 이름을 볼 수 없으면 그렇게 적는다.
  const read = (r: CueAuditRow) => {
    if (!r.materials.length) return <> {t(r.searched ? 'set.logSearched' : 'set.logNone')}</>;
    const all = open.has(r.job_id); const list = all ? r.materials : r.materials.slice(0, 3);
    return (
      <>
        {list.map((m, i) => <span key={`${m.kind}:${m.id}`}>{i ? ' · ' : ' '}{t(`set.mat.${MATERIAL[m.kind] || 'other'}`)} — {m.name || t('set.logNoAccess')}</span>)}
        {!all && r.materials.length > 3 && <> <More type="button" onClick={() => setOpen((s) => new Set(s).add(r.job_id))}>{t('set.logMore', { n: r.materials.length - 3 })}</More></>}
      </>
    );
  };
  const options = [{ value: 0, label: t('set.logAll') as string }, ...members.map((m) => ({ value: m.user_id, label: m.name }))];
  return (
    <Card data-testid="cue-log">
      <Head>
        <div><H>{t('set.tab.log')}</H><Desc style={{ margin: 0 }}>{t('set.logDesc')}</Desc></div>
        <Pick><PlanQSelect size="sm" options={options} value={options.find((o) => o.value === (who || 0))} onChange={(o) => { setWho(Number((o as { value: number } | null)?.value) || null); setPage(1); }} aria-label={t('set.colName')} /></Pick>
      </Head>
      {!rows ? (failed ? <EmptyState size="sm" title={t('set.loadFail')} ctaLabel={t('set.retry')} onCta={() => setAgain((n) => n + 1)} /> : <Hint aria-busy="true">…</Hint>)
        : rows.length === 0 ? <EmptyState size="sm" title={t('set.logEmpty')} /> : (
          <List>
            {rows.map((r) => (
              <Item key={r.job_id} data-testid={`cue-log-${r.job_id}`}>
                <Top>
                  {r.task ? <TaskBtn type="button" onClick={() => nav(`/tasks?task=${r.task!.id}`)}>{r.task.title}</TaskBtn> : <Hidden>{t('set.logHidden')}</Hidden>}
                  <Status>{statusText(t, r.status, null, r.stop_reason, r.exec_place)}</Status>
                </Top>
                <Sub>{r.user.name || '—'} · {formatDateTime(r.at)} · {t(`set.keySrc.${r.key_source}`, { defaultValue: r.key_source })} {won(r.metered_won)}</Sub>
                {(r.instruction || r.template) && <Sub>{r.instruction || t(`delegate.tpl.${r.template}`, { defaultValue: '' })}</Sub>}
                <Sub><b>{t('set.logRead')}</b>{read(r)}{r.external_content ? ` · ${t('set.logExternal')}` : ''}</Sub>
                {r.approvals.map((a, i) => (
                  <Sub key={i}><b>{t('set.logApproval')}</b> {t(`tool.${a.tool}`, { defaultValue: t('tool.other') as string })} — {t(`set.dec.${a.decision || 'pending'}`)}{a.by ? ` · ${a.by}` : ''}{a.at ? ` · ${formatDateTime(a.at)}` : ''}{a.decision === 'approved' ? ` · ${t(a.executed ? 'set.logExecuted' : 'set.logNotExecuted')}` : ''}</Sub>
                ))}
              </Item>
            ))}
          </List>
        )}
      {rows && (page > 1 || rows.length === PAGE) && (
        <Pager>
          <ActionButton tone="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('set.logPrev')}</ActionButton>
          <span>{page}</span>
          <ActionButton tone="secondary" size="sm" disabled={rows.length < PAGE} onClick={() => setPage(page + 1)}>{t('set.logNext')}</ActionButton>
        </Pager>
      )}
    </Card>
  );
}
const Head = styled.div`display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; > div:first-child { flex: 1 1 240px; min-width: 0; }`;
const Pick = styled.div`width: 180px; @media (max-width: 640px) { width: 100%; }`;
const List = styled.ul`list-style: none; margin: 0; padding: 0; border-top: 1px solid #F1F5F9;`;
const Item = styled.li`padding: 12px 0; border-bottom: 1px solid #F1F5F9; display: flex; flex-direction: column; gap: 4px;`;
const Top = styled.div`display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;`;
const TaskBtn = styled.button`min-width: 0; padding: 0; border: none; background: none; text-align: left; font-size: 0.875rem; font-weight: 600; color: #0F172A; overflow-wrap: anywhere; cursor: pointer; &:hover { color: #0F766E; text-decoration: underline; } &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }`;
const More = styled.button`padding: 0; border: none; background: none; font: inherit; color: #0F766E; text-decoration: underline; cursor: pointer; &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }`;
const Hidden = styled.span`font-size: 0.875rem; color: #64748B;`;
const Status = styled.span`flex-shrink: 0; max-width: 45%; font-size: 0.75rem; font-weight: 600; color: #475569; text-align: right;`;
const Sub = styled.div`font-size: 0.75rem; line-height: 1.5; color: #64748B; overflow-wrap: anywhere; b { font-weight: 600; color: #334155; margin-right: 2px; }`;
const Pager = styled.div`display: flex; align-items: center; justify-content: center; gap: 12px; margin-top: 16px; font-size: 0.8125rem; color: #475569;`;
