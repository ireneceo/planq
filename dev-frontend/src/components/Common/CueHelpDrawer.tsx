// Q helperer — PlanQ 사용법 안내 + 운영팀 피드백 (우측 floating drawer).
// Cue (워크스페이스 AI 팀원) 와는 별개 페르소나 — PlanQ 제품/플랫폼 안내 전담.
// 진입:
//   1) ⌘? (mac) / Ctrl+/ (win) 단축키 — 어디서든 토글
//   2) HelpDot 의 "Q helper 에 묻기" → window.dispatchEvent('cue:ask', { detail: { prefill } })
//   3) 우측 하단 floating 버튼 (피드백 탭으로 진입)
// 탭:
//   - guide: PlanQ 사용법·기능 안내 (LLM 답변, 마지막 5턴)
//   - feedback: 운영팀에 버그·개선·기능요청 제출 (POST /api/feedback)
import { useEscapeStack } from '../../hooks/useEscapeStack';
import { useWorkspaceCue } from '../../hooks/useWorkspaceCue';
import React, { useEffect, useRef, useState, useCallback } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { uiPublicPath } from '../../utils/uiPublicPath';
import { FEEDBACK_OPEN_EVENT, describeContext, type FeedbackOpenDetail, type FeedbackContext } from '../../utils/feedbackOpen';
import { useChromeLocation, useChromeNav } from '../../hooks/useChromeNav';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import CueComposer from './CueComposer';
import CueStarters from './CueStarters';
import AttachmentField from './AttachmentField';
import HighlightText from './HighlightText';
import { formatDate } from '../../utils/dateFormat';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useBackToClose } from '../../hooks/useBackToClose';
import { mapApiError } from '../../utils/apiError';
import { fetchWikiContext, fetchWikiCategories, fetchWikiArticles, wikiLang, type WikiArticleSummary, type WikiCategory } from '../../services/wiki';
import CueTurnList from './CueTurnList';
import { CueHistoryBar, CueRecentList, CuePastList, OlderBtn, useDrawerHistoryStart } from './CueHistoryList';
import { useCueChat, cueActionDeepLink } from '../../hooks/useCueChat';
import { startQhelperHeartbeat, CUE_ASK_EVENT, type CueAskMsg, type CueAbout } from '../../utils/cueAsk';
import { useCueAbout, CueAboutLine } from './CueAbout';
import { POPOUT_CHANNEL, requestMainNavigate } from './PopoutBridge';
import { isAdminContext } from '../../stores/tabStore';
import { canPurchaseInApp } from '../../utils/purchase';
import { withHelpReturn } from '../../utils/helpReturn';
import { QHELPER_CLOSE_EVENT, closeLandingMenu } from '../../utils/landingMenu';

// 사이클 P7d — 채팅 모드 분리: qhelper(PlanQ 매뉴얼) / workspace(Cue, 워크스페이스 데이터)
// 'feedback' / 'inquiry' 는 별도 view (채팅 아닌 폼)
//   비로그인: qhelper(게스트 prompt) + inquiry(랜딩 문의 와 동일 백엔드)
//   로그인:  qhelper + workspace + feedback
type Mode = 'qhelper' | 'workspace' | 'feedback' | 'inquiry' | 'myhistory';

// 내가 남긴 문의·피드백 (GET /api/feedback/mine) — 운영 #21
interface MyFeedbackItem {
  id: number;
  category: string;
  kind?: 'feedback' | 'inquiry';
  priority: string;
  title: string;
  body: string;
  status: string;
  admin_response: string | null;
  responses?: { id: number | null; body: string; created_at: string | null }[]; // 보낸 답 전부(옛 서버면 없음)
  responded_at: string | null;
  created_at: string;
}
type FeedbackCategory = 'bug' | 'improve' | 'feature' | 'other';

// Turn 타입은 hooks/useCueChat.ts 의 CueTurn 단일 원천을 쓴다(#227).

// N+93 — standalone: /help-popout 분리 창에서 풀윈도우로 마운트 (FAB/백드롭 없음, 항상 open, 닫기=window.close).
// #81 — 실행 완료 요약 (확인 카드가 접힌 뒤)
// #237 — "완료로 추가" 가 완료까지 못 간 경우의 안내 (성공 요약 아래 한 줄)

/**
 * publicSurface — 랜딩/마케팅/Q위키 등 공개 표면에서 마운트됐는가 (utils/publicSurface).
 *   렌더는 게스트 프레젠테이션(Q위키+문의 2탭)으로 고정하되, API 호출은 isGuest 기준을 그대로 둔다.
 *   (로그인 회원이 랜딩에 있어도 인증 호출·문의 prefill 은 본인 권한으로)
 * routerNavigate — 공개 표면 전용 react-router navigate 주입.
 *   여기서 RR 훅을 직접 호출하면 안 된다: 이 컴포넌트는 ChromeOverlays(router-less zone)에서도
 *   마운트되므로 훅 직접 호출 시 크래시한다. 공개 표면에선 TabMirror 가 없어 useChromeNav 가
 *   silent no-op 이 되므로(위키 링크가 죽은 버튼), App.tsx 가 RR navigate 를 내려준다.
 */
const CueHelpDrawer: React.FC<{
  standalone?: boolean;
  publicSurface?: boolean;
  routerNavigate?: (path: string) => void;
  /** 팝아웃 창의 핀(항상 위) 토글 — 헤더 우측 액션에 그대로 놓는다. 인앱 드로어는 undefined. */
  pinSlot?: React.ReactNode;
  /** 노트 새 창 — 이 창의 진짜 주소. 자체 버튼은 안 띄우고, 결과 [열기]는 본 창에 부탁한다 */
  windowPath?: string;
}> = ({ standalone = false, publicSurface = false, routerNavigate, pinSlot, windowPath }) => {
  const { t } = useTranslation('common');
  const { t: tErr } = useTranslation('errors');
  const { t: tw, i18n: wikiI18n } = useTranslation('wiki');
  // 도움말 목록은 언어별 콘텐츠 — 랜딩 KO/EN 을 바꾸면 다시 읽는다
  const wLang = wikiLang(wikiI18n.language);
  const chromeLocation = useChromeLocation();
  const navigate = useChromeNav();
  const { user, isLoading } = useAuth();
  const isGuest = !user;
  // 공개 표면에선 sessionStorage 복원 탭의 stale path 가 올 수 있어 실제 브라우저 경로를 쓴다.
  const location: { pathname: string; search: string } = publicSurface
    ? {
        pathname: typeof window !== 'undefined' ? window.location.pathname : '/',
        search: typeof window !== 'undefined' ? window.location.search : '',
      }
    : windowPath ? { pathname: windowPath, search: '' } : chromeLocation;
  const { about, setAbout, askLocation } = useCueAbout(location);   // 노트 등에서 넘겨받은 «보고 있는 것»
  // 렌더(탭 구성·버튼) 기준. API 분기는 isGuest 를 그대로 쓴다 — 회원은 공개 표면에서도 본인 권한.
  const guestView = isGuest || publicSurface;
  const tz = (user as { workspace_timezone?: string } | null)?.workspace_timezone || 'Asia/Seoul';
  // N+93 — 비즈니스 멤버는 RightDock 통합 런처가 Q helper 진입을 제공 → 자체 floating FAB 숨김.
  // 게스트/Client 는 런처가 없으므로 기존 floating FAB 유지.
  const dockManaged = useWorkspaceCue();
  // 고객에게는 워크스페이스 Cue 가 없다(D124) — 사용법·문의 두 탭, 이름은 «도움말». 피드백·내 문의는 그대로라 guestView 로 묶지 않는다.
  const canCue = !guestView && dockManaged;
  const helpOnly = !guestView && !isLoading && !canCue;
  const [open, setOpen] = useState(standalone); // standalone(/help-popout)은 항상 열림으로 시작
  useEscapeStack(open, () => setOpen(false));
  const openRef = useRef(open);
  openRef.current = open;
  // 관리자 범위(/admin)에는 워크스페이스 Cue 를 열지 않는다 — 10-22 결정(«관리자 범위에는 워크스페이스 도구가 없다»)과
  // 같은 술어. 효과 안에서 최신 경로를 읽으려고 ref 로 둔다(12-17 «플랫폼관리자에서 Cue 열었는데 지메이트 Cue 가 나와»).
  const adminScopeRef = useRef(false);
  adminScopeRef.current = !standalone && isAdminContext(location.pathname);
  const [rawMode, setMode] = useState<Mode>('workspace'); // N+93 — 첫 탭(워크스페이스 안내)이 디폴트 (Irene)
  // 여는 길이 여럿(단축키·머리줄·도구·되돌아가기·워크스페이스 전환)이라 길마다 막지 않고 읽는 자리 한 곳에서 돌린다
  const mode: Mode = helpOnly && rawMode === 'workspace' ? 'qhelper' : rawMode;
  // #293 — 피드백에서 "안내로 돌아가기" 는 **왔던 탭**으로 돌아가야 한다.
  //   여태 무조건 qhelper(Q위키) 로 보내서, Cue 에서 들어간 사용자는 "Q위키로 갔는데
  //   화면엔 아까 Cue 에게 물어본 대화가 남아있는" 상태를 봤다(대화는 정상, 탭이 틀렸던 것).
  const [preFeedbackMode, setPreFeedbackMode] = useState<Mode>('workspace');
  // #227 — 대화 동작은 훅(단일 원천)으로. 채팅·메일 우측 패널이 같은 것을 쓴다.
  // ★ 2026-12-14 대화 기록(docs/CUE_HISTORY_SYNC_DESIGN.md §2-2) — 훅을 **두 벌**: Cue 탭(사용자 × 워크스페이스) · 도움말 탭(사용자 전체).
  //   탭을 오가도 각자 자기 대화를 든다(옛 setTurns([]) 3곳 삭제 — 탭만 바꿔도 대화가 사라졌다). 문의·피드백 탭은 도움말 쪽 훅의 submitting 을 쓴다.
  const curBizId = user?.business_id ? Number(user.business_id) : null;
  const chatOpts = {
    isGuest,
    location,
    tErr: tErr as unknown as (k: string, d?: string) => string,
    translateError: (code: string) => (
      code === 'rate_limit_minute' ? (t('qhelper.rateLimitMinute', '잠깐만요 — 너무 빠르게 묻고 있어요. 1분 후 다시 시도해주세요.') as string)
        : code === 'rate_limit_day' ? (t('qhelper.rateLimitDay', '오늘 안내 횟수를 초과했습니다. 자세한 내용은 문의 남기기 탭으로 알려주세요.') as string)
          : null
    ),
    // #296 — 전송 후 auto-grow 로 늘어난 높이를 1줄로 되돌린다(안 하면 빈 입력창이 두껍게 남는다).
    onAfterSend: () => { if (inputRef.current) inputRef.current.style.height = ''; },
    businessId: curBizId,
  };
  const cueChat = useCueChat({ ...chatOpts, location: askLocation, mode: 'workspace', history: canCue ? { kind: 'workspace' } : undefined });
  const helpChat = useCueChat({ ...chatOpts, mode: 'qhelper', history: guestView ? undefined : { kind: 'help' } });
  const chat = mode === 'workspace' ? cueChat : helpChat;
  const {
    input, setInput, turns, submitting, setSubmitting,
    submit, sendAnswerFeedback, sendCorrection, onActionExecuted, onActionDismiss,
  } = chat;
  const histKind: 'workspace' | 'help' | null = guestView ? null : mode === 'workspace' ? 'workspace' : mode === 'qhelper' ? 'help' : null;
  // 지난 대화 목록 보기(대화 영역을 목록으로 바꾼다 — 새 창 X)
  const [pastOpen, setPastOpen] = useState(false);
  useEffect(() => { setPastOpen(false); }, [mode]);
  // 위로 «이전 대화 더 보기» 로 붙일 때 스크롤 자리 유지(아래 자동 스크롤과 갈린다)
  const keepScrollRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  // 피드백 모드 폼 상태 (로그인 사용자 전용)
  // 화면이 실어 보낸 사건 맥락 — 사용자가 "어디서 뭐 하다가" 를 다시 쓰지 않게 한다.
  //   제출 payload 의 error_context 로 그대로 나간다(서버가 허용 키만 남긴다).
  const [fbContext, setFbContext] = useState<FeedbackContext | null>(null);
  const [fbCategory, setFbCategory] = useState<FeedbackCategory>('improve');
  const [fbPriority, setFbPriority] = useState<'normal' | 'high'>('normal');
  const [fbBody, setFbBody] = useState('');
  // 내 문의·피드백 내역 (운영 #21)
  const [myItems, setMyItems] = useState<MyFeedbackItem[]>([]);
  const [myLoading, setMyLoading] = useState(false);
  const [fbResultMsg, setFbResultMsg] = useState<string | null>(null);
  // N+63 — 피드백 이미지 첨부 (사용자 호소 #3c). base64 dataUrl 로 backend attachments JSON 에 직접 저장.
  // 1MB cap per file, 최대 3개. backend 의 attachments.slice(0, 5) 도 5건 cap 있음.
  // #232 — 첨부는 공용 AttachmentField(드래그드롭 회색 라운드박스) 로 통일했다.
  //   그 컴포넌트는 File[] 을 다루고 업로드는 호출부 책임이라, base64 변환은 제출 시점에 한다
  //   (피드백 첨부는 워크스페이스 파일이 아니라 feedback_items.attachments JSON 에 직접 저장).
  const [fbFiles, setFbFiles] = useState<File[]>([]);
  // 문의 첨부 — 피드백과 같은 규칙(이미지 · 1MB · 3개) · 같은 저장 형식
  const [inqFiles, setInqFiles] = useState<File[]>([]);
  const [inqAttachError, setInqAttachError] = useState<string | null>(null);
  const businessId = user?.business_id ? Number(user.business_id) : null;
  // 2026-12-07 Cue 질문에 파일 붙이기 — 워크스페이스 모드 · 멤버 이상만(고객은 서버도 무시한다). docs/CUE_FILE_ATTACH_DESIGN.md
  const canAttach = canCue;
  const [fbAttachError, setFbAttachError] = useState<string | null>(null);

  // 문의 모드 폼 상태 (게스트 전용 — 랜딩 /contact 와 동일 백엔드)
  const [inqName, setInqName] = useState('');
  const [inqEmail, setInqEmail] = useState('');
  const [inqMessage, setInqMessage] = useState('');
  const [inqResultMsg, setInqResultMsg] = useState<string | null>(null);

  // Q위키 탭 — 현재 화면 맥락 article + 카테고리 칩
  const [wikiContext, setWikiContext] = useState<WikiArticleSummary[]>([]);
  const [wikiCats, setWikiCats] = useState<WikiCategory[]>([]);
  // 카테고리 18개를 한 번에 칩으로 깔면 첫 안내 문구가 화면 밖으로 밀린다(Irene 2026-10-12).
  //   먼저 묶음(시작하기·기능·요금·설정) 4개만 보이고, 묶음을 누르면 그 안의 카테고리가 펼쳐진다.
  const [wikiGroup, setWikiGroup] = useState<WikiGroupKey | null>(null);
  // #146 — Q helper 도움말 검색 (help_articles FULLTEXT 한글검색 재사용).
  const [wikiSearch, setWikiSearch] = useState('');
  const [wikiSearchResults, setWikiSearchResults] = useState<WikiArticleSummary[]>([]);
  const [wikiSearching, setWikiSearching] = useState(false);

  // Q위키 article / 전체 위키로 이동.
  //   워크스페이스 안(앱 경로의 로그인 사용자) 또는 팝아웃 창 → 새 탭.
  //     작업 중이던 화면이 위키로 전환돼 사라지면 안 된다 (Irene: "전환되어 버리면 안 됨").
  //     Client 역할도 동일 — 워크스페이스에서 위키는 항상 새 탭.
  //   공개 표면(랜딩·위키) → 같은 탭 이동. 단 useChromeNav 는 TabMirror 부재로 no-op 이므로
  //     App.tsx 가 주입한 RR navigate 를 쓴다 (없으면 전체 로드로 폴백).
  const openWikiPath = useCallback((rawPath: string) => {
    const path = uiPublicPath(rawPath);
    const inWorkspaceCtx = !publicSurface && !isGuest;
    if (standalone || inWorkspaceCtx) {
      // 새 탭의 «뒤로» 가 공개 목록(사이트)이 아니라 있던 곳으로 가게 — 출발 화면을 싣는다(utils/helpReturn).
      //   분리 창은 자기 주소(/help-popout)가 아니라 열어 준 메인 창 화면을 싣는다(#162 피드백 page_url 과 같은 보정).
      let from = `${location.pathname}${location.search || ''}`;
      if (standalone) {
        from = '/inbox';
        try {
          if (window.opener && !window.opener.closed) from = `${window.opener.location.pathname}${window.opener.location.search || ''}`;
        } catch { /* 다른 출처 — 받은함으로 */ }
      }
      window.open(withHelpReturn(path, from), '_blank', 'noopener');
      return; // 원래 보던 화면 유지 — 드로어도 닫지 않는다
    }
    if (publicSurface) {
      if (routerNavigate) routerNavigate(path);
      else window.location.assign(path);
    } else {
      navigate(path);
    }
    setOpen(false);
  }, [navigate, routerNavigate, standalone, publicSurface, isGuest, location.pathname, location.search]);

  // 게스트(또는 공개 표면)가 워크스페이스 전용 모드로 떨어지지 않게 보정
  //   ★ 로그인 확인 중(isLoading)은 아직 게스트가 아니다 — 여기서 도움말 탭으로 돌려, 화면이 뜨자마자 [Cue] 를 누르면 도움말이 열렸다(2026-12-23)
  const guestRef = useRef(false);
  guestRef.current = guestView && !(isLoading && !publicSurface);
  useEffect(() => {
    if (isLoading && !publicSurface) return;
    if (guestView && (mode === 'workspace' || mode === 'feedback' || mode === 'myhistory')) {
      setMode('qhelper');
    }
  }, [guestView, mode, isLoading, publicSurface]);

  // N+93 — 통합 런처(RightDock)에서 Q helper 선택 시 오픈 (qhelper 모드로 진입)
  useEffect(() => {
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d?.tool === 'qhelper') {
        // 머리줄 «Cue» 버튼은 다시 누르면 닫는다(toggle) — 열려 있을 때 탭을 Cue 로 되돌리지 않는다
        if (d.toggle && openRef.current) { setOpen(false); return; }
        if (adminScopeRef.current) return;
        setMode(guestRef.current ? 'qhelper' : 'workspace');
        setOpen(true);
      }
    };
    window.addEventListener('planq:open-tool', onOpen as EventListener);
    return () => window.removeEventListener('planq:open-tool', onOpen as EventListener);
  }, []);

  // ★ 어디서든 "문제 신고" — utils/feedbackOpen.openFeedback() 단일 진입점.
  //   오류가 난 자리에서 바로 열리고, 무엇이 어디서 잘못됐는지는 화면이 실어 보낸다.
  //   게스트는 피드백 폼을 쓸 수 없으므로(로그인 필요) 열지 않는다 — 열어 놓고 못 쓰게 하면
  //   막다른 길이 된다.
  useEffect(() => {
    const onFb = (e: Event) => {
      if (guestView) return;
      const d = (e as CustomEvent<FeedbackOpenDetail>).detail || {};
      if (d.kind === 'inquiry') { setMode('inquiry'); setOpen(true); return; }   // 문의는 «문의» 탭으로
      setFbContext(d.context || null);
      if (d.category) setFbCategory(d.category);
      else if (d.context) setFbCategory('bug');   // 맥락이 실려 왔다 = 무언가 잘못됐다
      const head = d.prefill || describeContext(d.context);
      // 사용자가 쓰던 내용을 덮지 않는다 — 비어 있을 때만 채운다
      setFbBody((prev) => (prev.trim() ? prev : (head ? `${head}\n\n` : '')));
      setMode('feedback');
      setOpen(true);
    };
    window.addEventListener(FEEDBACK_OPEN_EVENT, onFb as EventListener);
    return () => window.removeEventListener(FEEDBACK_OPEN_EVENT, onFb as EventListener);
  }, [guestView]);

  // N+93 — standalone(/help-popout): 닫기는 창 닫기
  const closeDrawer = () => { if (standalone) window.close(); else setOpen(false); };
  // Cue 가 만든 결과 [열기]. 분리 창(/help-popout)은 **메인 창에 부탁**하고 자기는 남는다 —
  // 예전엔 자기 창 안에서 이동한 뒤 closeDrawer()=window.close() 라 «눌렀더니 창만 닫힘» 이었다(2026-10-12 Irene 신고).
  // 메인 창이 없어 부탁을 못 보내면 새 탭(openWikiPath 와 같은 방식).
  const openActionResult = (r: Parameters<typeof cueActionDeepLink>[0]) => {
    const path = cueActionDeepLink(r);
    if (standalone || windowPath) {
      if (!requestMainNavigate(path)) window.open(path, '_blank', 'noopener');
      return;
    }
    navigate(path);
    closeDrawer();
  };

  // 로그인 사용자가 inquiry 모드 진입 시 이름·이메일 자동 prefill (한 번만)
  useEffect(() => {
    if (mode === 'inquiry' && !isGuest && user) {
      if (!inqName && user.name) setInqName(user.name);
      if (!inqEmail && user.email) setInqEmail(user.email);
    }
  }, [mode, isGuest, user, inqName, inqEmail]);

  // 내 문의·피드백 내역 — myhistory 모드 진입 시 조회 (운영 #21)
  useEffect(() => {
    if (mode !== 'myhistory' || isGuest) return;
    let cancelled = false;
    setMyLoading(true);
    apiFetch('/api/feedback/mine')
      .then(r => r.json())
      .then(j => { if (!cancelled && j?.success) setMyItems(Array.isArray(j.data) ? j.data : []); })
      .catch(() => { if (!cancelled) setMyItems([]); })
      .finally(() => { if (!cancelled) setMyLoading(false); });
    return () => { cancelled = true; };
  }, [mode, isGuest]);

  // Q위키 탭 — 카테고리(공개) 1회 로드
  const wikiCatsLangRef = useRef<string | null>(null);
  useEffect(() => {
    if (mode !== 'qhelper' || wikiCatsLangRef.current === wLang) return;
    let cancelled = false;
    fetchWikiCategories().then((c) => {
      if (cancelled) return;
      wikiCatsLangRef.current = wLang;
      setWikiCats(Array.isArray(c) ? c : []);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [mode, wLang]);

  // #146 — 도움말 검색: 입력 300ms 디바운스 → fetchWikiArticles({ q }). 빈 검색어면 결과 비움.
  useEffect(() => {
    const q = wikiSearch.trim();
    if (!q) { setWikiSearchResults([]); setWikiSearching(false); return; }
    setWikiSearching(true);
    let cancelled = false;
    const id = window.setTimeout(() => {
      fetchWikiArticles({ q, limit: 12 })
        .then((r) => { if (!cancelled) setWikiSearchResults(Array.isArray(r?.data) ? r.data : []); })
        .catch(() => { if (!cancelled) setWikiSearchResults([]); })
        .finally(() => { if (!cancelled) setWikiSearching(false); });
    }, 300);
    return () => { cancelled = true; window.clearTimeout(id); };
  }, [wikiSearch, wLang]);

  // Q위키 탭 — 현재 화면 맥락 article (로그인 사용자만, path 바뀌면 갱신)
  useEffect(() => {
    if (mode !== 'qhelper' || guestView || !open) { return; }
    let cancelled = false;
    fetchWikiContext(location.pathname)
      .then((arts) => { if (!cancelled) setWikiContext(arts); })
      .catch(() => { if (!cancelled) setWikiContext([]); });
    return () => { cancelled = true; };
  }, [mode, guestView, open, location.pathname, wLang]);

  // 열린 채 관리자 화면으로 옮기면 닫는다 — 그 범위에서 워크스페이스 대화를 보여 주지 않는다
  useEffect(() => {
    if (!standalone && isAdminContext(location.pathname)) setOpen(false);
  }, [standalone, location.pathname]);

  // 랜딩 펼침 메뉴와 동시에 서지 않는다(2026-12-17 · utils/landingMenu) — 나중에 연 것이 이긴다.
  //   공개 표면에서 열리면 메뉴를 닫고, 메뉴가 열리며 보내는 신호에 닫는다. 랜딩 셸이 없으면 두 신호 모두 받는 이가 없다.
  useEffect(() => {
    if (open && publicSurface && !standalone) closeLandingMenu();
  }, [open, publicSurface, standalone]);
  useEffect(() => {
    if (standalone) return;
    const onClose = () => setOpen(false);
    window.addEventListener(QHELPER_CLOSE_EVENT, onClose);
    return () => window.removeEventListener(QHELPER_CLOSE_EVENT, onClose);
  }, [standalone]);

  useBodyScrollLock(open);
  // 뒤로 가기 = Q helper 닫기 (#437 "헬프도"). 분리 창(standalone)은 창 자체라 제외.
  const closeHelper = useCallback(() => setOpen(false), []);
  useBackToClose(open && !standalone, closeHelper);

  // 단축키 ⌘? / Ctrl+/
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const isMac = navigator.platform.toUpperCase().includes('MAC');
      const wantOpen = (isMac && e.metaKey && e.key === '?') || (!isMac && e.ctrlKey && e.key === '/');
      if (wantOpen) {
        e.preventDefault();
        // 관리자 범위에서는 열지 않는다(열려 있으면 닫기만)
        if (adminScopeRef.current && !openRef.current) return;
        setOpen(v => !v);
      }
      // Esc 닫기는 아래 공용 Esc 스택 — 패널 안에서 연 이미지 보기를 Esc 로 닫을 때 패널까지 닫히지 않게(2026-10-02)
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  // cue:ask — detail.tab 으로 진입 탭 결정 ('wiki' → Q위키, 'cue' → Cue)
  const applyAsk = useCallback((prefill: string, tab?: 'wiki' | 'cue', from?: CueAbout) => {
    if (adminScopeRef.current) return;
    if (from) setAbout(from);
    if (tab === 'wiki') setMode('qhelper');
    else if (tab === 'cue' && canCue) setMode('workspace');
    else if (tab === 'cue' && helpOnly) setMode('qhelper');
    setOpen(true);
    // 질문은 그 탭의 대화(훅)에 넣는다 — 탭이 둘로 갈렸다(대화 기록)
    if (prefill) (tab === 'wiki' || helpOnly ? helpChat : tab === 'cue' && canCue ? cueChat : chat).setInput(prefill);
    // 팝아웃 창이면 사용자가 그 창을 보고 있어야 질문이 전달된 것이다.
    if (standalone) { try { window.focus(); } catch { /* 제스처 밖이면 브라우저가 무시 */ } }
  }, [canCue, helpOnly, standalone, cueChat, helpChat, chat, setAbout]);

  useEffect(() => {
    const onAsk = (e: Event) => {
      const ce = e as CustomEvent<Partial<CueAskMsg>>;
      applyAsk(ce.detail?.prefill || '', ce.detail?.tab, ce.detail?.about);
    };
    window.addEventListener(CUE_ASK_EVENT, onAsk as EventListener);
    return () => window.removeEventListener(CUE_ASK_EVENT, onAsk as EventListener);
  }, [applyAsk]);

  // ★ 창 경계 넘기 (Irene 2026-08-30) — Q helper 를 **별도 창**으로 띄워 둔 사용자에게는
  //   window 이벤트가 닿지 않는다. 검색어를 들고 오는 채널 수신은 **팝아웃 인스턴스만** 한다
  //   (본 창까지 받으면 같은 질문이 두 곳에 열려 어느 쪽이 내 질문인지 알 수 없다).
  //   같은 이유로 심박도 팝아웃만 찍는다 — 이 심박이 "본 창 드로어를 열지 말라"는 신호다.
  useEffect(() => {
    if (!standalone) return;
    const stopBeat = startQhelperHeartbeat();
    let ch: BroadcastChannel | null = null;
    try { ch = new BroadcastChannel(POPOUT_CHANNEL); } catch { return stopBeat; }
    const onMsg = (ev: MessageEvent) => {
      const m = ev.data as CueAskMsg | null;
      if (!m || typeof m !== 'object' || m.type !== 'cue-ask') return;
      applyAsk(String(m.prefill || ''), m.tab, m.about);
    };
    ch.addEventListener('message', onMsg);
    return () => {
      stopBeat();
      try { ch?.removeEventListener('message', onMsg); ch?.close(); } catch { /* noop */ }
    };
  }, [standalone, applyAsk]);

  // 열린 후 input focus
  useEffect(() => {
    if (open) {
      const tm = window.setTimeout(() => inputRef.current?.focus(), 100);
      return () => window.clearTimeout(tm);
    }
  }, [open]);

  // 답변 도착 시 자동 스크롤
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    if (keepScrollRef.current != null) { el.scrollTop = el.scrollHeight - keepScrollRef.current; keepScrollRef.current = null; return; }
    el.scrollTop = el.scrollHeight;
  }, [turns]);

  // 열 때(탭마다 처음 한 번) 12시간 안 대화 잇기 · 다시 열면 다른 기기 것 · 워크스페이스가 바뀌면 Cue 탭 다시(D13)
  useDrawerHistoryStart({ open, mode, active: !!user && !isGuest, bizId: curBizId, userId: user?.id, cueChat, helpChat, chat, histKind });
  const loadOlderKeep = () => {
    if (bodyRef.current) keepScrollRef.current = bodyRef.current.scrollHeight - bodyRef.current.scrollTop;
    chat.loadOlder();
  };

  // submit · 답변 피드백 · 확인 카드 핸들러 · 딥링크는 모두 useCueChat 로 옮겼다(#227).

  // 게스트 문의 제출 — 랜딩 /contact 와 동일 백엔드 (POST /api/inquiries)
  const submitInquiry = useCallback(async () => {
    if (submitting) return;
    // ★ 2026-09-21 — 로그인 사용자의 문의는 **문의·피드백 원장(feedback_items, kind=inquiry)** 에 쌓는다.
    //   여태 손님과 같은 이메일 창구(contact_inquiries)로 갔기 때문에 개인 > 문의·피드백 화면에 안 떴고
    //   답도 메일로만 왔다(Irene: "문의인지 피드백인지 관리되게 해. 알아보기 쉽게."). 누군지는 계정이 말하므로
    //   이름·이메일을 다시 묻지 않는다. 손님(로그인 없음)은 종전대로 이메일 창구다.
    if (!isGuest) {
      if (!inqMessage.trim()) { setInqResultMsg(t('qhelper.inqRequiredMember', '문의 내용을 입력해주세요.') as string); return; }
      setSubmitting(true); setInqResultMsg(null);
      let inqAttachments: Array<{ name: string; type: string; dataUrl: string }> = [];
      try { inqAttachments = await readAttachmentPayload(inqFiles); }
      catch { setInqAttachError(t('qhelper.fbAttachReadFail', '파일 읽기 실패') as string); setSubmitting(false); return; }
      try {
        const res = await apiFetch('/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'inquiry', category: 'other',
            business_id: user?.business_id ?? null,
            title: (inqMessage.trim().split('\n')[0] || '').slice(0, 60),
            body: inqMessage.trim(),
            page_url: typeof window !== 'undefined' ? window.location.pathname : null,
            attachments: inqAttachments.length > 0 ? inqAttachments : null,
          }),
        });
        const j = await res.json();
        if (!res.ok || !j.success) throw new Error(j.message || 'inquiry error');
        setInqResultMsg(t('qhelper.inqThanksMember', '문의가 접수됐어요. 1~2일 안에 검토해서 답을 드릴게요 — 답변은 개인 > 문의·피드백에서 볼 수 있어요.') as string);
        setInqMessage(''); setInqFiles([]); setInqAttachError(null);
        window.dispatchEvent(new CustomEvent('planq:feedback-sent', { detail: { id: j.data?.id } }));
        window.setTimeout(() => setInqResultMsg(null), 8000);
      } catch (e) {
        setInqResultMsg(t('qhelper.inqErr', '제출 실패: {{msg}}', { msg: mapApiError(e, tErr) }) as string);
      } finally { setSubmitting(false); }
      return;
    }
    if (!inqName.trim() || !inqEmail.trim() || !inqMessage.trim()) {
      setInqResultMsg(t('qhelper.inqRequired', '이름·이메일·내용을 모두 입력해주세요.') as string);
      return;
    }
    setSubmitting(true);
    setInqResultMsg(null);
    try {
      // 로그인 사용자는 apiFetch (토큰 자동) 로 호출 → 백엔드가 user 식별 + timezone 저장
      const fetcher = isGuest ? fetch : apiFetch;
      const res = await fetcher('/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'general',
          source: isGuest ? 'guest_cue_widget' : 'user_cue_widget',
          from_name: inqName.trim(),
          from_email: inqEmail.trim(),
          message: inqMessage.trim(),
        }),
      });
      const j = await res.json();
      if (!res.ok || !j.success) throw new Error(j.message || 'inquiry error');
      setInqResultMsg(t('qhelper.inqThanks', '문의가 접수됐습니다. 영업일 기준 24시간 내 회신드릴게요.') as string);
      setInqName(''); setInqEmail(''); setInqMessage('');
      window.setTimeout(() => setInqResultMsg(null), 8000);
    } catch (e) {
      setInqResultMsg(t('qhelper.inqErr', '제출 실패: {{msg}}', { msg: mapApiError(e, tErr) }) as string);
    } finally {
      setSubmitting(false);
    }
  }, [inqName, inqEmail, inqMessage, inqFiles, submitting, t, isGuest, user, tErr]);

  // 피드백 제출 (자동 메타: page_url, user_agent)
  const submitFeedback = useCallback(async () => {
    if (!fbBody.trim() || submitting) return;
    setSubmitting(true);
    setFbResultMsg(null);
    // #162 — 도움말 팝아웃(/help-popout) 안에서 제출하면 여태 팝아웃 자신의 URL 이 page_url 로 찍혀
    //   실제 사용 화면 대신 전부 /help-popout 으로 오기록됐다(트리아지 왜곡). 팝아웃이면 부모(opener) 화면 URL 을 잡는다.
    let pageUrl = location.pathname + (location.search || '');
    try {
      if (typeof window !== 'undefined' && window.opener && !window.opener.closed
          && location.pathname.startsWith('/help')) {
        const o = window.opener.location;
        pageUrl = o.pathname + (o.search || '');
      }
    } catch { /* cross-origin 등 — 자기 URL 유지 */ }
    // #162 — 디바이스·앱 환경 + 팝아웃 여부 수집(트리아지 정확도). page_url 팝아웃 보정과 세트.
    const isPopout = location.pathname.startsWith('/help') && typeof window !== 'undefined' && !!window.opener;
    let clientEnv: Record<string, unknown> | null = null;
    try {
      clientEnv = {
        vw: window.innerWidth, vh: window.innerHeight, dpr: window.devicePixelRatio,
        lang: navigator.language, platform: navigator.platform,
        standalone: window.matchMedia('(display-mode: standalone)').matches,
      };
    } catch { clientEnv = null; }
    // 저장 형식은 종전과 동일하다 — { name, type, dataUrl } 배열 (feedback_items.attachments JSON).
    //   UI 만 드롭존으로 바뀌었고 서버 계약은 그대로다.
    let fbAttachmentPayload: Array<{ name: string; type: string; dataUrl: string }> = [];
    try {
      fbAttachmentPayload = await readAttachmentPayload(fbFiles);
    } catch {
      setFbAttachError(t('qhelper.fbAttachReadFail', '파일 읽기 실패') as string);
      setSubmitting(false);
      return;
    }
    try {
      const res = await apiFetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // 어느 워크스페이스에서 보낸 신고인지 — 서버는 멤버십을 확인한 뒤에만 적는다(2026-09-11)
          business_id: user?.business_id ?? null,
          category: fbCategory,
          priority: fbPriority,
          title: (fbBody.trim().split('\n')[0] || '').slice(0, 60) || '(제목 없음)',
          body: fbBody.trim(),
          page_url: pageUrl,
          is_popout: isPopout,
          client_env: clientEnv,
          error_context: fbContext,
          attachments: fbAttachmentPayload.length > 0 ? fbAttachmentPayload : null,
        }),
      });
      const j = await res.json();
      if (!res.ok || !j.success) throw new Error(j.message || 'feedback error');
      setFbResultMsg(t('qhelper.fbThanks', '접수됐습니다 #{{id}} — 1~2일 안에 검토해서 처리해 드릴게요', { id: j.data?.id }) as string);
      // 문의·피드백 화면이 열려 있으면 방금 보낸 것이 목록에 바로 뜨게 (같은 탭 안전망 — CLAUDE.md §16 (e))
      window.dispatchEvent(new CustomEvent('planq:feedback-sent', { detail: { id: j.data?.id } }));
      setFbBody('');
      setFbContext(null);
      setFbCategory('improve');
      setFbPriority('normal');
      setFbFiles([]);
      setFbAttachError(null);
      window.setTimeout(() => setFbResultMsg(null), 6000);
    } catch (e) {
      setFbResultMsg(t('qhelper.fbErr', '제출 실패: {{msg}}', { msg: mapApiError(e, tErr) }) as string);
    } finally {
      setSubmitting(false);
    }
  }, [fbCategory, fbPriority, fbBody, fbFiles, fbContext, submitting, location, t]);

  // 피드백 이미지 첨부 규칙 — 이미지만 / 파일당 1MB / 최대 3개.
  //   AttachmentField 가 고른 File[] 을 받아 여기서 검증한다(통과분만 상태에 남긴다).
  //   ★ 문의(2026-09-21)도 **같은 규칙**을 쓴다 — 한 함수로 검사해 두 양식이 갈라지지 않게.
  const pickImages = useCallback((next: File[], setErr: (m: string | null) => void): File[] => {
    setErr(null);
    const ok: File[] = [];
    for (const f of next) {
      if (!f.type.startsWith('image/')) { setErr(t('qhelper.fbAttachImageOnly', '이미지만 첨부 가능') as string); continue; }
      if (f.size > 1024 * 1024) { setErr(t('qhelper.fbAttachTooBig', '파일당 1MB 이하', { name: f.name }) as string); continue; }
      ok.push(f);
    }
    if (ok.length > 3) { setErr(t('qhelper.fbAttachMax', '최대 3개까지 첨부 가능') as string); return ok.slice(0, 3); }
    return ok;
  }, [t]);
  const onFbFilesChange = useCallback((next: File[]) => { setFbFiles(pickImages(next, setFbAttachError)); }, [pickImages]);
  const onInqFilesChange = useCallback((next: File[]) => { setInqFiles(pickImages(next, setInqAttachError)); }, [pickImages]);

  // 컨텍스트 기반 자동 숨김 — Q Talk 같이 우하단 입력 영역(전송버튼/IME 도구)을 점유하는 화면에서는
  // FAB 가 충돌하므로 숨긴다. 도움말은 헤더의 ⓘ 아이콘 또는 단축키 (⌘? / Ctrl+/) 로 접근.
  // 새 페이지 추가 시 이 목록만 갱신.
  // 사이클 N+24: /talk 차단 해제 — 사용자 요청 "Q Talk 에서도 헬프 FAB 노출".
  // 옛 정책은 Q Talk 채팅 InputBar 위 입력 도구 충돌 우려였으나, FAB 가 우하단 (메모: bottom 16px, 헬프: bottom 80px)
  // 이라 채팅 입력란과 분리. 표시 유지.
  const FAB_HIDDEN_PATHS: string[] = [];
  // 플랫폼 관리자 범위에는 띄우지 않는다 — RightDock 과 같은 판정(2026-10-22).
  const headTitle = (guestView ? t('qhelper.guestTitle', 'PlanQ 안내') : helpOnly ? t('qhelper.helpTitle') : t('qhelper.title', 'Cue')) as string;
  const openLabel = (helpOnly ? t('qhelper.openFloatingHelp') : t('qhelper.openFloating', 'Cue — 사용 안내 + 피드백')) as string;
  const fabHidden = FAB_HIDDEN_PATHS.some(p => location.pathname === p || location.pathname.startsWith(`${p}/`))
    || isAdminContext(location.pathname);

  return (
    <>
      {/* 공개 표면에는 RightDock 런처가 없으므로 회원이어도 자체 FAB 를 띄운다(dockManaged 무시). */}
      {!standalone && !windowPath && !open && !fabHidden && (!dockManaged || publicSurface) && !isLoading && (
        <FloatingTrigger
          type="button"
          data-testid="qhelper-fab"
          onClick={() => { setMode(guestView ? 'qhelper' : 'workspace'); setOpen(true); }}
          aria-label={openLabel}
          title={openLabel}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
          </svg>
        </FloatingTrigger>
      )}
      {open && <>
      {/* 공개 표면(랜딩·위키)에선 우측 전체 드로어 대신 FAB 위 팝오버(챗봇 위젯 스타일).
          배경 딤은 두지 않는다 — 랜딩을 가리지 않고 옆에 뜨는 느낌(#188). 바깥 클릭은 닫기. */}
      {!standalone && !publicSurface && <Backdrop onClick={() => setOpen(false)} />}
      {!standalone && publicSurface && <PopoverBackdrop onClick={() => setOpen(false)} />}
      <Drawer ref={drawerRef} data-testid="qhelper-drawer" $standalone={standalone} $popover={!standalone && publicSurface} role="dialog" aria-label={headTitle}>
        <Header $safeTop={standalone}>
          <HeaderTitle>
            {/* N+93 — 타이틀은 탭과 무관하게 항상 'Q helper' 고정 (Irene). Sparkle 도 항상 민트. */}
            <Sparkle aria-hidden $cue={false}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8 5.8 21.3l2.4-7.4L2 9.4h7.6L12 2z"/></svg>
            </Sparkle>
            <span>
              {headTitle}
            </span>
          </HeaderTitle>
          <HeaderActions>
            {/* N+93 — 피드백 보내기는 상단 빨간 버튼으로 유지 (Irene). 탭은 3개(워크스페이스/PlanQ안내/문의). */}
            {!guestView && mode !== 'feedback' && (
              <FeedbackEnter type="button" onClick={() => { setPreFeedbackMode(mode); setMode('feedback'); }}>
                {t('qhelper.openFeedbackBtn', '피드백 보내기')}
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
              </FeedbackEnter>
            )}
            {!guestView && mode === 'feedback' && (
              <BackToGuide type="button" onClick={() => setMode(preFeedbackMode === 'feedback' ? 'qhelper' : preFeedbackMode)}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
                {t('qhelper.backToGuide', '안내로 돌아가기')}
              </BackToGuide>
            )}
            {pinSlot}
            <CloseBtn type="button" onClick={closeDrawer} aria-label={t('close', '닫기') as string}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </CloseBtn>
          </HeaderActions>
        </Header>
        {mode !== 'feedback' && !guestView && (
          // N+93 — 3탭: {워크스페이스명} 안내 → PlanQ 안내 → 문의 남기기 (피드백은 상단 빨간 버튼)
          <ModeSwitch role="tablist">
            {canCue && <ModeBtn type="button" $active={mode === 'workspace'} $variant="workspace"
              onClick={() => setMode('workspace')} role="tab" aria-selected={mode === 'workspace'} data-testid="qhelper-tab-cue">
              <ModeDot $variant="cue" />
              {tw('drawer.tabCue')}
            </ModeBtn>}
            <ModeBtn type="button" $active={mode === 'qhelper'} $variant="qhelper"
              onClick={() => setMode('qhelper')} role="tab" aria-selected={mode === 'qhelper'} data-testid="qhelper-tab-wiki">
              <ModeDot $variant="wiki" />
              {tw('drawer.tabWiki')}
            </ModeBtn>
            <ModeBtn type="button" $active={mode === 'inquiry'} $variant="qhelper"
              onClick={() => setMode('inquiry')} role="tab" aria-selected={mode === 'inquiry'}>
              <ModeDot $variant="inquiry" />
              {tw('drawer.tabInquiry')}
            </ModeBtn>
          </ModeSwitch>
        )}
        {guestView && (
          <ModeSwitch role="tablist">
            <ModeBtn type="button" $active={mode === 'qhelper'} $variant="qhelper"
              onClick={() => setMode('qhelper')} role="tab" aria-selected={mode === 'qhelper'} data-testid="qhelper-tab-wiki">
              <ModeDot $variant="wiki" />
              {tw('drawer.tabWiki')}
            </ModeBtn>
            <ModeBtn type="button" $active={mode === 'inquiry'} $variant="qhelper"
              onClick={() => setMode('inquiry')} role="tab" aria-selected={mode === 'inquiry'}>
              <ModeDot $variant="inquiry" />
              {tw('drawer.tabInquiry')}
            </ModeBtn>
          </ModeSwitch>
        )}
        {/* #295 — 탭 이름만으로는 Cue(내 워크스페이스) 와 Q위키(PlanQ 사용법) 를 구분하기 어렵다.
            지금 선택된 탭이 **무엇을 다루는지** 한 줄로 상시 표시한다.
            (tabCueSub/tabWikiSub 는 ko/en 양쪽에 이미 있었는데 어디서도 안 쓰이고 있었다) */}
        {mode !== 'feedback' && (
          <ModeHint>
            <ModeDot $variant={mode === 'workspace' ? 'cue' : mode === 'inquiry' ? 'inquiry' : 'wiki'} />
            <span>
              {mode === 'workspace'
                ? tw('drawer.tabCueSub')
                : mode === 'inquiry'
                  ? tw('drawer.tabInquirySub')
                  : tw('drawer.tabWikiSub')}
            </span>
            {histKind && (
              <CueHistoryBar listOpen={pastOpen} disabled={submitting}
                onNew={() => { setPastOpen(false); setAbout(null); chat.newThread(); chat.loadRecent(3); window.setTimeout(() => inputRef.current?.focus(), 50); }}
                onList={() => setPastOpen((v) => !v)} />
            )}
          </ModeHint>
        )}
        {mode === 'qhelper' && turns.length === 0 && !pastOpen && (
          <WikiPanel>
            {/* #146 — 도움말 검색. 검색어가 있으면 결과를, 없으면 이 화면 맥락·카테고리를 보여준다. */}
            <WikiSearchInput
              value={wikiSearch}
              onChange={(e) => setWikiSearch(e.target.value)}
              placeholder={tw('drawer.searchPlaceholder', { defaultValue: '도움말 검색' }) as string}
              aria-label={tw('drawer.searchPlaceholder', { defaultValue: '도움말 검색' }) as string}
            />
            {wikiSearch.trim() ? (
              <WikiSection>
                <WikiSectionLabel>{tw('drawer.searchResults', { defaultValue: '검색 결과' }) as string}</WikiSectionLabel>
                {wikiSearchResults.length > 0 ? (
                  wikiSearchResults.map((a) => (
                    <WikiContextCard key={a.id} type="button" onClick={() => openWikiPath(`/guide/a/${a.slug}`)}>
                      <WikiCardTitle><HighlightText text={a.title} query={wikiSearch} /></WikiCardTitle>
                      {a.summary && <WikiCardSummary><HighlightText text={a.summary} query={wikiSearch} /></WikiCardSummary>}
                    </WikiContextCard>
                  ))
                ) : (
                  <WikiEmptyHint>
                    {wikiSearching
                      ? (tw('drawer.searching', { defaultValue: '검색 중…' }) as string)
                      : (tw('drawer.searchNoResults', { defaultValue: '검색 결과가 없어요' }) as string)}
                  </WikiEmptyHint>
                )}
              </WikiSection>
            ) : (
              <>
                {!guestView && wikiContext.length > 0 && (
                  <WikiSection>
                    <WikiSectionLabel>{tw('drawer.thisScreen')}</WikiSectionLabel>
                    {wikiContext.slice(0, 3).map((a) => (
                      <WikiContextCard key={a.id} type="button" onClick={() => openWikiPath(`/guide/a/${a.slug}`)}>
                        <WikiCardTitle>{a.title}</WikiCardTitle>
                        {a.summary && <WikiCardSummary>{a.summary}</WikiCardSummary>}
                      </WikiContextCard>
                    ))}
                  </WikiSection>
                )}
                {wikiCats.length > 0 && (() => {
                  const groups = groupWikiCats(wikiCats);
                  const openGroup = groups.find((g) => g.key === wikiGroup) || null;
                  return (
                    <WikiSection data-testid="qhelper-wiki-groups">
                      <QuickChipsInline>
                        {groups.map((g) => (
                          <QuickChip
                            key={g.key}
                            type="button"
                            $active={wikiGroup === g.key}
                            aria-expanded={g.direct ? undefined : wikiGroup === g.key}
                            data-testid={`qhelper-wiki-group-${g.key}`}
                            onClick={() => {
                              if (g.direct) { openWikiPath(g.direct); return; }
                              setWikiGroup((cur) => (cur === g.key ? null : g.key)); // 재클릭 = 접기
                            }}
                          >
                            {tw(`drawer.group.${g.key}`)}
                          </QuickChip>
                        ))}
                      </QuickChipsInline>
                      {openGroup && openGroup.cats.length > 0 && (
                        <SubChips data-testid="qhelper-wiki-subchips">
                          {openGroup.cats.map((c) => (
                            <QuickChip key={c.id} type="button" onClick={() => openWikiPath(`/guide?category=${c.slug}`)}>
                              {c.title}
                            </QuickChip>
                          ))}
                        </SubChips>
                      )}
                    </WikiSection>
                  );
                })()}
              </>
            )}
            <WikiFullLink type="button" onClick={() => openWikiPath('/guide')}>
              {tw('drawer.openFullWiki')} →
            </WikiFullLink>
          </WikiPanel>
        )}
        {mode === 'workspace' && turns.length === 0 && !pastOpen && (
          <QuickChips><CueStarters surface="drawer" onSend={(q) => { void submit(q); }} onFill={(q) => { setInput(q); inputRef.current?.focus(); }} /></QuickChips>
        )}
        {mode === 'feedback' && (
          <FeedbackPitch>
            {t('qhelper.fbPitch', 'PlanQ 가 더 좋아지도록 의견을 남겨주세요. 모든 제안을 검토합니다.')}
          </FeedbackPitch>
        )}
        <Body ref={bodyRef}>
          {histKind && pastOpen && (
            <CuePastList kind={histKind} businessId={curBizId} tz={tz} currentId={chat.threadId}
              onOpen={(id) => { setPastOpen(false); if (id !== chat.threadId) chat.openThread(id); }}
              onBack={() => setPastOpen(false)}
              onRemoved={(id) => { if (id === 'all' || id === chat.threadId) chat.newThread(); chat.loadRecent(3); }} />
          )}
          {(mode === 'qhelper' || mode === 'workspace') && !pastOpen && (
            turns.length === 0 ? (
              <Empty>
                <EmptyTitle>
                  {mode === 'workspace' ? t('qhelper.cueEmptyTitle', { ws: user?.business_name || (t('qhelper.workspaceFallback', '워크스페이스') as string), defaultValue: '{{ws}} 에 대해 무엇이든' })
                    : guestView ? t('qhelper.guestEmptyTitle', 'PlanQ, 무엇이든 물어보세요')
                    : t('qhelper.emptyTitle', '무엇이 궁금한가요?')}
                </EmptyTitle>
                <EmptyHint>
                  {mode === 'workspace'
                    ? t('qhelper.cueEmptyHint', '현재 워크스페이스의 고객·업무·일정·회의를 기반으로 답변합니다. 다른 워크스페이스 데이터는 보지 않습니다.')
                    : guestView
                      ? t('qhelper.guestEmptyHint', 'PlanQ 의 기능·가격·도입 효과를 편하게 물어보세요. 사람에게 직접 묻고 싶으면 "문의 남기기" 탭으로 이동하세요.')
                      : t('qhelper.emptyHint', 'PlanQ 의 사용법·기능을 자연어로 물어보세요. 현재 화면 컨텍스트를 읽고 답변합니다.')}
                </EmptyHint>
                {!guestView && (
                  <EmptyShortcut>
                    <kbd>⌘</kbd> <kbd>?</kbd> {t('qhelper.toggleHint', '로 언제든 열고 닫기')}
                  </EmptyShortcut>
                )}
                {histKind && <CueRecentList rows={chat.recent} tz={tz} onOpen={(id) => chat.openThread(id)} />}
              </Empty>
            ) : (
              <>
              {chat.hasMore && (
                <OlderBtn type="button" onClick={loadOlderKeep} disabled={chat.loadingHistory} data-testid="cue-history-older">
                  {tw('history.older', '이전 대화 더 보기')}
                </OlderBtn>
              )}
              <CueTurnList
                turns={turns}
                mode={mode}
                guideLabel={helpOnly ? headTitle : undefined}
                businessId={user?.business_id ?? null}
                tasks={chat.tasks} onAsk={(q) => { void chat.submit(q); }} onFeedback={sendAnswerFeedback}
                onCorrect={sendCorrection}
                onActionExecuted={onActionExecuted}
                onActionDismiss={onActionDismiss}
                onOpenResult={openActionResult}
                onOpenSource={(slug) => openWikiPath(`/guide/a/${slug}`)}
              />
              </>
            )
          )}
          {mode === 'feedback' && (
            <FbForm>
              <FbField>
                <FbLabel>{t('qhelper.fbCategory', '분류')}</FbLabel>
                <FbCatRow>
                  {(['bug', 'improve', 'feature', 'other'] as FeedbackCategory[]).map(c => (
                    <FbCatBtn
                      key={c} type="button"
                      $active={fbCategory === c}
                      onClick={() => setFbCategory(c)}
                    >
                      {t(`qhelper.fbCat.${c}`)}
                    </FbCatBtn>
                  ))}
                </FbCatRow>
              </FbField>
              <FbField>
                <FbLabel>{t('qhelper.fbBody', '내용')}</FbLabel>
                <FbTextArea
                  value={fbBody}
                  onChange={e => setFbBody(e.target.value)}
                  placeholder={t('qhelper.fbBodyPh', '구체적으로 적어주시면 빠르게 반영할 수 있습니다.\n예) 어디서 / 무엇이 / 어떻게 되었으면') as string}
                  rows={6}
                />
              </FbField>
              <FbField>
                <FbLabel>{t('qhelper.fbAttach', '이미지 첨부 (선택)')}</FbLabel>
                {/* #232 — 버튼 대신 드래그드롭 드롭존으로 통일 (Irene: "전체 통일되게 드래그드롭 회색 라운드박스").
                    워크스페이스 파일 연결 검색은 여기서 의미가 없어 숨긴다(목록 fetch 도 안 한다). */}
                {businessId ? (
                  <AttachmentField
                    businessId={businessId}
                    uploads={fbFiles}
                    onUploadsChange={onFbFilesChange}
                    existingFileIds={[]}
                    onExistingFileIdsChange={() => { /* 피드백은 기존 파일 연결 없음 */ }}
                    hideExistingSearch
                    accept="image/*" noCamera
                    uploadAcceptHint={t('qhelper.fbAttachHint', '최대 3개, 파일당 1MB 이하 (스크린샷 권장)') as string}
                  />
                ) : (
                  <FbAttachHint>{t('qhelper.fbAttachNoWorkspace', '워크스페이스에 들어가면 이미지를 첨부할 수 있어요')}</FbAttachHint>
                )}
                {fbAttachError && <FbAttachErr>{fbAttachError}</FbAttachErr>}
              </FbField>
              <FbCheck>
                <input
                  type="checkbox"
                  id="fb-urgent"
                  checked={fbPriority === 'high'}
                  onChange={e => setFbPriority(e.target.checked ? 'high' : 'normal')}
                />
                <label htmlFor="fb-urgent">{t('qhelper.fbUrgent', '긴급 (서비스 사용 불가 등)')}</label>
              </FbCheck>
              <FbMeta>
                <FbMetaLabel>{t('qhelper.fbMeta', '자동으로 함께 전송')}:</FbMetaLabel>
                <FbMetaValue>{location.pathname}{location.search}</FbMetaValue>
              </FbMeta>
              {fbResultMsg && <FbResult>{fbResultMsg}</FbResult>}
            </FbForm>
          )}
          {mode === 'inquiry' && (
            <FbForm>
              {!guestView && (
                <MyHistoryLink type="button" onClick={() => setMode('myhistory')}>
                  {t('qhelper.myHistoryEnter', { defaultValue: '내가 남긴 문의·피드백 보기' }) as string} →
                </MyHistoryLink>
              )}
              {isGuest && (<>
              <FbField>
                <FbLabel>{t('qhelper.inqName', '이름')}</FbLabel>
                <FbInput
                  type="text" value={inqName}
                  onChange={e => setInqName(e.target.value)}
                  placeholder={t('qhelper.inqNamePh', '예: 홍길동') as string}
                  maxLength={100}
                />
              </FbField>
              <FbField>
                <FbLabel>{t('qhelper.inqEmail', '이메일')}</FbLabel>
                <FbInput
                  type="email" value={inqEmail}
                  onChange={e => setInqEmail(e.target.value)}
                  placeholder="name@company.com"
                  maxLength={200}
                />
              </FbField>
              </>)}
              <FbField>
                <FbLabel>{t('qhelper.inqMessage', '문의 내용')}</FbLabel>
                <FbTextArea
                  value={inqMessage}
                  onChange={e => setInqMessage(e.target.value)}
                  placeholder={(isGuest
                    ? t('qhelper.inqMessagePh', '궁금한 점 또는 도입 검토 중인 내용을 알려주세요. 영업일 기준 24시간 내 회신드립니다.')
                    : t('qhelper.inqMessagePhMember', '궁금한 점을 적어 주세요. 답변은 개인 > 문의·피드백에서 확인할 수 있어요.')) as string}
                  rows={6}
                  maxLength={5000}
                />
              </FbField>
              {/* 문의에도 스크린샷을 붙인다 — 피드백과 같은 드롭존·같은 규칙(Irene: "왜 피드백보내기에는 첨부 되는데 문의는 없어?").
                  손님 문의는 이메일 창구라 첨부를 받지 않는다(그 원장에는 첨부 칸이 없다). */}
              {!isGuest && (
                <FbField>
                  <FbLabel>{t('qhelper.fbAttach', '이미지 첨부 (선택)')}</FbLabel>
                  {businessId ? (
                    <AttachmentField
                      businessId={businessId}
                      uploads={inqFiles}
                      onUploadsChange={onInqFilesChange}
                      existingFileIds={[]}
                      onExistingFileIdsChange={() => { /* 문의는 기존 파일 연결 없음 */ }}
                      hideExistingSearch
                      accept="image/*" noCamera
                      uploadAcceptHint={t('qhelper.fbAttachHint', '최대 3개, 파일당 1MB 이하 (스크린샷 권장)') as string}
                    />
                  ) : (
                    <FbAttachHint>{t('qhelper.fbAttachNoWorkspace', '워크스페이스에 들어가면 이미지를 첨부할 수 있어요')}</FbAttachHint>
                  )}
                  {inqAttachError && <FbAttachErr>{inqAttachError}</FbAttachErr>}
                </FbField>
              )}
              {inqResultMsg && <FbResult>{inqResultMsg}</FbResult>}
            </FbForm>
          )}
          {mode === 'myhistory' && !guestView && (
            <MyHistoryWrap>
              <MyHistoryBack type="button" onClick={() => setMode('inquiry')}>
                ← {t('qhelper.myHistoryBack', { defaultValue: '문의 남기기로' }) as string}
              </MyHistoryBack>
              {myLoading ? (
                <MyHistoryEmpty>{t('qhelper.myHistoryLoading', { defaultValue: '불러오는 중…' }) as string}</MyHistoryEmpty>
              ) : myItems.length === 0 ? (
                <MyHistoryEmpty>{t('qhelper.myHistoryEmpty', { defaultValue: '아직 남긴 문의·피드백이 없어요.' }) as string}</MyHistoryEmpty>
              ) : (
                myItems.map(it => (
                  <MyHistoryCard key={it.id}>
                    <MyHistoryTop>
                      {/* 문의는 «문의» 로, 피드백은 분류(버그·개선…)로 — 한 줄에서 종류가 보이게 */}
                      <MyHistCat>{it.kind === 'inquiry'
                        ? t('qhelper.kindInquiry', { defaultValue: '문의' }) as string
                        : t(`qhelper.fbCat.${it.category}`, { defaultValue: it.category }) as string}</MyHistCat>
                      <MyHistStatus $s={it.status}>
                        {t(`qhelper.fbStatus.${it.status}`, { defaultValue: it.status }) as string}
                      </MyHistStatus>
                      <MyHistDate>{formatDate(it.created_at, tz)}</MyHistDate>
                    </MyHistoryTop>
                    <MyHistBody>{it.body}</MyHistBody>
                    {(it.responses && it.responses.length
                      ? it.responses.map((r) => r.body)
                      : (it.admin_response ? [it.admin_response] : [])).map((body, ri) => (
                      <MyHistReply key={ri}>
                        <MyHistReplyLabel>{t('qhelper.myHistoryReply', { defaultValue: '운영팀 답변' }) as string}</MyHistReplyLabel>
                        <MyHistReplyText>{body}</MyHistReplyText>
                      </MyHistReply>
                    ))}
                  </MyHistoryCard>
                ))
              )}
            </MyHistoryWrap>
          )}
        </Body>
        {mode === 'workspace' && !pastOpen && <CueAboutLine about={about} onClear={() => setAbout(null)} />}
        <Footer>
          {(mode === 'qhelper' || mode === 'workspace') && !pastOpen && (
            // N+93 — Q Talk 컴포저와 동일: 전송 아이콘이 입력란 안. 2026-12-07 파일 붙이기와 함께 CueComposer 로 뺐다(god-file 래칫).
            <CueComposer input={input} setInput={setInput} submit={submit} submitting={submitting} inputRef={inputRef}
              attachBusinessId={canAttach && mode === 'workspace' ? businessId : null} costed={mode === 'workspace'} />
          )}
          {mode === 'feedback' && (
            <FbSendBtn type="button" onClick={submitFeedback} disabled={submitting || !fbBody.trim()}>
              {submitting ? t('qhelper.fbSending', '제출 중…') : t('qhelper.fbSend', '제출')}
            </FbSendBtn>
          )}
          {mode === 'inquiry' && (
            <FbSendBtn type="button" onClick={submitInquiry}
              disabled={submitting || !inqMessage.trim() || (isGuest && (!inqName.trim() || !inqEmail.trim()))}
              style={{ background: '#0D9488' }}>
              {submitting ? t('qhelper.inqSending', '제출 중…') : t('qhelper.inqSend', '문의 보내기')}
            </FbSendBtn>
          )}
        </Footer>
      </Drawer>
      </>}
    </>
  );
};

export default CueHelpDrawer;

/** 첨부 File[] → 저장 형식 { name, type, dataUrl }[] (feedback_items.attachments JSON). 피드백·문의 공용 */
function readAttachmentPayload(files: File[]): Promise<Array<{ name: string; type: string; dataUrl: string }>> {
  return Promise.all(files.map(f => new Promise<{ name: string; type: string; dataUrl: string }>((res, rej) => {
    const reader = new FileReader();
    reader.onload = () => res({ name: f.name, type: f.type, dataUrl: String(reader.result) });
    reader.onerror = rej;
    reader.readAsDataURL(f);
  })));
}

// ─── styled ───
const Backdrop = styled.div`
  /* 패널과 같은 기준선 — 탭 막대는 어둡게 덮지 않는다(DetailDrawer 백드롭과 같다) */
  /* 왼쪽은 고정 메뉴 폭만큼 비운다(--pq-nav-w — DetailDrawer.Backdrop 과 같은 계약, 2026-11-04 메뉴 첫 탭 먹힘). */
  position: fixed; top: var(--pq-panel-top, 0px); left: var(--pq-nav-w, 0px); right: 0; bottom: 0;
  background: rgba(15, 23, 42, 0.30);
  z-index: 1000;
`;
// ★ 모바일 키보드 (Irene 2026-08-29: "큐헬프가 키보드나오고 채팅창 딱 올라가야 하는데 안그래")
//   position:fixed 는 **레이아웃 뷰포트**에 붙는다. iOS 는 키보드를 올릴 때 레이아웃 뷰포트를
//   그대로 두고 visual viewport 만 줄이므로, `bottom: 0` 으로 잡아 둔 이 드로어는 바닥이
//   키보드 뒤로 들어가고 그 바닥에 있는 입력줄이 통째로 가려진다.
//   해법은 이미 이 저장소에 있다 — DetailDrawer.Panel 의 계약(top: --vv-top / height: --vvh)이
//   그것이다. 베껴 만든 이 드로어만 그 계약에서 빠져 있었다.
//     --vvh    : visual viewport 높이 (키보드가 먹은 만큼 줄어든다)
//     --vv-top : iOS 가 visual viewport 를 아래로 민 양 (안 더하면 헤더가 화면 위로 잘려 나간다)
//   둘 다 main.tsx 가 실시간 sync 하고, 키보드 없음·데스크탑에서는 각각 전체 높이·0 이라
//   기존 동작과 완전히 같다(회귀 0).
const Drawer = styled.div<{ $standalone?: boolean; $popover?: boolean }>`
  position: fixed;
  z-index: 1001;
  background: #FFFFFF;
  display: flex; flex-direction: column;
  ${(p) => (p.$popover ? `
    /* 공개 표면 — FAB(우하단 20/80px) 바로 위에 뜨는 챗봇 위젯 팝오버 (#188) */
    right: 20px; bottom: 88px; top: auto; left: auto;
    width: min(400px, calc(100vw - 40px));
    height: min(620px, calc(100vh - 120px));
    border: 1px solid #E2E8F0; border-radius: 16px;
    box-shadow: 0 12px 48px rgba(15, 23, 42, 0.18);
    overflow: hidden;
    transform-origin: bottom right;
    animation: cuePopIn 0.16s ease-out;
    @keyframes cuePopIn { from { opacity: 0; transform: translateY(8px) scale(0.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
    @media (max-width: 640px) {
      right: 0; left: 0; top: auto;
      /* 바닥 시트도 같은 이유로 키보드 위에 올라와야 한다. 바닥을 키보드 높이만큼 띄우고
         높이는 보이는 영역(--vvh) 안으로 가둔다. 키보드 없음 = 0 이라 종전과 동일. */
      bottom: var(--keyboard-height, 0px);
      width: 100vw; height: min(88vh, var(--vvh, 100vh)); border-radius: 16px 16px 0 0;
      padding-bottom: var(--pq-safe-bottom, 0px);
    }
  ` : `
    /* 워크스페이스 — 우측 전체 드로어.
       ★ 2026-09-21 — 시작 위치는 **상단 크롬이 끝나는 곳**(--pq-chrome-bottom)이다. DetailDrawer.Panel 과 같은 계약.
         여태 top 이 0 이라 탭 막대까지 덮었다(Irene: "우측 패널 열리는게 왜 상단 탭까지 가려?").
         이 선언이 삼항 문자열 안에 있어 overlaytop 가드도 못 잡았다. 팝아웃 창(standalone)은 크롬이 없어 0. */
    top: ${p.$standalone ? 'var(--vv-top, 0px)' : 'calc(var(--pq-panel-top, 0px) + var(--vv-top, 0px))'}; right: 0; bottom: auto;
    height: ${p.$standalone ? 'var(--vvh, 100dvh)' : 'calc(var(--vvh, 100dvh) - var(--pq-panel-top, 0px))'};
    width: ${p.$standalone ? '100vw' : '440px'};
    ${p.$standalone ? 'left: 0;' : ''}
    border-left: ${p.$standalone ? 'none' : '1px solid #E2E8F0'};
    box-shadow: ${p.$standalone ? 'none' : '-8px 0 32px rgba(15, 23, 42, 0.10)'};
    animation: ${p.$standalone ? 'none' : 'cueSlideIn 0.2s ease-out'};
    @keyframes cueSlideIn { from { transform: translateX(100%); } to { transform: translateX(0); } }
    @media (max-width: 1024px) { width: ${p.$standalone ? '100vw' : 'min(440px, 90vw)'}; }
    @media (max-width: 640px) {
      width: 100vw; border-left: none; box-shadow: none;
      padding-bottom: var(--pq-safe-bottom, 0px);
    }
  `)}
`;
// 팝오버 배경 — 딤 없이 투명. 바깥 클릭만 닫기(랜딩을 가리지 않는다, #188).
//   ★ 위 끝은 랜딩 머리줄 아래(--pq-landing-gnb-h, 랜딩 셸만 건다 · 없으면 0) — 머리줄까지 덮으면 햄버거 첫 누름이
//     팝오버만 닫고 메뉴는 안 열렸다(2026-12-17). 머리줄을 누르면 메뉴가 열리며 팝오버를 닫는다(utils/landingMenu).
const PopoverBackdrop = styled.div`
  position: fixed; inset: var(--pq-landing-gnb-h, 0px) 0 0 0; z-index: 1000; background: transparent;
`;
const Header = styled.div<{ $safeTop?: boolean }>`
  flex-shrink: 0;
  min-height: 56px; box-sizing: border-box;
  padding: 0 16px;
  display: flex; align-items: center; justify-content: space-between;
  border-bottom: 1px solid #E2E8F0;
  /* #84 — 화면 맨 위에서 시작하는 팝아웃 창(standalone)만 상태바 자리를 비운다.
     ★ 워크스페이스 드로어는 이미 --pq-chrome-bottom(= 모바일 헤더 + 상태바) 아래서 시작한다 —
       여기서 한 번 더 비우면 머리 위에 빈 띠가 생긴다(#433). 바텀시트(랜딩)도 맨 위에 닿지 않는다. */
  ${p => p.$safeTop ? '@media (max-width: 640px) { padding-top: var(--pq-safe-top, 0px); }' : ''}
`;
const HeaderTitle = styled.div`
  display: inline-flex; align-items: center; gap: 8px;
  font-size: 0.875rem; font-weight: 700; color: #0F172A;
`;
const Sparkle = styled.span<{ $cue?: boolean }>`
  display: inline-flex;
  color: ${p => p.$cue ? '#F43F5E' : '#0D9488'};
`;
const CloseBtn = styled.button`
  /* touch-target-44: 폰 터치 타깃 (theme/tokens CONTROL.touchMin). 데스크탑 크기는 그대로. */
  @media (max-width: 640px) { min-width: 44px; min-height: 44px; }

  width: 32px; height: 32px;
  display: inline-flex; align-items: center; justify-content: center;
  background: transparent; border: none; border-radius: 8px;
  color: #64748B; cursor: pointer;
  &:hover { background: #F1F5F9; color: #0F172A; }
`;
const Body = styled.div`
  /* min-height: 0 — flex 자식은 기본 min-height:auto 라 내용이 길면 줄지 않고 밀어낸다.
     그러면 아래 Footer(입력줄)가 드로어 밖으로 밀려나 키보드 보정이 무의미해진다. */
  flex: 1; min-height: 0; overflow-y: auto;
  padding: 16px;
`;
const Empty = styled.div`
  text-align: center; padding: 40px 20px;
`;
const EmptyTitle = styled.h4`
  font-size: 0.875rem; font-weight: 700; color: #0F172A;
  margin: 0 0 6px;
`;
const EmptyHint = styled.p`
  font-size: 0.8125rem; color: #64748B;
  margin: 0 0 16px; line-height: 1.55;
`;
const EmptyShortcut = styled.div`
  font-size: 0.75rem; color: #94A3B8;
  display: inline-flex; align-items: center; gap: 4px;
  kbd {
    display: inline-flex; align-items: center; justify-content: center;
    min-width: 22px; height: 22px; padding: 0 6px;
    background: #F1F5F9; border: 1px solid #E2E8F0; border-radius: 4px;
    font-family: inherit; font-size: 0.6875rem; font-weight: 600; color: #334155;
  }
`;
const Footer = styled.div`
  flex-shrink: 0;
  padding: 12px 16px;
  border-top: 1px solid #E2E8F0;
  display: flex; gap: 8px; align-items: flex-end;
`;
// ─── 헤더 액션 (피드백 진입 / 안내로 돌아가기) ───
const HeaderActions = styled.div`
  display: inline-flex; align-items: center; gap: 4px;
`;
const FeedbackEnter = styled.button`
  all: unset; cursor: pointer;
  display: inline-flex; align-items: center; gap: 4px;
  padding: 6px 10px;
  background: #FFF1F2; color: #9F1239;
  border-radius: 999px;
  font-size: 0.75rem; font-weight: 600;
  transition: all 0.15s;
  &:hover { background: #FECDD3; }
`;
const BackToGuide = styled.button`
  all: unset; cursor: pointer;
  display: inline-flex; align-items: center; gap: 4px;
  padding: 6px 10px;
  background: #F1F5F9; color: #475569;
  border-radius: 999px;
  font-size: 0.75rem; font-weight: 600;
  transition: all 0.15s;
  &:hover { background: #E2E8F0; }
`;
// ─── 모드 토글 (qhelper / workspace) ───
const ModeSwitch = styled.div`
  flex-shrink: 0;
  display: flex; flex-wrap: wrap; gap: 4px 6px;   /* N+93 — 4탭: 좁은 폭에서 줄바꿈(클리핑 방지) */
  padding: 8px 12px;
  background: #F8FAFC;
  border-bottom: 1px solid #E2E8F0;
`;
const ModeBtn = styled.button<{ $active: boolean; $variant: 'qhelper' | 'workspace' }>`
  all: unset; cursor: pointer; box-sizing: border-box;
  display: inline-flex; align-items: center; gap: 6px;
  padding: 6px 12px; border-radius: 999px;
  font-size: 0.75rem; font-weight: 600;
  border: 1px solid transparent;  /* active/inactive 동일 box-size 유지 — 탭 전환 시 높이 흔들림 방지 */
  transition: background 0.15s, color 0.15s, border-color 0.15s;
  ${p => p.$active && p.$variant === 'qhelper' && 'background: #FFFFFF; color: #0F766E; border-color: #14B8A6;'}
  ${p => p.$active && p.$variant === 'workspace' && 'background: #FFFFFF; color: #9F1239; border-color: #F43F5E;'}
  ${p => !p.$active && 'background: transparent; color: #64748B;'}
  &:hover { background: ${p => p.$active ? '#FFFFFF' : '#FFFFFF99'}; }
`;
// #295 — 선택된 탭이 무엇을 다루는지 알려주는 한 줄. 탭 바로 아래, 본문 위.
const ModeHint = styled.div`
  flex-shrink: 0;
  /* ★ 폰에서 키보드가 뜨면 접는다(2026-11-05) — 창이 보이는 높이(281px)로 줄 때 안내·빠른 칩 줄이
     줄지 않아 입력줄 아래 17px 가 키보드 뒤로 밀렸다(--suite mobileboot «cue/키보드 위 입력» 10-24부터 빨강).
     .claude/rules/ui-layout.md «입력 중에는 부가 카드·정보 밴드를 접는다». 키보드를 내리면 돌아온다. */
  @media (max-width: 768px) { body[data-keyboard-up='1'] & { display: none; } }
  display: flex; align-items: center; gap: 6px;
  padding: 0 14px 8px;
  font-size: 0.71875rem; font-weight: 500; color: #64748B;
  line-height: 1.3;
`;
// ─── 도움말 카테고리 묶음 ───
//   서버 카테고리는 그대로 두고 화면에서만 묶는다. 모르는(새) 카테고리는 «기능» 으로 들어가므로
//   카테고리가 늘어도 빠지는 칸이 없다. 하나뿐인 묶음은 펼치지 않고 바로 연다.
type WikiGroupKey = 'start' | 'features' | 'pricing' | 'settings';
const WIKI_GROUP_OF: Record<string, WikiGroupKey> = {
  'getting-started': 'start',
  playbook: 'start',
  settings: 'settings',
};
function groupWikiCats(cats: WikiCategory[]): { key: WikiGroupKey; cats: WikiCategory[]; direct?: string }[] {
  const by: Record<WikiGroupKey, WikiCategory[]> = { start: [], features: [], pricing: [], settings: [] };
  for (const c of cats) by[WIKI_GROUP_OF[c.slug] || 'features'].push(c);
  const out: { key: WikiGroupKey; cats: WikiCategory[]; direct?: string }[] = [];
  for (const key of ['start', 'features', 'pricing', 'settings'] as WikiGroupKey[]) {
    // App Store 3.1.1 — 앱 안에서는 요금 안내(/pricing)로 보내지 않는다
    if (key === 'pricing') { if (canPurchaseInApp()) out.push({ key, cats: [], direct: '/pricing' }); continue; }
    const list = by[key];
    if (list.length === 0) continue;
    out.push(list.length === 1 ? { key, cats: list, direct: `/guide?category=${list[0].slug}` } : { key, cats: list });
  }
  return out;
}
const DOT_COLOR: Record<string, string> = { cue: '#F43F5E', wiki: '#14B8A6', inquiry: '#94A3B8' };
const ModeDot = styled.span<{ $variant: 'cue' | 'wiki' | 'inquiry' }>`
  width: 6px; height: 6px; border-radius: 50%;
  background: ${p => DOT_COLOR[p.$variant] || '#14B8A6'};
  flex-shrink: 0;
`;
// ─── 빠른 분류 칩 (채팅 시작 전 의도 빠른 지정) ───
const QuickChips = styled.div`
  flex-shrink: 0;
  /* ★ 폰에서 키보드가 뜨면 접는다(2026-11-05) — 창이 보이는 높이(281px)로 줄 때 안내·빠른 칩 줄이
     줄지 않아 입력줄 아래 17px 가 키보드 뒤로 밀렸다(--suite mobileboot «cue/키보드 위 입력» 10-24부터 빨강).
     .claude/rules/ui-layout.md «입력 중에는 부가 카드·정보 밴드를 접는다». 키보드를 내리면 돌아온다. */
  @media (max-width: 768px) { body[data-keyboard-up='1'] & { display: none; } }
  padding: 12px 16px;
  display: flex; flex-wrap: wrap; gap: 6px;
  border-bottom: 1px solid #F1F5F9;
`;
const QuickChip = styled.button<{ $active?: boolean }>`
  all: unset; cursor: pointer;
  padding: 4px 10px; border-radius: 999px;
  background: ${p => (p.$active ? '#F0FDFA' : '#F8FAFC')};
  border: 1px solid ${p => (p.$active ? '#14B8A6' : '#E2E8F0')};
  font-size: 0.75rem; font-weight: ${p => (p.$active ? 600 : 500)};
  color: ${p => (p.$active ? '#0F766E' : '#475569')};
  transition: all 0.15s;
  &:hover { background: #F0FDFA; border-color: #14B8A6; color: #0F766E; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;
// 도움말 패널 안의 칩 줄 — 패널이 이미 여백·밑줄을 가지므로 칩 줄 자체는 여백 없이.
const QuickChipsInline = styled.div`
  display: flex; flex-wrap: wrap; gap: 6px;
`;
// 펼친 묶음 — 어느 묶음의 하위인지 왼쪽 선으로 묶어 보인다.
const SubChips = styled.div`
  display: flex; flex-wrap: wrap; gap: 6px;
  padding: 8px 0 2px 10px;
  border-left: 2px solid #CCFBF1;
`;
// ─── Q위키 탭 패널 (맥락 카드 + 카테고리 칩 + 전체 위키 링크) ───
const WikiPanel = styled.div`
  /* 줄 수 있게 둔다 — 검색 결과·이 화면 카드가 많으면 shrink 0 이 입력줄(Footer)을 창 밖으로 밀어냈다(키보드가 뜨면 더). 넘치면 이 칸이 스크롤. */
  flex-shrink: 1; min-height: 0; overflow-y: auto;
  padding: 12px 16px;
  display: flex; flex-direction: column; gap: 12px;
  border-bottom: 1px solid #F1F5F9;
`;
const WikiSection = styled.div`
  display: flex; flex-direction: column; gap: 6px;
`;
// #146 — 도움말 검색 입력
const WikiSearchInput = styled.input`
  box-sizing: border-box; width: 100%; height: 36px; padding: 0 12px;
  border: 1px solid #E2E8F0; border-radius: 8px;
  font-size: 0.8125rem; color: #334155; background: #fff;
  &::placeholder { color: #94A3B8; }
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.12); }
`;
const WikiEmptyHint = styled.div`
  font-size: 0.75rem; color: #94A3B8; padding: 6px 2px;
`;
const WikiSectionLabel = styled.div`
  font-size: 0.6875rem; font-weight: 700; color: #94A3B8;
  text-transform: uppercase; letter-spacing: 0.4px;
`;
const WikiContextCard = styled.button`
  all: unset; cursor: pointer; box-sizing: border-box;
  display: flex; flex-direction: column; gap: 3px;
  padding: 10px 12px; border-radius: 8px;
  background: #F0FDFA; border: 1px solid #CCFBF1;
  transition: border-color 0.15s, background 0.15s;
  &:hover { border-color: #14B8A6; background: #ECFDF5; }
`;
const WikiCardTitle = styled.span`
  font-size: 0.8125rem; font-weight: 700; color: #0F766E; line-height: 1.4;
`;
const WikiCardSummary = styled.span`
  font-size: 0.75rem; color: #64748B; line-height: 1.45;
`;
const WikiFullLink = styled.button`
  all: unset; cursor: pointer;
  align-self: flex-start;
  font-size: 0.75rem; font-weight: 700; color: #0D9488;
  &:hover { color: #0F766E; text-decoration: underline; }
`;
// ─── Q위키 답변 근거(sources) ───
// KNOWLEDGE_LOOP 축2 — 답변 피드백 2버튼
const FeedbackPitch = styled.div`
  flex-shrink: 0;
  padding: 12px 16px;
  background: #FFF1F2;
  border-bottom: 1px solid #FECDD3;
  font-size: 0.78125rem; color: #9F1239;
  line-height: 1.55;
`;
// ─── 피드백 폼 ───
const FbForm = styled.div`
  display: flex; flex-direction: column; gap: 14px;
`;
const FbField = styled.div`
  display: flex; flex-direction: column; gap: 6px;
`;
const FbLabel = styled.label`
  font-size: 0.75rem; font-weight: 700; color: #475569;
`;
const FbCatRow = styled.div`
  display: flex; gap: 6px; flex-wrap: wrap;
`;
const FbCatBtn = styled.button<{ $active: boolean }>`
  all: unset; cursor: pointer;
  padding: 6px 12px; border-radius: 999px;
  font-size: 0.75rem; font-weight: 600;
  background: ${p => p.$active ? '#F43F5E' : '#F1F5F9'};
  color: ${p => p.$active ? '#FFFFFF' : '#475569'};
  transition: all 0.15s;
  &:hover { background: ${p => p.$active ? '#E11D48' : '#E2E8F0'}; }
`;
const FbTextArea = styled.textarea`
  padding: 10px 12px;
  border: 1px solid #E2E8F0; border-radius: 8px;
  font-size: 0.8125rem; color: #0F172A;
  font-family: inherit; resize: vertical;
  &:focus { outline: none; border-color: #F43F5E; box-shadow: 0 0 0 3px rgba(244,63,94,0.15); }
`;
const FbInput = styled.input`
  padding: 10px 12px;
  border: 1px solid #E2E8F0; border-radius: 8px;
  font-size: 0.8125rem; color: #0F172A;
  font-family: inherit;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
`;
const FbCheck = styled.div`
  display: flex; align-items: center; gap: 8px;
  font-size: 0.8125rem; color: #475569;
  input { width: 16px; height: 16px; accent-color: #F43F5E; cursor: pointer; }
  label { cursor: pointer; }
`;
const FbMeta = styled.div`
  display: flex; align-items: center; gap: 8px;
  padding: 8px 10px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 6px;
  font-size: 0.6875rem;
`;
const FbMetaLabel = styled.span`color: #64748B; font-weight: 600; flex-shrink: 0;`;
const FbMetaValue = styled.span`
  color: #334155; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  word-break: break-all; min-width: 0;
`;
const FbResult = styled.div`
  padding: 10px 12px;
  background: #F0FDFA; border: 1px solid #5EEAD4; border-radius: 8px;
  font-size: 0.8125rem; color: #0F766E;
`;
// 내 문의·피드백 내역 (운영 #21)
const MyHistoryLink = styled.button`
  align-self: flex-start; padding: 6px 0; background: none; border: none; cursor: pointer;
  font-size: 0.8125rem; font-weight: 600; color: #0D9488;
  &:hover { color: #0F766E; text-decoration: underline; }
`;
const MyHistoryWrap = styled.div`display: flex; flex-direction: column; gap: 12px;`;
const MyHistoryBack = styled.button`
  align-self: flex-start; padding: 4px 0; background: none; border: none; cursor: pointer;
  font-size: 0.8125rem; font-weight: 600; color: #64748B;
  &:hover { color: #0F172A; }
`;
const MyHistoryEmpty = styled.div`
  padding: 28px 16px; text-align: center; font-size: 0.8125rem; color: #94A3B8;
`;
const MyHistoryCard = styled.div`
  padding: 14px; border: 1px solid #E2E8F0; border-radius: 12px; background: #FFFFFF;
  display: flex; flex-direction: column; gap: 8px;
`;
const MyHistoryTop = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap;`;
const MyHistCat = styled.span`
  font-size: 0.6875rem; font-weight: 700; color: #0F766E;
  background: #F0FDFA; border-radius: 999px; padding: 2px 10px;
`;
const STATUS_TONE: Record<string, { bg: string; fg: string }> = {
  pending: { bg: '#FEF3C7', fg: '#92400E' },
  reviewing: { bg: '#DBEAFE', fg: '#1E40AF' },
  queued: { bg: '#CCFBF1', fg: '#0F766E' },        // 진행 예정 — 운영팀이 반영하기로 승인
  in_progress: { bg: '#EDE9FE', fg: '#5B21B6' },   // 반영 중
  done: { bg: '#DCFCE7', fg: '#166534' },
  wontfix: { bg: '#F1F5F9', fg: '#64748B' },
};
const MyHistStatus = styled.span<{ $s: string }>`
  font-size: 0.6875rem; font-weight: 700; border-radius: 999px; padding: 2px 10px;
  background: ${p => (STATUS_TONE[p.$s] || STATUS_TONE.pending).bg};
  color: ${p => (STATUS_TONE[p.$s] || STATUS_TONE.pending).fg};
`;
const MyHistDate = styled.span`margin-left: auto; font-size: 0.6875rem; color: #94A3B8;`;
const MyHistBody = styled.div`font-size: 0.8125rem; color: #334155; white-space: pre-wrap; word-break: break-word;`;
const MyHistReply = styled.div`
  margin-top: 4px; padding: 10px 12px; background: #F8FAFC; border-radius: 8px;
  border-left: 3px solid #14B8A6;
`;
const MyHistReplyLabel = styled.div`font-size: 0.6875rem; font-weight: 700; color: #0F766E; margin-bottom: 4px;`;
const MyHistReplyText = styled.div`font-size: 0.8125rem; color: #334155; white-space: pre-wrap; word-break: break-word;`;
// N+63 — 피드백 이미지 첨부. #232 로 드롭존(AttachmentField) 통일 — 전용 칩/버튼 스타일은 제거됨.
const FbAttachHint = styled.span`
  font-size: 0.6875rem; color: #94A3B8;
`;
const FbAttachErr = styled.div`
  margin-top: 6px; font-size: 0.6875rem; color: #B91C1C;
`;
const FbSendBtn = styled.button`
  width: 100%;
  padding: 10px 14px;
  background: #F43F5E;
  color: #FFFFFF;
  border: none; border-radius: 8px;
  font-size: 0.8125rem; font-weight: 700;
  cursor: pointer;
  height: 40px;
  transition: background 0.15s;
  /* 폰에서는 입력칸(1rem)보다 작지 않게 — 운영 #435 */
  @media (max-width: 1024px) { font-size: 1rem; height: 44px; }
  &:hover:not(:disabled) { background: #E11D48; }
  &:disabled { background: #CBD5E1; cursor: not-allowed; }
`;
// ─── 우측 하단 floating 진입 버튼 (전역) ───
// 어떤 모달/드로어도 열려있지 않을 때만 보임 — useBodyScrollLock 가 body[data-overlay-open] 토글.
const FloatingTrigger = styled.button`
  /* 이 FAB 는 게스트/Client(!dockManaged) 에게만 노출. MemoFab 는 business member 전용이라
     이 FAB 와 절대 공존하지 않음 → 우측 하단 코너에 배치 (80px 올릴 이유 없음). */
  position: fixed; right: 20px; bottom: 20px;
  width: 52px; height: 52px;
  display: inline-flex; align-items: center; justify-content: center;
  background: #F43F5E;
  color: #FFFFFF;
  border: none; border-radius: 50%;
  box-shadow: 0 4px 16px rgba(244,63,94,0.30);
  cursor: pointer;
  z-index: 40;
  transition: transform 0.15s, background 0.15s, opacity 0.15s;
  &:hover { background: #E11D48; transform: translateY(-1px); }
  &:focus-visible { outline: 2px solid rgba(244,63,94,0.5); outline-offset: 4px; }
  /* 모달이 떠 있으면 숨김 — RightDock FabWrap 과 같은 술어(2026-08-27). ≤1024px 한정(탭 모드 오탐 방지). */
  @media (max-width: 1024px) {
    body:has([aria-modal="true"]) &,
    body:has([data-memo-popup="1"]) & { opacity: 0; pointer-events: none; visibility: hidden; }
    /* 대화방 입력줄이 떠 있으면 숨긴다 — 보내기 버튼을 가렸다(ChatPanel 이 표식을 단다, 2026-11-03).
       ≤1024 = Q talk 드릴다운 폭(입력줄이 화면 전체 폭) — RightDock 의 하단 입력줄 규칙과 같은 기준 */
    body[data-chat-composer-open="1"] & { display: none; }
  }
  /* 쿠키 동의 띠(랜딩 바닥 카드, z900)가 떠 있으면 그 위로 — 띠 뒤에 깔려 이 버튼 자리를 누르면 띠의 [허용]이 눌렸다
     (2026-12-17 실측). --pq-consent-h = 띠 높이 + 24 (MarketingTags 가 걸고, 띠가 없으면 0). 넓은 화면은 띠(최대 720)와 안 겹친다. */
  @media (max-width: 1024px) { bottom: calc(20px + var(--pq-consent-h, 0px)); }
  @media (max-width: 640px) {
    right: 16px; bottom: calc(16px + var(--pq-consent-h, 0px));
    width: 48px; height: 48px;
  }
  /* 랜딩 펼침 메뉴가 열린 동안은 비킨다(utils/landingMenu) */
  html[data-landing-menu='1'] & { display: none; }
  /* 모달/드로어가 열려있는 동안에는 안 보이게 (Footer 버튼 가림 방지) */
  body[data-overlay-open="true"] & {
    opacity: 0;
    pointer-events: none;
    visibility: hidden;
  }
`;
