// ReportUnitView — 단위 보고서 (내용 중심). 나의 보고서 · 프로젝트 보고서 · 개별 보고서 공용.
//   헤더 한 줄(수치 최소) + 코멘트(narrative AutoSave) + ReportContent(실제 업무 내용) + 확정/되돌리기.
import CuePreviewBox from '../Common/CuePreviewBox';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import AiAssistButton from '../Common/AiAssistButton';
import { useTranslation } from 'react-i18next';
import ActionButton from '../Common/ActionButton';
import AutoSaveField from '../Common/AutoSaveField';
import ReportContent from './report/ReportContent';
import { joinRoom, leaveRoom, onSocket } from '../../services/socket';
import {
  getReportUnit, patchReportUnit, confirmReportUnit, reopenReportUnit, generateReportNarrative, periodStartOf, shiftPeriod,
  type ReportScope, type ReportPeriodType, type ReportUnitData,
} from '../../services/reportUnit';

// 기간이 며칠짜리인가 — **시리즈 길이로 세면 안 된다.**
//   운영 실측(id111·122): 옛 빌더가 미래 날을 null 로 채우지 않고 `break` 로 배열을 잘랐다.
//   그래서 월요일에 확정된 주간보고의 시리즈는 길이가 **1** 이다 — `filled < series.length` 로 재면
//   1 < 1 = false 가 되어, 정작 이 기능이 겨냥한 케이스에서 아무 말도 못 한다.
//   기간(period.start~end)에서 기대 일수를 뽑아야 잘린 배열도 "1/7" 로 읽힌다.
const expectedDays = (p?: { start?: string; end?: string } | null, fallback = 0) => {
  if (!p?.start || !p?.end) return fallback;
  const a = Date.parse(`${p.start}T00:00:00Z`); const b = Date.parse(`${p.end}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return fallback;
  return Math.round((b - a) / 86400000) + 1;
};

interface Props { businessId: number; scope: ReportScope; refId: number; periodType: ReportPeriodType; }

const ReportUnitView: React.FC<Props> = ({ businessId, scope, refId, periodType }) => {
  const { t, i18n } = useTranslation('qtask');
  const [periodStart, setPeriodStart] = useState(() => periodStartOf(periodType));
  useEffect(() => { setPeriodStart(periodStartOf(periodType)); }, [periodType]);
  const [data, setData] = useState<ReportUnitData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [genBusy, setGenBusy] = useState(false);
  const [genErr, setGenErr] = useState<'gen' | 'empty' | null>(null);
  const [narrativeKey, setNarrativeKey] = useState(0);
  // 조기 확정 되물음 — 아래 partial 주석 참조. 기간을 옮기면 되물음 상태는 버린다.
  const [confirmAsk, setConfirmAsk] = useState(false);
  const narrativeRef = useRef('');

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try { const d = await getReportUnit(businessId, { scope, ref_id: refId, period_type: periodType, period_start: periodStart }); setData(d); narrativeRef.current = d.narrative || ''; }
    catch { setData(null); } finally { setLoading(false); }
  }, [businessId, scope, refId, periodType, periodStart]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setConfirmAsk(false); }, [periodStart, periodType]);

  const loadRef = useRef(load); loadRef.current = load;
  useEffect(() => {
    let pend: ReturnType<typeof setTimeout> | null = null;
    const onEvt = (p: { scope?: string; ref_id?: number }) => { if (p && (p.scope !== scope || Number(p.ref_id) !== Number(refId))) return; if (pend) clearTimeout(pend); pend = setTimeout(() => loadRef.current(true), 300); };
    joinRoom(`business:${Number(businessId)}`);
    const offReport = onSocket<{ scope?: string; ref_id?: number }>('report:updated', onEvt);
    return () => { if (pend) clearTimeout(pend); leaveRoom(`business:${Number(businessId)}`); offReport(); };
  }, [businessId, scope, refId]);

  // 저장 응답은 조회보다 좁을 수 있다 — 덧입힌다(통째 대입하면 조회에서만 붙는 값이 사라진다)
  const saveNarrative = useCallback(async () => {
    if (!data) return;
    const saved = await patchReportUnit(businessId, data.id, { narrative: narrativeRef.current });
    setData((prev) => (prev ? { ...prev, ...saved } : saved));
  }, [businessId, data]);
  // #85 — SCR(상황·문제·해결) 초안. 먼저 보여 주고 [적용] 때만 코멘트에 저장한다(2026-12-24).
  const [draft, setDraft] = useState<{ unitId: number; text: string } | null>(null);
  const [applyErr, setApplyErr] = useState(false);
  const [applying, setApplying] = useState(false);
  const unitRef = useRef<number | null>(null);
  unitRef.current = data?.id ?? null;
  useEffect(() => { setDraft(null); setGenErr(null); setApplyErr(false); }, [data?.id]);   // 다른 기간·대상의 초안을 여기에 적용하지 않는다
  const doGenerate = async () => {
    if (!data || genBusy) return;
    const unitId = data.id;
    setGenBusy(true); setGenErr(null); setApplyErr(false);
    try {
      const lang = (i18n.language || '').startsWith('en') ? 'en' : 'ko';
      const out = await generateReportNarrative(businessId, unitId, lang);
      if (unitRef.current !== unitId) return;
      if (out?.narrative) setDraft({ unitId, text: out.narrative }); else setGenErr('gen');
    } catch (e) { if (unitRef.current === unitId) setGenErr((e as Error)?.message === 'report_empty' ? 'empty' : 'gen'); } finally { setGenBusy(false); }
  };
  const applyDraft = async () => {
    if (!data || !draft || draft.unitId !== data.id || applying) return;
    setApplying(true); setApplyErr(false);
    try {
      const saved = await patchReportUnit(businessId, data.id, { narrative: draft.text });
      narrativeRef.current = draft.text;
      setData((prev) => (prev ? { ...prev, ...saved } : saved));
      setNarrativeKey((k) => k + 1);
      setDraft(null);
    } catch { setApplyErr(true); } finally { setApplying(false); }
  };
  const doConfirm = async () => { if (!data || busy) return; setBusy(true); setConfirmAsk(false); try { setData(await confirmReportUnit(businessId, data.id)); } catch { /* */ } finally { setBusy(false); } };
  const doReopen = async () => { if (!data || busy) return; setBusy(true); try { setData(await reopenReportUnit(businessId, data.id)); } catch { /* */ } finally { setBusy(false); } };

  const periodLabel = (() => {
    const p = data?.snapshot?.period; if (!p) return periodStart;
    if (periodType === 'monthly') { const [y, m] = String(p.start).split('-'); return t('weeklyReview.integrated.monthLabelY', { y, m: Number(m), defaultValue: `${y}년 ${Number(m)}월` }); }
    return `${String(p.start).slice(5).replace('-', '/')} ~ ${String(p.end).slice(5).replace('-', '/')}`;
  })();

  if (loading) return <Skel><SkelBar style={{ width: '35%' }} /><SkelBlock /></Skel>;
  if (!data) return <Err>{t('weeklyReview.unit.loadError', { defaultValue: '보고서를 불러오지 못했습니다' })}<Retry onClick={() => load()}>{t('weeklyReview.unit.retry', { defaultValue: '다시 시도' })}</Retry></Err>;

  const snap = data.snapshot || {};
  const kpi = snap.kpi || {};
  const confirmed = data.status === 'confirmed';
  // ★ 확정은 되돌릴 수 있지만 **그 시점 스냅샷을 박제**한다(routes/reports.js:241 — confirm 시 fresh 저장,
  //   이후 GET 재계산 없음). 그래서 기간 초반에 확정하면 하루치 그래프가 그대로 굳는다.
  //   운영 실측: member 주간보고 2건(2026-08-03·08-10)이 **그 주 월요일 아침 10시대에 확정**돼
  //   진척 시리즈가 1점만 남았다 — 2주 연속 같은 패턴이라 우연이 아니다.
  //   사후 데이터를 확정본에 주입하는 건 증언 훼손이라 못 한다(Fable 판정) → **확정 전에 말해준다.**
  const series = snap.progress_series || [];
  const filledDays = series.filter((x) => x.estimated_cumulative != null).length;
  const totalDays = expectedDays(snap.period, series.length);
  const partial = filledDays > 0 && filledDays < totalDays;
  //   수요일 전(=2일치 이하)에만 한 번 되묻는다. 금요일 확정까지 붙잡으면 잔소리가 된다.
  const askBeforeConfirm = partial && filledDays <= 2;
  const name = (snap.subject?.name as string) || '';

  return (
    <Wrap>
      <Nav>
        <NavBtn type="button" aria-label={t('weeklyReview.unit.prev', { defaultValue: '이전' }) as string} onClick={() => setPeriodStart((s) => shiftPeriod(periodType, s, -1))}>‹</NavBtn>
        <PLabel>{periodLabel}</PLabel>
        <NavBtn type="button" aria-label={t('weeklyReview.unit.next', { defaultValue: '다음' }) as string} onClick={() => setPeriodStart((s) => shiftPeriod(periodType, s, 1))}>›</NavBtn>
        <Spacer />
        <StatusChip $on={confirmed}>{confirmed ? (data.finalized_by === 'auto' ? t('weeklyReview.integrated.autoConfirmed', { defaultValue: '자동 확정' }) : t('weeklyReview.unit.confirmed', { defaultValue: '확정됨' })) : t('weeklyReview.unit.draft', { defaultValue: '작성 중' })}</StatusChip>
        {data.can_edit && (confirmed
          ? <ActionButton tone="secondary" size="sm" loading={busy} onClick={doReopen}>{t('weeklyReview.unit.reopen', { defaultValue: '되돌리기' })}</ActionButton>
          : (confirmAsk
            ? <>
                <AskText role="status">{t('weeklyReview.unit.confirmPartial', { n: filledDays, total: totalDays, defaultValue: `이번 기간은 아직 ${filledDays}/${totalDays}일치입니다. 지금 확정하면 그 상태로 박제됩니다.` })}</AskText>
                <ActionButton tone="secondary" size="sm" onClick={() => setConfirmAsk(false)}>{t('common:cancel', { defaultValue: '취소' })}</ActionButton>
                <ActionButton tone="primary" size="sm" loading={busy} onClick={doConfirm}>{t('weeklyReview.unit.confirmAnyway', { n: filledDays, defaultValue: `${filledDays}일치로 확정` })}</ActionButton>
              </>
            : <ActionButton tone="primary" size="sm" loading={busy} onClick={() => { if (askBeforeConfirm) setConfirmAsk(true); else doConfirm(); }}>{t('weeklyReview.unit.confirm', { defaultValue: '확정하기' })}</ActionButton>))}
      </Nav>

      <Head>
        <HName>{name}{snap.subject?.department && <DeptTag>{snap.subject.department}</DeptTag>}</HName>
        <OneLine>
          {scope === 'project' && <span>{t('weeklyReview.unit.kpi.progress', { defaultValue: '진행' })} {kpi.progress_percent ?? 0}%</span>}
          <span>{t('weeklyReview.content.done', { defaultValue: '완료' })} {kpi.completed_in_period ?? kpi.completed_tasks ?? 0}</span>
          <span>{t('weeklyReview.content.inProgress', { defaultValue: '진행' })} {kpi.in_progress_count ?? 0}</span>
          <span>{t('weeklyReview.integrated.overdue', { defaultValue: '지연' })} {kpi.overdue_count ?? 0}</span>
          {scope === 'project' && <span>{t('weeklyReview.content.issues', { defaultValue: '이슈' })} {kpi.open_issues ?? 0}</span>}
        </OneLine>
      </Head>

      {/* 코멘트 */}
      <Section>
        <SecTitle>
          {scope === 'project' ? t('weeklyReview.unit.pmComment', { defaultValue: 'PM 업무보고' }) : t('weeklyReview.unit.myComment', { defaultValue: '내 코멘트' })}
          {confirmed && <Lock>{t('weeklyReview.unit.locked', { defaultValue: '확정됨 — 되돌려야 수정' })}</Lock>}
          {data.can_edit && !confirmed && (
            <GenSlot><AiAssistButton onClick={doGenerate} loading={genBusy} testId="report-cue-summary" cueAction="report_summary"
              title={t('weeklyReview.unit.genScrTitle', { defaultValue: '보고 데이터로 상황·문제·해결(SCR) 구조 요약을 자동 작성합니다' }) as string}
              label={(genBusy ? t('weeklyReview.unit.genScrLoading', { defaultValue: 'Cue 가 쓰는 중…' }) : t('weeklyReview.unit.genScr', { defaultValue: 'Cue 요약' })) as string} /></GenSlot>
          )}
        </SecTitle>
        {genErr === 'gen' && <GenErr role="alert">{t('weeklyReview.unit.genScrErr', { defaultValue: 'Cue 요약을 만들지 못했습니다. 잠시 후 다시 시도해주세요.' })}</GenErr>}
        {genErr === 'empty' && <Muted role="status" data-testid="report-cue-empty">{t('weeklyReview.unit.genScrEmpty')}</Muted>}
        {draft && data.can_edit && !confirmed && (
          <CuePreviewBox before={narrativeRef.current} after={draft.text} busy={applying} error={applyErr ? t('weeklyReview.unit.applyErr') as string : null}
            onApply={applyDraft} onDiscard={() => setDraft(null)} testId="report-cue-preview" />
        )}
        {data.can_edit && !confirmed ? (
          <AutoSaveField onSave={saveNarrative} type="input">
            <Area key={narrativeKey} defaultValue={data.narrative} placeholder={t('weeklyReview.unit.narrativePh', { defaultValue: '이번 기간 진행·판단·주요 메모를 적어주세요 (자동 저장)' }) as string} onChange={(e) => { narrativeRef.current = e.target.value; }} />
          </AutoSaveField>
        ) : (data.narrative ? <Read>{data.narrative}</Read> : <Muted>{t('weeklyReview.unit.noNarrative', { defaultValue: '작성된 코멘트가 없습니다' })}</Muted>)}
      </Section>

      {/* 실제 업무 내용 */}
      <ReportContent snap={snap} confirmedAt={confirmed ? data.confirmed_at : null} canReopen={confirmed && data.can_edit} />
    </Wrap>
  );
};

export default ReportUnitView;

const Wrap = styled.div`display:flex;flex-direction:column;gap:14px;max-width:1100px;`;
const Nav = styled.div`display:flex;align-items:center;gap:10px;flex-wrap:wrap;`;
const NavBtn = styled.button`width:28px;height:28px;border:1px solid #E2E8F0;background:#fff;border-radius:6px;font-size:1rem;color:#475569;cursor:pointer;&:hover{background:#F0FDFA;border-color:#99F6E4;color:#0F766E;}`;
const PLabel = styled.span`font-size:0.8125rem;font-weight:700;color:#0F172A;min-width:120px;text-align:center;`;
const Spacer = styled.div`flex:1;`;
const StatusChip = styled.span<{ $on: boolean }>`font-size:0.75rem;font-weight:700;padding:3px 10px;border-radius:999px;background:${(p) => (p.$on ? '#14B8A6' : '#E2E8F0')};color:${(p) => (p.$on ? '#fff' : '#475569')};`;
const AskText = styled.span`
  font-size: 0.75rem; color: #B45309; line-height: 1.35; margin-right: 2px;
`;
const Head = styled.div`display:flex;flex-direction:column;gap:4px;padding-bottom:10px;border-bottom:1px solid #F1F5F9;`;
const HName = styled.h2`font-size:1.125rem;font-weight:700;color:#0F172A;margin:0;display:flex;align-items:center;gap:8px;`;
const DeptTag = styled.span`font-size:0.6875rem;font-weight:700;color:#475569;background:#E2E8F0;border-radius:999px;padding:2px 9px;`;
const OneLine = styled.div`display:flex;gap:14px;flex-wrap:wrap;font-size:0.75rem;color:#64748B;font-weight:600;`;
const Section = styled.div`background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:14px 16px;`;
const SecTitle = styled.div`font-size:0.8125rem;font-weight:700;color:#0F172A;margin-bottom:8px;display:flex;align-items:center;gap:8px;`;
const Lock = styled.span`font-size:0.625rem;font-weight:600;color:#A16207;background:#FEF9C3;border-radius:999px;padding:2px 8px;`;
const GenSlot = styled.span`margin-left:auto;`;
const GenErr = styled.div`font-size:0.75rem;color:#EF4444;margin-bottom:8px;`;
const Area = styled.textarea`width:100%;min-height:80px;resize:vertical;border:1px solid #E2E8F0;border-radius:10px;padding:10px 12px;font-size:0.8125rem;line-height:1.6;color:#334155;font-family:inherit;&:focus{outline:none;border-color:#14B8A6;box-shadow:0 0 0 3px rgba(20,184,166,.15);}&::placeholder{color:#94A3B8;}`;
const Read = styled.div`font-size:0.8125rem;line-height:1.6;color:#334155;white-space:pre-wrap;`;
const Muted = styled.div`font-size:0.8125rem;color:#94A3B8;`;
const Skel = styled.div`display:flex;flex-direction:column;gap:14px;`;
const SkelBar = styled.div`height:20px;background:#F1F5F9;border-radius:8px;`;
const SkelBlock = styled.div`height:120px;background:#F1F5F9;border-radius:12px;`;
const Err = styled.div`display:flex;flex-direction:column;align-items:center;gap:10px;padding:40px;color:#92400E;font-size:0.875rem;`;
const Retry = styled.button`height:34px;padding:0 16px;border:1px solid #E2E8F0;background:#fff;border-radius:8px;font-size:0.8125rem;font-weight:600;color:#0F766E;cursor:pointer;&:hover{background:#F0FDFA;}`;
