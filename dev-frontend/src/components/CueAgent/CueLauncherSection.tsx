/**
 * 투명성 패널 «PC 에서 버튼으로 시작하기» (5단계 · docs/cue-agent/STAGE5_DESIGN.md §4)
 *   [이 PC 에서 버튼으로 시작하기] → 코드 창(코드 · 남은 시간) → 프로그램이 짝지으면 같은 창이
 *   «Mac · 앱 0.1.0 — 방금 연결한 프로그램이 맞나요?» [맞아요][아니요] (실시간 `cue_agent:launcher_changed`).
 *   짝지은 줄: 켜짐/꺼짐 · 마지막 결과 · [짝 해제].
 * ★ 상표 이름(Claude)을 쓰지 않는다(Q-A). 코드는 이 창에만 — 기억하지 않는다.
 */
import { useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import StandardModal from '../Common/StandardModal';
import ConfirmDialog from '../Common/ConfirmDialog';
import ActionButton from '../Common/ActionButton';
import { cueAgentApi, type CueLauncher } from '../../services/cueAgent';
import { useCueLaunchers } from '../../hooks/useCueLaunchers';
import { useCueT, ago, errorText } from './common';

export function launcherName(t: (k: string, o?: Record<string, unknown>) => string, l: CueLauncher): string {
  const os = t(`launcher.platform.${l.platform}`, { defaultValue: l.platform });
  return l.app_version ? t('launcher.nameWithVersion', { os, version: l.app_version }) : os;
}

export default function CueLauncherSection({ biz }: { biz: number }) {
  const { t } = useCueT();
  const { items, error, reload } = useCueLaunchers(biz);
  const [codeOpen, setCodeOpen] = useState(false);
  const [code, setCode] = useState<{ code: string; expires_at: string; before: number[] } | null>(null);
  const [codeErr, setCodeErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [doneMsg, setDoneMsg] = useState(false);
  const [unpair, setUnpair] = useState<CueLauncher | null>(null);

  const confirmed = (items || []).filter((l) => l.state === 'confirmed');
  const pending = (items || []).filter((l) => l.state === 'pending');
  // 코드를 받은 뒤 새로 짝지은 것만 이 창의 «맞나요?» 대상 — 그 전부터 있던 것은 목록에서 따로 묻는다.
  //   시각으로 가르지 않는다(브라우저 시계와 서버 시각·시간대가 다르면 영영 안 맞는다) — 받을 때 있던 번호로 가른다.
  const fresh = useMemo(() => (code ? pending.find((l) => !code.before.includes(l.id)) || null : null), [pending, code]);

  useEffect(() => {
    if (!codeOpen) return undefined;
    const i = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(i);
  }, [codeOpen]);

  const issue = async () => {
    if (busy) return;
    setBusy(true); setCodeErr(null); setDoneMsg(false);
    try {
      const r = await cueAgentApi.launcherCode(biz);
      setCode({ ...r, before: (items || []).map((l) => l.id) });
      setCodeOpen(true);
    } catch (e) { setCodeErr(errorText(t, e)); setCodeOpen(true); }
    setBusy(false);
  };
  const decide = async (l: CueLauncher, yes: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      if (yes) { await cueAgentApi.launcherConfirm(biz, l.id); if (fresh && fresh.id === l.id) setDoneMsg(true); }
      else await cueAgentApi.launcherReject(biz, l.id);
    } catch (e) { setCodeErr(errorText(t, e)); }
    setBusy(false);
    void reload();
  };
  const closeCode = () => { setCodeOpen(false); setCode(null); setCodeErr(null); setDoneMsg(false); };

  const left = code ? Math.max(0, Math.floor((new Date(code.expires_at).getTime() - now) / 1000)) : 0;
  const leftText = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;

  const statusLine = (l: CueLauncher) => {
    const st = l.running ? t('launcher.running') : l.alive ? t('launcher.alive') : t('launcher.offline');
    const seen = l.last_seen_at ? ` · ${t('launcher.lastSeen', { when: ago(t, l.last_seen_at) })}` : '';
    return `${st}${l.alive ? '' : seen}`;
  };
  const resultLine = (l: CueLauncher) => (l.last_result
    ? t('launcher.lastResult', { result: t(`launcher.result.${l.last_result}`, { defaultValue: t('launcher.result.other') }), when: ago(t, l.last_result_at) })
    : '');

  const Ask = ({ l }: { l: CueLauncher }) => (
    <AskBox data-testid="cue-launcher-ask" data-launcher-id={l.id}>
      <div>{t('launcher.askConfirm', { name: launcherName(t, l) })}</div>
      <Btns>
        <ActionButton tone="primary" size="sm" disabled={busy} data-testid="cue-launcher-yes" onClick={() => void decide(l, true)}>{t('launcher.yes')}</ActionButton>
        <ActionButton tone="secondary" size="sm" disabled={busy} data-testid="cue-launcher-no" onClick={() => void decide(l, false)}>{t('launcher.no')}</ActionButton>
      </Btns>
    </AskBox>
  );

  return (
    <Sec data-testid="cue-launcher-section">
      <H>{t('launcher.title')}</H>
      <Muted>{t('launcher.lead')}</Muted>
      {error && !items ? <Muted>{t('room.loadError')}</Muted> : null}
      {pending.filter((l) => !fresh || l.id !== fresh.id).map((l) => <Ask key={`p${l.id}`} l={l} />)}
      {confirmed.map((l) => (
        <Row key={l.id} data-testid="cue-launcher-row" data-launcher-id={l.id}>
          <div>
            <b>{l.label || launcherName(t, l)}</b>
            <Muted data-testid="cue-launcher-status">{statusLine(l)}</Muted>
            {l.last_result ? <Muted>{resultLine(l)}</Muted> : null}
          </div>
          <ActionButton tone="secondary" size="sm" data-testid="cue-launcher-unpair" onClick={() => setUnpair(l)}>{t('launcher.unpair')}</ActionButton>
        </Row>
      ))}
      <Start>
        <ActionButton tone="secondary" size="sm" disabled={busy} data-testid="cue-launcher-pair-open" onClick={() => void issue()}>
          {confirmed.length ? t('launcher.addAnother') : t('launcher.pairOpen')}
        </ActionButton>
      </Start>

      <StandardModal open={codeOpen} onClose={closeCode} title={t('launcher.codeTitle')} size="sm"
        footer={<ActionButton tone="secondary" size="md" onClick={closeCode}>{doneMsg ? t('launcher.close') : t('launcher.cancel')}</ActionButton>}>
        <div data-testid="cue-launcher-code-dialog">
          {codeErr ? <Err role="alert">{codeErr}</Err> : null}
          {doneMsg ? (
            <Done data-testid="cue-launcher-done">{t('launcher.done')}</Done>
          ) : fresh ? (
            <Ask l={fresh} />
          ) : code ? (
            <>
              <Steps>
                <li>{t('launcher.step1')}</li>
                <li>{t('launcher.step2')}</li>
                <li>{t('launcher.step3')}</li>
              </Steps>
              <Code data-testid="cue-launcher-code" aria-label={t('launcher.codeAria')}>{code.code}</Code>
              <Muted>{left > 0 ? t('launcher.codeLeft', { left: leftText }) : t('launcher.codeExpired')}</Muted>
              {left === 0 ? <ActionButton tone="secondary" size="sm" onClick={() => void issue()}>{t('launcher.codeAgain')}</ActionButton> : null}
            </>
          ) : null}
        </div>
      </StandardModal>

      <ConfirmDialog
        isOpen={unpair != null}
        onClose={() => setUnpair(null)}
        onConfirm={async () => {
          const l = unpair; setUnpair(null);
          if (!l) return;
          try { await cueAgentApi.launcherRemove(biz, l.id); } catch { /* 목록을 다시 읽어 보인다 */ }
          void reload();
        }}
        title={t('launcher.unpairTitle')}
        message={unpair ? t('launcher.unpairBody', { name: unpair.label || launcherName(t, unpair) }) : ''}
        confirmText={t('launcher.unpair')}
        variant="danger"
      />
    </Sec>
  );
}

const Sec = styled.section`padding: 12px 0; border-bottom: 1px solid #F1F5F9;`;
const H = styled.h3`margin: 0 0 8px; font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
const Muted = styled.div`font-size: 0.8125rem; color: #64748B; line-height: 1.5;`;
const Row = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 0;
  font-size: 0.875rem; color: #0F172A; b { font-weight: 600; } > div { min-width: 0; }
`;
const Start = styled.div`padding-top: 8px;`;
const AskBox = styled.div`
  margin: 8px 0; padding: 10px 12px; border: 1px solid #99F6E4; background: #F0FDFA; border-radius: 8px;
  font-size: 0.875rem; color: #0F172A; line-height: 1.5;
`;
const Btns = styled.div`display: flex; gap: 8px; margin-top: 8px;`;
const Steps = styled.ol`margin: 0 0 12px; padding-left: 18px; font-size: 0.875rem; color: #334155; line-height: 1.7;`;
const Code = styled.div`
  margin: 4px 0 8px; padding: 12px; text-align: center; border-radius: 8px; background: #F8FAFC; border: 1px solid #E2E8F0;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 1.5rem; font-weight: 700; letter-spacing: 0.12em; color: #0F172A;
  user-select: all;
`;
const Err = styled.div`margin-bottom: 8px; font-size: 0.8125rem; color: #B91C1C;`;
const Done = styled.div`font-size: 0.9375rem; color: #0F766E; font-weight: 600; padding: 8px 0;`;
