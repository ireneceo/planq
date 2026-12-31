// #194 제품 공지/체인지로그 — 인앱 "새 소식" 데이터 훅.
//   콘텐츠 원천: /api/whats-new (help_articles.blog_category='updates').
//   미읽음 워터마크: users.whats_new_seen_at (POST /seen 으로 갱신 → badge 소거).
//   push fan-out 없음 (설계) — mount + focus/visibility 복귀 시 폴링으로 갱신.
import { useEffect, useRef, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch, useAuth } from '../contexts/AuthContext';

// 본문 블록 — 백엔드가 요청 언어의 body_{lang} 배열을 내려줌 (블록마다 text_{lang}).
export interface WhatsNewBlock {
  type: 'heading' | 'text' | 'step' | 'image' | 'callout';
  text_ko?: string;
  text?: string;   // 옛 릴리즈노트 모양(언어 없음) — 읽기만
  text_en?: string;
  caption_ko?: string;
  caption_en?: string;
  file_id?: number;
  src?: string;      // 정적 도식(/wiki-img/…) — utils/wikiImageSrc
}
export interface WhatsNewItem {
  slug: string;
  title: string;
  summary: string | null;
  body: WhatsNewBlock[] | null;
  published_at: string;
  is_new: boolean;
}

export function useWhatsNew(enabled = true) {
  const { user } = useAuth();
  const { i18n } = useTranslation();
  const lang = (i18n.language || 'ko').slice(0, 2) === 'en' ? 'en' : 'ko';

  const bizId = user?.business_id ? Number(user.business_id) : null;

  const [items, setItems] = useState<WhatsNewItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const seq = useRef(0);   // 마지막에 부른 것만 쓴다 — 설정을 끄기 전에 떠난 요청이 늦게 와서 숫자를 되살리지 않게
  const refresh = useCallback(async () => {
    const mine = ++seq.current;
    if (!user || !enabled) { setItems([]); setUnreadCount(0); return; }
    setLoading(true);
    try {
      // 숫자는 이 워크스페이스의 알림 설정 «PlanQ 소식» 을 따른다(끄면 0 · 목록은 그대로)
      const r = await apiFetch(`/api/whats-new?lang=${lang}${bizId ? `&business_id=${bizId}` : ''}`);
      const j = await r.json();
      if (j.success && mine === seq.current) {
        setItems(j.data?.items || []);
        setUnreadCount(Number(j.data?.unread_count) || 0);
      }
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, [user?.id, lang, enabled, bizId]);

  useEffect(() => {
    if (!user || !enabled) { setItems([]); setUnreadCount(0); return; }
    refresh();
    const onVisibility = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', refresh);
    window.addEventListener('planq:notif-prefs-changed', refresh);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('planq:notif-prefs-changed', refresh);
    };
  }, [user?.id, refresh, enabled]);

  // "모두 읽음" — 워터마크 갱신 (badge 소거). 실패해도 로컬 상태는 정리.
  //   ★ 2026-09-11 Irene: "드롭다운하면 알림처럼 모두 읽음 표시 나오게 해야지 그냥 왜 다 읽은 걸로 돼?"
  //     옛 호출부(MainLayout)는 **드롭다운을 여는 순간** 이걸 불렀다. 이제 사용자가 누를 때만 부른다.
  const markSeen = useCallback(async () => {
    setUnreadCount(0);
    setItems(prev => prev.map(it => ({ ...it, is_new: false })));
    try { await apiFetch('/api/whats-new/seen', { method: 'POST' }); }
    catch { /* silent — 다음 refresh 에서 정합 */ }
  }, []);

  // 개별 읽음 — 알림의 항목 클릭과 같다. 이미 읽은 것은 요청하지 않는다.
  const markRead = useCallback(async (slug: string) => {
    let changed = false;
    setItems(prev => prev.map(it => {
      if (it.slug !== slug || !it.is_new) return it;
      changed = true;
      return { ...it, is_new: false };
    }));
    setUnreadCount(c => Math.max(0, c - 1));
    if (!changed) { void refresh(); return; }
    try { await apiFetch(`/api/whats-new/${encodeURIComponent(slug)}/read`, { method: 'POST' }); }
    catch { /* silent — 다음 refresh 에서 정합 */ }
  }, [refresh]);

  return { items, unreadCount, loading, refresh, markSeen, markRead };
}
