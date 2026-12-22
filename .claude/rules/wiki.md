---
paths:
  - "dev-backend/routes/wiki.js"
  - "dev-backend/routes/admin_wiki.js"
  - "dev-backend/services/wiki*"
  - "dev-backend/setup-wiki-schema.js"
  - "dev-backend/seed-wiki-content.js"
  - "scripts/wiki-shots*"
  - "scripts/video-refresh.js"
  - "dev-backend/scripts/check-wiki*"
  - "dev-backend/wiki-freshness.json"
  - "dev-frontend/src/pages/Wiki/**"
  - "dev-frontend/src/pages/Help/**"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# Q위키(help_*)

**Q위키 (2):** **help_categories**, **help_articles** (2026-06-18 신규 — PlanQ 제품 사용법 도움말. 플랫폼 공통 콘텐츠(business_id 없음), 격리 축은 article.visibility('public'/'authenticated')만. help_articles FULLTEXT(ngram) 한글검색 + body ko/en JSON 블록. 본문 임베딩은 **kb_chunks 재사용**(source_type ENUM 'kb'/'wiki' 추가 + source_id + business_id/kb_document_id nullable — wiki chunk는 플랫폼 공통이라 NULL, 워크스페이스 KB 검색 비오염). 스크린샷은 File 재사용(image 블록 file_id). 운영 적용 시 `dev-backend/setup-wiki-schema.js`(FULLTEXT+ALTER 멱등) + `seed-wiki-content.js`(콘텐츠) 실행. 설계 docs/Q_WIKI_DESIGN.md)

**글·그림은 저절로 갱신된다 (2026-12-22)** — 글: 배포마다 `seed-wiki-content.js --sync`(새 글 + 고친 글 · 관리자 화면에서 사람이 고친 글은 안 덮음 · 판정 `services/wikiSeedSync.js` 한 곳). 그림: 매일 05:00 UTC `scripts/wiki-shots-daily.sh` 가 데모 화면을 다시 찍어 달라진 것만 커밋(목록 `services/wikiShots.js`). `wiki-seed-baseline.json` 은 고치지 않는다. 자세히 `docs/Q_WIKI_MAINTENANCE.md` §3-c·§7. 검사 `node scripts/check-wiki-sync.js`. 기능 영상: 같은 cron 끝 `scripts/video-refresh.js`(`docs/DEMO_VIDEO_DESIGN.md` §22) — 교체는 같은 `marketing_videos` 행의 유튜브 id 만 바꾸고 SNS 게시물을 만들지 않는다(`services/video/remake.js` · 검사 `check-video-remake.js`).

**글 «내용» 이 낡았는지는 검사가 찾는다 (2026-12-22)** — `node scripts/check-wiki-freshness.js`(/개발완료 3-1-W 3-b). ① 새 소식 항목마다 관련 글이 그 배포 뒤 바뀌었나 ② 글이 «…»·[…] 로 부르는 단추 이름이 화면 문구(locales)에 아직 있나. 단추 이름은 화면 문구 그대로 적는다 — 줄이거나 바꿔 적으면 이름이 바뀌어도 못 잡는다. 메뉴를 늘리면 그 파일 `AREAS` 와 `wiki-coverage-check.js` `REQUIRED` 에 한 줄.
