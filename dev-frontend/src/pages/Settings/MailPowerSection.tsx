// MailPowerSection — 메일함 끄기·다시 켜기 (2026-12-30 · fb#485 «메일을 PlanQ 에서 안 쓰고 외부 프로그램을 쓰려고 합니다»)
//
//   Irene: «연동한 메일을 비활성화하게도 하자 … 고객 니즈는 해결해 주되 장기적인 업무관리로 추천은 하자.»
//   - 끄기 확인창: 끄면 무엇이 멈추는지 → 끄지 않고 줄이는 길 두 가지(맡을 사람 정하기 · 알림만 끄기) → Q mail 이 하는 일 한 줄.
//     추천은 읽을거리일 뿐이다 — [메일함 끄기] 는 언제나 한 번에 눌린다.
//   - 꺼진 카드: 설정 칸 대신 «꺼 둠» 안내와 [다시 켜기]. 옛 화면에는 다시 켜는 단추가 없었다.
//   서버 규칙은 dev-backend/services/mailAccountPower.js 한 곳.
import { useState } from 'react';
import styled from 'styled-components';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Modal, ModalButton } from '../../components/UI/Modal';
import { updateEmailAccount, type EmailAccountRow } from '../../services/mail';
import { PrimaryBtn } from './MailAccountEditForm';

interface OffDialogProps {
  account: EmailAccountRow | null;
  businessId: number;
  onClose: () => void;
  onDone: () => void | Promise<void>;
  /** 회사 공용 — 이 카드의 «이 주소 책임자» 칸으로 데려간다 */
  onPickResponsible: (accountId: number) => void;
}

export function MailPowerOffDialog({ account, businessId, onClose, onDone, onPickResponsible }: OffDialogProps) {
  const { t } = useTranslation('qmail');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!account) return null;
  const close = () => { setFailed(false); onClose(); };
  const turnOff = async () => {
    setBusy(true); setFailed(false);
    try {
      await updateEmailAccount(businessId, account.id, { is_active: false });
      await onDone();
      close();
    } catch { setFailed(true); } finally { setBusy(false); }
  };
  const canPick = !account.is_personal && !!account.can?.responsible;
  const canShare = account.is_personal && !!account.can?.change_scope;
  return (
    <Modal
      isOpen onClose={close} title={t('power.offTitle') as string}
      footer={(
        <>
          <ModalButton variant="secondary" onClick={close}>{t('settings.cancel') as string}</ModalButton>
          <ModalButton variant="primary" onClick={() => { void turnOff(); }} disabled={busy} data-testid="mail-power-off-confirm">
            {t(busy ? 'power.working' : 'power.off') as string}
          </ModalButton>
        </>
      )}
    >
      <Body data-testid="mail-power-off-dialog">
        <Addr>{account.email}</Addr>
        <List>
          <li>{t('power.effectReceive') as string}</li>
          <li>{t('power.effectTodo') as string}</li>
          <li>{t('power.effectKeep') as string}</li>
        </List>
        <Tips>
          <TipsHead>{t('power.insteadTitle') as string}</TipsHead>
          {(canPick || canShare) && (
            <Tip>
              <b>{t('power.assignTitle') as string}</b>
              <span>{t(canPick ? 'power.assignTeam' : 'power.assignPersonal') as string}</span>
              {canPick && (
                <TipBtn type="button" onClick={() => { close(); onPickResponsible(account.id); }}>{t('power.assignGo') as string}</TipBtn>
              )}
            </Tip>
          )}
          <Tip>
            <b>{t('power.muteTitle') as string}</b>
            <span>{t('power.muteDesc') as string}</span>
            <TipLink to="/business/settings/notifications" onClick={close}>{t('power.muteGo') as string}</TipLink>
          </Tip>
        </Tips>
        <Why>{t('power.why') as string}</Why>
        {failed && <Fail role="alert">{t('power.failed') as string}</Fail>}
      </Body>
    </Modal>
  );
}

interface OffNoteProps { account: EmailAccountRow; businessId: number; onDone: () => void | Promise<void> }

/** 꺼진 메일함 카드 본문 */
export function MailPowerOffNote({ account, businessId, onDone }: OffNoteProps) {
  const { t } = useTranslation('qmail');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const canTurnOn = !!account.can?.deactivate;
  const turnOn = async () => {
    setBusy(true); setFailed(false);
    try {
      await updateEmailAccount(businessId, account.id, { is_active: true });
      await onDone();
    } catch { setFailed(true); } finally { setBusy(false); }
  };
  return (
    <OffBox data-testid={`mail-power-off-note-${account.id}`}>
      <span>{t('power.offNote') as string}</span>
      {canTurnOn && <span>{t('power.onHint') as string}</span>}
      {failed && <Fail role="alert">{t('power.failed') as string}</Fail>}
      {canTurnOn && (
        <div>
          <PrimaryBtn type="button" onClick={() => { void turnOn(); }} disabled={busy} data-testid={`mail-power-on-${account.id}`}>
            {t(busy ? 'power.working' : 'power.on') as string}
          </PrimaryBtn>
        </div>
      )}
    </OffBox>
  );
}

const Body = styled.div`display: flex; flex-direction: column; gap: 14px; font-size: 0.875rem; line-height: 1.6; color: #334155;`;
const Addr = styled.div`font-weight: 700; color: #0F172A; overflow-wrap: anywhere;`;
const List = styled.ul`margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px;`;
const Tips = styled.div`
  display: flex; flex-direction: column; gap: 12px;
  padding: 14px 16px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px;
`;
const TipsHead = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
const Tip = styled.div`
  display: flex; flex-direction: column; align-items: flex-start; gap: 2px; font-size: 0.8125rem;
  b { color: #0F172A; font-weight: 600; }
`;
const TipBtn = styled.button`
  padding: 4px 0; border: none; background: none; cursor: pointer;
  font-size: 0.8125rem; font-weight: 600; color: #0F766E;
  &:hover { text-decoration: underline; }
  @media (max-width: 640px) { min-height: 44px; }
`;
const TipLink = styled(Link)`
  display: inline-flex; align-items: center; padding: 4px 0;
  font-size: 0.8125rem; font-weight: 600; color: #0F766E; text-decoration: none;
  &:hover { text-decoration: underline; }
  @media (max-width: 640px) { min-height: 44px; }
`;
const Why = styled.p`margin: 0; font-size: 0.8125rem; color: #475569;`;
const Fail = styled.div`font-size: 0.8125rem; color: #B91C1C;`;
const OffBox = styled.div`
  display: flex; flex-direction: column; gap: 6px;
  margin-top: 14px; padding-top: 14px; border-top: 1px solid #F1F5F9;
  font-size: 0.8125rem; color: #475569; line-height: 1.6;
`;
