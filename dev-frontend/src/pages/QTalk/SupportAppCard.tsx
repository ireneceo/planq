// PlanQ 안내방 «폰 앱 받기» 칸 (2026-12-15, Irene «유저안내방에 모바일앱 다운로드하게 큐알 주자. 모바일 아직 안한 고객에게.
//   그건 유저기준이니까 역할에 권한에 맞게도 안내하게 해야 하고»).
//
//   ★ 메시지가 아니라 «보는 사람마다 그리는 칸» 이다 — 안내방은 지금 워크스페이스에 하나(여럿이 같이 볼 수 있다)라
//     방에 글을 남기면 남의 설치 여부·역할이 섞인다. 그래서 방을 연 사람 본인 기준으로만 그린다(1:1 방으로 바뀌어도 그대로 맞다).
//   보이는 조건: 안내방 · 직원(대표·관리자·멤버 — 고객은 안내방을 안 본다) · 본인이 폰 앱을 안 씀
//     (서버 GET /api/app-nudge 의 installed.phone — 떠 있는 권유 카드와 같은 «설치했나» 술어 services/installedApps 한 벌)
//     · 관리자가 폰 앱 주소를 넣어 둠(/api/app-download). 폰 앱으로 로그인하면 다음에 열 때 저절로 사라진다.
//   무엇을 그리나: 컴퓨터 화면 = QR(→ /app 이 폰 종류를 가려 스토어로) · 폰·태블릿 브라우저 = 그 기기 스토어 버튼.
//   «폰 앱이면 이런 게 편해요» 줄은 역할 + 메뉴 권한(user.menu_levels — 서버 requireMenu 와 같은 값) + 켠 기능으로 골라 최대 3줄.
//   [접기] 는 이 기기·이 계정에만 기억한다(작은 칩으로 남아 다시 펼칠 수 있다) — 서버 쉼·중단 표(app_nudge_states)는 건드리지 않는다.
import { useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch, useAuth, isImpersonatingNow } from '../../contexts/AuthContext';
import { useAppDownloadLinks, isTestFlightUrl } from '../../config/appLinks';
import { isIOSDevice } from '../../utils/device';
import AppQrCode, { appDownloadUrl } from '../../components/Common/AppQrCode';
import { scopedStorage } from '../../services/accounts';
import { useAccountDismiss } from '../../hooks/useAccountDismiss';

type Level = 'none' | 'read' | 'write';
type Benefit = 'approve' | 'customer' | 'billing' | 'tasks' | 'chat' | 'attendance' | 'calendar' | 'note' | 'mail';

const OWNER_ORDER: Benefit[] = ['approve', 'customer', 'billing', 'attendance', 'note', 'calendar', 'mail'];
const MEMBER_ORDER: Benefit[] = ['tasks', 'chat', 'attendance', 'calendar', 'note', 'mail', 'billing'];
// 각 줄이 기대는 메뉴와 필요한 수준 — 그 메뉴를 못 보면 그 줄을 말하지 않는다
const NEEDS: Record<Benefit, { menu: string | null; level: Level }> = {
  approve: { menu: 'qtask', level: 'read' },
  customer: { menu: 'qtalk', level: 'read' },
  billing: { menu: 'qbill', level: 'read' },
  tasks: { menu: 'qtask', level: 'read' },
  chat: { menu: 'qtalk', level: 'read' },
  attendance: { menu: null, level: 'read' },
  calendar: { menu: 'qcalendar', level: 'read' },
  note: { menu: 'qnote', level: 'write' },
  mail: { menu: 'qmail', level: 'read' },
};
const RANK: Record<Level, number> = { none: 0, read: 1, write: 2 };
const MAX_LINES = 3;

/** 역할·메뉴 권한·켠 기능으로 고른 «폰 앱이면 편한 것» — 화면·검사가 같은 함수를 쓴다. */
export function pickAppBenefits(
  role: string,
  levels: Record<string, Level> | null | undefined,
  modules: { attendance?: boolean } | null | undefined,
): Benefit[] {
  const manager = role === 'owner' || role === 'admin';
  const order = manager ? OWNER_ORDER : MEMBER_ORDER;
  const out: Benefit[] = [];
  for (const b of order) {
    const need = NEEDS[b];
    if (b === 'attendance' && !modules?.attendance) continue;
    // 대표·관리자는 메뉴 권한이 전부 write(서버) — 멤버만 표를 본다. 표가 없으면(옛 응답) 막지 않는다.
    if (!manager && need.menu && levels) {
      const lv = levels[need.menu] || 'none';
      if (RANK[lv] < RANK[need.level]) continue;
    }
    out.push(b);
    if (out.length >= MAX_LINES) break;
  }
  return out;
}

const STAFF = ['owner', 'admin', 'member'];

export default function SupportAppCard() {
  const { t, i18n } = useTranslation('qtalk');
  const { user } = useAuth();
  const links = useAppDownloadLinks();
  const uid = Number(user?.id) || 0;
  const role = String(user?.business_role || '');
  const staff = STAFF.includes(role) && !isImpersonatingNow();
  const [phone, setPhone] = useState<boolean | null>(null);
  // 접기는 계정 단위(서버) — 다른 기기에서 접은 칸이 또 펼쳐져 뜨지 않게(2026-12-17 docs/NOTICE_FATIGUE_DESIGN.md §2.5-10 · 옛: 기기마다).
  //   옛 기기 기록(scopedStorage)이 있으면 한 번 서버로 옮긴다.
  const bizId = Number(user?.business_id) || null;
  const acct = useAccountDismiss('support_app_qr', bizId, 'fold');
  const folded = acct.hidden;
  const legacyKey = `planq.guideroom.appcard.folded.${uid}`;
  useEffect(() => {
    if (!acct.loaded || acct.hidden || !uid) return;
    try {
      if (scopedStorage.get(legacyKey) === '1') { scopedStorage.remove(legacyKey); acct.dismiss(); }
    } catch { /* 옮기지 못해도 펼친 채로 둔다 */ }
  }, [acct.loaded, acct.hidden, acct.dismiss, uid, legacyKey]);

  useEffect(() => {
    if (!uid || !staff) return;
    let alive = true;
    apiFetch('/api/app-nudge').then((r) => r.json()).then((j) => {
      if (alive && j?.success) setPhone(!!j.data?.installed?.phone);
    }).catch(() => null);
    return () => { alive = false; };
  }, [uid, staff]);

  const benefits = useMemo(
    () => pickAppBenefits(role, user?.menu_levels as Record<string, Level> | null, user?.modules),
    [role, user?.menu_levels, user?.modules],
  );

  if (!staff || phone !== false || !links || !acct.loaded) return null;
  const phoneAny = !!(links.ios_url || links.android_url);
  if (!phoneAny) return null;

  const touchOs: 'ios' | 'android' | null = isIOSDevice() ? 'ios'
    : (typeof navigator !== 'undefined' && /Android/.test(navigator.userAgent)) ? 'android' : null;
  const storeUrl = touchOs === 'ios' ? links.ios_url : touchOs === 'android' ? links.android_url : null;
  const isEn = (i18n.language || '').startsWith('en');
  const fold = (v: boolean) => { if (v) acct.dismiss(); else acct.undo(); };

  if (folded) {
    return (
      <FoldedRow>
        <ChipBtn type="button" data-testid="support-app-card-unfold" onClick={() => fold(false)}>
          {t('supportRoom.app.chip', '폰 앱 받기')}
        </ChipBtn>
      </FoldedRow>
    );
  }

  const roleKey = role === 'member' ? 'member' : 'manager';
  return (
    <Card role="complementary" aria-label={t('supportRoom.app.title', '폰에서도 PlanQ') as string}
      data-testid="support-app-card" data-role={roleKey} data-variant={touchOs ? 'store' : 'qr'} data-benefits={benefits.join(',')}>
      {!touchOs && (
        <QrBox>
          <AppQrCode url={appDownloadUrl(isEn)} size={104} alt={t('supportRoom.app.qrAlt', '휴대폰으로 찍으면 PlanQ 앱 다운로드 화면이 열리는 QR 코드')} testId="support-app-qr" />
        </QrBox>
      )}
      <Body>
        <Title>{t('supportRoom.app.title', '폰에서도 PlanQ')}</Title>
        <Lead>{t(`supportRoom.app.lead.${roleKey}`)}</Lead>
        {benefits.length > 0 && (
          <List>
            {benefits.map((b) => <li key={b} data-benefit={b}>{t(`supportRoom.app.benefit.${roleKey}.${b}`, { defaultValue: t(`supportRoom.app.benefit.any.${b}`) })}</li>)}
          </List>
        )}
        {touchOs ? (
          storeUrl ? (
            <StoreBtn href={storeUrl} target="_blank" rel="noopener noreferrer" data-testid="support-app-store">
              {isTestFlightUrl(storeUrl) ? t('supportRoom.app.cta.testflight', 'TestFlight로 받기(베타)') : t(`supportRoom.app.cta.${touchOs}`)}
            </StoreBtn>
          ) : (
            <StoreBtn href={appDownloadUrl(isEn)} target="_blank" rel="noopener noreferrer" data-testid="support-app-store">
              {t('supportRoom.app.cta.page', '앱 받는 화면 열기')}
            </StoreBtn>
          )
        ) : (
          <Hint>{t('supportRoom.app.qrHint', '폰 카메라로 QR을 찍으면 내 폰에 맞는 스토어가 열려요.')}</Hint>
        )}
      </Body>
      <FoldBtn type="button" data-testid="support-app-card-fold" onClick={() => fold(true)}
        aria-label={t('supportRoom.app.fold', '접기') as string}>{t('supportRoom.app.fold', '접기')}</FoldBtn>
    </Card>
  );
}

const Card = styled.div`
  position: relative; display: flex; gap: 14px; align-items: flex-start;
  margin: 10px 16px 0; padding: 12px 14px; border: 1px solid #99F6E4; border-radius: 12px; background: #F0FDFA;
  @media (max-width: 480px) { margin: 8px 12px 0; }
  /* 폰에서 입력 중에는 접는다 — 메시지 칸을 먹지 않게(ui-layout «모바일 입력») */
  @media (max-width: 768px) { body[data-keyboard-up='1'] & { display: none; } }
`;
const QrBox = styled.div`flex-shrink: 0;`;
const Body = styled.div`flex: 1; min-width: 0; padding-right: 40px;`;
const Title = styled.div`font-size: 0.875rem; font-weight: 700; color: #0F172A;`;
const Lead = styled.div`margin-top: 2px; font-size: 0.8125rem; color: #334155; line-height: 1.5;`;
const List = styled.ul`
  margin: 6px 0 0; padding-left: 18px; font-size: 0.8125rem; color: #334155; line-height: 1.6;
`;
const Hint = styled.div`margin-top: 6px; font-size: 0.75rem; color: #0F766E;`;
const StoreBtn = styled.a`
  display: inline-flex; align-items: center; height: 32px; margin-top: 8px; padding: 0 14px;
  background: #14B8A6; color: #FFFFFF; border-radius: 8px; font-size: 0.8125rem; font-weight: 600; text-decoration: none;
  &:hover { background: #0D9488; }
`;
const FoldBtn = styled.button`
  position: absolute; top: 6px; right: 6px; height: 32px; padding: 0 10px;
  background: transparent; border: none; color: #64748B; font-size: 0.75rem; cursor: pointer; border-radius: 6px;
  &:hover { background: #CCFBF1; color: #0F766E; }
`;
const FoldedRow = styled.div`
  margin: 8px 16px 0;
  @media (max-width: 480px) { margin: 8px 12px 0; }
  @media (max-width: 768px) { body[data-keyboard-up='1'] & { display: none; } }
`;
const ChipBtn = styled.button`
  height: 32px; padding: 0 12px; border: 1px solid #99F6E4; background: #F0FDFA; color: #0F766E;
  border-radius: 16px; font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover { border-color: #14B8A6; }
`;
