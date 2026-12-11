// 사무실 네트워크 판정 배지 — 내 기록·팀 기록·정정 창이 같이 쓴다 (docs/ATTENDANCE_OFFICE_NETWORK_DESIGN.md §5 · §6)
//   판정이 없으면(null — 꺼짐·예외·자정 이어짐·자동 마감) 아무것도 그리지 않는다.
//   사무실 밖이면 사유(재택·외근·출장)가 있으면 그것을, 사유를 받는 모드였는데 없으면 «사유 없음».
//   모르는 값은 그대로 보인다(status-values 규약). 지각 판정과 섞지 않는다(지각은 시각만).
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import type { AttendanceDay } from '../../hooks/useAttendance';
import type { StatRow } from './shared';

type PlaceDay = Pick<AttendanceDay, 'place' | 'place_reason' | 'place_reason_due'>;

export function placeLabel(d: PlaceDay, t: (k: string, o?: Record<string, unknown>) => string): string | null {
  if (!d.place) return null;
  if (d.place === 'outside') {
    if (d.place_reason) return t(`office.reason.${d.place_reason}`, { defaultValue: d.place_reason });
    return d.place_reason_due ? `${t('office.place.outside')} · ${t('office.reason.missing')}` : t('office.place.outside');
  }
  return t(`office.place.${d.place}`, { defaultValue: d.place });
}

export const PlaceBadge: React.FC<{ day: PlaceDay }> = ({ day }) => {
  const { t } = useTranslation('attendance');
  const label = placeLabel(day, t);
  if (!label) return null;
  const tone = day.place === 'office' ? 'office' : day.place === 'outside' ? (day.place_reason || !day.place_reason_due ? 'out' : 'missing') : 'muted';
  return <Pill $tone={tone} data-testid={`attn-place-${day.place}`} title={t('office.estimate') as string}>{label}</Pill>;
};

/** 월 통계 한 칸 — «밖 3일(재택 1 · 외근 1 · 사유 없음 1)». 판정 기록이 없으면 '–' */
export function placeStatText(r: Pick<StatRow, 'office_days' | 'outside_days' | 'unknown_days' | 'outside_remote' | 'outside_field' | 'outside_trip' | 'outside_no_reason'>,
  t: (k: string, o?: Record<string, unknown>) => string): string {
  if (r.office_days === null || r.office_days === undefined) return '–';
  const parts: string[] = [];
  if (r.outside_remote) parts.push(`${t('office.reason.remote')} ${r.outside_remote}`);
  if (r.outside_field) parts.push(`${t('office.reason.field')} ${r.outside_field}`);
  if (r.outside_trip) parts.push(`${t('office.reason.trip')} ${r.outside_trip}`);
  if (r.outside_no_reason) parts.push(`${t('office.reason.missing')} ${r.outside_no_reason}`);
  const out = t('office.statOutside', { n: r.outside_days || 0 });
  // «확인 안 됨» 은 밖에 섞지 않고 따로 붙인다
  const unk = r.unknown_days ? ` · ${t('office.place.unknown')} ${r.unknown_days}` : '';
  return (parts.length ? `${out} (${parts.join(' · ')})` : out) + unk;
}

const Pill = styled.span<{ $tone: 'office' | 'out' | 'missing' | 'muted' }>`
  display: inline-block; padding: 2px 7px; border-radius: 999px; margin-right: 4px;
  font-size: 0.6875rem; font-weight: 600; white-space: nowrap;
  background: ${(p) => ({ office: '#CCFBF1', out: '#E0E7FF', missing: '#FEF3C7', muted: '#F1F5F9' }[p.$tone])};
  color: ${(p) => ({ office: '#115E59', out: '#3730A3', missing: '#92400E', muted: '#64748B' }[p.$tone])};
`;
