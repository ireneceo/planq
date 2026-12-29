// 관리자 > 사용 통계 > 워크스페이스 — 오늘 접속한 사람(3차 · 2026-12-19, Irene «오늘 접속한 사람 · 접속한 일수 · 현재 접속여부»).
//   서버: GET /api/admin/usage-stats/people?today_only=1 (services/usageAnalytics/people) — 정의는 기존(접속 = usage_daily 줄 · 오늘 = 서울 날짜 · 상태 = online 3분).
//   «지금 접속중» 카드는 그대로 두고(기기·보는 메뉴), 여기는 오늘 들어온 사람 전부 + 지금 상태 점 + 기간 접속일.
//   줄을 누르면 그 워크스페이스 멤버 표(MembersPanel)를 연다 — 새 상세를 만들지 않는다. 1분마다(창이 보일 때만) 새로고침.
import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../../contexts/AuthContext';
import { useDur } from './charts';
import { Dot } from './OnlineCard';
import type { PeopleData } from './peopleTypes';
import { Card, CardTitle, Dim, ErrLine, Head, HideNarrow, Hint, Muted, NameRow, NameText, Num, RowBtn, Sub, Tag, Tags, TitleRow, Who, excludedKey, scopeQs, type Scope } from './kit';

const REFRESH_MS = 60 * 1000;
const SHOW = 100;
const COLS = 'minmax(0, 2fr) 104px 48px 80px 72px 64px';
const NARROW_COLS = 'minmax(0, 1fr) 72px 60px';

export default function TodayPeople({ days, scope, open, onOpen }: { days: number; scope: Scope; open: number | null; onOpen: (businessId: number) => void }) {
  const { t } = useTranslation('admin');
  const dur = useDur(t);
  const [data, setData] = useState<PeopleData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // 기간이 «오늘» 이면 접속일 칸은 1/1 이라 뜻이 없다 — 7일로 센다
  const span = days <= 1 ? 7 : days;

  const load = useCallback(async () => {
    const r = await apiFetch(`/api/admin/usage-stats/people?today_only=1&days=${span}${scopeQs(scope)}`);
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.success) { setErr(j?.message || `HTTP ${r.status}`); return; }
    setData(j.data); setErr(null);
  }, [span, scope]);
  useEffect(() => {
    void load();
    const id = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, REFRESH_MS);
    const onVis = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, [load]);

  const pf = (p: string) => t(`usageStats.platform.${p}`, { defaultValue: p }) as string;
  const rows = data?.people.slice(0, SHOW) || [];
  const off = data ? data.counts.today - data.counts.active - data.counts.idle : 0;
  return (
    <Card data-testid="us-today">
      <TitleRow>
        <CardTitle>
          {t('usageStats.today.title')}
          {data && <Count data-testid="us-today-count">{t('usageStats.today.count', { count: data.counts.today })}</Count>}
          {data && data.counts.today > 0 && <Sum>{t('usageStats.today.summary', { active: data.counts.active, idle: data.counts.idle, off })}</Sum>}
        </CardTitle>
      </TitleRow>
      <Hint>{t('usageStats.today.hint')}</Hint>
      {!!data?.counts.excluded_today && <Hint data-testid="us-today-excluded"><b>{t('usageStats.today.excludedToday', { n: data.counts.excluded_today })}</b></Hint>}
      {err && <ErrLine>{err}</ErrLine>}
      {!data ? <Dim>{t('usageStats.loading')}</Dim> : rows.length === 0 ? <Dim>{t('usageStats.today.none')}</Dim> : (
        <>
          <Head $cols={COLS} $narrow={NARROW_COLS}>
            <span>{t('usageStats.today.colPerson')}</span>
            <HideNarrow>{t('usageStats.today.colSpan')}</HideNarrow>
            <HideNarrow><Num as="span">{t('usageStats.today.colVisits')}</Num></HideNarrow>
            <Num as="span">{t('usageStats.today.colActive')}</Num>
            <Num as="span">{t('usageStats.today.colDays')}</Num>
            <HideNarrow><Num as="span">{t('usageStats.today.colDays7')}</Num></HideNarrow>
          </Head>
          {rows.map((p) => (
            <RowBtn key={`${p.business_id}:${p.user_id}`} type="button" $cols={COLS} $narrow={NARROW_COLS} $on={open === p.business_id}
              onClick={() => onOpen(p.business_id)} data-testid={`us-today-row-${p.business_id}-${p.user_id}`}>
              <Who>
                <NameRow title={`${t(`usageStats.online.${p.state}`)} · ${p.name || ''}`}>
                  <NameText><Dot $s={p.state} />{p.name || t('usageStats.members.noName', { id: p.user_id })}</NameText>
                  {(p.role || p.excluded) && (
                    <Tags>
                      {p.role && <Tag>{t(`usageStats.role.${p.role}`, { defaultValue: p.role })}</Tag>}
                      {p.excluded && <Tag>{t(excludedKey(p.excluded))}</Tag>}
                    </Tags>
                  )}
                </NameRow>
                <Sub>
                  {p.ws_name || t('usageStats.unnamed', { id: p.business_id })}
                  {p.today?.platforms.length ? ` · ${p.today.platforms.map(pf).join('·')}` : ''}
                </Sub>
              </Who>
              <HideNarrow><Sub as="span" style={{ color: '#334155' }}>{p.today ? `${p.today.first_local || '—'} ~ ${p.today.last_local || '—'}` : '—'}</Sub></HideNarrow>
              <HideNarrow><Num as="div">{p.today?.visits ?? 0}</Num></HideNarrow>
              <Num>{p.today?.active_seconds == null ? <Muted>{t('usageStats.active.beforeShort')}</Muted> : dur(p.today.active_seconds)}</Num>
              <Num>{t('usageStats.today.daysOf', { n: p.days_active, days: data.days })}</Num>
              <HideNarrow><Num as="div">{t('usageStats.today.days7Of', { n: p.days_7 })}</Num></HideNarrow>
            </RowBtn>
          ))}
          {data.counts.rows > data.counts.today && <Hint style={{ marginTop: 8 }} data-testid="us-today-rows-split">{t('usageStats.today.rowsSplit', { rows: data.counts.rows, people: data.counts.today })}</Hint>}
          {data.people.length > SHOW && <Hint style={{ marginTop: 8 }}>{t('usageStats.today.more', { count: data.people.length - SHOW })}</Hint>}
        </>
      )}
    </Card>
  );
}

const Count = styled.span`margin-left: 8px; font-weight: 700; color: #0f766e;`;
const Sum = styled.span`margin-left: 8px; font-weight: 500; color: #475569;`;
