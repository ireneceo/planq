---
paths:
  - "dev-backend/services/notionImport/**"
  - "dev-backend/routes/notion_import.js"
  - "dev-backend/services/importFunnel.js"
  - "dev-backend/models/Import{Job,Item}.js"
  - "dev-frontend/src/pages/Import/**"
  - "dev-frontend/src/components/Landing/NotionMove.tsx"
  - "dev-frontend/src/services/notionImport.ts"
---
# 이사 도우미 — 노션에서 옮기기 (2026-12-30 · D154 · 정본 `docs/NOTION_IMPORT_DESIGN.md`)

- **공개 버튼은 `NotionMove` 한 벌** — `GET /api/notion-import/open` 이 참일 때만 그린다(노션 열쇠 + `NOTION_IMPORT_OPEN=1`). 다른 곳에 직접 링크를 적지 않는다: 기능 없이 버튼만 나간다.
- **되는 것·못 옮기는 것·«원래 노션은 지우지 않습니다» 는 같은 자리에.** 구글 드라이브에는 «옮기기» 를 쓰지 않는다(연결·공존). 노션 안의 바깥 링크는 내려받지 않고 링크 그대로.
- **노션에는 읽기만.** 토큰·파일 주소·본문을 로그에 남기지 않고 응답에 싣지 않는다. 끝나면 연결을 끊는다(다시 할 것이 있으면 24시간 뒤).
- **그 이사를 시작한 본인만 본다** — 대표도 남의 노션 제목 목록을 보지 않는다.
- 비밀번호처럼 보이는 글은 늘 «나만 보기». 그림의 공개 범위 = 문서의 공개 범위(파일명을 나눠 쓰지 않는다).
- 문서 만들기와 원장 «끝남» 은 한 거래. 숫자는 화면이 아니라 `result.js` 가 DB 를 다시 읽어 센다.
- 되돌리기는 이 이사가 만든 것만, 사람이 고친 문서(지문이 다름)는 남긴다.
- 새 «모양이 바뀜/못 옮김» 코드를 만들면 `locales/{ko,en}/import.json` `why.*` 에도 넣는다.
- 검사: `dev-backend/scripts/checks/notion-import.js` · `--suite notionimport`.
