// 관리자 > 사용 통계 > 한눈에 아래 «기기별 사용»(2026-12-30 Irene «모바일은 안뜨는데 … 디바이스별로도 사용률 따로»).
//   서버: GET /trend 의 devices(services/usageAnalytics/devices.deviceUsage) — 정의 docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «5차»(Fable 설계가 정본).
//   사용률 = 그 기기로 한 번이라도 온 사람 ÷ 전체 사람(둘 다 쓰는 사람이 있어 합이 100% 를 넘을 수 있다) · 막대 네 칸은 합이 전체 사람.
//   구분이 시작되기 전 창이면 숫자 대신 «언제부터» 만 — 옛 기록은 나눌 수 없다.
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { LegendRow } from './charts';
import { BarSeg, BarTrack, Card, CardTitle, Dim, Head, Hint, Key, Muted, Num, Row, SmallNum, Stat, StatLabel, StatNum, Stats, TitleRow, n, pct } from './kit';

export const GROUP_COLOR: Record<string, string> = { mobile: '#257de0', pc: '#00b894', unknown: '#cbd5e1' };
const BOTH_COLOR = '#f47230';
export interface Devices {
  split_from: string | null; from: string | null; days_counted: number;
  people?: { total: number; mobile: number; pc: number; both: number; mobile_only: number; pc_only: number; unknown: number };
  rate_hidden?: 'few' | 'unknown' | null; mobile_rate?: number | null; pc_rate?: number | null;
  platforms?: Array<{ platform: string; group: string; people: number; visits: number; share: number | null }>;
  today?: { mobile: number; pc: number };
}
const COLS = 'minmax(0, 1fr) 72px 72px 88px';
const NARROW_COLS = 'minmax(0, 1fr) 40px 40px 52px'; // 폰 — 기기 이름이 잘리지 않게

export default function DeviceCard({ data }: { data: Devices }) {
  const { t } = useTranslation('admin');
  const p = data.people;
  const seg = p ? [
    { key: 'mobile_only', v: p.mobile_only, c: GROUP_COLOR.mobile },
    { key: 'both', v: p.both, c: BOTH_COLOR },
    { key: 'pc_only', v: p.pc_only, c: GROUP_COLOR.pc },
    { key: 'unknown', v: p.unknown, c: GROUP_COLOR.unknown },
  ] : [];
  return (
    <Card data-testid="us-devices">
      <TitleRow><CardTitle>{t('usageStats.devices.title')}</CardTitle></TitleRow>
      <Hint>
        {data.split_from ? t('usageStats.devices.from', { date: data.split_from }) : t('usageStats.devices.notYet')} {t('usageStats.devices.phoneNote')}
      </Hint>
      {!p ? <Dim data-testid="us-devices-before">{t('usageStats.devices.before')}</Dim> : p.total === 0 ? <Dim>{t('usageStats.devices.none')}</Dim> : (
        <>
          <Stats>
            <Stat data-testid="us-devices-mobile">
              <StatNum>{t('usageStats.devices.people', { n: n(p.mobile) })}<Rate>{pct(data.mobile_rate)}</Rate></StatNum>
              <StatLabel>{t('usageStats.devices.mobile')}</StatLabel>
              <SmallNum>{t('usageStats.devices.today', { n: data.today?.mobile ?? 0 })}</SmallNum>
            </Stat>
            <Stat data-testid="us-devices-pc">
              <StatNum>{t('usageStats.devices.people', { n: n(p.pc) })}<Rate>{pct(data.pc_rate)}</Rate></StatNum>
              <StatLabel>{t('usageStats.devices.pc')}</StatLabel>
              <SmallNum>{t('usageStats.devices.today', { n: data.today?.pc ?? 0 })}</SmallNum>
            </Stat>
          </Stats>
          <Hint>{t('usageStats.devices.rateHint', { total: p.total, days: data.days_counted })}{data.rate_hidden && <> {t(`usageStats.devices.hidden_${data.rate_hidden}`)}</>}</Hint>
          <BarTrack data-testid="us-devices-bar">{seg.map((s) => <BarSeg key={s.key} $c={s.c} $w={(s.v / p.total) * 100} />)}</BarTrack>
          <LegendWrap><LegendRow items={seg.map((s) => ({ color: s.c, label: `${t(`usageStats.devices.${s.key}`)} ${n(s.v)}` }))} /></LegendWrap>
          <Head $cols={COLS} $narrow={NARROW_COLS}>
            <span>{t('usageStats.devices.colKind')}</span>
            <Num as="span">{t('usageStats.devices.colPeople')}</Num>
            <Num as="span">{t('usageStats.devices.colVisits')}</Num>
            <Num as="span">{t('usageStats.devices.colShare')}</Num>
          </Head>
          {(data.platforms || []).filter((x) => x.visits > 0 || x.people > 0 || x.group !== 'unknown').map((x) => (
            <Row key={x.platform} $cols={COLS} $narrow={NARROW_COLS} data-testid={`us-device-${x.platform}`}>
              <Key $muted={x.people === 0}><Sw $c={GROUP_COLOR[x.group]} />{t(`usageStats.platform.${x.platform}`, { defaultValue: x.platform })}</Key>
              <Num>{x.people ? n(x.people) : <Muted>0</Muted>}</Num>
              <Num>{x.visits ? n(x.visits) : <Muted>0</Muted>}</Num>
              <Num>{pct(x.share)}</Num>
            </Row>
          ))}
        </>
      )}
    </Card>
  );
}

const Rate = styled.small`margin-left: 8px; font-size: 0.875rem; font-weight: 600; color: #0f766e;`;
const LegendWrap = styled.div`margin: 8px 0 12px;`;
const Sw = styled.span<{ $c: string }>`display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-right: 6px; background: ${(p) => p.$c};`;
