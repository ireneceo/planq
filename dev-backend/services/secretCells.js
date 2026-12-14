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

// ★ 암호문은 «어느 워크스페이스·어느 표» 의 것인지에 묶인다(AAD) — 다른 곳의 암호문을 옮겨 와도 풀리지 않는다.
//   2026-12-14 Fable 재검증 FAIL: 표 이름만 묶었더니 남의 워크스페이스 암호문이 우회 경로로 풀렸다.
//   Q info 문서는 만들 때 id 가 없어 워크스페이스까지만 묶는다(같은 워크스페이스 안 옮기기는 아래 «직전 종류» 규칙이 막는다).
const LEGACY_AAD = Object.freeze({   // 묶기 전(12-14 1단계 첫 구현) 값 — scripts/seal-secrets 가 옮길 때만 읽는다. 요청 경로에서는 쓰지 않는다.
  kb: 'kb_documents.custom_values',
  record: 'q_record_rows.values',
});
// Q info 는 문서 id 까지 묶는다(Fable 12-14 3차 — 워크스페이스까지만 묶었더니 동시 저장 두 개로 같은 워크스페이스 남의 비밀 문서 값이 풀렸다).
//   새 문서는 id 가 없을 때 잠그지 않고 값을 빼 두었다가 만든 직후 id 로 잠근다(models/KbDocument afterCreate).
function aadKb(businessId, docId) { return `kb_documents.custom_values|b${Number(businessId) || 0}|d${Number(docId) || 0}`; }
// 옮기기 전용(seal-secrets) — 표 이름만 / 워크스페이스까지만 묶은 옛 값
function legacyAadsKb(businessId) { return [LEGACY_AAD.kb, `kb_documents.custom_values|b${Number(businessId) || 0}`]; }
function aadRecord(businessId, recordId) { return `q_record_rows.values|b${Number(businessId) || 0}|q${Number(recordId) || 0}`; }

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

/** 이 값이 이 자리의 열쇠로 실제로 풀리는가. */
function opensHere(v, aad) {
  if (!keyring.isSealed(v)) return false;
  try { keyring.open(v, 'vault', aad); return true; } catch { return false; }
}

/**
 * 저장 직전 정규화.
 *   prevValues · prevColumns = **같은 행의 직전 DB 값과 그때의 칸 정의**(새 행이면 null). 사람이 보낸 값은 «이미 잠긴 값» 으로 믿지 않는다.
 *   «우리가 잠근 값» 의 증거 = 직전 DB 에서 **그 칸이 비밀 칸이었고** 값이 글자까지 같으며 이 자리 열쇠로 풀린다.
 *   (값 모양·직전 값 일치만으로는 증거가 아니다 — 사람이 보통 칸에 'pq1:…' 를 심어 두면 다음 저장의 «직전 값» 이 된다.
 *    2026-12-14 Fable 재검증 FAIL 6경로: 보통 칸→비밀 칸→보기 · 다른 칸만 수정 · 칸 이름 변경 등.)
 *   · 비밀 칸: 위 증거가 있으면 그대로, 없으면(평문·사람이 보낸 'pq1:…'·보통 칸에서 비밀로 바뀐 값) 새로 잠근다.
 *   · 보통 칸: 직전에 비밀 칸이었고(정의가 있는 칸으로 종류가 바뀜) 증거가 있을 때만 푼다. 그 밖의 'pq1:…' 은 글자 그대로.
 */
function normalizeForStore(columns, values, aad, prevValues, prevColumns) {
  const vals = asObj(values);
  if (!vals || Array.isArray(vals)) return { values, changed: false };
  const prev = asObj(prevValues) || {};
  const prevSecret = prevValues ? secretIdSet(prevColumns, prev) : new Set();
  const cols = colsOf(columns);
  const secret = secretIdSet(cols, vals);
  const live = new Set(cols.map((c) => String(c.id)));
  let out = null;
  const put = (k, v) => { out = out || { ...vals }; out[k] = v; };
  for (const [k, v] of Object.entries(vals)) {
    if (k.startsWith('__') || isEmpty(v)) continue;   // __removed_cols 같은 메타
    const ours = prevSecret.has(k) && prev[k] === v && opensHere(v, aad);
    if (secret.has(k)) {
      if (ours) continue;
      put(k, keyring.seal(typeof v === 'string' ? v : JSON.stringify(v), 'vault', aad));
    } else if (ours && live.has(k)) {
      put(k, keyring.open(v, 'vault', aad));   // 사람이 칸 종류를 비밀 → 다른 것으로 바꿨다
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

module.exports = { LEGACY_AAD, legacyAadsKb, aadKb, aadRecord, normalizeForStore, maskForResponse, openCell, secretIdSet, maskRows, unsealedByColumnChange };
