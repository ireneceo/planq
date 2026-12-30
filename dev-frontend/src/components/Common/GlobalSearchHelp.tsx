// 통합 검색 안의 도움말 (2026-12-30, Irene «도움말을 바로 바로 봐야 하는데 고객이 못찾아 … 검색창에서도»)
//   · HelpFindRow — 맨 위 한 줄. 누르면 도움말 창(PlanQ 사용법)이 검색어를 들고 열린다. 결과가 없어도 늘 있다.
//   · 기본 내보내기 — 제목·요약이 맞는 도움말 글 최대 3개(내 자료 뒤).
// ★ 글자마다 서버 검색(/api/wiki/articles?q=)을 부르지 않는다 — 부를 때마다 AI 임베딩 비용이 들고 뜻이 먼 글까지 많이 온다.
//   창이 열릴 때 목록을 한 번 받아 여기서 글자로 견준다.
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchWikiArticles, wikiLang, type WikiArticleSummary } from '../../services/wiki';
import { useChromeLocation } from '../../hooks/useChromeNav';
import { openHelp } from '../../utils/cueAsk';
import { uiPublicPath } from '../../utils/uiPublicPath';
import { withHelpReturn } from '../../utils/helpReturn';
import HighlightText from './HighlightText';
import { GroupTitle, Hit, TypeBadge, HitMain, HitTitle, HitSub } from './globalSearchRows';

const MAX_HITS = 3;
const HELP_COLOR = '#0F766E';

export const HelpFindRow: React.FC<{ query: string; onClose: () => void }> = ({ query, onClose }) => {
  const { t } = useTranslation('layout');
  const q = query.trim();
  return (
    <Hit type="button" data-testid="gsearch-help-all" onClick={() => { onClose(); openHelp(q); }}>
      <TypeBadge $color={HELP_COLOR}>{t('nav.helpShort')}</TypeBadge>
      <HitMain><HitTitle>{q ? t('nav.helpFind', { q }) : t('nav.helpOpen')}</HitTitle></HitMain>
    </Hit>
  );
};

/** 낱말이 모두 들어 있는 글만 — 제목에 다 있는 글을 먼저. */
function matchArticles(list: WikiArticleSummary[], query: string): WikiArticleSummary[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const has = (s: string) => words.every((w) => s.includes(w));
  const inTitle: WikiArticleSummary[] = [];
  const inSummary: WikiArticleSummary[] = [];
  for (const a of list) {
    const title = a.title.toLowerCase();
    if (has(title)) inTitle.push(a);
    else if (has(`${title} ${(a.summary || '').toLowerCase()}`)) inSummary.push(a);
  }
  return [...inTitle, ...inSummary].slice(0, MAX_HITS);
}

const GlobalSearchHelp: React.FC<{ query: string }> = ({ query }) => {
  const { t, i18n } = useTranslation('layout');
  const loc = useChromeLocation();
  const lang = wikiLang(i18n.language);
  const [articles, setArticles] = useState<WikiArticleSummary[]>([]);
  useEffect(() => {
    let alive = true;
    // 못 받으면 글 목록만 없다 — 위의 «도움말에서 찾기» 줄은 그대로 열린다.
    fetchWikiArticles({ limit: 200 }).then((r) => { if (alive) setArticles(r.data); }).catch(() => { if (alive) setArticles([]); });
    return () => { alive = false; };
  }, [lang]);
  const hits = useMemo(() => matchArticles(articles, query), [articles, query]);
  if (hits.length === 0) return null;
  // 도움말 글은 새 탭 — 하던 화면을 덮지 않는다(CueHelpDrawer.openWikiPath 와 같은 방식)
  const openArticle = (slug: string) => {
    window.open(withHelpReturn(uiPublicPath(`/guide/a/${slug}`), `${loc.pathname}${loc.search || ''}`), '_blank', 'noopener');
  };
  return (
    <>
      <GroupTitle>{t('nav.helpShort')}</GroupTitle>
      {hits.map((a) => (
        <Hit key={a.id} type="button" data-testid="gsearch-help-hit" onClick={() => openArticle(a.slug)}>
          <TypeBadge $color={HELP_COLOR}>{t('nav.helpShort')}</TypeBadge>
          <HitMain>
            <HitTitle><HighlightText text={a.title} query={query} /></HitTitle>
            {a.summary && <HitSub><HighlightText text={a.summary} query={query} /></HitSub>}
          </HitMain>
        </Hit>
      ))}
    </>
  );
};

export default GlobalSearchHelp;
