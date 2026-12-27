// DesktopUpdateBand — 데스크탑 앱 «새 버전» 띠 (2026-12-27).
//   왜: 앱은 새 버전을 조용히 받아 두고 «완전히 종료» 할 때 깐다. X 는 숨기기뿐이라 며칠씩 옛 버전으로 남는다
//     (Irene 맥 1.2.0 — 12-21 에 1.2.2 를 다 받아 두고 6일). 알림은 메뉴 막대 아이콘 메뉴 안에만 있었다.
//   ① 새 껍데기(getUpdateStatus 있음): 다 받았을 때만 띠 + [다시 시작].
//   ② 옛 껍데기: 공개 목록의 버전과 견주어 «껐다 켜기» 안내 + [새로 받기]. 껍데기는 켤 때와 6시간마다 확인하므로
//      게시 7시간 뒤 · 앱이 켜진 지 10분 뒤에만 말한다(아직 안 받았는데 끄라고 하지 않게).
//   저절로 다시 시작하지 않는다 — 쓰던 글·녹음이 있을 수 있다(누르면 껍데기 guardUnload 가 묻는다).
//   메인 창만 · Microsoft Store 설치본은 Store 가 맡아 제외 · 알림 허락 띠와 같은 자리라 그 띠가 있으면 비킨다.
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { useAuth } from '../../contexts/AuthContext';
import { desktopBridge, type DesktopUpdateStatus } from '../../services/native';
import { isPopoutWindow } from '../../utils/popout';
import { isNewerVersion, parseLatestYml } from '../../utils/desktopUpdate';
import { BandWrap, BandBody, BandTitle, BandSub, BandPrimary, BandGhost } from './cornerBandShell';

const OLD_SHELL_WAIT_MS = 10 * 60 * 1000;
const RELEASE_SETTLE_MS = 7 * 60 * 60 * 1000;
const RECHECK_MS = 6 * 60 * 60 * 1000;
const DISMISS_KEY = 'planq_desktop_update_dismissed';
const DISMISS_MS = 24 * 60 * 60 * 1000;

const dismissedNow = (version: string) => {
  try {
    const [v, at] = (localStorage.getItem(DISMISS_KEY) || '').split('|');   // storage-ok: 앱 버전은 이 컴퓨터 단위 — 계정과 무관
    return v === version && Date.now() - Number(at) < DISMISS_MS;
  } catch { return false; }
};

const DesktopUpdateBand: React.FC = () => {
  const { t, i18n } = useTranslation('common');
  const { user } = useAuth();
  const [status, setStatus] = useState<DesktopUpdateStatus | null>(null);
  const [, setDismissTick] = useState(0);
  const [failed, setFailed] = useState(false);

  const bridge = desktopBridge();
  const enabled = !!bridge && !isPopoutWindow() && !bridge.capabilities?.autoLaunchViaOs;
  const canRestart = !!bridge?.getUpdateStatus && !!bridge.installUpdate;

  useEffect(() => {
    if (!enabled || !bridge) return;
    let alive = true;
    if (bridge.getUpdateStatus) {
      const off = bridge.onUpdateStatus?.((s) => { if (alive) setStatus(s); });
      bridge.getUpdateStatus().then((s) => { if (alive && s && s.ready) setStatus(s); }).catch(() => {});
      return () => { alive = false; off?.(); };
    }
    if (bridge.platform === 'linux') return;
    const file = bridge.platform === 'darwin' ? 'latest-mac.yml' : 'latest.yml';
    const check = async () => {
      try {
        const r = await fetch(`/desktop/${file}`, { cache: 'no-store' });
        const rel = r.ok ? parseLatestYml(await r.text()) : null;
        if (!alive || !rel) return;
        setStatus({ ready: isNewerVersion(rel.version, bridge.version) && Date.now() - rel.releasedAt > RELEASE_SETTLE_MS, version: rel.version });
      } catch { /* 못 읽으면 다음 확인 때 */ }
    };
    const first = setTimeout(() => { void check(); }, OLD_SHELL_WAIT_MS);
    const again = setInterval(() => { void check(); }, RECHECK_MS);
    return () => { alive = false; clearTimeout(first); clearInterval(again); };
  }, [enabled, bridge]);

  if (!enabled || !user || !status?.ready || dismissedNow(status.version)) return null;

  const restart = async () => {
    setFailed(false);
    const ok = await bridge!.installUpdate!().catch(() => false);
    if (!ok) setFailed(true);
  };
  const close = () => {
    try { localStorage.setItem(DISMISS_KEY, `${status.version}|${Date.now()}`); } catch { setStatus(null); }   // storage-ok: 이 컴퓨터 단위(계정과 무관)
    setDismissTick((n) => n + 1);
  };

  return (
    <Wrap role="region" aria-label={t('desktopUpdate.aria', '새 버전 안내') as string} data-testid="desktop-update" data-version={status.version}>
      <BandBody>
        <BandTitle>{canRestart
          ? t('desktopUpdate.title', 'PlanQ 새 버전이 준비됐어요')
          : t('desktopUpdate.titleOld', 'PlanQ 새 버전({{version}})으로 바꿔 주세요', { version: status.version })}</BandTitle>
        <BandSub role={failed ? 'alert' : undefined}>{failed
          ? t('desktopUpdate.failed', '다시 시작하지 못했어요. PlanQ 를 완전히 종료했다가 다시 켜 주세요.')
          : canRestart
            ? t('desktopUpdate.subRestart', '다시 시작하면 {{version}} 버전으로 바뀌어요.', { version: status.version })
            : bridge!.platform === 'darwin'
              ? t('desktopUpdate.subOldMac', '⌘Q 로 완전히 종료했다가 다시 켜면 바뀌어요(창 닫기로는 안 바뀌어요). 그대로면 새로 받아 덮어 설치해 주세요.')
              : t('desktopUpdate.subOldWin', '작업 표시줄 오른쪽 PlanQ 아이콘을 오른쪽 클릭해 종료한 뒤 다시 켜면 바뀌어요. 그대로면 새로 받아 설치해 주세요.')}</BandSub>
      </BandBody>
      <Btns>
        {canRestart
          ? <BandPrimary type="button" data-testid="desktop-update-restart" onClick={() => { void restart(); }}>{t('desktopUpdate.restart', '다시 시작')}</BandPrimary>
          : <BandPrimary type="button" data-testid="desktop-update-download" onClick={() => { void bridge!.openExternal(`${window.location.origin}${i18n.language?.startsWith('en') ? '/en/app' : '/app'}`); }}>{t('desktopUpdate.download', '새로 받기')}</BandPrimary>}
        <BandGhost type="button" data-testid="desktop-update-dismiss" aria-label={t('desktopUpdate.dismissAria', '하루 동안 안 보기') as string} onClick={close}>×</BandGhost>
      </Btns>
    </Wrap>
  );
};

export default DesktopUpdateBand;

const Wrap = styled(BandWrap)`
  body:has([data-testid="desktop-notify-ask"], [data-testid="desktop-notify-off"]) & { display: none; }
`;
const Btns = styled.div`display: flex; flex-direction: column; gap: 6px; flex-shrink: 0;`;
