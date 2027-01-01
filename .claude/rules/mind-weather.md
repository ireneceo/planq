---
paths:
  - "dev-backend/routes/mind_weather.js"
  - "dev-backend/routes/admin_mind_weather.js"
  - "dev-backend/services/mindWeather/**"
  - "dev-backend/models/MindWeather*.js"
  - "dev-backend/models/CityWeatherDay.js"
  - "dev-backend/data/mind-weather/**"
  - "dev-backend/scripts/*mind-weather*"
  - "dev-frontend/src/components/MindWeather/**"
  - "dev-frontend/src/pages/MindWeather/**"
  - "dev-frontend/public/locales/*/mindWeather.json"
---

# 마음 날씨 (내 기분 일기) — D158 · 설계 정본 `docs/MIND_WEATHER_DESIGN.md`(10절이 이긴다)

- **본인만 본다.** 대표·관리자·플랫폼 관리자·대리 로그인·통계·검색·내보내기·AI·활동 기록 어디에도 없다. 모델·표·`services/mindWeather` 를 부를 수 있는 파일은
  가드 `--category=mindweather`(`scripts/lib/guard-mind-weather.js` USE_OK) 목록뿐 — 줄을 더하는 것은 이 약속을 바꾸는 일이라 Irene·Fable 몫이다.
- **조건은 언제나 `user_id = 로그인한 사람`.** 요청에서 사용자 번호를 받지 않는다. 감사 기록·알림·메일·배지·로그 내용 없음(라우트 줄에 `// audit-exempt: 본인 전용 기록(D158)`).
- **켜짐 판정은 `services/mindWeather/flag.contextOf` 한 곳**(캐시 없음). 못 쓰면 `next('router')` — 없는 주소와 같은 답. 예외는 `DELETE /entries`(남은 기록이 있는 본인).
  `/me` 키 `mind_weather`·`mind_weather_leftover` 는 해당할 때만 **생긴다**(false 로 싣지 않는다).
- **기록은 `body_enc` 한 칸에 전부**(용도 `mind` · 추가 인증 값에 사람·날짜). 못 푸는 줄은 수로 알리고(`unreadable`) 그 위에 덮어쓰지 않는다(409 `unreadable`).
- **번호만 저장한다.** 말의 조사 값(`valence`·`arousal`)·칸(`box`)은 `catalog.js` 밖으로 내보내지 않는다. 말을 새로 짓지 않는다 — `check-mind-weather-words.js`.
- **평균·점수·비교·원인·권유 문장을 만들지 않는다.** «며칠» 과 «고른 것의 수» 만, 3일 미만 칸은 `few:true`. 모르는 날은 `unknown_days`(0 과 섞지 않는다).
- «오늘만 고르기» 는 서버로 내용을 보내지 않는다(`PUT /entries` 가 409 `mode_today`). `POST /today` 는 `shown|closed|passed|answered|stop|keep` 만 받는다.
- 켜는 배포 줄(`migrate-mind-weather.js --enable-business=`)은 Fable 완료 통과 뒤에만. 새 소식·도움말·영상 기능 목록에 싣지 않는다.
- 검사: `node dev-backend/scripts/check-mind-weather.js`(음성 시험 전부 · 개발 DB · 별도 포트).
