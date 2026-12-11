# 출퇴근 «사무실 네트워크(와이파이)» 확인 — 설계 (2026-12-11)

> Irene 2026-12-11: «출퇴근이 와이파이가 설정된 것에 맞게 하고 싶은데 …» → 검토 `ATTENDANCE_OFFICE_NETWORK_REVIEW.md`(Fable decision DESIGN-FIX)
> → Irene 답 «권고대로 진행해 줘» = ① **사무실 네트워크(공인 IP)** 방식 ② 기본 **«표시만»** + 워크스페이스가 켜는 **«사유 필요»**.
> 이 문서 = Fable 이 요구한 ③ 스키마·판정·화면·고지 문구. [Opus] 작성 · Fable design 판정 결과는 §12.
> 원 설계 `ATTENDANCE_LEAVE_DESIGN.md:22`(«지오펜싱/IP 제한 — 제외») 는 구현 커밋에서 «IP 확인은 이 문서로 — 출근 거부는 여전히 안 함» 으로 고친다.

## 0. 한 줄 계약

**출근은 언제나 된다.** 서버가 «그 출근 요청이 사무실 네트워크에서 왔나» 를 보고 출근 기록에 `office / outside / unknown` 을 붙인다.
«사유 필요» 모드에서 사무실 밖이면 **출근은 바로 기록하고, 그 뒤에 재택·외근·출장을 묻는다** — 거부도, 출근 전 가로막는 창도 없다(Fable F1). 판정은 **추정**이고 화면·내보내기에 그렇게 적는다.

## 1. 접속 주소가 맞게 들어오나 (Fable 4-1 — 구현 전 확인)

| | 확인한 것 | 결과 |
|---|---|---|
| dev | DNS `dev.planq.kr → 87.106.11.184`(서버 직결, CDN 없음) · nginx `X-Forwarded-For $proxy_add_x_forwarded_for` · `server.js:35 trust proxy 1` | 1겹 — `req.ip` = 사용자 공인 IP ✅ |
| 운영 | DNS `planq.kr → 87.106.78.146`(직결) · 저장소 정본 `scripts/nginx-planq.kr.conf` 같은 1겹 · 같은 server.js | 정본 기준 ✅ · **운영 실제 nginx 파일은 못 읽음(방 권한)** |

→ 배포 첫날 «사무실로 등록» 화면이 보여 주는 주소가 서버 자기 주소(127.0.0.1·87.106.x)면 **기능을 쓰지 않게 막는다**(§4.3 등록 거절 규칙) — 프록시가 겹쳐도 조용히 «전원 사무실/밖» 이 되지 않는다.
IPv4-mapped(`::ffff:1.2.3.4`)는 IPv4 로 접는다. IPv6 는 /64 단위(기기 주소가 자주 바뀜).

## 2. DB

### 2.1 새 표 `attendance_office_networks`
| 칸 | 형 | 뜻 |
|---|---|---|
| id | INT PK | |
| business_id | INT FK | 격리 |
| name | VARCHAR(60) | «본사 3층», «강남 지점» |
| cidr | VARCHAR(49) | 정규화된 `1.2.3.4/32` · `2001:db8:1:2::/64` · 수동 입력은 IPv4 /24 까지 넓힐 수 있음(더 넓으면 거절) |
| created_by | INT | |
| removed_at | DATETIME NULL | 지워도 행은 남긴다 — 옛 출근 기록이 «어느 네트워크였나» 이름을 잃지 않게. 판정에는 안 씀 |
| timestamps | | |
- 워크스페이스당 살아 있는 행 최대 20.
- 인덱스 `(business_id, removed_at)`.

### 2.2 `businesses` 칸 3
- `attendance_office_mode` ENUM('off','mark','reason') 기본 'off'
- `attendance_office_scope` ENUM('in','in_out') 기본 'in' (퇴근도 판정할지)
- `attendance_office_enabled_at` DATETIME NULL — off→켬 시각(대표 고지 확인 시각 = 직원 안내 기준점)

### 2.3 `business_members` 칸 2
- `attendance_office_exempt` BOOLEAN 기본 false — «이 사람은 확인 안 함»(상시 재택·외근직). 판정 자체를 안 함 → 기록 `null`.
- `attendance_office_notice_at` DATETIME NULL — 직원이 안내를 본 시각(§8).

### 2.4 `attendance_events` 칸 3 (원장 — 한 번 쓰면 안 고침)
- `place` ENUM('office','outside','unknown') NULL — **NULL = 판정 안 함**(모드 꺼짐·예외 멤버·휴게 이벤트). `unknown` = 판정해야 했는데 주소가 없음(남이 대신 찍음 등).
- `office_network_id` INT NULL — `office` 일 때 맞은 네트워크.
- `place_reason` ENUM('remote','field','trip') NULL — 밖일 때 고른 사유.
- `place_reason_due` BOOLEAN NULL — **기록 그 순간** 모드가 'reason' 이었나(Fable F4). 모드를 나중에 바꿔도 지난 날의 «사유 없음» 이 뒤집히지 않는다.
- **원 IP 는 어디에도 저장하지 않는다**(§7 도 해시만 · Fable F3). 이 기능의 감사 기록은 IP 를 남기지 않는 `createAuditLog` 를 쓴다(`logAudit(req)` 는 `audit_logs.ip_address` 에 남김).

### 2.5 `attendance_days` 칸 2 (롤업 — `recomputeDay` 가 다시 만듦)
- `place`, `place_reason`, `place_reason_due` = **place 가 NULL 이 아닌, 살아 있는(superseded 아닌) 첫 clock_in** 의 값(Fable F2 — 자정 분할 뒤 아침 재출근이 판정되게). 목록·필터·월 집계·`place_reason_needed` 는 이 칸만 본다.
- «사유 없음» = `place='outside' AND place_reason_due AND place_reason IS NULL`.
- 표시(status-values 규칙): `unknown` 은 «확인 안 됨» 으로 따로 — 목록·필터·통계·내보내기 어디서도 «밖» 에 합치지 않는다. NULL 은 배지 없음.

마이그레이션 `scripts/migrate-attendance-office.js`(멱등 · 배포 슬롯 등록 · 모델이 SELECT 하므로 코드보다 먼저).

## 3. 판정 — 한 곳 `services/attendanceOffice.js`

```
judge({ businessId, userId, ip }) → { place, office_network_id } | null
  모드 off → null
  멤버 exempt → null
  ip 없음(ipOf 가 null) → { place:'unknown' }
  ip 정규화(::ffff: 접기) → 살아 있는 networks 를 net.BlockList 로 매칭(새 의존성 없음)
  맞음 → office + id · 아님 → outside
```
- 라우트·서비스는 칸을 직접 읽지 않고 이 함수만 부른다(attendanceTracking 과 같은 방식).
- **`ipOf(req)` 한 함수**(Fable F5) — 사람이 PlanQ 화면·앱에서 직접 보낸 1st-party 세션 요청일 때만 `req.ip`. AI 앱(MCP/OAuth 에이전트 토큰)·cron·req 없음은 null → unknown. 호출부는 `req.ip` 를 직접 읽지 않는다(가드 한 줄로 막음).
- 결과에 `place_reason_due = (mode==='reason' && place==='outside')` 를 같이 낸다.
- **전이 한 곳**: `attendanceTransition.clockIn/clockOut` 에 `place` 인자를 받아 `appendEvent` 가 원장에 쓴다. 판정은 호출부(요청을 받은 라우트)가 `judge` 로 해서 넘긴다 — 전이 함수는 IP 를 모른다.

### 3.1 진입점마다 (빠짐 없이)
| 진입점 | 주소 | place |
|---|---|---|
| `POST /attendance/clock-in` (버튼·위젯) | 본인 요청 IP | judge |
| `POST /clock-in {observed|at}` (출근 묻기 창) | 본인 요청 IP | judge — 시각을 고쳐도 장소는 «지금 요청» 기준 |
| 업무 시작 자동 출근 `autoClockInOnFocus` — `routes/focus.js` ×2 · `routes/tasks.js:1643` | `ipOf(req)` 를 인자 `ip` 로 | judge |
| `services/focusSync.js:72`(담당자 본인 동작) — 액션 계층 `task_actions.js:1821,1964` · `taskTransition.js:331` 경유 | 호출부가 `options.ip = ipOf(req)` 로 넘김. 없으면(에이전트·cron) unknown | judge / unknown |
| 자정 분할 `auto_midnight` | 없음 | **NULL** — 재지 않은 값을 쓰지 않는다(Fable F2) |
| 퇴근(scope='in_out' 일 때만) | 본인 요청 IP | judge · 롤업에는 안 씀(표시만) |
| 자동 마감 `auto_close` · 출퇴근 안 함 닫기 | 없음 | NULL |
| 관리자 정정 `applyAdminFix` | — | 정정 창에서 고른 값 — 덮어쓰기 인자는 `actorUserId !== day.user_id` 일 때만 받는다 |
| 본인 시각 정정·승인 반영(`attendanceFix` → `applyAdminFix`) | — | **복사는 `applyAdminFix` 한 곳**(Fable F6): 무효로 만들기 전 «판정된 살아 있는 첫 clock_in» 의 place·office_network_id·place_reason·place_reason_due 를 새 타임라인의 첫 clock_in 에 싣는다. 승인 반영은 actor 가 요청자라 자동으로 복사 쪽 |
| 휴게 시작·끝 | — | NULL |

### 3.2 «사유 필요» 모드 — 한 흐름 (Fable F1·F6·F10)
- 버튼·출근 묻기·자동 출근 **모두 같은 길**: 즉시 출근 기록(outside · `place_reason_due=true` · 사유 없음). 409·`at` 재전송은 없다 — 화면이 보낸 시각을 믿는 문(승인 모드 우회)을 만들지 않고, 창을 닫아도 출근은 된다.
- 응답과 `/today` 의 `place_reason_needed:true` → 위젯·출근 묻기 자리에 «오늘 어디서 일하세요? 재택·외근·출장» 한 줄.
- 고르면 `POST /attendance/days/:id/place-reason` → **`attendanceTransition` 의 여섯 번째 전이 `setPlaceReason`**: 하루 잠금 → 첫 판정 clock_in 무효(superseded) → 새 행은 kind·at·source·actor·place·network·due 를 **그대로** 두고 reason 만 → recompute → 감사 `attendance.place_reason`(createAuditLog). source 를 바꾸지 않으므로 `autoClockInNotice`·되돌리기 조건(`source==='auto_focus'`)이 그대로 산다 — 되돌리기의 «이벤트 1개» 조건은 살아 있는 이벤트만 세도록 확인한다. `admin_fixed` 는 세우지 않는다. `/days/:id/events` 타임라인(AdminFixDrawer·shared.tsx)은 이 쌍을 «시각 정정» 으로 그리지 않고 «사유: 재택» 한 줄로.
- 기한: **오늘·어제 날짜만 본인**, 그 뒤는 관리자 정정. 한 번 고른 사유를 바꾸는 것은 관리자 정정뿐(화면에 적음).
- 모드 'mark' 에서는 묻지 않는다(관리자 화면에 «사무실 밖» 만).

## 4. 설정 화면 — 근태 설정(대표·관리자) «사무실 네트워크» 절

```
┌ 사무실 네트워크 확인 ───────────────────────────────┐
│ ( ) 끄기   (•) 표시만   ( ) 사무실 밖이면 사유 받기      │
│ 출근이 막히지는 않아요. 기록에 «사무실 / 사무실 밖» 이     │
│ 붙어요. 네트워크 기준 추정이에요.                         │
│ [ ] 퇴근도 확인                                          │
│                                                          │
│ 사무실 네트워크                         [+ 지금 접속한 곳 등록] │
│  본사 3층      211.234.**.** · 오늘 사무실 출근 5명   [⋯] │
│  강남 지점     121.13.**.**  · 오늘 0명               [⋯] │
│  ⚠ 지금 접속한 곳은 등록된 사무실이 아니에요 (휴대폰 데이터·VPN 이면 등록하지 마세요) │
│  [고급: 주소 직접 넣기]                                   │
│                                                          │
│ 💡 사무실 네트워크가 바뀐 것 같아요 — 오늘 3명이 같은 새   │
│    주소에서 «사무실 밖» 으로 찍혔어요. [이 주소 등록] [아님] │
└──────────────────────────────────────────────────────────┘
```
- 멤버 목록의 «출퇴근 안 함» 스위치 옆에 «사무실 확인 안 함» 스위치(대표·관리자 · 관리자는 자기 것 못 바꿈 — tracking 과 같은 규칙).

### 4.1 «지금 접속한 곳 등록»
- 서버가 요청 IP 로 cidr 을 만든다(IPv4 /32 · IPv6 /64) — 화면이 주소를 보내지 않는다. 이름 입력만.
- 주소는 화면에 **가린 채**(앞 두 마디) 보인다. 관리자도 전체 주소를 볼 필요가 없다.

### 4.2 고급: 직접 넣기
- `1.2.3.4` · `1.2.3.0/24` · IPv6/64 까지. 형식이 틀리면 400 `invalid_cidr`.

### 4.3 등록 거절(조용한 오판 막기)
- 사설·루프백·서버 자기 주소(10/8 · 172.16/12 · 192.168/16 · 127/8 · ::1 · fc00::/7 · 서버 공인 IP) → 400 `office_ip_not_public` «PlanQ 가 접속 주소를 제대로 못 받고 있어요 — 고객센터로». 프록시 겹 수가 틀린 운영을 첫날 드러낸다.
- IPv4 /24 보다 넓은 대역 → 400 `cidr_too_wide`.

### 4.4 켤 때 대표 확인(고지)
off → 켬 저장 시 ConfirmDialog:
> 출근할 때 접속한 인터넷 주소로 «사무실 / 사무실 밖» 을 기록해요. 직원에게는 다음 접속 때 한 번 안내가 나가요. 출근 기록에는 주소를 남기지 않고 판정 결과만 남겨요. 근로자에게 미리 알릴 의무가 있을 수 있어요. [켜기]

## 5. 직원 화면

- **출근 버튼·출근 묻기**: 판정 결과를 출근 직후 한 줄로 «사무실에서 출근했어요(본사 3층)» / «사무실 밖에서 출근했어요». 'reason' 모드면 §3.2 고르기.
- **내 근태 기록**: 날짜 줄에 작은 표시 `사무실` / `재택` / `외근` / `출장` / `밖` / `확인 안 됨`.
- **동료에게는 안 보인다** — `serializePresence` 는 그대로(근무중/휴게/퇴근만). place 는 `serializeDay`(본인·관리자 전용) 에만 붙는다.

## 6. 관리자 화면 (근태 > 팀)

- 팀 하루 목록: 출근 시각 옆 장소 배지 + 사유. 필터 «사무실 밖만».
- 월 통계(`/stats`): 사람별 «사무실 밖 n일(재택 a · 외근 b · 출장 c · 사유 없음 d)».
- 관리자 정정 창: 장소 고르기(사무실·밖+사유·확인 안 됨) — 정정 사유 필수(기존 규칙).
- 내보내기·화면 머리말에 «네트워크 기준 추정» 한 줄.
- 판정은 **지각과 섞지 않는다**(지각은 시각만).

## 7. «사무실 주소가 바뀐 것 같아요» (Fable 4-8 · F3·F8·F9)

- 표 `attendance_office_sightings`(business_id, cidr_hash, user_id, work_date · unique 4칸) — **outside 판정 때만** 한 줄. `cidr_hash` = 서버 비밀키 HMAC(정규화 cidr) — **원 IP 없음**. 14일 지나면 근태 일일 cron 안에서 지운다(새 cron 없음). 자동 출근 되돌리기(undo) 때 그날 그 사람 행도 지운다.
- 제안 조건: 같은 날 같은 `cidr_hash` 에서 outside 가 **서로 다른 3명 이상, 또는 전날 사무실 출근자의 과반** 이고, 그 사람들이 최근 7일 중 office 출근이 있던 사람.
- 카드는 **관리자의 지금 접속 주소 해시가 그 값과 같을 때만** 보인다(설정 절·근태 팀 화면 머리 · 푸시·메일 없음). [이 주소 등록] 은 §4.1 «지금 접속한 곳 등록» 과 같은 함수 — 멀리서 남의 주소를 등록하는 길이 없다.
- [아니에요] → 작은 별도 표 `attendance_office_dismissals`(business_id, cidr_hash, until = +30일). 주소창 경로에는 원 cidr 대신 해시만(nginx 로그에 남으므로).

## 8. 직원 안내(고지)

- 모드가 켜진 뒤 직원이 처음 `/today` 를 부르면 `office_notice:true` → 출근 위젯 위 1회 카드:
  > 이 워크스페이스는 출근할 때 접속한 인터넷 주소로 «사무실 / 사무실 밖» 을 기록해요. 출근 기록에는 주소를 남기지 않아요. [알겠어요]
- [알겠어요] → `business_members.attendance_office_notice_at`. 모드가 다시 off→켬 되면(enabled_at 이 더 늦으면) 다시 안내.
- 개인정보 처리방침·처리위탁 문서에 «근태 장소 판정(접속 주소 기반, 판정 결과만 저장)» 항목 — 구현 커밋에 문구 초안, 게시는 Irene(법률 검토 권장).
  - **문구 초안 (2026-12-11 · 게시 전 법률 검토)**
    > [근태 장소 판정] 워크스페이스가 «사무실 네트워크 확인» 을 켠 경우, 회원이 출근(설정에 따라 퇴근)을 기록할 때 접속한 인터넷 주소(IP)가 워크스페이스가 등록한 사무실 네트워크에 속하는지를 판정합니다. 출퇴근 기록에는 판정 결과(사무실 / 사무실 밖 / 확인 안 됨)와 회원이 고른 사유(재택·외근·출장)만 저장하며 접속 주소 자체는 저장하지 않습니다. 사무실 주소 변경 안내를 위해 주소를 되돌릴 수 없게 변환한 값을 최대 14일 보관한 뒤 삭제합니다. 이 판정은 네트워크 기준 추정이며 출근을 막는 데 쓰이지 않습니다.
    > [Attendance place] When a workspace turns on "Office network check", we check whether the internet address (IP) a member uses to clock in (and, if set, clock out) belongs to an office network registered by the workspace. Attendance records keep only the result (Office / Outside / Unverified) and any reason the member chooses (remote, field work, business trip), not the address itself. To suggest office address changes, we keep an irreversibly transformed value for up to 14 days and then delete it. This is an estimate based on the network and is never used to block clock-in.

## 9. API

| | 권한 | |
|---|---|---|
| GET `/api/attendance/office-settings` | 대표·관리자 | mode·scope·networks(가린 주소·오늘 office 수)·suggestion·`current`(지금 내 주소가 사무실인가 · 가린 주소) |
| PUT `/api/attendance/office-settings` | 대표·관리자 | mode·scope · 감사 `attendance.office_settings` old/new |
| POST `/api/attendance/office-networks` | 대표·관리자 | `{name, from:'current'}` 또는 `{name, cidr}` · 감사 |
| PATCH/DELETE `/api/attendance/office-networks/:id` | 대표·관리자 | PATCH 는 **이름만**(cidr 불변 — 옛 기록의 network_id 뜻이 바뀌지 않게) · DELETE = removed_at · 감사 · 목록에 등록자·등록일 표시 |
| POST `/api/attendance/office-suggestion/accept|dismiss` `{hash}` | 대표·관리자 | accept 는 지금 접속 주소 해시가 같을 때만 |
| PUT `/api/attendance/members/:userId/office-exempt` | 대표·관리자(자기 것은 대표만) | 감사 |
| POST `/api/attendance/office-notice/ack` | 본인 | |
| POST `/api/attendance/days/:id/place-reason` | 본인 | §3.2 |
- 모두 `business_id` 로 `requireMember` + 격리. 새 공개(무인증) 라우트 없음. 라우트 파일은 새 `routes/attendance_office.js`(attendance.js 499줄 — 더 키우지 않음).

## 10. 문구 (ko / en)

| 키 | ko | en |
|---|---|---|
| office.title | 사무실 네트워크 확인 | Office network check |
| office.mode.off | 끄기 | Off |
| office.mode.mark | 표시만 | Mark only |
| office.mode.reason | 사무실 밖이면 사유 받기 | Ask for a reason when outside |
| office.help | 출근이 막히지는 않아요. 기록에 «사무실 / 사무실 밖» 이 붙어요. 네트워크 기준 추정이에요. | Clock-in is never blocked. Records are marked "Office / Outside", estimated from the network. |
| office.scopeOut | 퇴근도 확인 | Also check at clock-out |
| office.addCurrent | 지금 접속한 곳 등록 | Register this network |
| office.addManual | 주소 직접 넣기 | Enter address manually |
| office.notOfficeNow | 지금 접속한 곳은 등록된 사무실이 아니에요. 휴대폰 데이터·VPN 이면 등록하지 마세요. | You're not on a registered office network. Don't register mobile data or a VPN. |
| office.suggest | 사무실 네트워크가 바뀐 것 같아요 — 오늘 {{n}}명이 같은 새 주소에서 «사무실 밖» 으로 기록됐어요. | Your office network may have changed — {{n}} people clocked in as "Outside" from the same new address today. |
| office.suggestAccept / Dismiss | 이 주소 등록 / 아니에요 | Register it / Not our office |
| office.place.office | 사무실 | Office |
| office.place.outside | 사무실 밖 | Outside |
| office.place.unknown | 확인 안 됨 | Unverified |
| office.reason.remote / field / trip | 재택 / 외근 / 출장 | Remote / Field work / Business trip |
| office.reason.missing | 사유 없음 | No reason |
| office.askWhere | 오늘 어디서 일하세요? | Where are you working today? |
| office.reasonLocked | 고른 사유는 관리자만 바꿀 수 있어요. | Only an admin can change this after it's chosen. |
| office.clockedOffice | 사무실에서 출근했어요 ({{name}}) | Clocked in at the office ({{name}}) |
| office.clockedOutside | 사무실 밖에서 출근했어요 | Clocked in outside the office |
| office.exempt | 사무실 확인 안 함 | Skip office check |
| office.enableConfirm | 출근할 때 접속한 인터넷 주소로 «사무실 / 사무실 밖» 을 기록해요. 직원에게는 다음 접속 때 한 번 안내가 나가요. 출근 기록에는 주소를 남기지 않고 판정 결과만 남겨요. 근로자에게 미리 알릴 의무가 있을 수 있어요. | We'll mark each clock-in as "Office" or "Outside" from the internet address used. Members will see a one-time notice. Attendance records keep only the result, not the address. You may be required to inform employees in advance. |
| office.memberNotice | 이 워크스페이스는 출근할 때 접속한 인터넷 주소로 «사무실 / 사무실 밖» 을 기록해요. 출근 기록에는 주소를 남기지 않아요. | This workspace marks your clock-in as "Office" or "Outside" from the internet address you use. Your attendance record doesn't keep the address. |
| office.estimate | 네트워크 기준 추정 | Estimated from network |
| err.office_ip_not_public | PlanQ 가 접속 주소를 제대로 받지 못하고 있어요. 고객센터로 알려 주세요. | PlanQ can't read your connection address correctly. Please contact support. |
| err.cidr_too_wide | 주소 범위가 너무 넓어요(최대 /24). | Address range too wide (max /24). |
| err.invalid_cidr | 주소 형식이 맞지 않아요. | Invalid address format. |

## 11. 진행 순서 · 검증

1. 마이그레이션 + `attendanceOffice.judge` + 전이 인자 + 진입점 표(§3.1) 전부 + 설정 API + 설정 화면 + 내 기록·팀 배지 + 직원 안내 (= «표시만» 완성)
2. «사유 필요» 모드(409 흐름·자동 출근 뒤 묻기·place-reason)
3. 월 통계·필터·정정 창 장소 · 주소 바뀜 제안(§7) · 14일 지우기
4. `ATTENDANCE_LEAVE_DESIGN.md:22` 고침 · Q위키 근태 글 · 개인정보 문구 초안

자체 검증(숫자로 · Fable F14 포함): 본인 수정·승인 반영 뒤 place 유지 · 사유 고른 뒤 자동 출근 되돌리기 동작 · 에이전트 경유 업무 재개 = unknown · 모드 mark↔reason 바꾼 뒤 과거 «사유 없음» 수 불변 · 자정 분할 다음 날 아침 재출근 판정 · unknown 이 «밖» 필터·통계에 안 섞임 · 판정 단위 — IPv4/32·/24·IPv6/64·::ffff: 접기·사설 거절·서버 주소 거절·제거된 네트워크 미매칭 · 실호출(포트 3003, `X-Forwarded-For` 를 바꿔 nginx 뒤 요청 흉내) — 진입점 §3.1 각 줄 · 본인 정정 뒤 place 불변 · 관리자 정정 place 변경 · 동료 presence 에 place 0 · 다른 워크스페이스 네트워크로 판정 안 됨(격리) · 멤버 403 · e2e tenant · health-check · guard · build · 화면 390/820/1440.
완료 검증: Fable 1회(근태 기록 = 분쟁 증거 · 원장 칸 · 권한 화면 → 되돌리기 어려움).

## 12. Fable design 판정 (2026-12-11 · DESIGN-FIX → 이 문서에 반영)

차단 6건 반영: F1 409·`at` 재전송 없앰(한 흐름) · F2 자정 분할 NULL + 롤업은 «place 있는 첫 clock_in» · F3 원 IP 0(해시)·문구 «출근 기록에는 주소를 남기지 않아요»·createAuditLog · F4 `place_reason_due` 칸 · F5 `ipOf(req)` 한 함수(에이전트·cron = unknown) · F6 복사는 `applyAdminFix` 한 곳 + 사유 고르기 = 여섯 번째 전이.
비차단 반영: 제안 3명/과반 · dismiss 별도 표·경로에 해시만 · 사유 기한(오늘·어제) · PATCH 이름만·등록자 표시 · unknown/NULL 표시 · 검증 항목 추가.
남은 비차단(배포 때): 운영 `BIND_HOST` 확인 · 배포 뒤 dev→운영 호출로 `current` 가 서버 주소로 안 보이는지 실측 · 앞단에 CDN 이 생기면 §4.3 을 다시 본다 · 출근 묻기 `observed`(이른 시각 + 늦은 장소)는 «추정» 으로 수용, Q위키 한 줄.
자체 반영 확인만 했다 — 반영본을 Fable 이 다시 보지는 않았다(한 사안 2회 아끼기, 완료 검증 1회에 남겨 둠).
