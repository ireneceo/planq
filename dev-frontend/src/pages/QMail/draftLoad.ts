// 메일 임시저장(초안) 읽기 — 답장·새 메일이 같이 쓴다 (2026-12-23).
//
// 옛 코드는 응답 상태를 안 보고 «실패 = 초안 없음» 으로 지나갔다. 요청 한도(429)에 걸리면 AI 가 만들어 둔 답장 초안이
//   조용히 빈 칸으로 보였고, 그 위에 글을 쓰면 자동저장이 **서버의 초안을 덮어썼다.**
//   → 다시 묻고, 끝내 안 되면 ok:false 를 준다. 호출부는 그동안 자동저장을 잠근다(읽지 못한 것을 덮지 않는다).
import { apiFetch } from '../../contexts/AuthContext';
import type { toAddrList } from './mailTypes';

export interface ServerDraft {
  id?: number;
  to_emails?: Parameters<typeof toAddrList>[0]; cc_emails?: Parameters<typeof toAddrList>[0]; bcc_emails?: Parameters<typeof toAddrList>[0]; subject?: string | null; body_html?: string | null;
  attachment_file_ids?: number[] | null; account_id?: number | null; created_via?: string | null; updated_at?: string; updatedAt?: string;
}
/** late = 한 번이라도 실패한 뒤에 읽혔다 — 그사이 사람이 쓴 글이 있을 수 있다. */
export type DraftLoad = { ok: true; draft: ServerDraft | null; late: boolean } | { ok: false; gone?: boolean };   // gone = 이미 보냈거나 지운 초안

const RETRY_MS = [800, 1600, 3200];

export async function loadServerDraft(url: string, alive: () => boolean): Promise<DraftLoad> {
  for (let i = 0; ; i++) {
    let retryable = true;
    try {
      const r = await apiFetch(url);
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
