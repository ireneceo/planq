// InsightCards — Cue 가 능동적으로 알리는 카드 (사이클 D4).
// 인박스/대시보드 상단에 마운트. dismiss 시 sessionStorage 에 기록 (재진입 시 다시 표시).
import { staffFetch } from '../../services/staffFetch';
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useNavigate, useLocation } from 'react-router-dom';

interface Insight {
  id: string;
  kind: string;
  severity: 'urgent' | 'warning' | 'today' | 'info';
  title: string;
  body: string;
  action?: { label: string; link: string };
}

const DISMISS_KEY = 'planq_insights_dismissed';

// ★ 2026-09-11 — businessId 는 **필수**다. 여태 범위 없이 불러 서버가 "처음 가입한 워크스페이스" 로
//   떨어졌고, 새 워크스페이스에서 다른 워크스페이스의 "지연 업무 9건" 카드가 떴다.
interface Props { businessId: number | null }

const InsightCards: React.FC<Props> = ({ businessId }) => {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  const location = useLocation();
  const [items, setItems] = useState<Insight[]>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(sessionStorage.getItem(DISMISS_KEY) || '[]')); }
    catch { return new Set(); }
  });

  useEffect(() => {
    // 전환 직후 **직전 워크스페이스의 카드가 남아 보이지 않게** 먼저 비운다.
    setItems([]);
    if (!businessId) return;
    let alive = true;
    staffFetch(businessId, `/api/insights?business_id=${businessId}`)
      .then(r => r.json())
      .then(j => { if (alive && j.success) setItems(j.data || []); })
      .catch(() => { /* silent */ });
    return () => { alive = false; };
  }, [businessId]);

  // 닫기 기록도 워크스페이스별 — 카드 id(`overdue_tasks_9` 등)에는 워크스페이스 축이 없어서,
  //   한 곳에서 닫으면 다른 워크스페이스의 같은 모양 카드까지 숨었다.
  const dismissKey = (id: string) => `${businessId ?? 0}:${id}`;
  const handleDismiss = (id: string) => {
    const next = new Set(dismissed); next.add(dismissKey(id));
    setDismissed(next);
    try { sessionStorage.setItem(DISMISS_KEY, JSON.stringify([...next])); } catch { /* ignore */ }
  };

  // 순환 CTA 차단 — 현재 페이지로 가는 "열기" 인사이트는 숨김.
  // 예: 인박스(/inbox)에서 "컨펌 대기 N건 · 확인 필요 열기 →/inbox" 가 또 뜨던 회귀.
  // 이미 그 화면을 보고 있으면 카드 자체가 군더더기 (목록이 바로 아래 있음).
  const visible = items.filter(it => !dismissed.has(dismissKey(it.id)) && it.action?.link !== location.pathname);
  if (visible.length === 0) return null;

  return (
    <Wrap>
      {visible.map(it => (
        <Card key={it.id} $severity={it.severity}>
          <Sparkle aria-hidden>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8 5.8 21.3l2.4-7.4L2 9.4h7.6L12 2z"/></svg>
          </Sparkle>
          <Body>
            <Title>{it.title}</Title>
            <Desc>{it.body}</Desc>
            {it.action && (
              <ActionBtn type="button" onClick={() => navigate(it.action!.link)}>
                {it.action.label} →
              </ActionBtn>
            )}
          </Body>
          <Close type="button" onClick={() => handleDismiss(it.id)} aria-label={t('cancel', '닫기') as string}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </Close>
        </Card>
      ))}
    </Wrap>
  );
};

export default InsightCards;

const SEV_COLORS = {
  urgent: { bg: '#FEF2F2', border: '#FECACA', accent: '#DC2626', sparkle: '#DC2626' },
  warning: { bg: '#FFFBEB', border: '#FCD34D', accent: '#B45309', sparkle: '#F59E0B' },
  today: { bg: '#F0FDFA', border: '#99F6E4', accent: '#0D9488', sparkle: '#14B8A6' },
  info: { bg: '#F8FAFC', border: '#E2E8F0', accent: '#475569', sparkle: '#64748B' },
} as const;

const Wrap = styled.div`
  display: flex; flex-direction: column; gap: 8px;
  margin-bottom: 12px;
`;
const Card = styled.div<{ $severity: keyof typeof SEV_COLORS }>`
  display: flex; align-items: flex-start; gap: 12px;
  padding: 14px 16px;
  background: ${p => SEV_COLORS[p.$severity].bg};
  border: 1px solid ${p => SEV_COLORS[p.$severity].border};
  border-radius: 10px;
`;
const Sparkle = styled.div`
  flex-shrink: 0; width: 28px; height: 28px;
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: 50%; background: rgba(244,63,94,0.10);
  color: #F43F5E;
`;
const Body = styled.div`flex: 1; min-width: 0;`;
const Title = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A; margin-bottom: 4px;`;
const Desc = styled.div`font-size: 0.75rem; color: #475569; line-height: 1.55; white-space: pre-line;`;
const ActionBtn = styled.button`
  margin-top: 8px;
  background: transparent; border: none; padding: 0;
  font-size: 0.75rem; font-weight: 600; color: #0D9488;
  cursor: pointer;
  &:hover { color: #0F766E; text-decoration: underline; }
`;
const Close = styled.button`
  flex-shrink: 0; width: 24px; height: 24px;
  display: inline-flex; align-items: center; justify-content: center;
  background: transparent; border: none; border-radius: 4px;
  color: #94A3B8; cursor: pointer;
  &:hover { background: rgba(0,0,0,0.04); color: #0F172A; }
`;
