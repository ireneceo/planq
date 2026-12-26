// Google Drive «새 창에서 고르기» — 폰·태블릿·앱·사파리용 (2026-12-23)
//
// Irene: *"구글드라이브 첨부 누르면 모바일에서 … Google 계정에 액세스 할 수 없습니다 … 로그인하거나 쿠키 액세스를 허용하세요."*
//   화면 안 Picker(utils/googlePicker)는 구글 화면을 iframe 으로 끼운다. 제3자 쿠키를 막는 곳에서는 구글이 로그인을 못 읽어
//   그 문구만 뜬다. 그래서 구글 화면을 **창 하나로** 연다(서버 services/drivePick).
//
// ★ 완료는 **서버에 되묻는다** — 앱·홈 화면 앱은 새 창과 저장소를 나누지 않고, 구글을 거치면 창 참조도 끊긴다
//   (`closed` 가 거짓으로 true 가 된다). 그래서 창이 닫혔는지로 판단하지 않는다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../contexts/AuthContext';
import { detectClientKind, isNativeApp, usesSystemBrowserAuth } from '../services/native';
import { startAuthPopup } from '../services/oauth';
import { isIOSDevice, isTouchPrimary } from '../utils/device';
import { detectInAppBrowser } from '../utils/inAppBrowser';

/** 화면 안 Picker 를 써도 되는 곳인가 — **허용 목록**: 마우스 쓰는 컴퓨터의 크롬 계열 브라우저 탭뿐. 나머지는 새 창. */
export function canUseEmbeddedPicker(): boolean {
  if (detectClientKind() !== 'web' || isIOSDevice() || isTouchPrimary()) return false;
  const ua = navigator.userAgent;
  return /Chrome\/|Chromium\//.test(ua) && !/Mobile|Android/i.test(ua);
}

export interface DrivePickResult { pickId: string; files: string[]; otherAccount: boolean; accountEmail: string | null }
export type DrivePickPhase = 'idle' | 'waiting' | 'code';
type View = { status: string; reason: string | null; files: string[]; account_email: string | null; other_account: boolean };

const POLL_MS = 2000;
const CODE_GRACE_MS = 4000;             // 앱은 planq:// 로 곧 돌아온다 — 그동안 숫자를 묻지 않는다
const DISMISS_GRACE_MS = 3000;          // 로그인 창이 닫힌 뒤 — planq:// 확인(claim)이 먼저 끝날 틈
const SLOW_AFTER_MS = 10 * 60 * 1000;   // 오래 걸리는 고르기 — 뜸하게 묻는다. 화면으로 돌아오면 바로 묻는다
const SLOW_EVERY = 5;

export function useDrivePickWindow() {
  const [phase, setPhase] = useState<DrivePickPhase>('idle');
  const run = useRef<{ id: string; finish: (v: View | null, err?: string) => void; check: () => void } | null>(null);

  const claim = useCallback(async (body: { claim?: string; code?: string }): Promise<string | null> => {
    const cur = run.current;
    if (!cur) return 'pick_expired';
    const r = await apiFetch(`/api/drive/pick/${cur.id}/claim`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { cur.finish(j.data as View); return null; }
    const reason = String(j?.message || '');
    if (r.status === 404) cur.finish(null, 'pick_expired');
    return reason || 'pick_failed';
  }, []);

  // 앱 복귀(planq://…kind=drivepick) — services/nativeReturn 이 쏜다.
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail as { pick?: string; claim?: string } | undefined;
      if (!run.current || d?.pick !== run.current.id) return;
      if (d.claim) void claim({ claim: d.claim }); else run.current.check();
    };
    window.addEventListener('planq:drivepick', on);
    return () => window.removeEventListener('planq:drivepick', on);
  }, [claim]);

  const cancel = useCallback(() => {
    const cur = run.current;
    if (!cur) return;
    void apiFetch(`/api/drive/pick/${cur.id}`, { method: 'DELETE' });
    cur.finish(null);
  }, []);
  useEffect(() => () => { run.current?.finish(null); }, []);

  /** 고른 파일. 취소면 null. 실패는 이유 코드로 던진다. **누른 순간 바로** 불러야 한다(창 차단). */
  const pick = useCallback(async (businessId: number, scope: 'workspace' | 'personal'): Promise<DrivePickResult | null> => {
    const app = usesSystemBrowserAuth();
    // 카톡·네이버 안 — 구글이 로그인을 거절한다. ★ 우리 앱부터 가른다: 안드로이드 PlanQ 앱의 UA 에도 «; wv)» 가 있어
    //   이 판정에 걸린다(GoogleAuthButton 과 같은 순서). 앱은 시스템 브라우저로 여니 해당 없다.
    if (!app && detectInAppBrowser()) throw new Error('pick_in_app_browser');
    run.current?.finish(null);
    // 응답을 기다린 뒤 열면 사파리가 막는다 — 빈 창을 먼저 연다.
    const win = app ? null : window.open('', '_blank', isTouchPrimary() ? '' : 'width=720,height=760');
    if (!app && !win) throw new Error('pick_popup_blocked');
    let id = '';
    try {
      const r = await apiFetch('/api/drive/pick/start', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ business_id: businessId, scope, app }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(String(j?.message || 'pick_failed'));
      if (!j?.data?.connected) throw new Error(/_reconnect$/.test(String(j?.data?.reason)) ? 'drive_reconnect' : 'drive_not_connected');
      id = String(j.data.pick_id);
      if (win) win.location.href = String(j.data.url);
      // iOS 로그인 창은 닫힐 때까지 안 돌아온다 — 기다리지 않고 바로 되묻기를 시작한다.
      else void startAuthPopup(String(j.data.url)).catch(() => run.current?.finish(null, 'pick_failed'));
    } catch (e) { win?.close(); throw e; }

    setPhase('waiting');
    return new Promise<DrivePickResult | null>((resolve, reject) => {
      const startedAt = Date.now();
      let codeSince = 0;
      let timer = 0;
      let done = false;
      let asking = false;
      let last = '';
      let dismissTimer = 0;
      const finish = (v: View | null, err?: string) => {
        if (done) return;
        done = true;
        window.clearInterval(timer);
        window.clearTimeout(dismissTimer);
        document.removeEventListener('visibilitychange', onVisible);
        window.removeEventListener('planq:oauth-dismissed', onDismissed);
        run.current = null;
        setPhase('idle');
        if (err) reject(new Error(err));
        else resolve(v ? { pickId: id, files: v.files, otherAccount: v.other_account, accountEmail: v.account_email } : null);
      };
      const check = async () => {
        if (done || asking) return;
        // 시간은 서버가 정한다(services/drivePick) — 만료면 404. 여기서 따로 끊으면 이미 고른 것도 버린다.
        asking = true;
        try {
          const r = await apiFetch(`/api/drive/pick/${id}`);
          if (r.status === 404) { finish(null, 'pick_expired'); return; }
          if (!r.ok) return;                       // 잠깐의 끊김 — 다음 번에 다시
          const v = (await r.json())?.data as View;
          last = v.status;
          if (v.status === 'picked') finish(v);
          else if (v.status === 'canceled') finish(null);
          else if (v.status === 'failed') finish(null, v.reason === 'nothing_picked' ? 'pick_nothing' : 'pick_failed');
          else if (v.status === 'pending_claim') {
            codeSince = codeSince || Date.now();
            if (!app || Date.now() - codeSince >= CODE_GRACE_MS) setPhase('code');
          }
        } catch { /* 네트워크 — 다음 번에 다시 */ } finally { asking = false; }
      };
      const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
      // 폰 앱에서 구글 창을 그냥 닫음 — 구글도 서버도 모른다. 잠깐 뒤에도 «고르는 중» 이면 취소로 끝낸다.
      //   데스크탑 앱은 창 전환만으로 이 신호가 와서(DesktopBridge) 아직 고르는 중일 수 있다 — 되묻기만 한다.
      const onDismissed = () => {
        void check();
        if (!isNativeApp()) return;
        window.clearTimeout(dismissTimer);
        dismissTimer = window.setTimeout(() => {
          void check().then(() => {
            if (done || last !== 'waiting') return;
            void apiFetch(`/api/drive/pick/${id}`, { method: 'DELETE' });
            finish(null);
          });
        }, DISMISS_GRACE_MS);
      };
      window.addEventListener('planq:oauth-dismissed', onDismissed);
      document.addEventListener('visibilitychange', onVisible);
      let tick = 0;
      timer = window.setInterval(() => {
        tick += 1;
        if (document.visibilityState !== 'visible') return;
        if (Date.now() - startedAt > SLOW_AFTER_MS && tick % SLOW_EVERY !== 0) return;
        void check();
      }, POLL_MS);
      run.current = { id, finish, check: () => { void check(); } };
    });
  }, []);

  return { phase, pick, cancel, submitCode: (code: string) => claim({ code }) };
}
