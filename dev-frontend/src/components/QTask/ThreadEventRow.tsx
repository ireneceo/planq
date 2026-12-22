// 댓글 흐름에 끼는 «일어난 일» 한 줄 — 결과물 버전 시점(2026-09-16)과 다른 사람의 행동(2026-12-22 · taskThreadEvents).
//   댓글과 섞이되 **다르게 보여야** 한다 — 사람이 쓴 말이 아니라 일어난 일이다. 배경 없이 옅은 선 한 줄(댓글 카드보다 가볍게).
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PersonName, { withPersonName } from '../Common/PersonName';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { formatDayTime } from '../../utils/dateFormat';
import type { ThreadNode } from './taskThreadEvents';

type EventNode = Exclude<ThreadNode<never>, { kind: 'comment' }>;

const ThreadEventRow: React.FC<{ node: EventNode; bizId: number | null | undefined }> = ({ node, bizId }) => {
  const { t } = useTranslation('qtask');
  const { tz } = useTimeFormat();   // 워크스페이스 시간대 — 글자를 잘라 쓰면 UTC 라 9시간 이르게 보인다
  const name = (id: number | null, n: string) => <PersonName userId={id ?? undefined} bizId={bizId ?? undefined} name={n} testId="task-thread-actor" />;
  let testId: string; let body: React.ReactNode;
  if (node.kind === 'version') {
    const { ver } = node;
    testId = `task-version-event-${ver.id}`;
    const added = t('detail.versionAdded', { defaultValue: '결과물 v{{n}} 추가됨', n: ver.round }) as string;
    body = node.submitted && ver.who
      ? <>{withPersonName(t('detail.threadEvent.submit', { name: '\u0000', defaultValue: '{{name}}님이 확인 요청을 보냈습니다' }) as string, name(ver.whoId, ver.who))}
        {` · ${t('detail.threadEvent.deliverable', { n: ver.round, defaultValue: '결과물 v{{n}}' }) as string}`}</>
      : <>{added}{ver.who ? <>{' · '}{name(ver.whoId, ver.who)}</> : null}</>;
  } else {
    testId = `task-thread-event-${node.action}`;
    body = withPersonName(t(`detail.threadEvent.${node.action}`, { name: '\u0000' }) as string, name(node.actor.id, node.actor.name));
  }
  return (
    <Row data-testid={testId} data-thread-event="">
      <Dot aria-hidden />
      <Text>{body}</Text>
      <Time>{formatDayTime(node.at, { tz })}</Time>
    </Row>
  );
};

export default ThreadEventRow;

const Row = styled.div`
  display: flex; align-items: center; gap: 8px;
  padding: 6px 2px; margin: 2px 0 6px;
  border-top: 1px dashed #E2E8F0;
  color: #64748B; font-size: 0.75rem; font-weight: 600;
  /* ★ 여기에 «> span { flex: 1 }» 을 두지 말 것 (2026-09-17, Irene: "앞에 길게 늘어진 아이콘은 뭐야?").
     이 줄의 자식은 **셋 다 span** 이다 — 점·본문·시각. 자손 선택자(0,1,1)가
     컴포넌트 자기 클래스(0,1,0)를 이겨서 **점에도 flex:1 이 먹었다.**
     flex-shrink:0 은 커지는 것을 막지 못한다. 늘어날 칸은 **그 칸에만** 지정한다.
     ★ 이 주석에 백틱을 쓰지 말 것 — styled 템플릿이 거기서 끊긴다. */
`;
const Dot = styled.span`
  width: 6px; height: 6px; border-radius: 50%;
  flex: 0 0 auto;            /* 늘지도 줄지도 않는다 — 점은 점이다 */
  background: #14B8A6;
`;
/* 가운데 본문만 남는 자리를 차지한다(늘어나는 칸은 여기 하나). */
const Text = styled.span`
  flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere;
`;
const Time = styled.span`
  flex: 0 0 auto;            /* 시각도 늘지 않는다 */
  color: #94A3B8; font-weight: 500;
`;
