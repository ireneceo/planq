// 2026-12-15 외부 로그인 «새 계정 만들기 전 확인» (routes/oauth/pending.js · Fable 설계 판정 D1) — 멱등.
//
//   ephemeral_tokens.kind ENUM 끝에 oauth_pending_signup append — 아무 계정과도 안 맞는 구글·애플 로그인을 15분 맡아 두는 1회용 토큰.
//
//   ★ 코드보다 먼저(배포 슬롯 — PM2 reload 앞). 없으면 로그인 화면의 미가입 구글·애플 로그인이 500 으로 떨어진다.
//   롤백: 코드 revert 만. ENUM 값 잔존은 무해.
//
//   사용: node scripts/migrate-oauth-pending.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');
const { appendEnum } = require('./lib/enumAppend');

const DRY = process.argv.includes('--dry');
const TAG = 'migrate-oauth-pending';

(async () => {
  try {
    await appendEnum(sequelize, { table: 'ephemeral_tokens', column: 'kind', value: 'oauth_pending_signup' }, { dry: DRY, tag: TAG });
    process.exit(0);
  } catch (e) {
    console.error(`[${TAG}] 실패:`, e.message);
    process.exit(1);
  }
})();
