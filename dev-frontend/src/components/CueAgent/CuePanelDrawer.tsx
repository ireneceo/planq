/**
 * F10 — «내 AI 가 하는 일» 투명성 패널(`?cuepanel=1`, 오른쪽 DetailDrawer). 서버 GET /panel 한 번.
 *   연결(기기·할 수 있는 일) · 반복 작업(켜기/끄기) · 지킬 규칙(지우기) · 동의한 날짜 · 일감 수.
 * ★ 동의를 여기서 받지 않는다(Cue 연결 동의 창에서 이미 받음 · §7-3 3). 날짜만 보인다.
 */
import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import DetailDrawer from '../Common/DetailDrawer';
import ConfirmDialog from '../Common/ConfirmDialog';
import AutoSaveField from '../Common/AutoSaveField';
import EmptyState from '../Common/EmptyState';
import { Switch, SwitchKnob } from '../Common/switchShell';
import { cueAgentApi, type CuePanel } from '../../services/cueAgent';
import { useCueT, ago } from './common';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import CueLauncherSection from './CueLauncherSection';

export default function CuePanelDrawer({ biz, open, onClose }: { biz: number; open: boolean; onClose: () => void }) {
  const { t } = useCueT();
  const { formatDate } = useTimeFormat();
  const [data, setData] = useState<CuePanel | null>(null);
  const [err, setErr] = useState(false);
  const [delRule, setDelRule] = useState<number | null>(null);
  const load = useCallback(async () => {
    try { setData(await cueAgentApi.panel(biz)); setErr(false); } catch { setErr(true); }
  }, [biz]);
  useEffect(() => { if (open) void load(); }, [open, load]);

  return (
    <DetailDrawer open={open} onClose={onClose} ariaLabel={t('panel.title')}>
      <DetailDrawer.Header onClose={onClose}><Title>{t('panel.title')}</Title></DetailDrawer.Header>
      <DetailDrawer.Body>
        <div data-testid="cue-panel">
          {err && !data ? (
            <EmptyState size="sm" title={t('room.loadError')} ctaLabel={t('room.retry')} onCta={() => void load()} />
          ) : !data ? (
            <Muted aria-busy="true">…</Muted>
          ) : (
            <>
              <Sec>
                <H>{t('panel.counts')}</H>
                <Muted>{t('panel.countsLine', { working: data.counts.working, needs: data.counts.needs_me, closed: data.counts.closed })}</Muted>
              </Sec>
              <Sec>
                <H>{t('panel.connections')}</H>
                {data.connections.length === 0 ? <Muted>{t('panel.noConnection')}</Muted> : data.connections.map((c) => (
                  <Item key={c.device_id}>
                    <b>{c.label ? t('room.device', { label: c.label }) : t('room.deviceUnknown')}</b>
                    <Muted>
                      {c.connected_at ? t('panel.connectedAt', { when: ago(t, c.connected_at) }) : ''}
                      {c.last_seen_at ? ` · ${t('room.lastSeen', { when: ago(t, c.last_seen_at) })}` : ` · ${t('room.neverSeen')}`}
                    </Muted>
                    <H2>{t('panel.abilities')}</H2>
                    <Abilities>{c.abilities.map((a) => <li key={a}>{t(`panel.ability.${a}`, { defaultValue: a })}</li>)}</Abilities>
                  </Item>
                ))}
              </Sec>
              <CueLauncherSection biz={biz} />
              <Sec>
                <H>{t('panel.routines')}</H>
                {data.routines.length === 0 ? <Muted>{t('panel.noRoutines')}</Muted> : data.routines.map((r) => (
                  <Item key={r.id} $row>
                    <span>{t(`panel.routineKind.${r.kind}`, { defaultValue: r.kind })}{r.last_run_at ? <Muted as="span"> · {ago(t, r.last_run_at)}</Muted> : null}</span>
                    <AutoSaveField type="toggle" onSave={async () => {
                      const next = !r.enabled;
                      await cueAgentApi.setRoutine(biz, r.id, next);
                      setData((d) => (d ? { ...d, routines: d.routines.map((x) => (x.id === r.id ? { ...x, enabled: next } : x)) } : d));
                    }}>
                      <Switch type="button" role="switch" aria-checked={r.enabled} aria-label={r.enabled ? t('panel.routineOn') : t('panel.routineOff')} $on={r.enabled}><SwitchKnob $on={r.enabled} /></Switch>
                    </AutoSaveField>
                  </Item>
                ))}
              </Sec>
              <Sec>
                <H>{t('panel.rules')}</H>
                {data.rules.length === 0 ? <Muted>{t('panel.noRules')}</Muted> : data.rules.map((r) => (
                  <Item key={r.id} $row>
                    <RuleText>{r.rule_text}</RuleText>
                    <DelBtn type="button" onClick={() => setDelRule(r.id)} aria-label={t('panel.deleteRule')}>×</DelBtn>
                  </Item>
                ))}
              </Sec>
              <Sec>
                <H>{t('panel.consents')}</H>
                {/* 동의 = Cue 연결 동의 창을 마친 날(그 연결이 켜진 시각 connected_at) — 별도 동의 표는 지금 채우는 곳이 없다(Fable 4단계 완료 검증 차단 2) */}
                {(() => {
                  const linked = data.connections.filter((c) => c.connected_at);
                  if (linked.length === 0 && data.consents.length === 0) return <Muted>{t('panel.noConsents')}</Muted>;
                  return <>
                    {linked.map((c) => (
                      <Muted key={`c${c.device_id}`} data-testid="cue-panel-consent">{t('panel.connectionConsent', { name: c.label || t('panel.thisPc'), when: formatDate(c.connected_at as string) })}</Muted>
                    ))}
                    {data.consents.map((c, i) => (
                      <Muted key={i}>{t('panel.consentedAt', { kind: c.kind, when: formatDate(c.accepted_at) })}</Muted>
                    ))}
                  </>;
                })()}
              </Sec>
            </>
          )}
        </div>
      </DetailDrawer.Body>
      <ConfirmDialog
        isOpen={delRule != null}
        onClose={() => setDelRule(null)}
        onConfirm={async () => {
          const id = delRule; setDelRule(null);
          if (id == null) return;
          try { await cueAgentApi.deleteRule(biz, id); setData((d) => (d ? { ...d, rules: d.rules.filter((x) => x.id !== id) } : d)); } catch { void load(); }
        }}
        title={t('panel.deleteRuleTitle')}
        message={(data?.rules.find((x) => x.id === delRule)?.rule_text) || ''}
        confirmText={t('panel.deleteRule')}
        variant="danger"
      />
    </DetailDrawer>
  );
}

const Title = styled.span`font-size: 1rem; font-weight: 700; color: #0F172A;`;
const Sec = styled.section`padding: 12px 0; border-bottom: 1px solid #F1F5F9; &:last-child { border-bottom: none; }`;
const H = styled.h3`margin: 0 0 8px; font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
const H2 = styled.div`margin: 8px 0 4px; font-size: 0.75rem; font-weight: 600; color: #64748B;`;
const Muted = styled.div`font-size: 0.8125rem; color: #64748B; line-height: 1.5;`;
const Item = styled.div<{ $row?: boolean }>`
  padding: 8px 0; font-size: 0.875rem; color: #0F172A;
  ${(p) => (p.$row ? 'display: flex; align-items: center; justify-content: space-between; gap: 8px;' : '')}
  b { font-weight: 600; }
`;
const Abilities = styled.ul`margin: 0; padding-left: 18px; font-size: 0.8125rem; color: #334155; line-height: 1.6;`;
const RuleText = styled.span`min-width: 0; overflow-wrap: anywhere; font-size: 0.875rem;`;
const DelBtn = styled.button`
  width: 36px; height: 36px; flex-shrink: 0; border: 1px solid #E2E8F0; border-radius: 8px; background: #FFFFFF;
  color: #64748B; font-size: 1.125rem; cursor: pointer; &:hover { background: #FEF2F2; color: #B91C1C; border-color: #FECACA; }
`;
