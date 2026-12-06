// 유튜브 올리기 묶음 — 링크 대기(awaiting_link) 기능 영상의 완성본 mp4 + 제목·설명·태그 목록(upload-list.md)을 한 폴더에 모은다.
//   Irene 가 유튜브에 올린 뒤 «#번호 제목 → 링크» 줄을 영상 공방 [링크 여러 개 붙여 넣기]에 그대로 넣으면 발행된다.
//   쇼츠는 세로(portrait), 설명 영상은 가로(landscape) 파일을 고른다. 읽기 전용(DB 를 바꾸지 않는다).
//   사용: node scripts/video-youtube-bundle.js <출력 폴더> [--ids=17,18]
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { VideoProject, VideoVersion } = require('../models');
const { resolveVideoFile } = require('../services/video/videoUploads');

(async () => {
  const out = process.argv[2];
  if (!out) { console.error('출력 폴더를 주세요'); process.exit(1); }
  const idsArg = (process.argv.find((a) => a.startsWith('--ids=')) || '').slice(6);
  const where = { status: 'awaiting_link' };
  if (idsArg) where.id = idsArg.split(',').map(Number).filter(Boolean);
  fs.mkdirSync(out, { recursive: true });
  const rows = await VideoProject.findAll({ where, order: [['variant', 'ASC'], ['id', 'ASC']] });
  const lines = ['# 유튜브 올리기 목록', '', '올린 뒤 아래 «붙여 넣을 줄» 의 «링크» 자리에 유튜브 주소를 넣어 영상 공방 > 링크 대기 > [링크 여러 개 붙여 넣기]에 넣으세요.', ''];
  const paste = [];
  let n = 0;
  for (const p of rows) {
    const v = p.approved_version_id ? await VideoVersion.findByPk(p.approved_version_id) : null;
    const want = p.variant === 'short' ? 'portrait' : 'landscape';
    const o = v && (v.outputs || []).find((x) => x.aspect === want);
    const src = o && resolveVideoFile(o.file);
    if (!src) { console.log(`#${p.id} 파일 없음 — 건너뜀`); continue; }
    n += 1;
    const name = `${String(n).padStart(2, '0')}_${p.id}_${p.feature_key || 'video'}_${p.variant || 'video'}.mp4`;
    fs.copyFileSync(src, path.join(out, name));
    const m = p.youtube_meta || {};
    lines.push(`## ${n}. #${p.id} ${p.title}`, '', `- 파일: ${name} (${want === 'portrait' ? '세로 · 쇼츠' : '가로'} · ${Math.round(o.seconds || 0)}초)`, `- 제목: ${m.title || p.title}`, '- 설명:', '```', m.description || '(아직 없음 — 영상 공방 상세에서 [유튜브 글 만들기])', '```', `- 태그: ${(m.tags || []).join(', ')}`, '');
    paste.push(`#${p.id} ${p.title} → 링크`);
  }
  lines.push('## 붙여 넣을 줄', '', '```', ...paste, '```', '');
  fs.writeFileSync(path.join(out, 'upload-list.md'), lines.join('\n'));
  console.log(`${n}편 → ${out}`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
