// «폰이 뒤에서 사무실 도착을 확인해요» 1회 안내 — 이 폰에서 확인이 실제로 켜진 사람에게만 (docs/ATTENDANCE_ARRIVAL_DESIGN.md §9)
//   켜지지 않는 때: 웹·옛 앱 빌드·태블릿·도착 알림이 꺼진 워크스페이스(폰에 열쇠가 없다). 닫으면 다시 안 뜬다(계정 단위).
//   한 번에 카드 하나 — 이 안내가 떠 있는 동안 children(위젯 놓기 안내)은 그리지 않는다. 크롬이라 react-router 훅을 쓰지 않는다.
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useAccountDismiss } from '../../hooks/useAccountDismiss';
import { PRESENCE_CHANGED, presenceActive } from '../../services/nativePresence';
import ActionButton from './ActionButton';
import { Card, Desc, Row, Title } from './GuideCardShell';

export default function ArrivalCheckNotice({ children }: { children?: ReactNode }) {
  const { t } = useTranslation('common');
  const { user } = useAuth();
  const uid = user?.id ? Number(user.id) : 0;
  const bizId = user?.business_id ? Number(user.business_id) : null;
  const [on, setOn] = useState(false);
  const { loaded, hidden, dismiss } = useAccountDismiss('arrival_bg_notice', on ? bizId : null, 'fold');

  useEffect(() => {
    let alive = true;
    const read = () => {
      if (!uid || !bizId) { setOn(false); return; }
      void presenceActive(uid, bizId).then((v) => { if (alive) setOn(v); });
    };
    read();
    window.addEventListener(PRESENCE_CHANGED, read);
    return () => { alive = false; window.removeEventListener(PRESENCE_CHANGED, read); };
  }, [uid, bizId]);

  if (!on || !loaded || hidden) return <>{children}</>;
  return (
    <Card role="complementary" aria-label={t('arrivalCheck.title') as string} data-pq-writing-hide="" data-testid="arrival-check-notice">
      <Title>{t('arrivalCheck.title')}</Title>
      <Desc>{t('arrivalCheck.desc')}</Desc>
      <Desc>{t('arrivalCheck.off')}</Desc>
      <Row>
        <ActionButton tone="primary" size="sm" onClick={dismiss} data-testid="arrival-check-ok">{t('arrivalCheck.ok')}</ActionButton>
      </Row>
    </Card>
  );
}
