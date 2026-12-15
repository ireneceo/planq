// 근태 통계 머리 — 보기(요약/기록부) · 기간 단위(일/주/월/기간) · ‹ › · 필터 한 줄 · 묶어 보기 · CSV.
//   공용 껍데기만 쓴다 — 알약 segmentedToggle · 필터 줄 filterBar(축 이름 = 첫 옵션 axisOption, 폰은 [필터 N] 로 접기) · PlanQSelect · SingleDateField · SearchBox.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import ActionButton from '../../../components/Common/ActionButton';
import PlanQSelect, { type PlanQSelectOption } from '../../../components/Common/PlanQSelect';
import SingleDateField from '../../../components/Common/SingleDateField';
import SearchBox from '../../../components/Common/SearchBox';
import { SegmentedToggle, SegmentedBtn } from '../../../components/Common/segmentedToggle';
import { FilterBar, FilterSearchSlot, FilterSlot, FilterRight, FilterCollapsible, FilterMoreToggle, axisOption } from '../../../components/Common/filterBar';
import {
  type ReportState, type ReportUnit, type ReportGroup, type Meta, type ReportStatus,
  periodOf, shiftPeriod, todayYmd, daysBetween, MAX_DAYS, STATUS_KEYS,
} from './useAttendanceReport';

interface Props {
  state: ReportState;
  update: (p: Partial<ReportState>) => void;
  meta: Meta | null;
  onCsv: () => void;
  csvBusy: boolean;
  /** 기록부 CSV 를 모으다 실패 — 버튼만 풀리면 왜 아무 일도 없는지 모른다 */
  csvFailed?: boolean;
  csvDisabled: boolean;
}

const UNITS: ReportUnit[] = ['day', 'week', 'month', 'range'];
const GROUPS: ReportGroup[] = ['user', 'day', 'week', 'month'];

export const StatsToolbar: React.FC<Props> = ({ state, update, meta, onCsv, csvBusy, csvFailed, csvDisabled }) => {
  const { t, i18n } = useTranslation('attendance');
  const [moreOpen, setMoreOpen] = useState(false);
  const manager = meta?.scope !== 'me';
  const en = i18n.language === 'en';

  const label = (() => {
    const f = (s: string) => s.replace(/-/g, '.');
    if (state.unit === 'day') return f(state.from);
    if (state.unit === 'month') return state.from.slice(0, 7);
    return t('report.weekOf', { from: f(state.from), to: f(state.to) });
  })();

  const setUnit = (unit: ReportUnit) => {
    if (unit === 'range') { update({ unit, from: state.from, to: state.to }); return; }
    const anchor = state.to >= todayYmd() && state.from <= todayYmd() ? todayYmd() : state.from;
    const [from, to] = periodOf(unit, anchor);
    update({ unit, from, to });
  };
  // 달력은 한 달 판 — 들어갈 때 보던 기간이 걸친 달로 맞춘다
  const setView = (view: ReportState['view']) => {
    if (view === 'calendar' && state.unit !== 'month') {
      const anchor = state.from <= todayYmd() && state.to >= todayYmd() ? todayYmd() : state.from;
      const [from, to] = periodOf('month', anchor);
      update({ view, unit: 'month', from, to }); return;
    }
    update({ view });
  };
  const go = (dir: -1 | 1) => { const [from, to] = shiftPeriod(state.unit, state.from, state.to, dir); update({ from, to }); };
  const goToday = () => { const [from, to] = periodOf(state.unit === 'range' ? 'month' : state.unit, todayYmd()); update({ unit: state.unit === 'range' ? 'month' : state.unit, from, to }); };
  const setRange = (from: string, to: string) => {
    if (!from || !to) return;
    if (from > to) [from, to] = [to, from];
    update({ from, to });
  };
  const tooLong = daysBetween(state.from, state.to) > MAX_DAYS;

  // 부서·팀 — 부서 / 부서 › 팀 한 셀렉트(값 'd:1' · 't:5')
  const deptOptions: PlanQSelectOption[] = [axisOption(t('report.filter.dept') as string)];
  for (const d of meta?.departments || []) {
    const dn = (en && d.name_en) || d.name;
    deptOptions.push({ value: `d:${d.id}`, label: d.teams.length ? t('report.filter.allTeams', { dept: dn }) as string : dn });
    for (const tm of d.teams) deptOptions.push({ value: `t:${tm.id}`, label: `${dn} › ${(en && tm.name_en) || tm.name}` });
  }
  const deptValue = state.team ? `t:${state.team}` : state.dept ? `d:${state.dept}` : '';
  const onDept = (v: string) => {
    if (!v) { update({ dept: null, team: null }); return; }
    if (v.startsWith('t:')) {
      const tid = Number(v.slice(2));
      const d = (meta?.departments || []).find((x) => x.teams.some((tm) => tm.id === tid));
      update({ dept: d ? d.id : null, team: tid });
    } else update({ dept: Number(v.slice(2)), team: null });
  };

  const peopleOptions: PlanQSelectOption[] = (meta?.people || [])
    .slice().sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => ({ value: p.user_id, label: p.removed ? `${p.name} ${t('report.removed')}` : p.name }));
  const statusOptions: PlanQSelectOption[] = [axisOption(t('report.filter.status') as string), ...STATUS_KEYS
    .filter((k) => (['late', 'early', 'no_show'].includes(k) ? !!meta?.flags.fixed : k === 'outside' ? !!meta?.flags.office : true))
    .map((k) => ({ value: k, label: t(`report.status.${k}`) as string }))];

  const sortKeys = state.view === 'calendar' ? ['date_asc'] : state.view === 'ledger' ? ['date_desc', 'date_asc', 'name', 'work_desc']
    : state.group === 'user' ? ['work_desc', 'name', 'overtime_desc', 'late_desc', 'days_desc'] : ['date_desc', 'date_asc'];
  const sortValue = sortKeys.includes(state.sort) ? state.sort : sortKeys[0];
  const sortOptions: PlanQSelectOption[] = sortKeys.map((k) => ({ value: k, label: t(`report.sort.${k}`) as string }));

  const activeFilters = (deptValue ? 1 : 0) + (state.users.length ? 1 : 0) + (state.status ? 1 : 0);

  return (
    <Wrap data-testid="attn-report-toolbar">
      <Row>
        <SegmentedToggle role="group" aria-label={t('report.view.label') as string}>
          {(['summary', 'ledger', 'calendar'] as const).map((v) => (
            <SegmentedBtn key={v} type="button" $active={state.view === v} aria-pressed={state.view === v}
              data-testid={`attn-report-view-${v}`} onClick={() => setView(v)}>{t(`report.view.${v}`)}</SegmentedBtn>
          ))}
        </SegmentedToggle>
        {state.view !== 'calendar' && <SegmentedToggle role="group" aria-label={t('report.unit.label') as string}>
          {UNITS.map((u) => (
            <SegmentedBtn key={u} type="button" $active={state.unit === u} aria-pressed={state.unit === u}
              data-testid={`attn-report-unit-${u}`} onClick={() => setUnit(u)}>{t(`report.unit.${u}`)}</SegmentedBtn>
          ))}
        </SegmentedToggle>}
        <RightGroup>
          <ActionButton tone="secondary" size="sm" data-testid="attn-report-csv" onClick={onCsv} disabled={csvBusy || csvDisabled}>
            {csvBusy ? t('report.csvBusy') : t('report.csv')}
          </ActionButton>
        </RightGroup>
      </Row>
      <Row>
        {state.unit === 'range' ? (
          <RangeBox data-testid="attn-report-range">
            <SingleDateField value={state.from} onChange={(v) => setRange(v, state.to)} placeholder={t('report.from') as string} width={140} />
            <span aria-hidden>~</span>
            <SingleDateField value={state.to} onChange={(v) => setRange(state.from, v)} placeholder={t('report.to') as string} width={140} />
          </RangeBox>
        ) : (
          <PeriodNav>
            <ActionButton tone="secondary" size="sm" aria-label={t('report.prev') as string} data-testid="attn-report-prev" onClick={() => go(-1)}>‹</ActionButton>
            <PeriodLabel data-testid="attn-stats-month">{label}</PeriodLabel>
            <ActionButton tone="secondary" size="sm" aria-label={t('report.next') as string} data-testid="attn-report-next" onClick={() => go(1)}>›</ActionButton>
            <ActionButton tone="secondary" size="sm" data-testid="attn-report-today" onClick={goToday}>{t('report.today')}</ActionButton>
          </PeriodNav>
        )}
        {tooLong && <Warn role="alert">{t('report.rangeTooLong')}</Warn>}
        {csvFailed && <Warn role="alert" data-testid="attn-report-csv-failed">{t('report.csvFailed')}</Warn>}
      </Row>
      {manager && (
        <FilterBar data-testid="attn-report-filters">
          <FilterSearchSlot>
            <SearchBox value={state.q} onChange={(q) => update({ q })} size="sm" width="100%" placeholder={t('report.filter.search') as string} ariaLabel={t('report.filter.search') as string} />
          </FilterSearchSlot>
          <FilterMoreToggle open={moreOpen} onToggle={() => setMoreOpen((o) => !o)} activeCount={activeFilters} label={t('report.filter.more')} testId="attn-report-more" />
          <FilterCollapsible $open={moreOpen}>
            {(meta?.departments.length || 0) > 0 && (
              <FilterSlot width={170} testId="attn-report-dept">
                <PlanQSelect size="sm" isClearable={false} isSearchable={false} options={deptOptions}
                  value={deptOptions.find((o) => o.value === deptValue) || deptOptions[0]}
                  onChange={(o) => onDept(String((o as PlanQSelectOption | null)?.value || ''))} />
              </FilterSlot>
            )}
            <FilterSlot width={220} testId="attn-report-people">
              <PlanQSelect size="sm" isMulti isSearchable isClearable placeholder={t('report.filter.person') as string}
                options={peopleOptions}
                value={peopleOptions.filter((o) => state.users.includes(Number(o.value)))}
                onChange={(v) => update({ users: ((v || []) as readonly PlanQSelectOption[]).map((o) => Number(o.value)) })} />
            </FilterSlot>
            <FilterSlot width={160} testId="attn-report-status">
              <PlanQSelect size="sm" isClearable={false} isSearchable={false} options={statusOptions}
                value={statusOptions.find((o) => o.value === state.status) || statusOptions[0]}
                onChange={(o) => update({ status: (String((o as PlanQSelectOption | null)?.value || '') as ReportStatus | '') })} />
            </FilterSlot>
            {state.view !== 'calendar' && <FilterSlot width={170} testId="attn-report-sort">
              <PlanQSelect size="sm" isClearable={false} isSearchable={false} options={sortOptions} aria-label={t('report.sort.label') as string}
                value={sortOptions.find((o) => o.value === sortValue)}
                onChange={(o) => update({ sort: String((o as PlanQSelectOption | null)?.value || '') })} />
            </FilterSlot>}
            {activeFilters > 0 && (
              <FilterRight>
                <ActionButton tone="secondary" size="sm" data-testid="attn-report-clear" onClick={() => update({ dept: null, team: null, users: [], status: '', q: '' })}>{t('report.filter.clear')}</ActionButton>
              </FilterRight>
            )}
          </FilterCollapsible>
        </FilterBar>
      )}
      {state.view === 'summary' && (
        <Row>
          <GroupLabel>{t('report.group.label')}</GroupLabel>
          <SegmentedToggle role="group" aria-label={t('report.group.label') as string}>
            {GROUPS.map((g) => (
              <SegmentedBtn key={g} type="button" $active={state.group === g} aria-pressed={state.group === g}
                data-testid={`attn-report-group-${g}`} onClick={() => update({ group: g, sort: '' })}>{t(`report.group.${g}`)}</SegmentedBtn>
            ))}
          </SegmentedToggle>
        </Row>
      )}
    </Wrap>
  );
};

const Wrap = styled.div` display: flex; flex-direction: column; gap: 10px; margin-bottom: 12px; > ${FilterBar} { margin: 0; } `;
const Row = styled.div`
  display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0;
  /* 폰 — 알약 줄이 넘치면 가로로 흘린다(세로로 쪼개지지 않게) */
  @media (max-width: 640px) { flex-wrap: wrap; }
`;
const RightGroup = styled.div` margin-left: auto; display: inline-flex; align-items: center; gap: 8px; `;
const PeriodNav = styled.div` display: inline-flex; align-items: center; gap: 8px; `;
const PeriodLabel = styled.span` font-size: 0.875rem; font-weight: 700; color: #0F172A; font-variant-numeric: tabular-nums; white-space: nowrap; `;
const RangeBox = styled.div` display: inline-flex; align-items: center; gap: 6px; color: #64748B; flex-wrap: wrap; `;
const GroupLabel = styled.span` font-size: 0.75rem; font-weight: 600; color: #64748B; `;
const Warn = styled.span` font-size: 0.75rem; color: #B45309; `;
