// 프로젝트 업무 목록의 한 줄 모양 — ProjectTaskList 에서 나눔(2026-12-24)
export interface TaskRow {
  id: number; project_id: number | null; business_id: number;
  title: string; description?: string | null;
  status: string; due_date: string | null; start_date: string | null;
  progress_percent: number; priority_order?: number | null;
  /** #353 ⑤ 중요도 — 주간 랭킹 priority_order 와 다른 것. */
  priority_level?: 'low' | 'normal' | 'high' | 'urgent' | null;
  /** 이어지는 업무 칩(서버 계산) — docs/TASK_BATON_DESIGN.md §6-3 */
  baton_state?: string | null; baton_reason?: string | null; baton_blocker?: { id?: number; title?: string; hidden?: boolean } | null;
  workstream_id?: number | null;
  // #277 — 표시명 정본은 display_name*. 서버가 applyMemberDisplayName 으로 채워 보내고,
  //   낙관적 갱신도 같은 모양으로 만든다(둘이 다르면 spread 병합에서 계정명이 이긴다).
  assignee_id: number | null; assignee?: { id: number; name: string; display_name?: string | null; display_name_localized?: Record<string, string> | null } | null;
  requester?: { id: number; name: string; display_name?: string | null; display_name_localized?: Record<string, string> | null } | null;
  source?: string; request_by_user_id?: number | null; created_by?: number;
  request_ack_at?: string | null; review_round?: number | null;
  reviewers?: Array<{ id: number; user_id: number; state: 'pending'|'approved'|'revision'; is_client?: boolean }>; watchers?: Array<{ user_id: number; role?: string | null }>;  // role — 함께 하는 사람 «+N»
}
