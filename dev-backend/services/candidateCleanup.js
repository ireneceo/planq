// N+36 옵션 D — 업무 후보 만료 정책 cron.
//
// 30년차 분석가 결정 (사용자 호소: "오래된 업무 후보 자동 정리"):
//   - 30일 이전 pending 후보 → hidden_at 마크 (기본 list 에서 숨김, "이전 후보 보기" 토글로 회복 가능)
//   - 90일 이전 rejected 또는 60일 이전 hidden 후보 → hard delete (DB 위생)
//
// 매일 03:00 (워크스페이스 영업 시간 외) 1회 실행.

// cronalive-exempt: 후보 숨김·삭제는 지운 워크스페이스도 같은 위생 규칙(외부 발송 없음)
const cron = require('node-cron');
const { Op } = require('sequelize');
const { TaskCandidate } = require('../models');

const HIDE_AFTER_DAYS = 30;       // pending 후보 hide
const DELETE_REJECTED_AFTER_DAYS = 90;  // rejected 영구 삭제
const DELETE_HIDDEN_AFTER_DAYS = 60;    // hidden + 60일 이상 → 영구 삭제

async function runCleanup() {
  try {
    const now = Date.now();
    const hideCutoff = new Date(now - HIDE_AFTER_DAYS * 24 * 3600 * 1000);
    const deleteRejectedCutoff = new Date(now - DELETE_REJECTED_AFTER_DAYS * 24 * 3600 * 1000);
    const deleteHiddenCutoff = new Date(now - DELETE_HIDDEN_AFTER_DAYS * 24 * 3600 * 1000);

    // 1) 30일 이전 pending → hidden_at 마크 (+ 업무 사건 candidate.expired — 일괄 update 라 모델 훅이 안 타서 여기서 남긴다)
    const hideWhere = { status: 'pending', hidden_at: null, extracted_at: { [Op.lt]: hideCutoff } };
    const toHide = await TaskCandidate.findAll({ where: hideWhere, attributes: ['id', 'business_id', 'project_id', 'conversation_id', 'email_thread_id', 'qnote_session_id', 'source_file_id', 'extracted_by_user_id', 'owner_user_id', 'status'], raw: true });
    const [hiddenCount] = await TaskCandidate.update(
      { hidden_at: new Date() },
      { where: { ...hideWhere, id: { [Op.in]: toHide.map((r) => r.id) } } }
    );
    if (toHide.length) await require('./workEvents').recordCandidatesExpired(toHide).catch((e) => console.warn('[candidateCleanup] events', e.message));
    // 숨긴 후보는 «확인 필요» 숫자에서 빠진다 — 볼 수 있던 사람들에게 신호(출처별 한 번 · services/candidateSignal · 2-C R7)
    if (toHide.length) await require('./candidateSignal').emitCandidates(null, toHide, 'candidate:updated');

    // 2) 90일 이전 rejected → hard delete
    const rejectedDeleted = await TaskCandidate.destroy({
      where: { status: 'rejected', resolved_at: { [Op.lt]: deleteRejectedCutoff } },
    });

    // 3) hidden 60일 이상 → hard delete
    const hiddenDeleted = await TaskCandidate.destroy({
      where: { hidden_at: { [Op.lt]: deleteHiddenCutoff } },
    });

    console.log(`[candidateCleanup] hidden:${hiddenCount} rejected_deleted:${rejectedDeleted} hidden_deleted:${hiddenDeleted}`);
  } catch (e) {
    console.warn('[candidateCleanup] failed:', e.message);
  }
}

function initCandidateCleanupCron() {
  // 매일 03:00 KST (서버는 UTC, cron 은 서버 시각 기준 — 'Asia/Seoul' 옵션 지원하면 명시)
  cron.schedule('0 3 * * *', runCleanup, { timezone: 'Asia/Seoul' });
  console.log('[candidateCleanup] cron registered (daily 03:00 KST)');
}

module.exports = { initCandidateCleanupCron, runCleanup };
