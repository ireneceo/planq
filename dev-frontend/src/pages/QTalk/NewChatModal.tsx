// NewChatModal — Q Talk "새 대화 시작" 진입점.
// 설계 원칙 (2026-04-20 재설계):
//  - 프로젝트는 선택적 연결. 연결 안 하면 "일반 대화".
//  - 참여자는 워크스페이스 팀원 중 직접 선택.
//  - 고객 추가는 차후 확장 (프로젝트 연결 시 해당 프로젝트의 고객을 표시, 직접 초대 Phase 2).
//  - 채널 유형은 자동 결정 (고객 있으면 customer, 팀원만이면 internal).
import CueHint from '../../components/Common/CueHint';
import React, { useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PlanQSelect, { type PlanQSelectOption } from '../../components/Common/PlanQSelect';
import CreateDrawer from '../../components/Common/CreateDrawer';
import LetterAvatar from '../../components/Common/LetterAvatar';
import { useAuth } from '../../contexts/AuthContext';
import { canManageProjectMembers as canManageProjectMembersOf } from '../../utils/projectMemberPerm';
import { listBusinessMembers, listProjects, listWorkspaceClients, type WorkspaceMemberRow, type WorkspaceClientRow, type ApiProject, type SupportedLang } from '../../services/qtalk';
import { isEnterAction } from '../../utils/imeKey';
import { clientOptionLabel } from '../../utils/clientLabel';
import { displayName } from '../../utils/displayName';

export interface NewChatFormData {
  title: string;
  project_id: number | null;
  // 새 프로젝트 인라인 생성 — 부모가 프로젝트 만들고 그 id 로 채팅 만든다.
  // null/undefined: 기존 또는 미연결. string: 새로 만들 프로젝트 이름.
  new_project_name?: string | null;
  client_id: number | null; // 고객 1명 직접 연결 가능 — 프로젝트와 독립
  // #259 — 고객이 링크로 들어올 방인가. 이것이 true 면 고객을 안 골라도 고객 대화방으로 만든다.
  //   여태 채널 유형은 "고객을 골랐는가" 로만 정해졌고, 그래서 **고객 없이 링크용 방을 만들 수가
  //   없었다.** 링크는 사람이 아니라 방에 붙는다.
  guest_link_room: boolean;
  participant_user_ids: number[];
  // 채팅 설정 (생성 시점에 같이 결정 — 만든 후 톱니에서 변경 가능)
  auto_extract_enabled: boolean;
  translation_enabled: boolean;
  translation_languages: SupportedLang[] | null;
  // 프로젝트 내부 방 — 프로젝트 멤버 모두 자동 참여(대표·관리자만 고를 수 있다 · 2026-11-24)
  project_auto_join: boolean;
}

const LANG_OPTIONS: { value: SupportedLang; label: string }[] = [
  { value: 'ko', label: '한국어' },
  { value: 'en', label: 'English' },
  { value: 'ja', label: '日本語' },
  { value: 'zh', label: '中文' },
  { value: 'es', label: 'Español' },
];

/** [+ 고객 추가] 로 잠깐 닫을 때 들고 나가는 입력값 — 다시 열 때 그대로 채운다(팝업 위 팝업 금지 — 2026-10-23) */
export interface NewChatDraft {
  title: string; projectId: number | null; newProjectName: string; participantIds: number[]; guestLinkRoom: boolean;
  autoExtract: boolean; translationOn: boolean; langA: SupportedLang; langB: SupportedLang;
  autoJoin?: boolean;
}

interface Props {
  businessId: number;
  open: boolean;
  /** 고객 칸 아래 [+ 고객 추가] — 호스트가 이 창을 닫고 고객 추가 드로어를 연다 */
  onAddClient?: (draft: NewChatDraft) => void;
  /** 다시 열 때 채울 입력값 + 방금 추가한 고객 */
  restore?: { draft: NewChatDraft; clientId: number | null } | null;
  preselectedProjectId?: number | null; // 특정 프로젝트 컨텍스트에서 열 때 기본 연결
  onClose: () => void;
  onCreate: (data: NewChatFormData) => void | Promise<void>;
}

const NewChatModal: React.FC<Props> = ({ businessId, open, preselectedProjectId, onClose, onCreate, onAddClient, restore }) => {
  // qsale = 고객 관계 글자(utils/clientLabel)
  const { t, i18n } = useTranslation(['qtalk', 'qsale']);
  const { user } = useAuth();
  const myId = user ? Number(user.id) : -1;

  const [title, setTitle] = useState('');
  // 디폴트는 프로젝트 미연결 — 사용자가 명시적으로 선택해야 연결.
  // preselectedProjectId 가 있어도 단순 hint 로만 사용 (자동 prefill X)
  // projectId === -1 → "새 프로젝트 만들기" 모드 (newProjectName 사용)
  const [projectId, setProjectId] = useState<number | null>(null);
  const [newProjectName, setNewProjectName] = useState('');
  const [participantIds, setParticipantIds] = useState<number[]>([]);
  const [clientId, setClientId] = useState<number | null>(null);
  const [guestLinkRoom, setGuestLinkRoom] = useState(false);
  const [members, setMembers] = useState<WorkspaceMemberRow[]>([]);
  const [clients, setClients] = useState<WorkspaceClientRow[]>([]);
  const [projects, setProjects] = useState<ApiProject[]>([]);
  const [submitting, setSubmitting] = useState(false);
  // 채팅 설정 — 생성 시점에 결정
  const [autoExtract, setAutoExtract] = useState(false);
  const [autoJoin, setAutoJoin] = useState(false);
  const [translationOn, setTranslationOn] = useState(false);
  const [langA, setLangA] = useState<SupportedLang>('ko');
  const [langB, setLangB] = useState<SupportedLang>('en');

  useEffect(() => {
    if (!open) return;
    const d = restore?.draft;
    setTitle(d?.title ?? '');
    setProjectId(d?.projectId ?? null); // 항상 미연결로 초기화 (preselectedProjectId 무시)
    setNewProjectName(d?.newProjectName ?? '');
    setParticipantIds(d?.participantIds ?? []);
    setClientId(restore?.clientId ?? null);
    setGuestLinkRoom(d?.guestLinkRoom ?? false);
    setSubmitting(false);
    setAutoExtract(d?.autoExtract ?? false);
    setAutoJoin(d?.autoJoin ?? false);
    setTranslationOn(d?.translationOn ?? false);
    setLangA(d?.langA ?? 'ko');
    setLangB(d?.langB ?? 'en');
    (async () => {
      try {
        const [mem, projs, cls] = await Promise.all([
          listBusinessMembers(businessId),
          listProjects(businessId).catch(() => [] as ApiProject[]),
          listWorkspaceClients(businessId).catch(() => [] as WorkspaceClientRow[]),
        ]);
        setMembers(mem.filter((m) => m.role !== 'ai' && m.user));
        setProjects(projs);
        setClients(cls.filter((c) => c.status !== 'archived'));
      } catch { /* ignore */ }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, businessId]);
  // 고객 추가 드로어가 끝나면 그 고객을 고른다(드로어는 닫힌 뒤 id 를 알려 준다 — 창이 먼저 열린다)
  useEffect(() => {
    if (open && restore?.clientId) setClientId(restore.clientId);
  }, [open, restore?.clientId]);

  // preselectedProjectId 는 더 이상 디폴트 prefill 에 사용 안 함.
  // 사용자가 좌측에서 프로젝트를 선택했더라도 새 채팅은 명시적 선택 필요.
  void preselectedProjectId;

  const memberOptions = useMemo(
    () => members
      .filter((m) => m.user_id !== myId && !participantIds.includes(m.user_id))
      // 워크스페이스 표시명 (BusinessMember.name) 우선 — 계정명 fallback
      .map((m) => ({ value: String(m.user_id), label: m.name || m.user?.name || `user ${m.user_id}` })),
    [members, participantIds, myId],
  );
  const projectOptions = useMemo(
    () => [
      { value: '__none__', label: t('newChat.noProject', '연결 안 함 (일반 대화)') },
      { value: '__new__', label: t('newChat.newProject', '+ 새 프로젝트 만들기') },
      ...projects.map((p) => ({ value: String(p.id), label: p.name })),
    ],
    [projects, t],
  );
  // 고객 옵션 — display_name → biz_name → company_name 순 fallback
  const clientName = (c: WorkspaceClientRow) => clientOptionLabel(c.display_name || c.biz_name || c.company_name || t('newChat.clientFallback', { defaultValue: '고객 #{{id}}', id: c.id }), c, t);
  const clientOptions = useMemo(
    () => [
      { value: '__none__', label: t('newChat.noClient', '고객 없음 (내부)') },
      ...clients.map((c) => ({ value: String(c.id), label: clientName(c) })),
    ],
    [clients, t],
  );

  const addParticipant = (userId: number) => {
    if (participantIds.includes(userId)) return;
    setParticipantIds((prev) => [...prev, userId]);
  };
  const removeParticipant = (userId: number) => {
    setParticipantIds((prev) => prev.filter((x) => x !== userId));
  };

  // «프로젝트 멤버 모두 자동 참여» — 기존 프로젝트의 내부 방 + 대표·관리자(서버와 같은 술어)일 때만 보인다. 고객방은 늘 끔.
  const showAutoJoin = projectId != null && projectId > 0 && clientId == null && !guestLinkRoom && canManageProjectMembersOf(user);
  const sameLang = langA === langB;
  // 새 프로젝트 모드는 이름 필수
  const newProjectValid = projectId !== -1 || newProjectName.trim().length > 0;
  // 프로젝트·고객·링크 없는 방은 참여자만 본다 — 아무도 안 고르면 «나만 보는 방» 이 된다. 1명 이상 골라야 만든다(2026-12-14).
  const needMember = projectId === null && clientId === null && !guestLinkRoom && participantIds.length === 0;
  const canSubmit = title.trim().length > 0 && !submitting && (!translationOn || !sameLang) && newProjectValid && !needMember;
  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      await onCreate({
        title: title.trim(),
        // -1 (새 프로젝트) 모드면 부모가 new_project_name 으로 처리. 그 외는 그대로.
        project_id: projectId === -1 ? null : projectId,
        new_project_name: projectId === -1 ? newProjectName.trim() : null,
        client_id: clientId,
        guest_link_room: guestLinkRoom,
        participant_user_ids: participantIds,
        auto_extract_enabled: autoExtract,
        translation_enabled: translationOn,
        translation_languages: translationOn ? [langA, langB] : null,
        project_auto_join: showAutoJoin && autoJoin,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CreateDrawer
      open={open}
      onClose={onClose}
      title={t('newChat.title', '새 대화 시작')}
      onSubmit={handleSubmit}
      submitting={submitting}
      submitLabel={t('newChat.create', '대화 만들기')}
      submitDisabled={!canSubmit}
      submitTestId="newchat-submit"
    >
          <Field>
            <Label>{t('newChat.name', '대화창 이름')} <Req>*</Req></Label>
            <Input autoFocus value={title} placeholder={t('newChat.namePh', '예: 4월 정기 미팅 / Acme 온보딩')}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => { if (isEnterAction(e) && (e.ctrlKey || e.metaKey)) handleSubmit(); }} />
          </Field>

          {/* 참여자는 이름 바로 아래 — 맨 아래(설정 6줄 밑)에 있어 고르지 않고 만들기 쉬웠다(2026-12-14 운영 «탁부장님 1:1» 이 혼자 방이 됐다) */}
          <Field data-testid="newchat-members">
            <Label>{t('newChat.members', '참여자')}</Label>
            <Hint>{t('newChat.membersHint', '워크스페이스 팀원 중 이 대화에 참여할 사람을 추가하세요.')}</Hint>
            {/* 프로젝트·고객 없는 팀 대화는 참여자만 본다(2026-10-09 보안 점검 2차 D3) — 동작이 바뀌었으니 화면이 말한다 */}
            {projectId === null && clientId === null && (
              <Hint>{t('newChat.privateNote', '프로젝트·고객과 연결하지 않은 대화는 참여자만 볼 수 있습니다. 대표·관리자도 참여자가 아니면 보지 못합니다.')}</Hint>
            )}
            {/* 프로젝트·고객 대화는 대표·관리자가 참여 없이 읽는다 — 만들 때 미리 알린다(2026-12-15 ADMIN_VISIBILITY) */}
            {(projectId !== null || clientId !== null) && (
              <Hint data-testid="newchat-admin-visible">{t('adminVisible.note', '프로젝트·고객 대화는 업무 기록이라, 참여자가 아니어도 대표·관리자가 볼 수 있어요. 참여자만 보는 대화는 팀 대화에서 만드세요.')}</Hint>
            )}
            <Chips>
              <MeChip>
                <LetterAvatar name={displayName(user, i18n.language) || t('newChat.me', '나')} size={20} />
                <span>{displayName(user, i18n.language) || t('newChat.me', '나')} ({t('newChat.me', '나')})</span>
              </MeChip>
              {participantIds.map((uid) => {
                const m = members.find((x) => x.user_id === uid);
                return (
                  <Chip key={uid}>
                    <LetterAvatar name={m?.name || m?.user?.name || String(uid)} size={20} />
                    <span>{m?.name || m?.user?.name || `#${uid}`}</span>
                    <ChipX type="button" onClick={() => removeParticipant(uid)} aria-label="remove">×</ChipX>
                  </Chip>
                );
              })}
            </Chips>
            {memberOptions.length > 0 && (
              <PlanQSelect
                size="sm" isClearable
                placeholder={t('newChat.addMemberPh', '+ 팀원 추가')}
                value={null}
                onChange={(opt) => {
                  const v = (opt as { value?: string } | null)?.value;
                  if (v) addParticipant(Number(v));
                }}
                options={memberOptions}
              />
            )}
            {needMember && <SmallError data-testid="newchat-need-member">{t('newChat.needMember')}</SmallError>}
          </Field>

          <Field>
            <Label>{t('newChat.project', '프로젝트 연결')}</Label>
            <Hint>{t('newChat.projectHint', '연결하면 프로젝트의 업무·이슈·메모가 함께 묶입니다. 건너뛰면 일반 대화로 만들어집니다.')}</Hint>
            <PlanQSelect
              size="md"
              value={projectId == null
                ? { value: '__none__', label: t('newChat.noProject', '연결 안 함 (일반 대화)') }
                : projectId === -1
                  ? { value: '__new__', label: t('newChat.newProject', '+ 새 프로젝트 만들기') }
                  : projectOptions.find((o) => o.value === String(projectId)) || null}
              onChange={(opt) => {
                const v = (opt as { value?: string } | null)?.value;
                if (!v || v === '__none__') { setProjectId(null); setNewProjectName(''); return; }
                if (v === '__new__') { setProjectId(-1); return; }
                setProjectId(Number(v));
                setNewProjectName('');
              }}
              options={projectOptions}
            />
            {projectId === -1 && (
              <Input
                autoFocus
                value={newProjectName}
                placeholder={t('newChat.newProjectPh', '새 프로젝트 이름') as string}
                onChange={(e) => setNewProjectName(e.target.value)}
                style={{ marginTop: 8 }}
              />
            )}
          </Field>

          <Field>
            <Label>{t('newChat.client', '고객 연결')}</Label>
            <Hint>{t('newChat.clientHint', '특정 고객과의 대화면 연결하세요. 프로젝트와 독립적으로 가능합니다.')}</Hint>
            <PlanQSelect
              size="md"
              value={clientId == null
                ? { value: '__none__', label: t('newChat.noClient', '고객 없음 (내부)') }
                : clientOptions.find((o) => o.value === String(clientId)) || null}
              onChange={(opt) => {
                const v = (opt as { value?: string } | null)?.value;
                setClientId(!v || v === '__none__' ? null : Number(v));
              }}
              options={clientOptions}
            />
            {onAddClient && clientId == null && (
              <AddClientLink type="button" data-testid="newchat-add-client"
                onClick={() => onAddClient({ title, projectId, newProjectName, participantIds, guestLinkRoom, autoExtract, translationOn, langA, langB, autoJoin })}>
                {t('newChat.addClient')}
              </AddClientLink>
            )}
          </Field>

          <Field>
            {/* #259 — 고객을 고르지 않아도 "링크로 들어올 방" 을 만들 수 있어야 한다.
                고객을 골랐으면 어차피 고객 대화방이므로 이 줄은 숨긴다(같은 말을 두 번 묻지 않는다). */}
            {clientId == null && (
              <>
                <Label>{t('newChat.guestRoom', '고객이 링크로 들어올 방')}</Label>
                <Hint>{t('newChat.guestRoomHint', '켜면 이 방에서 링크를 만들 수 있습니다. 고객은 로그인 없이 링크만으로 들어와 답할 수 있습니다.')}</Hint>
                <ToggleLine>
                  <ToggleSwitch>
                    <input type="checkbox" role="switch" aria-checked={guestLinkRoom}
                      data-testid="newchat-toggle-guest_link_room"
                      checked={guestLinkRoom} onChange={(e) => setGuestLinkRoom(e.target.checked)} />
                    <span />
                  </ToggleSwitch>
                </ToggleLine>
              </>
            )}
          </Field>

          <Field>
            <Label>{t('newChat.translation', '번역 표시')}</Label>
            <Hint>{t('newChat.translationHint', '사용 시 메시지에 두 언어가 함께 표시됩니다. 만든 뒤에도 대화방 설정(톱니)에서 바꿀 수 있습니다.')}</Hint>
            <ToggleLine>
              <ToggleSwitch>
                <input type="checkbox" role="switch" aria-checked={translationOn}
                  checked={translationOn} onChange={(e) => setTranslationOn(e.target.checked)} />
                <span>{t('newChat.translationEnable', '번역 표시 사용')}</span>
              </ToggleSwitch>
              <CueHint action="translation" unit="each" testId="newchat-translation-cost" />
            </ToggleLine>
            {translationOn && (
              <LangRow>
                <LangCol>
                  <SmallLabel>{t('newChat.langA', '언어 1')}</SmallLabel>
                  <PlanQSelect size="sm" isSearchable={false}
                    options={LANG_OPTIONS as unknown as PlanQSelectOption[]}
                    value={LANG_OPTIONS.find((o) => o.value === langA) as unknown as PlanQSelectOption}
                    onChange={(opt) => setLangA(((opt as PlanQSelectOption)?.value as SupportedLang) || 'ko')} />
                </LangCol>
                <LangSep>↔</LangSep>
                <LangCol>
                  <SmallLabel>{t('newChat.langB', '언어 2')}</SmallLabel>
                  <PlanQSelect size="sm" isSearchable={false}
                    options={LANG_OPTIONS as unknown as PlanQSelectOption[]}
                    value={LANG_OPTIONS.find((o) => o.value === langB) as unknown as PlanQSelectOption}
                    onChange={(opt) => setLangB(((opt as PlanQSelectOption)?.value as SupportedLang) || 'en')} />
                </LangCol>
              </LangRow>
            )}
            {translationOn && sameLang && <SmallError>{t('newChat.langSame', '두 언어를 다르게 선택하세요')}</SmallError>}
          </Field>

          <Field>
            <Label>{t('newChat.autoExtract', '자동 업무 추출')}</Label>
            <Hint>{t('newChat.autoExtractHint', '대화 내용을 분석해 업무 후보를 자동으로 모읍니다.')}</Hint>
            <ToggleLine>
              <ToggleSwitch>
                <input type="checkbox" role="switch" aria-checked={autoExtract}
                  checked={autoExtract} onChange={(e) => setAutoExtract(e.target.checked)} />
                <span>{t('newChat.autoExtractEnable', '메시지에서 업무 후보 자동 추출')}</span>
              </ToggleSwitch>
            </ToggleLine>
          </Field>

          {showAutoJoin && (
            <Field>
              <Label>{t('newChat.autoJoin', '프로젝트 멤버 자동 참여')}</Label>
              <Hint>{t('newChat.autoJoinHint', '켜면 지금 프로젝트 멤버 모두와, 앞으로 프로젝트에 추가되는 멤버가 이 대화에 들어옵니다. 끄면 아래에서 고른 사람만 들어옵니다.')}</Hint>
              <ToggleLine>
                <ToggleSwitch>
                  <input type="checkbox" role="switch" aria-checked={autoJoin} data-testid="newchat-toggle-auto_join"
                    checked={autoJoin} onChange={(e) => setAutoJoin(e.target.checked)} />
                  <span>{t('newChat.autoJoinEnable', '프로젝트 멤버 모두 들어오기')}</span>
                </ToggleSwitch>
              </ToggleLine>
            </Field>
          )}

    </CreateDrawer>
  );
};

export default NewChatModal;

// ─── styled (디자인 토큰 통일: EmptyState / AddDrawer 와 동일 팔레트) ───
const Field = styled.div`display:flex;flex-direction:column;gap:6px;`;
const Label = styled.label`font-size:0.8125rem;font-weight:600;color:#0F172A;`;
const Req = styled.span`color:#F43F5E;margin-left:2px;`;
const AddClientLink = styled.button`
  align-self:flex-start;margin-top:6px;min-height:32px;padding:0 10px;border-radius:8px;
  border:1px dashed #CBD5E1;background:#FFF;color:#0F766E;font-size:0.75rem;font-weight:600;cursor:pointer;font-family:inherit;
  &:hover{border-color:#14B8A6;background:#F0FDFA;}
  &:focus-visible{outline:none;box-shadow:0 0 0 3px rgba(20,184,166,0.2);}
`;
const Hint = styled.div`font-size:0.75rem;color:#94A3B8;line-height:1.5;margin-bottom:2px;`;
const ToggleLine = styled.div`margin-top:4px;`;
const ToggleSwitch = styled.label`
  display:inline-flex;align-items:center;gap:8px;font-size:0.8125rem;color:#0F172A;cursor:pointer;
`;
const LangRow = styled.div`display:flex;align-items:flex-end;gap:8px;margin-top:8px;`;
const LangCol = styled.div`flex:1;display:flex;flex-direction:column;gap:4px;`;
const LangSep = styled.div`font-size:0.875rem;color:#94A3B8;padding-bottom:8px;`;
const SmallLabel = styled.div`font-size:0.75rem;font-weight:600;color:#334155;`;
const SmallError = styled.div`font-size:0.75rem;color:#DC2626;margin-top:4px;`;
const Input = styled.input`
  height:40px;padding:0 12px;border:1px solid #E2E8F0;border-radius:8px;
  font-size:0.875rem;color:#0F172A;font-family:inherit;background:#FFF;
  &:focus{outline:none;border-color:#14B8A6;box-shadow:0 0 0 3px rgba(20,184,166,0.12);}
  &::placeholder{color:#CBD5E1;}
`;
const Chips = styled.div`
  display:flex;flex-wrap:wrap;gap:6px;padding:4px 0;
`;
const Chip = styled.span`
  display:inline-flex;align-items:center;gap:6px;padding:4px 8px 4px 4px;
  background:#F1F5F9;border-radius:999px;font-size:0.75rem;color:#0F172A;font-weight:500;
`;
const MeChip = styled(Chip)`
  background:#F0FDFA;color:#0F766E;font-weight:600;
`;
const ChipX = styled.button`
  width:18px;height:18px;display:flex;align-items:center;justify-content:center;
  background:transparent;border:none;color:#64748B;cursor:pointer;font-size:0.875rem;line-height:1;border-radius:50%;
  &:hover{background:#E2E8F0;color:#0F172A;}
`;
