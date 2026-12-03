// 청구서 메일 참조(CC) 편집 창 (2026-12-03 Irene «참조인들 있어야 하면» · Fable 설계 docs/INVOICE_CC_DESIGN.md)
//   칸은 Q mail 받는 사람 칸(RecipientInput) 그대로 — 새로 그리지 않는다. 후보 = 그 고객의 추가 담당자·청구 담당 메일(서버가 줌).
//   ★ 등록 고객이면 고객 칸을 바꾼다 = 그 고객의 모든 청구서 메일(자동 정기청구 포함)에 붙는다 — 창에 그 범위를 적는다(Fable 1).
//   저장은 버튼(명시 저장) — 외부로 나가는 주소라 칩 하나 칠 때마다 저장하지 않는다.
// autosave-exempt: 외부 발송 주소 목록 — 확인 후 [저장] 한 번(입력 중간 값이 발송에 쓰이지 않게)
import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../Common/StandardModal';
import ModalActionButton from '../Common/ModalActionButton';
import RecipientInput from '../../pages/QMail/RecipientInput';
import type { InvoiceCcView } from '../../services/invoices';

interface Props {
  open: boolean;
  onClose: () => void;
  /** 지금 값(서버) — 열 때 다시 읽어 넘긴다 */
  load: () => Promise<InvoiceCcView>;
  save: (cc: string[]) => Promise<InvoiceCcView>;
  onSaved: (view: InvoiceCcView) => void;
}

const split = (s: string) => s.split(/[,;\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function InvoiceCcModal({ open, onClose, load, save, onSaved }: Props) {
  const { t } = useTranslation('qbill');
  const [view, setView] = useState<InvoiceCcView | null>(null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setView(null); setErr(null);
    load().then((v) => { if (alive) { setView(v); setValue(v.cc.join(', ')); } })
      .catch(() => { if (alive) setErr(t('cc.loadFailed', '참조를 불러오지 못했어요') as string); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const list = split(value);
  const max = view?.max ?? 5;
  const bad = list.find((a) => !EMAIL_RE.test(a));
  const tooMany = list.length > max;

  const submit = async () => {
    if (busy || !view || bad || tooMany) return;
    setBusy(true); setErr(null);
    try {
      const v = await save(list);
      onSaved(v);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      setErr((msg === 'cc_invalid'
        ? t('cc.err.invalid', '보낼 수 없는 주소가 있어요(예시·시험용 주소 등)')
        : msg === 'cc_too_many' ? t('cc.err.tooMany', { max, defaultValue: '참조는 {{max}}명까지예요' })
          : msg.startsWith('forbidden') ? t('cc.err.forbidden', '참조를 바꿀 권한이 없어요(청구서·고객 쓰기 권한 필요)')
            : t('cc.err.failed', '저장하지 못했어요. 다시 시도해 주세요')) as string);
    } finally { setBusy(false); }
  };

  const suggestions = (view?.suggestions || []).map((s) => ({ email: s.email, name: s.name }));
  const unused = suggestions.filter((s) => !list.includes(s.email));
  const readOnly = view ? view.can_edit === false : true;

  return (
    <StandardModal open={open} onClose={onClose} size="md" title={t('cc.title', '메일 참조') as string}
      footer={(
        <>
          <ModalActionButton onClick={onClose}>{t('common.cancel', { ns: 'common', defaultValue: '취소' })}</ModalActionButton>
          {!readOnly && (
            <ModalActionButton variant="primary" data-testid="invoice-cc-save" disabled={!view || busy || !!bad || tooMany} onClick={() => void submit()}>
              {busy ? t('cc.saving', '저장 중…') : t('cc.save', '저장')}
            </ModalActionButton>
          )}
        </>
      )}>
      <StandardModal.Body>
        {view && (
          <>
            <Line><Key>{t('cc.to', '받는 사람')}</Key><Val data-testid="invoice-cc-to">{view.to || t('cc.noTo', '없음 — 메일이 나가지 않습니다')}</Val></Line>
            <Scope data-testid="invoice-cc-scope">
              {view.scope === 'client'
                ? t('cc.scopeClient', '이 고객에게 가는 모든 청구서 메일(발송·다시 보내기·결제 독촉·자동 정기청구)에 함께 갑니다.')
                : t('cc.scopeInvoice', '이 청구서 메일(발송·다시 보내기)에만 함께 갑니다.')}
            </Scope>
            <Key as="label">{t('cc.label', { max, defaultValue: '참조 (최대 {{max}}명)' })}</Key>
            {readOnly ? (
              <Val data-testid="invoice-cc-readonly">{view.cc.length ? view.cc.join(', ') : t('cc.none', '없음')}</Val>
            ) : (
              <RecipientInput value={value} onChange={setValue} suggestions={suggestions} data-testid="invoice-cc-input"
                placeholder={t('cc.placeholder', '주소를 입력하고 Enter') as string} />
            )}
            {!readOnly && unused.length > 0 && (
              <Picks data-testid="invoice-cc-suggestions">
                <PickHead>{t('cc.fromContacts', '고객 담당자에서 고르기')}</PickHead>
                {unused.map((s) => (
                  <Pick key={s.email} type="button" disabled={list.length >= max}
                    onClick={() => setValue([...list, s.email].join(', '))}>
                    + {s.name ? `${s.name} · ` : ''}{s.email}
                  </Pick>
                ))}
              </Picks>
            )}
            {bad && <ErrLine role="alert">{t('cc.err.format', { addr: bad, defaultValue: '주소 형식이 아니에요: {{addr}}' })}</ErrLine>}
            {tooMany && <ErrLine role="alert">{t('cc.err.tooMany', { max, defaultValue: '참조는 {{max}}명까지예요' })}</ErrLine>}
          </>
        )}
        {err && <ErrLine role="alert" data-testid="invoice-cc-error">{err}</ErrLine>}
      </StandardModal.Body>
    </StandardModal>
  );
}

const Line = styled.div`display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap;`;
const Key = styled.div`font-size: 0.75rem; font-weight: 600; color: #64748B;`;
const Val = styled.div`font-size: 0.8125rem; color: #0F172A; word-break: break-all;`;
const Scope = styled.div`font-size: 0.8125rem; color: #475569; line-height: 1.5; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 8px 10px;`;
const Picks = styled.div`display: flex; flex-wrap: wrap; gap: 6px; align-items: center;`;
const PickHead = styled.div`width: 100%; font-size: 0.75rem; color: #64748B;`;
const Pick = styled.button`
  height: 32px; padding: 0 10px; border-radius: 16px; border: 1px solid #E2E8F0; background: #fff;
  font-size: 0.75rem; color: #334155; cursor: pointer; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  &:hover:not(:disabled) { background: #F0FDFA; border-color: #99F6E4; }
  &:disabled { opacity: 0.5; cursor: default; }
  @media (max-width: 640px) { height: 40px; }
`;
const ErrLine = styled.div`font-size: 0.8125rem; color: #B91C1C;`;
