// 관리자 > 사용 통계 — 지금 접속중(2026-12-16 · 설계 문서 «2차» 3 · Fable).
//   서버: GET /api/admin/usage-stats/online (services/usageAnalytics/activity.onlineNow — 메모리 · 저장 안 함).
//   접속중 = 3분 안 입력 · 자리 비움 = 창은 열렸는데 3분 넘게 입력 없음. 1분마다 새로고침(창이 보일 때만).
//   onData — 멤버 표가 같은 자료로 사람 옆 점을 그린다(두 번 부르지 않는다).
import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../../contexts/AuthContext';
import { useTimeFormat } from '../../../hooks/useTimeFormat';
import { Card, CardTitle, Dim, ErrLine, Hint, NameRow, NameText, Tag, Tags, TitleRow, excludedKey } from './kit';

export type OnlineState = 'active' | 'idle';
export interface OnlinePerson { user_id: number; name: string | null; role: string | null; state: OnlineState; platforms: Array<{ platform: string; state: OnlineState }>; last_active_at: string | null; menu: string | null; excluded?: string | null }
export interface OnlineWs { business_id: number; name: string | null; excluded: string | null; active: number; idle: number; people: OnlinePerson[] }
export interface OnlineData { at: string; window_seconds: number; active: number; idle: number; workspaces: OnlineWs[] }

const REFRESH_MS = 60 * 1000;

export default function OnlineCard({ onData }: { onData?: (d: OnlineData) => void }) {
  const { t } = useTranslation('admin');
  const tf = useTimeFormat();
  const [data, setData] = useState<OnlineData | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await apiFetch('/api/admin/usage-stats/online');
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.success) { setErr(j?.message || `HTTP ${r.status}`); return; }
    setData(j.data); setErr(null); onData?.(j.data);
  }, [onData]);
  useEffect(() => {
    void load();
    const id = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, REFRESH_MS);
    const onVis = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, [load]);

  const pf = (p: string) => t(`usageStats.platform.${p}`, { defaultValue: p }) as string;
  return (
    <Card data-testid="us-online">
      <TitleRow>
        <CardTitle><Dot $s="active" />{t('usageStats.online.title')}{data && <Count>{t('usageStats.online.summary', { active: data.active, idle: data.idle })}</Count>}</CardTitle>
        {data && <Hint as="span" style={{ margin: 0 }}>{t('usageStats.online.updated', { time: tf.formatTime(data.at) })}</Hint>}
      </TitleRow>
      <Hint>{t('usageStats.online.hint')}</Hint>
      {err && <ErrLine>{err}</ErrLine>}
      {!data ? <Dim>{t('usageStats.loading')}</Dim> : data.workspaces.length === 0 ? <Dim>{t('usageStats.online.none')}</Dim> : (
        <List>
          {data.workspaces.map((w) => (
            <Ws key={w.business_id} data-testid={`us-online-ws-${w.business_id}`}>
              <WsName title={w.name || ''}>
                <NameText>{w.name || t('usageStats.unnamed', { id: w.business_id })}</NameText>
                {w.excluded && <Tags><Tag>{t(excludedKey(w.excluded))}</Tag></Tags>}
                <WsCount>{t('usageStats.online.wsCount', { active: w.active, idle: w.idle })}</WsCount>
              </WsName>
              <People>
                {w.people.map((p) => (
                  <Chip key={p.user_id} data-testid={`us-online-person-${p.user_id}`}
                    title={[
                      t(`usageStats.online.${p.state}`),
                      p.platforms.map((x) => `${pf(x.platform)}(${t(`usageStats.online.${x.state}`)})`).join(', '),
                      p.last_active_at ? t('usageStats.online.lastActive', { time: tf.formatTime(p.last_active_at) }) : '',
                      p.menu ? t('usageStats.online.menuNow', { menu: t(`usageStats.menu.${p.menu}`) }) : '',
                    ].filter(Boolean).join(' · ')}>
                    <Dot $s={p.state} />
                    <ChipName>{p.name || t('usageStats.members.noName', { id: p.user_id })}</ChipName>
                    {p.excluded && <Tag title={t(`usageStats.excludedWhy.${p.excluded}`, { defaultValue: '' }) as string}>{t(excludedKey(p.excluded))}</Tag>}
                    <ChipSub>{p.platforms.map((x) => pf(x.platform)).join('·')}{p.menu ? ` · ${t(`usageStats.menu.${p.menu}`)}` : ''}</ChipSub>
                  </Chip>
                ))}
              </People>
            </Ws>
          ))}
        </List>
      )}
    </Card>
  );
}

export const Dot = styled.span<{ $s: OnlineState | 'off' }>`display: inline-block; width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; margin-right: 6px; vertical-align: middle;
  background: ${(p) => (p.$s === 'active' ? '#16a34a' : p.$s === 'idle' ? '#f59e0b' : '#cbd5e1')};
  box-shadow: ${(p) => (p.$s === 'active' ? '0 0 0 3px #dcfce7' : 'none')};`;
const Count = styled.span`margin-left: 8px; font-weight: 500; color: #475569;`;
const List = styled.div`display: flex; flex-direction: column; gap: 10px;`;
const Ws = styled.div`display: flex; flex-direction: column; gap: 6px; padding-bottom: 10px; border-bottom: 1px solid #f1f5f9; &:last-child { border-bottom: none; padding-bottom: 0; }`;
const WsName = styled(NameRow)`font-size: 0.8125rem; font-weight: 600;`;
const WsCount = styled.span`font-size: 0.6875rem; font-weight: 400; color: #94a3b8; white-space: nowrap;`;
const People = styled.div`display: flex; flex-wrap: wrap; gap: 6px;`;
const Chip = styled.span`display: inline-flex; align-items: center; max-width: 100%; padding: 4px 10px; border: 1px solid #e2e8f0; border-radius: 999px; background: #fff; font-size: 0.75rem; min-width: 0;
  > ${Tag} { flex-shrink: 0; white-space: nowrap; }`;
const ChipName = styled.span`min-width: 0; color: #0f172a; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
const ChipSub = styled.span`margin-left: 6px; color: #94a3b8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
