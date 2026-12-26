// 공통 첨부 입력 — KnowledgePage 새 지식 등록 폼과 동일한 visual.
// "새 파일 업로드 (드롭존)" + "기존 파일 연결 (PlanQSelect isMulti, 검색)" 두 영역을 한 폼 안에 같이 표시.
//
// 사용처: KnowledgePage / PostAiModal 자료정리 / TaskAttachments / Q Note 자료 등.
// 호출부가 uploads (File[]) 와 existingFileIds (number[]) 상태를 관리.
//
// Props:
//   uploads / onUploadsChange — 로컬 업로드 staged
//   existingFileIds / onExistingFileIdsChange — 워크스페이스 파일 ID 들
//   businessId — fetchWorkspaceFiles 대상
//   accept (옵션) — input accept
//   uploadHint (옵션) — 드롭존 메인 텍스트 i18n 결과
//   uploadAcceptHint (옵션) — 드롭존 보조 텍스트
//   searchPlaceholder (옵션) — PlanQSelect placeholder
//   disabled
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { postSubline } from '../../utils/postSubline';
import PlanQSelect, { type PlanQSelectOption } from './PlanQSelect';
import { fetchWorkspaceFiles, fetchWorkspaceFolders, formatBytes, type ProjectFile, type FileFolder } from '../../services/files';
import { buildFolderAttachOptions, FOLDER_ATTACH_MAX } from './attachFolders';
import { fetchPosts, type PostRow } from '../../services/posts';
import DriveImportSection from './DriveImportSection';
import type { AttachedFileMeta } from './DriveImportSection';
import GDriveIcon from './GDriveIcon';
import { canTakePhoto, isTouchAttach, useDevicePick } from '../../hooks/useDevicePick';

interface Props {
  businessId: number;
  uploads: File[];
  onUploadsChange: (next: File[]) => void;
  existingFileIds: number[];
  /** meta = 그중 이 칸이 이름을 아는 파일 — 받는 쪽이 목록을 다시 읽지 않고 이름을 보인다. */
  onExistingFileIdsChange: (ids: number[], meta: Record<number, AttachedFileMeta>) => void | Promise<void>;
  // 옵션: 기존 문서(post) 도 같이 첨부 가능하게 — Q Talk 채팅 등에서 사용
  includePosts?: boolean;
  existingPostIds?: number[];
  onExistingPostIdsChange?: (ids: number[]) => void;
  accept?: string;
  uploadHint?: string;
  uploadAcceptHint?: string;
  searchPlaceholder?: string;
  /** @deprecated 통합 검색 — searchPlaceholder 만 사용 */
  searchPostsPlaceholder?: string;
  disabled?: boolean;
  // 호출부에서 파일 메타가 필요하면 받음 (선택). 안 주면 내부에서 fetch 한 결과로 표시.
  workspaceFiles?: ProjectFile[];
  /** 워크스페이스 파일/문서 연결 검색을 숨긴다 — 업로드 드롭존만 필요한 화면용.
   *  (예: 피드백 이미지 첨부. 워크스페이스 파일을 붙일 이유가 없고, 목록 fetch 도 낭비다.)
   *  true 면 검색 UI 를 렌더하지 않고 파일·문서 목록 fetch 도 하지 않는다. */
  hideExistingSearch?: boolean;
  /** 프로젝트 첨부면 그 프로젝트로 들인다 — Drive 에서 가져온 파일의 노출 범위(L2)를 정한다. */
  projectId?: number | null;
  /** 어느 Drive 인가. 기본은 워크스페이스가 연결한 **팀 드라이브**.
   *  개인 자리(개인 보관함)에서만 'personal'. 공용 첨부에 개인 Drive 를 붙이면
   *  멤버 사적 파일이 워크스페이스로 샌다 (memory `project_gdrive_policy` 옵션 B). */
  driveScope?: 'workspace' | 'personal';
  /** 접기 — 쓰는 자리가 좁은 곳(메일 답장)에서 드롭존·검색·Drive 를 «📎 파일 첨부 (N)» 한 줄로 접는다.
   *  기본은 접힘. 접혀 있어도 그 줄에 파일을 떨어뜨리면 붙는다(펼치지 않아도 된다). */
  collapsible?: boolean;
  /** 폰의 [사진 찍기] 를 숨긴다 — 폰 카메라 사진이 늘 넘는 작은 용량 한도(문의·피드백 1MB)인 칸 */
  noCamera?: boolean;
}

const AttachmentField: React.FC<Props> = ({
  businessId, uploads, onUploadsChange,
  existingFileIds, onExistingFileIdsChange,
  includePosts = false, existingPostIds = [], onExistingPostIdsChange,
  accept, uploadHint, uploadAcceptHint, searchPlaceholder, disabled,
  workspaceFiles: providedFiles,
  hideExistingSearch = false,
  projectId = null,
  driveScope = 'workspace',
  collapsible = false,
  noCamera = false,
}) => {
  // searchPostsPlaceholder is deprecated — 통합 검색에서는 searchPlaceholder 만 사용
  const { t, i18n } = useTranslation('common');
  const { formatDate, formatDateTime } = useTimeFormat();
  const [internalFiles, setInternalFiles] = useState<ProjectFile[]>([]);
  const [posts, setPosts] = useState<PostRow[]>([]);
  // 폴더째 첨부(#469) — 폴더를 고르면 그 순간의 파일 id 로 풀어 넣는다(attachFolders)
  const [folders, setFolders] = useState<FileFolder[]>([]);
  const [folderCapNote, setFolderCapNote] = useState<{ total: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  // 접기 — 2026-10-11 Irene: *"메일 답변쓰기 할 때 … 파일첨부영역이 너무 넓어서 작성이 불편하네.
  // 파일첨부 열고 닫기 되게 하고 접어두자."* 드롭존(약 110px)+검색+Drive 가 본문 쓰는 자리를 먹었다.
  const [open, setOpen] = useState(!collapsible);
  const attachedCount = uploads.length + existingFileIds.length + (includePosts ? existingPostIds.length : 0);
  // 접힌 줄 바로 밑에 붙은 파일 칩을 그린다 — 2026-12-15 Irene «메일에서 파일첨부하면 아래로 가버려서 헷갈려».
  //   옛 방식(2026-10-15)은 바깥에서 파일이 붙으면 칸을 펴서 드롭존 **밑**에 칩이 생겼다 = 화면 아래로 밀려 보였다.
  //   이제는 접힌 채로 머리줄 아래에 무엇이 붙었는지 보이므로 자동으로 펴지 않는다(칸이 갑자기 커지지 않는다).
  const inputRef = useRef<HTMLInputElement>(null);

  const wsFiles = providedFiles ?? internalFiles;
  // Drive 에서 방금 들인 파일은 위 목록(열 때 한 번 읽음)에 없다 — 이름을 여기 들고 있는다.
  //   안 그러면 칩이 «#24349» 로 보인다(2026-12-26 Irene «무슨 번호냐»).
  const [imported, setImported] = useState<Record<number, AttachedFileMeta>>({});
  const [filesLoaded, setFilesLoaded] = useState(!!providedFiles || hideExistingSearch);
  const metaOf = (id: number): AttachedFileMeta | undefined => {
    const f = wsFiles.find(x => Number(String(x.id).replace('direct-', '')) === id);
    return f ? { name: f.file_name, size: f.file_size } : imported[id];
  };
  const metaFor = (ids: number[]) => Object.fromEntries(
    ids.map(id => [id, metaOf(id)] as const).filter((e): e is [number, AttachedFileMeta] => !!e[1]));
  // Drive 고르기는 몇 분 뒤에 끝난다 — 누를 때가 아니라 **들어올 때**의 목록에 더한다.
  //   안 그러면 여러 개를 골라도 마지막 하나만 남고, 그 사이 붙인 다른 파일도 사라진다.
  const live = useRef({ ids: existingFileIds, change: onExistingFileIdsChange });
  live.current = { ids: existingFileIds, change: onExistingFileIdsChange };

  useEffect(() => {
    if (providedFiles) return; // 외부 제공이면 fetch 생략
    if (hideExistingSearch) return; // 연결 검색을 안 쓰는 화면이면 목록도 필요 없다
    let cancelled = false;
    fetchWorkspaceFiles(businessId)
      .then(fs => { if (!cancelled) setInternalFiles(fs.filter(f => f.source === 'direct')); })
      .catch(() => { /* skip */ })
      .finally(() => { if (!cancelled) setFilesLoaded(true); });
    return () => { cancelled = true; };
  }, [businessId, providedFiles, hideExistingSearch]);

  useEffect(() => {
    if (hideExistingSearch) return;
    let cancelled = false;
    fetchWorkspaceFolders(businessId).then(fd => { if (!cancelled) setFolders(fd); }).catch(() => { /* skip */ });
    return () => { cancelled = true; };
  }, [businessId, hideExistingSearch]);
  const folderOptions = useMemo(() => buildFolderAttachOptions(folders, wsFiles), [folders, wsFiles]);

  useEffect(() => {
    if (!includePosts || hideExistingSearch) return;
    let cancelled = false;
    fetchPosts(businessId, {})
      .then(ps => { if (!cancelled) setPosts(ps); })
      .catch(() => { /* skip */ });
    return () => { cancelled = true; };
  }, [businessId, includePosts, hideExistingSearch]);

  const fileOptions: PlanQSelectOption[] = useMemo(() =>
    wsFiles.map(f => ({
      value: String(f.id).replace('direct-', ''),
      label: `${f.file_name} (${formatBytes(f.file_size)})`,
      // 둘째 줄 — 올린 사람 · 올린 때(시각까지) · 프로젝트. 이름이 비슷하거나 판이 다른 파일을 가르려면
      //   언제 올렸는지가 보여야 한다(Irene 2026-12-05 «업로드된 날짜들이라도 나와야»). 문서의 postSubline 과 같은 순서.
      subline: [f.uploader_name, f.uploaded_at ? formatDateTime(f.uploaded_at) : '', f.project_context?.name || '']
        .filter(Boolean).join(' · ') || undefined,
    })),
    [wsFiles, formatDateTime]
  );

  // 이름을 모르면 번호가 아니라 «파일» — 번호는 사람에게 아무 뜻이 없다.
  const noName = (type: string) => (filesLoaded ? type : t('attach.nameLoading', '불러오는 중…') as string);
  const valueOptions = existingFileIds.map(id => {
    const f = metaOf(id);
    return {
      value: String(id),
      label: f ? `${f.name} (${formatBytes(f.size)})` : noName(t('attach.typeFile', '파일') as string),
      fromDrive: !!imported[id],
    };
  });

  const addUploads = useCallback((fs: FileList | File[]) => {
    const arr = Array.from(fs);
    if (arr.length === 0) return;
    onUploadsChange([...uploads, ...arr]);
  }, [uploads, onUploadsChange]);

  // 폰·태블릿 — 끌어놓을 일이 없으니 점선 칸 대신 누르는 버튼 둘(2026-12-23). 이미지를 받지 않는 칸(CSV·PDF)엔 카메라가 없다.
  const devicePick = useDevicePick({ onFiles: addUploads, accept });
  const touch = isTouchAttach();
  const camera = touch && !noCamera && canTakePhoto() && (!accept || /image\/|\.(jpe?g|png)\b/i.test(accept));

  const onDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault(); setDragOver(false);
    if (disabled) return;
    if (e.dataTransfer.files) addUploads(e.dataTransfer.files);
  };
  const onDragOver = (e: DragEvent<HTMLElement>) => {
    e.preventDefault(); if (!disabled) setDragOver(true);
  };
  const onDragLeave = () => setDragOver(false);
  const onFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) addUploads(e.target.files);
    e.target.value = '';
  };
  const removeUpload = (idx: number) =>
    onUploadsChange(uploads.filter((_, i) => i !== idx));
  const removeExisting = (id: number) => {
    const next = existingFileIds.filter((x) => x !== id);
    void onExistingFileIdsChange(next, metaFor(next));
  };

  // 접는 모드의 칩 줄 — 머리줄 바로 아래(드롭존 위). 접혀 있을 때는 기존 파일(검색으로 붙인 것)도 칩으로 보인다 —
  //   펼치면 그것들은 검색칸의 선택값으로 보이므로 두 번 그리지 않는다.
  const collapsedChips = (withExisting: boolean) => {
    const showExisting = withExisting && existingFileIds.length > 0;
    if (uploads.length === 0 && !showExisting) return null;
    return (
      <ChipList data-testid="attach-chips" $top>
        {uploads.map((f, i) => (
          <UploadChipItem key={`u${i}`} file={f} onRemove={() => removeUpload(i)} disabled={disabled} />
        ))}
        {showExisting && valueOptions.map((o) => (
          <Chip key={`f${o.value}`}>
            {o.fromDrive ? <GDriveIcon size={14} /> : (
              <ChipFileIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
              </ChipFileIcon>
            )}
            <ChipText title={o.label}>{o.label}</ChipText>
            <ChipX type="button" onClick={() => removeExisting(Number(o.value))} disabled={disabled}
              aria-label={t('attach.remove', { name: o.label, defaultValue: '{{name}} 빼기' }) as string}>×</ChipX>
          </Chip>
        ))}
      </ChipList>
    );
  };

  if (collapsible && !open) {
    return (
      <Wrap>
        <CollapseHead
          type="button"
          data-testid="attach-toggle"
          aria-expanded={false}
          $dragOver={dragOver}
          onClick={() => setOpen(true)}
          onDrop={onDrop}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
        >
          <CollapseClip viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
          </CollapseClip>
          <span>{t('attach.toggle', '파일 첨부') as string}</span>
          {attachedCount > 0 && <CollapseCount>{attachedCount}</CollapseCount>}
          <CollapseChevron $open={false} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </CollapseChevron>
        </CollapseHead>
        {collapsedChips(true)}
      </Wrap>
    );
  }

  return (
    <Wrap>
      {collapsible && (
        <CollapseHead type="button" data-testid="attach-toggle" aria-expanded onClick={() => setOpen(false)} $open>
          <CollapseClip viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
          </CollapseClip>
          <span>{t('attach.toggle', '파일 첨부') as string}</span>
          {attachedCount > 0 && <CollapseCount>{attachedCount}</CollapseCount>}
          <CollapseChevron $open viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </CollapseChevron>
        </CollapseHead>
      )}
      {collapsible && collapsedChips(false)}
      {collapsible && uploads.length > 0 && <FieldGap $small />}
      {touch ? (
        <>
          <TouchRow $dragOver={dragOver} onDrop={onDrop} onDragOver={onDragOver} onDragLeave={onDragLeave}>
            {camera && (
              <TouchBtn type="button" data-testid="attach-camera" disabled={disabled} onClick={devicePick.openCamera}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" />
                </svg>
                <span>{t('attach.takePhoto', '사진 찍기') as string}</span>
              </TouchBtn>
            )}
            <TouchBtn type="button" data-testid="attach-pick" disabled={disabled} onClick={devicePick.openFiles}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              <span>{(camera ? t('attach.choosePhotosFiles', '사진·파일 고르기') : t('attach.chooseFiles', '파일 고르기')) as string}</span>
            </TouchBtn>
          </TouchRow>
          {(uploadAcceptHint || uploadHint) && <TouchHint>{uploadAcceptHint || uploadHint}</TouchHint>}
          {devicePick.inputs}
        </>
      ) : (
      <UploadDrop
        $dragOver={dragOver}
        onClick={() => !disabled && inputRef.current?.click()}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
      >
        <UploadIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="17 8 12 3 7 8"/>
          <line x1="12" y1="3" x2="12" y2="15"/>
        </UploadIcon>
        <UploadText>{uploadHint || (t('attach.uploadHint', '파일을 드래그하거나 클릭') as string)}</UploadText>
        <UploadSub>{uploadAcceptHint || (t('attach.uploadAccept', '여러 파일 한번에 가능') as string)}</UploadSub>
        <input
          ref={inputRef}
          type="file"
          hidden
          multiple
          accept={accept}
          onChange={onFileInputChange}
          disabled={disabled}
        />
      </UploadDrop>
      )}

      {!collapsible && uploads.length > 0 && (
        <ChipList>
          {uploads.map((f, i) => (
            <UploadChipItem key={i} file={f} onRemove={() => removeUpload(i)} disabled={disabled} />
          ))}
        </ChipList>
      )}

      {!hideExistingSearch && <>
      <FieldGap />

      {/* 통합 검색 — 파일 + (옵션) 문서 한 셀렉트 안에서 같이 검색·선택. 옵션에 [파일]/[문서] 타입 chip 표시. */}
      <PlanQSelect
        /* 검사 하니스 앵커 (CLAUDE.md §17) — 드로어 안에 react-select 가 9개나 있어
           위치·순서로 집으면 반드시 엉뚱한 것을 누른다(실측). inputId 는 실제 input 에 찍힌다. */
        inputId="attach-search"
        size="sm" isSearchable isMulti
        placeholder={searchPlaceholder || (
          includePosts
            ? (t('attach.searchUnifiedPlaceholder', '기존 파일·문서 검색해서 추가...') as string)
            : (t('attach.searchPlaceholder', '기존 파일 검색해서 추가...') as string)
        )}
        value={[
          ...valueOptions.map(o => ({
            value: `f:${o.value}`, label: o.label,
            chipIcon: o.fromDrive ? <GDriveIcon size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} /> : undefined,
          })),
          ...(includePosts ? existingPostIds.map(id => {
            const p = posts.find(x => x.id === id);
            return { value: `p:${id}`, label: p?.title || (t('attach.typePost', '문서') as string) };
          }) : []),
        ]}
        onChange={(opts) => {
          const fileIds: number[] = [];
          const postIds: number[] = [];
          setFolderCapNote(null);
          if (Array.isArray(opts)) {
            for (const o of opts) {
              const v = String((o as PlanQSelectOption).value);
              if (v.startsWith('d:')) {
                // 폴더 → 그 순간의 파일들(앞 100개). 폴더 자체는 값에 남지 않는다 — 칩은 파일마다 생겨 하나씩 뺄 수 있다.
                const fo = folderOptions.find(x => x.id === Number(v.slice(2)));
                if (fo) {
                  for (const id of fo.fileIds.slice(0, FOLDER_ATTACH_MAX)) if (!fileIds.includes(id)) fileIds.push(id);
                  if (fo.fileIds.length > FOLDER_ATTACH_MAX) setFolderCapNote({ total: fo.fileIds.length });
                }
              } else if (v.startsWith('f:')) {
                const n = Number(v.slice(2));
                if (n && !fileIds.includes(n)) fileIds.push(n);   // 폴더로 이미 들어온 파일과 겹치면 한 번만
              } else if (v.startsWith('p:')) {
                const n = Number(v.slice(2));
                if (n) postIds.push(n);
              }
            }
          }
          void onExistingFileIdsChange(fileIds, metaFor(fileIds));
          if (includePosts && onExistingPostIdsChange) onExistingPostIdsChange(postIds);
        }}
        options={[
          // 폴더 먼저 — 빈 폴더는 흐리게(고를 수 없음)
          ...folderOptions.map(fo => ({
            value: `d:${fo.id}`,
            label: `[${t('attach.typeFolder', '폴더')}] ${fo.path} (${fo.fileIds.length
              ? t('attach.folderCount', { count: fo.fileIds.length, defaultValue: '{{count}}개' })
              : t('attach.folderEmpty', '비어 있음')})`,
            isDisabled: fo.fileIds.length === 0,
          })),
          ...fileOptions.map(o => ({ value: `f:${o.value}`, label: `[${t('attach.typeFile', '파일')}] ${o.label}`, subline: o.subline })),
          ...(includePosts ? posts.map(p => ({
            value: `p:${p.id}`,
            label: `[${t('attach.typePost', '문서')}] ${p.title}`,
            subline: postSubline(p, formatDate, i18n.language) || undefined,
          })) : []),
        ]}
        isDisabled={disabled}
        filterOption={(option, raw) => {
          const q = (raw || '').trim().toLowerCase();
          if (!q) return true;   // 빈 검색이면 전체 옵션 표시 (사용자가 무엇이 있는지 볼 수 있도록)
          return String(option.label).toLowerCase().includes(q);
        }}
        noOptionsMessage={() => (t('attach.noResults', '결과 없음') as string)}
      />

      {folderCapNote && (
        <FolderCapNote data-testid="attach-folder-cap">
          {t('attach.folderCapped', { total: folderCapNote.total, count: FOLDER_ATTACH_MAX, defaultValue: '폴더에 {{total}}개가 있어 앞의 {{count}}개만 넣었어요.' }) as string}
        </FolderCapNote>
      )}

      {/* ★ 2026-09-10 — Drive 를 **다시 넣었다.** 2026-09-07 에 뺀 이유가 해소됐다.
          그때 Irene: "팀 드라이브에서 가져오기는 무슨 말이야? … 누르면 또 Q file에 있는 것들이 나와?"
          맞는 말이었다 — `drive.file` 은 우리가 만든 파일만 보여주니 목록이 곧 Q File 목록이었다.
          Google Picker 가 그 한계를 푼다: 사용자가 Picker 에서 고르는 행위 자체가 접근을 열어,
          **Drive 에 직접 올린 파일**을 전체 권한 없이 가져온다.
          들여온 결과는 `existingFileIds` 에 그대로 들어가므로 호출부는 아무것도 안 바꿔도 된다 —
          미리보기·공유·보존이 자체 업로드와 완전히 같아진다(CLAUDE.md "첨부는 통합 컴포넌트 한 곳"). */}
      <DriveImportSection
        businessId={businessId}
        scope={driveScope}
        projectId={projectId}
        disabled={disabled}
        onImported={(fileId, meta) => {
          setImported(prev => ({ ...prev, [fileId]: meta }));
          const { ids, change } = live.current;
          // 중복 방지 — 같은 파일을 두 번 고르면 칩이 두 개가 된다.
          if (ids.includes(fileId)) return undefined;
          return change([...ids, fileId], { ...metaFor(ids), [fileId]: meta });
        }}
      />
      </>}
    </Wrap>
  );
};

// N+63 — 이미지 미리보기. 사용자 호소 "요청 추가 시 이미지 첨부 시 미리보기가 표시되지 않고 파일 아이콘으로만 노출".
// 이미지 mime 만 createObjectURL → thumbnail, 비이미지는 기존 아이콘.
// blob URL leak 방지 — unmount 시 revoke.
const UploadChipItem: React.FC<{ file: File; onRemove: () => void; disabled?: boolean }> = ({ file, onRemove, disabled }) => {
  const previewUrl = useMemo(() => {
    if (file.type && file.type.startsWith('image/')) {
      try { return URL.createObjectURL(file); } catch { return null; }
    }
    return null;
  }, [file]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
  return (
    <Chip>
      {previewUrl ? (
        <ChipThumb src={previewUrl} alt={file.name} />
      ) : (
        <ChipFileIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
        </ChipFileIcon>
      )}
      <ChipText>{file.name}</ChipText>
      <ChipMeta>{formatBytes(file.size)}</ChipMeta>
      <ChipX type="button" onClick={onRemove} disabled={disabled}>×</ChipX>
    </Chip>
  );
};

const FolderCapNote = styled.div`margin-top: 6px; font-size: 0.75rem; color: #B45309;`;

export default AttachmentField;

// ─── styled (KnowledgePage 새 지식 등록 폼과 동일) ───
const Wrap = styled.div`display: flex; flex-direction: column; gap: 0;`;
const UploadDrop = styled.div<{ $dragOver?: boolean }>`
  border: 2px dashed ${p => p.$dragOver ? '#14B8A6' : '#CBD5E1'};
  background: ${p => p.$dragOver ? '#F0FDFA' : '#F8FAFC'};
  border-radius: 12px; padding: 28px 16px;
  display: flex; flex-direction: column; align-items: center; gap: 8px;
  cursor: pointer; transition: all 0.15s; text-align: center;
  &:hover { border-color: #14B8A6; background: #F0FDFA; }
  /* 폰은 끌어다 놓을 일이 없다 — 누르는 칸만 남기고 높이를 줄인다(옛 약 150px → 약 70px, 2026-10-20 문서 작성 폰 최적화) */
  @media (max-width: 640px) { padding: 12px; gap: 4px; border-width: 1.5px; }
`;
const TouchRow = styled.div<{ $dragOver?: boolean }>`
  display: flex; gap: 8px; border-radius: 8px;
  outline: ${p => (p.$dragOver ? '2px dashed #14B8A6' : 'none')}; outline-offset: 2px;
`;
const TouchBtn = styled.button`
  flex: 1 1 0; min-width: 0; min-height: 44px; padding: 6px 10px; box-sizing: border-box;
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  background: #FFFFFF; color: #334155; border: 1px solid #CBD5E1; border-radius: 8px;
  font-size: 0.8125rem; font-weight: 600; line-height: 1.25; cursor: pointer; touch-action: manipulation;
  svg { width: 18px; aspect-ratio: 1; flex-shrink: 0; color: #64748B; }
  &:active:not(:disabled) { background: #F0FDFA; border-color: #14B8A6; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
const TouchHint = styled.div`margin-top: 6px; font-size: 0.6875rem; color: #64748B;`;
const UploadIcon = styled.svg`width: 36px; height: 36px; color: #94A3B8;
  @media (max-width: 640px) { width: 22px; height: 22px; }
`;
const UploadText = styled.div`font-size: 0.8125rem; font-weight: 600; color: #334155;`;
const UploadSub = styled.div`font-size: 0.6875rem; color: #94A3B8;`;
const ChipList = styled.div<{ $top?: boolean }>`
  display: flex; flex-wrap: wrap; gap: 6px; margin-top: ${p => (p.$top ? '6px' : '8px')};
`;
const Chip = styled.span`
  display: inline-flex; align-items: center; gap: 6px;
  padding: 4px 8px 4px 10px;
  background: #F1F5F9; border: 1px solid #E2E8F0; border-radius: 6px;
  font-size: 0.75rem;
`;
// N+63 — 이미지 첨부 시 thumbnail (40x40, 모서리 둥글게)
const ChipThumb = styled.img`
  width: 40px; height: 40px; object-fit: cover;
  border-radius: 6px; margin: -2px 2px -2px -4px;
  background: #F1F5F9;
`;
const ChipFileIcon = styled.svg`
  width: 14px; height: 14px; color: #64748B; flex-shrink: 0;
`;
const ChipText = styled.span`color: #0F172A; max-width: 180px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
const ChipMeta = styled.span`color: #94A3B8; font-size: 0.625rem;`;
const ChipX = styled.button`
  all: unset; cursor: pointer;
  width: 18px; height: 18px; display: inline-flex; align-items: center; justify-content: center;
  color: #94A3B8; border-radius: 4px; font-size: 0.875rem;
  &:hover { background: #FEE2E2; color: #DC2626; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
const FieldGap = styled.div<{ $small?: boolean }>`height: ${p => (p.$small ? '8px' : '12px')};`;
// 접기 머리줄 — 메일 «전달할 원문» 접기 머리(FwdPreviewHead)와 같은 톤. 폰은 터치 40px.
const CollapseHead = styled.button<{ $dragOver?: boolean; $open?: boolean }>`
  all: unset; box-sizing: border-box; cursor: pointer;
  display: flex; align-items: center; gap: 6px; flex-shrink: 0;
  width: 100%; min-height: 36px; padding: 0 12px;
  border: 1px ${p => p.$dragOver ? 'dashed #14B8A6' : 'solid #E2E8F0'}; border-radius: 8px;
  background: ${p => p.$dragOver ? '#F0FDFA' : '#F8FAFC'};
  font-size: 0.75rem; font-weight: 600; color: #334155;
  margin-bottom: ${p => p.$open ? '8px' : '0'};
  &:hover { background: #F1F5F9; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 1px; }
  @media (max-width: 640px) { min-height: 40px; }
`;
const CollapseClip = styled.svg`width: 14px; aspect-ratio: 1; color: #64748B; flex-shrink: 0;`;
const CollapseCount = styled.span`
  min-width: 18px; padding: 2px 6px; line-height: 1.3; box-sizing: border-box;
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: 9px; background: #CCFBF1; color: #0F766E; font-size: 0.6875rem; font-weight: 700;
`;
const CollapseChevron = styled.svg<{ $open: boolean }>`
  width: 16px; aspect-ratio: 1; margin-left: auto; color: #94A3B8; flex-shrink: 0;
  transition: transform 0.15s; transform: rotate(${p => (p.$open ? 180 : 0)}deg);
`;
