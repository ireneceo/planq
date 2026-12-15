// 설정 › 근태 «기준 초과 계산» — 워크스페이스 설정 3칸 (2026-12-15 docs/ATTENDANCE_FIXED_SCHEDULE_DESIGN.md §13 · Fable calc 설계)
//   기준 근무시간(근무 일정에 맞춤 / 모두 하루 N시간) · 유연 근무일 휴게 · 일정 시작 전 근무(포함/제외).
//   서버 GET/PUT /api/attendance/overtime-settings(대표·관리자). 바꾸면 지난 기간 통계도 새 기준으로 다시 계산된다(이력 없음 — 화면에 적는다).
//   즉시 저장 — AttendanceFixSection 과 같은 AutoSaveField. 최신값은 ref 로 읽는다(ui-forms «래퍼가 onSave 를 부른다»).
import { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import AutoSaveField, { type AutoSaveHandle } from '../../components/Common/AutoSaveField';
import PlanQSelect from '../../components/Common/PlanQSelect';
import { onSocket } from '../../services/socket';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';

export type OtSettings = { ot_hours: number | null; flex_break_min: number | null; early: 'count' | 'skip' };
export const OT_SETTINGS_EVENT = 'attn-ot-settings';   // 같은 화면의 근무 일정 칸이 «기준 덮어씀» 안내를 바로 바꾸게
const HOURS = Array.from({ length: 31 }, (_, i) => 1 + i * 0.5);   // 1 ~ 16, 0.5 단위
const BREAKS = [0, 30, 60, 90, 120];

export default function AttendanceOvertimeSection({ businessId }: { businessId: number }) {
  const { t } = useTranslation('attendance');
  const [v, setV] = useState<OtSettings | null>(null);
  const want = useRef<OtSettings | null>(null);
  const [lastHours, setLastHours] = useState(8);
  // 라디오 묶음(type list)은 래퍼가 클릭을 받지 않는다 — 고를 때 그 묶음의 래퍼에 저장을 건다(CardBrandPicker 와 같다)
  const basisSave = useRef<AutoSaveHandle>(null);
  const earlySave = useRef<AutoSaveHandle>(null);   // «모두 하루 N시간» 을 다시 고를 때 쓰던 값

  const load = useCallback(async () => {
    const r = await apiFetch(`/api/attendance/overtime-settings?business_id=${businessId}`);
    const j = r.ok ? await r.json().catch(() => null) : null;
    if (!j?.success) return;
    want.current = j.data; setV(j.data);
    if (j.data.ot_hours !== null) setLastHours(j.data.ot_hours);
  }, [businessId]);
  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(load);
  useEffect(() => onSocket('attendance:updated', (p: { user_id?: number | null }) => { if (!p || p.user_id == null) void load(); }), [load]);

  const stage = (patch: Partial<OtSettings>) => {
    const next = { ...(want.current as OtSettings), ...patch };
    want.current = next; setV(next);
    if (next.ot_hours !== null) setLastHours(next.ot_hours);
  };
  const persist = async () => {
    const cur = want.current;
    if (!cur) return;
    const r = await apiFetch('/api/attendance/overtime-settings', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ business_id: businessId, ...cur }),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.success) { await load(); throw new Error(j?.message || 'save_failed'); }
    // savemerge-exempt: PUT 응답 = GET 과 같은 설정 전체(서버 attendanceOtSettings.shape 한 벌) — 덧입힐 다른 칸이 없다
    want.current = j.data; setV(j.data);
    window.dispatchEvent(new CustomEvent(OT_SETTINGS_EVENT, { detail: j.data }));
  };

  if (!v) return null;
  const fmtH = (h: number) => (Number.isInteger(h) ? String(h) : h.toFixed(1));
  const brkLabel = (b: number | null) => (b === null ? t('schedule.breakAuto')
    : b === 0 ? t('schedule.breakNone')
      : b % 60 ? (b >= 60 ? t('schedule.breakHM', { h: Math.floor(b / 60), m: b % 60 }) : t('schedule.breakM', { m: b })) : t('schedule.breakH', { h: b / 60 }));
  const hoursOpts = HOURS.map((h) => ({ value: String(h), label: t('overtimeSet.hoursOpt', { h: fmtH(h) }) }));
  const brkOpts = [{ value: '', label: t('schedule.breakAuto') }, ...BREAKS.map((b) => ({ value: String(b), label: brkLabel(b) }))];

  return (
    <Card data-testid="attn-ot-section">
      <Title>{t('overtimeSet.title')}</Title>
      <Desc>{t('overtimeSet.desc')}</Desc>

      <Field>
        <Label id="attn-ot-basis-label">{t('overtimeSet.basis')}</Label>
        <AutoSaveField key={`attn-ot-basis-${businessId}`} ref={basisSave} type="list" onSave={persist}>
          <Radios role="radiogroup" aria-labelledby="attn-ot-basis-label">
            <Radio type="button" role="radio" aria-checked={v.ot_hours === null} $on={v.ot_hours === null}
              data-testid="attn-ot-basis-schedule" onClick={() => { if (v.ot_hours !== null) { stage({ ot_hours: null }); basisSave.current?.triggerSave(); } }}>
              <Dot $on={v.ot_hours === null} /><span>{t('overtimeSet.basisSchedule')}</span>
            </Radio>
            <Radio type="button" role="radio" aria-checked={v.ot_hours !== null} $on={v.ot_hours !== null}
              data-testid="attn-ot-basis-hours" onClick={() => { if (v.ot_hours === null) { stage({ ot_hours: lastHours }); basisSave.current?.triggerSave(); } }}>
              <Dot $on={v.ot_hours !== null} /><span>{t('overtimeSet.basisHours', { h: fmtH(v.ot_hours ?? lastHours) })}</span>
            </Radio>
          </Radios>
        </AutoSaveField>
        {v.ot_hours !== null && (
          <SelectSlot>
            <AutoSaveField key={`attn-ot-hours-${businessId}`} type="select" onSave={persist}>
              <PlanQSelect size="sm" options={hoursOpts} isSearchable={false}
                value={hoursOpts.find((o) => o.value === String(v.ot_hours)) || null}
                onChange={(o) => stage({ ot_hours: Number((o as { value: string }).value) })} />
            </AutoSaveField>
          </SelectSlot>
        )}
      </Field>

      <Field>
        <Label>{t('overtimeSet.flexBreak')}</Label>
        <SelectSlot>
          <AutoSaveField key={`attn-ot-break-${businessId}`} type="select" onSave={persist}>
            <PlanQSelect size="sm" options={brkOpts} isSearchable={false}
              value={brkOpts.find((o) => o.value === (v.flex_break_min === null ? '' : String(v.flex_break_min))) || null}
              onChange={(o) => { const s = (o as { value: string }).value; stage({ flex_break_min: s === '' ? null : Number(s) }); }} />
          </AutoSaveField>
        </SelectSlot>
        <Hint>{t('overtimeSet.flexBreakHint')}</Hint>
      </Field>

      <Field>
        <Label id="attn-ot-early-label">{t('overtimeSet.early')}</Label>
        <AutoSaveField key={`attn-ot-early-${businessId}`} ref={earlySave} type="list" onSave={persist}>
          <Radios role="radiogroup" aria-labelledby="attn-ot-early-label">
            {(['count', 'skip'] as const).map((e) => (
              <Radio key={e} type="button" role="radio" aria-checked={v.early === e} $on={v.early === e}
                data-testid={`attn-ot-early-${e}`} onClick={() => { if (v.early !== e) { stage({ early: e }); earlySave.current?.triggerSave(); } }}>
                <Dot $on={v.early === e} /><span>{t(e === 'count' ? 'overtimeSet.earlyCount' : 'overtimeSet.earlySkip')}</span>
              </Radio>
            ))}
          </Radios>
        </AutoSaveField>
      </Field>

      <Note data-testid="attn-ot-note">{t('overtimeSet.note')}</Note>
    </Card>
  );
}

const Card = styled.section`background: #FFF; border: 1px solid #E2E8F0; border-radius: 12px; padding: 16px 20px; margin-bottom: 16px; display: flex; flex-direction: column; gap: 14px;`;
const Title = styled.div`font-size: 0.9375rem; font-weight: 700; color: #0F172A;`;
const Desc = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5; margin-top: -8px;`;
const Field = styled.div`display: flex; flex-direction: column; gap: 6px; min-width: 0;`;
const Label = styled.div`font-size: 0.75rem; font-weight: 600; color: #475569;`;
const Hint = styled.div`font-size: 0.6875rem; color: #94A3B8; line-height: 1.5;`;
const SelectSlot = styled.div`width: 100%; max-width: 240px;`;
const Radios = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const Radio = styled.button<{ $on: boolean }>`
  display: flex; align-items: center; gap: 10px; text-align: left; padding: 10px 12px; min-height: 44px; width: 100%;
  border-radius: 10px; cursor: pointer; font-size: 0.8125rem; color: #334155; background: #fff;
  border: 1px solid ${(p) => (p.$on ? '#14B8A6' : '#E2E8F0')};
  ${(p) => (p.$on ? 'background:#F0FDFA;' : '')}
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;
const Dot = styled.span<{ $on: boolean }>`
  flex: 0 0 14px; aspect-ratio: 1 / 1; border-radius: 50%; border: 2px solid ${(p) => (p.$on ? '#0F766E' : '#CBD5E1')};
  box-shadow: inset 0 0 0 2px #fff; background: ${(p) => (p.$on ? '#0F766E' : '#fff')};
`;
const Note = styled.div`font-size: 0.75rem; color: #475569; line-height: 1.5; padding-top: 8px; border-top: 1px solid #F1F5F9;`;
