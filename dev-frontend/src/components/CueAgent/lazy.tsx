/**
 * Cue 에이전트 조각의 입구 — 화면들은 이 파일만 import 한다(이 파일엔 번역·데이터가 없다).
 * 조각은 React.lazy 로 따로 실린다: 꺼진 사람(useCueAgentEnabled false)은 그리지 않으니 청크·번역·API 요청이 0.
 * ★ 쓰는 곳은 반드시 `useCueAgentEnabled()` 가 true 일 때만 그린다.
 */
import { lazy, Suspense, type ComponentProps, type ComponentType, type JSX } from 'react';

function wrap<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  const L = lazy(load);
  return function CueLazy(props: P) {
    return <Suspense fallback={null}><L {...(props as P & JSX.IntrinsicAttributes)} /></Suspense>;
  };
}

export const CueSidebarRow = wrap(() => import('./CueSidebarRow'));
export const CueRoom = wrap(() => import('./CueRoom'));
export const CueRoomListItem = wrap(() => import('./CueRoomListItem'));
export const CueTaskChip = wrap(() => import('./CueTaskChip'));
export const CueTaskSection = wrap(() => import('./CueTaskSection'));
export const CueHandoffWithAgent = wrap(() => import('./CueHandoffWithAgent'));
export const CueSuggestSection = wrap(() => import('./CueSuggestSection'));
export const CueTaskFilter = wrap(() => import('./CueTaskFilter'));
export const CueCandidateBar = wrap(() => import('./CueCandidateBar'));
export const CueProfileLine = wrap(() => import('./CueProfileLine'));
export const CueAgentSettings = wrap(() => import('./settings/CueAgentSettings'));
export const CueAgentSettingsLink = wrap(() => import('./settings/SettingsLink'));
export type CueRoomProps = ComponentProps<typeof CueRoom>;
