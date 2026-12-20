// OpenAI(ChatGPT 광고) 측정 픽셀 칸 — 멱등 (2026-12-20 · docs/marketing/AD_MEASUREMENT_DESIGN.md §7 B1 · services/openaiPixel.js).
//
//   (기본)          platform_settings.openai_pixel_id · openai_pixel_notice_at 칸을 만든다 + **칸을 이번에 만들었을 때만** Irene 가 준 Pixel ID 를 넣는다.
//                   ★ 배포마다 돈다 — «비어 있으면 넣기» 로 두면 관리자가 ID 를 비워 끈 픽셀을 다음 배포가 다시 켠다(Fable 2차 FAIL B-1).
//                   ★ sync-database **앞**·PM2 reload 전 — 모델이 두 칸을 선언하므로 없으면 플랫폼 설정 조회가 500.
//   --start-notice  처리방침 공지 시작 시각을 **비어 있을 때만** 지금으로 적는다(배포 post_restart — 새 처리방침 화면이 뜬 뒤).
//                   이 시각 + 7일(한국 날짜 0시)부터 픽셀이 켜진다. 이미 있으면 아무것도 안 한다(다시 배포해도 날짜가 밀리거나 당겨지지 않는다).
//   롤백: 코드만 — 칸은 남겨도 무해. 픽셀을 끄려면 관리자 > 랜딩 방문 > 광고 측정 관리 > 픽셀에서 ID 를 비운다.
//   ★ 이 배포를 되돌리면(처리방침 화면이 내려가면) 공지 시작도 지운다 — 안 지우면 공지가 안 보이는 동안에도 7일이 흐른다:
//     UPDATE platform_settings SET openai_pixel_notice_at = NULL;   (다시 배포하면 post_restart 가 새로 적는다)
require('dotenv').config();
const { sequelize } = require('../config/database');

// Irene 2026-12-20 — ChatGPT Ads Manager «planq.kr» 데이터 소스의 Pixel ID(공개 값 — 페이지 소스에 실린다).
const IRENE_PIXEL_ID = '4BWGHA9fScFgCAud6MoDMj';
const START = process.argv.includes('--start-notice');

(async () => {
  try {
    const [cols] = await sequelize.query("SHOW COLUMNS FROM platform_settings LIKE 'openai_pixel_%'");
    const have = new Set(cols.map((c) => c.Field));
    const created = !have.has('openai_pixel_id');
    if (created) await sequelize.query('ALTER TABLE platform_settings ADD COLUMN openai_pixel_id VARCHAR(40) NULL');
    if (!have.has('openai_pixel_notice_at')) await sequelize.query('ALTER TABLE platform_settings ADD COLUMN openai_pixel_notice_at DATETIME NULL');
    const [rows] = await sequelize.query('SELECT id, openai_pixel_id, openai_pixel_notice_at FROM platform_settings ORDER BY id LIMIT 1');
    if (!rows.length) { console.log('[migrate-openai-pixel] platform_settings 행 없음 — 칸만 만듦'); process.exit(0); }
    const row = rows[0];
    let seeded = false;
    if (created && !row.openai_pixel_id) {
      await sequelize.query('UPDATE platform_settings SET openai_pixel_id = ? WHERE id = ? AND openai_pixel_id IS NULL', { replacements: [IRENE_PIXEL_ID, row.id] });
      seeded = true;
    }
    let started = false;
    if (START && !row.openai_pixel_notice_at) {
      await sequelize.query('UPDATE platform_settings SET openai_pixel_notice_at = NOW() WHERE id = ? AND openai_pixel_notice_at IS NULL', { replacements: [row.id] });
      started = true;
    }
    const [after] = await sequelize.query('SELECT openai_pixel_id, openai_pixel_notice_at FROM platform_settings WHERE id = ?', { replacements: [row.id] });
    const { pixelState } = require('../services/openaiPixel');
    const s = pixelState(after[0]);
    if (START && !after[0].openai_pixel_notice_at) { console.error('[migrate-openai-pixel] 공지 시작 시각이 적히지 않음'); process.exit(1); }
    // ID 가 비어 있으면 눈에 띄게 — 관리자가 일부러 비웠거나(정상), 칸 만든 뒤 시드 전에 죽은 경우(관리자 화면에서 넣는다) (Fable 3차 비차단 2)
    if (!after[0].openai_pixel_id) console.warn('[migrate-openai-pixel] ⚠️ Pixel ID 비어 있음 — 픽셀 꺼짐. 켜려면 관리자 > 랜딩 방문 > 광고 측정 관리 > 픽셀에서 ID 입력');
    console.log(`[migrate-openai-pixel] OK 칸 2개 · ID ${seeded ? '넣음' : '그대로'} · 공지 시작 ${started ? '지금으로 적음' : (after[0].openai_pixel_notice_at ? '이미 있음' : '아직(--start-notice 때)')} · 시행일 ${s.effective || '-'} · 상태 ${s.status}`);
    await sequelize.close();
    process.exit(0);
  } catch (e) { console.error('[migrate-openai-pixel] 실패:', e.message); process.exit(1); }
})();
