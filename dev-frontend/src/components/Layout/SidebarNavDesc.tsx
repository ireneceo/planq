// 사이드바 메뉴 «무엇을 하는 곳인지» — 마우스 말풍선(데스크탑) + 메뉴 이름 옆 짧은 뜻(폰·태블릿 서랍)
// 2026-12-05 Irene: «좌측 메뉴에 마우스 오버하면 상담관리, 업무관리, 메일관리 등 실제 메뉴의 역할과 목적을 보이게»
//   → «권고대로»(docs/qa/UX_AUDIT_2026-12-05.md 1절).
// - 문구 정본은 메뉴 표(config/navMenus sidebarMenuDescKeys) → layout `nav.desc.*`·`nav.role.*`. 화면이 문구를 들고 있지 않다.
// - 말풍선은 사이드바 전체에 **하나**(NavHoverTip) — 메뉴 줄 30여 곳에 각자 붙이지 않는다. 줄은 data-nav-* 표식만 단다(withNavDesc).
// - 마우스가 없는 기기는 말풍선 대신 서랍(≤1024)에서 이름 옆 회색 짧은 뜻(«Q sales 상담 관리»).
//   설명 한 줄 전체는 서랍 폭(≈220px)에 안 들어가 말줄임이 되므로 짧은 뜻만 — 제품 이름이 아닌 메뉴(근태·휴가 등)는 이름이 곧 뜻이라 붙이지 않는다.
// - 자리는 placeFloating 한 함수(가드 floatplace) — 메뉴 줄 오른쪽, 화면 아래가 모자라면 위로.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { sidebarMenuDescKeys } from '../../config/navMenus';
import { placeFloating, anchorStyle, type AnchorPos } from '../Common/popoverAnchor';
import { mediaTablet } from '../../theme/breakpoints';

const SHOW_DELAY_MS = 350;   // 메뉴 위를 지나가기만 해도 번쩍이지 않게

// 서랍(≤1024)에서만 보이는 짧은 뜻 — 데스크탑 사이드바는 말풍선이 맡는다
const RoleTag = styled.span`
  display: none;
  ${mediaTablet} {
    display: inline;
    margin-left: 6px; font-size: 0.75rem; font-weight: 500; color: rgba(204, 251, 241, 0.6);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0;
  }
`;

// 메뉴 줄 자식 = 아이콘(svg) · 이름(글자) · 베타 칩 · 배지(숫자) … 처음 나오는 «글자만 든» 칸이 이름이다
function labelIndex(list: React.ReactNode[]): number {
  return list.findIndex((c) => React.isValidElement(c)
    && typeof (c.props as { children?: unknown }).children === 'string'
    && String((c.props as { children?: unknown }).children).trim() !== '');
}

type LinkProps = { to: string; title?: string; children?: React.ReactNode };

/** 메뉴 줄 컴포넌트에 설명 표식을 단다. 설명이 없는 메뉴(관리자 화면 등)는 원래 줄 그대로(접힘 상태 title 유지). */
export function withNavDesc<P extends LinkProps>(Base: React.ComponentType<P>) {
  const Wrapped: React.FC<P> = (props) => {
    const { t } = useTranslation('layout');
    const keys = typeof props.to === 'string' ? sidebarMenuDescKeys(props.to) : null;
    const desc = keys ? (t(keys.descKey, { defaultValue: '' }) as string) : '';
    if (!desc) return <Base {...props} />;
    const role = keys ? (t(keys.roleKey, { defaultValue: '' }) as string) : '';
    const { title, children, ...rest } = props;
    const list = React.Children.toArray(children);
    const at = labelIndex(list);
    const name = at >= 0 ? String(((list[at] as React.ReactElement).props as { children: string }).children) : '';
    // 짧은 뜻은 이름 바로 뒤(배지보다 앞) — 배지는 줄 오른쪽 끝을 지킨다
    if (role) list.splice(at >= 0 ? at + 1 : list.length, 0, <RoleTag key="nav-role" aria-hidden="true">{role}</RoleTag>);
    const marked = {
      ...rest,
      'data-nav-desc': desc,
      'data-nav-name': title || name,   // 접힌 상태 title 은 «이름 (숫자)» — 말풍선 머리로 옮긴다(브라우저 기본 말풍선과 겹치지 않게)
      'data-nav-role': role || undefined,
    } as unknown as P;
    return (
      <Base {...marked}>{list}</Base>
    );
  };
  return Wrapped;
}

type Tip = { el: HTMLElement; name: string; role: string; desc: string };

/** 사이드바 전체에 하나. 마우스(머무름)·키보드(초점)로 메뉴 줄에 오면 오른쪽에 말풍선. */
export function NavHoverTip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const [pos, setPos] = useState<AnchorPos | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    const find = (target: EventTarget | null): HTMLElement | null =>
      target instanceof Element ? (target.closest('[data-pq-sidebar] [data-nav-desc]') as HTMLElement | null) : null;
    const clear = () => { if (timer.current) { window.clearTimeout(timer.current); timer.current = null; } };
    const open = (el: HTMLElement) => setTip({
      el,
      name: el.dataset.navName || '',
      role: el.dataset.navRole || '',
      desc: el.dataset.navDesc || '',
    });
    const hide = () => { clear(); setTip(null); setPos(null); };
    // 손가락 터치는 말풍선 대상이 아니다(누르면 바로 이동) — 기기 판정(media)이 아니라 그 이벤트의 포인터 종류로 가른다.
    //   터치 화면 노트북에서도 마우스로 올리면 뜨고, 손가락으로 누르면 안 뜬다.
    const onOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const el = find(e.target);
      if (!el) return;
      clear();
      timer.current = window.setTimeout(() => open(el), SHOW_DELAY_MS);
    };
    const onOut = (e: PointerEvent) => {
      const el = find(e.target);
      if (!el) return;
      if (e.relatedTarget instanceof Node && el.contains(e.relatedTarget)) return;   // 줄 안에서 아이콘↔글자 이동
      hide();
    };
    const onFocus = (e: FocusEvent) => {
      const el = find(e.target);
      if (!el || !(e.target as HTMLElement).matches?.(':focus-visible')) return;   // 마우스 클릭 초점엔 안 띄운다
      clear(); open(el);
    };
    const onBlur = (e: FocusEvent) => { if (find(e.target)) hide(); };
    document.addEventListener('pointerover', onOver);
    document.addEventListener('pointerout', onOut);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', onBlur);
    document.addEventListener('click', hide, true);      // 눌러서 화면을 옮기면 닫는다
    window.addEventListener('scroll', hide, true);       // 메뉴 칸을 굴리면 줄이 움직인다
    window.addEventListener('blur', hide);
    return () => {
      clear();
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerout', onOut);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', onBlur);
      document.removeEventListener('click', hide, true);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, []);

  useLayoutEffect(() => {
    if (!tip || !boxRef.current) return;
    if (!tip.el.isConnected) { setTip(null); return; }
    const r = tip.el.getBoundingClientRect();
    const box = boxRef.current;
    // 메뉴 줄 오른쪽에 위 끝을 맞춘다 — placeFloating 에 «줄의 오른쪽 끝 한 점» 을 앵커로 넘긴다
    const anchor = { top: r.top, bottom: r.top, left: r.right + 8, right: r.right + 8 };
    setPos(placeFloating(anchor, { width: box.offsetWidth, height: box.offsetHeight }, { align: 'start', gap: 0 }));
  }, [tip]);

  if (!tip) return null;
  return createPortal(
    <Box ref={boxRef} role="tooltip" data-testid="nav-hover-tip" style={anchorStyle(pos, 10050)}>
      <TipHead>
        <span>{tip.name}</span>
        {tip.role && <TipRole>{tip.role}</TipRole>}
      </TipHead>
      <TipBody>{tip.desc}</TipBody>
    </Box>,
    document.body,
  );
}

const Box = styled.div`
  pointer-events: none;
  max-width: 260px; padding: 8px 12px;
  background: #0f172a; color: #f8fafc; border-radius: 8px;
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.25);
  font-size: 0.8125rem; line-height: 1.45;
`;
const TipHead = styled.div`
  display: flex; align-items: baseline; gap: 6px; font-weight: 700;
`;
const TipRole = styled.span`
  font-weight: 600; color: #5eead4;
`;
const TipBody = styled.div`
  margin-top: 2px; color: #cbd5e1; font-weight: 400;
`;
