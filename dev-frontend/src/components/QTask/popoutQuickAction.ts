import { isUnackedRequestToMe } from '../../utils/todayTaskSet';
// 팝아웃 행 퀵액션 판정 — 순수 함수. TaskPopoutView 가 800줄 한도에 닿아 절출했다(god-file 래칫).
//   화면이 아니라 **규칙**이라 파일이 갈리는 편이 읽기도 쉽다.
// 행 퀵액션 분기 — Fable 설계 확정본(2026-07-28)의 5분기. **raw status 로만 판정**한다
// (displayStatus 는 '지연' 같은 표시용 코드를 섞기 때문에 여기 쓰면 안 된다).
//
//   canceled            → 인터랙션 없음 (☐ 를 주면 취소된 업무가 완료로 뒤집힌다)
//   completed  rc===0   → ☑ 클릭 시 /revert-status 로 직전 복귀
//   completed  rc>=1    → ☑ 고정. 컨펌 승인으로 완료된 건을 여기서 되돌리면 마지막 history 가
//                          review_submit 이라 reviewing 이 아니라 in_progress 로 떨어지고,
//                          reviewer state 는 'approved' 로 남아 이력과 모순된다.
//   reviewing           → 표시만. submit-review 재호출은 새 라운드를 열어 받아둔 승인을 리셋한다.
//   rc===0 그 외        → ☐ 클릭 시 /complete
//   rc>=1  시작 전·진행대기·진행 중·수정요청 → ↻ 확인요청(누르면 바로 · useRowSubmit D74), 나머지는 퀵액션 없음
//
// ★ 2026-12-19 (Irene «요청확인이 오면 … 확인했다는 체크 · 다시 확인요청 아이콘 … 우측패널을 매번 안눌러도 ·
//   진행안했어도 확인요청» → «권고대로» · Fable 설계 docs/TASK_ROW_QUICK_REVIEW_DESIGN.md · DECISIONS D63):
//   - 'ack' — 아직 확인 안 한 받은 요청은 컨펌자 유무와 관계없이 **먼저** 동그란 «요청 확인» 체크(/ack, 확인창 없음).
//     확인도 안 한 요청을 바로 완료 처리하던 길(rc===0 → ☐)도 같이 닫힌다.
//   - 'submit' 을 시작 전·진행대기까지 넓힌다(서버는 원래 받았다 — 막던 것은 화면 조건뿐). 누르면 바로 보낸다(12-22 D74 — 12-19 의 작은 확인창을 바꿈).
//     운영 #280 «팝아웃에만 있는 기능이라 혼란» → 팝아웃·메인 표·폰 행 세 곳에 같은 아이콘으로 해소.
export type QuickAction =
  | 'ack' | 'complete' | 'uncheck' | 'submit' | 'checked_locked' | 'reviewing' | 'none';

/** 확인요청을 행에서 보낼 수 있는 상태 — 상세 submitAvailable 과 같은 집합(TaskDetailDrawer). */
export const SUBMIT_FROM = ['not_started', 'waiting', 'in_progress', 'revision_requested'];

/** 행 앞자리 «요청 확인» 대상인가 — 확인필요 ① 술어(isUnackedRequestToMe) + 직접 만든 업무 제외(서버 ack 가 manual 을 거절한다). */
export interface AckLike { status: string; assignee_id?: number | null; request_by_user_id?: number | null; request_ack_at?: string | null; source?: string | null }
export function rowAckPending(t: AckLike, myId: number): boolean {
  const { status, assignee_id, request_by_user_id, request_ack_at } = t;   // 술어가 보는 칸만 넘긴다(목록마다 행 모양이 다르다)
  return isUnackedRequestToMe({ status, assignee_id, request_by_user_id, request_ack_at }, myId) && t.source !== 'manual';
}

// isAssignee=false 는 **무조건 퀵액션 없음**. my-week 집합이 "내가 pending 컨펌자인 남의 업무" 와
//   "내가 관여한 이번 주 완료" 까지 포함하도록 넓어졌으므로(메인 weekSet 미러), 담당자 전제인 5분기를
//   그대로 적용하면 남의 revision_requested 에 ↻ 가 떠서 클릭 시 403 only_assignee 가 난다.
//   컨펌 액션은 행 클릭 → TaskDetailDrawer 가 이미 담당한다.
export function quickActionFor(status: string, reviewerCount: number, isAssignee: boolean, ackPending = false): QuickAction {
  if (!isAssignee) return 'none';
  if (status === 'canceled') return 'none';
  if (status === 'completed') return reviewerCount === 0 ? 'uncheck' : 'checked_locked';
  if (ackPending) return 'ack';
  if (status === 'reviewing') return 'reviewing';
  if (reviewerCount === 0) return 'complete';
  if (SUBMIT_FROM.includes(status)) return 'submit';
  return 'none';
}
