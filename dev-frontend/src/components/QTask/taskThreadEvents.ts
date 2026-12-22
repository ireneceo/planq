// 업무 상세 댓글 흐름에 «누가 무엇을 했는지» 한 줄씩 끼운다 — 순수 함수 (2026-12-22, Irene «코멘트들이 없어도 확인요청을
//   눌렀다느니 다른 사람의 액션을 알려주면 말들 안다녀도 혼란 없을 듯» · D74).
//   재료는 이미 쌓이던 이력(task_status_history)이다 — 새로 기록하지 않는다. 전체 이력은 맨 아래 «히스토리» 에 그대로.
//   ★ 같은 일이 두 번 나오지 않게:
//     확인 요청에 메모가 있으면 그 댓글이 «확인 요청» 꼬리표를 달고 말해 준다 → 줄 생략(승인도 같다).
//     결과물이 같이 갔으면 버전 줄 하나로 합친다(이력 round = 버전 review_round).
//     수정 요청은 늘 댓글이 남는다 → 줄을 만들지 않는다.
//   ★ 이력의 메모 원문은 싣지 않는다 — 고객에게 안 보이는 댓글의 글이 이 자리로 새지 않게.
//   ★ 담당자·일정·제목 변경, 진행 시작 같은 단계 변경은 넣지 않는다 — 대화가 묻힌다.

/** 행 시각을 **한 곳**에서 읽는다 — 이 저장소는 같은 값에 두 이름이 있다(중첩 조회는
 *  `createdAt`, 최상위 저장·소켓·일부 라우트는 `created_at`). 한쪽만 읽어서 두 번 샜다:
 *  ①새 댓글의 시각이 빈 값이 되고, 빈 문자열이 모든 날짜보다 작아 **정렬 맨 위로** 올라갔다
 *  (2026-09-25 신고) ②히스토리 시각이 **2026-04-25 부터 빈칸**이었다.
 *  서버도 두 이름을 함께 싣지만(`dev-backend/utils/rowTimestamps.js`) 옛 응답·옛 캐시를
 *  위해 화면도 둘을 읽는다. 새 시각 표시를 넣을 때도 이 함수를 쓴다. */
export const rowAt = (r: { createdAt?: string; created_at?: string } | null | undefined): string =>
  (r && (r.createdAt || r.created_at)) || '';

export interface VerEvent { id: number; round: number; reviewRound: number | null; submitted: boolean; at: string; who: string | null; whoId: number | null }
export type ThreadAction = 'ack' | 'submit' | 'cancelReview' | 'approve' | 'revertDecision' | 'revertStatus' | 'completed';

interface CommentLike { id: number; createdAt?: string; created_at?: string; author?: { id?: number; name: string }; context?: string | null }
interface HistoryLike {
  id: number; event_type: string; to_status: string | null; actor_role: string | null; round: number | null; note?: string | null;
  createdAt?: string; created_at?: string; actor?: { id: number; name: string };
}

export type ThreadNode<C> =
  | { at: string; kind: 'comment'; comment: C }
  /** submitted = 이 줄이 «확인 요청» 까지 말하는가(메모 댓글이 이미 말하면 false) */
  | { at: string; kind: 'version'; ver: VerEvent; submitted: boolean }
  | { at: string; kind: 'event'; id: number; action: ThreadAction; actor: { id: number; name: string } };

const NOTE_WINDOW_MS = 15_000;   // 메모 댓글은 전이 직후에 쓰인다 — 서버 taskCommentContext 와 같은 창

export function threadActionOf(h: Pick<HistoryLike, 'event_type' | 'to_status' | 'actor_role'>): ThreadAction | null {
  switch (h.event_type) {
    case 'ack': return 'ack';
    case 'review_submit': return 'submit';
    case 'review_cancel': return 'cancelReview';
    case 'approve': return 'approve';
    case 'revert': return h.actor_role === 'reviewer' ? 'revertDecision' : 'revertStatus';
    case 'completed': return 'completed';
    case 'status_change': return h.to_status === 'completed' ? 'completed' : null;   // 목록 체크로 완료한 것
    default: return null;
  }
}

export function buildThread<C extends CommentLike>(comments: C[], vers: VerEvent[], history: HistoryLike[]): ThreadNode<C>[] {
  const usedNotes = new Set<number>();
  /** 이 행동과 함께 남긴 메모 댓글이 **보이는가** — 한 댓글은 한 행동에만 짝짓는다 */
  const hasNote = (h: HistoryLike, context: string) => {
    if (!String(h.note || '').trim()) return false;   // 메모 없이 한 행동 — 곧이어 달린 다른 메모를 제 것으로 삼지 않는다
    const at = Date.parse(rowAt(h));
    const hit = comments.find((c) => {
      if (usedNotes.has(c.id) || c.context !== context || c.author?.id !== h.actor?.id) return false;
      const gap = Date.parse(rowAt(c)) - at;
      return gap >= -1000 && gap <= NOTE_WINDOW_MS;
    });
    if (hit) usedNotes.add(hit.id);
    return !!hit;
  };
  const verRounds = new Set(vers.filter((v) => v.submitted && v.reviewRound != null).map((v) => v.reviewRound));
  const spokenRounds = new Set<number>();   // 메모 댓글이 «확인 요청» 을 말한 회차
  const events: ThreadNode<C>[] = [];
  for (const h of history) {
    const action = threadActionOf(h);
    if (!action || !h.actor?.name || !rowAt(h)) continue;
    if (action === 'submit') {
      if (hasNote(h, 'submit')) { if (h.round != null) spokenRounds.add(h.round); continue; }
      if (h.round != null && verRounds.has(h.round)) continue;
    }
    if (action === 'approve' && hasNote(h, 'approve')) continue;
    events.push({ at: rowAt(h), kind: 'event', id: h.id, action, actor: h.actor });
  }
  const nodes: ThreadNode<C>[] = [
    ...events,
    ...vers.map((v) => ({ at: v.at, kind: 'version' as const, ver: v, submitted: v.submitted && !(v.reviewRound != null && spokenRounds.has(v.reviewRound)) })),
    ...comments.map((c) => ({ at: rowAt(c), kind: 'comment' as const, comment: c })),
  ];
  // ★ 시각을 모르는 항목은 **맨 아래**로. 빈 문자열은 모든 날짜보다 작아서 그냥 정렬하면
  //   맨 위로 올라가는데, 시각이 없는 것은 대개 **방금 만든 것**이라 정반대다.
  //   위로 올라가면 사용자는 달린 줄 모른다 (2026-09-25 신고).
  const rank = (s: string) => (s ? s : '￿');
  return nodes.sort((a, b) => {
    const x = rank(a.at); const y = rank(b.at);
    return x < y ? -1 : x > y ? 1 : 0;
  });
}
