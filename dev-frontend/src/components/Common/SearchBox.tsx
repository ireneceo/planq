// 공용 검색 박스 — 아이콘 + input + X 클리어 + (옵션) 단축키 힌트
// 모든 페이지 검색 UI 통일 진입점. 독자 styled 금지.
import React, { forwardRef } from 'react';
import styled from 'styled-components';

export interface SearchBoxProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  shortcutHint?: string;            // 예: "Ctrl+K" (우측 pill)
  size?: 'sm' | 'md';               // sm=36 (toolbar 표준 — Q task 동일) / md=40 (모달 입력)
  width?: number | string;          // 고정 폭 또는 "100%"
  autoFocus?: boolean;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}

const SearchBox = forwardRef<HTMLInputElement, SearchBoxProps>(function SearchBox(
  { value, onChange, placeholder, shortcutHint, size = 'sm', width, autoFocus, disabled, className, ariaLabel, onKeyDown }, ref
) {
  const hasValue = value.length > 0;
  return (
    <Wrap className={className} $size={size} $w={width} $disabled={!!disabled}>
      <IconSlot>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      </IconSlot>
      <Input
        ref={ref}
        type="text"
        enterKeyHint="search"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        disabled={disabled}
        aria-label={ariaLabel || placeholder}
        onKeyDown={onKeyDown}
      />
      {hasValue && !disabled && (
        <ClearBtn type="button" tabIndex={-1} aria-label="clear" onClick={() => onChange('')}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </ClearBtn>
      )}
      {!hasValue && shortcutHint && <HintPill aria-hidden>{shortcutHint}</HintPill>}
    </Wrap>
  );
});

export default SearchBox;

// ─── styled ───
const Wrap = styled.label<{ $size: 'sm' | 'md'; $w?: number | string; $disabled: boolean }>`
  display:inline-flex;align-items:center;gap:6px;
  box-sizing:border-box; height:36px;
  padding:0 6px 0 10px;
  ${p => p.$w !== undefined ? `width:${typeof p.$w === 'number' ? `${p.$w}px` : p.$w};` : ''}
  background:#F1F5F9;border:1px solid #E2E8F0;border-radius:8px;
  color:#64748B;opacity:${p => p.$disabled ? 0.5 : 1};
  transition:background .15s, border-color .15s, color .15s;
  &:focus-within{background:#fff;border-color:#14B8A6;color:#0F172A;box-shadow:0 0 0 3px rgba(20,184,166,0.12);}
  &:hover:not(:focus-within){background:#E2E8F0;}
`;
const IconSlot = styled.span`display:inline-flex;align-items:center;color:#94A3B8;flex-shrink:0;`;
const Input = styled.input`
  flex:1;min-width:0;border:none;outline:none;background:transparent;
  font-size:0.8125rem;color:#0F172A;
  &::placeholder{color:#94A3B8;}
  &:disabled{cursor:not-allowed;}
  /* ★ 2026-09-07 (Irene: "업무검색만 글자가 크게 안내 되고 있어 … 다른 필터랑 글자크기
     혼자 달라서 정돈 안되어 보여") — index.css 의 폰 규칙이 모든 input 을 16px 로 올린다
     (iOS 가 16px 미만 입력칸에 포커스하면 화면을 스스로 확대하기 때문. viewport 의
     maximum-scale 을 걷어낸 대가라 이 바닥값은 **건드리지 않는다**).
     그런데 옆의 PlanQSelect 는 표시 슬롯이 <div> 라 13px 로 남는다 — 실측 16 vs 13.
     자동확대는 **포커스된 입력의 글자 크기**로 결정되므로, 안내문(placeholder)만 이웃과
     같은 13px 로 낮춘다. PlanQSelect 가 singleValue·placeholder 에서 바닥값을 걷어낸 것과
     같은 처방이다(PlanQSelect.tsx:145 주석). */
  @media (max-width: 640px) {
    &::placeholder{ font-size:0.8125rem; }
  }
`;
const ClearBtn = styled.button`
  width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;
  background:transparent;border:none;border-radius:50%;cursor:pointer;color:#64748B;flex-shrink:0;
  &:hover{background:#E2E8F0;color:#0F172A;}
  &:focus-visible{outline:2px solid #14B8A6;outline-offset:1px;}
`;
const HintPill = styled.span`
  padding:2px 6px;background:#fff;border:1px solid #E2E8F0;border-radius:4px;
  font-size:0.625rem;font-weight:600;color:#94A3B8;letter-spacing:.2px;flex-shrink:0;
  /* 키보드 단축키 힌트 — 터치/모바일에선 무의미하므로 숨김 */
  @media (hover: none), (max-width: 640px) { display: none; }
`;
