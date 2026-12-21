// Q note «⋯» — PDF·워드 내려받기 · 인쇄 (2026-12-08 · Irene «노트도 문서처럼 다운로드 프린트 기능 다 넣어줘»)
//   문서 상세 ⋯ 메뉴(PostsPage)와 같은 세 항목·같은 아이콘·같은 문구 키를 쓴다. 음성 노트·메모가 이 한 벌을 쓴다.
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import OverflowMenu, { type OverflowItem } from '../Common/OverflowMenu';
import { downloadNote, printNote, type NoteExportInput } from '../../utils/qnoteExportDoc';

interface Props {
  /** 누를 때 조립한다 — 화면이 가진 최신 값(요약·녹취·본문)으로 */
  getInput: () => NoteExportInput;
  businessId?: number | null;
  /** 메뉴 뒤에 붙일 항목(메모의 «삭제» — 머리줄 아이콘 버튼이 4개가 되지 않게 ⋯ 안으로) */
  extraItems?: OverflowItem[];
  /** 메뉴 맨 위에 둘 항목 — 넓은 폭 머리(DetailHead)에 못 선 글자 버튼(메모 «AI 요약»·«업무», 2026-12-21) */
  leadItems?: OverflowItem[];
}

const dlIcon = <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>;
const wordIcon = <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M8 13l1.5 5L12 14l2.5 4L16 13"/></svg>;
const printIcon = <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>;

const NoteExportMenu: React.FC<Props> = ({ getInput, businessId, extraItems = [], leadItems = [] }) => {
  const { t } = useTranslation('qnote');
  const [busy, setBusy] = useState<null | 'pdf' | 'docx' | 'print'>(null);
  const [error, setError] = useState<string | null>(null);

  const run = (kind: 'pdf' | 'docx' | 'print') => {
    if (busy) return;   // 중복 제출 가드
    setBusy(kind); setError(null);
    const input = getInput();
    const p = kind === 'print' ? printNote(input, businessId) : downloadNote(kind, input, businessId);
    void p.catch(() => {
      setError(kind === 'pdf' ? t('export.pdfError', 'PDF 를 만들지 못했어요')
        : kind === 'docx' ? t('export.docxError', '워드 파일을 만들지 못했어요')
          : t('export.printError', '인쇄 화면을 열지 못했어요'));
    }).finally(() => setBusy(null));
  };

  return (
    <>
      {error && <ErrText role="alert" data-testid="qnote-export-error">{error}</ErrText>}
      <OverflowMenu
        label={t('export.more', '더보기') as string}
        data-testid="qnote-more"
        items={[
          ...leadItems,
          { key: 'pdf', dividerBefore: leadItems.length > 0, testId: 'qnote-download-pdf', label: busy === 'pdf' ? t('export.working', '만드는 중…') : t('export.pdf', 'PDF 다운로드'), disabled: !!busy, icon: dlIcon, onClick: () => run('pdf') },
          { key: 'docx', testId: 'qnote-download-docx', label: busy === 'docx' ? t('export.working', '만드는 중…') : t('export.docx', '워드로 내려받기'), disabled: !!busy, icon: wordIcon, onClick: () => run('docx') },
          { key: 'print', testId: 'qnote-print', label: t('export.print', '인쇄'), disabled: !!busy, icon: printIcon, onClick: () => run('print') },
          ...extraItems,
        ]}
      />
    </>
  );
};

const ErrText = styled.span`
  font-size: 0.6875rem;
  color: #B91C1C;
  max-width: 180px;
`;

export default NoteExportMenu;
