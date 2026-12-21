// components/Docs/docFocusStyles.ts — 문서 «집중 보기»(내용만 보기·전체 화면으로 쓰기)의 모양 조각 (설명은 docFocusMode.tsx 머리말).
// 스타일 파일(PostsPage.styles)이 가져다 쓰므로 화면 코드와 따로 둔다 — 한 파일에 두면 서로를 불러 순환한다.
import { css } from 'styled-components';
import { focusFullCss, FOCUS_Z } from '../Common/focusShell';

/** Content 상자에 얹는 조각 — 켜졌을 때만. ★ 2026-12-21(Fable 설계 C4): 화면 전체 덮기(focusFullCss) + 머리는 **같은 머리의 압축 변형**(44px).
 *  새 DOM 을 만들지 않는다 — 제목 입력칸·업무 연결 칸·편집기가 언마운트되지 않게 CSS 로만 접는다.
 *  남는 것: ‹(끝내기) · 제목 · (편집이면 저장 표시 + 완료) · ⤡ · ⋯. 메타 줄·요약·분류 줄은 숨김만. 서식 도구줄·표는 끝까지(풀폭). */
export const docFocusSurface = css`
  ${focusFullCss}
  z-index: ${FOCUS_Z + 1};
  [data-testid='docs-meta-summary'], [data-testid='docs-meta-row'], [data-testid='docs-view-meta'],
  [data-doc-focus-hide] { display: none !important; }
  [data-testid='docs-detail-bands'] { position: static; }
  [data-testid='docs-detail-bands'] > [data-testid='panel-header'] {
    height: 44px; min-height: 44px; padding: 0 8px 0 6px; flex-wrap: nowrap;
  }
  /* 44px 줄의 제목은 한 줄 말줄임 — 폰 머리 제목(H2)은 평소 줄바꿈이라, 그대로 두면 긴 제목이 줄 위로 잘리고
     아래로 본문을 덮었다(Fable 완성 점검 B1 · 390 80자: 제목 top −23 · bottom 66). */
  [data-testid='docs-detail-bands'] > [data-testid='panel-header'] h1,
  [data-testid='docs-detail-bands'] > [data-testid='panel-header'] h2,
  [data-testid='docs-detail-bands'] > [data-testid='panel-header'] h3 {
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0;
  }
  /* 글 칸은 가운데 최대 1100 — 넓은 화면에서 한 줄이 끝없이 길어지지 않게.
     본문·편집기는 .pq-fullbleed 상자(자기 여백 24) 안의 .ProseMirror 라 그 글 칸을 1100 으로 묶어 가운데 둔다
     (상자째 묶으면 서식 도구줄까지 좁아진다 — 도구줄·표 격자는 끝까지). 나머지 칸(첨부·댓글)은 같은 1100 가운데.
     두 계산이 같은 x 에 선다: 1440 → 170 · 1920 → 410 (Fable 완성 점검 B2). */
  @media (min-width: 1200px) {
    [data-testid='docs-focus-body'] > *:not(.pq-fullbleed) {
      padding-left: max(24px, calc((100% - 1100px) / 2)); padding-right: max(24px, calc((100% - 1100px) / 2));
    }
    [data-testid='docs-focus-body'] .pq-fullbleed .ProseMirror {
      max-width: 1100px; margin-left: auto; margin-right: auto;
    }
  }
`;

/** ★ 글 쓰는 중(화면 키보드 + 편집기 포커스, index.css «글 쓰는 중» · html[data-pq-compose]) — 편집 판을 저절로 화면 전체로 띄운다
 *  (2026-11-02 Fable 설계 2단계). 아이패드 가로는 문서 목록·사이드바가 왼쪽 544px 를 계속 먹고, 위쪽 줄이 키보드 뒤 415px 를 다 먹었다.
 *  «집중 보기» 와 같은 판(focusFullCss — 2026-12-21 Fable 설계 B «docComposeSurface 와 집중 보기가 같은 조각»). 편집기를 옮기지 않는다.
 *  높이는 보이는 영역(--vvh) — bottom 으로 잡으면 아이폰·아이패드에서 키보드 뒤까지 내려간다. 키보드를 내리면 저절로 제자리. */
export const docComposeSurface = css`
  html[data-pq-compose] & {
    ${focusFullCss}
    z-index: ${FOCUS_Z + 1};
  }
`;
