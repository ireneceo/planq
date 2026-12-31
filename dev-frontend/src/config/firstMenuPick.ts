// 쓸 기능 고르기(/first/menus) — «하는 일 → 미리 켜 둘 메뉴» 표 한 곳 (2026-12-31 · docs/FIRST_DAY_DESIGN.md §6-2)
//   메뉴 키는 config/navMenus 와 같다. 여기 없는 메뉴가 새로 생기면 «그 밖» 끝에 켜진 채 붙는다(조용히 숨지 않게).
//   가리는 것은 사이드바 «메뉴 편집» 과 같은 값(nav_prefs.hidden)이다 — 권한이 아니다.
import { visibleNavMenus, type NavMenuEntry } from './navMenus';
import type { NavPrefs, NavPrefSection } from './navPrefs';

export type TeamWork = 'a' | 'b' | 'c';   // a 고객 일 · b 팀 프로젝트 · c 견적·계약·청구
export const TEAM_WORKS: TeamWork[] = ['a', 'b', 'c'];

/** 끌 수 없는 것 — 고객 요청 받기 · 할 일·담당자 */
export const LOCKED = ['talk', 'task'];
/** 무엇을 골라도 켜 두는 것. payroll 은 기능을 켠 곳에만 보이니, 보이면 켜 둔다 */
const ALWAYS = ['files', 'my-feedback', 'payroll'];
const BY_WORK: Record<TeamWork, string[]> = {
  a: ['sale', 'project'],
  b: ['project', 'calendar'],
  c: ['sale', 'docs', 'bill', 'received-signatures'],
};

export type PickGroup = 'locked' | 'work' | 'money' | 'more' | 'me';
const GROUPS: Array<[PickGroup, string[]]> = [
  ['locked', LOCKED],
  ['work', ['sale', 'project', 'calendar', 'files']],
  ['money', ['docs', 'bill', 'received-signatures']],
  ['more', ['mail', 'note', 'info']],
  ['me', ['attendance', 'personal-vault', 'payroll', 'my-feedback']],
];
const KNOWN = new Set(GROUPS.flatMap(([, keys]) => keys));
const isNavPref = (m: NavMenuEntry) => m.section === 'features' || m.section === 'personal';

/** 지금 이 사람에게 보이는 메뉴 중 가릴 수 있는 것 */
export const pickableMenus = (opts: Omit<Parameters<typeof visibleNavMenus>[0], 'scope'>): NavMenuEntry[] =>
  visibleNavMenus({ ...opts, scope: 'workspace' }).filter(isNavPref);

export function groupMenus(menus: NavMenuEntry[]): Array<{ group: PickGroup; items: NavMenuEntry[] }> {
  const by = new Map(menus.map((m) => [m.key, m]));
  const extra = menus.filter((m) => !KNOWN.has(m.key));
  return GROUPS.map(([group, keys]) => ({
    group, items: [...keys.map((k) => by.get(k)).filter((m): m is NavMenuEntry => !!m), ...(group === 'more' ? extra : [])],
  })).filter((g) => g.items.length > 0);
}

/** 고른 일들의 합집합 → 미리 켜 둘 메뉴 키 */
export function presetFor(works: TeamWork[], menus: NavMenuEntry[]): Set<string> {
  const on = new Set([...LOCKED, ...ALWAYS, ...works.flatMap((w) => BY_WORK[w])]);
  return new Set(menus.filter((m) => on.has(m.key) || !KNOWN.has(m.key)).map((m) => m.key));
}

/** 켠 것 → 저장 값. 가린 것이 없으면 null(기본 그대로) */
export function prefsFromPick(on: Set<string>, menus: NavMenuEntry[]): NavPrefs | null {
  const sections: NavPrefs['sections'] = {};
  for (const s of ['features', 'personal'] as NavPrefSection[]) {
    const hidden = menus.filter((m) => m.section === s && !on.has(m.key) && !LOCKED.includes(m.key)).map((m) => m.key);
    if (hidden.length) sections[s] = { order: [], hidden };
  }
  return Object.keys(sections).length ? { v: 1, tip: true, sections } : null;
}

/** 가린 메뉴 수 — 저장 값 ∩ 지금 보이는 메뉴(권한·기능으로 안 보이는 것은 세지 않는다) */
export function hiddenCount(prefs: NavPrefs | null | undefined, visible: NavMenuEntry[]): number {
  return visible.filter((m) => isNavPref(m) && prefs?.sections?.[m.section as NavPrefSection]?.hidden?.includes(m.key)).length;
}
