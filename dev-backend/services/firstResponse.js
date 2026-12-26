// 첫 응답 시간 — DB 없는 순수 계산(조회는 services/stats.js computeFirstResponse). 정의: Fable calc 2026-12-26.
//
// 표본 하나 = 고객이 말을 건 뒤 **아무 답도 못 받은 채 사람의 첫 답을 기다린 시간**.
//   · 연달아 온 고객 줄은 한 번의 기다림. 답이 없는 기다림은 표본이 아니다.
//   · 사람이 승인해 나간 Cue 초안 = 사람 답, 시각은 승인 시각(초안 생성 시각이 아니다).
//   · Cue 가 스스로 답하면 그 기다림은 **표본 없이 닫고** 건수(cue_answered)만 센다 —
//     계속 재면 Cue 가 해결한 문의가 «며칠 뒤 사람의 다른 말» 까지 길어져 AI 를 쓸수록 숫자가 나빠진다.
//   · 고객이 못 보는 것(내부 메모·대기/거절 초안)·시스템 줄은 없는 것으로 본다.
// 검산: scripts/check-first-response.js (guard-invariants firstresponse)

function median(values) {
  const v = [...values].sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

const yes = (v) => v === true || v === 1;
const ms = (v) => new Date(v).getTime();

// → { who: 'human' | 'cue' | 'client', at } · 무시할 줄은 null
function classify(m, { humanIds, aiIds }) {
  if (m.kind === 'system' || yes(m.is_internal) || m.sender_id == null) return null;
  const draft = m.ai_mode_used === 'draft';
  if (draft && !yes(m.ai_draft_approved)) return null;
  if (yes(m.is_ai) || draft) {
    const at = ms((draft && m.ai_draft_approved_at) || m.created_at);
    return { who: draft && humanIds.has(m.ai_draft_approved_by) ? 'human' : 'cue', at };
  }
  if (aiIds.has(m.sender_id)) return null;   // Cue 명의 환영 인사 — 답이 아니다
  return { who: humanIds.has(m.sender_id) ? 'human' : 'client', at: ms(m.created_at) };
}

function firstResponse(msgs, { humanIds, aiIds, until = Infinity }) {
  const rows = [];
  for (const m of msgs) {
    const c = classify(m, { humanIds, aiIds });
    if (c && c.at <= until) rows.push({ ...c, conv: m.conversation_id, id: m.id });
  }
  // 승인 시각은 만든 순서와 다르다 — 분류한 뒤 다시 줄 세운다.
  rows.sort((a, b) => a.conv - b.conv || a.at - b.at || a.id - b.id);

  const waiting = new Map();   // conversation_id → 고객이 말을 건 시각
  const minutes = [];
  let cueAnswered = 0;
  for (const r of rows) {
    if (r.who === 'client') {
      if (!waiting.has(r.conv)) waiting.set(r.conv, r.at);
    } else if (waiting.has(r.conv)) {   // 기다림이 없으면 응답이 아니라 발신
      if (r.who === 'human') minutes.push((r.at - waiting.get(r.conv)) / 60000);
      else cueAnswered += 1;
      waiting.delete(r.conv);
    }
  }
  const mid = median(minutes);
  // 반올림은 맨 끝 한 번만
  return { median_minutes: mid == null ? null : Math.round(mid * 10) / 10, samples: minutes.length, cue_answered: cueAnswered, minutes };
}

module.exports = { median, firstResponse };
