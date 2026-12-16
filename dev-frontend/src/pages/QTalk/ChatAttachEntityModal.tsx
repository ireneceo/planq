// 채팅 «+» → 업무 첨부 · 일정 첨부 (2026-12-09, Irene «채팅에서 업무추가할 때 추가가 아니라 업무 첨부하는 걸 요청한건데
//   추가를 넣었네. 여긴 일정도 업무도 첨부면 되는데. 첨부할 수 있는게 중요해.»)
//   옛 «업무 추가·일정 추가»(ChatAddEntity, 11-25 — 새로 만들어 카드로) 자리를 «이미 있는 것을 골라 카드로» 로 바꾼다.
//
// ★ 새 문을 만들지 않는다 — 카드를 꽂는 문은 «공유 → 채팅방» 과 같은 POST /api/share/chat
//   (권한·보안등급·나만보기 일정·대화방 접근·방송·알림을 서버가 본다).
// ★ 목록도 이미 있는 문 — 업무 /api/tasks/by-business/:biz/search(recent=1 · project_id, taskListWhere 범위 그대로),
//   일정 /api/calendar/by-business/:biz(calendarListWhere 범위 그대로). 내가 볼 수 있는 것만 나온다.
// ★ 못 보내는 일정(나만 보기·팀 비공개)은 목록에 두되 누를 수 없게 + 이유(눌러도 서버가 403 — «아무 일도 안 일어남» 금지).
// ★ 프로젝트 방이면 «이 프로젝트» 부터 보여 준다(«전체» 로 바꿀 수 있다).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../../components/Common/StandardModal';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { listEvents } from '../../services/calendar';
import { formatDay, formatDayTime } from '../../utils/dateFormat';
import { detectBrowserTz } from '../../utils/timezones';
import type { CalendarEvent } from '../QCalendar/types';

export type ChatAttachKind = 'task' | 'event';

interface Props {
  kind: ChatAttachKind;
  businessId: number;
  conversationId: number;
  /** 프로젝트 방이면 그 프로젝트부터 */
  projectId: number | null;
  /** 고객이 있는 방 — 카드를 고객도 본다 */
  customerVisible: boolean;
  onClose: () => void;
}

interface TaskHit { id: number; title: string; status?: string; due_date?: string | null; Project?: { id: number; name: string } | null }
interface Row { id: number; title: string; sub: string; blocked: string | null }

const DONE = new Set(['completed', 'canceled']);

const ChatAttachEntityModal: React.FC<Props> = ({ kind: initialKind, businessId, conversationId, projectId, customerVisible, onClose }) => {
  const { t, i18n } = useTranslation('qtalk');
  const { user } = useAuth();
  const tz = user?.workspace_timezone || detectBrowserTz();
  const locale = i18n.language?.startsWith('en') ? 'en-US' : 'ko-KR';
  const [kind, setKind] = useState<ChatAttachKind>(initialKind);
  const [onlyProject, setOnlyProject] = useState<boolean>(!!projectId);
  const [q, setQ] = useState('');
  const [tasks, setTasks] = useState<TaskHit[] | null>(null);
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const seq = useRef(0);

  // 업무 — 서버 검색(검색어 없으면 최근 업무). 250ms 기다렸다 묻는다.
  useEffect(() => {
    if (kind !== 'task') return undefined;
    const my = ++seq.current;
    setTasks(null);
    setErr(null);   // 한 번 실패한 안내가 검색어를 바꿔 성공해도 남아 있었다(2026-12-16)
    const h = window.setTimeout(async () => {
      const qs = new URLSearchParams({ q: q.trim(), limit: '40', recent: '1' });
      if (onlyProject && projectId) qs.set('project_id', String(projectId));
      try {
        const r = await apiFetch(`/api/tasks/by-business/${businessId}/search?${qs.toString()}`);
        const j = await r.json().catch(() => null);
        if (my !== seq.current) return;
        if (!r.ok) throw new Error('load');
        setTasks(Array.isArray(j?.data) ? j.data : []);
      } catch {
        if (my === seq.current) { setTasks([]); setErr(t('chat.attach.loadFailed', '목록을 불러오지 못했어요') as string); }
      }
    }, 250);
    return () => window.clearTimeout(h);
  }, [kind, q, onlyProject, projectId, businessId, t]);

  // 일정 — 한 번 불러와(지난 60일 ~ 앞으로 180일) 화면에서 거른다. 검색 문이 따로 없다.
  useEffect(() => {
    if (kind !== 'event') return undefined;
    let alive = true;
    setEvents(null);
    setErr(null);
    const now = Date.now();
    listEvents(businessId, {
      start: new Date(now - 60 * 86400000).toISOString(),
      end: new Date(now + 180 * 86400000).toISOString(),
      ...(onlyProject && projectId ? { project_id: projectId } : {}),
    })
      .then((rows) => { if (alive) setEvents(rows); })
      .catch(() => { if (alive) { setEvents([]); setErr(t('chat.attach.loadFailed', '목록을 불러오지 못했어요') as string); } });
    return () => { alive = false; };
  }, [kind, onlyProject, projectId, businessId, t]);

  const rows: Row[] = useMemo(() => {
    if (kind === 'task') {
      // 끝난 업무는 뒤로(첨부할 일이 적다) — 서버 순서(최근 고친 순)는 유지
      const list = [...(tasks || [])].sort((a, b) => Number(DONE.has(a.status || '')) - Number(DONE.has(b.status || '')));
      return list.map((h) => ({
        id: h.id,
        title: h.title,
        sub: [
          h.Project?.name,
          h.due_date ? t('chat.attach.due', { date: formatDay(h.due_date, { locale }), defaultValue: '마감 {{date}}' }) as string : null,
          h.status && DONE.has(h.status) ? (h.status === 'completed' ? t('chat.attach.done', '완료') : t('chat.attach.canceled', '취소')) as string : null,
        ].filter(Boolean).join(' · '),
        blocked: null,
      }));
    }
    const needle = q.trim().toLowerCase();
    const now = Date.now();
    // 반복 일정은 회차마다 같은 id 로 온다 — 한 줄로(다가오는 첫 회차, 없으면 마지막 회차)
    const byId = new Map<number, CalendarEvent>();
    for (const ev of events || []) {
      const prev = byId.get(ev.id);
      if (!prev) { byId.set(ev.id, ev); continue; }
      const pa = new Date(prev.start_at).getTime(); const ea = new Date(ev.start_at).getTime();
      const prevUp = pa >= now; const evUp = ea >= now;
      if ((evUp && (!prevUp || ea < pa)) || (!evUp && !prevUp && ea > pa)) byId.set(ev.id, ev);
    }
    const list = [...byId.values()].filter((ev) => !needle || (ev.title || '').toLowerCase().includes(needle));
    // 다가오는 것(가까운 순) 먼저, 지난 것(최근 순) 뒤
    list.sort((a, b) => {
      const ta = new Date(a.start_at).getTime(); const tb = new Date(b.start_at).getTime();
      const ua = ta >= now; const ub = tb >= now;
      if (ua !== ub) return ua ? -1 : 1;
      return ua ? ta - tb : tb - ta;
    });
    return list.map((ev) => {
      const priv = ev.vlevel === 'L1' || ev.vlevel === 'L2' || ev.visibility === 'personal';
      return {
        id: ev.id,
        title: ev.title || '',
        sub: [
          ev.all_day ? formatDay(ev.start_at, { tz, locale }) : formatDayTime(ev.start_at, { tz, locale }),
          ev.Project?.name,
        ].filter(Boolean).join(' · '),
        blocked: priv ? t('chat.attach.privateEvent', '나만 보기·팀 비공개 일정은 채팅에 첨부할 수 없어요') as string : null,
      };
    });
  }, [kind, tasks, events, q, t, tz, locale]);

  const attach = async (id: number) => {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await apiFetch('/api/share/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity_type: kind === 'task' ? 'task' : 'calendar_event', entity_id: id, conversation_id: conversationId }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j?.success) { onClose(); return; }
      const code = j?.code || j?.message;
      setErr(code === 'cannot_share_private_event'
        ? t('chat.attach.privateEvent', '나만 보기·팀 비공개 일정은 채팅에 첨부할 수 없어요') as string
        : code === 'security_level_blocks_share'
          ? t('chat.attach.security', '보안 등급이 있는 업무는 채팅에 첨부할 수 없어요') as string
          : t('chat.attach.failed', '첨부하지 못했어요. 다시 시도해 주세요.') as string);
    } catch {
      setErr(t('chat.attach.failed', '첨부하지 못했어요. 다시 시도해 주세요.') as string);
    } finally { setBusy(false); }
  };

  const loading = kind === 'task' ? tasks === null : events === null;
  const title = kind === 'task' ? t('chat.attach.taskTitle', '업무 첨부') : t('chat.attach.eventTitle', '일정 첨부');

  return (
    <StandardModal open onClose={onClose} title={title} size="sm">
      <Hint data-testid="chat-attach-hint">
        {customerVisible
          ? t('chat.attach.hintCustomer', '고르면 이 대화방에 카드로 올라갑니다 — 고객도 봅니다.')
          : t('chat.attach.hint', '고르면 이 대화방에 카드로 올라갑니다.')}
      </Hint>
      <Bar>
        <SegmentedToggle role="tablist">
          <SegmentedBtn type="button" role="tab" aria-selected={kind === 'task'} $active={kind === 'task'} onClick={() => { setKind('task'); setErr(null); }} data-testid="chat-attach-tab-task">{t('chat.attach.tabTask', '업무')}</SegmentedBtn>
          <SegmentedBtn type="button" role="tab" aria-selected={kind === 'event'} $active={kind === 'event'} onClick={() => { setKind('event'); setErr(null); }} data-testid="chat-attach-tab-event">{t('chat.attach.tabEvent', '일정')}</SegmentedBtn>
        </SegmentedToggle>
        {projectId ? (
          <SegmentedToggle>
            <SegmentedBtn type="button" aria-pressed={onlyProject} $active={onlyProject} onClick={() => setOnlyProject(true)} data-testid="chat-attach-scope-project">{t('chat.attach.thisProject', '이 프로젝트')}</SegmentedBtn>
            <SegmentedBtn type="button" aria-pressed={!onlyProject} $active={!onlyProject} onClick={() => setOnlyProject(false)} data-testid="chat-attach-scope-all">{t('chat.attach.all', '전체')}</SegmentedBtn>
          </SegmentedToggle>
        ) : null}
      </Bar>
      <Search value={q} onChange={(e) => setQ(e.target.value)} data-testid="chat-attach-search"
        placeholder={(kind === 'task' ? t('chat.attach.searchTask', '업무·프로젝트 이름으로 찾기') : t('chat.attach.searchEvent', '일정 이름으로 찾기')) as string}
        aria-label={(kind === 'task' ? t('chat.attach.searchTask', '업무·프로젝트 이름으로 찾기') : t('chat.attach.searchEvent', '일정 이름으로 찾기')) as string} />
      {loading && <Muted aria-busy="true">…</Muted>}
      {!loading && rows.length === 0 && (
        <Muted data-testid="chat-attach-empty">
          {kind === 'task' ? t('chat.attach.emptyTask', '첨부할 업무가 없어요') : t('chat.attach.emptyEvent', '첨부할 일정이 없어요 (지난 60일 ~ 앞으로 180일)')}
        </Muted>
      )}
      <Rows>
        {rows.map((r) => (
          <RowBtn key={`${kind}${r.id}`} type="button" disabled={busy || !!r.blocked} onClick={() => void attach(r.id)}
            title={r.blocked || undefined} data-testid={`chat-attach-${kind}-${r.id}`}>
            <Main>
              <Name>{r.title || t('chat.attach.noTitle', '(제목 없음)')}</Name>
              {r.sub && <Sub>{r.sub}</Sub>}
              {r.blocked && <Blocked>{r.blocked}</Blocked>}
            </Main>
          </RowBtn>
        ))}
      </Rows>
      {err && <Err role="alert" data-testid="chat-attach-error">{err}</Err>}
    </StandardModal>
  );
};
export default ChatAttachEntityModal;

const Hint = styled.div`
  font-size: 0.78125rem; color: #0F766E; background: #F0FDFA; border: 1px solid #CCFBF1;
  border-radius: 8px; padding: 8px 12px; margin-bottom: 12px;
`;
const Bar = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; flex-wrap: wrap;`;
const Search = styled.input`
  width: 100%; height: 36px; box-sizing: border-box; padding: 0 12px; margin-bottom: 10px;
  border: 1px solid #E2E8F0; border-radius: 8px; font-size: 1rem; color: #0F172A; background: #FFFFFF;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.2); }
`;
const Muted = styled.div`font-size: 0.8125rem; color: #94A3B8; padding: 8px 0;`;
const Err = styled.div`font-size: 0.8125rem; color: #B91C1C; margin-top: 8px;`;
const Rows = styled.div`display: flex; flex-direction: column; gap: 4px; max-height: 50vh; overflow-y: auto;`;
const RowBtn = styled.button`
  display: flex; align-items: center; gap: 10px; width: 100%; min-height: 48px; padding: 6px 10px; box-sizing: border-box;
  border: 1px solid #E2E8F0; border-radius: 10px; background: #FFFFFF; text-align: left; cursor: pointer;
  &:hover:not(:disabled) { border-color: #14B8A6; background: #F0FDFA; }
  &:disabled { opacity: 0.6; cursor: default; }
`;
const Main = styled.div`flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px;`;
const Name = styled.div`font-size: 0.875rem; font-weight: 600; color: #0F172A; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
const Sub = styled.div`font-size: 0.75rem; color: #64748B; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
const Blocked = styled.div`font-size: 0.75rem; color: #B45309;`;
