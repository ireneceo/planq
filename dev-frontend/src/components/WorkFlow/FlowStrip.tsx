// 고객 업무 흐름 줄 — «지금 여기 · 다음 할 일» (docs/CUSTOMER_FLOW_CONNECT_DESIGN.md · Fable DESIGN-FIX 9건)
//
// Irene 2026-12-07: *"UI/UX에서 바로 제대로 인지할 수 있게 해줘 … 고객이 바로 바로 프로젝트에서 Q sales에서 연결하면서 일 가능하게."*
//
// 한 부품을 두 자리가 같이 쓴다(베끼면 갈라진다 — .claude/rules/ui-components.md):
//   variant="inline" — 프로젝트 상세 PageShell 머리줄 안(제목 옆). 탭 본문 높이 계산을 건드리지 않는다(Fable 6).
//   variant="block"  — Q sale 고객 상세·우측 패널 본문 첫 블록(같이 스크롤, 밴드 아님 — Fable 5).
// 판정은 서버(services/workFlowStatus.js) 하나 — 여기서는 받은 칸·다음 행동을 그리기만 한다.
//   ★ 점은 이동 단추가 아니다. 왼쪽 «지금 칸» 을 누르면 5칸 풀이가 열린다(Fable 8).
//   ★ 좁은 폭(폰·좁은 패널)은 [지금 칸 · n/5] + [다음] 둘만. 돈·고객·성사 제안은 풀이 안(Fable 7).
//   ★ «성사로 바꾸기» 는 «다음» 자리를 쓰지 않는다 — 보조 칩, 한 번 누름 + «되돌리기»(Fable 4).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styled, { css } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { uiPublicPath } from '../../utils/uiPublicPath';
import { useNavigate } from 'react-router-dom';
import { usePopoverAnchor } from '../Common/popoverAnchor';
import { Panel as PopPanel } from '../Common/ChipPopover';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { onSocket } from '../../services/socket';
import { setSaleStage, type SaleStage } from '../../services/sale';
import type { FlowData, FlowStage } from '../../services/workFlow';

// 흐름에 영향을 주는 신호 — 새 사건 없이 이미 있는 것만 듣는다(.claude/rules/realtime.md 16)
const FLOW_EVENTS = ['task:new', 'task:updated', 'task:deleted', 'invoice:new', 'invoice:updated', 'invoice:deleted',
  'client:updated', 'project:updated', 'post:new', 'post:updated', 'signature:updated'];

/** 흐름 읽기 + 실시간 다시 읽기(250ms 합치기) + 탭 복귀·재연결 안전망 */
export function useFlow(loader: (() => Promise<FlowData>) | null, deps: unknown[]) {
  const [data, setData] = useState<FlowData | null>(null);
  const [error, setError] = useState(false);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const reload = useCallback(async () => {
    const fn = loaderRef.current;
    if (!fn) return;
    try { setData(await fn()); setError(false); } catch { setError(true); }
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setData(null); void reload(); }, deps);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const kick = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => { void reload(); }, 250); };
    const offs = FLOW_EVENTS.map((ev) => onSocket(ev, kick));
    window.addEventListener('socket:reconnected', kick);
    window.addEventListener('inbox:refresh', kick);
    return () => {
      if (timer) clearTimeout(timer);
      offs.forEach((off) => off());
      window.removeEventListener('socket:reconnected', kick);
      window.removeEventListener('inbox:refresh', kick);
    };
  }, [reload]);
  useVisibilityRefresh(reload);
  return { data, error, reload };
}

type Props = {
  data: FlowData | null;
  variant: 'inline' | 'block';
  businessId?: number;
  /** 프로젝트 화면이 직접 여는 것(닫기 창) */
  onIntent?: (intent: 'close_project') => void;
  /** 성사 바꾸기·되돌리기 뒤 다시 읽기 */
  onChanged?: () => void;
  /** 좁은 자리(우측 패널) — 폭과 무관하게 좁은 모양 */
  narrow?: boolean;
};

function stageLink(stage: FlowStage, d: FlowData): string | null {
  const pid = d.project?.id ?? d.focus_project_id;
  const cid = d.clients?.find((c) => c.link)?.id ?? d.client_id;
  switch (stage) {
    case 'inquiry': return cid ? `/sale/${cid}` : '/sale';
    case 'contract': return pid ? `/projects/p/${pid}?tab=transactions` : null;
    case 'work':
    case 'review': return pid ? `/projects/p/${pid}?tab=tasks` : null;
    case 'settle': return pid ? `/bills?tab=invoices&project=${pid}` : '/bills';
    default: return null;
  }
}

export default function FlowStrip({ data, variant, businessId, onIntent, onChanged, narrow }: Props) {
  const { t } = useTranslation('common');
  const { t: ts } = useTranslation('qsale');
  const navigate = useNavigate();
  const isPhone = useMediaQuery('(max-width: 640px)');
  const compact = narrow || isPhone;
  const pop = usePopoverAnchor({ align: 'start' });
  const [wonState, setWonState] = useState<{ cid: number; from: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (!data || !data.stage) {
    // 고객 쪽 — 여러 프로젝트면 칸 하나로 뭉개지 않고 프로젝트마다(Fable 3·설계 §3.2)
    if (data && variant === 'block' && (data.projects?.length || 0) > 0) return <MultiProjects data={data} />;
    return null;
  }
  const stages = data.stages;
  const idx = Math.max(0, stages.indexOf(data.stage));
  const next = data.next;
  const nextLabel = next
    ? (next.kind.startsWith('deal.') ? t(`flow.nx.deal.${next.kind.slice(5)}`) : t(`flow.nx.${next.kind}`, { count: next.count || 0 }))
    : t('flow.nx.none');
  const nextReason = next && !next.allowed
    ? (['deal.send_invoice', 'deal.mark_paid', 'deal.mark_tax_invoice', 'all_done'].includes(next.kind) ? t('flow.nx.ownerOnly') : t('flow.nx.noPerm'))
    : '';
  const goNext = () => {
    if (!next || !next.allowed) return;
    if (next.intent === 'close_project') { onIntent?.('close_project'); return; }
    if (next.link) navigate(next.link);
  };
  const markWon = async () => {
    const s = data.suggest_won;
    if (!s || !businessId || busy) return;
    setBusy(true);
    try { await setSaleStage(businessId, s.client_id, { to: 'won' }); setWonState({ cid: s.client_id, from: s.from }); onChanged?.(); } catch { /* 칩이 그대로 남는다 — 다시 누를 수 있다 */ }
    setBusy(false);
  };
  const undoWon = async () => {
    if (!wonState || !businessId || busy) return;
    setBusy(true);
    try { await setSaleStage(businessId, wonState.cid, { to: wonState.from as SaleStage }); setWonState(null); onChanged?.(); } catch { /* 그대로 */ }
    setBusy(false);
  };

  const wonChip = wonState ? (
    <WonDone data-testid="flow-won-done">
      {t('flow.won.done')} · <LinkBtn type="button" onClick={undoWon} disabled={busy} data-testid="flow-won-undo">{t('flow.won.undo')}</LinkBtn>
    </WonDone>
  ) : data.suggest_won ? (
    <WonChip type="button" onClick={markWon} disabled={busy} title={t('flow.won.hint') as string} data-testid="flow-won-suggest">
      {t('flow.won.suggest', { from: ts(`stage.${data.suggest_won.from}`) })}
    </WonChip>
  ) : null;

  const nextBtn = next ? (
    <NextBtn type="button" onClick={goNext} disabled={!next.allowed} $compact={compact}
      title={(nextReason || nextLabel) as string} data-testid="flow-next" data-kind={next.kind}>
      {!compact && <NextPrefix>{t('flow.next')}</NextPrefix>}
      <NextText>{nextLabel}</NextText>
      {next.allowed && next.kind !== 'all_done' && <span aria-hidden>→</span>}
    </NextBtn>
  ) : null;

  const explainer = pop.open && pop.pos && createPortal(
    <PopPanel ref={pop.panelRef} role="dialog" aria-label={t('flow.label') as string} style={{ ...pop.style, width: 320 }} data-testid="flow-explainer">
      <ExTitle>{t('flow.label')}</ExTitle>
      {data.project?.kind === 'internal' && <ExNote>{t('flow.internal')}</ExNote>}
      <ExList>
        {stages.map((s, i) => {
          const here = s === data.stage;
          const link = stageLink(s, data);
          return (
            <ExItem key={s} $here={here} data-testid={`flow-ex-${s}`}>
              <ExNum $here={here} $done={i < idx}>{i + 1}</ExNum>
              <ExBody>
                <ExName>{t(`flow.stage.${s}`)}{here && <HereTag>{t('flow.nowHere')}</HereTag>}</ExName>
                <ExDesc>{t(`flow.desc.${s}`)}</ExDesc>
                {link && <LinkBtn type="button" onClick={() => { pop.close(); navigate(link); }}>{t(`flow.open.${s}`)}</LinkBtn>}
              </ExBody>
            </ExItem>
          );
        })}
      </ExList>
      {(data.clients?.length || 0) > 0 && (
        <ExRow><ExKey>{t('flow.clients')}</ExKey>
          <ExVal>{data.clients!.map((c, i) => (
            <React.Fragment key={c.id}>{i > 0 && ', '}
              {c.link ? <LinkBtn type="button" onClick={() => { pop.close(); navigate(c.link!); }}>{c.name}</LinkBtn> : <span>{c.name}</span>}
            </React.Fragment>
          ))}</ExVal>
        </ExRow>
      )}
      {data.money && (
        <ExRow><ExKey>{t('flow.money.title')}</ExKey>
          <ExVal>{data.money.invoices > 0 || data.money.drafts > 0 ? t('flow.money.summary', data.money) : t('flow.money.none')}</ExVal>
        </ExRow>
      )}
      {data.aside && (
        <ExRow><ExKey>{t('flow.aside')}</ExKey>
          <ExVal><LinkBtn type="button" onClick={() => { pop.close(); navigate(data.aside!.link); }}>{t(`flow.nx.deal.${data.aside.kind.slice(5)}`)}</LinkBtn></ExVal>
        </ExRow>
      )}
      {(data.unlinked_contacts || 0) > 0 && <ExNote>{t('flow.unlinked', { count: data.unlinked_contacts })}</ExNote>}
      {compact && wonChip && <ExRow>{wonChip}</ExRow>}
      <LinkBtn type="button" onClick={() => { pop.close(); navigate(uiPublicPath('/guide/a/customer-work-flow')); }} data-testid="flow-wiki">{t('flow.wiki')}</LinkBtn>
    </PopPanel>,
    document.body,
  );

  const stageBtn = (
    <div ref={pop.wrapRef} style={{ display: 'inline-flex', minWidth: 0 }}>
      <StageBtn type="button" onClick={pop.toggle} aria-haspopup="dialog" aria-expanded={pop.open}
        aria-label={`${t('flow.label')}: ${t(`flow.stage.${data.stage}`)} ${idx + 1}/${stages.length}`}
        data-testid="flow-stage" data-stage={data.stage} $block={variant === 'block'}>
        <Dots aria-hidden>
          {stages.map((s, i) => <Dot key={s} $state={i < idx ? 'done' : i === idx ? 'here' : 'todo'} />)}
        </Dots>
        <StageName>{t(`flow.stage.${data.stage}`)}</StageName>
        <StepOf>{t('flow.stepOf', { n: idx + 1, total: stages.length })}</StepOf>
      </StageBtn>
    </div>
  );

  if (variant === 'inline') {
    return (
      <Inline data-testid="flow-strip" data-variant="inline">
        {stageBtn}
        {nextBtn}
        {!compact && wonChip}
        {explainer}
      </Inline>
    );
  }
  return (
    <Block data-testid="flow-strip" data-variant="block">
      <BlockHead>
        <BlockTitle>{t('flow.label')}</BlockTitle>
        {(data.projects?.length || 0) > 0 && data.focus_project_id && (
          <LinkBtn type="button" onClick={() => navigate(`/projects/p/${data.focus_project_id}`)} data-testid="flow-project-link">
            {data.projects!.find((p) => p.id === data.focus_project_id)?.name}
          </LinkBtn>
        )}
      </BlockHead>
      <BlockRow>
        {stageBtn}
        {nextBtn}
        {!compact && wonChip}
      </BlockRow>
      {(data.hidden_count || 0) > 0 && <Muted>{t('flow.hiddenN', { count: data.hidden_count })}</Muted>}
      {explainer}
    </Block>
  );
}

/** 고객 한 명에게 진행 프로젝트가 여럿 — 프로젝트마다 지금 칸(최대 3) + 다른 n개 */
function MultiProjects({ data }: { data: FlowData }) {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  return (
    <Block data-testid="flow-strip" data-variant="block-multi">
      <BlockHead><BlockTitle>{t('flow.label')}</BlockTitle></BlockHead>
      {(data.projects || []).map((p) => {
        const st = p.stages || [];
        const i = p.stage ? st.indexOf(p.stage) : -1;
        return (
          <ProjRow key={p.id} type="button" onClick={() => navigate(`/projects/p/${p.id}`)} data-testid="flow-project-row">
            <ProjName>{p.name}</ProjName>
            {p.stage && (
              <>
                <Dots aria-hidden>{st.map((s, k) => <Dot key={s} $state={k < i ? 'done' : k === i ? 'here' : 'todo'} />)}</Dots>
                <StageName>{t(`flow.stage.${p.stage}`)}</StageName>
              </>
            )}
          </ProjRow>
        );
      })}
      {(data.more_count || 0) > 0 && <Muted>{t('flow.moreN', { count: data.more_count })}</Muted>}
      {(data.hidden_count || 0) > 0 && <Muted>{t('flow.hiddenN', { count: data.hidden_count })}</Muted>}
    </Block>
  );
}

// ── 모양 ──
const Inline = styled.div`
  display:inline-flex;align-items:center;gap:6px;min-width:0;flex-shrink:1;
`;
const Block = styled.section`
  background:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;padding:12px 14px;margin-bottom:12px;
  display:flex;flex-direction:column;gap:8px;
`;
const BlockHead = styled.div`display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;`;
const BlockTitle = styled.h3`margin:0;font-size:0.75rem;font-weight:700;color:#64748B;letter-spacing:0.2px;`;
const BlockRow = styled.div`display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;`;
const StageBtn = styled.button<{ $block?: boolean }>`
  display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 10px;min-width:0;
  border-radius:999px;border:1px solid #E2E8F0;background:#F8FAFC;cursor:pointer;
  font-size:0.75rem;font-weight:600;color:#334155;white-space:nowrap;
  &:hover{border-color:#5EEAD4;background:#F0FDFA;}
  &:focus-visible{outline:2px solid #14B8A6;outline-offset:2px;}
  ${(p) => p.$block && css`height:32px;`}
  @media (max-width:640px){height:36px;padding:0 9px;}
`;
const Dots = styled.span`display:inline-flex;gap:3px;flex-shrink:0;`;
const Dot = styled.span<{ $state: 'done' | 'here' | 'todo' }>`
  width:${(p) => (p.$state === 'here' ? 14 : 6)}px;height:6px;border-radius:3px;
  background:${(p) => (p.$state === 'here' ? '#14B8A6' : p.$state === 'done' ? '#99F6E4' : '#E2E8F0')};
`;
const StageName = styled.span`color:#0F766E;font-weight:700;`;
const StepOf = styled.span`color:#94A3B8;font-weight:500;`;
const NextBtn = styled.button<{ $compact?: boolean }>`
  display:inline-flex;align-items:center;gap:5px;height:32px;padding:0 10px;min-width:0;max-width:240px;
  border-radius:8px;border:1px solid #14B8A6;background:#14B8A6;color:#FFFFFF;cursor:pointer;
  font-size:0.75rem;font-weight:700;white-space:nowrap;
  &:hover:not(:disabled){background:#0D9488;border-color:#0D9488;}
  &:focus-visible{outline:2px solid #0D9488;outline-offset:2px;}
  &:disabled{cursor:default;background:#F1F5F9;border-color:#E2E8F0;color:#64748B;}
  @media (max-width:640px){height:36px;max-width:46vw;}
`;
const NextPrefix = styled.span`opacity:0.8;font-weight:600;`;
const NextText = styled.span`min-width:0;overflow:hidden;text-overflow:ellipsis;`;
const WonChip = styled.button`
  display:inline-flex;align-items:center;height:32px;padding:0 10px;border-radius:999px;cursor:pointer;
  border:1px dashed #5EEAD4;background:#FFFFFF;color:#0F766E;font-size:0.75rem;font-weight:600;white-space:nowrap;
  &:hover:not(:disabled){background:#F0FDFA;}
  &:focus-visible{outline:2px solid #14B8A6;outline-offset:2px;}
`;
const WonDone = styled.span`font-size:0.75rem;color:#0F766E;white-space:nowrap;`;
const LinkBtn = styled.button`
  background:none;border:none;padding:0;cursor:pointer;color:#0D9488;font-size:0.75rem;font-weight:600;text-align:left;
  &:hover:not(:disabled){text-decoration:underline;}
  &:focus-visible{outline:2px solid #14B8A6;outline-offset:2px;}
  min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
`;
const Muted = styled.div`font-size:0.75rem;color:#94A3B8;`;
const ProjRow = styled.button`
  display:flex;align-items:center;gap:8px;width:100%;min-height:36px;padding:4px 6px;border:none;background:none;
  border-radius:8px;cursor:pointer;text-align:left;font-size:0.8125rem;
  &:hover{background:#F8FAFC;}
  &:focus-visible{outline:2px solid #14B8A6;outline-offset:2px;}
`;
const ProjName = styled.span`flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#0F172A;font-weight:600;`;
const ExTitle = styled.div`font-size:0.8125rem;font-weight:700;color:#0F172A;`;
const ExNote = styled.div`font-size:0.75rem;color:#64748B;`;
const ExList = styled.ol`list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px;`;
const ExItem = styled.li<{ $here: boolean }>`
  display:flex;gap:8px;padding:6px;border-radius:8px;background:${(p) => (p.$here ? '#F0FDFA' : 'transparent')};
`;
const ExNum = styled.span<{ $here: boolean; $done: boolean }>`
  flex-shrink:0;width:20px;aspect-ratio:1;border-radius:6px;display:inline-flex;align-items:center;justify-content:center;
  font-size:0.6875rem;font-weight:700;
  background:${(p) => (p.$here ? '#14B8A6' : p.$done ? '#CCFBF1' : '#F1F5F9')};
  color:${(p) => (p.$here ? '#FFFFFF' : p.$done ? '#0F766E' : '#94A3B8')};
`;
const ExBody = styled.div`display:flex;flex-direction:column;gap:2px;min-width:0;`;
const ExName = styled.div`font-size:0.8125rem;font-weight:700;color:#0F172A;display:flex;align-items:center;gap:6px;`;
const HereTag = styled.span`font-size:0.6875rem;font-weight:700;color:#0F766E;background:#CCFBF1;border-radius:999px;padding:1px 6px;`;
const ExDesc = styled.div`font-size:0.75rem;color:#64748B;`;
const ExRow = styled.div`display:flex;gap:8px;align-items:baseline;font-size:0.75rem;min-width:0;border-top:1px solid #F1F5F9;padding-top:6px;`;
const ExKey = styled.span`flex-shrink:0;color:#94A3B8;font-weight:600;`;
const ExVal = styled.span`color:#334155;min-width:0;`;
