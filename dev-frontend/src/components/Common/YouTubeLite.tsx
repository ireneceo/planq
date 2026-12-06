// 공용 유튜브 재생 상자 — 썸네일 + 재생 버튼, 누를 때만 youtube-nocookie iframe 을 붙인다(누르기 전 유튜브 요청 0 — 쿠키·속도).
//   설계 docs/DEMO_VIDEO_DESIGN.md §10 — iframe title · allow · referrerpolicy · loading 고정. CSP frame-src 는 youtube-nocookie 만 열려 있다.
//   가로 16:9 · 세로(portrait) 9:16(폭 상한). 랜딩·블로그·도움말·관리자가 같이 쓴다 — 화면마다 다시 그리지 않는다.
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import type { MarketingVideo } from '../../hooks/useMarketingVideos';

interface Props {
  video: Pick<MarketingVideo, 'youtube_video_id' | 'title' | 'aspect' | 'thumbnail_url' | 'duration_seconds'>;
  /** 모달처럼 «보기» 를 이미 누르고 연 자리 — 바로 재생 */
  autoPlay?: boolean;
  /** 카드 안 작은 상자(세로 영상 폭 상한을 더 좁게) */
  compact?: boolean;
  className?: string;
}

const ID_RE = /^[A-Za-z0-9_-]{11}$/;

const fmtDuration = (s: number | null | undefined) => {
  if (!s || s <= 0) return '';
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return `${m}:${String(r).padStart(2, '0')}`;
};

export default function YouTubeLite({ video, autoPlay = false, compact = false, className }: Props) {
  const { t } = useTranslation('common');
  const [playing, setPlaying] = useState(autoPlay);
  if (!ID_RE.test(video.youtube_video_id)) return null; // 서버가 이미 검사한다 — 주소 조립 전 한 번 더
  const portrait = video.aspect === 'portrait';
  const dur = fmtDuration(video.duration_seconds);

  return (
    <Box className={className} $portrait={portrait} $compact={compact} data-testid="youtube-lite">
      {playing ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${video.youtube_video_id}?autoplay=1&rel=0`}
          title={video.title}
          allow="autoplay; encrypted-media; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          loading="lazy"
          allowFullScreen
        />
      ) : (
        <PlayBtn type="button" onClick={() => setPlaying(true)}
          aria-label={t('marketingVideo.play', { title: video.title, defaultValue: '{{title}} 영상 재생' }) as string}>
          <Thumb src={video.thumbnail_url} alt="" loading="lazy" decoding="async" />
          <PlayIcon aria-hidden>
            <svg viewBox="0 0 24 24" width="26" height="26"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
          </PlayIcon>
          {dur && <Dur aria-hidden>{dur}</Dur>}
        </PlayBtn>
      )}
    </Box>
  );
}

const Box = styled.div<{ $portrait: boolean; $compact: boolean }>`
  position: relative; width: 100%; overflow: hidden; border-radius: 12px; background: #0F172A;
  aspect-ratio: ${(p) => (p.$portrait ? '9 / 16' : '16 / 9')};
  max-width: ${(p) => (p.$portrait ? (p.$compact ? '200px' : '340px') : 'none')};
  ${(p) => (p.$portrait ? 'margin: 0 auto;' : '')}
  iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
`;
const PlayBtn = styled.button`
  position: absolute; inset: 0; width: 100%; height: 100%; padding: 0; border: 0; cursor: pointer; background: transparent;
  display: flex; align-items: center; justify-content: center;
  &:focus-visible { outline: 3px solid #14B8A6; outline-offset: -3px; }
  &:hover > span:first-of-type { transform: scale(1.06); background: #0D9488; }
`;
const Thumb = styled.img`position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block;`;
const PlayIcon = styled.span`
  position: relative; width: 60px; height: 60px; border-radius: 999px; background: rgba(20,184,166,.92); color: #fff;
  display: flex; align-items: center; justify-content: center; box-shadow: 0 6px 20px rgba(15,23,42,.35);
  transition: transform .15s, background .15s;
  svg { margin-left: 3px; }
`;
const Dur = styled.span`
  position: absolute; right: 8px; bottom: 8px; padding: 2px 6px; border-radius: 6px;
  background: rgba(15,23,42,.8); color: #fff; font-size: 0.75rem; font-weight: 600;
`;
