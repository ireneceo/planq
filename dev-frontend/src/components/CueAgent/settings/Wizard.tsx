/**
 * 켜기 마법사 — ① 쓸 사람 ② 사용량 ③ 다 쓰면 + 전송 동의. 끝까지 해야 켜진다(서버 PUT agent/setup 한 번 · 중간 저장 없음).
 *   기본은 아무도 안 켜짐 — 마법사를 연 본인만 미리 체크되어 있고 풀 수 있다. 사용을 요청한 사람은 맨 위에.
 */
import { useMemo, useState } from 'react';
import styled from 'styled-components';
import ActionButton from '../../Common/ActionButton';
import { useAuth } from '../../../contexts/AuthContext';
import { cueAgentAdminApi, type CueSettings } from '../../../services/cueAgentAdmin';
import { useCueT, errorText, won } from '../common';
import { Card, Choice, Desc, Err, Field, H, Hint, Label, Row, Rows, Tag, Who } from './shell';
import WonField from './WonField';
import KeyCard from './KeyCard';
import ExhaustChoice, { type ExhaustValue } from './ExhaustChoice';

export default function Wizard({ biz, data, onReload, onDone }: { biz: number; data: CueSettings; onReload: () => Promise<void>; onDone: () => Promise<void> }) {
  const { t } = useCueT();
  const { user } = useAuth();
  const myId = Number(user?.id) || 0;
  const [step, setStep] = useState(1);
  const [picked, setPicked] = useState<Set<number>>(() => new Set(data.members.some((m) => m.user_id === myId) ? [myId] : []));
  const [cap, setCap] = useState<number | null>(data.monthly_cap_won);
  const [daily, setDaily] = useState<number | null>(data.member_daily_won_default);
  const [own, setOwn] = useState<Map<number, number | null>>(new Map());
  const [ex, setEx] = useState<ExhaustValue>({ key_mode: data.key_mode, on_exhaust: data.on_exhaust });
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const list = useMemo(() => [...data.members].sort((a, b) => Number(b.state === 'requested') - Number(a.state === 'requested')), [data.members]);
  const toggle = (id: number) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const titles = ['set.w1', 'set.w2', 'set.w3'];
  const blocked = step === 1 ? picked.size === 0 : step === 2 ? !daily : !agree;

  const finish = async () => {
    if (busy || !daily) return;
    setBusy(true); setErr(null);
    try {
      await cueAgentAdminApi.setup(biz, {
        members: [...picked].map((id) => ({ user_id: id, daily_won: own.get(id) ?? null })),
        monthly_cap_won: cap, member_daily_won_default: daily, member_monthly_won_default: data.member_monthly_won_default, ...ex,
        consent: true, consent_version: data.consent_version,
      });
      await onDone();
    } catch (e) { setErr(errorText(t, e)); setBusy(false); }
  };

  return (
    <Card data-testid="cue-wizard" data-step={step}>
      <StepLine aria-label={t('set.step', { n: step, of: 3 })}>
        {titles.map((k, i) => <StepItem key={k} $on={i + 1 === step} $past={i + 1 < step} aria-current={i + 1 === step ? 'step' : undefined}><b>{i + 1}</b>{t(k)}</StepItem>)}
      </StepLine>
      <H>{t(titles[step - 1])}</H>
      <Desc>{t(`set.w${step}Desc`)}</Desc>

      {step === 1 && (
        <Rows>
          {list.map((m) => (
            <Row as="li" key={m.user_id}>
              <PickLabel>
                <input type="checkbox" checked={picked.has(m.user_id)} onChange={() => toggle(m.user_id)} data-testid={`cue-pick-${m.user_id}`} />
                <Who as="span">{m.name}{m.state === 'requested' && <Tag>{t('set.requestedTag')}</Tag>}{m.request_note && <Hint as="span" style={{ display: 'block', fontWeight: 400 }}>{t('set.note', { text: m.request_note })}</Hint>}</Who>
              </PickLabel>
            </Row>
          ))}
        </Rows>
      )}

      {step === 2 && (
        <>
          <PoolBox data-testid="cue-wizard-pool">{t('set.poolNow')} <b>{won(data.pool.limit_won)}</b>{data.pool.approx_jobs != null ? ` · ${t('set.approx', { n: data.pool.approx_jobs })}` : ''}</PoolBox>
          <Field><Label htmlFor="cue-w-daily">{t('set.daily')}</Label><WonField id="cue-w-daily" value={daily} onChange={setDaily} testId="cue-w-daily" /><Hint>{t('set.dailyHint')}</Hint></Field>
          <Field><Label htmlFor="cue-w-cap">{t('set.cap')}</Label><WonField id="cue-w-cap" value={cap} onChange={setCap} testId="cue-w-cap" /><Hint>{t('set.capHint')}</Hint></Field>
          <Label as="div">{t('set.personal')}</Label>
          <Rows>
            {list.filter((m) => picked.has(m.user_id)).map((m) => (
              <Row key={m.user_id}>
                <Who>{m.name}</Who>
                <Small><WonField value={own.get(m.user_id) ?? null} ariaLabel={`${m.name} ${t('set.dailyOf')}`} placeholder={t('set.personalPh', { won: won(daily) })}
                  onChange={(v) => setOwn((o) => new Map(o).set(m.user_id, v))} /></Small>
              </Row>
            ))}
          </Rows>
        </>
      )}

      {step === 3 && (
        <>
          <ExhaustChoice value={ex} keyOk={data.key.status === 'ok'} onPick={setEx} />
          <KeyWrap><KeyCard biz={biz} state={data.key} canEdit={data.can_edit_key} onChanged={onReload} /></KeyWrap>
          <Choice $on={agree} style={{ marginTop: 16 }}>
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} data-testid="cue-wizard-agree" />
            <span>{t('consent.agree')}<Hint as="span" style={{ fontWeight: 400 }}>{t('consent.text')}</Hint></span>
          </Choice>
        </>
      )}

      {err && <Err role="alert">{err}</Err>}
      <Foot>
        {step === 1 && picked.size === 0 && <Hint role="status">{t('set.pickOne')}</Hint>}
        {step > 1 && <ActionButton tone="secondary" size="md" disabled={busy} onClick={() => { setErr(null); setStep(step - 1); }}>{t('set.back')}</ActionButton>}
        {step < 3
          ? <ActionButton tone="primary" size="md" disabled={blocked} data-testid="cue-wizard-next" onClick={() => setStep(step + 1)}>{t('set.next')}</ActionButton>
          : <ActionButton tone="primary" size="md" loading={busy} disabled={busy || blocked} data-testid="cue-wizard-finish" onClick={() => void finish()}>{t('set.turnOn')}</ActionButton>}
      </Foot>
    </Card>
  );
}
const StepLine = styled.div`display: flex; gap: 16px; margin-bottom: 20px; padding-bottom: 12px; border-bottom: 1px solid #F1F5F9; overflow-x: auto;`;
const StepItem = styled.span<{ $on: boolean; $past: boolean }>`
  display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; font-size: 0.8125rem; font-weight: ${(p) => (p.$on ? 700 : 500)}; color: ${(p) => (p.$on ? '#0F766E' : p.$past ? '#334155' : '#64748B')};
  b { width: 20px; aspect-ratio: 1; flex: none; border-radius: 999px; display: inline-flex; align-items: center; justify-content: center; font-size: 0.6875rem; background: ${(p) => (p.$on ? '#14B8A6' : '#E2E8F0')}; color: ${(p) => (p.$on ? '#FFFFFF' : '#475569')}; }
`;
const PickLabel = styled.label`flex: 1; min-width: 0; min-height: 44px; display: flex; align-items: center; gap: 12px; cursor: pointer; input { accent-color: #14B8A6; width: 18px; aspect-ratio: 1; margin: 0; flex-shrink: 0; }`;
const PoolBox = styled.div`margin-bottom: 16px; padding: 12px 14px; border-radius: 10px; background: #F0FDFA; border: 1px solid #CCFBF1; font-size: 0.875rem; color: #0F172A;`;
const Small = styled.div`width: 180px; @media (max-width: 640px) { width: 100%; }`;
const KeyWrap = styled.div`margin-top: 16px; padding-top: 16px; border-top: 1px solid #F1F5F9;`;
const Foot = styled.div`display: flex; justify-content: flex-end; align-items: center; gap: 8px; margin-top: 20px;`;
