// 메일 답장 초안 링크(/mail?thread=…&reply=1)의 첫 화면 — 초안이 뜬 뒤에 나머지 조회를 보낸다 (2026-12-31).
//
// 이 링크로 처음 열면 조회 60여 건이 한꺼번에 나가고, 정작 봐야 할 메일 상세·초안이 그 뒤에 줄을 섰다
//   (실측: 상세 혼자 0.15초 / 섞이면 0.8~4초). 그래서 첫 조회부터 초안이 뜰 때까지 다른 **조회(GET)** 만 잠깐 세워 둔다.
//   ★ 버리지 않는다 — 초안이 뜨거나, 상세·초안이 실패하거나, 다른 화면으로 옮기거나, HOLD_MAX_MS 가 지나면 모두 그대로 나간다.
//   ★ 쓰기·로그인 요청은 세우지 않는다. 페이지를 처음 연 한 번만 돈다(그 뒤엔 늘 열려 있다).
const HOLD_MAX_MS = 4000;
const FIRST = /\/api\/(auth\/|businesses\/\d+\/(email-threads\/\d+(\?|$)|email-drafts\?thread_id=))/;

const threadOf = (): string | null => (
  typeof window !== 'undefined' && window.location.pathname === '/mail' ? new URLSearchParams(window.location.search).get('thread') : null
);
const linkThread = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('reply') === '1' ? threadOf() : null;

let release: (() => void) | null = null;
let held: Promise<void> | null = null;
let isOpen = !linkThread;

/** 초안이 떴거나 더 기다릴 까닭이 없다 — 세워 둔 조회를 모두 보낸다. */
export function openFirstScreen(): void {
  if (isOpen) return;
  isOpen = true;
  release?.();
}

/** 지금 세워 둘 조회면 풀릴 때를, 아니면 null 을 준다. */
export function holdForFirstScreen(url: string, method?: string): Promise<void> | null {
  if (isOpen) return null;
  if ((method || 'GET').toUpperCase() !== 'GET' || FIRST.test(url)) return null;
  if (threadOf() !== linkThread) { openFirstScreen(); return null; }
  if (!held) {
    held = new Promise<void>((resolve) => { release = resolve; });
    window.setTimeout(openFirstScreen, HOLD_MAX_MS);
  }
  return held;
}
