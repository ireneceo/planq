# 소개자료 PDF — 설계 정본 (2026-12-24 · D95 · Fable design)

**무엇** — 2~10명 팀이 «우리 팀에 맞나» 를 같이 정할 때 쓰는 가로 A4 12쪽 PDF(ko·en). 공개 페이지 `/brochure`(영어 `/en/brochure`)에서 가입·이메일 없이 받는다.

## 어디서 읽고 언제 다시 만드나
| 내용 | 정본 | 바뀌면 |
|---|---|---|
| 소개 문장 | `landing.json` `brochure.pages.*` + `compare`·`securityPage`·`startPage`·`problem`·`finalCta` 재사용 | 저절로 다시 만듦(기준일 바뀜) |
| 요금·한도·체험일 | `config/plans.js` (`content.js` `planFacts` → `{{basic.price}}` 자리표시) | 저절로 |
| 화면 그림 | `wiki-img/shot-*-{ko,en}.webp`(매일 자동 촬영) | 파일만 새로 — 기준일은 그대로 |
| 최근 업데이트 3줄 · 연락처 | 새 소식 DB · `platform_settings` | 저절로 |
| 7쪽 A·B 계산 | `template.js` `EX`·`EX_RATE` — 설명용 가정(요금 아님), 이익은 코드가 계산 | 손으로 |

때: 서버 시작 뒤 · 매일 0시(`server.js`, 검색용 페이지 생성 다음). **소개 문장 자체가 제품을 따라 저절로 바뀌지는 않는다** — 새 소식이 나갔는데 관련 문장이 그대로면
`check-wiki-freshness.js` 가 /개발완료에서 빨갛게 알리고 사람이(개발 방이) 고친다.

## 조각
- `services/brochure/content.js` 모으기 · `template.js` 12쪽 틀 · `build.js` 해시 비교·만들기·검사 · `read.js` 공개 읽기 · `assets/qr-*.svg`(planq.kr 주소 — 주소가 바뀌면 다시 만든다)
- 저장 `dev-backend/generated/brochure/`(`BROCHURE_DIR` 로 시험용 경로) — git·배포 rsync 제외
- 만든 뒤 검사: `%PDF` · 12쪽 · 300KB~5MB · Noto Sans CJK 실림. 어기면 **옛 파일을 그대로 두고** `manifest.json` 에 `last_error`.
- 살아 있나: `node dev-backend/scripts/check-brochure.js`(크롬 없이 해시 재계산 · `--build` 는 만들고 잰다) · 화면·주소 `node scripts/e2e/run.js --suite brochure`

## 공개 주소 (무인증)
`GET /api/platform/brochure` 메타 · `GET /api/platform/brochure/:lang`(ko·en 고정 표, `?view=1` 이면 열기). 디스크 파일만 읽는다(크롬·DB 0) · IP 당 10분 30회 · 검색 제외 헤더 · 실패 까닭은 밖으로 안 나간다.

## 하지 않는 것
고객사 이름·후기·절감 % 같은 근거 없는 말 · «평생 무료» · 문구에 금액 글자 · 이메일 받기 · 요청 때 만들기.
다른 타깃(큰 회사·업종별)을 낼 때는 이 틀에 문구 묶음과 파일 표를 더한다 — 파일을 손으로 만들지 않는다.
