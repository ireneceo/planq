import { useEffect, useState } from 'react';
import { wikiImageSrc } from '../../utils/wikiImageSrc';
import { renderInlineBold } from '../../utils/inlineBold';
import { useLocation, useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import WikiFrame from './WikiFrame';
import { useImageLightbox } from '../../components/Common/ImageLightbox';
import { fetchWikiArticle, wikiLang, type WikiArticleDetail, type WikiBlock } from '../../services/wiki';
import { mediaPhone } from '../../theme/breakpoints';
import { useAuth } from '../../contexts/AuthContext';
import { useHelpReturn } from './useHelpReturn';
import { useMarketingVideos } from '../../hooks/useMarketingVideos';
import { GuideRelated } from '../../components/Landing/RelatedLinks';
import { useNoindex } from '../../hooks/useNoindex';
import { isNativeApp } from '../../services/native';
import YouTubeLite from '../../components/Common/YouTubeLite';

export default function WikiArticlePage() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  // /en/… 로 들어온 사람은 글 사이를 오가도 /en 을 잃지 않는다(한국어 주소로 떨어지면 검색 짝이 깨진다 — DirectoryPage 와 같은 규칙)
  const { pathname: enPath } = useLocation();
  const pre = enPath === '/en' || enPath.startsWith('/en/') ? '/en' : '';
  const { t, i18n } = useTranslation('wiki');
  const { open: openLightbox, lightbox } = useImageLightbox();
  // 워크스페이스(Q helper·우측 하단)에서 연 탭이면 «뒤로» 는 있던 곳으로 — 공개 목록으로 튕기지 않는다
  const helpReturn = useHelpReturn();
  // 위키 본문은 비회원에게 완전 공개다. 다만 '화면 열기'는 로그인해야 닿는 앱 화면으로 점프하므로
  // 비회원에겐 아예 숨긴다 (로그인 벽 문구를 띄우지 않는다 — Irene 결정).
  const { user, isLoading: authLoading } = useAuth();

  // 본문은 서버가 요청 언어로 골라 준다 — 언어가 바뀌면 다시 읽어야 제목·본문이 바뀐다
  const lang = wikiLang(i18n.language);
  const [article, setArticle] = useState<WikiArticleDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<number | null>(null);
  useNoindex(status === 404);

  useEffect(() => {
    // 인증이 해소되기 전에 fetch 하면 visibility='authenticated' 문서가 401 로 떨어진다.
    // 로그인한 사용자가 주소창으로 직접 열거나 새로고침할 때 "로그인이 필요합니다" 가 뜨던 원인.
    // 게스트(user=null)는 authLoading 이 끝난 뒤 그대로 진행 — public 문서는 정상 조회된다.
    if (authLoading) return;
    let alive = true;
    setLoading(true); setStatus(null);
    fetchWikiArticle(slug)
      .then((a) => { if (alive) setArticle(a); })
      .catch((e: Error & { status?: number }) => { if (alive) setStatus(e.status || 500); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [slug, authLoading, user?.id, lang]);
  // 이 글의 기능 영상(docs/SNS_MARKETING_STRATEGY.md §3.8-2) — 카테고리 slug = 기능 key 일 때만 서버가 공개 영상을 준다(기능이 아니면 빈 목록 → 상자 없음).
  //   설명 영상(가로) + 쇼츠 1편. 새 공개 표면 없음 — 카테고리 머리 영상과 같은 공개 API.
  const featureKey = article?.category?.slug || '';
  const { videos: featVideos } = useMarketingVideos({ feature: featureKey, enabled: !!featureKey });
  const featExplainer = featVideos.find((v) => v.feature_key === featureKey && v.variant === 'explainer') || null;
  const featShort = featVideos.find((v) => v.feature_key === featureKey && v.variant === 'short') || null;
  // 릴리즈노트 발행 스크립트가 2026-09-26 전까지 언어 없는 `text` 로 썼다(#432 — 열면 빈 글).
  //   서버(seoArtifacts·wikiSearch)는 이미 `text_${lang} || text` 로 읽는다 — 화면도 같은 규칙.
  const blockText = (b: WikiBlock) => (lang === 'en' ? b.text_en : b.text_ko) || b.text_ko || b.text_en || b.text || '';
  const blockCaption = (b: WikiBlock) => (lang === 'en' ? b.caption_en : b.caption_ko) || b.caption_ko || b.caption_en || '';

  return (
    <WikiFrame title={t('page.title')} narrow>
      <Back data-testid="wiki-article-back" onClick={() => { if (!helpReturn.back()) navigate(`${pre}/guide`); }}>
        ← {helpReturn.backLeavesHelp ? t('article.backToWork') : t('article.back')}
      </Back>

      {loading ? (
        <Muted>{t('page.loading')}</Muted>
      ) : status === 401 ? (
        <Muted>{t('article.loginRequired')}</Muted>
      ) : status || !article ? (
        <Muted>{t('article.notFound')}</Muted>
      ) : (
        <Wrap>
          {article.category && <Eyebrow>{article.category.title}</Eyebrow>}
          <Title>{article.title}</Title>
          {article.summary && <Lead>{article.summary}</Lead>}
          {article.linked_route && !authLoading && user && (
            <OpenScreen onClick={() => navigate(article.linked_route as string)}>
              {t('article.openScreen')} →
            </OpenScreen>
          )}

          <Body>
            {(() => {
              // 이미지 블록 클릭 시 확대 라이트박스 (전체 이미지 갤러리로 묶음)
              const imgs = (article.body || []).filter(b => b.type === 'image' && wikiImageSrc(b))
                .map(b => ({ src: wikiImageSrc(b) as string, alt: blockCaption(b) }));
              // 단계 번호는 **이어지는 단계 묶음 안에서** 1부터 센다 — 블록 순번(i+1)을 쓰면
              //   앞에 문단·제목이 있을 때 첫 단계가 «4» 로 시작했다.
              let stepNo = 0;
              return (article.body || []).map((b, i) => {
                stepNo = b.type === 'step' ? stepNo + 1 : 0;
                if (b.type === 'heading') return <H3 key={i}>{renderInlineBold(blockText(b))}</H3>;
                if (b.type === 'callout') return <Callout key={i}>{renderInlineBold(blockText(b))}</Callout>;
                if (b.type === 'step') return <Step key={i}><span>{stepNo}</span><p>{renderInlineBold(blockText(b))}</p></Step>;
                if (b.type === 'image') {
                  const cap = blockCaption(b);
                  const src = wikiImageSrc(b);
                  return src ? (
                    <Figure key={i}>
                      <ImgBtn type="button" onClick={() => openLightbox(imgs, Math.max(0, imgs.findIndex(x => x.src === src)))}
                        title={t('article.zoom', { defaultValue: '클릭하여 확대' }) as string}>
                        <img src={src} alt={cap} loading="lazy" />
                      </ImgBtn>
                      {cap && <figcaption>{cap}</figcaption>}
                    </Figure>
                  ) : null;
                }
                return <P key={i}>{renderInlineBold(blockText(b))}</P>;
              });
            })()}
          </Body>
          {lightbox}

          {(featExplainer || featShort) && (
            <FeatureVideos data-testid="wiki-article-videos" aria-label={t('article.featureVideos') as string}>
              <FeatureVideosHead>{t('article.featureVideos')}</FeatureVideosHead>
              <FeatureVideosRow $both={!!(featExplainer && featShort)}>
                {featExplainer && <YouTubeLite video={featExplainer} />}
                {featShort && <ShortBox><YouTubeLite video={featShort} compact /></ShortBox>}
              </FeatureVideosRow>
            </FeatureVideos>
          )}

          {article.related && article.related.length > 0 && (
            <Related>
              <RelatedHead>{t('article.related')}</RelatedHead>
              <RelatedList>
                {article.related.map((r) => (
                  <RelatedItem key={r.id} onClick={() => navigate(`${pre}/guide/a/${r.slug}`)}>
                    <span>{r.title}</span>
                    {r.summary && <small>{r.summary}</small>}
                  </RelatedItem>
                ))}
              </RelatedList>
            </Related>
          )}
          {/* 검색으로 도움말에 바로 들어온 사람에게 제품을 보여 주는 길 — 쓰는 사람(로그인)과 폰 앱에는 안 보인다 */}
          {!authLoading && !user && !isNativeApp() && <GuideRelated category={article.category?.slug || ''} />}
        </Wrap>
      )}
    </WikiFrame>
  );
}

const Back = styled.button`
  border: 0; background: none; color: #64748b; font-size: 0.8125rem; font-weight: 600; cursor: pointer; padding: 0 0 16px;
  &:hover { color: #F43F5E; }
`;
const Wrap = styled.article` max-width: 760px; `;
const Eyebrow = styled.div` font-size: 0.75rem; font-weight: 700; color: #F43F5E; margin-bottom: 8px; `;
const Title = styled.h1` font-size: 1.625rem; font-weight: 800; color: #0f172a; margin: 0 0 10px; line-height: 1.3; `;
const Lead = styled.p` font-size: 0.9375rem; color: #475569; line-height: 1.6; margin: 0 0 18px; `;
const OpenScreen = styled.button`
  border: 1px solid #F43F5E; background: #fff; color: #F43F5E; font-size: 0.8125rem; font-weight: 700; border-radius: 8px;
  padding: 9px 16px; cursor: pointer; margin-bottom: 24px;
  &:hover { background: #FFF1F2; }
`;
const Body = styled.div` display: flex; flex-direction: column; gap: 14px; `;
const H3 = styled.h3` font-size: 1.0625rem; font-weight: 700; color: #0f172a; margin: 12px 0 0; `;
const P = styled.p` font-size: 0.9375rem; color: #334155; line-height: 1.7; margin: 0; `;
const Callout = styled.div`
  background: #FFF7ED; border-left: 3px solid #fb923c; border-radius: 0 8px 8px 0; padding: 12px 16px;
  font-size: 0.875rem; color: #7c2d12; line-height: 1.6;
`;
const Step = styled.div`
  display: flex; gap: 12px; align-items: flex-start;
  span { flex-shrink: 0; width: 24px; height: 24px; border-radius: 999px; background: #F43F5E; color: #fff; font-size: 0.8125rem; font-weight: 700; display: flex; align-items: center; justify-content: center; }
  p { margin: 0; font-size: 0.9375rem; color: #334155; line-height: 1.6; padding-top: 1px; }
`;
const Figure = styled.figure`
  margin: 8px 0; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden;
  img { display: block; width: 100%; height: auto; }
  figcaption { font-size: 0.75rem; color: #94a3b8; padding: 8px 12px; }
`;
const ImgBtn = styled.button` display: block; width: 100%; padding: 0; border: none; background: none; cursor: zoom-in; `;
const FeatureVideos = styled.section` margin-top: 32px; border-top: 1px solid #e2e8f0; padding-top: 20px; `;
const FeatureVideosHead = styled.h4` font-size: 0.875rem; font-weight: 700; color: #0f172a; margin: 0 0 12px; `;
const FeatureVideosRow = styled.div<{ $both: boolean }>`
  display: grid; gap: 16px; align-items: start;
  grid-template-columns: ${(p) => (p.$both ? 'minmax(0, 1fr) 200px' : 'minmax(0, 1fr)')};
  ${mediaPhone} { grid-template-columns: minmax(0, 1fr); }
`;
const ShortBox = styled.div` width: 100%; max-width: 240px; ${mediaPhone} { margin: 0 auto; } `;
const Related = styled.section` margin-top: 36px; border-top: 1px solid #e2e8f0; padding-top: 20px; `;
const RelatedHead = styled.h4` font-size: 0.875rem; font-weight: 700; color: #0f172a; margin: 0 0 12px; `;
const RelatedList = styled.div`
  display: grid; grid-template-columns: 1fr 1fr; gap: 10px;
  ${mediaPhone} { grid-template-columns: 1fr; }
`;
const RelatedItem = styled.button`
  text-align: left; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; cursor: pointer;
  display: flex; flex-direction: column; gap: 3px;
  span { font-size: 0.875rem; font-weight: 600; color: #0f172a; }
  small { font-size: 0.75rem; color: #94a3b8; line-height: 1.4; }
  &:hover { border-color: #F43F5E; }
`;
const Muted = styled.div` color: #94a3b8; font-size: 0.875rem; padding: 40px 0; text-align: center; `;
