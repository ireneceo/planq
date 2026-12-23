// 커밋이 **플랫폼 관리자(/admin) 전용 변경**인지 바뀐 파일로 가른다 — 새 소식 작성기(make-release-note.js)가 쓴다 (2026-12-22).
//
// 왜: 제목 낱말만 보던 거름이 «feat(신규 고객)»·«feat(사용 통계)» 를 놓쳐, 관리자 메뉴 2개가 v1.70.40 새 소식에
//     고객 새 기능처럼 공개됐다(v1.70.35·37 의 «사용 통계» 도 같은 것). 제목은 메뉴가 늘 때마다 새지만 파일 자리는 안 샌다.
//
// 관리자 전용 = 관리자 파일이 하나 이상 있고, 다음 중 하나:
//   ① 나머지가 전부 «등록만 하는 파일»(라우터 표·메뉴·모델·server.js) 이거나 관리자 라우트에서만 부르는 서비스
//   ② 제목 괄호가 관리자 메뉴 이름과 같거나 «관리자…»·«SNS…»·«영상 공방…»·«광고 측정…» 으로 시작하고, 고객 화면(pages/)이 안 바뀜(스크립트만 바뀐 것 포함)
//      — 수집 코드·처리방침이 같이 바뀐 «사용 통계» 같은 커밋
//   ③ 제품 파일이 하나도 안 바뀜(스크립트·문서·영상 엔진뿐) — 고객 화면이 달라질 수 없다. 예외: 고객에게 가는 틀 시드(CUSTOMER_SEED)
//   ④ 서버는 안 부르고 스크립트만 부르는 서비스(예: services/welcomeBackMail.js — 우리가 손으로 보내는 메일) (③④ 2026-12-23)
// 헷갈리면 고객 쪽으로 둔다(빠뜨리지 않는다). 고객 화면·고객 라우트가 같이 바뀐 커밋은 남는다.
const { execFileSync } = require('child_process');

const PRODUCT = /^(dev-frontend\/(src|public|electron|ios|android)|dev-backend|q-note|desktop[^/]*|mobile[^/]*)\//;
const NOT_PRODUCT = /^dev-backend\/(scripts|tests?|__tests__|migrations)\/|(^|\/)package(-lock)?\.json$|\.md$/;
// services/(social|video|content) 와 그 라우트 = 플랫폼 마케팅 도구(SNS 자동 운영·영상 공방). 정기 작업이라 server.js 가 불러 «부르는 곳» 으로는 안 갈린다.
const ADMIN = /^dev-frontend\/src\/(pages|components)\/Admin\/|^dev-frontend\/src\/services\/admin[^/]*\.ts$|^dev-frontend\/public\/locales\/[^/]+\/admin\.json$|^dev-backend\/routes\/admin(_[^/]*)?\.js$|^dev-backend\/services\/admin[A-Z][^/]*\.js$|^dev-backend\/services\/(social|video|content)\/|^dev-backend\/routes\/(social_oauth|content_supply|video_worker)\.js$/;
const CUSTOMER_SEED = /^dev-backend\/scripts\/seed-(?!demo|appstore)/;
const NEUTRAL = /^dev-frontend\/src\/(App\.tsx|routes\/appRoutes\.tsx|config\/navMenus\.ts|components\/Layout\/ContentSkeleton\.tsx|i18n\.ts)$|^dev-frontend\/public\/locales\/[^/]+\/layout\.json$|^dev-backend\/(server\.js|models\/.*|config\/dataClassification\.js)$/;
const CUSTOMER_PAGE = /^dev-frontend\/src\/pages\/(?!Admin\/|Legal\/)/;

function createClassifier(repo, rev) {
  const git = (args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });

  // 서비스 파일 → 그것을 require 하는 파일들
  const requirers = new Map();
  const usedByScript = new Set();
  try {
    const out = git(['grep', '-E', "require\\(['\"]\\.", rev, '--', 'dev-backend/*.js', ':!dev-backend/tests']);
    for (const line of out.split('\n')) {
      const m = /^[^:]+:([^:]+):(.*)$/.exec(line);
      if (!m) continue;
      for (const r of m[2].matchAll(/require\(['"](\.[^'"]+)['"]\)/g)) {
        const base = require('path').posix.join(require('path').posix.dirname(m[1]), r[1]).replace(/\.js$/, '');
        for (const key of [`${base}.js`, `${base}/index.js`]) {
          if (/^dev-backend\/scripts\//.test(m[1])) { usedByScript.add(key); continue; }
          if (!requirers.has(key)) requirers.set(key, new Set());
          requirers.get(key).add(m[1]);
        }
      }
    }
  } catch { /* 못 읽으면 서비스는 고객 쪽으로 남는다 */ }

  const memo = new Map();
  // 부르는 곳이 전부 관리자 라우트(또는 그런 서비스)이거나, 스크립트만 부르는 서비스. server.js(정기 작업)가 부르면 아니다 — 고객에게도 도는 일일 수 있다.
  function adminOnlyService(file) {
    if (memo.has(file)) return memo.get(file);
    memo.set(file, true); // 서로 부르는 묶음 — 밖에서 부르는 곳이 가른다
    const from = [...(requirers.get(file) || [])].filter((f) => f !== file);
    const yes = from.length === 0 ? usedByScript.has(file) : from.every((f) => ADMIN.test(f) || (/^dev-backend\/services\//.test(f) && adminOnlyService(f)));
    memo.set(file, yes);
    return yes;
  }

  // 관리자 메뉴에만 있는 이름(워크스페이스 메뉴와 같은 이름은 뺀다)
  const adminLabels = new Set();
  try {
    const nav = JSON.parse(git(['show', `${rev}:dev-frontend/public/locales/ko/layout.json`])).nav || {};
    const menus = git(['show', `${rev}:dev-frontend/src/config/navMenus.ts`]);
    const own = new Set();
    for (const m of menus.matchAll(/labelKey: 'nav\.(\w+)', section: '(\w+)'/g)) (m[2] === 'admin' ? adminLabels : own).add(nav[m[1]]);
    for (const l of own) adminLabels.delete(l);
    adminLabels.delete(undefined);
  } catch { /* 이름 없이 파일로만 가른다 */ }

  return function isAdminOnly(subject, files) {
    const product = files.filter((f) => PRODUCT.test(f) && !NOT_PRODUCT.test(f));
    const isAdmin = (f) => ADMIN.test(f) || (/^dev-backend\/services\//.test(f) && adminOnlyService(f));
    const scope = ((/^\w+\(([^)]*)\)/.exec(subject) || [])[1] || '').trim();
    const adminTitle = adminLabels.has(scope) || /^(관리자|SNS|영상 공방|광고 측정)/.test(scope);
    if (product.length === 0) return adminTitle || !files.some((f) => CUSTOMER_SEED.test(f));
    if (!product.some(isAdmin)) return adminTitle && product.every((f) => NEUTRAL.test(f)); // 관리자 기능의 표·등록만 먼저 들어간 커밋
    if (product.every((f) => isAdmin(f) || NEUTRAL.test(f))) return true;
    return adminTitle && !product.some((f) => CUSTOMER_PAGE.test(f));
  };
}

module.exports = { createClassifier };
