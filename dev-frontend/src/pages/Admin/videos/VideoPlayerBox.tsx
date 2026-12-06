// 영상 공방 — 완성본 한 개(가로/세로) 재생·받기. 관리자 전용 주소라 누를 때만 blob 으로 받는다(목록을 열 때 수십 MB 를 미리 받지 않게).
import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { fetchVideoBlobUrl, downloadVideo, type VideoOutput } from './videoApi';
import { SecondaryBtn } from './videoForm';

export default function VideoPlayerBox({ output, fileName }: { output: VideoOutput; fileName: string }) {
  const { t } = useTranslation('admin');
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(false);
  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);

  const play = async () => {
    if (loading || src) return;
    setLoading(true); setErr(false);
    try { setSrc(await fetchVideoBlobUrl(output.url)); } catch { setErr(true); } finally { setLoading(false); }
  };
  const portrait = output.aspect === 'portrait';

  return (
    <Wrap $portrait={portrait}>
      <Frame $portrait={portrait}>
        {src ? <video src={src} controls autoPlay playsInline /> : (
          <PlayBtn type="button" onClick={() => { void play(); }} disabled={loading} aria-label={t('video.player.play') as string}>
            {loading ? t('video.player.loading') : '▶'}
          </PlayBtn>
        )}
      </Frame>
      <Cap>
        {t(`video.aspect.${output.aspect}`)} · {t('video.player.secs', { n: Math.round(output.seconds || 0) })} · {(output.bytes / 1048576).toFixed(1)}MB
      </Cap>
      {err && <Cap $err>{t('video.player.failed')}</Cap>}
      <SecondaryBtn type="button" onClick={() => { void downloadVideo(output.url, fileName).catch(() => setErr(true)); }}>{t('video.player.download')}</SecondaryBtn>
    </Wrap>
  );
}

const Wrap = styled.div<{ $portrait: boolean }>`display: flex; flex-direction: column; gap: 6px; width: ${(p) => (p.$portrait ? '150px' : '100%')}; max-width: 100%;`;
const Frame = styled.div<{ $portrait: boolean }>`
  position: relative; width: 100%; aspect-ratio: ${(p) => (p.$portrait ? '9 / 16' : '16 / 9')}; border-radius: 8px; overflow: hidden; background: #0F172A;
  video { width: 100%; height: 100%; object-fit: contain; background: #000; }
`;
const PlayBtn = styled.button`
  position: absolute; inset: 0; border: 0; background: rgba(15,23,42,.85); color: #fff; font-size: 1.5rem; cursor: pointer;
  &:hover:not(:disabled) { background: rgba(13,148,136,.85); }
  &:disabled { font-size: 0.8125rem; cursor: default; }
`;
const Cap = styled.div<{ $err?: boolean }>`font-size: 0.75rem; color: ${(p) => (p.$err ? '#BE123C' : '#64748B')};`;
