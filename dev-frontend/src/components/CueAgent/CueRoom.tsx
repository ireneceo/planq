/**
 * F9 — Q talk «Cue» 방(`/talk?cue=1`, `&job=<id>` 이면 그 일감을 연다). 4단계 설계 §2 F9 · §7 B4·B5·B6·B7.
 *   가운데: 밴드1 제목 · 밴드2 기기·[Cue가 하는 일 보기][작업 중지] · 기록(최신 창 + 위로 더 보기) · «Cue에게 말하기»
 *   오른쪽(좁으면 위): «맡긴 일» — 한 일 = 한 줄, 누르면 오른쪽 상세(DetailDrawer)
 * ★ 이 방의 숫자(내 확인)는 Q talk 안읽음 배지에 더하지 않는다(B5). 읽음 표(room_reads)는 4단계에서 쓰지 않는다.
 * ★ 카드의 업무 제목은 서버가 그 순간 내 권한으로 다시 읽은 것만(task_visible) — 못 보면 «볼 수 없는 업무».
 */
import { useDraftKey, useDraftText } from '../../hooks/useDraftText';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import PanelHeader, { PanelSubTitle, DetailMetaBar, DetailMetaLeft, DetailMetaRight } from '../Layout/PanelHeader';
import DetailDrawer from '../Common/DetailDrawer';
import ConfirmDialog from '../Common/ConfirmDialog';
import ActionButton from '../Common/ActionButton';
import EmptyState from '../Common/EmptyState';
import { useCueAgentBusinessId } from '../../hooks/useCueAgentEnabled';
import { useCueAgentJobs, cueAgentStore } from '../../hooks/useCueAgentJobs';
import { useCueLaunchers } from '../../hooks/useCueLaunchers';
import { useCueAgentMe } from '../../hooks/useCueAgentMe';
import { cueAgentApi, type CueEvent, type CueJob } from '../../services/cueAgent';
import { enterSends, isComposingEvent } from '../../utils/imeKey';
import { useCueT, statusText, ago, errorText, won, CUE_SETTINGS_PATH } from './common';
import { ApprovalCard, QuestionCard, JobActions, Card } from './CueCards';
import CuePanelDrawer from './CuePanelDrawer';

const PAGE = 100;

export default function CueRoom({ onBack }: { onBack?: () => void }) {
  const { t, ready } = useCueT();
  const biz = useCueAgentBusinessId();
  const snap = useCueAgentJobs(biz);
  const location = useLocation();
  const navigate = useNavigate();
  const sp = new URLSearchParams(location.search);
  const jobParam = Number(sp.get('job')) || null;
  const panelOpen = sp.get('cuepanel') === '1';

  const [events, setEvents] = useState<CueEvent[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [jobs, setJobs] = useState<CueJob[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadErr, setLoadErr] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  // 방은 사람마다 하나 — 초안 키의 대상은 고정 'room'
  const textDraft = useDraftText(useDraftKey('cue-room-input', 'room', biz));
  const text = textDraft.text;
  const [sending, setSending] = useState(false);
  const [sendErr, setSendErr] = useState<string | null>(null);
  const [askStop, setAskStop] = useState(false);
  const launchers = useCueLaunchers(biz);
  const { me, error: meErr } = useCueAgentMe(biz, snap.tick);
  const known = !!me || meErr;   // 읽기 전에 «연결된 PC 가 없어요» 라고 단정하지 않는다
  const server = !!me?.server_run;
  const hasLauncher = (launchers.items || []).some((l) => l.state === 'confirmed');
  const [startBusy, setStartBusy] = useState(false);
  const [startMsg, setStartMsg] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickBottom = useRef(true);
  const scrolledToJob = useRef<number | null>(null);

  const load = useCallback(async () => {
    if (!biz) return;
    try {
      const [ib, jv] = await Promise.all([cueAgentApi.inboxLatest(biz, PAGE), cueAgentApi.jobsView(biz)]);
      const fresh = ib.events || [];
      setEvents((prev) => {
        // 최신 창은 서버 값 그대로 · 위로 더 불러 둔 옛 줄만 앞에 남긴다
        const minSeq = fresh.length ? fresh[0].seq : Infinity;
        const older = prev.filter((e) => e.seq < minSeq);
        return [...older, ...fresh];
      });
      setHasOlder((h) => (events.length > fresh.length ? h : !!ib.has_older));
      setJobs(jv.items || []);
      setLoadErr(false);
    } catch { setLoadErr(true); }
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [biz]);

  useEffect(() => { void load(); }, [load, snap.tick]);

  const loadOlder = async () => {
    if (!biz || !events.length || loadingOlder) return;
    setLoadingOlder(true);
    const el = scrollRef.current;
    const prevH = el ? el.scrollHeight : 0;
    try {
      const r = await cueAgentApi.inboxLatest(biz, PAGE, events[0].seq);
      stickBottom.current = false;
      setEvents((prev) => [...(r.events || []).filter((e) => !prev.some((p) => p.id === e.id)), ...prev]);
      setHasOlder(!!r.has_older);
      requestAnimationFrame(() => { if (el) el.scrollTop = el.scrollHeight - prevH; });
    } catch { /* 버튼이 남는다 — 다시 누르면 된다 */ }
    setLoadingOlder(false);
  };

  // 새 줄이 오면 맨 아래에 붙어 있던 경우에만 아래로(읽던 자리를 뺏지 않는다)
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (jobParam && scrolledToJob.current !== jobParam) {
      const target = el.querySelector(`[data-cue-job-last="${jobParam}"]`) as HTMLElement | null;
      if (target) { target.scrollIntoView({ block: 'center' }); scrolledToJob.current = jobParam; return; }
    }
    if (stickBottom.current) el.scrollTop = el.scrollHeight;
  }, [events, jobParam]);

  const jobMap = useMemo(() => new Map(jobs.map((j) => [Number(j.id), j])), [jobs]);
  // 일감마다 «마지막» 질문·못 함·결과 줄 — 그 줄에만 답 칸·버튼을 연다(옛 카드는 읽기만)
  const lastOf = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of events) {
      if (!e.job_id) continue;
      const key = e.kind === 'system' && e.meta && e.meta.reason === 'result_submitted' ? 'result' : e.kind;
      m.set(`${e.job_id}:${key}`, e.id);
      m.set(`${e.job_id}:any`, e.id);
    }
    return m;
  }, [events]);

  const setParam = (k: string, v: string | null) => {
    const q = new URLSearchParams(location.search);
    if (v == null) q.delete(k); else q.set(k, v);
    navigate(`${location.pathname}?${q.toString()}`, { replace: true });
  };

  const send = async () => {
    if (!biz || !text.trim() || sending) return;
    setSending(true); setSendErr(null);
    try {
      await cueAgentApi.instruct(biz, text.trim(), jobParam || undefined);
      textDraft.clear(); stickBottom.current = true; cueAgentStore.refresh(); void load();
    } catch (e) { setSendErr(errorText(t, e)); }
    setSending(false);
  };

  // [지금 PC 에서 시작] — 짝지은 PC 프로그램이 있을 때만(5단계 §4). 결과 문구는 잠깐 머리 줄에 보인다.
  const startPc = async () => {
    if (!biz || startBusy) return;
    setStartBusy(true);
    try {
      const r = await cueAgentApi.launcherStart(biz);
      const anyAlive = (launchers.items || []).some((l) => l.state === 'confirmed' && l.alive);
      setStartMsg(r.woke === 0 ? t('launcher.startNothing') : anyAlive ? t('launcher.startSent') : t('launcher.startOffline'));
    } catch (e) { setStartMsg(errorText(t, e)); }
    setStartBusy(false);
  };
  useEffect(() => {
    if (!startMsg) return undefined;
    const tm = setTimeout(() => setStartMsg(null), 6000);
    return () => clearTimeout(tm);
  }, [startMsg]);

  const stopAll = async () => {
    if (!biz) return;
    try { await cueAgentApi.stopAll(biz); } catch { /* 숫자가 그대로면 다시 누른다 */ }
    setAskStop(false); cueAgentStore.refresh();
  };

  if (!ready || !biz) return <Root data-testid="cue-room" aria-busy="true" />;
  const st = snap.status;
  const dev = st?.device || null;
  const devLine = !known ? '' : server
    ? `${t('room.serverLine')}${me?.can_run ? ` · ${t('room.leftToday', { won: won(me.today_left_won) })}` : ''}`
    : dev
    ? `${dev.label ? t('room.device', { label: dev.label }) : t('room.deviceUnknown')} · ${dev.last_seen_at ? t('room.lastSeen', { when: ago(t, dev.last_seen_at) }) : t('room.neverSeen')}`
    : t('room.noDevice');
  const drawerJob = jobParam ? jobMap.get(jobParam) || null : null;
  const working = st?.working || 0;

  const jobTag = (jobId: number | null) => {
    if (!jobId) return null;
    const j = jobMap.get(jobId);
    const title = j ? (j.task_visible ? j.task_title : t('card.taskGone')) : t('card.job', { id: jobId });
    return (
      <JobTag type="button" onClick={() => setParam('job', String(jobId))} title={title || ''}>
        {title || t('card.job', { id: jobId })}
      </JobTag>
    );
  };

  const renderEvent = (e: CueEvent) => {
    const job = e.job_id ? jobMap.get(e.job_id) : undefined;
    const isLast = (key: string) => e.job_id != null && lastOf.get(`${e.job_id}:${key}`) === e.id;
    const anchor = e.job_id != null && lastOf.get(`${e.job_id}:any`) === e.id ? { 'data-cue-job-last': e.job_id } : {};
    if (e.actor === 'user' && (e.kind === 'instruction' || e.kind === 'answer')) {
      return <Mine key={e.id} {...anchor}><Bubble>{e.text}</Bubble><When>{jobTag(e.job_id)} {ago(t, e.created_at)}</When></Mine>;
    }
    if (e.kind === 'question') {
      return (
        <Cue key={e.id} {...anchor}>
          {jobTag(e.job_id)}
          <QuestionCard biz={biz} jobId={Number(e.job_id)} text={e.text || ''} open={!!job && job.status === 'waiting_user' && isLast('question')} />
        </Cue>
      );
    }
    if (e.kind === 'approval_requested' && e.meta && Number(e.meta.approval_id)) {
      return <Cue key={e.id} {...anchor}>{jobTag(e.job_id)}<ApprovalCard biz={biz} approvalId={Number(e.meta.approval_id)} /></Cue>;
    }
    if (e.kind === 'declined') {
      return (
        <Cue key={e.id} {...anchor}>
          {jobTag(e.job_id)}
          <Card $tone="danger" data-testid={`cue-declined-${e.job_id}`}>
            <CardTitle>{t('card.declined')}</CardTitle>
            {job && job.status === 'declined' && isLast('declined')
              ? <JobActions biz={biz} job={{ ...job, alternatives: job.decline_alternatives }} />
              : <Line>{e.text}</Line>}
          </Card>
        </Cue>
      );
    }
    if (e.kind === 'system' && e.meta && e.meta.reason === 'result_submitted') {
      return (
        <Cue key={e.id} {...anchor}>
          {jobTag(e.job_id)}
          <Card $tone="info" data-testid={`cue-result-${e.job_id}`}>
            <CardTitle>{t('card.result')}</CardTitle>
            <Line $pre>{e.text || t('card.noResult')}</Line>
            {job && job.estimated_hours_saved ? <Small>{t('card.savedHours', { h: job.estimated_hours_saved })}</Small> : null}
            {job && isLast('result') && ['review', 'done'].includes(job.status) && <JobActions biz={biz} job={job} />}
          </Card>
        </Cue>
      );
    }
    // 진행·결정·멈춤·다시 시작·사람 쪽 기록 — 한 줄
    const label = e.kind === 'stopped' ? `${t('status.stopped')}${e.meta && e.meta.reason ? ` · ${t(`stop.${String(e.meta.reason)}`, { defaultValue: t('stop.other') })}` : ''}`
      : e.kind === 'approval_decided' && job?.exec_place === 'server' ? t(`approval.decided.${String((e.meta && e.meta.decision) || 'approved')}`, { defaultValue: '' })
      : e.kind === 'approval_decided' ? t(`approval.state.${String((e.meta && e.meta.decision) || 'pending') === 'approved' ? 'approved_waiting' : String((e.meta && e.meta.decision) || 'pending')}`, { defaultValue: '' })
      : e.kind === 'system' && e.meta && e.meta.reason === 'result_appended' ? t('card.appended')
      : e.kind === 'system' && e.meta && e.meta.reason ? t(`stop.${String(e.meta.reason)}`, { defaultValue: '' })
      : '';
    return (
      <SysRow key={e.id} {...anchor}>
        {jobTag(e.job_id)}<span>{[label, e.text].filter(Boolean).join(' — ')}</span><When>{ago(t, e.created_at)}</When>
      </SysRow>
    );
  };

  return (
    <Root data-testid="cue-room">
      <Main>
        <PanelHeader onBack={onBack}>
          <PanelSubTitle>{t('room.title')} · {t('room.subtitle')}</PanelSubTitle>
        </PanelHeader>
        <DetailMetaBar>
          <DetailMetaLeft><DevText title={startMsg || devLine} data-testid="cue-room-device" role={startMsg ? 'status' : undefined}>{startMsg || devLine}</DevText></DetailMetaLeft>
          <DetailMetaRight>
            <ActionButton tone="secondary" size="sm" data-testid="cue-room-panel" onClick={() => setParam('cuepanel', '1')}>{t('room.panelOpen')}</ActionButton>
            {server && <ActionButton tone="secondary" size="sm" data-testid="cue-room-usage" onClick={() => navigate(CUE_SETTINGS_PATH)}>{t('room.usage')}</ActionButton>}
            {known && !server && hasLauncher && <ActionButton tone="secondary" size="sm" data-testid="cue-room-start-pc" disabled={startBusy} onClick={() => void startPc()}>{t('launcher.startPc')}</ActionButton>}
            {working > 0 && <ActionButton tone="danger" size="sm" data-testid="cue-room-stopall" onClick={() => setAskStop(true)}>{t('room.stopAll')}</ActionButton>}
          </DetailMetaRight>
        </DetailMetaBar>
        <Timeline ref={scrollRef} data-testid="cue-room-timeline"
          onScroll={(ev) => { const el = ev.currentTarget; stickBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>
          {loadErr && !events.length ? (
            <EmptyState size="sm" title={t('room.loadError')} ctaLabel={t('room.retry')} onCta={() => void load()} />
          ) : !loaded ? (
            <Small aria-busy="true">…</Small>
          ) : !events.length ? (
            server || dev || !known ? <EmptyState size="md" title={t('room.empty')} description={t('room.emptyHint')} />
              : <EmptyState size="md" title={t('room.noDevice')} ctaLabel={t('room.noDeviceLink')} onCta={() => navigate('/profile/integrations')} />
          ) : (
            <>
              {hasOlder && <OlderBtn type="button" onClick={loadOlder} disabled={loadingOlder}>{t('room.older')}</OlderBtn>}
              {events.map((e) => <Fragment key={e.id}>{renderEvent(e)}</Fragment>)}
              {!server && (st?.waiting_trigger || 0) > 0 && <SysRow><span>{t('room.waitTrigger')}</span></SysRow>}
            </>
          )}
        </Timeline>
        <Composer>
          <Input {...textDraft.bind} placeholder={t('room.inputPlaceholder')} rows={1} maxLength={4000}
            data-testid="cue-room-input" aria-label={t('room.inputPlaceholder')}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !isComposingEvent(e) && enterSends()) { e.preventDefault(); void send(); } }} />
          <ActionButton tone="primary" size="md" loading={sending} disabled={sending || !text.trim()} data-testid="cue-room-send" onClick={send}>{t('room.send')}</ActionButton>
        </Composer>
        {sendErr && <ErrLine role="alert">{sendErr}</ErrLine>}
      </Main>
      <Aside aria-label={t('room.jobsSection')} data-testid="cue-room-jobs">
        <AsideHead>{t('room.jobsSection')}{jobs.length ? <Count>{jobs.length}</Count> : null}</AsideHead>
        {jobs.length === 0 ? <Small>{t('room.empty')}</Small> : jobs.map((j) => (
          <JobRow key={j.id} type="button" $active={jobParam === j.id} data-testid={`cue-job-row-${j.id}`}
            onClick={() => setParam('job', jobParam === j.id ? null : String(j.id))}>
            <JobTitle>{j.task_visible ? j.task_title : t('card.taskGone')}</JobTitle>
            <JobStatus $need={j.bucket === 'needs_me'}>{statusText(t, j.status, j.trigger_type, j.stop_reason, j.exec_place)}</JobStatus>
            {j.last_line && j.last_line.text && <JobLast>{j.last_line.text}</JobLast>}
          </JobRow>
        ))}
      </Aside>
      <DetailDrawer open={!!drawerJob} onClose={() => setParam('job', null)} ariaLabel={t('card.job', { id: jobParam || 0 })}>
        {drawerJob && (
          <>
            <DetailDrawer.Header onClose={() => setParam('job', null)}>
              <DrawerTitle>{drawerJob.task_visible ? drawerJob.task_title : t('card.taskGone')}</DrawerTitle>
            </DetailDrawer.Header>
            <DetailDrawer.Body>
              <Field><b>{t('card.job', { id: drawerJob.id })}</b> · {statusText(t, drawerJob.status, drawerJob.trigger_type, drawerJob.stop_reason, drawerJob.exec_place)}</Field>
              {drawerJob.instruction && <Field $pre>{drawerJob.instruction}</Field>}
              {drawerJob.last_line && drawerJob.last_line.text && <Field><b>{t('card.lastLine')}</b> {drawerJob.last_line.text}</Field>}
              {drawerJob.result_summary && <Field $pre><b>{t('card.result')}</b>{'\n'}{drawerJob.result_summary}</Field>}
              {Array.isArray(drawerJob.result_refs) && drawerJob.result_refs.length > 0 && (
                <Field><b>{t('card.refs')}</b> {drawerJob.result_refs.map((r, i) => (
                  r.url && /^\/[^/]/.test(r.url) ? <LinkBtn key={i} type="button" onClick={() => navigate(r.url as string)}>{r.title || r.url}</LinkBtn> : <span key={i}>{r.title || ''} </span>
                ))}</Field>
              )}
              <JobActions biz={biz} job={{ ...drawerJob, alternatives: drawerJob.decline_alternatives }} />
              {drawerJob.task_id && drawerJob.task_visible && (
                <ActionButton tone="secondary" size="sm" onClick={() => navigate(`/tasks?task=${drawerJob.task_id}`)}>{t('card.openTask')}</ActionButton>
              )}
            </DetailDrawer.Body>
          </>
        )}
      </DetailDrawer>
      <CuePanelDrawer biz={biz} open={panelOpen} onClose={() => setParam('cuepanel', null)} />
      <ConfirmDialog
        isOpen={askStop}
        onClose={() => setAskStop(false)}
        onConfirm={stopAll}
        title={t('sidebar.stopTitle')}
        message={t('sidebar.stopBody', { count: working })}
        confirmText={t('sidebar.stopConfirm')}
        variant="danger"
      />
    </Root>
  );
}

const Root = styled.div`
  flex: 1; min-width: 0; min-height: 0; height: 100%; display: flex; background: #F8FAFC;
  @media (max-width: 1200px) { flex-direction: column; }
`;
const Main = styled.section`flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; background: #FFFFFF;`;
const DevText = styled.span`font-size: 0.8125rem; color: #475569; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
const Timeline = styled.div`
  flex: 1; min-height: 96px; overflow-y: auto; padding: 16px 20px; display: flex; flex-direction: column; gap: 10px;
  @media (max-width: 640px) { padding: 12px; }
`;
const Mine = styled.div`align-self: flex-end; max-width: min(560px, 85%); display: flex; flex-direction: column; align-items: flex-end; gap: 4px;`;
const Bubble = styled.div`
  padding: 8px 12px; border-radius: 12px 12px 4px 12px; background: #0F766E; color: #FFFFFF;
  font-size: 0.875rem; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere;
`;
const Cue = styled.div`align-self: flex-start; width: min(640px, 100%); display: flex; flex-direction: column; gap: 4px; min-width: 0;`;
const SysRow = styled.div`
  display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; font-size: 0.75rem; color: #64748B;
  span { overflow-wrap: anywhere; }
`;
const When = styled.span`font-size: 0.75rem; color: #94A3B8;`;
const JobTag = styled.button`
  align-self: flex-start; max-width: 100%; border: none; background: none; padding: 0; cursor: pointer;
  font-size: 0.75rem; font-weight: 600; color: #0F766E; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  &:hover { text-decoration: underline; }
`;
const CardTitle = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
const Line = styled.div<{ $pre?: boolean }>`font-size: 0.875rem; color: #0F172A; line-height: 1.55; overflow-wrap: anywhere; ${(p) => (p.$pre ? 'white-space: pre-wrap;' : '')}`;
const Small = styled.div`font-size: 0.75rem; color: #64748B;`;
const OlderBtn = styled.button`
  align-self: center; border: 1px solid #E2E8F0; background: #FFFFFF; border-radius: 999px; padding: 4px 12px;
  font-size: 0.75rem; color: #475569; cursor: pointer; &:hover { background: #F1F5F9; } &:disabled { opacity: 0.5; }
`;
const Composer = styled.div`
  display: flex; gap: 8px; align-items: flex-end; padding: 10px 16px; border-top: 1px solid #E2E8F0; background: #FFFFFF;
  padding-bottom: calc(10px + env(safe-area-inset-bottom));
`;
const Input = styled.textarea`
  flex: 1; min-width: 0; resize: none; min-height: 40px; max-height: 160px;
  border: 1px solid #CBD5E1; border-radius: 10px; padding: 9px 12px; font: inherit; font-size: 0.875rem; color: #0F172A;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.15); }
`;
const ErrLine = styled.div`padding: 0 16px 8px; font-size: 0.75rem; color: #B91C1C; background: #FFFFFF;`;
const Aside = styled.aside`
  width: 300px; flex-shrink: 0; border-left: 1px solid #E2E8F0; background: #FFFFFF; overflow-y: auto;
  display: flex; flex-direction: column; padding: 0 0 12px;
  @media (max-width: 1200px) { order: -1; width: auto; max-height: 30vh; border-left: none; border-bottom: 1px solid #E2E8F0; }
  body[data-keyboard-up='1'] & { @media (max-width: 768px) { display: none; } }
`;
const AsideHead = styled.div`
  position: sticky; top: 0; background: #FFFFFF; z-index: 1;
  display: flex; align-items: center; gap: 6px; padding: 12px 16px 8px; font-size: 0.8125rem; font-weight: 700; color: #0F172A;
`;
const Count = styled.span`font-size: 0.75rem; font-weight: 600; color: #64748B; background: #F1F5F9; border-radius: 999px; padding: 1px 7px;`;
const JobRow = styled.button<{ $active: boolean }>`
  display: flex; flex-direction: column; gap: 2px; text-align: left; border: none; cursor: pointer;
  padding: 8px 16px; background: ${(p) => (p.$active ? '#F0FDFA' : 'transparent')};
  border-left: 3px solid ${(p) => (p.$active ? '#14B8A6' : 'transparent')};
  &:hover { background: #F8FAFC; }
`;
const JobTitle = styled.span`font-size: 0.8125rem; font-weight: 600; color: #0F172A; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%;`;
const JobStatus = styled.span<{ $need: boolean }>`font-size: 0.75rem; color: ${(p) => (p.$need ? '#B45309' : '#64748B')}; font-weight: ${(p) => (p.$need ? 600 : 400)};`;
const JobLast = styled.span`font-size: 0.75rem; color: #94A3B8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%;`;
const DrawerTitle = styled.span`font-size: 1rem; font-weight: 700; color: #0F172A; overflow-wrap: anywhere;`;
const Field = styled.div<{ $pre?: boolean }>`
  font-size: 0.875rem; color: #334155; line-height: 1.55; margin-bottom: 10px; overflow-wrap: anywhere;
  ${(p) => (p.$pre ? 'white-space: pre-wrap;' : '')} b { color: #0F172A; font-weight: 600; }
`;
const LinkBtn = styled.button`border: none; background: none; padding: 0 6px 0 0; color: #0F766E; cursor: pointer; font: inherit; &:hover { text-decoration: underline; }`;
