// 도움말(Q위키) 이미지 블록의 주소 — 한 곳 (2026-12-21 · docs/MAC_APP_SWITCH_DESIGN.md F).
//   ① file_id → /api/wiki/image/:id (화면 캡처 — 서버가 «발행된 글이 참조하는가» 를 본다)
//   ② src → 빌드에 들어 있는 정적 그림 `/wiki-img/<이름>.(svg|png|webp)` 만(직접 그린 도식 — 시드가 넣는다).
//      바깥 주소·다른 경로는 받지 않는다(글 본문이 아무 주소나 화면에 싣게 두지 않는다).
//      본문이 언어별 배열(body_ko·body_en)이라 언어별 그림은 각 배열의 src 가 다르다.
export interface WikiImageLike { file_id?: number | null; src?: string | null }

const STATIC_RE = /^\/wiki-img\/[a-z0-9][a-z0-9-]*\.(svg|png|webp)$/;

export function wikiImageSrc(b: WikiImageLike): string | null {
  if (b.file_id) return `/api/wiki/image/${b.file_id}`;
  return b.src && STATIC_RE.test(b.src) ? b.src : null;
}
