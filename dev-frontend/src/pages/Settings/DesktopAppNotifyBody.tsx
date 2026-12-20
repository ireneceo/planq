// 데스크탑 앱(윈도우·맥)의 «디바이스 알림» 칸 본문 — docs/DESKTOP_APP_DESIGN.md §3-4·§3-5.
//   데스크탑 앱에는 웹 푸시가 없다. 앱이 켜져 있는 동안(창을 닫아도 트레이에 남는다) 소켓으로 받은 알림을
//   OS 알림으로 띄운다. 그래서 «켜기» 버튼이 아니라 ①어떻게 오는지 한 줄 ②OS 알림 설정 열기 ③컴퓨터 켤 때 자동 실행.
//   감싸는 칸(Section·제목)은 NotificationSettings 의 PushSection 이 그린다 — 칸 모양을 베끼지 않는다.
import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from '../../components/Common/ActionButton';
import AutoSaveField from '../../components/Common/AutoSaveField';
import { Switch, SwitchKnob } from '../../components/Common/switchShell';
import { desktopBridge, openAppNotificationSettings } from '../../services/native';
import DesktopQuickAddShortcut from './DesktopQuickAddShortcut';
import { useDesktopNotifyStatus } from '../../hooks/useDesktopNotifyStatus';

const DesktopAppNotifyBody: React.FC = () => {
  const { t } = useTranslation('settings');
  const bridge = desktopBridge();
  const [autoLaunch, setAutoLaunch] = useState<boolean | null>(null);
  const [openFailed, setOpenFailed] = useState(false);
  // 이 컴퓨터 알림 상태 + 시험 알림(2026-12-21 · docs/DESKTOP_NOTIFY_PERMISSION_DESIGN.md §2-5) — 옛 껍데기엔 없다(줄을 안 그린다)
  const [notifyStatus, setNotifyStatus] = useDesktopNotifyStatus();
  const [testResult, setTestResult] = useState<'sent' | 'blocked' | 'unknown' | null>(null);
  const [testing, setTesting] = useState(false);
  // 래퍼(AutoSaveField)가 300ms 뒤 persist 를 부른다 — 최신 값은 ref 로 읽는다(ui-forms 계약).
  const autoRef = useRef<boolean | null>(null);
  autoRef.current = autoLaunch;

  // Microsoft Store 설치본은 자동 실행을 윈도우 «시작 프로그램» 설정에서 켠다(MSIX — 앱이 직접 못 켠다)
  const viaOs = !!bridge?.capabilities?.autoLaunchViaOs;

  useEffect(() => {
    if (!bridge || viaOs) return;
    bridge.getAutoLaunch().then((v) => setAutoLaunch(!!v)).catch(() => setAutoLaunch(false));
  }, [bridge, viaOs]);

  if (!bridge) return null;

  const persistAutoLaunch = async () => {
    const want = !!autoRef.current;
    const ok = await bridge.setAutoLaunch(want);
    if (!ok) { setAutoLaunch(!want); throw new Error('auto_launch_failed'); }
  };

  const sendTest = async () => {
    if (!bridge.sendTestNotify || testing) return;
    setTesting(true);
    try {
      const r = await bridge.sendTestNotify({
        title: t('push.desktop.testTitle', 'PlanQ 시험 알림'),
        body: t('push.desktop.testBody', '이 컴퓨터 알림으로 보낸 시험 알림이에요.'),
      });
      if (r && r.status) setNotifyStatus(r.status);
      setTestResult(r && r.result === 'on' ? 'sent' : r && r.result === 'off' ? 'blocked' : 'unknown');
    } finally { setTesting(false); }
  };
  // 윈도우는 «꺼짐» 이어도 show 가 먼저 올 수 있어 «허용됨» 을 약속하지 않는다(Fable 3) — 꺼짐만 확실히 말한다
  const stateLabel = !notifyStatus ? null
    : notifyStatus.state === 'off' ? t('push.desktop.stateOff', '꺼짐')
      : notifyStatus.state === 'on' && notifyStatus.platform === 'darwin' ? t('push.desktop.stateOn', '허용됨')
        : t('push.desktop.stateUnknown', '확인 전');

  return (
    <Body>
      {notifyStatus && bridge.sendTestNotify && (
        <>
          <Row>
            <Label data-testid="desktop-notify-state" data-state={notifyStatus.state}>
              {t('push.desktop.stateLabel', '이 컴퓨터 알림')}: <strong>{stateLabel}</strong>
            </Label>
            <ActionButton tone="secondary" size="sm" data-testid="desktop-notify-test" disabled={testing} onClick={sendTest}>
              {t('push.desktop.sendTest', '시험 알림 보내기')}
            </ActionButton>
          </Row>
          {testResult && (
            <Hint data-testid="desktop-notify-test-result" data-result={testResult}>
              {testResult === 'blocked'
                ? t('push.desktop.testBlocked', '컴퓨터가 알림을 막았어요. 아래 [컴퓨터 알림 설정 열기]에서 PlanQ 알림을 켜 주세요.')
                : t('push.desktop.testSent', '시험 알림을 보냈어요. 안 보이면 방해 금지·집중 모드나 알림 표시 방식(배너)을 확인해 주세요.')}
            </Hint>
          )}
        </>
      )}
      <Line>{t('push.desktop.howItWorks', 'PlanQ 데스크탑 앱이 켜져 있는 동안 알림이 옵니다. 창을 닫아도 작업 표시줄(맥은 메뉴 막대)에 남아 알림을 받고, 앱을 완전히 끄면 오지 않습니다.')}</Line>
      <Row>
        <ActionButton
          tone="secondary"
          size="sm"
          data-testid="desktop-open-os-notify"
          onClick={async () => { setOpenFailed(!(await openAppNotificationSettings())); }}
        >
          {t('push.desktop.openOsSettings', '컴퓨터 알림 설정 열기')}
        </ActionButton>
        {openFailed && <Hint>{t('push.desktop.openOsFailed', '이 컴퓨터에서는 설정을 바로 열 수 없어요 — 시스템 설정의 «알림» 에서 PlanQ 를 찾아 주세요.')}</Hint>}
      </Row>
      {viaOs && (
        <Row>
          <ActionButton
            tone="secondary"
            size="sm"
            data-testid="desktop-auto-launch-os"
            onClick={() => { void bridge.openExternal('ms-settings:startupapps'); }}
          >
            {t('push.desktop.autoLaunchOpenOs', '자동 실행 설정 열기')}
          </ActionButton>
          <Hint>{t('push.desktop.autoLaunchOsHint', '윈도우 «설정 › 앱 › 시작 프로그램» 에서 PlanQ 를 켜면 컴퓨터를 켤 때 함께 실행돼요.')}</Hint>
        </Row>
      )}
      {!viaOs && autoLaunch !== null && (
        <Row>
          <AutoSaveField type="toggle" onSave={persistAutoLaunch}>
            <Switch
              type="button"
              role="switch"
              data-testid="desktop-auto-launch"
              aria-checked={autoLaunch}
              aria-label={t('push.desktop.autoLaunch', '컴퓨터를 켤 때 PlanQ 자동 실행') as string}
              $on={autoLaunch}
              onClick={() => setAutoLaunch((v) => !v)}
            >
              <SwitchKnob $on={autoLaunch} />
            </Switch>
          </AutoSaveField>
          <Label>{t('push.desktop.autoLaunch', '컴퓨터를 켤 때 PlanQ 자동 실행')}</Label>
        </Row>
      )}
      <DesktopQuickAddShortcut />
    </Body>
  );
};

export default DesktopAppNotifyBody;

const Body = styled.div`display: flex; flex-direction: column; gap: 10px;`;
const Line = styled.div`font-size: 0.8125rem; color: #334155; line-height: 1.55;`;
const Row = styled.div`display: flex; align-items: center; gap: 10px; flex-wrap: wrap;`;
const Label = styled.span`font-size: 0.8125rem; color: #0F172A;`;
const Hint = styled.span`font-size: 0.75rem; color: #64748B;`;
