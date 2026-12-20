/**
 * Cue 에이전트(내 PC) 를 그릴지 — 서버 /me 가 실은 `cue_agent: true` 하나만 본다(4단계 B1).
 * 꺼진 서버·꺼진 워크스페이스·고객·게스트는 키가 없다 → false → Cue 조각을 import 하지도 않는다(요청 0).
 */
import { useAuth } from '../contexts/AuthContext';

export function useCueAgentEnabled(): boolean {
  const { user } = useAuth();
  return !!user && user.cue_agent === true;
}

export function useCueAgentBusinessId(): number | null {
  const { user } = useAuth();
  if (!user || user.cue_agent !== true) return null;
  const b = Number(user.business_id);
  return b > 0 ? b : null;
}
