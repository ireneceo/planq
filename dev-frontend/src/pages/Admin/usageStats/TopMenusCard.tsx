// 관리자 > 사용 통계 > 메뉴별 사용량 맨 위 «많이 연 메뉴»(2026-12-30 Irene «어느 메뉴들을 많이 쓰는지도 중요해»).
//   서버: GET /menus 의 top_menus(services/usageAnalytics/menuVolume.topMenus). 열기는 메뉴끼리 단위가 같아 몫을 낸다 — 만든 것·손댄 것과는 합치지 않는다.
//   모바일·PC 고르기는 그 기기에서 연 것만의 순위. 기기를 모르는 열기는 몇 회인지 적는다.
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { SegmentedToggle, SegmentedBtn } from '../../../components/Common/segmentedToggle';
import { ONE } from './charts';
import { BarSeg, BarTrack, Card, CardTitle, Dim, Head, HideNarrow, Hint, Key, Num, Row, SmallNum, TitleRow, n, pct } from './kit';

type View = 'all' | 'mobile' | 'pc';
const VIEWS: View[] = ['all', 'mobile', 'pc'];
interface TopRow { menu: string; opens: number; people: number; share: number | null; people_rate: number | null }
export interface TopMenus { split_from: string | null; unknown_opens: number; views: Record<View, { opens: number; people: number; rows: TopRow[] }> }
const COLS = '24px 112px minmax(0, 1fr) 72px 88px 64px';
const NARROW_COLS = '20px minmax(0, 1fr) 64px 64px 56px';

export default function TopMenusCard({ data, from }: { data: TopMenus; from: string }) {
  const { t } = useTranslation('admin');
  const [view, setView] = useState<View>('all');
  const v = data.views[view];
  const max = Math.max(1, ...v.rows.map((r) => r.opens));
  return (
    <Card data-testid="us-top-menus">
      <TitleRow>
        <CardTitle>{t('usageStats.topMenus.title')}</CardTitle>
        <SegmentedToggle role="group" aria-label={t('usageStats.topMenus.viewLabel') as string}>
          {VIEWS.map((k) => (
            <SegmentedBtn key={k} type="button" $active={view === k} aria-pressed={view === k} onClick={() => setView(k)} data-testid={`us-top-${k}`}>
              {t(`usageStats.topMenus.${k}`)}
            </SegmentedBtn>
          ))}
        </SegmentedToggle>
      </TitleRow>
      <Hint>{t('usageStats.topMenus.hint', { from })}</Hint>
      {view !== 'all' && (
        <Hint data-testid="us-top-split">
          {data.split_from ? t('usageStats.topMenus.split', { date: data.split_from }) : t('usageStats.devices.notYet')}
          {data.unknown_opens > 0 && <> {t('usageStats.topMenus.unknown', { n: n(data.unknown_opens) })}</>}
        </Hint>
      )}
      {v.rows.length === 0 ? <Dim>{t('usageStats.topMenus.none')}</Dim> : (
        <>
          <Head $cols={COLS} $narrow={NARROW_COLS}>
            <span>#</span><span>{t('usageStats.menus.colMenu')}</span><HideNarrow />
            <Num as="span">{t('usageStats.topMenus.colOpens')}</Num>
            <Num as="span">{t('usageStats.topMenus.colPeople')}</Num>
            <Num as="span">{t('usageStats.topMenus.colShare')}</Num>
          </Head>
          {v.rows.map((r, i) => (
            <Row key={r.menu} $cols={COLS} $narrow={NARROW_COLS} data-testid={`us-top-row-${r.menu}`}>
              <Rank>{i + 1}</Rank>
              <Key>{t(`usageStats.menu.${r.menu}`, { defaultValue: r.menu })}</Key>
              <HideNarrow><BarTrack><BarSeg $c={ONE} $w={(r.opens / max) * 100} /></BarTrack></HideNarrow>
              <Num $strong>{n(r.opens)}</Num>
              <Num>{n(r.people)}{r.people_rate !== null && <SmallNum>{pct(r.people_rate)}</SmallNum>}</Num>
              <Num>{pct(r.share)}</Num>
            </Row>
          ))}
        </>
      )}
    </Card>
  );
}

const Rank = styled.span`font-size: 0.75rem; color: #94a3b8; font-variant-numeric: tabular-nums;`;
