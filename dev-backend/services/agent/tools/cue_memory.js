// 앱 안 Cue 전용 — «기억해 둬» → 지식 카드 (2026-12-05 · docs/CUE_LEARNING_LOOP_2_DESIGN.md §3 ① · Fable Q1).
//   외부 AI 앱에는 열지 않는다(registry appOnly — mcp/server.js 목록·execute.runTool 둘 다 막는다, 가드 agentsurface).
//   쓰기는 행동 계층 cue_knowledge_actions.createCard 한 문. 상태(active/pending)는 서버가 역할로 정한다 — 입력에 status 칸이 없다.
const { err } = require('../errors');

const DONE_NOTE = {
  personal: 'Saved to the user\'s own Cue memory (only they can see it).',
  active: 'Saved to the workspace knowledge. Cue will use it from now on.',
  pending: 'Proposed to the workspace knowledge. An owner or admin will confirm it before Cue uses it.',
};

async function rememberForCue(p, a) {
  if (p.provider !== 'cue') throw err('NOT_FOUND', 'unknown_tool');
  const actions = require('../../actions/cue_knowledge_actions');
  const scope = a.scope === 'personal' ? 'personal' : 'workspace';
  const r = await actions.createCard({ userId: p.userId, platformRole: p.platformRole }, {
    businessId: p.businessId, scope, kind: scope === 'personal' ? 'preference' : (a.kind || 'custom'),
    title: a.title, body: a.body, source: 'cue_chat',
  });
  if (!r.ok) {
    if (r.code === 'secret_not_allowed') throw err('VALIDATION_ERROR', 'secret_not_allowed', { hint: 'Passwords, tokens and keys cannot be saved as Cue memory.' });
    if (r.code === 'reply_style_has_fact') throw err('VALIDATION_ERROR', 'reply_style_has_fact', { hint: 'Reply style may only describe tone, format and order — no emails, phone numbers, URLs or amounts.' });
    if (r.http === 403) throw err('PERMISSION_DENIED', r.code);
    throw err('VALIDATION_ERROR', r.code);
  }
  const card = r.data.card;
  return {
    knowledge_card: { card_id: card.id, scope, status: r.data.status, title: card.title },
    note: scope === 'personal' ? DONE_NOTE.personal : DONE_NOTE[r.data.status],
    created: true,
  };
}

module.exports = { rememberForCue };
