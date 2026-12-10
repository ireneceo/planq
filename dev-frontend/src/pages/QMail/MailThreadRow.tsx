// Q mail 목록 한 행 — MailPage.tsx 에서 옮김(동작 그대로). 행 동작(열기·답변 불필요·확인 완료·스팸 …)은 MailPage 가 넘긴다.
import React from 'react';
import { useTranslation } from 'react-i18next';
import HighlightText from '../../components/Common/HighlightText';
import MatchReason from '../../components/Common/MatchReason';
import { waitingDays, type Folder, type Thread } from './mailTypes';
import {
  ThreadItem, ThreadRow1, ThreadSender, ThreadRow1Right, ListClip, ClipIcon, ThreadTime,
  ThreadSubject, ThreadSubjectText, UnreadDot, SentTag, ClientTag, PromoteErrTag, ThreadPreview, FollowUpChip,
  ImpersonationBadge, SpamReasonBadge, UncertainBadge, UncertainInline, ReplyNeededBadge,
  InquiryBadge, HoldingBadge, RuleBadge, HandledBadge, OverdueChip, RowBtn, SendArrow,
  RowLabels, FolderChip, LabelChip, ResponsibleChip,
} from './MailPage.styles';
import { RowMeta, RowTags, RowActions } from './MailThreadRow.styles';

type RowAction = (e: React.MouseEvent, threadId: number) => void;

interface Props {
  mt: Thread;
  active: boolean;
  handled: boolean;
  promoted: boolean;
  promoteErr: { id: number; key: string } | null;
  folder: Folder;
  qDebounced: string;
  addressMode: string | null;
  dismissingId: number | null;
  onOpen: (id: number) => void;
  dismissReply: RowAction;
  markHandled: RowAction;
  markReplyNeeded: RowAction;
  markReviewRow: RowAction;
  markSpamRow: RowAction;
  /** 2026-12-08 — 목록에서 바로 «업무로» 등록(나중에 확인할 일). MailRowNotes.useMailRowTask */
  createTask: (e: React.MouseEvent, threadId: number, subject: string | null) => void;
  taskBusy: boolean;
  labelColor: (name: string) => string;
  formatTimeAgo: (v: string) => string;
  /** 메일함 책임자 표시명 — 회사 공용 메일함에 지정됐을 때만 */
  responsibleName?: string;
}

export default function MailThreadRow({
  mt, active, handled, promoted, promoteErr, folder, qDebounced, addressMode, dismissingId,
  onOpen, dismissReply, markHandled, markReplyNeeded, markReviewRow, markSpamRow, createTask, taskBusy, labelColor, formatTimeAgo, responsibleName,
}: Props) {
  const { t } = useTranslation('qmail');
  const { t: tSale } = useTranslation('qsale');
  // «업무로» — 답장은 필요 없지만 나중에 확인할 메일을 할 일로 남긴다(Irene 2026-12-08). 세 행 줄 모두 같은 단추.
  const taskBtn = (
    <RowBtn
      type="button"
      data-testid="mail-row-task"
      disabled={taskBusy}
      title={t('rowTask.hint', { defaultValue: '이 메일을 나중에 확인할 업무로 등록합니다(담당: 나).' }) as string}
      onClick={(e) => createTask(e, mt.id, mt.subject)}
    >
      {t('rowTask.button', { defaultValue: '업무로' }) as string}
    </RowBtn>
  );
  const busy = dismissingId === mt.id;
  // «답변 필요로» — 상태 뱃지(빨간 「답변 필요」)와 글자가 같아지지 않게 방향형 어미 + 화살표(Q mail 계약 ②). 운영 #314.
  const replyNeededBtn = (
    <RowBtn
      type="button"
      data-testid="mail-row-reply-needed"
      disabled={busy}
      title={t('actions.markReplyNeededHint', { defaultValue: '이 메일을 «답변 필요» 로 올립니다. 답변 필요 탭에서 이어서 처리할 수 있습니다.' }) as string}
      onClick={(e) => markReplyNeeded(e, mt.id)}
    >
      {t('actions.markReplyNeeded', { defaultValue: '답변 필요로' }) as string}
      <SendArrow aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <line x1="5" y1="12" x2="19" y2="12" /><polyline points="13 6 19 12 13 18" />
      </SendArrow>
    </RowBtn>
  );

  // ── 표시 묶음(왼쪽) — 상태를 말하는 명사들. 누르는 것이 아니다. ──
  const tags: React.ReactNode[] = [];
  // 후속 조치 신호 — "봤나" 대신 "움직여야 하나" 에 답한다. 발송 실패는 별개로 구분.
  if (mt.follow_up) {
    tags.push(mt.follow_up.kind === 'delivery_problem' ? (
      <FollowUpChip key="fu" $tone="err">{t(`delivery.${mt.follow_up.delivery_status}`) as string}</FollowUpChip>
    ) : (
      <FollowUpChip key="fu" $tone="warn">{t('thread.awaitingReply', { count: mt.follow_up.days }) as string}</FollowUpChip>
    ));
  }
  // 사칭 의심 — 서버 판정(services/mailImpersonation) 그대로. 격리된 것은 «격리» 까지 말한다.
  if (mt.impersonation) {
    tags.push(
      <ImpersonationBadge key="imp" data-testid="mail-row-impersonation" title={t('impersonation.rowHint') as string}>
        ⚠ {t(mt.status === 'spam' && mt.spam_origin === 'impersonation' ? 'impersonation.rowQuarantined' : 'impersonation.row') as string}
      </ImpersonationBadge>,
    );
  }
  // 스팸 폴더 — 왜 스팸인가(업체 스팸함 / 규칙 / 직접 표시 / 자체 판정). 사칭은 위 배지가 말한다.
  if (folder === 'spam' && mt.status === 'spam' && mt.spam_origin !== 'impersonation') {
    tags.push(
      <SpamReasonBadge key="spam" data-testid="mail-row-spam-reason">
        {t(`spamFolder.reason.${mt.spam_origin === 'provider' ? 'provider' : mt.rule_id ? 'rule' : mt.triage_criterion === 'spam_filter' ? 'filter' : 'manual'}`) as string}
      </SpamReasonBadge>,
    );
  }
  // 확인 권장 사유 — 다른 탭에서는 전부 보인다. 확인 권장 탭 안에서는 탭 이름이 이미 «확인 필요» 를 말하므로
  // 정보를 더하는 사유(자동업무·청구결제·견적계약)만 남긴다(Irene #421 «왜 체크가 나와? 필요없는 표시»).
  if (mt.status === 'uncertain' && folder !== 'uncertain') {
    tags.push(
      <UncertainBadge key="unc">
        ⚠ {t(`uncertain.${mt.uncertain_reason || 'review'}`, { defaultValue: t('uncertain.review', { defaultValue: '확인 권장' }) }) as string}
      </UncertainBadge>,
    );
  } else if (folder === 'uncertain' && !handled && mt.status === 'uncertain'
    && !!mt.uncertain_reason && !['unclear_intent', 'review'].includes(mt.uncertain_reason)) {
    tags.push(
      <UncertainInline key="unc">
        ⚠ {t(`uncertain.${mt.uncertain_reason}`, { defaultValue: t('uncertain.review', { defaultValue: '확인권장' }) }) as string}
      </UncertainInline>,
    );
  }
  // #221 — 답변 필요 표시. 답변 필요 폴더 안에서는 탭이 이미 말하므로 빼고.
  if (mt.reply_needed && folder !== 'reply_needed') {
    tags.push(<ReplyNeededBadge key="rn">{t('replyNeededBadge', { defaultValue: '답변 필요' }) as string}</ReplyNeededBadge>);
  }
  // 「문의」 — Q sale 상담 기준에 드는 메일(상태 명사). 서버가 판정을 못 했으면 필드가 없고 아무 것도 그리지 않는다.
  if (mt.is_inquiry === true) {
    tags.push(
      <InquiryBadge key="inq" title={t('inquiryBadgeHint', { defaultValue: 'Q sales 상담 목록에 들어오는 메일입니다' }) as string}>
        {t('inquiryBadge', { defaultValue: '문의' }) as string}
      </InquiryBadge>,
    );
  } else if (mt.is_inquiry_candidate === true) {
    // #449 — 수동 모드에서 자동 기준에만 드는 메일.
    tags.push(
      <InquiryBadge key="inq" $candidate data-testid="mail-inquiry-candidate" title={t('inquiryBadgeCandidateHint') as string}>
        {t('inquiryBadgeCandidate') as string}
      </InquiryBadge>,
    );
  }
  // 2026-09-10 — 임시 답변으로 남겨둔 것: 목록이 "왜 아직 여기 있는지" 를 말한다.
  if (mt.reply_needed && mt.reply_needed_reason === 'holding') {
    tags.push(
      <HoldingBadge key="hold" title={t('thread.holdingHint', { defaultValue: '임시 답변을 보냈고, 아직 본 답변이 남아 있습니다' }) as string}>
        {t('thread.holding', { defaultValue: '임시답변' }) as string}
      </HoldingBadge>,
    );
  }
  // 답변 필요 폴더 — 오래 방치된 문의를 눈에 띄게.
  if (folder === 'reply_needed' && !handled && waitingDays(mt.reply_needed_at) >= 3) {
    tags.push(
      <OverdueChip key="od">
        {t('reply.waitingDays', { defaultValue: '{{n}}일 경과', n: waitingDays(mt.reply_needed_at) }) as string}
      </OverdueChip>,
    );
  }
  // 학습된 규칙으로 자동 분류된 메일임을 밝힌다 — 사용자 모르게 걸러지면 안 된다(설정 > 메일 분류 규칙에서 지울 수 있다).
  if (mt.rule_id) {
    tags.push(
      <RuleBadge key="rule" title={t('rules.appliedHint', { defaultValue: '설정에서 이 규칙을 확인하고 지울 수 있습니다' }) as string}>
        {t('rules.applied', { defaultValue: '규칙으로 자동 분류됨' })}
      </RuleBadge>,
    );
  }

  // ── 버튼 묶음(오른쪽) — 폴더마다 그 자리에서 끝낼 수 있는 처리. ──
  let actions: React.ReactNode = null;
  if ((folder === 'reply_needed' || folder === 'uncertain') && handled) {
    actions = <HandledBadge>{t('actions.handledDone', { defaultValue: '처리됨' }) as string}</HandledBadge>;
  } else if (folder === 'reply_needed') {
    // 답장을 보내면 reply_needed 는 서버가 끈다. 여기 남는 문은 답하지 않아도 되는 메일을 내리는 문.
    actions = (
      <>
        <RowBtn
          type="button"
          disabled={busy}
          title={t('reply.dismissHint', { defaultValue: '답장하지 않아도 되는 메일입니다. 확인 권장으로 내려갑니다.' }) as string}
          onClick={(e) => dismissReply(e, mt.id)}
        >
          {t('reply.dismiss', { defaultValue: '답변 불필요' }) as string}
        </RowBtn>
        {taskBtn}
      </>
    );
  } else if (folder === 'uncertain') {
    // 확인 권장 — 판단이 끝난 메일을 여기서 바로 내린다. 원본은 그대로(전체 탭에 남는다).
    actions = (
      <>
        <RowBtn type="button" data-testid="mail-row-handled" disabled={busy} onClick={(e) => markHandled(e, mt.id)}>
          {t('actions.markHandled', { defaultValue: '확인 완료' }) as string}
        </RowBtn>
        {replyNeededBtn}
        {taskBtn}
        <RowBtn type="button" $danger disabled={busy} onClick={(e) => markSpamRow(e, mt.id)}>
          {t('actions.markSpam', { defaultValue: '스팸' }) as string}
        </RowBtn>
      </>
    );
  } else if (!mt.reply_needed && !handled) {
    // 운영 #314 — 어느 탭에서도 답변 필요로 올릴 수 있어야 한다. 이미 답변 필요인 건 다시 올릴 이유가 없다.
    actions = (
      <>
        {/* 2026-10-15 — 자동·마케팅 폴더에서만: «확인 권장으로» */}
        {folder === 'marketing' && (
          <RowBtn
            type="button"
            data-testid="mail-row-review"
            disabled={busy}
            title={t('actions.markReviewHint', { defaultValue: '이 메일을 «확인 권장» 으로 올립니다.' }) as string}
            onClick={(e) => markReviewRow(e, mt.id)}
          >
            {t('actions.markReview', { defaultValue: '확인 권장으로' }) as string}
          </RowBtn>
        )}
        {replyNeededBtn}
        {taskBtn}
      </>
    );
  }

  return (
    <ThreadItem
      type="button"
      data-testid="mail-thread-row"
      data-thread-id={mt.id}
      $active={active}
      $unread={mt.unread_count > 0}
      $handled={handled}
      onClick={() => onOpen(mt.id)}
      // ★ 2026-09-16 (Irene: "메일목록에서 … 상담리스트로 보내기 기능이 있어야 할 것 같아.")
      //   행 자체가 <button> 이라 안에 메뉴 버튼을 넣을 수 없다(중첩 button = 유효하지 않은 HTML).
      //   그래서 **우클릭 메뉴 한 곳**(AppContextMenu)에 동작을 선언한다.
      //   이미 고객에 연결된 스레드는 상담이 아니라 그 고객의 이력이므로 내지 않는다.
      {...(mt.client ? {} : {
        'data-pq-context': 'sale-promote',
        'data-pq-context-label-sale-promote': t('actions.promoteToSale', { defaultValue: '상담으로 보내기' }) as string,
        'data-ctx-thread-id': String(mt.id),
      })}
    >
      <ThreadRow1>
        <ThreadSender>
          {/* 보낸 사람 = 실제 발신자(메일 헤더의 이름). 여태 내 메일함 이름
              (account.display_name)을 그려서 PlanQ 알림이 내 계정명으로 보였다.
              연결된 고객 이름도 발신자를 가리면 안 된다 — 고객 연결은 별도 칩으로 표시된다. */}
          {/* #164 — 이름이 없을 땐 전체 이메일 주소 대신 @ 앞 로컬 파트만 축약 표시(리스트 노이즈 감소). */}
          <HighlightText
            query={qDebounced}
            text={mt.counterpart?.name || mt.client?.display_name || mt.client?.company_name
              || (mt.counterpart?.email || mt.account?.email || '').split('@')[0]
              || '(unknown)'}
          />
        </ThreadSender>
        <ThreadRow1Right>
          {/* #215-I — 첨부 유무. 개수는 그리지 않고 aria/title 로만 (좁은 행 — Gmail 관례) */}
          {(mt.attachment_count || 0) > 0 && (
            <ListClip role="img" data-testid="mail-thread-attach"
              aria-label={t('thread.attachments', { count: mt.attachment_count }) as string}
              title={t('thread.attachments', { count: mt.attachment_count }) as string}>
              <ClipIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></ClipIcon>
            </ListClip>
          )}
          <ThreadTime>{formatTimeAgo(mt.last_message_at)}</ThreadTime>
        </ThreadRow1Right>
      </ThreadRow1>
      <ThreadSubject $unread={mt.unread_count > 0}>
        {mt.unread_count > 0 && <UnreadDot />}
        {/* #186 — 내가 마지막으로 보낸 스레드는 '보낸' 태그로 받은 메일과 구분.
            ★ #272 — 보낸메일함에서는 숨긴다. 이 폴더는 **메시지 단위**로 정의돼(outbound 가
            1건이라도 있으면 포함) 상대가 답장한 스레드도 들어오는데, 태그는 *마지막* 메시지
            방향을 보므로 같은 폴더 안에서 태그가 붙었다 안 붙었다 했다
            (Irene: "왜 [보낸]이란 표시가 있고 없고 달라?"). 전부 보낸 메일인 폴더라 정보량도 0. */}
        {/* #438 — 답을 기다리는 스레드는 고객 메일을 미리보기로 보여주므로 「보낸」 태그를 달지 않는다
            (태그와 미리보기가 서로 다른 메일을 가리키게 된다). */}
        {/* 2026-11-27 — 등록된 고객의 메일은 목록에서도 바로 알아보게(Irene: "고객으로 등록된게 들어온 거면 확실히 알게") */}
        {mt.client && (
          <ClientTag data-testid="mail-thread-client-tag" title={(mt.client.display_name || mt.client.company_name || '') as string}>
            {t('thread.clientTag', { defaultValue: '고객' }) as string}
          </ClientTag>
        )}
        {folder !== 'sent' && mt.last_message_direction === 'outbound' && !mt.reply_preview && (
          <SentTag>{t('thread.sent', { defaultValue: '보낸' }) as string}</SentTag>
        )}
        {/* 보낸메일함 — PlanQ 에서 보낸 메일은 표시를 단다(Gmail·다른 앱·AI 에서 보낸 것과 가른다). 기준은 서버 sent_via. */}
        {folder === 'sent' && mt.sent_via === 'planq' && (
          <SentTag data-testid="mail-sent-via-planq-tag">{t('sentVia.tag', { defaultValue: 'PlanQ 발송' }) as string}</SentTag>
        )}
        {/* 보냈다는 것은 **행에 조용히** 남긴다 — 성공 토스트는 쓰지 않는다(운영 규칙). */}
        {promoted && (
          <SentTag data-testid="mail-promoted-mark">
            {t('actions.promotedToSale', { defaultValue: '상담으로 보냄' }) as string}
          </SentTag>
        )}
        {promoteErr && promoteErr.id === mt.id && (
          <PromoteErrTag data-testid="mail-promote-error" role="status">
            {tSale(`promoteError.${promoteErr.key}`) as string}
          </PromoteErrTag>
        )}
        <ThreadSubjectText data-testid="mail-thread-subject-text" title={mt.subject || undefined}>
          <HighlightText text={mt.subject || '(no subject)'} query={qDebounced} />
        </ThreadSubjectText>
      </ThreadSubject>
      {(mt.reply_preview || mt.last_message_preview) && (
        <ThreadPreview data-testid="mail-thread-preview">
          <HighlightText text={(mt.reply_preview || mt.last_message_preview) as string} query={qDebounced} />
        </ThreadPreview>
      )}
      {/* 2026-09-11 — 검색은 스레드의 **모든 메시지**(본문·제목·보낸 사람)를 본다. 행에 안 보이는 곳에서
          맞았으면 서버가 준 주변 문장을 한 줄로 보여 "왜 떴는지" 를 알린다(services/mailSearchMatch). */}
      {qDebounced && mt.match?.snippet && (
        <MatchReason field={mt.match.field} snippet={mt.match.snippet} query={qDebounced} />
      )}
      {/* 2026-12-10 — 표시와 버튼을 **한 줄**(RowMeta)에: 표시 묶음은 왼쪽, 버튼 묶음은 오른쪽.
          자리가 모자라면 버튼 묶음만 통째로 아랫줄(오른쪽)로 내려가고 표시는 표시끼리 윗줄에 모인다
          (Irene «버튼이 많이 생기면서 태그가 좌측으로 밀리고 … 가능하면 한 줄로, 밀리면 위 표시 옆으로»).
          여태는 표시가 줄마다 흩어져 있었다 — 규칙 배지는 혼자 한 줄, ⚠ 자동업무는 버튼 줄 안. 회귀: --suite mailrowlayout */}
      {(tags.length > 0 || actions) && (
        <RowMeta data-testid="mail-row-meta">
          {tags.length > 0 && <RowTags data-testid="mail-row-tags">{tags}</RowTags>}
          {actions && <RowActions data-testid="mail-row-actions">{actions}</RowActions>}
        </RowMeta>
      )}
      {/* 검색은 폴더를 넘으므로, 지금 보고 있는 폴더가 아닌 곳에서 온 결과는 어디 것인지 말한다.
          같은 폴더면 붙이지 않는다 — 모든 행에 같은 칩이 붙으면 읽히지 않는다. */}
      {(mt.labels && mt.labels.length > 0) || responsibleName || ((qDebounced || addressMode) && mt.folder && mt.folder !== folder) ? (
        <RowLabels>
          {responsibleName && (
            <ResponsibleChip $color="#64748B" data-testid="mail-row-responsible">{t('responsible.chip', { name: responsibleName }) as string}</ResponsibleChip>
          )}
          {/* 주소 보기(«이 주소와 오간 메일», 보관 포함)도 폴더를 넘는다 — 검색과 같이 자리를 말한다 */}
          {(qDebounced || addressMode) && mt.folder && mt.folder !== folder && (
            <FolderChip $color="#64748B">{t(`folders.${mt.folder}`, { defaultValue: mt.folder }) as string}</FolderChip>
          )}
          {(mt.labels || []).map(l => <LabelChip key={l} $color={labelColor(l)}><HighlightText text={l} query={qDebounced} /></LabelChip>)}
        </RowLabels>
      ) : null}
    </ThreadItem>
  );
}
