# «매일 겪는 이런 순간» 18장 — 실제로 해 본 결과표

- 2026-12-30 · [Opus] · 개발서버 시험 워크스페이스 6에서 해 봄(운영에서는 안 해 봄).
- 이 표가 `DETAIL_FEATURES.md`(2026-10-04 코드 읽기, 낡음)를 대신한다.
- 문구 정본 `landing.json detailsPage.items` · 순서와 바로가기 정본 `dev-frontend/src/components/Landing/details.ts` (D156).
- 다시 재기: `cd dev-backend && node scripts/check-details-cards.js` (이하 «직접 호출», `--no-llm` 이면 AI 비용 0) · `node scripts/e2e/run.js --suite <이름>` (이하 «묶음»).

| # | 카드 | 결과 | 어떻게 봤나 · 알아 둘 점 | [바로 써 보기] | 사용법 |
|---|---|---|---|---|---|
| 1 | bulkSchedule | 됨 | 직접 호출: 글 한 줄이 3개로 나뉘고 담당자·날짜가 붙어 한 번에 등록 | `/tasks?ai=1` 적는 창이 열림 | create-task |
| 2 | urgent | 됨 | 직접 호출: 확인 전에는 남고 확인하면 빠짐. 화면: PC 는 오른쪽 «받은 업무요청» 칸의 맨 위, 띄운 창은 맨 위 빨간 띠. PC 가운데 목록의 맨 위는 아니다. 폰은 코드로만 봄 | 없음 | urgent-request |
| 3 | mailReplyNeeded | 됨 | 묶음 `mail` 실패 0 | `/mail?folder=reply_needed` | qmail-reply-needed |
| 4 | chatgpt | PlanQ 쪽만 봄 | 직접 호출: 도구 90개에 할 일 만들기가 있고 지우기·청구는 없음. **챗GPT 화면에서 말해 보는 것은 안 해 봄** | `/profile/integrations?focus=ai` 연결 칸이 보임 | connect-chatgpt-claude |
| 5 | popout | 됨 | 화면: 띄운 창에서 시작 → 멈춤, 핀을 눌러 고정창이 열림(시험 크롬에 마우스가 있다고 알려 주고 봄). «업무 흐름» 을 끈 사람에게는 시작 단추가 없다(기본은 켜짐) | 없음 | popout-pin |
| 6 | approveDone | 됨 | 직접 호출: 승인해도 끝나지 않고 담당자가 완료해야 끝남 | 없음 | confirm-review |
| 7 | projectHub | 됨 | 화면: 업무·문서·파일·거래(청구서) 탭. 대화는 위쪽 [프로젝트 채팅] 을 누르면 Q talk 로 넘어가 열린다 | 없음 | create-project |
| 8 | drafts | 됨 | 묶음 `drafts` 실패 0 | 없음 | document-comments |
| 9 | guestLink | 됨 | 직접 호출: 로그인 없이 쓴 글이 우리 대화방에 들어옴 · 묶음 `guestentry` 통과 | 없음 | project-external-view-link |
| 10 | booking | 됨 | 묶음 `bookingapi`·`booking` 통과 | `/business/settings/public-page` | customer-entry-booking |
| 11 | oneClient | 됨 | 직접 호출: 대화·메일·회의 기록이 같은 이력에 나옴. 회의는 «상담으로 저장» 한 것만 나온다(시험은 저장된 기록을 직접 넣고 봄) · 묶음 `salepanel` 통과 | 없음 | save-to-consult |
| 12 | chatTranslate | 됨 | 직접 호출: 한국어로 보내면 영어가 같이 붙음 | 없음 | translation |
| 13 | noteAnswer | 됨 | 직접 호출: 올린 자료에서 «두 번까지 무료» 를 찾아 답함. 실제 음성으로 회의한 것은 아님 | `/notes?new=voice` 회의 준비 창이 열림 | record-meeting |
| 14 | history | 됨 | 직접 호출: 예전 내용으로 되돌림. 화면: 저장을 안 눌러도 저장됨 · 묶음 `posthistory` 통과 | 없음 | create-document |
| 15 | trash | 됨 | 직접 호출: 파일·문서·정보를 지웠다 되살림. 보관 Free·Starter·Basic 30일 · Pro 90일 · Enterprise 365일 | `/files?trash=1` 휴지통이 열린 채(닫고 다시 눌러도 열림) | file-trash-restore |
| 16 | signField | 됨 | 묶음 `signflow` 통과(서명 뒤 원본을 고쳐도 서명본 그대로) | 없음 | collect-signature |
| 17 | invoiceLink | 됨 | 직접 호출: 로그인 없이 «입금했어요» → 우리에게 알림 | 없음 | issue-invoice |
| 18 | profitHour | 됨 | 직접 호출: 2시간·10만 원을 넣으면 그 고객 한 줄에 그대로 나옴. 시간당 비용을 안 넣은 사람은 비용에서 빠지고 화면이 알려 준다 | `/stats/profit` | project-profitability |

## 내린 19장의 설명이 있는 곳

이번에 사용법 글에 더한 것: estimate → create-task · toc, autosave → create-document · pinTab → create-project · liveShare → share-document-linked-docs · installments → issue-invoice

전부터 있던 것: replyDraft → qmail-cue-draft · realInquiry → sale-inbox-criteria · responsibility → create-task · autoHours → focus-weekly · duplicate → duplicate-document · privateNote → planq-faq · infoTable → use-qinfo · driveImport, dedup → upload-share-file · export → planq-faq · autoAttend → clock-in-out · leave → request-leave · badgeSum → planq-highlights

사용법에 없는 것: 없음.
