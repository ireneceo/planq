// Q task 카드 보기(칸반)의 칸 — 업무 하나는 «꼭 한 칸» 에 들어간다 (2026-12-23).
//   예전에는 칸마다 조건을 따로 적어, 어느 조건에도 안 맞는 업무가 표시 없이 사라지고
//   (이번 주: 미진행·확인요청중·완료·함께 하는 업무) 일부는 두 칸에 겹쳐 나왔다.
//   판정은 목록 상태 라벨과 같은 displayStatus 하나로만 한다. 새 상태가 늘면 그 값 이름의 칸이 맨 끝에 선다.
//   검사: scripts/check-kanban-columns.js
import { STATUS_COLOR, displayStatus, type StatusCode, type TaskForDisplay } from '../../utils/taskLabel';
import { isReviewingOthersTask, type TaskForRole } from '../../utils/taskRoles';

export type KanbanBoardKind = 'week' | 'requested' | 'observer';
export type KanbanTask = TaskForDisplay & TaskForRole;
export interface KanbanColumnDef { key: string; labelKey: string; color: { bg: string; fg: string } }

export function kanbanBoardOf(scope: string, tab: string): KanbanBoardKind {
  if (scope === 'mine' && tab === 'week') return 'week';
  if (scope === 'mine' && tab === 'requested') return 'requested';
  return 'observer';
}

// [칸 = i18n columnGroup 키, 색으로 쓸 상태] — 적힌 순서가 화면 순서
const COLUMNS: Record<KanbanBoardKind, Array<[string, StatusCode]>> = {
  // 이번 주 — 내가 할 일이 앞. 남이 담당인 업무(컨펌·함께)는 관찰자 말로 옆 칸에 선다
  week: [
    ['requestReceived', 'task_requested'], ['task_requested', 'task_requested'], ['reviewReceived', 'reviewing'],
    ['not_started', 'not_started'], ['waiting', 'waiting'], ['in_progress', 'in_progress'], ['external_review', 'external_review'],
    ['reviewing_self', 'reviewing'], ['reviewing_obs', 'reviewing'],
    ['revision_requested', 'revision_requested'], ['revision_obs', 'revision_requested'],
    ['done_feedback', 'done_feedback'], ['on_hold', 'on_hold'], ['completed', 'completed'], ['canceled', 'canceled'],
  ],
  // 요청하기 — 요청자 관점
  requested: [
    ['requestSent', 'task_requested'], ['not_started', 'not_started'], ['waiting', 'waiting'], ['in_progress', 'in_progress'],
    ['external_review', 'external_review'], ['reviewing_obs', 'reviewing'], ['revision_self', 'revision_requested'],
    ['done_feedback', 'done_feedback'], ['on_hold', 'on_hold'], ['completed', 'completed'], ['canceled', 'canceled'],
  ],
  // 오늘 · 전체 · 참조 · 전체 업무 — 관찰자 관점
  observer: [
    ['not_started', 'not_started'], ['task_requested', 'task_requested'], ['waiting', 'waiting'], ['in_progress', 'in_progress'],
    ['external_review', 'external_review'], ['reviewing_obs', 'reviewing'], ['revision_obs', 'revision_requested'],
    ['done_feedback', 'done_feedback'], ['on_hold', 'on_hold'], ['completed', 'completed'], ['canceled', 'canceled'],
  ],
};

/** 이 업무가 설 칸 — 언제나 하나 */
export function kanbanColumnKey(task: KanbanTask, board: KanbanBoardKind, myId: number, todayStr: string): string {
  const code = displayStatus(task, todayStr);
  const mine = task.assignee_id === myId;
  if (code === 'task_requested') {
    if (board === 'requested') return 'requestSent';
    return board === 'week' && mine ? 'requestReceived' : 'task_requested';
  }
  if (code === 'reviewing') {
    if (board !== 'week') return 'reviewing_obs';
    if (mine) return 'reviewing_self';
    return isReviewingOthersTask(task, myId) ? 'reviewReceived' : 'reviewing_obs';
  }
  if (code === 'revision_requested') {
    if (board === 'requested') return 'revision_self';
    return board === 'week' && mine ? 'revision_requested' : 'revision_obs';
  }
  return code;
}

/** 업무 목록 → 업무가 있는 칸만, 정해진 순서로. 칸에 든 업무를 다 더하면 받은 목록과 같다 */
export function groupKanban<T extends KanbanTask>(
  tasks: T[], board: KanbanBoardKind, myId: number, todayStr: string,
): Array<KanbanColumnDef & { items: T[] }> {
  const byKey = new Map<string, T[]>();
  for (const task of tasks) {
    const key = kanbanColumnKey(task, board, myId, todayStr);
    const list = byKey.get(key);
    if (list) list.push(task); else byKey.set(key, [task]);
  }
  const known = COLUMNS[board].map(([key, status]) => ({ key, labelKey: `columnGroup.${key}`, color: STATUS_COLOR[status] }));
  const unknown = [...byKey.keys()].filter((k) => !known.some((c) => c.key === k))
    .map((key) => ({ key, labelKey: `columnGroup.${key}`, color: STATUS_COLOR.not_started }));
  return [...known, ...unknown].filter((c) => byKey.has(c.key)).map((c) => ({ ...c, items: byKey.get(c.key)! }));
}
