// 비밀값 모양 — 서버·화면 공용 한 벌 (2026-12-17, docs/PLATFORM_SECURITY_DESIGN.md §5 «패턴은 한 곳에서»)
//
// Irene 12-17: «채팅에서 api키나 비번 같은 거 올려도 암호화 돼? … 우리 보안되는 걸 고객이 불안한 느낌 없게 살짝 살짝 알릴 수 없나?»
//
// 쓰는 곳 둘:
//   · 서버 services/secretMask.js — 외부 AI(Cue)로 나가기 전에 **가린다**(maskText). 넓게 잡는다 — 미탐은 유출, 오탐은 답 품질만 깎는다.
//   · 화면 pages/QTalk/useSecretSendGuard — 채팅을 보내기 전에 **한 줄 안내**(looksSecret). 막지 않는다.
//     안내는 오탐이 곧 «잔소리» 라 좁게 잡는다: 라벨 뒤 값에 숫자가 있어야 하고(«비밀번호 변경해 주세요» 는 아님),
//     뜻이 여럿인 낱말(token·pin·otp·credential·계정정보)은 빼고, 카드 번호는 룬 검사(Luhn)를 통과해야 한다.
// 화면(dev-frontend)이 이 파일을 빌드 때 가져온다(chartSvg.js·pqPageBlocks.js 와 같은 길 — 이 파일만 바뀐 배포는
// scripts/deploy-planq.sh 가 --skip-build 를 막는다). 타입은 옆의 .d.ts.
// ★ 사용자에게 보이는 낱말을 여기 두지 않는다(가림 표시 MASK 는 AI 프롬프트용 — 화면에 안 나간다).
(function (root) {
  'use strict';

  var MASK = '[비밀값 가림]';

  // 가림용 라벨(넓게) — 옛 secretMask.js 의 목록 그대로
  var MASK_LABELS = '비밀번호|비번|패스워드|암호|계정정보|인증번호|인증 코드|보안코드|핀번호|'
    + 'password|passwd|passphrase|secret|api[ _-]?key|token|otp|pin|credential';
  // 안내용 라벨(좁게) — 뜻이 여럿인 낱말 제외. 영어는 낱말 경계(«passwords are» 의 s 뒤 값은 잡지 않게).
  var WARN_LABELS = '비밀번호|비번|패스워드|암호|인증번호|보안코드|핀번호|'
    + '\\bpassword\\b|\\bpasswd\\b|\\bpw\\b|\\bpwd\\b|\\bpassphrase\\b|\\bsecret\\b|\\bapi[ _-]?key\\b';

  function labeledForMask() {
    return new RegExp(
      '(' + MASK_LABELS + ')'
      + '\\s*[:=]?\\s*["\'\\u201c]?([^\\s"\'\\u201d\\n]{4,})',
      'gi',
    );
  }
  // 라벨 + (: = 은 는 이 가)? + 숫자가 하나라도 든 4자 이상 값
  function labeledForWarn() {
    return new RegExp(
      '(?:' + WARN_LABELS + ')'
      + '\\s*(?:[:=]|은|는|이|가)?\\s*["\'\\u201c]?(?=[^\\s"\'\\u201d\\n]*\\d)[^\\s"\'\\u201d\\n]{4,}',
      'i',
    );
  }

  // 알려진 키 접두사 — 값 자체가 곧 비밀
  function keyShapes() {
    return [
      /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, // 개인키 덩어리(끝 줄이 잘렸으면 끝까지)
      /\bsk-[A-Za-z0-9_-]{16,}/g, // OpenAI 계열(sk-ant- 포함)
      /\bghp_[A-Za-z0-9]{20,}/g, // GitHub
      /\bAKIA[0-9A-Z]{12,}/g, // AWS access key
      /\bxox[baprs]-[A-Za-z0-9-]{10,}/g, // Slack
      /\bey[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g, // JWT
      /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}/gi, // Authorization 헤더 통째 붙여넣기
      /\bhttps?:\/\/[^\s/]+:[^\s/@]+@[^\s]+/gi, // URL 안 자격증명
    ];
  }
  // 번호류 — 카드번호(13~19자리, 구분자 허용) · 주민등록번호
  function cardShape() { return /\b(?:\d[ -]?){13,19}\b/g; }
  function residentShape() { return /\b\d{6}\s*[-–]\s*[1-4]\d{6}\b/g; }

  function luhnOk(digits) {
    var sum = 0; var dbl = false;
    for (var i = digits.length - 1; i >= 0; i -= 1) {
      var d = digits.charCodeAt(i) - 48;
      if (dbl) { d *= 2; if (d > 9) d -= 9; }
      sum += d; dbl = !dbl;
    }
    return sum % 10 === 0;
  }

  /** 외부 AI 로 보내기 전 가림 — { text, masked }. 옛 secretMask.maskSecrets 와 같은 결과. */
  function maskText(text) {
    if (!text || typeof text !== 'string') return { text: text || '', masked: 0 };
    var out = text;
    var n = 0;
    var bump = function () { n += 1; return MASK; };
    // ① 라벨 + 값 — 라벨은 남기고 값만
    out = out.replace(labeledForMask(), function (_m, label) { n += 1; return label + ': ' + MASK; });
    // ② 모양만으로 비밀인 것
    var shapes = keyShapes();
    for (var i = 0; i < shapes.length; i += 1) out = out.replace(shapes[i], bump);
    // ③ 번호류
    out = out.replace(cardShape(), bump);
    out = out.replace(residentShape(), bump);
    return { text: out, masked: n };
  }

  /** 보내기 전 안내가 필요한가 — 좁게(위 머리말). 던지지 않는다. */
  function looksSecret(text) {
    if (!text || typeof text !== 'string') return false;
    if (labeledForWarn().test(text)) return true;
    var shapes = keyShapes();
    for (var i = 0; i < shapes.length; i += 1) if (shapes[i].test(text)) return true;
    if (residentShape().test(text)) return true;
    var cards = text.match(cardShape()) || [];
    for (var j = 0; j < cards.length; j += 1) {
      var digits = cards[j].replace(/\D/g, '');
      if (digits.length >= 13 && digits.length <= 19 && luhnOk(digits)) return true;
    }
    return false;
  }

  /** 안내창에서 «비밀값으로 보내기» 로 넘어갈 때 설명·값을 미리 나눈다 — { label, value }.
   *  비밀 조각(라벨 뒤 값 · 키 모양 · 주민번호 · 룬 통과 카드번호) 하나만 값으로 빼고 나머지 글은 설명으로.
   *  조각이 둘 이상이거나 못 찾으면 전체를 값으로(설명은 빈 칸) — 비밀을 설명에 남기는 쪽으로 틀리지 않는다(Fable FIX 11). */
  function splitSecret(text) {
    var src = typeof text === 'string' ? text.trim() : '';
    if (!src) return { label: '', value: '' };
    var hits = [];
    var m = labeledForWarn().exec(src);
    if (m) {
      // 값 = 라벨·구분자(: = 은 는 이 가) 뒤 마지막 덩어리
      var vm = /(?:^|[\s:="'\u201c]|은|는|이|가)((?=[^\s"'\u201d\n:=]*\d)[^\s"'\u201d\n:=]{4,})$/.exec(m[0]);
      if (vm) hits.push({ start: m.index + m[0].length - vm[1].length, end: m.index + m[0].length });
    }
    var shapes = keyShapes();
    for (var i = 0; i < shapes.length; i += 1) {
      var r; var re = shapes[i];
      while ((r = re.exec(src)) !== null) hits.push({ start: r.index, end: r.index + r[0].length });
    }
    var rr; var res = residentShape();
    while ((rr = res.exec(src)) !== null) hits.push({ start: rr.index, end: rr.index + rr[0].length });
    var cr; var cre = cardShape();
    while ((cr = cre.exec(src)) !== null) {
      var dg = cr[0].replace(/\D/g, '');
      if (dg.length >= 13 && dg.length <= 19 && luhnOk(dg)) hits.push({ start: cr.index, end: cr.index + cr[0].replace(/\s+$/, '').length });
    }
    // 겹친 조각은 하나로
    hits.sort(function (a, b) { return a.start - b.start; });
    var merged = [];
    for (var k = 0; k < hits.length; k += 1) {
      var last = merged[merged.length - 1];
      if (last && hits[k].start < last.end) last.end = Math.max(last.end, hits[k].end);
      else merged.push({ start: hits[k].start, end: hits[k].end });
    }
    if (merged.length !== 1) return { label: '', value: src };
    var value = src.slice(merged[0].start, merged[0].end).trim();
    var label = (src.slice(0, merged[0].start) + ' ' + src.slice(merged[0].end)).replace(/\s+/g, ' ').replace(/[\s:=]+$/, '').trim();
    if (!value || looksSecret(label)) return { label: '', value: src };
    return { label: label, value: value };
  }

  /** 모든 AI 호출의 마지막 문에서 쓰는 가림 — 정확하게(2027-01-01 · D165). { text, masked }
   *  maskText 는 일부러 넓어(띄어 쓴 숫자 13자리 = 카드, «암호화해서» = 암호+값) 모든 호출에 걸면 날짜·금액·주소가 망가진다.
   *  여기는 값에 숫자가 든 «라벨+값» · 키 모양 · 룬 통과 카드 · 주민번호만. 주소(://) 안의 글자는 건드리지 않는다(링크가 깨진다).
   *  put(값) = 그 자리에 넣을 글자(되돌릴 자리표를 만들 때). 없으면 MASK. */
  function maskPrecise(text, put) {
    if (!text || typeof text !== 'string') return { text: text, masked: 0 };
    var n = 0;
    var slot = function (v) { if (v.indexOf(MASK) === 0 || /^\u27e6S\d+\u27e7/.test(v)) return v; n += 1; return put ? put(v) : MASK; };
    var inUrl = function (src, at) { return /:\/\/[^\s"'<>()]*$/.test(src.slice(Math.max(0, at - 300), at)); };
    var out = text;
    var shapes = keyShapes();
    for (var i = 0; i < shapes.length; i += 1) {
      out = out.replace(shapes[i], function (m) { var at = arguments[arguments.length - 2]; var s = arguments[arguments.length - 1]; return inUrl(s, at) ? m : slot(m); });
    }
    out = out.replace(residentShape(), function (m) { return slot(m); });
    out = out.replace(cardShape(), function (m, at, s) {
      var tail = /[ -]+$/.exec(m); var body = tail ? m.slice(0, -tail[0].length) : m; var d = body.replace(/\D/g, '');
      return d.length >= 13 && d.length <= 19 && luhnOk(d) && !inUrl(s, at) ? slot(body) + (tail ? tail[0] : '') : m;
    });
    // 라벨 + 구분자 + 값. 구분자 없이 붙은 값은 숫자가 있어야 하고, «: =» 뒤 값은 기호·숫자·영문 섞임이면 잡는다. HTML·JSON 따옴표는 남긴다.
    var re = new RegExp('((?:' + WARN_LABELS + '|\\b(?:otp|access[ _-]?token|refresh[ _-]?token|token|credential)\\b)["\'\\u201d]?(?:\\s*(?:[:=]|은|는|이|가)\\s*|\\s+)["\'\\u201c]?)([^\\s"\'\\u201d<>,]{4,})', 'gi');
    out = out.replace(re, function (m, label, v, at, s) {
      if (inUrl(s, at) || /^https?:/i.test(v)) return m;
      var core = v.replace(/[.)\]}]+$/, '');
      var ok = /\d/.test(core) || (/[:=]\s*["'\u201c]?$/.test(label) && /^[\x21-\x7e]+$/.test(core) && /[!@#$%^&*?]/.test(core));
      if (!ok || core.length < 4) return m;
      return label + slot(core) + v.slice(core.length);
    });
    return { text: out, masked: n };
  }

  var api = { MASK: MASK, maskPrecise: maskPrecise, maskText: maskText, looksSecret: looksSecret, splitSecret: splitSecret };
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.PqSecretPatterns = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
