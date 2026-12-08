// Q note 시작 창 «목적» — 서버 q-note sessions.purpose 와 같은 값.
//   Irene 2026-11-07: «강의라고 했는데 저장할 때 다시 묻고 어느 고객 상담이냐고 묻는다 — 상담이라고 했을 때만 나와야».
//   [상담 저장](고객·접점 종류를 묻는 창) 은 목적이 «상담» 일 때만 연다. 목적이 없는 노트(옛 노트·녹음 파일 올리기·
//   목적을 안 고른 노트)는 지금처럼 보인다 — 있던 문을 갑자기 없애지 않는다. 다른 목적에서 필요해지면
//   설정(톱니)에서 목적을 «상담» 으로 바꾸면 버튼이 생긴다.
export const QNOTE_PURPOSES = ['meeting', 'consultation', 'lecture', 'interview', 'memo', 'other'] as const;

export function canSaveToSale(session: { purpose?: string | null } | null | undefined): boolean {
  const p = session?.purpose || '';
  return !p || p === 'consultation';
}

// «내 역할» (2026-12-08 · Irene «답을 내가 하거나 듣기만 하다 궁금해서 질문 … 혼란없게» · Fable 설계 DESIGN-FIX)
//   answer = 답하는 쪽(상대 질문에 AI 가 답을 미리 찾는다 — 옛 노트·NULL 도 이 동작)
//   listen = 듣는 쪽(질문은 «들린 질문» 으로 표시만, 자동 답 없음 — [답 찾기] 로 직접. 서버 live._auto_answer_on 이 막는다)
//   «둘 다» 는 두지 않는다 — 동작으로 설명할 수 없는 세 번째 칩은 그 자체가 혼란(Fable).
export const QNOTE_MY_ROLES = ['answer', 'listen'] as const;
export type QNoteMyRole = typeof QNOTE_MY_ROLES[number];

export function myRoleOf(session: { my_role?: string | null } | null | undefined): QNoteMyRole {
  return session?.my_role === 'listen' ? 'listen' : 'answer';
}

// 목적에서 고르는 기본값 — 화면에서만(서버는 추론하지 않는다). 강의 = 듣는 쪽, 나머지 = 답하는 쪽.
export function defaultMyRoleFor(purpose: string | null | undefined): QNoteMyRole {
  return purpose === 'lecture' ? 'listen' : 'answer';
}
