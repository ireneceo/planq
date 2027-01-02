// 드라이브 «원본 연결» 가드 — 남의 원본을 지우거나 밖으로 내보내는 새 길이 조용히 생기지 않게 (2027-01-01 · docs/DRIVE_LINK_DESIGN.md §4-2)
//   ① gdrive.deleteFile 은 정해진 세 곳에서만(그 밖은 filePurge.deleteRemoteIfUnused 로) · Drive API 삭제는 gdrive.js 한 곳
//   ② 연결 행(storage_provider 'gdrive_link')을 만드는 곳은 services/driveLinkAttach 한 곳
//   ③ 연결 코드는 구글 공유 설정을 바꾸지 않는다(permissions.*) · thumbnailLink 는 어디에도 쓰지 않는다
//   ④ `storage_provider === 'gdrive'` 직접 비교는 늘리지 않는다 — 읽기는 fileOrigin.readsFromDrive, 지우기는 fileRefs.remoteKey (래칫)
const DELETE_OK = new Set(['services/filePurge.js', 'services/driveFolderCleanup.js', 'services/driveMirrorRecall.js']);

/** @param files {{ [상대경로(dev-backend 기준)]: 소스 }} */
function scan(files) {
  const bad = []; const compare = {};
  for (const [name, src] of Object.entries(files)) {
    let n = 0;
    src.split('\n').forEach((raw, i) => {
      const l = raw.trim();
      if (l.startsWith('//') || l.startsWith('*') || l.startsWith('/*')) return;
      const at = `${name}:${i + 1}`;
      if ((/\bdeleteFile\(\s*(drive|await|dr|client)\b/.test(l) || /\b(gdrive|gd)\.deleteFile\(/.test(l) || /require\('[^']*\/gdrive'\)\.deleteFile\(/.test(l)) && !/function deleteFile/.test(l) && !DELETE_OK.has(name)) bad.push(`${at} gdrive.deleteFile 직접 호출 — filePurge.deleteRemoteIfUnused 로`);
      if (/\.update\(\s*\{[^}]*storage_provider:\s*'gdrive_link'/.test(l)) bad.push(`${at} 있는 행을 원본 연결로 바꿈 — driveLink.attach 로`);
      if (/\.files\.delete\(/.test(l) && name !== 'services/gdrive.js') bad.push(`${at} Drive API 삭제 직접 호출 — services/gdrive.deleteFile 의 그물을 지나야 한다`);
      if (/thumbnailLink/.test(l)) bad.push(`${at} thumbnailLink — 구글 썸네일 주소는 권한 없이 열린다`);
      if (/^services\/driveLink/.test(name) && /permissions\.(create|update|delete)/.test(l)) bad.push(`${at} 연결은 구글 공유 설정을 바꾸지 않는다`);
      if (/storage_provider\b[^,;]{0,12}[!=]==?\s*'gdrive'/.test(l)) n += 1;
    });
    // 만드는 식(create/bulkCreate) 안에 연결 값이 있는가 — 여러 줄에 걸친다
    for (const m of src.matchAll(/\b(?:create|bulkCreate|build)\(\s*\[?\{/g)) {
      if (/storage_provider:\s*'gdrive_link'/.test(src.slice(m.index, m.index + 1600).split(/\n\s*\}\)?[;,]/)[0]) && name !== 'services/driveLinkAttach.js') bad.push(`${name} 원본 연결 행을 직접 만듦 — driveLink.attach 로`);
    }
    if (n) compare[`dev-backend/${name}`] = n;
  }
  return { bad, compare };
}

/** 대조군 — 어긴 코드를 넣으면 반드시 걸려야 한다(안 걸리면 이 가드는 초록이어도 아무것도 안 잰 것이다). */
function controlOk() {
  const r = scan({
    'routes/y.js': "await gdrive.deleteFile(d2, id);\nawait File.update({ storage_provider: 'gdrive_link' }, w);",
    'routes/x.js': "await gdrive.deleteFile(drive, id);\nawait drive.files.delete({ fileId });\nconst a = f.thumbnailLink;\nawait File.create({\n  file_name: 'a',\n  storage_provider: 'gdrive_link',\n});\nif (a.storage_provider === 'gdrive') x();",
    'services/driveLink2.js': 'await d.permissions.create({});',
  });
  return r.bad.length === 7 && r.compare['dev-backend/routes/x.js'] === 1;
}

module.exports = { scan, controlOk };
