// SNS 게시물 상태 표시와 실패 푸는 두 문 — SNS 발송 카드(SocialPostCard)와 영상 공방 «채널 결과»(VideoChannelResults)가 같이 쓴다.
//   설계 docs/SNS_AUTOPILOT_DESIGN.md §3.3(재시도 예약) · §3.4(사람이 푸는 두 문) · §6(상태 칩 — 모르는 값은 원문 그대로).
//   서버: POST /api/admin/social/posts/:id/retry · /resolve-sent {external_url}. 상태 전이는 서버 한 문(socialTransition).
import { useState, type ReactElement } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from '../../../components/Common/ActionButton';
import ConfirmDialog from '../../../components/Common/ConfirmDialog';
import { formatClock, formatDayTime } from '../../../utils/dateFormat';
import { SOCIAL_API, socialCall, jsonInit, isResultUnknown, isRetryExhausted, isRetryScheduled, type SocialPost } from './socialApi';

const STATUS_COLOR: Record<string, [string, string]> = {
  draft: ['#F1F5F9', '#475569'],
  approved: ['#CCFBF1', '#0F766E'],
  scheduled: ['#E0F2FE', '#0369A1'],
  sending: ['#E0F2FE', '#0369A1'],
  sent: ['#DCFCE7', '#15803D'],
  failed: ['#FFE4E6', '#BE123C'],
  canceled: ['#F1F5F9', '#94A3B8'],
};
const PUBLISH_COLOR: Record<string, [string, string]> = {
  pending: ['#E0F2FE', '#0369A1'],
  done: ['#DCFCE7', '#15803D'],
  locked_private: ['#FEF3C7', '#92400E'],
  rejected: ['#FFE4E6', '#BE123C'],
  gave_up: ['#FEF3C7', '#92400E'],
  publish_failed: ['#FFE4E6', '#BE123C'],
};
const UNKNOWN: [string, string] = ['#FEF3C7', '#92400E'];   // 모르는 값 — 기본 «초안» 색으로 숨기지 않는다

/** 같은 날이면 시:분, 아니면 날짜+시:분 */
function when(v: string) {
  const d = new Date(v);
  return d.toDateString() === new Date().toDateString() ? formatClock(v) : formatDayTime(v);
}

/** 상태 칩 — 서버 상태값 그대로(모르는 값이면 키가 아니라 값이 보이게) */
export function PostStatusChip({ post, className }: { post: Pick<SocialPost, 'status'>; className?: string }) {
  const { t } = useTranslation('admin');
  return (
    <Chip className={className} $c={STATUS_COLOR[post.status] || UNKNOWN} data-testid="social-status-chip">
      {t(`social.status.${post.status}`, { defaultValue: post.status })}
    </Chip>
  );
}

/** 상태 옆 덧칩 — 다시 시도 예정 · 결과 확인 안 됨 · 재시도 소진 · (유튜브) 올린 뒤 발행 단계 */
export function PostExtraChips({ post }: { post: SocialPost }) {
  const { t } = useTranslation('admin');
  const out: ReactElement[] = [];
  if (isRetryScheduled(post)) {
    out.push(<Chip key="retry" $c={['#E0F2FE', '#0369A1']} data-testid="social-chip-retry">
      {t('social.state.retryAt', { time: when(post.next_attempt_at as string), n: post.attempt_count || 0 })}
    </Chip>);
  }
  if (isResultUnknown(post)) out.push(<Chip key="unknown" $c={['#FEF3C7', '#92400E']} data-testid="social-chip-unknown">{t('social.state.unknown')}</Chip>);
  if (isRetryExhausted(post)) out.push(<Chip key="exhausted" $c={['#FFE4E6', '#BE123C']} data-testid="social-chip-exhausted">{t('social.state.exhausted')}</Chip>);
  // 발행 단계는 유튜브에 올라간 뒤(sent)에만 뜻이 있다 — 올리기 전(approved·draft·sending)에 «공개 확인 기다림» 을 보이지 않는다
  if (post.provider === 'youtube' && post.status === 'sent' && post.publish_state) {
    out.push(<Chip key="pub" $c={PUBLISH_COLOR[post.publish_state] || UNKNOWN} data-testid="social-chip-publish">
      {t(`social.publishState.${post.publish_state}`, { defaultValue: post.publish_state })}
    </Chip>);
  }
  return out.length ? <>{out}</> : null;
}

/** 실패·재시도 사유 한 줄(서버 코드 원문 — «result_unknown: timeout» 같은 것) */
export function PostErrorLine({ post }: { post: SocialPost }) {
  const { t } = useTranslation('admin');
  if (!post.error_message || (post.status !== 'failed' && !isRetryScheduled(post))) return null;
  return <ErrText>{t('social.state.reason', { code: post.error_message })}</ErrText>;
}

interface FailProps {
  post: Pick<SocialPost, 'id' | 'provider' | 'status' | 'error_message'>;
  onChanged: (p: SocialPost) => void;
  onError: (code: string) => void;
}

/** 실패 게시물의 두 문 — [다시 보내기] · [올라가 있었음 — 주소 넣기] */
export function PostFailActions({ post, onChanged, onError }: FailProps) {
  const { t } = useTranslation('admin');
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const [urlOpen, setUrlOpen] = useState(false);
  // autosave-exempt: 주소는 [표시] 한 번으로만 서버에 간다(실패 → 게시함 전이)
  const [url, setUrl] = useState('');
  if (post.status !== 'failed') return null;
  const channel = t(`social.provider.${post.provider}`, { defaultValue: post.provider });
  const unknown = isResultUnknown(post);
  const urlOk = /^https:\/\/\S+$/i.test(url.trim());

  const call = async (action: 'retry' | 'resolve-sent', body: Record<string, unknown> = {}) => {
    setBusy(action);
    try {
      const p = await socialCall<SocialPost>(`${SOCIAL_API}/posts/${post.id}/${action}`, jsonInit('POST', body));
      onChanged(p);
      if (action === 'resolve-sent') { setUrl(''); setUrlOpen(false); }
    } catch (e) { onError((e as Error).message); } finally { setBusy(null); }
  };

  return (
    <FailBox data-testid={`social-fail-${post.id}`}>
      <Row>
        <ActionButton tone="primary" size="sm" data-testid={`social-retry-${post.provider}`} loading={busy === 'retry'} disabled={!!busy}
          onClick={() => { if (unknown) setAsk(true); else void call('retry'); }}>{t('social.state.retry')}</ActionButton>
        <ActionButton tone="secondary" size="sm" data-testid={`social-resolve-open-${post.provider}`} disabled={!!busy}
          aria-expanded={urlOpen} onClick={() => setUrlOpen((v) => !v)}>{t('social.state.resolveOpen')}</ActionButton>
      </Row>
      {urlOpen && (
        <Row>
          <UrlInput aria-label={t('social.state.resolveUrl') as string} placeholder="https://…" inputMode="url" autoComplete="off"
            value={url} onChange={(e) => setUrl(e.target.value)} data-testid={`social-resolve-url-${post.provider}`} />
          <ActionButton tone="primary" size="sm" loading={busy === 'resolve-sent'} disabled={!!busy || !urlOk}
            data-testid={`social-resolve-${post.provider}`}
            onClick={() => { void call('resolve-sent', { external_url: url.trim() }); }}>{t('social.state.resolveOk')}</ActionButton>
        </Row>
      )}
      {urlOpen && <Hint>{post.provider === 'youtube' ? t('social.state.resolveHintYoutube') : t('social.state.resolveHint')}</Hint>}
      <ConfirmDialog isOpen={ask} onClose={() => setAsk(false)}
        onConfirm={() => { setAsk(false); void call('retry'); }}
        title={t('social.state.unknownTitle')}
        message={t('social.state.unknownMsg', { channel })}
        confirmText={t('social.state.retry') as string} variant="warning" />
    </FailBox>
  );
}

const Chip = styled.span<{ $c: [string, string] }>`
  font-size: 0.75rem; font-weight: 600; padding: 2px 10px; border-radius: 999px; white-space: nowrap;
  background: ${(p) => p.$c[0]}; color: ${(p) => p.$c[1]};
`;
const ErrText = styled.p`margin: 0; font-size: 0.75rem; color: #BE123C; line-height: 1.5; overflow-wrap: anywhere;`;
const FailBox = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const Row = styled.div`display: flex; align-items: center; gap: 6px; flex-wrap: wrap;`;
const UrlInput = styled.input`
  flex: 1 1 200px; min-width: 0; box-sizing: border-box; height: 36px; border: 1px solid #CBD5E1; border-radius: 8px; padding: 0 12px;
  font: inherit; font-size: 0.8125rem; color: #0F172A;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,.15); }
`;
const Hint = styled.p`margin: 0; font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
