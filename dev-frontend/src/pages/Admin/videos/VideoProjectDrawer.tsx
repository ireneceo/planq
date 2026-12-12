// 영상 공방 — 요청 한 편 상세(우측 패널). 완성본 재생·받기 · 유튜브 제목/설명/태그 복사 · 판 기록 · 작업 진행 ·
//   다시 넣기(확인 필요·실패) · 보관. 서버 GET /api/admin/videos/projects/:id.
import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import DetailDrawer from '../../../components/Common/DetailDrawer';
import ConfirmDialog from '../../../components/Common/ConfirmDialog';
import { formatDay } from '../../../utils/dateFormat';
import { onSocket } from '../../../services/socket';
import { VIDEO_API, videoCall, jsonInit, latestOutputs, type VideoProjectDetail, type YoutubeLinkState } from './videoApi';
import VideoPlayerBox from './VideoPlayerBox';
import VideoPublishBox from './VideoPublishBox';
import VideoChannelResults from './VideoChannelResults';
import { DangerBtn, PrimaryBtn, Hint, Err } from './videoForm';

interface Props { projectId: number | null; youtube: YoutubeLinkState; onClose: () => void; onChanged: () => void }

export default function VideoProjectDrawer({ projectId, youtube, onClose, onChanged }: Props) {
  const { t } = useTranslation('admin');
  const [d, setD] = useState<VideoProjectDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!projectId) return;
    try { setD(await videoCall<VideoProjectDetail>(`${VIDEO_API}/projects/${projectId}`)); setErr(null); } catch (e) { setErr((e as Error).message); }
  }, [projectId]);
  useEffect(() => { setD(null); void load(); }, [load]);
  useEffect(() => {
    if (!projectId) return undefined;
    const off = onSocket('video:changed', (p: { id?: number }) => { if (!p?.id || p.id === projectId) void load(); });
    // 채널 게시물이 바뀌면 «채널 결과» 를 다시 읽는다(250ms 묶기) — 채널 게시물 신호는 marketing_video_id 만 싣기도 해서 요청 id 로 거르지 않는다
    let timer: ReturnType<typeof setTimeout> | null = null;
    const offSocial = onSocket('social:changed', (p: { video_project_id?: number | null }) => {
      if (p?.video_project_id && p.video_project_id !== projectId) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void load(); }, 250);
    });
    // 제작 중이면 단계·진행률을 30초마다(작업자 heartbeat 는 소켓 신호가 없다)
    const id = setInterval(() => { if (document.visibilityState === 'visible' && d?.status === 'producing') void load(); }, 30_000);
    return () => { off(); offSocial(); if (timer) clearTimeout(timer); clearInterval(id); };
  }, [projectId, load, d?.status]);

  const act = async (path: string, body?: unknown) => {
    if (busy || !d) return;
    setBusy(true);
    try { await videoCall(`${VIDEO_API}/projects/${d.id}/${path}`, jsonInit('POST', body || {})); await load(); onChanged(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  const copy = async (key: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(null), 1500); } catch { /* 복사 실패는 조용히 — 칸에서 직접 고를 수 있다 */ }
  };

  const out = latestOutputs(d);
  const job = d?.jobs?.[0];
  const meta = d?.youtube_meta;

  return (
    <DetailDrawer open={!!projectId} onClose={onClose} ariaLabel={t('video.detail.aria') as string}>
      <DetailDrawer.Header onClose={onClose}><HeadTitle>{d?.title || t('video.loading')}</HeadTitle></DetailDrawer.Header>
      <DetailDrawer.Body>
        {err && <Err role="alert">{t(`video.err.${err}`, { defaultValue: t('video.err.generic', { code: err }) })}</Err>}
        {d && (
          <>
            <Meta>
              <span>{t(`video.status.${d.status}`, { defaultValue: d.status })}</span>
              <span>{t(`video.mode.${d.mode}`, { defaultValue: d.mode })}</span>
              <span>{t('video.seconds', { n: d.target_seconds })}</span>
              {d.template && <span>{t(`video.template.${d.template}`, { defaultValue: d.template })}</span>}
            </Meta>

            {d.status === 'producing' && job && (
              <Box>
                <BoxTitle>{t('video.detail.progress')}</BoxTitle>
                <Hint>{t(`video.stage.${job.stage || 'queued'}`, { defaultValue: job.stage || job.status })}{job.progress != null ? ` · ${Math.round(job.progress * (job.progress <= 1 ? 100 : 1))}%` : ''}</Hint>
                <Bar><BarFill style={{ width: `${Math.min(100, Math.round((job.progress || 0) * ((job.progress || 0) <= 1 ? 100 : 1)))}%` }} /></Bar>
              </Box>
            )}

            {(d.status === 'needs_review' || d.status === 'failed') && (
              <Box $warn>
                <BoxTitle>{t(`video.reason.${d.review_reason || 'other'}`, { defaultValue: t('video.reason.other', { code: d.review_reason || '' }) })}</BoxTitle>
                {d.review_detail && <Pre>{d.review_detail.slice(0, 1200)}</Pre>}
                <Actions>
                  <PrimaryBtn type="button" disabled={busy} onClick={() => { void act('requeue'); }} data-testid="video-requeue">{t('video.detail.requeue')}</PrimaryBtn>
                </Actions>
                <Hint>{t('video.detail.requeueHint')}</Hint>
              </Box>
            )}

            {out && (
              <Box>
                <BoxTitle>{t('video.detail.outputs', { v: out.version_no })}</BoxTitle>
                <Players>
                  {out.outputs.map((o) => (
                    <VideoPlayerBox key={o.aspect} output={o} fileName={`planq-${d.id}-v${out.version_no}-${o.aspect}.mp4`} />
                  ))}
                </Players>
              </Box>
            )}

            {(d.status === 'awaiting_link' || d.status === 'published') && <VideoPublishBox project={d} youtube={youtube} onChanged={() => { void load(); onChanged(); }} />}

            {(d.status === 'awaiting_link' || d.status === 'published' || (d.channels || []).length > 0) && (
              <VideoChannelResults channels={d.channels || []} testAccount={youtube.test_account} onChanged={() => { void load(); onChanged(); }} />
            )}

            {meta && (meta.title || meta.description) && (
              <Box>
                <BoxTitle>{t('video.detail.ytMeta')}</BoxTitle>
                {(['title', 'description'] as const).map((k) => (meta[k] ? (
                  <MetaRow key={k}>
                    <MetaHead><span>{t(`video.detail.yt.${k}`)}</span>
                      <SmallBtn type="button" onClick={() => { void copy(k, String(meta[k])); }}>{copied === k ? t('video.detail.copied') : t('video.detail.copy')}</SmallBtn>
                    </MetaHead>
                    <Pre>{meta[k]}</Pre>
                  </MetaRow>
                ) : null))}
                {meta.tags && meta.tags.length > 0 && (
                  <MetaRow>
                    <MetaHead><span>{t('video.detail.yt.tags')}</span>
                      <SmallBtn type="button" onClick={() => { void copy('tags', meta.tags!.join(', ')); }}>{copied === 'tags' ? t('video.detail.copied') : t('video.detail.copy')}</SmallBtn>
                    </MetaHead>
                    <Pre>{meta.tags.join(', ')}</Pre>
                  </MetaRow>
                )}
              </Box>
            )}

            {d.brief && (
              <Box>
                <BoxTitle>{t('video.field.brief')}</BoxTitle>
                <Pre>{d.brief}</Pre>
              </Box>
            )}

            {d.versions.length > 0 && (
              <Box>
                <BoxTitle>{t('video.detail.versions')}</BoxTitle>
                {d.versions.map((v) => (
                  <VerRow key={v.id}>
                    <b>v{v.version_no}</b>
                    <span>{t(`video.source.${v.source}`, { defaultValue: v.source })}</span>
                    <span>{t(`video.vstatus.${v.status}`, { defaultValue: v.status })}</span>
                    <span>{formatDay(v.created_at)}</span>
                    {v.ai_dropped > 0 && <span>{t('video.detail.aiDropped', { n: v.ai_dropped })}</span>}
                  </VerRow>
                ))}
              </Box>
            )}

            {d.status !== 'published' && (
              <Actions>
                <DangerBtn type="button" disabled={busy} onClick={() => setConfirmArchive(true)} data-testid="video-archive">{t('video.detail.archive')}</DangerBtn>
              </Actions>
            )}
          </>
        )}
      </DetailDrawer.Body>
      <ConfirmDialog isOpen={confirmArchive} onClose={() => setConfirmArchive(false)}
        onConfirm={() => { setConfirmArchive(false); void act('archive'); }}
        title={t('video.detail.archiveTitle')} message={t('video.detail.archiveMsg', { title: d?.title || '' })}
        confirmText={t('video.detail.archive') as string} variant="danger" />
    </DetailDrawer>
  );
}

const HeadTitle = styled.div`font-size: 1rem; font-weight: 700; color: #0F172A; overflow-wrap: anywhere;`;
const Meta = styled.div`display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 0.75rem; color: #64748B;`;
const Box = styled.section<{ $warn?: boolean }>`
  display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 10px;
  border: 1px solid ${(p) => (p.$warn ? '#FDE68A' : '#E2E8F0')}; background: ${(p) => (p.$warn ? '#FFFBEB' : '#fff')};
`;
const BoxTitle = styled.h3`margin: 0; font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
const Pre = styled.div`font-size: 0.8125rem; color: #334155; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere;`;
const Actions = styled.div`display: flex; gap: 8px; flex-wrap: wrap;`;
const Players = styled.div`display: flex; gap: 10px; flex-wrap: wrap; align-items: flex-start;`;
const Bar = styled.div`height: 6px; border-radius: 3px; background: #F1F5F9; overflow: hidden;`;
const BarFill = styled.div`height: 100%; background: #14B8A6;`;
const MetaRow = styled.div`display: flex; flex-direction: column; gap: 4px;`;
const MetaHead = styled.div`display: flex; align-items: center; justify-content: space-between; font-size: 0.75rem; color: #64748B;`;
const SmallBtn = styled.button`
  height: 32px; padding: 0 10px; border-radius: 6px; border: 1px solid #E2E8F0; background: #fff; font-size: 0.75rem; color: #0D9488; cursor: pointer;
  &:hover { border-color: #14B8A6; }
`;
const VerRow = styled.div`display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 0.75rem; color: #475569;`;
