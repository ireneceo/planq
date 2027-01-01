// 가드 sealed — 암호화한 예민 칸(기준표 how:'attr')을 우회하는 코드를 막는다 (2027-01-01 · D165 · docs/PRIVACY_ENCRYPTION_DESIGN.md)
//   ① 링크 열쇠를 모델 where 로 찾기(→ sealedAttrs.findByToken)  ② 전화 칸 LIKE(→ services/clientPhone)
//   ③ raw SQL 이 잠긴 칸을 고르거나 견주기 — 암호문이 나간다(비었나 IS NULL 은 됨)
//   실행 중에는 services/sealedAttrs 의 조회 검사와 응답 검사가 한 번 더 본다.
const fs = require('fs');
const path = require('path');

function walk(d, out = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p, out); else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}
const SELF = /services\/(sealedAttrs|clientPhone|auditRedact)\.js$/;

function scanText(raw, tables) {
  const src = raw.replace(/^(\s*)(\/\/|\*).*$/gm, '$1');   // 주석 줄은 뺀다(줄 번호는 그대로)
  const bad = [];
  const at = (i) => src.slice(0, i).split('\n').length;
  for (const m of src.matchAll(/where:\s*\{[^{}]*\b(?:invite_token|share_token|public_token|survey_token|download_token)(?::(?!\s*(?:\{|null))|\s*[,}])/g)) bad.push([at(m.index), '초대·공유 링크는 sealedAttrs.findByToken 으로 찾는다']);
  for (const m of src.matchAll(/\b(?:SignatureRequest|KbShareBundle|ReportShare|SurveyRecipient)\.find\w+\(\{\s*where:\s*\{[^{}]*\btoken\b(?!_)/g)) bad.push([at(m.index), '서명 링크는 sealedAttrs.findByToken 으로 찾는다']);
  for (const m of src.matchAll(/where:\s*\{\s*\[\w+\]:\s*(?:t|token|req\.params\.token)\b/g)) bad.push([at(m.index), '칸 이름을 변수로 받아 링크를 찾는다 — sealedAttrs.findByToken']);
  for (const m of src.matchAll(/\b(phone|mobile|billing_contact_phone|from_phone|phone_e164):\s*(like\b|\{\s*\[Op\.(like|substring|startsWith|in|eq)\])/g)) bad.push([at(m.index), `${m[1]} 은 암호화 칸 — services/clientPhone 으로 찾는다`]);
  // SQL 글자: 백틱·따옴표 안에서 그 표를 읽으며 칸 이름을 쓰는 곳
  for (const m of src.matchAll(/`[^`]*`|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g)) {
    const q = m[0];
    if (!/\b(SELECT|UPDATE|INSERT)\b/.test(q)) continue;
    for (const [table, cols] of Object.entries(tables)) {
      const from = q.match(new RegExp(`\\b(?:FROM|JOIN|UPDATE|INTO)\\s+${table}\\b(?:\\s+(?:AS\\s+)?([a-z]\\w*))?`, 'i'));
      if (!from) continue;
      const alias = from[1] && !/^(where|set|on|join|left|inner|order|group|limit|values)$/i.test(from[1]) ? from[1] : null;
      const single = (q.match(/\b(FROM|JOIN)\b/gi) || []).length <= 1;
      for (const c of cols) {
        const re = new RegExp(`${single ? '(?<![\\w.:])(?:' + (alias ? `${alias}\\.` : '') + ')?' : `\\b${alias || table}\\.`}\`?${c}\`?\\b(?!\\s+IS\\s+(?:NOT\\s+)?NULL)`, 'i');
        if (re.test(q)) bad.push([at(m.index), `raw SQL 이 잠긴 칸 ${table}.${c} 를 쓴다 — 모델로 읽는다`]);
      }
    }
  }
  return bad;
}

function checkSealed(root) {
  const { COLUMNS } = require(path.join(root, 'dev-backend/config/dataClassification.js'));
  const tables = {};
  for (const [k, e] of Object.entries(COLUMNS)) if (e.how === 'attr') { const [t, c] = k.split('.'); (tables[t] = tables[t] || []).push(c); }
  const bad = []; let n = 0;
  for (const dir of ['routes', 'services', 'middleware', 'utils']) {
    for (const f of walk(path.join(root, 'dev-backend', dir))) {
      if (SELF.test(f)) continue;
      n += 1;
      for (const [line, why] of scanText(fs.readFileSync(f, 'utf8'), tables)) bad.push(`${path.relative(root, f)}:${line} ${why}`);
    }
  }
  // 양성 대조 — 검사기가 눈을 뜨고 있나
  const probe = "Client.findOne({ where: { invite_token: t } }); x = { phone: like }; q = `SELECT c.phone FROM clients c`; SignatureRequest.findOne({ where: { token } }); Post.findOne({ where: { share_token: req.params.token, status: 'p' } }); M.findOne({ where: { [col]: t } }); ok = { where: { share_token: { [Op.ne]: null } } }";
  if (scanText(probe, tables).length !== 6) bad.push(`검사기 고장 — 대조군 6개 중 ${scanText(probe, tables).length}개만 잡음`);
  return { bad, n };
}
module.exports = { checkSealed };
