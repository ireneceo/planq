// components/Tab/tabLabel.ts — 탭 이름 한 벌. 탭 칩(TabStrip)과 브라우저·창 제목(TabAppShell)이 같이 쓴다.
//
// 2026-12-02 (Irene «탭 이름이 페이지이름 제대로 가져오게 전체 점검해»): 창 제목은 화면이 심은 제목(tab.title)이
//   있을 때만 바뀌어서, 메뉴 표로 이름이 정해지는 화면(설정·통계·내 계정 등)으로 옮기면 **앞 탭의 제목이 그대로 남았다.**
//   칩과 창 제목이 서로 다른 규칙을 쓰면 반드시 갈라진다 — 그래서 여기 한 곳.
import type { TFunction } from 'i18next';
import type { Tab, TabKind } from '../../stores/tabStore';
import { navLabelKeyForPath } from '../../config/navMenus';

// kind → layout ns nav 라벨 키 (사이드바와 동일 문구) — 표에 없는 경로의 마지막 기댈 곳
export const NAV_KEY: Record<TabKind, string> = {
  home: 'nav.home', dashboard: 'nav.dashboard', inbox: 'nav.inbox', talk: 'nav.talk', mail: 'nav.qmail', sale: 'nav.qsale',
  task: 'nav.task', project: 'nav.project', projectDetail: 'nav.project', calendar: 'nav.calendar',
  note: 'nav.note', docs: 'nav.docs', info: 'nav.qinfo', files: 'nav.file',
  clients: 'nav.clients', bill: 'nav.qbill', admin: 'nav.sectionAdmin', other: 'nav.settings',
};

/** 탭 이름 — 화면이 심은 제목이 있으면 그것, 없으면 메뉴 표(쿼리까지 보고), 그것도 없으면 kind. `t` 는 layout ns. */
export function tabLabel(tab: Pick<Tab, 'title' | 'path' | 'kind'>, t: TFunction): string {
  if (tab.title) return tab.title;
  // ★ 표를 먼저 읽는다 — 관리자만이 아니라 **모든 경로**가 대상이다(2026-09-17, #414).
  //   `NAV_KEY[kind]` 는 kind 가 정해진 화면의 이름이고, 그 밖의 화면(`other`)에서는
  //   `nav.settings`("설정")로 떨어져 **알림·새 소식·내 프로필이 전부 "설정"** 이었다.
  const key = navLabelKeyForPath(tab.path) || NAV_KEY[tab.kind];
  return t(key, { defaultValue: tab.kind }) as string;
}
