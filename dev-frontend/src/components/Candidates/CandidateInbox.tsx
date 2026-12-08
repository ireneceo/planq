// «확인 필요 > 업무 후보» 갈래 — 내가 정리할 업무 후보 (2-C · docs/ai-work-automation/PHASE2_2C_CANDIDATES_DESIGN.md R10)
//
//   ★ 목록 = GET /api/task-candidates?scope=mine — 확인 필요 todo 의 candidateCount 와 **같은 서버 함수**(candidateAccess.mineFor).
//     화면에서 다시 세지 않는다(배지 계약 · .claude/rules/badges.md).
//   ★ 카드는 공용 TaskCandidateCard(Q talk·Q mail·Q note 와 같은 것) — 출처 줄·사유 메뉴만 얹는다.
//   ★ 대표·관리자만 [전체 보기](남이 정리할 후보까지 — 단 대표도 볼 수 없는 출처의 후보는 서버가 뺀다).
//   ★ 실시간: candidate:new / candidate:updated / inbox:refresh 소켓 + 같은 탭 inbox:refresh + 화면 복귀(§16).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import TaskCandidateCard from '../Common/TaskCandidateCard';
import type { CandidateMember, RegisterOverrides, RejectReason } from '../Common/TaskCandidateCard';
import EmptyState from '../Common/EmptyState';
import { SegmentedToggle, SegmentedBtn } from '../Common/segmentedToggle';
import { onSocket } from '../../services/socket';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';

export interface InboxCandidate {
  id: number;
  title: string;
  description: string | null;
  source: 'chat' | 'mail' | 'note' | 'project';
  source_label: string | null;
  project_name: string | null;
  conversation_id: number | null;
  email_thread_id: number | null;
  qnote_session_id: number | null;
  project_id: number | null;
  extracted_at: string;
  guessed_due_date: string | null;
  guessed_assignee: { id: number; name: string | null } | null;
  similar_task_id: number | null;
  similar_task: { id: number; title: string; status: string } | null;
  can_act: boolean;
  mine: boolean;
  triage_owner_names: string[];
  status: 'pending';
}

interface Props {
  businessId: number;
  myUserId: number;
  canSeeAll: boolean;          // 대표·관리자
  members: CandidateMember[];
  onRegistered?: (taskId: number) => void;
  /** 확인 필요 갈래 토글 — 범위 토글과 같은 줄 왼쪽에 둔다(2026-12-08 Irene «필터처럼 한 줄») */
  leading?: React.ReactNode;
}

function sourceLink(c: InboxCandidate): string | null {
  if (c.source === 'chat' && c.conversation_id) return `/talk?conv=${c.conversation_id}`;
  if (c.source === 'mail' && c.email_thread_id) return `/mail?thread=${c.email_thread_id}`;
  if (c.source === 'note' && c.qnote_session_id) return `/notes?session=${c.qnote_session_id}`;
  if (c.project_id) return `/projects/p/${c.project_id}`;
  return null;
}

const CandidateInbox: React.FC<Props> = ({ businessId, myUserId, canSeeAll, members, onRegistered, leading }) => {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [items, setItems] = useState<InboxCandidate[] | null>(null);
  const [counts, setCounts] = useState<{ mine: number; all: number }>({ mine: 0, all: 0 });
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const noticeTimer = useRef<number | undefined>(undefined);

  const say = useCallback((tone: 'ok' | 'err', text: string) => {
    setNotice({ tone, text });
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 6000);
  }, []);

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

  const act = async (id: number, path: string, body: unknown, okText: string | null, after?: (j: { data?: { task?: { id: number } } }) => void) => {
    if (busyId) return;
    setBusyId(id);
    try {
      const r = await apiFetch(`/api/task-candidates/${id}/${path}`, { method: 'POST', body: JSON.stringify(body) });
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

  const onRegister = (id: number, o: RegisterOverrides) => act(id, 'register', o, null, (j) => {
    if (j.data?.task?.id) onRegistered?.(j.data.task.id);
  });
  const onReject = (id: number, reason: RejectReason) => act(id, 'reject', { reason }, null);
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
      {notice && <Notice $tone={notice.tone} role="status">{notice.text}</Notice>}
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
          {(items || []).map((c) => {
            const link = sourceLink(c);
            const srcName = t(`candidate.source.${c.source}`, { defaultValue: { chat: '대화', mail: '메일', note: '회의', project: '프로젝트' }[c.source] }) as string;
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
                similarTitle={c.similar_task ? c.similar_task.title : (c.similar_task_id ? null : undefined)}
                onRegister={onRegister}
                onMerge={c.similar_task ? onMerge : undefined}
                onReject={() => undefined}
                onRejectReason={onReject}
                header={(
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
                )}
              />
            );
          })}
        </List>
      )}
    </Wrap>
  );
};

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
