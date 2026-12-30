// 무료 시작 상담 신청 한 벌 — 고를 수 있는 시간 읽기 + 보내기 (docs/START_CALL_DESIGN.md B③⑤).
//   랜딩 /start-call 과 앱 대시보드 신청 창이 같은 훅을 쓴다. 시간이 안 열리면(mode 'request') 희망 시간 칸으로 받는다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePublicRevalidate } from './usePublicRevalidate';
import { browserTimezone, toDetails, type OnboardingCallValue } from '../components/Common/OnboardingCallFields';

export type CallMode = 'loading' | 'slots' | 'request';
export interface SlotState { mode: CallMode; slots: string[] }
export interface CallResult { mode: 'slot' | 'request'; start_at?: string | null; meet?: boolean; mail?: boolean; meeting_url?: string | null }
type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

// 사람이 여섯 칸을 채우는 데 3초는 넘는다 — 서버가 그보다 빠른 제출을 버리므로(남용 막기) 미리 채워진 화면이면 모자란 만큼 기다린다.
const MIN_FORM_MS = 3200;
export class StartCallSubmitError extends Error {}

export function useStartCall({ enabled = true, fetcher, value, setValue }: {
  enabled?: boolean; fetcher?: Fetcher; value: OnboardingCallValue; setValue: (fn: (v: OnboardingCallValue) => OnboardingCallValue) => void;
}) {
  const [state, setState] = useState<SlotState>({ mode: 'loading', slots: [] });
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const openedAt = useRef(0);
  const trap = useRef('');   // 숨긴 칸 — 사람은 볼 수도 닿을 수도 없다

  // 고른 시각이 새 목록에 없으면 고른 것도 비운다
  const apply = useCallback((d: { mode?: string; slots?: string[] } | null | undefined) => {
    const slots = d?.mode === 'slots' && Array.isArray(d.slots) ? d.slots : [];
    setState({ mode: slots.length ? 'slots' : 'request', slots });
    setValue((v) => (v.start_at && !slots.includes(v.start_at) ? { ...v, start_at: '' } : v));
  }, [setValue]);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/inquiries/start-call/slots');
      const j = await r.json();
      if (!r.ok || !j.success) throw new Error('slots');
      if (!busyRef.current) apply(j.data);
    } catch {
      setState((s) => (s.mode === 'loading' ? { mode: 'request', slots: [] } : s));   // 보던 목록이 있으면 그대로 둔다
    }
  }, [apply]);
  useEffect(() => { if (!enabled) return; openedAt.current = Date.now(); void load(); }, [enabled, load]);
  // 희망 시간으로 받는 중에는 다시 읽지 않는다 — 적던 칸이 눈앞에서 바뀐다
  usePublicRevalidate(load, { enabled: enabled && state.mode === 'slots' && !busy });

  /** 성공하면 결과, 실패하면 StartCallSubmitError(서버 코드). 시간이 찼으면 새 목록으로, 자동 확정이 막혔으면 희망 시간 칸으로 바꿔 둔다. */
  const submit = useCallback(async (body: Record<string, unknown>): Promise<CallResult> => {
    if (busyRef.current) throw new StartCallSubmitError('busy');
    busyRef.current = true; setBusy(true);
    try {
      const wait = MIN_FORM_MS - (Date.now() - openedAt.current);
      if (wait > 0) await new Promise((r) => { window.setTimeout(r, wait); });
      const r = await (fetcher || fetch)('/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...body, kind: 'onboarding_call', details: toDetails(value, state.mode), timezone: browserTimezone(),
          form_ms: Date.now() - openedAt.current, pq_note2: trap.current,
        }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) {
        if (j?.data?.mode) apply(j.data);
        throw new StartCallSubmitError(j?.message || `HTTP ${r.status}`);
      }
      return { mode: 'request', ...j.data } as CallResult;
    } finally { busyRef.current = false; setBusy(false); }
  }, [fetcher, value, state.mode, apply]);

  return { state, busy, submit, trap };
}
