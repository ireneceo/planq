#!/usr/bin/env node
// feedback-ai-approve — 상황판 «끝까지 자동» 처리 방이 피드백·문의를 **AI 승인**(진행대기로) 한다.
//   2026-12-15 Irene: «내가 검토하기에서 승인한 것만 진행하라고 했나봐. 그러지 말고 알아서 승인하고 위 요청대로 해줘.»
//   설계 docs/FEEDBACK_APPROVAL_DESIGN.md §12 (Fable 설계 FIX 반영) · 상황판 ~/dev-server/INQUIRY_AUTO_FLOW.md
//
// 관리자 [승인] 과 같은 서비스 함수(services/feedbackRespond.respondToFeedback — aiApproval 경로)를 탄다. DB 를 직접 쓰지 않는다.
//   - 승인자는 사람으로 꾸미지 않는다: approved_by NULL · approved_via 'ai' · approval_note «AI 승인 — 근거: … · 방 … · Irene 2026-12-15 지시».
//   - 검토중을 거친다: 접수 → 검토중 → 진행대기 (감사 2행 · via ai). 닫힌 건은 «닫힌 뒤 고객 추가 문의» 가 있을 때만 다시 열고 승인.
//   - 고객 알림 없음 — 대신 **첫 답장이 먼저 나갔어야** 한다(스레드 마지막 글에 답글이 있어야 · 없으면 first_reply_required).
//   - 거절(보류)은 하지 않는다 — Irene 몫. 사람이 보류한 건(wontfix)·추가 문의 자체·이미 승인된 건은 건너뛴다.
//   - 예민한 건(돈·약관·법·개인정보·삭제·권한·운영 데이터·유실·보안·강한 항의·정책 변경·거절·영업·확신 없음)은 이 스크립트를 부르지 않는다 — 개발시작.md 1-B ★★.
//
// 입력 JSON: [{ "id": 12, "basis": "근거 한 줄(10자 이상)", "room": "<처리 방 번호>" }, …]
// 사용(운영 — **배포된 뒤부터만**. 배포 전 /tmp 복사로 돌리지 않는다: 옛 서비스가 AI 승인을 몰라 반쯤 적용된다. 시작 때 확인해 exit 2):
//   scp approvals.json irene@87.106.78.146:/tmp/fb-ai-approve.json
//   ssh irene@87.106.78.146 "cd /opt/planq/backend && node scripts/feedback-ai-approve.js /tmp/fb-ai-approve.json"          # dry-run
//   ssh irene@87.106.78.146 "cd /opt/planq/backend && node scripts/feedback-ai-approve.js /tmp/fb-ai-approve.json --apply"  # 적용
// exit: 0 = 끝(건마다 결과 출력) · 1 = 입력·실행 오류 · 2 = 배포 전(아무것도 안 함)
require('dotenv').config();
const fs = require('fs');

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const APPLY = args.includes('--apply');

const NOTE_HEAD = 'AI 승인 — 근거: ';
const noteTail = (room) => ` · 방 ${room} · Irene 2026-12-15 지시`;
const ROOM_RE = /^[A-Za-z0-9_-]{4,40}$/;

/** 입력 한 줄 → { id, note, room } 또는 { error } — 첫 전이 전에 다 잰다(길이 초과로 2단계에서 죽지 않게). */
function buildNote(row, max) {
  const id = Number(row && row.id);
  if (!Number.isInteger(id) || id <= 0) return { error: 'bad_id' };
  const room = String((row && row.room) || '').trim();
  if (!ROOM_RE.test(room)) return { id, error: 'bad_room' };
  let basis = String((row && row.basis) || '').replace(/\s+/g, ' ').trim();
  if (basis.length < 10) return { id, error: 'basis_too_short' };
  const room_ = noteTail(room);
  const room_len = NOTE_HEAD.length + room_.length;
  if (NOTE_HEAD.length + basis.length + room_.length > max) basis = `${basis.slice(0, max - room_len - 1)}…`;
  return { id, room, note: `${NOTE_HEAD}${basis}${room_}` };
}

/** 지금 상태에서 할 단계 — 멱등 표(설계 §12). { steps } 또는 { skip } 또는 { error } */
function planSteps(item, thread, doneAt = null) {
  if (item.parent_id) return { error: 'followup_not_approvable' };            // 부모 스레드를 승인한다
  if (item.status === 'wontfix') return { error: 'human_rejected' };          // 사람의 거절은 AI 가 다시 열지 않는다
  if (['queued', 'in_progress'].includes(item.status)) {
    return item.approved_at ? { skip: 'already_approved' } : { error: 'unexpected_unapproved_work_state' };
  }
  // 첫 답장 전제 — /mine awaiting_reply 와 같은 술어(스레드 마지막 글에 답글)
  const last = thread.length ? thread[thread.length - 1] : item;
  if (!(last.admin_response && String(last.admin_response).trim())) return { error: 'first_reply_required' };
  if (item.status === 'pending') return { steps: ['reviewing', 'queued'] };
  if (item.status === 'reviewing') return { steps: ['queued'] };
  if (item.status === 'done') {
    // 닫힌 시각 = 감사 기록의 마지막 «완료» 전이(답 없이 [완료]만 눌러도 남는다) · 없으면(옛 행) 마지막 답 시각 (2026-12-15 Fable 비차단 4)
    const closedAt = new Date(doneAt || item.responded_at || createdOf(item));
    const hasNew = !Number.isNaN(closedAt.getTime()) && thread.some((c) => new Date(c.created_at) > closedAt);
    return hasNew ? { steps: ['reviewing', 'queued'] } : { error: 'no_followup' };
  }
  return { error: `unknown_status_${item.status}` };
}

// 스레드(추가 문의)를 칸 이름 그대로 읽는다 — 모델 인스턴스는 접수 시각을 createdAt 으로 내어 created_at 이 비어 있다(실측: 그래서 «닫힌 뒤 추가 문의» 를 늘 못 봤다).
async function loadThread(sequelize, id) {
  const [rows] = await sequelize.query(
    'SELECT id, created_at, admin_response, responded_at FROM feedback_items WHERE parent_id = ? ORDER BY created_at ASC, id ASC',
    { replacements: [id] });
  return rows;
}
async function lastDoneAt(sequelize, id) {
  const [[r]] = await sequelize.query(
    `SELECT MAX(created_at) t FROM audit_logs WHERE target_type = 'feedback_item' AND target_id = ?
       AND action = 'feedback.status' AND JSON_UNQUOTE(JSON_EXTRACT(new_value, '$.status')) = 'done'`,
    { replacements: [id] });
  return r && r.t ? r.t : null;
}
const createdOf = (item) => (item.get ? item.get('createdAt') : null) || item.created_at;

async function main() {
  if (!file) { console.error('사용: node scripts/feedback-ai-approve.js <approvals.json> [--apply]'); process.exit(1); }
  const status = require('../services/feedbackStatus');
  const { sequelize } = require('../config/database');
  // 배포 전 확인 — 서비스가 AI 승인을 알고 칸이 있어야 한다
  const [cols] = await sequelize.query(`SELECT COLUMN_NAME c FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'feedback_items' AND COLUMN_NAME IN ('approved_via','approval_note')`);
  if (status.AI_APPROVAL !== 1 || cols.length !== 2) {
    console.error('[feedback-ai-approve] 배포 전 — 이 서버의 코드·DB 가 AI 승인을 모른다. 아무것도 안 함(다음 배포 뒤 다시).');
    process.exit(2);
  }
  const { FeedbackItem } = require('../models');
  const { respondToFeedback } = require('../services/feedbackRespond');
  const list = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(list)) throw new Error('JSON 은 배열이어야 한다');

  const seen = new Set();
  const results = [];
  for (const row of list) {
    const b = buildNote(row, status.AI_NOTE_MAX);
    if (b.error) { results.push({ id: b.id || row?.id, result: 'refused', code: b.error }); continue; }
    if (seen.has(b.id)) { results.push({ id: b.id, result: 'skipped', code: 'duplicate_in_file' }); continue; }
    seen.add(b.id);
    let item = await FeedbackItem.findByPk(b.id);
    if (!item) { results.push({ id: b.id, result: 'refused', code: 'not_found' }); continue; }
    const plan = planSteps(item, await loadThread(sequelize, item.id), await lastDoneAt(sequelize, item.id));
    if (plan.error) { results.push({ id: b.id, result: 'refused', code: plan.error, status: item.status }); continue; }
    if (plan.skip) { results.push({ id: b.id, result: 'skipped', code: plan.skip, status: item.status }); continue; }

    if (!APPLY) {
      // dry-run — 1단계 결과를 사본에 얹어 2단계를 판정한다(실제 행으로 물으면 review_required 거짓 빨강)
      const copy = { ...item.toJSON() };
      try {
        for (const next of plan.steps) Object.assign(copy, status.planTransition(copy, next, { ai: true, note: b.note }));
        results.push({ id: b.id, result: 'would_approve', from: item.status, steps: plan.steps, note: b.note });
      } catch (e) { results.push({ id: b.id, result: 'refused', code: e.code || e.message }); }
      continue;
    }
    try {
      for (const next of plan.steps) {
        item = await FeedbackItem.findByPk(b.id); // 단계마다 다시 읽는다 — 그새 사람이 바꿨으면 조건부 쓰기가 0행
        await respondToFeedback(item, { status: next, aiApproval: { note: b.note, room: b.room } });
      }
      results.push({ id: b.id, result: 'approved', steps: plan.steps, note: b.note });
    } catch (e) {
      if (!e || !e.code) throw e;
      results.push({ id: b.id, result: 'refused', code: e.code, status: item && item.status });
    }
  }
  for (const r of results) console.log(JSON.stringify(r));
  console.log(APPLY ? '적용 끝' : '(dry-run — --apply 를 주면 승인)');
  await sequelize.close();
}

if (require.main === module) {
  main().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
}
module.exports = { buildNote, planSteps };
