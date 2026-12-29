// SaleInboxBits — Q sales 상담 목록·문의 후보의 작은 조각(이유 칩 #450 · 묶인 메일 수 · 빈 화면)
//   SaleInboxList 가 800줄을 넘지 않게 뺐다(god-file 래칫). 상담·문의 후보 두 목록이 쓴다.
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import type { SaleInboxItem, LostReason } from '../../services/sale';
import ActionButton from '../Common/ActionButton';
import HighlightText from '../Common/HighlightText';
import { DirMark, EmptyBox, EmptyTitle, EmptyDesc, Preview, SumMark } from './saleRowStyles';
import LostReasonModal from './LostReasonModal';

/** #450 — 이 행이 **왜** 상담에 있는가. 서버가 실은 판정(verdict)과 메일 폴더(mail_folder)만 읽는다
 *  (화면이 status·방향으로 다시 계산하지 않는다 — 같은 값의 공식 두 벌 금지). */
export function whyKey(it: SaleInboxItem): string | null {
  if (it.ref.kind !== 'email_thread') return it.meta?.promoted ? 'promoted' : null;
  const v = it.meta?.verdict as string | undefined;
  if (v === 'webform') return 'webform';
  if (v === 'promoted') return 'promoted';
  if (v === 'personal') return 'personal';
  if (v === 'replied') return it.meta?.mail_folder === 'reply_needed' ? 'replied_needs' : 'replied_theirs';
  return null;
}

const WhyTag = styled.span`
  flex-shrink: 0; padding: 1px 6px; border-radius: 4px;
  background: #F1F5F9; color: #475569; font-size: 0.6875rem; font-weight: 600; cursor: default;
`;
/** 행 칩 — 이 행이 **왜** 상담에 있는가(메일함 «내 차례» 축과 상담 «관계» 축의 차이를 말한다). */
/** 미리보기 앞 «받음/보냄» — 메일 행은 meta.direction · 등록 고객 행은 그 고객 최신 메일(meta.mail.direction, 2026-11-27) */
export function previewDirection(it: SaleInboxItem): 'inbound' | 'outbound' | null {
  const dir = it.ref.kind === 'email_thread' ? it.meta?.direction
    : it.ref.kind === 'client' ? (it.meta?.mail as { direction?: string } | undefined)?.direction : null;
  return dir === 'inbound' || dir === 'outbound' ? dir : null;
}

/** 내용 한 줄 — 저장된 Cue 요약이 있으면 그 첫 줄, 없으면 마지막 메일 미리보기(누가 쓴 것인지 앞에 적는다 · 2026-10-23).
 *  검색 중에는 원문을 보인다 — 걸린 낱말이 어디 있는지 보여야 한다. 상담·문의 후보 두 목록이 같이 쓴다. */
export const InboxPreviewLine: React.FC<{ it: SaleInboxItem; q: string }> = ({ it, q }) => {
  const { t } = useTranslation('qsale');
  const sum = !q ? (it.meta?.ai_summary_line as string | undefined) : undefined;
  if (sum) return <Preview $lead={!it.title} data-testid={`sale-row-summary-${it.id}`}><SumMark>{t('mailSummary.mark') as string}</SumMark>{sum}</Preview>;
  if (!it.preview) return it.title ? null : <Preview $muted>{t('inbox.noBody') as string}</Preview>;
  const dir = previewDirection(it);
  return (
    <Preview $lead={!it.title}>
      {dir && <DirMark $out={dir === 'outbound'}>{t(dir === 'outbound' ? 'inbox.dirOut' : 'inbox.dirIn') as string}</DirMark>}
      <HighlightText text={it.preview} query={q} />
    </Preview>
  );
};

export const InboxWhyTag: React.FC<{ it: SaleInboxItem }> = ({ it }) => {
  const { t } = useTranslation('qsale');
  const k = whyKey(it);
  if (!k) return null;
  return (
    <WhyTag data-testid={`sale-inbox-why-${it.id}`} title={t(`inbox.whyHint.${k}`, { defaultValue: '' }) as string}>
      {t(`inbox.why.${k}`) as string}
    </WhyTag>
  );
};

/** 같은 사람의 메일이 한 줄로 묶였으면 몇 건인지(2건 이상일 때만) — 서버 services/saleMailBundle 이 센 값 그대로 */
export const ThreadCountTag: React.FC<{ it: SaleInboxItem }> = ({ it }) => {
  const { t } = useTranslation('qsale');
  const n = Number((it.meta as { thread_count?: number } | undefined)?.thread_count || 0);
  if (n < 2) return null;
  return <WhyTag data-testid={`sale-inbox-threads-${it.id}`}>{t('inbox.threadCount', { n }) as string}</WhyTag>;
};

/** 상담이 비었을 때 — 메일에서 온 문의 후보가 있으면 그 탭으로 가는 길을 준다(2026-12-26 · 자동 유입을 없애 상담이 빌 수 있다) */
export const InboxEmpty: React.FC<{ candidates: number; onOpenCandidates?: () => void }> = ({ candidates, onOpenCandidates }) => {
  const { t } = useTranslation('qsale');
  const has = candidates > 0 && !!onOpenCandidates;
  return (
    <EmptyBox>
      <EmptyTitle>{t(has ? 'inbox.empty.titleWithCandidates' : 'inbox.empty.title') as string}</EmptyTitle>
      <EmptyDesc>{(has ? t('inbox.empty.bodyWithCandidates', { n: candidates }) : t('inbox.empty.body')) as string}</EmptyDesc>
      {has && (
        <EmptyCta>
          <ActionButton tone="secondary" size="sm" data-testid="sale-inbox-open-candidates" onClick={onOpenCandidates}>
            {t('candidate.open') as string}
          </ActionButton>
        </EmptyCta>
      )}
    </EmptyBox>
  );
};
const EmptyCta = styled.div`margin-top: 14px; display: flex; justify-content: center;`;

/** 목록에서 «불발» 을 고르면 사유를 받는다 — 상세·우측 패널과 **같은** LostReasonModal(2026-10-08 0-J).
 *  서버는 사유 없는 불발을 400(lost_reason_required)으로 막으므로, 옛 목록 칩은 언제나 «저장 실패» 였다. */
export function LostAskModal({ item, businessId, onClose, onConfirm }: {
  item: SaleInboxItem | null; businessId: number; onClose: () => void;
  onConfirm: (it: SaleInboxItem, extra: { lost_reason: LostReason; lost_note: string }) => Promise<void>;
}) {
  return (
    <LostReasonModal open={!!item} businessId={businessId}
      clientId={item?.client_id || (item?.ref.kind === 'client' ? item.ref.id : 0)}
      onClose={onClose}
      onConfirm={async (reason, note) => { const it = item; onClose(); if (it) await onConfirm(it, { lost_reason: reason, lost_note: note }); }} />
  );
}

/** 줄 끝 ✕ 아이콘 — 목록에서 네 번 같은 모양을 그려서 한 벌로 뺐다 */
export const XIcon: React.FC = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2.4" strokeLinecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
);
