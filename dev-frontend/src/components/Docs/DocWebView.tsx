// 문서 «웹페이지로 보기» (2026-11-30, docs/DOC_PAGE_BLOCKS_DESIGN.md)
//   페이지 블록이 든 문서를 넓은 화면 전체로 페이지처럼 읽는다. 저장되는 설정은 없다(보기 모드일 뿐).
//   ★ 편집기 인스턴스가 아니라 postContentToSafeHtml(정화) + 같은 본문 CSS 로 그린다 — 나중에 공개 발행(설계 다)을
//     하면 같은 조각을 그대로 쓴다(Fable 4). 껍데기는 StandardModal full(Esc·포커스·배경 잠금·앱 머리줄 규칙이 이미 있다).
import React, { useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../Common/StandardModal';
import type { OverflowItem } from '../Common/OverflowMenu';
import { postContentToSafeHtml } from '../../utils/postContentHtml';
import { richTextViewCss } from '../../styles/richTextCss';
import { hasPageBlocks } from './pageBlockApi';

/** 문서 ⋯ 메뉴 한 줄 + 판. 페이지 블록이 없는 문서면 메뉴 줄도 없다. */
export function useDocWebView(contentJson: unknown, title: string | undefined): { menuItems: OverflowItem[]; overlay: React.ReactNode } {
  const { t } = useTranslation('qdocs');
  const [open, setOpen] = useState(false);
  const show = hasPageBlocks(contentJson);
  const html = useMemo(() => (open ? postContentToSafeHtml(contentJson) : ''), [open, contentJson]);
  const menuItems: OverflowItem[] = show ? [{
    key: 'webview', testId: 'post-web-view',
    label: t('editor.page.webView') as string,
    icon: (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="2" y="3" width="20" height="18" rx="2" /><line x1="2" y1="8" x2="22" y2="8" /><circle cx="5.5" cy="5.5" r="0.6" fill="currentColor" /><circle cx="8" cy="5.5" r="0.6" fill="currentColor" />
      </svg>
    ),
    onClick: () => setOpen(true),
  }] : [];
  const overlay = open ? (
    <StandardModal open onClose={() => setOpen(false)} size="full" title={title || (t('editor.page.webView') as string)}>
      <StandardModal.Body>
        <Page data-testid="doc-web-view">
          {/* eslint-disable-next-line react/no-danger */}
          <div className="pq-web-body" dangerouslySetInnerHTML={{ __html: html }} />
        </Page>
      </StandardModal.Body>
    </StandardModal>
  ) : null;
  return { menuItems, overlay };
}

const Page = styled.div`
  width: 100%; max-width: 1040px; margin: 0 auto; padding: 8px 0 32px;
  & .pq-web-body { ${richTextViewCss} font-size: 1rem; word-break: keep-all; }
`;
