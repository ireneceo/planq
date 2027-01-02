// Q bill 설정 «자동 메일» — 고객에게 자동으로 나가는 메일을 한 곳에서 본다 (docs/PAYMENT_AUTO_MAIL_DESIGN.md §5 · 대표·관리자만)
import { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import AutoSaveField from '../../../components/Common/AutoSaveField';
import { onSocket } from '../../../services/socket';
import { useVisibilityRefresh } from '../../../hooks/useVisibilityRefresh';
import { Switch, Knob } from '../InvoiceLinesEditor';
import { getAutoMail, saveAutoMailSettings, type AutoMailItem, type AutoMailView } from '../../../services/autoMail';
import EnableDunningModal from './EnableDunningModal';
import TemplateModal from './TemplateModal';
import UpcomingReminders from './UpcomingReminders';
import { Muted, Note, SmallBtn, StateChip, useAutoMailError, useSendTime } from './ui';

const ELSEWHERE: Record<string, string> = { booking: '/calendar', inquiry_ack: '/business/settings/public-page', mail_ack: '/business/settings/mail-accounts' };
const MAX_STEPS = 5;

export default function AutoMailSection({ businessId }: { businessId: number }) {
  const { t } = useTranslation('qbill');
  const navigate = useNavigate();
  const when = useSendTime();
  const errorText = useAutoMailError();
  const [data, setData] = useState<AutoMailView | null>(null);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<{ kind: string; name: string; edit: boolean } | null>(null);
  const [steps, setSteps] = useState<string[]>([]);
  const stepsRef = useRef<string[]>([]);
  const editing = useRef(false);   // 고친 날짜가 아직 저장되지 않음 — 그 사이 온 새 값으로 덮지 않는다
  const pauseRef = useRef(true);
  const putSteps = (v: string[]) => { stepsRef.current = v; setSteps(v); };
  const take = useCallback((v: AutoMailView) => {
    setData(v); pauseRef.current = v.settings.holiday_pause;
    if (editing.current) return;
    const s = v.settings; const list = [...s.dunning_steps];
    while (list.length < s.dunning_max) list.push(list[list.length - 1] + 7);
    putSteps(list.slice(0, s.dunning_max).map(String));
  }, []);
  const load = useCallback(() => { getAutoMail(businessId).then((v) => { take(v); setError(''); }).catch((e) => setError(errorText(e))); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [businessId, take]);
  useEffect(() => { load(); return onSocket('auto_mail:updated', load); }, [load]);
  useVisibilityRefresh(load);

  // 켤 때만 확인 창 · 끌 때는 묻지 않는다
  const toggleDunning = async (on: boolean, confirmed = false) => {
    if (on && !confirmed) { setAsking(true); return; }
    setBusy(true);
    try { take(await saveAutoMailSettings(businessId, { dunning_enabled: on, confirmed })); setError(''); } catch (e) { setError(errorText(e)); } finally { setBusy(false); setAsking(false); }
  };
  const saveSteps = async () => {
    const list = stepsRef.current.map(Number);
    try { const v = await saveAutoMailSettings(businessId, { dunning_steps: list, dunning_max: list.length }); if (stepsRef.current.map(Number).join() === list.join()) editing.current = false; setData(v); setError(''); } catch (e) { setError(errorText(e)); throw e; }
  };

  if (!data) return <Box data-testid="auto-mail-section"><Title>{t('autoMail.title')}</Title>{error ? <Note $tone="warn">{error}</Note> : <Muted>{t('autoMail.loading')}</Muted>}</Box>;
  const s = data.settings;
  const holiday = s.holiday_pause ? ` · ${t('autoMail.when.holiday')}` : '';
  const whenText = (it: AutoMailItem) => {
    if (it.key.startsWith('dunning_')) return it.days ? t('autoMail.when.dunning', { days: t('autoMail.daysAfter', { n: it.days }) }) + holiday : t('autoMail.when.dunningUnused');
    return t(`autoMail.when.${it.key}`, { count: it.count ?? 0 }) + (it.key === 'recurring' ? holiday : '');
  };
  const on = (it: AutoMailItem) => it.state === 'on' || it.state === 'always' || it.state === 'some';
  return (
    <Box data-testid="auto-mail-section" id="auto-mail">
      <div><Title>{t('autoMail.title')}</Title><Muted>{t('autoMail.desc')}</Muted></div>
      {error && <Note $tone="warn" role="alert">{error}</Note>}
      <Opt>
        <AutoSaveField type="toggle" onSave={async () => { take(await saveAutoMailSettings(businessId, { holiday_pause: pauseRef.current })); }}>
          <Switch type="button" role="switch" aria-checked={s.holiday_pause} aria-label={t('autoMail.holiday.label') as string} $on={s.holiday_pause} data-testid="auto-mail-holiday"
            onClick={() => { pauseRef.current = !s.holiday_pause; setData({ ...data, settings: { ...s, holiday_pause: !s.holiday_pause } }); }}><Knob $on={s.holiday_pause} /></Switch>
        </AutoSaveField>
        <div><b>{t('autoMail.holiday.label')}</b><Muted>{t('autoMail.holiday.hint')}</Muted>
          <Muted data-testid="auto-mail-country">{s.country ? t('autoMail.holiday.basis', { country: t(`autoMail.country.${s.country}`, { defaultValue: s.country }) }) : t('autoMail.holiday.noCountry')}</Muted></div>
      </Opt>
      <Opt>
        {/* autosave-exempt: 켤 때는 확인 창을 거친다 */}
        <Switch type="button" role="switch" aria-checked={s.dunning_enabled} aria-label={t('autoMail.dunning.label') as string} $on={s.dunning_enabled} disabled={busy} data-testid="auto-mail-dunning" onClick={() => toggleDunning(!s.dunning_enabled)}><Knob $on={s.dunning_enabled} /></Switch>
        <div><b>{t('autoMail.dunning.label')}</b> <StateChip $on={s.dunning_enabled}>{t(s.dunning_enabled ? 'autoMail.state.on' : 'autoMail.state.off')}</StateChip><Muted>{t('autoMail.dunning.hint')}</Muted>
          <AutoSaveField type="input" onSave={saveSteps}>
            {/* onChange 를 바로 아래 자식에 둔다 — AutoSaveField 는 직속 자식의 onChange 만 듣는다(안쪽 칸의 입력은 여기로 올라온다) */}
            <Steps data-auto-mail-steps onChange={() => { editing.current = true; }}>
              {steps.map((v, i) => (
                <label key={i}>{t('autoMail.dunning.nth', { n: i + 1 })}
                  <input type="number" inputMode="numeric" min={1} max={90} value={v} aria-label={t('autoMail.dunning.nthAria', { n: i + 1 }) as string} data-testid={`auto-mail-step-${i + 1}`} onChange={(e) => { putSteps(steps.map((x, j) => (j === i ? e.target.value : x))); }} />{t('autoMail.dunning.after')}</label>
              ))}
            </Steps>
          </AutoSaveField>
          <StepActs>
            <Muted>{t('autoMail.dunning.max', { n: steps.length })}</Muted>
            {steps.length < MAX_STEPS && <SmallBtn type="button" data-testid="auto-mail-step-add" onClick={() => { editing.current = true; putSteps([...steps, String(Math.min(90, (Number(steps[steps.length - 1]) || 0) + 7))]); void saveSteps().catch(() => undefined); }}>{t('autoMail.dunning.add')}</SmallBtn>}
            {steps.length > 1 && <SmallBtn type="button" onClick={() => { editing.current = true; putSteps(steps.slice(0, -1)); void saveSteps().catch(() => undefined); }}>{t('autoMail.dunning.remove')}</SmallBtn>}
          </StepActs>
        </div>
      </Opt>

      <Sub>{t('autoMail.listTitle')}</Sub>
      <List>
        {data.items.map((it) => {
          const name = t(`autoMail.item.${it.key}`) as string;
          return (
            <Item key={it.key} data-testid={`auto-mail-item-${it.key}`}>
              <div>
                <Name><b>{name}</b><StateChip $on={on(it)}>{t(`autoMail.state.${it.state}`)}</StateChip>{it.edited_langs.length > 0 && <StateChip $on={false}>{t('autoMail.edited')}</StateChip>}</Name>
                <Muted>{whenText(it)}</Muted>
                <Muted>{[it.next_at && t('autoMail.nextSend', { when: when(it.next_at) }), it.last_at ? t('autoMail.lastSend', { when: when(it.last_at) }) : it.state !== 'manual' && t('autoMail.neverSent')].filter(Boolean).join(' · ')}</Muted>
              </div>
              <Acts>
                {it.template_kind && it.key !== 'recurring' && <><SmallBtn type="button" onClick={() => setOpen({ kind: it.template_kind!, name, edit: false })} data-testid={`auto-mail-preview-${it.key}`}>{t('autoMail.preview')}</SmallBtn><SmallBtn type="button" onClick={() => setOpen({ kind: it.template_kind!, name, edit: true })} data-testid={`auto-mail-edit-${it.key}`}>{t('autoMail.edit')}</SmallBtn></>}
                {ELSEWHERE[it.key] && <SmallBtn type="button" onClick={() => navigate(ELSEWHERE[it.key])}>{t('autoMail.goSetting')}</SmallBtn>}
              </Acts>
            </Item>
          );
        })}
      </List>
      <Muted>{t('autoMail.noPaidMail')}</Muted>
      <Sub>{t('autoMail.upcoming.title')}</Sub>
      <UpcomingReminders businessId={businessId} onChanged={load} />
      {asking && <EnableDunningModal businessId={businessId} scope="workspace" busy={busy} onClose={() => setAsking(false)} onConfirm={() => toggleDunning(true, true)} />}
      {open && <TemplateModal key={open.kind} businessId={businessId} kind={open.kind} name={open.name} edit={open.edit} onClose={() => setOpen(null)} onSaved={load} />}
    </Box>
  );
}

const Box = styled.section`background: #fff; border: 1px solid #E2E8F0; border-radius: 12px; padding: 18px 20px; display: flex; flex-direction: column; gap: 14px; min-width: 0; @media (max-width: 640px) { padding: 16px 14px; }`;
const Title = styled.h3`font-size: 0.9375rem; font-weight: 700; color: #0F172A; margin: 0;`;
const Sub = styled.h4`margin: 6px 0 0; padding-top: 14px; border-top: 1px solid #F1F5F9; font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
const Opt = styled.div`display: flex; gap: 12px; align-items: flex-start; > div:last-child { min-width: 0; flex: 1; } b { font-size: 0.8125rem; color: #0F172A; }`;
const Steps = styled.div`
  display: flex; gap: 8px 16px; flex-wrap: wrap; margin-top: 8px; padding-right: 30px;
  label { display: inline-flex; align-items: center; gap: 6px; font-size: 0.75rem; color: #475569; }
  input { width: 60px; height: 32px; box-sizing: border-box; padding: 0 8px; border: 1px solid #E2E8F0; border-radius: 8px; font-size: 0.8125rem; color: #0F172A; font-variant-numeric: tabular-nums; &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); } }
  @media (max-width: 640px) { input { height: 36px; font-size: 1rem; } }
`;
const StepActs = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 8px;`;
const List = styled.div`display: flex; flex-direction: column;`;
const Item = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 12px 0; border-bottom: 1px solid #F1F5F9;
  &:last-child { border-bottom: none; } > div:first-child { min-width: 0; flex: 1 1 260px; }
`;
const Name = styled.div`display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 2px; b { font-size: 0.8125rem; font-weight: 600; color: #0F172A; }`;
const Acts = styled.div`display: flex; gap: 6px; flex-wrap: wrap;`;
