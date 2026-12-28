// 요금제를 바꾸기 전에 알려야 할 것 — 추가 인원 단가·옮긴 뒤 금액·못 옮기는 까닭 (2026-12-28 D115 · docs/STARTER_TEAM_DESIGN.md B5·B6)
//   내리기 확인 창과 결제 창이 같은 문장을 쓴다. 금액·인원은 서버(GET /change/preview)가 준 값만 보인다.
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { fetchChangePreview, formatPrice, type ChangePreview, type PlanCode } from '../../services/plan';

interface Props {
  businessId: number;
  toPlan: PlanCode;
  /** 인원이 넘어 옮길 수 없으면 true — 확인 버튼을 막는 데 쓴다 */
  onBlocked?: (blocked: boolean) => void;
}

const PlanChangeNote: React.FC<Props> = ({ businessId, toPlan, onBlocked }) => {
  const { t } = useTranslation('plan');
  const [p, setP] = useState<ChangePreview | null>(null);
  useEffect(() => {
    let alive = true;
    setP(null); onBlocked?.(false);
    if (!['starter', 'basic', 'pro'].includes(toPlan)) return undefined;
    fetchChangePreview(businessId, toPlan).then((r) => { if (alive && r) { setP(r); onBlocked?.(r.blocked); } }).catch(() => { /* 안내가 없어도 서버가 막는다 */ });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId, toPlan]);
  if (!p) return null;

  const money = (n: number | null) => formatPrice(n, p.currency);
  const planName = p.to_plan === 'pro' ? 'Pro' : 'Basic';
  const lines: string[] = [];
  if (p.to_plan === 'starter') {
    const vars = { used: p.members_used, max: p.members_limit ?? 0, units: p.member_units, unit: money(p.unit_price), monthly: money(p.monthly_total), yearly: money(p.yearly_total) };
    if (p.blocked) lines.push(t('changeNote.blocked', { ...vars, over: p.members_used - (p.members_limit ?? 0) }) as string);
    else if (p.member_units > 0) lines.push(t('changeNote.withMembers', vars) as string);
    else lines.push(t('changeNote.alone', vars) as string);
  }
  else if (p.member_units > 0) {
    lines.push(t('changeNote.withExtra', { plan: planName, included: p.members_included, used: p.members_used, units: p.member_units, unit: money(p.unit_price), monthly: money(p.monthly_total), yearly: money(p.yearly_total) }) as string);
  }
  if (p.released_member_units > 0) lines.push(t('changeNote.released', { n: p.released_member_units }) as string);
  if (p.no_carryover) lines.push(t('changeNote.noCarryover') as string);
  if (!lines.length) return null;
  return (
    <Box $warn={p.blocked} role={p.blocked ? 'alert' : undefined} data-testid="plan-change-note">
      {lines.map((l) => <p key={l}>{l}</p>)}
    </Box>
  );
};

export default PlanChangeNote;

const Box = styled.div<{ $warn: boolean }>`
  display: flex; flex-direction: column; gap: 6px;
  padding: 10px 14px; border-radius: 8px; font-size: 0.8125rem; line-height: 1.55; word-break: keep-all;
  background: ${(p) => (p.$warn ? '#FFFBEB' : '#F0FDFA')};
  border: 1px solid ${(p) => (p.$warn ? '#FDE68A' : '#CCFBF1')};
  color: ${(p) => (p.$warn ? '#92400E' : '#0F766E')};
  p { margin: 0; }
`;
