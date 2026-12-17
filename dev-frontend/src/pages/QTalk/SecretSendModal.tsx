// 채팅 «비밀값 보내기» 창 (2026-12-17 · docs/CHAT_SECRET_MESSAGE_DESIGN.md · Fable DESIGN-FIX)
//
// 값은 서버 금고에 암호화해 두고, 메시지에는 «🔒 비밀값 · 눌러서 보기» 조각만 남는다.
// ★ 설명 칸은 모두에게 보인다 — 비밀처럼 보이면 보내지 않는다(서버도 같은 규칙 label_looks_secret · FIX 9).
// ★ 값은 입력 초안(localStorage)에 넣지 않는다 — 이 창의 state 에만 있고 닫으면 버린다(FIX 10).
// ★ 고객이 들을 수 있는 방이면 «누가 열 수 있나» 를 꼭 고른다(고객 포함 / 직원만 = 내부 메모 · FIX 3). 기본값을 두지 않는다.
import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../../components/Common/StandardModal';
import { ModalButton as Button } from '../../components/UI/Modal';
import secretPatterns from '../../../../dev-backend/utils/secretPatterns.js';
import { sendSecretMessage, type ApiMessage } from '../../services/qtalk';

interface Props {
  open: boolean;
  onClose: () => void;
  businessId: number;
  conversationId: number;
  /** 안내창에서 넘어왔으면 그 글 — 설명·값을 미리 나눈다 */
  initialText?: string;
  /** 직원(대표·관리자·멤버) 인가 — 고객은 내부 메모를 못 쓴다 */
  staff: boolean;
  /** 고객이 이 방 글을 볼 수 있나(고객 방·고객 연결) — 직원이면 «누가 열 수 있나» 를 고른다 */
  customerEars: boolean;
  replyToMessageId?: number | null;
  onSent?: (msg: ApiMessage) => void;
}

const ERR_KEYS: Record<string, string> = {
  label_looks_secret: 'secret.err.labelLooksSecret',
  secret_value_required: 'secret.err.valueRequired',
  secret_value_too_long: 'secret.err.valueTooLong',
  label_too_long: 'secret.err.labelTooLong',
  secret_not_allowed_here: 'secret.err.notAllowedHere',
};

const SecretSendModal: React.FC<Props> = ({ open, onClose, businessId, conversationId, initialText, staff, customerEars, replyToMessageId, onSent }) => {
  const { t } = useTranslation('qtalk');
  const [label, setLabel] = useState('');
  const [value, setValue] = useState('');
  const [show, setShow] = useState(false);
  const [audience, setAudience] = useState<'all' | 'staff' | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const valueRef = useRef<HTMLInputElement | null>(null);
  const needAudience = staff && customerEars;

  useEffect(() => {
    if (!open) { setLabel(''); setValue(''); setShow(false); setAudience(null); setErr(null); setBusy(false); return; }
    const split = secretPatterns.splitSecret(initialText || '');
    setLabel(split.label);
    setValue(split.value);
  }, [open, initialText]);

  const labelBad = !!label.trim() && secretPatterns.looksSecret(label);
  const canSend = !busy && !!value.trim() && !labelBad && (!needAudience || audience !== null);

  const send = async () => {
    if (!canSend) return;
    setBusy(true); setErr(null);
    try {
      const msg = await sendSecretMessage(businessId, conversationId, {
        label: label.trim(), value, is_internal: needAudience ? audience === 'staff' : false, reply_to_message_id: replyToMessageId ?? null,
      });
      setValue('');
      onSent?.(msg);
      onClose();
    } catch (e) {
      const code = (e as Error).message;
      setErr(t(ERR_KEYS[code] || 'secret.err.sendFailed', { defaultValue: '보내지 못했어요. 잠시 뒤 다시 해 주세요.' }) as string);
      setBusy(false);
    }
  };

  return (
    <StandardModal open={open} onClose={onClose} title={t('secret.sendTitle', '비밀값 보내기')} size="sm"
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={busy}>{t('secret.cancel', '취소')}</Button>
        <Button variant="primary" onClick={() => void send()} disabled={!canSend} data-testid="secret-send-submit">{t('secret.send', '보내기')}</Button>
      </>}>
      <Field>
        <Lbl htmlFor="secret-label">{t('secret.labelField', '설명 (선택)')}</Lbl>
        {/* draft-exempt: 비밀값 창 — 비밀이 입력 초안(localStorage)에 남지 않게(Fable FIX 10) */}
        <Input id="secret-label" value={label} maxLength={200} autoComplete="off" data-testid="secret-label"
          onChange={(e) => setLabel(e.target.value)} placeholder={t('secret.labelPlaceholder', '예: 서버 관리자 비밀번호') as string}
          aria-invalid={labelBad} $bad={labelBad} />
        <Note $warn={labelBad}>{labelBad
          ? t('secret.err.labelLooksSecret', '설명에 비밀값처럼 보이는 내용이 있어요. 값은 아래 칸에 넣어 주세요.')
          : t('secret.labelHint', '설명에는 비밀값을 적지 마세요 — 모두에게 보입니다.')}</Note>
      </Field>
      <Field>
        <Lbl htmlFor="secret-value">{t('secret.valueField', '비밀값')}</Lbl>
        <ValueRow>
          {/* draft-exempt: 비밀값 — 초안·자동저장에 넣지 않는다(Fable FIX 10) */}
          <Input id="secret-value" ref={valueRef} value={value} maxLength={2000} data-testid="secret-value"
            autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} data-lpignore="true" data-1p-ignore="true"
            onChange={(e) => setValue(e.target.value)} $masked={!show} />
          <Eye type="button" onClick={() => setShow((v) => !v)} aria-pressed={show}
            aria-label={show ? t('secret.hideValue', '값 가리기') as string : t('secret.showValue', '값 보기') as string}>
            {show ? t('secret.hideValue', '값 가리기') : t('secret.showValue', '값 보기')}
          </Eye>
        </ValueRow>
      </Field>
      {needAudience && (
        <Field role="radiogroup" aria-label={t('secret.audience', '누가 열 수 있나요?') as string}>
          <Lbl as="div">{t('secret.audience', '누가 열 수 있나요?')}</Lbl>
          <Choice $on={audience === 'all'}>
            <input type="radio" name="secret-aud" checked={audience === 'all'} onChange={() => setAudience('all')} data-testid="secret-aud-all" />
            {t('secret.audienceAll', '고객 포함 — 이 대화방 사람 모두')}
          </Choice>
          <Choice $on={audience === 'staff'}>
            <input type="radio" name="secret-aud" checked={audience === 'staff'} onChange={() => setAudience('staff')} data-testid="secret-aud-staff" />
            {t('secret.audienceStaff', '직원만 — 내부 메모로 보내기')}
          </Choice>
        </Field>
      )}
      <Info>{t('secret.info', '값은 암호화해 따로 보관하고, 누를 때만 보입니다. 이 방을 볼 수 있는 사람은 열 수 있고, 누가 열어 봤는지 기록이 남아요.')}</Info>
      {err && <Err role="alert">{err}</Err>}
    </StandardModal>
  );
};
export default SecretSendModal;

const Field = styled.div`display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px;`;
const Lbl = styled.label`font-size: 0.8125rem; font-weight: 600; color: #334155;`;
const Input = styled.input<{ $bad?: boolean; $masked?: boolean }>`
  flex: 1; min-width: 0; height: 40px; box-sizing: border-box; padding: 0 12px;
  border: 1px solid ${(p) => (p.$bad ? '#F43F5E' : '#E2E8F0')}; border-radius: 8px; font-size: 1rem; color: #0F172A; background: #FFFFFF;
  ${(p) => (p.$masked ? '-webkit-text-security: disc; font-family: monospace;' : '')}
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.2); }
`;
const ValueRow = styled.div`display: flex; gap: 8px; align-items: center;`;
const Eye = styled.button`
  flex-shrink: 0; height: 40px; padding: 0 12px; border: 1px solid #E2E8F0; border-radius: 8px; background: #FFFFFF;
  font-size: 0.8125rem; color: #334155; cursor: pointer; white-space: nowrap;
  &:hover { border-color: #14B8A6; }
`;
const Note = styled.div<{ $warn?: boolean }>`font-size: 0.75rem; line-height: 1.5; color: ${(p) => (p.$warn ? '#BE123C' : '#64748B')};`;
const Choice = styled.label<{ $on: boolean }>`
  display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 12px; box-sizing: border-box;
  border: 1px solid ${(p) => (p.$on ? '#14B8A6' : '#E2E8F0')}; border-radius: 8px; background: ${(p) => (p.$on ? '#F0FDFA' : '#FFFFFF')};
  font-size: 0.875rem; color: #0F172A; cursor: pointer;
`;
const Info = styled.div`font-size: 0.8125rem; color: #475569; line-height: 1.55; background: #F8FAFC; border-radius: 8px; padding: 10px 12px;`;
const Err = styled.div`font-size: 0.8125rem; color: #B91C1C; margin-top: 8px;`;
