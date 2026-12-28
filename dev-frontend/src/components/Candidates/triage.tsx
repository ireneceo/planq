// 업무 후보 — «왜 나에게 왔나 · 누가 정리하나» 표시 한 곳 (2026-12-28 · docs/CANDIDATE_OWNER_DESIGN.md · Fable 설계 3·4절)
//   TriageLine — 카드 안 한 줄(다섯 화면 공용, TaskCandidateCard 가 그린다)
//   OthersLine — 출처 패널 아래 «다른 사람이 정리할 후보 N건 · 정리: OOO» (제목은 서버가 내보내지 않는다)
import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { onSocket } from '../../services/socket';

export type TriageBasis = 'assignee' | 'extractor' | 'pm' | 'admin' | 'mailOwner' | 'mailResponsible' | 'participants' | 'mailboxUsers';
export interface TriageFields {
  my_role?: 'owner' | 'oversee' | null;
  triage_basis?: TriageBasis | null;
  triage_owners?: { id: number; name: string | null }[];
}

export const TriageLine: React.FC<{ row: TriageFields }> = ({ row }) => {
  const { t } = useTranslation('common');
  const { user } = useAuth();
  if (!row.my_role || !row.triage_basis) return null;
  const others = (row.triage_owners || []).filter((o) => Number(o.id) !== Number(user?.id) && o.name);
  if (row.my_role === 'oversee') {
    const names = others.slice(0, 2).map((o) => o.name).join(', ') + (others.length > 2 ? ` +${others.length - 2}` : '');
    const text = names ? t('candidate.basis.oversee', { name: names }) as string : t('candidate.basis.overseeNoName') as string;
    return <Line $mine={false} data-testid="candidate-basis" data-basis="oversee" title={text}>{text}</Line>;
  }
  const together = others.length === 0 ? ''
    : others.length === 1 ? t('candidate.basis.togetherOne', { name: others[0].name }) as string
      : t('candidate.basis.together', { name: others[0].name, count: others.length - 1 }) as string;
  const text = `${t(`candidate.basis.${row.triage_basis}`) as string}${together ? ` ${together}` : ''}`;
  return <Line $mine data-testid="candidate-basis" data-basis={row.triage_basis} title={text}>{text}</Line>;
};

interface OthersProps {
  businessId: number | null | undefined;
  /** 이 패널의 출처 하나 */
  source: { project_id?: number | null; conversation_id?: number | null; email_thread_id?: number | null };
  /** 한 건도 없을 때 대신 보일 것 — «여기에 나타납니다» 와 «다른 사람이 정리할 N건» 이 같이 나오지 않게 */
  empty?: React.ReactNode;
}
export const OthersLine: React.FC<OthersProps> = ({ businessId, source, empty = null }) => {
  const { t } = useTranslation('common');
  const [info, setInfo] = useState<{ n: number; names: string[] }>({ n: 0, names: [] });
  const key = source.email_thread_id ? `email_thread_id=${source.email_thread_id}`
    : source.project_id ? `project_id=${source.project_id}`
      : source.conversation_id ? `conversation_id=${source.conversation_id}` : '';
  const load = useCallback(async () => {
    if (!businessId || !key) return null;
    try {
      const r = await apiFetch(`/api/task-candidates?business_id=${businessId}&scope=others&${key}`);
      const j = await r.json();
      return r.ok && j.success ? { n: j.data.others_count as number, names: j.data.others_owner_names as string[] } : null;
    } catch { return null; }   // 보조 한 줄 — 실패하면 그리지 않는다
  }, [businessId, key]);
  useEffect(() => {
    let alive = true;
    let timer: number | null = null;
    setInfo({ n: 0, names: [] });
    const run = () => { load().then((v) => { if (alive && v) setInfo(v); }); };
    const later = () => { if (timer) return; timer = window.setTimeout(() => { timer = null; run(); }, 250); };
    run();
    const offs = [onSocket('candidate:new', later), onSocket('candidate:updated', later)];
    return () => { alive = false; if (timer) window.clearTimeout(timer); offs.forEach((off) => off()); };
  }, [load]);
  if (!info.n) return <>{empty}</>;
  return (
    <Others data-testid="candidate-others">
      {info.names.length
        ? t('candidate.othersLine', { count: info.n, name: info.names.join(', ') }) as string
        : t('candidate.othersLineNoName', { count: info.n }) as string}
    </Others>
  );
};

const Line = styled.div<{ $mine: boolean }>`
  min-width: 0; font-size: 0.75rem; font-weight: 600; line-height: 1.4;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  color: ${(p) => (p.$mine ? '#0F766E' : '#64748B')};
  @media (max-width: 640px) { white-space: normal; }   /* 폰은 이유가 잘리면 뜻이 사라진다 */
`;
const Others = styled.div`margin-top: 8px; font-size: 0.75rem; line-height: 1.5; color: #64748B;`;
