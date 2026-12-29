// «시작하기» /welcome — 워크스페이스 0개 계정의 착지 · 두 번째 워크스페이스 만들기 (2026-11-06)
//   설계 docs/SIGNUP_START_JOIN_DESIGN.md §3 (Fable DESIGN-READY). Irene: *"우린 무료가 아닌데 모르는 새 그냥 만들어지면
//   안되잖아. 워크스페이스를 만들건지 다른 초대에 대응할건지 다른 워크스페이스 초대받은 걸 표시해야지."*
//   순서(2026-12-29 · docs/FIRST_DAY_DESIGN.md §2): 받은 초대가 있으면 초대가 맨 위 · 없으면 새로 만들기가 맨 위(체험 문장은 단추 바로 위에 늘 보인다) ·
//   참여 신청(도메인 추천·참여 코드)은 한 줄로 접는다. 가입 7명 중 4명이 만들기를 못 하고 여기서 떠났다.
//   들어가기·만들기 뒤에는 문서 이동 — 모드 판정(탭 셸 진입)이 워크스페이스 수를 다시 보게 한다.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { startNextOf } from '../../utils/welcomeGate';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { useAuth, apiFetch } from '../../contexts/AuthContext';
import { landOnWorkspace } from '../../services/workspaceSync';
import TrialPlanPicker, { DEFAULT_TRIAL_PLAN, parseTrialPlan, type TrialPlanCode } from '../../components/Auth/TrialPlanPicker';
import { formatDay } from '../../utils/dateFormat';
import { onSocket } from '../../services/socket';
import { SURVEY_AUTO_OPEN_KEY } from '../../components/Common/SignupSurveyCard';
import {
  getJoinSuggestions, lookupJoinCode, requestJoin, getMyJoinRequests, cancelJoinRequest, JoinApiError,
  type JoinWorkspaceCard,
} from '../../services/join';
import { isEnterAction } from '../../utils/imeKey';
import PlanQSelect from '../../components/Common/PlanQSelect';
import { purchaseCopyKeys } from '../../utils/purchase';
import { isNativeApp } from '../../services/native';
import { INDUSTRY_CODES } from '../../config/industries';
import { readReferralCode, clearReferralCode, normalizeReferralCode } from '../../utils/referralCode';
import StuckHelp from '../../components/Common/StuckHelp';
import { recordOnboarding } from '../../services/onboardingEvents';
import { Page, TopBar, Brand, TopBtn } from './welcomeShell';

// 새 워크스페이스 시간대 = 만드는 사람 브라우저 시간대(2026-12-08 외국인 사용성 — 전엔 늘 Asia/Seoul 이라
//   해외 팀의 알림·근태·주간회고가 서울 시각으로 돌았다). 못 읽으면 보내지 않는다(서버 기본값).
function browserTimeZone(): string | undefined {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; } catch { return undefined; }
}

interface InviteRow {
  type: 'workspace_member' | 'workspace_client' | 'project_client';
  id: number;
  business_id: number;
  workspace_name: string | null;
  workspace_logo_url: string | null;
  inviter_name: string | null;
  invited_at: string | null;
  expires_at: string;
  expired: boolean;
  role: 'member' | 'admin' | 'client';
  invitee_role?: 'client' | 'partner';
  project_name?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const WelcomePage: React.FC = () => {
  const { t } = useTranslation(['welcome', 'auth']);
  const { user, logout } = useAuth();
  const location = useLocation();
  const qs = new URLSearchParams(location.search);
  const fromSwitcher = qs.get('from') === 'switcher';
  // 시작 목적지(무료 «내 업무 점검» 입구에서 가입) — 만든 뒤 그리로(목록 밖이면 null, utils/welcomeGate)
  const startNext = startNextOf(location.search);
  const hasWorkspace = (user?.workspaces || []).length > 0;
  const verified = !!user?.email_verified_at;

  // (a) 받은 초대
  const [invites, setInvites] = useState<InviteRow[] | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [rowState, setRowState] = useState<Record<string, { busy?: boolean; err?: string }>>({});
  const loadInvites = useCallback(async () => {
    try {
      const r = await apiFetch('/api/me/invites');
      const j = await r.json();
      if (!r.ok || !j?.success) throw new Error('load');
      setInvites(j.data?.invites || []);
      setLoadErr(false);
    } catch { setLoadErr(true); }
  }, []);
  useEffect(() => { if (verified) void loadInvites(); }, [verified, loadInvites]);
  // 다시 보기 — 탭 복귀·초대 알림 도착(다른 창에서 초대가 오거나 수락된 경우)
  useEffect(() => {
    if (!verified) return;
    const onVis = () => { if (document.visibilityState === 'visible') void loadInvites(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onVis);
    const off = onSocket<{ event_kind?: string }>('notification:new', (n) => { if (!n || n.event_kind === 'invite') void loadInvites(); });
    return () => { document.removeEventListener('visibilitychange', onVis); window.removeEventListener('focus', onVis); off(); };
  }, [verified, loadInvites]);

  // 첫날 기록 — 이 화면에서 무엇을 보고 골랐나(docs/FIRST_DAY_DESIGN.md §8). 글·이름은 싣지 않는다.
  const viewed = useRef(false);
  const listReady = !verified || !!invites || loadErr;
  const liveInvites = (invites || []).filter((r) => !r.expired);
  useEffect(() => {
    if (viewed.current || !listReady || hasWorkspace) return;
    viewed.current = true;
    recordOnboarding('welcome_view', { invites: liveInvites.length, verified });
  }, [listReady, hasWorkspace, liveInvites.length, verified]);
  const started = useRef(false);
  const markCreateStart = () => { if (!started.current) { started.current = true; recordOnboarding('welcome_choice', { choice: 'create', step: 'start' }); } };

  const enter = async (row: InviteRow) => {
    recordOnboarding('welcome_choice', { choice: 'invite', step: 'submit' });
    const k = `${row.type}:${row.id}`;
    setRowState((s) => ({ ...s, [k]: { busy: true } }));
    try {
      const r = await apiFetch(`/api/me/invites/${row.type}/${row.id}/accept`, { method: 'POST' });
      const j = await r.json().catch(() => ({}));
      // 멤버 자리(422) · 고객 정원(409 clients_quota_exceeded — 입장 게이트) 둘 다 «자리가 없다»
      if (r.status === 422 || j?.message === 'clients_quota_exceeded') {
        setRowState((s) => ({ ...s, [k]: { err: t('invites.quota', { workspace: row.workspace_name || '' }) as string } }));
        return;
      }
      if (r.status === 410) { void loadInvites(); setRowState((s) => ({ ...s, [k]: {} })); return; }
      if (!r.ok || !j?.success) throw new Error('accept');
      const to = typeof j.data?.redirect === 'string' && j.data.redirect.startsWith('/') ? j.data.redirect : '/dashboard';
      if (user) landOnWorkspace(user.id, j.data?.business_id);
      window.location.assign(to);
    } catch {
      setRowState((s) => ({ ...s, [k]: { err: t('invites.failed') as string } }));
    }
  };

  // 인증 메일 다시 보내기
  const [verifyMsg, setVerifyMsg] = useState<string>('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const resend = async () => {
    setVerifyBusy(true);
    try {
      const r = await apiFetch('/api/auth/resend-verify-email', { method: 'POST' });
      setVerifyMsg(r.status === 429 ? t('verify.tooMany') as string : r.ok ? t('verify.sent') as string : t('verify.failed') as string);
    } catch { setVerifyMsg(t('verify.failed') as string); }
    finally { setVerifyBusy(false); }
  };

  // (b) 참여 신청 — 회사 메일 도메인 추천 · 참여 코드 · 내가 보낸 신청
  const [sugg, setSugg] = useState<{ domains: string[]; workspaces: JoinWorkspaceCard[] } | null>(null);
  const [mine, setMine] = useState<JoinWorkspaceCard[]>([]);
  const [code, setCode] = useState('');
  const [found, setFound] = useState<JoinWorkspaceCard | null>(null);
  const [joinMsg, setJoinMsg] = useState('');
  const [joinBusy, setJoinBusy] = useState<number | null>(null);
  const loadJoin = useCallback(async () => {
    try { setSugg(await getJoinSuggestions()); } catch { setSugg({ domains: [], workspaces: [] }); }
    try { setMine(await getMyJoinRequests()); } catch { setMine([]); }
  }, []);
  useEffect(() => { if (verified) void loadJoin(); }, [verified, loadJoin]);
  useEffect(() => {
    if (!verified) return undefined;
    // 승인·거절 신호 — 승인이면 들어간다(다른 화면에서 고른 것이 아니면)
    const off = onSocket<{ status?: string }>('join_request:decided', (p) => {
      if (p?.status === 'approved' && !fromSwitcher) { window.location.assign('/dashboard'); return; }
      void loadJoin(); setFound(null);
    });
    const onVis = () => { if (document.visibilityState === 'visible') void loadJoin(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { off(); document.removeEventListener('visibilitychange', onVis); };
  }, [verified, fromSwitcher, loadJoin]);
  const findCode = async () => {
    setJoinMsg(''); setFound(null);
    if (!code.trim()) return;
    try { setFound(await lookupJoinCode(code.trim())); }
    catch (e) { setJoinMsg((e instanceof JoinApiError && e.status === 429 ? t('join.tooMany') : t('join.codeNotFound')) as string); }
  };
  const sendJoin = async (w: JoinWorkspaceCard, source: 'domain' | 'code') => {
    setJoinBusy(w.business_id); setJoinMsg('');
    recordOnboarding('welcome_choice', { choice: 'join', step: 'submit' });
    try {
      await requestJoin({ business_id: w.business_id, source, ...(source === 'code' ? { code: code.trim() } : {}) });
      if (source === 'code') { try { setFound(await lookupJoinCode(code.trim())); } catch { setFound(null); } }
      await loadJoin();
    } catch (e) {
      setJoinMsg((e instanceof JoinApiError && e.status === 429 ? t('join.tooMany') : t('join.failed')) as string);
      await loadJoin();
    } finally { setJoinBusy(null); }
  };
  const cancelJoin = async (id: number) => {
    setJoinMsg('');
    try { await cancelJoinRequest(id); } catch { /* 다시 읽으면 상태가 보인다 */ }
    if (found) { try { setFound(await lookupJoinCode(code.trim())); } catch { setFound(null); } }
    await loadJoin();
  };
  const reqStatusText = (w: JoinWorkspaceCard): string | null => {
    const r = w.request;
    if (w.already_member) return t('join.alreadyMember') as string;
    if (!r) return null;
    if (r.status === 'pending') return t('join.pending') as string;
    if (r.status === 'approved') return t('join.approved') as string;
    if (r.status === 'expired') return t('join.expired') as string;
    if (r.status === 'rejected') return (r.retry_after ? t('join.rejected', { date: formatDay(r.retry_after) }) : t('join.rejectedNow')) as string;
    return null;
  };
  const canRequest = (w: JoinWorkspaceCard) => !w.already_member && (!w.request || w.request.status === 'expired' || w.request.status === 'canceled' || (w.request.status === 'rejected' && !w.request.retry_after));
  const renderJoinRow = (w: JoinWorkspaceCard, source: 'domain' | 'code') => (
    <InviteItem key={`${source}:${w.business_id}`} $expired={false} data-testid="welcome-join-row">
      <InviteMain>
        <InviteName>{w.brand_name}</InviteName>
        {reqStatusText(w) && <InviteMeta><span>{reqStatusText(w)}</span></InviteMeta>}
        {w.request?.status === 'rejected' && w.request.decision_note && <InviteMeta><span>{t('join.note', { note: w.request.decision_note })}</span></InviteMeta>}
      </InviteMain>
      {w.request?.status === 'pending' && (
        <SecondaryBtn type="button" onClick={() => { void cancelJoin(w.request!.id); }} data-testid="welcome-join-cancel">{t('join.cancel')}</SecondaryBtn>
      )}
      {canRequest(w) && (
        <PrimaryBtn type="button" disabled={joinBusy === w.business_id} onClick={() => { void sendJoin(w, source); }} data-testid="welcome-join-request">
          {t('join.request')}
        </PrimaryBtn>
      )}
    </InviteItem>
  );
  // 내가 보낸 신청 중 추천·코드 결과에 안 보이는 것(예: 코드로 신청한 곳)
  const shownIds = new Set([...(sugg?.workspaces || []).map((w) => w.business_id), ...(found ? [found.business_id] : [])]);
  const otherMine = mine.filter((w) => !shownIds.has(w.business_id));

  // (c) 새로 만들기
  // 상호·업종 필수 · 사업자등록번호 선택 — App Store 3.1.1 «사업자에게만 판매»(2026-11-16, Fable 판단 B안). 서버 validateWorkspaceInput 이 다시 거른다.
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('');
  const [taxId, setTaxId] = useState('');
  const [plan, setPlan] = useState<TrialPlanCode>(() => parseTrialPlan(qs.get('plan')) || DEFAULT_TRIAL_PLAN);
  // 추천 코드 — /r/<code> 로 왔으면 미리 채운다. 혜택 판정은 서버(services/referral) 한 곳.
  const [refCode, setRefCode] = useState<string>(() => readReferralCode());
  const fromReferralLink = useState<boolean>(() => !!readReferralCode())[0];
  // 꼭 필요한 것만 보이고 나머지는 접는다 — 주소로 요금제·추천 코드가 왔으면 편 채로
  const [planOpen, setPlanOpen] = useState<boolean>(() => !!parseTrialPlan(qs.get('plan')));
  const [moreOpen, setMoreOpen] = useState<boolean>(() => !!readReferralCode());
  const [joinOpen, setJoinOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState('');
  const create = async () => {
    if (creating) return;
    if (!name.trim()) { setCreateErr(t('create.nameRequired') as string); return; }
    if (!industry) { setCreateErr(t('create.industryRequired') as string); return; }
    setCreating(true); setCreateErr('');
    recordOnboarding('welcome_choice', { choice: 'create', step: 'submit' });
    try {
      const lang = (user?.language === 'en') ? 'en' : 'ko';
      const r = await apiFetch('/api/businesses', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brand_name: name.trim(), industry, tax_id: taxId.trim() || undefined, plan_code: plan, default_language: lang, timezone: browserTimeZone(), referral_code: (!hasWorkspace && normalizeReferralCode(refCode)) || undefined }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.status === 400 && j?.message === 'tax_id_invalid') { setCreateErr(t('create.taxIdInvalid') as string); setCreating(false); return; }
      if (r.status === 400 && j?.message === 'industry_required') { setCreateErr(t('create.industryRequired') as string); setCreating(false); return; }
      if (r.status === 400 && j?.message === 'referral_code_not_found') { setCreateErr(t('create.referralNotFound', '없는 추천 코드예요. 코드를 확인하거나 칸을 비워 주세요.') as string); setCreating(false); return; }
      if (!r.ok || !j?.success) throw new Error(j?.message || 'create');
      clearReferralCode();
      // 첫 워크스페이스면 대시보드에서 시작 설문을 한 번 저절로 연다(SignupSurveyCard — 자격은 서버가 다시 본다)
      if (!hasWorkspace) { try { sessionStorage.setItem(SURVEY_AUTO_OPEN_KEY, '1'); } catch { /* 못 남기면 카드로만 */ } }
      if (user) landOnWorkspace(user.id, j.data?.id);
      window.location.assign(startNext || '/dashboard');
    } catch {
      setCreateErr(t('create.failed') as string);
      setCreating(false);
    }
  };

  const roleText = (r: InviteRow) => r.role === 'admin' ? t('invites.roleAdmin') : r.role === 'client' ? t(r.invitee_role === 'partner' ? 'invites.rolePartner' : 'invites.roleClient') : t('invites.roleMember');
  const daysLeft = (r: InviteRow) => Math.max(0, Math.ceil((new Date(r.expires_at).getTime() - Date.now()) / DAY_MS));

  const native = isNativeApp();
  // 회사 메일로 열려 있는 곳이 있거나 이미 신청했으면 접지 않는다
  const showJoin = joinOpen || (sugg?.workspaces || []).length > 0 || mine.length > 0;
  const invitesCard = verified && (loadErr || (invites || []).length > 0) && (
          <Card data-testid="welcome-invites">
            <CardTitle>{t('invites.title')}</CardTitle>
            {loadErr && <ErrText>{t('invites.loadFailed')}</ErrText>}
            {(invites || []).map((r) => {
              const k = `${r.type}:${r.id}`;
              const st = rowState[k] || {};
              return (
                <InviteItem key={k} $expired={r.expired} data-testid="welcome-invite-row">
                  <InviteMain>
                    <InviteName>{r.workspace_name}</InviteName>
                    <InviteMeta>
                      <RoleChip>{roleText(r)}</RoleChip>
                      {r.project_name && <span>{t('invites.project', { name: r.project_name })}</span>}
                      {r.inviter_name && <span>{t('invites.by', { name: r.inviter_name })}</span>}
                      {r.invited_at && <span>{formatDay(r.invited_at)}</span>}
                      {r.expired ? <span>{t('invites.expired')}</span> : <span>{t('invites.daysLeft', { n: daysLeft(r) })}</span>}
                    </InviteMeta>
                    {st.err && <ErrText>{st.err}</ErrText>}
                  </InviteMain>
                  {!r.expired && (
                    <PrimaryBtn type="button" disabled={!!st.busy} onClick={() => { void enter(r); }} data-testid="welcome-invite-enter">
                      {t('invites.enter')}
                    </PrimaryBtn>
                  )}
                </InviteItem>
              );
            })}
          </Card>
        );
  const joinCard = (
        <Card data-testid="welcome-join">
          <CardTitle>{t('join.title')}</CardTitle>
          {!verified && <Empty>{t('join.needVerify')}</Empty>}
          {verified && sugg && (
            <>
              {sugg.domains.length > 0 && <Hint>{t('join.domainHint', { domain: sugg.domains.join(', @') })}</Hint>}
              {sugg.workspaces.length === 0 && sugg.domains.length > 0 && <Empty>{t('join.noDomain')}</Empty>}
              {sugg.workspaces.map((w) => renderJoinRow(w, 'domain'))}
            </>
          )}
          {verified && otherMine.length > 0 && (
            <>
              <Hint>{t('join.myRequests')}</Hint>
              {otherMine.map((w) => renderJoinRow(w, 'code'))}
            </>
          )}
          {verified && (
            <>
              <Hint>{t('join.codeLabel')}</Hint>
              <CodeRow>
                <NameInput
                  value={code}
                  maxLength={12}
                  placeholder={t('join.codePlaceholder') as string}
                  onChange={(e) => { setCode(e.target.value); setJoinMsg(''); }}
                  onKeyDown={(e) => { if (isEnterAction(e)) { e.preventDefault(); void findCode(); } }}
                  data-testid="welcome-join-code"
                  autoCapitalize="characters"
                  autoComplete="off"
                />
                <SecondaryBtn type="button" onClick={() => { void findCode(); }} data-testid="welcome-join-find">{t('join.codeFind')}</SecondaryBtn>
              </CodeRow>
              {found && renderJoinRow(found, 'code')}
            </>
          )}
          {joinMsg && <ErrText>{joinMsg}</ErrText>}
          {/* 초대받은 메일이 따로 있는데 다른 메일(개인 gmail 등)로 들어온 경우 — 2026-12-15 운영 사고. 지금 어느 메일로
              로그인했는지 보여 주고 바꿔 들어갈 문을 둔다(다른 계정의 존재는 알리지 않는다 — 자기 이메일만). */}
          {verified && !loadErr && invites && !invites.some((r) => !r.expired) && (
            <OtherEmailLine data-testid="welcome-other-email">
              <span>{t('invites.otherEmail', { email: user?.email || '' })}</span>
              <SecondaryBtn type="button" onClick={() => { void logout(); }} data-testid="welcome-other-email-login">
                {t('invites.otherEmailBtn')}
              </SecondaryBtn>
            </OtherEmailLine>
          )}
        </Card>
  );
  /* App Store 3.1.3(f) — 앱에서는 워크스페이스를 만들지 않는다(체험·요금 표면이 따라온다). 초대·참여만.
            워크스페이스는 조직 관리자가 웹에서 만든다 — 2026-11-29 Fable 판정 가) */
  const nativeCard = (
          <Card data-testid="welcome-native-none">
            <Empty>{t('create.nativeNone')}</Empty>
          </Card>
  );
  const more = (<>
          <FieldLabel htmlFor="welcome-create-taxid">{t('create.taxIdLabel')}</FieldLabel>
          <NameInput
            id="welcome-create-taxid"
            value={taxId}
            maxLength={50}
            inputMode="text"
            placeholder={t('create.taxIdPlaceholder') as string}
            onChange={(e) => { setTaxId(e.target.value); setCreateErr(''); }}
            data-testid="welcome-create-taxid"
            autoComplete="off"
          />
          {/* 추천 혜택은 처음 워크스페이스를 만드는 사람만(서버 «새 고객» 판정) — 이미 가진 사람에게는 칸을 안 보인다 */}
          {!hasWorkspace && (<>
          <FieldLabel htmlFor="welcome-create-referral">{t('create.referralLabel', '추천 코드 (선택)')}</FieldLabel>
          <NameInput
            id="welcome-create-referral"
            value={refCode}
            maxLength={16}
            placeholder={t('create.referralPlaceholder', '받은 추천 링크의 코드 8자리') as string}
            onChange={(e) => { setRefCode(normalizeReferralCode(e.target.value)); setCreateErr(''); }}
            data-testid="welcome-create-referral"
            autoCapitalize="characters"
            autoComplete="off"
          />
          {(fromReferralLink || refCode.length >= 6) && (
            <Hint data-testid="welcome-referral-hint">{t('create.referralHint', '추천 코드가 확인되면 첫 결제 때 1개월을 무료로 더 드려요.')}</Hint>
          )}
          </>)}
  </>);
  const createCard = (
        <Card data-testid="welcome-create">
          <CardTitle>{t('create.title')}</CardTitle>
          <Hint data-testid="welcome-biz-notice">{t('create.bizNotice')}</Hint>
          <FieldLabel htmlFor="welcome-create-name">{t('create.nameLabel')} <Req>*</Req></FieldLabel>
          <NameInput
            id="welcome-create-name"
            value={name}
            maxLength={60}
            placeholder={t('create.namePlaceholder') as string}
            onChange={(e) => { setName(e.target.value); setCreateErr(''); markCreateStart(); }}
            data-testid="welcome-create-name"
            autoComplete="organization"
            aria-required="true"
          />
          <FieldLabel as="div">{t('create.industryLabel')} <Req>*</Req></FieldLabel>
          <div data-testid="welcome-create-industry">
            <PlanQSelect
              value={industry ? { value: industry, label: t(`industries.${industry}`) as string } : null}
              onChange={(opt) => { setIndustry(String((opt as { value: string } | null)?.value ?? '')); setCreateErr(''); }}
              options={INDUSTRY_CODES.map((c) => ({ value: c, label: t(`industries.${c}`) as string }))}
              placeholder={t('create.industryPlaceholder') as string}
              aria-label={t('create.industryLabel') as string}
              isDisabled={creating}
              isSearchable={false}
            />
          </div>
          {moreOpen ? more : (
            <FoldBtn type="button" onClick={() => setMoreOpen(true)} data-testid="welcome-more">{t(hasWorkspace ? 'create.moreTax' : 'create.more')}</FoldBtn>
          )}
          {planOpen ? <PickerGap><TrialPlanPicker value={plan} onChange={setPlan} disabled={creating} /></PickerGap> : (
            <PlanLine data-testid="welcome-plan-line">
              <span>{t('create.planLine', { plan: t(`auth:trialPlan.${plan === 'starter' ? 'solo' : plan === 'pro' ? 'bigTeam' : 'team'}.label`), days: plan === 'starter' ? 14 : 30 /* TrialPlanPicker 안내·서버 TRIAL_DAYS_BY_PLAN 과 같은 숫자 */ })}</span>
              <FoldBtn type="button" onClick={() => setPlanOpen(true)} data-testid="welcome-plan-change">{t('create.planChange')}</FoldBtn>
            </PlanLine>
          )}
          <Notice data-testid="welcome-trial-notice">{t(purchaseCopyKeys('create.trialNotice'))}</Notice>
          {createErr && <ErrText>{createErr}</ErrText>}
          <CreateRow>
            <PrimaryBtn type="button" disabled={creating} onClick={() => { void create(); }} data-testid="welcome-create-submit">
              {creating ? t('create.submitting') : t('create.submit')}
            </PrimaryBtn>
          </CreateRow>
        </Card>
  );

  return (
    <Page data-testid="welcome-page">
      <TopBar>
        <Brand>Plan<span>Q</span></Brand>
        <TopActions>
          {fromSwitcher && hasWorkspace && <TopLink href="/dashboard">{t('back')}</TopLink>}
          <TopBtn type="button" onClick={() => { void logout(); }}>{t('logout')}</TopBtn>
        </TopActions>
      </TopBar>
      <Main>
        <Title>{t('title')}</Title>
        <Sub>{t(native || liveInvites.length > 0 ? 'subtitle' : 'subtitleCreate', { name: user?.name || '' })}</Sub>

        {!verified && (
          <VerifyBanner data-testid="welcome-verify">
            <span>{t('verify.banner', { email: user?.email || '' })}</span>
            <VerifyActions>
              <SecondaryBtn type="button" disabled={verifyBusy} onClick={() => { void resend(); }} data-testid="welcome-resend">
                {t('verify.resend')}
              </SecondaryBtn>
              {verifyMsg && <Hint>{verifyMsg}</Hint>}
            </VerifyActions>
          </VerifyBanner>
        )}

        {listReady && invitesCard}
        {listReady && (native ? <>{nativeCard}{joinCard}</> : (
          <>
            {createCard}
            {showJoin ? joinCard : (
              <FoldBtn type="button" onClick={() => setJoinOpen(true)} data-testid="welcome-join-open">{t('join.fold')}</FoldBtn>
            )}
          </>
        ))}
        {listReady && !hasWorkspace && <StuckHelp screen="welcome" />}
      </Main>
    </Page>
  );
};

export default WelcomePage;

const TopActions = styled.div`display: flex; align-items: center; gap: 8px;`;
const TopLink = styled.a`
  font-size: 0.8125rem; font-weight: 600; color: #475569; text-decoration: none;
  padding: 8px 10px; border-radius: 8px; min-height: 36px; display: inline-flex; align-items: center;
  &:hover { background: #F1F5F9; }
`;
const Main = styled.main`
  max-width: 560px; margin: 0 auto; padding: 28px 16px calc(96px + var(--pq-safe-bottom, 0px));  /* 우하단 Q helper 단추가 마지막 버튼을 덮지 않게 */
  display: flex; flex-direction: column; gap: 16px;
`;
const Title = styled.h1`font-size: 1.375rem; font-weight: 800; color: #0F172A; margin: 0;`;
const Sub = styled.p`font-size: 0.875rem; color: #475569; margin: -8px 0 4px;`;
const Card = styled.section`
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 14px; padding: 18px;
  display: flex; flex-direction: column; gap: 10px;
`;
const CardTitle = styled.h2`font-size: 1rem; font-weight: 700; color: #0F172A; margin: 0 0 2px;`;
const VerifyBanner = styled.div`
  background: #FFF7ED; border: 1px solid #FED7AA; border-radius: 12px; padding: 14px 16px;
  font-size: 0.8125rem; color: #9A3412; display: flex; flex-direction: column; gap: 10px;
`;
const VerifyActions = styled.div`display: flex; align-items: center; gap: 10px; flex-wrap: wrap;`;
const Hint = styled.span`font-size: 0.75rem; color: #64748B;`;
const Empty = styled.div`font-size: 0.8125rem; color: #94A3B8; padding: 6px 0;`;
const ErrText = styled.div`font-size: 0.75rem; color: #DC2626;`;
const InviteItem = styled.div<{ $expired: boolean }>`
  display: flex; align-items: center; gap: 12px; padding: 12px 0;
  border-top: 1px solid #F1F5F9;
  opacity: ${(p) => (p.$expired ? 0.55 : 1)};
  &:first-of-type { border-top: none; }
`;
const InviteMain = styled.div`flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px;`;
const InviteName = styled.div`
  font-size: 0.9375rem; font-weight: 700; color: #0F172A;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
`;
const InviteMeta = styled.div`
  display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px;
  font-size: 0.75rem; color: #64748B;
`;
const RoleChip = styled.span`
  font-size: 0.6875rem; font-weight: 700; color: #0F766E; background: #F0FDFA;
  border: 1px solid #99F6E4; border-radius: 999px; padding: 1px 8px;
`;
const NameInput = styled.input`
  width: 100%; box-sizing: border-box; padding: 11px 13px; font-size: 0.875rem; min-height: 44px;
  border: 1px solid #CBD5E1; border-radius: 8px; color: #0F172A; outline: none;
  &:focus { border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.18); }
`;
const FoldBtn = styled.button`
  align-self: flex-start; background: none; border: none; cursor: pointer; padding: 0; min-height: 44px;
  font-size: 0.8125rem; font-weight: 600; color: #0F766E; text-align: left;
  &:hover { text-decoration: underline; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; border-radius: 6px; }
`;
const PlanLine = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 4px 12px; flex-wrap: wrap;
  font-size: 0.8125rem; color: #334155;
`;
const PickerGap = styled.div`margin-top: 4px;`;
const FieldLabel = styled.label`font-size: 0.8125rem; font-weight: 600; color: #334155; margin: 4px 0 -4px;`;
const Req = styled.span`color: #DC2626;`;
const Notice = styled.p`
  margin: 0; font-size: 0.8125rem; line-height: 1.6; color: #334155;
  background: #F1F5F9; border-radius: 8px; padding: 10px 12px;
`;
const CreateRow = styled.div`display: flex; justify-content: flex-end;`;
const CodeRow = styled.div`display: flex; gap: 8px; align-items: center; & > input { flex: 1; min-width: 0; }`;
const PrimaryBtn = styled.button`
  flex-shrink: 0; padding: 0 16px; min-height: 40px; font-size: 0.8125rem; font-weight: 700; color: #FFFFFF;
  background: #0D9488; border: none; border-radius: 8px; cursor: pointer;
  &:hover:not(:disabled) { background: #0F766E; } &:disabled { background: #CBD5E1; cursor: not-allowed; }
`;
const SecondaryBtn = styled.button`
  padding: 0 14px; min-height: 36px; font-size: 0.8125rem; font-weight: 600; color: #334155;
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px; cursor: pointer;
  &:hover:not(:disabled) { background: #F8FAFC; } &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
const OtherEmailLine = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
  margin-top: 4px; padding: 10px 12px; border-radius: 8px; background: #F8FAFC;
  font-size: 0.8125rem; line-height: 1.6; color: #475569;
  span { flex: 1 1 240px; min-width: 0; overflow-wrap: anywhere; }
`;
