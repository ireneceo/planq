// components/Layout/QuickNav.tsx — 사이드바 «빠른 이동» 즐겨찾기 줄 + 펼침 (2026-12-19, Irene «권고대로» · Fable 설계 판정)
//
// > Irene: *"좌측메뉴에서 즐겨찾기할 수 있게 하자. 아이콘을 위에 커스텀해서 넣을 수 있게 하고 메뉴아이콘 넣고 바로 바로 갈 수 있게."*
// 설계 docs/SIDEBAR_QUICKNAV_DESIGN.md — 통합 검색 아래 아이콘 한 줄(최대 6) + 끝 [▾] «빠른 이동» 펼침 하나.
//
// 계약
//  · 사이드바는 «크롬» 이다 — react-router 훅 금지. 지금 화면은 useActiveTab(탭 스토어), 이동은 ChromeLink·tabStore.
//  · 즐겨찾기 0개면 줄을 그리지 않는다(메뉴 칸 높이 손해 0) — 검색 줄 끝 [☆] 가 `pq:quicknav` {action:'open'} 으로 펼침을 연다.
//  · 숫자 배지 없음 — «확인 필요 = 메뉴 배지 합» 계약을 두 곳으로 늘리지 않는다.
//  · 즐겨찾기는 권한이 아니다 — 메뉴형은 지금 보이는 메뉴(visibleNavMenus)일 때만 열리고, 주소형은 여는 순간 그 화면이 권한을 본다.
//  · 폰·태블릿 서랍에서 누르면 메뉴와 같이 누르는 순간 서랍을 닫는다(onNavigate). 길게 누름은 쓰지 않는다(바꾸기·빼기는 펼침 ✎).
//  · 우클릭 메뉴(AppContextMenu)는 `pq:quicknav` {action:'add-path'|'add-menu'|'edit'|'remove'} 신호만 보낸다 — 저장은 여기 한 곳.
//  · 단축키 ⌥1~⌥6(윈도우 Alt+1~6) = 줄의 1~6번째. e.code 판정 · 입력칸·한글 조합 중 무시.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styled, { css } from 'styled-components';
import { useTranslation } from 'react-i18next';
import ChromeLink from '../Tab/ChromeLink';
import { useActiveTab } from '../../hooks/useTabStore';
import { useEscapeStack } from '../../hooks/useEscapeStack';
import { tabStore, kindOfPath } from '../../stores/tabStore';
import { iconForMenu, iconForPath } from './navMenuIcon';
import { menuKeyForPath } from '../../config/navMenus';
import { tabLabel } from '../Tab/tabLabel';
import { useFloatingPanel } from '../Common/popoverAnchor';
import { mediaTablet } from '../../theme/breakpoints';
import type { NavMenuEntry } from '../../config/navMenus';
import { useNavFavorites } from '../../hooks/useNavFavorites';
import {
  NAV_FAV_COLORS, NAV_FAV_MAX, NAV_FAV_ROW, cleanFavLabel, cleanFavPath, defaultFavColor, favInitial, isItemPath, newFavId,
  type NavFavItem,
} from '../../config/navFavorites';
import QuickNavEditDialog, { type MenuIconChoice } from './QuickNavEditDialog';
import { QUICKNAV_EVENT, sendQuickNav, type QuickNavSignal } from '../../utils/quickNavSignal';
import { useAuth } from '../../contexts/AuthContext';
import { listRecent, recordVisit, clearRecent, RECENT_EVENT, type RecentVisit } from '../../stores/recentVisits';

interface Resolved {
  item: NavFavItem;
  href: string | null;
  label: string;
  /** 아이콘 칸에 그릴 것 */
  glyph: React.ReactNode;
  /** 동그라미 바탕색(없으면 투명 — 메뉴 아이콘 그대로) */
  bg: string | null;
  active: boolean;
}

interface Props {
  /** 지금 이 사람에게 보이는 워크스페이스 메뉴(visibleNavMenus scope:'workspace') */
  menus: NavMenuEntry[];
  /** 사이드바가 접혔는가(64px) — 세로 줄 */
  collapsed: boolean;
  /** 서랍(폰·태블릿)에서 이동하면 서랍을 닫는다 */
  onNavigate?: () => void;
}

function pathMatches(here: string, href: string): boolean {
  if (!here || !href) return false;
  if (href.includes('?')) return here === href;
  const p = here.split('?')[0];
  return p === href || p.startsWith(href + '/');
}

export default function QuickNav({ menus, collapsed, onNavigate }: Props) {
  const { t } = useTranslation('layout');
  const { items, save, enabled } = useNavFavorites();
  const active = useActiveTab();
  const here = active?.path || '';
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const biz = user?.business_id ?? null;

  // ── 최근 연 것(2단계 · 이 기기) — 2초 넘게 머문 화면만, **방문 순간의 사람×워크스페이스 키**에 쓴다 ──
  const hereLabelNow = active ? tabLabel(active, t) : '';
  const labelRef = useRef(hereLabelNow);
  labelRef.current = hereLabelNow;
  const recordedRef = useRef<{ path: string; uid: unknown; biz: unknown } | null>(null);
  useEffect(() => {
    recordedRef.current = null;
    if (!enabled || !here || !uid || !biz) return undefined;
    const at = { path: here, uid, biz };
    const timer = window.setTimeout(() => {
      recordVisit(at.uid, at.biz, at.path, labelRef.current, kindOfPath(at.path));
      recordedRef.current = at;
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [enabled, here, uid, biz]);
  // 화면이 이름을 늦게 심으면(문서 제목 등) 같은 방문의 이름만 고친다
  useEffect(() => {
    const r = recordedRef.current;
    if (r && r.path === here && hereLabelNow) recordVisit(r.uid as number, r.biz as number, r.path, hereLabelNow, kindOfPath(r.path));
  }, [hereLabelNow, here]);
  const [recentTick, setRecentTick] = useState(0);
  useEffect(() => {
    const on = () => setRecentTick((x) => x + 1);
    window.addEventListener(RECENT_EVENT, on);
    return () => window.removeEventListener(RECENT_EVENT, on);
  }, []);

  const menuByKey = useMemo(() => new Map(menus.map((m) => [m.key, m])), [menus]);
  const menuLabel = useCallback((m: NavMenuEntry) => t(m.labelKey, { defaultValue: m.key }) as string, [t]);
  const menuGlyph = useCallback((m: NavMenuEntry, size = 16) => {
    const Ic = iconForMenu(m.key);
    return <Ic size={size} />;
  }, []);

  const resolved: Resolved[] = useMemo(() => items.map((it) => {
    if (it.type === 'menu') {
      const m = it.key ? menuByKey.get(it.key) : undefined;
      const label = it.label || (m ? menuLabel(m) : (it.key || '?'));
      const ic = it.icon;
      let glyph: React.ReactNode;
      if (ic && 'emoji' in ic) glyph = <Emoji>{ic.emoji}</Emoji>;
      else if (ic && 'menu' in ic && menuByKey.get(ic.menu)) glyph = menuGlyph(menuByKey.get(ic.menu)!);
      else glyph = m ? menuGlyph(m) : <Initial>{favInitial(label)}</Initial>;
      return { item: it, href: m ? m.to : null, label, glyph, bg: it.color ? NAV_FAV_COLORS[it.color] : null, active: !!m && pathMatches(here, m.to) };
    }
    const href = cleanFavPath(it.path);
    const label = it.label || (href || '?');
    const ic = it.icon;
    let glyph: React.ReactNode;
    let bg: string | null = it.color ? NAV_FAV_COLORS[it.color] : null;
    if (ic && 'emoji' in ic) glyph = <Emoji>{ic.emoji}</Emoji>;
    else if (ic && 'menu' in ic && menuByKey.get(ic.menu)) glyph = menuGlyph(menuByKey.get(ic.menu)!);
    // 메뉴 화면(보기 상태가 붙은 주소 포함)이면 사이드바와 같은 아이콘 — 첫 글자는 문서·대화 같은 항목 하나일 때만
    else if (href && !isItemPath(href) && menuKeyForPath(href)) { const Ic = iconForPath(href); glyph = <Ic size={16} />; }
    else { glyph = <Initial>{favInitial(label)}</Initial>; bg = bg || NAV_FAV_COLORS[defaultFavColor(label)]; }
    return { item: it, href, label, glyph, bg, active: !!href && pathMatches(here, href) };
  }), [items, menuByKey, menuLabel, menuGlyph, here]);

  // ── 펼침 ──
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<NavFavItem | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => { setAnchor(null); setPicking(false); setNote(null); }, []);
  const panel = useFloatingPanel<HTMLDivElement>(anchor, { align: 'start', zIndex: 10065, onDismiss: close, contentKey: `${items.length}-${picking}-${note}` });
  useEscapeStack(!!anchor && !editing, close);
  useEffect(() => {
    if (!anchor) return undefined;
    const onDown = (e: MouseEvent | TouchEvent) => {
      const el = e.target as Node;
      if (panel.ref.current?.contains(el) || anchor.contains(el)) return;
      close();
    };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('touchstart', onDown, true);
    return () => { document.removeEventListener('mousedown', onDown, true); document.removeEventListener('touchstart', onDown, true); };
  }, [anchor, close, panel.ref]);

  const failNote = t('nav.fav.saveFailed', '저장하지 못했어요. 다시 해 주세요') as string;
  const persist = useCallback(async (next: NavFavItem[]) => {
    try { await save(next); setNote(null); } catch { setNote(failNote); throw new Error('save_failed'); }
  }, [save, failNote]);

  const addMenu = useCallback(async (key: string) => {
    if (items.some((x) => x.type === 'menu' && x.key === key)) return;
    if (items.length >= NAV_FAV_MAX) { setNote(t('nav.fav.full', '즐겨찾기는 12개까지예요') as string); return; }
    await persist([...items, { id: newFavId(), type: 'menu', key, label: null, icon: null, color: null }]).catch(() => undefined);
  }, [items, persist, t]);

  const addPath = useCallback(async (raw: string, rawLabel?: string | null) => {
    const path = cleanFavPath(raw);
    if (!path) { setNote(t('nav.fav.cannotPin', '이 화면은 즐겨찾기에 둘 수 없어요') as string); return; }
    // 메뉴 첫 화면이면 메뉴형으로(이름이 언어를 따라가게)
    const asMenu = menus.find((m) => m.to === path);
    if (asMenu) { await addMenu(asMenu.key); return; }
    if (items.some((x) => x.type === 'path' && x.path === path)) return;
    if (items.length >= NAV_FAV_MAX) { setNote(t('nav.fav.full', '즐겨찾기는 12개까지예요') as string); return; }
    const label = cleanFavLabel(rawLabel || '') || cleanFavLabel(tabLabel({ title: '', path, kind: kindOfPath(path) }, t)) || path;
    await persist([...items, { id: newFavId(), type: 'path', path, kind: kindOfPath(path), label, icon: null, color: null }]).catch(() => undefined);
  }, [items, menus, addMenu, persist, t]);

  const removeItem = useCallback((id: string) => persist(items.filter((x) => x.id !== id)), [items, persist]);
  const move = useCallback((id: string, dir: -1 | 1) => {
    const i = items.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    persist(next).catch(() => undefined);
  }, [items, persist]);

  const recent: RecentVisit[] = useMemo(() => (anchor ? listRecent(uid, biz).slice(0, 15) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [anchor, uid, biz, recentTick]);

  // 지금 화면
  const herePath = cleanFavPath(here);
  const hereLabel = active ? tabLabel(active, t) : '';
  const herePinned = !!herePath && (items.some((x) => x.type === 'path' && x.path === herePath)
    || menus.some((m) => m.to === herePath && items.some((x) => x.type === 'menu' && x.key === m.key)));

  // ── 밖에서 오는 신호(우클릭·[☆]) ──
  const latest = useRef({ addPath, addMenu, removeItem, items });
  latest.current = { addPath, addMenu, removeItem, items };
  useEffect(() => {
    if (!enabled) return undefined;
    const on = (e: Event) => {
      const d = (e as CustomEvent<QuickNavSignal>).detail;
      if (!d) return;
      const L = latest.current;
      if (d.action === 'open') setAnchor((cur) => (cur ? null : (d.anchor || moreRef.current)));
      else if (d.action === 'add-path') void L.addPath(d.path, d.label);
      else if (d.action === 'add-menu') void L.addMenu(d.key);
      else if (d.action === 'edit') setEditing(L.items.find((x) => x.id === d.id) || null);
      else if (d.action === 'remove') void L.removeItem(d.id).catch(() => undefined);
    };
    window.addEventListener(QUICKNAV_EVENT, on);
    return () => window.removeEventListener(QUICKNAV_EVENT, on);
  }, [enabled]);

  // ── 단축키 ⌥1~⌥6 ──
  const rowHrefs = useRef<(string | null)[]>([]);
  rowHrefs.current = resolved.slice(0, NAV_FAV_ROW).map((r) => r.href);
  useEffect(() => {
    if (!enabled) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.metaKey || e.ctrlKey || e.isComposing) return;
      const tgt0 = e.target as HTMLElement | null;
      if (tgt0 && tgt0.closest('input, textarea, select, [contenteditable="true"], .ProseMirror')) return;
      // ⌥⇧T — 닫은 탭 다시 열기(탭 모드에서만 — 미러 모드는 탭이 없다)
      if (e.shiftKey && e.code === 'KeyT') {
        if (tabStore.reopenClosedTab()) e.preventDefault();
        return;
      }
      if (e.shiftKey) return;
      const m = /^Digit([1-6])$/.exec(e.code);
      if (!m) return;
      const tgt = e.target as HTMLElement | null;
      if (tgt && tgt.closest('input, textarea, select, [contenteditable="true"], .ProseMirror')) return;
      const href = rowHrefs.current[Number(m[1]) - 1];
      if (!href) return;
      e.preventDefault();
      tabStore.navigateActive(href);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [enabled]);

  const menuIcons: MenuIconChoice[] = useMemo(() => {
    const seen = new Set<unknown>();
    const out: MenuIconChoice[] = [];
    for (const m of menus) {
      if (m.section !== 'main' && m.section !== 'features' && m.section !== 'personal' && m.section !== 'manage') continue;
      const Ic = iconForMenu(m.key);   // 같은 그림은 한 번만
      if (seen.has(Ic)) continue;
      seen.add(Ic);
      out.push({ key: m.key, label: menuLabel(m), icon: menuGlyph(m, 18) });
    }
    return out;
  }, [menus, menuLabel, menuGlyph]);

  // ── 줄에 실제로 들어가는 칸 수 — 폭으로 센다(2026-12-19 AI 재검사 d96fbd06 ①) ──
  // 옛: 늘 6칸을 그리고 서랍(240px · 칸 40)에서는 가로로 넘겼다 → 칸 2개가 서랍 밖, [+1] 이 4번째 칸을 덮고
  //     실제로 안 보이는 3개를 «+1» 이라고 했다. 이제 [▾] 자리를 먼저 빼고 남는 칸만 그린다. [+n] = 전체 − 그린 칸.
  const rowRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<number>(NAV_FAV_ROW);
  const showRowNow = enabled && resolved.length > 0;
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!showRowNow || !row || collapsed) { setFit(NAV_FAV_ROW); return undefined; }
    const measure = () => {
      const more = moreRef.current;
      if (!more) return;
      const cs = window.getComputedStyle(row);
      const avail = row.clientWidth - parseFloat(cs.paddingLeft || '0') - parseFloat(cs.paddingRight || '0');
      const cellW = more.offsetWidth;   // 칸과 [▾] 는 같은 크기(cellCss)
      const gap = parseFloat(cs.columnGap || '0') || 0;
      if (avail <= 0 || cellW <= 0) return;   // 숨은 동안(display:none)은 옛 값 유지
      const slots = Math.floor((avail + gap) / (cellW + gap));
      setFit(Math.max(0, Math.min(NAV_FAV_ROW, slots - 1)));   // 하나는 [▾] 몫
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(row);
    return () => ro.disconnect();
  }, [showRowNow, collapsed]);

  if (!enabled) return null;

  const afterNav = () => { close(); onNavigate?.(); };
  const rowItems = resolved.slice(0, fit);
  const hiddenCount = resolved.length - rowItems.length;
  const showRow = resolved.length > 0;
  const editingRes = editing ? resolved.find((r) => r.item.id === editing.id) : null;
  const editingDefault = editing?.type === 'menu' && editing.key && menuByKey.get(editing.key) ? menuLabel(menuByKey.get(editing.key)!) : (editingRes?.label || '');

  return (
    <>
      {showRow && (
        <Row ref={rowRef} $collapsed={collapsed} data-testid="quicknav-row" role="toolbar" aria-label={t('nav.fav.quick', '빠른 이동') as string}>
          {rowItems.map((r, i) => (r.href ? (
            <Cell key={r.item.id} to={r.href} paintFirst $collapsed={collapsed} $active={r.active}
              data-testid={`quicknav-item-${i}`} data-quicknav-id={r.item.id}
              title={`${r.label}${i < 6 ? ` (${altHint(i + 1)})` : ''}`} aria-label={r.label}
              aria-current={r.active ? 'page' : undefined} onClick={afterNav}>
              <Dot $bg={r.bg}>{r.glyph}</Dot>
            </Cell>
          ) : (
            <GoneCell key={r.item.id} type="button" $collapsed={collapsed} title={`${r.label} — ${t('nav.fav.gone', '열 수 없는 곳이에요')}`}
              aria-label={r.label} data-quicknav-id={r.item.id} onClick={() => setEditing(r.item)}>
              <Dot $bg={r.bg}>{r.glyph}</Dot>
            </GoneCell>
          )))}
          <MoreBtn ref={moreRef} type="button" $collapsed={collapsed} data-testid="quicknav-more"
            aria-expanded={!!anchor} aria-haspopup="dialog"
            title={t('nav.fav.quick', '빠른 이동') as string} aria-label={t('nav.fav.quick', '빠른 이동') as string}
            onClick={(e) => { const el = e.currentTarget; setAnchor((cur) => (cur ? null : el)); }}>
            {hiddenCount > 0 ? <MoreCount>+{hiddenCount}</MoreCount> : <Chevron />}
          </MoreBtn>
        </Row>
      )}

      {anchor && createPortal(
        <Panel ref={panel.ref} style={panel.style} role="dialog" aria-label={t('nav.fav.quick', '빠른 이동') as string} data-testid="quicknav-panel">
          <PanelHead>{t('nav.fav.quick', '빠른 이동')}</PanelHead>
          <PinHere type="button" data-testid="quicknav-pin-here"
            disabled={!herePath || herePinned || items.length >= NAV_FAV_MAX}
            onClick={() => { if (herePath) void addPath(herePath, hereLabel); }}>
            <StarIcon />
            <span>{herePinned ? t('nav.fav.herePinned', '지금 화면은 고정되어 있어요') : !herePath ? t('nav.fav.cannotPin', '이 화면은 즐겨찾기에 둘 수 없어요') : t('nav.fav.pinHere', '이 화면 즐겨찾기')}</span>
            {!!herePath && !herePinned && <HereName>{hereLabel}</HereName>}
          </PinHere>
          {note && <Note role="alert">{note}</Note>}
          {!picking && (
            <>
              <GroupTitle>{t('nav.fav.title', '즐겨찾기')} <Muted>{items.length}/{NAV_FAV_MAX}</Muted></GroupTitle>
              {resolved.length === 0 && <Empty>{t('nav.fav.empty', '자주 가는 곳을 여기에 고정')}</Empty>}
              <List>
                {resolved.map((r, i) => (
                  <ListRow key={r.item.id} data-testid={`quicknav-list-${i}`}>
                    {r.href ? (
                      <ListLink to={r.href} paintFirst onClick={afterNav} $active={r.active}>
                        <Dot $bg={r.bg} $light>{r.glyph}</Dot><ListName>{r.label}</ListName>
                      </ListLink>
                    ) : (
                      <ListGone><Dot $bg={r.bg} $light>{r.glyph}</Dot><ListName>{r.label}</ListName><Muted>{t('nav.fav.gone', '열 수 없는 곳이에요')}</Muted></ListGone>
                    )}
                    <RowBtn type="button" disabled={i === 0} onClick={() => move(r.item.id, -1)} aria-label={t('nav.moveUp', '위로') as string}>↑</RowBtn>
                    <RowBtn type="button" disabled={i === resolved.length - 1} onClick={() => move(r.item.id, 1)} aria-label={t('nav.moveDown', '아래로') as string}>↓</RowBtn>
                    <RowBtn type="button" data-testid={`quicknav-edit-${i}`} onClick={() => setEditing(r.item)} aria-label={t('nav.fav.edit', '바꾸기') as string}>✎</RowBtn>
                  </ListRow>
                ))}
              </List>
              <PickBtn type="button" data-testid="quicknav-pick-menu" onClick={() => setPicking(true)} disabled={items.length >= NAV_FAV_MAX}>
                + {t('nav.fav.pickMenu', '메뉴에서 고르기')}
              </PickBtn>
              <GroupTitle>{t('nav.recent.title', '최근 연 것')}</GroupTitle>
              {recent.length === 0 && <Empty>{t('nav.recent.empty', '아직 기록이 없어요 — 이 기기에서 연 화면이 여기에 쌓여요')}</Empty>}
              <List data-testid="quicknav-recent">
                {recent.map((v, i) => {
                  const pinned = items.some((x) => (x.type === 'path' && x.path === v.path)) || menus.some((m) => m.to === v.path && items.some((x) => x.type === 'menu' && x.key === m.key));
                  const Ic = iconForPath(v.path);
                  const day = dayBucket(v.at);
                  const prevDay = i > 0 ? dayBucket(recent[i - 1].at) : null;
                  return (
                    <React.Fragment key={v.path}>
                      {day !== prevDay && <DayLabel>{t(`nav.recent.${day}`, day)}</DayLabel>}
                      <ListRow data-testid={`quicknav-recent-${i}`}>
                        <ListLink to={v.path} paintFirst onClick={afterNav} $active={pathMatches(here, v.path)}>
                          <Dot $bg={null} $light><Ic size={16} /></Dot><ListName>{v.label || v.path}</ListName>
                        </ListLink>
                        <RowBtn type="button" disabled={pinned || items.length >= NAV_FAV_MAX} data-testid={`quicknav-recent-pin-${i}`}
                          onClick={() => { void addPath(v.path, v.label); }}
                          title={t('nav.fav.pin', '즐겨찾기에 고정') as string} aria-label={t('nav.fav.pin', '즐겨찾기에 고정') as string}>{pinned ? '★' : '☆'}</RowBtn>
                      </ListRow>
                    </React.Fragment>
                  );
                })}
              </List>
              {recent.length > 0 && (
                <ClearBtn type="button" data-testid="quicknav-recent-clear" onClick={() => clearRecent(uid, biz)}>{t('nav.recent.clear', '기록 지우기')}</ClearBtn>
              )}
            </>
          )}
          {picking && (
            <>
              <GroupTitle>
                <BackBtn type="button" onClick={() => setPicking(false)} aria-label={t('nav.fav.back', '뒤로') as string}>‹</BackBtn>
                {t('nav.fav.pickMenu', '메뉴에서 고르기')}
              </GroupTitle>
              <List>
                {menus.filter((m) => m.section !== 'admin').map((m) => {
                  const pinned = items.some((x) => x.type === 'menu' && x.key === m.key);
                  return (
                    <PickRow key={m.key} type="button" disabled={pinned} data-testid={`quicknav-pick-${m.key}`}
                      onClick={() => { void addMenu(m.key); }}>
                      <Dot $bg={null} $light>{menuGlyph(m)}</Dot><ListName>{menuLabel(m)}</ListName>{pinned && <Muted>✓</Muted>}
                    </PickRow>
                  );
                })}
              </List>
            </>
          )}
        </Panel>, document.body,
      )}

      <QuickNavEditDialog
        item={editing}
        defaultLabel={editingDefault}
        menuIcons={menuIcons}
        onClose={() => setEditing(null)}
        onSave={async (next) => { await save(items.map((x) => (x.id === next.id ? next : x))); }}
        onRemove={async () => { if (editing) await save(items.filter((x) => x.id !== editing.id)); }}
      />
    </>
  );
}

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
function dayBucket(at: number): 'today' | 'yesterday' | 'earlier' {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  if (at >= d0.getTime()) return 'today';
  if (at >= d0.getTime() - 86400000) return 'yesterday';
  return 'earlier';
}
function altHint(n: number) { return IS_MAC ? `⌥${n}` : `Alt+${n}`; }

/** 검색 줄 끝 [☆] — 즐겨찾기 0개일 때만(MainLayout 이 그린다). 누르면 같은 펼침이 이 단추 아래 열린다. */
export function QuickNavStarButton({ label }: { label: string }) {
  return (
    <StarBtn type="button" data-testid="quicknav-star" title={label} aria-label={label}
      onClick={(e) => sendQuickNav({ action: 'open', anchor: e.currentTarget })}>
      <StarIcon />
    </StarBtn>
  );
}

const StarIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
  </svg>
);
const Chevron = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
);

// ── 줄 ── (데스크탑 칸 24×32 · 간격 3 = 7칸 186px / 서랍 칸 40×40 · 간격 4 · 좌우 12 = 216px 에 5칸(4 + [▾]) / 접힘 세로)
// 넘치는 칸은 그리지 않는다(위 fit) — 가로 넘김을 두면 칸이 서랍 밖으로 나가고 [+n] 이 칸을 덮었다.
const Row = styled.div<{ $collapsed: boolean }>`
  display: flex; align-items: center; gap: 3px;
  padding: 0 16px;
  ${(p) => p.$collapsed && css`
    flex-direction: column; gap: 2px; padding: 6px 0;
    border-top: 1px solid rgba(255,255,255,0.08); border-bottom: 1px solid rgba(255,255,255,0.08);
    margin: 4px 0;
  `}
  ${mediaTablet} { gap: 4px; padding: 0 12px 2px; overflow: hidden; }
`;
const cellCss = css<{ $collapsed: boolean; $active?: boolean }>`
  flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center;
  width: 24px; height: 32px; border-radius: 6px; padding: 0; border: none; cursor: pointer;
  background: transparent; color: #CCFBF1; text-decoration: none; position: relative;
  /* 마우스가 있는 기기에서만 올림 배경 — 터치는 누른 뒤 :hover 가 붙은 채 남아 칸 뒤에 진한 네모가 남았다(2026-12-20 Irene «진한색 있고 깔끔하지가 않을까») */
  @media (hover: hover) { &:hover { background: rgba(255,255,255,0.10); color: #fff; } }
  -webkit-tap-highlight-color: transparent;
  &:focus-visible { outline: 2px solid rgba(94,234,212,0.5); outline-offset: 0; }
  ${(p) => p.$active && css`&::after { content: ''; position: absolute; left: 4px; right: 4px; bottom: 0; height: 2px; border-radius: 1px; background: #5EEAD4; }`}
  ${(p) => p.$collapsed && css`width: 40px; height: 32px;`}
  ${mediaTablet} { width: 40px; height: 40px; }
`;
const Cell = styled(ChromeLink)<{ $collapsed: boolean; $active?: boolean }>`${cellCss}`;
const GoneCell = styled.button<{ $collapsed: boolean }>`${cellCss} opacity: 0.4;`;
// [▾]/[+n] 은 오른쪽 끝 — 펼침이 바꾸기·빼기의 유일한 문이라 늘 보인다(칸 수 계산이 이 자리를 먼저 뺀다)
const MoreBtn = styled.button<{ $collapsed: boolean }>`
  ${cellCss} color: #99F6E4;
  svg { transition: transform 0.15s; }
  /* 열림 표시는 네모 배경이 아니라 꺾쇠를 뒤집고 밝힌다 */
  &[aria-expanded='true'] { color: #fff; svg { transform: rotate(180deg); } }
  ${mediaTablet} { margin-left: auto; }
`;
const MoreCount = styled.span`font-size: 0.6875rem; font-weight: 700;`;
const Dot = styled.span<{ $bg: string | null; $light?: boolean }>`
  width: 20px; aspect-ratio: 1; border-radius: 50%; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: ${(p) => p.$bg || 'transparent'};
  color: ${(p) => (p.$bg ? '#0F172A' : (p.$light ? '#334155' : 'currentColor'))};
  ${(p) => p.$bg && css`svg { width: 70%; height: 70%; }`}
  ${mediaTablet} { width: 26px; }
`;
const Emoji = styled.span`font-size: 0.875rem; line-height: 1; ${mediaTablet} { font-size: 1.125rem; }`;
const Initial = styled.span`font-size: 0.6875rem; font-weight: 700; line-height: 1; ${mediaTablet} { font-size: 0.8125rem; }`;
const StarBtn = styled.button`
  flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center;
  width: 32px; padding: 0; background: transparent; border: none; color: #99F6E4; cursor: pointer;
  @media (hover: hover) { &:hover { background: rgba(255,255,255,0.08); color: #fff; } }
  -webkit-tap-highlight-color: transparent;
  &:focus-visible { outline: 2px solid rgba(94,234,212,0.4); outline-offset: -2px; }
  ${mediaTablet} { width: 44px; min-height: 40px; }
`;

// ── 펼침 ── (흰 카드 · dropdownShell 과 같은 톤)
const Panel = styled.div`
  width: 300px; max-width: calc(100vw - 16px); overflow-y: auto;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 12px;
  box-shadow: 0 12px 32px rgba(15,23,42,0.18); padding: 8px; color: #0F172A;
`;
const PanelHead = styled.div`font-size: 0.8125rem; font-weight: 700; padding: 4px 8px 8px; color: #0F172A;`;
const PinHere = styled.button`
  width: 100%; display: flex; align-items: center; gap: 8px; text-align: left;
  min-height: 36px; padding: 6px 8px; border-radius: 8px; border: 1px dashed #99F6E4; background: #F0FDFA;
  color: #0F766E; font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:disabled { cursor: default; color: #64748B; background: #F8FAFC; border-color: #E2E8F0; }
  ${mediaTablet} { min-height: 44px; }
`;
const HereName = styled.span`margin-left: auto; max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #334155; font-weight: 500;`;
const Note = styled.div`font-size: 0.75rem; color: #E11D48; padding: 6px 8px 0;`;
const GroupTitle = styled.div`display: flex; align-items: center; gap: 4px; font-size: 0.75rem; font-weight: 600; color: #64748B; padding: 12px 8px 4px;`;
const Muted = styled.span`margin-left: auto; font-size: 0.75rem; color: #94A3B8; font-weight: 500; white-space: nowrap;`;
const Empty = styled.div`font-size: 0.8125rem; color: #94A3B8; padding: 6px 8px;`;
const List = styled.div`display: flex; flex-direction: column;`;
const ListRow = styled.div`display: flex; align-items: center; gap: 2px;`;
const listItemCss = css<{ $active?: boolean }>`
  flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px;
  min-height: 36px; padding: 4px 8px; border-radius: 8px; color: #0F172A; text-decoration: none; font-size: 0.8125rem;
  ${(p) => p.$active && css`background: #F0FDFA; font-weight: 600;`}
  ${mediaTablet} { min-height: 44px; }
`;
const ListLink = styled(ChromeLink)<{ $active?: boolean }>`${listItemCss} &:hover { background: #F1F5F9; }`;
const ListGone = styled.div<{ $active?: boolean }>`${listItemCss} opacity: 0.6;`;
const ListName = styled.span`flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const RowBtn = styled.button`
  flex-shrink: 0; width: 28px; height: 32px; border-radius: 6px; border: none; background: transparent;
  color: #64748B; cursor: pointer; font-size: 0.8125rem;
  &:hover:not(:disabled) { background: #F1F5F9; color: #0F172A; }
  &:disabled { opacity: 0.3; cursor: default; }
  ${mediaTablet} { width: 36px; height: 40px; }
`;
const PickBtn = styled.button`
  width: 100%; margin-top: 6px; min-height: 36px; border-radius: 8px; border: 1px solid #E2E8F0; background: #fff;
  color: #0F766E; font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { background: #F0FDFA; }
  &:disabled { color: #94A3B8; cursor: default; }
  ${mediaTablet} { min-height: 44px; }
`;
const PickRow = styled.button<{ $active?: boolean }>`
  ${listItemCss} width: 100%; border: none; background: transparent; cursor: pointer; text-align: left;
  &:hover:not(:disabled) { background: #F1F5F9; }
  &:disabled { cursor: default; opacity: 0.55; }
`;
const BackBtn = styled.button`width: 32px; height: 32px; border: none; background: transparent; cursor: pointer; color: #334155; font-size: 1rem;`;
const DayLabel = styled.div`font-size: 0.6875rem; color: #94A3B8; padding: 6px 8px 2px;`;
const ClearBtn = styled.button`
  display: block; margin: 4px 0 0 auto; padding: 4px 8px; border: none; background: transparent;
  color: #64748B; font-size: 0.75rem; cursor: pointer; border-radius: 6px;
  &:hover { background: #F1F5F9; color: #0F172A; }
`;
