// notifylang — 알림·메일을 보내는 호출에 «언어 구분 없는 한국어» 가 들어가면 잡는다 (2026-12-29).
//   대상: dev-backend/{routes,services,middleware} 에서 이름이 notify… / sendNotificationEmail / alert… 인 호출의
//         title·body·ctaLabel·subject 값, 그리고 어디서든 ctaLabel 값(공용 묶음 객체).
//   값이 변수면 그 변수의 선언(같은 파일)까지 따라간다. 언어 구분 = tr(ko,en) · 함수 (lang)=>… · 언어로 가르는 조건식.
//   예외: 호출 바로 위(5줄 안) 또는 파일에 «notifylang-exempt: 까닭» — 플랫폼 관리자(우리 운영자)에게만 가는 알림.
//   못 잡는 것: 다른 파일의 함수가 만들어 돌려준 문자열(예: 문구 조립 헬퍼).
const fs = require('fs');
const path = require('path');

const HANGUL = /[가-힣]/;
const CALLEE = /^(_?notify\w*|sendNotificationEmail)$/;
const PLATFORM = /^notifyPlatformAdmins$/;
const PROPS = new Set(['title', 'body', 'ctaLabel', 'titleSpec']);
const LANGISH = /\b(en|ko|lang|language|locale|isEn|L)\b/;

function load(root) {
  const base = path.join(root, 'dev-frontend/node_modules/@babel');
  return { parser: require(path.join(base, 'parser')), traverse: require(path.join(base, 'traverse')).default };
}
const calleeName = (c) => (c.type === 'Identifier' ? c.name : (c.type === 'MemberExpression' && c.property.name) || '');

function scanSource(code, { parser, traverse }) {
  const ast = parser.parse(code, { sourceType: 'script', allowReturnOutsideFunction: true, errorRecovery: true });
  const lines = code.split('\n');
  const hits = new Map();
  let calls = 0;
  // 한국어 리터럴이 언어 구분 밖에 있으면 모은다
  const collect = (p, out, seen) => {
    const n = p.node;
    if (!n || seen.has(n)) return;
    seen.add(n);
    if (n.type === 'StringLiteral') { if (HANGUL.test(n.value)) out.push(n); return; }
    if (n.type === 'TemplateLiteral') {
      if (n.quasis.some((q) => HANGUL.test(q.value.cooked || ''))) out.push(n);
      p.get('expressions').forEach((e) => collect(e, out, seen));
      return;
    }
    if (/Function/.test(n.type)) return;
    if (n.type === 'CallExpression') {
      if (calleeName(n.callee) === 'tr') return;
      p.get('arguments').forEach((a) => collect(a, out, seen));
      return;
    }
    if (n.type === 'ConditionalExpression') {
      if (LANGISH.test(code.slice(n.test.start, n.test.end))) return;
      collect(p.get('consequent'), out, seen); collect(p.get('alternate'), out, seen);
      return;
    }
    if (n.type === 'LogicalExpression' || n.type === 'BinaryExpression') { collect(p.get('left'), out, seen); collect(p.get('right'), out, seen); return; }
    if (n.type === 'ObjectExpression') { p.get('properties').forEach((x) => x.node.type === 'ObjectProperty' && collect(x.get('value'), out, seen)); return; }
    if (n.type === 'MemberExpression') {
      // COPY.en / COPY[lang] 처럼 언어로 고르는 것은 통과, 그 밖의 표(titleMap[kind])는 표를 따라간다
      if (!LANGISH.test(code.slice(n.property.start, n.property.end))) collect(p.get('object'), out, seen);
      return;
    }
    if (n.type === 'Identifier') {
      const b = p.scope.getBinding(n.name);
      if (!b) return;
      if (b.path.isVariableDeclarator() && b.path.node.id.type === 'Identifier' && b.path.node.init) collect(b.path.get('init'), out, seen);
      b.constantViolations.forEach((v) => { if (v.isAssignmentExpression()) collect(v.get('right'), out, seen); });
      if (b.kind === 'param' && b.path.isObjectPattern()) {   // 구조분해 기본값 ({ ctaLabel = '…' })
        b.path.get('properties').forEach((x) => {
          const v = x.node.value;
          if (v && v.type === 'AssignmentPattern' && v.left.name === n.name) collect(x.get('value.right'), out, seen);
        });
      }
    }
  };
  const exempt = (line) => lines.slice(Math.max(0, line - 6), line).some((l) => /notifylang-exempt:/.test(l));
  const take = (valuePath, callLine) => {
    const out = [];
    collect(valuePath, out, new Set());
    for (const n of out) if (!exempt(callLine) && !exempt(n.loc.start.line)) hits.set(n.start, { line: n.loc.start.line, text: code.slice(n.start, n.end).replace(/\s+/g, ' ').slice(0, 70) });
  };
  const props = (objPath, callLine) => objPath.get('properties').forEach((x) => {
    if (x.node.type === 'ObjectProperty' && PROPS.has(x.node.key.name)) take(x.get('value'), callLine);
    if (x.node.type === 'SpreadElement') walkArg(x.get('argument'), callLine);
  });
  const walkArg = (a, callLine) => {
    if (a.isObjectExpression()) return props(a, callLine);
    if (a.isConditionalExpression()) { walkArg(a.get('consequent'), callLine); walkArg(a.get('alternate'), callLine); }
    if (a.isIdentifier()) { const b = a.scope.getBinding(a.node.name); if (b && b.path.isVariableDeclarator() && b.path.node.init) { const i = b.path.get('init'); if (!i.isIdentifier()) walkArg(i, callLine); } }
  };
  traverse(ast, {
    CallExpression(p) {
      const name = calleeName(p.node.callee);
      if (!CALLEE.test(name) || PLATFORM.test(name)) return;
      calls += 1;
      p.get('arguments').forEach((a) => walkArg(a, p.node.loc.start.line));
    },
    ObjectProperty(p) {
      if (p.node.key.name !== 'ctaLabel') return;
      // 플랫폼 관리자 알림 안의 버튼은 한국어로 둔다
      const call = p.findParent((x) => x.isCallExpression());
      if (call && PLATFORM.test(calleeName(call.node.callee))) return;
      take(p.get('value'), p.node.loc.start.line);
    },
  });
  return { calls, hits: [...hits.values()].sort((a, b) => a.line - b.line) };
}

function scan(root) {
  const babel = load(root);
  const bad = []; let calls = 0; let files = 0;
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== 'node_modules') walk(f); continue; }
      if (!e.name.endsWith('.js')) continue;
      const code = fs.readFileSync(f, 'utf8');
      if (!/notify|sendNotificationEmail|ctaLabel/.test(code)) continue;
      files += 1;
      const r = scanSource(code, babel);
      calls += r.calls;
      for (const h of r.hits) bad.push(`${path.relative(root, f)}:${h.line}: ${h.text}`);
    }
  };
  for (const d of ['routes', 'services', 'middleware']) walk(path.join(root, 'dev-backend', d));
  return { bad, calls, files };
}

module.exports = { scan, scanSource, load };
if (require.main === module) {
  const r = scan(process.env.PLANQ_GUARD_ROOT || path.join(__dirname, '../..'));
  console.log(r.bad.join('\n')); console.log(`호출 ${r.calls} · 파일 ${r.files} · 걸림 ${r.bad.length}`);
}
