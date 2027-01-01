# 예민한 값 암호화 설계 — 개인정보 3·4단계 (2027-01-01 · [Fable] 설계 · D165)

> 목표: **«꼭 필요한 것만 받고, 예민한 값은 모두 암호화해 보관합니다»** 를 사실로. 조사 정본 `PRIVACY_DATA_AUDIT_2026-12-31.md`(2-4·3절), 열쇠 설계 `PLATFORM_SECURITY_DESIGN.md` 3-2.
> 막는 위협: **DB·백업이 새는 것(읽기)**. 서버 파일(열쇠)까지 털리면 같이 털린다 — 그렇다고 밝힌다. DB 에 «쓰는» 공격자는 범위 밖.
> 전제(1·2단계 끝): 운영 열쇠 파일 + 서버 밖 사본 + 복구 연습 통과 + 백업 잠김. **W 단계(5절) 전에 `seal-secrets.js` 점검 exit 0 과 사본 유무를 다시 확인**한다(연락처는 열쇠를 잃으면 못 찾는다).
> 개발 DB 실측(01-01): clients 258(한 회사 최대 179 · 전화 11 · 메모 23) · client_contacts 11 · 급여 행 6/59/2/6 · 월급·시급 0 · 서명 이미지 108(평균 7.8KB · 최대 278KB) · 링크 열쇠 22칸 값 약 1,330 · audit_logs 229,483(예민 키 이름 731).

## 1. 공통 장치 — 새로 만드는 것은 셋뿐

**(1) `services/sealedAttrs.js` — 읽기·쓰기 단일 지점.** 기준표(`config/dataClassification.js`)의 `how:'attr'` 항목을 읽어 `models/index.js` 에서 `install(sequelize)` 한 번. 모델 파일·호출부는 안 고친다.
- **제자리 암호화**: 칸 이름은 그대로, 칸을 넓히거나 글자 칸으로 바꾸고 pq1 암호문을 그 칸에 둔다. 그래서 `IS NULL` 판정(`invite_token IS NOT NULL` — `usageAnalytics/report.js` SQL·`me_invites.js`·`clientAccess.js` · `statement_amount != null`)·`attributes:[…]`·화면 응답이 그대로 돈다. 새 칸은 **찾기용 지문 칸**뿐.
- setter: `keyring.seal(값, 용도, '<표>.<칸>')` + 같은 행의 지문 칸(`*_bidx`·`*_hash`)을 같이 쓴다(null 이면 둘 다 null). 길이 한도(`maxLen`)는 setter 가 검사 — DB 가 더는 잘라 주지 않는다. getter: `openOrLegacy`. **풀기 실패는 던진다**(null 로 읽혀 저장되면 암호문을 덮어쓴다).
- `kind`: `text` · `money`(저장 전 `Number(v).toFixed(2)` → 왼쪽 공백 20자 채움 = 자릿수가 암호문 길이로 새지 않게 · 읽을 때 trim 한 문자열 = 옛 DECIMAL 과 같은 모양) · `json`(JSON 글자열을 잠가 JSON 칸에 글자 값 하나로).
- `afterFind`: `raw:true` 맨 위 행의 예민 칸은 여기서 풀어 준다(`exportSerializers.chunks`·`clientContacts.js:191` 이 raw 로 읽는다). **raw + include 안의 예민 모델은 금지**(4절 훅이 던짐).
- AAD = `용도|표.칸`(keyring 기존 규칙). 행 번호는 묶지 않는다 — INSERT 전에 id 가 없고 일괄 수정(`Model.update`)이 setter 한 번으로 여러 행을 쓴다. 다른 칸으로 옮겨 붙이기는 막힌다.

**(2) `keyring.js` 추가** — ① 용도 `link` 추가(링크 열쇠 암호문) ② `fingerprint(값, aad)` = `'<열쇠번호>.' + base64url(HMAC-SHA256(용도 index 열쇠, aad|값))` · `fingerprints(값, aad)` = 묶음의 모든 번호로 계산한 목록(회전 중 조회용) ③ 용도 열쇠 캐시(지금은 부를 때마다 HKDF).

**(3) 단계 스위치 `config/sealStage.js`** — 묶음별 `off → read → write → final`(코드 상수 · 한 줄 커밋 = 한 배포).
| 단계 | 쓰기 | 읽기 | 찾기(지문·해시) |
|---|---|---|---|
| read | **평문** + 지문 | pq1·평문 둘 다 | 지문 **또는** 평문 일치 |
| write | pq1 + 지문 | 둘 다 | 같음 — 단 **들어온 값이 `pq1:` 로 시작하면 평문 일치를 하지 않는다**(새어 나간 암호문을 열쇠로 쓰는 길) |
| final | pq1 + 지문 | 둘 다(평문을 만나면 오류 로그+집계) | 지문만 |
read 단계에서 사용자가 `pq1:` 로 시작하는 글을 넣으면 그 값만 바로 잠근다(나중에 «암호문인데 안 풀림» 이 되지 않게).

## 2. 칸별 표 (기준표에 이대로 등록 — `enc(등급,'attr',{purpose,kind,…})`)

| 묶음 | 표.칸 | 지금 → 바꿈 | 용도·kind | 찾기 |
|---|---|---|---|---|
| **B1 돈** | business_members.`hourly_rate`·`monthly_salary` | DECIMAL → VARCHAR(128) | pii·money | 없음(SQL 합계·정렬 0곳 확인) |
| | contract_pay_lines.`amount` · payroll_entries.`gross_total`·`taxable_total`·`nontaxable_total`·`deduction_total`·`net_total` · payroll_entry_lines.`draft_amount`·`statement_amount`·`final_amount` · payroll_runs.`gross_total`·`deduction_total`·`net_total` | DECIMAL → VARCHAR(128) | pii·money | 없음. `amount` 의 NOT NULL·기본 0 은 setter 가 0 을 잠가 유지 |
| | payroll_runs.`totals_by_currency`·`statement_extract_json` · payroll_entries.`statement_warnings` | JSON 그대로 | pii·json | 없음 |
| | payroll_people.`note` · payroll_entries.`note` · employment_contracts.`note` | VARCHAR(500) → TEXT | pii·text(500) | 없음 |
| **B2 서명** | signature_requests.`signature_image_b64` | LONGTEXT 그대로 | pii·text | 없음 |
| | signature_requests.`item_images` · documents.`signature_data` | JSON 그대로 | pii·json | 없음 |
| **B3 목소리** | qnote.db voice_fingerprints.`embedding` · speaker_embeddings.`embedding` | BLOB 1024B → 1057B | bio(파이썬 · 아래) | 없음(전부 읽어 비교 — 지금과 같음) |
| **C1 고객** | clients.`phone`·`billing_contact_phone` | VARCHAR(40) → (255) | pii·text(40) | `phone` 만 + `phone_bidx` VARCHAR(64) · 색인 (business_id, phone_bidx) |
| | clients.`notes` | TEXT 그대로 | pii·text | 없음 |
| | client_contacts.`mobile`·`phone` | VARCHAR(40) → (255) | pii·text(40) | `mobile_bidx`·`phone_bidx` · 색인 (business_id, …) |
| | client_contacts.`address`·`memo` | VARCHAR(300·500) → TEXT | pii·text(300·500) | 없음 |
| **C2 그 밖의 사람 전화** | users.`phone`(20→255) · workspace_inquiries.`phone`(40→255) · contact_inquiries.`from_phone`(50→255) · messenger_contacts.`phone_e164`(20→255 · 기존 `phone_hash` 는 이미 열쇠 섞은 해시라 그대로) | 넓힘 | pii·text | 없음(이 칸으로 찾는 코드 0 — 훅이 다시 확인) |
| | saved_name_cards.`snapshot`(json)·`memo`(500→TEXT) | | pii·json / text | 없음 |
| **D1 초대·서명 링크**(3단계) | business_members·clients·project_clients.`invite_token`(100→255) · signature_requests.`token`(64→255) | 넓힘 | link·text | `<칸>_hash` VARCHAR(64) **UNIQUE** = fingerprint |
| **D2 공유 링크**(4단계) | 기준표 phase 4 의 나머지 18칸(`share_token` 12 · kb_share_bundles·report_shares·survey_recipients.`token` · name_cards.`public_token` · q_records.`survey_token` · export_jobs.`download_token` — 32·64 → 255) | 넓힘 | link·text | `<칸>_hash` UNIQUE(기존 토큰 칸 unique 색인은 final 에서 뺌) |
| **F12 사본** | audit_logs.`old_value`·`new_value` 속 위 칸 값 | 값 → `"[sealed]"`(칸 이름은 남김) | — | 6절 |

**넣지 않는 칸(기준표에 `plain`+까닭)**: clients.`biz_address*`·businesses.`phone`·`address`·platform_settings.`company_phone`(청구서·공개 화면에 찍어 내보내는 회사 정보) · name_cards.*(본인이 공개하려 만든 명함) · guest_links.`contact_name`·`contact_email`·signature_requests.`signer_*`·`signed_ip`(이름·이메일 = 묶음 E, IP 는 증빙) · client_interactions.`body`·clients.`summary*`·`content_snapshot`(본문 = 묶음 F).

**B3 (Q note · 파이썬)** — `q-note/services/sealed_blob.py`(`cryptography` AES-GCM, 이미 설치됨). 모양 `b'PQ1B' + 열쇠번호 1바이트 + iv12 + 암호문 + 태그16`, AAD `bio|<표>.embedding`. 판정: 길이 1024 = 옛 평문 · 1057 + 머리말 = 암호문 · 그 밖 = 오류. 붙이는 곳은 `services/voice_fingerprint.py` 의 `embedding_to_blob`·`blob_to_embedding` 두 함수(호출 18곳은 안 고침 — 표 이름을 인자로 추가). 열쇠: **계산된 bio 열쇠만** `/opt/planq/secrets/qnote-bio.json`(600 · `{current, keys:{번호: hex}}`) — `node scripts/qnote-bio-key.js --write` 가 으뜸 열쇠에서 만들어 쓴다(값 출력 안 함). Q note 는 으뜸 열쇠를 읽지 않는다. 같은 단계 스위치(`QNOTE_SEAL_STAGE` read/write/final), 도구 `q-note/scripts/seal_voice.py check|apply|rotate|revert`. Node 가 만든 시험 암호문을 파이썬이 푸는 교차 검사 1건 필수(열쇠 계산이 같은지).

## 3. 걸림돌별 처리 (코드로 확인한 것)

| 곳 | 지금 | 바꿈 |
|---|---|---|
| 전화 부분 검색 `routes/sale.js:72`·`services/saleInbox.js:629` | `phone LIKE %q%` | **화면 동작 그대로 둔다.** `services/clientPhone.js idsByPhoneFragment(businessId, q)`: q 가 숫자·`+-() ` 뿐이고 숫자 3자 이상일 때만, 그 회사의 전화 있는 고객(id·phone, 최대 5,000)을 읽어 풀고 숫자열 포함으로 거른 id 를 `{id:{[Op.in]}}` 로 OR 에 넣는다. 그 밖의 q 는 전화에 맞을 수 없으므로 전화 조건을 뺀다. 5,000 초과 회사는 `phone_bidx` 전체 일치만 + 로그 |
| 중복 판정 `saleCommon.js:241`·`clientContacts.js:192` | 2,000·5,000행 읽어 코드 비교(넘으면 조용히 놓침) | `phone_bidx IN fingerprints(normPhoneDigits(전화))` 한 번 — 한도 사라짐. read·write 단계는 지문 없는 행용으로 옛 길을 같이 돈다 |
| 복사 `sale_contacts.js:268` · 일괄 수정 `accountAnonymize.js:43`·`workspacePurge.js:110-122` · `shareTokenCleanup` | 인스턴스·`Model.update` | 고칠 것 없음 — setter 가 다시 잠그고 지문도 같이 비운다. **단 `Model.update({…},{where})` 에서 setter·지문이 도는지 시험 T1 로 증명**(Sequelize 6.37 `sideEffects` 기본값에 기댄다) |
| raw 읽기 `exportSerializers.js:82,96,216` · `clientContacts.js:191` | `raw:true` | `afterFind` 가 풀어 줌 — 내보내기 파일에 평문이 나오는지 검사 |
| 급여 `memberCost.js:39`·`businesses.js:974-1064` · payroll 서비스 | 모델로만 읽고 `Number()` | 고칠 것 없음. 범위 검사는 라우트에 이미 있음(`RATE_MAX`) |
| 회계 내보내기 `accountingExport.js:50` | 전화·메모 안 읽음(biz_address 만) | 없음 |
| 외부 AI `agent/tools/directory.js:33,64,116` | 목록·상세 모두 전화 | 목록(64)에서 `phone` 뺌, 상세만(조사 2-2) |
| 초대 링크 찾기 `services/invites.js:33,60,81` · `routes/projects.js:3713,3741` | `where:{invite_token}` | `services/linkToken.js findByToken(Model, 칸, 토큰)` 한 문. 다시 보내기(`client_invites.js:300`·`projects.js:3445`·`me_invites.js:152`)는 getter 가 원문을 줘서 그대로 |
| 서명 링크 `signatureCore.js:15`(한 문) · 독촉·목록 `sign_url` · `signViewKey.js:25` | `where:{token}` · `sr.token` | 찾기만 `findByToken`. `sr.token` 을 쓰는 곳은 그대로 — **보기 열쇠 HMAC 입력이 바뀌면 열린 화면이 끊긴다** |
| 공유 링크 찾기 51곳(`posts`·`invoices`·`docs`·`files`·`kb`·`ogMeta` …) · 화면 25파일이 응답의 토큰으로 «링크 복사» | `where:{share_token}` | 찾기만 `findByToken` 으로(기계 치환 — 4절 훅이 남은 곳을 잡음). 응답·화면은 안 고침 |
| 응답에 새 칸 | — | `models/index.js` 전역 toJSON 이 `*_bidx`·`*_hash` 를 뺀다 |
| 모델 `type` | DECIMAL·STRING(40) | 모델 정의도 같이 바꾼다(`sync-database` 가 되돌리지 않게) |

## 4. 놓친 곳을 기계로 잡는다 (셋 다 필요 — 하나는 모양, 하나는 결과, 하나는 글자)

1. **조회 모양 훅(실행 중)** — `sealedAttrs` 가 `beforeFindAfterOptions`·`beforeCount`·`beforeBulkUpdate`·`beforeBulkDestroy` 에서 `where`(include·Op.and/or 안까지)·`order`·`group`·`literal/col` 글자를 훑는다. 예민 칸에 **null 비교가 아닌 조건**·정렬·묶기, raw+include 가 있으면: 개발·시험 = `SealedQueryError` 던짐 / 운영 = 오류 로그 + 집계(멈추지 않음). 이름이 흔한 칸(`phone`·`notes`)도 **모델 기준**이라 헛빨강이 없다.
2. **나가는 글 검사(실행 중)** — `server.js` 의 응답 직렬화 한 곳에서 본문에 `"pq1:` 이 있으면 개발·시험 = 500 + 경로 로그 / 운영 = 로그+집계. 메일 본문(`emailService`)·내보내기 파일도 같은 검사. → raw SQL·`dataValues` 로 새는 암호문을 결과에서 잡는다.
3. **글자 가드 `guard-invariants --category=sealed`** — ① 기준표 `attr` 칸 ↔ 모델 칸·칸 길이·지문 칸 존재 ② SQL 글자열에 (표 이름 ∧ 예민 칸 이름)이 같이 나오면 실패(허용 목록 = `seal-secrets`·이행 스크립트, 까닭 필수) ③ `getDataValue('<예민 칸>')`·`dataValues.<예민 칸>` 은 `sealedAttrs.js` 밖 금지 ④ `SENSITIVE_NAME` 에 `phone|mobile|hourly_rate|wage` 추가 + 사람 표(clients·client_contacts·users·saved_name_cards·payroll_people …)의 `address|memo|note` 칸은 기준표 등록 필수 ⑤ `sealStage` 가 final 인 묶음은 dataclass 평문 대기 0 ⑥ q-note: 두 표의 `embedding` 을 만지는 파일은 두 도우미만 쓰고 `np.frombuffer` 직접 호출 0. **양성 대조군**: 위반 하나씩 심어 빨강 확인(①~⑥·훅·응답 검사 각각).
4. **한 바퀴 검사 `scripts/checks/sealed-roundtrip.js`** — 기준표의 `attr` 칸마다: API 로 저장 → DB 원값이 `pq1:` → API 재조회 일치 → (전화) 부분 검색·중복 판정 적중 → 내보내기에 평문 → 감사 기록에 값 없음. 새 칸을 등록하면 자동으로 대상이 된다.

## 5. 이행 순서 · 배포 횟수 · 되돌리기

`scripts/migrate-privacy-seal.js --group <묶음>`(멱등 · 칸 넓힘·지문 칸·색인) + `seal-secrets.js` 를 `attr` 칸까지 넓힘(`--group` · 점검은 «값 있음 ⇒ 지문 있음» 도 잼 · `--rotate` 는 지문도 다시 계산).

| 배포 | 하는 일 | 옛 코드와 | 되돌리기 |
|---|---|---|---|
| **R**(read) | 칸 넓힘 + 지문 칸 추가 → 코드(단계 read) → `seal-secrets --apply --index-only`(지문 백필) → 점검 | 칸이 넓어진 것뿐 — 옛 코드가 그대로 읽고 쓴다(DECIMAL→글자 칸도 옛 코드는 `Number()` 로 읽음) | 코드만 되돌림. 스키마는 둔다 |
| **W**(write) | 백업 확인 → 코드(단계 write) → `seal-secrets --apply --group …` → 점검 평문 0 | R 코드는 암호문을 읽는다 | **R 로 되돌리기 = 코드만.** R 보다 앞으로 가려면 먼저 `seal-secrets --revert --group …`(평문 복원) — `배포.md` 롤백 절차에 한 줄 |
| **F**(final) | 점검 0 이 한 배포 주기 유지된 뒤: 단계 final(평문 일치 찾기 제거) · 토큰 칸 옛 unique 색인 제거 · dataclass 래칫 0 · 감사 사본 가림(`redact-audit-copies.js --apply`) | W 코드와 같음 | 코드만(감사 가림은 **못 되돌림** — 잠긴 백업이 유일한 사본) |

- 운영 배포 **최소 3번**(R→W→F, 각 사이에 운영에서 점검 통과). 묶음마다 스위치가 따로라 어느 묶음이든 혼자 R→W→F 로 갈 수 있고, 한 배포에 여러 묶음의 같은 단계를 실어도 된다. **한 배포에 같은 묶음의 두 단계를 싣지 않는다**(옛 코드가 암호문을 읽는 창이 그때만 생긴다).
- 운영 명령(이행·백필·bio 열쇠 파일 만들기·Q note 재시작)은 배포 슬롯에 등록 — 작업방은 실행하지 않는다.
- «평문 비우기» 는 제자리 방식이라 백필이 곧 비우기다. 따로 지울 칸이 없다.

## 6. 감사 기록 사본 (F12)
`services/auditService.js` 한 문(호출 807곳은 안 고침): 기준표 항목에 `audit:['client', …]`(그 칸이 실리는 target_type)를 적고, `redactSealed(targetType, 값)` 이 그 대상의 예민 키 값을 `"[sealed]"` 로 바꾼다(중첩·배열 안까지). 급여 대상(`employment_contract`·`payroll_run`·`payroll_entry`·`payroll_entry_line`·`business_member`)은 키 모양 `(amount|_total|salary|hourly_rate|totals_by_currency)$` 로. 키 이름을 전역으로 가리지 않는다 — `payment.amount`·청구서 `notes` 는 `adminPaymentView` 등이 읽는다. 어떤 대상이든 `pq1:` 로 시작하는 값은 `***`. 옛 행: `scripts/redact-audit-copies.js check|plan|apply`(같은 함수로 다시 씀). 대상 확인용 개발 실측: client.updated 26 · client.deleted 38 · client.registered_managed 3 · payroll.contract_* 21 · payroll.run_confirm 11 · member.rate.update 3 · user.profile_update 1 · messenger.connect 5 · agent.create_client_inquiry 3. `customer_entry.update` 611건은 회사 공개 카드(넣지 않는 칸)라 그대로.

## 7. 하지 않는 것과 까닭
- **링크 열쇠를 «해시만» 으로 두지 않는다 — 22칸 전부 해시(찾기) + 암호문(다시 보여 주기).** 초대·서명은 다시 보내기·독촉·보낸 사람의 링크 복사가 원문을 쓰고, 공유는 화면 25파일이 «링크 복사» 로 다시 보여 준다. 해시만이면 이미 나간 링크는 열려도 다시 보낼 때 새 링크가 되어 앞서 보낸 메일이 죽는다. 해시만이 더 센 경우는 열쇠 파일까지 털렸을 때뿐이고 그때는 다른 값도 같이 털린다. 이미 나간 링크는 토큰 값이 안 바뀌므로 전부 계속 열린다.
- **전화 검색을 «전체·끝 4자리» 로 줄이지 않는다**(조사 2-4 C 안을 바꿈). 끝자리 지문 칸은 같은 끝자리끼리 묶여 보이는 정보를 DB 에 남기고 화면 동작도 바뀐다. 한 회사 고객 수(개발 최대 179)에서는 풀어서 거르는 쪽이 싸고 동작이 같다.
- 이름·이메일(E)·본문(F)·파일은 잠그지 않는다 — 조사 2-4 그대로, 문구 아래 범위 글에 밝힌다.
- AAD 에 행 번호를 묶지 않는다(1절). · 지문에 열쇠 없는 sha256 을 쓰지 않는다(전화는 경우의 수가 작아 거꾸로 찾힌다). · 옛 DECIMAL 칸을 남기고 새 칸을 더하지 않는다(두 칸이 어긋난다).
- 운영에서 훅·응답 검사가 요청을 막지 않는다(로그+집계) — 놓친 조회 하나로 화면이 죽는 것이 더 나쁘다. 풀기 실패만 던진다.

## 8. 성능 (개발 건수 기준 추정)
AES-GCM 풀기 1건 2~5µs(용도 열쇠 캐시 뒤). 고객 목록 50행 × 3칸 ≈ 0.5ms 미만 · 전화 부분 검색은 회사당 전화 행 수만큼(개발 합계 11 · 상한 5,000 ≈ 30~60ms, 숫자 검색일 때만) · 서명 이미지 최대 278KB ≈ 0.5ms, 저장 크기 +33% · 링크 찾기는 HMAC 1번 + UNIQUE 색인 1번 · 급여 59줄 무시 가능. 백필: 링크 약 1,330 · 고객 약 50값 · 서명 108 — 각 1초 안. 감사 가림은 229,483행 한 번 훑기(개발 수십 초 · 운영 12,736행). 칸 넓힘 ALTER 는 가장 큰 표가 files 11,060 · email_threads 10,350 행 — 초 단위.

## 9. 4단계
- **D2 공유 링크 18칸** — 2·3·5절 그대로(R→W→F).
- **AI 로 나가는 비밀번호 가림** — 문은 셋: ① `services/llm.js` `callLLM`·`callLLMImage`(글 부분)·`embed` ② `services/cueAgent/agentClient.js`(Anthropic) ③ 외부 AI 연결 응답 `services/agent/execute.js` 의 결과 봉투. 규칙은 `utils/secretPatterns.js` 한 벌 그대로.
  - ①②: 모든 역할의 글을 보내기 직전에 가리고(캐시 키는 가린 뒤 계산) 가린 수가 1 이상이면 `maskNotice` 를 한 번 붙인다. `cue_context`·`cue_task_executor` 의 개별 호출은 지운다(두 번 가림 방지).
  - **번역·고쳐 쓰기처럼 결과가 같은 사람에게 돌아가는 용도는 «자리표 → 되돌리기»**: 값을 `⟦S1⟧` 로 바꿔 보내고 응답에서 되돌린다(스트리밍은 `⟦` 부터 모아 두었다 치환). 대상 용도는 `llm.js` 상수 `RESTORE_PURPOSES` 한 곳. 요약·업무 추출·Cue 답은 되돌리지 않는다(비밀이 요약·업무로 번지지 않게). 안 하면 «와이파이 비번» 이 든 글의 번역이 가려져 돌아온다 = 기능 회귀.
  - ③: 결과의 글자 값만 가린다. 키가 `(^|_)(id|ids|url|link|href|cursor)$` 인 값은 건드리지 않는다(주소의 긴 토큰이 «키 모양» 에 걸려 링크가 깨진다). 입력(쓰기 도구 인자)은 가리지 않는다.
  - 범위 밖: Q note(파이썬)의 회의 글 → OpenAI·Deepgram, 이미지·첨부 안의 값. «알아 두실 점» 에 그대로 둔다.

## 10. 검사 목록 — 전부 참이면 끝
**3단계(문구 게시 조건)**
1. 운영에서 `seal-secrets.js`(전 표 한 번) exit 0 — B1·B2·C1·C2·D1 평문 0 · 못 푼 것 0 · 값 있는데 지문 없는 행 0. `seal_voice.py check` 평문 0.
2. `guard-invariants --category=sealed`·`dataclass` 초록 + 양성 대조군 기록. dataclass phase 3 평문 대기 0.
3. `sealed-roundtrip.js` 전 칸 통과(폰·데스크탑 무관 — API 검사). 시험 T1: `Model.update`·`bulkCreate`·`upsert` 가 setter·지문을 탄다.
4. e2e 전체가 훅·응답 검사를 켠 채 `SealedQueryError` 0 · `pq1:` 응답 0. 운영 집계 0(W 뒤 한 주기).
5. 실호출: 고객 전화 저장→부분 검색(«1234»·«010-12»)·명함 다시 들이기(중복 안 생김)·청구 담당으로 복사·고객 내보내기·회사 삭제(purge)·계정 익명화 / 급여 한 회차 초안→확정→명세서 합계 일치 + `check-payroll-calc.js` / 원가 통계 값이 이행 전과 같음 / 서명 그리기→완료 PDF·이미지 GET·칸 2개.
6. 링크: **이행 전에 만든** 초대·서명 링크가 W·F 뒤에도 열림 · 다시 보내기의 링크가 같은 값 · 없는 토큰 404 · DB 의 암호문 글자를 토큰으로 넣으면 404 · 서명 보기 열쇠 유지.
7. 감사: 새 기록·옛 기록 모두 대상 target 의 예민 키 값이 `[sealed]` — 운영 `redact-audit-copies.js check` 0. 결제·청구 기록의 `amount`·`notes` 는 그대로.
8. Q note: 목소리 등록→다음 회의에서 인식 · Node↔파이썬 교차 풀기 · `qnote-bio.json` 이 저장소·배포 백업에 없음(600).
9. 열쇠 바꾸기 연습(개발): 새 번호 → `--rotate` → 옛 번호 0 · 전화 중복 판정·링크 열기 유지. `--revert --group` 뒤 옛 코드로 화면 정상.
10. 같은 날: 처리방침 7조·`/security` 범위 글·기준표 가드 ⑥ 이 같은 목록.

**4단계** 11. D2 18칸에 1·4·6 같은 검사(비밀번호 걸린 공유·만료·OG 미리보기 포함). 12. 가림: 세 문 각각 «비밀번호: …» 심은 글이 나가는 본문에 없음(양성 대조군: 가림을 끄면 검사 빨강) · 번역은 원문 값이 돌아옴 · 요약엔 없음 · 외부 AI 연결 응답의 링크·id 불변 · 에이전트 계약 시험 초록.

## 11. 작업 묶음 (각각 혼자 배포 가능 · 위에서 아래로)
| # | 묶음 | 바뀌는 곳(대략) | 먼저 |
|---|---|---|---|
| P0 | 공통 장치: `sealedAttrs`·`sealStage`·keyring(link·fingerprint·캐시)·`seal-secrets` 확장·훅·응답 검사·가드 `sealed`·`sealed-roundtrip`·T1 (단계 전부 off — 동작 변화 없음) | services 3 · config 2 · scripts 3 · server.js · models/index.js · guard | — |
| P1 | B1 돈 + 감사 가림(급여 대상) | 모델 6 · 기준표 · `migrate-privacy-seal` | P0 |
| P2 | B2 서명 | 모델 2 · 기준표 | P0 |
| P3 | B3 목소리(Q note) | q-note `sealed_blob.py`·`voice_fingerprint.py`·`seal_voice.py` · `scripts/qnote-bio-key.js` · 배포 백업 제외 목록 | P0(열쇠 계산만) |
| P4 | C1 고객 전화·주소·메모 + 검색·중복 + 감사 가림(고객 대상) + 외부 AI 목록 | `clientPhone.js`(신규) · `sale.js` · `saleInbox.js` · `saleCommon.js` · `clientContacts.js` · `directory.js` · `auditService.js` · 모델 2 | P0 |
| P5 | C2 그 밖의 전화·저장 명함 | 모델 5 · 기준표 | P0 |
| P6 | D1 초대·서명 링크 | `linkToken.js`(신규) · `invites.js` · `projects.js` · `signatureCore.js` · 모델 4 | P0 |
| P7 | F 마무리: 전 묶음 final · `redact-audit-copies --apply` · 래칫 0 · **문구 게시**(`/security`·처리방침 7조·`PLATFORM_SECURITY_DESIGN.md` 1-2 고침) | config · scripts · 화면 문구(ko/en) | P1~P6 운영 W 뒤 점검 통과 |
| P8 | (4단계) D2 공유 링크 18칸 | `findByToken` 치환 약 45파일 · 모델 16 | P6 |
| P9 | (4단계) AI 가림 넓히기 | `llm.js` · `secretPatterns.js`(번호 자리표) · `agentClient.js` · `agent/execute.js` · `cue_context.js` · `cue_task_executor.js` | — |
Fable 검증(gate)은 P7 앞(3단계 전체 한 번)과 P8+P9 뒤(한 번). P1~P6 각 묶음은 10절 해당 항목의 자체 검증 숫자를 남긴다.

## 12. Irene 에게 물을 것
**없음.** 범위·감사 사본 가림·순서는 D165 와 조사 2-4·3절로 이미 정해졌고, 이 설계가 조사 안과 다르게 정한 둘(전화 검색 동작 유지 · 링크는 전부 해시+암호문)은 사용자 기능을 줄이지 않는 쪽이라 승인 범위 안이다 — 구현 커밋에서 `docs/DECISIONS.md` D165 에 두 줄을 덧붙인다. 운영에서 사람이 해야 하는 것은 배포 때의 서버 명령뿐(배포 슬롯)이고, W 단계 전 «열쇠 서버 밖 사본 있음» 은 배포 방이 점검 항목으로 확인한다.

## 13. 구현하며 설계와 달라진 것 (2027-01-01 · 방 c551b1ae)
- **단계에 off 가 없다** — read 에서 시작한다(평문으로 쓰고 지문만 만든다). 첫 배포에 전 묶음(3·4단계)이 같이 나간다. 묶음: money·sign·client·people·invite·share(`config/sealStage.js`) · 목소리는 `q-note/services/sealed_blob.py STAGE`.
- 링크 찾기 문은 `services/linkToken.js` 가 아니라 `sealedAttrs.findByToken` 하나.
- 조회 검사에 두 구멍이 있어 막았다(T1): `Model.update(…,{validate:false})` 는 setter 를 건너뛴다 → 거절 · `updateOnDuplicate` 는 지문 칸을 빠뜨린다 → 자동으로 싣는다.
- **칸 이름을 변수로 받아 링크를 찾는 곳이 있었다**(`shareOpenable.workspaceAliveParam` — 공개 라우터 17개가 지난다). 글자 가드는 못 잡고 실행 검사가 잡았다 → 고치고 가드에 그 모양을 더했다.
- `document_shares` 의 지문은 유일하지 않다(한 문서를 여러 명에게 보내면 링크가 같다) — 보통 색인.
- 배포의 `sync-database`(alter)는 **모델에 없는 칸을 지운다** — 칸을 뺄 때는 모델에서 빼는 배포가 곧 지우는 배포다. users 옛 토큰 칸 3개는 모델에 남겨 두고 값만 비운다.
- **AI 가림 규칙을 두 벌로** — 옛 `maskText` 는 일부러 넓어(띄어 쓴 숫자 13자리 = 카드 · «암호화해서» = 암호+값) 모든 호출에 걸면 날짜·금액이 망가진다. Cue 대화 문맥 2곳은 그대로 넓게, 모든 호출의 마지막 문에는 `maskPrecise`(숫자 든 값 · 키 모양 · 검증번호 맞는 카드 · 주민번호, 주소 안은 제외).
- 가려진 글을 외부 AI 앱이 통째로 되쓰면 원문의 값이 지워진다 → 쓰기 인자에 가림 표시가 있으면 저장하지 않고 거절(`masked_secret_in_input`).
- 개발 서버는 `SEAL_STAGE=write`·`QNOTE_SEAL_STAGE=write` 로 먼저 잠근 채 돈다 — 나머지 방의 시험이 그대로 검사가 된다.

### 배포 순서 (운영)
1. **R** — 이 코드(전 묶음 read). 슬롯: 칸 넓히기·목소리 열쇠 파일(코드 앞) → 지문 채우기(뒤). 뒤에 `seal-secrets.js` 지문 빠짐 0.
2. **W** — `config/sealStage.js` 전부 `write` + `sealed_blob.py STAGE='write'`. 슬롯이 그대로 잠근다. 뒤에 `seal-secrets.js`·`seal_voice.py check` 평문 0 → **이때 문구 게시 가능**.
3. **F** — 전부 `final` + `redact-audit-copies.js --apply`(되돌릴 수 없음).
- 되돌리기: W 뒤 R 보다 앞 코드로 가려면 먼저 `seal-secrets.js --revert --group <묶음>`.

