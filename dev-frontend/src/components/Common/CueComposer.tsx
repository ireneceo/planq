// Cue 입력줄 — Q helper 드로어(CueHelpDrawer)의 질문 칸 + 파일 붙이기 (2026-12-07 드로어에서 뺐다 — god-file 래칫).
//   N+93 — Q Talk 컴포저와 동일: 전송 아이콘이 입력란 안. Enter 전송 / Shift+Enter 줄바꿈 (IME 가드).
//   파일 붙이기는 attachBusinessId 가 있을 때만(워크스페이스 모드 · 멤버 이상 — 드로어가 정한다). docs/CUE_FILE_ATTACH_DESIGN.md
import type { RefObject } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { isEnterAction, isComposingEvent } from '../../utils/imeKey';
import CueHint from './CueHint';
import { useCueAttachments, CueAttachButton, CueAttachChips } from './CueAttach';
import type { CueFileRef } from '../../hooks/useCueChat';

interface Props {
  input: string;
  setInput: (v: string) => void;
  submit: (qOverride?: string, extra?: { files?: CueFileRef[] }) => unknown;
  submitting: boolean;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  attachBusinessId: number | null;
  /** 내 워크스페이스에 묻는 중 — 횟수를 쓰므로 «질문 한 번 = Cue N회» 를 보인다. 사용법 안내는 0회라 없음 */
  costed?: boolean;
}

export default function CueComposer({ input, setInput, submit, submitting, inputRef, attachBusinessId, costed }: Props) {
  const { t } = useTranslation('common');
  const attach = useCueAttachments(attachBusinessId);
  const attachOn = !!attachBusinessId;
  const sendCue = () => {
    if (submitting || attach.uploading || !input.trim()) return;   // 답 기다리는 중 Enter·붙여넣기로 칩만 사라지던 것(Fable N-a)
    const files = attachOn ? attach.ready : [];
    void submit(undefined, files.length ? { files } : undefined);
    if (attach.items.length) attach.clear();
  };
  return (
    <ComposerCol
      onDragOver={attachOn ? (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); } : undefined}
      onDrop={attachOn ? (e) => { const fs = Array.from(e.dataTransfer?.files || []); if (fs.length) { e.preventDefault(); attach.add(fs); } } : undefined}>
    {attachOn && <CueAttachChips items={attach.items} notice={attach.notice} onRemove={attach.remove} />}
    <InputWrap>
      {attachOn && <CueAttachButton onPick={attach.add} disabled={submitting} />}
      {/* draft-exempt: Cue 질문 칸 — 입력은 useCueChat 상태(App 루트 드로어)에 남아 닫았다 열어도 그대로, 보내면 끝나는 대화 입력(옛 CueHelpDrawer 에서 옮김) */}
      <InputTextarea
        ref={inputRef}
        value={input}
        /* ★ 입력창은 **조작법만** 말한다 (Irene 2026-08-31).
           바로 위에 "○○ 에 대해 무엇이든" 과 안내문이 이미 있어서, 입력창까지 같은 말을
           반복하면 군더더기다. 괄호도 뺀다 — 괄호 안이 곧 내용이었다. */
        placeholder={t('qhelper.inputPh') as string}
        aria-label={t('cuePanel.aria', '질문이나 할 일 입력') as string}
        onChange={e => {
          setInput(e.target.value);
          // #296 — 1줄로 시작해 내용만큼만 늘어난다. 고정 2줄이면 Q위키 팝업처럼
          //   세로가 빠듯한 화면에서 입력창이 아래에 두껍게 붙어 답답해 보인다.
          const el = e.currentTarget;
          el.style.height = 'auto';
          el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
        }}
        onKeyDown={e => {
          // Q Talk 과 동일한 입력 동작: Enter 전송 / Shift+Enter 줄바꿈.
          // IME 한글 조합 중 Enter 는 조합 확정이므로 전송 안 함 (isComposing / keyCode 229 가드).
          if (isComposingEvent(e)) return;
          if (isEnterAction(e) && !e.shiftKey) {
            e.preventDefault();
            sendCue();
          }
        }}
        onPaste={attachOn ? (e) => {
          // 화면 캡처 붙여넣기 — 파일이 있으면 파일로 붙인다(글자 붙여넣기는 그대로)
          const fs = Array.from(e.clipboardData?.files || []);
          if (fs.length) { e.preventDefault(); attach.add(fs); }
        } : undefined}
        rows={1}
      />
      <SendBtn type="button" data-testid="cue-send" onClick={sendCue} disabled={submitting || !input.trim() || (attachOn && attach.uploading)}
        title={t('qhelper.send', '보내기') as string} aria-label={t('qhelper.send', '보내기') as string}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" />
        </svg>
      </SendBtn>
    </InputWrap>
    {costed && <CostRow><CueHint action="help" unit="ask" testId="cue-ask-cost" /></CostRow>}
    </ComposerCol>
  );
}

// N+93 — Q Talk 컴포저(InputWrap)와 동일: 입력란 테두리 안에 아이콘 전송 버튼. focus-within 하이라이트.
const ComposerCol = styled.div`
  flex: 1; min-width: 0;
  display: flex; flex-direction: column;
`;
const CostRow = styled.div`padding: 4px 2px 0; line-height: 1.2;`;
const InputWrap = styled.div`
  flex: 1;
  display: flex; align-items: flex-end; gap: 8px;
  padding: 8px 10px;
  background: #F8FAFC;
  border: 1px solid #E2E8F0;
  border-radius: 10px;
  &:focus-within {
    border-color: #14B8A6;
    background: #FFFFFF;
    box-shadow: 0 0 0 3px rgba(20,184,166,0.1);
  }
`;
const InputTextarea = styled.textarea`
  flex: 1;
  border: none; background: transparent; resize: none;
  font-size: 0.8125rem; font-family: inherit;
  line-height: 1.45; color: #0F172A;
  padding: 4px 0;
  min-height: 40px; max-height: 120px;
  &:focus { outline: none; }
  &::placeholder { color: #94A3B8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }   /* 클립이 자리를 먹어 폰에서 두 줄로 잘리던 것 */
  @media (max-width: 1024px) { font-size: 1rem; }
`;
const SendBtn = styled.button`
  flex-shrink: 0;
  width: 36px; height: 36px;
  display: flex; align-items: center; justify-content: center;
  background: #0D9488; color: #FFFFFF;
  border: none; border-radius: 8px;
  cursor: pointer;
  touch-action: manipulation;
  transition: background 0.15s;
  @media (max-width: 1024px) { width: 44px; height: 44px; }
  &:hover:not(:disabled) { background: #0F766E; }
  &:disabled { background: #E2E8F0; color: #94A3B8; cursor: not-allowed; }
`;
