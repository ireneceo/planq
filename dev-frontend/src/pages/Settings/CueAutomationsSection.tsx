// 설정 › Cue «Cue 가 알아서 하는 일» — 자동으로 도는 것 한 표 (docs/CUE_UNIFY_DESIGN.md 5-5 · 2026-12-25)
//   줄마다 이름 · 무엇을 언제 · 횟수(서버 가중치) · 지금 상태 · 바꾸는 곳. AI 가 아닌 자동(접수 확인 회신·주간 보고 확정·청구서 초안)은 넣지 않는다.
//   이 칸만 멤버에게도 연다. 새 권한 없음 — 바꾸기는 서버 can_manage(대표)와 방별 원래 권한만 따른다.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { mailAccountsLink } from '../../config/navMenus';
import AutoSaveField from '../../components/Common/AutoSaveField';
import { Switch, SwitchKnob } from '../../components/Common/switchShell';
import { useCueCostText, type CueUnit } from '../../hooks/useCueCost';
import { getCueAutomations, setAutoEstimate, type CueAutomations, type CueRoomKind } from '../../services/cueAutomations';
import CueAutoRooms from './CueAutoRooms';

interface Props {
  businessId: number;
  /** 위 «Cue 설정» 칸에서 방식·일시정지를 바꾸면 값이 달라진다 — 표를 다시 읽는다 */
  replyKey?: string;
}

export default function CueAutomationsSection({ businessId, replyKey }: Props) {
  const { t } = useTranslation('settings');
  const navigate = useNavigate();
  const { user } = useAuth();
  const { search, key } = useLocation();
  const [data, setData] = useState<CueAutomations | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<CueRoomKind | null>(null);
  const wrapRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let dead = false;
    getCueAutomations(businessId).then((d) => { if (!dead) { setData(d); setFailed(false); } }).catch(() => { if (!dead) setFailed(true); });
    return () => { dead = true; };
  }, [businessId, replyKey]);
  const loaded = !!data;
  useEffect(() => { if (loaded && new URLSearchParams(search).get('view') === 'auto') wrapRef.current?.scrollIntoView({ block: 'start' }); }, [loaded, search, key]);   // key — 같은 주소로 다시 눌러도 다시 데려간다

  const [est, setEst] = useState(true);
  const estRef = useRef(true);
  useEffect(() => { if (data) { setEst(data.estimate.on); estRef.current = data.estimate.on; } }, [data?.estimate.on]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveEst = async () => {
    const next = estRef.current;
    try {
      const r = await setAutoEstimate(businessId, next);
      setData((d) => (d ? { ...d, estimate: { on: r.auto_estimate } } : d));
    } catch (e) { estRef.current = !next; setEst(!next); throw e; }
  };

  const bump = (kind: CueRoomKind) => (delta: number) => setData((d) => (d ? { ...d, [kind]: { ...d[kind], rooms_on: Math.max(0, d[kind].rooms_on + delta) } } : d));
  const rooms = (kind: CueRoomKind) => {
    const n = data![kind].rooms_on;
    return (
      <StateLine>
        <State>{t('cueAuto.roomsOn', { count: n })}</State>
        {(n > 0 || open === kind) && (
          <LinkBtn type="button" aria-expanded={open === kind} data-testid={`cue-auto-view-${kind}`} onClick={() => setOpen(open === kind ? null : kind)}>
            {open === kind ? t('cueAuto.hide') : t('cueAuto.view')}
          </LinkBtn>
        )}
      </StateLine>
    );
  };
  const detail = (kind: CueRoomKind) => (open === kind ? <CueAutoRooms businessId={businessId} kind={kind} onCount={bump(kind)} /> : null);

  return (
    <section ref={wrapRef} data-testid="cue-automations" style={{ scrollMarginTop: 16 }}>
      <Title>{t('cueAuto.title')}</Title>
      <Desc>{t('cueAuto.desc')}</Desc>
      {!data ? <Desc role={failed ? 'alert' : undefined}>{failed ? t('cueAuto.loadFailed') : t('cue.loading')}</Desc> : (
        <Rows>
          <Row id="reply" action="answer" unit="reply" detail={detail('reply')}>
            <State $off={data.reply.paused}>{t(data.reply.paused ? 'cue.paused' : data.reply.mode === 'draft' ? 'cue.modeDraft' : 'cue.modeAuto')}</State>
            {rooms('reply')}
            {data.can_manage
              ? <LinkBtn type="button" data-testid="cue-auto-reply-edit" onClick={() => document.getElementById('cue-reply-mode')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{t('cueAuto.replyEdit')}</LinkBtn>
              : <Where>{t('cueAuto.ownerDecides')}</Where>}
          </Row>
          <Row id="extract" action="task_extraction" detail={detail('extract')}>{rooms('extract')}<Where>{t('cueAuto.extract.note')}</Where></Row>
          <Row id="mail" action="task_extraction" extra={t('cueAuto.mail.cap', { n: data.mail.daily_cap }) as string}>
            <StateLine>
              <State>{t('cueAuto.mailOn', { count: data.mail.accounts_on })}</State>
              <LinkBtn type="button" data-testid="cue-auto-view-mail" onClick={() => navigate(mailAccountsLink(user?.menu_levels))}>{t('cueAuto.mailOpen')}</LinkBtn>
            </StateLine>
          </Row>
          <Row id="translation" action="translation" unit="each" detail={detail('translation')}>{rooms('translation')}</Row>
          <Row id="info" action="translation" unit="item"><Where>{t('cueAuto.info.where')}</Where></Row>
          <Row id="estimate" action="task_estimate">
            {data.can_manage ? (
              <AutoSaveField type="toggle" onSave={saveEst}>
                <Switch type="button" role="switch" aria-checked={est} aria-label={t('cueAuto.estimate.name') as string} $on={est} data-testid="cue-auto-estimate"
                  onClick={() => { estRef.current = !estRef.current; setEst(estRef.current); }}>
                  <SwitchKnob $on={est} />
                </Switch>
              </AutoSaveField>
            ) : <><State data-testid="cue-auto-estimate-state" $off={!est}>{t(est ? 'cueAuto.on' : 'cueAuto.off')}</State><Where>{t('cueAuto.ownerDecides')}</Where></>}
          </Row>
          <Row id="card" action="card_read"><Where>{t('cueAuto.card.where')}</Where></Row>
          <Row id="note" unit="recording"><Where>{t('cueAuto.note.where')}</Where></Row>
          <Row id="index" action="kb_embed"><Where>{t('cueAuto.index.where')}</Where></Row>
          <Row id="learn" action="cue_learn"><Where>{t('cueAuto.learn.where')}</Where></Row>
        </Rows>
      )}
    </section>
  );
}

function Row({ id, action, unit, extra, detail, children }: { id: string; action?: string; unit?: CueUnit; extra?: string; detail?: ReactNode; children: ReactNode }) {
  const { t } = useTranslation('settings');
  const cost = useCueCostText(action, unit);
  return (
    <Item data-testid={`cue-auto-row-${id}`}>
      <Grid>
        <Text>
          <Name>{t(`cueAuto.${id}.name`)}</Name>
          <When>{t(`cueAuto.${id}.when`)}</When>
          {cost && <Cost data-cue-hint={action}>{[cost, extra].filter(Boolean).join(' · ')}</Cost>}
        </Text>
        <Side>{children}</Side>
      </Grid>
      {detail}
    </Item>
  );
}

const Title = styled.h2`font-size: 1rem; font-weight: 700; color: #0F172A; margin: 0 0 4px;`;
const Desc = styled.p`font-size: 0.8125rem; line-height: 1.5; color: #64748B; margin: 0 0 8px;`;
const Rows = styled.div`display: flex; flex-direction: column;`;
const Item = styled.div`padding: 14px 0; & + & { border-top: 1px solid #F1F5F9; } &:last-child { padding-bottom: 0; }`;
const Grid = styled.div`
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 240px); gap: 8px 24px; align-items: center;
  @media (max-width: 640px) { grid-template-columns: minmax(0, 1fr); }
`;
const Text = styled.div`min-width: 0; display: flex; flex-direction: column; gap: 2px;`;
const Name = styled.div`font-size: 0.875rem; font-weight: 600; color: #0F172A;`;
const When = styled.div`font-size: 0.75rem; line-height: 1.5; color: #64748B;`;
const Cost = styled.div`font-size: 0.75rem; font-weight: 600; color: #475569;`;
const Side = styled.div`
  min-width: 0; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; text-align: right;
  @media (max-width: 640px) { align-items: flex-start; text-align: left; }
`;
const StateLine = styled.div`display: flex; align-items: center; flex-wrap: wrap; gap: 0 10px;`;
const State = styled.span<{ $off?: boolean }>`font-size: 0.8125rem; font-weight: 600; color: ${(p) => (p.$off ? '#B45309' : '#0F172A')};`;
const Where = styled.span`font-size: 0.75rem; line-height: 1.5; color: #64748B;`;
const LinkBtn = styled.button`
  min-height: 32px; padding: 0; border: none; background: none; cursor: pointer; font-size: 0.8125rem; font-weight: 600; color: #0F766E;
  &:hover { text-decoration: underline; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; border-radius: 4px; }
  @media (max-width: 640px) { min-height: 44px; }
`;
