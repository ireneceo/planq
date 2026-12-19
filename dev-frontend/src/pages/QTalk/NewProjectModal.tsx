import React, { useState, useEffect, useRef } from 'react';
import CalendarPicker from '../../components/Common/CalendarPicker';
import CreateDrawer from '../../components/Common/CreateDrawer';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import LetterAvatar from '../../components/Common/LetterAvatar';
import { listBusinessMembers, type WorkspaceMemberRow } from '../../services/qtalk';
import RolePicker from '../../components/MemberRole/RolePicker';
import RoleManageModal from '../../components/MemberRole/RoleManageModal';
import { useMemberRoleDict } from '../../components/MemberRole/useMemberRoleDict';
import { useAuth } from '../../contexts/AuthContext';
import { PROJECT_COLOR_PALETTE } from '../../utils/projectColors';
import { Field, Label, Input, HelpText, RemoveBtn } from './newProjectFormStyles';
import NewProjectClientsField, { type ClientInput } from './NewProjectClientsField';
import { useLocalDraft, useDraftKey } from '../../hooks/useLocalDraft';
import { readDraftRecord } from '../../services/draftStore';
import FormDraftNote from '../../components/Common/FormDraftNote';
import { actsAsPlatformAdmin } from '../../utils/platformRole';

// 새 프로젝트 입력 초안 (2026-11-14 Irene «정보를 많이 넣는 화면 … 다 날라가서 너무 불편해») —
//   닫기·새로고침·화면 이동에도 남고, 다시 열면 복원 줄과 함께 채운다. 지우는 곳은 만들기 성공과 [지우고 처음부터] 뿐.
//   ★ 채널 참여 멤버(체크)는 남기지 않는다 — 멤버가 바뀔 때마다 전원으로 다시 맞춰지는 값이라(아래 members 이펙트).
interface ProjectDraft {
  name: string; clientCompany: string; clientEmail: string; description: string;
  startDate: string; endDate: string; color: string; projectType: 'fixed' | 'ongoing'; isInternal: boolean;
  members: MemberInput[]; clients: ClientInput[];
  customerChatName: string; internalChatName: string;
  createCustomerChannel: boolean; createInternalChannel: boolean;
}

interface Props {
  businessId: number;
  open: boolean;
  onClose: () => void;
  /** 만들기에 성공했으면 true 를 돌려준다 — 그때만 입력 초안을 지운다(실패를 삼키는 핸들러 뒤에서 지우면 실패가 곧 입력 삭제다) */
  onCreate: (data: ProjectFormData) => void | boolean | Promise<void | boolean>;
  /** Q sale 상담에서 "프로젝트 만들기" 로 진입 — 고객·회사를 미리 채운다(죽은 링크를 만들지 않는다) */
  prefillClient?: { client_id?: number; name: string; email: string; company?: string } | null;
}

export interface ProjectFormData {
  name: string;
  client_company: string;
  client_email: string;
  description: string;
  start_date: string;
  end_date: string;
  color: string;
  project_type: 'fixed' | 'ongoing';
  kind?: 'client' | 'internal';
  members: MemberInput[];
  /** 새로 초대하는 연락처(이름·이메일) — 기존 고객은 client_ids 로 따로 */
  clients: { name: string; email: string }[];
  /** 검색해 고른 이 워크스페이스의 기존 고객 */
  client_ids: number[];
  channels: ChannelInput[];
}

export interface ChannelInput {
  channel_type: 'customer' | 'internal';
  name: string;
  participant_user_ids: number[]; // member user ids
}

interface MemberInput {
  user_id: number;
  name: string;
  role: string | null;
  is_default: boolean;
}


const NewProjectModal: React.FC<Props> = ({ businessId, open, onClose, onCreate, prefillClient = null }) => {
  const { t } = useTranslation('qtalk');
  const [createFailed, setCreateFailed] = useState(false);
  const failRef = useRef<HTMLDivElement>(null);   // 긴 폼 끝에 뜨므로 보이게 굴린다
  useEffect(() => { if (createFailed) failRef.current?.scrollIntoView({ block: 'nearest' }); }, [createFailed]);
  // 역할은 워크스페이스 역할 사전(설정 > 멤버 «역할 관리» 와 같은 목록). 여기서 새로 친 역할도 사전에 생긴다.
  //   옛 하드코딩 목록(기획·디자인·개발…)은 2026-10-15 폐기 — docs/MEMBER_ROLES_DESIGN.md
  const roleDict = useMemberRoleDict(open ? businessId : null);
  const { user } = useAuth();
  // 역할 이름 변경·삭제는 owner/admin (프로젝트 상세와 같은 식) — 추가는 RolePicker 에서 멤버도 된다
  const myWsRole: string | undefined = (user?.workspaces || []).find((w) => w.business_id === businessId)?.role;
  const canManageRoles = myWsRole === 'owner' || myWsRole === 'admin' || actsAsPlatformAdmin(user);
  const [roleManageOpen, setRoleManageOpen] = useState(false);
  const [availableMembers, setAvailableMembers] = useState<WorkspaceMemberRow[]>([]);
  const [name, setName] = useState('');
  const [clientCompany, setClientCompany] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [color, setColor] = useState<string>(PROJECT_COLOR_PALETTE[0].value);
  const [projectType, setProjectType] = useState<'fixed' | 'ongoing'>('fixed');
  const [isInternal, setIsInternal] = useState(false);  // 내부 프로젝트(비청구·수익성 제외)
  const [members, setMembers] = useState<MemberInput[]>([]);
  const [clients, setClients] = useState<ClientInput[]>([]);
  // ★ 상담(Q sale)에서 넘어온 고객 — **값이 도착할 때** 채운다.
  //   open 이펙트 안에서 채우면 그때는 아직 null 이라(고객 조회가 비동기) 빈 칸으로 열린다(실측).
  useEffect(() => {
    if (!open || !prefillClient) return;
    const nm = prefillClient.name || prefillClient.email;
    if (!nm) return;
    const cid = prefillClient.client_id;
    setClients((prev) => (prev.some((c) => (cid ? c.client_id === cid : c.name === nm))
      ? prev
      : [...prev, { ...(cid ? { client_id: cid } : {}), name: nm, email: prefillClient.email || '' }]));
  }, [open, prefillClient]);
  const [submitting, setSubmitting] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const dateAnchorRef = useRef<HTMLButtonElement>(null);
  const [customerChatName, setCustomerChatName] = useState('');
  const [internalChatName, setInternalChatName] = useState('');
  // 채널 생성 여부 토글 — 기본 ON (UX: 프로젝트 만들 때 보통 채팅 같이 만듦)
  const [createCustomerChannel, setCreateCustomerChannel] = useState(true);
  const [createInternalChannel, setCreateInternalChannel] = useState(true);
  const [customerParticipants, setCustomerParticipants] = useState<Set<number>>(new Set());
  const [internalParticipants, setInternalParticipants] = useState<Set<number>>(new Set());

  // 모달 열릴 때 워크스페이스 멤버 목록 fetch + 본인을 기본 멤버로
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        const list = await listBusinessMembers(businessId);
        if (cancelled) return;
        // ai 제외 + user join 이 null 인 row (삭제된 유저) 방어적으로 제외
        const humans = list.filter((m) => m.role !== 'ai' && m.user);
        setAvailableMembers(humans);
        // 본인을 기본 담당자로 세팅 (아직 비어있을 때만)
        //   ★ 함수형으로 — 열 때 임시저장본에서 멤버를 되살렸으면 그것을 덮지 않는다
        if (user) {
          const me = humans.find((m) => m.user_id === Number(user.id));
          if (me) {
            // 역할 = 그 사람의 «기본 역할»(설정 > 멤버). 없으면 비움(옛 '기획' 고정 폐기).
            setMembers((prev) => (prev.length > 0 ? prev
              : [{ user_id: me.user_id, name: me.name || me.user?.name || user.name, role: me.default_role || null, is_default: true }]));
          }
        }
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('[NewProjectModal] load members failed', err);
      }
    })();
    return () => { cancelled = true; };
  }, [open, businessId]); // eslint-disable-line react-hooks/exhaustive-deps

  // 모달 닫히면 폼 리셋
  useEffect(() => {
    if (!open) {
      setName(''); setClientCompany(''); setClientEmail('');
      setDescription(''); setStartDate(''); setEndDate('');
      setMembers([]); setClients([]);
      setCustomerChatName(''); setInternalChatName('');
      setCustomerParticipants(new Set()); setInternalParticipants(new Set());
      // #95 — 채팅방 생성 토글도 기본값 복원. 옛 버그: 이전에 끈 상태가 남아 다음 생성 때 의도와 다르게 동작.
      setCreateCustomerChannel(true); setCreateInternalChannel(true);
      setIsInternal(false); // 내부 프로젝트 체크 상태 유출 방지 (다음 생성에 client 기본)
      setSubmitting(false);
    }
  }, [open]);

  // 멤버가 추가되면 기본으로 두 채널에 포함
  useEffect(() => {
    setCustomerParticipants(prev => {
      const next = new Set(prev);
      for (const m of members) if (!next.has(m.user_id)) next.add(m.user_id);
      // 제거된 멤버는 참여자에서도 제외
      for (const uid of Array.from(next)) if (!members.some(m => m.user_id === uid)) next.delete(uid);
      return next;
    });
    setInternalParticipants(prev => {
      const next = new Set(prev);
      for (const m of members) if (!next.has(m.user_id)) next.add(m.user_id);
      for (const uid of Array.from(next)) if (!members.some(m => m.user_id === uid)) next.delete(uid);
      return next;
    });
  }, [members]);

  // ─── 입력 초안 ───
  //   상담(Q sale)에서 고객을 채워 여는 길(prefillClient)은 그 고객이 정본이라 초안을 붙이지 않는다.
  const draftKey = useDraftKey('project-create', 'new', businessId) || '';
  const draftOn = open && !prefillClient && !!draftKey;
  const draftValue: ProjectDraft = {
    name, clientCompany, clientEmail, description, startDate, endDate, color, projectType, isInternal,
    members, clients, customerChatName, internalChatName, createCustomerChannel, createInternalChannel,
  };
  const draft = useLocalDraft<ProjectDraft>({
    key: draftKey, value: draftValue, enabled: draftOn,
    // 이름·설명 등 손으로 넣은 것이 없으면 빈 초안(자동으로 들어가는 «나» 멤버·기본 토글만으로는 남기지 않는다)
    isEmpty: (v) => !v.name.trim() && !v.clientCompany.trim() && !v.clientEmail.trim() && !v.description.trim()
      && !v.startDate && !v.endDate && v.clients.length === 0 && !v.customerChatName.trim() && !v.internalChatName.trim()
      && v.members.length <= 1,
  });
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  // 열릴 때마다 저장본을 읽는다 — 이 모달은 닫혀도 마운트된 채라 useLocalDraft 의 «마운트 때 읽기» 로는 두 번째 열기를 못 본다
  useEffect(() => {
    if (!draftOn) { setRestoredAt(null); return; }
    const rec = readDraftRecord<ProjectDraft>(draftKey);
    const v = rec && !rec.cleared ? rec.value : null;
    if (!v || typeof v !== 'object' || typeof v.name !== 'string') return;
    setName(v.name); setClientCompany(v.clientCompany || ''); setClientEmail(v.clientEmail || '');
    setDescription(v.description || ''); setStartDate(v.startDate || ''); setEndDate(v.endDate || '');
    if (v.color) setColor(v.color);
    setProjectType(v.projectType === 'ongoing' ? 'ongoing' : 'fixed');
    setIsInternal(!!v.isInternal);
    if (Array.isArray(v.members) && v.members.length > 0) setMembers(v.members);
    if (Array.isArray(v.clients)) setClients(v.clients);
    setCustomerChatName(v.customerChatName || ''); setInternalChatName(v.internalChatName || '');
    setCreateCustomerChannel(v.createCustomerChannel !== false); setCreateInternalChannel(v.createInternalChannel !== false);
    setRestoredAt(rec!.editedAt || Date.now());
  }, [draftOn, draftKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const discardDraft = () => {
    draft.clear();
    setName(''); setClientCompany(''); setClientEmail(''); setDescription(''); setStartDate(''); setEndDate('');
    setColor(PROJECT_COLOR_PALETTE[0].value); setProjectType('fixed'); setIsInternal(false);
    setMembers((prev) => prev.filter((m) => m.user_id === Number(user?.id)).map((m) => ({ ...m, is_default: true })));
    setClients([]); setCustomerChatName(''); setInternalChatName('');
    setCreateCustomerChannel(true); setCreateInternalChannel(true);
    setRestoredAt(null);
  };

  if (!open) return null;

  const addMember = (userId: number) => {
    const m = availableMembers.find((x) => x.user_id === userId);
    if (!m || members.find((x) => x.user_id === userId)) return;
    setMembers([...members, { user_id: m.user_id, name: m.name || m.user?.name || `user ${m.user_id}`, role: m.default_role || null, is_default: false }]);
  };

  const removeMember = (userId: number) => {
    setMembers(members.filter((m) => m.user_id !== userId));
  };

  const updateMemberRole = (userId: number, role: string | null) => {
    setMembers(members.map((m) => (m.user_id === userId ? { ...m, role } : m)));
  };

  const setDefault = (userId: number) => {
    setMembers(members.map((m) => ({ ...m, is_default: m.user_id === userId })));
  };

  const handleCreate = async () => {
    if (!name.trim() || submitting) return;
    setSubmitting(true); setCreateFailed(false);
    try {
      const ok = await onCreate({
        name: name.trim(),
        client_company: clientCompany.trim(),
        client_email: clientEmail.trim(),
        description: description.trim(),
        start_date: startDate,
        end_date: projectType === 'ongoing' ? '' : endDate,
        color,
        project_type: projectType,
        kind: isInternal ? 'internal' : 'client',
        members,
        clients: clients.filter((c) => !c.client_id).map((c) => ({ name: c.name, email: c.email })),
        client_ids: clients.map((c) => c.client_id).filter((id): id is number => !!id),
        channels: [
          ...(createCustomerChannel ? [{ channel_type: 'customer' as const, name: customerChatName.trim() || t('newProject.customerChannelName', { defaultValue: '{{name}} 고객', name: name.trim() }), participant_user_ids: Array.from(customerParticipants) }] : []),
          ...(createInternalChannel ? [{ channel_type: 'internal' as const, name: internalChatName.trim() || t('newProject.internalChannelName', { defaultValue: '{{name}} 내부', name: name.trim() }), participant_user_ids: Array.from(internalParticipants) }] : []),
        ],
      });
      // 실패를 말한다(UX 점검 A9) — 여태 [만들기] 가 아무 반응 없이 멈췄다
      if (ok === true) draft.clear(); else setCreateFailed(true);
    } catch { setCreateFailed(true); } finally {
      setSubmitting(false);
    }
  };

  const availableToAdd = availableMembers.filter((m) => !members.find((x) => x.user_id === m.user_id));

  return (
    <>
    <CreateDrawer
      open={open}
      onClose={onClose}
      wide
      title={t('modal.title', '새 프로젝트')}
      onSubmit={handleCreate}
      submitting={submitting}
      submitLabel={t('modal.create', '프로젝트 생성')}
      submitDisabled={!name.trim()}
    >
          {restoredAt !== null && (
            <FormDraftNote savedAt={restoredAt} onDiscard={discardDraft} testId="project-create-draft" />
          )}
          {/* 기본 정보 */}
          <Field>
            <Label>{t('modal.name', '프로젝트명')} <Required>*</Required></Label>
            <Input
              value={name} data-testid="project-create-name"
              onChange={(e) => setName(e.target.value)}
              placeholder={t('modal.namePlaceholder', '예: 브랜드 리뉴얼')}
              autoFocus
            />
          </Field>

          <Field>
            <Label>{t('modal.type', '프로젝트 타입')} <Required>*</Required></Label>
            <TypeRow>
              <TypeBtn type="button" $active={projectType==='fixed'} onClick={()=>setProjectType('fixed')}>
                <strong>{t('modal.typeFixed', '일시 프로젝트')}</strong>
                <small>{t('modal.typeFixedDesc', '시작~종료일이 있는 계약/기간제')}</small>
              </TypeBtn>
              <TypeBtn type="button" $active={projectType==='ongoing'} onClick={()=>setProjectType('ongoing')}>
                <strong>{t('modal.typeOngoing', '지속 구독')}</strong>
                <small>{t('modal.typeOngoingDesc', '월간/구독 등 지속 계약')}</small>
              </TypeBtn>
            </TypeRow>
          </Field>

          <Field>
            <KindCheckRow>
              <input type="checkbox" checked={isInternal} id="np-internal"
                onChange={(e) => {
                  setIsInternal(e.target.checked);
                  // 내부 프로젝트엔 고객 채팅을 기본으로 만들지 않는다 — 필요하면 아래 토글로 직접 켠다 (Irene 10-29)
                  setCreateCustomerChannel(!e.target.checked);
                }} />
              <label htmlFor="np-internal">
                <strong>{t('modal.internalLabel', '내부 프로젝트')}</strong>
                <small>{t('modal.internalDesc', '자체 투자(비청구) — 수익성 통계에서 제외되고 "내부 투자"로 별도 집계')}</small>
              </label>
            </KindCheckRow>
          </Field>

          <Row>
            <Field>
              <Label>{t('modal.clientCompany', '고객사')}</Label>
              <Input
                value={clientCompany}
                onChange={(e) => setClientCompany(e.target.value)}
                placeholder="Acme Corp"
              />
            </Field>
            <Field>
              <Label>{t('modal.clientEmail', '고객사 이메일')}</Label>
              <Input
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                placeholder="contact@acme.com"
                type="email"
              />
            </Field>
          </Row>

          <Field>
            <Label>{projectType === 'fixed' ? t('modal.period', '기간') : t('modal.startDate', '시작일')}</Label>
            <DateTrigger ref={dateAnchorRef} type="button" onClick={() => setDatePickerOpen((v) => !v)}>
              {projectType === 'fixed' ? (
                startDate || endDate ?
                  <>{startDate?.replace(/-/g, '/') || '—'} ~ {endDate?.replace(/-/g, '/') || '—'}</>
                  : <DatePlaceholder>{t('modal.pickPeriod', '기간 선택')}</DatePlaceholder>
              ) : (
                startDate ? startDate.replace(/-/g, '/') : <DatePlaceholder>{t('modal.pickStart', '시작일 선택')}</DatePlaceholder>
              )}
            </DateTrigger>
            {datePickerOpen && (
              <CalendarPicker
                isOpen={datePickerOpen}
                anchorRef={dateAnchorRef}
                startDate={startDate}
                endDate={projectType === 'fixed' ? endDate : startDate}
                singleMode={projectType === 'ongoing'}
                onRangeSelect={(s, e) => {
                  setStartDate(s || '');
                  if (projectType === 'fixed') setEndDate(e || '');
                }}
                onClose={() => setDatePickerOpen(false)}
              />
            )}
          </Field>

          <Field>
            <Label>{t('modal.description', '설명 (선택)')}</Label>
            <TextArea
              value={description} data-testid="project-create-desc"
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('modal.descriptionPlaceholder', '프로젝트 목적·범위·주의사항')}
              rows={2}
            />
          </Field>

          <Field>
            <Label>{t('modal.color', '프로젝트 색상')}</Label>
            <SwatchRow>
              {PROJECT_COLOR_PALETTE.map((c) => (
                <Swatch
                  key={c.value}
                  type="button"
                  $color={c.value}
                  $active={color === c.value}
                  aria-label={c.label}
                  title={c.label}
                  onClick={() => setColor(c.value)}
                />
              ))}
            </SwatchRow>
            <HexRow>
              <HexPreview style={{ background: color }} />
              <input
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(color) ? color : '#14B8A6'}
                onChange={e => setColor(e.target.value)}
                style={{ width: 32, height: 32, padding: 0, border: '1px solid #E2E8F0', borderRadius: 6, background: 'transparent', cursor: 'pointer' }}
                title={t('modal.colorPicker', '직접 색상 선택') as string}
                aria-label={t('modal.colorPicker', '직접 색상 선택') as string}
              />
              <HexInput
                type="text"
                value={color}
                onChange={e => {
                  const v = e.target.value.trim();
                  if (/^#?[0-9a-fA-F]{0,6}$/.test(v)) setColor(v.startsWith('#') ? v : `#${v}`);
                }}
                placeholder="#14B8A6"
                maxLength={7}
              />
            </HexRow>
          </Field>

          {/* 멤버 + 역할 */}
          <Field>
            <Label>{t('modal.members', '멤버 & 역할')}</Label>
            <HelpText data-testid="newproject-roles-help">
              {t('modal.rolesHelp', '역할은 눌러서 바꾸거나 새로 입력해 추가할 수 있어요. 추가한 역할은 워크스페이스 전체에서 같이 씁니다.')}
              {canManageRoles && (
                <>{' '}<ManageRolesBtn type="button" onClick={() => setRoleManageOpen(true)} data-testid="newproject-manage-roles">
                  {t('modal.manageRoles', '역할 관리')}
                </ManageRolesBtn></>
              )}
            </HelpText>
            <MemberList>
              {members.map((m) => {
                return (
                  <MemberRow key={m.user_id}>
                    <LetterAvatar name={m.name} size={26} />
                    <MemberName>{m.name}</MemberName>
                    <RoleSelectWrap>
                      <RolePicker bizId={businessId} dict={roleDict.dict} onDictAdd={roleDict.add}
                        value={m.role} onChange={(v) => updateMemberRole(m.user_id, v)}
                        onManage={canManageRoles ? () => setRoleManageOpen(true) : undefined}
                        testId="newproject-role" />
                    </RoleSelectWrap>
                    <DefaultCheck>
                      <input
                        type="radio"
                        name="default"
                        checked={m.is_default}
                        onChange={() => setDefault(m.user_id)}
                      />
                      <span>{t('modal.default', '기본')}</span>
                    </DefaultCheck>
                    <RemoveBtn onClick={() => removeMember(m.user_id)}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </RemoveBtn>
                  </MemberRow>
                );
              })}
              {availableToAdd.length > 0 && (
                <AddMemberRow>
                  <AddMemberLabel>+ {t('modal.addMember', '멤버 추가')}</AddMemberLabel>
                  {availableToAdd.map((m) => {
                    const nm = m.name || m.user?.name || `user ${m.user_id}`;
                    return (
                      <AddMemberChip key={m.user_id} onClick={() => addMember(m.user_id)}>
                        <LetterAvatar name={nm} size={18} />
                        {nm}
                      </AddMemberChip>
                    );
                  })}
                </AddMemberRow>
              )}
            </MemberList>
            <HelpText>{t('modal.defaultHelp', '“기본” = 회의·대화에서 업무를 자동으로 뽑을 때 담당자를 못 찾으면 이 사람에게 맡깁니다.')}</HelpText>
          </Field>

          {/* 고객 참여자 — 기존 고객 검색·연결 + 새 연락처 초대 */}
          <NewProjectClientsField businessId={businessId} open={open} clients={clients} onChange={setClients} />

          {/* Q Talk 채널 설정 — 채널 종류별 토글 + 이름·참여자 */}
          <Field>
            <Label>{t('modal.channels', 'Q Talk 채널')}</Label>
            <HelpText>{t('modal.channelsHelp', '체크한 채널만 생성됩니다. 둘 다 해제하면 채팅 채널 없이 프로젝트만 만들어집니다.')}</HelpText>
            {([
              { type: 'customer' as const, defaultName: t('modal.customerChannelDefault', { project: name || t('modal.projectFallback', '프로젝트') }) as string, title: t('modal.customerChannel', '고객 Q Talk 채널') as string, enabled: createCustomerChannel, setEnabled: setCreateCustomerChannel },
              { type: 'internal' as const, defaultName: t('modal.internalChannelDefault', { project: name || t('modal.projectFallback', '프로젝트') }) as string, title: t('modal.internalChannel', '내부 Q Talk 채널') as string, enabled: createInternalChannel, setEnabled: setCreateInternalChannel },
            ]).map(cfg => {
              const nameVal = cfg.type === 'customer' ? customerChatName : internalChatName;
              const setNameVal = cfg.type === 'customer' ? setCustomerChatName : setInternalChatName;
              const parts = cfg.type === 'customer' ? customerParticipants : internalParticipants;
              const setParts = cfg.type === 'customer' ? setCustomerParticipants : setInternalParticipants;
              return (
                <ChannelCard key={cfg.type} $disabled={!cfg.enabled}>
                  <ChannelHeaderRow>
                    <ChannelTitle>{cfg.title}</ChannelTitle>
                    {/* 우측 상단 토글 스위치 — 체크박스 대신 (Irene UX 요청) */}
                    <SwitchLabel role="switch" aria-checked={cfg.enabled} title={cfg.enabled ? (t('modal.disableChannel','채널 끄기') as string) : (t('modal.enableChannel','채널 켜기') as string)}>
                      <SwitchInput type="checkbox" checked={cfg.enabled}
                        onChange={(e) => cfg.setEnabled(e.target.checked)} />
                      <SwitchSlider />
                    </SwitchLabel>
                  </ChannelHeaderRow>
                  {cfg.enabled && (
                    <>
                      <Input value={nameVal} onChange={e => setNameVal(e.target.value)} placeholder={cfg.defaultName} />
                      <ChannelMembers>
                        <HelpText>{t('modal.channelMembers', '참여 멤버')} ({parts.size}/{members.length})</HelpText>
                        <ChannelMembersList>
                          {members.length === 0 && <HelpText>{t('modal.noMembers', '멤버를 먼저 추가하세요')}</HelpText>}
                          {members.map(m => {
                            const checked = parts.has(m.user_id);
                            return (
                              <ChannelMemberChk key={m.user_id}>
                                <input type="checkbox" checked={checked}
                                  onChange={() => {
                                    const next = new Set(parts);
                                    if (checked) next.delete(m.user_id); else next.add(m.user_id);
                                    setParts(next);
                                  }} />
                                <span>{m.name}{m.role ? ` · ${m.role}` : ''}{m.is_default ? ' ★' : ''}</span>
                              </ChannelMemberChk>
                            );
                          })}
                        </ChannelMembersList>
                      </ChannelMembers>
                    </>
                  )}
                </ChannelCard>
              );
            })}
          </Field>
          {createFailed && (
            <CreateError ref={failRef} role="alert" data-testid="project-create-error">
              {t('modal.createFailed', '프로젝트를 만들지 못했어요. 입력한 내용은 그대로 있어요 — 잠시 후 다시 시도해 주세요.')}
            </CreateError>
          )}
    </CreateDrawer>
    <RoleManageModal open={roleManageOpen} onClose={() => setRoleManageOpen(false)}
      bizId={businessId} dict={roleDict.dict} canManage={canManageRoles} onChanged={roleDict.reload} />
    </>
  );
};

export default NewProjectModal;

// ─────────────────────────────────────────────

const TypeRow = styled.div`display:flex;gap:8px;`;
const KindCheckRow = styled.div`
  display:flex;align-items:flex-start;gap:8px;padding:10px 12px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;
  input{margin-top:2px;width:16px;height:16px;cursor:pointer;flex-shrink:0;}
  label{display:flex;flex-direction:column;gap:2px;cursor:pointer;}
  strong{font-size:0.8125rem;color:#0F172A;font-weight:600;}
  small{font-size:0.6875rem;color:#64748B;line-height:1.5;}
`;
const TypeBtn = styled.button<{$active?:boolean}>`
  flex:1;display:flex;flex-direction:column;align-items:flex-start;gap:4px;
  padding:10px 12px;border:1px solid ${p=>p.$active?'#14B8A6':'#E2E8F0'};
  border-radius:8px;background:${p=>p.$active?'#F0FDFA':'#FFF'};cursor:pointer;text-align:left;
  strong{font-size:0.8125rem;font-weight:600;color:${p=>p.$active?'#0F766E':'#0F172A'};}
  small{font-size:0.6875rem;color:#64748B;}
  &:hover{border-color:#14B8A6;}
`;
// ★ min-width:0 — flex 자식의 기본 최소폭은 «내용 폭» 이라 입력칸(브라우저 기본 폭 ~170px)이 줄어들지 않아
//   폰 390px 에서 오른쪽 칸(고객사 이메일)이 화면 밖으로 154px 잘렸다(2026-10-07 순찰 «연 창 모양»).
const Row = styled.div`
  display: flex;
  gap: 10px;
  & > ${Field} { flex: 1; min-width: 0; }
`;


const Required = styled.span`
  color: #F43F5E;
`;

const DateTrigger = styled.button`width:100%;padding:8px 10px;border:1px solid #E2E8F0;border-radius:8px;font-size:0.8125rem;color:#0F172A;background:#FFF;font-family:inherit;text-align:left;cursor:pointer;&:hover{border-color:#14B8A6;}&:focus{outline:none;border-color:#14B8A6;box-shadow:0 0 0 2px rgba(20,184,166,0.15);}`;
const DatePlaceholder = styled.span`color:#94A3B8;`;

const TextArea = styled.textarea`
  padding: 9px 12px;
  background: #F8FAFC;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  font-size: 0.8125rem;
  color: #0F172A;
  font-family: inherit;
  resize: vertical;
  &::placeholder { color: #94A3B8; }
  &:focus {
    outline: none;
    border-color: #14B8A6;
    background: #FFFFFF;
    box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.1);
  }
`;


const ManageRolesBtn = styled.button`
  border: none;
  background: none;
  padding: 0;
  font: inherit;
  font-weight: 600;
  color: #0D9488;
  text-decoration: underline;
  cursor: pointer;
  &:hover { color: #0F766E; }
`;

const MemberList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  background: #F8FAFC;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
`;

const MemberRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`;

const MemberName = styled.div`
  flex: 1;
  font-size: 0.8125rem;
  color: #0F172A;
  font-weight: 500;
`;

const RoleSelectWrap = styled.div`
  width: 120px;
  font-size: 0.75rem;
`;

const DefaultCheck = styled.label`
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.6875rem;
  color: #64748B;
  cursor: pointer;
  input { accent-color: #F43F5E; }
`;


const AddMemberRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding-top: 6px;
  border-top: 1px dashed #E2E8F0;
`;

const AddMemberLabel = styled.span`
  font-size: 0.6875rem;
  color: #64748B;
  font-weight: 600;
  margin-right: 4px;
`;

const AddMemberChip = styled.button`
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px 3px 3px;
  background: #FFFFFF;
  border: 1px solid #E2E8F0;
  border-radius: 14px;
  font-size: 0.6875rem;
  font-weight: 500;
  color: #475569;
  cursor: pointer;
  &:hover { border-color: #14B8A6; color: #0F766E; }
`;






const ChannelCard = styled.div<{ $disabled?: boolean }>`padding:12px;border:1px solid ${p=>p.$disabled?'#E2E8F0':'#99F6E4'};border-radius:8px;margin-top:8px;display:flex;flex-direction:column;gap:8px;background:${p=>p.$disabled?'#FAFBFC':'#F0FDFA'};transition:background 0.15s,border-color 0.15s;`;
const ChannelHeaderRow = styled.div`display:flex;align-items:center;justify-content:space-between;`;
const ChannelTitle = styled.div`font-size:0.8125rem;font-weight:700;color:#0F766E;`;
// 우측 상단 토글 스위치 — Primary teal, 36×20.
const SwitchLabel = styled.label`position:relative;display:inline-block;width:36px;height:20px;cursor:pointer;flex-shrink:0;`;
const SwitchInput = styled.input`opacity:0;width:0;height:0;`;
const SwitchSlider = styled.span`position:absolute;inset:0;background:#CBD5E1;border-radius:999px;transition:background 0.15s;
  &::before{content:'';position:absolute;left:2px;top:2px;width:16px;height:16px;background:#FFF;border-radius:50%;transition:transform 0.15s;box-shadow:0 1px 2px rgba(0,0,0,0.1);}
  ${SwitchInput}:checked + &{background:#14B8A6;}
  ${SwitchInput}:checked + &::before{transform:translateX(16px);}`;
const ChannelMembers = styled.div`display:flex;flex-direction:column;gap:4px;`;
const ChannelMembersList = styled.div`display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:4px;max-height:140px;overflow-y:auto;padding:4px;background:#F8FAFC;border-radius:6px;`;
const ChannelMemberChk = styled.label`display:flex;align-items:center;gap:6px;font-size:0.6875rem;color:#0F172A;cursor:pointer;padding:2px 4px;border-radius:4px;&:hover{background:#F0FDFA;}input{accent-color:#14B8A6;cursor:pointer;}`;


const SwatchRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-start;
`;
const HexRow = styled.div`
  display: flex; align-items: center; gap: 8px; margin-top: 8px;
`;
const HexPreview = styled.div`
  width: 32px; height: 32px; border-radius: 50%;
  border: 2px solid #E2E8F0; flex-shrink: 0;
`;
const HexInput = styled.input`
  width: 100px; height: 32px; padding: 0 10px;
  border: 1px solid #E2E8F0; border-radius: 6px;
  font-size: 0.75rem; color: #0F172A;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
`;
const Swatch = styled.button<{ $color: string; $active: boolean }>`
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: ${(p) => p.$color};
  border: 2px solid ${(p) => (p.$active ? '#14B8A6' : 'transparent')};
  box-shadow: ${(p) => (p.$active ? `0 0 0 3px ${p.$color}40` : 'inset 0 0 0 1px rgba(15, 23, 42, 0.08)')};
  cursor: pointer;
  padding: 0;
  transition: transform 0.15s, box-shadow 0.15s;
  &:hover { transform: scale(1.1); }
  &:focus-visible { outline: none; box-shadow: 0 0 0 3px ${(p) => p.$color}66; }
`;

const CreateError = styled.div`
  margin-top: 12px; font-size: 0.8125rem; color: #dc2626;
`;
