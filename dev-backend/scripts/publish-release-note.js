#!/usr/bin/env node
// 릴리즈 노트 발행 — 버전 업 시 새소식 글을 만들거나 갱신한다 (2026-08-25).
//
// 왜: 배포할 때마다 릴리즈 노트를 손으로 옮겨 적는 것은 반복 작업이고, 그러다 보면 안 쓰게 된다.
//   ("고객에게 어떻게 버전 올린 걸 알려?" — Irene). /배포 의 버전 업 단계에서 이 스크립트를 부른다.
//
// 입력: JSON 파일 (docs/release-notes/v<버전>.json)
//   { "version": "1.48.4", "date": "2026-08-25",
//     "items": [ { "ko": {"title": "...", "body": "..."}, "en": {"title": "...", "body": "..."} } ] }
//
// 동작:
//   - slug `update-<버전>` 으로 upsert (같은 버전을 두 번 발행해도 글이 하나)
//   - 기본은 **미발행**. --publish 를 주면 발행 상태로 만든다(사용자가 "버전 올려" 라고 한 순간).
//   - 본문은 help_articles 의 블록 배열(ko/en) 형식으로 만든다 — 위키·새소식이 같은 형식을 쓴다.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { HelpArticle } = require('../models');

const UPDATES_CATEGORY_SLUG = 'updates';

/** 릴리즈 노트 한 줄 요약 — spec.summary 우선, 없으면 항목 제목을 이어 붙인다. */
function summaryFrom(spec, lang) {
  const given = spec.summary && (spec.summary[lang] || (typeof spec.summary === 'string' ? spec.summary : null));
  if (typeof given === 'string' && given.trim()) return given.trim().slice(0, 300);
  const titles = (spec.items || [])
    .map((it) => {
      const v = it && (it[lang] !== undefined ? it[lang] : it);
      if (typeof v === 'string') return v;
      return (v && (v.title || v.heading)) || '';
    })
    .filter(Boolean).slice(0, 3);
  if (titles.length === 0) {
    return lang === 'ko' ? `PlanQ v${spec.version} 업데이트` : `PlanQ v${spec.version} update`;
  }
  return titles.join(' · ').slice(0, 300);
}

function blocksFrom(items, lang) {
  const blocks = [];
  for (const it of items) {
    const v = it[lang] || it.ko;
    if (!v) continue;
    // ★ 블록 글자는 `text_<언어>` 다(도움말 블록과 같은 모양). 2026-09-26 전까지 `text` 로 써서
    //   화면 세 곳이 빈 글을 그렸다(#432). 옛 행은 화면이 `text` 도 읽어 그대로 둔다.
    const key = `text_${lang}`;
    if (v.title) blocks.push({ type: 'heading', [key]: v.title });
    if (v.body) blocks.push({ type: 'text', [key]: v.body });
  }
  return blocks;
}

(async () => {
  const fileArg = process.argv.find((a) => a.endsWith('.json'));
  if (!fileArg) {
    console.error('사용법: node scripts/publish-release-note.js docs/release-notes/v1.48.4.json [--publish]');
    process.exit(1);
  }
  const publish = process.argv.includes('--publish');
  const abs = path.isAbsolute(fileArg) ? fileArg : path.join(process.cwd(), fileArg);
  const spec = JSON.parse(fs.readFileSync(abs, 'utf8'));
  if (!spec.version || !Array.isArray(spec.items) || spec.items.length === 0) {
    console.error('version 과 items 가 필요합니다.'); process.exit(1);
  }

  const { sequelize } = require('../config/database');
  const [[cat]] = await sequelize.query(
    'SELECT id FROM help_categories WHERE slug = ? LIMIT 1', { replacements: [UPDATES_CATEGORY_SLUG] },
  );
  if (!cat) { console.error(`'${UPDATES_CATEGORY_SLUG}' 카테고리가 없습니다. seed-wiki-content.js 를 먼저 실행하세요.`); process.exit(1); }

  const slug = `update-${String(spec.version).replace(/\./g, '-')}`;
  const payload = {
    category_id: cat.id,
    slug,
    title_ko: `PlanQ 업데이트 v${spec.version}`,
    title_en: `PlanQ Update v${spec.version}`,
    body_ko: blocksFrom(spec.items, 'ko'),
    body_en: blocksFrom(spec.items, 'en'),
    // ★ 2026-08-25 — 요약을 안 채워서 **이 경로로 낸 릴리즈 노트가 매번 위키 게이트를 막았다.**
    //   게이트(scripts/wiki-coverage-check.js)는 blog 발행글에 summary_en 을 요구한다.
    //   spec.summary 가 있으면 그것을, 없으면 항목 제목들로 만든다 — 빈 칸으로 두지 않는다.
    summary_ko: summaryFrom(spec, 'ko'),
    summary_en: summaryFrom(spec, 'en'),
    visibility: 'public',
    is_published: publish,
    blog_category: 'updates',
    blog_published_at: publish ? (spec.date ? new Date(spec.date) : new Date()) : null,
  };

  // 영어 글에 한국어 메뉴 이름이 섞이면 영어 검색·AI 답에 한국어가 실린다(2026-12-21 SEO 점검 — 운영 영어 업데이트 글 5개).
  //   막지는 않는다(배포를 세우지 않게) — 영어 화면 이름(locales/en)으로 바꾸라고 크게 알린다. 한국어 그 자체를 예로 든 곳은 그대로 둬도 된다.
  const hangulEn = JSON.stringify([payload.body_en, payload.summary_en]).match(/[가-힣][^"“”«»\]]{0,24}/g);
  if (hangulEn) console.warn(`⚠ 영어 본문에 한국어 ${hangulEn.length}곳 — 영어 화면 이름으로 바꿀 것: ${hangulEn.slice(0, 6).join(' / ')}`);

  const existing = await HelpArticle.findOne({ where: { slug } });
  if (existing) {
    await existing.update(payload);
    console.log(`갱신: ${slug} (${publish ? '발행' : '미발행'})`);
  } else {
    await HelpArticle.create(payload);
    console.log(`생성: ${slug} (${publish ? '발행' : '미발행'})`);
  }
  console.log(`  ko: ${payload.title_ko} · 블록 ${payload.body_ko.length}개`);
  console.log(`  en: ${payload.title_en} · 블록 ${payload.body_en.length}개`);
  console.log(`  주소: /insights/${slug}`);
  // ★ 2027-01-02 — 검색용 페이지를 여기서 바로 만든다. 배포는 검색용 페이지를 만든 **뒤에** 새 소식을 내고, 운영 nginx 는
  //   파일 없는 글 주소에 404 를 준다(scripts/apply-nginx-missing-page.sh) → 안 만들면 방금 낸 글이 자정까지 404 다.
  //   글은 이미 나갔으므로 실패해도 종료 코드는 0 — 자정·다음 시작 때 다시 만든다.
  try {
    const r = await require('../services/seoArtifacts').generateSeoArtifacts({ log: null });
    if (r.ok) console.log('  검색용 페이지 갱신됨'); else console.warn(`  ⚠ 검색용 페이지 못 만듦: ${r.reason}`);
  } catch (e) { console.warn(`  ⚠ 검색용 페이지 못 만듦: ${e.message}`); }
  process.exit(0);
})().catch((e) => { console.error('오류:', e.message); process.exit(1); });
