// 이어지는 업무 «흐름 줄» — 업무 상세 위쪽 (docs/TASK_BATON_DESIGN.md §6-1)
//   ✔ 끝남 · ● 지금 업무 · ○ 아직 · ✕ 취소(흐림) · ! 순서 어긋남. 칸을 누르면 그 업무 상세로.
//   볼 수 없는 업무는 «볼 수 없는 업무»(못 누름). 앞이 여럿이면 같은 자리에 위아래로 쌓는다.
//   폰은 세로로 — 지금 업무 앞뒤 한 칸씩 + «외 N개 더 보기».
//   알림에서 들어오면(?baton_from=) 위에 «○○님이 ‹앞›을 끝냈습니다» 띠 + [결과 보기].
//   연결이 없으면 이 줄은 없다 — 빈 상태 단추는 BatonAddButton(«관련 업무» 옆).
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import styled from 'styled-components';
import ConfirmDialog from '../../Common/ConfirmDialog';
import { useMediaQuery } from '../../../hooks/useMediaQuery';
import { BP } from '../../../theme/breakpoints';
import { useBatonFlow, unlinkTask, signalBatonChanged, type BatonFlow, type BatonNode } from '../../../services/taskBaton';
import BatonLinkPicker from './BatonLinkPicker';
import BatonSlipFix from './BatonSlipFix';
import { getStatusLabel } from '../../../utils/taskLabel';

interface Props { taskId: number }

/** 지금 업무 기준 단계(앞 = 음수, 다음 = 양수). 갈림이 있으면 가장 가까운 단계로 */
function columnsOf(flow: BatonFlow): { depth: number; nodes: BatonNode[] }[] {
  const depth = new Map<string, number>([[flow.current, 0]]);
  const prevOf = new Map<string, string[]>(); const nextOf = new Map<string, string[]>();
  for (const e of flow.edges) {
    nextOf.set(e.from, [...(nextOf.get(e.from) || []), e.to]);
    prevOf.set(e.to, [...(prevOf.get(e.to) || []), e.from]);
  }
  const walk = (start: string, map: Map<string, string[]>, step: number) => {
    let frontier = [start];
    while (frontier.length) {
      const nxt: string[] = [];
      for (const k of frontier) for (const o of map.get(k) || []) {
        if (depth.has(o)) continue;
        depth.set(o, (depth.get(k) || 0) + step); nxt.push(o);
      }
      frontier = nxt;
    }
  };
  walk(flow.current, prevOf, -1);
  walk(flow.current, nextOf, 1);
  // 옆가지(앞의 다른 다음 등)는 사슬에 없으면 붙이지 않는다 — 지금 업무에서 앞·뒤로 이어진 것만
  const byDepth = new Map<number, BatonNode[]>();
  for (const n of flow.nodes) {
    const d = depth.get(n.key);
    if (d === undefined) continue;
    byDepth.set(d, [...(byDepth.get(d) || []), n]);
  }
  return [...byDepth.entries()].sort((a, b) => a[0] - b[0]).map(([d, nodes]) => ({ depth: d, nodes }));
}

const TaskFlowLine: React.FC<Props> = ({ taskId }) => {
  const { t } = useTranslation('qtask');
  const [params, setParams] = useSearchParams();
  const fromId = Number(params.get('baton_from') || 0) || null;
  const { flow } = useBatonFlow(taskId, fromId);
  const isPhone = useMediaQuery(`(max-width: ${BP.phone}px)`);
  const [picker, setPicker] = useState<null | 'prev' | 'next'>(null);
  const [showAll, setShowAll] = useState(false);
  const [unlinkAsk, setUnlinkAsk] = useState<null | { side: 'prev' | 'next'; node: BatonNode }>(null);
  const [unlinkErr, setUnlinkErr] = useState<string | null>(null);

  const cols = useMemo(() => (flow ? columnsOf(flow) : []), [flow]);
  // 넓은 폭 — 지금 업무 칸이 가운데 오게(흐름이 바뀔 때마다). 칸 위치는 화면 좌표 차로 잰다(offsetLeft 는 칸 자신 기준이라 거짓)
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const el = scrollerRef.current; if (!el || el.scrollWidth <= el.clientWidth) return;
    const cur = el.querySelector('[aria-current="step"]') as HTMLElement | null; if (!cur) return;
    const box = el.getBoundingClientRect(); const c = cur.getBoundingClientRect();
    el.scrollLeft += (c.left + c.width / 2) - (box.left + box.width / 2);
  }, [cols, isPhone]);
  if (!flow) return null;
  const hasLinks = flow.edges.length > 0;
  const current = flow.nodes.find((n) => n.key === flow.current);

  const openTask = (id: number) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('task', String(id));
      next.delete('baton_from');
      return next;
    }, { replace: false });
  };

  const banner = flow.from && flow.from.done ? (
    <Banner role="status" data-testid="baton-banner">
      <BannerDot aria-hidden />
      <BannerText>
        {flow.from.assignee_name
          ? t('baton.banner.done', { who: flow.from.assignee_name, title: flow.from.title })
          : t('baton.banner.doneNoWho', { title: flow.from.title })}
      </BannerText>
      <BannerBtn type="button" onClick={() => openTask(flow.from!.id)} data-testid="baton-banner-open">{t('baton.banner.open')}</BannerBtn>
    </Banner>
  ) : null;

  if (!hasLinks) return banner;

  // 앞 N개 중 M개 끝남 — 지금 업무 바로 앞(살아 있는 것만)
  const directPrev = flow.edges.filter((e) => e.to === flow.current).map((e) => flow.nodes.find((n) => n.key === e.from)).filter((n): n is BatonNode => !!n && !n.canceled);
  const prevSummary = directPrev.length > 1 && directPrev.some((n) => !n.done)
    ? t('baton.flow.prevProgress', { total: directPrev.length, done: directPrev.filter((n) => n.done).length }) : null;
  const directSide = (n: BatonNode): 'prev' | 'next' | null => {
    if (flow.edges.some((e) => e.from === n.key && e.to === flow.current)) return 'prev';
    if (flow.edges.some((e) => e.to === n.key && e.from === flow.current)) return 'next';
    return null;
  };

  const renderNode = (n: BatonNode) => {
    const isCur = n.key === flow.current;
    const mark = n.canceled ? '✕' : n.done ? '✔' : isCur ? '●' : '○';
    const near = isCur ? null : directSide(n);
    const side = flow.can_edit && !n.hidden ? near : null;
    // 상태는 글자로(기호만으로 뜻을 전하지 않는다) — 지금 업무는 «지금»
    const status = n.status && !isCur ? getStatusLabel({ status: n.status }, 'observer', '', (k, f) => t(k, f || k) as string) : null;
    const slip = n.baton_state === 'slip';
    const label = n.hidden ? t('baton.flow.hidden') : (n.title || '');
    const body = (
      <>
        <NodeMain>
          <Mark $done={n.done} $cur={isCur} $canceled={n.canceled} aria-hidden>{mark}</Mark>
          {near && <SideTag>{t(`baton.flow.${near}`)}</SideTag>}
          <NodeTitle $canceled={n.canceled}>{label}</NodeTitle>
          {slip && <Slip title={t('baton.chip.slipHint') as string} aria-label={t('baton.chip.slip') as string}>!</Slip>}
        </NodeMain>
        <NodeSub>
          {n.hidden ? '' : [n.assignee?.name, isCur ? t('baton.flow.now') : status].filter(Boolean).join(' · ')}
          {isCur && prevSummary ? <PrevSum>{prevSummary}</PrevSum> : null}
        </NodeSub>
      </>
    );
    return (
      <NodeWrap key={n.key} $cur={isCur} $canceled={n.canceled} data-testid={isCur ? 'baton-node-current' : `baton-node-${n.id ?? 'hidden'}`}>
        {n.hidden || isCur || !n.id
          ? <NodeStatic aria-current={isCur ? 'step' : undefined}>{body}</NodeStatic>
          : <NodeBtn type="button" onClick={() => openTask(n.id!)} title={label}>{body}</NodeBtn>}
        {side && (
          <Unlink type="button" aria-label={t('baton.flow.unlink') as string} title={t('baton.flow.unlink') as string}
            data-testid={`baton-unlink-${n.id}`}
            onClick={(e) => { e.stopPropagation(); setUnlinkErr(null); setUnlinkAsk({ side, node: n }); }}>×</Unlink>
        )}
      </NodeWrap>
    );
  };

  // 폰 — 세로. 지금 업무 앞뒤 한 칸씩만 먼저
  const phoneCols = isPhone && !showAll ? cols.filter((c) => Math.abs(c.depth) <= 1) : cols;
  const hiddenCount = isPhone && !showAll ? cols.filter((c) => Math.abs(c.depth) > 1).reduce((s, c) => s + c.nodes.length, 0) : 0;

  const doUnlink = async () => {
    if (!unlinkAsk || !unlinkAsk.node.id) return;
    try {
      await unlinkTask(taskId, unlinkAsk.side, unlinkAsk.node.id);
      setUnlinkAsk(null);
      signalBatonChanged();
    } catch { setUnlinkErr(t('baton.error.failed')); setUnlinkAsk(null); }
  };
  const prevTitle = unlinkAsk ? (unlinkAsk.side === 'prev' ? unlinkAsk.node.title : current?.title) : '';
  const nextTitle = unlinkAsk ? (unlinkAsk.side === 'prev' ? current?.title : unlinkAsk.node.title) : '';

  return (
    <Wrap data-testid="baton-flow">
      {banner}
      <Box>
        <BoxHead>
          <BoxTitle>{t('baton.flow.title')}</BoxTitle>
          {flow.can_edit && (
            <HeadAdd>
              <AddText type="button" onClick={() => setPicker('prev')} data-testid="baton-add-prev">{t('baton.flow.addPrev')}</AddText>
              <AddText type="button" onClick={() => setPicker('next')} data-testid="baton-add-next">{t('baton.flow.addNext')}</AddText>
            </HeadAdd>
          )}
        </BoxHead>
        {isPhone ? (
          <Vertical>
            {phoneCols.map((c, i) => (
              <React.Fragment key={c.depth}>
                {i > 0 && <DownArrow aria-hidden>↓</DownArrow>}
                <Stack>{c.nodes.map(renderNode)}</Stack>
              </React.Fragment>
            ))}
            {hiddenCount > 0 && <More type="button" onClick={() => setShowAll(true)}>{t('baton.flow.more', { count: hiddenCount })}</More>}
          </Vertical>
        ) : (
          <Scroller ref={scrollerRef}>
            {cols.map((c, i) => (
              <React.Fragment key={c.depth}>
                {i > 0 && <Arrow aria-hidden>→</Arrow>}
                <Stack>{c.nodes.map(renderNode)}</Stack>
              </React.Fragment>
            ))}
          </Scroller>
        )}
        {flow.slip && <BatonSlipFix slip={flow.slip} onOpenTask={openTask} inTask />}
        {flow.truncated && <Note>{t('baton.flow.truncated')}</Note>}
        {unlinkErr && <Err role="alert">{unlinkErr}</Err>}
        {picker && <BatonLinkPicker taskId={taskId} side={picker} onDone={() => setPicker(null)} onCancel={() => setPicker(null)} />}
      </Box>
      <ConfirmDialog
        isOpen={!!unlinkAsk}
        onClose={() => setUnlinkAsk(null)}
        onConfirm={doUnlink}
        title={t('baton.unlink.title')}
        message={t('baton.unlink.message', { prev: prevTitle || '', next: nextTitle || '' })}
        confirmText={t('baton.unlink.confirm') as string}
        variant="warning"
      />
    </Wrap>
  );
};

export default TaskFlowLine;

/** 연결이 없을 때 «관련 업무» 옆 조용한 단추 — 고칠 수 있는 사람만. 연결이 생기면 사라진다(흐름 줄이 대신한다). */
export const BatonAddButton: React.FC<Props> = ({ taskId }) => {
  const { t } = useTranslation('qtask');
  const { flow } = useBatonFlow(taskId, null);
  const [step, setStep] = useState<null | 'choose' | 'prev' | 'next'>(null);
  if (!flow || flow.edges.length > 0 || !flow.can_edit) return null;
  return (
    <AddWrap>
      {step === null && (
        <QuietBtn type="button" onClick={() => setStep('choose')} data-testid="baton-empty-add">{t('baton.empty.add')}</QuietBtn>
      )}
      {step === 'choose' && (
        <Choose>
          <ChooseText>{t('baton.empty.choose')}</ChooseText>
          <ChooseBtn type="button" onClick={() => setStep('prev')} data-testid="baton-empty-prev">{t('baton.empty.asPrev')}</ChooseBtn>
          <ChooseBtn type="button" onClick={() => setStep('next')} data-testid="baton-empty-next">{t('baton.empty.asNext')}</ChooseBtn>
          <ChooseCancel type="button" onClick={() => setStep(null)}>{t('baton.picker.cancel')}</ChooseCancel>
        </Choose>
      )}
      {(step === 'prev' || step === 'next') && (
        <BatonLinkPicker taskId={taskId} side={step} onDone={() => setStep(null)} onCancel={() => setStep(null)} />
      )}
      {step === 'choose' && <ChooseHint>{t('baton.empty.hint')}</ChooseHint>}
    </AddWrap>
  );
};

// ─── Styled ───
const Wrap = styled.div`margin: 10px 0 4px; display: flex; flex-direction: column; gap: 8px;`;
const Banner = styled.div`
  display: flex; align-items: center; gap: 8px; padding: 8px 10px 8px 12px;
  background: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 8px;
`;
const BannerDot = styled.span`width: 8px; height: 8px; border-radius: 50%; background: #16A34A; flex-shrink: 0;`;
const BannerText = styled.span`flex: 1; min-width: 0; font-size: 0.8125rem; color: #166534; line-height: 1.4;`;
const BannerBtn = styled.button`
  flex-shrink: 0; height: 32px; padding: 0 12px; border-radius: 6px; border: 1px solid #BBF7D0; background: #FFFFFF;
  color: #166534; font-size: 0.75rem; font-weight: 600; cursor: pointer; font-family: inherit;
  &:hover { background: #DCFCE7; }
`;
const Box = styled.div`padding: 8px 10px 10px; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px;`;
const BoxHead = styled.div`display: flex; align-items: center; gap: 8px; margin-bottom: 6px;`;
const BoxTitle = styled.div`flex: 1; font-size: 0.75rem; font-weight: 600; color: #64748B;`;
const HeadAdd = styled.div`display: flex; gap: 4px;`;
const AddText = styled.button`
  height: 32px; padding: 0 8px; border: 1px dashed #CBD5E1; border-radius: 6px; background: transparent;
  color: #0F766E; font-size: 0.71875rem; font-weight: 500; cursor: pointer; font-family: inherit;
`;
const Scroller = styled.div`
  display: flex; align-items: flex-start; gap: 4px; overflow-x: auto; padding: 8px 8px 2px 0;
  scrollbar-width: thin;
`;
/* 넓은 폭 — 단계 칸들이 폭을 나눠 가진다(세 칸이면 태블릿 380 패널에도 스크롤 없이 · 더 길면 96px 아래로 줄지 않고 가로 스크롤) */
const Stack = styled.div`display: flex; flex-direction: column; gap: 4px; flex: 1 1 0; min-width: 96px;`;
const Vertical = styled.div`display: flex; flex-direction: column; gap: 2px;`;
const Arrow = styled.span`flex-shrink: 0; align-self: center; color: #94A3B8; font-size: 0.875rem;`;
const DownArrow = styled.span`padding-left: 14px; color: #94A3B8; font-size: 0.8125rem; line-height: 1;`;
const NodeWrap = styled.div<{ $cur: boolean; $canceled: boolean }>`
  position: relative; display: flex; align-items: stretch; min-width: 0;
  border: 1px solid ${(p) => (p.$cur ? '#14B8A6' : '#E2E8F0')}; border-radius: 8px;
  background: ${(p) => (p.$cur ? '#F0FDFA' : '#FFFFFF')};
  opacity: ${(p) => (p.$canceled ? 0.55 : 1)};
  &:hover > button[aria-label] { opacity: 1; }
`;
const nodeInner = `
  display: flex; flex-direction: column; gap: 2px; padding: 6px 8px; min-width: 0; flex: 1;
  text-align: left; font-family: inherit; background: transparent; border: none;
`;
const NodeBtn = styled.button`${nodeInner} cursor: pointer; border-radius: 8px; &:hover { background: #F8FAFC; }`;
const NodeStatic = styled.div`${nodeInner}`;
const NodeMain = styled.span`display: flex; align-items: center; gap: 6px; min-width: 0;`;
const Mark = styled.span<{ $done: boolean; $cur: boolean; $canceled: boolean }>`
  flex-shrink: 0; width: 14px; text-align: center; font-size: 0.75rem; font-weight: 700;
  color: ${(p) => (p.$canceled ? '#94A3B8' : p.$done ? '#16A34A' : p.$cur ? '#0F766E' : '#94A3B8')};
`;
const NodeTitle = styled.span<{ $canceled: boolean }>`
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 0.8125rem; font-weight: 600; color: #0F172A;
  text-decoration: ${(p) => (p.$canceled ? 'line-through' : 'none')};
`;
const SideTag = styled.span`flex-shrink: 0; font-size: 0.6875rem; font-weight: 600; color: #0F766E;`;
const Slip = styled.span`
  flex-shrink: 0; color: #DC2626; font-size: 0.8125rem; font-weight: 800; line-height: 1;
`;
const NodeSub = styled.span`display: flex; flex-direction: column; padding-left: 20px; font-size: 0.6875rem; color: #64748B; min-width: 0; line-height: 1.35; overflow-wrap: anywhere;`;
const PrevSum = styled.span`color: #B45309; font-weight: 600;`;
const Unlink = styled.button`
  /* 누르는 자리는 32px, 보이는 것은 작은 × — 칸 모서리에 걸친다 */
  position: absolute; top: -14px; right: -14px; width: 32px; height: 32px; padding: 0;
  display: inline-flex; align-items: center; justify-content: center;
  border: none; background: transparent; color: #94A3B8; font-size: 0.875rem; line-height: 1;
  cursor: pointer; opacity: 0; transition: opacity 0.15s; font-family: inherit;
  &::before { content: ''; position: absolute; inset: 7px; border-radius: 50%; background: #FFFFFF; border: 1px solid #E2E8F0; z-index: -1; }
  &:hover { color: #DC2626; }
  &:hover::before { background: #FEE2E2; border-color: #FECACA; }
  &:focus-visible { opacity: 1; }
  @media (hover: none) { opacity: 1; }
`;
const More = styled.button`
  align-self: flex-start; margin: 4px 0 0 14px; height: 32px; padding: 0 8px; border: none; background: transparent;
  color: #0F766E; font-size: 0.75rem; font-weight: 500; cursor: pointer; font-family: inherit;
`;
const Note = styled.div`margin-top: 6px; font-size: 0.6875rem; color: #94A3B8;`;
const Err = styled.div`margin-top: 6px; font-size: 0.75rem; color: #DC2626;`;
const AddWrap = styled.div`margin-top: 8px;`;
const QuietBtn = styled.button`
  display: inline-flex; align-items: center; gap: 4px; height: 32px; padding: 0 12px;
  background: transparent; color: #0F766E; border: 1px dashed #CBD5E1; border-radius: 8px;
  font-size: 0.75rem; font-weight: 500; cursor: pointer; font-family: inherit;
  &:hover { background: #F0FDFA; border-color: #14B8A6; border-style: solid; }
`;
const Choose = styled.div`display: flex; flex-wrap: wrap; align-items: center; gap: 6px;`;
const ChooseText = styled.span`font-size: 0.75rem; color: #475569; margin-right: 2px;`;
const ChooseBtn = styled.button`
  height: 32px; padding: 0 12px; border: 1px solid #CBD5E1; border-radius: 6px; background: #FFFFFF;
  color: #0F172A; font-size: 0.75rem; font-weight: 500; cursor: pointer; font-family: inherit;
  &:hover { background: #F0FDFA; border-color: #14B8A6; }
`;
const ChooseCancel = styled.button`
  height: 32px; padding: 0 10px; border: none; background: transparent; color: #64748B;
  font-size: 0.75rem; cursor: pointer; font-family: inherit;
`;
const ChooseHint = styled.div`margin-top: 6px; font-size: 0.6875rem; color: #94A3B8; line-height: 1.4;`;
