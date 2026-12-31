// 관리자 > 사용 통계 > 멤버 한 사람의 날별 — 처음~마지막 신호 · 방문 · 기기 · 활동 시간 · 24칸 시간 띠(2026-12-16 · 설계 문서 «2차»).
//   서버: GET /api/admin/usage-stats/workspaces/:id/members/:uid (activity.memberDays) — 시각·숫자만.
//   «처음 ~ 마지막» 은 그 사이 내내 쓴 것이 아니다 — 쓴 만큼은 «활동 시간» 이다(안내문에 적는다).
import { useCallback, useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../../contexts/AuthContext';
import { HourBand, useDur } from './charts';
import { CardTitle, DeviceList, Dim, ErrLine, Head, HideNarrow, Hint, LinkBtn, Muted, Num, Row, Sub, TitleRow } from './kit';

interface DayRow { date: string; first_at: string; last_at: string; first_local: string; last_local: string; visits: number; platforms: string[]; active_tracked: boolean; active_seconds: number; hours: number[] }
interface Data { days: number; since: string; timezone: string; active_time_from: string; rows: DayRow[] }

const COLS = '64px 120px 48px minmax(0, 0.8fr) 84px minmax(160px, 2fr)';
const NARROW_COLS = '56px minmax(0, 1fr) 72px';

export default function MemberDays({ businessId, userId, days, name, onClose }: { businessId: number; userId: number; days: number; name: string; onClose: () => void }) {
  const { t } = useTranslation('admin');
  const dur = useDur(t);
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await apiFetch(`/api/admin/usage-stats/workspaces/${businessId}/members/${userId}?days=${Math.min(90, days)}`);
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.success) { setErr(j?.message || `HTTP ${r.status}`); return; }
    setData(j.data); setErr(null);
  }, [businessId, userId, days]);
  useEffect(() => { setData(null); void load(); }, [load]);

  // 띠 색의 최댓값은 이 사람 기간 전체에서 하나(날끼리 비교되게)
  const max = useMemo(() => Math.max(0, ...(data?.rows || []).flatMap((r) => r.hours)), [data]);
  const pf = (p: string) => t(`usageStats.platform.${p}`, { defaultValue: p }) as string;

  return (
    <Box data-testid="us-member-days">
      <TitleRow>
        <CardTitle>{t('usageStats.days.title', { name })}</CardTitle>
        <LinkBtn type="button" onClick={onClose}>{t('usageStats.days.close')}</LinkBtn>
      </TitleRow>
      <Hint>{t('usageStats.days.hint')} {t('usageStats.active.hint')}{data?.timezone && <> ({data.timezone})</>}</Hint>
      {err && <ErrLine>{err}</ErrLine>}
      {!data ? <Dim>{t('usageStats.loading')}</Dim> : data.rows.length === 0 ? <Dim>{t('usageStats.days.empty')}</Dim> : (
        <>
          <Head $cols={COLS} $narrow={NARROW_COLS}>
            <span>{t('usageStats.days.colDate')}</span>
            <span>{t('usageStats.days.colSpan')}</span>
            <HideNarrow><Num as="span">{t('usageStats.days.colVisits')}</Num></HideNarrow>
            <HideNarrow>{t('usageStats.days.colDevice')}</HideNarrow>
            <Num as="span">{t('usageStats.days.colActive')}</Num>
            <HideNarrow>{t('usageStats.days.colHours')}</HideNarrow>
          </Head>
          {data.rows.map((r) => (
            <Row key={r.date} $cols={COLS} $narrow={NARROW_COLS} data-testid={`us-day-${r.date}`}>
              <span>{r.date.slice(5)}</span>
              <Sub as="span" style={{ color: '#334155' }}>{r.first_local} ~ {r.last_local}</Sub>
              <HideNarrow><Num as="div">{r.visits}</Num></HideNarrow>
              <HideNarrow><DeviceList data-testid="us-day-devices">{r.platforms.map((p) => <span key={p}>{pf(p)}</span>)}</DeviceList></HideNarrow>
              <Num>{r.active_tracked ? dur(r.active_seconds) : <Muted>{t('usageStats.active.beforeShort')}</Muted>}</Num>
              <HideNarrow>{r.active_tracked
                ? <HourBand values={r.hours} max={max} label={(h, v) => t('usageStats.days.hourTitle', { h, v: dur(v) }) as string} />
                : <Muted>—</Muted>}</HideNarrow>
            </Row>
          ))}
        </>
      )}
    </Box>
  );
}

const Box = styled.div`margin: 12px 0 4px; padding: 12px 14px; border: 1px solid #ccfbf1; background: #f8fffe; border-radius: 10px;`;
