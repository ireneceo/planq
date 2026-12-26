// 관리자가 정한 «내 한도» 에 걸렸을 때 — 늘려 달라고 요청(대표·관리자에게 종·푸시, 하루 1번). 한도 창과 녹음 화면이 같이 쓴다.
//   워크스페이스 몫은 남아 있으므로 충전·플랜을 말하지 않는다(D90 ⑥ · docs/AI_USAGE_CONTROL_DESIGN.md C).
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { requestMemberCap, type MemberCapKind } from '../../services/plan';
import ActionButton from './ActionButton';

const MemberCapAction: React.FC<{ businessId: number; kind: MemberCapKind }> = ({ businessId, kind }) => {
  const { t } = useTranslation('common');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const ask = async () => {
    if (busy) return;
    setBusy(true); setNote(null);
    try {
      const r = await requestMemberCap(businessId, kind);
      setNote(t(r.already_today ? 'limit.approve.requestedToday' : 'limit.approve.requested') as string);
    } catch (e) {
      const m = e instanceof Error ? e.message : '';
      setNote(t(m === 'not_near_limit' || m === 'no_limit' ? 'limit.approve.notNear' : 'limit.approve.failed') as string);
    } finally { setBusy(false); }
  };
  return (
    <Wrap data-testid="member-cap-action">
      <ActionButton size="sm" loading={busy} data-testid="member-cap-request" onClick={() => { void ask(); }}>{t('limit.member.request')}</ActionButton>
      {note && <Text role="status" data-testid="member-cap-note">{note}</Text>}
    </Wrap>
  );
};

export default MemberCapAction;

const Wrap = styled.div`display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0;`;
const Text = styled.span`font-size: 0.8125rem; line-height: 1.5; min-width: 0;`;
