// services/driveLinkCache.js — 드라이브 «원본 연결» 내용의 짧은 디스크 캐시 (2027-01-01 · docs/DRIVE_LINK_DESIGN.md §3-8)
//
// 우리 저장분 캐시(services/driveCache)와 **따로** 둔다 — 남의 원본이라 규칙이 다르다:
//   · 열쇠 = 어느 계정으로 읽었나(ws / u<사용자>) + Drive id + 고친 때 + 모양(original / pdf).
//     계정을 안 가르면 개인 토큰으로 받은 내용이 회사 연결 행으로 나간다. 고친 때가 없으면 크기가 같은 수정이 옛 내용으로 남는다.
//   · 마지막 사용 뒤 1일이면 지운다. 상태가 나빠지거나 연결이 지워지면 **바로** 지운다(services/driveLink 가 부른다).
//   · 권한은 여기서 보지 않는다 — 부르는 곳은 허가 객체를 확인한 driveLink.readBody 하나다.
// 위치: uploads/.cache/drive-link/<business>/<계정>/<sha1(Drive id)>-<고친 때>-<모양>
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const driveCache = require('./driveCache');

const ROOT = path.join(__dirname, '..', 'uploads', '.cache', 'drive-link');
const TTL_MS = 24 * 60 * 60 * 1000;
const STALE_TMP_MS = 60 * 60 * 1000;

const sha1 = (v) => crypto.createHash('sha1').update(String(v)).digest('hex');

// 받는 동안 걷히면 다 받은 뒤에도 남기지 않는다 — 걷을 때마다 세대가 오른다(프로세스 1개 · PM2 fork)
let generation = 0;

function dirOf(businessId, account) {
  const biz = Number(businessId);
  if (!Number.isInteger(biz) || biz <= 0 || !/^(ws|u\d+)$/.test(String(account))) return null;
  return path.join(ROOT, String(biz), String(account));
}

/** @param k { businessId, account, externalId, rev, shape } */
function pathOf(k) {
  const dir = dirOf(k.businessId, k.account);
  if (!dir || !k.externalId || !k.rev) return null;
  return path.join(dir, `${sha1(k.externalId)}-${sha1(k.rev).slice(0, 16)}-${k.shape === 'pdf' ? 'pdf' : 'original'}`);
}

function lookup(k) {
  const p = pathOf(k);
  if (!p) return null;
  try {
    const st = fs.statSync(p);
    if (!st.isFile()) return null;
    if (Date.now() - st.mtimeMs > TTL_MS) { fs.unlinkSync(p); return null; }
    const now = new Date();
    fs.utimes(p, now, now, () => {});
    return { path: p, size: st.size };
  } catch { return null; }
}

/** 받는 길에 같이 쓴다. 고친 때를 모르면 캐시하지 않는다. */
function tee(src, k, expectedLen) {
  const finalPath = pathOf(k);
  if (!finalPath) return src;
  const born = generation;
  return driveCache.teeIntoCache(src, k.businessId, k.externalId, { finalPath, expectedLen, stillValid: () => born === generation });
}

/** 한 원본의 캐시를 걷는다. account 를 안 주면 그 워크스페이스의 모든 계정분. */
function drop(businessId, externalId, account = null) {
  generation += 1;
  const biz = Number(businessId);
  if (!Number.isInteger(biz) || biz <= 0 || !externalId) return 0;
  const head = `${sha1(externalId)}-`;
  let accounts = [];
  try { accounts = account ? [account] : fs.readdirSync(path.join(ROOT, String(biz))); } catch { return 0; }
  let n = 0;
  for (const a of accounts) {
    const dir = dirOf(biz, a);
    if (!dir) continue;
    let names = [];
    try { names = fs.readdirSync(dir); } catch { continue; }
    for (const name of names) if (name.startsWith(head)) { try { fs.unlinkSync(path.join(dir, name)); n += 1; } catch { /* 이미 없음 */ } }
  }
  return n;
}

/** 계정째(연결 끊김·계정 바꿈) 또는 워크스페이스째(account 없음) 걷는다. */
function dropAll(businessId, account = null) {
  generation += 1;
  const biz = Number(businessId);
  if (!Number.isInteger(biz) || biz <= 0) return;
  const dir = account ? dirOf(biz, account) : path.join(ROOT, String(biz));
  if (dir) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* */ } }
}

/** 한 사람의 개인 계정 캐시를 모든 워크스페이스에서. */
function dropPerson(userId) {
  let dirs = [];
  try { dirs = fs.readdirSync(ROOT); } catch { generation += 1; return; }
  for (const b of dirs) dropAll(b, `u${Number(userId)}`);
}

/** 미사용 1일 지난 것을 지운다 — driveCache 의 매시 정리가 같이 부른다. */
function sweep(now = Date.now()) {
  let n = 0;
  let bizDirs = [];
  try { bizDirs = fs.readdirSync(ROOT); } catch { return 0; }
  for (const b of bizDirs) {
    let accounts = [];
    try { accounts = fs.readdirSync(path.join(ROOT, b)); } catch { continue; }
    for (const a of accounts) {
      let names = [];
      try { names = fs.readdirSync(path.join(ROOT, b, a)); } catch { continue; }
      for (const name of names) {
        const p = path.join(ROOT, b, a, name);
        try {
          const age = now - fs.statSync(p).mtimeMs;
          if (age > (name.includes('.tmp-') ? STALE_TMP_MS : TTL_MS)) { fs.unlinkSync(p); n += 1; }
        } catch { /* 이미 없음 */ }
      }
    }
  }
  return n;
}

module.exports = { lookup, tee, drop, dropAll, dropPerson, sweep, pathOf, TTL_MS };
