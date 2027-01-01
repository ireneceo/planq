# Q note — 폰 화면이 꺼지거나 앱을 내려도 이어지는 음성 기록 (단계 2/3)

2026-12-31 · 방 bce3254e · [Fable] 설계 DESIGN: READY · [Opus] 구현·측정. 앞 단계 `QNOTE_MULTIDEVICE_RECORDING_DESIGN.md` C절.
Irene: «모바일에서 화면 꺼져도 앱에서 계속 되는 거 맞지?» · «앱을 닫으면 노트 녹음이 꺼져? … 이제 안 멈출 수 있는 거 아니야?» → 2026-12-09 «권고대로».

**답**: 화면을 끄거나 앱을 내려도 이어진다. 앱을 밀어서 종료하면 멈추고, 그때까지 받은 기록은 저장된다. (새 앱 빌드 + 아이폰은 iOS 17 이상)

## 근거
- 아이폰: WebKit 226620(개발자 답) «UIBackgroundModes 에 audio 가 없을 때 음소거한다» · 233419(2024-08, iOS 17.5.1 — audio 를 넣으니 화면이 꺼져도 마이크 동작). iOS 15·16 은 넣어도 음소거된다는 보고 → 17 미만은 옛 동작.
- 안드로이드: 9+ 뒤에 있는 앱의 마이크는 무음 → microphone 전경 서비스. 12+ 는 뒤에서 시작 금지 → 녹음이 열린 직후(화면이 보일 때) 시작.

## 결정
| | 결정 | 거절한 것 |
|---|---|---|
| 아이폰 | `audio` 모드 + 웹 녹음 그대로, 네이티브는 감시·알림만 | 네이티브 캡처(소켓·잠금·과금 계약이 두 벌) — iOS 17+ 측정이 실패할 때만 다시 |
| 안드로이드 | microphone 전경 서비스 | 뒤로 갈 때 시작(12+ 금지) |
| 판정 | 웹 한 곳 `nativeRecKeep.canKeep` + 끄는 스위치 | 네이티브 고정(새 빌드 없이 못 끈다) |
| 숨은 화면 재연결 | 금지 유지 — 끊기면 «멈췄습니다» 알림. 망 전환 이어가기는 U8(측정에서 끊김이 나오면, Fable 한 줄 확인 뒤) | 숨은 화면 전체 재연결 |
| 주머니 과금 | 맥박 끊김 알림(60초) · 60분마다 상기 · 숨은 채 10분 무음이면 멈춤 · 기존 4시간·한도 | 시간만으로 종료 |

## 조각
- 서버 `q-note/services/stream_stats.py` — 연결 끝에 `stream_summary` 한 줄(숨은 구간의 벽시계·소리 초·최대 틈·소리 크기·OS). DB 칸 없음.
- 다리 `src/services/nativeRecKeep.ts` ↔ `RecordingKeepPlugin.java`·`RecordingKeepService.java` ↔ `RecordingKeep.swift` (플러그인 `RecordingKeep`, 메서드 같음).
- 엔진 `qnoteRecorder.ts` — 열리면 start, `teardown` 에서 stop. 맥박은 타이머가 아니라 **소리 조각**에서(숨은 화면 타이머는 늘어진다), 트랙이 음소거면 맥박을 내지 않는다.
- 제출 막기 `dev-frontend/native-release-gates.json` + `scripts/native-rec-keep-check.js`.

## 합격 기준 (`stream_summary`)
`hidden_wall ≥ 600` · `hidden_audio/hidden_wall ≥ 0.98` · `hidden_max_gap ≤ 2` · `hidden_gaps_gt2 = 0` · 연결 하나로 끝까지. `hidden_zero ≤ 2` · `hidden_max_silence ≤ 30`(재는 동안 옆에서 말소리를 계속 틀어 둔다) · 숨은 구간 받아쓰기 ≥ 1.

> **왜 무음 칸이 있나 (2026-12-31 에뮬레이터 실측):** 안드로이드 14 는 전경 서비스 없이 앱을 내리면 **60초 뒤 마이크를 막는데, 소리 조각은 그대로 오고 내용만 0** 이다. 길이·틈·최대 크기(`hidden_peak`)만 보면 «이어짐» 으로 속는다 — 처음 기준이 그랬다. 그래서 대조군은 60초보다 길게 재야 뒤집힌다.

> **5분 얼림 (2027-01-01 실측 — 설계에 없던 것):** 전경 서비스가 살아 있고 마이크가 열려 있어도 크롬 엔진은 **숨은 지 348초에 페이지를 얼린다**(`freeze` 사건 · 3번 모두 같은 지점, 홈·화면 끔·절전). 엔진 규칙은 «보이거나 소리를 내는 페이지» 만 예외다([page_scheduler_impl.cc](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/third_party/blink/renderer/platform/scheduler/main_thread/page_scheduler_impl.cc)).
> → 기록 중에만 `KeepWebView` 가 «창이 사라졌다» 를 엔진에 전하지 않고, 페이지에는 `screenHidden` 으로 따로 알려 `document.visibilityState` 를 «숨음» 으로 덮는다(`nativeRecKeep.overrideVisibility`). 무음 재생으로 막지 않는다. **그래서 안드로이드 측정은 6분보다 짧으면 증명이 아니다.**

양성 대조군: `localStorage planq_reckeep_off=1` 이면 실패해야 한다.

## 에뮬레이터 실측 (안드로이드 14 · 2027-01-01 · `scripts/native-rec-keep-emulator.js`)
| 조건 | 결과 |
|---|---|
| 기능 끔 · 홈 90초 (대조군) | 60초에 마이크 막힘 — 무음 31.1초 → 안 이어짐 |
| 기능 켬 · 홈 90초 | 무음 0.5초 → 이어짐 |
| `KeepWebView` 없이 · 홈/화면 끔/절전 | 346~347초에 얼림 → 안 이어짐 (3/3) |
| **최종 · 화면 끔 + 깊은 절전 620초** | 숨은 621.1초 · 소리 617.6초(99.4%) · 최대 틈 0.76초 · 무음 0.5초 · 문장 147 → **이어짐** |
| 숨은 채 연결 끊김 / 맥박 끊김 | «멈췄습니다» 알림 · 서비스 0 · 돌아오면 다시 이음 |
| 알림 [기록 멈추기] / 앱 밀어 종료 | 기록·서비스·알림 0 · 서버 연결 닫힘 |
| 안드로이드 16 · 기능 끔 · 홈 (대조군) | 4초 만에 연결 끊김 |
| 안드로이드 16 · 화면 끔 + 깊은 절전 (에뮬레이터 마이크가 무음) | 얼림 없이 594초 계속 받음 → **연속 10분 무음에 스스로 멈추고 알림** |
| 안드로이드 16 · 연결 끊김 / 알림 멈추기 / 앱 종료 | 위와 같음 |

안드로이드 16 에서 **말소리가 담기는지는 못 쟀다**(에뮬레이터에 소리 주입이 안 됨) — 실기기 몫.
에뮬레이터 합격은 실기기 합격이 아니다 — 아이폰은 이 서버에서 컴파일도 못 했다(Codemagic 이 첫 컴파일).

## 하지 말 것
앱의 AVAudioSession 설정 · 무음 재생 연명 · 자동 음소거 해제 · 숨은 화면의 새 getUserMedia/잠금 · 맥박 setInterval · 알림에 노트 제목·받아쓴 글 · 배터리 최적화 예외 · 측정 전 스토어 제출 · 3/3 먼저 만들기.

## 심사 문구
**App Store 심사 메모(en)** — Background audio (UIBackgroundModes: audio) is used only for Q note, our meeting note feature. When the user taps Start Transcribing, the app captures microphone audio and streams it for live transcription. Meetings often run 30–90 minutes with the phone locked on the table, so transcription must continue when the screen locks or the user switches apps. It starts only by an explicit user tap, the system microphone indicator stays visible, and it stops when the user taps Stop, closes the app, or after 10 minutes of silence in the background. The app never plays silent audio to stay alive. Audio is not stored; only the transcript is saved. To test: log in with the demo account → Q note → New note → Start Transcribing → lock the screen for a minute → unlock: the transcript has continued.

**Play 전경 서비스 신고(Microphone, en)** — Q note transcribes meeting audio live. The user starts it with the Start Transcribing button; a foreground service with an ongoing notification (elapsed time and a Stop action) keeps microphone capture running when the screen turns off or the user switches apps during a meeting. The service starts only while the app is visible and after the user taps the button, and stops when the user taps Stop (in the app or the notification), swipes the app away, the connection is lost, or after 10 minutes of silence in the background. Without it, a meeting transcript would be cut every time the screen locks.
시연 영상(30~60초): 기록 시작 → 알림 → 홈 → 화면 끔·켬 → 앱 복귀(글이 이어짐) → 알림 [기록 멈추기].
