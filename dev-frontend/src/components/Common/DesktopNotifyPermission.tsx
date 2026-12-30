// DesktopNotifyPermission — 데스크탑 앱(맥·윈도우) OS 알림 허락 안내 (2026-12-21 · docs/DESKTOP_NOTIFY_PERMISSION_DESIGN.md · Fable DESIGN-CHANGE 반영).
//   Irene: «다른 앱은 자동으로 다 되는데 사용자가 시스템 설정을 찾아가게 하면 안 된다. 설정을 하게 안내해야 한다.»
//   ① 로그인 뒤 첫 앱 화면에서 껍데기에 «스스로 묻기»(한 설치에 한 번) — 맥은 «"PlanQ"에서 알림을 보내려고 합니다 [허용]» 창.
//      그 창은 오른쪽 위 배너라 금방 지나간다 → 맥이면 60초 동안 이 카드로 가리킨다(Fable 1).
//   ② 꺼짐(OS 가 막음)이면 띠 «알림이 꺼져 있어 … [켜기]» — 시스템 설정의 PlanQ 칸을 연다. 켠 뒤 창으로 돌아오면
//      껍데기가 확인 알림을 보내 «켜짐» 이 되고 띠가 사라진다. [×] = 이 컴퓨터에서 7일 안 보임(설정 줄은 늘 보임).
//   메인 창만(팝아웃엔 안 뜬다) · 옛 껍데기(함수 없음)엔 아무것도 안 그린다.
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useChromeLocation } from '../../hooks/useChromeNav';
import { useDesktopNotifyStatus } from '../../hooks/useDesktopNotifyStatus';
import { desktopBridge, openAppNotificationSettings } from '../../services/native';
import { isPopoutWindow } from '../../utils/popout';
import { BandWrap, BandBody, BandTitle, BandSub, BandPrimary, BandGhost } from './cornerBandShell';
import styled from 'styled-components';

const FIRST_RUN_MS = 60_000;
const DISMISS_KEY = 'planq_desktop_notify_band_dismissed_at';
const DISMISS_MS = 7 * 24 * 60 * 60 * 1000;
// 로그인·가입 화면 등에서는 묻지 않는다(앱 화면에 들어온 뒤)
const NOT_APP_RE = /^\/(login|register|signup|forgot|reset|verify|oauth|invite|welcome|first|dev-login)(\/|$)/;

const dismissedRecently = () => {
  try { const v = Number(localStorage.getItem(DISMISS_KEY)); return !!v && Date.now() - v < DISMISS_MS; } catch { return false; }   // storage-ok: OS 알림 허락은 앱(이 컴퓨터) 단위 — 계정과 무관
};

const DesktopNotifyPermission: React.FC = () => {
  const { t } = useTranslation('common');
  const { user } = useAuth();
  const location = useChromeLocation();
  const [status] = useDesktopNotifyStatus();
  const [, setTick] = useState(0);
  const [cardClosed, setCardClosed] = useState(false);
  const [dismissed, setDismissed] = useState(dismissedRecently);
  const [opened, setOpened] = useState(false);
  const askedRef = useRef(false);

  const bridge = desktopBridge();
  const mainWindow = !!bridge?.requestNotifyPermission && !isPopoutWindow();
  const onAppPage = !!user && !NOT_APP_RE.test(location.pathname);

  // ① 첫 로그인 뒤 스스로 묻기 — 앱 화면이 뜨고 1.5초 뒤(화면이 그려진 다음)
  useEffect(() => {
    if (!mainWindow || !onAppPage || !status || status.asked || askedRef.current) return;
    askedRef.current = true;
    const id = setTimeout(() => { void bridge!.requestNotifyPermission!().catch(() => false); }, 1500);
    return () => clearTimeout(id);
  }, [mainWindow, onAppPage, status, bridge]);

  // 첫 60초가 끝나는 순간 다시 그린다(카드 → 띠)
  const sinceAsk = status?.asked ? Date.now() - status.askedAt : Infinity;
  useEffect(() => {
    if (!status?.asked || sinceAsk >= FIRST_RUN_MS) return;
    const id = setTimeout(() => setTick((n) => n + 1), FIRST_RUN_MS - sinceAsk + 200);
    return () => clearTimeout(id);
  }, [status, sinceAsk]);

  if (!mainWindow || !onAppPage || !status) return null;
  const mac = status.platform === 'darwin';

  // ① 맥 — 허락 창 가리키기(첫 60초 · 켜지면 바로 사라짐)
  if (mac && status.asked && status.state !== 'on' && sinceAsk < FIRST_RUN_MS && !cardClosed) {
    return (
      <BandWrap role="status" data-testid="desktop-notify-ask">
        <BandBody>
          <BandTitle>{t('desktopNotify.askTitle', '알림을 허용해 주세요')}</BandTitle>
          <BandSub>{t('desktopNotify.askSub', '화면 오른쪽 위에 뜬 «PlanQ» 알림 창에서 [허용]을 누르면 새 업무·멘션을 맥 알림으로 받아요.')}</BandSub>
        </BandBody>
        <BandGhost type="button" onClick={() => setCardClosed(true)}>{t('desktopNotify.close', '닫기')}</BandGhost>
      </BandWrap>
    );
  }

  // ② 꺼짐 띠 — 첫 60초가 지난 뒤 · 7일 안 닫은 적 없을 때
  if (status.state === 'off' && status.asked && sinceAsk >= FIRST_RUN_MS && !dismissed) {
    const turnOn = async () => {
      setOpened(true);
      await openAppNotificationSettings().catch(() => false);
    };
    const close = () => {
      try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* 저장 못 해도 이번엔 닫힘 */ }   // storage-ok: 이 컴퓨터 단위(계정과 무관)
      setDismissed(true);
    };
    return (
      <BandWrap role="region" aria-label={t('desktopNotify.offAria', '컴퓨터 알림 꺼짐') as string} data-testid="desktop-notify-off">
        <BandBody>
          <BandTitle>{mac
            ? t('desktopNotify.offTitleMac', '맥 알림이 꺼져 있어 새 업무·멘션을 놓칠 수 있어요')
            : t('desktopNotify.offTitleWin', '윈도우 알림이 꺼져 있어 새 업무·멘션을 놓칠 수 있어요')}</BandTitle>
          <BandSub>{opened
            ? t('desktopNotify.offOpened', '알림을 켠 뒤 PlanQ 로 돌아오면 확인 알림이 하나 와요.')
            : mac
              ? t('desktopNotify.offSubMac', '[켜기]를 누르면 시스템 설정 › 알림 › PlanQ 가 열려요. «알림 허용»을 켜 주세요.')
              : t('desktopNotify.offSubWin', '[켜기]를 누르면 설정 › 알림이 열려요. 목록에서 PlanQ 를 찾아 켜 주세요.')}</BandSub>
        </BandBody>
        <Btns>
          <BandPrimary type="button" data-testid="desktop-notify-turn-on" onClick={turnOn}>{t('desktopNotify.turnOn', '켜기')}</BandPrimary>
          <BandGhost type="button" data-testid="desktop-notify-dismiss" aria-label={t('desktopNotify.dismissAria', '7일 동안 안 보기') as string} onClick={close}>×</BandGhost>
        </Btns>
      </BandWrap>
    );
  }
  return null;
};

export default DesktopNotifyPermission;

const Btns = styled.div`display: flex; flex-direction: column; gap: 6px; flex-shrink: 0;`;
