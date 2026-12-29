# 광고 성과측정 설계 — ChatGPT → Meta → Google (2026-12-14)

> Irene 2026-12-14: *"광고 트라이 해볼거야. 광고 반응하고 효과 등을 제대로 분석할 수 있는 기획설계하자.
> 메타랑 챗gpt, 구글인데 먼저 챗gpt하고 메타 세팅할거야. 구글 마지막. 성과측정 제대로 되게 분리해서 계획해줘.
> 최고의 마케팅회사가 세팅하는 기준을 잡아줘."*
> 받은 자료: OpenAI 문혜림(Activation Strategist) 메일 — 준비물 ① ChatGPT Ads Manager 계정 ② 광고 목표·랜딩·소재 ③ OpenAI Pixel 설치.
> 가이드의 광고그룹 3개 = **고객 요청 관리 / 프로젝트 진행 관리 / 견적·계약·청구 흐름**, 목표 «클릭». 한국 벤치마크 없음(OpenAI 회신).
>
> 바탕 문서: `docs/MARKETING_TRACKING_DESIGN.md`(GTM·GA4·동의·범위 — 운영 중) · 정찰 `.claude/plans/qmxmub8kk.md`.
> 상태: **[Opus] 초안 → [Fable] 설계 판정 DESIGN-FIX(차단 9) → 9건 반영(재판정 없이 구현 가능 — Fable 판정문)** · 코드 0 · 운영 변화 0.
> 완료 검증 Fable 게이트 대상: 공개 비콘 표면 확장(§5-1) · 제3자 스크립트(§4-2) · 활성·초대·내부 술어 SQL(§2) · D 단계 전체.

---

## 0. 한 줄 결론

**광고 플랫폼 숫자는 «참고», 진짜 성적표는 PlanQ DB.** ① 모든 광고 링크에 하나의 UTM 규칙 + 캠페인 대장 ② 가입·문의에 «첫 접점 + 마지막 광고 접점» 을
캠페인·광고그룹·소재 단위로 저장 ③ 가입 → 활성 → 유료 → 매출을 관리자 «광고 성과» 표에서 광고비와 같은 가입일 범위로 묶어 단가·CAC 로 본다.
플랫폼에는 브라우저 픽셀(가입·문의) + 나중에 서버 전송(활성·유료)을 돌려줘 광고 최적화를 «클릭» → «가입» → «활성/유료» 로 한 칸씩 올린다.

지금 있는 뼈대(운영): GTM `GTM-5WQHW96L` · GA4 `G-ZBCPFNJ8DG`(주요 이벤트 sign_up·generate_lead) · 동의(한국 기본 켜짐·해외 opt-in) ·
범위(랜딩+가입 화면만) · 가입 출처 `users.signup_source`(utm_source 한 칸).
빠진 것: **OpenAI 픽셀 0 · Meta 픽셀 태그 0 · 광고/자연 구분 0 · 캠페인·소재 단위 귀속 0 · 활성 정의 0 · 광고비·CAC 0 · 서버 전송 0.**

---

## 1. 측정 4층 — 섞지 않는다 (대행사 표준)

| 층 | 무엇 | 도구 | 이 층으로만 판정하는 것 | 하지 말 것 |
|---|---|---|---|---|
| **L1 플랫폼** | 노출·클릭·CTR·CPC·플랫폼이 센 전환 | ChatGPT Ads Manager · Meta 광고 관리자 · Google Ads | 소재·광고그룹 **안에서** 무엇이 더 잘 클릭되나 · 입찰 학습 | 플랫폼끼리 전환 숫자를 **더하지 않는다**(각자 자기 공으로 센다) |
| **L2 사이트 행동** | 랜딩 → 요금제 → 가입 시작 → 가입/문의 | GA4(UTM 기준) — **해외 미동의·차단 방문자가 빠진 숫자**(L3 방문 수와 다른 이유) | 랜딩·메시지가 먹히나 | GA4 전환을 «매출» 로 읽지 않는다 |
| **L3 사업 결과 (정본)** | 가입·문의 → 활성 → 유료 → 매출, 광고비 → 단가·CAC | **PlanQ DB · 관리자 «광고 성과» 표** | **채널 비교·예산 배분·계속/중단** | 플랫폼 화면 숫자로 채널을 비교하지 않는다 |
| **L4 증분** | 광고가 «없었어도 왔을» 가입 | 켬/끔 비교 · 자연 유입 기준선 | 정말 광고 덕인가(방향 참고) | 작은 예산에 큰 실험 |

**정본 규칙**: 예산 결정 문장은 항상 «L3 기준 ○○ 단가» 로 쓴다. L1 은 «플랫폼 보고» 라고 밝혀 쓴다.
L3 이 정본이려면 **귀속 커버리지**(§5-2)로 빠지는 양을 같이 잰다.

---

## 2. 전환 사다리 — 정의 ([Fable] calc 판정 문장)

| 단계 | 이름 | 정의 | 어디서 | 광고 플랫폼으로 |
|---|---|---|---|---|
| ⓪ | 방문 | 허용 범위 랜딩 진입 | `landing_visits` · 광고 방문 `landing_ad_visits`(§5-1) · GA4 | PageView / page_viewed |
| ① | 관심 | 요금제·서비스 보기, 가입 CTA 클릭 | GA4 | **보내지 않음**(잡음) |
| ② | 가입 | 아래 «L3 가입» | 브라우저 + 서버 | **1차 최적화 대상** |
| ②' | 문의 | 문의·견적·진단 결과 메일 서버 200 — 저장 행에 접점 두 벌(§5-1) | 브라우저 + 서버 | Lead |
| ③ | **활성** | 아래 «활성» | 서버(DB)만 | 서버 전송 `activated`(D) |
| ④ | 유료 | 가입 코호트 중 자기 owner 워크스페이스에 `payments` status paid · kind plan · is_revenue=1 ≥1 (= `landingCountryStats.js` 정의 재사용) | 서버 | Subscribe / subscription_created(D) |
| ⑤ | 매출 | 아래 «매출» | 서버 | value(원) |

**L3 가입** = 기존 술어(플랫폼 관리자·게스트·AI 제외) ∧ **초대 수락으로 만들어진 계정 아님** ∧ **내부 계정 아님**.
기존 «가입 출처»·«나라별» 카드의 술어는 바꾸지 않는다(Fable 12-08 PASS 정의 그대로) — 광고 성과 표만 이 좁은 술어를 쓰고, 표 머리에 «초대 가입 제외» 라고 적는다.
- **내부 계정** = 시험 워크스페이스(slug `planq-test`·`brand-partners-test`) 소속 ∨ 관리자 설정의 내부 이메일 도메인 목록 ∨ 대표 워크스페이스가 `billing_exempt=1`.
- «초대 가입» 칸(2026-12-14 구현·Fable 완료 검증): 그 사람의 `business_members.invited_at` · `clients.invited_at` · `project_clients.invited_at`(contact_user_id) 중 하나라도 계정 생성 시각 이전이면 초대 가입. 내부 = 시험 워크스페이스(slug planq-test·brand-partners-test) 소속 ∨ `platform_settings.ad_measurement_settings.internal_email_domains` ∨ 대표 워크스페이스 `billing_exempt=1`. 코드 `services/adPerformanceStats.js` `INVITED_SQL`·`insiderWhere`.

**활성(activated)** = 가입 시각부터 168시간(7일) 안에, 그 사람이 **대표(owner_id)인 워크스페이스**(삭제된 것 제외)에서 아래 넷 중 **하나 이상**이 일어난 가입자. 한 사람은 한 번만 센다.
- (a) **업무** — 사람이 직접 만든 업무 3건 이상(자동 생성·AI 계정 작성 제외, 뒤에 지워도 만든 사실로 셈)
  - 구현(Fable 완료 검증 2026-12-14): 허용 목록 = `created_via` NULL·'manual' ∧ `from_candidate_id` NULL(AI 추출 후보 등록 = AI 경로) ∧ 정기 회차 아님 ∧ AI 계정 아님. 템플릿 적용은 'template', 급여 송금은 'payroll' 표식(그 전 업무는 가를 수 없음 — 한계). ★ 업무는 소프트 삭제가 없어 지운 업무는 못 센다(한계).
- (b) **사람** — 본인 외 멤버 또는 고객 1명 이상이 초대를 **수락**해 합류
- (c) **대화** — 고객이 참여한 대화방에 사람이 쓴 메시지 1건 이상(`kind='system'`·AI·안내방 제외)
- (d) **문서·청구** — 견적서·계약서·청구서 등 고객 발행 문서(documents kind quote·contract·invoice·proposal·sow·nda 의 shared_at, invoices sent_at) 1건 이상을 고객에게 **발행·공유**(작성만은 제외)
- 제외: 플랫폼 관리자 · 게스트·AI 계정 · 내부 계정 · 대표인 워크스페이스가 없는 사람(분자에 못 들어가므로 분모에서도 뺀다).
- 분모 = 가입 후 168시간이 지난 가입자. 판정은 **이벤트 시각이 창 안인지**로(오늘 상태가 아님).
- 표에는 활성 합계와 (a)(b)(c)(d) 4칸을 같이 보인다 — 첫 4주 뒤 «유료를 가장 잘 예측하는 조건» 으로 좁힐 근거(좁히는 것은 Fable calc 다시).
- (a) «자동 생성 제외» 술어는 구현 방이 업무 생성 경로(시드·AI·메일 추출 등)를 전수 확인해 못 박는다.

**성숙 코호트**
- 활성률·활성 단가의 분모 = 가입 후 7일(168시간) 지난 사람만.
- **유료 판정 성숙 = 가입 후 «가장 긴 체험 + 결제 여유 7일» 지난 코호트** — `config/plans.js TRIAL_DAYS_BY_PLAN` 최댓값에서 계산(지금 30 → 37일, 숫자를 따로 적지 않는다). 그 전 코호트의 유료·CAC 칸은 «집계 중» 으로 표시하고 비율을 내지 않는다.

**매출** = 가입 후 90일 안에 결제된, 대표 워크스페이스의 `status='paid'` ∧ `is_revenue=1` 결제 합(plan + addon, **부가세 제외**). 환불은 status 로 빠진다.
통화는 KRW 만 합산하고 다른 통화는 «USD n건 별도» 로 따로 표시(환산 안 함). 90일이 안 지난 코호트의 ROAS 는 «진행 중».
`payments` 에 공급가/부가세 칸이 따로 없다 — 원화 요금이 부가세 포함가(landing.json «부가세 포함 원화 가격»)라 `amount ÷ 1.1`(2026-12-14 확인).

**허용 단가 (판정 문턱)**
```
허용 CAC        = 실측 평균 월 결제액(부가세 제외, 최근 유료 워크스페이스의 plan 결제 평균 — 연 결제는 ÷12)
                  × 기대 유지 개월 × 공헌이익률 ÷ 목표 배수(3)
허용 활성 단가  = 허용 CAC × (활성→유료 전환율)
허용 가입 단가  = 허용 CAC × (가입→유료 전환율)
```
- 유지 개월은 실측 전까지 **보수값 6**. 상한 검산 «회수 기간 ≤ 12개월»(CAC ≤ 월 공헌이익 × 12)도 함께 본다.
- 전환율은 **운영 실측**(기존 가입 코호트) — 표본 10 미만이면 표에 «가정값» 표시.
- 세 입력값(유지 개월·공헌이익률·목표 배수)은 **Irene 결정값, 관리자 설정**에 둔다.
- 계산 예(판정 기준 아님): 39,000 × 6 × 0.8 ÷ 3 = 62,400원. 요금 starter 9,900 · basic 39,000 · pro 79,000(월), 체험 starter 14일 · basic/pro 30일.

---

## 3. 채널 분리 — UTM 이 정본, 리퍼러는 보조

### 3-1. UTM 이름 규칙 (모든 광고 링크 강제)
| 칸 | 규칙 | ChatGPT | Meta | Google |
|---|---|---|---|---|
| `utm_source` | 매체 | `chatgpt` | `meta` | `google` |
| `utm_medium` | `paid_<형태>` — **자연 유입은 절대 `paid_` 를 쓰지 않는다** | `paid_chat` | `paid_social` | `paid_search` / `paid_pmax` |
| `utm_campaign` | `<yyyymm>_<목표>_<시장>` | `202612_click_kr` | `202612_signup_kr` | `202701_signup_kr` |
| `utm_content` | `<광고그룹>__<소재id>` | `clientreq__c01` | `project__m02` | `billing__g01` |
| `utm_term` | 컨텍스트 힌트 묶음 | `agency_crm` | `lal1_signup` | **키워드 코드**(`{_k}` → `a01`… · 대장 `ad_keywords` · `{keyword}` 는 한글이라 안 씀 — 2026-12-29 `docs/ads/GOOGLE_SEARCH_2W_DESIGN.md`) |

- 광고그룹 키 3개(전 매체 공통): `clientreq`(고객 요청 관리) · `project`(프로젝트 진행 관리) · `billing`(견적·계약·청구) → 매체가 달라도 같은 메시지끼리 L3 비교.
- **예외 — 첫 ChatGPT 캠페인 (2026-12-20 · Irene 지시 구조 그대로)**: Ads Manager 이름이 «PlanQ campaign» · 광고그룹 «A·B·C» · 소재 «A-1 … C-2» 라 대장 키를 그 이름에 맞췄다 — `utm_campaign=planq_campaign` · 광고그룹 `a`(고객 요청)·`b`(프로젝트)·`c`(청구) · 소재 `a-1`…`c-2`(seed `scripts/seed-chatgpt-campaign.js`).
  **매체 간 비교를 맞추려면 Meta·Google 도 같은 광고그룹 키 `a`·`b`·`c` 를 쓴다**(위 `clientreq`/`project`/`billing` 대신). 바꾸려면 Irene 결정 — 이미 나간 광고 주소는 못 바꾼다.
- **캠페인 대장 = 표 `ad_campaigns`**(§5-1). 광고 관리자 화면의 캠페인·광고그룹 이름은 **이 대장의 키와 글자 그대로 같게** 짓는다. 대장이 광고비 입력의 키 · 비콘 허용 목록 · UTM 오타 검출을 한 곳에서 맡는다.

### 3-2. 광고 vs 자연 — 판정 함수 한 곳 `services/adChannel.js classify({utm, referrer, clickIds})`
방문 집계와 가입·문의 귀속이 **같은 함수**를 쓴다(두 표가 다른 말을 하면 비교가 거짓).

| 들어온 모양 | 판정 |
|---|---|
| `utm_medium=paid_*` | **광고** `paid:<utm_source>`(리퍼러 무시) |
| `utm_source=chatgpt.com`(medium 없음 — ChatGPT 가 인용 링크에 자동으로 붙임) 또는 리퍼러 `chatgpt.com` | **자연 AI 인용** `chatgpt.com` — 방문·가입 모두 같은 값 |
| 리퍼러 facebook·instagram, paid UTM 없음 | 자연 SNS |
| OpenAI 클릭 id 만 있고 UTM 없음 | 광고 의심 — 표에 «UTM 누락» 경고 |
| `fbclid` 만 | 자연 SNS(Meta 는 자연 링크에도 붙임) |
| `gclid`·`gbraid`·`wbraid` | 광고 `paid:google` |

- OpenAI 클릭 id 의 **주소 인자 이름**은 공식 문서에 «`oppref` 를 주소에서 읽는다» 만 있고 키는 명시돼 있지 않다 → 구현 방이 공식 문서·Ads Manager 테스트 클릭으로 확정(쿠키 `__oppref` 는 확정).
- 값 규칙: utm_source 는 점 허용 `^[a-z0-9._-]{1,60}$`, 나머지 `^[a-z0-9_-]{1,60}$`, 소문자. **안 맞는 값은 접점을 버리지 않고 그 칸만 `(invalid)`**.

### 3-3. 첫 접점 + 마지막 광고 접점 (두 벌)
- **첫 접점**: 30일 안 처음 들어온 곳(지금 규칙). **마지막 광고 접점**: 30일 안 `paid_*` 로 들어온 가장 최근 방문(덮어씀).
- 기본 귀속 = **마지막 광고 접점이 있으면 그것, 없으면 첫 접점**. 표 머리에 «광고 접점 우선 귀속 — 자연 유입에는 불리하게 센다» 한 줄 + 첫 접점 토글.
- 클릭 id 는 **값을 저장하지 않고 종류만**(`click_id_kind`). 값이 필요한 서버 전송은 §6 Q4 결정 뒤.

---

## 4. 매체별 세팅

### 4-1. 공통 이벤트 대응표
| 우리(dataLayer) | GA4 | Meta | OpenAI(공식 이름) | 비고 |
|---|---|---|---|---|
| `pq_page_view` | page_view | PageView | `page_viewed` (data.type `contents`) | 허용 범위에서만 |
| `pq_sign_up` | sign_up ★ | CompleteRegistration ★ (+StartTrial value 0) | `registration_completed` (`customer_action`) ★ | 최적화 대상 · event_id |
| `pq_lead`·`pq_diagnosis_email` | generate_lead ★ | Lead | `lead_created` (`customer_action`) | |
| (서버) `activated` | activated (MP) | custom `Activated` (CAPI) | `custom` + `custom_event_name: activated` (CAPI) | D |
| (서버) 첫 결제 | purchase (MP) | Subscribe (CAPI, value KRW) | `subscription_created` (`plan_enrollment`, 원 단위 정수) | D |
| 관심 이벤트 | 그대로 | 보내지 않음 | 보내지 않음 | |

- **event_id**: 가입 1건 = `su_<무작위 16자>` 를 브라우저에서 만들어 픽셀 + 서버(`signup_attributions.event_id`)로 → D 단계 중복 제거(OpenAI: Pixel ID + 이벤트 이름 + id 일치 시 먼저 온 것 유지 · Meta 동일).
- 내부·시험 제외: 플랫폼 관리자·내부 계정은 서버 전송 안 함 · dev 는 ID 비워 꺼짐 · GA4 내부 IP 필터 유지.

### 4-2. ChatGPT 광고 (1순위) — OpenAI 공식 문서로 확인 (developers.openai.com/ads, 2026-12-14)
- SDK `https://bzrcdn.openai.com/sdk/oaiq.min.js` · 전역 `oaiq` · `oaiq("init",{pixelId})` · `oaiq("measure","<event>",{type:…},{event_id})`.
- 쿠키 `__oppref`(광고 클릭, 30일) · `__obref`(브라우저 무작위, 365일) — 동의 시에만. `oaiq("consent", false)` 는 init 전.
- 귀속: 클릭 윈도 = 전환 설정 `attribution_window_days`(예 30) · 조회 1일(별도 지표). **L3 윈도도 30일**.
- **싣는 방식 — GTM 밖 직접 싣기 예외 [Fable 허용 · 조건 6]**
  1. «실었다» 는 **한 깃발** — GTM 이든 OpenAI SDK 든 하나라도 실었으면 참. `leaveScope`·`finishSignup` 의 문서 새로 읽기·`track` 이 이 깃발을 본다(지금은 GTM 만 보는 `loadedId` 라 OpenAI 만 켜면 범위 밖으로 스크립트가 따라간다).
  2. OpenAI SDK 는 **`ads` 동의가 참일 때만**(analytics 만 켠 사람은 GA4 만). 공식 인라인 로더 대신 `marketingTags.ts` 가 script 요소로(unsafe-inline 금지 — 공식 문서도 같음).
  3. **광고 동의를 끄면** `oaiq("consent", false)` + `__oppref`·`__obref` 삭제 + 문서 새로 읽기(지금 `saveConsent` 는 둘 다 껐을 때만 새로 읽음 — 분기 추가).
  4. SDK 는 주소를 스스로 읽는다(`sanitizeLocation` 미적용) — 구현 방이 자동 페이지뷰·pushState 추적을 끌 수 있는지/주소를 덮을 수 있는지 공식 문서로 확인. 못 덮으면 «범위 안 주소 쿼리에 토큰·이메일 0» 을 전수 확인해 여기 적는다(`/register` 쿼리 포함).
  5. Pixel ID 는 `platform_settings` 새 칸(공개 `/api/platform/info`, 모양 검증, 비면 꺼짐) — GTM 과 같은 스위치.
  6. **CSP: `script-src` 에 `https://bzrcdn.openai.com` 한 개만**(security.js + nginx 스니펫 두 벌). connect-src·img-src 는 이미 `https:` — 손대지 않는다.
  - 자동 고급 매칭 끔(해시 이메일 0, Q3 전까지).
- **구현 실측·결정 (2026-12-20 · B1 · Pixel ID 4BWGHA9f… · SDK 0.1.106)**
  - 조건 4 답: SDK 는 `source_url` = **출처 + 경로**(쿼리·해시 없음)를 보낸다(공식 문서는 «출처만» 이라 했으나 실측은 경로 포함). 공개 페이지 경로라 개인정보 아님 · utm·임의 쿼리 0 확인(`--suite openaipixel` ①). 자동 페이지뷰·pushState 추적은 없다 — `page_viewed` 는 우리가 `contents:[{id:<페이지 종류>}]` 로만 보낸다.
  - **자동 고급 매칭은 코드로 못 끈다** — SDK 가 `bzrcdn.openai.com/pixel-config/v1/<ID>.json` 의 `automatic_advanced_matching_enabled` 를 읽고, 켜졌으면 화면 전체 입력(change·keydown·click·submit)과 본문에서 이메일·전화·이름을 찾는다. Ads Manager 에서만 끈다.
    → 우리 로더가 **같은 파일을 먼저 읽어 `false` 일 때만** 싣는다(못 읽음·true = 안 실음 · `marketingTags.openaiMatchingState` 한 함수 — 관리자 «픽셀» 탭도 같은 값을 보여 준다). 2026-12-20 현재 이 픽셀은 **true**(기본값) → Irene 가 Ads Manager 에서 끄기 전까지 픽셀은 어디에도 안 실린다.
  - 그 위 한 겹: **입력 화면(가입·문의·진단)에는 SDK 를 싣지 않는다**(`OAI_FORM_TYPES`) · 실린 채 화면 안 이동으로 들어가면 문서를 새로 읽는다. 그래서 가입·문의 전환(`registration_completed`·`lead_created`)은 픽셀이 아니라 **D 단계 서버 전송(event_id)** 으로 보낸다. 광고 방문자가 랜딩 → 가입으로 갈 때 문서를 한 번 새로 읽는다(받아들임).
  - 켜는 날짜: Pixel ID 가 있어도 **처리방침 공지 시작 + 7일(한국 날짜 0시)** 전에는 서버가 ID 를 안 준다(`services/openaiPixel` 한 곳). 공지 시작 = 배포 `post_restart_backfills` 의 `migrate-openai-pixel.js --start-notice`(새 처리방침 화면이 뜬 뒤 한 번 · NULL 일 때만) — 관리자 화면에서 못 바꾼다.
  - **보내는 것(처리방침 제8조와 같아야 한다)**: 페이지 주소(출처+경로, 쿼리·# 없음) · 페이지 종류 · 브라우저 정보(client hints) · 광고 클릭 표식 · 쿠키 식별자. 이 범위가 바뀌면(SDK 판 올림) 제8조를 먼저 고친다(Fable 완료 검증 1차 FAIL 1 — 문구가 «페이지 종류» 로 좁았다).
  - 측정은 서로 기다리지 않는다 — OpenAI 설정 파일 확인(3초 제한)은 GTM·GA4 페이지뷰와 따로 돈다(1차 FAIL 2). OpenAI 는 실릴 때 그 페이지를 스스로 센다.
  - **자동 고급 매칭(AAM) — 한국 계정은 스스로 못 끈다 (2026-12-21 · D69 · Fable decision)**: Ads Manager 데이터 소스 편집 창에 스위치 없음 · OpenAI 도움말 20001409 «켜고 끄기는 일본 계정만» · API 도 계정의 AAM 제어가 켜져야. 설정 파일은 true → **픽셀은 실리지 않는다(판정 그대로 · 완화 분기 넣지 않음)**.
    OpenAI 에 끄기 요청 중(Irene 메일). 꺼지면(설정 파일 false) 배포 없이 저절로 실린다 — 그 전에 ① 운영 설정 파일 false 실측 ② Q helper 비로그인 문의 칸 입력 시 em/ph/fn/ln 전송 0 ③ 가입·문의·진단 제외 재확인, 그리고 **같은 변경으로 2차 방어**: 픽셀이 실린 화면에서 Q helper 문의 모드를 열면 문서 새로 읽기 또는 /contact 로(설정이 다시 켜져도 새는 길 0).
    2027-01-03 까지 안 되면 픽셀을 접고 D 단계(Conversions API — 가입·문의 전환만, 동의·고지 범위 안). (a) 켠 채 싣기는 하지 않는다. (b) 광고 랜딩 3개만은 Q helper 차단 + 입력칸 0 카나리 + 처리방침 «3개 화면 한정» 을 묶어 Fable 설계를 다시 받는다.
    광고 집행(₩300,000 프로모션)은 픽셀을 기다리지 않고 UTM(A 단계)으로 시작한다. 처리방침·공지 날짜는 «그날 이후, AAM 이 꺼져 있을 때만» 으로 적었다.
  - 롤백: 처리방침 화면을 되돌리면 `openai_pixel_notice_at = NULL` 도 같이(아니면 공지가 안 보이는 동안 7일이 흐른다) — `migrate-openai-pixel.js` 머리말.
  - 광고 클릭 표식은 주소의 `oppref` → 쿠키 `__oppref`(도메인 `.planq.kr`). 광고 동의 끄기는 `consent false` + 두 쿠키를 `.planq.kr` 등 상위 도메인까지 지움 + 새로 읽기(실측 ⑤).
- 광고 목표: **처음 2주 «클릭»**(픽셀 없어도 됨 — UTM + L3 로 측정) → 가입 주 15~20건 넘으면 «전환(registration_completed)».
- 소재: 광고그룹 3 × 소재 2~3 · 컨텍스트 힌트 그룹별 · 랜딩 그룹별(Q2).

### 4-3. Meta (2순위)
- GTM «Facebook Pixel» 갤러리 템플릿 태그 4개 — `MARKETING_TRACKING_DESIGN.md §7` 그대로(처리방침·CSP 이미 반영). `disablePushState`·`autoConfig false`·자동 고급 매칭 끔 확인.
- Irene 외부 화면: 픽셀 ID · 도메인 확인(DNS TXT) · 집계 이벤트 우선순위(CompleteRegistration > Lead).
- Meta 는 iOS·차단 손실이 크다 → 서버 전송(CAPI)을 매체 중 가장 먼저(D 첫 대상).
- 캠페인: 목표 «가입 전환» · 넓은 타깃(Advantage+) + 메시지 3그룹. **주 50건 미만이면 학습이 안 끝난다 → 가입이 모자라면 Lead·랜딩 조회로 한 칸 내려 최적화.**
- 리타게팅 = 랜딩 방문 30일 − 가입자(가입자 목록 업로드는 해시 이메일 — Q3 뒤).

### 4-4. Google (마지막)
- `marketingTags.ts sanitizeLocation` 허용 목록에 `gclid`·`gbraid`·`wbraid` 추가.
- Google Ads ↔ GA4 연결 · 전환 가져오기(sign_up·generate_lead) · Consent Mode v2 있음 · 향상된 전환은 Q3 따름.
- **브랜드 / 비브랜드 캠페인 분리**(브랜드는 자연으로 올 사람이 섞여 CAC 가 거짓으로 낮다).

---

## 5. 저장·보고 (PlanQ 안)

### 5-1. 데이터
| 무엇 | 어디 | 규칙 |
|---|---|---|
| 접점 수집 | `services/firstTouch.ts` — `{ r, utm{source,medium,campaign,content,term}, click_id_kind, landing_path, at }` × 첫/마지막 광고 두 벌 | §3-2 값 규칙 · localStorage 30일 · 쿠키 없음 |
| 가입 귀속 | **새 표 `signup_attributions`**: user_id, touch ENUM(first,last_paid), channel(classify 결과), source, medium, campaign, adgroup, creative(content 를 `__` 로 쓰는 순간 분리), term, landing_path, click_id_kind, event_id, touched_at, created_at · PK(user_id,touch) · 색인 (source,campaign,adgroup) | `/signup-source` 확장 — **`signup_source` 가 이미 차 있어도 쓴다**(지금 코드는 먼저 return — 그 줄 앞에서 처리) · (user_id,touch) INSERT IGNORE · `touched_at` 이 [가입−30일, 가입] 밖이면 버림 · 옛 번들(`{r,utm}`)은 종전 동작 · 계정 삭제 정리 경로에 포함 · `users.signup_source` 는 뜻 그대로(첫 접점 한 칸) |
| 문의 귀속 | 문의·진단 저장 행(`ContactInquiry`·`DiagnosisResponse`)에 같은 접점 두 벌 | 표에 «문의» 열 |
| 방문(매체 단위) | `landing_visits.source` 에 `paid:<source>`·`chatgpt.com` 추가 | 기존 카드용 · 고유키 그대로 |
| 광고 방문(세부) | **새 집계표 `landing_ad_visits`**(visit_date, source, campaign, adgroup, creative, path, views · 고유키 전체) + **`landing_ad_visitors`**(visit_date, visitor_hash, source, campaign, adgroup · INSERT IGNORE) — **`utm_medium=paid_*` 진입 방문만** | **공개 표면 확장(완료 검증 게이트)** — 비콘이 utm 5칸 · 정규식 통과분만 · **대장(`ad_campaigns`)에 없는 값은 `(unregistered)` 한 양동이** · 기존 IP 분당 60회 유지 |
| 캠페인 대장 | **새 표 `ad_campaigns`**(source, campaign, adgroup, creative, 문구 요약, 시작일, 종료일) | 관리자 입력 |
| 광고비 | **새 표 `ad_spend`**(spend_date DATE, source, campaign, adgroup, amount_krw, platform_conversions, note, updated_by · 고유키 (spend_date,source,campaign,adgroup)) | 플랫폼 일별 내보내기를 주 1회 손입력 · **부가세 제외 금액으로 통일**(Meta 한국 청구는 VAT 10%) |
| 판정 설정 | 관리자 설정: 유지 개월(기본 6)·공헌이익률·목표 배수(3)·내부 이메일 도메인 | Irene 결정값 |
| 활성 | 계산만 `services/activationStats.js`(§2) | **D 단계 전에 `activated_at` 저장 칸 추가**(한 번 보낸 이벤트는 못 물린다) |

### 5-2. 관리자 «광고 성과» 표 (`/admin/landing-visits` 안 카드 · 플랫폼 관리자만)
- 행: 매체 › 캠페인 › 광고그룹 › 소재(접기) + 자연 줄(chatgpt.com 자연 · 검색 · SNS 자연 · 직접). 기간 = 가입일 코호트. 귀속 토글(광고 우선 / 첫 접점).
- 열: 광고 방문 · 순방문자 · **클릭→도착률**(플랫폼 클릭 ÷ 광고 방문, 70% 아래 경고) · 가입 · 가입률 · 문의 · 활성 (a)(b)(c)(d) · 활성률 · 유료 · 유료 전환율 · 매출(90일) · 광고비 · 가입 단가 · 활성 단가 · CAC · ROAS.
- **단가 식 — 분자·분모는 항상 같은 가입일 범위**:
  - 가입 단가 = 기간 광고비 ÷ 그 기간 귀속 가입 수
  - 활성 단가 = 가입 후 7일 지난 날짜까지의 광고비 ÷ 그 코호트 활성 수
  - CAC(유료) = 성숙 코호트 가입일 범위의 광고비 ÷ 그 코호트 유료 수
- **귀속 커버리지** = L3 광고 귀속 가입 ÷ 플랫폼 보고 가입 전환(`ad_spend.platform_conversions`). **60% 아래면 그 매체 L3 CAC 옆에 «과대 추정 가능»**, 중단 판정은 커버리지 보정값도 같이 본다
  (앱 안 브라우저 → 구글 로그인·인증 메일·앱 설치로 넘어가면 접점이 사라진다).
- 분모 10 미만 «—» · 성숙 전 «집계 중» · UTM 누락 의심 경고 · `(unregistered)` 줄.

### 5-3. 주간 한 장 (월요일)
1. L3: 매체별 광고비 · 가입 · 활성 · 유료 · 단가 — 지난주 대비 · 커버리지.
2. L1: 소재별 CTR·CPC 상·하위 2개(플랫폼 보고 표시).
3. L2: 광고 유입 랜딩 이탈률·가입 시작→완료율.
4. **변경 일지**: 이번 주 바꾼 예산·소재·타깃·랜딩(날짜와 함께 — 숫자가 튄 이유를 설명하는 유일한 자료).
5. 결정 한 줄: 유지 / 소재 교체 / 예산 이동 / 중단 — §5-4 규칙.

### 5-4. 판정 규칙 (미리 박제)
- **런칭 전 점검표**: 광고마다 최종 URL 을 실제로 눌러 `landing_ad_visits` 행·귀속 행이 찍히는지 확인하고 켠다.
- 소재: 노출 1,000·클릭 50 전에는 끄지 않는다. 같은 그룹 안 CTR 이 다른 소재 절반 이하면 교체.
- 광고그룹·매체 비교: 가입 20건 이후. 그 전엔 «방향» 만.
- 첫 4주 = 학습 기간: 예산·목표 고정.
- 계속/중단: 4주 끝, **가입 후 7일 지난 코호트(=4주 중 앞 3주 가입분)의 활성 단가**가 허용 활성 단가(§2 식, 설정값) 이하면 계속 · 2배 넘으면 중단 · 그 사이면 소재·랜딩 교체 후 2주 더.
- **시험 예산·손절선**: 매체당 4주 총액 + «가입 0 이면 2주에 멈춤» — Irene 결정값.
- 유료 CAC 판정은 유료 성숙 코호트(§2)로만.

### 5-5. 증분 확인 (L4 — 방향 참고, 판정 규칙 아님)
- 시작 전 2주 기준선: 자연 `chatgpt.com` 유입·브랜드 검색(Search Console «planq»)·직접 가입.
- 광고 켠 뒤 같은 지표가 «광고 가입만큼» 줄면 잠식 의심. 예산이 커지면(월 300만원+) 2주 켬/1주 끔 교차.

---

### 5-6. 첫 시험 — ChatGPT «PlanQ campaign» (2026-12-21 Irene)
- 광고그룹 A(고객 요청)·C(견적·계약·청구) 2개 · 광고 A-1·A-2·C-1·C-2 · 하루 ₩25,000 · 종료 2027-01-03 21:32 KST(시작 = Irene 게시). B 는 초안에서 뺐고 대장 행(b·b-1·b-2)은 다시 켤 때를 위해 남김.
- Irene 판단 기준: 1주차(~12-28) 광고별 CTR·랜딩 이탈률 → 약한 광고 1개씩 끄기 제안 / 2주차 그룹별 가입·문의 → 이긴 그룹에 예산.
- §5-4 와 다른 점(시험 기간이 13일이라): «첫 4주 예산 고정» 은 이 시험에 적용하지 않는다 — 대신 표본 문턱은 그대로 둔다(소재 끄기는 클릭 50·노출 1,000 뒤 · 그룹 비교는 가입 20 뒤, 그 전엔 «방향» 으로만 보고).
- 숫자 출처: 방문·가입·문의 = 우리 표(UTM — 픽셀과 무관) · CTR = Ads Manager(우리 표엔 노출이 없다) · 이탈률 = GA4(L2, 동의한 방문만).
- 아침 한 줄 = `dev-backend/scripts/ad-campaign-brief.js`(표와 같은 함수 · 운영엔 표준입력으로 넘겨 읽기만).
- **12-28 바뀜(Irene «권고대로»)** — 12-21~12-28 캠페인이 «초안»(게시 안 됨 · 예산 ₩0 표시)이라 방문 0 · 지출 0. 크레딧(₩300,000 지출 → ₩300,000) 배너 기한이 **12-31**(01-03 아님). 새 일정: 12-28 게시(시작일 오늘) · **12-31 까지 하루 ₩100,000** · 01-01 부터 ₩25,000 으로 내리거나 끝냄(종료 01-03 21:32 그대로) · 담당자 메일(thread 4814)에 «지출 마감이 12-31 인지» 확인 — 01-03 이면 그날 예산을 바로 낮춘다.
  - 판단 날짜도 당긴다: **12-30 아침** 광고별 비교(클릭 50 넘은 것만 · Ads Manager CTR 함께) · **01-01 아침** 크레딧 지출 점검 + 예산 내리기 · **01-03·01-04** 그룹별 가입·문의(가입 20 전엔 방향만). 짧은 기간에 돈이 몰려 소재 비교는 거칠다 — 문턱은 그대로 둔다.
  - 광고비(`ad_spend`)는 관리자 «광고 성과» › «광고비 입력» 에 날짜×그룹으로 넣어야 가입 단가가 나온다(Ads Manager 숫자 그대로).
- **12-28 23:48 접음(Irene)** — 크레딧을 쫓지 않고 ChatGPT 광고는 접는다. Ads Manager 초안은 그대로 둔다(게시 안 함 · 지출 0). 하루 예산 일정·아침 요약 예약은 지웠다. 대장 6줄(chatgpt/planq_campaign)·`ad-campaign-brief.js`·픽셀 코드는 남긴다(다시 켤 때 그대로). 픽셀은 OpenAI AAM 이 true 인 동안 안 실린다 — 다시 켤 계획이 없으면 관리자 › 광고 측정 관리 › 픽셀 ID 를 비워 둔다(AAM 이 나중에 꺼져도 안 실리게).

### 5-7. Google 검색광고로 넘기는 측정 자산 (2026-12-28 · 다음 방)
> **Google 검색광고는 취소**(Irene 2026-12-29 · D136). 아래 측정 자산은 고객 유입 동선(진단 신청)에서 그대로 쓴다.
매체가 바뀌어도 바탕(A)은 그대로 쓴다 — 새로 만들 것은 Google 쪽 연결(§7 E)뿐이다.
- **유입 판정** `dev-backend/services/adChannel.js` `classify` — `utm_medium` 이 `paid_` 로 시작 + `utm_source` → `paid:<source>`. **gclid·gbraid·wbraid 만 있고 UTM 이 없어도 `paid:google`** 로 이미 잡는다(값은 받지 않고 종류만). 화면 쪽 같은 목록 `dev-frontend/src/services/firstTouch.ts`.
- **방문 집계** `POST /api/landing-visits`(`routes/landing_visits.js` · 화면 `hooks/useLandingBeacon.ts`) → `landing_visits`·`landing_ad_visits`·`landing_ad_visitors`. 허용 경로 목록에 없는 랜딩은 안 센다 — 새 랜딩은 등록 세 곳(`seo-pages.json`·`marketingTags.LANDING_PAGES`·서버 허용 경로).
- **가입·문의 귀속** `signup_attributions`·문의 귀속(같은 `classify`).
- **캠페인 대장** `ad_campaigns`(source·campaign·adgroup·creative · `utm_content=<광고그룹>__<소재>` · 없으면 `(unregistered)`) — 관리자 › 랜딩 방문 › 광고 측정 관리. 시드 예 `dev-backend/scripts/seed-chatgpt-campaign.js`(멱등 · Google 용은 source 만 바꿔 같은 모양).
- **광고 성과 표** `services/adPerformanceStats.adPerformance` → 관리자 `/admin/landing-visits` «광고 성과»(캠페인·그룹·소재별 방문·가입·문의·단가) · 광고비는 «광고비 입력»(날짜×source/campaign/adgroup).
- **아침 한 줄** `dev-backend/scripts/ad-campaign-brief.js <from> <to> <source> <campaign>` — Google 이면 source=`google`. 운영 실행법은 파일 머리말.
- **랜딩 3개**(noindex) `/for/client-requests` · `/for/project-management` · `/for/quotes-invoices` — 검색광고 최종 URL 로 그대로 쓸 수 있다(noindex 는 광고 품질과 무관).
- **운영 시험 방문 방법** — 광고 URL 그대로 진짜 브라우저로 1번씩 → `landing_ad_visits` 로 확인 → 시험 줄 지움(12-21 ChatGPT 때 한 그대로 · 이 방 작업기록).
- **남은 Google 쪽(§7 E)**: Ads ↔ GA4 연결 · 전환 가져오기(가입·문의) · 브랜드/비브랜드 캠페인 분리 · 최종 URL 에 UTM(`utm_source=google&utm_medium=paid_search&utm_campaign=…&utm_content=<그룹>__<소재>`) 또는 자동 태그(gclid)만 — 둘 다면 UTM 이 이긴다. GTM Google 태그·처리방침은 이미 GA4 로 있음(새 처리방침 항목 필요 여부는 그 방에서 확인).

## 6. 결정이 필요한 것 (Irene)

| # | 무엇 | 권고 (Fable 동의) |
|---|---|---|
| **Q1** | 처리방침에 OpenAI(미국) 광고 측정 추가 + **시행 7일 전 공지 + 전 회원 메일**(처리방침 10조 약속 — 외부 발송) | **예.** 단 캠페인 시작을 묶지 않는다 — «클릭» 목표는 픽셀 없이 A 단계(UTM + L3)만으로 시작, 픽셀은 공지 7일 뒤 합류 |
| **Q2** | 광고그룹 3개의 랜딩: (가) 새 짧은 공개 랜딩 3개 (나) 기존 `/features/` 앵커 | **(가)** — 메시지·랜딩 일치가 전환율 최대 변수. 조건: 화면 설계 1회·완성 점검 1회(Fable ④) · 등록 세 곳(`seo-pages.json`·`marketingTags.LANDING_PAGES`·서버 `allowedPath`) · 처음엔 `noindex`(내용이 /features 와 겹침) |
| Q3 | 서버 전송·리타게팅에 해시 이메일 | **1단계 안 쓴다** — D 설계 때 다시 |
| Q4 | 서버 전송에 `__oppref`·`_fbp`·`_fbc` 값 싣기(«식별자 0» 원칙 변경) | **D 단계 Fable 설계 뒤** 따로. 1단계는 UTM 귀속이라 막히지 않음 |
| Q5 | 판정 결정값: 시험 예산(매체당 4주 총액) · 공헌이익률 · 유지 개월(기본 6) · 목표 배수(기본 3) | 관리자 설정에 넣을 값 — 구현 뒤 화면에서 입력해도 됨 |

---

## 7. 단계·일정

| 단계 | 내용 | 누가 | 막히는 것 |
|---|---|---|---|
| **A 바탕** | §5-1 전부(접점 두 벌·`adChannel.classify`·`signup_attributions`·문의 귀속·`landing_ad_visits`·`ad_campaigns`·`ad_spend`·설정) + 관리자 «광고 성과» 표 + 그룹 랜딩 3개(Q2) | 개발 | Q2 · **완료 검증 Fable 게이트**(공개 비콘·calc SQL) |
| **B0 ChatGPT 캠페인 시작** | Ads Manager 계정 · 대장 등록 · UTM 링크 · 런칭 점검표 → «클릭» 목표 시작 | Irene(외부) + 개발 | A 운영 반영 |
| **B1 OpenAI 픽셀** | `marketingTags.ts`(한 깃발·ads 동의·끄기 분기·event_id) · Pixel ID 설정 칸 · CSP script-src 두 벌 · 처리방침 문구(Q1) | 개발 · nginx 적용 Irene(sudo) | Q1 · Pixel ID · **완료 검증 Fable 게이트**(제3자 스크립트) |
| B1 켜기 | 배포 → 공지 7일 → 운영 관리자에서 Pixel ID 입력 → Ads Manager 이벤트 확인 → 가입 주 15~20건 넘으면 전환 목표 | Irene + 개발 | 공지 7일 |
| **C Meta** | GTM Meta 태그 4개 게시 · 픽셀 ID · DNS TXT · AEM · 캠페인 | Irene(외부) + 개발 | 없음(처리방침 이미 됨) |
| **D 서버 전송** | Meta CAPI → OpenAI Conversions API(`POST https://bzr.openai.com/v1/events?pid=…`, Bearer) → GA4 MP · 가입/활성/첫 결제 · `activated_at` 칸 · 키 암호화·발송 로그·재시도 | 개발 | Fable 설계(Q3·Q4) · 데이터 2~3주 |
| ~~**E Google**~~ 취소(12-29 · D136) | gclid 허용 · Ads↔GA4 · 전환 가져오기 · 브랜드/비브랜드 분리 | 개발 + Irene(외부) | — |

---

## 8. 개인정보·안전
- 범위: 랜딩 + 가입 화면만(앱·로그인·공유 링크·네이티브 앱 0) — **OpenAI 픽셀도 같은 범위·광고(ads) 동의**.
- 보내지 않는 것: 이름·이메일·전화·회사명(해시 포함)·문의 본문·워크스페이스/사용자 id·초대 토큰·앱 주소.
- 해외(opt-in) 방문자는 «허용» 전엔 OpenAI 픽셀도 안 실음.
- 처리방침 문구(Q1 승인 뒤 legal.json ko/en — 코드와 한 줄씩 대조):
  > OpenAI, L.L.C.(미국) — ChatGPT 광고 측정 픽셀: 방문한 페이지·가입과 문의 같은 전환·광고 클릭 식별자·쿠키 식별자 / 목적: 광고 성과 측정 / 보관: 쿠키 최대 1년, 그 밖은 OpenAI 정책
- 공지 메일은 기존 `send-policy-notice.js` · Irene 승인 뒤만.

## 9. 확인 방법 (구현 방)
- `--suite marketingtags` 기존 + 새: OpenAI SDK 가 허용 범위·ads 동의일 때만 · `/login`·앱 0 · 해외 opt-in 전 0 · **GTM ID 비움 + OpenAI 만 켬 → 앱으로 이동 시 스크립트 0** · ads 끄기 → 쿠키 삭제·새로 읽기 · 양성 대조군.
- 실호출: `/?utm_source=chatgpt&utm_medium=paid_chat&utm_campaign=202612_click_kr&utm_content=clientreq__c01` → dev 가입 → `signup_attributions` first·last_paid · adgroup=clientreq · creative=c01 · `landing_ad_visits` 1행 · `landing_visits.source='paid:chatgpt'`.
- 경계: `utm_source=chatgpt.com`(medium 없음) → `chatgpt.com` 자연 · 대장에 없는 캠페인 → `(unregistered)` · 이상한 값 → `(invalid)` · `signup_source` 가 이미 찬 계정도 새 표에 씀 · 30일 밖 `touched_at` 버림.
- **앱 안 브라우저 흐름 실측** — 이메일 가입(인증 링크 다른 브라우저)·구글 가입 각각 접점이 남는지. 안 남으면 «안 남음» 을 사실로 적는다.
- 단가 손 계산 대조(광고비 입력 → 가입·활성 단가) · 성숙 전 «집계 중».
- Q2 랜딩: 등록 세 곳 모두 · noindex.
- `guard-invariants`(checkCsp 두 벌) · `npm run build` · `health-check`.
- 운영 켠 뒤: Ads Manager 이벤트 · Meta 테스트 이벤트 · GA4 실시간.

## 10. 참고
- OpenAI Ads 개발 문서: https://developers.openai.com/ads (measurement-pixel · conversions-api · supported-events · image-tag · conversion-tracking)

## 11. Fable 판정 (2026-12-14 · 설계 1회)
**DESIGN-FIX → 차단 9건 반영(이 문서) — Fable: «반영하면 재판정 없이 구현 시작 가능».**
차단: ① 성숙 21일 → 가장 긴 체험+7일(37) · 활성 분모 7일 ② 활성 정의 최종 문장 ③ L3 가입·내부 계정 술어 ④ 광고 방문 세부 집계표 + `(unregistered)` ⑤ `ad_spend` 일·광고그룹·VAT 제외 + 단가 식 + 대장 표 ⑥ 허용 CAC 식(예시를 문턱으로 쓰지 않음, 유지 6개월) · 매출 정의 ⑦ `utm_source=chatgpt.com` 자연 구멍 · `(invalid)` · classify 한 곳 ⑧ 귀속 커버리지 · `/signup-source` 계약 ⑨ OpenAI 직접 싣기 조건 6.
비차단 반영: 문의 귀속 · 표 칸 보강 · 귀속 편향 문구 · 캠페인 시작/픽셀 분리 · Q2 조건 · Meta 주 50건 · 변경 일지·런칭 점검표·클릭→도착률·손절선 · L4 방향 참고 · L2 동의 누락 문구.
남은 Fable: 술어 SQL(초대·내부·자동 생성)은 A 완료 검증(calc) 때 · 공개 비콘·제3자 스크립트·D 는 완료 검증 게이트.
