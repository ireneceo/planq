// 녹음 중 «준비» 자리 (2026-12-14 · docs/QNOTE_MEETING_PREP_DESIGN.md §3.2·§3.3)
//   데스크탑(≥1025 이고 이 자리가 720px 이상) = 녹취 옆 360px 패널(덮지 않고 나란히) · 태블릿·폰 = DetailDrawer(폰은 전면 · 뒤로 가기 = 닫기)
//   + 입력줄 위 «다음 물어볼 것» 한 줄. 패널은 PrepPanel 한 벌.
//   QNotePage 는 자리만 내준다(god-file 을 키우지 않는다).
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { webConferenceCapability } from '../../services/audio';
import { scopedStorage } from '../../services/accounts';
import styled from 'styled-components';
import DetailDrawer from '../../components/Common/DetailDrawer';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { BP } from '../../theme/breakpoints';
import PrepPanel from './PrepPanel';
import PrepNextStrip from './PrepNextStrip';
import type { PrepNotesApi } from './usePrepNotes';
import type { QNoteSession } from '../../services/qnote';

/** 옆 패널(360)을 세우고도 녹취가 360 은 남는 폭 — 머리줄 [준비] 를 숨기는 폭(QNotePage PrepToggleBtn)과 같은 값 */
const SIDE_MIN = 720;

const KEY = (sid: number) => `planq:qnote-prep-open:${sid}`;

/** 노트별 열림 — 처음엔 준비 항목·자료가 1개라도 있으면 열림. 직접 여닫으면 기억한다. */
export function usePrepOpen(sessionId: number | null, hasContent: boolean, loaded: boolean) {
  const [open, setOpenState] = useState<boolean | null>(null);
  useEffect(() => {
    if (sessionId == null) { setOpenState(null); return; }
    const saved = scopedStorage.get(KEY(sessionId));
    setOpenState(saved === '1' ? true : saved === '0' ? false : null);
  }, [sessionId]);
  const setOpen = useCallback((v: boolean) => {
    setOpenState(v);
    if (sessionId != null) scopedStorage.set(KEY(sessionId), v ? '1' : '0');
  }, [sessionId]);
  const effective = open ?? (loaded && hasContent);
  return [effective, setOpen] as const;
}

interface Props {
  api: PrepNotesApi;
  session: QNoteSession;
  /** 생성자이고 녹음 중·멈춤일 때만 */
  enabled: boolean;
  open: boolean;
  setOpen: (v: boolean) => void;
  nowSeconds: () => number | null;
  onJumpToSeconds: (sec: number) => void;
  onAddMaterial: () => void;
  /** 녹취 + 질문 입력줄(가운데 칼럼) */
  children: React.ReactNode;
}

const PrepLiveLayout: React.FC<Props> = ({ api, session, enabled, open, setOpen, nowSeconds, onJumpToSeconds, onAddMaterial, children }) => {
  const desktop = useMediaQuery(`(min-width: ${BP.tablet + 1}px)`);
  // 태블릿·폰 드로어는 누를 때만 연다 — 저절로 열면 녹취를 통째로 덮는다(데스크탑 «열림 기억» 과 따로)
  const [drawerOpen, setDrawerOpen] = useState(false);
  // 옆 패널은 **이 자리의 폭**이 될 때만 세운다 — 컴퓨터라도 목록이 열린 1152 이하에서는 녹취가 145~270px 로 눌렸다(2026-12-25)
  const rowRef = useRef<HTMLDivElement>(null);
  const [roomy, setRoomy] = useState(true);
  useLayoutEffect(() => {
    const el = rowRef.current;
    if (!enabled || !el) return;
    const measure = () => { if (el.clientWidth > 0) setRoomy(el.clientWidth >= SIDE_MIN); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [enabled]);
  const side = desktop && roomy;
  useEffect(() => { setDrawerOpen(false); }, [session.id, side]);
  const materialsCount = (session.documents?.length || 0) + ((session.pasted_context || '').trim() ? 1 : 0) + ((session.brief || '').trim() ? 1 : 0);

  // 우측 패널 표준 단축키 ⌘/ · Ctrl+\ (데스크탑)
  useEffect(() => {
    if (!enabled || !desktop) return;
    const on = (e: KeyboardEvent) => {
      if ((e.metaKey && e.key === '/') || (e.ctrlKey && e.key === '\\')) { e.preventDefault(); if (side) setOpen(!open); else setDrawerOpen((v) => !v); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [enabled, desktop, side, open, setOpen]);

  if (!enabled) return <>{children}</>;

  const panel = (
    <PrepPanel api={api} session={session} variant="live" nowSeconds={nowSeconds}
      onJumpToSeconds={(s) => { onJumpToSeconds(s); if (!side) setDrawerOpen(false); }}
      onAddMaterial={onAddMaterial} onClose={() => (side ? setOpen(false) : setDrawerOpen(false))} />
  );

  // 자리가 좁으면(태블릿·폰·목록이 열린 작은 컴퓨터) 옆 패널 대신 «다음 물어볼 것» 한 줄(입력줄 위) + 드로어.
  //   두 모양이 같은 나무를 쓴다 — 폭이 바뀔 때 녹취·입력줄이 다시 만들어지면 치던 질문이 사라진다.
  const kids = React.Children.toArray(children);
  const transcript = kids.slice(0, -1);
  const dock = kids.slice(-1);
  return (
    <Row ref={rowRef}>
      <Col>
        {transcript}
        {!side && <PrepNextStrip key="prep-next" api={api} materialsCount={materialsCount} onOpen={() => setDrawerOpen(true)} />}
        {dock}
      </Col>
      {side && open && <Side data-testid="qnote-prep-side">{panel}</Side>}
      {!side && (
        <DetailDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} ariaLabel={session.title}>
          {panel}
        </DetailDrawer>
      )}
    </Row>
  );
};

export default PrepLiveLayout;

const Row = styled.div`
  flex: 1;
  min-height: 0;
  display: flex;
`;
const Col = styled.div`
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
`;
const Side = styled.aside`
  width: 360px;
  flex-shrink: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border-left: 1px solid #e2e8f0;
`;

/** 준비 상태에서만 — «온라인 회의» 로 준비한 노트를 온라인 녹음이 안 되는 기기(폰·앱)에서 열었을 때 한 줄.
 *  서버는 status=prepared ∧ 발화 0 일 때만 녹음 방식 변경을 받는다(녹음 뒤 바꾸면 화자 구분이 섞인다). */
export const PrepModeNotice: React.FC<{ captureMode: string | null | undefined; onSwitch: () => Promise<void> }> = ({ captureMode, onSwitch }) => {
  const { t } = useTranslation('qnote');
  const [busy, setBusy] = useState(false);
  let can = true;
  try { can = webConferenceCapability.isAvailable(); } catch { can = false; }
  if (captureMode !== 'web_conference' || can) return null;
  return (
    <ModeBar role="status" data-testid="qnote-prep-mode-notice">
      <span>{t('prep.mode.cannotOnline')}</span>
      <ModeBtn type="button" disabled={busy} data-testid="qnote-prep-mode-offline"
        onClick={async () => { setBusy(true); try { await onSwitch(); } finally { setBusy(false); } }}>
        {t('prep.mode.startOffline')}
      </ModeBtn>
    </ModeBar>
  );
};

const ModeBar = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin: 8px 16px 0;
  padding: 8px 12px;
  font-size: 0.8125rem;
  color: #92400e;
  background: #fffbeb;
  border: 1px solid #fde68a;
  border-radius: 8px;
  flex-shrink: 0;
`;
const ModeBtn = styled.button`
  margin-left: auto;
  padding: 6px 12px;
  font-size: 0.8125rem;
  font-weight: 600;
  color: #ffffff;
  background: #F43F5E;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  &:disabled { opacity: 0.6; }
`;
