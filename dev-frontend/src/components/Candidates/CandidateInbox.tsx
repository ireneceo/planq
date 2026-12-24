// «확인 필요 > 업무 후보» 갈래 — 내가 정리할 업무 후보 (2-C · docs/ai-work-automation/PHASE2_2C_CANDIDATES_DESIGN.md R10)
//
//   ★ 목록 = GET /api/task-candidates?scope=mine — 확인 필요 todo 의 candidateCount 와 **같은 서버 함수**(candidateAccess.mineFor).
//     화면에서 다시 세지 않는다(배지 계약 · .claude/rules/badges.md).
//   ★ 카드는 공용 TaskCandidateCard(Q talk·Q mail·Q note 와 같은 것) — 출처 줄·사유 메뉴만 얹는다.
//   ★ 대표·관리자만 [전체 보기](남이 정리할 후보까지 — 단 대표도 볼 수 없는 출처의 후보는 서버가 뺀다).
//   ★ 실시간: candidate:new / candidate:updated / inbox:refresh 소켓 + 같은 탭 inbox:refresh + 화면 복귀(§16).
import CueStar from '../Common/CueStar';
import { useCueHandoff } from '../../hooks/useCueHandoff';
import { useCueAgentEnabled } from '../../hooks/useCueAgentEnabled';
import { CueCandidateBar } from '../CueAgent/lazy';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import TaskCandidateCard from '../Common/TaskCandidateCard';
import CandidateMergeBar from '../Common/CandidateMergeBar';
import CandidateBulkActions from './CandidateBulkActions';
import type { BulkOutcome } from './CandidateBulkActions';
import type { CandidateMember, RegisterOverrides, RejectReason } from '../Common/TaskCandidateCard';
import EmptyState from '../Common/EmptyState';
import { SegmentedToggle, SegmentedBtn } from '../Common/segmentedToggle';
import { onSocket } from '../../services/socket';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';

export interface InboxCandidate {
  id: number;
  title: string;
  description: string | null;
  source: 'chat' | 'mail' | 'note' | 'chatfile' | 'project';
  source_label: string | null;
  project_name: string | null;
  conversation_id: number | null;
  email_thread_id: number | null;
  qnote_session_id: number | null;
  source_file_id?: number | null;   // 대화 내보내기 파일 후보(2026-12-17) — 뽑은 사람만 본다
  project_id: number | null;
  business_id?: number | null;
  bundle_key?: string | null;
  bundle_title?: string | null;
  extracted_at: string;
  guessed_due_date: string | null;
  guessed_assignee: { id: number; name: string | null } | null;
  similar_task_id: number | null;
  similar_task: { id: number; title: string; status: string } | null;
  can_act: boolean;
  mine: boolean;
  triage_owner_names: string[];
  status: 'pending';
  /** 자동으로 뽑혔으면 그 자동 설정(대화방·메일함) — 사람이 뽑았으면 null (서버 candidateAccess.autoSourceOf) */
  auto_source?: AutoSource | null;
  /** Cue 에이전트 표시 칸(서버 candidateView — 꺼지면 키가 없다) */
  cue_suggestion?: { opinion: string | null; user_id: number; user_name: string | null } | null;
  author_kind?: 'client';
}

export interface AutoSource {
  kind: 'chat' | 'mail';
  id: number;
  name: string | null;
  auto_on: boolean;
  scope: 'off' | 'reply_needed' | 'recommended' | null;
  personal?: boolean;
  can_change: boolean;
}

// 자동 설정이 사는 화면 — 여기서 바꾼 값과 같은 칸이다(대화방 오른쪽 패널 «업무 자동 추출» · 메일 계정 설정 «업무 자동 추출»)
function settingLink(a: AutoSource): string {
  if (a.kind === 'chat') return `/talk?conv=${a.id}`;
  return a.personal ? '/business/settings/mail-accounts?scope=personal' : '/business/settings/mail-accounts';
}

interface Props {
  businessId: number;
  myUserId: number;
  canSeeAll: boolean;          // 대표·관리자
  members: CandidateMember[];
  onRegistered?: (taskId: number) => void;
  /** [상세보기] — 등록한 업무를 오른쪽 패널로 연다(등록만으로는 열지 않는다 · 2026-12-14 Irene) */
  onOpenTask?: (taskId: number) => void;
  /** 확인 필요 갈래 토글 — 범위 토글과 같은 줄 왼쪽에 둔다(2026-12-08 Irene «필터처럼 한 줄») */
  leading?: React.ReactNode;
}

// 합치기는 같은 출처끼리만(서버 task_extractor.candidateSourceKey 와 같은 규칙 — 다르면 서버가 mixed_sources 400)
function sourceKey(c: InboxCandidate): string | null {
  if (c.email_thread_id) return `mail:${c.email_thread_id}`;
  if (c.qnote_session_id) return c.business_id ? `note:${c.business_id}:${c.qnote_session_id}` : null;
  if (c.source_file_id) return c.business_id ? `file:${c.business_id}:${c.source_file_id}` : null;
  if (c.conversation_id) return `conv:${c.conversation_id}:${c.project_id || 0}`;
  if (c.project_id) return `proj:${c.project_id}`;
  return null;
}

function sourceLink(c: InboxCandidate): string | null {
  if (c.source === 'chat' && c.conversation_id) return `/talk?conv=${c.conversation_id}`;
  if (c.source === 'mail' && c.email_thread_id) return `/mail?thread=${c.email_thread_id}`;
  if (c.source === 'note' && c.qnote_session_id) return `/notes?session=${c.qnote_session_id}`;
  if (c.source === 'chatfile' && c.source_file_id) return `/files?file=${c.source_file_id}`;
  if (c.project_id) return `/projects/p/${c.project_id}`;
  return null;
}

const CandidateInbox: React.FC<Props> = ({ businessId, myUserId, canSeeAll, members, onRegistered, onOpenTask, leading }) => {
  const cueAgentOn = useCueAgentEnabled();
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [items, setItems] = useState<InboxCandidate[] | null>(null);
  const [counts, setCounts] = useState<{ mine: number; all: number }>({ mine: 0, all: 0 });
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string; action?: { label: string; run: () => void; testId: string } } | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  // 체크해서 한꺼번에 정리(2026-12-14) — 처리할 수 있는 후보(can_act)만 고른다
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const noticeTimer = useRef<number | undefined>(undefined);

  const say = useCallback((tone: 'ok' | 'err', text: string, action?: { label: string; run: () => void; testId: string }) => {
    setNotice({ tone, text, action });
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), action ? 12000 : 6000);
  }, []);
  const openTaskAction = (taskId: number) => (onOpenTask ? {
    label: t('candidate.openDetail', { defaultValue: '상세보기' }) as string,
    run: () => { setNotice(null); onOpenTask(taskId); },
    testId: 'candidate-open-detail',
  } : undefined);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const r = await apiFetch(`/api/task-candidates?business_id=${businessId}&scope=${scope}`);
      const j = await r.json();
      if (!r.ok || !j.success) throw new Error(j.message || 'load_failed');
      setItems(j.data.items);
      setCounts({ mine: j.data.mine_count, all: j.data.all_count });
      setLoadErr(false);
    } catch {
      // 실패는 0건이 아니다 — 직전 목록을 그대로 두고 다시 시도를 보인다(R10)
      setLoadErr(true);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [businessId, scope]);

  useEffect(() => { load(); }, [load]);

  // 실시간(§16) — 250ms 합치기
  useEffect(() => {
    let pending: number | null = null;
    const reload = () => {
      if (pending) return;
      pending = window.setTimeout(() => { pending = null; load(true); }, 250);
    };
    const offs = [onSocket('candidate:new', reload), onSocket('candidate:updated', reload), onSocket('inbox:refresh', reload)];
    window.addEventListener('inbox:refresh', reload);
    return () => {
      if (pending) window.clearTimeout(pending);
      window.removeEventListener('inbox:refresh', reload);
      offs.forEach((off) => off());
    };
  }, [load]);
  useVisibilityRefresh(useCallback(() => { load(true); }, [load]));

  // 처리 뒤 — 카드를 바로 빼고(낙관) 사이드바 숫자도 같은 탭에서 즉시 다시 센다
  const drop = (id: number) => {
    setItems((prev) => (prev ? prev.filter((c) => c.id !== id) : prev));
    window.dispatchEvent(new CustomEvent('inbox:refresh'));
  };

  const actionable = useMemo(() => (items || []).filter((c) => c.can_act), [items]);
  // 목록에서 빠진 후보는 선택에서도 뺀다(남이 처리·실시간 갱신)
  useEffect(() => {
    setSelectedIds((prev) => {
      const next = prev.filter((id) => actionable.some((c) => c.id === id));
      return next.length === prev.length ? prev : next;
    });
  }, [actionable]);
  useEffect(() => { setSelectedIds([]); }, [scope]);
  const selectedRows = actionable.filter((c) => selectedIds.includes(c.id));
  const allSelected = actionable.length > 0 && selectedRows.length === actionable.length;
  const toggleSelect = (id: number) => setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const mergeBlocked = selectedRows.length >= 2 && new Set(selectedRows.map(sourceKey)).size !== 1
    ? t('candidate.bulk.mixedSources', { defaultValue: '같은 대화·메일·회의에서 나온 후보끼리만 합칠 수 있어요' }) as string
    : null;

  const onBulkFinished = (kind: 'reject' | 'delete' | 'register', out: BulkOutcome) => {
    const gone = [...out.done, ...out.gone];
    setItems((prev) => (prev ? prev.filter((c) => !gone.includes(c.id)) : prev));
    setSelectedIds((prev) => prev.filter((id) => !gone.includes(id)));
    window.dispatchEvent(new CustomEvent('inbox:refresh'));
    if (out.failed.length) {
      say('err', t('candidate.bulk.partialFail', { done: out.done.length, failed: out.failed.length, defaultValue: '{{done}}개 처리 · {{failed}}개는 처리하지 못했어요(선택에 남겨 뒀어요)' }) as string);
    } else {
      say('ok', kind === 'delete'
        ? t('candidate.bulk.quickDeleted', { count: out.done.length, defaultValue: '{{count}}개를 삭제했어요' }) as string
        : kind === 'reject'
        ? t('candidate.bulk.rejected', { count: out.done.length, defaultValue: '{{count}}개를 버렸어요' }) as string
        : t('candidate.bulk.registered', { count: out.done.length, defaultValue: '{{count}}개를 업무로 등록했어요' }) as string);
    }
  };

  const act = async (id: number, path: string, body: unknown, okText: string | null, after?: (j: { data?: { task?: { id: number } } }) => void) => {
    if (busyId) return;
    setBusyId(id);
    try {
      // ★ Content-Type 을 꼭 싣는다 — apiFetch 는 붙이지 않아 text/plain 으로 가면 서버가 몸통을 못 읽는다
      //   (2026-12-14 실측: 이 갈래의 [버리기] 가 늘 invalid_reason 400 · [등록] 은 고친 제목·담당·기간을 버리고 추정값으로 등록됐다)
      const r = await apiFetch(`/api/task-candidates/${id}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      // 합칠 업무가 사라진 404 는 후보가 아직 남아 있다 — 카드를 빼지 않고 목록을 다시 읽어 «비슷한 업무» 줄만 걷는다(Fable 비차단 3)
      if (r.status === 404 && j?.message === 'target_task_not_found') {
        say('err', t('candidate.failSave', { defaultValue: '처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.' }) as string);
        load(true);
        return;
      }
      if (r.status === 409 || r.status === 404) {
        drop(id);
        say('ok', t('candidate.takenByOther', { defaultValue: '다른 사람이 먼저 처리했어요' }) as string);
        return;
      }
      if (!r.ok || !j.success) {
        // 실패는 카드를 남긴다(R10) — 무엇이 안 됐는지 말한다
        say('err', r.status === 403
          ? t('candidate.failForbidden', { defaultValue: '이 후보를 처리할 권한이 없어요.' }) as string
          : t('candidate.failSave', { defaultValue: '처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.' }) as string);
        return;
      }
      drop(id);
      if (okText) say('ok', okText);
      after?.(j);
    } catch {
      say('err', t('candidate.failSave', { defaultValue: '처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.' }) as string);
    } finally {
      setBusyId(null);
    }
  };

  // 등록 = 바로 끝(카드가 빠지고 «등록했어요 [상세보기]») — 패널은 [상세보기] 를 눌렀을 때만 연다(2026-12-14 Irene)
  const onRegister = (id: number, o: RegisterOverrides) => act(id, 'register', o, null, (j) => {
    const taskId = j.data?.task?.id;
    say('ok', t('candidate.registeredOne', { defaultValue: '업무로 등록했어요' }) as string, taskId ? openTaskAction(taskId) : undefined);
    if (taskId) onRegistered?.(taskId);
  });
  const onReject = (id: number, reason: RejectReason) => act(id, 'reject', { reason }, null);
  // 맡기기 창이 후보를 업무로 등록한 순간 — 맡기기가 뒤에 실패해도 업무는 만들어졌으니 카드는 뺀다(창이 이어서 말한다)
  const cueHandoff = useCueHandoff(businessId, { onRegistered: (cid, taskId) => {
    drop(cid);
    say('ok', t('candidate.registeredOne', { defaultValue: '업무로 등록했어요' }) as string, openTaskAction(taskId));
    onRegistered?.(taskId);
  } });
  // 휴지통 아이콘 — 사유 묻지 않고 바로 버린다(사유 «기타»). 버린 후보는 «이전 후보 보기» 에 기록으로 남는다.
  const onQuickDelete = (id: number) => act(id, 'reject', { reason: 'other' },
    t('candidate.quickDeleted', { defaultValue: '후보를 삭제했어요' }) as string);

  // 자동 → 수동 — 원래 설정 화면과 같은 문으로 그 설정 자체를 바꾼다(여기만의 사본을 두지 않는다 = 동기화)
  // autosave-exempt: 액션 버튼(누른 한 번이 곧 결과 — 같은 줄에 «되돌리기»)
  const [switching, setSwitching] = useState<string | null>(null);
  const setAuto = async (a: AutoSource, on: boolean, prevScope?: AutoSource['scope']) => {
    const key = `${a.kind}:${a.id}`;
    if (switching) return;
    setSwitching(key);
    try {
      const nextScope = on ? (prevScope && prevScope !== 'off' ? prevScope : 'reply_needed') : 'off';
      const r = a.kind === 'chat'
        ? await apiFetch(`/api/projects/conversations/${a.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ auto_extract_enabled: on }) })
        : await apiFetch(`/api/businesses/${businessId}/email-accounts/${a.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ auto_extract_scope: nextScope }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j?.success === false) {
        say('err', r.status === 403
          ? t('candidate.auto.forbidden', { defaultValue: '이 설정을 바꿀 권한이 없어요.' }) as string
          : t('candidate.failSave', { defaultValue: '처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.' }) as string);
        return;
      }
      // 같은 설정에서 나온 후보 줄을 한꺼번에 고친다
      setItems((prev) => (prev ? prev.map((c) => (c.auto_source && c.auto_source.kind === a.kind && c.auto_source.id === a.id
        ? { ...c, auto_source: { ...c.auto_source, auto_on: on, scope: a.kind === 'mail' ? nextScope : null } } : c)) : prev));
      const where = a.name || '';
      say('ok', on
        ? t('candidate.auto.turnedOn', { defaultValue: '«{{where}}» 업무 자동 추출을 다시 켰어요', where }) as string
        : t(a.kind === 'chat' ? 'candidate.auto.turnedOffChat' : 'candidate.auto.turnedOffMail', { where }) as string,
      on ? undefined : {
        label: t('candidate.auto.undo', { defaultValue: '되돌리기' }) as string,
        run: () => { setNotice(null); setAuto({ ...a, auto_on: false }, true, a.scope); },
        testId: 'candidate-auto-undo',
      });
    } catch {
      say('err', t('candidate.failSave', { defaultValue: '처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.' }) as string);
    } finally {
      setSwitching(null);
    }
  };
  const onMerge = (id: number) => {
    const c = items?.find((x) => x.id === id);
    if (!c?.similar_task) return;
    act(id, 'merge-into', { task_id: c.similar_task.id },
      t('candidate.mergedAsComment', { defaultValue: '기존 업무에 댓글로 붙였어요' }) as string);
  };

  const ageText = (iso: string) => {
    const days = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
    return days === 0 ? t('candidate.ageToday', { defaultValue: '오늘' }) as string
      : t('candidate.ageDays', { defaultValue: '{{n}}일 전', n: days }) as string;
  };

  return (
    <Wrap data-testid="candidate-inbox">
      {(leading || canSeeAll) && (
        <ScopeRow>
          {leading}
          {canSeeAll && (
            <>
              {leading && <ScopeDivider aria-hidden="true" />}
              <SegmentedToggle role="tablist" aria-label={t('candidate.scopeLabel', { defaultValue: '정리 범위' }) as string}>
                <ScopeBtn type="button" role="tab" aria-selected={scope === 'mine'} $active={scope === 'mine'}
                  data-testid="candidate-scope-mine" onClick={() => setScope('mine')}>
                  {t('candidate.scopeMine', { defaultValue: '내가 정리할 것' }) as string}<ScopeCount>{counts.mine}</ScopeCount>
                </ScopeBtn>
                <ScopeBtn type="button" role="tab" aria-selected={scope === 'all'} $active={scope === 'all'}
                  data-testid="candidate-scope-all" onClick={() => setScope('all')}>
                  {t('candidate.showAll', { defaultValue: '전체 보기' }) as string}<ScopeCount>{counts.all}</ScopeCount>
                </ScopeBtn>
              </SegmentedToggle>
            </>
          )}
        </ScopeRow>
      )}
      {notice && (
        <Notice $tone={notice.tone} role="status" data-testid="candidate-notice">
          <NoticeText>{notice.text}</NoticeText>
          {notice.action && (
            <RetryBtn type="button" data-testid={notice.action.testId} onClick={notice.action.run}>{notice.action.label}</RetryBtn>
          )}
        </Notice>
      )}
      {loadErr && (
        <Notice $tone="err" role="alert">
          {t('candidate.loadFail', { defaultValue: '업무 후보를 불러오지 못했어요.' }) as string}
          <RetryBtn type="button" onClick={() => load()}>{t('candidate.retry', { defaultValue: '다시 시도' }) as string}</RetryBtn>
        </Notice>
      )}
      {loading && !items ? (
        <SkeletonList aria-busy="true">{[0, 1, 2].map((i) => <SkeletonCard key={i} />)}</SkeletonList>
      ) : items && items.length === 0 && !loadErr ? (
        <EmptyState title={t('candidate.emptyInbox', { defaultValue: '정리할 업무 후보가 없어요' }) as string}
          description={t('candidate.emptyInboxDesc', { defaultValue: '대화·메일·회의에서 업무로 보이는 말이 나오면 여기에 모여요.' }) as string} />
      ) : (
        <List>
          {actionable.length > 0 && (
            <SelectAllRow>
              <SelectAllLabel>
                <input type="checkbox" data-testid="candidate-select-all" checked={allSelected}
                  onChange={() => setSelectedIds(allSelected ? [] : actionable.map((c) => c.id))} />
                {t('candidate.bulk.selectAll', { count: actionable.length, defaultValue: '전체 선택 ({{count}})' }) as string}
              </SelectAllLabel>
            </SelectAllRow>
          )}
          <CandidateMergeBar
            candidates={actionable.map((c) => ({
              id: c.id, title: c.title, description: c.description, status: 'pending' as const,
              guessed_assignee: c.guessed_assignee ? { user_id: c.guessed_assignee.id, name: c.guessed_assignee.name || '' } : null,
              guessed_due_date: c.guessed_due_date, bundle_key: c.bundle_key ?? null, bundle_title: c.bundle_title ?? null,
            }))}
            selectedIds={selectedIds}
            onChangeSelected={setSelectedIds}
            members={members}
            mergeBlockedReason={mergeBlocked}
            extraActions={<CandidateBulkActions selected={selectedRows} members={members} onFinished={onBulkFinished} />}
            onMerged={(ids, r) => {
              setItems((prev) => (prev ? prev.filter((c) => !ids.includes(c.id)) : prev));
              window.dispatchEvent(new CustomEvent('inbox:refresh'));
              say('ok', t('candidate.bulk.merged', { count: ids.length, defaultValue: '후보 {{count}}개를 업무 하나로 만들었어요' }) as string,
                r?.task?.id ? openTaskAction(r.task.id) : undefined);
              if (r?.task?.id) onRegistered?.(r.task.id);
            }}
          />
          {(items || []).map((c) => {
            const link = sourceLink(c);
            const srcName = t(`candidate.source.${c.source}`, { defaultValue: { chat: '대화', mail: '메일', note: '회의', chatfile: '대화 파일', project: '프로젝트' }[c.source] }) as string;
            const where = c.source_label || c.project_name;
            return (
              <TaskCandidateCard
                key={c.id}
                candidate={{
                  id: c.id, title: c.title, description: c.description,
                  guessed_assignee: c.guessed_assignee ? { user_id: c.guessed_assignee.id, name: c.guessed_assignee.name || '' } : null,
                  guessed_due_date: c.guessed_due_date, similar_task_id: c.similar_task_id, status: 'pending',
                }}
                members={members}
                myUserId={myUserId}
                busy={busyId === c.id}
                canAct={c.can_act}
                selected={selectedIds.includes(c.id)}
                onToggleSelect={c.can_act ? toggleSelect : undefined}
                similarTitle={c.similar_task ? c.similar_task.title : (c.similar_task_id ? null : undefined)}
                onRegister={onRegister}
                onMerge={c.similar_task ? onMerge : undefined}
                onReject={() => undefined}
                onRejectReason={onReject}
                onQuickDelete={onQuickDelete}
                header={(<>
                  <SourceLine>
                    <SourceChip>{srcName}</SourceChip>
                    {where && <SourceWhere title={where}>{where}</SourceWhere>}
                    <Age>{ageText(c.extracted_at)}</Age>
                    {!c.mine && c.triage_owner_names.length > 0 && (
                      <Owner>{t('candidate.triagedBy', { defaultValue: '정리: {{name}}', name: c.triage_owner_names.join(', ') }) as string}</Owner>
                    )}
                    {link && (
                      <ViewSource type="button" data-testid="candidate-view-source" onClick={() => navigate(link)}>
                        {t('candidate.viewSource', { defaultValue: '원문 보기' }) as string}
                      </ViewSource>
                    )}
                  </SourceLine>
                  {c.can_act && cueHandoff.canCandidate && (
                    <HandoffBtn type="button" data-testid="candidate-cue-handoff" disabled={busyId === c.id} onClick={() => cueHandoff.openCandidate(c)}>
                      <CueStar size={11} />{t('rowAction.cueDelegate')}
                    </HandoffBtn>
                  )}
                  {cueAgentOn && (
                    <CueCandidateBar candidateId={c.id} title={c.title} myUserId={myUserId} canAct={c.can_act}
                      suggestion={c.cue_suggestion || null} fromClient={c.author_kind === 'client'}
                      onDone={(id, n, taskId) => { drop(id); say(n.tone, n.text, n.action); onRegistered?.(taskId); }} />
                  )}
                  {c.auto_source && (() => {
                    const a = c.auto_source;
                    const mode = a.kind === 'mail' && a.scope && a.scope !== 'off'
                      ? t(`candidate.auto.scope.${a.scope}`) as string
                      : '';
                    return (
                      <AutoLine data-testid="candidate-auto-line">
                        <AutoChip $on={a.auto_on}>
                          {a.auto_on
                            ? t('candidate.auto.chipOn', { defaultValue: '자동' }) as string
                            : t('candidate.auto.chipOff', { defaultValue: '지금은 수동' }) as string}
                        </AutoChip>
                        <AutoText title={a.name || ''}>
                          {t(a.kind === 'chat' ? 'candidate.auto.fromChat' : 'candidate.auto.fromMail', { where: a.name || '' }) as string}
                          {mode && ` · ${mode}`}
                        </AutoText>
                        <AutoActions>
                          {a.auto_on && a.can_change && (
                            <AutoBtn type="button" data-testid="candidate-auto-off" disabled={switching === `${a.kind}:${a.id}`}
                              onClick={() => setAuto(a, false)}>
                              {t('candidate.auto.toManual', { defaultValue: '수동으로 바꾸기' }) as string}
                            </AutoBtn>
                          )}
                          {!a.auto_on && a.can_change && (
                            <AutoBtn type="button" data-testid="candidate-auto-on" disabled={switching === `${a.kind}:${a.id}`}
                              onClick={() => setAuto(a, true, a.scope)}>
                              {t('candidate.auto.toAuto', { defaultValue: '자동으로 다시 켜기' }) as string}
                            </AutoBtn>
                          )}
                          <ViewSource type="button" data-testid="candidate-auto-setting" style={{ marginLeft: 0 }} onClick={() => navigate(settingLink(a))}>
                            {t('candidate.auto.openSetting', { defaultValue: '설정 보기' }) as string}
                          </ViewSource>
                        </AutoActions>
                      </AutoLine>
                    );
                  })()}
                </>)}
              />
            );
          })}
        </List>
      )}
      {cueHandoff.dialog}
    </Wrap>
  );
};

const HandoffBtn = styled.button`
  align-self: flex-start; display: inline-flex; align-items: center; gap: 4px; min-height: 32px; padding: 0 10px; margin: 4px 0 2px;
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px; color: #0F766E; font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { background: #F0FDFA; border-color: #99F6E4; } &:disabled { opacity: 0.6; cursor: default; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 1px; }
  @media (max-width: 640px) { min-height: 44px; }
`;

export default CandidateInbox;

// 정리 범위 토글도 카드 열(760)에 맞춘다 — 넓은 폭에서 토글만 화면 오른쪽 끝에 떨어져 있었다(1440 실측)
const Wrap = styled.div`display: flex; flex-direction: column; gap: 12px; max-width: 760px;`;
// 갈래 토글(leading) + 범위 토글 한 줄 — 같은 알약 두 개를 왼쪽부터 잇는다(오른쪽 끝으로 밀지 않는다).
// 폰은 줄마다 전체 폭 50/50 · 터치 44(R10) — TodoPage SegRow 와 같은 값.
const ScopeRow = styled.div`
  display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
  @media (max-width: 640px) {
    & > div { width: 100%; height: 44px; }
  }
`;
const ScopeDivider = styled.span`
  width: 1px; height: 1.25rem;   /* 장식 구분선(컨트롤 아님) — 20px */ background: #E2E8F0; flex-shrink: 0;
  @media (max-width: 640px) { display: none; }
`;
const ScopeBtn = styled(SegmentedBtn)`
  gap: 6px;
  @media (max-width: 640px) { flex: 1 1 0; }
`;
const ScopeCount = styled.span`
  font-variant-numeric: tabular-nums; font-weight: 700; color: inherit; opacity: 0.85;
`;
const List = styled.div`display: flex; flex-direction: column; max-width: 760px;`;
const SelectAllRow = styled.div`display: flex; align-items: center; margin-bottom: 8px;`;
const SelectAllLabel = styled.label`
  display: inline-flex; align-items: center; gap: 8px; font-size: 0.75rem; font-weight: 600; color: #475569; cursor: pointer;
  & > input { margin: 0; accent-color: #14B8A6; transform: scale(1.15); cursor: pointer; }
  @media (max-width: 640px) { min-height: 44px; }
`;
const SourceLine = styled.div`
  display: flex; align-items: center; gap: 8px; min-width: 0; flex-wrap: wrap;
  font-size: 0.75rem; color: #64748B;
`;
const SourceChip = styled.span`
  flex-shrink: 0; font-size: 0.6875rem; font-weight: 700; color: #0F766E;
  background: #F0FDFA; border-radius: 999px; padding: 2px 8px;
`;
const SourceWhere = styled.span`
  min-width: 0; max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #334155; font-weight: 600;
`;
const Age = styled.span`flex-shrink: 0; color: #94A3B8;`;
const Owner = styled.span`flex-shrink: 0; color: #64748B;`;
const ViewSource = styled.button`
  margin-left: auto; flex-shrink: 0; background: none; border: none; padding: 4px 0;
  font-size: 0.75rem; font-weight: 600; color: #0F766E; cursor: pointer;
  &:hover { text-decoration: underline; }
  @media (max-width: 640px) { min-height: 44px; }
`;
const AutoLine = styled.div`
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0;
  font-size: 0.75rem; color: #64748B; margin-top: -4px;
`;
const AutoChip = styled.span<{ $on: boolean }>`
  flex-shrink: 0; font-size: 0.6875rem; font-weight: 700; border-radius: 999px; padding: 2px 8px;
  color: ${(p) => (p.$on ? '#7C3AED' : '#64748B')}; background: ${(p) => (p.$on ? '#F5F3FF' : '#F1F5F9')};
`;
const AutoText = styled.span`min-width: 0; flex: 1 1 200px; overflow-wrap: anywhere; line-height: 1.4;`;
const AutoActions = styled.span`display: inline-flex; align-items: center; gap: 12px; flex-shrink: 0; margin-left: auto;`;
const AutoBtn = styled.button`
  flex-shrink: 0; background: #FFFFFF; border: 1px solid #CBD5E1; border-radius: 6px; padding: 4px 10px;
  font-size: 0.75rem; font-weight: 600; color: #334155; cursor: pointer;
  &:hover:not(:disabled) { background: #F8FAFC; } &:disabled { opacity: 0.5; cursor: not-allowed; }
  @media (max-width: 640px) { min-height: 44px; }
`;
const NoticeText = styled.span`flex: 1 1 200px; min-width: 0;`;
const Notice = styled.div<{ $tone: 'ok' | 'err' }>`
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 10px 14px; border-radius: 8px; font-size: 0.8125rem;
  background: ${(p) => (p.$tone === 'err' ? '#FEF2F2' : '#F0FDFA')};
  color: ${(p) => (p.$tone === 'err' ? '#B91C1C' : '#0F766E')};
  border: 1px solid ${(p) => (p.$tone === 'err' ? '#FECACA' : '#CCFBF1')};
`;
const RetryBtn = styled.button`
  background: #FFFFFF; border: 1px solid #CBD5E1; border-radius: 6px; padding: 4px 10px;
  font-size: 0.75rem; font-weight: 600; color: #334155; cursor: pointer;
`;
const SkeletonList = styled.div`display: flex; flex-direction: column; gap: 10px; max-width: 760px;`;
const SkeletonCard = styled.div`
  height: 132px; border-radius: 10px; background: linear-gradient(90deg, #F1F5F9 25%, #E2E8F0 50%, #F1F5F9 75%);
  background-size: 200% 100%; animation: pqcandsk 1.2s ease-in-out infinite;
  @keyframes pqcandsk { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
`;
