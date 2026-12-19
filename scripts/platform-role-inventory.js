#!/usr/bin/env node
// 플랫폼 관리자 직접 비교 장부 (읽기만) — 2026-12-19 · 설계 docs/MAIL_VIEWER_LIST_DESIGN.md §6.2
//
// 첫 겹(middleware/auth.js)이 «들어가 있는 워크스페이스» 요청에서 req.user.platform_role 을 'user' 로 내리므로
// 라우트 안 직접 비교는 고치지 않아도 닫히는 쪽으로 실패한다. 이 장부는 그 줄들을 다섯으로 나눠 찍는다:
//   a  워크스페이스 주소 · «대표/멤버 또는 플랫폼 관리자» 모양        → 할 일 없음(첫 겹)
//   b  scope.isPlatformAdmin / getUserScope 로 넘김                    → 할 일 없음(둘째 겹)
//   c  requireRole · /api/admin 라우터 · 실제 역할 도우미              → 할 일 없음
//   d  항목 id 주소 안의 통과                                          → 할 일 없음(워크스페이스 번호 없음 → 닫힘)
//   e  «플랫폼 관리자만» 문(플랫폼 업무)                               → isPlatformStaff(req) 로 바꿔야 한다
//   ?  분류 못 함 — 0 이어야 한다
// 사용: node scripts/platform-role-inventory.js [--list=e|?|all]
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'dev-backend');
const DIRS = ['routes', 'services', 'middleware', 'utils'];
const RE = /platform_role\s*[!=]==?\s*['"]platform_admin['"]|isPlatformAdmin/;

// (e) 로 이미 바꾼 곳 · (e) 지만 DB 에서 읽은 사용자(요청 밖)라 첫 겹과 무관한 곳
const E_DONE = /isPlatformStaff\(/;
// 요청이 아닌 DB 사용자 행을 보는 곳 — 첫 겹이 닿지 않는다(그 자체로 플랫폼 판정)
const DB_USER = /\b(me|u|user|approver|actor)\.platform_role\b/;

function classify(file, line) {
  if (E_DONE.test(line)) return 'c';
  if (/^routes\/admin/.test(file) || /requireRole\(/.test(line)) return 'c';
  if (/middleware\/(auth|access_scope|menu_permission|workspaceAlive|maintenance)\.js$/.test(file)) return 'c';
  if (/services\/platformRole\.js$/.test(file)) return 'c';
  if (/scope\.isPlatformAdmin|getUserScope|isPlatformAdmin:\s*scope|\bscope\b/.test(line)) return 'b';
  if (/businessRole|isOwner|role\s*!==?\s*'owner'|isMember|\bbm\b|reqMember|myMember|owner_id|isWorkspaceOwner|isProjectOwner|isAuthor|isCreator|isSelf|isEventAdmin|staffRole|lv\b|menus/.test(line)) return 'a';
  if (DB_USER.test(line) && !/req\.user/.test(line)) return 'c';
  if (/isPlatformAdmin\s*[,)]|isPlatformAdmin\s*$|isPlatformAdmin\s*&&|!isPlatformAdmin|isPlatformAdmin\s*\?|isPlatformAdmin\s*\|\|/.test(line)) return 'd';
  if (/const\s+(isPlatformAdmin|isAdmin|pa)\s*=\s*req\.user/.test(line)) return 'd';
  if (/req\.user\??\.platform_role|\buser\??\.platform_role/.test(line)) return 'd';
  // 넘겨받은 값(함수 인자·기본값·전달) — 값을 만든 쪽이 이미 a~d 로 분류됐다
  if (/isPlatformAdmin/.test(line) && !/platform_role/.test(line)) return 'd';
  return '?';
}

const rows = [];
function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) { if (name !== 'node_modules') walk(full); continue; }
    if (!name.endsWith('.js')) continue;
    const rel = path.relative(ROOT, full);
    fs.readFileSync(full, 'utf8').split('\n').forEach((l, i) => {
      const t = l.trim();
      if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
      if (!RE.test(l)) return;
      rows.push({ file: rel, line: i + 1, text: t.slice(0, 160), cls: classify(rel, l) });
    });
  }
}
DIRS.forEach((d) => { const p = path.join(ROOT, d); if (fs.existsSync(p)) walk(p); });

const count = rows.reduce((m, r) => { m[r.cls] = (m[r.cls] || 0) + 1; return m; }, {});
console.log(`[platform-role-inventory] 줄 ${rows.length} · ` + ['a', 'b', 'c', 'd', 'e', '?'].map((k) => `${k}=${count[k] || 0}`).join(' '));
const want = (process.argv.find((a) => a.startsWith('--list=')) || '').split('=')[1];
if (want) rows.filter((r) => want === 'all' || r.cls === want).forEach((r) => console.log(`${r.cls} ${r.file}:${r.line}  ${r.text}`));
module.exports = { rows, count };
