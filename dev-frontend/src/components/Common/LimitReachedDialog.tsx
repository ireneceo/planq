// 한도 도달 시 글로벌 모달. apiFetch 인터셉터가 'planq:limit-reached' 이벤트 dispatch.
// CTA: ① add-on 으로 늘리기 ② 플랜 업그레이드. 둘 다 /business/settings/plan 으로 이동.
//
// 2026-05-05 도입.
import { useEffect, useState } from 'react';
import { useChromeNav } from '../../hooks/useChromeNav';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { canPurchaseInApp, purchaseCopyKeys } from '../../utils/purchase';
import { useAuth, apiFetch } from '../../contexts/AuthContext';
import { fetchStatus, fetchAddons, fetchMemberUsage, type MemberUsageRow, type AddonItem, type Currency } from '../../services/plan';
import { useStarterFullCopy } from './useStarterFullCopy';
import { useAddonCopy } from './useAddonCopy';
import { useTopupCopy } from './useTopupCopy';
import LimitApproveAction from './LimitApproveAction';
import MemberCapAction from './MemberCapAction';
import FileCleanupModal from './FileCleanupModal';
import { formatBytes } from '../../services/files';
import { formatDay } from '../../utils/dateFormat';
import { BP } from '../../theme/breakpoints';

interface LimitDetail {
  code?: string;
  message?: string;
  message_en?: string;
  limit?: number | null;
  current?: number;
  kind?: 'cue' | 'qnote';   // member_cap_exceeded
  needed?: number;   // 이 일이 쓰는 Cue 횟수(1 보다 클 때만 온다)
  upgrade_url?: string;
  alternatives?: string[];
  // 결제 면제 워크스페이스 (운영 #275) — 업그레이드 CTA 가 서버에서 400 이라 막다른 길이 된다.
  exempt?: boolean;
}

const CODE_TO_KEY: Record<string, { titleKey: string; descKey: string; addonHintKey?: string; addonCode?: string }> = {
  members_quota_exceeded:       { titleKey: 'limit.members.title',   descKey: 'limit.members.desc',   addonHintKey: 'limit.members.addon', addonCode: 'member' },
  clients_quota_exceeded:       { titleKey: 'limit.clients.title',   descKey: 'limit.clients.desc',   addonHintKey: 'limit.clients.addon', addonCode: 'clients_10' },
  projects_quota_exceeded:      { titleKey: 'limit.projects.title',  descKey: 'limit.projects.desc' },
  conversations_quota_exceeded: { titleKey: 'limit.conv.title',      descKey: 'limit.conv.desc' },
  storage_quota_exceeded:       { titleKey: 'limit.storage.title',   descKey: 'limit.storage.desc',   addonHintKey: 'limit.storage.addon', addonCode: 'storage_5gb' },
  file_size_exceeded:           { titleKey: 'limit.fileSize.title',  descKey: 'limit.fileSize.desc' },
  // 영상 등 큰 파일 — 자체 스토리지 한도를 넘으면 Drive 연결이 필요하다 (Irene 확정 2026-08-24)
  needs_drive_for_large_file:   { titleKey: 'limit.needsDrive.title', descKey: 'limit.needsDrive.desc' },
  cue_quota_exceeded:           { titleKey: 'limit.cue.title',       descKey: 'limit.cue.desc',       addonHintKey: 'limit.cue.addon', addonCode: 'cue_200_once' },
  qnote_quota_exceeded:         { titleKey: 'limit.qnote.title',     descKey: 'limit.qnote.desc',     addonHintKey: 'limit.qnote.addon', addonCode: 'qnote_5h' },
  member_cap_exceeded:          { titleKey: 'limit.member.title',    descKey: 'limit.member.desc' },   // 관리자가 정한 내 한도 — 결제·플랜을 말하지 않는다
  feature_not_in_plan:          { titleKey: 'limit.feature.title',   descKey: 'limit.feature.desc' },
  subscription_inactive:        { titleKey: 'limit.inactive.title',  descKey: 'limit.inactive.desc' },
};

const LimitReachedDialog: React.FC = () => {
  const { t } = useTranslation('common');
  const navigate = useChromeNav();
  const [detail, setDetail] = useState<LimitDetail | null>(null);
  const { user } = useAuth();
  // 체험 중 멤버 한도 → «팀 체험으로 바꾸기» (2026-10-09 Fable 설계 6). 가능 여부는 서버 판정
  //   (/status 의 trial_plan_switch = POST trial-plan 과 같은 함수)만 본다 — 화면이 체험·결제 이력으로 스스로 판정하지 않는다.
  // 무료(멤버 1명)에서 멤버 한도 → «30일 팀 체험 시작» (2026-11-25 · 서버 /status.team_trial = POST trial-plan 무료 → basic 과 같은 함수).
  //   결제 화면이 아니라 체험으로 보낸다(Fable 권고 — 팀이 팀으로 먼저 써 보게).
  const [trialSwitch, setTrialSwitch] = useState<{ next: 'basic' | 'pro'; fromFree?: boolean } | null>(null);
  const [switching, setSwitching] = useState(false);
  const [switchErr, setSwitchErr] = useState('');
  const bizId = user?.business_id || null;
  const isOwner = user?.business_role === 'owner';
  // 추가 구매 안내는 **이 플랜에서 살 수 있을 때만** — 판정은 서버 카탈로그(GET /addons = config/plans ADDONS.available_in) 한 곳.
  //   무료에는 추가 구매가 없고, Starter 의 멤버 추가는 2명까지다(2026-12-28) — 다 샀으면 안내하지 않는다.
  const [buyable, setBuyable] = useState<Set<string> | null>(null);
  const [memberAddon, setMemberAddon] = useState<{ item: AddonItem; currency: Currency; planCode: string } | null>(null);   // 멤버 추가 단가·남은 수(서버 값)
  const { money } = useAddonCopy();
  const starterFull = canPurchaseInApp() && detail?.code === 'members_quota_exceeded' && memberAddon?.item.remaining_units === 0;
  const starterFullText = useStarterFullCopy(starterFull);
  // «해결 방법» 카드가 읽는 서버 값(2026-12-15 · docs/LIMIT_HELP_DESIGN.md §5) — 플랜·고객 자리 남은 수·월 몫 갱신 시각 · 회사 Drive 연결 여부.
  //   화면이 스스로 세지 않는다: /status(usage·effective_limits·usage_resets_at) · /api/cloud/status 만 본다.
  const [helpInfo, setHelpInfo] = useState<{ planCode: string | null; clientsLeft: number | null; resetsAt: string | null } | null>(null);
  const [driveConnected, setDriveConnected] = useState<boolean | null>(null);
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [mine, setMine] = useState<MemberUsageRow | null>(null);   // 멤버 본인의 이번 달 사용(서버가 자기 줄만 준다)
  const { amountOf } = useTopupCopy();
  useEffect(() => {
    setTrialSwitch(null); setSwitchErr(''); setBuyable(null); setMemberAddon(null); setHelpInfo(null); setDriveConnected(null); setMine(null);
    if (!detail || !bizId) return;
    let alive = true;
    if (user?.business_role === 'member' && /^(cue|qnote)_quota_exceeded$/.test(detail.code || '')) {
      fetchMemberUsage(bizId).then((d) => { if (alive) setMine(d.members[0] || null); }).catch(() => { /* 없으면 줄을 안 보인다 */ });
    }
    (async () => {
      try {
        fetchAddons(bizId).then((a) => {
          if (!alive) return;
          const items = a?.trial_blocked ? [] : (a?.catalog || []);
          setBuyable(new Set([...items.filter((x) => x.remaining_units !== 0), ...(a?.trial_blocked ? [] : (a?.topups || []))].map((x) => x.code)));
          const m = items.find((x) => x.code === 'member');
          if (m) setMemberAddon({ item: m, currency: a.currency || 'KRW', planCode: a.plan_code });
        }).catch(() => { if (alive) setBuyable(new Set()); });
        if (detail.code === 'storage_quota_exceeded') {
          apiFetch(`/api/cloud/status/${bizId}`).then((r) => r.json()).then((j) => {
            if (alive) setDriveConnected(!!j?.data?.gdrive?.connected);
          }).catch(() => { if (alive) setDriveConnected(null); });
        }
        const d = await fetchStatus(bizId);
        if (!alive) return;
        {
          const ds = d as unknown as { plan?: { code?: string }; usage?: { clients?: number }; effective_limits?: { clients_max?: number | null }; usage_resets_at?: string } | null;
          const max = ds?.effective_limits?.clients_max;
          setHelpInfo({
            planCode: ds?.plan?.code || null,
            clientsLeft: max == null ? null : Math.max(0, max - Number(ds?.usage?.clients || 0)),
            resetsAt: ds?.usage_resets_at || null,
          });
        }
        if (detail.code !== 'members_quota_exceeded') return;
        if (d?.team_trial?.available && d.plan?.code === 'free') { setTrialSwitch({ next: 'basic', fromFree: true }); return; }
        if (!d?.trial_plan_switch?.available) return;
        const cur = d.plan?.code;
        if (cur === 'starter') setTrialSwitch({ next: 'basic' });
        else if (cur === 'basic') setTrialSwitch({ next: 'pro' });
      } catch { /* 버튼 없이 종전 창 */ }
    })();
    return () => { alive = false; };
  }, [detail, bizId]);

  useEffect(() => {
    const onEvent = (e: Event) => {
      const ce = e as CustomEvent<LimitDetail>;
      setDetail(ce.detail || null);
    };
    window.addEventListener('planq:limit-reached', onEvent as EventListener);
    // 대시보드 저장 공간 경고 카드 «오래된 파일 정리» — 같은 창을 연다(대표만 보낸다)
    const onCleanup = () => setCleanupOpen(true);
    window.addEventListener('planq:file-cleanup-open', onCleanup);
    return () => {
      window.removeEventListener('planq:limit-reached', onEvent as EventListener);
      window.removeEventListener('planq:file-cleanup-open', onCleanup);
    };
  }, []);

  const cleanupModal = (cleanupOpen && bizId && isOwner)
    ? <FileCleanupModal open onClose={() => setCleanupOpen(false)} businessId={bizId} />
    : null;
  if (!detail) return cleanupModal;

  const code = detail.code || '';
  // 관리자가 정한 내 한도(D90 ⑥) — 워크스페이스 몫은 남아 있어 충전·플랜 단추를 두지 않는다
  const myCap = code === 'member_cap_exceeded';
  const capKind = detail.kind === 'qnote' || code === 'qnote_quota_exceeded' ? 'qnote' : 'cue';
  const capOff = myCap && detail.limit === 0;
  const map = CODE_TO_KEY[code] || { titleKey: 'limit.generic.title', descKey: 'limit.generic.desc' };
  // 앱에서는 «플랜·구독» 이 들어간 제목도 중립 변형(_native)으로(3.1.3(f) · 2026-11-29)
  const title = myCap ? t(capOff ? 'limit.member.offTitle' : 'limit.member.title', { what: t(`limit.member.what_${capKind}`) }) as string : t(purchaseCopyKeys(map.titleKey), detail.message || code);
  // 버튼(아래 CTA)은 이미 숨기지만 설명문이 "상위 플랜으로 업그레이드하세요" 라고 말한다 —
  // App Store 3.1.1 은 유도 문구 자체를 금지하므로 네이티브에선 _native 변형으로 대체한다.
  // 조금 남았는데 무거운 일이 막힌 경우 — «다 썼어요» 는 거짓이라 필요한 횟수와 남은 횟수를 말한다
  const left = detail.limit != null && detail.current != null ? detail.limit - detail.current : 0;
  const desc = (code === 'cue_quota_exceeded' && detail.needed && left > 0
    ? t('limit.cue.descNeeds', { n: detail.needed, left, defaultValue: '이 작업은 Cue {{n}}회가 필요한데 이번 달 {{left}}회 남았어요.' })
    : myCap ? t(capOff ? 'limit.member.offDesc' : 'limit.member.desc')
    : starterFull ? t('limit.members.starterFullDesc')
    : t(purchaseCopyKeys(map.descKey), { defaultValue: detail.message_en || '' })) as string;
  // App Store 3.1.1 — add-on 안내 문구는 가격·구매 방법을 담고 있어 네이티브에선 숨긴다.
  // "구매를 웹으로 안내하는 문구도 두지 않는다"(utils/purchase) 원칙과 정렬.
  let addonHint = (canPurchaseInApp() && map.addonHintKey && map.addonCode && buyable?.has(map.addonCode)) ? t(map.addonHintKey, '') as string : '';
  // 멤버 추가 단가는 요금제마다 다르다 — 서버 카탈로그 값으로 적는다. Starter 에서 2명을 다 샀으면 다음 길은 Basic
  if (code === 'members_quota_exceeded' && canPurchaseInApp() && memberAddon) {
    const { item, currency, planCode } = memberAddon;
    const price = money(item.price_monthly[currency], currency);
    if (item.remaining_units === 0) addonHint = starterFullText(item.max_units ?? 0, currency);
    else if (planCode === 'starter') addonHint = t('limit.members.addonStarter', { price, left: item.remaining_units ?? 0, cue: item.ai_per_unit?.cue_actions_monthly ?? 0, minutes: item.ai_per_unit?.qnote_minutes_monthly ?? 0 }) as string;
    else addonHint = t('limit.members.addon', { price }) as string;
  }

  const upgradeUrl = detail.upgrade_url || '/business/settings/plan';
  const close = () => setDetail(null);

  // ── «해결 방법» 카드 (2026-12-15 · Irene «돈 아끼세요 … 오래된 파일 한번에 … 구글드라이브 연결 … AI 없이도 … 외부인력으로») ──
  //   순서 = 돈 안 드는 길 먼저, 결제는 맨 아래(기존 add-on 줄·[플랜·Add-on 보기]). 카드는 최대 3장·카드마다 버튼 하나까지(Fable §5-20).
  //   앱(구매 금지 표면)에서는 머리말도 결제를 말하지 않는 _native 변형(Fable §5-21) — 무료 길 카드는 그대로.
  const isAdminish = isOwner || user?.business_role === 'admin';
  const isPhoneWidth = typeof window !== 'undefined' && window.innerWidth <= BP.phone;
  const fmtDay = (iso: string | null | undefined) => formatDay(iso);
  // 저장 공간은 바이트로 온다 — 524288000 을 그대로 보이지 않는다
  const fmtQty = (n: number) => (detail?.code === 'storage_quota_exceeded' ? formatBytes(n) : myCap ? amountOf(capKind, n) : n.toLocaleString());
  type HelpCard = { key: string; title: string; desc: string; action?: { label: string; testid: string; onClick: () => void } };
  const helpCards: HelpCard[] = [];
  let helpHead = '';
  if (code === 'storage_quota_exceeded') {
    helpHead = t(purchaseCopyKeys('limit.help.storageHead')) as string;
    helpCards.push({
      key: 'cleanup',
      title: t('limit.help.cleanupTitle') as string,
      desc: (isOwner ? t('limit.help.cleanupDesc') : t('limit.help.cleanupMember')) as string,
      action: isOwner && bizId ? { label: t('limit.help.cleanupCta') as string, testid: 'limit-help-cleanup', onClick: () => { setDetail(null); setCleanupOpen(true); } } : undefined,
    });
    if (driveConnected) {
      helpCards.push({ key: 'drive', title: t('limit.help.driveTitle') as string, desc: t('limit.help.driveOn') as string });
    } else {
      helpCards.push({
        key: 'drive',
        title: t('limit.help.driveTitle') as string,
        desc: (isAdminish ? t('limit.help.driveDesc') : t('limit.help.driveMember')) as string,
        action: isAdminish ? { label: t('limit.help.driveCta') as string, testid: 'limit-help-drive', onClick: () => { close(); navigate('/business/settings/storage'); } } : undefined,
      });
    }
  } else if (code === 'cue_quota_exceeded' || code === 'qnote_quota_exceeded' || myCap) {
    const isCue = capKind === 'cue';
    helpHead = t('limit.help.aiHead') as string;
    helpCards.push({
      key: 'noai',
      title: t('limit.help.noAiTitle') as string,
      desc: t(isCue ? (isPhoneWidth ? 'limit.help.noAiCuePhone' : 'limit.help.noAiCue') : 'limit.help.noAiQnote') as string,
    });
    if (helpInfo?.resetsAt && !capOff) {
      helpCards.push({ key: 'reset', title: t('limit.help.resetTitle') as string, desc: t('limit.help.resetDesc', { date: fmtDay(helpInfo.resetsAt) }) as string });
    }
  } else if (code === 'members_quota_exceeded') {
    // 고객 자리가 0 이면 «다음 한도로 보내는» 셈이라 무료 길로 내지 않는다(Fable §5-14)
    if (helpInfo && helpInfo.clientsLeft !== 0) {
      const canAddClient = user?.menu_levels?.qsale === 'write';
      helpHead = t('limit.help.membersHead') as string;
      helpCards.push({
        key: 'external',
        title: t('limit.help.externalTitle') as string,
        desc: `${t('limit.help.externalDesc')} ${helpInfo.clientsLeft == null ? '' : t('limit.help.externalLeft', { count: helpInfo.clientsLeft })}`.trim(),
        action: canAddClient ? { label: t('limit.help.externalCta') as string, testid: 'limit-help-external', onClick: () => { close(); navigate('/sale?tab=clients&new=1&kind=freelancer'); } } : undefined,
      });
    }
  }
  // 무료 플랜에는 add-on 이 없다 — AI 를 더 쓰는 가장 싼 길은 Starter(Fable §5-17). 앱·면제에서는 숨김.
  const freeAiUpgrade = (code === 'cue_quota_exceeded' || code === 'qnote_quota_exceeded') && helpInfo?.planCode === 'free'
    && canPurchaseInApp() && !detail.exempt ? t(code === 'cue_quota_exceeded' ? 'limit.help.freeCueUpgrade' : 'limit.help.freeQnoteUpgrade') as string : '';
  const doTrialSwitch = async () => {
    if (!trialSwitch || !bizId || switching) return;
    setSwitching(true); setSwitchErr('');
    try {
      const r = await apiFetch(`/api/plan/${bizId}/trial-plan`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan_code: trialSwitch.next }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || j?.success === false) throw new Error(j?.message || 'failed');
      // 플랜 화면·사용량 카드가 다시 읽게 알린다. 초대 창은 그대로 — 다시 누르면 들어간다.
      window.dispatchEvent(new CustomEvent('planq:plan-changed', { detail: { business_id: bizId } }));
      close();
    } catch {
      setSwitchErr((trialSwitch.fromFree
        ? t('limit.teamTrial.error', '시작하지 못했어요. 잠시 뒤 다시 시도하거나 플랜 화면에서 시작해 주세요.')
        : t('limit.trialSwitch.error', '바꾸지 못했어요. 잠시 뒤 다시 시도하거나 플랜 화면에서 바꿔 주세요.')) as string);
    } finally { setSwitching(false); }
  };

  return (
    <>
    {cleanupModal}
    <Backdrop role="dialog" aria-modal="true" onClick={close}>
      <Card onClick={e => e.stopPropagation()}>
        <Title>{title}</Title>
        {desc && <Desc>{desc}</Desc>}
        {(detail.limit != null || detail.current != null) && !capOff && (
          <Stats>
            {detail.current != null && (<span>{t('limit.current', '현재')}: <b>{fmtQty(detail.current)}</b></span>)}
            {detail.limit != null && (<span>{t('limit.maximum', '한도')}: <b>{fmtQty(detail.limit)}</b></span>)}
          </Stats>
        )}
        {mine && (
          <Stats data-testid="limit-mine"><span>{t('limit.mine')}: <b>{code === 'cue_quota_exceeded' ? amountOf('cue', mine.cue.total) : amountOf('qnote', Math.round(mine.qnote.seconds / 60))}</b></span></Stats>
        )}
        {helpCards.length > 0 && (
          <HelpBox data-testid="limit-help">
            {helpHead && <HelpHead>{helpHead}</HelpHead>}
            {helpCards.slice(0, 3).map((c, i) => (
              <HelpCardBox key={c.key} data-testid={`limit-help-card-${c.key}`}>
                <HelpNum aria-hidden>{i + 1}</HelpNum>
                <HelpBody>
                  <HelpTitle>{c.title}</HelpTitle>
                  <HelpDesc>{c.desc}</HelpDesc>
                  {c.action && (
                    <HelpBtn type="button" data-testid={c.action.testid} onClick={c.action.onClick}>{c.action.label}</HelpBtn>
                  )}
                </HelpBody>
              </HelpCardBox>
            ))}
            {(addonHint || freeAiUpgrade) && <PayHead>{t(purchaseCopyKeys('limit.help.payHead'))}</PayHead>}
          </HelpBox>
        )}
        {freeAiUpgrade && <AddonHint data-testid="limit-free-upgrade">{freeAiUpgrade}</AddonHint>}
        {addonHint && <AddonHint data-testid="limit-addon-hint">{addonHint}</AddonHint>}
        {(code === 'cue_quota_exceeded' || code === 'qnote_quota_exceeded') && bizId && (
          <LimitApproveAction businessId={bizId} kind={code === 'cue_quota_exceeded' ? 'cue' : 'qnote'} zIndex={10000} />
        )}
        {myCap && bizId && <MemberCapAction businessId={bizId} kind={capKind} />}
        {helpCards.length === 0 && detail.alternatives && detail.alternatives.length > 0 && (
          <AltList>{detail.alternatives.map((a, i) => <li key={i}>{a}</li>)}</AltList>
        )}
        {/* 사용량 페이지로 이동 — 비용 가드에서 어떤 항목이 얼마나 차감되는지 확인 가능. */}
        {/* 앱에는 플랜 화면이 없다(3.1.3(f) · 2026-11-29) — 그리로 가는 링크·구독료 문구를 두지 않는다 */}
        {canPurchaseInApp() && (
        <UsageLink type="button" onClick={() => { close(); navigate('/business/settings/plan#usage'); }}>
          {t('limit.usageLink', '이번 달 사용량 자세히 보기 →')}
        </UsageLink>
        )}
        {/* 결제 면제 워크스페이스는 업그레이드가 불가능하므로 한도 조정 경로를 문구로 준다. */}
        {detail.exempt && canPurchaseInApp() && (
          <AddonHint>{t('limit.exemptHint', '이 워크스페이스는 구독료가 면제되어 있습니다. 한도 조정이 필요하면 플랫폼 관리자에게 문의해 주세요.')}</AddonHint>
        )}
        {/* App Store 3.1.1 — 체험 플랜 바꾸기(Basic·Pro 이름)도 요금제 고르기라 앱 안에서는 숨긴다(웹은 그대로) */}
        {trialSwitch && canPurchaseInApp() && (
          <AddonHint data-testid="limit-trial-switch-hint">
            {trialSwitch.fromFree
              ? (isOwner
                ? t('limit.teamTrial.hint')
                : t('limit.teamTrial.memberHint'))
              : (isOwner
                ? t(`limit.trialSwitch.hint_${trialSwitch.next}`)
                : t('limit.trialSwitch.memberHint', '지금은 체험 중이에요. 워크스페이스 대표가 팀 체험으로 바꾸면 더 초대할 수 있어요.'))}
          </AddonHint>
        )}
        {switchErr && <Desc>{switchErr}</Desc>}
        <Actions>
          <SecondaryBtn type="button" onClick={close}>{t('limit.close', '닫기')}</SecondaryBtn>
          {/* App Store 3.1.1 — 네이티브에선 구매 유도 CTA 숨김.
              면제 워크스페이스도 같이 숨긴다 — 눌러도 체크아웃이 400 이라 막다른 길. */}
          {trialSwitch && isOwner && canPurchaseInApp() ? (
            <PrimaryBtn type="button" data-testid="limit-trial-switch" disabled={switching} onClick={doTrialSwitch}>
              {trialSwitch.fromFree ? t('limit.teamTrial.cta') : t(`limit.trialSwitch.cta_${trialSwitch.next}`)}
            </PrimaryBtn>
          ) : canPurchaseInApp() && !detail.exempt && !myCap && (
            <PrimaryBtn type="button" onClick={() => { close(); navigate(upgradeUrl); }}>
              {starterFull ? t('limit.members.toBasic') : t('limit.cta', '플랜·Add-on 보기')}
            </PrimaryBtn>
          )}
        </Actions>
      </Card>
    </Backdrop>
    </>
  );
};

export default LimitReachedDialog;

const Backdrop = styled.div`
  position: fixed; inset: var(--pq-popup-top, 0px) 0 0;
  background: rgba(15, 23, 42, 0.5);
  display: flex; align-items: center; justify-content: center;
  z-index: 9999; padding: 16px;
`;
const Card = styled.div`
  max-height: calc(100vh - 40px);
  overflow-y: auto;
  background: #FFFFFF;
  border-radius: 12px;
  padding: 28px 28px 20px;
  max-width: 440px; width: 100%;
  display: flex; flex-direction: column; gap: 12px;
  box-shadow: 0 20px 60px rgba(15,23,42,0.25);
  @media (max-width: 640px) { padding: 22px 20px 16px; }
`;
const Title = styled.div` font-size: 1.0625rem; font-weight: 700; color: #0F172A; `;
const Desc = styled.div` font-size: 0.875rem; color: #475569; line-height: 1.6; `;
const Stats = styled.div`
  display: flex; gap: 16px; padding: 10px 12px;
  background: #F8FAFC; border-radius: 8px;
  font-size: 0.8125rem; color: #64748B;
  b { color: #0F172A; font-weight: 600; }
`;
const AddonHint = styled.div`
  font-size: 0.8125rem; color: #0D9488;
  background: #F0FDFA; border: 1px solid #99F6E4;
  padding: 10px 12px; border-radius: 8px;
`;
// «해결 방법» 카드 — 번호 + 제목 + 한 줄 설명 + 버튼 하나(보조 톤). 결제 CTA(주 버튼)는 맨 아래 하나만 남는다.
const HelpBox = styled.div` display: flex; flex-direction: column; gap: 8px; `;
const HelpHead = styled.div` font-size: 0.8125rem; font-weight: 700; color: #0F766E; `;
const HelpCardBox = styled.div`
  display: flex; gap: 10px; padding: 12px; border: 1px solid #E2E8F0; border-radius: 10px; background: #FFFFFF;
`;
const HelpNum = styled.span`
  flex-shrink: 0; min-width: 22px; padding: 2px 0; line-height: 1.5; border-radius: 6px; background: #F0FDFA; color: #0F766E;
  font-size: 0.75rem; font-weight: 700; display: inline-flex; align-items: center; justify-content: center;
`;
const HelpBody = styled.div` min-width: 0; display: flex; flex-direction: column; gap: 4px; `;
const HelpTitle = styled.div` font-size: 0.875rem; font-weight: 600; color: #0F172A; `;
const HelpDesc = styled.div` font-size: 0.8125rem; color: #475569; line-height: 1.55; white-space: pre-line; `;
const HelpBtn = styled.button`
  align-self: flex-start; margin-top: 4px; min-height: 36px; padding: 0 14px; border-radius: 8px;
  background: #FFFFFF; color: #0F766E; border: 1px solid #14B8A6; font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover { background: #F0FDFA; }
`;
const PayHead = styled.div` margin-top: 4px; font-size: 0.75rem; color: #64748B; `;
const AltList = styled.ul`
  margin: 0; padding: 0 0 0 18px;
  font-size: 0.8125rem; color: #475569; line-height: 1.7;
`;
const Actions = styled.div`
  display: flex; justify-content: flex-end; gap: 8px;
  margin-top: 8px;
`;
// 사용량 페이지로 이동하는 보조 링크 — 본문과 액션 사이 인라인.
const UsageLink = styled.button`
  align-self: flex-start;
  background: none; border: 0; padding: 4px 0;
  color: #0D9488; font-size: 0.8125rem; font-weight: 600;
  cursor: pointer; text-decoration: underline;
  &:hover { color: #0F766E; }
`;
const PrimaryBtn = styled.button`
  padding: 10px 18px; border-radius: 8px;
  background: #14B8A6; color: #FFFFFF; border: 0;
  font-size: 0.875rem; font-weight: 600;
  cursor: pointer;
  &:hover { background: #0D9488; }
  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;
const SecondaryBtn = styled.button`
  flex-shrink: 0; white-space: nowrap;   /* 폰에서 «닫기» 가 세로로 꺾였다(2026-10-09 실측) */
  padding: 10px 18px; border-radius: 8px;
  background: #FFFFFF; color: #334155;
  border: 1px solid #CBD5E1;
  font-size: 0.875rem; font-weight: 500;
  cursor: pointer;
  &:hover { background: #F8FAFC; }
`;
