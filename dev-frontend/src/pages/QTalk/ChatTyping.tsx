// Q talk «○○님이 입력 중…» (2026-12-07, Irene «채팅에 글을 쓰고 있다고 표시할 수 있어? 왓츠앱처럼»)
//   보내기 = useTypingSender(입력칸 값이 사람 손으로 바뀔 때 2초 간격 신호 · 비거나 방을 옮기면 멈춤)
//   받기   = useConversationTyping(이 방 신호만 · 5초 신호 없으면 지움 · 그 사람 새 메시지가 오면 지움)
//   표시   = TypingIndicator(입력줄 바로 위에 떠 있다 — 목록 높이·스크롤을 바꾸지 않는다)
//   받는 사람·이름은 서버(services/chatTyping)가 정한다. ChatPanel 이 커서 이 파일로 뺐다.
import React, { useEffect, useRef, useState } from 'react';
import styled, { keyframes } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { onSocket, sendTyping, sendTypingStop } from '../../services/socket';

const SEND_EVERY_MS = 2000;   // 서버 THROTTLE_MS 와 같다
const FRESH_MS = 5000;        // 신호 간격(2초)보다 넉넉히 — 두 번 놓쳐도 깜빡이지 않게

/** 입력칸 값(input)이 바뀔 때 신호를 보낸다. 입력칸에 커서가 있을 때만 «치는 중» 이다 —
 *  방을 열 때 초안 복원·다른 기기 동기화로 바뀐 값은 신호를 보내지 않는다. */
export function useTypingSender(convId: number | null, input: string, inputRef: React.RefObject<HTMLElement | null>): void {
  const lastSentRef = useRef(0);
  const sentConvRef = useRef<number | null>(null);   // 지금 «치는 중» 이라고 알린 방
  const seenConvRef = useRef<number | null>(convId);

  useEffect(() => {
    if (seenConvRef.current !== convId) {   // 방이 바뀌었다 — 이번 값은 초안 복원이다
      seenConvRef.current = convId;
      return;
    }
    if (!convId) return;
    const focused = typeof document !== 'undefined' && !!inputRef.current && document.activeElement === inputRef.current;
    if (input.trim() && focused) {
      const now = Date.now();
      if (sentConvRef.current !== convId || now - lastSentRef.current >= SEND_EVERY_MS) {
        lastSentRef.current = now;
        sentConvRef.current = convId;
        sendTyping(convId);
      }
    } else if (!input.trim() && sentConvRef.current === convId) {
      sentConvRef.current = null;
      lastSentRef.current = 0;
      sendTypingStop(convId);
    }
  }, [convId, input, inputRef]);

  // 방을 옮기거나 화면을 떠나면 멈춤
  useEffect(() => () => {
    if (convId && sentConvRef.current === convId) {
      sentConvRef.current = null;
      lastSentRef.current = 0;
      sendTypingStop(convId);
    }
  }, [convId]);
}

interface TypingSignal { conversation_id: number; user_id: number; name?: string | null; typing: boolean }

/** 이 방에서 지금 치고 있는 다른 사람들의 이름(나 제외). */
export function useConversationTyping(convId: number | null, myUserId: number | null): string[] {
  const [who, setWho] = useState<Map<number, { name: string; until: number }>>(new Map());

  useEffect(() => {
    setWho(new Map());
    if (!convId) return undefined;
    const offTyping = onSocket<TypingSignal>('conversation:typing', (p) => {
      if (!p || Number(p.conversation_id) !== convId) return;
      const uid = Number(p.user_id);
      if (!uid || uid === myUserId) return;   // 같은 사람의 다른 기기
      setWho((prev) => {
        const next = new Map(prev);
        if (p.typing) next.set(uid, { name: p.name || '', until: Date.now() + FRESH_MS });
        else next.delete(uid);
        return next;
      });
    });
    // 그 사람이 보냈으면 «입력 중» 은 끝났다(멈춤 신호보다 메시지가 먼저 올 수 있다)
    const offMsg = onSocket<{ conversation_id: number; sender_id: number }>('message:new', (m) => {
      if (!m || Number(m.conversation_id) !== convId) return;
      setWho((prev) => {
        if (!prev.has(Number(m.sender_id))) return prev;
        const next = new Map(prev);
        next.delete(Number(m.sender_id));
        return next;
      });
    });
    const timer = window.setInterval(() => {
      setWho((prev) => {
        const now = Date.now();
        let changed = false;
        const next = new Map(prev);
        next.forEach((v, k) => { if (v.until <= now) { next.delete(k); changed = true; } });
        return changed ? next : prev;
      });
    }, 1000);
    return () => { offTyping(); offMsg(); window.clearInterval(timer); };
  }, [convId, myUserId]);

  return [...who.values()].map((v) => v.name);
}

export const TypingIndicator: React.FC<{ names: string[] }> = ({ names }) => {
  const { t } = useTranslation('qtalk');
  if (!names.length) return null;
  const nm = (n: string) => n || (t('typing.someone', '누군가') as string);
  const text = names.length === 1
    ? t('typing.one', { name: nm(names[0]), defaultValue: '{{name}}님이 입력 중…' })
    : names.length === 2
      ? t('typing.two', { a: nm(names[0]), b: nm(names[1]), defaultValue: '{{a}}, {{b}}님이 입력 중…' })
      : t('typing.many', '여러 명이 입력 중…');
  return (
    <Wrap role="status" aria-live="polite" data-testid="chat-typing">
      <Dots aria-hidden><i /><i /><i /></Dots>
      <Label>{text as string}</Label>
    </Wrap>
  );
};

const blink = keyframes`
  0%, 80%, 100% { opacity: 0.25; transform: translateY(0); }
  40% { opacity: 1; transform: translateY(-2px); }
`;
// 입력줄(position:relative) 위에 붙어 떠 있다 — 목록 높이를 바꾸지 않아 자동 스크롤·«맨 아래로» 판정에 영향이 없다.
const Wrap = styled.div`
  /* dropdown-inline-ok: 메뉴가 아니라 입력줄 위에 붙는 한 줄 표시(눌리지 않음) — 목록 바닥 위라 잘릴 상자가 없다 */
  position: absolute;
  left: 16px;
  bottom: 100%;
  margin-bottom: 4px;
  width: max-content;
  max-width: calc(100% - 96px);
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  background: rgba(255, 255, 255, 0.94);
  border: 1px solid #E2E8F0;
  border-radius: 12px;
  font-size: 0.75rem;
  color: #64748B;
  pointer-events: none;
  z-index: 2;
`;
const Dots = styled.span`
  display: inline-flex;
  gap: 3px;
  i {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: #14B8A6;
    animation: ${blink} 1.2s infinite ease-in-out;
  }
  i:nth-child(2) { animation-delay: 0.15s; }
  i:nth-child(3) { animation-delay: 0.3s; }
`;
const Label = styled.span`
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;
