// 메일 화면의 catch — 브라우저 원문(«Failed to fetch»·«Load failed»·«Unexpected token '<'»)을 그대로 띄우지 않는다 (2026-12-29).
//   우리가 만든 문장(throw new Error(번역문))은 그대로 보인다. 연결이 끊긴 것만 사람 말로 바꾼다.
//   ★ 보내기는 문구가 다르다 — 서버에 닿은 뒤 답만 끊겼을 수 있어 «다시 시도» 라고 하면 같은 메일이 두 번 나간다.
import type { TFunction } from 'i18next';

export function mailCatchText(e: unknown, t: TFunction, kind: 'load' | 'send' = 'load'): string {
  const msg = String((e as Error | null)?.message || '');
  const raw = !msg || e instanceof TypeError || e instanceof SyntaxError
    || /failed to fetch|load failed|networkerror|network request failed|upload timed out/i.test(msg);
  if (!raw) return msg;
  return t(kind === 'send' ? 'errors.networkSend' : 'errors.network') as string;
}
