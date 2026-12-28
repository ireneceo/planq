// 요금제 «이번 달 사용량» 아래 내역 — 기능별 | 멤버별. 설계 docs/AI_USAGE_CONTROL_DESIGN.md B (D90 ⑤)
//   멤버별은 월 합계(Cue 횟수·녹음 시간·회의 수)만 — 날짜·제목·금액·순위를 보이지 않는다(감시 화면이 아니다).
//   누구 줄이 오는지는 서버가 정한다: 대표·관리자 = 전체, 멤버 = 자기 줄만.
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { fetchMemberUsage, type MemberCapKind, type MemberUsage, type MemberUsageLine, type MemberUsageRow } from '../../services/plan';
import { displayName } from '../../utils/displayName';
import { formatDay } from '../../utils/dateFormat';
import { SegmentedBtn, SegmentedToggle } from '../Common/segmentedToggle';
import MemberCapField from './MemberCapField';
import { useTopupCopy } from '../Common/useTopupCopy';

interface Props { businessId: number; byType: Record<string, number> | null | undefined; total: number }

const UsageBreakdown: React.FC<Props> = ({ businessId, byType, total }) => {
  const { t, i18n } = useTranslation('plan');
  const { amountOf } = useTopupCopy();
  const [tab, setTab] = useState<'type' | 'member'>(() => (new URLSearchParams(window.location.search).get('usage') === 'members' ? 'member' : 'type'));   // 알림 링크 ?usage=members
  const [last, setLast] = useState(false);
  const [data, setData] = useState<MemberUsage | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<number | null>(null);   // 펼친 줄 — 0 = 자동 처리

  useEffect(() => {
    if (tab !== 'member') return undefined;
    let alive = true;
    setData(null); setFailed(false);
    fetchMemberUsage(businessId, last).then((d) => { if (alive) setData(d); }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [tab, businessId, last]);

  const types = Object.entries(byType || {}).sort((a, b) => b[1] - a[1]);
  const capText = (kind: MemberCapKind, m?: MemberUsageRow) => {
    const cap = m && !last ? m.caps[kind] : null;
    return cap === null ? null : <em data-testid={`usage-cap-${kind}-${m?.user_id}`}>{cap === 0 ? t('usage.member.cap.off') : t('usage.member.cap.of', { amount: amountOf(kind, cap) })}</em>;
  };
  const saved = (uid: number, kind: MemberCapKind, cap: number | null) => setData((d) => d && { ...d, members: d.members.map((m) => (m.user_id === uid ? { ...m, caps: { ...m.caps, [kind]: cap } } : m)) });
  const row = (id: number, name: string, x: MemberUsageLine, left = false, m?: MemberUsageRow) => {
    const canSet = !!m?.limitable && data?.scope === 'all' && !last;
    const parts = (data?.groups || []).filter((g) => x.cue.groups[g] > 0);
    const shown = open === id;
    return (
      <Item key={id} data-testid={`usage-member-${id}`}>
        <Head type="button" aria-expanded={shown} disabled={!parts.length && !canSet} onClick={() => setOpen(shown ? null : id)}>
          <Name>{left ? t('usage.member.left', { name }) : name}</Name>
          <Num><small>Cue</small>{amountOf('cue', x.cue.total)}{capText('cue', m)}</Num>
          <Num><small>{t('usage.member.recording')}</small>{amountOf('qnote', Math.round(x.qnote.seconds / 60))}{x.qnote.meetings > 0 && <em>{t('usage.member.meetings', { count: x.qnote.meetings })}</em>}{capText('qnote', m)}</Num>
          <Caret aria-hidden $on={shown} $hide={!parts.length && !canSet}>▾</Caret>
        </Head>
        {shown && parts.length > 0 && <Parts>{parts.map((g) => <span key={g}>{t(`usage.member.group.${g}`)} <b>{amountOf('cue', x.cue.groups[g])}</b></span>)}</Parts>}
        {shown && canSet && m && (
          <Caps data-testid={`usage-caps-${id}`}>
            <CapTitle>{t('usage.member.cap.title')}</CapTitle>
            <MemberCapField key={`cue-${id}`} businessId={businessId} userId={id} kind="cue" cap={m.caps.cue} onSaved={(c) => saved(id, 'cue', c)} />
            <MemberCapField key={`qnote-${id}`} businessId={businessId} userId={id} kind="qnote" cap={m.caps.qnote} onSaved={(c) => saved(id, 'qnote', c)} />
            <CapHint>{t('usage.member.cap.hint')}</CapHint>
          </Caps>
        )}
      </Item>
    );
  };

  return (
    <Box data-testid="usage-breakdown">
      <Top>
        <SegmentedToggle role="group" aria-label={t('usage.member.view') as string}>
          <SegmentedBtn type="button" $active={tab === 'type'} aria-pressed={tab === 'type'} onClick={() => setTab('type')}>{t('usage.member.byType')}</SegmentedBtn>
          <SegmentedBtn type="button" $active={tab === 'member'} aria-pressed={tab === 'member'} data-testid="usage-tab-member" onClick={() => setTab('member')}>{t('usage.member.byMember')}</SegmentedBtn>
        </SegmentedToggle>
        {tab === 'member' && (
          <SegmentedToggle role="group" aria-label={t('usage.member.month') as string}>
            <SegmentedBtn type="button" $active={!last} aria-pressed={!last} onClick={() => setLast(false)}>{t('usage.member.thisMonth')}</SegmentedBtn>
            <SegmentedBtn type="button" $active={last} aria-pressed={last} data-testid="usage-last-month" onClick={() => setLast(true)}>{t('usage.member.lastMonth')}</SegmentedBtn>
          </SegmentedToggle>
        )}
      </Top>
      {tab === 'type' && (types.length ? (
        <List>
          {types.map(([kind, count]) => (
            <Row key={kind}>
              <Label>{t(`usage.cueKind.${kind}`, kind)}</Label>
              <Bar><Fill style={{ width: `${Math.min(100, (count / Math.max(1, total)) * 100)}%` }} /></Bar>
              <Count>{amountOf('cue', count)}</Count>
            </Row>
          ))}
        </List>
      ) : <Note>{t('usage.member.noneYet')}</Note>)}
      {tab === 'type' && <Note data-testid="usage-cue-rule">{t('usage.cueRule')}</Note>}
      {tab === 'member' && failed && <Note role="alert">{t('usage.member.failed')}</Note>}
      {tab === 'member' && !failed && !data && <Note>{t('usage.member.loading')}</Note>}
      {tab === 'member' && data && (
        <>
          <List data-testid="usage-members">
            {data.members.map((m) => row(m.user_id, displayName(m, i18n.language), m, m.left, m))}
            {data.auto && (data.auto.cue.total > 0 || data.auto.qnote.seconds > 0) && row(0, t('usage.member.auto') as string, data.auto)}
            {!!data.before && <Before data-testid="usage-before">{t('usage.member.before', { amount: amountOf('cue', data.before) })}</Before>}
          </List>
          <Note>{t(data.scope === 'all' ? 'usage.member.noteAll' : 'usage.member.noteSelf')}{data.since ? ` ${t('usage.member.since', { date: formatDay(data.since) })}` : ''}</Note>
        </>
      )}
    </Box>
  );
};

export default UsageBreakdown;

const Box = styled.div`margin-top: 16px; padding: 14px 16px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px;`;
const Top = styled.div`display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; margin-bottom: 12px;`;
const List = styled.div`display: flex; flex-direction: column; gap: 8px;`;
const Row = styled.div`
  display: grid; grid-template-columns: 140px 1fr minmax(60px, max-content); align-items: center; gap: 12px;
  @media (max-width: 640px) { grid-template-columns: 1fr minmax(50px, max-content); grid-template-rows: auto auto; gap: 4px; & > :nth-child(2) { grid-column: 1 / -1; order: 3; } }
`;
const Label = styled.div`font-size: 0.8125rem; color: #0F172A; font-weight: 500;`;
const Bar = styled.div`height: 6px; background: #E2E8F0; border-radius: 999px; overflow: hidden;`;
const Fill = styled.div`height: 100%; background: #14B8A6; transition: width 0.3s;`;
const Count = styled.div`font-size: 0.8125rem; color: #0F766E; font-weight: 700; text-align: right; white-space: nowrap;`;
const Note = styled.div`margin-top: 10px; font-size: 0.75rem; line-height: 1.6; color: #64748B;`;
const Before = styled.div`padding: 4px 12px; font-size: 0.75rem; color: #64748B;`;
const Item = styled.div`background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px;`;
const Head = styled.button`
  width: 100%; min-height: 44px; padding: 8px 12px; background: none; border: 0; border-radius: 8px; text-align: left; color: #0F172A; cursor: pointer;
  display: grid; grid-template-columns: minmax(0, 1fr) 110px 190px 16px; align-items: center; gap: 12px;
  &:disabled { cursor: default; }
  @media (max-width: 640px) { grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr) 16px; gap: 2px 12px; & > :first-child { grid-column: 1 / -1; } }
`;
const Name = styled.span`font-size: 0.8125rem; font-weight: 600; overflow-wrap: anywhere;`;
const Num = styled.span`
  font-size: 0.8125rem; font-variant-numeric: tabular-nums;
  small { margin-right: 6px; font-size: 0.6875rem; color: #64748B; }
  em { display: inline-block; white-space: nowrap; margin-left: 6px; font-style: normal; font-size: 0.75rem; color: #64748B; }
`;
const Caret = styled.span<{ $on: boolean; $hide: boolean }>`color: #64748B; visibility: ${(p) => (p.$hide ? 'hidden' : 'visible')}; transform: ${(p) => (p.$on ? 'rotate(180deg)' : 'none')};`;
const Parts = styled.div`display: flex; flex-wrap: wrap; gap: 4px 16px; padding: 0 12px 10px; font-size: 0.75rem; color: #475569; b { font-weight: 600; color: #0F172A; }`;
const Caps = styled.div`display: flex; flex-direction: column; gap: 8px; margin: 0 12px; padding: 10px 0 12px; border-top: 1px solid #E2E8F0;`;
const CapTitle = styled.div`font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
const CapHint = styled.div`font-size: 0.75rem; line-height: 1.6; color: #64748B;`;
