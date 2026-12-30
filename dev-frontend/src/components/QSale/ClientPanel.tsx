// ClientPanel — Q sale 우측 패널. **어디서 열든 한 벌이다.**
//
// Irene 2026-09-13: *"q sale 우측패널은 모두 동일해야 해. 상담에서 열든 고객에서 열든 우측 패널은
//   고객에서 연 창이야. 액션버튼도 모두 동일해야 하고. 어떻게 보든 무슨 상관이야. 상담 종류에 따라
//   다르고 고객 기준으로 저장하고 고객기준으로 응대하는 거야. … 전체 프로필에 나오는 거 다 우측패널에
//   나와야해. 그리고 수정 입력 추가 등 기능 우측패널에서 모두 되는 거야."*
//
// ★ 계약 (docs/Q_SALE_DESIGN.md §N.1)
//   · 저장·응대의 단위는 **고객**이다. 상담 종류(메일·채팅·전화·게스트링크)는 **표시 축**일 뿐
//     화면을 가르지 않는다. 2026-09-13 이전에는 `isInquiry` 로 패널이 **두 벌**이라
//     문의로 열면 고객 기능(기록·다음 연락·업무·연결·단계·청구)이 통째로 없었다.
//   · 상담에서 열었다는 사실은 **상단 문의 박스 하나**로만 표현한다. 그 아래는 고객 패널 그대로다.
//   · 아직 고객이 아닌 문의는 **여는 것만으로는 아무것도 만들지 않는다.** 저장이 필요한 첫 액션에서
//     확인을 받고 `prospect` 를 만든 뒤 그 액션을 이어서 실행한다(`withClient`).
//     ★ 그 자동 등록은 **초대 메일을 보내지 않는다** — 기록을 남겼을 뿐인데 고객에게 메일이 나가면 안 된다
//       (CLAUDE.md "외부 발송은 확인을 받는다"). 초대는 [초대] 버튼의 몫이다.
//
// ★ 정본은 `GET /api/sale/:biz/clients/:id` 하나다. 화면마다 따로 모으면 반드시 갈라진다.
//   목록용 직렬화는 이메일을 하나로 접지만(초대→계정→청구), 상세는 **종류별로 펴서** 내려온다.
import PersonName from '../Common/PersonName';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
// 실시간 — 이 패널은 소켓도 복귀 갱신도 없이 열려 있었다(CLAUDE.md 운영 안정성 16). 전체 프로필과 같은 두 벌을 쓴다.
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { onSocket } from '../../services/socket';
import DetailDrawer from '../Common/DetailDrawer';
import ActionButton from '../Common/ActionButton';
import OverflowMenu, { type OverflowItem } from '../Common/OverflowMenu';
import LetterAvatar from '../Common/LetterAvatar';
import PersonBasics, { EmailLink, fromClient } from '../People/PersonBasics';
import { useChromeNav } from '../../hooks/useChromeNav';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import {
  getSaleClient, setSaleStage, getSaleTimeline, patchSaleClient,
  type SaleClientDetail, type LostReason, type TimelineItem, type TimelineType,
  type SaleInboxItem, type InboxThreadSummary,
} from '../../services/sale';
import { makeContract, invoiceLinkFor, projectLinkFor, openConsultNote } from './clientMakeActions';
import { apiFetch } from '../../contexts/AuthContext';
// 등록(+초대)은 한 벌 — 상담 목록·확인 필요·이 패널이 같은 함수를 부른다
import { registerInquiryAsClient } from '../../services/saleRegister';
// 히스토리는 상세와 **같은 컴포넌트**로 그린다 — 패널과 전체페이지가 다르면 고장으로 읽힌다
import ClientTimeline from '../Clients/ClientTimeline';
// 업무·파일·프로젝트 연결 — 전체 프로필과 같은 한 벌(따로 그리면 갈라진다)
import ClientLinksSection from './ClientLinksSection';
// 프로필 입력 — 전체 프로필과 **같은 폼**. 여기서 고칠 수 있어야 한다(Irene 2026-09-13)
import ClientProfileForm from './ClientProfileForm';
import { useClientRelationActions } from './useClientRelationActions'; // 초대·직접 관리·보관 · 상태 배너/사업자·메모/이력은 ../Clients
import { loadClientOrFallback, type ClientLoadResult } from './clientDetailLoad';
import InquiryInfoBox from './InquiryInfoBox';
import { SegmentedToggle, SegmentedBtn } from '../Common/segmentedToggle';
import DetailFallback from '../Common/DetailFallback';
import ClientStatusBanner from '../Clients/ClientStatusBanner';
import FlowStrip, { useFlow } from '../WorkFlow/FlowStrip';
import { getClientFlow } from '../../services/workFlow';
import ClientRecordSections from '../Clients/ClientRecordSections';
import ClientAuditHistory from '../Clients/ClientAuditHistory';
import ClientAddDrawer from '../Clients/ClientAddDrawer';
import { putClientFields } from '../../services/sale';
import { useAuth } from '../../contexts/AuthContext';
import { openSaleTimelineItem } from '../../utils/saleTimelineTarget';
// 불발 사유 창은 **공용**(상세 페이지와 같은 것) — 여기서 단계만 넘기면 왜 깨졌는지가 원장에 안 남는다
import LostReasonModal from './LostReasonModal';
// 단계 칩은 전체 프로필과 **같은 것**을 쓴다 — 화면마다 따로 그리면 동작이 갈라진다.
import ChipPopover from '../Common/ChipPopover';
import { OptionList, OptionBtn, OptName, OptHint } from '../Common/optionList';
import { SALE_STAGES, type SaleStage } from '../../services/sale';
// 되돌릴 수 없는 일(외부 발송·원장 생성) 앞에서는 묻는다
import ConfirmDialog from '../Common/ConfirmDialog';
// 상담 관리의 다음 액션 — 상세 페이지와 **같은 창**을 쓴다(자리마다 다른 동작을 만들지 않는다)
import RecordModal from './RecordModal';
import NextContactModal, { NextContactLine } from './NextContactModal';
import TaskCreateForm from '../QTask/TaskCreateForm';
import { actsAsPlatformAdmin } from '../../utils/platformRole';

/** 상담에서 열었을 때 **상단 문의 박스**가 그리는 값 — 원본에서 가져올 수 있는 것은 다 넣는다.
 *  ★ 고객으로 등록된 상담(`ref.kind === 'client'`)도 이 박스를 갖는다 — 그 건이 무엇이었는지는
 *    등록 여부와 무관하게 보여야 한다(Irene: "상담탭에서 열면 해당 내용을 문의정보로 상단에"). */
export interface InquiryView {
  /** 원본 참조 — 자동 등록이 이것을 서버로 넘긴다 */
  ref: SaleInboxItem['ref'];
  who: string | null;
  email: string | null;
  company: { name: string; estimated: boolean } | null;
  title: string | null;
  preview: string | null;
  at: string | null;
  needsReply: boolean;
  source: string;
  /** 등록 가능하면 누를 수 있다(링크 없는 순수 대화방은 서버가 못 받는다) */
  canRegister: boolean;
  emailVerified?: boolean;
  /** 원본 화면 경로 — [보기] 가 목록과 **같은 곳**으로 간다(경로를 화면마다 조립하지 않는다) */
  openPath: string;
  /** 요약할 메일 스레드(utils/saleInquiryView.mailThreadIdOf) */
  mailThreadId?: number | null;
  /** 같은 사람의 메일이 한 줄로 묶였으면 그 스레드들(최신순) — 2026-10-23 services/saleMailBundle */
  threads?: InboxThreadSummary[];
}

interface Props {
  businessId: number;
  clientId: number | null;
  /** 상담·확인 필요에서 열었을 때 그 건. `clientId` 와 **함께** 올 수 있다(등록된 상담) */
  inquiry?: InquiryView | null;
  onClose: () => void;
  /** 단계·프로필·기록이 바뀌면 부모 목록도 다시 읽는다 */
  onChanged?: () => void;
  /** 미등록 문의를 고객으로 등록(+초대) — 부모가 목록 갱신까지 맡는다 */
  onRegister?: () => void;
  /** 액션 결과(등록 실패·초대 실패 등) — 부르는 쪽이 자기 문구로 번역해 넘긴다.
   *  ★ 패널 안에서 일어난 일은 패널 안에서 말한다. 목록 바닥에만 적으면 패널에 가려 안 보인다. */
  notice?: string | null;
  /** 목록 행이 이미 아는 이름 — 상세를 읽는 동안 머리줄이 «—» 로 비지 않게 */
  previewName?: string;
  /** 등록 진행 중 — 버튼 중복 제출 가드 */
  registerBusy?: boolean;
}

const HISTORY_PAGE = 20;
const HISTORY_CHANNELS: TimelineType[] = ['chat', 'email', 'task', 'invoice', 'interaction', 'stage', 'guest', 'note'];

const ClientPanel: React.FC<Props> = ({
  businessId, clientId, inquiry = null, onClose, onChanged, onRegister, registerBusy = false,
  notice = null, previewName = '',
}) => {
  const { t } = useTranslation('qsale');
  const navigate = useChromeNav();
  const { user } = useAuth(); // 관리 행위(사업자·증빙·메모·재발송·보관) = 대표·플랫폼 관리자(옛 설정 > 고객 과 같은 선)
  const canManage = user?.business_role === 'owner' || actsAsPlatformAdmin(user);
  const [inviteFormOpen, setInviteFormOpen] = useState(false);
  // 시각은 목록과 **같은 포맷터**로 — 날 ISO 문자열을 그대로 내보내면 사람이 읽는 값이 아니다
  const { formatDateTime } = useTimeFormat();

  // ── 실효 고객 id ──────────────────────────────────────────────
  //   부모가 준 고객 id 가 없으면, 첫 액션에서 자동 등록으로 생긴 id 를 쓴다.
  //   ★ 대상이 바뀌면 **반드시 잊는다** — 안 그러면 다음 문의에 앞 고객의 원장이 붙는다
  //     (memory feedback_scope_key_split_but_content_mixed 와 같은 계열).
  const [autoId, setAutoId] = useState<number | null>(null);
  const inquiryKey = inquiry ? `${inquiry.ref.kind}:${inquiry.ref.id}` : '';
  useEffect(() => { setAutoId(null); }, [clientId, inquiryKey]);
  const cid = clientId ?? autoId;
  // 고객 업무 흐름 — 고객 탭 첫 블록(좁은 패널 모양 · Fable 5·7)
  const flow = useFlow(businessId && cid ? () => getClientFlow(businessId, cid) : null, [businessId, cid]);
  // 위쪽 탭 — 상담에서 열면 «상담 내용», 고객 목록에서 열면 «고객 정보» 가 먼저. 대상이 바뀌면 그 기본값으로.
  const [ptab, setPtab] = useState<'consult' | 'client'>(inquiry ? 'consult' : 'client');
  const hasInquiry = !!inquiry;
  useEffect(() => { setPtab(hasInquiry ? 'consult' : 'client'); }, [clientId, inquiryKey, hasInquiry]);

  // ★ 읽어 온 값은 **그 고객 id 와 짝**으로만 쓴다(2026-10-23, Irene «고객 누르면 우측 패널이 너무 늦게 나와. 꼬인 것 같아»).
  //   옛: 고객 A 를 보다 B 를 누르면 B 응답이 올 때까지 A 의 이름·프로필 폼·히스토리가 B 패널에 그대로 떠 있었다
  //   (사용자에게는 «엉뚱한 게 떠 있다가 한참 뒤에 바뀐다»). 폼이 그 사이 B 로 저장할 수도 있었다.
  const [rawData, setData] = useState<SaleClientDetail | null>(null);
  const data = rawData && cid != null && rawData.id === cid ? rawData : null;

  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const [fallback, setFallback] = useState<ClientLoadResult | null>(null);

  // 히스토리 — **패널에서 전체를 본다**(Irene: "전체 히스토리보기는 뭐야. 다 나오는데").
  //   그래서 balanced(채널 쿼터)를 쓰지 않는다 — 커서 페이지네이션에서는 건너뛴 항목이 커서를 거짓으로 만든다.
  const [items, setItems] = useState<TimelineItem[]>([]);
  const itemsCidRef = useRef<number | null>(null);
  const [histLoading, setHistLoading] = useState(false);
  const [histMore, setHistMore] = useState(false);
  const beforeRef = useRef<string | null>(null);

  const loadHistory = useCallback(async (opts: { more?: boolean } = {}) => {
    if (!cid) { setItems([]); setHistMore(false); beforeRef.current = null; itemsCidRef.current = null; return; }
    // 대상이 바뀌었으면 앞 고객의 히스토리를 먼저 치운다(응답을 기다리는 동안 남의 기록을 보여 주지 않게)
    if (!opts.more && itemsCidRef.current !== cid) { setItems([]); setHistMore(false); beforeRef.current = null; }
    itemsCidRef.current = cid;
    setHistLoading(true);
    try {
      // ★ 채널을 **명시**한다 — 안 넘기면 서버 기본값이 적용돼 `note`(메모 모아보기)가 빠진다.
      const out = await getSaleTimeline(businessId, cid, {
        limit: HISTORY_PAGE,
        before: opts.more ? beforeRef.current : null,
        channels: HISTORY_CHANNELS,
      });
      if (itemsCidRef.current !== cid) return; // 그 사이 다른 고객으로 넘어갔다 — 늦게 온 응답은 버린다
      setItems((prev) => (opts.more ? [...prev, ...(out.items || [])] : (out.items || [])));
      setHistMore(!!out.has_more);
      beforeRef.current = out.next_before || null;
    } catch { if (!opts.more) { setItems([]); setHistMore(false); } }
    finally { setHistLoading(false); }
  }, [businessId, cid]);

  // 액션(메모·다음 연락·업무 추가) 뒤에 다시 읽는 길 — 프로필과 히스토리를 **같이** 되읽는다
  const reload = useCallback(async () => {
    if (!cid) return;
    try { const d = await getSaleClient(businessId, cid); setData((prev) => (d.id === cid ? d : prev)); onChanged?.(); }
    catch { setError(true); }
    void loadHistory();
  }, [businessId, cid, onChanged, loadHistory]);

  useEffect(() => { void loadHistory(); }, [loadHistory]);

  // 실시간 — 다른 사람이 이 고객의 업무·메모·단계를 바꾸면 패널이 스스로 따라간다(CLAUDE.md 운영 안정성 16).
  //   전체 프로필과 **같은 이벤트 목록**을 듣는다 — 두 화면이 서로 다른 것을 들으면 한쪽만 조용히 낡는다.
  useEffect(() => {
    if (!cid) return undefined;
    let pending: number | null = null;
    const debounced = () => {
      if (pending) return;
      pending = window.setTimeout(() => { pending = null; void reload(); }, 250);
    };
    const offs = [
      onSocket('client:updated', debounced),
      onSocket('interaction:new', debounced),
      onSocket('interaction:updated', debounced),
      onSocket('interaction:deleted', debounced),
      onSocket('task:new', debounced),
      onSocket('task:updated', debounced),
      onSocket('task:deleted', debounced),
      onSocket('mail:updated', debounced),
    ];
    return () => { if (pending) window.clearTimeout(pending); offs.forEach((off) => off()); };
  }, [cid, reload]);
  useVisibilityRefresh(reload);

  useEffect(() => {
    if (!cid) { setData(null); return; }
    let alive = true;
    setError(false); setFallback(null);
    void loadClientOrFallback(businessId, cid).then((r) => {
      if (!alive) return;
      if (r.data) setData(r.data); else { setError(true); setFallback(r); }
    });
    return () => { alive = false; };
  }, [businessId, cid]);

  // ── 첫 액션에서 자동 등록 ─────────────────────────────────────
  //   Irene 결정(2026-09-13): 여는 것만으로는 아무것도 만들지 않는다. 저장이 필요한 액션을
  //   처음 누를 때 한 번 묻고 `prospect` 를 만든 뒤 **그 액션을 이어서** 실행한다.
  //   ★ 액션마다 이 흐름을 베끼지 않는다 — 문은 `withClient` 하나다.
  const pendingRef = useRef<((id: number) => void) | null>(null);
  const [ensureAsk, setEnsureAsk] = useState(false);
  const [ensuring, setEnsuring] = useState(false);

  const withClient = useCallback((run: (id: number) => void) => {
    if (cid) { run(cid); return; }
    if (!inquiry || !inquiry.canRegister) return;
    pendingRef.current = run;
    setEnsureAsk(true);
  }, [cid, inquiry]);

  const ensureClient = useCallback(async () => {
    if (!inquiry || ensuring) return;
    setEnsuring(true); setLocalNotice(null);
    try {
      // ★ 원장(문의)만 만든다. 초대 메일은 [초대] 버튼에서 확인을 받고 보낸다.
      const out = await registerInquiryAsClient(businessId, {
        ref: inquiry.ref, who: inquiry.who, email: inquiry.email, company: inquiry.company,
      });
      if (!out.ok || !out.clientId) {
        setLocalNotice(out.message === 'relay_sender_use_manual' ? t('inbox.relayUseManual') as string : (out.message || (t('error.saveFailed') as string)));
        return;
      }
      setAutoId(out.clientId);
      onChanged?.();
      const run = pendingRef.current;
      pendingRef.current = null;
      if (run) run(out.clientId);
    } catch { setLocalNotice(t('error.saveFailed') as string); }
    finally { setEnsuring(false); }
  }, [businessId, inquiry, ensuring, onChanged, t]);

  const [lostOpen, setLostOpen] = useState(false);
  // 다음 액션 — 기록(상담) · 다음 연락(일정) · 업무 추가. 청구·프로젝트는 그 화면으로 넘긴다.
  const [recordOpen, setRecordOpen] = useState(false);
  const [nextOpen, setNextOpen] = useState(false);
  const [deleteAsk, setDeleteAsk] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);

  const applyStage = useCallback(async (
    // 칩이 7단계를 모두 넘긴다 — 여기서 'won'|'lost' 로 좁히면 나머지 다섯은 **조용히 막힌다**.
    stage: SaleStage,
    extra?: { lost_reason?: LostReason; lost_note?: string },
  ) => {
    if (!cid || busy) return;
    setBusy(true);
    try {
      // ★ 시그니처는 **객체**다(`{ to, reason?, lost_reason?, lost_note? }`). 문자열을 넘기면 서버가 단계를 못 읽는다.
      await setSaleStage(businessId, cid, { to: stage, ...(extra || {}) });
      const fresh = await getSaleClient(businessId, cid);
      setData(fresh);
      onChanged?.();
    } catch { setError(true); } finally { setBusy(false); }
  }, [businessId, cid, busy, onChanged]);

  // 불발은 **사유를 받고** 넘긴다 — 사유 없이 닫으면 왜 깨졌는지가 원장에 남지 않는다.
  const changeStage = useCallback((stage: SaleStage) => {
    if (stage === 'lost') { setLostOpen(true); return; }
    void applyStage(stage);
  }, [applyStage]);

  // 프로필 저장 — 전체 프로필과 **같은 라우트**(patchSaleClient). 실패는 던져야 ! 뱃지가 뜬다.
  const saveProfile = useCallback(async (patch: Record<string, unknown>) => {
    if (!cid) return;
    await patchSaleClient(businessId, cid, patch);
    await reload();
  }, [businessId, cid, reload]);

  // 계정 이메일과 초대 이메일이 **실제로 다를 때만** 나눠 보여준다(같으면 한 줄).
  //   둘 중 하나만 있는 경우도 "다르지 않다" — 나눠 놓으면 빈 줄이 생긴다.
  const sameEmail = !data?.contact?.account_email || !data?.contact?.invite_email
    || data.contact.account_email.toLowerCase() === data.contact.invite_email.toLowerCase();
  // 초대 · 계정 없이 정식 고객으로 — 판정·확인창·호출은 한 훅(useClientRelationActions)
  const relation = useClientRelationActions({ businessId, cid, data, busy, setBusy, setError, reload, t, canManage, setNotice: setLocalNotice });
  const { canInvite } = relation;

  // 고객 삭제 — **되돌릴 수 없다.** 설정의 고객 목록과 **같은 라우트**를 부른다(두 벌로 만들지 않는다).
  const deleteClient = useCallback(async () => {
    if (!cid || busy) return;
    setBusy(true);
    try {
      const r = await apiFetch(`/api/clients/${businessId}/${cid}`, { method: 'DELETE' });
      if (!r.ok) {
        const j = await r.json().catch(() => null);
        // 정기 구독·게스트 링크가 남은 고객은 서버가 409 로 막는다(지우면 DB 가 거절 — 옛 500). 이유를 말한다.
        setLocalNotice(j?.message === 'client_has_billing_or_links' ? (t('action.deleteClientBlocked') as string) : (j?.message || (t('error.saveFailed') as string)));
        return;
      }
      onChanged?.();
      onClose();           // 지운 고객의 패널을 열어둘 이유가 없다
    } catch { setLocalNotice(t('error.saveFailed') as string); }
    finally { setBusy(false); }
  }, [businessId, cid, busy, onChanged, onClose, t]);

  // 계약서 — 이 고객의 프로젝트 문서로 만든다(components/QSale/clientMakeActions — 상세 페이지와 한 벌)
  const createContract = useCallback(async (forId: number) => {
    if (busy) return;
    setBusy(true);
    try {
      const who = data?.display_name || data?.company_name || inquiry?.who || `#${forId}`;
      await makeContract({
        businessId, clientId: forId, who, flow: forId === cid ? flow.data : null, navigate,
        title: t('action.contractTitle', { defaultValue: '계약서' }) as string,
      });
    } catch { setError(true); } finally { setBusy(false); }
  }, [businessId, data, inquiry, busy, navigate, t, cid, flow.data]);

  // 이름 — 고객이 있으면 고객 이름, 아니면 문의의 이름. **헤더에만 둔다**(본문 중복 제거).
  const name = (cid ? (data?.display_name || data?.company_name || '') : '') || (cid && !data ? previewName : '') || inquiry?.who || '';

  // ── 가끔 쓰는 액션은 ⋯ 로 접는다 ──────────────────────────────
  //   Irene: *"우측 패널 액션버튼들 정리 안되서 다 레이아웃 나가는 것도 그렇고."*
  //   푸터는 `flex` 에 `flex-wrap` 이 없어 버튼이 늘면 그대로 넘쳐난다(19개였다).
  //   상세 밴드 계약과 같은 원칙 — 자주 쓰는 3개만 두고 나머지는 메뉴로.
  const overflowItems = useMemo<OverflowItem[]>(() => {
    const out: OverflowItem[] = [];
    // ★ 만들기 셋은 고객이 있거나 **만들 수 있을 때만** 둔다(2026-10-23, Irene «상황마다 나오는게 있고 안나오는 게 있으면 맞춰서»).
    //   등록할 수 없는 문의(웹폼 중계·링크 없는 대화)에서는 withClient 가 조용히 돌아가 눌러도 아무 일이 없었다.
    const canMake = !!cid || !!inquiry?.canRegister;
    // ★ 2026-09-13 (Irene: *"... 이 메뉴에 뭐가 들은지는 안나와."*) — 그룹 제목을 붙여
    //   열기 전에도 무엇이 들었는지 짐작되게 하고, 항목마다 글자 라벨을 준다(아이콘만 두지 않는다).
    if (canMake) out.push({
      key: 'invoice', label: t('action.createInvoice') as string, testId: 'client-panel-invoice',
      groupLabel: t('panel.menuGroup.make') as string,
      // ★ 경로는 **/bills** 다(`/bill` 은 라우트가 없다 — 가드 `--category=routelink` 가 잡았다).
      onClick: () => withClient((id) => navigate(invoiceLinkFor(id))),
    });
    if (canMake) out.push({
      key: 'project', label: t('action.createProject') as string, testId: 'client-panel-project',
      onClick: () => withClient((id) => navigate(projectLinkFor(id))),
    });
    if (canMake) out.push({
      key: 'contract', label: t('action.createContract') as string, testId: 'client-panel-contract',
      disabled: busy,
      onClick: () => withClient((id) => { void createContract(id); }),
    });
    // 상담 노트 준비 — 이 고객을 붙인 음성 노트(미팅 준비 2단계 · 고객 상세 ⋯ 와 같은 함수)
    if (canMake) out.push({
      key: 'consultNote', label: t('action.prepareConsultNote') as string, testId: 'client-panel-consult-note',
      onClick: () => withClient((id) => openConsultNote(id, t('action.consultNoteTitle', { name: name || `#${id}` }) as string)),
    });
    if (relation.canArchive) {
      out.push({
        key: 'archive', testId: 'client-panel-archive', disabled: busy,
        label: (relation.archived ? t('action.restoreClient') : t('action.archiveClient')) as string,
        onClick: relation.toggleArchive,
      });
    }
    if (relation.canRegisterManaged) {
      out.push({
        key: 'managed', label: t('action.registerManaged') as string, testId: 'client-panel-register-managed',
        disabled: busy,
        onClick: relation.askManaged,
      });
    }
    if (cid) {
      out.push({
        key: 'full', label: t('panel.openFull') as string, testId: 'client-panel-full-menu',
        groupLabel: t('panel.menuGroup.go') as string,
        onClick: () => navigate(`/sale/${cid}`),
      });
      // ★ 고객 삭제 (Irene: *"고객 삭제 버튼이 있어야 하지 않아?"*) — **되돌릴 수 없다.**
      //   그래서 ⋯ 안쪽 맨 아래, 구분선 뒤, danger 톤. 누르면 이름을 적어 묻는다. 서버가 대표만 허락하므로 대표에게만(2026-10-16).
      if (canManage) out.push({
        key: 'delete', label: t('action.deleteClient') as string, testId: 'client-panel-delete',
        danger: true, dividerBefore: true, disabled: busy,
        onClick: () => setDeleteAsk(true),
      });
    }
    return out;
  }, [t, withClient, navigate, busy, createContract, cid, name, inquiry?.canRegister, relation.canRegisterManaged, relation.askManaged,
    relation.canArchive, relation.archived, relation.toggleArchive, canManage]);


  return (
    <DetailDrawer open={cid != null || !!inquiry} onClose={onClose} ariaLabel={name || 'client'}>
      <DetailDrawer.Header onClose={onClose}>
        <HeadRow>
          <HeadName title={name}>{name || '—'}</HeadName>
          {/* 전체보기 — 지금처럼 고객 페이지 전체를 본다 */}
          {cid && (
            <IconBtn type="button" data-testid="client-panel-full"
              title={t('panel.openFull') as string} aria-label={t('panel.openFull') as string}
              onClick={() => navigate(`/sale/${cid}`)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 3h6v6" /><path d="M10 14L21 3" />
                <path d="M21 14v7H3V3h7" />
              </svg>
            </IconBtn>
          )}
        </HeadRow>
      </DetailDrawer.Header>

      <DetailDrawer.Body>
        {/* 고객·문의 어느 쪽이든 **같은 자리**에서 말한다 — 분기마다 따로 두면 한쪽에서만 보인다 */}
        {(notice || localNotice) && <NoticeBar role="status">{notice || localNotice}</NoticeBar>}

        {/* ── 상단: 아바타 + 보조 정보 ──────────────────────────────
            ★ 이름을 여기 다시 쓰지 않는다 — 헤더에 이미 있다(Irene: "우측패널제목이랑 아래 나오는 거랑
              왜 겹쳐? 이름 두번 나오고 그러잖아"). 여기는 회사·단계처럼 **이름이 아닌 것**만. */}
        <Top>
          <LetterAvatar name={name || '—'} size={44} variant="neutral" />
          <TopText>
            {cid && data ? (
              <>
                <PersonBasics person={fromClient(data)} orgOnly />
                {/* 단계는 **여기서 바꾼다**. 전체 프로필과 같은 ChipPopover 다 — 새로 그리면 두 화면이 갈라진다.
                    'lost' 를 고르면 changeStage 가 사유 모달로 보낸다(왜 깨졌는지가 원장에 남아야 한다). */}
                <ChipPopover
                  prefix={t('stage.label') as string}
                  label={t(`stage.${data.sales_stage}`) as string}
                  active={data.sales_stage !== 'none'}
                  data-testid="client-panel-stage-chip"
                  width={260}
                >
                  {(close) => (
                    <OptionList role="listbox">
                      {SALE_STAGES.map((s) => (
                        <OptionBtn key={s} type="button" role="option" aria-selected={data.sales_stage === s}
                          $on={data.sales_stage === s}
                          data-testid={`client-panel-stage-${s}`}
                          onClick={() => { close(); changeStage(s); }}>
                          <OptName>{t(`stage.${s}`) as string}</OptName>
                          <OptHint>{t(`stage.${s}_hint`) as string}</OptHint>
                        </OptionBtn>
                      ))}
                    </OptionList>
                  )}
                </ChipPopover>
              </>
            ) : cid ? null : (
              <>
                {inquiry?.company && (
                  <TopSub>
                    {inquiry.company.name}
                    {inquiry.company.estimated && ` (${t('panel.companyEstimated') as string})`}
                  </TopSub>
                )}
                <StageTag>{t('panel.notClientYet') as string}</StageTag>
              </>
            )}
          </TopText>
        </Top>

        {/* ── 위쪽 탭 — «상담 내용» / «고객 정보» (2026-10-23, Irene «상단 탭만들어서 거기에 고객정보 있으면 바로 바로
            보게 해줘. 우측 패널이 각각 상담내용용이랑 고객용이랑 따로 있으니 돌아다니는 경로가 힘들어»).
            ★ 탭 껍데기는 Q sale 상단과 같은 공용 알약(segmentedToggle) — 새로 그리지 않는다.
            ★ 숨긴 탭도 **언마운트하지 않는다**(display:none) — 프로필 폼의 대기 중 자동저장이 탭 전환으로 끊기지 않게. */}
        <PanelTabs role="tablist" data-testid="client-panel-tabs">
          <SegmentedBtn type="button" role="tab" aria-selected={ptab === 'consult'} $active={ptab === 'consult'}
            data-testid="client-panel-tab-consult" onClick={() => setPtab('consult')}>
            {t('panel.tabConsult') as string}
          </SegmentedBtn>
          <SegmentedBtn type="button" role="tab" aria-selected={ptab === 'client'} $active={ptab === 'client'}
            data-testid="client-panel-tab-client" onClick={() => setPtab('client')}>
            {t('panel.tabClient') as string}
          </SegmentedBtn>
        </PanelTabs>

        <TabPane $hidden={ptab !== 'consult'} role="tabpanel" data-testid="client-panel-pane-consult">
        {inquiry && <InquiryInfoBox businessId={businessId} inquiry={inquiry} />}
        {cid ? (
          data ? (
            <>
              <Section>
                <NextContactLine next={data.next_contact} onPlan={() => setNextOpen(true)} />
              </Section>
              {/* 히스토리 — 상세와 같은 컴포넌트. **전체를 여기서 본다**(더 보기). */}
              <Section>
                <SectionTitle>{t('panel.history') as string}</SectionTitle>
                {histLoading && items.length === 0 ? (
                  <Dim>{t('timeline.loading', { defaultValue: '불러오는 중…' }) as string}</Dim>
                ) : items.length === 0 ? (
                  <Dim>{t('timeline.empty') as string}</Dim>
                ) : (
                  <>
                    {/* 히스토리 항목은 **새 탭**으로 (Irene: "아예 나가버리면 안될 것 같아") */}
                    <ClientTimeline items={items} onOpen={(it) => openSaleTimelineItem(it, navigate)} />
                    {histMore && (
                      <MoreLink type="button" data-testid="panel-history-more" disabled={histLoading}
                        onClick={() => { void loadHistory({ more: true }); }}>
                        {t('timeline.more') as string}
                      </MoreLink>
                    )}
                  </>
                )}
              </Section>
            </>
          ) : !error ? (
            <Dim>{t('timeline.loading', { defaultValue: '불러오는 중…' }) as string}</Dim>
          ) : null
        ) : !inquiry ? (
          <Section><Dim>{t('timeline.empty') as string}</Dim></Section>
        ) : null}
        </TabPane>

        <TabPane $hidden={ptab !== 'client'} role="tabpanel" data-testid="client-panel-pane-client">

        {/* ── 아래는 **고객 패널 그대로** ───────────────────────────── */}
        {cid ? (
          !data && !error ? (
            <Dim>{t('timeline.loading', { defaultValue: '불러오는 중…' }) as string}</Dim>
          ) : error || !data ? (
            <DetailFallback status={fallback?.status || 'error'} businessId={fallback?.otherBiz ?? null} />
          ) : (
            <>
              {/* 프로필 — **여기서 고친다**. 전체 프로필과 같은 폼이다.
                  ★ 대상이 바뀌면 key 로 인스턴스를 가른다(떠난 고객의 마지막 입력이 새 고객으로 저장되지 않게). */}
              {/* ★ 항목명 없이 바로 입력칸 (Irene: *"굳이 프로필 이라고 항목명 없어도 돼"*).
                  칸마다 라벨이 이미 있어 제목이 한 겹 더 붙으면 같은 말이 두 번이다. */}
              <FlowStrip data={flow.data} variant="block" narrow businessId={businessId} onChanged={() => { void flow.reload(); }} />
              <ClientStatusBanner businessId={businessId} canManage={canManage}
                client={{ ...data, invite_email: data.contact?.invite_email || null }}
                onInvite={() => setInviteFormOpen(true)} onRestore={relation.toggleArchive}
                onChanged={() => { void reload(); }} />
              <Section $first>
                <ClientProfileForm key={`panel-profile-${cid}`} client={data} onSave={saveProfile} compact
                  onSaveKind={canManage ? async (kind) => { await putClientFields(businessId, cid, { kind }); await reload(); } : undefined} />
              </Section>

              {/* ★ 2026-09-13 (Irene: *"연락처, 등록 이런 항목도 어차피 다른 항목명이 겹쳐서
                  없어도 될 것 같아. 계정 이메일이랑 초대 이메일이 다를 수도 있어?"*)
                  — 답: **다를 수 있다.** 초대 가입이 이메일 일치를 강제하지 않는다(routes/auth.js).
                    다만 운영 실측으로 계정이 붙은 고객 15명 중 다른 사례는 **0건**이었다.
                    그래서 **같으면 한 줄로 합치고, 실제로 다를 때만 나눠서** 보여준다.
                    청구·세금계산서 주소는 값이 있을 때만 나온다(Row 가 빈 값을 안 그린다). */}
              <Section>
                {sameEmail ? (
                  <Row email label={t('panel.email') as string} value={data.contact?.account_email || data.contact?.invite_email} />
                ) : (
                  <>
                    <Row email label={t('panel.accountEmail') as string} value={data.contact?.account_email} />
                    <Row email label={t('panel.inviteEmail') as string} value={data.contact?.invite_email} />
                  </>
                )}
              </Section>

              {/* 사업자·증빙(편집) · 정기 청구 · 메모 — 상세 페이지와 같은 묶음 */}
              <ClientRecordSections businessId={businessId} client={data} canManage={canManage}
                onSaved={() => { void reload(); }} />

              <Section>
                {/* 누가 언제 등록했는가 — 값은 줄곧 원장에 있었고 **화면에 없었을 뿐**이다(Irene 2026-09-12).
                    ★ "등록" 이라는 제목은 뺐다 — 칸 라벨이 이미 "등록자"·"등록 시각" 이라 같은 말이 두 번이다. */}
                <Row label={t('panel.registeredBy') as string} value={data.registered_by?.name || null}
                  node={data.registered_by ? <PersonName userId={data.registered_by.id} name={data.registered_by.name} /> : null} />
                <Row label={t('panel.registeredAt') as string}
                  value={data.registered_at ? formatDateTime(data.registered_at) : null} />
              </Section>

              <Section>
                <SectionTitle>{t('panel.linked') as string}</SectionTitle>
                {/* ★ 숫자를 누르면 **그 채널만** 보이는 히스토리로 간다. 죽은 숫자를 두지 않는다. */}
                <LinkRow>
                  <FieldLabel>{t('panel.conversations') as string}</FieldLabel>
                  <CountLink type="button" data-testid="panel-link-chat"
                    disabled={!(data.channels?.conversations)}
                    onClick={() => navigate(`/sale/${cid}?channel=chat`)}>
                    {data.channels?.conversations ?? 0}
                  </CountLink>
                </LinkRow>
                <LinkRow>
                  <FieldLabel>{t('panel.emailThreads') as string}</FieldLabel>
                  <CountLink type="button" data-testid="panel-link-mail"
                    disabled={!(data.channels?.email_threads)}
                    onClick={() => navigate(`/sale/${cid}?channel=email`)}>
                    {data.channels?.email_threads ?? 0}
                  </CountLink>
                </LinkRow>
                {/* 업무·파일·프로젝트 연결 — 전체 프로필과 **같은 컴포넌트**다(자리마다 다르게 만들지 않는다).
                    여러 프로젝트·여러 이메일은 **각각 행**으로 나온다(Irene: "여러 프로젝트 여러 이메일이
                    연결이 되면 각각 표시하면 되는 거야"). */}
                <ClientLinksSection
                  businessId={businessId}
                  clientId={cid}
                  clientName={data.display_name || data.company_name || ''}
                  projects={data.projects || []}
                  onChanged={() => { void reload(); }}
                  onOpenTask={(id) => navigate(`/tasks?task=${id}`)}
                  onOpenProject={(id) => navigate(`/projects/p/${id}`)}
                />
              </Section>


              {/* 변경 이력(감사 — 누가 초대·보관·수정했나). 2026-10-16 설정 > 고객 을 합치며 옮겼다. 보관·삭제는 ⋯ */}
              <ClientAuditHistory businessId={businessId} clientId={cid} />
            </>
          )
        ) : (
          // 아직 고객이 아니다 — 무엇이 없는지, 무엇을 하면 되는지 한 줄로 말한다
          <Section>
            <Dim data-testid="client-panel-not-client">{t('panel.notClientHint') as string}</Dim>
          </Section>
        )}
        </TabPane>
      </DetailDrawer.Body>

      {/* ★ 2026-09-13 (Irene: *"하단에 고객응대 내역 추가 다음연락 정하기 업무추가 버튼은
          리스트로 뺐으니 없애도 돼."*) — 그 셋은 상담 목록의 행 액션이 되었다. 같은 일을 하는 문을
          두 곳에 두면 어느 쪽이 정본인지 알 수 없다.
          여기 남는 것은 **이 고객 자체에 대한 것**뿐이다: 우리 고객으로 들여오기(초대) · 나머지는 ⋯ */}
      <DetailDrawer.Footer>
        {canInvite && (
          <ActionButton tone="primary" size="md" disabled={busy}
            data-testid="client-panel-invite" onClick={relation.askInvite}>
            {t('action.invite') as string}
          </ActionButton>
        )}
        {!cid && inquiry?.canRegister && onRegister && (
          <ActionButton tone="primary" size="md" loading={registerBusy}
            data-testid="inquiry-panel-register" onClick={onRegister}>
            {t('action.registerClient') as string}
          </ActionButton>
        )}
        <OverflowMenu label={t('action.more') as string} items={overflowItems}
          data-testid="client-panel-more" />
      </DetailDrawer.Footer>

      {/* 자동 등록 확인 — **원장을 만드는 일**이라 묻는다. 메일은 나가지 않는다는 것을 문구에 적는다. */}
      {inquiry && (
        <ConfirmDialog
          isOpen={ensureAsk}
          title={t('action.ensureClientTitle') as string}
          message={inquiry.email
            ? (t('action.ensureClientBody', { who: inquiry.who || inquiry.email }) as string)
            : (t('action.ensureClientBodyNoEmail') as string)}
          confirmText={t('action.ensureClientConfirm') as string}
          cancelText={t('inquiry.cancel') as string}
          variant="info"
          onClose={() => { setEnsureAsk(false); pendingRef.current = null; }}
          onConfirm={() => { setEnsureAsk(false); void ensureClient(); }}
        />
      )}

      {/* 삭제는 되돌릴 수 없다 — **이름을 적어** 묻는다("정말?" 만 묻는 창은 확인이 아니다) */}
      {cid && (
        <ConfirmDialog
          isOpen={deleteAsk}
          title={t('action.deleteClientTitle') as string}
          message={`${t('action.deleteClientBody', { who: name || `#${cid}` })}${data?.projects?.length ? ` ${t('action.deleteClientProjects', { count: data.projects.length, names: data.projects.map((p) => p.name).join(', ') })}` : ''}`}
          confirmText={t('action.deleteClient') as string}
          cancelText={t('inquiry.cancel') as string}
          variant="danger"
          onClose={() => setDeleteAsk(false)}
          onConfirm={() => { setDeleteAsk(false); void deleteClient(); }}
        />
      )}

      {cid && data && (
        <>
          <RecordModal open={recordOpen} businessId={businessId} clientId={cid}
            onClose={() => setRecordOpen(false)}
            onSaved={() => { setRecordOpen(false); void reload(); }} />
          <NextContactModal open={nextOpen} businessId={businessId} clientId={cid}
            clientName={name || '—'}
            onClose={() => setNextOpen(false)}
            onSaved={() => { setNextOpen(false); void reload(); }} />
          {relation.dialogs}
          <ClientAddDrawer open={inviteFormOpen} onClose={() => setInviteFormOpen(false)} businessId={businessId}
            inviteFor={data ? { ...data, invite_email: data.contact?.invite_email || null } : null}
            onDone={() => { void reload(); }} />
          {/* ★ 고객을 실어 보낸다 — 여기서 만든 업무는 **그 고객의 업무**다(tasks.client_id). */}
          {taskOpen && (
            <TaskCreateForm businessId={businessId} layout="drawer" fixedClientId={cid}
              onClose={() => setTaskOpen(false)} onCreated={() => { setTaskOpen(false); void reload(); }} />
          )}
          <LostReasonModal
            open={lostOpen}
            businessId={businessId}
            clientId={cid}
            onClose={() => setLostOpen(false)}
            onConfirm={async (reason, note) => {
              await applyStage('lost', { lost_reason: reason, lost_note: note });
              setLostOpen(false);
            }}
          />
        </>
      )}
    </DetailDrawer>
  );
};

const Row: React.FC<{ label: string; value?: string | null; email?: boolean; node?: React.ReactNode }> = ({ label, value, email, node }) => (value
  ? <FieldRow><FieldLabel>{label}</FieldLabel><FieldValue>{node ?? (email ? <EmailLink email={value} /> : value)}</FieldValue></FieldRow> : null);

export default ClientPanel;

const HeadRow = styled.div`display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1;`;
const HeadName = styled.div`
  font-size: 0.9375rem; font-weight: 700; color: #0F172A;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; min-width: 0;
`;
const IconBtn = styled.button`
  width: 36px; height: 36px; display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid #E2E8F0; border-radius: 8px; background: #FFFFFF; color: #475569;
  cursor: pointer; flex-shrink: 0;
  &:hover { background: #F8FAFC; }
`;
/** 액션 결과 한 줄 — 성공 토스트는 쓰지 않는다(금지). 실패·경고만 여기에 남는다. */
const NoticeBar = styled.div`
  margin: 0 0 12px; padding: 8px 12px; border-radius: 8px;
  background: #FEF2F2; color: #B91C1C; font-size: 0.8125rem; line-height: 1.45;
`;
const Top = styled.div`display: flex; align-items: center; gap: 12px; padding: 4px 0 16px;`;
const TopText = styled.div`min-width: 0;`;
const TopSub = styled.div`overflow-wrap: anywhere; margin-top: 2px; font-size: 0.8125rem; color: #64748B;`;
const StageTag = styled.span`
  display: inline-block; margin-top: 6px; padding: 3px 8px; border-radius: 999px;
  background: #F0FDFA; color: #0F766E; font-size: 0.75rem; font-weight: 600;
`;
const Section = styled.section<{ $first?: boolean }>`
  padding: 14px 0;
  border-top: ${(p) => (p.$first ? 'none' : '1px solid #F1F5F9')};
  ${(p) => (p.$first ? 'padding-top: 4px;' : '')}
`;
const SectionTitle = styled.h3`margin: 0 0 8px; font-size: 0.8125rem; font-weight: 700; color: #475569;`;
const FieldRow = styled.div`display: flex; gap: 10px; padding: 4px 0; font-size: 0.8125rem;`;
const FieldLabel = styled.span`min-width: 92px; color: #94A3B8; flex-shrink: 0;`;
const FieldValue = styled.span`color: #0F172A; word-break: break-all;`;
const LinkRow = styled.div`display: flex; align-items: center; gap: 10px; padding: 4px 0; font-size: 0.8125rem;`;
const CountLink = styled.button`
  padding: 2px 10px; border-radius: 999px; border: 1px solid #E2E8F0; background: #FFFFFF;
  color: #0F766E; font-size: 0.8125rem; font-weight: 700; cursor: pointer; font-family: inherit;
  &:hover:not(:disabled) { background: #F0FDFA; border-color: #5EEAD4; }
  &:disabled { color: #94A3B8; cursor: default; }
`;
const MoreLink = styled.button`
  margin-top: 8px; padding: 0; background: none; border: none; color: #0F766E;
  font-size: 0.75rem; font-weight: 600; cursor: pointer; font-family: inherit;
  &:hover { text-decoration: underline; }
  &:disabled { color: #94A3B8; cursor: default; }
`;
const Dim = styled.div`padding: 32px 0; text-align: center; color: #94A3B8; font-size: 0.8125rem;`;


// 위쪽 탭 — 패널 폭을 다 쓰는 두 칸(알약 껍데기는 공용 그대로, 칸만 반씩)
const PanelTabs = styled(SegmentedToggle)`
  display: flex; width: 100%; margin: 4px 0 14px;
  & > button { flex: 1 1 0; }
`;
const TabPane = styled.div<{ $hidden: boolean }>`
  display: ${(p) => (p.$hidden ? 'none' : 'block')};
`;
