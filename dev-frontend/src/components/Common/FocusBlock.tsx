// components/Common/FocusBlock.tsx — 쓰는 칸 «크게 쓰기» (2026-10-25)
//
// Irene: 문서 편집 «전체 화면으로 쓰기» 뒤 «다른 곳도 이런 방식으로» → «네»(업무 설명·결과물 · Q note 메모 · 메일 답장).
// 좁은 패널(업무 우측 480px · 메일 상세 아래 답장 칸) 안에서 긴 글을 쓰기 답답한 자리에, 그 칸만 화면 가운데 큰 판으로 띄운다.
//
// ★ 편집기를 옮기지 않는다 — 포털로 빼면 다시 마운트돼 커서·실행 취소 기록·글자 조합이 끊긴다. 감싼 상자를 그대로 띄운다
//   (자식 자리 순서를 바꾸지 않는다: 막·머리는 켜졌을 때만 그 자리에 들어오고, 편집기 자리는 늘 같은 칸이다).
// ★ 켜고 끄는 버튼은 누를 때 편집기 포커스를 뺏지 않는다(onMouseDown preventDefault) — 떠나기(blur)가 곧 저장·반복 업무
//   «어디까지 반영» 물음인 칸이 있다(.claude/rules/ui-forms.md). 켜고 끄는 것은 떠나는 것이 아니다.
// 모양·문(Esc·뒤로 가기)·앱 설치 카드 비킴은 공용 focusShell — 메일 본문 크게 보기·문서 전체 화면과 같다.
// ★ 2026-12-21(Fable 설계 C5) — 막 + 가운데 판 대신 **화면 전체 덮기**(focusFullCss) + 44px 줄(⤡ · 제목). 막이 없으니 바깥 누르기 닫기도 없다.
import { useCallback, useState, type MouseEvent, type ReactNode } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import {
  focusFullCss, useFocusShellExit, FocusModeIcon, FOCUS_Z,
  FocusBar, FocusBarTitle, FocusIconBtn,
} from './focusShell';

export function useFocusBlock() {
  const [on, setOn] = useState(false);
  const exit = useCallback(() => setOn(false), []);
  const toggle = useCallback(() => setOn((v) => !v), []);
  useFocusShellExit(on, exit);
  return { on, toggle, exit };
}

export function FocusBlockToggle({ on, onToggle, testId }: { on: boolean; onToggle: () => void; testId?: string }) {
  const { t } = useTranslation('common');
  const label = (on
    ? t('focusBlock.exit', { defaultValue: '크게 쓰기 끝내기' })
    : t('focusBlock.enter', { defaultValue: '크게 쓰기' })) as string;
  return (
    <ToggleBtn type="button" data-testid={testId} aria-pressed={on} title={label} aria-label={label}
      onMouseDown={(e) => e.preventDefault()} onClick={onToggle}>
      <FocusModeIcon on={on} />
    </ToggleBtn>
  );
}

export default function FocusBlock({ on, onExit, title, testId, children }: {
  on: boolean; onExit: () => void; title: string; testId?: string; children: ReactNode;
}) {
  const { t } = useTranslation('common');
  const close = t('focusBlock.exit', { defaultValue: '크게 쓰기 끝내기' }) as string;
  return (
    <Frame $on={on} data-testid={on ? testId : undefined} role={on ? 'dialog' : undefined} aria-label={on ? title : undefined}>
      {on && (
        <FocusBar>
          <FocusIconBtn type="button" data-testid={testId ? `${testId}-exit` : undefined}
            onMouseDown={(e) => e.preventDefault()} onClick={onExit} aria-label={close} title={close}>
            <FocusModeIcon on />
          </FocusIconBtn>
          <FocusBarTitle>{title}</FocusBarTitle>
        </FocusBar>
      )}
      <Inner $on={on} onMouseDown={on ? focusEditorEnd : undefined}>{children}</Inner>
    </Frame>
  );
}

// 판의 빈 곳(글 아래 여백)을 누르면 편집기 끝에 커서 — 편집기 높이는 글 길이만큼이라 아래 빈 판을 눌러도 아무 일이 없었다(2026-10-25 실측: 메모 22px · 답장 180px).
//   글·버튼·입력·링크를 누른 것은 그대로 둔다.
function focusEditorEnd(e: MouseEvent<HTMLDivElement>) {
  const target = e.target as HTMLElement;
  const pm = e.currentTarget.querySelector<HTMLElement>('.ProseMirror[contenteditable="true"]');
  if (!pm || pm.contains(target) || target.closest('button, input, textarea, select, a, [role="menu"], [role="listbox"]')) return;
  e.preventDefault();
  pm.focus();
  const range = document.createRange();
  range.selectNodeContents(pm);
  range.collapse(false);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

const Frame = styled.div<{ $on: boolean }>`
  ${(p) => (p.$on ? focusFullCss : '')}
  ${(p) => (p.$on ? `z-index: ${FOCUS_Z + 1};` : '')}
`;
// 켜졌을 때 판 안에서 스크롤 — 편집기 칸이 남는 높이를 다 쓴다(짧은 글도 판 바닥까지 눌러 쓸 수 있게).
const Inner = styled.div<{ $on: boolean }>`
  ${(p) => (p.$on ? `
    flex: 1; min-height: 0; overflow-y: auto;
    padding: 20px max(24px, calc((100% - 1100px) / 2));
    display: flex; flex-direction: column;
    & > * { flex: 1 0 auto; }
    @media (max-width: 768px) { padding: 12px; }
  ` : '')}
`;
const ToggleBtn = styled.button`
  flex-shrink: 0; margin-left: auto;
  display: inline-flex; align-items: center; justify-content: center;
  width: 32px; height: 32px; padding: 0;
  border: none; border-radius: 6px; background: transparent; color: #64748B; cursor: pointer;
  &:hover { background: #F1F5F9; color: #0F172A; }
  &:focus-visible { outline: 2px solid rgba(15,118,110,0.5); outline-offset: 1px; }
  @media (max-width: 640px) { width: 40px; height: 40px; }
`;
