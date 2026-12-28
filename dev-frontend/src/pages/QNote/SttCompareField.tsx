// 받아쓰기 비교 — 우리 내부 회의 소리를 Soniox 로도 보내 품질을 견준다 (2026-12-28 · docs/QNOTE_STT_SHADOW.md).
// 서버가 «이 워크스페이스는 열림» 이라고 할 때만 그려진다(다른 워크스페이스에는 요소 자체가 없다).
// 소리가 다른 회사로 나가므로 «참석자에게 알렸다» 를 체크해야 스위치가 켜진다. 막는 판정은 서버(services/stt_shadow)가 한다.
import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Switch, SwitchKnob } from '../../components/Common/switchShell';
import { getSttCompareEnabled } from '../../services/qnote';

export default function SttCompareField({ businessId, value, onChange }: {
  businessId: number | null | undefined; value: boolean; onChange: (v: boolean) => void;
}) {
  const { t } = useTranslation('qnote');
  const [enabled, setEnabled] = useState(false);
  const [told, setTold] = useState(value);
  useEffect(() => { if (value) setTold(true); }, [value]);
  useEffect(() => {
    if (!businessId) return;
    let alive = true;
    getSttCompareEnabled(businessId).then((v) => { if (alive) setEnabled(v); }).catch(() => { if (alive) setEnabled(false); });
    return () => { alive = false; };
  }, [businessId]);
  if (!enabled) return null;
  return (
    <Box data-testid="qnote-stt-compare">
      <Row>
        <Name>{t('startModal.sttCompare.title')}</Name>
        <Switch type="button" role="switch" aria-checked={value} aria-label={t('startModal.sttCompare.title') as string}
          data-testid="qnote-stt-compare-switch" $on={value} disabled={!told && !value} onClick={() => onChange(!value)}>
          <SwitchKnob $on={value} />
        </Switch>
      </Row>
      <Text>{t('startModal.sttCompare.notice')}</Text>
      <Text>{t('startModal.sttCompare.limit')}</Text>
      <Check>
        <input type="checkbox" checked={told} data-testid="qnote-stt-compare-told"
          onChange={(e) => { setTold(e.target.checked); if (!e.target.checked) onChange(false); }} />
        <span>{t('startModal.sttCompare.told')}</span>
      </Check>
    </Box>
  );
}

const Box = styled.div`border: 1px solid #E2E8F0; border-radius: 10px; padding: 12px 14px; margin-top: 16px;`;
const Row = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 12px;`;
const Name = styled.div`font-size: 0.875rem; font-weight: 600; color: #0F172A;`;
const Text = styled.p`margin: 6px 0 0; font-size: 0.75rem; line-height: 1.5; color: #475569; word-break: keep-all;`;
const Check = styled.label`
  display: flex; align-items: flex-start; gap: 8px; margin-top: 10px;
  font-size: 0.8125rem; line-height: 1.45; color: #0F172A; cursor: pointer;
  input { margin: 2px 0 0; width: 16px; height: 16px; flex-shrink: 0; accent-color: #14B8A6; }
`;
