# 워크스페이스는 기기마다 따로 기억한다

> 2026-12-24 · Irene «디바이스가 다르면 전환 안내 안해도 되는 거 아니야? 왜 동기화? 일반적이야?» → «권고대로 진행해 줘»
> Fable 설계 판정 DESIGN-READY(방 467165cd). `docs/WORKSPACE_SCOPE_DESIGN.md` Q4 «모든 기기 같이»(2026-09-11)를 바꾼다. C1~C7 의 나머지는 그대로다.

## 사람이 보는 동작
- PC 에서 워크스페이스를 바꿔도 폰은 그대로다. 다른 기기 때문에 뜨던 «전환» 안내도 없다.
- 기기 = 저장소 하나(브라우저 하나 · 데스크탑 앱 하나 · 폰 앱 하나). 같은 PC 라도 브라우저와 데스크탑 앱은 따로다.
- 같은 브라우저의 다른 창·팝아웃은 종전대로 같이 바뀐다.
- 새 기기(기억이 없는 곳)는 마지막에 고른 곳에서 시작한다. 로그아웃하면 그 기기의 기억을 지운다.

## 두 값
| 값 | 뜻 | 쓰는 곳 |
|---|---|---|
| 기기 값 `localStorage pq_device_ws:<계정id>` | 이 기기가 보는 곳 | `utils/popout.ts` 함수로만 — 전환 · 초대 수락 · 생성 · 시험 로그인(무조건), 서버 답(조건부 `reconcileDeviceWorkspace`) |
| 정본 `users.active_business_id` | 마지막에 고른 곳 | 전환 · 수락 · 생성 · 시험 로그인 · 자가치유. 범위로 읽는 곳은 «기억 없는 기기의 첫 착지» 뿐 |

우선순위(`resolveViewScope`): 메일 고정 → 탭 고정 → 기기 값 → 정본. 탭 고정이 기기 값과 같으면 고정을 푼다.

## 불변식
1. 창이 그리는 워크스페이스 = `X-Workspace-Id` = 범위 없는 라우트가 답하는 범위. 정본은 범위가 아니다.
2. 새 화면은 워크스페이스가 있으면 언제나 `X-Workspace-Pinned: 1`. 서버 `adoptPinned → canEnter` 가 요청마다 확인한다(캐시 없음 — 내보내면 다음 요청부터 닫힌다).
3. 다른 기기의 전환은 이 창을 다시 띄우지도, 안내를 띄우지도 않는다. 소켓 `workspace:switched` 는 없다.
4. 같은 기기 창은 기기 값으로 모인다 — BroadcastChannel · `storage` 이벤트 · 창으로 돌아올 때 대조.
5. 서버 답으로 기기 값을 무조건 쓰지 않는다. «비었을 때 심기» · «물은 값이 거절됐을 때 교체» 뿐(무조건 쓰면 탭끼리 핑퐁).
6. 기기 범위 응답(`/me?view_scope=device` · refresh 의 `device_ws`)에는 `view_pinned`·`canonical_business_id` 가 없고 `is_active` 는 응답 범위다. 못 들어가는 곳이면 거절 대신 정본 + `view_scope:'device'`.
7. 새 접근 권한 0 — 전환해서 볼 수 있던 것만 보인다. 사칭 창은 기기 값을 읽지도 쓰지도 않는다.
8. 워크스페이스를 밝히지 않은 요청은 정본으로 채우지 않는다(옛 번들 호환 분기 삭제 — 운영 `[wsctx] summary` 40시간 legacy 0 확인, 2026-12-24).

## 하지 말 것
- `getPinKind`·`getPinnedWorkspace` 에 기기 값을 섞지 않는다(고정 = 따라가지 않는 창, 기기 값 = 같이 보는 곳).
- `setUser` 에서 응답 값으로 기기 값을 쓰지 않는다. `canEnter` 에 캐시를 넣지 않는다. 전환 때 정본 UPDATE 를 빼지 않는다.
- 수락·생성처럼 «이제 여기서 일한다» 는 새 길을 만들면 이동 직전에 `landOnWorkspace(user.id, 워크스페이스)` 를 부른다 — 안 부르면 옛 곳에 착지한다.

## 알고 두는 동작
- 브라우저의 «데스크탑 앱에서 열기» 는 고른 항목의 워크스페이스를 실어 넘긴다. 앱이 다른 곳을 보고 있었으면 앱이 그 워크스페이스로 바뀐다(사람이 고른 넘기기).
- 브라우저가 저장소를 비우면 그 기기는 «새 기기» 다.
- 배포 순서: 화면 파일이 서버 재시작보다 몇 분 먼저 나간다. 그 사이 새 화면은 옛 서버의 답을 고쳐 읽는다(`fetchMeOnce`).

## 검사
`node dev-backend/scripts/check-device-workspace.js`(서버) · `scripts/e2e/run.js --suite wsdevice,wssync,wstab,mailpin,desktopws,wslastpath`
