// 프로젝트 설정 > «참여 고객» · «외부 파트너» 카드 — 같은 줄을 두 번 쓰고 유형으로만 가른다 (2026-12-29 D140)
//   명단은 하나(project_clients → clients)다. 가르는 술어는 PartnerKindBadge.isExternalPartner 한 곳.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import PersonName from '../../components/Common/PersonName';
import PlanQSelect from '../../components/Common/PlanQSelect';
import PartnerKindBadge, { isExternalPartner } from '../../components/Common/PartnerKindBadge';
import { CONNECT_PROMPT } from '../../components/Common/connectPrompts';
import PersonBasics from '../../components/People/PersonBasics';
import { fromProjectClient } from '../../components/People/personBasics';
import { canManageClients } from '../../components/Clients/clientPermissions';
import { clientOptionLabel } from '../../utils/clientLabel';
import { ClientChatState, ClientRoomPicker } from './ProjectChatInvitePicker';
import {
  Card, CardTitle, Dim, ClientList, ClientRow, ClientMain, ClientSide, ClientNameBtn, InviteSentAt,
  ClientStatusPill, ResendBtn, ClientDelBtn, LinkClientBar, LinkClientLabel, AddClientRow, AddClientBtn,
} from './QProjectDetailPage.styles';

export interface ProjectClientRow {
  id: number; client_id?: number | null; contact_name: string; contact_email: string | null; contact_user_id?: number | null;
  invite_token?: string | null; invited_at?: string | null; client_status?: string | null; kind?: string | null;
  company_name?: string | null; job_title?: string | null; department?: string | null;
  chat_rooms?: { id: number; title: string | null }[]; chat_room_on_accept?: { id: number; title: string | null } | null;
}
export interface BizClientRow {
  id: number; display_name: string | null; company_name: string | null; invite_email?: string | null; status?: string | null;
  kind?: string | null; user?: { id: number; name: string; email: string };
}
export interface RoomPickTarget { pcId: number; clientId: number | null; name: string }

interface Props {
  /** true = «외부 파트너»(협력사·프리랜서·기타) 카드 */
  partner?: boolean;
  project: { id: number; name: string; business_id: number };
  rows: ProjectClientRow[];
  bizClients: BizClientRow[];
  onRows: (fn: (rows: ProjectClientRow[]) => ProjectClientRow[]) => void;
  reload: () => void;
  /** 기존 고객을 붙이기 직전 — 부모가 «방금 붙은 줄» 을 가려 채팅방 고르기를 연다 */
  beforeAdd: () => void;
  onOpenClient: (clientId: number) => void;
  onAdd: () => void;
  onOpenChat: (convId: number) => void;
  roomPickFor: RoomPickTarget | null;
  setRoomPickFor: (v: RoomPickTarget | null) => void;
}

export default function ProjectClientsCard({
  partner = false, project, rows: allRows, bizClients, onRows, reload, beforeAdd, onOpenClient, onAdd, onOpenChat, roomPickFor, setRoomPickFor,
}: Props) {
  const { t } = useTranslation('qproject');
  const { t: tc } = useTranslation('common');
  const { t: tSale } = useTranslation('qsale');
  const { user } = useAuth();
  const { formatDateTime } = useTimeFormat();
  const [resendingIds, setResendingIds] = useState<Set<number>>(new Set());
  const [resentIds, setResentIds] = useState<Set<number>>(new Set());
  const [resendFailedId, setResendFailedId] = useState<number | null>(null);   // 메일이 못 나간 고객 — 버튼에 적는다

  const mine = (kind?: string | null) => isExternalPartner(kind) === partner;
  const rows = allRows.filter((c) => mine(c.kind));

  // 프로젝트 고객 초대 재발송 (대기 중인 고객만)
  const resend = async (id: number) => {
    if (resendingIds.has(id)) return;
    setResendingIds((prev) => new Set(prev).add(id)); setResendFailedId(null);
    try {
      const j = await apiFetch(`/api/projects/${project.id}/clients/${id}/resend-invite`, { method: 'POST' }).then((r) => r.json());
      if (j.success) {
        onRows((prev) => prev.map((x) => (x.id === id ? { ...x, invited_at: j.data.invited_at } : x)));
        setResentIds((prev) => new Set(prev).add(id));
        setTimeout(() => setResentIds((prev) => { const n = new Set(prev); n.delete(id); return n; }), 3000);
      } else setResendFailedId(id);
    } catch { setResendFailedId(id); } finally {
      setResendingIds((prev) => { const n = new Set(prev); n.delete(id); return n; });
    }
  };

  const joinedClientIds = new Set(allRows.map((c) => c.client_id).filter(Boolean));
  // 보관된 고객은 붙일 수 없다(서버 409 client_archived) — 목록에서 뺀다
  const candidates = bizClients.filter((b) => !joinedClientIds.has(b.id) && b.status !== 'archived' && mine(b.kind));

  return (
    <Card data-testid={partner ? 'project-partners-card' : 'project-clients-card'}>
      <CardTitle>{partner ? t('section.projPartners', '외부 파트너') : t('section.projClients', '참여 고객')} <small>{rows.length}</small></CardTitle>
      {partner && <Dim>{t('partners.hint', '계약한 프리랜서·협력사입니다. 맡은 업무와 고객에게 공개된 자료만 봅니다.')}</Dim>}
      {rows.length === 0 ? (partner ? null : <Dim>{t('clients.empty', '고객이 없습니다')}</Dim>) : (
        <ClientList>
          {rows.map((c) => {
            const joined = !!c.contact_user_id;
            // 직접 관리(초대 없이 정보만) — 초대를 보낸 적이 없으니 «초대 대기»·재발송이 아니다
            const managedOnly = !joined && (c.client_status === 'managed' || c.client_status === 'prospect');
            return (
              <ClientRow key={c.id} data-testid={partner ? 'project-partner-row' : 'project-client-row'}>
                <ClientMain>
                  {c.client_id ? (
                    <ClientNameBtn type="button" onClick={() => onOpenClient(Number(c.client_id))}
                      title={(partner ? t('partners.openProfile', '외부 파트너 정보 열기') : t('clients.openProfile', '고객 프로필 열기')) as string}>
                      {c.contact_name}
                    </ClientNameBtn>
                  ) : <strong><PersonName userId={c.contact_user_id} bizId={project.business_id} name={c.contact_name} /></strong>}
                  {partner && <div><PartnerKindBadge kind={c.kind || undefined} size="xs" /></div>}
                  <PersonBasics person={fromProjectClient(c)} inline />
                  <ClientChatState joined={joined} managedOnly={managedOnly} rooms={c.chat_rooms} onAccept={c.chat_room_on_accept}
                    canChoose onOpen={onOpenChat}
                    onChoose={() => setRoomPickFor({ pcId: c.id, clientId: c.client_id ?? null, name: c.contact_name })} />
                  {roomPickFor?.pcId === c.id && (
                    <ClientRoomPicker key={c.id} businessId={Number(project.business_id)} projectId={project.id}
                      projectName={project.name} pcId={c.id} clientId={c.client_id} clientName={c.contact_name}
                      onClose={(changed) => { setRoomPickFor(null); if (changed) reload(); }} />
                  )}
                </ClientMain>
                <ClientSide>
                  {!joined && !managedOnly && c.invited_at && (
                    <InviteSentAt title={t('clients.invitedAtTitle', '초대 발송 시각') as string}>
                      {t('clients.invitedAt', { defaultValue: '{{date}} 발송', date: formatDateTime(c.invited_at) })}
                    </InviteSentAt>
                  )}
                  <ClientStatusPill $joined={joined}
                    title={(joined ? t('clients.joinedTitle', '워크스페이스 사용자로 참여 중')
                      : managedOnly ? (partner ? t('partners.managedTitle', '계정이 없어 업무 담당자로 지정할 수 없습니다') : t('clients.managedTitle', '가입·초대 없이 정보만 관리하는 고객'))
                        : t('clients.pendingTitle', '초대 발송 — 수락 대기 중')) as string}>
                    {joined ? t('clients.joined', '참여 중') : managedOnly ? (partner ? t('partners.managed', '계정 없음') : t('clients.managed', '추가한 고객')) : t('clients.pending', '초대 중')}
                  </ClientStatusPill>
                  {!joined && !managedOnly && c.contact_email && (
                    <ResendBtn type="button" disabled={resendingIds.has(c.id)} onClick={() => resend(c.id)}>
                      {resentIds.has(c.id) ? t('clients.resent', '발송됨')
                        : resendingIds.has(c.id) ? t('clients.resending', '발송 중…')
                          : resendFailedId === c.id ? t('clients.resendFailed', '못 보냄 · 다시 보내기') : t('clients.resend', '재발송')}
                    </ResendBtn>
                  )}
                  <ClientDelBtn type="button" onClick={async () => {
                    const r = await apiFetch(`/api/projects/${project.id}/clients/${c.id}`, { method: 'DELETE' });
                    if ((await r.json()).success) onRows((prev) => prev.filter((x) => x.id !== c.id));
                  }}>×</ClientDelBtn>
                </ClientSide>
              </ClientRow>
            );
          })}
        </ClientList>
      )}
      {/* 기존 워크스페이스 고객 연결 — **고객 id 로** 붙인다(이름·이메일로 다시 찾으면 계정 없는 고객이 한 줄 더 생겼다) */}
      {candidates.length > 0 && (
        <LinkClientBar>
          <LinkClientLabel>{partner ? t('partners.linkExisting', '기존 외부 파트너 연결') : t('clients.linkExisting', '기존 고객 연결')}</LinkClientLabel>
          <div style={{ flex: 1, minWidth: 0 }}>
            <PlanQSelect
              size="sm" isClearable
              placeholder={(partner ? t('partners.pick', '외부 파트너 선택') : tc(CONNECT_PROMPT.clientPick)) as string}
              value={null}
              onChange={async (opt) => {
                const v = (opt as { value?: string } | null)?.value;
                if (!v) return;
                beforeAdd();
                const j = await apiFetch(`/api/projects/${project.id}/clients`, {
                  method: 'POST', headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ client_id: Number(v) }),
                }).then((r) => r.json()).catch(() => null);
                if (j?.success) reload();
              }}
              options={candidates.map((c) => ({
                value: String(c.id),
                label: clientOptionLabel(`${c.display_name || c.user?.name || c.company_name || ''}${c.company_name && c.display_name ? ' · ' + c.company_name : ''}${(c.user?.email || c.invite_email) ? ' (' + (c.user?.email || c.invite_email) + ')' : ''}`, c, tSale),
              }))}
            />
          </div>
        </LinkClientBar>
      )}
      {/* 새로 추가 — Q sale 고객 탭과 같은 폼(초대 / 직접 관리). 고객을 관리하는 손이 있는 사람에게만 */}
      {canManageClients(user) && (
        <AddClientRow>
          <AddClientBtn type="button" data-testid={partner ? 'project-partner-add' : 'project-client-add'} onClick={onAdd}>
            {partner ? t('partners.add', '+ 외부 파트너 추가') : t('clients.addClient', '+ 고객 추가')}
          </AddClientBtn>
        </AddClientRow>
      )}
    </Card>
  );
}
