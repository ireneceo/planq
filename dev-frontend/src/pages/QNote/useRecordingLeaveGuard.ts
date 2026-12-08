// pages/QNote/useRecordingLeaveGuard.ts — 녹음하는 화면이 «지금 녹음 중» 을 앱 전체에 알린다 (2026-11-19 · Fable 설계)
//
//   녹음이 실제로 도는 동안(phase==='recording')만 services/recordingGuard 에 등록한다 — 메뉴 이동·탭 닫기·탭 정지·
//   새로고침·로그아웃·워크스페이스 전환이 그 등록을 보고 묻거나(확인창) 녹음 탭을 살린다(이동을 새 탭으로).
//   - 탭 모드면 그 탭에 빨간 점(tabStore.setTabIndicator).
//   - 프로젝트 탭에 얹혀 있을 때 부모에게도 알린다(onRecordingChange — 부모가 다른 탭으로 옮겨도 트리를 살린다).
//   QNotePage(god-file)에서 옮겨 왔다 — 그 파일의 줄 수를 늘리지 않으려고 훅으로 뺐다.
import { useEffect } from 'react';
import { useTabId } from '../../contexts/TabActiveContext';
import { tabStore } from '../../stores/tabStore';

// ★ 2026-12-08 (Fable U4) 녹음 보호 등록은 녹음 엔진(services/qnoteRecorder)이 한다 — 녹음이 화면 밖에 살기 때문이다.
//   여기서는 화면 쪽 표시만: 탭 빨간 점(탭 모드) · 프로젝트 탭 부모에게 알림.
export function useRecordingLeaveGuard(recording: boolean, onRecordingChange?: (recording: boolean) => void) {
  const tabId = useTabId();

  useEffect(() => {
    if (tabId) tabStore.setTabIndicator(tabId, recording ? 'recording' : null);
    onRecordingChange?.(recording);
  }, [recording, tabId, onRecordingChange]);

  useEffect(() => () => {
    if (tabId) tabStore.setTabIndicator(tabId, null);
  }, [tabId]);
}
