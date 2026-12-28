// 확인요청·수정요청 뒤 «열어봄» 표시 — 문구를 만드는 곳은 여기 하나 (2026-12-07 docs/TASK_REVIEW_SEEN_DESIGN.md).
//   서버가 찍는다(POST /api/tasks/:id/seen · 승인/수정요청 때 같이). 화면은 읽기만 한다.
//   단계·색·정렬·배지에는 섞지 않는다 — 기다리는 사람에게 «상대가 열어봤는지» 만 알려 준다.
//   고객 화면에는 서버가 칸을 싣지 않는다(값이 없으면 아무것도 그리지 않는다).
import { formatDayTime } from '../../utils/dateFormat';

type TFn = (key: string, opts?: Record<string, unknown> | string) => string;
export interface SeenReviewer {
  user_id: number; state?: string; seen_at?: string | null; seen_tracked?: boolean | number | null;
  action_at?: string | null;
}
interface SeenTask {
  status: string; assignee_id?: number | null;
  reviewers?: SeenReviewer[] | null;
}

/** 이 컨펌자 행의 «열어봄» 을 믿어도 되는가 — 기능 전에 시작된 회차(seen_tracked 0)·칸 없는 응답(고객)은 그리지 않는다 */
const tracked = (r: SeenReviewer) => r.seen_tracked === true || r.seen_tracked === 1;

/** 상세 컨펌자 이름표에 붙는 상태 — 「김오너 · 확인 전」·「김오너 · 아직 안 열어봄」·「김오너 · 승인」.
 *  «확인 전» 은 **확인을 요청한 뒤에만** 붙는다. 요청하기 전(미진행·진행중)에는 기다리는 것이 없으니 이름만 보인다(2026-12-28 Irene «대기중 이거 뭐야?»). */
export function reviewerStateSuffix(r: SeenReviewer, myId: number | null | undefined, status: string, t: TFn): string {
  const inRound = ['reviewing', 'revision_requested', 'external_review'].includes(status);
  if (!r.state || (r.state === 'pending' && !inRound)) return '';
  // «열어봄 10:20»·«아직 안 열어봄» 이면 확인 전인 것은 당연하다 — 둘 다 쓰면 폰에서 꼬리가 잘린다
  return reviewerSeenSuffix(r, myId, inRound, t) || ' · ' + t(`detail.reviewers.state.${r.state}`, r.state);
}

/** 확인 대기(pending) 중인 컨펌자의 «열어봄» 꼬리 — 확인 대기(pending) 중인 컨펌자만. 본인 행에는 붙이지 않는다 */
function reviewerSeenSuffix(r: SeenReviewer, myId: number | null | undefined, inRound: boolean, t: TFn): string {
  if (!inRound || r.state !== 'pending' || r.user_id === myId) return '';
  if (r.seen_at) return ' · ' + t('detail.reviewers.seenAt', { time: formatDayTime(r.seen_at), defaultValue: '열어봄 {{time}}' });
  if (!tracked(r)) return '';
  return ' · ' + t('detail.reviewers.notSeen', '아직 안 열어봄');
}

/** 목록 상태 칸 보조 글 — 담당자 눈에만, 확인요청중일 때만. 「1/2 열어봄」 · 한 명이면 「열어봄」/「안 열어봄」.
 *  표의 상태 칸은 폭이 좁아 알약 안에 붙이면 잘린다 → 표는 알약 **아래** 작은 글(listSeenText), 폰 카드·팝아웃은 알약 꼬리(listSeenSuffix). */
export function listSeenSuffix(task: SeenTask, myId: number | null | undefined, t: TFn): string {
  const s = listSeenText(task, myId, t);
  return s ? ' · ' + s : '';
}
export function listSeenText(task: SeenTask, myId: number | null | undefined, t: TFn): string {
  if (task.status !== 'reviewing' || !myId || Number(task.assignee_id) !== Number(myId)) return '';
  const rs = (task.reviewers || []).filter((r) => r.user_id !== myId);
  if (!rs.length || !rs.every((r) => r.seen_at || tracked(r) || r.state !== 'pending')) return '';
  const seen = rs.filter((r) => r.seen_at || r.state !== 'pending').length;
  if (rs.length === 1) return seen ? t('list.seen.one', '열어봄') : t('list.seen.none', '안 열어봄');
  return t('list.seen.count', { n: seen, total: rs.length, defaultValue: '{{n}}/{{total}} 열어봄' });
}

/** 수정요청 뒤 담당자가 열어봤는가 — 마지막 수정요청 시각보다 뒤에 연 것만 믿는다(옛 값이 남아도 거짓말하지 않게) */
export function revisionSeenText(
  task: { status: string; revision_seen_at?: string | null; assignee_id?: number | null },
  reviewers: SeenReviewer[], myId: number | null | undefined, t: TFn,
): string {
  if (task.status !== 'revision_requested' || !task.revision_seen_at || Number(task.assignee_id) === Number(myId)) return '';
  const lastRev = reviewers.filter((r) => r.state === 'revision' && r.action_at).map((r) => String(r.action_at)).sort().pop();
  if (lastRev && new Date(task.revision_seen_at).getTime() < new Date(lastRev).getTime()) return '';
  return t('detail.reviewers.assigneeSeenAt', { time: formatDayTime(task.revision_seen_at), defaultValue: '담당자 열어봄 {{time}}' });
}
