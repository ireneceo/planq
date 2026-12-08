// 접속 나라 판정 — IP → ISO 3166-1 두 글자(2026-12-08, 세 번째 언어를 데이터로 고르기).
//   데이터: DB-IP Country Lite(@ip-location-db/dbip-country-mmdb · CC BY 4.0 · 출처 표기 «IP Geolocation by DB-IP»
//   = 관리자 랜딩 방문 화면). 갱신 = 패키지 버전 올리기(월 1회면 충분 — 나라 단위라 오차 작다).
// ★ IP 는 이 함수 밖으로 나가지 않는다. 어디에도 저장하지 않고 나라 두 글자만 돌려준다.
// ★ 모르면 'ZZ'(사설·루프백·판정 실패·라이브러리 로드 실패). 나라 때문에 방문·가입 기록이 실패하면 안 된다 —
//   여기서는 절대 throw 하지 않는다.
const path = require('path');
const fs = require('fs');

const UNKNOWN = 'ZZ';
const CODE_RE = /^[A-Z]{2}$/;

let reader = null;
let loadTried = false;

function load() {
  if (loadTried) return reader;
  loadTried = true;
  try {
    const { Reader } = require('maxmind');
    const file = path.join(path.dirname(require.resolve('@ip-location-db/dbip-country-mmdb/package.json')), 'dbip-country.mmdb');
    // 동기 1회 읽기(8MB) — 서버 시작 뒤 첫 호출 때. 파일을 버퍼로 들고 있고 조회는 버퍼 위 트리 탐색이다.
    reader = new Reader(fs.readFileSync(file));
  } catch (e) {
    console.warn('[geoCountry] 나라 데이터 로드 실패 — 모두 ZZ 로 기록:', e.message);
    reader = null;
  }
  return reader;
}

/** IP 문자열 → 'KR'·'US'… / 모르면 'ZZ'. ::ffff:1.2.3.4 꼴도 받는다. */
function countryOf(ip) {
  try {
    let s = String(ip || '').trim();
    if (!s) return UNKNOWN;
    if (s.startsWith('::ffff:')) s = s.slice(7);
    const r = load();
    if (!r) return UNKNOWN;
    const hit = r.get(s);
    const code = hit && String(hit.country_code || '').toUpperCase();
    return code && CODE_RE.test(code) ? code : UNKNOWN;
  } catch {
    return UNKNOWN;
  }
}

module.exports = { countryOf, UNKNOWN };
