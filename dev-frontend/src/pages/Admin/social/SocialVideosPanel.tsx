// SNS 발송 > «영상» 칸 — 공개 영상마다 채널별 게시물(링크=발행이 만든 kind=video · DEMO_VIDEO_DESIGN §20.5 · §21.4).
//   게시물 한 장은 글 게시물과 같은 SocialPostCard 를 그대로 쓴다(본문 자동저장·승인·취소·게시함 표시 — 상태 전이는 서버 한 문).
//   계정이 연결되지 않은 자동 채널은 사람이 직접 올린다 → manual(원고 복사·mp4 받기·게시함 표시).
import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import EmptyState from '../../../components/Common/EmptyState';
import { useVisibilityRefresh } from '../../../hooks/useVisibilityRefresh';
import { onSocket } from '../../../services/socket';
import { formatDay } from '../../../utils/dateFormat';
import SocialPostCard from './SocialPostCard';
import { SOCIAL_API, socialCall, type TestAccountFor, type SocialAccount, type SocialChannel, type SocialPost, type SocialVideoRow } from './socialApi';

interface Props {
  channels: SocialChannel[];
  accounts: SocialAccount[];
  testAccountFor: TestAccountFor;
  onError: (code: string) => void;
  onCount: (n: number) => void;
}

export default function SocialVideosPanel({ channels, accounts, testAccountFor, onError, onCount }: Props) {
  const { t } = useTranslation('admin');
  const [rows, setRows] = useState<SocialVideoRow[] | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await socialCall<SocialVideoRow[]>(`${SOCIAL_API}/videos`);
      setRows(list); onCount(list.length);
    } catch (e) { onError((e as Error).message); }
  }, [onError, onCount]);
  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = onSocket('social:changed', () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void load(); }, 250);
    });
    return () => { off(); if (timer) clearTimeout(timer); };
  }, [load]);

  const order = channels.map((c) => c.provider);
  const maxOf = (p: SocialPost) => channels.find((c) => c.provider === p.provider)?.max_chars || 3000;
  const connected = (p: SocialPost) => accounts.some((a) => a.provider === p.provider && (a.lang || 'ko') === (p.lang || 'ko') && a.status === 'active');
  const onPostChanged = (p: SocialPost) => {
    setRows((rs) => (rs ? rs.map((v) => (v.id === p.marketing_video_id
      ? { ...v, posts: v.posts.map((x) => (x.id === p.id ? { ...x, ...p } : x)) } : v)) : rs));
  };

  if (!rows) return <Dim>{t('social.loading')}</Dim>;
  if (rows.length === 0) return <EmptyState title={t('social.video.emptyTitle') as string} description={t('social.video.emptyDesc') as string} />;

  return (
    <List>
      {rows.map((v) => {
        // 유튜브 올리기 게시물은 여기서 뺀다 — 그 결과는 영상 공방 상세 «채널 결과» 에서 본다(SNS_AUTOPILOT §6)
        const posts = v.posts.filter((p) => p.provider !== 'youtube').sort((a, b) => order.indexOf(a.provider) - order.indexOf(b.provider));
        return (
          <VideoBlock key={v.id} data-testid={`social-video-${v.id}`}>
            <VideoHead>
              <a href={`https://www.youtube.com/watch?v=${v.youtube_video_id}`} target="_blank" rel="noopener noreferrer"
                aria-label={t('social.video.openYoutube', { title: v.title_ko }) as string}>
                <Thumb src={v.thumbnail_url} alt="" loading="lazy" $portrait={v.aspect === 'portrait'} />
              </a>
              <HeadMain>
                <Title>{v.title_ko}</Title>
                <Meta>
                  {v.variant && <Chip>{t(`social.video.variant.${v.variant}`, { defaultValue: v.variant })}</Chip>}
                  {v.feature_key && <Chip>{v.feature_key}</Chip>}
                  <Chip $muted={!v.published}>{v.published ? t('social.video.published') : t('social.video.unpublished')}</Chip>
                  {v.published_at && <span>{formatDay(v.published_at)}</span>}
                </Meta>
              </HeadMain>
            </VideoHead>
            {posts.length === 0 ? (
              <Dim>{t('social.video.noPosts')}</Dim>
            ) : (
              <Posts>
                {posts.map((p) => (
                  <SocialPostCard key={p.id} post={p} maxChars={maxOf(p)} slug={`video-${v.id}`}
                    manual={p.mode !== 'semi' && !connected(p)} testAccount={testAccountFor(p.provider, p.lang || 'ko')}
                    onChanged={onPostChanged} onError={onError} />
                ))}
              </Posts>
            )}
          </VideoBlock>
        );
      })}
    </List>
  );
}

const Dim = styled.div`color: #94A3B8; font-size: 0.8125rem; padding: 16px 0;`;
const List = styled.div`display: flex; flex-direction: column; gap: 16px;`;
const VideoBlock = styled.section`border: 1px solid #E2E8F0; border-radius: 12px; background: #fff; padding: 14px; display: flex; flex-direction: column; gap: 12px;`;
const VideoHead = styled.div`display: flex; gap: 14px; align-items: flex-start; @media (max-width: 640px) { gap: 10px; }`;
const Thumb = styled.img<{ $portrait: boolean }>`
  flex: none; display: block; object-fit: cover; border-radius: 8px; border: 1px solid #E2E8F0; background: #0F172A;
  width: ${(p) => (p.$portrait ? '72px' : '152px')}; aspect-ratio: ${(p) => (p.$portrait ? '9 / 16' : '16 / 9')};
  @media (max-width: 640px) { width: ${(p) => (p.$portrait ? '56px' : '104px')}; }
`;
const HeadMain = styled.div`flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 6px;`;
const Title = styled.h3`margin: 0; font-size: 0.9375rem; font-weight: 700; color: #0F172A; line-height: 1.4; overflow-wrap: anywhere;`;
const Meta = styled.div`display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 0.75rem; color: #64748B;`;
const Chip = styled.span<{ $muted?: boolean }>`
  padding: 1px 8px; border-radius: 999px; font-size: 0.75rem;
  background: ${(p) => (p.$muted ? '#F1F5F9' : '#CCFBF1')}; color: ${(p) => (p.$muted ? '#94A3B8' : '#0F766E')};
`;
const Posts = styled.div`display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; @media (max-width: 640px) { grid-template-columns: 1fr; }`;
