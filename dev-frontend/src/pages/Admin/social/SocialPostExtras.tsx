// SNS 게시물 카드에 얹는 판 2 조각 (docs/SNS_LANG_CAROUSEL_DESIGN.md §4.8) — SocialPostCard 가 쓴다.
//   글 규칙 경고 칩(서버 lint — 지금 본문으로 다시 계산) · 링크 위치(본문/첫 답글/없음 — 못 하는 것은 비활성+이유) ·
//   «실제로 나갈 글» 미리보기(서버 preview_text = 발송과 같은 함수) + 답글 미리보기 · 결과 줄(카드 N장 / 1장으로 대체 · 답글 달림/대기/실패 [다시 달기] [링크 복사]).
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PlanQSelect, { type PlanQSelectOption } from '../../../components/Common/PlanQSelect';
import AutoSaveField from '../../../components/Common/AutoSaveField';
import ActionButton from '../../../components/Common/ActionButton';
import ConfirmDialog from '../../../components/Common/ConfirmDialog';
import { SOCIAL_API, socialCall, jsonInit, type LinkMode, type SocialPost } from './socialApi';

const REPLY_PROVIDERS = new Set(['threads', 'linkedin']);
const EDITABLE = new Set(['draft', 'approved', 'scheduled', 'failed']);

/** 이 채널이 이 링크 위치를 받는가 — 서버 socialTransition.linkModeAllowed 와 같은 규칙. 못 하면 이유 키 */
function linkModeBlocked(provider: string, mode: LinkMode): string | null {
  if (mode === 'reply' && !REPLY_PROVIDERS.has(provider)) return 'noReply';
  if (mode === 'body' && provider === 'instagram') return 'noBodyInstagram';
  return null;
}

export function LintChips({ post }: { post: SocialPost }) {
  const { t } = useTranslation('admin');
  if (!post.lint || !post.lint.length) return null;
  return (
    <Chips data-testid={`social-lint-${post.provider}`} aria-label={t('social.post.lint.title') as string}>
      {post.lint.map((c) => <Chip key={c} title={c}>{t(`social.post.lint.${c}`, { defaultValue: c })}</Chip>)}
    </Chips>
  );
}

interface LinkProps { post: SocialPost; onChanged: (p: SocialPost) => void; onError: (code: string) => void }

export function LinkModeRow({ post, onChanged, onError }: LinkProps) {
  const { t } = useTranslation('admin');
  const [val, setVal] = useState<LinkMode>((post.link_mode || 'none') as LinkMode);
  if (!post.link_mode) return null;   // 옛 소재 — 본문에 링크가 들어 있다
  const editable = EDITABLE.has(post.status);
  const options: (PlanQSelectOption & { isDisabled?: boolean })[] = (['body', 'reply', 'none'] as LinkMode[]).map((m) => {
    const why = linkModeBlocked(post.provider, m);
    return { value: m, label: `${t(`social.post.linkMode.${m}`)}${why ? ` — ${t(`social.post.linkMode.${why}`)}` : ''}`, isDisabled: !!why };
  });
  const save = async () => {
    if (val === post.link_mode) return;
    try { onChanged(await socialCall<SocialPost>(`${SOCIAL_API}/posts/${post.id}`, jsonInit('PATCH', { link_mode: val }))); } catch (e) { onError((e as Error).message); throw e; }
  };
  return (
    <Row>
      <RowLabel htmlFor={`sp-link-${post.id}`}>{t('social.post.linkMode.label')}</RowLabel>
      {editable ? (
        <SelWrap>
          <AutoSaveField type="select" onSave={save}>
            <PlanQSelect inputId={`sp-link-${post.id}`} size="sm" isSearchable={false} options={options}
              value={options.find((o) => o.value === val)}
              onChange={(o) => setVal(((o as PlanQSelectOption | null)?.value as LinkMode) || 'none')} />
          </AutoSaveField>
        </SelWrap>
      ) : <RowValue id={`sp-link-${post.id}`}>{t(`social.post.linkMode.${post.link_mode}`)}</RowValue>}
    </Row>
  );
}

/** 실제로 나갈 글 + 답글 미리보기 — 승인한 것과 나가는 것이 같다(서버 composeText) */
export function PreviewBlock({ post }: { post: SocialPost }) {
  const { t } = useTranslation('admin');
  const [open, setOpen] = useState(false);
  if (!post.link_mode) return null;
  return (
    <Preview>
      <PrevToggle type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{t('social.post.preview')} {open ? '▴' : '▾'}</PrevToggle>
      {open && (
        <>
          <PrevBody data-testid={`social-preview-${post.provider}`}>{post.preview_text ?? t('social.post.previewBad')}</PrevBody>
          {post.link_mode === 'reply' && post.first_comment && (
            <>
              <RowLabel as="div">{t('social.post.reply.preview')}</RowLabel>
              <PrevBody>{post.first_comment}</PrevBody>
            </>
          )}
        </>
      )}
    </Preview>
  );
}

/** 결과 줄 — 나간 카드 장수 · 첫 답글 상태 */
interface ResultProps extends Omit<LinkProps, 'post'> { post: Pick<SocialPost, 'id' | 'provider' | 'status' | 'kind' | 'media' | 'sent_media_count' | 'reply_state' | 'reply_error' | 'first_comment' | 'link_url'> }
export function ResultLine({ post, onChanged, onError }: ResultProps) {
  const { t } = useTranslation('admin');
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const [copied, setCopied] = useState(false);
  if (post.status !== 'sent') return null;
  const n = post.sent_media_count;
  const fellBack = n === 1 && post.kind === 'carousel' && post.media.length > 1;
  const unknown = /^reply_unknown/.test(post.reply_error || '');
  const retry = async () => {
    setBusy(true);
    try { onChanged(await socialCall<SocialPost>(`${SOCIAL_API}/posts/${post.id}/reply-retry`, jsonInit('POST'))); } catch (e) { onError((e as Error).message); } finally { setBusy(false); }
  };
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(post.first_comment || post.link_url || ''); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { onError('copy_failed'); }
  };
  return (
    <Result data-testid={`social-result-${post.provider}`}>
      {n != null && n > 0 && <span>{fellBack ? t('social.post.media.fallback') : t('social.post.media.count', { n })}</span>}
      {post.reply_state && (
        <ReplyRow>
          <span>{t(`social.post.reply.${post.reply_state}`, { defaultValue: post.reply_state })}</span>
          {post.reply_state === 'failed' && post.reply_error && <ReplyErr>{post.reply_error}</ReplyErr>}
          {post.reply_state === 'failed' && (
            <>
              <ActionButton tone="secondary" size="sm" loading={busy} onClick={() => (unknown ? setAsk(true) : void retry())}>{t('social.post.reply.retry')}</ActionButton>
              <ActionButton tone="secondary" size="sm" onClick={() => { void copyLink(); }}>{copied ? t('social.copied') : t('social.post.reply.copy')}</ActionButton>
            </>
          )}
        </ReplyRow>
      )}
      <ConfirmDialog isOpen={ask} onClose={() => setAsk(false)} onConfirm={() => { setAsk(false); void retry(); }}
        title={t('social.post.reply.retryTitle')} message={t('social.post.reply.retryUnknownMsg')}
        confirmText={t('social.post.reply.retry') as string} cancelText={t('social.close') as string} variant="warning" />
    </Result>
  );
}

const Chips = styled.div`display: flex; flex-wrap: wrap; gap: 4px;`;
const Chip = styled.span`font-size: 0.6875rem; padding: 2px 8px; border-radius: 999px; background: #FFFBEB; color: #92400E; border: 1px solid #FDE68A;`;
const Row = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap;`;
const RowLabel = styled.label`font-size: 0.75rem; font-weight: 600; color: #64748B;`;
const RowValue = styled.span`font-size: 0.8125rem; color: #334155;`;
const SelWrap = styled.div`width: 220px; max-width: 100%;`;
const Preview = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const PrevToggle = styled.button`align-self: flex-start; border: 0; background: none; padding: 0; color: #0D9488; font-size: 0.75rem; cursor: pointer;`;
const PrevBody = styled.div`
  white-space: pre-wrap; font-size: 0.8125rem; line-height: 1.6; color: #334155; background: #F8FAFC;
  border: 1px dashed #CBD5E1; border-radius: 8px; padding: 10px 12px; overflow-wrap: anywhere;
`;
const Result = styled.div`display: flex; flex-direction: column; gap: 4px; font-size: 0.75rem; color: #475569;`;
const ReplyRow = styled.div`display: flex; align-items: center; gap: 6px; flex-wrap: wrap;`;
const ReplyErr = styled.span`color: #BE123C; overflow-wrap: anywhere;`;
