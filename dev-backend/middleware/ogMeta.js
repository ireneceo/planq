// middleware/ogMeta.js
//
// SNS 공유 봇 (Facebook / Kakao / Slack / Twitter / LinkedIn / Discord 등) 감지 시
// 페이지별 OG meta 가 채워진 HTML 응답. 일반 사용자는 React SPA 정상 노출.
//
// 정책:
//   - /public/posts/:token        — 해당 Post 의 title/summary/og_image (post.share_token 기반)
//   - /sign/:token                — 해당 서명 문서의 title/og_image
//   - 그 외 모든 경로            — platform_settings 의 seo_* / og_image_url (기본값)
//
// OG title 형식: "PlanQ — {page_title}" (사용자 요구)
//
// platform_settings 5분 캐시 (in-memory, emailService 패턴 일관).

const path = require('path');
const fs = require('fs');
const { appUrl } = require('../utils/appUrl');

// ★ 링크 미리보기 크롤러 UA만. 카카오톡은 크롤러가 'Kakaotalk-scrap' 이고, 인앱 브라우저는
//   '...KAKAOTALK 10.x' 로 온다. bare 'KakaoTalk' 를 넣으면 인앱 브라우저(=실사용자)까지 봇으로
//   잡혀 모든 API 가 OG HTML 을 받아 랜딩이 크래시했다(#189). 크롤러만 매칭한다.
const SHARE_BOT_UA = new RegExp([
  // 링크 미리보기 크롤러
  'facebookexternalhit', 'Facebot', 'Twitterbot', 'LinkedInBot', 'Slackbot', 'SkypeUriPreview',
  'TelegramBot', 'WhatsApp', 'Kakaotalk-scrap', 'Pinterest', 'Discordbot', 'Applebot',
  'Embedly', 'Slack-ImgProxy', 'Mastodon', 'redditbot',
  // AI 크롤러 — 사용자가 링크를 AI 에 넣으면 이 UA 로 온다.
  //   ★ 전부 하이픈·접미사가 붙은 고유 토큰만 쓴다. bare 'ChatGPT'·'Claude'·'Perplexity' 는 **절대 금지** —
  //     그 앱들의 인앱 브라우저 UA 에 앱 이름이 실릴 수 있고, 그러면 실사용자가 봇으로 잡힌다.
  //     (#189: bare 'KakaoTalk' 를 넣었다가 인앱 브라우저가 전부 봇 판정돼 랜딩이 크래시했다.)
  'GPTBot', 'ChatGPT-User', 'OAI-SearchBot',
  'ClaudeBot', 'Claude-User', 'Claude-SearchBot', 'Claude-Web',
  'PerplexityBot', 'Perplexity-User',
  'Bytespider', 'CCBot', 'Amazonbot', 'meta-externalagent',
].join('|'), 'i');

// OG 메타는 HTML 문서 경로에만 의미가 있다. API·소켓·정적 자원은 봇이어도 스킵(HTML 주면 JS 가 깨진다).
const OG_SKIP_PREFIX = /^\/(api|socket\.io|qnote|assets|locales)\b/;

let cache = { settings: null, at: 0 };
const TTL = 5 * 60 * 1000;

async function loadSettings() {
  if (cache.settings && Date.now() - cache.at < TTL) return cache.settings;
  try {
    const { PlatformSetting } = require('../models');
    const row = await PlatformSetting.findOne({ order: [['id', 'ASC']] });
    cache = { settings: row ? row.toJSON() : null, at: Date.now() };
  } catch { /* DB 미설정 가능 — null fallback */ }
  return cache.settings;
}

function invalidatePlatformCache() {
  cache = { settings: null, at: 0 };
}

// ── 미리보기 언어 (2026-12-12 Irene «글로벌 서비스하려면 영어로도») ──
//   공유 링크 미리보기는 **공유한 워크스페이스의 기본 언어**(businesses.default_language)를 따른다 —
//   미리보기를 받는 사람은 대개 그 워크스페이스의 고객이다. 크롤러의 Accept-Language 는 받는 사람의 언어가 아니다.
//   명함은 주인 계정 언어(users.language). 랜딩·그 외 경로는 주소(/en/…)가 언어다.
//   제목(문서 이름 등)은 사용자가 쓴 그대로 — 바꾸는 것은 우리가 붙이는 꼬리표·설명·썸네일뿐.
const OG_TEXT = {
  ko: {
    doc: '문서', task: '업무', file: '파일', folder: '폴더', survey: '설문', kb: '지식', kbBundle: '지식 모음',
    event: '일정', invoice: '청구서', report: '보고서', qnote: 'Q Note 회의록', card: '명함',
    shared: (label) => `PlanQ 에서 공유한 ${label} 입니다.`,
    sharedNamed: (label, name) => `PlanQ 에서 공유한 ${label}: ${name}`,
    surveyDesc: 'PlanQ 에서 보낸 설문입니다.',
    invoiceDesc: 'PlanQ 에서 발행한 청구서입니다.',
    invoiceNo: (n) => `청구서 ${n}`,
    reportDesc: 'PlanQ 에서 공유한 보고서입니다.',
    qnoteDesc: 'PlanQ Q Note 에서 공유한 회의록입니다.',
    sign: '서명 요청',
    signTitle: (t) => `${t} 서명 요청`,
    signDesc: (t) => `${t} 문서에 서명을 요청드립니다.`,
    secure: '보안 문서',
    secureDesc: '이메일 인증 뒤에 볼 수 있는 문서입니다.',
    landingTitle: (brand) => `${brand} — 일이 일이 되지 않게`,
    landingDesc: '업무·프로젝트·사람·시간·고객·청구를 하나로 연결해 시간을 돈으로 바꾸는 수익성 엔진.',
  },
  en: {
    doc: 'Document', task: 'Task', file: 'File', folder: 'Folder', survey: 'Survey', kb: 'Knowledge', kbBundle: 'Knowledge collection',
    event: 'Event', invoice: 'Invoice', report: 'Report', qnote: 'Q Note meeting notes', card: 'Business card',
    shared: (label) => `${label} shared via PlanQ.`,
    sharedNamed: (label, name) => `${label} shared via PlanQ: ${name}`,
    surveyDesc: 'A survey sent via PlanQ.',
    invoiceDesc: 'An invoice issued via PlanQ.',
    invoiceNo: (n) => `Invoice ${n}`,
    reportDesc: 'A report shared via PlanQ.',
    qnoteDesc: 'Meeting notes shared from PlanQ Q Note.',
    sign: 'Signature request',
    signTitle: (t) => `Signature request: ${t}`,
    signDesc: (t) => `You have been asked to sign «${t}».`,
    secure: 'Secure document',
    secureDesc: 'This document opens after email verification.',
    landingTitle: (brand) => `${brand} — Client work, in one place`,
    landingDesc: 'PlanQ keeps client work in one place for agencies, studios and consultants — client chat, tasks, contracts, invoices and meeting notes in one workspace.',
  },
};
const normLang = (v) => (String(v || '').toLowerCase().startsWith('en') ? 'en' : 'ko');
const txt = (lang) => OG_TEXT[lang] || OG_TEXT.ko;

// 워크스페이스 언어 — 5분 캐시(설정 캐시와 같은 주기). 모르면 ko(종전 동작).
const langCache = new Map();
async function workspaceLang(businessId) {
  if (!businessId) return 'ko';
  const hit = langCache.get(businessId);
  if (hit && Date.now() - hit.at < TTL) return hit.lang;
  let lang = 'ko';
  try {
    const { Business } = require('../models');
    const b = await Business.findByPk(businessId, { attributes: ['default_language'] });
    lang = normLang(b && b.default_language);
  } catch { /* ko */ }
  if (langCache.size > 5000) langCache.clear();
  langCache.set(businessId, { lang, at: Date.now() });
  return lang;
}

function escapeHtml(s) {
  if (s == null) return '';
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// bodyParagraphs 가 있으면 본문 전문을 <article> 로 싣는다.
//   meta description 은 200자를 유지한다 — 그건 미리보기 카드용이고, 길면 카드가 지저분해진다.
//   본문은 별도 축이다 (사람이 스크립트 꺼진 채로 읽거나, AI 가 읽는 용도).
// indexable: 기본은 false — 이 함수가 만드는 HTML 은 대부분 **공유 토큰 페이지**이고,
//   그런 링크가 색인되면 의도치 않은 영구 공개가 된다. 찾아오라고 발행한 공개 글(인사이트)만
//   호출부가 true 를 준다.
// ★ 2026-09-10 — `updatedAt` 은 **제목이 바뀐 사실을 크롤러에 알리는 유일한 표준 신호**다.
//   (SNS 미리보기 캐시는 우리가 못 지운다 — 링크 주소가 바뀌어야 다시 읽는다. 공유 모달의
//    'SNS용 링크 복사' 가 그 일을 한다. 여기 시각은 다시 읽으러 온 크롤러에게 주는 근거다.)
// imageSize: 기본 이미지(1200×630)일 때만 크기를 적는다 — 공유한 파일 이미지는 비율이 제각각이라 틀린 크기를 주면 카드가 찌그러진다.
function buildHtml({ url, title, description, image, imageSize = [1200, 630], siteName, bodyParagraphs, indexable, updatedAt, lang = 'ko' }) {
  const t = escapeHtml(title || 'PlanQ');
  const d = escapeHtml(description || '');
  const img = escapeHtml(image || '');
  const u = escapeHtml(url || 'https://planq.kr');
  const sn = escapeHtml(siteName || 'PlanQ');
  const article = Array.isArray(bodyParagraphs) && bodyParagraphs.length
    ? `<article>\n${bodyParagraphs.map((x) => `<p>${escapeHtml(x)}</p>`).join('\n')}\n</article>\n`
    : '';
  return `<!doctype html>
<html lang="${lang === 'en' ? 'en' : 'ko'}"><head><meta charset="utf-8">
<title>${t}</title>
<meta name="description" content="${d}">
<meta property="og:type" content="website">
<meta property="og:locale" content="${lang === 'en' ? 'en_US' : 'ko_KR'}">
<meta property="og:site_name" content="${sn}">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:image" content="${img}">
${imageSize ? `<meta property="og:image:width" content="${imageSize[0]}">\n<meta property="og:image:height" content="${imageSize[1]}">\n` : ''}<meta property="og:url" content="${u}">
${updatedAt ? `<meta property="og:updated_time" content="${escapeHtml(updatedAt)}">\n<meta property="article:modified_time" content="${escapeHtml(updatedAt)}">\n` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${t}">
<meta name="twitter:description" content="${d}">
<meta name="twitter:image" content="${img}">
<link rel="canonical" href="${u}">
${indexable ? '' : '<meta name="robots" content="noindex, nofollow">\n'}</head><body>
<p>${t}</p>
<p>${d}</p>
${article}<p><a href="${u}">${u}</a></p>
</body></html>`;
}

function isShareBot(req) {
  const ua = req.headers['user-agent'] || '';
  return SHARE_BOT_UA.test(ua);
}

// 공유 만료 검사 — **이 검사가 없어서 만료된 링크의 제목·본문이 봇에게 계속 나갔다.**
//   API 는 만료 시 410 을 주는데(routes/posts.js), 미리보기 경로만 컬럼을 조회조차 안 해서
//   기간을 지정해 공유하거나 링크를 철회해도 크롤러에는 내용이 그대로 노출됐다.
//   만료면 null → 호출부가 기본 랜딩 OG 로 떨어뜨린다 (내용 0).
function isShareExpired(row, field = 'share_expires_at') {
  const v = row && row[field];
  return !!v && new Date(v) < new Date();
}

// 비밀번호 공유 — 미리보기는 **종류만** 말한다(제목·설명·본문 0). 2026-09-27 전에는 봇 UA 로 요청하면
//   비밀번호를 건 문서도 제목과 본문 전문이 SSR 로 나갔다(UA 는 위장할 수 있다). 비밀번호를 건 것은
//   «아는 사람만» 이라는 뜻이다 — 크롤러 캐시·AI 응답에 제목이 박제되는 것도 그 뜻에 어긋난다.
const isLocked = (row) => !!(row && row.share_password_hash);

// 지운 워크스페이스의 공유는 닫혔다 — 공개 API 의 workspaceAliveParam 과 같은 조건(Fable 2026-10-30 C1). 미리보기도 이름·이미지 0.
async function workspaceAlive(businessId) {
  if (!businessId) return true;
  const { Business } = require('../models');
  return !!(await Business.findOne({ where: { id: businessId, deleted_at: null }, attributes: ['id'] }));
}

// 보안등급으로 닫힌 공유인가 — 공개 API 와 같은 함수(shareOpenable). 만료·비밀번호 처리는 각 분기의 종전 규칙 그대로 둔다.
function levelClosed(kind, row) {
  return require('../services/shareOpenable').shareOpenReason(kind, row) === 'security_blocked';
}

// 라우트별 OG 컨텐츠 resolver — 자기 source 우선, 없으면 platform 기본.
async function resolvePostShare(token, settings) {
  try {
    const { Post } = require('../models');
    const post = await require('../services/sealedAttrs').findByToken(Post, 'share_token', token, {
      where: { status: 'published' },
      attributes: ['id', 'business_id', 'title', 'content_text', 'content_json', 'category', 'share_expires_at', 'share_password_hash', 'updated_at', 'share_token', 'security_level'],
    });
    if (!post) return null;
    if (levelClosed('post', post)) return null;   // 보안등급 — 공개 본문과 같은 술어(제목 0 · 2026-12-01 §6.2)
    if (isShareExpired(post)) return null;
    const lang = await workspaceLang(post.business_id);
    const T = txt(lang);
    const baseTitle = ogBaseTitle(settings, lang);
    if (isLocked(post)) return ogPack(baseTitle, null, T.doc, null, settings, lang);
    // description 은 200자 — OG 표준 길이 (미리보기 카드용).
    const preview = (post.content_text || '').trim().replace(/\s+/g, ' ').slice(0, 200);
    // 본문은 **원본에서 다시 뽑는다.** content_text 는 검색용 파생값이라 개행이 없고 5000자에서 잘린다.
    let bodyParagraphs = [];
    try {
      const { extractBlockText } = require('../routes/posts');
      if (typeof extractBlockText === 'function') bodyParagraphs = extractBlockText(post.content_json);
    } catch (e) { console.warn('[ogMeta] extractBlockText', e.message); }
    if (!bodyParagraphs.length && post.content_text) bodyParagraphs = [String(post.content_text)];
    return {
      title: `${baseTitle} — ${post.title || (post.category || T.doc)}`,
      // 제목이 언제 바뀌었는지 — 다시 읽으러 온 크롤러에게 주는 근거(buildHtml 주석)
      updatedAt: post.updated_at ? new Date(post.updated_at).toISOString() : null,
      description: preview || (lang === 'en' ? null : settings?.seo_description) || T.shared(T.doc),
      image: ogImage(settings, lang),
      siteName: settings?.brand || 'PlanQ',
      bodyParagraphs,
      lang,
    };
  } catch { return null; }
}

async function resolveSignShare(token, settings) {
  try {
    const { SignatureRequest, Post, Document } = require('../models');
    // ★ 이 테이블의 공개 토큰 컬럼명은 `share_token` 이 아니라 `token` 이다.
    //   틀린 컬럼이라 매번 throw → catch 가 삼켜 **서명 공유 링크의 미리보기가 통째로 안 떴다**.
    //   (guard-invariants schemacol 이 첫 실행에서 잡아낸 실결함)
    const sr = await require('../services/sealedAttrs').findByToken(SignatureRequest, 'token', token, {
      attributes: ['id', 'business_id', 'entity_type', 'entity_id', 'expires_at', 'status', 'view_otp'],
    });
    // 만료·취소된 서명 요청의 문서 제목이 크롤러에 계속 나가면 안 된다.
    //   (이 테이블은 만료 컬럼명이 expires_at 이고, cron 이 status='expired' 로도 마킹한다.)
    if (!sr) return null;
    if (isShareExpired(sr, 'expires_at') || sr.status === 'expired' || sr.status === 'canceled' || sr.status === 'superseded') return null;
    const lang = await workspaceLang(sr.business_id);
    const T = txt(lang);
    const baseTitle = ogBaseTitle(settings, lang);
    // 잠금 대상(본문도 인증번호 뒤에)은 미리보기에 문서 제목을 싣지 않는다(2026-12-10 Fable F7) — 메신저에 붙여도 «보안 문서» 만
    if (await require('../services/signViewKey').requiresViewOtp(sr)) {
      return { title: `${baseTitle} — ${T.secure}`, description: T.secureDesc, image: ogImage(settings, lang), siteName: settings?.brand || 'PlanQ', lang };
    }
    let entityTitle = null;
    if (sr.entity_type === 'post' && Post) {
      const p = await Post.findByPk(sr.entity_id, { attributes: ['title'] });
      if (p?.title) entityTitle = p.title;
    } else if (sr.entity_type === 'document' && Document) {
      const d = await Document.findByPk(sr.entity_id, { attributes: ['title'] });
      if (d?.title) entityTitle = d.title;
    }
    return {
      title: `${baseTitle} — ${entityTitle ? T.signTitle(entityTitle) : T.sign}`,
      description: (lang === 'en' ? null : settings?.seo_description) || (entityTitle ? T.signDesc(entityTitle) : T.sign),
      image: ogImage(settings, lang),
      siteName: settings?.brand || 'PlanQ',
      lang,
    };
  } catch { return null; }
}

// 운영 #49 — posts/sign 외 모든 공개 공유 타입에도 페이지별 OG (기존엔 그 외 전부 기본 OG → "다 같은 안내내용").
// 영어는 영어 썸네일(og-default-en.png) — 플랫폼 설정 이미지(og_image_url)는 한국어 기본용이라 영어에 쓰지 않는다.
function ogImage(settings, lang = 'ko') {
  if (lang === 'en') return `${appUrl()}/og-default-en.png`;
  return settings?.og_image_url || `${appUrl()}/og-default.png`;
}
// 제목 앞머리 — seo_title 은 한국어 랜딩 문구라 영어에선 브랜드만.
function ogBaseTitle(settings, lang = 'ko') {
  if (lang === 'en') return settings?.brand || 'PlanQ';
  return settings?.seo_title || settings?.brand || 'PlanQ';
}
function ogPack(baseTitle, entityTitle, typeLabel, desc, settings, lang = 'ko') {
  const title = `${baseTitle} — ${entityTitle || typeLabel}`;
  return {
    title,
    description: desc || (lang === 'en' ? null : settings?.seo_description) || txt(lang).shared(typeLabel),
    image: ogImage(settings, lang),
    siteName: settings?.brand || 'PlanQ',
    lang,
  };
}
// type → 자기 source 를 찾아 미리보기 한 벌. 못 찾으면 null. 언어 = 그 행의 워크스페이스 언어.
async function resolveTypedShare(type, token, settings) {
  const M = require('../models');
  // 행의 워크스페이스 언어로 꼬리표·설명·썸네일을 고른다
  const packFor = async (businessId) => {
    const lang = await workspaceLang(businessId);
    const T = txt(lang);
    const base = ogBaseTitle(settings, lang);
    return { T, pack: (entityTitle, label, desc) => ogPack(base, entityTitle, label, desc, settings, lang) };
  };
  try {
    switch (type) {
      case 'docs': {
        const r = await require('../services/sealedAttrs').findByToken(M.Document, 'share_token', token, {  attributes: ['business_id', 'title', 'share_expires_at', 'share_token', 'security_level'] });
        if (r && levelClosed('document', r)) return null;
        if (!r || isShareExpired(r)) return null;
        const { T, pack } = await packFor(r.business_id);
        return pack(r.title, T.doc, null);
      }
      case 'tasks': {
        const r = await require('../services/sealedAttrs').findByToken(M.Task, 'share_token', token, {  attributes: ['business_id', 'title', 'description', 'share_expires_at', 'share_password_hash', 'share_token', 'security_level'] });
        if (!r || isShareExpired(r)) return null;
        if (levelClosed('task', r)) return null;   // 업무 공개 API 는 막는데 미리보기만 제목·설명이 나가던 것(§6.2)
        const { T, pack } = await packFor(r.business_id);
        if (isLocked(r)) return pack(null, T.task, null);
        const preview = (r.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
        return pack(r.title, T.task, preview || T.sharedNamed(T.task, r.title));
      }
      case 'files': {
        // ★ deleted_at — 휴지통에 간 파일은 공개 API 가 404 인데 미리보기만 이름을 내보내고 있었다(by-token 과 같은 조건).
        const r = await require('../services/sealedAttrs').findByToken(M.File, 'share_token', token, { where: { deleted_at: null }, attributes: ['business_id', 'file_name', 'mime_type', 'storage_provider', 'security_level', 'share_token', 'shared_at', 'share_expires_at', 'share_password_hash', 'deleted_at'] });
        if (r && !(await workspaceAlive(r.business_id))) return null;
        if (r && levelClosed('file', r)) return null;
        if (!r || isShareExpired(r)) return null;
        const { T, pack } = await packFor(r.business_id);
        if (isLocked(r)) return pack(null, T.file, null);
        const p = pack(r.file_name, T.file, T.sharedNamed(T.file, r.file_name));
        // 이미지 파일이면 그 이미지를 미리보기로 (판정·주소는 services/ogSources 한 곳 — 이미지 문 routes/share_og.js 와 같은 함수)
        const own = require('../services/ogSources').fileShareOgImageUrl(r);
        return own ? { ...p, image: own, imageSize: null } : p;
      }
      case 'folders': {
        // 판정은 공개 폴더 API 와 같은 함수(만료·발급자 권한 회수). 비밀번호면 종류만.
        const fr = await require('../services/folderShare').resolveFolderShare(token);
        if (!fr.folder || fr.reason || !(await workspaceAlive(fr.folder.business_id))) return null;
        const { T, pack } = await packFor(fr.folder.business_id);
        if (isLocked(fr.folder)) return pack(null, T.folder, null);
        return pack(fr.folder.name, T.folder, T.sharedNamed(T.folder, fr.folder.name));
      }
      case 'survey': {
        // 판정은 공개 설문 API 와 같은 함수 — 닫힘·응답 끝·외부 공유 막음이면 throw → 기본 OG. 열람 시각은 남기지 않는다(봇은 사람이 아니다).
        try {
          const ctx = await require('../services/survey').resolveSurveyToken(token);
          const { T, pack } = await packFor(ctx.post && ctx.post.business_id);
          return pack(ctx.post && ctx.post.title, T.survey, T.surveyDesc);
        } catch { return null; }
      }
      case 'kb': {
        const r = await require('../services/sealedAttrs').findByToken(M.KbDocument, 'share_token', token, {  attributes: ['business_id', 'title', 'file_name', 'share_expires_at', 'share_password_hash', 'share_token', 'security_level'] });
        if (r && levelClosed('kb_document', r)) return null;
        if (!r || isShareExpired(r)) return null;
        const { T, pack } = await packFor(r.business_id);
        if (isLocked(r)) return pack(null, T.kb, null);
        return pack(r.title || r.file_name, T.kb, null);
      }
      case 'kb-bundle': {
        // kb_share_bundles 도 컬럼명이 `token` 이다 (위 SignatureRequest 와 같은 계열 결함).
        //   이 테이블의 만료 컬럼명은 share_expires_at 이 아니라 expires_at 이다.
        const r = await require('../services/sealedAttrs').findByToken(M.KbShareBundle, 'token', token, {  attributes: ['business_id', 'title', 'expires_at'] });
        if (!r || isShareExpired(r, 'expires_at')) return null;
        const { T, pack } = await packFor(r.business_id);
        return pack(r.title, T.kbBundle, null);
      }
      case 'calendar': {
        // 열림 판정은 공개 일정 라우트와 **같은 함수** — L1/L2 로 좁힌 일정의 제목이 미리보기로 새지 않게.
        const r = await require('../services/sealedAttrs').findByToken(M.CalendarEvent, 'share_token', token, {  attributes: ['business_id', 'title', 'share_token', 'share_expires_at', 'share_password_hash', 'vlevel', 'visibility'] });
        if (!r || require('../services/shareOpenable').shareOpenReason('calendar_event', r)) return null;
        if (isShareExpired(r)) return null;
        const { T, pack } = await packFor(r.business_id);
        if (isLocked(r)) return pack(null, T.event, null);
        return pack(r.title, T.event, T.sharedNamed(T.event, r.title));
      }
      case 'invoices': {
        // ★ 청구서는 **제목·번호까지만.** 금액·계좌·고객명은 어떤 형태로도 여기 실으면 안 된다.
        //   토큰을 받은 사람이 화면에서 전액을 보는 것과, 크롤러 캐시·AI 응답에 금액이 박제되는 것은
        //   다른 문제다. attributes 에 금액 컬럼을 추가하지 말 것.
        const r = await require('../services/sealedAttrs').findByToken(M.Invoice, 'share_token', token, {  attributes: ['business_id', 'title', 'invoice_number', 'share_expires_at'] });
        if (!r || isShareExpired(r)) return null;
        const { T, pack } = await packFor(r.business_id);
        const label = r.title || (r.invoice_number ? T.invoiceNo(r.invoice_number) : T.invoice);
        return pack(label, T.invoice, T.invoiceDesc);
      }
      case 'report': {
        // App.tsx 에 라우트가 있는데 여기 case 가 없어서 기본 랜딩 OG 로 떨어지고 있었다.
        //   보고서 내용은 싣지 않는다 — 타입 라벨만. 언어만 보고서의 워크스페이스에서(못 찾으면 ko).
        let biz = null;
        try { const r = M.Report && await require('../services/sealedAttrs').findByToken(M.Report, 'share_token', token, {  attributes: ['business_id'] }); biz = r && r.business_id; } catch { biz = null; }
        const { T, pack } = await packFor(biz);
        return pack(null, T.report, T.reportDesc);
      }
      case 'qnote-sessions': {
        // Q Note 세션은 별도 FastAPI(SQLite) — Node 에서 직접 조회 불가. 타입 generic (기본보다 구체) · 언어 ko.
        const { T, pack } = await packFor(null);
        return pack(null, T.qnote, T.qnoteDesc);
      }
      default:
        return null;
    }
  } catch { return null; }
}

// 토큰 공유 경로인가 — `/public/:type/:token` · `/sign/:token`.
//   웹서버가 이 경로를 백엔드로 넘기게 되면, **봇이 아닌 사람**도 여기 도달한다.
//   그때 next() 로 흘리면 매칭 라우트가 없어 "Cannot GET" 이 뜬다 — 사람에게는 SPA 를 돌려줘야 한다.
function isSharePath(pathOnly) {
  return /^\/public\/[a-z-]+\/[A-Za-z0-9_-]+$/.test(pathOnly) || /^\/sign\/[A-Za-z0-9_-]+$/.test(pathOnly)
    // 내 명함 공개 페이지(2026-10-17) — 개인 연락처라 색인 차단이 필수(docs/BUSINESS_CARD_DESIGN.md 0절)
    || /^\/c\/[A-Za-z0-9_-]+$/.test(pathOnly);
}

// 검색엔진 색인 차단 — 공유 토큰이 색인되면 **의도치 않은 영구 공개**가 된다.
//   robots.txt 의 Disallow 로 막지 않는 이유: Disallow 는 크롤러가 noindex 를 못 보게 만들어
//   URL 만 색인되는 여지를 남기고, 사용자가 링크를 AI 에 넣는 즉시조회까지 막는다.
function setNoIndex(res) {
  res.set('X-Robots-Tag', 'noindex, nofollow');
}

// 사람이 공유 링크로 들어온 경우 — SPA 를 그대로 돌려준다.
//   HTML 은 캐시하지 않는다. 캐시되면 옛 index.html 이 남아 지워진 청크를 가리키고 화면이 깨진다.
function sendSpaIndex(res) {
  const candidates = [
    process.env.FRONTEND_INDEX_HTML,
    path.resolve(__dirname, '..', '..', 'frontend-build', 'index.html'),
    path.resolve(__dirname, '..', '..', 'dev-frontend-build', 'index.html'),
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        setNoIndex(res);
        res.set('Cache-Control', 'no-store');
        res.set('Content-Type', 'text/html; charset=utf-8');
        res.sendFile(p);
        // ★ res.sendFile 은 반환값이 없다 — 그걸 그대로 돌려주면 호출부의 `if (…) return` 이
        //   항상 거짓이 되어 응답을 보낸 뒤 next() 까지 실행된다(헤더는 이미 나간 상태).
        return true;
      }
    } catch { /* 다음 후보 */ }
  }
  return false;   // 찾지 못하면 호출부가 next() — 기존 동작 유지
}

// Express middleware — 봇이면 dynamic OG HTML, 사람이 공유 경로로 오면 SPA index.html.
// 그 외에는 next() 로 통과 (정적 서빙에 맡긴다).
async function ogMetaMiddleware(req, res, next) {
  // ★ 봇이 이미지 같은 정적 파일을 달라고 하면 파일을 그대로 준다 (2027-01-01 Irene «올린 글들에 썸네일이 안 나와»).
  //   웹서버가 봇 요청을 **모든 경로**에서 여기로 넘기므로(scripts/apply-nginx-share-bot.sh) og-default.png 까지
  //   OG HTML 로 답해 Threads·페이스북 미리보기 카드의 그림 칸이 비었다. HEAD 는 404 였다.
  if ((req.method === 'GET' || req.method === 'HEAD') && isShareBot(req)) {
    const sf = staticFile((req.originalUrl || req.url).split('?')[0]);
    if (sf) { res.set('Cache-Control', 'public, max-age=86400'); return res.sendFile(sf); }
  }
  if (req.method !== 'GET') return next();
  if (!isShareBot(req)) {
    // 사람 — 공유 경로일 때만 SPA 를 직접 돌려준다 (웹서버가 이 경로를 백엔드로 넘기는 구성 대비).
    const p = (req.originalUrl || req.url).split('?')[0];
    if (!OG_SKIP_PREFIX.test(p) && isSharePath(p)) {
      if (sendSpaIndex(res)) return;
    }
    return next();
  }
  const url = req.originalUrl || req.url;
  // path 추출 (query string 제외)
  const pathOnly = url.split('?')[0];
  // ★ API·소켓·정적 자원은 OG HTML 대상 아님 (#189 — 크롤러 판정돼도 여기엔 HTML 주면 안 됨).
  if (OG_SKIP_PREFIX.test(pathOnly)) return next();
  const settings = await loadSettings();

  // 0) /c/:token — 내 명함. 판정은 services/nameCard.resolvePublicCard(공개 API 와 같은 함수).
  //   제목 «이름 · 직책 · 회사», 설명 = 소개 앞 120자. 사진은 OG 이미지로 쓰지 않는다
  //   (크롤러 캐시에 얼굴이 박제되면 주인이 회수할 수 없다 — Fable). 닫힌 명함은 기본 OG + noindex.
  const cm = pathOnly.match(/^\/c\/([A-Za-z0-9_-]+)$/);
  if (cm) {
    let data = null;
    let cardLang = 'ko';
    try {
      const nc = require('../services/nameCard');
      const card = await nc.resolvePublicCard(cm[1]);
      if (card) {
        try {
          const { User } = require('../models');
          const owner = await User.findByPk(card.user_id, { attributes: ['language'] });
          cardLang = normLang(owner && owner.language);
        } catch { cardLang = 'ko'; }
        const v = await nc.cardPublicViewWithBrands(card);
        // 제목 «이름 · 직책 · 첫 브랜드(없으면 회사)» (v2 결정 1)
        const title = [v.name, v.job_title, (v.brands[0] && v.brands[0].name) || v.company].filter(Boolean).join(' · ');
        const desc = (v.intro || '').replace(/\s+/g, ' ').trim().slice(0, 120);
        data = { title, description: desc || [v.department, v.company].filter(Boolean).join(' · '), image: ogImage(settings, cardLang), siteName: settings?.brand || 'PlanQ', lang: cardLang };
      }
    } catch { data = null; }
    setNoIndex(res);
    res.set('Content-Type', 'text/html; charset=utf-8');
    return res.send(buildHtml({ url: `https://planq.kr${pathOnly}`, ...(data || ogPack(ogBaseTitle(settings, cardLang), null, txt(cardLang).card, null, settings, cardLang)) }));
  }

  // 1) /public/posts/:token
  let m = pathOnly.match(/^\/public\/posts\/([A-Za-z0-9_-]+)$/);
  if (m) {
    const data = await resolvePostShare(m[1], settings);
    if (data) {
      setNoIndex(res);
      res.set('Content-Type', 'text/html; charset=utf-8');
      return res.send(buildHtml({ url: `https://planq.kr${pathOnly}`, ...data }));
    }
  }
  // 2) /sign/:token
  m = pathOnly.match(/^\/sign\/([A-Za-z0-9_-]+)$/);
  if (m) {
    const data = await resolveSignShare(m[1], settings);
    if (data) {
      setNoIndex(res);
      res.set('Content-Type', 'text/html; charset=utf-8');
      return res.send(buildHtml({ url: `https://planq.kr${pathOnly}`, ...data }));
    }
  }
  // 2b) 운영 #49 — 그 외 모든 공개 공유 타입 /public/:type/:token (docs·tasks·files·folders·kb·kb-bundle·calendar·survey·invoices·report·qnote-sessions)
  m = pathOnly.match(/^\/public\/([a-z-]+)\/([A-Za-z0-9_-]+)$/);
  if (m && m[1] !== 'posts') {
    const data = await resolveTypedShare(m[1], m[2], settings);
    if (data) {
      setNoIndex(res);
      res.set('Content-Type', 'text/html; charset=utf-8');
      return res.send(buildHtml({ url: `https://planq.kr${pathOnly}`, ...data }));
    }
  }
  // 2c) 랜딩 인사이트(블로그) `/insights/:slug` — #373
  //   ★ 이 케이스가 없어서 #362 가 절반만 동작했다. nginx 가 경로를 넘겨도, 봇 요청은 아래 3)
  //     catch-all 이 next() 없이 소진해버려 **크롤러용으로 만든 routes/og.js 에 크롤러가 영영 못 닿았다**
  //     (사람 요청만 그쪽으로 갔다). 봇 렌더의 소유자는 이 미들웨어 하나로 유지하고 케이스를 더한다.
  m = pathOnly.match(/^\/insights\/([A-Za-z0-9_-]+)$/);
  if (m) {
    const article = await require('../services/ogSources').resolveInsight(m[1]);
    if (article) {
      // ★ 여기만 noindex 를 걸지 않는다. noindex 는 **공유 토큰이 영구 공개되는 것**을 막으려는 장치인데,
      //   인사이트는 애초에 찾아오라고 발행한 공개 글이다. 색인을 막으면 발행 목적과 정면으로 어긋난다.
      res.set('Content-Type', 'text/html; charset=utf-8');
      return res.send(buildHtml({
        indexable: true,
        url: `https://planq.kr${pathOnly}`,
        title: `${article.title} · ${(settings && settings.brand) || 'PlanQ'}`,
        description: article.description
          ? String(article.description).replace(/\s+/g, ' ').trim().slice(0, 200)
          : (settings && settings.seo_description) || undefined,
        // 순서: 글 이미지 → 플랫폼 설정 이미지 → 기본 (SNS 발송 단계 1 · Fable 지적 1)
        image: article.image || (settings && settings.og_image_url) || `${appUrl()}/og-default.png`,
        siteName: (settings && settings.brand) || 'PlanQ',
      }));
    }
    // 못 찾으면 아래 기본 OG 로 떨어진다 — 존재 여부를 흘리지 않는다.
  }
  // 3) 랜딩·공개 페이지 — 빌드 때 미리 만든 HTML(services/seoArtifacts)이 있으면 **그대로** 준다.
  //   ★ 2026-12-12 실측: 이 갈래가 없어서 페이스북·카카오 등 미리보기 수집기에는 /en/·/features/·/pricing/ 까지
  //     전부 «PlanQ — 일이 일이 되지 않게» 한국어 기본 카드가 나갔다(페이지별·영어 OG 는 사람과 구글에게만 갔다).
  //     미리 만든 파일은 자기 robots·hreflang·og:locale 을 이미 갖고 있다 — 덧붙이지 않는다.
  const pre = prerenderedFile(pathOnly);
  if (pre) {
    res.set('Cache-Control', 'no-store');
    res.set('Content-Type', 'text/html; charset=utf-8');
    return res.sendFile(pre);
  }
  // 4) 그 외 = 기본 (랜딩) OG — 언어는 주소(/en/…)
  const lang = /^\/en(\/|$)/.test(pathOnly) ? 'en' : 'ko';
  const T = txt(lang);
  const base = settings || {};
  const brand = base.brand || 'PlanQ';
  const data = lang === 'en'
    ? { title: T.landingTitle(brand), description: T.landingDesc, image: ogImage(settings, 'en'), siteName: brand, lang }
    : {
      title: base.seo_title || (base.tagline ? `${brand} — ${base.tagline}` : T.landingTitle(brand)),
      description: base.seo_description || base.tagline || T.landingDesc,
      image: ogImage(settings, 'ko'),
      siteName: brand,
      lang,
    };
  setNoIndex(res);
  res.set('Content-Type', 'text/html; charset=utf-8');
  return res.send(buildHtml({ url: `https://planq.kr${pathOnly}`, ...data }));
}

// 빌드 폴더의 정적 파일(확장자가 있는 주소) — 없거나 폴더 밖이면 null(호출부가 기존 흐름대로).
const STATIC_EXT = /\.(png|jpe?g|gif|webp|svg|ico|avif|mp4|webm|txt|xml|webmanifest|css|js|pdf|woff2?)$/i;
function staticFile(pathOnly) {
  let p;
  try { p = decodeURIComponent(pathOnly); } catch { return null; }
  if (!STATIC_EXT.test(p) || p.includes('..') || p.includes('\0')) return null;
  const rel = p.replace(/^\/+/, '');
  if (!rel) return null;
  const roots = [
    process.env.FRONTEND_INDEX_HTML && path.dirname(process.env.FRONTEND_INDEX_HTML),
    path.resolve(__dirname, '..', '..', 'frontend-build'),
    path.resolve(__dirname, '..', '..', 'dev-frontend-build'),
  ].filter(Boolean);
  for (const root of roots) {
    const fp = path.resolve(root, rel);
    if (!fp.startsWith(root + path.sep)) continue;
    try { if (fs.statSync(fp).isFile()) return fp; } catch { /* 다음 */ }
  }
  return null;
}

// 미리 만든 공개 페이지 찾기 — 주소 → <빌드>/<주소>/index.html. 루트(/)는 앱 껍데기와 같은 파일이라 제외(기본 OG 와 같은 내용).
//   주소는 영문·숫자·-·_·/ 만 · '..' 없음 · 빌드 폴더 안인지 다시 확인(경로 탈출 차단).
function prerenderedFile(pathOnly) {
  let p;
  try { p = decodeURIComponent(pathOnly); } catch { return null; }
  if (!/^\/[A-Za-z0-9_\-/]+$/.test(p) || p.includes('..')) return null;
  const rel = p.replace(/^\/+|\/+$/g, '');
  if (!rel) return null;
  const roots = [
    process.env.FRONTEND_INDEX_HTML && path.dirname(process.env.FRONTEND_INDEX_HTML),
    path.resolve(__dirname, '..', '..', 'frontend-build'),
    path.resolve(__dirname, '..', '..', 'dev-frontend-build'),
  ].filter(Boolean);
  for (const root of roots) {
    const fp = path.resolve(root, rel, 'index.html');
    if (!fp.startsWith(root + path.sep)) continue;
    try { if (fs.statSync(fp).isFile()) return fp; } catch { /* 다음 */ }
  }
  return null;
}

module.exports = { ogMetaMiddleware, invalidatePlatformCache, isShareBot, SHARE_BOT_UA };
