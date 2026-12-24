// NoteWindowPage — Q note 노트 하나를 새 창으로 (/note-popout/:sessionId) · 2026-12-11
//   Irene: «새창으로 열기 기능이 있으면 좋겠어. 열어두고 다른 곳 가는 건 본체 앱을 쓰게.»
//
//   QNotePage 를 **그대로** MainLayout 없이 얹는다(메일 새 창과 같은 방식 — 베끼면 노트 화면이 두 벌로 갈라진다).
//   창 폭이 좁으면 QNotePage 의 기존 좁은 폭 분기(목록 ↔ 노트)를 그대로 쓴다.
//   창 안 노트 이동은 /note-popout/:id 로 머물고, 문서 보기 같은 다른 화면은 본 창에 부탁한다(QNotePage windowMode).
//
//   녹음 — 녹음 엔진은 창마다 하나라 스트림을 창 사이로 옮길 수 없다(녹음 이탈 보호 설계 «새 창에서 계속» 금지와 같은 이유).
//   본 창에서 녹음 중에 이 창을 열면 이 창은 «다른 기기에서 녹음 중» 으로 실시간 받아쓰기를 보여 주고,
//   [이 기기로 옮겨 녹음] 을 누르면 이 창이 마이크를 잡고 본 창 녹음은 서버가 닫는다(기존 옮겨 녹음 그대로).
//   이 창에서 녹음하면 본 창 탭바·좌측 메뉴에 «새 창에서 녹음 중» 이 뜬다(services/recordingPresence).
//   창을 닫으려 하면 녹음 중일 때 브라우저가 묻는다(녹음 엔진의 beforeunload — 기존).
import React, { Suspense, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import styled from 'styled-components';
import QNotePage from './QNotePage';
import { markPopoutWindow } from '../../utils/popout';
import { useAppShellLock } from '../../hooks/useAppShellLock';
import { installRecordingPresence } from '../../services/recordingPresence';
import { lazyRetry } from '../../utils/lazyWithRetry';

// 이 창에는 앱 크롬이 없다 — «Cue» 를 눌러도 받을 곳이 없어 여기서 같이 띄운다(2026-12-24)
const CueHelpDrawer = lazyRetry(() => import('../../components/Common/CueHelpDrawer'));

const NoteWindowPage: React.FC = () => {
  useAppShellLock();
  const { pathname } = useLocation();

  useEffect(() => {
    document.body.dataset.popout = '1';
    markPopoutWindow();
    installRecordingPresence();
    return () => { delete document.body.dataset.popout; };
  }, []);

  return (
    <>
      <Shell data-testid="qnote-window">
        <QNotePage windowMode />
      </Shell>
      <Suspense fallback={null}><CueHelpDrawer windowPath={pathname} /></Suspense>
    </>
  );
};

export default NoteWindowPage;

const Shell = styled.div`
  /* 팝아웃 창 공통 높이 — QTaskStandalonePage 와 같은 이유(--vvh 하나) */
  height: 100vh;
  height: 100dvh;
  height: var(--vvh, 100dvh);
  width: 100vw;
  overflow: hidden;
  background: #FFFFFF;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  padding-top: var(--pq-safe-top, 0px);
  & > * { flex: 1; min-height: 0; }
`;
