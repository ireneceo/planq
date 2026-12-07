// ApproversSection — 결재자(최종 승인자) 지정 (2026-12-07 · docs/APPROVERS_DESIGN.md · Fable 설계 판정)
// 휴가 · 근태 수정 · 참여 신청을 «누가 결정하고 알림을 받나». 비우면 지금처럼 대표·관리자 누구나.
// 바꾸는 사람 = 대표(서버 PUT 이 대표·플랫폼 관리자 전용 — 같은 술어로 막는다). 관리자는 읽기만.
// 껍데기는 DefaultBillingOwnerSection 과 같은 카드(값을 옮기지 않고 같은 모양을 쓴다).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PlanQSelect, { type PlanQSelectOption } from '../Common/PlanQSelect';
import AutoSaveField from '../Common/AutoSaveField';
import { apiFetch } from '../../contexts/AuthContext';
import { onSocket } from '../../services/socket';

type Kind = 'leave' | 'attendance_fix' | 'join';
const KINDS: Kind[] = ['leave', 'attendance_fix', 'join'];
interface Person { user_id: number; name: string | null; role: string | null; is_manager: boolean; }
interface Settings {
  owner_id: number | null;
  can_edit: boolean;
  candidates: Person[];
  kinds: Record<Kind, { designated: boolean; approvers: Person[]; owner_only: boolean }>;
}

const ApproversSection: React.FC<{ businessId: number }> = ({ businessId }) => {
  const { t } = useTranslation('settings');
  const [data, setData] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/approvers`);
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setError(t('approvers.loadFailed') as string); return; }
      setData(j.data); setError(null);
    } catch { setError(t('approvers.loadFailed') as string); }
  }, [businessId, t]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    // 다른 창·다른 관리자가 바꾸면 다시 읽는다(신호만 — 서버가 approvers:updated 를 쏜다)
    const off = onSocket<{ business_id?: number }>('approvers:updated', (p) => { if (!p || p.business_id === businessId) void load(); });
    const onVis = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { off(); document.removeEventListener('visibilitychange', onVis); };
  }, [businessId, load]);

  if (!data) return error ? <Card data-testid="approvers-section"><ErrorMsg role="alert">{error}</ErrorMsg></Card> : null;

  return (
    <Card data-testid="approvers-section">
      <CardHead>
        <Title>{t('approvers.title')}</Title>
        <Desc>{t('approvers.desc')}</Desc>
      </CardHead>
      {KINDS.map((k) => (
        <KindRow key={`${businessId}-${k}`} businessId={businessId} kind={k} data={data} onSaved={setData} />
      ))}
      {!data.can_edit && <Hint>{t('approvers.ownerOnly')}</Hint>}
    </Card>
  );
};

const KindRow: React.FC<{ businessId: number; kind: Kind; data: Settings; onSaved: (d: Settings) => void }> = ({ businessId, kind, data, onSaved }) => {
  const { t } = useTranslation('settings');
  const cur = data.kinds[kind];
  const [ids, setIds] = useState<number[]>(cur.approvers.map((p) => p.user_id));
  const latest = useRef(ids);
  // 서버 값이 바뀌면(다른 창·저장 응답) 화면을 맞춘다
  const serverKey = cur.approvers.map((p) => p.user_id).join(',');
  useEffect(() => { const v = serverKey ? serverKey.split(',').map(Number) : []; setIds(v); latest.current = v; }, [serverKey]);

  const roleTag = (p: Person) => (!p.is_manager ? ` · ${t('approvers.notManager')}`
    : p.role === 'owner' ? ` · ${t('role.owner')}` : p.role === 'admin' ? ` · ${t('role.admin')}` : '');
  const people = new Map<number, Person>();
  for (const p of data.candidates) people.set(p.user_id, p);
  for (const p of cur.approvers) if (!people.has(p.user_id)) people.set(p.user_id, p);   // 나간·강등된 지정자도 보이고 지울 수 있게
  const label = (p: Person) => `${p.name || `#${p.user_id}`}${roleTag(p)}`;
  const options: PlanQSelectOption[] = data.candidates.map((p) => ({ value: String(p.user_id), label: label(p) }));
  const value: PlanQSelectOption[] = ids.map((id) => {
    const p = people.get(id);
    return { value: String(id), label: p ? label(p) : `#${id}` };
  });

  return (
    <Row data-testid={`approvers-row-${kind}`}>
      <Label>{t(`approvers.kind.${kind}`)}</Label>
      <Selector>
        <AutoSaveField key={`approvers-${businessId}-${kind}`} type="select" onSave={async () => {
          const r = await apiFetch(`/api/businesses/${businessId}/approvers/${kind}`, {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_ids: latest.current }),
          });
          const j = await r.json().catch(() => null);
          // 실패는 던진다 — ! 뱃지가 떠야 한다(삼키면 값만 슬쩍 되돌아간다)
          if (!r.ok || !j?.success) throw new Error(j?.message || 'save failed');
          onSaved({ ...j.data });
        }}>
          <PlanQSelect
            size="sm"
            isMulti
            isClearable={false}
            isDisabled={!data.can_edit}
            aria-label={t(`approvers.kind.${kind}`) as string}
            placeholder={t('approvers.anyManager') as string}
            options={options}
            value={value}
            onChange={(opt) => {
              const list = Array.isArray(opt) ? (opt as PlanQSelectOption[]).map((o) => Number(o.value)) : [];
              latest.current = list; setIds(list);
            }}
          />
        </AutoSaveField>
        <RowHint data-testid={`approvers-hint-${kind}`} $warn={cur.owner_only}>
          {cur.owner_only ? t('approvers.ownerOnlyWarn') : cur.designated ? t('approvers.designatedHint') : t('approvers.anyManagerHint')}
        </RowHint>
      </Selector>
    </Row>
  );
};

export default ApproversSection;

const Card = styled.div`
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px;
  padding: 20px 24px; margin-top: 16px;
`;
const CardHead = styled.div` margin-bottom: 12px; `;
const Title = styled.h3` margin: 0 0 4px; font-size: 1rem; font-weight: 700; color: #0F172A; `;
const Desc = styled.p` margin: 0; font-size: 0.8125rem; color: #64748B; line-height: 1.5; `;
const Row = styled.div`
  display: flex; align-items: flex-start; gap: 14px; padding: 10px 0;
  & + & { border-top: 1px solid #F1F5F9; }
  @media (max-width: 640px) { flex-direction: column; align-items: stretch; gap: 8px; }
`;
const Label = styled.div` font-size: 0.8125rem; font-weight: 600; color: #475569; min-width: 140px; padding-top: 8px; `;
const Selector = styled.div` flex: 1; min-width: 0; max-width: 480px; display: flex; flex-direction: column; gap: 6px; `;
const RowHint = styled.div<{ $warn?: boolean }>`
  font-size: 0.75rem; line-height: 1.5; color: ${(p) => (p.$warn ? '#B45309' : '#64748B')};
`;
const Hint = styled.div` font-size: 0.75rem; color: #64748B; margin-top: 8px; `;
const ErrorMsg = styled.div`
  background: #FEE2E2; color: #B91C1C; padding: 8px 12px;
  border-radius: 8px; font-size: 0.75rem;
`;
