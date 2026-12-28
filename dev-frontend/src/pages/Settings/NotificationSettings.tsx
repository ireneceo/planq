// 알림 설정 매트릭스 (Phase E4)
// 이벤트 × 채널 × On/Off — 사용자 본인 (워크스페이스 컨텍스트)
import { useIsClientHere } from '../../hooks/useWorkspaceCue';
import { isNativeApp, isDesktopApp } from '../../services/native';
import DesktopAppNotifyBody from './DesktopAppNotifyBody';
import React, { useEffect, useRef, useState } from 'react';
import { groupedEvents } from './notificationGroups';
import styled from 'styled-components';
import { useTranslation, Trans } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import { InboxIcon, ChatIcon, MailIcon } from '../../components/Common/Icons';
import AutoSaveField from '../../components/Common/AutoSaveField';
import { Switch, SwitchKnob } from '../../components/Common/switchShell';
import PwaInstallSection from './PwaInstallSection';
import DesktopLinkPrefSection from './DesktopLinkPrefSection';
import MailPerAccountNotifySection from './MailPerAccountNotifySection';
import MessengerNotifySection from './MessengerNotifySection';
import WorkHoursNotifySection from './WorkHoursNotifySection';
import WeeklyReviewAutoSection from '../../components/QTask/WeeklyReviewAutoSection';
import { isIOSDevice } from '../../utils/device';

interface Props {
  businessId: number;
  isOwner: boolean;
}

// 사이클 N+16-C — 'message' (채팅 일반) + 'comment_mention' (업무 댓글 멘션) 신규 토글.
// 옛 'mention' 은 채팅 @멘션 전용으로 의미 정정. 댓글 멘션은 별도 row.
type EventKind = 'message' | 'mention' | 'comment_mention' | 'signature' | 'invoice' | 'tax_invoice' | 'task' | 'event' | 'invite' | 'mail' | 'sale' | 'share_expiry' | 'push_fallback' | 'leave' | 'survey' | 'doc_comment' | 'payroll' | 'doc_editor' | 'mail_followup' | 'daily_brief' | 'attendance';
// 4 채널 — 인박스(영구) / 인앱(우측 상단 토스트) / 디바이스(OS push) / 이메일
type Channel = 'inbox' | 'chat' | 'push' | 'email';
type Matrix = Record<EventKind, Record<Channel, boolean>>;
// 종류마다 «없는 칸» — 서버 services/notificationPrefs KIND_CHANNELS 가 정본(매일 아침 요약 = 종·푸시만). 그 칸은 스위치 대신 «—».
type Unsupported = Partial<Record<string, string[]>>;

const ALL_EVENTS: EventKind[] = [
  'mail',                        // #203 — Q Mail 새 메일 (무엇을 받을지는 메일 계정별 알림 범위 설정)
  'mail_followup',               // 2026-11-30 보낸 메일에 답장 없음 — 새 메일과 따로 끈다(Irene «권고대로»)
  'message', 'mention',          // 채팅 (일반 메시지 / @멘션)
  'comment_mention',              // 업무·문서 댓글 @멘션
  'doc_comment',                 // 문서 새 댓글 (2026-10-15 — «업무» 와 따로 끈다)
  'doc_editor',                  // 문서 공동 편집자로 지정됨 (2026-10-23 — 앱 알림만, 메일 없음)
  'task',
  'daily_brief',                 // 2026-12-14 매일 아침 요약(오늘 업무·확인 필요·새 정기업무) — 종·푸시만 · 오늘 리뷰 머리 체크와 같은 값
  'event', 'invite',             // 일정·초대
  'signature', 'invoice', 'tax_invoice', // 청구·서명
  'sale',                        // Q sale — 계정 요청·답 안 한 문의(이후 통화 전사·자동 단계 변경)
  // ★ 2026-10-08 0-H — 서버는 보내는데 끌 수 없던 두 종류(서버 목록이 모델 ENUM 과 갈라져 PUT 이 거절했다).
  'leave',                       // 휴가 신청·승인·반려
  'attendance',                  // 2026-12-22 사무실 도착 알림 · «퇴근하셨어요?» — 종·푸시만
  'survey',                      // 설문 새 응답
  'payroll',                     // 급여 명세서·확정 (2026-10-15 — 메일로는 보내지 않는다: 금액이 메일로 나가지 않게)
  // ★ 2026-09-14 (Irene: *"설정에 항목 빠지거나 관리 안되는 거 확인해서 다시 맞춰서"*)
  //   `share_expiry`(외부 공유 링크 만료 임박)는 서버는 보내는데 **이 목록에만 없어서 끌 방법이 없었다.**
  'share_expiry',
  // ★ 2026-09-14 (Irene 승인) — 기기 알림(푸시)이 조용히 실패했을 때 메일로 다시 알리는 안전망.
  //   개별 종류의 메일 설정과 **별개 스위치**다(기본 ON). 여태 이 발송은 설정을 무시했다.
  'push_fallback',
];
// 직원에게만 가는 종류 — 고객 화면에는 그리지 않는다(여기 없는 새 종류는 보인다 · 2026-12-28)
const STAFF_EVENTS = new Set<EventKind>(['mail', 'mail_followup', 'doc_editor', 'daily_brief', 'sale', 'leave', 'attendance', 'survey', 'payroll', 'share_expiry']);
const CHANNELS: Channel[] = ['inbox', 'chat', 'push', 'email'];

/** 앱 화면 모드 — 전체화면(edge-to-edge) / 인셋(옛 빌드) / 브라우저.
 *  "위아래 흰 띠" 신고 때 앱이 스스로 답하게 하는 진단. CSS 로는 고칠 수 없는 구간이라
 *  이 한 줄이 있고 없고가 진단 시간을 가른다(2026-08-25). */
function nativeEnvLabel(): string {
  if (typeof window === 'undefined') return '-';
  const root = document.documentElement;
  if (!root.classList.contains('pq-native')) return 'web||';
  const inset = root.classList.contains('pq-native-inset');
  const sh = window.screen?.height ?? 0;
  // 문구는 호출부에서 t() 로 붙인다 — 이 함수는 판정과 수치만 돌려준다(하드코딩 금지 규칙).
  return `${inset ? 'inset' : 'fullscreen'}|${sh}|${window.innerHeight}`;
}

const NotificationSettings: React.FC<Props> = ({ businessId }) => {
  const { t } = useTranslation('settings');
  const isClient = useIsClientHere(businessId);
  const EVENTS = isClient ? ALL_EVENTS.filter((ev) => !STAFF_EVENTS.has(ev)) : ALL_EVENTS;
  const [matrix, setMatrix] = useState<Matrix | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unsupported, setUnsupported] = useState<Unsupported>({});
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    setLoading(true);
    apiFetch(`/api/notifications/prefs?business_id=${businessId}`)
      .then(r => r.json())
      .then(j => {
        if (cancelled) return;
        if (!j.success) throw new Error(j.message || 'load_failed');
        setMatrix(j.data.matrix as Matrix);
        setUnsupported((j.data.unsupported || {}) as Unsupported);
        setError(null);
      })
      .catch(e => { if (!cancelled) setError((e as Error).message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [businessId, reloadTick]);

  // 다른 화면(확인 필요 «오늘 리뷰» 의 «매일 아침 알림 받기»)이 같은 값을 바꾸면 다시 읽는다 — 이 화면이 쏜 신호는 무시
  useEffect(() => {
    const onChanged = (e: Event) => {
      const src = (e as CustomEvent<{ source?: string }>).detail?.source;
      if (src && src !== 'settings') setReloadTick((n) => n + 1);
    };
    window.addEventListener('planq:notif-prefs-changed', onChanged);
    return () => window.removeEventListener('planq:notif-prefs-changed', onChanged);
  }, []);
  const hasCell = (ev: EventKind, ch: Channel) => !(unsupported[ev] || []).includes(ch);

  // ★ 2026-09-09 — 토글은 즉시 저장되는데 **저장됐다는 표시가 없었다**
  //   (Irene: "자동저장되는 체크아이콘 표시 없는 곳이 너무 많아. 특히 설정들. 중요한데").
  //   AutoSaveField(type="toggle")가 ✓/스피너/! 를 그려 주므로 그 계약에 맞춰 둘로 가른다:
  //     · flip   = 눌린 즉시 화면만 바꾼다(낙관적). 여기서 저장하면 래퍼와 **두 번** 나간다.
  //     · persist= 래퍼가 300ms 뒤 부르는 실제 저장. 실패하면 되돌린다.
  //   persist 는 클로저가 아니라 **ref 로 최신 값**을 읽는다 — 클릭으로 이미 뒤집힌 값을
  //   저장해야 하는데 클로저의 matrix 는 뒤집기 전 값이다.
  const matrixRef = useRef<typeof matrix>(null);
  matrixRef.current = matrix;

  const flip = (event: EventKind, channel: Channel) => {
    setMatrix((m) => (m ? { ...m, [event]: { ...m[event], [channel]: !m[event][channel] } } : m));
  };

  const persist = async (event: EventKind, channel: Channel) => {
    const m = matrixRef.current;
    if (!m) return;
    const next = m[event][channel];
    setError(null);
    const r = await apiFetch('/api/notifications/prefs', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ business_id: businessId, event_kind: event, channel, enabled: next }),
    });
    const j = await r.json();
    if (!j.success) {
      // 실패 시 원복 — 화면이 서버와 다른 값을 보여주면 안 된다
      setMatrix((cur) => (cur ? { ...cur, [event]: { ...cur[event], [channel]: !next } } : cur));
      setError(j.message || 'save_failed');
      throw new Error(j.message || 'save_failed');   // 래퍼가 ! 뱃지를 띄우려면 던져야 한다
    }
    // 사이클 N+16-C — Toaster 캐시 무효화 (chat channel 검사 즉시 반영).
    window.dispatchEvent(new CustomEvent('planq:notif-prefs-changed', { detail: { source: 'settings' } }));
  };

  // ★ 2026-10-22 — 채널(열)별 한 번에 켜기/끄기 (Irene: «이메일 다 꺼버리거나»).
  //   열 전체가 켜져 있으면 on, 하나라도 꺼져 있으면 off(일부면 «일부» 표시) → 누르면 전부 켬, on 이면 전부 끔.
  //   칸 토글과 같은 계약 — flipColumn 은 화면만, persistColumn 은 래퍼가 부르는 저장(PUT 1건).
  //   서버가 저장 뒤 매트릭스를 통째로 돌려주므로 그것으로 갈아끼운다.
  const shownEvents = (m: Matrix) => EVENTS.filter(ev => !!m[ev]);
  const columnState = (m: Matrix, ch: Channel): 'on' | 'off' | 'mixed' => {
    const vals = shownEvents(m).filter(ev => hasCell(ev, ch)).map(ev => m[ev][ch] ?? true);   // 없는 칸(«—»)은 세지 않는다
    if (vals.every(Boolean)) return 'on';
    return vals.some(Boolean) ? 'mixed' : 'off';
  };
  const prevMatrixRef = useRef<Matrix | null>(null);
  const columnTargetRef = useRef<Partial<Record<Channel, boolean>>>({});

  const flipColumn = (ch: Channel) => {
    setMatrix((m) => {
      if (!m) return m;
      if (!prevMatrixRef.current) prevMatrixRef.current = m;
      const next = columnState(m, ch) !== 'on';
      columnTargetRef.current[ch] = next;
      const out = { ...m } as Matrix;
      for (const ev of shownEvents(m)) if (hasCell(ev, ch)) out[ev] = { ...m[ev], [ch]: next };
      return out;
    });
  };

  const persistColumn = async (ch: Channel) => {
    const next = columnTargetRef.current[ch];
    if (next === undefined) return;
    const before = prevMatrixRef.current;
    setError(null);
    try {
      const r = await apiFetch('/api/notifications/prefs/bulk', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ business_id: businessId, channel: ch, enabled: next }),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.message || 'save_failed');
      setMatrix(j.data.matrix as Matrix);
      window.dispatchEvent(new CustomEvent('planq:notif-prefs-changed', { detail: { source: 'settings' } }));
    } catch (e) {
      // 실패 시 원복 — 화면이 서버와 다른 값을 보여주면 안 된다
      if (before) setMatrix(before);
      setError((e as Error).message || 'save_failed');
      throw e;   // 래퍼가 ! 뱃지를 띄우려면 던져야 한다
    } finally {
      prevMatrixRef.current = null;
      delete columnTargetRef.current[ch];
    }
  };

  if (loading) return <Loading>{t('common.loading', '불러오는 중...')}</Loading>;
  if (error) return <ErrorBanner>{error}</ErrorBanner>;
  if (!matrix) return null;

  return (
    <Wrap>
      <PwaInstallSection />
      <DesktopLinkPrefSection />
      <PushSection businessId={businessId} />
      {!isClient && <WorkHoursNotifySection businessId={businessId} />}
      {!isClient && <WeeklyReviewAutoSection businessId={businessId} />}

      <Section>
        <SectionTitle>{t('notifications.title', '알림 받기')}</SectionTitle>
        <SectionDesc>{t('notifications.desc2', '어떤 일이 생기면 어디로 받을지 정합니다. 기본값은 모든 알림 ON.')}</SectionDesc>

        <Matrix>
          <MatrixHead>
            <HeadCell />
            {CHANNELS.map(ch => (
              <HeadCell key={ch}>
                <ChannelIcon>
                  {ch === 'inbox' && <InboxIcon size={18} />}
                  {ch === 'chat' && <ChatIcon size={18} />}
                  {ch === 'push' && (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/>
                    </svg>
                  )}
                  {ch === 'email' && <MailIcon size={18} />}
                </ChannelIcon>
                <ChannelName>{t(`notifications.ch.${ch}`)}</ChannelName>
              </HeadCell>
            ))}
          </MatrixHead>
          <BulkRow data-testid="notif-bulk-row">
            <EventCell>
              <EventLabel>{t('notifications.bulk.label', '모두 켜기·끄기')}</EventLabel>
              <EventDesc>{t('notifications.bulk.desc', '이 줄의 스위치로 그 열의 알림을 한 번에 바꿉니다.')}</EventDesc>
            </EventCell>
            {CHANNELS.map(ch => {
              const st = columnState(matrix, ch);
              const chName = t(`notifications.ch.${ch}`) as string;
              return (
                <ToggleCell key={ch}>
                  <AutoSaveField type="toggle" onSave={() => persistColumn(ch)}>
                    <BulkSwitch
                      type="button"
                      role="switch"
                      data-testid={`notif-bulk-${ch}`}
                      aria-checked={st === 'mixed' ? 'mixed' : st === 'on'}
                      aria-label={(st === 'on'
                        ? t('notifications.bulk.turnOff', { ch: chName, defaultValue: '{{ch}} 알림 모두 끄기' })
                        : t('notifications.bulk.turnOn', { ch: chName, defaultValue: '{{ch}} 알림 모두 켜기' })) as string}
                      title={(st === 'on' ? t('notifications.bulk.allOn', '모두 켜짐')
                        : st === 'mixed' ? t('notifications.bulk.mixed', '일부만 켜짐') : t('notifications.bulk.allOff', '모두 꺼짐')) as string}
                      $on={st === 'on'}
                      $mixed={st === 'mixed'}
                      onClick={() => flipColumn(ch)}
                    >
                      <BulkKnob $on={st === 'on'} $mixed={st === 'mixed'} />
                    </BulkSwitch>
                  </AutoSaveField>
                </ToggleCell>
              );
            })}
          </BulkRow>
          {/* ★ 2026-09-14 — 서버 matrix 에 **없는 종류는 그리지 않는다.**
              여태 `matrix[ev][ch]` 를 바로 읽어서, 목록이 한 칸이라도 어긋나면 이 화면이 통째로
              크래시했다(실측: `sale` 이 서버 EVENT_KINDS 에만 빠져 있어
              `Cannot read properties of undefined (reading 'inbox')`). 그리고 한 번 죽으면
              다른 화면까지 에러 화면으로 보였다 — **한 줄의 목록 차이가 앱을 막았다.**
              정본은 서버 목록이고(그쪽에 `sale` 을 넣었다), 여기서는 어긋나도 죽지 않게 거른다. */}
          {groupedEvents(EVENTS.filter(ev => !!matrix[ev])).map(g => (
            <React.Fragment key={g.id}>
            <GroupHead data-testid={`notif-group-${g.id}`}>{t(`notifications.group.${g.id}`)}</GroupHead>
            {g.kinds.map(ev => (
            <MatrixRow key={ev}>
              <EventCell>
                <EventLabel>{t(`notifications.eventLabel.${ev}`)}</EventLabel>
                <EventDesc>{t(`notifications.eventDesc.${ev}`)}</EventDesc>
              </EventCell>
              {CHANNELS.map(ch => {
                const enabled = matrix[ev]?.[ch] ?? true;   // 기본 ON (열린 문화) — 없는 칸에 죽지 않는다
                if (!hasCell(ev, ch)) {
                  return (
                    <ToggleCell key={ch}>
                      <NoCell title={t('notifications.noChannel', '이 알림은 이 경로로 보내지 않습니다') as string}
                        aria-label={t('notifications.noChannel', '이 알림은 이 경로로 보내지 않습니다') as string}>—</NoCell>
                    </ToggleCell>
                  );
                }
                return (
                  <ToggleCell key={ch}>
                    {/* 래퍼가 click 을 받아 300ms 뒤 persist 를 부르고 ✓/스피너/! 를 그린다.
                        계약대로 래퍼 안에는 **저장 대상 컨트롤만** 둔다. */}
                    <AutoSaveField type="toggle" onSave={() => persist(ev, ch)}>
                      <Switch
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        $on={enabled}
                        onClick={() => flip(ev, ch)}
                        title={enabled ? t('common.on', 'ON') as string : t('common.off', 'OFF') as string}
                      >
                        <SwitchKnob $on={enabled} />
                      </Switch>
                    </AutoSaveField>
                  </ToggleCell>
                );
              })}
            </MatrixRow>
            ))}
            </React.Fragment>
          ))}
        </Matrix>

        <FooterNote>{t('notifications.footerNote', '확인필요(Inbox)는 PlanQ 안에서 직접 보는 알림 영역입니다. 채팅/이메일은 외부로 나가는 알림.')}</FooterNote>
        {/* ★ 2026-09-14 — 설정이 **무엇을 뜻하는지** 화면이 말한다.
            Irene: *"알림설정에서 메일설정을 다 뺐는데도 메일로 오는데"* — 그때 이 두 가지가 이유였다:
            ① 푸시를 놓쳤을 때 보내던 재알림 메일이 설정을 **일부러 무시**하고 있었다
               (2026-09-14 2차 신고 뒤 **각 항목의 메일 설정을 따르게** 바꿨다 — 전용 스위치는 좁히기만 한다)
            ② 결제·잠금 안내는 끌 수 없다 — 그런데 아무 말이 없어 "관리가 안 된다" 로 보였다. */}
        <FooterNote>
          {t('notifications.pushFallbackNote', '기기 알림이 실패해도 놓치지 않게, 안 읽은 알림을 메일로 한 번 더 보냅니다. 각 항목의 메일 설정을 그대로 따릅니다 — 메일을 끈 항목은 재알림도 오지 않습니다. 이 요약 자체가 싫으면 위의 "푸시 실패 시 메일" 을 끄세요.') as string}
        </FooterNote>
        {!isClient && <FooterNote>
          {t('notifications.alwaysOnNote', '결제·체험 종료·워크스페이스 잠금 안내는 끌 수 없습니다 — 놓치면 워크스페이스가 잠기기 때문입니다.') as string}
        </FooterNote>}
        {!isClient && <PolicyBox>
          <PolicyTitle>{t('notifications.policy.title', '이 매트릭스의 적용 범위')}</PolicyTitle>
          <PolicyItem>
            <PolicyDot />
            <span>{t('notifications.policy.appliesTo', '워크스페이스 멤버에게 가는 알림 (업무 배정·완료·검토, 일정 초대, 멘션, 청구·세금계산서 검토 등) 에만 적용됩니다.')}</span>
          </PolicyItem>
          <PolicyItem>
            <PolicyDot $kind="info" />
            <span>{t('notifications.policy.systemAlways', '가입 인증·비밀번호·서명 OTP 같은 보안 메일은 매트릭스와 무관하게 항상 발송됩니다.')}</span>
          </PolicyItem>
          <PolicyItem>
            <PolicyDot $kind="info" />
            <span>{t('notifications.policy.clientAlways', '고객(외부)에게 가는 청구서·문서 공유·서명 요청 메일도 매트릭스와 무관 — 워크스페이스가 직접 결정한 발송입니다.')}</span>
          </PolicyItem>
        </PolicyBox>}
      </Section>

      {/* 2026-12-07 — 카카오톡·WhatsApp 으로 업무 알림 (docs/messenger-integration/STEP1_OUTBOUND_NOTIFY_DESIGN.md) */}
      {!isClient && businessId && (
        <Section data-testid="messenger-notify">
          <SectionTitle>{t('notifications.messenger.title')}</SectionTitle>
          <SectionDesc>{t('notifications.messenger.desc')}</SectionDesc>
          <MessengerNotifySection businessId={businessId} />
        </Section>
      )}

      {/* 2026-10-22 — 메일함(주소)별로 내가 받을 범위 (docs/MAIL_NOTIFY_PER_ADDRESS_DESIGN.md D5) */}
      {!isClient && businessId && (
        <Section>
          <SectionTitle>{t('notifications.mailPerAccount.title')}</SectionTitle>
          <SectionDesc>{t('notifications.mailPerAccount.desc')}</SectionDesc>
          <MailPerAccountNotifySection
            businessId={businessId}
            mailChannelsOff={!!matrix.mail && Object.values(matrix.mail).every((v) => v === false)}
          />
        </Section>
      )}
    </Wrap>
  );
};

// OS 감지 — 진단 모달의 시스템 별 안내용
function detectOS(): 'mac' | 'windows' | 'ios' | 'android' | 'other' {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent;
  if (isIOSDevice()) return 'ios';   // 아이패드 데스크탑 모드는 UA 가 맥 — 맥 안내가 뜨면 안 된다(utils/device)
  if (/Android/.test(ua)) return 'android';
  if (/Mac OS X/.test(ua)) return 'mac';
  if (/Windows/.test(ua)) return 'windows';
  return 'other';
}

// 사이클 J3 — Web Push 구독 관리 섹션 + 자동 진단 (사이클 N+0 추가)
const PushSection: React.FC<{ businessId: number | null }> = () => {
  const { t } = useTranslation('settings');
  const [permission, setPermission] = React.useState<'granted' | 'denied' | 'default' | 'unsupported' | 'loading'>('loading');
  const [subscribed, setSubscribed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);
  // 자동 진단 — 테스트 발송 후 5초 안에 SW 가 push 받았는지 추적
  const [diagnoseOpen, setDiagnoseOpen] = React.useState(false);
  const pushReceivedRef = React.useRef(false);

  // SW message listener — push 도착 신호 받음
  React.useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handler = (event: MessageEvent) => {
      if (event.data?.type === 'planq:push-received') {
        pushReceivedRef.current = true;
      }
    };
    navigator.serviceWorker.addEventListener('message', handler);
    return () => navigator.serviceWorker.removeEventListener('message', handler);
  }, []);

  React.useEffect(() => {
    (async () => {
      // 네이티브 앱: SW 기반 isPushSupported 는 false 라 native 권한 상태로 판정 (알림 켜기/끄기 UI 유지).
      if (isNativeApp()) {
        const { nativePushStatus } = await import('../../services/nativePush');
        const st = await nativePushStatus();
        setPermission(st === 'prompt' ? 'default' : st === 'unknown' ? 'unsupported' : st);
        setSubscribed(st === 'granted');
        return;
      }
      const { isPushSupported, isSubscribed } = await import('../../services/push');
      const supported = await isPushSupported();
      if (!supported) { setPermission('unsupported'); return; }
      setPermission(Notification.permission);
      setSubscribed(await isSubscribed());
    })();
  }, []);

  // 웹은 Notification.permission, 네이티브는 nativePushStatus 로 권한 재조회 (구독/해지 후 반영).
  const refreshPermission = async () => {
    if (isNativeApp()) {
      const { nativePushStatus } = await import('../../services/nativePush');
      const st = await nativePushStatus();
      setPermission(st === 'prompt' ? 'default' : st === 'unknown' ? 'unsupported' : st);
    } else {
      setPermission(Notification.permission);
    }
  };

  const handleSubscribe = async () => {
    setBusy(true); setMsg(null);
    const { subscribe } = await import('../../services/push');
    const r = await subscribe();
    setMsg(r.ok ? t('push.subscribedMsg', '디바이스에 알림이 켜졌습니다') as string : t('push.errMsg', '알림 켜기 실패: {{r}}', { r: r.reason || '' }) as string);
    await refreshPermission();
    setSubscribed(r.ok);
    setBusy(false);
  };
  const handleUnsubscribe = async () => {
    setBusy(true); setMsg(null);
    const { unsubscribe } = await import('../../services/push');
    await unsubscribe();
    setSubscribed(false);
    setMsg(t('push.unsubscribedMsg', '디바이스 알림이 꺼졌습니다') as string);
    setBusy(false);
  };
  const handleTest = async () => {
    setBusy(true); setMsg(null);
    pushReceivedRef.current = false;  // reset
    const { sendTestPush } = await import('../../services/push');
    const r = await sendTestPush();
    if (r.sent === 0) {
      setMsg(t('push.testNoVapidMsg', 'VAPID 키 미설정 — 운영자 설정 필요') as string);
      setBusy(false);
      return;
    }
    setMsg(t('push.testSentMsg', '테스트 알림 발송 완료 ({{n}})', { n: r.sent }) as string);
    // 5초 timeout — SW 가 push 받았는지 확인. 안 받으면 OS 단 차단 가능성 → 진단 모달
    window.setTimeout(() => {
      if (!pushReceivedRef.current) {
        setDiagnoseOpen(true);
      }
      setBusy(false);
    }, 5000);
  };

  // 미구독 (default-off / granted-off) + 차단 (denied) 일 때 강조 attention 표시.
  // 'unsupported' / 'loading' / subscribed 는 일반 표시.
  const isOff = !subscribed && (permission === 'default' || permission === 'granted');
  const isDenied = permission === 'denied';

  // 데스크탑 앱 — 웹 푸시가 없다(켜기 버튼 대신 «어떻게 오는지» + OS 설정 + 자동 실행). docs/DESKTOP_APP_DESIGN.md §3-5
  if (isDesktopApp()) {
    return (
      <Section>
        <SectionTitle>{t('push.desktop.title', '이 컴퓨터 알림 (데스크탑 앱)')}</SectionTitle>
        <DesktopAppNotifyBody />
      </Section>
    );
  }

  return (
    <Section>
      <SectionTitle>{t('push.title', '디바이스 알림 (Web Push)')}</SectionTitle>
      <SectionDesc>{t('push.desc', '브라우저·모바일 홈화면 PWA 에서 푸시 알림을 받습니다. 사용자가 PlanQ 를 안 보고 있어도 도착.')}</SectionDesc>

      {(isOff || isDenied) && (
        <Attention>
          <AttentionIcon>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
              <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
            </svg>
          </AttentionIcon>
          <AttentionBody>
            <AttentionTitle>
              {isDenied
                ? t('pushPrompt.deniedTitle', '디바이스 알림이 차단되어 있습니다')
                : t('pushPrompt.title', '디바이스 알림이 꺼져 있어요')}
            </AttentionTitle>
            <AttentionDesc>
              {isDenied
                ? t('pushPrompt.deniedDesc', '브라우저 사이트 설정에서 알림을 "허용" 으로 변경하면 받을 수 있습니다.')
                : t('pushPrompt.desc', 'PlanQ 를 안 보고 있을 때도 새 메시지·업무 알림을 받으려면 켜주세요.')}
            </AttentionDesc>
          </AttentionBody>
          {!isDenied && (
            <AttentionCta type="button" onClick={handleSubscribe} disabled={busy}>
              {busy ? t('pushPrompt.enabling', '켜는 중…') : t('pushPrompt.enable', '지금 켜기')}
            </AttentionCta>
          )}
        </Attention>
      )}

      <FooterNote>{t('push.scopeHint', '이 설정은 지금 로그인한 본인 계정 + 이 브라우저(또는 PWA) 1개에만 적용됩니다. 다른 멤버나 다른 디바이스에는 영향 없으며, 디바이스마다 따로 켜야 합니다.')}</FooterNote>
      {permission === 'unsupported' && <FooterNote>{t('push.unsupportedMsg', '이 브라우저는 푸시 알림을 지원하지 않습니다.')}</FooterNote>}

      {subscribed && (
        <ActionsRow>
          <SecondaryBtn type="button" onClick={handleUnsubscribe} disabled={busy}>
            {t('push.unsubscribeBtn', '이 디바이스 알림 끄기')}
          </SecondaryBtn>
          <TertiaryBtn type="button" onClick={handleTest} disabled={busy}>
            {t('push.testBtn', '테스트 알림 받기')}
          </TertiaryBtn>
        </ActionsRow>
      )}

      {msg && <ResultNote>{msg}</ResultNote>}
      {diagnoseOpen && (
        <PushDiagnoseModal os={detectOS()} onClose={() => setDiagnoseOpen(false)} onRetry={() => { setDiagnoseOpen(false); handleTest(); }} />
      )}
    </Section>
  );
};

// 자동 진단 모달 — 발송 후 5초 안에 알림 안 도착 → OS 별 안내
const PushDiagnoseModal: React.FC<{ os: ReturnType<typeof detectOS>; onClose: () => void; onRetry: () => void }> = ({ os, onClose, onRetry }) => {
  const { t } = useTranslation('settings');
  return (
    <DiagBackdrop onClick={onClose}>
      <DiagCard onClick={(e) => e.stopPropagation()} role="dialog" aria-label={t('pushDiag.aria', '알림 진단') as string}>
        <DiagHead>
          <DiagTitle>{t('pushDiag.title', '알림이 도착하지 않았어요') as string}</DiagTitle>
          <DiagClose onClick={onClose} aria-label={t('common:close', '닫기') as string}>×</DiagClose>
        </DiagHead>
        <DiagBody>
          <DiagDesc>{t('pushDiag.desc', '서버는 정상 발송했지만 시스템 단에서 차단된 것 같습니다. 아래 단계로 점검하면 해결됩니다.') as string}</DiagDesc>
          {/* ★ 앱 화면 모드 자가 진단 (2026-08-25) — "위아래 흰 띠" 신고 때 앱이 스스로 답하게 한다.
              전체화면 = capacitor contentInset:'never' 가 적용된 새 빌드.
              인셋 = WebView 가 상태바 아래에서 시작하는 옛 빌드 → 새 IPA 설치가 필요하다는 뜻.
              CSS 로는 고칠 수 없는 구간이라, 이 한 줄이 있고 없고가 진단 시간을 가른다. */}
          <DiagEnv>{(() => {
            const [mode, sh, vh] = nativeEnvLabel().split('|');
            const label = mode === 'web'
              ? t('pushDiag.envWeb', { defaultValue: 'Web / PWA' })
              : mode === 'inset'
                ? t('pushDiag.envInset', { sh, vh, defaultValue: '앱 · 인셋 (구버전 빌드 · 화면 {{sh}} / 표시 {{vh}})' })
                : t('pushDiag.envFull', { sh, vh, defaultValue: '앱 · 전체화면 (화면 {{sh}} / 표시 {{vh}})' });
            return `${t('pushDiag.env', { defaultValue: '실행 환경' })}: ${label}`;
          })()}</DiagEnv>
          {os === 'mac' && (
            <DiagSteps>
              <li><Trans i18nKey="pushDiag.mac.1" ns="settings" components={{ 1: <strong /> }} defaults='<1>macOS 시스템 환경설정</1> → <1>알림</1> → <1>Google Chrome</1> → "알림 허용" + "사운드 재생" ON' /></li>
              <li><Trans i18nKey="pushDiag.mac.2" ns="settings" components={{ 1: <strong /> }} defaults='화면 우상단 <1>제어 센터</1> → 집중 모드(방해 금지) <1>OFF</1>' /></li>
              <li><Trans i18nKey="pushDiag.mac.3" ns="settings" components={{ 1: <strong />, 2: <code /> }} defaults='Chrome 주소창에 <2>chrome://settings/content/notifications</2> → planq.kr 이 <1>"허용"</1> 목록에 있는지 확인' /></li>
              <li><Trans i18nKey="pushDiag.mac.4" ns="settings" components={{ 1: <strong /> }} defaults='Chrome → 설정 → 시스템 → <1>"Chrome 종료 후에도 백그라운드 앱 실행" ON</1>' /></li>
            </DiagSteps>
          )}
          {os === 'windows' && (
            <DiagSteps>
              <li><Trans i18nKey="pushDiag.windows.1" ns="settings" components={{ 1: <strong /> }} defaults='<1>Windows 설정</1> → 시스템 → 알림 → "알림 받기" + Chrome 알림 허용 ON' /></li>
              <li><Trans i18nKey="pushDiag.windows.2" ns="settings" components={{ 1: <strong /> }} defaults='집중 지원(Focus Assist) <1>OFF</1>' /></li>
              <li><Trans i18nKey="pushDiag.windows.3" ns="settings" components={{ 1: <strong />, 2: <code /> }} defaults='Chrome 주소창 <2>chrome://settings/content/notifications</2> → planq.kr <1>"허용"</1>' /></li>
            </DiagSteps>
          )}
          {os === 'ios' && (
            <DiagSteps>
              <li>{t('pushDiag.ios.1', '홈 화면에 PlanQ 추가했는지 확인 (Safari 공유 → "홈 화면에 추가")') as string}</li>
              <li>{t('pushDiag.ios.2', 'iOS 설정 → 알림 → PlanQ → "알림 허용" + "사운드"·"배지" ON') as string}</li>
              <li>{t('pushDiag.ios.3', '방해 금지 모드 / 집중 모드 OFF') as string}</li>
            </DiagSteps>
          )}
          {os === 'android' && (
            <DiagSteps>
              <li>{t('pushDiag.android.1', 'Android 설정 → 앱 → Chrome 또는 PlanQ → 알림 ON') as string}</li>
              <li>{t('pushDiag.android.2', '방해 금지 모드 OFF') as string}</li>
              <li>{t('pushDiag.android.3', '배터리 최적화에서 Chrome 제외') as string}</li>
            </DiagSteps>
          )}
          {os === 'other' && (
            <DiagSteps>
              <li>{t('pushDiag.other.1', '브라우저 알림 권한이 "허용" 인지 확인') as string}</li>
              <li>{t('pushDiag.other.2', 'OS 시스템 알림 설정에서 브라우저 알림 ON') as string}</li>
              <li>{t('pushDiag.other.3', '방해 금지 모드 OFF') as string}</li>
            </DiagSteps>
          )}
          {os === 'mac' && (
            <DiagShortcut href="x-apple.systempreferences:com.apple.preference.notifications" target="_blank" rel="noreferrer">
              {t('pushDiag.macOpenSettings', 'macOS 알림 설정 직접 열기 →') as string}
            </DiagShortcut>
          )}
        </DiagBody>
        <DiagFooter>
          <DiagPrimary type="button" onClick={onRetry}>{t('pushDiag.retry', '다시 테스트') as string}</DiagPrimary>
          <DiagSecondary type="button" onClick={onClose}>{t('common:close', '닫기') as string}</DiagSecondary>
        </DiagFooter>
      </DiagCard>
    </DiagBackdrop>
  );
};

const DiagBackdrop = styled.div`position: fixed; inset: var(--pq-popup-top, 0px) 0 0; background: rgba(15,23,42,0.5); z-index: 3000; display: flex; align-items: center; justify-content: center; padding: 20px;`;
const DiagCard = styled.div`background: #FFFFFF; border-radius: 14px; max-width: 520px; width: 100%; box-shadow: 0 12px 32px rgba(15,23,42,0.18); display: flex; flex-direction: column; max-height: 90vh; overflow: hidden;`;
const DiagHead = styled.div`display: flex; align-items: center; justify-content: space-between; padding: 18px 20px 12px; border-bottom: 1px solid #E2E8F0;`;
const DiagTitle = styled.h3`margin: 0; font-size: 1rem; font-weight: 700; color: #0F172A;`;
const DiagClose = styled.button`background: none; border: none; font-size: 1.375rem; line-height: 1; color: #64748B; cursor: pointer; padding: 4px 8px; &:hover { color: #0F172A; }`;
const DiagBody = styled.div`padding: 16px 20px; overflow-y: auto;`;
const DiagDesc = styled.p`margin: 0 0 14px; font-size: 0.8125rem; color: #334155; line-height: 1.55;`;
const DiagSteps = styled.ol`margin: 0 0 14px; padding-left: 22px; font-size: 0.8125rem; color: #334155; line-height: 1.7;
  li { margin-bottom: 6px; }
  code { background: #F1F5F9; padding: 1px 6px; border-radius: 4px; font-size: 0.75rem; color: #0F766E; }
`;
const DiagShortcut = styled.a`display: inline-flex; align-items: center; gap: 6px; font-size: 0.8125rem; font-weight: 600; color: #0F766E; text-decoration: none; padding: 8px 12px; background: #F0FDFA; border: 1px solid #CCFBF1; border-radius: 8px; margin-top: 4px; &:hover { background: #CCFBF1; }`;
const DiagFooter = styled.div`display: flex; gap: 8px; justify-content: flex-end; padding: 12px 20px 16px; border-top: 1px solid #E2E8F0;`;
const DiagPrimary = styled.button`height: 36px; padding: 0 16px; background: #14B8A6; color: #FFFFFF; border: none; border-radius: 8px; font-size: 0.8125rem; font-weight: 700; cursor: pointer; &:hover { background: #0D9488; }`;
const DiagSecondary = styled.button`height: 36px; padding: 0 16px; background: #FFFFFF; color: #334155; border: 1px solid #CBD5E1; border-radius: 8px; font-size: 0.8125rem; font-weight: 500; cursor: pointer; &:hover { background: #F8FAFC; }`;

const NoCell = styled.span`display:inline-flex; align-items:center; justify-content:center; min-width:36px; color:#CBD5E1; font-size:0.875rem;`;

export default NotificationSettings;

// ─── styled ───
const Wrap = styled.div`display: flex; flex-direction: column; gap: 14px;`;
const Loading = styled.div`text-align: center; padding: 40px; color: #94A3B8; font-size: 0.8125rem;`;
const ErrorBanner = styled.div`padding: 10px 14px; background: #FEF2F2; border: 1px solid #FECACA; color: #991B1B; border-radius: 8px; font-size: 0.75rem;`;
const Section = styled.section`
  background: #fff; border: 1px solid #E2E8F0; border-radius: 12px; padding: 18px 20px;
  display: flex; flex-direction: column; gap: 12px;
`;
const SectionTitle = styled.h3`font-size: 0.9375rem; font-weight: 700; color: #0F172A; margin: 0;`;
const SectionDesc = styled.div`font-size: 0.75rem; color: #64748B;`;
const Matrix = styled.div`
  display: flex; flex-direction: column; gap: 0;
`;
const MatrixHead = styled.div`
  display: grid; grid-template-columns: minmax(160px, 1fr) repeat(4, 84px);
  /* 폰 — 160 + 84*4 = 496px 라 375px 화면을 넘겨 오른쪽으로 삐져나갔다(2026-08-25 실측).
     라벨을 줄이고 채널 칸을 좁혀 화면 안에 넣는다(96 + 56*4 = 320px). */
  /* 2026-10-22 — 그래도 360px 에서 설명 칸이 55px 로 짓눌려 한 줄 설명이 4~5줄이 됐다.
     폰은 종류 이름·설명을 한 줄 전폭(EventCell grid-column 1/-1)에 두고 스위치 4개를 그 아래 같은 열에 세운다. */
  @media (max-width: 640px) { grid-template-columns: repeat(4, 1fr); }
  border-bottom: 1px solid #E2E8F0;
`;
const HeadCell = styled.div`
  padding: 12px 14px; text-align: center;
  @media (max-width: 640px) { padding: 10px 4px; &:empty { display: none; } }
  display: flex; flex-direction: column; align-items: center; gap: 4px;
`;
const ChannelIcon = styled.div`
  display: inline-flex; align-items: center; justify-content: center;
  color: #475569; height: 18px;
`;
const ChannelName = styled.div`font-size: 0.6875rem; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.4px;`;
const MatrixRow = styled.div`
  display: grid; grid-template-columns: minmax(160px, 1fr) repeat(4, 84px);
  /* 폰 — 160 + 84*4 = 496px 라 375px 화면을 넘겨 오른쪽으로 삐져나갔다(2026-08-25 실측).
     라벨을 줄이고 채널 칸을 좁혀 화면 안에 넣는다(96 + 56*4 = 320px). */
  /* 2026-10-22 — 그래도 360px 에서 설명 칸이 55px 로 짓눌려 한 줄 설명이 4~5줄이 됐다.
     폰은 종류 이름·설명을 한 줄 전폭(EventCell grid-column 1/-1)에 두고 스위치 4개를 그 아래 같은 열에 세운다. */
  @media (max-width: 640px) { grid-template-columns: repeat(4, 1fr); }
  border-top: 1px solid #F1F5F9;
  &:first-child { border-top: none; }
  &:hover { background: #FAFBFC; }
`;
// 열 일괄 줄 — 머리줄 바로 아래, 연한 바탕으로 «이 열 전체» 로 읽히게.
// 묶음 소제목 — 표 전폭 한 줄(폰도 같은 줄)
const GroupHead = styled.div`
  padding: 14px 14px 6px; font-size: 0.75rem; font-weight: 700; color: #0F766E; letter-spacing: 0.2px;
  border-top: 1px solid #E2E8F0; background: #FFFFFF;
  @media (max-width: 640px) { padding: 14px 0 4px; }
`;
const BulkRow = styled(MatrixRow)`
  background: #F8FAFC;
  border-bottom: 1px solid #E2E8F0;
  &:hover { background: #F8FAFC; }
`;
// 일부만 켜짐 — 손잡이를 가운데에, 바탕은 연한 민트(켜짐·꺼짐과 구별)
const BulkSwitch = styled(Switch)<{ $mixed: boolean }>`
  ${p => p.$mixed ? 'background: #99E2D8;' : ''}
`;
const BulkKnob = styled(SwitchKnob)<{ $mixed: boolean }>`
  ${p => p.$mixed ? 'left: 10px;' : ''}
`;
const EventCell = styled.div`padding: 14px 14px; display: flex; flex-direction: column; gap: 2px;
  @media (max-width: 640px) { grid-column: 1 / -1; padding: 12px 0 4px; min-width: 0; }`;
const EventLabel = styled.div`font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
const EventDesc = styled.div`font-size: 0.6875rem; color: #94A3B8; line-height: 1.4;`;
const ToggleCell = styled.div`padding: 14px 0; display: flex; align-items: center; justify-content: center;
  @media (max-width: 640px) { padding: 2px 0 12px; }`;
// $saving 은 없앴다 — 저장 중 표시는 AutoSaveField 의 스피너가 맡는다(한 곳에서).
const FooterNote = styled.div`
  font-size: 0.6875rem; color: #94A3B8; line-height: 1.5;
  padding-top: 4px;
`;
const PolicyBox = styled.div`
  margin-top: 4px; display: flex; flex-direction: column; gap: 6px;
`;
const PolicyTitle = styled.div`
  font-size: 0.6875rem; font-weight: 700; color: #475569;
  text-transform: uppercase; letter-spacing: 0.4px; margin-bottom: 2px;
`;
const PolicyItem = styled.div`
  display: flex; gap: 8px; align-items: flex-start;
  font-size: 0.75rem; color: #64748B; line-height: 1.5;
`;
const PolicyDot = styled.span<{ $kind?: 'info' }>`
  flex-shrink: 0; margin-top: 6px; width: 5px; height: 5px;
  border-radius: 50%; background: ${(p) => p.$kind === 'info' ? '#CBD5E1' : '#14B8A6'};
`;

// PushSection 강조 영역
const Attention = styled.div`
  display: grid;
  grid-template-columns: 40px 1fr auto;
  gap: 12px;
  align-items: center;
  padding: 14px 16px;
  background: #FFF7ED;
  border: 1px solid #FED7AA;
  border-radius: 10px;
  margin-top: 4px;
  /* 폰 — 버튼이 오른쪽 칸을 먹어 설명이 109px 로 짓눌렸다. 버튼은 아래 줄 전폭으로 */
  @media (max-width: 640px) { grid-template-columns: 40px 1fr; }
`;
const AttentionIcon = styled.div`
  width: 40px; height: 40px;
  display: flex; align-items: center; justify-content: center;
  background: #FFEDD5;
  color: #C2410C;
  border-radius: 8px;
`;
const AttentionBody = styled.div`min-width: 0; display: flex; flex-direction: column; gap: 2px;`;
const AttentionTitle = styled.div`font-size: 0.8125rem; font-weight: 700; color: #9A3412; line-height: 1.3;`;
const AttentionDesc = styled.div`font-size: 0.75rem; color: #7C2D12; line-height: 1.4;`;
const AttentionCta = styled.button`
  height: 36px; padding: 0 16px;
  @media (max-width: 640px) { grid-column: 1 / -1; }
  background: #14B8A6; color: #FFFFFF; border: none; border-radius: 8px;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  transition: background 0.15s;
  &:hover:not(:disabled) { background: #0D9488; }
  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;
const ActionsRow = styled.div`
  display: flex; gap: 8px; margin-top: 12px;
`;
const SecondaryBtn = styled.button`
  height: 32px; padding: 0 14px;
  background: transparent; color: #475569;
  border: 1px solid #E2E8F0; border-radius: 6px;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { background: #F8FAFC; }
  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;
const TertiaryBtn = styled.button`
  height: 32px; padding: 0 14px;
  background: #F0FDFA; color: #0D9488;
  border: 1px solid #99F6E4; border-radius: 6px;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { background: #CCFBF1; }
  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;
const ResultNote = styled.div`
  font-size: 0.6875rem; color: #0D9488; margin-top: 12px; line-height: 1.5;
`;

const DiagEnv = styled.div`
  margin: 6px 0 10px;
  padding: 6px 10px;
  font-size: 0.75rem;
  color: #475569;
  background: #F8FAFC;
  border: 1px solid #E2E8F0;
  border-radius: 6px;
  word-break: break-all;
`;
