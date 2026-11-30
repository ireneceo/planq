// 문서 버튼 블록 고치기 창 — 글자·링크·모양·정렬 (2026-11-30, docs/DOC_PAGE_BLOCKS_DESIGN.md)
//   껍데기는 StandardModal · 알약은 segmentedToggle(차트 창과 같은 부품). 링크 판정은 서버와 같은 safeButtonHref.
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../Common/StandardModal';
import ActionButton from '../Common/ActionButton';
import { SegmentedToggle, SegmentedBtn } from '../Common/segmentedToggle';
import { normalizePageBlock, safeButtonHref, PAGE_LABEL_MAX, PAGE_CSS } from './pageBlockApi';

interface Props {
  open: boolean;
  initial: Record<string, string> | null;
  onClose: () => void;
  onSubmit: (attrs: Record<string, string>) => void;
}

const PageButtonModal: React.FC<Props> = ({ open, initial, onClose, onSubmit }) => {
  const { t } = useTranslation('qdocs');
  const [label, setLabel] = useState('');
  const [href, setHref] = useState('');
  const [variant, setVariant] = useState('solid');
  const [align, setAlign] = useState('left');

  useEffect(() => {
    if (!open) return;
    const a = normalizePageBlock('pqButton', initial || {});
    setLabel(a.label); setHref(a.href); setVariant(a.variant); setAlign(a.align);
  }, [open, initial]);

  const typed = href.trim();
  const safe = safeButtonHref(typed);
  const linkBad = !!typed && !safe;
  const canSave = !!label.trim() && !linkBad;
  const preview = normalizePageBlock('pqButton', { label, href: safe, variant, align });

  return (
    <StandardModal open={open} onClose={onClose} title={t('editor.page.button.modalTitle') as string} size="md"
      footer={(
        <>
          <ActionButton tone="secondary" size="md" onClick={onClose}>{t('editor.page.cancel')}</ActionButton>
          <ActionButton tone="primary" size="md" data-testid="doc-page-button-submit" disabled={!canSave}
            onClick={() => onSubmit(normalizePageBlock('pqButton', { label, href: safe, variant, align }))}>
            {t('editor.page.save')}
          </ActionButton>
        </>
      )}>
      <Field>
        <Label htmlFor="doc-page-button-label">{t('editor.page.button.label')}</Label>
        <Input id="doc-page-button-label" data-testid="doc-page-button-label" value={label} maxLength={PAGE_LABEL_MAX}
          onChange={(e) => setLabel(e.target.value)} />
      </Field>
      <Field>
        <Label htmlFor="doc-page-button-href">{t('editor.page.button.href')}</Label>
        <Input id="doc-page-button-href" data-testid="doc-page-button-href" value={href} inputMode="url" placeholder="https://"
          $bad={linkBad} onChange={(e) => setHref(e.target.value)} />
        <Hint $bad={linkBad}>{linkBad ? t('editor.page.button.hrefBad') : t('editor.page.button.hrefHint')}</Hint>
      </Field>
      <Row>
        <Field>
          <Label as="div">{t('editor.page.button.variant')}</Label>
          <SegmentedToggle>
            {(['solid', 'outline'] as const).map((v) => (
              <SegmentedBtn key={v} type="button" $active={variant === v} onClick={() => setVariant(v)}>{t(`editor.page.button.variant_${v}`)}</SegmentedBtn>
            ))}
          </SegmentedToggle>
        </Field>
        <Field>
          <Label as="div">{t('editor.page.button.align')}</Label>
          <SegmentedToggle>
            {(['left', 'center', 'right'] as const).map((v) => (
              <SegmentedBtn key={v} type="button" $active={align === v} onClick={() => setAlign(v)}>{t(`editor.page.align_${v}`)}</SegmentedBtn>
            ))}
          </SegmentedToggle>
        </Field>
      </Row>
      <Field>
        <Label as="div">{t('editor.page.preview')}</Label>
        <Preview>
          <div data-pq-button="" data-variant={preview.variant} data-align={preview.align}><span>{preview.label || ' '}</span></div>
        </Preview>
      </Field>
    </StandardModal>
  );
};

export default PageButtonModal;

const Row = styled.div`display: flex; gap: 16px; flex-wrap: wrap;`;
const Field = styled.div`display: flex; flex-direction: column; gap: 6px; min-width: 0;`;
const Label = styled.label`font-size: 0.8125rem; font-weight: 600; color: #475569;`;
const Input = styled.input<{ $bad?: boolean }>`
  height: 36px; padding: 0 10px; border-radius: 8px; font-size: 0.875rem;
  border: 1px solid ${(p) => (p.$bad ? '#DC2626' : '#CBD5E1')}; color: #0F172A; background: #fff;
  &:focus { outline: none; border-color: ${(p) => (p.$bad ? '#DC2626' : '#14B8A6')}; }
`;
const Hint = styled.p<{ $bad?: boolean }>`margin: 0; font-size: 0.75rem; color: ${(p) => (p.$bad ? '#DC2626' : '#64748B')};`;
const Preview = styled.div`
  padding: 12px 16px; border: 1px solid #E2E8F0; border-radius: 8px; background: #F8FAFC;
  ${PAGE_CSS}
  & [data-pq-button] { margin: 0; }
`;
