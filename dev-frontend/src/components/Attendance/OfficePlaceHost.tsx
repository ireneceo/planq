// 사무실 네트워크 — 직원 1회 안내 · «오늘 어디서 일하세요?»(사무실 밖 사유) 창
//   설계: docs/ATTENDANCE_OFFICE_NETWORK_DESIGN.md §3.2 · §5 · §8
//
// AttendancePromptHost 가 같은 useAttendance 한 벌을 넘겨 그린다(요청을 늘리지 않고, 출근 묻기 창과 겹치지 않게).
//   - 안내: 서버 /today 의 office.notice 가 true 일 때만. [알겠어요] 를 누르면 서버에 본 시각이 남는다(다른 기기도 안 뜸).
//   - 사유: 서버가 정한 day.place_reason_needed 일 때만. 출근은 이미 기록됐다 — 이 창은 아무것도 막지 않는다.
//     닫으면 이 창(탭)에서는 그날 다시 띄우지 않고, 위젯 줄의 [사유 고르기] 로 다시 연다(OFFICE_ASK_EVENT).
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../Common/StandardModal';
import ActionButton from '../Common/ActionButton';
import type { useAttendance } from '../../hooks/useAttendance';

export const OFFICE_ASK_EVENT = 'attendance:ask-place';
const SKIP_KEY = 'planq.attn.placeAskSkipped';
const REASONS = ['remote', 'field', 'trip'] as const;

interface Props { a: ReturnType<typeof useAttendance>; blocked: boolean }

const OfficePlaceHost: React.FC<Props> = ({ a, blocked }) => {
  const { t } = useTranslation('attendance');
  const dayId = a.day?.id ?? null;
  const [skipped, setSkipped] = useState<number | null>(() => {
    try { return Number(sessionStorage.getItem(SKIP_KEY)) || null; } catch { return null; }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const h = () => { setSkipped(null); try { sessionStorage.removeItem(SKIP_KEY); } catch { /* 프라이빗 모드 */ } };
    window.addEventListener(OFFICE_ASK_EVENT, h);
    return () => window.removeEventListener(OFFICE_ASK_EVENT, h);
  }, []);

  if (blocked) return null;

  if (a.office?.notice) {
    return (
      <StandardModal open onClose={() => { void a.ackOfficeNotice(); }} title={t('office.title') as string} size="sm"
        footer={(
          <Footer>
            <ActionButton tone="primary" size="sm" onClick={() => { void a.ackOfficeNotice(); }} data-testid="attn-office-notice-ok">
              {t('office.noticeOk')}
            </ActionButton>
          </Footer>
        )}>
        <Body data-testid="attn-office-notice">{t('office.memberNotice')}</Body>
        {a.office.arrival && <Hint data-testid="attn-office-notice-arrival">{t('office.memberNoticeArrival')}</Hint>}
      </StandardModal>
    );
  }

  const ask = !!a.day?.place_reason_needed && dayId !== null && skipped !== dayId;
  if (!ask || dayId === null) return null;
  const later = () => {
    setSkipped(dayId);
    try { sessionStorage.setItem(SKIP_KEY, String(dayId)); } catch { /* 프라이빗 모드 */ }
  };
  const choose = async (reason: typeof REASONS[number]) => {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const r = await a.setPlaceReason(dayId, reason);
      if (r && 'error' in r && r.error) setError(t(`office.err.${r.error}`, { defaultValue: t('office.err.generic') as string }) as string);
    } finally { setBusy(false); }
  };

  return (
    <StandardModal open onClose={later} title={t('office.askWhere') as string} size="sm"
      footer={(
        <Footer>
          <ActionButton tone="secondary" size="sm" onClick={later} disabled={busy} data-testid="attn-place-later">{t('prompt.later')}</ActionButton>
        </Footer>
      )}>
      <Body>{t('office.clockedOutside')}</Body>
      <Choices data-testid="attn-place-ask">
        {REASONS.map((r) => (
          <ActionButton key={r} tone="secondary" size="sm" disabled={busy} onClick={() => { void choose(r); }} data-testid={`attn-place-${r}`}>
            {t(`office.reason.${r}`)}
          </ActionButton>
        ))}
      </Choices>
      <Hint>{t('office.reasonLocked')}</Hint>
      {error && <Err role="alert">{error}</Err>}
    </StandardModal>
  );
};

export default OfficePlaceHost;

const Body = styled.div`font-size: 0.875rem; color: #0F172A; line-height: 1.6;`;
const Choices = styled.div`
  display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px;
  @media (max-width: 480px) { button { min-height: 48px; flex: 1; } }
`;
const Hint = styled.div`margin-top: 10px; font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const Err = styled.div`margin-top: 8px; font-size: 0.75rem; color: #DC2626;`;
const Footer = styled.div`
  display: flex; gap: 8px; justify-content: flex-end; width: 100%;
  @media (max-width: 480px) { button { min-height: 48px; } }
`;
