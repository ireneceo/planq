// 본인 확인 한 번 더 — 서버가 403 step_up_required 를 주면 확인창을 띄우고, 확인되면 원래 요청을 다시 보내게 한다.
//   판정은 서버(services/stepUp) 한 곳이고 화면은 «묻고 다시 보낸다» 만 한다. 부르는 곳은 AuthContext.apiFetch 한 곳.
//   창은 App 루트의 components/Common/StepUpDialog 하나 — 여러 요청이 동시에 막혀도 한 번만 묻는다.
export interface StepUpAsk { why: string; method: 'password' | 'email_code'; email: string }
export type StepUpStage = 'refreshed' | 'confirmed';

let host: ((ask: StepUpAsk) => Promise<boolean>) | null = null;
let asking: Promise<boolean> | null = null;

export function registerStepUpHost(fn: (ask: StepUpAsk) => Promise<boolean>): () => void {
  host = fn;
  return () => { if (host === fn) host = null; };
}

/** 이 응답 뒤에 다시 보내도 되는 단계. null = 응답을 그대로 쓴다. 'cancelled' = 사용자가 창을 닫았다. */
export async function resolveStepUp(
  res: Response, stage: StepUpStage | undefined, refresh: () => Promise<{ ok: boolean }>,
): Promise<StepUpStage | 'cancelled' | null> {
  if (res.status !== 403 || stage === 'confirmed') return null;
  const j = await res.clone().json().catch(() => null);
  if (j?.code !== 'step_up_required') return null;
  // 접속 토큰에 기기가 없다(기능이 켜지기 전 토큰) — 새로고침하면 붙는다. 한 번만.
  if (j.step_up?.reason === 'no_device') return !stage && (await refresh()).ok ? 'refreshed' : null;
  if (!host) return null;
  if (!asking) asking = host({ why: j.step_up?.why || '', method: j.step_up?.method === 'email_code' ? 'email_code' : 'password', email: j.step_up?.email || '' }).finally(() => { asking = null; });
  return (await asking) ? 'confirmed' : 'cancelled';
}

/** 창을 닫았을 때 부른 화면이 받는 응답 — «비밀번호가 틀렸다» 로 읽히지 않게 이름을 따로 준다. */
export const stepUpCancelled = (message: string): Response => new Response(
  JSON.stringify({ success: false, code: 'step_up_cancelled', message }), { status: 403, headers: { 'Content-Type': 'application/json' } });
