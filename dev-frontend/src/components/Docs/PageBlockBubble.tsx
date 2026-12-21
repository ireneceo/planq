// 페이지 블록 도구줄 — 커서가 구역·단·카드 안이거나 버튼·여백을 골랐을 때 (2026-11-30, docs/DOC_PAGE_BLOCKS_DESIGN.md)
//   표 메뉴(TableBubbleMenu)와 같은 모양: 블록 왼쪽 위 모서리에 손잡이 [블록 이름 ⋯] → 누르면 어두운 도구줄.
//   표 손잡이는 오른쪽 위라 같은 블록 안 표와 겹치지 않는다. 글자를 치면 다시 접는다.
//   [위에 줄][아래에 줄] 은 상자에서 나가는 길이다(폰은 Gapcursor 를 못 쓴다 — Fable 5).
import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import type { Editor } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import {
  findPageTarget, setPageAttrs, setColumnsRatio, movePageBlock, insertLineBeside, unwrapPageBlock, deletePageBlock,
} from './PageBlocks';
import { PAGE_TONES, PAGE_RATIOS, PAGE_SIZES } from './pageBlockApi';

// 색 고르기 칸에 보이는 바탕색(실제 모양은 PAGE_CSS — 같은 값)
const SWATCH: Record<string, string> = {
  none: '#FFFFFF', gray: '#F1F5F9', mint: '#CCFBF1', blue: '#DBEAFE', amber: '#FEF3C7', rose: '#FFE4E6', ink: '#0F172A',
};

// ★ BubbleMenu 에 주는 함수·옵션은 **렌더마다 같은 것**이어야 한다(2026-12-21).
//   tiptap BubbleMenu 는 shouldShow·options·getReferencedVirtualElement 가 바뀔 때마다 트랜잭션을 하나 쏜다.
//   이 컴포넌트는 트랜잭션마다 다시 그리므로(force) 새 함수를 주면 «그림 → 트랜잭션 → 그림» 이 끝없이 돈다.
//   평소엔 효과 사이클이라 CPU 만 먹다가, 동기 갱신(폰 뒤로 가기 popstate)과 겹치면 React #185 로 문서 화면이 죽었다
//   (편집 중 «크게 쓰기» 를 끄면 = 히스토리 한 칸을 걷으면 재현).
const PAGE_MENU_OPTIONS = { placement: 'top-start', offset: 6, flip: false, shift: { padding: 8 } } as const;
const pageMenuShouldShow = ({ editor: ed }: { editor: Editor }) => !!findPageTarget(ed.state);

const PageBlockBubble: React.FC<{ editor: Editor; onEditButton: (pos: number, attrs: Record<string, string>) => void }> = ({ editor, onEditButton }) => {
  const { t } = useTranslation('qdocs');
  const [open, setOpen] = useState(false);
  const [, force] = useState(0);
  useEffect(() => {
    const onSel = () => { if (!findPageTarget(editor.state)) setOpen(false); force((x) => x + 1); };
    editor.on('selectionUpdate', onSel);
    editor.on('transaction', onSel);
    return () => { editor.off('selectionUpdate', onSel); editor.off('transaction', onSel); };
  }, [editor]);
  useEffect(() => {
    if (editor.isDestroyed) return;
    const id = requestAnimationFrame(() => {
      if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta('pqPageMenu', 'updatePosition'));
    });
    return () => cancelAnimationFrame(id);
  }, [editor, open]);
  useEffect(() => {
    if (!open) return;
    const dom = editor.view.dom;
    const onKey = (e: KeyboardEvent) => { if (!e.metaKey && !e.ctrlKey) setOpen(false); };
    dom.addEventListener('keydown', onKey);
    return () => dom.removeEventListener('keydown', onKey);
  }, [editor, open]);

  const anchor = useCallback(() => blockAnchor(editor), [editor]);
  const target = findPageTarget(editor.state);
  const run = (fn: () => void) => (e: React.MouseEvent) => { e.preventDefault(); fn(); editor.commands.focus(); };
  const st = () => editor.state;
  const dp = (tr: Parameters<typeof editor.view.dispatch>[0]) => editor.view.dispatch(tr);
  const name = target ? t(`editor.page.name.${target.type}`) : '';
  const isContainer = !!target && !target.node.isAtom;

  return (
    <BubbleMenu className="pq-editor-bubble" editor={editor} pluginKey="pqPageMenu"
      shouldShow={pageMenuShouldShow}
      getReferencedVirtualElement={anchor}
      options={PAGE_MENU_OPTIONS}>
      {!target ? null : !open ? (
        <Handle type="button" data-testid="doc-page-menu-open" title={t('editor.page.menuOpen') as string}
          onMouseDown={(e) => { e.preventDefault(); setOpen(true); }}>
          {name} ⋯
        </Handle>
      ) : (
        <Bar data-testid="doc-page-menu" role="toolbar" aria-label={name as string}>
          <BarName>{name}</BarName>
          {(target.type === 'pqSection' || target.type === 'pqCard') && (
            <Group>
              {PAGE_TONES.map((tone) => (
                <Swatch key={tone} type="button" $c={SWATCH[tone]} $on={target.node.attrs.tone === tone}
                  data-testid={`doc-page-tone-${tone}`} title={t(`editor.page.tone.${tone}`) as string} aria-label={t(`editor.page.tone.${tone}`) as string}
                  onMouseDown={run(() => setPageAttrs(st(), dp, target, { tone }))} />
              ))}
            </Group>
          )}
          {target.type === 'pqSection' && (
            <Group>
              {PAGE_SIZES.map((pad) => (
                <Btn key={pad} type="button" $on={target.node.attrs.pad === pad} title={t('editor.page.padTitle') as string}
                  onMouseDown={run(() => setPageAttrs(st(), dp, target, { pad }))}>{t(`editor.page.size_${pad}`)}</Btn>
              ))}
            </Group>
          )}
          {target.type === 'pqColumns' && (
            <Group>
              {PAGE_RATIOS.map((ratio) => (
                <Btn key={ratio} type="button" $on={target.node.attrs.ratio === ratio} data-testid={`doc-page-ratio-${ratio.replace(/:/g, '-')}`}
                  title={t('editor.page.ratioTitle') as string}
                  onMouseDown={run(() => setColumnsRatio(st(), dp, target, ratio))}>{ratio}</Btn>
              ))}
            </Group>
          )}
          {target.type === 'pqSpacer' && (
            <Group>
              {PAGE_SIZES.map((size) => (
                <Btn key={size} type="button" $on={target.node.attrs.size === size}
                  onMouseDown={run(() => setPageAttrs(st(), dp, target, { size }))}>{t(`editor.page.size_${size}`)}</Btn>
              ))}
            </Group>
          )}
          {target.type === 'pqButton' && (
            <Group>
              <Btn type="button" data-testid="doc-page-button-edit-bar"
                onMouseDown={(e) => { e.preventDefault(); onEditButton(target.pos, target.node.attrs as Record<string, string>); }}>
                {t('editor.page.button.edit')}
              </Btn>
            </Group>
          )}
          <Sep />
          <Group>
            <Btn type="button" title={t('editor.page.moveUp') as string} aria-label={t('editor.page.moveUp') as string}
              onMouseDown={run(() => movePageBlock(st(), dp, target, -1))}>↑</Btn>
            <Btn type="button" title={t('editor.page.moveDown') as string} aria-label={t('editor.page.moveDown') as string}
              onMouseDown={run(() => movePageBlock(st(), dp, target, 1))}>↓</Btn>
            <Btn type="button" data-testid="doc-page-line-before" onMouseDown={run(() => insertLineBeside(st(), dp, target, 'before'))}>{t('editor.page.lineBefore')}</Btn>
            <Btn type="button" data-testid="doc-page-line-after" onMouseDown={run(() => insertLineBeside(st(), dp, target, 'after'))}>{t('editor.page.lineAfter')}</Btn>
          </Group>
          <Sep />
          <Group>
            {isContainer && (
              <Btn type="button" data-testid="doc-page-unwrap" title={t('editor.page.unwrapTitle') as string}
                onMouseDown={run(() => { unwrapPageBlock(st(), dp, target); setOpen(false); })}>{t('editor.page.unwrap')}</Btn>
            )}
            <Btn type="button" $danger data-testid="doc-page-delete"
              onMouseDown={run(() => { deletePageBlock(st(), dp, target); setOpen(false); })}>{t('editor.page.delete')}</Btn>
          </Group>
        </Bar>
      )}
    </BubbleMenu>
  );
};

export default PageBlockBubble;

/** 블록 왼쪽 위 모서리(편집기 sticky 도구줄 아래로 숨었으면 도구줄 바로 아래) */
function blockAnchor(editor: Editor) {
  const target = findPageTarget(editor.state);
  if (!target) return null;
  const el = editor.view.nodeDOM(target.pos) as HTMLElement | null;
  if (!el?.getBoundingClientRect) return null;
  return {
    getBoundingClientRect: () => {
      const r = el.getBoundingClientRect();
      const head = el.closest('[data-pq-editor-wrap]')?.querySelector('[data-pq-editor-head]')?.getBoundingClientRect();
      const limit = Math.max(head ? head.bottom : 0, 0) + 34;
      const top = r.top < limit ? Math.min(limit, r.bottom) : r.top;
      return { x: r.left, y: top, left: r.left, right: r.left, top, bottom: top, width: 0, height: 0 } as DOMRect;
    },
  };
}

const Handle = styled.button`
  display: inline-flex; align-items: center; gap: 4px;
  height: 32px; padding: 0 10px; border-radius: 6px;
  border: 1px solid #CBD5E1; background: #FFF; color: #475569;
  font-size: 0.6875rem; font-weight: 700; cursor: pointer; white-space: nowrap;
  box-shadow: 0 2px 6px rgba(15,23,42,0.12);
  &:hover { background: #F1F5F9; color: #0F172A; }
`;
const Bar = styled.div`
  display: inline-flex; align-items: center; gap: 4px; padding: 4px;
  background: #0F172A; border-radius: 8px; box-shadow: 0 4px 12px rgba(15,23,42,0.25);
  max-width: calc(100vw - 16px); flex-wrap: wrap;
`;
const BarName = styled.span`padding: 0 6px; font-size: 0.6875rem; font-weight: 700; color: #94A3B8; white-space: nowrap;`;
const Group = styled.div`display: inline-flex; align-items: center; gap: 2px;`;
const Sep = styled.div`width: 1px; align-self: stretch; background: #334155; margin: 6px 2px;`;
const Btn = styled.button<{ $danger?: boolean; $on?: boolean }>`
  border: none; min-height: 32px;
  background: ${(p) => (p.$on ? '#334155' : 'transparent')};
  color: ${(p) => (p.$danger ? '#FCA5A5' : '#E2E8F0')};
  padding: 4px 8px; border-radius: 5px;
  font-size: 0.6875rem; font-weight: 700; cursor: pointer; white-space: nowrap;
  &:hover { background: ${(p) => (p.$danger ? '#7F1D1D' : '#334155')}; color: #FFF; }
`;
const Swatch = styled.button<{ $c: string; $on: boolean }>`
  /* 누르는 칸은 32(토큰) · 색 동그라미는 안쪽 5px 들인 ::before */
  position: relative; width: 32px; height: 32px; border: none; border-radius: 50%; cursor: pointer; padding: 0; background: transparent;
  &::before {
    content: ''; position: absolute; inset: 5px; border-radius: 50%; background: ${(p) => p.$c};
    border: 2px solid ${(p) => (p.$on ? '#5EEAD4' : '#475569')};
  }
  &:hover::before { border-color: #94A3B8; }
`;
