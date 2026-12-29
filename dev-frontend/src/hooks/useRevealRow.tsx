// 방금 추가한 항목을 목록에서 «찾아 보여 준다» — 그 행으로 스크롤 + 잠깐 강조.
//
// 왜: Q task 목록은 우선순위·마감 순이라 새 업무가 목록 중간 어딘가에 끼어든다.
//   추가한 뒤 어디 갔는지 몰라 «추가가 됐나?» 가 됐다(2026-10-12 Irene). 정렬은 목적상 그대로 두고
//   (메인 목록 = 무엇부터 할까) 위치를 알려 준다 — 성공 토스트 대신 «목적지가 말한다»(Q file 폴더 반짝임과 같은 방식).
// 지금 보기(탭·필터·검색)에 안 걸려 행이 없으면 화면 아래 안내 한 줄 + [열기] — 조용히 사라지지 않게.
//
// 행 찾기는 `[data-row-id="<id>"]` (리스트·칸반·폰 «오늘·이번 주» 팝아웃 행 공통). 보이지 않는 행(접힌 묶음 등 크기 0)은 없는 것으로 본다.
import { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

const POLL_MS = 150;
const WAIT_MS = 4500;     // 소켓 task:new·state 반영 대기 (Cue·AI 생성은 소켓으로만 · 폰 목록은 통째로 다시 받아 3초를 넘기기도 한다)
const SETTLE_MS = 600;    // 일부만 나온 채 이만큼 그대로면 나온 것부터 보여 준다
const FLASH_MS = 1800;
const NOTICE_MS = 8000;
// 첫 확인은 조금 늦게 — 추가 창이 닫히며 포커스를 [업무 추가] 버튼으로 돌려놓을 때 목록이 맨 위로 되감긴다(폰 실측).
//   그보다 먼저 스크롤하면 되감기에 지워진다.
const START_MS = 450;

type Id = number | string;

function findVisibleRow(id: Id): HTMLElement | null {
  const els = document.querySelectorAll<HTMLElement>(`[data-row-id="${id}"]`);
  for (const el of Array.from(els)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

function flash(el: HTMLElement) {
  el.setAttribute('data-pq-just-added', '1');
  try {
    el.animate(
      [{ backgroundColor: '#D1FAE5' }, { backgroundColor: '#D1FAE5', offset: 0.5 }, { backgroundColor: 'transparent' }],
      { duration: FLASH_MS, easing: 'ease-out' },
    );
  } catch { /* 애니메이션 미지원 — 표식만 */ }
  window.setTimeout(() => el.removeAttribute('data-pq-just-added'), FLASH_MS);
}

export function useRevealRow(onOpen: (id: number) => void) {
  const { t } = useTranslation('qtask');
  const [hidden, setHidden] = useState<{ id: number; count: number; total: number } | null>(null);
  // 목록을 나눠 그리는 화면은 이 행들까지 그려야 한다(QTaskPage visibleRows) — 안 그린 행은 여기서 «없는 행» 이 된다.
  const [revealIds, setRevealIds] = useState<number[]>([]);
  const timers = useRef<number[]>([]);

  useEffect(() => () => { timers.current.forEach((x) => window.clearTimeout(x)); }, []);

  const reveal = useCallback((ids: Id[]) => {
    const list = ids.filter((x) => x != null);
    if (!list.length) return;
    timers.current.forEach((x) => window.clearTimeout(x));   // 앞 추가를 지켜보던 것은 그만둔다
    timers.current = [];
    setHidden(null);
    setRevealIds(list.map(Number));
    const started = Date.now();
    const shown = new Set<Id>();
    let last = -1; let lastAt = started; let noticed = false;
    const tick = () => {
      const now = Date.now();
      const found = list.map((id) => findVisibleRow(id));
      const n = found.filter(Boolean).length;
      if (n !== last) { last = n; lastAt = now; }
      const all = n === list.length;
      // 다 나왔거나, 일부만 나온 채 잠잠하면 나온 것부터 보여 준다(한 번만 스크롤 — 뒤에 온 행은 강조만)
      if (n > 0 && (all || now - lastAt >= SETTLE_MS)) {
        if (!shown.size) found.find(Boolean)!.scrollIntoView({ block: 'center' });
        found.forEach((el, i) => { if (el && !shown.has(list[i])) { shown.add(list[i]); flash(el); } });
      }
      if (all) { if (noticed) setHidden(null); return; }
      if (!noticed && now - started > WAIT_MS) {
        noticed = true;
        const id = Number(list.find((_, i) => !found[i]));
        setHidden({ id, count: list.length - n, total: list.length });
      }
      // 안내가 떠 있는 동안에도 지켜본다 — 느린 목록이 뒤늦게 오면 안내를 거둔다
      if (now - started > WAIT_MS + NOTICE_MS) { setHidden(null); return; }
      timers.current.push(window.setTimeout(tick, POLL_MS));
    };
    timers.current.push(window.setTimeout(tick, START_MS));
  }, []);

  // 닫으면 지켜보기도 멈춘다 — 다 본 사람의 목록을 뒤늦게 굴리지 않는다
  const closeNotice = () => { timers.current.forEach((x) => window.clearTimeout(x)); timers.current = []; setHidden(null); };
  const notice = hidden == null ? null : (
    <Notice role="status" data-testid="qtask-added-hidden">
      <span>{hidden.count < hidden.total
        ? t('added.partlyHidden', { total: hidden.total, n: hidden.count, defaultValue: '추가한 업무 {{total}}개 중 {{n}}개는 지금 보기(탭·필터·검색)에는 안 보여요' })
        : t('added.hiddenByView', '방금 추가한 업무는 지금 보기(탭·필터·검색)에는 안 보여요')}</span>
      <OpenBtn type="button" onClick={() => { const { id } = hidden; closeNotice(); onOpen(id); }}>
        {t('added.open', '열기')}
      </OpenBtn>
      <CloseBtn type="button" aria-label={t('added.dismiss', '닫기') as string} onClick={closeNotice}>×</CloseBtn>
    </Notice>
  );

  return { reveal, notice, revealIds };
}

const Notice = styled.div`
  position: fixed; left: 50%; transform: translateX(-50%);
  bottom: calc(24px + var(--pq-safe-bottom, 0px));
  z-index: 60; display: flex; align-items: center; gap: 10px;
  max-width: calc(100vw - 32px); padding: 10px 10px 10px 16px;
  background: #0F172A; color: #F8FAFC; border-radius: 10px;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.25);
  font-size: 0.8125rem; line-height: 1.4;
`;
const OpenBtn = styled.button`
  flex-shrink: 0; min-height: 36px; padding: 0 14px; border: none; border-radius: 8px;
  background: #14B8A6; color: #FFFFFF; font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover { background: #0D9488; }
`;
const CloseBtn = styled.button`
  flex-shrink: 0; width: 36px; height: 36px; border: none; background: transparent;
  color: #94A3B8; font-size: 1.125rem; cursor: pointer; border-radius: 8px;
  &:hover { color: #F8FAFC; background: rgba(255, 255, 255, 0.08); }
`;
