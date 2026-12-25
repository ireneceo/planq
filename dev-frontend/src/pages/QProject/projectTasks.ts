// 프로젝트 목록 화면의 업무 — 워크스페이스 단위로 **한 번에** 읽는다 (2026-12-25).
//   프로젝트마다 /api/projects/:id/tasks 를 부르던 것(프로젝트 60개 = 요청 61개 · 새로고침마다)을 대신한다.
//   신호가 온 프로젝트 하나만 다시 읽는 것은 useProjectTaskLive 그대로.
import { apiFetch } from '../../contexts/AuthContext';

/** { [project_id]: 업무[] } — 볼 수 있는 프로젝트는 업무가 없어도 빈 배열로 온다. 못 읽었으면 null(빈 목록으로 바꾸지 않는다). */
export async function fetchTasksByProject<T>(bizId: number): Promise<Record<number, T[]> | null> {
  try {
    const j = await (await apiFetch(`/api/projects/workspace/${bizId}/project-tasks`)).json();
    return j?.success ? (j.data as Record<number, T[]>) : null;
  } catch { return null; }
}
