// services/workFlow.ts — 고객 업무 흐름 «지금 여기 · 다음 할 일» (docs/CUSTOMER_FLOW_CONNECT_DESIGN.md)
// 판정은 서버 services/workFlowStatus.js 한 곳 — 화면은 받은 값을 그리기만 한다(칸·다음 행동을 화면에서 다시 세지 않는다).
import { apiFetch } from '../contexts/AuthContext';

export type FlowStage = 'inquiry' | 'contract' | 'work' | 'review' | 'settle';
export interface FlowNext { kind: string; link?: string; intent?: 'close_project'; count?: number; allowed: boolean }
export interface FlowData {
  scope: 'project' | 'client';
  stages: FlowStage[];
  stage: FlowStage | null;
  next: FlowNext | null;
  aside?: { kind: string; link: string } | null;
  suggest_won?: { client_id: number; from: string } | null;
  counts?: { total: number; open: number; to_review: number; to_finish: number };
  money?: { invoices: number; drafts: number; unpaid: number } | null;
  clients?: { id: number; name: string | null; link: string | null }[];
  unlinked_contacts?: number;
  project?: { id: number; name: string; status: string; kind: string };
  // 고객 쪽
  client_id?: number;
  sales_stage?: string;
  projects?: { id: number; name: string; status: string; stage?: FlowStage | null; stages?: FlowStage[] }[];
  focus_project_id?: number;
  hidden_count?: number;
  more_count?: number;
}

async function read(url: string): Promise<FlowData> {
  const r = await apiFetch(url);
  const x = await r.json().catch(() => null);
  if (!r.ok || !x?.success) throw new Error(x?.message || `request_failed_${r.status}`);
  return x.data as FlowData;
}
export const getProjectFlow = (projectId: number) => read(`/api/work-flow/project/${projectId}`);
export const getClientFlow = (businessId: number, clientId: number) => read(`/api/work-flow/client/${businessId}/${clientId}`);
