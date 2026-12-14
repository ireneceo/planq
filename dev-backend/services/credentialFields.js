// services/credentialFields.js — 외부 서비스 연결 비밀값 칸(S1-a · 용도 cred)의 저장·읽기 한 벌 (2026-12-14)
//   모델 칸에 `set: sealedSetter('businesses', 'portone_api_secret')` 를 붙이면 어떤 문으로 넣어도 pq1 암호문으로 저장된다.
//   읽는 쪽은 `readCredential(행, 'businesses', 'portone_api_secret')` — 옛 평문 행은 그대로 읽힌다(일괄 잠금 스크립트가 옮긴다).
//   응답에는 여전히 싣지 않는다(models/index.js SECRET_HASH_KEYS).
'use strict';

const keyring = require('./keyring');

function aad(table, field) { return `${table}.${field}`; }

function sealedSetter(table, field) {
  return function setSealed(v) {
    const val = (v == null || v === '') ? null : keyring.seal(String(v), 'cred', aad(table, field));
    this.setDataValue(field, val);
  };
}

function readCredential(row, table, field) {
  const raw = row && (typeof row.getDataValue === 'function' ? row.getDataValue(field) : row[field]);
  return keyring.openOrLegacy(raw, 'cred', aad(table, field)).value;
}

module.exports = { sealedSetter, readCredential, aad };
