// services/sealedAttrs.js — 예민 칸을 잠그고 푸는 **한 곳** (docs/PRIVACY_ENCRYPTION_DESIGN.md · D165 · 2027-01-01)
//
// 기준표(config/dataClassification.js)의 how:'attr' 칸에 getter/setter 를 단다 — 모델 파일·호출부는 그대로 `row.phone` 을 읽고 쓴다.
//   · 칸 이름은 그대로, 안에 pq1 암호문. 새 칸은 찾기용 지문(`index`)뿐 — 지문은 setter 가 같이 쓴다.
//   · **풀기 실패는 던진다** — null 로 읽혀 저장되면 암호문을 덮어쓴다.
//   · 이 칸으로는 찾기·정렬·묶기를 못 한다(암호문이라). 찾기는 findByToken / fingerprints. 어기면 개발은 던지고 운영은 기록한다.
//   · 추가 인증 값 = '<표>.<칸>' (다른 칸 암호문을 옮겨 붙이면 안 풀린다).
'use strict';

const { Op } = require('sequelize');
const keyring = require('./keyring');
const { COLUMNS } = require('../config/dataClassification');
const { stageOf } = require('../config/sealStage');

const MONEY_PAD = 20;   // 자릿수가 암호문 길이로 새지 않게
const SEALED = Symbol('sealedAttrs');
const counters = { query: 0, leak: 0, plainAtFinal: 0 };   // 운영 집계 — health 에서 읽는다

class SealedQueryError extends Error { constructor(m) { super(m); this.name = 'SealedQueryError'; } }

const entriesOf = (table) => Object.entries(COLUMNS)
  .filter(([k, e]) => e.how === 'attr' && k.startsWith(`${table}.`))
  .map(([k, e]) => ({ ...e, key: k, col: k.slice(table.length + 1) }));

const isEmpty = (v) => v === null || v === undefined || v === '';

/** 값 → 잠글 글자 */
function toText(v, e) {
  if (e.kind === 'money') {
    const n = Number(v);
    if (!Number.isFinite(n)) throw Object.assign(new Error(`${e.col}: 숫자가 아님`), { status: 400 });
    return n.toFixed(2);
  }
  if (e.kind === 'json') return JSON.stringify(v);
  return String(v);
}
/** 잠근 글자 → 쓰던 모양 */
const fromText = (t, e) => (e.kind === 'json' ? JSON.parse(t) : e.kind === 'money' ? t.trim() : t);

/** DB 에서 읽은 값 → 쓰던 모양 (평문이면 그대로). */
function openValue(v, e) {
  if (isEmpty(v)) return v;
  if (keyring.isSealed(v)) return fromText(keyring.open(v, e.purpose, e.key), e);
  if (stageOf(e.group) === 'final') {
    counters.plainAtFinal += 1;
    console.error(`[sealedAttrs] 마지막 단계인데 평문이 있음: ${e.key}`);
  }
  return v;
}

/** 쓸 값 → DB 에 둘 값. force = 단계와 무관하게 잠근다(백필·되돌리기 도구용). */
function sealValue(v, e, force = false) {
  if (isEmpty(v)) return v;
  const text = toText(v, e);
  if (e.maxLen && text.length > e.maxLen) throw Object.assign(new Error(`${e.col}_too_long`), { status: 400 });
  // 평문 단계라도 사람이 'pq1:' 로 시작하는 글을 넣으면 잠근다 — 아니면 다음에 «안 풀리는 암호문» 으로 읽힌다
  if (!force && stageOf(e.group) === 'read' && !(typeof v === 'string' && keyring.isSealed(v))) return e.kind === 'json' ? v : e.kind === 'money' ? text : v;
  return keyring.seal(e.kind === 'money' ? text.padStart(MONEY_PAD) : text, e.purpose, e.key);
}

const NORMALIZE = { digits: (v) => String(v).replace(/\D/g, ''), none: (v) => String(v) };
const normFor = (e, v) => (isEmpty(v) ? '' : NORMALIZE[e.norm || 'none'](v));

/** 저장할 지문(지금 열쇠). 빈 값은 null. */
function indexValue(v, e) { const n = normFor(e, v); return n ? keyring.fingerprint(n, e.key) : null; }
/** 찾을 때 — 열쇠를 바꾸는 중이면 옛 번호 지문도 함께. */
function indexCandidates(key, v) {
  const e = { ...COLUMNS[key], key };
  const n = normFor(e, v);
  return n ? keyring.fingerprints(n, key) : [];
}

/** 링크 열쇠의 지문 후보 — 이미 찾은 행을 «그 열쇠가 아직 그대로일 때만» 고칠 때(where: { token_hash: … }) */
const tokenCandidates = (key, token) => keyring.fingerprints(String(token), key);

/** 모델 하나에 단다. */
function installModel(Model) {
  const list = entriesOf(Model.tableName);
  if (!list.length) return;
  Model[SEALED] = new Map(list.map((e) => [e.col, e]));
  for (const e of list) {
    const attr = Model.rawAttributes[e.col];
    if (!attr) throw new Error(`[sealedAttrs] 모델에 없는 칸: ${e.key}`);
    if (e.index && !Model.rawAttributes[e.index]) throw new Error(`[sealedAttrs] 지문 칸이 없음: ${Model.tableName}.${e.index}`);
    attr.get = function get() { return openValue(this.getDataValue(e.col), e); };
    attr.set = function set(v) {
      const cur = this.getDataValue(e.col);
      // 같은 값이면 그대로 둔다 — 잠글 때마다 암호문이 달라 «바뀜» 으로 보인다
      if (!this.isNewRecord && cur !== undefined && !isEmpty(cur) && !isEmpty(v)) {
        const sealedOk = keyring.isSealed(cur) || stageOf(e.group) === 'read';
        if (sealedOk && toText(openValue(cur, e), e) === toText(v, e)) return;
      }
      this.setDataValue(e.col, sealValue(v, e));
      if (e.index) this.setDataValue(e.index, indexValue(v, e));
    };
    // 기본값은 setter 를 거치지 않고 들어간다 — 기본값 자체를 잠근 값으로
    if (attr.defaultValue !== undefined && attr.defaultValue !== null && typeof attr.defaultValue !== 'function') {
      const d = attr.defaultValue;
      attr.defaultValue = () => sealValue(d, e);
    }
  }
  Model.refreshAttributes();

  // 한꺼번에 고치기 — validate:false·sideEffects:false 면 setter 를 건너뛰어 평문이 그대로 들어간다(실측). 막는다.
  Model.addHook('beforeBulkUpdate', 'sealedAttrs', (options) => {
    const touched = Object.keys(options.attributes || {}).filter((k) => Model[SEALED].has(k));
    if (touched.length && (options.validate === false || options.sideEffects === false)) {
      throw new SealedQueryError(`${Model.name}.update: ${touched.join()} 는 validate/sideEffects 를 끄고 쓸 수 없다`);
    }
  });
  // 겹치면 고치기(updateOnDuplicate) — 지문 칸을 빠뜨리면 옛 지문이 남는다(실측). 같이 싣는다.
  Model.addHook('beforeBulkCreate', 'sealedAttrs', (rows, options) => {
    const u = options.updateOnDuplicate;
    if (!Array.isArray(u)) return;
    for (const c of [...u]) { const e = Model[SEALED].get(c); if (e && e.index && !u.includes(e.index)) u.push(e.index); }
  });
  // raw 로 읽은 행은 getter 를 안 거친다 — 여기서 푼다
  Model.addHook('afterFind', 'sealedAttrs', (found, options) => {
    if (!options || !options.raw || !found) return;
    for (const row of Array.isArray(found) ? found : [found]) {
      if (!row || typeof row !== 'object') continue;
      for (const [c, e] of Model[SEALED]) if (typeof row[c] === 'string') row[c] = openValue(row[c], e);
    }
  });
}

// ── 조회 모양 검사 ─────────────────────────────────────────
function violation(msg) {
  counters.query += 1;
  if (process.env.NODE_ENV === 'production') { console.error('[sealedAttrs] 잠긴 칸으로 조회:', msg); return; }
  throw new SealedQueryError(msg);
}
const nullOnly = (v) => {
  if (v === null) return true;
  if (!v || typeof v !== 'object' || Array.isArray(v) || v instanceof Date) return false;
  const syms = Object.getOwnPropertySymbols(v);
  return !Object.keys(v).length && syms.length > 0 && syms.every((s) => [Op.ne, Op.is, Op.not, Op.eq].includes(s) && v[s] === null);
};
function scanWhere(where, Model) {
  if (!where || typeof where !== 'object') return;
  if (Array.isArray(where)) { where.forEach((w) => scanWhere(w, Model)); return; }
  for (const s of Object.getOwnPropertySymbols(where)) scanWhere(where[s], Model);
  if (Object.getPrototypeOf(where) && Object.getPrototypeOf(where) !== Object.prototype) {   // sequelize.where(fn/col) 등
    const text = (o, d = 0) => (d > 5 || !o || typeof o !== 'object' ? '' : `${typeof o.col === 'string' ? o.col : ''} ${[].concat(o.args || [], o.attribute || []).map((x) => text(x, d + 1)).join(' ')}`);
    for (const t of text(where).split(/\s+/)) { const c = t.split('.').pop(); if (Model[SEALED].has(c) && (!t.includes('.') || t.startsWith(`${Model.name}.`))) violation(`${Model.name}.${c} (함수 조건)`); }
    return;
  }
  for (const k of Object.keys(where)) if (Model[SEALED].has(k) && !nullOnly(where[k])) violation(`${Model.name}.${k} 로 찾기`);
}
function scanFind(Model, options, { included = false } = {}) {
  if (!options || options.sealedOk) return;
  if (Model && Model[SEALED]) {
    scanWhere(options.where, Model);
    for (const part of ['order', 'group']) {
      for (const o of [].concat(options[part] || [])) {
        const c = Array.isArray(o) ? o[0] : o;
        if (typeof c === 'string' && Model[SEALED].has(c)) violation(`${Model.name}.${c} 로 ${part === 'order' ? '정렬' : '묶기'}`);
      }
    }
    if (included && options.rootRaw) violation(`${Model.name}: raw 조회의 include — 풀리지 않은 값이 나간다`);
  }
  for (const inc of [].concat(options.include || [])) {
    if (inc && inc.model) scanFind(inc.model, { where: inc.where, include: inc.include, rootRaw: options.raw || options.rootRaw }, { included: inc.attributes === undefined || (Array.isArray(inc.attributes) && inc.attributes.some((a) => inc.model[SEALED] && inc.model[SEALED].has(a))) });
  }
}

/** models/index.js 에서 관계를 다 맺은 뒤 한 번. */
function install(sequelize) {
  const known = new Set(Object.values(sequelize.models).map((m) => m.tableName));
  for (const [k, e] of Object.entries(COLUMNS)) if (e.how === 'attr' && !known.has(k.split('.')[0])) throw new Error(`[sealedAttrs] 모델이 없는 표: ${k}`);
  Object.values(sequelize.models).forEach(installModel);
  for (const h of ['beforeFindAfterOptions', 'beforeCount', 'beforeBulkUpdate', 'beforeBulkDestroy']) {
    sequelize.addHook(h, 'sealedAttrs', function scan(options) { scanFind(this && this.tableName ? this : options.model, options); });
  }
}

/**
 * 링크 열쇠로 행 찾기 — 초대·서명 링크를 찾는 유일한 문.
 *   지문으로 찾고, 마지막 단계 전에는 지문이 없는 옛 행을 위해 평문 일치도 본다.
 *   ★ 'pq1:' 로 시작하는 입력은 평문 일치를 하지 않는다 — DB 가 새서 나간 암호문을 그대로 열쇠로 쓰는 길을 막는다.
 */
async function findByToken(Model, col, token, options = {}) {
  const e = Model[SEALED] && Model[SEALED].get(col);
  if (!e || !e.index) throw new Error(`[sealedAttrs] 지문으로 찾는 칸이 아님: ${Model.name}.${col}`);
  if (typeof token !== 'string' || !token || token.length > 255) return null;
  const or = [{ [e.index]: { [Op.in]: keyring.fingerprints(token, e.key) } }];
  if (stageOf(e.group) !== 'final' && !keyring.isSealed(token)) or.push({ [col]: token });
  return Model.findOne({ ...options, where: { ...(options.where || {}), [Op.or]: or }, sealedOk: true });
}

/** 나가는 글에 암호문이 섞였는지 — 개발은 막고 운영은 기록한다. */
function leaks(text) { return typeof text === 'string' && /["'>\s]pq1:\d+:(?:pii|link|bio):/.test(text); }
function onLeak(where) { counters.leak += 1; console.error('[sealedAttrs] 나가는 응답에 암호문:', where); return process.env.NODE_ENV !== 'production'; }

module.exports = { install, findByToken, tokenCandidates, indexCandidates, entriesOf, openValue, sealValue, indexValue, leaks, onLeak, counters, SealedQueryError };
