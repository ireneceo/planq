import { useEffect, useRef } from 'react';

// ─── 뒤로 가기 = 패널 닫기 (폰 = 미러 모드. 탭 모드는 UrlMirror) ──────────────────────────────────────
// 2026-09-29 운영 #437 (Irene: "모바일에서 확인필요에서 업무 누르면 닫지도 못하고 뒤로도 못가고 …
//   이거 그냥 업무해도 나왔다가 뒤로가면 다시 확인필요 나오면 되는 거 아니야? 다른 우측패널도
//   다 동일해야 할 듯 해. 헬프도.")
//
// 폰에서 우측패널은 전체화면이라 사용자에게는 **새 화면**이다. 그런데 화면 상태(useState)로만 열면
// 히스토리에 흔적이 없어서, 뒤로 가기(iOS 스와이프·안드로이드 뒤로 버튼·브라우저)가 패널이 아니라
// **그 밑의 페이지를 떠난다**(실측: 확인필요 → 업무 → 뒤로 = /dashboard).
//
// 그래서 패널이 열리는 순간 **같은 주소로 히스토리 한 칸**을 쌓고, 그 칸이 빠지면(뒤로) 패널을 닫는다.
//
// ★ 주소로 여는 패널(`?task=` 등)은 건드리지 않는다. 그것은 열 때 이미 한 칸이 쌓였고, 뒤로 가면
//   주소가 바뀌어 스스로 닫힌다. 거기에 칸을 또 쌓으면 뒤로를 두 번 눌러야 닫힌다.
//   판정: 패널이 열리기 직전(NAV_WINDOW_MS)에 **칸을 쌓는** 주소 이동(pushState)이 있었는가.
//   있었으면 = 주소 이동과 함께 열렸다 = 주소가 이미 히스토리를 맡는다.
//   (라우터 키로 재면 조건부로 마운트되는 패널 — `{id && <Drawer/>}` — 은 "열리기 전" 이 없어 못 잰다.)
// ★ 닫기 버튼(X·돌아가기·백드롭·Esc)으로 닫으면 쌓아 둔 칸을 **스스로 걷는다**(history.back).
//   안 걷으면 뒤로를 한 번 더 눌러야 페이지를 떠나는 "먹통 뒤로" 가 된다.
// ★ 라우터 상태(idx·key)는 **보존**한 채 표식만 더한다 — 안 그러면 라우터가 자기 위치를 잃는다.

const MARK = '__pqOverlay';

type Entry = { token: number; close: () => void };
const stack: Entry[] = [];
// 버튼으로 닫혀 칸을 걷기 직전인 표식 — 그 한 틱 사이 라우터·UrlMirror 의 replace 가 표식을 지우지 않게 잇는다.
const closing = new Set<number>();
// ★ 번호는 **새로고침을 넘어 유일**해야 한다(2026-12-29) — 표식은 히스토리에 남는데 0 부터 다시 세면 새 칸이 옛 칸과
//   같은 번호가 되어, 뒤로 가도 «아직 내 칸» 으로 보고 패널을 닫지 않았다.
let seq = Date.now();

function currentMark(): number | null {
  const s = window.history.state as Record<string, unknown> | null;
  const v = s && s[MARK];
  return typeof v === 'number' ? v : null;
}

// 새로고침 전에 쌓아 둔 칸 위에서 시작했는가 — 그러면 다시 열린 패널은 새 칸을 쌓지 않고 **그 칸을 이어받는다**.
//   또 쌓으면 닫은 뒤에 «한 번 헛도는 뒤로» 가 새로고침 횟수만큼 남는다.
let bootMark: number | null = typeof window !== 'undefined' ? currentMark() : null;

// 마지막 «칸을 쌓는» 주소 이동 시각 — 라우터가 부르는 pushState 를 한 번 감싸 잰다(우리 표식 칸은 빼고).
const NAV_WINDOW_MS = 700;
let lastNavAt = 0;
let ownPush = false;
// 마지막 «덮어쓰기» 이동 — 어디서 어디로 갔는가. 주소를 replace 로 바꿔 여는 패널(Q task `?task=`)을 알아본다.
let lastReplace: { at: number; from: string; to: string } | null = null;
// 최근에 «떠난» 주소(push·replace 둘 다) — 딥링크 도착 판정용(NativeBridge.deepLinkNav · leftHrefSince).
//   화면이 여는 신호(`?compose=1`)를 읽자마자 주소에서 지우면 «지금 주소 == 목적지» 판정은 영영 거짓이다.
//   그래서 «목적지 주소에 한 번 섰다가 떠났나» 를 여기서 본다(2026-12-19 Irene «만들었다는 링크 열면 빈 화면»).
const recentLeft: Array<{ at: number; href: string }> = [];
function noteLeft(from: string) {
  if (window.location.href === from) return;
  recentLeft.push({ at: Date.now(), href: from });
  if (recentLeft.length > 20) recentLeft.shift();
}
/** since(ms) 이후 이 창이 href(같은 출처 경로+검색 또는 전체 주소)에서 다른 주소로 떠난 적이 있는가. */
export function leftHrefSince(href: string, since: number): boolean {
  let target: string;
  try { target = new URL(href, window.location.origin).href; } catch { return false; }
  return recentLeft.some((e) => e.at >= since && e.href === target);
}
if (typeof window !== 'undefined' && window.history) {
  const origPush = window.history.pushState.bind(window.history);
  window.history.pushState = (...args: Parameters<History['pushState']>) => {
    if (!ownPush) lastNavAt = Date.now();
    const from = window.location.href;
    const r = origPush(...args);
    noteLeft(from);
    return r;
  };
  const origReplace = window.history.replaceState.bind(window.history);
  window.history.replaceState = (...args: Parameters<History['replaceState']>) => {
    if (ownPush) return origReplace(...args);
    const from = window.location.href;
    // 열린 패널의 칸을 라우터가 덮어쓰면(닫으며 `?task=` 를 지우는 replace 등) 표식을 **잇는다** —
    //   표식이 사라지면 그 칸이 우리 것인지 몰라 걷지 못하고, 뒤로를 한 번 더 눌러야 떠나게 된다.
    const cur = currentMark();
    let [state, unused, url] = args;
    if (cur !== null && (cur === bootMark || stack.some((e) => e.token === cur) || closing.has(cur))) {
      const st = (state && typeof state === 'object') ? state as Record<string, unknown> : {};
      if (st[MARK] === undefined) state = { ...st, [MARK]: cur };
    }
    const r = origReplace(state, unused, url);
    noteLeft(from);
    if (window.location.href !== from) lastReplace = { at: Date.now(), from, to: window.location.href };
    return r;
  };
}

// 버튼으로 닫으며 우리가 부른 back() 이 도착할 칸에 **씌울 주소**.
//   주소를 바꿔 여는 패널(`?task=`)은 닫을 때 라우터가 표식 칸의 주소를 «닫힌 주소» 로 덮어쓴다.
//   그런데 걷어 내려가 닿는 아래 칸은 여전히 «열린 주소» 일 수 있다(처음부터 `?task=` 로 들어온 경우).
//   거기 닿으면 화면이 주소를 읽어 **패널이 다시 열린다.** 그래서 닿기 직전에 닫힌 주소로 바꿔 둔다.
// replace 가 같은 경로에서 검색 인자를 **지우기만** 했는가(여는 신호 소비) — 더하거나 값을 바꾼 것은 아니다.
function onlyRemovedParams(from: string, to: string): boolean {
  try {
    const a = new URL(from), b = new URL(to);
    if (a.pathname !== b.pathname || a.search === b.search) return false;
    let removed = false;
    for (const [k, v] of b.searchParams) if (a.searchParams.get(k) !== v) return false;
    for (const k of a.searchParams.keys()) if (!b.searchParams.has(k)) removed = true;
    return removed;
  } catch { return false; }
}

let pendingFixUrl: string | null = null;
// 버튼으로 닫으며 부른 back() 이 아직 도착하지 않았다 — 그 사이 새 패널이 칸을 쌓으면 그 back 이 **새 칸을 걷어**
//   방금 연 패널이 바로 닫힌다(2026-10-23 실측: 폰 Q talk 새 대화 창을 닫고 고객 추가 드로어를 열면 드로어가 즉시 닫혔다).
//   새 칸은 그 back 이 도착한 뒤에 쌓는다.
let backPending = 0;

// ★ 이 모듈이 **읽힐 때** 붙인다(App → NativeBridge 가 정적으로 불러와 BrowserRouter 가 붙기 전이다) — 라우터가 주소를
//   읽기 **전에** 위 «씌울 주소» 를 적용해야 한다. 첫 패널이 열릴 때 붙이면 라우터가 먼저 옛 주소(`?business=`)를 읽어
//   방금 닫은 패널을 **다시 열었다**(2026-12-29 폰 실측: 주소로 바로 들어온 서랍이 닫기 한 번에 안 닫힘).
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (backPending > 0) backPending -= 1;
    if (pendingFixUrl) {
      const url = pendingFixUrl; pendingFixUrl = null;
      ownPush = true;
      try { window.history.replaceState(window.history.state, '', url); } finally { ownPush = false; }
      return; // 우리가 부른 back — 이미 스택에서 뺐다
    }
    // 뒤로 가서 **맨 위 패널의 칸**을 벗어났으면 그 패널을 닫는다(한 번에 하나 — 중첩은 하나씩).
    const top = stack[stack.length - 1];
    if (!top) return;
    if (currentMark() === top.token) return;
    stack.pop();
    // 닫기는 라우터가 이 이동을 다 반영한 **뒤에** — 닫으며 주소를 바꾸는 패널이 라우터와 엇갈리지 않게.
    setTimeout(() => top.close(), 0);
  }, true);
}

export function useBackToClose(active: boolean, onClose: () => void): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!active || typeof window === 'undefined') return undefined;
    // ★ 탭 모드(태블릿·데스크탑, 폭 550↑)에서는 쓰지 않는다 — 그쪽 히스토리는 UrlMirror **한 곳**이 맡는다.
    //   탭 안의 효과는 브라우저 타이머보다도 늦게 돌아서 이 훅이 창 주소를 믿을 수 없다(2026-09-29 실측:
    //   한 틱 미뤄도 옛 주소로 칸을 쌓았다). 둘이 같이 쌓으면 X 로 닫은 업무가 뒤로 가기에 다시 열렸다.
    if (document.documentElement.classList.contains('pq-tabmode')) return undefined;
    // ★ 판단은 **한 틱 뒤**에 한다. 탭 모드에서는 창 주소를 UrlMirror 효과가 바꾸는데, 그 효과는 이 패널의
    //   효과보다 **나중에** 돈다 — 지금 창 주소를 읽으면 한 박자 늦은(열기 전) 주소다. 그 주소로 칸을 쌓으면
    //   닫은 뒤에도 주소창에 `?task=` 가 남았다(데스크탑·태블릿 실측). 닫을 때도 같은 이유로 한 틱 미룬다.
    let cancelled = false;
    let pushed = false;
    let here = '';
    const entry: Entry = { token: ++seq, close: () => closeRef.current() };
    let tries = 0;
    let timer = 0;
    const tryPush = () => {
      if (cancelled) return;
      // 앞 패널을 닫는 back() 이 진행 중이면 기다린다(상한 약 1.5초 — 도착 못 해도 결국 쌓는다)
      if ((backPending > 0 || closing.size > 0) && tries < 50) { tries += 1; timer = window.setTimeout(tryPush, 30); return; }
      // 주소 이동(새 칸)과 함께 열렸다 → 주소가 이미 뒤로를 맡는다.
      //   ★ 단, 여는 신호를 주소에서 **걷어 낸** 경우는 아니다(2026-11-06, Irene «모바일에서 우측 하단 채팅아이콘으로
      //   업무추가 들어가면 … 뒤로가기 취소 다 작동 안하고 계속 또 열려»). 우하단 [+업무]·[+일정]·[+메일] 은
      //   `?create=1` 로 한 칸 쌓고, 받는 화면이 열자마자 그 신호를 replace 로 지운다(새로고침·뒤로로 또 열리지 않게).
      //   그러면 주소에는 창의 흔적이 없어 뒤로 가도 주소가 안 바뀌고(같은 화면에서 열었을 때) 창이 그대로 남았다.
      //   주소가 더는 창을 들고 있지 않으므로 이 훅이 칸을 쌓는다 — 아래 칸 되돌리기(신호 복원)도 하지 않는다.
      const lr0 = lastReplace;
      const here0 = window.location.href;
      const consumed = !!lr0 && lr0.at >= lastNavAt && Date.now() - lr0.at < NAV_WINDOW_MS
        && lr0.to === here0 && onlyRemovedParams(lr0.from, lr0.to);
      if (!consumed && Date.now() - lastNavAt < NAV_WINDOW_MS) return;
      const base = (window.history.state && typeof window.history.state === 'object') ? window.history.state : {};
      here = window.location.href;
      ownPush = true;
      try {
        // 주소를 **덮어써서** 연 패널(Q task `?task=`) — 아래 칸이 이미 «열린 주소» 라서, 그대로 두면
        //   뒤로 가서 그 칸에 닿는 순간 패널이 **다시 열린다.** 아래 칸을 열기 전 주소로 되돌려 둔다.
        //   (라우터는 모른다 — 돌아왔을 때 popstate 가 주는 주소로 다시 그리므로 문제가 없다.)
        //   신호를 걷어 낸 replace 는 거꾸로다 — 되돌리면 아래 칸에 `?create=1` 이 살아나 뒤로 가면 창이 또 열린다.
        const lr = lastReplace;
        const adopt = bootMark !== null && currentMark() === bootMark;   // 새로고침 전 내 칸 — 아래 칸은 그때 이미 맞춰 뒀다
        if (adopt) bootMark = null;
        if (!adopt && !consumed && lr && Date.now() - lr.at < NAV_WINDOW_MS && lr.to === here && lr.from !== here) {
          window.history.replaceState(base, '', lr.from);
        }
        if (adopt) window.history.replaceState({ ...base, [MARK]: entry.token }, '', here);
        else window.history.pushState({ ...base, [MARK]: entry.token }, '', here);
      } finally { ownPush = false; }
      stack.push(entry);
      pushed = true;
    };
    timer = window.setTimeout(tryPush, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (!pushed) return;
      const idx = stack.findIndex((x) => x.token === entry.token);
      if (idx < 0) return; // 뒤로 가기로 이미 닫혔다 — 칸도 이미 빠졌다
      stack.splice(idx, 1);
      closing.add(entry.token);
      // 버튼으로 닫았다 — 쌓아 둔 칸이 아직 현재 위치면 걷는다(창 주소가 맞춰진 뒤, 한 틱 뒤에).
      // (그 사이 다른 페이지로 이동했으면 현재 위치가 다른 칸이다 — 건드리지 않는다.)
      window.setTimeout(() => {
        closing.delete(entry.token);
        if (currentMark() !== entry.token) return;
        // 닫으며 주소가 바뀌었으면(`?task=` 제거) 내려가 닿는 칸에도 그 주소를 씌운다.
        if (window.location.href !== here) pendingFixUrl = window.location.href;
        backPending += 1;
        window.history.back();
      }, 0);
    };
  }, [active]);
}
