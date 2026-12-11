// 스레드 안 «자동 접수 확인» 한 줄 — 받은 메일 카드 바로 아래 (docs/MAIL_AUTOACK_DESIGN.md §8.2).
//
// ★ 메시지 말풍선이 아니다 — 자동 회신은 email_messages 행이 아니라 장부(mail_auto_acks)에만 있다.
//   그래서 답변 필요·응답 없음·건수는 그대로고, 여기서는 «무엇이 나갔는지» 만 보여 준다.
// ★ 상태값은 알 수 없는 값도 보이게(.claude/rules/status-values.md) — 기본값 문구로 떨어뜨리지 않는다.
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { formatDayTime } from '../../utils/dateFormat';
import type { MailAutoAckRecord } from '../../services/mail';

const KNOWN = ['sent', 'suppressed', 'failed', 'claimed'];

export default function MailAutoAckLine({ ack }: { ack: MailAutoAckRecord }) {
  const { t } = useTranslation('qmail');
  const [open, setOpen] = useState(false);
  const when = formatDayTime(ack.sent_at || ack.created_at);
  const label = KNOWN.includes(ack.status)
    ? t(`autoAck.line.${ack.status}`, { to: ack.to_email, at: when }) as string
    : t('autoAck.line.unknown', { status: ack.status, to: ack.to_email, at: when }) as string;
  return (
    <Line data-testid={`mail-autoack-line-${ack.id}`} $bad={ack.status === 'failed'}>
      <Row>
        <Text><span aria-hidden="true">↩ </span>{label}</Text>
        {ack.body_text && (
          <Toggle type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? t('autoAck.line.hide') as string : t('autoAck.line.show') as string}
          </Toggle>
        )}
      </Row>
      {open && ack.body_text && <Body>{ack.body_text}</Body>}
    </Line>
  );
}

const Line = styled.div<{ $bad: boolean }>`
  margin: 4px 0 10px; padding: 6px 10px; border-radius: 8px;
  border: 1px dashed ${(p) => (p.$bad ? '#FCA5A5' : '#CBD5E1')};
  background: ${(p) => (p.$bad ? '#FEF2F2' : '#F8FAFC')};
  font-size: 0.75rem; color: ${(p) => (p.$bad ? '#B91C1C' : '#475569')};
`;
const Row = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap;`;
const Text = styled.span`flex: 1; min-width: 0; line-height: 1.5; overflow-wrap: anywhere;`;
const Toggle = styled.button`
  border: none; background: none; padding: 4px 2px; min-height: 32px; cursor: pointer;
  font-size: 0.75rem; font-weight: 600; color: #0F766E;
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; border-radius: 4px; }
`;
const Body = styled.pre`
  margin: 6px 0 0; padding: 8px 10px; border-radius: 6px; background: #fff; border: 1px solid #E2E8F0;
  white-space: pre-wrap; word-break: break-word; font: inherit; font-size: 0.75rem; color: #334155; line-height: 1.6;
`;
