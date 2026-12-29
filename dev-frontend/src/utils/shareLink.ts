// 주소를 남에게 건네는 세 동작 — 명함 [공유] 와 회사 페이지 [링크 공유] 가 같이 쓴다.
//   서버로 아무것도 보내지 않는다(기기 공유 시트·클립보드뿐).
import { isNativeApp } from '../services/native';

export const canDeviceShare = () => isNativeApp() || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');

export async function deviceShare(url: string, title: string): Promise<void> {
  if (isNativeApp()) {
    const { Share } = await import('@capacitor/share');
    await Share.share({ title, url, dialogTitle: title });
    return;
  }
  await navigator.share({ title, url });
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 아래 옛 방식 */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}
