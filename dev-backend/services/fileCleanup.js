// fileCleanup — «오래된 파일 한 번에 정리» (2026-12-15 · Irene «오래된 파일 한번에 지워드려요. 기간 선택해 주시면 삭제해 드릴게요»)
// 설계·판정: docs/LIMIT_HELP_DESIGN.md §2 · §5(Fable DESIGN-CHANGES 1~11 반영)
//
// 무엇을 하나: 고른 날짜보다 먼저 올린 파일을 **휴지통으로** 옮긴다(trashFile 그대로 — 쿼터 즉시 반환 · 보관 기간 안 복구).
// 후보 술어는 여기 **한 곳**(candidateWhere + 본문 그림 거르기) — 미리보기·실행이 같은 함수를 부른다.
//   · 이 워크스페이스 · 휴지통 아님 · PlanQ 저장소(storage_provider='planq' — Drive·S3 저장분은 용량을 안 쓴다) · created_at < before
//   · 대표가 읽을 수 있는 파일만(fileListWhereByLevel — 남의 «나만 보기» 는 대표에게도 닫혀 있다 · Fable 6)
//   · 증빙 제외(services/evidenceFiles · Fable 2) · live 연결 제외(문서 첨부·본문 그림·일정 자료·프로젝트 연결·연락처 사진 · Fable 3)
//   · 채팅 첨부는 포함(원본을 따라 채팅에서도 사라진다 — 숫자로 알림) · keepChat 이면 뺀다(Irene 결정 열림 — Fable 권고 기본 포함)
// 하한: 워크스페이스 시간대 기준 오늘 −30일보다 이른 날짜만(Fable 10).
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const { evidenceSql } = require('./evidenceFiles');
const { pathVariants } = require('./fileRefs');
const { bodyHasImage } = require('./imageCtx');
const { todayInTz, addDaysStr, startOfDayInTz } = require('../utils/datetime');

const MIN_AGE_DAYS = 30;
const BATCH = 500;          // Fable 8 — 호출당 트랜잭션 하나
const SAMPLE = 20;

class CleanupError extends Error {
  constructor(code, status = 400, extra = {}) { super(code); this.code = code; this.status = status; this.extra = extra; }
}

/** before(YYYY-MM-DD) → 그 날 0시(워크스페이스 시간대) 시각. 하한을 넘으면 거절. */
async function resolveBefore(businessId, before) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(before || ''))) throw new CleanupError('invalid_before');
  // 2026-02-31·2025-13-01 같은 없는 날짜는 거절 — 넘기면 3월로 밀려 30일 하한을 넘거나 500 이 난다(Fable 완료 검증 4)
  const d = new Date(`${before}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== before) throw new CleanupError('invalid_before');
  const { Business } = require('../models');
  const biz = await Business.findByPk(businessId, { attributes: ['id', 'timezone'] });
  const tz = (biz && biz.timezone) || 'Asia/Seoul';
  const latest = addDaysStr(todayInTz(tz), -MIN_AGE_DAYS);
  if (before > latest) throw new CleanupError('before_too_recent', 400, { latest });
  return { at: startOfDayInTz(before, tz), latest, tz };
}

// live 연결 — 문서 첨부·일정 자료·프로젝트 연결·연락처 사진·에디터 그림 경로(본문 그림은 아래 JS 로 한 번 더).
function liveSql(alias) {
  const id = `${alias}.id`;
  return `(EXISTS (SELECT 1 FROM post_attachments lv1 JOIN posts lp ON lp.id = lv1.post_id WHERE lv1.file_id = ${id} AND lp.deleted_at IS NULL)
    OR EXISTS (SELECT 1 FROM calendar_event_attachments lv2 WHERE lv2.file_id = ${id})
    OR EXISTS (SELECT 1 FROM project_refs lv3 WHERE lv3.entity_type = 'file' AND lv3.entity_id = ${id})
    OR EXISTS (SELECT 1 FROM client_contacts lv4 WHERE lv4.photo_file_id = ${id})
    OR EXISTS (SELECT 1 FROM client_interactions lv5 WHERE lv5.file_id = ${id})
    OR EXISTS (SELECT 1 FROM kb_documents lv6 WHERE lv6.deleted_at IS NULL AND (lv6.source_file_id = ${id} OR JSON_CONTAINS(COALESCE(lv6.attached_file_ids, JSON_ARRAY()), CAST(${id} AS JSON))))
    OR EXISTS (SELECT 1 FROM email_drafts lv7 WHERE JSON_CONTAINS(COALESCE(lv7.attachment_file_ids, JSON_ARRAY()), CAST(${id} AS JSON)))
    OR COALESCE(${alias}.file_path, '') LIKE '%editor-images%')`;
}

function baseWhere(businessId, beforeAt) {
  return { business_id: businessId, deleted_at: null, storage_provider: 'planq', created_at: { [Op.lt]: beforeAt } };
}

/** 문서 본문에 그림으로 박힌 파일 id 집합 — fileUsage 와 같은 판정(LIKE 후보 → bodyHasImage 확정). */
async function bodyImageIds(businessId, files) {
  const byName = new Map();
  for (const f of files) { const n = String(f.file_path || '').split('/').pop(); if (n && n.length >= 8) byName.set(n, f.id); }
  const names = [...byName.keys()];
  const hit = new Set();
  for (let i = 0; i < names.length; i += 40) {
    const chunk = names.slice(i, i + 40);
    const rep = { b: businessId };
    const likes = chunk.map((_, j) => `content_json LIKE :n${j}`).join(' OR ');
    chunk.forEach((n, j) => { rep[`n${j}`] = `%${n.replace(/[%_\\]/g, '\\$&')}%`; });
    const [rows] = await sequelize.query(`SELECT content_json FROM posts WHERE business_id = :b AND deleted_at IS NULL AND (${likes})`, { replacements: rep });
    for (const p of rows) for (const n of chunk) if (bodyHasImage([p.content_json], n)) hit.add(byName.get(n));
  }
  return hit;
}

/** 채팅 첨부 — 후보 파일 id → 그 첨부가 걸린 대화방 id 목록(고객·게스트 방 여부 포함). */
async function chatLinks(businessId, files) {
  const out = new Map();
  if (!files.length) return out;
  const ids = files.map((f) => f.id);
  const [rows] = await sequelize.query(
    `SELECT ma.file_id, m.conversation_id,
            (c.client_id IS NOT NULL OR EXISTS (SELECT 1 FROM conversation_participants cp WHERE cp.conversation_id = c.id AND cp.role = 'client' AND cp.is_viewer = 0)) AS customer
       FROM message_attachments ma JOIN messages m ON m.id = ma.message_id JOIN conversations c ON c.id = m.conversation_id
      WHERE ma.file_id IN (:ids) AND ma.deleted_at IS NULL AND c.business_id = :b AND (m.is_deleted IS NULL OR m.is_deleted = 0)`,
    { replacements: { ids, b: businessId } });
  for (const r of rows) {
    if (!out.has(r.file_id)) out.set(r.file_id, []);
    out.get(r.file_id).push({ conv: Number(r.conversation_id), customer: !!Number(r.customer) });
  }
  return out;
}

/**
 * 후보 고르기 — 미리보기·실행이 같이 쓴다.
 * @returns {candidates, excluded:{private, linked, evidence}, chat:Map}
 */
async function pickCandidates(scope, beforeAt, { keepChat = false } = {}) {
  const { File } = require('../models');
  const { fileListWhereByLevel } = require('../middleware/access_scope');
  const businessId = scope.businessId;
  const base = baseWhere(businessId, beforeAt);
  const attrs = ['id', 'business_id', 'file_name', 'file_size', 'file_path', 'created_at', 'storage_provider', 'project_id', 'gdrive_mirror_id', 'deleted_at'];

  const total = await File.count({ where: base });
  const visible = await File.count({ where: { [Op.and]: [base, fileListWhereByLevel(scope)] } });
  const evid = sequelize.literal(evidenceSql('`File`'));
  const evidenceCount = await File.count({ where: { [Op.and]: [base, fileListWhereByLevel(scope), evid] } });
  let rows = await File.findAll({
    where: { [Op.and]: [base, fileListWhereByLevel(scope), sequelize.literal(`NOT ${evidenceSql('`File`')}`), sequelize.literal(`NOT ${liveSql('`File`')}`)] },
    attributes: attrs, order: [['file_size', 'DESC'], ['id', 'ASC']],
  });
  const sqlLinked = visible - evidenceCount - rows.length;
  const imgs = await bodyImageIds(businessId, rows);
  rows = rows.filter((f) => !imgs.has(f.id));
  const chat = await chatLinks(businessId, rows);
  let keptChat = 0;
  if (keepChat) { const before = rows.length; rows = rows.filter((f) => !chat.has(f.id)); keptChat = before - rows.length; }
  return {
    candidates: rows,
    excluded: { private: total - visible, evidence: evidenceCount, linked: sqlLinked + imgs.size, chat_kept: keptChat },
    chat,
  };
}

/** 실제로 돌아올 용량 — 같은 바이트를 후보 밖의 산 행(파일 형제·업무 첨부 사본·남는 채팅 첨부)이 쥐면 0(Fable 5). */
async function freedBytes(candidates) {
  if (!candidates.length) return 0;
  const ids = candidates.map((f) => f.id);
  const groups = new Map();   // 대표 경로 → {size, variants}
  for (const f of candidates) {
    const v = pathVariants(f.file_path);
    const key = v[v.length - 1] || String(f.id);
    if (!groups.has(key)) groups.set(key, { size: Number(f.file_size) || 0, variants: v });
  }
  const allV = [...new Set([...groups.values()].flatMap((g) => g.variants))];
  const held = new Set();
  for (let i = 0; i < allV.length; i += 500) {
    const v = allV.slice(i, i + 500);
    const [a] = await sequelize.query(`SELECT file_path FROM files WHERE file_path IN (:v) AND deleted_at IS NULL AND id NOT IN (:ids)`, { replacements: { v, ids } });
    const [b] = await sequelize.query(`SELECT file_path FROM task_attachments WHERE file_path IN (:v)`, { replacements: { v } });
    const [c] = await sequelize.query(`SELECT file_path FROM message_attachments WHERE file_path IN (:v) AND deleted_at IS NULL AND (file_id IS NULL OR file_id NOT IN (:ids))`, { replacements: { v, ids } });
    for (const r of [...a, ...b, ...c]) held.add(r.file_path);
  }
  let sum = 0;
  for (const g of groups.values()) if (!g.variants.some((v) => held.has(v))) sum += g.size;
  return sum;
}

async function preview(scope, before, opts = {}) {
  const { at, latest } = await resolveBefore(scope.businessId, before);
  const { candidates, excluded, chat } = await pickCandidates(scope, at, opts);
  const convs = new Set(); const custConvs = new Set(); let chatFiles = 0;
  for (const f of candidates) {
    const links = chat.get(f.id);
    if (!links) continue;
    chatFiles += 1;
    for (const l of links) { convs.add(l.conv); if (l.customer) custConvs.add(l.conv); }
  }
  const { stampFor } = require('./retentionPolicy');
  const purgeAt = await stampFor(scope.businessId, 'trash', new Date());
  return {
    before, latest,
    count: candidates.length,
    bytes: candidates.reduce((s, f) => s + (Number(f.file_size) || 0), 0),
    freed_bytes: await freedBytes(candidates),
    sample: candidates.slice(0, SAMPLE).map((f) => ({ id: f.id, file_name: f.file_name, file_size: Number(f.file_size) || 0, created_at: f.created_at })),
    excluded,
    chat: { files: chatFiles, rooms: convs.size, customer_rooms: custConvs.size },
    purge_after: purgeAt ? purgeAt.toISOString() : null,
    batch: BATCH,
  };
}

/**
 * 한 묶음(최대 500개) 휴지통으로. expected_count = 직전 미리보기·직전 묶음의 remaining — 다르면 409 changed.
 * Drive 사본 회수는 응답 뒤 백그라운드(Fable 9).
 */
async function runBatch(req, scope, before, { expectedCount, keepChat = false } = {}) {
  const { at } = await resolveBefore(scope.businessId, before);
  const { candidates } = await pickCandidates(scope, at, { keepChat });
  if (Number(expectedCount) !== candidates.length) {
    throw new CleanupError('changed', 409, { count: candidates.length });
  }
  const batch = candidates.slice(0, BATCH);
  if (!batch.length) return { moved: 0, remaining: 0, freed_bytes: 0 };
  const files = require('../routes/files');
  const { BusinessStorageUsage } = require('../models');
  const usageOf = async () => {
    const u = await BusinessStorageUsage.findOne({ where: { business_id: scope.businessId }, attributes: ['bytes_used'] });
    return u ? Number(u.bytes_used) || 0 : 0;
  };
  const beforeBytes = await usageOf();
  const t = await sequelize.transaction();
  const mq = [];
  let moved = [];
  try {
    // 같은 묶음을 두 창이 동시에 누르면 두 번째가 이미 옮긴 행을 다시 옮겨 용량을 두 번 돌려준다(Fable 완료 검증 2) —
    // 트랜잭션 안에서 행을 잠그고 아직 휴지통이 아닌 것만 다시 고른다.
    const { File } = require('../models');
    const live = await File.findAll({
      where: { id: batch.map((f) => f.id), business_id: scope.businessId, deleted_at: null },
      transaction: t, lock: t.LOCK.UPDATE,
    });
    moved = live;
    for (const f of live) await files.trashFile(f, req, t, mq);
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }
  if (!moved.length) return { moved: 0, remaining: Math.max(0, candidates.length - batch.length), freed_bytes: 0 };
  const afterBytes = await usageOf();
  // 되돌릴 수 없는 외부 호출(Drive 사본 회수)은 커밋 뒤 · 응답 뒤로
  setImmediate(() => { files.flushMirrorRecalls(mq).catch((e) => console.warn('[fileCleanup] Drive 회수 실패', e.message)); });
  for (const f of moved) files.broadcastFile(req, { id: f.id, business_id: f.business_id, project_id: f.project_id }, 'file:deleted');
  const freed = Math.max(0, beforeBytes - afterBytes);
  require('./auditService').logAudit(req, {
    action: 'file.cleanup_by_age',
    targetType: 'file',
    targetId: null,
    businessId: Number(scope.businessId),
    newValue: { before, keep_chat: !!keepChat, count: moved.length, freed_bytes: freed, file_ids: moved.map((f) => f.id) },
  });
  return { moved: moved.length, remaining: candidates.length - batch.length, freed_bytes: freed };
}

module.exports = { preview, runBatch, pickCandidates, resolveBefore, CleanupError, MIN_AGE_DAYS, BATCH };
