// 링크 = 발행 공용 흐름 — [링크 확인] → 줄마다 결과(oEmbed·중복·채널) → [발행] 확인 창(어디에 공개·SNS 몇 건) → 결과.
//   한 편(상세 패널의 VideoPublishBox)과 여러 편(링크 대기 탭의 VideoBulkPublish)이 같이 쓴다.
//   서버 POST /api/admin/videos/publish/preview · /publish (docs/DEMO_VIDEO_DESIGN.md §20.5 · §21.8 차단 2).
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../../../components/Common/ConfirmDialog';
import { VIDEO_API, videoCall, jsonInit, type PublishItem, type PublishPreview, type PublishResult } from './videoApi';
import { PrimaryBtn, SecondaryBtn, Hint, Err } from './videoForm';

interface Props { items: PublishItem[]; onPublished: () => void; disabled?: boolean }

export default function VideoPublishFlow({ items, onPublished, disabled }: Props) {
  const { t } = useTranslation('admin');
  const [preview, setPreview] = useState<PublishPreview | null>(null);
  const [results, setResults] = useState<PublishResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);

  const check = async () => {
    if (busy || !items.length) return;
    setBusy(true); setErr(null); setResults(null);
    try { setPreview(await videoCall<PublishPreview>(`${VIDEO_API}/publish/preview`, jsonInit('POST', { items }))); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  const okRows = preview?.rows.filter((r) => r.ok) || [];
  const publish = async () => {
    if (busy || !okRows.length) return;
    setBusy(true); setErr(null);
    try {
      const r = await videoCall<{ results: PublishResult[] }>(`${VIDEO_API}/publish`, jsonInit('POST', { items: okRows.map((x) => ({ project_id: x.project_id, youtube_url: x.youtube_url })) }));
      setResults(r.results); setPreview(null); onPublished();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  const remakeN = okRows.filter((r) => r.replaces).length;
  const blogN = okRows.filter((r) => r.blog_post).length;
  const snsN = okRows.reduce((n, r) => n + (r.channels?.length || 0), 0);
  const autoN = okRows.reduce((n, r) => n + (r.channels?.filter((c) => c.connected).length || 0), 0);

  return (
    <Wrap>
      <Actions>
        <SecondaryBtn type="button" disabled={disabled || busy || !items.length} onClick={() => { void check(); }} data-testid="video-link-check">{t('video.publish.check')}</SecondaryBtn>
        {okRows.length > 0 && (
          <PrimaryBtn type="button" disabled={busy} onClick={() => setConfirm(true)} data-testid="video-publish">{t('video.publish.button', { n: okRows.length })}</PrimaryBtn>
        )}
      </Actions>
      {err && <Err role="alert">{t(`video.err.${err}`, { defaultValue: t('video.err.generic', { code: err }) })}</Err>}
      {preview && (
        <Rows data-testid="video-publish-preview">
          {preview.rows.map((r, i) => (
            <PRow key={`${r.project_id}-${i}`} $ok={r.ok}>
              <b>{r.title || `#${r.project_id}`}</b>
              {r.ok ? (
                <>
                  <span>{t('video.publish.ytTitle', { title: r.oembed_title || '-' })}</span>
                  {r.title_mismatch && <Warn>{t('video.publish.mismatch')}</Warn>}
                  {r.replaces && <span>{t('video.remake.of', { title: r.replaces.title || `#${r.replaces.project_id}` })}</span>}
                  <span>
                    {r.blog_post ? `${t('video.publish.blog')} · ` : ''}
                    {(r.channels || []).map((c) => `${t(`video.channel.${c.provider}`, { defaultValue: c.provider })}${c.connected ? '' : ` (${t('video.publish.notConnected')})`}`).join(', ')}
                  </span>
                </>
              ) : <Warn>{t(`video.publish.err.${r.error}`, { defaultValue: r.error || '' })}</Warn>}
            </PRow>
          ))}
        </Rows>
      )}
      {results && (
        <Rows data-testid="video-publish-results">
          {results.map((r, i) => (
            <PRow key={`${r.project_id}-${i}`} $ok={r.ok}>
              <b>#{r.project_id}</b>
              <span>{r.ok ? t('video.publish.done', { n: r.sns?.length || 0 }) : t(`video.publish.err.${r.error}`, { defaultValue: r.error || '' })}</span>
            </PRow>
          ))}
        </Rows>
      )}
      <Hint>{t('video.publish.hint')}</Hint>
      <ConfirmDialog isOpen={confirm} onClose={() => setConfirm(false)}
        onConfirm={() => { setConfirm(false); void publish(); }}
        title={t('video.publish.confirmTitle', { n: okRows.length })}
        message={`${t('video.publish.confirmPublic', { n: okRows.length, blog: blogN })} ${autoN > 0 ? t('video.publish.confirmSnsAuto', { n: autoN, total: snsN }) : t('video.publish.confirmSnsDraft', { n: snsN })}${remakeN > 0 ? `\n\n${t('video.yt.confirmRemake', { n: remakeN })}` : ''}`}
        confirmText={t('video.publish.button', { n: okRows.length }) as string} variant="warning" />
    </Wrap>
  );
}

const Wrap = styled.div`display: flex; flex-direction: column; gap: 8px;`;
const Actions = styled.div`display: flex; gap: 8px; flex-wrap: wrap;`;
const Rows = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const PRow = styled.div<{ $ok: boolean }>`
  display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border-radius: 8px; font-size: 0.8125rem; color: #334155;
  border: 1px solid ${(p) => (p.$ok ? '#CCFBF1' : '#FECDD3')}; background: ${(p) => (p.$ok ? '#F0FDFA' : '#FFF1F2')};
  overflow-wrap: anywhere; b { color: #0F172A; }
`;
const Warn = styled.span`color: #BE123C;`;
