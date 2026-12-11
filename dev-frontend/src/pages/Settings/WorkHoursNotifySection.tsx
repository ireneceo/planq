// 근무 시간에만 알림 받기 — 설정 > 알림 섹션 (2026-12-11 · docs/WORK_HOURS_NOTIFY_DESIGN.md §5-1)
//   켜면 근무 시간 밖·휴일·휴가에는 푸시·메일·메신저를 보내지 않고 알림 목록(종)에만 쌓고, 근무가 시작되면 한 번에 모아 알린다(서버).
//   ★ 요일·시간 편집기는 근태·예약과 같은 것(components/Common/WeekHoursEditor) — 이 화면만 밤 근무(끝 ≤ 시작 = 다음 날)를 허용한다.
//   autosave-key 예외는 아래 한 줄 — 대상이 바뀌지 않는다.
//   ★ 저장은 stage(화면) / persist(저장) — 최신값은 ref 로 읽는다(ui-forms 규칙). 실패는 던져서 ! 배지.
// autosave-key-exempt: 대상은 늘 «로그인한 나» 의 설정 한 행이다(사람당 하나) — 대상이 바뀌는 칸이 없어 key 로 가를 것이 없다
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import AutoSaveField from '../../components/Common/AutoSaveField';
import { Switch, SwitchKnob } from '../../components/Common/switchShell';
import WeekHoursEditor, { WEEK_DAYS, type WeekHours } from '../../components/Common/WeekHoursEditor';
import TimezoneSelector from '../../components/Common/TimezoneSelector';
import { onSocket } from '../../services/socket';

interface Setting { enabled: boolean; timezone: string; schedule: WeekHours; skip_holidays: boolean; skip_leave: boolean }
interface Payload {
  setting: Setting | null;
  suggested: { schedule: WeekHours; timezone: string; source: 'attendance' | 'workspace' | 'default' };
  now: { off: boolean; reason: 'hours' | 'holiday' | 'leave' | null };
}

function browserTz(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Seoul'; } catch { return 'Asia/Seoul'; }
}
function readSchedule(raw: unknown): WeekHours {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: WeekHours = {};
  for (const d of WEEK_DAYS) {
    const v = src[d];
    out[d] = Array.isArray(v) && v.length === 2 && Number(v[0]) !== Number(v[1]) ? [Number(v[0]), Number(v[1])] : null;
  }
  return out;
}

const WorkHoursNotifySection: React.FC<{ businessId: number }> = ({ businessId }) => {
  const { t } = useTranslation('settings');
  const [data, setData] = useState<Payload | null>(null);
  const [draft, setDraft] = useState<Setting | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const apply = useCallback((p: Payload) => {
    setData(p);
    const s = p.setting;
    setDraft(s
      ? { ...s, schedule: readSchedule(s.schedule) }
      : { enabled: false, timezone: p.suggested.timezone || browserTz(), schedule: readSchedule(p.suggested.schedule), skip_holidays: true, skip_leave: true });
  }, []);

  const load = useCallback(async () => {
    try {
      const j = await apiFetch(`/api/notifications/work-hours?business_id=${businessId}`).then((r) => r.json());
      if (!j.success) throw new Error(j.message || 'load_failed');
      apply(j.data as Payload);
      setLoadErr(false);
    } catch { setLoadErr(true); }
  }, [businessId, apply]);
  useEffect(() => { load(); }, [load]);
  // 다른 기기에서 바꾸면 다시 읽는다
  useEffect(() => onSocket('work-hours:changed', () => { load(); }), [load]);

  const stage = (patch: Partial<Setting>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const persist = useCallback(async () => {
    const d = draftRef.current;
    if (!d) return;
    const r = await apiFetch(`/api/notifications/work-hours?business_id=${businessId}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.success) {
      setSaveErr(String(j.message || 'save_failed'));
      throw new Error(j.message || 'save_failed');
    }
    setSaveErr(null);
    setData(j.data as Payload);
  }, [businessId]);

  if (loadErr) return <Box><Err>{t('notifications.workHours.loadFailed')}</Err><Retry type="button" onClick={load}>{t('notifications.workHours.retry')}</Retry></Box>;
  if (!data || !draft) return null;

  const errText = saveErr === 'no_working_day' ? t('notifications.workHours.errNoWorkingDay')
    : saveErr === 'invalid_timezone' ? t('notifications.workHours.errInvalidTimezone')
    : saveErr ? t('notifications.workHours.errInvalidSchedule') : null;
  const reasonText = data.now.reason ? t(`notifications.workHours.reason${data.now.reason[0].toUpperCase()}${data.now.reason.slice(1)}`) : '';
  // 저장된 값이 켜짐일 때만 «지금» 을 보인다 — 화면만 바꾼 값으로는 서버 판정이 아직 없다
  const savedOn = !!data.setting?.enabled;

  return (
    <Box data-testid="work-hours-notify">
      <HeadRow>
        <div>
          <Title>{t('notifications.workHours.title')}</Title>
          <Desc>{t('notifications.workHours.desc')}</Desc>
        </div>
        <AutoSaveField type="toggle" onSave={persist}>
          <Switch type="button" role="switch" aria-checked={draft.enabled} $on={draft.enabled}
            aria-label={t('notifications.workHours.title') as string}
            onClick={() => stage({ enabled: !draft.enabled })} data-testid="work-hours-enabled">
            <SwitchKnob $on={draft.enabled} />
          </Switch>
        </AutoSaveField>
      </HeadRow>

      {draft.enabled && (
        <>
          {savedOn && (
            <NowLine $off={data.now.off} data-testid="work-hours-now">
              <Dot $off={data.now.off} />
              {data.now.off ? t('notifications.workHours.nowOff', { reason: reasonText }) : t('notifications.workHours.nowOn')}
            </NowLine>
          )}
          <Field>
            <Label>{t('notifications.workHours.timezone')}</Label>
            <TzWrap>
              <AutoSaveField type="select" onSave={persist}>
                <TimezoneSelector value={draft.timezone} onChange={(tz) => stage({ timezone: tz })} size="sm" />
              </AutoSaveField>
            </TzWrap>
          </Field>
          <AutoSaveField type="list" onSave={persist}>
            <WeekHoursEditor hours={draft.schedule}
              onChange={(fn) => setDraft((d) => (d ? { ...d, schedule: fn(d.schedule) } : d))}
              closedLabel={t('notifications.workHours.dayOff')} overnightLabel={t('notifications.workHours.nextDay')}
              testIdPrefix="work-hours-day" />
          </AutoSaveField>
          <LoadWrap>
            <AutoSaveField type="toggle" onSave={persist}>
              <LoadBtn type="button" data-testid="work-hours-load"
                onClick={() => { stage({ schedule: readSchedule(data.suggested.schedule) }); }}>
                {t('notifications.workHours.loadFromSchedule')}
              </LoadBtn>
            </AutoSaveField>
          </LoadWrap>
          <Opt>
            <AutoSaveField type="toggle" onSave={persist}>
              <Switch type="button" role="switch" aria-checked={draft.skip_holidays} $on={draft.skip_holidays}
                onClick={() => stage({ skip_holidays: !draft.skip_holidays })} data-testid="work-hours-skip-holidays">
                <SwitchKnob $on={draft.skip_holidays} />
              </Switch>
            </AutoSaveField>
            <span>{t('notifications.workHours.skipHolidays')}</span>
          </Opt>
          <Opt>
            <AutoSaveField type="toggle" onSave={persist}>
              <Switch type="button" role="switch" aria-checked={draft.skip_leave} $on={draft.skip_leave}
                onClick={() => stage({ skip_leave: !draft.skip_leave })} data-testid="work-hours-skip-leave">
                <SwitchKnob $on={draft.skip_leave} />
              </Switch>
            </AutoSaveField>
            <span>{t('notifications.workHours.skipLeave')}</span>
          </Opt>
          {errText && <Err role="alert">{errText}</Err>}
          <Note>ⓘ {t('notifications.workHours.passNote')}</Note>
          <Note>ⓘ {t('notifications.workHours.messengerNote')}</Note>
        </>
      )}
    </Box>
  );
};
export default WorkHoursNotifySection;

const Box = styled.section`
  background: #fff; border: 1px solid #E2E8F0; border-radius: 12px; padding: 18px 20px;
  display: flex; flex-direction: column; gap: 12px;
  @media (max-width: 640px) { padding: 16px; }
`;
const HeadRow = styled.div`display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;`;
const Title = styled.h3`font-size: 0.9375rem; font-weight: 700; color: #0F172A; margin: 0 0 4px;`;
const Desc = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const NowLine = styled.div<{ $off: boolean }>`
  display: inline-flex; align-items: center; gap: 6px; align-self: flex-start;
  font-size: 0.75rem; font-weight: 600; padding: 4px 10px; border-radius: 999px;
  background: ${(p) => (p.$off ? '#F1F5F9' : '#F0FDFA')}; color: ${(p) => (p.$off ? '#475569' : '#0F766E')};
`;
const Dot = styled.span<{ $off: boolean }>`width: 8px; height: 8px; border-radius: 50%; background: ${(p) => (p.$off ? '#94A3B8' : '#14B8A6')};`;
const Field = styled.div`display: flex; align-items: center; gap: 10px; flex-wrap: wrap;`;
const Label = styled.span`font-size: 0.8125rem; color: #334155; font-weight: 600; min-width: 56px;`;
const TzWrap = styled.div`flex: 0 1 280px; min-width: 200px;`;
const LoadWrap = styled.div`align-self: flex-start;`;
const LoadBtn = styled.button`
  height: 36px; padding: 0 12px; border-radius: 8px; cursor: pointer;
  background: #fff; border: 1px solid #CBD5E1; color: #334155; font-size: 0.8125rem; font-weight: 600;
  &:hover { background: #F8FAFC; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;
const Opt = styled.label`display: flex; align-items: center; gap: 10px; font-size: 0.8125rem; color: #334155;`;
const Note = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const Err = styled.div`font-size: 0.75rem; color: #B91C1C;`;
const Retry = styled.button`
  align-self: flex-start; height: 32px; padding: 0 12px; border-radius: 8px; cursor: pointer;
  background: #fff; border: 1px solid #CBD5E1; color: #334155; font-size: 0.75rem;
`;
