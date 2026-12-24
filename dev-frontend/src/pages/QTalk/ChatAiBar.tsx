// 채팅 «+ → AI 로 쓰기» 바 (2026-12-14 Irene «채팅할 때도 AI로 보내기 두면 좋겠어. email 처럼 말 대충해도 제대로 보내지게»).
//
// ★ 새로 그리지 않는다 — 메일 AI 요청 바(`QMail/MailAiBar` → Cue 바 껍데기 `components/Common/cueBarShell`)를 그대로 쓴다.
// ★ 결과는 **입력칸에 채우기만** 한다 — 보내기는 사람이 기존 전송 버튼으로(메일·관리자 AI 초안과 같은 계약, 자동 발송 없음).
//   입력칸이 비어 있으면 «AI 로 작성»(지시 필수), 있으면 «AI 로 다듬기»(지시 비워도 Enter = 그대로 다듬기).
//   덮어쓰기 전 글을 들고 있다가 [되돌리기] 한 번.
// ChatPanel.tsx 는 god-file 래칫 대상이라 본체를 여기 두고, 그쪽엔 상태·메뉴·렌더 몇 줄만 둔다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { apiFetch } from '../../contexts/AuthContext';
import MailAiBar from '../QMail/MailAiBar';

interface Props {
  businessId: number;
  conversationId: number;
  /** 지금 입력칸 글 — 있으면 다듬기 */
  draft: string;
  /** 입력칸 채우기(초안 저장까지 — 부르는 쪽이 draft 계약을 지킨다) */
  onFill: (text: string) => void;
  onClose: () => void;
}

export default function ChatAiBar({ businessId, conversationId, draft, onFill, onClose }: Props) {
  const { t } = useTranslation('qtalk');
  const [instruction, setInstruction] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [undo, setUndo] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const hasDraft = !!draft.trim();

  useEffect(() => { inputRef.current?.focus(); }, []);
  // 사람이 채운 글을 고치기 시작하면 되돌리기는 뜻을 잃는다 — 지운다
  const filledRef = useRef<string | null>(null);
  useEffect(() => { if (undo !== null && filledRef.current !== null && draft !== filledRef.current) setUndo(null); }, [draft, undo]);

  const run = useCallback(async () => {
    const ins = instruction.trim();
    if (busy || (!ins && !hasDraft)) return;
    setBusy(true); setError(null);
    try {
      const r = await apiFetch(`/api/conversations/${businessId}/${conversationId}/ai-compose`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instruction: ins || undefined, current_draft: hasDraft ? draft : undefined }),
      });
      const j = await r.json().catch(() => ({}));
      if (!j.success || !j.data?.suggestion) {
        const code = j.code || j.message;
        const map: Record<string, string> = {
          cue_usage_limit_exceeded: t('chat.ai.limit', '이번 달 Cue 사용량을 모두 썼어요.') as string,
          ai_unavailable: t('chat.ai.unavailable', 'Cue 를 잠시 쓸 수 없어요. 조금 뒤 다시 해 주세요.') as string,
          instruction_required: t('chat.ai.needInstruction', '어떤 메시지를 쓸지 한 줄로 알려 주세요.') as string,
        };
        setError(map[code] || (r.status === 429 ? t('chat.ai.tooMany', '요청이 많아요. 잠시 뒤 다시 해 주세요.') as string : t('chat.ai.failed', 'Cue 로 쓰지 못했어요. 다시 해 주세요.') as string));
        return;
      }
      const text = String(j.data.suggestion);
      setUndo(draft);
      filledRef.current = text;
      onFill(text);
      setInstruction('');
    } catch {
      setError(t('chat.ai.failed', 'Cue 로 쓰지 못했어요. 다시 해 주세요.') as string);
    } finally {
      setBusy(false);
    }
  }, [instruction, busy, hasDraft, businessId, conversationId, draft, onFill, t]);

  return (
    <Wrap data-testid="chat-ai-bar"
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <Row>
        <BarSlot>
          <MailAiBar
            testId="chat-ai-input"
            cueAction="chat_compose"
            value={instruction}
            onChange={setInstruction}
            onSubmit={() => { void run(); }}
            onEmptySubmit={() => setError(t('chat.ai.needInstruction', '어떤 메시지를 쓸지 한 줄로 알려 주세요.') as string)}
            busy={busy}
            allowEmpty={hasDraft}
            inputRef={inputRef}
            placeholder={(hasDraft
              ? t('chat.ai.refinePlaceholder', '입력칸 글을 Cue 가 다듬어요 · 바라는 점을 적거나 그냥 Enter')
              : t('chat.ai.writePlaceholder', '대충 말해 주세요 (예: 내일 3시 미팅 되는지 물어봐) · Enter')) as string}
            ariaLabel={t('chat.ai.label', 'Cue 에게 요청') as string}
            sendLabel={(hasDraft ? t('chat.ai.refine', 'Cue 다듬기') : t('chat.ai.write', 'Cue 초안')) as string}
          />
        </BarSlot>
        <CloseBtn type="button" onClick={onClose} aria-label={t('chat.ai.close', 'Cue 초안 닫기') as string}
          title={t('chat.ai.close', 'Cue 초안 닫기') as string} data-testid="chat-ai-close">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M18 6L6 18M6 6l12 12" /></svg>
        </CloseBtn>
      </Row>
      {(error || undo !== null) && (
        <Hint role={error ? 'alert' : 'status'} $error={!!error}>
          {error || t('chat.ai.filled', '입력칸에 넣었어요 — 확인하고 보내기를 누르세요.')}
          {!error && undo !== null && (
            <UndoBtn type="button" data-testid="chat-ai-undo"
              onClick={() => { onFill(undo); setUndo(null); filledRef.current = null; }}>
              {t('chat.ai.undo', '되돌리기')}
            </UndoBtn>
          )}
        </Hint>
      )}
    </Wrap>
  );
}

const Wrap = styled.div`
  padding: 0 0 8px;
`;
const Row = styled.div`
  display: flex; align-items: center; gap: 6px;
`;
const BarSlot = styled.div`
  flex: 1; min-width: 0;
`;
const CloseBtn = styled.button`
  flex-shrink: 0; width: 36px; height: 36px; border: none; border-radius: 8px;
  background: transparent; color: #64748B; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
  &:hover { background: #F1F5F9; color: #0F172A; }
`;
const Hint = styled.div<{ $error: boolean }>`
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  font-size: 0.75rem; padding: 6px 4px 0 12px;
  color: ${(p) => (p.$error ? '#DC2626' : '#64748B')};
`;
const UndoBtn = styled.button`
  border: none; background: none; padding: 0; cursor: pointer;
  font-size: 0.75rem; font-weight: 600; color: #0D9488;
  &:hover { text-decoration: underline; }
`;
