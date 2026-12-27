// 새 메일 임시저장 화면 조각 (2026-12-27 · docs/MAIL_MULTI_DRAFT_DESIGN.md §5) — 상태는 useComposeDraft 하나가 갖는다.
//   ComposeDraftList   «임시저장» 탭의 목록  ·  ComposeDraftNotes  작성 폼 위 안내(불러옴·다른 임시저장 N개)
//   ComposeDraftStatusLine  작성 폼 아래 저장 상태
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { mediaPhone } from '../../theme/breakpoints';
import { toAddrList } from './mailTypes';
import type { ComposeDraftItem, ComposeDraftStatus as Status, useComposeDraft } from './useComposeDraft';
import {
  ThreadList, ThreadItem, ThreadRow1, ThreadRow1Right, ThreadSender, ThreadTime, ThreadSubject, ThreadSubjectText, ThreadPreview,
  SentTag, EmptyList, EmptyText, NoAcctHint, Loading, Spinner, ListClip, ClipIcon, ErrorBar,
  RestoredDraftNote, RestoredDraftDiscard, ComposeDraftStatus, DraftReloadBtn,
} from './MailPage.styles';

type Draft = ReturnType<typeof useComposeDraft>;

/** AI 앱이 만든 초안이면 그 앱 이름, 사람이 쓴 것이면 '' */
function useMadeBy() {
  const { t } = useTranslation('qmail');
  return (via: string | null | undefined): string => {
    if (!via || !via.startsWith('agent:')) return '';
    const v = via.slice(6);
    const app = v === 'openai' ? 'ChatGPT' : v === 'anthropic' ? 'Claude' : v === 'cue' ? 'Cue'
      : (t('sentViaAgentGeneric', { defaultValue: 'AI 앱' }) as string);
    return t('drafts.madeBy', { app, defaultValue: '{{app}} 작성' }) as string;
  };
}

/** onRemoved — 지운 것이 지금 열려 있는 초안이면 폼도 닫아야 한다 */
export function ComposeDraftList({ draft, onOpen, onRemoved }: { draft: Draft; onOpen: (id: number) => void; onRemoved: (id: number) => void }) {
  const { t } = useTranslation('qmail');
  const { formatTimeAgo } = useTimeFormat();
  const madeBy = useMadeBy();
  const [ask, setAsk] = useState<ComposeDraftItem | null>(null);
  const [failed, setFailed] = useState(false);
  const subjectOf = (d: ComposeDraftItem) => (d.subject || '').trim() || (t('drafts.noSubject', { defaultValue: '(제목 없음)' }) as string);

  if (draft.listState === 'loading') return <Loading><Spinner />{t('loading', { defaultValue: '불러오는 중…' }) as string}</Loading>;
  if (draft.listState === 'error') {
    return (
      <EmptyList role="status">
        <EmptyText>{t('drafts.loadFailed', { defaultValue: '임시저장 목록을 불러오지 못했어요' }) as string}</EmptyText>
        <DraftReloadBtn type="button" onClick={() => { void draft.refresh(); }}>{t('compose.draftReload', { defaultValue: '다시 불러오기' }) as string}</DraftReloadBtn>
      </EmptyList>
    );
  }
  if (!draft.items.length) {
    return (
      <EmptyList data-testid="mail-drafts-empty">
        <EmptyText>{t('drafts.empty', { defaultValue: '임시저장한 새 메일이 없어요' }) as string}</EmptyText>
        <NoAcctHint>{t('drafts.emptyHint', { defaultValue: '새 메일을 쓰다 닫으면 여기에 남아요. 답장 초안은 그 메일을 열면 이어 쓸 수 있어요.' }) as string}</NoAcctHint>
      </EmptyList>
    );
  }
  return (
    <>
      {failed && <ErrorBar role="alert">{t('compose.discardFailed', { defaultValue: '임시저장 메일을 지우지 못했어요. 잠시 후 다시 시도해 주세요.' }) as string}</ErrorBar>}
      <ThreadList data-testid="mail-drafts-list">
        {draft.items.map((d) => {
          const to = toAddrList(d.to_emails);
          const ai = madeBy(d.created_via);
          return (
            <Row key={d.id}>
              <ThreadItem type="button" data-testid="mail-draft-row" data-draft-id={d.id} $active={draft.currentId === d.id} $unread={false} onClick={() => onOpen(d.id)}>
                <ThreadRow1>
                  <ThreadSender>
                    {!to.length ? (t('drafts.noRecipient', { defaultValue: '받는 사람 없음' }) as string)
                      : to.length === 1 ? to[0]
                      : (t('drafts.recipients', { first: to[0], n: to.length - 1, defaultValue: '{{first}} 외 {{n}}명' }) as string)}
                  </ThreadSender>
                  <ThreadRow1Right>
                    {!!d.attachment_file_ids?.length && (
                      <ListClip role="img" aria-label={t('thread.attachments', { count: d.attachment_file_ids.length }) as string}>
                        <ClipIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" /></ClipIcon>
                      </ListClip>
                    )}
                    <ThreadTime>{formatTimeAgo(d.updated_at)}</ThreadTime>
                  </ThreadRow1Right>
                </ThreadRow1>
                <ThreadSubject $unread={false}>
                  {ai && <SentTag data-testid="mail-draft-ai">{ai}</SentTag>}
                  {d.send_state && (
                    <StateTag data-testid="mail-draft-state">
                      {(d.send_state === 'sending' ? t('drafts.sending', { defaultValue: '보내는 중' }) : t('drafts.stuck', { defaultValue: '발송 확인 필요' })) as string}
                    </StateTag>
                  )}
                  <ThreadSubjectText>{subjectOf(d)}</ThreadSubjectText>
                </ThreadSubject>
                {d.send_state === 'stuck'
                  ? <ThreadPreview>{t('drafts.stuckHint', { defaultValue: '보내다 멈췄어요. 보낸메일에 있는지 먼저 확인해 주세요.' }) as string}</ThreadPreview>
                  : !!d.preview && <ThreadPreview>{d.preview}</ThreadPreview>}
              </ThreadItem>
              <DeleteBtn type="button" data-testid="mail-draft-delete" disabled={d.send_state === 'sending'}
                title={t('drafts.delete', { defaultValue: '지우기' }) as string}
                aria-label={t('drafts.deleteOf', { subject: subjectOf(d), defaultValue: '임시저장 지우기: {{subject}}' }) as string}
                onClick={() => { setFailed(false); setAsk(d); }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" /></svg>
              </DeleteBtn>
            </Row>
          );
        })}
      </ThreadList>
      <ConfirmDialog
        isOpen={!!ask}
        onClose={() => setAsk(null)}
        onConfirm={() => {
          const id = ask?.id;
          setAsk(null);
          if (id) void draft.remove(id).then((ok) => { if (ok) onRemoved(id); else setFailed(true); });
        }}
        title={t('compose.discardTitle', { defaultValue: '임시저장 메일 지우기' }) as string}
        message={t('drafts.deleteMsg', { subject: ask ? subjectOf(ask) : '', defaultValue: '«{{subject}}» 임시저장을 지울까요? 지운 내용은 되돌릴 수 없어요.' }) as string}
        confirmText={t('compose.discardConfirm', { defaultValue: '지우기' }) as string}
        cancelText={t('common.cancel', { defaultValue: '취소' }) as string}
        variant="danger"
      />
    </>
  );
}

export interface RestoredDraft { id: number; at: string; via: string | null }

/** 작성 폼 위 — 불러온 임시저장이면 «언제·누가 작성 + 지우고 새로 쓰기», 새 글이면 «임시저장 N개 · 보기» */
export function ComposeDraftNotes({ draft, restored, onDiscard, onShowList }: {
  draft: Draft; restored: RestoredDraft | null; onDiscard: () => void; onShowList: () => void;
}) {
  const { t } = useTranslation('qmail');
  const { formatDateTime } = useTimeFormat();
  const madeBy = useMadeBy();
  const [ask, setAsk] = useState(false);
  const others = draft.items.filter((x) => x.id !== draft.currentId).length;
  if (!restored) {
    if (!others) return null;
    return (
      <RestoredDraftNote role="status" data-testid="mail-compose-others" data-pq-writing-hide="">
        <span>{t('drafts.others', { n: others, defaultValue: '임시저장한 다른 메일 {{n}}개' }) as string}</span>
        <RestoredDraftDiscard type="button" onClick={onShowList}>{t('drafts.show', { defaultValue: '보기' }) as string}</RestoredDraftDiscard>
      </RestoredDraftNote>
    );
  }
  const ai = madeBy(restored.via);
  return (
    <>
      <RestoredDraftNote role="status" data-testid="mail-compose-restored" data-pq-writing-hide="">
        <span>
          {ai && <SentTag data-testid="mail-compose-ai">{ai}</SentTag>}
          {(restored.at
            ? t('compose.restoredDraftAt', { time: formatDateTime(restored.at), defaultValue: '임시저장된 메일을 불러왔어요 · {{time}} 저장' })
            : t('compose.restoredDraft', { defaultValue: '임시저장된 메일을 불러왔어요' })) as string}
        </span>
        <RestoredDraftDiscard type="button" data-testid="mail-compose-discard" onClick={() => setAsk(true)}>
          {t('compose.discardDraft', { defaultValue: '지우고 새로 쓰기' }) as string}
        </RestoredDraftDiscard>
      </RestoredDraftNote>
      <ConfirmDialog
        isOpen={ask}
        onClose={() => setAsk(false)}
        onConfirm={() => { setAsk(false); onDiscard(); }}
        title={t('compose.discardTitle', { defaultValue: '임시저장 메일 지우기' }) as string}
        message={t('compose.discardMsg', { defaultValue: '불러온 임시저장 메일을 지우고 빈 메일로 시작할까요? 지운 내용은 되돌릴 수 없어요.' }) as string}
        confirmText={t('compose.discardConfirm', { defaultValue: '지우기' }) as string}
        cancelText={t('common.cancel', { defaultValue: '취소' }) as string}
        variant="danger"
      />
    </>
  );
}

/** 이미 보냈거나 지운 초안의 글은 [새 임시저장으로 계속] 을 눌러야만 새 초안이 된다 — 저절로 만들면 보낸 메일이 되살아난다 */
export function ComposeDraftStatusLine({ draft }: { draft: Draft }) {
  const { t } = useTranslation('qmail');
  const text: Record<Exclude<Status, 'idle'>, string> = {
    saving: t('compose.draftSaving', { defaultValue: '임시저장 중…' }) as string,
    saved: t('compose.draftSaved', { defaultValue: '임시저장됨' }) as string,
    error: t('compose.draftFailed', { defaultValue: '임시저장 실패 — 보내기 전에 내용을 복사해 두세요' }) as string,
    loadFailed: t('compose.draftLoadFailed', { defaultValue: '저장된 초안을 불러오지 못했어요. 다시 불러올 때까지 지금 쓰는 글은 저장되지 않아요.' }) as string,
    gone: t('drafts.gone', { defaultValue: '이 임시저장은 이미 보냈거나 지웠어요. 지금 쓰는 글은 저장되지 않아요.' }) as string,
    openedGone: t('drafts.openedGone', { defaultValue: '그 임시저장은 이미 보냈거나 지웠어요. 빈 메일로 열었어요.' }) as string,
    sending: t('drafts.sendingNow', { defaultValue: '연결된 앱이 이 메일을 보내는 중이라 저장하지 못했어요.' }) as string,
    tooMany: t('drafts.tooMany', { defaultValue: '임시저장이 가득 찼어요(100개). 임시저장 목록에서 지워 주세요.' }) as string,
  };
  const { status } = draft;
  if (status === 'idle') return null;
  return (
    <ComposeDraftStatus $err={status !== 'saving' && status !== 'saved'} role="status" data-testid="mail-compose-status" data-status={status}>
      {text[status]}
      {status === 'loadFailed' && (
        <DraftReloadBtn type="button" onClick={draft.reload}>{t('compose.draftReload', { defaultValue: '다시 불러오기' }) as string}</DraftReloadBtn>
      )}
      {status === 'gone' && (
        <DraftReloadBtn type="button" data-testid="mail-compose-continue" onClick={draft.continueAsNew}>{t('drafts.continueAsNew', { defaultValue: '새 임시저장으로 계속' }) as string}</DraftReloadBtn>
      )}
    </ComposeDraftStatus>
  );
}

const Row = styled.div`
  display: flex; align-items: center; gap: 2px;
  & > :first-child { flex: 1 1 auto; min-width: 0; }
`;
const StateTag = styled(SentTag)` background: #FEF3C7; color: #92400E; `;
const DeleteBtn = styled.button`
  flex: 0 0 auto; width: 32px; height: 32px; padding: 0;
  display: inline-flex; align-items: center; justify-content: center;
  border: none; border-radius: 8px; background: transparent; color: #94A3B8; cursor: pointer;
  &:hover { background: #F1F5F9; color: #B91C1C; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 1px; }
  &:disabled { opacity: 0.4; cursor: default; }
  ${mediaPhone} { width: 44px; height: 44px; }
`;
