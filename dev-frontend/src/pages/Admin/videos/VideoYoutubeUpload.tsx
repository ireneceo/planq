// [유튜브에 올리기] — 링크 대기 영상을 서버가 유튜브에 직접 올리고, 처리가 끝나면 자동으로 발행한다(= 발행 의사).
//   한 편(상세 패널 VideoPublishBox)과 여러 편(링크 대기 탭)이 같이 쓴다. 설계 docs/SNS_AUTOPILOT_DESIGN.md §2.3.
//   흐름: ?dry=1 로 세기(채널 이름·편수·하루 몫·마지막 날·줄별 거절) → 확인 창(공개/일부공개 고르기) → 실제 줄 세우기.
//   외부 공개라 누르는 즉시 보내지 않는다(CLAUDE.md «외부 발송은 확인을 받는다») — 이 확인이 publishOne 의 «[발행]을 누른 관리자» 다.
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from '../../../components/Common/ActionButton';
import ConfirmDialog from '../../../components/Common/ConfirmDialog';
import { formatDay } from '../../../utils/dateFormat';
import { VIDEO_API, videoCall, jsonInit, type YoutubeLinkState, type YoutubePrivacy, type YoutubeUploadResult, type YoutubeUploadRow } from './videoApi';
import { Hint, Err } from './videoForm';

interface Props {
  projectIds: number[];
  youtube: YoutubeLinkState;
  /** 단추 글(한 편 / N편 전부) */
  label: string;
  testId: string;
  onDone: () => void;
}

export default function VideoYoutubeUpload({ projectIds, youtube, label, testId, onDone }: Props) {
  const { t } = useTranslation('admin');
  const [privacy, setPrivacy] = useState<YoutubePrivacy>('public');
  const [preview, setPreview] = useState<YoutubeUploadResult | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [rejected, setRejected] = useState<YoutubeUploadRow[]>([]);
  const [result, setResult] = useState<YoutubeUploadResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const blocked = youtube.loaded ? youtube.reason : null;
  const disabled = busy || !youtube.loaded || !!blocked || projectIds.length === 0;

  const rowWhy = (r: YoutubeUploadRow) => t(`video.yt.rowErr.${r.error}`, {
    defaultValue: /^status_/.test(r.error || '') ? t('video.yt.rowErr.status', { status: t(`video.status.${String(r.error).slice(7)}`, { defaultValue: String(r.error).slice(7) }) }) : (r.error || ''),
  });

  const check = async () => {
    if (disabled) return;
    setBusy(true); setErr(null); setResult(null); setRejected([]);
    try {
      const r = await videoCall<YoutubeUploadResult>(`${VIDEO_API}/youtube-upload?dry=1`, jsonInit('POST', { project_ids: projectIds.slice(0, 40), privacy }));
      setPreview(r);
      setRejected(r.rows.filter((x) => !x.ok));
      if (r.count > 0) setConfirm(true);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  const upload = async () => {
    if (!preview || busy) return;
    const ids = preview.rows.filter((x) => x.ok).map((x) => x.project_id);
    setBusy(true); setErr(null);
    try {
      const r = await videoCall<YoutubeUploadResult>(`${VIDEO_API}/youtube-upload`, jsonInit('POST', { project_ids: ids, privacy }));
      setResult(r); setRejected(r.rows.filter((x) => !x.ok)); setPreview(null); onDone();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  const privacyLabel = t(`video.yt.privacy.${privacy}`);
  const channels = youtube.connected_channels.map((p) => t(`social.provider.${p}`, { defaultValue: p })).join(', ');
  const remakes = preview ? preview.rows.filter((r) => r.ok && r.replaces).length : 0;
  const message = preview ? [
    t('video.yt.confirmMsg', {
      name: preview.channel.display_name || '', n: preview.count, privacy: privacyLabel,
      quota: preview.daily_quota, last: formatDay(preview.last_date, { weekday: true }),
    }),
    remakes ? t('video.yt.confirmRemake', { n: remakes }) : '',
    channels ? t('video.yt.confirmChannels', { channels }) : t('video.yt.confirmNoChannels'),
    preview.ready ? '' : t('video.yt.confirmNotReady'),
    rejected.length ? `${t('video.yt.confirmSkipped', { n: rejected.length })}\n${rejected.slice(0, 8).map((r) => `· ${r.title || `#${r.project_id}`} — ${rowWhy(r)}`).join('\n')}${rejected.length > 8 ? '\n…' : ''}` : '',
  ].filter(Boolean).join('\n\n') : '';

  return (
    <Wrap data-testid={`${testId}-box`}>
      <Row>
        <ActionButton tone="primary" size="sm" data-testid={testId} loading={busy && !confirm} disabled={disabled}
          aria-describedby={blocked ? `${testId}-why` : undefined} onClick={() => { void check(); }}>{label}</ActionButton>
      </Row>
      {blocked && <Hint id={`${testId}-why`} data-testid={`${testId}-why`}>{t(`video.yt.blocked.${blocked}`)}</Hint>}
      {!blocked && youtube.loaded && <Hint>{t('video.yt.hint')}</Hint>}
      {err && <Err role="alert">{t(`video.yt.err.${err}`, { defaultValue: t('video.err.generic', { code: err }) })}</Err>}
      {result && <Done data-testid={`${testId}-done`}>{t('video.yt.done', { n: result.count, name: result.channel.display_name || '' })}</Done>}
      {rejected.length > 0 && !confirm && (
        <Rows data-testid={`${testId}-rejected`}>
          {rejected.map((r) => (
            <RRow key={r.project_id}>
              <b>{r.title || `#${r.project_id}`}</b> — {rowWhy(r)}
              {r.error === 'already_uploaded' && r.external_url && (
                <> · <a href={r.external_url} target="_blank" rel="noopener noreferrer">{t('video.yt.openUploaded')}</a></>
              )}
            </RRow>
          ))}
        </Rows>
      )}
      <ConfirmDialog isOpen={confirm && !!preview} onClose={() => { setConfirm(false); setPreview(null); }}
        onConfirm={() => { setConfirm(false); void upload(); }}
        title={t('video.yt.confirmTitle', { n: preview?.count || 0 })}
        message={message}
        confirmText={t('video.yt.confirmOk', { n: preview?.count || 0, privacy: privacyLabel }) as string}
        secondaryText={t(privacy === 'public' ? 'video.yt.switchUnlisted' : 'video.yt.switchPublic') as string}
        onSecondary={() => setPrivacy((p) => (p === 'public' ? 'unlisted' : 'public'))}
        variant="warning" />
    </Wrap>
  );
}

const Wrap = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const Row = styled.div`display: flex; gap: 8px; flex-wrap: wrap; align-items: center;`;
const Done = styled.div`font-size: 0.8125rem; color: #0F766E;`;
const Rows = styled.div`display: flex; flex-direction: column; gap: 4px;`;
const RRow = styled.div`
  font-size: 0.75rem; color: #9F1239; padding: 6px 10px; border-radius: 8px; background: #FFF1F2; overflow-wrap: anywhere;
  b { color: #0F172A; font-weight: 600; } a { color: #0D9488; }
`;
