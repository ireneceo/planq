// 플랫폼 관리자 > 영상 공방 — 서버 dev-backend/routes/admin_videos.js 와 주고받는 모양 한 벌.
//   설계 docs/DEMO_VIDEO_DESIGN.md §20.9(D′2 화면) · §21(전 기능 일괄).
import { apiFetch } from '../../../contexts/AuthContext';
import type { SocialPost } from '../social/socialApi';

export type VideoStatus = 'planned' | 'producing' | 'needs_review' | 'awaiting_link' | 'published' | 'failed' | 'archived';
export type VideoMode = 'recording' | 'instruction' | 'brand';
export type VideoAspect = 'landscape' | 'portrait';

export interface VideoProject {
  id: number; title: string; mode: VideoMode; brief: string | null; target_seconds: number;
  aspects: VideoAspect[] | null; template: string | null; music: string | null; placement: string | null;
  channels: string[] | null; status: VideoStatus; plan_order: number; auto_approve: boolean; attempts: number;
  review_reason: string | null; review_detail: string | null; current_version_id: number | null;
  youtube_url: string | null; youtube_video_id: string | null;
  youtube_meta: { title?: string; description?: string; tags?: string[]; title_en?: string | null; summary_ko?: string | null; sns?: Record<string, string>; generated_at?: string } | null;
  feature_key?: string | null; variant?: 'explainer' | 'short' | null; published_at: string | null; created_at: string; updated_at: string;
  /** 교체판(§22) — 올리면 이 옛 영상 자리를 바꾼다. 교체가 끝났으면 null */
  replaces?: { project_id: number; title: string | null } | null;
  /** 목록 — 채널 게시물 수(유튜브 포함 · 취소 제외 · SNS_AUTOPILOT §6) */
  sns?: { sent: number; total: number; failed: number };
}
export interface VideoOutput { aspect: VideoAspect; bytes: number; seconds: number; url: string; in_drive: boolean }
export interface VideoVersionRow {
  id: number; version_no: number; source: string; status: string; change_note: string | null;
  approved_at: string | null; created_at: string; ai_dropped: number; outputs: VideoOutput[];
}
export interface VideoJobRow {
  id: number; kind: string; status: string; attempts: number; stage: string | null; progress: number | null;
  error_code: string | null; error_message: string | null; claimed_at: string | null; heartbeat_at: string | null; finished_at: string | null;
}
/** 상세 — 서버가 요청 칸 channels(string[]) 자리에 «채널 결과»(게시물 배열)를 싣는다(routes/admin_videos.js GET /projects/:id) */
export interface VideoProjectDetail extends Omit<VideoProject, 'channels'> {
  versions: VideoVersionRow[]; jobs: VideoJobRow[];
  marketing: { id: number; placement: 'home_hero' | 'home_flow' | 'about_brand' | null; published: boolean; youtube_video_id: string } | null;
  /** «채널 결과» — 유튜브 올리기 게시물 최신 1줄(먼저) + 발행 뒤 채널별 최신 게시물(서버 postView 한 벌 모양) */
  channels?: SocialPost[];
}
export interface VideoSchedule {
  enabled: boolean; per_day: number; window: { from: string; to: string }; weekdays: number[]; publish_spread: 'all' | 'daily';
}
export interface VideoSettings {
  schedule: VideoSchedule | null; worker_seen_at: string | null; worker_name: string | null;
  now_allows: { ok: boolean; why?: string }; counts: Partial<Record<VideoStatus, number>>;
}

export const VIDEO_API = '/api/admin/videos';

/** 실패는 던진다 — 코드(message)를 화면이 i18n 으로 바꾼다. */
export async function videoCall<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await apiFetch(path, init);
  const j = await r.json().catch(() => null);
  if (r.status === 429) throw new Error('rate');
  if (!r.ok || !j?.success) throw new Error(j?.message || `http_${r.status}`);
  return j.data as T;
}

export const jsonInit = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
});

/** 관리자 전용 영상(인증 헤더가 필요해 <video src> 로 바로 못 연다) → blob 주소 */
export async function fetchVideoBlobUrl(path: string): Promise<string> {
  const r = await apiFetch(path);
  if (!r.ok) throw new Error(`http_${r.status}`);
  return URL.createObjectURL(await r.blob());
}

export async function downloadVideo(path: string, fileName: string) {
  const url = await fetchVideoBlobUrl(`${path}?download=1`);
  const a = document.createElement('a');
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** 마지막 완성본이 있는 판 — 목록 순서는 서버가 version_no DESC */
export function latestOutputs(d: VideoProjectDetail | null): VideoVersionRow | null {
  if (!d) return null;
  return d.versions.find((v) => v.outputs.length > 0) || null;
}

// 링크 = 발행 — 미리보기(oEmbed·중복·채널) → 확인 창 → 발행. 서버 routes/admin_videos.js /publish
export interface PublishItem { project_id: number; youtube_url: string }
export interface PublishPreviewRow {
  project_id: number | null; youtube_url: string; title?: string; ok: boolean; error?: string;
  youtube_video_id?: string; oembed_title?: string; title_mismatch?: boolean;
  channels?: { provider: string; connected: boolean }[]; blog_post?: boolean;
  replaces?: { project_id: number; title: string | null };
}
export interface PublishPreview { rows: PublishPreviewRow[]; connected: string[] }
export interface PublishResult { project_id: number | null; ok: boolean; error?: string; youtube_video_id?: string; blog_slug?: string | null; sns?: { provider: string; status: string; reason: string | null }[] }

// 유튜브에 올리기 = 발행 의사 — 서버 POST /api/admin/videos/youtube-upload[?dry=1] (docs/SNS_AUTOPILOT_DESIGN.md §2.3)
export type YoutubePrivacy = 'public' | 'unlisted';
export interface YoutubeUploadRow {
  project_id: number; title?: string; variant?: string | null; feature_key?: string | null;
  ok: boolean; error?: string; post_id?: number; external_url?: string | null;
  replaces?: { project_id: number; title: string | null };
}
export interface YoutubeUploadResult {
  channel: { account_id: number; display_name: string | null }; privacy: YoutubePrivacy; count: number;
  daily_quota: number; last_date: string; ready: boolean; rows: YoutubeUploadRow[];
}
/** 영상 공방이 SNS 발송 overview·ready 에서 읽은 유튜브 연결 상태(버튼 비활성 이유·확인 창 문구·시험 1건) */
export interface YoutubeLinkState {
  loaded: boolean;
  /** 올릴 수 없는 이유 — 서버 409 와 같은 코드 */
  reason: 'youtube_not_connected' | 'youtube_many_accounts' | null;
  /** 연결된 SNS 채널(유튜브 제외) — 발행 뒤 게시물이 나갈 곳 */
  connected_channels: string[];
  /** 유튜브가 아직 «준비됨» 전이고 자동 발송이 켜져 있으면 — 첫 1편을 지금 보낼 계정 */
  test_account: { id: number; name: string } | null;
}
