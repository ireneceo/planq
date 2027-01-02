// 문서 «누가 보나» 공용 훅 — 문서 상세(PostsPage)와 자료 정리 화면(BriefViewerPage)이 같이 쓴다 (2027-01-02)
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { listProjects, listWorkspaceClients, type ApiProject, type WorkspaceClientRow } from '../services/qtalk';
import { fetchMembers } from '../services/memberList';
import { pickableMembers } from '../utils/pickableMembers';

export interface PostAudienceOptions {
  projects: ApiProject[];
  clients: WorkspaceClientRow[];
  members: Array<{ user_id: number; name: string; role: string }>;
}

/** 공개 범위 창에서 고를 프로젝트·고객·멤버. 창을 여는 순간이 아니라 미리 읽는다(늦으면 명단이 빈 채 열린다). null 이면 읽지 않는다. */
export function usePostAudienceOptions(businessId: number | null | undefined): PostAudienceOptions {
  const [projects, setProjects] = useState<ApiProject[]>([]);
  const [clients, setClients] = useState<WorkspaceClientRow[]>([]);
  const [members, setMembers] = useState<PostAudienceOptions['members']>([]);
  useEffect(() => {
    if (!businessId) return;
    listProjects(businessId).then(setProjects).catch(() => {});
    listWorkspaceClients(businessId).then(c => setClients(c.filter(x => x.status !== 'archived'))).catch(() => {});
    fetchMembers(businessId).then(r => r.json()).then(j => {
      if (j?.success && Array.isArray(j.data)) {
        setMembers(pickableMembers(j.data)); // 초대 대기·Cue 제외 — utils/pickableMembers (2026-11-12: 대기 행 id 가 사람 id 로 새던 것)
      }
    }).catch(() => {});
  }, [businessId]);
  return { projects, clients, members };
}

// ★ 공개 범위는 **모르면 가장 넓은 이름을 말하면 안 된다.**
//   옛 코드는 값을 못 읽으면 그대로 '워크스페이스' 로 떨어졌다 — 나만 보기 문서가 화면에서만
//   전체 공개로 보일 수 있는 방향이다(공개 범위 표시에서 이 방향의 오답이 제일 나쁘다).
//   알 수 없으면 알 수 없다고 말한다 (CLAUDE.md "알 수 없는 값은 보이게 렌더").
export function usePostVisLabel() {
  const { t } = useTranslation('qdocs');
  return (vl: string | null | undefined): string => {
    if (vl === 'L1') return t('vis.L1', '나만') as string;
    if (vl === 'L2') return t('vis.L2', '팀') as string;
    if (vl === 'L3') return t('vis.L3', '워크스페이스') as string;
    if (vl === 'L4') return t('vis.L4', '외부') as string;
    return t('vis.unknown', { defaultValue: '확인 필요' }) as string;
  };
}
