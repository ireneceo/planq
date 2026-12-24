// Q note 요약 칸 껍데기 — 노트 화면(QNotePage) · 글 메모(MemoView) · 공유 링크(PublicQNoteSessionPage) 가 같이 쓴다.
// ★ 2026-12-11 — 공유 링크만 따로 그려 요약 줄바꿈이 사라지고 요점에 점이 두 개 찍혔다(«요약이 엉망»).
//   모양은 여기 한 곳에서만 정한다. 인증·라우터에 기대지 않는다(공개 화면 번들에도 들어간다).
import styled from 'styled-components';
import { parsePipeBlocks } from '../../utils/pipeTable';

// 핵심 요점 목록
export const SummaryPoints = styled.ul<{ $compact?: boolean }>`
  margin: ${(p) => (p.$compact ? '0 0 8px' : '0 0 12px')};
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  li { font-size: 0.8125rem; line-height: 1.6; color: #0F172A; }
`;

// 본문 요약 — 2026-11-16 부터 «■ 절 / - 항목» 평문이라 줄바꿈을 그대로 살린다.
export const SummaryFull = styled.div`
  font-size: 0.8125rem;
  line-height: 1.7;
  color: #334155;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  /* 2026-11-16 — 요약이 결정·할 일·절차·수치 절로 길어졌다. 작은 상자 안 스크롤 대신 바깥 스크롤에 맡긴다. */
`;

// 글 + 표 — «칸 | 칸» 줄이 이어지면 진짜 표로(판정은 utils/pipeTable 한 벌 — 복사·문서 저장도 같은 것). 2026-12-24
const TextPart = styled.div`
  white-space: pre-wrap;
`;
// 폰에서 칸이 많으면 표만 가로로 흘린다(글은 그대로 감긴다)
const TableScroll = styled.div`
  overflow-x: auto;
  max-width: 100%;
`;
const ResultTable = styled.table`
  border-collapse: collapse;
  min-width: 100%;
  font-size: 0.8125rem;
  line-height: 1.5;
  th, td {
    border: 1px solid #E2E8F0;
    padding: 6px 10px;
    text-align: left;
    vertical-align: top;
    white-space: pre-wrap;
  }
  th {
    background: #F8FAFC;
    color: #0F172A;
    font-weight: 600;
  }
`;
const TextStack = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;
export function SummaryText({ text, tableTestId }: { text: string; tableTestId?: string }) {
  return (
    <TextStack>
      {parsePipeBlocks(text).map((b, i) => (b.kind === 'text'
        ? <TextPart key={i}>{b.text.replace(/^\n+|\n+$/g, '')}</TextPart>
        : (
          <TableScroll key={i}>
            <ResultTable data-testid={tableTestId}>
              <thead><tr>{b.header.map((c, k) => <th key={k}>{c}</th>)}</tr></thead>
              <tbody>{b.rows.map((r, ri) => <tr key={ri}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>)}</tbody>
            </ResultTable>
          </TableScroll>
        )))}
    </TextStack>
  );
}

// 서버가 준 요점 값을 줄 목록으로 — 배열 · JSON 배열 글 · 줄바꿈 글(앞의 «· / • / -» 표시는 뗀다) 모두 받는다.
export function toSummaryPoints(raw: unknown): string[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) list = raw;
  else if (typeof raw === 'string') {
    const s = raw.trim();
    if (s.startsWith('[')) {
      try { const j = JSON.parse(s); if (Array.isArray(j)) list = j; } catch { /* 줄 글로 읽는다 */ }
    }
    if (!list.length) list = s.split('\n');
  }
  return list
    .map((x) => String(x ?? '').replace(/^\s*[·•\-–*]\s*/, '').trim())
    .filter(Boolean);
}
