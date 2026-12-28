// «이 계정이 어떤 앱을 쓰나»(GET /api/app-nudge) — 창 하나에 한 번만 받아 여러 띠·카드가 나눠 쓴다 (2026-12-28).
//   설치 카드·폰 설치 배너·알림 켜기 띠·«앱으로 보기» 띠가 저마다 부르면 화면 하나에 같은 요청이 넷이다.
import { useEffect, useState } from 'react';
import { apiFetch, useAuth } from '../contexts/AuthContext';
import { phoneBrowserOs } from '../utils/mobileHandoff';

export interface AppNudgeState {
  installed: { desktop: boolean; desktop_mac?: boolean; phone: boolean; phone_ios?: boolean; phone_android?: boolean };
  can_show: { desktop: boolean; phone: boolean; remove?: boolean; cleanup?: boolean };
}

const TTL = 60_000;
let cached: { uid: number; at: number; p: Promise<AppNudgeState | null> } | null = null;

/** 실패하면 null — 다음 호출에서 다시 받는다. */
export function fetchAppNudge(uid: number): Promise<AppNudgeState | null> {
  if (cached && cached.uid === uid && Date.now() - cached.at < TTL) return cached.p;
  const p: Promise<AppNudgeState | null> = apiFetch('/api/app-nudge')
    .then((r) => r.json())
    .then((j) => (j?.success ? (j.data as AppNudgeState) : null))
    .catch(() => null)
    .then((v) => { if (!v && cached?.p === p) cached = null; return v; });
  cached = { uid, at: Date.now(), p };
  return p;
}

/**
 * 폰·태블릿 **브라우저** 로 왔고, 이 계정이 그 OS 의 PlanQ 앱을 쓰나.
 *   null = 확인 중(다른 띠는 기다린다) · false = 아니다(데스크탑·앱 안·PWA·로그인 전 포함 — 요청도 안 한다)
 */
export function usePhoneAppHere(): boolean | null {
  const { user } = useAuth();
  const uid = Number(user?.id) || 0;
  const os = phoneBrowserOs();
  const [got, setGot] = useState<{ uid: number; v: boolean } | null>(null);
  useEffect(() => {
    if (!uid || !os) return undefined;
    let alive = true;
    void fetchAppNudge(uid).then((s) => {
      if (alive) setGot({ uid, v: !!(os === 'ios' ? s?.installed.phone_ios : s?.installed.phone_android) });
    });
    return () => { alive = false; };
  }, [uid, os]);
  if (!uid || !os) return false;
  return got && got.uid === uid ? got.v : null;
}
