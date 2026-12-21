// OutputKindLinkRows — 업무 상세 «산출물» 칸의 산출물별 링크 줄 (docs/TASK_DELIVERABLES_DESIGN.md §12.4)
//
//   Irene 2026-12-21: «업무상세에 산출물에 링크값을 넣을 수도 있게 해줘.»
//   줄은 서버 값(items — 연결 행이 있는 산출물)마다 하나. 저장 중인 Picker 값으로 그리지 않는다(연결 행 없으면 404).
//   저장 = 산출물 하나의 링크만 PUT(/output-kinds/:kindId/link) — blur·Enter 에 저장, Esc 취소. 반복 업무여도 범위를 묻지 않는다(이 업무만).
//   href 는 safeHttpHref 를 거친다(두 번째 방어).
import React, { useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import AutoSaveField, { type AutoSaveHandle } from '../Common/AutoSaveField';
import { LinkIcon, EditIcon, CloseIcon } from '../Common/Icons';
import { labelOf, outputErrorKey, type OutputKindLite } from './outputKindLabel';
import { safeHttpHref, toSubmitUrl, linkLabel } from '../../utils/httpUrl';
import { isEnterAction } from '../../utils/imeKey';

interface Props {
  taskId: number;
  items: OutputKindLite[];
  onSaved: (next: OutputKindLite[]) => void;
}

const OutputKindLinkRows: React.FC<Props> = ({ taskId, items, onSaved }) => {
  if (items.length === 0) return null;
  return (
    <Rows data-testid="task-output-kind-links">
      {items.map((k) => <LinkRow key={`${taskId}-${k.id}`} taskId={taskId} item={k} onSaved={onSaved} />)}
    </Rows>
  );
};

export default OutputKindLinkRows;

const LinkRow: React.FC<{ taskId: number; item: OutputKindLite; onSaved: (next: OutputKindLite[]) => void }> = ({ taskId, item, onSaved }) => {
  const { t, i18n } = useTranslation('qtask');
  const name = labelOf(item, i18n.language);
  const href = safeHttpHref(item.url);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const saveRef = useRef<AutoSaveHandle>(null);
  const valueRef = useRef<string | null>(null);   // 보낼 값 — 클로저는 바뀌기 전 값을 본다
  const inputRef = useRef<HTMLInputElement>(null);
  const failedRef = useRef<string | null | undefined>(undefined);   // 방금 거절된 값 — 같은 값으로 blur 가 또 보내지 않게
  const cancelRef = useRef(false);                // Esc 로 닫는 중 — 사라지는 입력칸의 blur 가 저장하지 않게

  const send = async () => {
    const url = valueRef.current;
    const r = await apiFetch(`/api/tasks/${taskId}/output-kinds/${item.id}/link`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.success) {
      const k = outputErrorKey(j?.message);
      setErr((k ? t(k) : t('outputs.link.saveFailed', '링크를 저장하지 못했습니다')) as string);
      setEditing(true);   // 입력값은 남긴다 — 다시 고칠 수 있게
      failedRef.current = url;
      setTimeout(() => inputRef.current?.focus(), 0);   // 칸으로 돌아간다(Esc 가 상세가 아니라 이 칸을 취소하게)
      throw new Error('save_failed');
    }
    setErr(null);
    failedRef.current = undefined;
    setEditing(false);
    onSaved((j.data?.output_kinds || []) as OutputKindLite[]);
  };

  const commit = () => {
    if (cancelRef.current) { cancelRef.current = false; return; }
    const next = toSubmitUrl(draft);
    if (next === (item.url || null)) { setEditing(false); setErr(null); return; }
    if (failedRef.current !== undefined && next === failedRef.current) return;   // 그대로면 안내만 남긴다
    valueRef.current = next;
    saveRef.current?.triggerSave();
  };
  const startEdit = () => { cancelRef.current = false; failedRef.current = undefined; setDraft(item.url || ''); setErr(null); setEditing(true); };
  const remove = () => { valueRef.current = null; saveRef.current?.triggerSave(); };

  return (
    <Row data-testid={`task-output-kind-link-${item.id}`}>
      <Name title={name}>{name}</Name>
      <Body>
        <AutoSaveField key={`oklink-${taskId}-${item.id}`} ref={saveRef} type="input" debounceMs={10} onSave={send} style={{ display: 'block' }}>
          <Inner>
            {editing ? (
              <UrlInput ref={inputRef} type="url" inputMode="url" autoFocus value={draft}
                placeholder={t('outputs.link.placeholder', '링크 붙여넣기 (https://…)') as string}
                aria-label={t('outputs.link.placeholder', '링크 붙여넣기 (https://…)') as string}
                aria-invalid={!!err}
                onChange={(e) => { setDraft(e.target.value); if (err) setErr(null); }}
                onBlur={commit}
                onKeyDown={(e) => {
                  if (isEnterAction(e)) { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
                  else if (e.key === 'Escape') {
                    // 입력 취소만 — 업무 상세(공용 Esc 스택·창 Esc)까지 닫히지 않게 문서로 올라가지 않는다
                    e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopPropagation();
                    cancelRef.current = true; setErr(null); setEditing(false);
                  }
                }}
                data-testid={`task-output-kind-link-input-${item.id}`} />
            ) : href ? (
              <LinkLine>
                <UrlLink href={href} target="_blank" rel="noopener noreferrer" title={href}
                  aria-label={t('outputs.link.open', { name }) as string}>
                  <LinkIcon size={12} aria-hidden="true" /><span>{linkLabel(href)}</span>
                </UrlLink>
                <IconBtn type="button" onClick={startEdit} aria-label={t('outputs.link.edit', '링크 고치기') as string} title={t('outputs.link.edit', '링크 고치기') as string}>
                  <EditIcon size={13} />
                </IconBtn>
                <IconBtn type="button" onClick={remove} aria-label={t('outputs.link.remove', '링크 지우기') as string} title={t('outputs.link.remove', '링크 지우기') as string}
                  data-testid={`task-output-kind-link-remove-${item.id}`}>
                  <CloseIcon size={13} />
                </IconBtn>
              </LinkLine>
            ) : (
              <AddBtn type="button" onClick={startEdit} data-testid={`task-output-kind-link-add-${item.id}`}>
                + {t('outputs.link.add', '링크 추가')}
              </AddBtn>
            )}
          </Inner>
        </AutoSaveField>
        {err && <ErrText role="alert">{err}</ErrText>}
      </Body>
    </Row>
  );
};

const Rows = styled.div`display:flex;flex-direction:column;gap:4px;min-width:0;`;
const Row = styled.div`
  display:grid;grid-template-columns:minmax(72px,140px) minmax(0,1fr);align-items:center;gap:8px;min-width:0;min-height:32px;
  @media (max-width:640px){grid-template-columns:minmax(0,1fr);gap:2px;}
`;
const Name = styled.span`font-size:0.75rem;font-weight:500;color:#334155;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`;
const Body = styled.div`min-width:0;display:flex;flex-direction:column;gap:2px;`;
const Inner = styled.div`min-width:0;padding-right:28px;`;
const LinkLine = styled.div`display:flex;align-items:center;gap:2px;min-width:0;`;
const UrlLink = styled.a`
  display:inline-flex;align-items:center;gap:4px;min-width:0;max-width:100%;padding:2px 4px;border-radius:4px;
  font-size:0.75rem;color:#0F766E;text-decoration:none;
  & > span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
  & > svg{flex-shrink:0;}
  &:hover{text-decoration:underline;}
  &:focus-visible{outline:2px solid #14B8A6;outline-offset:1px;}
`;
const IconBtn = styled.button`
  flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;
  border:none;background:none;border-radius:4px;color:#94A3B8;cursor:pointer;
  &:hover{background:#F1F5F9;color:#475569;}
  &:focus-visible{outline:2px solid #14B8A6;}
`;
const AddBtn = styled.button`
  border:none;background:none;padding:2px 4px;font-size:0.75rem;font-weight:500;color:#64748B;cursor:pointer;text-align:left;
  &:hover{color:#0D9488;text-decoration:underline;}
  &:focus-visible{outline:2px solid #14B8A6;border-radius:4px;}
`;
const UrlInput = styled.input`
  width:100%;box-sizing:border-box;height:32px;padding:0 8px;border:1px solid #CBD5E1;border-radius:6px;
  font-size:1rem;color:#0F172A;background:#FFF;
  @media (min-width:641px){font-size:0.75rem;}
  &:focus{outline:none;border-color:#14B8A6;box-shadow:0 0 0 2px rgba(20,184,166,0.15);}
  &[aria-invalid='true']{border-color:#DC2626;}
`;
const ErrText = styled.div`font-size:0.6875rem;color:#DC2626;`;
