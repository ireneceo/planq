// 가드 aiowner — AI 게이트웨이를 부르는 곳은 «누구 몫인지» 를 밝힌다 (2026-12-25 · docs/AI_COST_UNIFIED_DESIGN.md §7)
//   회사를 아는데도 안 적어 «워크스페이스 없음» 으로 쌓이던 것(예약 작업·요청 머리글 없는 길)을 새 AI 기능이 되풀이하지 않게.
//   callLLM·callLLMImage(…{ ctx: … }) · embedText(글, 몫) · callLLMJson/Cue 의 callLLM(…{ businessId … })
//   회사가 정말 없으면 ctx: { platform: true } · 요청 문맥을 따르면 되는 곳은 {} 를 적는다. 받은 llmOpts 를 펼치면 통과.
const fs = require('fs');
const path = require('path');

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

/** 여는 괄호부터 짝이 맞는 곳까지 · 문자열 안 괄호는 건너뛴다(템플릿은 통째로 문자열로 본다). */
function argText(src, open) {
  let depth = 0; let q = null; let commas = 0;
  for (let i = open; i < src.length; i += 1) {
    const ch = src[i];
    if (q) { if (ch === '\\') i += 1; else if (ch === q) q = null; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { q = ch; continue; }
    if (ch === '/' && src[i + 1] === '/') { const nl = src.indexOf('\n', i); if (nl < 0) break; i = nl; continue; }
    if ('([{'.includes(ch)) depth += 1;
    else if (')]}'.includes(ch)) { depth -= 1; if (depth === 0) return { text: src.slice(open, i + 1), commas }; } else if (ch === ',' && depth === 1) commas += 1;
  }
  return { text: src.slice(open), commas };
}

function scan(src) {
  const bad = []; let n = 0;
  const re = /(function\s+)?\b(callLLM|callLLMImage|callLLMJson|embedText|gatewayCall|gatewayEmbed)\(/g;
  let m;
  while ((m = re.exec(src))) {
    if (m[1]) continue;
    const lineStart = src.lastIndexOf('\n', m.index) + 1;
    if (/^\s*(\/\/|\*)/.test(src.slice(lineStart, m.index + 1)) || /\/\/ /.test(src.slice(lineStart, m.index))) continue;
    n += 1;
    const { text, commas } = argText(src, m.index + m[0].length - 1);
    const ok = m[2] === 'embedText' ? commas >= 1 : /\bctx\b|\bbusinessId\b|\.\.\.llmOpts\b/.test(text);
    if (!ok) bad.push({ line: src.slice(0, m.index).split('\n').length, fn: m[2] });
  }
  return { bad, n };
}

function checkAiOwner(root) {
  const dirs = ['dev-backend/routes', 'dev-backend/services', 'video-engine'].map((d) => path.join(root, d)).filter((d) => fs.existsSync(d));
  const bad = []; let n = 0;
  for (const f of dirs.flatMap((d) => walk(d))) {
    const r = path.relative(root, f);
    if (r === 'dev-backend/services/llm.js') continue;   // 게이트웨이 자신
    const s = scan(fs.readFileSync(f, 'utf8')); n += s.n;
    for (const b of s.bad) bad.push(`${r}:${b.line}: ${b.fn}() 에 누구 몫인지 없음 → ctx: { businessId } (우리 일이면 { platform: true })`);
  }
  // 허수아비 방지 — 심은 위반을 못 잡으면 가드가 눈을 감은 것이다
  if (scan("await callLLM({ purpose: 'x', messages })").bad.length !== 1 || scan('await embedText(q)').bad.length !== 1) bad.push('자가 시험 실패 — 심은 위반을 못 잡음');
  if (n < 30) bad.push(`호출을 ${n}곳밖에 못 찾음 — 이름이 바뀌었는지 볼 것`);
  return { bad, n };
}

module.exports = { checkAiOwner };
