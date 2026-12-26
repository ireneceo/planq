// 멤버 한 사람의 월 한도 한 칸 — 빈칸 = 제한 없음 · 0 = 끔. Cue 는 횟수, 녹음은 시간으로 적고 분으로 저장한다.
import React, { useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import AutoSaveField from '../Common/AutoSaveField';
import { setMemberCap, type MemberCapKind } from '../../services/plan';

interface Props { businessId: number; userId: number; kind: MemberCapKind; cap: number | null; onSaved: (cap: number | null) => void }

const toText = (kind: MemberCapKind, cap: number | null) => (cap === null ? '' : String(kind === 'qnote' ? Math.round((cap / 60) * 100) / 100 : cap));

const MemberCapField: React.FC<Props> = ({ businessId, userId, kind, cap, onSaved }) => {
  const { t } = useTranslation('plan');
  const [text, setText] = useState(() => toText(kind, cap));
  const latest = useRef(text);
  const save = async () => {
    const raw = latest.current.trim();
    const n = Number(raw);
    if (raw !== '' && !(Number.isFinite(n) && n >= 0)) throw new Error('invalid_cap');
    const next = raw === '' ? null : Math.round(kind === 'qnote' ? n * 60 : n);
    await setMemberCap(businessId, userId, kind, next);   // 실패는 던진다 — 칸에 ! 가 뜬다
    onSaved(next);
  };
  return (
    <Line>
      <span>{t(`usage.member.cap.${kind}`)}</span>
      <Box>
        <AutoSaveField type="input" onSave={save}>
          <Input
            inputMode="decimal" autoComplete="off" value={text} placeholder={t('usage.member.cap.none') as string}
            data-testid={`member-cap-${kind}-${userId}`}
            onChange={(e) => { const v = e.target.value.replace(kind === 'qnote' ? /[^\d.]/g : /\D/g, ''); latest.current = v; setText(v); }}
          />
        </AutoSaveField>
      </Box>
      <Unit>{t(`usage.member.cap.unit_${kind}`)}</Unit>
    </Line>
  );
};

export default MemberCapField;

const Line = styled.label`display: flex; align-items: center; gap: 8px; font-size: 0.8125rem; color: #334155; & > span:first-child { min-width: 72px; }`;
const Box = styled.div`width: 132px;`;
const Input = styled.input`
  width: 100%; box-sizing: border-box; height: 40px; padding: 0 34px 0 10px; border: 1px solid #CBD5E1; border-radius: 8px; background: #FFFFFF; font-size: 0.875rem; color: #0F172A;
  &::placeholder { color: #64748B; }
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.2); }
  @media (max-width: 640px) { height: 44px; font-size: 1rem; }
`;
const Unit = styled.span`flex-shrink: 0; white-space: nowrap; color: #64748B;`;
