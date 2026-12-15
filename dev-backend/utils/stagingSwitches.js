// 스테이징 안전장치 — 운영 DB 사본으로 서버를 하나 더 띄울 때만 켠다 (docs/cue-agent/CUE_AGENT_DESIGN.md §5-2 · Q-19)
//
//   PLANQ_CRON_DISABLED=1     — server.js 의 예약 작업(크론·주기 타이머)을 하나도 걸지 않는다.
//   PLANQ_OUTBOUND_DISABLED=1 — 메일(시스템·사용자 메일함)·푸시·메신저를 밖으로 내보내지 않는다(보낸 척도 안 하고 «실패» 로 남는다).
//   ★ 둘 다 env 가 없으면 아무것도 하지 않는다 — 개발·운영 서버 동작은 그대로다.
//   ★ 사본 DB 에는 메일 계정 자격·푸시 구독·OAuth 토큰이 남아 있다. 이 두 줄이 없으면 사본 서버가
//     그 자격으로 고객에게 실제로 보내고, 토큰을 갱신해 원래 서버의 연결을 끊는다(Fable 2차 새 9).
'use strict';
const cronDisabled = () => process.env.PLANQ_CRON_DISABLED === '1';
const outboundDisabled = () => process.env.PLANQ_OUTBOUND_DISABLED === '1';
module.exports = { cronDisabled, outboundDisabled };
