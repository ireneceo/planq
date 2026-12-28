// «내 업무 점검» 결과 칸 (2026-12-11 · docs/diagnosis/WORK_CHECK_DESIGN.md §2-C·§13) — WorkCheckPage 의 ready 상태
//
// 숫자 분모를 카드마다 밝힌다(§13 비차단): ①③ «내가 보는 메일함» · ②-a «내 담당».
// 표본이 적으면 숫자 대신 «아직 판단하기엔 적어요»(서버가 null 로 준다).
// «이미 답했어요» = Q mail dismiss-reply(공용 메일함이면 모두에게 바뀜 — 문구로 알린다). 학습 제안은 적용하지 않는다.
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { uiPublicPath } from '../../utils/uiPublicPath';
import { useNavigate } from 'react-router-dom';
import ActionButton from '../../components/Common/ActionButton';
import { Section, SectionTitle, SectionSub } from '../Profile/integrationStyles';
import { mediaPhone } from '../../theme/breakpoints';
import { formatDay, formatDayTime } from '../../utils/dateFormat';
import { dismissReply, markWorkCheckInterest, runWorkCheck, type WorkCheckState } from '../../services/workCheck';

interface Props {
  businessId: number;
  data: WorkCheckState;
  reload: () => Promise<void> | void;
}

const WorkCheckResult: React.FC<Props> = ({ businessId, data, reload }) => {
  const { t } = useTranslation('workcheck');
  const navigate = useNavigate();
  const m = data.metrics;
  const [running, setRunning] = useState(false);
  const [runMsg, setRunMsg] = useState<string | null>(null);
  const [busyThread, setBusyThread] = useState<number | null>(null);
  const [rowErr, setRowErr] = useState<string | null>(null);
  const [busyInterest, setBusyInterest] = useState<string | null>(null);

  const run = async () => {
    if (running) return;
    setRunning(true); setRunMsg(null);
    try { await runWorkCheck(businessId); await reload(); }
    catch (e) { setRunMsg((e as { status?: number }).status === 429 ? t('result.runDone') as string : t('result.runFailed') as string); }
    finally { setRunning(false); }
  };

  const dismiss = async (id: number) => {
    if (busyThread) return;
    setBusyThread(id); setRowErr(null);
    try { await dismissReply(businessId, id); await reload(); }
    catch { setRowErr(t('result.dismissFailed') as string); }
    finally { setBusyThread(null); }
  };

  const interest = async (key: string) => {
    if (busyInterest) return;
    setBusyInterest(key);
    try { await markWorkCheckInterest(businessId, key); await reload(); }
    catch { /* 다시 누를 수 있다 */ }
    finally { setBusyInterest(null); }
  };

  const goRx = (path: string) => {
    if (path.startsWith('/work-check#')) {
      document.getElementById(path.split('#')[1])?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    navigate(path);
  };

  const older = data.live?.older_unanswered;
  const rn = data.live?.reply_needed;
  const at = data.latest?.created_at ? formatDayTime(data.latest.created_at) : '';
  const fmtPct = (v?: number | null) => (v === null || v === undefined ? '—' : `${v}%`);

  return (
    <>
      <MetaRow>
        <MetaText>{t('result.meta', { days: m.period_days ?? 30, accounts: m.accounts ?? data.sync.accounts, at })}</MetaText>
        <ActionButton tone="secondary" size="sm" onClick={run} loading={running} disabled={!data.can_run} data-testid="workcheck-run"
          title={!data.can_run ? t('result.runDone') as string : undefined}>
          {t('result.run')}
        </ActionButton>
      </MetaRow>
      {runMsg && <Hint role="status">{runMsg}</Hint>}
      {data.sync.errors > 0 && (
        <Warn role="status">
          <span>{t('result.syncErrors', { count: data.sync.errors })}</span>
          <LinkBtn type="button" onClick={() => navigate('/business/settings/mail-accounts?scope=personal')}>{t('result.syncErrorsFix')}</LinkBtn>
        </Warn>
      )}

      <Cards data-testid="workcheck-cards">
        <Card>
          <CardLabel>{t('result.within24')}</CardLabel>
          {m.within_24h_pct === null || m.within_24h_pct === undefined
            ? <CardEmpty>{t('result.tooFew')}</CardEmpty>
            : <>
                <CardValue>{fmtPct(m.within_24h_pct)}</CardValue>
                <CardDesc>{t('result.within24Desc', { waits: m.waits ?? 0, done: m.replied_24h ?? 0 })}</CardDesc>
              </>}
          <CardScope>{t('result.scopeMine')}</CardScope>
        </Card>
        <Card data-testid="workcheck-card-reply-needed">
          <CardLabel>{t('result.replyNeeded')}</CardLabel>
          <CardValue>{t('result.count', { count: rn?.count ?? 0 })}</CardValue>
          <CardDesc>{t('result.replyNeededDesc', { count: rn?.over_3d ?? 0 })}</CardDesc>
          <LinkBtn type="button" onClick={() => navigate('/mail?folder=reply_needed')}>{t('result.replyNeededOpen')}</LinkBtn>
          <CardScope>{t('result.scopeOwn')}</CardScope>
        </Card>
        <Card>
          <CardLabel>{t('result.median')}</CardLabel>
          {m.median_h === null || m.median_h === undefined
            ? <CardEmpty>{t('result.tooFew')}</CardEmpty>
            : <>
                <CardValue>{t('result.medianValue', { hours: m.median_h })}</CardValue>
                <CardDesc>{t('result.medianDesc', { count: m.replied ?? 0 })}</CardDesc>
              </>}
          <CardScope>{t('result.scopeMine')}</CardScope>
        </Card>
        <Card>
          <CardLabel>{t('result.meetings')}</CardLabel>
          {m.meeting_hours_week === null || m.meeting_hours_week === undefined
            ? <CardEmpty>{t('result.meetingsNone')}</CardEmpty>
            : <>
                <CardValue>{t('result.meetingsValue', { hours: m.meeting_hours_week })}</CardValue>
                <CardDesc>{t('result.meetingsDesc', { count: m.meetings ?? 0 })}</CardDesc>
              </>}
        </Card>
        {m.my_overdue_tasks !== null && m.my_overdue_tasks !== undefined && (
          <Card>
            <CardLabel>{t('result.overdue')}</CardLabel>
            <CardValue>{t('result.overdueValue', { count: m.my_overdue_tasks })}</CardValue>
            <CardDesc>{t('result.overdueDesc', { open: m.my_open_tasks ?? 0 })}</CardDesc>
          </Card>
        )}
      </Cards>

      {(data.live?.unclear_unanswered ?? 0) > 0 && (
        <Hint data-testid="workcheck-unclear" style={{ margin: '0 0 16px' }}>
          {t('result.unclear', { count: data.live?.unclear_unanswered ?? 0 })}{' '}
          <LinkBtn type="button" onClick={() => navigate('/mail?folder=uncertain')}>{t('result.unclearOpen')}</LinkBtn>
        </Hint>
      )}

      <Section id="older" data-testid="workcheck-older">
        <SectionTitle>{t('result.olderTitle', { count: older?.count ?? 0 })}</SectionTitle>
        <SectionSub>{t('result.olderSub')}</SectionSub>
        {!older || older.items.length === 0
          ? <Hint>{t('result.olderEmpty')}</Hint>
          : (
            <>
              <Rows>
                {older.items.map((it) => (
                  <Row key={it.id} data-testid="workcheck-older-row">
                    <RowMain type="button" onClick={() => navigate(`/mail?folder=all&thread=${it.id}`)} title={t('result.openMail') as string}>
                      <RowSubject>{it.subject || t('result.noSubject')}</RowSubject>
                      <RowDate>{it.last_message_at ? formatDay(it.last_message_at) : ''}</RowDate>
                    </RowMain>
                    <ActionButton tone="secondary" size="xs" loading={busyThread === it.id} disabled={!!busyThread && busyThread !== it.id}
                      onClick={() => { void dismiss(it.id); }} data-testid="workcheck-already-replied">
                      {t('result.alreadyReplied')}
                    </ActionButton>
                  </Row>
                ))}
              </Rows>
              <Hint>{t('result.olderShared')}</Hint>
              {rowErr && <Warn role="alert"><span>{rowErr}</span></Warn>}
            </>
          )}
      </Section>

      {data.prescriptions.length > 0 && (
        <Section data-testid="workcheck-rx">
          <SectionTitle>{t('result.rxTitle')}</SectionTitle>
          <Rows>
            {data.prescriptions.map((p) => (
              <Row key={p.key}>
                <RowText>{t(`rx.${p.key}`)}</RowText>
                <ActionButton tone="primary" size="xs" onClick={() => goRx(p.path)}>{t('result.rxGo')}</ActionButton>
              </Row>
            ))}
          </Rows>
        </Section>
      )}

      {data.automations.length > 0 && (
        <Section data-testid="workcheck-auto">
          <SectionTitle>{t('result.autoTitle')}</SectionTitle>
          <SectionSub>{t('result.autoSub')}</SectionSub>
          <Rows>
            {data.automations.map((a) => {
              const on = data.interests.includes(a.key);
              return (
                <Row key={a.key}>
                  <RowText>{t(`auto.${a.key}`)}</RowText>
                  <ActionButton tone="secondary" size="xs" disabled={on} loading={busyInterest === a.key} onClick={() => { void interest(a.key); }}>
                    {on ? t('result.interested') : t('result.interest')}
                  </ActionButton>
                </Row>
              );
            })}
          </Rows>
        </Section>
      )}

      <Paid data-testid="workcheck-paid">
        <div>
          <PaidTitle>{t('result.paidTitle')}</PaidTitle>
          <PaidBody>{t('result.paidBody')}</PaidBody>
        </div>
        <ActionButton tone="primary" size="sm" onClick={() => window.open(uiPublicPath('/contact?type=quote&scope=audit'), '_blank', 'noopener')}>
          {t('result.paidBtn')}
        </ActionButton>
      </Paid>

      {data.history.length > 1 && (
        <Section>
          <SectionTitle>{t('result.historyTitle')}</SectionTitle>
          <TableWrap>
            <Table>
              <thead>
                <tr>
                  <th>{t('result.historyDate')}</th><th>{t('result.historyWithin24')}</th><th>{t('result.historyReplyNeeded')}</th>
                  <th>{t('result.historyOlder')}</th><th>{t('result.historyMedian')}</th>
                </tr>
              </thead>
              <tbody>
                {data.history.map((h) => (
                  <tr key={h.id}>
                    <td>{formatDay(h.created_at)}</td>
                    <td>{fmtPct(h.metrics.within_24h_pct)}</td>
                    <td>{h.metrics.reply_needed ?? '—'}</td>
                    <td>{h.metrics.older_unanswered ?? '—'}</td>
                    <td>{h.metrics.median_h === null || h.metrics.median_h === undefined ? '—' : t('result.medianValue', { hours: h.metrics.median_h })}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        </Section>
      )}
    </>
  );
};

export default WorkCheckResult;

const MetaRow = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px;
  ${mediaPhone} { flex-wrap: wrap; }
`;
const MetaText = styled.span`font-size: 0.8125rem; color: #64748B;`;
const Hint = styled.p`margin: 8px 0 0; font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const Warn = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
  margin: 0 0 12px; padding: 10px 12px; background: #FFF7ED; border: 1px solid #FED7AA; border-radius: 8px;
  font-size: 0.8125rem; color: #9A3412;
`;
const LinkBtn = styled.button`
  align-self: flex-start; padding: 0; border: none; background: none; cursor: pointer;
  font-size: 0.75rem; font-weight: 600; color: #0F766E; text-decoration: underline;
`;
const Cards = styled.div`
  display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; margin-bottom: 16px;
  ${mediaPhone} { grid-template-columns: 1fr; }
`;
const Card = styled.div`
  display: flex; flex-direction: column; gap: 4px; padding: 16px;
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px;
`;
const CardLabel = styled.span`font-size: 0.8125rem; font-weight: 600; color: #475569;`;
const CardValue = styled.span`font-size: 1.5rem; font-weight: 700; color: #0F172A;`;
const CardEmpty = styled.span`font-size: 0.875rem; color: #94A3B8; padding: 6px 0;`;
const CardDesc = styled.span`font-size: 0.75rem; color: #64748B; line-height: 1.4;`;
const CardScope = styled.span`margin-top: auto; padding-top: 6px; font-size: 0.6875rem; color: #94A3B8;`;
const Rows = styled.div`display: flex; flex-direction: column; gap: 8px;`;
const Row = styled.div`
  display: flex; align-items: center; gap: 12px; padding: 10px 12px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px;
  & > :last-child { flex-shrink: 0; }
`;
const RowMain = styled.button`
  flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; padding: 0;
  background: none; border: none; text-align: left; cursor: pointer;
  ${mediaPhone} { flex-direction: column; align-items: flex-start; gap: 2px; }
`;
const RowSubject = styled.span`
  flex: 1; min-width: 0; font-size: 0.8125rem; color: #0F172A;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%;
`;
const RowDate = styled.span`flex-shrink: 0; font-size: 0.75rem; color: #94A3B8;`;
const RowText = styled.span`flex: 1; min-width: 0; font-size: 0.8125rem; color: #334155; line-height: 1.5;`;
const Paid = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 16px; padding: 18px 20px;
  background: #F0FDFA; border: 1px solid #99F6E4; border-radius: 12px;
  ${mediaPhone} { flex-direction: column; align-items: flex-start; }
`;
const PaidTitle = styled.div`font-size: 0.9375rem; font-weight: 700; color: #0F172A; margin-bottom: 4px;`;
const PaidBody = styled.div`font-size: 0.8125rem; color: #475569; line-height: 1.5;`;
const TableWrap = styled.div`overflow-x: auto;`;
const Table = styled.table`
  width: 100%; border-collapse: collapse; font-size: 0.8125rem;
  th, td { padding: 8px 10px; text-align: left; border-bottom: 1px solid #F1F5F9; white-space: nowrap; }
  th { color: #64748B; font-weight: 600; }
  td { color: #0F172A; }
`;
