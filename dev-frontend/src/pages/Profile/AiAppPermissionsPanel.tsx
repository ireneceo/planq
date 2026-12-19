// 연결된 AI 앱 — 연결마다 «권한 바꾸기» (2026-12-14, Irene «메일 읽기 권한 못 받아 매번 실패 — 해결해. 클로드·챗지피티도»).
//
//   동의 화면의 별도 동의(메일 읽기·초안·답장 보내기·고객 대화방)는 기본 꺼짐이라 놓치기 쉽고, 놓치면 «끊고 다시 연결» 밖에 길이 없었다.
//   여기서 켜고 끄면 다음 요청부터 바로 적용된다(서버가 매 호출 연결 행을 읽는다). 서버 PATCH /api/agent/grants/:id/permissions —
//   검증은 동의 화면과 같은 함수(services/agent_oauth/permissions.validateOptIns). Fable 설계 FIX(2026-12-14):
//     · 체크박스 의존은 동의 화면과 같다(메일 → 초안 → 보내기 · 고객 대화방은 «읽기+쓰기» 와 chat:write 있는 연결만)
//     · 켜면 보이는 계정·전달 안내를 그 자리에 그린다(어디로 가는지 모르면 확인할 수 없다)
//     · 답장 보내기 «켜기» 는 확인창(외부 발송) — 끄기는 바로
//     · 별도 동의는 연결의 기본 워크스페이스에서만 — 그 이름을 적는다
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import ConfirmDialog from '../../components/Common/ConfirmDialog';

export interface MailAccount { account_id: number; email: string; is_personal: boolean; is_active: boolean }
export interface PermGrant {
  id: number;
  access: 'read' | 'write';
  mail?: boolean;
  mail_drafts?: boolean;
  mail_send?: boolean;
  mail_new_send?: boolean;
  chat_customer?: boolean;
  chat_write?: boolean;
  default_mail?: { enabled: boolean; accounts: MailAccount[] };
  workspaces?: { business_id: number; name: string | null; is_default: boolean }[];
}

interface Props { grant: PermGrant; onSaved: () => void; onClose: () => void }

const AiAppPermissionsPanel: React.FC<Props> = ({ grant, onSaved, onClose }) => {
  const { t } = useTranslation('profile');
  const [mail, setMail] = useState(!!grant.mail);
  const [drafts, setDrafts] = useState(!!grant.mail_drafts);
  const [send, setSend] = useState(!!grant.mail_send);
  const [newSend, setNewSend] = useState(!!grant.mail_new_send);
  const [chatCustomer, setChatCustomer] = useState(!!grant.chat_customer);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmSend, setConfirmSend] = useState(false);

  const dm = grant.default_mail || { enabled: false, accounts: [] };
  const mailBlocked = !dm.enabled ? 'mailDisabledByWorkspace' : !dm.accounts.length ? 'mailNoAccounts' : null;
  const mailOn = mail && !mailBlocked;
  const draftsOn = mailOn && drafts;
  const sendOk = draftsOn && grant.access === 'write';
  const sendOn = sendOk && send;
  const newSendOn = sendOn && newSend;
  const chatOk = grant.access === 'write' && !!grant.chat_write;
  const chatOn = chatOk && chatCustomer;
  const defName = grant.workspaces?.find((w) => w.is_default)?.name || '';
  // 메일을 켤 수 없는 상태(스위치 꺼짐·계정 없음)면 메일 칸은 손대지 않는다 — 고객 대화방만 바꾸려다 메일 권한이 같이 지워지지 않게(Fable 비차단 3)
  const mailPart = mailBlocked ? {} : { mail: mailOn, mail_drafts: draftsOn, mail_send: sendOn, mail_new_send: newSendOn };
  const changed = mailBlocked ? chatOn !== !!grant.chat_customer : mailOn !== !!grant.mail || draftsOn !== !!grant.mail_drafts || sendOn !== !!grant.mail_send || newSendOn !== !!grant.mail_new_send || chatOn !== !!grant.chat_customer;

  // autosave-exempt: 동의 게이트 — 별도 동의(메일·보내기)는 고른 뒤 [저장]으로 한 번에 반영(답장 보내기 켜기는 확인창)
  const save = async () => {
    setBusy(true); setError(null);
    try {
      const r = await apiFetch(`/api/agent/grants/${grant.id}/permissions`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...mailPart, chat_customer: chatOn }),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.message || 'failed');
      onSaved();
    } catch (e) {
      const code = e instanceof Error ? e.message : 'failed';
      setError(t(`aiApps.perm.err.${code}`, { defaultValue: t('aiApps.perm.err.failed') }));
    } finally { setBusy(false); }
  };
  // 답장·새 메일 보내기를 새로 켜면 확인창 — 외부 발송 표면(CLAUDE.md «외부 발송은 확인을 받는다»)
  const newSendTurnedOn = !mailBlocked && newSendOn && !grant.mail_new_send;
  const replySendTurnedOn = !mailBlocked && sendOn && !grant.mail_send;
  // 확인창 문구 = 새로 켜는 것(답장만 · 새 메일만 · 둘 다)
  const confirmKind = newSendTurnedOn ? (replySendTurnedOn ? 'bothSend' : 'newSend') : 'send';
  const onSave = () => { if (replySendTurnedOn || newSendTurnedOn) setConfirmSend(true); else save(); };

  return (
    <Panel data-testid={`ai-app-perm-panel-${grant.id}`}>
      <PanelNote>{t('aiApps.perm.scopeNote', { name: defName })}</PanelNote>
      <Choice $disabled={!!mailBlocked}>
        <input type="checkbox" checked={mailOn} disabled={!!mailBlocked} data-testid={`ai-app-perm-mail-${grant.id}`}
          onChange={(e) => { setMail(e.target.checked); if (!e.target.checked) { setDrafts(false); setSend(false); setNewSend(false); } }} />
        <span>
          <strong>{t('agentConsent.mailTitle')}</strong>
          <small>{t('agentConsent.mailBody')}</small>
          {mailBlocked && <Reason>{t(`agentConsent.${mailBlocked}`)}</Reason>}
        </span>
      </Choice>
      {mailOn && (
        <Accounts>
          <Label>{t('agentConsent.mailAccounts')}</Label>
          {dm.accounts.map((a) => (
            <AccountRow key={a.account_id}>
              <AccountEmail>{a.email}</AccountEmail>
              <Badge>{a.is_personal ? t('agentConsent.personalAccount', { defaultValue: 'Personal' }) : t('agentConsent.sharedAccount', { defaultValue: 'Shared' })}</Badge>
            </AccountRow>
          ))}
          <PanelNote>{t('agentConsent.mailTransferNote')}</PanelNote>
        </Accounts>
      )}
      <Choice $disabled={!mailOn}>
        <input type="checkbox" checked={draftsOn} disabled={!mailOn} data-testid={`ai-app-perm-drafts-${grant.id}`}
          onChange={(e) => { setDrafts(e.target.checked); if (!e.target.checked) { setSend(false); setNewSend(false); } }} />
        <span>
          <strong>{t('agentConsent.draftTitle')}</strong>
          <small>{t('agentConsent.draftBody')}</small>
          {!mailOn && <Reason>{t('agentConsent.draftNeedsMail')}</Reason>}
        </span>
      </Choice>
      <Choice $disabled={!sendOk}>
        <input type="checkbox" checked={sendOn} disabled={!sendOk} data-testid={`ai-app-perm-send-${grant.id}`}
          onChange={(e) => { setSend(e.target.checked); if (!e.target.checked) setNewSend(false); }} />
        <span>
          <strong>{t('agentConsent.mailSendTitle')}</strong>
          <small>{t('agentConsent.mailSendBody')}</small>
          {!sendOk && <Reason>{t(draftsOn ? 'aiApps.perm.needsWrite' : 'agentConsent.mailSendNeedsDrafts')}</Reason>}
        </span>
      </Choice>
      <Choice $disabled={!sendOn}>
        <input type="checkbox" checked={newSendOn} disabled={!sendOn} data-testid={`ai-app-perm-new-send-${grant.id}`}
          onChange={(e) => setNewSend(e.target.checked)} />
        <span>
          <strong>{t('agentConsent.mailNewSendTitle')}</strong>
          <small>{t('agentConsent.mailNewSendBody')}</small>
          {!sendOn && <Reason>{t('agentConsent.mailNewSendNeedsSend')}</Reason>}
        </span>
      </Choice>
      <Choice $disabled={!chatOk}>
        <input type="checkbox" checked={chatOn} disabled={!chatOk} data-testid={`ai-app-perm-chat-${grant.id}`}
          onChange={(e) => setChatCustomer(e.target.checked)} />
        <span>
          <strong>{t('agentConsent.chatCustomerTitle')}</strong>
          <small>{t('agentConsent.chatCustomerBody')}</small>
          {!chatOk && <Reason>{t(grant.access === 'write' ? 'aiApps.perm.needsNewAbilities' : 'aiApps.perm.needsWrite')}</Reason>}
        </span>
      </Choice>
      {error && <ErrorText role="alert">{error}</ErrorText>}
      <Buttons>
        <GhostBtn type="button" onClick={onClose} disabled={busy}>{t('aiApps.perm.cancel')}</GhostBtn>
        <PrimaryBtn type="button" onClick={onSave} disabled={busy || !changed} data-testid={`ai-app-perm-save-${grant.id}`}>
          {busy ? t('aiApps.perm.saving') : t('aiApps.perm.save')}
        </PrimaryBtn>
      </Buttons>
      <ConfirmDialog
        isOpen={confirmSend}
        onClose={() => setConfirmSend(false)}
        onConfirm={() => { setConfirmSend(false); save(); }}
        title={t(`aiApps.perm.${confirmKind}ConfirmTitle`)}
        message={t(`aiApps.perm.${confirmKind}ConfirmMessage`, { list: dm.accounts.map((a) => a.email).join(', ') })}
        confirmText={t('aiApps.perm.sendConfirmOk')}
      />
    </Panel>
  );
};

export default AiAppPermissionsPanel;

const Panel = styled.div`
  display: flex; flex-direction: column; gap: 8px; margin-top: 8px; padding: 12px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px;
`;
const PanelNote = styled.p`margin: 0; font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const Choice = styled.label<{ $disabled?: boolean }>`
  display: flex; gap: 8px; align-items: flex-start; cursor: ${(p) => (p.$disabled ? 'not-allowed' : 'pointer')};
  opacity: ${(p) => (p.$disabled ? 0.6 : 1)};
  input { margin-top: 3px; flex: none; }
  span { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  strong { font-size: 0.8125rem; font-weight: 600; color: #0F172A; }
  small { font-size: 0.75rem; color: #475569; line-height: 1.5; }
`;
const Reason = styled.em`font-style: normal; font-size: 0.75rem; color: #B45309;`;
const Accounts = styled.div`display: flex; flex-direction: column; gap: 4px; margin-left: 24px;`;
const Label = styled.div`font-size: 0.75rem; font-weight: 600; color: #334155;`;
const AccountRow = styled.div`display: flex; gap: 6px; align-items: center;`;
const AccountEmail = styled.span`flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; font-size: 0.8125rem; color: #0F172A;`;
const Badge = styled.span`flex: none; padding: 1px 8px; border-radius: 999px; background: #E2E8F0; color: #334155; font-size: 0.6875rem;`;
const ErrorText = styled.div`font-size: 0.75rem; color: #BE123C;`;
const Buttons = styled.div`display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap;`;
const GhostBtn = styled.button`
  height: 32px; padding: 0 12px; border-radius: 6px; cursor: pointer;
  background: #FFFFFF; border: 1px solid #CBD5E1; color: #334155; font-size: 0.75rem; font-weight: 600;
  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;
const PrimaryBtn = styled.button`
  height: 32px; padding: 0 14px; border-radius: 6px; cursor: pointer;
  background: #14B8A6; border: 1px solid #14B8A6; color: #FFFFFF; font-size: 0.75rem; font-weight: 600;
  &:hover:not(:disabled) { background: #0D9488; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;
