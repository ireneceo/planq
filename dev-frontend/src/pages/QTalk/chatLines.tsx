// 대화 본문 가운데 한 줄들 — «여기까지 읽음» 구분선 · 시스템 안내줄(«A님이 B님을 초대했어요»).
//   ChatPanel 에서 뺐다(god-file 래칫). 안내줄 설계: docs/CHAT_JOIN_NOTICE_DESIGN.md §1-e · §3.
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { SystemLineMeta } from './types';

// '여기까지 읽음' 구분선 — 진입 시점 기준 첫 안 읽은 메시지 앞. 가운데 라벨 + 양옆 라인(Coral).
export const UnreadDivider = styled.div`
  display: flex; align-items: center; gap: 10px;
  margin: 24px 4px 8px; color: #F43F5E; font-size: 0.6875rem; font-weight: 700;  /* #209 — 옛 flex gap 대체 */
  &::before, &::after { content: ''; flex: 1; height: 1px; background: rgba(244, 63, 94, 0.25); }
  span { flex-shrink: 0; letter-spacing: 0.2px; }
`;

// 시스템 안내줄 — 위와 같은 뼈대(가운데 한 줄), 회색 글자·선 없음. 아바타·이름·시간·툴바·반응·선택·읽음 없음.
const SystemLine = styled.div`
  display: flex; justify-content: center;
  margin: 14px 12px 10px;
  color: #94A3B8; font-size: 0.75rem; font-weight: 500; line-height: 1.45;
  text-align: center;
  span { max-width: 100%; overflow-wrap: anywhere; letter-spacing: -0.1px; }
`;

const MAX_NAMES = 3;

// 서버 meta.system 을 보는 사람 언어로. 이름은 서버가 쓴 순간의 워크스페이스 표시명 스냅샷(기록).
//   모르는 type 이면 서버가 쓴 완성 문장(body)을 그대로 — 상태값 규약.
export function systemLineText(t: TFunction, system: SystemLineMeta, fallbackBody?: string | null): string {
  if (!system || system.type !== 'join' || !Array.isArray(system.users) || system.users.length === 0) {
    return String(fallbackBody || '');
  }
  const users = system.users;
  const list = users.slice(0, MAX_NAMES).map((u) => t('system.name', { name: u.name, defaultValue: '{{name}}님' }) as string).join(', ');
  const names = users.length > MAX_NAMES
    ? (t('system.namesMore', { names: list, count: users.length - MAX_NAMES, defaultValue: '{{names}} 외 {{count}}명' }) as string)
    : list;
  const by = system.by;
  if (by && !users.some((u) => u.id === by.id)) {
    return t('system.joinBy', { actor: by.name, names, defaultValue: '{{actor}}님이 {{names}}을 초대했어요' }) as string;
  }
  return t('system.joinSelf', { names, defaultValue: '{{names}}이 들어왔어요' }) as string;
}

export function SystemLineRow({ id, system, body }: { id: number; system: SystemLineMeta; body?: string | null }) {
  const { t } = useTranslation('qtalk');
  return (
    <SystemLine data-testid="chat-system-line" data-msg-id={id} role="note">
      <span>{systemLineText(t, system, body)}</span>
    </SystemLine>
  );
}
