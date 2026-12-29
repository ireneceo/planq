// «문서에서 찾은 이름» 단추 줄 — 서명 요청 창 1단계(서명 칸 위 이름)·2단계(서명할 사람 이름)가 같이 쓴다 (2026-12-29)
//   누를 때만 들어간다. 이미 그 이름이면 그 단추는 빠진다.
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

const DocNameChips: React.FC<{ names: string[]; current: string; onPick: (name: string) => void; testid: string }> = ({ names, current, onPick, testid }) => {
  const { t } = useTranslation('qdocs');
  const rest = names.filter((n) => n !== current.trim());
  if (!rest.length) return null;
  return (
    <Row data-testid={testid}>
      <span>{t('sign.docNames', { defaultValue: '문서에서 찾은 이름 — 누르면 들어가요' })}</span>
      {rest.map((n) => <Chip key={n} type="button" onClick={() => onPick(n)}>{n}</Chip>)}
    </Row>
  );
};
export default DocNameChips;

const Row = styled.div`
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 6px;
  font-size: 0.75rem; color: #64748B; line-height: 1.5;
`;
const Chip = styled.button`
  max-width: 100%; min-height: 28px; padding: 3px 10px; border: 1px solid #99F6E4; border-radius: 999px; background: #F0FDFA; color: #0F766E;
  font-size: 0.75rem; font-weight: 600; cursor: pointer; overflow-wrap: anywhere; text-align: left;
  &:hover { background: #CCFBF1; }
  &:focus-visible { outline: 2px solid #0D9488; outline-offset: 2px; }
  @media (max-width: 640px) { min-height: 36px; }
`;
