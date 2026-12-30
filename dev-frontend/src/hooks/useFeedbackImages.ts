// 피드백·문의 사진 — 이미지만 · 최대 3개 · 1MB 넘으면 줄여서 담는다 (CueHelpDrawer 에서 뗌, 2026-12-30)
//   두 양식이 갈라지지 않게 한 벌. 저장은 feedback_items.attachments JSON(base64)이라 한도 1MB 는 그대로다.
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { shrinkImage } from '../utils/shrinkImage';

const MAX_BYTES = 1024 * 1024;
const MAX_COUNT = 3;

export function useFeedbackImages() {
  const { t } = useTranslation('common');
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [shrinking, setShrinking] = useState(0);

  const onChange = useCallback((next: File[]) => {
    const images = next.filter((f) => f.type.startsWith('image/'));
    const kept = images.slice(0, MAX_COUNT);
    setError(images.length < next.length ? t('qhelper.fbAttachImageOnly', '이미지만 첨부 가능') as string
      : images.length > MAX_COUNT ? t('qhelper.fbAttachMax', '최대 3개까지 첨부 가능') as string : null);
    const big = kept.filter((f) => f.size > MAX_BYTES);
    setFiles(kept.filter((f) => f.size <= MAX_BYTES));
    if (!big.length) return;
    setShrinking((n) => n + 1);   // 줄이는 동안 보내기를 막는다 — 안 그러면 사진 없이 나간다
    void Promise.all(big.map((f) => shrinkImage(f, MAX_BYTES))).then((done) => {
      const ok = done.filter((f): f is File => !!f);
      if (ok.length < big.length) setError(t('qhelper.fbAttachReadFail', '파일 읽기 실패') as string);
      setFiles((prev) => [...prev, ...ok].slice(0, MAX_COUNT));
    }).finally(() => setShrinking((n) => n - 1));
  }, [t]);
  const reset = useCallback(() => { setFiles([]); setError(null); }, []);
  return { files, error, busy: shrinking > 0, onChange, reset, setError };
}

/** 첨부 File[] → 저장 형식 { name, type, dataUrl }[] (feedback_items.attachments JSON). 피드백·문의 공용 */
export function readAttachmentPayload(files: File[]): Promise<Array<{ name: string; type: string; dataUrl: string }>> {
  return Promise.all(files.map((f) => new Promise<{ name: string; type: string; dataUrl: string }>((res, rej) => {
    const reader = new FileReader();
    reader.onload = () => res({ name: f.name, type: f.type, dataUrl: String(reader.result) });
    reader.onerror = rej;
    reader.readAsDataURL(f);
  })));
}
