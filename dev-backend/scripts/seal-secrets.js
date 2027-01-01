// scripts/seal-secrets.js — 보안 기준표(config/dataClassification.js)의 암호화 칸을 점검·잠그기·회전·되돌리기 (2026-12-14)
//   docs/PLATFORM_SECURITY_DESIGN.md 1단계 · 3-2(4) 회전.
//
//   node scripts/seal-secrets.js                # 점검(읽기만) — 칸마다 pq1(현재 열쇠)·pq1(옛 열쇠)·옛 형식/평문·못 푼 것 수. 평문·실패가 있으면 exit 1
//   node scripts/seal-secrets.js --apply        # 옛 형식·평문 → pq1(현재 열쇠)   (미리보기: --apply 없이 --plan)
//   node scripts/seal-secrets.js --rotate       # 옛 열쇠 번호의 pq1 → 현재 열쇠로 다시 잠금(열쇠 파일에 옛 열쇠가 있어야 한다)
//   node scripts/seal-secrets.js --revert       # 되돌리기(코드 롤백 전에) — credField·비밀 칸은 평문으로, encryption 칸은 옛 형식으로
//   --table <이름> · --group <묶음>               # 한 표만 · 예민 칸 한 묶음만(config/sealStage)
//   --apply --index-only                         # 예민 칸의 찾기용 지문만 채운다(값은 그대로 — read 단계 배포)
//
// ★ 운영: 점검은 언제든. --apply·--rotate·--revert 는 쓰기다 — 먼저 백업, 배포 슬롯/Irene 지시로만.
// ★ 열쇠 바꾸기 순서(열쇠 묶음은 프로세스마다 기억된다 — 순서를 어기면 도는 서버가 새 번호를 못 푼다):
//     1) 열쇠 파일에 새 번호 추가 + current 올림  2) planq-backend·mcp 등 **모든 PlanQ 프로세스 재시작**
//     3) --rotate  4) 점검 «옛 열쇠 pq1 0»  5) 그 뒤에만 옛 번호를 파일에서 빼고 다시 재시작
// ★ 코드 롤백(이 변경 이전 코드로 tar 복원) 전에는 반드시 --revert 를 먼저 — 옛 코드는 pq1 을 못 읽는다(메일 비밀번호·토큰이 끊긴다).
'use strict';

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const crypto = require('crypto');
const { sequelize } = require('../config/database');
const keyring = require('../services/keyring');
const secretCells = require('../services/secretCells');
const { decrypt: legacyDecryptOrPq1 } = require('../services/encryption');
const { COLUMNS } = require('../config/dataClassification');

const argv = process.argv.slice(2);
const MODE = argv.includes('--apply') ? 'apply' : argv.includes('--rotate') ? 'rotate' : argv.includes('--revert') ? 'revert'
  : argv.includes('--plan') ? 'plan' : 'check';
const ONLY = (() => { const i = argv.indexOf('--table'); return i >= 0 ? argv[i + 1] : null; })();
const GROUP = (() => { const i = argv.indexOf('--group'); return i >= 0 ? argv[i + 1] : null; })();
const INDEX_ONLY = argv.includes('--index-only');
const WRITE = MODE === 'apply' || MODE === 'rotate' || MODE === 'revert';

function legacyKey() {
  const hex = process.env.EMAIL_ENCRYPTION_KEY;
  if (hex && hex.length >= 64) return Buffer.from(hex.slice(0, 64), 'hex');
  return crypto.createHash('sha256').update(process.env.JWT_SECRET || 'planq-dev-fallback').digest();
}
function legacyEncrypt(plain) {   // 되돌리기 전용 — services/encryption.js 옛 형식과 같다
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', legacyKey(), iv);
  const body = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return Buffer.concat([iv, body, c.getAuthTag()]).toString('base64');
}

function aadFor(table, col, e) { return e.how === 'credField' ? `${table}.${col}` : ''; }

/** 한 값의 상태와(필요하면) 새 값. */
function judgeScalar(v, table, col, e) {
  if (v == null || v === '') return { state: 'empty' };
  const aad = aadFor(table, col, e);
  if (keyring.isSealed(v)) {
    let plain;
    try { plain = keyring.open(v, 'cred', aad); } catch (err) { return { state: 'fail', why: err.message }; }
    const kid = keyring.keyIdOf(v);
    const state = kid === keyring.currentKeyId() ? 'sealed' : 'sealedOld';
    if (MODE === 'rotate' && state === 'sealedOld') return { state, next: keyring.seal(plain, 'cred', aad) };
    if (MODE === 'revert') return { state, next: e.how === 'credField' ? plain : legacyEncrypt(plain) };
    return { state };
  }
  // 머리말 없음 — 옛 형식 암호문 또는 옛 평문
  if (e.how === 'encryption') {
    const plain = legacyDecryptOrPq1(v);
    if (plain != null) return { state: 'legacy', next: MODE === 'apply' ? keyring.seal(plain, 'cred', '') : undefined };
    const looksPlain = e.legacyPlain instanceof RegExp ? e.legacyPlain.test(String(v)) : !!e.legacyPlain;
    if (looksPlain) return { state: 'plain', next: MODE === 'apply' ? keyring.seal(String(v), 'cred', '') : undefined };
    return { state: 'fail', why: '옛 열쇠로 안 풀림' };
  }
  return { state: 'plain', next: MODE === 'apply' ? keyring.seal(String(v), 'cred', aad) : undefined };
}

function asObj(v) { if (!v) return null; if (typeof v === 'string') { try { return JSON.parse(v); } catch { return null; } } return v; }

function affected(meta) {
  if (meta == null) return 0;
  if (typeof meta === 'number') return meta;
  return Number(meta.affectedRows != null ? meta.affectedRows : meta.changedRows) || 0;
}

/** JSON 칸(비밀 칸) 한 행. aad = 이 행 자리(Q info 문서 · 표)에 묶인 값 — services/secretCells.aadKb/aadRecord. */
function judgeCells(values, columns, kind, aad) {   // 자리에 안 묶인 옛 값은 되읽지 않는다 — 옮기기가 복호화 창구가 된다(Fable 12-14)
  const vals = asObj(values);
  const cols = asObj(columns) || [];
  const counts = { sealed: 0, sealedOld: 0, plain: 0, fail: 0 };
  if (!vals || typeof vals !== 'object' || Array.isArray(vals)) return { counts };
  const secret = secretCells.secretIdSet(cols, vals);   // 지운 비밀 칸(__removed_cols)도 포함
  let next = null;
  for (const [k, v] of Object.entries(vals)) {
    if (k === secretCells.META_KEY || v == null || v === '') continue;
    if (!secret.has(k)) continue;   // 비밀 칸이 아닌 자리의 값은 글자다('pq1:…' 모양이어도) — 세지도 풀지도 않는다
    if (keyring.isSealed(v)) {
      let plain;
      try { plain = keyring.open(v, 'vault', aad); } catch { counts.fail += 1; continue; }
      const old = keyring.keyIdOf(v) !== keyring.currentKeyId();
      counts[old ? 'sealedOld' : 'sealed'] += 1;
      if ((MODE === 'rotate' || MODE === 'apply') && old) { next = next || { ...vals }; next[k] = keyring.seal(plain, 'vault', aad); }
      if (MODE === 'revert') { next = next || { ...vals }; next[k] = plain; }
    } else {
      counts.plain += 1;
      if (MODE === 'apply') { next = next || { ...vals }; next[k] = keyring.seal(typeof v === 'string' ? v : JSON.stringify(v), 'vault', aad); }
    }
  }
  return { counts, next };
}

(async () => {
  const [colRows] = await sequelize.query('SELECT TABLE_NAME t, COLUMN_NAME c, COLUMN_KEY k FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()');
  const have = new Set(colRows.map((r) => `${r.t}.${r.c}`));
  console.log(`[seal-secrets] 모드 ${MODE} · 현재 열쇠 번호 ${keyring.currentKeyId()}${ONLY ? ` · 표 ${ONLY}` : ''}`);
  // 행을 가리키는 칸 — 대부분 id, 없는 표(cue_agent_settings = business_id)는 기본키(2027-01-01: 여기서 죽어 뒤 칸을 안 재던 것)
  const pkOf = (t) => (have.has(`${t}.id`) ? 'id' : colRows.find((r) => r.t === t && r.k === 'PRI').c);
  const total = { sealed: 0, sealedOld: 0, legacy: 0, plain: 0, fail: 0, written: 0 };
  const fails = [];

  for (const [key, e] of Object.entries(COLUMNS)) {
    if (e.store !== 'enc') continue;
    const [table, col] = key.split('.');
    if (ONLY && table !== ONLY) continue;
    if ((GROUP && e.group !== GROUP) || (INDEX_ONLY && !e.index)) continue;
    if (!have.has(key)) { console.log(`- ${key}: DB 에 칸 없음(건너뜀)`); continue; }
    const c = { sealed: 0, sealedOld: 0, legacy: 0, plain: 0, fail: 0, written: 0 };

    if (e.how === 'attr') {
      // 예민 칸(services/sealedAttrs) — 읽기 단계(read)의 평문은 정상이라 따로 센다. 지문이 있어야 할 칸은 지문도 잰다.
      const A = require('../services/sealedAttrs');
      const ent = { ...e, key };
      const early = require('../config/sealStage').stageOf(e.group) === 'read';
      if (MODE === 'apply' && early && !INDEX_ONLY) { console.log(`- ${key}: 아직 read 단계라 잠그지 않음(지문은 --index-only)`); continue; }
      const json = e.kind === 'json';
      let lastId = 0; let noIndex = 0;
      for (;;) {   // 서명 이미지는 한 줄이 수백 KB — 나눠 읽는다
        const [rows] = await sequelize.query(`SELECT id, \`${col}\` v${e.index ? `, \`${e.index}\` ix` : ''} FROM \`${table}\` WHERE id > :lastId AND \`${col}\` IS NOT NULL${json ? '' : ` AND \`${col}\` <> ''`} ORDER BY id LIMIT 200`, { replacements: { lastId } });
        if (!rows.length) break;
        lastId = rows[rows.length - 1].id;
        for (const row of rows) {
          const sealedNow = keyring.isSealed(row.v);
          let plain;
          try { plain = sealedNow ? A.openValue(row.v, ent) : row.v; } catch (err) { c.fail += 1; fails.push(`${key}#${row.id}(${err.message})`); continue; }
          const old = sealedNow && keyring.keyIdOf(row.v) !== keyring.currentKeyId();
          if (sealedNow) c[old ? 'sealedOld' : 'sealed'] += 1; else if (early) c.waiting = (c.waiting || 0) + 1; else c.plain += 1;
          const ix = e.index ? A.indexValue(plain, ent) : null;
          const ixBad = e.index && (row.ix || null) !== ix;
          if (ixBad) noIndex += 1;
          let next;
          if (MODE === 'apply' && !INDEX_ONLY && !sealedNow) next = A.sealValue(plain, ent, true);
          if (MODE === 'rotate' && old) next = A.sealValue(plain, ent, true);
          if (MODE === 'revert' && sealedNow) next = plain;
          const fixIx = ixBad && (MODE === 'apply' || MODE === 'rotate');
          if (next === undefined && !fixIx) continue;
          const set = []; const rep = { id: row.id, old: json ? JSON.stringify(row.v) : row.v };
          if (next !== undefined) { set.push(`\`${col}\` = ${json ? 'CAST(:v AS JSON)' : ':v'}`); rep.v = json ? JSON.stringify(next) : next; }
          if (fixIx) { set.push(`\`${e.index}\` = :ix`); rep.ix = ix; }
          const [, meta] = await sequelize.query(`UPDATE \`${table}\` SET ${set.join(', ')} WHERE id = :id AND \`${col}\` = ${json ? 'CAST(:old AS JSON)' : ':old'}`, { replacements: rep });
          if (affected(meta)) { c.written += 1; if (fixIx) noIndex -= 1; } else c.skipped = (c.skipped || 0) + 1;
        }
      }
      total.noIndex = (total.noIndex || 0) + noIndex; total.waiting = (total.waiting || 0) + (c.waiting || 0);
      if (c.waiting || noIndex) console.log(`- ${key}: 아직 평문(read 단계) ${c.waiting || 0} · 지문 빠짐 ${noIndex}`);
    } else if (e.how === 'msgSecret') {
      // 채팅 비밀값(services/chatSecret) — 처음부터 pq1(vault). 평문 행은 있을 수 없다 → 세기만, 회전·되돌리기만 쓴다.
      const chatSecret = require('../services/chatSecret');
      const [rows] = await sequelize.query(`SELECT id, business_id biz, conversation_id conv, message_id msg, \`${col}\` v FROM \`${table}\` WHERE \`${col}\` IS NOT NULL`);
      for (const row of rows) {
        const a = chatSecret.aad(row.biz, row.conv, row.msg);
        if (!keyring.isSealed(row.v)) { c.fail += 1; fails.push(`${key}#${row.id}(not pq1)`); continue; }
        let plain; try { plain = keyring.open(row.v, 'vault', a); } catch (err) { c.fail += 1; fails.push(`${key}#${row.id}(${err.message})`); continue; }
        const old = keyring.keyIdOf(row.v) !== keyring.currentKeyId();
        c[old ? 'sealedOld' : 'sealed'] += 1;
        if ((MODE === 'rotate' || MODE === 'apply') && old) {
          const [, meta] = await sequelize.query(`UPDATE \`${table}\` SET \`${col}\` = :v WHERE id = :id AND \`${col}\` = :old`,
            { replacements: { v: keyring.seal(plain, 'vault', a), id: row.id, old: row.v } });
          if (affected(meta)) c.written += 1; else c.skipped = (c.skipped || 0) + 1;
        }
      }
    } else if (e.how === 'mindWeather') {
      // 마음 날씨(services/mindWeather/seal) — 본인만 보는 기록. 처음부터 pq1(mind)이라 평문 행은 있을 수 없다. 추가 인증 값은 줄마다(사람·날짜).
      const { aadOfRow } = require('../services/mindWeather/seal');
      const pk = pkOf(table);
      const [rows] = await sequelize.query(`SELECT \`${pk}\` pk, user_id${table === 'mind_weather_entries' ? ", DATE_FORMAT(entry_date, '%Y-%m-%d') entry_date" : ''}, \`${col}\` v FROM \`${table}\` WHERE \`${col}\` IS NOT NULL`);
      for (const row of rows) {
        const a = aadOfRow(table, row);
        let plain; try { plain = keyring.open(row.v, 'mind', a); } catch (err) { c.fail += 1; fails.push(`${key}#${row.pk}(${err.message})`); continue; }
        const old = keyring.keyIdOf(row.v) !== keyring.currentKeyId();
        c[old ? 'sealedOld' : 'sealed'] += 1;
        if ((MODE === 'rotate' || MODE === 'apply') && old) {
          const [, meta] = await sequelize.query(`UPDATE \`${table}\` SET \`${col}\` = :v WHERE \`${pk}\` = :id AND \`${col}\` = :old`,
            { replacements: { v: keyring.seal(plain, 'mind', a), id: row.pk, old: row.v } });
          if (affected(meta)) c.written += 1; else c.skipped = (c.skipped || 0) + 1;
        }
      }
    } else if (e.how === 'cells') {
      const sql = e.cells === 'kb'
        ? `SELECT id, \`${col}\` v, custom_columns cols, business_id biz FROM \`${table}\` WHERE \`${col}\` IS NOT NULL`
        : `SELECT r.id, r.\`${col}\` v, q.columns cols, q.business_id biz, q.id qid FROM q_record_rows r JOIN q_records q ON q.id = r.q_record_id`;
      const [rows] = await sequelize.query(sql);
      for (const row of rows) {
        const aad = e.cells === 'kb' ? secretCells.aadKb(row.biz, row.id) : secretCells.aadRecord(row.biz, row.qid);
        const j = judgeCells(row.v, row.cols, e.cells, aad);
        for (const k of Object.keys(j.counts)) c[k] += j.counts[k];
        if (j.counts.fail) fails.push(`${key}#${row.id}`);
        if (WRITE && j.next) {
          // 읽은 뒤 사람이 고쳤으면 덮지 않는다(그 행은 다음 실행에서 다시) — Fable 12-14 지적
          const [, meta] = await sequelize.query(`UPDATE \`${table}\` SET \`${col}\` = :v WHERE id = :id AND \`${col}\` = CAST(:old AS JSON)`,
            { replacements: { v: JSON.stringify(j.next), id: row.id, old: typeof row.v === 'string' ? row.v : JSON.stringify(row.v) } });
          if (affected(meta)) c.written += 1; else c.skipped = (c.skipped || 0) + 1;
        }
      }
    } else {
      const [rows] = await sequelize.query(`SELECT \`${pkOf(table)}\` id, \`${col}\` v FROM \`${table}\` WHERE \`${col}\` IS NOT NULL AND \`${col}\` <> ''`);
      for (const row of rows) {
        const j = judgeScalar(row.v, table, col, e);
        if (j.state === 'empty') continue;
        c[j.state] += 1;
        if (j.state === 'fail') fails.push(`${key}#${row.id}(${j.why})`);
        if (WRITE && j.next !== undefined && j.next !== row.v) {
          const [, meta] = await sequelize.query(`UPDATE \`${table}\` SET \`${col}\` = :v WHERE \`${pkOf(table)}\` = :id AND \`${col}\` = :old`,
            { replacements: { v: j.next, id: row.id, old: row.v } });
          if (affected(meta)) c.written += 1; else c.skipped = (c.skipped || 0) + 1;
        }
      }
    }
    for (const k of Object.keys(c)) if (k in total && k !== 'waiting') total[k] += c[k];
    const n = c.sealed + c.sealedOld + c.legacy + c.plain + c.fail;
    if (n || c.written) console.log(`- ${key}: pq1 ${c.sealed} · 옛 열쇠 pq1 ${c.sealedOld} · 옛 형식 ${c.legacy} · 평문 ${c.plain} · 못 풂 ${c.fail}${WRITE ? ` · 고침 ${c.written}` : ''}${c.skipped ? ` · 그사이 바뀌어 건너뜀 ${c.skipped}(다시 돌릴 것)` : ''}`);
  }

  console.log(`\n합계 pq1 ${total.sealed} · 옛 열쇠 pq1 ${total.sealedOld} · 옛 형식 ${total.legacy} · 평문 ${total.plain} · 못 풂 ${total.fail}${WRITE ? ` · 고침 ${total.written}` : ''}`);
  if (fails.length) console.log('⛔ 못 푼 값:', fails.slice(0, 30).join(', '));
  const bad = MODE === 'check' ? (total.plain + total.legacy + total.fail + (total.noIndex || 0)) : total.fail;
  if (MODE === 'check') console.log(bad ? '⛔ 암호화되지 않은 값이 있음 (--apply 로 옮긴다)' : total.waiting ? `✅ 이상 없음 — 아직 잠그기 전(read 단계) 평문 ${total.waiting}` : '✅ 기준표의 암호화 칸이 모두 pq1');
  await sequelize.close();
  process.exit(bad ? 1 : 0);
})().catch(async (e) => { console.error(e); try { await sequelize.close(); } catch { /* */ } process.exit(2); });
