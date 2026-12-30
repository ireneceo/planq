// 고객에게서 «만들기» 세 가지(청구서·프로젝트·계약서) — Q sale 우측 패널 ⋯ 와 고객 상세 ⋯ 가 같이 쓴다(2026-12-07 흐름 점검 P0-c·P0-d).
//   베끼면 한쪽만 고쳐진다 — 실제로 상세 페이지에는 이 셋이 아예 없었고, 패널의 계약서는 프로젝트·고객 어디에도 안 묶인
//   문서를 만들었다(거래 단계가 그 계약서를 못 봐 «서명 요청» 안내가 안 떴다).
//   계약서 규칙: 이 고객의 진행 프로젝트가 하나로 정해지면 그 프로젝트 문서(분류 «계약서»)로 만들고 그 프로젝트 문서 탭에서 연다.
//   정해지지 않으면(0개·여럿) 프로젝트를 먼저 — 프로젝트 0 이면 고객을 붙여 새로 만들기, 여럿이면 고객 상세로.
import { createPost } from '../../services/posts';
import type { FlowData } from '../../services/workFlow';
import { openQNoteWithKind } from '../QNote/newNoteMenu';

export function contractProjectOf(flow: FlowData | null): number | null {
  if (!flow) return null;
  if (flow.focus_project_id) return flow.focus_project_id;
  const active = (flow.projects || []).filter((p) => p.status !== 'closed');
  return active.length === 1 ? active[0].id : null;
}

export async function makeContract(opts: {
  businessId: number; clientId: number; who: string; title: string; flow: FlowData | null;
  navigate: (to: string) => void;
}): Promise<void> {
  const pid = contractProjectOf(opts.flow);
  if (!pid) {
    const many = (opts.flow?.projects || []).filter((p) => p.status !== 'closed').length > 1;
    opts.navigate(many ? `/sale/${opts.clientId}` : `/projects?new=1&client=${opts.clientId}`);
    return;
  }
  const post = await createPost({
    business_id: opts.businessId,
    project_id: pid,
    category: 'contract',
    title: `${opts.title} — ${opts.who}`,
    status: 'draft',
  });
  opts.navigate(`/projects/p/${pid}?tab=docs&post=${post.id}`);
}

export const invoiceLinkFor = (clientId: number) => `/bills?tab=invoices&new=1&client=${clientId}`;
export const projectLinkFor = (clientId: number) => `/projects?new=1&client=${clientId}`;

/** 상담 노트 준비 — 이 고객을 붙이고 제목(«○○ 상담»)을 채운 음성 노트 설정 창을 Q note 새 탭에 연다(2026-12-30 미팅 준비 2단계).
 *  녹음 방식은 이 기기에서 되는 쪽(resolveVoiceKind) — 설정 창에서 바꿀 수 있다. 고객 번호는 q-note 가 워크스페이스 소속을 다시 본다. */
export function openConsultNote(clientId: number, title: string): void {
  openQNoteWithKind('voice', { clientId, title });
}
