// 대화 내보내기 파일(카카오톡·WhatsApp «대화 내보내기» .txt/.csv) → 업무 후보. 2026-12-17
//   설계 docs/messenger-integration/STEP2_INBOUND_FOUNDATION_DESIGN.md §11 (Fable DESIGN-FIX 반영 · 결정 D53)
//   ★ 사용자가 직접 내보내 올린 파일만 — 자동 읽기·동기화 없음(D52·D53). 풀어 낸 대화는 저장하지 않는다(후보 제목·설명·줄 지문만).
//   ★ 본 줄 원장(chat_export_seen_lines) — 사람별·파일 무관 지문. 다시 내보낸 새 파일·기간 넓히기에서도 이미 본 줄은 다시 보내지 않는다.
//   ★ 원문은 모두 울타리 안(task_extractor.buildExtractionMessages) — 이름·방 이름도 safeLabel. 내 이름은 파싱된 참여자 목록에서만.
'use strict';
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const TaskCandidate = require('../models/TaskCandidate');
const ex = require('./task_extractor');
const { parseChatExport } = require('./chatExportParse');
const { recordUsage, checkUsageLimit } = require('./cue_orchestrator');

const MODEL = require('./llm').modelFor('task_extract');   // 원장 라벨 = 실제 모델(ex.callLLMJson → task_extract)
const BATCH = 60;           // 한 번에 보내는 메시지 수
const MAX_BATCHES = 8;      // 한 번 누를 때 최대 480줄(최근 것부터)
const MAX_BYTES = 5 * 1024 * 1024;
const MSG_MAX = 600;        // 한 메시지 최대 글자
const EXT_OK = /\.(txt|csv)$/i;

// 같은 사람 × 같은 파일 동시 실행 막기 — 백엔드는 프로세스 하나(ecosystem fork · instances 1)라 메모리로 충분. 10분 뒤 풀림.
//   ★ 클러스터(여러 프로세스)로 바꾸면 이 잠금은 무효 — DB 잠금으로 옮길 것.
const locks = new Map();
function takeLock(key) {
  const t = locks.get(key);
  if (t && Date.now() - t < 10 * 60 * 1000) return false;
  locks.set(key, Date.now());
  return true;
}

// 제목 비교 열쇠 — 한글을 지우지 않게 유니코드로(\W 는 한글까지 지워 빈 값이 된다)
function tkey(x) { return String(x || '').normalize('NFC').toLowerCase().replace(/[\s\p{P}\p{S}_]+/gu, ''); }

function decode(buf) {
  let s = buf.toString('utf8');
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  return s;
}

function isChatFileCandidateType(file) {
  return !!file && EXT_OK.test(String(file.file_name || '')) && Number(file.file_size || 0) <= MAX_BYTES;
}

// 파일을 읽고 파싱만 — 화면이 기간·내 이름을 고르기 전에 부른다(LLM 없음)
async function previewChatFile(file) {
  if (!isChatFileCandidateType(file)) return { ok: false, reason: 'unsupported_file' };
  const buf = await require('./fileText').readFileBuffer(file);
  if (!buf) return { ok: false, reason: 'file_unreadable' };
  if (buf.length > MAX_BYTES) return { ok: false, reason: 'file_too_large' };
  const parsed = parseChatExport(decode(buf), { fileName: file.file_name });
  if (!parsed.ok) return parsed;
  const ats = parsed.messages.map((m) => m.at).filter(Boolean).sort((a, b) => a - b);
  return {
    ok: true, parsed,
    summary: {
      app: parsed.app, room: parsed.room, message_count: parsed.messages.length,
      participants: parsed.participants.slice(0, 50),
      first_at: ats[0] || null, last_at: ats[ats.length - 1] || null,
    },
  };
}

function fmtLine(n, m) {
  const d = m.at;
  const pad = (x) => String(x).padStart(2, '0');
  const ts = d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}` : '';
  return `[msg_id:${n} ${ts}] ${ex.safeLabel(m.sender, 60)}: ${ex.flatText(String(m.text).slice(0, MSG_MAX))}`;
}

/**
 * @param {object} p  file(File 행) · userId · businessId · meName(참여자 목록 중 하나, 없으면 null) · since/until(Date|null)
 * 돌려줌: { candidates, scanned, new_lines, skipped_seen, truncated, batches, reason? }
 */
async function extractChatFileCandidates({ file, userId, businessId, meName = null, since = null, until = null }) {
  const lockKey = `${userId}:${file.id}`;
  if (!takeLock(lockKey)) return { candidates: [], reason: 'in_progress' };
  try {
    const pv = await previewChatFile(file);
    if (!pv.ok) return { candidates: [], reason: pv.reason };
    const { parsed } = pv;
    const me = meName && parsed.participants.includes(meName) ? meName : null;   // 목록 밖 이름은 버린다(울타리 밖 지시 통로 차단)

    let msgs = parsed.messages.filter((m) => (!since || (m.at && m.at >= since)) && (!until || (m.at && m.at <= until)));
    const scanned = msgs.length;
    if (!scanned) return { candidates: [], scanned: 0, reason: 'no_lines_in_range' };

    // 본 줄 빼기
    const seen = new Set();
    const keys = [...new Set(msgs.map((m) => m.key))];
    for (let i = 0; i < keys.length; i += 1000) {
      const [rows] = await sequelize.query(
        'SELECT line_key FROM chat_export_seen_lines WHERE business_id = :b AND user_id = :u AND line_key IN (:k)',
        { replacements: { b: businessId, u: userId, k: keys.slice(i, i + 1000) } });
      for (const r of rows) seen.add(r.line_key);
    }
    const fresh = [];
    const dup = new Set();
    for (const m of msgs) { if (seen.has(m.key) || dup.has(m.key)) continue; dup.add(m.key); fresh.push(m); }
    const skippedSeen = scanned - fresh.length;
    if (!fresh.length) return { candidates: [], scanned, new_lines: 0, skipped_seen: skippedSeen, reason: 'no_new_lines' };

    const cap = BATCH * MAX_BATCHES;
    const work = fresh.length > cap ? fresh.slice(-cap) : fresh;   // 최근 것부터 — 남은 앞부분은 다시 누르면 이어서(본 줄 원장)
    const truncated = fresh.length - work.length;

    try { const usage = await checkUsageLimit(businessId); if (usage.over) return { candidates: [], reason: 'usage_limit_exceeded' }; } catch { /* best-effort */ }

    // 우리 팀(담당자 후보) — 대화 파일 참여자는 우리 팀이 아닐 수 있다
    const BusinessMember = require('../models/BusinessMember');
    const User = require('../models/User');
    const bms = await BusinessMember.findAll({ where: { business_id: businessId, removed_at: null, role: { [Op.in]: ['owner', 'admin', 'member'] } }, include: [{ model: User, as: 'user', attributes: ['id', 'name'] }] });
    const pool = new Map();
    const { getMemberNameMap } = require('./displayName');
    const nameMap = await getMemberNameMap(businessId, bms.map((m) => m.user_id).filter(Boolean));
    for (const m of bms) {
      if (!m.user_id) continue;
      const dn = nameMap.get(m.user_id);
      pool.set(m.user_id, { user_id: m.user_id, role: m.role, accountName: m.user?.name || null, displayName: dn?.name || m.user?.name || null, isExternal: false, isAi: false });
    }
    const memberNames = [...pool.values()].map((v) => `- ${ex.safeLabel(v.displayName || 'unknown', 60)} (role: ${v.role})`).join('\n');
    const appName = parsed.app === 'kakao' ? 'KakaoTalk' : 'WhatsApp';
    const participants = `Exported ${appName} chat file uploaded by a team member (room: ${ex.safeLabel(parsed.room || '-', 60)}). `
      + `Speakers in the file: ${parsed.participants.slice(0, 30).map((x) => ex.safeLabel(x, 40)).join(', ')}. `
      + (me ? `The uploader is the speaker named "${ex.safeLabel(me, 40)}" — requests made TO the uploader are tasks for our team; things the uploader asked others to do are not ours unless our team must deliver. `
        : 'The uploader did not say which speaker they are. ')
      + 'Speakers may not be our team members. Only extract work our team must deliver.';

    const extracted = [];
    const seenKeys = [];   // LLM 이 정상 응답한 묶음의 줄만 — 후보 저장이 끝난 뒤에 원장에 적는다
    let batches = 0; let fallback = false;
    for (let i = 0; i < work.length; i += BATCH) {
      const slice = work.slice(i, i + BATCH);
      const text = slice.map((m, j) => fmtLine(j + 1, m)).join('\n');
      const language = require('./emailBodyClean').detectLang(text, 'ko');
      let llm;
      try {
        llm = await ex.callLLMJson(
          ex.buildExtractionMessages({ messagesText: text, memberNames, language, participants, materialHead: `Chat file: ${ex.flatText(file.file_name || '')}` }),
          { temperature: 0.1, maxTokens: 1500, businessId },
        );
      } catch (e) {
        // 한 묶음이 실패하면 거기서 멈춘다 — 그 묶음과 뒤 묶음 줄은 «본 줄» 에 넣지 않아 다시 누르면 이어서 된다
        console.warn('[chatFileExtract] llm failed', e.message);
        break;
      }
      // ★ callLLM 은 실패(키 없음·지출 브레이크·재시도 소진)해도 throw 하지 않고 fallback:true 를 준다 (Fable 완료 검증 FAIL 실측).
      //   그 묶음부터 멈추고 원장에 적지 않는다 — 적으면 그 줄은 파일을 다시 올려도 영영 다시 못 본다.
      if (!llm || llm.fallback) { fallback = true; break; }
      batches++;
      await recordUsage(businessId, 'task_extraction', MODEL, llm.input_tokens, llm.output_tokens);
      let tasks = [];
      try { const p = JSON.parse(llm.content); tasks = Array.isArray(p.tasks) ? p.tasks : []; } catch { tasks = []; }
      for (const t of tasks) {
        if (!String(t.title || '').trim()) continue;
        const idx = (Array.isArray(t.source_message_ids) ? t.source_message_ids : []).map(Number).filter((n) => n >= 1 && n <= slice.length);
        extracted.push({ ...t, bundle_key: t.bundle_key && String(t.bundle_key).toLowerCase() !== 'null' ? `${batches}:${t.bundle_key}` : null, _keys: [...new Set(idx.map((n) => slice[n - 1].key))].slice(0, 20), _batch: batches });
      }
      for (const m of slice) seenKeys.push(m.key);
    }
    if (!batches) return { candidates: [], scanned, new_lines: work.length, skipped_seen: skippedSeen, reason: 'llm_failed' };
    const markSeen = async () => {
      for (let i = 0; i < seenKeys.length; i += 500) {
        const rows = seenKeys.slice(i, i + 500).map((k) => `(${Number(businessId)}, ${Number(userId)}, ${sequelize.escape(k)})`).join(',');
        await sequelize.query(`INSERT IGNORE INTO chat_export_seen_lines (business_id, user_id, line_key) VALUES ${rows}`);
      }
    };

    // 같은 사람의 대기 후보와 제목이 같으면 뺀다(다른 파일·다시 내보낸 파일)
    const pending = await TaskCandidate.findAll({ where: { business_id: businessId, extracted_by_user_id: userId, source_file_id: { [Op.ne]: null }, status: { [Op.in]: ['pending', 'registered', 'merged', 'rejected'] } }, attributes: ['title'], order: [['id', 'DESC']], limit: 300, raw: true });
    const blocked = new Set(pending.map((c) => tkey(c.title)));
    const list = [];
    for (const t of ex.resolveAssignees(extracted, pool)) {
      const k = tkey(t.title);
      if (!k || blocked.has(k)) continue;
      blocked.add(k);
      list.push(t);
    }
    if (!list.length) { await markSeen(); return { candidates: [], scanned, new_lines: seenKeys.length, unread: work.length - seenKeys.length, skipped_seen: skippedSeen, truncated, batches, reason: 'no_tasks_found', fallback }; }

    const created = [];
    const tx = await sequelize.transaction();
    try {
      for (const c of ex.finalizeBundles(list)) {
        const raw = typeof c.guessed_due_date === 'string' ? c.guessed_due_date.trim() : '';
        const due = /^\d{4}-\d{2}-\d{2}$/.test(raw) && !isNaN(new Date(raw + 'T00:00:00').getTime()) ? raw : null;
        created.push(await TaskCandidate.create({
          project_id: null, conversation_id: null, email_thread_id: null, qnote_session_id: null,
          source_file_id: file.id, business_id: businessId,
          extracted_at: new Date(), extracted_by_user_id: userId, owner_user_id: null,
          source_message_ids: null, source_email_message_ids: null, source_line_keys: c._keys || [],
          title: ex.sanitizeTitle(c.title),
          description: c.description ? String(c.description).slice(0, 2000) : null,
          guessed_role: c.guessed_role ? String(c.guessed_role).slice(0, 50) : null,
          guessed_assignee_user_id: c.guessed_assignee_user_id || null,
          guessed_due_date: due, similar_task_id: null,
          recurrence_hint: c.recurrence_hint || null,
          bundle_key: c._bundle_key || null, bundle_title: c._bundle_title || null,
          status: 'pending',
        }, { transaction: tx }));
      }
      await tx.commit();
    } catch (e) { await tx.rollback(); throw e; }
    await markSeen();   // 후보가 저장된 뒤에만 «봤다» — 저장이 실패하면 다시 누를 때 같은 줄을 다시 본다
    await require('./candidateSignal').emitCandidates(null, created.map((c) => c.toJSON()), 'candidate:new');
    return { candidates: created.map((c) => ({ id: c.id, title: c.title })), scanned, new_lines: seenKeys.length, unread: work.length - seenKeys.length, skipped_seen: skippedSeen, truncated, batches, fallback };
  } finally {
    locks.delete(lockKey);
  }
}

module.exports = { extractChatFileCandidates, previewChatFile, isChatFileCandidateType, MAX_BATCHES, BATCH };
