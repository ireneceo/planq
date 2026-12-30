// pages/QSale/SaleDetailPage.tsx — Q sale 고객 상세 (docs/Q_SALE_DESIGN.md §5.3)
//
// 상단 크롬은 **두 밴드**다(CLAUDE.md 페이지 레이아웃 3): 밴드1 PanelHeader(제목 + 액션 칸),
// 밴드2 DetailMetaBar(접근·단계·담당 칩). 규격을 손으로 다시 쓰지 않는다.
// ★ 프로필 입력은 **우측 패널과 같은 폼**(ClientProfileForm) — AutoSaveField 라 저장 버튼이 없다.
//   대상이 바뀌면 key 로 인스턴스를 가른다
//   (같은 인스턴스를 다른 고객에 재사용하면 떠난 고객의 마지막 입력이 새 고객으로 저장된다).
// ★ 다른 워크스페이스 고객 id 는 404 로 온다 — findOtherWorkspaceOf 로 물어 "전환 안내" 를 그린다.
import PersonName from '../../components/Common/PersonName';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fromClient, orgLine } from '../../components/People/personBasics';
import { tabStore } from '../../stores/tabStore';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth, apiFetch } from '../../contexts/AuthContext';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { onSocket } from '../../services/socket';
import PanelHeader, { PanelSubTitle, DetailMetaBar, DetailMetaLeft, DetailMetaRight, PanelBackButton } from '../../components/Layout/PanelHeader';
import { DetailHeadBar, DetailHeadMain, DetailHeadTitle, DetailHeadMeta, DetailHeadActions, fitHeadActions, useElementWidth } from '../../components/Layout/DetailHead';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { BP } from '../../theme/breakpoints';
import ChipPopover from '../../components/Common/ChipPopover';
// 팝오버 선택 목록은 **공용 한 벌** — 우측 패널(ClientPanel)과 같은 것을 쓴다(따로 그리면 갈라진다)
import { OptionList, OptionBtn, OptName, OptHint } from '../../components/Common/optionList';
import ActionButton from '../../components/Common/ActionButton';
import OverflowMenu, { type OverflowItem } from '../../components/Common/OverflowMenu';
import { makeContract, invoiceLinkFor, projectLinkFor, openConsultNote } from '../../components/QSale/clientMakeActions';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import DetailFallback from '../../components/Common/DetailFallback';
import ClientTimeline from '../../components/Clients/ClientTimeline';
import SummaryCard from '../../components/QSale/SummaryCard';
import FlowStrip, { useFlow } from '../../components/WorkFlow/FlowStrip';
import { getClientFlow } from '../../services/workFlow';
// 업무·파일·프로젝트 연결 — 우측 패널과 같은 한 벌(따로 그리면 갈라진다)
import ClientLinksSection from '../../components/QSale/ClientLinksSection';
// 프로필 입력은 **우측 패널과 같은 폼**이다 — 여기 인라인으로 두면 패널이 쓸 수 없어 읽기 전용이 된다
import ClientProfileForm from '../../components/QSale/ClientProfileForm';
import ClientStatusBanner from '../../components/Clients/ClientStatusBanner';
import ClientRecordSections from '../../components/Clients/ClientRecordSections';
import ClientAuditHistory from '../../components/Clients/ClientAuditHistory';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import ClientAddDrawer from '../../components/Clients/ClientAddDrawer';
import { findOtherWorkspaceOf } from '../../utils/workspaceMatch';
// 불발 사유 창은 **공용**이다 — 우측 패널도 같은 것을 쓴다(자리마다 다른 동작을 만들지 않는다)
import LostReasonModal from '../../components/QSale/LostReasonModal';
import RecordModal from '../../components/QSale/RecordModal';
// 업무 추가는 **업무 추가 폼의 단일 원천**을 쓴다 — 우측 패널과 같은 창이다(자리마다 새로 만들지 않는다)
import TaskCreateForm from '../../components/QTask/TaskCreateForm';
import AiTaskCreateModal from '../../components/QTask/AiTaskCreateModal';
import { listMembersShared } from '../../services/workspace';
import { openSaleTimelineItem } from '../../utils/saleTimelineTarget';
import { ACCESS_STYLE, type AccessKind } from '../../utils/clientLabel';
import {
  getSaleClient, patchSaleClient, putClientFields, setSaleStage, getSaleTimeline, deleteInteraction, reviewInteraction,
  SALE_STAGES,
  type SaleClientDetail, type SaleStage, type TimelineItem, type TimelineType,
} from '../../services/sale';
import { actsAsPlatformAdmin } from '../../utils/platformRole';

type LoadStatus = 'loading' | 'ready' | 'not_found' | 'forbidden' | 'error' | 'other_workspace';
const CHANNELS: TimelineType[] = ['chat', 'email', 'task', 'invoice', 'interaction', 'stage', 'guest', 'note'];
// ★ 2026-09-13 (Irene: "탭에도 단계가 뭐야? 전체 / 채팅 / 메일 / 할 일 / 청구 / 전화·미팅 / 단계 / 게스트 링크")
//   칩 줄에 있는 것들은 **어디서 온 기록**이다. '단계'는 상태 변화이고 '게스트 링크'는 발급 이력이라
//   같은 층이 아니다 — 나란히 두면 무엇을 고르는 줄인지 알 수 없다.
//   ★ 조회(CHANNELS)에서는 빼지 않는다 — 빼면 전체 타임라인에서 그 기록이 **사라진다**.
//     칩으로만 안 보여준다. 단계 이력은 이미 전용 카드가, 게스트 링크는 패널이 따로 보여준다.
const CHANNEL_CHIPS: TimelineType[] = ['chat', 'email', 'task', 'invoice', 'interaction', 'note'];
const PAGE = 30;

export default function SaleDetailPage() {
  const { clientId } = useParams<{ clientId: string }>();
  const { t } = useTranslation('qsale');
  const { user } = useAuth();
  const navigate = useNavigate();
  const { formatDateTime } = useTimeFormat();
  const businessId = user?.business_id ? Number(user.business_id) : null;
  const cid = Number(clientId);
  // 고객 업무 흐름 «지금 여기 · 다음 할 일» — 본문 첫 블록(밴드 아님 · Fable 5). 서버가 판정한다(services/workFlowStatus).
  const flow = useFlow(businessId && cid ? () => getClientFlow(businessId, cid) : null, [businessId, cid]);

  const [status, setStatus] = useState<LoadStatus>('loading');
  const [otherBiz, setOtherBiz] = useState<number | null>(null);
  const [client, setClient] = useState<SaleClientDetail | null>(null);
  const [items, setItems] = useState<TimelineItem[]>([]);
  // 우측 칸 — 활동(타임라인) / 이력(단계 이력·변경 이력)
  const [rightView, setRightView] = useState<'activity' | 'history'>('activity');
  // ★ 패널의 연결 숫자가 `?channel=chat|email` 로 보낸다 — 받는 쪽이 읽지 않으면 숫자는 죽은 링크다
  //   ★ 쿼리를 useState 초기값으로만 읽으면 **keep-alive 탭에서 안 걸린다** — 이미 살아 있는 탭으로
  //     `?channel=email` 이 다시 들어와도 초기화 함수는 두 번 돌지 않는다
  //     (memory feedback_url_param_read_once_keepalive). 읽고 **따라간다**.
  const [searchParams] = useSearchParams();
  const channelParam = searchParams.get('channel');
  const [filter, setFilter] = useState<'all' | TimelineType>('all');
  useEffect(() => {
    if (channelParam && (CHANNELS as string[]).includes(channelParam)) setFilter(channelParam as TimelineType);
  }, [channelParam]);
  const [hasMore, setHasMore] = useState(false);
  const beforeRef = useRef<string | null>(null);
  const [recordOpen, setRecordOpen] = useState(false);
  // 업무 추가 — 우측 패널과 같은 폼을 같은 방식으로 연다(Irene 2026-09-13: "우측 패널 고객프로필하고
  // 전체프로필 모두 … 업무추가도 여러 번 할 수 있게 해서 추가되면 연결이 계속되서 보이게")
  const [taskOpen, setTaskOpen] = useState(false);
  // #382 — 상담 기록에서 업무 추출: 공용 AI 업무 추가 창에 그 기록을 채워 연다(새 창을 그리지 않는다).
  const [extractText, setExtractText] = useState<string | null>(null);
  const [extractMembers, setExtractMembers] = useState<Array<{ user_id: number; name: string }>>([]);
  const openExtract = useCallback(async (text: string) => {
    setExtractText(text);
    if (!businessId || extractMembers.length) return;
    try {
      const ms = await listMembersShared(businessId);
      setExtractMembers(ms.filter((m) => m.user_id && m.role !== 'ai')
        .map((m) => ({ user_id: m.user_id as number, name: m.user?.display_name || m.user?.name || '' })));
    } catch { /* 멤버를 못 읽어도 분해는 된다 — 담당자 추정만 빠진다 */ }
  }, [businessId, extractMembers.length]);
  const [lostOpen, setLostOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);
  // 요약 문장의 ⓘ근거 — 누르면 타임라인이 **그 항목들만** 보여준다(§10.6 ①)
  const [refFilter, setRefFilter] = useState<Array<{ type: TimelineType; id: number | string }> | null>(null);

  const loadClient = useCallback(async (silent = false) => {
    if (!businessId || !Number.isInteger(cid)) { setStatus('not_found'); return; }
    if (!silent) setStatus('loading');
    try {
      const data = await getSaleClient(businessId, cid);
      setClient(data);
      setStatus('ready');
    } catch (e) {
      const st = (e as { status?: number }).status;
      if (st === 404) {
        // URL 에 현재 워크스페이스를 넣어 부르는 문이라 남의 것은 404 다 — 내 다른 워크스페이스인지 서버에 묻는다
        const other = await findOtherWorkspaceOf('client', cid, businessId);
        if (other) { setOtherBiz(other); setStatus('other_workspace'); return; }
        setStatus('not_found');
      } else if (st === 403) setStatus('forbidden');
      else setStatus('error');
    }
  }, [businessId, cid]);

  const loadTimeline = useCallback(async (reset: boolean) => {
    if (!businessId || !Number.isInteger(cid)) return;
    try {
      const channels = filter === 'all' ? CHANNELS : [filter];
      const out = await getSaleTimeline(businessId, cid, {
        limit: PAGE, before: reset ? null : beforeRef.current, channels,
      });
      setItems((prev) => (reset ? out.items : [...prev, ...out.items]));
      setHasMore(out.has_more);
      beforeRef.current = out.next_before;
    } catch { /* 타임라인 실패는 상세 전체를 죽이지 않는다 — 아래 빈 상태로 보인다 */ }
  }, [businessId, cid, filter]);

  useEffect(() => { loadClient(); }, [loadClient]);
  useEffect(() => { beforeRef.current = null; loadTimeline(true); }, [loadTimeline]);

  const silentReload = useCallback(() => { loadClient(true); loadTimeline(true); }, [loadClient, loadTimeline]);
  // 관리 행위(사업자·증빙·메모 · 초대 재발송 · 되살리기) — 대표·플랫폼 관리자. 패널과 같은 선(2026-10-16 설정 > 고객 을 합침)
  const canManage = user?.business_role === 'owner' || actsAsPlatformAdmin(user);
  const [inviteFormOpen, setInviteFormOpen] = useState(false);
  const restoreClient = useCallback(async () => {
    if (!businessId || !client) return;
    const r = await apiFetch(`/api/clients/${businessId}/${client.id}/archive`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'active' }),
    });
    if (r.ok) silentReload();
  }, [businessId, client, silentReload]);
  useEffect(() => {
    let pending: number | null = null;
    const debounced = () => {
      if (pending) return;
      pending = window.setTimeout(() => { pending = null; silentReload(); }, 250);
    };
    const offs = [
      onSocket('client:updated', debounced),
      onSocket('interaction:new', debounced),
      onSocket('interaction:updated', debounced),
      onSocket('interaction:deleted', debounced),
      // ★ task:new 도 듣는다 — 고객에 붙는 업무는 여기서 만들 수도, 남이 만들 수도 있다.
      //   updated 만 듣던 동안은 **방금 추가한 업무가 새로고침 전까지 안 보였다**.
      onSocket('task:new', debounced),
      onSocket('task:updated', debounced),
      onSocket('task:deleted', debounced),
      onSocket('mail:updated', debounced),
    ];
    return () => { if (pending) window.clearTimeout(pending); offs.forEach((off) => off()); };
  }, [silentReload]);
  useVisibilityRefresh(silentReload);

  const save = useCallback(async (patch: Record<string, unknown>) => {
    if (!businessId || !client) return;
    const next = await patchSaleClient(businessId, client.id, patch);
    setClient((prev) => (prev ? { ...prev, ...next } : prev));
  }, [businessId, client]);

  const changeStage = useCallback(async (to: SaleStage) => {
    if (!businessId || !client) return;
    if (to === 'lost') { setLostOpen(true); return; }
    await setSaleStage(businessId, client.id, { to });
    silentReload();
  }, [businessId, client, silentReload]);

  // 넓은 폭 머리(DetailHead) — 머리 칸 폭으로 글자 버튼 개수를 정한다(fitHeadActions · 제목 ≥ max(240,40%) 보호). 폰은 두 밴드.
  const isPhone = useMediaQuery(`(max-width: ${BP.phone}px)`);
  const [saleHeadEl, setSaleHeadEl] = useState<HTMLDivElement | null>(null);
  const saleHeadW = useElementWidth(isPhone ? null : saleHeadEl);
  const saleShown = new Set(fitHeadActions<'record' | 'task'>(saleHeadW, ['record', 'task'], { record: 104, task: 76 }, 120));
  // [고객 목록] 은 넓은 폭 머리의 ‹ 와 같은 문이다 — 넓은 폭에선 세우지도 ⋯ 에 넣지도 않는다(같은 문 두 곳 X · Fable 완성 점검 5). 폰 두 밴드는 종전대로.
  const saleShows = (k: 'record' | 'task' | 'backlist') => isPhone || (k !== 'backlist' && saleShown.has(k));
  const title = client ? (client.display_name || client.company_name || client.email || `#${cid}`) : '';

  if (status !== 'ready' || !client) {
    return (
      <Page>
        <PanelHeader onBack={() => navigate('/sale')} backOnDesktop>
          <TitleSlot><PanelSubTitle>{t('page.title') as string}</PanelSubTitle></TitleSlot>
          <ActionSlot />
        </PanelHeader>
        <DetailFallback status={status === 'ready' ? 'loading' : status} businessId={otherBiz}
          onRetry={() => loadClient()} onBack={() => navigate('/sale')} />
      </Page>
    );
  }

  return (
    <Page>
      {/* 넓은 폭(≥641) = 머리 한 덩어리 DetailHead 60(‹ · 1줄 이름 / 2줄 회사·접근·단계·담당 / 오른쪽 버튼 · ⋯) — 2026-12-21 Fable 설계 C6.
          폰은 두 밴드(D32) 그대로. 칩·메뉴 JSX 는 한 벌(saleMeta·saleMenu)을 두 배치가 같이 쓴다. */}
      {(() => {
      const saleMenuBase: OverflowItem[] = [
            { key: 'invoice', label: t('action.createInvoice') as string, testId: 'sale-detail-invoice',
              groupLabel: t('panel.menuGroup.make') as string, onClick: () => navigate(invoiceLinkFor(cid)) },
            { key: 'project', label: t('action.createProject') as string, testId: 'sale-detail-project',
              onClick: () => navigate(projectLinkFor(cid)) },
            { key: 'contract', label: t('action.createContract') as string, testId: 'sale-detail-contract',
              onClick: () => {
                if (!businessId) return;
                void makeContract({
                  businessId, clientId: cid, flow: flow.data, navigate,
                  who: client.display_name || client.company_name || `#${cid}`,
                  title: t('action.contractTitle', { defaultValue: '계약서' }) as string,
                }).catch(() => { /* 실패하면 아무 데도 안 간다 — 다시 누를 수 있다 */ });
              } },
            // 상담 노트 준비 — 이 고객을 붙인 음성 노트(미팅 준비 2단계 · 우측 패널 ⋯ 와 같은 함수)
            { key: 'consultNote', label: t('action.prepareConsultNote') as string, testId: 'sale-detail-consult-note',
              onClick: () => openConsultNote(cid, t('action.consultNoteTitle', { name: client.display_name || client.company_name || `#${cid}` }) as string) },
];
      // 넓은 폭 머리에 못 선 글자 버튼 → ⋯ 맨 위(우선순위: 고객응대 추가 > 업무 추가 · 목록은 ‹ 한 곳)
      const saleOverflow: OverflowItem[] = isPhone ? [] : [
        ...(!saleShows('record') ? [{ key: 'record', testId: 'sale-add-record-menu', label: t('action.addRecord') as string, onClick: () => setRecordOpen(true) }] : []),
        ...(!saleShows('task') ? [{ key: 'task', testId: 'sale-detail-task-menu', label: t('action.addTask') as string, onClick: () => setTaskOpen(true) }] : []),
      ];
      const saleMenu: OverflowItem[] = saleOverflow.length
        ? [...saleOverflow, { ...saleMenuBase[0], dividerBefore: true }, ...saleMenuBase.slice(1)] : saleMenuBase;
      const saleMeta = (<>
          {/* ★ 2026-09-13 (Irene: "게스트 / 한도: 미포함 · 초대하면 포함 … 이런 건 뭐야?
              이해 안가게 표시하는 건 전혀 없게 할 수 있어?")
              한도 설명은 **요금제 이야기**지 이 밴드(메타·상태 칩)에 있을 말이 아니다.
              접근 종류 칩의 툴팁으로 내린다 — 알고 싶은 사람은 얹으면 보이고, 줄은 조용해진다. */}
          <AccessPill
            $kind={client.access_kind}
            title={`${t(`access.${client.access_kind}_hint`) as string}\n${
              client.quota_counted ? (t('quota.counted') as string) : (t('quota.not_counted') as string)}`}
          >
            {t(`access.${client.access_kind}`) as string}
          </AccessPill>
          <ChipPopover
            prefix={t('stage.label') as string}
            label={t(`stage.${client.sales_stage}`) as string}
            active={client.sales_stage !== 'none'}
            data-testid="sale-stage-chip"
            width={260}
          >
            {(close) => (
              <OptionList role="listbox">
                {SALE_STAGES.map((s) => (
                  <OptionBtn key={s} type="button" role="option" aria-selected={client.sales_stage === s}
                    $on={client.sales_stage === s}
                    data-testid={`sale-stage-option-${s}`}
                    onClick={async () => { close(); await changeStage(s); }}>
                    <OptName>{t(`stage.${s}`) as string}</OptName>
                    <OptHint>{t(`stage.${s}_hint`) as string}</OptHint>
                  </OptionBtn>
                ))}
              </OptionList>
            )}
          </ChipPopover>
          {client.sales_stage === 'lost' && client.lost_reason && (
            <LostPill>{t(`lost.reason.${client.lost_reason}`) as string}</LostPill>
          )}
          {client.sales_stage_changed_at && (
            <MetaDim title={formatDateTime(client.sales_stage_changed_at)}>
              {t('stage.days_in', { count: daysSince(client.sales_stage_changed_at) }) as string}
            </MetaDim>
          )}
        </>);
      if (!isPhone) return (
      <DetailHeadBar ref={setSaleHeadEl} data-testid="panel-header" data-pq-head="sale-detail-head">
        <PanelBackButton always onClick={() => navigate('/sale')} label={t('page.detailBack') as string} />
        <DetailHeadMain>
          <DetailHeadTitle><span className="pq-head-title-text" title={title}>{title}</span></DetailHeadTitle>
          <DetailHeadMeta data-testid="sale-detail-meta">
            {client.display_name && orgLine(fromClient(client)) && <MetaDim>{orgLine(fromClient(client))}</MetaDim>}
            {saleMeta}
            <MetaDim>
              {t('list.assignee') as string} · {client.assigned_member?.name ? <PersonName userId={client.assigned_member.id} name={client.assigned_member.name} /> : (t('list.assigneeNone') as string)}
            </MetaDim>
          </DetailHeadMeta>
        </DetailHeadMain>
        <DetailHeadActions data-testid="sale-detail-head-actions">
          {saleShows('record') && (
          <ActionButton tone="primary" size="sm" data-testid="sale-add-record" onClick={() => setRecordOpen(true)}>
            {t('action.addRecord') as string}
          </ActionButton>
          )}
          {saleShows('task') && (
          <MiniBtn type="button" data-testid="sale-detail-task" onClick={() => setTaskOpen(true)}>
            {t('action.addTask') as string}
          </MiniBtn>
          )}
          {saleShows('backlist') && (
          <MiniBtn type="button" data-testid="sale-detail-back-list" onClick={() => navigate('/sale')}>
            {t('page.backToList') as string}
          </MiniBtn>
          )}
          <OverflowMenu label={t('action.more') as string} data-testid="sale-detail-more" items={saleMenu} />
        </DetailHeadActions>
      </DetailHeadBar>
      );
      return (<>
      {/* 밴드1 — 제목 + 액션 한 칸 */}
      <PanelHeader onBack={() => navigate('/sale')} backLabel={t('page.detailBack') as string} backOnDesktop>
        <TitleSlot>
          <PanelSubTitle>{title}</PanelSubTitle>
          {/* 회사·부서·직책 — 사람 카드와 같은 한 줄(components/People/personBasics.orgLine) */}
          {client.display_name && orgLine(fromClient(client)) && <HeaderSub>{orgLine(fromClient(client))}</HeaderSub>}
        </TitleSlot>
        <ActionSlot>
          <ActionButton tone="primary" size="sm" data-testid="sale-add-record" onClick={() => setRecordOpen(true)}>
            {t('action.addRecord') as string}
          </ActionButton>
          {/* 만들기 셋 — 우측 패널 ⋯ 와 같은 항목·같은 함수(components/QSale/clientMakeActions · 2026-12-07 P0-d) */}
          <OverflowMenu label={t('action.more') as string} data-testid="sale-detail-more" items={saleMenu} />
        </ActionSlot>
      </PanelHeader>

      {/* 밴드2 — 접근·단계·담당 칩 (값은 칩, 고치는 컨트롤은 누를 때만) */}
      <DetailMetaBar data-testid="sale-detail-meta">
        <DetailMetaLeft>{saleMeta}</DetailMetaLeft>
        <DetailMetaRight>
          {/* ★ 이름만 떠 있어 무엇인지 알 수 없었다(Irene: "고객 프로필에 우측에 irene이 왜 나와?
              이것도 뭐야? 담당이야 뭐야?"). 값 앞에 **무엇인지**를 붙인다. */}
          <MetaDim>
            {t('list.assignee') as string} · {client.assigned_member?.name ? <PersonName userId={client.assigned_member.id} name={client.assigned_member.name} /> : (t('list.assigneeNone') as string)}
          </MetaDim>
          {/* ★ 2026-09-13 (Irene: "고객 전체프로필에서 Q sale로 돌아가는 링크 좀 추가할까? …
              뒤로가기가 우측 상단에 있어서 꽤나 불편하네.")
              좌측 뒤로가기는 그대로 두되, 어디로 돌아가는지 **이름이 있는 문**을 하나 둔다. */}
          {/* 업무 추가 — 우측 패널의 같은 버튼과 **같은 라벨·같은 폼**이다 */}
          <MiniBtn type="button" data-testid="sale-detail-task" onClick={() => setTaskOpen(true)}>
            {t('action.addTask') as string}
          </MiniBtn>
          <MiniBtn type="button" data-testid="sale-detail-back-list" onClick={() => navigate('/sale')}>
            {t('page.backToList') as string}
          </MiniBtn>
        </DetailMetaRight>
      </DetailMetaBar>

      </>);
      })()}

      <Body>
        <LeftCol>
          <FlowStrip data={flow.data} variant="block" businessId={businessId ?? undefined} onChanged={() => { void flow.reload(); }} />
          {/* 히스토리 요약 — 좌측 최상단(§5.3). 요약이 틀렸을 때 **원문으로 내려가는 길**을 같이 둔다 */}
          <SummaryCard
            key={`summary-${client.id}`}
            businessId={businessId}
            clientId={cid}
            onFilterRefs={(refs) => { setRefFilter(refs); setRightView('activity'); }}
            refFilterActive={!!refFilter}
            onClearFilter={() => setRefFilter(null)}
          />
          <ClientStatusBanner businessId={businessId as number} canManage={canManage}
            client={{ ...client, invite_email: client.contact?.invite_email || null }}
            onInvite={() => setInviteFormOpen(true)} onRestore={() => { void restoreClient(); }}
            onChanged={() => silentReload()} />
          <Card>
            <CardTitle>{t('detail.profile') as string}</CardTitle>
            <ClientProfileForm
              key={`profile-${client.id}`}
              client={client}
              onSave={save}
              onSaveKind={canManage ? async (kind) => {
                await putClientFields(businessId as number, client.id, { kind });
                silentReload();
              } : undefined}
            />
          </Card>

          <Card>
            <CardTitle>{t('detail.channels') as string}</CardTitle>
            <ChannelRow>
              <Dim>{t('detail.channelChat', { count: client.channels.conversations }) as string}</Dim>
              <Dim>{t('detail.channelMail', { count: client.channels.email_threads }) as string}</Dim>
              <Dim>{t('detail.channelGuest', { count: client.channels.guest_links }) as string}</Dim>
            </ChannelRow>
          </Card>

          {/* 연결 — 업무·파일·프로젝트. 우측 패널과 **같은 컴포넌트**를 쓴다(갈라지지 않게) */}
          <Card>
            <CardTitle>{t('detail.links', { defaultValue: '연결' }) as string}</CardTitle>
            <ClientLinksSection
              businessId={businessId as number}
              clientId={cid}
              clientName={client.display_name || client.company_name || ''}
              projects={client.projects || []}
              onChanged={() => silentReload()}
              onOpenTask={(id) => navigate(`/tasks?task=${id}`)}
              onOpenProject={(id) => navigate(`/projects/p/${id}`)}
            />
          </Card>

          {/* 사업자·증빙 · 정기 청구 · 메모 — 패널과 같은 묶음(설정 > 고객 을 합치며 옮겼다) */}
          <Card>
            <RecordStack>
              <ClientRecordSections businessId={businessId as number} client={client} canManage={canManage}
                onSaved={() => silentReload()} />
            </RecordStack>
          </Card>
          <ClientAddDrawer open={inviteFormOpen} onClose={() => setInviteFormOpen(false)} businessId={businessId as number}
            inviteFor={{ ...client, invite_email: client.contact?.invite_email || null }}
            onDone={() => silentReload()} />
        </LeftCol>

        <RightCol>
          {/* ★ 2026-10-23 (Irene «좌측에 모든 내용이 이렇게 몰려있는게 맞아? 히스토리라도 우측으로 넘어가야 하는 거 아닐까?»)
              단계 이력·변경 이력을 좌측 맨 아래에서 우측으로 옮겼다. 타임라인 길이와 상관없이 바로 보이게 탭으로 가른다.
              탭 껍데기는 Q sale 상단과 같은 공용 알약. */}
          <RightTabs role="tablist" data-testid="sale-detail-right-tabs">
            <SegmentedBtn type="button" role="tab" aria-selected={rightView === 'activity'} $active={rightView === 'activity'}
              data-testid="sale-detail-tab-activity" onClick={() => setRightView('activity')}>
              {t('detail.tabActivity') as string}
            </SegmentedBtn>
            <SegmentedBtn type="button" role="tab" aria-selected={rightView === 'history'} $active={rightView === 'history'}
              data-testid="sale-detail-tab-history" onClick={() => setRightView('history')}>
              {t('detail.tabHistory') as string}
            </SegmentedBtn>
          </RightTabs>
          {rightView === 'history' ? (
            <HistoryStack data-testid="sale-detail-history-pane">
              <Card>
                <CardTitle>{t('stage.history') as string}</CardTitle>
                {client.stage_history.length === 0 ? (
                  <Dim>{t('stage.historyEmpty') as string}</Dim>
                ) : (
                  <HistoryList>
                    {client.stage_history.map((h) => (
                      <HistoryRow key={h.id}>
                        <HistoryText>
                          {t('timeline.stageChanged', {
                            from: h.from ? (t(`stage.${h.from}`) as string) : '—',
                            to: t(`stage.${h.to}`) as string,
                          }) as string}
                          {h.origin === 'auto' && <TagDim>{t('record.auto') as string}</TagDim>}
                        </HistoryText>
                        <HistoryMeta title={formatDateTime(h.at)}>
                          {h.changed_by?.name ? <PersonName userId={h.changed_by.id} name={h.changed_by.name} /> : (t('stage.changed_manual') as string)}
                        </HistoryMeta>
                      </HistoryRow>
                    ))}
                  </HistoryList>
                )}
              </Card>

              <Card>
                <ClientAuditHistory businessId={businessId as number} clientId={client.id} />
              </Card>
            </HistoryStack>
          ) : (<>
          <FilterRow role="tablist">
            <FilterChip type="button" role="tab" aria-selected={filter === 'all'} $on={filter === 'all'}
              onClick={() => setFilter('all')}>{t('timeline.all') as string}</FilterChip>
            {CHANNEL_CHIPS.map((c) => (
              <FilterChip key={c} type="button" role="tab" aria-selected={filter === c} $on={filter === c}
                onClick={() => setFilter((prev) => (prev === c ? 'all' : c))}>
                {t(`timeline.channel.${c}`) as string}
              </FilterChip>
            ))}
          </FilterRow>
          {refFilter && (
            <FilterNotice role="status">
              {t('summary.evidence', { count: refFilter.length }) as string}
              <MiniBtn type="button" onClick={() => setRefFilter(null)}>{t('summary.clearFilter') as string}</MiniBtn>
            </FilterNotice>
          )}
          <ClientTimeline
            items={refFilter
              ? items.filter((it) => refFilter.some((r) => r.type === it.type && String(r.id) === String(it.id)))
              : items}
            onOpen={(it) => openSaleTimelineItem(it, navigate)}
            renderActions={(it) => {
              const meta = (it.meta || {}) as Record<string, unknown>;
              if (it.type !== 'interaction') return null;
              return (
                <RowActions onClick={(e) => e.stopPropagation()}>
                  {/* Q note 에서 저장한 상담 — 원본 노트로 돌아가는 길. 기록만 남기고 길이 없으면
                      연결이 아니라 복사다. 새 탭으로 연다(보던 상담을 잃지 않게). */}
                  {meta.source_kind === 'qnote' && !!meta.qnote_session_id && (
                    <MiniBtn type="button" data-testid={`sale-record-open-note-${it.id}`}
                      onClick={() => tabStore.openInNewTab(`/notes/${meta.qnote_session_id}`)}>
                      {t('record.openNote', { defaultValue: '노트 열기' }) as string}
                    </MiniBtn>
                  )}
                  {/* #382 — 이 상담 기록에서 업무를 뽑는다. 만든 업무는 이 고객의 업무다. */}
                  <MiniBtn type="button" data-testid={`sale-record-extract-${it.id}`}
                    onClick={() => openExtract([it.title, (meta.text as string) || ''].filter(Boolean).join('\n'))}>
                    {t('record.extractTasks') as string}
                  </MiniBtn>
                  {meta.origin === 'auto' && meta.reviewed === false && (
                    <MiniBtn type="button" onClick={async () => {
                      if (!businessId) return;
                      await reviewInteraction(businessId, cid, Number(it.id));
                      silentReload();
                    }}>{t('record.markReviewed') as string}</MiniBtn>
                  )}
                  <MiniBtn type="button" data-testid={`sale-record-delete-${it.id}`}
                    onClick={() => setDeleteTarget(Number(it.id))}>{t('record.delete') as string}</MiniBtn>
                </RowActions>
              );
            }}
          />
          {hasMore && (
            <MoreRow>
              <ActionButton tone="secondary" size="sm" onClick={() => loadTimeline(false)}>
                {t('timeline.more') as string}
              </ActionButton>
            </MoreRow>
          )}
          </>)}
        </RightCol>
      </Body>

      {/* 업무 추가 — 우측 패널과 **같은 폼**. 고객을 실어 보내 그 고객의 업무가 되게 한다(tasks.client_id).
          만들고 나면 타임라인까지 같이 되읽는다 — 추가한 것이 바로 보여야 "연결이 계속되서 보인다". */}
      {taskOpen && businessId && (
        <TaskCreateForm businessId={businessId} layout="drawer" fixedClientId={cid}
          onClose={() => setTaskOpen(false)}
          onCreated={() => { setTaskOpen(false); silentReload(); }} />
      )}
      {businessId && (
        <AiTaskCreateModal
          open={extractText !== null}
          onClose={() => setExtractText(null)}
          businessId={businessId}
          members={extractMembers}
          initialPrompt={extractText || ''}
          clientId={cid}
          onCreated={() => { setExtractText(null); silentReload(); }}
        />
      )}
      <RecordModal
        open={recordOpen}
        businessId={businessId}
        clientId={cid}
        onClose={() => setRecordOpen(false)}
        onSaved={() => { setRecordOpen(false); silentReload(); }}
      />
      <LostReasonModal
        open={lostOpen}
        businessId={businessId}
        clientId={cid}
        onClose={() => setLostOpen(false)}
        onConfirm={async (reason, note) => {
          if (!businessId) return;
          await setSaleStage(businessId, cid, { to: 'lost', lost_reason: reason, lost_note: note });
          setLostOpen(false);
          silentReload();
        }}
      />
      <ConfirmDialog
        isOpen={deleteTarget !== null}
        title={t('record.delete') as string}
        message={t('record.deleteConfirm') as string}
        confirmText={t('record.delete') as string}
        cancelText={t('inquiry.cancel') as string}
        variant="danger"
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (businessId && deleteTarget) await deleteInteraction(businessId, cid, deleteTarget);
          setDeleteTarget(null);
          silentReload();
        }}
      />
    </Page>
  );
}

function daysSince(iso: string): number {
  const ms = Date.now() - new Date(iso).getTime();
  return Math.max(1, Math.floor(ms / 86400000) + 1);
}

// ─── 기록 추가 ────────────────────────────────────────────────────
// ─── styled ──────────────────────────────────────────────────────
const Page = styled.div`display: flex; flex-direction: column; height: 100%; min-height: 0; background: #F8FAFC;`;
const TitleSlot = styled.div`display: flex; align-items: baseline; gap: 8px; min-width: 0;`;
const ActionSlot = styled.div`display: flex; align-items: center; gap: 8px; flex-shrink: 0;`;
const HeaderSub = styled.span`flex: 0 100 auto; min-width: 0; font-size: 0.8125rem; color: #94A3B8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const Body = styled.div`
  flex: 1; min-height: 0; overflow-y: auto; padding: 16px 20px 88px;
  display: grid; grid-template-columns: 360px 1fr; gap: 16px; align-items: start;
  @media (max-width: 1024px) { grid-template-columns: 1fr; }
  @media (max-width: 640px) { padding: 14px 14px 88px; }
`;
const LeftCol = styled.div`display: flex; flex-direction: column; gap: 12px; min-width: 0;`;
const RecordStack = styled.div`display: flex; flex-direction: column; gap: 20px;`;
const RightCol = styled.div`display: flex; flex-direction: column; gap: 10px; min-width: 0;`;
const RightTabs = styled(SegmentedToggle)`align-self: flex-start;`;
const HistoryStack = styled.div`display: flex; flex-direction: column; gap: 12px;`;
const Card = styled.section`background: #fff; border: 1px solid #E2E8F0; border-radius: 12px; padding: 14px;`;
const CardTitle = styled.h2`margin: 0 0 10px; font-size: 0.8125rem; font-weight: 700; color: #334155;`;
const Dim = styled.span`font-size: 0.8125rem; color: #64748B;`;
const MetaDim = styled.span`font-size: 0.75rem; color: #94A3B8; white-space: nowrap;
  @media (max-width: 640px) { min-width: 0; white-space: normal; overflow-wrap: anywhere; }`;
const TagDim = styled.span`margin-left: 6px; font-size: 0.6875rem; font-weight: 700; color: #64748B; background: #F1F5F9; border-radius: 999px; padding: 1px 6px;`;
const HistoryList = styled.div`display: flex; flex-direction: column; gap: 8px;`;
const HistoryRow = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 10px;`;
const HistoryText = styled.div`font-size: 0.8125rem; color: #0F172A; min-width: 0;`;
const HistoryMeta = styled.div`font-size: 0.75rem; color: #94A3B8; white-space: nowrap;`;
const ChannelRow = styled.div`display: flex; gap: 14px; flex-wrap: wrap;`;
/* 프로젝트 목록은 ClientLinksSection 이 그린다 — 여기 있던 ProjectList/ProjectRow 는 지웠다 */
const FilterRow = styled.div`display: flex; gap: 6px; flex-wrap: wrap;`;
const FilterChip = styled.button<{ $on: boolean }>`
  height: 36px; padding: 0 12px; border-radius: 999px; cursor: pointer;
  font-size: 0.75rem; font-weight: 600;
  border: 1px solid ${(p) => (p.$on ? '#5EEAD4' : '#E2E8F0')};
  background: ${(p) => (p.$on ? '#F0FDFA' : '#fff')};
  color: ${(p) => (p.$on ? '#0F766E' : '#64748B')};
`;
const MoreRow = styled.div`display: flex; justify-content: center; padding: 8px 0;`;
const RowActions = styled.div`display: flex; gap: 6px;`;
/* 근거 필터가 걸려 있음을 타임라인 위에서 알린다 (요약 카드의 ⓘ근거 클릭 결과) */
const FilterNotice = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 8px 12px; border-radius: 8px; font-size: 0.75rem; color: #0F766E;
  background: #F0FDFA; border: 1px solid #99F6E4;
`;
const MiniBtn = styled.button`
  height: 36px; padding: 0 10px; border-radius: 6px; cursor: pointer;
  font-size: 0.6875rem; font-weight: 600; color: #475569;
  background: #fff; border: 1px solid #E2E8F0;
  &:hover { background: #F8FAFC; }
`;
/* 배지·칩은 컨트롤 높이 토큰(36/40/44) 대상이 아니다 — padding 으로 키워 글자 배율을 따라가게 한다 */
const AccessPill = styled.span<{ $kind: AccessKind }>`
  display: inline-flex; align-items: center; padding: 4px 10px; border-radius: 999px; line-height: 1.3;
  font-size: 0.6875rem; font-weight: 700; white-space: nowrap;
  background: ${(p) => ACCESS_STYLE[p.$kind].bg}; color: ${(p) => ACCESS_STYLE[p.$kind].fg};
`;
const QuotaPill = styled.span`
  display: inline-flex; align-items: center; padding: 4px 10px; border-radius: 999px; line-height: 1.3;
  font-size: 0.6875rem; font-weight: 600; color: #64748B; background: #F8FAFC; border: 1px solid #E2E8F0;
  white-space: nowrap;
`;
const LostPill = styled(QuotaPill)`color: #991B1B; background: #FEE2E2; border-color: #FECACA;`;
