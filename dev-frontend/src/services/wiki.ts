// Q위키 (Q Wiki) — 제품 도움말 API 클라이언트.
// 공개+로그인 read. 게스트는 public article 만 (apiFetch 가 토큰 없으면 게스트로 호출).
import { apiFetch } from '../contexts/AuthContext';
import i18n from '../i18n';
import { isNativeApp } from './native';

export interface WikiBlock {
  type: 'heading' | 'text' | 'step' | 'callout' | 'image';
  text_ko?: string;
  text?: string;   // 옛 릴리즈노트 모양(언어 없음) — 읽기만
  text_en?: string;
  // image 블록
  file_id?: number;
  src?: string;     // 정적 도식(/wiki-img/…) — utils/wikiImageSrc
  source?: string;
  caption_ko?: string;
  caption_en?: string;
}

export interface WikiCategory {
  id: number;
  slug: string;
  title: string;
  summary: string | null;
  icon: string | null;
  sort_order: number;
  article_count?: number;
}

export interface WikiArticleSummary {
  id: number;
  slug: string;
  category_id: number;
  title: string;
  summary: string | null;
  visibility: 'public' | 'authenticated';
  linked_route: string | null;
  est_minutes: number | null;
  view_count: number;
  updated_at: string;
  category?: { id: number; slug: string; title: string };
}

export interface WikiArticleDetail extends WikiArticleSummary {
  body: WikiBlock[] | null;
  related: WikiArticleSummary[];
}

async function getJson<T>(url: string): Promise<T> {
  const r = await apiFetch(url);
  // ★ 비-JSON 200 방어(#189) — 카카오톡 인앱브라우저 등에서 API 가 OG HTML(text/html)을 받으면
  //   json() 이 {} 로 파싱돼 j.data=undefined 가 조용히 흘러 호출부(.length)가 크래시했다.
  const ct = r.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    const err = new Error(`non-json response (${r.status})`);
    (err as Error & { status?: number }).status = r.status;
    throw err;
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j?.success === false) {
    const err = new Error(j?.message || `request failed (${r.status})`);
    (err as Error & { status?: number }).status = r.status;
    throw err;
  }
  return j.data as T;
}

// 화면이 지금 쓰는 언어 = i18n 하나. 랜딩 GNB 의 KO/EN 은 changeLanguage 만 부르므로
//   부르는 화면은 이 값(wikiLang)을 의존성으로 걸어 언어가 바뀌면 다시 불러야 한다.
export const wikiLang = (lng?: string): 'ko' | 'en' => ((lng || i18n.language || 'ko').slice(0, 2) === 'en' ? 'en' : 'ko');
// 앱(iOS/Android)이면 &app=1 — 서버가 요금·체험·구독 글을 뺀다(App Store 3.1.3(f) · dev-backend/services/wikiAppFilter.js)
const langParam = () => wikiLang() + (isNativeApp() ? '&app=1' : '');

export async function fetchWikiCategories(): Promise<WikiCategory[]> {
  return getJson<WikiCategory[]>(`/api/wiki/categories?lang=${langParam()}`);
}

export async function fetchWikiArticles(params: { category?: string; q?: string; limit?: number; page?: number } = {}): Promise<{ data: WikiArticleSummary[]; total: number }> {
  const sp = new URLSearchParams();
  sp.set('lang', langParam());
  if (params.category) sp.set('category', params.category);
  if (params.q) sp.set('q', params.q);
  if (params.limit) sp.set('limit', String(params.limit));
  if (params.page) sp.set('page', String(params.page));
  const r = await apiFetch(`/api/wiki/articles?${sp.toString()}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.message || 'failed');
  return { data: (j.data || []) as WikiArticleSummary[], total: j.pagination?.total ?? (j.data || []).length };
}

export async function fetchWikiArticle(slug: string): Promise<WikiArticleDetail> {
  return getJson<WikiArticleDetail>(`/api/wiki/articles/${encodeURIComponent(slug)}?lang=${langParam()}`);
}

export async function fetchWikiContext(path: string): Promise<WikiArticleSummary[]> {
  return getJson<WikiArticleSummary[]>(`/api/wiki/context?lang=${langParam()}&path=${encodeURIComponent(path)}`);
}
