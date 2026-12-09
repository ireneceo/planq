// Cue 고객방 답변 방식 — 판정 한 곳 (2026-12-09 · Fable 설계 «Cue 답변 설정»)
//   Irene: «답변을 확실히 할지 말지 제대로 좀 선택하게 해줄래?»
//   순서: 워크스페이스 일시정지 → 방 끔(cue_enabled=false) → 방 값(cue_reply_mode) → 워크스페이스 값(smart 는 auto 로 읽음).
//   쓰는 곳: services/cue_orchestrator(답할 때) · routes/conversations GET/PUT …/cue(설정 화면) — 둘이 갈라지지 않게.
'use strict';

const WORKSPACE_MODES = ['auto', 'draft'];
const ROOM_CHOICES = ['inherit', 'auto', 'draft', 'off'];

// 옛 'smart'(KB 점수 ≥0.5 일 때만 발송)는 없앴다 — «확신 있을 때만» 은 LLM 의 reply/handoff 판정이 지킨다.
function normalizeWorkspaceMode(mode) {
  return mode === 'draft' ? 'draft' : 'auto';
}

// 화면 4택 값(inherit|auto|draft|off)
function roomChoice(conversation) {
  if (!conversation.cue_enabled) return 'off';
  return conversation.cue_reply_mode || 'inherit';
}

// 실제로 쓰일 방식: 'auto' | 'draft' | 'off'
function resolveCueReplyMode(business, conversation) {
  if (business.cue_paused) return 'off';
  if (!conversation.cue_enabled) return 'off';
  if (conversation.cue_reply_mode === 'auto' || conversation.cue_reply_mode === 'draft') return conversation.cue_reply_mode;
  return normalizeWorkspaceMode(business.cue_mode);
}

// 왜 답을 못 하나 — 설정 화면 상태 줄·채팅 칩. usage = cue_orchestrator.checkUsageLimit 결과
function blockedReason(business, conversation, usage) {
  if (business.cue_paused) return 'workspace_paused';
  if (!conversation.cue_enabled) return 'room_off';
  if (usage && usage.over) return 'usage_limit';
  return null;
}

module.exports = { WORKSPACE_MODES, ROOM_CHOICES, normalizeWorkspaceMode, roomChoice, resolveCueReplyMode, blockedReason };
