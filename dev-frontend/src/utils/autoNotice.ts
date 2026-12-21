// PlanQ 안내방 자동 글 — 보이지만 안읽음으로 세지 않는다 (2026-12-21, Irene «권고대로» C).
//   서버 정본은 dev-backend/utils/messageVisibility.js `AUTO_NOTICE_KINDS`·`isAutoNotice`·`unreadSql` — 목록을 같이 고친다.
//   화면은 소켓 message:new 를 받을 때 «미리 +1» 만 이 판정으로 거른다(서버 숫자는 다시 읽으면 맞는다).
export const AUTO_NOTICE_KINDS = ['welcome', 'visibility_rules', 'tour_intro'] as const;

export function isAutoNotice(m: { is_ai?: unknown; meta?: unknown } | null | undefined): boolean {
  if (!m) return false;
  const ai = m.is_ai === true || m.is_ai === 1 || m.is_ai === '1';
  if (!ai) return false;
  const meta = m.meta as { support_notice?: unknown; tour_tip?: unknown } | null | undefined;
  if (!meta || typeof meta !== 'object') return false;
  return (AUTO_NOTICE_KINDS as readonly unknown[]).includes(meta.support_notice) || meta.tour_tip != null;
}
