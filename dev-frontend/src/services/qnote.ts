import { apiFetch, getAccessToken } from '../contexts/AuthContext';
import { deviceInfo, getDeviceId } from './recorderDevice';
import type { RecorderDeviceKind, RecorderPlatform } from './recorderDevice';
import { downloadBlob } from '../utils/download';
import i18next from 'i18next';

const BASE = '/qnote/api';

export interface QNoteParticipant {
  name: string;
  role?: string | null;
}

/**
 * @deprecated sessions.urls 컬럼은 제거되었음. documents 테이블에 source_type='url' 로 통합.
 * 남겨둔 이유: 기존 참조 오류 방지. 새 코드는 QNoteDocument 사용.
 */
export interface QNoteUrlEntry {
  id: string;
  url: string;
  status: 'pending' | 'fetched' | 'failed';
}

export interface QNoteDocument {
  id: number;
  filename: string;
  original_filename: string;
  file_size: number;
  mime_type: string;
  status: 'pending' | 'processing' | 'indexed' | 'failed';
  source_type: 'file' | 'url';
  source_url: string | null;
  title: string | null;
  error_message: string | null;
  chunk_count: number;
  indexed_at: string | null;
  created_at: string;
  /** Q file 에서 붙인 자료의 원본 id — [원본 열기] 가 Q file 로(2026-12-14) */
  workspace_file_id?: number | null;
}

export interface QNoteSpeaker {
  id: number;
  deepgram_speaker_id: number | null;
  participant_name: string | null;
  is_self: number;
  // 2026-10-05 목소리 프로필 — **세션 생성자에게만** 온다(열람자·공개 응답에는 없다)
  matched_user_id?: number | null;
  matched_kind?: 'user' | 'client' | null;
  name_source?: 'voice_auto' | 'manual' | 'channel' | null;
  match_similarity?: number | null;
}

export interface SpeakerCandidate {
  user_id: number;
  kind: 'user' | 'client';
  display_name: string | null;
  is_me: boolean;
}

// 다국어 회의(언어 2개)가 이 워크스페이스에 열렸는지 — 서버 받아쓰기와 같은 판정(q-note services/multilang_gate)
export async function getMultilangEnabled(businessId: number): Promise<boolean> {
  const res = await apiFetch(`${BASE}/live/multilang?business_id=${businessId}`);
  const d = await handle<{ enabled: boolean }>(res);
  return !!d?.enabled;
}

// 받아쓰기 비교 스위치를 보일지 — 서버의 문과 같은 판정(q-note services/stt_shadow)
export async function getSttCompareEnabled(businessId: number): Promise<boolean> {
  const res = await apiFetch(`${BASE}/live/stt-shadow?business_id=${businessId}`);
  const d = await handle<{ enabled: boolean }>(res);
  return !!d?.enabled;
}

// 화자 팝오버 «사람 고르기» — 이 회의의 워크스페이스 멤버 + 연결된 고객(생성자만)
export async function getSpeakerCandidates(sessionId: number) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/speaker-candidates`);
  return handle<SpeakerCandidate[]>(res);
}

export interface QNoteUtterance {
  id: number;
  session_id: number;
  original_text: string;
  translated_text: string | null;
  original_language: string | null;
  is_question: number;
  is_final: number;
  start_time: number | null;
  end_time: number | null;
  confidence: number | null;
  speaker_id: number | null;
  created_at: string;
}

export type QNoteCaptureMode = 'microphone' | 'web_conference' | 'text' | 'upload';
export type QNoteInputType = 'voice' | 'text';

export interface QNoteDetectedQuestion {
  id?: number;
  utterance_id: number;
  question_text?: string;
  answer_text: string;
  answer_tier: string | null;
  matched_qa_id: number | null;
}

/** AI 가 정리한 질문(질문 카드) — status ok 면 interpreted 로 답을 찾았다. 녹취는 들린 그대로. */
export interface QNoteQuestionInterpretation {
  utterance_id: number;
  question_interpreted: string | null;
  interpret_status: 'ok' | 'unclear' | 'same' | null;
  answer_basis: 'raw' | 'interpreted' | 'edited' | null;
  /** 사용자가 카드에서 고친(합친) 질문 — answer_basis 'edited' 일 때 */
  question_edited?: string | null;
  incomplete: boolean;
}

export interface QNoteSession {
  id: number;
  business_id: number;
  user_id: number;
  title: string;
  language: string;
  status: string;
  brief: string | null;
  participants: QNoteParticipant[] | null;
  urls: QNoteUrlEntry[] | null;
  meeting_languages: string[] | null;
  translation_language: string | null;
  answer_language: string | null;
  pasted_context: string | null;
  capture_mode: QNoteCaptureMode | null;
  utterance_count: number;
  created_at: string;
  updated_at: string;
  utterances?: QNoteUtterance[];
  /** 번역이 켜져 있는데 번역이 빠진 줄(생성자에게만 온다) — 판정은 서버 services/retranslate.missing_ids */
  untranslated_ids?: number[];
  documents?: QNoteDocument[];
  speakers?: QNoteSpeaker[];
  detected_questions?: QNoteDetectedQuestion[];
  question_interpretations?: QNoteQuestionInterpretation[];
  // 답변 수준/스타일 제어
  user_language_levels?: Record<string, { reading?: number; speaking?: number; listening?: number; writing?: number }> | null;
  user_expertise_level?: string | null;
  meeting_answer_style?: string | null;
  meeting_answer_length?: string | null;
  keywords?: string[] | null;
  recorder_lock?: RecorderLockInfo | null;
  /** 목록 전용 — 녹음이 지금 살아 있는가(status 가 아니라 서버 잠금으로) · 어느 기기(생성자에게만) */
  recorder_live?: boolean;
  recorder_device_kind?: RecorderDeviceKind | null;
  recorder_platform?: RecorderPlatform | null;
  // 사이클 N+14 — visibility 4단계 (L1/L2/L3/L4)
  visibility?: 'L1' | 'L2' | 'L3' | 'L4' | null;
  project_id?: number | null;
  /** 운영 신고 2026-09-03 — 고객 연결. 히스토리가 고객 축으로도 쌓이게. */
  client_id?: number | null;
  /** 미팅 준비 — 일정 연결(생성자에게만) · 사전 메모 수(목록·생성자에게만) */
  event_id?: number | null;
  prep_count?: number;
  share_token?: string | null;
  shared_at?: string | null;
  shared_consent?: number | null;
  // 사이클 N+17 — text 메모 통합
  input_type?: QNoteInputType | null;
  translate_enabled?: number | null;
  linked_voice_session_id?: number | null;
  body?: string | null;
  summarized_at?: string | null;
  summary_key_points?: string[] | null;  // N+88 — 영속 요약 핵심 포인트
  summary_full?: string | null;          // N+88 — 영속 요약 전문
  // 2026-12-24 — 간략요약(총정리에서 만든다) · 고치기·되돌리기. 읽기만 하는 사람에게는 낡은 간략·되돌리기 정보가 오지 않는다
  summary_brief?: string | null;
  summary_rev?: number;
  summary_brief_stale?: boolean;
  summary_can_undo?: boolean;
  summary_last_change?: SummaryLastChange | null;
  // 2026-11-20 — AI 추가 요청(기본 요약과 따로 남는 가공 결과 1건)
  ai_request_text?: string | null;
  ai_request_result?: string | null;
  ai_request_at?: string | null;
  // 운영 #54 — 분류/태그 (메모·음성 공통)
  category?: string | null;
  tags?: string[] | null;
  // 시작 창 «목적» — NULL = 옛 노트(목적 없음)
  purpose?: string | null;
  // «내 역할» answer|listen — NULL = answer (utils/qnotePurpose.myRoleOf)
  my_role?: string | null;
  // 받아쓰기 비교를 켠 노트(만든 사람에게만 온다)
  stt_shadow?: number | null;
}

/**
 * 세션 PUT 응답을 화면 상태에 **덧입힌다**(덮어쓰지 않는다).
 *
 * ★ `PUT /api/sessions/:id` 는 **sessions 행만** 돌려준다 — `utterances`·`documents`·`speakers`·
 *   `detected_questions` 키가 **아예 없다**(q-note `_deserialize_session`). 반면 `GET /:id` 는
 *   그것들을 붙여서 준다. 그래서 PUT 응답으로 `setActiveSession(updated)` 처럼 **통째로 갈아끼우면
 *   전사·자료·화자가 화면에서 사라진다** — 사용자에게는 "프로젝트 연결했더니 갑자기 내용이 없다"
 *   로 보인다(2026-09-18 운영 신고). 서버 데이터는 멀쩡하고 **화면만** 잃는다.
 *
 * ★ 새 저장 경로를 만들 때도 이 함수를 쓴다. 호출부마다 손으로 스프레드하면 한 곳만 빠진다
 *   (memory `feedback_mapper_drops_server_fields`).
 */
export function applySessionPatch(
  prev: QNoteSession | null, patch: QNoteSession,
): QNoteSession {
  if (!prev || prev.id !== patch.id) return patch;
  return { ...prev, ...patch };
}

/** 노트를 프로젝트·고객에 연결/해제한다.
 *  ★ null 은 "안 건드림" 이라 해제를 표현할 수 없다 — 해제는 unlink_* 플래그로 명시한다.
 *    그렇지 않으면 한 번 연결하면 영영 못 뗀다.
 *  ★ 서버가 그 프로젝트·고객이 **내 워크스페이스 것인지** 확인한다(403 project_not_in_workspace).
 */
export async function linkSessionEntities(
  sessionId: number,
  body: { project_id?: number; client_id?: number; unlink_project?: boolean; unlink_client?: boolean }
): Promise<QNoteSession> {
  const res = await fetch(`${BASE}/sessions/${sessionId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAccessToken()}` },
    body: JSON.stringify(body),
  });
  const j = await res.json();
  if (!j.success) throw new Error(j.message || j.detail || 'link_failed');
  return j.data;
}

// visibility 변경 API — N+66: L4 도 type 으로 받음 (backend Q note 가 거부하면 별도 share 흐름 안내)
export async function changeSessionVisibility(
  sessionId: number,
  body: { visibility: 'L1' | 'L2' | 'L3' | 'L4'; project_id?: number; shared_consent?: boolean }
): Promise<QNoteSession> {
  const res = await fetch(`${BASE}/sessions/${sessionId}/visibility`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAccessToken()}` },
    body: JSON.stringify(body),
  });
  const j = await res.json();
  if (!j.success) throw new Error(j.message || j.detail || 'visibility_change_failed');
  return j.data;
}

export async function createSessionShareToken(sessionId: number): Promise<{ share_token: string }> {
  const res = await fetch(`${BASE}/sessions/${sessionId}/share`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${getAccessToken()}` },
  });
  const j = await res.json();
  if (!j.success) throw new Error(j.message || j.detail || 'share_failed');
  return j.data;
}

// 요약 — 총정리 + 간략요약 (2026-12-24 · docs/QNOTE_SUMMARY_MODES_DESIGN.md). 네 길 모두 생성자만, 응답 모양은 하나.
//   transcript 는 화면에 보이는 발화(메모는 본문)를 합쳐 보낸다. base_rev 가 서버와 다르면 409 summary_changed.
//   실패는 서버 코드(ai_limit·brief_guard …)를 그대로 던진다 — 문구는 useNoteSummary 가 고른다.
export type NoteSummaryMode = 'full' | 'brief';
export interface SummaryLastChange { op: 'generate' | 'revise_full' | 'revise_brief' | 'brief'; instruction: string | null; at: string }
export interface SummaryState {
  key_points: string[]; full_summary: string; brief: string | null; brief_stale: boolean;
  summary_rev: number; summarized_at: string | null; can_undo: boolean; last_change: SummaryLastChange | null;
  brief_error: 'brief_failed' | 'brief_guard' | null; dropped_numbers: number; unverified_numbers: string[];
}
async function postSummary(action: string, body: Record<string, unknown>): Promise<SummaryState> {
  const res = await fetch(`${BASE}/llm/summary${action && `/${action}`}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAccessToken()}` },
    // ui_language — 회의 언어가 2개 이상이고 번역이 꺼진 노트는 화면 언어로 요약한다(서버 resolve_summary_language).
    body: JSON.stringify({ ...body, ui_language: (i18next.language || '').startsWith('en') ? 'en' : 'ko' }),
  });
  const j = await res.json().catch(() => ({}));
  if (!j.success) throw new Error(typeof j.detail === 'string' ? j.detail : 'summary_failed');
  return j.data;
}
export const generateSessionSummary = (sessionId: number, transcript: string, baseRev: number) =>
  postSummary('', { session_id: sessionId, transcript, base_rev: baseRev });
export const makeSummaryBrief = (sessionId: number, baseRev: number) =>
  postSummary('brief', { session_id: sessionId, base_rev: baseRev });
export const reviseSummary = (sessionId: number, target: NoteSummaryMode, instruction: string, transcript: string, baseRev: number) =>
  postSummary('revise', { session_id: sessionId, target, instruction, base_rev: baseRev, transcript: target === 'full' ? transcript : undefined });
export const undoSummary = (sessionId: number, baseRev: number) =>
  postSummary('undo', { session_id: sessionId, base_rev: baseRev });

// 2026-11-20 — AI 추가 요청. 기본 요약은 그대로 두고, 사용자가 문장으로 시킨 모양으로 녹취를 가공한다.
//   currentResult 가 있으면 그 결과를 요청대로 다듬는다(메일 답장 AI 요청과 같은 흐름). 본인 노트면 서버가 노트에 남긴다.
export interface NoteAiRequestResult { request: string; result: string; at: string; saved: boolean }
export async function generateNoteAiRequest(opts: {
  sessionId: number; transcript: string; instruction: string; currentResult?: string | null; summary?: string | null;
}): Promise<NoteAiRequestResult> {
  const res = await fetch(`${BASE}/llm/custom`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAccessToken()}` },
    body: JSON.stringify({
      session_id: opts.sessionId,
      transcript: opts.transcript,
      instruction: opts.instruction,
      current_result: opts.currentResult || undefined,
      summary: opts.summary || undefined,
    }),
  });
  const j = await res.json().catch(() => ({}));
  if (!j.success) throw new Error(j.message || j.detail || 'ai_request_failed');
  return j.data;
}
export async function clearNoteAiRequest(sessionId: number): Promise<void> {
  const res = await fetch(`${BASE}/llm/custom/clear`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAccessToken()}` },
    body: JSON.stringify({ session_id: sessionId }),
  });
  const j = await res.json().catch(() => ({}));
  if (!j.success) throw new Error(j.message || j.detail || 'ai_request_clear_failed');
}

// 2026-12-08 — 노트에게 묻기. 녹음 중·저장 후 «이 노트»(녹취 + 자료 + 등록 답)에서 AI 가 답한다(생성자 본인만 · 기록은 note_asks).
//   재료는 서버가 DB 에서 읽는다 — 화면은 질문만 보낸다.
export interface NoteAskCitation {
  kind: 'transcript' | 'doc' | 'qa' | 'text';
  /** 녹취 근거만 */
  utterance_id: number | null;
  /** 자료·등록 답·적은 글의 번호 */
  ref_id?: number;
  /** 자료 이름·등록 질문 — 지워졌으면 null */
  name?: string | null;
  quote: string; speaker: string; time: string;
}
export interface NoteAsk {
  id: number;
  question: string;
  answer: string;
  found: boolean;
  citations: NoteAskCitation[];
  flags: { unverified_numbers?: string[]; truncated?: boolean; from_time?: string; materials_only?: boolean };
  during_recording: boolean;
  until_time: string;
  created_at: string;
}
async function noteAskJson<T>(res: Response): Promise<T> {
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.success) throw new Error(j.detail || j.message || `HTTP ${res.status}`);
  return j.data as T;
}
export async function createNoteAsk(sessionId: number, question: string, uiLanguage: string): Promise<NoteAsk> {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/asks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, ui_language: uiLanguage }),
  });
  return noteAskJson<NoteAsk>(res);
}
export async function listNoteAsks(sessionId: number, uiLanguage: string): Promise<NoteAsk[]> {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/asks?ui_language=${encodeURIComponent(uiLanguage)}`);
  return noteAskJson<NoteAsk[]>(res);
}
export async function deleteNoteAsk(sessionId: number, askId: number): Promise<void> {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/asks/${askId}`, { method: 'DELETE' });
  await noteAskJson<unknown>(res);
}

// ─── N+88 Q Note ↔ Q Task 브릿지 (Node API — /api/businesses) ───
export interface NoteTaskCandidate {
  id: number;
  title: string;
  description?: string | null;
  guessed_assignee_user_id?: number | null;
  guessedAssignee?: { id: number; name: string } | null;
  guessed_due_date?: string | null;
  similar_task_id?: number | null;
}

export async function extractNoteTasks(businessId: number, sessionId: number, payload: { text: string; title?: string }): Promise<NoteTaskCandidate[]> {
  const r = await apiFetch(`/api/businesses/${businessId}/qnote-sessions/${sessionId}/extract-tasks`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'extract_failed');
  return (j.data?.candidates || []) as NoteTaskCandidate[];
}

export async function listNoteCandidates(businessId: number, sessionId: number): Promise<NoteTaskCandidate[]> {
  const r = await apiFetch(`/api/businesses/${businessId}/qnote-sessions/${sessionId}/task-candidates`);
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'list_failed');
  return (j.data || []) as NoteTaskCandidate[];
}

export async function registerNoteCandidate(businessId: number, sessionId: number, candidateId: number, overrides: { title?: string; assignee_id?: number | null; start_date?: string | null; due_date?: string | null }): Promise<void> {
  const r = await apiFetch(`/api/businesses/${businessId}/qnote-sessions/${sessionId}/task-candidates/${candidateId}/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(overrides),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'register_failed');
}

export async function rejectNoteCandidate(businessId: number, sessionId: number, candidateId: number): Promise<void> {
  const r = await apiFetch(`/api/businesses/${businessId}/qnote-sessions/${sessionId}/task-candidates/${candidateId}/reject`, { method: 'POST' });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'reject_failed');
}

export async function revokeSessionShareToken(sessionId: number): Promise<void> {
  const res = await fetch(`${BASE}/sessions/${sessionId}/share`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${getAccessToken()}` },
  });
  const j = await res.json();
  if (!j.success) throw new Error(j.message || j.detail || 'revoke_failed');
}

export interface RecorderLockInfo {
  active: boolean;
  heartbeat_at: string | null;
  mine?: boolean;
  /** 이 기기(같은 저장소)의 다른 탭이 쥐고 있다 */
  same_device?: boolean;
  device_kind?: RecorderDeviceKind | null;
  platform?: RecorderPlatform | null;
  started_at?: string | null;
}

export interface RecorderLockError extends Error {
  status: number;
  heartbeat_at?: string | null;
  lock?: RecorderLockInfo | null;
}

async function lockRequest(sessionId: number, action: 'acquire' | 'heartbeat' | 'release' | 'takeover', token: string, resume = false) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/recorder/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, ...deviceInfo(), ...(resume ? { resume: true } : {}) }),
  });
  if (res.status === 409) {
    let detail: any = null;
    try { detail = (await res.json())?.detail; } catch { /* noop */ }
    const err = new Error(detail?.message || 'recorder_locked') as RecorderLockError;
    err.status = 409;
    err.heartbeat_at = detail?.heartbeat_at ?? null;
    err.lock = detail?.lock ?? null;
    throw err;
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return true;
}

/** resume = 끊긴 녹음을 이 기기가 스스로 다시 잇는 중 — 서버가 끊김을 아직 모르는 같은 기기 옛 연결을 닫고 넘겨받는다 */
export function acquireRecorderLock(sessionId: number, token: string, resume = false) {
  return lockRequest(sessionId, 'acquire', token, resume);
}
export function heartbeatRecorderLock(sessionId: number, token: string) {
  return lockRequest(sessionId, 'heartbeat', token);
}
export function releaseRecorderLock(sessionId: number, token: string) {
  return lockRequest(sessionId, 'release', token).catch(() => false);
}
/** «이 기기로 옮겨 녹음» — 잠금을 새 토큰으로 바꾸고 지금 녹음 중인 기기의 연결을 닫는다(서버가 4009 로) */
export function takeoverRecorderLock(sessionId: number, token: string) {
  return lockRequest(sessionId, 'takeover', token);
}

interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  message?: string;
  pagination?: { page: number; limit: number; total: number };
}

async function handle<T>(res: Response): Promise<T> {
  let body: ApiEnvelope<T> | null = null;
  try {
    body = await res.json();
  } catch {
    throw new Error(`HTTP ${res.status}`);
  }
  if (!res.ok || !body?.success) {
    throw new Error(body?.message || `HTTP ${res.status}`);
  }
  return body.data as T;
}

export interface CreateSessionPayload {
  business_id: number;
  title?: string;
  brief?: string;
  participants?: QNoteParticipant[];
  meeting_languages?: string[];
  translation_language?: string;
  answer_language?: string;
  pasted_context?: string;
  capture_mode?: QNoteCaptureMode;
  user_name?: string;
  user_bio?: string;
  user_expertise?: string;
  user_organization?: string;
  user_job_title?: string;
  // 답변 수준 제어
  user_language_levels?: Record<string, { reading?: number; speaking?: number; listening?: number; writing?: number }>;
  user_expertise_level?: 'layman' | 'practitioner' | 'expert';
  meeting_answer_style?: string;
  meeting_answer_length?: 'short' | 'medium' | 'long';
  // NOTE: keywords 는 서버 측에서 brief/pasted/participants/profile 을 기반으로 자동 추출.
  // 필요 시 수동 override 도 받도록 열어둠.
  keywords?: string[];
  // 사이클 N+17 — text 메모 통합
  input_type?: QNoteInputType;
  translate_enabled?: boolean;
  linked_voice_session_id?: number | null;
  body?: string;
  // 운영 #54 — 분류/태그
  category?: string | null;
  tags?: string[];
  // 시작 창 «목적» — 빈 문자열 = 해제
  purpose?: string;
  // «내 역할» answer|listen
  my_role?: 'answer' | 'listen';
  stt_shadow?: boolean;
  // 미팅 준비 — 일정·고객·프로젝트에서 들어온 노트(서버가 소속·열람을 확인한다)
  event_id?: number | null;
  project_id?: number | null;
  client_id?: number | null;
}

// opts.projectId — 프로젝트 탭(embedded Q Note)이 그 프로젝트 회의록만 본다.
//   범위 판정은 q-note 쪽이다: 내 세션 + L3 + (내가 속한 프로젝트의) L2.
//   **여기서 필터를 흉내 내지 않는다** — 클라이언트가 걸러 봐야 서버가 보낸 것은 이미 왔다.
export async function listSessions(
  businessId: number, page = 1, limit = 20, opts?: { projectId?: number | null },
) {
  const qs = new URLSearchParams({ business_id: String(businessId), page: String(page), limit: String(limit) });
  if (opts?.projectId) qs.set('project_id', String(opts.projectId));
  const res = await apiFetch(`${BASE}/sessions?${qs.toString()}`);
  return handle<QNoteSession[]>(res);
}

export async function getSession(sessionId: number, mineToken?: string | null) {
  // mineToken — 이 탭이 쥐고 있다고 믿는 녹음 락 토큰. 서버가 대조해 recorder_lock.mine 을 채운다.
  //   보내지 않으면 mine 은 언제나 false 라 기존 호출부는 동작이 안 바뀐다(운영 #388).
  //   device_id — «이 기기의 다른 탭» 판정(same_device). 응답으로 돌아오지 않는다.
  const p = new URLSearchParams({ device_id: getDeviceId() });
  if (mineToken) p.set('mine_token', mineToken);
  const qs = `?${p.toString()}`;
  const res = await apiFetch(`${BASE}/sessions/${sessionId}${qs}`);
  return handle<QNoteSession>(res);
}

export async function createSession(payload: CreateSessionPayload) {
  const res = await apiFetch(`${BASE}/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handle<QNoteSession>(res);
}

export async function updateSession(sessionId: number, payload: Partial<CreateSessionPayload> & { status?: string }) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handle<QNoteSession>(res);
}

// 사이클 N+17 — 본인 최근 text 메모 (Quick Capture 검색바 + 자동 이어쓰기)
export async function listMyRecentMemos(businessId: number, opts: { limit?: number; q?: string } = {}) {
  const params = new URLSearchParams({ business_id: String(businessId) });
  if (opts.limit) params.set('limit', String(opts.limit));
  if (opts.q && opts.q.trim()) params.set('q', opts.q.trim());
  const res = await apiFetch(`${BASE}/sessions/me/recent-memos?${params.toString()}`);
  return handle<QNoteSession[]>(res);
}

export async function deleteSession(sessionId: number) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}`, { method: 'DELETE' });
  return handle<{ id: number }>(res);
}

export async function uploadDocument(sessionId: number, file: File) {
  const form = new FormData();
  form.append('file', file);
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/documents`, {
    method: 'POST',
    body: form,
  });
  return handle<QNoteDocument>(res);
}

// 사이클 O4 — 워크스페이스 파일을 Q Note 세션 자료로 link (재업로드 X, hardlink/copy)
export async function linkWorkspaceFileToSession(sessionId: number, workspaceFileId: number) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/documents/link-workspace-file`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspace_file_id: workspaceFileId }),
  });
  return handle<QNoteDocument>(res);
}

export async function deleteDocument(sessionId: number, documentId: number) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/documents/${documentId}`, {
    method: 'DELETE',
  });
  return handle<{ id: number }>(res);
}

export async function addUrl(sessionId: number, url: string) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/urls`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  return handle<QNoteDocument>(res);
}

export async function deleteUrl(sessionId: number, urlId: number) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/urls/${urlId}`, {
    method: 'DELETE',
  });
  return handle<{ id: number }>(res);
}

export async function matchSpeaker(
  sessionId: number,
  speakerId: number,
  body: { participant_name?: string; is_self?: boolean; matched_user_id?: number; clear?: boolean }
) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/speakers/${speakerId}/match`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return handle<QNoteSpeaker>(res);
}

export async function reassignUtteranceSpeaker(
  sessionId: number,
  utteranceId: number,
  body: { participant_name?: string; is_self?: boolean }
) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/utterances/${utteranceId}/reassign-speaker`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return handle<{ utterance_id: number; speaker_id: number }>(res);
}

export async function mergeSpeakers(sessionId: number, fromSpeakerId: number, intoSpeakerId: number) {
  const res = await apiFetch(
    `${BASE}/sessions/${sessionId}/speakers/${fromSpeakerId}/merge-into/${intoSpeakerId}`,
    { method: 'POST' }
  );
  return handle<{ into: number; from: number }>(res);
}

// ─── 음성 핑거프린트 (다국어) ────────────────────────────

export interface VoiceFingerprintLanguage {
  language: string;
  sample_seconds: number | null;
  created_at: string;
  updated_at: string;
}

export interface VoiceFingerprintList {
  registered: boolean;
  count: number;
  languages: VoiceFingerprintLanguage[];
  // 2026-10-05 목소리 프로필 — 동의 버전·자동 인식·보관기간 (docs/VOICE_PROFILE_DESIGN.md)
  consent_version_required: string;
  consent_current: boolean;
  consent_at: string | null;
  match_enabled: boolean;
  retention_months: number;
}

export async function getVoiceFingerprints() {
  const res = await apiFetch(`${BASE}/voice-fingerprint`);
  return handle<VoiceFingerprintList>(res);
}

// consentVersion — 화면에서 동의 체크를 했을 때만 넘긴다. 서버 버전과 다르면 400 consent_required.
export async function registerVoiceFingerprint(language: string, wavBlob: Blob, consentVersion: string) {
  const form = new FormData();
  form.append('language', language);
  form.append('file', wavBlob, 'voice.wav');
  form.append('consent_version', consentVersion);
  const res = await apiFetch(`${BASE}/voice-fingerprint`, {
    method: 'POST',
    body: form,
  });
  return handle<{ language: string; sample_seconds: number }>(res);
}

// 회의 자동 인식 켜기/끄기 — 등록은 그대로 두고 매칭만 멈춘다. 실패는 던진다(AutoSaveField 가 ! 를 띄운다)
export async function setVoiceMatchEnabled(enabled: boolean) {
  const res = await apiFetch(`${BASE}/voice-fingerprint/settings`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ match_enabled: enabled }),
  });
  return handle<{ match_enabled: boolean }>(res);
}

export async function deleteVoiceFingerprintLanguage(language: string) {
  const res = await apiFetch(`${BASE}/voice-fingerprint/${encodeURIComponent(language)}`, {
    method: 'DELETE',
  });
  return handle<{ language: string; deleted: boolean }>(res);
}

export async function deleteAllVoiceFingerprints() {
  const res = await apiFetch(`${BASE}/voice-fingerprint`, { method: 'DELETE' });
  return handle<{ registered: boolean }>(res);
}

export interface VoiceTestResult {
  similarity: number;
  threshold: number;
  match: boolean;
  best_language: string;
  per_language: { language: string; similarity: number }[];
  message: string;
}

export async function verifyVoiceMatch(wavBlob: Blob) {
  const form = new FormData();
  form.append('file', wavBlob, 'verify.wav');
  const res = await apiFetch(`${BASE}/voice-fingerprint/test`, {
    method: 'POST',
    body: form,
  });
  return handle<VoiceTestResult>(res);
}

// ─── Q&A Pairs (답변 찾기) ─────────────────────────────────

export interface QAPair {
  id: number;
  session_id: number;
  source: 'custom' | 'generated';
  category: string | null;
  question_text: string;
  answer_text: string | null;
  answer_translation: string | null;
  answer_sources: string | null;
  parent_id: number | null;
  confidence: string | null;
  is_reviewed: number;
  is_priority: number;
  sort_order: number;
  short_answer?: string | null;
  keywords?: string | null;
  source_filename?: string | null;
  has_embedding?: boolean;
  created_at: string;
  updated_at: string | null;
}

export type AnswerTier = 'priority' | 'custom' | 'session_reuse' | 'generated' | 'rag' | 'transcript' | 'general' | 'none';

export interface FindAnswerResult {
  tier: AnswerTier;
  answer: string | null;
  answer_translation: string | null;
  confidence: string | null;
  sources: { chunk_id: number; snippet: string }[];
  matched_qa_id: number | null;
}

export interface CachedAnswerResult {
  answer: string;
  answer_tier: string | null;
  matched_qa_id: number | null;
  sources: { chunk_id: number; snippet: string }[];
}

export async function listQAPairs(sessionId: number, source?: string) {
  const qs = source ? `?source=${source}` : '';
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/qa-pairs${qs}`);
  return handle<QAPair[]>(res);
}

export async function createQAPair(sessionId: number, body: { question_text: string; answer_text?: string; category?: string }) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/qa-pairs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return handle<QAPair>(res);
}

export async function updateQAPair(sessionId: number, qaId: number, body: { question_text?: string; answer_text?: string; category?: string }) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/qa-pairs/${qaId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return handle<QAPair>(res);
}

export async function deleteQAPair(sessionId: number, qaId: number) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/qa-pairs/${qaId}`, { method: 'DELETE' });
  return handle<{ id: number }>(res);
}

export async function uploadQACSV(sessionId: number, file: File) {
  const form = new FormData();
  form.append('file', file);
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/qa-pairs/upload-csv`, {
    method: 'POST',
    body: form,
  });
  return handle<{ inserted: number; updated: number; total: number }>(res);
}

export function getQATemplateUrl(sessionId: number): string {
  return `${BASE}/sessions/${sessionId}/qa-pairs/template`;
}

export async function triggerQAGeneration(sessionId: number) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/qa-pairs/generate`, { method: 'POST' });
  return handle<{ message: string }>(res);
}

// ─── Priority Q&A (최우선 답변) ───
export async function createPriorityQA(sessionId: number, body: {
  question_text: string;
  answer_text: string;
  short_answer?: string;
  keywords?: string;
  category?: string;
}) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/priority-qa`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return handle<QAPair>(res);
}

export async function deletePriorityQA(sessionId: number, qaId: number) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/priority-qa/${qaId}`, { method: 'DELETE' });
  return handle<{ id: number }>(res);
}

// ─── Vocabulary (STT 교정용 어휘 사전) ───
export async function generateKeywords(input: {
  brief?: string;
  pasted_context?: string;
  participants?: { name: string; role?: string | null }[];
  include_user_profile?: boolean;
}) {
  const res = await apiFetch(`${BASE}/sessions/generate-keywords`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return handle<{ keywords: string[] }>(res);
}

export async function refreshSessionVocabulary(sessionId: number) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/refresh-vocabulary`, {
    method: 'POST',
  });
  return handle<{ total: number; keywords: string[] }>(res);
}

export interface PriorityQAUploadResult {
  created: number;
  updated: number;
  embedded: number;
  parsed: number;
  source_filename: string;
  errors: string[];
}

/**
 * Priority Q&A 파일 업로드.
 * 지원 포맷: csv, tsv, xlsx, xls, json, txt, md, pdf, docx
 * - 구조화 (csv/xlsx/json): 컬럼명 alias 허용 (question/질문/Q, answer/답변/A, ...)
 * - 비구조화 (txt/md/pdf/docx): 정규식 Q/A 패턴 → fallback LLM 추출
 */
export async function uploadPriorityQAFile(sessionId: number, file: File) {
  const form = new FormData();
  form.append('file', file);
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/priority-qa/upload`, {
    method: 'POST',
    body: form,
  });
  return handle<PriorityQAUploadResult>(res);
}

// 구 API 이름 유지 (호환성)
export const uploadPriorityQACSV = uploadPriorityQAFile;

export async function deletePriorityQAByFile(sessionId: number, filename: string) {
  const qs = `?filename=${encodeURIComponent(filename)}`;
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/priority-qa/by-file${qs}`, {
    method: 'DELETE',
  });
  return handle<{ deleted: number; filename: string }>(res);
}

export function getPriorityQATemplateUrl(): string {
  return `${BASE}/sessions/templates/priority-qa-csv`;
}

/**
 * Priority Q&A CSV 템플릿을 인증 헤더와 함께 다운로드한다.
 * `<a href download>` 는 JWT Authorization 헤더를 붙이지 못해 401 을 받으므로
 * blob 으로 가져와 Object URL 로 임시 anchor 를 클릭하는 방식이 필요하다.
 */
export async function downloadPriorityQATemplate(): Promise<void> {
  const res = await apiFetch(`${BASE}/sessions/templates/priority-qa-csv`);
  if (!res.ok) throw new Error(`템플릿 다운로드 실패: HTTP ${res.status}`);
  const blob = await res.blob();
  await downloadBlob(blob, 'priority_qa_template.csv');
}

/**
 * edited — 사용자가 카드에서 질문을 고쳐(또는 다음 문장을 합쳐) 찾는다. 서버는 그 문장을 이 발화의 질문으로 저장한다.
 *   edited 가 아니고 utteranceId 가 있으면 서버가 AI 정리문(있으면)으로 찾는다 — 화면이 고른 문장을 보내도 같다.
 */
export async function findAnswer(sessionId: number, questionText: string, utteranceId?: number, edited = false, signal?: AbortSignal) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/find-answer`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question_text: questionText, utterance_id: utteranceId, edited }),
  });
  return handle<FindAnswerResult>(res);
}

export async function translateAnswer(sessionId: number, text: string, targetLanguage?: string, signal?: AbortSignal) {
  const body: { question_text: string; target_language?: string } = { question_text: text };
  if (targetLanguage) body.target_language = targetLanguage;
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/translate-answer`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return handle<{ translation: string }>(res);
}

export interface RetranslatedRow {
  utterance_id: number;
  formatted_original: string;
  translation: string;
  is_question: boolean;
  detected_language: string;
  out_of_scope: boolean;
}
/** 번역이 빠진 줄만 다시 번역(한 번에 40줄) — remaining 이 남으면 이어서 부른다. */
export async function retranslateMissing(sessionId: number) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/retranslate`, { method: 'POST' });
  return handle<{ rows: RetranslatedRow[]; done: number; remaining: number; reason: 'ai_unavailable' | 'busy' | null }>(res);
}

/** 고친(합친) 질문을 되돌린다 — 서버의 고친 문장·그 답을 지워 다음 답 찾기가 AI 정리문으로 찾게 한다. */
export async function resetQuestionEdit(sessionId: number, utteranceId: number) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/utterances/${utteranceId}/question-reset`, { method: 'POST' });
  return handle<{ reset: boolean }>(res);
}

export async function getCachedAnswer(sessionId: number, utteranceId: number) {
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/utterances/${utteranceId}/cached-answer`);
  return handle<CachedAnswerResult>(res);
}

/**
 * Build WebSocket URL for /ws/live.
 * Auth via ?token= query (FastAPI ws_authenticate reads this).
 */
// lockToken — 이 연결이 쥔 녹음 잠금(2026-12-08 Fable U1). 서버가 잠금과 연결을 묶는다: 남이 쥐고 있으면 4009,
//   소리를 받는 동안 서버가 심박하고 연결이 끊기면 서버가 반납한다.
export function buildLiveSocketUrl(sessionId: number, lockToken?: string | null): string {
  const token = getAccessToken();
  if (!token) throw new Error('Not authenticated');
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const lt = lockToken ? `&lock_token=${encodeURIComponent(lockToken)}` : '';
  return `${proto}//${window.location.host}/qnote/ws/live?session_id=${sessionId}&token=${encodeURIComponent(token)}${lt}`;
}

/** 보는 기기 — 다른 기기가 녹음하는 동안 받아쓰기를 실시간으로 받는다(생성자 본인만 · 과금 없음) */
export function buildWatchSocketUrl(sessionId: number): string {
  const token = getAccessToken();
  if (!token) throw new Error('Not authenticated');
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/qnote/ws/watch?session_id=${sessionId}&token=${encodeURIComponent(token)}`;
}


// ─────────────────────────────────────────────────────────
// #383 녹음 파일 업로드 → STT (2026-08-30)
//   서버가 **즉시** session_id + status='processing' 을 준다. STT 는 백그라운드라
//   화면은 기다리지 않고 목록으로 돌아가 상태만 따라가면 된다.
//   ★ apiFetch 를 쓰지 않는다 — FormData 는 Content-Type 을 브라우저가 boundary 와 함께
//     붙여야 하는데 apiFetch 가 JSON 헤더를 얹으면 multipart 파싱이 깨진다.
// ─────────────────────────────────────────────────────────
// opus — 왓츠앱 음성 메시지 (2026-10-27). 서버 q-note audio_probe.ALLOWED_AUDIO_EXT 와 같은 목록이어야 한다.
export const AUDIO_UPLOAD_EXT = ['m4a', 'mp3', 'wav', 'ogg', 'opus', 'flac', 'aiff', 'aif', 'caf'] as const;
export const AUDIO_UPLOAD_MAX_BYTES = 200 * 1024 * 1024;

export type AudioUploadResult = {
  session_id: number;
  status: string;
  duration_seconds: number;
  measured_by: string;
};

export async function uploadAudioForStt(
  file: File,
  businessId: number,
  // ★ projectId — 프로젝트 안에서 올린 녹음은 **그 프로젝트의 것**이다. 안 실으면 project_id=NULL 로
  //   생겨서 프로젝트 노트 목록(`?project_id=`)에 안 잡힌다 = 방금 올린 노트가 사라진다.
  // translationLanguage — 비우면 번역 안 함. 채우면 세션에 «번역 필요» 로 저장되고 변환 뒤 발화마다 번역된다.
  opts: { title?: string; language?: string; projectId?: number | null; clientId?: number | null; translationLanguage?: string } = {},
): Promise<AudioUploadResult> {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('business_id', String(businessId));
  if (opts.title) fd.append('title', opts.title);
  fd.append('language', opts.language || 'multi');
  if (opts.projectId) fd.append('project_id', String(opts.projectId));
  if (opts.clientId) fd.append('client_id', String(opts.clientId));
  if (opts.translationLanguage) {
    fd.append('translate_enabled', 'true');
    fd.append('translation_language', opts.translationLanguage);
  }

  const res = await fetch(`${BASE}/sessions/upload-audio`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${getAccessToken()}` },
    body: fd,
  });

  // ★ 실패를 삼키지 않는다 — 서버가 이유를 준다(형식·길이·한도 초과·동시 업로드).
  //   memory feedback_apifetch_no_throw_silent_save: res.ok 를 안 보면 실패가 성공인 척한다.
  if (!res.ok) {
    let detail = '';
    try {
      const j = await res.json();
      detail = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail ?? j.message ?? '');
    } catch { /* 본문 없음 */ }
    const err = new Error(detail || `upload_failed_${res.status}`);
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  const j = await res.json();
  if (!j.success) throw new Error(j.message || 'upload_failed');
  return j.data as AudioUploadResult;
}
