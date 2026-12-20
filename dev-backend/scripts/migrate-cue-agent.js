// Cue 에이전트 새 표 10개 — 추가 전용 · 멱등 (docs/cue-agent/CUE_AGENT_DESIGN.md §2-1·§2-5)
//
//   ★ 배포 슬롯에서 sync-database **앞**에 돈다 — sync 가 모델로 먼저 만들면 CHECK·FK 삭제 동작이 빠진다
//     (work_check·daily_brief 와 같은 이유). 표가 이미 있으면 빠진 UNIQUE·인덱스·CHECK·FK 를 채운다.
//   ★ 기존 표는 한 칸도 바꾸지 않는다. 기존 표가 새 표를 가리키는 FK 도 없다 → rollback-cue-agent.js 로 통째 DROP 가능.
//   ★ 판정은 information_schema 재조회로 한다(CREATE 가 돌았다는 것만 믿지 않는다).
//   ★ CHECK 는 MySQL 8.0.16 이상에서만 강제된다 — 낮으면 아무것도 하지 않고 실패(exit 1).
//
//   사용: node scripts/migrate-cue-agent.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');

const DRY = process.argv.includes('--dry');
const q = (sql, r) => sequelize.query(sql, { replacements: r });
async function one(sql, r) { const [rows] = await q(sql, r); return rows[0] || {}; }
const n = async (sql, r) => Number((await one(sql, r)).n);
const hasTable = (t) => n('SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?', [t]);
const hasIndex = (t, i) => n('SELECT COUNT(*) n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME=?', [t, i]);
const hasCheck = (c) => n('SELECT COUNT(*) n FROM information_schema.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND CONSTRAINT_NAME=?', [c]);
// FK 는 «그 칸이 그 표를 가리키고 삭제 동작이 맞는가» 로 본다(이름은 Sequelize 가 다르게 붙였을 수 있다)
const fkRule = async (t, col, ref) => (await one(
  `SELECT rc.DELETE_RULE r FROM information_schema.KEY_COLUMN_USAGE k
     JOIN information_schema.REFERENTIAL_CONSTRAINTS rc
       ON rc.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA AND rc.CONSTRAINT_NAME=k.CONSTRAINT_NAME AND rc.TABLE_NAME=k.TABLE_NAME
    WHERE k.TABLE_SCHEMA=DATABASE() AND k.TABLE_NAME=? AND k.COLUMN_NAME=? AND k.REFERENCED_TABLE_NAME=?`, [t, col, ref])).r || null;

const TAIL = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
const JOB_STATUS = "'queued','waiting_device','claimed','running','waiting_user','waiting_approval','review','done','declined','failed','stopped'";
const EV_KIND = "'instruction','progress','question','answer','approval_requested','approval_decided','declined','stopped','resumed','system'";
const AI_MODE = "'cloud','protected','local'";
const CONN = "'subscription','api_key','local_model'";

// 순서 = FK 가 가리키는 표가 먼저
const TABLES = [
  {
    name: 'cue_agent_devices',
    ddl: `id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      business_id INT NOT NULL, user_id INT NOT NULL, grant_id INT NOT NULL,
      label VARCHAR(80) NULL,
      platform ENUM('mac','windows','linux','other') NOT NULL DEFAULT 'other',
      trigger_kind ENUM('chat','launcher') NOT NULL DEFAULT 'chat',
      ai_mode ENUM(${AI_MODE}) NOT NULL DEFAULT 'cloud',
      connection_type ENUM(${CONN}) NULL,
      app_version VARCHAR(40) NULL, last_seen_at DATETIME NULL, revoked_at DATETIME NULL,
      created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL`,
    indexes: [['uq_cue_device_grant', 'UNIQUE', '(grant_id)'], ['ix_cue_device_user', '', '(business_id, user_id)']],
    fks: [['business_id', 'businesses', 'CASCADE'], ['user_id', 'users', 'CASCADE'], ['grant_id', 'agent_grants', 'CASCADE']],
  },
  {
    name: 'cue_agent_jobs',
    ddl: `id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      business_id INT NOT NULL, task_id INT NULL, candidate_id BIGINT NULL,
      requested_by_user_id INT NOT NULL, run_as_user_id INT NOT NULL,
      status ENUM(${JOB_STATUS}) NOT NULL DEFAULT 'queued',
      active_task_id INT NULL, active_device_id BIGINT NULL, device_id BIGINT NULL,
      claim_token_hash CHAR(64) NULL,
      claimed_at DATETIME NULL, heartbeat_at DATETIME NULL, started_at DATETIME NULL, finished_at DATETIME NULL,
      attempt INT NOT NULL DEFAULT 0,
      trigger_type ENUM('chat','launcher','routine') NOT NULL,
      ai_mode ENUM(${AI_MODE}) NOT NULL DEFAULT 'cloud',
      connection_type ENUM(${CONN}) NULL,
      instruction TEXT NULL, instruction_template VARCHAR(40) NULL,
      reference_refs JSON NULL, result_summary TEXT NULL, result_refs JSON NULL,
      decline_reason VARCHAR(500) NULL, decline_alternatives JSON NULL,
      estimated_hours_saved DECIMAL(5,2) NULL,
      stop_requested_at DATETIME NULL, stop_requested_by_user_id INT NULL, stop_reason VARCHAR(40) NULL,
      created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL`,
    indexes: [
      ['uq_cue_job_active_task', 'UNIQUE', '(active_task_id)'],
      ['uq_cue_job_active_device', 'UNIQUE', '(active_device_id)'],
      ['ix_cue_job_runas', '', '(business_id, run_as_user_id, status)'],
      ['ix_cue_job_task', '', '(task_id)'],
    ],
    fks: [
      ['business_id', 'businesses', 'CASCADE'], ['task_id', 'tasks', 'SET NULL'], ['candidate_id', 'task_candidates', 'SET NULL'],
      ['requested_by_user_id', 'users', 'CASCADE'], ['run_as_user_id', 'users', 'CASCADE'],
      ['device_id', 'cue_agent_devices', 'SET NULL'], ['stop_requested_by_user_id', 'users', 'SET NULL'],
    ],
    checks: [
      ['ck_cue_job_decline', `status <> 'declined' OR (decline_alternatives IS NOT NULL AND JSON_TYPE(decline_alternatives) = 'ARRAY' AND JSON_LENGTH(decline_alternatives) >= 1)`],
      ['ck_cue_job_instr', 'instruction IS NOT NULL OR instruction_template IS NOT NULL'],
    ],
  },
  {
    name: 'cue_agent_job_events',
    ddl: `id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      business_id INT NOT NULL, user_id INT NOT NULL, job_id BIGINT NULL, seq BIGINT NOT NULL,
      kind ENUM(${EV_KIND}) NOT NULL, actor ENUM('user','cue','system') NOT NULL,
      text VARCHAR(2000) NULL, meta JSON NULL, created_at DATETIME NOT NULL`,
    indexes: [['uq_cue_event_room_seq', 'UNIQUE', '(business_id, user_id, seq)'], ['ix_cue_event_job', '', '(job_id, id)']],
    fks: [['business_id', 'businesses', 'CASCADE'], ['user_id', 'users', 'CASCADE'], ['job_id', 'cue_agent_jobs', 'CASCADE']],
  },
  {
    name: 'cue_agent_room_reads',
    ddl: `id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      business_id INT NOT NULL, user_id INT NOT NULL, last_seq BIGINT NOT NULL DEFAULT 0, updated_at DATETIME NOT NULL`,
    indexes: [['uq_cue_room_read', 'UNIQUE', '(business_id, user_id)']],
    fks: [['business_id', 'businesses', 'CASCADE'], ['user_id', 'users', 'CASCADE']],
  },
  {
    name: 'cue_agent_approvals',
    ddl: `id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      job_id BIGINT NOT NULL, business_id INT NOT NULL, tool VARCHAR(60) NOT NULL, target_ref JSON NULL,
      fingerprint CHAR(64) NOT NULL, requested_at DATETIME NOT NULL,
      decided_by_user_id INT NULL, decision ENUM('approved','revise','rejected') NULL,
      decision_note VARCHAR(1000) NULL, decided_at DATETIME NULL, consumed_at DATETIME NULL,
      created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL`,
    indexes: [['ix_cue_approval_job', '', '(job_id)']],
    fks: [['job_id', 'cue_agent_jobs', 'CASCADE'], ['business_id', 'businesses', 'CASCADE'], ['decided_by_user_id', 'users', 'SET NULL']],
  },
  {
    name: 'cue_agent_consents',
    ddl: `id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      business_id INT NOT NULL, user_id INT NOT NULL, consent_kind VARCHAR(40) NOT NULL, text_version VARCHAR(20) NOT NULL,
      accepted_at DATETIME NOT NULL, revoked_at DATETIME NULL, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL`,
    indexes: [['uq_cue_consent', 'UNIQUE', '(business_id, user_id, consent_kind, text_version)']],
    fks: [['business_id', 'businesses', 'CASCADE'], ['user_id', 'users', 'CASCADE']],
  },
  {
    name: 'cue_agent_routines',
    ddl: `id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      business_id INT NOT NULL, user_id INT NOT NULL, kind VARCHAR(40) NOT NULL,
      times_per_day TINYINT NOT NULL DEFAULT 2, enabled TINYINT(1) NOT NULL DEFAULT 1,
      last_run_at DATETIME NULL, next_run_at DATETIME NULL, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL`,
    indexes: [['ix_cue_routine_user', '', '(business_id, user_id)']],
    fks: [['business_id', 'businesses', 'CASCADE'], ['user_id', 'users', 'CASCADE']],
  },
  {
    // 3단계(docs/cue-agent/STAGE3_DESIGN.md §1) — «Cue 가 찾은 후보» 표시·의견 한 줄·상한 셈. task_candidates 에 칸을 더하지 않는다.
    name: 'cue_agent_candidate_marks',
    ddl: `id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      business_id INT NOT NULL, candidate_id BIGINT NOT NULL, user_id INT NOT NULL,
      opinion VARCHAR(300) NULL, submitted_at DATETIME NOT NULL`,
    indexes: [['uq_cue_mark_candidate', 'UNIQUE', '(candidate_id)'], ['ix_cue_mark_user_day', '', '(business_id, user_id, submitted_at)']],
    fks: [['business_id', 'businesses', 'CASCADE'], ['candidate_id', 'task_candidates', 'CASCADE'], ['user_id', 'users', 'CASCADE']],
  },
  {
    // 5단계(docs/cue-agent/STAGE5_DESIGN.md §2-1) — 연결 프로그램(PC 의 신호 받는 쪽). 열쇠는 해시만 · 깨우기/중지는 순번(DB 정본).
    name: 'cue_agent_launchers',
    ddl: `id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      business_id INT NOT NULL, user_id INT NOT NULL, public_id VARCHAR(40) NOT NULL,
      token_hash CHAR(64) NULL, state ENUM('pending','confirmed','revoked') NOT NULL DEFAULT 'pending',
      pair_code_hash CHAR(64) NULL, pair_expires_at DATETIME NULL, device_id BIGINT NULL,
      platform ENUM('mac','windows','linux','other') NOT NULL DEFAULT 'other', app_version VARCHAR(40) NULL, label VARCHAR(80) NULL,
      wake_seq INT NOT NULL DEFAULT 0, acked_seq INT NOT NULL DEFAULT 0, wake_reason VARCHAR(20) NULL,
      stop_seq INT NOT NULL DEFAULT 0, stop_acked_seq INT NOT NULL DEFAULT 0,
      run_state ENUM('idle','running') NOT NULL DEFAULT 'idle', last_wait_at DATETIME NULL,
      last_result VARCHAR(30) NULL, last_result_at DATETIME NULL, fail_streak TINYINT NOT NULL DEFAULT 0,
      confirmed_at DATETIME NULL, revoked_at DATETIME NULL, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL`,
    indexes: [['uq_cue_launcher_public', 'UNIQUE', '(public_id)'], ['uq_cue_launcher_token', 'UNIQUE', '(token_hash)'],
      ['uq_cue_launcher_code', 'UNIQUE', '(pair_code_hash)'], ['ix_cue_launcher_user', '', '(business_id, user_id)']],
    fks: [['business_id', 'businesses', 'CASCADE'], ['user_id', 'users', 'CASCADE'], ['device_id', 'cue_agent_devices', 'SET NULL']],
  },
  {
    name: 'cue_agent_rules',
    ddl: `id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      business_id INT NOT NULL, user_id INT NOT NULL, rule_text VARCHAR(500) NOT NULL,
      source ENUM('user','learned') NOT NULL DEFAULT 'user', enabled TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL`,
    indexes: [['ix_cue_rule_user', '', '(business_id, user_id)']],
    fks: [['business_id', 'businesses', 'CASCADE'], ['user_id', 'users', 'CASCADE']],
  },
];

function versionOk(v) {
  const m = String(v).match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return false;
  const [a, b, c] = m.slice(1).map(Number);
  return a > 8 || (a === 8 && (b > 0 || c >= 16));
}

const fkName = (t, col) => `fk_${t.replace('cue_agent_', 'cue_')}_${col}`.slice(0, 64);

async function run() {
  const ver = (await one('SELECT VERSION() v')).v;
  if (!versionOk(ver)) throw new Error(`MySQL ${ver} — CHECK 강제는 8.0.16 이상. 아무것도 바꾸지 않음`);
  const act = async (label, sql) => { console.log(`${DRY ? '[dry] ' : ''}+ ${label}`); if (!DRY) await q(sql); };

  for (const T of TABLES) {
    if (!(await hasTable(T.name))) {
      const parts = [T.ddl,
        ...T.indexes.map(([i, u, cols]) => `${u ? 'UNIQUE ' : ''}KEY ${i} ${cols}`),
        ...T.fks.map(([col, ref, rule]) => `CONSTRAINT ${fkName(T.name, col)} FOREIGN KEY (${col}) REFERENCES ${ref}(id) ON DELETE ${rule}`),
        ...(T.checks || []).map(([c, expr]) => `CONSTRAINT ${c} CHECK (${expr})`)];
      await act(T.name, `CREATE TABLE IF NOT EXISTS ${T.name} (\n${parts.join(',\n')}\n) ${TAIL}`);
      continue;
    }
    // 이미 있음 — 빠진 것만 채운다
    for (const [i, u, cols] of T.indexes) {
      if (!(await hasIndex(T.name, i))) await act(`${T.name}.${i}`, `ALTER TABLE ${T.name} ADD ${u ? 'UNIQUE ' : ''}KEY ${i} ${cols}`);
    }
    for (const [col, ref, rule] of T.fks) {
      const r = await fkRule(T.name, col, ref);
      if (r === rule) continue;
      if (r) {
        // 삭제 동작이 다른 FK(sync 가 먼저 만든 것) — 그 FK 를 지우고 맞는 것으로
        const nm = (await one(`SELECT CONSTRAINT_NAME c FROM information_schema.KEY_COLUMN_USAGE
          WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=? AND REFERENCED_TABLE_NAME=?`, [T.name, col, ref])).c;
        await act(`${T.name} FK ${nm} 삭제(${r}→${rule})`, `ALTER TABLE ${T.name} DROP FOREIGN KEY ${nm}`);
      }
      await act(`${T.name} FK ${col}→${ref} ${rule}`,
        `ALTER TABLE ${T.name} ADD CONSTRAINT ${fkName(T.name, col)} FOREIGN KEY (${col}) REFERENCES ${ref}(id) ON DELETE ${rule}`);
    }
    for (const [c, expr] of (T.checks || [])) {
      if (!(await hasCheck(c))) await act(`${T.name}.${c}`, `ALTER TABLE ${T.name} ADD CONSTRAINT ${c} CHECK (${expr})`);
    }
  }

  if (DRY) { console.log('[dry] 끝 — 바꾼 것 없음'); return; }
  // 재조회 판정
  const missing = [];
  for (const T of TABLES) {
    if (!(await hasTable(T.name))) { missing.push(T.name); continue; }
    for (const [i] of T.indexes) if (!(await hasIndex(T.name, i))) missing.push(`${T.name}.${i}`);
    for (const [col, ref, rule] of T.fks) if ((await fkRule(T.name, col, ref)) !== rule) missing.push(`${T.name}.${col} FK`);
    for (const [c] of (T.checks || [])) if (!(await hasCheck(c))) missing.push(c);
  }
  if (missing.length) throw new Error(`재조회 판정 실패 — 빠짐: ${missing.join(', ')}`);
  console.log(`[migrate-cue-agent] 표 ${TABLES.length}개 확인 (MySQL ${ver})`);
}

run()
  .then(() => sequelize.close())
  .catch(async (e) => { console.error('[migrate-cue-agent] 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });

