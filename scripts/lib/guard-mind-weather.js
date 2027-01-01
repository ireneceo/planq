// 가드 mindweather — 마음 날씨 기록은 본인만 본다 (D158 · docs/MIND_WEATHER_DESIGN.md 3절)
//   ① 모델·표 이름은 정해진 파일에서만 — 통계·검색·내보내기·AI·근태·관리자 응답이 부르면 실패
//   ② services/mindWeather 를 부르는 파일도 정해진 곳만(이름을 안 쓰고 함수로 읽어 가는 길)
//   ③ 기록 라우트·서비스 안에서 감사 기록·알림을 부르지 않는다
const fs = require('fs');
const path = require('path');

const NAME = /MindWeather(?:Entry|Pref|Workspace)\b|\bmind_weather_(?:entries|prefs|workspaces)\b/;
const USE = /(?:require\(|from\s+)['"][^'"]*\/mindWeather(?:\/[\w-]+)?['"]/;
const SPILL = /\b(?:writeAudit|logAudit|createAuditLog|AuditLog|notify\w*|sendMail|sendPush)\b/;
const CORE = /^dev-backend\/(?:routes\/mind_weather\.js|services\/mindWeather\/.+\.js)$/;
const NAME_OK = [CORE, /^dev-backend\/models\/(?:MindWeather\w+|index)\.js$/, /^dev-backend\/routes\/admin_mind_weather\.js$/, /^dev-backend\/config\/dataClassification\.js$/,
  /^dev-backend\/scripts\/(?:migrate-mind-weather|seal-secrets|check-mind-weather)\.js$/];
// 부르는 곳 → 부를 수 있는 것. 여기에 줄을 더하는 것은 «본인만 본다» 를 바꾸는 일이다.
const USE_OK = {
  'dev-backend/routes/auth.js': ['flag'],                  // /me 키(쓸 수 있나·시작했나)
  'dev-backend/server.js': ['cityWeather'],                // 도시 날씨 하루 한 번
  'dev-backend/services/accountAnonymize.js': ['entries'], // 탈퇴 때 행째 지움
  'dev-backend/scripts/seal-secrets.js': ['seal'],         // 열쇠 회전
  'dev-backend/scripts/check-mind-weather.js': ['*'],
};

function walk(d, out = []) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (['node_modules', '__pycache__', 'venv', '.venv', 'uploads', 'logs', 'data'].includes(e.name) || e.name.startsWith('.')) continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p, out); else if (/\.(?:js|py|sql)$/.test(e.name)) out.push(p);
  }
  return out;
}

function scan(rel, src) {
  const bad = [];
  src.split('\n').forEach((line, i) => {
    if (/^\s*(?:\/\/|\*|#)/.test(line)) return;
    if (NAME.test(line) && !NAME_OK.some((r) => r.test(rel))) bad.push(`${rel}:${i + 1} 마음 날씨 모델·표를 여기서 쓸 수 없다 — 본인만 보는 기록(D158)`);
    const use = line.match(USE);
    if (use && !CORE.test(rel)) {
      const mod = use[0].match(/mindWeather(?:\/([\w-]+))?/)[1] || 'index';
      const ok = USE_OK[rel] || [];
      if (!ok.includes('*') && !ok.includes(mod)) bad.push(`${rel}:${i + 1} services/mindWeather/${mod} 를 여기서 부를 수 없다(D158)`);
    }
    if (CORE.test(rel) && SPILL.test(line)) bad.push(`${rel}:${i + 1} 기록 쪽에서 감사 기록·알림을 부른다 — 남기지 않는다(D158)`);
  });
  return bad;
}

function checkMindWeather(root) {
  const bad = []; let n = 0;
  for (const top of ['dev-backend', 'q-note']) {
    if (!fs.existsSync(path.join(root, top))) continue;
    for (const f of walk(path.join(root, top))) { n += 1; bad.push(...scan(path.relative(root, f), fs.readFileSync(f, 'utf8'))); }
  }
  // 양성 대조 — 검사기가 눈을 뜨고 있나
  const probes = [
    ['dev-backend/routes/search.js', 'const r = await MindWeatherEntry.findAll({});'],
    ['dev-backend/services/usageAnalytics/x.js', "q('SELECT COUNT(*) FROM mind_weather_entries')"],
    ['dev-backend/services/agent/tools/x.js', "const e = require('../../mindWeather/entries');"],
    ['dev-backend/routes/auth.js', "const e = require('../services/mindWeather/entries');"],
    ['dev-backend/routes/mind_weather.js', "writeAudit({ action: 'x' });"],
  ];
  const caught = probes.filter(([f, s]) => scan(f, s).length === 1).length;
  if (caught !== probes.length) bad.push(`검사기 고장 — 대조군 ${probes.length}개 중 ${caught}개만 잡음`);
  return { bad, n };
}

module.exports = { checkMindWeather };
