// 사용자가 넣은 웹 주소 — 화면 쪽 한 곳 (docs/TASK_DELIVERABLES_DESIGN.md §12.4)
//   서버 검사(dev-backend/utils/httpUrl.js)와 별개의 두 번째 방어: href 에 넣는 곳은 반드시 safeHttpHref 를 거친다
//   (DB 에 나쁜 값이 있어도 <a> 가 그려지지 않는다).

/** http/https 주소일 때만 그대로, 아니면 null */
export function safeHttpHref(url: string | null | undefined): string | null {
  if (typeof url !== 'string') return null;
  const s = url.trim();
  if (!/^https?:\/\//i.test(s)) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:' ? s : null;
  } catch { return null; }
}

/** 입력칸 값 → 보낼 값. 비었으면 null(지우기) · 스킴이 없으면 https:// 를 붙인다(서버 보안 검사는 https 전체 주소만 받는다) */
export function toSubmitUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`;
}

/** 보이는 글자 — 호스트 + 경로 앞부분, 길면 말줄임 */
export function linkLabel(url: string, max = 48): string {
  let out = url;
  try {
    const u = new URL(url);
    out = `${u.hostname.replace(/^www\./, '')}${u.pathname === '/' ? '' : decodeURI(u.pathname)}`;
  } catch { /* 그대로 */ }
  return out.length > max ? `${out.slice(0, max - 1)}…` : out;
}
