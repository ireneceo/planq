// 플랫폼 관리자 > SNS 발송 — 서버 dev-backend/routes/admin_social.js 와 주고받는 모양 한 벌.
//   설계 docs/SNS_PUBLISH_DESIGN.md (단계 1: 외부 발송 없음).
import { apiFetch } from '../../../contexts/AuthContext';

export type SocialProvider = 'linkedin' | 'facebook' | 'instagram' | 'threads' | 'naver' | 'kakao' | 'youtube';
export type SocialLang = 'ko' | 'en';
export type SocialStatus = 'draft' | 'approved' | 'scheduled' | 'sending' | 'sent' | 'failed' | 'canceled';

export interface SocialChannel {
  provider: SocialProvider; mode: 'auto' | 'semi'; max_chars: number;
  /** 영상 전용 채널(유튜브) · 그 채널 하루 몫(없으면 계정당 설정값) · 아직 안 나간 발행 영상 게시물 수(§5 순서대로 내보내기) */
  video_only?: boolean; daily_quota?: number | null; backlog?: number;
  /** 이 채널이 받는 언어 자리(SNS_LANG_CAROUSEL §2.1 — 유튜브는 ['ko']) */
  langs?: SocialLang[];
}
export interface SocialAccount {
  id: number; provider: SocialProvider; display_name: string | null; status: string;
  token_expires_at: string | null; token_set: boolean; auto_refresh?: boolean;
  /** 2026-12-13 자리 언어 · 새 계정 모드(링크 안내·판매 문구 없는 정보형 글) · 첫 답글 권한(null 모름) — SNS_LANG_CAROUSEL §2.5 */
  lang?: 'ko' | 'en'; new_account_mode?: boolean; reply_ok?: boolean | null;
}
/** 자리(provider × lang)마다 하나 — 준비됨·켤 수 있음은 자리 단위(영어 계정은 영어로 시험 1건을 따로 증명) */
export interface SocialReadyProvider { provider: SocialProvider; lang: SocialLang; ready: boolean; can_enable: boolean; app_configured: boolean; redirect_uri: string | null }
export interface SocialReady { publish_enabled: boolean; daily_quota: number; providers: SocialReadyProvider[] }
/** 승인된 자동 채널 게시물을 «시험으로 지금 보내기» 할 계정 — 그 채널이 아직 «준비됨» 이 아닐 때만 */
export type TestAccountFor = (provider: SocialProvider, lang?: SocialLang) => { id: number; name: string; lang: SocialLang } | null;
/** 그 자리의 준비됨 줄 */
export const readySlot = (ready: SocialReady | null | undefined, provider: SocialProvider | string, lang: SocialLang = 'ko') =>
  ready?.providers.find((x) => x.provider === provider && (x.lang || 'ko') === lang);
/** 계정 고르기(OAuth 후보 2개 이상) — GET /connect-pick/:token */
export interface ConnectPick { provider: SocialProvider; lang: SocialLang; candidates: { external_id: string; display_name: string | null; avatar_url: string | null }[] }
export interface SocialArticleRow {
  id: number; slug: string; title_ko: string; summary_ko: string | null; blog_category: string | null;
  published_at: string | null; og_image_url: string | null; post_counts: Partial<Record<SocialStatus, number>>;
}
export interface SocialMedia { index: number; w: number; h: number; template: string; has_jpg: boolean; v?: 1 | 2; has_numbered?: boolean }
export type LinkMode = 'body' | 'reply' | 'none';
export type ReplyState = 'pending' | 'done' | 'failed';
export type HookType = 'scene' | 'myth' | 'loss' | 'number' | 'question';
/** 소재 세트(판 2) — 훅 5개 · 채널별 hook_index·link_mode · 자기검토 결과 */
export interface SocialDraftSet {
  id: number; lang: 'ko' | 'en'; angle: number; hooks: { type: HookType | string | null; text: string }[];
  channels: Record<string, { hook_index: number | null; link_mode: LinkMode; new_account: boolean }>;
  tags: string[]; prompt_version: string | null;
  self_check: { passed: boolean; rounds: number; checks: Record<string, { ok: boolean; note?: string }> | null; lint_before: string[]; lint_after: string[] } | null;
}
export interface SocialPost {
  id: number; article_id: number; provider: SocialProvider; mode: 'auto' | 'semi' | null; angle: number; kind: string;
  body: string | null; first_comment: string | null; link_url: string | null; media: SocialMedia[];
  status: SocialStatus; approved_at: string | null; sent_at: string | null; external_url: string | null;
  /** 영상 게시물(kind=video) — 공개 영상 id · 관리자 인증이 필요한 mp4 주소(blob 으로 받는다) */
  marketing_video_id?: number | null; video_file_url?: string | null;
  /** 단계 3(SNS_AUTOPILOT §3·§6) — 실패 사유·자동 재시도·유튜브 올리기 대상 요청·올린 뒤 발행 단계 */
  error_message?: string | null; attempt_count?: number; next_attempt_at?: string | null; account_id?: number | null;
  video_project_id?: number | null; publish_state?: PublishState | null; yt_title?: string | null; yt_privacy?: 'public' | 'unlisted' | null;
  /** 2026-12-13 (SNS_LANG_CAROUSEL §3·§4) — 언어 · 링크 위치(null = 옛 소재) · 첫 답글 상태 · 실제로 나간 카드 장수 · 실제로 나갈 글 · 글 규칙 경고 코드 */
  lang?: 'ko' | 'en'; link_mode?: LinkMode | null; reply_state?: ReplyState | null; reply_error?: string | null;
  sent_media_count?: number | null; preview_text?: string | null; lint?: string[] | null;
}
/** 유튜브 올린 뒤 발행 단계(서버 youtubeUpload.followUp) — 모르는 값은 원문 그대로 보인다(status-values 규약) */
export type PublishState = 'pending' | 'done' | 'locked_private' | 'rejected' | 'gave_up' | 'publish_failed';

/** 확정 단계 무응답 — 채널에 실제로 올라갔는지 모른다(서버 error_message 가 'result_unknown' 으로 시작) */
export const isResultUnknown = (p: Pick<SocialPost, 'status' | 'error_message'>) => p.status === 'failed' && /^result_unknown/.test(p.error_message || '');
/** 자동 재시도 예약(approved + 'retry: …' + next_attempt_at) */
export const isRetryScheduled = (p: Pick<SocialPost, 'status' | 'error_message' | 'next_attempt_at'>) => p.status === 'approved' && !!p.next_attempt_at && /^retry:/.test(p.error_message || '');
/** 자동 재시도 3번을 다 쓴 실패 */
export const isRetryExhausted = (p: Pick<SocialPost, 'status' | 'error_message'>) => p.status === 'failed' && /^retry_exhausted/.test(p.error_message || '');
/** 나중 연결 채널 내보내기 — POST /backfill?dry=1 */
export interface BackfillPreview {
  provider: SocialProvider; account: { id: number; display_name: string | null }; count: number;
  daily_quota: number; last_date: string; ready: boolean; post_ids?: number[];
  approved?: number; results?: { post_id: number; ok: boolean; reason: string | null }[];
}
/** «영상» 칸 — 공개 영상과 그 채널별 게시물 (GET /api/admin/social/videos) */
export interface SocialVideoRow {
  id: number; title_ko: string; youtube_video_id: string; variant: 'explainer' | 'short' | null;
  aspect: 'landscape' | 'portrait'; feature_key: string | null; published: boolean; published_at: string | null;
  thumbnail_url: string; posts: SocialPost[];
}

export const SOCIAL_API = '/api/admin/social';

/** 실패는 던진다 — 코드(message)를 화면이 i18n 으로 바꾼다. 429 는 rate 로. */
export async function socialCall<T>(path: string, init?: RequestInit): Promise<T> {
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

export const mediaPath = (postId: number, idx: number, opts: { jpg?: boolean; download?: boolean; numbered?: boolean } = {}) => {
  const q = new URLSearchParams();
  if (opts.jpg) q.set('format', 'jpg');
  if (opts.numbered) q.set('numbered', '1');
  if (opts.download) q.set('download', '1');
  const s = q.toString();
  return `/api/admin/social/posts/${postId}/media/${idx}${s ? `?${s}` : ''}`;
};

/** 관리자 전용 이미지(인증 헤더가 필요해 <img src> 로 못 연다) → blob 주소 */
export async function fetchBlobUrl(path: string): Promise<string> {
  const r = await apiFetch(path);
  if (!r.ok) throw new Error(`http_${r.status}`);
  return URL.createObjectURL(await r.blob());
}

/** numbered = 여러 장을 한꺼번에 내려받을 때(순번 본) · 한 장이면 순번 없는 본 */
export async function downloadMedia(postId: number, idx: number, fileName: string, numbered = false) {
  const url = await fetchBlobUrl(mediaPath(postId, idx, { jpg: true, download: true, numbered }));
  const a = document.createElement('a');
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
