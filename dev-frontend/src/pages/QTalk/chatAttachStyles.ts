// Q talk 메시지 첨부 줄 모양 — ChatPanel 에서 옮김(2026-12-14 · god-file 래칫, 값은 그대로).
import styled from 'styled-components';

export const AttachRow = styled.div`
  display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px;
`;
export const AttachImageBtn = styled.button`
  display: block; max-width: 220px; border-radius: 8px; overflow: hidden;
  padding: 0; background: transparent; border: none; cursor: zoom-in; font-family: inherit;
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;
export const AttachImage = styled.img`
  display: block; max-width: 220px; max-height: 200px; border-radius: 8px;
  border: 1px solid #E2E8F0; background: #F8FAFC;
`;
export const AttachFileLink = styled.a`
  display: inline-flex; align-items: center; gap: 8px; padding: 6px 10px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px;
  text-decoration: none; color: #0F172A; font-size: 0.75rem; max-width: 260px;
  &:hover { background: #F0FDFA; border-color: #14B8A6; }
`;
// ★ 2026-12-05 — 칩 안에서 눌리지 않게(flex-shrink 0) + 좌우 여백. 이름이 긴 파일이면 이 칸이 19px 로 눌려
//   «PDF» 글자가 테두리에 붙었다(Irene «pdf 글자 주위에 좌우여백이 없이 바로 붙어있어»). 4글자(DOCX·HWPX)도 같은 여백.
export const AttachIcon = styled.span`
  display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; box-sizing: border-box;
  min-width: 28px; height: 28px; padding: 0 4px; background: #14B8A6; color: #FFFFFF;
  border-radius: 6px; font-size: 0.5625rem; font-weight: 800; letter-spacing: 0.3px;
`;
export const AttachName = styled.span`font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 160px;`;
export const AttachSize = styled.span`color: #94A3B8; font-size: 0.625rem;`;
export const AttachDl = styled.span`
  display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
  width: 28px; aspect-ratio: 1; margin-left: 2px; border-radius: 6px; color: #64748B; cursor: pointer;
  &:hover { background: #E2E8F0; color: #0F766E; }
  svg { width: 14px; }
`;
export const AttachAllWrap = styled.div`flex-basis: 100%;`;
