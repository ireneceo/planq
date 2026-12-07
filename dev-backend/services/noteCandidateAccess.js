// Q note 업무 후보 — 누가 보고 처리할 수 있나 (한 곳).
//
//   Q note 는 사적 공간이다(.claude/rules/qnote.md). 노트에서 뽑은 후보 제목·설명은 노트 내용의 발췌이므로
//   **세션 주인** 또는 **그 후보를 직접 뽑은 사람**(공유받은 노트에서 자기가 뽑은 경우)만 본다.
//   2026-12-07 — 노트 브릿지·업무 인박스·프로젝트 후보 목록·프로젝트 후보 처리 3문·합쳐 등록이 각자 판정해
//   세 문이 프로젝트 멤버·워크스페이스 멤버 누구에게나 열려 있었다(Fable 완료 검증 FAIL 실측). 다섯 곳이 이 파일을 쓴다.
//
//   주인 판정은 q-note 내부 문(verifyQnoteSession) — q-note 가 응답하지 않으면 «주인 아님»(닫힌 쪽).
//   목록 술어(noteVisibleWhere)는 SQL 이라 «뽑은 사람» 축만 쓴다 — 주인이 남이 뽑은 후보까지 보는 곳은 노트 화면 브릿지.
const { Op } = require('sequelize');

async function isNoteOwner(userId, businessId, sessionId) {
  try {
    const { verifyQnoteSession } = require('./qnoteOwnership');
    const v = await verifyQnoteSession({ sessionId, userId, businessId });
    return !!v.ok;
  } catch { return false; }
}

// 노트 후보가 아니면 true(이 함수는 노트 축만 본다 — 다른 출처의 권한은 호출부가 따로 본다).
async function canHandleNoteCandidate(userId, cand) {
  if (!cand || !cand.qnote_session_id) return true;
  if (Number(cand.extracted_by_user_id) === Number(userId)) return true;
  if (!cand.business_id) return false;
  return isNoteOwner(userId, cand.business_id, cand.qnote_session_id);
}

// 목록용 — 노트 후보는 내가 뽑은 것만, 나머지 출처는 그대로.
function noteVisibleWhere(userId) {
  return { [Op.or]: [{ qnote_session_id: null }, { extracted_by_user_id: Number(userId) }] };
}

module.exports = { isNoteOwner, canHandleNoteCandidate, noteVisibleWhere };
