// 증빙 발행번호 입력 창 — 상세 드로어 안에 있던 것을 빼서 목록·결제 추적이 같이 쓴다(2026-12-15, 모양·문구 그대로)
//   #77 발행 파일 첨부(선택) · #232 드롭 · 열 때마다 칸을 비운다(앞 회차 번호가 다음 회차에 남지 않게).
import { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { isEnterAction } from '../../utils/imeKey';
import { useEscapeStack } from '../../hooks/useEscapeStack';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';

interface Props {
  open: boolean;
  kind: 'tax' | 'cash';
  title: string;
  busy: boolean;
  /** 발행 알림 메일이 갈 주소 — 없으면 알림 칸을 끈 채 이유를 적는다(증빙 탭 창과 같은 규칙 · 외부 발송은 주소를 보이고 고른다) */
  notifyEmail: string | null;
  onClose: () => void;
  onSubmit: (no: string, file: File | null, opts: { date: string; notify: boolean }) => void;
}
const todayYmd = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export default function ReceiptNoModal({ open, kind, title, busy, notifyEmail, onClose, onSubmit }: Props) {
  const { t } = useTranslation('qbill');
  const [no, setNo] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [date, setDate] = useState(todayYmd());
  const [notify, setNotify] = useState(true);   // #217 Irene 결정: 기본 켬(주소가 있을 때만)
  const ref = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEscapeStack(open, onClose);
  useFocusTrap(ref, open);
  useBodyScrollLock(open);
  useEffect(() => { if (open) { setNo(''); setFile(null); setDate(todayYmd()); setNotify(true); } }, [open, title]);
  if (!open) return null;
  const submit = () => { if (no.trim() && date && !busy) onSubmit(no.trim(), file, { date, notify: !!notifyEmail && notify }); };
  return (
    <Backdrop onClick={onClose}>
      <Dialog ref={ref} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title} data-testid="receipt-no-modal">
        <Head>
          <Title>{title}</Title>
          <CloseX type="button" onClick={onClose} aria-label={t('common.close') as string}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </CloseX>
        </Head>
        <Body>
          <Desc>{t('detail.tax.issuePromptDesc')}</Desc>
          <Label htmlFor="receipt-no-input">{kind === 'cash' ? t('detail.tax.cashNo', '현금영수증 번호') : t('detail.tax.issueNo')}</Label>
          <Input id="receipt-no-input" type="text" value={no} onChange={(e) => setNo(e.target.value)}
            placeholder={t('detail.tax.issueNoPh') as string} autoFocus data-testid="receipt-no-input"
            onKeyDown={(e) => { if (isEnterAction(e) && (e.metaKey || e.ctrlKey)) submit(); }} />
          <Label htmlFor="receipt-date-input" style={{ marginTop: 4 }}>{t('taxInvoices.issueModal.date', '발행일')}</Label>
          <Input id="receipt-date-input" type="date" value={date} max={todayYmd()} onChange={(e) => setDate(e.target.value)} data-testid="receipt-date-input" />
          <Label as="div" style={{ marginTop: 12 }}>{t('detail.tax.fileLabel', '발행 파일 첨부 (선택)')}</Label>
          <FileRow $over={over}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer?.files?.[0]; if (f) setFile(f); }}>
            <FileBtn type="button" onClick={() => fileRef.current?.click()}>{t('detail.tax.filePick', '파일 선택')}</FileBtn>
            <FileName>{file ? file.name : t('detail.tax.fileNone', '선택된 파일 없음')}</FileName>
            {file && <FileClear type="button" onClick={() => setFile(null)} aria-label={t('common.clear', '지우기') as string}>×</FileClear>}
            <input ref={fileRef} type="file" accept=".pdf,.jpg,.jpeg,.png" style={{ display: 'none' }}
              onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </FileRow>
          <Hint>{t('detail.tax.fileHint', '첨부하면 고객이 공개 청구서 페이지에서 다운로드할 수 있어요.')}</Hint>
          <NotifyRow>
            <input type="checkbox" id="receipt-notify-input" checked={!!notifyEmail && notify} disabled={!notifyEmail}
              onChange={(e) => setNotify(e.target.checked)} data-testid="receipt-notify-input" />
            <label htmlFor="receipt-notify-input">{t('taxInvoices.issueModal.notifyLabel', '고객에게 발행 알림 메일 보내기')}</label>
          </NotifyRow>
          <Hint>{notifyEmail
            ? t('taxInvoices.issueModal.notifyTo', { email: notifyEmail, defaultValue: '받는 곳: {{email}}' })
            : t('taxInvoices.issueModal.notifyNone', '등록된 수신 주소가 없어 발송할 수 없어요. 고객 정보에 세금계산서 이메일을 등록해 주세요.')}</Hint>
        </Body>
        <Footer>
          <Secondary type="button" onClick={onClose}>{t('common.cancel')}</Secondary>
          <Primary type="button" onClick={submit} disabled={!no.trim() || busy} data-testid="receipt-no-submit">
            {busy ? t('common.issuing') : t('detail.tax.issueAction')}
          </Primary>
        </Footer>
      </Dialog>
    </Backdrop>
  );
}

const Backdrop = styled.div`
  overflow-y: auto;
  position: fixed; inset: var(--pq-popup-top, 0px) 0 0; background: rgba(15, 23, 42, 0.5);
  display: flex; align-items: center; justify-content: center; z-index: 1100; padding: 20px;
`;
const Dialog = styled.div`
  max-height: calc(100vh - 40px);
  background: #fff; border-radius: 12px; max-width: 460px; width: 100%;
  display: flex; flex-direction: column; box-shadow: 0 24px 64px rgba(0, 0, 0, 0.2);
`;
const Head = styled.div`
  display: flex; justify-content: space-between; align-items: center;
  padding: 16px 20px; border-bottom: 1px solid #F1F5F9;
`;
const Title = styled.h3`font-size: 0.9375rem; font-weight: 700; color: #0F172A; margin: 0;`;
const CloseX = styled.button`
  width: 26px; height: 26px; display: inline-flex; align-items: center; justify-content: center;
  background: transparent; border: none; cursor: pointer; color: #64748B; border-radius: 4px;
  &:hover { background: #F1F5F9; }
`;
const Body = styled.div`
  overflow-y: auto; min-height: 0;
  padding: 18px 20px; display: flex; flex-direction: column; gap: 10px;
`;
const Desc = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const Label = styled.label`font-size: 0.6875rem; font-weight: 600; color: #475569;`;
const Input = styled.input`
  width: 100%; padding: 9px 12px; font-size: 0.8125rem; color: #0F172A;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 8px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
`;
const FileRow = styled.div<{ $over?: boolean }>`display: flex; align-items: center; gap: 8px; margin-top: 4px;
  padding: 10px;
  border: 1px dashed ${(p) => (p.$over ? '#14B8A6' : '#CBD5E1')};
  border-radius: 8px;
  background: ${(p) => (p.$over ? '#F0FDFA' : '#F8FAFC')};
  transition: border-color 0.15s, background 0.15s;
`;
const FileBtn = styled.button`
  flex-shrink: 0; padding: 7px 12px; font-size: 0.75rem; font-weight: 600;
  color: #334155; background: #fff; border: 1px solid #E2E8F0; border-radius: 6px; cursor: pointer;
  &:hover { border-color: #14B8A6; color: #0F766E; }
`;
const FileName = styled.span`flex: 1; min-width: 0; font-size: 0.75rem; color: #64748B; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const FileClear = styled.button`
  flex-shrink: 0; width: 22px; height: 22px; border: none; background: transparent;
  color: #94A3B8; font-size: 1rem; cursor: pointer; border-radius: 4px;
  &:hover { background: #F1F5F9; color: #EF4444; }
`;
const Hint = styled.div`font-size: 0.6875rem; color: #94A3B8; line-height: 1.5; margin-top: 4px;`;
const NotifyRow = styled.div`
  display: flex; align-items: center; gap: 8px; margin-top: 8px; font-size: 0.8125rem; color: #334155;
  input { width: 16px; height: 16px; accent-color: #14B8A6; }
  input:disabled + label { color: #94A3B8; }
`;
const Footer = styled.div`
  display: flex; justify-content: flex-end; gap: 8px; padding: 12px 20px;
  border-top: 1px solid #F1F5F9;
`;
const Primary = styled.button`
  padding: 8px 16px; font-size: 0.8125rem; font-weight: 700; color: #fff; background: #14B8A6;
  border: none; border-radius: 6px; cursor: pointer;
  &:hover:not(:disabled) { background: #0D9488; }
  &:disabled { background: #CBD5E1; cursor: not-allowed; }
`;
const Secondary = styled.button`
  padding: 8px 14px; font-size: 0.8125rem; font-weight: 600; color: #334155;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 6px; cursor: pointer;
  &:hover { background: #F8FAFC; }
`;
