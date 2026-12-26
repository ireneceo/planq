// #215 — 받은/보낸 메일의 첨부 칩 목록 (미리보기 · 내려받기).
//
// 설계: docs/QMAIL_ATTACHMENT_DESIGN_215.md §2-2, §4-1
//
// ★ 전달 방식은 **인증 blob → objectURL** 이다. 무인증 capability URL(task 첨부의
//   `/api/tasks/public/attach/:storedName` 선례)을 복제하지 않는다 — 대상이 세금계산서·부가세 납부서·
//   매입매출장이라 "추측 불가한 URL" 만으로는 부족하다(로그·브라우저 히스토리·프록시에 남고 만료가 없다).
//   기존 download 라우트가 이미 authenticateToken + attachWorkspaceScope + canAccessFileByLevel 을
//   통과시키므로, 신규 엔드포인트 0 으로 검증된 게이트를 그대로 탄다.
//
// 미리보기 대상 화이트리스트: image/*(라이트박스) + application/pdf(브라우저 내장 뷰어). 그 외는 내려받기.
//   SVG 는 <img> 컨텍스트로만 렌더된다 — iframe/object 는 스크립트 실행 표면이라 금지.
import { formatBytes } from '../../services/files';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import { downloadFromApi } from '../../utils/download';
import { progressPercent } from '../../services/downloadManager';
import { useImageLightbox } from '../../components/Common/ImageLightbox';
import { DownloadAllButton } from '../../components/Common/AttachmentList';
import { isNativeApp } from '../../services/native';
import { Attachments, Attachment, AttachmentGroup, AttachDownloadBtn, AttachDlPct, AttachErr, ClipIcon } from './MailPage.styles';

export interface MailAttachment {
  id: number;
  file_id: number | null;
  file_name: string;
  file_size: number;
  mime_type: string;
}

interface Props {
  businessId: number;
  attachments: MailAttachment[];
}

const PREVIEW_MAX_BYTES = 15 * 1024 * 1024;   // 이 이상은 미리보기 대신 내려받기

const isPreviewable = (a: MailAttachment): boolean => {
  const mime = String(a.mime_type || '').toLowerCase();
  return !!a.file_id
    && (mime.startsWith('image/') || mime === 'application/pdf')
    && (a.file_size || 0) <= PREVIEW_MAX_BYTES;
};

const MessageAttachments: React.FC<Props> = ({ businessId, attachments }) => {
  const { t } = useTranslation('qmail');
  const objUrlsRef = useRef<Map<string, string>>(new Map());
  const [attachErr, setAttachErr] = useState<Record<number, boolean>>({});
  const [dlId, setDlId] = useState<number | null>(null);
  // ★ 2026-09-20 (Irene: *"메일에 첨부된것도 굳이 따로 저장할 필요 없어. 다운로드나 이 워크스페이스에
  //   저장하기가 있으면 어때?"*) — 메일 첨부는 이제 Q file 목록에 **자동으로 들어가지 않는다**.
  //   필요한 것만 사람이 여기서 올린다. 서버가 같은 바이트를 가리키는 새 파일 행을 만든다(용량 안 늘어남).
  const [savingId, setSavingId] = useState<number | null>(null);
  const [savedIds, setSavedIds] = useState<Record<number, 'ok' | 'err'>>({});
  const [dlPct, setDlPct] = useState<number | null>(null);
  const { open: openLightbox, lightbox } = useImageLightbox();

  const flagAttachErr = useCallback((attId: number) => {
    setAttachErr(prev => ({ ...prev, [attId]: true }));
    window.setTimeout(() => setAttachErr(prev => { const n = { ...prev }; delete n[attId]; return n; }), 4000);
  }, []);

  // file_id → objectURL (탭 수명 내 캐시). 실패 시 null.
  //   width 를 주면 리사이즈본(서버 imageResize, 못 줄이는 형식은 원본) — 이미지 미리보기는 원본 수 MB 대신 이것을 받는다
  //   (2026-10-22 "미리보기 … 다시 열어도 다시 늦게 뜨네"). 내려받기는 그대로 원본.
  const fetchObjectUrl = useCallback(async (fileId: number, width?: number): Promise<string | null> => {
    const key = width ? `${fileId}:w${width}` : String(fileId);
    const cached = objUrlsRef.current.get(key);
    if (cached) return cached;
    const r = await apiFetch(`/api/files/${businessId}/${fileId}/download${width ? `?w=${width}` : ''}`);
    if (!r.ok) return null;              // apiFetch 는 throw 하지 않는다 — res.ok 를 반드시 본다
    const url = URL.createObjectURL(await r.blob());
    objUrlsRef.current.set(key, url);
    return url;
  }, [businessId]);

  // 언마운트(스레드·메시지 전환 포함) 시 objectURL 전량 해제 — 누수 차단
  useEffect(() => {
    const map = objUrlsRef.current;
    return () => { map.forEach(u => URL.revokeObjectURL(u)); map.clear(); };
  }, []);

  // 큰 첨부는 몇 초가 걸리는데 아무 표시가 없으면 "눌러도 안 된다" 로 읽힌다
  //   (Irene: "다운로드 %로 답답함 없게"). 파일 목록·문서와 같은 경로(downloadFromApi)를 쓴다.
  const saveToLibrary = useCallback(async (a: MailAttachment) => {
    if (!a.file_id) return;
    setSavingId(a.id);
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-attachments/${a.id}/save-to-library`, { method: 'POST' });
      // apiFetch 는 실패해도 throw 하지 않는다 — 상태를 직접 본다(안 보면 실패가 성공인 척 지나간다).
      setSavedIds(prev => ({ ...prev, [a.id]: r.ok ? 'ok' : 'err' }));
    } catch { setSavedIds(prev => ({ ...prev, [a.id]: 'err' })); }
    finally { setSavingId(null); }
  }, [businessId]);

  const download = useCallback(async (a: MailAttachment) => {
    if (!a.file_id) return;
    setDlId(a.id);
    setDlPct(null);
    try {
      await downloadFromApi(
        `/api/files/${businessId}/${a.file_id}/download`,
        a.file_name || 'attachment',
        // 트레이와 **같은 공식**(progressPercent) — 칩 옆 숫자와 우측 하단 트레이 숫자가 갈라지지 않게.
        { onProgress: (p) => setDlPct(progressPercent(p.received, p.total)) },
      );
    } catch {
      // 실패는 우측 하단 다운로드 트레이가 문구 + [다시 시도] 로 말한다 — 여기서 또 띄우면 두 군데가 된다.
    } finally {
      setDlId(null);
      setDlPct(null);
    }
  }, [businessId]);

  // 칩 본체 클릭 — 이미지는 라이트박스, PDF 는 새 탭, 그 외는 내려받기.
  const preview = useCallback(async (a: MailAttachment) => {
    if (!a.file_id) return;
    if (!isPreviewable(a)) { await download(a); return; }   // 큰 파일은 fetch 전에 차단
    const mime = String(a.mime_type || '').toLowerCase();
    try {
      if (mime.startsWith('image/')) {
        // 같은 메시지의 이미지 첨부를 모아 갤러리로 — 좌우 이동이 자연스럽다.
        const imgs = attachments.filter(x => isPreviewable(x) && String(x.mime_type || '').toLowerCase().startsWith('image/'));
        const urls = await Promise.all(imgs.map(x => fetchObjectUrl(x.file_id as number, 1600)));
        const ok = imgs.map((x, i) => ({ x, src: urls[i] })).filter(p => !!p.src);
        if (!ok.length) { flagAttachErr(a.id); return; }
        const idx = Math.max(0, ok.findIndex(p => p.x.id === a.id));
        openLightbox(ok.map(p => ({ src: p.src as string, alt: p.x.file_name })), idx);
        return;
      }
      // PDF — 브라우저 내장 뷰어(별도 origin sandbox). 팝업 차단 시 내려받기로 폴백.
      const url = await fetchObjectUrl(a.file_id);
      if (!url) { flagAttachErr(a.id); return; }
      // 네이티브 앱 WebView 에는 새 탭이 없다 — 바로 내려받는다.
      if (isNativeApp()) { await download(a); return; }
      // ★ `window.open(url, '_blank', 'noopener')` 은 **성공해도 null 을 반환한다**(스펙).
      //   그 반환값을 팝업 차단 신호로 쓰면 열릴 때마다 폴백이 같이 발화해 "새 탭 + 원치 않는 다운로드" 가 된다.
      //   blob URL 은 우리가 만든 same-origin 자산이라 opener 위험이 없으므로, feature 대신 핸들에서 끊는다.
      const w = window.open(url, '_blank');
      if (w) { try { w.opener = null; } catch { /* 크로스오리진 아님 — 무시 */ } }
      else await download(a);   // 여기 도달 = 진짜 팝업 차단
    } catch {
      flagAttachErr(a.id);
    }
  }, [attachments, download, fetchObjectUrl, flagAttachErr, openLightbox]);

  if (!attachments.length) return null;

  return (
    <>
      {/* 검사가 붙잡는 확정 손잡이 — 본문 바로 아래에 있는지 y 로 잰다(§17) */}
      <Attachments data-testid="mail-attachments">
        {attachments.map(a => {
          const canPreview = isPreviewable(a);
          return (
            <AttachmentGroup key={a.id}>
              <Attachment
                as="button"
                type="button"
                data-testid="mail-attach-chip"
                onClick={() => (canPreview ? preview(a) : download(a))}
                disabled={!a.file_id}
                title={!a.file_id ? undefined : (canPreview
                  ? (t('attachment.preview', { defaultValue: '미리보기' }) as string)
                  : (t('attachment.download', { defaultValue: '내려받기' }) as string))}
              >
                <ClipIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" /></ClipIcon>
                {a.file_name || (t('attachment.fallback', { defaultValue: '첨부파일' }) as string)}
                {a.file_size ? ` (${formatBytes(a.file_size)})` : ''}
              </Attachment>
              {canPreview && (
                <AttachDownloadBtn
                  type="button"
                  data-testid="mail-attach-download"
                  onClick={() => download(a)}
                  disabled={dlId !== null}
                  title={t('attachment.download', { defaultValue: '내려받기' }) as string}
                  aria-label={`${a.file_name} ${t('attachment.download', { defaultValue: '내려받기' })}`}
                >
                  {dlId === a.id ? (
                    <AttachDlPct>{dlPct === null ? '…' : `${dlPct}%`}</AttachDlPct>
                  ) : (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                  )}
                </AttachDownloadBtn>
              )}
              {a.file_id && (
                <AttachDownloadBtn
                  type="button"
                  data-testid="mail-attach-save"
                  onClick={() => saveToLibrary(a)}
                  disabled={savingId !== null || savedIds[a.id] === 'ok'}
                  title={savedIds[a.id] === 'ok'
                    ? (t('attachment.saved', { defaultValue: '이 워크스페이스에 저장됨' }) as string)
                    : (t('attachment.saveToLibrary', { defaultValue: '이 워크스페이스에 저장' }) as string)}
                  aria-label={`${a.file_name} ${t('attachment.saveToLibrary', { defaultValue: '이 워크스페이스에 저장' })}`}
                >
                  {savedIds[a.id] === 'ok' ? (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12" /></svg>
                  ) : (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" /><polyline points="17 21 17 13 7 13 7 21" /><polyline points="7 3 7 8 15 8" /></svg>
                  )}
                </AttachDownloadBtn>
              )}
              {savedIds[a.id] === 'err' && (
                <AttachErr role="status">{t('attachment.saveFailed', { defaultValue: '저장하지 못했어요' }) as string}</AttachErr>
              )}
              {attachErr[a.id] && (
                <AttachErr role="status">{t('attachment.downloadFailed', { defaultValue: '내려받지 못했어요' }) as string}</AttachErr>
              )}
            </AttachmentGroup>
          );
        })}
      </Attachments>
      {/* 전체 다운로드 — 업무·채팅 첨부와 **같은 버튼·같은 묶음 zip**(2026-10-02). 둘 이상일 때만 */}
      <DownloadAllButton businessId={businessId} testId="mail-attach-download-all"
        zipIds={attachments.filter((a) => !!a.file_id).map((a) => `direct-${a.file_id}`)} />
      {/* 공통 ImageLightbox — Esc·백드롭·swipe-down 닫기, zoom/pan 내장 */}
      {lightbox}
    </>
  );
};

export default MessageAttachments;
