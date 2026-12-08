// 원본 파일을 휴지통에 넣으면 채팅 첨부도 빠지고, 복구하면 돌아온다 (2026-12-08 · Fable 설계 qmxee0csz).
//   서버 services/chatAttachmentTrash 가 커밋 뒤 conv:<id>(고객에게 안 보이는 메시지면 :staff)로 두 신호를 보낸다.
//   - 직원 화면: 첨부를 빼고 «삭제된 파일 N개» 자리표시(removed_attachment_count)를 늘린다.
//   - 고객 화면: 본문 없던 메시지면(hidden_for_client) 메시지째 뺀다 — 고객에게는 자리도 없다.
//   QTalkPage 의 소켓 effect 가 부른다(QTalkPage 는 god-file 래칫 대상이라 여기로 뺐다).
import type { Dispatch, SetStateAction } from 'react';
import type { MockMessage } from './types';
import * as qtalkApi from '../../services/qtalk';

type On = <T>(evt: string, cb: (data: T) => void) => void;
type SetMessages = Dispatch<SetStateAction<Record<number, MockMessage[]>>>;
interface SignalAttachment { id: number; file_name: string; file_size: number; mime_type?: string | null; file_id?: number | null; preview_url?: string | null; drive_editable?: boolean }

export function bindAttachmentTrashSignals(
  on: On,
  setMessages: SetMessages,
  isClientView: () => boolean,
  activeConversationId: () => number | null,
  mapVisibleMessages: (list: qtalkApi.ApiMessage[]) => MockMessage[],
): void {
  on('message:attachment_removed', (data: { conversation_id: number; message_id: number; attachment_ids: number[]; hidden_for_client?: boolean }) => {
    const client = isClientView();
    setMessages((prev) => {
      const arr = prev[data.conversation_id];
      if (!arr) return prev;
      const gone = new Set(data.attachment_ids || []);
      let touched = false;
      const next = arr.flatMap((m) => {
        if (m.id !== data.message_id) return [m];
        touched = true;
        if (client && data.hidden_for_client) return [];
        const before = (m.attachments || []).length;
        const attachments = (m.attachments || []).filter((a) => !gone.has(a.id));
        const removed = before - attachments.length;
        return [{ ...m, attachments, removed_attachment_count: client ? 0 : (m.removed_attachment_count || 0) + removed }];
      });
      return touched ? { ...prev, [data.conversation_id]: next } : prev;
    });
  });

  on('message:attachment_restored', (data: { conversation_id: number; message_id: number; attachment: SignalAttachment }) => {
    let missing = false;
    setMessages((prev) => {
      const arr = prev[data.conversation_id];
      if (!arr) return prev;
      if (!arr.some((m) => m.id === data.message_id)) { missing = true; return prev; }
      const a = data.attachment;
      return {
        ...prev,
        [data.conversation_id]: arr.map((m) => {
          if (m.id !== data.message_id || (m.attachments || []).some((x) => x.id === a.id)) return m;
          return {
            ...m,
            attachments: [...(m.attachments || []), { id: a.id, file_name: a.file_name, file_size: a.file_size, mime_type: a.mime_type ?? null, preview_url: a.preview_url ?? null, file_id: a.file_id ?? null, drive_editable: !!a.drive_editable }],
            removed_attachment_count: Math.max(0, (m.removed_attachment_count || 0) - 1),
          };
        }),
      };
    });
    // 고객 화면에서 메시지째 빠져 있던 것이면 그 대화의 최신 창을 다시 읽는다(자리를 몰라 끼워 넣을 수 없다).
    //   창 밖의 옛 메시지는 앞에 그대로 둔다(visibility 복귀와 같은 병합).
    const cid = data.conversation_id;
    if (!missing || cid !== activeConversationId()) return;
    qtalkApi.listConversationMessages(cid).then((msgs) => {
      const fresh = mapVisibleMessages(msgs);
      if (!fresh.length) return;
      setMessages((prev) => {
        const older = (prev[cid] || []).filter((m) => m.id < fresh[0].id);
        return { ...prev, [cid]: [...older, ...fresh] };
      });
    }).catch(() => null);
  });
}
