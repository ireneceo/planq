// 대시보드 맨 위 첫날 카드 둘 (docs/FIRST_DAY_DESIGN.md §4·§5) — 이미 쓰는 워크스페이스(first_request 없음)에는 그리지 않는다.
//   맡은 일: 합류한 직원에게 맡은 일이 있는 동안 «팀 적응 단계» 보다 위 · 붙여 넣기: 폰 폭에서만(PC 는 Cue 업무 추가 창의 탭).
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { inFirstDayWorkspace } from '../../utils/firstGate';
import PasteRequests from '../QTask/PasteRequests';
import { Card, CardHead, CardTitle, CardCount, CardLink, Row, RowMain, RowTitle, RowSide, rowKeys } from './DashboardBlocks';
import styled from 'styled-components';

export interface HandedTask { id: number; title: string; status: string; due_date: string | null }
const CLOSED = new Set(['completed', 'canceled']);
const MAX = 5;

/** 내가 맡은 안 끝난 일 전부(주간 묶음이 아니다 — 다음 달 마감도 «맡은 일» 이다). 이 카드를 볼 사람이 아니면 부르지 않는다. */
export function useHandedTasks(bizId: number | null, refresh: unknown): HandedTask[] {
  const { user } = useAuth();
  const myId = Number(user?.id) || 0;
  const on = !!bizId && !!myId && inFirstDayWorkspace(user) && user?.business_role !== 'owner' && user?.menu_levels?.qtask !== 'none';
  const [rows, setRows] = useState<HandedTask[]>([]);
  const load = useCallback(async () => {
    if (!on) { setRows([]); return; }
    try {
      const r = await apiFetch(`/api/tasks/by-business/${bizId}?assignee_id=${myId}`);
      const j = await r.json();
      if (!r.ok || !j.success) return;
      setRows((j.data as HandedTask[]).filter((x) => !CLOSED.has(x.status))
        .sort((a, b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999'))));
    } catch { /* 못 읽으면 카드가 없을 뿐이다 */ }
  }, [on, bizId, myId]);
  useEffect(() => { void load(); }, [load, refresh]);
  return rows;
}

export const HandedCard: React.FC<{ rows: HandedTask[]; onGo: (p: string) => void }> = ({ rows, onGo }) => {
  const { t } = useTranslation('dashboard');
  if (!rows.length) return null;
  return (
    <Top data-testid="dashboard-handed">
      <CardHead>
        <CardTitle>{t('handed.title')}<CardCount>{rows.length}</CardCount></CardTitle>
        <CardLink type="button" onClick={() => onGo('/tasks')}>{t('preview.viewAll')}</CardLink>
      </CardHead>
      {rows.slice(0, MAX).map((r) => {
        const go = () => onGo(`/tasks?task=${r.id}`);
        return (
          <Row key={r.id} $clickable onClick={go} {...rowKeys(go)}>
            <RowMain><RowTitle>{r.title}</RowTitle></RowMain>
            <RowSide $tone="muted">{r.due_date ? String(r.due_date).slice(5, 10).replace('-', '/') : t('myWeek.noDue')}</RowSide>
          </Row>
        );
      })}
    </Top>
  );
};

export const PasteCard: React.FC<{ bizId: number | null }> = ({ bizId }) => {
  const { t } = useTranslation('dashboard');
  const { user } = useAuth();
  const phone = useMediaQuery('(max-width: 768px)');
  if (!phone || !bizId || !inFirstDayWorkspace(user) || user?.menu_levels?.qtask === 'none') return null;
  return (
    <Top data-testid="dashboard-paste">
      <CardHead><CardTitle>{t('paste.title')}</CardTitle></CardHead>
      <Pad><PasteRequests businessId={bizId} /></Pad>
    </Top>
  );
};

const Top = styled(Card)`margin-bottom: 14px;`;
const Pad = styled.div`padding: 12px 14px;`;
