// 문서 공유 모달 — 링크 공유 + 탭(이메일 / 채팅방)
import React, { useEffect, useMemo, useState } from 'react';
import MailSenderLine from '../Common/MailSenderLine';
import { mailProblemText, type MailResult } from '../../services/mailSender';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { updateFileVisibility } from '../../services/files';
import { useNavigate } from 'react-router-dom';
import {
  sharePost, revokePostShare, emailPostShare, sharePostToChat,
  type PostDetail,
} from '../../services/posts';
import { listBusinessConversations, listProjectConversations, type ApiConversation } from '../../services/qtalk';
import PlanQSelect, { type PlanQSelectOption } from '../Common/PlanQSelect';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useEscapeStack } from '../../hooks/useEscapeStack';
import { CheckIcon } from '../Common/Icons';

interface Props {
  open: boolean;
  onClose: () => void;
  post: PostDetail;
  onChanged: (updated: PostDetail) => void;
}

type Tab = 'email' | 'chat';

const PostShareModal: React.FC<Props> = ({ open, onClose, post, onChanged }) => {
  const { t } = useTranslation('qdocs');
  const navigate = useNavigate();
  const [shareToken, setShareToken] = useState<string | null>(post.share_token);
  const [shareUrl, setShareUrl] = useState<string | null>(post.share_url);
  const [snsCopied, setSnsCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState<Tab>('email');
  // D4 #62 — 내부·기밀 등급 문서는 외부 공유 불가 (백엔드도 403 으로 강제)
  const blocked = !!post.security_level && post.security_level !== 'general';

  // #378 후속 — 공개 링크에 첨부가 어떻게 나가는지. 서버 기준과 **같은 술어**를 쓴다
  //   (공개 라우트는 vlevel L4, 미마이그레이션이면 visibility L4 만 내보낸다).
  const [attachBusy, setAttachBusy] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [attachVersion, setAttachVersion] = useState(0);   // 바꾼 뒤 다시 그리기용
  const attachments = useMemo(() => {
    void attachVersion;
    return (post.attachments || []).filter(a => a.file && a.state !== 'trashed').map(a => ({
      id: a.file!.id,
      name: a.file!.file_name,
      isPublic: a.file!.vlevel === 'L4' || (!a.file!.vlevel && a.file!.visibility === 'L4'),
    }));
  }, [post.attachments, attachVersion]);

  // 동의하면 **그때** 파일 설정을 바꾼다 — 묻지 않고 바꾸지 않는다.
  const publishAttachments = async () => {
    if (attachBusy) return;
    setAttachBusy(true); setAttachError(null);
    const targets = attachments.filter(a => !a.isPublic);
    let failed = 0;
    for (const a of targets) {
      try { await updateFileVisibility(post.business_id, a.id, { level: 'L4' }); }
      catch { failed += 1; }
    }
    // 낙관 갱신 — 성공분만 공개로 표시한다(실패분은 그대로 남아 사용자가 다시 시도할 수 있게)
    for (const a of attachments) {
      const src = (post.attachments || []).find(x => x.file?.id === a.id);
      if (src?.file && !a.isPublic && failed === 0) src.file.vlevel = 'L4';
    }
    setAttachVersion(v => v + 1);
    if (failed > 0) setAttachError(t('share.attach.failed', { n: failed, defaultValue: '{{n}}건은 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.' }) as string);
    setAttachBusy(false);
    onChanged?.(post);
  };

  // 연결 문서(2026-11-03) — 공개 링크에는 **자기 공유 링크가 열린 연결 문서만** 실린다(서버 services/postLinkedPublic).
  //   첨부와 같은 방식: 알려 주고, 동의하면 그때 그 문서의 공유 링크를 연다(묻지 않고 열지 않는다).
  const [linkedPublic, setLinkedPublic] = useState<Record<number, boolean>>({});
  const [linkedBusy, setLinkedBusy] = useState(false);
  const [linkedError, setLinkedError] = useState<string | null>(null);
  const linkedDocs = useMemo(() => (post.linked_posts || []).map(lp => ({
    id: lp.id, title: lp.title, isPublic: linkedPublic[lp.id] ?? !!lp.is_public,
  })), [post.linked_posts, linkedPublic]);
  const publishLinked = async () => {
    if (linkedBusy) return;
    setLinkedBusy(true); setLinkedError(null);
    let failed = 0;
    const done: Record<number, boolean> = {};
    for (const d of linkedDocs.filter(x => !x.isPublic)) {
      try { await sharePost(d.id); done[d.id] = true; }
      catch { failed += 1; }
    }
    setLinkedPublic(m => ({ ...m, ...done }));
    if (failed > 0) setLinkedError(t('share.linked.failed', { n: failed, defaultValue: '{{n}}건은 열지 못했어요. 그 문서의 공유 권한이 없거나 보안등급이 일반이 아닐 수 있어요.' }) as string);
    setLinkedBusy(false);
  };

  // Email
  const [emailTo, setEmailTo] = useState('');
  const [emailMsg, setEmailMsg] = useState('');
  const [emailSentInfo, setEmailSentInfo] = useState<MailResult & { to: string[] } | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  // Chat
  const [conversations, setConversations] = useState<ApiConversation[]>([]);
  const [chatTarget, setChatTarget] = useState<number | null>(null);
  const [chatMsg, setChatMsg] = useState('');
  const [chatSentInfo, setChatSentInfo] = useState<{ convId: number } | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);

  useBodyScrollLock(open);
  useEscapeStack(open, onClose);

  useEffect(() => {
    setShareToken(post.share_token);
    setShareUrl(post.share_url);
  }, [post.id, post.share_token, post.share_url]);

  useEffect(() => {
    if (!open) return;
    // 프로젝트 문서 → 그 프로젝트의 채팅방만, 전역 문서 → 워크스페이스 전체
    const fetcher = post.project_id
      ? listProjectConversations(post.project_id)
      : listBusinessConversations(post.business_id);
    fetcher.then(setConversations).catch(() => setConversations([]));
  }, [open, post.business_id, post.project_id]);

  const isPublic = !!shareToken;

  const togglePublic = async () => {
    setBusy(true);
    try {
      if (isPublic) {
        await revokePostShare(post.id);
        setShareToken(null); setShareUrl(null);
        onChanged({ ...post, share_token: null, share_url: null, shared_at: null });
      } else {
        const info = await sharePost(post.id);
        setShareToken(info.share_token); setShareUrl(info.share_url);
        onChanged({ ...post, share_token: info.share_token, share_url: info.share_url, shared_at: info.shared_at });
      }
    } finally {
      setBusy(false);
    }
  };

  const copyUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {/* noop */}
  };

  // ★ 2026-09-10 (Irene): "이런 링크 붙여서 SNS에 붙이면 수정된 제목이 반영 안되고 있어."
  //   실측(운영 링크, facebookexternalhit): **서버는 지금 제목을 그대로 준다**
  //   (og:title = "…ver.02", 문서 updated_at 과 일치). 옛 제목을 들고 있는 것은 SNS 쪽 캐시다 —
  //   카카오·페이스북·링크드인은 URL 을 키로 미리보기를 캐시하고 우리가 지울 수 없다.
  //   우리가 할 수 있는 것은 **키를 바꾸는 것**뿐이다: 링크 뒤에 판올림 표식을 붙이면
  //   그 SNS 에게는 새 URL 이라 다시 읽어 간다. 열리는 문서는 같다(쿼리는 무시된다).
  const copySnsUrl = async () => {
    if (!shareUrl) return;
    const fresh = `${shareUrl}${shareUrl.includes('?') ? '&' : '?'}v=${Date.now().toString(36)}`;
    try {
      await navigator.clipboard.writeText(fresh);
      setSnsCopied(true);
      setTimeout(() => setSnsCopied(false), 1600);
    } catch {/* noop */}
  };

  const sendEmail = async () => {
    setEmailError(null); setEmailSentInfo(null);
    const list = emailTo.split(/[,;\s]+/).map(s => s.trim()).filter(Boolean);
    if (list.length === 0) { setEmailError(t('share.emailRequired', '받는 사람 이메일을 입력하세요') as string); return; }
    setBusy(true);
    try {
      const res = await emailPostShare(post.id, { to: list, message: emailMsg.trim() || undefined });
      const to = res.results.filter(r => r.sent).map(r => r.to);
      const failed = res.mail_disabled ? [] : res.results.filter(r => !r.sent).map(r => r.to);
      setEmailSentInfo({ to, sent: to.length, failed, disabled: !!res.mail_disabled });
      setShareUrl(res.share_url);
      setShareToken(res.share_url.split('/').pop() || shareToken);
      setEmailTo(''); setEmailMsg('');
    } catch (e) {
      setEmailError(((e as Error).message) || (t('share.emailError', '발송 실패') as string));
    } finally {
      setBusy(false);
    }
  };

  const sendToChat = async () => {
    setChatError(null); setChatSentInfo(null);
    if (!chatTarget) { setChatError(t('share.chatRequired', '채팅방을 선택하세요') as string); return; }
    setBusy(true);
    try {
      const res = await sharePostToChat(post.id, { conversation_id: chatTarget, message: chatMsg.trim() || undefined });
      setChatSentInfo({ convId: chatTarget });
      setShareUrl(res.share_url);
      setChatMsg('');
    } catch (e) {
      setChatError(((e as Error).message) || (t('share.chatError', '전송 실패') as string));
    } finally {
      setBusy(false);
    }
  };

  const sortedConvs = useMemo(() => [...conversations].sort((a, b) => {
    const ad = a.last_message_at || a.created_at; const bd = b.last_message_at || b.created_at;
    return (bd || '').localeCompare(ad || '');
  }), [conversations]);

  const convOptions: PlanQSelectOption[] = useMemo(
    () => sortedConvs.map(c => ({ value: c.id, label: c.display_name || c.title || `#${c.id}` })),
    [sortedConvs]
  );

  const sentChatLabel = useMemo(() => {
    if (!chatSentInfo) return '';
    const c = sortedConvs.find(x => x.id === chatSentInfo.convId);
    return c ? (c.display_name || c.title || `#${c.id}`) : `#${chatSentInfo.convId}`;
  }, [chatSentInfo, sortedConvs]);

  if (!open) return null;

  return (
    <Backdrop onClick={onClose}>
      <Dialog onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={t('share.title', '공유') as string}>
        <Header>
          <Title>{t('share.title', '공유')}</Title>
          <CloseBtn type="button" onClick={onClose} aria-label={t('common.close', '닫기') as string}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </CloseBtn>
        </Header>

        {blocked && (
          <BlockedBanner role="alert">
            {t('securityLevel.blockedShare', { defaultValue: '보안등급(내부·기밀) 자료는 외부 공유할 수 없어요. 등급을 일반으로 낮추면 공유할 수 있어요.', ns: 'common' }) as string}
          </BlockedBanner>
        )}

        {/* 링크로 공유 — URL 카드 */}
        <Section>
          <SectionTitle>{t('share.link.title', '링크로 공유')}</SectionTitle>
          <CheckRow>
            <CheckLabel>
              <input
                type="checkbox"
                checked={isPublic}
                onChange={togglePublic}
                disabled={busy || blocked}
                aria-describedby="share-link-desc"
              />
              <CheckTexts>
                <CheckTitle>{t('share.link.enable', '공개 링크 활성화')}</CheckTitle>
                <CheckDesc id="share-link-desc">
                  {isPublic
                    ? t('share.link.descOn', '현재 공개 중. 체크 해제 시 링크가 즉시 만료됩니다.')
                    : t('share.link.descOff', '체크하면 외부에 URL을 공유할 수 있는 추측 불가능한 링크가 생성됩니다.')}
                </CheckDesc>
              </CheckTexts>
            </CheckLabel>
          </CheckRow>
          {/* #378 후속 (Irene 2026-08-30): 공개 링크를 만들 때 **첨부가 어떻게 되는지 알려주고,
              공유하겠다면 그때 파일 설정을 바꾼다.** 경고만 하고 방치하면 사용자는 "나만 보기" 로
              올린 파일이 나가는 줄 모른다. 공개 링크에는 **외부 공개로 표시된 첨부만** 나간다. */}
          {isPublic && attachments.length > 0 && (
            <AttachScopeCard>
              <AttachScopeTitle>
                {t('share.attach.title', { n: attachments.length, defaultValue: '이 문서의 첨부 {{n}}건' }) as string}
              </AttachScopeTitle>
              <AttachScopeList>
                {attachments.map((a) => (
                  <AttachScopeRow key={a.id}>
                    <AttachScopeName title={a.name}>{a.name}</AttachScopeName>
                    <AttachScopeTag $public={a.isPublic}>
                      {a.isPublic
                        ? (t('share.attach.shared', '링크로 받을 수 있음') as string)
                        : (t('share.attach.notShared', '링크로 안 나감') as string)}
                    </AttachScopeTag>
                  </AttachScopeRow>
                ))}
              </AttachScopeList>
              {attachments.some((a) => !a.isPublic) && (
                <AttachScopeAction
                  type="button"
                  disabled={attachBusy}
                  onClick={publishAttachments}
                >
                  {attachBusy
                    ? (t('share.attach.applying', '바꾸는 중…') as string)
                    : (t('share.attach.makePublic', '첨부도 링크로 받을 수 있게 하기') as string)}
                </AttachScopeAction>
              )}
              {attachError && <AttachScopeError>{attachError}</AttachScopeError>}
            </AttachScopeCard>
          )}
          {isPublic && linkedDocs.length > 0 && (
            <AttachScopeCard data-testid="share-linked-docs">
              <AttachScopeTitle>
                {t('share.linked.title', { n: linkedDocs.length, defaultValue: '연결 문서 {{n}}건' }) as string}
              </AttachScopeTitle>
              <AttachScopeList>
                {linkedDocs.map((d) => (
                  <AttachScopeRow key={d.id}>
                    <AttachScopeName title={d.title}>{d.title}</AttachScopeName>
                    <AttachScopeTag $public={d.isPublic}>
                      {d.isPublic
                        ? (t('share.linked.shared', '링크로 보고 받을 수 있음') as string)
                        : (t('share.linked.notShared', '링크로 안 나감') as string)}
                    </AttachScopeTag>
                  </AttachScopeRow>
                ))}
              </AttachScopeList>
              {linkedDocs.some((d) => !d.isPublic) && (
                <AttachScopeAction type="button" disabled={linkedBusy} onClick={publishLinked} data-testid="share-linked-publish">
                  {linkedBusy
                    ? (t('share.attach.applying', '바꾸는 중…') as string)
                    : (t('share.linked.makePublic', '연결 문서도 링크로 보고 받을 수 있게 하기') as string)}
                </AttachScopeAction>
              )}
              {linkedError && <AttachScopeError>{linkedError}</AttachScopeError>}
            </AttachScopeCard>
          )}
          {isPublic && (
            <UrlCard>
              <UrlIcon>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.72"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.72-1.72"/></svg>
              </UrlIcon>
              <UrlText title={shareUrl || ''}>{shareUrl}</UrlText>
              <CopyBtn type="button" onClick={copyUrl}>
                {copied ? (
                  <><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>{t('share.link.copied', '복사됨')}</>
                ) : (
                  t('share.link.copy', 'URL 복사')
                )}
              </CopyBtn>
            </UrlCard>
          )}
          {isPublic && (
            <SnsRow>
              <SnsHint>
                {t('share.link.snsHint', 'SNS 는 미리보기(제목·설명)를 링크 주소별로 저장해 둡니다. 제목을 고친 뒤 다시 올릴 때는 아래 링크를 쓰면 새로 읽어 갑니다.')}
              </SnsHint>
              <CopyBtn type="button" onClick={copySnsUrl}>
                {snsCopied
                  ? t('share.link.copied', '복사됨')
                  : t('share.link.copySns', 'SNS용 링크 복사')}
              </CopyBtn>
            </SnsRow>
          )}
        </Section>

        {/* 탭: 이메일 / 채팅방 */}
        <TabBar role="tablist">
          <TabBtn type="button" role="tab" aria-selected={tab === 'email'} $active={tab === 'email'} onClick={() => setTab('email')}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
            {t('share.email.tab', '이메일')}
          </TabBtn>
          <TabBtn type="button" role="tab" aria-selected={tab === 'chat'} $active={tab === 'chat'} onClick={() => setTab('chat')}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            {t('share.chat.tab', '채팅방')}
          </TabBtn>
        </TabBar>

        {tab === 'email' && (
          <TabPanel role="tabpanel">
            {emailSentInfo ? (
              <Done>
                <DoneIcon $tone={mailProblemText(t, emailSentInfo) ? 'warn' : 'ok'}>
                  {mailProblemText(t, emailSentInfo) ? '!' : <CheckIcon size={14} />}
                </DoneIcon>
                <DoneTitle>
                  {emailSentInfo.sent > 0 && <div>{t('share.email.sentTo', '{{to}} 에게 발송 완료', { to: emailSentInfo.to.join(', ') })}</div>}
                  {mailProblemText(t, emailSentInfo)}
                </DoneTitle>
                <Actions>
                  <SecondaryBtn type="button" onClick={() => { setEmailSentInfo(null); }}>
                    {t('share.email.again', '다시 보내기')}
                  </SecondaryBtn>
                  <PrimaryBtn type="button" onClick={onClose}>{t('common.close', '닫기')}</PrimaryBtn>
                </Actions>
              </Done>
            ) : (
              <>
                <Field>
                  <Label>{t('share.email.to', '받는 사람')}</Label>
                  <Input type="text" value={emailTo} onChange={e => setEmailTo(e.target.value)} placeholder="name@example.com, name2@..." />
                </Field>
                <Field>
                  <Label>{t('share.email.message', '메모 (선택)')}</Label>
                  <Textarea rows={2} value={emailMsg} onChange={e => setEmailMsg(e.target.value)} placeholder={t('share.email.messagePh', '검토 부탁드립니다') as string} />
                </Field>
                <MailSenderLine businessId={post.business_id} />
                {emailError && <ErrorBox>{emailError}</ErrorBox>}
                <Actions>
                  <PrimaryBtn type="button" disabled={busy || blocked || !emailTo.trim()} onClick={sendEmail}>{busy ? '...' : t('share.email.send', '이메일 발송')}</PrimaryBtn>
                </Actions>
              </>
            )}
          </TabPanel>
        )}

        {tab === 'chat' && (
          <TabPanel role="tabpanel">
            {chatSentInfo ? (
              <Done>
                <DoneIcon $tone="ok">✓</DoneIcon>
                <DoneTitle>{t('share.chat.sentTo', '"{{name}}" 에 전송 완료', { name: sentChatLabel })}</DoneTitle>
                <Actions>
                  <SecondaryBtn type="button" onClick={() => { setChatSentInfo(null); setChatTarget(null); }}>
                    {t('share.chat.again', '다른 채팅방에 보내기')}
                  </SecondaryBtn>
                  {/* 라우트는 /talk 다 — /qtalk 은 App.tsx 에 없어 catch-all(`*`) 로 잡혀
                      대시보드로 튕겼다(#246). 대화 선택은 path 파라미터 형식을 쓴다. */}
                  <SecondaryBtn type="button" onClick={() => { navigate(`/talk/${chatSentInfo.convId}`); onClose(); }}>
                    {t('share.chat.goView', '채팅방 가서 보기')}
                  </SecondaryBtn>
                  <PrimaryBtn type="button" onClick={onClose}>{t('common.close', '닫기')}</PrimaryBtn>
                </Actions>
              </Done>
            ) : (
              <>
                <Field>
                  <Label>
                    {post.project_id
                      ? t('share.chat.targetProject', '이 프로젝트 채팅방')
                      : t('share.chat.target', '채팅방 선택')}
                  </Label>
                  <PlanQSelect
                    size="sm"
                    options={convOptions}
                    value={convOptions.find(o => o.value === chatTarget) || null}
                    onChange={(opt) => setChatTarget(opt ? Number((opt as PlanQSelectOption).value) : null)}
                    placeholder={
                      convOptions.length === 0
                        ? (t('share.chat.noneInProject', '연결된 채팅방이 없습니다') as string)
                        : (t('share.chat.placeholder', '— 선택 —') as string)
                    }
                    isClearable
                    isSearchable
                    isDisabled={convOptions.length === 0}
                  />
                </Field>
                <Field>
                  <Label>{t('share.chat.message', '메모 (선택)')}</Label>
                  <Textarea rows={2} value={chatMsg} onChange={e => setChatMsg(e.target.value)} placeholder={t('share.chat.messagePh', '같이 봐주세요') as string} />
                </Field>
                {chatError && <ErrorBox>{chatError}</ErrorBox>}
                <Actions>
                  <PrimaryBtn type="button" disabled={busy || blocked || !chatTarget} onClick={sendToChat}>{busy ? '...' : t('share.chat.send', '채팅방에 보내기')}</PrimaryBtn>
                </Actions>
              </>
            )}
          </TabPanel>
        )}
      </Dialog>
    </Backdrop>
  );
};

export default PostShareModal;

// ─── styled ───
const Backdrop = styled.div`
  position: fixed; inset: var(--pq-popup-top, 0px) 0 0; background: rgba(15,23,42,0.4);
  display: flex; align-items: center; justify-content: center; z-index: 1000;
  padding: 20px;
`;
const Dialog = styled.div`
  background: #fff; border-radius: 14px; max-width: 520px; width: 100%;
  max-height: 90vh; overflow-y: auto;
  box-shadow: 0 20px 60px rgba(0,0,0,0.2);
`;
const Header = styled.div`
  display: flex; align-items: center; justify-content: space-between;
  padding: 18px 22px 12px; border-bottom: 1px solid #F1F5F9;
  position: sticky; top: 0; background: #fff; z-index: 1;
`;
const Title = styled.h2`font-size:1rem;font-weight:700;color:#0F172A;margin:0;`;
const CloseBtn = styled.button`
  /* touch-target-44: 폰 터치 타깃 (theme/tokens CONTROL.touchMin). 데스크탑 크기는 그대로. */
  @media (max-width: 640px) { min-width: 44px; min-height: 44px; }

  width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center;
  background: transparent; border: none; border-radius: 6px; cursor: pointer; color: #64748B;
  &:hover { background: #F1F5F9; color: #0F172A; }
`;
const Section = styled.section`
  padding: 16px 22px; border-bottom: 1px solid #F1F5F9;
`;
// D4 #62 — 보안등급 차단 배너
const BlockedBanner = styled.div`
  margin: 14px 22px 0; padding: 10px 14px; border-radius: 10px;
  background: #FEF3C7; color: #92400E; font-size: 0.78125rem; line-height: 1.5; font-weight: 600;
  border: 1px solid #FDE68A;
`;
const SectionTitle = styled.h3`font-size:0.8125rem;font-weight:700;color:#0F172A;margin:0 0 10px 0;`;
const CheckRow = styled.div`margin-bottom:8px;`;
const CheckLabel = styled.label`
  display: flex; align-items: flex-start; gap: 10px; cursor: pointer;
  padding: 10px 12px; border: 1px solid #E2E8F0; border-radius: 10px;
  transition: background 0.15s, border-color 0.15s;
  &:hover { background: #F8FAFC; border-color: #CBD5E1; }
  input[type="checkbox"] {
    margin-top: 2px; width: 16px; height: 16px; cursor: pointer;
    accent-color: #14B8A6;
  }
`;
const CheckTexts = styled.div`display:flex;flex-direction:column;gap:2px;flex:1;min-width:0;`;
const CheckTitle = styled.span`font-size:0.8125rem;font-weight:600;color:#0F172A;`;
const CheckDesc = styled.span`font-size:0.6875rem;color:#64748B;line-height:1.5;`;
// URL 카드
// #378 후속 — 공개 링크에 첨부가 어떻게 나가는지. 장황하지 않게, 표처럼 한눈에.
const AttachScopeCard = styled.div`
  border: 1px solid #e2e8f0; border-radius: 10px;
  padding: 10px 12px; margin-bottom: 8px; background: #f8fafc;
`;
const AttachScopeTitle = styled.div`
  font-size: 0.75rem; font-weight: 700; color: #334155; margin-bottom: 6px;
`;
const AttachScopeList = styled.div`
  display: flex; flex-direction: column; gap: 4px;
`;
const AttachScopeRow = styled.div`
  display: flex; align-items: center; gap: 8px; min-width: 0;
`;
const AttachScopeName = styled.div`
  flex: 1; min-width: 0; font-size: 0.75rem; color: #475569;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
`;
const AttachScopeTag = styled.span<{ $public: boolean }>`
  flex-shrink: 0; font-size: 0.6875rem; font-weight: 600;
  padding: 2px 7px; border-radius: 999px;
  color: ${(p) => (p.$public ? '#9a3412' : '#0f766e')};
  background: ${(p) => (p.$public ? '#ffedd5' : '#ccfbf1')};
`;
const AttachScopeAction = styled.button`
  margin-top: 8px; background: none; border: none; padding: 0; cursor: pointer;
  font-size: 0.75rem; font-weight: 600; color: #E11D48;
  &:hover:not(:disabled) { text-decoration: underline; }
  &:disabled { color: #cbd5e1; cursor: not-allowed; }
`;
const AttachScopeError = styled.div`
  margin-top: 6px; font-size: 0.6875rem; color: #B45309;
`;

const SnsRow = styled.div`
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  margin-top: 8px; padding: 10px 12px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px;
`;
const SnsHint = styled.div`
  flex: 1 1 240px; min-width: 0;
  font-size: 0.75rem; line-height: 1.55; color: #64748B;
`;

const UrlCard = styled.div`
  display: flex; align-items: center; gap: 10px; padding: 10px 12px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px;
`;
const UrlIcon = styled.span`
  width: 28px; height: 28px; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: #fff; color: #0F766E; border: 1px solid #E2E8F0; border-radius: 8px;
`;
const UrlText = styled.div`
  flex: 1; min-width: 0; font-size: 0.75rem; color: #334155;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
`;
const CopyBtn = styled.button`
  flex-shrink: 0; padding: 7px 12px; font-size: 0.75rem; font-weight: 700; color: #0F766E;
  background: #F0FDFA; border: 1px solid #14B8A6; border-radius: 8px; cursor: pointer; white-space: nowrap;
  display: inline-flex; align-items: center; gap: 4px;
  &:hover { background: #14B8A6; color: #fff; }
`;

// 탭
const TabBar = styled.div`
  display: flex; padding: 0 22px; gap: 4px;
  border-bottom: 1px solid #F1F5F9;
`;
const TabBtn = styled.button<{ $active: boolean }>`
  display: inline-flex; align-items: center; gap: 6px;
  padding: 10px 14px; margin-bottom: -1px;
  font-size: 0.8125rem; font-weight: 600;
  background: transparent; border: none; cursor: pointer;
  color: ${p => p.$active ? '#0F766E' : '#64748B'};
  border-bottom: 2px solid ${p => p.$active ? '#14B8A6' : 'transparent'};
  transition: color 0.15s, border-color 0.15s;
  &:hover { color: #0F766E; }
`;
const TabPanel = styled.div`padding: 16px 22px 20px;`;

const Field = styled.div`display:flex;flex-direction:column;gap:5px;margin-bottom:10px;`;
const Label = styled.label`font-size:0.75rem;font-weight:600;color:#0F172A;`;
const Input = styled.input`
  width: 100%; padding: 8px 10px; font-size: 0.8125rem; color: #0F172A;
  border: 1px solid #E2E8F0; border-radius: 8px; background: #fff;
  &:focus { outline: none; border-color: #14B8A6; }
`;
const Textarea = styled.textarea`
  width: 100%; padding: 8px 10px; font-size: 0.8125rem; color: #0F172A;
  border: 1px solid #E2E8F0; border-radius: 8px; background: #fff; resize: vertical;
  font-family: inherit;
  &:focus { outline: none; border-color: #14B8A6; }
`;
const Actions = styled.div`display:flex;justify-content:flex-end;gap:6px;margin-top:8px;`;
const PrimaryBtn = styled.button`
  padding: 8px 16px; font-size: 0.8125rem; font-weight: 700; color: #fff; background: #14B8A6;
  border: none; border-radius: 8px; cursor: pointer;
  &:hover:not(:disabled) { background: #0D9488; }
  &:disabled { background: #CBD5E1; cursor: not-allowed; }
`;
const SecondaryBtn = styled.button`
  padding: 8px 14px; font-size: 0.8125rem; font-weight: 600; color: #334155;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 8px; cursor: pointer;
  &:hover { border-color: #CBD5E1; background: #F8FAFC; }
`;
const ErrorBox = styled.div`font-size:0.75rem;color:#DC2626;background:#FEF2F2;padding:8px 10px;border-radius:6px;margin-bottom:6px;`;

// 발송 완료 화면
const Done = styled.div`
  display: flex; flex-direction: column; align-items: center; gap: 12px;
  padding: 12px 4px;
`;
const DoneIcon = styled.div<{ $tone: 'ok' | 'warn' }>`
  width: 44px; height: 44px; border-radius: 50%;
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 1.25rem; font-weight: 700;
  background: ${p => p.$tone === 'ok' ? '#F0FDFA' : '#FFF7ED'};
  color: ${p => p.$tone === 'ok' ? '#0F766E' : '#C2410C'};
  border: 1px solid ${p => p.$tone === 'ok' ? '#14B8A6' : '#FED7AA'};
`;
const DoneTitle = styled.div`
  font-size: 0.875rem; font-weight: 600; color: #0F172A;
  text-align: center; line-height: 1.5; max-width: 380px;
`;
