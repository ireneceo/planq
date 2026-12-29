// 워크스페이스 **고객 창구** — `/g/<token>` 의 scope='workspace' 화면
//
//   설계: docs/CLIENT_ENTRY_DESIGN.md §4.2 · §4.7 · §5 P1
//
// ★ **새로 그리지 않는다.** 껍데기(Wrap·Head·TabBar·Tab·GuestTabPane)는 `guestShell.tsx` 한 벌이고
//   프로젝트 화면과 **같은 것**을 쓴다. 채팅은 `GuestChatPanel`, 신원 띠는 `GuestNotifySection`,
//   잠금은 `LoginRequiredSheet` 그대로다. 베끼면 갈라진다(CLAUDE.md «새로 만들지 않는다»).
// ★ 창구 공유 링크에는 **대화방이 없다**(서버 ctx 의 `conversation: null`). 방은 방문자가 이메일을
//   확인하면 **개인 링크마다** 생긴다. 확인 전에도 탭은 막다른 길이 아니다(2026-12-23 Irene «누른다고 되지 않고»):
//   「문의하기」 = 인증 없는 문의 폼 · 「상담 예약」·「내 문의」 = 이메일 확인 칸이 탭 안에 펼쳐져 있다.
//   확인이 끝나면 **누르던 탭을 연 채** **개인 링크 주소로 옮겨간다**(§4.2 — 그 주소가 «내 자리» 다).
// ★ 프로젝트 내용은 창구에서 열지 않는다(§3-D2 — 이메일 확인은 로그인보다 약하다).
//   잠김 탭이고, 로그인해서 이 워크스페이스 고객이면 [앱에서 열기]로 바뀐다.
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { apiFetch } from '../../contexts/AuthContext';
import { PublicWorkspaceMark, PublicSubline, type PublicWorkspace } from '../../components/Layout/PublicPageShell';
import GuestChatPanel from './GuestChatPanel';
import GuestNotifySection, { savedGuestToken, clearSavedGuestToken } from './GuestNotifySection';
import LoginRequiredSheet from './LoginRequiredSheet';
import GuestBookingPanel from './GuestBookingPanel';
import GuestBookingList from './GuestBookingList';
import InquiryForm from './InquiryForm';
import { useWorkspaceMembers } from './WorkspaceMembers';
import EntryInfoView, { AskBtn, Label } from './EntryInfoView';
import {
  GuestTabPane, Lock, Empty,
  Wrap, Head, HeadRow, HeadText, Title, HeadBtn, TabBar, Tab, NotifyColumn,
} from './guestShell';

/** 모양은 서버 services/workspacePage.js publicView 한 함수다(가린 항목은 null·없음). */
export type EntryInfo = {
  tagline: string | null;
  /** 업종(코드) — 이름은 화면이 번역에서 찾는다. 회사가 가렸으면 null. 옛 응답에는 없을 수 있다 */
  sector?: { source: 'category' | 'industry'; code: string } | null;
  region?: string | null;
  intro: string | null;
  services: { id: string; name: string; summary: string | null; price_text: string | null; image_url: string | null }[];
  contact: { phone: string | null; email: string | null; website: string | null; address: string | null };
  work_hours?: import('../../utils/workHoursText').WorkHours | null;
  timezone?: string | null;
  representative?: string | null;
  biz_type?: string | null;
  extras?: { label: string; value: string; href: string | null }[];
  form?: { enabled: boolean; ask_phone: boolean; ask_company: boolean };
  /** 상담 예약(P2) — 켜져 있으면 «상담 예약» 탭이 보인다. 옛 응답에는 없을 수 있다. */
  booking?: { enabled: boolean; duration_minutes: number };
};

type Props = {
  token: string;
  workspace: PublicWorkspace | null;
  entry: EntryInfo | null;
  /** 이 토큰이 가리키는 방 — 창구 공유 링크는 null, 확인을 마친 개인 링크는 자기 방. */
  conversationId: number | null;
  canWrite: boolean;
  accountRequested: boolean;
  onGone: () => void;
  /** ctx 를 다시 읽는다 — 확인 뒤 주소가 바뀌면 부모가 새 토큰으로 다시 읽어야 한다. */
  onReload: () => void;
};

const TAB_KEYS = ['info', 'chat', 'book', 'mine', 'projects'] as const;
type TabKey = typeof TAB_KEYS[number];
/** 이메일을 확인해야 자기 자리가 열리는 탭 */
const LOCKED_TABS: TabKey[] = ['chat', 'book', 'mine'];

export default function GuestWorkspacePage({
  token, workspace, entry, conversationId, canWrite, accountRequested, onGone, onReload,
}: Props) {
  const { t } = useTranslation('guest');
  const [sp, setSp] = useSearchParams();

  // 탭은 URL 싱크 — 프로젝트 화면과 **같은 규약**(`?tab=`, 기본 탭은 파라미터를 지운다).
  const raw = sp.get('tab');
  // 예약이 꺼진 창구에서 `?tab=book` 으로 들어오면 안내로 떨어진다 — 없는 탭을 그리지 않는다.
  const bookingOn = !!entry?.booking?.enabled;
  const tab: TabKey = (TAB_KEYS as readonly string[]).includes(raw || '') && (raw !== 'book' || bookingOn)
    ? (raw as TabKey) : 'info';
  const go = (k: TabKey) => {
    const n = new URLSearchParams(sp);
    if (k === 'info') n.delete('tab'); else n.set('tab', k);
    setSp(n, { replace: true });
  };

  // 내가 이 워크스페이스를 앱에서 볼 수 있나 — 로그인한 사람에게만 답이 온다(무인증이면 조용히 지나간다).
  //   판정은 서버 `auth-check` 하나이고, 앱 목록이 쓰는 술어를 그대로 부른다.
  const [access, setAccess] = useState<{ canAccess: boolean; appUrl: string | null; editUrl?: string | null } | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await apiFetch(`/api/guest/${token}/auth-check`);
        if (!alive || !r.ok) return;
        const j = await r.json();
        if (j?.success) setAccess(j.data);
      } catch { /* 무인증 방문자는 여기 오지 않는다 */ }
    })();
    return () => { alive = false; };
  }, [token]);

  const [sheet, setSheet] = useState<null | 'register'>(null);
  const [requested, setRequested] = useState(accountRequested);

  // 확인이 끝나면 **개인 링크 주소로** 옮긴다. 그 주소에만 자기 방·«내 문의» 가 있다.
  //   ★ 재확인(토큰 null)이면 옮기지 않고 ctx 만 다시 읽는다 — 토큰은 회전하지 않으므로
  //     그때는 이미 이 브라우저가 자기 주소를 갖고 있거나 메일 링크로 들어온 것이다.
  const onVerified = useCallback((personalToken: string | null) => {
    if (personalToken) window.location.assign(`/g/${personalToken}?tab=${LOCKED_TABS.includes(tab) ? tab : 'chat'}`);
    else onReload();
  }, [onReload, tab]);

  const hasRoom = !!conversationId;
  const { items: members } = useWorkspaceMembers(`/api/guest/${token}/members`);
  const isLocked = !hasRoom && LOCKED_TABS.includes(tab);

  // 같은 창구 링크로 **다시 온** 사람 — 이 브라우저가 자기 개인 토큰을 갖고 있으면 잠긴 탭을 누를 때 그 주소로 옮긴다.
  //   ★ 방이 열리는 것까지 본다: 대화방에서 빠졌거나 막힌 개인 링크(404)로 보내면 «만료» 화면에 갇힌다 — 그때는 확인 칸.
  const [resume, setResume] = useState<{ checking: boolean; token: string | null }>({ checking: false, token: null });
  useEffect(() => {
    if (hasRoom) return;
    const saved = savedGuestToken(token);
    if (!saved || saved === token) return;
    let alive = true;
    setResume({ checking: true, token: null });
    (async () => {
      let ok = false;
      try {
        const r = await fetch(`/api/guest/${saved}`);
        // 회수된 주소는 버린다 — 남겨 두면 올 때마다 헛확인한다
        if (r.status === 404) clearSavedGuestToken(token);
        const j = r.ok ? await r.json() : null;
        ok = !!(j?.success && j.data?.scope === 'workspace' && j.data?.conversation);
      } catch { /* 못 읽으면 확인 칸을 그대로 보인다 */ }
      if (alive) setResume({ checking: false, token: ok ? saved : null });
    })();
    return () => { alive = false; };
  }, [token, hasRoom]);
  useEffect(() => {
    if (isLocked && resume.token) window.location.replace(`/g/${resume.token}?tab=${tab}`);
  }, [isLocked, resume.token, tab]);
  const resuming = isLocked && (resume.checking || !!resume.token);

  const formOn = !!entry?.form?.enabled;
  // 신원 띠 — 확인을 마친 사람에겐 늘(알림 끄기 자리 · 메일의 `?unsub=1` 이 여기로 온다).
  //   확인 전에는 「문의하기」 탭의 문의 폼 위에서만 — 「예약」·「내 문의」 는 탭 안에 확인 칸이 있고,
  //   「안내」 에서는 탭·본문 버튼과 겹쳐 버튼만 쌓여 보였다(2026-12-29 Irene).
  const showBand = hasRoom || (tab === 'chat' && formOn && !resuming);
  // 이 페이지를 고칠 수 있는 사람(서버가 editUrl 을 준 사람)에게만 — 비어 있는 칸을 채우라고 말한다.
  //   한 줄 소개는 일부러 가렸을 수 있어(응답으로는 구별 안 됨) 세지 않는다.
  const ownerMissing = access?.editUrl && entry ? [
    !entry.intro && t('entry.owner.itemIntro', { defaultValue: '소개글' }),
    !(entry.services || []).length && t('entry.owner.itemServices', { defaultValue: '서비스' }),
  ].filter(Boolean) as string[] : [];
  const unlock = (lead: string) => (resuming
    ? <Empty>{t('loading', { defaultValue: '불러오는 중…' })}</Empty>
    : <GuestNotifySection key={`unlock-${tab}`} token={token} onGone={onGone} variant="entry" onVerified={onVerified} unlock={lead} />);
  // 제안받은 건에서 [다른 시간] 을 누르면 예약 탭이 재신청 모드로 열린다.
  const [reschedule, setReschedule] = useState<{ id: number } | null>(null);
  const [mineKey, setMineKey] = useState(0);

  return (
    <Wrap>
      <Head>
        <HeadRow>
          {workspace && <PublicWorkspaceMark workspace={workspace} />}
          <HeadText>
            <Title>{workspace?.name || t('entry.title', { defaultValue: '고객 창구' })}</Title>
            {entry?.tagline && <PublicSubline sub={entry.tagline} />}
          </HeadText>
          {/* 오른쪽 문은 **하나**다 — 앱에서 볼 수 있으면 [앱에서 열기], 아니면 [고객으로 등록].
              둘을 같이 두면 «어느 것이 내 길인지» 를 방문자가 판단해야 한다. */}
          {access?.canAccess && access.appUrl ? (
            <HeadBtn type="button" data-testid="guest-open-app"
              onClick={() => window.location.assign(access.appUrl as string)}>
              {t('login.openInApp', { defaultValue: '앱에서 열기' })}
            </HeadBtn>
          ) : (
            <HeadBtn type="button" data-testid="guest-register" onClick={() => setSheet('register')}>
              {t('login.register', { defaultValue: '고객으로 등록' })}
            </HeadBtn>
          )}
        </HeadRow>
      </Head>

      <TabBar role="tablist" aria-label={t('entry.tabsAria', { defaultValue: '고객 창구 탭' }) as string}>
        <Tab type="button" role="tab" aria-selected={tab === 'info'} $on={tab === 'info'}
          data-testid="guest-tab-info" onClick={() => go('info')}>
          {t('entry.tabInfo', { defaultValue: '안내' })}
        </Tab>
        <Tab type="button" role="tab" aria-selected={tab === 'chat'} $on={tab === 'chat'}
          data-testid="guest-tab-chat" onClick={() => go('chat')}>
          {t('entry.tabChat', { defaultValue: '문의하기' })}
        </Tab>
        {bookingOn && (
          <Tab type="button" role="tab" aria-selected={tab === 'book'} $on={tab === 'book'}
            data-testid="guest-tab-book" onClick={() => { setReschedule(null); go('book'); }}>
            {t('entry.tabBook', { defaultValue: '상담 예약' })}
          </Tab>
        )}
        <Tab type="button" role="tab" aria-selected={tab === 'mine'} $on={tab === 'mine'}
          data-testid="guest-tab-mine" onClick={() => go('mine')}>
          {t('entry.tabMine', { defaultValue: '내 문의' })}
        </Tab>
        <Tab type="button" role="tab" aria-selected={tab === 'projects'} $on={tab === 'projects'}
          data-testid="guest-tab-projects" onClick={() => go('projects')}>
          {t('entry.tabProjects', { defaultValue: '프로젝트' })}
          {!access?.canAccess && <Lock />}
        </Tab>
      </TabBar>

      {/* 신원 띠 — `GuestNotifySection` **그대로**다. 문구만 «이전 대화 이어 보기» 이고 닫기가 없다. */}
      {showBand && (
        <NotifyColumn>
          <GuestNotifySection token={token} onGone={onGone} variant="entry" onVerified={onVerified} />
        </NotifyColumn>
      )}

      {tab === 'info' && (
        <GuestTabPane data-testid="guest-tab-body-info">
          {ownerMissing.length > 0 && (
            <OwnerCard data-testid="entry-owner-guide">
              <OwnerTitle>{t('entry.owner.title', { defaultValue: '고객에게 보이는 우리 회사 페이지예요' })}</OwnerTitle>
              <OwnerText>{t('entry.owner.body', { items: ownerMissing.join(', '), defaultValue: '아직 비어 있어요: {{items}}. 채우면 고객이 문의하기 전에 어떤 회사인지 알 수 있어요.' })}</OwnerText>
              <AskBtn type="button" data-testid="entry-owner-edit"
                onClick={() => window.location.assign(access?.editUrl as string)}>
                {t('entry.owner.edit', { defaultValue: '페이지 꾸미기' })}
              </AskBtn>
              <OwnerNote>{t('entry.owner.note', { defaultValue: '이 안내는 관리자에게만 보여요.' })}</OwnerNote>
            </OwnerCard>
          )}
          {/* [문의하기][상담 예약] 은 바로 위 탭이 한다 — 본문에 또 두지 않는다 */}
          <EntryInfoView entry={entry} bookingOn={bookingOn} hideActions hideEmpty={ownerMissing.length > 0}
            onAsk={() => go('chat')} onBook={() => { setReschedule(null); go('book'); }}
            surface="guest" color={workspace?.color} inquiryUrl={`/api/guest/${token}/inquiries`} workspaceName={workspace?.name || ''} members={members} />
        </GuestTabPane>
      )}

      {tab === 'book' && bookingOn && (
        <GuestBookingPanel
          token={token}
          verified={hasRoom}
          locked={unlock(t('entry.unlockBook', { defaultValue: '이메일을 확인하면 바로 상담 시간을 고를 수 있어요. 예약이 확정되면 이 이메일로 알려 드려요.' }))}
          reschedule={reschedule}
          onDone={() => { setReschedule(null); setMineKey((k) => k + 1); go('mine'); }}
          onCancelReschedule={() => { setReschedule(null); go('mine'); }}
        />
      )}

      {/* 대화 — 방이 있을 때만 그린다. 언마운트로 쓰던 글이 날아가지 않게 `display:none` 으로 접는다
          (프로젝트 화면의 ChatWrap 과 같은 이유). */}
      {hasRoom ? (
        <ChatWrap $on={tab === 'chat'} data-testid="guest-tab-body-chat">
          <GuestChatPanel token={token} canWrite={canWrite} active={tab === 'chat'} column onGone={onGone} />
        </ChatWrap>
      ) : tab === 'chat' && (
        <GuestTabPane data-testid="guest-tab-body-chat">
          {/* ★ 확인 전에도 문의는 남길 수 있다 — 안내 탭 맨 아래와 **같은 폼**(인증 없음). 폼을 끈 워크스페이스만 확인 칸이다. */}
          {resuming || !formOn
            ? unlock(t('entry.unlockChat', { defaultValue: '이메일을 확인하면 이 자리에서 바로 대화로 문의할 수 있어요.' }))
            : (
              <InquiryForm submitUrl={`/api/guest/${token}/inquiries`} workspaceName={workspace?.name || ''}
                services={(entry?.services || []).map((x) => ({ id: x.id, name: x.name }))}
                askPhone={!!entry?.form?.ask_phone} askCompany={!!entry?.form?.ask_company} />
            )}
        </GuestTabPane>
      )}

      {tab === 'mine' && (
        <GuestTabPane data-testid="guest-tab-body-mine">
          {hasRoom ? (
            <>
              {/* 위 = 상태가 있는 것(상담·미팅) · 아래 = 흐름(대화) — §4.4. 없으면 묶음 자체가 안 그려진다. */}
              <GuestBookingList token={token} reloadKey={mineKey}
                onReschedule={(id) => { setReschedule({ id }); go('book'); }} />
              <Label>{t('entry.mineChat', { defaultValue: '대화' })}</Label>
              <MineRow type="button" data-testid="entry-mine-chat" onClick={() => go('chat')}>
                <span>{workspace?.name || t('entry.title', { defaultValue: '고객 창구' })}</span>
                <MineGo>{t('entry.open', { defaultValue: '열기' })}</MineGo>
              </MineRow>
            </>
          ) : (
            unlock(t('entry.unlockMine', { defaultValue: '이메일을 확인하면 나눈 대화와 상담 예약을 여기서 다시 볼 수 있어요.' }))
          )}
        </GuestTabPane>
      )}

      {tab === 'projects' && (
        <GuestTabPane data-testid="guest-tab-body-projects">
          {access?.canAccess && access.appUrl ? (
            <>
              <Notice>{t('entry.projectsOpen', { defaultValue: '이 워크스페이스의 프로젝트를 앱에서 볼 수 있어요.' })}</Notice>
              <AskBtn type="button" data-testid="entry-projects-app"
                onClick={() => window.location.assign(access.appUrl as string)}>
                {t('login.openInApp', { defaultValue: '앱에서 열기' })}
              </AskBtn>
            </>
          ) : (
            <>
              <Notice data-testid="entry-projects-locked">
                <Lock size={14} />{' '}
                {t('entry.projectsLocked', { defaultValue: '초대된 고객 계정으로 로그인하면 프로젝트를 볼 수 있어요.' })}
              </Notice>
              <AskBtn type="button" data-testid="entry-projects-login" onClick={() => setSheet('register')}>
                {t('login.register', { defaultValue: '고객으로 등록' })}
              </AskBtn>
            </>
          )}
        </GuestTabPane>
      )}

      <LoginRequiredSheet
        open={sheet === 'register'}
        onClose={() => setSheet(null)}
        reason="register"
        token={token}
        tab={tab}
        requested={requested}
        onRequested={() => setRequested(true)}
        notInvited={!!access && !access.canAccess}
        onGone={onGone}
      />
    </Wrap>
  );
}

const Notice = styled.div`
  padding:10px 12px;background:#f1f5f9;border-radius:8px;
  font-size:0.75rem;line-height:1.5;color:#64748b;
`;
const OwnerCard = styled.div`
  display:flex;flex-direction:column;gap:8px;padding:16px;
  background:#F0FDFA;border:1px solid #99F6E4;border-radius:12px;
`;
const OwnerTitle = styled.div`font-size:0.9375rem;font-weight:700;color:#0F172A;word-break:keep-all;`;
const OwnerText = styled.div`font-size:0.8125rem;line-height:1.6;color:#334155;word-break:keep-all;overflow-wrap:anywhere;`;
const OwnerNote = styled.div`font-size:0.75rem;color:#64748B;`;
const MineRow = styled.button`
  display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;
  padding:12px 14px;background:#fff;border:1px solid #E2E8F0;border-radius:12px;cursor:pointer;
  font-size:0.875rem;color:#0F172A;text-align:left;
  &:hover{border-color:#14B8A6;}
  &:focus-visible{outline:2px solid #14B8A6;outline-offset:2px;}
`;
const MineGo = styled.span`flex-shrink:0;font-size:0.75rem;font-weight:700;color:#0D9488;`;
// 대화 탭 — 숨길 때도 **언마운트하지 않는다**(쓰던 글 보존). 자리만 접는다.
const ChatWrap = styled.div<{ $on: boolean }>`
  display:${p => (p.$on ? 'flex' : 'none')};
  flex-direction:column;flex:1;min-height:0;
`;
