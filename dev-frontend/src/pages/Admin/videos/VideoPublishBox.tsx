// 상세 패널의 발행 칸 — 링크 대기: 유튜브 링크 한 줄 → 공용 발행 흐름 · 발행됨: 링크 + [발행 취소] · 메타 다시 만들기.
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../../../components/Common/ConfirmDialog';
import { VIDEO_API, videoCall, jsonInit, type VideoProjectDetail, type YoutubeLinkState } from './videoApi';
import VideoPublishFlow from './VideoPublishFlow';
import VideoYoutubeUpload from './VideoYoutubeUpload';
import PlanQSelect, { type PlanQSelectOption } from '../../../components/Common/PlanQSelect';
import { Field, Label, Input, SecondaryBtn, DangerBtn, Hint, Err } from './videoForm';

const PLACEMENTS = ['', 'home_hero', 'home_flow', 'about_brand'];

interface Props { project: VideoProjectDetail; youtube: YoutubeLinkState; onChanged: () => void }

export default function VideoPublishBox({ project: d, youtube, onChanged }: Props) {
  const { t } = useTranslation('admin');
  // autosave-exempt: 링크 칸은 저장하지 않는다 — [링크 확인]→[발행] 두 단계로만 서버에 간다(외부 공개 트리거)
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmUnpub, setConfirmUnpub] = useState(false);

  // 이 요청의 유튜브 올리기 게시물이 살아 있으면(취소 아님) 다시 올리기 단추를 숨긴다 — 서버도 already_queued·use_retry 로 막는다
  const ytLive = (d.channels || []).some((c) => c.provider === 'youtube' && c.status !== 'canceled');

  const call = async (path: string) => {
    if (busy) return;
    setBusy(true); setErr(null);
    try { await videoCall(`${VIDEO_API}/projects/${d.id}/${path}`, jsonInit('POST', {})); onChanged(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  const setPlacement = async (placement: string) => {
    if (busy) return;
    setBusy(true); setErr(null);
    try { await videoCall(`${VIDEO_API}/projects/${d.id}/placement`, jsonInit('PUT', { placement: placement || null })); onChanged(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Box data-testid="video-publish-box">
      <BoxTitle>{t('video.publish.title')}</BoxTitle>
      {err && <Err role="alert">{t(`video.err.${err}`, { defaultValue: t('video.err.generic', { code: err }) })}</Err>}
      {d.status === 'published' ? (
        <>
          {d.youtube_url && <LinkA href={d.youtube_url} target="_blank" rel="noopener noreferrer">{d.youtube_url}</LinkA>}
          {d.marketing && (
            <Field>
              <Label htmlFor={`video-placement-${d.id}`}>{t('video.publish.placement')}</Label>
              {/* autosave-exempt: 선택 자체가 결과(랜딩 자리 바꾸기) — 고르는 즉시 서버가 옮기고 화면이 다시 읽는다 */}
              <PlanQSelect inputId={`video-placement-${d.id}`} size="sm" isDisabled={busy}
                options={PLACEMENTS.map((k) => ({ value: k, label: t(`video.publish.place.${k || 'none'}`) as string }))}
                value={{ value: d.marketing.placement || '', label: t(`video.publish.place.${d.marketing.placement || 'none'}`) as string }}
                onChange={(o) => { void setPlacement((o as PlanQSelectOption | null)?.value as string || ''); }} />
              <Hint>{t('video.publish.placementHint')}</Hint>
            </Field>
          )}
          <Row>
            <DangerBtn type="button" disabled={busy} onClick={() => setConfirmUnpub(true)} data-testid="video-unpublish">{t('video.publish.unpublish')}</DangerBtn>
          </Row>
          <Hint>{t('video.publish.unpublishHint')}</Hint>
        </>
      ) : (
        <>
          {/* 서버가 직접 올리고 처리가 끝나면 자동 발행(SNS_AUTOPILOT §2.3) — 이미 줄 섰거나 올라간 게시물이 있으면 «채널 결과» 에서 본다 */}
          {!ytLive && (
            <VideoYoutubeUpload projectIds={[d.id]} youtube={youtube} label={t('video.yt.one') as string} testId="video-yt-upload" onDone={onChanged} />
          )}
          {ytLive && <Hint>{t('video.yt.inResults')}</Hint>}
          <Or>{t('video.yt.orLink')}</Or>
          <Field>
            <Label htmlFor={`video-link-${d.id}`}>{t('video.publish.link')}</Label>
            <Input id={`video-link-${d.id}`} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://youtu.be/…" inputMode="url" autoComplete="off" />
          </Field>
          <VideoPublishFlow items={url.trim() ? [{ project_id: d.id, youtube_url: url.trim() }] : []} onPublished={onChanged} />
        </>
      )}
      {!d.youtube_meta?.title && (
        <Row>
          <SecondaryBtn type="button" disabled={busy} onClick={() => { void call('youtube-meta'); }} data-testid="video-meta-make">{t('video.publish.makeMeta')}</SecondaryBtn>
          <Hint>{t('video.publish.noMeta')}</Hint>
        </Row>
      )}
      <ConfirmDialog isOpen={confirmUnpub} onClose={() => setConfirmUnpub(false)}
        onConfirm={() => { setConfirmUnpub(false); void call('unpublish'); }}
        title={t('video.publish.unpublishTitle')} message={t('video.publish.unpublishMsg', { title: d.title })}
        confirmText={t('video.publish.unpublish') as string} variant="danger" />
    </Box>
  );
}

const Box = styled.section`display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 10px; border: 1px solid #99F6E4; background: #fff;`;
const BoxTitle = styled.h3`margin: 0; font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
const Row = styled.div`display: flex; gap: 8px; align-items: center; flex-wrap: wrap;`;
const Or = styled.div`font-size: 0.75rem; color: #94A3B8; padding-top: 4px; border-top: 1px dashed #E2E8F0;`;
const LinkA = styled.a`font-size: 0.8125rem; color: #0D9488; overflow-wrap: anywhere;`;
