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

function secretIdSet(columns) {
  return new Set(colsOf(columns).filter((c) => c.type === 'secret').map((c) => String(c.id)));
}

function isEmpty(v) { return v == null || v === ''; }

/**
 * 저장 직전 정규화 — 비밀 칸 평문은 잠그고, 종류가 바뀐 칸의 암호문은 푼다.
 * 바뀐 게 없으면 같은 객체를 돌려준다(changed=false).
 */
function normalizeForStore(columns, values, aad) {
  const vals = asObj(values);
  if (!vals || Array.isArray(vals)) return { values, changed: false };
  const cols = colsOf(columns);
  const secret = secretIdSet(cols);
  const typed = new Map(cols.map((c) => [String(c.id), c.type || 'text']));
  let out = null;
  for (const [k, v] of Object.entries(vals)) {
    if (k.startsWith('__')) continue;   // __removed_cols 같은 메타
    if (secret.has(k)) {
      if (isEmpty(v) || keyring.isSealed(v)) continue;
      const plain = typeof v === 'string' ? v : JSON.stringify(v);
      out = out || { ...vals };
      out[k] = keyring.seal(plain, 'vault', aad);
    } else if (keyring.isSealed(v) && typed.has(k)) {
      // 사람이 칸 종류를 비밀에서 다른 것으로 바꿨다 — 그 칸은 이제 보통 값이다.
      out = out || { ...vals };
      out[k] = keyring.open(v, 'vault', aad);
    }
  }
  return out ? { values: out, changed: true } : { values, changed: false };
}

/** 응답용 — 비밀 칸 값·암호문을 빼고 값이 있는 칸 id 를 따로 준다. */
function maskForResponse(columns, values) {
  const vals = asObj(values);
  if (!vals || Array.isArray(vals)) return { values, secret_set: [] };
  const secret = secretIdSet(columns);
  const out = {};
  const set = [];
  for (const [k, v] of Object.entries(vals)) {
    if (secret.has(k) || keyring.isSealed(v)) {
      if (!isEmpty(v)) set.push(k);
      continue;
    }
    out[k] = v;
  }
  return { values: out, secret_set: set };
}

/** 보기 문 전용 — 한 칸의 평문. 옛 평문 행은 그대로 돌려준다. */
function openCell(values, colId, aad) {
  const vals = asObj(values) || {};
  const v = vals[colId];
  if (isEmpty(v)) return '';
  if (keyring.isSealed(v)) return keyring.open(v, 'vault', aad);
  return typeof v === 'string' ? v : JSON.stringify(v);
}

// 표(Q record) 행 응답 — 비밀 칸 + 암호문(지운 비밀 칸의 값 포함)은 '••••••'. 값은 «보기» 문에서만(2026-12-14 암호화 저장).
function maskRows(rows, columns) {
  const ids = secretIdSet(columns);
  return rows.map((r) => {
    const v = { ...((r && r.values) || {}) };
    for (const [id, val] of Object.entries(v)) {
      if ((ids.has(id) || keyring.isSealed(val)) && !isEmpty(val)) v[id] = '••••••';
    }
    return { ...(r && typeof r.toJSON === 'function' ? r.toJSON() : r), values: v };
  });
}

module.exports = { AAD, normalizeForStore, maskForResponse, openCell, secretIdSet, maskRows };
