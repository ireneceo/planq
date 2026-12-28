// 소개자료(PDF)에 들어갈 내용 모으기 — 손으로 적은 숫자·문구 없음 (2026-12-24 · docs/BROCHURE_DESIGN.md)
//   문구 = 빌드에 실린 locales/<언어>/landing.json(홈페이지와 같은 파일) · 요금·한도·체험일 = config/plans.js
//   최근 업데이트 = 발행된 새 소식 제목 · 연락처 = platform_settings(바닥글이 이미 공개하는 칸) · 화면 = 매일 다시 찍는 wiki-img
//   ★ 여기서 읽는 것은 전부 이미 공개된 것이다 — 워크스페이스·사용자 테이블을 읽지 않는다(내려받기는 로그인이 없다).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Op } = require('sequelize');

const LANGS = ['ko', 'en'];
const GB = 1024 * 1024 * 1024; const MB = 1024 * 1024;
const SHOT_W = 1440; const SHOT_H = 900; const SHOT_MIN_BYTES = 20 * 1024;
// 쪽에 쓰는 화면과 자를 자리(1440×900 기준) — 왼쪽 메뉴·탭 줄·오른쪽 아래 둥근 단추를 뺀다
const SHOTS = {
  dashboard: { left: 0, top: 0, width: 1440, height: 900 },
  talk: { left: 222, top: 42, width: 1218, height: 770 },
  tasks: { left: 222, top: 42, width: 800, height: 600 },
  docs: { left: 222, top: 42, width: 1218, height: 700 },
  bills: { left: 222, top: 42, width: 1218, height: 700 },
  notes: { left: 222, top: 42, width: 1218, height: 770 },
};

const num = (n) => Number(n).toLocaleString('en-US');
const size = (b) => (b >= GB ? `${b / GB}GB` : `${b / MB}MB`);
const sha = (...parts) => { const h = crypto.createHash('sha256'); parts.forEach((p) => h.update(p)); return h.digest('hex'); };

function money(v, lang) {
  if (!Number.isFinite(v)) throw new Error('요금 숫자가 없다');
  if (lang === 'ko') return `${num(Math.round(v))}원`;
  return `$${Number.isInteger(v) ? num(v) : v.toFixed(2)}`;
}

/** 자리표시 값 — 전부 config/plans.js */
function planFacts(lang, P = require('../../config/plans')) {
  const cur = lang === 'ko' ? 'KRW' : 'USD';
  const out = {};
  for (const code of ['free', 'starter', 'basic', 'pro']) {
    const p = P.PLANS[code]; const l = p.limits;
    Object.assign(out, {
      [`${code}.price`]: money(p.price_monthly[cur], lang),
      [`${code}.members`]: num(l.members_max), [`${code}.clients`]: num(l.clients_max),
      [`${code}.storage`]: size(l.storage_bytes), [`${code}.cue`]: num(l.cue_actions_monthly),
      [`${code}.qnoteHours`]: num(l.qnote_minutes_monthly / 60),
    });
  }
  // «프로젝트 무제한» 은 글자로 적혀 있다 — 한도가 생기면 문구를 고칠 때까지 만들지 않는다
  if (P.PLANS.basic.limits.projects_max !== Infinity || P.PLANS.pro.limits.projects_max !== Infinity) throw new Error('Basic·Pro 프로젝트 한도가 생겼다 — brochure.pages.p12 문구를 고칠 것');
  out['free.projects'] = num(P.PLANS.free.limits.projects_max);
  out['basic.perSeat'] = money(P.PLANS.basic.price_monthly[cur] / P.PLANS.basic.limits.members_max, lang);
  out['trial.team'] = num(P.TRIAL_DAYS_BY_PLAN.basic);
  for (const c of ['basic', 'pro']) out[`addon.member.${c}`] = money(P.addonUnitPrice(P.ADDONS.member, c, cur), lang);   // «더 큰 팀» 줄 — 요금제마다 다르다
  out['addon.memberStarter'] = money(P.addonUnitPrice(P.ADDONS.member, 'starter', cur), lang);
  out['starter.maxMembers'] = num(P.PLANS.starter.limits.members_max + P.addonMaxUnits(P.ADDONS.member, 'starter'));
  return out;
}

// 새 소식 가운데 처음 보는 사람에게 뜻이 없는 것 — 고침·보안·플랫폼 운영
const NEWS_SKIP = /그 밖의|안정성|오류|버그|바로잡|sns|플랫폼|관리자/i;
async function recentNews(lang, HelpArticle = require('../../models/HelpArticle')) {
  const rows = await HelpArticle.findAll({   // routes/whats_new.js UPDATES_WHERE 와 같은 조건 + 로그인 없이 공개된 글만
    where: { blog_category: 'updates', is_published: true, visibility: 'public', blog_published_at: { [Op.ne]: null } },
    attributes: ['blog_published_at', 'body_ko', 'body_en'], order: [['blog_published_at', 'DESC']], limit: 4,
  });
  const heads = (body, l) => {
    let a = body; if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = []; } }
    return (Array.isArray(a) ? a : []).filter((b) => b && b.type === 'heading').map((b) => String(b[`text_${l}`] || '').trim());
  };
  const out = [];
  for (const r of rows) {
    const ko = heads(r.body_ko, 'ko'); const mine = lang === 'ko' ? ko : heads(r.body_en, 'en');
    // 거르는 판정은 늘 한국어 제목으로(두 언어가 같은 항목을 고르게) — 한 배포에서 최대 2개
    let n = 0;
    ko.forEach((t, i) => {
      const title = mine[i];
      if (!t || !title || NEWS_SKIP.test(t) || n >= 2 || out.length >= 3) return;
      n++; out.push({ title: title.length > 60 ? `${title.slice(0, 59).trim()}…` : title, date: new Date(r.blog_published_at).toISOString().slice(0, 10) });
    });
  }
  return out.length >= 2 ? out : [];
}

async function contact(PlatformSetting = require('../../models').PlatformSetting) {
  const r = await PlatformSetting.findOne({ order: [['id', 'ASC']], attributes: ['company_email', 'support_email', 'company_phone'] });
  return { email: (r && (r.company_email || r.support_email)) || null, phone: (r && r.company_phone) || null };
}

/** 화면 그림 — 깨진 날(없음·크기 다름·너무 작음)이면 던진다 → 옛 PDF 가 남는다 */
async function loadShots(lang, frontDir) {
  const sharp = require('sharp');
  const out = {};
  for (const [key, box] of Object.entries(SHOTS)) {
    const buf = fs.readFileSync(path.join(frontDir, 'wiki-img', `shot-${key}-${lang}.webp`));
    const meta = await sharp(buf).metadata();
    if (meta.width !== SHOT_W || meta.height !== SHOT_H || buf.length < SHOT_MIN_BYTES) throw new Error(`화면 그림이 이상하다: shot-${key}-${lang} ${meta.width}x${meta.height} ${buf.length}B`);
    out[key] = await sharp(buf).extract(box).jpeg({ quality: 86, chromaSubsampling: '4:4:4' }).toBuffer();
  }
  return out;
}

const svgUri = (file) => `data:image/svg+xml;base64,${fs.readFileSync(file).toString('base64')}`;

/** 한 언어에 필요한 것 전부. 필수 재료가 없으면 던진다. */
async function collect(lang, { frontDir = require('../seoArtifacts').frontendDir(), plans, news, contactInfo } = {}) {
  if (!LANGS.includes(lang)) throw new Error('lang');
  const landing = JSON.parse(fs.readFileSync(path.join(frontDir, 'locales', lang, 'landing.json'), 'utf8'));
  const shots = await loadShots(lang, frontDir);
  let qr = null;
  try { qr = svgUri(path.join(__dirname, 'assets', `qr-${lang}.svg`)); } catch { qr = null; }
  const logos = { color: svgUri(path.join(frontDir, 'planQ_color.svg')), white: svgUri(path.join(frontDir, 'planQ_white_new.svg')) };
  return {
    lang, landing, facts: planFacts(lang, plans), shots, qr, logos,
    news: news || await recentNews(lang), contact: contactInfo || await contact(),
    imageHash: sha(...Object.values(shots), logos.color, logos.white),
  };
}

module.exports = { LANGS, collect, planFacts, money, recentNews, sha };
