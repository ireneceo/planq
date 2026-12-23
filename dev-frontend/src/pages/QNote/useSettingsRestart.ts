// pages/QNote/useSettingsRestart.ts — 녹음 중 바꾼 설정을 녹음에 먹인다 (2026-12-23 Irene «녹음할때 중간에 설정 바꾸면 적용이 안되는데»)
//
//   받아쓰기 언어·어휘는 받아쓰기 연결에 박혀 있어 새 연결이어야 먹는다(서버 settings_reloaded.needs_restart).
//   - 마이크 녹음: 엔진이 연결만 갈아 끼우고 바로 이어 녹음한다 — 누를 것이 없다.
//   - 온라인 회의: 탭 공유 창이 사용자 클릭을 요구해 자동으로 못 잇는다 → 잠시 멈추고 [녹음 이어하기] 를 안내한다(2026-12-08).
//   설정 창이 열려 있는 동안은 미룬다 — 단어를 하나씩 넣을 때마다 녹음이 끊기지 않게.
import { useCallback, useEffect, useRef, useState } from 'react';
import { restartForSettings } from '../../services/qnoteRecorder';

export function useSettingsRestart({ phase, settingsOpen, pause }: { phase: string; settingsOpen: boolean; pause: () => void }) {
  const [wanted, setWanted] = useState(false);
  const pauseRef = useRef(pause);
  pauseRef.current = pause;
  const pausedRef = useRef(false);   // 이 까닭으로 이미 멈췄다 — 다시 «녹음 중» 이 되면 새 설정이다
  useEffect(() => {
    if (!wanted) { pausedRef.current = false; return; }
    if (phase === 'recording') {
      if (pausedRef.current) { setWanted(false); return; }
      if (settingsOpen) return;
      if (restartForSettings()) { setWanted(false); return; }
      pausedRef.current = true;
      pauseRef.current();
      return;
    }
    if (phase === 'paused') { pausedRef.current = true; return; }   // 이미 멈춰 있다 — 이어하면 새 연결이 새 설정을 읽는다
    setWanted(false);
  }, [wanted, phase, settingsOpen]);
  const request = useCallback(() => setWanted(true), []);
  return { settingsRestart: wanted, requestSettingsRestart: request };
}
