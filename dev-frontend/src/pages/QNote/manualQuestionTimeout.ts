// 직접 질문 처리의 시간 제한 — 넘으면 요청을 끊고 «시간 초과» 로 던진다(2026-12-08 «그냥 안되기만 하니까 괴로워»).
// 서버 LLM 은 호출당 30초 + 재시도 1회라, 제한이 없으면 수 분간 아무 반응이 없었다.
export const MANUAL_TRANSLATE_TIMEOUT_MS = 15_000;
export const MANUAL_FIND_TIMEOUT_MS = 45_000;

class ManualTimeoutError extends Error {
  constructor() { super('manual_question_timeout'); this.name = 'ManualTimeoutError'; }
}

export function isTimeoutError(err: unknown): boolean {
  return err instanceof ManualTimeoutError;
}

export async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => { timedOut = true; ctrl.abort(); }, ms);
  try {
    return await run(ctrl.signal);
  } catch (e) {
    if (timedOut) throw new ManualTimeoutError();
    throw e;
  } finally {
    window.clearTimeout(timer);
  }
}
