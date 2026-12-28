import React, { useMemo, useState } from 'react';
import styled, { css } from 'styled-components';
import CueStar from '../Common/CueStar';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { TodoItem, TodoPriority } from '../../services/dashboard';
import { groupByPriority, PRIORITY_LIST } from '../../services/dashboard';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { useIsClientHere } from '../../hooks/useWorkspaceCue';
import EmptyState from '../Common/EmptyState';
import PlanStatusNotice, { isPlanStatusNotice } from './PlanStatusNotice';
import { askCue } from '../../utils/cueAsk';
import { isEnterAction } from '../../utils/imeKey';
import { formatDayTime } from '../../utils/dateFormat';

/* ─────────────────────────────────────────────
   우선순위 컬러 토큰
   ──────────────────────────────────────────── */
const PRIORITY_COLOR: Record<TodoPriority, { dot: string; bg: string; label: string; hint: string }> = {
  urgent:  { dot: '#F43F5E', bg: '#FEF2F2', label: '#B91C1C', hint: '#9F1239' },
  today:   { dot: '#F59E0B', bg: '#FFFBEB', label: '#B45309', hint: '#92400E' },
  waiting: { dot: '#64748B', bg: '#F8FAFC', label: '#334155', hint: '#475569' },
  week:    { dot: '#14B8A6', bg: '#F0FDFA', label: '#0F766E', hint: '#115E59' },
};

/* ─────────────────────────────────────────────
   Icon set — feather style
   ──────────────────────────────────────────── */
const IconTask = () => (<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>);
const IconEvent = () => (<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>);
const IconInvite = () => (<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>);
const IconMention = () => (<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/></svg>);
const IconEmail = () => (<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>);
const IconChat = () => (<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>);
const IconBill = () => (<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>);
const IconSign = () => (<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></svg>);
const IconCash = () => (<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/><line x1="6" y1="15" x2="10" y2="15"/></svg>);
const IconReceipt = () => (<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16l3-2 3 2 3-2 3 2 3-2V8z"/><line x1="9" y1="10" x2="15" y2="10"/><line x1="9" y1="14" x2="15" y2="14"/></svg>);
// 휴가 — 달력에서 하루가 빠진 모양 (승인 대기)
const IconLeave = () => (<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="9" y1="16" x2="15" y2="16"/></svg>);
// Q sale — 사람(고객) + 말풍선. 업무·메일 아이콘과 구별돼야 목록에서 출처가 읽힌다.
const IconSale = () => (<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>);
const IconChevron = () => (<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6"/></svg>);

// 대시보드 «확인 필요» 미리보기도 같은 아이콘을 쓴다(새로 그리지 않는다 — ui-components.md)
export function TypeIcon({ type }: { type: TodoItem['type'] }) {
  if (type === 'task') return <IconTask />;
  if (type === 'event') return <IconEvent />;
  if (type === 'invite') return <IconInvite />;
  if (type === 'email') return <IconEmail />;
  if (type === 'task_candidate') return <CueStar size={14} />;
  if (type === 'invoice') return <IconBill />;
  if (type === 'invoice_draft') return <IconBill />;  // 발행 대기 정기 청구서 초안
  if (type === 'signature') return <IconSign />;
  if (type === 'payment_notify') return <IconCash />;
  if (type === 'tax_invoice') return <IconReceipt />;
  if (type === 'leave') return <IconLeave />;
  if (type === 'planq_subscription') return <IconCash />;  // PlanQ 구독 청구 (받는 청구)
  if (type === 'sale') return <IconSale />;                 // Q sale — 영업 확인 항목
  if (type === 'booking') return <IconEvent />;             // 상담 신청 — 일정이다(고객이 시간을 골랐다)
  if (type === 'chat') return <IconChat />;                 // Q Talk — 안 읽은 대화방
  return <IconMention />;
}

/* ─────────────────────────────────────────────
   Due label (tz-aware)
   ──────────────────────────────────────────── */
function formatDue(
  item: TodoItem,
  t: ReturnType<typeof useTranslation>['t'],
  fmt: ReturnType<typeof useTimeFormat>,
): string {
  if (!item.dueAt) return '';
  const due = new Date(item.dueAt);
  const now = new Date();
  const diffMs = due.getTime() - now.getTime();
  const diffH = Math.round(diffMs / 3600 / 1000);
  const diffD = Math.round(diffMs / 86400 / 1000);

  if (diffMs < 0) {
    const absH = Math.abs(diffH);
    if (absH < 24) return t('todo.dueLabel.overdueHours', { hours: absH });
    return t('todo.dueLabel.overdue', { days: Math.abs(diffD) });
  }
  const hhmm = fmt.formatTime(due);
  if (diffD === 0) return t('todo.dueLabel.today', { time: hhmm });
  if (diffD === 1) return t('todo.dueLabel.tomorrow', { time: hhmm });
  return t('todo.dueLabel.inDays', { days: diffD });
}

// 발생 시점 — 사용자: "이 알림이 어느 날인지" 즉시 인지
function formatRelativeTime(iso: string | null | undefined, t: ReturnType<typeof useTranslation>['t']): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return '';
  const diffMs = Date.now() - dt.getTime();
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return t('todo.relTime.now', '방금');
  const min = Math.floor(sec / 60);
  if (min < 60) return t('todo.relTime.minAgo', { m: min });
  const hr = Math.floor(min / 60);
  if (hr < 24) return t('todo.relTime.hourAgo', { h: hr });
  const day = Math.floor(hr / 24);
  if (day < 7) return t('todo.relTime.dayAgo', { d: day });
  // 7일 이상 — 절대 날짜 (M/D)
  return `${dt.getMonth() + 1}/${dt.getDate()}`;
}

/* ─────────────────────────────────────────────
   Component
   ──────────────────────────────────────────── */
// 카테고리 그룹 — "전체" 탭에서 무엇에 대한 일인지 먼저 보이게 한다 (업무·메일·서명·청구).
const CATEGORY_OF: Record<string, string> = {
  task: 'work', event: 'work', invite: 'work', mention: 'work',
  // 휴가 승인 — 여기 없으면 '전체' 탭(카테고리 묶음)에서 어느 섹션에도 안 들어가 **사라진다**(상태값 규약)
  leave: 'work',
  email: 'mail',
  // Q sale — 여기 없으면 '전체' 탭 그룹에서 어느 섹션에도 안 들어가 **목록에서 사라진다**
  sale: 'sale',
  // 상담 신청 — 고객을 향한 응답이라 영업 묶음이다. 여기 없으면 '전체' 탭에서 **사라진다**(상태값 규약).
  booking: 'sale',
  chat: 'chat',
  signature: 'signature',
  invoice: 'billing', invoice_draft: 'billing', payment_notify: 'billing',
  tax_invoice: 'billing', planq_subscription: 'billing',
};
const CATEGORY_LIST = ['work', 'mail', 'sale', 'chat', 'signature', 'billing'] as const;
const PRIORITY_RANK: Record<string, number> = { urgent: 0, today: 1, waiting: 2, week: 3 };

interface Props {
  items: TodoItem[];
  loading?: boolean;
  /** 'priority' = 긴급·오늘… (기본) · 'category' = 업무·메일·서명·청구 */
  groupBy?: 'priority' | 'category';
  /** 페이지가 이미 같은 제목을 달고 있으면 리스트 헤더는 중복 → 숨긴다 */
  hideHeader?: boolean;
  /** 목록에 담기지 않은 건수 — 종류별 상한(30) 때문에 가려진 것.
   *  ★ 숫자는 안 자르고 목록만 자르므로, 가려진 게 있으면 **반드시 말해야** 한다.
   *    안 그러면 배지 51 · 목록 35 가 되어 사용자가 또 "숫자가 안 맞는다" 를 겪는다. */
  hiddenCount?: number;
  onOpenDrawer?: (item: TodoItem) => void;
  onInviteAction?: (item: TodoItem) => void;
}

const TodoList: React.FC<Props> = ({ items, hiddenCount = 0, loading, groupBy = 'priority', hideHeader, onOpenDrawer, onInviteAction }) => {
  const { t } = useTranslation('dashboard');
  const isClient = useIsClientHere();   // 고객에게는 «Cue» 가 아니라 «도움말»(D124)
  const [planNoticeOpen, setPlanNoticeOpen] = useState(false);
  const navigate = useNavigate();
  const fmt = useTimeFormat();

  const groups = useMemo(() => groupByPriority(items), [items]);

  if (loading) {
    return (
      <Shell>
        <Header>
          <Title>{t('todo.title')}</Title>
        </Header>
        {/* data-testid — 검사 하니스가 "재진입에 또 로딩되는가"를 판정하는 신호(CLAUDE.md §17).
            이 표식이 사라지면 canary-mobile-boot 의 revisit 검사가 눈이 먼다. */}
        <Skeleton data-testid="todo-skeleton" />
      </Shell>
    );
  }

  if (items.length === 0) {
    return (
      <Shell>
        <Header>
          <Title>{t('todo.title')}</Title>
        </Header>
        <EmptyState
          icon={<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>}
          title={t('todo.emptyTitle')}
          description={t('todo.emptySub')}
          secondaryCtaLabel={(isClient ? t('todo.emptyHelp') : t('todo.emptyAskCue', 'Cue')) as string}
          onSecondaryCta={() => askCue(t('todo.help.cuePrefill') as string)}
        />
      </Shell>
    );
  }

  const handleClick = (it: TodoItem) => {
    if (isPlanStatusNotice(it)) { setPlanNoticeOpen(true); return; }  // 앱 안 구독 항목 — 링크 없음(3.1.1), 안내만
    // Cue 가 거절한 일 — 거절 이유·다른 방법은 Cue 방 카드에 있다(서버가 켜졌을 때만 이 항목이 온다)
    if (it.verb === 'cue_declined' && it.cue_job_id) { navigate(`/talk?cue=1&job=${it.cue_job_id}`); return; }
    if (it.drawer && onOpenDrawer) {
      onOpenDrawer(it);
      return;
    }
    if (it.link) {
      // 서명 페이지는 새 탭 (인증 없이 별도 진입)
      if (it.type === 'signature' && it.link.startsWith('/sign/')) {
        window.open(it.link, '_blank', 'noopener,noreferrer');
        return;
      }
      navigate(it.link);
    }
  };

  // 섹션 = 우선순위(기본) 또는 카테고리(전체 탭). 카테고리 안에서는 긴급한 것부터.
  const sections = groupBy === 'category'
    ? CATEGORY_LIST.map((cat) => ({
        key: cat,
        label: t(`todo.tab.${cat}`, { work: '업무', mail: '메일', sale: '영업', chat: '채팅', signature: '서명', billing: '청구' }[cat]) as string,
        hint: '',
        color: PRIORITY_COLOR.week,
        list: items
          .filter((it) => CATEGORY_OF[it.type] === cat)
          .slice()
          .sort((a, b) => (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9)),
      }))
    : PRIORITY_LIST.map((pri) => ({
        key: pri,
        label: t(`todo.priority.${pri}`) as string,
        hint: t(`todo.priorityHint.${pri}`) as string,
        color: PRIORITY_COLOR[pri],
        list: groups[pri],
      }));

  return (
    <Shell>
      {!hideHeader && (
        <Header>
          <Title>{t('todo.title')}</Title>
          <Count>{t('todo.count', { count: items.length + hiddenCount })}</Count>
        </Header>
      )}
      {hiddenCount > 0 && (
        <HiddenNote data-testid="todo-hidden-note">
          {t('todo.hidden', { count: hiddenCount })}
        </HiddenNote>
      )}

      {sections.map(sec => {
        const list = sec.list;
        if (list.length === 0) return null;
        const color = sec.color;
        return (
          <Section key={sec.key}>
            <SectionHead>
              <Dot style={{ background: color.dot }} />
              <SectionLabel style={{ color: color.label }}>
                {sec.label}
              </SectionLabel>
              <SectionCount>{list.length}</SectionCount>
              {sec.hint && <SectionHint>{sec.hint}</SectionHint>}
            </SectionHead>

            <Cards>
              {list.map(it => (
                <Card
                  key={it.id}
                  $urgent={it.priority === 'urgent'}
                  onClick={() => handleClick(it)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (isEnterAction(e) || e.key === ' ') handleClick(it); }}
                >
                  <CardIcon $color={color.dot}>
                    <TypeIcon type={it.type} />
                  </CardIcon>
                  <CardBody>
                    {/* 2026-10-01 (Irene) — 윗줄 = 할 일·마감·시각·사람, 둘째 줄 = 제목. 폰에서 동사 칩이 폭을 먹어
                        제목이 잘렸다 — 목록에서 찾는 것은 결국 제목이라 한 줄을 통째로 준다.
                        워크스페이스 칩은 뺐다: 확인필요는 «지금 워크스페이스» 만 보인다(2026-09-10 범위 계약)라
                        모든 줄에 같은 이름이 붙을 뿐이었다. 초대 항목은 제목에 이미 워크스페이스 이름이 있다. */}
                    <CardMeta $wrap={!!it.context_line} data-testid="todo-card-meta">
                      {/* 카테고리로 묶으면(전체 탭) 우선순위 그룹 제목이 없다 → 카드가 스스로 말해야 한다.
                          여태 좌측 빨간 라인만 있어서 그 라인이 왜 있는지 알 수 없었다 (Irene). */}
                      {groupBy === 'category' && (
                        <PriorityChip $priority={it.priority}>{t(`todo.priority.${it.priority}`)}</PriorityChip>
                      )}
                      <Verb>{t(`todo.verb.${it.verb}`, { defaultValue: it.verb })}</Verb>
                      {/* 외부컨펌은 할 일을 바꾸지 않는다 — 단계만 알린다 (Irene 2026-09-11) */}
                      {it.stage === 'external_review' && (
                        <StageChip data-testid="todo-stage-external-review">{t('todo.stage.external_review', '외부컨펌중')}</StageChip>
                      )}
                      {it.dueAt && <DueBadge $priority={it.priority}>{formatDue(it, t, fmt)}</DueBadge>}
                      {it.createdAt && <CreatedChip title={formatDayTime(it.createdAt, { year: 'always' })}>{formatRelativeTime(it.createdAt, t)}</CreatedChip>}
                      {/* 채팅 — 항목은 방 1개지만 "몇 건 쌓였는지" 는 알려준다 */}
                      {it.type === 'chat' && !!it.count && (
                        <CtxText data-testid="todo-chat-unread">
                          {t('todo.chatUnread', { count: it.count, defaultValue: '안 읽음 {{count}}건' })}
                        </CtxText>
                      )}
                      {it.context && !it.context_line && <CtxText>{it.context}</CtxText>}
                      {it.meta?.responsible_name && (
                        <CtxText data-testid="todo-mail-responsible">{t('todo.mailResponsible', { name: it.meta.responsible_name })}</CtxText>
                      )}
                    </CardMeta>
                    <Subject data-testid="todo-card-title">{it.subject}</Subject>
                    {it.context && it.context_line && <CtxLine data-testid="todo-card-context-line">{it.context}</CtxLine>}
                  </CardBody>
                  <CardRight>
                    {it.inline === 'invite' ? (
                      <>
                        <InlineBtn type="button" $variant="primary" data-testid="todo-invite-accept"
                          onClick={(e) => { e.stopPropagation(); onInviteAction?.(it); }}>
                          {t('todo.action.accept')}
                        </InlineBtn>
                      </>
                    ) : (
                      // task ack/confirm 행 액션 버튼 제거 — Card 클릭 → 우측 drawer 에서 확인/처리
                      // invite 만 drawer 없으므로 inline 유지
                      <Chevron aria-hidden="true"><IconChevron /></Chevron>
                    )}
                  </CardRight>
                </Card>
              ))}
            </Cards>
          </Section>
        );
      })}
      <PlanStatusNotice open={planNoticeOpen} onClose={() => setPlanNoticeOpen(false)} />
    </Shell>
  );
};

export default TodoList;

/* ─────────────────────────────────────────────
   Styles
   ──────────────────────────────────────────── */
const Shell = styled.section`
  background: #FFFFFF;
  border: 1px solid #E2E8F0;
  border-radius: 12px;
  padding: 20px 20px 8px;
`;

const Header = styled.header`
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid #F1F5F9;
  margin-bottom: 12px;
`;

const Title = styled.h2`
  font-size: 1rem;
  font-weight: 700;
  color: #0F172A;
  margin: 0;
  letter-spacing: -0.2px;
`;

const Count = styled.span`
  font-size: 0.75rem;
  color: #64748B;
  font-weight: 500;
`;
/* 가려진 건수 안내 — 목록 위 한 줄. 배지 숫자와 목록 길이가 다른 이유를 여기서 설명한다. */
const HiddenNote = styled.p`
  margin: 0 0 8px;
  padding: 7px 10px;
  border-radius: 8px;
  background: #F8FAFC;
  font-size: 0.75rem;
  line-height: 1.5;
  color: #475569;
`;


const Skeleton = styled.div`
  height: 80px;
  background: linear-gradient(90deg, #F1F5F9 0%, #E2E8F0 50%, #F1F5F9 100%);
  background-size: 200% 100%;
  animation: sh 1.6s linear infinite;
  border-radius: 8px;
  @keyframes sh { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
`;

const Section = styled.div`
  margin-bottom: 12px;
`;

const SectionHead = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 4px;
`;

const Dot = styled.span`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
`;

const SectionLabel = styled.span`
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.2px;
`;

const SectionCount = styled.span`
  font-size: 0.6875rem;
  color: #64748B;
  background: #F1F5F9;
  border-radius: 999px;
  padding: 1px 7px;
  font-weight: 600;
`;

const SectionHint = styled.span`
  font-size: 0.6875rem;
  color: #94A3B8;
  margin-left: auto;
`;

const Cards = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

const Card = styled.li<{ $urgent?: boolean }>`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  background: #FFFFFF;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  cursor: pointer;
  transition: border-color 0.12s, background 0.12s, transform 0.12s;

  &:hover {
    border-color: #CBD5E1;
    background: #F8FAFC;
  }
  &:focus-visible {
    outline: 2px solid #14B8A6;
    outline-offset: 2px;
  }

  ${props => props.$urgent && css`
    border-left: 3px solid #F43F5E;
  `}
`;

const CardIcon = styled.div<{ $color: string }>`
  width: 28px;
  height: 28px;
  border-radius: 6px;
  background: ${p => `${p.$color}14`};
  color: ${p => p.$color};
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
`;

const CardBody = styled.div`
  flex: 1;
  min-width: 0;
`;

// 윗줄 — 할 일·마감·시각·사람. 줄바꿈하지 않는다(카드 높이가 데이터에 따라 흔들리지 않게) — 넘치면 사람·주소부터 줄인다.
// 예외 $wrap = 이어지는 업무 줄(context_line): 할 일 칩이 길어 폰에서 마감 칩이 잘린다 → 칩을 다음 줄로 감고, 설명은 제목 아래 CtxLine 으로.
const CardMeta = styled.div<{ $wrap?: boolean }>`
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
  font-size: 0.75rem;
  color: #64748B;
  white-space: nowrap;
  overflow: hidden;
  min-width: 0;
  ${p => p.$wrap && 'flex-wrap: wrap; row-gap: 4px; & > * { max-width: 100%; white-space: normal; }'}
`;

const Verb = styled.span`
  font-size: 0.75rem;
  font-weight: 700;
  color: #0F766E;
  background: #F0FDFA;
  padding: 1px 6px;
  border-radius: 4px;
  flex-shrink: 0;
`;

// 단계 칩 — 외부컨펌중. 할 일(Verb)과 구별되게 중립 회색(Q Task 상태 색 external_review 와 같은 톤).
const StageChip = styled.span`
  font-size: 0.6875rem;
  font-weight: 600;
  color: #475569;
  background: #F1F5F9;
  border: 1px solid #E2E8F0;
  padding: 0 6px;
  border-radius: 999px;
  flex-shrink: 0;
  white-space: nowrap;
`;

// 둘째 줄 — 제목. 한 줄을 통째로 쓰고 두 줄까지 보인다(폰에서 한 줄 제한이면 여전히 잘린다).
const Subject = styled.div`
  /* 규격: theme/tokens LIST_ROW — 데스크탑 14 / 폰 15 · 600 */
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.4;
  @media (max-width: 640px) { font-size: 0.9375rem; }
  color: #0F172A;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
  word-break: keep-all;
`;


const DueBadge = styled.span<{ $priority: TodoPriority }>`
  font-size: 0.6875rem;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 4px;
  background: ${p => PRIORITY_COLOR[p.$priority].bg};
  color: ${p => PRIORITY_COLOR[p.$priority].label};
  flex-shrink: 0;
`;

const CtxText = styled.span`
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
  flex: 0 1 auto;   /* 윗줄이 넘치면 사람·주소가 먼저 줄어든다(칩들은 flex-shrink:0) */
`;

// 이어지는 업무 안내 — 누가·어떤 업무·언제를 자르지 않고 다 보인다(줄 수 제한 없음 — 시작일이 맨 끝에 온다).
const CtxLine = styled.div`
  margin-top: 4px;
  font-size: 0.75rem;
  line-height: 1.45;
  color: #64748B;
  overflow-wrap: anywhere;
  word-break: keep-all;
`;

// 발생 시점 chip — "방금 / 5분 전 / 어제 14:30" 식. hover 시 절대 시각 표시.
const CreatedChip = styled.span`
  flex-shrink: 0;
  font-size: 0.6875rem;
  font-weight: 500;
  color: #94A3B8;
  white-space: nowrap;
`;


const CardRight = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
`;

const Chevron = styled.span`
  color: #CBD5E1;
  display: flex;
`;

const InlineBtn = styled.button<{ $variant: 'primary' | 'ghost' | 'danger' }>`
  font-size: 0.75rem;
  font-weight: 600;
  padding: 6px 12px;
  border-radius: 6px;
  border: 1px solid transparent;
  cursor: pointer;
  transition: all 0.12s;

  ${props => props.$variant === 'primary' && css`
    background: #14B8A6;
    color: #FFFFFF;
    &:hover { background: #0D9488; }
  `}
  ${props => props.$variant === 'ghost' && css`
    background: #FFFFFF;
    color: #334155;
    border-color: #CBD5E1;
    &:hover { background: #F8FAFC; }
  `}
  ${props => props.$variant === 'danger' && css`
    background: #FFFFFF;
    color: #DC2626;
    border-color: #FECACA;
    &:hover { background: #FEF2F2; }
  `}
`;

// 우선순위 칩 — 색만으로 알리지 않는다(색맹·흑백 출력). 글자로도 말한다.
const PRIORITY_CHIP: Record<string, { bg: string; fg: string }> = {
  urgent: { bg: '#FEF2F2', fg: '#B91C1C' },
  today: { bg: '#FEF3C7', fg: '#92400E' },
  waiting: { bg: '#F1F5F9', fg: '#475569' },
  week: { bg: '#F0FDFA', fg: '#0F766E' },
};
const PriorityChip = styled.span<{ $priority: string }>`
  flex-shrink: 0; padding: 1px 7px; border-radius: 999px;
  font-size: 0.625rem; font-weight: 700; line-height: 1.6;
  background: ${(p) => (PRIORITY_CHIP[p.$priority] || PRIORITY_CHIP.week).bg};
  color: ${(p) => (PRIORITY_CHIP[p.$priority] || PRIORITY_CHIP.week).fg};
`;
