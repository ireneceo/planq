// services/secretCells.js — «비밀(secret)» 칸 값의 저장·응답 한 벌 (Q info custom_values · 표 q_record_rows.values)
//   docs/PLATFORM_SECURITY_DESIGN.md 1단계 — 플랫폼 등급 S1-a(vault).
//
// 저장: 비밀 칸의 값은 pq1 암호문으로(services/keyring · 용도 vault). 모델 훅이 부른다 — 쓰는 문이 몇 개든 빠지지 않게.
// 응답: 암호문·비밀 칸 값은 **응답에 싣지 않는다.** 대신 `secret_set` 에 «값이 있는 칸 id» 만 준다.
//   값은 전용 «보기» 문 하나에서만, 볼 때마다 기록을 남긴다(routes/kb.js · routes/records.js).
//
// ★ 칸 정의가 바뀌는 경우
//   · 비밀 칸을 지워도 값은 남는다(Q info 는 «삭제된 항목» 되돌리기용) — 암호문 그대로 두고 응답에서도 뺀다.
//   · 사람이 칸 종류를 비밀 → 다른 종류로 **바꿨을 때만** 푼다(정의가 있고 종류가 secret 이 아닌 칸).
'use strict';

const keyring = require('./keyring');

const AAD = Object.freeze({
  kb: 'kb_documents.custom_values',
  record: 'q_record_rows.values',
});

function asObj(v) {
  if (!v) return null;
  if (typeof v === 'string') { try { return JSON.parse(v); } catch { return null; } }
  return typeof v === 'object' ? v : null;
}

function colsOf(columns) {
  const arr = Array.isArray(columns) ? columns : (asObj(columns) || []);
  return Array.isArray(arr) ? arr.filter((c) => c && c.id) : [];
}

function secretIdSet(columns, values) {
  const live = colsOf(columns);
  const ids = new Set(live.filter((c) => c.type === 'secret').map((c) => String(c.id)));
  // ★ 지운 비밀 칸(Q info «삭제된 항목» — 값은 남겨 둔다)도 비밀이다. 정의는 values.__removed_cols 에 있다.
  //   빼먹으면 지운 칸의 평문이 잠기지 않고 응답에 실린다(Fable 2026-12-14 실측).
  const vals = asObj(values);
  const removed = vals && Array.isArray(vals.__removed_cols) ? vals.__removed_cols : [];
  const liveIds = new Set(live.map((c) => String(c.id)));
  for (const r of removed) {
    if (r && r.id && r.type === 'secret' && !liveIds.has(String(r.id))) ids.add(String(r.id));
  }
  return ids;
}

function isEmpty(v) { return v == null || v === ''; }

/** 이 값이 우리가 이 자리에 잠가 둔 암호문인가 — 실제로 풀려야 참. */
function opensHere(v, aad) {
  if (!keyring.isSealed(v)) return false;
  try { keyring.open(v, 'vault', aad); return true; } catch { return false; }
}

/**
 * 저장 직전 정규화.
 *   prevValues = **같은 행의 직전 DB 값**(새 행이면 null). 사람이 보낸 값은 절대 «이미 잠긴 값» 으로 믿지 않는다.
 *   · 비밀 칸: 직전 DB 값과 글자까지 같고 실제로 풀리는 암호문만 그대로 둔다. 그 밖(평문·사람이 보낸 'pq1:…')은 새로 잠근다.
 *     ★ 2026-12-14 Fable FAIL — 남의 워크스페이스 암호문을 내 비밀 칸에 넣고 «보기» 를 누르면 풀렸다(복호화 창구).
 *   · 보통 칸: 직전 DB 값과 같은 암호문(= 사람이 칸 종류를 비밀 → 다른 것으로 바꿨다)만 푼다. 사람이 친 'pq1:…' 글자는 글자 그대로.
 *   · 정의 없는 키(지운 보통 칸 등): 손대지 않는다. 단 직전과 다른 암호문 모양 값은 새로 잠가 «보기» 로 못 풀게 한다.
 */
function normalizeForStore(columns, values, aad, prevValues) {
  const vals = asObj(values);
  if (!vals || Array.isArray(vals)) return { values, changed: false };
  const prev = asObj(prevValues) || {};
  const cols = colsOf(columns);
  const secret = secretIdSet(cols, vals);
  const typed = new Set(cols.map((c) => String(c.id)));
  let out = null;
  const put = (k, v) => { out = out || { ...vals }; out[k] = v; };
  for (const [k, v] of Object.entries(vals)) {
    if (k.startsWith('__') || isEmpty(v)) continue;   // __removed_cols 같은 메타
    const same = prev[k] === v;
    if (secret.has(k)) {
      if (same && opensHere(v, aad)) continue;
      put(k, keyring.seal(typeof v === 'string' ? v : JSON.stringify(v), 'vault', aad));
    } else if (keyring.isSealed(v)) {
      if (same && typed.has(k) && opensHere(v, aad)) put(k, keyring.open(v, 'vault', aad));
      else if (!same && !typed.has(k)) put(k, keyring.seal(String(v), 'vault', aad));
    }
  }
  return out ? { values: out, changed: true } : { values, changed: false };
}

/** 응답용 — 비밀 칸 값·암호문을 빼고 값이 있는 칸 id 를 따로 준다. */
function maskForResponse(columns, values) {
  const vals = asObj(values);
  if (!vals || Array.isArray(vals)) return { values, secret_set: [] };
  const secret = secretIdSet(columns, vals);
  const out = {};
  const set = [];
  for (const [k, v] of Object.entries(vals)) {
    if (secret.has(k)) {
      if (!isEmpty(v)) set.push(k);
      continue;
    }
    if (keyring.isSealed(v)) continue;   // 비밀 칸이 아닌 자리의 암호문 모양 값도 싣지 않는다(«보기» 대상도 아니다)
    out[k] = v;
  }
  return { values: out, secret_set: set };
}

/** 보기 문 전용 — 한 칸의 평문. 비밀 칸(지운 비밀 칸 포함)만 연다 — 그 밖은 null(호출부 404). 옛 평문 행은 그대로. */
function openCell(columns, values, colId, aad) {
  const vals = asObj(values) || {};
  if (!secretIdSet(columns, vals).has(String(colId))) return null;
  const v = vals[colId];
  if (isEmpty(v)) return '';
  if (keyring.isSealed(v)) return keyring.open(v, 'vault', aad);
  return typeof v === 'string' ? v : JSON.stringify(v);
}

// 표(Q record) 행 응답 — 비밀 칸 + 암호문(지운 비밀 칸의 값 포함)은 '••••••'. 값은 «보기» 문에서만(2026-12-14 암호화 저장).
function maskRows(rows, columns) {
  return rows.map((r) => {
    const v = { ...((r && r.values) || {}) };
    const ids = secretIdSet(columns, v);
    for (const [id, val] of Object.entries(v)) {
      if ((ids.has(id) || keyring.isSealed(val)) && !isEmpty(val)) v[id] = '••••••';
    }
    return { ...(r && typeof r.toJSON === 'function' ? r.toJSON() : r), values: v };
  });
}

/** 칸 정의가 바뀌며 비밀이 풀리는 칸 id — 전엔 비밀이었고 지금은 정의가 있으면서 비밀이 아니고 값이 있다. */
function unsealedByColumnChange(prevColumns, nextColumns, values) {
  const vals = asObj(values) || {};
  const before = secretIdSet(prevColumns, vals);
  const nextCols = colsOf(nextColumns);
  return nextCols
    .filter((c) => c.type !== 'secret' && before.has(String(c.id)) && !isEmpty(vals[c.id]))
    .map((c) => String(c.id));
}

module.exports = { AAD, normalizeForStore, maskForResponse, openCell, secretIdSet, maskRows, unsealedByColumnChange };
