// 메일 임시저장(초안) 읽기 — 답장·새 메일이 같이 쓴다 (2026-12-23).
//
// 옛 코드는 응답 상태를 안 보고 «실패 = 초안 없음» 으로 지나갔다. 요청 한도(429)에 걸리면 AI 가 만들어 둔 답장 초안이
//   조용히 빈 칸으로 보였고, 그 위에 글을 쓰면 자동저장이 **서버의 초안을 덮어썼다.**
//   → 다시 묻고, 끝내 안 되면 ok:false 를 준다. 호출부는 그동안 자동저장을 잠근다(읽지 못한 것을 덮지 않는다).
import { apiFetch } from '../../contexts/AuthContext';
import { openFirstScreen } from '../../utils/firstScreen';
import type { toAddrList } from './mailTypes';

export interface ServerDraft {
  id?: number;
  to_emails?: Parameters<typeof toAddrList>[0]; cc_emails?: Parameters<typeof toAddrList>[0]; bcc_emails?: Parameters<typeof toAddrList>[0]; subject?: string | null; body_html?: string | null;
  attachment_file_ids?: number[] | null; account_id?: number | null; created_via?: string | null; updated_at?: string; updatedAt?: string;
}
/** late = 한 번이라도 실패한 뒤에 읽혔다 — 그사이 사람이 쓴 글이 있을 수 있다. */
export type DraftLoad = { ok: true; draft: ServerDraft | null; late: boolean } | { ok: false; gone?: boolean };   // gone = 이미 보냈거나 지운 초안

const RETRY_MS = [800, 1600, 3200];

// 초안 링크(?reply=1)로 열 때는 상세와 **같이** 부른다 — 상세가 다 그려진 뒤에 부르면 그만큼 늦게 뜬다(2026-12-31).
//   한 번만 쓰고 버린다. 실패했으면 아래 다시 묻기가 그대로 받는다.
let early: { url: string; at: number; res: Promise<Response> } | null = null;
const EARLY_FRESH_MS = 10_000;
export const replyDraftUrl = (businessId: number, threadId: number) => `/api/businesses/${businessId}/email-drafts?thread_id=${threadId}`;
export function prefetchServerDraft(url: string): void {
  const res = apiFetch(url);
  res.catch(() => { /* 쓰는 쪽이 다시 묻는다 */ });
  early = { url, at: Date.now(), res };
}
function takeEarly(url: string): Promise<Response> | null {
  const e = early;
  early = null;
  return e && e.url === url && Date.now() - e.at < EARLY_FRESH_MS ? e.res : null;
}

export async function loadServerDraft(url: string, alive: () => boolean): Promise<DraftLoad> {
  try { return await readServerDraft(url, alive); }
  finally { window.setTimeout(openFirstScreen, 250); }   // 편집기가 초안을 그린 다음(60ms 면 그리는 중에 몰려 0.6초 늦었다) — 세워 둔 나머지 조회를 보낸다
}

async function readServerDraft(url: string, alive: () => boolean): Promise<DraftLoad> {
  for (let i = 0; ; i++) {
    let retryable = true;
    try {
      const r = await (takeEarly(url) || apiFetch(url));
      if (r.ok) {
        const j = await r.json();
        if (j?.success) return { ok: true, draft: j.data || null, late: i > 0 };
      }
      if (r.status === 404) return { ok: false, gone: true };
      retryable = r.status === 429 || r.status >= 500;
    } catch { /* 끊김 — 다시 묻는다 */ }
    if (!retryable || i >= RETRY_MS.length || !alive()) return { ok: false };
    await new Promise((res) => setTimeout(res, RETRY_MS[i]));
    if (!alive()) return { ok: false };
  }
}
