// 관리자 > 사용 통계 > 워크스페이스 한 곳의 멤버별 — 접속·기기·단계·AI 비율 + 메뉴 이용 표(메뉴 × 사람).
//   서버: GET /api/admin/usage-stats/workspaces/:id (report.workspaceMembers) — 업무·대화·문서의 제목·내용은 오지 않는다.
//   메뉴 칸: 시행일 전 = «기록 전» · 그 메뉴 권한이 없으면 «해당 없음» · 있으면 «이용한 날(열기 횟수)».
//   2차(2026-12-16): 이름 옆 접속 점(지금 접속중 자료 — OnlineCard 가 받은 것) · 하루 평균 활동 시간 · 24칸 시간 띠 · 줄을 누르면 날별(MemberDays).
import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../../contexts/AuthContext';
import { useTimeFormat } from '../../../hooks/useTimeFormat';
import { useVisibilityRefresh } from '../../../hooks/useVisibilityRefresh';
import { Card, CardTitle, DeviceList, Dim, ErrLine, Head, HideNarrow, Hint, LinkBtn, Muted, NameRow, NameText, Num, RowBtn, Sub, Tag, Tags, TitleRow, Who, beforeActive, n, pct } from './kit';
import { HourBand, useDur } from './charts';
import { Dot, type OnlineData } from './OnlineCard';
import MemberDays from './MemberDays';

interface MenuCell { allowed: boolean; days: number; opens: number }
interface Member {
  user_id: number; name: string | null; role: string; joined_at: string | null; platform_admin?: boolean;
  active_days: number; visits: number; last_seen_at: string | null;
  platforms: Array<{ platform: string; days: number }>;
  menus: Record<string, MenuCell>;
  did: Array<{ key: string; stage: number; done: boolean | null }>;
  stage_current: number | null;
  ai: { ai: number; denom: number; ratio: number | null };
  active_seconds: number; active_days_since: number; avg_active_seconds: number | null; hours: number[];
}
interface Data {
  business_id: number; name: string | null; created_at: string; deleted: boolean; days: number; since: string; invites_pending: number;
  menu_keys: string[]; menu_tracking_from: string; menu_tracking_on: boolean; menu_recorded_days: number; ai_work_from: string; active_time_from: string; members: Member[];
}

const COLS = 'minmax(0, 1.6fr) 56px 56px 84px minmax(0, 1fr) 84px 56px 56px';
const NARROW_COLS = 'minmax(0, 1fr) 48px 72px 48px';

export default function MembersPanel({ businessId, days, online, onClose }: { businessId: number; days: number; online: OnlineData | null; onClose: () => void }) {
  const { t } = useTranslation('admin');
  const tf = useTimeFormat();   // 날짜는 보는 사람 시간대로(서버 값은 UTC 시각)
  const day = (s: string | null) => (s ? tf.formatDate(s) : '—');
  const { t: td } = useTranslation('dashboard');
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const dur = useDur(t);
  const here = online?.workspaces.find((w) => w.business_id === businessId);
  const stateOf = (uid: number) => here?.people.find((p) => p.user_id === uid)?.state || 'off';

  const load = useCallback(async () => {
    const r = await apiFetch(`/api/admin/usage-stats/workspaces/${businessId}?days=${days}`);
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.success) { setErr(j?.message || `HTTP ${r.status}`); return; }
    setData(j.data); setErr(null);
  }, [businessId, days]);
  useEffect(() => { setData(null); void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });

  const roleLabel = (r: string) => t(`usageStats.role.${r}`, { defaultValue: r }) as string;
  const platformLabel = (p: string) => t(`usageStats.platform.${p}`, { defaultValue: p }) as string;
  const cell = (c: MenuCell | undefined, on: boolean) => {
    if (!c || !c.allowed) return <CellText $muted>{t('usageStats.members.notApplicable')}</CellText>;
    if (!on) return <CellText $muted>{t('usageStats.members.beforeTracking')}</CellText>;
    if (!c.days) return <CellText $zero>0</CellText>;
    return <CellText>{n(c.days)}<small>({n(c.opens)})</small></CellText>;
  };

  return (
    <Card data-testid="us-members">
      <TitleRow>
        <CardTitle>{data ? t('usageStats.members.title', { name: data.name || t('usageStats.unnamed', { id: businessId }) }) : t('usageStats.loading')}</CardTitle>
        <LinkBtn type="button" onClick={onClose}>{t('usageStats.members.close')}</LinkBtn>
      </TitleRow>
      {err && <ErrLine>{err}</ErrLine>}
      {!data ? <Dim>{t('usageStats.loading')}</Dim> : (
        <>
          <Hint>
            {t('usageStats.members.hint', { days: data.days })} · {t('usageStats.active.hint')}
            {beforeActive(data.active_time_from) && <> {t('usageStats.active.before', { date: data.active_time_from })}</>}
            {data.invites_pending > 0 && <> · {t('usageStats.members.pending', { count: data.invites_pending })}</>}
          </Hint>
          <Head $cols={COLS} $narrow={NARROW_COLS}>
            <span>{t('usageStats.members.colPerson')}</span>
            <Num as="span">{t('usageStats.members.colDays')}</Num>
            <HideNarrow><Num as="span">{t('usageStats.members.colVisits')}</Num></HideNarrow>
            <HideNarrow><Num as="span">{t('usageStats.members.colLast')}</Num></HideNarrow>
            <HideNarrow>{t('usageStats.members.colPlatform')}</HideNarrow>
            <Num as="span">{t('usageStats.members.colActive')}</Num>
            <HideNarrow><Num as="span">{t('usageStats.members.colStage')}</Num></HideNarrow>
            <Num as="span">{t('usageStats.members.colAi')}</Num>
          </Head>
          {data.members.length === 0 ? <Dim>{t('usageStats.members.empty')}</Dim> : data.members.map((m) => {
            const todo = m.did.filter((s) => s.done === false);
            return (
              <RowBtn key={m.user_id} type="button" $cols={COLS} $narrow={NARROW_COLS} $on={pick === m.user_id}
                onClick={() => setPick(pick === m.user_id ? null : m.user_id)} data-testid={`us-member-row-${m.user_id}`}>
                <Who>
                  <NameRow title={`${m.name || ''} · ${t(`usageStats.online.${stateOf(m.user_id)}`)}`}>
                    <NameText>
                      <Dot $s={stateOf(m.user_id)} data-testid={`us-member-dot-${m.user_id}`} data-state={stateOf(m.user_id)} />
                      {m.name || t('usageStats.members.noName', { id: m.user_id })}
                    </NameText>
                    <Tags>
                      <Tag>{roleLabel(m.role)}</Tag>
                      {m.platform_admin && <Tag title={t('usageStats.excludedWhy.platform_admin') as string} data-testid={`us-member-admin-${m.user_id}`}>{t('usageStats.members.adminTag')}</Tag>}
                    </Tags>
                  </NameRow>
                  <Sub title={todo.map((s) => td(`onboarding.step.${s.key}.label`)).join(', ')}>
                    {todo.length ? t('usageStats.members.todo', { list: todo.slice(0, 3).map((s) => td(`onboarding.step.${s.key}.label`)).join(', '), count: todo.length })
                      : t('usageStats.members.allDone')}
                  </Sub>
                  {m.active_seconds > 0 && (
                    <BandWrap><HourBand values={m.hours} height={6}
                      label={(h, v) => t('usageStats.days.hourTitle', { h, v: dur(v) }) as string} /></BandWrap>
                  )}
                </Who>
                <Num>{n(m.active_days)}</Num>
                <HideNarrow><Num as="div">{n(m.visits)}</Num></HideNarrow>
                <HideNarrow><Num as="div">{day(m.last_seen_at)}</Num></HideNarrow>
                <HideNarrow><DeviceList data-testid={`us-member-devices-${m.user_id}`}>{m.platforms.length ? m.platforms.map((p) => <span key={p.platform}>{platformLabel(p.platform)} {p.days}</span>) : '—'}</DeviceList></HideNarrow>
                <Num title={t('usageStats.members.activeTitle', { total: dur(m.active_seconds), days: m.active_days_since }) as string}>
                  {m.active_days_since ? dur(m.avg_active_seconds) : beforeActive(data.active_time_from) ? <Muted>{t('usageStats.active.beforeShort')}</Muted> : '—'}
                </Num>
                <HideNarrow><Num as="div">{m.stage_current === null ? '—' : m.stage_current}</Num></HideNarrow>
                <Num title={t('usageStats.members.aiTitle', { ai: m.ai.ai, total: m.ai.denom }) as string}>{pct(m.ai.ratio)}</Num>
              </RowBtn>
            );
          })}

          {pick !== null && (
            <MemberDays businessId={businessId} userId={pick} days={days}
              name={data.members.find((m) => m.user_id === pick)?.name || t('usageStats.members.noName', { id: pick }) as string}
              onClose={() => setPick(null)} />
          )}

          <MenuTitle>{t('usageStats.members.menuTitle')}</MenuTitle>
          <Hint data-testid="us-menu-hint">{data.menu_tracking_on ? t('usageStats.members.menuHint', { recorded: data.menu_recorded_days, days: data.days, from: data.menu_tracking_from }) : t('usageStats.members.menuHintBefore', { date: data.menu_tracking_from })}</Hint>
          {data.members.length > 0 && (
            <Scroll data-testid="us-menu-grid">
              <Grid $cols={data.menu_keys.length}>
                <GridHead>{t('usageStats.members.colPerson')}</GridHead>
                {data.menu_keys.map((k) => <GridHead key={k} title={t(`usageStats.menu.${k}`) as string}>{t(`usageStats.menu.${k}`)}</GridHead>)}
                {data.members.map((m) => [
                  <GridName key={`n${m.user_id}`} title={m.name || ''}>{m.name || t('usageStats.members.noName', { id: m.user_id })}</GridName>,
                  ...data.menu_keys.map((k) => (
                    <GridCell key={`${m.user_id}-${k}`}
                      title={data.menu_tracking_on && m.menus[k]?.allowed ? t('usageStats.members.menuCellTitle', { used: m.menus[k].days, recorded: data.menu_recorded_days, opens: m.menus[k].opens }) as string : undefined}>
                      {cell(m.menus[k], data.menu_tracking_on)}
                    </GridCell>
                  )),
                ])}
              </Grid>
            </Scroll>
          )}
        </>
      )}
    </Card>
  );
}

const MenuTitle = styled(CardTitle)`margin: 16px 0 4px;`;
const Scroll = styled.div`overflow-x: auto; border: 1px solid #f1f5f9; border-radius: 8px;`;
const Grid = styled.div<{ $cols: number }>`display: grid; grid-template-columns: 120px repeat(${(p) => p.$cols}, minmax(64px, 1fr)); min-width: max-content;`;
const GridHead = styled.div`position: sticky; top: 0; padding: 6px 8px; font-size: 0.6875rem; color: #64748b; background: #f8fafc; border-bottom: 1px solid #e2e8f0;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: center; &:first-child { text-align: left; position: sticky; left: 0; z-index: 1; }`;
const GridName = styled.div`position: sticky; left: 0; background: #fff; padding: 6px 8px; font-size: 0.75rem; color: #334155; border-bottom: 1px solid #f1f5f9;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
const GridCell = styled.div`padding: 6px 8px; border-bottom: 1px solid #f1f5f9; text-align: center;`;
const CellText = styled.span<{ $muted?: boolean; $zero?: boolean }>`font-size: 0.75rem; font-variant-numeric: tabular-nums; white-space: nowrap;
  color: ${(p) => (p.$muted ? '#cbd5e1' : p.$zero ? '#f59e0b' : '#0f172a')}; font-weight: ${(p) => (p.$muted || p.$zero ? 400 : 600)};
  small { margin-left: 2px; font-size: 0.625rem; color: #94a3b8; font-weight: 400; }`;
const BandWrap = styled.div`margin-top: 4px; max-width: 220px;`;
