// cronalive-exempt: 플랫폼의 AI 제공사 장애 — 워크스페이스 단위로 고르는 일이 아니다
// AI 가 «우리 쪽 문제» 로 멈췄을 때(선불 잔액 소진·키 오류) 플랫폼 관리자에게 긴급으로 알린다 — **한 곳**.
//
// Irene 2026-12-23: «api 토큰 다써서 안되는게 우리 문제면 관리자에게 빨리 알려야지. 긴급으로»
//   그날 운영은 41분 동안 모든 OpenAI 호출이 잔액 0 으로 거절됐는데 알림 0건이었다. 옛 경보(providerCredit)는 하루 1회 **추정** 이라
//   같은 키를 쓰는 다른 몫을 모른다. 여기는 추정이 아니라 **실제 거절** 을 본다.
// 설계: Fable (docs/AI_STOP_NOTICE_DESIGN.md §3)
//
//  - 사건 = ai_outage_incidents 한 줄. 열린 동안 open_key 가 UNIQUE 라 동시 감지·재시작에도 알림은 한 벌.
//  - 성공 신호는 **같은 키 지문(key_fp)** 의 사건만 닫는다 — 키가 다르면 백엔드 성공이 Q note 사건을 닫고 다시 여는 진동이 메일 폭주가 된다.
//  - 풀린 뒤 10분 안에 또 나면 새 사건이 아니라 그 사건을 다시 연다(긴급 메일을 새로 보내지 않는다).
//  - 알림: 즉시 → +30분 → +2시간 → 24시간마다 3번 = 최대 6번. 개발서버는 첫 1번만.
//  - 여기서 나는 오류는 AI 호출을 깨지 않는다(전부 삼키고 경고만).
const crypto = require('crypto');
const { sequelize } = require('../config/database');

const IS_PROD = () => process.env.NODE_ENV === 'production';
const REOPEN_MIN = 10;
const TOUCH_MS = 60_000;               // 이미 열린 사건의 실패 횟수 갱신 간격
const REMIND_GAPS_MIN = [30, 120, 1440, 1440, 1440];
// Q note 의 같은 목록: q-note/services/ai_outage.py CREDIT_CODES — 고치면 둘 다.
const CREDIT_CODES = new Set(['insufficient_quota', 'credit_balance_exhausted', 'billing_hard_limit_reached', 'billing_not_active']);

const fingerprint = (key) => (key ? crypto.createHash('sha256').update(String(key)).digest('hex').slice(0, 8) : 'nokey');
const OPENAI_FP = fingerprint(process.env.OPENAI_API_KEY);
const LEDGER_FP = 'ledger';            // estimate_block — 키가 아니라 우리 장부의 추정 잔액

/** 실패 응답 → 'credit' | 'auth' | null(일시 장애·우리 요청 잘못). 일시 429(rate_limit_exceeded)는 사건이 아니다. */
function classify(provider, status, code, type) {
  if (provider === 'deepgram') return status === 402 ? 'credit' : status === 401 ? 'auth' : null;
  if (CREDIT_CODES.has(String(code || '')) || CREDIT_CODES.has(String(type || ''))) return 'credit';
  return status === 401 ? 'auth' : null;
}

const open = new Map();                // open_key → { id, provider, kind, key_fp }
const lastTouch = new Map();           // open_key → { at, pending }
const authStreak = new Map();          // provider:key_fp → 성공 없이 이어진 401 수
const keyOf = (provider, kind, fp) => `${provider}:${kind}:${fp}`;
const affected = (res) => Number(res && (res.affectedRows != null ? res.affectedRows : res)) || 0;
const q = async (sql, replacements = []) => (await sequelize.query(sql, { replacements }))[0];

/** 이 제공사가 지금 우리 문제로 멈춰 있나 — 메모리만 본다(5분마다·사건마다 맞춤). */
function isOpen(provider) {
  for (const v of open.values()) if (v.provider === provider) return true;
  return false;
}

async function syncOpen() {
  const rows = await q('SELECT id, provider, kind, key_fp, open_key FROM ai_outage_incidents WHERE open_key IS NOT NULL AND env = ?', [envName()]);
  open.clear();
  for (const r of rows) open.set(r.open_key, { id: r.id, provider: r.provider, kind: r.kind, key_fp: r.key_fp });
}
const envName = () => String(process.env.NODE_ENV || 'development').slice(0, 16);

/**
 * 실패 보고. 기다리지 않아도 된다(내부에서 오류를 삼킨다).
 * @param {{provider:string, kind:'credit'|'auth'|'estimate_block', keyFp:string, source:string, message?:string, confirmed?:boolean}} p
 *   confirmed — 401 두 번 연속을 보낸 쪽이 이미 확인함(Q note)
 */
async function reportFail({ provider, kind, keyFp, source, message = '', confirmed = false }) {
  try {
    const sk = `${provider}:${keyFp}`;
    if (kind === 'auth' && !confirmed) {
      // 키를 바꾸는 순간의 401 하나로 관리자를 깨우지 않는다
      const n = (authStreak.get(sk) || 0) + 1;
      authStreak.set(sk, n);
      if (n < 2) return;
    }
    const k = keyOf(provider, kind, keyFp);
    const now = Date.now();
    const t = lastTouch.get(k) || { at: 0, pending: 0 };
    t.pending += 1;
    lastTouch.set(k, t);
    if (open.has(k) && now - t.at < TOUCH_MS) return;
    const n = t.pending;
    t.at = now; t.pending = 0;
    const err = String(message).slice(0, 300);
    const touched = affected(await q(
      `UPDATE ai_outage_incidents SET last_fail_at = NOW(), fail_count = fail_count + ?, last_error = ?,
              sources = IF(FIND_IN_SET(?, sources), sources, LEFT(CONCAT_WS(',', NULLIF(sources, ''), ?), 60))
        WHERE open_key = ?`, [n, err, source, source, k]));
    if (touched) { if (!open.has(k)) await syncOpen(); return; }
    // 방금 풀린 사건의 재발 — 다시 연다(새 긴급 메일 없음). 풀림 안내도 다시 필요하다.
    const reopened = affected(await q(
      `UPDATE ai_outage_incidents SET open_key = ?, resolved_at = NULL, resolved_by = NULL, recovery_notified_at = NULL,
              reopen_count = reopen_count + 1, last_fail_at = NOW(), fail_count = fail_count + ?, last_error = ?
        WHERE provider = ? AND kind = ? AND key_fp = ? AND env = ? AND open_key IS NULL AND resolved_at > NOW() - INTERVAL ${REOPEN_MIN} MINUTE
        ORDER BY id DESC LIMIT 1`, [k, n, err, provider, kind, keyFp, envName()]).catch((e) => {
      if (/duplicate/i.test(e.message) || e.name === 'SequelizeUniqueConstraintError') return 0;
      throw e;
    }));
    if (reopened) { await syncOpen(); return; }
    const inserted = affected(await q(
      `INSERT IGNORE INTO ai_outage_incidents (provider, kind, key_fp, env, open_key, opened_at, last_fail_at, fail_count, sources, last_error)
       VALUES (?, ?, ?, ?, ?, NOW(), NOW(), ?, ?, ?)`, [provider, kind, keyFp, envName(), k, n, source, err]));
    await syncOpen();
    if (!inserted) return;             // 다른 호출이 먼저 열었다
    const inc = open.get(k);
    console.error(`[aiOutage] ${provider} ${kind} — 사건 #${inc && inc.id} 열림 (${source})`);
    if (inc) await sendAlert(inc.id);
  } catch (e) {
    console.warn('[aiOutage] 실패 기록 못 함(AI 호출은 그대로):', e.message);
  }
}

/** 성공 신호 — 열린 사건이 없으면 메모리만 보고 끝난다(모든 AI 호출이 지나므로 DB 를 가지 않는다). */
function reportOk(provider, keyFp, by = 'ok_call', kinds = ['credit', 'auth']) {
  authStreak.delete(`${provider}:${keyFp}`);
  if (!open.size) return Promise.resolve(0);
  const hit = [...open.entries()].filter(([, v]) => v.provider === provider && v.key_fp === keyFp && kinds.includes(v.kind));
  return Promise.all(hit.map(([k, v]) => resolve(k, v, by))).then((r) => r.filter(Boolean).length)
    .catch((e) => { console.warn('[aiOutage] 해제 못 함:', e.message); return 0; });
}

/** 그 제공사의 사건을 키 지문과 상관없이 닫는다 — 부르는 곳이 백엔드 하나뿐인 제공사(anthropic)만. 키를 갈아 끼우면 지문이 달라 reportOk 로는 안 닫힌다. */
const closeAll = (provider) => Promise.all([...open.entries()].filter(([, v]) => v.provider === provider).map(([k, v]) => resolve(k, v, 'ok_call'))).catch((e) => console.warn('[aiOutage] 해제 못 함:', e.message));

async function resolve(k, inc, by) {
  const done = affected(await q(
    'UPDATE ai_outage_incidents SET open_key = NULL, resolved_at = NOW(), resolved_by = ? WHERE id = ? AND open_key = ?', [by, inc.id, k]));
  open.delete(k); lastTouch.delete(k);
  if (!done) return false;
  console.log(`[aiOutage] ${inc.provider} ${inc.kind} — 사건 #${inc.id} 풀림 (${by})`);
  await sendRecovery(inc.id, false);
  return true;
}

// ─── 알림 ───
const WHAT = {
  openai: { stopped: 'AI', works: 'Cue 답변 · 요약 · 번역 · 업무 추출 등 AI 기능', still: '음성 기록과 AI 가 아닌 기능' },
  anthropic: { stopped: 'Cue 에이전트', works: 'Cue 에이전트가 우리 키로 하는 일', still: '회사 키로 하는 Cue 에이전트 일과 나머지 기능', label: 'Anthropic', topup: 'https://console.anthropic.com/settings/billing' },
  deepgram: { stopped: '음성 기록', josa: '이', works: 'Q note 음성 기록 · 녹음 파일을 글로 바꾸기', still: 'Cue·번역과 나머지 기능' },
};
const fmt = (d) => `${new Date(d).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 16)} (서울)`;
const minutes = (a, b) => Math.max(1, Math.round((new Date(b) - new Date(a)) / 60000));

function describe(row) {
  const { PROVIDER_META } = require('./providerCredit');
  const m = PROVIDER_META[row.provider] || {};
  const w = WHAT[row.provider] || WHAT.openai;
  const meta = { label: String(m.label || w.label || row.provider).split(' (')[0], defaultTopup: m.defaultTopup || w.topup || null };
  const cause = row.kind === 'auth' ? `${meta.label} 키 오류` : row.kind === 'estimate_block' ? `${meta.label} 예상 잔액 0` : `${meta.label} 잔액 0`;
  return { meta, w, cause };
}

async function load(id) {
  return (await q(`SELECT *, TIMESTAMPDIFF(SECOND, opened_at, COALESCE(resolved_at, NOW())) AS down_sec FROM ai_outage_incidents WHERE id = ?`, [id]))[0];
}

/** n번째 알림. 보내기 **전에** 횟수를 올려 자리를 잡는다 — 두 프로세스가 같은 차례를 보내지 않게. */
async function sendAlert(id, expected = 0) {
  const claimed = affected(await q(
    'UPDATE ai_outage_incidents SET notify_count = notify_count + 1, last_notified_at = NOW() WHERE id = ? AND notify_count = ? AND open_key IS NOT NULL', [id, expected]));
  if (!claimed) return false;
  const row = await load(id);
  const { meta, w, cause } = describe(row);
  const head = `${w.stopped}${w.josa || '가'} 멈췄습니다 — ${cause}`;
  const lines = [
    `${head}. 지금 이용자가 쓸 수 없습니다.`,
    '',
    `· 멈춘 것: ${w.works}`,
    `· 그대로 되는 것: ${w.still}`,
    `· 처음 실패: ${fmt(row.opened_at)} · 지금까지 실패 ${row.fail_count}번`,
    `· 감지한 곳: ${row.sources.split(',').map((s) => ({ backend: 'PlanQ 서버', qnote: 'Q note' }[s] || s)).join(' · ')}`,
    '',
    row.kind === 'auth'
      ? `할 일: ${meta.label} 화면에서 키가 살아 있는지 확인하고 서버의 키를 바꿔 주세요.`
      : `할 일: ${meta.label} 에서 충전해 주세요. 충전하면 저절로 다시 되고 «다시 됩니다» 알림이 갑니다. 그 뒤 관리자 화면에 새 잔액을 입력해 주세요.`,
    ...(expected > 0 ? ['', `아직 풀리지 않아 다시 알립니다 (${expected + 1}번째).`] : []),
  ];
  // notifylang-exempt: 플랫폼 관리자(우리 운영자)에게만 — 한국어로 둔다
  await send({ title: IS_PROD() ? `[긴급] ${head}` : `[개발서버 감지] ${head}`, body: lines.join('\n'), link: meta.defaultTopup, ctaLabel: `${meta.label} 열기`, id });
  return true;
}

/** 풀림 안내. 다시 열렸던 사건은 10분 조용한 뒤에만 보낸다(붙었다 끊겼다 하는 동안 메일이 쌓이지 않게). */
async function sendRecovery(id, settled) {
  if (!IS_PROD()) return false;
  const claimed = affected(await q(
    `UPDATE ai_outage_incidents SET recovery_notified_at = NOW()
      WHERE id = ? AND open_key IS NULL AND recovery_notified_at IS NULL AND notify_count > 0 AND (reopen_count = 0 OR ?)`, [id, settled ? 1 : 0]));
  if (!claimed) return false;
  const row = await load(id);
  const { w, cause } = describe(row);
  const min = Math.max(1, Math.round(Number(row.down_sec) / 60));
  // notifylang-exempt: 플랫폼 관리자(우리 운영자)에게만 — 한국어로 둔다
  await send({
    title: `[복구] ${w.stopped}${w.josa || '가'} 다시 됩니다 — 멈춘 시간 ${min}분`,
    body: [`${cause} 로 멈췄던 ${w.works}이(가) 다시 됩니다.`, '', `· ${fmt(row.opened_at)} ~ ${fmt(row.resolved_at)}`, `· 실패 ${row.fail_count}번`].join('\n'),
    link: '/admin', ctaLabel: '관리자 화면', id,
  });
  return true;
}

async function send({ title, body, link, ctaLabel, id }) {
  const r = await require('./platformNotify').notifyPlatformAdmins({ eventKind: 'payment', title, body, link, ctaLabel, relatedEntityId: Number(id), critical: true });
  if (r && r.error) console.warn('[aiOutage] 알림 실패:', r.error);
}

/** 5분마다 — 열린 사건이 있을 때만 실제로 한 번 불러 보고(충전됐나), 아직이면 정해진 때에 다시 알린다. */
async function tick() {
  try {
    await syncOpen();
    for (const [k, inc] of [...open.entries()]) {
      if (inc.kind === 'estimate_block') {
        const a = await require('./providerCredit').allow(inc.provider);
        if (a.ok) { await resolve(k, inc, 'probe'); continue; }
      } else if (inc.provider === 'openai' && inc.key_fp === OPENAI_FP) {
        // 성공·실패는 게이트웨이가 스스로 보고한다(성공이면 여기서 사건이 닫힌다)
        await require('./llm').probe();
        if (!open.has(k)) continue;
      } // 그 밖(Q note 만의 키·Deepgram)은 Q note 가 스스로 불러 보고 알려 준다(q-note/services/ai_outage.py)
      if (!IS_PROD()) continue;
      const [row] = await q('SELECT notify_count, TIMESTAMPDIFF(SECOND, last_notified_at, NOW()) AS ago FROM ai_outage_incidents WHERE id = ?', [inc.id]);
      if (!row) continue;
      if (row.notify_count === 0) { await sendAlert(inc.id, 0); continue; }   // 열자마자 재시작돼 첫 알림을 못 보낸 것
      const gap = REMIND_GAPS_MIN[row.notify_count - 1];
      if (gap && Number(row.ago) >= gap * 60) await sendAlert(inc.id, row.notify_count);
    }
    if (IS_PROD()) {
      const due = await q(`SELECT id FROM ai_outage_incidents WHERE open_key IS NULL AND recovery_notified_at IS NULL AND notify_count > 0 AND env = ?
                            AND resolved_at < NOW() - INTERVAL ${REOPEN_MIN} MINUTE AND resolved_at > NOW() - INTERVAL 1 DAY`, [envName()]);
      for (const r of due) await sendRecovery(r.id, true);
    }
  } catch (e) {
    console.warn('[aiOutage] tick:', e.message);
  }
}

function init() {
  setTimeout(() => { tick(); }, 15 * 1000).unref();
  setInterval(() => { tick(); }, 5 * 60 * 1000).unref();
}

/** Q note 가 스스로 불러 볼 사건 — 키 지문만 준다 */
const openList = () => [...open.values()].filter((v) => v.kind !== 'estimate_block' && v.provider !== 'anthropic').map((v) => ({ provider: v.provider, key_fp: v.key_fp }));

module.exports = { classify, reportFail, reportOk, closeAll, syncOpen, isOpen, openList, tick, init, fingerprint, OPENAI_FP, LEDGER_FP, _open: open, _authStreak: authStreak, _lastTouch: lastTouch };
