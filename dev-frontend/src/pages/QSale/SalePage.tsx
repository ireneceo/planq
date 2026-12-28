// pages/QSale/SalePage.tsx — Q sale 목록 (docs/Q_SALE_DESIGN.md §5.2)
//   관리 리스트 패턴(PageShell) — 고객 관리 목록과 같은 규격.
//   ★ 접근 종류·한도 포함 여부는 서버가 준 값만 쓴다(화면이 user_id 로 판정하지 않는다).
import PersonName from '../../components/Common/PersonName';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { canManageClients } from '../../components/Clients/clientPermissions';
import { BetaNotice } from '../../components/Common/BetaChip';   // #449
import { openFeedback } from '../../utils/feedbackOpen';
import { useNavigate, useSearchParams } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { onSocket } from '../../services/socket';
import PageShell from '../../components/Layout/PageShell';
import ClientPanel from '../../components/QSale/ClientPanel';
import ClientLink from '../../components/QSale/ClientLink';
import PlanQSelect from '../../components/Common/PlanQSelect';
// 새 노트 메뉴는 Q note 사이드바의 ＋ 와 **같은 한 벌** — 베끼지 않고 가져다 쓴다
import { NewNoteMenu, NewSessionWrap, openQNoteWithKind } from '../../components/QNote/newNoteMenu';
import { usePopoverAnchor } from '../../components/Common/popoverAnchor';
import { FilterBar, FilterSlot, FilterSearchSlot, ToggleFilter, CheckFilter, axisOption, FilterCollapsible, FilterMoreToggle } from '../../components/Common/filterBar';
import SearchBox from '../../components/Common/SearchBox';
import { HeaderCta, CtaPlus } from '../../components/Common/headerCta';
import NoticeMailButton from '../../components/ClientNotice/NoticeMailButton';
import { ChipRow, FilterChip, ChipDivider, ChipRight } from '../../components/Common/filterChip';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import ActionButton from '../../components/Common/ActionButton';
import LetterAvatar from '../../components/Common/LetterAvatar';
import PartnerKindBadge from '../../components/Common/PartnerKindBadge';
import ClientAddDrawer from '../../components/Clients/ClientAddDrawer';
import CardPhotoButton from '../../components/Clients/CardPhotoButton';
import { downloadRowsAsCsv } from '../../utils/csv';
// ★ 2026-09-12 Irene: "상세(채팅, 메일, 전화, 등등) > 고객 이렇게 들어가야지 · 상담리스트, 고객리스트 2가지 다 보여줘도 좋고"
//   입구를 상담(고객 미등록 문의)으로 바꾸고 고객 목록은 옆 탭으로 둔다. 목록·액션은 SaleInboxList 한 곳.
import InquiryCandidateList from '../../components/QSale/InquiryCandidateList';
import { useCandidateCounts } from '../../components/QSale/useCandidateCounts';
import SaleInboxList from '../../components/QSale/SaleInboxList';
import SaleCueBar from '../../components/QSale/SaleCueBar';
import AddInquiryModal from '../../components/QSale/AddInquiryModal';
import PageLinkDialog from '../../components/WorkspacePage/PageLinkDialog';
import InquirySection from '../../components/QSale/InquirySection';
// 응대 내역 입력칸은 **공용 한 벌** — RecordModal 과 같은 것을 쓴다
// 이메일·전화는 **공용 입력**을 쓴다 — 형식을 입력 중에 맞춰 주고 틀리면 그 자리에서 말한다
import {
  listSaleClients, getSaleSummary,
  SALE_STAGES, IN_PROGRESS_STAGES,
  type SaleClient, type SaleSummary, type SaleStage, type AccessKind,
} from '../../services/sale';
import { getCardIntake, type CardIntake } from '../../services/sale';
import { ACCESS_KINDS, ACCESS_STYLE } from '../../utils/clientLabel';
import { canPurchaseInApp } from '../../utils/purchase';

const PAGE = 50;

// embedded — 설정 › 구성원·고객 의 [고객] 탭이 **이 본체를 그대로** 얹는다(2026-10-22 Fable 판정 4 «본체가 하나»).
//   고객 탭만 · 머리줄 없이(설정 화면의 머리줄이 있다) · 상담·Cue·상담 진행은 뺀다. 목록·필터·패널(?client=)·고객 추가는 같은 것.
export default function SalePage({ embedded = false }: { embedded?: boolean } = {}) {
  const { t } = useTranslation('qsale');
  const { user } = useAuth();
  const navigate = useNavigate();
  const { formatTimeAgo, formatDateTime } = useTimeFormat();
  const businessId = user?.business_id ? Number(user.business_id) : null;

  const [items, setItems] = useState<SaleClient[]>([]);
  const [pageLinkOpen, setPageLinkOpen] = useState(false);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [summary, setSummary] = useState<SaleSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState('');
  // 입구는 상담(고객 미등록 문의)이다 — 고객 목록은 옆 탭. Irene 2026-09-12
  const [tab, setTab] = useState<'inbox' | 'clients' | 'candidates'>(embedded ? 'clients' : 'inbox');
  const [stage, setStage] = useState<string>('');
  const [access, setAccess] = useState<string>('');
  const [assignee, setAssignee] = useState<string>('');
  // ★ 2026-09-14 — 상담 탭 필터도 **부모가 들고 있다.** 두 탭이 같은 축(단계·접근·담당)을 쓰므로
  //   탭을 오갈 때 고른 것이 유지되고, 필터 UI 도 한 벌만 그린다(자식 안에 또 그리면 갈라진다).
  const [replyOnly, setReplyOnly] = useState(false);
  const [hideClosed, setHideClosed] = useState(true);
  // 폰에서 필터 접기 — 기본 닫힘, 사용자가 연 상태는 기억한다(Q mail 과 같은 거동, #447)
  const [filtersOpen, setFiltersOpen] = useState<boolean>(() => {
    try { return localStorage.getItem('planq.sale.filtersOpen') === '1'; } catch { return false; }
  });
  const [inboxCounts, setInboxCounts] = useState<{ needs_reply: number } | null>(null);
  // 문의 후보 수 — 원천은 GET candidates 하나. 후보 탭을 보는 동안은 그 목록이 받은 숫자를 그대로 쓴다
  const [candCounts, setCandCounts] = useCandidateCounts(businessId, !embedded && tab !== 'candidates');
  const [addOpen, setAddOpen] = useState(false);
  // 고객 탭 [+ 고객 추가](초대 / 직접 관리) — 2026-10-16 설정 > 고객 을 Q sale 로 합치며 옮겼다.
  //   관리 행위라 대표·플랫폼 관리자에게만(옛 설정 화면과 같은 선). 멤버는 고객 탭에서도 [응대 추가] 를 본다.
  const canManage = canManageClients(user);   // 프로젝트 > 고객 · 설정 > 구성원·고객 과 같은 술어
  const [clientAddOpen, setClientAddOpen] = useState(false);
  const [clientAddPrefill, setClientAddPrefill] = useState<{ name?: string; email?: string; company?: string; phone?: string; job_title?: string; department?: string; kind?: 'freelancer' | 'vendor' } | null>(null);
  // 받은 명함에서 왔을 때(내 명함 > 받은 명함 [고객으로 추가] → ?new=1&card=<보관본 id>) — 서버 판정을 드로어에 넘긴다
  const [clientAddFromCard, setClientAddFromCard] = useState<{ savedCardId: number; colleague: boolean; match: CardIntake['match'] } | null>(null);
  // 메일 «고객으로 저장»(?thread=) — 드로어가 그 메일 서명으로 빈 칸을 채운다
  const [clientAddFromMail, setClientAddFromMail] = useState<{ threadId: number } | null>(null);
  // 명함 사진에서 왔을 때 — 원본 파일(저장 뒤 고객 파일로 남긴다)·읽기 결과·못 읽었을 때 이유
  const [clientAddFromPhoto, setClientAddFromPhoto] = useState<{ file: File; match: CardIntake['match']; notice: string | null } | null>(null);
  // 보관 축 — 고객 탭만(활성 = 보관 안 한 것 · 보관 = 보관만)
  const [statusAxis, setStatusAxis] = useState<string>('');
  // [상담 진행] 드롭다운 — 좌표·바깥클릭·Esc·포커스는 공용 앵커 한 벌(각자 계산하면 갈라진다).
  const noteAnchor = usePopoverAnchor();
  // ★ 행을 눌러도 **페이지를 갈아타지 않는다** (Irene 2026-09-12: "고객탭에서는 리스트 누르면
  //   페이지 전환하지 말고 우측패널 나오게 하고"). 전체를 보려면 패널 헤더의 전체보기 아이콘.
  // ★ 우측 패널은 **URL 과 묶는다**(UI_DESIGN_GUIDE §1.9 · CLAUDE.md 상세/드로어 URL 싱크).
  //   state 로만 열면 새로고침하면 사라지고, 링크를 보내도 상대는 목록만 본다.
  //   ★ 초기값으로만 읽지 않는다 — keep-alive 탭에서는 컴포넌트가 살아 있어 초기값이 다시 안 돈다
  //     (memory feedback_url_param_read_once_keepalive). searchParams 를 그대로 정본으로 쓴다.
  const [searchParams, setSearchParams] = useSearchParams();
  const panelClientId = (() => {
    const raw = searchParams.get('client');
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
  })();
  const setPanelClientId = useCallback((next: number | null | ((prev: number | null) => number | null)) => {
    setSearchParams((sp) => {
      const cur = (() => { const r = sp.get('client'); const n = r ? Number(r) : NaN; return Number.isFinite(n) && n > 0 ? n : null; })();
      const v = typeof next === 'function' ? (next as (p: number | null) => number | null)(cur) : next;
      const out = new URLSearchParams(sp);
      if (v) out.set('client', String(v)); else out.delete('client');
      return out;
    }, { replace: true });
  }, [setSearchParams]);
  // ★ 2026-09-14 (Irene: *"확인필요에서 영업 링크 누르면 우측패널이 고객정보 나오는데 상담관리가 안되네.
  //   그냥 상담에서 검색해서 해당 상담이 딱 리스트업된 상태가 되게 해줘."*)
  //   확인필요·알림이 `/sale?q=이름` 으로 보낸다. 열자마자 **상담 탭에서 그 건만 걸러진 상태**가 되고,
  //   단계 바꾸기·메모·일정을 그 행에서 바로 할 수 있다(고객 패널에서는 못 하던 것들이다).
  //   ★ 초기값으로만 읽지 않는다 — keep-alive 탭은 컴포넌트가 살아 있어 초기값이 다시 안 돈다.
  //   ★ 2026-09-16 (Irene: *"확인필요에서 영업리스트 누르면 검색되어서 넘어가는데 리스트에 검색된
  //     형태가 아니야."*) — 9-14 판은 **무조건 상담 탭**을 열었다. 그런데 상담 탭은 정의상
  //     "고객으로 **등록되지 않은** 접점" 만 담는다(services/saleInbox.js). 확인필요 영업 항목
  //     5종 중 4종은 **등록된 고객**이라 그 목록에 있을 수 없다 — 검색어만 칸에 박히고 0건이 된다.
  //     이제 보내는 쪽이 `?tab=` 으로 **그 건이 실제로 들어 있는 탭**을 같이 알려준다.
  //     탭을 안 알려준 옛 링크는 종전대로 상담 탭(호환).
  const urlQ = searchParams.get('q') || '';
  const urlTab = searchParams.get('tab');
  useEffect(() => {
    if (embedded) return;   // 설정에 얹힌 고객 목록 — ?tab= 은 설정 화면의 것이다
    if (!urlQ && !urlTab) return;
    if (urlQ) setQ(urlQ);
    setTab(urlTab === 'clients' || urlTab === 'candidates' ? urlTab : 'inbox');
  }, [urlQ, urlTab, embedded]);

  // `?new=1&email=&name=` — 메일 «고객으로 저장»·옛 설정 > 고객 주소가 보낸다. 고객 탭에서 고객 추가를 **채워서** 연다.
  //   한 번 쓰고 지운다(새로고침·공유 때 다시 열리지 않게). keep-alive 탭이라 초기값이 아니라 주소를 따라간다.
  const urlNew = searchParams.get('new');
  useEffect(() => {
    if (urlNew !== '1') return;
    setTab('clients');
    const cardId = Number(searchParams.get('card')) || null;
    setSearchParams((sp) => {
      const out = new URLSearchParams(sp);
      out.delete('new'); out.delete('email'); out.delete('name'); out.delete('card'); out.delete('thread'); out.delete('kind');
      return out;
    }, { replace: true });
    if (cardId && businessId) {
      // 명함 값은 서버가 준다(보관본은 내 것만) — 주소에 이름·연락처를 싣지 않는다
      void getCardIntake(businessId, cardId).then((it) => {
        const v = it.values;
        setClientAddPrefill({
          name: v.name || '', email: v.email || '', company: v.company || '', phone: v.mobile || v.phone || '',
          job_title: v.job_title || '', department: v.department || '',
        });
        setClientAddFromCard({ savedCardId: cardId, colleague: it.colleague, match: it.match }); setClientAddFromMail(null);
        setClientAddFromPhoto(null);
        setClientAddOpen(true);
      }).catch(() => { setClientAddFromCard(null); setClientAddFromMail(null); setClientAddPrefill(null); setClientAddOpen(true); });
      return;
    }
    setClientAddFromCard(null); setClientAddFromMail(null); setClientAddFromPhoto(null);
    // 메일에서 왔으면(`thread`) 드로어가 그 메일 서명으로 빈 칸을 채운다 — 이메일·이름으로 먼저 연다
    const threadId = Number(searchParams.get('thread')) || null;
    setClientAddFromMail(threadId ? { threadId } : null);
    // `kind=freelancer|vendor` — 한도 창 «프리랜서·외부 인력으로 등록» 이 보낸다(2026-12-15). 모르는 값은 버린다.
    const urlKind = searchParams.get('kind');
    const kind = urlKind === 'freelancer' || urlKind === 'vendor' ? urlKind : undefined;
    setClientAddPrefill({ email: searchParams.get('email') || '', name: searchParams.get('name') || '', kind });
    setClientAddOpen(true);
  }, [urlNew, searchParams, setSearchParams, businessId]);

  // 상담 목록을 다시 읽게 하는 신호 — 문의를 추가하면 **그 목록에** 들어와야 한다
  const [inboxRefresh, setInboxRefresh] = useState(0);

  const filters = useMemo(() => ({ q, stage, access, assignee, status: statusAxis }), [q, stage, access, assignee, statusAxis]);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const load = useCallback(async (opts: { silent?: boolean; page?: number } = {}) => {
    if (!businessId) return;
    const p = opts.page || 1;
    if (!opts.silent) setLoading(true);
    try {
      const [list, sum] = await Promise.all([
        listSaleClients(businessId, { ...filtersRef.current, limit: PAGE, page: p }),
        p === 1 ? getSaleSummary(businessId) : Promise.resolve(null),
      ]);
      setItems((prev) => (p === 1 ? list.items : [...prev, ...list.items]));
      setTotal(list.total);
      setHasMore(list.hasMore);
      setPage(p);
      if (sum) setSummary(sum);
      setError(null);
    } catch {
      setError('load_failed');
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  // 검색·필터는 300ms 디바운스 (타이핑마다 서버를 치지 않는다)
  useEffect(() => {
    const h = window.setTimeout(() => { load({ page: 1 }); }, q ? 300 : 0);
    return () => window.clearTimeout(h);
  }, [q, stage, access, assignee, statusAxis, load]);

  // 실시간 — 다른 사람이 고객을 저장·수정하면 즉시 반영 (CLAUDE.md 운영 안정성 16)
  const silentLoad = useCallback(() => { load({ silent: true, page: 1 }); }, [load]);
  useEffect(() => {
    let pending: number | null = null;
    const debounced = () => {
      if (pending) return;
      pending = window.setTimeout(() => { pending = null; silentLoad(); }, 250);
    };
    const offs = [
      onSocket('client:new', debounced),
      onSocket('client:updated', debounced),
      onSocket('client:deleted', debounced),
      onSocket('interaction:new', debounced),
      onSocket('interaction:updated', debounced),
      onSocket('interaction:deleted', debounced),
    ];
    return () => { if (pending) window.clearTimeout(pending); offs.forEach((off) => off()); };
  }, [silentLoad]);
  useVisibilityRefresh(silentLoad);

  const quotaLabel = summary ? t('quota.header', {
    clients: summary.quota.clients,
    clients_max: summary.quota.clients_max ?? (t('quota.unlimited', { defaultValue: '무제한' }) as string),
    prospects: summary.quota.prospects,
    prospects_max: summary.quota.prospects_max ?? (t('quota.unlimited', { defaultValue: '무제한' }) as string),
  }) as string : '';

  // 한도의 80% 를 넘었는가 — 늘리는 길을 내보일지 판정한다(무제한이면 언제나 아니다).
  const quotaTight = !!summary && (
    (!!summary.quota.clients_max && summary.quota.clients / summary.quota.clients_max >= 0.8)
    || (!!summary.quota.prospects_max && summary.quota.prospects / summary.quota.prospects_max >= 0.8)
  );

  // ★ 2026-09-14 2차 — 첫 옵션의 라벨은 **축 이름**이다 (Irene: *"항목명으로 필요 없고 전체가
  //   필요없는 거야."*). 고르기 전에는 무슨 축인지 보이고, 이 옵션을 다시 고르면 필터가 풀린다.
  //   `axisOption` 한 함수로만 만든다 — 손으로 쓰면 화면마다 "전체"/축 이름이 섞인다.
  const stageOptions = useMemo(() => ([
    axisOption(t('stage.label') as string),
    { value: 'in_progress', label: t('list.stageInProgress') as string },
    ...SALE_STAGES.map((s) => ({ value: s, label: t(`stage.${s}`) as string })),
  ]), [t]);
  const statusOptions = useMemo(() => ([
    axisOption(t('clientStatus.label', { defaultValue: '보관' }) as string),
    { value: 'active', label: t('clientStatus.active', { defaultValue: '활성' }) as string },
    { value: 'archived', label: t('clientStatus.archived', { defaultValue: '보관됨' }) as string },
  ]), [t]);
  const accessOptions = useMemo(() => ([
    axisOption(t('access.label') as string),
    ...ACCESS_KINDS.map((k) => ({ value: k, label: t(`access.${k}`) as string })),
  ]), [t]);
  const assigneeOptions = useMemo(() => {
    const names = new Map<number, string>();
    for (const c of items) if (c.assigned_member) names.set(c.assigned_member.id, c.assigned_member.name);
    return [
      axisOption(t('list.assignee') as string),
      { value: 'none', label: t('list.assigneeNone') as string },
      ...[...names.entries()].map(([id, name]) => ({ value: String(id), label: name })),
    ];
  }, [items, t]);

  const Shell = embedded ? EmbeddedShell : PageShell;
  const pageLinkDialog = businessId ? <PageLinkDialog open={pageLinkOpen} onClose={() => setPageLinkOpen(false)} businessId={businessId} /> : null;
  return (
    <Shell
      title={t('page.title') as string}
      count={summary ? summary.in_progress : undefined}
      actions={(
        <Actions>
          {/* ★ 2026-09-14 (Irene: *"Q sale UI를 Q task 처럼 해줘. 우측 상단에 연회색 탭으로 상담, 고객을
              넣어주고 … 색상이나 디자인 막 바꾸지 말고 배치를 맞춰봐."*)
              탭이 **머리 오른쪽**으로 올라간다. Q task 의 [내 업무 | 전체 업무] 와 같은 컴포넌트다
              (`components/Common/segmentedToggle` — 베끼지 않고 빼서 같이 쓴다).

              ★ 2026-09-14 2차 → 3차로 **한 번 더 바뀌었다.** 2차에는 검색까지 머리줄로 올렸는데
                Irene 이 되돌렸다(*"검색창 왜 위에 있어? 필터들 맨 앞에 둬."*).
                지금 자리 — 머리줄: [상담|고객] [+ 고객응대 내역 추가] / 필터줄: [검색] [단계] [접근] … */}
          {!embedded && <SaleTabs role="tablist">
            <SegmentedBtn type="button" role="tab" aria-selected={tab === 'inbox'} data-testid="sale-tab-inbox"
              $active={tab === 'inbox'} onClick={() => setTab('inbox')}>
              {t('list.tabInbox') as string}
            </SegmentedBtn>
            <SegmentedBtn type="button" role="tab" aria-selected={tab === 'clients'} data-testid="sale-tab-clients"
              $active={tab === 'clients'} onClick={() => setTab('clients')}>
              {t('list.tabClients') as string}
            </SegmentedBtn>
            <SegmentedBtn type="button" role="tab" aria-selected={tab === 'candidates'} data-testid="sale-tab-candidates"
              $active={tab === 'candidates'} onClick={() => setTab('candidates')}>
              {t('list.tabCandidates') as string}{candCounts && candCounts.recent > 0 ? <TabCount>{candCounts.recent}</TabCount> : null}
            </SegmentedBtn>
          </SaleTabs>}
          {/* 우리 페이지 — 고객에게 줄 링크를 Q sale 에서 바로(docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §7 ② ⓑ) */}
          {!embedded && businessId && (
            <PageLinkBtn type="button" data-testid="sale-wspage-link" onClick={() => setPageLinkOpen(true)}
              title={t('wspage.dialogTitle', { ns: 'settings', defaultValue: '우리 페이지' }) as string}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
              <span>{t('wspage.dialogTitle', { ns: 'settings', defaultValue: '우리 페이지' }) as string}</span>
            </PageLinkBtn>
          )}
          {/* ★ 2026-09-14 3차 (Irene: *"+고객응대 내역 추가 버튼은 Q task 에 +업무추가랑 같은
              버튼으로 해. 활성화 버튼."* · *"프로젝트 헤더처럼."*)
              머리줄 주 액션은 **공용 `HeaderCta` 한 곳**에서 온다 — 프로젝트 [+ 새 프로젝트] ·
              Q task [+ 업무 추가] 와 같은 껍데기다. 오전에는 secondary(흰 배경)였는데,
              세 화면을 나란히 놓으면 여기만 눌리지 않는 버튼처럼 보였다. */}
          {/* 탭마다 주 액션 하나 — 고객 탭은 [+ 고객 추가](초대 / 직접 관리), 상담 탭은 [+ 고객응대 내역 추가](문의).
              문의 저장은 «상담 기록» 이 본체라 폼이 다르다 — 한 폼에 세 갈래를 묶지 않는다(Fable 2026-10-16). */}
          {tab === 'clients' && canManage && businessId && (
            <CardPhotoButton businessId={businessId} onRead={(r, file, err) => {
              const v = r?.values;
              setClientAddFromCard(null); setClientAddFromMail(null);
              setClientAddPrefill(v ? {
                name: v.name || '', email: v.email || '', company: v.company || '', phone: v.mobile || v.phone || '',
                job_title: v.job_title || '', department: v.department || '',
              } : null);
              setClientAddFromPhoto({ file, match: r?.match || null, notice: err || (r && !r.found ? (t('clients:cardPhoto.notFound') as string) : null) });
              setClientAddOpen(true);
            }} />
          )}
          {tab === 'clients' && <NoticeMailButton businessId={businessId} place="head" />}
          {tab === 'clients' && canManage ? (
            <HeaderCta data-testid="sale-add-client" $collapseOnPhone
              aria-label={t('clients:addClient') as string} title={t('clients:addClient') as string} onClick={() => { setClientAddPrefill(null); setClientAddFromCard(null); setClientAddFromMail(null); setClientAddFromPhoto(null); setClientAddOpen(true); }}>
              <CtaPlus />
              {/* 폰은 + 아이콘만(phoneIconOnly) — 짧은 이름으로도 360 폭에서 줄이 넘쳤다(#445 · 2026-10-23) */}
              <span data-cta-label>{t('clients:addClient') as string}</span>
            </HeaderCta>
          ) : embedded ? null : (
            <HeaderCta data-testid="sale-add-inquiry" $collapseOnPhone
              aria-label={t('action.addRecord') as string} title={t('action.addRecord') as string} onClick={() => setAddOpen(true)}>
              <CtaPlus />
              <span data-cta-label>{t('action.addRecord') as string}</span>
            </HeaderCta>
          )}
          {/* ★ 2026-09-18 (Irene: *"Q sale에 상 진행 이라고 버튼 넣고 고객응대 내역 추가 뒤에 넣어줘.
              그리고 Q note + 드롭다운 그대로 넣고 누르면 Q note로 열리게 해."*)
              상담을 **지금 진행**하는 문 — 메뉴는 Q note 사이드바의 ＋ 와 **같은 한 벌**이다
              (`components/QNote/newNoteMenu`). 여기서 다시 그리면 항목이 갈라진다.
              고르면 Q note 를 **새 탭**으로 연다 — 보던 상담 목록을 덮지 않는다. */}
          {!embedded && <NewSessionWrap ref={noteAnchor.wrapRef}>
            <ProceedBtn
              type="button"
              data-testid="sale-proceed-consult"
              aria-expanded={noteAnchor.open}
              aria-haspopup="menu"
              onClick={noteAnchor.toggle}
            >
              <span>{t('action.proceedConsult', { defaultValue: '상담 진행' }) as string}</span>
              <Caret aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="6 9 12 15 18 9" />
              </Caret>
            </ProceedBtn>
            {noteAnchor.open && (
              <NewNoteMenu
                pos={noteAnchor.pos}
                panelRef={noteAnchor.panelRef}
                onMouseLeave={noteAnchor.close}
                onPick={(kind) => { noteAnchor.close(); openQNoteWithKind(kind); }}
              />
            )}
          </NewSessionWrap>}
        </Actions>
      )}
    >
      {/* ★ Cue 에게 말하기는 **탭 위**다 (Irene 2026-09-13: "Cue 에게 말하기는 상담/고객 탭 위로 둬.
          어차피 같은 맥락으로 추가되는 거니까 상위가 맞아").
          두 탭 어디서 말하든 같은 곳(상담)에 들어가므로 탭에 종속된 자리가 아니다 —
          탭 아래에 두면 "이 탭에만 해당하는 입력" 으로 읽힌다. */}
      {businessId && !embedded && (
        <SaleCueBar businessId={businessId}
          onCreated={() => {
            // ★ 등록했으면 **그 자리(상담 탭)** 에서 보인다 — 고객 탭으로 튕기지 않는다.
            //   상담 목록은 진행 중인 고객도 포함하므로 재조회하면 방금 넣은 것이 맨 위에 온다.
            // ★ 2026-09-14 (Irene: *"그대로 리스트에 추가하면 되지 우측패널 왜 열려?"*)
            //   여기서 `setPanelClientId` 를 불러 우측 패널을 열고 있었다. 확인은 이미 Cue 바의
            //   **정리 단계**에서 끝났다 — 그 뒤에 패널을 여는 것은 한 번 더 확인을 시키는 셈이다.
            setInboxRefresh((n) => n + 1);
            load({ silent: true, page: 1 });
          }} />
      )}

      {/* ★ 2026-09-14 2차 — 여기 남은 것은 **거르는 것뿐**이다(검색·추가는 헤더로 올라갔다).
          · 축 이름은 셀렉트 **안**(첫 옵션). "전체" 라는 낱말은 쓰지 않지만 되돌릴 길은 그 옵션이다.
          · 같은 축(단계·접근·담당)을 **두 탭에 똑같이** 건다.
          · 대응 필요만 = 알약(지금 이것만 본다) / 종료 가리기 = 체크박스(늘 이렇게 본다). 쓰임이 다르다.
          · 좁아지면 가로로 숨기지 않고 **줄이 바뀐다**. */}
      {/* #449 — 다듬는 중인 메뉴라는 것을 화면이 말한다(베타 여부는 navMenus 한 곳). */}
      {!embedded && <BetaNotice path="/sale" onFeedback={() => openFeedback()} />}
      <FilterBar data-testid="sale-filter-row">
        {/* ★ 2026-09-14 3차 (Irene: *"Q sale 에서 검색창 왜 위에 있어? 필터들 맨 앞에 둬.
            단계 셀렉트 앞에."*) — 오전에 헤더로 올렸던 검색을 **필터줄 맨 앞**으로 되돌렸다.
            검색도 거르는 일이다 — 머리줄에 있으면 필터와 따로 노는 것으로 읽힌다.
            프로젝트 목록(`QProjectPage`)이 이미 [검색][필터…] 순서다. 같은 자리에 둔다.
            독자 styled 를 만들지 않는다 — 공용 `SearchBox`(36px, 필터줄 높이 계약과 같다). */}
        <FilterSearchSlot data-testid="sale-search">
          <SearchBox value={q} onChange={setQ} width="100%"
            placeholder={t('list.searchPlaceholder') as string}
            ariaLabel={t('list.searchPlaceholder') as string} />
        </FilterSearchSlot>
        {/* 문의 후보에는 단계·접근·담당이 아직 없다 — 검색만 남긴다 */}
        {tab !== 'candidates' && <><FilterMoreToggle testId="sale-filter-toggle" open={filtersOpen}
          onToggle={() => setFiltersOpen((v) => { const n = !v; try { localStorage.setItem('planq.sale.filtersOpen', n ? '1' : '0'); } catch { /* private mode */ } return n; })}
          activeCount={(stage ? 1 : 0) + (access ? 1 : 0) + (assignee ? 1 : 0) + (tab === 'clients' && statusAxis ? 1 : 0) + (tab === 'inbox' && replyOnly ? 1 : 0) + (tab === 'inbox' && !hideClosed ? 1 : 0)}
          label={t('list.filters', { defaultValue: '필터' }) as string} />
        {tab === 'clients' && <NoticeMailButton businessId={businessId} place="list" />}
        {/* 폰에서는 접힌다(#447) — 데스크탑·태블릿은 이 상자가 레이아웃에 끼어들지 않는다 */}
        <FilterCollapsible $open={filtersOpen}>
        <FilterSlot width={130} testId="sale-stage-filter">
          <PlanQSelect size="sm" isSearchable={false} options={stageOptions}
            aria-label={t('stage.label') as string}
            value={stageOptions.find((o) => o.value === stage) || stageOptions[0]}
            onChange={(opt: unknown) => setStage(String((opt as { value?: string } | null)?.value ?? ''))} />
        </FilterSlot>
        <FilterSlot width={120} testId="sale-access-filter">
          <PlanQSelect size="sm" isSearchable={false} options={accessOptions}
            aria-label={t('access.label') as string}
            value={accessOptions.find((o) => o.value === access) || accessOptions[0]}
            onChange={(opt: unknown) => setAccess(String((opt as { value?: string } | null)?.value ?? ''))} />
        </FilterSlot>
        <FilterSlot width={130} testId="sale-assignee-filter">
          <PlanQSelect size="sm" isSearchable={false} options={assigneeOptions}
            aria-label={t('list.assignee') as string}
            value={assigneeOptions.find((o) => o.value === assignee) || assigneeOptions[0]}
            onChange={(opt: unknown) => setAssignee(String((opt as { value?: string } | null)?.value ?? ''))} />
        </FilterSlot>
        {tab === 'clients' && (
          <FilterSlot width={110} testId="sale-status-filter">
            <PlanQSelect size="sm" isSearchable={false} options={statusOptions}
              aria-label={t('clientStatus.label', { defaultValue: '보관' }) as string}
              value={statusOptions.find((o) => o.value === statusAxis) || statusOptions[0]}
              onChange={(opt: unknown) => setStatusAxis(String((opt as { value?: string } | null)?.value ?? ''))} />
          </FilterSlot>
        )}
        {tab === 'inbox' && (
          <>
            {/* 참/거짓 하나짜리는 셀렉트로 만들지 않는다 — 켜고 끄는 것이 곧 뜻이다 */}
            <ToggleFilter type="button" data-testid="sale-inbox-needs-reply" $accent
              $on={replyOnly} onClick={() => setReplyOnly((v) => !v)}>
              {t('inbox.needsReplyOnly') as string}
              {inboxCounts ? <b>{inboxCounts.needs_reply}</b> : null}
            </ToggleFilter>
            {/* ★ 종료 가리기는 **체크박스**로 되돌렸다 (Irene 2026-09-14: *"기존대로 체크박스."*)
                기본 켜짐인 상시 설정이라 알약으로 강조할 것이 아니다. */}
            <CheckFilter data-testid="sale-inbox-hide-closed">
              <input type="checkbox" checked={hideClosed}
                onChange={(e) => setHideClosed(e.target.checked)} />
              {t('inbox.hideClosed') as string}
            </CheckFilter>
          </>
        )}
        </FilterCollapsible></>}
      </FilterBar>

      {tab === 'inbox' ? (
        businessId ? (
          <>
          {/* 공개 페이지·창구 문의 폼의 «신규 문의» — 상담 탭 맨 위(docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §5.4) */}
          <InquirySection businessId={businessId} onRegistered={() => { setInboxRefresh((n) => n + 1); load({ silent: true, page: 1 }); }} />
          <SaleInboxList businessId={businessId} q={q} refreshKey={inboxRefresh}
            stage={stage} access={access} assignee={assignee}
            replyOnly={replyOnly} hideClosed={hideClosed}
            onCounts={setInboxCounts}
            onRegistered={() => { setInboxRefresh((n) => n + 1); load({ silent: true, page: 1 }); }}
            candidateCount={candCounts?.recent ?? 0} onOpenCandidates={() => setTab('candidates')} />
          </>
        ) : null
      ) : tab === 'candidates' ? (
        businessId ? (
          <InquiryCandidateList businessId={businessId} q={q} onCounts={setCandCounts}
            onRegistered={() => load({ silent: true, page: 1 })} onOpenInbox={() => setTab('inbox')} />
        ) : null
      ) : (
      <>
      {/* ★ 2026-09-14 2차 (Irene: *"세일에서 고객탭은 필터랑 버튼 디자인들 위치 맞추라고 한거야."*)
          상담 탭의 칩 줄과 **같은 껍데기**를 쓴다(`components/Common/filterChip`).
          전에는 두 탭이 알약을 각자 선언해 줄 시작 y 가 10px, 켜진 테두리색이 달랐다. */}
      {summary && (
        <ChipRow data-testid="sale-clients-chip-row">
            {/* ★ 2026-09-12 Irene: "Q sales 가면 전체가 없어" — 설계 §5.2 는 "전체 칩 항상" 이었는데 구현에서 빠졌다.
                칩으로 필터를 건 뒤 전체로 돌아갈 길이 같은 칩 재클릭뿐이라, 무엇을 보고 있는지도 알 수 없었다. */}
            <FilterChip type="button" data-testid="sale-stage-chip-all"
              $on={stage === ''}
              onClick={() => setStage('')}>
              {t('list.filterAll') as string} <b>{total}</b>
            </FilterChip>
            <ChipDivider aria-hidden />
            {IN_PROGRESS_STAGES.map((s) => (
              <FilterChip key={s} type="button" data-testid={`sale-stage-chip-${s}`}
                $on={stage === s}
                title={t(`stage.${s}_hint`) as string}
                onClick={() => setStage((prev) => (prev === s ? '' : s))}>
                {t(`stage.${s}`) as string} <b>{summary.stage_counts[s] ?? 0}</b>
              </FilterChip>
            ))}
            <ChipDivider aria-hidden />
            <FilterChip type="button" $on={stage === 'won'} title={t('stage.won_hint') as string}
              onClick={() => setStage((prev) => (prev === 'won' ? '' : 'won'))}>
              {t('stage.won') as string} <b>{summary.this_month.won}</b>
            </FilterChip>
            <FilterChip type="button" $on={stage === 'lost'} title={t('stage.lost_hint') as string}
              onClick={() => setStage((prev) => (prev === 'lost' ? '' : 'lost'))}>
              {t('stage.lost') as string} <b>{summary.this_month.lost}</b>
            </FilterChip>
            <ChipDivider aria-hidden />
            <FilterChip type="button" $on={stage === 'none'} title={t('stage.none_hint') as string}
              onClick={() => setStage((prev) => (prev === 'none' ? '' : 'none'))}>
              {t('stage.none') as string} <b>{summary.stage_counts.none ?? 0}</b>
            </FilterChip>

          {/* ★ 2026-09-14 (Irene: *"정식 4/100 · 문의 4/300 이거 누르면 왜 구독플랜으로 가? 이게 무슨 상황이야?"*)
              이건 **현황 표시**다. 그런데 통째로 버튼이라 눌리면 결제 화면으로 튀었다 —
              숫자를 확인하려고 누른 사람에게는 아무 설명 없이 장소가 바뀌는 일이다.
              이제 ①평소엔 누를 수 없는 표시이고 ②무슨 숫자인지 말해 주며
              ③**한도에 가까울 때만**(80%) 늘리는 길을 따로 내놓는다. */}
          <ChipRight>
          <QuotaBox data-testid="sale-quota" title={t('quota.tip', {
            defaultValue: '정식 = 계정을 만들어 드린 고객 · 문의 = 아직 초대하지 않은 상담 상대. 숫자는 현재 / 플랜 한도입니다.',
          }) as string}>
            <span>{quotaLabel}</span>
            {/* App Store 3.1.1 — 앱 안에서는 «한도 늘리기»(플랜 변경 유도)를 두지 않는다 */}
            {quotaTight && canPurchaseInApp() && (
              <QuotaCta type="button" data-testid="sale-quota-raise"
                onClick={() => navigate('/business/settings/plan')}>
                {t('quota.raise', { defaultValue: '한도 늘리기' }) as string}
              </QuotaCta>
            )}
          </QuotaBox>
          </ChipRight>
        </ChipRow>
      )}

      {loading ? (
        <Center>{t('timeline.loading', { defaultValue: '불러오는 중…' }) as string}</Center>
      ) : error ? (
        <Center>{t('error.loadFailed') as string}</Center>
      ) : items.length === 0 ? (
        <EmptyBox>
          <EmptyTitle>{t('empty.title') as string}</EmptyTitle>
          <EmptyDesc>{t('empty.body') as string}</EmptyDesc>
          <StageGuide>
            {SALE_STAGES.filter((s) => s !== 'none').map((s) => (
              <GuideRow key={s}><GuideName>{t(`stage.${s}`) as string}</GuideName><GuideHint>{t(`stage.${s}_hint`) as string}</GuideHint></GuideRow>
            ))}
          </StageGuide>
        </EmptyBox>
      ) : (
        <>
          {/* 좁은 폭(태블릿·폰)에서는 표를 눌러 담지 않고 옆으로 민다 — 눌러 담으면 담당자 이름이 37px 로 3줄이 되고
              «예상» 열이 화면 밖으로 잘렸다(2026-12-08 screenbreak «글자 세로 쌓임» 834px 실측) */}
          <TableScroll data-testid="sale-clients-table-scroll">
          <Table>
            <thead>
              <tr>
                <Th style={{ width: 44 }} />
                <Th>{t('list.columns.client') as string}</Th>
                <Th>{t('list.columns.email', { defaultValue: '이메일' }) as string}</Th>
                <Th style={{ width: 96 }}>{t('list.columns.access') as string}</Th>
                <Th style={{ width: 104 }}>{t('list.columns.stage') as string}</Th>
                <Th style={{ width: 110 }}>{t('list.columns.assignee') as string}</Th>
                <Th style={{ width: 130 }}>{t('list.columns.lastTouch') as string}</Th>
                <Th style={{ width: 80, textAlign: 'center' }}>{t('list.columns.projects', { defaultValue: '프로젝트' }) as string}</Th>
                <Th style={{ width: 130, textAlign: 'right' }}>{t('list.columns.expected') as string}</Th>
              </tr>
            </thead>
            <tbody>
              {items.map((c) => {
                const name = c.display_name || c.company_name || c.email || '—';
                return (
                  <Tr key={c.id} data-testid={`sale-row-${c.id}`}
                    onClick={() => setPanelClientId((prev) => (prev === c.id ? null : c.id))}>
                    <Td><LetterAvatar name={name} size={32} variant="neutral" /></Td>
                    <Td>
                      <NameCell>
                        {/* ★ 이름은 공통 컴포넌트로 — 어디서 이름이 나오든 같은 방식으로 열린다.
                            행 전체도 패널을 열지만, 이름을 직접 눌러도 **같은 패널**이라 동작이 갈라지지 않는다. */}
                        <ClientLink clientId={c.id} name={name}
                          onOpen={(id) => setPanelClientId((prev) => (prev === id ? null : id))} />
                        {c.kind && c.kind !== 'customer' && <PartnerKindBadge kind={c.kind} />}
                        {c.company_name && c.display_name && <CompanySub title={c.company_name}>{c.company_name}</CompanySub>}
                      </NameCell>
                    </Td>
                    <Td><EmailLine title={c.email || undefined}>{c.email || '—'}</EmailLine></Td>
                    <Td><AccessBadge $kind={c.access_kind} title={t(`access.${c.access_kind}_hint`) as string}>{t(`access.${c.access_kind}`) as string}</AccessBadge></Td>
                    <Td><StageBadge $stage={c.sales_stage} title={t(`stage.${c.sales_stage}_hint`) as string}>{t(`stage.${c.sales_stage}`) as string}</StageBadge></Td>
                    <Td><OneLine>{c.assigned_member?.name ? <PersonName userId={c.assigned_member.id} name={c.assigned_member.name} testId="sale-assignee-name" /> : '—'}</OneLine></Td>
                    <Td>
                      {c.last_touch_at
                        ? <Dim title={formatDateTime(c.last_touch_at)}>{formatTimeAgo(c.last_touch_at)}</Dim>
                        : <Dim>{t('list.noTouch') as string}</Dim>}
                    </Td>
                    <Td style={{ textAlign: 'center' }}><Dim>{c.project_count ? c.project_count : '—'}</Dim></Td>
                    <Td style={{ textAlign: 'right' }}>
                      {c.expected_amount != null
                        ? <Dim>{Number(c.expected_amount).toLocaleString()} {c.expected_currency || 'KRW'}</Dim>
                        : <Dim>—</Dim>}
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
          </TableScroll>
          <FootRow>
            <Dim>{t('list.count', { count: total }) as string}</Dim>
            {/* 보이는 목록(검색·필터 적용본)을 그대로 내보낸다 — 옛 설정 > 고객 의 [엑셀] 을 옮겼다(#225) */}
            <ActionButton tone="secondary" size="sm" data-testid="sale-clients-export-csv"
              onClick={() => downloadRowsAsCsv(`clients_${new Date().toISOString().slice(0, 10)}.csv`, items, [
                { key: 'display_name', header: t('clients:csv.name', { defaultValue: '이름' }) as string },
                { key: 'company_name', header: t('clients:csv.company', { defaultValue: '회사' }) as string },
                { key: 'email', header: t('clients:col.email', { defaultValue: '이메일' }) as string },
                { key: 'phone', header: t('clients:col.phone', { defaultValue: '전화' }) as string },
                { key: 'kind', header: t('clients:csv.kind', { defaultValue: '구분' }) as string },
                { key: 'status', header: t('clients:csv.status', { defaultValue: '상태' }) as string },
                { key: 'sales_stage', header: t('stage.label') as string },
                { key: 'project_count', header: t('clients:csv.projects', { defaultValue: '프로젝트' }) as string },
                { key: 'invited_at', header: t('clients:csv.invitedAt', { defaultValue: '초대일' }) as string,
                  format: (r) => (r.invited_at ? String(r.invited_at).slice(0, 10) : '') },
              ])}>
              {t('clients:csv.button', { defaultValue: '엑셀' }) as string}
            </ActionButton>
            {hasMore && (
              <ActionButton tone="secondary" size="sm" onClick={() => load({ page: page + 1 })}>
                {t('timeline.more') as string}
              </ActionButton>
            )}
          </FootRow>
        </>
      )}
      </>
      )}

      <AddInquiryModal
        open={addOpen}
        businessId={businessId}
        onClose={() => setAddOpen(false)}
        onDone={(clientId) => {
          // ★ 여태 패널만 열고 **목록을 다시 읽지 않았다**(Irene: "우측 패널만 생기고 실제로 리스트에
          //   추가 안 되고 있어"). 상담 목록·고객 목록 둘 다 갱신하고, 탭은 그대로 둔다.
          setAddOpen(false);
          setInboxRefresh((n) => n + 1);
          load({ silent: true, page: 1 });
          setPanelClientId(clientId);
        }}
      />
      {businessId && (
        <ClientAddDrawer open={clientAddOpen} onClose={() => setClientAddOpen(false)} businessId={businessId}
          prefill={clientAddPrefill} fromCard={clientAddFromCard} fromPhoto={clientAddFromPhoto} fromMail={clientAddFromMail}
          onDone={(id) => { load({ silent: true, page: 1 }); if (id) setPanelClientId(id); }}
          onOpenExisting={(id) => setPanelClientId(id)} />
      )}
      <ClientPanel
        businessId={businessId as number}
        clientId={panelClientId}
        previewName={(() => { const r = panelClientId ? items.find((c) => c.id === panelClientId) : null; return r ? (r.display_name || r.company_name || r.email || '') : ''; })()}
        onClose={() => setPanelClientId(null)}
        onChanged={() => load({ silent: true })}
      />
      {pageLinkDialog}
    </Shell>
  );
}

// 설정 화면 안에 얹힐 때의 껍데기 — 머리줄(PageShell)은 바깥 화면의 것이다. 액션만 목록 위 오른쪽에.
function EmbeddedShell({ actions, children }: { title?: string; count?: number; actions?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <EmbedWrap data-testid="sale-embedded">
      {actions && <EmbedHead>{actions}</EmbedHead>}
      {children}
    </EmbedWrap>
  );
}

// ─── styled ──────────────────────────────────────────────────────
/* 폰에서는 액션 줄이 가로로 스크롤된다(PageShell). 그대로 두면 **주 액션이 화면 밖 오른쪽**에 있어
   스크롤해야 닿는다(실측 390px: 앞의 컨트롤이 자리를 다 먹고 "+ 고객응대 내역 추가" 가 뷰포트 밖).
   → 폰에서는 주 액션을 맨 앞으로 돌린다. 탭은 오른쪽으로 흘러도 스크롤로 닿는다. */
const EmbedWrap = styled.div`display:flex;flex-direction:column;gap:12px;min-width:0;`;
const EmbedHead = styled.div`display:flex;justify-content:flex-end;`;
// «우리 페이지» — 보조 버튼(흰 배경). 높이는 머리줄 알약·CTA 와 같은 32. 폰에서는 아이콘만.
const PageLinkBtn = styled.button`
  display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 10px;flex-shrink:0;
  border:1px solid #CBD5E1;border-radius:8px;background:#fff;color:#334155;cursor:pointer;
  font-size:0.8125rem;font-weight:600;white-space:nowrap;
  &:hover{border-color:#14B8A6;color:#0D9488;}
  &:focus-visible{outline:2px solid #14B8A6;outline-offset:2px;}
  @media (max-width:640px){ width:32px;padding:0;justify-content:center; span{display:none;} }
`;
const Actions = styled.div`
  display: flex; align-items: center; gap: 8px;
  @media (max-width: 640px) { gap: 6px; > *:last-child { order: -1; } }
`;
// 현황 표시 — 누르는 것이 아니다. 늘리는 길은 안쪽의 작은 버튼이 따로 갖는다.
const QuotaBox = styled.div`
  display: inline-flex; align-items: center; gap: 8px;
  height: 36px; padding: 0 12px; border-radius: 999px;
  font-size: 0.75rem; font-weight: 600; color: #475569;
  background: #F8FAFC; border: 1px solid #E2E8F0;
`;
const QuotaCta = styled.button`
  border: none; background: none; padding: 0; cursor: pointer;
  font-size: 0.75rem; font-weight: 700; color: #F43F5E;
  text-decoration: underline; text-underline-offset: 2px;
  &:hover { color: #E11D48; }
`;
const TableScroll = styled.div`
  overflow-x: auto; border-radius: 12px;
`;
const Table = styled.table`
  width: 100%; min-width: 900px; border-collapse: separate; border-spacing: 0;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 12px; overflow: hidden;
`;
const Th = styled.th`
  text-align: left; font-size: 0.75rem; font-weight: 600; color: #64748B;
  padding: 10px 12px; background: #F8FAFC; border-bottom: 1px solid #E2E8F0; white-space: nowrap;
`;
const Tr = styled.tr`
  cursor: pointer;
  &:hover { background: #F8FAFC; }
  td { border-bottom: 1px solid #F1F5F9; }
  &:last-child td { border-bottom: none; }
`;
const Td = styled.td`padding: 10px 12px; font-size: 0.8125rem; color: #0F172A; vertical-align: middle;`;
const NameCell = styled.div`display: flex; flex-direction: column; align-items: flex-start; gap: 2px; min-width: 0; max-width: 260px;
  strong { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`;
const CompanySub = styled.span`max-width: 100%; font-size: 0.75rem; color: #94A3B8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
const Dim = styled.span`font-size: 0.75rem; color: #64748B;`;
const OneLine = styled(Dim)`display: block; max-width: 160px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
const EmailLine = styled(OneLine)`max-width: 240px;`;
/* 배지는 컨트롤이 아니다 — 높이를 고정하지 않고 padding 으로 키운다(글자 배율을 따라가야 한다) */
const AccessBadge = styled.span<{ $kind: AccessKind }>`
  display: inline-flex; align-items: center; padding: 3px 8px; border-radius: 999px; line-height: 1.3;
  font-size: 0.6875rem; font-weight: 700; white-space: nowrap;
  background: ${(p) => ACCESS_STYLE[p.$kind].bg}; color: ${(p) => ACCESS_STYLE[p.$kind].fg};
`;
const STAGE_STYLE: Record<SaleStage, { bg: string; fg: string }> = {
  none: { bg: '#F8FAFC', fg: '#94A3B8' },
  inquiry: { bg: '#F1F5F9', fg: '#475569' },
  consulting: { bg: '#ECFEFF', fg: '#0E7490' },
  proposal: { bg: '#F0FDFA', fg: '#0F766E' },
  negotiation: { bg: '#FEF3C7', fg: '#92400E' },
  won: { bg: '#DCFCE7', fg: '#166534' },
  lost: { bg: '#FEE2E2', fg: '#991B1B' },
};
const StageBadge = styled.span<{ $stage: SaleStage }>`
  display: inline-flex; align-items: center; padding: 3px 8px; border-radius: 6px; line-height: 1.3;
  font-size: 0.6875rem; font-weight: 700; white-space: nowrap;
  background: ${(p) => STAGE_STYLE[p.$stage].bg}; color: ${(p) => STAGE_STYLE[p.$stage].fg};
`;
const FootRow = styled.div`display: flex; align-items: center; justify-content: space-between; padding: 12px 4px;`;
/* 탭이 셋이 되면서 폰에서 머리줄 [+] 가 화면 밖으로 밀렸다 — 폰에서만 탭 안쪽 여백을 줄인다(360 까지 한 줄) */
const SaleTabs = styled(SegmentedToggle)`@media (max-width: 640px) { gap: 2px; & > button { padding-left: 7px; padding-right: 7px; } } @media (max-width: 380px) { & > button { padding-left: 4px; padding-right: 4px; } }`;
const TabCount = styled.b`margin-left: 5px; font-weight: 600; color: #64748B; font-variant-numeric: tabular-nums;`;
const Center = styled.div`display: flex; align-items: center; justify-content: center; padding: 60px 24px; font-size: 0.8125rem; color: #94A3B8;`;
const EmptyBox = styled.div`display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 56px 24px; background: #fff; border: 1px solid #E2E8F0; border-radius: 12px;`;
const EmptyTitle = styled.div`font-size: 0.9375rem; font-weight: 700; color: #334155;`;
const EmptyDesc = styled.div`font-size: 0.8125rem; color: #94A3B8; text-align: center; max-width: 420px; line-height: 1.6;`;
const StageGuide = styled.div`display: flex; flex-direction: column; gap: 4px; margin-top: 12px; width: 100%; max-width: 420px;`;
const GuideRow = styled.div`display: flex; gap: 10px; font-size: 0.75rem;`;
const GuideName = styled.span`width: 60px; flex-shrink: 0; font-weight: 700; color: #475569;`;
const GuideHint = styled.span`color: #94A3B8;`;
const ProceedBtn = styled.button`
  /* ★ 머리줄 컨트롤은 32px (필터줄이 36) — HeaderCta 와 같은 높이여야 줄이 들쭉날쭉하지 않는다.
     memory feedback_uiux_unified_master. */
  height: 32px;
  display: inline-flex; align-items: center; gap: 4px;
  padding: 0 12px;
  @media (max-width: 380px) { padding: 0 8px; }
  background: #FFFFFF;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  color: #0F766E;
  font-size: 0.8125rem; font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  &:hover { background: #F0FDFA; border-color: #99F6E4; }
  &:focus-visible { outline: 2px solid #0D9488; outline-offset: 2px; }
`;
/* 장식 svg 에 height 를 적지 않는다 — viewBox 가 비율을 주고, UI 규격 가드는
   height:<n>px 를 컨트롤 높이로 세기 때문에 규격을 지킨 코드가 래칫을 올린다
   (headerCta.tsx 의 같은 주석 참조). */
const Caret = styled.svg`width: 14px; flex-shrink: 0;`;
