# 회사 나라 칸 · 국내/해외 고객 구분 — 설계 (2026-12-30)

> Irene 2026-12-27 «해외고객과 국내고객 분리해서 사용가능하게 혼란없게 하고. 워크스페이스 회사가 어느나라 법인인지가 중요한거야 … 법인이 해외도 있으면 … 대응할 필요는 없지?» → 2026-12-30 «둘 다 권고대로 만들어 줘»
> 검토·실측: `TAX_INVOICE_COUNTRY_REVIEW.md` · 상태: Opus 초안 → Fable `design` 판정 기다림

## A. 데이터
- `businesses.tax_country` CHAR(2) NULL 신설 = 사업자등록(세무 등록)을 한 나라. `billing_country`(구독 통화) 겸용 안 함.
- NULL = 모름 = **지금 동작 그대로**(판정상 KR 과 같음). 백필: `isValidKrBizNo(tax_id)` 인 곳만 KR. 멱등 스크립트 `migrate-business-tax-country.js`, 배포 슬롯은 PM2 reload 앞.
- 고객은 새 칸 없음 — `clients.country`(있음, 기본 KR). 해외 = 비어 있지 않고 KR 이 아님.

## B. 판정 (`services/receiptsDue.receiptKindOf` 한 곳)
순서:
1. 이미 발행된 증빙이 있으면(청구서 단위 또는 회차 번호) 종류 유지 — 이력·정정은 나라가 바뀌어도 보인다.
2. 파는 쪽이 해외(tax_country 있고 ≠KR) → null
3. 고객이 해외 → null (`receipt_type='tax_invoice'` 여도). 외국 회사의 한국 지점은 한국 사업자번호가 있으므로 «국내 사업자» 로 등록.
4. 나머지는 지금 식 그대로.
- 파는 쪽 나라 전달: `receiptTimingOf`·`receiptIssueModeOf`·`taxIssueUnitsOf` 가 안에서 `receiptKindOf(inv, client)` 를 부르므로 인자를 늘리면 빠뜨리기 쉽다. 제안: `services/sellerCountry.attachSellerCountry(invoice|[])` 가 저장 안 되는 `inv.sellerCountry` 를 붙이고 판정이 그것을 읽는다. 안 붙인 경로는 지금 동작(NULL). 부르는 곳: 청구서 공개·목록·상세, `fetchReceiptRows`, 회계용 엑셀, 단계 엔진 3곳, 프로젝트 거래, 발행 방식 설정, 발송 메일.
- `defaultReceiptTypeFor(client, currency, sellerCountry)` — 해외 회사면 none (정기·구독 엔진).
- `projectStageEngine` 296·482 의 따로 쓴 조건(is_business && 나라 KR)에 «파는 쪽 해외 아님» 을 더한 함수 하나로. 그 밖의 뜻은 안 넓힌다.
- 공개 증빙 신청(`receipt-request`): 고객이나 회사가 해외면 화면에서 칸을 숨기고 서버도 400 `receipt_not_applicable` — 받아 놓고 목록에 안 뜨는 일을 막는다. 응답에 `receipt.applicable`.
- 청구서 만들기·고치기: 해외 회사/고객이면 `receipt_type` 을 none 으로 저장(복사 포함).
- `mark-tax-invoice` 등 손 표시: 대표가 실제 발행한 번호를 적는 길이라 막지 않는다.

## C. 나라를 바꾸는 문
- 회사: `PUT /businesses/:id/legal` 에 `tax_country`(2글자, 목록 검사, owner/admin, 감사 기록). 고객: `PUT /clients/:biz/:id` 에 `country`.
- 홈택스 파일에 담겨 번호를 기다리는 줄이 있으면 409 `in_hometax_file`(회사는 전체, 고객은 그 고객 것 — `hasOpenLine` 과 같은 계약). 해외→KR 은 허용.
- 바꾸면 기존 선발행 변경과 같은 신호(`inbox:refresh`, 프로젝트 단계 다시 계산).

## D. 화면
- 설정 > 법인 정보: 사업자번호 바로 위 «사업자등록을 한 나라»(목록 `utils/countries`). 해외면 «세금 등록번호», 업태·종목 칸 숨김. 비어 있으면 «고르지 않으면 한국 기준으로 동작합니다».
- 고객 정보(`ClientBillingInfoForm`): 토글 → 세 갈래 «국내 사업자 · 국내 개인 · 해외». 해외면 나라(고르기 전엔 저장 안 함)·상호/이름·세금번호(선택)·주소·이메일. 사업자등록증 적용은 country=KR 도 저장. 해외 회사 워크스페이스에서는 세 갈래 대신 한 벌(상호·세금번호·주소·이메일).
- 새 청구서: 해외 고객/해외 회사면 세금계산서 스위치를 이유 한 줄로 바꾼다. 빠진 칸 안내(대표자 등) 없음. 한국 회사 + 해외 고객 + 세율>0 이면 «세율을 0% 로» 단추 제안(자동 변경 없음, 조건은 세무사 확인 문구).
- 해외 회사: 증빙 탭·홈택스 묶음 숨김(이미 발행된 증빙이 있으면 탭은 보임), 고객 탭도 같음.
- 정기 청구·구독의 저장된 세율은 바꾸지 않는다.

## E. 안 하는 것
현지 세금 신고 연동 · 한 워크스페이스에 법인 여러 개 · 영세율 세금계산서 · 0% 자동 확정 · 구독료 통화(`billingCurrency`)·새 청구서 통화 기본값(`invoiceDefaults`) 변경 · 외화 이력 고객 자동 분류.

## F. 검산
`dev-backend/scripts/checks/receipt-country.js` — 회사(NULL/KR/MY) × 고객(없음/국내 사업자/국내 개인/해외 사업자/해외 개인) × 통화(KRW/USD) × receipt_type(none/tax/cash) × 발행 여부. **NULL·KR 회사 × 고객 KR/없음 은 고치기 전 함수와 전부 같아야** 한다. 실호출: 저장→조회, member 403, 409 홈택스, 공개 신청 400.
