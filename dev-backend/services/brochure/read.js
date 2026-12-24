// 소개자료 PDF 읽기 — 공개 내려받기(routes/platform_public.js)가 쓰는 것은 이 파일뿐이다. 만들지도, DB 를 읽지도 않는다.
const fs = require('fs');
const path = require('path');

const dir = () => process.env.BROCHURE_DIR || path.join(__dirname, '..', '..', 'generated', 'brochure');
const FILES = Object.freeze({ ko: 'brochure-ko.pdf', en: 'brochure-en.pdf' });   // 주소의 언어는 이 표로만 바뀐다(입력으로 경로를 짓지 않는다)
const has = (lang) => Object.prototype.hasOwnProperty.call(FILES, lang);
const fileOf = (lang) => path.join(dir(), FILES[lang]);
function readManifest() { try { return JSON.parse(fs.readFileSync(path.join(dir(), 'manifest.json'), 'utf8')) || {}; } catch { return {}; } }

/** 공개해도 되는 칸만 — 실패 까닭·경로는 내보내지 않는다 */
function publicInfo(lang) {
  const m = readManifest()[lang];
  if (!m || !m.version || !fs.existsSync(fileOf(lang))) return { available: false };
  return { available: true, updated_at: m.updated_at, pages: m.pages, bytes: m.bytes, version: m.version };
}
function downloadName(lang, updatedAt) {
  const ym = String(updatedAt).slice(0, 7);
  return lang === 'ko' ? { utf8: `PlanQ_소개자료_${ym}.pdf`, ascii: `PlanQ_brochure_${ym}.pdf` } : { utf8: `PlanQ_Overview_${ym}.pdf`, ascii: `PlanQ_Overview_${ym}.pdf` };
}
module.exports = { dir, has, fileOf, readManifest, publicInfo, downloadName };
