// 메모(댓글) 스레드 — Q Talk 우측 패널 · Q mail 맥락 패널 공통.
//
// 메모는 "어딘가에 붙는 댓글" 이다: 누가 언제 썼는지 보이고, 여러 개가 시간 순으로 쌓이고,
// 공개 범위를 고를 수 있다. 화면마다 한 줄 입력 + [추가] 버튼으로 제각각 만들면 같은 기능이
// 다른 물건처럼 보인다(Q mail 이 그랬다). 디자인 원본은 Q Talk RightPanel 의 메모 — 그대로 박제.
import PersonName from './PersonName';
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type ReactNode } from 'react';
import { useDraftText, useDraftKey } from '../../hooks/useDraftText';
import type { DraftKind } from '../../hooks/draftKinds';
import DraftRestoredNote from './DraftRestoredNote';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { isEnterAction } from '../../utils/imeKey';

export interface NoteItemData {
  id: number;
  body: string;
  visibility: string;             // 'personal' | 'internal' | 'shared'
  author_user_id: number;
  author_name?: string | null;
  created_at?: string | null;
}

interface Props<V extends string> {
  notes: NoteItemData[];
  myUserId: number | null;
  /** 공개 범위 선택 노출 (client 는 숨김) */
  canChooseVisibility?: boolean;
  busy?: boolean;
  /** 성공하면 true — 쓰던 글(초안)은 true 일 때만 비운다. 실패를 삼키는 핸들러가 글을 지우지 못하게 타입으로 강제 */
  // V — 공개 범위 값. 기본은 종전 'internal'|'personal', visibilityOptions 를 넘기면 그 값들로 추론된다
  onAdd: (body: string, visibility: V) => Promise<boolean>;
  /**
   * 공개 범위 선택지를 바꾼다(문서 댓글 «팀만 / 고객도 봄» — 2026-10-15). 첫 값이 기본.
   * 넘기지 않으면 종전 «공개(internal) / 나만(personal)» 그대로(Q talk·메일·Q sale 무변경).
   */
  visibilityOptions?: { value: V; label: string }[];
  /** 목록 최대 높이 — 기본 260px(곁패널). 본문 아래에 이어 붙는 곳은 'none' */
  listMaxHeight?: string;
  /** 이 메모로 스크롤 + 잠깐 강조(알림 링크로 열렸을 때) */
  highlightId?: number | null;
  /** 삭제 버튼을 보일지 — 기본은 본인 메모만. 서버가 준 권한(작성자·관리자)을 쓰는 곳이 넘긴다 */
  canDelete?: (note: NoteItemData) => boolean;
  /** 본인 메모만 삭제 가능 — 넘기지 않으면 삭제 버튼 없음 */
  onDelete?: (id: number) => void | Promise<void>;
  formatTime?: (iso: string) => string;
  emptyText?: string;
  placeholder?: string;
  /** 메타 줄에 덧붙일 것 (예: Q Talk 의 출처 대화 태그) */
  renderMeta?: (note: NoteItemData) => ReactNode;
  /**
   * 운영 #367 — 쓰다 만 메모의 보존. 키는 hooks/useDraftText.useDraftKey 한 곳이 만든다(사용자·워크스페이스·대상).
   * draftKind 를 넘기지 않으면 보존하지 않는다(기존 동작). draftLegacyKey 는 옛 키 한 번 이관용.
   */
  draftKind?: DraftKind;
  draftEntityId?: string | number | null;
  draftBizId?: number | null;
  draftLegacyKey?: string | null;
}

export default function NoteThread<V extends string = 'internal' | 'personal'>({
  notes, myUserId, canChooseVisibility = true, busy,
  onAdd, onDelete, formatTime, emptyText, placeholder, renderMeta,
  draftKind, draftEntityId, draftBizId, draftLegacyKey,
  visibilityOptions, listMaxHeight, highlightId, canDelete,
}: Props<V>) {
  const { t } = useTranslation('common');
  // 운영 #367 — 대상이 바뀌어도(다른 대화·다른 스레드) 쓰던 글은 그 대상에 남아 있다가 돌아오면 되살아난다.
  // ★ 훅은 조건 없이 **항상** 부른다. 보존 여부로 훅 호출을 가르면 그 prop 이 바뀌는 순간
  //   훅 순서가 어긋나 상세 전체가 죽는다(React #310 — 정적 검사로는 안 잡힌다).
  const draftStorage = useDraftKey(draftKind ?? 'qtalk-note', draftKind ? draftEntityId : null, draftBizId);
  const draft = useDraftText(draftKind ? draftStorage : null, { legacyKey: draftLegacyKey });
  const [localText, setLocalText] = useState('');
  const draftKey = !!draftKind;
  const text = draftKey ? draft.text : localText;
  const setText = draftKey ? draft.setText : setLocalText;
  const [shared, setShared] = useState(true);
  const [optVis, setOptVis] = useState<V | null>(null);
  const chosenOpt = visibilityOptions && visibilityOptions.length
    ? (visibilityOptions.find((o) => o.value === optVis) || visibilityOptions[0]).value
    : null;
  const listRef = useRef<HTMLDivElement>(null);
  // 알림 링크로 열렸을 때 — 그 메모로 스크롤하고 잠깐 강조한다(목록이 그려진 뒤 한 번)
  const [flashId, setFlashId] = useState<number | null>(null);
  const flashedRef = useRef<number | null>(null);
  useEffect(() => {
    if (!highlightId || flashedRef.current === highlightId) return;
    const el = listRef.current?.querySelector(`[data-note-id="${highlightId}"]`) as HTMLElement | null;
    if (!el) return;
    flashedRef.current = highlightId;
    el.scrollIntoView({ block: 'center' });
    setFlashId(highlightId);
    const tm = window.setTimeout(() => setFlashId(null), 1600);
    return () => window.clearTimeout(tm);
  }, [highlightId, notes]);

  const submit = async () => {
    const body = text.trim();
    if (!body || busy) return;
    // ★ 성공했을 때만 비운다 — 저장이 실패했는데 입력칸이 비면 사용자는 쓰던 글을 잃는다(초안 계약 ②).
    const ok = await onAdd(body, (chosenOpt ?? (shared ? 'internal' : 'personal')) as V);
    if (ok !== true) return;
    if (draftKey) draft.clear(); else setLocalText('');
    requestAnimationFrame(() => { if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; });
  };

  // ★ 2026-09-14 — **Enter 로 보낸다** (Irene: *"입력란 + Enter 전송. 모든 곳 동일한 형태야.
  //   다른 곳도 찾아서 수정해."*). 메모는 채팅처럼 짧게 여러 번 쓰는 입력이라, 매번 ⌘+Enter 를
  //   요구하면 보내는 방법을 모르는 칸이 된다. 줄바꿈은 **Shift+Enter**(채팅 표준).
  //
  //   ⚠️ UI_DESIGN_GUIDE §1.8 "Enter 단독 저장 금지" 는 **폼의 생성/추가/승인 버튼**에 대한 규칙이다
  //     (잘못 누르면 되돌리기 어려운 것). 메모는 본인이 바로 지울 수 있고 채팅형 입력이라 예외로 둔다 —
  //     그 예외를 §1.8 에 적어 두었다. 조용히 어기지 않는다.
  //
  //   ★ IME 가드는 그대로다. 한글은 Enter 가 **마지막 음절을 확정하는 키**이기도 해서,
  //     가드가 없으면 "안녕하세" 까지만 쓴 글이 전송된다(memory feedback_ime_enter_needs_guard).
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!isEnterAction(e)) return;          // 조합 중 Enter · Enter 아님 → 그대로 흘려보낸다
    if (e.shiftKey) return;                 // Shift+Enter = 줄바꿈
    e.preventDefault();
    submit();                               // Enter · ⌘/Ctrl+Enter 둘 다 전송
  };

  return (
    <Wrap>
      <List ref={listRef} $maxH={listMaxHeight}>
        {notes.length === 0 && (
          <Empty>{emptyText || (t('note.empty', { defaultValue: '아직 메모가 없습니다' }) as string)}</Empty>
        )}
        {notes.map((n) => (
          <Item key={n.id} data-testid="note-item" data-note-id={n.id} $flash={flashId === n.id}>
            {n.visibility === 'personal' && (
              <Vis>{t('note.onlyMe', { defaultValue: '나만' }) as string}</Vis>
            )}
            <Content>
              <Body>{n.body}</Body>
              <Meta>
                {n.author_name ? <PersonName userId={n.author_user_id} name={n.author_name} /> : t('note.someone', { defaultValue: '팀원' }) as string}
                {n.created_at && formatTime ? ` · ${formatTime(n.created_at)}` : ''}
                {renderMeta ? renderMeta(n) : null}
                {onDelete && (canDelete ? canDelete(n) : (myUserId != null && Number(n.author_user_id) === Number(myUserId))) && (
                  <>
                    {' · '}
                    <DelBtn type="button" data-testid="note-delete" onClick={() => onDelete(n.id)}>
                      {t('note.delete', { defaultValue: '삭제' }) as string}
                    </DelBtn>
                  </>
                )}
              </Meta>
            </Content>
          </Item>
        ))}
      </List>

      <InputRow>
        <TextInput
          data-testid="note-input"
          rows={1}
          {...(draftKey ? draft.bind : { value: text, onChange: (e: ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value) })}
          disabled={busy}
          onKeyDown={onKeyDown}
          placeholder={placeholder || (t('note.placeholder', { defaultValue: '메모 작성... (Enter 저장 · Shift+Enter 줄바꿈)' }) as string)}
        />
        {canChooseVisibility && visibilityOptions && visibilityOptions.length > 0 && (
          <VisToggle>
            {visibilityOptions.map((o) => (
              <VisOption key={o.value} type="button" data-testid={`note-vis-${o.value}`} $active={chosenOpt === o.value} onClick={() => setOptVis(o.value)}>
                {o.label}
              </VisOption>
            ))}
          </VisToggle>
        )}
        {canChooseVisibility && !visibilityOptions && (
          <VisToggle>
            <VisOption type="button" $active={shared} onClick={() => setShared(true)}>
              {t('note.withTeam', { defaultValue: '공개' }) as string}
            </VisOption>
            <VisOption type="button" $active={!shared} onClick={() => setShared(false)}>
              {t('note.onlyMe', { defaultValue: '나만' }) as string}
            </VisOption>
          </VisToggle>
        )}
        <SendBtn
          data-testid="note-send"
          type="button"
          onClick={submit}
          disabled={!text.trim() || !!busy}
          title={t('note.saveHint', { defaultValue: '저장 (Enter)' }) as string}
          aria-label={t('note.saveHint', { defaultValue: '저장 (Enter)' }) as string}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="22" y1="2" x2="11" y2="13" />
            <polygon points="22 2 15 22 11 13 2 9 22 2" />
          </svg>
        </SendBtn>
      </InputRow>
      {draftKey && <DraftRestoredNote draft={draft} />}
    </Wrap>
  );
}

const Wrap = styled.div`display: flex; flex-direction: column; gap: 8px; min-width: 0;`;
const List = styled.div<{ $maxH?: string }>`
  display: flex; flex-direction: column; gap: 6px;
  max-height: ${(p) => p.$maxH || '260px'}; overflow-y: auto;
`;
const Empty = styled.div`font-size: 0.75rem; color: #94A3B8; padding: 6px 0;`;
const Item = styled.div<{ $flash?: boolean }>`
  display: flex; align-items: flex-start; gap: 6px;
  padding: 8px 10px; background: ${(p) => (p.$flash ? '#F0FDFA' : '#F8FAFC')}; border-radius: 8px;
  box-shadow: ${(p) => (p.$flash ? '0 0 0 2px #14B8A6' : 'none')};
  transition: background 0.4s, box-shadow 0.4s;
`;
const Vis = styled.span`
  flex-shrink: 0; margin-top: 1px; padding: 1px 6px; border-radius: 999px;
  font-size: 0.625rem; font-weight: 700; color: #92400E; background: #FEF3C7;
`;
const Content = styled.div`min-width: 0; flex: 1;`;
const Body = styled.div`font-size: 0.75rem; color: #334155; line-height: 1.55; white-space: pre-wrap; word-break: break-word;`;
const Meta = styled.div`margin-top: 3px; font-size: 0.6875rem; color: #94A3B8;`;
const DelBtn = styled.button`
  border: none; background: none; padding: 0; cursor: pointer;
  font-size: 0.6875rem; color: #94A3B8;
  &:hover { color: #DC2626; }
`;
const InputRow = styled.div`
  display: flex; align-items: flex-end; gap: 6px;
  padding: 6px; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 10px;
  &:focus-within { border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.12); }
`;
const TextInput = styled.textarea`
  flex: 1; min-width: 0; border: none; outline: none; resize: none;
  font-size: 0.75rem; color: #0F172A; line-height: 1.5; max-height: 96px;
  font-family: inherit;
  &::placeholder { color: #94A3B8; }
`;
const VisToggle = styled.div`display: flex; flex-shrink: 0; border: 1px solid #E2E8F0; border-radius: 999px; overflow: hidden;`;
const VisOption = styled.button<{ $active: boolean }>`
  border: none; cursor: pointer; padding: 3px 8px;
  font-size: 0.625rem; font-weight: 700;
  color: ${(p) => (p.$active ? '#0F766E' : '#94A3B8')};
  background: ${(p) => (p.$active ? '#F0FDFA' : '#FFFFFF')};
`;
const SendBtn = styled.button`
  flex-shrink: 0; width: 28px; height: 28px; border: none; border-radius: 8px; cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  color: #FFFFFF; background: #14B8A6;
  &:hover:not(:disabled) { background: #0D9488; }
  &:disabled { opacity: 0.4; cursor: not-allowed; }
`;
