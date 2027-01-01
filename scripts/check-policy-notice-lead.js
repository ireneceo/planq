#!/usr/bin/env node
// 약관·처리방침 개정 공지 «시행 7일 전» 지키기 — 배포 사전 점검 (2026-12-14, Fable 완료 검증 차단 4 · docs/ADMIN_USAGE_ANALYTICS_DESIGN.md).
//
// 처리방침 제10조는 «시행 7일 전 서비스 공지» 를 약속한다. 공지 띠(dev-frontend/src/config/policyNotices.ts)는 배포와 함께 뜨므로
// **새 공지가 처음 운영에 나가는 배포**가 시행일 7일 전보다 늦으면 약속이 깨진다. 날짜를 지켜 줄 사람은 없다 — 여기서 막는다.
//   · 이미 운영에 나간 공지(직전 배포 커밋의 policyNotices.ts 에 같은 id)는 다시 보지 않는다(뒤 배포는 막지 않는다).
//   · 시행일이 지난 공지는 보지 않는다.
//   · 막히면: 시행일을 미룬다 — policyNotices.ts effective · 그 문서 화면 effectiveDate · legal.json 변경 이력 · common.json 띠 문구
//     (+ 처리방침 1.9 면 dev-backend/config/homeTry.json openAt)
//     (+ 처리방침 1.6 이면 dev-backend/config/usageMenus.js MENU_TRACKING_FROM).
//
// 사용: node scripts/check-policy-notice-lead.js <검사할 루트> [직전 배포 커밋] [git 저장소]
//   배포 사본($SNAP)은 git archive 라 저장소가 아니다 — 직전 커밋 조회는 세 번째 인자(작업 저장소)에서 한다(Fable 재확인 차단).
//   직전 커밋을 줬는데 조회가 안 되면 조용히 «전부 새 공지» 로 넘기지 않고 멈춘다.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const LEAD_DAYS = 7;
const root = process.argv[2] || path.join(__dirname, '..');
const prev = (process.argv[3] || '').trim();
const repo = process.argv[4] || root;
const REL = 'dev-frontend/src/config/policyNotices.ts';

function notices(src) {
  return [...src.matchAll(/\{\s*id:\s*'([^']+)'[^}]*effective:\s*'(\d{4}-\d{2}-\d{2})'/g)].map((m) => ({ id: m[1], effective: m[2] }));
}

const now = notices(fs.readFileSync(path.join(root, REL), 'utf8'));
if (!now.length) { console.log('[policy-lead] FAIL 공지 목록을 못 읽음(형식 바뀜?)'); process.exit(1); }
let shipped = new Set();
const git = (args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
if (/^[0-9a-f]{7,40}$/.test(prev)) {
  try { git(['cat-file', '-e', `${prev}^{commit}`]); } catch {
    console.log(`[policy-lead] FAIL 직전 배포 커밋 ${prev} 을 ${repo} 에서 못 찾음 — 이미 나간 공지를 가를 수 없다(저장소 인자 확인)`);
    process.exit(1);
  }
  let old = '';
  try { old = git(['show', `${prev}:${REL}`]); } catch { /* 그 커밋에 파일이 없음 = 전부 새 공지 */ }
  shipped = new Set(notices(old).map((n) => n.id));
} else if (prev) console.log(`[policy-lead] 직전 배포 커밋 값이 이상함(${prev}) — 전부 새 공지로 본다`);
else console.log('[policy-lead] 직전 배포 기록 없음 — 전부 새 공지로 본다');
// 오늘 = 한국 날짜(공지 띠는 보는 사람 시간 다음 날 0시에 꺼지지만, 약속은 한국 서비스 기준으로 센다)
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
let bad = 0;
for (const n of now) {
  if (n.effective < today) continue;
  if (shipped.has(n.id)) { console.log(`[policy-lead] ${n.id} 이미 운영에 나감 — 건너뜀`); continue; }
  const lead = daysBetween(today, n.effective);
  if (lead < LEAD_DAYS) {
    console.log(`[policy-lead] FAIL ${n.id} 시행 ${n.effective} — 오늘(${today}) 처음 나가면 공지 ${lead}일(< ${LEAD_DAYS}). 시행일을 미뤄라`);
    bad += 1;
  } else console.log(`[policy-lead] OK ${n.id} 시행 ${n.effective} — 공지 ${lead}일`);
}
// 보관기간이 지난 것을 지우기 시작하는 날은 처리방침 1.10 시행 전일 수 없다
const KEEP = path.join(root, 'dev-backend/config/privacyRetention.js');
if (fs.existsSync(KEEP)) {
  const from = (fs.readFileSync(KEEP, 'utf8').match(/FROM:\s*'(\d{4}-\d\d-\d\d)'/) || [])[1];
  const eff = now.find((n) => n.id === 'privacy_1_10')?.effective;
  if (!(from && eff && from >= eff)) { console.log(`[policy-lead] FAIL 보관기간 삭제 시작(${from || '없음'})이 처리방침 1.10 시행(${eff || '공지 없음'})보다 이르다`); bad += 1; }
}
// 홈 «직접 눌러 보는 칸» 은 처리방침 1.9 시행 전에 열리면 안 된다 — 시행일만 미루고 여는 시각을 잊는 것을 막는다(docs/HOME_TRY_DESIGN.md)
const TRY = path.join(root, 'dev-backend/config/homeTry.json');
if (fs.existsSync(TRY)) {
  const { openAt } = JSON.parse(fs.readFileSync(TRY, 'utf8'));
  const eff = now.find((n) => n.id === 'privacy_1_9')?.effective;
  if (openAt && !(eff && Date.parse(openAt) >= Date.parse(`${eff}T00:00:00+09:00`))) { console.log(`[policy-lead] FAIL 홈 눌러 보는 칸 openAt ${openAt} 이 처리방침 1.9 시행(${eff || '공지 없음'})보다 이르다`); bad += 1; }
}
process.exit(bad ? 1 : 0);
