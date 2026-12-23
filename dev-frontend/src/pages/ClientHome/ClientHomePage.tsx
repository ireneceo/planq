// 로그인 고객 홈 — `/home` (docs/CLIENT_ENTRY_DESIGN.md §4.7 · §5 P3)
//
// ★ 고객 창구(`/g/<token>`)의 **app 모드**다. 새로 그리지 않는다 — 안내는 `EntryInfoView`, 예약은
//   `GuestBookingPanel`, 내 문의는 `GuestBookingList` 를 **그대로** 얹고, 부르는 API 만 계정용
//   (`/api/client-home/:biz`)으로 바꾼다. 서버도 같은 함수(services/booking.js)를 신원만 바꿔 부른다.
// ★ 대화는 여기서 그리지 않는다 — 앱에는 Q Talk 가 있다. [문의하기] 는 내 대화방으로 간다.
// ★ 프로젝트·청구는 앱의 제 화면으로 간다(게스트 화면 안에 프로젝트 내용을 그리지 않는 것과 같은 규칙).
// ★ 고객이 아닌 사람(멤버·오너)은 대시보드로 보낸다 — 서버도 403 이다(accountActor).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import PageShell from '../../components/Layout/PageShell';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { fetchTodo } from '../../services/dashboard';
import { useWorkspaceMembers } from '../Guest/WorkspaceMembers';
import EntryInfoView, { AskBtn, Label } from '../Guest/EntryInfoView';
import GuestBookingPanel from '../Guest/GuestBookingPanel';
import GuestBookingList from '../Guest/GuestBookingList';
import { TabBar, Tab, Count } from '../Guest/guestShell';
import type { EntryInfo } from '../Guest/GuestWorkspacePage';
import VoiceProfileSection from '../../components/Profile/VoiceProfileSection';
import ClientInfoTab from './ClientInfoTab';
import { onSocket } from '../../services/socket';

type Home = {
  workspace: { name: string | null; logo_url: string | null } | null;
  entry: EntryInfo | null;
  client: { id: number; name: string | null };
  conversation: { id: number; title: string | null } | null;
  projects_count: number;
  /** 이 고객 범위 Q info 수 — «자료 N» 탭, 0 이면 탭 없음(docs/CLIENT_QINFO_VIEW_DESIGN.md ④) */
  info_count?: number;
};

const TAB_KEYS = ['info', 'kb', 'book', 'mine'] as const;
type TabKey = typeof TAB_KEYS[number];

export default function ClientHomePage() {
  const { t, i18n } = useTranslation('guest');
  const contentLang = (i18n.language || '').startsWith('en') ? 'en' : 'ko';
  const { user } = useAuth();
  const [voiceOpen, setVoiceOpen] = useState(false);
  const navigate = useNavigate();
  const [sp, setSp] = useSearchParams();
  const bizId = user?.business_id || null;
  const [home, setHome] = useState<Home | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [todoTotal, setTodoTotal] = useState(0);
  const [reschedule, setReschedule] = useState<{ id: number } | null>(null);
  const [mineKey, setMineKey] = useState(0);

  const load = useCallback(async () => {
    if (!bizId) return;
    try {
      const r = await apiFetch(`/api/client-home/${bizId}?lang=${contentLang}`);
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setErr(j?.message || `error_${r.status}`); return; }
      setHome(j.data); setErr(null);
    } catch { setErr('error'); }
    // 확인필요 — 청구·컨펌 같은 «내가 할 일» 이 있으면 홈 위에 한 줄로(§4.7). 숫자는 todo API 한 곳.
    try { const td = await fetchTodo(bizId); setTodoTotal(td.total || 0); } catch { /* 줄만 안 뜬다 */ }
  }, [bizId, contentLang]);
  useEffect(() => { void load(); }, [load]);
  // 자료 수(«자료 N» 탭)는 팀이 고객 범위 자료를 만들거나 범위를 바꾸면 달라진다 — 서버가 이 고객 user: 방으로 신호만 보낸다.
  //   탭이 0 이라 숨어 있어도 들어야 첫 자료가 생기는 순간 탭이 나타난다.
  const kbTimer = useRef<number | null>(null);
  useEffect(() => {
    const again = () => {
      if (kbTimer.current) window.clearTimeout(kbTimer.current);
      kbTimer.current = window.setTimeout(() => { void load(); }, 250);
    };
    const offs = [onSocket('kb:new', again), onSocket('kb:updated', again), onSocket('kb:deleted', again)];
    return () => { offs.forEach((off) => off()); if (kbTimer.current) window.clearTimeout(kbTimer.current); };
  }, [load]);

  if (user && user.business_role !== 'client') return <Navigate to="/dashboard" replace />;

  const bookingOn = !!home?.entry?.booking?.enabled;
  const raw = sp.get('tab');
  const infoCount = home?.info_count || 0;
  const tab: TabKey = (TAB_KEYS as readonly string[]).includes(raw || '') && (raw !== 'book' || bookingOn) && (raw !== 'kb' || infoCount > 0)
    ? (raw as TabKey) : 'info';
  const go = (k: TabKey) => {
    const n = new URLSearchParams(sp);
    if (k === 'info') n.delete('tab'); else n.set('tab', k);
    n.delete('doc');
    setSp(n, { replace: true });
  };
  const openChat = () => navigate(home?.conversation ? `/talk?conv=${home.conversation.id}` : '/talk');
  const { items: members } = useWorkspaceMembers(bizId ? `/api/client-home/${bizId}/members` : null, true);
  const apiBase = bizId ? `/api/client-home/${bizId}` : undefined;

  return (
    <PageShell title={home?.workspace?.name || t('home.title', { defaultValue: '홈' })}>
      <Col data-testid="client-home">
        {todoTotal > 0 && (
          <TodoBar type="button" data-testid="client-home-todo" onClick={() => navigate('/inbox')}>
            <span>{t('home.todo', { count: todoTotal, defaultValue: '확인할 일이 {{count}}건 있어요' })}</span>
            <TodoGo>{t('home.todoOpen', { defaultValue: '확인필요 열기' })}</TodoGo>
          </TodoBar>
        )}
        {err && <Warn data-testid="client-home-error">{t('home.loadFail', { defaultValue: '홈 정보를 불러오지 못했어요.' })}</Warn>}

        <TabBar role="tablist" aria-label={t('home.tabsAria', { defaultValue: '홈 탭' }) as string}>
          <Tab type="button" role="tab" aria-selected={tab === 'info'} $on={tab === 'info'}
            data-testid="home-tab-info" onClick={() => go('info')}>
            {t('entry.tabInfo', { defaultValue: '안내' })}
          </Tab>
          {infoCount > 0 && (
            <Tab type="button" role="tab" aria-selected={tab === 'kb'} $on={tab === 'kb'}
              data-testid="home-tab-kb" onClick={() => go('kb')}>
              {t('kb.tab', { defaultValue: '자료' })}
              <Count>{infoCount}</Count>
            </Tab>
          )}
          {bookingOn && (
            <Tab type="button" role="tab" aria-selected={tab === 'book'} $on={tab === 'book'}
              data-testid="home-tab-book" onClick={() => { setReschedule(null); go('book'); }}>
              {t('entry.tabBook', { defaultValue: '상담 예약' })}
            </Tab>
          )}
          <Tab type="button" role="tab" aria-selected={tab === 'mine'} $on={tab === 'mine'}
            data-testid="home-tab-mine" onClick={() => go('mine')}>
            {t('entry.tabMine', { defaultValue: '내 문의' })}
          </Tab>
          {/* 앱의 제 화면으로 가는 문 — 탭 모양이지만 누르면 이동한다(§4.7 «누르면 앱 /projects») */}
          <Tab type="button" $on={false} data-testid="home-go-projects" onClick={() => navigate('/projects')}>
            {t('entry.tabProjects', { defaultValue: '프로젝트' })}
            {!!home?.projects_count && <Count>{home.projects_count}</Count>}
          </Tab>
          <Tab type="button" $on={false} data-testid="home-go-bills" onClick={() => navigate('/bills')}>
            {t('home.bills', { defaultValue: '청구' })}
          </Tab>
        </TabBar>

        {tab === 'info' && (
          <Pane data-testid="home-body-info">
            <EntryInfoView entry={home?.entry || null} bookingOn={bookingOn} members={members}
              onAsk={openChat} onBook={() => { setReschedule(null); go('book'); }}
              emptyText={t('home.noIntroClient', { ws: home?.workspace?.name || '', defaultValue: '{{ws}} 관련 대화·프로젝트·청구서를 여기서 봅니다.' }) as string} />
            {/* 2026-10-05 목소리 프로필 — 팀원 프로필과 **같은 컴포넌트**(VOICE_PROFILE_DESIGN §5-3).
                고객은 로그인 계정이 있을 때만 등록할 수 있고, 연결된 상담 회의에서만 이름이 붙는다.
                ★ 접힌 한 줄로 시작한다(2026-11-03 첫 길 점검 · Fable) — 처음 온 고객의 첫 화면에 목소리 특징값 동의 글이
                  펼쳐져 있으면 «왜 내 목소리를?» 이 첫 질문이 된다. 필요한 사람만 펼친다. */}
            <VoiceCard data-testid="client-home-voice">
              <VoiceToggle type="button" aria-expanded={voiceOpen} data-testid="client-home-voice-toggle"
                onClick={() => setVoiceOpen((v) => !v)}>
                <span>{t('home.voiceToggle', { defaultValue: '회의록에 내 이름 표시하기 (선택)' })}</span>
                <VoiceChevron $open={voiceOpen} aria-hidden>›</VoiceChevron>
              </VoiceToggle>
              {voiceOpen && <VoiceBody><VoiceProfileSection variant="client" /></VoiceBody>}
            </VoiceCard>
          </Pane>
        )}

        {tab === 'kb' && apiBase && <ClientInfoTab apiBase={apiBase} />}

        {tab === 'book' && bookingOn && apiBase && (
          // 로그인 고객은 이미 신원이 있다 — 이메일 확인 단계가 없다(verified).
          <GuestBookingPanel token="" apiBase={apiBase} verified reschedule={reschedule}
            onDone={() => { setReschedule(null); setMineKey((k) => k + 1); go('mine'); }}
            onCancelReschedule={() => { setReschedule(null); go('mine'); }} />
        )}

        {tab === 'mine' && apiBase && (
          <Pane data-testid="home-body-mine">
            {/* 위 = 상태가 있는 것(상담) · 아래 = 흐름(대화) — 창구 «내 문의» 와 같은 순서(§4.4) */}
            <GuestBookingList token="" apiBase={apiBase} reloadKey={mineKey}
              onReschedule={(id) => { setReschedule({ id }); go('book'); }} />
            <Label>{t('entry.mineChat', { defaultValue: '대화' })}</Label>
            <AskBtn type="button" data-testid="home-open-chat" onClick={openChat}>
              {t('entry.goChat', { defaultValue: '문의하기' })}
            </AskBtn>
          </Pane>
        )}
      </Col>
    </PageShell>
  );
}

const Col = styled.div`display:flex;flex-direction:column;gap:14px;max-width:880px;width:100%;margin:0 auto;`;
const Pane = styled.div`display:flex;flex-direction:column;gap:14px;`;
const TodoBar = styled.button`
  display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;
  min-height:44px;padding:0 14px;border-radius:10px;cursor:pointer;text-align:left;
  background:#FFF7ED;border:1px solid #FED7AA;color:#9A3412;font-size:0.8125rem;font-weight:600;
  &:hover{border-color:#FB923C;}
  &:focus-visible{outline:2px solid #14B8A6;outline-offset:2px;}
`;
const TodoGo = styled.span`flex-shrink:0;font-size:0.75rem;font-weight:700;`;
const Warn = styled.div`padding:9px 12px;background:#FFF1F2;border:1px solid #FECDD3;border-radius:8px;font-size:0.75rem;color:#B91C3C;`;
const VoiceToggle = styled.button`
  display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-height:36px;
  padding:0;background:none;border:none;cursor:pointer;text-align:left;
  font-size:0.875rem;font-weight:600;color:#334155;
  &:hover{color:#0F766E;}
`;
const VoiceChevron = styled.span<{ $open: boolean }>`
  font-size:1.125rem;line-height:1;color:#94A3B8;transition:transform 0.15s;
  transform:rotate(${(p) => (p.$open ? '90deg' : '0deg')});
`;
const VoiceBody = styled.div`margin-top:10px;`;
const VoiceCard = styled.section`
  background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:10px 18px;
  @media (max-width:640px){padding:14px;}
`;
