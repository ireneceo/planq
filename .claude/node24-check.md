NODE24: OK
(2027-01-01 · 방 49336557 · Node 24.24.0 시험용 묶음, 견줌은 서버 Node 20.20.2 · 개발서버만 · 코드 고친 것 없음)

돌고 있는 PM2 서비스는 다시 켜지 않았다. 시험 서버는 127.0.0.1:3032(20)·3034(24), MCP 3042(20)·3044(24)에 PM2 이름 `n24-*` 로 따로 띄우고 껐다(`pm2 save` 안 함).
켤 때 `PLANQ_CRON_DISABLED=1`(예약 작업·시작 작업 안 걺) + 바깥 연결 차단(127.0.0.1 만 허용)이라 메일·푸시·AI 호출이 나가지 않았다. 서버를 켤 때 DB 구조를 맞추는 일은 원래 없다.

| 무엇 | 20 | 24 |
|---|---|---|
| 백엔드 켜기 · `/api/health` | 됨 | 됨 |
| `scripts/health-check.js --backend=http://localhost:<포트>` | 112/112 | 112/112 |
| `dev-backend/scripts/check-*.js` 96개 | 아래 «점검 스크립트» | 아래 «점검 스크립트» |
| 격리 카나리 tenant·tenant-write·l1 · `guard-invariants.js` | 안 돌림 | 새는 것 0 · 113/114 통과로 끝(exit 0) |
| planq-dev-mcp 켜기 · 열쇠로 로그인해 `/mcp` 부르기 | 켜기만 | 됨 · 도구 4개 |
| sharp(webp·jpeg·avif·png) · canvas · PDF 만들기·읽기 · bcrypt · zip | 됨 | 됨 — sharp·canvas 결과가 20 과 바이트까지 같음 |
| 우리 JS 2,420개 문법 | 오류 0 | 오류 0 |
| `npm ci`(복사본 · npm 11.21.3) 백엔드·영상 | — | 됨(프론트는 `--dry-run` 만) |
| 24 를 안 받는 패키지(engines) | — | 윈도우 32비트용 sharp 하나(서버에서 안 씀) |
| 화면 빌드(복사본) | 됨 · tsc 184초 · 정점 4,097MB | 됨 · tsc 125초 · 정점 4,226MB |
| 빌드 결과 | 1,137개 20,309,241바이트 | **20 과 완전히 같음**(diff -rq 0) |
| 24 화면 + 24 서버를 크롬으로(대표 계정, 메뉴 10개) | — | 모두 열림 · 화면 오류 0 |
| video-engine 묶기(remotion·rspack) | 266개 48,597,623바이트 | 20 과 `bundle.js` 같음 |
| video-engine 정지 화면 · 1.5초 mp4 | 됨 | 됨 — 정지 화면은 같음, mp4 는 PSNR 53.7dB(눈으로 구별 안 되는 차이 · 까닭은 안 봄) |
| video-engine `worker.js` 불러오기 | 됨 | 됨(실제 일감은 받지 않음) |
| Cue PC 프로그램 시험(`cue-launcher`) | 안 돌림 | 83/83 |
| 바깥 암호 연결 18곳(OpenAI·구글·애플·메타·메일 서버 등, 로그인 안 함) | 18/18 | 18/18 |
| 백엔드 메모리(켠 뒤 ~ 시험 뒤, 같은 때 잰 값) | 212~246MB | 241~385MB (PM2 한도 768MB 안) |
| 새 경고 | — | 0 (express-rate-limit 경고 하나는 20 에서도 나옴) |

네이티브 모듈은 모두 미리 빌드된 판이라 **node_modules 를 다시 설치할 필요 없음**.

점검 스크립트 96개
- 24 에서만 빨강으로 남은 것 0. 첫 회에 24 에서만 빨갰던 client-task-reach · conv-room-join · social-lang · social-cadence 는 부하 20 을 넘던 때였고, 따로 다시 돌려 24 에서 통과.
- signature-evidence: «PDF 15초 초과» 로 24 에서 2번 실패 → 이어 5번 돌려 5번 통과. 20 에서도 3번 중 1번 같은 오류라 Node 탓이 아님(크롬이 PDF 를 늦게 그릴 때가 있음).
- widget-act: 시간 초과로 끊겼다가 시간을 늘려 24 에서 39/39.
- 20·24 둘 다 빨강(통과 수도 같음) 12개: candidate-bundle · chat-file-extract · details-cards · extract-fence · feature-tour · home-try · kb-ingest-clean · link-suggest · project-plan-cue · provider-live · sale-mail-summary · social-scene. AI 를 부르는 것은 바깥 연결을 막아서로 보임. 하나씩 까닭을 확인하지는 않음.
- 24 에서 못 잰 것 2개: attendance-arrival(시험 계정에 오늘 기록이 이미 있으면 멈춤) · work-hours-release(시험 계정에 설정이 이미 있어 20 에서도 멈춤).

알아 둘 것
- 빌드 정점은 20 에서도 이미 4,090~4,101MB 로 package.json 에 적힌 몫 3,600MB 보다 크다. 24 는 여기서 3% 더 쓴다. 상자(4,680MB) 안이라 막히지 않음.
- npm 11 은 설치 스크립트가 있는 패키지(puppeteer·esbuild·ffmpeg-static)에 `allowScripts` 경고를 낸다. 지금은 경고만이고 스크립트는 돌았다.
- 앱 묶기 `codemagic.yaml` 은 따로 `node: 20` 3곳. 서버와 별개라 지금은 그대로 둬도 되고, 24 로 돌려 보지 않음.

확인 못 함
- 진짜 AI·메일·푸시 보내기, 예약 작업이 실제로 도는 것(일부러 막음). 데스크탑 앱 점검(`desktop/scripts/check.js`)은 만들어 둔 설치 파일이 없어 안 됨.

운영서버(읽기만): Node **20.19.5** · PM2 앱 4개 모두 20.19.5 · 저장소 node_20.x. 배포할 때 운영에서 `npm ci` 를 하므로 개발만 24 여도 배포는 그대로 된다. 운영도 지원이 끝난 판이라 올리기는 배포 절차로 따로.

쓴 명령: `PATH=/home/irene/.local/share/node24-trial/bin:$PATH` 를 앞에 붙여 위 명령들 · 빌드는 복사본에서 `npm run build`(메모리 자리표 planq-build) · 영상은 `mem-slot run planq-video 3200`.
