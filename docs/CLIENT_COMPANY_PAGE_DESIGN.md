# 고객이 보는 «회사 소개» 화면 — 설계 (2026-12-29 · [Fable] design+ux 1회)

> Irene: «지금 홈 메뉴가 생겼는데 이게 뭐야? … 우리 공개페이지라고 하고 링크아이콘 쓰고 링크 공유하게 하고 실제 이 워크스페이스(회사)의 정보들이 표시되고 … 소개도 나오고. 고객이 넣지 않아도 임의로 나오고. 페이지도 좀 있어보여야지.» → «이거 고객에게만 나오네. 고객에게 나오는 페이지였어. 제대로 해. 목적에 맞게.»
>
> 대상: 고객(client) 전용 `/home`. 조사 기준 HEAD `402b334ac`. 앞 설계: `CLIENT_ENTRY_DESIGN.md §4.7`(P3) · `WORKSPACE_PUBLIC_PAGE_DESIGN.md`. 이 문서가 `/home` 의 이름·구성·빈 회사 표시·공유를 바꾼다(그 두 문서의 나머지는 그대로).

## 0. 진단 — 왜 «뭔지 모를 화면» 이었나

| 지금 | 문제 |
|---|---|
| 메뉴 «홈»(집 아이콘) 아래 «대시보드» | 고객에게 «홈» 이 둘이다. 이 화면이 무엇인지 이름이 말하지 않는다 |
| 머리 = 회사 이름 글자 한 줄 | 로고·한 줄 소개·업종이 없다. 어느 회사의 화면인지 «얼굴» 이 없다 |
| 본문 = 11px 회색 라벨 + 13px 글 | 창구(`/g`) 좁은 탭용 밀도를 넓은 앱 화면에 그대로 얹었다 |
| 탭 줄에 «프로젝트»·«청구»(누르면 다른 화면) | 탭처럼 생겼는데 탭이 아니다 |
| 회사가 안 쓰면 한 줄 | 가진 정보(업종·연락처·로고·색)를 쓰지 않는다 |
| 링크 공유 없음 | 고객이 이 회사를 남에게 소개할 길이 없다 |

## 1. 목적 · 이름 · 자리

**목적 한 문장** — 로그인한 고객이 «내가 거래하는 이 회사가 누구이고, 여기서 무엇을 할 수 있는지» 를 보는 **그 회사의 소개 페이지 겸 창구**. 숫자·일 목록은 대시보드 몫이다.

| 항목 | 결정 |
|---|---|
| 메뉴 이름 | ko **«회사 소개»** · en **«Company»** — `nav.home` 값만 바꾼다(키·주소 `/home`·`key:'home'` 유지: 메일·푸시·데스크탑 링크가 걸려 있다) |
| «우리 공개페이지» | 고객에게 쓰지 않는다 — «우리» 는 직원 말이다. 직원용 이름 «우리 페이지»(`PageLinkDialog`)는 그대로 |
| 아이콘 | 집 → **건물**(lucide `building-2` 경로, 16px stroke 2). 링크 아이콘은 화면 안 **[링크 공유]** 버튼에 쓴다 |
| 메뉴 자리 | 맨 위 그대로(대시보드 위) |
| 메뉴 힌트(`layout.json` 210줄 `home`) | ko «이 회사의 소개·문의·상담 예약» · en «About this company, inquiries and bookings» |
| 앱 탭 이름·PageShell 제목 | «회사 소개» 고정(회사 이름은 아래 머리 카드가 크게 보여 준다) |
| 로그인 착지 | **`/home` 유지** — 처음 온 고객은 «누구의 화면인지» 부터, 다시 온 고객은 머리 바로 아래 «확인할 일» 줄로 간다 |
| 대시보드와의 관계 | 대시보드 = 내 업무 숫자·마감. 이 화면은 **숫자를 새로 세지 않는다** — «확인할 일 N» 은 `fetchTodo` 한 곳(badges 계약), 프로젝트 수는 기존 `projects_count` |
| 본문 탭 | **소개**(옛 «안내» — `/home` 에서만 `home.tabAbout`) · 자료 N · 상담 예약 · 내 문의. «프로젝트»·«청구» 는 탭 줄에서 빼 **바로가기 타일**로 |

`docs/DECISIONS.md` 에 새 줄(D141): «고객의 `/home` 은 그 회사의 소개 페이지다 — 이름 «회사 소개», 고객은 그 회사 페이지 주소를 공유할 수 있다(공개 주소 > 창구 링크 > 없음)».

## 2. 화면 구성

### 2.1 순서(위→아래, 전 폭 공통)

```
[PageShell 제목: 회사 소개]
① 머리 카드(WorkspaceHero)  로고 · 회사 이름 · 한 줄 소개 · [업종][지역] 칩
                             [문의하기] [상담 예약] [🔗 링크 공유]
② 확인할 일 줄              (N>0 일 때만) «확인할 일이 N건 있어요 · 확인필요 열기»
③ 바로가기 타일 2개          [프로젝트 N] [청구서]
④ 탭 줄                     소개 · 자료 N · 상담 예약 · 내 문의
⑤ 탭 본문(흰 카드 한 장)
   소개 탭: 소개(없으면 §3 자동 문장) → 서비스 → 멤버 → 회사 정보 → (카드 밖) 회의록 이름 표시 접힘 줄
```

- **행동 버튼은 머리 카드에만** 둔다 → `/home` 은 `EntryInfoView hideActions`(지금 본문 첫 줄의 [문의하기] 가 사라진다). [문의하기] = 내 대화방(`openChat` 그대로), [상담 예약] = 예약 탭(켜진 회사만), [링크 공유] = §4(주소 없으면 버튼 없음).
- 타일 `data-testid` 는 지금 것 유지(`home-go-projects`·`home-go-bills`), 탭은 `home-tab-*` 유지.
- 목소리 등록 줄은 소개 탭 맨 아래 그대로(접힘).

### 2.2 폭별 배치

| | 폰 ≤640 | 태블릿 641~1023 | 데스크탑 ≥1024 |
|---|---|---|---|
| 본문 폭 | 100% | 100% | `max-width:960px` 가운데(880→960) |
| 머리 카드 | 로고 56 · 이름 1.25rem · 버튼은 **아래 한 줄**: 문의하기(flex 1)·상담 예약(flex 1)·공유(44×44 아이콘만) | 로고 72 · 버튼 아래 한 줄(왼쪽 정렬, 공유는 글자 포함) | 로고 72 · 이름 1.5rem · 버튼은 이름 줄 **오른쪽** |
| 타일 | 2열 | 2열 | 2열(각 최대 320px, 왼쪽 정렬) |
| 서비스 카드 | 1열 | 2열 | 3열(`repeat(auto-fill,minmax(240px,1fr))`) |
| 멤버 | 1열 | 2열 | 3열 |
| 회사 정보 | 1열(라벨 위·값 아래) | 2열 격자 | 2열 격자 |

### 2.3 시각 값(구현 그대로)

**머리 카드 `WorkspaceHero`** — 흰 배경 · `border:1px solid #E2E8F0` · `border-radius:16px` · `overflow:hidden`
- 위 띠: 높이 72px(폰 56) · `linear-gradient(135deg, tintStrong, tintSoft)`(§2.4). 글자를 올리지 않는다.
- 로고: 72×72(폰 56) · `border-radius:16px` · `border:3px solid #fff` · `object-fit:contain` · 흰 배경 · 띠에 절반 걸침(`margin-top:-36px`, 폰 -28) · 왼쪽 여백 24(폰 16). 로고 없으면 같은 자리에 **이름 첫 글자**(배경 `solid`, 글자 `onSolid`, 1.5rem/800).
- 글 영역 padding `12px 24px 20px`(폰 `10px 16px 16px`). 이름 `h1` 1.5rem/800 `#0F172A` letter-spacing -0.3px `word-break:keep-all; overflow-wrap:anywhere`. 한 줄 소개 0.9375rem `#475569` line-height 1.5 margin-top 4.
- 칩(업종·지역): 높이 24 · padding 0 10 · radius 999 · `#F1F5F9` / `#475569` · 0.75rem/600 · gap 6 · margin-top 10. 없으면 줄 자체가 없다.
- 버튼: 높이 44 · radius 10 · 0.9375rem/700. 문의하기 = Primary `#14B8A6`(hover `#0D9488`, 글자 #fff) · 상담 예약 = Secondary(흰 배경·`#CBD5E1` 테두리·`#334155`) · 링크 공유 = Secondary + 링크 아이콘 16px(`aria-label`/`title` = «링크 공유»). **버튼 색은 브랜드색을 쓰지 않는다**(3톤 규칙·대비 보장).

**확인할 일 줄** — 지금 `TodoBar` 값 그대로(높이 44→48, radius 12).

**바로가기 타일** — `button` · 높이 64 · radius 12 · 흰 배경 · `1px #E2E8F0` · padding 0 16 · 왼쪽 아이콘 20px `#0D9488`(프로젝트 = 폴더, 청구서 = 영수증) · 제목 0.875rem/700 `#0F172A` · 오른쪽 숫자(`Count` 재사용, 0 이면 없음) + `›` `#94A3B8` · hover `border-color:#14B8A6` · focus-visible 2px `#0D9488`.

**탭 본문 카드** — 흰 배경 · `1px #E2E8F0` · radius 14 · padding 24(폰 16) · 구역 사이 `gap:28px`.

**구역(EntryInfoView — 모든 표면 공통으로 올린다)**
- 구역 제목 `SecTitle`(`h2`): 0.9375rem/700 `#0F172A`, 아래 간격 12. (지금 11px 회색 `Label` 을 이것으로 바꾼다 — `Label` export 는 «내 문의» 의 작은 라벨용으로 남긴다. `WorkspaceMembers` 의 `Title` 도 `SecTitle` 로.)
- 소개 글: 0.9375rem · line-height 1.7 · `#334155` · `max-width:68ch` · `white-space:pre-wrap`.
- 서비스 카드: radius 12 · `1px #E2E8F0` · **같은 줄 같은 높이**(`align-items:stretch`, 버튼은 `margin-top:auto`) · 본문 padding 14 16 16 · 이름 0.9375rem/700 · 설명 0.8125rem `#475569` 1.55 · 가격 0.8125rem/700 `#0F766E` · 버튼 높이 36.
  사진: 16:9. **한 장이라도 사진이 있으면** 사진 없는 카드에도 같은 16:9 자리(배경 `tintSoft`, 가운데 서비스 이름 첫 글자 1.5rem/800 `#94A3B8`)를 둬 줄을 맞춘다. 전부 사진이 없으면 자리 없이 글 카드만.
- 멤버 카드: 지금 값 유지 + 이름 0.9375rem.
- 회사 정보: `display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px 24px`(폰 1열). 한 칸 = 라벨(0.75rem/600 `#64748B`) 위 · 값(0.875rem `#0F172A`, 링크 `#0D9488`) 아래. 전화·메일 링크는 폰에서 `min-height:44px`.

### 2.4 브랜드색(`brand_color`) 규칙 — `utils/brandTone.ts` 한 곳

```
brandTone(hex|null) → { solid, tintStrong, tintSoft, onSolid }
solid      = 유효한 #RRGGBB(3자리는 펼침, 8자리는 알파 버림) 아니면 '#14B8A6'
tintStrong = solid 18% + 흰색 82% 섞음(불투명)    tintSoft = solid 6% + 흰색 94%
onSolid    = 흰색 대비(WCAG) ≥ 4.5 이면 '#fff', 아니면 '#0F172A'
```
- 쓰는 곳은 **세 곳뿐**: 머리 띠(tint) · 로고 없는 첫 글자(solid/onSolid) · 사진 없는 서비스 자리(tintSoft). 버튼·링크·글자색·테두리에는 쓰지 않는다 → 어떤 색을 골라도 글 대비가 깨지지 않는다.
- 서버는 `#RRGGBB` 로 정규화해 주고(§5), 값이 없으면 `null`(화면이 teal 로 떨어진다). 화면은 `color-mix` 를 쓰지 않고 JS 로 섞는다(구형 앱 브라우저).

## 3. 회사가 아무것도 안 넣었을 때 — «자동 소개»

**원칙**: 회사가 **입력했거나 고른 사실**과 **이 화면에서 실제로 되는 일**만 문장으로 만든다. 평가·경력·수식어(«전문»·«신뢰»·연도·고객 수)는 만들지 않는다. AI 로 쓰지 않는다.

### 3.1 저절로 나오는 것

| 자리 | 원천 | 조건 |
|---|---|---|
| 로고 / 첫 글자 | `brand_logo_url` / 이름 | 항상 |
| 이름 | `brand_name(_en) \|\| name` | 항상 |
| 한 줄 소개 | `brand_tagline(_en)` | 가림 `tagline` 아님 |
| 업종 칩 | `public_category`(있으면) → 없으면 `industry`(가입 때 고른 업종) | 가림 **`industry`**(새 키) 아님 · 코드가 `other` 면 없음 |
| 지역 칩 | `public_region` | `/w` 와 `/home`·`/g` 모두(회사가 고른 값) |
| 회사 정보 | 홈페이지·전화·이메일·근무시간·주소·대표자·업태 | 지금 가림 규칙 그대로 |
| 띠·첫 글자 색 | `brand_color` | 없으면 teal |
| **자동 소개 문장** | 아래 3.2 | `intro` 가 빈 때만 |

### 3.2 자동 소개 문장(소개글이 없을 때 «소개» 구역에)

화면이 서버가 준 사실로 조립한다(문구는 i18n). 줄은 있는 것만, 순서대로 한 문단:

1. 업종(`sector` 있음): «{{sector}} 분야의 회사입니다.»
2. 서비스 1개 이상: «{{names}} 서비스를 제공합니다.»(이름 최대 3개 `·` 로 잇고, 더 있으면 «{{names}} 등 {{count}}가지 서비스를 제공합니다.»)
3. 이 화면에서 되는 일(표면별 — 항상 한 줄은 나온다)
   - `/home`: «이곳에서 {{ws}}에 문의하고, 진행 중인 프로젝트와 청구서를 확인할 수 있습니다.» (+예약 켜짐: «상담 예약도 할 수 있습니다.»)
   - `/g`·`/w`·미리 보기: 폼 켜짐 «이 페이지에서 바로 문의를 남길 수 있습니다.» (+예약 켜짐 «상담 예약도 할 수 있습니다.») · 둘 다 꺼짐이면 3번 줄 없음

- 1·2·3 이 모두 없으면(게스트 표면에서 업종·서비스·폼·예약 전부 없음) 지금의 «아직 소개가 등록되지 않았어요.» 를 **회사 정보·멤버도 없을 때만** 그린다(지금 술어 그대로).
- 설정 미리 보기에서는 자동 문장 아래에 안내 한 줄(미리 보기에서만): «소개글을 쓰면 이 자동 문장 대신 보입니다.»
- 자동 문장은 소개글과 같은 글씨로, 구역 제목도 «소개». 꼬리표를 달지 않는다(사실만 담았으므로).

### 3.3 가림·표면·공개 기준

- **가림**: 자동 문장·칩은 `publicView` **응답 값만** 읽는다 → 가린 것은 문장에도 없다. `AUTO_KEYS` 에 `industry` 를 더한다(`tagline` 다음). 기본 가림 목록은 그대로(업종은 기본 보임) — 설정 «자동으로 들어간 정보» 에 «업종» 줄이 생겨 대표가 끌 수 있다. 저장된 `hidden` 은 그대로 읽힌다(모르는 키만 버리던 규칙에 `industry` 가 유효 키로 추가될 뿐).
- **표면**: `/home` · `/g` 안내 · `/w` · 설정 미리 보기 = 적용(같은 `EntryInfoView`). **검색용 HTML·JSON-LD·회사 찾기 카드·메타 설명 = 적용 안 함**(`seoWorkspacePages` 는 손대지 않는다 — 회사가 쓰지 않은 글을 검색엔진에 싣지 않는다).
- **공개 최소 기준(`criteriaOf`)**: 영향 없음 — 저장된 `e.intro` 길이·`e.services` 만 본다. 자동 문장은 저장되지 않고 서버가 만들지도 않는다. (회귀로 못 박는다 — §8 A7)
- **멤버**: D85 그대로(대표 스위치 ∧ 본인이 올린 명함). 자동으로 사람을 채우지 않는다.

## 4. 링크 공유(고객이 이 회사를 남에게 소개)

| 상태 | 주는 주소 | `share.kind` |
|---|---|---|
| 공개 주소가 열림(`isPubliclyListed`) | `https://<앱>/w/<slug>` | `public` |
| 공개는 아니고 살아 있는 창구 링크 있음(`guest_links_enabled !== false` ∧ `findLiveSharedLink(workspace)` ∧ `urlForSharedLink` 값 있음) | `/g/<토큰>` | `entry` |
| 둘 다 없음(옛 난수 링크 포함) | 없음 → **버튼을 그리지 않는다**(고객이 고칠 수 없는 일에 비활성 버튼을 두지 않는다) | `share:null` |

- **노출 판단**: `/w` 는 누구나 여는 주소다. 창구 링크는 회사가 명함·메일 서명으로 나눠 주는 **여럿이 쓰는 문**이고, 열어도 소개만 보이며 문의·예약은 방문자 자신의 이메일 확인 뒤 **자기 대화방**으로 간다 — 이 고객의 대화·프로젝트·청구는 열리지 않는다. 고객은 이미 받은 사람이 넘길 수 있는 것과 같은 주소를 받을 뿐이라 권한이 넓어지지 않는다. 대표가 설정에서 링크를 교체·끄면 공유된 주소도 같이 닫힌다(지금 동작).
- **만들지 않는다**: 고객 요청으로 링크를 발급·교체하지 않는다(발급은 대표만 — `customer_entry.js` 그대로). 개인 링크(`kind='personal'`)·프로젝트 링크는 절대 주지 않는다.
- **화면**: [링크 공유] → `StandardModal size="sm"` 제목 «회사 페이지 공유». 주소 칸 · [복사](복사됨 1.6초) · [앱으로 보내기](기기 공유가 될 때만 — `CardShareMenu` 의 `canDeviceShare/deviceShare/copyText` 를 `utils/shareLink.ts` 로 옮겨 둘이 같이 쓴다) · QR 180px. 공유 글: «{{ws}} — 회사 소개·문의».
  `kind==='entry'` 면 설명 «받은 사람은 회사 소개를 보고 문의·상담 예약을 남길 수 있어요.», `public` 이면 «누구나 볼 수 있는 {{ws}} 소개 페이지예요.».
- 창 본문은 `PageLinkDialog` 의 주소·복사·QR 부분을 `components/WorkspacePage/LinkShareBody.tsx` 로 뽑아 직원 창과 **한 벌**로 쓴다(직원 창은 그 아래 «메일 서명 복사»·«페이지 꾸미기» 를 더한다).
- 외부 발송 아님(주소를 고객 기기에 건넬 뿐) → 확인 창 없음.

## 5. 서버 응답 변화(새 DB 칸·새 표·새 무인증 라우트 없음)

`services/workspacePage.js`
- `PROFILE_ATTRS` += `brand_color`, `industry`, `public_category`, `public_region` (`PUBLIC_ATTRS` 는 중복 없이 합친다).
- `AUTO_KEYS` = `['tagline','industry','website',…]` · `autoValuesOf` += `industry`(코드).
- `brandColorOf(biz)` → `'#rrggbb'` 또는 `null`(`/^#[0-9a-f]{3}$|^#[0-9a-f]{6}$|^#[0-9a-f]{8}$/i` 만 받고 6자리로).
- `publicView` 에 키 2개 추가:
  - `sector`: `shown('industry')` 일 때 `public_category`(CATEGORIES 안 · `other` 아님) → `{source:'category', code}` / 아니면 `industry`(`config/industries.js` 안 · `other` 아님) → `{source:'industry', code}` / 그 밖 `null`.
  - `region`: `REGIONS` 안이면 코드, 아니면 `null`.
  (라벨은 화면이 `wspage:category.*` · `welcome:industries.*` · `wspage:region.*` 로 그린다 — 라벨을 새로 복사하지 않는다.)
- `publicPageView` += `color: brandColorOf(biz)`.
- 새 함수 `shareTargetOf(biz)`(async) → `{ url, kind } | null` — §4 표 그대로. `isPubliclyListed`·`findLiveSharedLink`·`urlForSharedLink` 를 **부르기만** 한다(술어를 새로 쓰지 않는다).

`routes/guest.js` `workspaceOf` → `{ name, logo_url, color }`(창구 응답 `workspace` 3키).

`routes/client_home.js` `GET /:businessId` — `Business.findByPk` 속성을 `[...PUBLIC_ATTRS, 'guest_links_enabled']` 로, 응답에 `share` 추가:
```
{ client, conversation, entry, info_count, projects_count, share, workspace }
share = { url, kind:'public'|'entry' } | null
```
인증·403(고객 행 없으면)·테넌트 판정은 `accountActor` 그대로. `share` 는 이 라우트에만(창구·공개 응답에는 넣지 않는다 — 그쪽은 자기 주소를 이미 안다).

## 6. 부품 나누기 — 이번에 할 것 / 안 할 것

| 부품 | `/home` | `/w` | 설정 미리 보기 | `/g` |
|---|---|---|---|---|
| `WorkspaceHero`(새) | ○ | ○(지금 `Head` 대체 — 버튼·경로 줄·testid `wspage-public-*` 유지) | ○(버튼 비활성) | ✕ 이번엔 안 함(밴드 머리 `guestShell` 은 모든 `/g` 화면 공용) — 첫 글자 배경만 `color` 로 |
| `EntryInfoView` 품질(§2.3)·자동 소개(§3) | ○ | ○ | ○ | ○ |
| 링크 공유 | ○(고객용 창) | ✕(주소창이 곧 주소) | 기존 직원 창 | ✕ |

**안 할 것**: 검색용 HTML·회사 찾기 카드 변경 · `/g` 머리 재설계 · 표지 사진·새 설정 칸(업종 가림 줄 하나만 추가) · 고객 대시보드 변경 · 착지 변경 · AI 소개 생성 · 고객의 링크 발급.

## 7. 파일 · 문구

### 7.1 파일

| 파일 | 일 |
|---|---|
| `dev-frontend/src/components/WorkspacePage/WorkspaceHero.tsx` (새) | props `{ name, logoUrl, color, tagline, sector, region, actions?: ReactNode }` — 표시만 |
| `dev-frontend/src/components/WorkspacePage/LinkShareBody.tsx` (새) | 주소·복사·기기 공유·QR. `PageLinkDialog` 가 이것을 쓴다 |
| `dev-frontend/src/pages/ClientHome/ClientShareDialog.tsx` (새) | 고객용 공유 창(`share` 를 props 로 — 따로 부르지 않는다) |
| `dev-frontend/src/utils/brandTone.ts` · `utils/shareLink.ts` (새) | §2.4 · `CardShareMenu` 에서 옮긴 3함수 |
| `pages/Guest/autoIntro.ts` (새) | `autoIntroLines(entry, surface, t)` — §3.2 조립(순수 함수) |
| `pages/Guest/EntryInfoView.tsx` | §2.3 값 · `SecTitle` · 자동 소개 · 정보 격자 · 서비스 줄 맞춤 · prop `surface: 'home'\|'guest'\|'public'\|'preview'`(지금 `emptyText` 대신) |
| `pages/Guest/WorkspaceMembers.tsx` | 제목 `SecTitle` |
| `pages/ClientHome/ClientHomePage.tsx` | §2.1 순서 · 머리 카드 · 타일 · 탭에서 프로젝트/청구 제거 · 폭 960 · 공유 창 |
| `pages/Public/PublicWorkspacePage.tsx` · `components/WorkspacePage/WorkspacePageSettings.tsx` | 머리 = `WorkspaceHero` · 미리 보기 안내 줄 · «업종» 가림 줄 라벨 |
| `components/Layout/MainLayout.tsx`(아이콘) · `public/locales/{ko,en}/layout.json`·`guest.json`·`settings.json` | 이름·문구 |
| `dev-backend/services/workspacePage.js` · `routes/guest.js` · `routes/client_home.js` | §5 |
| `scripts/e2e/canary-client-home.js`·`canary-wspage.js`·`canary-guest-entry.js` · `docs/DECISIONS.md` · `.claude/rules/guest-links.md` | 검사·기록 같이 고침 |

### 7.2 문구(ko / en)

| 키 | ko | en |
|---|---|---|
| `layout:nav.home` | 회사 소개 | Company |
| `layout:…hint.home`(210줄) | 이 회사의 소개·문의·상담 예약 | About this company, inquiries and bookings |
| `guest:home.title` | 회사 소개 | Company |
| `guest:home.tabAbout` | 소개 | About |
| `guest:home.tabsAria` | 회사 소개 탭 | Company page tabs |
| `guest:home.goProjects` | 프로젝트 | Projects |
| `guest:home.bills` | 청구서 | Invoices |
| `guest:home.share` | 링크 공유 | Share link |
| `guest:home.shareTitle` | 회사 페이지 공유 | Share company page |
| `guest:home.shareDescPublic` | 누구나 볼 수 있는 {{ws}} 소개 페이지예요. | A public page about {{ws}} that anyone can view. |
| `guest:home.shareDescEntry` | 받은 사람은 회사 소개를 보고 문의·상담 예약을 남길 수 있어요. | People with this link can read about the company and send an inquiry or book a consultation. |
| `guest:home.shareText` | {{ws}} — 회사 소개·문의 | {{ws}} — about us & inquiries |
| `guest:home.shareDevice` | 앱으로 보내기 | Share via app |
| `guest:home.loadFail` | 회사 정보를 불러오지 못했어요. | Couldn't load company info. |
| `guest:auto.sector` | {{sector}} 분야의 회사입니다. | A company in {{sector}}. |
| `guest:auto.services` | {{names}} 서비스를 제공합니다. | Services: {{names}}. |
| `guest:auto.servicesMore` | {{names}} 등 {{count}}가지 서비스를 제공합니다. | Services include {{names}} and more ({{count}} in total). |
| `guest:auto.home` | 이곳에서 {{ws}}에 문의하고, 진행 중인 프로젝트와 청구서를 확인할 수 있습니다. | Here you can contact {{ws}} and check your projects and invoices. |
| `guest:auto.inquiry` | 이 페이지에서 바로 문의를 남길 수 있습니다. | You can send an inquiry right from this page. |
| `guest:auto.booking` | 상담 예약도 할 수 있습니다. | You can also book a consultation. |
| `settings:wspage.auto.industry` | 업종 | Industry |
| `settings:wspage.autoIntroNote` | 소개글을 쓰면 이 자동 문장 대신 보입니다. | Your own introduction replaces this automatic text once you write one. |

`guest:home.noIntroClient` 는 지운다(자동 소개가 대신한다). 복사·복사됨·QR 대체글은 기존 `settings:entry.*` 를 `LinkShareBody` 가 그대로 쓴다.

## 8. 받아들이기 기준(시험 사례)

화면은 **375 · 768 · 1440** 세 폭 모두, «보이는가» 로 잰다(조상 클리핑 + `elementFromPoint` + 스크린샷), 가로 스크롤 0.

| # | 사례 | 통과 |
|---|---|---|
| A1 | 정보 가득(ws 6) 고객 로그인 | `/home` 착지 · 메뉴 `nav-home` 글자 «회사 소개» · 머리 카드에 로고/이름/한 줄 소개/칩 · 순서 머리→확인할 일→타일→탭→본문 · 본문 첫 줄에 [문의하기] 가 **없다**(머리에만 1개) · 탭 줄에 프로젝트/청구 없음 · 타일 2개가 `/projects`·`/bills` 로 감 |
| A2 | 빈 회사(소개·서비스·연락처 없음, 업종만) | 머리 카드 첫 글자 + 업종 칩 · «소개» 구역에 `auto.sector` + `auto.home` 문장 · «아직 소개가…» 문구 없음 · 응답 `entry.intro === null`(서버는 문장을 만들지 않는다) |
| A3 | 업종 가림(`hidden` 에 `industry`) | 응답 `entry.sector === null` · 칩·`auto.sector` 문장 둘 다 없음. **대조군**: 가림을 풀면 둘 다 나타난다 |
| A4 | 업종 `other`/미설정 + 서비스 0 + `/g` 폼·예약 꺼짐 | 자동 문장 0줄 → 기존 빈 문구 술어대로 |
| A5 | 공유 — 공개 주소 열린 회사 | `share = {kind:'public', url:…/w/<slug>}` · 창에 그 주소·복사 동작 |
| A6 | 공유 — 공개 아님·창구 링크 있음 / 링크 없음 / `guest_links_enabled=false` / 옛 난수 링크 | 순서대로 `kind:'entry'`(주소가 설정 화면의 창구 주소와 **같다**) / `null` / `null` / `null` · `null` 이면 `[data-testid="home-share"]` 없음. 응답 어디에도 개인 링크·프로젝트 링크 토큰 없음 |
| A7 | 공개 기준·검색 | 소개 빈 회사의 `criteriaOf` `intro`·`services` 가 여전히 false · 미리 만든 `/w` HTML·JSON-LD 에 자동 문장 문자열 0건 |
| A8 | 권한 | 멤버·오너·다른 워크스페이스 고객 → `GET /api/client-home/:id` 403(지금과 같음) · 오너가 `/home` 열면 `/dashboard` |
| A9 | 응답 키 | 고객 홈 = `client,conversation,entry,info_count,projects_count,share,workspace` · `workspace` = `color,logo_url,name` · 창구 `entry` 키 = 지금 + `region,sector` |
| A10 | 브랜드색 | `#FFFFFF`·`#FFEB3B`(밝은 색) 회사: 첫 글자 글자색 `#0F172A`(대비 ≥4.5 계산값 기록) · `#111827`: 글자색 `#fff` · 값 없음/깨진 값: teal · 버튼 색은 세 경우 모두 `#14B8A6` |
| A11 | `/w`·`/g`·설정 미리 보기 | `/w` 머리가 새 카드(버튼 testid 유지) · 세 표면 구역 제목이 15px 진한 글씨 · 미리 보기에만 `autoIntroNote` · 기존 `--suite wspage guestentry wsmembers clienthome` 초록 |
| A12 | ko/en | en 에서 메뉴 «Company»·자동 문장 영어 · `guard-invariants --category=i18n`·`parity` 통과 |

검증 등급: 고객에게 창구 토큰을 새로 내주는 응답 변화(§4·§5)가 있으므로 **구현 뒤 Fable 완료 검증 1회**(권한·노출 — A5·A6·A8·A9 실호출 숫자를 넘긴다). 나머지는 자체 검증.

## 9. Irene 에게 물을 것

**없음 — 바로 구현.** (이름·아이콘·착지·자동 문장은 모두 문구·화면 값이라 되돌리기 쉽다. 링크 공유는 Irene 이 요청한 것이고, 주는 주소는 회사가 이미 밖에 나눠 주는 주소뿐이다.)
