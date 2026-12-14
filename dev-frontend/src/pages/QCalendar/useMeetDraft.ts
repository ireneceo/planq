// 새 일정 창 «Meet 링크 만들기» — 저장 전에 링크를 바로 만든다(2026-12-14 Irene «바로 안 만들어져서 헷갈려» · Fable 판정 A(c)).
//   만든 링크는 서버가 초안으로 기억한다(services/meetDraft). 창을 저장 없이 닫거나 «링크 지우기» 를 누르면 버린다.
//   저장 땐 draftId 만 넘긴다. 나만 보기로 바꾸면 Meet 을 걸 수 없으므로 초안을 버린다(부르는 쪽이 discard).
import { useCallback, useEffect, useRef, useState } from 'react';
import { createMeetDraft, discardMeetDraft } from '../../services/calendar';

export interface MeetDraftState {
  url: string | null; busy: boolean; error: string | null;
  create: () => void; discard: () => void;
  /** 저장에 쓸 초안 번호 — 저장 뒤엔 버리지 않게 consumed() 를 부른다. */
  draftId: string | null; consumed: () => void;
}

export function useMeetDraft(bizId: number | null | undefined, input: () => { title: string; start_at?: string; end_at?: string }): MeetDraftState {
  const [draft, setDraft] = useState<{ id: string; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keyRef = useRef(`d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);
  const liveRef = useRef<{ id: string } | null>(null);
  const keptRef = useRef(false);

  const create = useCallback(() => {
    if (!bizId || busy) return;
    setBusy(true); setError(null);
    const i = input();
    createMeetDraft(bizId, { draft_key: keyRef.current, title: i.title || undefined, start_at: i.start_at, end_at: i.end_at })
      .then((d) => { setDraft({ id: d.draft_id, url: d.meet_url }); liveRef.current = { id: d.draft_id }; })
      .catch((e: Error) => setError(e.message || 'gcal_meeting_create_failed'))
      .finally(() => setBusy(false));
  }, [bizId, busy, input]);

  const discard = useCallback(() => {
    const cur = liveRef.current;
    liveRef.current = null;
    setDraft(null);
    // 같은 키로 다시 만들면 서버가 버린 초안 대신 새로 만든다 — 키를 바꾼다
    keyRef.current = `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    if (cur && bizId) discardMeetDraft(bizId, cur.id).catch(() => { /* 서버 청소가 2시간 뒤 지운다 */ });
  }, [bizId]);

  const consumed = useCallback(() => { keptRef.current = true; }, []);

  // 창이 닫힐 때(저장 아님) — 초안을 버린다
  useEffect(() => () => {
    const cur = liveRef.current;
    if (cur && !keptRef.current && bizId) discardMeetDraft(bizId, cur.id).catch(() => {});
  }, [bizId]);

  return { url: draft?.url || null, busy, error, create, discard, draftId: draft?.id || null, consumed };
}
