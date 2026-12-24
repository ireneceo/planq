// 세팅 초안 3장 — 로그인 메일 주소로 메일 종류를 짐작한다 (2026-12-24 · docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §4 mail-hint)
//   ★ 주소는 서버가 로그인한 사람의 users.email 에서만 읽는다 — 화면이 도메인을 보내지 못한다(남의 도메인 조회기가 되지 않게).
//   ★ 짐작일 뿐이다. 실패·시간 초과는 'unknown' 으로 답하고 화면은 일반 연결 창을 연다(오류로 막지 않는다).
//   MX → 받기 서버 표는 services/email_credentials 한 벌(MX_TO_IMAP)을 같이 쓴다.
const dns = require('dns');
const { User, EmailAccount } = require('../models');
const { MX_TO_IMAP } = require('./email_credentials');

const LOOKUP_MS = 2000;
const TTL_MS = 10 * 60 * 1000;
const CACHE_MAX = 500;
const cache = new Map(); // domain → { at, value }

// 널리 쓰는 주소는 DNS 없이. preset = 화면 services/mail MAIL_PRESETS 의 key (판정은 화면 detectPresetByEmail 과 같다)
const KNOWN = [
  [/^(gmail|googlemail)\.com$/, { provider: 'google', preset: 'gmail' }],
  [/^naver\.com$/, { provider: 'naver', preset: 'naver' }],
  [/^(daum|hanmail)\.net$/, { provider: 'daum', preset: 'daum' }],
  [/^kakao\.com$/, { provider: 'kakao', preset: 'kakao' }],
  [/^(outlook|hotmail|live)\./, { provider: 'microsoft', preset: 'outlook' }],
  [/^(icloud|me|mac)\.com$/, { provider: 'icloud', preset: 'icloud' }],
];
const BY_IMAP = {
  'imap.gmail.com': { provider: 'google', preset: 'gmail' },
  'outlook.office365.com': { provider: 'microsoft', preset: 'outlook' },
  'imap.naver.com': { provider: 'naver', preset: 'naver' },
  'imap.daum.net': { provider: 'daum', preset: 'daum' },
};
const UNKNOWN = { provider: 'unknown', preset: 'custom' };

/** MX 이름들(우선순위 순) → 종류. 표에 없는 메일 서버는 호스팅 업체(직접 입력 창). */
function classifyMx(exchanges) {
  if (!exchanges.length) return UNKNOWN;
  for (const mx of exchanges) {
    const hit = MX_TO_IMAP.find(([re]) => re.test(mx));
    if (hit) return BY_IMAP[hit[1]] || { provider: 'hosted', preset: 'custom', imap_prefill: hit[1] };
  }
  return { provider: 'hosted', preset: 'custom' };
}

async function lookupMx(domain) {
  const resolver = new dns.promises.Resolver({ timeout: LOOKUP_MS, tries: 1 });
  let timer;
  try {
    const rows = await Promise.race([
      resolver.resolveMx(domain),
      new Promise((_, rej) => { timer = setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })), LOOKUP_MS); }),
    ]);
    // «0 .» (null MX) = 메일을 안 받는 도메인
    return rows.sort((a, b) => a.priority - b.priority).map((m) => String(m.exchange || '').toLowerCase()).filter(Boolean);
  } finally { clearTimeout(timer); resolver.cancel(); }
}

/** 도메인 → { provider, preset, imap_prefill? } */
async function hintForDomain(domain) {
  const d = String(domain || '').trim().toLowerCase();
  // 애플 «이메일 가리기» 주소는 메일함이 아니다
  if (!/^[a-z0-9.-]+\.[a-z0-9-]{2,}$/.test(d) || d === 'privaterelay.appleid.com') return UNKNOWN;
  const known = KNOWN.find(([re]) => re.test(d));
  if (known) return known[1];
  const hit = cache.get(d);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  let value = UNKNOWN;
  let keep = true;
  try { value = classifyMx(await lookupMx(d)); } catch (e) {
    keep = ['ENOTFOUND', 'ENODATA'].includes(e.code); // 잠깐 못 물어본 것은 기억하지 않는다
    if (!keep) console.warn('[setupMailHint] mx lookup failed', d, e.code || 'error');
  }
  if (keep) {
    if (cache.size >= CACHE_MAX) cache.clear();
    cache.set(d, { at: Date.now(), value });
  }
  return value;
}

/** 이 사람의 로그인 주소로 짐작 + 이 워크스페이스에 켜진 메일 계정이 있나(시작 안내 connect_mail 과 같은 술어) */
async function mailHint({ businessId, userId }) {
  const [user, active] = await Promise.all([
    User.findByPk(userId, { attributes: ['id', 'email'] }),
    EmailAccount.count({ where: { business_id: businessId, is_active: true } }),
  ]);
  const email = String(user?.email || '');
  const hint = await hintForDomain(email.split('@')[1]);
  return { ...hint, email: hint.provider === 'unknown' ? null : email, connected: active > 0 };
}

module.exports = { mailHint, hintForDomain, classifyMx };
