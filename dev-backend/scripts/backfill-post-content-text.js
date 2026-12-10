#!/usr/bin/env node
// 문서 검색 글자(posts.content_text) 다시 채우기 — 2026-12-10 상한 5,000 → 100,000 (클로드 피드백 ②).
//
//   예전에 5,000자에서 잘린 행만 원본(content_json)에서 같은 함수(routes/posts.extractText)로 다시 뽑는다.
//   원본·제목·수정 시각은 건드리지 않는다(silent). 몇 번 돌려도 같다 — 이미 다시 뽑은 행은 길이가 달라 건너뛴다.
//   되돌리기도 같은 함수(상한을 되돌리고 다시 실행)라 잃는 것이 없다.
//
//   사용:
//     node scripts/backfill-post-content-text.js            # 미리보기(몇 건·얼마나 길어지는지)
//     node scripts/backfill-post-content-text.js --apply
//
//   ★ 운영은 배포 슬롯이 --apply 로 돌린다(scripts/deploy-planq.sh).
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { Op, where, fn, col } = require('sequelize');
const { sequelize } = require('../config/database');
const { Post } = require('../models');
const { extractText } = require('../routes/posts');

const APPLY = process.argv.includes('--apply');
const OLD_CAP = 5000;

async function main() {
  // 옛 상한에 딱 걸린 행만 — 짧은 문서는 그대로 맞다
  const rows = await Post.findAll({
    where: { [Op.and]: [where(fn('CHAR_LENGTH', col('content_text')), OLD_CAP), { content_json: { [Op.ne]: null } }] },
    attributes: ['id', 'business_id', 'content_json', 'content_text'],
    paranoid: false,   // 휴지통 문서도 — 되살리면 검색에 다시 나온다
  });
  let changed = 0;
  for (const p of rows) {
    const next = extractText(p.content_json);
    if (next === p.content_text || next.length <= OLD_CAP) continue;
    changed += 1;
    console.log(`[backfill-post-text] post ${p.id} (ws ${p.business_id}) ${p.content_text.length} → ${next.length}`);
    if (APPLY) await Post.update({ content_text: next }, { where: { id: p.id }, silent: true, hooks: false, paranoid: false });
  }
  console.log(`[backfill-post-text] ${APPLY ? 'applied' : 'dry-run'} — 후보 ${rows.length} · 바뀜 ${changed}`);
}

main().then(() => sequelize.close()).then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
