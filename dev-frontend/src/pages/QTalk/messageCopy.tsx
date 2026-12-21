// 채팅 메시지 복사 — 눌렀을 때 «됐는지» 가 보이게 (2026-12-21 Irene «복사하기 아이콘 누르면 복사했는지 안했는지 몰라서 혼란»).
//   토스트는 쓰지 않는다(rules/ui-forms «성공 팝업/토스트 금지») — 누른 자리(버튼)와 복사된 대상(말풍선)이 말한다.
//   ① 버튼: 복사 아이콘 → 청록 ✓(실패면 빨강 !) + 버튼 위 말꼬리 «복사됨» 1.6초(실패 3초 — 직접 선택 안내)
//   ② 그 동안 도구줄이 마우스를 떼도 남는다(ChatPanel MessageToolbar $pinnedOpen·$touchActive)
//   ③ 말풍선 줄이 청록 테두리로 한 번 반짝(copyFlashCss)
//   ④ 여러 개 복사: 선택 바 [복사] 가 «✓ N개 복사됨» 으로 바뀐 뒤 선택 모드를 닫는다(실패면 닫지 않음)
//   ⑤ 화면 읽기 프로그램용 aria-live 한 칸(CopyLiveRegion)
import React from 'react';
import styled, { css, keyframes } from 'styled-components';
import { useTranslation } from 'react-i18next';

const OK_MS = 1600;
const FAIL_MS = 3000;
const BULK_MS = 1200;

/** 클립보드에 쓰고 실제로 됐는지 돌려준다 — 대체 방법(execCommand)의 결과까지 본다. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* 권한 막힘 — 아래 대체 방법 */ }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed'; ta.style.opacity = '0'; ta.style.top = '0'; ta.style.left = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  document.body.removeChild(ta);
  return ok;
}

export type CopyState = { msgId: number; ok: boolean } | null;
export type BulkCopyState = { ok: boolean; count: number } | null;

export function useMessageCopy() {
  const [state, setState] = React.useState<CopyState>(null);
  const [bulk, setBulk] = React.useState<BulkCopyState>(null);
  const [live, setLive] = React.useState('');
  const timers = React.useRef<number[]>([]);
  React.useEffect(() => () => { timers.current.forEach((x) => window.clearTimeout(x)); }, []);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };

  const copyOne = React.useCallback(async (msgId: number, text: string, liveOk: string, liveFail: string) => {
    const ok = await copyText(text);
    setState({ msgId, ok });
    setLive(ok ? liveOk : liveFail);
    later(() => setState((cur) => (cur?.msgId === msgId ? null : cur)), ok ? OK_MS : FAIL_MS);
  }, []);

  /** 여러 개 복사 — 성공이면 잠깐 보여 준 뒤 onDone(선택 모드 닫기). */
  const copyMany = React.useCallback(async (text: string, count: number, liveOk: string, liveFail: string, onDone: () => void) => {
    const ok = await copyText(text);
    setBulk({ ok, count });
    setLive(ok ? liveOk : liveFail);
    later(() => { setBulk(null); if (ok) onDone(); }, ok ? BULK_MS : FAIL_MS);
  }, []);

  return { state, bulk, live, copyOne, copyMany };
}

/** 화면 읽기 프로그램에만 들리는 한 칸 */
export const CopyLiveRegion: React.FC<{ text: string }> = ({ text }) => (
  <SrOnly role="status" aria-live="polite" data-testid="chat-copy-live">{text}</SrOnly>
);

/** 도구줄 복사 버튼의 속(아이콘 + 말꼬리). 버튼 껍데기는 ChatPanel 의 ToolBarBtn 을 그대로 쓴다. */
export const CopyButtonContent: React.FC<{ state: 'idle' | 'ok' | 'fail' }> = ({ state }) => {
  const { t } = useTranslation('qtalk');
  const [below, setBelow] = React.useState(false);
  const [align, setAlign] = React.useState<'center' | 'start' | 'end'>('center');
  const ref = React.useRef<HTMLSpanElement>(null);
  React.useLayoutEffect(() => {
    if (state === 'idle' || !ref.current) return;
    // 목록 맨 위 메시지면 말꼬리가 잘린다 — 스크롤 상자 위 끝보다 위로 나가면 아래로 뒤집는다.
    const btn = ref.current.parentElement;
    if (!btn) return;
    let box: HTMLElement | null = btn.parentElement;
    while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
    const top = box ? box.getBoundingClientRect().top : 0;
    const r = btn.getBoundingClientRect();
    setBelow(r.top - 44 < top);
    // 좌우도 화면 밖으로 안 나가게 — 실패 안내(최대 200px)는 넓다
    const half = state === 'fail' ? 104 : 40;
    const mid = (r.left + r.right) / 2;
    setAlign(mid + half > window.innerWidth - 4 ? 'end' : mid - half < 4 ? 'start' : 'center');
  }, [state]);
  return (
    <>
      <CopyIcon state={state} />
      <span ref={ref} hidden />
      {state !== 'idle' && (
        <Tip $fail={state === 'fail'} $below={below} $align={align} data-testid="chat-copy-tip" aria-hidden="true">
          {state === 'ok' ? t('chat.action.copied', '복사됨') : t('chat.action.copyFailed', '복사하지 못했어요 — 글을 길게 눌러 직접 선택해 주세요')}
        </Tip>
      )}
    </>
  );
};

/** 복사 아이콘 — 평소 복사 모양 / ok ✓ / fail ! */
export const CopyIcon: React.FC<{ state: 'idle' | 'ok' | 'fail' }> = ({ state }) => (
  <>
    {state === 'ok' ? (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>
    ) : state === 'fail' ? (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v6" /><path d="M12 16.5h.01" /></svg>
    ) : (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
      </svg>
    )}
  </>
);

/** 버튼 색 — ok 청록 / fail 빨강 (ToolBarBtn 위에 덧씌운다) */
export const copyBtnTone = (s: 'idle' | 'ok' | 'fail') => (s === 'ok'
  ? css`&&, &&:hover:not(:disabled) { background: #F0FDFA; color: #0F766E; border-color: #99F6E4; }`
  : s === 'fail' ? css`&&, &&:hover:not(:disabled) { background: #FEF2F2; color: #B91C1C; border-color: #FCA5A5; }` : css``);

const flash = keyframes`
  0% { box-shadow: inset 0 0 0 2px rgba(20, 184, 166, 0); background: transparent; }
  25% { box-shadow: inset 0 0 0 2px rgba(20, 184, 166, 0.55); background: rgba(20, 184, 166, 0.08); }
  100% { box-shadow: inset 0 0 0 2px rgba(20, 184, 166, 0); background: transparent; }
`;
/** 복사된 메시지 줄이 한 번 반짝 — MessageItem 에 붙인다 */
export const copyFlashCss = css`
  animation: ${flash} 0.9s ease-out 1;
  border-radius: 8px;
  @media (prefers-reduced-motion: reduce) { animation: none; box-shadow: inset 0 0 0 2px rgba(20, 184, 166, 0.45); }
`;

const tipIn = keyframes`from { opacity: 0; } to { opacity: 1; }`;
const Tip = styled.span<{ $fail: boolean; $below: boolean; $align: 'center' | 'start' | 'end' }>`
  /* dropdown-inline-ok: 누르는 메뉴가 아니라 1.6초 말꼬리 — 위·아래·좌우 잘림은 CopyButtonContent 가 재서 뒤집는다(--suite chatcopy 가 조상 클리핑까지 잰다) */
  position: absolute;
  ${(p) => (p.$align === 'center' ? 'left: 50%; transform: translateX(-50%);' : p.$align === 'start' ? 'left: -2px;' : 'right: -2px;')}
  ${(p) => (p.$below ? 'top: calc(100% + 6px);' : 'bottom: calc(100% + 6px);')}
  z-index: 6;
  padding: 4px 8px;
  border-radius: 6px;
  background: ${(p) => (p.$fail ? '#B91C1C' : '#0F172A')};
  color: #FFFFFF;
  font-size: 0.6875rem;
  font-weight: 600;
  line-height: 1.35;
  white-space: ${(p) => (p.$fail ? 'normal' : 'nowrap')};
  width: ${(p) => (p.$fail ? 'max-content' : 'auto')};
  max-width: ${(p) => (p.$fail ? '200px' : 'none')};
  text-align: center;
  pointer-events: none;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.18);
  animation: ${tipIn} 0.15s ease-out;
  &::after {
    content: '';
    position: absolute;
    ${(p) => (p.$align === 'center' ? 'left: 50%; margin-left: -4px;' : p.$align === 'start' ? 'left: 12px;' : 'right: 12px;')}
    border: 4px solid transparent;
    ${(p) => (p.$below
    ? `bottom: 100%; border-bottom-color: ${p.$fail ? '#B91C1C' : '#0F172A'};`
    : `top: 100%; border-top-color: ${p.$fail ? '#B91C1C' : '#0F172A'};`)}
  }
`;

const SrOnly = styled.span`
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
`;
