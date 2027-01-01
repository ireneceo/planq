// 그림 표식(이미지 쿠키 2시간) 되살리기 — 채팅·첨부 목록·문서 첨부가 같이 쓴다(2026-12-29 채팅에서 만든 것을 옮김).
//   앱을 오래 뒤에 뒀다 돌아오면 쿠키가 지나 그림만 깨진다. 로그인 확인 한 번이 쿠키를 다시 심는다.
import { apiFetch } from '../contexts/AuthContext';

// 그림 여러 장이 한꺼번에 실패해도 요청은 하나(10초 안에는 같은 결과를 나눠 쓴다).
let renewing: { at: number; p: Promise<void> } | null = null;
export function renewImageSession(): Promise<void> {
  if (renewing && Date.now() - renewing.at < 10_000) return renewing.p;
  const p = apiFetch('/api/auth/me').then(() => undefined, () => undefined);
  renewing = { at: Date.now(), p };
  return p;
}
