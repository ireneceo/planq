// services/signatureItems.js — 서명 칸 값 받기 (docs/SIGNATURE_ITEMS_DESIGN.md §9) — 받는 쪽 공개 서명·우리 쪽 앱 안 서명 **한 벌**
//
// 서명자는 자기 서명 칸 수(required_items.sign)만큼 «그리기 또는 이미지 올리기» 로 채운다(사인·회사 스탬프 모두 이 칸).
// 옛 화면(signature_image_b64 한 장)도 받는다 — 서명 칸이 1개일 때만.
const crypto = require('crypto');

const DATA_URL = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_DRAW = 200_000;          // 손그림 dataURL(지금 규칙 그대로)
const MAX_IMAGE = 7_000_000;       // 올린 이미지 ≈ 5MB 파일(base64 는 4/3 배)

function signCountOf(sr) {
  const n = Number(sr && sr.required_items && sr.required_items.sign);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/**
 * @returns {{ ok: true, images: Array<{index,mode,b64,sha256}>, first: string } | { ok: false, code: string }}
 */
function readItemImages(body, sr) {
  const need = signCountOf(sr);
  let list = Array.isArray(body && body.item_images) ? body.item_images : null;
  if (!list) {
    const one = String((body && body.signature_image_b64) || '');
    if (!one) return { ok: false, code: 'invalid_signature_image' };
    if (need > 1) return { ok: false, code: 'signature_items_incomplete' };
    list = [{ mode: 'draw', b64: one }];
  }
  if (list.length !== need) return { ok: false, code: 'signature_items_incomplete' };
  const images = [];
  for (let i = 0; i < list.length; i += 1) {
    const it = list[i] || {};
    const mode = it.mode === 'image' ? 'image' : 'draw';
    // 명단 서명은 그리기만 — 30명 × 7MB 이미지가 서명본 PDF 에 들어가지 않게(docs/SIGN_GROUP_DESIGN.md §3-3)
    if (mode === 'image' && sr && sr.required_items && sr.required_items.roster) return { ok: false, code: 'roster_draw_only' };
    const b64 = String(it.b64 || '');
    if (!DATA_URL.test(b64)) return { ok: false, code: 'invalid_signature_image' };
    if (b64.length > (mode === 'image' ? MAX_IMAGE : MAX_DRAW)) return { ok: false, code: 'signature_image_too_large' };
    images.push({ index: i, mode, b64, sha256: crypto.createHash('sha256').update(b64).digest('hex') });
  }
  return { ok: true, images, first: images[0].b64 };
}

/** 서명 칸 이름 — 화면 utils/signatureFields.ts captionOf 와 같은 규칙(앞뒤 공백·40자) */
function captionOf(v) {
  const s = typeof v === 'string' ? v.trim().slice(0, 40) : '';
  return s || null;
}

/** 고정본(content_json 문자열)의 서명 항목을 서명자 번호별로 — { sign: 서명 칸 수, date, name }.
 *  읽는 공식은 화면 utils/signatureFields.ts readSignerItems 와 같다(item 없음 = sign). */
function signatureItemsBySlot(contentSnapshot) {
  const out = new Map();
  let doc = null;
  try { doc = typeof contentSnapshot === 'string' ? JSON.parse(contentSnapshot) : contentSnapshot; } catch { return out; }
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (n.type === 'signatureField') {
      const slot = Number(n.attrs && n.attrs.slot) || 1;
      const item = n.attrs && (n.attrs.item === 'date' || n.attrs.item === 'name') ? n.attrs.item : 'sign';
      const cur = out.get(slot) || { sign: 0, date: false, name: false, captions: [], group: false };
      // 서명자 명단 칸(2026-12-11 docs/SIGN_GROUP_DESIGN.md) — 칸 1개가 여러 명으로 자란다. 명단은 서명 칸 1개 · 이름·서명일은 표 안에 있다
      if (item === 'sign' && n.attrs && (n.attrs.group === true || n.attrs.group === 1 || n.attrs.group === '1')) cur.group = true;
      if (item === 'sign') { cur.sign += 1; cur.captions.push(captionOf(n.attrs && n.attrs.caption)); } else cur[item] = true;
      out.set(slot, cur);
    }
    if (Array.isArray(n.content)) n.content.forEach(walk);
  };
  walk(doc);
  return out;
}

/**
 * 서명 요청을 만들 때 — 서명자마다 채울 것(required_items)을 정하고, 서명 칸이 없는 요청을 막는다.
 *   · 서명(kind='sign')은 서명자 전원의 번호에 서명 칸이 1개 이상 있어야 한다 → 아니면 signature_fields_required
 *     (서명 칸 없이 보내면 서명이 문서 끝 별도 영역에 붙고, 본문에 손으로 적은 «서명: ____» 는 빈칸으로 남는다)
 *   · 서명일 표기 — 보낸 사람 설정(없으면 언어 기본) · 워크스페이스 시간대. 요청 때 고정한다(나중에 설정을 바꿔도 서명본이 안 바뀐다).
 *   · 확인 요청(kind='confirm')은 칸이 필요 없다 → requiredFor 는 늘 null.
 */
async function planRequiredItems({ kind, contentSnapshot, signers, userId, businessId, transaction }) {
  if (kind !== 'sign') return { ok: true, requiredFor: () => null };
  const bySlot = signatureItemsBySlot(contentSnapshot);
  const missing = (signers || []).filter((s) => !bySlot.get(Number(s.slot))?.sign);
  if (!bySlot.size || missing.length) return { ok: false, code: 'signature_fields_required' };
  // 명단이 아닌 칸은 한 사람만 — 둘째 사람은 예전엔 조용히 문서 끝 영역으로 갔다(옛 번들이 group 을 떨어뜨린 문서도 여기 걸린다)
  const perSlot = new Map();
  for (const s of signers || []) perSlot.set(Number(s.slot), (perSlot.get(Number(s.slot)) || 0) + 1);
  for (const [slot, n] of perSlot) if (n > 1 && !bySlot.get(slot)?.group) return { ok: false, code: 'signature_slot_taken' };
  const { User, Business } = require('../models');
  const u = await User.findByPk(userId, { attributes: ['date_format', 'language'], transaction });
  const b = await Business.findByPk(businessId, { attributes: ['timezone'], transaction });
  const meta = {
    date_format: u?.date_format || null,
    locale: String(u?.language || 'ko').startsWith('en') ? 'en' : 'ko',
    tz: b?.timezone || 'Asia/Seoul',
  };
  return {
    ok: true,
    bySlot,
    requiredFor: (slot) => {
      const it = bySlot.get(Number(slot));
      // 명단 칸 — 그리기 한 칸만(readItemImages 가 이미지 올리기를 막는다). 이름·서명일은 명단 표가 그린다
      if (it && it.group) return { sign: 1, date: false, name: false, roster: true, ...meta };
      // captions — 칸마다 무엇을 넣을지(«사인»·«회사 스탬프»). 하나도 없으면 싣지 않는다(옛 요청과 같은 모양)
      return it ? { sign: it.sign, date: it.date, name: it.name, ...(it.captions.some(Boolean) ? { captions: it.captions } : {}), ...meta } : null;
    },
  };
}

/** 화면에 내보내는 모양 — 공개 서명·앱 안 서명 두 라우트가 같이 쓴다 */
function publicRequiredItems(ri) {
  if (!ri) return null;
  const captions = Array.isArray(ri.captions) ? ri.captions.map(captionOf) : null;
  return { sign: ri.sign, date: !!ri.date, name: !!ri.name, ...(ri.roster ? { roster: true } : {}), ...(captions && captions.some(Boolean) ? { captions } : {}) };
}

/** 서명자가 채운 서명 칸 이미지 전부(칸 순서) — 사인 + 회사 스탬프처럼 여럿이면 여러 장(2026-10-16).
 *  요약 자리(진행 표·완료 카드·받은 서명)가 첫 장(signature_image_b64)만 그려 «2개 했는데 1개» 로 보였다.
 *  옛 요청(item_images 없음)은 signature_image_b64 한 장. */
function signedImagesOf(sr) {
  const items = Array.isArray(sr && sr.item_images) ? sr.item_images : [];
  const list = items.map((it) => (it && typeof it.b64 === 'string' ? it.b64 : null)).filter(Boolean);
  if (list.length) return list;
  return sr && sr.signature_image_b64 ? [sr.signature_image_b64] : [];
}

module.exports = { signedImagesOf, readItemImages, signCountOf, signatureItemsBySlot, planRequiredItems, publicRequiredItems, captionOf };
