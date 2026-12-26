/** 원 단위 한 칸 — 숫자만 받고, 비움을 허락하면 null 로 넘긴다. onSave 가 있으면 자동 저장(AutoSaveField), 없으면 값만 올린다(마법사). */
import { useRef, useState } from 'react';
import AutoSaveField, { type AutoSaveHandle } from '../../Common/AutoSaveField';
import styled from 'styled-components';
import { useCueT } from '../common';
import { WonBox, WonInput } from './shell';

interface Props {
  id?: string; value: number | null; placeholder?: string; ariaLabel?: string; disabled?: boolean; testId?: string;
  /** 비워도 되나 — false 면 빈칸·0 은 저장하지 않는다(실패 표시) */
  nullable?: boolean;
  onChange?: (v: number | null) => void;
  onSave?: (v: number | null) => Promise<void>;
}

export default function WonField({ id, value, placeholder, ariaLabel, disabled, testId, nullable = true, onChange, onSave }: Props) {
  const { t } = useCueT();
  const [text, setText] = useState(value == null ? '' : String(value));
  const latest = useRef(text);
  const auto = useRef<AutoSaveHandle>(null);   // 입력칸이 상자 안에 있어 AutoSaveField 가 onChange 를 못 감싼다 — 직접 부른다
  const parse = () => (latest.current === '' ? null : Number(latest.current));
  const input = (
    <WonBox>
      <WonInput id={id} inputMode="numeric" autoComplete="off" value={text} placeholder={placeholder} aria-label={ariaLabel} disabled={disabled} data-testid={testId} maxLength={9}
        onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); latest.current = v; setText(v); onChange?.(v === '' ? null : Number(v)); auto.current?.triggerSave(); }} />
      <Unit aria-hidden>{t('set.wonUnit')}</Unit>
    </WonBox>
  );
  if (!onSave) return input;
  return (
    <AutoSaveField ref={auto} type="input" onSave={async () => {
      const v = parse();
      if (!nullable && !v) throw new Error('amount_invalid');   // 던져야 칸에 ! 가 뜬다
      await onSave(v);
    }}>{input}</AutoSaveField>
  );
}
const Unit = styled.span`position: absolute; right: 12px; top: 50%; transform: translateY(-50%); font-size: 0.75rem; color: #64748B; pointer-events: none;`;
