// 붙여 넣은 부탁 → 할 일 초안·등록 (docs/FIRST_DAY_DESIGN.md §5). 첫날 화면과 «붙여 넣기» 칸이 같이 쓴다.
//   규칙(부탁 하나 = 할 일 하나 · 고객사 맞추기 · 날짜)은 서버 services/taskPaste 한 곳이다.
import { apiFetch } from '../contexts/AuthContext';
import { addDaysStr } from '../utils/timezones';

export interface PasteDraft {
  key: string;
  title: string;
  source_excerpt: string;
  client_id: number | null;
  assignee_user_id: number | null;
  due: string;               // YYYY-MM-DD 또는 빈 글
}
interface ServerCandidate {
  idx: number; title: string; source_excerpt: string; due_offset_days: number | null;
  client_id: number | null; client_name: string | null; assignee_user_id: number | null; assignee_display_name: string | null;
}

/** @returns drafts 0건이면 «부탁을 못 찾음», failed 면 AI 를 못 불렀다(한도·장애) — 둘 다 사람이 직접 적을 수 있게 둔다 */
export async function draftFromPaste(businessId: number, text: string, language: string): Promise<{ drafts: PasteDraft[]; today: string | null; failed: boolean }> {
  try {
    const r = await apiFetch('/api/tasks/ai-create', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ business_id: businessId, mode: 'paste', prompt: text.slice(0, 4000), language }),
    });
    const j = await r.json().catch(() => null);
    // mode 를 되받아 확인한다 — 옛 서버가 다른 규칙으로 처리했으면 쓰지 않는다
    if (!r.ok || !j?.success || j.data?.mode !== 'paste') return { drafts: [], today: null, failed: true };
    const today: string = j.data.today;
    const drafts = (j.data.candidates as ServerCandidate[]).map((c) => ({
      key: `c${c.idx}`, title: c.title, source_excerpt: c.source_excerpt, client_id: c.client_id,
      assignee_user_id: c.assignee_user_id, due: c.due_offset_days === null ? '' : addDaysStr(today, c.due_offset_days),
    }));
    return { drafts, today, failed: !!j.data.fallback };
  } catch { return { drafts: [], today: null, failed: true }; }
}

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

export async function registerPaste(businessId: number, today: string, drafts: PasteDraft[], projectId?: number | null): Promise<{ id: number; title: string }[] | null> {
  try {
    const r = await apiFetch('/api/tasks/ai-create/confirm', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        business_id: businessId, mode: 'paste', base_date: today, ...(projectId ? { project_id: projectId } : {}),
        candidates: drafts.map((d, idx) => ({
          idx, title: d.title.trim(), source_excerpt: d.source_excerpt, client_id: d.client_id,
          assignee_user_id: d.assignee_user_id, due_offset_days: d.due ? dayDiff(today, d.due) : null,
        })),
      }),
    });
    const j = await r.json().catch(() => null);
    return r.ok && j?.success ? j.data.created : null;
  } catch { return null; }
}
