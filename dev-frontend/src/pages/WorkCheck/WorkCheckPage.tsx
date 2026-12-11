// 무료 «내 업무 점검» (2026-12-11 · docs/diagnosis/WORK_CHECK_DESIGN.md §2·§13) — /work-check
//
// 한 화면이 서버 state 로 세 모양: connect(메일 연결 전) · reading(첫 가져오기 중) · ready(결과).
// 새로 만든 것은 이 화면뿐이다 — 메일 연결은 설정의 «메일 계정 추가» 폼(MailAccountEditForm)을 같은 껍데기(DetailDrawer)로,
//   «이미 답했어요» 는 Q mail 의 dismiss-reply 를, 캘린더 연결은 «내 연동» 화면을 그대로 쓴다.
// 실시간: mail:updated(신호) → 다시 읽기 · 탭 복귀 · 읽는 중이면 30초마다(보일 때만).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import PageShell from '../../components/Layout/PageShell';
import DetailDrawer from '../../components/Common/DetailDrawer';
import ActionButton from '../../components/Common/ActionButton';
import MailAccountEditForm from '../Settings/MailAccountEditForm';
import { Section, SectionTitle, SectionSub } from '../Profile/integrationStyles';
import { useAuth } from '../../contexts/AuthContext';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { useTabTitle } from '../../hooks/useTabTitle';
import { onSocket } from '../../services/socket';
import { mediaPhone } from '../../theme/breakpoints';
import { getWorkCheck, markWorkCheckInterest, type WorkCheckState } from '../../services/workCheck';
import WorkCheckResult from './WorkCheckResult';

// 메일 타일 — preset = services/mail MAIL_PRESETS key. 회사 메일·그 밖은 «직접 입력»(주소로 서버를 제안한다).
const TILES: { key: string; preset: string | null; sub?: string }[] = [
  { key: 'naver', preset: 'naver' },
  { key: 'daum', preset: 'daum' },
  { key: 'company', preset: 'custom', sub: 'companySub' },
  { key: 'gmail', preset: 'gmail', sub: 'gmailSub' },
  { key: 'outlook', preset: null, sub: 'outlookSub' },
  { key: 'other', preset: 'custom' },
];

const WorkCheckPage: React.FC = () => {
  const { t } = useTranslation('workcheck');
  const { user } = useAuth();
  const navigate = useNavigate();
  const businessId = user?.business_id ? Number(user.business_id) : null;
  useTabTitle(t('title') as string);

  const [data, setData] = useState<WorkCheckState | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [preset, setPreset] = useState<string | null>(null);   // 열린 연결 폼의 메일 종류
  const [outlookOpen, setOutlookOpen] = useState(false);
  const [outlookBusy, setOutlookBusy] = useState(false);
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    if (!businessId) return;
    const seq = ++loadSeq.current;
    try {
      const d = await getWorkCheck(businessId);
      if (seq !== loadSeq.current) return;
      setData(d); setLoadErr(false);
    } catch {
      if (seq === loadSeq.current) setLoadErr(true);
    }
  }, [businessId]);

  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(load);

  // 다른 화면·창에서 메일 상태가 바뀌면(답변 불필요·새 메일) 다시 읽는다 — 신호만 받고 서버에서 다시 센다
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const kick = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => { void load(); }, 400); };
    const off = onSocket('mail:updated', kick);
    const offNew = onSocket('mail:new', kick);
    const onRe = () => kick();
    window.addEventListener('socket:reconnected', onRe);
    return () => { off(); offNew(); window.removeEventListener('socket:reconnected', onRe); if (timer) clearTimeout(timer); };
  }, [load]);

  // 읽는 중 — 보이는 동안 30초마다 진행을 다시 본다
  useEffect(() => {
    if (data?.state !== 'reading') return undefined;
    const id = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 30000);
    return () => clearInterval(id);
  }, [data?.state, load]);

  const askOutlook = async () => {
    if (!businessId || outlookBusy) return;
    setOutlookBusy(true);
    try {
      await markWorkCheckInterest(businessId, 'outlook_waitlist');
      await load();
    } catch { /* 표시만 남는다 — 다시 누를 수 있다 */ }
    finally { setOutlookBusy(false); }
  };
  const outlookAsked = !!data?.interests.includes('outlook_waitlist');

  const connectPanel = (
    <>
      <Section data-testid="workcheck-connect">
        <SectionTitle>{t('connect.heading')}</SectionTitle>
        <SectionSub>{t('connect.sub')}</SectionSub>
        <TileGrid>
          {TILES.map((tile) => (
            <Tile
              key={tile.key}
              type="button"
              data-testid={`workcheck-tile-${tile.key}`}
              $muted={!tile.preset}
              onClick={() => { if (tile.preset) setPreset(tile.preset); else setOutlookOpen((v) => !v); }}
            >
              <TileName>{t(`connect.tiles.${tile.key}`)}</TileName>
              {tile.sub && <TileSub>{t(`connect.tiles.${tile.sub}`)}</TileSub>}
            </Tile>
          ))}
        </TileGrid>
        {outlookOpen && (
          <Note data-testid="workcheck-outlook">
            <strong>{t('connect.outlookTitle')}</strong>
            {outlookAsked
              ? <span>{t('connect.outlookDone')}</span>
              : (
                <NoteRow>
                  <span>{t('connect.outlookBody')}</span>
                  <ActionButton tone="secondary" size="sm" loading={outlookBusy} onClick={askOutlook} data-testid="workcheck-outlook-notify">
                    {t('connect.outlookBtn')}
                  </ActionButton>
                </NoteRow>
              )}
          </Note>
        )}
        <Trust>{t('connect.trust')}</Trust>
      </Section>
    </>
  );

  const calendarPanel = (
    <Section>
      <SectionTitle>{t('connect.calendarTitle')}</SectionTitle>
      <NoteRow>
        <SectionSub as="span">{t('connect.calendarBody')}</SectionSub>
        <ActionButton tone="secondary" size="sm" onClick={() => navigate('/profile/integrations')} data-testid="workcheck-calendar">
          {t('connect.calendarBtn')}
        </ActionButton>
      </NoteRow>
    </Section>
  );

  let body: React.ReactNode = null;
  if (loadErr && !data) {
    body = (
      <Section>
        <SectionSub>{t('loadFailed')}</SectionSub>
        <ActionButton tone="secondary" size="sm" onClick={() => { void load(); }}>{t('retry')}</ActionButton>
      </Section>
    );
  } else if (!data) {
    body = <Section aria-busy="true"><SectionSub>…</SectionSub></Section>;
  } else if (data.state === 'connect') {
    body = <>{connectPanel}{calendarPanel}</>;
  } else if (data.state === 'reading') {
    const total = Math.max(1, data.sync.accounts);
    body = (
      <>
        <Section data-testid="workcheck-reading">
          <SectionTitle>{t('reading.heading')}</SectionTitle>
          <SectionSub>{t('reading.body')}</SectionSub>
          <Progress>
            <ProgressRow><span>{t('reading.inbox', { done: data.sync.inbox_done, total })}</span><Bar><Fill style={{ width: `${(data.sync.inbox_done / total) * 100}%` }} /></Bar></ProgressRow>
            <ProgressRow><span>{t('reading.sent', { done: data.sync.sent_done, total })}</span><Bar><Fill style={{ width: `${(data.sync.sent_done / total) * 100}%` }} /></Bar></ProgressRow>
          </Progress>
        </Section>
        {calendarPanel}
      </>
    );
  } else if (businessId) {
    body = <WorkCheckResult businessId={businessId} data={data} reload={load} />;
  }

  return (
    <PageShell title={t('title')}>
      <Wrap>
        <Lead>{t('subtitle')}</Lead>
        {body}
      </Wrap>
      <DetailDrawer open={preset !== null} onClose={() => setPreset(null)} ariaLabel={t('connect.drawerTitle') as string}>
        {preset !== null && businessId && (
          <MailAccountEditForm
            key={preset}
            initial={null}
            initialPreset={preset}
            businessId={businessId}
            scope="personal"
            onSaved={async () => { setPreset(null); await load(); }}
            onClose={() => setPreset(null)}
          />
        )}
      </DetailDrawer>
    </PageShell>
  );
};

export default WorkCheckPage;

const Wrap = styled.div`max-width: 880px; margin: 0 auto;`;
const Lead = styled.p`margin: 0 0 16px; font-size: 0.875rem; color: #475569; line-height: 1.5;`;
const TileGrid = styled.div`
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px;
  ${mediaPhone} { grid-template-columns: repeat(2, minmax(0, 1fr)); }
`;
const Tile = styled.button<{ $muted: boolean }>`
  display: flex; flex-direction: column; align-items: flex-start; gap: 4px;
  padding: 12px 14px; text-align: left; cursor: pointer;
  background: ${(p) => (p.$muted ? '#F8FAFC' : '#FFFFFF')}; border: 1px solid #E2E8F0; border-radius: 10px;
  &:hover { border-color: #14B8A6; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;
const TileName = styled.span`font-size: 0.875rem; font-weight: 700; color: #0F172A;`;
const TileSub = styled.span`font-size: 0.75rem; color: #64748B;`;
const Note = styled.div`
  margin-top: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; font-size: 0.8125rem; color: #334155;
`;
const NoteRow = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  ${mediaPhone} { flex-direction: column; align-items: flex-start; }
`;
const Trust = styled.p`margin: 14px 0 0; font-size: 0.75rem; color: #64748B;`;
const Progress = styled.div`display: flex; flex-direction: column; gap: 10px;`;
const ProgressRow = styled.div`
  display: grid; grid-template-columns: 160px 1fr; align-items: center; gap: 12px; font-size: 0.8125rem; color: #334155;
  ${mediaPhone} { grid-template-columns: 1fr; gap: 4px; }
`;
const Bar = styled.div`height: 8px; background: #F1F5F9; border-radius: 4px; overflow: hidden;`;
const Fill = styled.div`height: 100%; background: #14B8A6; transition: width 0.3s;`;
