import { useEscapeStack } from '../../hooks/useEscapeStack';
import { wallStringsToIso } from './calTz';
import { allDayIsoRange } from '../../utils/allDayDate';
import TzLines from './TzLines';
import TaskLinkPicker from '../../components/Common/TaskLinkPicker';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDraftKey, useDraftText } from '../../hooks/useDraftText';
import DraftRestoredNote, { combineDrafts } from '../../components/Common/DraftRestoredNote';
// 연결 입력 문구는 한 곳에서 온다 (화면마다 적으면 갈라진다)
import { CONNECT_PROMPT } from '../../components/Common/connectPrompts';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { clientOptionLabel } from '../../utils/clientLabel';
import { useAuth, apiFetch } from '../../contexts/AuthContext';
import { fetchMembers } from '../../services/memberList';
import type { CalendarEvent, EventCategory, EventVisibility } from './types';
import CategoryPicker from './CategoryPicker';
import { toDateKey } from './dateUtils';
import { reminderOptions, REMINDER_NONE } from './reminderOptions';
import PlanQSelect from '../../components/Common/PlanQSelect';
import CreateDrawer from '../../components/Common/CreateDrawer';
import CalendarPicker from '../../components/Common/CalendarPicker';
import RecurrencePicker from '../../components/Common/RecurrencePicker';
import { getVideoStatus, notifyEventMaterials, getCalendarPrefs } from '../../services/calendar';
import CalendarDefaultHint from './CalendarDefaultHint';
import GcalSyncRows, { type GcalTarget } from './GcalSyncRows';
import EventInviteField, { inviteNotifyPayload, inviteNeedsConfirm, type InviteValue } from './EventInviteField';
import { useMeetDraft } from './useMeetDraft';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import type { InvitePreview } from '../../services/calendar';
import AttachmentField from '../../components/Common/AttachmentField';
import { uploadMaterialFiles } from './EventMaterials';
import VisibilityField, { serializeVisibility, type VisibilityValue } from '../../components/Common/VisibilityField';
import { listWorkspaceClients, type WorkspaceClientRow } from '../../services/qtalk';
import { isEnterAction, enterSends } from '../../utils/imeKey';
import { formatDay } from '../../utils/dateFormat';
import EventPlaceField from './EventPlaceField';
import { Field, Label, AttachToggle, CheckboxLabel } from './eventFormStyles';
import { pickableMembers } from '../../utils/pickableMembers';

interface Props {
  initialStart: Date;
  // 음성 캡처('말로 추가') 등 외부에서 넘어온 초기값. 미전달이면 기존 동작 그대로(빈 폼).
  //   모달은 열릴 때 mount 되므로(부모의 `{showNewModal && <NewEventModal .../>}`) useState 초기값으로 1회만 적용된다.
  initialTitle?: string;
  initialDescription?: string;
  initialAllDay?: boolean;
  projects: Array<{ id: number; name: string; color?: string | null }>;
  /** 프로젝트 필터·프로젝트 «일정» 탭에서 열면 그 프로젝트로 시작한다(#461). */
  initialProjectId?: number | null;
  businessId?: number | null;
  onClose: () => void;
  /** 만든 일정을 돌려주면 미팅자료 알림(고른 경우)을 이어서 보낸다(#411). */
  onCreate: (payload: Partial<CalendarEvent>) => Promise<CalendarEvent | void> | void;
  /** Cue·음성 카드 [자세히 편집] (2026-11-18 Fable 설계) — 카드 값 그대로. 시각은 이미 워크스페이스 벽시계(utils/cueFormSeed) */
  seed?: EventFormSeed | null;
  /** 폼 맨 위 안내 한 줄 — 채팅 «+» 에서 열면 «이 대화방에 카드로 올라감» (2026-11-25) */
  notice?: React.ReactNode;
  fromTask?: { linkedTask: { id: number; title: string }; actionId: number | null; notice: React.ReactNode } | null; // 업무 «결과물 액션» 에서 열림(TASK_ACTIONS_DESIGN §4.2) — 업무 미리 연결 · 액션 id(담당자만) · 안내 띠
}

export interface EventFormSeed {
  end?: Date | null;
  location?: string;
  attendeeUserIds?: number[];
  attendeeClientIds?: number[];
  category?: EventCategory;
  /** Cue 가 고른 워크스페이스 분류 이름(시스템 code 가 아닐 때) — 폼이 이름으로 찾는다 */
  categoryName?: string;
  /** Cue create_event 의 visibility — private = 나만(L1) · team = 워크스페이스(L3) */
  team?: boolean;
  reminderMinutes?: number;
  createMeeting?: boolean;
  meetingUrl?: string;
  linkedTask?: { id: number; title: string } | null;
}

// 30분 스텝 시간 옵션 (00:00 ~ 23:30)
const TIME_OPTIONS = (() => {
  const arr: Array<{ value: string; label: string }> = [];
  for (let h = 0; h < 24; h += 1) {
    for (const m of [0, 30]) {
      const hh = String(h).padStart(2, '0');
      const mm = String(m).padStart(2, '0');
      arr.push({ value: `${hh}:${mm}`, label: `${hh}:${mm}` });
    }
  }
  return arr;
})();

const NewEventModal: React.FC<Props> = ({ initialStart, initialTitle, initialDescription, initialAllDay, projects, initialProjectId, businessId, onClose, onCreate, fromTask, seed, notice }) => {
  const { t, i18n } = useTranslation('qcalendar');
  const { t: tSale } = useTranslation('qsale');   // 고객 관계 글자(utils/clientLabel)
  const { t: tc } = useTranslation('common');   // 연결 문구 정본
  const { user } = useAuth();
  const bizId = user?.business_id || null;
  // 운영 #41 — 입력 시간의 기준 타임존(워크스페이스) 안내
  const wsTz = user?.workspace_timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const myTz = user?.timezone || null;   // 내 업무 시간대 — 다를 때만 TzLines 가 «내 시간» 줄을 그린다
  // 제목·설명 임시저장(2026-11-23 Irene «내용 입력하던 거 임시저장도 안되고 … 항상 다 날라가잖아») —
  //   빈 폼으로 연 «새 일정» 만. 말로 추가·Cue 카드·업무 결과물 액션처럼 첫 값을 들고 열리면 그 값이 정본이라 초안을 쓰지 않는다.
  //   닫기·새로고침에도 남고 만들기 성공 때만 지운다(실패 = onCreate 가 일정을 돌려주지 않음 → 그대로 둔다).
  const plainNew = initialTitle == null && initialDescription == null && !seed && !fromTask;
  const evTitleKey = useDraftKey('event-create', plainNew ? 'new:title' : null, bizId);
  const evDescKey = useDraftKey('event-create', plainNew ? 'new:desc' : null, bizId);
  const titleDraft = useDraftText(evTitleKey);
  const descDraft = useDraftText(evDescKey);
  const [titleLocal, setTitleLocal] = useState(initialTitle || '');
  const [descLocal, setDescLocal] = useState(initialDescription || '');
  const title = plainNew ? titleDraft.text : titleLocal;
  const setTitle = plainNew ? titleDraft.setText : setTitleLocal;
  const description = plainNew ? descDraft.text : descLocal;
  const setDescription = plainNew ? descDraft.setText : setDescLocal;
  const draftNote = combineDrafts(titleDraft, descDraft);
  const [location, setLocation] = useState(seed?.location || '');

  const [startDate, setStartDate] = useState<string>(toDateKey(initialStart));
  // 끝 날짜 기본 = 기본 끝 시각(시작 +1시간)이 떨어지는 날 — 23:30 칸을 누르면 끝은 **다음 날** 00:30 이다.
  //   여태 같은 날 00:30 이 되어 끝 < 시작 → [저장] 이 말없이 안 됐다(UX 점검 A6).
  const [endDate, setEndDate] = useState<string>(toDateKey(seed?.end && seed.end >= initialStart ? seed.end
    : (initialAllDay === true ? initialStart : new Date(initialStart.getTime() + 3600000))));
  const [startTime, setStartTime] = useState<string>(() => {
    const h = String(initialStart.getHours()).padStart(2, '0');
    const m = initialStart.getMinutes() >= 30 ? '30' : '00';
    return `${h}:${m}`;
  });
  const [endTime, setEndTime] = useState<string>(() => {
    const d = seed?.end && seed.end > initialStart ? new Date(seed.end) : new Date(initialStart.getTime() + 3600000);
    const h = String(d.getHours()).padStart(2, '0');
    const m = d.getMinutes() >= 30 ? '30' : '00';
    return `${h}:${m}`;
  });

  const [allDay, setAllDay] = useState(initialAllDay === true);
  const [rangeError, setRangeError] = useState(false);
  useEffect(() => { setRangeError(false); }, [startDate, endDate, startTime, endTime, allDay]);
  const [category, setCategory] = useState<EventCategory>(seed?.category || 'meeting');
  // 분류 정본 = id(워크스페이스가 정한 분류). 처음엔 code(시드)로 CategoryPicker 가 찾아 채운다
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const pickCategory = useCallback((c: { id: number; code: string | null }) => {
    setCategoryId(c.id); setCategory((c.code || 'other') as EventCategory);
  }, []);
  // ★ 알림 기본값 **1일 전**. 여태 만들면서 정할 수가 없어(이 모달에 항목 자체가 없었다)
  //   운영 일정 20건 중 3건만 켜져 있었고 **알림이 한 번도 안 나갔다**(Fable 실측 2026-09-05).
  //   종일 일정은 분 단위가 의미 없어 옵션 세트를 바꾼다(크론이 종일은 09:00 을 기준으로 잡는다).
  //   ★ PlanQSelect 의 value 는 string|number 라 null 을 못 쓴다 — "알림 없음" 은 센티넬(-1)로 두고
  //     서버로 보낼 때 null 로 바꾼다. 서버에서 null = 사용자가 고른 "없음", undefined = 안 보냄(기본 1일 전).
  const [reminderMinutes, setReminderMinutes] = useState<number>(
    seed?.reminderMinutes === undefined ? 1440 : (seed.reminderMinutes === 0 ? REMINDER_NONE : seed.reminderMinutes));
  // 참석자 — **알림을 받을 당사자**. Irene: "당사자들은 일정을 알게 알림 보내야지."
  //   여태 등록 화면에 참석자 칸이 없어, 공개 범위를 '특정 멤버'(L2)로 좁히지 않는 한
  //   알림이 만든 사람에게만 갔다(Fable 게이트 2026-09-05 · 1차 필수).
  //   참석자는 공개 범위와 다른 축이다 — 전체 공개 일정에도 "이 사람들이 온다" 가 있다.
  //   수락/거절이 달리는 유일한 구조라 알림 대상의 정본이기도 하다.
  //   ★ 2026-09-17 (#411) — **고객도 참석자다.** Irene: *"참석자는 멤버, 고객 선택 가능하게 하고
  //     프로젝트를 연결한 상태에서는 해당 멤버랑 고객만 나오게"*
  //     서버(`CalendarEventAttendee`)는 처음부터 `client_id` 를 받고 검증까지 했는데
  //     **화면이 멤버만 줬다** — 서버가 이미 허용하는 것을 사용자가 영영 못 하는 상태였다
  //     (memory `feedback_client_stricter_than_server_kills_feature`).
  //     한 목록에 섞이므로 값은 `u:<id>` / `c:<id>` 로 구분한다.
  const [attendeeKeys, setAttendeeKeys] = useState<string[]>(() => [
    ...(seed?.attendeeUserIds || []).map((id) => `u:${id}`),
    ...(seed?.attendeeClientIds || []).map((id) => `c:${id}`),
  ]);
  // 미팅자료(#411) — 업로드는 저장할 때 올린다(취소하면 남지 않게). 알리기는 고른 경우에만.
  const [matFileIds, setMatFileIds] = useState<number[]>([]);
  const [matPostIds, setMatPostIds] = useState<number[]>([]);
  const [matUploads, setMatUploads] = useState<File[]>([]);
  const [notifyMaterials, setNotifyMaterials] = useState(false);
  // #462 앱 알림 기본 보냄 + 2026-12-14 고객 메일 기본 켬·대화방은 주소 없는 고객이 있을 때 켬(EventInviteField)
  const [notify, setNotify] = useState<InviteValue>({ send: true, message: '', clientMail: true, clientChat: false });
  const [invitePreview, setInvitePreview] = useState<InvitePreview | null>(null);
  const [inviteConfirm, setInviteConfirm] = useState(false);
  const hasMaterials = matFileIds.length + matPostIds.length + matUploads.length > 0;
  const [linkedTask, setLinkedTask] = useState<{ id: number; title: string } | null>(fromTask?.linkedTask || seed?.linkedTask || null);   // 업무 연결
  const [matOpen, setMatOpen] = useState(false);

  // 종일이면 분 단위가 의미 없다 — 옵션 세트를 바꾼다(크론이 종일은 시작일 09:00 을 기준으로 잡는다).
  //   목록과 라벨은 상세 드로어와 **같은 모듈**에서 온다(reminderOptions.ts) — 각자 들고 있던
  //   동안 드로어가 같은 값을 "1440분 전" 이라 불렀고 여기 옵션 둘은 드로어에 아예 없었다.
  const reminderOpts = useMemo(
    () => reminderOptions(allDay, reminderMinutes, t),
    [allDay, reminderMinutes, t],
  );

  // 종일↔시간 전환 시 없는 옵션이 남지 않게 — 목록에 없으면 기본(1일 전)으로 되돌린다.
  useEffect(() => {
    if (!reminderOpts.some(o => o.value === reminderMinutes)) setReminderMinutes(1440);
  }, [reminderOpts, reminderMinutes]);

  // 이미 지난 알림인가 — 내일 회의를 오늘 늦게 만들면 "1일 전" 시각은 과거다. 조용히 안 가면 고장으로 보인다.
  const reminderPassed = useMemo(() => {
    if (reminderMinutes === REMINDER_NONE || !startDate) return false;
    try {
      const base = new Date(wallStringsToIso(startDate, allDay ? '09:00' : (startTime || '09:00'), wsTz));
      if (Number.isNaN(base.getTime())) return false;
      return base.getTime() - reminderMinutes * 60000 < Date.now();
    } catch { return false; }
  }, [reminderMinutes, startDate, startTime, allDay, wsTz]);
  // 카드에서 넘어왔고 범위를 줬으면(boolean) 그 값 — 안 줬으면(undefined) 내 «새 일정 기본»(아래 prefs) · Fable 7
  const seedTeam = typeof seed?.team === 'boolean' ? seed.team : undefined;
  const seedPrivate = seedTeam === false;
  const [visibility, setVisibility] = useState<EventVisibility>(seedPrivate ? 'personal' : 'business');
  // N+66 — 통합 visibility 5단계
  const [vis, setVis] = useState<VisibilityValue>({
    vlevel: seedPrivate ? 'L1' : 'L3', variant: seedPrivate ? 'L1' : 'L3', project_id: null, client_ids: [], target_member_ids: [],
  });
  const [clientsList, setClientsList] = useState<WorkspaceClientRow[]>([]);
  const [members, setMembers] = useState<Array<{ user_id: number; name: string; role: string }>>([]);
  useEffect(() => {
    if (!businessId) return;
    listWorkspaceClients(businessId).then(c => setClientsList(c.filter(x => x.status !== 'archived'))).catch(() => {});
    fetchMembers(businessId).then(r => r.json()).then(j => {
      if (j?.success && Array.isArray(j.data)) {
        setMembers(pickableMembers(j.data)); // 초대 대기·Cue 제외 — utils/pickableMembers (2026-11-12: 대기 행 id 가 사람 id 로 새던 것)
      }
    }).catch(() => {});
  }, [businessId]);
  const [projectId, setProjectId] = useState<number | ''>(initialProjectId || '');
  // 프로젝트를 고르면 **그 프로젝트의 멤버·고객만** 후보가 된다. 못 읽으면 전체로 떨어진다
  //   (좁히지 못했다고 고를 수 없게 만들면 «아무도 못 넣는» 상태가 된다).
  const [projScope, setProjScope] = useState<{ users: Set<number>; clients: Set<number> } | null>(null);
  useEffect(() => {
    if (!projectId) { setProjScope(null); return; }
    let dead = false;
    apiFetch(`/api/projects/${projectId}`).then(r => r.json()).then((j) => {
      if (dead || !j?.success) { setProjScope(null); return; }
      const d = j.data || {};
      // ★ 키 이름은 **`projectMembers` / `projectClients`** 다 (2026-09-17, Fable 12차 차단2).
      //   `members`/`clients` 로 읽었더니 둘 다 빈 Set 이 **non-null 로** 세팅돼
      //   **멤버·고객이 전부 걸러졌다** — «그 프로젝트 사람만» 의 정반대(아무도 못 넣는다).
      //   저장소 다른 6곳은 전부 `projectMembers` 로 읽고 있었다. 서버 응답을 눈으로 확인할 것.
      const users = new Set<number>((d.projectMembers || [])
        .map((m: { user_id?: number }) => Number(m.user_id)).filter(Boolean));
      // ★ **프로젝트 주인도 그 프로젝트 사람이다** (Fable 13차 비차단 ②).
      //   실측: 프로젝트를 만들어도 project_members 에 자동으로 안 들어간다(#57·#216 owner_user_id=5, 멤버 0).
      //   주최자 예외만으로는 «남이 만드는 회의에서 프로젝트 주인이 걸러지는» 자리가 남는다.
      if (Number(d.owner_user_id)) users.add(Number(d.owner_user_id));
      const clients = new Set<number>((d.projectClients || [])
        .map((c: { client_id?: number; id?: number }) => Number(c.client_id ?? c.id)).filter(Boolean));
      // ★ 좁혔는데 **아무도 안 남으면** 좁히지 않은 것으로 본다 — 빈 목록은 «고를 게 없다» 가 아니라
      //   대개 «내가 잘못 읽었다» 이고, 그 결과가 «아무도 못 넣는» 화면이다.
      if (users.size === 0 && clients.size === 0) { setProjScope(null); return; }
      setProjScope({ users, clients });
    }).catch(() => { if (!dead) setProjScope(null); });
    return () => { dead = true; };
  }, [projectId]);

  // 후보 목록 — 멤버 + 고객, 프로젝트가 걸려 있으면 그 범위로 좁힌다.
  //   ★ **주최자 본인은 항상 남긴다.** 프로젝트에 멤버가 0명인 경우가 실제로 있고(고객만 붙은 프로젝트),
  //     그때 나까지 걸러지면 «내 회의에 나를 못 넣는» 막다른 길이 된다(실측 project 57: 멤버 0 · 고객 1).
  const attendeeOptions = useMemo(() => {
    const mem = members
      .filter((m) => !projScope || projScope.users.has(m.user_id) || m.user_id === Number(user?.id))
      .map((m) => ({ value: `u:${m.user_id}`, label: m.name }));
    const cli = clientsList
      .filter((c) => !projScope || projScope.clients.has(Number(c.id)))
      .map((c) => ({
        value: `c:${c.id}`,
        // 고객임을 알리는 꼬리 + 관계(추가한 고객·초대 중·참여 중 — utils/clientLabel)
        label: clientOptionLabel(`${c.display_name || c.company_name || c.biz_name || `#${c.id}`} · ${t('form.attendeeClientTag', { defaultValue: '고객' })}`, c, tSale),
      }));
    return [...mem, ...cli];
  }, [members, clientsList, projScope, t, user?.id]);
  const [meetingUrl, setMeetingUrl] = useState(seed?.meetingUrl || '');
  // 만나는 곳 — [오프라인 | 온라인] 중 고른 쪽 칸만 보인다(2026-10-21 Irene «권고대로»: 장소·링크·Meet 줄이 늘 같이 떠 폼이 길었다).
  //   둘 다 쓰는 회의는 «+ … 도» 로 나머지 칸을 연다. 토글을 바꿔도 적은 값은 state 에 남고, 저장은 **보이는 칸만** 보낸다.
  const [placeMode, setPlaceMode] = useState<'offline' | 'online'>(
    (seed?.meetingUrl || seed?.createMeeting) && !seed?.location ? 'online' : 'offline');
  const [placeBoth, setPlaceBoth] = useState(!!((seed?.meetingUrl || seed?.createMeeting) && seed?.location));
  const showLocation = placeMode === 'offline' || placeBoth;
  const showOnline = placeMode === 'online' || placeBoth;
  // 구글 캘린더에 올릴지 — **팀/개인 각각** (계정이 다르므로 하나로 합치면 안 된다). 기본 둘 다 ON.
  const [gcalSyncWorkspace, setGcalSyncWorkspace] = useState(true);
  const [gcalSyncPersonal, setGcalSyncPersonal] = useState(true);
  // 내 «새 일정 기본»(내 업무 환경) — 도착 전에 사람이 만진 칸은 덮지 않는다 · 못 읽으면 지금 기본(팀·둘 다) 그대로(Fable 8)
  const visTouchedRef = useRef(seedTeam !== undefined);
  const gcalTouchedRef = useRef(false);
  useEffect(() => {
    if (!businessId) return;
    let dead = false;
    getCalendarPrefs(businessId).then((p) => {
      if (dead || !p) return;
      if (!visTouchedRef.current) {
        const priv = p.visibility === 'private';
        setVis((v) => ({ ...v, vlevel: priv ? 'L1' : 'L3', variant: priv ? 'L1' : 'L3' }));
        setVisibility(priv ? 'personal' : 'business');
      }
      if (!gcalTouchedRef.current) { setGcalSyncWorkspace(p.visibility === 'private' ? true : p.gcal_workspace); setGcalSyncPersonal(p.gcal_personal); }  // 나만의 팀 false 는 정규화 값 — 팀으로 바꾸면 켜진 채로(Fable 완료 검증 2)
    }).catch(() => {});
    return () => { dead = true; };
  }, [businessId]);
  // 비공개(L1)·팀비공개(L2)·personal 일정은 팀 캘린더로 나갈 수 없다(#126 유출 차단).
  //   서버가 어차피 막지만, 화면에서 미리 비활성 + 이유를 보여야 사용자가 규칙을 안다.
  const isPrivateVis = vis.vlevel === 'L1' || vis.vlevel === 'L2';
  // Meet 링크 — 누르면 바로 만든다(저장 전 초안 · useMeetDraft). 지금 입력한 제목·시간으로 구글에 임시 일정을 만들고 저장 때 최종값으로 고친다.
  const meetInput = useCallback(() => {
    const ok = !allDay && startDate && endDate;
    return { title: title.trim(), ...(ok ? { start_at: wallStringsToIso(startDate, startTime, wsTz), end_at: wallStringsToIso(endDate, endTime, wsTz) } : {}) };
  }, [allDay, startDate, endDate, startTime, endTime, wsTz, title]);
  const meet = useMeetDraft(businessId, meetInput);
  // 나만 보기로 바꾸면 Meet 을 걸 수 없다(서버 400) — 만든 링크를 버린다.
  useEffect(() => { if (isPrivateVis && meet.url) meet.discard(); }, [isPrivateVis, meet]);
  // 개인 캘린더는 쓰기 동의(calendar.events)까지 된 연결이 있을 때만 의미가 있다.
  const [personalCalWritable, setPersonalCalWritable] = useState(false);
  useEffect(() => {
    if (!bizId) return;
    apiFetch(`/api/me/external-connections?business_id=${bizId}`)
      .then(r => r.json())
      .then(j => {
        if (!j.success) return;
        setPersonalCalWritable((j.data || []).some(
          (c: { provider?: string; is_active?: boolean; can_write_calendar?: boolean | null }) =>
            c.provider === 'google_calendar' && c.is_active && c.can_write_calendar === true
        ));
      })
      .catch(() => {});
  }, [bizId]);
  // 사이클 N+13 — Daily.co 완전 교체, Google Meet 자동 생성으로 변경
  const [gcalConfigured, setGcalConfigured] = useState(false);
  // #242 — 토큰 존재와 쓰기 권한(gcalCanWrite)은 다르다. Meet 은 권한 기준.
  //   합산된 gcal_connected 는 더 쓰지 않는다 — 어느 축이 빠졌는지 구분이 안 돼 배너가
  //   직원에게 오너 전용 경로를 안내하던 원인이었다. 축별로 workspace_*/personal_* 를 쓴다.
  //   ★ gcalCanWrite 는 Meet 축이라 **개인 연동을 포함**한다. 팀 동기화 토글은 워크스페이스
  //     전용이므로 workspaceCanWrite 를 쓴다 — 섞으면 워크스페이스 미연결인데 팀 체크박스가 뜬다.
  const [gcalCanWrite, setGcalCanWrite] = useState(false);
  const [workspaceCanWrite, setWorkspaceCanWrite] = useState(false);
  // 개인 축 — 배너가 어느 연동을 가리킬지 결정한다. 워크스페이스 연동은 **오너 전용**이라
  //   (routes/cloud.js requireOwnerForCloud) 직원에게 그 경로를 안내하면 눌러도 403 이다.
  const [workspaceConnected, setWorkspaceConnected] = useState(false);
  const [personalConnected, setPersonalConnected] = useState(false);
  // 회의가 어느 계정에 개설되는지 — 'personal' 이면 본인 구글 계정이 호스트가 된다.
  const [meetSource, setMeetSource] = useState<'personal' | 'workspace' | null>(null);
  // «어디로 들어가는지» — 연결마다 고른 캘린더 하나(일정마다 고르지 않는다). 이름 null = 기본 캘린더.
  const [gcalTarget, setGcalTarget] = useState<GcalTarget | null>(null);
  const [rrule, setRrule] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    getVideoStatus(businessId || undefined)
      .then((s) => {
        setGcalConfigured(!!s.gcal_configured);
        setGcalCanWrite(!!s.gcal_can_write);
        setWorkspaceCanWrite(!!s.workspace_can_write);
        setWorkspaceConnected(!!s.workspace_connected);
        setPersonalConnected(!!s.personal_connected);
        setMeetSource(s.meet_source ?? null);
        setGcalTarget({
          teamEmail: s.workspace_account_email ?? null,
          teamCal: s.workspace_calendar_summary ?? null,
          personalEmail: s.personal_account_email ?? null,
          personalCal: s.personal_calendar_summary ?? null,
          canChangeTeam: !!s.can_reconnect_workspace,
        });
      })
      .catch(() => {
        setGcalConfigured(false); setGcalCanWrite(false);
        setWorkspaceCanWrite(false); setWorkspaceConnected(false);
        setPersonalConnected(false); setMeetSource(null); setGcalTarget(null);
      });
  }, [businessId]);
  // Cue·음성이 «화상 회의로» 를 넘기면(seed.createMeeting) 연동이 확인되는 대로 링크를 바로 만든다.
  const seedMeetRef = useRef(seed?.createMeeting === true);
  useEffect(() => {
    if (seedMeetRef.current && gcalCanWrite && !isPrivateVis && !meet.url && !meet.busy) { seedMeetRef.current = false; meet.create(); }
  }, [gcalCanWrite, isPrivateVis, meet]);

  // 오너 판정은 **이 모달이 다루는 워크스페이스** 기준이어야 한다. user.business_role 은 active
  //   워크스페이스의 역할이라 멀티 워크스페이스에서 businessId 와 어긋날 수 있다.
  const isOwnerHere = useMemo(() => {
    const target = businessId || bizId;
    if (!target) return false;
    const ws = user?.workspaces?.find((w) => w.business_id === target);
    return ws ? ws.role === 'owner' : user?.business_role === 'owner';
  }, [user, businessId, bizId]);

  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const dateTriggerRef = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  // ★ 터치 기기에서는 열자마자 커서를 넣지 않는다(2026-10-22) — 키보드가 바로 올라와 폼 절반을 덮고,
  //   날짜·시간을 먼저 고르려는 사람에게 방해가 됐다. 데스크탑은 종전대로 제목에 바로 입력.
  useEffect(() => { if (enterSends()) titleRef.current?.focus(); }, []);
  // Esc 는 공용 스택 — 이 창 위에 뜬 것(이미지 보기·확인창)이 먼저 닫힌다(2026-10-02)
  useEscapeStack(true, onClose);

  const dateLabel = useMemo(() => {
    const locale = i18n.language === 'en' ? 'en-US' : 'ko-KR';
    const fmt = (v: string) => formatDay(v, { locale, weekday: true });
    if (startDate === endDate) return fmt(startDate);
    return `${fmt(startDate)} ~ ${fmt(endDate)}`;
  }, [startDate, endDate, i18n.language]);

  const canSubmit = title.trim().length > 0 && !submitting;

  const handleSubmit = async (confirmedSend = false) => {
    if (!canSubmit) return;
    // ISO 변환 — 로컬 타임존 기준
    const mkISO = (dateStr: string, timeStr: string, endOfDay = false): string => {
      // 종일은 날짜 — UTC 자정 부호화(utils/allDayDate). 기기 자정으로 저장하면 다른 시간대에서 하루 밀렸다.
      if (allDay) return allDayIsoRange(dateStr, dateStr)[endOfDay ? 'end_at' : 'start_at'];
      // 입력한 시각은 **워크스페이스 시간대**의 시각이다(아래 안내 줄과 같은 말). 기기 시계로 읽지 않는다.
      return wallStringsToIso(dateStr, timeStr, wsTz);
    };
    const sISO = mkISO(startDate, startTime);
    const eISO = mkISO(endDate, endTime, true);
    if (new Date(eISO) < new Date(sISO)) { setRangeError(true); return; }   // 말없이 멈추지 않는다 — 이유를 보인다

    // 고객에게 메일·대화방으로 나갈 것이 있으면 먼저 묻는다(받을 주소를 적어서 — CLAUDE.md «외부 발송은 확인을 받는다»).
    if (!confirmedSend && inviteNeedsConfirm(notify, invitePreview)) { setInviteConfirm(true); return; }
    const useDraft = showOnline && !!meet.draftId && !isPrivateVis;
    if (useDraft) meet.consumed();   // 저장이 초안을 가져간다 — 창이 닫혀도 지우지 않게
    setSubmitting(true);
    // N+66 — vlevel 우선. hook 가 visibility 자동 동기.
    const ser = serializeVisibility(vis);
    // L2-project 가 선택되면 project_id 도 sync (정합)
    const finalProjectId = vis.variant === 'L2_project'
      ? ser.project_id
      : (projectId === '' ? null : Number(projectId));
    // 미팅자료 업로드 — 참석자가 열 수 있는 범위로 올라간다(서버 attach_for=event)
    let uploadedIds: number[] = [];
    if (matUploads.length && businessId) {
      try { uploadedIds = (await uploadMaterialFiles(businessId, matUploads, finalProjectId)).ids; }
      catch { uploadedIds = []; }
    }
    const materials = [
      ...[...matFileIds, ...uploadedIds].map((file_id) => ({ file_id })),
      ...matPostIds.map((post_id) => ({ post_id })),
    ];
    const created = onCreate({
      title: title.trim(),
      description: description.trim() || null,
      location: (showLocation && location.trim()) || null,
      start_at: sISO,
      end_at: eISO,
      all_day: allDay,
      category,
      ...(categoryId ? { category_id: categoryId } : {}),
      reminder_minutes: reminderMinutes === REMINDER_NONE ? null : reminderMinutes,
      visibility,  // backend hook 가 vlevel 우선 처리하므로 backward-compat
      project_id: finalProjectId,
      task_id: linkedTask ? linkedTask.id : null, ...(fromTask?.actionId ? { from_action_id: fromTask.actionId } as Partial<CalendarEvent> : {}),
      // 미리 만든 Meet 링크(초안)는 서버가 기억한 것을 붙인다 — 화면은 초안 번호만 보낸다(services/meetDraft).
      meeting_url: useDraft ? null : ((showOnline && meetingUrl.trim()) || null),
      meeting_provider: useDraft ? null : (showOnline && meetingUrl.trim() ? 'manual' : null),
      ...(useDraft ? { meeting_draft_id: meet.draftId } : {}),
      rrule,
      gcal_sync_workspace: gcalSyncWorkspace,
      gcal_sync_personal: gcalSyncPersonal,
      // N+66 — 통합 visibility
      vlevel: vis.vlevel,
      target_member_ids: ser.target_member_ids,
      attendees: attendeeKeys.map((k) => (k.startsWith('c:')
        ? { client_id: Number(k.slice(2)) }
        : { user_id: Number(k.slice(2)) })),
      target_client_ids: vis.variant === 'L4' ? ser.client_ids : [],
      attachments: materials,
      notify: inviteNotifyPayload(notify, invitePreview),
    } as unknown as Partial<CalendarEvent>);
    // 고른 경우에만 알린다. 실제로 붙은 자료가 없으면(볼 수 없는 자료는 서버가 거른다) 서버가 no_materials 로 보내지 않는다.
    //   ★ 생성 응답에는 첨부 목록이 실리지 않는다 — 그 길이로 판정하면 영영 안 보낸다(실측).
    if (notifyMaterials && materials.length && businessId) {
      Promise.resolve(created).then((ev) => {
        if (ev && ev.id) notifyEventMaterials(businessId, ev.id, false).catch(() => {});
      });
    }
    // #242 — 실패 경로에서 submitting 이 영영 안 풀려 버튼이 잠기던 것. 성공 시엔 모달이 사라지므로 무해.
    Promise.resolve(created).then((ev) => {
      // 만들어졌을 때만 초안을 지운다 — 실패를 삼키는 부모(handleCreate)는 아무것도 돌려주지 않는다
      if (plainNew && ev && (ev as CalendarEvent).id) { titleDraft.clear(); descDraft.clear(); }
    }).catch(() => {}).finally(() => setSubmitting(false));
  };

  return (
    <CreateDrawer
      open
      onClose={onClose}
      title={t('new')}
      wide
      onSubmit={() => handleSubmit()}
      submitting={submitting}
      submitLabel={t('button.create')}
      submitDisabled={!title.trim()} submitTestId="calendar-new-submit"
    >
          {notice}{fromTask?.notice}{plainNew && <DraftRestoredNote draft={draftNote} />}<Field>
            <TitleInput data-testid="new-event-title"
              ref={titleRef}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('form.titlePlaceholder')}
              onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && isEnterAction(e)) handleSubmit(); }}
            />
          </Field>

          <Grid2>
            <Field>
              <Label>{t('form.project')}</Label>
              <PlanQSelect
                size="sm"
                isClearable
                placeholder={tc(CONNECT_PROMPT.projectPick)}
                options={projects.map((p) => ({ value: p.id, label: p.name }))}
                value={projectId === '' ? null : { value: projectId, label: projects.find((p) => p.id === projectId)?.name || '' }}
                onChange={(opt) => setProjectId(opt ? Number((opt as { value: number | string }).value) : '')}
              />
            </Field>
            {/* 업무 연결 — 프로젝트 옆 한 줄(2026-10-07 «프로젝트, 업무연결은 최상단» · 2026-10-20 «1행으로») */}
            {!!businessId && (
              <Field>
                <Label>{t('taskLink.label', { defaultValue: '업무 연결' }) as string}</Label>
                <TaskLinkPicker businessId={businessId} value={linkedTask} onChange={setLinkedTask} />
              </Field>
            )}
          </Grid2>

          <Field>
            <Label>{t('form.category')}</Label>
            <CategoryPicker businessId={businessId} value={categoryId} fallbackCode={category}
              fallbackName={seed?.categoryName} autoResolve onChange={pickCategory} />
          </Field>

          <Field>
            <Label>{t('form.startAt')} – {t('form.endAt')}</Label>
            <DateRow>
              <DateTrigger
                ref={dateTriggerRef}
                type="button"
                onClick={() => setDatePickerOpen((x) => !x)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                <span>{dateLabel}</span>
              </DateTrigger>
              {!allDay && (
                <TimePair>
                  <TimeWrap>
                    <PlanQSelect
                      size="sm"
                      density="compact"
                      options={TIME_OPTIONS}
                      value={{ value: startTime, label: startTime }}
                      onChange={(opt) => {
                        if (!opt) return;
                        const v = (opt as { value: string }).value;
                        setStartTime(v);
                        // #123 — 시작시간 변경 시 종료시간이 기존 기간 유지하며 follow (구글 방식).
                        //   Fable D-1 — 같은 날짜일 때만. 멀티데이(startDate≠endDate)는 시각만으로 dur 계산 시 왜곡되므로 종료 시각 건드리지 않음.
                        if (startDate === endDate) {
                          const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
                          const dur = toMin(endTime) - toMin(startTime);
                          const newEnd = Math.min(toMin(v) + (dur > 0 ? dur : 60), 23 * 60 + 30);
                          setEndTime(`${String(Math.floor(newEnd / 60)).padStart(2, '0')}:${String(newEnd % 60).padStart(2, '0')}`);
                        }
                      }}
                    />
                  </TimeWrap>
                  <Dash>–</Dash>
                  <TimeWrap>
                    <PlanQSelect
                      size="sm"
                      density="compact"
                      options={TIME_OPTIONS}
                      value={{ value: endTime, label: endTime }}
                      onChange={(opt) => opt && setEndTime((opt as { value: string }).value)}
                    />
                  </TimeWrap>
                </TimePair>
              )}
            </DateRow>
            {rangeError && (
              <RangeError role="alert" data-testid="event-range-error">
                {t('newEvent.endBeforeStart', '끝나는 시각이 시작보다 앞이에요. 끝 날짜나 시각을 고쳐 주세요.')}
              </RangeError>
            )}
            {!allDay && startDate && endDate && (
              <TzLines wsTz={wsTz} myTz={myTz} testIdPrefix="new-event"
                startIso={wallStringsToIso(startDate, startTime, wsTz)} endIso={wallStringsToIso(endDate, endTime, wsTz)} />
            )}
            <CalendarPicker
              isOpen={datePickerOpen}
              startDate={startDate}
              endDate={endDate}
              anchorRef={dateTriggerRef}
              onClose={() => setDatePickerOpen(false)}
              onRangeSelect={(s, e) => {
                setStartDate(s);
                setEndDate(e || s);
              }}
            />
          </Field>

          <Row>
            <CheckboxLabel>
              <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
              <span>{t('form.allDay')}</span>
            </CheckboxLabel>
          </Row>

          <Field>
            <Label>{t('form.description')}</Label>
            <Textarea
              rows={3} value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder={t('form.descriptionPlaceholder')}
            />
          </Field>

          {/* 첨부파일 — 접어 둔다(2026-10-07 Irene: "설명, 파일첨부(접어두기), 장소…"). 이미 붙인 것이 있으면 펼친 채로. */}
          {!!businessId && !matOpen && !hasMaterials ? (
            <AttachToggle type="button" data-testid="new-event-materials-open" onClick={() => setMatOpen(true)}>
              + {t('materials.addToggle', { defaultValue: '파일 첨부' }) as string}
            </AttachToggle>
          ) : (!!businessId && (<Field data-testid="new-event-materials">
            <Label>{t('materials.title')}</Label>
            <AttachmentField
              businessId={businessId}
              uploads={matUploads}
              onUploadsChange={setMatUploads}
              existingFileIds={matFileIds}
              onExistingFileIdsChange={setMatFileIds}
              includePosts
              existingPostIds={matPostIds}
              onExistingPostIdsChange={setMatPostIds}
              projectId={projectId === '' ? null : Number(projectId)}
            />
            {hasMaterials && <TzHint>{t('materials.visibilityHint')}</TzHint>}
            {hasMaterials && attendeeKeys.length > 0 && (
              <CheckboxLabel>
                <input type="checkbox" checked={notifyMaterials} onChange={(e) => setNotifyMaterials(e.target.checked)}
                  data-testid="new-event-materials-notify" />
                <span>{t('materials.notifyOnCreate', { count: attendeeKeys.length })}</span>
              </CheckboxLabel>
            )}
          </Field>))}

          <EventPlaceField
            placeMode={placeMode} setPlaceMode={setPlaceMode} placeBoth={placeBoth} setPlaceBoth={setPlaceBoth}
            location={location} setLocation={setLocation} meetingUrl={meetingUrl} setMeetingUrl={setMeetingUrl}
            meet={meet}
            gcalConfigured={gcalConfigured} gcalCanWrite={gcalCanWrite} isPrivateVis={isPrivateVis}
            meetSource={meetSource} personalConnected={personalConnected}
            showWorkspaceReconnect={isOwnerHere && workspaceConnected && !workspaceCanWrite}
          />

          <Field>
            <Label>{t('form.attendees', { defaultValue: '참석자' }) as string}</Label>
            <PlanQSelect
              isMulti isSearchable
              menuPlacement="auto"
              placeholder={t('form.attendeesPh', { defaultValue: '함께할 사람을 고르세요' }) as string}
              value={attendeeKeys.map((k) => {
                const o = attendeeOptions.find((x) => x.value === k);
                if (o) return { value: k, label: o.label };
                // 프로젝트로 좁힌 뒤 범위 밖이 된 기선택 — 원시 키(`u:5`)를 보여주지 않는다.
                const id = Number(k.slice(2));
                const m = members.find((x) => x.user_id === id);
                const c = clientsList.find((x) => Number(x.id) === id);
                const name = k.startsWith('c:')
                  ? (c?.display_name || c?.company_name || c?.biz_name)
                  : m?.name;
                return { value: k, label: name || `#${id}` };
              })}
              options={attendeeOptions}
              onChange={(opts) => {
                const keys: string[] = [];
                if (Array.isArray(opts)) for (const o of opts) {
                  const v = (o as { value: string }).value;
                  if (v) keys.push(v);
                }
                setAttendeeKeys(keys);
              }}
            />
            <EventInviteField bizId={businessId} attendeeKeys={attendeeKeys} clients={clientsList} myId={Number(user?.id)}
              projectId={projectId === '' ? null : Number(projectId)} value={notify} onChange={setNotify} onPreview={setInvitePreview} />
          </Field>

          <Field>
            <Label>{t('recurrence.label')}</Label>
            <RecurrencePicker
              value={rrule}
              onChange={setRrule}
              anchorDate={startDate}
            />
          </Field>

          {/* N+66 — 공유 범위 통합 (KnowledgePage 와 동일 VisibilityField). 옛 personal/business 2 select 폐지. */}
          <Field>
            <Label>{t('form.visibility')}</Label>
            <VisibilityField
              value={vis}
              onChange={(v) => {
                visTouchedRef.current = true;
                setVis(v);
                // legacy visibility state 도 동기 (backward compat)
                setVisibility(v.vlevel === 'L1' ? 'personal' : 'business');
                // L2-project 선택 시 projectId 도 sync
                if (v.variant === 'L2_project' && v.project_id) setProjectId(v.project_id);
              }}
              projects={projects.map(p => ({ id: p.id, name: p.name }))}
              clients={clientsList.map(c => ({ id: c.id, display_name: c.display_name, biz_name: c.biz_name, company_name: c.company_name }))}
              members={members}
            />
            <CalendarDefaultHint isPrivateVis={isPrivateVis} workspaceCanWrite={workspaceCanWrite}
              personalCalWritable={personalCalWritable} gcalSyncPersonal={gcalSyncPersonal} />
          </Field>

          <Field>
            <Label>{t('form.reminder', { defaultValue: '알림' }) as string}</Label>
            <PlanQSelect
              value={reminderOpts.find(o => o.value === reminderMinutes) || reminderOpts[0]}
              options={reminderOpts}
              onChange={(o) => setReminderMinutes(Number((o as { value: number } | null)?.value ?? REMINDER_NONE))}
              isSearchable={false}
            />
            {/* 규칙을 설명하지 않고 **지금 상태**만 말한다 — 이미 지난 시각이면 안 간다(구글도 같다). */}
            {reminderPassed && (
              <TzHint>{t('form.reminderPassed', { defaultValue: '알림 시각이 이미 지나 이 일정은 알림이 가지 않습니다.' }) as string}</TzHint>
            )}
          </Field>

          {/* 구글 캘린더 연동 — 팀/개인은 **연결된 구글 계정이 다르다**. 각각 켜고 끈다.
              공개 범위 바로 아래에 둔다 — 어디로 나가는지가 공개 범위에 달렸기 때문.
              (화상 미팅 링크 항목 아래에 두면 회의 기능에 종속돼 보인다 — Irene 지적) */}
          {(workspaceCanWrite || personalCalWritable) && (
            <Field>
              <Label>{t('form.gcalSection')}</Label>
              <GcalSyncRows
                team={workspaceCanWrite ? { checked: gcalSyncWorkspace, onChange: (v) => { gcalTouchedRef.current = true; setGcalSyncWorkspace(v); } } : null}
                personal={personalCalWritable ? { checked: gcalSyncPersonal, onChange: (v) => { gcalTouchedRef.current = true; setGcalSyncPersonal(v); } } : null}
                isPrivateVis={isPrivateVis}
                target={gcalTarget}
              />
            </Field>
          )}
      <ConfirmDialog isOpen={inviteConfirm} onClose={() => setInviteConfirm(false)} variant="info"
        onConfirm={() => { setInviteConfirm(false); handleSubmit(true); }}
        title={t('invite.confirmTitle')} confirmText={t('invite.confirmOk') as string}
        message={[
          t('invite.confirmLead'),
          ...(notify.clientMail && invitePreview?.clients.some((c) => c.email)
            ? [t('invite.confirmMail', { list: invitePreview.clients.filter((c) => c.email).map((c) => `${c.name} <${c.email}>`).join(', ') })] : []),
          ...(notify.clientChat && invitePreview?.room ? [t('invite.confirmChat', { room: invitePreview.room.name || '' })] : []),
        ].join('\n')} />
    </CreateDrawer>
  );
};

export default NewEventModal;

// ── styled ──
const TitleInput = styled.input`
  font-size: 1.25rem; font-weight: 700; color: #0F172A; letter-spacing: -0.3px;
  border: none; outline: none; padding: 4px 0; background: transparent;
  border-bottom: 1px solid transparent;
  &:focus { border-bottom-color: #14B8A6; }
  &::placeholder { color: #94A3B8; font-weight: 500; }
`;

const DateRow = styled.div`
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
`;
const TzHint = styled.div`
  font-size: 0.6875rem; font-weight: 500; color: #94A3B8; margin-top: 4px;
`;
const DateTrigger = styled.button`
  display: inline-flex; align-items: center; gap: 8px;
  padding: 9px 12px; border: 1px solid #CBD5E1; border-radius: 8px;
  background: #fff; color: #0F172A; font-size: 0.8125rem; font-weight: 500; cursor: pointer;
  svg { color: #64748B; flex-shrink: 0; }
  &:hover { border-color: #14B8A6; }
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.12); }
`;
const TimePair = styled.div`
  display: inline-flex; align-items: center; gap: 6px;
`;
const TimeWrap = styled.div` width: 112px; `;
const Dash = styled.span` color: #94A3B8; font-size: 0.8125rem; `;

const Grid2 = styled.div` display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; `;
const Row = styled.div` display: flex; gap: 16px; `;
const Textarea = styled.textarea`
  padding: 9px 11px; border: 1px solid #CBD5E1; border-radius: 8px;
  font-size: 0.8125rem; color: #0F172A; outline: none; resize: vertical;
  font-family: inherit;
  &:focus { border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.12); }
`;

const RangeError = styled.div`
  margin-top: 6px; font-size: 0.8125rem; color: #dc2626;
`;
