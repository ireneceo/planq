// WorkspaceSyncGuard — 같은 기기의 다른 창에서 바꾼 워크스페이스를 **이 창에도** 반영한다
//   docs/WORKSPACE_SCOPE_DESIGN.md C4 (2026-09-11)
//
// Irene: "팝아웃에서 업무리스트가 워크스페이스 바꾸니까 다 없어졌는데 다시 바꿔도 돌아가지 않아.
//         워크스페이스 바뀌는게 팝아웃에도 연결되어서 저장되어야지. 모든 페이지가 하나의 워크스페이스로만 연결되어야지."
//
// ★ 2026-12-24 — 다른 **기기** 의 전환은 따라가지 않는다(docs/WORKSPACE_PER_DEVICE_DESIGN.md). 소켓 'workspace:switched' 는 없앴다.
// 창은 부팅 때 워크스페이스 사본을 들고 있다. 사본이 이 기기의 값과 달라지는 계기는 셋이고, 셋 다 여기서 받는다:
//   ① 같은 브라우저의 다른 창이 전환 → BroadcastChannel('planq:workspace')
//   ② 채널을 놓쳤다                 → 기기 값(localStorage) storage 이벤트 · 창으로 돌아올 때 대조
//   ③ 이벤트를 놓쳤다가 사본이 조용히 갱신됨(refresh 응답 · refreshUser · 소켓 재연결 뒤 /me) → user.business_id 변화
// 받으면 **안전할 때 재부팅**, 입력·녹음·핀 중이면 줄만 띄우고 사람이 누른다(utils/reloadSafety — 새 빌드 반영과 같은 술어).
// 멱등 판정(user_id·business_id·switching)은 services/workspaceSync.ts 머리말 참조.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SyncBar as Bar, SyncApplyBtn as ApplyBtn } from './syncBarShell';
import { useTranslation } from 'react-i18next';
import { useAuth, isImpersonatingNow } from '../../contexts/AuthContext';
import { onSocket, getSocket } from '../../services/socket';
import { isReloadSafe } from '../../utils/reloadSafety';
import { flushPendingSaves } from '../../services/pendingSaves';
import { isPopoutWindow, getPinnedWorkspace, readDeviceWorkspace, deviceWorkspaceKey } from '../../utils/popout';
import { clearPageCache } from '../../lib/pageCache';
import {
  WORKSPACE_CHANNEL, isSwitching, canRebootNow, rebootForWorkspace,
  type WorkspaceSwitchMsg,
} from '../../services/workspaceSync';

const WorkspaceSyncGuard: React.FC = () => {
  const { t } = useTranslation('common');
  const { user, refreshUser } = useAuth();
  const [pending, setPending] = useState<number | null>(null);

  // 최신 값은 ref 로 읽는다 — 리스너는 한 번만 붙이고, 판정은 늘 지금 값으로 한다.
  const userIdRef = useRef<number | null>(null);
  const bizRef = useRef<number | null>(null);
  const refreshRef = useRef(refreshUser);
  userIdRef.current = user?.id != null ? Number(user.id) : null;
  bizRef.current = user?.business_id != null ? Number(user.business_id) : null;
  refreshRef.current = refreshUser;
  const wsIdsRef = useRef<number[]>([]);
  wsIdsRef.current = (user?.workspaces || []).map((w) => Number(w.business_id));
  // «이 창의 범위가 지금도 맞나» 를 /me 로 다시 묻는다 — 10초에 한 번. 달라졌으면 ③ 이 받는다.
  const lastAskRef = useRef(0);
  const askMe = useCallback(() => {
    if (Date.now() - lastAskRef.current < 10000) return;
    lastAskRef.current = Date.now();
    void refreshRef.current().catch(() => null);
  }, []);

  const apply = useCallback((targetBizId: number, byUser = false) => {
    if (!byUser) {
      if (isSwitching()) return;                         // 이 창이 누른 전환 — 스스로 리로드 중
      if (!isReloadSafe() || !canRebootNow(targetBizId)) { setPending(targetBizId); return; }
    }
    // ★ 사용자가 "전환" 을 누른 경우(보류 중이던 창)엔 대기 중인 자동저장이 있을 수 있다 — 버리기 전에 먼저 보낸다.
    //   자동 경로는 위 isReloadSafe 가 대기 중(data-form-dirty)이면 이미 보류시킨다. 상한 3초, 넘기면 진행.
    void flushPendingSaves().finally(() => {
      clearPageCache();
      rebootForWorkspace(isPopoutWindow(), targetBizId);
    });
  }, []);

  // ①② 전파 수신
  useEffect(() => {
    if (!user?.id) return undefined;
    const handle = (m: Partial<WorkspaceSwitchMsg> | null | undefined) => {
      if (!m) return;
      // 고정 창(메일 팝아웃)은 다른 창의 전환을 따르지 않는다 — 창 안 띠에서만 바꾼다(utils/popout 고정 워크스페이스).
      if (getPinnedWorkspace()) return;
      const uid = Number(m.user_id);
      const bid = Number(m.business_id);
      if (!uid || !bid) return;
      if (uid !== userIdRef.current) return;             // 사칭 창·다른 계정 창
      // 이미 이 워크스페이스(자기 수신 포함) — 다른 창이 다시 돌아왔으면(A→B→A) 띄워 둔 줄도 내린다.
      //   안 내리면 이 창은 이미 A 인데 줄은 B 로 남고, «전환» 을 누르면 오히려 B 로 간다(2026-11-06 Irene 신고).
      if (bid === bizRef.current) { setPending(null); return; }
      // 이 창이 모르는 워크스페이스(방금 합류·생성, 또는 못 들어가는 값) — 바로 다시 띄우지 않고 서버에 묻는다(재부팅 루프 차단)
      if (!wsIdsRef.current.includes(bid)) { askMe(); return; }
      apply(bid);
    };
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(WORKSPACE_CHANNEL);
      ch.onmessage = (ev: MessageEvent) => handle(ev.data as WorkspaceSwitchMsg);
    } catch { /* 미지원 — 아래 storage 경로만 */ }
    // 사칭 창은 기기 값을 읽지 않는다(관리자 본인의 기기 값이다)
    const fromDevice = (ws: number | null) => {
      if (!ws || isImpersonatingNow()) return;
      handle({ user_id: userIdRef.current || 0, business_id: ws });
    };
    const onStorage = (e: StorageEvent) => {
      if (!userIdRef.current || e.key !== deviceWorkspaceKey(userIdRef.current) || !e.newValue) return;
      fromDevice(Number(e.newValue));
    };
    const onVis = () => { if (document.visibilityState === 'visible') fromDevice(readDeviceWorkspace(userIdRef.current)); };
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      try { if (ch) { ch.onmessage = null; ch.close(); } } catch { /* noop */ }
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [user?.id, apply, askMe]);

  // ⑤ 내 메뉴 권한이 바뀌었다(관리자가 숨김/읽기 전환 · 역할 변경) — /me 를 다시 읽어 사이드바·검색·본문 게이트가
  //   새로고침 없이 따라간다(0-E E-2). 서버는 신호만 보낸다({business_id}). 받는 곳은 App 루트 여기 한 곳.
  const refreshUserRef = useRef(refreshUser);
  refreshUserRef.current = refreshUser;
  useEffect(() => {
    if (!user?.id) return undefined;
    const off = onSocket<{ business_id?: number }>('permissions:updated', (d) => {
      if (Number(d?.business_id) === Number(bizRef.current)) void refreshUserRef.current();
    });
    // 관리자가 내 «출퇴근 기록» 을 켜고 껐다(services/attendanceTracking) — /me 의 attendance_tracked 로 위젯·묻기 창이 따라간다.
    const offT = onSocket<{ business_id?: number }>('attendance:tracking', (d) => {
      if (Number(d?.business_id) === Number(bizRef.current)) void refreshUserRef.current();
    });
    return () => { off(); offT(); };
  }, [user?.id]);

  // ④ 서버가 이 창의 범위를 받아 주지 않았다(409 workspace_stale). apiFetch/apiUpload 가 응답을 보고 쏜다.
  //   보통 창은 정본을 따라가지 않는다(정본은 다른 기기가 바꿨을 수 있다) — 내보내졌는지 /me 로 다시 확인하고 ③ 이 받는다.
  //   사칭 창만 종전대로 대상 사용자의 정본을 따라간다(기기 값이 없다).
  useEffect(() => {
    if (!user?.id) return undefined;
    const onStale = (ev: Event) => {
      const bid = Number((ev as CustomEvent<{ business_id?: number }>).detail?.business_id);
      if (!bid) return;
      // 고정 창은 정본과 다른 것이 정상이다 — 409 로 정본에 끌려가지 않는다(범위 없는 라우트를 부르면 그 요청만 실패).
      if (getPinnedWorkspace()) return;
      if (!isImpersonatingNow()) { askMe(); return; }
      if (bid === bizRef.current) { setPending(null); return; }
      apply(bid);
    };
    window.addEventListener('planq:workspace-stale', onStale);
    return () => window.removeEventListener('planq:workspace-stale', onStale);
  }, [user?.id, apply, askMe]);

  // ⑥ 지금 보는 워크스페이스가 지워졌다(대표가 삭제) — 소켓 'workspace:deleted' 또는 API 404 workspace_deleted.
  //   서버가 정본(active_business_id)을 이미 비웠다 → 다시 부팅하면 /me 가 남은 워크스페이스(없으면 «워크스페이스 없음»)로 착지한다.
  //   하던 입력은 보류하지 않는다 — 그 워크스페이스는 이미 닫혀 저장할 곳이 없다(WORKSPACE_DELETION ④).
  const deletedRef = useRef(false);
  useEffect(() => {
    if (!user?.id) return undefined;
    const onDeleted = (bidRaw: unknown) => {
      const bid = Number(bidRaw);
      if (!bid || bid !== bizRef.current || deletedRef.current) return;
      deletedRef.current = true;
      clearPageCache();
      if (isPopoutWindow()) window.location.reload();
      else window.location.href = '/talk';
    };
    const off = onSocket<{ business_id?: number }>('workspace:deleted', (d) => onDeleted(d?.business_id));
    const onEv = (ev: Event) => onDeleted((ev as CustomEvent<{ business_id?: number }>).detail?.business_id);
    window.addEventListener('planq:workspace-deleted', onEv);
    return () => { off(); window.removeEventListener('planq:workspace-deleted', onEv); };
  }, [user?.id]);

  // ⑦ 지금 보는 워크스페이스에서 내보내졌다(소켓 workspace:left) — 모든 창이 /me 로 다시 확인한다(③ 이 받는다).
  useEffect(() => {
    if (!user?.id) return undefined;
    return onSocket<{ business_id?: number }>('workspace:left', (d) => {
      if (Number(d?.business_id) === Number(bizRef.current)) void refreshRef.current().catch(() => null);
    });
  }, [user?.id]);

  // ⑦-b 고정 창 — 창으로 돌아올 때도 다시 확인한다.
  //   못 보게 됐으면 AuthContext.fetchMe 가 고정을 풀고 정본으로 받는다 → ③ 이 이 창을 정본으로 다시 부팅한다.
  useEffect(() => {
    if (!user?.id || !getPinnedWorkspace()) return undefined;
    let last = 0;
    const recheck = () => {
      // 창을 오갈 때마다 묻지 않게 30초에 한 번(내보내짐 신호는 위 ⑦ 이 바로)
      if (Date.now() - last < 30000) return;
      last = Date.now();
      void refreshRef.current().catch(() => null);
    };
    const onVis = () => { if (document.visibilityState === 'visible') recheck(); };
    const onFocus = () => recheck();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    return () => { window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onVis); };
  }, [user?.id]);

  // ③ 사본이 조용히 바뀐 경우 — 첫 값은 기준선으로만 기억한다(부팅), 계정이 바뀌면 기준선을 새로 잡는다
  const seenRef = useRef<{ uid: number | null; biz: number | null }>({ uid: null, biz: null });
  useEffect(() => {
    const uid = user?.id != null ? Number(user.id) : null;
    const biz = user?.business_id != null ? Number(user.business_id) : null;
    const seen = seenRef.current;
    if (uid !== seen.uid) { seenRef.current = { uid, biz }; return; }
    if (biz == null || seen.biz == null) { seenRef.current = { uid, biz }; return; }
    if (biz === seen.biz) return;
    seenRef.current = { uid, biz };
    apply(biz);
  }, [user?.id, user?.business_id, apply]);

  // 소켓이 끊겼다 다시 붙으면 그 사이 전환을 놓쳤을 수 있다 → /me 로 사본을 맞춘다(③ 이 받는다)
  useEffect(() => {
    if (!user?.id) return undefined;
    let connected = !!getSocket()?.connected;
    const off = onSocket('connect', () => {
      if (connected) { void refreshRef.current().catch(() => null); }
      connected = true;
    });
    const offDis = onSocket('disconnect', () => { /* 다음 connect 가 재연결이다 */ connected = true; });
    return () => { off(); offDis(); };
  }, [user?.id]);

  if (!pending) return null;
  // 어느 워크스페이스로 바뀌었는지 — 서버·채널은 id 만 보내고, 이름은 이 창이 들고 있는 목록에서 찾는다(목록에 없으면 옛 문구)
  const name = user?.workspaces?.find((w) => Number(w.business_id) === pending)?.brand_name;
  return (
    <Bar role="status" aria-live="polite" data-testid="workspace-sync-bar">
      <span>{name
        ? t('workspaceSync.bannerNamed', { name, defaultValue: '다른 창에서 «{{name}}» 워크스페이스로 바뀌었어요' }) as string
        : t('workspaceSync.banner', '다른 창에서 워크스페이스가 바뀌었어요') as string}</span>
      <ApplyBtn type="button" data-testid="workspace-sync-apply" onClick={() => apply(pending, true)}>
        {name
          ? t('workspaceSync.applyNamed', { name, defaultValue: '«{{name}}» 로 전환' }) as string
          : t('workspaceSync.apply', '지금 전환') as string}
      </ApplyBtn>
    </Bar>
  );
};

export default WorkspaceSyncGuard;
