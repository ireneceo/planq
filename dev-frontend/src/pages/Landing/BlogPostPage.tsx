// KNOWLEDGE_LOOP 축3 — 랜딩 블로그 글 상세 (/blog/:slug). 소스 = Q위키 발행분.
// 블록 렌더는 WikiArticlePage 와 같은 구조 (heading/text/step/callout/image), 랜딩 톤(teal).
import { useEffect, useState } from 'react';
import { wikiImageSrc } from '../../utils/wikiImageSrc';
import { renderInlineBold } from '../../utils/inlineBold';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { PublicLink as Link } from '../../components/Landing/PublicLink';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useNoEnglishVersion } from '../../hooks/useLanguagePair';
import LandingLayout from '../../components/Landing/LandingLayout';
import type { BlogPostCard } from './BlogPage';
import YouTubeLite from '../../components/Common/YouTubeLite';
import { useMarketingVideos, pickFeatureVideo, type MarketingVideo } from '../../hooks/useMarketingVideos';
import { ArticleRelated } from '../../components/Landing/RelatedLinks';
import { useNoindex } from '../../hooks/useNoindex';
import { LT } from '../../components/Landing/landingType';

interface BlogBlock {
  type: 'heading' | 'text' | 'step' | 'callout' | 'image';
  text_ko?: string; text_en?: string; text?: string;
  caption_ko?: string; caption_en?: string;
  file_id?: number;
  src?: string;      // 정적 도식(/wiki-img/…) — utils/wikiImageSrc
}
interface BlogPostDetail extends BlogPostCard {
  body_ko?: BlogBlock[] | null;
  body_en?: BlogBlock[] | null;
  /** 영상 자동 글(guide-video) — 글 머리에 그린다(DEMO_VIDEO_DESIGN §21.8 차단 1) */
  video?: MarketingVideo | null;
  /** 이 글과 관련된 기능(≤2) — 영상이 없을 때 글 끝 «이 기능 영상으로 보기» 카드 */
  feature_keys?: string[];
}

/** 글 끝 «이 기능 영상으로 보기» — 관련 기능 순서대로 설명 영상 우선, 없으면 쇼츠. 하나도 없으면 아무것도 안 그린다. */
const FeatureVideoCard: React.FC<{ keys: string[] }> = ({ keys }) => {
  const { t } = useTranslation('landing');
  const { videos } = useMarketingVideos({ feature: keys, enabled: keys.length > 0 });
  const video = keys.map((k) => pickFeatureVideo(videos, k, 'explainer')).find(Boolean) || null;
  if (!video) return null;
  return (
    <FeatureVideo data-testid="blog-feature-video">
      <FeatureVideoTitle>{t('blogPost.featureVideo', '이 기능 영상으로 보기')}</FeatureVideoTitle>
      <FeatureVideoName>{video.title}</FeatureVideoName>
      <YouTubeLite video={video} />
    </FeatureVideo>
  );
};

const BlogPostPage: React.FC = () => {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  // /en/… 로 들어온 사람은 글 사이를 오가도 /en 을 잃지 않는다(한국어 주소로 떨어지면 검색 짝이 깨진다 — DirectoryPage 와 같은 규칙)
  const { pathname: enPath } = useLocation();
  const pre = enPath === '/en' || enPath.startsWith('/en/') ? '/en' : '';
  const { t, i18n } = useTranslation('landing');
  const [post, setPost] = useState<BlogPostDetail | null>(null);
  const [status, setStatus] = useState<'loading' | 'ok' | 'notfound'>('loading');
  const [gone, setGone] = useState(false);   // 서버가 «없는 글» 이라고 답했을 때만 — 연결 실패로 멀쩡한 글을 검색에서 빼지 않는다
  useNoindex(gone);

  const lang = (i18n.language || 'ko').slice(0, 2) === 'en' ? 'en' : 'ko';

  useEffect(() => {
    let alive = true;
    setStatus('loading'); setGone(false);
    fetch(`/api/blog/posts/${encodeURIComponent(slug)}?lang=${lang}`) // lang = 영상 제목 언어(본문은 두 언어 다 온다)
      .then((r) => { if (alive && r.status === 404) setGone(true); return r.json(); })
      .then((j) => {
        if (!alive) return;
        if (j.success) { setPost(j.data); setStatus('ok'); } else setStatus('notfound');
      })
      .catch(() => { if (alive) setStatus('notfound'); });
    return () => { alive = false; };
  }, [slug, lang]);

  useNoEnglishVersion(status === 'ok' && !(post?.title_en && post.body_en?.length));   // 영어 본문이 없는 글 — EN 은 영어 목록으로

  // SEO — 제목/설명 meta (랜딩 공개 페이지)
  useEffect(() => {
    if (!post) return;
    const title = (lang === 'en' ? post.title_en : post.title_ko) || post.title_ko;
    const desc = (lang === 'en' ? post.summary_en : post.summary_ko) || post.summary_ko || '';
    const prevTitle = document.title;
    document.title = `${title} | PlanQ`;
    let meta = document.querySelector('meta[name="description"]') as HTMLMetaElement | null;
    const prevDesc = meta?.content;
    if (desc) {
      if (!meta) { meta = document.createElement('meta'); meta.name = 'description'; document.head.appendChild(meta); }
      meta.content = String(desc);
    }
    return () => {
      document.title = prevTitle;
      if (meta && prevDesc !== undefined) meta.content = prevDesc;
    };
  }, [post, lang]);

  const blocks: BlogBlock[] = (lang === 'en' ? post?.body_en : post?.body_ko) || post?.body_ko || post?.body_en || [];
  // 릴리즈노트 발행 스크립트가 2026-09-26 전까지 언어 없는 `text` 로 썼다(#432 — 열면 빈 글).
  //   서버(seoArtifacts·wikiSearch)는 이미 `text_${lang} || text` 로 읽는다 — 화면도 같은 규칙.
  const blockText = (b: BlogBlock) => (lang === 'en' ? b.text_en : b.text_ko) || b.text_ko || b.text_en || b.text || '';
  let stepNo = 0;

  return (
    <LandingLayout transparentTop={false}>
      <ArticleSection aria-busy={status === 'loading'}>
        <Container>
          <Back type="button" onClick={() => navigate(`${pre}/insights`)}>← {t('blogPost.back', '인사이트 목록으로')}</Back>
          {status === 'loading' ? (
            <Muted>{t('blogPost.loading', '불러오는 중…')}</Muted>
          ) : status === 'notfound' || !post ? (
            <Muted>{t('blogPost.notFound', '글을 찾을 수 없습니다.')}</Muted>
          ) : (
            <ArticleWrap>
              {post.blog_category && <Eyebrow>{t(`blogPage.categories.${post.blog_category}`, post.blog_category)}</Eyebrow>}
              <Title>{(lang === 'en' ? post.title_en : post.title_ko) || post.title_ko}</Title>
              <Meta>
                <span>{new Date(post.published_at).toLocaleDateString(lang === 'en' ? 'en-US' : 'ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })}</span>
                {post.est_minutes ? <span>· {t('blogPage.readMinutes', '{{n}}분', { n: post.est_minutes })}</span> : null}
              </Meta>
              {((lang === 'en' ? post.summary_en : post.summary_ko) || post.summary_ko) && (
                <Lead>{(lang === 'en' ? post.summary_en : post.summary_ko) || post.summary_ko}</Lead>
              )}
              {post.video && <HeadVideo><YouTubeLite video={post.video} /></HeadVideo>}
              <Body>
                {blocks.map((b, i) => {
                  if (b.type === 'heading') { stepNo = 0; return <H3 key={i}>{renderInlineBold(blockText(b))}</H3>; }
                  if (b.type === 'callout') return <Callout key={i}>{renderInlineBold(blockText(b))}</Callout>;
                  if (b.type === 'step') { stepNo += 1; return <Step key={i}><span>{stepNo}</span><p>{renderInlineBold(blockText(b))}</p></Step>; }
                  if (b.type === 'image' && wikiImageSrc(b)) {
                    const cap = (lang === 'en' ? b.caption_en : b.caption_ko) || b.caption_ko || '';
                    return (
                      <Figure key={i}>
                        <img src={wikiImageSrc(b) || ''} alt={cap} loading="lazy" />
                        {cap && <figcaption>{cap}</figcaption>}
                      </Figure>
                    );
                  }
                  return <P key={i}>{renderInlineBold(blockText(b))}</P>;
                })}
              </Body>
              {!post.video && post.feature_keys && post.feature_keys.length > 0 && <FeatureVideoCard keys={post.feature_keys} />}
              <ArticleRelated slug={post.slug} />
              <CtaBand>
                <CtaTitle>{t('blogPost.ctaTitle', '읽는 것보다 써 보는 게 빠릅니다')}</CtaTitle>
                <CtaBtn to="/register">{t('blogPage.cta.btn', '무료로 시작하기')}</CtaBtn>
              </CtaBand>
            </ArticleWrap>
          )}
        </Container>
      </ArticleSection>
    </LandingLayout>
  );
};

export default BlogPostPage;

// ─── styled ───
const Container = styled.div`max-width: 760px; margin: 0 auto; padding: 0 24px; @media (max-width: 640px) { padding: 0 16px; }`;
const ArticleSection = styled.section`padding: 110px 0 80px; background: #FFFFFF;`;
const Back = styled.button`
  border: 0; background: none; color: #475569; ${LT.small} font-weight: 600; cursor: pointer; padding: 0 0 20px;
  &:hover { color: #0D9488; }
`;
const ArticleWrap = styled.article``;
const Eyebrow = styled.div`
  font-family: 'Outfit', sans-serif;
  ${LT.small} font-weight: 600; color: #0D9488; letter-spacing: 1.5px; margin-bottom: 10px; text-transform: uppercase;
`;
const Title = styled.h1`${LT.section} font-weight: 700; color: #0F172A; line-height: 1.35; margin: 0 0 12px; word-break: keep-all; `;
const Meta = styled.div`display: flex; gap: 5px; ${LT.small} color: #64748B; margin-bottom: 18px;`;
const Lead = styled.p`${LT.lead} color: #475569; line-height: 1.7; margin: 0 0 28px; word-break: keep-all;`;
const Body = styled.div`display: flex; flex-direction: column; gap: 16px;`;
const H3 = styled.h3`${LT.cardLg} font-weight: 700; color: #0F172A; margin: 18px 0 0;`;
const P = styled.p`${LT.lead} color: #334155; line-height: 1.8; margin: 0;`;
const Callout = styled.div`
  background: #F0FDFA; border-left: 3px solid #14B8A6; border-radius: 0 8px 8px 0; padding: 14px 18px;
  ${LT.body} color: #134E4A; line-height: 1.7;
`;
const Step = styled.div`
  display: flex; gap: 12px; align-items: flex-start;
  span { flex-shrink: 0; width: 26px; height: 26px; border-radius: 999px; background: #14B8A6; color: #fff; ${LT.small} font-weight: 700; display: flex; align-items: center; justify-content: center; }
  p { margin: 0; ${LT.lead} color: #334155; line-height: 1.7; padding-top: 2px; }
`;
const Figure = styled.figure`
  margin: 8px 0; border: 1px solid #E2E8F0; border-radius: 12px; overflow: hidden;
  img { display: block; width: 100%; height: auto; }
  figcaption { ${LT.small} color: #64748B; padding: 8px 12px; }
`;
const HeadVideo = styled.div`margin: 0 0 28px;`;
const FeatureVideo = styled.section`
  margin-top: 40px; padding: 20px; border: 1px solid #E2E8F0; border-radius: 16px; background: #F8FAFC;
  display: flex; flex-direction: column; gap: 8px;
`;
const FeatureVideoTitle = styled.h2`margin: 0; ${LT.small} font-weight: 700; color: #0D9488; letter-spacing: 0.5px;`;
const FeatureVideoName = styled.p`margin: 0 0 6px; ${LT.card} font-weight: 700; color: #0F172A; line-height: 1.4; word-break: keep-all;`;
const Muted = styled.div`color: #64748B; ${LT.small} padding: 60px 0; text-align: center;`;
const CtaBand = styled.div`
  margin-top: 48px; padding: 36px 28px; border-radius: 16px; text-align: center;
  background: linear-gradient(160deg, #0F172A 0%, #134E4A 100%);
  display: flex; flex-direction: column; align-items: center; gap: 16px;
`;
const CtaTitle = styled.h2`${LT.cardLg} font-weight: 700; color: #FFFFFF; margin: 0; word-break: keep-all;`;
const CtaBtn = styled(Link)`
  padding: 13px 36px; border-radius: 999px; background: #14B8A6; color: #FFFFFF;
  ${LT.body} font-weight: 500; text-decoration: none;
  &:hover { background: #0D9488; }
`;
