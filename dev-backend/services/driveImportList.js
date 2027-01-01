// 회사 Drive «가져올 수 있는 파일» 목록 — PlanQ 가 스스로 올려 둔 사본을 뺀다 (2026-12-26, Fable 원인 판정)
//
// Irene 폰 화면에 모르는 0KB 파일이 줄지어 보였다. drive.file 로 보이는 것은 «구글 계정 × 앱» 단위라, 같은 구글 계정을
//   여러 워크스페이스(개발·운영 포함)에 연결하면 서로의 사본이 보인다. 실측 559개 중 558개가 그 사본이었다.
// ★ 판정 = 부모가 «보이는 폴더» 인 파일. drive.file 에서 보이는 폴더는 PlanQ 가 만든 폴더뿐이다(+ 저장 위치로 지정한 루트).
//   남는 것 = 사용자가 전에 Drive 에서 골라 연 파일. 읽기만 한다 — Drive 의 파일은 하나도 건드리지 않는다.
const gdrive = require('./gdrive');

const TTL_MS = 60 * 1000;
const FOLDER_PAGES = 20;     // 1000개씩
const WANT = 50;             // 한 번에 채울 줄 수
const FILE_PAGES = 4;        // 1000개씩 — 전부 사본인 Drive 에서 끝없이 넘기지 않는다(100개씩은 3~5초 걸렸다)
const cache = new Map();     // key → { at, ids }

async function planqFolderIds(drive, key, now = Date.now()) {
  const hit = key && cache.get(key);
  if (hit && now - hit.at < TTL_MS) return hit.ids;
  const ids = new Set();
  let pageToken;
  for (let i = 0; i < FOLDER_PAGES; i += 1) {
    const r = await drive.files.list({
      q: "trashed=false and mimeType='application/vnd.google-apps.folder'",
      fields: 'nextPageToken, files(id)', pageSize: 1000, pageToken,
      supportsAllDrives: true, includeItemsFromAllDrives: true,
    }, { timeout: 10000 });
    for (const f of r.data.files || []) ids.add(f.id);
    pageToken = r.data.nextPageToken;
    if (!pageToken) break;
  }
  if (key) {
    if (cache.size > 500) cache.clear();
    cache.set(key, { at: now, ids });
  }
  return ids;
}

/**
 * @param token 워크스페이스 Drive 연결 행(BusinessCloudToken)
 * @param opts.usable 일반 팀원이면 services/driveAccess 의 술어 — PlanQ 에서 못 보는 파일은 이름도 내지 않는다. null = 전체.
 */
async function listImportable(drive, token, { q, pageToken, usable = null } = {}) {
  const page = (t) => gdrive.listDriveFiles(drive, { q, pageToken: t, pageSize: 1000 });
  // 첫 쪽은 폴더 목록과 같이 받는다
  const [ids, first] = await Promise.all([planqFolderIds(drive, token && token.id ? `t${token.id}` : null), page(pageToken)]);
  const root = token && token.root_folder_id;
  const ours = (f) => (f.parents || []).some((p) => ids.has(p) || p === root);
  const files = [];
  let next = null;
  for (let i = 0; i < FILE_PAGES; i += 1) {
    const out = i === 0 ? first : await page(next);
    // 폴더 자체는 가져올 수 없다 — PlanQ 폴더가 목록에 줄로 서지 않게 같이 뺀다
    const rest = out.files.filter((f) => !ours(f) && f.mime_type !== 'application/vnd.google-apps.folder');
    const ok = usable ? await usable(rest.map((f) => f.id)) : null;
    for (const f of rest) {
      if (ok && !ok.has(f.id)) continue;
      const { parents, ...row } = f;
      files.push(row);
    }
    next = out.next_page_token;
    if (!next || files.length >= WANT) break;
  }
  return { files, next_page_token: next || null };
}

module.exports = { listImportable, _cache: cache };
