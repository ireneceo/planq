'use strict';

// ============================================================
// §8.5 — Client-facing task serializer
// ------------------------------------------------------------
// 고객(Client)에게 task 를 응답할 때 내부 운영 데이터를 제거한다.
// PERMISSION_MATRIX §7 (멀티테넌트 격리) — 고객은 자기 관련 업무를
// 조회할 수 있지만, 사업자 내부 운영 지표(공수 예측/실제 투입 시간,
// AI 예측 출처, 일별 진행 스냅샷, 내부 Cue 메타)는 보면 안 된다.
//
// 노출 유지: title/description/body/status/priority/due_date/
//            start_date/progress_percent(진행률은 고객 신뢰·투명성 위해 유지),
//            assignee/creator/requester 표시명, shared 댓글
//
// 차단: estimated_hours, actual_hours, actual_source,
//       latest_estimation_source, daily_progress[] (시간 포함),
//       cue_meta / cue_* 내부 AI 메타
//
// Irene 결정 (2026-06-08): 진행률(progress_percent)은 보여줌, 시간 공수는 무조건 차단.
// ============================================================

// 고객에게서 제거할 최상위 필드.
const BLOCKED_FIELDS = [
  // 이어지는 업무(바통) 표시 — 고객 응답엔 싣지 않는다(docs/TASK_BATON_DESIGN.md §6-8)
  'baton_state', 'baton_reason', 'baton_blocker', 'baton_prev_count', 'baton_next_count',
  'estimated_hours',
  'actual_hours',
  'actual_source',
  'latest_estimation_source',
  'daily_progress',
  'cue_meta',
  'cue_kind',
  'cue_context_ref',
  'cue_status',
  'created_via',   // Cue 등 내부 생성 경로 provenance — 고객에겐 숨김(멤버 표시 전용)
  // #250 ③청크 — 업무 태그는 **내부 운영 라벨**이다(예: '재작업', '수금지연'). 고객에게 그대로
  //   보이면 안 된다. 라우트에서 client 를 막는 것(assertMemberOrAbove)과 이중 방어.
  'tags',
  // #353 ⑤ — 중요도도 **내부 운영 라벨**이다. 고객에게 "당신 일은 낮음" 으로 보이면 안 된다.
  //   태그와 같은 취급 (라우트 차단과 이중 방어).
  'priority_level',
  // 2026-10-09 보안점검 — 공유 링크 열쇠·상태는 멤버가 관리하는 것이다. 업무 행을 통째로 내보내는
  //   곳(목록·방송)에서 고객에게 살아 있는 공유 토큰이 갔다.
  'share_token', 'share_password_set', 'share_password_hash', 'shared_at', 'share_expires_at', 'share_created_at',
  // «내부 업무» 표시는 멤버가 관리하는 것이다(고객은 일반 업무만, 또는 이름 박힌 관계자로서 받는다 —
  //   2026-12-01 부터 access_scope.clientLevelOpen 이 강제한다).
  'security_level',
  // 2026-10-27 참조자 — 내부 멤버 목록이다(1차는 고객 참조자 없음 · Fable 설계 판정).
  'watchers',
  // 2026-12-07 «열어봄» — 우리 쪽만 보는 표시(docs/TASK_REVIEW_SEEN_DESIGN.md). 컨펌자 행의 seen_* 는 아래에서 지운다.
  'revision_seen_at',
  // 마감 알림(2026-12-15) — 우리 쪽 설정. 고객 화면엔 없다(설계 10).
  'reminder_minutes', 'reminder_sent_at', 'reminder_set_by',
  // 추진과제 목록(2027-01-01) — 내부 계획이다. GET /api/projects/:id/workstreams 도 고객은 403.
  'project_workstreams',
];

// 단일 task plain object 를 고객용으로 정제 (in-place 아님 — 얕은 복사 후 반환).
function serializeTaskForClient(json) {
  if (!json || typeof json !== 'object') return json;
  const out = { ...json };

  for (const f of BLOCKED_FIELDS) {
    if (f in out) delete out[f];
  }

  if (Array.isArray(out.reviewers)) {
    out.reviewers = out.reviewers.map((r) => {
      if (!r || typeof r !== 'object') return r;
      const { seen_at, seen_tracked, ...rest } = r;
      return rest;
    });
  }

  // 댓글: shared(고객 공유) 만 노출. internal/personal 차단.
  if (Array.isArray(out.comments)) {
    out.comments = out.comments.filter((c) => c && c.visibility === 'shared');
  }

  return out;
}

// 배열 정제 헬퍼.
function serializeTasksForClient(arr) {
  if (!Array.isArray(arr)) return arr;
  return arr.map(serializeTaskForClient);
}

module.exports = { serializeTaskForClient, serializeTasksForClient, BLOCKED_FIELDS };
