// 영상 공방 우측 패널들이 같이 쓰는 입력 모양 — 급여 PersonCreateDrawer 와 같은 값(새 규격 아님).
import styled from 'styled-components';

export const Form = styled.div`display: flex; flex-direction: column; gap: 14px;`;
export const Field = styled.div`display: flex; flex-direction: column; gap: 6px;`;
export const Label = styled.label`font-size: 0.75rem; font-weight: 600; color: #475569;`;
export const Input = styled.input`
  height: 36px; padding: 0 12px; border: 1px solid #E2E8F0; border-radius: 6px; font-size: 0.875rem; font-family: inherit; color: #0F172A;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 2px rgba(20, 184, 166, 0.15); }
`;
export const TextArea = styled.textarea`
  min-height: 120px; padding: 10px 12px; border: 1px solid #E2E8F0; border-radius: 6px; font-size: 0.875rem; font-family: inherit; color: #0F172A;
  line-height: 1.6; resize: vertical;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 2px rgba(20, 184, 166, 0.15); }
`;
export const Hint = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
export const Err = styled.div`font-size: 0.8125rem; color: #BE123C;`;
export const CheckRow = styled.label`display: inline-flex; align-items: center; gap: 6px; font-size: 0.8125rem; color: #0F172A; cursor: pointer; min-height: 32px;`;
export const Inline = styled.div`display: flex; flex-wrap: wrap; gap: 4px 16px; align-items: center;`;
export const SecondaryBtn = styled.button`
  height: 36px; padding: 0 14px; border-radius: 6px; border: 1px solid #E2E8F0; background: #fff; font-size: 0.8125rem; color: #0F172A; cursor: pointer;
  &:hover:not(:disabled) { border-color: #14B8A6; }
  &:disabled { opacity: 0.5; cursor: default; }
`;
export const PrimaryBtn = styled.button`
  height: 36px; padding: 0 14px; border-radius: 6px; border: 0; background: #14B8A6; color: #fff; font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { background: #0D9488; }
  &:disabled { opacity: 0.5; cursor: default; }
`;
export const DangerBtn = styled(SecondaryBtn)`color: #BE123C; &:hover:not(:disabled) { border-color: #FDA4AF; }`;
