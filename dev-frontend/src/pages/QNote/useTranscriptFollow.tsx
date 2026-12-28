// 녹음 중 녹취 «맨 끝 따라가기» + «맨 아래로» 단추 (2026-12-24 · Fable DESIGN-READY)
//
// Irene: «녹음하는 텍스트가 쳐지는게 내가 뭘 하면 그냥 가려지잖아. 맨 끝에 고정 안되고 … 다시 맨 끝을 보게 도와주는 임시 버튼»
//
// - 끄는 것은 **사용자가 위로 올렸을 때만**(scrollTop 이 줄었을 때). 바닥 거리만 보면 글이 늘거나 상자가 줄 때도 꺼진다.
// - 다시 붙이기는 크기 변화 한 곳(ResizeObserver) — 새 글·답 카드 펼침(내용이 커짐), 내 질문 묶음·준비 패널·폰 키보드(상자가 작아짐).
// - «말할 답» 이 오면 바닥 대신 그 답의 첫 줄에 멈춘다(showAnswer · 2026-12-28) — 상자가 낮으면 바닥은 아래 여백뿐이라 답이 위로 지나갔다.
//   새 문장이 오면 다시 바닥을 따라간다. 사용자가 답을 읽으며 직접 굴리면 새 문장이 올 때까지 그 자리에 둔다.
// - 꺼져 있으면 «맨 아래로» 단추. 그 사이 새 문장이 오면 빨간 점.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

const NEAR = 80;      // 아래로 내려 이 안에 들면 다시 따라간다
const GAP = 8;        // 답 위에 남기는 틈
const LEAVE = 24;     // 위로 올려 이만큼 떨어지면 그만 따라간다(글이 다듬어지며 생기는 잔움직임은 넘긴다)

/** 답 카드가 어디서 시작해 보이면 되는가 — 카드(질문)부터, 답 첫 줄까지 안 들어가면 답 상자부터, 그래도 안 되면 답 글부터 */
function answerTop(el: HTMLElement, blockId: string): number | null {
  const card = el.querySelector(`[data-block-id="${blockId}"]`);
  if (!card) return null;
  const text = card.querySelector('[data-say-answer-text]');
  const last = text || card;
  const boxTop = el.getBoundingClientRect().top;
  const lastTop = last.getBoundingClientRect().top;
  const lineBottom = lastTop + (parseFloat(getComputedStyle(last).lineHeight) || 24);
  const from = [card, text?.parentElement, last].find((n) => n && lineBottom - n.getBoundingClientRect().top + GAP <= el.clientHeight) || last;
  return from.getBoundingClientRect().top - boxTop + el.scrollTop - GAP;
}

/**
 * @param active 따라갈 화면인가(녹음 중·멈춤·다른 기기 녹음 보기)
 * @param resetKey 바뀌면 처음부터 다시 따라간다(노트·단계)
 * @param sentenceCount 확정 문장 수 — 늘면 «새 내용»
 */
export function useTranscriptFollow(active: boolean, resetKey: string, sentenceCount: number) {
  const elRef = useRef<HTMLDivElement | null>(null);
  const roRef = useRef<ResizeObserver | null>(null);
  const followRef = useRef(true);
  const activeRef = useRef(active);
  activeRef.current = active;
  const lastTopRef = useRef(0);
  /** 멈춰 보여 줄 답 카드 · 'hold' = 사용자가 답을 읽으며 직접 굴림(그 자리에 둔다) */
  const pinRef = useRef<{ id: string } | 'hold' | null>(null);
  const [pinTick, setPinTick] = useState(0);
  const [following, setFollowing] = useState(true);
  const [seenCount, setSeenCount] = useState(sentenceCount);

  const setFollow = useCallback((v: boolean) => { followRef.current = v; setFollowing(v); }, []);

  const stick = useCallback(() => {
    const el = elRef.current;
    if (!el || !activeRef.current || !followRef.current) return;
    const pin = pinRef.current;
    if (pin !== 'hold') el.scrollTop = (pin && answerTop(el, pin.id)) ?? el.scrollHeight;
    lastTopRef.current = el.scrollTop;
  }, []);

  /** 녹취 상자(스크롤 되는 것) — 첫 자식이 내용 감싸개 */
  const boxRef = useCallback((el: HTMLDivElement | null) => {
    roRef.current?.disconnect();
    roRef.current = null;
    elRef.current = el;
    if (!el) return;
    const ro = new ResizeObserver(stick);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    roRef.current = ro;
  }, [stick]);

  const onScroll = useCallback(() => {
    const el = elRef.current;
    if (!el || el.clientHeight === 0) return;   // 숨은 탭
    const top = el.scrollTop;
    const dist = el.scrollHeight - top - el.clientHeight;
    const up = top < lastTopRef.current - 1;
    if (pinRef.current && Math.abs(top - lastTopRef.current) > 1) pinRef.current = dist < NEAR && !up ? null : 'hold';
    lastTopRef.current = top;
    if (up) { if (dist > LEAVE) setFollow(false); } else if (dist < NEAR) setFollow(true);
  }, [setFollow]);

  useEffect(() => { pinRef.current = null; setFollow(true); stick(); }, [active, resetKey, setFollow, stick]);
  useEffect(() => { pinRef.current = null; }, [sentenceCount]);
  // 답이 그려진 직후. 끝난 노트는 따라가지 않으므로 그 노트를 굴리는 상자를 답까지 한 번만 옮긴다.
  useLayoutEffect(() => {
    const pin = pinRef.current;
    if (activeRef.current || !pin || pin === 'hold') { stick(); return; }
    pinRef.current = null;
    const box = document.querySelector<HTMLElement>('[data-answer-scroll]');
    const top = box && answerTop(box, pin.id);
    if (box && top != null) box.scrollTop = top;
  }, [pinTick, stick]);
  useEffect(() => { if (following) setSeenCount(sentenceCount); }, [following, sentenceCount]);

  /** «말할 답» 이 왔을 때 — 답 데이터를 넣은 바로 뒤에 부른다 */
  const showAnswer = useCallback((blockId: string) => {
    pinRef.current = { id: blockId };
    setFollow(true);
    setPinTick((n) => n + 1);
  }, [setFollow]);

  const jump = useCallback(() => { pinRef.current = null; setFollow(true); stick(); }, [setFollow, stick]);

  return { boxRef, onScroll, stick, jump, showAnswer, showJump: active && !following, hasNew: !following && sentenceCount > seenCount };
}

export const TranscriptJumpButton: React.FC<{ show: boolean; hasNew: boolean; onClick: () => void }> = ({ show, hasNew, onClick }) => {
  const { t } = useTranslation('qnote');
  if (!show) return null;
  return (
    <JumpBtn type="button" onClick={onClick} data-testid="qnote-jump-bottom" data-new={hasNew ? '1' : '0'}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 5v14M19 12l-7 7-7-7" /></svg>
      {hasNew ? t('page.jump.new', '새 내용 보기') : t('page.jump.bottom', '맨 아래로')}
      {hasNew && <NewDot aria-hidden="true" />}
    </JumpBtn>
  );
};

/** 녹취 상자 + 단추가 서는 자리 — 단추는 스크롤 되는 내용이 아니라 이 틀에 붙는다 */
export const TranscriptFrame = styled.div`
  position: relative;
  flex: 1;
  /* 펼친 «내 질문» 에 밀려 0 이 되지 않게 몇 줄은 남긴다 · 넘치는 것은 여기서 자른다(아래 제목줄·입력칸을 덮었다 2026-12-25) */
  min-height: 96px;
  overflow: hidden;
  @media (max-height: 700px) { min-height: 48px; }
  body[data-keyboard-up='1'] & { min-height: 0; }
  display: flex;
  flex-direction: column;
`;

/** 내용 감싸개 — 높이 변화를 재는 대상. 간격은 녹취 상자와 같다.
 *  위아래 여백은 여기 있다 — 스크롤 상자에 두면 상자가 그 여백(144px)보다 작아지지 못한다 */
export const TranscriptBody = styled.div`
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 24px 0 120px;
  @media (max-width: 640px) { padding: 16px 0 24px; }
`;

const JumpBtn = styled.button`
  position: absolute;
  bottom: 12px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 14px;
  @media (max-width: 640px) { height: 44px; padding: 0 18px; }
  font-size: 0.8125rem;
  font-weight: 600;
  white-space: nowrap;
  color: #0f766e;
  background: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 999px;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.12);
  cursor: pointer;
  &:hover { background: #f0fdfa; border-color: #99f6e4; }
  &:focus-visible { outline: 2px solid #14b8a6; outline-offset: 2px; }
`;

const NewDot = styled.span`
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #f43f5e;
`;
