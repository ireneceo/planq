// 알림을 켠 직후 «근무 시간에만 받을까요?» — 한 번만 묻는 창 (2026-12-15)
//   Irene «처음 들어오는 고객에게 모바일 알림설정할 때 근무일이나 기본 알림설정 하게 유도해. 싫을 수 있어.»
//   설계: Fable UX 판정 DESIGN-READY (작업기록 2026-12-15 «알림 켠 직후 근무 시간 권유»).
//   · 누구: 워크스페이스 직원(대표·관리자·멤버)만 — 고객·워크스페이스 없는 관리자는 근무 일정이 없다.
//   · 어디: 앱(네이티브) 또는 폰 폭(≤640) 웹. 데스크탑 첫 세션은 «한 번에 권유 하나»(11-03)를 지킨다.
//   · 언제: utils/pushEnabledEvent 신호(사람이 직접 켰을 때)만. 조용한 재등록은 신호를 쏘지 않는다.
//   · 한 번만: 새 칸 없이 notification_work_hours 행이 있으면 안 띄운다. [근무 시간에만 받기] = enabled 로 저장,
//     [언제든 받기]·닫기 = enabled=false + 추천 일정으로 저장(행 없음과 동작이 같다). 불러오기 실패면 안 띄운다.
//   · 근무 시간 맞춤은 미리 켜 두지 않는다 — 알림이 보류되는 기능이라 «켬» 은 사람이 누른 것이어야 한다.
//   · 껍데기는 StandardModal sm(폰에서도 가운데 카드) — 바텀시트 공용 껍데기가 없어 새로 그리지 않았다(ui-components).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { isNativeApp } from '../../services/native';
import { BP } from '../../theme/breakpoints';
import { cityFromTz, tzLongName } from '../../utils/timezones';
import { PUSH_ENABLED_BY_USER } from '../../utils/pushEnabledEvent';
import StandardModal from './StandardModal';
import ActionButton from './ActionButton';
import AutoSaveField from './AutoSaveField';
import { Switch, SwitchKnob } from './switchShell';
import WeekHoursEditor, { WEEK_DAYS, type WeekHours } from './WeekHoursEditor';

type Source = 'attendance' | 'workspace' | 'default';
interface Suggested { schedule: WeekHours; timezone: string; source: Source }

const STAFF_ROLES = new Set(['owner', 'admin', 'member']);

function browserTz(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Seoul'; } catch { return 'Asia/Seoul'; }
}
/** 서버 모양 그대로 읽는다 — 밤 근무(끝 ≤ 시작)를 허용한다(WorkHoursNotifySection 과 같은 규칙). */
function readSchedule(raw: unknown): WeekHours {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: WeekHours = {};
  for (const d of WEEK_DAYS) {
    const v = src[d];
    out[d] = Array.isArray(v) && v.length === 2 && Number(v[0]) !== Number(v[1]) ? [Number(v[0]), Number(v[1])] : null;
  }
  return out;
}
const hh = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${h % 1 ? '30' : '00'}`;   // 끝 24 는 «24:00»(편집기 목록과 같은 표기)

/** 요일 묶음 한 줄 — 같은 시간이 이어지는 요일은 «월–금» 으로 묶는다. 밤 근무는 끝 앞에 «다음 날». */
export function summarizeSchedule(s: WeekHours, dayLabel: (d: string) => string, nextDay: string): string {
  const parts: string[] = [];
  let i = 0;
  while (i < WEEK_DAYS.length) {
    const v = s[WEEK_DAYS[i]];
    if (!v) { i += 1; continue; }
    let j = i;
    while (j + 1 < WEEK_DAYS.length) {
      const n = s[WEEK_DAYS[j + 1]];
      if (!n || n[0] !== v[0] || n[1] !== v[1]) break;
      j += 1;
    }
    const days = j === i ? dayLabel(WEEK_DAYS[i]) : `${dayLabel(WEEK_DAYS[i])}–${dayLabel(WEEK_DAYS[j])}`;
    const end = v[1] <= v[0] ? `${nextDay} ${hh(v[1])}` : hh(v[1]);
    parts.push(`${days} ${hh(v[0])}–${end}`);
    i = j + 1;
  }
  return parts.join(', ');
}

const WorkHoursNudgeHost: React.FC = () => {
  const { t, i18n } = useTranslation('settings');
  const { user } = useAuth();
  const bizId = Number(user?.business_id) || 0;
  const staff = !!bizId && STAFF_ROLES.has(String(user?.business_role || ''));

  const [open, setOpen] = useState(false);
  const [suggested, setSuggested] = useState<Suggested | null>(null);
  const [schedule, setSchedule] = useState<WeekHours>({});
  const [expanded, setExpanded] = useState(false);
  const [brief, setBrief] = useState<boolean | null>(null);
  const briefRef = useRef<boolean | null>(null);
  briefRef.current = brief;
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState(false);
  const checkingRef = useRef(false);
  const doneRef = useRef(false);   // 이 창에서 이미 한 번 처리함(저장·거절) — 신호가 또 와도 다시 묻지 않는다

  const tryOpen = useCallback(async () => {
    if (!staff || doneRef.current || checkingRef.current || open) return;
    const phone = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(`(max-width: ${BP.phone}px)`).matches;
    if (!isNativeApp() && !phone) return;
    checkingRef.current = true;
    try {
      const r = await apiFetch(`/api/notifications/work-hours?business_id=${bizId}`);
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) return;                // 불러오기 실패 = 안 띄운다
      if (j.data?.setting) { doneRef.current = true; return; } // 이미 정한 사람
      const sg = j.data?.suggested as Suggested | undefined;
      if (!sg) return;
      const s = { schedule: readSchedule(sg.schedule), timezone: sg.timezone || browserTz(), source: sg.source };
      setSuggested(s);
      setSchedule(s.schedule);
      setExpanded(false); setSaved(false); setErr(false);
      // 아침 요약 현재 값(종·푸시 중 하나라도 켜짐 = 켜짐 — TodayReview 와 같은 읽기)
      try {
        const pr = await apiFetch(`/api/notifications/prefs?business_id=${bizId}`);
        const pj = pr.ok ? await pr.json().catch(() => null) : null;
        const row = pj?.data?.matrix?.daily_brief;
        setBrief(row ? !!(row.inbox || row.push) : null);
      } catch { setBrief(null); }
      setOpen(true);
    } catch { /* 권유일 뿐 — 조용히 넘어간다 */ }
    finally { checkingRef.current = false; }
  }, [staff, bizId, open]);

  useEffect(() => {
    const on = () => { void tryOpen(); };
    window.addEventListener(PUSH_ENABLED_BY_USER, on);
    return () => window.removeEventListener(PUSH_ENABLED_BY_USER, on);
  }, [tryOpen]);

  // 워크스페이스가 바뀌면 이 창의 판단을 새로 한다(사람당 한 행이라 다시 물을 일은 없지만, 열린 창은 닫는다)
  useEffect(() => { setOpen(false); }, [bizId]);

  const put = useCallback(async (enabled: boolean) => {
    if (!suggested) return false;
    // autosave-exempt: 액션 버튼 — 고른 답이 곧 결과다(근무 시간에만 / 언제든)
    const r = await apiFetch(`/api/notifications/work-hours?business_id=${bizId}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled, timezone: suggested.timezone, schedule: enabled ? schedule : suggested.schedule, skip_holidays: true, skip_leave: true }),
    });
    const j = await r.json().catch(() => null);
    return !!(r.ok && j?.success);
  }, [bizId, suggested, schedule]);

  const accept = async () => {
    if (busy) return;
    setBusy(true); setErr(false);
    try {
      const ok = await put(true);
      if (!ok) { setErr(true); return; }
      doneRef.current = true;
      setSaved(true);
      window.setTimeout(() => setOpen(false), 900);
    } catch { setErr(true); }
    finally { setBusy(false); }
  };

  // [언제든 받기]·×·배경·Esc — 모두 «거절» 로 기록한다(다시 묻지 않게). 실패하면 조용히 닫는다(다음에 직접 켤 때 다시 물을 수 있음 — 허용).
  const decline = () => {
    if (busy || saved) { setOpen(false); return; }
    doneRef.current = true;
    setOpen(false);
    void put(false).catch(() => null);
  };

  const persistBrief = async () => {
    const next = briefRef.current;
    if (next === null || !bizId) return;
    try {
      for (const channel of ['inbox', 'push']) {
        const r = await apiFetch('/api/notifications/prefs', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ business_id: bizId, event_kind: 'daily_brief', channel, enabled: next }),
        });
        const j = await r.json().catch(() => null);
        if (!r.ok || !j?.success) throw new Error(j?.message || 'save_failed');
      }
      window.dispatchEvent(new CustomEvent('planq:notif-prefs-changed', { detail: { source: 'work-hours-nudge' } }));
    } catch (e) {
      setBrief(!next);   // 화면이 서버와 다른 값을 보이면 안 된다
      throw e;           // ! 배지
    }
  };

  if (!open || !suggested) return null;

  const noDay = !WEEK_DAYS.some((d) => !!schedule[d]);
  const dayLabel = (d: string) => t(`entry.booking.day.${d}`);
  const nextDay = t('notifications.workHours.nextDay');
  const summary = noDay ? t('workHoursNudge.noDaySummary') : summarizeSchedule(schedule, dayLabel, nextDay);
  const srcKey = suggested.source === 'attendance' ? 'srcAttendance' : suggested.source === 'workspace' ? 'srcWorkspace' : 'srcDefault';
  const sameAsSuggested = WEEK_DAYS.every((d) => JSON.stringify(schedule[d] || null) === JSON.stringify(suggested.schedule[d] || null));

  const footer = (
    <Buttons>
      {/* 이유·오류는 버튼 바로 위 — 편집기를 펼치면 본문 아래가 스크롤 밖이라 «눌러도 아무 일 없음» 으로 읽힌다(Fable 완성 점검) */}
      {noDay && <ErrLine role="alert" data-testid="work-hours-nudge-noday">{t('workHoursNudge.noDay')}</ErrLine>}
      {err && <ErrLine role="alert" data-testid="work-hours-nudge-err">{t('workHoursNudge.err')}</ErrLine>}
      <ActionButton tone="primary" size="md" fullWidth onClick={accept} loading={busy}
        disabled={busy || saved || noDay} data-testid="work-hours-nudge-on">
        {saved ? t('workHoursNudge.saved') : t('workHoursNudge.on')}
      </ActionButton>
      <ActionButton tone="secondary" size="md" fullWidth onClick={decline} disabled={busy || saved}
        data-testid="work-hours-nudge-off">
        {t('workHoursNudge.off')}
      </ActionButton>
      <Hint>{t('workHoursNudge.hint')}</Hint>
    </Buttons>
  );

  return (
    <StandardModal open={open} onClose={decline} size="sm" title={t('workHoursNudge.title')} footer={footer}
      ariaLabel={t('workHoursNudge.title') as string}>
      <Root data-testid="work-hours-nudge">
        <Done>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
          {t('workHoursNudge.done')}
        </Done>
        <Desc>{t('workHoursNudge.desc')}</Desc>
        <SummaryBox>
          <SummaryRow>
            <SummaryText data-testid="work-hours-nudge-summary">{summary}</SummaryText>
            <EditBtn type="button" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)} data-testid="work-hours-nudge-edit">
              {t('workHoursNudge.edit')} <Caret $open={expanded} aria-hidden="true">▾</Caret>
            </EditBtn>
          </SummaryRow>
          <SummarySub data-testid="work-hours-nudge-source">
            {tzLongName(suggested.timezone, i18n.language) || cityFromTz(suggested.timezone) || suggested.timezone}
            {sameAsSuggested ? ` · ${t(`workHoursNudge.${srcKey}`)}` : ''}
          </SummarySub>
        </SummaryBox>
        {expanded && (
          <WeekHoursEditor hours={schedule} onChange={(fn) => setSchedule((p) => fn(p))}
            closedLabel={t('notifications.workHours.dayOff')} testIdPrefix="work-hours-nudge-day"
            overnightLabel={nextDay} disabled={busy || saved} />
        )}
        {brief !== null && (
          <BriefRow>
            <BriefLabel id="work-hours-nudge-brief-label">{t('workHoursNudge.brief')}</BriefLabel>
            <AutoSaveField key={bizId} type="toggle" onSave={persistBrief}>
              <Switch type="button" role="switch" aria-checked={brief} $on={brief}
                aria-labelledby="work-hours-nudge-brief-label" data-testid="work-hours-nudge-brief"
                onClick={() => setBrief((v) => !v)}>
                <SwitchKnob $on={brief} />
              </Switch>
            </AutoSaveField>
          </BriefRow>
        )}
      </Root>
    </StandardModal>
  );
};

export default WorkHoursNudgeHost;

const Root = styled.div`display: flex; flex-direction: column; gap: 12px;`;
const Done = styled.div`
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 0.75rem; font-weight: 600; color: #0F766E;
`;
const Desc = styled.p`margin: 0; font-size: 0.8125rem; line-height: 1.55; color: #475569;`;
const SummaryBox = styled.div`
  border: 1px solid #E2E8F0; border-radius: 10px; padding: 10px 12px;
  display: flex; flex-direction: column; gap: 2px; background: #F8FAFC;
`;
const SummaryRow = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 8px;`;
const SummaryText = styled.div`font-size: 0.875rem; font-weight: 600; color: #0F172A; min-width: 0; overflow-wrap: anywhere;`;
const SummarySub = styled.div`font-size: 0.75rem; color: #64748B;`;
const EditBtn = styled.button`
  flex-shrink: 0; height: 32px; padding: 0 8px; border: none; background: none; cursor: pointer;
  font-size: 0.8125rem; font-weight: 600; color: #0F766E; border-radius: 6px;
  display: inline-flex; align-items: center; gap: 4px;
  &:hover { background: #F0FDFA; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
  @media (max-width: 640px) { min-height: 44px; }
`;
const Caret = styled.span<{ $open: boolean }>`display: inline-block; transition: transform 0.15s; transform: rotate(${(p) => (p.$open ? '180deg' : '0deg')});`;
const BriefRow = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding-top: 12px; border-top: 1px solid #F1F5F9;
`;
const BriefLabel = styled.span`font-size: 0.8125rem; color: #334155;`;
const ErrLine = styled.div`font-size: 0.75rem; color: #B91C1C; text-align: center;`;
const Buttons = styled.div`
  display: flex; flex-direction: column; gap: 8px; width: 100%;
  & > button { min-height: 44px; }
`;
const Hint = styled.div`font-size: 0.75rem; color: #94A3B8; text-align: center;`;
