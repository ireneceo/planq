// 확인요청·수정요청 뒤 «열어봄» 을 찍는 문 — 하나뿐이다 (2026-12-07, Irene «확인완료/피드백 대기 단계 추가하면 불필요하겠지?
//   좋은 방법 없을까» → Fable 판정: 새 단계 없이 «열어봄» 표시 · «권고대로» 고객 컨펌자 포함). 설계 docs/TASK_REVIEW_SEEN_DESIGN.md
//
// 단계(status)는 «다음에 누가 움직이나» 다. 컨펌자가 봤든 안 봤든 다음 행동은 컨펌자의 승인/수정요청이라 단계를 늘리지 않는다.
// 비어 있던 것은 «기다리는 사람이 상대가 열어봤는지 모른다» 하나 — 그래서 시각 하나만 남긴다.
//   · 단계 계산·확인필요·배지·정렬에 섞지 않는다(표시 정보일 뿐).
//   · 알림을 보내지 않는다 · 이력/감사에 남기지 않는다(소음).
//   · 대리 로그인(사칭)으로 연 것은 찍지 않는다 — 본인이 연 것이 아니다.
//   · 알림 읽음(read_at)을 «열어봄» 으로 쓰지 않는다 — 알림을 지워도 읽음이 되고, 알림 없이 들어오는 길도 있다.
// 찍히는 경우(서버가 판정 — 화면은 상세를 열 때 부르기만 한다):
//   ① 컨펌자 본인 · 확인 단계(reviewing/revision_requested, 외부컨펌으로 넘어간 것 포함) · 내 상태 pending · 이번 회차 처음
//   ② 담당자 본인 · 수정요청 단계 · 이 수정요청 뒤 처음 (수정요청이 올 때마다 task_actions.requestRevision 이 비운다)
// 승인·수정요청을 누른 것도 열어본 것으로 친다 — 그건 task_actions.approve/requestRevision 이 같이 찍는다.
const { TaskReviewer } = require('../../models');
const { inStage } = require('../reviewStage');
const { broadcastTask } = require('../taskTransition');
const { done } = require('./_subject');

async function markSeen(task, actor) {
  if (actor.req?.user?.impersonator) return done({ changed: false });
  const now = new Date();
  let changed = false;

  if (inStage(task)) {
    // 조건을 UPDATE 에 같이 건다 — 두 창이 동시에 열어도 처음 시각 하나만 남는다.
    const [n] = await TaskReviewer.update({ seen_at: now }, {
      where: { task_id: task.id, user_id: actor.userId, state: 'pending', seen_at: null },
    });
    if (n > 0) changed = true;
  }
  if (inStage(task, 'revision_requested') && Number(task.assignee_id) === Number(actor.userId) && !task.revision_seen_at) {
    await task.update({ revision_seen_at: now });
    changed = true;
  }
  // 맡은 사람이 처음 열어 본 때 — 기록만(화면·알림 없음 · docs/FIRST_DAY_DESIGN.md §4). 업무+사람에 한 줄.
  if (Number(task.assignee_id) === Number(actor.userId) && Number(task.created_by) !== Number(actor.userId)) {
    await require('../workEvents').record({
      kind: 'task.assignee_opened', business_id: task.business_id, task_id: task.id, project_id: task.project_id,
      dedupe_key: `assignee_opened:${task.id}:${actor.userId}`, fallback_user_id: actor.userId,
    });
  }
  if (changed) broadcastTask(task, 'task:updated', actor.userId);
  return done({ changed });
}

module.exports = { markSeen };
