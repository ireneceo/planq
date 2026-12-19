// «자동 운영» ⑤ SNS 상세 — 내보내는 요일·시각 · 늘리기 · 자동 승인 · 주 최대 · 채널 · 보류 · 다음에 나갈 것(전문 · [이번엔 빼기]) · 낼 것이 없는 자리.
//   설계 docs/SNS_MARKETING_STRATEGY.md §4 · F4-4·F4-5·F4-6. 시각은 모두 한국 시각(KST).
import { useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import AutoSaveField from '../../../../components/Common/AutoSaveField';
import PlanQSelect, { type PlanQSelectOption } from '../../../../components/Common/PlanQSelect';
import ActionButton from '../../../../components/Common/ActionButton';
import { type Overview, type Slot, putSettings, skipPost, unholdPost, kstLabel } from './autoApi';
import { ConfirmSwitch, PlainSwitch, Section, SectionTitle, Line, Label, Hint, SelWrap } from './autoParts';

type Sns = Overview['stages']['sns'];

const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

export default function AutoSnsDetail({ sns, onChanged, onError }: { sns: Sns; onChanged: () => void; onError: (code: string) => void }) {
  const { t, i18n } = useTranslation('admin');
  const lang = i18n.language;
  const slotsRef = useRef<Slot[]>(sns.slots);
  slotsRef.current = sns.slots;
  const capRef = useRef(sns.weekly_cap);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState<number | null>(null);

  const wdOptions: PlanQSelectOption[] = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ value: d, label: t(`auto.wd.${d}`) as string }));
  const timeOptions: PlanQSelectOption[] = TIMES.map((x) => ({ value: x, label: x }));
  const capOptions: PlanQSelectOption[] = [1, 2, 3].map((n) => ({ value: n, label: String(n) }));
  const slotText = (s: Slot) => `${t(`auto.wd.${s.weekday}`)} ${s.time} ${t(`auto.kind.${s.kind}`)}`;
  const readyNames = sns.channels.filter((c) => c.connected && c.ready).map((c) => `${t(`social.provider.${c.provider}`)} ${t(`social.lang.${c.lang}`)}${c.name ? `(${c.name})` : ''}`);
  const saveSlots = async () => { await putSettings({ cadence: { slots: slotsRef.current } }); onChanged(); };
  const act = async (id: number, fn: (id: number) => Promise<unknown>) => {
    setBusy(id);
    try { await fn(id); onChanged(); } catch (e) { onError((e as Error).message); } finally { setBusy(null); }
  };

  return (
    <Wrap data-testid="auto-sns-detail">
      <Section>
        <SectionTitle>{t('auto.sns.rhythmTitle')}</SectionTitle>
        <Line>
          <ConfirmSwitch on={sns.enabled} settingKey="cadence" label={t('auto.sns.rhythmOn') as string} testId="auto-cadence-toggle"
            title={t('auto.confirm.cadenceTitle') as string}
            message={(readyNames.length ? t('auto.confirm.cadenceMsg', { slots: sns.slots.map(slotText).join(' · '), accounts: readyNames.join(', '), cap: sns.weekly_cap }) : t('auto.confirm.cadenceMsgNone', { slots: sns.slots.map(slotText).join(' · '), cap: sns.weekly_cap })) as string}
            confirmText={t('auto.confirm.turnOn') as string} onDone={onChanged} onError={onError} />
          <span>{sns.enabled ? t('auto.sns.rhythmOnText') : t('auto.sns.rhythmOffText')}</span>
        </Line>
        {sns.slots.map((s, i) => (
          <Line key={`${i}-${s.kind}`} data-testid={`auto-slot-${i}`}>
            <Label>{t(`auto.kind.${s.kind}`)}</Label>
            <SelWrap>
              <AutoSaveField type="select" onSave={saveSlots}>
                <PlanQSelect size="sm" isSearchable={false} options={wdOptions} value={wdOptions.find((o) => o.value === s.weekday)}
                  aria-label={t('auto.sns.weekday') as string}
                  onChange={(o) => { slotsRef.current = slotsRef.current.map((x, j) => (j === i ? { ...x, weekday: Number((o as PlanQSelectOption).value) } : x)); }} />
              </AutoSaveField>
            </SelWrap>
            <SelWrap>
              <AutoSaveField type="select" onSave={saveSlots}>
                <PlanQSelect size="sm" isSearchable={false} options={timeOptions} value={timeOptions.find((o) => o.value === s.time)}
                  aria-label={t('auto.sns.time') as string}
                  onChange={(o) => { slotsRef.current = slotsRef.current.map((x, j) => (j === i ? { ...x, time: String((o as PlanQSelectOption).value) } : x)); }} />
              </AutoSaveField>
            </SelWrap>
          </Line>
        ))}
        <Line>
          <PlainSwitch on={sns.ramp.enabled} label={t('auto.ramp') as string} testId="auto-ramp-toggle"
            patchFor={(next) => ({ cadence: { ramp: { enabled: next } } })} onDone={onChanged} />
          <span>{t('auto.ramp')} — {sns.ramp.extra.map(slotText).join(' · ')}{sns.ramp_until ? ` ${t('auto.sns.rampUntil', { day: sns.ramp_until })}` : ''}</span>
        </Line>
        <Hint>{t('auto.sns.kstHint')}</Hint>
      </Section>

      <Section>
        <SectionTitle>{t('auto.sns.approveTitle')}</SectionTitle>
        <Line>
          <ConfirmSwitch on={sns.auto_approve} settingKey="auto_approve" label={t('auto.autoApprove') as string} testId="auto-approve-toggle"
            title={t('auto.confirm.approveTitle') as string} message={t('auto.confirm.approveMsg') as string}
            confirmText={t('auto.confirm.turnOn') as string} onDone={onChanged} onError={onError} />
          <span>{t('auto.autoApprove')}</span>
        </Line>
        <Line>
          <Label>{t('auto.sns.weeklyCap')}</Label>
          <SelWrap>
            <AutoSaveField type="select" onSave={async () => { await putSettings({ weekly_cap: { per_account: capRef.current } }); onChanged(); }}>
              <PlanQSelect size="sm" isSearchable={false} options={capOptions} value={capOptions.find((o) => o.value === sns.weekly_cap)}
                aria-label={t('auto.sns.weeklyCap') as string} onChange={(o) => { capRef.current = Number((o as PlanQSelectOption).value); }} />
            </AutoSaveField>
          </SelWrap>
          <Hint>{t('auto.sns.dailyQuota', { n: sns.daily_quota })}</Hint>
        </Line>
      </Section>

      <Section>
        <SectionTitle>{t('auto.sns.channelsTitle')}</SectionTitle>
        <Chans>
          {sns.channels.map((c) => (
            <Chan key={`${c.provider}-${c.lang}`} $on={c.connected && c.ready}>
              {t(`social.provider.${c.provider}`)} {t(`social.lang.${c.lang}`)} · {!c.connected ? t('auto.sns.notConnected') : c.ready ? t('auto.sns.ready') : t('auto.sns.notReady')}
            </Chan>
          ))}
        </Chans>
      </Section>

      <Section data-testid="auto-upcoming">
        <SectionTitle>{t('auto.sns.upcomingTitle', { n: sns.upcoming.length })}</SectionTitle>
        {sns.upcoming.length === 0 && <Hint>{t('auto.sns.upcomingEmpty')}</Hint>}
        {sns.upcoming.map((p) => (
          <Item key={p.id} data-testid={`auto-upcoming-${p.id}`}>
            <ItemHead>
              <b>{kstLabel(p.at, lang)}</b>
              <span>{t(`social.provider.${p.provider}`, { defaultValue: p.provider })} {t(`social.lang.${p.lang}`)}</span>
              <Tag>{t(`auto.kind.${p.kind === 'video' ? 'video' : 'text'}`)}</Tag>
              {p.fallback && <Tag $warn>{t('auto.sns.fallback')}</Tag>}
              {p.by_board && <Tag>{t('auto.sns.byBoard')}</Tag>}
              <Acts>
                <ActionButton tone="secondary" size="xs" data-testid={`auto-upcoming-open-${p.id}`} aria-expanded={!!open[p.id]}
                  onClick={() => setOpen((o) => ({ ...o, [p.id]: !o[p.id] }))}>{open[p.id] ? t('auto.sns.hide') : t('auto.sns.show')}</ActionButton>
                <ActionButton tone="secondary" size="xs" data-testid={`auto-skip-${p.id}`} loading={busy === p.id} disabled={busy != null}
                  onClick={() => { void act(p.id, skipPost); }}>{t('auto.sns.skip')}</ActionButton>
              </Acts>
            </ItemHead>
            {open[p.id] && (
              <Full data-testid={`auto-upcoming-body-${p.id}`}>
                <pre>{p.body}</pre>
                {p.first_comment && <><Label>{t('auto.sns.firstComment')}</Label><pre>{p.first_comment}</pre></>}
                {p.link_url && <Hint>{t('auto.sns.link')}: {p.link_url}</Hint>}
              </Full>
            )}
          </Item>
        ))}
      </Section>

      {sns.held.length > 0 && (
        <Section data-testid="auto-held">
          <SectionTitle>{t('auto.sns.heldTitle', { n: sns.held.length })}</SectionTitle>
          {sns.held.map((h) => (
            <Item key={h.id}>
              <ItemHead>
                <span>{t(`social.provider.${h.provider}`, { defaultValue: h.provider })} {t(`social.lang.${h.lang}`)}</span>
                <Tag $warn>{t('auto.held', { reason: t(`auto.holdReason.${h.reason.split(':')[0]}`, { defaultValue: h.reason }) })}</Tag>
                <Acts>
                  <ActionButton tone="secondary" size="xs" onClick={() => setOpen((o) => ({ ...o, [h.id]: !o[h.id] }))}>{open[h.id] ? t('auto.sns.hide') : t('auto.sns.show')}</ActionButton>
                  <ActionButton tone="secondary" size="xs" data-testid={`auto-unhold-${h.id}`} loading={busy === h.id} disabled={busy != null}
                    onClick={() => { void act(h.id, unholdPost); }}>{t('auto.sns.unhold')}</ActionButton>
                </Acts>
              </ItemHead>
              {open[h.id] && <Full><pre>{h.body}</pre></Full>}
            </Item>
          ))}
          <Hint>{t('auto.sns.heldHint')}</Hint>
        </Section>
      )}

      {sns.empty.length > 0 && (
        <Section data-testid="auto-empty">
          <SectionTitle>{t('auto.sns.emptyTitle', { n: sns.empty.length })}</SectionTitle>
          {sns.empty.slice(0, 10).map((e) => (
            <Line key={`${e.at}-${e.provider}-${e.lang}`}>{t('auto.empty', { slot: `${kstLabel(e.at, lang)} ${t(`social.provider.${e.provider}`, { defaultValue: e.provider })} ${t(`auto.kind.${e.kind}`)}` })}</Line>
          ))}
        </Section>
      )}
    </Wrap>
  );
}

const Wrap = styled.div`display: flex; flex-direction: column; gap: 12px; min-width: 0;`;
const Chans = styled.div`display: flex; flex-wrap: wrap; gap: 6px;`;
const Chan = styled.span<{ $on: boolean }>`
  padding: 3px 10px; border-radius: 999px; font-size: 0.75rem; border: 1px solid ${(p) => (p.$on ? '#99F6E4' : '#E2E8F0')};
  background: ${(p) => (p.$on ? '#F0FDFA' : '#F8FAFC')}; color: ${(p) => (p.$on ? '#0F766E' : '#64748B')};
`;
const Item = styled.div`border-top: 1px solid #F1F5F9; padding-top: 8px; display: flex; flex-direction: column; gap: 6px; min-width: 0;`;
const ItemHead = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 0.8125rem; color: #334155;`;
const Acts = styled.div`margin-left: auto; display: flex; gap: 6px;`;
const Tag = styled.span<{ $warn?: boolean }>`
  padding: 1px 8px; border-radius: 999px; font-size: 0.75rem; background: ${(p) => (p.$warn ? '#FEF3C7' : '#F1F5F9')}; color: ${(p) => (p.$warn ? '#B45309' : '#475569')};
`;
const Full = styled.div`
  background: #F8FAFC; border-radius: 8px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px;
  pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; font-size: 0.8125rem; color: #0F172A; line-height: 1.6; }
`;
