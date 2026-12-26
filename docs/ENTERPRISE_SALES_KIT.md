# PlanQ 회사 전용 설치 — 소개서·제안 원고 · 랜딩 추가 원고 · 지금 할 개선 (확정)

> 작성 2026-12-26 · [Fable · design] · 기준 지시: Irene 2026-12-26 23:54
> «구축형은 제안하고 의뢰받으면 본격적으로 진행. 지금은 지금 서비스에 변화 없이 더 좋아지는 영역만 추가. 지금 필요한 건 소개서 + 제안 내용. 기능표 등은 랜딩페이지에서 구성.»
> 정본 설계는 `docs/ENTERPRISE_BUILD_PLAN.md`. 이 파일은 그 위에 «지금 밖으로 나갈 글» 과 «오늘 할 일» 만 정한다.
> B·C 장은 고객이 읽는 글이다 — 작업 번호·내부 이름을 쓰지 않았다. A·D·E·F 장은 내부용이다.
> 코드에서 직접 확인한 것(2026-12-26, HEAD 42b15fe9c): 회사 메일 서버 연결(`models/EmailAccount.js` imap_host·smtp_host) · 일정 화면 · 내보내기 ZIP 에 업무·대화·고객·청구 CSV(`services/exportSerializers.js`·보안 페이지 문구) · 설정의 활동 기록 화면은 있고 **내려받기는 없음**(`ActivityLogSection.tsx`) · 윈도우·맥 앱 있음(`desktop/` 1.2.2, 접속 주소는 planq.kr 고정) · 회사 계정 로그인·2단계 인증·설치 묶음·폐쇄망 설치·휴대폰 알림 중계는 코드 0.

> **구현하며 고친 것(2026-12-26 [Opus]) — 아래 B·C 원고와 다르면 구현이 맞다**: ① 1시간 첫 응답은 표·질문 답 그 자리에 «지원 계약에 24시간 장애 응답을 넣으면» 을 붙임(조건이 떨어져 있으면 무조건 약속으로 읽힌다) ② 4쪽 아래 글은 «지금 없는 것» 을 셋만 이름으로 적음(회사 메일 연결은 지금도 있다) ③ 5쪽 표를 랜딩과 같은 14행으로 ④ 그림 설명 «예시 화면 · 데모 자료» ⑤ 기능표 상태(on/off/build)는 번역이 아니라 화면 코드 한 벌 ⑥ D-1 알림은 «회복되면 내림» 대신 30분 뒤 저절로 사라짐.
> 다시 만들기: `~/dev-server/bin/mem-slot run planq-pdf 600 -- node dev-backend/scripts/build-enterprise-kit.js` → `logs/enterprise-kit/` · 가동률 `scripts/check-planq-uptime.py --report 2026-12`

---

## A. 판단 요약

| # | 정한 것 | 결론 | 이유 |
|---|---|---|---|
| 1 | 소개서와 파트너 제안서 | **원고는 한 벌, PDF 는 두 개.** ① 「회사 전용 설치 소개서」 10쪽 — 기업 고객·파트너 모두에게 보냄, 몫 이야기 없음 ② 「파트너 제안서」 = ①의 10쪽 + 파트너 쪽 3쪽(P1~P3). 파트너 쪽은 ②에만 들어간다 | 몫 비율이 고객 손에 가면 가격 협상에서 «그만큼 깎자» 가 된다. 파트너가 ①을 그대로 자기 고객에게 넘길 수 있어야 한다 |
| 2 | 고객에게 쓸 기간 | **인터넷이 되는 기본 구성: 계약 뒤 8주 안에 설치하고 사용 시작.** 회사 계정 로그인 포함 10주 · 폐쇄망 12주 · 스토어 앱은 설치 뒤 이어서(개발 약 4주 + 애플·구글 심사) | 아래 «기간 근거» |
| 3 | 1시간 첫 응답을 약속하는 조건 | **«1차 지원 창구가 24시간 당번을 서는 계약» 에서만 약속한다.** 표준은 파트너가 1차. 파트너 없이 직접 계약이면 우리 당번(2명 교대 + 자동 호출)을 계약서에 적은 경우에만 | 고칠 수 있는 사람이 사실상 1명이라 «우리 혼자 24시간 1시간» 은 못 지킨다. 접수는 기계가 24시간 받으므로 «24시간 접수» 는 조건 없이 쓴다 |
| 4 | «첫 응답» 의 뜻 | 사람이 접수를 확인하고 원인 확인을 시작했다고 알리는 것. **복구 시간 약속이 아니다** — 소개서에 이 문장을 그대로 넣었다 | 복구 시간은 고객 서버·네트워크에 달려 있다 |
| 5 | 가동률 | 수치 보장 안 함. 대신 응답 시간을 약속하고, 가동 기록은 «구축할 때 넣어 드릴 수 있다» 로만 | 서버가 고객 환경에 있다 |
| 6 | 파트너 몫 숫자 | **파트너 제안서에만, «표준안» 이라고 적어 비율로 쓴다** — 설치비의 30% · 연 사용권의 20% · 연 유지보수의 40%(1차 지원을 맡을 때만) | 숫자 없는 제안은 파트너가 답할 것이 없다. 금액은 «협의» 라 비율만 |
| 7 | 가격 숫자 | 고객용에는 구조만, 금액은 «협의». 유지보수는 «연 사용권의 일정 비율» | Irene 지시 |
| 8 | 랜딩의 «숫자·24시간을 쓰지 않는다» 머리말 | **고친다.** 기간 숫자와 «24시간 접수» 는 조건 문장과 함께 쓴다. 가격 금액·가동률·외부 인증은 계속 쓰지 않는다 | 소개서에 쓰는 숫자가 랜딩에 없으면 두 글이 어긋난다. 24시간 접수는 Irene 이 하기로 정했다 |
| 9 | 보안 페이지 «아직 없는 것» 과의 관계 | 그 문장은 일반 서비스의 사실이라 그대로 두고, 뒤에 한 문장을 붙인다(C-4) | 두 페이지를 나란히 읽어도 «지금 서비스에는 없고, 회사 전용 설치에는 구축할 때 넣는다» 로 읽히게 |

### 기간 근거 (추정 — 전제와 함께)
- 정본의 일 크기: 기본 구성(설치 묶음·설치 증명·업데이트·백업·사용권·보안 기본·건강 검사·리허설·성능 시험) = 52~74 작업일. 여기에 운영 배포 전환 5~7 · 스토어 앱 15~20 · 폐쇄망(받아쓰기 제외) 7~10 을 더한 전체 79~111 작업일을 앞선 판단은 «작업방 하나 전담 10주» 로 봤다.
- 같은 비율이면 기본 구성은 약 6.6주 → **개발·시험 7주 + 고객 서버 설치·교육 1주 = 8주.** 회사 계정 로그인(7~10 작업일)은 +2주로 넉넉히 잡아 10주. 폐쇄망은 +4주로 12주(받아쓰기 없이).
- 전제: ① 계약·착수금·사전 질문 답·서버 접속 준비가 모두 된 날부터 센다 ② 구축은 한 번에 한 곳 ③ 그 기간 작업방 하나가 이 일만 한다(일반 서비스 개발이 그만큼 늦어진다) ④ 운영 배포 전환은 첫 설치 뒤, 첫 정기 업데이트 전에 한다.
- **12주는 «3개월» 에 닿는다.** 폐쇄망을 10주 안으로 줄이려면 두 번째 작업방(별도 worktree)을 같이 돌려야 한다 — 의뢰가 폐쇄망이면 그때 정한다.
- 아직 증명 안 된 두 가지(빈 DB 에서 처음부터 서는가 · 묶음 안에서 PDF 와 회의 기록이 도는가)가 이 숫자의 위험이다. D-3 이 첫째를 오늘 잰다. **D-3 결과가 «못 선다» 이고 고칠 것이 5건을 넘으면 8·10·12 를 10·12·14 로 고쳐 보낸다.**

### Irene 이 보내기 전 정할 것 — 권고값(답이 없으면 이대로 나간다)
| 정할 것 | 권고값 |
|---|---|
| 파트너 몫 표준안 | 설치비 30% · 연 사용권 20% · 연 유지보수 40%(1차 지원 담당 시) |
| 연 유지보수 비율(내부 기준 — 문서에는 «일정 비율») | 연 사용권의 20% |
| 계약 당사자 | 고객 구매 절차에 맞춤. 누가 계약하든 사용권 조건은 irene&company 것을 붙인다 |
| 소개서에 넣을 연락처 | 지금 소개자료와 같은 대표 메일·전화(플랫폼 설정값) |
| 파일 이름 | `PlanQ-회사전용설치-소개서-2026-12.pdf` · `PlanQ-파트너제안서-2026-12.pdf` |

### PDF 만드는 법(구현 방에게)
- 새 파일 `dev-backend/services/enterpriseKit/template.js`(문구는 이 파일 B 장 그대로) + `scripts/build-enterprise-kit.js [--partner]`. `pdfService.renderPdfFromHtml` 가로 A4, 글꼴 굵기 400·700. `services/brochure/template.js` 의 CSS(쪽·제목·카드·표·발자국)를 그대로 가져다 쓴다 — 기존 소개자료 파일은 고치지 않는다.
- 내놓는 곳: `logs/enterprise-kit/`(빌드 폴더·공개 주소 밖). 서버 시작·자정 작업에 걸지 않는다(손으로 만들 때만).
- 쪽이 넘치면 실패로 본다(쪽 수 = 10 또는 13).

---

## B. PDF 원고 전문

공통 — 발자국(모든 쪽 아래): 「PlanQ 회사 전용 설치 소개서 · irene&company」 · 오른쪽 `planq.kr/enterprise` · 쪽 번호. 그림 아래 작은 글: 「실제 화면입니다」.
표기 — «인터넷형» = 서버에서 인터넷이 되는 설치, «폐쇄망형» = 인터넷이 안 되는 설치. 2쪽에서 한 번 풀어 쓴다.

### 1쪽 — 표지
- 꼬리표: 회사 전용 설치
- 제목: 우리 회사 서버에 두는 PlanQ
- 부제: 대화, 업무, 문서, 일정, 고객, 청구까지. 귀사만 쓰는 PlanQ를 귀사 서버에 설치해 드립니다.
- 아래 왼쪽: 2026년 12월 · irene&company · planq.kr/enterprise
- 그림: `shot-dashboard-ko.webp`
- 배치: 기존 소개자료 표지와 같은 모양(짙은 청록 바탕, 오른쪽에 화면 그림이 쪽 밖으로 걸침).

### 2쪽 — 이런 회사에 맞습니다
- 부제: 자료를 밖에 둘 수 없거나, 회사 기준에 맞춰야 할 때.
- 카드 3개
  - **자료를 회사 안에 두어야 할 때** — 보안 규정이나 거래처 조건 때문에 외부 서비스에 자료를 올리기 어렵다면, 자료를 귀사 서버에 저장합니다.
  - **회사 환경에 맞춰야 할 때** — 로그인 방식, 메일 서버, 접속 범위는 회사마다 다릅니다. 설치할 때 귀사 조건에 맞춥니다.
  - **인터넷이 막힌 곳에서 써야 할 때** — 인터넷이 연결되지 않는 사내망에도 설치합니다. 이때 쓸 수 없는 기능은 5쪽에 적었습니다.
- 아래 띠: 설치 방식은 둘입니다. 서버에서 인터넷이 되면 **인터넷형**, 안 되면 **폐쇄망형**. 제품은 같고, 켜지는 기능이 다릅니다.
- 그림: 없음.
- 배치: 카드 3개 가로 나란히, 아래 짙은 띠 한 줄.

### 3쪽 — 흩어진 일을 한 곳에서
- 부제: 메신저, 업무 도구, 문서, 달력, 고객 장부를 따로 쓰지 않습니다.
- 본문(목록)
  - **대화** — 팀과 고객이 프로젝트별 대화방에서 이야기합니다. 대화에서 나온 요청을 바로 업무로 만듭니다.
  - **업무** — 담당자, 마감, 확인받을 사람을 정하고 진행 상황을 한 화면에서 봅니다.
  - **문서와 파일** — 견적서, 계약서, 회의록을 만들고 서명을 받습니다. 파일은 프로젝트별로 모입니다.
  - **일정** — 회사·프로젝트·개인 일정을 한 달력에서 봅니다.
  - **고객과 청구** — 상담 기록, 고객 정보, 견적과 청구서를 고객별로 이어서 관리합니다.
  - **근태와 휴가** — 출퇴근과 휴가 신청·승인을 같은 곳에서 처리합니다.
- 그림: `shot-talk-ko.webp`(크게) + `shot-tasks-ko.webp`(겹쳐 작게)
- 배치: 왼쪽 목록(폭 100mm), 오른쪽 그림 둘 겹침. 기존 소개자료 4쪽과 같은 배치.

### 4쪽 — 귀사 조건에 맞춰 넣습니다
- 부제: 아래 항목은 설치할 때 귀사 기준에 맞춰 넣는 것입니다. 상담에서 필요한 것을 고르면 범위와 일정에 넣습니다.
- 카드 6개
  - **회사 계정으로 로그인** — 지금 쓰는 회사 계정(마이크로소프트, 구글 등 표준 방식을 지원하는 계정)으로 로그인하도록 연결합니다. 퇴사자는 회사 계정을 끄면 다음 로그인부터 막힙니다.
  - **2단계 인증** — 회사 계정 로그인을 쓰면 귀사 인증 방식을 그대로 따릅니다. 따로 필요하면 설치 범위에 넣습니다.
  - **회사 메일 서버** — 초대와 알림이 귀사 메일 주소로 나가도록 연결합니다. 업무 메일도 귀사 메일 서버에 연결해 PlanQ 안에서 주고받습니다.
  - **저장소와 백업** — 첨부 파일과 백업을 둘 곳을 귀사 기준에 맞춥니다. 복구 절차서를 드리고 복구 연습을 함께 합니다.
  - **휴대폰과 PC** — 기본은 웹 접속입니다(PC, 휴대폰 브라우저). 스토어 앱과 윈도우·맥 앱을 귀사 서버에 연결하는 것은 설치 범위에 넣어 진행합니다.
  - **회사 이름과 주소** — 귀사 로고와 접속 주소로 엽니다.
- 아래 작은 글: 위 항목은 지금 planq.kr 서비스에 들어 있는 기능이 아니라, 귀사 설치를 만들 때 넣는 항목입니다. 넣기로 한 것은 견적서에 적고 그대로 만듭니다.
- 그림: 없음.
- 배치: 카드 3×2. 아래 작은 글은 회색 한 단.

### 5쪽 — 인터넷형과 폐쇄망형
- 부제: 같은 제품입니다. 인터넷이 없으면 바깥 서비스가 필요한 기능만 꺼집니다.
- 표(3칸: 기능 / 인터넷형 / 폐쇄망형)

| 기능 | 인터넷형 | 폐쇄망형 |
|---|---|---|
| 대화, 업무, 프로젝트 | 됩니다 | 됩니다 |
| 문서, 파일, 일정 | 됩니다 | 됩니다 |
| 고객 관리, 견적·청구서 | 됩니다 | 됩니다 |
| 근태, 휴가 | 됩니다 | 됩니다 |
| 회사 메일 서버 연결 | 됩니다 | 됩니다(사내 메일 서버) |
| 화면 안 알림(PlanQ를 열어 둔 동안) | 됩니다 | 됩니다 |
| 휴대폰 알림(앱을 닫아 둔 동안) | 됩니다 | 꺼집니다 |
| 회사 밖 메일 주고받기 | 됩니다 | 꺼집니다 |
| AI 비서 Cue, 번역·요약 | 됩니다 | 꺼집니다 |
| 회의 받아쓰기 | 됩니다 | 꺼집니다(회의 메모와 문서는 됩니다) |
| 구글 캘린더·드라이브 연결 | 설치할 때 연결합니다 | 꺼집니다 |
| 업데이트 | 약속한 시간에 원격으로, 월 1회 | 파일로 들여와 적용, 분기 1회 |

- 표 아래 글 두 줄
  - AI 비서와 회의 받아쓰기는 바깥 AI 서비스에 연결해 동작합니다. 폐쇄망형에는 AI 모델을 따로 넣어 드리지 않습니다.
  - 꺼진 기능은 화면에서 단추가 보이지 않거나, 왜 쓸 수 없는지 안내가 나옵니다.
- 그림: 없음.
- 배치: 표가 쪽 폭 전체. 기존 소개자료 비교표와 같은 모양(가운데 칸 회색, 오른쪽 칸 연한 청록 대신 두 칸 모두 흰 바탕에 «됩니다» 는 청록 굵게, «꺼집니다» 는 회색).

### 6쪽 — 보안과 심사 증빙
- 부제: 자료는 귀사 서버에 있습니다. 귀사 보안 심사에 필요한 자료를 드립니다.
- 왼쪽 카드 「제품에 들어 있는 것」(목록)
  - 모든 접속은 암호화된 연결(HTTPS)로 이루어집니다.
  - 비밀번호는 원문 없이 저장하고, 메일 비밀번호와 계좌 같은 민감한 값은 암호화해 저장합니다.
  - 문서·파일·업무마다 공개 범위와 보안 등급을 정합니다. 고객은 자기에게 연결된 것만 봅니다.
  - 누가 무엇을 바꿨는지 활동 기록에 남고, 관리자가 설정 화면에서 봅니다.
  - 관리자는 회사 자료를 ZIP 파일 하나로 내려받습니다. 업무·대화·고객·청구 기록은 엑셀에서 열리는 파일로 들어 있습니다.
- 가운데 카드 「설치할 때 드리는 증빙」(목록)
  - 시스템 구성도와 자료가 저장되는 위치
  - 서버 밖으로 나가는 통신 목록(인터넷형)
  - 암호화하는 항목과 방식
  - 권한 구조와 활동 기록 항목
  - 백업·복구 절차서와 복구 연습 기록
  - PlanQ 직원이 귀사 서버에 접속하는 규칙과 접속 기록
- 오른쪽 카드(회색) 「분명히 해 둘 것」
  - PlanQ는 ISMS 같은 외부 보안 인증을 갖고 있지 않습니다. 인증은 귀사가 받는 것이고, 저희는 그 심사에 필요한 증빙을 드립니다.
  - PlanQ 직원은 귀사가 허락한 경우에만, 정해진 사람이 자기 계정으로 접속합니다. 접속하지 않는 방식도 고를 수 있습니다(8쪽).
  - 활동 기록을 기간으로 내려받는 기능은 설치 범위에 넣어 만듭니다.
- 그림: 없음.
- 배치: 카드 3개 가로. 오른쪽 카드만 회색 바탕.

### 7쪽 — 도입 과정과 기간
- 부제: 상담에서 사용 시작까지. 계약 뒤 8주가 기준입니다.
- 가로 단계 5칸
  1. **상담** — 인원, 지금 환경, 꼭 필요한 조건을 듣습니다. (계약 전)
  2. **범위와 견적** — 넣을 항목을 정하고 비용과 날짜를 견적서에 적습니다. (계약 전)
  3. **구축** — 귀사 조건을 넣어 시험 서버에서 끝까지 확인합니다. (1~6주)
  4. **설치** — 귀사 서버에 설치하고 귀사 담당자와 함께 확인합니다. (7주)
  5. **교육과 시작** — 관리자 교육을 하고 사용을 시작합니다. (8주)
- 아래 왼쪽 카드 「기간」
  - 인터넷형 기본 구성: 계약 뒤 **8주 안**에 설치하고 사용을 시작합니다.
  - 회사 계정 로그인을 함께 넣으면 **10주 안**.
  - 폐쇄망형은 **12주 안**.
  - 스토어 앱 연결은 설치 뒤 이어서 진행합니다. 개발 약 4주에 애플·구글 심사 기간이 더해지며, 심사 기간은 저희가 정할 수 없습니다.
  - 기간은 계약, 사전 질문 답, 서버 접속 준비가 모두 된 날부터 셉니다. 확정 날짜는 견적서에 적습니다.
- 아래 오른쪽 카드 「귀사가 준비할 것」
  - 서버(가상 서버 가능)와 접속 주소. 사양은 인원에 맞춰 견적서에 적어 드립니다.
  - 함께 확인할 담당자 한 분
  - 회사 계정 로그인, 메일 서버 연결에 필요한 설정 값
  - 서버가 없다면 귀사 명의 클라우드에 마련하는 것을 도와드립니다.
- 그림: 없음.
- 배치: 위에 단계 5칸(기존 소개자료 3쪽 흐름 모양, 마지막 칸 짙게), 아래 카드 2개.

### 8쪽 — 지원
- 부제: 설치한 뒤에도 업데이트와 지원을 이어 갑니다.
- 표(2칸)

| 항목 | 약속 |
|---|---|
| 접수 | 24시간 받습니다(접수 창구와 전화). |
| 중대 장애 | 접수 뒤 1시간 안에 담당자가 첫 응답을 드립니다. 중대 장애는 전체가 접속하지 못하거나 자료가 손상될 위험이 있는 경우입니다. |
| 일반 문의 | 다음 영업일까지 답합니다. |
| 정기 업데이트 | 인터넷형 월 1회, 폐쇄망형 분기 1회. 날짜는 미리 정합니다. |
| 보안 수정 | 알게 된 뒤 10영업일 안에 수정본을 드립니다. |
| 복구 연습 | 한 해에 한 번 함께 합니다. |
| 교육 | 관리자 교육 1회와 안내서. 사용자 교육은 따로 정합니다. |

- 아래 왼쪽 글(작게)
  - 첫 응답은 담당자가 접수를 확인하고 원인 확인을 시작했다고 알리는 것입니다. 복구에 걸리는 시간을 약속하는 것은 아닙니다.
  - 24시간 중대 장애 응답은 1차 지원 창구(파트너사 또는 계약서에 적은 당번)가 맡고, PlanQ 기술팀이 이어받습니다.
  - 가동률을 수치로 보장하지는 않습니다. 서버와 네트워크가 귀사 환경에 있기 때문입니다.
- 아래 오른쪽 카드 「관리 방식은 귀사가 고릅니다」
  - **PlanQ가 접속해 관리** — 약속한 시간에 업데이트하고, 문제가 생기면 직접 확인합니다. 가장 빠릅니다.
  - **귀사가 직접 운영** — 운영 안내서와 담당자 교육을 드립니다. 문제가 생기면 진단 자료를 받아 확인하므로 시간이 더 걸립니다.
- 그림: 없음.
- 배치: 표가 위쪽 전체, 아래 2단.

### 9쪽 — 비용 구조
- 부제: 세 가지로 이루어집니다. 금액은 인원과 범위를 정한 뒤 견적서로 드립니다.
- 카드 3개
  - **설치비 (한 번)** — 귀사 조건을 넣어 구축하고 설치하고 교육하는 비용입니다. 회사 계정 로그인, 폐쇄망, 스토어 앱처럼 넣는 항목에 따라 달라집니다.
  - **연 사용권 (해마다)** — 쓰는 인원 구간에 따라 정합니다. 한 해 단위로 갱신합니다.
  - **연 유지보수 (해마다)** — 정기 업데이트, 보안 수정, 지원을 포함합니다. 연 사용권의 일정 비율로 정합니다.
- 아래 표 「금액이 달라지는 것」

| 달라지는 것 | 어떻게 |
|---|---|
| 인원 | 50명 이하, 51~100명, 101~300명, 301명 이상 구간 |
| 설치 방식 | 폐쇄망형, 귀사 직접 운영은 추가 견적 |
| 넣는 항목 | 회사 계정 로그인, 스토어 앱, 윈도우·맥 앱 연결 등 |
| 지원 | 24시간 중대 장애 응답을 넣는지 |

- 아래 글: 금액은 협의합니다. 견적서에는 범위, 금액, 날짜를 함께 적습니다.
- 그림: 없음.
- 배치: 카드 3개 위, 표 아래.

### 10쪽 — 다음 단계
- 부제: 인원과 꼭 필요한 조건을 알려 주시면 범위부터 정리해 드립니다.
- 왼쪽 「먼저 알려 주실 것」(네모 칸 목록 — 인쇄해 적을 수 있게)
  - 쓸 인원
  - 서버에서 인터넷이 되는지
  - PlanQ가 서버에 접속해 관리해도 되는지
  - 회사 계정 로그인이 필요한지, 어떤 계정을 쓰는지
  - 휴대폰 앱이 필요한지
  - 통과해야 하는 보안 심사가 있는지
  - 쓰기 시작하려는 때
- 오른쪽 짙은 카드 「진행」
  1. 상담 신청 — planq.kr/enterprise
  2. 범위와 견적
  3. 계약
  4. 구축, 설치, 교육
  - 아래: 먼저 써 보고 싶다면 planq.kr 에서 일반 서비스로 바로 시작할 수 있습니다.
  - 연락처: (대표 메일) · (대표 전화) · irene&company
- 그림: `shot-docs-ko.webp`(선택 — 자리가 남으면 왼쪽 아래 작게. 넘치면 뺀다)
- 배치: 기존 소개자료 마지막 쪽과 같은 2단(오른쪽 짙은 카드, QR 은 planq.kr/enterprise).

---
아래 3쪽은 「파트너 제안서」에만 붙는다. 발자국 글: 「PlanQ 파트너 제안서 · irene&company」.

### P1쪽 — 함께하는 방식
- 부제: 고객 가까이의 일은 파트너가, 제품과 기술은 PlanQ가 맡습니다.
- 표(3칸)

| 단계 | 파트너 | PlanQ (irene&company) |
|---|---|---|
| 고객 찾기와 상담 | 고객을 만나고 요구 조건을 정리합니다 | 소개서, 시연, 기술 질문 답변을 지원합니다 |
| 범위와 견적 | 고객과 범위를 맞춥니다 | 범위별 견적과 날짜를 드립니다 |
| 구축과 설치 | 고객 쪽 준비(서버, 담당자, 설정 값)를 챙깁니다 | 구축, 설치, 확인을 합니다 |
| 교육 | 사용자 교육을 합니다 | 관리자 교육과 안내서를 드립니다 |
| 지원 | 1차 지원 — 사용자 문의를 받고, 장애 접수 뒤 첫 응답을 합니다 | 2차 지원 — 원인을 찾고 고치고, 업데이트와 보안 수정을 합니다 |

- 아래 띠: 고객마다 제품을 따로 고치지 않습니다. 모든 고객이 같은 제품을 쓰고, 차이는 설정으로만 둡니다. 그래야 업데이트가 끊기지 않습니다.
- 배치: 표 전체 폭, 아래 띠.

### P2쪽 — 파트너 몫 (표준안)
- 부제: 첫 계약에서 함께 조정합니다. 아래는 저희가 드리는 표준안입니다.
- 표

| 항목 | 파트너 몫 | 조건 |
|---|---|---|
| 설치비 (한 번) | 30% | 요구 조건 정리, 고객 쪽 준비, 사용자 교육을 맡을 때 |
| 연 사용권 (해마다) | 20% | 계약이 이어지는 동안 |
| 연 유지보수 (해마다) | 40% | 1차 지원을 맡을 때. 맡지 않으면 해당 없음 |

- 아래 글
  - 금액은 고객마다 견적으로 정하고, 몫은 받은 금액에 위 비율을 곱합니다.
  - 24시간 중대 장애 응답을 계약에 넣으면 1차 당번은 파트너가 섭니다. 이 경우의 몫은 따로 정합니다.
  - 계약은 고객 구매 절차에 맞춰 파트너 또는 irene&company 가 맺습니다. 어느 쪽이든 사용권 조건은 같은 것을 붙입니다.
- 배치: 표 위, 글 아래. 숫자는 크게(굵게).

### P3쪽 — 시작하는 순서
- 부제: 후보 고객이 있으면 바로 시작합니다.
- 왼쪽 「순서」
  1. 후보 고객을 알려 주십시오 — 업종, 인원, 꼭 필요한 조건.
  2. 함께 상담하고 범위를 정합니다.
  3. 견적과 날짜를 드립니다.
  4. 계약 뒤 구축을 시작합니다.
- 오른쪽 「서로 지킬 것」
  - PlanQ: 견적서에 적은 범위와 날짜를 지킵니다. 넣지 못하는 것은 넣는다고 하지 않습니다.
  - 파트너: 이 소개서에 없는 기능, 기간, 지원 조건을 고객에게 약속하기 전에 먼저 확인해 주십시오.
  - 함께: 구축은 한 번에 한 곳씩 진행합니다. 겹치면 순서를 미리 정합니다.
- 아래: 연락처 — (대표 메일) · (대표 전화) · irene&company
- 배치: 2단 + 아래 연락처 띠.

---

## C. 랜딩 `/enterprise` 에 더할 원고 (ko·en)

넣는 자리(위에서 아래): 지금 «회사 조건에 맞춰 구축합니다» 묶음 **다음** 에 ① 기능표, 지금 «이렇게 진행합니다» 5단계 **바로 아래(같은 묶음 안)** 에 ② 기간·준비물, 맨 아래 상담 띠 **앞** 에 ③ 자주 묻는 질문. 지금 있는 묶음은 순서를 바꾸지 않는다.
키는 전부 `landing.json` 의 `enterprisePage` 아래. 화면: `TABLE_ROWS`·`FAQ_KEYS` 배열로 돌리고, 질문 모양은 요금 페이지의 `FaqItem/FaqQ/FaqA` 를 공용 부품으로 옮겨 같이 쓴다(새로 만들지 않는다). 표는 640px 아래에서 행마다 «기능 / 인터넷형 / 폐쇄망형» 세 줄 카드로 바꾼다(가로 스크롤 금지).
상태 값은 셋뿐: `on` 됩니다 · `off` 꺼집니다 · `build` 구축할 때 넣습니다.

### C-1. 기능표 — `enterprisePage.table`

```json
"table": {
  "title": "인터넷이 될 때와 안 될 때",
  "sub": "같은 제품입니다. 서버에서 인터넷이 안 되면 바깥 서비스가 필요한 기능만 꺼집니다.",
  "colFeature": "기능",
  "colOnline": "인터넷형",
  "colClosed": "폐쇄망형",
  "onlineHint": "서버에서 인터넷이 됩니다",
  "closedHint": "인터넷이 안 되는 사내망",
  "state": { "on": "됩니다", "off": "꺼집니다", "build": "구축할 때 넣습니다" },
  "rows": {
    "work":     { "name": "대화 · 업무 · 프로젝트", "online": "on", "closed": "on", "note": "대화에서 나온 요청을 업무로 만들고 담당자와 마감을 정합니다." },
    "docs":     { "name": "문서 · 파일 · 일정", "online": "on", "closed": "on", "note": "견적서·계약서·회의록, 프로젝트별 파일, 회사 달력." },
    "crm":      { "name": "고객 관리 · 견적 · 청구서", "online": "on", "closed": "on", "note": "상담 기록과 견적, 청구서를 고객별로 이어서 봅니다." },
    "hr":       { "name": "근태 · 휴가", "online": "on", "closed": "on", "note": "출퇴근 기록과 휴가 신청·승인." },
    "mail":     { "name": "회사 메일 서버 연결", "online": "on", "closed": "on", "note": "폐쇄망형은 사내 메일 서버에 연결합니다." },
    "inapp":    { "name": "화면 안 알림", "online": "on", "closed": "on", "note": "PlanQ를 열어 둔 동안 바로 알려 줍니다." },
    "push":     { "name": "휴대폰 알림", "online": "on", "closed": "off", "note": "앱을 닫아 둔 동안 오는 알림은 인터넷이 필요합니다." },
    "extmail":  { "name": "회사 밖 메일 주고받기", "online": "on", "closed": "off", "note": "폐쇄망형은 사내 메일만 주고받습니다." },
    "ai":       { "name": "AI 비서 Cue · 번역 · 요약", "online": "on", "closed": "off", "note": "바깥 AI 서비스에 연결해 동작합니다. AI 모델을 따로 넣어 드리지 않습니다." },
    "stt":      { "name": "회의 받아쓰기", "online": "on", "closed": "off", "note": "폐쇄망형에서도 회의 메모와 문서는 됩니다." },
    "google":   { "name": "구글 캘린더 · 드라이브 연결", "online": "build", "closed": "off", "note": "귀사 구글 계정 설정으로 연결합니다." },
    "sso":      { "name": "회사 계정 로그인 · 2단계 인증", "online": "build", "closed": "build", "note": "귀사 계정 체계에 맞춰 연결합니다." },
    "apps":     { "name": "스토어 앱 · 윈도우·맥 앱", "online": "build", "closed": "build", "note": "기본은 웹 접속입니다. 앱 연결은 범위에 넣어 진행합니다." },
    "update":   { "name": "업데이트", "online": "on", "closed": "on", "note": "인터넷형은 원격으로 월 1회, 폐쇄망형은 파일로 들여와 분기 1회." }
  },
  "foot": "꺼진 기능은 화면에서 단추가 보이지 않거나, 왜 쓸 수 없는지 안내가 나옵니다."
}
```

```json
"table": {
  "title": "With and without internet access",
  "sub": "It is the same product. Without internet on the server, only the features that need an outside service are turned off.",
  "colFeature": "Feature",
  "colOnline": "Connected",
  "colClosed": "Closed network",
  "onlineHint": "The server can reach the internet",
  "closedHint": "An internal network with no internet",
  "state": { "on": "Available", "off": "Turned off", "build": "Added during setup" },
  "rows": {
    "work":     { "name": "Chat · Tasks · Projects", "online": "on", "closed": "on", "note": "Turn requests from chat into tasks with an owner and a due date." },
    "docs":     { "name": "Documents · Files · Calendar", "online": "on", "closed": "on", "note": "Quotes, contracts and meeting notes, files by project, a company calendar." },
    "crm":      { "name": "Clients · Quotes · Invoices", "online": "on", "closed": "on", "note": "Consultation history, quotes and invoices, kept per client." },
    "hr":       { "name": "Attendance · Leave", "online": "on", "closed": "on", "note": "Clock-in records and leave requests with approval." },
    "mail":     { "name": "Your mail server", "online": "on", "closed": "on", "note": "On a closed network we connect to your internal mail server." },
    "inapp":    { "name": "In-app notifications", "online": "on", "closed": "on", "note": "You are notified right away while PlanQ is open." },
    "push":     { "name": "Phone notifications", "online": "on", "closed": "off", "note": "Notifications that arrive while the app is closed need the internet." },
    "extmail":  { "name": "Mail outside the company", "online": "on", "closed": "off", "note": "On a closed network, mail stays inside the company." },
    "ai":       { "name": "Cue AI assistant · Translation · Summaries", "online": "on", "closed": "off", "note": "These run on outside AI services. We do not supply a separate AI model." },
    "stt":      { "name": "Meeting transcription", "online": "on", "closed": "off", "note": "Meeting memos and documents still work on a closed network." },
    "google":   { "name": "Google Calendar · Drive", "online": "build", "closed": "off", "note": "Connected through your own Google account settings." },
    "sso":      { "name": "Company sign-in · Two-step verification", "online": "build", "closed": "build", "note": "Connected to your company's account system." },
    "apps":     { "name": "Store apps · Windows and Mac apps", "online": "build", "closed": "build", "note": "Web access comes first. App connection is added to the scope." },
    "update":   { "name": "Updates", "online": "on", "closed": "on", "note": "Connected: remotely, once a month. Closed network: delivered as a file, once a quarter." }
  },
  "foot": "A feature that is turned off either hides its button or tells you why it is unavailable."
}
```

### C-2. 도입 과정에 더할 것 — `enterprisePage.timeline` · `enterprisePage.prepare`
지금 5단계(상담·범위 정하기·견적과 일정·구축·교육과 운영)는 그대로 둔다. 그 아래에 «얼마나 걸리나» 와 «회사가 준비할 것» 두 칸만 더한다.

```json
"timeline": {
  "title": "기간",
  "base": { "name": "인터넷형 기본 구성", "value": "계약 뒤 8주 안" },
  "sso": { "name": "회사 계정 로그인 포함", "value": "10주 안" },
  "closed": { "name": "폐쇄망형", "value": "12주 안" },
  "app": { "name": "스토어 앱 연결", "value": "설치 뒤 이어서" },
  "note": "계약, 사전 질문 답, 서버 접속 준비가 모두 된 날부터 셉니다. 스토어 앱은 개발 약 4주에 애플·구글 심사 기간이 더해집니다. 확정 날짜는 견적서에 적습니다."
},
"prepare": {
  "title": "회사가 준비할 것",
  "server": "서버(가상 서버 가능)와 접속 주소",
  "person": "함께 확인할 담당자 한 분",
  "values": "회사 계정 로그인, 메일 서버 연결에 필요한 설정 값",
  "none": "서버가 없다면 회사 명의 클라우드에 마련하는 것을 도와드립니다."
}
```

```json
"timeline": {
  "title": "Timeline",
  "base": { "name": "Connected, standard setup", "value": "Within 8 weeks of signing" },
  "sso": { "name": "With company sign-in", "value": "Within 10 weeks" },
  "closed": { "name": "Closed network", "value": "Within 12 weeks" },
  "app": { "name": "Store app connection", "value": "After installation" },
  "note": "The clock starts when the contract, your answers to our setup questions and server access are all in place. Store apps take about 4 weeks of work plus Apple and Google review. The confirmed dates go in your quote."
},
"prepare": {
  "title": "What you prepare",
  "server": "A server (a virtual server is fine) and a web address",
  "person": "One person on your side to check things with us",
  "values": "The settings needed to connect company sign-in and your mail server",
  "none": "If you have no server, we help you set one up in a cloud account under your company's name."
}
```

### C-3. 자주 묻는 질문 — `enterprisePage.faq` (9개)

```json
"faq": {
  "eyebrow": "FAQ",
  "title": "자주 묻는 질문",
  "items": {
    "period": { "q": "설치까지 얼마나 걸리나요?", "a": "서버에서 인터넷이 되는 기본 구성은 계약 뒤 8주 안에 설치하고 사용을 시작합니다. 회사 계정 로그인을 함께 넣으면 10주, 폐쇄망은 12주 안입니다. 확정 날짜는 범위를 정한 뒤 견적서에 적습니다." },
    "price": { "q": "비용은 어떻게 정해지나요?", "a": "설치비(한 번), 연 사용권(인원 구간), 연 유지보수(사용권의 일정 비율) 세 가지입니다. 금액은 인원과 넣을 항목을 정한 뒤 견적서로 드립니다." },
    "cert": { "q": "보안 인증이 있나요?", "a": "PlanQ는 ISMS 같은 외부 보안 인증을 갖고 있지 않습니다. 인증은 회사가 받는 것이고, 저희는 그 심사에 필요한 증빙(구성도, 밖으로 나가는 통신 목록, 암호화 항목, 백업·복구 절차와 연습 기록 등)을 드립니다." },
    "sso": { "q": "회사 계정으로 로그인할 수 있나요?", "a": "구축할 때 회사 계정 체계에 연결합니다. 마이크로소프트·구글처럼 표준 방식을 지원하는 계정이면 됩니다. 2단계 인증은 회사 계정의 인증을 그대로 따르고, 따로 필요하면 범위에 넣습니다." },
    "closed": { "q": "인터넷이 안 되는 곳에서는 무엇을 못 쓰나요?", "a": "AI 비서 Cue, 번역·요약, 회의 받아쓰기, 휴대폰 알림, 회사 밖 메일이 꺼집니다. 대화·업무·문서·일정·고객·청구·사내 메일 연결과 화면 안 알림은 그대로 씁니다. AI 모델을 따로 넣어 드리지는 않습니다." },
    "app": { "q": "휴대폰 앱으로 쓸 수 있나요?", "a": "기본은 웹 접속이고 휴대폰 브라우저에서 홈 화면에 추가해 씁니다. 스토어 앱을 회사 서버에 연결하는 것은 범위에 넣어 설치 뒤 이어서 진행합니다. 애플·구글 심사 기간이 더해집니다." },
    "support": { "q": "장애가 나면 어떻게 하나요?", "a": "접수는 24시간 받습니다. 전체가 접속하지 못하는 중대 장애는 접수 뒤 1시간 안에 담당자가 첫 응답을 드리고, 일반 문의는 다음 영업일까지 답합니다. 24시간 응답은 지원 계약에 넣은 경우에 1차 지원 창구가 맡습니다. 가동률을 수치로 보장하지는 않습니다." },
    "access": { "q": "PlanQ 직원이 우리 자료를 볼 수 있나요?", "a": "회사가 허락한 경우에만, 정해진 사람이 자기 계정으로 접속하고 접속 기록을 남깁니다. PlanQ가 접속하지 않고 회사 담당자가 직접 운영하는 방식도 고를 수 있습니다." },
    "trial": { "q": "계약 전에 먼저 써 볼 수 있나요?", "a": "planq.kr 일반 서비스로 바로 써 볼 수 있습니다. 일반 서비스에서 쓰던 자료를 회사 서버로 그대로 옮기는 기능은 아직 없어, 옮길 범위는 상담에서 정합니다." }
  }
}
```

```json
"faq": {
  "eyebrow": "FAQ",
  "title": "Frequently asked questions",
  "items": {
    "period": { "q": "How long does it take?", "a": "For a standard setup on a server with internet access, we install it and you start using it within 8 weeks of signing. With company sign-in it is within 10 weeks, and on a closed network within 12. The confirmed dates go in your quote once the scope is set." },
    "price": { "q": "How is the cost set?", "a": "There are three parts: a one-time setup fee, a yearly licence by number of people, and yearly maintenance as a share of the licence. You get the amounts in a quote once we know your team size and what to include." },
    "cert": { "q": "Do you hold a security certification?", "a": "PlanQ does not hold an external security certification such as ISMS. Certification is something your company obtains, and we provide the evidence your audit needs: a system diagram, a list of outbound connections, what is encrypted, and backup and recovery procedures with drill records." },
    "sso": { "q": "Can people sign in with their company account?", "a": "We connect it to your account system during setup. Any account that supports the standard method, such as Microsoft or Google, will work. Two-step verification follows your company account, and we add it separately if you need it." },
    "closed": { "q": "What is unavailable without internet?", "a": "The Cue AI assistant, translation and summaries, meeting transcription, phone notifications and mail outside the company are turned off. Chat, tasks, documents, calendar, clients, invoices, your internal mail server and in-app notifications all work. We do not supply a separate AI model." },
    "app": { "q": "Can we use it as a phone app?", "a": "Web access comes first: add it to the home screen from your phone's browser. Connecting the store apps to your server is added to the scope and done after installation, and Apple and Google review time is added." },
    "support": { "q": "What happens when something breaks?", "a": "We take reports around the clock. For a critical outage, where no one can sign in, a person responds within 1 hour of the report. General questions are answered by the next business day. Round-the-clock response applies when it is part of your support contract and is handled by the first-line support desk. We do not guarantee an uptime percentage." },
    "access": { "q": "Can PlanQ staff see our data?", "a": "Only when you allow it. Named people connect with their own accounts and every connection is logged. You can also choose to run it yourself with no access from PlanQ." },
    "trial": { "q": "Can we try it before signing?", "a": "You can start right away on the standard service at planq.kr. There is no tool yet that moves data from the standard service to your own server as it is, so we agree on what to move when we talk." }
  }
}
```

### C-4. 지금 문장 중 고칠 것

| 키 | 지금 | 고친 문장 (ko / en) | 이유 |
|---|---|---|---|
| `enterprisePage.base.update` | 정기 업데이트와 평일 기술 지원 / Regular updates and weekday technical support | **정기 업데이트와 기술 지원(접수는 24시간)** / **Regular updates and technical support (reports taken around the clock)** | 24시간 접수를 하기로 정했다. «평일» 이 질문·답과 어긋난다 |
| `enterprisePage.build.ai.lead` | AI를 쓸지, 회사 계정이나 사내 AI로 연결할지 정합니다. / Decide whether to use AI, and whether to connect your own account or in-house AI. | **서버에서 인터넷이 되면 AI 비서와 회의 받아쓰기를 씁니다. 어느 계정으로 연결할지 상담에서 정합니다.** / **With internet on the server you can use the AI assistant and meeting transcription. We agree on which account to connect when we talk.** | 폐쇄망에서는 AI 가 꺼지고 자체 모델을 주지 않는다. «사내 AI 연결» 은 지금 약속하지 않는다 |
| `enterprisePage.choice.internet.no` | 인터넷 없이 설치하고 업데이트하는 방법을 따로 설계합니다. / We design a separate way to install and update without internet. | **인터넷 없이 설치하고 업데이트합니다. AI와 회의 받아쓰기, 휴대폰 알림은 꺼집니다.** / **We install and update without internet. AI, meeting transcription and phone notifications are turned off.** | 꺼지는 것을 첫 화면에서 알린다(표와 같은 말) |
| `enterprisePage.steps.quote.lead` | 정한 범위로 비용과 구축 기간을 알려 드립니다. / You get the cost and timeline for the agreed scope. | **정한 범위로 비용과 날짜를 견적서에 적어 드립니다.** / **You get a quote with the cost and dates for the agreed scope.** | 아래 «기간» 칸과 같은 말 |
| `securityPage.notYet.lead` | 2단계 인증(2FA)·SSO(회사 계정 통합 로그인)와 ISMS 같은 외부 보안 인증은 아직 없습니다. 도입에 꼭 필요한 조건이 있다면 알려 주세요. | **2단계 인증(2FA)·SSO(회사 계정 통합 로그인)와 ISMS 같은 외부 보안 인증은 아직 없습니다. 회사 전용 서버에 설치하는 경우에는 2단계 인증과 회사 계정 로그인을 구축할 때 넣습니다. 도입에 꼭 필요한 조건이 있다면 알려 주세요.** / **Two-factor authentication (2FA), SSO and external certifications such as ISMS are not in place yet. For a setup on your own server, we add two-factor authentication and company sign-in during the build. If one of these is a must for you, let us know.** | 두 페이지를 같이 읽어도 어긋나지 않게. 인증(ISMS)은 어느 쪽에서도 «없다» 그대로 |
| `EnterprisePage.tsx` 머리 주석 둘째 ★ | 가격·납기 숫자, 가동률·24시간, 외부 보안 인증은 쓰지 않는다 | **가격 금액·가동률 수치·외부 보안 인증 보유는 쓰지 않는다. 기간 숫자와 «24시간 접수·1시간 첫 응답» 은 조건 문장과 함께만 쓴다(정본 `docs/ENTERPRISE_SALES_KIT.md` A장).** | A-8 |

소개자료(12쪽 공개 PDF)는 `securityPage.notYet.lead` 를 그대로 가져다 쓴다 — 문장이 길어지므로 10쪽이 넘치지 않는지 `node scripts/check-brochure.js --build` 로 확인한다.

---

## D. 지금 서비스에 변화 없이 더 좋아지는 것 — 확정 목록

오늘 이 방 하나가 끝낼 양: D-1 ~ D-4. 넷 다 운영 서버의 코드·DB·화면을 한 줄도 바꾸지 않는다(개발 서버에서 도는 스크립트와 기록뿐).

### D-1. 운영이 밖에서 응답하는지 재기 + 가동 기록
- 무엇을: 개발 서버에서 1분마다 `https://planq.kr/` 와 `https://planq.kr/api/health` 를 불러 응답 코드·걸린 시간을 한 줄씩 적는다. 3번 잇달아 실패하면 상황판 맨 위에 올리고(같은 제목이라 쌓이지 않음), 회복되면 내린다. 인증서 남은 날이 14일 아래여도 올린다. `--report YYYY-MM` 은 그 달의 멈춘 분·가동률을 낸다.
- 파일: 새 `scripts/check-planq-uptime.py`(알림 방식은 `scripts/check-planq-backups.py --notify` 그대로) · 기록 `logs/uptime/YYYY-MM.jsonl` · 개발 서버 crontab 한 줄 · `docs/BACKUP_RESTORE.md` 옆에 쓰는 법 5줄.
- 왜 변화가 없나: 운영에는 방문자 한 명과 같은 읽기 요청 두 개가 1분에 한 번 갈 뿐이다. 운영 코드·설정·배포 묶음에 들어가지 않는다.
- 완료 판정(실행 기록): ① 10분 돌려 기록 10줄 이상·실패 0 ② 주소를 없는 주소로 바꾼 시험 실행에서 3번째에 상황판 «[시험]» 알림 1건, 주소를 되돌리면 내려감 ③ `--report` 가 그 10분의 가동률 100% 를 냄 ④ 운영 접속 기록에 이 요청이 분당 2건으로만 보임.
- 뒤에 쓰이는 곳: 소개서 8쪽 «가동 기록» 을 구축 범위에 넣을 때의 바탕, 지금 약관의 가동률 문구를 고칠 때의 근거.

### D-2. 부품 취약점 점검 장치
- 무엇을: 백엔드·프론트의 운영 부품을 `npm audit --omit=dev --json` 으로 재서 기준 파일과 견준다. 기준보다 높음·치명 등급이 **늘면** 상황판에 올린다(래칫 — 지금 있는 것은 동결). 주 1회 예약.
- 파일: 새 `scripts/check-deps-audit.js` · 기준 `scripts/deps-audit-baseline.json`(오늘 값: 백엔드 21건 중 높음 14 · 프론트 2건 중 높음 1) · crontab 한 줄 · 결과 `logs/deps-audit/날짜.json`.
- 왜 변화가 없나: 읽기만 한다. **부품을 올리지 않는다** — `package.json`·lock 파일을 건드리지 않는다.
- 완료 판정: ① 실행 종료 0 · 기준과 같음 ② 기준 숫자를 하나 낮춘 시험에서 종료 1 + 상황판 «[시험]» 알림 ③ 높음 15건의 목록(부품·경로·고치는 판)이 결과 파일에 있음.
- 따로 남기는 일(오늘 안 함): 높음 15건을 부품별로 올리는 일 — PDF·메일 읽기 같은 실제 길을 불러 봐야 하므로 대기열에 한 건씩(puppeteer / mailparser·htmlparser2 / zod 계열 / es-toolkit).

### D-3. 빈 DB 에서 처음부터 서는지 첫 측정
- 무엇을: 연습 폴더 안에 따로 띄운 mysqld(`scripts/restore-drill.sh` 가 연 길 — 소켓만, 포트 없음, binlog 끔)에 **빈 DB** 를 만들고 표 만들기(`sync-database.js`)를 돌려 «서는가, 안 서면 어디서 멈추는가» 를 잰다. 서면 표 수를 모델 수와 견주고, 운영 배포 스크립트가 부르는 DB 변경 줄을 순서대로 한 번씩 돌려 실패하는 줄을 적는다. PlanQ 서버는 띄우지 않는다.
- 파일: 새 `scripts/blank-install-drill.sh`(`restore-drill.sh` 의 mysqld 띄우기 부분을 함수로 불러 씀 — 그 파일은 안 고친다) · 결과 `logs/blank-install/날짜.md` · `docs/ENTERPRISE_BUILD_PLAN.md` 8장 «빈 DB 설치 실측: 확인 못 함» 줄에 결과 한 줄.
- 왜 변화가 없나: 개발 DB·운영 DB 어느 쪽에도 붙지 않는다. 연습 폴더는 끝나면 지운다. 무거우므로 `mem-slot run planq-blank-install 1200 --` 안에서 돈다.
- 완료 판정: **통과·실패가 아니라 «쟀다» 가 완료다.** ① 결과 파일에 표 만들기 종료 코드·만들어진 표 수/모델 수 ② 실패한 DB 변경 줄의 이름과 오류 첫 줄 목록(0건이면 0건) ③ 연습 폴더가 지워짐·공용 MySQL 의 binlog 크기가 실행 전후 같음. 고치는 일은 하지 않는다(의뢰 뒤).
- 쓰이는 곳: A장 기간 숫자의 위험 판정(실패 5건 넘으면 숫자를 고쳐 보낸다).

### D-4. 운영 서버가 다시 켜져도 저절로 뜨는지 확인(읽기만)
- 무엇을: 운영 서버에서 프로세스 관리자가 부팅 때 저절로 뜨게 등록돼 있는지, 저장된 프로세스 목록이 지금 도는 것과 같은지 읽는다.
- 파일: 없음(명령 3개 — `systemctl is-enabled`·`pm2 jlist`·저장된 목록 날짜). 결과는 작업기록과 `docs/ENTERPRISE_BUILD_PLAN.md` 8장에 한 줄.
- 왜 변화가 없나: 읽기만 한다. 등록이 빠져 있으면 고치는 것은 비밀번호 명령이라 Irene 할 일로 올린다(이 방이 실행하지 않는다).
- 완료 판정: 세 값이 적힌 한 줄(등록됨/안 됨 · 저장 목록 = 실행 목록인지).

### 버린 후보
| 후보 | 이유 |
|---|---|
| 관리자용 활동 기록 보기 | 이미 있다(설정 > 활동 기록, 플랫폼 관리자 감사 화면) |
| 활동 기록 내려받기 단추 | 기존 사용자 화면에 단추가 생긴다 = 변화. 의뢰 뒤 보안 기본 범위에서 |
| 서버 자동 재시작 | 이미 한다. 남은 것은 D-4 확인뿐 |
| 밖에서 하는 취약점 훑기(포트·웹 공격 시험 도구) | 운영에 부하·차단 위험이 있고 결과 판정이 사람 일이다. 인증서 만료만 D-1 에 넣었다 |
| 부품 올리기(높음 15건 고치기) | 동작이 바뀔 수 있다. 부품별로 실제 길을 불러 보며 따로 |
| 설치 묶음·컨테이너 사전 시험 | 의뢰 뒤(Irene 지시) |
| 업데이트 구조 바꾸기·사용권·폐쇄망 묶음·회사 코드 앱 | 의뢰 뒤(Irene 지시) |
| 가동률을 고객 화면에 보이기 | 화면 변화. 기록만 쌓는다(D-1) |

---

## E. `docs/ENTERPRISE_BUILD_PLAN.md` 에서 고칠 곳 (바꿀 문장 그대로)

1. **머리말(3행 아래에 한 줄 더함)**
   `> **2026-12-26 Irene: «구축형은 제안하고 의뢰받으면 본격적으로 진행. 지금은 지금 서비스에 변화 없이 더 좋아지는 영역만 추가.»** — 문턱 1(파트너 의향 확인)은 없앴다. 의뢰(계약)가 오기 전에는 소개서·랜딩 안내·D-1~D-4(정본 `docs/ENTERPRISE_SALES_KIT.md`)만 한다. 아래 본문에서 «문턱 1 뒤» 라고 적힌 것은 모두 «의뢰 뒤» 로 읽는다.`

2. **0장 결론 2번** — 끝 문장 «나머지는 파트너가 실제 후보 고객을 말할 때까지 하지 않는다(아래 «문턱»).» →
   `나머지는 의뢰(계약)를 받은 뒤에 한다(2026-12-26 Irene).`

3. **0장 결론 3번** 전체 →
   `3. **고객에게 쓰는 기간: 인터넷형 기본 구성은 계약 뒤 8주 안에 설치 · 회사 계정 로그인 포함 10주 · 폐쇄망 12주 · 스토어 앱은 설치 뒤 이어서(약 4주 + 심사).** 근거와 전제는 `docs/ENTERPRISE_SALES_KIT.md` A장(작업방 하나 전담 · 구축 한 번에 한 곳 · 계약·질문표 답·서버 접속 준비가 된 날부터). 옛 어림(51~71 작업일, 10~14주)은 사람이 손으로 할 때의 값이라 기록으로만 남긴다. 운영 배포 전환(B28)은 첫 설치 뒤, 첫 정기 업데이트 전에 한다.`

4. **0장 결론 4번** →
   `4. **고객이 요구하면 회사 계정 로그인(SSO)·스토어 앱·폐쇄망·보안 심사 증빙·24시간 접수를 다 한다.** 기본은 «인터넷형 + 웹 접속» 이고 나머지는 견적에 넣는 항목이다. 지금 코드에는 없으므로 밖으로 나가는 글은 «구축할 때 넣는다» 로만 쓴다.`

5. **0장 결론 6번** →
   `6. **지원 약속**: 접수 24시간 · 중대 장애는 접수 뒤 1시간 안 첫 응답 · 일반은 다음 영업일 · 가동률 수치 보장 안 함. **1시간 첫 응답은 1차 지원 창구가 24시간 당번을 서는 계약에서만 약속한다** — 표준은 파트너 1차·우리 2차. 직접 계약이면 우리 당번을 계약서에 적은 경우만. 첫 응답은 접수 확인과 원인 확인 시작이지 복구 시간 약속이 아니다.`

6. **«[A] 계약 전에 할 개발» 표** — A6·A2·A3 의 «언제» 칸 «문턱 1 뒤» → `의뢰 뒤`, 표 아래 줄 «지금 = 3~4일 · 문턱 1 뒤 = 6~10일.» → `지금 = 끝(A1·A4·A7) + D-1~D-4(`ENTERPRISE_SALES_KIT.md` D장, 하루) · 의뢰 뒤 = 6~10일.` A3 줄 끝에 `· 2026-12-26 빈 DB 첫 측정만 먼저(D-3)` 를 붙인다.

7. **«단계를 넘는 문턱» 표** — «1. 의향 확인» 줄을 지우고 «2. 계약» 을 `의뢰(계약)` 로, «넘으면» 칸을 `A6 → A2 → A3 → [B] 공통 필수` 로. «못 넘으면» 줄 → `의뢰가 없으면 | — | 소개서와 랜딩 안내만 둔다. 버려지는 개발 = 0`.

8. **«파트너에게 먼저 물을 것 (문턱 1)» 절** — 제목을 `### 파트너·고객과 상담할 때 물을 것` 으로, 3번 끝 «— 지금은 다섯 다 없다)» → `— 다섯 다 구축할 때 넣거나 지원 계약에 넣는 항목이다)`, 5번 «계약 뒤 3개월 넘는 납기를 받아들입니까?» → `원하는 사용 시작일은 언제입니까? (기본 8주 · 폐쇄망 12주)`.

9. **«Irene 이 정할 것» 의 «지금» 표** 두 줄을 지우고 →
   `| 1 | 소개서·파트너 제안서를 보내기 전 몫 표준안(설치비 30 · 사용권 20 · 유지보수 40%) | 그대로 — `ENTERPRISE_SALES_KIT.md` A장 |`
   «나중에» 표의 결정 6 권고 칸 → `파트너 1차 · 우리 2차 (2026-12-26 확정)`.

10. **1장 표 «기본형» 칸** 뒤에 한 줄: `밖으로 나가는 글에서는 «인터넷형 / 폐쇄망형» 이라고 부른다(같은 것).`

11. **2.7 표 «AI» 줄의 «안 됨(폐쇄망)» 칸** → `**꺼짐.** 자체 AI 모델을 주지 않는다(2026-12-26). 사내 AI 연결(B15)은 고객이 견적에 넣어 달라고 할 때만 다시 본다. 화면은 «이 설치에는 AI 가 연결되지 않았습니다» 라고 말한다(B1).` — «회의 받아쓰기» 줄 같은 칸 → `**꺼짐**(회의 메모·문서만). B27 은 고객이 견적에 넣을 때만.`

12. **2.9 표** 첫 줄 «평일 09~18시(한국 시간) 접수 · 1영업일 안 첫 답 | 24시간·주말·공휴일 대응» →
    `| 접수 24시간 · 중대 장애 1시간 안 첫 응답(1차 창구가 당번을 서는 계약) · 일반 문의 다음 영업일 | «N시간 안에 복구» 보장, 가동률 수치 보장 |`
    둘째 줄의 «약속하지 않는 것» 칸은 위로 옮겼으므로 `—`.

13. **A6·A2·A3·4장 머리 «공통 시작 조건: 0장 문턱 2»** → `공통 시작 조건: 의뢰(서명 + 착수금 + 7장 질문표 답 + 손익 조건).`

14. **9장 변경 기록 맨 위에 한 줄**
    `| 2026-12-26 | [Fable · design] | Irene «구축형은 제안하고 의뢰받으면 본격적으로 진행 … 지금 필요한 건 소개서 + 제안 내용» → 문턱 1 삭제 · «문턱 1 뒤» 를 «의뢰 뒤» 로 · 고객용 기간 8/10/12주 · 지원 약속(24시간 접수·1시간 첫 응답의 조건) · 폐쇄망은 AI·받아쓰기 꺼짐으로 확정 · 소개서·랜딩 원고·오늘 할 일은 `docs/ENTERPRISE_SALES_KIT.md` |`

15. **`docs/DECISIONS.md`** 다음 번호로 한 줄(같은 커밋):
    `| 2026-12-26 | Irene(«구축형은 제안하고 의뢰받으면 본격적으로 진행 … 지금 서비스에 변화 없이 더 좋아지는 영역만»)·Fable design | 회사 전용 설치는 **의뢰 전에는 소개서·랜딩 안내·서비스에 변화 없는 개선만** — 큰 개발(업데이트 구조·사용권·폐쇄망 묶음·회사 코드 앱)은 의뢰 뒤 · 고객에게 쓰는 기간 8/10/12주 · 1시간 첫 응답은 1차 창구가 당번을 서는 계약에서만 |`

---

## F. 완료 검증 때 볼 것 (고객 눈 기준)

**소개서 PDF**
1. 쪽 수가 10(파트너용 13)이고 넘친 쪽이 없다. 글자가 그림·발자국과 겹치지 않는다.
2. 고객용 파일에 «몫», «30%», «표준안», «파트너 제안서» 가 한 글자도 없다(글자 검색 0건).
3. 두 파일 어디에도 작업 번호·내부 이름(영문 대문자+숫자 꼴, «문턱», «Fable», «방», «worktree», «B형» 등)과 개인 이름이 없다. 작성자는 irene&company 뿐.
4. 지금 없는 것이 «있다» 로 읽히는 문장이 없다 — 회사 계정 로그인·2단계 인증·스토어 앱 연결·윈도우·맥 앱 연결·활동 기록 내려받기·폐쇄망 설치는 전부 «넣습니다 / 범위에 넣어» 꼴이다. 처음 보는 사람에게 4쪽을 읽히고 «지금 planq.kr 에서 회사 계정으로 로그인되나요?» 를 물어 «아니오, 설치할 때» 라고 답하는지.
5. 숫자가 세 곳에서 같다 — 소개서 7쪽 · 랜딩 기간 칸 · 랜딩 질문 «얼마나 걸리나요» (8 / 10 / 12주, 스토어 앱 약 4주 + 심사).
6. 지원 문장이 세 곳에서 같다 — 소개서 8쪽 · 랜딩 질문 «장애가 나면» · 랜딩 «구축에 함께 들어가는 것». «1시간» 옆에 «첫 응답» 의 뜻과 «1차 지원 창구» 조건이 같이 보인다. «복구», «가동률 보장» 을 약속하는 문장 0.
7. 가격 금액이 어디에도 없다. 구조 셋(설치비·연 사용권·연 유지보수)만 있다.
8. 5쪽 표와 랜딩 표의 행·상태가 같다(꺼지는 것 넷: AI 비서·회의 받아쓰기·휴대폰 알림·회사 밖 메일 + 구글 연결).
9. 연락처가 실제 값이고(자리표시 글자 0), QR 이 `planq.kr/enterprise` 로 열린다.

**랜딩 `/enterprise`**
10. 폰·태블릿·데스크탑에서 표가 가로로 넘치지 않고, 폰에서는 행마다 세 줄로 읽힌다. «됩니다 / 꺼집니다 / 구축할 때 넣습니다» 가 색 없이 글자만으로 구분된다.
11. 기존 5단계와 새 «기간»·«회사가 준비할 것» 이 같은 말을 두 번 하지 않는다.
12. ko·en 키 수가 같고(`node scripts/guard-invariants.js --category=parity`), 하드코딩 0(`--category=i18n`).
13. 보안 페이지 «아직 없는 것» 을 읽고 `/enterprise` 로 넘어와도 어긋나지 않는다 — «지금 서비스에는 없고, 회사 전용 설치에는 구축할 때 넣는다».
14. 공개 소개자료(12쪽)가 길어진 문장으로 넘치지 않는다(`node scripts/check-brochure.js --build`).
15. 온라인 결제 연결은 표에 넣지 않았다 — 고객이 물으면 «상담에서 정한다» 고 답한다. 표에 행을 더하려면 먼저 폐쇄망에서 무엇이 꺼지는지 코드로 확인한다(확인 못 함).

**D-1 ~ D-4**
16. 각 항목의 완료 판정 실행 기록이 보고에 숫자로 있다. 운영 서버에 바뀐 파일 0, 운영 DB 에 쓴 것 0, `package.json`·lock 파일 변경 0.
17. D-3 결과에 따라 A장 규칙대로 기간 숫자를 그대로 둘지 고칠지 한 줄로 적혀 있다.
