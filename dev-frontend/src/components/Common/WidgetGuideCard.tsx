// 아이폰 «위젯 놓기» 안내 — 앱에 들어온 뒤 한 번 (docs/ATTENDANCE_ARRIVAL_DESIGN.md §5 · Irene 2026-12-22 «권고대로»)
//   앱이 위젯을 스스로 놓을 길이 없어 방법을 보여 준다. 닫으면 다시 안 뜬다(계정 단위 — useAccountDismiss 'fold').
//   안 뜨는 때: 아이폰 앱이 아님 · 위젯이 없는 옛 앱 빌드 · 이미 위젯을 쓴 적 있음(서버 GET /api/widget/used) · 고객.
//   본문 흐름 안에 놓는다(목록을 덮지 않게 — TopNoticeStack). 크롬이라 react-router 훅을 쓰지 않는다.
import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { useAccountDismiss } from '../../hooks/useAccountDismiss';
import { hasIosWidget } from '../../services/nativeWidget';
import ActionButton from './ActionButton';

export default function WidgetGuideCard() {
  const { t } = useTranslation('common');
  const { user } = useAuth();
  const staff = ['owner', 'admin', 'member'].includes(String(user?.business_role || ''));
  const [state, setState] = useState<{ arrival: boolean } | null>(null);
  const [open, setOpen] = useState(false);
  const bizId = staff && user?.business_id ? Number(user.business_id) : null;
  const { loaded, hidden, dismiss } = useAccountDismiss('ios_widget_guide', bizId, 'fold');

  useEffect(() => {
    setState(null);
    if (!bizId) return undefined;
    let alive = true;
    (async () => {
      if (!(await hasIosWidget())) return;
      const r = await apiFetch(`/api/widget/used?business_id=${bizId}`).catch(() => null);
      const j = r && r.ok ? await r.json().catch(() => null) : null;
      if (alive && j?.success && !j.data.used) setState({ arrival: !!j.data.arrival });
    })();
    return () => { alive = false; };
  }, [bizId]);

  if (!state || !loaded || hidden) return null;
  return (
    <Card role="complementary" aria-label={t('widgetGuide.title') as string} data-pq-writing-hide="" data-testid="widget-guide">
      <Title>{t('widgetGuide.title')}</Title>
      <Desc>{t(state.arrival ? 'widgetGuide.descArrival' : 'widgetGuide.desc')}</Desc>
      {open && (
        <Steps data-testid="widget-guide-steps">
          <li>{t('widgetGuide.step1')}</li>
          <li>{t('widgetGuide.step2')}</li>
          <li>{t('widgetGuide.step3')}</li>
        </Steps>
      )}
      <Row>
        <ActionButton tone="secondary" size="sm" onClick={dismiss} data-testid="widget-guide-close">{t('widgetGuide.close')}</ActionButton>
        {!open && <ActionButton tone="primary" size="sm" onClick={() => setOpen(true)} data-testid="widget-guide-how">{t('widgetGuide.how')}</ActionButton>}
      </Row>
    </Card>
  );
}

const Card = styled.section`
  margin: 10px 12px; padding: 12px 14px; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px;
  body[data-keyboard-up='1'] & { display: none; }
`;
const Title = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
const Desc = styled.div`margin-top: 4px; font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const Steps = styled.ol`margin: 10px 0 0; padding-left: 20px; font-size: 0.8125rem; color: #334155; line-height: 1.7;`;
const Row = styled.div`display: flex; gap: 8px; justify-content: flex-end; margin-top: 10px; @media (max-width: 480px) { button { min-height: 44px; } }`;
