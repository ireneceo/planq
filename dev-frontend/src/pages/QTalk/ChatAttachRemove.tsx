// 채팅 메시지 첨부 하나씩·한꺼번에 빼기 (2026-12-14, Irene «파일을 한번에 올려도 하나씩 삭제되어야 하고 한번에 삭제도 되어야»)
//   여러 파일을 한 번에 올리면 한 메시지에 묶이는데, 지우는 길은 «메시지 삭제»(전부) 하나뿐이었다.
//   - 파일마다 오른쪽 위 × (데스크탑은 올려 두면, 터치 기기는 늘 보임) → 그 파일만 뺀다
//   - 파일이 2개 이상이면 [모두 내려받기] 옆 [파일 모두 삭제]
//   서버 DELETE …/messages/:msgId/attachments(routes/conversation_attachments.js) — 권한은 메시지 삭제와 같다(보낸 사람·관리자).
//   화면 갱신은 서버 신호 message:attachment_removed(attachmentTrashSignals) 가 한다 — 여기서 목록을 직접 고치지 않는다.
//   Q file 원본은 그대로 남는다(확인창이 말한다).
//   ChatPanel 은 god-file 래칫 대상이라 여기로 뺐다.
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import * as qtalkApi from '../../services/qtalk';

interface Target { msgId: number; ids: number[]; names: string[]; all: boolean; hasText: boolean }

export function useAttachRemove(businessId: number | null, conversationId: number | null) {
  const { t } = useTranslation('qtalk');
  const [target, setTarget] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const ask = (msgId: number, files: Array<{ id: number; file_name: string }>, all: boolean, hasText: boolean) => {
    setErr(null);
    setTarget({ msgId, ids: files.map((f) => f.id), names: files.map((f) => f.file_name), all, hasText });
  };

  const run = async () => {
    if (!target || !businessId || !conversationId || busy) return;
    setBusy(true);
    try {
      // 본문 없는 메시지의 파일을 모두 빼면 남는 것이 없다 — 메시지째 지운다(«삭제된 메시지» 한 줄).
      if (target.all && !target.hasText) {
        const ok = await qtalkApi.deleteMessage(businessId, conversationId, target.msgId);
        if (!ok) throw new Error('delete_failed');
      } else {
        await qtalkApi.removeMessageAttachments(businessId, conversationId, target.msgId, target.ids);
      }
      setTarget(null);
    } catch {
      setErr(t('chat.attachRemove.failed', '삭제하지 못했어요. 잠시 뒤 다시 해 주세요.'));
    } finally {
      setBusy(false);
    }
  };

  const message = !target ? '' : target.all
    ? t('chat.attachRemove.allBody', { count: target.ids.length, defaultValue: '이 메시지의 파일 {{count}}개를 모두 채팅에서 삭제할까요? 모두의 채팅에서 사라집니다. Q file 에 있는 원본은 그대로 남아요.' })
    : t('chat.attachRemove.oneBody', { name: target.names[0], defaultValue: '«{{name}}» 을(를) 이 메시지에서 삭제할까요? 모두의 채팅에서 사라집니다. 같이 올린 다른 파일과 Q file 원본은 그대로 남아요.' });

  const dialog = (
    <ConfirmDialog
      isOpen={!!target}
      onClose={() => { if (!busy) { setTarget(null); setErr(null); } }}
      onConfirm={run}
      title={target?.all ? t('chat.attachRemove.allTitle', '파일을 모두 삭제할까요?') : t('chat.attachRemove.oneTitle', '이 파일을 삭제할까요?')}
      message={err ? `${message}\n\n${err}` : message}
      confirmText={t('chat.attachRemove.confirm', '삭제')}
      variant="danger"
    />
  );
  return { ask, dialog };
}

/** 첨부 하나를 감싸는 자리 — 오른쪽 위 × 를 띄울 기준점. */
export const AttachItemWrap = styled.span`
  position: relative; display: inline-flex; max-width: 100%;
  &:hover > [data-attach-remove], &:focus-within > [data-attach-remove] { opacity: 1; }
`;

export function AttachRemoveX({ name, onClick }: { name: string; onClick: () => void }) {
  const { t } = useTranslation('qtalk');
  const label = t('chat.attachRemove.oneAria', { name, defaultValue: '파일 삭제: {{name}}' }) as string;
  return (
    <RemoveX type="button" data-attach-remove="1" data-testid="chat-attach-remove" aria-label={label} title={label}
      onClick={(e) => { e.stopPropagation(); e.preventDefault(); onClick(); }}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </RemoveX>
  );
}

export function RemoveAllButton({ count, onClick }: { count: number; onClick: () => void }) {
  const { t } = useTranslation('qtalk');
  return (
    <RemoveAll type="button" data-testid="chat-attach-remove-all" onClick={(e) => { e.stopPropagation(); onClick(); }}>
      {t('chat.attachRemove.all', { count, defaultValue: '파일 {{count}}개 모두 삭제' })}
    </RemoveAll>
  );
}

// 보이는 동그라미는 22px, 누르는 자리는 ::before 로 36px(아이콘 버튼 최소 크기)
const RemoveX = styled.button`
  position: absolute; top: -7px; right: -7px; z-index: 2;
  width: 22px; aspect-ratio: 1; padding: 0; border-radius: 50%;   /* 옆 내려받기(AttachDl)와 같은 크기 표기 */
  display: inline-flex; align-items: center; justify-content: center;
  background: #FFFFFF; color: #64748B; border: 1px solid #CBD5E1; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.15);
  cursor: pointer; opacity: 0; transition: opacity 0.12s;
  svg { width: 11px; }
  &::before { content: ''; position: absolute; inset: -7px; }
  &:hover { color: #DC2626; border-color: #FCA5A5; background: #FEF2F2; }
  &:focus-visible { opacity: 1; outline: 2px solid #14B8A6; outline-offset: 1px; }
  @media (hover: none) { opacity: 1; }
`;
const RemoveAll = styled.button`
  margin-left: 8px; padding: 4px 8px; border: none; background: transparent; border-radius: 6px;
  font: inherit; font-size: 0.75rem; color: #64748B; cursor: pointer;
  &:hover { color: #DC2626; background: #FEF2F2; }
`;
