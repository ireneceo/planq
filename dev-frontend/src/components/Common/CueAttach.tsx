// Cue 질문에 파일 붙이기 (2026-12-07, Irene «Cue 문의할 때도 파일 업로드 되게 해줘. 파일보고 대답도»)
//   설계 docs/CUE_FILE_ATTACH_DESIGN.md · Fable DESIGN-FIX.
//
//   ★ 새로 그린 이유: Q talk 컴포저 첨부는 대화 첨부 라우트·메시지 전송 흐름에 묶여 있고(올리면 곧 메시지),
//     AttachmentField 는 폼용 드롭 상자(회색 라운드 박스)라 한 줄 입력칸 옆에 놓을 수 없다.
//     올리기는 공용 `services/files.uploadMyFile`(쿼터·용량 사전 검사·«내 파일»(나만 보기) 그대로) 을 쓴다 — 새 업로드 길 없음.
//   ★ × 는 이번 질문에서 빼기만 한다 — 파일은 Q file «내 파일» 에 남는다(지우지 않는다. 칩 설명에 적는다).
//   ★ 고객·게스트·Q helper 모드에는 버튼이 없다(서버도 고객 첨부를 통째로 무시한다 — services/cueFiles).
import { useCallback, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { uploadMyFile } from '../../services/files';
import { usePhotoSource } from '../../hooks/usePhotoSource';
import type { CueFileRef } from '../../hooks/useCueChat';

export const CUE_MAX_FILES = 5;

interface Item { key: string; name: string; id: number | null; status: 'uploading' | 'ready' | 'error'; error?: string }

export function useCueAttachments(businessId: number | null) {
  const { t } = useTranslation('common');
  const [items, setItems] = useState<Item[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const seq = useRef(0);
  const countRef = useRef(0);
  countRef.current = items.length;

  const add = useCallback((files: File[]) => {
    if (!businessId || !files.length) return;
    const room = CUE_MAX_FILES - countRef.current;
    if (room <= 0) { setNotice(t('qhelper.attachMax', { defaultValue: '파일은 한 번에 {{n}}개까지 붙일 수 있어요', n: CUE_MAX_FILES }) as string); return; }
    setNotice(files.length > room ? (t('qhelper.attachMax', { defaultValue: '파일은 한 번에 {{n}}개까지 붙일 수 있어요', n: CUE_MAX_FILES }) as string) : null);
    for (const f of files.slice(0, room)) {
      const key = `a${++seq.current}`;
      setItems((prev) => [...prev, { key, name: f.name, id: null, status: 'uploading' }]);
      uploadMyFile(businessId, f).then((r) => {
        const id = r.success && r.file ? Number(String(r.file.id).replace(/^direct-/, '')) : NaN;
        setItems((prev) => prev.map((x) => (x.key !== key ? x : (Number.isInteger(id) && id > 0
          ? { ...x, id, status: 'ready' as const }
          : { ...x, status: 'error' as const, error: r.message === 'file_size_exceeded' || r.message === 'storage_quota_exceeded'
            ? (t(`qhelper.attachErr.${r.message}`, { defaultValue: '용량 한도를 넘어 올리지 못했어요' }) as string)
            : (t('qhelper.attachErr.failed', '올리지 못했어요') as string) }))));
      }).catch(() => setItems((prev) => prev.map((x) => (x.key === key ? { ...x, status: 'error' as const, error: t('qhelper.attachErr.failed', '올리지 못했어요') as string } : x))));
    }
  }, [businessId, t]);

  const remove = useCallback((key: string) => { setItems((prev) => prev.filter((x) => x.key !== key)); setNotice(null); }, []);
  const clear = useCallback(() => { setItems([]); setNotice(null); }, []);
  const ready: CueFileRef[] = items.filter((x) => x.status === 'ready' && x.id).map((x) => ({ id: x.id as number, name: x.name }));
  const uploading = items.some((x) => x.status === 'uploading');
  return { items, ready, uploading, notice, add, remove, clear };
}

export function CueAttachButton({ onPick, disabled }: { onPick: (files: File[]) => void; disabled?: boolean }) {
  const { t } = useTranslation('common');
  const ref = useRef<HTMLInputElement>(null);
  const label = t('qhelper.attach', '파일 붙이기') as string;
  const source = usePhotoSource({ title: label, openFiles: () => ref.current?.click(), onFiles: onPick });
  return (
    <>
      <ClipBtn type="button" data-testid="cue-attach" onClick={source.open} disabled={disabled} title={label} aria-label={label}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
        </svg>
      </ClipBtn>
      <input ref={ref} type="file" multiple hidden data-testid="cue-attach-input"
        onChange={(e) => { const fs = Array.from(e.target.files || []); e.target.value = ''; onPick(fs); }} />
      {source.node}
    </>
  );
}

export function CueAttachChips({ items, notice, onRemove }: { items: Item[]; notice: string | null; onRemove: (key: string) => void }) {
  const { t } = useTranslation('common');
  if (!items.length && !notice) return null;
  return (
    <Tray data-testid="cue-attach-tray">
      {items.map((x) => (
        <Chip key={x.key} $err={x.status === 'error'} title={x.status === 'error' ? x.error : (t('qhelper.attachSaved', '내 파일(나만 보기)에 저장돼요') as string)}>
          {x.status === 'uploading' && <Spin aria-hidden="true" />}
          <ChipName>{x.name}</ChipName>
          {x.status === 'error' && <ChipErr>{x.error}</ChipErr>}
          <ChipX type="button" onClick={() => onRemove(x.key)} aria-label={t('qhelper.attachRemove', '이번 질문에서 빼기') as string}>×</ChipX>
        </Chip>
      ))}
      {notice && <Notice role="status">{notice}</Notice>}
    </Tray>
  );
}

/** 질문 말풍선 아래 — 붙였던 파일(누르면 Q file 에서 연다). */
export function CueTurnFiles({ files }: { files?: CueFileRef[] }) {
  if (!files || !files.length) return null;
  return (
    <TurnFiles data-testid="cue-turn-files">
      {files.map((f) => <TurnFile key={f.id} href={`/files?file=${f.id}`} target="_blank" rel="noopener noreferrer">{f.name}</TurnFile>)}
    </TurnFiles>
  );
}

const ClipBtn = styled.button`
  flex-shrink: 0;
  width: 36px; height: 36px;
  display: flex; align-items: center; justify-content: center;
  background: transparent; color: #64748B;
  border: none; border-radius: 8px; cursor: pointer;
  touch-action: manipulation;
  @media (max-width: 1024px) { width: 44px; height: 44px; }
  &:hover:not(:disabled) { background: #F1F5F9; color: #0F766E; }
  &:disabled { color: #CBD5E1; cursor: not-allowed; }
`;
const Tray = styled.div`
  display: flex; flex-wrap: wrap; gap: 6px;
  margin-bottom: 6px; min-width: 0;
`;
const Chip = styled.span<{ $err?: boolean }>`
  display: inline-flex; align-items: center; gap: 6px;
  max-width: 100%;
  padding: 4px 4px 4px 10px;
  background: ${(p) => (p.$err ? '#FFF1F2' : '#F0FDFA')};
  border: 1px solid ${(p) => (p.$err ? '#FECDD3' : '#99F6E4')};
  border-radius: 999px;
  font-size: 0.75rem; color: ${(p) => (p.$err ? '#9F1239' : '#0F766E')};
`;
const ChipName = styled.span`
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 180px;
`;
const ChipErr = styled.span` white-space: nowrap; `;
// 누르는 자리는 버튼 토큰 32(폰 40) · 칩 높이는 음수 여백으로 그대로 둔다
const ChipX = styled.button`
  all: unset; cursor: pointer; box-sizing: border-box;
  width: 32px; height: 32px; margin: -6px -2px -6px -4px; border-radius: 999px;
  display: inline-flex; align-items: center; justify-content: center;
  color: inherit; font-size: 0.875rem;
  &:hover { background: rgba(15,23,42,0.08); }
  @media (max-width: 1024px) { width: 40px; height: 40px; margin: -10px -6px -10px -8px; }
`;
const Spin = styled.span`
  width: 10px; aspect-ratio: 1; flex-shrink: 0; border-radius: 999px;
  border: 2px solid #99F6E4; border-top-color: #0D9488;
  animation: cueAttachSpin 0.8s linear infinite;
  @keyframes cueAttachSpin { to { transform: rotate(360deg); } }
`;
const Notice = styled.span` font-size: 0.75rem; color: #9F1239; align-self: center; `;
const TurnFiles = styled.div`
  display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end;
  margin-top: 4px;
`;
const TurnFile = styled.a`
  max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  padding: 2px 8px; border-radius: 999px;
  background: #F0FDFA; border: 1px solid #99F6E4; color: #0F766E;
  font-size: 0.6875rem; text-decoration: none;
  &:hover { text-decoration: underline; }
`;
