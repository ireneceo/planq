// AI 업무 후보 카드 — AiTaskCreateModal(분해 모달)과 CueTaskBar(말 걸기 바) 공유.
// 한 줄 행(제목·기간·시간·담당자) + «⋯» 상세(중요도·반복·그룹·완료로 추가) + 모호한 업무명(⚠) 경고. 단일 진실 원천(DRY).
import { useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PlanQSelect from '../Common/PlanQSelect';
import SingleDateField from '../Common/SingleDateField';
import { CalendarIcon, ClockIcon } from '../Common/Icons';
// 반복 규칙 라벨은 단일 원천에서만 온다 (운영 #347 — 3벌 하드코딩 제거).
import { formatRRuleLabel } from '../../utils/recurrence';
import type { TFunction } from 'i18next';

export interface AiCandidate {
  idx: number;
  title: string;
  description?: string;
  /** null = 정하지 않음(Cue 대화 업무 묶음 — create_task 는 예상시간이 선택이다) */
  estimated_hours: number | null;
  duration_days: number;
  /** null = 날짜 없음(템플릿의 «날짜 없는 업무» — 확정해도 날짜 없이 만든다) */
  start_offset_days: number | null;
  /** null = 마감 없음(Cue 대화 업무 묶음 — 사용자가 마감을 말하지 않았으면 만들지 않는다) */
  due_offset_days: number | null;
  priority: string;
  /** 정기 루틴 — 'none' | 'daily' | 'weekly' | 'monthly'. 마감일이 첫 발생일이 된다. */
  recurrence?: string;
  /** #353 ① — AI 가 직접 낸 RRULE. 프리셋으로 표현 못 하는 규칙(평일만·말일·분기·종료조건)이 여기 온다.
   *  값이 있으면 프리셋 select 대신 규칙 라벨을 보여준다 — 없는 표현을 select 로 위장하면 저장값과 어긋난다. */
  recurrence_rule?: string | null;
  /** 서버가 규칙을 거절한 이유(FREQ 화이트리스트 등). 있으면 프리셋으로 폴백됐다는 뜻. */
  recurrence_rule_rejected?: string | null;
  /** #353 ③ — 장문 실행 지침. 저장 시 description 뒤에 이어 붙는다. */
  instruction?: string | null;
  instruction_truncated?: boolean;
  /** #353 ② — 업무그룹(워크스트림) 이름 힌트. 확정 시 서버가 이 프로젝트 그룹과 대조해 배치한다. */
  workstream_hint?: string | null;
  /** 사용자가 미리보기에서 **직접 고른** 그룹 id. 이름 힌트보다 우선한다(사람 > AI).
   *  ★ 2026-09-10 — 여태 이 값이 없어 AI 로 만든 업무가 거의 항상 "(그룹 없음)" 으로 떨어졌다.
   *    수동 추가 경로들은 전부 id 를 보내는데 AI 경로만 이름 문자열에 기대고 있었고,
   *    프로젝트에 그룹이 하나도 없으면 LLM 에게 줄 이름이 없어 힌트가 늘 비었다. */
  workstream_id?: number | null;
  /** #354 루틴 설계 — 이 업무가 속한 영역의 0-base 번호. 확정 시 이름이 아니라 **id 로 직결**한다.
   *  범위 밖이면 서버가 null 로 떨어뜨리고 area_ref_dropped 로 알린다(조용히 버리지 않는다). */
  area_ref?: number | null;
  area_ref_dropped?: boolean;
  /** #354 — 루틴 파이프라인(일간 → 주간 → 월간). depends_on_index 와 달리 여러 갈래를 갖는다. */
  pipeline_refs?: number[];
  /** #237 "완료로 추가" — 이미 끝난 일의 기록. 서버가 오늘 날짜로 넣고 반복은 끊는다(상호배타). */
  completed?: boolean;
  assignee_hint: string | null;
  assignee_name?: string | null; // #90 — LLM 이 추출한 이름 (매칭 실패 시 경고 표시용)
  /**
   * 운영 #263 — 서버가 **실제로 고른 멤버의 표시 이름**. assignee_name(LLM 추출 원문)과 다르다.
   *   화면의 멤버 목록은 맥락에 따라 좁다(프로젝트 화면 = 프로젝트 멤버만). 서버는 워크스페이스
   *   전체에서 고르므로, 그 차집합이 뽑히면 목록에서 id 로 이름을 못 찾아 `#2` 가 떴다.
   *   고른 쪽이 이름을 같이 보내 그 구멍을 없앤다.
   */
  assignee_display_name?: string | null;
  assignee_user_id: number | null;
  depends_on_index: number | null;
  // ─── 템플릿에서 온 디테일 (2026-10-29, docs/TASK_TEMPLATE_DETAIL_DESIGN.md) — 확정이 그대로 저장한다. AI 는 본문을 고치지 않는다.
  body?: string | null;
  is_milestone?: boolean;
  category?: string | null;
  vlevel?: string | null;
  security_level?: string | null;
  tag_names?: string[] | null;
  output_names?: string[] | null;
  action_items?: Array<{ kind: string; label: string; note?: string | null }> | null;
  /** 같은 목록 안 선행 업무 번호(여러 개) — 확정 때 관련 업무 연결이 된다 */
  depends_on_indexes?: number[] | null;
  vague: boolean;
  selected: boolean;
}

export interface AiCardMember { user_id: number; name: string; }
export interface AiCardWorkstream { id: number; title: string; }

// 날짜 헬퍼 (UTC 기준 — 표시용). 모달·바 공통 사용.
export function addDaysISO(baseISO: string, days: number): string {
  const d = new Date(baseISO + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function fmtMd(iso: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${Number(m[1])}/${Number(m[2])}` : iso;
}

interface Props {
  candidate: AiCandidate;
  members: AiCardMember[];
  baseDate: string;
  onChange: (patch: Partial<AiCandidate>) => void;
  /** 프로젝트가 선택돼 있는가 — 담당자 미지정 시 서버가 프로젝트 기본담당자/PM 에게 배정한다.
   *  이 값에 따라 안내 문구가 달라져야 한다 (틀린 약속 금지). */
  hasProject?: boolean;
  /** 이 프로젝트의 업무그룹(워크스트림). 목록이 있어야 **고를 수 있다** — 없으면 칩만 보인다. */
  workstreams?: AiCardWorkstream[];
  /** 힌트 이름으로 새 그룹 만들기. 만든 그룹을 돌려주면 그 자리에서 선택된다.
   *  ★ 생성은 반드시 기존 라우트(POST /api/projects/:id/workstreams)를 통한다 —
   *    여기서 새 문을 내면 그 라우트의 소속·권한 검사를 우회하게 된다. */
  onCreateGroup?: (title: string) => Promise<AiCardWorkstream | null>;
  /** 반복 선택을 숨긴다 — 그 확정 경로가 반복을 저장하지 않을 때(Cue 대화 업무 묶음). 저장 안 될 값을 약속하지 않는다. */
  hideRecurrence?: boolean;
  /** 사람이 «2번» 이라고 부를 번호(템플릿에서 고쳐 넣기 — AI 지시와 같은 번호, 1부터). 없으면 안 보인다. */
  number?: number;
  /** 한 줄로 좁게(Cue 대화 묶음) — 담당·마감은 글자로만 보이고 고치는 칸은 펼친 곳에 있다. 폰에서 추가 단추가 첫 화면에 들게. */
  compact?: boolean;
  /** 마감이 사용자가 말한 날짜가 아니라 Cue 의 제안이다 */
  dueSuggested?: boolean;
  /** 펼쳤을 때 설명 자리에 대신 그릴 것(«담당자에게 보이는 글») */
  detailExtra?: React.ReactNode;
}

// 셀렉트에서 '새로 만들기' 를 나타내는 자리표 — 실제 id 와 섞이지 않게 숫자가 아닌 값을 쓴다.
const NEW_GROUP = '__new__';

export default function AiCandidateCard({ candidate: c, members, baseDate, onChange, hasProject = false, workstreams = [], onCreateGroup, hideRecurrence = false, number, compact = false, dueSuggested = false, detailExtra }: Props) {
  const { t } = useTranslation('qtask');
  // 정기 루틴 선택지 — raw <select> 금지 규칙에 따라 PlanQSelect 로 그린다 (health-check 항목).
  // 운영 #263 — 담당자 이름 해석의 단일 규칙.
  //   ① 이 화면 멤버 목록 → ② 서버가 고르며 실어 보낸 표시 이름 → ③ 사람 말 폴백.
  //   날 id(`#2`)는 어떤 경우에도 내보내지 않는다 — 사용자에게 숫자는 아무 뜻이 없다.
  const [instrOpen, setInstrOpen] = useState(false);
  // RRULE 라벨의 기준일 — 후보는 오프셋만 들고 있으므로 baseDate + due_offset 으로 되살린다.
  const ruleAnchorDate = useMemo(() => {
    const d = new Date(`${baseDate}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return baseDate;
    d.setUTCDate(d.getUTCDate() + (c.due_offset_days || 0));
    return d.toISOString().slice(0, 10);
  }, [baseDate, c.due_offset_days]);
  // 힌트 이름이 기존 그룹과 안 맞는가 — 맞으면 만들 필요가 없다(같은 이름이 두 벌 생기는 것을 막는다).
  //   비교 규칙은 서버(routes/tasks.js matchWorkstream)와 **같아야** 한다: 공백·대소문자만 무시.
  const norm = (v: string) => v.replace(/\s+/g, '').toLowerCase();
  const hintUnmatched = !!c.workstream_hint
    && !workstreams.some((w) => norm(w.title) === norm(c.workstream_hint as string))
    && !!onCreateGroup;
  const createFromHint = async () => {
    if (!onCreateGroup || !c.workstream_hint) return;
    const made = await onCreateGroup(c.workstream_hint);
    if (made) onChange({ workstream_id: made.id });
  };
  const unknownLabel = t('ai.assigneeUnknown', '알 수 없는 담당자') as string;
  const assigneeLabel = (uid: number) =>
    members.find(m => m.user_id === uid)?.name || c.assignee_display_name || unknownLabel;
  // 서버가 고른 사람이 이 화면 목록 밖이면 옵션에도 넣는다(보이는 것 = 고를 수 있는 것).
  const assigneeOptions = useMemo(() => {
    const opts = members.map(m => ({ value: String(m.user_id), label: m.name || unknownLabel }));
    if (c.assignee_user_id && !members.some(m => m.user_id === c.assignee_user_id)) {
      opts.unshift({ value: String(c.assignee_user_id), label: c.assignee_display_name || unknownLabel });
    }
    return opts;
  }, [members, c.assignee_user_id, c.assignee_display_name, unknownLabel]);

  const recurOptions = useMemo(() => ([
    { value: 'none', label: t('ai.recurNone', '반복 없음') as string },
    { value: 'daily', label: t('ai.recurDaily', '매일') as string },
    { value: 'weekly', label: t('ai.recurWeekly', '매주') as string },
    { value: 'monthly', label: t('ai.recurMonthly', '매월') as string },
  ]), [t]);
  const startOff = c.start_offset_days ?? 0;
  const hasDue = c.due_offset_days != null && c.start_offset_days !== null;
  const dueOff = c.due_offset_days ?? 0;
  // 0 = 시작일에 마감(템플릿의 하루짜리) — 1 로 부풀리지 않는다
  const dur = Math.max(0, dueOff - startOff);
  const startDateStr = addDaysISO(baseDate, startOff);
  const dueDateStr = addDaysISO(baseDate, dueOff);

  // 2026-11-16 — 한 줄 행(Irene «업무 하나가 너무 높아 … 더 심플하게»). 기본은 제목·기간·시간·담당자 한 줄이고,
  //   중요도·반복·그룹·완료로 추가·기간 날 수는 «⋯» 로 펼친다. 기본값이 아닌 값만 작은 칩으로 줄에 남겨 «숨긴 것» 을 알린다.
  //   펼친 칸의 컨트롤은 종전 그대로다(값·저장 경로 불변) — 접어 둔 것뿐.
  const [detailOpen, setDetailOpen] = useState(false);
  const nonDefaultPriority = c.priority === 'urgent' || c.priority === 'high' || c.priority === 'low';
  const recurLabel = c.completed || hideRecurrence ? '' : (c.recurrence_rule
    ? formatRRuleLabel(c.recurrence_rule, ruleAnchorDate, t as unknown as TFunction)
    : (c.recurrence && c.recurrence !== 'none' ? (recurOptions.find(o => o.value === c.recurrence)?.label || '') : ''));
  const dateText = hasDue
    ? (compact ? fmtMd(dueDateStr) : dur === 0 ? fmtMd(startDateStr) : `${fmtMd(startDateStr)}–${fmtMd(dueDateStr)}`)
    : (c.start_offset_days === null ? t('ai.noDate', '날짜 없음') : t('ai.noDue', '마감 없음'));

  return (
    <Card $disabled={!c.selected} data-testid="ai-candidate-row">
      <CardHeader $compact={compact}>
        <Checkbox
          type="checkbox"
          checked={c.selected}
          onChange={e => onChange({ selected: e.target.checked })}
        />
        {number !== undefined && <CardNumber data-testid="ai-card-number">{number}</CardNumber>}
        <TitleInput
          value={c.title}
          onChange={e => onChange({ title: e.target.value })}
          $vague={c.vague}
          title={c.description || c.title}
        />
        {c.vague && <VagueBadge title={t('ai.vagueHint', '결과물 명사가 빠진 것 같아요. 예: "디자인" → "메인 시안 작성"') as string}>⚠</VagueBadge>}
        <RowMeta $compact={compact}>
          {c.is_milestone && <DetailChip>{t('ai.milestone', '주요')}</DetailChip>}
          {nonDefaultPriority && <PriChip $p={c.priority}>{t(`importance.${c.priority}`, c.priority) as string}</PriChip>}
          {recurLabel && <InfoChip title={c.recurrence_rule || ''}>{recurLabel}</InfoChip>}
          {c.completed && <InfoChip>{t('ai.completedChip', '완료로 추가')}</InfoChip>}
          <RowDate data-testid="ai-row-date">{dateText}</RowDate>
          {c.estimated_hours != null && <RowHours>{c.estimated_hours}h</RowHours>}
          {dueSuggested && hasDue && <InfoChip data-testid="ai-due-suggested" title={t('ai.dueSuggestedHint', '말씀하신 날짜가 아니라 Cue 가 제안한 날짜예요') as string}>{t('ai.dueSuggested', '제안')}</InfoChip>}
          {compact && <CompactWho data-testid="ai-row-who">{c.assignee_user_id ? assigneeLabel(c.assignee_user_id) : t('ai.assigneeMeShort', '나')}</CompactWho>}
          {!compact && <AssigneeInline>
            <PlanQSelect
              size="sm"
              variant="inline"
              isClearable
              placeholder={hasProject
                ? t('ai.assigneeProjectDefault', '프로젝트 기본 담당자') as string
                /* 프로젝트 없이 담당자를 비워 두면 서버가 만든 사람(나)에게 배정한다(task_actions.createTask) —
                   «미배정» 이라고 쓰면 거짓이다. */
                : t('ai.assigneeDefaultMe', '나 (기본)') as string}
              /* 운영 #263 — 목록에 없는 id 가 오면 날 id 대신 사람 말로(assigneeLabel). 서버가 고른 사람이
                 이 화면 목록 밖이면 옵션에도 끼워 넣는다(assigneeOptions) — 보이는 것 = 고를 수 있는 것. */
              value={c.assignee_user_id
                ? { value: String(c.assignee_user_id), label: assigneeLabel(c.assignee_user_id) }
                : null}
              onChange={(v) => {
                const val = (v as { value?: string })?.value;
                onChange({ assignee_user_id: val ? Number(val) : null });
              }}
              options={assigneeOptions}
            />
          </AssigneeInline>}
          <MoreBtn type="button" onClick={() => setDetailOpen(v => !v)} aria-expanded={detailOpen}
            data-testid="ai-row-more"
            aria-label={(detailOpen ? t('ai.detailHide', '상세 접기') : t('ai.detailShow', '상세 설정')) as string}
            title={(detailOpen ? t('ai.detailHide', '상세 접기') : t('ai.detailShow', '상세 설정')) as string}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              {detailOpen ? <polyline points="18 15 12 9 6 15" /> : <polyline points="6 9 12 15 18 9" />}
            </svg>
          </MoreBtn>
        </RowMeta>
      </CardHeader>
      {!c.assignee_user_id && c.assignee_name && (
        <UnmatchedWarn>
          {hasProject
            ? t('ai.assigneeUnmatchedProject', '"{{name}}" 을(를) 멤버에서 찾지 못했어요 — 담당자를 직접 선택해 주세요. 그대로 확정하면 프로젝트 기본 담당자에게 배정됩니다.', { name: c.assignee_name }) as string
            : t('ai.assigneeUnmatched', '"{{name}}" 을(를) 멤버에서 찾지 못했어요 — 담당자를 직접 선택해 주세요. 그대로 확정하면 내 업무로 만들어집니다.', { name: c.assignee_name }) as string}
        </UnmatchedWarn>
      )}
      {detailOpen && (<>
      {detailExtra ?? (c.description && <DescLine>{c.description}</DescLine>)}
      <CardMetaRow>
        {compact && (<>
          <MetaItem>
            <MetaLabel>{t('ai.assigneeShort', '담당')}</MetaLabel>
            <CompactSelect><PlanQSelect size="sm" isClearable placeholder={t('ai.assigneeDefaultMe', '나 (기본)') as string}
              value={c.assignee_user_id ? { value: String(c.assignee_user_id), label: assigneeLabel(c.assignee_user_id) } : null}
              onChange={(v) => { const val = (v as { value?: string })?.value; onChange({ assignee_user_id: val ? Number(val) : null }); }}
              options={assigneeOptions} /></CompactSelect>
          </MetaItem>
          <MetaItem>
            <MetaLabel>{t('ai.dueShort', '마감')}</MetaLabel>
            <SingleDateField size="sm" value={hasDue ? dueDateStr : ''} onChange={(d) => {
              const off = d ? Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${baseDate}T00:00:00Z`)) / 86400000) : null;
              const st = off == null ? startOff : Math.min(startOff, off);
              onChange({ due_offset_days: off, start_offset_days: st, duration_days: off == null ? 1 : Math.max(1, off - st) });
            }} />
          </MetaItem>
        </>)}
        {!compact && <MetaItem>
          <MetaIcon><CalendarIcon size={13} /></MetaIcon>
          {hasDue ? (<>
          <DateRange>{dur === 0 ? fmtMd(startDateStr) : `${fmtMd(startDateStr)} → ${fmtMd(dueDateStr)}`}</DateRange>
          <DurEdit>(
            <DurInput type="number" min={0} max={365} value={dur}
              onChange={e => {
                const newDur = Math.max(0, Number(e.target.value) || 0);
                onChange({ due_offset_days: startOff + newDur, duration_days: newDur });
              }} />
            {t('ai.itemDays', '일')})
          </DurEdit>
          </>) : <DateRange>{c.start_offset_days === null ? t('ai.noDate', '날짜 없음') : t('ai.noDue', '마감 없음')}</DateRange>}
        </MetaItem>}
        {c.body && <MetaItem><DetailChip title={String(c.body).replace(/<[^>]*>/g, ' ').slice(0, 200)}>{t('ai.hasBody', '본문 있음')}</DetailChip></MetaItem>}
        <MetaItem>
          <MetaIcon><ClockIcon size={13} /></MetaIcon>
          <DurInput type="number" min={1} max={80} value={c.estimated_hours ?? ''}
            onChange={e => onChange({ estimated_hours: e.target.value === '' ? null : (Number(e.target.value) || 1) })} />
          <Unit>h</Unit>
        </MetaItem>
        {/* #353 ⑤ 중요도 — AI 가 판단한 값을 **확정 전에 사람이 정정**하는 자리. 사람이 고친 값이 우선이다. */}
        <MetaItem>
          <MetaLabel>{t('importance.label', '중요도')}</MetaLabel>
          <PlanQSelect size="sm" isClearable
            placeholder={t('importance.unset', '미지정') as string}
            value={c.priority ? { value: c.priority, label: t(`importance.${c.priority}`, c.priority) as string } : null}
            onChange={(v) => onChange({ priority: (v as { value?: string })?.value || '' })}
            options={['urgent', 'high', 'normal', 'low'].map((k) => ({ value: k, label: t(`importance.${k}`) as string }))} />
        </MetaItem>
        {/* 정기 루틴 — 완료로 추가일 때는 감춘다(완료된 일에 다음 회차는 없다 — 서버가 null 로 끊는다). */}
        {!c.completed && !hideRecurrence && (c.recurrence_rule ? (
          /* #353 ① — 프리셋이 표현하지 못하는 규칙은 select 로 위장하지 않고 라벨 그대로(formatRRuleLabel). */
          <MetaItem>
            <RuleChip title={c.recurrence_rule}>
              {formatRRuleLabel(c.recurrence_rule, ruleAnchorDate, t as unknown as TFunction)}
              <RuleClear type="button"
                onClick={() => onChange({ recurrence_rule: null, recurrence: 'none' })}
                aria-label={t('ai.recurRuleClear', '반복 규칙 해제') as string}>×</RuleClear>
            </RuleChip>
          </MetaItem>
        ) : (
          <MetaItem>
            <RecurWrap>
              <PlanQSelect
                size="sm"
                value={recurOptions.find(o => o.value === (c.recurrence || 'none')) || recurOptions[0]}
                onChange={(v) => onChange({ recurrence: String((v as { value?: string })?.value || 'none') })}
                options={recurOptions}
                aria-label={t('ai.recurrenceLabel', '반복') as string}
              />
            </RecurWrap>
          </MetaItem>
        ))}
        {/* 업무그룹 — 여기서 고른다(프로젝트가 없으면 그룹이 존재할 수 없어 감춘다). 그룹이 없으면 힌트 칩만. */}
        {hasProject && (workstreams.length > 0 || c.workstream_hint) && (
          <MetaItem>
            <MetaIcon>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
            </MetaIcon>
            {workstreams.length > 0 ? (
              <PlanQSelect size="sm" isClearable
                placeholder={t('ai.workstreamNone', '그룹 없음') as string}
                value={(() => {
                  const w = workstreams.find((x) => x.id === c.workstream_id);
                  return w ? { value: String(w.id), label: w.title } : null;
                })()}
                onChange={(v) => {
                  const raw = (v as { value?: string })?.value;
                  if (raw === NEW_GROUP) { void createFromHint(); return; }
                  onChange({ workstream_id: raw ? Number(raw) : null });
                }}
                options={[
                  ...workstreams.map((w) => ({ value: String(w.id), label: w.title })),
                  ...(hintUnmatched ? [{ value: NEW_GROUP, label: t('ai.workstreamCreate', "'{{name}}' 새 그룹으로 만들기", { name: c.workstream_hint }) as string }] : []),
                ]} />
            ) : (
              <GroupChip title={c.workstream_hint || ''}>
                {t('ai.workstreamChip', '그룹 {{name}}', { name: c.workstream_hint })}
              </GroupChip>
            )}
          </MetaItem>
        )}
        {/* #237 — "완료로 추가". AI 가 오해했으면 사람이 여기서 정정한다. */}
        <MetaItem as="label">
          <DoneCheck
            type="checkbox"
            checked={!!c.completed}
            onChange={e => onChange({ completed: e.target.checked })}
          />
          <DoneLbl>{t('ai.completedAdd', '완료로 추가')}</DoneLbl>
        </MetaItem>
      </CardMetaRow>
      </>)}
      {/* #353 ③ — 장문 실행 지침. 접어 두되 **있다는 사실과 길이는 보이게** 한다. */}
      {c.instruction && (
        <InstrBox>
          <InstrToggle type="button" onClick={() => setInstrOpen(v => !v)} aria-expanded={instrOpen}>
            {instrOpen
              ? t('ai.instructionHide', '실행 지침 접기')
              : t('ai.instructionShow', '실행 지침 보기 ({{n}}자)', { n: c.instruction.length })}
          </InstrToggle>
          {instrOpen && <InstrBody>{c.instruction}</InstrBody>}
          {c.instruction_truncated && (
            <InstrWarn>{t('ai.instructionTruncated', '지침이 길어 일부가 잘렸어요')}</InstrWarn>
          )}
        </InstrBox>
      )}
      {c.completed && detailOpen && (
        <DoneHint>{t('ai.completedHint', '이미 끝낸 일로 오늘 날짜에 기록됩니다 — 반복은 적용되지 않아요')}</DoneHint>
      )}
    </Card>
  );
}

const RecurWrap = styled.div`min-width: 104px;`;
const RuleChip = styled.span`
  display: inline-flex; align-items: center; gap: 4px;
  font-size: 0.75rem; color: #0F766E; background: #F0FDFA;
  border: 1px solid #99F6E4; border-radius: 6px; padding: 2px 6px; max-width: 220px;
`;
const RuleClear = styled.button`
  position: relative;
  border: none; background: none; color: #0F766E; cursor: pointer;
  font-size: 0.875rem; line-height: 1; padding: 0 4px;
  /* 폰 터치 타겟 — 칩 레이아웃을 밀지 않으면서 실제로 누를 수 있는 넓이를 확보한다(반응형 원칙 2). */
  &::after {
    content: ''; position: absolute; left: 50%; top: 50%;
    width: 36px; height: 36px; transform: translate(-50%, -50%);
  }
`;
const GroupChip = styled.span`
  font-size: 0.75rem; color: #475569; background: #F1F5F9;
  border: 1px solid #E2E8F0; border-radius: 6px; padding: 2px 6px;
  max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
`;
const InstrBox = styled.div`display: flex; flex-direction: column; gap: 4px;`;
const InstrToggle = styled.button`
  align-self: flex-start; border: none; background: none; padding: 0;
  font-size: 0.75rem; color: #0F766E; cursor: pointer; text-decoration: underline;
`;
const InstrBody = styled.div`
  font-size: 0.75rem; color: #475569; white-space: pre-wrap; line-height: 1.55;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 6px;
  padding: 8px; max-height: 220px; overflow-y: auto;
`;
const InstrWarn = styled.div`font-size: 0.6875rem; color: #D97706;`;   /* Warning 600 — COLOR_GUIDE 경고 텍스트 */
const DoneCheck = styled.input`width: 15px; height: 15px; flex-shrink: 0; cursor: pointer; accent-color: #0F766E; margin: 0;`;
const DoneLbl = styled.span`font-size: 0.75rem; color: #475569; cursor: pointer;`;
const DoneHint = styled.div`font-size: 0.6875rem; color: #64748B; padding: 0 2px;`;
const Card = styled.div<{ $disabled: boolean }>`
  padding: 5px 8px 5px 10px;
  background: ${p => p.$disabled ? '#F8FAFC' : '#FFFFFF'};
  border: 1px solid ${p => p.$disabled ? '#E2E8F0' : '#CBD5E1'};
  border-radius: 8px;
  opacity: ${p => p.$disabled ? 0.6 : 1};
  display: flex; flex-direction: column; gap: 6px;
  /* 카드 폭 기준 감김 — 작업대(Q talk·Q mail 오른쪽 칸)는 화면이 넓어도 카드가 좁다 */
  container-type: inline-size;
`;
/* 폰에서는 제목이 한 줄을 다 쓰고 기간·시간·담당자가 아래 줄로 감긴다(제목이 잘려 읽히지 않는 것보다 낫다). */
const CardHeader = styled.div<{ $compact?: boolean }>`
  display: flex; align-items: center; gap: 6px;
  ${p => p.$compact ? '' : `
  @media (max-width: 640px) { flex-wrap: wrap; row-gap: 2px; }
  @container (max-width: 480px) { flex-wrap: wrap; row-gap: 2px; }`}
`;
const CompactWho = styled.span`font-size: 0.75rem; color: #475569; max-width: 64px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const CompactSelect = styled.div`min-width: 130px;`;
const RowMeta = styled.div<{ $compact?: boolean }>`
  display: flex; align-items: center; gap: 6px; flex-shrink: 0; margin-left: auto;
  ${p => p.$compact ? '' : `
  @media (max-width: 640px) { width: 100%; padding-left: 22px; gap: 4px; }
  @container (max-width: 480px) { width: 100%; padding-left: 22px; gap: 4px; }
  @container (max-width: 300px) { padding-left: 0; flex-wrap: wrap; row-gap: 2px; }`}
`;
const RowDate = styled.span`
  font-size: 0.75rem; font-weight: 600; color: #334155; white-space: nowrap; font-variant-numeric: tabular-nums;
`;
const RowHours = styled.span`
  font-size: 0.75rem; color: #64748B; white-space: nowrap; min-width: 26px; text-align: right; font-variant-numeric: tabular-nums;
`;
const InfoChip = styled.span`
  font-size: 0.6875rem; color: #475569; background: #F1F5F9; border-radius: 4px; padding: 1px 6px;
  white-space: nowrap; max-width: 140px; overflow: hidden; text-overflow: ellipsis;
`;
const PriChip = styled.span<{ $p: string }>`
  font-size: 0.6875rem; font-weight: 600; border-radius: 4px; padding: 1px 6px; white-space: nowrap; flex-shrink: 0;
  color: ${p => (p.$p === 'urgent' ? '#B91C1C' : p.$p === 'high' ? '#C2410C' : '#64748B')};
  background: ${p => (p.$p === 'urgent' ? '#FEF2F2' : p.$p === 'high' ? '#FFF7ED' : '#F1F5F9')};
`;
const MoreBtn = styled.button`
  flex-shrink: 0; width: 32px; height: 32px; display: inline-flex; align-items: center; justify-content: center;
  border: none; background: transparent; color: #94A3B8; border-radius: 6px; cursor: pointer;
  &:hover { background: #F1F5F9; color: #0F766E; }
  &[aria-expanded='true'] { color: #0F766E; background: #F0FDFA; }
  @media (max-width: 640px) { width: 36px; height: 36px; }
`;
const DescLine = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5; padding-left: 22px;`;
const Checkbox = styled.input`width: 16px; height: 16px; flex-shrink: 0; cursor: pointer;`;
const TitleInput = styled.input<{ $vague: boolean }>`
  flex: 1; min-width: 0;
  padding: 4px 6px;
  border: 1px solid transparent;
  border-radius: 4px;
  font-size: 0.875rem; font-weight: 600; color: #0F172A;
  text-overflow: ellipsis;
  background: transparent;
  ${p => p.$vague && 'background: #FEF3C7; border-color: #FCD34D;'}
  &:focus { outline: none; border-color: #14B8A6; background: #FFFFFF; }
`;
const VagueBadge = styled.span`flex-shrink: 0; font-size: 0.875rem; color: #B45309; cursor: help;`;
const UnmatchedWarn = styled.div`font-size: 0.75rem; color: #B45309; background: #FFFBEB; border-radius: 6px; padding: 6px 10px; margin: 6px 0 0; line-height: 1.4;`;
const AssigneeInline = styled.div`
  flex-shrink: 0; width: 132px;
  /* 폰 — 둘째 줄에서 남는 폭을 담당자가 가져간다(줄이 셋으로 감기지 않게) */
  @media (max-width: 640px) { flex: 1 1 auto; width: auto; min-width: 84px; }
  @container (max-width: 480px) { flex: 1 1 auto; width: auto; min-width: 84px; }
`;
const CardMetaRow = styled.div`
  display: flex; align-items: center; gap: 14px; flex-wrap: wrap;
  padding: 6px 0 2px 22px; border-top: 1px dashed #E2E8F0;
  font-size: 0.75rem; color: #475569;
`;
const MetaItem = styled.div`display: inline-flex; align-items: center; gap: 4px;`;
const MetaLabel = styled.span`color: #94A3B8; font-size: 0.75rem; flex-shrink: 0;`;
const MetaIcon = styled.span`display: inline-flex; align-items: center; color: #94A3B8; flex-shrink: 0;`;
const DateRange = styled.span`color: #0F172A; font-weight: 600;`;
const DurEdit = styled.span`display: inline-flex; align-items: center; gap: 2px; color: #94A3B8; font-size: 0.6875rem;`;
const DurInput = styled.input`
  width: 38px; padding: 1px 3px;
  border: 1px solid #E2E8F0; border-radius: 4px;
  font-size: 0.6875rem; text-align: right;
  &:focus { outline: none; border-color: #14B8A6; }
`;
const Unit = styled.span`color: #94A3B8; font-size: 0.6875rem;`;
const DetailChip = styled.span`
  font-size: 0.6875rem; font-weight: 600; color: #0F766E; background: #F0FDFA;
  border-radius: 4px; padding: 1px 6px; white-space: nowrap; flex-shrink: 0;
`;
const CardNumber = styled.span`
  flex-shrink: 0; min-width: 22px; padding: 0 4px; text-align: center;
  font-size: 0.6875rem; font-weight: 700; color: #0F766E; background: #F0FDFA; border-radius: 4px;
`;
