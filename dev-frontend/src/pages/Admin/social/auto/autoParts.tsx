// «자동 운영» 공용 조각 — 확인 창 뒤 켜는 스위치(F4-6) · 상태 칩(모르는 값은 «알 수 없음(값)» — 상태값 규약) · 줄 모양.
import { useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../../../../components/Common/ConfirmDialog';
import AutoSaveField from '../../../../components/Common/AutoSaveField';
import { Switch, SwitchKnob } from '../../../../components/Common/switchShell';
import { putSettings } from './autoApi';

/**
 * 바깥으로 나가는 켜기(⑤ 리듬 · 자동 승인 · 글 자동 공개) — 켤 때만 확인 창(무엇이 나가는지 전문), 끄기는 바로(F4-1·F4-6).
 * autosave-exempt: 켜기는 확인 창 뒤에 저장한다(외부 발송 확인 규칙) — 눌러서 바로 저장하는 자동저장 칸이 아니다.
 */
export function ConfirmSwitch({ on, settingKey, title, message, confirmText, label, testId, onDone, onError, disabled }: {
  on: boolean; settingKey: 'cadence' | 'auto_approve' | 'article_auto_publish'; title: string; message: string; confirmText: string;
  label: string; testId: string; onDone: () => void; onError: (code: string) => void; disabled?: boolean;
}) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = async (next: boolean, confirm: boolean) => {
    setBusy(true);
    try { await putSettings({ [settingKey]: { enabled: next } }, confirm); onDone(); } catch (e) { onError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <>
      <Switch type="button" role="switch" aria-checked={on} $on={on} aria-label={label} data-testid={testId} disabled={busy || disabled}
        onClick={() => { if (on) void save(false, false); else setAsk(true); }}>
        <SwitchKnob $on={on} />
      </Switch>
      <ConfirmDialog isOpen={ask} onClose={() => setAsk(false)} onConfirm={() => { setAsk(false); void save(true, true); }}
        title={title} message={message} confirmText={confirmText} variant="warning" />
    </>
  );
}

/** 확인이 필요 없는 스위치(① 계획 · 늘리기) — 자동저장 껍데기(눌러서 바로 저장 · ✓) */
export function PlainSwitch({ on, patchFor, label, testId, onDone }: { on: boolean; patchFor: (next: boolean) => Record<string, unknown>; label: string; testId: string; onDone: () => void }) {
  const next = useRef(on);   // 최신값은 ref 로(자동저장 규칙 — 클로저는 뒤집기 전 값을 본다)
  return (
    <AutoSaveField type="toggle" onSave={async () => { await putSettings(patchFor(next.current)); onDone(); }}>
      <Switch type="button" role="switch" aria-checked={on} $on={on} aria-label={label} data-testid={testId} onClick={() => { next.current = !on; }}>
        <SwitchKnob $on={on} />
      </Switch>
    </AutoSaveField>
  );
}

const KNOWN: Record<string, 'green' | 'yellow' | 'red' | 'gray' | 'blue'> = {
  ok: 'green', on: 'green', auto: 'green', working: 'blue', uploading: 'blue', running: 'blue', idle: 'gray',
  attention: 'yellow', never: 'yellow', stale: 'red', failed: 'red', off: 'gray',
};
const COLORS = { green: ['#DCFCE7', '#15803D'], yellow: ['#FEF3C7', '#B45309'], red: ['#FFE4E6', '#BE123C'], gray: ['#F1F5F9', '#475569'], blue: ['#E0F2FE', '#0369A1'] } as const;

export function StatusChip({ status, testId }: { status: string; testId?: string }) {
  const { t } = useTranslation('admin');
  const tone = KNOWN[status];
  return (
    <Chip $tone={tone || 'yellow'} data-testid={testId} data-status={status}>
      {tone ? t(`auto.status.${status}`) : t('auto.status.unknown', { value: status })}
    </Chip>
  );
}
const Chip = styled.span<{ $tone: keyof typeof COLORS }>`
  display: inline-flex; align-items: center; padding: 1px 8px; border-radius: 999px; font-size: 0.75rem; font-weight: 600; white-space: nowrap;
  background: ${(p) => COLORS[p.$tone][0]}; color: ${(p) => COLORS[p.$tone][1]};
`;

export const Line = styled.div`
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 0.8125rem; color: #334155; line-height: 1.5;
`;
export const Label = styled.span`color: #64748B; min-width: 96px; font-size: 0.8125rem;`;
export const Section = styled.section`
  display: flex; flex-direction: column; gap: 10px; padding: 14px 16px; border: 1px solid #E2E8F0; border-radius: 12px; background: #fff;
`;
export const SectionTitle = styled.h3`margin: 0; font-size: 0.875rem; font-weight: 700; color: #0F172A;`;
export const Hint = styled.p`margin: 0; font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
export const SelWrap = styled.div`width: 110px;`;
