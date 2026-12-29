/**
 * PlanQSelect — PlanQ 표준 검색 가능 셀렉트 컴포넌트
 *
 * ⚠️ 절대 규칙
 * - 모든 select는 이 컴포넌트 사용 (raw <select>, react-select 직접 import 금지)
 * - 색상은 PlanQ 딥틸 시스템 (#14B8A6 계열) 고정
 * - 새 옵션 prop 추가 시 PlanQ 컬러/간격 가이드 준수
 *
 * 사용 예:
 *   const options = [
 *     { value: 'ko', label: '한국어' },
 *     { value: 'en', label: 'English' },
 *   ];
 *   <PlanQSelect
 *     options={options}
 *     value={selected}
 *     onChange={setSelected}
 *     placeholder="언어 선택"
 *   />
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Select, { components, createFilter } from 'react-select';
// 새 값을 그 자리에서 만들 수 있는 변형 — 태그처럼 "사전에서 고르되 없으면 즉시 추가" 하는 곳에 쓴다.
//   별도 "+ 새 태그" 버튼을 옆에 두면 사용자가 두 곳을 오간다(Irene: "새태그는 왜 만들기 따로 나와?").
import CreatableSelect from 'react-select/creatable';
import type { StylesConfig, Props as ReactSelectProps, GroupBase } from 'react-select';
import { useTranslation } from 'react-i18next';
import { isTouchPrimary } from '../../utils/device';

// ─────────────────────────────────────────────────────────
// PlanQ 컬러 토큰 (COLOR_GUIDE.md와 동기)
// ─────────────────────────────────────────────────────────
const C = {
  primary50: '#F0FDFA',
  primary100: '#CCFBF1',
  primary200: '#99F6E4',
  primary500: '#14B8A6',
  primary600: '#0D9488',
  primary700: '#0F766E',
  neutral200: '#E2E8F0',
  neutral300: '#CBD5E1',
  neutral400: '#94A3B8',
  neutral500: '#64748B',
  neutral600: '#475569',
  neutral800: '#1E293B',
  neutral900: '#0F172A',
  white: '#FFFFFF',
  errorBorder: '#DC2626',
};

// ─────────────────────────────────────────────────────────
// 옵션 타입
// ─────────────────────────────────────────────────────────
export interface PlanQSelectOption {
  value: string | number;
  label: string;
  description?: string; // 부가 설명 (예: 언어명 옆에 영문)
  subline?: string;     // 둘째 줄 — 제목 아래 작은 글씨(예: 문서의 작성자 · 작성일 · 프로젝트)
  icon?: React.ReactNode; // 아이콘/국기 등
  chipIcon?: React.ReactNode; // 여러 개 고르기에서 고른 칩 앞의 작은 그림(예: Drive 에서 가져온 파일)
  isDisabled?: boolean;
  isFixed?: boolean;    // 여러 개 고르기에서 지울 수 없는 칩(× 숨김) — 예: 업무요청의 «나(요청자)» 컨펌자. 지우기 막기는 호출부 onChange 가 다시 붙여서 한다
}

interface PlanQSelectProps<IsMulti extends boolean = false>
  extends Omit<
    ReactSelectProps<PlanQSelectOption, IsMulti, GroupBase<PlanQSelectOption>>,
    'styles' | 'theme' | 'classNamePrefix'
  > {
  size?: 'sm' | 'md' | 'lg';
  /** 목록에 없는 값을 입력창에서 바로 만들 수 있게 한다 (onCreateOption 과 함께 사용) */
  creatable?: boolean;
  /** creatable 전용 — 입력값으로 새 항목을 만들 때. react-select/creatable 의 props 라
   *  기본 Select 타입에는 없다. 여기서 열어주지 않으면 호출측이 tsc 에서 막힌다. */
  onCreateOption?: (inputValue: string) => void;
  /** creatable 전용 — 목록 안 '만들기' 항목 문구 */
  formatCreateLabel?: (inputValue: string) => React.ReactNode;
  hasError?: boolean;
  /** 옵션 간격 — 시간 리스트처럼 옵션 많을 때 'compact' 사용. 기본 'comfortable'. */
  density?: 'comfortable' | 'compact';
  /** 'inline' — 속성 줄(라벨 왼쪽·값 오른쪽) 안에 쓰는 모양. 테두리·배경 없이 값만 보이고
   *  마우스를 올리거나 포커스하면 테두리가 나온다(높이 32). 업무 상세 메타처럼 칸이 많은 곳에서
   *  상자 11개가 쌓여 «난장판» 으로 보이던 것을 줄인다(2026-10-12 Irene). 기본 'box'.
   *  'cell' — 목록 행의 칸 안에 쓰는 inline(높이 24·글자 12px). 32px 짜리 inline 을 행에 넣으면
   *  그 행만 키가 커진다(2026-10-14 Q task 전체 업무: 다른 탭 40px 행이 51px). */
  variant?: 'box' | 'inline' | 'cell';
}

// ─────────────────────────────────────────────────────────
// 사이즈별 패딩
// ─────────────────────────────────────────────────────────
// Toolbar 표준 높이 — Q task 기준 36px (sm), 모달 입력 44px (md)
const SIZE_HEIGHT = {
  sm: 36,
  md: 44,
  lg: 52,
} as const;

// ★ 숫자로 두면 react-select 가 px 로 굳혀 **글씨 크기 배율을 안 따라간다** (2026-08-30 실측:
//   셀렉트 값만 13px 에 멈춰 있었다). rem 문자열로 넘긴다 — 값은 px 로 적고 아래서 환산한다.
const SIZE_FONT = {
  sm: 13,
  md: 14,
  lg: 16,
} as const;
const rem = (px: number) => `${px / 16}rem`;

// ─────────────────────────────────────────────────────────
// 스타일 빌더
// ─────────────────────────────────────────────────────────
// 터치 기기 판정 — 마우스가 없는 환경(폰·태블릿, 트랙패드를 붙인 아이패드 포함). 데스크탑은 영향 0.
function isTouch(): boolean {
  if (isTouchPrimary()) return true;
  try { return window.matchMedia?.('(pointer: coarse)').matches ?? false; } catch { return false; }
}
// 항목이 이만큼 넘으면 찾기 없이는 못 고른다 — 터치에서는 목록 맨 위에 «검색» 줄을 둔다.
const SEARCH_THRESHOLD = 15;

type SearchMode = 'off' | 'direct' | 'row';
/**
 * 글자로 찾는 길을 어떻게 여나.
 *
 * ★ **터치에서는 셀렉트를 여는 것만으로 키보드가 올라오지 않는다 — 예외 없음** (2026-12-23 Irene
 *   «언어 셀렉트할 때 키보드가 올라와 … 키보드 안쓰는 거야 … 모든 셀렉트»).
 *   2026-09-06 에는 «항목이 많으면·새로 만들기면 켠다» 를 남겨 두어 언어(22개)·시간대·고객이 늘어난 목록에서 계속 올라왔다.
 *     · off    — 고르기만. 호출부가 false 로 껐거나, 터치 + 짧은 목록
 *     · direct — 데스크탑. 열면 바로 타자(종전 그대로)
 *     · row    — 터치 + 긴 목록·새로 만들기·서버에서 찾는 목록. 맨 위 «검색» 줄을 **눌렀을 때만** 키보드
 *   호출부가 isSearchable 을 켜도 이 규칙이 이긴다(명시로 켠 곳이 30곳 넘어 기본값만 바꿔서는 안 먹었다).
 */
function resolveSearch(explicit: boolean | undefined, optionCount: number, creatable: boolean, remote: boolean): SearchMode {
  if (explicit === false) return 'off';
  if (!isTouch()) return 'direct';
  return creatable || remote || optionCount > SEARCH_THRESHOLD ? 'row' : 'off';
}

// 묶음(group) 목록은 안의 항목을 센다 — 묶음 수만 세면 긴 목록이 짧은 목록으로 읽힌다.
function countOptions(options: unknown): number {
  if (!Array.isArray(options)) return 0;
  return options.reduce((n: number, o) => n + (Array.isArray(o?.options) ? o.options.length : 1), 0);
}

function buildStyles(
  size: 'sm' | 'md' | 'lg',
  hasError: boolean,
  density: 'comfortable' | 'compact' = 'comfortable',
  variant: 'box' | 'inline' | 'cell' = 'box',
): StylesConfig<PlanQSelectOption, boolean, GroupBase<PlanQSelectOption>> {
  const cell = variant === 'cell';
  const inline = variant === 'inline' || cell;
  const minHeight = cell ? 24 : inline ? 32 : SIZE_HEIGHT[size];
  const fontSizePx = cell ? 12 : SIZE_FONT[size];
  const fontSize = rem(fontSizePx);
  /* ★ 폰에서는 1rem(16px) 아래로 내려가지 않는다 — iOS 가 16px 미만 입력칸에 포커스하면
     화면을 스스로 확대한다(viewport 의 maximum-scale 을 걷어냈으므로 크기로 막아야 한다).
     react-select 의 내부 input 은 **인라인 `font: inherit`** 라 어떤 stylesheet 규칙도
     못 이긴다 — 그래서 index.css 가 아니라 그 부모 슬롯(valueContainer)까지 같이 올린다
     (Fable 게이트 지적: 검색 input 이 13px 로 남아 있었다).

     ★ #406 (Irene 2026-09-03): "셀렉트에 나오는 글자는 왜 커? 어떤 글자들이 안맞게 큰 느낌 나고"
     이 바닥값을 control·placeholder·singleValue 에까지 걸어 두어, **폰에서 셀렉트의 표시 글자만
     16px 로 튀었다.** 주변 라벨·본문은 13~14px 인데 값만 커서 줄이 어긋나 보인다.
     자동확대는 **포커스된 input** 에만 걸린다 — 값을 그리는 span 은 아무리 작아도 확대를
     유발하지 않는다. 그래서 바닥값은 input 과 그 컨테이너에만 남기고 표시 슬롯에서는 걷는다.
     (16px input 은 36px control 안에 그대로 들어간다 — 16×1.2 + 패딩 4 = 23px < 36px.) */
  const phoneFloor = { '@media (max-width: 640px)': { fontSize: `max(1rem, ${fontSize})` } };
  const optionPadding = density === 'compact' ? '5px 10px' : '10px 12px';

  return {
    control: (base, state) => ({
      ...base,
      minHeight,
      backgroundColor: inline ? 'transparent' : state.isDisabled ? '#F8FAFC' : C.white,
      borderColor: hasError
        ? C.errorBorder
        : state.isFocused
        ? C.primary500
        : inline ? 'transparent' : C.neutral200,
      borderWidth: 1,
      borderRadius: 8,
      boxShadow: state.isFocused
        ? `0 0 0 3px ${hasError ? 'rgba(220,38,38,0.1)' : 'rgba(20,184,166,0.15)'}`
        : 'none',
      transition: 'border-color 120ms, box-shadow 120ms',
      cursor: state.isDisabled ? 'not-allowed' : 'pointer',
      '&:hover': {
        borderColor: hasError ? C.errorBorder : state.isFocused ? C.primary500 : (inline && state.isDisabled) ? 'transparent' : C.neutral300,
      },
      /* ★ X(지우기)는 마우스를 올렸거나 포커스됐을 때만 (2026-10-12 Irene «화살표랑 X 가 공간을 차지해서
           실제 내용이 안 보인다»). 상시로 두면 sm 셀렉트에서 화살표+X 가 64px — 업무 상세 145px 칸에서
           글자 칸이 55px 만 남았다. 터치는 누르면 포커스되므로 그때 X 가 나타난다(메뉴가 열린 채 X 를 누르면 지워진다). */
      '&:hover [data-pq-clear]': { display: 'flex', visibility: 'visible' },
    }),
    valueContainer: (base) => ({
      ...base,
      ...phoneFloor,
      padding: cell ? '0 4px' : inline ? '0 6px' : size === 'sm' ? '2px 12px' : size === 'lg' ? '8px 16px' : '4px 14px',
      fontSize,
    }),
    // ★ 문구는 **감기지 않는다** — 좁으면 말줄임 (2026-09-06).
    //   기본값은 white-space: normal 이라 한국어 플레이스홀더가 두 줄이 되고 컨트롤이
    //   36 → 44px 로 자란다. 실측: Q Note 밴드에서 "프로젝트 연결 안 함" 이 156px 폭에서
    //   "프로젝트 연결 안 / 함" 으로 감겨 밴드가 57 → 65px 이 됐다.
    //   셀렉트가 제 문구를 감아 올리는 것은 어느 화면에서도 깨져 보인다 — 공용에서 막는다.
    placeholder: (base) => ({
      ...base,
      color: C.neutral400,
      fontSize,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      maxWidth: '100%',
    }),
    singleValue: (base) => ({
      ...base,
      color: C.neutral900,
      fontSize,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      maxWidth: '100%',
    }),
    input: (base) => ({
      ...base,
      ...phoneFloor,
      color: C.neutral900,
      fontSize,
      margin: 0,
      padding: 0,
    }),
    indicatorSeparator: () => ({ display: 'none' }),
    indicatorsContainer: (base) => ({ ...base, position: 'relative' }),
    dropdownIndicator: (base, state) => ({
      ...base,
      // inline 읽기 전용은 화살표도 걷는다 — 고를 수 없는 값에 화살표가 있으면 눌러도 안 열리는 버튼이다.
      ...(inline && state.isDisabled ? { display: 'none' } : {}),
      // 표 칸(cell)은 열렸거나 포커스됐을 때만 — 90px 칸에서 화살표가 이름 자리를 먹었다(«Health Ch»).
      //   눌러도 되는 칸이라는 표시는 inline 의 hover 테두리가 한다.
      ...(cell && !state.isFocused && !state.selectProps.menuIsOpen ? { display: 'none' } : {}),
      color: state.isFocused ? C.primary600 : inline ? C.neutral300 : C.neutral400,
      padding: cell ? '0 2px' : inline ? 2 : size === 'sm' ? 4 : 8,
      transition: 'color 120ms, transform 120ms',
      transform: state.selectProps.menuIsOpen ? 'rotate(180deg)' : 'rotate(0deg)',
      '&:hover': { color: C.primary600 },
    }),
    /* ★ X 가 나타나고 사라져도 **폭·키가 그대로**여야 한다 (2026-12-25). 자리를 차지하면 옆 단추를 누르는 순간
         포커스를 잃어 28px 좁아지고, 단추가 손 밑에서 움직여 첫 클릭이 사라진다(채팅 설정 [초대]).
         하나 고르기 = 화살표 왼쪽에 겹쳐 띄운다(평소 글자 칸은 안 준다). 여러 개 고르기 = 겹치면 마지막 칩의 × 를
         덮어 «전부 지우기» 가 되므로 자리를 늘 잡아 두고 보이기만 바꾼다. 검사 scripts/e2e/canary-press-shift.js */
    clearIndicator: (base, state) => ({
      ...base,
      ...(state.selectProps.isMulti
        ? { display: 'flex', visibility: state.isFocused ? 'visible' as const : 'hidden' as const }
        : { display: state.isFocused ? 'flex' : 'none', position: 'absolute' as const, right: '100%', top: '50%', transform: 'translateY(-50%)', backgroundColor: C.white, borderRadius: 4 }),
      color: C.neutral400,
      padding: cell ? '0 2px' : size === 'sm' || inline ? 4 : 6,
      '&:hover': { color: C.errorBorder },
    }),
    menu: (base) => ({
      ...base,
      // 표 칸(90px)을 그대로 따르면 «Perm Member» 도 두 줄로 감긴다 — 목록은 칸보다 넓게 연다.
      ...(cell ? { minWidth: 180 } : {}),
      marginTop: 6,
      borderRadius: 10,
      border: `1px solid ${C.neutral200}`,
      boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)',
      overflow: 'hidden',
      zIndex: 100,
      // viewport 경계 강제 — portal 안에서도 화면 안에 들어오게
      maxHeight: 'min(320px, calc(100vh - 80px))',
    }),
    // 포털 렌더 시 z-index — 모달 backdrop(50) 과 Dialog 위에 뜨도록 10000
    menuPortal: (base) => ({ ...base, zIndex: 10000 }),
    menuList: (base) => ({
      ...base,
      padding: 4,
      // menu 보다 약간 작게 (보더/패딩 공간 확보)
      maxHeight: 'min(300px, calc(100vh - 100px))',
    }),
    option: (base, state) => ({
      ...base,
      padding: optionPadding,
      borderRadius: 6,
      fontSize,
      cursor: state.isDisabled ? 'not-allowed' : 'pointer',
      backgroundColor: state.isSelected
        ? C.primary50
        : state.isFocused
        ? C.primary50
        : 'transparent',
      color: state.isDisabled ? C.neutral400 : state.isSelected ? C.primary700 : C.neutral800,
      fontWeight: state.isSelected ? 600 : 400,
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      // #243 — 긴 이메일 주소가 드롭다운 폭을 넘어 잘려 보이던 문제. 폭을 늘리면 좁은 패널에서
      //   메뉴가 화면 밖으로 나가므로, 옵션 텍스트를 줄바꿈시켜 전체가 보이게 한다.
      whiteSpace: 'normal',
      overflowWrap: 'anywhere',
      lineHeight: 1.45,
      '&:active': {
        backgroundColor: C.primary100,
      },
    }),
    multiValue: (base) => ({
      ...base,
      backgroundColor: C.primary100,
      borderRadius: 6,
      padding: '2px 4px',
    }),
    multiValueLabel: (base, state) => ({
      ...base,
      color: C.primary700,
      fontSize: rem(fontSizePx - 1),
      fontWeight: 500,
      // 고정 칩은 뜻(«나 · 요청자»)이 꼬리에 있다 — 좁은 칸(폰 2열)에서 «…» 로 잘리지 않게 줄을 바꾼다
      ...((state.data as PlanQSelectOption | undefined)?.isFixed ? { whiteSpace: 'normal', overflow: 'visible', textOverflow: 'clip' } : {}),
    }),
    multiValueRemove: (base, state) => ({
      ...base,
      ...((state.data as PlanQSelectOption | undefined)?.isFixed ? { display: 'none' } : {}),
      color: C.primary600,
      borderRadius: 4,
      '&:hover': {
        backgroundColor: C.primary200,
        color: C.primary700,
      },
    }),
    noOptionsMessage: (base) => ({
      ...base,
      color: C.neutral500,
      fontSize,
      padding: '12px',
    }),
  };
}

// ─────────────────────────────────────────────────────────
// 옵션 렌더 (icon, description 지원)
// ─────────────────────────────────────────────────────────
const Option = (props: any) => {
  const { data } = props;
  return (
    <components.Option {...props}>
      {data.icon && <span style={{ display: 'inline-flex', alignItems: 'center' }}>{data.icon}</span>}
      {data.subline ? (
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span>{data.label}</span>
          <span style={{ color: C.neutral400, fontSize: '0.75rem', lineHeight: 1.3 }}>{data.subline}</span>
        </span>
      ) : (
        <span style={{ flex: 1 }}>{data.label}</span>
      )}
      {data.description && (
        <span style={{ color: C.neutral400, fontSize: '0.75rem' }}>{data.description}</span>
      )}
    </components.Option>
  );
};

const MultiValueLabel = (props: any) => (
  <components.MultiValueLabel {...props}>{props.data.chipIcon}{props.children}</components.MultiValueLabel>
);

const SingleValue = (props: any) => {
  const { data } = props;
  return (
    <components.SingleValue {...props}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        {data.icon}
        <span>{data.label}</span>
      </span>
    </components.SingleValue>
  );
};

// X 를 control 의 :hover 선택자로 찾을 수 있게 표식을 단다(emotion 클래스 이름은 매번 달라진다).
const ClearIndicator = (props: any) => (
  <components.ClearIndicator {...props} innerProps={{ ...props.innerProps, 'data-pq-clear': '' }} />
);

// ── 터치 전용 «검색» 줄 ──
//   입력칸은 react-select 의 것 하나뿐이다. inputMode='none' 으로 들고 있다가(포커스돼도 키보드 없음) 줄을 누르면
//   'text' 로 바꾸고 **같은 탭 동작 안에서** 포커스를 다시 준다 — iOS 는 포커스 중에 바꾼 inputMode 를 읽지 않는다.
interface TouchSearch {
  typing: boolean;
  label: string;
  start: () => void;
  inputRef: React.MutableRefObject<HTMLInputElement | null>;
  swapping: React.MutableRefObject<boolean>;
}
const touchOf = (props: any): TouchSearch | undefined => props.selectProps.pqTouch;

const TouchInput = (props: any) => {
  const touch = touchOf(props);
  const { innerRef, onBlur, onFocus } = props;
  const inputRef = touch?.inputRef;
  const setRef = useCallback((el: HTMLInputElement | null) => {
    if (inputRef) inputRef.current = el;
    innerRef?.(el);
  }, [innerRef, inputRef]);
  if (!touch) return <components.Input {...props} />;
  return (
    <components.Input
      {...props}
      innerRef={setRef}
      inputMode={touch.typing ? 'text' : 'none'}
      // 포커스를 다시 주는 순간의 blur 로 목록이 닫히지 않게 — 진짜 blur 만 넘긴다
      onBlur={(e: React.FocusEvent<HTMLInputElement>) => { if (!touch.swapping.current) onBlur?.(e); }}
      onFocus={(e: React.FocusEvent<HTMLInputElement>) => { if (!touch.swapping.current) onFocus?.(e); }}
    />
  );
};

const TouchMenuList = (props: any) => {
  const touch = touchOf(props);
  if (!touch) return <components.MenuList {...props} />;
  const typed = props.selectProps.inputValue as string;
  return (
    <components.MenuList {...props}>
      <div style={{ position: 'sticky', top: -4, zIndex: 1, margin: '-4px -4px 4px', padding: 4, background: C.white, borderBottom: `1px solid ${C.neutral200}` }}>
        <button type="button" tabIndex={-1} data-testid="pq-select-search" onClick={touch.start}
          style={{
            width: '100%', minHeight: 40, padding: '0 10px', display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left',
            border: `1px solid ${touch.typing ? C.primary500 : C.neutral200}`, borderRadius: 8, background: C.white,
            color: typed ? C.neutral900 : C.neutral500, fontFamily: 'inherit', fontSize: rem(14), cursor: 'pointer',
          }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden style={{ flexShrink: 0 }}>
            <circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{typed || touch.label}</span>
        </button>
      </div>
      {props.children}
    </components.MenuList>
  );
};

// 이름 옆에 보이는 부가 설명도 찾아진다 — «영어 English» 로 보이는데 «English» 로 0건이던 것(2026-12-29)
const matchVisibleText = createFilter<any>({ stringify: (o) => `${o.label} ${o.value} ${o.data?.description || ''}` });

// ─────────────────────────────────────────────────────────
// 메인 컴포넌트
// ─────────────────────────────────────────────────────────
function PlanQSelect<IsMulti extends boolean = false>(
  props: PlanQSelectProps<IsMulti>
) {
  const { size = 'md', hasError = false, density = 'comfortable', creatable = false, variant = 'box', ...rest } = props;
  const { t } = useTranslation('common');
  const Cmp = (creatable ? CreatableSelect : Select) as typeof Select;
  const search = resolveSearch(rest.isSearchable, countOptions(rest.options), creatable, !!rest.onInputChange);

  const [typing, setTyping] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const swapping = useRef(false);
  const start = useCallback(() => {
    flushSync(() => setTyping(true));
    const el = inputRef.current;
    if (!el) return;
    swapping.current = true;
    try { el.blur(); el.focus(); } finally { swapping.current = false; }
  }, []);
  const searchLabel = (creatable ? t('select.searchOrCreate', '검색 또는 새로 만들기') : t('select.search', '검색')) as string;
  const pqTouch = useMemo<TouchSearch | undefined>(
    () => (search === 'row' ? { typing, label: searchLabel, start, inputRef, swapping } : undefined),
    [search, typing, searchLabel, start],
  );
  const touchProps = { pqTouch } as object;   // react-select 는 모르는 props 를 selectProps 로 그대로 넘긴다

  return (
    <Cmp
      filterOption={matchVisibleText}
      {...rest}
      {...touchProps}
      onMenuClose={() => { setTyping(false); rest.onMenuClose?.(); }}
      styles={buildStyles(size, hasError, density, variant) as any}
      components={{ Option, SingleValue, MultiValueLabel, ClearIndicator, Input: TouchInput, MenuList: TouchMenuList, ...(rest.components || {}) }}
      noOptionsMessage={({ inputValue }) =>
        inputValue
          ? t('select.noResultFor', { defaultValue: "'{{query}}'에 대한 결과 없음", query: inputValue })
          : t('select.noOptions', { defaultValue: '옵션 없음' })
      }
      placeholder={rest.placeholder ?? t('select.placeholder', { defaultValue: '선택하기' })}
      isSearchable={search !== 'off'}   // 터치에서 키보드를 언제 여나 — resolveSearch 한 곳
      // 모달·드로어 내부에서 드롭다운이 푸터·컨테이너에 가려지는 문제 방지 —
      // document.body 로 포털 렌더. z-index 는 buildStyles.menuPortal 에서 처리.
      menuPortalTarget={rest.menuPortalTarget ?? (typeof document !== 'undefined' ? document.body : null)}
      menuPosition={rest.menuPosition ?? 'fixed'}
      menuPlacement={rest.menuPlacement ?? 'auto'}
      // react-select 가 placement 계산에 사용 — viewport 작은 모바일에서도 작동하도록 보수적 값
      maxMenuHeight={rest.maxMenuHeight ?? 280}
    />
  );
}

export default PlanQSelect;
