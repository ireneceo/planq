// 내 명함 API — 서버 routes/name_cards.js · name_cards_public.js. 설계 docs/BUSINESS_CARD_DESIGN.md
//   ★ 공개 응답(CardView)과 받은 명함 스냅샷은 서버의 같은 함수(cardPublicView) 출력이다 — 화면도 같은 타입·같은 CardFace 로 그린다.
import { apiFetch, apiUpload } from '../contexts/AuthContext';
import { downloadBlob } from '../utils/download';

export interface CardLink { label: string; url: string }

/** 브랜드 공개 모양(명함에 실리는 것 — id 없음). 설계 docs/NAME_CARD_V2_DESIGN.md 결정 1 */
export type BrandLinkKind = 'website' | 'instagram' | 'facebook' | 'x' | 'youtube' | 'linkedin' | 'threads' | 'tiktok' | 'blog' | 'kakao' | 'other';
export interface BrandLink { kind: BrandLinkKind; label: string; url: string }
export interface BrandView {
  name: string;
  name_en: string | null;
  tagline: string | null;
  tagline_en: string | null;
  logo_url: string | null;
  links: BrandLink[];
  /** 워크스페이스 브랜드면 그 워크스페이스 «고객 창구» 주소(소개·문의·상담 예약) — 대표가 창구를 열어 둔 곳만, 없으면 null */
  entry_url?: string | null;
}
/** 관리 모양 — 고르기·설정 화면 */
export interface BrandItem extends BrandView {
  id: number;
  owner_kind: 'business' | 'user';
  is_default: boolean;
  sort_order: number;
  card_count?: number;
  business_id?: number;
  business_name?: string;
}

/** 공개로 보이는 명함 내용 (공개 페이지 · 받은 명함 스냅샷 · 내 명함 미리보기 공통) */
export interface CardView {
  name: string;
  name_en: string | null;
  job_title: string | null;
  department: string | null;
  company: string | null;
  intro: string | null;
  mobile: string | null;
  phone: string | null;
  fax: string | null;
  email: string | null;
  website: string | null;
  address: string | null;
  links: CardLink[];
  accent_color: string | null;
  has_photo: boolean;
  photo_ver: number;
  updated_at: string | null;
  brands?: BrandView[];
}

export type ClosedReason = 'not_public' | 'no_name' | 'email_unverified' | 'owner_inactive' | null;

/** 내 명함(주인만) */
export interface MyCard extends CardView {
  id: number;
  label: string;
  source_business_id: number | null;
  is_public: boolean;
  public_token: string;
  sort_order: number;
  link_open: boolean;
  closed_reason: ClosedReason;
  url: string;
  brand_ids: number[];
  /** 이 명함을 기본 명함으로 건 워크스페이스 id */
  default_for: number[];
  /** 이 명함을 공개 페이지 «멤버 소개» 에 올린 워크스페이스 id */
  public_for: number[];
}

export interface SavedCard {
  id: number;
  card: CardView;
  has_photo: boolean;
  memo: string;
  saved_at: string;
  updated_at: string;
  source_alive: boolean;
  source_changed: boolean;
}

/** show_members — 대표가 그 워크스페이스 «멤버 소개» 를 켰는가 */
export interface PrefillSource { business_id: number; name: string; show_members?: boolean }

/** 칸 이름 — PATCH 로 보낼 수 있는 것 */
export type CardField = 'brand_ids' | 'label' | 'name' | 'name_en' | 'job_title' | 'department' | 'company' | 'intro'
  | 'mobile' | 'phone' | 'fax' | 'email' | 'website' | 'address' | 'links' | 'accent_color';

export class CardApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, status: number) { super(code); this.code = code; this.status = status; }
}

async function json<T>(r: Response): Promise<T> {
  let j: { success?: boolean; data?: T; message?: string } | null = null;
  try { j = await r.json(); } catch { /* 빈 응답 */ }
  if (!r.ok || !j || !j.success) throw new CardApiError(String(j?.message || 'generic'), r.status);
  return j.data as T;
}
const body = (method: string, data?: unknown): RequestInit => ({
  method, headers: { 'Content-Type': 'application/json' }, body: data === undefined ? undefined : JSON.stringify(data),
});

export const listMyCards = async () => json<MyCard[]>(await apiFetch('/api/name-cards'));
export const getMyCard = async (id: number) => json<MyCard>(await apiFetch(`/api/name-cards/${id}`));
export const createCard = async (label: string, sourceBusinessId: number | null) =>
  json<MyCard>(await apiFetch('/api/name-cards', body('POST', { label, source_business_id: sourceBusinessId })));
export const patchCard = async (id: number, patch: Partial<Record<CardField, unknown>> & { is_public?: boolean }) =>
  json<MyCard>(await apiFetch(`/api/name-cards/${id}`, body('PATCH', patch)));
export const deleteCard = async (id: number) => json<{ id: number }>(await apiFetch(`/api/name-cards/${id}`, { method: 'DELETE' }));
export const rotateCardToken = async (id: number) => json<MyCard>(await apiFetch(`/api/name-cards/${id}/rotate-token`, { method: 'POST' }));
export const duplicateCard = async (id: number) => json<MyCard>(await apiFetch(`/api/name-cards/${id}/duplicate`, { method: 'POST' }));
export const reorderCards = async (ids: number[]) => json<{ ids: number[] }>(await apiFetch('/api/name-cards/reorder', body('POST', { ids })));
export const refillCard = async (id: number, businessId: number | null, mode: 'empty' | 'all') =>
  json<MyCard>(await apiFetch(`/api/name-cards/${id}/refill`, body('POST', { business_id: businessId, mode })));
export const listPrefillSources = async () => json<PrefillSource[]>(await apiFetch('/api/name-cards/prefill-sources'));
export const uploadCardPhoto = async (id: number, file: File) => {
  const fd = new FormData();
  fd.append('file', file);
  return json<MyCard>(await apiUpload(`/api/name-cards/${id}/photo`, fd));
};
export const deleteCardPhoto = async (id: number) => json<MyCard>(await apiFetch(`/api/name-cards/${id}/photo`, { method: 'DELETE' }));
export const myCardPhotoUrl = (c: { id: number; has_photo: boolean; photo_ver: number }) =>
  (c.has_photo ? `/api/name-cards/${c.id}/photo?v=${c.photo_ver}` : null);

// 브랜드 고르기 · 기본 명함(v2)
export const listBrandOptions = async () => json<BrandItem[]>(await apiFetch('/api/name-cards/brand-options'));
export const setDefaultCard = async (id: number, businessId: number) =>
  json<MyCard>(await apiFetch(`/api/name-cards/${id}/default`, body('PUT', { business_id: businessId })));
export const unsetDefaultCard = async (id: number, businessId: number) =>
  json<MyCard>(await apiFetch(`/api/name-cards/${id}/default?business_id=${businessId}`, { method: 'DELETE' }));

// 공개 페이지 «멤버 소개» 에 올리기·내리기 — 본인만(docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §12)
export const publishCard = async (id: number, businessId: number) =>
  json<MyCard>(await apiFetch(`/api/name-cards/${id}/workspace-public`, body('PUT', { business_id: businessId })));
export const unpublishCard = async (id: number, businessId: number) =>
  json<MyCard>(await apiFetch(`/api/name-cards/${id}/workspace-public?business_id=${businessId}`, { method: 'DELETE' }));

// 동료의 기본 명함(같은 워크스페이스 멤버만) — 없으면 null
export interface MemberCard { card: CardView; url: string | null }
export async function fetchMemberCard(businessId: number, userId: number): Promise<MemberCard | null> {
  const r = await apiFetch(`/api/businesses/${businessId}/members/${userId}/card`);
  if (r.status === 404) return null;
  return json<MemberCard>(r);
}
export const memberCardPhotoUrl = (businessId: number, userId: number, v: CardView) =>
  (v.has_photo ? `/api/businesses/${businessId}/members/${userId}/card/photo?v=${v.photo_ver}` : null);
export async function downloadMemberVcf(businessId: number, userId: number, name: string): Promise<void> {
  const r = await apiFetch(`/api/businesses/${businessId}/members/${userId}/card/vcf`);
  if (!r.ok) throw new CardApiError('generic', r.status);
  await triggerDownload(await r.blob(), `${(name || 'card').replace(/[\\/:*?"<>|]+/g, '')}.vcf`);
}

// 받은 명함
export const listSavedCards = async () => json<SavedCard[]>(await apiFetch('/api/name-cards/saved'));
export const saveCardByToken = async (token: string) => json<SavedCard>(await apiFetch('/api/name-cards/saved', body('POST', { token })));
export const patchSavedMemo = async (id: number, memo: string) => json<SavedCard>(await apiFetch(`/api/name-cards/saved/${id}`, body('PATCH', { memo })));
export const refreshSavedCard = async (id: number) => json<SavedCard>(await apiFetch(`/api/name-cards/saved/${id}/refresh`, { method: 'POST' }));
export const savedOpenLink = async (id: number) => json<{ url: string }>(await apiFetch(`/api/name-cards/saved/${id}/open-link`));
export const deleteSavedCard = async (id: number) => json<{ id: number }>(await apiFetch(`/api/name-cards/saved/${id}`, { method: 'DELETE' }));
export const savedPhotoUrl = (s: { id: number; has_photo: boolean; updated_at?: string }) =>
  (s.has_photo ? `/api/name-cards/saved/${s.id}/photo?v=${encodeURIComponent(s.updated_at || '')}` : null);

/** 받은 명함 .vcf — 인증 헤더가 필요해 받아서 내려받는다 */
export async function downloadSavedVcf(s: SavedCard): Promise<void> {
  const r = await apiFetch(`/api/name-cards/saved/${s.id}/vcf`);
  if (!r.ok) throw new CardApiError('generic', r.status);
  const blob = await r.blob();
  await triggerDownload(blob, `${(s.card.name || 'card').replace(/[\\/:*?"<>|]+/g, '')}.vcf`);
}

// 앱(안드로이드·아이폰) 안에서는 a[download] 가 아무 일도 안 한다 — 공용 downloadBlob 이 앱이면 저장 + 공유 시트로 넘긴다.
//   옛 구현은 웹 방식만 복사해 두어 앱 안 명함첩·동료 명함의 «연락처에 저장» 이 눌러도 반응이 없었다(2026-11-14 점검).
export async function triggerDownload(blob: Blob, filename: string): Promise<void> {
  await downloadBlob(blob, filename);
}

// 공개(무인증)
export const publicCardUrl = (token: string) => `/api/name-cards/public/${encodeURIComponent(token)}`;
export const publicPhotoUrl = (token: string, v: CardView) => (v.has_photo ? `${publicCardUrl(token)}/photo?v=${v.photo_ver}` : null);
export const publicVcfUrl = (token: string) => `${publicCardUrl(token)}/vcf`;

// 대화에 명함 카드 보내기(v3 결정 4) — 보낼 수 있는 것 = 내 명함 ∨ 동료 기본 명함, 링크가 열린 것만(서버가 보낼 때 다시 판정)
export interface NameCardOptions {
  mine: Array<{ id: number; label: string; name: string; job_title: string | null }>;
  colleagues: Array<{ user_id: number; name: string; job_title: string | null }>;
}
export const listNameCardOptions = async (businessId: number) =>
  json<NameCardOptions>(await apiFetch(`/api/businesses/${businessId}/name-card-options`));
export const sendNameCardMessage = async (businessId: number, conversationId: number, target: { card_id: number } | { member_user_id: number }) =>
  json<{ message_id: number }>(await apiFetch(`/api/businesses/${businessId}/name-card-messages`, body('POST', { conversation_id: conversationId, ...target })));
