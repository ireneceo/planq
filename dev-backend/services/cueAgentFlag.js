// Cue 에이전트(내 PC 의 AI 가 PlanQ 일감을 처리) 기능 플래그 — 판정은 이 파일 한 곳 (docs/cue-agent/CUE_AGENT_DESIGN.md §4-0)
//
//   값은 env 2단뿐이다. businesses.modules(대표가 켜는 칸)는 쓰지 않는다 — 허용 목록이 아니다.
//     CUE_AGENT_ENABLED=1            — 운영 .env 에는 공개 결정 전까지 없다(배포 사전 점검이 막는다).
//     CUE_AGENT_WORKSPACE_IDS=6,7    — 켤 워크스페이스. 백엔드·MCP 두 프로세스가 같은 값이어야 한다.
//   ★ envOn() 이 false 면 DB 조회 없이 끝내야 한다 — 기존 길에 넣은 훅(담당자 변경·업무 삭제·서버 Cue 실행기)이
//     이 함수를 첫 줄에서 부른다(OFF 불변 · §2-3).
'use strict';

function envOn() {
  return process.env.CUE_AGENT_ENABLED === '1';
}

function workspaceIds() {
  if (!envOn()) return new Set();
  return new Set(String(process.env.CUE_AGENT_WORKSPACE_IDS || '')
    .split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0));
}

function isOn(businessId) {
  if (!envOn()) return false;
  const id = Number(businessId);
  return Number.isInteger(id) && workspaceIds().has(id);
}

// 6단계 — 서버에서 실행(Messages API). 켜기 값 CUE_AGENT_SERVER_RUN=1 이 없으면 실행기를 싣지도 않는다(PC 길만).
function serverRunOn() {
  return envOn() && process.env.CUE_AGENT_SERVER_RUN === '1';
}

// 두 프로세스(백엔드·MCP)가 같은 판정을 쓰는지 대조하는 값 — 시작할 때 서로 비교한다(2단계 MCP 에서 사용).
function fingerprint() {
  return envOn() ? `on:${[...workspaceIds()].sort((a, b) => a - b).join(',')}` : 'off';
}

// 라우트 문 — 꺼진 워크스페이스는 «없는 주소» 와 **똑같은** 404(Q-3).
//   자기 404 를 만들지 않고 이 라우터를 통째로 건너뛴다(next('router')) — 뒤 라우트·앱 기본 404 로 떨어져
//   env 가 없을 때(라우터 미마운트)와 응답 본문까지 같다. 자기 JSON 404 를 주면 «기능이 있다» 가 드러난다(골든 양성 대조 실측).
function assertOn(param = 'businessId') {
  return (req, res, next) => (isOn(req.params[param]) ? next() : next('router'));
}

module.exports = { envOn, serverRunOn, workspaceIds, isOn, fingerprint, assertOn };
