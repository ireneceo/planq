// 업무의 사람 칸 판정 — 참조자 표(task_watchers)에 «참조» 와 «함께 하는 사람» 이 같이 들어 있다(role, 2026-12-05).
//   서버 정본: weekTaskSet.myCollabWeekWhere(내 업무 갈래) · taskPriority.collabOnlyIds(우선순위 번호 밖).
//   설계 docs/TASK_COLLABORATORS_DESIGN.md — 목록 화면(Q task·팝아웃·프로젝트 업무)이 이 한 벌을 같이 쓴다.
export interface PeopleRowLike {
  assignee_id?: number | null;
  watchers?: Array<{ user_id: number; role?: string | null }> | null;
}

const isCollabRole = (role?: string | null) => role === 'collaborator';

/** 이 업무의 함께 하는 사람 id(대표 담당 제외) */
export function collaboratorIdsOf(t: PeopleRowLike): number[] {
  return (t.watchers || []).filter((w) => isCollabRole(w.role) && w.user_id !== t.assignee_id).map((w) => w.user_id);
}

/** 내가 이 업무의 함께 하는 사람인가 */
export function isCollaboratorOf(t: PeopleRowLike, uid: number | null | undefined): boolean {
  return uid != null && (t.watchers || []).some((w) => w.user_id === uid && isCollabRole(w.role));
}

/** 내가 참조자(함께 하는 사람 아님)인가 — «참조» 탭 */
export function isWatcherOnlyOf(t: PeopleRowLike, uid: number | null | undefined): boolean {
  return uid != null && (t.watchers || []).some((w) => w.user_id === uid && !isCollabRole(w.role));
}

/** 함께 하는 사람으로만 든 업무(대표 담당 아님) — 우선순위 번호·완료 버튼 밖 */
export function isCollabOnlyFor(t: PeopleRowLike, uid: number | null | undefined): boolean {
  return uid != null && t.assignee_id !== uid && isCollaboratorOf(t, uid);
}
