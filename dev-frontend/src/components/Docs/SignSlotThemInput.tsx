// 서명 자리(받는 쪽) 한 칸 — **고르기 또는 직접 입력** (2026-10-05)
//   Irene: *"서명인이 고객일 수도 있는데 왜 추출한 항목에 입력만 하게 해? 선택 또는 직접입력 둘다 되어야 하는 거 아니야?"*
//   서명 자리를 안 쓰는 일반 모드에는 이미 «멤버·고객 검색» 이 있었다 — 같은 목록(contactOptions)을 여기서도 쓴다.
//   고르면 이메일·이름이 채워지고, 아래 칸에서 그대로 고치거나 처음부터 직접 적을 수 있다.
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PlanQSelect, { type PlanQSelectOption } from '../Common/PlanQSelect';
import DocNameChips from './DocNameChips';

export type ContactOption = PlanQSelectOption & { email: string; name: string };
interface Props {
  slot: number;
  value: { email: string; name: string };
  contacts: ContactOption[];
  /** 서명 칸 위에 찍히는 이름표(1단계에서 정한 것 · 없으면 «받는 쪽») */
  cap: string;
  /** 문서에 이 사람의 «이름» 칸이 있는가 — 비우면 그 칸에 이메일이 찍힌다(services/signedDocument nameItemHtml) */
  nameInDoc: boolean;
  docNames: string[];
  onChange: (next: { email: string; name: string }) => void;
}

const SignSlotThemInput: React.FC<Props> = ({ slot, value, contacts, cap, nameInDoc, docNames, onChange }) => {
  const { t } = useTranslation('qdocs');
  const picked = contacts.find(o => o.email.toLowerCase() === value.email.trim().toLowerCase()) || null;
  const name = value.name.trim();
  return (
    <>
      {contacts.length > 0 && (
        <PickWrap data-testid={`sign-slot-pick-${slot}`}>
          <PlanQSelect
            size="sm"
            options={contacts}
            value={picked}
            onChange={(opt) => {
              const o = opt as ContactOption | null;
              onChange(o ? { email: o.email, name: o.name } : { email: '', name: '' });
            }}
            placeholder={t('sign.slotPickPh', { defaultValue: '멤버·고객 검색해 선택 — 또는 아래에 직접 입력' }) as string}
            isClearable
            isSearchable
          />
        </PickWrap>
      )}
      {/* 2026-12-29 Irene «이름 안넣으면 … 그냥 옵션(선택)이더라. 어떻게 되는지 도대체 모르겠어» — 비웠을 때의 결과를 칸 아래에 그대로 적는다 */}
      <Grid>
        <Field>
          <FieldLabel>{t('sign.themEmail', { defaultValue: '서명 링크를 받을 이메일' })}</FieldLabel>
          <Input
            type="email"
            value={value.email}
            onChange={e => onChange({ ...value, email: e.target.value })}
            placeholder="email@example.com"
            autoComplete="off"
            spellCheck={false}
            data-testid={`sign-slot-email-${slot}`}
          />
        </Field>
        <Field>
          <FieldLabel>{t('sign.themName', { defaultValue: '이름' })}</FieldLabel>
          <Input
            type="text"
            value={value.name}
            maxLength={100}
            onChange={e => onChange({ ...value, name: e.target.value })}
            placeholder={t('sign.themNamePh', { defaultValue: '예: 홍길동' }) as string}
            autoComplete="off"
            data-testid={`sign-slot-name-${slot}`}
          />
        </Field>
      </Grid>
      <DocNameChips names={docNames} current={value.name} testid={`sign-slot-names-${slot}`} onPick={(name) => onChange({ ...value, name })} />
      <Result $warn={nameInDoc && !name} data-testid={`sign-slot-name-result-${slot}`}>
        {nameInDoc
          ? (name
            ? t('sign.nameResult.inDoc', { name, defaultValue: '문서의 «이름» 칸에 «{{name}}» 이라고 찍혀요. 메일 인사말에도 쓰여요.' })
            : t('sign.nameResult.inDocEmpty', { defaultValue: '이름을 비우면 문서의 «이름» 칸에 이메일 주소가 찍혀요. 본문에 적힌 이름을 저절로 가져오지는 않아요.' }))
          : (name
            ? t('sign.nameResult.record', { name, cap, defaultValue: '메일 인사말과 서명 기록에 «{{name}}» 이라고 나가요. 서명 칸 위에는 «{{cap}}» 이라고 찍혀요.' })
            : t('sign.nameResult.recordEmpty', { cap, defaultValue: '이름은 비워도 돼요. 메일 인사말에 이름이 빠지고 서명 기록에는 이메일로 남아요. 서명 칸 위에는 «{{cap}}» 이라고 찍히고, 본문에 적힌 이름은 그대로 보여요.' }))}
      </Result>
    </>
  );
};

export default SignSlotThemInput;

const PickWrap = styled.div`margin-bottom: 6px;`;
const Grid = styled.div`
  display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 8px;
  @media (max-width: 640px) { grid-template-columns: minmax(0, 1fr); }
`;
const Field = styled.label`display: flex; flex-direction: column; gap: 4px; min-width: 0;`;
const FieldLabel = styled.span`font-size: 0.75rem; font-weight: 600; color: #334155;`;
const Input = styled.input`
  width: 100%; min-width: 0; height: 36px; padding: 0 10px; border: 1px solid #CBD5E1; border-radius: 8px; background: #fff;
  font-size: 0.8125rem; color: #0F172A;
  &::placeholder { color: #94A3B8; }
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.15); }
  @media (max-width: 640px) { height: 40px; }
`;
const Result = styled.div<{ $warn: boolean }>`
  margin-top: 6px; font-size: 0.75rem; line-height: 1.5; overflow-wrap: anywhere;
  color: ${(p) => (p.$warn ? '#92400E' : '#64748B')};
  ${(p) => (p.$warn ? 'background: #FFFBEB; border-radius: 6px; padding: 6px 8px;' : '')}
`;
