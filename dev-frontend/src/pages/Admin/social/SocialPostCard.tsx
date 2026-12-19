// SNS 발송 — 채널 한 곳의 소재(본문·첫 댓글·상태·행위). 상태 전이는 서버 한 문(services/social/socialTransition)이 판정한다.
//   본문은 자동저장(AutoSaveField) — 승인한 뒤 고치면 서버가 초안으로 되돌린다(승인한 것과 나가는 것이 같아야 한다).
//   반자동(네이버·카카오): [원고 복사]·[이미지 내려받기]·[게시함 표시]. 자동 채널은 승인 뒤 발송 cron 이 «준비됨» 채널만 보낸다(단계 2) —
//   준비됨 전에는 [시험으로 지금 보내기] 한 건으로 그 채널을 증명한다.
import { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import AutoSaveField from '../../../components/Common/AutoSaveField';
import ActionButton from '../../../components/Common/ActionButton';
import ConfirmDialog from '../../../components/Common/ConfirmDialog';
import { formatDayTime } from '../../../utils/dateFormat';
import { SOCIAL_API, socialCall, jsonInit, downloadMedia, type SocialPost } from './socialApi';
import { PostStatusChip, PostExtraChips, PostErrorLine, PostFailActions } from './SocialPostState';
import { downloadVideo } from '../videos/videoApi';
import { LintChips, LinkModeRow, PreviewBlock, ResultLine } from './SocialPostExtras';
import ApproveWhen from './auto/ApproveWhen';

interface Props {
  post: SocialPost;
  maxChars: number;
  slug: string;
  onChanged: (p: SocialPost) => void;
  onError: (code: string) => void;
  /** 자동 채널이지만 계정 연결 전이라 사람이 직접 올리는 게시물(영상) — [원고 복사]·[게시함 표시]를 반자동처럼 보인다 */
  manual?: boolean;
  /** 승인된 자동 채널 게시물을 지금 한 건 실제로 보낼 계정(그 채널이 아직 «준비됨» 전일 때만 부모가 준다) */
  testAccount?: { id: number; name: string; lang?: 'ko' | 'en' } | null;
}

const LOCKED = new Set(['sent', 'canceled', 'sending']);

export default function SocialPostCard({ post, maxChars, slug, onChanged, onError, manual = false, testAccount = null }: Props) {
  const { t } = useTranslation('admin');
  const [body, setBody] = useState(post.body || '');
  const [comment, setComment] = useState(post.first_comment || '');
  const bodyRef = useRef(body);
  const commentRef = useRef(comment);
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [postedUrl, setPostedUrl] = useState('');
  const [ask, setAsk] = useState<'posted' | 'cancel' | 'test' | null>(null);

  // 서버가 바꾼 값(다른 관리자·다른 탭)을 받되, 입력 중인 칸은 덮지 않는다
  useEffect(() => {
    if (document.activeElement?.getAttribute('data-social-post') !== String(post.id)) {
      setBody(post.body || ''); bodyRef.current = post.body || '';
      setComment(post.first_comment || ''); commentRef.current = post.first_comment || '';
    }
  }, [post.id, post.body, post.first_comment]);

  const channel = t(`social.provider.${post.provider}`);
  const locked = LOCKED.has(post.status);
  const semi = post.mode === 'semi' || manual;
  const over = body.length > maxChars;

  const save = async (patch: Record<string, string>) => {
    const p = await socialCall<SocialPost>(`${SOCIAL_API}/posts/${post.id}`, jsonInit('PATCH', patch));
    onChanged(p);
  };

  const act = async (action: string, payload?: Record<string, unknown>) => {
    setBusy(action);
    try {
      const p = await socialCall<SocialPost>(`${SOCIAL_API}/posts/${post.id}/${action}`, jsonInit('POST', payload || {}));
      onChanged(p);
    } catch (e) { onError((e as Error).message); } finally { setBusy(null); }
  };

  // 시험 1건 — 실제 외부 게시(되돌릴 수 없다). 결과는 소켓 social:changed 뒤 다시 읽기로 온다(202 + sending)
  const testSend = async () => {
    if (!testAccount) return;
    setBusy('test');
    try {
      const p = await socialCall<SocialPost>(`${SOCIAL_API}/accounts/${testAccount.id}/test-post`, jsonInit('POST', { post_id: post.id }));
      onChanged(p);
    } catch (e) { onError((e as Error).message); } finally { setBusy(null); }
  };

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(bodyRef.current);
      setCopied(true); setTimeout(() => setCopied(false), 1500);
    } catch { onError('copy_failed'); }
  };

  const downloadAll = async () => {
    setBusy('download');
    try {
      const many = post.media.length > 1;
      for (const m of post.media) await downloadMedia(post.id, m.index, `${slug}-${post.provider}-${m.index + 1}.jpg`, many);
    } catch (e) { onError((e as Error).message); } finally { setBusy(null); }
  };

  const downloadMp4 = async () => {
    if (!post.video_file_url) return;
    setBusy('mp4');
    try { await downloadVideo(post.video_file_url, `${slug}-${post.provider}.mp4`); } catch (e) { onError((e as Error).message); } finally { setBusy(null); }
  };

  return (
    <Card data-testid={`social-post-${post.provider}`}>
      <Head>
        <Name>{channel}</Name>
        <ModeTag $semi={semi}>{t(`social.mode.${semi ? 'semi' : 'auto'}`)}</ModeTag>
        {/* 상태 칩은 서버 상태값 그대로 — 모르는 값이면 키가 아니라 값이 보이게(status-values 규약) · 재시도 예정·결과 확인 안 됨·소진(§3) */}
        <StatusSlot><PostExtraChips post={post} /><PostStatusChip post={post} /></StatusSlot>
      </Head>
      {/* 판 2 — 글 규칙 경고(서버 lint, 지금 본문 기준) */}
      <LintChips post={post} />

      <Label htmlFor={`sp-body-${post.id}`}>{t('social.body')}</Label>
      {locked ? (
        <ReadBody>{post.body}</ReadBody>
      ) : (
        <AutoSaveField key={`sp${post.id}-body`} type="input" onSave={async () => {
          if (bodyRef.current !== (post.body || '')) await save({ body: bodyRef.current });
        }}>
          <Area
            id={`sp-body-${post.id}`}
            data-social-post={post.id}
            value={body}
            rows={post.provider === 'naver' ? 12 : 7}
            onChange={(e) => { setBody(e.target.value); bodyRef.current = e.target.value; }}
          />
        </AutoSaveField>
      )}
      <Meta $warn={over}>{over ? t('social.overLimit') : ''} {t('social.chars', { n: body.length.toLocaleString(), max: maxChars.toLocaleString() })}</Meta>

      <LinkModeRow key={`lm${post.id}-${post.link_mode || ''}`} post={post} onChanged={onChanged} onError={onError} />

      {(post.provider === 'linkedin' || post.link_mode === 'reply') && (
        <>
          <Label htmlFor={`sp-fc-${post.id}`}>{post.link_mode === 'reply' ? t('social.post.reply.label') : t('social.firstComment')}</Label>
          {locked ? <ReadBody>{post.first_comment}</ReadBody> : (
            <AutoSaveField key={`sp${post.id}-fc`} type="input" onSave={async () => {
              if (commentRef.current !== (post.first_comment || '')) await save({ first_comment: commentRef.current });
            }}>
              <Input id={`sp-fc-${post.id}`} data-social-post={post.id} value={comment}
                onChange={(e) => { setComment(e.target.value); commentRef.current = e.target.value; }} />
            </AutoSaveField>
          )}
        </>
      )}

      <PreviewBlock post={post} />

      {post.status === 'approved' && !semi && <Hint>{t('social.autoWaiting')}</Hint>}
      {post.status === 'approved' && <Hint>{t('social.editUnapproves')}</Hint>}
      {locked && post.status !== 'sending' && <Hint>{t('social.readOnly')}</Hint>}
      {post.status === 'sent' && (
        <Hint>
          {post.sent_at ? t('social.postedAt', { date: formatDayTime(post.sent_at) }) : ''}
          {post.external_url && (<> · <a href={post.external_url} target="_blank" rel="noopener noreferrer">{t('social.openPosted')}</a></>)}
        </Hint>
      )}

      <ResultLine post={post} onChanged={onChanged} onError={onError} />
      <PostErrorLine post={post} />
      {/* 실패 — [다시 보내기](결과 확인 안 됨이면 «두 번 게시» 경고 확인 창) · [올라가 있었음 — 주소 넣기] (SNS_AUTOPILOT §3.4) */}
      {post.status === 'failed' && <PostFailActions post={post} onChanged={onChanged} onError={onError} />}

      {semi && post.status === 'approved' && (
        <Input aria-label={t('social.postedUrl')} placeholder={t('social.postedUrl')} value={postedUrl}
          onChange={(e) => setPostedUrl(e.target.value)} />
      )}

      <Actions>
        {semi && (
          <>
            <ActionButton tone="secondary" size="sm" onClick={copyText}>{copied ? t('social.copied') : t('social.copy')}</ActionButton>
            {post.video_file_url && (
              <ActionButton tone="secondary" size="sm" loading={busy === 'mp4'} onClick={downloadMp4}>{t('social.video.downloadMp4')}</ActionButton>
            )}
            {Array.isArray(post.media) && post.media.length > 0 && (
              <ActionButton tone="secondary" size="sm" loading={busy === 'download'} onClick={downloadAll}>{t('social.draft.downloadAll')}</ActionButton>
            )}
          </>
        )}
        <Spacer />
        {post.status === 'canceled' && (
          <ActionButton tone="secondary" size="sm" loading={busy === 'restore'} onClick={() => act('restore')}>{t('social.restore')}</ActionButton>
        )}
        {(post.status === 'draft' || post.status === 'approved') && (
          <ActionButton tone="secondary" size="sm" disabled={!!busy} onClick={() => setAsk('cancel')}>{t('social.cancel')}</ActionButton>
        )}
        {post.status === 'draft' && !semi && post.provider !== 'youtube' && <ApproveWhen provider={post.provider} lang={post.lang || 'ko'} kind={post.kind} />}
        {post.status === 'draft' && (
          <ActionButton tone="primary" size="sm" data-testid={`social-approve-${post.provider}`} loading={busy === 'approve'}
            disabled={!body.trim() || !!busy} onClick={() => act('approve')}>{t('social.approve')}</ActionButton>
        )}
        {!semi && post.status === 'approved' && testAccount && (
          <ActionButton tone="primary" size="sm" data-testid={`social-test-${post.provider}`} loading={busy === 'test'}
            disabled={!!busy} onClick={() => setAsk('test')}>{t('social.testSend')}</ActionButton>
        )}
        {semi && post.status === 'approved' && (
          <ActionButton tone="primary" size="sm" loading={busy === 'mark-posted'} onClick={() => setAsk('posted')}>{t('social.markPosted')}</ActionButton>
        )}
      </Actions>

      <ConfirmDialog
        isOpen={ask === 'test'}
        onClose={() => setAsk(null)}
        onConfirm={() => { setAsk(null); void testSend(); }}
        title={t('social.testSendTitle')}
        message={`${t('social.testSendMsgLang', { channel, lang: t(`social.lang.${testAccount?.lang || post.lang || 'ko'}`), name: testAccount?.name || '' })}${post.link_mode === 'reply' && post.first_comment ? `\n\n${t('social.post.reply.testNote')}\n${post.first_comment}` : ''}`}
        confirmText={t('social.testSend')}
        cancelText={t('social.close')}
        variant="warning"
      />
      <ConfirmDialog
        isOpen={ask === 'posted'}
        onClose={() => setAsk(null)}
        onConfirm={() => { setAsk(null); void act('mark-posted', postedUrl.trim() ? { external_url: postedUrl.trim() } : {}); }}
        title={t('social.confirmPostedTitle')}
        message={t('social.confirmPostedMsg', { channel })}
        confirmText={t('social.confirmPostedOk')}
        cancelText={t('social.close')}
      />
      <ConfirmDialog
        isOpen={ask === 'cancel'}
        onClose={() => setAsk(null)}
        onConfirm={() => { setAsk(null); void act('cancel'); }}
        title={t('social.confirmCancelTitle')}
        message={t('social.confirmCancelMsg', { channel })}
        confirmText={t('social.confirmCancelOk')}
        cancelText={t('social.close')}
        variant="warning"
      />
    </Card>
  );
}

const Card = styled.section`
  border: 1px solid #E2E8F0; border-radius: 12px; padding: 14px; background: #fff;
  display: flex; flex-direction: column; gap: 8px;
`;
const Head = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap;`;
const Name = styled.h4`margin: 0; font-size: 0.875rem; font-weight: 700; color: #0F172A;`;
const ModeTag = styled.span<{ $semi: boolean }>`
  font-size: 0.75rem; padding: 2px 8px; border-radius: 999px;
  background: ${(p) => (p.$semi ? '#FEF3C7' : '#F1F5F9')}; color: ${(p) => (p.$semi ? '#92400E' : '#64748B')};
`;
const StatusSlot = styled.div`margin-left: auto; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: flex-end;`;
const Label = styled.label`font-size: 0.75rem; font-weight: 600; color: #64748B;`;
const Area = styled.textarea`
  width: 100%; box-sizing: border-box; border: 1px solid #CBD5E1; border-radius: 8px; padding: 10px 12px;
  font: inherit; font-size: 0.8125rem; line-height: 1.6; color: #0F172A; resize: vertical;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,.15); }
`;
const Input = styled.input`
  width: 100%; box-sizing: border-box; height: 36px; border: 1px solid #CBD5E1; border-radius: 8px; padding: 0 12px;
  font: inherit; font-size: 0.8125rem; color: #0F172A;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,.15); }
`;
const ReadBody = styled.div`
  white-space: pre-wrap; font-size: 0.8125rem; line-height: 1.6; color: #334155; background: #F8FAFC;
  border-radius: 8px; padding: 10px 12px; max-height: 260px; overflow: auto; overflow-wrap: anywhere;
`;
const Meta = styled.div<{ $warn: boolean }>`
  font-size: 0.75rem; text-align: right; color: ${(p) => (p.$warn ? '#BE123C' : '#94A3B8')};
`;
const Hint = styled.p`margin: 0; font-size: 0.75rem; color: #64748B; line-height: 1.5; a { color: #0D9488; }`;
const Actions = styled.div`display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 4px;`;
const Spacer = styled.span`flex: 1 1 auto;`;
