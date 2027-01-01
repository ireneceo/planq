# PlanQ 자체 보안 기준 — 암호화 판정 · 플랫폼 등급 · 고객 표시 · 랜딩 (2026-12-14 · [Fable] 설계)

> Irene: *"우리가 보안을 하는 기준을 고객설정인 기밀/일반 이런 설정과 다르게 자체 솔루션 보안에 대한 기준도 설계 최적화하고 그걸 고객이 알게
> 어디어디 표시할지, 랜딩페이지에 어떻게 홍보할지 보자. 디테일하게 해야 해. 개인정보라고 판단되는 모든 것, 서버접속이나 기타 주요 계정이라고
> 판단되는 모든 것 저장시 암호화 가능해? 우리 서버에도 제대로 데이터화하지 않는 거지. 일단 보안에 예민한 키워드들 및 정보기준을 찾아서
> 리스트업하고 그 다음 암호화 과정이 가능한지 알려줘. 그 후 설계해서 보완하자. fable이 해."*
>
> - 사실(조사) 정본: `docs/SECURITY_DATA_INVENTORY_2026-12-14.md` — 이 문서는 그 위의 **판단·설계**다.
> - 이 문서는 설계만 한다. 코드·DB·설정은 하나도 바꾸지 않았다.
> - 고객이 고르는 «공개 범위·보안등급(일반/내부/기밀)» 정본은 `docs/TASK_SECURITY_LEVEL_DESIGN.md` · `docs/CONFIDENTIAL_TIGHTEN_DESIGN.md` — 이 문서는 그것과 **다른 축**이다(2절).

---

## 0. 한 장 요약

**암호화 가능한가 — 예, 단 «전부 똑같이» 는 아니다.**

| 무엇 | 판정 |
|---|---|
| 접속 열쇠(비밀번호·API 키·토큰·Q info/표의 «비밀» 칸) | **전부 암호화 가능. 기능 손실 없음.** 남은 평문을 다 암호화한다(1순위) |
| 맞는지만 확인하면 되는 열쇠(로그인 비밀번호·링크 토큰) | 암호화가 아니라 **해시**(되돌릴 수 없게)가 맞다. 대부분 이미 그렇다 |
| 급여·개인 계좌·서명 이미지·목소리 지문 | **암호화 가능.** 보여줄 때·계산할 때만 푼다 |
| 이메일·전화·주소 같은 연락처 | 칸마다 암호화하면 **로그인·초대 매칭·고객 검색·메일 분류가 깨진다.** 칸 암호화는 하지 않고, 서버 밖으로 나가는 사본(백업) 암호화·응답 최소화·보관기간으로 지킨다 |
| 채팅·메일·문서·업무 본문 | 칸마다 암호화하면 **검색·AI·번역·알림이 깨진다.** 하지 않는다. 본문 속 비밀번호는 «비밀 칸으로 옮기게 안내 + 밖으로 나갈 때 가림» 으로 다룬다 |
| 백업 파일 | **암호화 가능하고 지금 가장 급하다** — 운영 고객 데이터 전체가 개발 서버에 평문 파일 15개로 있다 |

**정직한 한계 한 줄**: 암호 푸는 열쇠가 같은 서버에 있는 한, 이 암호화는 «DB 만 새거나 백업 파일이 새는 사고» 를 막는다. **서버가 통째로 털리는 사고는 못 막는다.** 그것까지 막는 방법(고객만 아는 암호로 잠그기)은 가능하지만 대가가 크다(1-3절, 결정 1).

**가장 급한 5가지** (자세히는 8절)
1. 운영 DB 백업이 개발 서버에 평문으로 있고, 그 파일이 서버의 다른 계정도 읽을 수 있는 권한이다(664)
2. Q info «비밀» 칸 — 안내문은 «진짜 비밀은 여기에» 라고 하는데 저장은 평문이고, 서버 응답에도 값이 그대로 실리는 것으로 보인다(화면에서만 가림 · 코드 읽기 기준)
3. 포트원·팝빌 결제 비밀값 3칸 평문 + 랜딩 문구는 «암호화한다» 고 적혀 있음(사실보다 넓음)
4. 암호 열쇠가 하나뿐이고, 열쇠 바꾸는 스크립트가 암호문 자리 10여 곳 중 3곳만 안다 — 지금 열쇠를 바꾸면 나머지가 영영 안 풀린다
5. 급여액·서명 이미지·목소리 지문 평문

---

## 1. 답부터 — 암호화 가능한가

### 1-1. 방법 네 가지 (쉬운 말)

| 방법 | 뜻 | 쓰는 곳 |
|---|---|---|
| **암호화** (AES-256-GCM) | 열쇠가 있으면 다시 풀 수 있게 잠근다 | 우리가 그 값을 **다시 써야** 하는 것(메일 서버에 넣을 비밀번호, 화면에 다시 보여줄 비밀 칸) |
| **해시** | 되돌릴 수 없게 갈아 버린다. 같은 값인지 비교만 된다 | **맞는지만 확인**하면 되는 것(로그인 비밀번호, 링크 토큰) |
| **검색용 지문** (HMAC, blind index) | 값은 암호화하고, «같은 값 찾기» 용 지문을 옆 칸에 둔다 | 암호화하면서도 «이 이메일과 같은 행 찾기» 가 필요할 때. 부분 검색·정렬은 여전히 안 된다 |
| **끝자리만 평문** | 전체는 암호화, 끝 4자리만 따로 | 목록에서 «…1234» 로 구분해야 하는 계좌 |

### 1-2. 종류별 판정

#### S1 — 접속 열쇠

| 대상 | 판정 | 어떻게 · 깨지는 것 |
|---|---|---|
| `businesses.portone_api_secret` · `portone_webhook_secret` · `popbill_secret_key` · `platform_settings.portone_webhook_secret` | **가능 — 바로** | 기존 Stripe 칸과 같은 방식(`*_enc`). 쓰는 곳에서 그때만 푼다. 깨지는 기능 없음 |
| **표 «비밀» 칸** (`q_record_rows.values` 안의 secret 타입 값) | **가능** | 셀 값만 암호문으로. 이미 검색·내보내기·AI 에서 빠져 있어 깨지는 것 없음. 그 칸으로 정렬·필터만 막는다(지금도 뜻이 없다) |
| **Q info «비밀» 항목** (`kb_documents.custom_values` 안의 secret 타입 값) ★목록 문서에 빠져 있던 자리 | **가능 + 서버 가림부터** | 표와 같은 방식. 그 전에 **서버가 값을 «••••••» 로 가려 내보내고, 볼 때는 «보기» 요청 + 기록**을 표와 똑같이 맞춘다(지금은 표만 그렇다) |
| `users.refresh_token` (옛 칸, 9건) | **지운다** | 쓰는 코드가 없으면 값을 비우고 칸을 없앤다. 암호화할 이유가 없다 |
| 링크 열쇠 — 초대 토큰 3종 · 공유 토큰 · 설문 토큰 · 서명 요청 토큰 · 명함 공개 토큰 | **해시가 원칙, 단 «다시 보여줘야» 하면 해시 + 암호문** | 주소로 들어온 토큰을 해시해 찾는다(`token_hash`). «링크 다시 복사» 가 있는 것은 암호문도 같이 둔다(`token_enc`). 깨지는 것: 없음(찾기는 해시로) · 작업량은 큼(공개 주소 여러 개) → 4단계 |
| 이미 암호화된 것(메일 비밀번호·구글 토큰·Stripe·S3·SNS·AI 앱 비밀) | 유지 | 새 형식(3절)으로 옮기기만 |
| 이미 해시인 것(로그인 비밀번호 bcrypt · API 토큰 · 게스트 링크 · OTP) | **해시가 맞음** | 그대로 |

#### S2 — 바꿀 수 없는 정보·돈

| 대상 | 판정 | 어떻게 · 깨지는 것 |
|---|---|---|
| `business_members.monthly_salary` | **가능** | 새 칸 `monthly_salary_enc`. 원가 계산(`services/memberCost.js`)은 값을 읽어 와 코드에서 나누므로 **풀어서 계산**하면 된다. DB 안에서 합계·정렬은 못 한다(지금 쓰는 곳 없음 — 구현 전 재확인) |
| `business_members.hourly_rate` | **조건부** | 급여를 역산할 수 있는 값. DB 안 집계(수익성 통계)에 쓰이면 평문 유지 + 응답 권한으로만 지킨다. 구현 전 사용처 실측 후 결정 |
| 개인 계좌 — 급여 계좌·환불 계좌 | 이미 암호화 | 유지. 목록 구분이 필요해지면 끝 4자리 칸 추가 |
| 서명 이미지 — `signature_requests.signature_image_b64` · `documents.signature_data` | **가능** | 칸을 통째로 암호문으로. 서명 완료 문서를 그릴 때 푼다. 깨지는 것 없음. 단 **이미 만들어진 서명 완료 PDF 파일**은 파일이라 이 암호화가 닿지 않는다(4절 파일 한계) |
| `quotes.signature_url` | 파일 주소 | 파일 쪽 규칙(4절) |
| 목소리 지문 — Q note `voice_fingerprints.embedding` · `speaker_embeddings.embedding` | **가능** | Q note 가 지문을 꺼내 메모리에서 비교하므로(DB 안 계산 아님) 저장만 암호문으로. Q note 전용 열쇠를 따로 준다(3절) |
| 사업자 정보 — `businesses.tax_id` · `bank_account_number` · `swift_code` · `platform_settings` 의 우리 회사 값 · `clients.biz_tax_id` · `invoices.recipient_business_number` · `invoices.bank_snapshot` | **하지 않는 게 맞음** | 청구서에 찍어 **밖으로 내보내려고** 받는 값이다. 원본을 암호화해도 청구서 사본(`bank_snapshot`)·PDF·공개 청구서 화면에 그대로 있다. 등급을 S2 → **S3(사업자 공개 정보)** 로 내린다. 개인 계좌와 다르게 다루는 이유를 기준표에 적어 둔다 |
| 주민번호·여권·카드 번호 | **칸이 없다 — 앞으로도 만들지 않는다** | 받지 않는 것이 가장 강한 보호다. 급여는 세무사가 주민번호를 갖고, 카드는 결제대행사가 갖는다. 기준(2절)에 «새로 만들려면 Fable 설계» 로 못 박는다 |

#### S3 — 연락·위치 개인정보

| 대상 | 판정 | 이유 · 대안 |
|---|---|---|
| 이메일(users·clients·초대·메일 주소 칸) | **칸 암호화 안 함** | 로그인, 초대 매칭(`me_invites.js` 의 «같은 주소 찾기»), 메일 수신 분류, 고객 검색·정렬이 모두 평문 비교다. 검색용 지문을 붙이면 «똑같은 주소 찾기» 는 살지만 **부분 검색(«kim» 으로 찾기)·정렬·도메인 규칙은 죽는다.** 얻는 것(DB 유출 시 주소 보호)에 비해 깨지는 것이 크다 |
| 전화·주소·생일(고객 담당자·명함·문의) | ~~칸 암호화 안 함~~ → **D165(2027-01-01)로 뒤집음 — 고객·담당자 전화·주소·메모는 암호화** | 같은 이유(검색·표시·내보내기). 업무용 연락처다 |
| IP·기기 정보(감사 기록·로그인 기록·서명 IP) | **암호화 대신 보관기간** | 조사할 때 봐야 하는 값. 줄이는 방법은 «오래 두지 않기» 다 — 로그인 기록의 IP·기기 정보는 토큰이 끝난 뒤 90일, 감사 기록은 요금제 보관기간까지. 서명 IP 는 서명 증빙이라 문서와 같이 둔다 |
| 근태 사무실 IP | 이미 해시 + 14일 삭제 | 유지 — 좋은 본보기 |

→ S3 는 **저장소 단위**(백업 암호화 · 서버 접근 통제)와 **응답 최소화**(필요한 화면에만 싣기) · **로그에 안 남기기**로 지킨다. 이것은 Notion·Slack 같은 서비스도 같은 선이다(연락처 칸마다 암호화하지 않는다).

#### S4 — 고객이 맡긴 본문

| 대상 | 판정 | 이유 |
|---|---|---|
| 채팅·메일 본문·문서·업무·메모·회의 녹취 | **칸 암호화 안 함** | 검색, Cue(AI), 번역, 알림 미리보기, 메일 분류, 요약이 전부 본문을 읽는다. 서버가 열쇠를 가진 채 암호화하면 이 기능들은 매번 풀어서 쓰게 되어 **보호는 «DB 만 유출» 한 가지뿐인데 검색(DB 전문 검색)은 완전히 죽는다** |
| 번역 사본·임베딩(검색용 숫자 묶음) | 본문과 같은 등급 | 원문의 사본이다. 원문을 지우면 같이 지운다(지금 규칙 유지) |
| 본문 속에 적힌 비밀번호 | **별도 대책(5절)** | 저장 암호화로는 못 푼다 |

#### 저장소 단위

| 대상 | 판정 | 이유 |
|---|---|---|
| **운영 DB 백업** | **가능 — 가장 급함** | 서버에서 나가기 전에 «잠그는 열쇠(공개키)» 로 잠근다. «푸는 열쇠(개인키)» 는 어느 서버에도 두지 않는다. 그러면 개발 서버가 털려도 백업은 못 연다 |
| 업로드 파일 | **파일마다 암호화는 지금 안 함** | 가능은 하지만 미리보기·썸네일·동영상 이어받기·nginx 직접 전송·내보내기 ZIP 이 모두 풀어서 흘려보내는 구조로 바뀌어야 한다(큰 공사·속도 저하). 대신 접근 통제(지금 있음) + 파일 백업을 만들 때 암호화. 고객이 자기 S3 를 쓰면 S3 쪽 암호화를 켜도록 안내 |
| 디스크(볼륨) 암호화 · MySQL 통째 암호화 | **지금 안 함 · 홍보도 안 함** | 서버가 켜질 때 스스로 풀 수 있어야 하므로 열쇠가 같은 서버에 있게 된다. 막는 것은 «호스팅 회사에서 디스크가 통째로 빠져나가는 사고» 하나뿐이다. 호스팅(IONOS)이 볼륨 암호화를 기본 제공하는지는 **확인 못 함** — 제공하면 켜고, 아니면 하지 않는다 |
| Q note SQLite(녹취·요약) | S4 와 같음 | 목소리 지문만 칸 암호화(S2). 나머지는 본문 등급 |
| 로그 파일 | **비밀·개인정보를 안 쓰는 것**이 정답 | 암호화가 아니라 «남기지 않기» + 30일 순환 |

### 1-3. «우리 서버에도 제대로 데이터화하지 않는다» 는 말이 뜻할 수 있는 것

세 단계가 있고, 정직하게 말할 수 있는 범위가 다르다.

| 단계 | 방법 | 막는 사고 | 못 막는 사고 | 고객에게 정직하게 할 수 있는 말 |
|---|---|---|---|---|
| **A. 서버 암호화** (지금 방식의 확대) | 값은 암호문, 열쇠는 서버의 다른 파일 | DB 덤프 유출 · 백업 유출 · DB 만 읽는 침입 · 개발자가 DB 를 열어 봐도 안 보임 | 서버 전체 침입 · 서버 권한 가진 운영자가 작정하고 푸는 것 | «DB 에 원문으로 남기지 않습니다. 암호화해 저장합니다» |
| **B. 열쇠 분리** | A + 열쇠를 다른 계정/다른 서버/외부 열쇠 서비스에 | A + 앱 서버 파일만 털린 경우 일부 | 앱이 돌아가는 동안의 침입(앱은 풀 수 있어야 하므로) | A 와 같음(+ «열쇠는 데이터와 따로 보관») |
| **C. 고객만 아는 암호** (영지식 · 브라우저에서 잠금) | 고객 기기에서 잠근 뒤 올린다. 서버는 암호문만 받는다 | **서버 전체 침입 · 우리 직원 · 수사기관 요청까지** | 고객 기기가 털리는 것 | «PlanQ 직원도 볼 수 없습니다» — **이 말은 C 를 해야만 할 수 있다** |

**C(영지식)를 Q info/표 «비밀» 칸에 적용할 수 있나 — 기술적으로 가능, 대가는 이렇다:**
- **금고 암호를 잊으면 데이터는 영영 못 찾는다.** 우리가 복구해 줄 수 없다(그게 영지식의 뜻이다). 복구 코드를 종이로 보관하게 해야 한다.
- 팀이 같이 보려면 «멤버마다 열쇠를 나눠 주는» 구조가 필요하다(멤버 추가·내보내기 때마다 열쇠 다시 나눔). 만들 것이 많다.
- 서버가 값을 모르므로: 서버 검색 불가(지금도 제외) · **Cue 와 ChatGPT/Claude 연결이 그 값을 못 읽음** · 서버가 만드는 내보내기에 못 넣음 · 웹·아이폰·안드로이드·데스크탑 앱 전부에 같은 잠금 코드가 들어가야 함.
- 로그인할 때마다(또는 기기마다 한 번) 금고 암호를 한 번 더 넣어야 한다.

**판정**: 지금은 **A + B 를 전 S1·S2 에 깔고**, C 는 «비밀 칸 전용 선택 기능(금고 암호)» 으로 뒤 단계에 둔다. 할지 말지는 Irene 결정(9절 결정 1). C 를 하기 전에는 랜딩·화면 어디에도 «우리도 못 봅니다» 라고 쓰지 않는다.

---

## 2. 자체 보안 기준 — 플랫폼 등급 (고객 설정과 별개)

### 2-1. 두 축은 서로 다른 질문에 답한다

| | 고객이 고르는 축 | PlanQ 가 지키는 축 (이 문서) |
|---|---|---|
| 질문 | **누가 볼 수 있나 · 밖으로 나가도 되나** | **어떻게 저장하고, 어디에 남기지 않나** |
| 값 | 공개 범위(나만·프로젝트/멤버·워크스페이스·외부) + 보안등급(일반·내부·기밀) | S1·S2·S3·S4 |
| 누가 정하나 | 자료를 만든 사람·대표 | PlanQ(코드에 고정). 고객이 바꿀 수 없다 |
| 무엇에 붙나 | 자료 한 건(문서·업무·일정·파일·Q info) | **정보의 종류**(칸) |

**두 축의 관계 — 규칙 세 줄**
1. **플랫폼 보호는 바닥이다. 고객 설정은 그 위에 더할 뿐, 깎지 못한다.** «일반 · 워크스페이스 공개» 문서 안의 비밀 칸도 암호화·가림·내보내기 제외는 그대로다.
2. **«기밀» 은 암호화를 뜻하지 않는다.** 기밀은 «볼 사람을 좁히고 밖으로 못 나가게» 하는 설정이다. 화면에서 기밀을 «암호화됨» 처럼 보이게 쓰지 않는다(6절 문구).
3. 고객 등급이 높으면 플랫폼이 **추가로** 조이는 것은 허용한다(예: 기밀 자료는 알림 미리보기에 제목만). 반대 방향은 없다.

### 2-2. 등급 정의 (목록 문서의 S1~S4 를 다듬음)

| 등급 | 이름 | 무엇 | 달라진 점 |
|---|---|---|---|
| **S1** | 접속 열쇠 | 그것만 있으면 남의 계정·서버·돈에 들어갈 수 있는 값 | 둘로 나눈다 — **S1-a 다시 써야 하는 열쇠**(암호화) · **S1-b 맞는지만 보는 열쇠**(해시) |
| **S2** | 바꿀 수 없는 정보·개인 돈 | 새면 되돌릴 수 없는 개인 정보 — 급여·개인 계좌·서명·목소리 지문(·주민번호 등은 «받지 않음») | 사업자번호·사업자 계좌는 S3 로 내림(밖으로 내보내려고 받는 값) |
| **S3** | 연락·식별 정보 | 이메일·전화·주소·IP·기기 정보·사업자 공개 정보 | — |
| **S4** | 맡긴 본문 | 채팅·메일·문서·업무·파일·녹취와 그 사본(번역·임베딩) | — |

### 2-3. 등급별 규칙

| 규칙 | S1-a 다시 쓰는 열쇠 | S1-b 확인만 하는 열쇠 | S2 | S3 | S4 |
|---|---|---|---|---|---|
| **저장** | 암호화(AES-256-GCM) | 해시(비밀번호 bcrypt · 긴 무작위 토큰 SHA-256) | 암호화 | 평문(칸) + 백업 암호화 | 평문(칸) + 백업 암호화 |
| **응답(화면으로 내보냄)** | **절대 안 실음.** «설정됨» 여부만. 예외: 고객이 직접 넣은 비밀 칸 — «보기» 요청에만 | 절대 안 실음 | 전용 «보기» 문 하나에서만(급여 화면·계좌 보기). 목록·통째 응답 금지 | 필요한 화면에만. 고객(Client)·게스트 응답은 허용 칸만(화이트리스트) | 공개 범위·등급 판정을 통과한 사람에게 |
| **로그·감사 기록** | 값 금지(키 이름으로 자동 «***») | 값 금지 | 값 금지 — «바꿨다» 만 | 서버 로그 금지. 감사 기록에는 최소한 | 서버 로그에 본문 금지 |
| **보기 기록** | 비밀 칸: 볼 때마다 «누가·언제·어느 칸» | — | 볼 때마다 기록(계좌 보기는 지금도 그렇다) | — | — |
| **AI(외부 모델로 보냄)** | **절대 안 보냄** | 절대 안 보냄 | 안 보냄(급여·계좌·서명·지문) | 일에 필요한 만큼만 | 보냄(고객이 켠 기능) — 비밀처럼 보이는 값은 가리고 보냄(`secretMask`) |
| **검색 색인·번역** | 넣지 않음 | 넣지 않음 | 넣지 않음 | 넣음 | 넣음 |
| **내보내기(ZIP·CSV)** | 넣지 않음(지금 규칙 유지) | 넣지 않음 | 본인·대표 전용 내보내기에만 | 넣음 | 넣음 |
| **백업** | 암호문 그대로 + 백업 파일 자체도 암호화 | 좌동 | 좌동 | 백업 파일 암호화 | 백업 파일 암호화 |
| **지우기** | 연결 끊으면 **즉시 삭제**(+ 상대 서비스에 토큰 폐기 요청) | 만료·쓰면 삭제 | 목적 끝나면 삭제(환불 끝 → 계좌 파기 · 지문 24개월 미사용 삭제 — 지금 규칙) | 계정·워크스페이스 삭제 요청 60일 안 · IP/기기 정보 90일 | 휴지통 정책 · 삭제 요청 60일 안 |
| **누가 볼 수 있나** | 연결값: 아무도(서버만 씀) · 비밀 칸: 그 자료를 볼 수 있는 멤버가 «보기» 로 | 아무도 | 본인 + 대표(급여 권한자) | 업무상 필요한 멤버 | 공개 범위대로 |
| **플랫폼 관리자** | 못 봄(화면·API 에 문이 없다) | 못 봄 | 못 봄 | 지원에 필요한 최소(워크스페이스 이름·대표 이메일) | **못 봄** — 고객 본문을 여는 관리자 화면을 만들지 않는다 |
| **새 칸을 만들 때** | 기준표 등록 필수 · `*_enc` | 기준표 등록 필수 · `*_hash` | 기준표 등록 필수 · Fable 설계 | 기준표 등록 | 기준표 등록 불필요(본문 칸은 기본값) |

**받지 않는 정보(금지 목록)** — 주민등록번호·여권번호·운전면허번호·카드 번호·CVC·건강 정보. 칸을 만들지 않는다. 필요해지면 Fable 설계부터.

### 2-4. 기준의 단일 정본 — 코드 한 곳 + 검사

지금은 «어떤 칸이 비밀인가» 가 네 곳에 흩어져 있다: `models/index.js` 의 `SECRET_HASH_KEYS`(응답에서 빼기) · `services/auditService.js` 의 `SENSITIVE_KEYS`(감사 기록 가리기) · `scripts/reencrypt-secrets.js` 의 `TARGETS`(열쇠 바꿀 자리) · 칸 이름 끝의 `_enc`/`_encrypted`. 그래서 서로 어긋나 있다(열쇠 바꾸는 스크립트는 3곳만 안다).

**만들 것: `dev-backend/config/dataClassification.js` — 기준표 한 장**

```
'businesses.portone_api_secret_enc': { grade: 'S1a', store: 'enc', purpose: 'cred' },
'users.password_hash':               { grade: 'S1b', store: 'hash' },
'business_members.monthly_salary_enc': { grade: 'S2', store: 'enc', purpose: 'pii', reveal: 'payroll' },
'businesses.tax_id':                 { grade: 'S3', store: 'plain', why: '청구서에 찍어 내보내는 값' },
'q_record_rows.values':              { grade: 'S4', store: 'plain', cells: { secret: { grade: 'S1a', store: 'enc', purpose: 'vault' } } },
```

이 표에서 **자동으로 만들어 쓰는 것**: ① 응답에서 빼는 목록(`toJSON`) ② 감사 기록 가림 ③ 열쇠 바꿀 자리 목록 ④ 암호문 검사 대상(아래) ⑤ `/security` 페이지와 설정 화면에 보여줄 «무엇을 어떻게 저장하나» 표(6·7절 — 문구와 실제가 어긋나지 않게 같은 표에서 뽑는다).

**검사 1 — 새 칸이 몰래 평문이 되지 못하게 (`scripts/guard-invariants.js --category=dataclass`, 래칫)**
- 모델(`dev-backend/models/*.js`)의 모든 칸 이름을 목록 문서 0절의 예민 낱말로 훑는다(password·secret·token·key·account·salary·rrn·ssn·phone·email·address·signature·ip …).
- 걸린 칸이 **기준표에 없으면 실패.** 기준표에 `store:'plain'` 으로 올리려면 `why` 가 있어야 한다.
- S1a/S2 인데 `store:'plain'` 이면 실패(지금 남은 평문은 베이스라인으로 동결하고 **늘어나면 실패**, 단계가 끝날 때마다 조인다 — 목표 0).
- Q note(SQLite)는 `q-note/services/database.py` 의 `CREATE TABLE`/`ADD COLUMN` 을 같은 낱말로 훑는다.

**검사 2 — 정말 암호문인가 (`scripts/check-ciphertext.js`, 매일 밤 점검에 연결)**
- 기준표의 `store:'enc'` 칸마다 실제 DB 행을 읽어 **새 형식 머리말(`pq1:`)로 시작하고 풀리는지** 본다. 평문이 한 건이라도 있으면 빨강.
- 양성 대조군: 시험 행에 평문을 일부러 넣으면 빨강으로 뒤집히는지 스스로 확인하고 지운다(검사기가 살아 있다는 증명).
- 운영에서는 읽기 전용으로 건수만 보고한다.

---

## 3. 열쇠 관리

### 3-1. 지금 상태 (실측)

- 열쇠 하나(`EMAIL_ENCRYPTION_KEY`)가 모든 암호문을 푼다. 이름과 달리 메일 전용이 아니다.
- **개발 서버 `.env` 에는 이 열쇠가 없다** — `JWT_SECRET`(로그인 서명 열쇠)에서 만들어 쓰는 임시 방식으로 돈다. 운영이 지금 어느 쪽인지는 **확인 못 함**(운영 접속이 필요 — 1단계 첫 일).
- `dev-backend/` 에 `.env.bak*` 사본 4개가 남아 있다(열쇠의 복사본).
- 암호문에 «어느 열쇠로 잠갔는지» 표시가 없다. 풀기에 실패하면 조용히 «없음» 을 돌려주고, `cloudTokenCrypto` 는 **실패를 «옛 평문» 으로 오해해 그 값을 다시 암호화**한다 — 열쇠가 어긋난 날에는 암호문을 한 번 더 암호화해 망가뜨릴 수 있다.
- 열쇠 바꾸는 스크립트(`scripts/reencrypt-secrets.js`)의 대상 목록은 3개 테이블뿐이다. Stripe·SNS·S3·AI 앱·급여 계좌·환불 계좌는 빠져 있다 → **지금 열쇠를 바꾸면 그 칸들은 영영 안 풀린다.** 또 `business_cloud_tokens` 는 목록의 칸 이름(`access_token_encrypted`)과 모델의 칸 이름(`access_token`)이 달라 보인다(구현 전 확인).

### 3-2. 설계

**(1) 암호문에 꼬리표를 붙인다** — `pq1:<열쇠 번호>:<용도>:<암호문>`
- 머리말이 있으면 암호문, 없으면 옛 형식(옛 열쇠로 풀기) 또는 평문 — **«풀어 보고 안 되면 평문» 이라는 추측을 없앤다.**
- 용도와 칸 이름을 암호문에 묶는다(GCM 의 «추가 인증 값») — 다른 칸의 암호문을 복사해 붙이는 장난이 통하지 않는다.
- 풀기 실패는 조용히 넘기지 않는다: 오류로 올리고 운영 알림.

**(2) 용도별로 열쇠를 나눈다** — 으뜸 열쇠 하나에서 용도별 열쇠를 계산해 낸다(HKDF)

| 용도 | 잠그는 것 | 누가 갖나 |
|---|---|---|
| `cred` | 외부 서비스 연결값(메일·구글·결제·S3·SNS·AI 앱) | Node 백엔드 |
| `vault` | 고객이 넣은 비밀 칸(Q info·표) | Node 백엔드 |
| `pii` | 급여·개인 계좌·서명 이미지 | Node 백엔드 |
| `index` | 토큰 해시·검색용 지문의 양념 | Node 백엔드 |
| `bio` | 목소리 지문 | **Q note 만** — 계산된 열쇠 하나만 Q note 설정에 넣는다. Q note 가 털려도 다른 것은 못 연다 |
| 백업 | 백업 파일 | 아래 4-1(전혀 다른 열쇠 — 서버에는 «잠그는 쪽» 만) |

정직하게: Node 백엔드 안의 네 용도는 같은 으뜸 열쇠에서 나오므로 **서버 파일이 털리면 같이 털린다.** 나누는 실익은 ① Q note 분리 ② 암호문 바꿔치기 방지 ③ 나중에 용도 하나만 외부 열쇠 서비스로 옮길 수 있음이다.

**(3) 열쇠 파일을 `.env` 에서 꺼낸다**
- `/opt/planq/secrets/keyring.json`(저장소 밖 · 소유자만 읽기 600 · 폴더 700) — `{ "current": 2, "keys": { "1": "…", "2": "…" } }`. `.env` 에는 경로만.
- 이유: `.env` 는 사본이 잘 생기고(실제로 4개), 여러 스크립트가 읽고, 지원·디버깅 때 통째로 보게 된다. 열쇠 파일은 **백업·저장소·사본 어디에도 들어가지 않게** 한다(배포 스크립트 사전 점검에 추가).
- 운영은 열쇠 파일이 없으면 **켜지지 않는다**(임시 열쇠로 조용히 도는 일 금지). 개발은 개발 전용 열쇠 파일을 따로 둔다 — 운영 열쇠를 개발 서버에 두지 않는다.
- 배포 사전 점검(`scripts/deploy-planq.sh` — 이미 `DEV_LOGIN_SECRET` 을 검사하는 자리): 운영에 열쇠 파일 있음 · 권한 600 · `current` 열쇠가 있음.

**(4) 열쇠 바꾸기(회전)**
- 새 열쇠를 번호를 올려 추가 → 새로 쓰는 것은 새 번호로 → `reencrypt-secrets.js` 가 **기준표에서 대상 목록을 읽어** 옛 번호 암호문을 새 번호로 다시 잠금(미리보기 → `--apply` → `--verify`, 지금 흐름 그대로) → 옛 번호 0건 확인 후 옛 열쇠를 파일에서 뺀다.
- 옛 열쇠와 새 열쇠가 **같이 들어 있는 동안에도 서비스는 돈다**(꼬리표의 번호로 골라 푼다) — 지금처럼 «순서가 전부» 인 위험한 작업이 아니게 된다.
- 언제: 1년에 한 번 · 서버 접근 권한을 가진 사람이 바뀔 때 · 유출이 의심될 때 즉시.

**(5) 어디에 둘까 — 작은 팀·서버 한 대 기준 권고**

| 선택 | 장점 | 단점 | 판정 |
|---|---|---|---|
| `.env` 한 줄(지금) | 단순 | 사본·노출 경로 많음 | 벗어난다 |
| **별도 파일 + 권한 + 오프라인 사본** | 돈 안 듦 · 운영 부담 작음 · 사본 통제 가능 | 서버 침입에는 같음 | **지금 권고** |
| 외부 열쇠 서비스(KMS·Vault) | 열쇠 사용 기록 · 즉시 차단 · 인증(ISMS) 때 유리 | 월 비용 · 장애 지점 추가 · 그 서비스에 들어갈 열쇠는 어차피 서버에 있음 | **나중** — 대기업 고객이 요구하거나 인증을 준비할 때. 꼬리표의 «용도» 덕에 그때 용도 하나씩 옮길 수 있다 |

**(6) 열쇠를 잃으면**
- `cred`: 모든 고객이 메일 비밀번호를 다시 넣고 구글·결제 연결을 다시 해야 한다(복구 가능, 큰 불편).
- `vault`·`pii`·`bio`: **고객이 넣은 비밀 칸, 급여액, 서명 이미지, 목소리 지문은 영영 못 찾는다.**
- 그래서 **오프라인 사본 2부**가 필수다: Irene 의 비밀번호 관리 앱 1부 + 다른 곳(금고의 종이·다른 임원의 비밀번호 관리 앱) 1부. 열쇠를 바꿀 때마다 같이 갱신한다. 이것은 Irene 만 할 수 있는 일이라 1단계에서 «직접 할 일» 로 올린다.

---

## 4. 저장소 단위

### 4-1. 백업 (가장 급함)

지금: `scripts/backup-planq-prod-db.sh` 가 운영 DB 를 압축만 해서 운영 서버에 7일 + 주간 4주, 그리고 **개발 서버** `/home/irene/backups/cross-backup/prod-planq/` 로 복사한다. 실측: 파일 15개(각 약 340MB), **권한 664 · 폴더 775** — 서버의 다른 계정도 읽을 수 있다. 개발 서버는 AI 작업방 여러 개·시험 도구·세 솔루션이 같이 쓰는, 운영보다 느슨한 곳이다.

설계:
1. **잠그는 열쇠만 서버에 둔다** — 공개키 방식(`gpg`, 서버에 이미 있음). 운영 서버에는 공개키(잠그기만 됨)만 둔다. `mysqldump | gzip | gpg --encrypt` → `db_날짜.sql.gz.gpg`. 평문 파일을 디스크에 한 번도 만들지 않는다(파이프로 바로).
2. **푸는 열쇠(개인키)는 어느 서버에도 없다** — Irene 의 비밀번호 관리 앱 + 오프라인 사본. 복구할 때만 꺼낸다(결정 2).
3. 운영 서버에 남는 일간·주간 사본도 같은 암호문 파일 하나로 통일한다.
4. 개발 서버 쪽: 폴더 700 · 파일 600. **기존 평문 15개는 «암호화된 백업으로 복구 연습이 한 번 성공한 뒤» 지운다**(그 전에 지우면 사본이 없는 날이 생긴다).
5. **복구 연습**을 절차로 만든다 — 분기 1회, 암호화된 백업을 임시 DB 에 풀어 테이블 수·행 수를 원본과 견준다. 풀어 본 적 없는 백업은 백업이 아니다.
6. 개발 → 운영으로 가는 개발 DB 백업(`backup-planq-dev-db.sh`)도 같은 방식으로 맞춘다(개발 DB 에도 실제 메일 본문이 있다 — email_messages 12,487건).
7. 운영 데이터를 개발 DB 에 부어 쓰는 일은 하지 않는다(지금도 안 한다). 꼭 필요하면 S1·S2·S3 를 지우거나 뒤섞은 사본만 — 따로 설계.

> 개발 서버의 `/home/irene/backups/` 는 PlanQ 폴더 밖이다. 그쪽 권한·삭제는 PlanQ 방이 하지 않고 **서버 방 일**로 넘긴다.

### 4-2. 업로드 파일

- 지금: 서버 폴더에 평문 파일. 접근은 앱이 판정한다(공개 범위·등급).
- 이번 설계에서 하는 것: ① 파일 백업을 만들면 DB 백업과 같은 방식으로 잠근다 ② 서명 완료 PDF·급여명세 같은 **S2 가 들어간 파일은 어떤 것인지 기준표에 «파일 종류» 로 적고**, 공개 링크·게스트 경로에서 빠져 있는지 검사에 넣는다 ③ 고객 S3 연결 화면에 «버킷의 서버 쪽 암호화를 켜 두세요» 안내.
- 하지 않는 것: 파일마다 암호화(1-2 판정). `/security` 에도 «파일을 암호화한다» 고 쓰지 않는다.

### 4-3. Q note (별도 프로세스 · SQLite)

- **목소리 지문 2개 테이블**: 저장할 때 `bio` 열쇠로 잠그고(`cryptography` 의 AES-GCM), 꺼낼 때(`voice_profile.load_profiles`·`name_speakers_after_meeting`) 풀어서 비교. 옛 행은 «읽을 때 다시 잠가 저장»(지연 백필) + 한 번에 도는 스크립트.
- `speaker_embeddings`(회의 중 화자별 임시 지문)는 이름을 붙인 뒤 지우는 지금 규칙을 유지하고, 남아 있는 동안은 같은 방식으로 잠근다.
- 녹음 파일·녹취·요약은 S4(본문) — 칸 암호화 없음. Q note DB·녹음 폴더 백업도 4-1 방식으로.
- Q note 의 로그에 녹취 문장이 남는지 구현 때 한 번 훑는다.

### 4-4. 로그

- 원칙: **로그에는 값이 아니라 «무슨 일이 있었나» 만.** 요청 본문·메일 본문·토큰·비밀번호를 찍지 않는다.
- 검사: 서버 로그 파일을 `secretMask` 의 패턴(키 모양·«비밀번호: …»·카드/주민번호 모양)으로 훑는 점검 스크립트를 밤 점검에 넣는다(0건이 정상).
- 보관: PM2 로그 30일 순환(지금 설정은 **확인 못 함** — 1단계에서 실측).
- 감사 기록(`audit_logs`): 값 가림은 기준표에서 자동(2-4). 표·Q info 비밀 칸 값은 지금도 싣지 않는다 — 유지.

---

## 5. 본문 속에 적힌 비밀 (채팅·업무·문서에 비밀번호를 그냥 쓴 경우)

**정직한 출발점**: 사람이 채팅에 «서버 비번 abc123» 이라고 쓰면 그 글은 평문으로 저장되고 그 방 사람들이 다 읽는다. 저장 암호화로는 이 문제를 못 푼다(본문은 S4). 할 수 있는 것은 세 겹이다.

| 겹 | 무엇 | 어디 | 한계 |
|---|---|---|---|
| **① 쓰는 순간 안내** | 입력칸이 비밀처럼 보이는 글을 알아채면 보내기 전에 한 줄 안내 + 버튼 둘: «비밀 칸에 넣고 보내기» / «그대로 보내기». **막지 않는다**(오탐으로 일을 막으면 꺼 버린다) | 채팅 입력칸 · 업무 댓글 · 업무 본문 · 문서 편집기(붙여넣기 때) | «사무실 이름 + 1234» 같은 서술형·이미지 속 글자는 못 잡는다 |
| **② 비밀 조각으로 보내기** | «비밀 칸에 넣고 보내기» 를 누르면 값은 **금고(S1-a 암호화)** 에 들어가고 메시지에는 «비밀값 — 눌러서 보기» 조각만 남는다. 볼 때마다 기록. 그 방을 볼 수 있는 사람만 열 수 있고, 고객·게스트에게는 보낸 사람이 허용한 경우만 | 채팅부터, 이어서 업무 댓글 | 새 기능(조각 종류·권한·모바일 앱 표시)이라 설계 1회 필요 |
| **③ 밖으로 나갈 때 가림** | 서버가 저장할 때 «비밀처럼 보임» 표시를 붙이고, **본문이 그 방 밖으로 나가는 모든 길**에서 값만 «[비밀값 가림]» 으로 | 외부 AI(지금 Cue 만 적용 — `cue_orchestrator`·`cue_context`) → **넓힌다**: 번역 요청 · 임베딩(검색용) · 푸시/이메일 알림 미리보기 · 대화 목록 미리보기 · 메일 요약 · ChatGPT/Claude 연결 응답 · 주간보고·브리핑 | 저장된 원문과 방 안 화면은 그대로다 |

- 패턴은 한 곳에서 관리한다: `services/secretMask.js` 의 규칙을 화면(①)과 서버(③)가 같이 쓴다(화면용으로 같은 규칙을 내려 주는 방식 — 두 벌로 적지 않는다).
- 이미 저장된 옛 글: 지우거나 바꾸지 않는다(고객 자료를 우리가 고치지 않는다). ③ 은 내보낼 때 계산하므로 옛 글에도 적용된다.
- 받은 메일 본문: 우리가 못 바꾼다. ③(요약·알림·AI 로 갈 때 가림)만.
- 고객에게 하는 말은 이 수준을 넘지 않는다: «대화에 적은 비밀번호는 대화 내용으로 저장됩니다. 비밀 칸을 쓰면 암호화해 따로 보관합니다.»

---

## 6. 고객에게 어디에 표시할지 (제품 안)

원칙: ① **그 정보를 넣는 바로 그 자리**에 한 줄 ② 과장 없이 «무엇을 · 어떻게» ③ 자세한 것은 한 곳(설정 > 보안·데이터)으로 모으고 링크 ④ 기존 `TrustNote` 컴포넌트(`components/Common/TrustNote.tsx`)와 `common.json` 의 `trust.*` 키를 넓혀 쓴다(새 컴포넌트를 만들지 않는다).

표의 «되는 때» = 그 문구가 사실이 되는 단계(8절). 그 전에는 넣지 않는다.

| # | 자리 | 한국어 | English | 되는 때 |
|---|---|---|---|---|
| 1 | Q info·표 «비밀» 칸 — 입력칸 아래·칸 종류 고르기 설명 | 암호화해 저장합니다. 값은 가려져 있고, 누가 열어 봤는지 기록이 남습니다. | Stored encrypted. The value stays hidden, and every view is logged. | 1단계 |
| 2 | 비밀 칸 «보기» 를 눌렀을 때 | 열어 본 기록이 남았습니다. | This view has been logged. | 1단계(표는 지금도 사실 · Q info 는 1단계) |
| 3 | 비밀 칸이 있는 자료의 메뉴 «열람 기록» | 비밀값 열람 기록 — 누가 · 언제 · 어느 칸 | Secret view log — who, when, which field | 1단계 |
| 4 | 메일 계정 연결 — 비밀번호 칸 아래(`MailAccountEditForm`) | 앱 비밀번호는 암호화해 저장하고, 화면에 다시 보여 주지 않습니다. 연결을 끊으면 바로 지웁니다. | Your app password is stored encrypted and never shown again. Disconnecting deletes it at once. | 지금(사실) — «바로 지웁니다» 는 구현 때 실측 후 |
| 5 | 구글 등 외부 연결 버튼 아래 | 연결 토큰은 암호화해 저장합니다. 연결을 끊으면 구글 쪽 권한도 함께 해제합니다. | Connection tokens are stored encrypted. Disconnecting also revokes access on Google's side. | 지금(사실) |
| 6 | 결제 연동(Stripe·포트원·팝빌) 키 입력칸 아래 | 비밀 키는 암호화해 저장합니다. 저장한 뒤에는 «설정됨» 으로만 보이고 다시 볼 수 없습니다. | Secret keys are stored encrypted. After saving they show only as "Set" and can't be viewed again. | Stripe 지금 · 포트원·팝빌 1단계 |
| 7 | 고객 S3 연결 화면 | 접근 키는 암호화해 저장합니다. 버킷의 서버 쪽 암호화를 켜 두시길 권합니다. | Access keys are stored encrypted. We recommend turning on server-side encryption for your bucket. | 지금 |
| 8 | API 토큰·AI 앱 연결 — 토큰을 처음 보여 주는 창 | 이 토큰은 지금 한 번만 보입니다. PlanQ 는 원문을 보관하지 않아 다시 보여 드릴 수 없습니다. | This token is shown only once. PlanQ doesn't keep the original, so we can't show it again. | 지금(해시 저장) |
| 9 | 급여 — 계좌 입력·급여액 입력 | 계좌번호와 급여액은 암호화해 저장합니다. 계좌를 열어 보면 기록이 남습니다. | Account numbers and pay amounts are stored encrypted. Viewing an account is logged. | 계좌 지금 · 급여액 3단계(그 전에는 «계좌번호는» 만) |
| 10 | 환불 계좌 입력 | 환불 계좌는 암호화해 저장하고, 환불이 끝나면 지웁니다. | Your refund account is stored encrypted and deleted once the refund is done. | 지금(사실) |
| 11 | 서명 패드(서명하는 고객 화면) | 서명 이미지는 암호화해 저장하고, 이 문서의 서명 확인에만 씁니다. | Your signature image is stored encrypted and used only to verify this document. | 3단계 |
| 12 | 목소리 프로필 동의 화면(기존 동의문에 한 줄 추가) | 목소리 특징값은 암호화해 저장합니다. 녹음 원본은 등록 뒤 보관하지 않으며, 언제든 지울 수 있습니다. | Your voice signature is stored encrypted. The original recording isn't kept after enrollment, and you can delete it anytime. | 3단계 · «원본 미보관» 은 구현 때 실측 후에만 |
| 13 | 공개 범위·보안등급 고르는 창 아래 작은 글 | 등급은 «누가 볼 수 있는지» 를 정합니다. 비밀번호 같은 값은 등급과 상관없이 «비밀» 칸에 넣으면 암호화됩니다. | The level controls who can see this. Values like passwords are encrypted whenever you put them in a "Secret" field, whatever the level. | 1단계 |
| 14 | 채팅·댓글 입력칸 — 비밀처럼 보일 때 | 비밀번호처럼 보이는 내용이 있어요. 대화에 적으면 이 방의 모두가 볼 수 있습니다. [비밀 칸에 넣고 보내기] [그대로 보내기] | This looks like a password. Anything typed here is visible to everyone in this room. [Send as a secret] [Send as is] | 4단계(안내) · 5단계(«비밀 칸에 넣고 보내기» 버튼) |
| 15 | 멤버 초대·고객 초대 창 | 초대 링크는 받은 사람만 쓸 수 있고 7일 뒤 만료됩니다. | The invite link works only for the recipient and expires in 7 days. | 만료 기간은 구현 때 실제 값으로 |
| 16 | 설정 > 데이터 내보내기(기존 `trust.dataExport` 옆) | 비밀 칸의 값은 내보내기에 들어가지 않습니다. | Secret field values are not included in exports. | 지금(사실) |
| 17 | 가입 화면(기존 `trust.signup` 보강) | 비밀번호는 원문 없이 저장하고, 연결 정보와 비밀 칸은 암호화해 보관합니다. | We never store your password in readable form, and connection details and secret fields are kept encrypted. | 1단계 |
| 18 | 고객(Client) 포털·공개 링크 화면 바닥글 | PlanQ 보안·데이터 정책 | PlanQ security & data policy | 지금(링크만) |

### 6-1. 새 화면 하나 — 설정 > 보안·데이터 (대표·관리자)

«우리 워크스페이스 자료가 어떻게 보관되는지» 를 한 장으로. **고정 문구가 아니라 실제 값**을 보여 준다(mock 금지 — 전부 API).

| 구역 | 내용 | 데이터 |
|---|---|---|
| ① PlanQ 가 항상 하는 것 | 등급 4줄 표(아래 7-2 와 같은 문구 — 기준표에서 뽑음) | 기준표 |
| ② 우리 워크스페이스 현황 | 암호화해 보관 중인 연결 N개(메일 n · 구글 n · 결제 n) · 비밀 칸 N개 · 최근 30일 비밀값 열람 N회 [기록 보기] | 실 집계 API |
| ③ 우리가 정하는 것 | 공개 범위·보안등급 안내 + 각 설정으로 가는 링크 | — |
| ④ 내 자료 받기·지우기 | 데이터 내보내기 · 삭제 요청으로 가는 링크 | 기존 화면 |
| ⑤ 한계 | «대화·문서 본문은 검색과 AI 를 위해 칸 단위로 암호화하지 않습니다. 비밀번호는 비밀 칸에 넣어 주세요.» · «2단계 인증은 아직 없습니다.»(2027-01-01 만들었고 스위치가 꺼져 있다 — 모두에게 켜는 배포에서 이 문구를 바꾼다. `docs/ACCOUNT_SECURITY_DESIGN.md`) | — |

ko/en 문구는 7절 문구를 그대로 쓴다(같은 i18n 키를 두 화면이 같이 읽는다 — 랜딩과 앱의 말이 달라지지 않게). 새 네임스페이스를 만들지 않고 `common.json` 의 `trust.*` 아래에 둔다.

---

## 7. 랜딩 홍보

### 7-1. 지금 고쳐야 하는 과장 (0단계 — 즉시)

`securityPage.measures.encryption.lead` — «결제 연동 비밀값» 은 Stripe 만 사실이다(포트원·팝빌 평문).

| | 지금 | 0단계 정정 (1단계 운영 반영 전까지) |
|---|---|---|
| ko | 메일 앱 비밀번호·외부 연결 토큰·결제 연동 비밀값·환불 계좌는 AES-256 으로 암호화해 저장하고, 화면과 응답에 다시 내보내지 않습니다. | 메일 앱 비밀번호·외부 연결 토큰·Stripe 연동 비밀값·급여 계좌·환불 계좌는 AES-256 으로 암호화해 저장하고, 화면과 응답에 다시 내보내지 않습니다. |
| en | Mail app passwords, connection tokens, payment integration secrets and refund accounts are encrypted with AES-256 and never sent back to the screen or in responses. | Mail app passwords, connection tokens, Stripe integration secrets, payroll accounts and refund accounts are encrypted with AES-256 and never sent back to the screen or in responses. |

같이 볼 것: `securityPage.backup.lead` 의 «다른 서버에 사본을 둡니다» 는 사실이지만 그 사본이 평문이다 — 문구는 거짓이 아니므로 그대로 두고, 2단계 뒤에 «암호화해» 를 넣는다.

### 7-2. `/security` 새 구조

| 순서 | 구역 | 상태 |
|---|---|---|
| 1 | 머리말 | 유지 |
| 2 | 세 가지 약속(내려받기·해지·삭제) | 유지 |
| 3 | **PlanQ 가 스스로 지키는 보관 기준** (신규) | 아래 문구 |
| 4 | **두 겹의 보호** (신규) — 우리가 항상 하는 것 / 고객이 정하는 것 | 아래 문구 |
| 5 | 보안 장치(전송·로그인·분리·암호화·공개 범위·링크·기록) | `encryption` 문구만 교체 |
| 6 | AI · 백업 · 결제 · 서버 위치 | `backup` 은 2단계 뒤 교체 |
| 7 | **알아 두실 점** (2026-12-30 이름 바꿈 — 옛 «한계도 그대로 적습니다» · D155) | 아래 문구 |
| 8 | 관련 문서 · 문의 | 유지 |

**3. PlanQ 가 스스로 지키는 보관 기준** — 키 `securityPage.standard.*`

| 키 | 한국어 | English | 사실이 되는 때 |
|---|---|---|---|
| `title` | PlanQ 가 스스로 지키는 보관 기준 | The storage standard PlanQ holds itself to | — |
| `sub` | 고객이 고르는 공개 범위·등급과 별개로, 정보의 종류마다 PlanQ 가 정해 둔 기준입니다. 고객 설정으로 낮출 수 없습니다. | Separate from the visibility and level you choose, this is a standard PlanQ sets for each kind of information. Your settings can't lower it. | 1단계 |
| `keys.name` | 접속 열쇠 | Access keys | |
| `keys.lead` | 메일 비밀번호·연결 토큰·결제 키와 «비밀» 칸에 넣은 값은 AES-256 으로 암호화해 저장합니다. 로그인 비밀번호와 링크 토큰은 되돌릴 수 없는 해시로만 둡니다. 화면·기록·AI·내보내기 어디에도 싣지 않습니다. | Mail passwords, connection tokens, payment keys and anything you put in a "Secret" field are encrypted with AES-256. Login passwords and link tokens are kept only as one-way hashes. None of it appears in screens, logs, AI or exports. | 1단계(«링크 토큰» 은 4단계 — 그 전에는 «로그인 비밀번호와 API 토큰은») |
| `personal.name` | 바꿀 수 없는 정보 | Information you can't change | |
| `personal.lead` | 급여·개인 계좌·서명 이미지·목소리 특징값은 암호화해 저장하고, 정해진 화면에서만 열립니다. 주민등록번호와 카드 번호는 아예 받지 않습니다. | Pay, personal bank accounts, signature images and voice signatures are stored encrypted and open only on designated screens. We don't collect national ID or card numbers at all. | 3단계(그 전에는 «개인 계좌는 암호화해 저장하고 … 주민등록번호와 카드 번호는 아예 받지 않습니다» 만) |
| `contact.name` | 연락처 | Contact details | |
| `contact.lead` | 이메일·전화·주소는 일에 필요한 화면에만 보이고, 기록 파일에 남기지 않습니다. 접속 IP 와 기기 정보는 90일 뒤 지웁니다. | Emails, phone numbers and addresses appear only where work needs them and are kept out of log files. Sign-in IP and device details are deleted after 90 days. | 4단계(«90일» 은 구현되어야 사실) |
| `content.name` | 맡기신 내용 | Your content | |
| `content.lead` | 대화·문서·파일은 워크스페이스별로 나누어 보관하고, 정하신 공개 범위 안에서만 열립니다. 백업은 암호화해 다른 서버에 둡니다. | Chats, documents and files are kept separately per workspace and open only within the visibility you set. Backups are encrypted and kept on another server. | 2단계(그 전에는 마지막 문장 빼고) |

**4. 두 겹의 보호** — 키 `securityPage.layers.*`

| 키 | 한국어 | English |
|---|---|---|
| `title` | 두 겹의 보호 | Two layers of protection |
| `ours.name` | PlanQ 가 항상 하는 것 | What PlanQ always does |
| `ours.lead` | 정보 종류별 보관 기준 · 워크스페이스 분리 · 전송 암호화 · 변경 기록. 끌 수 없습니다. | A storage standard per kind of information, workspace separation, encrypted transport and change history. These can't be turned off. |
| `yours.name` | 고객이 정하는 것 | What you decide |
| `yours.lead` | 자료마다 공개 범위(나만·프로젝트·팀·전체)와 등급(일반·내부·기밀). 등급을 올리면 외부 링크가 막히고 볼 수 있는 사람이 줄어듭니다. | Visibility (only me, project, team, everyone) and level (general, internal, confidential) for each item. Raising the level blocks external links and narrows who can see it. |

**7. 알아 두실 점** (D155 — 사실은 남기고 제목·순서만 바꿈. 위 표의 보안 장치·보관 기준 문구도 쉬운 말 먼저 · 기술 이름은 괄호로, 정본은 landing.json) — 키 `securityPage.limits.*` (기존 `notYet` 을 넓힘)

| 키 | 한국어 | English |
|---|---|---|
| `title` | 알아 두실 점 | Good to know |
| `body.name` | 본문은 칸 단위로 암호화하지 않습니다 | Content isn't encrypted field by field |
| `body.lead` | 대화·문서·메일 본문은 검색·AI·번역이 읽어야 해서 칸 단위 암호화를 하지 않습니다. 비밀번호는 대화에 적지 말고 «비밀» 칸에 넣어 주세요. | Chats, documents and mail bodies must be readable by search, AI and translation, so they aren't encrypted field by field. Put passwords in a "Secret" field, not in a chat. |
| `server.name` | 암호화의 범위 | What our encryption covers |
| `server.lead` | 암호화 열쇠는 PlanQ 서버가 데이터와 따로 보관합니다. 데이터베이스나 백업이 유출되어도 암호화한 값은 읽을 수 없게 하기 위한 장치이며, 고객만 아는 암호로 잠그는 방식(종단 간 암호화)은 아닙니다. | Encryption keys are kept by PlanQ's server, apart from the data. This keeps encrypted values unreadable if a database or backup leaks; it is not end-to-end encryption locked with a password only you know. |
| `notYet.name` | 2단계 인증·회사 계정 로그인이 필요하다면 | If you need two-factor or company sign-in |
| `notYet.lead` | 회사 전용 서버로 구축하면 2단계 인증과 회사 계정 로그인을 넣어 드립니다. 일반 요금제에는 아직 없고, ISMS 같은 외부 보안 인증도 아직 받지 않았습니다. 꼭 필요한 조건이 있으면 알려 주세요. | When we build PlanQ on your own server, we add two-factor authentication and company account sign-in. The standard plans don't have them yet, and we haven't obtained external security certifications such as ISMS yet. If there is something you must have, let us know. |

`server.lead` 는 3-2 (3)의 열쇠 파일 분리가 운영에 반영된 뒤 넣는다(1단계). 영지식(결정 1)을 하게 되면 그때 «비밀 칸은 금고 암호를 켜면 PlanQ 도 열 수 없습니다» 를 더한다.

`measures.encryption.lead` 최종(3단계 뒤): 
- ko: «접속 열쇠와 비밀 칸, 급여·계좌·서명·목소리 특징값은 AES-256 으로 암호화해 저장하고, 화면과 응답에 다시 내보내지 않습니다. 무엇이 암호화되는지는 위 보관 기준에 적었습니다.»
- en: "Access keys, secret fields, pay, bank accounts, signatures and voice signatures are encrypted with AES-256 and never sent back to the screen or in responses. The storage standard above lists exactly what is encrypted."

`backup.lead` 최종(2단계 뒤):
- ko: «운영 데이터베이스는 매일 백업해 7일, 주간 백업은 4주 보관합니다. 백업 파일은 서버를 떠나기 전에 암호화하고, 푸는 열쇠는 서버에 두지 않습니다. 휴지통은 요금제별 30~365일 보관 뒤 영구 삭제합니다.»
- en: "The production database is backed up daily (kept 7 days) and weekly (kept 4 weeks). Backup files are encrypted before they leave the server, and the key that opens them is not kept on any server. Trash is kept 30–365 days depending on plan, then deleted permanently."

### 7-3. 메인 랜딩·다른 페이지에서 언급할 곳

| 자리 | 지금 | 바꿀 문구 (ko / en) | 때 |
|---|---|---|---|
| 기능 페이지 `featuresPage.foundation.security.lead` | 로그인 보안 · 워크스페이스 분리 · 변경 이력 · 비정상 접근 차단 | 로그인 보안 · 워크스페이스 간 데이터 분리 · 접속 열쇠와 비밀 칸 암호화 저장 · 변경 이력 보관. / Login protection · data separated per workspace · access keys and secret fields encrypted at rest · change history. | 1단계 |
| 메인 랜딩 — 기능 소개 아래 신뢰 띠(한 줄 3칸 + «보안 정책 보기» 링크) | 없음(바닥글 링크만) | ① 비밀번호·연결 정보는 암호화해 저장 / Passwords and connections stored encrypted ② 워크스페이스마다 분리, 매일 밤 자동 검사 / Separated per workspace, checked every night ③ 언제든 ZIP 으로 내려받기 / Download everything as a ZIP anytime | 1단계 |
| 요금 페이지 FAQ 한 항목 추가 | 없음 | Q. 비밀번호 같은 민감한 정보를 PlanQ 에 넣어도 되나요? / A. «비밀» 칸에 넣으면 암호화해 저장하고, 값은 가려지며, 누가 열어 봤는지 기록이 남습니다. 대화나 문서 본문에 적은 비밀번호는 일반 내용으로 저장되니 비밀 칸을 써 주세요. — Q. Can I keep sensitive things like passwords in PlanQ? / A. Put them in a "Secret" field: they're stored encrypted, kept hidden, and every view is logged. A password typed into a chat or document is stored as ordinary content, so use a Secret field. | 1단계 |
| Q info 기능 소개 | (비밀 칸 언급 없음 — 구현 때 확인) | 계정·접속 정보는 «비밀» 칸에 — 암호화 저장, 열람 기록. / Keep accounts and logins in "Secret" fields — encrypted, with a view log. | 1단계 |

**쓰지 않는 말**(사실이 아니거나 증명할 수 없음): «군사급 암호화» · «완벽한 보안» · «해킹 불가» · «PlanQ 직원도 볼 수 없습니다»(영지식 전) · «모든 데이터를 암호화» · «종단 간 암호화» · 받지 않은 인증 이름.

**장치**: 랜딩 문구가 실제보다 앞서 나가지 못하게, `/security` 의 «보관 기준» 구역 문구 키마다 «어느 기준표 항목이 `enc` 여야 하는가» 를 적은 작은 대응표를 두고 검사(`--category=dataclass`)가 같이 본다. 예: `securityPage.standard.personal` ↔ 급여·서명·지문이 모두 `enc`. 대응이 깨지면 빨강.

---

## 8. 단계별 실행 계획

순서 기준 = (줄어드는 위험) ÷ (드는 품). 각 단계는 따로 배포할 수 있고, 그 단계가 사실로 만드는 문구(6·7절)를 같이 켠다.

### 0단계 — 즉시 (반나절 · Fable 게이트 불필요)

| 할 일 | 파일 | 확인 |
|---|---|---|
| 랜딩 과장 문구 정정(7-1) | `dev-frontend/public/locales/{ko,en}/landing.json` | 빌드 · `/security` 에서 문구 · parity 가드 |
| 개발 서버 백업 폴더 권한 700/600 | **서버 방 일**(PlanQ 폴더 밖) | `stat` 로 권한 |
| `dev-backend/.env.bak*` 4개 정리(내용이 현재 `.env` 에 다 있는지 견준 뒤 삭제) | — | 파일 없음 |
| 운영 현재 상태 실측(읽기만): 운영에 `EMAIL_ENCRYPTION_KEY` 가 있는지 · 포트원/팝빌 평문 건수 · Q info/표 비밀 칸 건수 · PM2 로그 순환 | Irene 이 운영 접속 명령을 붙여 넣어야 함 | 숫자를 이 문서 부록에 적음 |

### 1단계 — 암호화 뼈대 + 남은 접속 열쇠 (★ Fable 게이트: 설계 확정 1회 + 완료 검증 1회)

| 할 일 | 파일 |
|---|---|
| 새 암호문 형식·열쇠 묶음·용도 열쇠(3-2) | `services/encryption.js`(기존 `encrypt/decrypt` 는 옛 형식 읽기로 유지 → 새 `seal/open`) · 새 `services/keyring.js` |
| 기준표 + 검사 2종(2-4) | 새 `config/dataClassification.js` · `scripts/guard-invariants.js`(`dataclass`) · 새 `scripts/check-ciphertext.js` |
| 응답 제외·감사 가림·회전 대상을 기준표에서 뽑기 | `models/index.js` · `services/auditService.js` · `scripts/reencrypt-secrets.js` |
| `cloudTokenCrypto` 의 «실패 = 평문» 추측 제거(머리말로 판정) | `services/cloudTokenCrypto.js` |
| 포트원·팝빌·플랫폼 웹훅 비밀 → `*_enc` | `models/Business.js` · `models/PlatformSetting.js` · `routes/businesses.js` · `routes/admin.js` · 결제 서비스 사용처 · 새 `scripts/migrate-payment-secrets-enc.js` |
| 표 비밀 칸 암호화 | `routes/records.js` · `services/recordRows.js` · 새 `services/secretCells.js`(Q info 와 같이 씀) |
| Q info 비밀 항목 — 서버 가림 + «보기» 문 + 기록 + 암호화 | `routes/kb.js` · `services/kbFields.js` · `services/kbClientView.js` · 화면 `pages/Knowledge/KnowledgePage.tsx` · `components/Knowledge/kbListShell.tsx` |
| `users.refresh_token` 옛 칸 비우기(읽는 코드 0 확인 뒤) | `models/User.js` · 마이그레이션 |
| 배포 사전 점검에 열쇠 파일 검사 | `scripts/deploy-planq.sh` |
| 화면 문구 6절 1·2·3·6·13·17 + 랜딩 7절 1단계분 | locales · 해당 화면 |

- **옮기는 순서(운영)**: ① 열쇠 파일 만들기 + 오프라인 사본 2부(Irene 직접 할 일) → ② 마이그레이션(새 칸 추가만 — 멱등, 코드보다 먼저, 배포 슬롯 등록) → ③ 코드 배포(새 값은 암호문으로 쓰고, 읽기는 «암호문 먼저 · 없으면 옛 평문») → ④ 일괄 옮기기 스크립트(미리보기 기본 · `--apply` · `--verify`) → ⑤ `check-ciphertext` 초록 → ⑥ **다음 배포에서** 옛 평문 칸 비우기(★ 되돌리기 어려움 — 그 전에 백업 + Fable 검증) → ⑦ 그다음 배포에서 칸 삭제.
- **되돌리기**: ⑥ 전까지는 옛 평문이 남아 있어 코드만 되돌리면 된다(단 ③ 이후 새로 넣은 값은 암호문에만 있으므로, 되돌릴 때 쓰는 `--revert`(암호문 → 평문 칸) 스크립트를 같이 만들고 개발에서 한 번 돌려 본다). JSON 셀(표·Q info)은 같은 칸 안에서 바뀌므로 `--revert` 가 유일한 길이다.
- **검증(실제 호출 + DB 증명)**:
  1. 실 HTTP(포트 3003) 로그인 → 결제 연동에 표지 값 `CANARY-<난수>` 저장 → 응답에 값 없음 · `…_set: true`.
  2. DB 원문: 그 칸이 `pq1:` 로 시작 · `LIKE '%CANARY-%'` 0건 · **개발 DB 를 통째로 덤프해 표지 값을 찾았을 때 0건**(가장 강한 증명 — 어느 칸·어느 기록에도 평문이 안 남았다는 뜻).
  3. 쓰는 쪽이 살아 있나: 포트원/팝빌 호출 경로에서 풀린 값이 넣은 값과 같은지.
  4. 비밀 칸: 목록 응답 «••••••» · «보기» 200 + 기록 1건 증가 · 그 자료를 못 보는 멤버 403 · 다른 워크스페이스 404/403 · 고객 계정 응답에 칸 자체 없음 · 내보내기 ZIP·Cue 문맥·ChatGPT/Claude 도구 응답에 표지 값 0건.
  5. 양성 대조군: 시험 행에 평문을 넣으면 `check-ciphertext` 가 빨강 → 지우면 초록. 기준표에서 한 줄을 빼면 `dataclass` 가드가 빨강.
  6. 열쇠 바꾸기 연습(개발): 2번 열쇠 추가 → 회전 → 1번 암호문 0건 → 1번 열쇠 제거 후 전 기능 정상.
  7. `node scripts/e2e/run.js --suite tenant` · `health-check` · `npm run build`.

### 2단계 — 백업 암호화 (★ Fable 게이트: 완료 검증 1회 — 잘못하면 «복구 못 하는 백업» 이 된다)

| 할 일 | 파일 |
|---|---|
| 공개키로 잠가 저장·전송 | `scripts/backup-planq-prod-db.sh` · `scripts/backup-planq-dev-db.sh` · `scripts/backup.sh`(파일 백업이 있으면) |
| 복구 연습 스크립트(임시 DB 에 풀고 행 수 대조) | 새 `scripts/restore-drill.sh` |
| 복구 절차 문서 고침 | `.claude/commands/복원.md` |
| 옛 평문 백업 삭제(복구 연습 성공 뒤) | 서버 방 일(개발 서버) + 운영 서버 |
| 랜딩 `backup.lead` · `standard.content.lead` 교체 | locales |

- 순서: 열쇠 쌍 만들기(Irene 기기에서 — 개인키가 서버에 닿지 않게) → 공개키만 운영·개발 서버에 → 스크립트 교체 → 첫 암호화 백업 → **복구 연습 성공** → 옛 평문 삭제.
- 되돌리기: 스크립트를 옛 것으로. 이미 만든 암호화 백업은 개인키로 계속 열 수 있다.
- 검증: 백업 파일 앞부분이 gzip 머리말이 아님(`file` 명령) · `zcat` 실패 · 개인키로 풀어 임시 DB 에 복구 → 테이블 수·주요 테이블 행 수 일치 · 양성 대조군(공개키만 있는 서버에서 풀기 시도 → 실패해야 정상).

### 3단계 — 바꿀 수 없는 정보(S2) (★ Fable 게이트: 완료 검증 1회)

| 할 일 | 파일 |
|---|---|
| 급여액 암호화(+ 시급 사용처 실측 후 결정) | `models/BusinessMember.js` · `routes/businesses.js` · `services/memberCost.js` · 마이그레이션 |
| 서명 이미지 암호화 | `models/SignatureRequest.js` · `services/signatureItems.js` · `signedDocument.js` · `signatureList.js` · `routes/signature*.js` · `documents.signature_data` 사용처 |
| 목소리 지문 암호화(Q note 전용 열쇠) | `q-note/services/voice_fingerprint.py` · `voice_profile.py` · `database.py` · Q note 설정 |
| 화면 문구 6절 9·11·12 + 랜딩 최종 `encryption.lead` · `standard.personal.lead` | locales |

- 옮기기: 서명 104건·지문은 건수가 적어 **일괄 스크립트**(미리보기 → 적용 → 검증). 급여는 새 칸 → 옮김 → 옛 칸 비움(1단계와 같은 두 번 배포).
- 검증: 덤프에서 표지 값 0건 · 서명 완료 문서가 전과 똑같이 그려짐(서명 전·후 화면과 PDF) · 화자 자동 이름 붙이기가 전과 같은 사람을 고름(같은 녹음으로 전·후 비교) · 원가 계산 결과가 전과 같은 숫자(급여 → 시간당 원가 검산 3건).

### 4단계 — 링크 열쇠 해시화 · 연락 정보 줄이기 · 본문 속 비밀 안내 (★ Fable 게이트: 공개 주소가 바뀌므로 설계 1 + 검증 1)

| 할 일 | 비고 |
|---|---|
| 초대·공유·설문·서명·명함 토큰 → `token_hash`(+ 다시 보여줄 것은 `token_enc`) | 공개(무인증) 주소의 찾기 방식이 바뀐다. **이미 나간 링크가 한 개도 끊기면 안 된다** — 옮긴 뒤 옛 링크 표본을 실제로 열어 확인 |
| 로그인 기록의 IP·기기 정보 90일 뒤 비우기 | 보관기간·삭제 실행 = 되돌리기 어려움 |
| 로그 점검 스크립트(4-4) | 밤 점검 연결 |
| 본문 속 비밀 ①안내 + ③가림 넓히기(5절) | `services/secretMask.js` 를 번역·임베딩·알림·미리보기·에이전트 응답 경로에 연결 · 입력칸 안내 |
| 화면 6절 14(안내) · 랜딩 `standard.contact.lead`·`keys.lead` 최종 | |

### 5단계 — 비밀 조각으로 보내기 (채팅 «비밀 칸에 넣고 보내기») — 새 기능, 기능 설계부터

### 6단계 (선택) — 금고 암호(영지식) · 외부 열쇠 서비스 — 결정 1 에 따라

### 이번 범위 밖이지만 우선순위 의견
계정이 털리는 사고(비밀번호 재사용·피싱)는 위의 어떤 저장 암호화로도 못 막는다. **2단계 인증(2FA)** 이 그 사고를 막는 장치이고, 보안을 따지는 고객이 가장 먼저 묻는 항목이다. → **2026-12-29 Irene 승인, 2단계까지 만듦(스위치 꺼짐 · 회사 규칙은 3단계)** — `docs/ACCOUNT_SECURITY_DESIGN.md`(진행 표).

### Fable 게이트가 걸리는 것 모음
| 단계 | 왜 되돌리기 어려운가 |
|---|---|
| 1 | 암호문 형식·열쇠 구조는 한 번 정하면 모든 데이터가 따른다 · 운영 비밀값 옮기기 · 옛 평문 비우기 · 응답 제외 목록(보호 영역) 변경 |
| 2 | 백업이 안 풀리면 사고 때 복구가 없다 |
| 3 | 급여·서명·지문 옛 값 비우기 · 급여 계산 경로 |
| 4 | 공개(무인증) 주소의 판정 변경 · 삭제 실행 |
| 5·6 | 새 기능·열쇠를 잃으면 복구 불가 |
| 0 · 화면 문구 · 랜딩 문구 | 게이트 없음(자체 검증) |

---

## 9. Irene 이 정할 것 (3가지)

**1. 비밀 칸에 «고객만 아는 금고 암호»(PlanQ 도 못 여는 방식)를 만들까요?**

| 선택 | 결과 |
|---|---|
| A. 만들지 않는다 — 서버 암호화(1~3단계)까지만 | 가장 빠르다. «DB·백업이 새도 못 읽는다» 까지 말할 수 있다. «우리도 못 본다» 는 말은 못 한다 |
| **B. 1~3단계를 먼저 끝내고, 그 뒤 «선택 기능» 으로 만든다(권고)** | 원하는 워크스페이스만 금고 암호를 켠다. 켠 곳은 «PlanQ 도 열 수 없음» 이 사실이 된다. 대가: 암호를 잊으면 복구 불가 · Cue/AI 연결이 그 값을 못 읽음 · 앱 전부에 같은 기능 필요(큰 공사) |
| C. 지금 바로, 모든 비밀 칸에 기본으로 | 가장 강하지만 모든 고객이 암호 분실 위험을 지고, 급한 구멍(백업·평문 열쇠)이 뒤로 밀린다 |

권고 **B** — 급한 구멍부터 막고, 영지식은 보안을 따지는 고객에게 파는 «선택 기능» 으로 둔다. 실제 요청이 오기 전에는 착수하지 않는다.

**2. 백업을 푸는 열쇠(개인키)를 어디에 둘까요?**

| 선택 | 결과 |
|---|---|
| **A. 어느 서버에도 두지 않는다 — Irene 의 비밀번호 관리 앱 + 다른 곳 1부(권고)** | 서버가 다 털려도 백업은 못 연다. 대신 복구할 때 Irene(또는 사본을 가진 사람)이 열쇠를 꺼내 줘야 한다 — Irene 이 연락 안 되는 시간에는 복구가 늦어진다 |
| B. 개발 서버에 둔다 | 복구가 빠르다. 그러나 백업 파일과 푸는 열쇠가 같은 서버에 있게 되어 지금과 거의 같다 |
| C. 운영 서버에만 둔다 | 개발 서버가 털리는 경우는 막는다. 운영 서버가 통째로 죽으면 열쇠도 같이 죽는다(백업의 목적이 사라짐) — 그래서 어차피 오프라인 사본이 필요하다 |

권고 **A**, 사본은 lua 에게 1부(복구를 실제로 하는 사람). 누구에게 둘지는 Irene 이 정한다.

**3. 대화에 비밀번호를 적으려 할 때 어디까지 할까요?**

| 선택 | 결과 |
|---|---|
| A. 안내만(4단계) — «이 방 모두가 봅니다» 한 줄, 그대로 보낼 수 있음 | 빠르다. 습관은 조금 바뀌지만 적힌 비밀번호는 여전히 평문 |
| **B. 안내 + «비밀 칸에 넣고 보내기»(4단계 → 5단계)(권고)** | 고객이 쓰던 방식(대화로 비번 전달)을 유지하면서 값은 암호화되고 열람 기록이 남는다. 새 기능 설계·구현이 필요 |
| C. 비밀처럼 보이면 보내기를 막는다 | 가장 강하지만 오탐 때 일을 막는다(계좌번호·주문번호가 카드 번호처럼 보이는 경우). 불만이 날 가능성이 높다 |

권고 **B** — 막지 않고, 더 안전한 길을 한 번의 누름으로 준다.

---

## 부록 A. 조사 문서에 더하거나 고칠 사실 (이번 설계 중 코드로 확인)

| # | 사실 | 근거 | 확인 수준 |
|---|---|---|---|
| 1 | Q info «비밀» 항목 값은 `kb_documents.custom_values`(JSON)에 있다 — 목록 문서 2절은 표(`q_record_rows`)만 적었다 | `routes/kb.js` 1374~1388, `services/kbFields.js` | 코드 |
| 2 | Q info 멤버용 목록 응답이 `custom_values` 를 그대로 싣고, 서버 쪽 가림·«보기» 기록이 보이지 않는다(가림은 화면 `KnowledgePage.tsx` 2339·`kbListShell.tsx` 136) | `routes/kb.js` 127 · kb.js 안에 mask/reveal 없음 | **코드 읽기만 — 실호출로 확인 필요**(1단계 첫 일) |
| 3 | 표 비밀 칸은 서버 가림 + «보기» 문 + `q_record_audits` 기록이 있다. 볼 수 있는 사람 = 그 문서를 볼 수 있는 멤버 전원 | `routes/records.js` 60~77 · 396~418 | 코드 |
| 4 | 열쇠 바꾸는 스크립트 대상이 3개 테이블뿐(Stripe·SNS·S3·AI 앱·급여·환불 계좌 없음) · `business_cloud_tokens` 칸 이름이 모델과 다름 | `scripts/reencrypt-secrets.js` TARGETS · `models/BusinessCloudToken.js` 21 | 코드 |
| 5 | `cloudTokenCrypto.readSecret` 은 풀기 실패를 옛 평문으로 보고 다시 암호화한다 — 열쇠가 어긋나면 암호문을 겹쳐 잠근다 | `services/cloudTokenCrypto.js` | 코드 |
| 6 | 개발 `.env` 에 `EMAIL_ENCRYPTION_KEY` 줄이 없다(임시 열쇠로 동작) · `.env.bak*` 4개 | 키 이름만 조회 | 실측 |
| 7 | 개발 서버의 운영 백업: 15개 · 파일 664 · 폴더 775 · 최신 2026-12-14 03:30(345MB) | `ls -la` · `stat` | 실측 |
| 8 | 외부 AI 로 갈 때 가리는 `maskSecrets` 호출처는 Cue 두 곳뿐(`cue_orchestrator`·`cue_context`) — 번역·임베딩·알림 경로에는 없다 | `grep maskSecrets` | 코드(번역·임베딩이 실제로 본문을 외부로 보내는 경로는 4단계에서 실측) |
| 9 | 운영 서버의 현재 열쇠 상태 · 운영의 포트원/팝빌/비밀 칸 건수 · 호스팅 볼륨 암호화 · PM2 로그 순환 | — | **확인 못 함**(0단계) |

## 부록 B. 이 설계가 하지 않는 것
- 2단계 인증·기기 관리 — `docs/ACCOUNT_SECURITY_DESIGN.md`. SSO·외부 인증(ISMS) — 별도.
- 침입 탐지·서버 방화벽·SSH 정책 — 서버 공용 영역(`~/dev-server`), PlanQ 방 밖.
- 고객 공개 범위·보안등급 규칙 변경 — 그대로 둔다.
- 코드·DB·설정 변경 — 이 문서는 설계만 했다.
