// 사진을 읽고 줄이기 — 서명 이미지(SignatureItemsInput)와 문의·피드백 사진이 같이 쓴다 (2026-12-30)
//   폰으로 찍은 사진은 보통 3~8MB 라 «1MB 이하» 칸에서 늘 거절됐다 → 거절하지 않고 한도 아래로 줄인다.
export async function decodeImage(file: File): Promise<{ src: CanvasImageSource; w: number; h: number; close?: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      // 폰 사진의 회전 정보(EXIF)를 따른다
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
      return { src: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() };
    } catch { /* 아래 방식으로 */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('read_failed'));
      el.src = url;
    });
    return { src: img, w: img.naturalWidth, h: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (e) { URL.revokeObjectURL(url); throw e; }
}

const EDGES = [2000, 1600, 1200, 900];
const QUALITIES = [0.85, 0.75, 0.65];

/** maxBytes 아래면 그대로, 넘으면 JPEG 로 줄인다. 못 읽는 사진(기기가 못 여는 형식)이면 null. */
export async function shrinkImage(file: File, maxBytes: number): Promise<File | null> {
  if (file.size <= maxBytes) return file;
  try {
    const { src, w, h, close } = await decodeImage(file);
    try {
      if (!w || !h) return null;
      for (const edge of EDGES) {
        const scale = Math.min(1, edge / Math.max(w, h));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale));
        const ctx = c.getContext('2d');
        if (!ctx) return null;
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);   // JPEG 는 투명이 없다 — 검게 되지 않게 흰 바탕
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(src, 0, 0, c.width, c.height);
        for (const q of QUALITIES) {
          const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', q));
          if (blob && blob.size <= maxBytes) {
            return new File([blob], `${file.name.replace(/\.[A-Za-z0-9]{1,6}$/, '')}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified });
          }
        }
      }
      return null;
    } finally { close?.(); }
  } catch { return null; }
}
