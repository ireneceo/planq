// utils/lazyWithRetry.ts — 화면 조각(lazy import) 받기가 **한 번 끊겼다고 바로 죽지 않게** (2026-11-28, 운영 피드백 #474).
//
// 운영 실측(아이패드 PlanQ 앱 · 1180×820 · /docs): 14:09:23 한 초에 진행 중이던 요청 수십 건이 전부 0바이트로 끊겼고
//   (문서 화면 조각 PostsPage 는 49KB 에서 끊김) 곧바로 «Importing a module script failed» → 새로고침 → 6초 뒤 또 실패 →
//   일반 오류 화면. 옛 조각 404 가 아니라 **연결(또는 앱 화면 프로세스)이 잠깐 끊긴 것**이다. 그런데 lazy() 는 재시도가 없어
//   한 번 끊기면 곧 «문제가 발생했습니다» 였다.
//
// 그래서 조각 실패만 골라 잠깐 기다렸다가 두 번 더 받는다(오프라인이면 연결이 돌아올 때까지 최대 15초 기다린다).
//   · 조각 실패가 아닌 오류(화면 코드의 진짜 버그)는 그대로 던진다 — 재시도로 덮지 않는다.
//   · 그래도 실패하면 그대로 던져 ErrorBoundary 의 «새로고침 → 연결 안내 화면» 흐름으로 간다.
//   · ★ 브라우저에 따라(일부 Safari) 실패한 모듈 주소를 기억해 같은 주소로는 다시 받지 않는다 — 그때는 재시도가
//     같은 오류를 빨리 돌려줄 뿐이라 해가 없고, 마지막 길(새로고침)은 ErrorBoundary 가 맡는다.
// 새 lazy 화면은 React 의 lazy 대신 이것(lazyRetry)을 쓴다.
import { lazy, type ComponentType } from 'react';

/** 화면 조각(동적 import)을 못 받은 오류인가 — Chrome·Safari·Firefox·webpack 문구. ErrorBoundary 와 같은 술어. */
export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const e = error as { name?: string; message?: string };
  if (e.name === 'ChunkLoadError') return true;
  return /Failed to fetch dynamically imported module|Loading chunk \d+ failed|Importing a module script failed|error loading dynamically imported module/i
    .test(String(e.message || ''));
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function waitOnline(maxMs: number): Promise<void> {
  if (typeof navigator === 'undefined' || navigator.onLine !== false) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { window.removeEventListener('online', done); clearTimeout(timer); resolve(); };
    const timer = setTimeout(done, maxMs);
    window.addEventListener('online', done);
  });
}

const RETRY_WAITS = [800, 2000];

// 브라우저가 실패한 주소를 알려 주면(Chrome·Firefox 문구에 주소가 붙는다) 그 주소에 표식을 붙여 **새로** 받는다.
//   Chrome 은 한 번 실패한 모듈 주소를 기억해 같은 import 를 다시 불러도 요청을 다시 보내지 않는다(dev 실측: 재시도 요청 0건).
//   Safari 문구(«Importing a module script failed.»)에는 주소가 없다 — 그때는 같은 import 를 다시 부르고, 안 되면 ErrorBoundary 가 새로고침한다.
function failedUrl(error: unknown): string | null {
  const m = /(https?:\/\/[^\s'"]+\.js)/.exec(String((error as { message?: string })?.message || ''));
  if (!m) return null;
  try { return new URL(m[1]).origin === window.location.origin ? m[1] : null; } catch { return null; }
}

export async function importWithRetry<T>(factory: () => Promise<T>): Promise<T> {
  try {
    return await factory();
  } catch (first) {
    if (!isChunkLoadError(first)) throw first;
    let last: unknown = first;
    for (const wait of RETRY_WAITS) {
      await waitOnline(15000);
      await sleep(wait);
      try {
        const url = failedUrl(last);
        if (url) return await import(/* @vite-ignore */ `${url}${url.includes('?') ? '&' : '?'}r=${Date.now()}`) as T;
        return await factory();
      } catch (e) {
        if (!isChunkLoadError(e)) throw e;
        last = e;
      }
    }
    throw last;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyRetry<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>) {
  return lazy(() => importWithRetry(factory));
}
