// 플랫폼 관리자 > SNS 발송 > «자동 운영»(?tab=auto) — docs/SNS_MARKETING_STRATEGY.md §4 · Fable 판정 F4.
//   머리: «N/M 단계 켜짐» + [모두 멈추기](끄는 쪽만 · 확인 없이 — 전체 켜기 스위치는 없다, F4-1) · 빨강·노랑 안내(무엇을 하면 되는지 한 줄, F4-3)
//   여섯 칸이 같은 다섯 줄(누가 · 지금 상태 · 마지막 실행 · 다음 실행 · 켜기/끄기 또는 까닭, F4-2) · 고른 칸의 상세는 아래(폰은 아래에서 올라오는 패널).
//   서버 dev-backend/routes/admin_content_supply.js · 실시간 = social:changed 신호(admin 개인 방) + 탭 복귀 다시 읽기.
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from '../../../../components/Common/ActionButton';
import DetailDrawer from '../../../../components/Common/DetailDrawer';
import { useVisibilityRefresh } from '../../../../hooks/useVisibilityRefresh';
import { useMediaQuery } from '../../../../hooks/useMediaQuery';
import { onSocket } from '../../../../services/socket';
import { BP } from '../../../../theme/breakpoints';
import { type Overview, type StageKey, STAGE_KEYS, getOverview, stopAll, kstLabel } from './autoApi';
import { StatusChip, ConfirmSwitch, PlainSwitch } from './autoParts';
import AutoSnsDetail from './AutoSnsDetail';
import AutoStageDetail, { RunLine } from './AutoStageDetail';

const NUM: Record<StageKey, string> = { plan: '①', make: '②', youtube: '③', help: '④', sns: '⑤', report: '⑥' };

export default function AutoOpsPanel({ onError }: { onError: (code: string | null) => void }) {
  const { t, i18n } = useTranslation('admin');
  const [params, setParams] = useSearchParams();
  const phone = useMediaQuery(`(max-width: ${BP.phone}px)`);
  const [ov, setOv] = useState<Overview | null>(null);
  const [stopping, setStopping] = useState(false);
  const stageParam = params.get('stage');
  const stage = (STAGE_KEYS as string[]).includes(stageParam || '') ? (stageParam as StageKey) : null;
  const lang = i18n.language;

  const load = useCallback(async () => {
    try { setOv(await getOverview()); onError(null); } catch (e) { onError((e as Error).message); }
  }, [onError]);
  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = onSocket('social:changed', () => { if (timer) clearTimeout(timer); timer = setTimeout(() => { void load(); }, 250); });
    return () => { off(); if (timer) clearTimeout(timer); };
  }, [load]);

  const pick = (k: StageKey | null) => {
    const next = new URLSearchParams(params);
    if (!k || k === stage) next.delete('stage'); else next.set('stage', k);   // 다시 누르면 닫힘
    setParams(next, { replace: true });
  };
  const err = (c: string) => onError(c);
  const doStop = async () => {
    setStopping(true);
    try { await stopAll(); await load(); } catch (e) { onError((e as Error).message); } finally { setStopping(false); }
  };

  if (!ov) return <Dim>{t('social.loading')}</Dim>;
  const s = ov.stages;
  const detail = stage ? (stage === 'sns'
    ? <AutoSnsDetail sns={s.sns} onChanged={() => { void load(); }} onError={err} />
    : <AutoStageDetail stage={stage} ov={ov} onChanged={() => { void load(); }} onError={err} />) : null;

  const cardSwitch = (k: StageKey) => {
    const sw = s[k].switch;
    if (sw.kind === 'toggle' && sw.key === 'plan') {
      return <PlainSwitch on={sw.on} label={t('auto.plan.on') as string} testId="auto-card-plan-toggle" patchFor={(next) => ({ plan: { enabled: next } })} onDone={() => { void load(); }} />;
    }
    if (sw.kind === 'toggle' && sw.key === 'cadence') {
      const names = s.sns.channels.filter((c) => c.connected && c.ready).map((c) => `${t(`social.provider.${c.provider}`)} ${t(`social.lang.${c.lang}`)}`);
      const slots = s.sns.slots.map((x) => `${t(`auto.wd.${x.weekday}`)} ${x.time}`).join(' · ');
      return (
        <ConfirmSwitch on={sw.on} settingKey="cadence" label={t('auto.sns.rhythmOn') as string} testId="auto-card-cadence-toggle"
          title={t('auto.confirm.cadenceTitle') as string}
          message={(names.length ? t('auto.confirm.cadenceMsg', { slots, accounts: names.join(', '), cap: s.sns.weekly_cap }) : t('auto.confirm.cadenceMsgNone', { slots, cap: s.sns.weekly_cap })) as string}
          confirmText={t('auto.confirm.turnOn') as string} onDone={() => { void load(); }} onError={err} />
      );
    }
    return <Reason>{t(`auto.reason.${sw.kind === 'reason' ? sw.reason : 'none'}`)}{sw.kind === 'reason' && sw.on !== undefined ? ` · ${sw.on ? t('auto.on') : t('auto.off')}` : ''}</Reason>;
  };
  const nowLine = (k: StageKey) => {
    if (k === 'make') return t('auto.now.make', { n: (s.make.counts.planned || 0) + (s.make.counts.producing || 0), wait: s.make.counts.awaiting_link || 0 });
    if (k === 'youtube') return t('auto.now.youtube', { n: s.youtube.today, quota: s.youtube.quota, waiting: s.youtube.waiting });
    if (k === 'help') return t('auto.now.help', { e: s.help.explainer, s: s.help.short, total: s.help.total });
    if (k === 'sns') return t('auto.now.sns', { sent: s.sns.week_sent, slots: s.sns.week_slots });
    return null;
  };

  return (
    <Wrap data-testid="auto-panel">
      <Head>
        <HeadMain>
          <Title>{t('auto.title')}</Title>
          <Summary data-testid="auto-summary">{t('auto.summary', { on: ov.summary.on, total: ov.summary.total })}</Summary>
        </HeadMain>
        <ActionButton tone="danger" size="sm" data-testid="auto-stop-all" loading={stopping} disabled={stopping} onClick={() => { void doStop(); }}>{t('auto.stopAll')}</ActionButton>
      </Head>
      <Desc>
        <p>{t('auto.desc')}</p>
        <p>ⓘ {t('auto.whoBoard')} {t('auto.whoServer')}</p>
        {ov.stopped.at && <p data-testid="auto-stopped">{t('auto.stoppedAt', { at: kstLabel(ov.stopped.at, lang) })}</p>}
      </Desc>

      {ov.guidance.length > 0 && (
        <Guide data-testid="auto-guidance">
          {ov.guidance.map((g, i) => (
            <GuideRow key={`${g.code}-${i}`} $red={g.level === 'red'} data-testid={`auto-guide-${g.code}`}>
              <b>{t(`auto.guide.${g.code}.text`, {
                ...g.params,
                at: g.params.at ? kstLabel(String(g.params.at), lang) : '',
                slot: g.params.at ? `${kstLabel(String(g.params.at), lang)} ${t(`social.provider.${g.params.provider}`, { defaultValue: String(g.params.provider || '') })}` : '',
                channel: g.params.provider ? `${t(`social.provider.${g.params.provider}`, { defaultValue: String(g.params.provider) })} ${g.params.lang ? t(`social.lang.${g.params.lang}`) : ''}` : '',
                reason: g.params.reason ? t(`auto.holdReason.${String(g.params.reason).split(':')[0]}`, { defaultValue: String(g.params.reason) }) : '',
                defaultValue: g.code,
              })}</b>
              <span>{t(`auto.guide.${g.code}.do`, { defaultValue: '' })}</span>
            </GuideRow>
          ))}
        </Guide>
      )}

      <Grid>
        {STAGE_KEYS.map((k) => {
          const st = s[k];
          const nl = nowLine(k);
          return (
            <Card key={k} $active={stage === k} data-testid={`auto-stage-${k}`}>
              <CardHead>
                <CardTitle>{NUM[k]} {t(`auto.stage.${k}`)}</CardTitle>
                <StatusChip status={st.status} testId={`auto-status-${k}`} />
              </CardHead>
              <Row><RL>{t('auto.row.who')}</RL><span>{t(`auto.who.${st.who}`)}</span></Row>
              <Row><RL>{t('auto.row.now')}</RL><span>{nl || t(`auto.status.${st.status}`, { defaultValue: st.status })}</span></Row>
              <Row><RL>{t('auto.row.last')}</RL>{st.last ? <RunLine run={st.last} /> : <span>{k === 'plan' || k === 'report' ? t('auto.run.never') : t('auto.row.none')}</span>}</Row>
              <Row><RL>{t('auto.row.next')}</RL><span>{st.next_at ? kstLabel(st.next_at, lang) : t('auto.row.none')}</span></Row>
              <Row><RL>{t('auto.row.switch')}</RL>{cardSwitch(k)}</Row>
              <Open type="button" data-testid={`auto-stage-open-${k}`} aria-expanded={stage === k} onClick={() => pick(k)}>
                {stage === k ? t('auto.close') : t('auto.more')}
              </Open>
            </Card>
          );
        })}
      </Grid>

      {!phone && detail && <DetailArea data-testid="auto-detail">{detail}</DetailArea>}
      {phone && (
        <DetailDrawer open={!!stage} onClose={() => pick(null)} ariaLabel={stage ? (t(`auto.stage.${stage}`) as string) : ''}>
          <DetailDrawer.Header onClose={() => pick(null)}>{stage ? `${NUM[stage]} ${t(`auto.stage.${stage}`)}` : ''}</DetailDrawer.Header>
          <DetailDrawer.Body><div data-testid="auto-detail">{detail}</div></DetailDrawer.Body>
        </DetailDrawer>
      )}
    </Wrap>
  );
}

const Wrap = styled.div`display: flex; flex-direction: column; gap: 14px; min-width: 0;`;
const Dim = styled.div`color: #94A3B8; font-size: 0.8125rem; padding: 24px 0;`;
const Head = styled.div`display: flex; align-items: center; gap: 12px; flex-wrap: wrap;`;
const HeadMain = styled.div`display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; min-width: 0;`;
const Title = styled.h2`margin: 0; font-size: 1rem; font-weight: 700; color: #0F172A;`;
const Summary = styled.span`font-size: 0.8125rem; color: #0F766E; font-weight: 600;`;
const Desc = styled.div`
  padding: 12px 14px; border-radius: 10px; background: #F0FDFA; color: #134E4A; font-size: 0.8125rem; line-height: 1.6;
  p { margin: 0; }
`;
const Guide = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const GuideRow = styled.div<{ $red: boolean }>`
  display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border-radius: 10px; font-size: 0.8125rem; line-height: 1.5;
  background: ${(p) => (p.$red ? '#FFF1F2' : '#FFFBEB')}; color: ${(p) => (p.$red ? '#9F1239' : '#92400E')};
  border: 1px solid ${(p) => (p.$red ? '#FECDD3' : '#FDE68A')};
  span { color: #475569; }
`;
const Grid = styled.div`
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px;
  @media (max-width: 1024px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  @media (max-width: ${BP.phone}px) { grid-template-columns: minmax(0, 1fr); }
`;
const Card = styled.div<{ $active: boolean }>`
  display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; border-radius: 12px; background: #fff; min-width: 0;
  border: 1px solid ${(p) => (p.$active ? '#14B8A6' : '#E2E8F0')};
  box-shadow: ${(p) => (p.$active ? '0 0 0 3px rgba(20,184,166,.12)' : 'none')};
`;
const CardHead = styled.div`display: flex; align-items: center; gap: 8px; justify-content: space-between;`;
const CardTitle = styled.div`font-size: 0.875rem; font-weight: 700; color: #0F172A;`;
const Row = styled.div`display: flex; align-items: center; gap: 8px; font-size: 0.8125rem; color: #334155; min-height: 24px; min-width: 0; > span { overflow-wrap: anywhere; }`;
const RL = styled.span`flex: none; width: 64px; color: #94A3B8; font-size: 0.75rem;`;
const Reason = styled.span`color: #64748B; font-size: 0.75rem;`;
const Open = styled.button`
  align-self: flex-start; margin-top: 2px; min-height: 32px; padding: 0 10px; border-radius: 8px; border: 1px solid #E2E8F0; background: #F8FAFC;
  font: inherit; font-size: 0.8125rem; color: #0F766E; cursor: pointer; &:hover { border-color: #5EEAD4; }
`;
const DetailArea = styled.div`min-width: 0;`;
