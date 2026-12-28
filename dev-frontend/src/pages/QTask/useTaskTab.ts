// useTaskTab — Q task 의 «범위(내 업무/전체 업무) + 탭» 을 주소와 맞춘다. 판정은 이 파일 한 곳.
//
// · 전체 업무 탭 값(workspace-*)은 /tasks/workspace 의 것이다. /tasks?tab=workspace-weekly 로 오면
//   조용히 «이번 주» 로 바꾸지 않고 **주소를 /tasks/workspace 로 바로잡아** 그 탭을 연다(다른 주소 값은 유지) (2026-12-28).
// · 주소는 window.location 이 아니라 **이 화면의 라우터** 에서 읽는다 — 데스크탑·태블릿은 앱 탭마다 라우터가 따로라
//   window 를 읽으면 뒤에 있던 탭이 앞 탭의 주소로 탭을 골랐다.
// · 화면이 떠 있는 채로 주소만 바뀌는 것(뒤로 가기·링크)도 따라간다. 탭 값이 없는 주소면 보던 탭을 지킨다.
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

export type Scope = 'mine' | 'workspace';
const MINE_TABS = ['today', 'week', 'all', 'requested', 'watching', 'weekly-review'] as const;
const WS_TABS = ['workspace-tasks', 'workspace-weekly', 'workspace-monthly'] as const;
export type ListTab = typeof MINE_TABS[number] | typeof WS_TABS[number];

const WS_PATH = '/tasks/workspace';
const isMineTab = (v: string | null): v is ListTab => (MINE_TABS as readonly string[]).includes(v || '');
const isReportTab = (v: string | null) => v === 'workspace-weekly' || v === 'workspace-monthly';
const isWsTab = (v: string | null): v is ListTab => (WS_TABS as readonly string[]).includes(v || '');

export function useTaskTab({ isClient, canManageReports }: { isClient: boolean; canManageReports: boolean }) {
  const location = useLocation();
  const navigate = useNavigate();
  const locRef = useRef(location);
  locRef.current = location;

  const urlTab = new URLSearchParams(location.search).get('tab');
  const onWsPath = location.pathname.endsWith(WS_PATH);
  const scope: Scope = onWsPath || isWsTab(urlTab) ? 'workspace' : 'mine';

  /** 이 주소에서 열 탭 — keep 은 주소에 탭 값이 없을 때 지킬 «보던 탭» */
  const resolve = (keep: ListTab | null): ListTab => {
    if (scope === 'workspace') {
      return isWsTab(urlTab) ? urlTab : (isWsTab(keep) ? keep : 'workspace-tasks');
    }
    // 업무보고는 직원 것 — 고객이 그 주소로 오면 «요청하기»
    const open = (v: string | null): v is ListTab => isMineTab(v) && !(isClient && v === 'weekly-review');
    if (open(urlTab)) return urlTab;
    if (open(keep)) return keep;
    // 고객은 «요청하기» 탭으로 연다 (2026-11-06 Irene «권고대로») — 고객의 오늘/이번 주는 «고객이 할 차례(컨펌)» 만 올려
    //   요청한 업무가 단계마다 나왔다 사라졌다. 진행 상황을 단계별로 다 보는 곳은 요청하기 탭이다(목록 기준은 안 바꾼다).
    return isClient ? 'requested' : 'week';
  };

  const [picked, setPicked] = useState<ListTab>(() => resolve(null));
  // 떠 있는 채로 주소가 바뀌면 그리기 전에 맞춘다(효과로 하면 옛 탭이 한 번 번쩍인다)
  const urlKey = `${scope}|${urlTab || ''}`;
  const [seenKey, setSeenKey] = useState(urlKey);
  if (seenKey !== urlKey) {
    setSeenKey(urlKey);
    const next = resolve(picked);
    if (next !== picked) setPicked(next);
  }
  // 전체 보고서는 대표·관리자만 — 나머지는 «전체 업무» 로(빈 화면 방지). 보는 중에 권한이 바뀌어도 같다.
  const denied = isReportTab(picked) && !canManageReports;
  const tab: ListTab = denied ? 'workspace-tasks' : picked;

  // 주소 바로잡기 — pqFix 는 앱 탭의 히스토리가 새 칸을 쌓지 않게 한다(tabHistory.decidePaneNav).
  //   쌓으면 뒤로 가기가 틀린 주소로 돌아가 다시 바로잡혀 빠져나오지 못한다.
  const wrongUrl = isWsTab(urlTab) && (!onWsPath || (isReportTab(urlTab) && !canManageReports));
  useEffect(() => {
    if (!wrongUrl) return;
    const sp = new URLSearchParams(location.search);
    sp.set('tab', tab);
    navigate({ pathname: WS_PATH, search: '?' + sp.toString() },
      { replace: true, state: { ...(location.state as object | null), pqFix: true } });
  }, [wrongUrl, location.search, location.state, tab, navigate]);

  const setTab = (t: ListTab) => {
    setPicked(t);
    const sp = new URLSearchParams(locRef.current.search);
    sp.set('tab', t);
    sp.delete('task'); // 탭 변경 시 detail 패널도 같이 정리 (closeDetail race 회피)
    navigate({ pathname: locRef.current.pathname, search: '?' + sp.toString() }, { replace: true });
  };

  const setScope = (s: Scope) => {
    const fits = s === 'workspace' ? isWsTab(tab) : isMineTab(tab);
    const next: ListTab = fits ? tab : (s === 'workspace' ? 'workspace-tasks' : 'week');
    setPicked(next);
    const sp = new URLSearchParams(locRef.current.search);
    sp.set('tab', next);
    navigate({ pathname: s === 'workspace' ? WS_PATH : '/tasks', search: '?' + sp.toString() });
  };

  return { scope, tab, setTab, setScope };
}
