/** Cue 에이전트 설정 화면 조각 — 마법사·쓸 사람·사용량·기록이 같이 쓰는 껍데기(값은 설정 화면의 카드·입력칸 그대로). */
import styled from 'styled-components';

export const Card = styled.section`
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px; padding: 20px; margin-bottom: 16px;
  @media (max-width: 640px) { padding: 16px; }
`;
export const H = styled.h2`margin: 0 0 4px; font-size: 1rem; font-weight: 700; color: #0F172A;`;
export const Desc = styled.p`margin: 0 0 16px; font-size: 0.8125rem; line-height: 1.6; color: #64748B;`;
export const Err = styled.div`margin-top: 8px; font-size: 0.8125rem; color: #B91C1C;`;
export const Hint = styled.div`font-size: 0.75rem; line-height: 1.5; color: #64748B;`;
export const Rows = styled.ul`list-style: none; margin: 0; padding: 0; border-top: 1px solid #F1F5F9;`;
export const Row = styled.li`display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 8px 0; border-bottom: 1px solid #F1F5F9; flex-wrap: wrap;`;
export const Who = styled.div`flex: 1 1 160px; min-width: 0; font-size: 0.875rem; font-weight: 600; color: #0F172A; overflow-wrap: anywhere;`;
export const Tag = styled.span`display: inline-flex; margin-left: 6px; padding: 2px 8px; border-radius: 999px; background: #FFFBEB; border: 1px solid #FDE68A; color: #92400E; font-size: 0.6875rem; font-weight: 600; vertical-align: middle;`;
export const Field = styled.div`display: flex; flex-direction: column; gap: 4px; margin-bottom: 16px; max-width: 320px;`;
export const Label = styled.label`font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
export const WonBox = styled.div`position: relative; width: 100%;`;
export const WonInput = styled.input`
  width: 100%; box-sizing: border-box; height: 40px; padding: 0 44px 0 12px; border: 1px solid #CBD5E1; border-radius: 8px; background: #FFFFFF; font-size: 0.875rem; color: #0F172A; font-variant-numeric: tabular-nums;
  &::placeholder { color: #64748B; }
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.15); }
  &:disabled { background: #F8FAFC; color: #94A3B8; }
  @media (max-width: 640px) { height: 44px; font-size: 1rem; }
`;
export const Choice = styled.label<{ $on: boolean; $off?: boolean }>`
  display: flex; align-items: flex-start; gap: 10px; padding: 12px 14px; margin-bottom: 8px; border-radius: 10px;
  border: 1px solid ${(p) => (p.$on ? '#14B8A6' : '#E2E8F0')}; background: ${(p) => (p.$on ? '#F0FDFA' : p.$off ? '#F8FAFC' : '#FFFFFF')};
  cursor: ${(p) => (p.$off ? 'not-allowed' : 'pointer')};
  > input { accent-color: #14B8A6; margin: 3px 0 0; flex-shrink: 0; }
  > span { min-width: 0; display: flex; flex-direction: column; gap: 2px; font-size: 0.875rem; font-weight: 600; color: ${(p) => (p.$off ? '#64748B' : '#0F172A')}; }
`;
export const Bar = styled.div`height: 8px; border-radius: 999px; background: #E2E8F0; overflow: hidden; margin: 10px 0 8px;`;
export const Fill = styled.div<{ $pct: number }>`height: 100%; width: ${(p) => p.$pct}%; background: ${(p) => (p.$pct >= 100 ? '#E11D48' : p.$pct >= 80 ? '#F59E0B' : '#14B8A6')};`;
