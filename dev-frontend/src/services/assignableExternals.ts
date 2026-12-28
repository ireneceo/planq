// 프로젝트에 참여한 외부 사람(고객·협력사·프리랜서) — 담당자·컨펌자 후보. 업무 추가·상세·프로젝트 표가 같이 쓴다.
//   직원 전용 조회라 고객이면 보내지 않는다. 부가 후보라 실패하면 빈 목록(내부 멤버로는 고를 수 있다).
import { staffFetch } from './staffFetch';

export interface AssignableExternal { user_id: number; name: string; kind: string; company_name: string | null }

export async function fetchAssignableExternals(bizId: number, projectId: number): Promise<AssignableExternal[]> {
  try {
    const r = await staffFetch(bizId, `/api/tasks/by-business/${bizId}/assignable-externals?project_id=${projectId}`);
    const j = await r.json();
    if (!j.success || !Array.isArray(j.data)) return [];
    return j.data.map((e: AssignableExternal) => ({ user_id: e.user_id, name: e.name, kind: e.kind, company_name: e.company_name ?? null }));
  } catch { return []; }
}
