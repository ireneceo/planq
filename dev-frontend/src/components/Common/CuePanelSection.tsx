// components/Common/CuePanelSection.tsx — 채팅·메일 우측 패널에서 쓰는 Cue 대화 섹션 (#227).
//
// Q helper 드로어와 **같은 코어**를 쓴다 (hooks/useCueChat + CueTurnList).
// 여기 있는 것은 껍데기뿐이다 — 보고 있는 것 한 줄, 빈 상태, 대화 캐시. 입력줄도 드로어와 같은 CueComposer(2026-12-23).
//
// ★ 대화 캐시가 왜 필요한가:
//   메일 우측 패널(MailContextPanel)은 접으면 **언마운트된다**. 캐시가 없으면 패널을
//   접었다 펴는 것만으로 Cue 와 나눈 대화가 통째로 사라진다 — 사용자에겐 "지워졌다" 로 보인다.
//   대화방/스레드별로 모듈 스코프에 담아 둔다(탭을 옮겼다 돌아와도 이어진다).
//
// ★ 딥링크는 **새 탭**으로 연다. 드로어처럼 현재 탭을 덮으면 보던 채팅·메일을 잃는다
//   (CLAUDE.md 「하던 일 위에 얹히는 진입점은 새 탭」).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useCueChat, cueActionDeepLink, type CueTurn } from '../../hooks/useCueChat';
import CueTurnList from './CueTurnList';
import CueComposer from './CueComposer';
import CueStarters, { type StarterFile } from './CueStarters';
import { tabStore } from '../../stores/tabStore';

// 대화방/스레드별 대화 캐시 — 언마운트를 견딘다. 세션 동안만 산다(새로고침하면 초기화).
const turnCache = new Map<string, CueTurn[]>();
const MAX_CACHE_KEYS = 30;

// 패널 한 면 전체 — 보고 있는 것 한 줄 · 대화(스크롤은 여기 하나) · 바닥 입력줄. position:fixed 를 쓰지 않는다(폰 키보드에서 뜬다).
const Wrap = styled.div`flex: 1; min-height: 0; display: flex; flex-direction: column;`;
const Looking = styled.div`
  flex-shrink: 0; padding: 8px 16px; border-bottom: 1px solid #F1F5F9; background: #F8FAFC;
  font-size: 0.75rem; color: #64748B; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
`;
const Scroll = styled.div`
  flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; padding: 14px 16px;
`;
const Empty = styled.div`font-size: 0.8125rem; color: #64748B; line-height: 1.55; margin-bottom: 12px;`;
const Foot = styled.div`
  flex-shrink: 0; display: flex; padding: 10px 12px; border-top: 1px solid #E2E8F0; background: #FFFFFF;
`;

interface Props {
  /** 캐시 키의 축 — 'qtalk' | 'qmail' 등 표면 이름 */
  surface: string;
  /** 보고 있는 대상 id (대화방·스레드). 바뀌면 대화도 그 대상의 것으로 바뀐다. */
  subjectId: number | null;
  /**
   * 서버가 컨텍스트를 읽는 근거. **URL 에 기대지 않는다.**
   *   Q Talk 은 대화방을 골라도 URL 을 쓰지 않는다(읽기만 한다 — QTalkPage.tsx:305 실측).
   *   그래서 `useChromeLocation` 을 그대로 넘기면 `?conv=` 가 영원히 안 실려 이 기능이
   *   조용히 죽는다. 표면이 자기가 보고 있는 것을 **직접** 말한다.
   */
  contextParam?: { key: 'conv' | 'thread'; id: number | null };
  /** 화면 경로 (path 기반 컨텍스트용 — 프로젝트 상세 등) */
  location: { pathname: string; search?: string };
  /** 빈 상태 안내 문구 */
  placeholder?: string;
  testId?: string;
  /** 보고 있는 것 한 줄(메일 제목·대화방 이름) */
  looking?: string | null;
  /** 메일 첨부 — 시작 단추(첨부 요약·서명 문서)를 가른다 */
  files?: StarterFile[];
}

export default function CuePanelSection({ surface, subjectId, location, contextParam, placeholder, testId, looking, files }: Props) {
  const { t } = useTranslation('common');
  const { t: tErr } = useTranslation('errors');
  const { user } = useAuth();
  const taRef = useRef<HTMLTextAreaElement>(null);
  const cacheKey = `${surface}:${subjectId ?? 'none'}`;
  const [restored, setRestored] = useState(false);

  // 화면이 준 컨텍스트를 search 에 **덧붙여서** 보낸다 — URL 이 갖고 있든 아니든 항상 실린다.
  const effLocation = useMemo(() => {
    if (!contextParam?.id) return location;
    const sp = new URLSearchParams((location.search || '').replace(/^\?/, ''));
    sp.set(contextParam.key, String(contextParam.id));
    return { pathname: location.pathname, search: `?${sp.toString()}` };
  }, [location.pathname, location.search, contextParam?.key, contextParam?.id]);

  // 갱신될 때마다 캐시에 담는다 — 언마운트돼도 살아남는다.
  //   ★ 반드시 고정된 함수로 — 그릴 때마다 새 함수를 주면 setTurns → loadSubject 가 새로 만들어져 by-subject 를 끝없이 다시 읽는다
  //     (초당 10회 안팎 → 요청 한도 429 로 «업무 추가» 까지 막혔다 · 2026-12-26 묶음 검증 · 검사 canary-cue-tasks).
  const onTurnsChange = useCallback((turns: CueTurn[]) => {
    turnCache.set(cacheKey, turns);
    while (turnCache.size > MAX_CACHE_KEYS) {
      const oldest = turnCache.keys().next().value;
      if (oldest === undefined) break;
      turnCache.delete(oldest);
    }
  }, [cacheKey]);

  // 대화 기록 — 그 대화방/메일 스레드마다 이어지는 대화 1개(서버 정본 · 캐시는 빨리 그리기용 · CUE_HISTORY_SYNC_DESIGN D2·§2-3)
  const histSurface = surface === 'qtalk' ? 'talk' : surface === 'qmail' ? 'mail' : null;
  const chat = useCueChat({
    isGuest: !user,
    mode: 'workspace',
    history: user && histSurface && subjectId ? { kind: 'workspace', surface: histSurface, subjectId } : undefined,
    businessId: user?.business_id ? Number(user.business_id) : null,
    location: effLocation,
    tErr: tErr as unknown as (k: string, d?: string) => string,
    translateError: (code: string) => (
      code === 'rate_limit_minute' ? (t('qhelper.rateLimitMinute', '잠깐만요 — 너무 빠르게 묻고 있어요. 1분 후 다시 시도해주세요.') as string)
        : code === 'rate_limit_day' ? (t('qhelper.rateLimitDay', '오늘 안내 횟수를 초과했습니다. 자세한 내용은 문의 남기기 탭으로 알려주세요.') as string)
          : null
    ),
    onAfterSend: () => { if (taRef.current) taRef.current.style.height = ''; },
    onTurnsChange,
  });
  const { setTurns } = chat;

  // 마운트/대상 변경 시 그 대상의 대화를 되살린다.
  //   ★ setTurns 는 onTurnsChange 를 태우므로 여기서 부르면 캐시를 자기 값으로 다시 쓴다(무해).
  useEffect(() => {
    setRestored(false);
    setTurns(turnCache.get(cacheKey) || []);
    setRestored(true);
  }, [cacheKey, setTurns]);

  // 새 글이 오면 바닥으로 — 위로 올려 읽는 중이면 끌어내리지 않는다. 내가 방금 보냈으면(턴 수가 늘면) 언제나 바닥.
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true); const countRef = useRef(0);
  useEffect(() => {
    const el = scrollRef.current; if (!el) return;
    if (chat.turns.length !== countRef.current) { countRef.current = chat.turns.length; stickRef.current = true; }
    if (stickRef.current) el.scrollTop = el.scrollHeight;
  }, [chat.turns]);
  // 이 입력줄이 화면에 보이는 동안 우하단 떠 있는 버튼(RightDock)을 숨긴다 — 탭 셸은 안 보이는 화면도 살려 두므로 «마운트» 가 아니라 «보임» 으로 잰다.
  const footRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = footRef.current; if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    let mine = false;
    const set = (on: boolean) => { if (on) { document.body.dataset.cueInput = '1'; mine = true; } else if (mine) { delete document.body.dataset.cueInput; mine = false; } };
    const io = new IntersectionObserver((es) => set(es[es.length - 1].isIntersecting));
    io.observe(el);
    return () => { io.disconnect(); set(false); };
  }, []);
  const canAttach = ['owner', 'admin', 'member'].includes(user?.business_role || '');   // 드로어와 같은 조건 — 고객은 이 패널이 없다

  return (
    <Wrap data-testid={testId}>
      {looking && <Looking title={looking}>{t('cuePanel.looking', { what: looking, defaultValue: '보고 있는 것: {{what}}' }) as string}</Looking>}
      <Scroll ref={scrollRef} onScroll={(e) => { const el = e.currentTarget; stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>
        {restored && chat.turns.length === 0 && (
          <>
            <Empty>{placeholder || (t('cuePanel.empty', '보고 있는 내용을 그대로 물어보세요. 업무·일정 추가도 여기서 됩니다.') as string)}</Empty>
            <CueStarters surface={surface === 'qmail' ? 'qmail' : 'qtalk'} files={files}
              onSend={(q) => { void chat.submit(q); }}
              onFill={(q) => { chat.setInput(q); taRef.current?.focus(); }} />
          </>
        )}
        {chat.turns.length > 0 && (
          <CueTurnList
            turns={chat.turns}
            mode="workspace"
            businessId={user?.business_id ?? null}
            tasks={chat.tasks} onAsk={(q) => { void chat.submit(q); }} onFeedback={chat.sendAnswerFeedback}
            onCorrect={chat.sendCorrection}
            onActionExecuted={chat.onActionExecuted}
            onActionDismiss={chat.onActionDismiss}
            // ★ 새 탭 — 보던 채팅·메일을 덮지 않는다.
            // 단, 메일 화면 옆 패널에서 만든 답장 초안은 **보던 그 메일**의 답장창으로 연다 — 새 탭으로 보내면
            //   보던 메일은 그대로라 «어디에 들어갔는지 모르겠다» 가 된다(2026-10-12).
            onOpenResult={(r) => (r.entity_type === 'mail_draft' && location.pathname.startsWith('/mail')
              ? tabStore.navigateActive(cueActionDeepLink(r))
              : tabStore.openInNewTab(cueActionDeepLink(r)))}
          />
        )}
      </Scroll>
      <Foot ref={footRef}>
        {/* 드로어와 같은 입력줄 — Enter 전송·Shift+Enter 줄바꿈·파일 붙이기 */}
        <CueComposer input={chat.input} setInput={chat.setInput} submit={chat.submit} submitting={chat.submitting} inputRef={taRef}
          attachBusinessId={canAttach && user?.business_id ? Number(user.business_id) : null} costed />
      </Foot>
    </Wrap>
  );
}
