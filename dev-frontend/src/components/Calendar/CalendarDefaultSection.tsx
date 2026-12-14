// 내 업무 환경 › «새 일정 기본» — 지금 워크스페이스에서 내가 새 일정을 만들 때(화면·Cue·외부 AI) 기본 공개 범위·구글 체크.
//   설계 docs/CALENDAR_DEFAULT_DEST_DESIGN.md (Fable DESIGN-FIX 반영). 정본 서버 services/calendarPrefs · API /api/calendar/by-business/:biz/prefs.
//   ★ 나만 보기면 팀 구글은 고를 수 없다(#126 — 서버도 false 로 정규화) · 나만 + 내 구글 끔/없음은 «구글에 안 올라감» 을 늘 보인다(Fable 11).
//   상태(연결·쓰기 권한)는 기존 /api/calendar/video/status 를 그대로 쓴다 — 새 상태 라우트를 만들지 않는다.
//   카드 모양은 옆 카드(FocusSettingsCard)와 같은 값 · 스위치는 공용 switchShell · 알약 탭은 공용 segmentedToggle.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import AutoSaveField from '../Common/AutoSaveField';
import { Switch, SwitchKnob } from '../Common/switchShell';
import { SegmentedToggle, SegmentedBtn } from '../Common/segmentedToggle';
import { getCalendarPrefs, putCalendarPrefs, getVideoStatus, type CalendarPrefs } from '../../services/calendar';

type Vals = Omit<CalendarPrefs, 'is_default'>;

const CalendarDefaultSection: React.FC = () => {
  const { t } = useTranslation('qcalendar');
  const { user } = useAuth();
  const bizId = user?.business_id || null;
  const isClient = user?.business_role === 'client';
  const [vals, setVals] = useState<Vals | null>(null);
  const [conn, setConn] = useState<{ team: boolean; mine: boolean } | null>(null);
  const latest = useRef<Vals | null>(null);
  latest.current = vals;

  useEffect(() => {
    if (!bizId || isClient) return;
    let dead = false;
    setVals(null);
    getCalendarPrefs(bizId).then((p) => {
      if (!dead) setVals({ visibility: p.visibility, gcal_workspace: p.gcal_workspace, gcal_personal: p.gcal_personal });
    }).catch(() => {});
    getVideoStatus(bizId).then((s) => {
      if (!dead) setConn({ team: !!s.workspace_can_write, mine: !!s.personal_can_write });
    }).catch(() => {});
    return () => { dead = true; };
  }, [bizId, isClient]);

  // 래퍼가 onSave 를 부를 때 최신값은 ref 로 읽는다(자동저장 절). 실패는 던진다(! 뱃지).
  const persist = useCallback(async () => {
    if (!bizId || !latest.current) return;
    const saved = await putCalendarPrefs(bizId, latest.current);
    setVals({ visibility: saved.visibility, gcal_workspace: saved.gcal_workspace, gcal_personal: saved.gcal_personal });
  }, [bizId]);

  if (!bizId || isClient) return null;
  const isPrivate = vals?.visibility === 'private';
  const nowhere = !!vals && !!conn && (
    isPrivate ? (!conn.mine || !vals.gcal_personal)
      : (!(conn.team && vals.gcal_workspace) && !(conn.mine && vals.gcal_personal))
  );

  return (
    <Card id="calendar-default" data-testid="settings-calendar-default">
      <SectionTitle>{t('defaults.title')}</SectionTitle>
      <Description>{t('defaults.desc', { workspace: user?.business_name || '' })}</Description>
      {!vals ? <Hint>{t('defaults.loading')}</Hint> : (
        <>
          <Row>
            <RowBody>
              <RowLabel>{t('defaults.visibility')}</RowLabel>
              <RowHint>{t(isPrivate ? 'defaults.visibilityPrivateHint' : 'defaults.visibilityTeamHint')}</RowHint>
            </RowBody>
            <AutoSaveField key={`cal-default-vis-${bizId}`} type="toggle" onSave={persist}>
              <VisSegments role="radiogroup" aria-label={t('defaults.visibility') as string}>
                <SegmentedBtn type="button" role="radio" aria-checked={!isPrivate} $active={!isPrivate} data-testid="cal-default-team"
                  onClick={() => setVals((v) => (v ? { ...v, visibility: 'team', gcal_workspace: v.visibility === 'private' ? true : v.gcal_workspace } : v))}>{t('defaults.team')}</SegmentedBtn>
                <SegmentedBtn type="button" role="radio" aria-checked={isPrivate} $active={isPrivate} data-testid="cal-default-private"
                  onClick={() => setVals((v) => (v ? { ...v, visibility: 'private', gcal_workspace: false } : v))}>{t('defaults.private')}</SegmentedBtn>
              </VisSegments>
            </AutoSaveField>
          </Row>
          <Row>
            <RowBody>
              <RowLabel id="cal-default-team-gcal">{t('defaults.gcalTeam')}</RowLabel>
              <RowHint>{isPrivate ? t('defaults.gcalTeamBlocked') : (conn && !conn.team ? t('defaults.notConnectedTeam') : t('defaults.gcalTeamHint'))}</RowHint>
            </RowBody>
            <AutoSaveField key={`cal-default-gws-${bizId}`} type="toggle" onSave={persist}>
              <Switch type="button" role="switch" aria-labelledby="cal-default-team-gcal" data-testid="cal-default-gcal-team"
                aria-checked={!isPrivate && vals.gcal_workspace} $on={!isPrivate && vals.gcal_workspace} disabled={isPrivate}
                onClick={() => setVals((v) => (v ? { ...v, gcal_workspace: !v.gcal_workspace } : v))}>
                <SwitchKnob $on={!isPrivate && vals.gcal_workspace} />
              </Switch>
            </AutoSaveField>
          </Row>
          <Row>
            <RowBody>
              <RowLabel id="cal-default-mine-gcal">{t('defaults.gcalMine')}</RowLabel>
              <RowHint>{conn && !conn.mine ? t('defaults.notConnectedMine') : t('defaults.gcalMineHint')}</RowHint>
            </RowBody>
            <AutoSaveField key={`cal-default-gp-${bizId}`} type="toggle" onSave={persist}>
              <Switch type="button" role="switch" aria-labelledby="cal-default-mine-gcal" data-testid="cal-default-gcal-mine"
                aria-checked={vals.gcal_personal} $on={vals.gcal_personal}
                onClick={() => setVals((v) => (v ? { ...v, gcal_personal: !v.gcal_personal } : v))}>
                <SwitchKnob $on={vals.gcal_personal} />
              </Switch>
            </AutoSaveField>
          </Row>
          {nowhere && <Warn data-testid="cal-default-nowhere">{t('defaults.nowhere')}</Warn>}
          <Hint>{t('defaults.aiNote')}</Hint>
        </>
      )}
    </Card>
  );
};

export default CalendarDefaultSection;

// ─── styled — 옆 카드(FocusSettingsCard)와 같은 값 ───
const Card = styled.section`
  background: #FFFFFF;
  border: 1px solid #E2E8F0;
  border-radius: 12px;
  padding: 24px;
  scroll-margin-top: 16px;
`;
const SectionTitle = styled.h3`
  margin: 0 0 8px;
  font-size: 1rem; font-weight: 700; color: #0F172A;
  letter-spacing: -0.2px;
`;
const Description = styled.p`
  margin: 0 0 16px;
  font-size: 0.8125rem; color: #475569; line-height: 1.6;
`;
const Row = styled.div`
  display: flex; align-items: center; gap: 16px;
  padding: 12px 0;
  & + & { border-top: 1px solid #F1F5F9; }
`;
const RowBody = styled.div`flex: 1; min-width: 0;`;
// 저장 ✓ 배지(토글형 — 오른쪽 끝 가운데)가 «나만» 글자를 덮지 않게 배지 자리를 비워 둔다(폰 실측).
const VisSegments = styled(SegmentedToggle)`margin-right: 28px;`;
const RowLabel = styled.div`
  font-size: 0.875rem; font-weight: 600; color: #0F172A; margin-bottom: 2px;
`;
const RowHint = styled.div`
  font-size: 0.75rem; color: #64748B; line-height: 1.5;
`;
const Hint = styled.div`
  margin-top: 8px;
  font-size: 0.75rem; color: #94A3B8; line-height: 1.5;
`;
const Warn = styled.div`
  margin-top: 8px;
  font-size: 0.8125rem; color: #B45309; line-height: 1.5;
`;
