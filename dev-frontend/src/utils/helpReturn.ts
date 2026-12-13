// 도움말(/guide)을 워크스페이스에서 열었을 때 «뒤로» 가 있던 곳으로 가게 하는 표식 (2026-12-13, Irene
//   «우측 하단 채팅이나 큐에서 팝아웃 열어서 도움말 보다가 뒤로가기 누르면 사이트로 돌아가 … 워크스페이스에서
//   도움말 기능 쓸 때는 뒤로가기가 맞춰서 있던 곳으로 가야지»).
//
// 도움말 글은 공개 위키 화면을 그대로 새 탭으로 연다(작업 화면이 덮이면 안 된다 — CueHelpDrawer.openWikiPath).
// 그 탭의 «← 도움말로 돌아가기» 는 늘 공개 목록(/guide, 랜딩 머리줄)으로 갔다 — 워크스페이스에서 온 사람에겐 «사이트로 튕김».
//
// 계약:
//   · 여는 쪽이 주소에 `?from=<앱 경로>` 를 싣는다(withHelpReturn). 도착한 탭이 그 값을 **이 탭의 sessionStorage** 에 옮기고
//     주소에서 지운다(captureHelpReturn) — 탭 안에서 글을 옮겨 다녀도 표식이 남고, 공유된 주소에는 안 묻는다.
//   · 뒤로(goHelpBack): 이 탭 안에서 앞 칸이 있으면 그 칸으로(목록 → 글 → 뒤로 = 목록) ·
//     첫 칸이면 이 탭을 닫는다(원래 화면이 있는 탭·창으로 돌아간다) · 닫히지 않으면 그 앱 경로로 간다.
//   · 표식이 없는 탭(검색·링크로 들어온 방문자)은 종전 그대로 공개 목록으로.
const KEY = 'pq_help_from';

/** 앱 안 경로만 받는다 — 바깥 주소·`//host`·도움말 자신은 거절(열린 리다이렉트·제자리 돌기 방지). */
function safeAppPath(v: string | null | undefined): string | null {
  if (!v || typeof v !== 'string') return null;
  if (!v.startsWith('/') || v.startsWith('//') || v.startsWith('/\\')) return null;
  if (/^\/(en\/)?(guide|wiki)(\/|\?|$)/.test(v)) return null;
  return v.slice(0, 500);
}

/** 도움말 경로에 «어디서 왔는지» 를 싣는다. from 이 앱 경로가 아니면 그대로. */
export function withHelpReturn(path: string, from: string | null | undefined): string {
  const safe = safeAppPath(from);
  if (!safe) return path;
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}from=${encodeURIComponent(safe)}`;
}

/** 도착한 탭에서 한 번 — `from` 을 이 탭에 옮겨 적고, 지운 search 를 돌려준다(바뀐 것이 없으면 null). */
export function captureHelpReturn(search: string): string | null {
  const sp = new URLSearchParams(search);
  if (!sp.has('from')) return null;
  const safe = safeAppPath(sp.get('from'));
  try { if (safe) sessionStorage.setItem(KEY, safe); } catch { /* private mode — 표식 없이 종전대로 */ }
  sp.delete('from');
  const rest = sp.toString();
  return rest ? `?${rest}` : '';
}

/** 이 탭이 워크스페이스에서 열린 도움말 탭인가. */
export function helpReturnPath(): string | null {
  try { return safeAppPath(sessionStorage.getItem(KEY)); } catch { return null; }
}

/** 이 탭 안에 돌아갈 앞 칸이 있는가 — react-router 가 history.state.idx 로 칸 번호를 적는다. */
export function hasInTabHistory(): boolean {
  try {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    return typeof idx === 'number' && idx > 0;
  } catch { return false; }
}

/** 워크스페이스에서 연 도움말 탭의 «뒤로». 표식이 없으면 false(부른 쪽이 종전대로 공개 목록으로). */
export function goHelpBack(navigateBack: () => void): boolean {
  const from = helpReturnPath();
  if (!from) return false;
  if (hasInTabHistory()) { navigateBack(); return true; }
  try { window.close(); } catch { /* noop */ }
  // 스크립트로 연 탭이 아니면 브라우저가 닫기를 무시한다 — 그때는 이 탭에서 원래 화면으로.
  window.setTimeout(() => { if (!window.closed) window.location.assign(from); }, 200);
  return true;
}
