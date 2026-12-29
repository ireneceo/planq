// 프로젝트 캔버스 (D3 #65) — 전략(Why)→실행(How)→산출물·추적을 한 화면에.
// 컨설팅 논리(SCQA·피라미드·MECE) 구조. /api/projects/:id/canvas 단일 집계 + 실시간(§16).
import CanvasDraftPreview from './CanvasDraftPreview';
import { useCueButton } from '../../../hooks/useCueCost';
import PersonName from '../../../components/Common/PersonName';
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import styled, { keyframes } from 'styled-components';
import CueStar from '../../../components/Common/CueStar';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../../contexts/AuthContext';
import { joinRoom, leaveRoom, onSocket } from '../../../services/socket';
import { useVisibilityRefresh } from '../../../hooks/useVisibilityRefresh';
import AutoSaveField from '../../../components/Common/AutoSaveField';
import PartnerKindBadge, { isExternalPartner } from '../../../components/Common/PartnerKindBadge';
import ScheduleTimeline from '../../../components/Common/ScheduleTimeline';
import { STATUS_COLOR, type StatusCode } from '../../../utils/taskLabel';
import { FileTextIcon, AlertTriangleIcon } from '../../../components/Common/Icons';
import {
  getCanvas, patchStrategy, aiDraftCanvas, applyCanvasDraft, type CanvasDraft,
  type CanvasData, type StrategyKey, type CanvasTaskBrief, type CanvasSource,
} from '../../../services/projectCanvas';
import { AutoGenBadge } from '../../../components/Common/SourceHint';
import { getTimeline, setTimelineKeyOnly, type TimelineData } from '../../../services/projectTimeline';
import SuccessMetricsEditor from './SuccessMetricsEditor';
import WorkstreamBoard from './WorkstreamBoard';
import RelatedProjects from './RelatedProjects';

// readOnly — 개요 탭은 보기 전용(#167). 편집은 상세정보 탭 한 곳(단일 원천 유지, #148 원칙 그대로).
interface Props { projectId: number; businessId: number; readOnly?: boolean; }

export default function ProjectCanvas({ projectId, businessId, readOnly = false }: Props) {
  const { t } = useTranslation('qproject');
  const navigate = useNavigate();
  const { user } = useAuth();
  const myId = user?.id;
  const [data, setData] = useState<CanvasData | null>(null);
  const [timeline, setTimeline] = useState<TimelineData | null>(null);
  const [keyOnly, setKeyOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);  // 관련 프로젝트 동기화 신호
  const keyOnlyRef = useRef(false);
  const keyOnlyInit = useRef(false);

  const silentLoad = useCallback(async () => {
    try {
      const [d, tl] = await Promise.all([
        getCanvas(projectId),
        getTimeline(projectId, keyOnlyRef.current).catch(() => null),
      ]);
      setData(d);
      if (tl) {
        setTimeline(tl);
        // 최초 1회만 프로젝트 기본값(timeline_key_only)으로 초기화 — 이후엔 사용자 토글 유지
        if (!keyOnlyInit.current) { keyOnlyInit.current = true; keyOnlyRef.current = tl.key_only_default; setKeyOnly(tl.key_only_default); }
      }
      setError(false);
      setRefreshSignal((s) => s + 1);
    } catch { setError(true); }
    finally { setLoading(false); }
  }, [projectId]);

  // "주요만 보기" 토글 — 프로젝트 기본값 저장 + 타임라인 재조회(서버가 마일스톤만 반환)
  const toggleKeyOnly = useCallback(async (next: boolean) => {
    keyOnlyRef.current = next; setKeyOnly(next);
    try {
      const tl = await getTimeline(projectId, next);
      setTimeline(tl);
      setTimelineKeyOnly(projectId, next).catch(() => { /* 기본값 저장 실패는 무시 */ });
    } catch { /* keep */ }
  }, [projectId]);

  useEffect(() => { setLoading(true); silentLoad(); }, [silentLoad]);
  useVisibilityRefresh(silentLoad);

  // 실시간 §16 — 자기 액션(actor=나)이 아닐 때만 reload (편집 중 필드 보호)
  const reloadRef = useRef(silentLoad);
  reloadRef.current = silentLoad;
  useEffect(() => {
    let pending: ReturnType<typeof setTimeout> | null = null;
    const debounced = (meta?: { actor_user_id?: number }) => {
      if (meta && myId != null && Number(meta.actor_user_id) === Number(myId)) return;
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => reloadRef.current(), 250);
    };
    joinRoom(`business:${Number(businessId)}`);
    joinRoom(`project:${Number(projectId)}`);
    const offProjUpd = onSocket('project:updated', debounced);
    const offTaskNew = onSocket('task:new', debounced);
    const offTaskUpd = onSocket('task:updated', debounced);
    const offTaskDel = onSocket('task:deleted', () => debounced());
    return () => {
      if (pending) clearTimeout(pending);
      leaveRoom(`business:${Number(businessId)}`);
      leaveRoom(`project:${Number(projectId)}`);
      offProjUpd(); offTaskNew(); offTaskUpd(); offTaskDel();
    };
  }, [businessId, projectId, myId]);

  const saveStrategy = useCallback((key: StrategyKey, value: string) => async () => {
    await patchStrategy(projectId, { [key]: value });
  }, [projectId]);

  // ⑤ Cue 채우기 — 빈 전략·지표·추진과제에 넣을 것을 먼저 보여 주고 [적용] 때만 저장(비파괴).
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState<string | null>(null);
  const [aiDraft, setAiDraft] = useState<CanvasDraft | null>(null);
  const [aiApplying, setAiApplying] = useState(false);
  const [aiApplyErr, setAiApplyErr] = useState(false);
  const cue = useCueButton({ action: 'canvas_draft', loading: aiBusy });
  const runAiDraft = useCallback(async () => {
    if (aiBusy) return;
    setAiBusy(true); setAiMsg(null);
    try {
      setAiDraft(null);
      const res = await aiDraftCanvas(projectId);
      if (Object.keys(res.strategy).length || res.metrics.length || res.workstreams.length) {
        setAiDraft(res);
      } else {
        // ★ #358 — 빈 결과에는 두 가지 뜻이 있다. 구분하지 않으면 문구가 거짓말이 된다.
        //   ① 이미 채워져 있어서 채울 게 없었다
        //   ② 근거가 부족해 AI 가 **일부러** 안 만들었다 (개수를 채우려고 일반론을 지어내지 않는다)
        //   ②를 ①로 말하면 사용자는 설명을 채워야 한다는 걸 영영 모른다.
        setAiMsg(res.insufficient_reason
          ? `${t('canvas.ai.insufficient', { defaultValue: '초안을 만들 근거가 부족합니다. 프로젝트 설명을 채우고 다시 시도해 주세요.' }) as string} (${res.insufficient_reason})`
          : t('canvas.ai.nothingToFill', { defaultValue: '이미 채워져 있어요 — 빈 항목만 Cue 가 채웁니다.' }) as string);
      }
    } catch (e) {
      const m = (e as Error)?.message;
      setAiMsg(m === 'ai_unavailable'
        ? t('canvas.ai.unavailable', { defaultValue: 'Cue 를 잠시 사용할 수 없어요. 잠시 후 다시 시도해 주세요.' }) as string
        : t('canvas.ai.failed', { defaultValue: '초안 생성에 실패했어요. 잠시 후 다시 시도해 주세요.' }) as string);
    } finally { setAiBusy(false); }
  }, [aiBusy, projectId, t]);
  const applyAiDraft = async () => {
    if (!aiDraft || aiApplying) return;
    setAiApplying(true); setAiApplyErr(false);
    try { await applyCanvasDraft(projectId, aiDraft); setAiDraft(null); await silentLoad(); }
    catch { setAiApplyErr(true); }
    finally { setAiApplying(false); }
  };

  if (loading) return <Skeleton><SkelBar style={{ width: '40%' }} /><SkelBlock /><SkelBlock /></Skeleton>;
  if (error || !data) return <ErrorBox><AlertTriangleIcon size={20} /><div>{t('canvas.loadError')}</div><Retry type="button" onClick={silentLoad}>{t('canvas.retry')}</Retry></ErrorBox>;

  const { strategy } = data;
  const has = (v: string | null | undefined) => !!(v && String(v).trim());
  // readOnly(개요)는 채워진 것만. 편집(상세정보)은 전부 노출.
  const show = (cond: boolean) => !readOnly || cond;
  const hasMetrics = data.success_metrics.length > 0;
  const hasWorkstreams = data.workstreams.length > 0;
  const hasWeek = (data.week_focus.this_week.length + data.week_focus.next_week.length) > 0;
  const hasDeliv = data.deliverables.length > 0;
  const hasStake = (data.stakeholders.members.length + data.stakeholders.clients.length) > 0;
  const hasRisks = data.risks.length > 0;
  const layer1 = has(strategy.context) || has(strategy.key_question) || has(strategy.goal) || hasMetrics;
  const layer2 = has(strategy.governing_thought) || has(strategy.approach) || hasWorkstreams;
  const layer3 = hasWeek || hasDeliv || hasStake || hasRisks;
  // 개요가 완전히 비었는지(타임라인 제외) — 폴리시드 빈상태 안내용
  const overviewEmpty = readOnly && !layer1 && !layer2 && !layer3;

  const goEdit = () => navigate(`/projects/p/${projectId}?tab=details`);
  const secEdit = readOnly ? <EditIcon onClick={goEdit} /> : null;

  const sources = data.strategy_sources || {};

  return (
    <Wrap>
      {/* ───── ⑤ AI 초안 채우기 (편집 모드) — 빈 항목만, 수정 가능 ───── */}
      {!readOnly && (
        <AiBar>
          <AiBtn type="button" onClick={runAiDraft} disabled={aiBusy || aiApplying} {...cue.tip} data-testid="canvas-cue-fill">
            {aiBusy ? <AiSpinner aria-hidden /> : <CueStar size={12} />}
            {t('canvas.ai.draftBtn', { defaultValue: 'Cue 채우기' }) as string}{cue.suffix}
          </AiBtn>
          <AiHint>{t('canvas.ai.hint', { defaultValue: '빈 전략·지표·추진과제를 Cue 가 초안으로 채워요. 언제든 수정할 수 있어요.' }) as string}</AiHint>
          {aiMsg && <AiMsg role="status">{aiMsg}</AiMsg>}
        </AiBar>
      )}
      {!readOnly && aiDraft && (
        <CanvasDraftPreview draft={aiDraft} busy={aiApplying} error={aiApplyErr ? t('canvas.ai.applyFailed') as string : null}
          onApply={applyAiDraft} onDiscard={() => { setAiDraft(null); setAiApplyErr(false); }} />
      )}

      {/* ───── 일정 진행 타임라인 ★ (시그니처) ───── */}
      <SectionTitle>{t('canvas.tl.title')}</SectionTitle>
      {timeline && (
        <ScheduleTimeline
          data={timeline}
          keyOnly={keyOnly}
          onToggleKeyOnly={toggleKeyOnly}
          onTaskClick={(id) => navigate(`/projects/p/${projectId}?tab=tasks&task=${id}`)}
        />
      )}

      {overviewEmpty && (
        <EmptyOverview>
          <EmptyIcon><FileTextIcon size={26} /></EmptyIcon>
          <EmptyTitle>{t('canvas.overviewEmpty.title', { defaultValue: '아직 프로젝트 개요가 비어 있어요' }) as string}</EmptyTitle>
          <EmptyDesc>{t('canvas.overviewEmpty.desc', { defaultValue: '배경·목표·성공지표·추진과제를 채우면 이 화면이 한눈에 보는 프로젝트 대시보드가 됩니다.' }) as string}</EmptyDesc>
          <EmptyCta type="button" onClick={goEdit}>
            {t('canvas.overviewEmpty.cta', { defaultValue: '상세정보에서 채우기' }) as string}
          </EmptyCta>
        </EmptyOverview>
      )}

      {/* ───── 핵심 추진과제 — 타임라인 아래로 이동 + 풀폭(개수 무관) (Irene) ───── */}
      {show(hasWorkstreams) && (
        <>
          <SectionTitle>{t('canvas.workstreams.title')}{secEdit}{!readOnly && <Hint>{t('canvas.workstreams.hint')}</Hint>}</SectionTitle>
          <WorkstreamBoard projectId={projectId} workstreams={data.workstreams} onChanged={silentLoad} readOnly={readOnly} />
        </>
      )}

      {/* ───── 프레이밍(Why) — 파랑 파스텔 hero, 배경·목표 2열 (Irene) ───── */}
      {show(layer1) && <LayerLabel $tone="blue">{t('canvas.layer1')}{secEdit}</LayerLabel>}
      {show(has(strategy.context) || has(strategy.goal)) && (
        <AutoGrid>
          <HeroField tone="blue" fieldKey="context" value={strategy.context} source={sources.context}
            label={t('canvas.context.label')} hint={t('canvas.context.hint')} ph={t('canvas.context.ph')} save={saveStrategy} readOnly={readOnly} />
          <HeroField tone="blue" fieldKey="goal" value={strategy.goal} source={sources.goal}
            label={t('canvas.goal.label')} hint={t('canvas.goal.hint')} ph={t('canvas.goal.ph')} save={saveStrategy} readOnly={readOnly} />
        </AutoGrid>
      )}
      <HeroField tone="blue" fieldKey="key_question" value={strategy.key_question} source={sources.key_question}
        label={t('canvas.keyQuestion.label')} hint={t('canvas.keyQuestion.hint')} ph={t('canvas.keyQuestion.ph')} save={saveStrategy} readOnly={readOnly} />
      {show(hasMetrics) && <Card><SuccessMetricsEditor projectId={projectId} initial={data.success_metrics} onSaved={() => { /* canvas reloads via socket */ }} readOnly={readOnly} /></Card>}

      {/* ───── 전략 — teal 파스텔 hero, 핵심메시지·추진방식 2열 (Irene) ───── */}
      {show(layer2) && <LayerLabel $tone="green">{t('canvas.layer2')}{secEdit}</LayerLabel>}
      {show(has(strategy.governing_thought) || has(strategy.approach)) && (
        <AutoGrid>
          <HeroField tone="teal" fieldKey="governing_thought" value={strategy.governing_thought} source={sources.governing_thought}
            label={t('canvas.governing.label')} hint={t('canvas.governing.hint')} ph={t('canvas.governing.ph')} save={saveStrategy} readOnly={readOnly} />
          <HeroField tone="teal" fieldKey="approach" value={strategy.approach} source={sources.approach}
            label={t('canvas.approach.label')} hint={t('canvas.approach.hint')} ph={t('canvas.approach.ph')} save={saveStrategy} readOnly={readOnly} />
        </AutoGrid>
      )}

      {/* ───── 실행 — 주간 포커스 ───── */}
      {show(layer3) && <LayerLabel $tone="orange">{t('canvas.layer3')}</LayerLabel>}
      {show(hasWeek) && (
        <>
          <SectionTitle>{t('canvas.weekFocus.title')}</SectionTitle>
          <AutoGrid>
            <WeekCol title={t('canvas.weekFocus.thisWeek')} tasks={data.week_focus.this_week} emptyText={t('canvas.weekFocus.empty')} onOpen={(id) => navigate(`/projects/p/${projectId}?tab=tasks&task=${id}`)} />
            <WeekCol title={t('canvas.weekFocus.nextWeek')} tasks={data.week_focus.next_week} emptyText={t('canvas.weekFocus.emptyNext')} onOpen={(id) => navigate(`/projects/p/${projectId}?tab=tasks&task=${id}`)} />
          </AutoGrid>
        </>
      )}

      {/* ───── 리스크·이슈 | 산출물 2열 (리스크 먼저) (Irene) ───── */}
      {show(hasRisks || hasDeliv) && (
        <AutoGrid>
          {show(hasRisks) && (
            <Card>
              <SectionTitle>{t('canvas.risks.title')}{secEdit}</SectionTitle>
              {data.risks.length === 0 ? <Empty>{t('canvas.risks.empty')}</Empty> : (
                <RiskList>{data.risks.map((r) => <RiskRow key={r.id}><AlertTriangleIcon size={14} /><span>{r.body}</span></RiskRow>)}</RiskList>
              )}
            </Card>
          )}
          {show(hasDeliv) && (
            <Card>
              <SectionTitle>{t('canvas.deliverables.title')}</SectionTitle>
              {data.deliverables.length === 0 ? <Empty>{t('canvas.deliverables.empty')}</Empty> : (
                <DelivList>
                  {data.deliverables.map((d) => (
                    <DelivRow key={`${d.kind}-${d.id}`} onClick={() => navigate(d.link)}>
                      <FileTextIcon size={15} />
                      <DelivTitle>{d.title}</DelivTitle>
                      <DelivTag>{d.kind === 'post' ? t('canvas.deliverables.post') : t('canvas.deliverables.document')}</DelivTag>
                    </DelivRow>
                  ))}
                </DelivList>
              )}
            </Card>
          )}
        </AutoGrid>
      )}

      {/* ───── 이해관계자 | 관련 프로젝트 2열 (같은 스타일) (Irene) ───── */}
      <AutoGrid>
        {show(hasStake) && (
          <Card>
            <SectionTitle>{t('canvas.stakeholders.title')}{secEdit}</SectionTitle>
            {(data.stakeholders.members.length + data.stakeholders.clients.length) === 0 ? <Empty>{t('canvas.stakeholders.empty')}</Empty> : (
              <>
                {data.stakeholders.members.length > 0 && <GroupLabel>{t('canvas.stakeholders.members')}</GroupLabel>}
                <People>
                  {data.stakeholders.members.map((m) => (
                    <Person key={`m-${m.user_id}`}>
                      <PName><PersonName userId={m.user_id} name={m.name} /></PName>
                      {m.dept && <DeptBadge>{m.dept}{m.team ? ` · ${m.team}` : ''}</DeptBadge>}
                    </Person>
                  ))}
                </People>
                {[false, true].map((partner) => {
                  const list = data.stakeholders.clients.filter((c) => isExternalPartner(c.kind) === partner);
                  return list.length === 0 ? null : (
                    <Fragment key={String(partner)}>
                      <GroupLabel>{t(partner ? 'canvas.stakeholders.partners' : 'canvas.stakeholders.clients')}</GroupLabel>
                      <People>
                        {list.map((c) => (
                          <Person key={`c-${c.id}`}><PName><PersonName clientId={c.id} name={c.name} /></PName>{partner && <PartnerKindBadge kind={c.kind} size="xs" />}</Person>
                        ))}
                      </People>
                    </Fragment>
                  );
                })}
              </>
            )}
          </Card>
        )}
        <RelatedProjects projectId={projectId} businessId={businessId} refreshSignal={refreshSignal} readOnly={readOnly} />
      </AutoGrid>
    </Wrap>
  );
}

// 파스텔 hero 필드 — 프레이밍(배경·목표)·전략(핵심메시지·추진방식)을 두껍고 큰 글자 + 톤 배경으로(Irene).
function HeroField({ fieldKey, value, label, hint, ph, save, readOnly, tone, source }: {
  fieldKey: StrategyKey; value: string | null;
  label: string; hint: string; ph: string;
  save: (k: StrategyKey, v: string) => () => Promise<void>;
  readOnly?: boolean; tone: 'blue' | 'teal'; source?: CanvasSource;
}) {
  const { t } = useTranslation('qproject');
  const valRef = useRef(value ?? '');
  const taRef = useRef<HTMLTextAreaElement | null>(null);
  // 글 길이만큼 칸이 자란다 — 고정 높이면 폰(16px 글자)에서 셋째 줄부터 잘린다.
  const fit = useCallback(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;   // border-box 라 테두리까지
  }, []);
  useLayoutEffect(() => {
    const el = taRef.current;
    if (!el) return undefined;
    fit();
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => { if (el.clientWidth !== w) { w = el.clientWidth; fit(); } });   // 폭이 바뀔 때만 — 높이에 반응하면 맴돈다
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit, readOnly]);
  if (readOnly && !(value && value.trim())) return null;
  // ⑤ 자동/수동 인지 — AI가 채운 필드엔 "✨ 자동 생성" 배지(수정하면 백엔드가 manual 로 flip → 배지 사라짐).
  const badge = source === 'ai' ? <AutoGenBadge label={t('canvas.ai.autoBadge', { defaultValue: '자동 생성' }) as string} /> : null;
  if (readOnly) {
    return (
      <HeroCard $tone={tone}>
        <HeroLabel $tone={tone}>{label}{badge}</HeroLabel>
        <HeroText>{value}</HeroText>
      </HeroCard>
    );
  }
  return (
    <Field>
      <FieldLabel>{label}{badge}<Hint>{hint}</Hint></FieldLabel>
      <AutoSaveField onSave={() => save(fieldKey, valRef.current)()} type="input">
        <Textarea ref={taRef} data-testid="canvas-text" defaultValue={value ?? ''} placeholder={ph} onChange={(e) => { valRef.current = e.target.value; fit(); }} />
      </AutoSaveField>
    </Field>
  );
}

// 섹션 제목 옆 수정 아이콘 — 상세정보(편집 가능)로 이동. 개요 readOnly 에서만 노출.
function EditIcon({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation('qproject');
  const label = t('canvas.editInDetails', { defaultValue: '상세정보에서 수정' }) as string;
  return (
    <EditIconBtn type="button" onClick={onClick} title={label} aria-label={label}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
    </EditIconBtn>
  );
}


function WeekCol({ title, tasks, emptyText, onOpen }: { title: string; tasks: CanvasTaskBrief[]; emptyText: string; onOpen: (id: number) => void }) {
  return (
    <Card>
      <WeekHead>{title}<WeekCount>{tasks.length}</WeekCount></WeekHead>
      {tasks.length === 0 ? <Empty>{emptyText}</Empty> : (
        <TaskChips>
          {tasks.map((tk) => {
            const sc = STATUS_COLOR[tk.status as StatusCode] || { bg: '#F1F5F9', fg: '#64748B' };
            return (
              <Chip key={tk.id} onClick={() => onOpen(tk.id)}>
                <ChipDot style={{ background: sc.fg }} />
                <ChipTitle>{tk.title}</ChipTitle>
                {tk.assignee_name && <ChipMeta>{tk.assignee_name}</ChipMeta>}
                {tk.due_date && <ChipMeta>{String(tk.due_date).slice(5, 10)}</ChipMeta>}
              </Chip>
            );
          })}
        </TaskChips>
      )}
    </Card>
  );
}

// ───────── styles ─────────
const Wrap = styled.div`display:flex;flex-direction:column;gap:14px;width:100%;`;
// ⑤ AI 초안 바 — Coral(AI 주 액션 톤)
const aiSpin = keyframes`to { transform: rotate(360deg); }`;
const AiBar = styled.div`
  display:flex; align-items:center; gap:12px; flex-wrap:wrap;
  padding:12px 14px; background:#FFF1F2; border:1px solid #FECDD3; border-radius:12px;
`;
const AiBtn = styled.button`
  display:inline-flex; align-items:center; gap:6px; flex-shrink:0;
  height:36px; padding:0 16px; font-size:0.8125rem; font-weight:700; color:#fff; cursor:pointer;
  background:#F43F5E; border:none; border-radius:8px; transition:background .15s;
  &:hover:not(:disabled){ background:#E11D48; }
  &:disabled{ opacity:.6; cursor:default; }
  &:focus-visible{ outline:3px solid rgba(244,63,94,.3); outline-offset:2px; }
`;
const AiSpinner = styled.span`
  display:inline-block; width:14px; height:14px; border-radius:50%;
  border:2px solid rgba(255,255,255,.5); border-top-color:#fff; animation:${aiSpin} .7s linear infinite;
`;
const AiHint = styled.span`flex:1; min-width:160px; font-size:0.75rem; color:#9F1239; line-height:1.5;`;
const AiMsg = styled.span`flex-basis:100%; font-size:0.75rem; font-weight:600; color:#B45309;`;
const LayerLabel = styled.div<{ $tone: 'blue' | 'green' | 'orange' }>`
  display:inline-flex;align-items:center;gap:6px;font-size:0.75rem;font-weight:700;letter-spacing:.02em;
  margin-top:14px;padding:4px 12px;border-radius:999px;align-self:flex-start;
  color:${(p) => (p.$tone === 'blue' ? '#1E40AF' : p.$tone === 'green' ? '#0F766E' : '#9A3412')};
  background:${(p) => (p.$tone === 'blue' ? '#DBEAFE' : p.$tone === 'green' ? '#CCFBF1' : '#FFEDD5')};
  &::before{content:'';width:7px;height:7px;border-radius:50%;background:currentColor;}
`;
const Field = styled.div``;
const FieldLabel = styled.div`font-size:0.8125rem;font-weight:700;color:#0F172A;margin-bottom:6px;`;
const Hint = styled.span`font-size:0.6875rem;font-weight:500;color:#94A3B8;margin-left:8px;`;
const Textarea = styled.textarea`width:100%;min-height:72px;resize:none;overflow:hidden;border:1px solid #E2E8F0;border-radius:10px;padding:10px 12px;font-size:0.8125rem;line-height:1.6;color:#334155;font-family:inherit;&:focus{outline:none;border-color:#14B8A6;box-shadow:0 0 0 3px rgba(20,184,166,.15);}&::placeholder{color:#94A3B8;}`;
// 빈 칸 안 남기는 2열 — 1개면 풀폭, 2개면 좌우, 좁으면 1열 (Irene: 우측 공간 비우지마)
const AutoGrid = styled.div`display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px;`;
// 파스텔 hero 카드 — 프레이밍(파랑)/전략(teal) 톤. 두껍고 큰 글자(핵심메시지 스타일). (Irene)
const HeroCard = styled.div<{ $tone: 'blue' | 'teal' }>`
  border-radius:14px;padding:18px 20px;display:flex;flex-direction:column;gap:9px;
  background:${p => p.$tone === 'blue' ? 'linear-gradient(135deg,#EFF6FF,#fff)' : 'linear-gradient(135deg,#F0FDFA,#fff)'};
  border:1px solid ${p => p.$tone === 'blue' ? '#BFDBFE' : '#99F6E4'};
`;
const HeroLabel = styled.div<{ $tone: 'blue' | 'teal' }>`
  display:inline-flex;align-items:center;gap:6px;font-size:0.75rem;font-weight:700;letter-spacing:0.03em;
  color:${p => p.$tone === 'blue' ? '#1D4ED8' : '#0F766E'};
`;
const HeroText = styled.div`font-size:1.125rem;font-weight:700;line-height:1.5;color:#0F172A;white-space:pre-wrap;word-break:break-word;`;
// 섹션 제목 옆 수정 아이콘 — 상세정보(편집 가능한 곳)로 이동. 통일 형태(Irene)
const EditIconBtn = styled.button`
  margin-left:6px;width:22px;height:22px;padding:0;border:none;background:transparent;color:#94A3B8;cursor:pointer;
  display:inline-flex;align-items:center;justify-content:center;border-radius:6px;vertical-align:middle;
  &:hover{background:#F1F5F9;color:#0F766E;}
`;
const Card = styled.div`background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:16px 18px;`;
const SectionTitle = styled.div`font-size:0.9375rem;font-weight:700;color:#0F172A;letter-spacing:-0.1px;margin-top:6px;margin-bottom:10px;display:flex;align-items:center;`;
// 개요 폴리시드 빈상태 — 내용 없어도 대시보드처럼 안내(Irene).
const EmptyOverview = styled.div`display:flex;flex-direction:column;align-items:center;text-align:center;gap:10px;padding:44px 24px;background:linear-gradient(135deg,#F8FAFC,#fff);border:1px solid #E2E8F0;border-radius:14px;`;
const EmptyIcon = styled.div`display:inline-flex;align-items:center;justify-content:center;width:56px;height:56px;border-radius:16px;background:#F0FDFA;color:#0F766E;`;
const EmptyTitle = styled.div`font-size:1rem;font-weight:700;color:#0F172A;`;
const EmptyDesc = styled.div`font-size:0.875rem;font-weight:500;color:#64748B;line-height:1.6;max-width:440px;`;
const EmptyCta = styled.button`margin-top:4px;height:40px;padding:0 20px;background:#14B8A6;color:#fff;border:none;border-radius:10px;font-size:0.875rem;font-weight:600;cursor:pointer;&:hover{background:#0D9488;}`;
const GroupLabel = styled.div`font-size:0.6875rem;font-weight:600;color:#94A3B8;margin:10px 0 6px;`;
const Empty = styled.div`font-size:0.8125rem;color:#94A3B8;padding:10px 0;`;
const WeekHead = styled.div`display:flex;align-items:center;gap:8px;font-size:0.8125rem;font-weight:700;color:#0F172A;margin-bottom:10px;`;
const WeekCount = styled.span`display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 6px;background:#CCFBF1;color:#0F766E;border-radius:999px;font-size:0.6875rem;font-weight:700;`;
const TaskChips = styled.div`display:flex;flex-direction:column;gap:6px;`;
const Chip = styled.div`display:flex;align-items:center;gap:8px;padding:8px 10px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;cursor:pointer;&:hover{background:#F0FDFA;border-color:#99F6E4;}`;
const ChipDot = styled.span`width:7px;height:7px;border-radius:50%;flex-shrink:0;`;
const ChipTitle = styled.span`flex:1;font-size:0.8125rem;color:#0F172A;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;`;
const ChipMeta = styled.span`font-size:0.6875rem;color:#94A3B8;flex-shrink:0;`;
const DelivList = styled.div`display:flex;flex-direction:column;gap:4px;`;
const DelivRow = styled.div`display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:8px;cursor:pointer;color:#475569;&:hover{background:#F8FAFC;}`;
const DelivTitle = styled.span`flex:1;font-size:0.8125rem;color:#0F172A;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;`;
const DelivTag = styled.span`font-size:0.625rem;font-weight:700;color:#64748B;background:#F1F5F9;border-radius:999px;padding:2px 8px;flex-shrink:0;`;
const People = styled.div`display:flex;flex-wrap:wrap;gap:8px;`;
const Person = styled.div`display:inline-flex;align-items:center;gap:6px;padding:5px 10px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:999px;`;
const PName = styled.span`font-size:0.75rem;font-weight:600;color:#334155;`;
const DeptBadge = styled.span`font-size:0.625rem;font-weight:700;color:#475569;background:#E2E8F0;border-radius:999px;padding:1px 7px;`;
const RiskList = styled.div`display:flex;flex-direction:column;gap:6px;`;
const RiskRow = styled.div`display:flex;align-items:flex-start;gap:8px;font-size:0.8125rem;color:#334155;line-height:1.5;color:#92400E;`;
const Skeleton = styled.div`display:flex;flex-direction:column;gap:14px;`;
const SkelBar = styled.div`height:20px;background:#F1F5F9;border-radius:8px;`;
const SkelBlock = styled.div`height:90px;background:#F1F5F9;border-radius:12px;`;
const ErrorBox = styled.div`display:flex;flex-direction:column;align-items:center;gap:10px;padding:40px;color:#92400E;`;
const Retry = styled.button`height:34px;padding:0 16px;border:1px solid #E2E8F0;background:#fff;border-radius:8px;font-size:0.8125rem;font-weight:600;color:#0F766E;cursor:pointer;&:hover{background:#F0FDFA;}`;
