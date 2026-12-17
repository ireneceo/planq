// 카카오톡·WhatsApp «대화 내보내기» 파일 → 메시지 줄 [{ at:Date|null, sender, text, key }]
//   설계 docs/messenger-integration/STEP2_INBOUND_FOUNDATION_DESIGN.md §6
//   ★ 저장하지 않는다 — 업무 후보를 뽑는 동안 메모리에서만 쓴다(2026-10-11 «풀어 넣지 않는다» 결정 위에 얹음 §0-1).
//   ★ 못 읽는 형식이면 조용히 틀린 결과를 내지 않고 { ok:false, reason:'unknown_format' } 로 멈춘다.
//   판정 머리줄은 프론트 utils/chatExport.ts 와 같은 기준(카톡 «님과 카카오톡 대화»·«저장한 날짜» · WA 줄 모양).
'use strict';
const crypto = require('crypto');

const MAX_UNPARSED_RATIO = 0.3;

// ── 시각 조립 ─────────────────────────────────────────
function hm(h, m, ampm) {
  let H = Number(h);
  const a = (ampm || '').toLowerCase().replace(/\./g, '').trim();
  if (a === '오후' || a === 'pm') { if (H < 12) H += 12; } else if ((a === '오전' || a === 'am') && H === 12) H = 0;
  return [H, Number(m)];
}
function mk(y, mo, d, H, M, S = 0) {
  y = Number(y); if (y < 100) y += 2000;
  const dt = new Date(y, Number(mo) - 1, Number(d), H, M, Number(S) || 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}
const EN_MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

// ── 줄 모양 ───────────────────────────────────────────
const LRM = /[\u200e\u200f\u202a-\u202e\ufeff]/g;
const P = {
  // 카톡 안드로이드: «2026년 12월 16일 오후 2:02, 홍길동 : 글» · 옛 «2026. 12. 16. 오후 2:02, 홍길동 : 글»
  kakaoAndroid: /^(\d{4})(?:년|\.)\s*(\d{1,2})(?:월|\.)\s*(\d{1,2})(?:일|\.)\s*(오전|오후)\s*(\d{1,2}):(\d{2}),\s*(.+?)\s:\s([\s\S]*)$/,
  // 카톡 영어 안드로이드: «Dec 16, 2026 at 2:02 PM, Hong : msg» · «December 16, 2026, 2:02 PM, Hong : msg»
  kakaoEn: /^([A-Za-z]{3,9})\s+(\d{1,2}),\s*(\d{4})(?:\s+at|,)\s+(\d{1,2}):(\d{2})\s*([AaPp][Mm]),\s*(.+?)\s:\s([\s\S]*)$/,
  // 카톡 PC: «[홍길동] [오후 2:02] 글» (날짜는 구분줄에서)
  kakaoPc: /^\[(.+?)\]\s\[(오전|오후|AM|PM|am|pm)\s?(\d{1,2}):(\d{2})\]\s([\s\S]*)$/,
  // 카톡 PC 날짜 구분줄: «--------------- 2026년 12월 16일 화요일 ---------------»
  kakaoPcDate: /^-{3,}\s*(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일.*-{3,}\s*$/,
  kakaoPcDateEn: /^-{3,}\s*(?:[A-Za-z]+,\s*)?([A-Za-z]{3,9})\s+(\d{1,2}),\s*(\d{4})\s*-{3,}\s*$/,
  // 카톡 맥 CSV: «2026-12-16 14:02:00,"홍길동","글"»
  kakaoCsv: /^(\d{4})-(\d{2})-(\d{2})\s(\d{2}):(\d{2})(?::(\d{2}))?,"((?:[^"]|"")*)","((?:[^"]|"")*)"?$/,
  // WA 안드로이드: «16/12/2026, 14:02 - 이름: 글» · «12/16/26, 2:02 PM - 이름: 글» · 한국어 «2026. 12. 16. 오후 2:02 - 이름: 글»
  waAndroid: /^(\d{1,4})[./-]\s?(\d{1,2})[./-]\s?(\d{1,4})\.?,?\s+(오전|오후)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?)?\s+-\s+(.+?):\s([\s\S]*)$/,
  // WA 아이폰: «[16/12/2026, 14:02:10] 이름: 글»
  waIos: /^\[(\d{1,4})[./-]\s?(\d{1,2})[./-]\s?(\d{1,4})\.?,?\s+(오전|오후)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?)?\]\s+(.+?):\s([\s\S]*)$/,
};
// 대화가 아닌 줄(보관 X, 판정 실패로도 세지 않음)
const NOISE = [
  /님과 카카오톡 대화\s*$/, /^(저장한 날짜|Date Saved)\s*:/, /^(Talk|Chat) with\s/i,
  /^-{3,}.*-{3,}$/, /^\d{4}년\s*\d{1,2}월\s*\d{1,2}일\s*[가-힣]*요일\s*$/,
  /님이 (들어왔습니다|나갔습니다|.+님을 초대했습니다)/, /^Date,User,Message$/i,
  /Messages and calls are end-to-end encrypted/i, /메시지와 통화는 종단간 암호화/,
];
// 대화이지만 업무 판단에 쓸 글이 없는 본문
const EMPTY_BODY = /^(사진|동영상|이모티콘|파일|음성메시지|<Media omitted>|<미디어 없음>|<미디어 파일 생략>|image omitted|video omitted|sticker omitted|audio omitted|삭제된 메시지입니다\.?|This message was deleted\.?|메시지가 삭제되었습니다\.?|null)$/i;

function detectApp(head) {
  if (/님과 카카오톡 대화|저장한 날짜\s*:|Date Saved\s*:/.test(head) || /^Date,User,Message/m.test(head)) return 'kakao';
  if (P.waAndroid.test(firstLines(head)) || P.waIos.test(firstLines(head))) return 'whatsapp';
  return null;
}
function firstLines(s) {
  return s.split(/\r?\n/).map((l) => l.replace(LRM, '')).filter((l) => P.waAndroid.test(l) || P.waIos.test(l))[0] || '';
}
function roomOf(head) {
  const k = head.replace(LRM, '').match(/^\s*(.+?)\s*님과 카카오톡 대화/m);
  if (k) return k[1].slice(0, 80);
  const e = head.replace(LRM, '').match(/^\s*(?:Talk|Chat) with\s+(.+?)\s*$/m);
  return e ? e[1].slice(0, 80) : null;
}

// WA 날짜 순서 추정: 앞·뒤 숫자 중 12 넘는 쪽이 일. 연도가 앞(4자리)이면 y/m/d.
function waOrder(rows) {
  let firstBig = 0; let secondBig = 0;
  for (const r of rows) { if (Number(r[0]) > 12 && Number(r[0]) < 100) firstBig++; if (Number(r[1]) > 12) secondBig++; }
  if (secondBig > firstBig) return 'mdy';
  return 'dmy';
}

// 줄 지문 — 파일과 무관(다시 내보낸 새 파일에서도 같은 줄은 같은 값 · Fable 차단 3). 앱·방 이름까지 넣어 다른 방의 같은 말은 다르게.
function lineKey(at, sender, text, app = '', room = '') {
  return 'f:' + crypto.createHash('sha1').update(`${app}\n${room}\n${at ? at.toISOString() : ''}\n${sender}\n${text}`).digest('hex').slice(0, 13);
}

/**
 * @param {string} raw 파일 글(UTF-8)
 * @returns {{ ok:true, app, room, messages:[{at,sender,text,key}], participants:string[], unparsed:number } | { ok:false, reason }}
 */
function parseChatExport(raw, opts = {}) {
  const text = String(raw || '').replace(/^\ufeff/, '');
  if (!text.trim()) return { ok: false, reason: 'empty' };
  const head = text.slice(0, 4096);
  const app = detectApp(head);
  if (!app) return { ok: false, reason: 'unknown_format' };

  const lines = text.split(/\r?\n/);
  const msgs = [];
  let unparsed = 0; let counted = 0;
  let pcDate = null;
  const waRaw = []; // WA 는 날짜 순서를 다 본 뒤 정한다

  const push = (m) => { msgs.push(m); };
  const cont = (l) => { const last = msgs[msgs.length - 1]; if (last) { last.text += `\n${l}`; return true; } return false; };

  for (const l0 of lines) {
    const l = l0.replace(LRM, '');
    if (!l.trim()) continue;
    if (NOISE.some((re) => re.test(l.trim()))) {
      let m;
      if ((m = l.trim().match(P.kakaoPcDate))) pcDate = [m[1], m[2], m[3]];
      else if ((m = l.trim().match(P.kakaoPcDateEn))) pcDate = [m[3], EN_MON[m[1].slice(0, 3).toLowerCase()], m[2]];
      continue;
    }
    counted++;
    let m;
    if (app === 'kakao') {
      if ((m = l.match(P.kakaoAndroid))) { const [H, M] = hm(m[5], m[6], m[4]); push({ at: mk(m[1], m[2], m[3], H, M), sender: m[7].trim(), text: m[8] }); continue; }
      if ((m = l.match(P.kakaoEn))) { const [H, M] = hm(m[4], m[5], m[6]); push({ at: mk(m[3], EN_MON[m[1].slice(0, 3).toLowerCase()], m[2], H, M), sender: m[7].trim(), text: m[8] }); continue; }
      if ((m = l.match(P.kakaoPc))) { const [H, M] = hm(m[3], m[4], m[2]); push({ at: pcDate ? mk(pcDate[0], pcDate[1], pcDate[2], H, M) : null, sender: m[1].trim(), text: m[5] }); continue; }
      if ((m = l.match(P.kakaoCsv))) { push({ at: mk(m[1], m[2], m[3], Number(m[4]), Number(m[5]), m[6]), sender: m[7].replace(/""/g, '"').trim(), text: m[8].replace(/""/g, '"') }); continue; }
    } else {
      if ((m = l.match(P.waIos)) || (m = l.match(P.waAndroid))) {
        waRaw.push([m[1], m[2], m[3], m[4] || m[8] || '', m[5], m[6], m[7]]);
        push({ at: null, _wa: waRaw.length - 1, sender: m[9].trim(), text: m[10] });
        continue;
      }
    }
    counted--; // 이어지는 줄은 실패로 세지 않는다
    if (!cont(l)) { counted++; unparsed++; }
  }

  if (app === 'whatsapp' && waRaw.length) {
    const yFirst = waRaw.filter((r) => String(r[0]).length === 4).length > waRaw.length / 2;
    const order = yFirst ? 'ymd' : waOrder(waRaw);
    for (const msg of msgs) {
      if (msg._wa == null) continue;
      const r = waRaw[msg._wa];
      const [H, M] = hm(r[4], r[5], r[3]);
      const [y, mo, d] = order === 'ymd' ? [r[0], r[1], r[2]] : order === 'mdy' ? [r[2], r[0], r[1]] : [r[2], r[1], r[0]];
      msg.at = mk(y, mo, d, H, M, r[6]);
      delete msg._wa;
    }
  }

  if (!msgs.length) return { ok: false, reason: 'unknown_format' };
  if (counted > 0 && unparsed / counted > MAX_UNPARSED_RATIO) return { ok: false, reason: 'unknown_format' };

  // 방 이름 — 카카오는 첫 줄, WhatsApp 은 파일 이름(«WhatsApp Chat with X» · «X 님과의 WhatsApp 채팅»). 못 알면 ''.
  const room = app === 'kakao' ? roomOf(head) : waRoomOf(opts.fileName);
  const out = [];
  const participants = new Set();
  for (const msg of msgs) {
    const body = String(msg.text || '').trim();
    participants.add(msg.sender);
    if (!body || EMPTY_BODY.test(body)) continue;
    out.push({ at: msg.at, sender: msg.sender, text: body, key: lineKey(msg.at, msg.sender, body, app, app === 'kakao' ? (room || '') : '') });   // WhatsApp 방 이름은 파일 이름에서 와서 올리는 길마다 달라진다 — 지문에 넣지 않는다
  }
  return { ok: true, app, room: room || null, messages: out, participants: [...participants], unparsed };
}

function waRoomOf(fileName) {
  const base = String(fileName || '').replace(/\.(txt|zip)$/i, '').trim();
  const m = base.match(/^WhatsApp (?:대화|chat) - (.+?) - \d{4}-\d{2}-\d{2}$/i) || base.match(/^WhatsApp Chat (?:with|-)\s*(.+)$/i) || base.match(/^(.+?)\s*님?과의 WhatsApp 채팅$/) || base.match(/^WhatsApp 채팅\s*[-–]\s*(.+)$/);
  return m ? m[1].trim().slice(0, 100) : '';
}

module.exports = { parseChatExport, lineKey };
