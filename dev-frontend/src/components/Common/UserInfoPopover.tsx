// 사이클 N+15-E — 발신자 클릭 시 유저 정보 popover.
// 채팅에서 누구의 메시지인지 빠르게 파악 (이메일·직책·회사). 본인도 동일하게 표시.
//
// 데이터 소스:
//   - BusinessMember (워크스페이스 멤버) → User join 으로 name/email/phone/job_title/organization
//   - Client (고객 user) → display_name + company_name
//
// UX:
//   - 클릭 → 패널 오픈 / 배경 클릭 또는 Esc 닫힘
//   - body 로 포털 + 자리는 공용 placeFloating(useFloatingPanel) — 아래가 모자라면 위로, 둘 다 모자라면 높이를 맞춰 안에서 스크롤
//     (2026-11-23, Irene «아이디 누르면 프로필이 아래 잘려» — 예전엔 anchor 아래 +6 고정이라 화면 아래쪽 이름이면 카드가 잘렸다.
//      드로어처럼 transform 이 걸린 조상 안에서는 fixed 가 그 조상 기준이 되어 더 어긋났다 → 포털)
//   - 모바일 (≤640): 화면 중앙 bottom sheet 형태
import { staffFetch } from '../../services/staffFetch';
import { useHasMemberCard } from '../NameCard/NameCardViewDrawer';
import React, { useEffect, useState, useCallback } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { fetchMembers } from '../../services/memberList';
import LetterAvatar from './LetterAvatar';
import EmailLink from '../People/EmailLink';
import { tabStore } from '../../stores/tabStore';
import { onSocket } from '../../services/socket';
import { useAuth } from '../../contexts/AuthContext';
import { openDirectConversation } from '../../services/qtalk';
import { createPortal } from 'react-dom';
import { useFloatingPanel } from './popoverAnchor';

interface OrgUnit { id: number; name: string; name_en?: string | null }
interface MemberRow {
  user_id: number;
  role: string;
  name?: string | null;
  job_title?: string | null;
  organization?: string | null;
  // D1 후속 — 멤버 소속(부서/팀)
  department?: OrgUnit | null;
  team?: OrgUnit | null;
  // 계정이 지워진 멤버 행은 user 가 null 로 온다(2026-12-08 밤 순찰 /business/org — 카드가 null.name 으로 죽었다)
  user: { id: number; name: string; email: string; phone?: string | null; job_title?: string | null; organization?: string | null; avatar_url?: string | null } | null;
}

interface ClientRow {
  id: number;
  user_id: number | null;
  display_name: string | null;
  company_name: string | null;
  job_title?: string | null;
  department?: string | null;
  phone?: string | null;
  invite_email?: string | null;
  user?: { email?: string | null } | null;
}

interface UserInfo {
  scope: 'member' | 'client' | 'unknown';
  name: string;
  email?: string | null;
  phone?: string | null;
  job_title?: string | null;
  organization?: string | null;
  role?: string | null;
  company_name?: string | null;
  avatar_url?: string | null;
  /** scope='client' 일 때 고객 프로필(/sale/:id)로 가기 위한 번호 */
  client_id?: number | null;
  // D1 후속 — 소속(부서/팀)
  department?: OrgUnit | null;
  team?: OrgUnit | null;
  /** 못 찾았고, 고객 목록을 볼 권한이 없어서일 수 있다 */
  denied?: boolean;
}

// 워크스페이스별 캐시 — 첫 열림 시 1회 fetch, 이후 popover 재오픈 빠름
const memberCache = new Map<number, { ts: number; members: MemberRow[]; clients: ClientRow[]; clientsDenied?: boolean }>();
// 프로필이 바뀌면 캐시를 버린다 — 다음에 열 때 새로 읽는다(2026-10-22 사람 카드 동기화)
let cacheWired = false;
function wireCacheInvalidation() {
  if (cacheWired) return;
  cacheWired = true;
  const drop = (p?: { business_id?: number }) => { if (p?.business_id) memberCache.delete(Number(p.business_id)); else memberCache.clear(); };
  ['member:updated', 'client:updated', 'client:new', 'member_role:updated'].forEach((ev) => onSocket<{ business_id?: number }>(ev, drop));
}
const CACHE_TTL = 60 * 1000;

async function fetchAndResolve(businessId: number, userId: number, clientId?: number | null): Promise<UserInfo | null> {
  wireCacheInvalidation();
  const cached = memberCache.get(businessId);
  const fresh = cached && Date.now() - cached.ts < CACHE_TTL;
  let members: MemberRow[] = [];
  let clients: ClientRow[] = [];
  let clientsDenied = false;
  if (fresh && cached) {
    members = cached.members;
    clients = cached.clients;
    clientsDenied = !!cached.clientsDenied;
  } else {
    try {
      const [mRes, cRes] = await Promise.all([
        fetchMembers(businessId),
        staffFetch(businessId, `/api/clients/${businessId}`),
      ]);
      const mJson = await mRes.json().catch(() => null);
      const cJson = await cRes.json().catch(() => null);
      if (mJson?.success) members = mJson.data || [];
      if (cJson?.success) clients = cJson.data || [];
      else clientsDenied = cRes.status === 403;   // Q sale 읽기 권한이 없는 멤버 — 고객 정보는 못 본다
      memberCache.set(businessId, { ts: Date.now(), members, clients, clientsDenied });
    } catch { return null; }
  }
  const member = userId ? members.find((m) => m.user_id === userId) : undefined;
  if (member) {
    return {
      scope: 'member',
      name: member.name || member.user?.name || '',
      email: member.user?.email || null,
      phone: member.user?.phone || null,
      job_title: member.job_title || member.user?.job_title || null,
      organization: member.organization || member.user?.organization || null,
      role: member.role,
      avatar_url: member.user?.avatar_url || null,
      department: member.department || null,
      team: member.team || null,
    };
  }
  // 고객은 계정(user_id)으로도, 고객 번호(clientId — 초대 전·직접 관리 고객은 계정이 없다)로도 찾는다 (2026-12-06)
  const client = (clientId ? clients.find((c) => c.id === clientId) : undefined)
    || (userId ? clients.find((c) => c.user_id === userId) : undefined);
  if (client) {
    return {
      scope: 'client',
      name: client.display_name || '',
      company_name: client.company_name || null,
      client_id: client.id,
      // 멤버와 같은 칸(사람 카드 한 모양 — components/People): 직책·이메일·전화
      job_title: client.job_title || null,
      email: client.user?.email || client.invite_email || null,
      phone: client.phone || null,
    };
  }
  return { scope: 'unknown', name: '', denied: clientsDenied };
}

interface Props {
  open: boolean;
  userId: number;
  businessId: number;
  anchorEl: HTMLElement | null;
  onClose: () => void;
  /** 멤버의 «워크스페이스 기본 명함» 열기 — 있으면 [명함 보기] 를 그린다(드로어는 부르는 쪽이 들고 있다 — 팝오버는 닫히며 사라진다) */
  onOpenCard?: (userId: number) => void;
  /** 계정이 없는 고객(초대 전·직접 관리)은 고객 번호로 찾는다 — userId 는 0 */
  clientId?: number | null;
  /** 못 찾았을 때 «(외부 사용자)» 대신 보일 이름(누른 자리에 보이던 이름) */
  fallbackName?: string | null;
}

const UserInfoPopover: React.FC<Props> = ({ open, userId, businessId, anchorEl, onClose, onOpenCard, clientId, fallbackName }) => {
  const { t, i18n } = useTranslation('qtalk');
  // D1 후속 — 부서/팀 이름 현지화 (en 이면 name_en, 없으면 name fallback)
  const orgName = (u?: OrgUnit | null) => u ? ((i18n.language?.startsWith('en') && u.name_en) ? u.name_en : u.name) : '';
  const [info, setInfo] = useState<UserInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [dmBusy, setDmBusy] = useState(false);
  const [dmError, setDmError] = useState<string | null>(null);
  const { user: me } = useAuth();
  // 1:1 메시지 — 멤버가 다른 멤버에게만(고객은 기존 고객 대화방 · 서버 POST /direct 와 같은 선)
  const canDm = ['owner', 'admin', 'member'].includes(String(me?.business_role || '')) && Number(me?.id) !== Number(userId);
  const startDm = async () => {
    if (dmBusy) return;
    setDmBusy(true); setDmError(null);
    try {
      const conv = await openDirectConversation(businessId, userId);
      tabStore.openInNewTab(`/talk?conv=${conv.id}`);
      onClose();
    } catch {
      setDmError(t('userInfo.dmFailed', '1:1 대화를 열지 못했어요') as string);
    } finally { setDmBusy(false); }
  };
  // 폰(≤640)은 CSS 가 바닥 시트로 그린다 — 앵커 자리를 쓰지 않는다
  const isPhone = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 640px)').matches;
  const { ref: popoverRef, style: floatStyle } = useFloatingPanel<HTMLDivElement>(open && !isPhone ? anchorEl ?? null : null, {
    align: 'start', gap: 6, zIndex: 2001, onDismiss: onClose,
  });
  const hasCard = useHasMemberCard(businessId, userId, open && !!onOpenCard && info?.scope === 'member');

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setInfo(null);
    fetchAndResolve(businessId, userId, clientId).then((r) => {
      if (cancelled) return;
      setInfo(r);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [open, userId, businessId, clientId]);

  const handleOutside = useCallback((e: MouseEvent) => {
    if (!popoverRef.current) return;
    if (popoverRef.current.contains(e.target as Node)) return;
    if (anchorEl && anchorEl.contains(e.target as Node)) return;
    onClose();
  }, [anchorEl, onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, handleOutside, onClose]);

  if (!open) return null;

  const popStyle = isPhone || !anchorEl ? undefined : floatStyle;

  return createPortal(
    <Backdrop>
      <Popover ref={popoverRef} role="dialog" aria-modal="true" style={popStyle}>
        {loading ? (
          <LoadingRow>
            <SkeletonAvatar />
            <div style={{ flex: 1 }}>
              <SkeletonLine $w="60%" />
              <SkeletonLine $w="40%" $sub />
            </div>
          </LoadingRow>
        ) : info ? (
          (() => {
          const displayName = info.name
            || fallbackName
            || (info.scope === 'unknown'
              ? t('userInfo.externalUser', '(외부 사용자)')
              : t('userInfo.noName', '(이름 없음)'));
          return (
          <>
            <HeaderRow>
              <LetterAvatar name={displayName} size={48} />
              <NameBlock>
                <Name>{displayName}</Name>
                {info.scope === 'member' && info.role && <RoleTag>{info.role === 'owner' ? t('userInfo.owner', '오너') : t('userInfo.member', '멤버')}</RoleTag>}
                {info.scope === 'client' && <RoleTag $client>{t('userInfo.client', '고객')}</RoleTag>}
              </NameBlock>
            </HeaderRow>
            <FieldList>
              {info.email && (
                <Field>
                  <FieldLabel>{t('userInfo.email', '이메일')}</FieldLabel>
                  <FieldValue><EmailLink email={info.email} /></FieldValue>
                </Field>
              )}
              {info.job_title && (
                <Field>
                  <FieldLabel>{t('userInfo.jobTitle', '직책')}</FieldLabel>
                  <FieldValue>{info.job_title}</FieldValue>
                </Field>
              )}
              {info.organization && (
                <Field>
                  <FieldLabel>{t('userInfo.organization', '소속')}</FieldLabel>
                  <FieldValue>{info.organization}</FieldValue>
                </Field>
              )}
              {/* D1 후속 — 부서·팀 소속 (구조화된 조직) */}
              {[orgName(info.department), orgName(info.team)].filter(Boolean).length > 0 && (
                <Field>
                  <FieldLabel>{t('userInfo.affiliation', '부서·팀')}</FieldLabel>
                  <FieldValue>{[orgName(info.department), orgName(info.team)].filter(Boolean).join(' · ')}</FieldValue>
                </Field>
              )}
              {info.company_name && (
                <Field>
                  <FieldLabel>{t('userInfo.company', '회사')}</FieldLabel>
                  <FieldValue>{info.company_name}</FieldValue>
                </Field>
              )}
              {info.phone && (
                <Field>
                  <FieldLabel>{t('userInfo.phone', '전화')}</FieldLabel>
                  <FieldValue>{info.phone}</FieldValue>
                </Field>
              )}
              {!info.email && !info.job_title && !info.organization && !info.company_name && !info.phone
                && !info.department && !info.team && (
                <NoInfo>{info.scope === 'unknown' && info.denied
                  ? t('userInfo.noAccess', '이 사람의 정보를 볼 권한이 없어요')
                  : t('userInfo.noInfo', '추가 정보가 없습니다')}</NoInfo>
              )}
            </FieldList>
            {/* ★ 프로필로 가는 문 (Irene: "채팅에서 고객이나 멤버 아이콘 누르면 프로필로 가야지
                고객프로필이랑 멤버 프로필"). 여태 이 팝오버가 막다른 길이었다 — 이름·이메일까지만
                보여주고 그 사람에 대해 더 보려면 어디로 가야 하는지 알려주지 않았다.
                ▸ 고객  → /sale/:clientId (Q sale 고객 상세 = 고객 프로필)
                ▸ 멤버  → /business/members?member=:userId (기존 멤버 상세 드로어)
                둘 다 **새 탭**으로 연다 — 대화 중에 눌렀는데 보던 대화가 사라지면 안 된다
                (CLAUDE.md "하던 일 위에 얹히는 진입점은 새 탭"). */}
            {(info.scope === 'client' ? !!info.client_id : info.scope === 'member') && (
              <ProfileLinkBtn
                type="button"
                data-testid="userinfo-open-profile"
                onClick={() => {
                  const path = info.scope === 'client'
                    ? `/sale/${info.client_id}`
                    : `/business/members?member=${userId}`;
                  tabStore.openInNewTab(path);
                  onClose();
                }}
              >
                {info.scope === 'client'
                  ? t('userInfo.openClientProfile', '고객 프로필 열기')
                  : t('userInfo.openMemberProfile', '멤버 프로필 열기')}
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><polyline points="9 18 15 12 9 6" /></svg>
              </ProfileLinkBtn>
            )}
            {/* 1:1 메시지(2026-11-16 Irene «아이디 클릭하면 이메일, 1:1 메시지 보내기 그리고 명함보기») — 둘만의 방이 있으면 그 방 */}
            {info.scope === 'member' && canDm && (
              <ProfileLinkBtn type="button" data-testid="userinfo-direct-message" onClick={startDm} disabled={dmBusy}>
                {t('userInfo.directMessage', '1:1 메시지')}
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><polyline points="9 18 15 12 9 6" /></svg>
              </ProfileLinkBtn>
            )}
            {dmError && <NoInfo role="alert">{dmError}</NoInfo>}
            {/* 워크스페이스 기본 명함(docs/NAME_CARD_V2_DESIGN.md 결정 3) — 있을 때만 */}
            {hasCard && onOpenCard && (
              <ProfileLinkBtn type="button" data-testid="userinfo-open-card" onClick={() => { onOpenCard(userId); onClose(); }}>
                {t('userInfo.openCard', '명함 보기')}
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><polyline points="9 18 15 12 9 6" /></svg>
              </ProfileLinkBtn>
            )}
          </>
          );
          })()
        ) : (
          <NoInfo>{t('userInfo.notFound', '정보를 불러올 수 없습니다')}</NoInfo>
        )}
      </Popover>
    </Backdrop>,
    document.body,
  );
};

export default UserInfoPopover;

// 모바일에서만 backdrop 활성 — 데스크탑은 popover 자체가 absolute 라 backdrop 안 보이게.
const Backdrop = styled.div`
  position: fixed; inset: 0; z-index: 2000;
  background: transparent;
  @media (max-width: 640px) {
    background: rgba(15, 23, 42, 0.35);
  }
`;

const Popover = styled.div`
  max-height: calc(100vh - 40px);
  overflow-y: auto;
  position: fixed;
  z-index: 2001;
  width: 280px;
  background: #FFFFFF;
  border: 1px solid #E2E8F0;
  border-radius: 12px;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14);
  padding: 14px 16px;
  animation: pq-userinfo-in 0.15s ease-out;
  @keyframes pq-userinfo-in {
    from { opacity: 0; transform: translateY(-4px); }
    to { opacity: 1; transform: translateY(0); }
  }
  /* 모바일: 화면 하단 시트 */
  @media (max-width: 640px) {
    top: auto !important;
    left: 0 !important;
    bottom: 0;
    width: 100%;
    border-radius: 16px 16px 0 0;
    padding: 18px 20px max(20px, var(--pq-safe-bottom, 0px));
  }
`;

const HeaderRow = styled.div`
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 12px;
`;
const NameBlock = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
`;
const Name = styled.div`
  font-size: 0.9375rem;
  font-weight: 700;
  color: #0F172A;
`;
const RoleTag = styled.span<{ $client?: boolean }>`
  display: inline-block;
  padding: 1px 8px;
  background: ${(p) => (p.$client ? 'rgba(244,63,94,0.10)' : '#F0FDFA')};
  color: ${(p) => (p.$client ? '#BE123C' : '#0F766E')};
  font-size: 0.625rem;
  font-weight: 700;
  border-radius: 8px;
  width: fit-content;
`;
const FieldList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`;
const Field = styled.div`
  display: flex;
  gap: 10px;
  font-size: 0.75rem;
`;
const FieldLabel = styled.div`
  min-width: 60px;
  color: #94A3B8;
  font-weight: 500;
`;
const FieldValue = styled.div`
  color: #0F172A;
  word-break: break-all;
  a { color: #0D9488; text-decoration: none; }
  a:hover { text-decoration: underline; }
`;
const ProfileLinkBtn = styled.button`
  margin-top: 12px;
  width: 100%;
  min-height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  background: #FFFFFF;
  color: #0F766E;
  font-size: 0.75rem;
  font-weight: 700;
  cursor: pointer;
  &:hover { background: #F8FAFC; }
  @media (max-width: 640px) { min-height: 44px; }
`;
const NoInfo = styled.div`
  font-size: 0.75rem;
  color: #94A3B8;
  text-align: center;
  padding: 12px 0;
`;
const LoadingRow = styled.div`
  display: flex;
  gap: 12px;
  align-items: center;
`;
const SkeletonAvatar = styled.div`
  width: 48px; height: 48px; border-radius: 13px;
  background: #F1F5F9;
  animation: pq-skel 1.4s ease-in-out infinite;
  @keyframes pq-skel { 0%,100%{opacity:1} 50%{opacity:0.5} }
`;
const SkeletonLine = styled.div<{ $w: string; $sub?: boolean }>`
  width: ${(p) => p.$w};
  height: ${(p) => p.$sub ? '8px' : '12px'};
  background: #F1F5F9;
  border-radius: 4px;
  margin-top: 6px;
  animation: pq-skel 1.4s ease-in-out infinite;
`;
