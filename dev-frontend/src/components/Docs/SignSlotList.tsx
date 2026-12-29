// 서명 요청 2단계 — 서명 자리마다 서명할 사람 (PostSignatureModal 이 800줄 문턱이라 옮겼다, 2026-12-29)
//   칸마다 «이름을 비우면 어떻게 되는지» 를 그 자리에서 말한다(SignSlotThemInput).
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PlanQSelect, { type PlanQSelectOption } from '../Common/PlanQSelect';
import SignSlotThemInput, { type ContactOption } from './SignSlotThemInput';
import SignRosterInput, { type RosterEntry } from './SignRosterInput';
import { circledNo } from './SignatureField';
import type { DocSignatureField } from '../../utils/signatureFields';

export interface SlotValue { email: string; name: string; userId: number | null }
export type MemberOption = PlanQSelectOption & { userId: number; name: string };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPTY: SlotValue = { email: '', name: '', userId: null };

interface Props {
  fields: DocSignatureField[];
  /** 문서에 «이름» 칸이 있는 서명자 번호 — 비우면 그 칸에 이메일이 찍힌다 */
  nameSlots: Set<number>;
  docNames: string[];
  slotMap: Record<number, SlotValue>;
  rosterMap: Record<number, RosterEntry[]>;
  rosterMax: number;
  contacts: ContactOption[];
  members: MemberOption[];
  onSlot: (slot: number, v: SlotValue) => void;
  onRoster: (slot: number, next: RosterEntry[]) => void;
}

const SignSlotList: React.FC<Props> = ({ fields, nameSlots, docNames, slotMap, rosterMap, rosterMax, contacts, members, onSlot, onRoster }) => {
  const { t } = useTranslation('qdocs');
  return (
    <SlotList data-testid="sign-slot-list">
      {fields.map((f) => {
        if (f.group) return <SignRosterInput key={f.slot} slot={f.slot} label={f.label} entries={rosterMap[f.slot] || []} max={rosterMax} circled={circledNo(f.slot)}
          contacts={contacts} members={members} taken={fields.filter((o) => !o.group).map((o) => slotMap[o.slot]).filter(Boolean)} onChange={(next) => onRoster(f.slot, next)} />;
        const v = slotMap[f.slot] || EMPTY;
        const invalid = f.party === 'them' && !!v.email && !EMAIL_RE.test(v.email.trim());
        const cap = f.label || (f.party === 'us' ? t('sign.partyUs', { defaultValue: '보내는 쪽' }) : t('sign.partyThem', { defaultValue: '받는 쪽' })) as string;
        return (
          <SlotRow key={f.slot} $invalid={invalid}>
            <SlotCap>
              <SlotNo>{f.slot}</SlotNo>
              <SlotParty $us={f.party === 'us'}>{cap}</SlotParty>
            </SlotCap>
            <SlotBody>
              {f.party === 'us' ? (
                <>
                  <PlanQSelect
                    size="sm"
                    options={members}
                    value={members.find((o) => o.userId === v.userId) || null}
                    onChange={(opt) => {
                      const m = opt as MemberOption | null;
                      onSlot(f.slot, { email: '', name: m?.name || '', userId: m?.userId ?? null });
                    }}
                    placeholder={t('sign.pickMember', { defaultValue: '서명할 멤버 선택' }) as string}
                    isSearchable
                  />
                  <SlotNote>{t('sign.usNote', { defaultValue: '보내는 쪽은 메일 없이 앱 안에서 서명합니다(로그인이 본인 확인).' }) as string}</SlotNote>
                </>
              ) : (
                <SignSlotThemInput slot={f.slot} value={v} contacts={contacts} cap={cap} nameInDoc={nameSlots.has(f.slot)} docNames={docNames}
                  onChange={(nv) => onSlot(f.slot, { ...v, ...nv })} />
              )}
            </SlotBody>
          </SlotRow>
        );
      })}
    </SlotList>
  );
};
export default SignSlotList;

const SlotList = styled.div`display:flex;flex-direction:column;gap:8px;`;
const SlotRow = styled.div<{ $invalid: boolean }>`
  display:flex;align-items:flex-start;gap:10px;padding:10px 12px;
  border:1px solid ${p => (p.$invalid ? '#FCA5A5' : '#E2E8F0')};border-radius:10px;background:#fff;
  @media (max-width: 640px) { flex-direction:column;align-items:stretch;gap:6px; }
`;
const SlotCap = styled.div`display:flex;align-items:center;gap:6px;flex-shrink:0;width:120px;padding-top:6px;@media (max-width: 640px) { width:auto; }`;
const SlotNo = styled.span`
  display:inline-flex;align-items:center;justify-content:center;min-width:20px;padding:2px 5px;border-radius:6px;
  background:#F1F5F9;color:#475569;font-size:0.6875rem;font-weight:700;line-height:1.2;
`;
const SlotParty = styled.span<{ $us: boolean }>`
  min-width:0;overflow-wrap:anywhere;font-size:0.75rem;font-weight:700;color:${p => (p.$us ? '#0F766E' : '#475569')};
`;
const SlotBody = styled.div`flex:1;min-width:0;`;
const SlotNote = styled.div`margin-top:4px;font-size:0.6875rem;color:#94A3B8;`;
