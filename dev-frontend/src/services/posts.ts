// 문서(포스팅) 서비스 래퍼
import { apiFetch } from '../contexts/AuthContext';
import type { MailResult } from './mailSender';
import { downloadBlob } from '../utils/download';
import type { SearchMatchInfo } from '../utils/searchMatch';

export interface PostRow {
  id: number;
  business_id: number;
  project_id: number | null;
  conversation_id: number | null;
  title: string;
  category: string | null;
  status: 'draft' | 'published';
  visibility: 'internal' | 'public';
  // N+67 — 통합 visibility (L1-L4). 옛 internal/public 와 hook 양방향 동기.
  vlevel?: 'L1' | 'L2' | 'L3' | 'L4' | null;
  target_member_ids?: number[] | null;
  /** «검색에서 숨기기» — 제한(L2) 문서가 잠금 줄로도 안 나온다(서버 services/lockedDiscovery). */
  hide_existence?: boolean;
  security_level?: 'general' | 'internal' | 'confidential';  // D4 #62
  is_pinned: boolean;
  view_count: number;
  author: { id: number; name: string } | null;
  editor: { id: number; name: string } | null;
  project: { id: number; name: string; color: string | null } | null;
  conversation: { id: number; title: string | null } | null;
  share_token: string | null;
  share_url: string | null;
  shared_at: string | null;
  content_preview: string;
  // 2026-09-11 — `?q=` 검색일 때만 서버가 채운다: 어디서 맞았나 + 안 보이는 곳이면 주변 문장. (routes/posts.js)
  match?: SearchMatchInfo | null;
  // 목록에서만 — 지금 회차 서명 진행(서명 요청이 있는 문서만). routes/posts.js GET /
  sign?: { total: number; signed: number; state: 'completed' | 'in_progress' | 'rejected' | 'expired' } | null;
  /** 다른 프로젝트 소속인데 이 프로젝트에 «연결» 된 문서(프로젝트 문서 탭) — services/projectRefs.fetchLinkedPosts */
  linked?: boolean;
  // 양방향 링크: 자료정리(brief) post 가 만든 후속 문서면 parent_post_id 가짐
  parent_post_id: number | null;
  // brief_meta 는 category='brief' 인 post 만. 일반 post 는 null
  brief_meta: unknown;
  // 문서 종류 — doc(기본) | table(표) | brief(자료정리) | template
  kind?: 'doc' | 'table' | 'brief' | 'template' | 'survey';
  // kind='table' 일 때 연결된 q_record id
  q_record_id?: number | null;
  created_at: string;
  updated_at: string;
}

// Tiptap JSON — 간단히 unknown 으로 취급 (JSONContent)
export type TiptapDoc = { type: 'doc'; content: unknown[] } | null;

export interface PostAttachment {
  id: number;
  file_id: number;
  sort_order: number;
  /** 원본 파일이 휴지통에 있음 — 내려받기 주소 없음(2026-11-25 · FILE_USAGE_DESIGN §11) */
  state?: 'trashed';
  can_restore?: boolean;
  file: {
    id: number;
    file_name: string;
    file_size: number;
    mime_type: string | null;
    storage_provider: 'planq' | 'gdrive';
    // #378 — 공개 링크에 이 첨부가 나가는지 판정하는 근거. 서버는 File 전 컬럼을 내려주는데
    //   타입에만 빠져 있었다(실측: {"vlevel":"L2","visibility":"L2"} 가 실제로 온다).
    vlevel?: 'L1' | 'L2' | 'L3' | 'L4' | null;
    visibility?: string | null;
    external_url: string | null;
    download_url: string;
    preview_url?: string;
  } | null;
}

export interface PostDetail extends PostRow {
  content_json: TiptapDoc;
  attachments: PostAttachment[];
  /** 보는 사람이 열 수 없는 첨부 수 — 멤버 이상에게만(2026-11-25) */
  hidden_attachment_count?: number;
  // kind='table' 일 때 백엔드가 같이 보내주는 QRecord 메타
  qrecord?: {
    id: number;
    columns: Array<{ id: string; name: string; type: string; options?: string[]; order: number }>;
  };
  // 다른 post (문서/표) 연결
  linked_post_ids?: number[];
  linked_posts?: Array<{ id: number; title: string; kind: 'doc' | 'table' | 'brief' | 'template' | 'survey'; /** 자기 공유 링크가 열려 있어 공개 링크에도 실리는가 */ is_public?: boolean }>;
  // 이 문서를 결과물·액션으로 건 업무 — 서버가 보는 사람 기준으로 준다(services/taskActionItems.linkedTasksOf)
  linked_tasks?: Array<{ id: number; title: string; status: string; project_id: number | null; via?: string; attachment_id?: number; can_unlink?: boolean }>;
  // 만들기 응답의 부수 경고(예: 업무 «결과물 액션» 연결 실패 'action_link_failed')
  warnings?: string[];
  // 보는 사람이 고칠 수 있는가 — 서버 PUT 과 같은 판정(상세 GET 이 준다). false 면 [편집]·[AI 수정] 을 내지 않는다
  can_edit?: boolean;
  // 공동 편집자 — 작성자가 지정한 사람만 작성자와 함께 고친다(docs/DOC_COEDITORS_DESIGN.md). 멤버에게만 온다.
  //   readable=false = 공개 범위가 좁아져 지금은 못 고친다(지정은 남아 있다).
  co_editors?: PostCoEditor[];
  // 공동 편집자를 넣고 뺄 수 있는가 — 작성자 · 오너 · 관리자(서버 canManagePostEditors)
  can_manage_editors?: boolean;
  // 서명 문서 공개 범위 바닥 — 살아 있는 서명·확인 요청이 있으면 'L2'(«나만 보기» 로 못 좁힌다). 서버 signatureCore 한 술어
  signature_visibility_floor?: 'L2' | null;
}

export interface PostCoEditor {
  user_id: number;
  name: string;
  added_by: number | null;
  created_at: string;
  readable: boolean;
}

export interface PostListFilter {
  projectId?: number | null;  // undefined=무시, null='null'(워크스페이스 전역), number=프로젝트
  query?: string;
  category?: string;
  mine?: boolean;
  /** #360 — 종류 필터. 'table' 이면 표만. 표는 문서 안에 있어 목록 진입로가 없었다. */
  docKind?: 'doc' | 'table' | 'brief' | 'template' | 'survey';
}
// 사이클 N+55 — auto-paginate. N+50 백엔드 cap (posts default 200 / max 500,
// personal-vault default 200 / max 500) 적용 시 1 page 부족할 수 있음. 5 page 자동 누적.
const POSTS_AUTO_LIMIT = 500; // posts 백엔드 max
const POSTS_AUTO_MAX_PAGES = 5;
async function fetchPostsAllPages(buildUrl: (page: number, limit: number) => string): Promise<PostRow[]> {
  const collected: PostRow[] = [];
  for (let page = 1; page <= POSTS_AUTO_MAX_PAGES; page++) {
    const r = await apiFetch(buildUrl(page, POSTS_AUTO_LIMIT));
    const j = await r.json();
    if (!j.success) break;
    collected.push(...(j.data || []) as PostRow[]);
    if (!j.pagination || !j.pagination.has_more) break;
  }
  return collected;
}

// N+30 — 개인 보관함 Post list. 본인 author + vlevel=L1 + project_id=null
// backend GET /api/personal-vault/:bizId/posts (N+9) 응답을 PostRow shape 어댑트.
// N+55 — auto-paginate.
export async function fetchPersonalPosts(businessId: number): Promise<PostRow[]> {
  return fetchPostsAllPages((page, limit) =>
    `/api/personal-vault/${businessId}/posts?page=${page}&limit=${limit}`
  );
}

export async function fetchPosts(businessId: number, filter: PostListFilter = {}): Promise<PostRow[]> {
  const baseParams = new URLSearchParams({ business_id: String(businessId) });
  if (filter.projectId === null) baseParams.set('project_id', 'null');
  else if (filter.projectId !== undefined) baseParams.set('project_id', String(filter.projectId));
  if (filter.query) baseParams.set('q', filter.query);
  if (filter.category) baseParams.set('category', filter.category);
  if (filter.mine) baseParams.set('mine', '1');
  if (filter.docKind) baseParams.set('kind', filter.docKind);
  // N+55 — auto-paginate (workspace posts 2000+ 누적 가능)
  return fetchPostsAllPages((page, limit) => {
    const p = new URLSearchParams(baseParams);
    p.set('page', String(page));
    p.set('limit', String(limit));
    return `/api/posts?${p}`;
  });
}

export interface PostsMeta {
  total: number;
  myCount: number;
  /** #360 — 표(kind='table') 건수. 표 진입로 배지에 쓴다. */
  tableCount?: number;
  surveyCount?: number;   // 설문 v2 — 좌측 «설문» 필터 배지
  /** id 는 마스터에 등록된 분류에만 있다 — 문서에만 남은 옛 값은 null(수정·삭제 대상 아님) */
  categories: Array<{ id: number | null; name: string; count: number }>;
  projects: Array<{ id: number; name: string; color: string | null; count: number }>;
}
export async function fetchPostsMeta(businessId: number, projectId?: number | null): Promise<PostsMeta> {
  const params = new URLSearchParams({ business_id: String(businessId) });
  if (projectId === null) params.set('project_id', 'null');
  else if (projectId !== undefined) params.set('project_id', String(projectId));
  const r = await apiFetch(`/api/posts/meta?${params}`);
  const j = await r.json();
  if (!j.success) return { total: 0, myCount: 0, categories: [], projects: [] };
  return j.data as PostsMeta;
}

export async function fetchPost(id: number): Promise<PostDetail | null> {
  const { data } = await fetchPostResult(id);
  return data;
}

/**
 * 실패 **이유**까지 돌려주는 변형 (2026-08-30).
 * 기존 fetchPost 는 404·403·429·500 을 전부 `null` 로 뭉개서, 화면은 "못 불러옴" 과
 * "아직 안 고름" 을 구별할 수 없었다 — 사용자에겐 전부 "안 열림" 으로 보였다.
 * ★ apiFetch 는 throw 하지 않는다 — r.status 를 본다
 *   (memory feedback_apifetch_no_throw_silent_save).
 */
export async function fetchPostResult(
  id: number,
): Promise<{ status: 'ready' | 'not_found' | 'forbidden' | 'error'; data: PostDetail | null }> {
  try {
    const r = await apiFetch(`/api/posts/${id}`);
    if (r.status === 404) return { status: 'not_found', data: null };
    if (r.status === 403) return { status: 'forbidden', data: null };
    if (!r.ok) return { status: 'error', data: null };
    const j = await r.json().catch(() => null);
    if (!j || j.success === false) return { status: 'error', data: null };
    return { status: 'ready', data: j.data as PostDetail };
  } catch {
    return { status: 'error', data: null };
  }
}

// 포스트(Q docs 글) PDF 다운로드 — 서버 렌더 브랜드 PDF (window.print 대체). 인증 blob fetch.
export async function downloadPostPdf(id: number, title: string): Promise<void> {
  const r = await apiFetch(`/api/posts/${id}/pdf`);
  if (!r.ok) {
    let msg = `HTTP ${r.status}`;
    try { const j = await r.json(); msg = j.message || msg; } catch { /* binary */ }
    throw new Error(msg);
  }
  const blob = await r.blob();
  await downloadBlob(blob, `${title || 'document'}.pdf`);
}

/** #225 — 워드(.docx) 내려받기. PDF 와 같은 접근 검사를 서버가 한다. */
export async function downloadPostDocx(id: number, title: string): Promise<void> {
  const r = await apiFetch(`/api/posts/${id}/docx`);
  if (!r.ok) {
    let msg = `HTTP ${r.status}`;
    try { const j = await r.json(); msg = j.message || msg; } catch { /* binary */ }
    throw new Error(msg);
  }
  const blob = await r.blob();
  await downloadBlob(blob, `${title || 'document'}.docx`);
}

export async function createPost(payload: {
  business_id: number;
  project_id?: number | null;
  conversation_id?: number | null;
  title: string;
  content_json?: TiptapDoc;
  category?: string | null;
  is_pinned?: boolean;
  vlevel?: 'L1' | 'L2' | 'L3' | 'L4';
  // #252 — 자동저장이 만드는 임시저장 글. 서버가 vlevel 을 L1 으로 강제하고
  //   broadcast·감사·거래 stage 를 발화시키지 않는다(타이핑 중이므로).
  status?: 'draft' | 'published';
  // 업무 «결과물 액션» 에서 왔을 때 — 서버가 만든 문서를 그 액션에 건다(담당자만, 아니면 warnings)
  from_action_id?: number;
}): Promise<PostDetail> {
  const r = await apiFetch('/api/posts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'create failed');
  return j.data as PostDetail;
}

/** 다른 사람이 먼저 저장해 내 편집 기준이 낡았을 때 (#252 낙관적 잠금 409). */
/**
 * 서명 잠금 — 서명 요청이 살아 있거나 완료된 문서는 내용을 바꿀 수 없다(2026-08-27).
 * ★ 같은 409 라도 stale(남이 먼저 저장)과 **완전히 다른 사건**이다. 하나로 뭉뚱그리면
 *   "다른 사람이 이 문서를 수정했습니다" 라는 거짓 문구가 뜨고, stale 재시도 경로까지 타서
 *   자동저장이 계속 두드린다. 코드로 갈라서 자동저장을 멈추고 사실대로 알린다.
 */
export class SignatureLockedError extends Error {
  code = 'post_locked_by_signature';
  constructor(message: string) { super(message); this.name = 'SignatureLockedError'; }
}

export class StaleEditError extends Error {
  currentUpdatedAt: string | null;
  /** 마지막으로 저장한 사람이 **나** 인가. 내 저장으로 서버가 앞서 나간 것이면 충돌이 아니라
   *  내 기준이 낡은 것이다 — 호출측이 기준을 갱신하고 한 번 재시도하면 된다. */
  byMe: boolean;
  constructor(message: string, currentUpdatedAt: string | null, byMe = false) {
    super(message);
    this.name = 'StaleEditError';
    this.currentUpdatedAt = currentUpdatedAt;
    this.byMe = byMe;
  }
}

/** 이 화면이 그릴 줄 아는 «보호 노드» — 서버 routes/posts.js GUARDED_NODES 와 짝. 새 보호 노드를 만들면 둘 다 더한다 */
export const EDITOR_NODES = ['pqChart', 'pqSection', 'pqColumns', 'pqColumn', 'pqCard', 'pqButton', 'pqSpacer'];

export async function updatePost(id: number, patch: Partial<{
  title: string; content_json: TiptapDoc; category: string | null; status: 'draft' | 'published'; is_pinned: boolean;
  project_id: number | null; conversation_id: number | null;
  linked_post_ids: number[];
  // 편집을 시작할 때 본 연결 — 서버가 «더한 것·뺀 것» 만 반영한다(연결은 양방향, services/postLinks).
  linked_base_ids: number[];
  vlevel: 'L1' | 'L2' | 'L3' | 'L4';
  // #252 — 편집 시작 시점의 updated_at. 서버 것과 어긋나면 409 (남의 저장을 덮지 않는다).
  base_updated_at: string | null;
  // 자동저장 표시 — 서버가 감사 로그·거래 stage 를 건너뛴다.
  autosave: boolean;
}>): Promise<PostDetail> {
  const r = await apiFetch(`/api/posts/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    // 본문을 보낼 때 «이 화면이 아는 노드» 를 같이 싣는다(2026-11-16 차트 블록) — 옛 화면(배포 전 번들)은 차트를 몰라
    //   문서를 빈 본문으로 그리고 그대로 저장하면 차트·본문이 지워진다. 서버가 이 값이 없으면 차트 문서 저장을 막는다.
    body: JSON.stringify(patch.content_json !== undefined ? { ...patch, editor_nodes: EDITOR_NODES } : patch),
  });
  // ★ apiFetch 는 throw 하지 않는다 — 상태 코드를 직접 봐야 실패가 침묵하지 않는다.
  if (r.status === 409) {
    // 문구는 서버 메시지를 그대로 쓴다. 서비스 레이어엔 t() 가 없어 여기서 문자열을 만들면
    //   하드코딩이 되고 영어 사용자에게도 한국어가 나간다 — 비면 호출측(UI)이 t() 로 채운다.
    let msg = '';
    let cur: string | null = null;
    let byMe = false;
    let code = '';
    try {
      const j = await r.json();
      msg = j.message || '';
      code = j.code || '';
      cur = j.data?.current_updated_at ?? null;
      byMe = !!j.data?.by_me;
    } catch { /* non-json */ }
    if (code === 'post_locked_by_signature') throw new SignatureLockedError(msg);
    throw new StaleEditError(msg, cur, byMe);
  }
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'update failed');
  // 같은 창 안의 다른 화면(프로젝트 핀 탭 이름 등)이 바로 알 수 있게 — 저장 함수 **한 곳**에서 쏜다.
  //   임시저장(draft)은 서버가 소켓 broadcast 를 안 하므로 이 신호가 유일한 길이다(CLAUDE.md §16 (e)).
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('qdocs-post-saved', { detail: { id } }));
  }
  return j.data as PostDetail;
}

// N+67 — Post visibility 변경 (L1-L4 통일)
// 서명 요청을 보내면 함께 나가는 것 — 서버가 동결과 **같은 함수**로 판정한다(services/signatureCore.planOutboundScope).
export interface SignatureScope {
  files: { file_id: number; name: string | null; security_level: string; included: boolean }[];
  docs: { post_id: number; title: string; security_level: string; included: boolean }[];
  /** 서명 메일 하루 한도(2026-12-11) — 보내는 사람 기준 */
  mail_quota?: { max: number; used: number; remaining: number };
}
export async function fetchSignatureScope(postId: number): Promise<SignatureScope | null> {
  const r = await apiFetch(`/api/posts/${postId}/signature-scope`);
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  return j && j.success ? (j.data as SignatureScope) : null;
}

export async function updatePostVisibility(
  postId: number,
  body: { level: 'L1' | 'L2' | 'L3' | 'L4'; project_id?: number; target_member_ids?: number[] }
): Promise<{ id: number; vlevel: string; project_id: number | null; share_token?: string | null; target_member_ids?: number[] | null }> {
  const r = await apiFetch(`/api/posts/${postId}/visibility`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'visibility_change_failed');
  return j.data;
}

// D4 #62 — 문서 보안등급 변경. 일반 외로 상향 시 외부 공유 링크 무효화.
/** 보안등급을 내려 고객에게 새로 보이게 될 때 서버가 되묻는 오류(409) — 명단을 싣는다(2026-12-01) */
export class ClientExposureError extends Error {
  clients: Array<{ name: string | null; company: string | null }>;
  constructor(clients: Array<{ name: string | null; company: string | null }>) { super('client_exposure_confirm'); this.clients = clients; }
}
export async function updatePostSecurityLevel(
  postId: number,
  level: 'general' | 'internal' | 'confidential',
  opts: { confirmClientExposure?: boolean } = {},
): Promise<{ id: number; security_level: 'general' | 'internal' | 'confidential'; revoked_share: boolean; client_hidden?: number }> {
  const r = await apiFetch(`/api/posts/${postId}/security-level`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ level, ...(opts.confirmClientExposure ? { confirm_client_exposure: true } : {}) }),
  });
  const j = await r.json();
  if (r.status === 409 && j && j.code === 'client_exposure_confirm') throw new ClientExposureError(j.clients || []);
  if (!j.success) throw new Error(j.message || 'security_level_change_failed');
  return j.data;
}

// 공동 편집자 넣기·빼기 — 응답은 바뀐 뒤 목록. 실패는 서버 코드(widen_visibility_first 등)를 그대로 던진다.
export async function addPostEditor(postId: number, userId: number): Promise<PostCoEditor[]> {
  const r = await apiFetch(`/api/posts/${postId}/editors`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: userId }),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.code || j.message || 'editor_add_failed');
  return j.data;
}

export async function removePostEditor(postId: number, userId: number): Promise<PostCoEditor[]> {
  const r = await apiFetch(`/api/posts/${postId}/editors/${userId}`, { method: 'DELETE' });
  const j = await r.json();
  if (!j.success) throw new Error(j.code || j.message || 'editor_remove_failed');
  return j.data;
}

export async function deletePost(id: number): Promise<boolean> {
  const r = await apiFetch(`/api/posts/${id}`, { method: 'DELETE' });
  const j = await r.json();
  return !!j.success;
}

export async function attachToPost(postId: number, fileIds: number[]): Promise<void> {
  const r = await apiFetch(`/api/posts/${postId}/attachments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file_ids: fileIds }),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'attach failed');
}

export async function detachFromPost(postId: number, attachmentId: number): Promise<boolean> {
  const r = await apiFetch(`/api/posts/${postId}/attachments/${attachmentId}`, { method: 'DELETE' });
  const j = await r.json();
  return !!j.success;
}

// ─── 카테고리 마스터 (빈 카테고리 등록) ───
export async function createCategory(businessId: number, name: string, projectId: number | null = null): Promise<{ id: number; name: string; created: boolean }> {
  const r = await apiFetch('/api/posts/categories', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ business_id: businessId, project_id: projectId, name }),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'category create failed');
  return j.data;
}

/** 이름 변경 — 서버가 그 분류를 쓰던 문서의 값도 같이 옮긴다(moved 건수 반환). */
export async function renameCategory(categoryId: number, name: string): Promise<{ id: number; name: string; moved: number }> {
  const r = await apiFetch(`/api/posts/categories/${categoryId}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'category rename failed');
  return j.data;
}

/** 삭제 — 그 분류를 쓰던 문서는 남고 분류만 비워진다(cleared 건수 반환). */
export async function deleteCategory(categoryId: number): Promise<{ cleared: number }> {
  const r = await apiFetch(`/api/posts/categories/${categoryId}`, { method: 'DELETE' });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'category delete failed');
  return j.data || { cleared: 0 };
}

// ─── Brief (자료정리) ───
export interface BriefMeta {
  view_kind: 'time' | 'file';
  sources: Array<{ source: string; file_id: number | null }>;
  timeline_count: number;
  by_file_count: number;
  recommended_next_kind: string;
  recommended_next_reason: string;
  summary: string;
  timeline: Array<{ when: string; title: string; content: string; source: string }>;
  by_file: Array<{ source: string; summary: string; key_points: string[] }>;
  generated_at: string;
}
export interface BriefResult {
  post_id: number;
  title: string;
  brief_meta: BriefMeta;
  recommended_next_kind: string;
  recommended_next_reason: string;
}
// 텍스트 블록 + 파일 ID 들로 자료정리 post 생성. 한도 초과 시 throw 'cue_limit_exceeded'.
export async function createBrief(payload: {
  business_id: number;
  project_id?: number | null;
  conversation_id?: number | null;
  title: string;
  text_blocks?: string[];
  attached_file_ids?: number[];
  attached_post_ids?: number[];
}): Promise<BriefResult> {
  const r = await apiFetch('/api/posts/brief', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const j = await r.json();
  if (r.status === 429) {
    const e = new Error('cue_limit_exceeded') as Error & { usage?: { remaining: number; limit: number } };
    e.usage = j.usage;
    throw e;
  }
  if (!j.success) throw new Error(j.message || 'brief failed');
  return j.data as BriefResult;
}

// 자료정리에서 파생된 후속 문서 생성 (manual / ai)
export async function createFollowUp(parentId: number, payload: {
  mode: 'manual' | 'ai';
  kind: string;
  title?: string;
}): Promise<PostDetail> {
  const r = await apiFetch(`/api/posts/${parentId}/follow-up`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const j = await r.json();
  if (r.status === 429) {
    const e = new Error('cue_limit_exceeded') as Error & { usage?: { remaining: number; limit: number } };
    e.usage = j.usage;
    throw e;
  }
  if (!j.success) throw new Error(j.message || 'follow-up failed');
  return j.data as PostDetail;
}

// 자료정리에서 파생된 후속 문서 list
export interface FollowUpChild {
  id: number;
  title: string;
  category: string | null;
  created_at: string;
  author: { id: number; name: string } | null;
}
export async function fetchPostChildren(parentId: number): Promise<FollowUpChild[]> {
  const r = await apiFetch(`/api/posts/${parentId}/children`);
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'fetch children failed');
  return j.data as FollowUpChild[];
}

// ─── 공유 ───
export interface PostShareInfo { share_token: string; share_url: string; shared_at: string | null; }
export async function sharePost(postId: number): Promise<PostShareInfo> {
  const r = await apiFetch(`/api/posts/${postId}/share`, { method: 'POST' });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'share failed');
  return j.data as PostShareInfo;
}
export async function revokePostShare(postId: number): Promise<boolean> {
  const r = await apiFetch(`/api/posts/${postId}/share`, { method: 'DELETE' });
  const j = await r.json();
  return !!j.success;
}
export async function emailPostShare(postId: number, payload: { to: string | string[]; message?: string }): Promise<{ share_url: string; results: Array<{ to: string; sent: boolean }>; mail_disabled?: boolean }> {
  const r = await apiFetch(`/api/posts/${postId}/share/email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'email failed');
  return j.data;
}
export async function sharePostToChat(postId: number, payload: { conversation_id: number; message?: string }): Promise<{ message: { id: number }; share_url: string }> {
  const r = await apiFetch(`/api/posts/${postId}/share-to-chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'share-to-chat failed');
  return j.data;
}

// ─── 서명 받기 (Phase A) ───
export type SignatureStatus = 'pending' | 'sent' | 'viewed' | 'signed' | 'rejected' | 'expired' | 'canceled' | 'superseded';

export interface SignatureRequest {
  id: number;
  entity_type: 'post' | 'document';
  entity_id: number;
  business_id: number;
  requester_user_id: number;
  signer_email: string;
  signer_name: string | null;
  // 서명란 (2026-09-22) — slot NULL 이면 서명란 없이 받은 옛 요청(문서 끝 서명 영역)
  slot?: number | null;
  party?: 'us' | 'them';
  signer_user_id?: number | null;
  // 서명 항목 (2026-10-05) — 이 서명자가 채울 서명 칸 수 · 서명일/이름 자리 유무. null = 옛 요청(서명 칸 1)
  required_items?: { sign: number; date: boolean; name: boolean; roster?: boolean; captions?: (string | null)[] } | null;
  kind?: 'sign' | 'confirm';
  // 서명 링크 — **받는 사람 본인**(GET /signatures/received)에게만 온다. 진행표·생성 응답에는 없다(0-C C-1).
  token?: string;
  sign_url?: string;
  status: SignatureStatus;
  viewed_at: string | null;
  otp_verified: boolean;
  /** 본문도 인증번호 뒤에(2026-12-10) — 보안 링크 여부 · 인증 열람 횟수 · 마지막 시각 */
  view_otp?: boolean;
  view_unlock_count?: number;
  last_view_unlock_at?: string | null;
  signed_at: string | null;
  signed_ip: string | null;
  signature_image_b64: string | null;
  /** 채운 서명 칸 수(사인 + 회사 스탬프면 2) — 이미지는 GET /api/signatures/:id/image?i=0..n-1 */
  signature_image_count?: number;
  rejected_at: string | null;
  rejected_reason: string | null;
  /** 받는 쪽이 고른 것 — revise(수정 요청) | decline(서명 안 함). 옛 행 null = 거절 */
  rejected_kind?: 'revise' | 'decline' | null;
  /** 닫힌 회차의 행만 — 같은 값 = 같은 회차(이전 회차 묶음) */
  superseded_at?: string | null;
  note: string | null;
  expires_at: string;
  reminder_count: number;
  last_reminder_at: string | null;
  created_at: string;
}

/** 서명 회차 닫기 [고쳐서 다시 보내기] — 받는 쪽 서명 0 일 때만(아니면 code round_has_counterparty_signature) */
export async function closeSignatureRound(postId: number, reason?: string): Promise<{ closed: boolean; superseded_ids: number[] }> {
  const r = await apiFetch(`/api/posts/${postId}/signatures/close-round`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason: reason || null }),
  });
  const j = await r.json();
  if (!j.success) { const e = new Error(j.message || 'close round failed') as Error & { code?: string }; e.code = j.message; throw e; }
  return j.data;
}

export async function requestSignatures(postId: number, payload: {
  //   서명란(2026-09-22) — slot(칸 번호) · party('us' 보내는 쪽 = 멤버가 앱 안에서 서명 | 'them' 받는 쪽)
  signers: Array<{ email: string; name?: string; slot?: number; party?: 'us' | 'them'; user_id?: number }>;
  /** #239 — 'confirm' 이면 확인 요청(OTP 없음), 미지정/'sign' 이면 기존 서명 요청 */
  kind?: 'sign' | 'confirm';
  note?: string;
  /** 본문도 인증번호 뒤에(2026-12-10) — 내부·기밀 문서는 서버가 강제로 켠다 */
  view_otp?: boolean;
  expires_in_days?: number;
  send_chat?: boolean;
  conversation_id?: number;
}): Promise<{ signatures: SignatureRequest[]; chat_message_id: number | null; mail: MailResult; visibility_raised?: { from: string | null; to: string; audience: 'project' | 'members' } | null }> {
  const r = await apiFetch(`/api/posts/${postId}/signatures`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'signature request failed');
  // 배포 중에는 화면이 서버보다 먼저 나간다 — 옛 응답(mail 없음)이면 종전처럼 보낸 것으로 본다.
  const d = j.data;
  return { ...d, mail: d.mail ?? { sent: d.signatures.filter((x: SignatureRequest) => x.party !== 'us').length, failed: [], disabled: false } };
}

/** 서명 요청 미리보기 — 서버가 실제 서명본·메일과 같은 함수로 그린다(services/signaturePreview). 아무것도 보내지 않는다. */
export interface SignaturePreviewSigner { email: string; name?: string; slot?: number; party?: 'us' | 'them'; user_id?: number }
export interface SignaturePreview {
  title: string;
  html: string;
  html_signed: string | null;
  viewer_slot: number | null;
  mail: { to: string; from_name: string | null; subject: string; html: string } | null;
}
export async function fetchSignaturePreview(postId: number, body: string): Promise<SignaturePreview> {
  const r = await apiFetch(`/api/posts/${postId}/signature-preview`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) throw new Error(j?.message || 'preview_failed');
  return j.data as SignaturePreview;
}

export interface SignedDocView {
  has_signatures: boolean;
  html?: string; css?: string; title?: string;
  total?: number; signed?: number; complete?: boolean; frozen?: boolean;
  /** 서명 요청이 살아 있어 본문을 고칠 수 없다(서버 isPostSignatureLocked 그대로) — 화면은 [편집] 을 숨긴다 */
  edit_locked?: boolean;
}
/**
 * 서명본 — **서버가 조립한다**(services/signedDocument). 화면이 서명을 직접 끼우면
 * PDF·공유 링크와 갈라진다(설계 docs/SIGNATURE_FIELD_DESIGN.md §2).
 */
export async function getSignedHtml(postId: number): Promise<SignedDocView> {
  const r = await apiFetch(`/api/posts/${postId}/signed-html`);
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) return { has_signatures: false };
  return j.data as SignedDocView;
}

/** 서명 완료 문서 «파일로 저장» 결과 — 서버 services/signedPdfSave 응답 그대로 */
export interface SignedPdfSaveResult {
  already: boolean;
  file_id: number | null;
  file_name: string | null;
  project_id: number;
  security_level: 'general' | 'internal' | 'confidential';
  drive_backup: 'queued' | 'done' | 'not_connected' | 'excluded_security';
  download_url: string | null;
}
/**
 * 서명본 PDF(증명서 장 없음)를 그 문서의 프로젝트 > 파일에 저장한다 — POST /api/posts/:id/save-signed-pdf.
 *   같은 회차를 다시 누르면 새로 만들지 않고 있는 파일을 돌려준다(already). 실패는 서버 코드(message)를 던진다.
 */
export async function saveSignedPdfToFiles(postId: number): Promise<SignedPdfSaveResult> {
  const r = await apiFetch(`/api/posts/${postId}/save-signed-pdf`, { method: 'POST' });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) {
    const code = (j && (j.code || j.message)) || `HTTP ${r.status}`;
    throw new Error(r.status === 413 ? 'storage_quota_exceeded' : String(code));
  }
  return j.data as SignedPdfSaveResult;
}

/** 보내는 쪽 서명 — 인증번호 없이 로그인으로 본인 확인. 서버: POST /api/signatures/:id/sign-internal */
export async function signInternal(signatureId: number, items: Array<{ mode: 'draw' | 'image'; b64: string }>, consentText: string): Promise<void> {
  const r = await apiFetch(`/api/signatures/${signatureId}/sign-internal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ item_images: items, consent: true, consent_text: consentText }),
  });
  const j = await r.json().catch(() => null);
  // ★ 실패를 삼키지 않는다 — 삼키면 «눌렀는데 아무 일도 안 남» 이 된다.
  if (!r.ok || !j?.success) throw new Error(j?.message || 'sign_failed');
}

/**
 * 문서 복사 — 복사본은 **새 문서**다. 서명·공유 토큰·조회수는 따라가지 않는다
 * (따라가면 복사본이 원본인 척하게 된다). 서버 `POST /api/posts/:id/duplicate`.
 */
export async function duplicatePost(postId: number, title?: string): Promise<PostDetail> {
  const r = await apiFetch(`/api/posts/${postId}/duplicate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(title ? { title } : {}),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) throw new Error(j?.message || 'duplicate_failed');
  return j.data as PostDetail;
}

export async function listSignatures(postId: number): Promise<SignatureRequest[]> {
  const r = await apiFetch(`/api/posts/${postId}/signatures`);
  const j = await r.json();
  if (!j.success) return [];
  return j.data as SignatureRequest[];
}

export async function cancelSignature(id: number): Promise<boolean> {
  const r = await apiFetch(`/api/signatures/${id}`, { method: 'DELETE' });
  const j = await r.json();
  return !!j.success;
}

export async function remindSignature(id: number): Promise<{ sent: boolean; mail: MailResult; reminder_count: number }> {
  const r = await apiFetch(`/api/signatures/${id}/reminder`, { method: 'POST' });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'reminder failed');
  return j.data;
}

// ─── 휴지통 (문서·정보) — Irene 2026-08-31 ───────────────────────────────
//   여태 문서·정보는 지우면 즉시 영구 삭제였다. 파일 휴지통과 같은 계약으로 맞춘다.
export interface TrashedContent {
  kind: 'post' | 'kb';
  id: number;
  title: string;
  deleted_at: string;
  author: { id: number; name: string } | null;
  /** 보관 기간(30일)이 지나면 false — 눌러도 안 되는 버튼을 주지 않기 위해 서버가 판정한다 */
  restorable: boolean;
}

/** 휴지통 목록 + 이 워크스페이스의 보관기간.
 *  retentionDays 가 null 이면 서버가 판단 못 한 것 — 화면은 보관 문구를 **숨긴다**.
 *  30 같은 숫자를 폴백으로 두면 요금제와 다른 값을 사용자에게 단언하게 된다. */
export async function fetchContentTrash(
  businessId: number,
): Promise<{ items: TrashedContent[]; retentionDays: number | null }> {
  const r = await apiFetch(`/api/content-trash/${businessId}?limit=300`);
  if (!r.ok) return { items: [], retentionDays: null };
  const j = await r.json();
  if (!j.success) return { items: [], retentionDays: null };
  return { items: j.data as TrashedContent[], retentionDays: j.pagination?.retention_days ?? null };
}

export async function restoreContent(businessId: number, kind: 'post' | 'kb', id: number): Promise<boolean> {
  const r = await apiFetch(`/api/content-trash/${businessId}/${kind}/${id}/restore`, { method: 'POST' });
  if (!r.ok) {
    const j = await r.json().catch(() => null);
    throw new Error(j?.message || `HTTP ${r.status}`);
  }
  return true;
}

export async function purgeContent(businessId: number, kind: 'post' | 'kb', id: number): Promise<boolean> {
  const r = await apiFetch(`/api/content-trash/${businessId}/${kind}/${id}/purge`, { method: 'DELETE' });
  if (!r.ok) {
    const j = await r.json().catch(() => null);
    throw new Error(j?.message || `HTTP ${r.status}`);
  }
  return true;
}

// ─── 문서 AI 수정 (docs/DOC_AI_EDIT_DESIGN.md) ───────────────────────────────
//   제안은 무상태 — 반영 때 고른 칸의 {id, before, after} 를 그대로 다시 보낸다(서버가 칸 글을 대조한다).
//   실패는 서버 code 를 message 로 던진다(화면이 문구를 고른다). ★ apiFetch 는 throw 하지 않는다 — status 를 본다.
export interface AiEditLoc {
  kind: 'table' | 'heading' | 'list' | 'paragraph' | 'record';
  section?: string;
  level?: number;
  table?: number; row?: number; col?: number;
  row_head?: string; col_head?: string;
}
export interface AiEditChange {
  id: number;
  loc: AiEditLoc;
  before: string;
  after: string;
  segments: { t: 'eq' | 'del' | 'ins'; s: string }[];
  reason: string;
}
export interface AiEditProposal {
  base_updated_at: string;
  changes: AiEditChange[];
  summary: string;
  not_done: string[];
  dropped: number;
  emptied: number;
}

async function aiEditCall<T>(url: string, body: unknown): Promise<T> {
  const r = await apiFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (r.status === 429) throw new Error('too_many_requests');
  if (r.status === 422) throw new Error('cue_limit');
  if (!r.ok || !j || j.success === false) throw new Error((j && (j.code || j.message)) || `HTTP ${r.status}`);
  return j.data as T;
}

export function proposePostAiEdit(postId: number, instruction: string): Promise<AiEditProposal> {
  return aiEditCall<AiEditProposal>(`/api/posts/${postId}/ai-edit/propose`, { instruction });
}

export function applyPostAiEdit(
  postId: number,
  body: { base_updated_at: string; changes: { id: number; before: string; after: string }[]; instruction?: string; undo?: boolean },
): Promise<{ applied: number; before_revision_id: number | null; base_updated_at: string | null }> {
  return aiEditCall(`/api/posts/${postId}/ai-edit/apply`, body);
}


// ─── 문서 댓글 (2026-10-15, docs/DOC_COMMENTS_DESIGN.md) ───
//   볼 수 있는 범위는 서버가 정한다(고객은 shared 만). 화면은 meta 를 그대로 따른다.
export interface PostCommentRow {
  id: number;
  post_id: number;
  content: string;
  visibility: 'internal' | 'shared';
  user_id: number;
  author_name: string | null;
  author_kind: 'member' | 'client';
  created_at: string | null;
  can_delete: boolean;
}
export interface PostCommentsResult {
  items: PostCommentRow[];
  meta: { viewer_kind: 'member' | 'client'; can_share_with_clients: boolean };
}
export async function fetchPostComments(postId: number): Promise<PostCommentsResult> {
  const r = await apiFetch(`/api/posts/${postId}/comments`);
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) throw new Error(j?.message || `HTTP ${r.status}`);
  return { items: j.data || [], meta: j.meta || { viewer_kind: 'member', can_share_with_clients: false } };
}
export async function addPostComment(postId: number, content: string, visibility: string): Promise<PostCommentRow> {
  const r = await apiFetch(`/api/posts/${postId}/comments`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content, visibility }) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) throw new Error(j?.message || `HTTP ${r.status}`);
  return j.data;
}
export async function deletePostComment(postId: number, commentId: number): Promise<void> {
  const r = await apiFetch(`/api/posts/${postId}/comments/${commentId}`, { method: 'DELETE' });
  if (!r.ok) {
    const j = await r.json().catch(() => null);
    throw new Error(j?.message || `HTTP ${r.status}`);
  }
}
