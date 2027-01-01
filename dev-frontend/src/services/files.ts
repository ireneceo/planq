// 프로젝트 파일 허브 서비스
// Phase 2 — 실 API 연결 완료

import { apiFetch, apiUpload } from '../contexts/AuthContext';
import type { UploadProgress } from '../contexts/AuthContext';
import i18next from 'i18next';
import { seedFileBlob } from '../utils/fileBlobCache';

// 'linked' = 다른 프로젝트 소속인데 이 프로젝트에 «연결» 한 파일(2026-10-27, docs/PROJECT_REFS_DESIGN.md) — 프로젝트 파일 탭만
export type FileSource = 'direct' | 'chat' | 'task' | 'meeting' | 'post' | 'mail' | 'linked';
export type StorageProvider = 'planq' | 'gdrive';

export interface ProjectContext {
  id: number;
  name: string;
  color?: string | null;
}

/**
 * 이 파일을 **새 탭에서 원본 그대로** 열 수 있는가.
 *
 *   서버의 `services/fileServing.js` `isSafeInline()` 을 그대로 비춘 술어다 —
 *   액티브 콘텐츠(html·svg·xml·js…)는 서버가 언제나 `attachment` 로 내보내므로
 *   새 탭을 열어 봐야 다운로드가 시작될 뿐이다(2026-09-02 `.html` 렌더 사고로 만든 게이트).
 *   ★ 서버 쪽을 고치면 여기도 같이 고친다. 두 술어가 갈라지면 "열기" 가 거짓말이 된다.
 */
export function canOpenInNewTab(f: Pick<ProjectFile, 'mime_type' | 'file_name' | 'storage_provider' | 'external_url'>): boolean {
  // 외부 클라우드 원본은 그쪽 뷰어로 연다.
  if (f.storage_provider === 'gdrive' && f.external_url) return true;
  const ext = (f.file_name.split('.').pop() || '').toLowerCase();
  if (['html', 'htm', 'xhtml', 'shtml', 'svg', 'svgz', 'xml', 'js', 'mjs', 'mhtml', 'mht', 'eml', 'htc', 'xsl', 'xslt'].includes(ext)) return false;
  const m = (f.mime_type || '').toLowerCase().split(';')[0].trim();
  if (['text/html', 'image/svg+xml', 'application/xhtml+xml', 'text/xml', 'application/xml', 'text/javascript', 'application/javascript', 'message/rfc822'].includes(m)) return false;
  return m.startsWith('image/') || m.startsWith('video/') || m.startsWith('audio/')
    || m === 'application/pdf' || m === 'text/plain';
}

export interface ProjectFile {
  id: string;              // 'direct-12' / 'chat-45' / 'task-7' / 'meeting-3'
  source: FileSource;
  /** 이 파일이 걸리는 **모든** 출처. 출처는 배타적 폴더가 아니라 태그다 —
   *  프로젝트에 직접 올라간 파일이 채팅에도 붙어 있으면 두 곳 모두에서 보여야 한다.
   *  서버가 중복을 접으면서 합쳐 준다(utils/dedupeFileRows). 없으면 `[source]` 로 읽는다. */
  sources?: FileSource[];
  file_name: string;
  file_size: number;
  mime_type: string | null;
  uploader_id: number | null;
  uploader_name: string;
  uploaded_at: string;
  download_url: string;
  preview_url?: string;
  context?: { kind: 'conversation' | 'task' | 'meeting'; id: number; label: string };
  /** 접힌 행들이 들고 있던 맥락까지 합친 것 (대화방·업무 이름). */
  contexts?: { kind: 'conversation' | 'task' | 'meeting'; id: number; label: string }[];
  project_context?: ProjectContext | null;
  folder_id: number | null;
  deletable: boolean;
  storage_provider: StorageProvider;
  external_id?: string | null;
  external_url?: string | null;
  // #379 — Drive 사본이 지워져 미러가 끊긴 상태(원본은 PlanQ 에 그대로 있다)
  gdrive_mirror_id?: string | null;
  gdrive_unmirrored?: boolean;
  /** Drive 사본이 PlanQ 와 다른데 반영하지 못한 이유(서버 gdriveMirrorSync). null = 문제 없음.
   *  값: edit_too_large · edit_quota · edit_ext · edit_download_failed · edit_not_applied · trash_held · trash_retry — 모르는 값도 그대로 보인다. */
  drive_sync_issue?: string | null;
  // N+67 — visibility 필드 (source='direct' 일 때만 변경 가능)
  visibility?: 'L1' | 'L2' | 'L3' | 'L4' | null;
  /** «검색에서 숨기기» — 제한(L2) 자료가 잠금 줄로도 안 나온다(services/lockedDiscovery). */
  hide_existence?: boolean;
  /** «특정 멤버»(L2) 명단 — 서버 fileMemberList 그대로. 그 밖의 등급은 null. */
  target_member_ids?: number[] | null;
  security_level?: 'general' | 'internal' | 'confidential';  // D4 #62
  /** Cue 가 이 파일 **내용**을 읽는가. 판정은 서버의 `services/fileIndex.indexability`
   *  한 함수다 — 화면에서 다시 계산하지 않는다(공식이 두 벌이면 이미 갈라져 있다).
   *  `source='direct'` 인 행에만 실려 온다(첨부만 있는 행은 판정 근거가 없다). */
  cue_read?: { ok: boolean; reason?: string };
  project_id?: number | null;
  // 검색용 메타 — 파일명만으로 못 찾는 자료(영상·스캔본)를 위해
  description?: string | null;
  tags?: string[] | null;
  /** source 'linked' — 원본 파일 id · 소속 프로젝트(보는 사람이 볼 수 있을 때만) */
  linked_file_id?: number;
  home_project?: { id: number; name: string; color: string | null } | null;
}

/** 파일 메타(이름·설명·태그·고객 연결) 편집. 권한은 삭제와 같은 술어(본인 업로드·오너·PM).
 *  client_id: 숫자면 그 고객의 자료로 붙이고, null 이면 해제한다. 서버가 워크스페이스 소속을 확인한다. */
export async function updateFileMeta(
  businessId: number,
  fileId: string,
  patch: { file_name?: string; description?: string | null; tags?: string[]; client_id?: number | null },
): Promise<{ file_name: string; description: string | null; tags: string[] } | null> {
  const parsed = parseFileId(fileId);
  if (!parsed || parsed.source !== 'direct') return null;
  const r = await apiFetch(`/api/files/${businessId}/${parsed.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  if (!j?.success || !j?.data) return null;
  return { file_name: j.data.file_name, description: j.data.description ?? null, tags: j.data.tags || [] };
}

// N+67 — File visibility 변경 API
export async function updateFileVisibility(
  businessId: number,
  fileId: number,
  // project_id: 명시할 때만 소속을 바꾼다(null = 프로젝트에서 빼기). 안 보내면 소속 그대로(2026-11-27).
  body: { level: 'L1' | 'L2' | 'L3' | 'L4'; project_id?: number | null; target_member_ids?: number[] }
): Promise<{ id: number; visibility: string; project_id: number | null; target_member_ids: number[] | null;
  /** 가시성을 좁히면(예: L3→L1) 서버가 Drive 공유 사본을 거둔다 — 그 결과.
   *  ★ 보안등급 쪽과 **같은 축**이다. 여기만 안 읽으면 "개인으로 내렸는데 사본은 공유 폴더에
   *    그대로" 를 사용자가 모른다(Fable 10차 #4). */
  drive_copy?: 'removed' | 'shared' | 'is_origin' | 'failed' | 'none' }> {
  const r = await apiFetch(`/api/files/${businessId}/${fileId}/visibility`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'visibility_change_failed');
  return j.data;
}

// D4 #62 — 파일 보안등급 변경 (general/internal/confidential). 일반 외로 상향 시 외부 공유 링크 무효화.
export type FileSecurityLevel = 'general' | 'internal' | 'confidential';
export async function updateFileSecurityLevel(
  businessId: number,
  fileId: number,
  level: FileSecurityLevel,
): Promise<{ id: number; security_level: FileSecurityLevel; revoked_share: boolean;
  /** Drive 사본을 실제로 거뒀는가 — 'removed' | 'shared' | 'is_origin' | 'failed' | 'none'.
   *  ★ 화면이 **반드시 읽어야 한다.** 대외비로 바꿨는데 사본이 남아 있으면(토큰 만료·Drive 원본)
   *    사용자는 «비밀로 바꿨다» 고 믿는데 실제로는 남아 있다. 백엔드만 고치고 화면을 안 붙이면
   *    고친 것이 아니다(memory feedback_backend_done_ui_missing). */
  drive_copy?: 'removed' | 'shared' | 'is_origin' | 'failed' | 'none' }> {
  const r = await apiFetch(`/api/files/${businessId}/${fileId}/security-level`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ level }),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'security_level_change_failed');
  return j.data;
}

export interface FileFolder {
  id: number;
  name: string;
  parent_id: number | null;
  sort_order: number;
  /** 이 폴더가 어느 프로젝트 것인가 — Q file(워크스페이스) 목록에서만 채워진다.
   *  프로젝트 상세의 폴더 목록은 그 프로젝트 것만 오므로 null 이다.
   *  ★ Q file 의 파일 목록은 프로젝트 파일을 **이미** 담고 있었는데 폴더만 빠져 있어서,
   *    파일은 보이는데 그 폴더로 갈 수 없었다(#417). */
  project_id?: number | null;
  project_name?: string | null;
  /** 폴더 공유 링크(#469)가 켜져 있나 — 멤버에게만 온다(고객 응답엔 없음). 토큰 자체는 응답에 싣지 않는다. */
  share_on?: boolean;
  share_expires_at?: string | null;
  share_password_set?: boolean;
}

export interface StorageStatus {
  provider: StorageProvider;
  bytes_used: number;
  bytes_quota: number;
  file_count: number;
  plan: 'free' | 'basic' | 'pro';
}

export interface UploadResult {
  success: boolean;
  file?: ProjectFile;
  /** 실패 사유 **코드**. 화면은 이것을 `uploadErrorText()` 로 문장으로 바꾼다
   *  (코드를 그대로 보여 주면 "실패" 만 뜨고 이유를 알 수 없다 — 2026-09-14 신고). */
  message?: string;
  /** 그 사유가 크기 한도일 때의 한도(바이트). 문장에 숫자를 넣기 위한 것. */
  limitBytes?: number;
  /** HTTP 상태. 화면이 **«실패» 와 «잠깐 기다리면 되는 것»** 을 가르는 유일한 단서다.
   *  (2026-09-24 — 여태 문장만 넘겨서 429 도 영구 실패로 그려졌다.) */
  status?: number;
  /** 429 일 때 다시 시도해도 되는 시점까지의 밀리초. 서버 `RateLimit-Reset`/`Retry-After` 에서 읽는다. */
  retryAfterMs?: number;
}

// ─── id 접두어 파서 ───
// 'direct-12' 같은 합성 id 에서 숫자 id 를 꺼낸다.
//   ★ 호출부에서 Number(id) 로 때우면 안 된다 — 'direct-12' 는 NaN 이 되고, 그 NaN 이 URL 에
//     그대로 실려 존재하지 않는 경로를 때린다(운영 #390: 공유 링크가 아예 안 만들어지던 정체).
export function parseFileId(composite: string): { source: FileSource; id: number } | null {
  const m = composite.match(/^(direct|chat|task|meeting)-(\d+)$/);
  if (!m) return null;
  return { source: m[1] as FileSource, id: Number(m[2]) };
}

// ─── API 래퍼 ───

// 사이클 N+55 — auto-paginate 헬퍼.
// N+50 백엔드 pagination cap (default 500 / max 1000) 에 맞춰 frontend 가 자동 누적.
// has_more=true 면 다음 page fetch — 최대 5 페이지 = 5000 항목 cap (무한 루프 방지).
// UI 변경 X — 사용자에게는 단일 array 로 보임 (1000+ 워크스페이스에서도 정상).
const AUTO_PAGINATE_MAX_PAGES = 5;
const AUTO_PAGINATE_LIMIT = 1000; // 백엔드 max 와 일치

async function fetchAllPages<T>(buildUrl: (page: number, limit: number) => string): Promise<T[]> {
  const collected: T[] = [];
  for (let page = 1; page <= AUTO_PAGINATE_MAX_PAGES; page++) {
    const r = await apiFetch(buildUrl(page, AUTO_PAGINATE_LIMIT));
    const j = await r.json();
    if (!j.success) {
      // ★ 첫 페이지부터 실패한 것은 "결과가 없음" 이 아니라 **못 불러온 것**이다.
      //   여태는 빈 배열을 돌려줘서 화면이 "아직 파일이 없어요" 를 띄웠고,
      //   사용자는 파일이 사라진 것으로 읽었다(500 재현으로 실측).
      //   2페이지 이후 실패는 부분 성공이라 있는 만큼 돌려준다(종전 동작 유지).
      if (page === 1) throw new Error(j.message || `HTTP ${r.status}`);
      break;
    }
    const data = (j.data || []) as T[];
    collected.push(...data);
    const pag = j.pagination;
    // pagination 메타 없는 옛 응답 — 첫 페이지로 끝
    if (!pag) break;
    if (!pag.has_more) break;
  }
  return collected;
}

export async function fetchProjectFiles(projectId: number): Promise<ProjectFile[]> {
  // /api/projects/:id/files — pagination 미적용 라우트 (project 단위 작음). single fetch.
  const r = await apiFetch(`/api/projects/${projectId}/files`);
  const j = await r.json();
  if (!j.success) return [];
  return (j.data || []) as ProjectFile[];
}

export async function fetchWorkspaceFiles(businessId: number): Promise<ProjectFile[]> {
  // /api/projects/workspace/:bizId/all-files — N+50 pagination (default 500 / max 1000).
  // auto-paginate 로 5000 항목까지 자동 누적.
  return fetchAllPages<ProjectFile>((page, limit) =>
    `/api/projects/workspace/${businessId}/all-files?page=${page}&limit=${limit}`
  );
}

/** 고객에 붙어 있는 파일 한 줄의 모양 — `GET /api/files/:biz` 는 File 행을 그대로 돌려준다
 *  (여기 id 는 **숫자**다. 위 ProjectFile 의 'direct-12' 꼴 합성 id 와 다르다). */
export interface ClientFileRow {
  id: number;
  file_name: string;
  file_size: number | null;
  mime_type: string | null;
  created_at?: string;
}

/** 이 고객의 자료(파일). 연결·해제는 updateFileMeta 의 client_id 로 한다. */
export async function fetchClientFiles(businessId: number, clientId: number): Promise<ClientFileRow[]> {
  const r = await apiFetch(`/api/files/${businessId}?client_id=${clientId}&limit=200`);
  if (!r.ok) return [];
  const j = await r.json().catch(() => null);
  if (!j?.success || !Array.isArray(j.data)) return [];
  return (j.data as ClientFileRow[]).map((x) => ({
    id: Number(x.id),
    file_name: String(x.file_name || ''),
    file_size: x.file_size ?? null,
    mime_type: x.mime_type ?? null,
    created_at: x.created_at,
  }));
}

// N+30 — 개인 보관함 (Personal Vault) 파일 list
// 본인 업로드 + visibility=L1 + project_id=null 만 (PERSONAL_VAULT_DESIGN.md §2)
// backend GET /api/personal-vault/:bizId/files 응답 형식을 ProjectFile shape 로 어댑트.
// 사이클 N+55 — pagination auto-paginate.
export async function fetchPersonalFiles(businessId: number): Promise<ProjectFile[]> {
  const raw = await fetchAllPages<{
    id: number; file_name: string; mime_type: string; file_size: number; created_at: string;
    preview_url?: string;
  }>((page, limit) => `/api/personal-vault/${businessId}/files?page=${page}&limit=${limit}`);
  return raw.map(f => ({
    id: `direct-${f.id}`,
    source: 'direct' as FileSource,
    file_name: f.file_name,
    file_size: Number(f.file_size),
    mime_type: f.mime_type,
    uploader_id: 0,        // 본인 자산이라 서버에서 표시 안 함
    uploader_name: '나',
    uploaded_at: f.created_at,
    download_url: `/api/files/${businessId}/${f.id}/download`,
    preview_url: f.preview_url,   // 이미지 썸네일 — 어댑터가 버리면 카드가 빈 채로 렌더된다
    folder_id: null,
    deletable: true,        // 본인 자산이므로 항상 삭제 가능
    storage_provider: 'planq' as StorageProvider,
    project_context: null,  // personal vault — 프로젝트 컨텍스트 없음
  }));
}

export async function fetchFolders(projectId: number): Promise<FileFolder[]> {
  const r = await apiFetch(`/api/folders/projects/${projectId}`);
  const j = await r.json();
  if (!j.success) return [];
  return (j.data || []) as FileFolder[];
}

export async function createFolder(projectId: number, name: string, parentId: number | null): Promise<FileFolder> {
  const r = await apiFetch(`/api/folders/projects/${projectId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, parent_id: parentId })
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'create folder failed');
  return j.data as FileFolder;
}

// ─── 워크스페이스 폴더 (프로젝트에 속하지 않는 파일) — Irene 2026-08-31 ────────
//   운영 파일의 95% 가 프로젝트 없는 파일인데 여태 폴더를 만들 길이 없었다.
//   이름 변경·삭제·순서는 id 기반 공용 라우트를 그대로 쓴다(아래).
export async function fetchWorkspaceFolders(businessId: number): Promise<FileFolder[]> {
  const r = await apiFetch(`/api/folders/workspace/${businessId}`);
  if (!r.ok) return [];
  const j = await r.json();
  return j.success ? ((j.data || []) as FileFolder[]) : [];
}

export async function createWorkspaceFolder(businessId: number, name: string, parentId: number | null): Promise<FileFolder> {
  const r = await apiFetch(`/api/folders/workspace/${businessId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, parent_id: parentId }),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'create folder failed');
  return j.data as FileFolder;
}

export async function renameFolder(folderId: number, name: string): Promise<boolean> {
  const r = await apiFetch(`/api/folders/${folderId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name })
  });
  const j = await r.json();
  return !!j.success;
}

/**
 * 폴더 삭제. `contents` 로 **안의 파일을 어떻게 할지** 고른다.
 *   · `'move'`(기본) — 파일은 부모 폴더로 옮긴다(종전 동작).
 *   · `'delete'`     — 파일도 휴지통으로. 복구 가능.
 * 서버가 `files_affected` 로 **몇 개가 영향받았는지** 돌려준다 — 화면이 결과를 말할 수 있어야 한다.
 */
/** 폴더 삭제 결과 중 확인창이 알아야 할 것 — 지울 수 없는 파일이 있어 거절된 경우. */
export type FolderDeleteOutcome = { blockedCount: number };

export async function deleteFolder(
  folderId: number,
  contents: 'move' | 'delete' = 'move',
): Promise<{ ok: boolean; filesAffected: number; contents: 'move' | 'delete'; blockedCount: number }> {
  const r = await apiFetch(`/api/folders/${folderId}?contents=${contents}`, { method: 'DELETE' });
  const j = await r.json();
  return {
    ok: !!j.success,
    // 403 folder_has_files_you_cannot_delete — 지울 권한이 없는 파일 수(서버는 아무것도 지우지 않았다)
    blockedCount: j?.message === 'folder_has_files_you_cannot_delete' ? (Number(j?.blocked_count) || 0) : 0,
    filesAffected: Number(j?.data?.files_affected) || 0,
    contents: (j?.data?.contents === 'delete' ? 'delete' : 'move'),
  };
}

export async function reorderFolder(folderId: number, direction: 'up' | 'down'): Promise<boolean> {
  const r = await apiFetch(`/api/folders/${folderId}/reorder`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ direction })
  });
  const j = await r.json();
  return !!j.success;
}

/**
 * 구글 문서 **바로가기 파일**인가 — 확장자로만 판정한다(mime 은 octet-stream 으로 온다).
 * ★ 서버 `services/googleShortcut.js` 의 KINDS 와 **같은 목록**이어야 한다. 한쪽만 늘리면
 *   화면은 버튼을 띄우는데 서버가 400 을 주거나, 그 반대가 된다.
 */
const GOOGLE_SHORTCUT_EXTS = ['gdoc', 'gsheet', 'gslides', 'gdraw', 'gform', 'gscript'];
export function isGoogleShortcut(fileName: string | null | undefined): boolean {
  const m = /\.([a-z0-9]+)$/i.exec(String(fileName || ''));
  return !!m && GOOGLE_SHORTCUT_EXTS.includes(m[1].toLowerCase());
}

/**
 * 바로가기 안에 든 **문서 주소**를 받아온다. 바로가기가 아니거나 못 읽으면 null.
 *
 * ★ 2026-09-20 (Irene: *"왜 구글 드라이브에서 열려? 문서로 열려야지?"*) — `.gdoc` 은 문서가
 *   아니라 172 바이트짜리 링크다. 그 «링크 파일» 의 Drive 주소를 열면 Drive 가 미리보기를
 *   만들지 못해 "No preview available" 이 뜬다. 안에 든 문서 id 로 docs.google.com 을 연다.
 */
export async function fetchShortcutUrl(businessId: number, fileId: string): Promise<string | null> {
  const parsed = parseFileId(fileId);
  if (!parsed) return null;
  // 업무 첨부(task-)도 같은 문이 있다(2026-10-25) — Q file 목록의 업무 첨부·업무 상세 첨부가 이 길로 온다.
  if (parsed.source === 'task') return fetchShortcutFrom(`/api/tasks/attachments/${parsed.id}/shortcut`);
  // 채팅 첨부(chat-)도 — 프로젝트>파일·Q file 의 채팅 행 [새 탭에서 열기] (2026-10-29)
  if (parsed.source === 'chat') return fetchShortcutFrom(`/api/message-attachments/${parsed.id}/shortcut`);
  if (parsed.source !== 'direct') return null;
  return fetchShortcutFrom(`/api/files/${businessId}/${parsed.id}/shortcut`);
}

/** 첨부의 내려받기 주소 → 바로가기 주소를 묻는 곳. 모르는 모양이면 null(묻지 않는다).
 *  ★ 2026-10-25 (Irene: *"구글 문서 파일을 업무상세 파일추가에 넣었더니 … 링크를 읽지 못했습니다"*) —
 *    첨부 미리보기는 업무·채팅 첨부를 함께 그려 id 접두만으로는 출처를 가를 수 없다. 내려받기 주소가 출처다. */
export function shortcutEndpointOf(downloadUrl: string | null | undefined): string | null {
  const u = String(downloadUrl || '').split('?')[0];
  let m = /^\/api\/tasks\/attachments\/(\d+)\/download$/.exec(u);
  if (m) return `/api/tasks/attachments/${m[1]}/shortcut`;
  m = /^\/api\/message-attachments\/(\d+)\/download$/.exec(u);
  if (m) return `/api/message-attachments/${m[1]}/shortcut`;
  m = /^\/api\/files\/(\d+)\/(\d+)\/download$/.exec(u);
  if (m) return `/api/files/${m[1]}/${m[2]}/shortcut`;
  return null;
}

export async function fetchShortcutFrom(endpoint: string): Promise<string | null> {
  try {
    const r = await apiFetch(endpoint);
    if (!r.ok) return null;
    const j = await r.json();
    const url = j?.data?.url;
    // 주소는 서버가 조립하지만, 화면도 한 번 더 본다 — 링크를 보증하는 것은 우리 화면이다.
    return typeof url === 'string' && /^https:\/\/(docs|script)\.google\.com\//.test(url) ? url : null;
  } catch { return null; }
}

export async function moveFile(businessId: number, fileId: string, folderId: number | null): Promise<boolean> {
  const parsed = parseFileId(fileId);
  if (!parsed || parsed.source !== 'direct') return false;
  const r = await apiFetch(`/api/files/${businessId}/${parsed.id}/move`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folder_id: folderId })
  });
  const j = await r.json();
  return !!j.success;
}

// 업로드 응답 안전 파싱.
//   nginx 의 413(Request Entity Too Large)은 **HTML 페이지**로 온다 — r.json() 이 SyntaxError 를 던진다.
//   호출부(문서 저장 등)가 그 예외를 삼키지 못하면 "파일 하나 때문에 글 저장 전체가 실패" 로 번진다.
//   실제 신고(#365): Q docs 에 영상을 첨부하면 문서 저장이 안 됐다.
//
//   message 는 **코드**만 돌려준다 (사용자 문구는 화면에서 t() 로 만든다).
// ★ 영상 등 큰 파일 정책 (Irene 확정 2026-08-24)
//   "영상은 Drive 에만 업로드되는 걸로 안내하고, 기준 이상은 Drive 를 연결해야 한다고 안내하고,
//    연결되어 있으면 Drive 에만 올리면 되지 않아?"
//
//   자체 스토리지 경로는 앞단 nginx `client_max_body_size` 와 플랜 파일당 한도에 걸린다.
//   그 한도를 넘는 파일은 **외부 클라우드(Drive)로만** 올릴 수 있다 — 백엔드 plan.can('upload_file')
//   이 이미 `ctx.external` 이면 플랜 한도·쿼터를 건너뛰고 5GB 까지 허용한다.
//   여기서 올리기 **전에** 걸러 사용자에게 이유와 다음 행동을 말한다.
//   (여태는 nginx 가 413 HTML 을 돌려주고 화면은 아무 말도 못 해 "그냥 안 됨" 으로 보였다.)
/** 업로드 한도 — **서버가 정본**이다 (`GET /api/files/:biz/storage` 의 `upload`).
 *
 *  ★ 2026-09-14 이전에는 여기 `SELF_STORAGE_MAX_BYTES = 50MB` 가 하드코딩돼 있었다.
 *    그 숫자는 basic 플랜에서만 우연히 맞았고(free 5·starter 20·pro 100·enterprise 200MB),
 *    무엇보다 **Drive 로 라우팅되는 업로드에는 해당되지 않는다**(서버는 5GB 까지 받는다).
 *    그래서 Drive 를 연결해 둔 워크스페이스에서도 60MB 파일이 화면 단계에서 막혔다 —
 *    그리고 그 안내가 "Drive 를 연결하세요" 였다. 이미 연결돼 있는데.
 *    숫자를 두 벌 두지 않는다(memory `feedback_same_value_multiple_formulas`). */
export interface UploadLimits {
  self_max_bytes: number;
  external_max_bytes: number;
  /** nginx 가 요청 자체를 막는 상한(0 = 모름). 플랜 한도보다 작으면 이것이 진짜 한도다. */
  proxy_max_bytes: number;
  /** Drive·S3 로 흘릴 준비가 됐는가(토큰+루트 폴더). 실제로 타려면 맥락도 필요하다 — 아래 참조. */
  external_ready: boolean;
  external_provider: 'gdrive' | 's3' | null;
  /** 워크스페이스 저장공간 — 파일을 올리는 화면이 **한도에 언제 닿는지 미리** 말하려면 필요하다.
   *  (Irene 2026-09-20: *"언제 한도에 도달하는지 미리 알려주고"*)
   *  경고 카드는 대시보드에만 있어서, 정작 올리는 자리에서는 남은 양을 알 수 없었다.
   *  `bytes_quota === null` 은 무제한(Enterprise). */
  bytes_used: number;
  bytes_quota: number | null;
}

const LIMITS_TTL_MS = 60 * 1000;
const limitsCache = new Map<number, { at: number; v: UploadLimits }>();

export async function getUploadLimits(businessId: number): Promise<UploadLimits | null> {
  const hit = limitsCache.get(businessId);
  if (hit && Date.now() - hit.at < LIMITS_TTL_MS) return hit.v;
  try {
    const r = await apiFetch(`/api/files/${businessId}/storage`);
    const j = await r.json();
    const u = j?.data?.upload;
    if (!u) return null;
    const v: UploadLimits = {
      self_max_bytes: Number(u.self_max_bytes) || 0,
      external_max_bytes: Number(u.external_max_bytes) || 0,
      proxy_max_bytes: Number(u.proxy_max_bytes) || 0,
      external_ready: !!u.external_ready,
      external_provider: (u.external_provider as UploadLimits['external_provider']) ?? null,
      bytes_used: Number(j?.data?.bytes_used) || 0,
      bytes_quota: j?.data?.bytes_quota == null ? null : Number(j.data.bytes_quota),
    };
    limitsCache.set(businessId, { at: Date.now(), v });
    return v;
  } catch {
    return null;   // 한도를 모르면 막지 않는다 — 아래 참조
  }
}

/** 마지막으로 받아 둔 한도(동기). 문장에 숫자를 넣을 때만 쓴다. */
export function peekUploadLimits(businessId: number): UploadLimits | null {
  return limitsCache.get(businessId)?.v ?? null;
}

/** 올리기 **전에** 크기로 막을 이유가 있는가. 서버 업로드 라우트와 같은 술어로 판정한다:
 *  `외부로 간다 = (Drive·S3 준비됨) AND (프로젝트 또는 대화 맥락 있음)`.
 *
 *  ★ 한도를 못 가져오면 **막지 않는다.** 모르는 값으로 미리 막는 것이 바로 이번 사고였다 —
 *    판정은 서버에게 넘기고, 서버는 이유가 담긴 JSON 을 준다.
 *  반환: 막을 이유가 없으면 null. */
export async function preflightUploadSize(
  businessId: number, size: number, hasContext: boolean
): Promise<{ code: string; limitBytes: number } | null> {
  const lim = await getUploadLimits(businessId);
  if (!lim) return null;
  const external = lim.external_ready && hasContext;
  // ★ nginx 상한이 먼저다 — 그보다 크면 어느 길(자체·Drive)로도 서버에 닿지 않는다.
  //   Drive 연결을 권하는 안내를 띄우면 거짓말이 된다(연결해도 똑같이 막힌다).
  if (lim.proxy_max_bytes && Number(size || 0) > lim.proxy_max_bytes) {
    return { code: 'file_size_exceeded', limitBytes: lim.proxy_max_bytes };
  }
  const cap = external ? lim.external_max_bytes : lim.self_max_bytes;
  if (!cap || Number(size || 0) <= cap) return null;
  if (external) return { code: 'file_size_exceeded', limitBytes: cap };
  // 자체 스토리지 한도를 넘었다 — 남은 길이 두 가지이고, **어느 길인지에 따라 안내가 다르다.**
  return lim.external_ready
    ? { code: 'needs_context_for_large_file', limitBytes: cap }   // 연결은 돼 있다. 프로젝트·대화에 올리면 된다
    : { code: 'needs_drive_for_large_file', limitBytes: cap };    // 연결부터 필요하다
}

/**
 * 429 일 때 «언제 다시 시도해도 되는가». express-rate-limit 이 `standardHeaders` 로 주는
 *   `RateLimit-Reset`(초) 를 먼저 보고, 없으면 `Retry-After`(초), 그것도 없으면 보수적으로 15초.
 *   ★ 상한을 둔다 — 서버가 큰 값을 주더라도 화면이 몇 분씩 멈춰 있으면 «멈춘 것» 으로 보인다.
 */
function retryAfterMsOf(r: Response): number {
  const raw = r.headers.get('RateLimit-Reset') || r.headers.get('Retry-After') || '';
  const sec = Number(String(raw).trim());
  const ms = Number.isFinite(sec) && sec > 0 ? sec * 1000 : 15000;
  return Math.min(Math.max(ms, 1000), 65000);
}

async function readUploadResponse(r: Response): Promise<
  { ok: true; data: any } | { ok: false; message: string; status: number; retryAfterMs?: number }
> {
  const retryAfterMs = r.status === 429 ? retryAfterMsOf(r) : undefined;
  let j: any = null;
  try {
    j = await r.json();
  } catch {
    // JSON 이 아니다 = 프록시/서버가 낸 오류 페이지 (대표적으로 nginx 413)
    return {
      ok: false, status: r.status, retryAfterMs,
      message: r.status === 413 ? 'file_size_exceeded' : `upload_failed_${r.status}`,
    };
  }
  if (!r.ok || !j?.success || !j?.data) {
    // 서버는 사람 문장을 ko/en 두 벌로 준다(`buildQuotaError`). 보는 사람 언어로 고른다 —
    //   공개 링크가 아니어도 워크스페이스에 영어 사용자가 있다(2026-09-14).
    const lng = String(i18next.language || 'ko').toLowerCase();
    const msg = lng.startsWith('ko') ? j?.message : (j?.message_en || j?.message);
    return { ok: false, status: r.status, retryAfterMs, message: msg || `upload_failed_${r.status}` };
  }
  return { ok: true, data: j.data };
}

/** 업로드 진행률·취소 옵션 — 두 업로드 경로 공통 */
export interface UploadHooks {
  onProgress?: (p: UploadProgress) => void;
  signal?: AbortSignal;
}

export async function uploadProjectFile(
  businessId: number,
  projectId: number,
  file: File,
  options?: { folderId?: number | null } & UploadHooks
): Promise<UploadResult> {
  // 프로젝트 업로드는 **맥락이 있다** → Drive 가 연결돼 있으면 그쪽으로 흐른다(5GB 까지).
  const pre = await preflightUploadSize(businessId, file.size, true);
  if (pre) return { success: false, message: pre.code, limitBytes: pre.limitBytes };
  const fd = new FormData();
  fd.append('file', file);
  fd.append('project_id', String(projectId));
  if (options?.folderId != null) fd.append('folder_id', String(options.folderId));

  const r = await apiUpload(`/api/files/${businessId}`, fd,
    { onProgress: options?.onProgress, signal: options?.signal });
  const parsed = await readUploadResponse(r);
  if (!parsed.ok) {
    return { success: false, message: parsed.message, status: parsed.status, retryAfterMs: parsed.retryAfterMs };
  }

  const f = parsed.data;
  seedJustUploaded(`/api/files/${businessId}/${f.id}/download`, file, Number(f.file_size));
  return {
    success: true,
    file: {
      id: `direct-${f.id}`,
      source: 'direct',
      file_name: f.file_name,
      file_size: Number(f.file_size),
      mime_type: f.mime_type,
      uploader_id: f.uploader_id,
      uploader_name: '나',
      uploaded_at: f.created_at || new Date().toISOString(),
      download_url: `/api/files/${businessId}/${f.id}/download`,
      preview_url: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined,
      folder_id: f.folder_id,
      deletable: true,
      storage_provider: (f.storage_provider || 'planq') as StorageProvider,
    }
  };
}

// "내 파일" — 프로젝트에 배정하지 않은 개인 업로드 (project_id 없음)
// opts.conversationId / opts.projectId — 채팅/프로젝트 컨텍스트가 있으면 전달.
//   • Drive 연동 시 conversation_id 만 있어도 Drive 의 "Conversations" 폴더로 라우팅 → 자체 스토리지 쿼터/사이즈 한도 모두 우회.
export async function uploadMyFile(
  businessId: number,
  file: File,
  opts?: { conversationId?: number | null; projectId?: number | null; attachFor?: 'event' } & UploadHooks
): Promise<UploadResult> {
  // 맥락(프로젝트·대화)이 있을 때만 Drive 로 흐른다 — 서버 `useGdrive` 와 같은 조건.
  const pre = await preflightUploadSize(businessId, file.size, !!(opts?.conversationId || opts?.projectId));
  if (pre) return { success: false, message: pre.code, limitBytes: pre.limitBytes };
  const fd = new FormData();
  fd.append('file', file);
  if (opts?.conversationId) fd.append('conversation_id', String(opts.conversationId));
  if (opts?.projectId) fd.append('project_id', String(opts.projectId));
  // 일정 미팅자료 — 서버가 «나만 보기» 대신 참석자가 열 수 있는 범위(L2/L3)로 올린다(#411).
  if (opts?.attachFor) fd.append('attach_for', opts.attachFor);
  const r = await apiUpload(`/api/files/${businessId}`, fd,
    { onProgress: opts?.onProgress, signal: opts?.signal });
  const parsed = await readUploadResponse(r);
  if (!parsed.ok) {
    return { success: false, message: parsed.message, status: parsed.status, retryAfterMs: parsed.retryAfterMs };
  }
  const f = parsed.data;
  seedJustUploaded(`/api/files/${businessId}/${f.id}/download`, file, Number(f.file_size));
  return {
    success: true,
    file: {
      id: `direct-${f.id}`,
      source: 'direct',
      file_name: f.file_name,
      file_size: Number(f.file_size),
      mime_type: f.mime_type,
      uploader_id: f.uploader_id,
      uploader_name: '나',
      uploaded_at: f.created_at || new Date().toISOString(),
      download_url: `/api/files/${businessId}/${f.id}/download`,
      preview_url: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined,
      folder_id: f.folder_id,
      deletable: true,
      storage_provider: (f.storage_provider || 'planq') as StorageProvider,
    }
  };
}

// 방금 올린 PDF — 손에 쥔 바이트를 미리보기 캐시에 넣는다(올리자마자 열 때 서버에서 다시 받지 않게).
//   이미지는 preview_url(objectURL)로 이미 그렇게 한다. 2026-10-22 "pdf를 올리고 미리보기 나올 때까지 너무 오래 걸려"
function seedJustUploaded(downloadUrl: string, file: File, size: number): void {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (isPdf && size === file.size) seedFileBlob(downloadUrl, file, size);
}

export async function deleteProjectFile(businessId: number, fileId: string): Promise<boolean> {
  const parsed = parseFileId(fileId);
  if (!parsed || parsed.source !== 'direct') return false;
  const r = await apiFetch(`/api/files/${businessId}/${parsed.id}`, { method: 'DELETE' });
  const j = await r.json();
  return !!j.success;
}

export async function bulkDeleteFiles(businessId: number, fileIds: string[]): Promise<number> {
  const numericIds = fileIds
    .map(parseFileId)
    .filter((p): p is { source: FileSource; id: number } => !!p && p.source === 'direct')
    .map(p => p.id);
  if (numericIds.length === 0) return 0;
  const r = await apiFetch(`/api/files/${businessId}/bulk-delete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file_ids: numericIds })
  });
  const j = await r.json();
  return j.success ? (j.data?.deleted ?? numericIds.length) : 0;
}

// ─── 휴지통 ─────────────────────────────────────────────────────
//
// 지운 파일을 되돌리는 경로. 여태 삭제는 되돌릴 방법이 없었다(복구 라우트도 화면도 0건).
// 서버가 행마다 `restorable` 을 정직하게 실어 준다 — 눌러도 안 되는 버튼을 만들지 않기 위해.

export interface TrashedFile {
  id: number;
  file_name: string;
  file_size: number;
  mime_type: string | null;
  deleted_at: string;
  /** 되돌릴 수 있는가. 서버가 바이트 실존까지 보고 판정한 값이다. */
  restorable: boolean;
  /** 이 시각이 지나면 자동으로 비워진다 */
  purge_after: string | null;
  deleter?: { id: number; name: string } | null;
  uploader?: { id: number; name: string } | null;
  project_id?: number | null;
  /** 어디서 지워졌나 — null = PlanQ · 'gdrive' = Google Drive(파인더)에서 지움 · 'gdrive_edit' = Drive 에서 고쳐 생긴 이전 판 */
  deleted_via?: string | null;
}

export interface TrashPage {
  items: TrashedFile[];
  total: number;
  /** 이 워크스페이스의 휴지통 보관기간(일). null = 서버가 판단 못 함 → 화면은 보관 문구를 숨긴다.
   *  30 같은 숫자를 폴백으로 두면 요금제와 다른 값을 사용자에게 단언하게 된다. */
  retentionDays: number | null;
}

export async function fetchTrash(businessId: number, opts?: { projectId?: number }): Promise<TrashPage> {
  const q = opts?.projectId ? `&project_id=${opts.projectId}` : '';
  const r = await apiFetch(`/api/files/${businessId}/trash?limit=200${q}`);
  const j = await r.json();
  if (!r.ok || !j.success) return { items: [], total: 0, retentionDays: null };
  return {
    items: (j.data || []) as TrashedFile[],
    total: j.pagination?.total ?? (j.data || []).length,
    retentionDays: j.pagination?.retention_days ?? null,
  };
}

/** 복구. 실패 사유를 그대로 돌려준다 — 조용히 실패하면 사용자는 눌렀는데 아무 일도 안 난 것으로 본다. */
export async function restoreFile(businessId: number, fileId: number): Promise<{ ok: boolean; reason?: string }> {
  const r = await apiFetch(`/api/files/${businessId}/${fileId}/restore`, { method: 'POST' });
  const j = await r.json().catch(() => ({}));
  if (r.ok && j.success) return { ok: true };
  return { ok: false, reason: j.message || `HTTP ${r.status}` };
}

export async function purgeFile(businessId: number, fileId: number): Promise<boolean> {
  const r = await apiFetch(`/api/files/${businessId}/${fileId}/purge`, { method: 'DELETE' });
  const j = await r.json().catch(() => ({}));
  return r.ok && !!j.success;
}

export async function emptyTrash(businessId: number): Promise<{ purged: number; skipped: number }> {
  const r = await apiFetch(`/api/files/${businessId}/trash/empty`, { method: 'POST' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.success) return { purged: 0, skipped: 0 };
  return { purged: j.data?.purged ?? 0, skipped: j.data?.skipped ?? 0 };
}

// ─── 공유 링크 + 대량 다운로드 ───

export interface ShareLinkResult {
  share_token: string;
  share_url: string;
  expires_at: string;
  expires_days: number;
}

export async function createShareLink(
  businessId: number,
  fileId: string,
  expiresDays: 7 | 14 | 30 | 90 = 30,
): Promise<ShareLinkResult | null> {
  const parsed = parseFileId(fileId);
  if (!parsed || parsed.source !== 'direct') return null;
  const r = await apiFetch(`/api/files/${businessId}/${parsed.id}/share-link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expires_days: expiresDays }),
  });
  const j = await r.json();
  if (!j.success) return null;
  return j.data as ShareLinkResult;
}

export async function revokeShareLink(businessId: number, fileId: string): Promise<boolean> {
  const parsed = parseFileId(fileId);
  if (!parsed || parsed.source !== 'direct') return false;
  const r = await apiFetch(`/api/files/${businessId}/${parsed.id}/share-link`, { method: 'DELETE' });
  const j = await r.json();
  return !!j.success;
}

// 다중 파일 ZIP 다운로드 — 브라우저에서 직접 blob 처리.
// composite ID (`direct-X`, `chat-X`, `task-X`) 를 그대로 백엔드로 전달 → 백엔드가 source 별 테이블에서 찾음.
// gdrive 등 외부 파일·meeting/post 는 백엔드에서 제외.
export async function bulkDownloadZip(
  businessId: number,
  fileIds: string[],
  onProgress?: (p: { received: number; total: number | null }) => void,
): Promise<{ ok: boolean; skipped: number; message?: string }> {
  // 지원 source 만 필터 (direct/chat/task) — meeting/post 는 후속
  const supportedIds = fileIds.filter(id => /^(direct|chat|task)-\d+$/.test(id));
  const skipped = fileIds.length - supportedIds.length;
  if (supportedIds.length === 0) return { ok: false, skipped, message: 'no_supported_files' };

  // ★ 2026-10-04 — 받는 일은 다운로드 매니저 한 곳: 우측 하단 트레이에 받은 MB·[취소]·실패+[다시 시도].
  //   ZIP 은 서버가 만들면서 흘려보내 **Content-Length 가 없다** — 그때 트레이는 퍼센트 대신 받은 양을 보인다.
  //   화면이 따로 숫자를 그리는 곳(파일 탭)은 onProgress 로 **같은 이벤트**를 받는다.
  const today = new Date().toISOString().slice(0, 10);
  const { startDownload } = await import('./downloadManager');
  try {
    await startDownload({
      url: `/api/files/${businessId}/bulk-download`,
      filename: `planq-files-${today}.zip`,
      init: { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: supportedIds }) },
      onProgress,
    });
  } catch (e) {
    return { ok: false, skipped, message: e instanceof Error ? e.message : String(e) };
  }
  return { ok: true, skipped };
}

export async function fetchStorageStatus(businessId: number): Promise<StorageStatus> {
  const r = await apiFetch(`/api/files/${businessId}/storage`);
  const j = await r.json();
  if (!j.success) {
    return { provider: 'planq', bytes_used: 0, bytes_quota: 0, file_count: 0, plan: 'free' };
  }
  return j.data as StorageStatus;
}

// ─── Helpers (UI 전용) ───

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

export function extOf(name: string): string {
  const m = name.match(/\.([A-Za-z0-9]+)$/);
  return m ? m[1].toLowerCase() : '';
}

// ─── #228 파일 드래그 아웃 — 5분 서명 URL 발급 ───
//
// OS 로 파일을 빼내려면 dragstart 에서 dataTransfer 에 'DownloadURL' 을 넣어야 하는데, 브라우저는 그
// URL 을 **인증 헤더 없이** 따로 가져간다. 그래서 인증 다운로드 URL 은 쓸 수 없고, 5분짜리 서명 URL 을
// 서버에서 받아 쓴다. 발급은 자체 스토리지의 'direct' 파일만 (backend 가 다시 한 번 막는다).
export async function issueDragUrl(businessId: number, fileId: string): Promise<string | null> {
  const parsed = parseFileId(fileId);
  if (!parsed) return null;
  // ★ 합성 id 를 **그대로** 보낸다(`chat-45`). 숫자만 보내면 서버가 표를 가릴 수 없어
  //   엉뚱한 파일이 나간다 — 출처별 판정은 서버 `services/dragTarget` 한 곳이다.
  const r = await apiFetch(`/api/files/${businessId}/${parsed.source}-${parsed.id}/drag-url`, { method: 'POST' });
  // apiFetch 는 실패해도 throw 하지 않는다 — res.ok 를 안 보면 실패가 성공인 척 지나간다.
  if (!r.ok) return null;
  const j = await r.json();
  if (!j.success || !j.data?.url) return null;
  return j.data.url as string;
}

// 브라우저가 직접 렌더 가능한 이미지 확장자만 — heic/heif/raw/tiff 등은 미리보기 X, 파일 카드로.
// 사이클 N+23: HEIC(iPhone 기본) 업로드 시 깨진 이미지 아이콘 노출 회귀 차단.
// 브라우저가 <video>/<audio> 로 재생할 수 있는 형식.
//   mp4(H.264)·webm·ogg 는 표준. mov 는 컨테이너만 다르고 대개 H.264 라 사파리·크롬에서 재생된다.
//   재생이 안 되면 <video> 가 onError 를 내고 화면은 자동으로 "다운로드 후 확인" 으로 내려간다.
const PLAYABLE_VIDEO_EXTS = new Set(['mp4', 'm4v', 'webm', 'ogv', 'mov']);
const PLAYABLE_AUDIO_EXTS = new Set(['mp3', 'm4a', 'aac', 'wav', 'ogg', 'oga', 'opus', 'flac', 'webm']);

export function isVideo(mime: string | null, name: string): boolean {
  if ((mime || '').toLowerCase().startsWith('video/')) return true;
  return PLAYABLE_VIDEO_EXTS.has(extOf(name));
}

export function isAudio(mime: string | null, name: string): boolean {
  const m = (mime || '').toLowerCase();
  if (m.startsWith('video/')) return false;
  if (m.startsWith('audio/')) return true;
  if (m) return false;
  return PLAYABLE_AUDIO_EXTS.has(extOf(name));
}

/**
 * 인앱 재생용 서명 URL 발급.
 * `<video src>` 에는 Authorization 헤더를 실을 수 없어서 서버가 짧은 수명의 서명 URL 을 준다.
 * 실패(권한·외부 스토리지·재생 불가 형식)하면 null → 호출부는 미리보기를 내리고 다운로드로 안내한다.
 */
export async function requestMediaUrl(businessId: number, fileId: string): Promise<string | null> {
  const parsed = parseFileId(fileId);
  if (!parsed || parsed.source !== 'direct') return null;
  const r = await apiFetch(`/api/files/${businessId}/${parsed.id}/media-url`, { method: 'POST' });
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  return j?.success && j?.data?.url ? String(j.data.url) : null;
}

const RENDERABLE_IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'jfif', 'gif', 'webp', 'avif', 'bmp', 'ico']);
const NON_RENDERABLE_IMAGE_MIMES = new Set([
  'image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence',
  'image/tiff', 'image/x-tiff',
  'image/x-canon-cr2', 'image/x-canon-cr3', 'image/x-nikon-nef', 'image/x-sony-arw', 'image/x-adobe-dng',
]);

/** 미리보기를 그리는 그림인가 — 서버 services/filePreview.isRenderableImage 와 **같은 규칙**(한쪽만 고치면 갈라진다).
 *  SVG 는 스크립트를 담는 문서라 미리보기하지 않고 내려받는다(2027-01-01 D169). */
export function isImage(mime: string | null, name: string): boolean {
  const m = (mime || '').toLowerCase();
  const ext = extOf(name);
  if (NON_RENDERABLE_IMAGE_MIMES.has(m) || m.startsWith('image/svg') || ext === 'svg' || ext === 'svgz') return false;
  if (m.startsWith('image/')) return true;
  if (m && !['application/octet-stream', 'binary/octet-stream', 'application/download'].includes(m)) return false;
  if (['heic', 'heif', 'tiff', 'tif', 'raw', 'cr2', 'cr3', 'nef', 'arw', 'dng'].includes(ext)) return false;
  return RENDERABLE_IMAGE_EXTS.has(ext);
}
