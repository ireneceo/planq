// 공개 영상 목록 — 서버 GET /api/public/marketing-videos (무인증 · 캐시 5분 · 공개 술어는 서버 한 함수).
//   설계 docs/DEMO_VIDEO_DESIGN.md §10 · §21.3 · §21.8 차단 1 — 붙이는 축은 feature(+variant) 또는 placement.
//   영상이 없거나 실패하면 [] — 쓰는 곳은 아무것도 그리지 않는다(빈 상자 금지).
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

export type MarketingVideoVariant = 'explainer' | 'short';
export type MarketingVideoPlacement = 'home_hero' | 'home_flow' | 'about_brand';

export interface MarketingVideo {
  id: number;
  youtube_video_id: string;
  title: string;
  summary?: string | null;
  aspect: 'landscape' | 'portrait';
  variant: MarketingVideoVariant | null;
  feature_key: string | null;
  duration_seconds: number | null;
  published_at: string | null;
  thumbnail_url: string;
  embed_url: string;
}

interface Opts {
  feature?: string | string[] | null;
  variant?: MarketingVideoVariant;
  placement?: MarketingVideoPlacement;
  enabled?: boolean;
}

/** 이 언어 · 이 조건의 공개 영상. 조건이 없으면(또는 enabled=false) 요청하지 않고 []. */
export function useMarketingVideos({ feature, variant, placement, enabled = true }: Opts): { videos: MarketingVideo[]; loaded: boolean } {
  const { i18n } = useTranslation();
  const lang = (i18n.language || 'ko').slice(0, 2) === 'en' ? 'en' : 'ko';
  const featureParam = Array.isArray(feature) ? feature.filter(Boolean).join(',') : (feature || '');
  const [state, setState] = useState<{ key: string; videos: MarketingVideo[] }>({ key: '', videos: [] });

  const q = new URLSearchParams();
  if (featureParam) {
    q.set('feature', featureParam);
    if (variant) q.set('variant', variant);
  } else if (placement) {
    q.set('placement', placement);
  }
  const ready = enabled && (!!featureParam || !!placement);
  if (ready) q.set('lang', lang);
  const key = ready ? q.toString() : '';

  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    fetch(`/api/public/marketing-videos?${key}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (alive) setState({ key, videos: j?.success && Array.isArray(j.data) ? j.data : [] }); })
      .catch(() => { if (alive) setState({ key, videos: [] }); });
    return () => { alive = false; };
  }, [key]);

  if (!key) return { videos: [], loaded: true };
  return { videos: state.key === key ? state.videos : [], loaded: state.key === key };
}

/** 기능 하나의 영상 고르기 — 원하는 변형 먼저, 없으면 다른 변형(«이 기능 영상으로 보기» 카드) */
export function pickFeatureVideo(videos: MarketingVideo[], featureKey: string, prefer: MarketingVideoVariant): MarketingVideo | null {
  const mine = videos.filter((v) => v.feature_key === featureKey);
  return mine.find((v) => v.variant === prefer) || mine[0] || null;
}
