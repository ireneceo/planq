// Q mail 목록 한 행의 «표시 + 버튼» 줄 (2026-12-10, Irene «버튼이 많이 생기면서 태그가 좌측으로 밀리고 … 가능하면 한 줄로,
// 버튼이 많아서 태그가 밀리면 위에 있는 표시 옆으로 붙여서 윗줄로»).
//
// 규칙: 상태 표시(⚠ 자동업무·답변 필요·문의·규칙으로 자동 분류됨·n일 경과 …)는 **한 묶음**(RowTags)이고
//       버튼은 **다른 묶음**(RowActions)이다. 둘을 감싼 줄(RowMeta)이 flex-wrap 이라
//   - 다 들어가면 한 줄: 표시 왼쪽 · 버튼 오른쪽
//   - 안 들어가면 버튼 묶음만 통째로 아랫줄 오른쪽으로 — 표시는 표시끼리 윗줄에 모여 있다.
// 여태는 표시가 줄마다 흩어져(규칙 배지 한 줄, ⚠ 표시는 버튼 줄 안) 버튼이 늘면 ⚠ 표시가 찌그러지거나 밀렸다.
import styled from 'styled-components';

export const RowMeta = styled.div`
  display: flex; flex-wrap: wrap; align-items: center;
  column-gap: 8px; row-gap: 6px; margin-top: 6px; min-width: 0;
`;

/* 표시 묶음 — 안의 배지들은 원래 «행에 따로 서는» 모양(margin-top·align-self·margin-right:auto)을 갖고 있어 여기서 다 지운다. */
export const RowTags = styled.div`
  display: flex; flex-wrap: wrap; align-items: center; gap: 4px;
  flex: 0 1 auto; min-width: 0;
  && > * { margin: 0; align-self: center; white-space: nowrap; max-width: 100%; }
`;

/* 버튼 묶음 — 쪼개지지 않고 늘 오른쪽. 줄이 모자라면 통째로 다음 줄(오른쪽)으로 내려간다. */
export const RowActions = styled.div`
  display: flex; align-items: center; gap: 6px; flex: 0 0 auto;
  margin-left: auto; min-height: 24px;
  && > * { margin: 0; }
`;
