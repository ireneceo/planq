#!/usr/bin/env node
// set-app-download-url — 데스크탑 앱 «받기» 주소(platform_settings.app_mac_url · app_windows_url)를 운영에서 바꾼다 (2026-12-21).
//   관리자 설정 화면 PUT /api/admin/platform-settings 와 같은 칸·같은 감사(action platform_settings.update).
//   맥 앱 주소가 들어가는 순간 /app «맥 앱 받기» 와 맥 브라우저 안내 카드(D68)가 켜진다 — 그래서 주소를 넣기 전에 파일이 정말 받아지는지 본다.
//
//   node scripts/set-app-download-url.js --mac https://planq.kr/desktop/PlanQ-1.2.1-mac-universal.dmg          # 시험(기본) — 바뀔 값만 출력
//   node scripts/set-app-download-url.js --mac <주소> --apply                                                 # 저장 + 감사
//   (--windows <주소> 도 같다 · 빈 값 "" 은 지우기 = 받기 버튼 숨김)
//
//   지키는 것: https://planq.kr/desktop/ 아래 설치 파일(.dmg·.exe)만 · 주소가 200 이고 HTML 이 아님(nginx 가 없으면 SPA 가 index.html 을 200 으로 준다) · 같은 값이면 아무것도 안 함.
require('dotenv').config();

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
// 값 자리에 다음 옵션(--apply 등)이 오면 빈 값(= 지우기)으로 본다
const pick = (k) => { const i = args.indexOf(k); if (i < 0) return undefined; const v = args[i + 1]; return v === undefined || v.startsWith('--') ? '' : v; };
const want = { app_mac_url: pick('--mac'), app_windows_url: pick('--windows') };
const fields = Object.keys(want).filter((k) => want[k] !== undefined);
if (!fields.length) { console.error('사용: node scripts/set-app-download-url.js --mac <주소> [--windows <주소>] [--apply]'); process.exit(2); }

const ALLOWED = /^https:\/\/planq\.kr\/desktop\/[A-Za-z0-9._-]+\.(dmg|exe)$/;

async function reachable(url) {
  const r = await fetch(url, { method: 'HEAD', redirect: 'manual' });
  const type = r.headers.get('content-type') || '';
  const len = Number(r.headers.get('content-length') || 0);
  return { ok: r.status === 200 && !/text\/html/i.test(type) && len > 1024 * 1024, status: r.status, type, len };
}

(async () => {
  for (const k of fields) {
    const v = String(want[k]).trim();
    want[k] = v || null;
    if (v && !ALLOWED.test(v)) { console.error(`✗ ${k}: https://planq.kr/desktop/<설치 파일> 주소만 넣는다 — «${v}»`); process.exit(3); }
    if (v) {
      const r = await reachable(v);
      console.log(`  ${k} 확인: ${r.status} · ${r.type || '-'} · ${(r.len / 1048576).toFixed(1)}MB`);
      if (!r.ok) { console.error(`✗ ${k}: 주소에서 설치 파일이 받아지지 않는다(먼저 desktop/scripts/publish.sh)`); process.exit(4); }
    }
  }
  const { PlatformSetting } = require('../models');
  const row = await PlatformSetting.findOne({ order: [['id', 'ASC']] });
  if (!row) { console.error('✗ platform_settings 행이 없다'); process.exit(5); }
  const updates = {}; const old = {};
  for (const k of fields) if ((row[k] || null) !== want[k]) { updates[k] = want[k]; old[k] = row[k] || null; }
  if (!Object.keys(updates).length) { console.log('= 이미 같은 값 — 바꿀 것 없음'); process.exit(0); }
  for (const k of Object.keys(updates)) console.log(`  ${k}: ${old[k] || '(없음)'} → ${updates[k] || '(없음)'}`);
  if (!APPLY) { console.log('(시험 — 저장하지 않았다. --apply 로 저장)'); process.exit(0); }
  await row.update(updates);
  // 감사는 공용 writeAudit 한 곳으로 — 보관 스탬프(retain_until)를 그 함수가 붙인다.
  //   AuditLog.create 를 직접 부르면 빠진다(2026-12-21 첫 실행 2줄이 health [retention] 에 걸려 배포가 멈췄다).
  const { writeAudit } = require('../services/auditService');
  await writeAudit({
    userId: null, businessId: null, action: 'platform_settings.update', targetType: 'platform_setting', targetId: row.id,
    oldValue: old, newValue: { ...updates, via: 'scripts/set-app-download-url.js' },
  });
  const fresh = await PlatformSetting.findByPk(row.id);
  const okAll = Object.keys(updates).every((k) => (fresh[k] || null) === updates[k]);
  console.log(okAll ? '✓ 저장됨 · 감사 1줄' : '✗ 다시 읽은 값이 다르다');
  process.exit(okAll ? 0 : 1);
})().catch((e) => { console.error('✗', e.message); process.exit(1); });
