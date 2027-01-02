#!/usr/bin/env node
/**
 * PlanQ — 불변식 정적 가드 (guard-invariants)
 *
 * CLAUDE.md 에 글로만 박제돼 "사람이 기억해야 지켜지던" 불변식을 자동 검출로 전환.
 * health-check.js(런타임) · scripts/e2e(브라우저/카나리)와 3축을 이루는 정적 게이트.
 *
 * 사용법:
 *   node scripts/guard-invariants.js                    # 전체 검사 (exit 0=통과, 1=위반, 2=자체오류)
 *   node scripts/guard-invariants.js --category=mock    # 특정 카테고리만
 *   node scripts/guard-invariants.js --update-baseline  # 래칫 베이스라인 재기록 (위반 정리 후에만!)
 *   node scripts/guard-invariants.js --verbose          # 위반 상세 전체 출력
 *
 * 게이트 방식 2종:
 *   [LOCK]    회귀 잠금 — 존재해야 하는 것이 사라지면 실패 (notify/broadcast/costGuard/owner 가드)
 *   [RATCHET] 래칫 — 기존 부채는 베이스라인으로 동결, "증가"만 실패 (i18n/tenant/pagination/godfile)
 *             부채를 줄였으면 --update-baseline 으로 조여서 되돌아가지 못하게 박제.
 *
 * 카테고리:
 *   mock        — mock/dummy 데이터 잔재 0건 (CLAUDE.md 최상위 원칙, 하드 게이트)
 *   i18n        — 한국어 하드코딩 래칫 (t() 폴백·주석 제외)
 *   tenant      — routes/ findAll·findAndCountAll 중 business_id/scope 마커 없는 호출 래칫
 *   pagination  — GET list 라우트 파일 중 parsePagination/limit 없는 파일 래칫
 *   notify      — 메시지·status 전이 라우트 파일의 notify 호출 잠금 (CLAUDE.md §13)
 *   broadcast   — 데이터 변경 라우트 파일의 socket broadcast 잠금 (CLAUDE.md §16-b)
 *   finance     — invoices.js assertInvoiceMutationOwner 잠금 (PERMISSION_MATRIX §5.10)
 *   costguard   — 외부비용 라우트의 costGuard 잠금 (운영 안정성 §1)
 *   godfile     — 신규 god-file 차단 래칫 (라우트 500줄 / 컴포넌트 800줄, 기존은 동결)
 *   docfresh    — 핵심 문서 신선도 (경고만, 실패 아님)
 *
 * 커버리지 메모 (다른 축이 담당하는 불변식 — 여기 없다고 미커버 아님):
 *   raw <select>/PlanQSelect·POS색·네이티브팝업 → health-check.js frontend 카테고리
 *   표시명 applyMemberDisplayName 누락           → scripts/e2e/canary-crawl.js (런타임 카나리)
 *   L1 파일 스코프                               → scripts/e2e/canary-l1.js
 *   멀티테넌트 런타임 403                        → scripts/e2e/canary-tenant.js
 */

const fs = require('fs');
const path = require('path');

const cp = require('child_process');
// 배포는 «마지막 커밋의 사본» 을 검사한다(scripts/make-deploy-snapshot.sh) — 그때만 PLANQ_GUARD_ROOT 로 사본을 가리킨다.
const ROOT = process.env.PLANQ_GUARD_ROOT || '/opt/planq';
const BASELINE_PATH = path.join(ROOT, 'scripts/guards-baseline.json');

// ── CLI ──────────────────────────────────────────
const args = process.argv.slice(2);
const opts = {
  category: null,
  update: args.includes('--update-baseline'),
  verbose: args.includes('--verbose'),
};
for (const a of args) if (a.startsWith('--category=')) opts.category = a.split('=')[1];

const c = {
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
  gray: (s) => `\x1b[90m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
};

// ── 파일 유틸 ─────────────────────────────────────
function walk(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name.startsWith('.') || e.name === '__tests__') continue;
      walk(full, exts, out);
    } else if (exts.some((x) => e.name.endsWith(x))) out.push(full);
  }
  return out;
}
const rel = (f) => f.replace(ROOT + '/', '');
const read = (f) => fs.readFileSync(f, 'utf-8');

// ── 베이스라인 ───────────────────────────────────
let baseline = {};
try { baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf-8')); } catch { baseline = {}; }
// 기존 베이스라인에서 출발한다 — 빈 객체에서 시작하면 이번 실행에서 돌지 않은 카테고리
//   (예: `--category=i18n --update-baseline`) 의 키가 통째로 사라져, 파일을 덮어쓰는 순간
//   tenant·pagination·godfile 래칫이 베이스 0 으로 리셋된다(= 가드가 조용히 죽는다).
//   실제로 그렇게 95줄이 날아간 적이 있다. 돌린 카테고리만 갱신하고 나머지는 보존한다.
const newBaseline = { ...baseline };
newBaseline._comment = '래칫 베이스라인 — guard-invariants.js --update-baseline 으로만 갱신. 수동 편집 금지.';
newBaseline._updated = new Date().toISOString().slice(0, 10);

/**
 * 래칫 판정 공통기: current = { 파일: 위반수 }, key = 베이스라인 키.
 * 실패 = 파일별 위반수가 베이스라인 초과 또는 베이스라인에 없는 파일에서 신규 발생.
 */
function ratchet(key, current, sampleLines) {
  newBaseline[key] = current;
  const base = baseline[key] || {};
  const fails = [];
  let improved = 0;
  for (const [f, n] of Object.entries(current)) {
    const b = base[f] ?? 0;
    if (n > b) fails.push(`${f}: ${b} → ${n} (+${n - b})`);
    else if (n < b) improved++;
  }
  const curTotal = Object.values(current).reduce((a, b) => a + b, 0);
  const baseTotal = Object.values(base).filter((v) => typeof v === 'number').reduce((a, b) => a + b, 0);
  return { fails, curTotal, baseTotal, improved, sampleLines };
}

// ── 결과 수집 ─────────────────────────────────────
const results = []; // { category, name, ok, warnOnly, detail: [] }
function report(category, name, ok, detail = [], warnOnly = false) {
  results.push({ category, name, ok, detail, warnOnly });
}

// ═══════════════════════════════════════════════
// 1. mock — 하드 게이트 0건 (CLAUDE.md 🚫 mock 데이터 절대 금지)
// ═══════════════════════════════════════════════
function checkMock() {
  const targets = [
    ...walk(`${ROOT}/dev-frontend/src`, ['.ts', '.tsx']),
    ...walk(`${ROOT}/dev-backend/routes`, ['.js']),
    ...walk(`${ROOT}/dev-backend/services`, ['.js']),
    ...walk(`${ROOT}/dev-backend/models`, ['.js']),
    ...walk(`${ROOT}/dev-backend/middleware`, ['.js']),
  ];
  const re = /\bmock[A-Z_]\w*|\bdummyData\b|\bDUMMY_DATA\b|\bMOCK_[A-Z]/;
  const hits = [];
  for (const f of targets) {
    read(f).split('\n').forEach((l, i) => {
      const t = l.trim();
      if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
      if (re.test(l)) hits.push(`${rel(f)}:${i + 1}: ${t.slice(0, 90)}`);
    });
  }
  report('mock', 'mock/dummy 데이터 잔재 0건 (하드 게이트)', hits.length === 0, hits);
}

// ═══════════════════════════════════════════════
// 2. i18n — 한국어 하드코딩 래칫
//    memory feedback_i18n_tdefault_not_hardcoding: t() 폴백은 하드코딩 아님 → 제외.
// ═══════════════════════════════════════════════
function checkI18n() {
  const files = walk(`${ROOT}/dev-frontend/src`, ['.ts', '.tsx']);
  const re = /(['"`])[^'"`]*[가-힣][^'"`]*\1/;
  const current = {};
  const samples = [];
  for (const f of files) {
    let n = 0;
    // ★ 여러 줄 주석 **상태**를 추적한다. 옛 코드는 각 줄을 독립 검사해 블록 주석의 **첫 줄만**
    //   주석으로 인식했다 — 둘째 줄부터 따옴표 안에 한국어를 인용하면(예: 옛 동작을 설명하려고
    //   "…" 로 옮겨 적을 때) 하드코딩으로 오탐했다. 오탐은 `--update-baseline` 을 부르고,
    //   그 순간 **진짜 부채가 같이 통과**한다 — 가드가 조용히 죽는 경로다.
    let inBlock = false;
    const srcAll = read(f);
    // ★ 번역 함수 **별칭**도 t() 다. `const { t: tp } = useTranslation('qproject')` 처럼 한 파일에서
    //   여러 네임스페이스를 쓸 때 별칭이 붙는데, 옛 검사는 `t(` 만 알아서 `tp('키','기본값')` 를
    //   전부 하드코딩으로 셌다. 오탐이 쌓이면 --update-baseline 을 부르고, 그 순간 진짜 부채가
    //   같이 통과한다 (memory feedback_guard_must_be_falsified). 별칭은 파일에서 읽어 정확히 좁힌다.
    const aliases = new Set(['t']);
    // ★ 2026-09-22 — `{ t: tl }` 만 읽고 **`{ t: tl, i18n }` 는 못 읽었다.**
    //   닫는 중괄호를 바로 요구해서, 구조분해에 속성이 하나만 더 있어도 별칭을 놓쳤다.
    //   그러면 그 파일의 `tl('key', '한국어')` 가 **전부 하드코딩으로 세어진다** —
    //   규격을 지킨 코드가 래칫을 올리는 것이다(memory feedback_guard_punishes_conformant_code).
    //   실측: QProjectPage.tsx 는 `{ t: tl, i18n }` 이라 정상 호출 11건이 부채로 동결돼 있었다.
    for (const m of srcAll.matchAll(/\{[^{}]*\bt\s*:\s*([A-Za-z_$][\w$]*)[^{}]*\}\s*=\s*useTranslation/g)) {
      aliases.add(m[1]);
    }
    // ★ 지역 래퍼도 t() 다 — `const tr = (k, fb) => t(k, fb)` 처럼 기본값을 넘기기 쉽게 감싼 것.
    //   구조분해 별칭만 알던 옛 검사는 이걸 전부 하드코딩으로 셌다(StorageSettings 한 파일에서만 52건).
    //   오탐이 쌓이면 --update-baseline 을 부르고, 그 순간 **진짜 부채가 같이 통과**한다.
    //   ★ 좁게 인정한다 — 화살표 본문이 곧바로 t( 또는 이미 아는 별칭을 부르는 경우만.
    for (const m of srcAll.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=\s*\([^)]*\)(?::[^=]*)?\s*=>\s*(?:\([^)]*\)\s*)?([A-Za-z_$][\w$]*)\s*\(/g)) {
      if (aliases.has(m[2])) aliases.add(m[1]);
    }
    // ★ 2026-09-24 — **인자로 받은 번역기**도 t() 다.
    //   `useFolderEditing({ ..., tr })` 처럼 상위가 넘겨 주는 경우 이 파일 안에는 선언이 없어
    //   위 두 규칙이 못 본다. 그러면 `tr('key', '한국어')` 가 전부 하드코딩으로 세어져
    //   **규격을 지킨 코드가 래칫을 올린다**(memory feedback_guard_punishes_conformant_code).
    //   실측 2026-09-24: useFolderEditing.tsx 에서 정상 호출 4건이 신규 위반으로 잡혔다.
    //   ★ 좁게 인정한다 — 첫 인자가 `k`/`key`(string) 이고 **string 을 돌려주는** 서명만.
    //     `format: (n: number) => string` 같은 것까지 인정하면 그 안에 진짜 하드코딩이 숨는다.
    //   ★ 옵셔널(`tr?: (k: string) => string`)도 같다 — 2026-09-24 Fable 반증 D 에서
    //     `?:` 를 안 받아 **규격 지킨 옵셔널 prop 이 다시 처벌**됐다(+9). 한 글자를 연다.
    for (const m of srcAll.matchAll(/\b([A-Za-z_$][\w$]*)\s*\??\s*:\s*\(\s*(?:k|key)\s*:\s*string[^)]*\)\s*=>\s*string\b/g)) {
      aliases.add(m[1]);
    }
    const callRe = new RegExp(`\\b(?:${[...aliases].join('|')})\\(`);
    srcAll.split('\n').forEach((l, i) => {
      const t = l.trim();
      if (inBlock) {
        if (t.includes('*/')) inBlock = false;
        return;   // 닫는 줄까지는 주석
      }
      // JSX 주석 `{/* … */}` 도 주석이다.
      if (t.startsWith('//') || t.startsWith('*')) return;
      if (t.startsWith('/*') || t.startsWith('{/*')) {
        if (!t.includes('*/')) inBlock = true;   // 같은 줄에서 안 닫히면 블록 진입
        return;
      }
      if (!re.test(l)) return;
      // t() 폴백·i18n 키·콘솔로그·주석성 라벨 제외
      if (callRe.test(l) || /i18nKey|defaultValue|console\.(log|warn|error|info)/.test(l)) return;
      n++;
      if (samples.length < 8) samples.push(`${rel(f)}:${i + 1}: ${t.slice(0, 80)}`);
    });
    if (n > 0) current[rel(f)] = n;
  }
  const r = ratchet('i18n', current);
  const detail = r.fails.length ? [...r.fails, ...(opts.verbose ? samples : [])] : [];
  report('i18n', `한국어 하드코딩 래칫 (현재 ${r.curTotal} / 베이스 ${r.baseTotal})`, r.fails.length === 0, detail);
  if (r.improved > 0 && r.fails.length === 0) {
    report('i18n', `부채 ${r.improved}개 파일 감소 — --update-baseline 으로 조이기 권장`, true, [], true);
  }
}

// ═══════════════════════════════════════════════
// 2c. fontpx — font-size 하드코딩 px 차단 (fail-closed, 베이스 0)
//     앱 전체 글자는 rem 이고 루트 배율(services/fontScale)이 글자만 키운다.
//     px 로 쓰면 **그 요소만 배율을 안 따라간다** — 사용자에겐 "일부 글자만 안 커진다" 로 보인다.
//     전환 시점(2026-08-30)에 잔재가 0 이므로 래칫이 아니라 **0 고정 하드 게이트**로 건다.
//     실제로 이 구멍으로 셀렉트 값 전부가 13px 에 멈춰 있었다(Fable 게이트에서 발각).
// ═══════════════════════════════════════════════
function checkFontPx() {
  const files = walk(`${ROOT}/dev-frontend/src`, ['.ts', '.tsx', '.css']);
  const hits = [];
  for (const f of files) {
    const srcAll = read(f);
    let inBlock = false;
    srcAll.split('\n').forEach((l, i) => {
      const t = l.trim();
      if (inBlock) { if (t.includes('*/')) inBlock = false; return; }
      if (t.startsWith('//') || t.startsWith('*')) return;
      if (t.startsWith('/*') || t.startsWith('{/*')) { if (!t.includes('*/')) inBlock = true; return; }
      // ① CSS 선언  font-size: 13px      ② JSX 인라인  fontSize: 13 / '13px' / {13}
      // ③ 동적       font-size: ${...}px
      const bad =
        /font-size:\s*[0-9.]+px/.test(l) ||
        /fontSize:\s*['"`]?[0-9.]+px/.test(l) ||
        /fontSize:\s*[0-9.]+\s*[,}]/.test(l) ||
        /fontSize=\{[0-9.]+\}/.test(l) ||
        /font-size:\s*\$\{[^}]*\}px/.test(l) ||
        // ④ 축약형  font: 600 13px/1.4 sans   (Fable 게이트 후속 지적 — 지금 잔재 0 일 때 막아둔다)
        /(^|[^-])font:\s*[^;{}]*[0-9.]+px/.test(l);
      if (bad) hits.push(`${rel(f)}:${i + 1}: ${t.slice(0, 90)}`);
    });
  }
  report('fontpx', `font-size 하드코딩 px 0건 (rem 전환 유지 · 하드 게이트)`, hits.length === 0, hits.slice(0, 12));
}

// ═══════════════════════════════════════════════
// iosstack — -webkit-overflow-scrolling:touch 금지 (2026-10-17)
//   아이폰은 이 값이 붙은 스크롤 상자를 별도 층으로 만들어, 그 안의 fixed 상세 패널이 바깥 앱 머리줄 아래에 깔린다
//   (업무 상세 제목이 머리줄에 가려진 운영 신고). 크롬은 무시해서 화면 검사로는 안 잡힌다 — 그래서 소스로 막는다.
// ═══════════════════════════════════════════════
function checkIosStack() {
  const files = walk(`${ROOT}/dev-frontend/src`, ['.ts', '.tsx', '.css']);
  const hits = [];
  for (const f of files) {
    read(f).split('\n').forEach((l, i) => {
      const t = l.trim();
      if (t.startsWith('//') || t.startsWith('*')) return;
      if (/-webkit-overflow-scrolling:\s*touch|WebkitOverflowScrolling:\s*['"]touch/.test(l)) hits.push(`${rel(f)}:${i + 1}: ${t.slice(0, 90)}`);
    });
  }
  report('iosstack', '-webkit-overflow-scrolling:touch 0건 (아이폰에서 상세 패널이 앱 머리줄 아래로 깔림 · 하드 게이트)', hits.length === 0, hits.slice(0, 12));
}

// ═══════════════════════════════════════════════
// popuptop — 앱 머리줄(z 99) 위층으로 뜨는 화면 덮개는 --pq-popup-top 에서 시작한다 (2026-10-18)
//   Irene: "최상위 헤더를 팝업들도 모바일에서 열릴 땐 가리면 안돼." — position:fixed + 화면 맨 위(inset:0·top:0) + z-index>99 인
//   styled 블록은 폰에서 PlanQ 머리줄을 덮는다. 기준선 토큰(--pq-popup-top · --pq-panel-top)을 쓰거나 아래 허용 목록에 이유와 함께 둔다.
// ═══════════════════════════════════════════════
const POPUPTOP_ALLOW = {
  'components/Auth/PairCodePrompt.tsx': '로그인 코드 입력 — 앱 셸 밖에서도 뜬다',
  'components/Common/ImageLightbox.tsx': '이미지 전체 화면 보기',
  'components/Common/ImpersonateBanner.tsx': '대리 로그인 경고 띠(맨 위 고정이 목적)',
  'components/Common/TermsReacceptModal.tsx': '약관 재동의 — 앱 전체를 막는 문',
  'components/Common/UserInfoPopover.tsx': '투명 바깥클릭 막(보이지 않는다)',
  'components/Common/CueHelpDrawer.tsx': '투명 바깥클릭 막(보이지 않는다)',
  'pages/QBill/InvoiceDetailDrawer.tsx#MenuBackdrop': '투명 바깥클릭 막(보이지 않는다)',
  'pages/QBill/PublicInvoicePage.tsx': '공개 화면 — 앱 머리줄 없음',
  'pages/QDocs/PublicSignPage.styles.ts': '공개 화면 — 앱 머리줄 없음',
  'pages/QCalendar/QCalendarPage.tsx#LoadingBar': '2px 로딩 막대',
  // ★ 예외(2026-12-21 Fable 설계 B·C4·C5 · Irene «권고대로») — «집중 보기» 는 사용자가 ⤢ 로 직접 켠 화면 전체 판이라 폰 앱 머리줄도 덮는다
  //   (⤡ · Esc · 뒤로로 끝남, 상태바 자리는 --pq-safe-top 로 비움). 이 판 하나만 — 다른 덮개는 여전히 --pq-popup-top 에서 시작한다.
  'components/Common/focusShell.tsx#focusFullCss': '집중 보기 판(사용자가 켠 화면 전체) — 앱 머리줄도 덮는 예외',
};
function checkPopupTop() {
  const files = walk(`${ROOT}/dev-frontend/src`, ['.ts', '.tsx']);
  const hits = [];
  // css`` 조각도 본다 — 화면 전체 판이 조각(focusFullCss)으로 옮겨 다니면 styled 블록만 보는 검사에 안 걸린다(2026-12-21).
  const re = /(?:const|export const)\s+(\w+)\s*=\s*(?:styled[^`]*|css)`([^`]*)`/g;
  for (const f of files) {
    const s = read(f); const r = rel(f).replace(/^dev-frontend\/src\//, '');
    let m; re.lastIndex = 0;
    while ((m = re.exec(s))) {
      const body = m[2];
      if (!/position:\s*fixed/.test(body)) continue;
      if (!/inset:\s*0\s*;|(^|[;\s{])top:\s*0(px)?\s*[;!]/m.test(body)) continue;
      const z = Number((body.match(/z-index:\s*(\d+)/) || [])[1] || 0);
      if (z <= 99) continue;
      // ★ «토큰을 어딘가 쓴다» 로 면제하지 않는다 — 높이 공식에만 토큰이 있고 top 이 0 이면 그대로 덮는다(양성 대조군이 잡았다).
      //   위 조건(inset:0 · top:0 이 블록에 남아 있음) 자체가 결함이다.
      if (POPUPTOP_ALLOW[r] || POPUPTOP_ALLOW[`${r}#${m[1]}`]) continue;
      if (/^components\/Layout\/MainLayout\.tsx$|^components\/Tab\//.test(r)) continue;   // 앱 머리줄·사이드바·탭바 자신
      hits.push(`${r}:${s.slice(0, m.index).split('\n').length} ${m[1]} (z ${z})`);
    }
  }
  report('popuptop', '머리줄 위층 화면 덮개는 --pq-popup-top 에서 시작 (폰에서 PlanQ 머리줄을 가리지 않음 · 하드 게이트)', hits.length === 0, hits.slice(0, 12));
}

// ═══════════════════════════════════════════════
// floatplace — 떠 있는 창 자리를 손으로 «앵커 아래 + N» 으로 계산하는 코드 래칫 (2026-11-23)
//   Irene: «아이디 누르면 프로필이 아래 잘려. 데스크탑앱에서 어디에서든 클릭 후 뜨는 화면들 잘리는 일 없게 통합 조치».
//   사람 카드(UserInfoPopover)·도움말(HelpDot)·표 행 메뉴·«/» 명령·달력이 각자 `rect.bottom + 6` 으로 펴서
//   화면 아래쪽(작은 데스크탑 앱 창)에서 잘렸다. 자리는 popoverAnchor.placeFloating 한 함수
//   (useFloatingPanel·usePopoverAnchor·FloatingMenu). 이미 뒤집기·높이 맞춤을 손으로 하는 곳은 베이스라인 동결.
//   정말 손 계산이어야 하면 그 줄에 `// floatplace-ok: <이유>`.
// ═══════════════════════════════════════════════
function checkFloatPlace() {
  const files = walk(`${ROOT}/dev-frontend/src`, ['.ts', '.tsx']);
  const current = {}; const samples = [];
  for (const f of files) {
    const r = rel(f);
    if (/components\/Common\/popoverAnchor\.ts$/.test(r)) continue;
    const lines = read(f).split('\n'); let n = 0;
    lines.forEach((ln, i) => {
      if (!/\b\w+\.bottom\s*\+\s*[\w(]/.test(ln)) return;
      if (/floatplace-ok:/.test(ln) || /^\s*(\/\/|\*)/.test(ln)) return;
      n++;
      if (samples.length < 12) samples.push(`${r}:${i + 1}`);
    });
    if (n) current[r] = n;
  }
  const rt = ratchet('floatplace', current, samples);
  report('floatplace', `떠 있는 창 손 계산 자리 래칫 — 새 것은 placeFloating (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal})`,
    rt.fails.length === 0, rt.fails.length ? [...rt.fails, ...samples] : (opts.verbose ? samples : []));
}

// ═══════════════════════════════════════════════
// dropdownclip — 칸 안에 `position:absolute; top:100%` 로 붙인 메뉴 래칫 (2026-10-27)
//   Irene: «추진과제 그룹 드롭다운이 업무가 가장 아래에 있으면 잘려버려 … 여기 저기 이런 같은 문제».
//   목록·패널은 overflow 상자라 그 안에 절대배치로 편 메뉴는 상자 끝에서 잘린다(맨 아래 행·항목이 많을 때).
//   새 메뉴는 components/Common/FloatingMenu(또는 usePopoverAnchor·useFloatingPanel) 로 body 에 띄운다 —
//   자리(위로 뒤집기·높이 맞춤·가로 접기)는 popoverAnchor.placeFloating 한 함수.
//   남은 것(헤더 메뉴처럼 자르는 상자가 없는 자리)은 베이스라인으로 동결. 정말 칸 안이어야 하면 블록 안에
//   `/* dropdown-inline-ok: <이유> */` 를 적는다.
// ═══════════════════════════════════════════════
function checkDropdownClip() {
  const files = walk(`${ROOT}/dev-frontend/src`, ['.ts', '.tsx']);
  const current = {}; const samples = [];
  // css`` 조각도 본다 — 화면 전체 판이 조각(focusFullCss)으로 옮겨 다니면 styled 블록만 보는 검사에 안 걸린다(2026-12-21).
  const re = /(?:const|export const)\s+(\w+)\s*=\s*(?:styled[^`]*|css)`([^`]*)`/g;
  for (const f of files) {
    const s = read(f); const r = rel(f);
    let m; re.lastIndex = 0; let n = 0;
    while ((m = re.exec(s))) {
      const body = m[2];
      if (!/position:\s*absolute/.test(body)) continue;
      if (!/(^|[;\s{'])(top|bottom):\s*(calc\(\s*)?100%/m.test(body)) continue;
      if (/dropdown-inline-ok:/.test(body)) continue;
      n++;
      if (samples.length < 12) samples.push(`${r}:${s.slice(0, m.index).split('\n').length} ${m[1]}`);
    }
    if (n) current[r] = n;
  }
  const rt = ratchet('dropdownclip', current, samples);
  report('dropdownclip', `칸 안 절대배치 메뉴 래칫 — 새 메뉴는 FloatingMenu (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal})`,
    rt.fails.length === 0, rt.fails.length ? [...rt.fails, ...samples] : (opts.verbose ? samples : []));
}

// enterime — 엔터를 `e.key === 'Enter'` 로 직접 비교하는 곳 래칫 (2026-11-11)
//   한글 조합 중 엔터는 «확정» 이다 — 직접 비교하면 «안녕하세» 까지 쓴 글이 저장·전송된다.
//   `isComposing` 만 보는 것도 모자라다(keyCode 229 를 같이 봐야 한다). 판정은 utils/imeKey 한 곳:
//   isEnterAction(e) / isComposingEvent(e). 같은 줄에 그 판정이 있으면 세지 않는다.
//   memory feedback_ime_enter_needs_guard · UI_DESIGN_GUIDE §1.8
function checkEnterIme() {
  const files = walk(`${ROOT}/dev-frontend/src`, ['.ts', '.tsx']);
  const current = {}; const samples = [];
  const re = /\.key\s*===?\s*['"]Enter['"]|['"]Enter['"]\s*===?\s*\w+\.key|nativeEvent\.isComposing/;
  for (const f of files) {
    const r = rel(f);
    if (r.endsWith('utils/imeKey.ts')) continue;
    let n = 0;
    read(f).split('\n').forEach((l, i) => {
      const t = l.trim();
      if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
      if (!re.test(l)) return;
      if (/isEnterAction\(|isComposingEvent\(/.test(l)) return;
      n++;
      if (samples.length < 20) samples.push(`${r}:${i + 1}: ${t.slice(0, 100)}`);
    });
    if (n) current[r] = n;
  }
  const rt = ratchet('enterime', current, samples);
  report('enterime', `엔터 직접 비교 래칫 — utils/imeKey 의 isEnterAction 을 쓴다 (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal})`,
    rt.fails.length === 0, rt.fails.length ? [...rt.fails, ...samples] : (opts.verbose ? samples : []));
}

// ═══════════════════════════════════════════════
// 2b. parity — locales ko/en 키 패리티 래칫 + i18n.ts ns 등록 하드 게이트
//     "기획 단계부터 ko/en 동시 작성" (CLAUDE.md 다국어 필수) 자동 검출.
// ═══════════════════════════════════════════════
function flattenKeys(obj, prefix = '', out = []) {
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (v && typeof v === 'object') flattenKeys(v, prefix + k + '.', out);
    else out.push(prefix + k);
  }
  return out;
}
function checkParity() {
  const koDir = `${ROOT}/dev-frontend/public/locales/ko`;
  const enDir = `${ROOT}/dev-frontend/public/locales/en`;
  const koFiles = fs.readdirSync(koDir).filter((f) => f.endsWith('.json')).sort();
  const enFiles = fs.readdirSync(enDir).filter((f) => f.endsWith('.json')).sort();

  // (1) 파일 목록 일치 — 하드 게이트
  const onlyKo = koFiles.filter((f) => !enFiles.includes(f));
  const onlyEn = enFiles.filter((f) => !koFiles.includes(f));
  report('parity', 'locales ko/en 네임스페이스 파일 일치 (하드 게이트)', onlyKo.length + onlyEn.length === 0,
    [...onlyKo.map((f) => `ko에만 존재: ${f}`), ...onlyEn.map((f) => `en에만 존재: ${f}`)]);

  // (2) i18n.ts ns 배열 등록 — 하드 게이트 (JSON 있는데 미등록 = silent 미번역)
  const i18nSrc = read(`${ROOT}/dev-frontend/src/i18n.ts`);
  const unregistered = koFiles.map((f) => f.replace('.json', '')).filter((ns) => !new RegExp(`['"]${ns}['"]`).test(i18nSrc));
  report('parity', 'i18n.ts ns 배열 등록 (하드 게이트)', unregistered.length === 0,
    unregistered.map((ns) => `locales/${ns}.json 존재하나 i18n.ts ns 배열에 미등록`));

  // (3) 키 패리티 — 래칫 (기존 누락은 동결, 신규 누락만 실패)
  const current = {};
  const samples = [];
  for (const f of koFiles) {
    if (!enFiles.includes(f)) continue;
    try {
      const ko = new Set(flattenKeys(JSON.parse(read(path.join(koDir, f)))));
      const en = new Set(flattenKeys(JSON.parse(read(path.join(enDir, f)))));
      const missEn = [...ko].filter((k) => !en.has(k));
      const missKo = [...en].filter((k) => !ko.has(k));
      const n = missEn.length + missKo.length;
      if (n > 0) {
        current[f] = n;
        missEn.slice(0, 3).forEach((k) => samples.push(`${f}: en 누락 키 "${k}"`));
        missKo.slice(0, 3).forEach((k) => samples.push(`${f}: ko 누락 키 "${k}"`));
      }
    } catch (e) { current[f] = 9999; samples.push(`${f}: JSON parse 실패 — ${e.message}`); }
  }
  const r = ratchet('parity_keys', current);
  const detail = r.fails.length ? [...r.fails, ...samples] : (opts.verbose ? samples : []);
  report('parity', `ko/en 키 패리티 래칫 (불일치 ${r.curTotal}키 / 베이스 ${r.baseTotal}키)`, r.fails.length === 0, detail);

  // (4) **양쪽 다 없는 키** — 래칫.
  //   (3) 은 ko↔en 을 서로 비교하므로 **둘 다 없는 키는 영원히 못 잡는다.** 그런 키는 코드의
  //   `defaultValue`(한국어)로 떨어져 **영어 사용자 화면에 한국어가 그대로 뜬다** — 오류도 경고도 없다.
  //   2026-09-05 Fable 게이트가 잡은 실사례: 일정 등록 모달의 참석자 안내 두 줄이 en 화면에 한국어.
  //   그때 (3) 은 초록이었다. 그래서 여기서 **사전에 아예 없는 키**를 따로 센다.
  const srcRoot = `${ROOT}/dev-frontend/src`;
  const dict = {};
  for (const f of koFiles) {
    try { dict[f.replace('.json', '')] = JSON.parse(read(path.join(koDir, f))); } catch { /* (3) 이 이미 보고 */ }
  }
  const lookup = (o, k) => k.split('.').reduce((a, part) => ((a && typeof a === 'object') ? a[part] : undefined), o);
  // 복수형은 i18next 가 `_one`/`_other` 접미사로 저장한다 — 어느 쪽이든 있으면 있는 키다.
  const has = (d, k) => lookup(d, k) !== undefined
    || lookup(d, `${k}_one`) !== undefined || lookup(d, `${k}_other`) !== undefined;
  const tsFiles = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const fp = path.join(d, e.name);
      if (e.isDirectory()) walk(fp);
      else if (/\.tsx?$/.test(e.name)) tsFiles.push(fp);
    }
  })(srcRoot);
  const missingByFile = {};
  const missSamples = [];
  for (const f of tsFiles) {
    const src = read(f);
    // 파일이 선언한 네임스페이스로만 판정한다 — 여러 ns 를 섞어 쓰는 파일은 건너뛴다(오탐 방지).
    const nsAll = [...src.matchAll(/useTranslation\(\s*'([a-z_]+)'/g)].map((m) => m[1]);
    if (nsAll.length !== 1) continue;
    const d = dict[nsAll[0]];
    if (!d) continue;
    let n = 0;
    for (const m of src.matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) {
      const k = m[1];
      if (has(d, k)) continue;
      // `t('key', { ns: 'common' })` 처럼 **다른 네임스페이스를 지정한 호출**이 있다 —
      //   파일이 선언한 ns 만 보면 그런 키를 "없다" 고 잘못 센다(Fable 재게이트 지적).
      //   어느 사전에든 있으면 통과시킨다. 잡는 것은 "**어디에도 없는 키**" 다.
      if (Object.values(dict).some((other) => has(other, k))) continue;
      n++;
      if (missSamples.length < 10) missSamples.push(`${rel(f)}: 사전에 없는 키 "${nsAll[0]}:${k}"`);
    }
    if (n > 0) missingByFile[rel(f)] = n;
  }
  const r2 = ratchet('parity_missing_keys', missingByFile);
  const detail2 = r2.fails.length ? [...r2.fails, ...missSamples] : (opts.verbose ? missSamples : []);
  report('parity', `ko/en 양쪽 다 없는 t() 키 래칫 (현재 ${r2.curTotal} / 베이스 ${r2.baseTotal})`, r2.fails.length === 0, detail2);
}

// ═══════════════════════════════════════════════
// 3. tenant — routes/ 의 list 쿼리 business_id/scope 마커 래칫
//    Sequelize WHERE 수동 강제 환경 — 신규 무마커 쿼리 유입만 차단 (기존은 베이스라인 동결).
// ═══════════════════════════════════════════════
const NON_TENANT_MODELS = new Set([
  'User', 'RefreshToken', 'PlatformSetting', 'PlatformSettings',
  'HelpArticle', 'HelpCategory', 'PushLog', 'EmailLog', 'ContactInquiry',
  'Plan', 'DocumentTemplate', 'Payment',
  // 내 명함·받은 명함(2026-10-17) — **계정 소유**라 business_id 가 없다. 모든 조회는 user_id: req.user.id(routes/name_cards.js).
  'NameCard', 'SavedNameCard',
  // 배포별 개발 현황 — business_id 가 없는 플랫폼 공통. platform_admin 라우터 전역 가드로 막는다.
  'DevStatusReport',
  // Cue 질문 분석(2026-10-07) — 원장에 business_id 가 **일부러 없다**(개인·워크스페이스 비식별). platform_admin 라우터 전역 가드.
  'CueQuestionTopic', 'CueQuestionRaw',
  // SNS 발송(2026-10-22) — PlanQ 회사 마케팅 도구, business_id 없는 플랫폼 공통. routes/admin_social.js 가 platform_admin 으로 막는다.
  'SocialAccount', 'SocialPost', 'SocialPostLog',
  // SNS 소재 세트(2026-12-13 · SNS_LANG_CAROUSEL §3) — 같은 마케팅 도구의 플랫폼 공통 표.
  'SocialDraftSet',
  // 시연 영상 공방(2026-11-04) — PlanQ 회사 마케팅 도구, business_id 없는 플랫폼 공통. routes/admin_videos.js 가 platform_admin 으로 막는다.
  'VideoProject', 'VideoVersion', 'VideoJob', 'VideoSetting',
  // 공개 영상(2026-12-06) — 같은 마케팅 도구의 플랫폼 공통 표(business_id 없음). 관리자 라우터는 platform_admin, 공개 라우터는 published 술어 한 함수.
  'MarketingVideo',
]);
// 호출 스니펫 안에서 "테넌트 스코프 처리됨" 으로 인정하는 마커
const TENANT_MARKERS = /business_id|businessId|listWhere|Where\(scope|scope\)|attachWorkspaceScope|canAccess|req\.workspace|findByPk/;

function extractCallSnippet(src, idx) {
  // idx = '(' 위치. 괄호 균형으로 호출 인자 스니펫 추출 (최대 2500자)
  let depth = 0;
  for (let i = idx; i < Math.min(src.length, idx + 2500); i++) {
    if (src[i] === '(') depth++;
    else if (src[i] === ')') { depth--; if (depth === 0) return src.slice(idx, i + 1); }
  }
  return src.slice(idx, idx + 2500);
}

function checkTenant() {
  const files = walk(`${ROOT}/dev-backend/routes`, ['.js']);
  const current = {};
  const samples = [];
  for (const f of files) {
    const src = read(f);
    const re = /\b([A-Z]\w+)\.(findAll|findAndCountAll)\s*\(/g;
    let m; let n = 0;
    while ((m = re.exec(src)) !== null) {
      const model = m[1];
      if (NON_TENANT_MODELS.has(model)) continue;
      if (model === 'Promise' || model === 'Op') continue;
      const snippet = extractCallSnippet(src, re.lastIndex - 1);
      // 스니펫 자체 또는 직전 30줄 컨텍스트에 스코프 마커가 있으면 통과
      const before = src.slice(Math.max(0, m.index - 1800), m.index);
      if (TENANT_MARKERS.test(snippet) || TENANT_MARKERS.test(before)) continue;
      n++;
      const line = src.slice(0, m.index).split('\n').length;
      if (samples.length < 10) samples.push(`${rel(f)}:${line}: ${model}.${m[2]}(...) — business_id/scope 마커 없음`);
    }
    if (n > 0) current[rel(f)] = n;
  }
  const r = ratchet('tenant', current);
  const detail = r.fails.length ? [...r.fails, ...samples] : (opts.verbose ? samples : []);
  report('tenant', `무스코프 list 쿼리 래칫 (현재 ${r.curTotal} / 베이스 ${r.baseTotal})`, r.fails.length === 0, detail);
}

// ═══════════════════════════════════════════════
// 4. pagination — GET list 파일 단위 래칫 (CLAUDE.md List 라우트 pagination 표준)
// ═══════════════════════════════════════════════
function checkPagination() {
  const files = walk(`${ROOT}/dev-backend/routes`, ['.js']);
  const current = {};
  for (const f of files) {
    const src = read(f);
    const hasGetList = /router\.get\([^)]*\)/.test(src) && /\.findAll\s*\(/.test(src);
    if (!hasGetList) continue;
    const hasPagination = /parsePagination|paginatedResponse/.test(src);
    const hasLimit = /\blimit\s*[:,]/.test(src);
    if (!hasPagination && !hasLimit) current[rel(f)] = 1;
  }
  const r = ratchet('pagination', current);
  report('pagination',
    `pagination/limit 없는 GET list 파일 래칫 (현재 ${Object.keys(current).length}개 / 베이스 ${Object.keys(baseline.pagination || {}).length}개)`,
    r.fails.length === 0, r.fails.map((x) => x + ' — parsePagination+paginatedResponse 적용 필요'));
}

// ═══════════════════════════════════════════════
// 5. notify — 잠금 (CLAUDE.md 운영 안정성 §13: 메시지/status 전이 라우트는 notify 강제)
//    사이클 N+13 실회귀: projects.js 메시지 라우트 + task_workflow.js 7 라우트 notify 누락 → OS push 0.
// ═══════════════════════════════════════════════
const NOTIFY_LOCKED = [
  'dev-backend/routes/conversations.js',
  'dev-backend/routes/projects.js',
  // 업무 전이의 notify 는 라우트가 아니라 **행동 계층**에 있다 (D-3) — 사람도 Cue 도 같은 문을 지나므로
  //   여기를 잠가야 Cue 경로의 알림 누락까지 같이 막힌다. 라우트만 잠그면 Cue 가 우회한다.
  'dev-backend/services/actions/task_actions.js',
  'dev-backend/services/taskTransition.js',
  'dev-backend/routes/tasks.js',
  'dev-backend/routes/invoices.js',
  // 서명·확인의 notify 는 #239 분리 후 **공용 코어**에 있다 (routes/signatures.js 와
  //   routes/signature_confirm.js 가 같은 문을 지난다). 위 task_actions 와 같은 이유로 코어를 잠근다 —
  //   라우트만 잠그면 확인 경로가 우회한다.
  'dev-backend/services/signatureCore.js',
  'dev-backend/routes/calendar.js',
  // Q sale 알림의 단일 착지점 — 여기가 비면 계정 요청·답 안 한 문의가 아무에게도 안 간다
  'dev-backend/services/saleNotify.js',
];
function checkNotify() {
  const missing = [];
  for (const f of NOTIFY_LOCKED) {
    const full = path.join(ROOT, f);
    if (!fs.existsSync(full)) { missing.push(`${f}: 파일 없음 (이동했으면 guard-invariants.js NOTIFY_LOCKED 갱신)`); continue; }
    if (!/\bnotify(Many)?\s*\(/.test(read(full))) missing.push(`${f}: notify()/notifyMany() 호출 소멸 — §13 회귀 (push 0건 위험)`);
  }
  report('notify', `메시지·전이 라우트 notify 잠금 (${NOTIFY_LOCKED.length}개 파일)`, missing.length === 0, missing);
}

// ═══════════════════════════════════════════════
// 6. broadcast — 잠금 (CLAUDE.md 운영 안정성 §16-b: 변경 라우트 socket broadcast 강제)
// ═══════════════════════════════════════════════
const BROADCAST_LOCKED = [
  'dev-backend/routes/tasks.js',
  // 업무 전이의 broadcast 도 행동 계층에 있다 (D-3)
  'dev-backend/services/actions/task_actions.js',
  'dev-backend/routes/conversations.js',
  'dev-backend/routes/posts.js',
  'dev-backend/routes/files.js',
  'dev-backend/routes/invoices.js',
  'dev-backend/routes/calendar.js',
  'dev-backend/routes/projects.js',
  // Q sale — 고객 저장·단계 변경·상담 기록은 팀이 같이 보는 화면이다(목록·상세가 즉시 따라간다)
  'dev-backend/routes/sale.js',
];
function checkBroadcast() {
  const missing = [];
  for (const f of BROADCAST_LOCKED) {
    const full = path.join(ROOT, f);
    if (!fs.existsSync(full)) { missing.push(`${f}: 파일 없음 (이동했으면 BROADCAST_LOCKED 갱신)`); continue; }
    if (!/io\.to\(|broadcast/.test(read(full))) missing.push(`${f}: io.to()/broadcast 소멸 — §16 회귀 ("리프레시해야 보임" 호소 재발)`);
  }
  report('broadcast', `변경 라우트 socket broadcast 잠금 (${BROADCAST_LOCKED.length}개 파일)`, missing.length === 0, missing);
}

// 6-a. broadcast payload — «방송은 신호만» 래칫 (0-C C-2, 2026-10-08)
//   행 전체(`x.toJSON()`)를 방에 뿌리면 자격증명(invite_token)·영업 메모·금액이 메뉴 권한 없는 멤버에게도 간다.
//   기존 부채(메시지·청구서·이슈 등)는 동결하고 늘어나는 것만 막는다. 두 모양을 센다:
//     ① emit(…, x.toJSON())  — 직접
//     ② const data = x.toJSON ? x.toJSON() : x;  다음 3줄 안에 .emit(  — 변수로 한 번 거쳐 보내는 모양(옛 broadcastClient)
function checkBroadcastPayload() {
  const files = [
    ...walk(`${ROOT}/dev-backend/routes`, ['.js']),
    ...walk(`${ROOT}/dev-backend/services`, ['.js']),
  ];
  const current = {};
  const samples = [];
  for (const f of files) {
    const lines = read(f).split('\n');
    let n = 0;
    lines.forEach((l, i) => {
      const t = l.trim();
      if (t.startsWith('//') || t.startsWith('*')) return;
      let hit = /\.emit\([^;]*\.toJSON\(/.test(l);
      if (!hit && /=\s*\w+\.toJSON\s*\?\s*\w+\.toJSON\(\)/.test(l)) {
        hit = lines.slice(i + 1, i + 4).some((x) => /\.emit\(/.test(x));
      }
      //   ③ const fullJson = full.toJSON();  … 15줄 안에 emit(…, fullJson) — 변수 이름으로 나중에 보내는 모양
      //      (Fable 2026-10-08: chatPost 가 이 모양이라 ①② 둘 다 못 셌다). 같은 변수의 emit 은 줄마다 센다.
      if (!hit) {
        const m = /(?:const|let|var)\s+(\w+)\s*=\s*\w+\.toJSON\(\)\s*;/.exec(l);
        if (m) {
          const re = new RegExp(`\\.emit\\([^;]*\\b${m[1]}\\b`);
          const k = lines.slice(i + 1, i + 16).filter((x) => re.test(x)).length;
          if (k) { n += k; if (samples.length < 12) samples.push(`${rel(f)}:${i + 1}: ${t.slice(0, 90)} (emit ×${k})`); }
        }
      }
      if (hit) { n += 1; if (samples.length < 12) samples.push(`${rel(f)}:${i + 1}: ${t.slice(0, 90)}`); }
    });
    if (n) current[rel(f)] = n;
  }
  const rt = ratchet('broadcastpayload', current, samples);
  report('broadcast', `방송 payload 통째 직렬화 래칫 — 신호만 보낸다 (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal})`,
    rt.fails.length === 0, rt.fails.length ? rt.fails : rt.sampleLines);
}

// 6-a'. projectroom — 프로젝트 방은 직원/고객 둘이다. 방송은 반드시 services/projectRoom.emitProject 로 (2026-10-09 보안점검)
//   `io.to(\`project:…\`)` 를 직접 쓰면 고객 방(`:client`)을 건너뛰거나, 반대로 고객이 다시 직원 방에 들어오게
//   고치는 순간 행 전체(공수·내부 메모·이슈)가 고객 소켓에 간다. 하드 게이트(베이스라인 없음).
function checkProjectRoom() {
  const files = [
    ...walk(`${ROOT}/dev-backend/routes`, ['.js']),
    ...walk(`${ROOT}/dev-backend/services`, ['.js']),
    `${ROOT}/dev-backend/server.js`,
  ];
  const bad = [];
  for (const f of files) {
    if (rel(f).endsWith('services/projectRoom.js')) continue;
    read(f).split('\n').forEach((l, i) => {
      const t = l.trim();
      if (t.startsWith('//') || t.startsWith('*')) return;
      if (/\.(to|in)\(\s*[`'"]project:/.test(l)) bad.push(`${rel(f)}:${i + 1}: ${t.slice(0, 100)}`);
    });
  }
  report('broadcast', `프로젝트 방 직접 송신 0 — emitProject 한 문 (${bad.length}건)`, bad.length === 0, bad);
}

// 6-a''. convbroadcast — 대화방 사건(새 메시지·반응·업무 후보)을 워크스페이스 방으로 직접 보내지 않는다 (2026-10-09 D3)
//   사적 대화방은 참여자만 보므로 `business:` 방으로 보내면 목록을 막아도 본문이 전원 소켓에 간다.
//   services/convBroadcast.emitConvWide 한 문 — 사적 방은 참여자 user 방으로, 그 밖은 종전대로. 하드 게이트.
// 6-a'''. payrollroom — 급여 신호(payroll:* · payslip:*)는 개인 방(user:N)으로만 (2026-10-15, docs/PAYROLL_DESIGN.md §5.2-5)
//   business 방으로 보내면 급여가 있다는 사실 자체가 전원에게 간다. 하드 게이트.
//   ★ 같은 줄에 `.to(\`user:` 가 있어야 한다 — 방을 변수로 넘기면 판정할 수 없으니 그 모양 자체를 막는다.
function checkPayrollRoom() {
  const files = [...walk(`${ROOT}/dev-backend/routes`, ['.js']), ...walk(`${ROOT}/dev-backend/services`, ['.js'])];
  const bad = [];
  let n = 0;
  for (const f of files) {
    read(f).split('\n').forEach((l, i) => {
      const t = l.trim();
      if (t.startsWith('//') || t.startsWith('*')) return;
      if (!/\.emit\(\s*'(payroll|payslip):/.test(l)) return;
      n += 1;
      if (!/\.to\(\s*`user:/.test(l)) bad.push(`${rel(f)}:${i + 1}: ${t.slice(0, 100)}`);
    });
  }
  report('broadcast', `급여 신호는 개인 방으로만 (${n}곳 · 위반 ${bad.length})`, bad.length === 0 && n > 0, n === 0 ? ['급여 신호 발신 지점을 하나도 못 찾았다 — 검사가 아무것도 안 재고 있다'] : bad);
}

// 6-b. mailsender — 고객행 메일은 보낸 사람 = 워크스페이스 · 제목 접두어 없음 (2026-10-22 Fable, docs/MAIL_SUBJECT_PREFIX_REVIEW.md)
//   ① subjectPrefix([워크스페이스명]) 는 멤버행 함수에서만 ② 고객행 함수는 fromName 을 sendEmail 에 넘긴다
//   ③ 호출부가 workspaceName 인자를 'PlanQ' 로 채우지 않는다(푸터에 «PlanQ 에서 보낸 메일입니다» 거짓 줄).
const MAIL_MEMBER_FNS = ['sendInviteEmail', 'sendBillingInstructionEmail', 'sendTrialRefundDoneEmail', 'sendNotificationEmail', 'sendUnreadNotificationEmail'];
const MAIL_CUSTOMER_FNS = ['sendInviteEmail', 'sendPostShareEmail', 'sendEntityShareEmail', 'sendSignatureRequestEmail', 'sendSignatureOtpEmail',
  'sendGuestReplyNotifyEmail', 'sendGuestBookingEmail', 'sendSurveyInviteEmail', 'sendInvoiceEmail', 'sendPaymentReminderEmail',
  'sendReceiptIssuedEmail', 'sendReceiptCorrectionEmail'];
// 6-a5. appurl — 서비스 주소는 utils/appUrl 한 곳 (2026-11-26, docs/CUSTOM_WORKSPACE_ONPREM_REVIEW_2026-11-26.md)
//   옛 `process.env.APP_URL || 'https://dev.planq.kr'` 65곳 — 설정이 빠지면 운영 링크가 개발서버로 갔다.
function checkAppUrl() {
  const dirs = ['routes', 'services', 'middleware', 'config', 'utils', 'mcp'].map((d) => `${ROOT}/dev-backend/${d}`);
  const files = [...dirs.flatMap((d) => (fs.existsSync(d) ? walk(d, ['.js']) : [])), `${ROOT}/dev-backend/server.js`].filter((f) => fs.existsSync(f));
  const bad = [];
  for (const f of files) {
    if (rel(f).endsWith('utils/appUrl.js')) continue;
    read(f).split('\n').forEach((l, i) => {
      const t = l.trim();
      if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
      const code = l.replace(/\s\/\/\s.*$/, '');
      if (/['"`]https?:\/\/dev\.planq\.kr/.test(code)) bad.push(`${rel(f)}:${i + 1}: 개발서버 주소를 직접 쓴다 — utils/appUrl 의 appUrl() 를 쓴다`);
      else if (/process\.env\.APP_URL\s*\|\|\s*['"`]/.test(code)) bad.push(`${rel(f)}:${i + 1}: APP_URL 을 따로 폴백한다 — utils/appUrl 의 appUrl() 를 쓴다`);
      // 2026-11-29: 일괄 바꾸기가 `String(…)` 을 `StringappUrl()` 로 붙여 세 곳이 ReferenceError(검색 페이지·사이트맵·링크 미리보기 이미지가 사흘 멈춤)
      else if (/[A-Za-z0-9_$]appUrl\(\)/.test(code) && !/\b(get|_)appUrl\(\)/i.test(code)) bad.push(`${rel(f)}:${i + 1}: appUrl() 앞에 글자가 붙었다(일괄 바꾸기 흔적) — 정의 안 된 이름이라 실행 때 터진다`);
    });
  }
  report('appurl', `서비스 주소 한 곳(utils/appUrl) (검사 파일 ${files.length} · 위반 ${bad.length})`, bad.length === 0 && files.length > 50,
    files.length <= 50 ? ['검사 파일이 너무 적다 — 경로를 확인한다', ...bad] : bad);
}

function checkMailSender() {
  // 결제 안내(독촉) 메일은 2027-01-02 에 invoiceReminderMail 로 나갔다 — 같은 규칙으로 같이 잰다
  const src = ['emailService', 'invoiceReminderMail'].map((f) => read(`${ROOT}/dev-backend/services/${f}.js`)).join('\n');
  const bad = [];
  // 함수 단위로 자른다 — 최상위 «(async) function 이름(» 부터 다음 것까지
  const body = {};
  for (const part of src.split(/\n(?=(?:async )?function \w+\()/)) { const m = part.match(/^(?:async )?function (\w+)\(/); if (m) body[m[1]] = part; }
  const code = (t) => t.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
  let prefixUses = 0;
  for (const [name, b] of Object.entries(body)) {
    if (name === 'subjectPrefix') continue;
    if (/subjectPrefix\(/.test(code(b))) { prefixUses += 1; if (!MAIL_MEMBER_FNS.includes(name)) bad.push(`emailService.${name}: 고객행·플랫폼 메일에 [워크스페이스] 접두어(subjectPrefix)`); }
  }
  for (const name of MAIL_CUSTOMER_FNS) {
    if (!body[name]) { bad.push(`emailService.${name}: 함수를 못 찾았다 — 목록을 고친다`); continue; }
    if (!/fromName/.test(code(body[name]))) bad.push(`emailService.${name}: 고객행인데 fromName(워크스페이스 보낸 사람)을 안 넘긴다`);
  }
  const files = [...walk(`${ROOT}/dev-backend/routes`, ['.js']), ...walk(`${ROOT}/dev-backend/services`, ['.js'])];
  for (const f of files) {
    read(f).split('\n').forEach((l, i) => {
      const t = l.trim();
      if (t.startsWith('//') || t.startsWith('*')) return;
      if (/workspaceName:\s*[^,}]*\|\|\s*['"]PlanQ['"]/.test(l)) bad.push(`${rel(f)}:${i + 1}: workspaceName 을 'PlanQ' 로 채운다 — services/workspaceSender 를 쓴다`);
      if (!rel(f).endsWith('services/emailService.js') && /\bsubjectPrefix\(/.test(l)) bad.push(`${rel(f)}:${i + 1}: emailService 밖 subjectPrefix 호출`);
    });
  }
  report('mailsender', `고객행 메일 보낸 사람·제목 접두어 (접두어 쓰는 함수 ${prefixUses} · 고객행 ${MAIL_CUSTOMER_FNS.length} · 위반 ${bad.length})`, bad.length === 0 && prefixUses > 0,
    prefixUses === 0 ? ['subjectPrefix 사용 지점을 하나도 못 찾았다 — 검사가 아무것도 안 재고 있다', ...bad] : bad);
}

// 6-a''''. payrollsurface — 통합검색·Cue 문맥·AI 코드에 급여가 들어가지 않는다 (docs/PAYROLL_DESIGN.md §7.4)
function checkPayrollSurface() {
  const dirs = [`${ROOT}/dev-backend/services`, `${ROOT}/dev-backend/routes`];
  const bad = [];
  let files = 0;
  for (const d of dirs) {
    for (const f of walk(d, ['.js'])) {
      const r = rel(f);
      if (!/(^|\/)(cue[^/]*|search[^/]*|globalSearch[^/]*|kb[^/]*|contextBuilder[^/]*|qhelper[^/]*)\.js$/i.test(r) && !r.includes('/agent/')) continue;
      files += 1;
      const src = read(f).split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
      if (/\b(Payroll[A-Za-z]*|EmploymentContract|PayItem|ContractPayLine)\b|\b(payroll_(people|runs|entries|entry_lines)|pay_items|employment_contracts|contract_pay_lines)\b/.test(src)) bad.push(`${r}: 급여 모델·표 참조`);
    }
  }
  report('broadcast', `검색·Cue·AI 코드에 급여 참조 0 (${files}개 파일)`, bad.length === 0 && files > 0, bad);
}

function checkConvBroadcast() {
  const files = [
    ...walk(`${ROOT}/dev-backend/routes`, ['.js']),
    ...walk(`${ROOT}/dev-backend/services`, ['.js']),
  ];
  const bad = [];
  // 업무 후보 사건(2-C R7)도 같은 문 — 후보는 대화·메일·노트 발췌라 워크스페이스 방 전원에게 보내지 않는다(services/candidateSignal).
  const re = /\.to\(\s*`business:[^`]*`\s*\)\.emit\(\s*'(message:new|message:reaction|candidates:created|candidate:new|candidate:updated|email_candidate:created)'/;
  const reHelper = /\b(broadcast|broadcastMail)\(\s*req\s*,[^,]+,\s*'(candidate:new|candidate:updated|candidates:created|email_candidate:created)'/;
  for (const f of files) {
    if (rel(f).endsWith('services/convBroadcast.js')) continue;
    read(f).split('\n').forEach((l, i) => {
      const t = l.trim();
      if (t.startsWith('//') || t.startsWith('*')) return;
      if (re.test(l) || (!rel(f).endsWith('services/candidateSignal.js') && reHelper.test(l))) bad.push(`${rel(f)}:${i + 1}: ${t.slice(0, 100)}`);
      // 대화방에서 소켓을 빼는 문도 하나 — socketRevoke.leaveConversationRooms(회수 번호를 올린다 · 안 올리면 판정 중이던 입장이 회수 뒤에 들어간다, 2026-12-23)
      if (/socketsLeave\(.*`conv:/.test(l) && !rel(f).endsWith('services/socketRevoke.js')) bad.push(`${rel(f)}:${i + 1}: 대화방 소켓 빼기는 socketRevoke.leaveConversationRooms 로 — ${t.slice(0, 80)}`);
    });
  }
  report('broadcast', `대화방 사건 워크스페이스 방 직접 송신 0 — emitConvWide 한 문 · 소켓 빼기 socketRevoke 한 문 (${bad.length}건)`, bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// 6-b. broadcastactor — task broadcast payload 에 actor_user_id 잠금 (운영 #278·#282)
//
//   왜 있는가 — 프론트 NotificationToaster 는 `task.actor_user_id === me` 로 **본인이 한 액션의
//   토스터**를 거른다. 그런데 액션 계층의 broadcastTask() 만 그 값을 안 실어서 필터가 영구 무력이었고,
//   "내가 승인했는데 나한테 완료 알림이 온다"(#282) · "같은 알림이 2개"(#278) 가 났다.
//   emit 지점이 늘어날 때마다 같은 결함이 재발하므로 정적으로 못박는다.
//
//   판정: broadcastTask 정의가 actorUserId 파라미터를 갖고 payload 에 반영하는가 +
//         호출부가 actor 를 넘기는가 (인자 2개 이하로 부르면 누락).
// ═══════════════════════════════════════════════
function checkBroadcastActor() {
  const detail = [];
  const defFile = path.join(ROOT, 'dev-backend/services/taskTransition.js');
  if (!fs.existsSync(defFile)) {
    detail.push('services/taskTransition.js 없음 (이동했으면 이 가드 갱신)');
  } else {
    const src = read(defFile);
    if (!/function broadcastTask\([^)]*actorUserId/.test(src)) {
      detail.push('taskTransition.broadcastTask 시그니처에 actorUserId 없음 — 토스터 자기필터 무력화 회귀');
    }
    // ★ 반드시 **broadcastTask 함수 본문 안**에서만 찾는다.
    //   파일 전체를 보면 TaskStatusHistory.create 의 `actor_user_id: actorUserId` (감사 이력)에
    //   걸려 거짓 통과한다 — 실제로 payload 대입을 지워도 가드가 못 잡는 것을 반증으로 확인했다
    //   (같은 파일에 같은 키 이름이 3번 나온다). 가드는 깨뜨려 확인해야 한다.
    const bodyStart = src.indexOf('async function broadcastTask(');
    if (bodyStart === -1) {
      detail.push('broadcastTask 정의를 찾지 못함 — 이름이 바뀌었으면 이 가드 갱신');
    } else {
      // 다음 최상위 선언(`\nasync function` / `\nfunction`) 직전까지를 본문으로 본다.
      const rest = src.slice(bodyStart + 1);
      const nextDecl = rest.search(/\n(async )?function \w/);
      const body = nextDecl === -1 ? rest : rest.slice(0, nextDecl);
      if (!/actor_user_id:\s*actorUserId/.test(body)) {
        detail.push('broadcastTask payload 에 actor_user_id 미반영 — 파라미터만 있고 안 실린다');
      }
    }
  }
  // 호출부 — actor 인자 없이 부르면 그 경로만 조용히 자기알림이 살아난다.
  for (const f of ['dev-backend/services/actions/task_actions.js', 'dev-backend/services/taskTransition.js']) {
    const full = path.join(ROOT, f);
    if (!fs.existsSync(full)) continue;
    read(full).split('\n').forEach((line, i) => {
      // 주석 줄 제외 — 설명문 안의 `broadcastTask(task);` 예시를 호출부로 오인하면 거짓 FAIL 이 난다.
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      const m = line.match(/(?<!function )broadcastTask\(([^)]*)\)/);
      if (!m) return;
      if (/^\s*(async )?function/.test(line)) return;         // 정의부 제외
      const args = m[1].split(',').map((s) => s.trim()).filter(Boolean);
      if (args.length < 3) detail.push(`${f}:${i + 1} broadcastTask 호출에 actor 인자 누락 — ${line.trim().slice(0, 70)}`);
    });
  }
  report('broadcastactor', 'task broadcast actor_user_id 잠금 (#278·#282 자기알림 재발 차단)', detail.length === 0, detail);
}

// ═══════════════════════════════════════════════
// 7. finance — invoices.js owner_only 가드 잠금 (PERMISSION_MATRIX §5.10)
//    send / mark-paid / unmark-paid / mark-tax-invoice / delete 5개 라우트 보호.
// ═══════════════════════════════════════════════
function checkFinance() {
  const f = path.join(ROOT, 'dev-backend/routes/invoices.js');
  const detail = [];
  if (!fs.existsSync(f)) detail.push('routes/invoices.js 없음');
  else {
    const n = (read(f).match(/assertInvoiceMutationOwner/g) || []).length;
    if (n < 5) detail.push(`assertInvoiceMutationOwner 등장 ${n}회 (< 5) — 재무 mutation owner 가드 소실 의심`);
  }
  report('finance', 'Invoice 재무 owner_only 가드 잠금 (≥5 호출)', detail.length === 0, detail);
}

// ═══════════════════════════════════════════════
// 7-b. cuefinance — Cue(AI) 재무 행동 영구 봉쇄 (Irene 확정, 되돌리지 말 것)
//   Cue 는 청구서·결제·구독을 절대 생성/수정/삭제하지 않는다. 사람이 누른 것만 돈이 움직인다.
//   읽기(컨텍스트용 조회)는 허용 — 권한자에게만 보이도록 cue_context 가 이미 scope 를 건다.
//   여기서 막는 건 '쓰기' 와 '결제 확정 서비스 호출'. 신규 Cue 코드가 이 선을 넘으면 exit 1.
// ═══════════════════════════════════════════════
const CUE_FILES = [
  'dev-backend/services/cue_task_executor.js',
  'dev-backend/services/cue_orchestrator.js',
  'dev-backend/services/cue_context.js',
  'dev-backend/services/cueKnowledge.js',
  'dev-backend/routes/cue.js',
  'dev-backend/routes/cue_knowledge.js',
  'dev-backend/services/cue_tools.js',
];
const FIN_MODELS = ['Invoice', 'InvoiceItem', 'InvoiceInstallment', 'InvoicePayment', 'Payment', 'ClientSubscription', 'BillEvent'];
const FIN_SERVICES = /require\([^)]*(invoicePayments|billing|clientSubscriptionBilling|recurring_invoice|overdue_handler|stripe)[^)]*\)/i;
const FIN_WRITE = new RegExp(`\\b(${FIN_MODELS.join('|')})\\s*\\.\\s*(create|update|destroy|upsert|increment|decrement|bulkCreate)\\s*\\(`);
const FIN_PAY_FN = /\b(markInvoicePaid|markInstallmentPaid|markPaymentPaid|ensureRenewalPayment|createInvoice)\s*\(/;

// 주석(줄 //, 블록 /* */)을 공백으로 치환 — 주석 안 예시 코드가 오탐되지 않게, 그러면서
// 멀티라인 코드는 그대로 남겨 줄바꿈 우회를 막는다.
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/^[ \t]*\/\/.*$/gm, (m) => ' '.repeat(m.length))
    .replace(/([^:])\/\/.*$/gm, (m, p1) => p1 + ' '.repeat(m.length - 1));
}

function checkCueFinance() {
  const viol = [];
  const at = (src, idx) => src.slice(0, idx).split('\n').length;
  for (const f of CUE_FILES) {
    const full = path.join(ROOT, f);
    if (!fs.existsSync(full)) continue;   // 파일 이동/삭제는 다른 가드가 잡음
    const src = read(full);
    const code = stripComments(src);
    for (const m of code.matchAll(new RegExp(FIN_WRITE.source, 'g'))) viol.push(`${f}:${at(src, m.index)} 재무 모델 쓰기 — ${m[0]}`);
    for (const m of code.matchAll(new RegExp(FIN_PAY_FN.source, 'g'))) viol.push(`${f}:${at(src, m.index)} 결제 확정 함수 호출 — ${m[0]}`);
    for (const m of code.matchAll(new RegExp(FIN_SERVICES.source, 'gi'))) viol.push(`${f}:${at(src, m.index)} 재무 서비스 require — ${m[0].slice(0, 60)}`);
  }
  report('cuefinance', `Cue 재무 행동 영구 봉쇄 (${CUE_FILES.length}개 파일, 쓰기·결제확정·재무서비스 0건)`, viol.length === 0, viol);
}

// ═══════════════════════════════════════════════
// 7-c. cueauth — Cue(AI) 권한 우회 차단
//   Cue 는 위임자(업무 요청자)의 권한으로만 행동한다. 실행기가 access_scope 게이트를 잃거나,
//   taskTransition 단일 착지점을 우회해 status 를 직접 쓰면 사람 가드(reviewer 등)가 무력화된다.
// ═══════════════════════════════════════════════
function checkCueAuth() {
  const f = 'dev-backend/services/cue_task_executor.js';
  const full = path.join(ROOT, f);
  const detail = [];
  if (!fs.existsSync(full)) {
    detail.push(`${f} 없음 (이동했으면 이 가드 갱신)`);
  } else {
    const src = read(full);
    if (!/access_scope/.test(src)) detail.push(`${f}: access_scope 참조 소멸 — Cue 가 권한 게이트 없이 데이터를 읽는다`);
    if (!/canAccessConversation/.test(src)) detail.push(`${f}: canAccessConversation 소멸 — 대화방 IDOR 재개방`);
    if (!/resolvePrincipal|acting_for/.test(src)) detail.push(`${f}: 위임 주체(principal) 해석 소멸 — 권한 원소유자 불명`);
    if (!/submitForReview/.test(src)) detail.push(`${f}: taskTransition 우회 — 상태 전이가 사람 가드를 통과하지 않는다`);
    // status 직접 쓰기 금지 (taskTransition 경유만). 멀티라인 표기도 잡는다 —
    //   .update({\n  status: 'reviewing',\n }) 처럼 줄바꿈하면 라인 단위 검사는 못 본다 (Fable 지적).
    for (const m of stripComments(src).matchAll(/\.update\(\s*\{[\s\S]{0,200}?status\s*:/g)) {
      const line = src.slice(0, m.index).split('\n').length;
      detail.push(`${f}:~${line} status 직접 쓰기 — taskTransition 경유 필수`);
    }
  }
  report('cueauth', 'Cue 권한 모델 잠금 (위임자 scope · 읽기 게이트 · 전이 단일착지점)', detail.length === 0, detail);
}

// ═══════════════════════════════════════════════
// 8. costguard — 외부비용 라우트 잠금 (운영 안정성 §1)
// ═══════════════════════════════════════════════
const COSTGUARD_LOCKED = [
  'dev-backend/routes/cue.js',
  'dev-backend/routes/tasks.js',
  'dev-backend/routes/posts.js',
  'dev-backend/routes/share.js',
  'dev-backend/routes/users.js',
  // 고객 초대 메일 — 2026-10-15 routes/clients.js 에서 client_invites.js 로 옮겼다(perUserDaily invite-email)
  'dev-backend/routes/client_invites.js',
  'dev-backend/routes/businesses.js',
  'dev-backend/routes/inquiries.js',
  'dev-backend/routes/message_attachments.js',
  'dev-backend/routes/task_attachments.js',
  'dev-backend/routes/task_estimations.js',
  // Q sale 히스토리 요약 — Q sale 에서 유일하게 LLM 을 부르는 라우트
  'dev-backend/routes/sale_summary.js',
];
function checkCostGuard() {
  const missing = [];
  for (const f of COSTGUARD_LOCKED) {
    const full = path.join(ROOT, f);
    if (!fs.existsSync(full)) { missing.push(`${f}: 파일 없음 (이동했으면 COSTGUARD_LOCKED 갱신)`); continue; }
    if (!/costGuard/.test(read(full))) missing.push(`${f}: costGuard 참조 소멸 — LLM/발송 quota 폭주 위험`);
  }
  report('costguard', `외부비용 라우트 costGuard 잠금 (${COSTGUARD_LOCKED.length}개 파일)`, missing.length === 0, missing);
}

// ═══════════════════════════════════════════════
// 8-b. llmgateway — 모든 LLM 호출은 게이트웨이(services/llm.js) 단일 지점을 지난다
//
//   raw fetch 가 다시 기어들어오면: 재시도·타임아웃·입력상한·비용관측이 그 호출에만 없다.
//   여태 13곳이 각자 fetch 를 복붙해서 429 를 아무도 재시도하지 않았고(초안·번역이 조용히 실패),
//   모델을 바꾸려면 13곳을 고쳐야 했고, 한 달에 몇 번 불렀는지 아무도 몰랐다.
//   툴 호출(#81 Cue 실행)·모델 라우팅·평가훅이 앉을 자리도 이 단일 지점이다.
// ═══════════════════════════════════════════════
const LLM_GATEWAY = 'dev-backend/services/llm.js';

function checkLlmGateway() {
  const bad = [];
  const dirs = ['dev-backend/routes', 'dev-backend/services', 'dev-backend/scripts'];
  for (const d of dirs) {
    for (const f of walk(path.join(ROOT, d), ['.js'])) {
      if (rel(f) === LLM_GATEWAY) continue;   // 게이트웨이 자신만 예외
      const src = read(f);
      // 지출 읽기(services/providerLive.js, 2026-12-24) — AI 호출이 아니라 조직 지출 조회. 그 파일의 OpenAI 경로가 organization/costs·projects 뿐이고 GET 일 때만 통과.
      if (rel(f) === 'dev-backend/services/providerLive.js') {
        const paths = [...src.matchAll(/OA_BASE\}([^?`'"]*)/g)].map((m) => m[1]);
        const readOnly = !/method\s*:|\/v1\/(chat|responses|completions|embeddings|audio|images)/.test(src);
        if (paths.length && readOnly && paths.every((x) => /^\/v1\/organization\/(costs|projects)$/.test(x))) continue;
      }
      if (/api\.openai\.com/.test(src)) {
        bad.push(`${rel(f)}: OpenAI 직접 호출 — services/llm.js 의 callLLM/embed 를 쓸 것`);
      }
    }
  }
  // 게이트웨이가 사라지거나 핵심 기능이 빠지면 그것도 실패 (파일만 남고 속이 빈 경우 차단)
  const gw = path.join(ROOT, LLM_GATEWAY);
  if (!fs.existsSync(gw)) bad.push(`${LLM_GATEWAY}: 게이트웨이 파일 없음`);
  else {
    const src = read(gw);
    for (const [feature, re] of [
      ['재시도', /RETRYABLE|MAX_ATTEMPTS/],
      ['타임아웃', /AbortSignal\.timeout/],
      ['입력 상한', /maxInputChars/],
      ['툴 호출', /tool_calls/],
      ['비용 관측', /getStats/],
    ]) {
      if (!re.test(src)) bad.push(`${LLM_GATEWAY}: ${feature} 소실 — 게이트웨이의 존재 이유가 빠졌다`);
    }
  }
  report('llmgateway', 'LLM 호출은 게이트웨이 단일 지점 (raw fetch 0)', bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// 8-c. actionlayer — 업무 상태 전이는 행동 계층 단일 착지점을 지난다
//
//   라우트가 직접 status 를 쓰고 이력·알림을 인라인으로 처리하면, 라우트를 지나지 않는 실행자
//   (Cue·cron)는 그 규칙을 통째로 우회한다. 실제로 그랬다 — Cue 가 일을 끝내도 이력도 알림도
//   화면 갱신도 없었다. 라우트는 파싱·응답만, 규칙은 services/actions/task_actions.js 안에.
// ═══════════════════════════════════════════════
const ACTION_LAYER = 'dev-backend/services/actions/task_actions.js';
const WORKFLOW_ROUTE = 'dev-backend/routes/task_workflow.js';

function checkActionLayer() {
  const bad = [];
  const layer = path.join(ROOT, ACTION_LAYER);
  if (!fs.existsSync(layer)) {
    bad.push(`${ACTION_LAYER}: 행동 계층 파일 없음`);
  } else {
    const src = read(layer);
    for (const [feature, re] of [
      ['권한 검사', /isAssignee|canManageReviewers/],
      ['전이 규칙', /recalcStatusFromReviewers/],
      ['이력 기록', /TaskStatusHistory/],
      ['알림', /notify/],
      ['broadcast', /broadcastTask/],
    ]) {
      if (!re.test(src)) bad.push(`${ACTION_LAYER}: ${feature} 소실 — 행동 계층의 존재 이유가 빠졌다`);
    }
  }

  // 라우트는 얇아야 한다 — 상태를 직접 쓰거나 이력·알림을 인라인으로 처리하면 우회 구멍이 다시 열린다.
  const route = path.join(ROOT, WORKFLOW_ROUTE);
  if (fs.existsSync(route)) {
    const src = read(route);
    if (/TaskStatusHistory\.create/.test(src)) bad.push(`${WORKFLOW_ROUTE}: 라우트가 이력을 직접 쓴다 — 행동 계층으로`);
    if (/status:\s*'(reviewing|completed|in_progress|revision_requested|waiting|canceled)'/.test(src)) {
      bad.push(`${WORKFLOW_ROUTE}: 라우트가 status 를 직접 쓴다 — 행동 계층으로 (Cue 가 우회한다)`);
    }
    if (/sequelize\.transaction\(/.test(src)) bad.push(`${WORKFLOW_ROUTE}: 라우트가 트랜잭션을 연다 — 도메인 로직이 새고 있다`);
  }
  report('actionlayer', '업무 전이는 행동 계층 단일 착지점 (라우트는 파싱·응답만)', bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// 8-d. createlayer — 업무·댓글·일정·문서 **생성**도 행동 계층을 지난다 (D-3 2A · 3사이클)
//
//   생성이 여러 곳에 복제돼 있었다(POST /tasks · ai-create/confirm · registerCandidate · copy ·
//   POST /events · POST /documents). 같은 실패에 다른 에러 문자열, 같은 성공에 다른 부수효과 —
//   어느 문으로 들어오느냐로 결과가 달랐다. 라우트가 다시 직접 create 를 부르면 그 문에는
//   권한(메뉴)·알림·감사·socket 이 없다. #81 Cue 대화형 실행이 이 문들을 지나게 하는 것이 목적.
// ═══════════════════════════════════════════════
const SUBJECT_LAYER = 'dev-backend/services/actions/_subject.js';
const EVENT_LAYER = 'dev-backend/services/actions/event_actions.js';
const DOCUMENT_LAYER = 'dev-backend/services/actions/document_actions.js';

const CREATE_FORBIDDEN = [
  // [파일, 금지 패턴, 허용 건수(기존 부채/의도된 예외)]
  ['dev-backend/routes/tasks.js', /Task\.create\(/g, 1],          // copy 라우트 1건 (2A-5 대상, 동결)
  ['dev-backend/routes/tasks.js', /TaskComment\.create\(/g, 0],
  ['dev-backend/services/task_extractor.js', /Task\.create\(/g, 0],
  // 일정 — 기본 생성은 event_actions.createEvent. 정기일정 분할·예외 파생 복제 2건만 인라인 허용
  //   (편집 트랜잭션 내부에서 기존 이벤트를 복사하는 메커닉 — 생성 액션이 아니다. PUT 라우트가 이미 가드).
  ['dev-backend/routes/calendar.js', /CalendarEvent\.create\(/g, 2],
  // 문서 — 기본 생성은 document_actions.createDocument
  ['dev-backend/routes/docs.js', /Document\.create\(/g, 0],
  // 워크스페이스 간 본인 자료 전송 복사 — 배치 단위 가드(member-of-both) + 배치 감사. per-item 게이트는
  //   성능·감사 회귀라 인라인 유지. export.js 1건 · worker 2건(전송+Q Note) 동결.
  ['dev-backend/routes/export.js', /Document\.create\(/g, 1],
  ['dev-backend/services/exportJobWorker.js', /Document\.create\(/g, 2],
];

// 각 행동 계층 파일이 존재 이유(권한·부수효과·재무봉쇄)를 실제로 갖고 있는가 — 파일만 남고 속이 비는 것 차단
function checkLayerFeatures(bad, layerRel, features, { blockFinancial = true } = {}) {
  const full = path.join(ROOT, layerRel);
  if (!fs.existsSync(full)) { bad.push(`${layerRel}: 행동 계층 파일 없음`); return; }
  const src = read(full);
  for (const [feature, re] of features) {
    if (!re.test(src)) bad.push(`${layerRel}: ${feature} 소실 — 생성 계층의 존재 이유가 빠졌다`);
  }
  // 재무는 카탈로그에 없다 (Cue 가 이 문을 통해 돈을 건드릴 수 없다 — 영구 봉쇄). 대문자 모델명만.
  if (blockFinancial && /\b(Invoice|Payment|InvoiceInstallment)\b/.test(src)) {
    bad.push(`${layerRel}: 재무 모델 참조 — Cue 행동 카탈로그에 돈이 들어왔다 (영구 봉쇄 위반)`);
  }
}

function checkCreateLayer() {
  const bad = [];
  for (const [f, re, allowed] of CREATE_FORBIDDEN) {
    const full = path.join(ROOT, f);
    if (!fs.existsSync(full)) { bad.push(`${f}: 파일 없음 (이동했으면 CREATE_FORBIDDEN 갱신)`); continue; }
    const n = (read(full).match(re) || []).length;
    if (n > allowed) {
      bad.push(`${f}: ${String(re).slice(1, -3)} ${n}건 (허용 ${allowed}) — services/actions 의 생성 액션을 쓸 것`);
    }
  }

  // 공용 subject — Cue 는 위임자 권한으로만, 위임자가 AI 면 거부 (권한 세탁 차단)
  checkLayerFeatures(bad, SUBJECT_LAYER, [
    ['위임자 fail-closed', /cue_delegator_required/],
    ['AI 위임자 거부', /delegator_is_ai/],
    ['메뉴 권한', /assertMenuWrite/],
  ]);

  // 업무·댓글 생성 계층
  checkLayerFeatures(bad, ACTION_LAYER, [
    ['createTask', /async function createTask/],
    ['createComment', /async function createComment/],
    ['배정 게이트', /assertAssignable/],
    ['메뉴 권한', /assertMenuWrite/],
    ['커밋 후 부수효과', /afterCommit/],
    ['감사', /task\.create/],
  ]);

  // 일정 생성 계층 — qcalendar 메뉴 게이트 + 감사
  checkLayerFeatures(bad, EVENT_LAYER, [
    ['createEvent', /async function createEvent/],
    ['메뉴 권한(qcalendar)', /assertMenuWrite\([^)]*qcalendar|'qcalendar'/],
    ['감사', /event\.created/],
  ]);

  // 문서 생성 계층 — qdocs 메뉴 게이트 + 감사. 재무 모델 봉쇄.
  checkLayerFeatures(bad, DOCUMENT_LAYER, [
    ['createDocument', /async function createDocument/],
    ['메뉴 권한(qdocs)', /assertMenuWrite\([^)]*qdocs|'qdocs'/],
    ['감사', /document\.create/],
  ]);

  report('createlayer', '업무·댓글·일정·문서 생성도 행동 계층 단일 착지점', bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// 8-e. cuetools — Cue 대화형 실행(#81): 쓰기는 confirm 게이트를 지나고, 재무는 카탈로그에 없다
//
//   /help 는 툴을 **제안**만 한다(실행 X). 실행은 execute-action → cue_tools.executeTool → 행동 계층.
//   라우트가 행동 계층 create 를 직접 부르면 confirm 게이트를 우회한다 → 차단.
//   Cue 카탈로그에 재무(invoice/payment) 툴이 새로 들어오는 것도 정적으로 막는다(영구 봉쇄).
// ═══════════════════════════════════════════════
const CUE_TOOLS = 'dev-backend/services/cue_tools.js';
const CUE_ROUTE = 'dev-backend/routes/cue.js';

function checkCueTools() {
  // 2026-10-12 — Cue 는 에이전트 카탈로그 어댑터다(docs/CUE_REGISTRY_FOLD_DESIGN.md · Fable DESIGN-OK).
  //   ① 카탈로그 한 벌: cue_tools 는 registry 를 쓰고, 검증·dispatch 복사본(validateNormalize·행동 계층 require)이 없다
  //   ② /help 는 쓰기를 실행하지 않는다: 쓰기 runTool 은 executeTool(humanConfirmed) 하나, 읽기 루프는 READ_TOOLS 만 부른다
  //   ③ humanConfirmed 면제는 provider 'cue' 에만(execute.js)
  //   ④ 재무 봉쇄: 재무 툴 이름·문서 kind 가 들어오지 않는다
  const bad = [];
  const toolsFull = path.join(ROOT, CUE_TOOLS);
  if (!fs.existsSync(toolsFull)) bad.push(`${CUE_TOOLS} 없음`);
  else {
    const src = stripComments(read(toolsFull));
    if (!/require\('\.\/agent\/registry'\)/.test(src)) bad.push(`${CUE_TOOLS}: 레지스트리를 쓰지 않음 — 카탈로그가 두 벌이 된다`);
    if (/function validateNormalize|require\(['"]\.\/actions\//.test(src)) bad.push(`${CUE_TOOLS}: 자체 검증·행동 계층 직접 호출 — 레지스트리 runTool 로만`);
    const writeRuns = [...src.matchAll(/runTool\([^;]*?\{\s*humanConfirmed:\s*true\s*\}\)/g)];
    if (writeRuns.length !== 1) bad.push(`${CUE_TOOLS}: humanConfirmed 실행 지점이 ${writeRuns.length}곳 — executeTool 하나여야 한다`);
    const execFn = src.slice(src.indexOf('async function executeTool'), src.indexOf('module.exports'));
    if (!/humanConfirmed:\s*true/.test(execFn)) bad.push(`${CUE_TOOLS}: executeTool 이 runTool(humanConfirmed) 로 실행하지 않음`);
    const conv = src.slice(src.indexOf('async function converse'), src.indexOf('async function executeTool'));
    if (!/READ_TOOLS\.has\(/.test(conv)) bad.push(`${CUE_TOOLS}: 읽기 루프가 READ_TOOLS 로 거르지 않음 — /help 에서 쓰기가 실행될 수 있다`);
    if (/humanConfirmed/.test(conv)) bad.push(`${CUE_TOOLS}: 읽기 루프에 humanConfirmed — /help 는 쓰기를 실행하지 않는다`);
    if (/'(invoice|tax_invoice)'/.test(src)) bad.push(`${CUE_TOOLS}: 재무 문서 kind 발견 — Cue 재무 봉쇄 위반`);
    if (/'(create_invoice|create_payment|mark_paid|issue_receipt|send_[a-z_]+|delete_[a-z_]+)'/i.test(src)) bad.push(`${CUE_TOOLS}: 재무·발송·삭제 툴 이름 발견`);
  }
  const execFull = path.join(ROOT, 'dev-backend/services/agent/execute.js');
  if (fs.existsSync(execFull)) {
    const es = stripComments(read(execFull));
    if (!/humanConfirmed\s*=\s*!!opts\.humanConfirmed\s*&&\s*p\s*&&\s*p\.provider\s*===\s*'cue'/.test(es)) bad.push('services/agent/execute.js: humanConfirmed 면제가 provider cue 로 묶이지 않음 — 외부 AI 앱이 확인을 건너뛸 수 있다');
  }
  // 라우트는 행동 계층을 직접 require 하지 않는다 — 쓰기는 cue_tools.executeTool 을 지나야 한다
  const routeFull = path.join(ROOT, CUE_ROUTE);
  if (fs.existsSync(routeFull)) {
    const src = read(routeFull);
    if (/require\(['"]\.\.\/services\/actions\//.test(src)) bad.push(`${CUE_ROUTE}: 행동 계층 직접 require — 쓰기는 cue_tools 경유`);
    if (/runTool\(/.test(stripComments(src))) bad.push(`${CUE_ROUTE}: 라우트가 runTool 을 직접 부름 — cue_tools 경유`);
    if (!/execute-action/.test(src)) bad.push(`${CUE_ROUTE}: execute-action 라우트 소실`);
  }
  report('cuetools', 'Cue 대화형 실행 — 카탈로그 어댑터 · /help 쓰기 0 · 확인 면제 cue 한정 · 재무 봉쇄', bad.length === 0, bad);
}

// 8-e2. cueoutput — Cue 답에 내부 이름(도구·칸·오류 코드)이 새지 않는다 (2026-12-25)
//   Irene: «그 이름 하나만 지우지 말고 … 내보내는 경로 전체를 막을 것». 거르는 곳은 services/cueOutputGuard 하나.
//   ① 답이 나가는 자리마다 거른다 ② callLLM 에 도구를 싣는 파일은 허용 목록뿐(새 길 = 빨강 → 거르기를 붙이고 목록에 더한다) ③ 순수 함수 검사
function checkCueOutput() {
  const bad = [];
  const src = (f) => { const full = path.join(ROOT, f); if (!fs.existsSync(full)) { bad.push(`${f} 없음`); return ''; } return stripComments(read(full)); };
  const need = (f, re, why) => { if (!re.test(src(f))) bad.push(`${f}: ${why}`); };
  need(CUE_ROUTE, /openCueStream\(res,\s*\{\s*guard\s*\}\)/, '흘려 보내기에 거르기가 없다');
  need(CUE_ROUTE, /answer = guard\.clean\(cls\.answer\)/, '/help 최종 답을 거르지 않는다(저장·done 보다 먼저)');
  need(CUE_ROUTE, /answer = cleanText\(cls\.answer/, '/help-public 답을 거르지 않는다');
  if (/answer = cls\.answer/.test(src(CUE_ROUTE))) bad.push(`${CUE_ROUTE}: 거르지 않은 cls.answer 를 답으로 쓴다`);
  need(CUE_ROUTE, /converse\(\{[^\n]*\bguard\b/, 'converse 에 guard 를 넘기지 않는다 — 도구가 준 오류 코드가 샌다');
  need('dev-backend/services/cueStream.js', /type === 'delta'\) names\.push\(/, '모델 조각이 거르기를 지나지 않는다');
  need('dev-backend/services/cueHistory.js', /a: cleanText\(t\.a/, '저장된 지난 답을 거르지 않는다');
  need('dev-backend/services/cuePrompts.js', /\[실행됨\] \$\{toolLabel\(/, '지난 카드 줄에 도구 이름을 그대로 싣는다');
  need('dev-backend/routes/voice.js', /title = cleanText\(/, '음성 메모 제목을 거르지 않는다');
  if (((src(CUE_TOOLS).match(/guard\?\.noteToolResult\(/g)) || []).length !== 2) bad.push(`${CUE_TOOLS}: 도구 결과 두 자리(쓰기 거절·읽기)에서 noteToolResult 를 부르지 않는다`);
  if (/preview_error = e\.message/.test(src('dev-backend/routes/cue_agent.js'))) bad.push('dev-backend/routes/cue_agent.js: 오류 원문을 응답에 싣는다');
  // 도구를 싣는 LLM 호출 — 모델이 도구 이름을 보는 길
  const ALLOW = new Set(['dev-backend/services/cue_tools.js', 'dev-backend/routes/voice.js', 'dev-backend/services/llm.js']);
  for (const dir of ['dev-backend/services', 'dev-backend/routes']) {
    for (const full of walk(path.join(ROOT, dir), ['.js'])) {
      const f = path.relative(ROOT, full);
      const s = stripComments(read(full));
      if (!ALLOW.has(f) && /\bcallLLM\s*\(/.test(s) && /\btools\s*:|TOOL_SCHEMAS|toolRulesText|buildToolSystemContext/.test(s) && f !== CUE_ROUTE) bad.push(`${f}: 도구를 싣는 새 LLM 길 — services/cueOutputGuard 로 답을 거르고 이 목록에 더한다`);
    }
  }
  // 화면이 도구·칸의 내부 이름을 대신 보이지 않는다
  for (const f of ['dev-frontend/src/components/Common/CueActionCard.tsx', 'dev-frontend/src/components/CueAgent/CueCards.tsx', 'dev-frontend/src/components/Common/CueTurnList.tsx']) {
    if (/defaultValue:\s*(proposal\.tool|card\.tool|act\.result\.tool|[fc]\.key|k|r\.k)\s*\}/.test(src(f))) bad.push(`${f}: 번역이 없으면 내부 이름을 그대로 보인다`);
  }
  if (/setCueRerunError\([^\n]*(j\.message|'network_error'|'unknown_error')/.test(src('dev-frontend/src/components/QTask/TaskDetailDrawer.tsx'))) bad.push('TaskDetailDrawer.tsx: Cue 다시 맡기기 오류에 영문 코드를 보인다');
  const chk = path.join(ROOT, 'dev-backend/scripts/check-cue-output-guard.js');
  if (!fs.existsSync(chk)) bad.push('dev-backend/scripts/check-cue-output-guard.js 없음');
  else {
    const r = require('child_process').spawnSync(process.execPath, [chk], { cwd: path.join(ROOT, 'dev-backend'), encoding: 'utf8', timeout: 60000 });
    if (r.status !== 0) bad.push(...String(r.stderr || r.error || '실행 실패').split('\n').filter(Boolean).slice(0, 8));
  }
  report('cueoutput', 'Cue 답에 내부 도구 이름·오류 코드가 새지 않음 — 거르는 곳 하나 · 새 길 감지', bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// 8-e3. firstresponse — 통계 «첫 응답 중앙값» 손 검산 · 화면과 PDF 같은 글자 (2026-12-26 · 최댓값을 중앙값으로 보이던 것)
// ═══════════════════════════════════════════════
function checkFirstResponse() {
  const r = require('child_process').spawnSync(process.execPath, [path.join(ROOT, 'dev-backend/scripts/check-first-response.js')], { cwd: path.join(ROOT, 'dev-backend'), encoding: 'utf8', timeout: 60000 });
  const bad = r.status === 0 ? [] : String(r.stderr || r.error || '실행 실패').split('\n').filter(Boolean).slice(0, 12);
  report('firstresponse', '첫 응답 중앙값 — 손 검산 일치 · 화면과 PDF 같은 글자', bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// 8-g2. cuehigh — 앱 안 Cue 전용 고위험 행동(고객 보관·삭제) 의 불변식 (2026-12-07 · docs/CUE_HIGH_ACTIONS_DESIGN.md v2)
//   ① 외부 AI 표면(services/agent/**·mcp/**)에 이름 0  ② Cue 쓰기 목록(CUE_WRITE)에 섞이지 않는다(다른 Set)
//   ③ 실행 문에 서명 토큰 검증·1회용·시도 한도·이름 대조·행동 계층 재판정  ④ 자동 실행·음성·묶음 경로에 이름 0
//   ⑤ 고객 행 destroy 는 행동 계층 한 곳  ⑥ client_id 칸을 가진 모델 전부가 흔적 표(CLIENT_REF_TABLES)에 분류돼 있다
// ═══════════════════════════════════════════════
function checkCueHigh() {
  const bad = [];
  const B = path.join(ROOT, 'dev-backend');
  const NAMES = /\b(archive_client|erase_client)\b/;
  const strip = (src) => src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  const walk = (d, out = []) => { if (!fs.existsSync(d)) return out; for (const f of fs.readdirSync(d)) { const q = path.join(d, f); if (fs.statSync(q).isDirectory()) walk(q, out); else if (f.endsWith('.js')) out.push(q); } return out; };
  for (const f of [...walk(path.join(B, 'services/agent')), ...walk(path.join(B, 'mcp'))]) {
    if (NAMES.test(strip(read(f)))) bad.push(`${path.relative(ROOT, f)}: Cue 전용 고위험 이름이 외부 AI 표면에 있다`);
  }
  const hiFile = path.join(B, 'services/cue_high_actions.js');
  const ctFile = path.join(B, 'services/cue_tools.js');
  if (!fs.existsSync(hiFile)) { bad.push('services/cue_high_actions.js 없음'); report('cuehigh', 'Cue 전용 고위험 행동', false, bad); return; }
  const hi = strip(read(hiFile));
  const ct = strip(read(ctFile));
  const cueWrite = (ct.match(/const CUE_WRITE = \[([\s\S]*?)\];/) || [])[1] || '';
  if (!cueWrite) bad.push('cue_tools.js: CUE_WRITE 목록을 찾지 못함');
  if (NAMES.test(cueWrite)) bad.push('cue_tools.js: 고위험 이름이 CUE_WRITE 에 섞였다 — 예산 끝 강제 선택·음성에 들어간다');
  if (!/cueHigh\.HIGH_TOOLS\.has\(name\)\) return opts\.batch \? \{ ok: false/.test(ct)) bad.push('cue_tools.js executeTool: 묶음 실행이 고위험을 거절하지 않는다');
  if (!/isHigh\(w\) \? !highAlone : hasHighAccepted\(\)/.test(ct)) bad.push('cue_tools.js converse: 고위험 카드 «한 장·혼자» 규칙이 없다');
  const exe = (hi.match(/async function execute\([\s\S]*?\n\}/) || [''])[0];
  const need = [
    [/const t = verify\(token\)/, '서명 토큰 검증'],
    [/t\.exp < Date\.now\(\)/, '만료'],
    [/t\.uid !== actor\.userId \|\| t\.biz !== Number\(businessId\)/, '같은 사람·워크스페이스'],
    [/store\.bumpAttempts\(RATE_KIND/, '시도 한도'],
    [/store\.setIfAbsent\(USED_KIND, USED_PREFIX \+ t\.jti/, '1회용(jti)'],
    [/fail\('name_mismatch'/, '이름 대조'],
    [/requireNoHistory: true, expectNameHash: t\.nh/, '삭제 재판정(흔적·이름 해시)'],
  ];
  for (const [re, what] of need) if (!re.test(exe)) bad.push(`cue_high_actions.execute: ${what} 없음`);
  if (!/crypto\.timingSafeEqual/.test(hi)) bad.push('cue_high_actions: 서명 비교가 timingSafeEqual 이 아니다');
  for (const rel of ['services/cue_orchestrator.js', 'routes/voice.js', 'routes/tasks.js', 'services/cue_task_executor.js']) {
    const f = path.join(B, rel);
    if (fs.existsSync(f) && NAMES.test(strip(read(f)))) bad.push(`${rel}: 고위험 이름이 자동 실행·음성·묶음 경로에 있다`);
  }
  // ⑤ 고객 행 destroy — 행동 계층 한 곳
  for (const f of [...walk(path.join(B, 'routes')), ...walk(path.join(B, 'services'))]) {
    const rel = path.relative(ROOT, f);
    if (rel.endsWith('services/actions/client_actions.js')) continue;
    const src = strip(read(f));
    if (/\b(client|Client)\.destroy\(/.test(src)) bad.push(`${rel}: 고객 행 destroy — services/actions/client_actions.eraseClient 로`);
  }
  // ⑥ 흔적 표 전수 분류
  const caSrc = read(path.join(B, 'services/actions/client_actions.js'));
  const tblBlock = (caSrc.match(/const CLIENT_REF_TABLES = \{([\s\S]*?)\};/) || [])[1] || '';
  const classified = new Set([...tblBlock.matchAll(/([a-z_]+):\s*'(block|allow|unrelated)'/g)].map((m) => m[1]));
  if (!classified.size) bad.push('client_actions.js: CLIENT_REF_TABLES 를 찾지 못함');
  const jsonBlock = (caSrc.match(/const CLIENT_JSON_COLUMNS = \{([^}]*)\}/) || [])[1] || '';
  const jsonCols = Object.fromEntries([...jsonBlock.matchAll(/([a-z_]+):\s*'([a-z_]+)'/g)].map((m) => [m[1], m[2]]));
  if (!Object.keys(jsonCols).length) bad.push('client_actions.js: CLIENT_JSON_COLUMNS 를 찾지 못함');
  const CLASSIFIED_BLOCK_UNRELATED = (tn) => (tblBlock.match(new RegExp(`\\b${tn}:\\s*'(\\w+)'`)) || [])[1] === 'unrelated';
  for (const f of walk(path.join(B, 'models'))) {
    const src = read(f);
    const tn = (src.match(/tableName:\s*'([a-z_]+)'/) || [])[1];
    if (!tn || tn === 'clients') continue;
    if (/^\s+client_id:\s*\{/m.test(src) || /_?client_ids:\s*\{/.test(src) || /subject_type:[^\n]*'client'/.test(src)) {
      if (!classified.has(tn)) bad.push(`models/${path.basename(f)}: 표 ${tn} 에 고객 참조 칸이 있는데 CLIENT_REF_TABLES 에 분류 안 됨(block/allow/unrelated)`);
    }
    // 칸 기준 — JSON 배열 칸(*client_ids)은 흔적 판정이 그 칸을 직접 봐야 한다(표 분류만으로는 둘째 칸을 못 본다 — Fable 2026-12-07 B1)
    for (const m of src.matchAll(/^\s+(\w*client_ids):\s*\{/gm)) {
      if (CLASSIFIED_BLOCK_UNRELATED(tn)) continue;
      if (jsonCols[tn] !== m[1]) bad.push(`models/${path.basename(f)}: ${tn}.${m[1]} 이 CLIENT_JSON_COLUMNS 에 없다 — clientFootprint 가 그 칸의 고객을 못 센다`);
    }
    if (/subject_type:[^\n]*'client'/.test(src) && !new RegExp(`FROM ${tn} WHERE subject_type = 'client'`).test(caSrc)) {
      bad.push(`models/${path.basename(f)}: ${tn} 의 subject_type='client' 참조를 clientFootprint 가 안 센다`);
    }
  }
  report('cuehigh', 'Cue 전용 고위험 행동(고객 보관·삭제) 불변식', bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// 8-g. agentsurface — AI 에이전트 표면(#439, ChatGPT·Claude)의 불변식
//
//   외부 AI 가 PlanQ 에 **쓰는** 첫 표면이다. 쓰기는 행동 계층으로만, 범위는 토큰에서만, 고위험 동작은 도구로 두지 않는다.
//   설계 docs/AI_AGENT_INTEGRATION_DESIGN.md §5·§7·§11.3.
//   ① services/agent/** 는 도메인 모델을 직접 create/update/destroy 하지 않는다(행동 계층 경유)
//   ② 재무 모델 참조 0  ③ HIGH 이름(delete_/send_/invoice…) 도구 0  ④ 쓰기 도구는 쓰기 scope + idempotency_key
//   ⑤ 업무 조회는 토큰의 워크스페이스로 묶인다(`business_id: p.businessId`) — 2026-10-02 양성 대조군에서 이 한 줄을 빼면
//      남의 업무가 열렸다(canAccessTask 는 «내 워크스페이스 scope» 로 판정하므로 이 조건 없이는 막지 못한다)
// ═══════════════════════════════════════════════
function checkAgentSurface() {
  const bad = [];
  const dir = path.join(ROOT, 'dev-backend/services/agent');
  if (!fs.existsSync(dir)) { report('agentsurface', 'AI 에이전트 표면', true, []); return; }
  const files = [];
  (function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (f.endsWith('.js')) files.push(p); } })(dir);
  for (const f of files) {
    const rel = path.relative(ROOT, f);
    const src = read(f).split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    // store.(set|update|del…) 는 단기 상태 저장소 — 도메인 모델이 아니다
    const writes = (src.match(/\b(?!store\b)[A-Z][A-Za-z]+\.(create|bulkCreate|destroy|update|upsert|increment)\(/g) || []);
    if (writes.length) bad.push(`${rel}: 도메인 모델 직접 쓰기(${writes.join(',')}) — 행동 계층(services/actions)으로`);
    if (/\b(Invoice|Payment|InvoiceInstallment|InvoiceItem)\b/.test(src)) bad.push(`${rel}: 재무 모델 참조 — 외부 AI 표면 재무 봉쇄`);
    // 급여(docs/PAYROLL_DESIGN.md §7.4 · §11) — AI 에이전트에 급여 도구는 없다. 모델·표 이름 참조 0
    if (/\b(Payroll[A-Za-z]*|EmploymentContract|PayItem|ContractPayLine|payroll_[a-z_]+|pay_items|employment_contracts)\b/.test(src)) bad.push(`${rel}: 급여 모델·표 참조 — 외부 AI 표면에 급여 없음`);
    // M3-a(설계 docs/AI_AGENT_M3_DESIGN.md §3.2) — 모델 이름만 보면 비재무 모델의 금액 컬럼(Client.expected_amount 등)이 안 잡힌다
    const amt = src.match(/\b(grand_total|paid_amount|expected_amount|contract_amount|unit_price)\b/g);
    if (amt) bad.push(`${rel}: 금액 컬럼 참조(${[...new Set(amt)].join(',')}) — 외부 AI 표면에 금액 없음`);
  }
  const reg = path.join(dir, 'registry.js');
  if (!fs.existsSync(reg)) bad.push('services/agent/registry.js 없음');
  else {
    const src = read(reg);
    const tools = [...src.matchAll(/name:\s*'([a-z_]+)',\s*risk:\s*'(LOW|MEDIUM|HIGH)',\s*write:\s*(true|false),(?:\s*dedupe:\s*'([a-z]+)',)?\s*scopes:\s*\[([^\]]*)\]/g)];
    if (!tools.length) bad.push('registry.js: 도구 선언을 찾지 못함(name·risk·write·[dedupe]·scopes 한 줄 규약)');
    // 멱등 방식(2026-11-24 Fable 설계) — 쓰기 도구는 dedupe 'args'(같은 인자 두 번 = 하나 더 생김) | 'state'(목표 상태).
    //   이름 규칙으로 대조하고, 규칙 밖 이름은 아래 명시 표에 있어야 통과한다(새 이름은 표에 넣으며 분류를 정한다).
    const DEDUPE_EXPLICIT = {
      add_task_reviewers: 'state', add_task_watchers: 'state', attach_files_to_task: 'state', attach_files_to_document: 'state',
      add_meeting_to_event: 'args', submit_review: 'state', remember_for_cue: 'args', convert_file_to_document: 'args',   // 회의 추가는 부를 때마다 새 회의·새 링크(2026-11-24 감사) → args
      post_chat_message: 'args',   // 내부 대화방 글 올리기(2026-12-10 docs/AGENT_CHAT_SEND_DESIGN.md) — 부를 때마다 새 글. send_* 규칙은 그대로 둔다
      send_mail_reply: 'args',     // 저장된 답장 초안 보내기(§5-B) — 같은 스레드에 다시 쓰고 보내면 또 한 통
      send_mail_draft: 'args',     // 저장된 새 메일 초안 보내기(2026-12-19 docs/AGENT_MAIL_NEW_SEND_DESIGN.md) — 다시 쓰고 보내면 또 한 통
      // Cue 에이전트(내 PC) 전용 도구(docs/cue-agent §3-4) — 등록·잡기·끝내기·거절은 목표 상태, 진행·질문·승인 요청은 부를 때마다 한 줄 더
      cue_register_device: 'state', cue_claim_job: 'state', cue_submit_result: 'state', cue_decline_job: 'state',
      cue_report_progress: 'args', cue_ask_user: 'args', cue_request_approval: 'args',
      cue_submit_candidates: 'args',   // 3단계 후보 제출 — 같은 인자 다시 = 10분 replay(행·상한 불변), 다른 인자면 새 후보(중복은 서버가 출처로 거른다)
      unlink_tasks_in_order: 'state',   // 이어지는 업무 연결 풀기(2026-12-19 docs/TASK_BATON_DESIGN.md §7) — 목표 상태(없으면 removed:false)
      change_task_status: 'state',      // 시작 전·진행 중·대기(2026-12-22) — 목표 상태(같으면 changed:false)
      create_upload_link: 'state', // 한 번 쓰는 올리기 열쇠(2026-12-10 docs/AGENT_FILE_HANDOFF_DESIGN.md §1.2) — 'args' 면 10분 replay 가 이미 태운 열쇠를 «성공» 으로 돌려준다. 입력에 idempotency_key 도 없다(아래 NO_IDEM)
    };
    // 멱등 키를 «두지 않는» 쓰기 도구 — 부를 때마다 새 것이어야 하는 것만(결과 기억 = 거짓 성공)
    const NO_IDEM = new Set(['create_upload_link']);
    const dedupeByName = (n) => (DEDUPE_EXPLICIT[n]
      || (/^(create_|append_|upload_)|^add_[a-z_]*_note$|^add_client_interaction$/.test(n) ? 'args'
        : /^(set_|update_|move_|reschedule|assign_|complete_|cancel_|link_)/.test(n) ? 'state' : null));
    if (!/tool\.write && !\['args', 'state'\]\.includes\(tool\.dedupe\)\) throw/.test(src)) bad.push('registry.js: 쓰기 도구 dedupe 선언 필수 throw 가 없음');
    for (const [, name, risk, write, dedupe, scopes] of tools) {
      if (risk === 'HIGH') bad.push(`registry.js: HIGH 도구 ${name}`);
      // send_* 예외는 이름 표(2026-12-10 send_mail_reply §5-B · 2026-12-19 send_mail_draft) — MEDIUM(확인 2단계) + 표의 별도 동의 scope 전부. 다른 send_* 는 계속 금지.
      const SEND_EX = { send_mail_reply: ["'mail:send'"], send_mail_draft: ["'mail:send'", "'mail_new:send'"] };
      const sendReplyOk = !!SEND_EX[name] && risk === 'MEDIUM' && SEND_EX[name].every((x) => scopes.includes(x));
      if (SEND_EX[name] && !sendReplyOk) bad.push(`registry.js: ${name} 는 MEDIUM(확인 2단계) + ${SEND_EX[name].join('+')} 여야 한다 — 확인 없이 밖으로 메일이 나간다`);
      if (!sendReplyOk && /^(delete|remove|send|bulk)_|invoice|payment|contract|refund|permission|role/.test(name)) bad.push(`registry.js: 고위험 이름 ${name}`);
      if (write === 'true') {
        if (!/:write'/.test(scopes)) bad.push(`registry.js: 쓰기 도구 ${name} 에 쓰기 scope 없음`);
        const body = src.slice(src.indexOf(`name: '${name}'`), src.indexOf('handler:', src.indexOf(`name: '${name}'`)));
        if (NO_IDEM.has(name)) { if (/idempotency_key/.test(body)) bad.push(`registry.js: ${name} 에 idempotency_key — 키 replay 가 이미 쓴 열쇠를 돌려준다(설계 §1.2)`); }
        else if (!/idempotency_key/.test(body)) bad.push(`registry.js: 쓰기 도구 ${name} 에 idempotency_key 없음`);
        const want = dedupeByName(name);
        if (!dedupe) bad.push(`registry.js: 쓰기 도구 ${name} 에 dedupe 선언 없음('args'|'state')`);
        else if (!want) bad.push(`registry.js: 쓰기 도구 ${name} — 이름 규칙 밖, guard DEDUPE_EXPLICIT 표에 분류를 넣을 것`);
        else if (dedupe !== want) bad.push(`registry.js: 쓰기 도구 ${name} dedupe '${dedupe}' ≠ 이름 규칙 '${want}'`);
      }
    }
    const declared = (src.match(/^\s+name: '/gm) || []).length;
    if (declared !== tools.length) bad.push(`registry.js: 도구 ${declared}개 중 ${tools.length}개만 규약 한 줄로 선언됨`);
  }
  // 앱 안 전용 도구(appOnly, 2026-12-05 Fable Q1) — 외부 AI 앱 목록·실행 두 문 모두에서 빠져야 한다(이름만 빼서 숨기지 않는다)
  {
    const srvFile = path.join(ROOT, 'dev-backend/mcp/server.js');
    if (fs.existsSync(srvFile) && !/EXTERNAL_TOOLS: AGENT_TOOLS \} = require\('\.\.\/services\/agent\/registry'\)/.test(read(srvFile))) bad.push('mcp/server.js: 외부 앱 도구 목록이 EXTERNAL_TOOLS 가 아님 — 앱 안 전용 도구가 ChatGPT·Claude 에 보인다');
    const exsFile = path.join(dir, 'execute.js');
    const exsSrc = fs.existsSync(exsFile) ? read(exsFile) : '';
    if ((exsSrc.match(/tool\.appOnly && !\(p && p\.provider === 'cue'\)/g) || []).length < 2) bad.push('services/agent/execute.js: runTool·proposeTool 둘 다 appOnly 를 Cue 밖에서 막아야 한다');
    const regSrc = fs.existsSync(reg) ? read(reg) : '';
    if (/name: 'remember_for_cue'/.test(regSrc) && !/name: 'remember_for_cue'[^\n]*\n\s*appOnly: true/.test(regSrc)) bad.push('registry.js: remember_for_cue 에 appOnly: true 가 없음 — 외부 앱에 열린다');
    // 2026-12-07 (Fable D1 b′) — 내 개인 파일 → 프로젝트 폴더(가시성 L1→L2)는 앱 안 Cue 카드 전용. 외부 AI 앱에 열리면 안 된다.
    for (const n of ['move_my_files_to_project_folder', 'read_file', 'convert_file_to_document']) {
      if (new RegExp(`name: '${n}'`).test(regSrc) && !new RegExp(`name: '${n}'[^\\n]*\\n\\s*appOnly: true`).test(regSrc)) bad.push(`registry.js: ${n} 에 appOnly: true 가 없음 — 외부 앱에 열린다`);
    }
  }
  const tasksTool = path.join(dir, 'tools/tasks.js');
  if (fs.existsSync(tasksTool) && !/Task\.findOne\(\{\s*where:\s*\{\s*id:\s*taskId,\s*business_id:\s*p\.businessId\s*\}/.test(read(tasksTool))) {
    bad.push('services/agent/tools/tasks.js: loadTask 가 토큰 워크스페이스(business_id: p.businessId)로 묶이지 않음 — 남의 업무가 열린다');
  }
  // #453 기록 도구 — 고객·프로젝트도 토큰 워크스페이스로 묶여야 한다(빼면 남의 고객·프로젝트에 기록이 남는다)
  const notesTool = path.join(dir, 'tools/notes.js');
  if (fs.existsSync(notesTool)) {
    const ns = read(notesTool).split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    if (!/findClient\(\s*p\.businessId\s*,/.test(ns)) bad.push('services/agent/tools/notes.js: 고객을 토큰 워크스페이스(findClient(p.businessId, …))로 찾지 않음');
    if (!/createProjectNote\([^)]*businessId:\s*p\.businessId/.test(ns)) bad.push('services/agent/tools/notes.js: 프로젝트 메모에 businessId: p.businessId 묶음 없음');
  }
  // M3-a — 메일·고객·프로젝트 조회도 토큰 워크스페이스로 묶인다(빼면 남의 워크스페이스 스레드·고객·프로젝트가 열린다)
  const mailTool = path.join(dir, 'tools/mail.js');
  if (fs.existsSync(mailTool)) {
    const ms = read(mailTool).split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    if (!/EmailThread\.findOne\(\{\s*where:\s*\{\s*id:\s*threadId,\s*business_id:\s*p\.businessId,\s*account_id:/.test(ms)) bad.push('services/agent/tools/mail.js: loadThread 가 business_id: p.businessId + account_id(접근 가능 계정)로 묶이지 않음');
    if (!/EmailMessage\.findOne\(\{\s*where:\s*\{\s*id:\s*a\.message_id,\s*business_id:\s*p\.businessId\s*\}/.test(ms)) bad.push('services/agent/tools/mail.js: get_mail_message 가 business_id: p.businessId 로 묶이지 않음');
    if (!/accessibleAccountIds\(p\.businessId,\s*p\.userId\)/.test(ms)) bad.push('services/agent/tools/mail.js: 계정 격리(accessibleAccountIds(p.businessId, p.userId)) 없음 — 남의 개인 메일이 열린다');
    if (!/workspaceMailAllowed\(/.test(ms)) bad.push('services/agent/tools/mail.js: 워크스페이스 메일 스위치 판정 없음');
  }
  const dirTool = path.join(dir, 'tools/directory.js');
  if (fs.existsSync(dirTool)) {
    const ds = read(dirTool).split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    if (!/Client\.findOne\(\{\s*where:\s*\{\s*id:\s*a\.client_id,\s*business_id:\s*p\.businessId/.test(ds)) bad.push('services/agent/tools/directory.js: 고객 조회가 business_id: p.businessId 로 묶이지 않음');
    if (!/Project\.findOne\(\{\s*where:\s*\{\s*id:\s*(a\.project_id|projectId),\s*business_id:\s*p\.businessId/.test(ds)) bad.push('services/agent/tools/directory.js: 프로젝트 조회가 business_id: p.businessId 로 묶이지 않음');
  }
  // M3-b/c(설계 docs/AI_AGENT_M3_DESIGN.md §4.4·§5·§6·§3.4) — 문서·파일·Q info·회의록·통합 검색·출처·답장 초안.
  //   각 줄은 «빼면 무엇이 새는가» 를 말한다. 양성 대조군(한 줄 지우기)으로 빨간불이 켜지는 것을 확인했다.
  const strip = (f) => read(f).split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  const contentTool = path.join(dir, 'tools/content.js');
  if (fs.existsSync(contentTool)) {
    const cs = strip(contentTool);
    const need = [
      [/Post\.findOne\(\{\s*where:\s*\{\s*id:\s*a\.post_id,\s*business_id:\s*p\.businessId\s*\}/, 'get_document 가 business_id: p.businessId 로 묶이지 않음 — 남의 워크스페이스 문서가 열린다'],
      [/canReadPost\(/, 'get_document 가 canReadPost(문서 읽기 술어)를 지나지 않음 — 남의 개인(L1) 문서가 열린다'],
      [/postListWhereByLevel\(scope\),\s*\{\s*business_id:\s*p\.businessId\s*\}/, 'search_documents 가 postListWhereByLevel + business_id 로 묶이지 않음'],
      [/fileListWhereByLevel\(scope\),\s*\{\s*business_id:\s*p\.businessId\s*\}/, 'list_files 가 fileListWhereByLevel + business_id 로 묶이지 않음'],
      [/KbDocument\.findOne\(\{\s*where:\s*\{\s*id:\s*a\.kb_id,\s*business_id:\s*p\.businessId\s*\}/, 'get_knowledge_item 이 business_id: p.businessId 로 묶이지 않음'],
      [/canAccessKbDocumentByLevel\(/, 'get_knowledge_item 이 Q info 읽기 술어를 지나지 않음 — 남의 «나만 보기» 항목이 열린다'],
      [/kbDocumentsListWhereByLevel\(scope\)/, 'search_knowledge 가 Q info 목록 술어를 쓰지 않음'],
      [/type === 'secret'/, 'get_knowledge_item 이 비밀(secret) 칸 값을 가리지 않음'],
      [/matchesNonSecretCell\(/, 'search_knowledge 칸 값 검색이 비밀 칸을 빼는 판정을 쓰지 않음 — 비밀 값으로 검색이 된다'],
      [/allowedKbIds\(/, 'search_knowledge 칸 값 후보(raw SQL)를 권한 술어로 다시 거르지 않음'],
      [/blocksExternalShare\(/, '보안등급(internal·confidential) 판정이 없음 — 본문이 외부 AI 로 나간다'],
      [/readNote\(\{\s*businessId:\s*p\.businessId,\s*userId:\s*p\.userId/, 'get_meeting_note 가 토큰의 워크스페이스·사람으로 q-note 에 묻지 않음'],
    ];
    for (const [re, msg] of need) if (!re.test(cs)) bad.push(`services/agent/tools/content.js: ${msg}`);
    if (/\bcustom_values\b[^\n]*\bitems\b|value:\s*raw\b/.test(cs)) bad.push('services/agent/tools/content.js: Q info 칸 값을 판정 없이 그대로 내보냄');
  }
  const searchTool = path.join(dir, 'tools/search.js');
  if (fs.existsSync(searchTool)) {
    const ss = strip(searchTool);
    if (!/buildScopedWheres\(p\.userId,\s*p\.businessId/.test(ss)) bad.push('services/agent/tools/search.js: search_all 이 토큰의 사람·워크스페이스로 범위를 만들지 않음');
    if (!/workspaceMailAllowed\(/.test(ss)) bad.push('services/agent/tools/search.js: mail 그룹이 워크스페이스 메일 스위치를 보지 않음');
    if (!/\(p\.scopes \|\| \[\]\)\.includes\(scope\)/.test(ss)) bad.push('services/agent/tools/search.js: 그룹별 scope 판정이 없음 — 메일 권한 없는 연결에 메일이 나간다');
    if (!/assertMenu\(p,\s*menu/.test(ss)) bad.push('services/agent/tools/search.js: 그룹별 메뉴 Layer 판정이 없음');
  }
  const srcTool = path.join(dir, 'tools/sources.js');
  if (fs.existsSync(srcTool)) {
    const ss = strip(srcTool);
    if (!/mail\.mailGate\(p\)/.test(ss) || !/mail\.loadThread\(p,\s*source\.thread_id,\s*acctIds\)/.test(ss)) bad.push('services/agent/tools/sources.js: 출처 메일을 계정 격리(mailGate + loadThread)로 확인하지 않음 — 읽지 못하는 메일이 출처로 붙는다');
    if (!/includes\('mail:read'\)/.test(ss)) bad.push('services/agent/tools/sources.js: 출처 메일에 mail:read 권한 확인이 없음');
    if (!/canAccessConversation\(/.test(ss)) bad.push('services/agent/tools/sources.js: 출처 채팅을 읽기 술어로 확인하지 않음');
  }
  if (fs.existsSync(mailTool)) {
    const ms = strip(mailTool);
    // 답장 초안 — 받는 사람·발신은 모델이 정하지 않는다(서버가 원 스레드에서). 모델 HTML 을 저장하지 않는다.
    if (!/loadThread\(p,\s*a\.thread_id,\s*acctIds\)/.test(ms)) bad.push('services/agent/tools/mail.js: 답장 초안이 계정 격리된 스레드에서만 만들어지지 않음');
    const draftFn = ms.slice(ms.indexOf('async function createMailReplyDraft'), ms.indexOf('module.exports'));
    if (!draftFn.includes('upsertDraft(')) bad.push('services/agent/tools/mail.js: 답장 초안이 services/mailDrafts.upsertDraft(사람과 같은 문)를 지나지 않음');
    if (/(to_emails|cc_emails|bcc_emails|account_id|subject):\s*a\./.test(draftFn)) bad.push('services/agent/tools/mail.js: 답장 초안의 받는 사람·발신·제목을 모델 입력에서 받음 — 서버가 원 스레드에서 정해야 한다');
    if (/body_html:\s*a\./.test(draftFn)) bad.push('services/agent/tools/mail.js: 모델이 보낸 HTML 을 그대로 저장함 — 평문 이스케이프만');
    if (!/'draft_exists'/.test(ms)) bad.push('services/agent/tools/mail.js: 기존 초안 덮어쓰기 방지(CONFLICT draft_exists)가 없음');
  }
  // 사람 검색과 search_all 이 같이 쓰는 새 다섯 그룹 — 워크스페이스·계정 묶음
  const scopeSvc = path.join(ROOT, 'dev-backend/services/searchScope.js');
  if (fs.existsSync(scopeSvc)) {
    const ss = strip(scopeSvc);
    if (!/accessibleAccountIds\(ctx\.businessId,\s*ctx\.userId\)/.test(ss)) bad.push('services/searchScope.js: 메일 그룹이 계정 격리(accessibleAccountIds) 없이 찾는다 — 남의 개인 메일이 검색된다');
    if (!/calendarListWhere\(ctx\.userId,\s*ctx\.businessId/.test(ss)) bad.push('services/searchScope.js: 일정 그룹이 캘린더 목록 술어를 쓰지 않음');
    if (!/projectNoteVisibleWhere\(ctx\.userId\)/.test(ss) || !/visibility:\s*'personal',\s*author_user_id:\s*userId/.test(ss)) bad.push('services/searchScope.js: 프로젝트 메모 그룹이 «남의 개인 메모 제외» 술어를 쓰지 않음');
    if (!/where:\s*\{\s*business_id:\s*ctx\.businessId\s*\},\s*required:\s*true/.test(ss)) bad.push('services/searchScope.js: 프로젝트 메모 그룹이 워크스페이스(프로젝트 조인)로 묶이지 않음');
    if (!/\{\s*business_id:\s*ctx\.businessId\s*\},\s*\{\s*deleted_at:\s*null\s*\}/.test(ss)) bad.push('services/searchScope.js: 상담 그룹이 business_id 로 묶이지 않음');
  }
  const pna = path.join(ROOT, 'dev-backend/services/actions/project_note_actions.js');
  if (fs.existsSync(pna) && !/params\.businessId && Number\(project\.business_id\) !== Number\(params\.businessId\)/.test(read(pna))) {
    bad.push('services/actions/project_note_actions.js: businessId 묶음 판정이 없음 — AI 경로가 남의 워크스페이스 프로젝트에 쓴다');
  }
  // 여러 워크스페이스(2026-10-15, docs/AI_AGENT_MULTI_WORKSPACE_DESIGN.md · Fable 10) — 각 줄은 «빼면 무엇이 새는가».
  const exe = path.join(dir, 'execute.js');
  if (fs.existsSync(exe)) {
    const es = strip(exe);
    const run = es.slice(es.indexOf('async function runTool'));
    const iRes = run.indexOf('grants.resolveWorkspace(');
    const iScope = run.indexOf('const missing = tool.scopes');
    if (iRes < 0 || iScope < 0 || iRes > iScope) bad.push('services/agent/execute.js: runTool 이 scope 판정 앞에서 grants.resolveWorkspace 를 거치지 않음 — workspace_id 가 검증 없이 쓰이거나 무시된다');
    if (!/const owner = p\.serverRun \? `cuejob:\$\{p\.jobId\}:\$\{p\.approvalId \|\| 0\}` : p\.grantId;/.test(es)) bad.push('services/agent/execute.js: 같은 요청 판정의 주인(owner)이 연결(grantId) 또는 서버 일감+승인이 아님 — 남의 결과를 돌려받는다');
    if (!/update\(`\$\{owner\}\|\$\{p\.businessId\}\|\$\{name\}\|\$\{stableStringify\(fpRest\)\}`\)/.test(es)) bad.push('services/agent/execute.js: 확인 토큰 지문(fp)에 해석된 워크스페이스가 없음 — A 의 확인 토큰으로 B 를 실행한다');
    if (!/update\(`\$\{owner\}\|\$\{p\.businessId\}\|\$\{name\}\|\$\{k \|\|/.test(es)) bad.push('services/agent/execute.js: 멱등 키에 해석된 워크스페이스가 없음 — B 요청이 A 의 결과를 replay 로 받는다');
  }
  if (/\bworkspace_id\s*:/.test(read(reg))) bad.push('registry.js: 도구 입력에 workspace_id 선언 — 칸은 외부 앱 표면(mcp/server.js buildAgentServer)만 붙인다(앱 안 Cue 는 거절돼야 한다)');
  const mcpSrv = path.join(ROOT, 'dev-backend/mcp/server.js');
  if (fs.existsSync(mcpSrv) && !/z\.object\(\{\s*\.\.\.tool\.input,\s*workspace_id:\s*WORKSPACE_ID_INPUT\s*\}\)\.strict\(\)/.test(read(mcpSrv))) bad.push('mcp/server.js: 외부 앱 도구 입력에 workspace_id(선택) 가 붙지 않거나 .strict() 가 빠짐');
  const cueTools = path.join(ROOT, 'dev-backend/services/cue_tools.js');
  if (fs.existsSync(cueTools)) {
    const cs = read(cueTools);
    const lists = (cs.match(/const CUE_(READ|WRITE)\s*=\s*\[[^\]]*\]/g) || []).join('\n');
    if (/list_workspaces/.test(lists)) bad.push('services/cue_tools.js: Cue 허용 목록에 list_workspaces — 외부 앱 전용(연결이 허용한 목록)');
  }
  // 서버 열쇠(상황판, 2026-12-01 · docs/BOARD_SERVICE_KEY_DESIGN.md · Fable FIX-11) — 허용 도구는 service.js 한 곳, 이름은 레지스트리에 있어야 하고 늘리면 이 줄을 같이 고친다.
  const svcFile = path.join(ROOT, 'dev-backend/services/agent_oauth/service.js');
  if (fs.existsSync(svcFile)) {
    const sv = read(svcFile);
    const m = sv.match(/const SERVICE_TOOL_ARGS = Object\.freeze\(\{([\s\S]*?)\n\}\);/);
    const names = m ? [...m[1].matchAll(/^\s{2}([a-z_]+):/gm)].map((x) => x[1]) : [];
    const want = ['create_task', 'cancel_task'];
    if (names.slice().sort().join(',') !== want.slice().sort().join(',')) bad.push(`services/agent_oauth/service.js: 서버 열쇠 허용 도구가 ${JSON.stringify(names)} — 정해진 둘(${want.join(', ')}) 밖은 Fable 설계 뒤에만`);
    const regSrc = read(reg);
    for (const n of names) if (!new RegExp(`name:\\s*'${n}'`).test(regSrc)) bad.push(`services/agent_oauth/service.js: 허용 도구 ${n} 가 레지스트리에 없음`);
    if (!/const SERVICE_SCOPES = Object\.freeze\(\['tasks:write'\]\)/.test(sv)) bad.push('services/agent_oauth/service.js: 서버 열쇠 scope 가 tasks:write 하나가 아님');
    const exs = fs.existsSync(path.join(dir, 'execute.js')) ? read(path.join(dir, 'execute.js')) : '';
    if (!/service && !svc\.SERVICE_TOOLS\.includes\(name\)/.test(exs)) bad.push('services/agent/execute.js: 서버 열쇠의 허용 도구 판정이 없음 — 열쇠로 모든 도구를 부른다');
    if (!/svc\.SERVICE_TOOL_ARGS\[name\]/.test(exs)) bad.push('services/agent/execute.js: 서버 열쇠의 칸 허용목록 판정이 없음');
  }
  // 채팅 글 올리기(2026-12-10, docs/AGENT_CHAT_SEND_DESIGN.md §1.3) — 연 것을 적어 둔다. 각 줄은 «빼면 무엇이 새는가».
  {
    const regSrc = fs.existsSync(reg) ? read(reg) : '';
    const decl = regSrc.match(/name:\s*'post_chat_message',\s*risk:\s*'([A-Z]+)',\s*write:\s*true,\s*dedupe:\s*'args',\s*scopes:\s*\[([^\]]*)\]/);
    if (/name:\s*'post_chat_message'/.test(regSrc) && (!decl || decl[1] !== 'MEDIUM' || !/'chat:write'/.test(decl[2]))) bad.push('registry.js: post_chat_message 는 MEDIUM(확인 2단계) + chat:write 여야 한다 — 확인 없이 여러 사람에게 내 이름으로 글이 나간다');
    const chatTool = path.join(dir, 'tools/chat.js');
    if (fs.existsSync(chatTool)) {
      const cs = strip(chatTool);
      if (/\bMessage(Attachment)?\.(create|update|destroy)\(/.test(cs)) bad.push('services/agent/tools/chat.js: Message·MessageAttachment 직접 쓰기 — 행동 계층 chat_actions.postChatMessage·attachExistingFiles 만');
      if (!/agentPostTarget\(/.test(cs)) bad.push('services/agent/tools/chat.js: agentPostTarget 판정이 없음 — 고객·게스트가 있는 방에 AI 가 글을 올린다');
      if (!/business_id:\s*p\.businessId/.test(cs)) bad.push('services/agent/tools/chat.js: 방 찾기에 토큰 워크스페이스 묶음(business_id: p.businessId) 없음 — 다른 워크스페이스 방에 쓴다');
    }
    const cueToolsF = path.join(ROOT, 'dev-backend/services/cue_tools.js');
    if (fs.existsSync(cueToolsF) && /post_chat_message/.test(read(cueToolsF))) bad.push('services/cue_tools.js: post_chat_message — 외부 AI 앱 전용(앱 안 Cue 에 두지 않는다)');
    const svcF = path.join(ROOT, 'dev-backend/services/agent_oauth/service.js');
    if (fs.existsSync(svcF) && /post_chat_message/.test(read(svcF))) bad.push('services/agent_oauth/service.js: 서버 열쇠에 post_chat_message 가 있음');
    // 고객 대화방(§5-A) — 별도 동의 scope 가 없으면 고객 방을 열지 않는다
    if (fs.existsSync(chatTool) && !/allowCustomer:\s*customerAllowed\(p\)/.test(read(chatTool))) bad.push('services/agent/tools/chat.js: 고객 방 허용이 customerAllowed(p)(스위치 + chat_customer:write) 를 거치지 않음');
    // 메일 답장 보내기(§5-B) — 모델 직접 쓰기 0 · 발송은 행동 계층 sendReply 하나 · 스레드 밖 주소 판정 · 앱 안 Cue·서버 열쇠에 이름 0
    const msF = path.join(dir, 'tools/mail_send.js');
    if (fs.existsSync(msF)) {
      const ms = strip(msF);
      if (/\b(EmailMessage|EmailThread|EmailDraft)\.(create|update|destroy)\(/.test(ms)) bad.push('services/agent/tools/mail_send.js: 메일 모델 직접 쓰기 — mail_actions.sendReply·mailDrafts 만');
      if (/require\([^)]*emailSend/.test(ms)) bad.push('services/agent/tools/mail_send.js: emailSend 직접 호출 — mail_actions.sendReply 만(서명·스레딩·기록이 같다)');
      if (!/new_recipient/.test(ms)) bad.push('services/agent/tools/mail_send.js: 스레드 밖 주소 거절(new_recipient)이 없음 — 받은 메일 글이 시키는 새 주소로 나간다');
      if (!/AGENT_MAIL_SEND_ENABLED/.test(ms)) bad.push('services/agent/tools/mail_send.js: 스위치 AGENT_MAIL_SEND_ENABLED 판정이 없음');
      // 새 메일 보내기(2026-12-19 · docs/AGENT_MAIL_NEW_SEND_DESIGN.md · Fable B6) — 받는 사람을 스레드로 묶을 수 없으니 아래가 전부다
      if (/send_mail_draft/.test(regSrc)) {
        if (!/sendCompose\(/.test(ms) || !/requireActive:\s*true/.test(ms)) bad.push('services/agent/tools/mail_send.js: 새 메일은 mail_actions.sendCompose(requireActive: true) 로만 — 꺼진 메일함·다른 발송 길');
        if (!/AGENT_MAIL_NEW_SEND_ENABLED/.test(ms) || !/newSendEnabled = \(\) => sendEnabled\(\) &&/.test(ms)) bad.push('services/agent/tools/mail_send.js: 새 메일 스위치 둘(AGENT_MAIL_SEND_ENABLED ∧ AGENT_MAIL_NEW_SEND_ENABLED) 판정이 없음');
        if (!/NEW_MAX_RECIPIENTS = 5;/.test(ms)) bad.push('services/agent/tools/mail_send.js: 새 메일 받는 사람 상한(NEW_MAX_RECIPIENTS = 5) 이 없음');
        if (!/firstTimeRecipients\(p, acctIds, all\)/.test(ms)) bad.push('services/agent/tools/mail_send.js: «처음 보내는 주소» 판정(firstTimeRecipients) 호출이 없음 — 미리보기·알림에서 주입 주소가 안 보인다');
        if (!/sent_via IS NULL/.test(ms)) bad.push('services/agent/tools/mail_send.js: «아는 주소» 근거가 사람이 보낸 메일(sent_via IS NULL)로 좁혀지지 않음 — AI 가 보낸 주소가 스스로 «아는 주소» 가 된다');
        const nd = regSrc.slice(regSrc.indexOf("name: 'send_mail_draft'"), regSrc.indexOf('preview:', regSrc.indexOf("name: 'send_mail_draft'")));
        const keys = [...nd.slice(nd.indexOf('input:')).matchAll(/^\s{6}([a-z_]+):/gm)].map((m) => m[1]).sort().join(',');
        const runnerF = path.join(ROOT, 'dev-backend/services/cueAgent/runner.js');
        if (fs.existsSync(runnerF) && !/send_mail_draft:\s*false/.test(read(runnerF))) bad.push('services/cueAgent/runner.js: CUE_POLICY.send_mail_draft 는 false 여야 한다 — 내 PC Cue 가 승인 없이 새 메일을 보낸다');
        // 초안 여러 개(2026-12-27 · docs/MAIL_MULTI_DRAFT_DESIGN.md) — 하나는 한 번만 나가고, AI 는 사람이 쓰던 초안을 고치거나 지우지 않는다
        const mdF = path.join(ROOT, 'dev-backend/services/mailDrafts.js');
        if (!/withSendLock\(/.test(ms)) bad.push('services/agent/tools/mail_send.js: 새 메일을 mailDrafts.withSendLock 밖에서 보낸다 — 두 번 확인하면 두 통이 나간다');
        for (const f of ['tools/mail_send.js', 'tools/mail.js']) {
          if (/\b(saveComposeDraft|deleteComposeDraft)\b/.test(strip(path.join(dir, f)))) bad.push(`services/agent/${f}: AI 도구가 새 메일 초안을 고치거나 지운다 — 새로 만들기(createComposeDraft)와 보내기(withSendLock)만`);
        }
        if (!/id: draft\.id, u:/.test(ms)) bad.push('services/agent/tools/mail_send.js: draft_version 지문에 초안 번호가 없음 — A 를 미리보고 B 를 보낼 수 있다');
        if (fs.existsSync(mdF)) {
          const md = strip(mdF);
          for (const m of md.matchAll(/EmailDraft\.destroy\(([^;]*);/g)) {
            if (!/refWhere\(|replyThread\(|\bid:/.test(m[1])) bad.push('services/mailDrafts.js: 번호 없이 초안을 지운다 — thread_id NULL 전부(사용자가 쓰던 것까지) 지워진다');
          }
        }
        if (keys !== 'confirmation_token,draft_id,draft_version,idempotency_key') bad.push(`registry.js: send_mail_draft 입력 칸은 draft_id·draft_version·idempotency_key·confirmation_token 넷뿐이어야 한다(지금 ${keys}) — 받는 사람·본문 칸이 생기면 AI 가 직접 정한다`);
      }
    }
    if (fs.existsSync(cueToolsF) && /send_mail_reply|send_mail_draft|mail_new:send/.test(read(cueToolsF))) bad.push('services/cue_tools.js: send_mail_reply·send_mail_draft — 외부 AI 앱 전용');
    if (fs.existsSync(cueToolsF) && /\.\.\.cfg\.OPT_IN_SCOPES/.test(read(cueToolsF))) bad.push('services/cue_tools.js: Cue principal 에 OPT_IN_SCOPES 통째 — 외부 앱 전용 발송 권한(mail:send·chat_customer:write)이 Cue 에 붙는다');
    if (fs.existsSync(svcF) && /send_mail_reply|send_mail_draft/.test(read(svcF))) bad.push('services/agent_oauth/service.js: 서버 열쇠에 메일 보내기 도구가 있음');
    // 한 번 쓰는 올리기 주소(2026-12-10 · docs/AGENT_FILE_HANDOFF_DESIGN.md §5) — 새 무인증(열쇠) 표면. 각 줄은 «빼면 무엇이 새는가».
    const upDecl = regSrc.match(/name:\s*'create_upload_link',\s*risk:\s*'([A-Z]+)',\s*write:\s*true,\s*dedupe:\s*'state',\s*scopes:\s*\[([^\]]*)\]/);
    if (/name:\s*'create_upload_link'/.test(regSrc) && (!upDecl || upDecl[2].trim() !== "'files:write'")) bad.push("registry.js: create_upload_link 는 dedupe 'state' + scope files:write 하나여야 한다");
    const upRoute = path.join(ROOT, 'dev-backend/mcp/upload_route.js');
    if (fs.existsSync(upRoute)) {
      const us = strip(upRoute);
      if (!/principalFromGrantRow\(/.test(us)) bad.push('mcp/upload_route.js: 연결 재판정(principalFromGrantRow) 없음 — 연결을 끊어도 이미 나간 열쇠로 올린다');
      if (!/resolveWorkspace\(/.test(us)) bad.push('mcp/upload_route.js: 워크스페이스 재판정(resolveWorkspace) 없음 — 떠난 워크스페이스에 올린다');
      if (!/resolveTarget\(/.test(us)) bad.push('mcp/upload_route.js: 붙일 곳 재판정(resolveTarget) 없음 — 15분 사이 공개 링크가 걸린 폴더에 들어간다');
      if (!/\.consume\(/.test(us)) bad.push('mcp/upload_route.js: 1회용 소비(consume) 없음 — 열쇠를 여러 번 쓴다');
      if (/\b(File|MessageAttachment)\.(create|update|destroy)\(/.test(us)) bad.push('mcp/upload_route.js: 파일 모델 직접 쓰기 — 저장은 storeAndAttach 만(요금제·용량·Drive 사본)');
      if (/req\.query/.test(us)) bad.push('mcp/upload_route.js: 쿼리에서 값을 읽음 — 열쇠는 Authorization 헤더로만(주소는 기록에 남는다)');
    }
    if (fs.existsSync(cueToolsF) && /create_upload_link/.test(read(cueToolsF))) bad.push('services/cue_tools.js: create_upload_link — 외부 AI 앱 전용');
    if (fs.existsSync(svcF) && /create_upload_link/.test(read(svcF))) bad.push('services/agent_oauth/service.js: 서버 열쇠에 create_upload_link 가 있음');
    // «확인 필요» 읽기(2026-12-11 · docs/AGENT_ATTENTION_BRIEF_DECISION.md) — 숫자는 computeTodo 한 벌 · 내용 문은 그 종류 읽기 도구와 같은 문
    const attF = path.join(dir, 'tools/attention.js');
    if (fs.existsSync(attF)) {
      const at = strip(attF);
      if (!/computeTodo\(/.test(at)) bad.push('services/agent/tools/attention.js: computeTodo 를 부르지 않음 — 확인 필요 숫자의 두 번째 공식이 된다');
      if (/computeTodo\([^)]*,\s*null\s*\)/.test(at) || !/computeTodo\([^)]*p\.businessId\s*\)/.test(at)) bad.push('services/agent/tools/attention.js: computeTodo 에 토큰 워크스페이스(p.businessId)를 넘기지 않음 — 전 워크스페이스 합산');
      if (!/assertMenu\(/.test(at)) bad.push('services/agent/tools/attention.js: 메뉴 권한(assertMenu) 문 없음 — 화면에서 닫힌 메뉴 내용이 AI 로 나간다');
      if (!/workspaceMailAllowed\(/.test(at)) bad.push('services/agent/tools/attention.js: 워크스페이스 AI 메일 스위치(workspaceMailAllowed) 문 없음 — 스위치를 꺼도 메일 제목이 나간다');
      if (/billing:\s*\[/.test(at)) bad.push('services/agent/tools/attention.js: 청구 종류에 읽기 문을 열었다 — 제목에 거래처·금액(재무 봉쇄)');
    }
  }
  // ⑳ 도구 입력 칸 JSON 스키마(2026-12-19 · Claude 디렉터리 «Add a type to this parameter») — 모든 매개변수에 type · $ref 0 · 제목/힌트.
  //    tools/list 와 같은 변환으로 실제로 만들어 본다(정규식으로는 같은 zod 객체 재사용을 못 본다). 개발 .env 를 읽고 DB 연결은 쓰지 않는다.
  const schemaChk = path.join(ROOT, 'dev-backend/scripts/check-agent-tool-schema.js');
  if (fs.existsSync(schemaChk)) {
    const r = require('child_process').spawnSync(process.execPath, [schemaChk], { cwd: path.join(ROOT, 'dev-backend'), encoding: 'utf8', timeout: 90000 });
    if (r.status !== 0) {
      const lines = String(r.stdout || '').split('\n').filter((l) => /✗|검사 실패/.test(l)).slice(0, 10);
      bad.push(`dev-backend/scripts/check-agent-tool-schema.js: exit ${r.status}${r.signal ? ' ' + r.signal : ''} — ${lines.join(' | ') || String(r.stderr || '').slice(0, 200)}`);
    }
  }
  report('agentsurface', `AI 에이전트 표면 불변식 (파일 ${files.length})`, bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// 8-f. mcpreadonly — MCP 외부 표면(#D-4)은 읽기 전용. 쓰기는 절대 이 문으로 나가지 않는다
//
//   외부 에이전트에 쓰기를 열면 "Cue 의 권한 우회 직접 write"를 외부에 복제하는 것 — D-4 순서 엄수.
//   MCP 서버는 행동 계층을 require 하지 않고, 도메인 모델을 create/update/destroy 하지 않으며,
//   재무 모델을 참조하지 않는다. 툴 이름에 쓰기 동사(create/update/delete/submit/complete)가 없다.
// ═══════════════════════════════════════════════
const MCP_SERVER = 'dev-backend/mcp/server.js';

function checkMcpReadonly() {
  const bad = [];
  const full = path.join(ROOT, MCP_SERVER);
  if (!fs.existsSync(full)) { report('mcpreadonly', 'MCP 읽기 서버 read-only', true, []); return; }
  const src = read(full);
  // 존재 이유(읽기 4툴·토큰 인증·감사·격리)
  for (const [feature, re] of [
    ['토큰 인증', /token_hash|authenticate/],
    ['scope 격리', /getUserScope/],
    ['감사', /mcp\.\$\{|action: `mcp\.|mcp\.\$\{tool\}/],
    ['stateless transport', /StreamableHTTPServerTransport/],
  ]) {
    if (!re.test(src)) bad.push(`${MCP_SERVER}: ${feature} 소실`);
  }
  // 행동 계층 require 금지 (쓰기 우회 차단)
  if (/require\(['"]\.\.\/services\/actions\//.test(src)) {
    bad.push(`${MCP_SERVER}: 행동 계층 require — MCP 는 읽기 전용, 쓰기 표면 금지`);
  }
  // 도메인 모델 쓰기 금지 — ApiToken.last_used_at 메타 업데이트만 예외로 허용
  const writes = src.match(/\.(create|destroy|bulkCreate)\(/g) || [];
  if (writes.length > 0) bad.push(`${MCP_SERVER}: 모델 쓰기(${writes.join(',')}) — MCP 읽기 전용 위반`);
  // 모델 인스턴스 업데이트는 `.update({...})` 형태(객체 인자). crypto `.update(s)` 는 제외.
  //   token.update({last_used_at}) 메타 1건만 허용.
  const modelUpdates = (src.match(/\.update\(\s*\{/g) || []).length;
  if (modelUpdates > 1) bad.push(`${MCP_SERVER}: 모델 update ${modelUpdates}건 — last_used_at 메타 외 쓰기 금지`);
  // 재무 모델 참조 금지
  if (/\b(Invoice|Payment|InvoiceInstallment)\b/.test(src)) {
    bad.push(`${MCP_SERVER}: 재무 모델 참조 — 외부 표면 재무 봉쇄 위반`);
  }
  // 금액 문자열 금지 + 고객 스냅샷은 재무를 빼고 부른다(설계 docs/AI_AGENT_M3_DESIGN.md §3.2·§12-③ — 두 외부 표면이 한 벌)
  if (/\b(grand_total|paid_amount|totalSent|totalPaid|recentInvoices)\b/.test(src)) bad.push(`${MCP_SERVER}: 금액 필드 참조 — 외부 표면 재무 봉쇄 위반`);
  if (/getClientSnapshot\(/.test(src) && !/getClientSnapshot\([^)]*includeFinance:\s*false/.test(src)) bad.push(`${MCP_SERVER}: get_client_360 이 includeFinance:false 없이 고객 스냅샷을 부른다 — 청구 합계가 나간다`);
  // 툴 이름에 쓰기 동사 금지 (이름에 숫자 포함 가능 — get_client_360)
  const toolNames = [...src.matchAll(/registerTool\(\s*['"]([a-z0-9_]+)['"]/g)].map((m) => m[1]);
  const writeVerb = toolNames.filter((n) => /create|update|delete|submit|complete|comment|write|send|mark/.test(n));
  if (writeVerb.length) bad.push(`${MCP_SERVER}: 쓰기 동사 툴(${writeVerb.join(',')}) — MCP 읽기 전용 위반`);
  report('mcpreadonly', `MCP 외부 표면 read-only (툴 ${toolNames.length})`, bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// routedrift — shell(App.tsx) ↔ pane(appRoutes.tsx) 라우트 일치
//   ★ 이 대조 스크립트(scripts/guard-app-routes.js)는 예전부터 있었는데 **어느 게이트에도
//     붙어 있지 않아 아무도 실행하지 않았다.** 그 사이 /attendance 가 pane 표에서 빠져
//     탭 모드에서 메뉴를 눌러도 빈 화면이 나왔다(운영 2026-08-22, 원인 추적에 반나절).
//     안 부르는 가드는 없는 가드다 — 여기에 묶는다.
function checkRouteDrift() {
  const { execFileSync } = require('child_process');
  try {
    execFileSync(process.execPath, [`${ROOT}/scripts/guard-app-routes.js`], { stdio: 'pipe' });
    report('routedrift', 'shell(App.tsx) ↔ pane(appRoutes.tsx) 라우트 일치', true, []);
  } catch (e) {
    const out = `${e.stdout || ''}${e.stderr || ''}`.trim().split('\n').filter(Boolean);
    report('routedrift', 'shell(App.tsx) ↔ pane(appRoutes.tsx) 라우트 일치', false, out.slice(0, 10));
  }
}

// ═══════════════════════════════════════════════
// 9. godfile — 신규 god-file 차단 래칫 (기존 초과분은 동결, 15% 이상 추가 성장도 실패)
// ═══════════════════════════════════════════════
function checkGodfile() {
  const current = {};
  for (const f of walk(`${ROOT}/dev-backend/routes`, ['.js'])) {
    const n = read(f).split('\n').length;
    if (n > 500) current[rel(f)] = n;
  }
  for (const f of [...walk(`${ROOT}/dev-frontend/src/components`, ['.tsx']), ...walk(`${ROOT}/dev-frontend/src/pages`, ['.tsx'])]) {
    const n = read(f).split('\n').length;
    if (n > 800) current[rel(f)] = n;
  }
  newBaseline.godfile = current;
  const base = baseline.godfile || {};
  const fails = [];
  for (const [f, n] of Object.entries(current)) {
    const b = base[f];
    if (b === undefined) fails.push(`${f}: ${n}줄 — 신규 god-file (라우트>500/컴포넌트>800). 분리 설계 필요`);
    else if (n > b * 1.15) fails.push(`${f}: ${b} → ${n}줄 (+${Math.round((n / b - 1) * 100)}%) — 동결 초과 성장`);
  }
  report('godfile', `god-file 래칫 (동결 ${Object.keys(base).length}개 / 현재 ${Object.keys(current).length}개)`, fails.length === 0, fails);
}


// ═══════════════════════════════════════════════
// dataclass — PlanQ 자체 보안 기준표(dev-backend/config/dataClassification.js)가 정본 (2026-12-14 · docs/PLATFORM_SECURITY_DESIGN.md 2-4)
//   ① 모델 칸 이름이 예민 낱말(비밀번호·토큰·계좌·급여·서명…)에 걸리면 기준표에 있어야 한다 — 새 칸이 몰래 평문이 되지 못하게.
//   ② 받지 않는 정보(주민번호·카드 번호…) 칸 금지. ③ 기준표에 있는데 모델에 없는 칸 = 낡은 표.
//   ④ credField 칸은 모델에 sealedSetter 가 붙어 있어야 한다(표만 enc 이고 실제 평문인 거짓말 방지).
//   ⑤ S1a·S2 인데 평문으로 남은 칸 수는 래칫 — 늘면 실패, 단계가 끝날 때마다 조인다.
//   ⑥ /security 페이지 «암호화 저장» 문구가 말하는 칸은 기준표에서 enc 여야 한다(랜딩이 실제보다 앞서 나가지 못하게).
// ═══════════════════════════════════════════════
function checkDataClass() {
  const regPath = `${ROOT}/dev-backend/config/dataClassification.js`;
  if (!fs.existsSync(regPath)) { report('dataclass', '보안 기준표', false, ['config/dataClassification.js 없음']); return; }
  delete require.cache[require.resolve(regPath)];
  const { COLUMNS, SENSITIVE_NAME, NAME_EXEMPT_SUFFIX, FORBIDDEN_NAME } = require(regPath);
  const bad = [];
  const seen = new Set();
  for (const f of walk(`${ROOT}/dev-backend/models`, ['.js'])) {
    const src = read(f);
    const t = (src.match(/tableName:\s*['"]([^'"]+)/) || [])[1];
    if (!t) continue;
    for (const m of src.matchAll(/^\s{2,6}([a-z_0-9]+):\s*\{([^\n]*)/gm)) {
      const col = m[1];
      const key = `${t}.${col}`;
      seen.add(key);
      if (FORBIDDEN_NAME.test(col)) bad.push(`${key}: 받지 않는 정보 칸 — 만들지 않는다(필요하면 Fable 설계부터)`);
      if (SENSITIVE_NAME.test(col) && !NAME_EXEMPT_SUFFIX.test(col) && !COLUMNS[key]) {
        bad.push(`${key}: 예민한 칸인데 보안 기준표에 없음 — config/dataClassification.js 에 등급·저장 방식을 적는다`);
      }
      const ent = COLUMNS[key];
      if (ent && ent.how === 'credField' && !new RegExp(`sealedSetter\\('${t}',\\s*'${col}'\\)`).test(m[2])) {
        bad.push(`${key}: 기준표는 암호화(credField)인데 모델 칸에 sealedSetter 가 없음`);
      }
    }
  }
  for (const key of Object.keys(COLUMNS)) if (!seen.has(key)) bad.push(`${key}: 기준표에 있는데 모델에 없는 칸(낡은 표)`);
  for (const [key, e] of Object.entries(COLUMNS)) {
    if (e.store === 'plain' && !e.why) bad.push(`${key}: 평문인데 이유(why) 없음`);
    if (e.store === 'plain' && (e.grade === 'S1a' || e.grade === 'S2') && e.phase == null) bad.push(`${key}: S1a/S2 평문인데 바꿀 단계(phase) 없음`);
  }
  const pending = Object.entries(COLUMNS).filter(([, e]) => e.store === 'plain' && e.phase != null).map(([k]) => k).sort();
  newBaseline.dataclass = { pending: pending.length };
  const base = (baseline.dataclass && baseline.dataclass.pending);
  if (base != null && pending.length > base) bad.push(`평문으로 남은 예민 칸이 늘었다(${base} → ${pending.length}) — 새 칸은 처음부터 암호화·해시로`);
  // ⑥ 랜딩 «암호화 저장» 문구 ↔ 기준표
  const CLAIMS = [
    { key: 'measures.encryption.lead', needs: ['email_accounts.imap_password_encrypted', 'external_connections.access_token_encrypted',
      'businesses.stripe_secret_enc', 'payroll_people.bank_account_enc', 'payments.refund_account_enc'],
      // 문구에 아래 낱말이 있으면 해당 칸도 enc 여야 한다
      words: [[/결제 연동 비밀값|payment integration secrets/i, ['businesses.portone_api_secret', 'businesses.popbill_secret_key', 'platform_settings.portone_webhook_secret']],
              [/비밀 칸|«비밀»|Secret field/i, ['kb_documents.custom_values', 'q_record_rows.values']],
              [/급여액|서명|목소리|signature|voice|pay,/i, ['business_members.monthly_salary', 'signature_requests.signature_image_b64']]] },
    // /security «보관 기준» 구역(2026-12-15 · PLATFORM_SECURITY_DESIGN §7-2 장치) — 문구가 실제 저장보다 앞서 나가면 빨강.
    //   'key:hash' = 그 칸은 해시여야 한다. 문구의 낱말에 따라 더 요구한다(«링크 토큰» 은 4단계 해시화 뒤에만 쓸 수 있다).
    { key: 'standard.keys.lead', needs: ['email_accounts.imap_password_encrypted', 'external_connections.access_token_encrypted',
      'businesses.stripe_secret_enc', 'businesses.portone_api_secret', 'businesses.popbill_secret_key',
      'kb_documents.custom_values', 'q_record_rows.values', 'users.password_hash:hash'],
      words: [[/API 토큰|API tokens/i, ['api_tokens.token_hash:hash']],
              [/링크 토큰|link tokens/i, ['kb_documents.share_token:hash', 'posts.share_token:hash', 'files.share_token:hash']]] },
    { key: 'standard.secret.lead', needs: ['kb_documents.custom_values', 'q_record_rows.values'], words: [] },
    { key: 'standard.personal.lead', needs: ['payroll_people.bank_account_enc', 'payments.refund_account_enc'],
      words: [[/급여액|서명|목소리|signature|voice|^Pay/i, ['business_members.monthly_salary', 'signature_requests.signature_image_b64', 'documents.signature_data']]] },
  ];
  for (const lang of ['ko', 'en']) {
    const lp = `${ROOT}/dev-frontend/public/locales/${lang}/landing.json`;
    if (!fs.existsSync(lp)) continue;
    const sp = (JSON.parse(read(lp)).securityPage) || {};
    for (const c of CLAIMS) {
      const text = c.key.split('.').reduce((o, k) => (o ? o[k] : undefined), sp);
      if (typeof text !== 'string') { bad.push(`landing(${lang}) securityPage.${c.key} 없음`); continue; }
      const need = [...c.needs];
      for (const [re, cols] of c.words) if (re.test(text)) need.push(...cols);
      for (const raw of need) {
        const [k, want = 'enc'] = raw.split(':');
        if (!COLUMNS[k] || COLUMNS[k].store !== want) bad.push(`landing(${lang}) securityPage.${c.key} 가 ${want === 'hash' ? '해시로 둔다' : '암호화한다'}고 말하는데 기준표의 ${k} 는 ${COLUMNS[k] ? COLUMNS[k].store : '없음'}`);
      }
    }
  }
  report('dataclass', `자체 보안 기준표 (등록 ${Object.keys(COLUMNS).length} · 평문 대기 ${pending.length})`, bad.length === 0, bad);
}

// plancopy — 공개 글의 요금·한도 숫자 = config/plans.js (2026-12-24, llms.txt 가 옛 한도를 말하던 것). 본문은 scripts/lib/guard-plan-copy.js
function checkPlanCopyGuard() {
  const { bad, n } = require('./lib/guard-plan-copy').checkPlanCopy(ROOT);
  report('plancopy', `공개 글의 요금·한도 = plans.js (숫자 ${n}개)`, bad.length === 0, bad);
}

// adcopy — 켜 둔 검색광고 문구의 글자 수·요금·금지어 (2026-12-29). 본문은 scripts/lib/guard-ad-copy.js
function checkAdCopyGuard() {
  const { bad, n } = require('./lib/guard-ad-copy').checkAdCopy(ROOT);
  report('adcopy', `검색광고 문구 = plans.js·글자 수 (${n}개)`, bad.length === 0, bad);
}

// sealed — 암호화한 예민 칸을 우회해 찾거나 raw SQL 로 읽는 코드 (2027-01-01). 본문은 scripts/lib/guard-sealed.js
function checkSealedGuard() {
  const { bad, n } = require('./lib/guard-sealed').checkSealed(ROOT);
  report('sealed', `예민 칸은 정해진 문으로만 찾고 읽는다 (파일 ${n}개)`, bad.length === 0, bad);
}

// mindweather — 마음 날씨 기록은 본인만 본다: 정해진 파일 밖에서 모델·표·서비스를 못 부른다 (2027-01-02 · D158). 본문은 scripts/lib/guard-mind-weather.js
function checkMindWeatherGuard() {
  const { bad, n } = require('./lib/guard-mind-weather').checkMindWeather(ROOT);
  report('mindweather', `마음 날씨 기록은 본인만 본다 (파일 ${n}개)`, bad.length === 0, bad);
}

// landingtype — 공개 페이지 글자 크기는 components/Landing/landingType.ts 한 곳 (2026-12-30). 본문은 scripts/lib/guard-landing-type.js
function checkLandingTypeGuard() {
  const { bad, n } = require('./lib/guard-landing-type').checkLandingType(ROOT);
  report('landingtype', `공개 페이지 글자 = landingType.ts 기준만 (파일 ${n}개)`, bad.length === 0, bad);
}

// aiowner — AI 를 부르는 곳은 누구 몫인지 밝힌다 (2026-12-25). 본문은 scripts/lib/guard-ai-owner.js
function checkAiOwnerGuard() {
  const { bad, n } = require('./lib/guard-ai-owner').checkAiOwner(ROOT);
  report('aiowner', `AI 호출에 «누구 몫» 이 있음 (${n}곳)`, bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// 10. panelhandle — 패널 핸들 시각 단일 정의 + 숨김 경계 봉합
//   패널 접기 핸들이 두 컴포넌트로 갈라져 시각이 따로 놀았다(하나는 그라데이션+그림자 2겹,
//   하나는 단색). 게다가 숨김 경계가 어긋나(1024 vs 1200) 1025~1200px 에서 핸들 두 개가
//   동시에 떠 "붙을 패널이 없는 화살표"가 혼자 떠 있었다.
//   → 시각은 panelHandleStyle 한 곳에만. 경계는 right=1200 / left=1024 로 맞물린다.
// ═══════════════════════════════════════════════
function checkPanelHandle() {
  const STYLE = 'dev-frontend/src/components/Layout/panelHandleStyle.ts';
  const FLOAT = 'dev-frontend/src/components/Common/FloatingPanelToggle.tsx';
  const fails = [];

  for (const f of [STYLE, FLOAT]) {
    if (!fs.existsSync(path.join(ROOT, f))) { fails.push(`${f}: 없음 — 핸들 단일 정의가 사라졌다`); }
  }
  if (fails.length) { report('panelhandle', '패널 핸들 단일 정의', false, fails); return; }

  // ① 시각 계약 — 단색. 그라데이션·그림자 금지 (Irene 확정)
  for (const f of [STYLE, FLOAT]) {
    const src = read(path.join(ROOT, f));
    if (/linear-gradient|radial-gradient/.test(src)) fails.push(`${f}: 그라데이션 재유입 — 핸들은 단색만`);
    // box-shadow: none 은 허용, 그 외 값은 금지
    const shadows = src.match(/box-shadow:\s*([^;]+);/g) || [];
    shadows.filter((s) => !/none/.test(s)).forEach((s) => fails.push(`${f}: 그림자 재유입 — ${s.trim()}`));
  }

  // ② 시각은 panelHandleStyle 단일 정의를 공유 — 자체 선언하면 드리프트
  const float = read(path.join(ROOT, FLOAT));
  if (!float.includes('panelHandleStyle')) {
    fails.push(`${FLOAT}: panelHandleStyle 미사용 — 시각을 자체 선언하면 다시 갈라진다`);
  }

  // ③ 단일 표준 — FloatingPanelToggle 이 좌·우 대칭을 모두 지원(뷰포트 변 플로팅).
  //    Irene 확정: 데스크탑 경계선 세로바는 폐기하고 전 폭·좌우 이 하나로 통일.
  if (!/\$side === 'right'/.test(float) || !/'left'/.test(float)) {
    fails.push(`${FLOAT}: 좌/우 side 지원이 사라졌다 — 좌우 대칭 단일 핸들이어야 한다`);
  }

  // ④ 폐기된 경계선 핸들(PanelEdgeHandle) 재유입 차단 — 화면마다 제각각이던 원흉.
  //    좌우 통일 플로팅 핸들만 쓴다. import·JSX 어느 쪽도 금지.
  const usages = [];
  for (const dir of ['dev-frontend/src/pages', 'dev-frontend/src/components']) {
    for (const file of walk(path.join(ROOT, dir), ['.tsx', '.ts'])) {
      if (/<PanelEdgeHandle|PanelEdgeHandle['"]/.test(read(file))) usages.push(rel(file));
    }
  }
  if (usages.length) {
    fails.push(`PanelEdgeHandle 재유입(${usages.length}) — 좌우 통일 플로팅 핸들만 사용: ${usages.slice(0, 4).join(', ')}`);
  }

  report('panelhandle', '패널 핸들 — 단색 단일 정의 + 좌우 대칭 플로팅(경계선 세로바 폐기)', fails.length === 0, fails);
}

// ═══════════════════════════════════════════════
// 11. docfresh — 핵심 문서 신선도 (경고만 — 게이트 실패 아님)
// ═══════════════════════════════════════════════
function checkDocFresh() {
  const DOCS = ['docs/SYSTEM_ARCHITECTURE.md', 'docs/DATABASE_ERD.md', 'docs/ONBOARDING.md', 'docs/PERMISSION_MATRIX.md'];
  const stale = [];
  for (const d of DOCS) {
    const full = path.join(ROOT, d);
    if (!fs.existsSync(full)) { stale.push(`${d}: 없음`); continue; }
    const days = (Date.now() - fs.statSync(full).mtimeMs) / 86400000;
    if (days > 60) stale.push(`${d}: ${Math.round(days)}일 미갱신`);
  }
  report('docfresh', '핵심 문서 신선도 60일 (경고만)', stale.length === 0, stale, true);
}

// ═══════════════════════════════════════════════
// applinks — «앱으로 여는 링크» 앱 경로 목록이 한 정본(scripts/native-link-paths.js)과 같은가 (2026-11-25)
//   데스크탑 껍데기(desktop/src/link-paths.json)·브라우저 띠(dev-frontend/src/utils/desktopHandoff.ts APP_LINK_PREFIXES) 복사본.
//   어긋나면 브라우저가 띠를 보였는데 앱이 버리거나(빈 동작), 앱이 받을 화면을 브라우저가 안 넘긴다.
function checkAppLinks() {
  const bad = [];
  const want = JSON.stringify(require(path.join(ROOT, 'scripts/native-link-paths.js')).prefixes);
  try {
    const d = JSON.parse(read(path.join(ROOT, 'desktop/src/link-paths.json'))).prefixes;
    if (JSON.stringify(d) !== want) bad.push('desktop/src/link-paths.json ≠ 정본 — node scripts/cap-link-domains.js');
  } catch { bad.push('desktop/src/link-paths.json 을 읽지 못했다 — node scripts/cap-link-domains.js'); }
  const src = read(path.join(ROOT, 'dev-frontend/src/utils/desktopHandoff.ts'));
  const m = /APP_LINK_PREFIXES = \[([\s\S]*?)\];/.exec(src);
  const fe = m ? [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]) : null;
  if (!fe || JSON.stringify(fe) !== want) bad.push('dev-frontend/src/utils/desktopHandoff.ts APP_LINK_PREFIXES ≠ 정본(scripts/native-link-paths.js)');
  report('applinks', '앱 링크 경로 복사본 = 정본', bad.length === 0, bad);
}

// spalink — 존재하지 않는 SPA 라우트로 보내는 링크 0건 (하드 게이트)
//
// 운영 #246 계열: `/qtalk` `/qmail` `/qtask` `/qnote` `/qbill` `/documents/:id` 처럼
// **라우트 대장에 없는 경로**로 navigate/link 하면 catch-all(`path="*"`) 이 잡아
// 대시보드로 조용히 튕긴다. 버튼은 눌리는데 아무 일도 안 일어나므로 tsc·기존 가드가
// 전부 통과하고 사용자만 "안 열려" 라고 신고한다. 메뉴 이름(Q talk)과 라우트(/talk)가
// 다른 것이 이 실수의 근원 — 사람이 계속 재발시킨다. 기계가 잡아야 한다.
// (memory feedback_notify_link_must_match_route)
// ═══════════════════════════════════════════════
// ── 라우트 대장 → 매칭기 ──────────────────────────
// 첫 세그먼트만 비교하면 `/memo`(라우트는 `/memo/:id` 뿐) 나 `/documents/3`(라우트 없음, 다만
//   `documents` 로 시작하는 다른 라우트 존재) 같은 **2단계 이하 오류를 통째로 놓친다.**
//   실제로 그렇게 새어나간 링크가 있었다. 전체 경로를 패턴에 맞춰 본다.
function collectRoutePatterns() {
  const routeFiles = [
    `${ROOT}/dev-frontend/src/App.tsx`,
    `${ROOT}/dev-frontend/src/routes/appRoutes.tsx`,
    // 옛 주소 넘기기 표(2026-12-14 · 87566a964) — 두 라우터가 이 표로 `from` 경로를 받는다. 안 읽으면 `/todo`·`/billing` 링크가 죽은 링크로 잡힌다.
    `${ROOT}/dev-frontend/src/routes/appRedirects.ts`,
  ].filter((f) => fs.existsSync(f));
  const pats = [];
  for (const f of routeFiles) {
    // App.tsx 는 JSX `path="/x"`, routes/appRoutes.tsx 는 객체 `path: '/x'` 문법이다.
    //   후자를 안 읽으면 대장이 반쪽이 되고, 트리를 스왑하는 순간 멀쩡한 링크가 무더기로 잡힌다.
    const src = read(f);
    for (const m of src.matchAll(/path="([^"]*)"/g)) pats.push(m[1]);
    for (const m of src.matchAll(/path:\s*['"`]([^'"`]*)['"`]/g)) pats.push(m[1]);
    for (const m of src.matchAll(/from:\s*['"`](\/[^'"`]*)['"`]/g)) pats.push(m[1]);
  }
  return pats.filter((p) => p.startsWith('/') || p === '*');
}

/** react-router 패턴 1개와 실제 경로가 맞는지. `:param` 은 1세그먼트, `*` 는 나머지 전부. */
function routeMatches(pattern, path) {
  if (pattern === '*') return false;   // catch-all 은 "라우트 있음" 이 아니다 — 그게 이 가드의 대상이다
  const ps = pattern.split('/').filter(Boolean);
  const xs = path.split('/').filter(Boolean);
  for (let i = 0; i < ps.length; i += 1) {
    if (ps[i] === '*') return true;
    if (i >= xs.length) return false;
    if (ps[i].startsWith(':')) continue;          // 파라미터 — 아무 세그먼트나
    if (xs[i] === '\u0001') continue;       // 링크쪽 ${...} 보간 — 값을 알 수 없으니 통과
    if (ps[i] !== xs[i]) return false;
  }
  return ps.length === xs.length;
}

function checkSpaLink() {
  const patterns = collectRoutePatterns();
  if (patterns.length === 0) {
    report('spalink', 'SPA 라우트 링크 정합 (하드 게이트)', false, ['라우트 대장을 읽지 못했다 — App.tsx 확인']);
    return;
  }
  const known = (p) => patterns.some((pat) => routeMatches(pat, p));

  // SPA 라우터가 다루지 않는 경로 — API·정적·외부 프로세스·번역 리소스 등.
  //   ★ `qnote` 는 여기 있으면 안 된다: `/qnote` 는 실제 죽은 라우트이고 Q Note 페이지는 `/notes` 다.
  //     프론트 fetch 가 쓰는 것은 `/qnote/api/...` 라 아래 2세그먼트 규칙으로 걸러진다.
  const SKIP_PREFIX = [
    '/api/', '/uploads/', '/assets/', '/static/', '/public/', '/locales/',
    '/qnote/api', '/mcp/', '/socket.io', '/.well-known/', '/favicon', '/icons/', '/images/',
    // 네이티브 앱 딥링크 — react-router 가 아니라 NativeBridge 가 pathname 으로 가로챈다
    '/oauth/native-return', '/sounds/',
  ];
  const skip = (p) => p === '/' || SKIP_PREFIX.some((s) => p === s.replace(/\/$/, '') || p.startsWith(s));

  const hits = [];
  // 문자열 리터럴에서 경로 후보를 뽑는다. **호출 문법을 열거하지 않는다** —
  //   navigate()/Link 만 세던 옛 방식은 `navTo('/qbill')` 같은 래퍼나
  //   `invoice: (id) => \`/bill?invoice=${id}\`` 같은 매핑 테이블을 통째로 놓쳤다(실사고 2건).
  const candidates = (line) => {
    const out = [];
    for (const m of line.matchAll(/['"`](\/[^'"`\s]*)['"`]/g)) {
      // 쿼리·해시 제거 후 경로만. `${...}` 보간 세그먼트는 NUL 로 치환해 와일드카드 취급.
      let p = m[1].split('?')[0].split('#')[0].replace(/\$\{[^}]*\}/g, '\u0001');
      if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
      if (p.length <= 1) continue;
      // SPA 경로의 모양이 아닌 것은 애초에 후보가 아니다.
      //   - 확장자가 붙으면 정적 자산(`/logo.svg` `/sw.js` `/sounds/x.mp3`)이지 라우트가 아니다
      //   - 경로 문자 외의 것이 섞였으면 JSX 조각(`/></svg>{t(`) 같은 정규식 아티팩트다
      if (/\.[a-zA-Z0-9]{2,5}$/.test(p)) continue;
      if (!/^\/[a-zA-Z0-9_\-/\u0001]*$/.test(p)) continue;
      out.push({ raw: m[1], path: p, idx: m.index });
    }
    return out;
  };
  const isComment = (t) => t.startsWith('//') || t.startsWith('*') || t.startsWith('/*') || t.startsWith('{/*');

  // 경로 리터럴이라고 다 네비게이션이 아니다. **판정 방향은 "기본 검출, 명시적 제외"** 로 둔다 —
  //   네비게이션 문법을 열거하는 반대 방향은 `navTo()` 같은 새 래퍼가 생기는 순간 침묵한다.
  //   여기 제외되는 것은 "경로를 목적지가 아니라 값으로 쓰는" 용법뿐이다:
  //     · API 호출 인자          apiFetch('/api/x') · callAction('/hold') · fetch(...)
  //     · 경로 비교/파싱          pathname.includes('/storage') · startsWith('/memo/') · === '/login'
  //     · 접두 목록 상수          const NON_TAB_PREFIX = ['/login', ...]
  const CALL_CTX = /(?<![a-zA-Z0-9_$])(?:apiFetch|callAction|runAction|fetch|axios|get|post|put|patch|del|delete|request)\s*\([^)]*$/;
  const CMP_CTX = /(?<!location\.)(?<![a-zA-Z0-9_$])(?:includes|startsWith|endsWith|indexOf|lastIndexOf|match|test|split|replace|replaceAll|search)\s*\(\s*$|[=!]==?\s*$/;
  const PREFIX_LIST_DECL = /(?:PREFIX|PATH|ROUTE|URL)[A-Z_]*\s*=\s*\[/;
  const isValueUse = (line, idx) => {
    const before = line.slice(0, idx);
    return CALL_CTX.test(before) || CMP_CTX.test(before) || PREFIX_LIST_DECL.test(line);
  };

  // 프론트 — src 전체. 앱 안에서 쓰이는 모든 경로 리터럴이 대상.
  for (const f of walk(`${ROOT}/dev-frontend/src`, ['.ts', '.tsx'])) {
    read(f).split('\n').forEach((l, i) => {
      const t = l.trim();
      if (isComment(t)) return;
      // 줄 끝 주석 안의 경로는 코드가 아니다 (`code; // navigate('/x')` 오탐 차단).
      const code = l.replace(/\/\/.*$/, '');
      for (const c of candidates(code)) {
        if (skip(c.path) || known(c.path) || isValueUse(code, c.idx)) continue;
        hits.push(`${rel(f)}:${i + 1}: ${c.raw} → 라우트 없음`);
      }
    });
  }

  // 백엔드 — 알림·통계가 사용자 브라우저로 내보내는 deep link.
  //   express 라우트 정의(`router.get('/x')`)와 파일 경로는 SPA 경로가 아니므로 제외한다.
  const BACKEND_NOISE = /(?:router|app)\s*\.\s*(?:get|post|put|patch|delete|use|all)\s*\(|require\s*\(|path\.(?:join|resolve)|__dirname|createReadStream|writeFileSync|readFileSync|process\.env/;
  for (const f of [...walk(`${ROOT}/dev-backend/routes`, ['.js']), ...walk(`${ROOT}/dev-backend/services`, ['.js'])]) {
    read(f).split('\n').forEach((l, i) => {
      const t = l.trim();
      if (isComment(t)) return;
      const code = l.replace(/\/\/.*$/, '');
      if (BACKEND_NOISE.test(code) || /\/api\/|api\.push\.apple|googleapis|https?:\/\/|':path'|':method'/.test(code)) return;
      for (const c of candidates(code)) {
        if (skip(c.path) || known(c.path) || isValueUse(code, c.idx)) continue;
        hits.push(`${rel(f)}:${i + 1}: ${c.raw} → 라우트 없음`);
      }
    });
  }

  report('spalink', 'SPA 라우트 링크 정합 — 죽은 링크 0건 (하드 게이트)', hits.length === 0, hits);
}

// ── 메인 ─────────────────────────────────────────

// ═══════════════════════════════════════════════
// N. schemacol — 코드가 참조하는 컬럼이 DB 에 실재하는가 (하드 게이트)
//
//   왜 있는가 (2026-08-17 — 한 사이클에 같은 계열 2건)
//     · `server.js` 의 `where: { status: 'active' }` — `businesses.status` 는 **없다**.
//       매번 throw 했고 호출부 catch 가 삼켜, 월간 보고서가 **한 번도 생성되지 않았는데
//       아무도 몰랐다**(운영 reports 0행).
//     · 새 멱등 키 `Notification.tag` — 그 컬럼도 없었다. 실호출에서야 드러났다.
//   둘 다 로그에도 화면에도 안 남는다. **정적 검사로만 잡힌다.**
//
//   ★ 정본은 모델 파일이 아니라 **DB 스키마 스냅샷**(`scripts/schema-snapshot.json`)이다.
//     Sequelize 는 연관관계로 `project_id`·`business_id` 같은 FK 를 자동 생성하는데
//     그건 모델 파일 어디에도 안 적혀 있다 — 모델만 보면 멀쩡한 코드가 대량 오탐된다(실측).
//     스키마를 바꿨으면 `node scripts/dump-schema.js` 로 스냅샷을 갱신할 것.
//
//   보수적으로 본다 — 거짓 FAIL 이 가드를 죽이는 것이 더 나쁘다:
//     · `include` 안의 where 는 **다른 모델의 것**이라 건너뛴다(옵션 객체 depth 1 의 where 만)
//     · Op 심볼·문자열 키·`$중첩$`·주석은 건너뛴다
//     · 스냅샷에 테이블이 없거나 모델의 tableName 을 못 읽으면 검사 대상에서 제외
//
//   ★ 사각지대 (Fable 실측 — **이 가드를 과신하지 말 것**):
//     · `[Op.or]: [{ badcol: 1 }]` 중첩 내부 키 · shorthand `where: { badcol }`(콜론 없음)
//     · `update({ badcol: 1 }, ...)` 의 **SET 값 객체**(where 만 본다)
//     · `where: 변수/함수()` (원리상 정적 불가 — 실측 검사대상의 2%)
//     · 별칭 모델(`ClientM` 등 tableName 매핑 실패 ~16호출) · `Model.scope(...)` ·
//       `create`/`findOrCreate` 값 객체 · raw `sequelize.query`
//     실측 커버리지: 모델 호출 ~1442 중 1426 매핑(99%), 리터럴 where 1310건(92%) 검사.
//     ★ 스냅샷 미갱신 시 방향: 컬럼 추가 = 거짓 FAIL(시끄러움·안전) /
//       **테이블 누락·컬럼 drop = 미탐(조용함·위험)** → 스키마 변경 후 dump-schema 재실행 필수.
// ═══════════════════════════════════════════════
function modelTableMap() {
  const map = {};
  for (const f of walk(`${ROOT}/dev-backend/models`, ['.js'])) {
    const src = read(f);
    const mi = src.match(/(\w+)\.init\(/);
    const tn = src.match(/tableName:\s*'([^']+)'/);
    if (mi && tn) map[mi[1]] = tn[1];
  }
  return map;
}

/** 옵션 객체 문자열에서 **depth 1** 의 `where: { ... }` 본문만 뽑는다 (include 안의 것 제외). */
// #227 후속 — 호출 옵션의 **최상위** `attributes: [...]` 만 뽑는다.
//   include 안의 attributes(다른 모델 것)나 `[fn(...), '별칭']` 중첩 배열을 집으면
//   전부 거짓 FAIL 이 된다(실측: 59건 중 전부 오탐이었다).
function topLevelAttributesBody(optionsSrc) {
  const open = optionsSrc.indexOf('{');
  if (open === -1) return null;
  let depth = 0;
  for (let i = open; i < optionsSrc.length; i++) {
    const ch = optionsSrc[i];
    if (ch === '{' || ch === '[') depth++;
    else if (ch === '}' || ch === ']') depth--;
    else if (depth === 1 && optionsSrc.startsWith('attributes:', i)) {
      let k = i + 'attributes:'.length;
      while (k < optionsSrc.length && /\s/.test(optionsSrc[k])) k++;
      if (optionsSrc[k] !== '[') return null;   // 배열 리터럴이 아니면 검사하지 않는다
      let d = 0;
      for (let j = k; j < optionsSrc.length; j++) {
        if (optionsSrc[j] === '[') d++;
        else if (optionsSrc[j] === ']') { d--; if (d === 0) return optionsSrc.slice(k + 1, j); }
      }
      return null;
    }
  }
  return null;
}

function topLevelWhereBody(optionsSrc) {
  const open = optionsSrc.indexOf('{');
  if (open === -1) return null;
  let depth = 0;
  for (let i = open; i < optionsSrc.length; i++) {
    const ch = optionsSrc[i];
    if (ch === '{' || ch === '[') depth++;
    else if (ch === '}' || ch === ']') depth--;
    else if (depth === 1 && optionsSrc.startsWith('where:', i)) {
      // ★ `where: scopeWhere` / `where: myWeekWhere(...)` 처럼 **객체 리터럴이 아니면** 검사하지 않는다.
      //   여기서 다음 `{` 를 무작정 잡으면 뒤따르는 include·attributes 블록을 where 로 오인해
      //   `where.model`·`where.include` 같은 거짓 FAIL 이 난다(실측).
      let k = i + 'where:'.length;
      while (k < optionsSrc.length && /\s/.test(optionsSrc[k])) k++;
      if (optionsSrc[k] !== '{') return null;
      const ws = k;
      let d = 0;
      for (let j = ws; j < optionsSrc.length; j++) {
        if (optionsSrc[j] === '{') d++;
        else if (optionsSrc[j] === '}') { d--; if (d === 0) return optionsSrc.slice(ws + 1, j); }
      }
      return null;
    }
  }
  return null;
}

function checkSchemaCol() {
  const snapPath = `${ROOT}/scripts/schema-snapshot.json`;
  if (!fs.existsSync(snapPath)) {
    report('schemacol', '모델에 없는 컬럼 참조 (스냅샷 없음 — node scripts/dump-schema.js)', true, [], true);
    return;
  }
  const snap = JSON.parse(read(snapPath));
  const tables = snap.tables || {};
  const m2t = modelTableMap();
  const METHODS = 'findOne|findAll|findAndCountAll|count|update|destroy|sum|max|min';
  const current = {};
  const samples = [];
  const targets = [
    ...walk(`${ROOT}/dev-backend/routes`, ['.js']),
    ...walk(`${ROOT}/dev-backend/services`, ['.js']),
    ...walk(`${ROOT}/dev-backend/middleware`, ['.js']),
    `${ROOT}/dev-backend/server.js`,
  ].filter((f) => fs.existsSync(f));

  for (const f of targets) {
    const src = read(f);
    const re = new RegExp(`\\b([A-Z]\\w+)\\.(${METHODS})\\s*\\(`, 'g');
    let m; let n = 0;
    while ((m = re.exec(src)) !== null) {
      const table = m2t[m[1]];
      const cols = table && tables[table];
      if (!cols) continue;                       // 매핑·스냅샷 없으면 검사 안 함
      const open = src.indexOf('(', m.index + m[0].length - 1);
      let depth = 0, close = -1;
      for (let i = open; i < Math.min(src.length, open + 6000); i++) {
        if (src[i] === '(') depth++;
        else if (src[i] === ')') { depth--; if (depth === 0) { close = i; break; } }
      }
      if (close === -1) continue;
      const callBody = src.slice(open, close);
      const known = new Set(cols);

      // ★ attributes 배열도 검사한다 (2026-08-30 추가).
      //   `attributes: ['from_address']` 처럼 없는 컬럼을 적으면 MySQL 이
      //   "Unknown column ... in 'field list'" 로 죽는데, 호출부의 try/catch 가 삼키면
      //   **기능이 항상 null 을 돌려주며 조용히 죽는다** — 실제로 #227 메일 스레드
      //   스냅샷이 그렇게 한 번도 동작하지 않았다(Fable 적발).
      //   where 절만 보던 가드가 이 계열을 통째로 놓치고 있었다.
      const attrBody = topLevelAttributesBody(callBody);
      if (attrBody) {
        // 최상위 쉼표로만 쪼갠다 — `[fn('COUNT', col), '별칭']` 같은 중첩은 통째로 건너뛴다.
        const parts = [];
        { let d = 0, cur = '';
          for (const ch of attrBody) {
            if (ch === '[' || ch === '(' || ch === '{') d++;
            else if (ch === ']' || ch === ')' || ch === '}') d--;
            if (ch === ',' && d === 0) { parts.push(cur); cur = ''; } else cur += ch;
          }
          parts.push(cur); }
        for (const raw of parts) {
          const lit = raw.trim().match(/^['"]([a-zA-Z_][a-zA-Z0-9_]*)['"]$/);
          if (!lit) continue;                    // 변수·fn()·별칭 배열은 건너뛴다
          const col = lit[1];
          const snakeA = col.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`);
          if (!known.has(col) && !known.has(snakeA)) {
            n++;
            if (samples.length < 12) {
              const ln = src.slice(0, m.index).split('\n').length;
              samples.push(`${rel(f)}:${ln}: ${m[1]}.${m[2]}() attributes.${col} — ${table} 에 없는 컬럼`);
            }
          }
        }
      }

      const body = topLevelWhereBody(callBody);
      if (!body) continue;
      // ★ 줄 단위가 아니라 **최상위 쉼표 단위**로 키를 뽑는다.
      //   `where: { token, nonexistent_col: 1 }` 처럼 한 줄에 여러 키가 있으면
      //   줄 파싱은 첫 키만 보고 나머지를 놓친다(실측 — 반증에서 안 잡혔다).
      const segments = [];
      let d2 = 0, cur = '';
      for (const ch of body) {
        if (ch === '{' || ch === '[' || ch === '(') d2++;
        else if (ch === '}' || ch === ']' || ch === ')') d2--;
        if (ch === ',' && d2 === 0) { segments.push(cur); cur = ''; } else cur += ch;
      }
      segments.push(cur);
      for (const seg of segments) {
        // 주석 줄 제거 후 첫 토큰만 본다
        const t = seg.split('\n').map((l) => l.trim())
          .filter((l) => l && !l.startsWith('//') && !l.startsWith('*')).join(' ').trim();
        if (!t || t.startsWith('...')) continue;
        const km = t.match(/^([a-z_][a-zA-Z0-9_]*)\s*:/);
        if (!km) continue;
        // Sequelize `underscored: true` — 코드의 camelCase 는 DB 의 snake_case 로 매핑된다
        //   (`createdAt` → `created_at`). 둘 다 실재로 인정한다.
        const snake = km[1].replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`);
        if (!known.has(km[1]) && !known.has(snake)) {
          n++;
          if (samples.length < 12) {
            const ln = src.slice(0, m.index).split('\n').length;
            samples.push(`${rel(f)}:${ln}: ${m[1]}.${m[2]}() where.${km[1]} — ${table} 에 없는 컬럼`);
          }
        }
      }
    }
    if (n > 0) current[rel(f)] = n;
  }
  const r = ratchet('schemacol', current);
  const detail = r.fails.length ? [...r.fails, ...samples] : (opts.verbose ? samples : []);
  report('schemacol', `DB 에 없는 컬럼 참조 래칫 (현재 ${r.curTotal} / 베이스 ${r.baseTotal})`, r.fails.length === 0, detail);
}


// ─────────────────────────────────────────────────────────────
// UI 규격 래칫 (2026-08-25) — "메뉴마다 레이아웃·버튼·글자가 다 다르다"(Irene) 의 재발 차단.
//
// 실측으로 확인된 부채: 페이지 헤더 구현 3종(PageShell 44 / PanelHeader 2 / 자체 13),
//   리스트 글자 5종이 2,000곳 이상, 버튼 높이 8종. 한 번에 다 고칠 수 없으므로 **래칫**으로 잠근다.
//   지금 값을 베이스라인으로 동결하고, **늘어나면 실패**한다. 줄이는 것은 언제나 통과.
//
// 정본: dev-frontend/src/theme/tokens.ts (CONTROL·HEADER·LIST_ROW·PANEL_BP)
//   신규 컴포넌트는 토큰과 프리미티브(PageShell / PanelHeader / ListRow / ActionButton)를 쓴다.
function checkUiSpec() {
  const files = [
    ...walk(`${ROOT}/dev-frontend/src/pages`, ['.tsx', '.ts']),
    ...walk(`${ROOT}/dev-frontend/src/components`, ['.tsx', '.ts']),
  ];
  const current = { customHeaders: 0, controlHeights: 0, listFontSizes: 0, fixedMinWidth: 0 };
  const detail = { customHeaders: [], fixedMinWidth: [] };

  for (const f of files) {
    const src = read(f);
    const r = rel(f);
    // ① 자체 페이지 헤더 선언 — PageShell/PanelHeader 를 두고 각자 만든 것
    const hdr = src.match(/const\s+(Header|HeaderBar|TopBar|PageHeader)\s*=\s*styled/g);
    if (hdr) { current.customHeaders += hdr.length; detail.customHeaders.push(`${r}(${hdr.length})`); }
    // ② 컨트롤 높이 하드코딩 — 토큰(32/36/40/44) 외의 값
    // ★ 32 도 **토큰**이다 (2026-09-14 — ActionButton 에 `xs` 를 추가했다. Irene:
    //   *"액션 버튼에 더 작은 크기가 필요해. 프로젝트 우측 상단 [프로젝트 링크] 정도의 크기."*)
    //   그 크기를 쓰는 코드가 위반으로 세어지면 아래 40 과 **똑같은 사고**가 난다 —
    //   규격을 지킨 새 코드가 래칫을 올린다. 토큰이 늘면 이 목록도 같이 늘린다.
    // ★ 40 은 **토큰**이다(ActionButton sm 36 / md 40 / lg 44 — CLAUDE.md 사이클 N+18).
    //   그런데 옛 패턴 `4[0-3]` 이 40 을 같이 잡아, 라벨("토큰 36/40/44 밖")과 정면으로
    //   모순돼 있었다. 규격대로 md 40 을 쓴 새 코드가 위반으로 세어져 래칫이 올라간다
    //   (2026-09-06: PairCodePrompt·ChipPopover·MailPage 의 40px 3건이 그렇게 잡혔다).
    //   검사기가 규격을 지킨 코드를 벌하면 사람은 검사기를 끄게 된다.
    // ★ 한계 (2026-09-09): 이 정규식은 **장식용 span 의 높이도 컨트롤 높이로 센다.**
    //   실사례 — 표준 스위치는 누르는 버튼이 36×36(규격 충족)이고 색칠된 트랙만 20px 인데,
    //   그 20px 이 위반으로 잡혀 "스위치를 새로 만들면 무조건 래칫이 오르는" 상태가 된다.
    //   그러면 사람은 규격을 맞추는 대신 검사기를 피하거나 베이스라인을 올리게 된다.
    //   제대로 고치려면 **요소 종류(styled.input/button/select/textarea)** 로 좁혀야 하는데,
    //   그건 702건 베이스라인을 통째로 다시 잡는 일이라 별도 건으로 남긴다.
    const hs = src.match(/height:\s*(1[0-9]|2[0-9]|3[01]|3[3-5]|3[7-9]|4[1-3])px/g);
    if (hs) current.controlHeights += hs.length;
    // ③ 리스트 글자 크기 — 12px 미만은 목록에서 읽기 어렵다(모바일에서 특히)
    const fs = src.match(/font-size:\s*(9|10|11)(\.[0-9])?px/g);
    if (fs) current.listFontSizes += fs.length;
    // ④ 표형 리스트의 폰 대응 없는 고정 최소폭 — 375px 화면 밖으로 나간다
    const mw = src.match(/min-width:\s*[45][0-9][0-9]px/g);
    if (mw && !/max-width:\s*6[24]0px/.test(src)) {
      current.fixedMinWidth += mw.length; detail.fixedMinWidth.push(`${r}(${mw.length})`);
    }
  }

  newBaseline.uispec = current;
  const base = baseline.uispec || current;   // 최초 실행은 현재값을 동결(부채 인정)
  const fails = [];
  const label = {
    customHeaders: '자체 페이지 헤더(PageShell·PanelHeader 대신 직접 만든 것)',
    controlHeights: '컨트롤 높이 하드코딩(토큰 32/36/40/44 밖)',
    listFontSizes: '11px 이하 글자(목록 가독성)',
    fixedMinWidth: '폰 대응 없는 고정 최소폭(가로 넘침)',
  };
  for (const k of Object.keys(current)) {
    if (current[k] > (base[k] ?? current[k])) {
      const extra = detail[k] && detail[k].length ? ` — 예: ${detail[k].slice(0, 3).join(', ')}` : '';
      fails.push(`${label[k]}: ${base[k]} → ${current[k]} (+${current[k] - base[k]}) 증가${extra}`);
    }
  }
  const total = Object.values(current).reduce((a, b) => a + b, 0);
  report('uispec', `UI 규격 래칫 (동결 총 ${Object.values(base).reduce((a, b) => a + b, 0)} / 현재 ${total})`, fails.length === 0, fails);
}

// ═══════════════════════════════════════════════
// N. vlevelpair — 권위 컬럼 쌍(visibility · vlevel) 동시 기록
//
// 왜: 노출 판정은 vlevel 우선이고, 둘 다 없으면 **전 멤버 공개**로 떨어진다
//   (middleware/access_scope.js). 그래서 한쪽만 쓰면 의도한 것보다 넓게 새는데,
//   기본값이 마침 같은 값이면 **런타임 검사로는 구별조차 안 된다**(2026-08-29 실측 —
//   Drive 인제스트에서 세 줄을 지워도 결과가 L3/L3 로 같아 검사가 통과했다).
//   그래서 값이 아니라 **쓰였는지**를 소스에서 본다.
//   박제: memory feedback_dual_column_authority_write_side
function checkVlevelPair() {
  const files = [
    ...walk(`${ROOT}/dev-backend/routes`, ['.js']),
    ...walk(`${ROOT}/dev-backend/services`, ['.js']),
  ];
  const bad = [];
  let scanned = 0;
  for (const f of files) {
    const src = read(f);
    const re = /\bFile\.create\s*\(/g;
    let m;
    while ((m = re.exec(src)) !== null) {
      const snippet = extractCallSnippet(src, re.lastIndex - 1);
      scanned += 1;
      const hasVis = /\bvisibility\s*:/.test(snippet);
      const hasLvl = /\bvlevel\s*:/.test(snippet);
      if (hasVis === hasLvl) continue;               // 둘 다 있거나 둘 다 없으면 이 가드의 대상이 아니다
      const line = src.slice(0, m.index).split('\n').length;
      bad.push(`${rel(f)}:${line}: File.create 가 ${hasVis ? 'visibility 만' : 'vlevel 만'} 기록 — 쌍으로 쓸 것`);
    }
  }
  // ★ 몇 개를 검사했는지 같이 보고한다 — 0개 검사한 통과와 진짜 통과는 같은 얼굴이다.
  report('vlevelpair', `권위 컬럼 쌍 동시 기록 (File.create ${scanned}곳 검사)`, bad.length === 0, bad);
}

// ── CSP 두 벌 드리프트 ──────────────────────────────────────────────────────
// 화면 CSP 는 nginx snippet 이 실제로 적용되고, backend cspMiddleware 는 backend 가 HTML 을
// 직접 내는 경로(share bot OG SSR·공개 페이지 proxy)에 붙는다. **같은 화면이 경로에 따라 다른
// 정책을 받으면** 한쪽에서만 죽는 기능이 생긴다. 주석으로 "같게 유지" 라고 쓰는 것은 검증이 아니다.
function checkCsp() {
  const shPath = `${ROOT}/scripts/apply-nginx-security-headers.sh`;
  const secPath = `${ROOT}/dev-backend/middleware/security.js`;
  const bad = [];
  const sh = read(shPath);
  const sec = read(secPath);
  const m = sh.match(/add_header Content-Security-Policy "([^"]+)" always;/);
  const arr = sec.match(/const cspDirectives = \[([\s\S]*?)\];/);
  if (!m) bad.push(`${rel(shPath)}: nginx snippet 의 Content-Security-Policy 를 못 찾음 (검사 불가)`);
  if (!arr) bad.push(`${rel(secPath)}: cspDirectives 배열을 못 찾음 (검사 불가)`);
  let nginxCsp = null, backendCsp = null;
  if (m && arr) {
    nginxCsp = m[1];
    backendCsp = [...arr[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]).join('; ');
    if (nginxCsp !== backendCsp) {
      bad.push('nginx snippet 과 backend cspMiddleware 의 CSP 가 다르다 — 한 벌로 맞출 것');
      bad.push(`  nginx  : ${nginxCsp}`);
      bad.push(`  backend: ${backendCsp}`);
    }
    // frame-src 'none' 은 PDF 미리보기(blob: iframe)와 메일 본문(srcDoc)을 죽인다 (2026-09-02 실측).
    for (const [label, csp] of [['nginx', nginxCsp], ['backend', backendCsp]]) {
      if (/frame-src\s+'none'/.test(csp)) bad.push(`${label} CSP 가 frame-src 'none' — PDF 미리보기·메일 본문이 죽는다`);
      if (!/frame-ancestors/.test(csp)) bad.push(`${label} CSP 에 frame-ancestors 없음 — 클릭재킹이 열린다`);
      // ★ frame-ancestors 'none' 은 **앱이 자기 자신을 못 띄우게** 한다 — 핀 PiP 가 현재 경로를
      //   iframe 으로 연다(utils/pinHost.ts:538). 2026-09-02 Fable 게이트가 실브라우저로 재현.
      if (/frame-ancestors\s+'none'/.test(csp)) bad.push(`${label} CSP 가 frame-ancestors 'none' — 핀 PiP(자기 프레이밍)가 죽는다`);
    }
    // X-Frame-Options 와 frame-ancestors 는 **짝**이다 — 한쪽만 바꾸면 브라우저마다 다르게 막힌다.
    const xfoNginx = (sh.match(/add_header X-Frame-Options "([^"]+)"/) || [])[1];
    const xfoBackend = (sec.match(/setHeader\('X-Frame-Options',\s*'([^']+)'\)/) || [])[1];
    const fa = (nginxCsp.match(/frame-ancestors\s+([^;]+)/) || [])[1];
    for (const [label, xfo] of [['nginx', xfoNginx], ['backend', xfoBackend]]) {
      if (!xfo) { bad.push(`${label} 의 X-Frame-Options 를 못 찾음 (검사 불가)`); continue; }
      if (xfo === 'DENY') bad.push(`${label} X-Frame-Options DENY — 핀 PiP·공개 파일 PDF 미리보기가 자기 화면을 못 띄운다`);
      if (fa && fa.trim() === "'self'" && xfo !== 'SAMEORIGIN') bad.push(`${label} X-Frame-Options(${xfo}) 가 frame-ancestors('self') 와 어긋난다 — SAMEORIGIN 이어야 한다`);
    }
  }
  // ★ 프론트가 **실제로 로드하는 외부 스크립트**가 CSP 에 열려 있는가.
  //   막히면 예외도 로그도 없이 **아무 일도 안 일어난다** — 2026-09-02 srcdoc 사고와 같은 모양이라
  //   사람 눈으로는 "기능이 안 되네" 로만 보인다. 코드가 부르는 도메인을 소스에서 뽑아 대조한다.
  if (nginxCsp && backendCsp) {
    const feFiles = [
      ...walk(`${ROOT}/dev-frontend/src/utils`, ['.ts', '.tsx']),
      ...walk(`${ROOT}/dev-frontend/src/components`, ['.ts', '.tsx']),
    ];
    const needed = new Map();   // origin → 그것을 부르는 파일
    for (const f of feFiles) {
      const src = read(f);
      // `script.src = 'https://x/y'` 또는 상수로 선언된 외부 .js
      for (const m of src.matchAll(/['"`](https:\/\/[a-z0-9.-]+)\/[^'"`]*\.js[^'"`]*['"`]/gi)) {
        if (!needed.has(m[1])) needed.set(m[1], rel(f));
      }
    }
    const scriptSrc = (nginxCsp.match(/script-src\s+([^;]+)/) || [])[1] || '';
    for (const [origin, where] of needed) {
      if (!scriptSrc.includes(origin)) {
        bad.push(`${where}: 외부 스크립트 ${origin} 를 로드하는데 CSP script-src 에 없다 — 에러 없이 조용히 죽는다`);
      }
    }
  }

  report('csp', `CSP 두 벌 일치 + XFO 짝 + 외부 스크립트 대조 (지시문 ${nginxCsp ? nginxCsp.split(';').length : 0}개)`, bad.length === 0, bad);
}

// ── 업로드 바이트 inline 서빙 ───────────────────────────────────────────────
// DB/클라이언트가 준 MIME 을 그대로 Content-Type 에 싣고 inline 으로 내보내면, `.html`·SVG 를
// 올려 공유하는 것만으로 planq.kr origin 에서 스크립트가 돈다(2026-09-02 Fable 실증).
// 판정은 services/fileServing 한 곳. 새 문을 내면서 손으로 헤더를 쓰면 여기서 걸린다.
function checkFileInline() {
  const files = walk(`${ROOT}/dev-backend/routes`, ['.js']);
  const bad = [];
  let scanned = 0;
  for (const f of files) {
    const src = read(f);
    const lines = src.split('\n');
    for (let i = 0; i < lines.length; i++) {
      // Content-Type 에 **변수 MIME** 을 싣는 자리만 본다 (고정 'application/pdf' 등은 대상 아님)
      if (!/setHeader\(\s*['"]Content-Type['"]\s*,[^)]*mime/i.test(lines[i]) && !/res\.type\([^)]*mime/i.test(lines[i])) continue;
      scanned += 1;
      const window = lines.slice(Math.max(0, i - 2), i + 8).join('\n');
      // ★ Disposition 을 **아예 안 쓰면** 브라우저 기본이 inline 이다 — 그것도 렌더다.
      //   (2026-09-02 Fable 반증 F2: 옛 검사는 이 형태를 통과시켰다.)
      const hasDisposition = /Content-Disposition/i.test(window);
      const explicitAttachment = /Content-Disposition['"]\s*,\s*['"`]\s*attachment/i.test(window)
        || /['"`]\s*attachment;\s*filename/i.test(window)
        || /buildContentDisposition\(/.test(window);
      const inlineHere = !hasDisposition || (!explicitAttachment && (
        /Content-Disposition['"]\s*,\s*['"`]\s*inline/i.test(window) || /['"`]\s*inline;\s*filename/i.test(window)
      ));
      if (!inlineHere) continue;
      if (/fileServing/.test(window) || /applyFileResponseHeaders/.test(window)) continue;
      bad.push(`${rel(f)}:${i + 1}: 변수 MIME 을 inline 으로 서빙 — services/fileServing.applyFileResponseHeaders 를 쓸 것`);
    }
  }
  report('fileinline', `업로드 바이트 inline 서빙 (변수 MIME 서빙 ${scanned}곳 검사)`, bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// menuname — LLM 에게 알려 주는 메뉴 이름 ↔ 화면 라벨 일치
// ═══════════════════════════════════════════════
//   2026-09-03 운영 신고: Cue 가 "Q knowledge 메뉴에서 확인하세요" 라고 답했다. **그런 메뉴가 없다.**
//   지식베이스는 Q knowledge → Q info 로 이름이 바뀌었고(경로 /knowledge → /info) 화면 i18n 은
//   고쳤는데, **LLM 에게 주는 텍스트만 옛 이름으로 남아 있었다.** LLM 은 우리가 준 이름을 그대로
//   믿으므로, 그 텍스트가 곧 사용자가 헛걸음하는 목적지가 된다.
//   Irene: *"Q knowledge는 메뉴가 아예 없어. 이게 왜 나와?"*
//
//   그래서 이름을 dev-backend/services/cueMenus.js 한 벌로 모으고, 여기서 세 가지를 대조한다:
//     ① cueMenus 의 name 이 locales/ko·en/layout.json 의 nav.<navKey> 라벨과 같은가
//     ② 사이드바 features 메뉴(navMenus.ts)가 cueMenus 에 빠짐없이 들어 있는가 (신규 메뉴 누락)
//     ③ 프롬프트/컨텍스트 파일이 목록을 **손으로 다시 적고 있지 않은가** (다시 갈라질 씨앗)
function checkMenuName() {
  const bad = [];
  let menus = null;
  try {
    menus = require(`${ROOT}/dev-backend/services/cueMenus.js`);
  } catch (e) {
    report('menuname', 'LLM 프롬프트 메뉴 이름 ↔ 화면 라벨', false, [`cueMenus.js 로드 실패: ${e.message}`]);
    return;
  }

  // ① 라벨 대조 (ko / en 양쪽)
  for (const loc of ['ko', 'en']) {
    let nav;
    try {
      nav = JSON.parse(fs.readFileSync(`${ROOT}/dev-frontend/public/locales/${loc}/layout.json`, 'utf8')).nav || {};
    } catch (e) { bad.push(`locales/${loc}/layout.json 읽기 실패: ${e.message}`); continue; }
    for (const m of menus.CUE_MENUS) {
      const label = nav[m.navKey];
      if (label === undefined) bad.push(`locales/${loc}/layout.json 에 nav.${m.navKey} 없음 (cueMenus '${m.name}')`);
      else if (label !== m.name) bad.push(`이름 불일치 [${loc}] nav.${m.navKey}: 화면='${label}' vs cueMenus='${m.name}'`);
    }
  }

  // ② 사이드바 features 메뉴가 전부 실려 있는가 — 새 메뉴를 추가하고 여기 안 넣으면 Cue 가 그 메뉴를 모른다
  try {
    const navSrc = fs.readFileSync(`${ROOT}/dev-frontend/src/config/navMenus.ts`, 'utf8');
    const known = new Set(menus.CUE_MENUS.map((m) => m.navKey));
    const re = /labelKey:\s*'nav\.([A-Za-z]+)'[^}]*section:\s*'features'/g;
    let mm;
    while ((mm = re.exec(navSrc))) {
      if (!known.has(mm[1])) bad.push(`navMenus.ts features 메뉴 nav.${mm[1]} 가 cueMenus.js 에 없음 — Cue 가 이 메뉴를 모른다`);
    }
  } catch (e) { bad.push(`navMenus.ts 읽기 실패: ${e.message}`); }

  // ③ LLM 에게 나가는 문자열 안의 메뉴 이름은 **전부 M/헬퍼 경유**여야 한다.
  //    Fable 이 첫 판본("한 줄에 3개 이상") 의 구멍 두 개를 잡았다(2026-09-03):
  //      ⓐ 줄바꿈된 목록(줄당 1개)을 못 잡아 SYSTEM_PROMPT_GUEST 가 Q mail·Q project·
  //         Q info·Q file 이 빠진 채 낡아 있었다
  //      ⓑ composeMarkdown 의 '## 회사 자료 (Q info)' 같은 단발 손타이핑도 못 잡았다
  //    그래서 개수 휴리스틱을 버리고 **손으로 적었는가** 하나로 판정한다.
  //    예외는 둘뿐: 주석, 그리고 '없는 메뉴' 를 가르치는 부정문.
  const names = menus.CUE_MENUS.map((m) => m.name);
  for (const relPath of ['dev-backend/services/cuePrompts.js', 'dev-backend/services/cue_context.js']) {
    let src;
    try { src = fs.readFileSync(`${ROOT}/${relPath}`, 'utf8'); } catch { continue; }
    src.split('\n').forEach((line, i) => {
      if (line.trimStart().startsWith('//')) return;                 // 주석은 설명
      if (/\bM\.[a-zA-Z]+|menuList|menuRuleBlock/.test(line)) return; // 이미 단일 원천 경유
      if (/없는 메뉴|없다\b/.test(line)) return;                      // "Q knowledge 는 없다" 같은 부정문
      const hit = names.filter((n) => line.includes(n));
      if (hit.length) {
        bad.push(`${relPath}:${i + 1}: 메뉴 이름 ${hit.map((h) => `'${h}'`).join('·')} 을 문자열로 직접 씀 — cueMenus.js 의 M.<navKey>/menuList*() 를 쓸 것`);
      }
    });
  }

  // ④ Cue «○○ 열어 줘»(cueOpenScreen.SCREENS) ↔ 화면 메뉴 표(WORKSPACE_MENUS) — 키·역할·권한 키가 같은가.
  //    메뉴를 더하고 여기를 빠뜨리면 Cue 가 그 화면을 못 열고, 권한 키가 갈라지면 못 보는 화면의 단추가 나간다.
  try {
    const { SCREENS } = require(`${ROOT}/dev-backend/services/cueOpenScreen.js`);
    const src = fs.readFileSync(`${ROOT}/dev-frontend/src/config/navMenus.ts`, 'utf8');
    const block = src.slice(src.indexOf('export const WORKSPACE_MENUS'), src.indexOf('export const ADMIN_MENUS'));
    const nav = {};
    for (const x of block.matchAll(/\{ key: '([^']+)'[^\n]*?roles: ('any'|\[[^\]]*\])([^\n]*)\}/g)) {
      nav[x[1]] = `${(x[2].match(/'(\w+)'/g) || []).join('').replace(/''/g, ',').replace(/'/g, '')}|${(/permKey: '(\w+)'/.exec(x[3]) || [])[1] || ''}`;
    }
    const cue = Object.fromEntries(Object.entries(SCREENS).map(([k, [r, p]]) => [k, `${[].concat(r).join(',')}|${p || ''}`]));
    if (Object.keys(nav).length < 20) bad.push(`navMenus.ts WORKSPACE_MENUS 를 못 읽음(${Object.keys(nav).length}개) — 대조 무효`);
    for (const k of new Set([...Object.keys(nav), ...Object.keys(cue)])) {
      if (nav[k] !== cue[k]) bad.push(`cueOpenScreen '${k}': 화면 메뉴 표='${nav[k] ?? '없음'}' vs Cue='${cue[k] ?? '없음'}'`);
    }
  } catch (e) { bad.push(`cueOpenScreen 대조 실패: ${e.message}`); }

  report('menuname', `LLM 프롬프트 메뉴 이름 ↔ 화면 라벨 (메뉴 ${menus.CUE_MENUS.length}개 × ko/en)`, bad.length === 0, bad);
}

// ─────────────────────────────────────────────────────────────
// cuename — 화면 속 AI 의 이름은 «Cue» 하나 (D92 · docs/CUE_UNIFY_DESIGN.md 4절)
//   «AI» 라는 낱말은 사용량·외부 앱 연결·동의·약관·랜딩·관리자에만. 새 문구가 다시 «AI 로 …» 로 갈라지면 여기서 막는다.
//   남겨 둘 까닭이 있는 문구는 아래 허용 목록에 까닭이 읽히는 자리로 더한다(목록 밖 = 실패).
const CUENAME_FREE_NS = new Set(['landing', 'admin', 'legal']);
const CUENAME_ALLOW = [
  /^common:(apitoken|adminFeedback|adminInq|adminReplyDraft|provenance\.agent)/, // 외부 AI 앱 · 관리자
  /^common:stepUp\.why\.ai_key$/, /^profile:security\.action\.agent_grant_create$/,   // 외부 AI 앱 연결(본인 확인 까닭 · 보안 기록)
  /^common:(limit|trialBanner)\./, /^auth:/, /^plan:/, /^settings:addon\./,         // 사용량·한도·요금
  /^layout:nav\.(aiUsage|searchAliases)/, /^settings:cue\.(usageLink|sectionDesc)$/, /^common:cueTip\.title$/,
  /^profile:(aiApps|agentConsent|devConnect)\./, /^settings:(aiAgent|serviceKey|wsDeletion|wspage)\./,
  /^qmail:sentVia/, /^qtalk:(chat\.viaAgentGeneric|page\.comingSoon)/, /^qcalendar:defaults\./, /^org:activity\./, /^dashboard:onboarding\.step\.connect_ai_app/,
  /^cueagent:/, /^dashboard:.*\.cue_declined$/,                                     // Cue 에이전트 — 전송 고지의 «AI 학습» 등(이름은 Cue 하나 · 아래 OLD_AGENT_NAME 이 따로 막는다)
  /\.consentTitle$/, /^qfile:chatExtract\.privacy$/, /^payroll:statement\.hint$/,   // 자료가 AI 로 나간다는 고지
  /^common:signupSurvey\./, /^profile:qnoteProfile\.bioPlaceholder$/, /^settings:brand\.taglinePlaceholder$/, // 예문
];
// 에이전트의 옛 이름·구독 표현 — 허용 목록보다 먼저 본다(D105). 외부 AI 앱 연결의 «내 AI 앱»·«내 AI 비서» 는 다른 기능이라 뺀다.
const OLD_AGENT_NAME = /(?<![가-힣])내 AI(?! ?(앱|비서))|(?<![A-Za-z])[Mm]y AI(?! (app|assistant))|Claude ?(로그인|구독)|Claude (login|subscription)|Cue · (내 PC|[Mm]y PC)/;
function cueNameBad(ns, key, text) {
  const id = `${ns}:${key}`;
  if (ns !== 'admin' && OLD_AGENT_NAME.test(text)) return `${id} — 에이전트 이름은 «Cue» 하나(«${text.match(OLD_AGENT_NAME)[0]}»)`;
  if (CUENAME_FREE_NS.has(ns)) return null;
  if (/Cue에게|Q ?helper/.test(text)) return `${id} — «${/Q ?helper/.test(text) ? 'Q helper' : 'Cue에게'}» → «Cue»·«Cue 에게»`;
  if (/✨/.test(text)) return `${id} — 글자 ✨ 대신 CueStar`;
  // 단추·창의 «Cue N회» 숫자는 서버(plans.js CUE_ACTION_WEIGHTS)가 준다 — 문구에 박으면 바뀔 때 낡는다(요금·한도 200회 같은 세 자리는 대상 아님)
  if (!/_(one|other)$/.test(key) && /Cue \d{1,2}회|(?<![\d,.])\d{1,2} Cue(?! action)|uses \d+ Cue/.test(text)) return `${id} — «Cue N회» 숫자를 글자로 적음 → CueHint·useCueCostText`;
  if (CUENAME_ALLOW.some((re) => re.test(id))) return null;
  return /(?<![A-Za-z])AI(?![A-Za-z])/.test(text) ? `${id} — «AI» → «Cue» («${text.slice(0, 50)}»)` : null;
}
function checkCueName() {
  const bad = []; let n = 0;
  if (!cueNameBad('cueagent', 'x', '내 AI 로 실행') || !cueNameBad('cueagent', 'x', 'Run with my AI') || !cueNameBad('cueagent', 'x', '내 Claude 구독으로') || cueNameBad('common', 'apitoken.x', '내 AI 앱 연결 (개인)')) bad.push('옛 에이전트 이름 대조군이 어긋남 — 검사가 재지 못한다');
  for (const f of fs.readdirSync(`${ROOT}/dev-backend/services/cueAgent`)) {   // 알림 문구는 서버가 쓴다
    fs.readFileSync(`${ROOT}/dev-backend/services/cueAgent/${f}`, 'utf8').split('\n').forEach((l, i) => { if (!/^\s*(\/\/|\*)/.test(l) && OLD_AGENT_NAME.test(l)) bad.push(`services/cueAgent/${f}:${i + 1} — 옛 에이전트 이름`); });
  }
  if (!cueNameBad('qtask', 'x', 'AI 로 만들기') || !cueNameBad('qtask', 'x', 'Cue에게') || cueNameBad('qtask', 'x', 'Cue 요약 · MAIL') || cueNameBad('plan', 'x', 'AI 사용량') || !cueNameBad('qtask', 'x', '전체 일정은 Cue 8회') || !cueNameBad('qtask', 'x', '1 Cue per run') || cueNameBad('plan', 'x', '충전 — Cue 200회')) bad.push('양성 대조 실패 — 판정이 죽어 있다');
  for (const loc of ['ko', 'en']) {
    const dir = `${ROOT}/dev-frontend/public/locales/${loc}`;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
      const go = (v, k) => {
        if (typeof v === 'string') { n += 1; const b = cueNameBad(f.slice(0, -5), k, v); if (b) bad.push(`[${loc}] ${b}`); }
        else if (v && typeof v === 'object') for (const [a, c] of Object.entries(v)) go(c, k ? `${k}.${a}` : a);
      };
      go(JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8')), '');
    }
  }
  if (n < 5000) bad.push(`문구를 ${n}개밖에 못 읽음 — 재지 못했다`);
  report('cuename', `화면 속 AI 이름은 «Cue» 하나 (${n}개 문구)`, bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// statuslabel — LLM 컨텍스트의 상태 라벨 ↔ 화면 문구 일치 + raw ENUM 유출 0
// ═══════════════════════════════════════════════
//   2026-09-03 Fable 판정. Cue 답변에 DB ENUM 이 그대로 나갔다:
//     "• 김도윤 · 하나커피 (invited)"  ← `invited` 는 우리 컬럼값이지 사용자의 말이 아니다.
//   더 나쁜 것: composeMarkdown 은 **고객 대화방 답변에도 쓰인다** — 이미 고객에게 나가고 있었다.
//   라벨 정본은 dev-backend/services/cueLabels.js 한 벌. 화면과 같은 말인지는 여기서 본다.
//   ("같은 술어" 라고 주석에 쓰면 갈라진다 — 기계가 대조해야 한다.
//    memory feedback_comment_lies_predicate_drifts)
function checkStatusLabel() {
  const bad = [];
  let labels = null;
  try {
    labels = require(`${ROOT}/dev-backend/services/cueLabels.js`).LABELS;
  } catch (e) {
    report('statuslabel', 'Cue 상태 라벨 ↔ 화면 문구', false, [`cueLabels.js 로드 실패: ${e.message}`]);
    return;
  }
  const readJson = (rel) => {
    try { return JSON.parse(fs.readFileSync(`${ROOT}/dev-frontend/public/locales/ko/${rel}`, 'utf8')); }
    catch (e) { bad.push(`locales/ko/${rel} 읽기 실패: ${e.message}`); return null; }
  };
  const dig = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);

  // ① 라벨 대조 — 화면이 쓰는 키와 같은 말인가
  //    업무는 4차원(status.<code>.<관점>) 이고 Cue 는 관찰자라 observer 를 본다.
  const clients = readJson('clients.json');
  const qtask = readJson('qtask.json');
  const qbill = readJson('qbill.json');
  const pairs = [
    ['client', clients, (code) => dig(clients, `status.${code}`)],
    ['project', clients, (code) => dig(clients, `projectStatus.${code}`)],
    ['task', qtask, (code) => dig(qtask, `status.${code}.observer`)],
    ['invoice', qbill, (code) => dig(qbill, `invoices.status.${code}`)],
  ];
  let compared = 0;
  for (const [kind, src, get] of pairs) {
    if (!src) continue;
    for (const [code, mine] of Object.entries(labels[kind] || {})) {
      const theirs = get(code);
      if (theirs === undefined) { bad.push(`${kind}.${code}: 화면 i18n 에 해당 키가 없다 — 화면에서 사라진 상태값인지 확인할 것`); continue; }
      compared++;
      if (theirs !== mine) bad.push(`${kind}.${code}: 화면='${theirs}' vs cueLabels='${mine}'`);
    }
  }

  // ② raw ENUM 유출.
  //   ★ 첫 판본은 `${ident.status}` 만 봤다가 **거짓 통과**했다 (Fable 2026-09-03):
  //       `${p.status || '-'}`   ← 폴백 연산자가 붙어 안 걸림
  //       `.map(([s, n]) => \`${s} ${n}\`)` ← 구조분해라 이름에 status 가 없음
  //     둘 다 실제 답변으로 나갔다("진행(in_progress) 상태인 업무는 2건").
  //     → 소스 정규식은 넓히되, **그것만으로는 또 샌다.** 아래 ②-b 에서 실제로 만들어진
  //       마크다운을 스캔한다. 코드 모양이 아니라 결과물로 판정한다.
  const STATUS_CODES = [...new Set(Object.values(labels).flatMap((m) => Object.keys(m)))];
  for (const rel of ['dev-backend/services/cue_context.js', 'dev-backend/routes/cue.js']) {
    let src;
    try { src = fs.readFileSync(`${ROOT}/${rel}`, 'utf8'); } catch { continue; }
    src.split('\n').forEach((line, i) => {
      if (line.trimStart().startsWith('//')) return;
      if (/label\(/.test(line)) return;                       // 이미 라벨 경유
      if (!/parts\.push|ctxBlock|`/.test(line)) return;        // 프롬프트로 나가는 줄만
      // 폴백·옵셔널 체이닝·공백 허용
      if (/\$\{[^}]*\b(status|kind)\b[^}]*\}/.test(line)) {
        bad.push(`${rel}:${i + 1}: 상태값을 raw 로 프롬프트에 실음 — services/cueLabels.js 의 label() 을 쓸 것`);
      }
    });
  }

  // ②-b 실제 마크다운 스캔 — composeMarkdown 이 만든 결과물에 상태 코드가 그대로 있는가.
  //   양성 대조군: 일부러 코드를 한 개 심어 검출되는지 먼저 확인한다(빈 입력으로 "0건=정상" 금지).
  //   ※ cue_context 는 models 를 끌어와 DB 환경변수를 요구한다 → 백엔드 cwd 에서 별도 프로세스로 돈다.
  try {
    const script = [
      "require('dotenv').config();",
      "const { composeMarkdown } = require('./services/cue_context');",
      "const probe = composeMarkdown({ overview: { taskTotal: 3, taskCounts: { in_progress: 2, not_started: 1 }, counts: {} },",
      "  matches: { projects: [{ id:1, name:'P', status:'active' }], clients: [{ id:1, company_name:'C', status:'invited' }] } });",
      "const canary = composeMarkdown({ matches: { projects: [{ id:1, name:'P', status:'zzcanaryzz' }] } });",
      "process.stdout.write('<<'+JSON.stringify({ probe, canaryOk: canary.indexOf('zzcanaryzz') >= 0 }));",
      // ★ 명시적 종료 — models 가 DB 커넥션을 열어 두면 프로세스가 안 죽어 execFileSync 가 타임아웃난다
      //   (실제로 한 번 ETIMEDOUT 으로 검사가 통째로 실패했다).
      "process.exit(0);",
    ].join('\n');
    const out = cp.execFileSync(process.execPath, ['-e', script],
      { cwd: `${ROOT}/dev-backend`, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 30000 });
    const { probe, canaryOk } = JSON.parse(out.slice(out.indexOf('<<') + 2));
    // 양성 대조군 — 심은 값이 결과물에 안 나오면 이 검사는 아무것도 못 잡는 상태다
    if (!canaryOk) bad.push('마크다운 스캔 카나리 실패 — 심은 값이 결과물에 안 나온다(검사가 죽어 있다)');
    const found = STATUS_CODES.filter((c) => new RegExp(`\\b${c}\\b`).test(probe));
    if (found.length) bad.push(`composeMarkdown 결과물에 raw 상태 코드 노출: ${found.join(', ')} — label() 경유로 바꿀 것`);
  } catch (e) {
    bad.push(`composeMarkdown 결과물 스캔 실패: ${String(e.message).slice(0, 160)}`);
  }

  // ③ 사용량 종류(action_type)에 화면 라벨이 있는가
  //    PlanSettings 는 `t('usage.cueKind.'+kind, kind)` — 라벨이 없으면 **키를 그대로** 그린다.
  //    즉 라벨을 안 넣으면 사용자가 사용량 화면에서 'task_extraction' 같은 내부값을 읽는다.
  //    (2026-09-03 실측: 라벨 없는 종류가 이미 9종이었고 신규 'help' 가 열 번째가 될 뻔했다.)
  let kinds = [];
  try {
    const src = ['dev-backend/services', 'dev-backend/routes']
      .flatMap((d) => walk(`${ROOT}/${d}`, ['.js']))
      .map((f) => fs.readFileSync(f, 'utf8')).join('\n');
    kinds = [...new Set([...src.matchAll(/recordUsage\(\s*[^,]+,\s*'([a-z_]+)'/g)].map((m) => m[1]))];
  } catch (e) { bad.push(`action_type 수집 실패: ${e.message}`); }
  for (const loc of ['ko', 'en']) {
    let ck;
    try { ck = JSON.parse(fs.readFileSync(`${ROOT}/dev-frontend/public/locales/${loc}/plan.json`, 'utf8'))?.usage?.cueKind || {}; }
    catch (e) { bad.push(`locales/${loc}/plan.json 읽기 실패: ${e.message}`); continue; }
    for (const k of kinds) {
      if (!ck[k]) bad.push(`usage.cueKind.${k} 라벨 없음 [${loc}] — 사용량 화면에 내부값 '${k}' 이 그대로 뜬다`);
    }
  }

  report('statuslabel', `Cue 상태 라벨 ↔ 화면 문구 (${compared}개 대조) · 사용량 종류 ${kinds.length}종 라벨 · raw ENUM 유출`, bad.length === 0, bad);
}


// ═══════════════════════════════════════════════
// overlaytop — 우측 패널·드로어의 상단 기준선은 토큰이어야 한다 (2026-09-06 박제)
//   Irene: "다른 우측패널들도 다 체크해야 해? 컴포넌트 기본은 없어?"
//   기본은 있다(components/Common/DetailDrawer). 그런데 직접 그린 우측 패널 7곳이
//   각자 `top: 0` / `top: 56px` / `--pq-mobile-chrome` 로 갈라져 있었다 —
//   태블릿 탭 모드에서 탭바를 파고들거나(0), 없는 헤더만큼 헛자리를 뒀다(56).
//   화면을 하나씩 눈으로 확인하는 것은 답이 아니다. **갈라지는 것 자체를 막는다.**
//
//   대상: position:fixed + right:0 인 styled (= 우측에 붙는 패널·드로어).
//   기준: top 이 --chrome-top / --pq-chrome-bottom 토큰이어야 한다.
//   제외: 가운데 모달(inset:0 로 전면을 덮는 것)은 크롬을 덮는 게 맞다 — right:0 만으론
//        모달도 걸리므로 left:0 이 같이 있으면(=전폭) 뺀다. 팝오버/드롭다운(top:100%,
//        auto, calc, 50%)도 앵커가 다른 물건이라 뺀다.
function checkOverlayTop() {
  const files = walk(`${ROOT}/dev-frontend/src`, ['.ts', '.tsx']);
  const OK = /--chrome-top|--pq-chrome-bottom|--pq-panel-top|\$\{belowTabs\}|\$\{belowChrome\}|\$\{panelTop\}/;
  const SKIP_TOP = /^(auto|50%|100%|calc\(|\$\{)/;
  const hits = [];
  for (const f of files) {
    const src = read(f);
    const re = /(?:export\s+)?const\s+(\w+)\s*=\s*styled[^`]*`([\s\S]*?)\n`;/g;
    let m;
    while ((m = re.exec(src)) !== null) {
      const [, name, body] = m;
      if (!/position:\s*fixed/.test(body)) continue;
      if (!/right:\s*0/.test(body)) continue;               // 우측에 붙는 것만
      if (/left:\s*0/.test(body) && !/width:/.test(body)) continue; // 전폭 배경 = 모달류
      if (OK.test(body)) continue;                            // 토큰 사용 — 통과
      const tm = body.match(/top:\s*([^;\n]+)/);
      if (!tm) continue;                                      // top 앵커 없음(bottom 시트 등)
      const val = tm[1].trim();
      if (SKIP_TOP.test(val)) continue;                       // 팝오버·드롭다운
      const line = src.slice(0, m.index).split('\n').length;
      hits.push(`${rel(f)}:${line}: ${name} → top: ${val.slice(0, 40)}`);
    }
  }
  report('overlaytop', '우측 패널 상단 기준선이 토큰 (하드 게이트)', hits.length === 0, hits);
}

// ═══════════════════════════════════════════════
// phonetop — **폰 분기에서 «크롬 아래» 를 숫자로 적지 않는다** (2026-09-17 박제)
//
//   Irene: *"모바일에서 문서에서 +버튼 누르면 드롭다운 메뉴가 위로 올라가서 잘려"*
//
//   실측 9곳이 폰 미디어쿼리 안에서 `position: fixed; top: 68px|70px` 이었다.
//   그 숫자는 «모바일 헤더 56px + 여백» 을 손으로 계산한 것인데, 상태바(노치)가 있는 기기에서는
//   크롬이 `calc(56px + safe-top)` 으로 커진다 — 그 순간 오버레이가 **헤더 뒤로 숨는다.**
//   브라우저에서는 safe-top 이 0 이라 **재현되지 않는다**(memory feedback_js_constant_cannot_be_responsive).
//
//   ★ 기존 `overlaytop` 가드는 `right: 0` 인 것만 봐서 이 9곳을 **한 번도 못 봤다**
//     (`right: 16px` 이었다). 술어를 좁게 잡으면 같은 결함이 옆으로 새 나간다.
//   정본은 `--pq-chrome-bottom` / `theme/layout.belowChrome` 하나다.
function checkPhoneTop() {
  const files = walk(`${ROOT}/dev-frontend/src`, ['.ts', '.tsx']);
  const hits = [];
  let scanned = 0;
  for (const f of files) {
    const src = read(f);
    if (!/position:\s*fixed/.test(src)) continue;
    const re = /(?:export\s+)?const\s+(\w+)\s*=\s*styled[^`]*`([\s\S]*?)\n`;/g;
    let m;
    while ((m = re.exec(src)) !== null) {
      const [, name, body] = m;
      if (!/position:\s*fixed/.test(body)) continue;
      scanned += 1;
      // 폰·태블릿 분기 블록만 — 중괄호 짝을 맞춰 자른다(창으로 재면 거짓 판정이 난다)
      const mq = /@media[^{]*max-width:\s*(\d+)px[^{]*\{/g;
      let q;
      while ((q = mq.exec(body)) !== null) {
        if (Number(q[1]) > 768) continue;
        let i = q.index + q[0].length, depth = 1;
        while (i < body.length && depth > 0) {
          if (body[i] === '{') depth += 1; else if (body[i] === '}') depth -= 1;
          i += 1;
        }
        const block = body.slice(q.index + q[0].length, i - 1);
        const tm = block.match(/top:\s*(\d+)px/);
        if (!tm) continue;
        const px = Number(tm[1]);
        if (px < 40 || px > 120) continue;   // 크롬 높이대의 숫자만 — 12px 같은 여백은 대상이 아니다
        const line = src.slice(0, m.index).split('\n').length;
        hits.push(`${rel(f)}:${line}: ${name} → 폰 분기에 top: ${px}px. `
          + '`calc(var(--pq-chrome-bottom, 56px) + N px)` 또는 `theme/layout.belowChrome` 을 쓸 것');
      }
    }
  }
  report('phonetop', `폰 오버레이 상단을 숫자로 적지 않는다 (하드 게이트 · fixed styled ${scanned}개)`,
    hits.length === 0, hits);
}

// ═══════════════════════════════════════════════
// modalportal — 전면 모달은 **body 로 포털**해야 한다 (2026-09-07 박제)
//   Irene: "이게 우측패널 뒤로 떠. 모든 팝업은 무조건 최상위 아니야?
//           팝업이 기본 컴포넌트로 사용안된 곳들이 있어?"
//
//   z-index 숫자는 **조상이 층(stacking context)을 만들지 않았을 때만** 최상위다.
//   사이드바는 `position:fixed; z-index:100` 이고 태블릿 이하에서는 `transform` 까지 걸린다
//   (MainLayout.tsx Sidebar). 그 안에서 그려진 z-index 1100 모달은
//     · 데스크탑 — 사이드바의 100 층에 갇혀 업무 상세 드로어(130) **뒤로** 깔리고
//     · 태블릿·폰 — transform 이 containing block 이 되어 백드롭이 사이드바(240px) 안에 그려진다.
//       사이드바가 닫혀 있으면 화면 밖이라 **한 픽셀도 안 보인다.**
//   숫자를 올려서 될 일이 아니라 **층 밖으로 나가야** 한다 → createPortal(document.body).
//
//   대상: position:fixed + 전면(inset:0 또는 top/left/right/bottom 이 모두 0) + z-index 지정.
//   판정: 그 styled 를 가진 파일이 createPortal 을 쓰는가.
//   래칫 — 기존 부채는 동결, **증가만 실패**. (2026-09-07 최초 동결 시점 65개)
// ═══════════════════════════════════════════════
function checkModalPortal() {
  const files = walk(`${ROOT}/dev-frontend/src`, ['.ts', '.tsx']);
  const current = {};
  const samples = [];
  for (const f of files) {
    const src = read(f);
    if (/createPortal/.test(src)) continue;          // 포털 쓰는 파일 — 통과
    let n = 0;
    const re = /(?:export\s+)?const\s+(\w+)\s*=\s*styled[^`]*`([\s\S]*?)\n`;/g;
    let m;
    while ((m = re.exec(src)) !== null) {
      const [, name, body] = m;
      if (!/position:\s*fixed/.test(body)) continue;
      const full = /inset:\s*0/.test(body)
        || (/top:\s*0/.test(body) && /left:\s*0/.test(body) && /right:\s*0/.test(body) && /bottom:\s*0/.test(body));
      if (!full) continue;
      if (!/z-index:\s*\d/.test(body)) continue;      // 층을 주장하지 않는 것은 배경 장식
      n++;
      if (samples.length < 8) samples.push(`${rel(f)}: ${name}`);
    }
    if (n) current[rel(f)] = n;
  }
  const r = ratchet('modalportal', current, samples);
  report(
    'modalportal',
    `전면 모달 body 포털 래칫 (미포털 ${r.curTotal} / 동결 ${r.baseTotal}${r.improved ? ` · 개선 ${r.improved}` : ''})`,
    r.fails.length === 0,
    r.fails.length ? r.fails : r.sampleLines.slice(0, 3),
  );
}

// ═══════════════════════════════════════════════
// modalradius — 팝업 **마지막 조각**이 껍데기의 하단 라운드를 덮으면 안 된다 (2026-09-10 박제)
//   Irene: "지금 팝업들이 하단에 라운드가 없어졌어. 사각라운드 다 나와야 하는데
//           하단만 직각으로 된 팝업 컴포넌트 있으면 맞춰서 라운드 줘."
//
//   구조가 늘 같다 — Dialog 가 14px 라운드를 그리고, 그 안 **마지막 자식**(Footer/액션 줄)이
//   흰 사각 배경이라 라운드를 덮는다. 헤더는 배경이 없어 **위만 둥글게** 보인다.
//   2026-09-07 에 StandardModal 하나를 고쳤는데 **복사본 7개가 그 수리를 못 받아** 사흘 만에
//   같은 신고가 돌아왔다(memory feedback_copied_component_drifts_extract_shell).
//
//   Dialog 에 overflow:hidden 을 주면 안쪽 팝오버·셀렉트 메뉴가 같이 잘리므로 쓰지 않는다.
//   정본은 components/Common/modalShell.ts 의 `modalFooterRadius` 하나다.
//
//   판정: 파일이 라운드 있는 모달 껍데기(border-radius + max-width + flex column)를 선언하면서,
//         배경 + border-top 을 가진 푸터류 styled 에 라운드 규격이 없으면 위반.
//   하드 게이트 — 부채를 0 으로 만들고 시작하므로 래칫이 아니다.
// ═══════════════════════════════════════════════
function checkModalRadius() {
  const files = walk(`${ROOT}/dev-frontend/src`, ['.tsx']);
  const bad = [];
  let shells = 0;
  for (const f of files) {
    const src = read(f);
    const decls = [];
    const re = /(?:export\s+)?const\s+(\w+)\s*=\s*styled\.?(\w+)?[^`]*`([\s\S]*?)\n`;/g;
    let m;
    while ((m = re.exec(src))) decls.push({ name: m[1], tag: m[2] || '', body: m[3] });
    // 라운드 있는 팝업 껍데기가 있는 파일만 본다 (전면 모달 컨테이너 모양)
    const shell = decls.find((d) => /border-radius:\s*\d+px/.test(d.body)
      && /max-width:/.test(d.body)
      && /flex-direction:\s*column/.test(d.body)
      && !/(?<!-)padding:\s*[^;]*\d/.test(d.body)          // padding 있으면 푸터가 모서리에 안 닿는다
      && !/overflow(-[xy])?:\s*(hidden|auto|scroll|clip)/.test(d.body));  // 껍데기가 이미 자르면 안전(auto/scroll 도 모서리를 자른다)
    if (!shell) continue;
    shells++;
    for (const d of decls) {
      if (!/Footer|Actions|BottomBar/i.test(d.name)) continue;
      // 표 셀·행은 팝업의 마지막 자식이 아니다 — 이름만 Footer 인 것들(2026-09-10 거짓 양성 1건).
      if (/^(td|th|tr|tbody|tfoot|thead|table)$/.test(d.tag)) continue;
      if (!/background:\s*(#|rgb|white)/.test(d.body)) continue;   // 배경이 없으면 라운드를 못 덮는다
      if (!/border-top/.test(d.body)) continue;                     // 하단 줄이 아닌 것 제외
      if (/modalFooterRadius|border-radius/.test(d.body)) continue;  // 규격 있음 — 통과
      bad.push(`${rel(f)}: ${d.name} — ${shell.name}(라운드)의 하단을 흰 배경이 덮는다. modalShell 의 modalFooterRadius 를 붙일 것`);
    }
  }
  report(
    'modalradius',
    `팝업 하단 라운드 (하드 게이트 · 라운드 껍데기 ${shells}곳)`,
    bad.length === 0,
    bad.length ? bad : ['마지막 조각이 껍데기 라운드를 덮는 곳 없음'],
  );
}

// ═══════════════════════════════════════════════
// sharedrive — Drive API 호출은 **공유(팀) 드라이브를 볼 수 있어야** 한다 (2026-09-07 박제)
//   Irene: "나는 팀 드라이브 중심으로 계속 요구한거고 그에 따라 기능이 제대로 적용되고"
//
//   Google Drive API v3 는 `supportsAllDrives` 가 없으면 공유 드라이브의 파일·폴더를
//   **404 "File not found"** 로 준다. "권한 없음" 도 "토큰 만료" 도 아니고 **없는 것처럼** 응답한다.
//   그래서 이 누락은 연결 문제로 오진되고(실제로 그랬다), 팀 드라이브 요구가 구조적으로 성립하지 않는다.
//   2026-09-07 이전에는 이 파라미터가 코드 전체에 **한 군데도 없었다.**
//
//   판정: `drive.files.<op>({...})` · `drive.changes.list({...})` 첫 인자에 supportsAllDrives 가 있는가.
//         list 계열은 includeItemsFromAllDrives 도 함께.
//   ★ 하드 게이트 — 래칫이 아니다. 새 호출을 추가하면 그 자리에서 실패한다.
// ═══════════════════════════════════════════════
function checkSharedDrive() {
  // ★ `dev-backend/test-*.js` 는 제외한다 — CLAUDE.md 검증 관례상 만들고 바로 지우는 임시
  //   스크립트이고 .gitignore 에도 들어 있다. 제품 코드가 아닌 것으로 하드 게이트가 깨지면
  //   진짜 위반이 묻힌다(2026-09-07: 검증 중이던 임시 파일 때문에 빨간불이 났다).
  const files = walk(`${ROOT}/dev-backend`, ['.js'])
    .filter((f) => !/node_modules/.test(f))
    .filter((f) => !/\/dev-backend\/test-[^/]*\.js$/.test(f));
  const bad = [];
  let total = 0;
  const re = /drive\.(files\.(?:create|get|list|update|delete)|changes\.list)\(\{/g;
  for (const f of files) {
    const src = read(f);
    if (!/drive\.(files|changes)\./.test(src)) continue;
    let m;
    while ((m = re.exec(src)) !== null) {
      // 첫 인자 객체를 중괄호 균형으로 잘라낸다
      let depth = 1;
      let j = m.index + m[0].length;
      while (depth > 0 && j < src.length) {
        if (src[j] === '{') depth++;
        else if (src[j] === '}') depth--;
        j++;
      }
      const body = src.slice(m.index + m[0].length, j - 1);
      total++;
      const isList = /list$/.test(m[1]);
      const missing = [];
      if (!/supportsAllDrives/.test(body)) missing.push('supportsAllDrives');
      if (isList && !/includeItemsFromAllDrives/.test(body)) missing.push('includeItemsFromAllDrives');
      if (missing.length) {
        const line = src.slice(0, m.index).split('\n').length;
        bad.push(`${rel(f)}:${line} drive.${m[1]} — ${missing.join(', ')} 누락 (공유 드라이브가 404 로 보인다)`);
      }
    }
  }
  report(
    'sharedrive',
    `Drive 호출 공유드라이브 지원 (하드 게이트 · 호출 ${total}곳)`,
    bad.length === 0,
    bad.length ? bad : [`전 호출이 supportsAllDrives 를 넘긴다`],
  );
}

// ═══════════════════════════════════════════════
// rawmarkup — 사용자에게 보이는 문구에 **마크다운·HTML 이 그대로** 들어가면 안 된다 (2026-09-07 박제)
//   로케일 문자열은 그냥 텍스트로 렌더된다. `**강조**` 를 적으면 화면에 별표가 그대로 나온다.
//   내가 설명을 쓰면서 습관적으로 넣었고, 운영에 그대로 나갔다(Irene 화면에서 발견).
//   판정: 로케일 JSON 값에 `**…**` · `<b>` 같은 마크업이 있는가. 하드 게이트.
//   ★ 예외: 화면이 <Trans> 로 파싱하는 키(i18nKey 로 쓰이는 것)는 태그가 정상이다 —
//     그런 키는 이름에 `_html` 을 붙이기로 하고, 그것만 통과시킨다.
// ═══════════════════════════════════════════════
function checkRawMarkup() {
  const bad = [];
  let scanned = 0;
  for (const lang of ['ko', 'en']) {
    const dir = `${ROOT}/dev-frontend/public/locales/${lang}`;
    let files = [];
    try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')); } catch { continue; }
    for (const f of files) {
      let json;
      try { json = JSON.parse(read(`${dir}/${f}`)); } catch { continue; }
      const walk = (node, path) => {
        if (typeof node === 'string') {
          scanned++;
          if (/_html$/.test(path)) return;            // <Trans> 로 파싱하는 키는 예외
          if (/\*\*[^*]+\*\*/.test(node) || /<\/?(b|strong|i|em|u)>/i.test(node)) {
            bad.push(`${lang}/${f}: ${path} — "${node.slice(0, 60)}"`);
          }
          return;
        }
        if (node && typeof node === 'object') {
          for (const k of Object.keys(node)) walk(node[k], path ? `${path}.${k}` : k);
        }
      };
      walk(json, '');
    }
  }
  report(
    'rawmarkup',
    `사용자 문구에 날 마크업 없음 (하드 게이트 · 문자열 ${scanned}개)`,
    bad.length === 0,
    bad.length ? bad : ['로케일 문자열이 전부 평문이다'],
  );
}

// ═══════════════════════════════════════════════
// canary — **등록된 카나리가 러너 계약을 지키는가** (2026-09-09 신설)
//
//   `--suite all` 이 애초에 완주한 적이 없었다. `canary-sticky` 가 단독 실행형 IIFE 인데
//   SUITES 에 등록돼 있어서, 러너가 `suite.run()` 을 부르는 순간
//   `FATAL suite.run is not a function` 으로 죽고 **그 뒤 스위트가 하나도 안 돌았다.**
//   그래서 같은 시기에 `canary-hangul-ime` 이 등록조차 안 된 채 방치된 것도 아무도 몰랐다.
//   (한글 자모분리는 운영 #299·#389 로 두 번 신고된 계열이다.)
//
//   ★ 정적으로만 본다 — require 하면 IIFE 형 파일이 **브라우저를 띄우고 process.exit 까지**
//     부를 수 있다. 검사기가 검사 대상을 실행시키면 안 된다.
// ═══════════════════════════════════════════════
function checkCanaryContract() {
  const runPath = `${ROOT}/scripts/e2e/run.js`;
  if (!fs.existsSync(runPath)) { report('canary', 'e2e run.js 존재', false, [runPath]); return; }
  const runJs = read(runPath);
  const re = /^\s{2}([a-zA-Z0-9_]+):\s*\(\)\s*=>\s*require\('\.\/([a-zA-Z0-9-]+)'\)/gm;
  const rows = [];
  let m;
  while ((m = re.exec(runJs)) !== null) rows.push({ key: m[1], file: m[2] });

  const bad = [];
  for (const r of rows) {
    const f = `${ROOT}/scripts/e2e/${r.file}.js`;
    if (!fs.existsSync(f)) { bad.push(`${r.key} → ${r.file}.js 파일 없음`); continue; }
    const src = read(f);
    if (!/module\.exports\s*=\s*\{[\s\S]{0,300}?\brun\b/.test(src)) {
      bad.push(`${r.key} → ${r.file}.js 가 { run } 을 export 하지 않는다 — --suite all 이 여기서 FATAL 로 죽는다`);
    }
  }
  report('canary', `등록 카나리가 러너 계약 준수 (하드 게이트 · ${rows.length}개)`, bad.length === 0, bad);

  // 파일은 있는데 등록이 없으면 **영영 안 돈다.** 의도적 예외만 허용한다.
  //   · canary-ai-routine-fields — LLM 을 실제 호출해 Cue 쿼터를 쓴다(주석에 명시). 단독 실행 전용
  //   · canary-chat-emoji        — 단독 실행형(IIFE, exit 0/1). 러너 계약을 안 쓴다
  const KNOWN_STANDALONE = new Set(['canary-ai-routine-fields', 'canary-chat-emoji']);
  const files = fs.readdirSync(`${ROOT}/scripts/e2e`)
    .filter((f) => /^canary-.*\.js$/.test(f))
    .map((f) => f.replace(/\.js$/, ''));
  const registered = new Set(rows.map((r) => r.file));
  const orphan = files.filter((f) => !registered.has(f) && !KNOWN_STANDALONE.has(f));
  report('canary', '등록 안 된 카나리 없음 (있으면 한 번도 안 돈다)', orphan.length === 0,
    orphan.map((o) => `${o}.js 가 run.js SUITES 에 없다 — 등록하거나 의도적 예외로 명시할 것`));
}

// ═══════════════════════════════════════════════
// drawerwidth — **우측 곁패널 폭은 한 곳이 정한다** (2026-09-13 신설)
//
//   Irene 2026-09-13: *"솔루션 우측패널들 가로 사이즈가 왜 달라? 다 똑같이 통일해야 하는 거 아니야?
//   이랬다 저랬다 보이는게 있어서 검증 했으면 좋겠어."*
//
//   실측: `<DetailDrawer>` 호출부 **19곳이 420·440·460·480·520·560 여섯 가지**로 갈라져 있었다.
//   화면을 옮길 때마다 패널 폭이 바뀌어 "이랬다 저랬다" 로 보였다.
//   ★ 더 나쁜 것 — `theme/panelWidth.ts` 의 `OVERLAY_DRAWER.default` 주석에 이미
//     "구 460/480/520/560 난립 → 480 수렴" 이라고 적혀 있었다. **토큰은 있었는데 아무도 안 썼다.**
//     (memory `feedback_shared_wrapper_is_not_enforcement` — 공용 컴포넌트가 있다 ≠ 강제된다)
//   그래서 `width` prop 자체를 없앴다. 이 가드는 그것이 되살아나는 것을 막는다.
function checkDrawerWidth() {
  const files = walk(`${ROOT}/dev-frontend/src`, ['.tsx']);
  const bad = [];
  let opens = 0;
  for (const f of files) {
    const src = read(f);
    if (!src.includes('<DetailDrawer')) continue;
    const rel = f.replace(`${ROOT}/`, '');
    // 여는 태그 블록만 본다(자식 내용의 width= 는 무관하다)
    const re = /<DetailDrawer(?![.\w])([\s\S]*?)>/g;
    let m;
    while ((m = re.exec(src)) !== null) {
      opens += 1;
      if (/\bwidth\s*=/.test(m[1])) {
        const line = src.slice(0, m.index).split('\n').length;
        bad.push(`${rel}:${line} — <DetailDrawer> 에 width 를 넘겼다. 폭은 DetailDrawer 한 곳이 정한다`);
      }
    }
  }
  report('drawerwidth', `우측 곁패널 폭 단일 원천 (하드 게이트 · 여는 곳 ${opens}곳)`, bad.length === 0, bad);

  // 프리미티브 안에 폭 상수가 하나뿐인가 — 둘이 되면 다시 갈라진다
  const dd = read(`${ROOT}/dev-frontend/src/components/Common/DetailDrawer.tsx`);
  const consts = (dd.match(/const DRAWER_W\s*=\s*\d+/g) || []).length;
  report('drawerwidth', '프리미티브의 폭 상수는 하나', consts === 1,
    consts === 1 ? [] : [`DetailDrawer.tsx 의 DRAWER_W 선언이 ${consts}개 — 한 개여야 한다`]);
}

// ═══════════════════════════════════════════════
// capci — **앱 빌드 명령은 package.json 한 곳에서만 정한다** (2026-09-14 신설)
//
//   2026-09-14 안드로이드 Codemagic 빌드가 `exit 1` 로 죽었다:
//   *"android: 오프라인 폴백이 https://dev.planq.kr 인데 server.url 은 https://planq.kr"*
//
//   원인은 **같은 명령을 두 곳에 적어 둔 것**이다. iOS 스텝은 `npm run cap:beta` 를 부르는데
//   안드로이드 스텝만 `npx cap sync android` + 검사만 인라인으로 적어 뒀다. 그래서 앞 세션이
//   package.json 체인에 `cap-offline-fallback.js` 를 더했을 때 **안드로이드만 못 받았고**,
//   폴백 화면이 dev 를 가리킨 채 빌드 시점에야 잡혔다(생성물은 gitignore 라 리뷰로도 안 보인다).
//   → CI 는 `npm run cap:*` 만 부른다. 체인을 바꾸면 두 플랫폼이 같이 받는다.
//   (memory `feedback_same_value_multiple_formulas`)
function checkCapCi() {
  const f = `${ROOT}/codemagic.yaml`;
  const bad = [];
  let steps = 0;
  if (!fs.existsSync(f)) {
    report('capci', '앱 빌드 명령 단일 원천', true, []);
    return;
  }
  const src = read(f);
  src.split('\n').forEach((line, i) => {
    const t = line.trim();
    if (t.startsWith('#')) return;                    // 주석 안의 예시는 대상이 아니다
    if (/\bnpx\s+cap\s+(sync|copy|update)\b/.test(t)) {
      steps += 1;
      bad.push(`codemagic.yaml:${i + 1} — CI 가 \`cap sync\` 를 직접 부른다. \`npm run cap:beta\`·\`cap:beta:android\` 를 쓸 것(체인은 package.json 한 곳)`);
    }
    if (/\bnpm run cap:/.test(t)) steps += 1;
  });
  report('capci', `앱 빌드 명령 단일 원천 (하드 게이트 · cap 스텝 ${steps}개)`, bad.length === 0, bad);

  // package.json 의 beta 체인에 폴백 박기가 들어 있는가 — 빠지면 CI 가 통과해도 화면이 dev 를 가리킨다
  const pkg = read(`${ROOT}/dev-frontend/package.json`);
  const miss = [];
  for (const k of ['cap:beta', 'cap:beta:android', 'cap:sync:dev', 'cap:sync:prod']) {
    const m = new RegExp(`"${k.replace(/:/g, ':')}"\\s*:\\s*"([^"]*)"`).exec(pkg);
    if (!m) { miss.push(`package.json 에 ${k} 가 없다`); continue; }
    if (!/cap-offline-fallback/.test(m[1])) miss.push(`${k} 에 cap-offline-fallback 이 빠졌다`);
  }
  report('capci', 'cap 체인이 오프라인 폴백을 박는다', miss.length === 0, miss);
}

// ═══════════════════════════════════════════════
// avatarshape — **이름 앞 아이콘은 한 모양이다** (2026-09-14 신설)
//
//   Irene 2026-09-14: *"이름들 앞에 아이콘들 사용한 거 많은데 동그라미 쓸건지 라운드박스 쓸건지
//   통일해야 해."*
//
//   실측: 공용 `LetterAvatar`(라운드 박스, 크기×0.28)를 **30곳**이 쓰고 있는데,
//   손으로 만든 아바타 **12곳**이 `border-radius: 50%`(원형)였다 —
//   일정 참석자·프로젝트 멤버·워크스페이스 멤버·서명자·좌측 사용자·채팅 말풍선 아바타.
//   같은 사람이 화면마다 다른 모양으로 보였다.
//   ★ 공용 컴포넌트가 있다고 강제되지 않는다(memory `feedback_shared_wrapper_is_not_enforcement`).
//     그래서 가드로 못을 박는다. 점(dot)·배지·스텝 표시는 대상이 아니다 — 이름이 Avatar 인 것만 본다.
//  목록 행 **제목**의 글자 규격 — 화면마다 숫자를 적으면 폰 분기가 빠진다.
//
//   Irene 이 **두 번** 같은 신고를 했다:
//     2026-09-08 "모바일에서 q talk 리스트 제목이랑 q note 리스트 제목이 너무 글자가 작아.
//                 q mail이랑 q task가 좀 큰데 이게 적합한 것 같아. 통일해줘."
//     2026-09-17 "문서랑 메일리스트 제목이 모바일에서만 작아. 채팅이랑 테스크 등은 사이즈 큰데 여기에 맞춰."
//   첫 신고 때 `theme/tokens.listRowTitleCss` 를 만들었는데 **Q docs 는 받아 가지 않아** 13px 에 남았다.
//   ★ 토큰이 있다고 강제되지 않는다(memory `feedback_shared_wrapper_is_not_enforcement`).
//     같은 계열 두 번째 신고는 구조로 고친다 — 가드로 못을 박는다.
//
//   대상: 이름이 `RowTitle`·`ItemTitle`·`ListTitle`·`ThreadSubject` 인 styled 선언.
//   규칙: `listRowTitleCss` 를 쓰거나, 폰 분기(`max-width: 640px` 안의 `font-size`)를 **직접** 가질 것.
//   (굵기·색을 덮어쓰는 것은 자유다 — 크기의 폰 분기만 본다.)
function checkListRowTitle() {
  const files = walk(`${ROOT}/dev-frontend/src`, ['.tsx', '.ts']);
  const bad = [];
  let seen = 0;
  const NAMES = /^(\w*RowTitle|\w*ItemTitle|\w*ListTitle|ThreadSubject)$/;

  // px 로 환산 — rem 은 16 기준(저장소 전역 root font-size 는 기본값이다).
  const toPx = (raw) => {
    const m = /^([\d.]+)\s*(px|rem|em)$/.exec(String(raw).trim());
    if (!m) return null;                       // 보간식(${p => …})·calc 는 판정하지 않는다
    return m[2] === 'px' ? Number(m[1]) : Number(m[1]) * 16;
  };

  // ★ 폰 분기 «표기» 는 두 가지다 (2026-09-17, Fable 10차 ③(a)).
  //   저장소 표준은 `${mediaPhone}` 토큰인데(theme/breakpoints), 리터럴 `max-width: 640px` 만
  //   보면 **규격을 지킨 새 코드가 래칫을 올린다** — memory `feedback_guard_punishes_conformant_code`.
  //   그리고 "뒤 120자 안" 같은 창으로 재면 선언 순서에 따라 거짓 실패가 난다.
  //   그래서 여는 중괄호부터 **짝 맞는 닫는 중괄호까지** 블록을 실제로 잘라서 본다.
  const phoneBlock = (body) => {
    const marker = /(\$\{mediaPhone\}|@media[^{]*max-width:\s*640px[^{]*)\s*\{/g;
    let m;
    while ((m = marker.exec(body)) !== null) {
      let i = m.index + m[0].length, depth = 1;
      while (i < body.length && depth > 0) {
        if (body[i] === '{') depth += 1;
        else if (body[i] === '}') depth -= 1;
        i += 1;
      }
      const block = body.slice(m.index + m[0].length, i - 1);
      if (/font-size/.test(block)) return block;
    }
    return null;
  };

  // 미디어 블록을 걷어낸 «기본(데스크탑)» 선언
  const stripMedia = (body) => body.replace(/(\$\{mediaPhone\}|@media[^{]*)\{[\s\S]*?\}/g, ' ');

  for (const f of files) {
    const src = read(f);
    const rel = f.replace(`${ROOT}/`, '');
    const re = /const\s+(\w+)\s*=\s*styled[^`]*`([\s\S]*?)`;/g;
    let m;
    while ((m = re.exec(src)) !== null) {
      if (!NAMES.test(m[1])) continue;
      const body = m[2];
      if (!/font-size/.test(body)) continue;   // 크기를 안 정하면 상위 규격을 따른다
      seen += 1;
      if (/listRowTitleCss/.test(body)) continue;              // 규격을 가져다 썼다
      const line = () => src.slice(0, m.index).split('\n').length;
      const pb = phoneBlock(body);
      if (!pb) {
        bad.push(`${rel}:${line()} — ${m[1]} 에 폰 분기가 없다. \`theme/tokens.listRowTitleCss\` 를 쓸 것(데스크탑 14 / 폰 15)`);
        continue;
      }
      // ★ 분기가 «있는지» 만 보면 **더 작게** 내린 것도 통과한다 (Fable 10차 ③ 놓침 1).
      //   이 가드가 막으려는 신고가 정확히 "폰에서만 작다" 이므로 크기까지 잰다.
      const basePx = toPx((/font-size:\s*([^;]+);/.exec(stripMedia(body)) || [])[1]);
      const phonePx = toPx((/font-size:\s*([^;]+);/.exec(pb) || [])[1]);
      if (basePx != null && phonePx != null && phonePx < basePx) {
        bad.push(`${rel}:${line()} — ${m[1]} 이 폰에서 더 작다(${basePx}→${phonePx}px). 목록 제목은 폰에서 더 크거나 같아야 한다`);
      }
    }
  }
  // ★ **래칫**으로 둔다. 실측 20여 곳이 폰 분기 없이 남아 있는데, 그중 드롭다운 항목·관리자 화면·
  //   랜딩 블로그는 Irene 이 비교한 «주요 목록 화면» 이 아니다. 전부 바꾸면 요청 밖의 화면이 달라진다.
  //   기존 부채는 동결하고 **새로 생기는 것만** 막는다 — 그러면 세 번째 신고가 없다.
  const current = {};
  for (const b of bad) {
    const rel = b.split(':')[0];
    current[rel] = (current[rel] || 0) + 1;
  }
  const rt = ratchet('listrowtitle', current, bad.slice(0, 8));
  report('listrowtitle', `목록 행 제목 폰 분기 래칫 (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal}) · 제목 styled ${seen}개`,
    rt.fails.length === 0, rt.fails.concat(rt.sampleLines));
}

function checkAvatarShape() {
  const files = walk(`${ROOT}/dev-frontend/src`, ['.tsx', '.ts']);
  const bad = [];
  let seen = 0;
  for (const f of files) {
    const src = read(f);
    if (!/Avatar/.test(src)) continue;
    const rel = f.replace(`${ROOT}/`, '');
    // `const XxxAvatarYyy = styled...` 선언 블록만 본다
    const re = /const\s+(\w*Avatar\w*)\s*=\s*styled[^`]*`([\s\S]*?)`;/g;
    let m;
    while ((m = re.exec(src)) !== null) {
      seen += 1;
      if (/border-radius:\s*50%/.test(m[2])) {
        const line = src.slice(0, m.index).split('\n').length;
        bad.push(`${rel}:${line} — ${m[1]} 이 원형(50%)이다. 라운드 박스로 통일한다(LetterAvatar 규칙 = 크기×0.28)`);
      }
    }
  }
  report('avatarshape', `이름 앞 아이콘 모양 통일 (하드 게이트 · 아바타 styled ${seen}개)`,
    bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// savemerge — **저장 응답으로 화면 상태를 통째로 갈아끼우지 않는다** (2026-09-18 신설)
//
//   PUT/PATCH 응답은 GET 보다 **좁은 경우가 많다.** 서버가 저장 뒤 바탕 행만 돌려주고
//   GET 에서만 붙이는 것(연관·파생·표시명)이 있기 때문이다. 그 응답으로 `setX(j.data)` 하면
//   그 값들이 **화면에서만** 사라진다 — 서버 데이터는 멀쩡해서 새로고침하면 돌아오고,
//   그래서 오래 안 보인다.
//
//   2026-09-18 실측 4곳:
//     · Q note  — PUT 응답에 `utterances` 키가 없어 **프로젝트를 연결하면 전사가 사라졌다**(운영 신고)
//     · 프로젝트 — `my_role_in_project`·`resolved_default_assignee` 가 없어 권한 표시가 바뀐다
//     · Q docs  — `linked_posts`·표시명이 없어 연결 문서 목록이 사라진다
//     · 메일설정 — 서명 두 필드가 없다(지금은 별도 state 라 안 보이지만 언제든 터진다)
//
//   규칙: 저장 응답을 상태에 넣을 때는 **덧입힌다** — `setX(prev => ({ ...prev, ...j.data }))`
//         또는 전용 병합 함수(`applySessionPatch` 등). 통째 대입은 래칫으로 막는다.
//   예외: 정말 전체를 갈아끼워야 하면 `// savemerge-exempt: <이유>` 를 바로 위에 적는다.
function checkSaveMerge() {
  // ── ① 저장 서비스 함수 목록 — 본문에 PUT/PATCH 가 있는 export 를 **본문 범위를 정확히 잘라** 모은다.
  //    2026-09-18 신고(Q note)가 바로 이 형태였다: 화면은 `await linkSessionEntities(...)` 만 부르고
  //    `method:'PUT'` 은 서비스 안에 있어, 호출부만 보는 검사로는 **영원히 안 잡힌다.**
  const saveFns = new Set();
  for (const f of walk(`${ROOT}/dev-frontend/src/services`, ['.ts'])) {
    const src = read(f);
    // ★ 본문 경계는 **다음 export 까지**로 잡는다. 첫 '{' 를 본문 시작으로 보면 시그니처가 여러 줄일 때
    //   매개변수 타입의 '{' 를 잡아 본문을 놓친다 — 실제로 `linkSessionEntities` 가 그래서
    //   «저장 함수» 목록에서 빠졌고, 그 결과 이 가드가 **정작 잡아야 할 그 줄을 못 잡았다**(2026-09-18).
    const decls = [...src.matchAll(/^export\s+(?:async\s+)?(?:function\s+(\w+)|const\s+(\w+)\s*[=:])/gm)];
    decls.forEach((m, i) => {
      const name = m[1] || m[2];
      const end = i + 1 < decls.length ? decls[i + 1].index : src.length;
      if (/method:\s*'(PUT|PATCH)'/.test(src.slice(m.index, end))) saveFns.add(name);
    });
  }

  const files = walk(`${ROOT}/dev-frontend/src`, ['.tsx', '.ts']);
  const current = {};
  const samples = [];
  const fnAlt = [...saveFns].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  for (const f of files) {
    const src = read(f);
    const rel = f.replace(`${ROOT}/`, '');
    if (rel.startsWith('services/')) continue;          // 서비스 자신은 상태를 안 들고 있다
    const lines = src.split('\n');
    let debt = 0;
    const flag = (k, why) => {
      const ln = lines[k];
      if (/prev|\.\.\./.test(ln)) return;                            // 이미 병합형
      const above = lines.slice(Math.max(0, k - 3), k).join('\n');
      if (/savemerge-exempt:/.test(above) || /savemerge-exempt:/.test(ln)) return;
      debt += 1;
      if (samples.length < 12) samples.push(`${rel}:${k + 1}: ${why} → setX(prev => ({ ...prev, ...응답 })) 또는 // savemerge-exempt: <이유>`);
    };
    // ── ② 인라인 PUT/PATCH 뒤 14줄 안의 통째 대입
    for (let i = 0; i < lines.length; i += 1) {
      if (!/method:\s*'(PUT|PATCH)'/.test(lines[i])) continue;
      for (let k = i; k < Math.min(i + 14, lines.length); k += 1) {
        if (/^\s*(\/\/|\*)/.test(lines[k])) continue;
        if (/\bset[A-Z]\w*\(\s*(j\.data|json\.data|res\.data|data)\s*\)/.test(lines[k])) { flag(k, '저장 응답을 통째로 대입'); break; }
      }
    }
    // ── ③ **서비스 경유** — `setX(await saveFn(...))` 한 줄형, 그리고 `const v = await saveFn(...)` 뒤 대입
    if (fnAlt) {
      const direct = new RegExp(`\\bset[A-Z]\\w*\\(\\s*await\\s+(?:${fnAlt})\\s*\\(`);
      const assign = new RegExp(`\\bconst\\s+(\\w+)\\s*=\\s*await\\s+(?:${fnAlt})\\s*\\(`);
      for (let i = 0; i < lines.length; i += 1) {
        if (/^\s*(\/\/|\*)/.test(lines[i])) continue;
        if (direct.test(lines[i])) { flag(i, '저장 서비스 응답을 통째로 대입'); continue; }
        const a = assign.exec(lines[i]);
        if (!a) continue;
        const v = a[1];
        const setRe = new RegExp(`\\bset[A-Z]\\w*\\(\\s*${v}\\s*\\)`);
        for (let k = i; k < Math.min(i + 10, lines.length); k += 1) {
          if (/^\s*(\/\/|\*)/.test(lines[k])) continue;
          if (setRe.test(lines[k])) { flag(k, '저장 서비스 응답을 통째로 대입'); break; }
        }
      }
    }
    // ── ④ **저장 응답이 컴포넌트 경계를 넘는 지점** (2026-09-18 — ②③ 으로도 못 잡던 형태)
    //    값이 `onChange(updated)` 로 부모에 건너가면 부모의 `setX(updated)` 만 봐서는
    //    그것이 «저장 응답» 인지 알 수 없다. **넘기는 쪽**에서 표시한다 — 여기가 걸리면
    //    받는 쪽이 병합하는지 사람이 확인한다. 이번 운영 신고(Q note)가 정확히 이 모양이었다.
    if (fnAlt) {
      const cbDirect = new RegExp(`\\bon[A-Z]\\w*\\(\\s*await\\s+(?:${fnAlt})\\s*\\(`);
      const cbAssign = new RegExp(`\\bconst\\s+(\\w+)\\s*=\\s*await\\s+(?:${fnAlt})\\s*\\(`);
      for (let i = 0; i < lines.length; i += 1) {
        if (/^\s*(\/\/|\*)/.test(lines[i])) continue;
        if (cbDirect.test(lines[i])) { flag(i, '저장 응답을 콜백으로 그대로 넘긴다 — 받는 쪽이 통째로 대입하면 화면이 지워진다'); continue; }
        const a = cbAssign.exec(lines[i]);
        if (!a) continue;
        const v = a[1];
        const cbRe = new RegExp(`\\bon[A-Z]\\w*\\(\\s*${v}\\s*\\)`);
        for (let k = i; k < Math.min(i + 10, lines.length); k += 1) {
          if (/^\s*(\/\/|\*)/.test(lines[k])) continue;
          if (cbRe.test(lines[k])) { flag(k, '저장 응답을 콜백으로 그대로 넘긴다 — 받는 쪽이 통째로 대입하면 화면이 지워진다'); break; }
        }
      }
    }
    if (debt) current[rel] = debt;
  }
  const rt = ratchet('savemerge', current, samples);
  report('savemerge', `저장 응답 통째 대입 래칫 (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal} · 저장 서비스 ${saveFns.size}개 추적)`,
    rt.fails.length === 0, rt.fails.length ? rt.fails : rt.sampleLines);
}

// ═══════════════════════════════════════════════
// duproute — **한 라우터 파일에 같은 method+path 를 두 번 쓰지 않는다** (2026-09-13 신설)
//
//   실사례 — 2026-09-13 v1.49.0 이 운영에 나간 뒤 발견:
//   `routes/projects.js` 에 `GET /:id/notes` 가 **두 번** 있었다.
//     420행: 새로 넣은 Q Note 세션 목록   /  2745행: 원래 있던 프로젝트 메모(ProjectNote)
//   Express 는 **먼저 만난 것**만 부른다. 그래서 뒤엣것은 그날부터 죽은 코드가 됐고,
//   프로젝트 메모를 읽던 화면 4곳(Q talk 우측패널·프로젝트 상세·Q task)이
//   **에러 없이** 엉뚱한 목록을 받았다. 500 도 404 도 안 나서 검증을 그대로 통과했다.
//   (memory `feedback_express_route_order` · `feedback_silent_no_output_paths`)
//
//   ★ 새 라우트를 더할 때 "이 경로가 이미 있나" 는 사람이 기억할 일이 아니다. 기계가 센다.
// ═══════════════════════════════════════════════
// convparticipants — 대화 참여자 행을 쓰는 문은 한 곳 (2026-10-15 Fable 설계 A · 하드)
//   «열어 봄(is_viewer 1)» 과 «참여(0)» 를 가른다. 모델 defaultScope 가 참여자만 보이게 하므로
//   ① unscoped() ② create/findOrCreate/bulkCreate/upsert/destroy 는 services/convParticipants.js 안에서만
//   (scoped findOrCreate 는 viewer 행을 못 보고 만들다 unique 로 죽고, scoped destroy 는 viewer 행을 남긴다)
//   ③ raw SQL 에 conversation_participants 를 쓰면 `is_viewer = 0` 또는 `own-row` 표식(내 읽음 커서)이 같은 줄에 있어야 한다.
// ═══════════════════════════════════════════════
function checkConvParticipants() {
  const files = [
    ...walk(`${ROOT}/dev-backend/routes`, ['.js']),
    ...walk(`${ROOT}/dev-backend/services`, ['.js']),
    ...walk(`${ROOT}/dev-backend/middleware`, ['.js']),
    `${ROOT}/dev-backend/server.js`,
  ];
  const bad = [];
  const write = /ConversationParticipant\s*\.\s*(unscoped|create|findOrCreate|bulkCreate|upsert|destroy)\s*\(/;
  for (const f of files) {
    const isHelper = rel(f).endsWith('services/convParticipants.js');
    read(f).split('\n').forEach((l, i) => {
      const t = l.trim();
      if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
      if (!isHelper && write.test(l)) bad.push(`${rel(f)}:${i + 1}: 참여자 행 쓰기는 convParticipants 한 문 — ${t.slice(0, 90)}`);
      if (/\bconversation_participants\s+cp\b|JOIN\s+conversation_participants|FROM\s+conversation_participants/i.test(l)
        && !/is_viewer\s*=\s*0|own-row/.test(l)) {
        bad.push(`${rel(f)}:${i + 1}: raw SQL 참여자 조회에 is_viewer = 0 또는 own-row 표식 없음 — ${t.slice(0, 90)}`);
      }
    });
  }
  report('convparticipants', `대화 참여자 쓰기 한 문 · raw SQL viewer 판정 (${bad.length}건)`, bad.length === 0, bad);
}

// systemmsg — 대화방 시스템 안내줄(kind='system') 한 문 · 세는 술어 한 벌 (2026-12-14 docs/CHAT_JOIN_NOTICE_DESIGN.md · Fable 설계 · 하드)
//   ① kind 'system' 으로 메시지를 만드는 곳은 services/convSystemMessage.js 하나
//   ② 안읽음·미리보기 raw SQL 은 countedSql(안내줄 제외)을 쓴다 — staffVisibleSql(·clientVisibleSql( 를 utils/messageVisibility 밖에서 직접 부르면
//      안내줄이 안읽음 +1·미리보기로 샌다(마이그레이션 스크립트는 예외).
// ═══════════════════════════════════════════════
function checkSystemMsg() {
  const files = [
    ...walk(`${ROOT}/dev-backend/routes`, ['.js']),
    ...walk(`${ROOT}/dev-backend/services`, ['.js']),
    ...walk(`${ROOT}/dev-backend/middleware`, ['.js']),
    ...walk(`${ROOT}/dev-backend/utils`, ['.js']),
    `${ROOT}/dev-backend/server.js`,
  ];
  const bad = [];
  for (const f of files) {
    const r = rel(f);
    const isMaker = r.endsWith('services/convSystemMessage.js');
    const isPred = r.endsWith('utils/messageVisibility.js');
    const src = read(f);
    const makesMessages = /Message\s*\.\s*(create|bulkCreate|upsert)\s*\(|INSERT\s+INTO\s+messages\b/i.test(src);   // 메시지를 만드는 파일만(actor kind 'system' 같은 다른 뜻 제외)
    src.split('\n').forEach((l, i) => {
      const t = l.trim();
      if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
      const code = l.replace(/\/\/.*$/, '');
      if (!isMaker && makesMessages && /(^|[^\w])kind\s*:\s*['"]system['"]/.test(code)) bad.push(`${r}:${i + 1}: kind 'system' 메시지는 services/convSystemMessage 한 문 — ${t.slice(0, 90)}`);
      if (!isPred && /\b(staffVisibleSql|clientVisibleSql)\s*\(/.test(code)) bad.push(`${r}:${i + 1}: 세는·미리보기 SQL 은 countedSql — ${t.slice(0, 90)}`);
    });
  }
  report('systemmsg', `시스템 안내줄 한 문 · 세는 술어 countedSql (${bad.length}건)`, bad.length === 0, bad);
}

function checkDupRoute() {
  const dir = `${ROOT}/dev-backend/routes`;
  const bad = [];
  let total = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const lines = read(`${dir}/${f}`).split('\n');
    const seen = new Map();
    lines.forEach((l, i) => {
      const m = l.match(/^\s*router\.(get|post|put|patch|delete)\(\s*'([^']*)'/);
      if (!m) return;
      const key = `${m[1].toUpperCase()} ${m[2]}`;
      if (!seen.has(key)) seen.set(key, []);
      seen.get(key).push(i + 1);
    });
    total += seen.size;
    for (const [key, at] of seen) {
      if (at.length > 1) {
        bad.push(`routes/${f} — ${key} 가 ${at.length}번 선언됐다 (${at.join(', ')}행). `
          + `Express 는 ${at[0]}행만 부른다 — 나머지는 죽은 코드다`);
      }
    }
  }
  report('duproute', `라우터 파일 안 method+path 중복 없음 (하드 게이트 · ${total}개 경로)`,
    bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// workevents — **업무 사건 기록은 사전 안의 이름만, 쓰는 문은 하나** (2026-12-07 · docs/ai-work-automation/PHASE2_WORK_EVENT_DESIGN.md §2-3·2-4) [HARD]
//
//   ① 백엔드 어디서든 `kind: 'task.…'`·`'candidate.…'` 글자로 사건을 적으면 services/workEvents.js 의 KINDS 에 있어야 한다
//      (사전 밖 이름은 쓰는 함수가 실행 때 버린다 — 조용히 빠지기 전에 여기서 막는다).
//   ② work_events 에 직접 쓰지 않는다 — WorkEvent.create/bulkCreate/update 와 `INSERT INTO work_events` 는 services/workEvents.js 안에서만
//      (마이그레이션·대조군 시험은 예외 — scripts/ 는 보지 않는다).
// ═══════════════════════════════════════════════
function checkWorkEvents() {
  const wePath = `${ROOT}/dev-backend/services/workEvents.js`;
  const bad = [];
  if (!fs.existsSync(wePath)) { report('workevents', '업무 사건 사전 · 쓰는 문 하나', false, ['services/workEvents.js 없음']); return; }
  const weSrc = read(wePath);
  const kindsBlock = weSrc.slice(weSrc.indexOf('const KINDS = {'), weSrc.indexOf('};', weSrc.indexOf('const KINDS = {')));
  const kinds = new Set([...kindsBlock.matchAll(/'((?:task|candidate)\.[a-z_]+)'\s*:/g)].map((m) => m[1]));
  if (!kinds.size) bad.push('services/workEvents.js — KINDS 사전을 읽지 못했다');
  const files = [];
  for (const d of ['services', 'routes', 'middleware']) walk(`${ROOT}/dev-backend/${d}`, ['.js'], files);
  let lits = 0;
  for (const f of files) {
    const src = read(f);
    const r = f.replace(`${ROOT}/dev-backend/`, '');
    for (const m of src.matchAll(/kind:\s*'((?:task|candidate)\.[a-z_]+)'/g)) {
      lits += 1;
      if (!kinds.has(m[1])) bad.push(`${r} — 사전에 없는 사건 이름 '${m[1]}' (services/workEvents.js KINDS 에 먼저 넣는다)`);
    }
    if (r === 'services/workEvents.js') continue;
    if (/WorkEvent\.(create|bulkCreate|update|upsert)\(|INSERT\s+(IGNORE\s+)?INTO\s+`?work_events/i.test(src)) {
      bad.push(`${r} — work_events 에 직접 쓴다. services/workEvents.record 한 문으로`);
    }
  }
  report('workevents', `업무 사건 사전 · 쓰는 문 하나 (하드 게이트 · 사전 ${kinds.size}개 · 사건 이름 ${lits}곳)`, bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// candidatelist — **업무 후보 목록은 services/candidateAccess 한 곳에서 고른다** (2026-12-07 · 2-C R14) [래칫]
//
//   라우트가 TaskCandidate.findAll 로 후보를 직접 고르면 보기 술어가 갈라진다 — 프로젝트 후보 목록이 프로젝트 문만 보고
//   대화방 참여를 안 봐서 그 방에 없는 멤버에게 방 후보가 보였다(Fable 설계 실측: member1 × 대화 3676 16건).
//   routes/* 의 TaskCandidate.findAll 은 candidateAccess(filterVisible·listFor)를 거치는 줄만 허용, 나머지는 개수 동결.
// ═══════════════════════════════════════════════
function checkCandidateList() {
  const current = {};
  const samples = [];
  for (const f of walk(`${ROOT}/dev-backend/routes`, ['.js'])) {
    const lines = read(f).split('\n');
    let n = 0;
    lines.forEach((l, i) => {
      if (!/TaskCandidate\.findAll\(/.test(l)) return;
      const ctx = lines.slice(Math.max(0, i - 1), i + 1).join(' ');
      if (/candidateAccess/.test(ctx)) return;   // filterVisible(…, await TaskCandidate.findAll(…)) 꼴
      n += 1;
      if (samples.length < 8) samples.push(`${rel(f)}:${i + 1}: ${l.trim().slice(0, 90)}`);
    });
    if (n) current[rel(f)] = n;
  }
  const rt = ratchet('candidatelist', current, samples);
  report('candidatelist', `업무 후보 목록은 candidateAccess 를 거친다 (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal})`,
    rt.fails.length === 0, rt.fails.length ? rt.fails : rt.sampleLines);
}

// ═══════════════════════════════════════════════
// platformroom — **PlanQ 안내방(channel_type 'platform')은 워크스페이스 대화가 아니다** (2026-11-04 · docs/PLANQ_GUIDE_ROOM_DESIGN.md §1) [래칫]
//
//   안내방을 conversations 에 넣었기 때문에, channel_type 을 안 보고 business_id 로만 세는 곳은 조용히 오염된다
//   (Fable 설계 실측: 요금제 대화 수 한도 · 처음 할 일 «대화 시작» · 적응 단계 «팀 채팅» — 셋 다 고쳤다).
//   routes/services 에서 Conversation.count/findAll/findOne/findAndCountAll 또는 «FROM conversations» 를 쓰는 파일은
//   access_scope 의 판정(isPlatformConversation·notPlatformConversation·notPlatformSql·PRIVATE_CHANNELS)을 쓰거나
//   `// platformroom-exempt: <이유>` 를 적는다. 기존 파일은 그 개수로 동결(래칫) — 새로 세는 곳은 막는다.
//   한도용 셈은 conversationLifecycle.countedWhere — 그 안에서 거른다.
// ═══════════════════════════════════════════════
function checkPlatformRoom() {
  const files = [...walk(`${ROOT}/dev-backend/routes`, ['.js']), ...walk(`${ROOT}/dev-backend/services`, ['.js'])];
  const re = /Conversation\.(count|findAll|findOne|findAndCountAll)\(|FROM\s+conversations\b/g;
  const current = {};
  const samples = [];
  for (const f of files) {
    const src = read(f);
    const n = (src.match(re) || []).length;
    if (!n) continue;
    if (/isPlatformConversation|notPlatformConversation|\{ countedWhere \} = require|notPlatformSql|PRIVATE_CHANNELS|PLATFORM_CHANNEL/.test(src)) continue;
    if (/\/\/\s*platformroom-exempt:\s*\S/.test(src)) continue;
    current[rel(f)] = n;
    if (samples.length < 8) samples.push(`${rel(f)}: 대화방 조회 ${n}곳 — 안내방을 거르지 않음`);
  }
  const rt = ratchet('platformroom', current, samples);
  report('platformroom', `대화방을 세는 곳은 안내방을 거른다 → access_scope.notPlatformConversation 등 (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal})`,
    rt.fails.length === 0, rt.fails.length ? rt.fails : rt.sampleLines);
}

// ═══════════════════════════════════════════════
// widgetrevoke — 로그인을 사용자 단위로 끊는 곳은 아이폰 위젯 열쇠도 끊는다 (2026-12-08 · docs/IOS_WIDGET_DESIGN.md Fable 필수 1) [HARD]
//
//   위젯 열쇠(widget_tokens)는 refresh 토큰과 따로 산다 — 비밀번호를 재설정해도 위젯은 옛 열쇠로 오늘 업무를 계속 읽을 수 있었다.
//   RefreshToken 을 user_id 로 update/destroy 하는 파일은 services/widgetTokens.revokeForUser(또는 익명화처럼 WidgetToken.destroy)도 부른다.
//   새 «전부 로그아웃» 길을 만들면 여기서 걸린다.
// ═══════════════════════════════════════════════
function checkWidgetRevoke() {
  const bad = [];
  let sites = 0;
  const files = ['routes', 'services', 'middleware'].flatMap((d) => walk(`${ROOT}/dev-backend/${d}`, ['.js']));
  for (const f of files) {
    const src = read(f);
    const re = /RefreshToken\.(update|destroy)\(([\s\S]{0,240}?)\);/g;
    let m; let userWide = false;
    while ((m = re.exec(src))) {
      const body = m[2];
      if (/user_id\s*:/.test(body) && !/token_hash\s*:/.test(body) && !/\bid\s*:/.test(body.replace(/user_id|business_id|replaced_by_id/g, ''))) userWide = true;
    }
    if (!userWide) continue;
    sites += 1;
    // deviceRevoke.revokeAll 은 안에서 위젯 열쇠까지 닫는다(services/deviceRevoke.closeSideKeys)
    if (!/deviceRevoke'\)\.revokeAll\(|deviceRevoke\.revokeAll\(|widgetTokens'\)\.revokeForUser\(|widgetTokens\.revokeForUser\(|WidgetToken\.destroy\(/.test(src)) {
      bad.push(`${rel(f)} — 로그인을 사용자 단위로 끊는데 위젯 열쇠는 그대로 둔다. require('../services/widgetTokens').revokeForUser(userId, '<이유>') 를 같이 부를 것`);
    }
  }
  if (sites === 0) bad.push('RefreshToken 을 사용자 단위로 끊는 곳을 하나도 못 찾음 — 검사 패턴이 낡았다(비밀번호 재설정은 반드시 있다)');
  report('widgetrevoke', `로그인 일괄 회수 = 위젯 열쇠도 회수 (하드 게이트 · ${sites}개 파일)`, bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// todayparity — «오늘 내 업무» 서버 미러가 화면 정본과 같은 답을 낸다 (2026-12-08 아이폰 위젯 · docs/IOS_WIDGET_DESIGN.md Fable 필수 5) [HARD]
//
//   화면 dev-frontend/src/utils/todayTaskSet.ts inTodaySet 이 정본, 서버 dev-backend/services/todayTaskSet.js 가 미러다.
//   위젯 «오늘 업무» 숫자가 앱 «오늘» 탭과 갈라지면 둘 다 못 믿는다. 같은 픽스처(scripts/fixtures/today-task-set.json)를
//   두 함수에 넣고 includeDone 두 값 모두 결과가 같은지 + 픽스처 기대값과 같은지 본다. 한쪽만 고치면 여기서 빨개진다.
// ═══════════════════════════════════════════════
function checkTodayParity() {
  const bad = [];
  const fx = JSON.parse(read(`${ROOT}/scripts/fixtures/today-task-set.json`));
  let ts;
  try { ts = require(`${ROOT}/dev-frontend/node_modules/typescript`); } catch { bad.push('dev-frontend/node_modules/typescript 없음 — 화면 정본을 읽을 수 없다'); }
  let feFn = null;
  if (ts) {
    const src = read(`${ROOT}/dev-frontend/src/utils/todayTaskSet.ts`);
    const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 } }).outputText;
    const mod = { exports: {} };
    // eslint-disable-next-line no-new-func
    new Function('module', 'exports', 'require', js)(mod, mod.exports, () => ({}));
    feFn = mod.exports.inTodaySet;
    if (typeof feFn !== 'function') bad.push('todayTaskSet.ts 에서 inTodaySet 을 찾지 못함');
  }
  const be = require(`${ROOT}/dev-backend/services/todayTaskSet.js`).inTodaySet;
  for (const cse of fx.cases) {
    for (const [i, incl] of [false, true].entries()) {
      const b = be(cse.t, fx.today, fx.myId, fx.tz, incl);
      const f = feFn ? feFn(cse.t, fx.today, fx.myId, fx.tz, incl) : b;
      if (b !== f) bad.push(`${cse.name} (includeDone=${incl}): 화면 ${f} ≠ 서버 ${b}`);
      else if (b !== cse.expect[i]) bad.push(`${cse.name} (includeDone=${incl}): 둘 다 ${b} — 픽스처 기대값 ${cse.expect[i]}`);
    }
  }
  report('todayparity', `«오늘 내 업무» 화면·서버 판정 일치 (하드 게이트 · 픽스처 ${fx.cases.length}건 × 2)`, bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// widgetaction — 아이폰 위젯 «완료 체크» 는 화면 빠른 처리보다 좁게만 (2026-12-31 · docs/IOS_WIDGET_DESIGN.md «2차» Fable 필수 8) [HARD]
//
//   ① 위젯 판정(services/widgetTaskActionRule.actionOf)이 단추를 주면 화면 quickActionFor 도 같은 단추여야 한다 — 모든 조합을 돌린다.
//   ② 단추를 주면 안 되는 것(고객 컨펌자·밖의 요청자·보안 업무·남의 업무)은 null.
//   ③ 위젯 열쇠(widgetAuth)로 열리는 문은 routes/widget.js 의 summary·check 둘뿐. 새 문은 Fable 설계부터.
// ═══════════════════════════════════════════════
function checkWidgetAction() {
  const bad = [];
  let n = 0; let given = 0;
  let ts;
  try { ts = require(`${ROOT}/dev-frontend/node_modules/typescript`); } catch { bad.push('dev-frontend/node_modules/typescript 없음 — 화면 판정을 읽을 수 없다'); }
  if (ts) {
    const load = (file, req) => {
      const js = ts.transpileModule(read(`${ROOT}/dev-frontend/src/${file}`), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 } }).outputText;
      const mod = { exports: {} };
      // eslint-disable-next-line no-new-func
      new Function('module', 'exports', 'require', js)(mod, mod.exports, req);
      return mod.exports;
    };
    const today = load('utils/todayTaskSet.ts', () => ({}));
    const fe = load('components/QTask/popoutQuickAction.ts', () => today);
    const { actionOf } = require(`${ROOT}/dev-backend/services/widgetTaskActionRule.js`);
    const ME = 7; const IN = 8; const OUT = 99;
    const ctx = { insideIds: new Set([ME, IN]) };
    const STATUSES = ['not_started', 'waiting', 'in_progress', 'reviewing', 'revision_requested', 'done_feedback', 'on_hold', 'external_review', 'completed', 'canceled', 'unknown_new'];
    const REV = [[], [{ user_id: IN, is_client: false }], [{ user_id: IN, is_client: true }], [{ user_id: OUT, is_client: false }]];
    for (const status of STATUSES) for (const reviewers of REV) for (const assignee_id of [ME, IN, null]) for (const by of [null, ME, IN, OUT])
      for (const request_ack_at of [null, '2026-12-01']) for (const source of ['manual', 'internal_request']) for (const security_level of ['general', 'confidential'])
        for (const next of [[], [IN], [OUT]]) {
          const t = { status, reviewers, assignee_id, request_by_user_id: by, created_by: by || ME, request_ack_at, source, security_level };
          const w = actionOf(t, ME, { ...ctx, nextAssigneeIds: next });
          n += 1;
          if (w === null) continue;
          given += 1;
          const f = fe.quickActionFor(status, reviewers.length, assignee_id === ME, fe.rowAckPending(t, ME));
          const why = f !== w ? `화면은 ${f}` : security_level !== 'general' ? '보안 업무' : reviewers.some((r) => r.is_client) ? '고객 컨펌자'
            : [by, ...reviewers.map((r) => r.user_id), ...next].includes(OUT) ? '알림이 밖으로 나감' : assignee_id !== ME ? '담당자 아님' : null;
          if (why && bad.length < 8) bad.push(`위젯이 ${w} 를 주는데 ${why} — ${JSON.stringify(t)} next=${JSON.stringify(next)}`);
        }
    if (!given) bad.push('위젯이 단추를 주는 조합이 0 — 판정이 죽었다(검사가 아무것도 재지 않음)');
  }
  const src = read(`${ROOT}/dev-backend/routes/widget.js`);
  const doors = [...src.matchAll(/router\.(\w+)\('([^']+)',([^\n]*)/g)].filter((m) => /\bwidgetAuth\b/.test(m[3])).map((m) => `${m[1]} ${m[2]}`).sort();
  if (doors.join(' · ') !== 'get /summary · post /tasks/:id/check') bad.push(`위젯 열쇠로 열리는 문이 다르다: ${doors.join(' · ') || '없음'} — summary·check 둘만(새 문은 Fable 설계부터)`);
  for (const f of ['routes', 'services', 'middleware', 'mcp'].flatMap((d) => (fs.existsSync(`${ROOT}/dev-backend/${d}`) ? walk(`${ROOT}/dev-backend/${d}`, ['.js']) : []))) {
    if (!f.endsWith('/routes/widget.js') && /widgetTokens'?\)?\.authenticate\(/.test(read(f))) bad.push(`${rel(f)} — 위젯 열쇠 판정을 routes/widget.js 밖에서 쓴다`);
  }
  report('widgetaction', `위젯 «완료 체크» ⊆ 화면 빠른 처리 · 위젯 열쇠 문 2개 (하드 게이트 · 조합 ${n} · 단추 ${given})`, bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// cronalive — **자동 작업은 지운 워크스페이스를 건너뛴다** (2026-10-29 신설 · docs/WORKSPACE_DELETION_DESIGN.md ⑦) [HARD]
//
//   요청 경로는 middleware/workspaceAlive 가 닫지만 cron 은 요청이 아니라 그 문을 안 지난다 — 대표가 워크스페이스를
//   지운 뒤에도 고객에게 정기 청구서·독촉, 대표에게 입금 안내 메일이 나갈 수 있었다(Fable 설계 판정에서 13곳 발견).
//   server.js 가 부르는 services/* 중 여러 행을 고르는 파일(findAll·findAndCountAll·sequelize.query)은
//   services/workspaceAlive 를 쓰거나 `// cronalive-exempt: <이유>` 를 적는다. 목록을 사람이 들고 있지 않게 한다.
// ═══════════════════════════════════════════════
function checkCronAlive() {
  const server = read(`${ROOT}/dev-backend/server.js`);
  const names = [...new Set([...server.matchAll(/require\('\.\/services\/([A-Za-z0-9_/]+)'\)/g)].map((m) => m[1]))];
  const bad = [];
  let scanned = 0;
  for (const n of names) {
    const fp = [`${ROOT}/dev-backend/services/${n}.js`, `${ROOT}/dev-backend/services/${n}/index.js`].find((x) => fs.existsSync(x));
    if (!fp || n === 'workspaceAlive') continue;
    const src = read(fp);
    if (!/\.findAll\(|\.findAndCountAll\(|sequelize\.query\(/.test(src)) continue;
    scanned += 1;
    if (/require\(['"]\.{1,2}\/workspaceAlive['"]\)/.test(src)) continue;   // services/ 아래 폴더(../)도
    const ex = src.match(/\/\/\s*cronalive-exempt:\s*(\S.*)/);
    if (ex) continue;
    bad.push(`services/${n} — 여러 행을 고르는데 지운 워크스페이스를 거르지 않는다. services/workspaceAlive(filterAliveRows·aliveBusinessWhere)를 쓰거나 \`// cronalive-exempt: 이유\``);
  }
  report('cronalive', `cron 서비스는 지운 워크스페이스를 건너뛴다 (하드 게이트 · ${scanned}개 파일)`, bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// modulegate — 급여 라우트는 전부 «기능 스위치» 를 지난다 (2026-10-15 신설, docs/PAYROLL_DESIGN.md §11) [HARD]
//
//   Irene: "사용할지 말지 정해서 사용하게 할 수 있어?" — 끈 워크스페이스에서 한 라우트라도 열리면 스위치는 거짓말이다.
//   ① routes/payroll*.js 의 모든 router.<verb>( 줄은 체인에 `...base` / `...manager` / `...writer` 또는 requireModule( 을 가진다
//      (base 가 requireModule('payroll') 을 품는다 — 그 정의 줄도 같이 본다).
//   ② businesses.modules 는 services/modules 밖에서 읽지 않는다(판정 두 벌 금지). 마이그레이션·모델 정의는 예외.
// ═══════════════════════════════════════════════
function checkModuleGate() {
  const bad = [];
  const dir = `${ROOT}/dev-backend/routes`;
  let routes = 0;
  for (const f of fs.readdirSync(dir).filter((x) => /^payroll.*\.js$/.test(x))) {
    const src = read(`${dir}/${f}`);
    if (!/const base = \[[^\]]*requireModule\('payroll'\)/.test(src)) bad.push(`routes/${f} — base 체인에 requireModule('payroll') 이 없다`);
    src.split('\n').forEach((l, i) => {
      if (!/^\s*router\.(get|post|put|patch|delete)\(/.test(l)) return;
      routes++;
      if (!/\.\.\.(base|manager|writer)\b|requireModule\(/.test(l)) bad.push(`routes/${f}:${i + 1} — 기능 스위치(requireModule) 를 거치지 않는 라우트`);
    });
  }
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'node_modules' ? [] : walk(`${d}/${e.name}`)) : [`${d}/${e.name}`]));
  for (const file of walk(`${ROOT}/dev-backend`).filter((x) => x.endsWith('.js'))) {
    const r = file.replace(`${ROOT}/`, '');
    if (r.includes('/scripts/') || r.endsWith('services/modules.js') || r.endsWith('models/Business.js') || /test-/.test(r)) continue;
    read(file).split('\n').forEach((l, i) => {
      if (/\.modules\s*(\.|\[|\?\.)\s*(payroll|attendance)\b/.test(l) && !/modulesOf|moduleOn/.test(l)) bad.push(`${r}:${i + 1} — businesses.modules 를 직접 읽는다(services/modules.moduleOn 을 쓸 것)`);
    });
  }
  report('modulegate', `급여 라우트 전부 기능 스위치 경유 + modules 직접 읽기 0 (하드 게이트 · ${routes}개 라우트)`, bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// trialplan — **새 워크스페이스의 체험 필드는 config/plans.newTrialBusinessFields 하나가 만든다** (2026-10-09 신설)
//
//   Irene: "처음에 혼자 쓸지 말지 선택 가능한거 아니야? 플랜마다 다른 거잖아."
//   가입·구글/애플 가입·두 번째 워크스페이스가 각자 `plan: 'starter'` + `14 * 24 * 60 * 60 * 1000` 을 적고 있었다.
//   한 곳만 «고른 플랜» 을 받게 고치면 나머지 입구는 조용히 Starter(1명)로 남는다 — 그래서 리터럴 자체를 막는다.
//   대상: dev-backend/routes·services·middleware (주석 줄 제외). config/plans.js 와 옛 이관 스크립트는 정본·과거라 제외.
function checkTrialPlan() {
  const roots = ['routes', 'services', 'middleware'].map((d) => `${ROOT}/dev-backend/${d}`);
  const bad = [];
  let files = 0;
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = `${dir}/${e.name}`;
      if (e.isDirectory()) { if (e.name !== 'node_modules') walk(fp); continue; }
      if (!e.name.endsWith('.js')) continue;
      files += 1;
      read(fp).split('\n').forEach((l, i) => {
        const t = l.trim();
        if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
        if (/\bplan:\s*'(starter|basic|pro)'/.test(l) || /\b14\s*\*\s*24\s*\*\s*60\s*\*\s*60\s*\*\s*1000\b/.test(l)) {
          bad.push(`${fp.replace(`${ROOT}/`, '')}:${i + 1} — 체험 플랜·기간 리터럴. config/plans.newTrialBusinessFields(planCode) 를 쓴다`);
        }
      });
    }
  };
  roots.forEach((r) => { if (fs.existsSync(r)) walk(r); });
  report('trialplan', `새 워크스페이스 체험 필드는 newTrialBusinessFields 한 곳 (${files}개 파일)`, bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// csv — **CSV 칸은 utils/csv.js csvCell 한 벌** (2026-10-23 신설 · Fable D6③)
//
//   엑셀은 `= + - @` 로 시작하는 칸을 수식으로 실행한다(CSV 수식 주입). 급여 대장 CSV 가 따옴표만 붙여
//   사람 이름을 그대로 칸으로 냈다. `text/csv` 를 내보내거나 `.csv` 파일을 만드는 백엔드 파일은
//   utils/csv(csvCell·csvLine) 를 써야 한다 — 손으로 따옴표만 붙이면 수식 가드가 빠진다.
//   고정 문구 템플릿처럼 사용자 값이 없는 곳은 `// csv-exempt: <이유>` 한 줄로 선언한다.
function checkCsv() {
  const roots = ['routes', 'services'].map((d) => `${ROOT}/dev-backend/${d}`);
  const bad = [];
  let files = 0;
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = `${dir}/${e.name}`;
      if (e.isDirectory()) { if (e.name !== 'node_modules') walk(fp); continue; }
      if (!e.name.endsWith('.js')) continue;
      const src = read(fp);
      // text/csv 를 «응답 형식» 으로 쓰는 줄(받는 형식 목록·확장자 판정 줄은 빼고)
      const emitsCsv = src.split('\n').some((l) => /text\/csv/.test(l) && !/[mM]imes\b|ext ===|mime ===|accept/.test(l));
      if (!emitsCsv) continue;
      files += 1;
      if (/csv-exempt:/.test(src)) continue;
      if (!/require\(['"]\.\.\/(\.\.\/)?utils\/csv['"]\)/.test(src)) {
        bad.push(`${fp.replace(`${ROOT}/`, '')} — CSV 를 내보내는데 utils/csv(csvCell·csvLine) 를 쓰지 않는다`);
      }
    }
  };
  roots.forEach((r) => { if (fs.existsSync(r)) walk(r); });
  report('csv', `CSV 내보내기는 utils/csv 수식 가드 한 벌 (${files}개 파일)`, bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// menudefault — **멤버 메뉴 기본값은 menu_permission 한 곳** (2026-10-23 신설 · Fable D2)
//
//   «행 없음 = write» 가 requireMenu·getMemberMenuLevels·청구 담당 후보·주간보고에 네 벌로 있었고 표가 거짓을 말했다
//   (weekly_team 서버 none / 표 write). 기본값은 resolveMemberLevels(개인 행 > 워크스페이스 기본값 > 시스템 기본값) 하나.
//   메뉴 수준을 읽고 `|| 'write'` 로 메우거나 BusinessMemberPermission 을 직접 읽어 판정하면 다시 갈라진다.
function checkMenuDefault() {
  const roots = ['routes', 'services', 'middleware'].map((d) => `${ROOT}/dev-backend/${d}`);
  const bad = [];
  let files = 0;
  const OWN = `${ROOT}/dev-backend/middleware/menu_permission.js`;
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = `${dir}/${e.name}`;
      if (e.isDirectory()) { if (e.name !== 'node_modules') walk(fp); continue; }
      if (!e.name.endsWith('.js') || fp === OWN) continue;
      files += 1;
      read(fp).split('\n').forEach((l, i) => {
        const t = l.trim();
        if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
        if (l.includes('menudefault-exempt')) return;
        if (/(level|menus\b[^|]*)\s*\|\|\s*'write'/.test(l) || /BusinessMemberPermission\.findOne\(/.test(l)) {
          bad.push(`${fp.replace(`${ROOT}/`, '')}:${i + 1} — 메뉴 수준을 직접 판정. menu_permission.resolveMemberLevels / getMemberMenuLevels 를 쓴다`);
        }
      });
    }
  };
  roots.forEach((r) => { if (fs.existsSync(r)) walk(r); });
  report('menudefault', `멤버 메뉴 기본값은 menu_permission 한 곳 (${files}개 파일)`, bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// richtext — 글 본문 서식(제목 크기·간격)은 styles/richTextCss 한 벌 (2026-12-27 Irene «글의 제목표시 줄간격 등이 통일된 상태»)
//   화면마다 h1·p 를 따로 적어 같은 글이 열두 모양이었다. 화면·메일·PDF 의 숫자가 갈라지는 것도 여기서 막는다.
// ═══════════════════════════════════════════════
function checkRichText() {
  const bad = [];
  const OWN = /(styles\/richTextCss\.ts|QMail\/mailSrcDoc\.ts|QMail\/openMailWindow\.ts|Docs\/docFocusStyles\.ts)$/;
  const RULE = /(^|[\s;}`&])h1\s*(,\s*&?\s*h[2-4]\s*)*\{[^}]*(font-size|margin)/;
  for (const f of walk(path.join(ROOT, 'dev-frontend', 'src'), ['.ts', '.tsx'])) {
    const r = path.relative(ROOT, f);
    if (OWN.test(r)) continue;
    fs.readFileSync(f, 'utf-8').split('\n').forEach((ln, i) => {
      if (RULE.test(ln)) bad.push(`${r}:${i + 1}  ${ln.trim().slice(0, 100)} — styles/richTextCss 의 조각을 붙인다`);
    });
  }
  const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf-8');
  for (const p of ['dev-frontend/src/styles/richTextCss.ts', 'dev-frontend/src/pages/QMail/mailSrcDoc.ts', 'dev-backend/services/emailHtmlInline.js', 'dev-backend/utils/richTextCss.js']) {
    const t = read(p);
    for (const [name, re] of [['제목1 2em', /h1.{0,12}font-size: ?2em/], ['제목2 1.5em', /h2.{0,12}font-size: ?1\.5em/], ['제목3 1.25em', /h3.{0,18}font-size: ?1\.25em/], ['줄간격 1.65', /line-height: ?1\.65/], ['문단 0.75em', /0\.75em/]]) {
      if (!re.test(t)) bad.push(`${p}: ${name} 이 없다 — 네 곳의 숫자를 같이 바꾼다`);
    }
  }
  report('richtext', '글 본문 서식은 한 벌(styles/richTextCss) — 화면별 제목 규칙 0 · 화면/메일/PDF 숫자 일치', bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// mailviewers — 메일함 «볼 수 있나» 는 services/mailViewers 한 곳 (2026-12-19 · 설계 docs/MAIL_VIEWER_LIST_DESIGN.md §7 A1)
//   «공용 ∪ 내 개인» 술어를 손으로 다시 쓰면 «고른 사람만» 메일함이 그 길로 명단 밖에 열린다(옛 손 복사 7곳).
// ═══════════════════════════════════════════════
function checkMailViewers() {
  const base = path.join(ROOT, 'dev-backend');
  const PATS = [/owner_user_id:\s*null\s*\}\s*,\s*\{\s*owner_user_id:/, /owner_user_id\s+IS\s+NULL\s+OR\s+owner_user_id\s*=/i];
  const bad = [];
  for (const d of ['routes', 'services', 'middleware', 'utils']) {
    const dir = path.join(base, d);
    if (!fs.existsSync(dir)) continue;
    for (const f of walk(dir, ['.js'])) {
      const r = path.relative(ROOT, f);
      if (/services\/mailViewers\.js$/.test(r)) continue;
      fs.readFileSync(f, 'utf-8').split('\n').forEach((ln, i) => {
        if (/^\s*(\/\/|\*)/.test(ln)) return;
        if (PATS.some((re) => re.test(ln))) bad.push(`${r}:${i + 1}  ${ln.trim().slice(0, 120)}`);
      });
    }
  }
  report('mailviewers', '메일함 보기 판정은 services/mailViewers 한 곳 — «공용 ∪ 내 개인» 손 복사 0', bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// mailsecret — PlanQ 인증 메일(로그인 코드·재설정 링크)은 Q mail 에 저장하지 않는다 (2026-12-29 · 규칙 .claude/rules/qmail.md)
//   ① 원문을 푸는 곳은 emailImapCron 하나, 저장·스레드 만들기 **앞에서** redactParsed 를 거친다.
//   ② 시스템 메일의 종류(template)는 전부 «코드가 든 것 / 아닌 것» 둘 중 하나에 적혀 있다 — 새 메일이 조용히 새지 않게.
//   ③ 제목에 코드를 넣지 않는다(email_logs·폰 알림에 남는다).
// ═══════════════════════════════════════════════
function checkMailSecret() {
  const base = path.join(ROOT, 'dev-backend');
  const bad = [];
  const cron = read(path.join(base, 'services/emailImapCron.js'));
  const body = cron.slice(cron.indexOf('async function ingestMessage('));
  const at = (x) => body.indexOf(x);
  const red = at("parsed = await require('./mailSecretRedact').redactParsed(parsed, fullBody);");
  if (red < 0) bad.push('emailImapCron.ingestMessage 가 redactParsed 를 부르지 않는다');
  for (const x of ['createProviderSpamThread({', 'findOrCreateThread({', 'EmailMessage.create(', 'saveAttachmentAsFile(', 'notifyInboundMail(']) {
    if (at(x) < 0 || at(x) < red) bad.push(`emailImapCron.ingestMessage: ${x} 이 가리기보다 앞이거나 없다`);
  }
  const files = ['routes', 'services'].flatMap((d) => walk(path.join(base, d), ['.js']));
  const S = require(path.join(base, 'services/mailSecretRedact.js'));
  const known = new Set([...S.SECRET_TEMPLATES, ...S.OPEN_TEMPLATES]);
  let kinds = 0;
  for (const f of files) {
    const src = read(f); const r = rel(f);
    if (/\bsimpleParser\(/.test(src) && !/services\/emailImapCron\.js$/.test(r)) bad.push(`${r}: 메일 원문을 푸는 곳이 또 생겼다 — ingestMessage 를 거친다`);
    if (!/\b(sendEmail|deliverEmail)\(/.test(src)) continue;
    src.split('\n').forEach((ln, i) => {
      if (/^\s*(\/\/|\*)/.test(ln)) return;
      const m = /\btemplate:\s*(.+)$/.exec(ln);
      if (!m) return;
      const expr = m[1].split(/,\s*(?:related|version|status|created|initiated|business)/)[0];
      for (const q of expr.matchAll(/'([a-z][\w:.]*)'|`([^`]+)`/g)) {
        const k = q[1] || q[2].replace(/\$\{[^}]*\}/g, '*');
        if (k === 'plan' || k === 'generic') continue;
        kinds++;
        if (!known.has(k)) bad.push(`${r}:${i + 1}  메일 종류 «${k}» 가 mailSecretRedact 의 SECRET/OPEN 어디에도 없다`);
      }
    });
    for (const m of src.matchAll(/(?:codeSubject|otpSubject|subject)\s*[:=]\s*[^\n]*\$\{(?:code|c|otp)\}/g)) bad.push(`${r}: 메일 제목에 코드가 들어간다 — ${m[0].slice(0, 80)}`);
  }
  if (kinds < 25) bad.push(`메일 종류를 ${kinds}개만 읽었다 — 이 가드가 재지 못하고 있다`);
  report('mailsecret', `PlanQ 인증 메일은 Q mail 에 저장 0 — 저장 앞 가리기 · 메일 종류 ${kinds}곳 분류 · 제목에 코드 0`, bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// platformrole — 플랫폼 관리자 판정은 services/platformRole 한 곳 (2026-12-19 · 설계 docs/MAIL_VIEWER_LIST_DESIGN.md §6.2)
//   첫 겹(middleware/auth)이 «들어가 있는 워크스페이스» 요청에서 req.user.platform_role 을 내리므로 옛 직접 비교는 닫히는 쪽으로 실패한다.
//   ① 직접 비교 줄 수 래칫 — 새 코드는 platformRole.isPlatformStaff(플랫폼 업무) · getUserScope(워크스페이스 판정)를 쓴다.
//   ② «플랫폼 관리자만» 문(플랫폼 업무)에 홀로 선 직접 비교가 남으면 실패 — 멤버인 워크스페이스에서 입금 확인·시스템 템플릿이 막힌다.
// ═══════════════════════════════════════════════
function checkPlatformRole() {
  const base = path.join(ROOT, 'dev-backend');
  const RE = /platform_role\s*[!=]==?\s*['"]platform_admin['"]/;
  const current = {}; const samples = [];
  const lone = [];
  for (const d of ['routes', 'services', 'middleware', 'utils']) {
    const dir = path.join(base, d);
    if (!fs.existsSync(dir)) continue;
    for (const f of walk(dir, ['.js'])) {
      const r = path.relative(ROOT, f);
      if (/\/routes\/admin/.test(r) || /services\/platformRole\.js$/.test(r)) continue;
      let n = 0;
      fs.readFileSync(f, 'utf-8').split('\n').forEach((ln, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(ln) || !RE.test(ln)) return;
        n++;
        if (samples.length < 12) samples.push(`${r}:${i + 1}`);
        // 홀로 선 «플랫폼 관리자만» 문 — 같은 줄에 워크스페이스 역할 조건이 없다
        if (/if\s*\(\s*req\.user\??\.platform_role\s*!==\s*['"]platform_admin['"]\s*\)/.test(ln)) lone.push(`${r}:${i + 1}  ${ln.trim().slice(0, 120)}`);
      });
      if (n) current[r] = n;
    }
  }
  const rt = ratchet('platformrole', current, samples);
  report('platformrole', `플랫폼 관리자 직접 비교 래칫 — 새 것은 services/platformRole (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal})`,
    rt.fails.length === 0, rt.fails.length ? [...rt.fails, ...samples] : (opts.verbose ? samples : []));
  report('platformrole', '«플랫폼 관리자만» 문은 isPlatformStaff(req) — 홀로 선 직접 비교 0', lone.length === 0, lone);
}

// ═══════════════════════════════════════════════
// mailread — **메일 읽음은 «사람 × 스레드» 한 곳(services/mailRead)** (2026-10-22 신설 · Fable N1)
//
//   Irene: "그냥 읽음 표시는 누구 기준이야? … 내가 읽은 건지 아닌지 기준이고"
//   email_threads.unread_count 는 옛 «워크스페이스 공용 읽음» 사본이다 — 되돌리기용으로 쓰기만 하고 읽지 않는다.
//   이 칸으로 거르거나(where·Op)·세거나(col)·그대로 고르면(attributes 문자열) 다시 «누가 열면 모두 읽음» 이 된다.
//   읽는 쪽은 mailRead.unreadForWhere / unreadAttribute(같은 키를 보는 사람 기준으로 갈아 끼움)를 쓴다.
//   대상: dev-backend 의 메일 관련 파일(이름에 mail·email · saleInbox). 쓰기 WHERE 는 줄 끝 `// mailread-exempt: <이유>`.
function checkMailRead() {
  const roots = ['routes', 'services'].map((d) => `${ROOT}/dev-backend/${d}`);
  const bad = [];
  let files = 0;
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = `${dir}/${e.name}`;
      if (e.isDirectory()) { if (e.name !== 'node_modules') walk(fp); continue; }
      if (!e.name.endsWith('.js')) continue;
      const rel = fp.replace(`${ROOT}/`, '');
      if (!/mail|email|saleInbox/i.test(rel) || /services\/mailRead\.js$/.test(rel)) continue;
      files += 1;
      const src = read(fp);
      // 목록 행을 만드는 곳(buildThreadRows·serializeThreadRow 를 부르는 라우트)은 unread_count 를 갈아 끼워야 한다 —
      //   안 그러면 행 직렬화가 옛 공용 칸을 그대로 낸다(Fable C9: 주소 모드 목록이 그랬다).
      if (/\b(buildThreadRows|serializeThreadRow)\(/.test(src) && !/services\/(mailThreadRows|mailSerialize)\.js$/.test(rel) && !/unreadAttribute\(/.test(src)) {
        bad.push(`${rel} — 목록 행을 만들면서 mailRead.unreadAttribute 로 unread_count 를 갈아 끼우지 않는다`);
      }
      src.split('\n').forEach((l, i) => {
        const t = l.trim();
        if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
        if (/mailread-exempt:/.test(l)) return;
        const hit = /unread_count\s*:\s*\{\s*\[Op\./.test(l) || /col\(\s*'unread_count'\s*\)/.test(l)
          || /where\.unread_count/.test(l) || (/'unread_count'/.test(l) && !/exclude/.test(l) && !/\]\s*$|'unread_count'\]/.test(l));
        if (hit) bad.push(`${rel}:${i + 1} — 옛 공용 읽음 칸으로 거르기·세기. services/mailRead(unreadForWhere·unreadAttribute)를 쓴다`);
      });
    }
  };
  roots.forEach((r) => { if (fs.existsSync(r)) walk(r); });
  // «안 읽음으로 표시»(marked_unread) 칸은 mailRead·모델·마이그레이션·합치기 스크립트에만 — 다른 파일이 직접 읽거나 쓰면 판정이 두 벌이 된다
  //   (2026-11-13 · docs/QMAIL_MARK_UNREAD_DESIGN.md §9). routes·services·scripts 전체를 본다(이름 거름 없음).
  const MU_OK = /(services\/mailRead\.js|models\/EmailThreadParticipant\.js|scripts\/migrate-mail-mark-unread\.js|scripts\/merge-split-mail-threads\.js)$/;
  const muWalk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = `${dir}/${e.name}`;
      if (e.isDirectory()) { if (e.name !== 'node_modules') muWalk(fp); continue; }
      if (!e.name.endsWith('.js')) continue;
      const rel = fp.replace(`${ROOT}/`, '');
      if (MU_OK.test(rel)) continue;
      read(fp).split('\n').forEach((l, i) => { if (/marked_unread/.test(l) && !/isMarkedUnread\(/.test(l)) bad.push(`${rel}:${i + 1} — marked_unread 는 services/mailRead(isMarkedUnread·markUnreadFor) 로만`); });
    }
  };
  ['routes', 'services', 'scripts'].map((d) => `${ROOT}/dev-backend/${d}`).forEach((r) => { if (fs.existsSync(r)) muWalk(r); });
  report('mailread', `메일 읽음 판정은 services/mailRead 한 곳 (${files}개 파일)`, bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// leavetypes — **휴가 종류 목록을 코드에 적지 않는다** (2026-10-22, docs/LEAVE_TYPES_DESIGN.md §9.4)
//
//   종류는 워크스페이스 데이터(leave_types)다. 코드에 4종 목록을 다시 적거나 옛 category 컬럼을
//   **읽으면** 회사가 만든 종류가 그 자리에서 «기타» 로 떨어지거나 잔여·급여가 옛 축으로 갈라진다.
//   category 는 롤백용 이중 기록이라 **쓰기만** 한다(legacyCategoryOf). 예외: migrate-* · leaveTypes.js.
//   화면은 leave_type(유급/무급)을 본문에 싣지 않는다 — 유급/무급은 종류가 정한다.
// ═══════════════════════════════════════════════
function checkLeaveTypes() {
  const bad = [];
  let files = 0;
  const walk = (dir, fn) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = `${dir}/${e.name}`;
      if (e.isDirectory()) { if (e.name !== 'node_modules') walk(fp, fn); continue; }
      fn(fp, e.name);
    }
  };
  const isComment = (t) => t.startsWith('//') || t.startsWith('*') || t.startsWith('/*');
  for (const d of ['services', 'routes']) {
    walk(`${ROOT}/dev-backend/${d}`, (fp, name) => {
      if (!name.endsWith('.js') || name.startsWith('migrate-') || name === 'leaveTypes.js') return;
      files += 1;
      const src = read(fp);
      const leaveFile = /Leave(Request|Grant|Type)|leaveTransition|leave_type/.test(src);
      src.split('\n').forEach((l, i) => {
        const t = l.trim();
        if (isComment(t)) return;
        const at = `${fp.replace(`${ROOT}/`, '')}:${i + 1}`;
        if (/\bLEAVE_CATEGORIES\b/.test(l)) bad.push(`${at} — LEAVE_CATEGORIES (종류 목록은 leave_types 표에서 읽는다)`);
        if (/\[\s*'annual'\s*,\s*'sick'\s*,\s*'family'\s*,\s*'other'\s*\]/.test(l)) bad.push(`${at} — 휴가 종류 4종 리터럴`);
        // 옛 category 를 **읽는** 코드 — r.category · g.category · where.category · category: { [Op…
        if (leaveFile && /\b(r|g|request|grant|row|x)\.category\b/.test(l) && !/category\s*:\s*(r|g|request|grant|row|x)\.category\s*\|\|\s*'annual'/.test(l)) {
          bad.push(`${at} — 옛 category 읽기 (leave_type_id·type 을 본다)`);
        }
        if (leaveFile && /where\.category\b|category\s*:\s*\{\s*\[Op/.test(l)) bad.push(`${at} — 옛 category 로 조회`);
      });
    });
  }
  walk(`${ROOT}/dev-frontend/src`, (fp, name) => {
    if (!/\.(tsx?|jsx?)$/.test(name)) return;
    files += 1;
    const src = read(fp);   // 줄마다 다시 읽으면 이 검사 하나가 80초를 쓴다
    src.split('\n').forEach((l, i) => {
      const t = l.trim();
      if (isComment(t)) return;
      const at = `${fp.replace(`${ROOT}/`, '')}:${i + 1}`;
      if (/\bLEAVE_CATEGORY_KEYS\b|from '\.\/leaveCategory'/.test(l)) bad.push(`${at} — 휴가 종류 목록을 화면에 적음 (useLeaveTypes)`);
      if (/\/api\/leave\/requests/.test(src) && /\bleave_type\s*:\s*leaveType\b/.test(l)) bad.push(`${at} — 신청 본문에 leave_type (유급/무급은 종류가 정한다)`);
    });
  });
  report('leavetypes', `휴가 종류는 leave_types 한 곳 — 목록 리터럴·옛 category 읽기 0 (${files}개 파일)`, bad.length === 0, bad);
}

// ═══════════════════════════════════════════════
// navmenu — **메뉴 이름이 화면에 키로 노출되지 않는가** (2026-09-09 신설)
//
//   운영 신고 (Irene 2026-09-09): "탭 열기에서 어떤 메뉴들이 이름 제대로 안나오고 nav.으로 나와."
//   실제로 `navMenus.ts` 의 labelKey 5개가 ko·en **양쪽에 다** 없었다
//   (statsWeekly · myFeedback · inquiries · adminNotifications · adminAuditLogs).
//
//   ★ 왜 여태 아무도 몰랐나 —
//     · 사이드바(MainLayout)는 같은 키를 `t(key, '기본문구')` 로 불러 **defaultValue 가 가려 줬다.**
//       그래서 사이드바는 멀쩡해 보이고 통합검색(탭 열기)만 raw 키가 나왔다.
//     · ko/en **양쪽 다** 없으면 parity(ko↔en 대조) 검사는 통과한다. 한쪽만 없을 때만 잡힌다.
//     · "양쪽 다 없는 t() 키" 래칫은 이미 500건대 부채를 동결 중이라 5개가 묻혔다.
//   → 그래서 **사용자에게 이름으로 보이는 메뉴 키만** 따로, 하드 게이트로 본다.
// ═══════════════════════════════════════════════
function checkNavMenu() {
  const navPath = `${ROOT}/dev-frontend/src/config/navMenus.ts`;
  if (!fs.existsSync(navPath)) { report('navmenu', 'navMenus.ts 존재', false, [navPath]); return; }
  const src = read(navPath);

  const keys = new Set();
  for (const m of src.matchAll(/labelKey:\s*'([^']+)'/g)) keys.add(m[1]);
  for (const m of src.matchAll(/^\s*[a-z]+:\s*'(nav\.[^']+)',/gm)) keys.add(m[1]);

  const flat = (obj, prefix, out) => {
    for (const [k, v] of Object.entries(obj)) {
      const key = prefix ? `${prefix}.${k}` : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) flat(v, key, out);
      else out.add(key);
    }
    return out;
  };

  const missing = [];
  for (const lang of ['ko', 'en']) {
    const f = `${ROOT}/dev-frontend/public/locales/${lang}/layout.json`;
    if (!fs.existsSync(f)) { missing.push(`${lang}/layout.json 없음`); continue; }
    let have;
    try { have = flat(JSON.parse(read(f)), '', new Set()); }
    catch (e) { missing.push(`${lang}/layout.json 파싱 실패: ${e.message.slice(0, 60)}`); continue; }
    for (const k of keys) if (!have.has(k)) missing.push(`${lang}: ${k} 없음 — 화면에 "${k}" 가 그대로 찍힌다`);
  }
  report('navmenu', `메뉴 라벨 키가 ko/en 양쪽에 있다 (하드 게이트 · ${keys.size}개)`, missing.length === 0, missing);
}

// ─────────────────────────────────────────────────────────────────────────────
// chromeoffset — 모바일 전면 모달이 상단 크롬을 **숫자로** 비키면 안 된다 (2026-09-09 박제)
//   Irene: "설정들어가면 상단이 모바일에서 잘려. 모든 페이지 통일된 레이아웃 컴포넌트 아니야?
//           상단 헤더 모바일에서 잘리는 문제를 내가 찾아내서 하나 하나 수정하고 있는 이유가 뭐야?"
//   이유는 **12곳이 각자 `60px` 을 적어 뒀기** 때문이다(실측 전수).
//   진짜 크롬 높이는 `--pq-mobile-chrome = --pq-mobile-header(56) + --pq-safe-top` 이다.
//   브라우저는 safe-top 이 0 이라 60 과 56 의 차이가 4px 뿐 — **앱에서만** 상태바(24px)만큼
//   잘린다. 그래서 모든 브라우저 검사를 통과하며 운영까지 갔다.
//   → 기준선은 토큰(`--pq-chrome-bottom`) 하나다. 숫자를 다시 적으면 여기서 막는다.
//
//   판정: styled 본문에 `margin-top: Npx`(N=48~96) 가 있고, **같은 N 으로 뷰포트 높이를 깎는
//        calc** 가 같이 있으면 = "크롬 아래에 서서 남은 높이를 채운다" 는 뜻이다(랜딩 페이지의
//        단순 섹션 여백은 이 짝이 없어 걸리지 않는다). `position:fixed` + `top: 56|60px` 도 같이 본다.
function checkChromeOffset() {
  const files = walk(`${ROOT}/dev-frontend/src`, ['.ts', '.tsx']);
  const OK = /--pq-chrome-bottom|--pq-mobile-chrome|--chrome-top|\$\{belowTabs\}|\$\{belowChrome\}/;
  const hits = [];
  for (const f of files) {
    const src = read(f);
    const re = /(?:export\s+)?const\s+(\w+)\s*=\s*styled[^`]*`([\s\S]*?)\n`;/g;
    let m;
    while ((m = re.exec(src)) !== null) {
      const [, name, body] = m;
      const line = () => src.slice(0, m.index).split('\n').length;
      // ① 크롬 아래 + 남은 높이 채우기 짝
      let mt;
      const mtRe = /margin-top:\s*(\d{2})px/g;
      while ((mt = mtRe.exec(body)) !== null) {
        const n = Number(mt[1]);
        if (n < 48 || n > 96) continue;
        // ★ `[^)]*` 로 쓰면 **안 된다** — `calc(var(--vvh, 100vh) - 60px)` 처럼 var() 가 중첩되면
        //   첫 `)` 에서 멈춰 못 잡는다(2026-09-09 양성 대조군에서 거짓 통과로 드러났다).
        //   선언 하나(`;` 전)를 넘지 않는 범위에서 비탐욕 매칭한다.
        const pair = new RegExp(`calc\\([^;]{0,120}?(?:100vh|100dvh|--vvh)[^;]{0,120}?-\\s*${n}px`);
        if (!pair.test(body)) continue;
        if (OK.test(body)) continue;
        hits.push(`${rel(f)}:${line()}: ${name} → margin-top: ${n}px + calc(100vh - ${n}px) (토큰 --pq-chrome-bottom 을 쓸 것)`);
      }
      // ② 고정 배치가 크롬 높이를 숫자로 anchor
      if (/position:\s*fixed/.test(body) && !OK.test(body)) {
        const tm = body.match(/top:\s*(56|60)px/);
        if (tm) hits.push(`${rel(f)}:${line()}: ${name} → top: ${tm[1]}px (토큰 --pq-chrome-bottom 을 쓸 것)`);
      }
    }
  }
  report('chromeoffset', '모바일 모달 상단 기준선이 토큰 (하드 게이트)', hits.length === 0, hits);
}

// ─────────────────────────────────────────────────────────────────────────────
// autosave — 바뀌면 바로 저장하는 입력란은 **저장됐다고 말해야** 한다 (2026-09-09 박제)
//   Irene: "우리 자동저장인데 입력란들 자동저장되는 체크아이콘 표시 없는 곳이 너무 많아.
//           특히 설정들. 중요한데. 입력란 컴포넌트 같은 거 다 통일해서 사용하는 거 아니야?
//           왜 각각 따로 되고 안되고 그래?"
//   이유: `AutoSaveField` 는 **입력란이 아니라 감싸는 껍데기**다. 아무것도 강제하지 않아
//   새 입력란의 기본값이 "✓ 없음" 이고, 만든 사람이 기억했는지에 따라 갈렸다
//   (실측: 19개 파일은 감쌌고 설정 화면 다수는 안 감쌌다 — 60px 하드코딩과 같은 모양이다).
//   저장은 되는데 화면이 아무 말을 안 하면 사용자는 저장됐는지 알 수 없다 —
//   memory feedback_ui_control_sends_nothing 과 같은 계열의, 더 조용한 버전이다.
//
//   판정: 한 파일이 ① 변경 즉시 저장(PUT/PATCH)을 하고 ② 명시적 저장/제출 버튼이 없고
//        ③ `<AutoSaveField` 가 하나도 없으면 위반. 래칫이라 기존 부채는 동결되고 증가만 실패한다.
//   제외: 저장 버튼이 있는 폼(청구서처럼 복잡한 폼은 버튼 허용 — CLAUDE.md 자동저장 예외),
//        읽기 전용 화면, 한 번짜리 액션(발급·삭제·연결 해제).
function checkAutoSave() {
  const files = [
    ...walk(`${ROOT}/dev-frontend/src/pages`, ['.tsx']),
    ...walk(`${ROOT}/dev-frontend/src/components`, ['.tsx']),
  ];
  const current = {};
  const samples = [];
  for (const f of files) {
    const src = read(f);
    const r = rel(f);
    if (/<AutoSaveField/.test(src)) continue;                       // 감쌌으면 통과
    // ★ 의도적 예외는 **코드에 이유와 함께** 선언한다 — 베이스라인에 조용히 묻지 않는다.
    //   `// autosave-exempt: <이유>` 한 줄. 리뷰에서 이유가 보이고, 이유가 사라지면 다시 걸린다.
    //   (실측 false positive: 적용 버튼이 있는 화면, 선택 자체가 결과인 화면 — 아래 사용처 참조)
    if (/\/\/\s*autosave-exempt:/.test(src)) continue;
    const saves = (src.match(/method:\s*'(PUT|PATCH)'/g) || []).length;
    if (!saves) continue;                                           // 저장 자체가 없다
    // 명시적 저장/제출 버튼 — 있으면 자동저장 화면이 아니다.
    //   ★ 처음엔 **글자**(저장/Save)만 봤다 — 라벨이 t() 로 되어 있으면 소스에 그 글자가 없어
    //     저장 버튼이 있는 화면(AdminFixDrawer·ProviderCreditCard)까지 위반으로 셌다.
    //     버튼이 부르는 **함수 이름**으로도 본다. 검사기 구멍은 예외 주석으로 덮지 않고 검사기를 고친다.
    if (/(저장하기|저장<\/|>\s*저장\s*<|'저장'|"저장"|Save<\/|>\s*Save\s*<|type="submit")/.test(src)) continue;
    //   (2026-10-29) 화살표 함수 본문을 중괄호로 감싼 `() => { void submit(); }` 도 같은 버튼이다 — 빠뜨려 단계 버튼 화면을 위반으로 셌다.
    if (/onClick=\{\s*(?:\(\)\s*=>\s*)?\{?\s*(?:void\s+)?(submit|save|handleSave|handleSubmit|onSubmit)\b/.test(src)) continue;
    // 변경 즉시 저장인가 — 컨트롤의 change/click 이 저장 경로로 이어지는가
    const changeDriven =
      /on(Change|Blur)=\{/.test(src) ||
      /role="switch"/.test(src) ||
      /<(Toggle|Switch)[\s>]/.test(src);
    if (!changeDriven) continue;
    current[r] = saves;
    if (samples.length < 12) samples.push(`${r}: PUT/PATCH ${saves}건인데 ✓ 뱃지(AutoSaveField)가 없다`);
  }
  const rt = ratchet('autosave', current, samples);
  report('autosave', `자동저장 ✓ 표시 래칫 (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal})`,
    rt.fails.length === 0, rt.fails.length ? rt.fails : rt.sampleLines);
  if (rt.fails.length === 0 && rt.improved > 0) {
    report('autosave', `부채 ${rt.improved}개 파일 감소 — --update-baseline 으로 조이기 권장`, true, []);
  }
}

// ─── autosavekey — 대상이 바뀌는 자동저장 칸은 key 로 인스턴스를 가른다 (2026-09-11, DRAFT_PERSISTENCE_DESIGN D-C3) ───
//   AutoSaveField 는 떠날 때(언마운트) 걸려 있던 저장을 보낸다. 그런데 **같은 인스턴스가 다른 대상으로 재사용되면**
//   언마운트가 오지 않는다 — 걸려 있던 타이머는 새 대상의 onSave 로 터지고, 떠난 대상의 마지막 입력은 사라진다.
//   판정: `<AutoSaveField` 가 있는 파일에서 PUT/PATCH URL 템플릿의 `${…}` **뿌리 식별자** 중
//        import·대문자 상수·전역 함수가 아닌 것(useState·props·useParams·useAuth 파생)을 집합 S 로 뽑는다.
//        S 가 비어 있지 않으면 그 파일의 모든 `<AutoSaveField` 는 key 안에 S 원소 이름을 포함해야 한다.
//   래칫(기존 부채 동결, 증가만 실패) · 예외는 `// autosave-key-exempt: <이유>` 한 줄.
function checkAutoSaveKey() {
  const files = [
    ...walk(`${ROOT}/dev-frontend/src/pages`, ['.tsx']),
    ...walk(`${ROOT}/dev-frontend/src/components`, ['.tsx']),
  ];
  const GLOBALS = new Set(['encodeURIComponent', 'encodeURI', 'String', 'Number', 'JSON', 'Math', 'Date', 'window', 'undefined', 'null', 'true', 'false']);
  const current = {};
  const samples = [];
  const cov = { files: 0, withScope: 0, tags: 0, keyed: 0 };
  for (const f of files) {
    const src = read(f);
    if (!/<AutoSaveField/.test(src)) continue;
    cov.files += 1;
    if (/\/\/\s*autosave-key-exempt:/.test(src)) continue;
    const r = rel(f);
    const imported = new Set();
    for (const m of src.matchAll(/^import\s+(?:type\s+)?([\s\S]*?)\s+from\s+['"][^'"]+['"]/gm)) {
      for (const id of m[1].match(/[A-Za-z_$][\w$]*/g) || []) imported.add(id);
    }
    const scope = new Set();
    for (const m of src.matchAll(/`([^`]*\/api\/[^`]*)`/g)) {
      const after = src.slice(m.index + m[0].length, m.index + m[0].length + 240);
      if (!/method:\s*'(PUT|PATCH)'/.test(after)) continue;
      for (const expr of m[1].matchAll(/\$\{([^}]*)\}/g)) {
        for (const idm of expr[1].matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)/g)) {
          const id = idm[1];
          if (GLOBALS.has(id) || imported.has(id) || /^[A-Z0-9_]+$/.test(id)) continue;
          scope.add(id);
        }
      }
    }
    if (!scope.size) continue;
    cov.withScope += 1;
    let missing = 0;
    let firstLine = 0;
    let idx = 0;
    while ((idx = src.indexOf('<AutoSaveField', idx)) !== -1) {
      let depth = 0;
      let j = idx + 1;
      for (; j < src.length; j += 1) {
        const c = src[j];
        if (c === '{') depth += 1;
        else if (c === '}') depth -= 1;
        else if (c === '>' && depth === 0) break;
      }
      const tag = src.slice(idx, j + 1);
      const at = idx;
      idx = j + 1;
      cov.tags += 1;
      const km = tag.match(/\bkey=\{([\s\S]*?)\}\s/) || tag.match(/\bkey=\{([^}]*)\}/) || tag.match(/\bkey="([^"]*)"/);
      const keyed = !!km && [...scope].some((id) => new RegExp(`(?<![\\w$])${id.replace(/\$/g, '\\$')}(?![\\w$])`).test(km[1]));
      if (keyed) { cov.keyed += 1; continue; }
      missing += 1;
      if (!firstLine) firstLine = src.slice(0, at).split('\n').length;
    }
    if (missing) {
      current[r] = missing;
      if (samples.length < 12) samples.push(`${r}:${firstLine}: AutoSaveField ${missing}곳에 key 없음 — 저장 URL 이 ${[...scope].join('·')} 에 따라 바뀐다`);
    }
  }
  const rt = ratchet('autosavekey', current, samples);
  report('autosavekey', `자동저장 칸 key 규칙 래칫 (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal}) · 파일 ${cov.files} · 대상 식별자 있는 파일 ${cov.withScope} · 칸 ${cov.tags} · key 있음 ${cov.keyed}`,
    rt.fails.length === 0, rt.fails.length ? rt.fails : rt.sampleLines);
}

// ─────────────────────────────────────────────────────────────────────────────
// statstext — 통계 인사이트 문구는 **서버 카탈로그 한 곳**에만 있다 (2026-09-10 박제)
//   `services/stats.js` 가 카드 문구를 한국어 문자열로 완성해 응답에 실었고, 프론트는 그것을
//   그대로 그렸다 → 영어 사용자에게 한국어. i18n 가드(`--category=i18n`)는 `dev-frontend/src`
//   만 walk 하므로 **백엔드 문자열은 영영 안 잡히는 사각지대**였다.
//   같은 계열: services/notifyTitle.js(알림 제목) — 그 선례를 따른다.
//
//   하드 게이트(래칫 아님) — 0 에서 시작했으니 0 을 지킨다.
//     ① stats.js 의 인사이트 필드에 문자열 리터럴 금지 (코드+원시값만)
//     ② stats.js 가 쓰는 code 가 카탈로그에 전부 있어야
//     ③ 카탈로그 ko/en 필드·보간 변수 일치 + en 에 한국어 없음
//     ④ 탭 라우트가 sendTab 을 거쳐야 — 하나라도 빼먹으면 그 탭만 한국어가 된다
// notifylang — 알림·메일 호출에 언어 구분 없는 한국어 0 (2026-12-29 · scripts/lib/guard-notify-lang.js) + 메일 틀 두 언어(check-mail-lang)
function checkNotifyLang() {
  const r = require('./lib/guard-notify-lang').scan(ROOT);
  const bad = r.bad.map((b) => `${b} → services/notifyCopy 의 tr(ko, en) 으로`);
  if (r.calls < 200) bad.push(`알림 호출을 ${r.calls}곳만 찾았다 — 검사기가 못 보고 있다`);
  try { require('child_process').execFileSync(process.execPath, ['scripts/check-mail-lang.js'], { cwd: `${ROOT}/dev-backend`, stdio: 'pipe', timeout: 60000 }); }
  catch (e) { bad.push(`check-mail-lang 실패: ${String(e.stdout || e.message).split('\n').filter((l) => /FAIL|실패/.test(l)).join(' · ') || e.message}`); }
  report('notifylang', `알림·메일 문구가 받는 사람 언어를 따르나 (호출 ${r.calls} · 하드 게이트)`, bad.length === 0, bad);
}

function checkStatsText() {
  const bad = [];
  const statsPath = `${ROOT}/dev-backend/services/stats.js`;
  const routePath = `${ROOT}/dev-backend/routes/stats.js`;
  const catPath = `${ROOT}/dev-backend/services/statsInsights.js`;
  const cuePath = `${ROOT}/dev-backend/services/insights.js`;
  const cueRoutePath = `${ROOT}/dev-backend/routes/insights.js`;
  const src = read(statsPath);
  const route = read(routePath);
  const cueSrc = read(cuePath);
  const cueRoute = read(cueRoutePath);

  // ① 카드 문구 리터럴 잔존 — 통계 인사이트 · Cue 능동 카드 둘 다
  const litScan = (text, rel_, fields) => {
    text.split('\n').forEach((ln, i) => {
      if (/^\s*(\/\/|\*)/.test(ln)) return;
      const re = new RegExp(`\\b(${fields})\\s*:\\s*[\`'"]`);
      if (re.test(ln)) bad.push(`${rel_}:${i + 1}: 카드 문구를 직접 만들었다 → 카탈로그(statsInsights.js)로`);
    });
  };
  litScan(src, 'dev-backend/services/stats.js', 'title|value|hint|action_label');
  litScan(cueSrc, 'dev-backend/services/insights.js', 'title|body|label');

  // ②③ 카탈로그
  let CAT = null;
  let CUE = null;
  try { CAT = require(catPath).CATALOG; CUE = require(catPath).CUE_CATALOG; }
  catch (e) { bad.push(`statsInsights.js 로드 실패: ${e.message}`); }
  if (CUE) {
    const cueUsed = new Set([...cueSrc.matchAll(/cueCard\(\s*'([a-z0-9_]+)'/g)].map((m) => m[1]));
    for (const m of cueSrc.matchAll(/\?\s*'([a-z0-9_]+)'\s*:\s*'([a-z0-9_]+)'/g)) {
      if (CUE[m[1]]) cueUsed.add(m[1]);
      if (CUE[m[2]]) cueUsed.add(m[2]);
    }
    for (const code of cueUsed) if (!CUE[code]) bad.push(`insights.js 가 쓰는 cue code '${code}' 가 카탈로그에 없다`);
    if (!/localizeCueCards\(/.test(cueRoute)) {
      bad.push('dev-backend/routes/insights.js: localizeCueCards 를 안 거친다 → Cue 카드가 언제나 한국어');
    }
  }
  if (CAT) {
    const used = new Set([...src.matchAll(/ins\(\s*'([a-z0-9_]+)'/g)].map((m) => m[1]));
    // 삼항으로 고른 코드 (ins(cond ? 'a' : 'b', …))
    for (const m of src.matchAll(/\?\s*'([a-z0-9_]+)'\s*:\s*'([a-z0-9_]+)'/g)) {
      if (CAT[m[1]]) used.add(m[1]);
      if (CAT[m[2]]) used.add(m[2]);
    }
    for (const code of used) if (!CAT[code]) bad.push(`stats.js 가 쓰는 code '${code}' 가 카탈로그에 없다`);
    for (const [code, e] of Object.entries({ ...CAT, ...(CUE || {}) })) {
      if (!e.ko || !e.en) { bad.push(`카탈로그 ${code}: ko/en 한쪽이 없다`); continue; }
      const kk = Object.keys(e.ko).sort().join(',');
      const ek = Object.keys(e.en).sort().join(',');
      if (kk !== ek) bad.push(`카탈로그 ${code}: 필드 불일치 ko[${kk}] vs en[${ek}]`);
      for (const f of Object.keys(e.ko)) {
        const vars = (x) => [...String(x || '').matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(',');
        if (vars(e.ko[f]) !== vars(e.en[f])) bad.push(`카탈로그 ${code}.${f}: 보간 변수 불일치`);
      }
      if (/[가-힣]/.test(JSON.stringify(e.en))) bad.push(`카탈로그 ${code}: en 안에 한국어가 있다`);
    }
  }

  // ③-B 전수 렌더 — 정적 대조만으로는 "보간이 실제로 풀리는가" 를 못 본다.
  //     보간 변수는 ko 문구에서 **자동 수집**한다 → 새 코드를 추가해도 이 검사가 저절로 따라온다
  //     (테스트 파라미터 목록을 손으로 관리하면 그것부터 낡는다).
  if (CAT) {
    try {
      const si = require(catPath);
      const all = [
        ...Object.entries(CAT).map(([c, e]) => [c, e, 'stats']),
        ...Object.entries(CUE || {}).map(([c, e]) => [c, e, 'cue']),
      ];
      for (const [code, e, kind] of all) {
        const vars = new Set();
        for (const f of Object.keys(e.ko || {})) {
          for (const m of String(e.ko[f]).matchAll(/\{\{(\w+)\}\}/g)) vars.add(m[1]);
        }
        const params = {};
        for (const v of vars) params[v] = si.text('X');
        for (const lang of ['ko', 'en']) {
          const r = kind === 'cue'
            ? si.localizeCueCards([si.cueCard(code, params, { id: 'x' })], lang, 'Asia/Seoul')[0]
            : si.localizeInsights([si.ins(code, params)], lang)[0];
          const shown = [r.title, r.value, r.body, r.hint, r.action_label, r.action && r.action.label]
            .filter(Boolean).join(' | ');
          if (/\{\{/.test(shown)) bad.push(`카탈로그 ${code}[${lang}]: 보간이 안 풀린다 → ${shown}`);
          if (!r.title || !(r.value || r.body)) bad.push(`카탈로그 ${code}[${lang}]: title/본문이 빈다`);
          // value 에는 사람 이름·프로젝트명이 들어오므로 제외 — 문구 칸만 본다
          if (lang === 'en' && /[가-힣]/.test([r.title, r.body, r.hint, r.action_label, r.action && r.action.label].filter(Boolean).join(' '))) {
            bad.push(`카탈로그 ${code}[en]: 렌더 결과에 한국어 → ${shown}`);
          }
        }
      }
    } catch (e) { bad.push(`전수 렌더 실패: ${e.message}`); }
  }

  // ③-C 카드의 이동 링크가 **앱 화면**에 붙는가
  //     ★ "라우트가 존재하는가" 로는 부족하다 — 옛 `'/insights?tab=people'` 은 라우트가
  //       존재했지만 그건 **공개 마케팅 블로그**(LandingBlog)라 누르면 앱 밖으로 튕겼다.
  //       그래서 ProtectedRoute 로 선언된 경로만 인정한다.
  if (CAT || CUE) {
    const app = read(`${ROOT}/dev-frontend/src/App.tsx`);
    const guarded = [];
    for (const m of app.matchAll(/<Route\s+path="([^"]+)"\s+element=\{([^]*?)\/>/g)) {
      if (/ProtectedRoute/.test(m[2])) guarded.push(m[1]);
    }
    const hits = (p_) => guarded.some((r) => new RegExp(`^${r.replace(/:[^/]+/g, '[^/]+').replace(/\*/g, '.*')}$`).test(p_.split('?')[0]));
    const links = new Set();
    for (const e of Object.values(CAT || {})) if (e.action_link) links.add(e.action_link);
    for (const e of Object.values(CUE || {})) if (e.link) links.add(e.link);
    if (guarded.length < 10) bad.push(`App.tsx 에서 ProtectedRoute 경로를 ${guarded.length}개밖에 못 읽었다 — 검사기가 눈이 먼 상태다`);
    else for (const l of links) if (!hits(l)) bad.push(`카드 링크 '${l}' 가 앱 화면(ProtectedRoute)에 없다 — 누르면 앱 밖으로 나간다`);
  }

  // ④ 탭 라우트가 해석 경계를 거치는가
  for (const m of route.matchAll(/const (?:data|result) = (?:await )?stats\.build\w+Tab\([^;]*;\s*\n\s*return (\w+)\(/g)) {
    if (m[1] !== 'sendTab') {
      const line = route.slice(0, m.index).split('\n').length;
      bad.push(`dev-backend/routes/stats.js:${line}: 탭 응답이 sendTab 을 안 거친다 → 그 탭만 한국어가 된다`);
    }
  }

  report('statstext', '서버 카드 문구 단일 원천 — 통계 + Cue (하드 게이트)', bad.length === 0, bad);
}

// ─────────────────────────────────────────────────────────────────────────────
// auditentry — 감사 기록의 입구는 **services/auditService.js 하나** (2026-09-10 박제)
//   `AuditLog.create()` 를 직접 부르면 두 가지를 통째로 건너뛴다:
//     ① `retain_until` 스탬프 → 그 행은 **영구 보관**된다(보관기간 약속이 조용히 깨진다)
//     ② `maskSensitive()`    → 비밀값이 감사 로그에 그대로 남을 수 있다
//   2026-09-10 실사례: Picker 토큰 라우트에 감사 로그를 넣으면서 `AuditLog.create` 를 직접
//   불렀고, health-check 의 `retention` 이 "도입 이후 3건에 retain_until 이 없다" 로 잡았다.
//   ★ 그건 **사후** 검사다 — 그 경로가 한 번이라도 불려야 드러난다. 여기서 정적으로 막는다.
//   래칫이라 기존 부채(9파일 21건 — 2026-09-10 에 전부 갚아 0)는 동결되고 **증가만 실패**한다.
//   예외: auditService.js 자신과 retentionPurge.js(보관 정책을 직접 다루는 곳).
function checkAuditEntry() {
  const EXEMPT = new Set(['dev-backend/services/auditService.js', 'dev-backend/services/retentionPurge.js']);
  const files = [
    ...walk(`${ROOT}/dev-backend/routes`, ['.js']),
    ...walk(`${ROOT}/dev-backend/services`, ['.js']),
    ...walk(`${ROOT}/dev-backend/middleware`, ['.js']),
  ];
  const current = {};
  const samples = [];
  for (const f of files) {
    const r = rel(f);
    if (EXEMPT.has(r)) continue;
    const src = read(f);
    let n = 0;
    src.split('\n').forEach((ln, i) => {
      if (/^\s*(\/\/|\*)/.test(ln)) return;          // 주석은 세지 않는다
      if (!/\bAuditLog\.create\s*\(/.test(ln)) return;
      n += 1;
      if (samples.length < 12) samples.push(`${r}:${i + 1}: AuditLog.create 직접 호출 → auditService 의 logAudit/createAuditLog 를 쓸 것 (retain_until·마스킹)`);
    });
    if (n) current[r] = n;
  }
  const rt = ratchet('auditentry', current, samples);
  report('auditentry', `감사 기록 입구 단일화 래칫 (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal})`,
    rt.fails.length === 0, rt.fails.length ? rt.fails : rt.sampleLines);
}

// ─────────────────────────────────────────────────────────────────────────────
// auditcover — 변경 라우트는 **감사를 남기거나, 안 남기는 이유를 적는다** (2026-09-24, docs/AUDIT_GAPS_DECISIONS.md §E)
//   `auditentry` 는 «잘못된 입구» 만 막고 «입구가 없는 것» 은 못 봤다 — 로그인·결제 웹훅·소유권 이전·
//   프로젝트 멤버 교체가 감사 0건이었는데 아무 검사도 울리지 않았다.
//   판정: routes/*.js 의 router.(post|put|patch|delete)( 핸들러 본문(중괄호 매칭)에
//     logAudit( · writeAudit( · createAuditLog( · authAudit. 가 없고,
//     라우트 줄·바로 윗줄·본문 첫 줄에 `// audit-exempt: <이유>` 도 없으면 1건.
//   ★ 감사를 **서비스가** 쓰는 라우트(결제 확정 등)는 표식에 그 사실을 적는다 — 그래야 이유가 보인다.
//   파일별 카운트 래칫 — 기존 부채 동결, **증가만 실패**. 베이스라인은 전체 실행으로만 갱신.
function checkAuditCover() {
  const files = walk(`${ROOT}/dev-backend/routes`, ['.js']);
  const current = {};
  const samples = [];
  const AUDIT = /\b(logAudit|writeAudit|createAuditLog)\s*\(|\bauthAudit\.\w+\s*\(/;
  const EXEMPT = /\/\/\s*audit-exempt:\s*\S/;
  const START = /\brouter\.(post|put|patch|delete)\s*\(/g;
  for (const f of files) {
    const r = rel(f);
    const src = read(f);
    const lineOf = (idx) => src.slice(0, idx).split('\n').length;
    const lines = src.split('\n');
    let n = 0;
    let m;
    START.lastIndex = 0;
    while ((m = START.exec(src))) {
      // 주석 안의 router.x( 는 세지 않는다
      const ln = lineOf(m.index);
      if (/^\s*(\/\/|\*)/.test(lines[ln - 1])) continue;
      // 핸들러 본문 — 라우트 호출 안에서 처음 나오는 `=> {` 또는 `function (...) {` 의 중괄호를 맞춘다
      const arrow = src.slice(m.index).search(/=>\s*\{|function\s*\w*\s*\([^)]*\)\s*\{/);
      if (arrow < 0) continue;
      let i = m.index + arrow + src.slice(m.index + arrow).indexOf('{');
      const bodyStart = i;
      let depth = 0;
      for (; i < src.length; i++) {
        const ch = src[i];
        if (ch === '{') depth++;
        else if (ch === '}') { depth--; if (depth === 0) break; }
      }
      const body = src.slice(bodyStart, i + 1);
      const around = [lines[ln - 2] || '', lines[ln - 1] || '', lines[lineOf(bodyStart)] || ''].join('\n');
      if (AUDIT.test(body) || EXEMPT.test(around) || EXEMPT.test(body.split('\n').slice(0, 2).join('\n'))) continue;
      n += 1;
      if (samples.length < 12) samples.push(`${r}:${ln}: 변경 라우트에 감사 없음 → logAudit/writeAudit 또는 // audit-exempt: <이유>`);
    }
    if (n) current[r] = n;
  }
  const rt = ratchet('auditcover', current, samples);
  report('auditcover', `변경 라우트 감사 커버리지 래칫 (감사 없음 ${rt.curTotal} / 베이스 ${rt.baseTotal})`,
    rt.fails.length === 0, rt.fails.length ? rt.fails : rt.sampleLines);
}

// ═══════════════════════════════════════════════
// wsscope — 서버가 워크스페이스를 **추측하지 않는다** (2026-09-11 박제, docs/WORKSPACE_SCOPE_DESIGN.md C5·C8)
//   Irene: "모든 페이지가 하나의 워크스페이스로만 연결되어야지" · "왜 자꾸 단편적으로 해?"
//   격리 누수를 이틀에 네 번 따로 고쳤다. 공통 모양은 **범위 인자가 없을 때 서버가 추측**하는 것:
//     ① `*.active_business_id` 를 직접 읽어 기본값으로 쓴다 — 사용자당 하나뿐인 "마지막 전환값"이라
//        다른 창·다른 기기의 전환을 따라가고, 로그인은 이 값을 쓰지도 않았다(NULL 88명)
//     ② `BusinessMember.findOne({ user_id … order: [['id','ASC']] })` — 첫 멤버십으로 떨어진다
//   래칫이라 기존 부채는 동결, **증가만 실패**. 합산이 기능인 곳은 같은 줄이나 바로 윗줄에
//   `// wsscope-exempt: <이유>` 를 적는다(이유가 보이게).
//   예외 파일: 판정·자가치유가 사는 routes/auth.js · req.user 를 만드는 middleware/auth.js.
// ═══════════════════════════════════════════════
function checkWsScope() {
  const EXEMPT = new Set(['dev-backend/routes/auth.js', 'dev-backend/middleware/auth.js']);
  const files = [
    ...walk(`${ROOT}/dev-backend/routes`, ['.js']),
    ...walk(`${ROOT}/dev-backend/services`, ['.js']),
    ...walk(`${ROOT}/dev-backend/middleware`, ['.js']),
  ];
  const current = {};
  const samples = [];
  for (const f of files) {
    const r = rel(f);
    if (EXEMPT.has(r)) continue;
    const lines = read(f).split('\n');
    let n = 0;
    const exempt = (i) => /wsscope-exempt/.test(lines[i]) || (i > 0 && /wsscope-exempt/.test(lines[i - 1]));
    lines.forEach((ln, i) => {
      if (/^\s*(\/\/|\*)/.test(ln)) return;
      // ① 읽기만 센다 — `x.active_business_id = …` 대입과 `{ active_business_id: … }` 쓰기는 제외
      if (/\.active_business_id\b(?!\s*=[^=])/.test(ln) && !exempt(i)) {
        n += 1;
        if (samples.length < 14) samples.push(`${r}:${i + 1}: active_business_id 직접 읽기 → 명시 business_id(멤버십 검증) 또는 요청 워크스페이스`);
      }
      // ①-B 정본 사본(req.workspaceCanonical)은 판정 모듈 한 곳만 읽는다 — 다른 곳이 읽으면 이름만 바꾼 추측이다
      if (/\.workspaceCanonical\b(?!\s*=[^=])/.test(ln) && r !== 'dev-backend/middleware/workspaceContext.js' && !exempt(i)) {
        n += 1;
        if (samples.length < 14) samples.push(`${r}:${i + 1}: workspaceCanonical 직접 읽기 → requestScope(req, 명시값) 사용`);
      }
      // ② 첫 멤버십 폴백 — findOne 뒤 6줄 안에 order id ASC 가 있고 business_id 조건이 없다
      if (/\bBusinessMember\.findOne\s*\(/.test(ln) && !exempt(i)) {
        const win = lines.slice(i, i + 7).join('\n');
        if (/order\s*:\s*\[\s*\[\s*['"]id['"]\s*,\s*['"]ASC['"]/.test(win) && !/business_id\s*:/.test(win)) {
          n += 1;
          if (samples.length < 14) samples.push(`${r}:${i + 1}: 첫 멤버십 폴백 → 범위를 추측하지 말 것(400 business_id_required)`);
        }
      }
    });
    if (n) current[r] = n;
  }
  const rt = ratchet('wsscope', current, samples);
  report('wsscope', `워크스페이스 추측 금지 래칫 (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal})`,
    rt.fails.length === 0, rt.fails.length ? rt.fails : rt.sampleLines);
}

// ─────────────────────────────────────────────────────────────────────────────
// draft — 쓰다 만 글은 나가도 남는다 (2026-09-11, docs/DRAFT_PERSISTENCE_DESIGN.md D-C4 · D-C6)
//   Irene: "모든 입력란은 임시저장 되어 있게 못해?"
//   ① [HARD] kind 는 hooks/draftKinds.ts 등록표에 있는 것만 · 쓰는 파일은 그 kind 의 owners 에 있어야
//   ② [HARD] `planq:draft:` 키를 손으로 쓰지 않는다(옛 키 이관 legacyKey 만 예외) — 키가 두 벌이면 사용자·워크스페이스 축이 갈라진다
//   ③ [HARD] 비밀번호 입력이 있는 화면·민감 화면 목록에는 초안 장치를 붙이지 않는다(`// draft-sensitive-reviewed: <이유>` 로만 해제)
//   ④ [LOCK] 업무 상세 6입력이 초안에 연결돼 있다(1A 대상이 셈에 잡히는지 — 커버리지)
//   ⑤ [RATCHET] 자유 텍스트 입력(styled.textarea·긴 input·RichEditor·contentEditable)에 초안 표식이 없으면 부채.
//      표식 = 태그 안 `…Draft.bind` / `data-draft-kind` · 바로 위 `// draft-exempt: <이유>` · `<AutoSaveField>` 의 자식(서버 자동저장)
//   ★ styled 정의는 **이름으로 해석**한다 — `<RevisionInput` 은 글자로는 textarea 가 아니다. import 한 정의(adminModalKit 등)도 따라간다.
function checkDraft() {
  const SRC = `${ROOT}/dev-frontend/src`;
  const srel = (f) => f.replace(SRC + '/', '');
  const files = walk(SRC, ['.tsx', '.ts']);
  const srcOf = new Map(files.map((f) => [f, read(f)]));
  const hard = [];

  const kinds = {};
  for (const m of (srcOf.get(`${SRC}/hooks/draftKinds.ts`) || '').matchAll(/^\s*'([a-z0-9-]+)':\s*\{[^\n]*?owners:\s*\[([^\]]*)\]/gm)) {
    kinds[m[1]] = [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  }
  if (Object.keys(kinds).length === 0) hard.push('hooks/draftKinds.ts 등록표를 읽지 못했다 — 검사기 파싱 실패(이 초록은 거짓이다)');

  const isCommentLine = (ln) => /^\s*(\/\/|\*|\/\*|\{\s*\/\*)/.test(ln);
  const lineStart = (src, i) => src.lastIndexOf('\n', i - 1) + 1;
  const lineAt = (src, i) => { const s = lineStart(src, i); const e = src.indexOf('\n', i); return src.slice(s, e < 0 ? src.length : e); };
  const lineNo = (src, i) => src.slice(0, i).split('\n').length;
  // JSX 여는 태그 끝 — 중괄호 안의 `=>`·문자열 안의 `>` 는 끝이 아니다
  const openTag = (src, start) => {
    let depth = 0; let q = null;
    for (let i = start + 1; i < src.length && i < start + 4000; i++) {
      const ch = src[i];
      if (q) { if (ch === '\\') i++; else if (ch === q) q = null; continue; }
      if (ch === '"' || ch === "'" || ch === '`') q = ch;
      else if (ch === '{') depth++;
      else if (ch === '}') depth--;
      else if (ch === '>' && depth === 0) return src.slice(start, i + 1);
    }
    return src.slice(start, start + 400);
  };

  // styled 정의 → 'textarea' | 'input' | { base }
  const DEF_RE = /^(?:export\s+)?const\s+([A-Z]\w*)\s*=\s*styled(?:\.(textarea|input)\b|\(\s*([A-Z]\w*)\s*\)(?:\.attrs[^\n]*?as:\s*['"](textarea|input)['"])?)/gm;
  const localDefs = new Map();
  let nDefs = 0;
  for (const [f, src] of srcOf) {
    const defs = new Map();
    for (const m of src.matchAll(DEF_RE)) {
      if (m[2] || m[4]) { defs.set(m[1], m[2] || m[4]); nDefs++; } else if (m[3]) defs.set(m[1], { base: m[3] });
    }
    localDefs.set(f, defs);
  }
  const resolveImport = (from, spec) => {
    if (!spec.startsWith('.')) return null;
    const p = path.resolve(path.dirname(from), spec);
    return [p, `${p}.ts`, `${p}.tsx`, `${p}/index.ts`, `${p}/index.tsx`].find((x) => srcOf.has(x)) || null;
  };
  const typeOf = (f, name, seen = new Set()) => {
    if (seen.has(`${f}#${name}`)) return null;
    seen.add(`${f}#${name}`);
    const d = localDefs.get(f)?.get(name);
    if (typeof d === 'string') return d;
    if (d && d.base) return typeOf(f, d.base, seen);
    for (const m of srcOf.get(f).matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) {
      for (const part of m[1].split(',')) {
        const [orig, alias] = part.trim().replace(/^type\s+/, '').split(/\s+as\s+/);
        if (orig && (alias || orig) === name) { const t = resolveImport(f, m[2]); return t ? typeOf(t, orig, seen) : null; }
      }
    }
    return null;
  };

  const TARGETS = ['task-comment-input', 'task-comment-edit', 'task-revision-note', 'task-approve-note', 'task-submit-note', 'task-hold-reason'];
  const DRAWER = 'components/QTask/TaskDetailDrawer.tsx';
  const markedTestids = new Set();
  const cov = { uses: 0, marked: 0, autosave: 0, exempt: 0 };
  const current = {};
  const samples = [];
  const judge = (src, r, idx, tag, label, st) => {
    cov.uses++;
    const above = src.slice(Math.max(0, lineStart(src, idx) - 300), idx).split('\n').slice(-4).join('\n');
    if (/Draft\.bind\b|\bdraft\.bind\b|data-draft-kind/.test(tag)) {
      cov.marked++;
      const tid = /data-testid="([^"]+)"/.exec(tag);
      if (tid) markedTestids.add(`${r}#${tid[1]}`);
      return;
    }
    if (/draft-exempt:/.test(above) || /draft-exempt:/.test(tag)) { cov.exempt++; return; }
    if (st.inAutoSave(idx)) { cov.autosave++; return; }
    st.debt++;
    if (samples.length < 12) samples.push(`${r}:${lineNo(src, idx)}: <${label}> 초안 표식 없음 → useDraftText(...).bind 또는 // draft-exempt: <이유>`);
  };
  for (const [f, src] of srcOf) {
    if (!f.endsWith('.tsx')) continue;
    const r = srel(f);
    const opens = [...src.matchAll(/<AutoSaveField\b/g)].map((m) => m.index);
    const closes = [...src.matchAll(/<\/AutoSaveField>/g)].map((m) => m.index);
    const st = { debt: 0, inAutoSave: (i) => opens.filter((x) => x < i).length > closes.filter((x) => x < i).length };
    const cache = new Map();
    for (const m of src.matchAll(/<(textarea|input|RichEditor|[A-Z]\w*)\b/g)) {
      const name = m[1];
      if (isCommentLine(lineAt(src, m.index))) continue;
      let kind = name === 'textarea' || name === 'input' ? name : name === 'RichEditor' ? 'rich' : null;
      if (!kind) { if (!cache.has(name)) cache.set(name, typeOf(f, name)); kind = cache.get(name); }
      if (!kind) continue;
      const tag = openTag(src, m.index);
      if (kind === 'input') {
        const ml = /maxLength=\{?\s*(\d+)/.exec(tag);
        if (!(ml && Number(ml[1]) >= 200) && !/\brows=/.test(tag)) continue;
        if (/type=["'](checkbox|radio|number|date|time|file|color|range|hidden|password|email|url|tel)["']/.test(tag)) continue;
      }
      if (kind === 'rich' && /\sreadOnly(\s|\/|>|=\{true\})/.test(tag)) continue;
      judge(src, r, m.index, tag, name, st);
    }
    for (const m of src.matchAll(/\scontentEditable(?=[\s=>/])/g)) {
      if (isCommentLine(lineAt(src, m.index))) continue;
      // ★ 2026-09-17 — `contentEditable={false}` 는 **편집 불가**라고 명시한 것이다.
      //   자유 텍스트 입력의 정반대인데 여태 부채로 셌다. 그래서 «편집 못 하게 막는» 올바른 코드를
      //   쓸 때마다 래칫이 올라갔다(memory feedback_guard_punishes_conformant_code).
      //   값이 없거나(`contentEditable` 단독) true 인 것만 센다.
      const val = /^\s*=\s*\{\s*(false|true)\s*\}|^\s*=\s*["'](false|true)["']/.exec(
        src.slice(m.index + ' contentEditable'.length, m.index + ' contentEditable'.length + 24));
      if (val && (val[1] === 'false' || val[2] === 'false')) continue;
      const start = src.lastIndexOf('<', m.index);
      judge(src, r, start, openTag(src, start), 'contentEditable', st);
    }
    if (st.debt) current[r] = st.debt;
  }

  const KIND_RES = [/useDraftKey\(\s*'([^']+)'/g, /draftStorageKey\(\s*'([^']+)'/g, /draftKind="([^"]+)"/g, /draftKind=\{\s*'([^']+)'\s*\}/g, /draftKind\s*\?\?\s*'([^']+)'/g];
  const SENSITIVE = new Set(['pages/Login/LoginPage.tsx', 'pages/Register/RegisterPage.tsx', 'pages/Login/ResetPasswordPage.tsx',
    'pages/Public/SharePasswordPrompt.tsx', 'pages/Profile/AccountDeletionSection.tsx']);
  for (const [f, src] of srcOf) {
    const r = srel(f);
    if (r === 'hooks/draftKinds.ts') continue;
    // draftStore 는 키 접두사를 정의하는 곳이라 "손으로 쓴 키" 검사만 빠진다 — kind 사용(listLeaveBlockers 등)은 똑같이 대조한다
    const isStore = r === 'services/draftStore.ts';
    src.split('\n').forEach((ln, i) => {
      if (isCommentLine(ln)) return;
      const seen = new Set();
      const judgeKind = (k) => {
        if (seen.has(k)) return;
        seen.add(k);
        if (!kinds[k]) hard.push(`${r}:${i + 1}: 등록 안 된 초안 kind '${k}' → hooks/draftKinds.ts 에 등록(리뷰 지점)`);
        else if (!kinds[k].includes(r)) hard.push(`${r}:${i + 1}: kind '${k}' 의 owners 에 이 파일이 없다`);
      };
      for (const re of KIND_RES) {
        for (const m of ln.matchAll(re)) judgeKind(m[1]);
      }
      // ★ 첫 인자가 리터럴일 때만 보면 **삼항·배열로 넘긴 kind 가 검사 밖**이다 — 등록 줄을 지워도 초록인데
      //   런타임은 draftStorageKey → null 로 초안이 조용히 안 남았다(Fable 라운드 2 반증). 호출 인자 안의 kind 모양 문자열을 전부 본다.
      if (!/^\s*(export\s+)?function\s/.test(ln)) {
        for (const call of ln.matchAll(/\b(?:useDraftKey|draftStorageKey|listDraftRecords)\(([^;]*)/g)) {
          for (const km of call[1].matchAll(/'([a-z]+(?:-[a-z]+)+)'/g)) judgeKind(km[1]);
        }
      }
      if (!isStore && /planq:draft:/.test(ln) && !/legacyKey|LegacyKey/.test(ln)) hard.push(`${r}:${i + 1}: 초안 키를 손으로 썼다 → useDraftKey / draftStorageKey`);
    });
    if (r.startsWith('hooks/') || r.startsWith('services/')) continue;
    const sensitive = SENSITIVE.has(r) || /type=\{?[^>\n]{0,80}['"]password['"]/.test(src);
    if (sensitive && /useDraftKey|useDraftText|useLocalDraft|DraftTextarea|DraftInput|draftStorageKey/.test(src) && !/draft-sensitive-reviewed:/.test(src)) {
      hard.push(`${r}: 비밀번호·민감 입력이 있는 화면에 초안 장치 — 입력이 브라우저 저장소에 남는다(// draft-sensitive-reviewed: <이유> 로만 해제)`);
    }
  }

  report('draft', `초안 kind 등록제 · 손으로 쓴 키 · 민감 화면 (${hard.length}건)`, hard.length === 0, hard);
  const miss = TARGETS.filter((t) => !markedTestids.has(`${DRAWER}#${t}`));
  report('draft', `업무 상세 6입력 초안 연결 (${TARGETS.length - miss.length}/${TARGETS.length})`, miss.length === 0,
    miss.map((t) => `${DRAWER} data-testid="${t}": 초안 표식이 붙은 입력이 없다`));
  const rt = ratchet('draft', current, samples);
  report('draft', `자유 텍스트 초안 래칫 (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal}) · 커버리지 정의 ${nDefs} · 사용 ${cov.uses} · 표식 ${cov.marked} · 자동저장 자식 ${cov.autosave} · 예외 ${cov.exempt}`,
    rt.fails.length === 0, rt.fails.length ? rt.fails : rt.sampleLines);
}

// ─── datefmt — 화면이 날짜·시각을 **직접** 포맷하지 않는다 (2026-09-29 신설, 날짜 형식 2차) ───
//   사용자 설정(users.date_format·time_format)은 utils/dateFormat 의 함수(formatDay·formatClock·formatDayTime·
//   useTimeFormat)를 거칠 때만 먹는다. 화면이 toLocaleDateString()·new Intl.DateTimeFormat 을 직접 부르면
//   설정을 바꿔도 그 자리만 **옛 모양**이다(1차 뒤 실측 60여 곳 → 2차에서 옮김).
//   래칫 — 남은 것(공개·게스트 화면: 설정이 없는 방문자, 달력 머리글: 월 이름·요일 칸, 시간대 이름)은 동결.
//   예외는 그 줄에 `// datefmt-exempt: <이유>`.
function checkDateFmt() {
  const files = walk(`${ROOT}/dev-frontend/src`, ['.ts', '.tsx']);
  const SKIP = new Set(['utils/dateFormat.ts', 'utils/timezones.ts']);
  const RE = /\.toLocaleDateString\(|\.toLocaleTimeString\(|new Intl\.DateTimeFormat\(|new Date\([^()]*\)\.toLocaleString\(/;
  const current = {};
  const samples = [];
  for (const f of files) {
    const r = rel(f).replace(/^dev-frontend\/src\//, '');
    if (SKIP.has(r) || /__tests__/.test(r)) continue;
    const lines = read(f).split('\n');
    let n = 0;
    lines.forEach((ln, i) => {
      if (!RE.test(ln)) return;
      if (/datefmt-exempt:/.test(ln) || /^\s*(\/\/|\*)/.test(ln)) return;
      n += 1;
      if (samples.length < 12) samples.push(`${rel(f)}:${i + 1}: 날짜·시각 직접 포맷 → formatDay / formatClock / formatDayTime (utils/dateFormat)`);
    });
    if (n) current[rel(f)] = n;
  }
  const rt = ratchet('datefmt', current, samples);
  report('datefmt', `날짜·시각 직접 포맷 래칫 (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal})`,
    rt.fails.length === 0, rt.fails.length ? rt.fails : rt.sampleLines);
}

// ═══════════════════════════════════════════════
// adminpredicate — 워크스페이스 관리 판정은 한 함수 (0-E E-1, 2026-10-08) [RATCHET]
//   `businessRole === 'owner'` 처럼 owner 만 손으로 쓰면 admin 이 빠진다 — 화면은 admin 에게 ⋮·보관함을 보여 주는데
//   서버가 403 이었다(채팅 5곳). 정본은 middleware/access_scope.isWorkspaceAdmin(Req). 같은 줄에 'admin' 이 있으면
//   이미 둘 다 본 것으로 친다. 기존 부채(소유권 이전·결제처럼 정말 owner 만인 문 포함)는 동결, 늘어나는 것만 막는다.
function checkAdminPredicate() {
  const files = [
    ...walk(`${ROOT}/dev-backend/routes`, ['.js']),
    ...walk(`${ROOT}/dev-backend/services`, ['.js']),
  ];
  const re = /(businessRole|\brole|wsMember\?\.role|bm\??\.role|member\??\.role)\s*===\s*'owner'/;
  const current = {};
  const samples = [];
  for (const f of files) {
    let n = 0;
    read(f).split('\n').forEach((l, i) => {
      const t = l.trim();
      if (t.startsWith('//') || t.startsWith('*')) return;
      if (!re.test(l) || l.includes("'admin'") || /isWorkspaceAdmin|assertWorkspaceAdmin/.test(l)) return;
      n += 1;
      if (samples.length < 12) samples.push(`${rel(f)}:${i + 1}: ${t.slice(0, 90)}`);
    });
    if (n) current[rel(f)] = n;
  }
  const rt = ratchet('adminpredicate', current, samples);
  report('adminpredicate', `owner 단독 관리 판정 래칫 → isWorkspaceAdminReq (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal})`,
    rt.fails.length === 0, rt.fails.length ? rt.fails : rt.sampleLines);
}

// ═══════════════════════════════════════════════
// navregistry — 사이드바의 메뉴 경로는 전부 메뉴 표(config/navMenus)에 있다 (0-E E-2, 2026-10-08) [HARD]
//   표가 «보이는가» 의 정본(visibleNavMenus — 역할 + 멤버 메뉴 권한)이다. 사이드바에만 있는 경로는 권한 숨김을 못 받고
//   통합검색·탭 + 에도 안 나온다(실측 4곳 이탈: /attendance · 설정 근태 · 활동 기록 · 공지 앵커).
//   MainLayout 의 표식 구간(nav-registry:workspace|secondary|admin)에서 to="…" 리터럴을 모아 해시·쿼리를 떼고 비교한다.
// ─── brandwrite — 옛 businesses.brand_* 칸은 services/brands.js 만 쓴다 (2026-10-22, docs/NAME_CARD_V2_DESIGN.md 결정 2 · 하드) ───
//   정본은 brands 표이고 옛 칸은 기본 브랜드의 사본(write-through)이다. 다른 곳이 옛 칸을 직접 고치면 사본과 정본이 갈라진다
//   (브랜드 목록엔 A, 사이드바·영수증엔 B). 판정: routes/·services/ 의 `.update(…)` 인자 또는 `updates.brand_*` 대입·raw SQL `SET brand_*` 에
//   brand_name|brand_tagline|brand_logo_url(_en 포함)이 키로 나오면 실패. 만들기(Business.create)는 afterCreate 훅이 기본 브랜드를 그 값으로 만들므로 허용.
function checkBrandWrite() {
  const files = [...walk(`${ROOT}/dev-backend/routes`, ['.js']), ...walk(`${ROOT}/dev-backend/services`, ['.js'])];
  const KEY = /\b(brand_name|brand_name_en|brand_tagline|brand_tagline_en|brand_logo_url)\s*:/;
  const fails = [];
  for (const f of files) {
    const r = rel(f);
    if (r.endsWith('services/brands.js')) continue;
    const src = read(f);
    const lineOf = (i) => src.slice(0, i).split('\n').length;
    const re = /\.update\s*\(/g;
    let m;
    while ((m = re.exec(src))) {
      const snip = extractCallSnippet(src, re.lastIndex - 1);
      if (KEY.test(snip)) fails.push(`${r}:${lineOf(m.index)}: .update(…) 가 옛 브랜드 칸을 쓴다 → services/brands.updateDefaultFromLegacy`);
    }
    const re2 = /\bupdates\.(brand_name|brand_name_en|brand_tagline|brand_tagline_en|brand_logo_url)\s*=(?!=)/g;
    while ((m = re2.exec(src))) fails.push(`${r}:${lineOf(m.index)}: updates.${m[1]} 대입 → services/brands`);
    const re3 = /SET\s+[^;`'"]*\bbrand_(name|tagline|logo_url)\b\s*=/gi;
    while ((m = re3.exec(src))) fails.push(`${r}:${lineOf(m.index)}: SQL SET brand_* → services/brands`);
  }
  report('brandwrite', `옛 브랜드 칸 쓰기는 services/brands.js 한 곳 (하드 게이트 · ${files.length}개 파일)`, fails.length === 0, fails.slice(0, 12));
}

function checkNavRegistry() {
  const layoutPath = `${ROOT}/dev-frontend/src/components/Layout/MainLayout.tsx`;
  const navPath = `${ROOT}/dev-frontend/src/config/navMenus.ts`;
  const layout = read(layoutPath);
  const nav = read(navPath);
  const strip = (x) => String(x).split('#')[0].split('?')[0];
  const tosOf = (block) => new Set([...block.matchAll(/to:\s*'([^']+)'/g)].map((m) => strip(m[1])));
  const wsStart = nav.indexOf('export const WORKSPACE_MENUS');
  const adStart = nav.indexOf('export const ADMIN_MENUS');
  if (wsStart < 0 || adStart < 0) { report('navregistry', '메뉴 표를 찾지 못함', false, [navPath]); return; }
  const wsTos = tosOf(nav.slice(wsStart, adStart));
  const adTos = tosOf(nav.slice(adStart, nav.indexOf('];', adStart)));
  const region = (name) => {
    const a = layout.indexOf(`nav-registry:${name}:start`);
    const b = layout.indexOf(`nav-registry:${name}:end`);
    return (a >= 0 && b > a) ? layout.slice(a, b) : null;
  };
  const fails = [];
  let n = 0;
  for (const [name, allowed] of [['workspace', wsTos], ['secondary', wsTos], ['admin', adTos]]) {
    const body = region(name);
    if (body == null) { fails.push(`MainLayout 표식 nav-registry:${name}:start/end 없음 — 검사 구간을 못 잡으면 거짓 통과다`); continue; }
    const lits = [...body.matchAll(/\bto=(?:"([^"]+)"|\{`([^`$]+)`\})/g)].map((m) => m[1] || m[2]);
    if (!lits.length) fails.push(`${name} 구간에서 to="…" 0건 — 판정 불가(거짓 통과 방지)`);
    for (const l of lits) {
      n += 1;
      if (!allowed.has(strip(l))) fails.push(`${name}: ${l} — config/navMenus 표에 없다(권한 숨김·검색·탭 + 에서 빠진다)`);
    }
  }
  // ② 워크스페이스 사이드바 메뉴는 «무엇을 하는 곳인지» 설명이 ko/en 둘 다 있어야 한다 (2026-12-05 — SidebarNavDesc).
  //    빠지면 그 메뉴만 말풍선이 조용히 안 뜬다(설명 없는 메뉴 = 원래 줄 그대로라 눈에 안 띈다).
  //    대상 = 기본·협업·개인 칸(main·features·personal). 통계·설정 하위 줄은 이름이 곧 뜻이라 제외.
  const keyOfTo = new Map([...nav.slice(wsStart, adStart).matchAll(/key:\s*'([^']+)',\s*to:\s*'([^']+)'[^}]*section:\s*'(main|features|personal)'/g)].map((m) => [m[2], m[1]]));
  const loc = (lang) => { try { return JSON.parse(read(`${ROOT}/dev-frontend/public/locales/${lang}/layout.json`)).nav || {}; } catch { return {}; } };
  const navKo = loc('ko'); const navEn = loc('en');
  const wsBody = region('workspace') || '';
  let d = 0;
  for (const m of wsBody.matchAll(/\bto="([^"]+)"/g)) {
    const key = keyOfTo.get(m[1]);
    if (!key) continue;   // 메뉴 표 밖 경로는 위 ① 이 잡는다
    d += 1;
    for (const [lang, n2] of [['ko', navKo], ['en', navEn]]) {
      if (!n2.desc || !String(n2.desc[key] || '').trim()) fails.push(`${m[1]}: 메뉴 설명 nav.desc.${key} 가 ${lang}/layout.json 에 없다(사이드바 말풍선이 안 뜬다)`);
    }
  }
  if (!d) fails.push('워크스페이스 구간에서 설명 대상 메뉴 0건 — 판정 불가(거짓 통과 방지)');
  report('navregistry', `사이드바 메뉴 경로 ⊂ 메뉴 표 (${n}개 경로) · 메뉴 설명 ko/en (${d}개)`, fails.length === 0, fails);
}

// ═══════════════════════════════════════════════
// deadroute — 호출처 없는 서버 라우트 래칫 (2026-10-08 0-J)
//
//   왜 있는가 — 2026-10-07 감사에서 호출처 0 라우트가 20개 넘게 나왔다(대화 Cue 트리거·승인/거절 두 벌,
//   업무 my-month/backlog, 공정 표 라우터 통째 …). 화면이 사라진 뒤에도 서버 문은 인증만 걸린 채 남아
//   «두 벌 규칙»(살아 있는 쪽과 죽은 쪽이 갈라짐)과 유지보수 혼선을 만든다. 0-J 에서 확실한 것을 지웠고,
//   **새로 생기는 죽은 문**만 막는다(기존은 동결 — 외부 콜백·웹훅·내부 API 는 원래 여기서 호출처가 안 보인다).
//
//   판정(휴리스틱): 라우트 경로의 **고정 조각 중 가장 긴 연속 구간**(예: '/:biz/:id/cue/trigger' → 'cue/trigger')이
//   호출 쪽 코드(프론트 src·public · MCP · scripts · 백엔드 services/scripts · q-note) 어디에도 없으면 «호출처 없음».
//   고정 조각이 없는 경로('/', '/:id')는 잴 수 없어 센하지 않는다. 의도된 외부 전용 문은 라우트 줄에
//   `// deadroute-exempt: <이유>` 를 단다.
// ═══════════════════════════════════════════════
function checkDeadRoute() {
  const routeDir = `${ROOT}/dev-backend/routes`;
  const callerDirs = [
    [`${ROOT}/dev-frontend/src`, ['.ts', '.tsx']],
    [`${ROOT}/dev-frontend/public`, ['.js']],
    [`${ROOT}/dev-backend/mcp`, ['.js']],
    [`${ROOT}/dev-backend/services`, ['.js']],
    [`${ROOT}/dev-backend/scripts`, ['.js']],
    [`${ROOT}/scripts`, ['.js', '.sh']],
    [`${ROOT}/q-note`, ['.py']],
  ];
  let corpus = '';
  for (const [d, exts] of callerDirs) {
    if (!fs.existsSync(d)) continue;
    for (const f of walk(d, exts)) {
      if (f.includes('/node_modules/') || f.includes('/venv/') || f.includes('/.venv/')) continue;
      if (f.endsWith('guard-invariants.js')) continue;
      corpus += '\n' + read(f);
    }
  }
  const current = {};
  const samples = [];
  for (const f of walk(routeDir, ['.js'])) {
    const lines = read(f).split('\n');
    let n = 0;
    lines.forEach((l, i) => {
      const m = l.match(/^\s*router\.(get|post|put|patch|delete)\(\s*'([^']+)'/);
      if (!m) return;
      if (/deadroute-exempt:/.test(l) || (i > 0 && /deadroute-exempt:/.test(lines[i - 1]))) return;
      const parts = m[2].split('/').filter(Boolean);
      // 고정 조각의 연속 구간 — 파라미터(:x)·와일드카드에서 끊는다
      const runs = []; let cur = [];
      for (const p of parts) {
        if (p.startsWith(':') || p.includes('*') || p.includes('(')) { if (cur.length) runs.push(cur); cur = []; } else cur.push(p);
      }
      if (cur.length) runs.push(cur);
      if (!runs.length) return;
      const sig = runs.map((r) => r.join('/')).sort((a, b) => b.length - a.length)[0];
      if (sig.length < 3) return;
      if (corpus.includes(sig)) return;
      n++;
      if (samples.length < 12) samples.push(`${rel(f)}:${i + 1}: ${m[1].toUpperCase()} ${m[2]} (호출처에 '${sig}' 없음)`);
    });
    if (n) current[rel(f)] = n;
  }
  const rt = ratchet('deadroute', current, samples);
  report('deadroute', `호출처 없는 라우트 래칫 (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal})`,
    rt.fails.length === 0, rt.fails.length ? [...rt.fails, ...samples] : (opts.verbose ? samples : []));
}

// ═══════════════════════════════════════════════
// rawstorage — localStorage 를 직접 쓰는 곳 래칫 (2026-11-02 · docs/MULTI_ACCOUNT_DESIGN.md 7절 6, Fable 설계 판정)
//   한 기기에 계정이 여럿이면 «마지막 메일함»·«탭 목록» 같은 사람 뜻의 값이 앞 계정 것으로 남는다.
//   사람 뜻이 있는 새 값은 services/accounts.scopedStorage(`u<id>::` 접두)로 쓴다. 지금 쓰는 곳은 동결.
//   UI 취향처럼 사람과 무관한 값이면 그 줄에 `// storage-ok: <이유>` 를 적는다.
// ═══════════════════════════════════════════════
function checkRawStorage() {
  const files = walk(`${ROOT}/dev-frontend/src`, ['.ts', '.tsx']);
  const current = {}; const samples = [];
  const re = /\blocalStorage\.(getItem|setItem|removeItem)\(/g;
  for (const f of files) {
    const r = rel(f);
    if (/services\/accounts\.ts$/.test(r)) continue;   // 래퍼 자신
    let n = 0;
    read(f).split('\n').forEach((l, i) => {
      const t = l.trim();
      if (t.startsWith('//') || t.startsWith('*') || /storage-ok:/.test(l)) return;
      const k = (l.match(re) || []).length;
      if (k) { n += k; if (samples.length < 12) samples.push(`${r}:${i + 1}`); }
    });
    if (n) current[r] = n;
  }
  const rt = ratchet('rawstorage', current, samples);
  report('rawstorage', `localStorage 직접 사용 래칫 — 사람 뜻 값은 scopedStorage (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal})`,
    rt.fails.length === 0, rt.fails.length ? [...rt.fails, ...samples] : (opts.verbose ? samples : []));
}

// 드라이브 «원본 연결» — 삭제·만들기·공유 설정의 새 길과 'gdrive' 직접 비교 래칫. 규칙·대조군은 scripts/guard-drive-link.js
function checkDriveLink() {
  const { scan, controlOk } = require('./guard-drive-link');
  const files = {};
  for (const d of ['routes', 'services', 'middleware', 'utils']) for (const f of walk(`${ROOT}/dev-backend/${d}`, ['.js'])) files[rel(f).replace(/^dev-backend\//, '')] = read(f);
  const { bad, compare } = scan(files);
  const rt = ratchet('drivelink', compare, []);
  const control = controlOk();
  report('drivelink', `드라이브 원본 연결 — 삭제·만들기 한 길 · 'gdrive' 직접 비교 래칫 (현재 ${rt.curTotal} / 베이스 ${rt.baseTotal} · 대조군 ${control ? 'ok' : '실패'})`,
    bad.length === 0 && rt.fails.length === 0 && control && Object.keys(files).length > 300, [...bad, ...rt.fails]);
}

// 로그인 없이 열리는 화면이 앱 셸 밖으로 판정되는가 (2026-12-29 — /w/ 가 빠져 로그인한 사람에게 빈 화면)
function checkPublicRoutes() {
  const { unjudged } = require('./check-public-routes');
  const r = unjudged();
  const surface = fs.readFileSync(path.join(ROOT, 'dev-frontend/src/utils/publicSurface.ts'), 'utf8');
  const control = unjudged({ surface: surface.replace("'/w/', ", '') }).bad.includes('/w/x');   // 대조군 — 빼면 잡혀야 한다
  report('publicroutes', `공개 화면이 앱 셸에 가로채이지 않음 (${r.total}개 · 대조군 ${control ? 'ok' : '실패'})`, r.bad.length === 0 && r.total >= 40 && control,
    r.bad.map((p) => `App.tsx ${p} → utils/publicSurface.ts 또는 nonAppPath.ts 에 넣는다`));
}

const CATEGORIES = {
  drivelink: checkDriveLink,
  rawstorage: checkRawStorage,
  datefmt: checkDateFmt,
  draft: checkDraft,
  wsscope: checkWsScope,
  mock: checkMock,
  modalradius: checkModalRadius,
  canary: checkCanaryContract,
  drawerwidth: checkDrawerWidth,
  avatarshape: checkAvatarShape,
  listrowtitle: checkListRowTitle,
  capci: checkCapCi,
  savemerge: checkSaveMerge,
  duproute: checkDupRoute,
  workevents: checkWorkEvents,
  cronalive: checkCronAlive,
  platformroom: checkPlatformRoom,
  candidatelist: checkCandidateList,
  modulegate: checkModuleGate,
  convparticipants: checkConvParticipants,
  systemmsg: checkSystemMsg,
  trialplan: checkTrialPlan,
  csv: checkCsv,
  menudefault: checkMenuDefault,
  mailread: checkMailRead,
  platformrole: checkPlatformRole,
  mailviewers: checkMailViewers,
  mailsecret: checkMailSecret,
  richtext: checkRichText,
  leavetypes: checkLeaveTypes,
  navmenu: checkNavMenu,
  i18n: checkI18n,
  parity: checkParity,
  fontpx: checkFontPx,
  iosstack: checkIosStack,
  popuptop: checkPopupTop,
  dropdownclip: checkDropdownClip,
  floatplace: checkFloatPlace,
  enterime: checkEnterIme,
  mailsender: checkMailSender,
  appurl: checkAppUrl,
  tenant: checkTenant,
  pagination: checkPagination,
  notify: checkNotify,
  broadcast: () => { checkBroadcast(); checkBroadcastPayload(); checkProjectRoom(); checkConvBroadcast(); checkPayrollRoom(); checkPayrollSurface(); },
  broadcastactor: checkBroadcastActor,
  finance: checkFinance,
  cuefinance: checkCueFinance,
  cueauth: checkCueAuth,
  costguard: checkCostGuard,
  llmgateway: checkLlmGateway,
  actionlayer: checkActionLayer,
  createlayer: checkCreateLayer,
  cuetools: checkCueTools,
  cueoutput: checkCueOutput,
  mcpreadonly: checkMcpReadonly,
  agentsurface: checkAgentSurface,
  cuehigh: checkCueHigh,
  firstresponse: checkFirstResponse,
  godfile: checkGodfile,
  dataclass: checkDataClass,
  plancopy: checkPlanCopyGuard,
  adcopy: checkAdCopyGuard,
  aiowner: checkAiOwnerGuard,
  sealed: checkSealedGuard,
  mindweather: checkMindWeatherGuard,
  landingtype: checkLandingTypeGuard,
  spalink: checkSpaLink,
  applinks: checkAppLinks,
  panelhandle: checkPanelHandle,
  docfresh: checkDocFresh,
  schemacol: checkSchemaCol,
  routedrift: checkRouteDrift,
  uispec: checkUiSpec,
  vlevelpair: checkVlevelPair,
  csp: checkCsp,
  fileinline: checkFileInline,
  menuname: checkMenuName,
  statuslabel: checkStatusLabel,
  cuename: checkCueName,
  overlaytop: checkOverlayTop,
  phonetop: checkPhoneTop,
  chromeoffset: checkChromeOffset,
  autosave: checkAutoSave,
  autosavekey: checkAutoSaveKey,
  modalportal: checkModalPortal,
  sharedrive: checkSharedDrive,
  rawmarkup: checkRawMarkup,
  statstext: checkStatsText,
  notifylang: checkNotifyLang,
  auditentry: checkAuditEntry,
  auditcover: checkAuditCover,
  adminpredicate: checkAdminPredicate,
  navregistry: checkNavRegistry,
  brandwrite: checkBrandWrite,
  deadroute: checkDeadRoute,
  todayparity: checkTodayParity,
  widgetaction: checkWidgetAction,
  widgetrevoke: checkWidgetRevoke,
  // 계정 보안 — 로그인을 여는/끊는/확인하는 문이 한 곳인가 · 중요한 일 앞에 본인 확인이 걸렸는가 (scripts/guard-account-security.js)
  loginfunnel: () => require('./guard-account-security').loginFunnel({ ROOT, walk, read, rel, report }),
  stepup: () => require('./guard-account-security').stepUp({ ROOT, walk, read, rel, report }),
  publicroutes: checkPublicRoutes,
};

try {
  console.log(`\n${c.bold(c.cyan('═══ PlanQ 불변식 가드 (guard-invariants) ═══'))}`);
  const run = opts.category ? { [opts.category]: CATEGORIES[opts.category] } : CATEGORIES;
  if (opts.category && !CATEGORIES[opts.category]) {
    console.error(c.red(`알 수 없는 카테고리: ${opts.category} (가능: ${Object.keys(CATEGORIES).join(', ')})`));
    process.exit(2);
  }
  for (const fn of Object.values(run)) fn();

  let fail = 0;
  let lastCat = '';
  for (const r of results) {
    if (r.category !== lastCat) { console.log(`\n${c.cyan(c.bold('▶ ' + r.category.toUpperCase()))}`); lastCat = r.category; }
    const mark = r.ok ? c.green('✓') : (r.warnOnly ? c.yellow('⚠') : c.red('✗'));
    console.log(`  ${mark} ${r.name}`);
    const show = opts.verbose ? r.detail : r.detail.slice(0, 8);
    show.forEach((d) => console.log(`      ${r.ok || r.warnOnly ? c.gray(d) : c.red(d)}`));
    if (!opts.verbose && r.detail.length > 8) console.log(c.gray(`      ... 외 ${r.detail.length - 8}건 (--verbose)`));
    if (!r.ok && !r.warnOnly) fail++;
  }

  if (opts.update) {
    fs.writeFileSync(BASELINE_PATH, JSON.stringify(newBaseline, null, 2) + '\n');
    console.log(`\n${c.yellow('베이스라인 갱신됨: ' + rel(BASELINE_PATH))}`);
  }

  console.log('\n' + c.bold('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
  if (fail === 0) console.log(c.green(c.bold(`✓ 불변식 가드 통과 (${results.filter((r) => r.ok).length}/${results.length})`)));
  else console.log(c.red(c.bold(`✗ ${fail}개 카테고리 실패 — 신규 위반을 정리하거나, 의도된 부채 감소면 --update-baseline`)));
  process.exit(fail === 0 ? 0 : 1);
} catch (e) {
  console.error(c.red('guard-invariants 자체 오류: ' + e.message));
  console.error(c.gray(e.stack));
  process.exit(2);
}
