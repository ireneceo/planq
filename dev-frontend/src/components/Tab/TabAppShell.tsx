// components/Tab/TabAppShell.tsx — ⑥ 멀티탭 앱 셸 (router-less zone)
//
// BrowserRouter 조상 없이 렌더 → 각 TabPane 의 MemoryRouter 가 형제(§3, invariant 통과).
// chrome(MainLayout: 사이드바·TabStrip·오버레이) 1회 마운트 + alive 탭 pane 들 동시 렌더(keep-alive).
import { useEffect } from 'react';
import MainLayout from '../Layout/MainLayout';
import TabPane from './TabPane';
import PopstateBridge from './PopstateBridge';
import ChromeOverlays from './ChromeOverlays';
import { useTabs, useActiveTab } from '../../hooks/useTabStore';
import { installRoutePrefetch } from '../../lib/routePrefetch';
import { useTranslation } from 'react-i18next';
import { tabLabel } from './tabLabel';

export default function TabAppShell() {
  const tabs = useTabs();
  const active = useActiveTab();
  const { t, i18n } = useTranslation('layout');
  // 탭 모드(태블릿·데스크탑)에도 페이지 미리 받기를 건다 — 여태 ShellApp(폰)에만 있어서 태블릿은
  //   메뉴를 처음 누를 때마다 그 페이지를 그 자리에서 받고 해석했다(2026-11-02).
  useEffect(() => installRoutePrefetch(), []);

  // 활성 탭 변경 → 브라우저 주소창 replaceState(전환은 히스토리에 안 쌓음) + document.title.
  useEffect(() => {
    if (!active) return;
    // ★ 같은 주소를 다시 쓰는 것이면(탭 안 이동을 UrlMirror 가 이미 push 한 직후) 칸 번호 pqIdx 를 보존한다.
    //   통째로 덮으면 번호가 지워져 UrlMirror 가 «바로 전 칸» 을 모르고, X 로 닫은 업무가 뒤로 가기에 다시 열렸다.
    //   다른 주소로 바뀌는 것(탭 전환)이면 그 칸의 번호는 더 이상 맞지 않으므로 버린다.
    try {
      const here = window.location.pathname + (window.location.search || '');
      const cur = (window.history.state || {}) as { pqIdx?: number };
      const keep = here === active.path && typeof cur.pqIdx === 'number' ? { pqIdx: cur.pqIdx } : {};
      window.history.replaceState({ ...keep, pqTab: active.id }, '', active.path);
    } catch { /* noop */ }
    // ★ 칩과 같은 이름(tabLabel) — 화면이 제목을 안 심는 탭에서 앞 탭 제목이 남지 않게(2026-12-02).
    document.title = `${tabLabel(active, t)} · PlanQ`;
  }, [active?.id, active?.path, active?.title, active?.kind, i18n.language, t]);

  return (
    <MainLayout tabMode>
      {tabs.filter((t) => t.alive).map((t) => (
        <TabPane key={t.id} tab={t} active={active?.id === t.id} />
      ))}
      <PopstateBridge />
      <ChromeOverlays />
    </MainLayout>
  );
}
