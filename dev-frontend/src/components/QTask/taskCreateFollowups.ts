// 업무를 만든 **뒤** 붙이는 것들 — 첨부 올리기·연결 · 컨펌자 · 참조자 · 태그 (TaskCreateForm 에서 옮김, 동작 그대로)
// ★ 2026-12-05 (UX 점검 A7): 여태 실패를 console.warn 으로만 남겨 폼이 닫히면 «다 됨» 처럼 보였다.
//   이제 실패한 칸의 이름을 돌려준다 — 폼이 «업무는 만들었지만 무엇은 못 붙였다» 를 말한다.
//   업무 자체는 이미 만들어졌으니 되돌리지 않는다(종전과 같은 결정).
import { apiFetch } from '../../contexts/AuthContext';

export type FollowupFailure = 'attachments' | 'reviewers' | 'collaborators' | 'watchers' | 'tags';

export async function applyTaskCreateFollowups(taskId: number, p: {
  uploads: File[]; existingFileIds: number[]; existingPostIds: number[];
  reviewerIds: number[]; collaboratorIds?: number[]; watcherIds: number[]; tagIds: number[];
}): Promise<FollowupFailure[]> {
  const failed = new Set<FollowupFailure>();
  const ok = async (kind: FollowupFailure, run: () => Promise<Response>) => {
    try { const r = await run(); if (!r.ok) { failed.add(kind); console.warn(`[task ${kind}] HTTP`, r.status); } }
    catch (err) { failed.add(kind); console.warn(`[task ${kind}]`, err); }
  };
  // 1) 새 업로드 파일 — **업무에 바로** 올린다(업무 상세의 의뢰 명세 첨부와 같은 문).
  //   ★ 운영 #444 (2026-10-02): 예전엔 올린 사람의 내 파일(L1)로 만든 뒤 연결해 담당자에게 이미지가 404 였다.
  for (const f of p.uploads) {
    const fd = new FormData();
    fd.append('file', f, f.name);
    await ok('attachments', () => apiFetch(`/api/tasks/${taskId}/attachments?context=description_attach`, { method: 'POST', body: fd }));
  }
  // 2) 고른 기존 파일·문서를 연결 — context 는 'description_attach'(운영 #256: 추가 시점 첨부는 의뢰 명세 자료다)
  if (p.existingFileIds.length > 0 || p.existingPostIds.length > 0) {
    await ok('attachments', () => apiFetch(`/api/tasks/${taskId}/attachments/link`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file_ids: p.existingFileIds, post_ids: p.existingPostIds, context: 'description_attach' }),
    }));
  }
  // 3) 컨펌자 — 업무 상세의 [+ 컨펌자 추가] 와 같은 문
  for (const uid of p.reviewerIds) {
    await ok('reviewers', () => apiFetch(`/api/tasks/${taskId}/reviewers`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: uid }),
    }));
  }
  // 3-a) 함께 하는 사람(2026-12-05) — 업무 상세와 같은 문(addCollaborator: 권한·겹침·알림·감사). 참조자보다 먼저.
  for (const uid of p.collaboratorIds || []) {
    await ok('collaborators', () => apiFetch(`/api/tasks/${taskId}/collaborators`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: uid }),
    }));
  }
  // 3-b) 참조자 — 같은 행동(addWatcher: 게이트·감사·알림)
  for (const uid of p.watcherIds) {
    await ok('watchers', () => apiFetch(`/api/tasks/${taskId}/watchers`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: uid }),
    }));
  }
  // 4) 태그 (#236/#250)
  if (p.tagIds.length > 0) {
    await ok('tags', () => apiFetch(`/api/tasks/${taskId}/tags`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tag_ids: p.tagIds }),
    }));
  }
  return [...failed];
}
