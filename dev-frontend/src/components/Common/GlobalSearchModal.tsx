// 글로벌 통합 검색 모달 — ⌘K / Ctrl+\ 또는 사이드바 검색박스 클릭으로 진입.
// GET /api/search?business_id=X&q=... → 도메인별 결과 (tasks/posts/records/files/...).
// 좌측 카테고리 (필터) + 우측 결과. Notion / Linear / Slack 패턴.
import CueHint from './CueHint';
import React, { useEffect, useState, useRef, useMemo } from 'react';
import { BetaChip } from './BetaChip';   // #449
import { createPortal } from 'react-dom';
import { useChromeNav } from '../../hooks/useChromeNav';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useEscapeStack } from '../../hooks/useEscapeStack';
import { useWorkspaceCue } from '../../hooks/useWorkspaceCue';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { visibleNavMenus, SECTION_LABEL_KEY, type NavMenuEntry } from '../../config/navMenus';
import Spinner from './Spinner';
import { QHELPER_CLOSE_EVENT } from '../../utils/landingMenu';
import { askCue } from '../../utils/cueAsk';
import { useCueChat, cueActionDeepLink } from '../../hooks/useCueChat';
import CueTurnList from './CueTurnList';
import { useChromeLocation } from '../../hooks/useChromeNav';
import { tabStore } from '../../stores/tabStore';
import { listRecent } from '../../stores/recentVisits';
import { cleanFavPath } from '../../config/navFavorites';
import { iconForPath } from '../Layout/navMenuIcon';
import HighlightText from './HighlightText';
import MatchReason from './MatchReason';
import type { SearchMatchInfo } from '../../utils/searchMatch';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { postSubline } from '../../utils/postSubline';
import { displayName } from '../../utils/displayName';
import IncludeMailToggle from './IncludeMailToggle';
import LockedResultRow from '../AccessRequest/LockedResultRow';
import type { LockedItem } from '../../services/accessRequests';

interface Props {
  /**
   * 지금 어느 범위인가 — 'admin' 이면 **관리자 메뉴만** 내고 워크스페이스 데이터 검색을 하지 않는다.
   * ★ 이 인자가 없던 동안, 관리자 화면의 탭 `+` 목록에 Q Talk·확인 필요 같은 워크스페이스 메뉴가
   *   섞여 나왔고 누르는 순간 탭 범위가 워크스페이스로 넘어가 **남의 워크스페이스 탭 목록**이
   *   되살아났다(Irene 2026-09-10). 검색도 직전 워크스페이스 id 로 나가고 있었다.
   */
  scope?: 'admin' | 'workspace';
  open: boolean;
  onClose: () => void;
  businessId: number;
  // ⑥ 멀티탭 — 결과를 새 탭으로 열기 등 커스텀 네비. 미지정 시 현재 탭 이동(기본).
  onNavigate?: (to: string) => void;
}

// #359 — 'records' 제거. 폐지된 옛 메뉴다 — Q docs 의 표로 흡수됐다(App.tsx 이름 대응 주석).
//   백엔드도 이제 빈 배열만 낸다 — 같은 항목이 '문서' 와 '레코드' 로 두 번 뜨던 중복을 없앤다.
// 2026-10-04 M3-b — 메일·일정·상담·프로젝트 메모·회의록 다섯 그룹 추가. 서버 services/searchScope 한 벌을
//   AI 앱의 search_all 과 같이 쓴다(«AI 는 찾는데 화면은 못 찾는다» 를 만들지 않는다).
type Category = 'tasks' | 'posts' | 'files' | 'conversations' | 'knowledge' | 'clients' | 'projects'
  | 'mail' | 'events' | 'interactions' | 'project_notes' | 'meeting_notes';

interface Hit {
  id: number;
  title: string;       // 표시 라벨
  sub?: string;        // 서브 라벨 (카테고리 등)
  to: string;          // 라우트
  type: Category;
  // 2026-09-11 — 서버가 준 "왜 걸렸나". 행에 안 보이는 필드에서 맞았을 때만 사유 줄을 그린다.
  match?: SearchMatchInfo | null;
}

type WithMatch = { match?: SearchMatchInfo | null };
type PersonLite = { id: number; name: string; name_localized?: Record<string, string> | null };
interface SearchResult {
  tasks?: Array<{ id: number; title: string; status?: string; project_id?: number | null; due_date?: string | null; assignee?: PersonLite | null; creator?: PersonLite | null; project?: { id: number; name: string } | null } & WithMatch>;
  posts?: Array<{ id: number; title: string; category?: string | null; project_id?: number | null; created_at?: string | null; author?: { id: number; name: string; name_localized?: Record<string, string> | null } | null; project?: { id: number; name: string } | null } & WithMatch>;
  files?: Array<{ id: number; file_name: string; file_size?: number; mime_type?: string | null; created_at?: string | null; uploader?: PersonLite | null; project?: { id: number; name: string } | null; source?: 'mail'; mail_thread_id?: number | null } & WithMatch>;
  /** 이 사람이 메일 첨부를 검색할 수 있는가(Q mail 을 볼 수 있음) — 아니면 «메일 첨부도 검색» 칸을 그리지 않는다. */
  mail_files_allowed?: boolean;
  /** 못 보는 제한 자료(L2)의 잠금 줄 — 워크스페이스 설정이 켜졌을 때만 온다(services/lockedDiscovery). */
  locked_files?: LockedItem[];
  locked_posts?: LockedItem[];
  conversations?: Array<{ id: number; title?: string; display_name?: string; project_id?: number | null } & WithMatch>;
  knowledge?: Array<{ id: number; title: string; category?: string | null; scope?: string } & WithMatch>;
  // ★ clients 에는 `email` 컬럼이 없다 — 서버는 invite_email / billing_contact_email 을 준다.
  //   옛 코드가 x.email 을 읽어 보조줄이 늘 비어 있었다(이메일로 찾아도 어느 주소인지 안 보였다).
  clients?: Array<{ id: number; display_name?: string; company_name?: string; invite_email?: string | null; billing_contact_email?: string | null; status?: string | null; sales_stage?: string | null } & WithMatch>;
  projects?: Array<{ id: number; name: string; status?: string } & WithMatch>;
  mail?: Array<{ id: number; subject?: string | null; last_message_at?: string | null } & WithMatch>;
  events?: Array<{ id: number; title: string; start_at?: string | null } & WithMatch>;
  interactions?: Array<{ id: number; client_id: number; client_name?: string | null; title?: string | null; kind?: string } & WithMatch>;
  project_notes?: Array<{ id: number; project_id: number; project_name?: string | null } & WithMatch>;
  meeting_notes?: Array<{ id: number; title?: string | null } & WithMatch>;
}

// 행에 이미 보이는 필드 — 여기서 맞았으면 하이라이트로 충분(사유 줄 없음).
//   clients 의 email 은 보조줄에 **맞은 주소**를 그리므로 보이는 필드로 친다.
const SHOWN_FIELDS: Record<Category, string[]> = {
  tasks: ['title'], posts: ['title', 'category'], files: ['file_name'],
  conversations: ['title'], knowledge: ['title'], clients: ['name', 'email'], projects: ['name'],
  mail: ['subject'], events: ['title'], interactions: ['title'], project_notes: [], meeting_notes: ['title'],
};

// 카테고리 라벨 i18n fallback (ko) — 표시는 t('search.cat.<key>') 로
const CAT_LABEL_KO: Partial<Record<Category, string>> = {
  tasks: '업무', posts: '문서', files: '파일',
  conversations: '대화', knowledge: '지식', clients: '고객', projects: '프로젝트',
  // 새 다섯 그룹은 폴백 없이 locales(search.cat.*)만 — 코드에 문자열을 더하지 않는다
};

const CAT_BADGE_COLOR: Record<Category, string> = {
  tasks: '#0EA5E9', posts: '#F43F5E',
  files: '#64748B', conversations: '#14B8A6', knowledge: '#0D9488', clients: '#F59E0B', projects: '#10B981',
  mail: '#6366F1', events: '#8B5CF6', interactions: '#D97706', project_notes: '#059669', meeting_notes: '#0891B2',
};

// #210 — 메뉴 매칭 정규화: 대소문자·공백·중점 무시("q mail" → "qmail", "Q Bill" → "qbill")
// 최근 연 것·즐겨찾기 줄의 화면 아이콘 — 종류 배지 자리(같은 폭)
const PageIcon = styled.span`
  flex-shrink: 0; width: 22px; aspect-ratio: 1; display: inline-flex; align-items: center; justify-content: center;
  color: #0F766E; background: #F0FDFA; border-radius: 6px;
`;

const normalize = (s: string) => s.toLowerCase().replace(/[\s·.]/g, '');

const GlobalSearchModal: React.FC<Props> = ({ open, onClose, businessId, onNavigate, scope }) => {
  const { t, i18n } = useTranslation('common');
  const { formatDate } = useTimeFormat();
  const { t: tNav } = useTranslation('layout');   // #210 — 메뉴 라벨은 사이드바와 같은 layout ns 키
  const { user } = useAuth();
  const canCue = useWorkspaceCue();   // 고객에게는 없다(D124)
  const navigate = useChromeNav();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<SearchResult>({});
  const [loading, setLoading] = useState(false);
  // «메일 첨부도 검색» — 기본 꺼짐(2026-11-25 Fable 설계 A). 메일로 들어온 첨부는 기본 검색에서 뺀다.
  const [includeMail, setIncludeMail] = useState(false);
  // #305 — "검색이랑 상단 탭 열 때 최신글이나 문서 등 이런거 보여주는 거 기본 아니야? 검색 전에."
  //   빈 검색창은 아무것도 못 하는 화면이었다. 열자마자 최근에 손댄 것을 보여준다.
  const [recent, setRecent] = useState<SearchResult>({});

  // #233 — **검색창 안에서** Cue 답변을 텍스트로 본다. 여태는 Cue 창을 열어주고 끝이라
  //   "결과 내용이 텍스트로 나오게" 라는 요구의 절반만 채워져 있었다.
  //   ★ 새 대화 로직을 만들지 않는다 — #227 에서 뽑은 코어(useCueChat + CueTurnList)를 그대로 쓴다.
  const { t: tErr } = useTranslation('errors');
  const chromeLoc = useChromeLocation();
  const cue = useCueChat({
    isGuest: !user,
    mode: 'workspace',
    location: { pathname: chromeLoc.pathname, search: chromeLoc.search },
    tErr: tErr as unknown as (k: string, d?: string) => string,
    translateError: (code: string) => (
      code === 'rate_limit_minute' ? (t('qhelper.rateLimitMinute', '잠깐만요 — 너무 빠르게 묻고 있어요. 1분 후 다시 시도해주세요.') as string)
        : code === 'rate_limit_day' ? (t('qhelper.rateLimitDay', '오늘 안내 횟수를 초과했습니다. 자세한 내용은 문의 남기기 탭으로 알려주세요.') as string)
          : null
    ),
    // 대화 기록 — 물을 때마다 드로어 «지난 대화» 에 새 대화로 남는다(검색창 화면 자체는 그대로 · CUE_HISTORY_SYNC_DESIGN §2-3)
    history: user && scope !== 'admin' ? { kind: 'workspace' } : undefined,
    businessId: user?.business_id ? Number(user.business_id) : null,
  });
  const { setInput: setCueInput, submit: cueSubmit, newThread: cueNewThread } = cue;
  // 검색어를 바꾸면 Cue 입력도 따라간다 — 사용자가 친 문장이 곧 질문이다.
  useEffect(() => { setCueInput(query); }, [query, setCueInput]);
  // 모달을 닫으면 대화를 비운다. 다음에 열었을 때 옛 답이 남아 있으면
  //   "왜 내가 안 물은 답이 있지" 가 된다 — 검색창은 매번 새로 시작하는 자리다.
  //   (대화 기록: 닫으면 새 대화로 — 다음 질문이 지난 검색의 대화에 이어 붙지 않게. 지난 것은 드로어 «지난 대화» 에)
  useEffect(() => { if (!open) cueNewThread(); }, [open, cueNewThread]);

  useBodyScrollLock(open);
  useEscapeStack(open, onClose);
  // 여기서 물은 Cue 가 폰에서 다른 화면을 열면 검색창이 덮지 않게 닫는다(utils/cueOpenTarget)
  useEffect(() => {
    if (!open) return;
    window.addEventListener(QHELPER_CLOSE_EVENT, onClose);
    return () => window.removeEventListener(QHELPER_CLOSE_EVENT, onClose);
  }, [open, onClose]);

  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 50); }, [open]);
  useEffect(() => { if (!open) { setQuery(''); setResult({}); } }, [open]);
  useEffect(() => {
    if (!open || !businessId) return;
    let alive = true;
    (async () => {
      const r = await apiFetch(`/api/search/recent?business_id=${businessId}&limit=5`);
      // apiFetch 는 throw 하지 않는다 — res.ok 를 본다. 실패하면 조용히 빈 상태(옛 안내 문구)로 둔다.
      if (!r.ok) return;
      const j = await r.json().catch(() => null);
      if (alive && j?.success) setRecent(j.data || {});
    })();
    return () => { alive = false; };
  }, [open, businessId]);

  // debounce 검색
  // #301 — "글자 하나 하나 넣을 때 바로 바로 검색 결과가 자동으로 되어야" .
  //   ① debounce 250 → 120ms ② **이전 결과를 지우지 않는다**(지우면 글자마다 화면이 비워졌다 채워져
  //   깜빡인다) ③ 늦게 도착한 옛 응답이 새 결과를 덮어쓰지 않게 세대 번호로 차단.
  const reqSeq = useRef(0);
  useEffect(() => {
    // 관리자 범위에서는 워크스페이스 데이터를 검색하지 않는다 — 그 화면에서 열 수 있는 것이
    //   아니고, business_id 는 직전 워크스페이스 것이라 남의 데이터를 보여주게 된다.
    if (scope === 'admin') { setResult({}); setLoading(false); return; }
    if (!query.trim()) { setResult({}); setLoading(false); return; }
    setLoading(true);
    const seq = ++reqSeq.current;
    const timer = setTimeout(async () => {
      const r = await apiFetch(`/api/search?business_id=${businessId}&q=${encodeURIComponent(query)}&limit=8${includeMail ? '&include_mail=1' : ''}`);
      if (seq !== reqSeq.current) return;        // 더 새로운 요청이 이미 나갔다 — 이 응답은 버린다
      if (!r.ok) { setLoading(false); return; }  // apiFetch 는 throw 하지 않는다
      const j = await r.json().catch(() => null);
      if (seq !== reqSeq.current) return;
      if (j?.success) setResult(j.data || {});
      setLoading(false);
    }, 120);
    return () => clearTimeout(timer);
  }, [query, businessId, scope, includeMail]);

  // ★ 검색 결과와 '최근 항목' 은 **같은 변환기**를 쓴다. 두 벌로 만들면 한쪽만 링크가 바뀌어
  //   "검색으로 열면 되는데 최근에서 열면 안 되는" 상태가 된다.
  const toHits = React.useCallback((r: SearchResult): Hit[] => {
    const h: Hit[] = [];
    // #206 — status 를 raw 로 내보내면 `on_hold` 같은 snake_case 가 사용자에게 그대로 노출된다.
    // 둘째 줄 — 업무 «상태 · 담당 · 작성 · 마감 · 프로젝트», 문서 «#분류 · 작성자 · 날짜 · 프로젝트»,
    //   파일 «올린 사람 · 날짜 · 프로젝트» (2026-10-07 Irene: "담당자, 작성자 표시 … 기본 인지가능하게")
    const nm = (p?: PersonLite | null) => (p ? displayName(p, i18n.language) : '');
    const join = (parts: Array<string | null | undefined | false>) => parts.filter(Boolean).join(' · ') || undefined;
    (r.tasks || []).forEach(x => h.push({ id: x.id, title: x.title, sub: join([
      x.status ? t(`qtask:status.${x.status}.observer`, { defaultValue: x.status }) as string : '',
      x.assignee ? t('search.sub.assignee', { name: nm(x.assignee), defaultValue: '담당 {{name}}' }) as string : '',
      x.creator && x.creator.id !== x.assignee?.id ? t('search.sub.creator', { name: nm(x.creator), defaultValue: '작성 {{name}}' }) as string : '',
      x.due_date ? t('search.sub.due', { date: formatDate(x.due_date), defaultValue: '마감 {{date}}' }) as string : '',
      x.project?.name,
    ]), to: `/tasks?task=${x.id}`, type: 'tasks', match: x.match }));
    (r.posts || []).forEach(x => h.push({ id: x.id, title: x.title, sub: join([x.category ? `#${x.category}` : '', postSubline(x, formatDate, i18n.language)]), to: `/docs?post=${x.id}`, type: 'posts', match: x.match }));
    // 메일에서 온 첨부는 «메일에서 온 첨부» 를 앞에 적고 원 메일로 연다(파일 상세가 아니라 메일 맥락).
    (r.files || []).forEach(x => {
      const fromMail = x.source === 'mail';
      h.push({ id: x.id, title: x.file_name, sub: join([fromMail ? t('search.fromMail', '메일에서 온 첨부') as string : '', nm(x.uploader), x.created_at ? formatDate(x.created_at) : '', x.project?.name]) || x.mime_type || undefined, to: fromMail && x.mail_thread_id ? `/mail?thread=${x.mail_thread_id}` : `/files?file=${x.id}`, type: 'files', match: x.match });
    });
    (r.conversations || []).forEach(x => h.push({ id: x.id, title: x.display_name || x.title || `#${x.id}`, to: `/talk?conv=${x.id}`, type: 'conversations', match: x.match }));
    (r.knowledge || []).forEach(x => h.push({ id: x.id, title: x.title, sub: x.category || undefined, to: `/info?doc=${x.id}`, type: 'knowledge', match: x.match }));
    (r.clients || []).forEach(x => {
      // 보조줄 = **맞은 이메일**(검색어가 이메일에서 맞았을 때) · 아니면 초대 주소 · 청구 담당 주소
      const matchedEmail = x.match?.field === 'email' ? x.match.snippet : null;
      const email = matchedEmail || x.invite_email || x.billing_contact_email || undefined;
      // 영업 축이 있으면 단계·문의 여부를 보조줄 앞에 붙인다 — 목적지도 Q sale 상세다(같은 고객의 영업 뷰).
      const stage = x.sales_stage && x.sales_stage !== 'none'
        ? t(`qsale:stage.${x.sales_stage}`, { defaultValue: x.sales_stage }) as string
        : (x.status === 'prospect' ? t('clients:status.prospect', { defaultValue: '문의' }) as string
          : x.status === 'managed' ? t('clients:status.managed', { defaultValue: '추가한 고객' }) as string : null);
      const sub = [stage, email].filter(Boolean).join(' · ') || undefined;
      h.push({ id: x.id, title: x.display_name || x.company_name || `#${x.id}`, sub, to: `/sale/${x.id}`, type: 'clients', match: x.match });
    });
    (r.projects || []).forEach(x => h.push({ id: x.id, title: x.name, sub: x.status, to: `/projects/p/${x.id}`, type: 'projects', match: x.match }));
    // 새 다섯 그룹 — 목적지는 각 화면의 딥링크(알림 링크와 같은 모양)
    (r.mail || []).forEach(x => h.push({ id: x.id, title: x.subject || `#${x.id}`, to: `/mail?thread=${x.id}`, type: 'mail', match: x.match }));
    (r.events || []).forEach(x => h.push({ id: x.id, title: x.title, to: `/calendar?event=${x.id}`, type: 'events', match: x.match }));
    (r.interactions || []).forEach(x => h.push({ id: x.id, title: x.title || x.client_name || `#${x.id}`, sub: x.title ? (x.client_name || undefined) : undefined, to: `/sale/${x.client_id}`, type: 'interactions', match: x.match }));
    (r.project_notes || []).forEach(x => h.push({ id: x.id, title: x.project_name || `#${x.project_id}`, to: `/projects/p/${x.project_id}?tab=notes`, type: 'project_notes', match: x.match }));
    (r.meeting_notes || []).forEach(x => h.push({ id: x.id, title: x.title || `#${x.id}`, to: `/notes/${x.id}`, type: 'meeting_notes', match: x.match }));
    return h;
  }, [t, formatDate, i18n.language]);   // #206 — 상태 라벨 i18n → 언어 전환 시 재계산 · 문서 둘째 줄(날짜 형식·언어)

  const allHits: Hit[] = useMemo(() => toHits(result), [result, toHits]);
  const recentHits: Hit[] = useMemo(() => toHits(recent), [recent, toHits]);   // #206 — 상태 라벨 i18n 사용 → 언어 전환 시 재계산

  // #210 — 메뉴(페이지) 이동 결과. 검색어가 없으면 전체 메뉴 목록(= '+' 로 새 탭 열 때 메뉴 고르기),
  //         있으면 메뉴 이름·별칭·경로 매칭. 사이드바와 같은 역할 조건(config/navMenus)을 쓴다.
  const menus = useMemo(
    () => visibleNavMenus({ businessRole: user?.business_role, isPlatformAdmin: user?.platform_role === 'platform_admin', scope, menuLevels: user?.menu_levels, modules: user?.modules, canManagePayroll: user?.can_manage_payroll }),
    [user?.business_role, user?.platform_role, scope, user?.menu_levels, user?.modules, user?.can_manage_payroll],
  );
  const menuLabel = React.useCallback((m: NavMenuEntry) => tNav(m.labelKey) as string, [tNav]);
  // 검색 동의어는 언어별 콘텐츠 — locales layout `nav.searchAliases.<key>` (쉼표 구분, 없으면 빈 값)
  const menuAliases = React.useCallback(
    (m: NavMenuEntry) => String(tNav(`nav.searchAliases.${m.key}`, { defaultValue: '' })).split(',').filter(Boolean),
    [tNav],
  );
  const menuHits = useMemo(() => {
    const nq = normalize(query.trim());
    if (!nq) return menus;
    return menus.filter((m) => {
      const hay = [menuLabel(m), m.key, m.to, ...menuAliases(m)].map(normalize);
      return hay.some((h) => h.includes(nq));
    }).slice(0, 8);
  }, [menus, query, menuLabel, menuAliases]);

  const goto = (to: string) => { onClose(); (onNavigate || navigate)(to); };

  // 빈 검색창 맨 위 — «최근 연 것»(이 기기, 사이드바 빠른 이동과 같은 기록) → 즐겨찾기 → «최근 바뀐 것» → 메뉴
  //   (2026-12-19 · docs/SIDEBAR_QUICKNAV_DESIGN.md §5-3). 관리자 범위에는 없다.
  const wsScope = scope !== 'admin' && !!businessId;
  const visits = useMemo(() => (open && wsScope ? listRecent(user?.id, businessId).slice(0, 5) : []),
    [open, wsScope, user?.id, businessId]);
  const favRows = useMemo(() => {
    if (!wsScope) return [] as Array<{ id: string; to: string; label: string }>;
    const out: Array<{ id: string; to: string; label: string }> = [];
    for (const it of user?.nav_favorites?.items || []) {
      if (it.type === 'menu') {
        const m = menus.find((x) => x.key === it.key);
        if (m) out.push({ id: it.id, to: m.to, label: it.label || menuLabel(m) });
      } else {
        const to = cleanFavPath(it.path);
        if (to) out.push({ id: it.id, to, label: it.label || to });
      }
    }
    return out;
  }, [wsScope, user?.nav_favorites, menus, menuLabel]);

  if (!open) return null;

  // ★ document.body 로 포탈 — 부모의 stacking context 안에 갇히지 않게.
  //   여기를 그냥 제자리에 렌더하면 **부모가 z-index 를 가진 순간 이 모달의 z-index 1100 은
  //   그 부모 안에서만 유효**해진다. 실제로 탭바(TabStrip: position:fixed·z-index 95)가 이 모달을
  //   자식으로 렌더하고 있어서, 탭 + 버튼으로 연 검색창이 앱 사이드바(z 100)·패널 접기 화살표(z 900)
  //   **아래로** 깔렸다(Irene 신고: "화살표 버튼이 검색창 위로 나와"). 사이드바 검색(⌘K)은 같은
  //   컴포넌트인데도 부모가 stacking context 가 아니라 멀쩡했다 — 그래서 한쪽만 이상해 보였다.
  //   집을 옮기지 않고 z-index 만 올리면 다음 부모에서 같은 일이 반복된다.
  // 볼 권한이 없는 제한 자료 — 이름·올린 사람만, 누를 곳은 [열람 요청] 뿐(2026-11-25 · docs/FILE_SEARCH_DISCOVERY_DESIGN.md §2)
  const lockedItems: LockedItem[] = query.trim() ? [...(result.locked_files || []), ...(result.locked_posts || [])] : [];
  const lockedBlock = lockedItems.length > 0 && businessId ? (
    <div data-testid="gsearch-locked">
      <GroupTitle>{t('accessRequest.lockedGroup', '볼 권한이 없는 자료') as string}</GroupTitle>
      {lockedItems.map((it) => <LockedResultRow key={`${it.kind}-${it.id}`} businessId={businessId} item={it} query={query} />)}
    </div>
  ) : null;

  const menuBlock = (
    <>
          {menuHits.length > 0 && (
            <>
              <GroupTitle>{t('search.menus', { defaultValue: '메뉴' }) as string}</GroupTitle>
              {menuHits.map(m => (
                <Hit key={`menu-${m.key}`} type="button" data-testid={`gsearch-menu-${m.key}`} onClick={() => goto(m.to)}>
                  <TypeBadge $color="#0F766E">{tNav(SECTION_LABEL_KEY[m.section]) as string}</TypeBadge>
                  <HitMain>
                    <HitTitle><HighlightText text={menuLabel(m)} query={query} />{m.maturity === 'beta' && <BetaChip path={m.to} />}</HitTitle>
                    <HitSub>{m.to}</HitSub>
                  </HitMain>
                </Hit>
              ))}
            </>
          )}
    </>
  );
  const pageIcon = (to: string) => { const Ic = iconForPath(to); return <Ic size={14} />; };

  const node = (
    <Backdrop onClick={onClose}>
      <Dialog onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={t('search.title', '통합 검색') as string}>
        <SearchHeader>
          <SearchIconSvg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8"/>
            <line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </SearchIconSvg>
          <SearchInput
            ref={inputRef} type="text" value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={t('search.placeholder', '메뉴·업무·문서·파일·고객 모두 검색') as string}
          />
          {loading && <Spinner size={14} color="muted" />}
          <Kbd onClick={onClose}>Esc</Kbd>
        </SearchHeader>
        {query.trim() && result.mail_files_allowed && (
          <SearchOptions>
            <IncludeMailToggle checked={includeMail} onChange={setIncludeMail} testId="gsearch-include-mail" />
          </SearchOptions>
        )}

        <Results>
          {/* Cue 진입 (Fable ③) — Irene: "cue 채팅창이 Q help 말고도 어디에 쉽게 들어가야 하지 않아? 검색창처럼."
              ★ 새 단축키·새 표면을 만들지 않는다. CueHelpDrawer 는 이미 전역이고(⌘?/Ctrl+/ · RightDock FAB),
                부족한 것은 **존재가 아니라 발견성**이다. 검색창에 질문형 문장을 친 사용자를 Cue 로
                넘기는 다리 하나면 된다. `cue:ask` 이벤트가 이미 있어 신규 배선이 없다. */}
          {/* ★ 답변이 오는 중에는 이 항목을 내리지 않는다 — 그때 누르면 submitting 가드에 막혀
              **아무 일도 안 일어난다**(Fable 실측: POST +0). 자기치유되는 좁은 창이지만
              "오류 없이 산출물만 0" 계열이라 애초에 누를 수 없게 한다. */}
          {/* 관리자 범위에는 워크스페이스 Cue 가 없다(10-22 결정 · 12-17) */}
          {scope !== 'admin' && canCue && query.trim() && cue.turns.length === 0 && !cue.submitting && (
            <Hit type="button" data-testid="search-ask-cue"
              // ★ 질문을 **인자로** 넘긴다. setInput 후 곧바로 submit() 하면 빈 클로저를 읽어
              //   조용히 아무 일도 안 일어난다(Fable 적발 — 두 번 눌러야 발화했다).
              onClick={() => cueSubmit(query.trim())}>
              <TypeBadge $color="#F43F5E">{t('search.cueBadge') as string}</TypeBadge>
              <HitMain>
                <HitTitle>{t('search.askCue', { q: query.trim() }) as string}</HitTitle>
                <HitSub><CueHint action="help" lead={t('search.askCueHint', '여기서 바로 답을 보여드려요') as string} testId="search-cue-cost" /></HitSub>
              </HitMain>
            </Hit>
          )}

          {/* #233 — 답변을 **이 자리에** 텍스트로. 확인 카드(업무·일정 추가)도 그대로 뜬다. */}
          {cue.turns.length > 0 && (
            <CueAnswerBox data-testid="search-cue-answer">
              <CueTurnList
                turns={cue.turns}
                mode="workspace"
                businessId={user?.business_id ?? null}
                tasks={cue.tasks} onAsk={(q) => { void cue.submit(q); }} onFeedback={cue.sendAnswerFeedback}
                onCorrect={cue.sendCorrection}
                onActionExecuted={cue.onActionExecuted}
                onActionDismiss={cue.onActionDismiss}
                // 만든 것은 **새 탭**으로 — 검색창은 하던 일 위에 얹히는 자리다.
                onOpenResult={(r) => { onClose(); tabStore.openInNewTab(cueActionDeepLink(r)); }}
              />
              <CueFootRow>
                <CueFootBtn type="button" data-testid="search-cue-continue"
                  onClick={() => { const q = cue.turns[cue.turns.length - 1]?.q || query.trim(); onClose(); askCue(q, 'cue'); }}>
                  {t('search.cueContinue', 'Cue 창에서 이어서 묻기') as string} ↗
                </CueFootBtn>
                <CueFootBtn type="button" onClick={() => cue.setTurns([])}>
                  {t('search.cueClear', '지우고 검색으로') as string}
                </CueFootBtn>
              </CueFootRow>
            </CueAnswerBox>
          )}
          {/* #210 — 메뉴 이동. 검색어가 있으면 결과 위 · 없으면 최근·즐겨찾기 아래(전체 메뉴 목록) */}
          {query.trim() && menuBlock}
          {!query.trim() ? (
            /* #305 — 검색 전에도 할 일이 있어야 한다. 방금 있던 곳 → 즐겨찾기 → 최근에 바뀐 것 → 메뉴 */
            <>
              {visits.length > 0 && (
                <div data-testid="gsearch-visits">
                  <GroupTitle>{tNav('nav.recent.title', '최근 연 것') as string}</GroupTitle>
                  {visits.map((v) => (
                    <Hit key={`visit-${v.path}`} type="button" onClick={() => goto(v.path)}>
                      <PageIcon aria-hidden="true">{pageIcon(v.path)}</PageIcon>
                      <HitMain><HitTitle>{v.label || v.path}</HitTitle></HitMain>
                    </Hit>
                  ))}
                </div>
              )}
              {favRows.length > 0 && (
                <div data-testid="gsearch-favs">
                  <GroupTitle>{tNav('nav.fav.title', '즐겨찾기') as string}</GroupTitle>
                  {favRows.map((f) => (
                    <Hit key={`fav-${f.id}`} type="button" onClick={() => goto(f.to)}>
                      <PageIcon aria-hidden="true">{pageIcon(f.to)}</PageIcon>
                      <HitMain><HitTitle>{f.label}</HitTitle></HitMain>
                    </Hit>
                  ))}
                </div>
              )}
              {recentHits.length > 0 && (
                <>
                  <GroupTitle>{t('search.recentChanged', { defaultValue: '최근 바뀐 것' }) as string}</GroupTitle>
                  {recentHits.map(h => (
                    <Hit key={`recent-${h.type}-${h.id}`} type="button" onClick={() => goto(h.to)}>
                      <TypeBadge $color={CAT_BADGE_COLOR[h.type]}>{t(`search.cat.${h.type}`, { defaultValue: CAT_LABEL_KO[h.type] ?? h.type })}</TypeBadge>
                      <HitMain>
                        <HitTitle>{h.title}</HitTitle>
                        {h.sub && <HitSub>{h.sub}</HitSub>}
                      </HitMain>
                    </Hit>
                  ))}
                </>
              )}
              {menuBlock}
              {(visits.length + favRows.length + recentHits.length + menuHits.length) > 0
                ? <FootHint>{t('search.hint')}</FootHint>
                : <Hint>{t('search.hint')}</Hint>}
            </>
          ) : allHits.length === 0 ? (
            lockedItems.length > 0 ? lockedBlock : (loading || menuHits.length === 0) && (
              <Hint>{loading ? t('search.searching', '검색 중...') : t('search.noResults', '결과 없음')}</Hint>
            )
          ) : (
            <>
              <GroupTitle>{t('search.results', { defaultValue: '검색 결과' }) as string}</GroupTitle>
              {allHits.map(h => {
                // "왜 이 결과인가" — 서버 match 계약: snippet 이 있으면 행에 안 보이는 곳에서 맞은 것.
                //   snippet 이 없으면 보이는 필드(하이라이트로 충분)거나, 값을 내보낼 수 없는 곳(비밀 표 셀)이다 —
                //   후자는 필드 이름만 알린다. 고객 이메일은 보조줄에 맞은 주소를 그리므로 사유 줄을 생략한다.
                const m = h.match;
                const field = m ? String(m.field) : '';
                const showReason = !!m && (m.snippet
                  ? !(h.type === 'clients' && field === 'email')
                  : !SHOWN_FIELDS[h.type].includes(field));
                return (
                  <Hit key={`${h.type}-${h.id}`} type="button" onClick={() => goto(h.to)} data-testid="gsearch-hit">
                    <TypeBadge $color={CAT_BADGE_COLOR[h.type]}>{t(`search.cat.${h.type}`, { defaultValue: CAT_LABEL_KO[h.type] ?? h.type })}</TypeBadge>
                    <HitMain>
                      <HitTitle><HighlightText text={h.title} query={query} /></HitTitle>
                      {h.sub && <HitSub><HighlightText text={h.sub} query={query} /></HitSub>}
                      {showReason && m && <MatchReason field={field} snippet={m.snippet} query={query} />}
                    </HitMain>
                  </Hit>
                );
              })}
              {lockedBlock}
            </>
          )}
        </Results>
      </Dialog>
    </Backdrop>
  );

  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
};

export default GlobalSearchModal;

// ─── styled ───
const Backdrop = styled.div`
  position: fixed; inset: var(--pq-popup-top, 0px) 0 0; background: rgba(15,23,42,0.5);
  display: flex; align-items: flex-start; justify-content: center;
  padding-top: 80px; z-index: 1100;
  /* 폰·태블릿: 열린 메뉴(10060)·메뉴 막(10055) **아래**, 다른 위로 뜨는 창(≤10000) 위 (2026-12-14 · CUE_HISTORY_SYNC_DESIGN §5).
     옛 10070(2026-10-19 «메뉴를 닫지 않고 그 위에»)은 폐기 — 검색창은 머리줄 아래부터라 햄버거가 눌리는데, 누르면 메뉴가
     검색창 뒤로 열려 아무 일 없어 보였다(Irene «팝업 위치 잘못된 거지?»). 검색을 열 때는 MainLayout openSearch 가 메뉴를 닫는다. */
  @media (max-width: 1024px) { z-index: 10050; }
  @media (max-width: 640px) { padding-top: 0; align-items: stretch; }
`;
const Dialog = styled.div`
  width: 100%; max-width: 720px;
  max-height: calc(100vh - 120px);
  display: flex; flex-direction: column;
  background: #FFFFFF; border-radius: 14px;
  box-shadow: 0 24px 48px rgba(15,23,42,0.25);
  overflow: hidden;
  @media (max-width: 640px) {
    max-width: none; max-height: none; border-radius: 0;
    height: calc(100vh - var(--pq-popup-top, 0px)); height: calc(100dvh - var(--pq-popup-top, 0px));
  }
`;
const SearchHeader = styled.div`
  display: flex; align-items: center; gap: 10px;
  padding: 14px 18px;
  border-bottom: 1px solid #F1F5F9;
  flex-shrink: 0;
`;
const SearchIconSvg = styled.svg`width: 16px; height: 16px; color: #94A3B8; flex-shrink: 0;`;
const SearchOptions = styled.div`
  display: flex; justify-content: flex-end; padding: 2px 12px; border-bottom: 1px solid #F1F5F9;
`;
const SearchInput = styled.input`
  flex: 1; height: 28px;
  border: none; outline: none;
  font-size: 0.9375rem; color: #0F172A; background: transparent;
  &::placeholder { color: #94A3B8; }
`;
const Kbd = styled.button`
  font-size: 0.6875rem; font-weight: 600; font-family: inherit;
  padding: 2px 8px;
  background: #F1F5F9; border: 1px solid #E2E8F0; border-radius: 6px;
  color: #64748B; cursor: pointer;
  &:hover { background: #E2E8F0; }
`;
// #233 — 검색창 안의 Cue 답변 영역. 결과 목록과 섞이지 않게 옅은 바탕으로 구분한다.
const CueAnswerBox = styled.div`
  border: 1px solid #fecdd3;
  background: #fff1f2;
  border-radius: 10px;
  padding: 10px 12px;
  margin-bottom: 6px;
`;
const CueFootRow = styled.div`
  display: flex; gap: 10px; flex-wrap: wrap;
  margin-top: 8px; padding-top: 8px;
  border-top: 1px solid #fecdd3;
`;
const CueFootBtn = styled.button`
  background: none; border: none; padding: 0; cursor: pointer;
  font-size: 0.75rem; font-weight: 600; color: #E11D48;
  &:hover { text-decoration: underline; }
  &:focus-visible { outline: 2px solid rgba(244,63,94,0.4); outline-offset: 2px; }
`;

const Results = styled.div`
  flex: 1; min-height: 0;
  display: flex; flex-direction: column; gap: 2px;
  padding: 8px;
  overflow-y: auto;
`;
const Hint = styled.div`
  padding: 40px 20px; text-align: center;
  font-size: 0.8125rem; color: #94A3B8;
`;
// #210 — 메뉴 목록이 이미 보일 때의 하단 안내 (큰 여백 없이 한 줄)
const FootHint = styled.div`
  padding: 10px 12px 4px; text-align: center;
  font-size: 0.75rem; color: #CBD5E1;
`;
// #210 — 결과 그룹 헤더 (메뉴 / 검색 결과)
const GroupTitle = styled.div`
  padding: 8px 12px 4px;
  font-size: 0.6875rem; font-weight: 700; letter-spacing: 0.4px;
  color: #94A3B8; text-transform: uppercase;
`;
const Hit = styled.button`
  display: flex; align-items: center; gap: 10px;
  padding: 10px 12px;
  background: transparent; border: none; border-radius: 8px;
  text-align: left; cursor: pointer;
  &:hover { background: #F0FDFA; }
  &:focus-visible { outline: 2px solid rgba(20,184,166,0.4); outline-offset: 2px; }
`;
const TypeBadge = styled.span<{ $color: string }>`
  flex-shrink: 0;
  padding: 2px 8px;
  background: ${p => p.$color}1A;
  color: ${p => p.$color};
  border-radius: 4px;
  font-size: 0.625rem; font-weight: 700; text-transform: uppercase;
  letter-spacing: 0.3px;
`;
const HitMain = styled.div`flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px;`;
const HitTitle = styled.div`
  font-size: 0.8125rem; color: #0F172A; font-weight: 500;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
`;
const HitSub = styled.div`
  font-size: 0.6875rem; color: #94A3B8;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
`;
