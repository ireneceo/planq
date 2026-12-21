// 세팅 초안(/setup) 모양 — 전체 화면 틀(Page·TopBar·Brand·TopBtn)은 «시작하기»(/welcome) 와 한 벌(welcomeShell).
//   그 안의 카드·칩·버튼 값도 /welcome 과 같은 값이다(새 디자인 아님).
import styled from 'styled-components';

export { Page, TopBar, Brand, TopBtn } from './welcomeShell';
export const StepText = styled.span`font-size: 0.8125rem; font-weight: 600; color: #64748B;`;
export const Main = styled.main`
  max-width: 640px; margin: 0 auto; padding: 28px 16px calc(96px + var(--pq-safe-bottom, 0px));
  display: flex; flex-direction: column; gap: 16px;
`;
export const Title = styled.h1`font-size: 1.375rem; font-weight: 800; color: #0F172A; margin: 0;`;
export const Sub = styled.p`font-size: 0.875rem; color: #475569; margin: -8px 0 4px; line-height: 1.6;`;
export const Card = styled.section`
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 14px; padding: 18px;
  display: flex; flex-direction: column; gap: 10px; min-width: 0;
`;
export const CardTitle = styled.h2`font-size: 1rem; font-weight: 700; color: #0F172A; margin: 0 0 2px;`;
export const FieldLabel = styled.div`font-size: 0.8125rem; font-weight: 600; color: #334155;`;
export const Chips = styled.div`display: flex; flex-wrap: wrap; gap: 8px;`;
export const Chip = styled.button<{ $on: boolean }>`
  min-height: 36px; padding: 0 14px; border-radius: 999px; font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  border: 1px solid ${(p) => (p.$on ? '#14B8A6' : '#E2E8F0')};
  background: ${(p) => (p.$on ? '#F0FDFA' : '#FFFFFF')};
  color: ${(p) => (p.$on ? '#0F766E' : '#334155')};
  &:hover:not(:disabled) { border-color: #14B8A6; }
  &:disabled { opacity: 0.45; cursor: not-allowed; }
`;
export const TextInput = styled.input`
  width: 100%; box-sizing: border-box; padding: 0 12px; font-size: 0.875rem; min-height: 40px;
  border: 1px solid #CBD5E1; border-radius: 8px; color: #0F172A; outline: none; background: #FFFFFF;
  &:focus { border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.18); }
`;
export const TextArea = styled.textarea`
  width: 100%; box-sizing: border-box; padding: 10px 12px; font-size: 0.875rem; min-height: 110px; resize: vertical;
  border: 1px solid #CBD5E1; border-radius: 8px; color: #0F172A; outline: none; font-family: inherit; line-height: 1.6;
  &:focus { border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.18); }
`;
export const Row = styled.div`display: flex; gap: 8px; align-items: center; & > input { flex: 1; min-width: 0; }`;
export const Actions = styled.div`
  display: flex; justify-content: flex-end; align-items: center; gap: 8px; flex-wrap: wrap;
`;
export const PrimaryBtn = styled.button`
  flex-shrink: 0; padding: 0 16px; min-height: 40px; font-size: 0.8125rem; font-weight: 700; color: #FFFFFF;
  background: #0D9488; border: none; border-radius: 8px; cursor: pointer;
  &:hover:not(:disabled) { background: #0F766E; } &:disabled { background: #CBD5E1; cursor: not-allowed; }
`;
export const SecondaryBtn = styled.button`
  padding: 0 14px; min-height: 40px; font-size: 0.8125rem; font-weight: 600; color: #334155;
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px; cursor: pointer;
  &:hover:not(:disabled) { background: #F8FAFC; } &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
export const LinkBtn = styled.a`
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  min-height: 44px; padding: 0 14px; border: 1px solid #E2E8F0; border-radius: 10px;
  font-size: 0.875rem; font-weight: 600; color: #0F172A; text-decoration: none; background: #FFFFFF;
  &:hover { border-color: #14B8A6; background: #F0FDFA; }
  &::after { content: '›'; color: #94A3B8; font-size: 1.1rem; }
`;
export const ErrText = styled.div`font-size: 0.8125rem; color: #DC2626;`;
export const OkText = styled.div`font-size: 0.8125rem; color: #0F766E;`;
export const Hint = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
export const Notice = styled.p`
  margin: 0; font-size: 0.8125rem; line-height: 1.6; color: #334155;
  background: #F1F5F9; border-radius: 8px; padding: 10px 12px;
`;

// 미리보기 줄
export const ItemRow = styled.div<{ $dim: boolean }>`
  display: flex; align-items: flex-start; gap: 10px; padding: 8px 0; border-top: 1px solid #F1F5F9;
  opacity: ${(p) => (p.$dim ? 0.55 : 1)};
  &:first-of-type { border-top: none; }
`;
export const ItemCheck = styled.input`
  margin: 4px 0 0; flex-shrink: 0; accent-color: #0D9488; cursor: pointer;
  &:disabled { cursor: not-allowed; }
`;
export const ItemMain = styled.div<{ $indent: boolean }>`
  flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px;
  padding-left: ${(p) => (p.$indent ? '18px' : '0')};
`;
export const ItemLabel = styled.label`
  font-size: 0.875rem; color: #0F172A; line-height: 1.5; overflow-wrap: anywhere; cursor: pointer;
`;
export const NameBtn = styled.button`
  align-self: flex-start; max-width: 100%; text-align: left; font-size: 0.875rem; color: #0F172A; line-height: 1.5;
  background: none; border: none; padding: 0; cursor: text; overflow-wrap: anywhere;
  border-bottom: 1px dashed #94A3B8;
  &:hover { border-bottom-color: #14B8A6; }
`;
export const Tags = styled.div`display: flex; flex-wrap: wrap; gap: 4px;`;
export const Tag = styled.span<{ $tone?: 'grey' | 'amber' }>`
  font-size: 0.6875rem; font-weight: 700; border-radius: 999px; padding: 1px 8px;
  color: ${(p) => (p.$tone === 'amber' ? '#92400E' : '#475569')};
  background: ${(p) => (p.$tone === 'amber' ? '#FFFBEB' : '#F1F5F9')};
  border: 1px solid ${(p) => (p.$tone === 'amber' ? '#FDE68A' : '#E2E8F0')};
`;
export const ItemNote = styled.div`font-size: 0.75rem; color: #9A3412; line-height: 1.5;`;

// 초대 줄
export const InviteRow = styled.div`
  display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr); gap: 8px; align-items: center;
  padding: 8px 0; border-top: 1px solid #F1F5F9;
  &:first-of-type { border-top: none; }
  @media (max-width: 640px) { grid-template-columns: 1fr 1fr; & > :first-child { grid-column: 1 / -1; } }
`;
export const Email = styled.div`font-size: 0.875rem; color: #0F172A; overflow-wrap: anywhere;`;
