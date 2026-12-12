// 영상 공방 상세 «채널 결과» — 이 영상이 채널마다 어디까지 갔나(유튜브 먼저). 설계 docs/SNS_AUTOPILOT_DESIGN.md §6.
//   서버 GET /api/admin/videos/projects/:id 의 channels(postView 한 벌 모양). 상태 칩은 SNS 발송 카드와 같은 것(SocialPostState).
//   유튜브 올리기 게시물은 SNS 발송 «영상» 칸에 없으므로 여기서 푼다 — 실패 두 문 · 첫 1편 시험 보내기.
//   다른 채널의 실패는 SNS 발송 «영상» 칸에서 고친다([SNS 발송에서 열기]).
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from '../../../components/Common/ActionButton';
import ConfirmDialog from '../../../components/Common/ConfirmDialog';
import ChromeLink from '../../../components/Tab/ChromeLink';
import { formatDayTime } from '../../../utils/dateFormat';
import { SOCIAL_API, socialCall, jsonInit, isRetryScheduled, type SocialPost } from '../social/socialApi';
import { PostStatusChip, PostExtraChips, PostErrorLine, PostFailActions } from '../social/SocialPostState';

interface Props {
  channels: SocialPost[];
  /** 유튜브가 «준비됨» 전이면 첫 1편을 지금 보낼 계정 */
  testAccount: { id: number; name: string } | null;
  onChanged: () => void;
}

export default function VideoChannelResults({ channels, testAccount, onChanged }: Props) {
  const { t } = useTranslation('admin');
  const [err, setErr] = useState<string | null>(null);
  const [askTest, setAskTest] = useState<SocialPost | null>(null);
  const [busy, setBusy] = useState(false);

  const testSend = async (p: SocialPost) => {
    if (!testAccount || busy) return;
    setBusy(true); setErr(null);
    try {
      await socialCall<SocialPost>(`${SOCIAL_API}/accounts/${testAccount.id}/test-post`, jsonInit('POST', { post_id: p.id }));
      onChanged();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Box data-testid="video-channel-results">
      <BoxTitle>{t('video.results.title')}</BoxTitle>
      {err && <Err role="alert">{t(`social.err.${err}`, { defaultValue: t('social.err.generic', { code: err }) })}</Err>}
      {channels.length === 0 ? <Dim>{t('video.results.empty')}</Dim> : channels.map((p) => {
        const yt = p.provider === 'youtube';
        const hint = yt && p.status === 'sent' && p.publish_state ? t(`video.results.publishHint.${p.publish_state}`, { defaultValue: '' }) : '';
        return (
          <Item key={p.id} data-testid={`video-result-${p.provider}`}>
            <Head>
              <Name>{t(`social.provider.${p.provider}`, { defaultValue: p.provider })}</Name>
              <Chips><PostExtraChips post={p} /><PostStatusChip post={p} /></Chips>
            </Head>
            {yt && p.yt_title && (
              <Sub>{p.yt_title}{p.yt_privacy ? ` · ${t(`video.yt.privacy.${p.yt_privacy}`, { defaultValue: p.yt_privacy })}` : ''}</Sub>
            )}
            {p.status === 'sent' && (
              <Sub>
                {p.sent_at ? t('social.postedAt', { date: formatDayTime(p.sent_at) }) : ''}
                {p.external_url && (<>{p.sent_at ? ' · ' : ''}<a href={p.external_url} target="_blank" rel="noopener noreferrer" data-testid={`video-result-link-${p.provider}`}>{t('social.openPosted')}</a></>)}
              </Sub>
            )}
            {hint && <Sub>{hint}</Sub>}
            <PostErrorLine post={p} />
            {p.status === 'failed' && (yt
              ? <PostFailActions post={p} onChanged={() => onChanged()} onError={setErr} />
              : <OpenLink to="/admin/social?tab=videos" data-testid={`video-result-open-${p.provider}`}>{t('video.results.openSocial')}</OpenLink>)}
            {yt && p.status === 'approved' && !isRetryScheduled(p) && testAccount && (
              <Actions>
                <ActionButton tone="primary" size="sm" loading={busy} disabled={busy} data-testid="video-result-test-youtube"
                  onClick={() => setAskTest(p)}>{t('social.testSend')}</ActionButton>
              </Actions>
            )}
          </Item>
        );
      })}
      <Hint>{t('video.results.hint')}</Hint>
      <ConfirmDialog isOpen={!!askTest} onClose={() => setAskTest(null)}
        onConfirm={() => { const p = askTest; setAskTest(null); if (p) void testSend(p); }}
        title={t('social.testSendTitle')}
        message={t('social.testSendMsg', { channel: t('social.provider.youtube'), name: testAccount?.name || '' })}
        confirmText={t('social.testSend') as string} variant="warning" />
    </Box>
  );
}

const Box = styled.section`display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 10px; border: 1px solid #E2E8F0; background: #fff;`;
const BoxTitle = styled.h3`margin: 0; font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
const Item = styled.div`display: flex; flex-direction: column; gap: 6px; padding: 10px 0; border-top: 1px solid #F1F5F9; &:first-of-type { border-top: 0; }`;
const Head = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap;`;
const Name = styled.span`font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
const Chips = styled.div`margin-left: auto; display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end;`;
const Sub = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5; overflow-wrap: anywhere; a { color: #0D9488; }`;
const Actions = styled.div`display: flex; gap: 8px; flex-wrap: wrap;`;
const OpenLink = styled(ChromeLink)`
  align-self: flex-start; display: inline-flex; align-items: center; height: 32px; padding: 0 12px; border-radius: 6px;
  border: 1px solid #E2E8F0; background: #fff; font-size: 0.75rem; font-weight: 600; color: #0D9488; text-decoration: none;
  &:hover { border-color: #14B8A6; }
`;
const Dim = styled.div`font-size: 0.8125rem; color: #94A3B8;`;
const Hint = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const Err = styled.div`font-size: 0.8125rem; color: #BE123C;`;
