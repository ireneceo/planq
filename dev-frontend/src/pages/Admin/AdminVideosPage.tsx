// 플랫폼 관리자 > 영상 공방 (2026-12-06) — 기능 소개·쇼츠 영상 계획표 → 작업자 제작 → 유튜브 링크 대기 → 발행.
//   서버 dev-backend/routes/admin_videos.js · 설계 docs/DEMO_VIDEO_DESIGN.md §20.9(D′2 화면) · §21(전 기능 일괄).
//   Irene 12-06: «우리 영상편집하는 기능 어디에 있어? 지금 플랫폼관리에서 메뉴 어디서든 볼 수가 없어» — 화면이 없던 것.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PageShell from '../../components/Layout/PageShell';
import EmptyState from '../../components/Common/EmptyState';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { listRowTitleCss } from '../../theme/tokens';
import { formatDay } from '../../utils/dateFormat';
import { onSocket } from '../../services/socket';
import { VIDEO_API, videoCall, jsonInit, type VideoProject, type VideoSettings, type VideoStatus, type YoutubeLinkState } from './videos/videoApi';
import { SOCIAL_API, socialCall, type SocialAccount, type SocialChannel, type SocialReady } from './social/socialApi';
import VideoYoutubeUpload from './videos/VideoYoutubeUpload';
import VideoRequestDrawer from './videos/VideoRequestDrawer';
import VideoProjectDrawer from './videos/VideoProjectDrawer';
import VideoBulkPublish from './videos/VideoBulkPublish';
import VideoScheduleDrawer from './videos/VideoScheduleDrawer';
import VideoPlanTools from './videos/VideoPlanTools';
import VideoFlowGuide from './videos/VideoFlowGuide';

type Tab = 'plan' | 'await' | 'review' | 'published';
const TAB_STATUSES: Record<Tab, VideoStatus[]> = {
  plan: ['producing', 'planned'],
  await: ['awaiting_link'],
  review: ['needs_review', 'failed'],
  published: ['published'],
};
const TABS: Tab[] = ['plan', 'await', 'review', 'published'];
const WORKER_FRESH_MS = 3 * 60_000;
const YT_MAX = 40;   // 서버 youtube-upload 한 번에 최대 40편

/** SNS 발송 overview·ready → 영상 공방이 쓰는 유튜브 연결 상태(버튼 비활성 이유 · 확인 창 채널 목록 · 첫 1편 시험) */
function youtubeState(ov: { channels: SocialChannel[]; accounts: SocialAccount[] } | null, rd: SocialReady | null): YoutubeLinkState {
  if (!ov) return { loaded: false, reason: null, connected_channels: [], test_account: null };
  // 영상 계열은 ko 자리만(SNS_LANG_CAROUSEL §2.1 — Irene 결정 1 = A)
  const yt = ov.accounts.filter((a) => a.provider === 'youtube' && (a.lang || 'ko') === 'ko' && a.status === 'active');
  const auto = new Set(ov.channels.filter((c) => c.mode === 'auto' && !c.video_only).map((c) => c.provider));
  const connected = [...new Set(ov.accounts.filter((a) => a.status === 'active' && (a.lang || 'ko') === 'ko' && auto.has(a.provider)).map((a) => a.provider))];
  const ytReady = !!rd?.providers.find((x) => x.provider === 'youtube' && (x.lang || 'ko') === 'ko')?.ready;
  return {
    loaded: true,
    reason: yt.length === 0 ? 'youtube_not_connected' : yt.length > 1 ? 'youtube_many_accounts' : null,
    connected_channels: connected,
    test_account: yt.length === 1 && rd?.publish_enabled && !ytReady ? { id: yt[0].id, name: yt[0].display_name || '' } : null,
  };
}

export default function AdminVideosPage() {
  const { t } = useTranslation('admin');
  const [params, setParams] = useSearchParams();
  const tab: Tab = (TABS as string[]).includes(params.get('tab') || '') ? (params.get('tab') as Tab) : 'plan';
  const openId = Number(params.get('video')) || null;
  const [rows, setRows] = useState<VideoProject[] | null>(null);
  const [settings, setSettings] = useState<VideoSettings | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [moving, setMoving] = useState(false);
  const [social, setSocial] = useState<{ ov: { channels: SocialChannel[]; accounts: SocialAccount[] }; rd: SocialReady } | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, st] = await Promise.all([
        videoCall<VideoProject[]>(`${VIDEO_API}/projects?status=planned,producing,needs_review,failed,awaiting_link,published`),
        videoCall<VideoSettings>(`${VIDEO_API}/settings`),
      ]);
      setRows(list); setSettings(st); setErr(null);
    } catch (e) { setErr((e as Error).message); }
    // 유튜브 연결 상태는 따로 — 실패해도 목록은 보인다(단추만 «확인 중» 으로 남고 서버 409 가 최종 판정)
    try {
      const [ov, rd] = await Promise.all([
        socialCall<{ channels: SocialChannel[]; accounts: SocialAccount[] }>(`${SOCIAL_API}/overview`),
        socialCall<SocialReady>(`${SOCIAL_API}/ready`),
      ]);
      setSocial({ ov, rd });
    } catch { /* 버튼은 loaded:false 로 비활성 — 위 err 줄이 아니라 서버 409 가 이유를 준다 */ }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const reload = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void load(); }, 250);
    };
    const off = onSocket('video:changed', reload);
    // 채널 게시물·유튜브 올리기가 바뀌면 목록 «게시 n/m» 칩·연결 상태가 바뀐다(SNS_AUTOPILOT §6) — 같은 250ms 묶기
    const offSocial = onSocket('social:changed', reload);
    const onRe = () => { void load(); };
    window.addEventListener('socket:reconnected', onRe);
    return () => { off(); offSocial(); window.removeEventListener('socket:reconnected', onRe); if (timer) clearTimeout(timer); };
  }, [load]);
  // 작업자 신호·진행률은 상태 전이가 아니라 소켓이 없다 — 제작 중인 것이 있고 화면이 보일 때만 30초마다
  const producing = (rows || []).some((r) => r.status === 'producing');
  useEffect(() => {
    if (!producing) return undefined;
    const id = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 30_000);
    return () => clearInterval(id);
  }, [producing, load]);

  const setQuery = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) { if (v == null) next.delete(k); else next.set(k, v); }
    setParams(next, { replace: true });
  };
  const openVideo = (id: number) => setQuery({ video: openId === id ? null : String(id) }); // 재클릭 = 닫기

  const byTab = useMemo(() => {
    const out: Record<Tab, VideoProject[]> = { plan: [], await: [], review: [], published: [] };
    for (const r of rows || []) for (const k of TABS) if (TAB_STATUSES[k].includes(r.status)) out[k].push(r);
    out.plan.sort((a, b) => (a.status === b.status ? a.plan_order - b.plan_order || a.id - b.id : a.status === 'producing' ? -1 : 1));
    out.published.sort((a, b) => String(b.published_at || '').localeCompare(String(a.published_at || '')));
    return out;
  }, [rows]);
  const list = byTab[tab];
  const youtube = useMemo(() => youtubeState(social?.ov || null, social?.rd || null), [social]);

  // 계획표 순서 — 위/아래 한 칸(planned 끼리만)
  const move = async (id: number, dir: -1 | 1) => {
    const planned = byTab.plan.filter((r) => r.status === 'planned');
    const i = planned.findIndex((r) => r.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= planned.length || moving) return;
    const ids = planned.map((r) => r.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setMoving(true);
    try { await videoCall(`${VIDEO_API}/projects/reorder`, jsonInit('POST', { ids })); await load(); } catch (e) { setErr((e as Error).message); } finally { setMoving(false); }
  };

  const seen = settings?.worker_seen_at ? new Date(settings.worker_seen_at) : null;
  const workerOn = !!seen && Date.now() - seen.getTime() < WORKER_FRESH_MS;
  const sc = settings?.schedule;
  const why = settings?.now_allows && !settings.now_allows.ok ? settings.now_allows.why : null;
  const nextPlanned = byTab.plan.find((r) => r.status === 'planned');

  return (
    <PageShell
      title={t('video.title') as string}
      count={rows ? list.length : undefined}
      actions={(
        <SegmentedToggle role="tablist">
          {TABS.map((k) => (
            <SegmentedBtn key={k} type="button" role="tab" $active={tab === k} aria-selected={tab === k}
              data-testid={`video-tab-${k}`} onClick={() => setQuery({ tab: k === 'plan' ? null : k, video: null })}>
              {t(`video.tab.${k}`)}{k !== 'plan' && byTab[k].length > 0 ? ` ${byTab[k].length}` : ''}
            </SegmentedBtn>
          ))}
        </SegmentedToggle>
      )}
    >
      <StatusBar data-testid="video-status">
        <Dot $on={workerOn} aria-hidden />
        <span>{workerOn ? t('video.worker.on') : seen ? t('video.worker.lastSeen', { when: formatDay(seen.toISOString()) }) : t('video.worker.never')}</span>
        <Sep aria-hidden>·</Sep>
        <span>
          {sc?.enabled
            ? t('video.schedule.summary', { from: sc.window.from, to: sc.window.to, n: sc.per_day })
            : t('video.schedule.off')}
          {nextPlanned ? ` · ${t('video.schedule.next', { title: nextPlanned.title })}` : ''}
          {why && sc?.enabled ? ` · ${t(`video.schedule.why.${why}`, { defaultValue: why })}` : ''}
        </span>
        <BarBtn type="button" onClick={() => setScheduleOpen(true)} data-testid="video-schedule-open">{t('video.schedule.edit')}</BarBtn>
        <AutoLink to="/admin/social?tab=auto" data-testid="video-auto-link">{t('auto.fromVideos')}</AutoLink>
      </StatusBar>
      {err && <ErrLine role="alert">{t(`video.err.${err}`, { defaultValue: t('video.err.generic', { code: err }) })}</ErrLine>}

      <VideoFlowGuide tab={tab} onTab={(k) => setQuery({ tab: k === 'plan' ? null : k, video: null })}
        stop={nextPlanned && (!sc?.enabled || (why && why !== 'busy')) ? t(`video.schedule.why.${sc?.enabled ? why : 'disabled'}`, { defaultValue: why || '' }) : null}
        onSchedule={() => setScheduleOpen(true)}
        counts={{ plan: byTab.plan.length, await: byTab.await.length, review: byTab.review.length, published: byTab.published.length }} />

      {tab === 'plan' && (
        <VideoPlanTools onNew={() => setCreating(true)} onChanged={() => { void load(); }} onError={setErr} />
      )}
      {tab === 'await' && <Note>{t('video.awaitNote')}</Note>}
      {tab === 'await' && byTab.await.length > 0 && (
        <UploadBox>
          <VideoYoutubeUpload projectIds={byTab.await.slice(0, YT_MAX).map((r) => r.id)} youtube={youtube} testId="video-yt-upload-all"
            label={t('video.yt.all', { n: Math.min(byTab.await.length, YT_MAX) }) as string} onDone={() => { void load(); }} />
        </UploadBox>
      )}
      {tab === 'await' && byTab.await.length > 0 && <VideoBulkPublish rows={byTab.await} onPublished={() => { void load(); }} />}

      {!rows ? <Dim>{t('video.loading')}</Dim> : list.length === 0 ? (
        <EmptyState title={t(`video.empty.${tab}.title`) as string} description={t(`video.empty.${tab}.desc`) as string} />
      ) : (
        <List>
          {list.map((r, idx) => {
            const plannedIdx = tab === 'plan' && r.status === 'planned' ? byTab.plan.filter((x) => x.status === 'planned').findIndex((x) => x.id === r.id) : -1;
            const plannedCount = byTab.plan.filter((x) => x.status === 'planned').length;
            return (
              <Row key={r.id} $active={openId === r.id} data-testid={`video-row-${r.id}`}>
                <RowBtn type="button" onClick={() => openVideo(r.id)}>
                  {tab === 'plan' && <Order aria-hidden>{r.status === 'producing' ? '▶' : idx + 1 - byTab.plan.filter((x) => x.status === 'producing').length}</Order>}
                  <RowMain>
                    <RowTitle>{r.title}</RowTitle>
                    <RowMeta>
                      <StatusChip $s={r.status}>{t(`video.status.${r.status}`, { defaultValue: r.status })}</StatusChip>
                      {r.replaces && <RemakeChip data-testid={`video-remake-${r.id}`}>{t('video.remake.chip')}</RemakeChip>}
                      {r.replaces && <span>{t('video.remake.of', { title: r.replaces.title || `#${r.replaces.project_id}` })}</span>}
                      <span>{t(`video.mode.${r.mode}`, { defaultValue: r.mode })}</span>
                      <span>{t('video.seconds', { n: r.target_seconds })}</span>
                      <span>{(r.aspects || ['landscape', 'portrait']).map((a) => t(`video.aspect.${a}`)).join(' · ')}</span>
                      {r.status === 'published' && r.published_at && <span>{formatDay(r.published_at)}</span>}
                      {r.sns && r.sns.total > 0 && (
                        <SnsChip $bad={r.sns.failed > 0} data-testid={`video-sns-${r.id}`}
                          title={r.sns.failed > 0 ? t('video.sns.failed', { n: r.sns.failed }) as string : undefined}>
                          {t('video.sns.chip', { sent: r.sns.sent, total: r.sns.total })}
                        </SnsChip>
                      )}
                    </RowMeta>
                    {(r.status === 'needs_review' || r.status === 'failed') && r.review_reason && (
                      <Reason>{t(`video.reason.${r.review_reason}`, { defaultValue: t('video.reason.other', { code: r.review_reason }) })}</Reason>
                    )}
                  </RowMain>
                </RowBtn>
                {plannedIdx >= 0 && (
                  <OrderBtns>
                    <IconBtn type="button" aria-label={t('video.moveUp') as string} disabled={moving || plannedIdx === 0} onClick={() => { void move(r.id, -1); }}>▲</IconBtn>
                    <IconBtn type="button" aria-label={t('video.moveDown') as string} disabled={moving || plannedIdx === plannedCount - 1} onClick={() => { void move(r.id, 1); }}>▼</IconBtn>
                  </OrderBtns>
                )}
              </Row>
            );
          })}
        </List>
      )}

      <VideoRequestDrawer open={creating} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); void load(); }} />
      <VideoProjectDrawer projectId={openId} youtube={youtube} onClose={() => setQuery({ video: null })} onChanged={() => { void load(); }} />
      <VideoScheduleDrawer open={scheduleOpen} schedule={sc || null} onClose={() => setScheduleOpen(false)} onSaved={() => { setScheduleOpen(false); void load(); }} />
    </PageShell>
  );
}

const StatusBar = styled.div`
  display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; margin-bottom: 12px; padding: 10px 12px;
  border-radius: 10px; background: #fff; border: 1px solid #E2E8F0; font-size: 0.8125rem; color: #475569;
`;
const Dot = styled.span<{ $on: boolean }>`width: 8px; height: 8px; border-radius: 50%; background: ${(p) => (p.$on ? '#14B8A6' : '#CBD5E1')}; flex: none;`;
const Sep = styled.span`color: #CBD5E1;`;
// «자동 운영에서 보기» — 계획→제작→유튜브→도움말→SNS 한눈에(SNS_MARKETING_STRATEGY F4-8)
const AutoLink = styled(Link)`margin-left: 4px; font-size: 0.8125rem; color: #0F766E; white-space: nowrap; &:hover { text-decoration: underline; }`;
const BarBtn = styled.button`
  margin-left: auto; height: 32px; padding: 0 12px; border-radius: 6px; border: 1px solid #E2E8F0; background: #fff;
  font-size: 0.8125rem; color: #0F172A; cursor: pointer; &:hover { border-color: #14B8A6; }
`;
const UploadBox = styled.section`margin-bottom: 12px; padding: 12px; border-radius: 10px; background: #fff; border: 1px solid #E2E8F0;`;
const RemakeChip = styled.span`padding: 1px 8px; border-radius: 999px; font-size: 0.75rem; font-weight: 600; background: #F0FDFA; color: #0F766E;`;
const SnsChip = styled.span<{ $bad: boolean }>`
  padding: 1px 8px; border-radius: 999px; font-size: 0.75rem; font-weight: 600;
  background: ${(p) => (p.$bad ? '#FFE4E6' : '#F0FDFA')}; color: ${(p) => (p.$bad ? '#BE123C' : '#0F766E')};
`;
const Note = styled.p`margin: 0 0 12px; padding: 12px 14px; border-radius: 10px; background: #F0FDFA; color: #134E4A; font-size: 0.8125rem; line-height: 1.6;`;
const ErrLine = styled.div`margin-bottom: 12px; padding: 10px 12px; border-radius: 8px; background: #FFF1F2; color: #BE123C; font-size: 0.8125rem;`;
const Dim = styled.div`color: #94A3B8; font-size: 0.8125rem; padding: 24px 0;`;
const List = styled.div`display: flex; flex-direction: column; gap: 8px;`;
const Row = styled.div<{ $active: boolean }>`
  display: flex; align-items: center; gap: 8px; padding: 4px 8px 4px 4px; border-radius: 12px; background: #fff;
  border: 1px solid ${(p) => (p.$active ? '#14B8A6' : '#E2E8F0')};
  box-shadow: ${(p) => (p.$active ? '0 0 0 3px rgba(20,184,166,.12)' : 'none')};
  &:hover { border-color: #5EEAD4; }
`;
const RowBtn = styled.button`
  flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 12px; padding: 8px; border: 0; background: none;
  text-align: left; font: inherit; cursor: pointer;
`;
const Order = styled.span`flex: none; width: 28px; text-align: center; font-size: 0.8125rem; font-weight: 700; color: #0D9488;`;
const RowMain = styled.div`flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 4px;`;
const RowTitle = styled.div`${listRowTitleCss} color: #0F172A; line-height: 1.4; overflow-wrap: anywhere;`;
const RowMeta = styled.div`display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; font-size: 0.75rem; color: #64748B;`;
const Reason = styled.div`font-size: 0.75rem; color: #B45309;`;
const STATUS_COLOR: Record<string, [string, string]> = {
  planned: ['#F1F5F9', '#475569'], producing: ['#CCFBF1', '#0F766E'], needs_review: ['#FEF3C7', '#92400E'],
  failed: ['#FFE4E6', '#BE123C'], awaiting_link: ['#E0F2FE', '#0369A1'], published: ['#DCFCE7', '#15803D'], archived: ['#F1F5F9', '#94A3B8'],
};
const StatusChip = styled.span<{ $s: string }>`
  padding: 1px 8px; border-radius: 999px; font-size: 0.75rem; font-weight: 600;
  background: ${(p) => (STATUS_COLOR[p.$s] || ['#F1F5F9', '#475569'])[0]}; color: ${(p) => (STATUS_COLOR[p.$s] || ['#F1F5F9', '#475569'])[1]};
`;
const OrderBtns = styled.div`display: flex; flex-direction: column; gap: 2px; flex: none;`;
const IconBtn = styled.button`
  width: 36px; height: 22px; border-radius: 6px; border: 1px solid #E2E8F0; background: #fff; color: #64748B; font-size: 0.625rem; cursor: pointer;
  &:hover:not(:disabled) { border-color: #14B8A6; color: #0D9488; }
  &:disabled { opacity: 0.35; cursor: default; }
`;
