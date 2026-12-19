// 대화방 밴드2(응대 상태·Cue·고객·소속·같은 프로젝트 다른 채널) 접기 — 2026-12-19 Irene «채팅내용에 불편해. 이 부분에서 접기로 하면 안돼??»
//   접힘 = **한 줄**(넘친 칩만 가림). 응대 상태·담당·Cue 칩은 앞에 있어 늘 보인다 — 통째로 숨기면 직원이 응대 상태를 놓친다.
//   손잡이는 **줄이 실제로 넘칠 때만** 선다(한 줄에 다 들어가는 방에 쓸모없는 버튼을 세우지 않는다).
//   상태는 사람마다 하나(scopedStorage) — 방마다 다시 접지 않게. ChatPanel 은 god-file 래칫이라 여기에 둔다.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import styled, { css } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { scopedStorage } from '../../services/accounts';   // 사람(계정)마다 — 한 브라우저를 둘이 써도 섞이지 않게

const KEY = 'qtalk_band2_collapsed';

function readCollapsed(): boolean {
  try { return scopedStorage.get(KEY) === '1'; } catch { return false; }
}

/** 왼쪽 칩 칸(ref)이 한 줄을 넘는가 — 펼침이면 줄이 감겼는지, 접힘이면 가로로 넘쳤는지. */
function overflows(el: HTMLElement | null, collapsed: boolean): boolean {
  if (!el) return false;
  if (collapsed) return el.scrollWidth > el.clientWidth + 1;
  const kids = Array.from(el.children) as HTMLElement[];
  if (kids.length < 2) return false;
  const top0 = kids[0].offsetTop;
  return kids.some((k) => k.offsetTop > top0 + 4);
}

export function useBand2Collapse(deps: unknown[]) {
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsed);
  const [overflowing, setOverflowing] = useState(false);
  const leftRef = useRef<HTMLDivElement | null>(null);

  const measure = useCallback(() => setOverflowing(overflows(leftRef.current, collapsed)), [collapsed]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(measure, [measure, ...deps]);
  useEffect(() => {
    const el = leftRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    if (el.parentElement) ro.observe(el.parentElement);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measure, ...deps]);

  const toggle = useCallback(() => {
    setCollapsed((c) => {
      const next = !c;
      try { scopedStorage.set(KEY, next ? '1' : '0'); } catch { /* 저장 못 해도 이 화면에선 접힌다 */ }
      return next;
    });
  }, []);

  // 접힘인데 넘치지 않으면(넓은 창·칩 적은 방) 손잡이는 숨지만 상태는 남긴다 — 좁아지면 다시 한 줄로 접힌 채 선다.
  return { collapsed, showToggle: overflowing, leftRef, toggle };
}

export function Band2ToggleBtn({ collapsed, onClick }: { collapsed: boolean; onClick: () => void }) {
  const { t } = useTranslation('qtalk');
  const label = collapsed ? t('chat.band2Expand', '상단 정보 펼치기') : t('chat.band2Collapse', '상단 정보 접기');
  return (
    <ToggleBtn type="button" onClick={onClick} aria-expanded={!collapsed} aria-label={label as string} title={label as string}
      data-testid="chat-band2-toggle">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {collapsed ? <polyline points="6 9 12 15 18 9" /> : <polyline points="18 15 12 9 6 15" />}
      </svg>
    </ToggleBtn>
  );
}

const ToggleBtn = styled.button`
  display: inline-flex; align-items: center; justify-content: center;
  width: 32px; height: 32px; border-radius: 8px; flex-shrink: 0;
  border: 1px solid #E2E8F0; background: #fff; color: #64748B; cursor: pointer;
  &:hover { background: #F8FAFC; color: #0F172A; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 1px; }
  @media (max-width: 640px) { width: 36px; height: 36px; }
`;

/** 밴드2 에 얹는 css — 손잡이가 서면 밴드는 감기지 않고(손잡이는 늘 같은 줄 오른쪽), 왼쪽 칸이 남는 폭을 쓴다.
 *  접힘이면 왼쪽 칸도 한 줄 + 넘친 칩은 끝을 흐려 «더 있다» 로 읽히게. */
export const band2Css = (collapsed: boolean, overflowing: boolean) => (overflowing || collapsed) ? css`
  flex-wrap: nowrap;
  align-items: flex-start;
  > :first-child { flex: 1 1 auto; min-width: 0; }
  > :last-child { align-self: center; }
  ${collapsed ? css`
    align-items: center;
    > :first-child { flex-wrap: nowrap; overflow: hidden; }
    /* 칩은 줄지 않고 끝에서 잘린다 — 줄면 Cue 칩이 11px 로 짜부라졌다(2026-12-19 실측) */
    > :first-child > * { flex-shrink: 0; }
  ` : ''}
  ${collapsed && overflowing ? css`
    > :first-child {
      -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent);
      mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent);
    }
  ` : ''}
` : '';
