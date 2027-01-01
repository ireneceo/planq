#!/usr/bin/env node
/**
 * PlanQ — Health Check
 *
 * 핵심 기능 + 보안 정책의 영구 자동 검증 스크립트.
 * 매 개발 완료 시 자동 실행, 통과해야 "개발 완료" 처리.
 *
 * 사용법:
 *   node scripts/health-check.js                       # 전체 검증
 *   node scripts/health-check.js --category=auth       # 특정 카테고리만
 *   node scripts/health-check.js --verbose             # 상세 출력
 *   node scripts/health-check.js --quiet               # 통과 숨기고 실패만
 *   node scripts/health-check.js --host=https://dev.planq.kr   # 운영/원격 검증
 *
 * 종료 코드: 0 = 모두 통과, 1 = 하나라도 실패, 2 = 스크립트 자체 오류
 *
 * 카테고리:
 *   infra     — PM2 프로세스 + 두 서비스 health 엔드포인트
 *   auth      — 테스트 계정 로그인(캐시) + 토큰 검증
 *   security  — 익명 차단, 잘못된 토큰 거부
 *   qnote     — Q Note 세션 CRUD + LLM 번역/질문 감지
 *   voice     — 음성 핑거프린트 (GET 상태 + 인증)
 *   external  — Deepgram / OpenAI 외부 의존성 키
 *   frontend  — Frontend Lint (POS 컬러/raw select/react-select)
 *
 * 설계 원칙:
 *  - 빠른 ping 중심. 무거운 업로드(문서 인제스트 등)는 별도 E2E.
 *  - 상태 변경(생성/삭제)은 반드시 롤백(테스트 후 삭제)
 *  - 토큰 캐시(TTL 12분)로 rate limit 회피
 *  - 이전 테스트 결과를 다음 테스트가 재사용(ctx 공유)
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// fetch 감싸기(127.0.0.1 고정·네트워크 재시도·429 한도 창 기다림) — health-money·health-access 와 한 벌.
require('./health-fetch');

// ============================================
// CLI 옵션 파싱
// ============================================
// 카테고리 정본 — `--help` 목록과 `test()` 등록이 이 한 벌을 공유한다.
//   두 벌로 적으면 어긋난다(실사례: calendar·wiki·billing·account 를 추가하고 help 목록만 낡아,
//   동작하는 필터가 문서상 없는 것처럼 보였다). 새 카테고리는 **여기에 먼저** 적을 것 —
//   안 적으면 test() 가 등록 시점에 죽는다(fail-closed).
const CATEGORIES = [
  'infra', 'auth', 'security', 'qnote', 'voice', 'external',
  'frontend', 'wiki', 'billing', 'account', 'calendar', 'realtime', 'dateonly', 'retention', 'secrets',
  'imagegate', 'clientlink', 'money',
  // 0-C~0-F 접근·격리 (docs/FIX_0CDEF_ACCESS_DESIGN.md) — 픽스처는 scripts/health-access.js
  'signauth', 'kbauth', 'folderauth', 'mailscope', 'clientsmenu', 'invite',
  // 2026-10-22 근태 자정 분할 (docs/ATTENDANCE_MIDNIGHT_SPLIT_DESIGN.md)
  'attnmidnight',
  // 2026-10-23 사람 이름 = 워크스페이스 표시명(계정 이름이 응답에 실리면 실패) — 픽스처 health-access.js displayname
  'displayname',
  // 2026-11-18 Drive(파인더) 지우기·고치기 반영 (docs/GDRIVE_FINDER_EDIT_SYNC_DESIGN.md §4.6) — 픽스처 health-drive-sync.js
  'drivesync',
  // 2026-12-07 업무 사건 기록(work_events) 대조 — 원본(이력·업무·후보)에 있는데 사건이 빠진 수 (Phase 2 ①)
  'workevents',
];

const args = process.argv.slice(2);
const opts = {
  category: null,
  verbose: false,
  quiet: false,
  backend: 'http://localhost:3003',
  qnote: 'http://localhost:8000',
};
for (const arg of args) {
  if (arg.startsWith('--category=')) opts.category = arg.split('=')[1];
  else if (arg === '--verbose') opts.verbose = true;
  else if (arg === '--quiet') opts.quiet = true;
  else if (arg.startsWith('--host=')) {
    // --host 는 PlanQ dev-backend 기준. Q Note 도 같은 호스트의 /qnote 프록시가 있다고 가정.
    opts.backend = arg.split('=')[1].replace(/\/$/, '');
    opts.qnote = opts.backend + '/qnote';
  } else if (arg.startsWith('--backend=')) opts.backend = arg.split('=')[1].replace(/\/$/, '');
  else if (arg.startsWith('--qnote=')) opts.qnote = arg.split('=')[1].replace(/\/$/, '');
  else if (arg === '--help' || arg === '-h') {
    console.log(`PlanQ Health Check

사용법:
  node scripts/health-check.js [options]

Options:
  --category=NAME    특정 카테고리만 (${CATEGORIES.join('|')})
  --verbose          응답 본문까지 출력
  --quiet            통과 숨기고 실패만
  --host=URL         단일 호스트 (운영 검증: https://dev.planq.kr)
  --backend=URL      dev-backend URL 오버라이드 (기본 http://localhost:3003)
  --qnote=URL        q-note URL 오버라이드 (기본 http://localhost:8000)
  --help, -h         도움말
`);
    process.exit(0);
  }
}

const BACKEND = opts.backend;
const QNOTE = opts.qnote;

// 전용 테스트 계정 — 매번 같은 계정 재사용
//   보안(점검 amxwq35zo55-4 · 2026-12-21): 아래 고정 비밀번호는 개발 대상에서만 쓴다. 개발 밖 주소(--host/--backend)로
//   돌리면 HEALTH_CHECK_PASSWORD 가 있어야 하고, 그때는 계정을 새로 만들지(register) 않는다.
const DEV_TARGET = (() => {
  try { return ['localhost', '127.0.0.1', 'dev.planq.kr'].includes(new URL(BACKEND).hostname); } catch { return false; }
})();
if (!DEV_TARGET && !process.env.HEALTH_CHECK_PASSWORD) {
  console.error(`[health-check] 개발 밖 주소(${BACKEND})는 HEALTH_CHECK_PASSWORD 가 필요하다 — 고정 시험 비밀번호는 개발 대상에서만 쓴다.`);
  process.exit(2);
}
const TEST_USER = {
  email: 'health-check@planq.kr',
  password: process.env.HEALTH_CHECK_PASSWORD || 'HealthCheck2026!',
  name: 'Health Check Bot',
  business_name: 'Health Check Biz',
};

// 토큰 캐시 (JWT 15분 → 12분만 사용)
const TOKEN_CACHE_PATH = '/tmp/.planq-health-token.json';
const TOKEN_TTL_MS = 12 * 60 * 1000;

// ============================================
// 색상 출력
// ============================================
const c = {
  reset: '\x1b[0m',
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
  gray: (s) => `\x1b[90m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
};

// ============================================
// HTTP 헬퍼
// ============================================
async function http(method, url, { headers = {}, body, expectStatus = 200 } = {}) {
  // Connection: close — 이 파일은 시험 사이에 execSync 로 몇 초씩 막힌다. 그동안 서버가 닫은 keep-alive 소켓을
  //   다음 요청이 다시 집어 «fetch failed»(UND_ERR_SOCKET)가 났다(2026-12-08 Fable 실측 — 서버 결함이 아니다).
  const hdrs = { Connection: 'close', ...headers };
  const init = { method, headers: hdrs };
  if (body !== undefined) {
    hdrs['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(url, init);
  } catch (e) {
    throw new Error(`network: ${e.message} (${method} ${url})`);
  }
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  if (expectStatus != null && res.status !== expectStatus) {
    const snippet = typeof data === 'string' ? data.slice(0, 200) : JSON.stringify(data).slice(0, 200);
    throw new Error(`${method} ${url} → ${res.status} (expected ${expectStatus}): ${snippet}`);
  }
  return data;
}

// ============================================
// 파일 탐색 / 패턴 검색 (Frontend Lint 용)
// ============================================
function walkSrc(dir, exts = ['.tsx', '.ts', '.css']) {
  const out = [];
  function walk(d) {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
        walk(full);
      } else if (exts.some((e) => entry.name.endsWith(e))) {
        out.push(full);
      }
    }
  }
  walk(dir);
  return out;
}

function findPattern(files, pattern, allowList = []) {
  const hits = [];
  for (const f of files) {
    if (allowList.some((a) => f.endsWith(a))) continue;
    const content = fs.readFileSync(f, 'utf-8');
    const lines = content.split('\n');
    lines.forEach((line, i) => {
      // 주석 줄은 코드가 아니다 — 규칙을 **설명하는** 주석("raw <select> 금지" 같은)이
      //   그 규칙 위반으로 잡히면, 주석을 지우게 만들어 오히려 근거를 없앤다.
      //   guard-invariants.js 의 i18n 검사와 같은 제외 규칙(//, /* */, *, JSX {/*).
      const t = line.trim();
      if (t.startsWith('//') || t.startsWith('/*') || t.startsWith('*') || t.startsWith('{/*')) return;
      if (pattern.test(line)) {
        hits.push(`${f.replace('/opt/planq/', '')}:${i + 1}: ${line.trim().slice(0, 100)}`);
      }
    });
  }
  return hits;
}

// ============================================
// PM2 상태 체크
// ============================================
// CLAUDE.md 협업 규칙: planq-dev-backend / planq-qnote 는 lua 의 PM2 에 등록되어 있음.
// irene 의 PM2 만 확인하면 false negative — irene + lua 두 user 의 jlist 를 합쳐서 검사.
function pm2Online(name) {
  const sources = [
    { cmd: 'pm2 jlist' },
    { cmd: 'sudo -n -u lua pm2 jlist' },
  ];
  for (const s of sources) {
    try {
      const out = execSync(s.cmd, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] });
      const list = JSON.parse(out);
      const proc = list.find((p) => p.name === name);
      if (proc && proc.pm2_env.status === 'online') return true;
    } catch {
      // 해당 source 접근 불가 — 다음 source 시도
    }
  }
  return false;
}

// ============================================
// 테스트 등록
// ============================================
const tests = [];
function test(category, name, fn) {
  if (!CATEGORIES.includes(category)) {
    throw new Error(`알 수 없는 카테고리 '${category}' — scripts/health-check.js 의 CATEGORIES 에 먼저 추가할 것`);
  }
  tests.push({ category, name, fn });
}

// 공유 컨텍스트 — 카테고리 간 값 전파 (ctx.token 등)
const ctx = {};

// ============================================
// 사전 준비: 토큰 캐시 → 로그인 → 필요시 등록
// ============================================
async function setup() {
  // 1) 토큰 캐시 확인
  try {
    const cached = JSON.parse(fs.readFileSync(TOKEN_CACHE_PATH, 'utf-8'));
    if (cached.expires_at > Date.now() && cached.token && cached.business_id) {
      ctx.token = cached.token;
      ctx.userId = cached.user_id;
      ctx.businessId = cached.business_id;
      return;
    }
  } catch { /* no cache */ }

  // 2) 로그인 시도
  let loginRes;
  try {
    loginRes = await http('POST', `${BACKEND}/api/auth/login`, {
      body: { email: TEST_USER.email, password: TEST_USER.password },
    });
  } catch (e) {
    if (/→ 401/.test(e.message) && DEV_TARGET) {
      loginRes = await http('POST', `${BACKEND}/api/auth/register`, {
        body: TEST_USER,
        expectStatus: 201,
      });
    } else {
      throw e;
    }
  }

  ctx.token = loginRes.data?.token;
  ctx.userId = loginRes.data?.user?.id;
  ctx.businessId = loginRes.data?.user?.business_id;
  if (!ctx.token || !ctx.businessId) throw new Error('no token or business_id after login');

  // 3-0) 자기 워크스페이스로 돌아온다 (2026-10-16) — 이 계정은 다른 방 시험이 워크스페이스를 더 만들거나 전환해
  //   «지금 워크스페이스» 가 남의 시험용(해지된 «WS검증» 73)으로 바뀌어 있었다. 그러면 구독 비활성·고객 0건으로
  //   secrets 검사 3건이 실패하고, 이 검사를 게이트로 쓰는 배포(deploy-planq.sh)가 코드와 무관하게 멈췄다.
  //   집 = 가입 때 만든 «Health Check Biz»(없으면 가장 먼저 만든 워크스페이스).
  const wss = loginRes.data?.user?.workspaces || [];
  const home = wss.find((w) => w.brand_name === TEST_USER.business_name)
    || wss.slice().sort((a, b) => a.business_id - b.business_id)[0];
  if (home && home.business_id !== ctx.businessId) {
    await http('POST', `${BACKEND}/api/auth/switch-workspace`, {
      headers: { Authorization: `Bearer ${ctx.token}` },
      body: { business_id: home.business_id },
    });
    console.log(`  (health-check 계정을 자기 워크스페이스 ${home.business_id} 로 되돌림 — 직전 ${ctx.businessId})`);
    ctx.businessId = home.business_id;
  }

  // 3) 캐시 저장
  try {
    fs.writeFileSync(
      TOKEN_CACHE_PATH,
      JSON.stringify({
        token: ctx.token,
        user_id: ctx.userId,
        business_id: ctx.businessId,
        expires_at: Date.now() + TOKEN_TTL_MS,
      })
    );
  } catch { /* ignore */ }
}

// ============================================
// 카테고리 1: infra
// ============================================
function defineInfraTests() {
  // PM2 체크는 원격 host 일 때 스킵
  const isLocal = BACKEND.startsWith('http://localhost');

  if (isLocal) {
    test('infra', 'PM2 planq-dev-backend online', () => {
      if (!pm2Online('planq-dev-backend')) throw new Error('process not online');
      return true;
    });
    test('infra', 'PM2 planq-qnote online', () => {
      if (!pm2Online('planq-qnote')) throw new Error('process not online');
      return true;
    });
  }

  test('infra', 'Backend /api/health', async () => {
    const r = await http('GET', `${BACKEND}/api/health`);
    if (r.status !== 'ok') throw new Error(`status=${r.status}`);
    return true;
  });

  // ─── AI 단가표 빠짐 (2026-12-05 Fable 고칠 점 ②) ───
  //   실비 장부·일일 브레이크(dev-backend/services/aiBudget)는 단가표에 없는 모델을 **가장 비싼 단가**로 센다 —
  //   새 모델을 PURPOSES·Q note 에 넣고 표에 안 넣으면 장부가 부풀고 브레이크가 일찍 걸린다. 쓰는 모델이 모두 표에 있는지 본다.
  test('infra', 'AI 단가표 — 쓰는 모델이 모두 llmPricing 에 있다', () => {
    const fs = require('fs');
    const root = path.join(__dirname, '..');
    const { PRICING } = require(path.join(root, 'dev-backend/services/llmPricing.js'));
    const used = new Set();
    const llmSrc = fs.readFileSync(path.join(root, 'dev-backend/services/llm.js'), 'utf8');
    let reads = 0;   // 읽은 자리 수 — 모델 종류는 적어도(2026-12-21 gpt-6-luna 하나로 모음) 자리 수가 줄면 읽는 식이 낡은 것
    for (const m of llmSrc.matchAll(/\bmodel:\s*'([^']+)'/g)) { used.add(m[1]); reads++; }
    const em = llmSrc.match(/EMBED_MODEL\s*=\s*process\.env\.EMBED_MODEL\s*\|\|\s*'([^']+)'/);
    if (!em) throw new Error('llm.js EMBED_MODEL 기본값을 못 읽음 — 이 검사를 고칠 것');
    used.add(em[1]);
    for (const f of ['q-note/services/llm_service.py', 'q-note/services/embedding_service.py']) {
      const src = fs.readFileSync(path.join(root, f), 'utf8');
      // os.getenv('LLM_MODEL', '…') 와 _model_env('LLM_MODEL', '…')(꺼진 모델 이름 거르기, 2026-12-21) 둘 다
      let qn = 0;
      for (const m of src.matchAll(/(?:os\.getenv|_model_env)\('(?:LLM_MODEL(?:_[A-Z_]+)?|EMBED_MODEL)',\s*'([^']+)'\)/g)) { used.add(m[1]); qn++; }
      if (!qn) throw new Error(`${f} 에서 모델 기본값을 못 읽음 — 읽는 식이 낡았다`);
      reads += qn;
    }
    if (reads < 20) throw new Error(`모델 자리를 ${reads}곳밖에 못 읽음 — 읽는 식이 낡았다`);
    const missing = [...used].filter((m) => !Object.prototype.hasOwnProperty.call(PRICING, m));
    if (missing.length) throw new Error(`단가표에 없음: ${missing.join(', ')} — dev-backend/services/llmPricing.js 에 추가`);
    return true;
  });

  test('infra', 'Q Note /health', async () => {
    const r = await http('GET', `${QNOTE}/health`);
    if (r.status !== 'ok') throw new Error(`status=${r.status}`);
    if (!r.deepgram_configured) throw new Error('DEEPGRAM_API_KEY missing');
    if (!r.openai_configured) throw new Error('OPENAI_API_KEY missing');
    return true;
  });

  // ─── PDF 렌더 실호출 (#253 재발 검출) ───
  //
  // #253: 운영에만 헤드리스 Chrome 공유 라이브러리가 없어 pdfService(단일 착지점)가 죽었고
  //   PDF 6개 기능이 동시에 500 이었다. dev 는 라이브러리가 있어 **코드 검증·가드 3축
  //   어디서도 안 잡히는 계열**. 실제로 1바이트 생성해봐야만 잡힌다.
  //
  // 왜 백엔드 HTTP 인가: 운영의 LD_LIBRARY_PATH 는 백엔드 .env 에 있고 dotenv 가
  //   process.env 에 넣어야 puppeteer 의 chrome 자식 프로세스가 상속한다. PDF 를 실제로
  //   서빙하는 프로세스 자신이 렌더해야 진짜 상태를 잰다.
  //
  // 원격(--host) 모드로는 측정 불가 — nginx 가 /api/internal 을 차단하고, 설령 뚫려도
  //   dev 의 INTERNAL_API_KEY ≠ 운영 키라 무의미. 운영 커버는 deploy-planq.sh 가
  //   **운영 호스트 내부에서 자기 키로** 수행한다. 여기서는 조용히 사라지지 않게 명시 출력만.
  if (!isLocal) {
    console.log(c.yellow('  ⊘ PDF 렌더 실호출 — 원격 모드에서는 측정 불가 (deploy-planq.sh 가 운영 내부에서 실측)'));
  } else {
    test('infra', 'PDF 렌더 실호출 (헤드리스 Chrome, %PDF- 매직)', async () => {
      // 키를 못 읽으면 skip 이 아니라 FAIL — 안 잡는 가드는 없는 것보다 나쁘다.
      let key = '';
      try {
        const env = fs.readFileSync('/opt/planq/dev-backend/.env', 'utf-8');
        const m = /^INTERNAL_API_KEY=(.*)$/m.exec(env);
        key = m ? m[1].trim().replace(/^["']|["']$/g, '') : '';
      } catch (e) {
        throw new Error(`.env 읽기 실패 — 거짓 통과 방지 위해 실패 처리: ${e.message}`);
      }
      if (!key) throw new Error('INTERNAL_API_KEY 없음 — 거짓 통과 방지 위해 실패 처리');

      const r = await http('GET', `${BACKEND}/api/internal/health/pdf`, {
        headers: { 'x-internal-api-key': key },
      });
      const d = r.data || {};
      if (!d.magic_ok) throw new Error(`PDF 매직 불일치 (응답: ${JSON.stringify(d).slice(0, 200)})`);
      if (!(d.bytes > 1000)) throw new Error(`PDF 크기 비정상: ${d.bytes} bytes`);
      if (opts.verbose) console.log(c.gray(`      ${d.bytes} bytes, %PDF- OK`));
      return true;
    });
  }
}

// ============================================
// 카테고리 2: auth
// ============================================
// ============================================
// 카테고리: imagegate — 이미지 보안 Stage 2a 관측 (docs/IMAGE_STAGE2_DECISIONS.md §4)
//   ① 게이트가 **켜져 있거나**, 꺼져 있어도 24h 안에 돌아온다(무기한 끈 스위치는 실패)
//   ② 최근 24h 에 **세션 있는 우리 사용자가 신원 없이 막힌** 건 0 — 1건이라도 있으면 켜서 깨진 것이다
//   서버 프로세스 안의 카운터라 내부 키로 서버에 묻는다(PDF 렌더 검사와 같은 방식). 원격 모드는 측정 불가.
// ============================================
function defineImageGateTests() {
  const isLocal = BACKEND.startsWith('http://localhost');   // defineInfraTests 와 같은 판정
  if (!isLocal) {
    console.log(c.yellow('  ⊘ imagegate — 원격 모드에서는 측정 불가 (서버 안 카운터)'));
    return;
  }
  const readKey = () => {
    const env = fs.readFileSync('/opt/planq/dev-backend/.env', 'utf-8');
    const m = /^INTERNAL_API_KEY=(.*)$/m.exec(env);
    const key = m ? m[1].trim().replace(/^["']|["']$/g, '') : '';
    if (!key) throw new Error('INTERNAL_API_KEY 없음 — 거짓 통과 방지 위해 실패 처리');
    return key;
  };
  let stats = null;
  const load = async () => {
    if (stats) return stats;
    const r = await http('GET', `${BACKEND}/api/internal/health/imagegate`, { headers: { 'x-internal-api-key': readKey() } });
    if (!r.data || typeof r.data.gate_on !== 'boolean') throw new Error(`응답 이상: ${JSON.stringify(r.data || r).slice(0, 200)}`);
    stats = r.data;
    return stats;
  };
  test('imagegate', 'L1 게이트가 켜져 있다 (꺼졌다면 24h 안에 돌아온다)', async () => {
    const d = await load();
    if (d.gate_on) return true;
    const until = d.off_until ? new Date(d.off_until).getTime() : Infinity;
    if (until - Date.now() > 24 * 3600 * 1000) throw new Error(`게이트가 ${d.off_until} 까지 꺼져 있다 — 24h 넘게 끈 스위치는 잊힌다`);
    if (opts.verbose) console.log(c.gray(`      꺼짐(${d.off_until} 까지)`));
    return true;
  });
  test('imagegate', '최근 24h 세션 사용자가 신원 없이 막힌 건 0', async () => {
    const d = await load();
    if (d.session_alerts_24h > 0) throw new Error(`${d.session_alerts_24h}건 — 로그 [imageGate:ALERT] 의 referer 로 화면을 찾을 것`);
    if (opts.verbose) console.log(c.gray(`      거부 anon ${d.deny.anon} · expired ${d.deny.expired} · other_user ${d.deny.other_user} (since ${d.since})`));
    return true;
  });
  // 2b 2단계 — L2/L3 계측이 살아 있는가. 막지 않으므로 수치로 실패시키지 않는다(3단계 켜기 판정은 사람이 로그로 한다).
  //   ★ 칸이 없으면 실패 — 계측이 빠진 채 3단계를 켜면 무엇이 깨질지 모른다.
  test('imagegate', 'L2/L3 계측(2b) 이 살아 있다', async () => {
    const d = await load();
    if (!d.l23 || typeof d.l23.would_deny !== 'number') throw new Error('l23 칸 없음 — middleware/imageViewer.js meterL23 확인');
    if (opts.verbose) console.log(c.gray(`      would_deny ${d.l23.would_deny} · ctx_ok ${d.l23.ctx_ok} · ctx_bad ${d.l23.ctx_bad} · 서로 다른 ${d.l23.distinct} (since ${d.l23.since})`));
    return true;
  });
}

function defineAuthTests() {
  test('auth', 'Test user 토큰 확보 (cache or login)', async () => {
    await setup();
    if (!ctx.token) throw new Error('token missing after setup');
    if (opts.verbose) {
      console.log(c.gray(`      user=${ctx.userId} business=${ctx.businessId}`));
    }
    return true;
  });

  test('auth', 'PUT /api/users/:id 언어 저장 (자기 자신)', async () => {
    const r = await http('PUT', `${BACKEND}/api/users/${ctx.userId}`, {
      headers: { Authorization: `Bearer ${ctx.token}` },
      body: { language: 'ko' },
    });
    if (!r.success || r.data?.language !== 'ko') {
      throw new Error(`language save failed: ${JSON.stringify(r).slice(0, 120)}`);
    }
    return true;
  });
}

// ============================================
// 카테고리 3: security
// ============================================
function defineSecurityTests() {
  test('security', '익명 /api/sessions → 401', async () => {
    await http('GET', `${QNOTE}/api/sessions?business_id=${ctx.businessId || 1}`, { expectStatus: 401 });
    return true;
  });

  test('security', '잘못된 토큰 /api/sessions → 401', async () => {
    await http('GET', `${QNOTE}/api/sessions?business_id=${ctx.businessId || 1}`, {
      headers: { Authorization: 'Bearer invalid.token.here' },
      expectStatus: 401,
    });
    return true;
  });

  test('security', '익명 /api/llm/translate → 401', async () => {
    await http('POST', `${QNOTE}/api/llm/translate`, {
      body: { text: 'test' },
      expectStatus: 401,
    });
    return true;
  });

  test('security', '익명 /api/voice-fingerprint → 401', async () => {
    await http('GET', `${QNOTE}/api/voice-fingerprint`, { expectStatus: 401 });
    return true;
  });

  test('security', '사용자 ID 파라미터 IDOR → 403', async () => {
    // 다른 user id (자기 자신 +1) 에 언어 저장 시도
    const r = await http('PUT', `${BACKEND}/api/users/${(ctx.userId || 1) + 999}`, {
      headers: { Authorization: `Bearer ${ctx.token}` },
      body: { language: 'en' },
      expectStatus: 403,
    });
    if (r.success !== false) throw new Error('expected failure envelope');
    return true;
  });

  // Q sale — 고객(client)·비소속에게는 **존재 자체가 없어야** 한다 (docs/Q_SALE_DESIGN.md §4.5)
  test('security', '익명 /api/sale → 401', async () => {
    await http('GET', `${BACKEND}/api/sale/${ctx.businessId || 1}/clients`, { expectStatus: 401 });
    return true;
  });

  test('security', '비소속 워크스페이스 /api/sale → 403', async () => {
    const r = await http('GET', `${BACKEND}/api/sale/99999999/clients`, {
      headers: { Authorization: `Bearer ${ctx.token}` },
      expectStatus: 403,
    });
    if (r.success !== false) throw new Error('expected failure envelope');
    return true;
  });
}

// ============================================
// 카테고리 4: qnote (세션 CRUD + LLM)
// ============================================
function defineQnoteTests() {
  const auth = () => ({ Authorization: `Bearer ${ctx.token}` });

  test('qnote', 'Session 생성 (POST /api/sessions)', async () => {
    const r = await http('POST', `${QNOTE}/api/sessions`, {
      headers: auth(),
      body: { business_id: ctx.businessId, title: 'health-check', meeting_languages: ['ko'] },
    });
    if (!r.success || !r.data?.id) throw new Error('no session id');
    ctx.sessionId = r.data.id;
    if (r.data.language !== 'ko') throw new Error(`single-language resolve 실패: language=${r.data.language}`);
    return true;
  });

  test('qnote', 'Session 생성 (multi 언어)', async () => {
    const r = await http('POST', `${QNOTE}/api/sessions`, {
      headers: auth(),
      body: { business_id: ctx.businessId, title: 'health-check-multi', meeting_languages: ['ko', 'en'] },
    });
    if (r.data.language !== 'multi') {
      throw new Error(`multi resolve 실패: language=${r.data.language}`);
    }
    // 바로 삭제
    await http('DELETE', `${QNOTE}/api/sessions/${r.data.id}`, { headers: auth() });
    return true;
  });

  test('qnote', 'Session 목록 (GET /api/sessions)', async () => {
    const r = await http('GET', `${QNOTE}/api/sessions?business_id=${ctx.businessId}`, {
      headers: auth(),
    });
    if (!Array.isArray(r.data)) throw new Error('not array');
    return true;
  });

  test('qnote', 'Session 상세 + utterances + speakers + documents', async () => {
    const r = await http('GET', `${QNOTE}/api/sessions/${ctx.sessionId}`, { headers: auth() });
    if (r.data.id !== ctx.sessionId) throw new Error('id mismatch');
    if (!Array.isArray(r.data.utterances)) throw new Error('no utterances array');
    if (!Array.isArray(r.data.speakers)) throw new Error('no speakers array');
    if (!Array.isArray(r.data.documents)) throw new Error('no documents array');
    // deprecated urls 필드는 응답에서 제거됐어야 함
    if (r.data.urls !== undefined) throw new Error('deprecated "urls" field still in response');
    return true;
  });

  test('qnote', 'Session 수정 (PUT /api/sessions/:id)', async () => {
    const r = await http('PUT', `${QNOTE}/api/sessions/${ctx.sessionId}`, {
      headers: auth(),
      body: { title: 'health-check-updated' },
    });
    if (r.data.title !== 'health-check-updated') throw new Error('title not updated');
    return true;
  });

  test('qnote', 'Session 삭제 + 404 확인', async () => {
    await http('DELETE', `${QNOTE}/api/sessions/${ctx.sessionId}`, { headers: auth() });
    await http('GET', `${QNOTE}/api/sessions/${ctx.sessionId}`, {
      headers: auth(),
      expectStatus: 404,
    });
    return true;
  });

  // LLM
  test('qnote', 'LLM 번역 (영→한) + 질문 감지', async () => {
    const r = await http('POST', `${QNOTE}/api/llm/translate`, {
      headers: auth(),
      body: { text: 'What is the deadline for the report?' },
    });
    if (!r.success || !r.data.translation) throw new Error('no translation');
    if (r.data.is_question !== true) throw new Error(`is_question=${r.data.is_question}`);
    if (opts.verbose) console.log(c.gray(`      translation: ${r.data.translation}`));
    return true;
  });

  test('qnote', 'LLM 번역 (한→영) + 평서문 + formatted_original', async () => {
    const r = await http('POST', `${QNOTE}/api/llm/translate`, {
      headers: auth(),
      body: { text: '오늘 회의는 30분 만에 끝났습니다.' },
    });
    if (!r.success || !r.data.translation) throw new Error('no translation');
    if (r.data.is_question !== false) throw new Error(`is_question=${r.data.is_question}`);
    // formatted_original 필드가 응답에 있어야 함 (한국어 띄어쓰기 교정)
    if (r.data.formatted_original === undefined) {
      throw new Error('formatted_original 필드 누락');
    }
    if (opts.verbose) {
      console.log(c.gray(`      translation: ${r.data.translation}`));
      console.log(c.gray(`      formatted:   ${r.data.formatted_original}`));
    }
    return true;
  });
}

// ============================================
// 카테고리 5: voice (음성 핑거프린트)
// ============================================
function defineVoiceTests() {
  const auth = () => ({ Authorization: `Bearer ${ctx.token}` });

  test('voice', '핑거프린트 상태 조회 (GET /api/voice-fingerprint)', async () => {
    const r = await http('GET', `${QNOTE}/api/voice-fingerprint`, { headers: auth() });
    if (!r.success) throw new Error('not success');
    if (typeof r.data.registered !== 'boolean') throw new Error('registered 필드 누락');
    if (!Array.isArray(r.data.languages)) throw new Error('languages 배열 누락 (다국어 스키마 확인)');
    return true;
  });

  test('voice', '알 수 없는 language 삭제 → 404', async () => {
    await http('DELETE', `${QNOTE}/api/voice-fingerprint/xx`, {
      headers: auth(),
      expectStatus: 404,
    });
    return true;
  });

  test('voice', '잘못된 language 코드 (숫자) → 400', async () => {
    await http('DELETE', `${QNOTE}/api/voice-fingerprint/123`, {
      headers: auth(),
      expectStatus: 400,
    });
    return true;
  });
}

// ============================================
// 카테고리 6: external
// ============================================
function defineExternalTests() {
  // 원격 host 일 때는 q-note .env 읽을 수 없으므로 skip
  const isLocal = BACKEND.startsWith('http://localhost');
  if (!isLocal) return;

  test('external', 'Deepgram API 키 유효성', async () => {
    const key = fs.readFileSync('/opt/planq/q-note/.env', 'utf-8')
      .match(/DEEPGRAM_API_KEY=(\S+)/)?.[1];
    if (!key) throw new Error('key not in .env');
    const res = await fetch('https://api.deepgram.com/v1/projects', {
      headers: { Authorization: `Token ${key}` },
    });
    if (res.status !== 200) throw new Error(`Deepgram returned ${res.status}`);
    return true;
  });

  // 사이클 N+12 — PushLog 실패율 모니터링.
  // 박제: feedback_external_dispatch_validation.md (push/email/sms 같은 외부 발송은 검증 시점에
  // 직접 발송 흐름 + 실패 누적 같이 확인)
  test('external', 'PushLog 24h 실패율 < 50%', async () => {
    // health-check 가 /opt/planq 에서 실행되어 모듈 lookup path 가 backend node_modules 가 아니어서
    // 자식 process 로 dev-backend cwd 에서 직접 count 만 수행 (sequelize/Op 모두 거기 있음).
    const { spawnSync } = require('child_process');
    const r = spawnSync('node', ['-e', `
      const { PushLog } = require('./models');
      const { Op } = require('sequelize');
      (async () => {
        const since = new Date(Date.now() - 24*60*60*1000);
        const total = await PushLog.count({ where: { created_at: { [Op.gte]: since } } });
        const failed = await PushLog.count({ where: { created_at: { [Op.gte]: since }, status: 'failed' } });
        process.stdout.write(JSON.stringify({ total, failed }));
        process.exit(0);
      })().catch(e => { process.stderr.write(e.message); process.exit(1); });
    `], { cwd: '/opt/planq/dev-backend', encoding: 'utf-8', timeout: 10000 });
    if (r.status !== 0) throw new Error('child process failed: ' + (r.stderr || 'unknown'));
    // dotenvx 같은 헬퍼가 stdout 에 정보 메시지 prefix 할 수 있어 JSON 블록만 추출
    const match = String(r.stdout || '').match(/\{[^{}]*"total"\s*:\s*\d+[^{}]*\}/);
    if (!match) throw new Error('parse failed: ' + (r.stdout || '').slice(0, 100));
    const { total, failed } = JSON.parse(match[0]);
    if (total === 0) return true; // 24h 발송 0건 — 검증 의미 없음, 통과
    const rate = (failed / total) * 100;
    if (rate >= 50) {
      throw new Error(`24h push 실패율 ${rate.toFixed(1)}% (${failed}/${total}) — subscription/VAPID 점검 필요`);
    }
    return true;
  });

  // 메신저(카카오톡·WhatsApp) 알림 24h 실패율 — 템플릿 반려·키 만료는 «보낸 줄 알았는데 0통» 으로 조용히 죽는다
  //   (설계 docs/messenger-integration/STEP1_OUTBOUND_NOTIFY_DESIGN.md §11 비차단 10). 발송 10건 미만은 판정 안 함.
  test('external', 'messenger_logs 24h 실패율 < 30% (업무 알림·결제·체험 안내)', async () => {
    const { spawnSync } = require('child_process');
    const r = spawnSync('node', ['-e', `
      const { MessengerLog } = require('./models');
      const { Op } = require('sequelize');
      (async () => {
        const w = { created_at: { [Op.gte]: new Date(Date.now() - 86400000) }, kind: { [Op.in]: ['alert', 'account'] } };
        const total = await MessengerLog.count({ where: { ...w, status: { [Op.in]: ['sent', 'failed'] } } });
        const failed = await MessengerLog.count({ where: { ...w, status: 'failed' } });
        process.stdout.write(JSON.stringify({ total, failed }));
        process.exit(0);
      })().catch(e => { process.stderr.write(e.message); process.exit(1); });
    `], { cwd: '/opt/planq/dev-backend', encoding: 'utf-8', timeout: 10000 });
    if (r.status !== 0) throw new Error('child process failed: ' + (r.stderr || 'unknown'));
    const match = String(r.stdout || '').match(/\{[^{}]*"total"\s*:\s*\d+[^{}]*\}/);
    if (!match) throw new Error('parse failed: ' + (r.stdout || '').slice(0, 100));
    const { total, failed } = JSON.parse(match[0]);
    if (total < 10) return true;
    const rate = (failed / total) * 100;
    if (rate >= 30) throw new Error(`24h 메신저 실패율 ${rate.toFixed(1)}% (${failed}/${total}) — 템플릿 심사·키·딜러 잔액 점검`);
    return true;
  });

  // 결제·체험 안내 — 잡은 뒤 프로세스가 죽으면 줄이 skipped/in_flight 로 남는다(이중 발송은 없고 1건 미발송). 10분 넘은 것이 0 인가(Fable v3 비차단 3)
  test('external', 'messenger_logs 잡은 채 멈춘 결제·체험 안내 0건 (in_flight 10분 초과)', async () => {
    const { spawnSync } = require('child_process');
    const r = spawnSync('node', ['-e', `
      const { MessengerLog } = require('./models');
      const { Op } = require('sequelize');
      (async () => {
        const n = await MessengerLog.count({ where: { kind: 'account', status: 'skipped', skip_reason: 'in_flight', updated_at: { [Op.lt]: new Date(Date.now() - 600000) } } });
        process.stdout.write(JSON.stringify({ stuck: n }));
        process.exit(0);
      })().catch(e => { process.stderr.write(e.message); process.exit(1); });
    `], { cwd: '/opt/planq/dev-backend', encoding: 'utf-8', timeout: 10000 });
    if (r.status !== 0) throw new Error('child process failed: ' + (r.stderr || 'unknown'));
    const m = String(r.stdout || '').match(/\{"stuck":(\d+)\}/);
    if (!m) throw new Error('parse failed: ' + (r.stdout || '').slice(0, 100));
    if (Number(m[1]) > 0) throw new Error(`잡은 채 멈춘 안내 ${m[1]}건 — 그 사이 백엔드가 죽었는지 확인`);
    return true;
  });

  // 메신저 알림 크레딧 — Σ원장(칸별) = 잔액(칸별) · 음수 잔액 0 (docs/messenger-integration/STEP1_CREDITS_DESIGN.md §3-4)
  //   양성 대조: 잔액 행 하나를 원장 없이 +1 하면 이 검사가 그 워크스페이스를 잡는다(2026-12-19 확인).
  test('external', '메신저 크레딧 Σ원장 = 잔액 · 음수 0', async () => {
    const { spawnSync } = require('child_process');
    const r = spawnSync('node', ['-e', `
      const { sequelize } = require('./config/database');
      (async () => {
        const [rows] = await sequelize.query(\`
          SELECT b.business_id, b.included_remaining, b.paid_remaining,
                 COALESCE(SUM(CASE WHEN l.bucket='included' THEN l.delta END),0) AS li,
                 COALESCE(SUM(CASE WHEN l.bucket='paid' THEN l.delta END),0) AS lp
          FROM messenger_credit_balances b LEFT JOIN messenger_credit_ledger l ON l.business_id = b.business_id
          GROUP BY b.business_id, b.included_remaining, b.paid_remaining\`);
        const bad = rows.filter((x) => Number(x.li) !== x.included_remaining || Number(x.lp) !== x.paid_remaining || x.included_remaining < 0 || x.paid_remaining < 0).map((x) => x.business_id);
        process.stdout.write(JSON.stringify({ n: rows.length, bad }));
        process.exit(0);
      })().catch(e => { process.stderr.write(e.message); process.exit(1); });
    `], { cwd: '/opt/planq/dev-backend', encoding: 'utf-8', timeout: 10000 });
    if (r.status !== 0) throw new Error('child process failed: ' + (r.stderr || 'unknown'));
    const m = String(r.stdout || '').match(/\{"n":\d+,"bad":\[[^\]]*\]\}/);
    if (!m) throw new Error('parse failed: ' + (r.stdout || '').slice(0, 100));
    const j = JSON.parse(m[0]);
    if (j.bad.length) throw new Error(`원장과 잔액이 다른 워크스페이스 ${j.bad.join(',')} — services/messenger/credits.js 밖에서 잔액을 바꿨는지`);
    return true;
  });

  // 알림 크레딧 충전(S2) — 결제 상태 ↔ 원장 짝. paid/refunded 크레딧 결제 = 원장 purchase 정확히 1줄 ·
  //   pending/canceled = 0줄(입금 확인 전 적립 금지) · refunded = refund 0~1줄(안 쓴 몫이 0이면 줄이 없다) · paid = refund 0줄.
  test('external', '알림 크레딧 충전 결제 ↔ 원장 짝(적립 1회 · 대기 0)', async () => {
    const { spawnSync } = require('child_process');
    const r = spawnSync('node', ['-e', `
      const { sequelize } = require('./config/database');
      (async () => {
        const [rows] = await sequelize.query(\`
          SELECT p.id, p.status,
            (SELECT COUNT(*) FROM messenger_credit_ledger l WHERE l.business_id = p.business_id AND l.reason='purchase' AND l.ref_type='payment' AND l.ref_id = CAST(p.id AS CHAR)) AS np,
            (SELECT COUNT(*) FROM messenger_credit_ledger l WHERE l.business_id = p.business_id AND l.reason='refund' AND l.ref_type='payment' AND l.ref_id = CAST(p.id AS CHAR)) AS nr
          FROM payments p WHERE p.kind = 'credit'\`);
        const bad = rows.filter((x) => {
          const np = Number(x.np); const nr = Number(x.nr);
          if (x.status === 'paid') return np !== 1 || nr !== 0;
          if (x.status === 'refunded') return np !== 1 || nr > 1;
          return np !== 0 || nr !== 0;
        }).map((x) => x.id + ':' + x.status);
        process.stdout.write(JSON.stringify({ n: rows.length, bad }));
        process.exit(0);
      })().catch(e => { process.stderr.write(e.message); process.exit(1); });
    `], { cwd: '/opt/planq/dev-backend', encoding: 'utf-8', timeout: 10000 });
    if (r.status !== 0) throw new Error('child process failed: ' + (r.stderr || 'unknown'));
    const m = String(r.stdout || '').match(/\{"n":\d+,"bad":\[[^\]]*\]\}/);
    if (!m) throw new Error('parse failed: ' + (r.stdout || '').slice(0, 100));
    const j = JSON.parse(m[0]);
    if (j.bad.length) throw new Error(`결제 상태와 원장이 어긋난 충전 결제 ${j.bad.join(',')} — 적립은 creditPurchase.markCreditPaid 한 곳`);
    return true;
  });

  // 메일 "우리 주소" 커버리지 — buildOwnEmailSet 이 현실의 도착 주소를 덮고 있는가.
  //   집합이 현실보다 작으면 isAddressedToUs 가 거짓이 되어 **명백한 요청이 확인 권장으로 강등된다**
  //   (#221 → 재발). 그때 유출된 이유는 "ownEmails ⊇ 실제 도착 주소" 불변식이 검증 항목에
  //   없었기 때문이다. 여기서 그 불변식을 상시 감시한다.
  //   기준: 최근 90일 inbound 의 To 주소 중 10건 이상 도착했는데 ownEmails 에 없는 주소가 있으면 실패.
  //   (별칭 등록으로 해소한다 — 관측 주소를 자동 등록하지는 않는다. BCC 대량발송이 집합을 오염시킨다.)
  test('external', '메일 ownEmails 가 실제 도착 주소를 덮는가', async () => {
    const { spawnSync } = require('child_process');
    const r = spawnSync('node', ['-e', `
      const { EmailMessage, EmailAccount } = require('./models');
      const { Op } = require('sequelize');
      const { buildOwnAddressMatcher } = require('./services/emailTriage');
      (async () => {
        const since = new Date(Date.now() - 90*24*60*60*1000);
        const bizIds = [...new Set((await EmailAccount.findAll({ attributes: ['business_id'] })).map(a => a.business_id))];
        const gaps = [];
        for (const bizId of bizIds) {
          // 판정은 수신 인식과 **같은 매처**로 한다 — 정확 주소만 보면 도메인 규칙으로 커버된
          //   주소가 영구 결손으로 잡혀 ACK_GAPS 가 비대해지고 #221 감시가 무뎌진다.
          const m = await buildOwnAddressMatcher(bizId);
          const own = {
            has: (e) => {
              if (m.emails.some((x) => String(x).toLowerCase() === e)) return true;
              const at = e.lastIndexOf('@');
              return at > 0 && m.domains.includes(e.slice(at + 1));
            },
          };
          const msgs = await EmailMessage.findAll({
            where: { business_id: bizId, direction: 'inbound', sent_at: { [Op.gte]: since } },
            attributes: ['to_emails', 'cc_emails'],
          });
          const counts = new Map();
          const norm = (x) => String((x && x.email) || x || '').toLowerCase().trim();
          for (const m of msgs) {
            const list = Array.isArray(m.to_emails) ? m.to_emails : [];
            const cc = Array.isArray(m.cc_emails) ? m.cc_emails : [];
            // 받는 사람(To·Cc)에 우리 주소가 이미 있으면 이 메일은 «우리에게 온 것» 으로 인식된다
            //   (#221 강등 안 일어남) — 함께 받은 남의 주소(가족·학교 계정 등)는 결손이 아니다.
            //   2026-11-18 실측: 개인 학교 메일 + 우리 주소 공동 수신 10건이 «별칭 등록 필요» 로 잡혀 배포 중단.
            if ([...list, ...cc].some((x) => own.has(norm(x)))) continue;
            // 한 메일의 같은 주소는 1회만 센다
            const seen = new Set();
            for (const x of list) {
              const e = norm(x);
              if (!e || seen.has(e)) continue;
              seen.add(e);
              counts.set(e, (counts.get(e) || 0) + 1);
            }
          }
          for (const [e, n] of counts) {
            if (n >= 10 && !own.has(e)) gaps.push({ bizId, email: e, n });
          }
        }
        gaps.sort((a, b) => b.n - a.n);
        process.stdout.write('@@' + JSON.stringify({ gaps: gaps.slice(0, 10) }));
        process.exit(0);
      })().catch(e => { process.stderr.write(e.message); process.exit(1); });
    `], { cwd: '/opt/planq/dev-backend', encoding: 'utf-8', timeout: 30000 });
    if (r.status !== 0) throw new Error('child process failed: ' + (r.stderr || 'unknown'));
    const match = String(r.stdout || '').match(/@@(\{.*\})/s);
    if (!match) throw new Error('parse failed: ' + (r.stdout || '').slice(0, 200));
    const { gaps } = JSON.parse(match[1]);
    // 인지된 결손 — 실행자가 해소할 수 없는 것만 여기 둔다. 목록에 없는 결손은 그대로 FAIL 이라
    //   #221 재발 신호는 계속 하드하게 잡힌다. 키에 bizId 를 포함해야 같은 주소의 **다른 워크스페이스**
    //   신규 결손이 가려지지 않는다.
    //   규율: 별칭을 등록하면 여기서 항목을 지운다(래칫 조임). "우리 주소가 아니다" 로 결론나면
    //         사유를 '기각' 으로 바꿔 영구 존치한다 — 그래야 올바른 결정에도 green 경로가 있다.
    //   (2026-08-19 도메인 규칙 도입으로 biz3 4건은 실제로 해소돼 목록을 비웠다 — 래칫 조임.
    //    개인 계정이라 별칭을 못 붙이던 결손이, 워크스페이스 도메인 등록으로 개인 계정을
    //    건드리지 않고 풀렸다.)
    const ACK_GAPS = {};
    const fresh = gaps.filter(g => !ACK_GAPS[`${g.bizId}:${g.email}`]);
    if (fresh.length > 0) {
      const desc = fresh.map(g => `${g.email}(${g.n}건/biz${g.bizId})`).join(', ');
      throw new Error(`90일간 10건 이상 도착했는데 "우리 주소" 에 없는 주소: ${desc} — 별칭 등록 필요`);
    }
    const acked = gaps.filter(g => ACK_GAPS[`${g.bizId}:${g.email}`]);
    if (acked.length > 0) {
      console.log(`      ⚠ 인지된 결손 ${acked.length}건 (통과): ` +
        acked.map(g => `${g.email}/biz${g.bizId} — ${ACK_GAPS[`${g.bizId}:${g.email}`]}`).join(' · '));
    }
    return true;
  });

  // business_members.role ENUM 에 'admin' 유지 검사 — sync-database 가 모델보다 뒤처지면
  // admin 이 다시 벗겨져 "관리자로" 승격 라우트가 500 나던 회귀(2026-07-10 근본수정) 재발 감시.
  test('external', "business_members.role ENUM 에 'admin' 유지", async () => {
    const { spawnSync } = require('child_process');
    const r = spawnSync('node', ['-e', `
      const { sequelize } = require('./config/database');
      (async () => {
        const [rows] = await sequelize.query("SHOW COLUMNS FROM business_members LIKE 'role'");
        process.stdout.write(JSON.stringify({ type: rows[0] ? rows[0].Type : '' }));
        process.exit(0);
      })().catch(e => { process.stderr.write(e.message); process.exit(1); });
    `], { cwd: '/opt/planq/dev-backend', encoding: 'utf-8', timeout: 10000 });
    if (r.status !== 0) throw new Error('child process failed: ' + (r.stderr || 'unknown'));
    const match = String(r.stdout || '').match(/\{[^{}]*"type"[^{}]*\}/);
    if (!match) throw new Error('parse failed: ' + (r.stdout || '').slice(0, 100));
    const { type } = JSON.parse(match[0]);
    if (!/'admin'/.test(type)) {
      throw new Error(`role ENUM 에 'admin' 없음 (${type}) — sync-database 가 벗김. 모델 ENUM 순서·수동 ALTER 점검`);
    }
    return true;
  });
}

// ============================================
// 카테고리 7: frontend (정적 린트)
// ============================================
// Q Bill 결제 원장(invoice_payments) ↔ paid 상태 정합. QBILL_PAYMENT_LEDGER_FIX D6.
//   원장은 stats.js 매출의 유일한 원천 — write 를 잊으면 매출이 조용히 0 이 된다(이번 결함).
//   불변식: paid 회차 1건 = payment 1건, paid 단일 invoice = payment 1건.
//   canceled invoice 는 예외(취소 전 paid 회차가 unmark 없이 남아 있을 수 있음 — R3).
function defineBillingLedgerTests() {
  const isLocal = BACKEND.startsWith('http://localhost');
  if (!isLocal) return;

  test('billing', '결제 대기 유예 중에는 쓸 수 있고, 유예가 끝나면 잠긴다 (planActive 상태표)', async () => {
    // 2026-10-07 — 유예 7일 내내 전부 잠기던 결함. 양·음성 대조군을 같이 잰다(한쪽만 보면 «다 열기» 도 통과한다).
    const { subscriptionState: f } = require('/opt/planq/dev-backend/services/planActive');
    const now = new Date('2026-10-07T00:00:00Z');
    const fut = '2026-10-13T00:00:00Z', past = '2026-10-01T00:00:00Z';
    const cases = [
      ['체험 유예(past_due·유예 남음)', { plan: 'basic', status: 'past_due', graceEndsAt: fut }, true],
      ['유료 만료 유예(past_due)', { plan: 'pro', status: 'past_due', planExpiresAt: past, graceEndsAt: fut }, true],
      ['유예 지남(past_due)', { plan: 'basic', status: 'past_due', graceEndsAt: past }, false],
      ['해지(canceled)', { plan: 'basic', status: 'canceled', graceEndsAt: fut }, false],
      ['체험 중(trialing)', { plan: 'basic', status: 'trialing' }, true],
      ['유예 없는 past_due', { plan: 'basic', status: 'past_due' }, false],
    ];
    const bad = cases.filter(([, a, want]) => f({ ...a, now }).active !== want).map(([n]) => n);
    if (bad.length) throw new Error('상태표 불일치: ' + bad.join(', '));
    return true;
  });

  test('billing', 'invoice_payments 원장이 paid 상태와 일치 (매출 0 회귀 가드)', async () => {
    const { execSync } = require('child_process');
    const out = execSync(
      `node -e "require('dotenv').config();const{Sequelize}=require('sequelize');`
      + `const s=new Sequelize(process.env.DB_NAME,process.env.DB_USER,process.env.DB_PASSWORD,`
      + `{host:process.env.DB_HOST,dialect:'mysql',logging:false});(async()=>{`
      // paid 회차인데 payment 없는 것 (canceled 부모 제외 안 함 — paid 회차는 무조건 payment 필요)
      + `const [a]=await s.query(\\\"SELECT ii.id FROM invoice_installments ii `
      + `LEFT JOIN invoice_payments ip ON ip.installment_id=ii.id `
      + `WHERE ii.status='paid' AND ip.id IS NULL\\\");`
      // paid 단일 invoice(single)인데 payment 없는 것
      + `const [b]=await s.query(\\\"SELECT i.id FROM invoices i `
      + `LEFT JOIN invoice_payments ip ON ip.invoice_id=i.id AND ip.installment_id IS NULL `
      + `WHERE i.installment_mode='single' AND i.status='paid' AND ip.id IS NULL\\\");`
      // payment 있는데 회차가 paid 아님 (유령 원장 — canceled/unmark 후 남은 것)
      + `const [c]=await s.query(\\\"SELECT ip.id FROM invoice_payments ip `
      + `JOIN invoice_installments ii ON ii.id=ip.installment_id WHERE ii.status<>'paid'\\\");`
      // 단일 유령 원장 — installment_id NULL payment 인데 invoice 가 paid 아님(paid→sent 되돌림 후 잔존)
      + `const [d]=await s.query(\\\"SELECT ip.id FROM invoice_payments ip `
      + `JOIN invoices i ON i.id=ip.invoice_id WHERE ip.installment_id IS NULL AND i.status<>'paid'\\\");`
      // paid 엔티티당 payment >1 (이중계상). 단일=invoice_id 그룹(installment NULL), 회차=installment_id 그룹.
      + `const [e]=await s.query(\\\"SELECT invoice_id FROM invoice_payments WHERE installment_id IS NULL GROUP BY invoice_id HAVING COUNT(*)>1\\\");`
      + `const [f]=await s.query(\\\"SELECT installment_id FROM invoice_payments WHERE installment_id IS NOT NULL GROUP BY installment_id HAVING COUNT(*)>1\\\");`
      + `console.log('@@'+JSON.stringify({instNoPay:a.map(x=>x.id),singleNoPay:b.map(x=>x.id),ghostPay:c.map(x=>x.id),singleGhost:d.map(x=>x.id),dupSingle:e.map(x=>x.invoice_id),dupInst:f.map(x=>x.installment_id)}));`
      + `await s.close();})();"`,
      { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 20000 });
    const line = out.split('\n').find((l) => l.startsWith('@@'));
    if (!line) throw new Error('원장 정합 조회 실패 — 거짓 통과 방지 위해 중단');
    const r = JSON.parse(line.slice(2));
    const problems = [];
    if (r.instNoPay.length) problems.push(`paid 회차인데 payment 없음: ${r.instNoPay.join(',')}`);
    if (r.singleNoPay.length) problems.push(`paid 단일 invoice 인데 payment 없음: ${r.singleNoPay.join(',')}`);
    if (r.ghostPay.length) problems.push(`payment 있는데 회차 paid 아님: ${r.ghostPay.join(',')}`);
    if (r.singleGhost.length) problems.push(`단일 유령 payment(invoice paid 아님): ${r.singleGhost.join(',')}`);
    if (r.dupSingle.length) problems.push(`단일 invoice 이중 payment: ${r.dupSingle.join(',')}`);
    if (r.dupInst.length) problems.push(`회차 이중 payment: ${r.dupInst.join(',')}`);
    if (problems.length) throw new Error(problems.join(' / '));
    return true;
  });
}

// 고객 계정 ↔ 프로젝트 연결 정합 (2026-10-06 — «최정우 고객 화면에 채팅 리스트가 안 떠»).
//   고객이 볼 프로젝트는 project_clients.contact_user_id = 나 로 판정한다. 계정이 붙은 활성 고객인데 그 값이
//   빈 연결 행이 있으면 그 프로젝트와 채팅방이 고객 화면에서 통째로 사라진다. 고객이 member 로 들어간
//   참여자 행은 내부 메시지 알림 제외(role==='client')를 빠져나간다. 둘 다 0 이어야 한다.
function defineClientLinkTests() {
  const isLocal = BACKEND.startsWith('http://localhost');
  if (!isLocal) return;
  test('clientlink', '계정 고객의 프로젝트 연결·채팅 참여 역할이 맞다', async () => {
    const { execSync } = require('child_process');
    // 쿼리 정본은 dev-backend/scripts/lib/clientLinkChecks.js 하나다(백필 스크립트와 같은 것).
    const out = execSync('node scripts/lib/clientLinkChecks.js', { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 30000 });
    const line = out.split('\n').find((l) => l.startsWith('@@'));
    if (!line) throw new Error('고객 연결 정합 조회 실패 — 거짓 통과 방지 위해 중단');
    const r = JSON.parse(line.slice(2));
    const problems = [];
    if (r.unlinked.length) problems.push(`계정 고객인데 contact_user_id 빈 project_clients: ${r.unlinked.join(',')} (scripts/migrate-project-client-user.js)`);
    if (r.clientAsMember.length) problems.push(`고객이 member 로 들어간 참여자: ${r.clientAsMember.join(',')}`);
    // 골라 둔 방이 같은 프로젝트의 고객방이 아님 → 수락하면 엉뚱한 방에 들어간다(2026-12-14 docs/CUSTOMER_ROOM_CREATION_DESIGN.md)
    //   옛 notJoined·crossClient 는 지웠다 — 방은 사람이 고르므로 «자기 방에 없음»·«다른 고객과 같은 방» 은 정상이다.
    if (r.danglingJoinRoom.length) problems.push(`골라 둔 채팅방이 그 프로젝트 고객방이 아닌 project_clients: ${r.danglingJoinRoom.join(',')}`);
    if (problems.length) throw new Error(problems.join(' / '));
    return true;
  });
}

// 계정 삭제 익명화 정합 — anonymized_at 있으면 PII 잔존 0. ACCOUNT_DELETION_DESIGN.
//   "삭제했는데 이름이 보인다" 분쟁 차단. 익명화 로직이 필드를 빠뜨리면 검출.
function defineAccountDeletionTests() {
  const isLocal = BACKEND.startsWith('http://localhost');
  if (!isLocal) return;

  test('account', '익명화된 계정에 PII 잔존 없음', async () => {
    const { execSync } = require('child_process');
    const out = execSync(
      `node -e "require('dotenv').config();const{Sequelize}=require('sequelize');`
      + `const s=new Sequelize(process.env.DB_NAME,process.env.DB_USER,process.env.DB_PASSWORD,`
      + `{host:process.env.DB_HOST,dialect:'mysql',logging:false});(async()=>{`
      // anonymized 인데 users PII 가 마스킹 안 된 것
      + `const [a]=await s.query(\\\"SELECT id FROM users WHERE anonymized_at IS NOT NULL AND `
      + `(name<>'탈퇴한 사용자' OR email NOT LIKE 'deleted-%@deleted.planq.kr' OR bio IS NOT NULL OR phone IS NOT NULL)\\\");`
      // anonymized user 의 business_members 에 이름/bio 잔존
      + `const [b]=await s.query(\\\"SELECT bm.id FROM business_members bm JOIN users u ON u.id=bm.user_id `
      + `WHERE u.anonymized_at IS NOT NULL AND (bm.name IS NOT NULL OR bm.bio IS NOT NULL)\\\");`
      // anonymized user 의 email_accounts 잔존 (🔴1 — owner_user_id 유령컬럼으로 안 지워지던 것)
      + `const [c]=await s.query(\\\"SELECT ea.id FROM email_accounts ea JOIN users u ON u.id=ea.owner_user_id `
      + `WHERE u.anonymized_at IS NOT NULL\\\");`
      // anonymized user 의 clients display_name 잔존
      + `const [d]=await s.query(\\\"SELECT cl.id FROM clients cl JOIN users u ON u.id=cl.user_id `
      + `WHERE u.anonymized_at IS NOT NULL AND cl.display_name<>'탈퇴한 고객'\\\");`
      + `console.log('@@'+JSON.stringify({userPii:a.map(x=>x.id),memberPii:b.map(x=>x.id),emailPii:c.map(x=>x.id),clientPii:d.map(x=>x.id)}));`
      + `await s.close();})();"`,
      { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 20000 });
    const line = out.split('\n').find((l) => l.startsWith('@@'));
    if (!line) throw new Error('익명화 정합 조회 실패 — 거짓 통과 방지 위해 중단');
    const r = JSON.parse(line.slice(2));
    const problems = [];
    if (r.userPii.length) problems.push(`익명화됐는데 users PII 잔존: ${r.userPii.join(',')}`);
    if (r.memberPii.length) problems.push(`익명화됐는데 business_members PII 잔존: ${r.memberPii.join(',')}`);
    if (r.emailPii.length) problems.push(`익명화됐는데 email_accounts 잔존: ${r.emailPii.join(',')}`);
    if (r.clientPii.length) problems.push(`익명화됐는데 clients PII 잔존: ${r.clientPii.join(',')}`);
    if (problems.length) throw new Error(problems.join(' / '));
    return true;
  });
}

function defineWikiTests() {
  const isLocal = BACKEND.startsWith('http://localhost');
  if (!isLocal) return;  // 원격 검증 시 파일 시스템(라우트 추출) 접근 불가

  // Q위키 article 의 linked_route("이 화면 열기")가 실제 SPA 라우트를 가리키는가.
  //   존재하지 않는 경로면 catch-all 이 랜딩(/)으로 축출해 버튼이 조용히 죽는다.
  //   실사례: /qtask·/qbill·/qnote·/qdocs·/qfile·/qtalk·/clients 로 18건이 죽어 있었다
  //   (브랜드명 그대로 적었으나 실제 라우트는 /tasks·/bills·/notes·/docs·/files·/talk·/business/clients).
  //   관리자 위키 편집에서 새 article 을 추가할 때도 같은 실수가 나므로 상시 감시한다.
  test('wiki', 'help_articles.linked_route 가 실존 라우트를 가리킴', async () => {
    const fsx = require('fs');
    const src = ['/opt/planq/dev-frontend/src/App.tsx', '/opt/planq/dev-frontend/src/routes/appRoutes.tsx']
      .map((f) => { try { return fsx.readFileSync(f, 'utf8'); } catch { return ''; } }).join('\n');
    const paths = [...new Set([...src.matchAll(/path="([^"]+)"/g)].map((m) => m[1]))].filter((x) => x !== '*');
    if (paths.length < 20) throw new Error(`라우트 추출 실패(${paths.length}개) — 이 검사가 거짓 통과하지 않도록 중단`);
    // 와일드카드('/business/*', '/admin/*')는 매칭에서 제외한다. '.*' 로 풀면 오타 링크
    //   (예: /business/clientz)까지 "실존"으로 통과해 이 검사의 사각이 된다.
    //   구체 경로(/business/clients·/business/members 등)는 목록에 따로 들어 있어 손실 없다.
    const concrete = paths.filter((x) => !x.includes('*'));
    const res = concrete.map((x) => new RegExp('^' + x.replace(/:[^/]+/g, '[^/]+') + '$'));

    // DB 조회는 dev-backend 컨텍스트에서 — .env(DB_*)가 그쪽에 있다.
    const { execSync } = require('child_process');
    const out = execSync(
      `node -e "require('dotenv').config();const{Sequelize}=require('sequelize');`
      + `const s=new Sequelize(process.env.DB_NAME,process.env.DB_USER,process.env.DB_PASSWORD,`
      + `{host:process.env.DB_HOST,dialect:'mysql',logging:false});`
      + `s.query(\\"SELECT slug,linked_route FROM help_articles WHERE linked_route IS NOT NULL AND linked_route<>''\\")`
      + `.then(([r])=>{console.log('@@'+JSON.stringify(r));return s.close();})"`,
      { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 20000 });
    const line = out.split('\n').find((l) => l.startsWith('@@'));
    if (!line) throw new Error('help_articles 조회 실패 — 거짓 통과 방지 위해 중단');
    const rows = JSON.parse(line.slice(2));
    const bad = rows.filter((r) => {
      const only = String(r.linked_route).split('?')[0].split('#')[0];
      return !res.some((re) => re.test(only));
    });
    if (bad.length) {
      throw new Error(`깨진 linked_route ${bad.length}/${rows.length}건:\n      `
        + bad.slice(0, 8).map((b) => `${b.slug} → ${b.linked_route}`).join('\n      '));
    }
    return true;
  });
}

function defineFrontendTests() {
  const isLocal = BACKEND.startsWith('http://localhost');
  if (!isLocal) return;  // 원격 검증 시 파일 시스템 접근 불가

  test('frontend', 'POS 보라색(#6C5CE7) 잔재 없음', () => {
    const files = walkSrc('/opt/planq/dev-frontend/src');
    const hits = findPattern(files, /#6C5CE7|#5B4ED6|#7C6FE7|108,\s*92,\s*231|#F0ECFF|#B8B3FF/i);
    if (hits.length > 0) {
      throw new Error(`POS 컬러 ${hits.length}곳 발견:\n      ` + hits.slice(0, 5).join('\n      '));
    }
    return true;
  });

  test('frontend', 'raw <select> 사용 금지 (PlanQSelect 사용)', () => {
    const files = walkSrc('/opt/planq/dev-frontend/src', ['.tsx']);
    const hits = findPattern(
      files,
      /<select[\s>]|styled\.select\b|styled\(\s*['"]?select['"]?\s*\)/,
      [
        'components/Common/PlanQSelect.tsx',
        'components/Common/LanguageSelector.tsx',
        'components/Common/FilterComponents.tsx',
      ]
    );
    if (hits.length > 0) {
      throw new Error(`raw <select> ${hits.length}곳 발견:\n      ` + hits.slice(0, 5).join('\n      '));
    }
    return true;
  });

  test('frontend', 'react-select 직접 import 금지 (PlanQSelect 경유)', () => {
    const files = walkSrc('/opt/planq/dev-frontend/src', ['.tsx', '.ts']);
    const hits = findPattern(
      files,
      /from\s+['"]react-select['"]/,
      ['components/Common/PlanQSelect.tsx']
    );
    if (hits.length > 0) {
      throw new Error(`react-select 직접 import ${hits.length}곳:\n      ` + hits.slice(0, 5).join('\n      '));
    }
    return true;
  });

  test('frontend', '네이티브 팝업(window.confirm/alert) 사용 금지', () => {
    const files = walkSrc('/opt/planq/dev-frontend/src', ['.tsx', '.ts']);
    const hits = findPattern(files, /window\.(confirm|alert)\s*\(|\balert\s*\(|\bconfirm\s*\(/);
    // React의 isConfirmed 같은 변수명은 오탐 가능 — \balert\( 만 남기기로
    const filtered = hits.filter((h) => !/isConfirm|onConfirm|setConfirm|confirmText/.test(h));
    if (filtered.length > 0) {
      throw new Error(`네이티브 팝업 ${filtered.length}곳:\n      ` + filtered.slice(0, 5).join('\n      '));
    }
    return true;
  });
}

// ============================================
// ============================================
// calendar — 역방향 동기화 링크 무결성 + 관찰성 (CALENDAR_LINK_INTEGRITY_DESIGN §5-9 Q1)
// ============================================
// 이번 사고의 본질은 **침묵**이었다. 운영에서 역방향이 한 번도 산 적 없다는 걸
//   audit_logs 0건으로야 알았다. 두 항목으로 그 침묵을 닫는다.
//   ① 고아 링크 0 — FK 이후엔 구조적으로 0 이지만 회귀 탐지용(FK 가 유실돼도 여기서 드러난다)
//   ② 사유 없는 제외 0 — 후보 집합이 포함 ∪ 제외로 **빠짐없이 덮이는가**
//      ★ 실제 서비스의 classifySources 를 그대로 재사용한다(설계 C5). 여기에 근사 구현을 두면
//        두 벌로 갈라져 가드가 실제 동작이 아니라 자기 사본을 검사하게 된다.
function defineCalendarLinkTests() {
  const isLocal = BACKEND.startsWith('http://localhost');
  if (!isLocal) return;   // DB 직접 조회 — 원격 검증 시 불가

  test('calendar', '고아 캘린더 링크 0건 (connection_id FK)', async () => {
    const { execSync } = require('child_process');
    const out = execSync(
      `node -e "require('dotenv').config();const{sequelize}=require('./config/database');(async()=>{`
      + `const [r]=await sequelize.query(\\\"SELECT l.id,l.connection_id FROM calendar_event_gcal_links l `
      + `LEFT JOIN external_connections c ON c.id=l.connection_id `
      + `WHERE l.connection_id IS NOT NULL AND c.id IS NULL\\\");`
      + `const [f]=await sequelize.query(\\\"SELECT CONSTRAINT_NAME cn FROM information_schema.KEY_COLUMN_USAGE `
      + `WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='calendar_event_gcal_links' `
      + `AND COLUMN_NAME='connection_id' AND REFERENCED_TABLE_NAME='external_connections'\\\");`
      + `console.log('@@'+JSON.stringify({orphans:r.map(x=>x.id+':conn'+x.connection_id),fk:f.map(x=>x.cn)}));`
      + `await sequelize.close();})();"`,
      { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 20000 });
    const line = out.split('\n').find((l) => l.startsWith('@@'));
    if (!line) throw new Error('고아 링크 조회 실패 — 거짓 통과 방지 위해 중단');
    const r = JSON.parse(line.slice(2));
    const problems = [];
    if (r.orphans.length) problems.push(`고아 링크 ${r.orphans.length}건: ${r.orphans.join(', ')}`);
    // FK 부재도 실패로 본다 — 고아가 0 인 것은 "지금" 우연일 수 있고, 구조 보장이 사라지면 다시 쌓인다.
    if (!r.fk.length) problems.push('connection_id FK 부재 — scripts/migrate-gcal-link-fk.js 미적용');
    if (problems.length) throw new Error(problems.join(' / '));
    return true;
  });

  // 2026-10-07 — 종일은 UTC 자정 부호화 날짜(dev-backend/utils/allDayDate · docs/ALLDAY_EVENT_DATE_DESIGN.md).
  //   쓰기 경로가 하나라도 옛 방식(기기 자정)으로 저장하면 여기 걸린다 — 판정은 같은 isUtcEncoded 함수.
  test('calendar', '종일 일정 = UTC 자정 부호화 (옛 부호화 0건)', async () => {
    const { execSync } = require('child_process');
    const out = execSync(
      `node -e "require('dotenv').config();const{sequelize}=require('./config/database');const A=require('./utils/allDayDate');(async()=>{`
      + `const [r]=await sequelize.query(\\\"SELECT id,start_at,end_at FROM calendar_events WHERE all_day=1\\\");`
      + `console.log('@@'+JSON.stringify({n:r.length,bad:r.filter(x=>!A.isUtcEncoded(x.start_at,x.end_at)).map(x=>x.id)}));`
      + `await sequelize.close();})();"`,
      { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 20000 });
    const line = out.split('\n').find((l) => l.startsWith('@@'));
    if (!line) throw new Error('종일 조회 실패 — 거짓 통과 방지 위해 중단');
    const r = JSON.parse(line.slice(2));
    if (r.bad.length) throw new Error(`옛 부호화 종일 ${r.bad.length}/${r.n}건: #${r.bad.slice(0, 10).join(', #')} — node scripts/migrate-allday-utc-date.js`);
    return true;
  });

  test('calendar', '역방향 폴링 — 사유 없이 빠진 소스 0건 (관찰성)', async () => {
    const { execSync } = require('child_process');
    const out = execSync(
      `node -e "require('dotenv').config();`
      + `const rs=require('./services/calendarReverseSync');`
      + `const{ExternalConnection,BusinessCloudToken}=require('./models');`
      + `const{sequelize}=require('./config/database');(async()=>{`
      + `const c=await rs.classifySources();`
      // ★ 후보 수는 분류 함수와 **독립적으로** 센다. 같은 쿼리를 양쪽에 쓰면 자기모순만 못 잡는다.
      //   분류가 where 필터를 되살리면(예: is_active:true) 여기서 수가 어긋나 FAIL 이 난다.
      + `const rp=await ExternalConnection.count({where:{provider:'google_calendar',owner_scope:'user'}});`
      + `const rw=await BusinessCloudToken.count({where:{provider:'gcal'}});`
      + `const seen=(k)=>c.sources.filter(s=>s.kind===k).length+c.excluded.filter(e=>e.kind===k).length;`
      + `console.log('@@'+JSON.stringify({rawPersonal:rp,rawWorkspace:rw,`
      + `seenPersonal:seen('personal'),seenWorkspace:seen('workspace'),`
      + `sources:c.sources.length,excluded:c.excluded.map(e=>e.kind+'#'+e.id+':'+e.reason),`
      + `vocab:rs.EXCLUSION_REASONS,bad:c.excluded.filter(e=>!rs.EXCLUSION_REASONS.includes(e.reason)).map(e=>e.kind+'#'+e.id+':'+e.reason)}));`
      + `await sequelize.close();})();"`,
      { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 30000 });
    const line = out.split('\n').find((l) => l.startsWith('@@'));
    if (!line) throw new Error('소스 분류 조회 실패 — 거짓 통과 방지 위해 중단');
    const r = JSON.parse(line.slice(2));
    const problems = [];
    // 후보 ≠ 포함+제외 → 어딘가에서 조용히 사라진 것이다. 이 가드가 잡으려는 바로 그 침묵.
    if (r.rawPersonal !== r.seenPersonal) {
      problems.push(`개인 연결 ${r.rawPersonal}건 중 ${r.seenPersonal}건만 분류됨 — ${r.rawPersonal - r.seenPersonal}건이 사유 없이 누락`);
    }
    if (r.rawWorkspace !== r.seenWorkspace) {
      problems.push(`워크스페이스 토큰 ${r.rawWorkspace}건 중 ${r.seenWorkspace}건만 분류됨 — ${r.rawWorkspace - r.seenWorkspace}건이 사유 없이 누락`);
    }
    if (r.bad.length) problems.push(`고정 어휘 밖 사유: ${r.bad.join(', ')} (허용: ${r.vocab.join('/')})`);
    if (problems.length) throw new Error(problems.join(' / '));
    // 사유는 출력에 남긴다 — dev/운영 데이터 차이로 인한 거짓 FAIL 없이 "왜 idle 인지" 를 보여준다.
    return r.excluded.length
      ? `소스 ${r.sources} · 제외 ${r.excluded.length}(${r.excluded.join(', ')})`
      : `소스 ${r.sources} · 제외 0`;
  });
}

// ============================================
// realtime — socket.io 실시간 동기화 가드 (숫자 뱃지 회귀 영구 차단)
// ============================================
// 회귀 사례: unread 뱃지 hook(useUnreadTotal) socket 이 business room 에 join 안 해
//   message:new 를 영영 못 받음 → "소리만 나고 숫자 안 오름". 서버 connection 의
//   autoJoinUserBusinesses 가 깨지면 이 테스트가 즉시 실패한다.
//   memory: feedback_unread_badge_socket_room_join
// dateonly — DATEONLY 값을 **비교하기 전에 정규화하는가**
//   2026-09-03 운영 사고: `tasks.due_date` 가 dev 에서는 'YYYY-MM-DD' 문자열, **운영에서는 Date 객체**로 왔다.
//   그래서 `String(due) < todayStr` 이 운영에서만 항상 false 였고, 반복업무 지난 회차 정리가
//   **배포 후에도 0건**이었다 — dev 검증은 전부 통과한 채로.
//   (memory feedback_dev_cannot_reproduce_prod_schema — 스키마·타입이 어긋나면 dev 검증이 전부 거짓 통과)
//   ★ 이 검사는 "우리 DB 가 지금 무엇을 주는가" 를 **실측**한다. 코드 모양이 아니라 값의 타입을 본다.
// ── 보관기간 (Fable 설계 게이트 2026-09-04) ─────────────────────────────────
//   fail-closed 는 값을 잘못 읽어도 **조용하다**. 그래서 침묵을 세는 검사를 둔다.
//   ① 쓰기측이 살아 있는가 — 새 감사 행에 스탬프·워크스페이스가 붙는가
//   ② 회차가 도는가 + 지금 모드가 무엇인가(report 를 초록으로 오독하지 않게 이름에 모드를 찍는다)
//   ③ 양성 대조군 — 판정기가 실제로 지울 수 있는지 스스로 증명한다
function defineRetentionTests() {
  const dbEval = (body) => {
    const { execSync } = require('child_process');
    const out = execSync(
      `node -e "require('dotenv').config();(async()=>{${body}})().catch(e=>{process.stdout.write('<<'+JSON.stringify({err:e.message}));process.exit(0);});"`,
      { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 60000 },
    );
    return JSON.parse(out.slice(out.indexOf('<<') + 2));
  };

  test('retention', '감사 기록 쓰기측 — 새 행에 보관 스탬프·워크스페이스가 붙는다', async () => {
    const r = dbEval(
      `const{sequelize}=require('./config/database');`
      + `const{RETENTION_ROLLOUT_AT:R}=require('./services/retentionPolicy');`
      + `const[a]=await sequelize.query(\\"SELECT COUNT(*) c FROM audit_logs WHERE created_at > :r AND retain_until IS NULL\\",{replacements:{r:R}});`
      + `const[b]=await sequelize.query(\\"SELECT COUNT(*) c FROM audit_logs WHERE created_at > :r AND business_id IS NULL AND target_type IN ('post','task','conversation')\\",{replacements:{r:R}});`
      + `process.stdout.write('<<'+JSON.stringify({noStamp:Number(a[0].c),orphan:Number(b[0].c)}));process.exit(0);`);
    if (r.err) throw new Error(r.err);
    if (r.noStamp > 0) throw new Error(`도입 이후 감사 행 ${r.noStamp}건에 retain_until 이 없다 — 스탬프 경로가 끊겼다(그 행들은 영구 보관된다)`);
    if (r.orphan > 0) throw new Error(`도입 이후 감사 행 ${r.orphan}건이 워크스페이스 없이 기록됐다 — 보관기간 판정이 불가능하다`);
    return '스탬프 누락 0 · 워크스페이스 누락 0';
  });

  // ★ 2026-09-20 (Irene: *"스토리지 집계 29MB 차이 나는 거 고쳐."*) —
  //   사용량을 올리고 내리는 곳이 여럿이라(파일·업무첨부·채팅첨부·메일수집·휴지통·각 삭제 경로)
  //   한 곳이 감산을 빠뜨리면 그때부터 조용히 벌어진다. 실제로 운영에서 **-74MB** 였다.
  //   집계가 실제보다 작으면 **쿼터가 한도에서 안 막고**, 크면 여유가 있는데 업로드가 거절된다.
  //   그래서 «맞춰 놓는 것» 으로 끝내지 않고 **게이트에 붙인다** — 다시 벌어지면 여기서 걸린다.
  //   임계: 10MB 또는 참값의 5% 중 큰 쪽(작은 워크스페이스에서 비율만 쓰면 늘 빨간불이 된다).
  test('retention', '저장 사용량 집계가 실제와 맞는가', async () => {
    const r = dbEval(
      `const{drift}=require('./services/storageRecompute');`
      + `const d=await drift();`
      + `const bad=d.filter(x=>{const t=Math.max(10*1024*1024,(x.truth||0)*0.05);return x.counted===null?(x.truth||0)>t:Math.abs(x.diff)>t;});`
      + `process.stdout.write('<<'+JSON.stringify({n:d.length,bad:bad.map(x=>({b:x.business_id,c:x.counted,t:x.truth,d:x.diff}))}));process.exit(0);`);
    if (r.err) throw new Error(r.err);
    const mb = (n) => (n === null ? '(집계행 없음)' : Math.round(n / 1048576) + 'MB');
    if (r.bad.length > 0) {
      const list = r.bad.map((x) => `biz${x.b} 집계 ${mb(x.c)} vs 실제 ${mb(x.t)}`).join(' · ');
      throw new Error(`저장 사용량이 어긋났다 — ${list}. \`node scripts/reconcile-storage-usage.js --apply\` 로 맞추고, 어느 쓰기 경로가 감산을 빠뜨렸는지 찾을 것`);
    }
    return `워크스페이스 ${r.n}곳 모두 임계 안`;
  });

  // ★ 2026-12-07 업무 사건 기록(work_events) — 원본이 정본이고 사건은 파생이다. 기록 시작 이후 원본 행마다 사건이 있어야 한다
  //   (설계 docs/ai-work-automation/PHASE2_WORK_EVENT_DESIGN.md §2-1 조건 3). 빠진 것은 하루 1회 대조 작업이 채우므로,
  //   **최근 10분 안 행은 빼고** 센다(막 생긴 행·같은 요청 안의 것). 그 밖에서 빠졌으면 훅이 끊긴 것이다.
  test('workevents', '업무 사건 기록 — 시작 이후 상태 전이·업무 생성·후보 처리마다 사건이 있다', async () => {
    const r = dbEval(
      `const{sequelize}=require('./config/database');`
      + `const[[st]]=await sequelize.query(\\"SELECT MIN(created_at) s FROM work_events\\");`
      + `if(!st.s){process.stdout.write('<<'+JSON.stringify({none:true}));process.exit(0);}`
      + `const q=async(x)=>Number((await sequelize.query(x,{replacements:{s:st.s}}))[0][0].n);`
      + `const tr=await q(\\"SELECT COUNT(*) n FROM task_status_history h JOIN tasks t ON t.id=h.task_id LEFT JOIN work_events w ON w.business_id=t.business_id AND w.dedupe_key=CONCAT('tsh:',h.id,':status') WHERE h.created_at>=:s AND h.created_at<NOW()-INTERVAL 10 MINUTE AND h.from_status IS NOT NULL AND h.to_status IS NOT NULL AND h.from_status<>h.to_status AND w.id IS NULL\\");`
      + `const tc=await q(\\"SELECT COUNT(*) n FROM tasks t LEFT JOIN work_events w ON w.business_id=t.business_id AND w.dedupe_key=CONCAT('task:',t.id,':created') WHERE t.created_at>=:s AND t.created_at<NOW()-INTERVAL 10 MINUTE AND w.id IS NULL\\");`
      + `const cr=await q(\\"SELECT COUNT(*) n FROM task_candidates c LEFT JOIN work_events w ON w.source_type='candidate' AND w.source_id=c.id AND w.kind IN ('candidate.sent','candidate.merged','candidate.rejected') WHERE c.resolved_at>=:s AND c.resolved_at<NOW()-INTERVAL 10 MINUTE AND c.status<>'pending' AND w.id IS NULL\\");`
      + `const all=await q(\\"SELECT COUNT(*) n FROM work_events WHERE created_at>=:s\\");`
      + `process.stdout.write('<<'+JSON.stringify({tr,tc,cr,all}));process.exit(0);`);
    if (r.err) throw new Error(r.err);
    if (r.none) return '기록 시작 전(표가 비어 있음)';
    const miss = [];
    if (r.tr) miss.push(`상태 전이 ${r.tr}건`);
    if (r.tc) miss.push(`업무 생성 ${r.tc}건`);
    if (r.cr) miss.push(`후보 처리 ${r.cr}건`);
    if (miss.length) throw new Error(`사건이 빠졌다 — ${miss.join(' · ')}. 원본은 그대로다. services/workEvents 의 모델 훅이 끊겼는지 보고, \`reconcileAndPurge\` 로 채운다`);
    return `빠진 사건 0 · 시작 이후 사건 ${r.all}건`;
  });

  test('retention', '보관기간 회차 — 최근 48시간 안에 돌았고 모드가 무엇인가', async () => {
    const r = dbEval(
      `const{sequelize}=require('./config/database');`
      + `const[a]=await sequelize.query(\\"SELECT action, created_at FROM audit_logs WHERE action LIKE 'retention.%' AND created_at > DATE_SUB(NOW(), INTERVAL 48 HOUR) ORDER BY id DESC LIMIT 1\\");`
      + `process.stdout.write('<<'+JSON.stringify({row:a[0]||null}));process.exit(0);`);
    if (r.err) throw new Error(r.err);
    if (!r.row) return '최근 48시간 회차 없음 (cron 미가동이거나 방금 배포 — 다음 04:00 UTC 확인)';
    return `모드=${String(r.row.action).replace('retention.', '')} · ${String(r.row.created_at).slice(0, 19)}`;
  });

  test('retention', '양성 대조군 — 만료된 합성 행 1건을 실제로 지우는가', async () => {
    const r = dbEval(
      `const{sequelize}=require('./config/database');`
      + `const{runRetentionPurge}=require('./services/retentionPurge');`
      + `const[bz]=await sequelize.query(\\"SELECT id FROM businesses WHERE deleted_at IS NULL ORDER BY id LIMIT 1\\");`
      + `if(!bz.length){process.stdout.write('<<'+JSON.stringify({skip:'워크스페이스 없음'}));process.exit(0);}`
      + `const b=bz[0].id;`
      + `await sequelize.query(\\"DELETE FROM audit_logs WHERE action='retention.canary'\\");`   /* 앞 회차 잔여 정리 — 카나리가 제 뒷정리를 해야 다음 회차가 거짓 실패하지 않는다 */
      + `await sequelize.query(\\"INSERT INTO audit_logs (business_id,action,target_type,target_id,created_at,retain_until) VALUES (:b,'retention.canary','retention',NULL,DATE_SUB(NOW(), INTERVAL 3000 DAY),DATE_SUB(NOW(), INTERVAL 1 DAY))\\",{replacements:{b}});`
      + `const before=await runRetentionPurge({apply:false});`
      + `const cand=(before.audit.businesses.find(x=>x.business_id===b)||{}).candidates||0;`
      + `const applied=await runRetentionPurge({apply:true});`
      + `const del=(applied.audit.businesses.find(x=>x.business_id===b)||{}).deleted||0;`
      + `const[left]=await sequelize.query(\\"SELECT COUNT(*) c FROM audit_logs WHERE action='retention.canary'\\");`
      + `process.stdout.write('<<'+JSON.stringify({cand,del,left:Number(left[0].c)}));process.exit(0);`);
    if (r.err) throw new Error(r.err);
    if (r.skip) return r.skip;
    if (r.cand < 1) throw new Error('만료 행을 심었는데 후보가 0 — 판정기가 지울 대상을 못 본다');
    if (r.del < 1) throw new Error(`후보 ${r.cand} 인데 삭제 0 — 삭제 경로가 죽어 있다`);
    if (r.left !== 0) throw new Error(`카나리 행이 ${r.left}건 남았다 — 술어가 대상을 놓친다`);
    return `후보 ${r.cand} → 삭제 ${r.del} → 잔여 0`;
  });
}

// ============================================
// 카테고리: secrets — 자격증명이 응답에 실리지 않는가
// ============================================
function defineSecretTests() {
  // ★ 2026-10-08 FIX_0AB B-④ — 공개 청구서 응답이 출처 문서의 공유 토큰을 싣고 있었다(청구서 링크 소지자가 문서까지 연다).
  test('secrets', '공개 청구서 응답에 출처 문서 공유 토큰이 실리지 않는다', async () => {
    await setup();
    if (!BACKEND.startsWith('http://localhost')) return true;
    return runMoneyCase('s4');
  });

  // ★ 2026-09-13 실측 — `GET /api/clients/:biz` 가 `c.toJSON()` 을 그대로 내보내 **초대 토큰**이
  //   목록·상세 양쪽에 실려 나갔다. 그 토큰은 `POST /api/auth/register` 가 "그 고객으로" 계정을
  //   붙이는 자격증명이다. 필드를 내리는 수정은 한 줄이라 **조용히 되돌아온다** — 그래서 게이트에 붙인다.
  //   판정은 응답 **원문 문자열**로 한다(키 이름만 보면 중첩·새 경로에서 빠져나간다).
  test('secrets', '고객 응답에 초대 토큰이 실리지 않는다 (목록·상세)', async () => {
    // 단독 실행(`--category=secrets`)에서도 돌아야 한다 — 안 그러면 양성 대조군이 401 로 실패해
    // "검사가 잡았다" 와 "준비가 안 됐다" 가 구별되지 않는다(2026-09-13 실제로 그랬다).
    await setup();
    const list = await http('GET', `${BACKEND}/api/clients/${ctx.businessId}`, {
      headers: { Authorization: `Bearer ${ctx.token}` },
    });
    const rows = Array.isArray(list.data) ? list.data : [];
    if (rows.length === 0) throw new Error('고객이 0건 — 빈 응답으로는 "안 샌다" 를 증명할 수 없다');
    const det = await http('GET', `${BACKEND}/api/clients/${ctx.businessId}/${rows[0].id}`, {
      headers: { Authorization: `Bearer ${ctx.token}` },
    });
    const raw = JSON.stringify(list) + JSON.stringify(det);
    if (raw.includes('invite_token')) throw new Error('응답에 invite_token 이 실려 있다 — 고객 목록 읽기 권한만으로 초대 링크를 얻는다');
    // 양성 대조군 — 같은 응답이 쓸 값(보낼 주소)은 그대로 와야 한다. 통째로 비어 거짓 통과하는 것을 막는다.
    const hasUsable = rows.some((r) => 'invite_email' in r) && !!det.data && 'display_name' in det.data;
    if (!hasUsable) throw new Error('토큰은 없지만 invite_email·display_name 도 없다 — 응답이 통째로 비었을 가능성(거짓 통과)');
    return `목록 ${rows.length}행 · 상세 1건 — 토큰 0 · 쓸 필드 유지`;
  });

  // ★ 2026-11-06 워크스페이스 참여 코드(businesses.join_code) — 알면 참여 신청을 낼 수 있는 열쇠. 읽는 문은
  //   GET …/join-settings(대표) 하나다. 워크스페이스 상세·/auth/me 는 모델을 통째로 내보내는 곳이라
  //   전역 toJSON 비밀 목록(models/index SECRET_HASH_KEYS)에서 빠지면 조용히 샌다. 원문 문자열로 판정 + 양성 대조군(설정에는 온다).
  test('secrets', '워크스페이스 참여 코드는 참여 설정에만 — 상세·/auth/me 에 없다', async () => {
    await setup();
    const H = { Authorization: `Bearer ${ctx.token}`, 'Content-Type': 'application/json' };
    const biz = Number(ctx.businessId);
    const before = await http('GET', `${BACKEND}/api/businesses/${biz}/join-settings`, { headers: H });
    if (!before?.data) throw new Error('참여 설정을 못 읽었다 — 검사 계정이 대표가 아닐 수 있다');
    const wasOn = !!before.data.code_enabled;
    try {
      const on = wasOn ? before : await http('PUT', `${BACKEND}/api/businesses/${biz}/join-settings`, { headers: H, body: { code_enabled: true } });
      const code = String(on?.data?.join_code || '').replace('-', '');
      if (!/^[A-Z2-9]{8}$/.test(code)) throw new Error('참여 설정에 코드가 없다 — 양성 대조군 실패(거짓 통과 위험)');
      const det = await http('GET', `${BACKEND}/api/businesses/${biz}`, { headers: H });
      const me = await http('GET', `${BACKEND}/api/auth/me`, { headers: H });
      const raw = JSON.stringify(det) + JSON.stringify(me);
      if (raw.includes(code)) throw new Error('워크스페이스 상세·/auth/me 응답에 참여 코드가 실려 있다');
      if (!det?.data?.id) throw new Error('상세 응답이 비었다 — 거짓 통과 가능성');
      return '상세·/auth/me 코드 0 · 참여 설정에는 있음';
    } finally {
      if (!wasOn) await http('PUT', `${BACKEND}/api/businesses/${biz}/join-settings`, { headers: H, body: { code_enabled: false } }).catch(() => null);
    }
  });

  // ★ 2026-10-15 급여(docs/PAYROLL_DESIGN.md §4·§11) — 대상자의 지급 계좌(bank_account_enc)는 목록·상세 응답에 원문도 암호문도 없어야 한다.
  //   보유 여부(has_bank_account)만 온다. 계좌번호를 주는 문은 GET …/bank-account 하나(감사). 모델 통째 내보내기로 조용히 돌아온다.
  //   검사 계정의 워크스페이스는 급여 기능이 꺼져 있을 수 있어 DB 로 잠깐 켜고 끝나면 원래대로 되돌린다.
  test('secrets', '급여 대상자 목록·상세에 계좌번호가 실리지 않는다', async () => {
    await setup();
    const H = { Authorization: `Bearer ${ctx.token}` };
    const biz = Number(ctx.businessId);
    // 셸을 거치지 않는다(execFileSync) — 따옴표가 섞인 SQL 을 셸 문자열로 만들면 깨진다
    const db = (js) => require('child_process').execFileSync('node', ['-e', `require('dotenv').config();const {sequelize}=require('./config/database');(async()=>{${js};process.exit(0)})().catch(e=>{console.error(e.message);process.exit(1)});`], { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 30000 });
    const before = db(`const [[r]]=await sequelize.query('SELECT modules FROM businesses WHERE id=${biz}');console.log('MODS='+JSON.stringify(r.modules===undefined?null:r.modules))`).split('\n').find((l) => l.startsWith('MODS=')).slice(5);
    db(`await sequelize.query("UPDATE businesses SET modules=JSON_OBJECT('payroll', true) WHERE id=${biz}")`);
    const NUM = '987-654-321012';
    let pid = null;
    try {
      // 행은 DB 로 만든다 — 쓰기는 요금제(Pro) 게이트가 있어 검사 계정에서 막힐 수 있다. 이 검사가 재는 것은 «읽기 응답» 이다.
      const made = db(`const {PayrollPerson}=require('./models');const enc=require('./services/encryption').encrypt(JSON.stringify({number:'${NUM}',holder:'검사'}));const p=await PayrollPerson.create({business_id:${biz},display_name:'[health] payroll secret',income_kind:'business',bank_name:'검사은행',bank_account_enc:enc});console.log('PID='+p.id)`);
      pid = Number((made.split('\n').find((l) => l.startsWith('PID=')) || '').slice(4)) || null;
      if (!pid) throw new Error('대상자를 만들지 못했다 — 검사 준비 실패');
      const cr = {};
      const list = await http('GET', `${BACKEND}/api/payroll/${biz}/people`, { headers: H });
      const det = await http('GET', `${BACKEND}/api/payroll/${biz}/people/${pid}`, { headers: H });
      const raw = JSON.stringify(cr) + JSON.stringify(list) + JSON.stringify(det);
      if (raw.includes(NUM) || raw.includes('bank_account_enc')) throw new Error('급여 응답에 계좌번호(또는 암호문 칸)가 있다');
      // 양성 대조군 — 보유 여부는 와야 하고, 열람 문에서는 번호가 와야 한다(검사가 통째로 빈 응답을 통과시키지 않게)
      if (!(det.data && det.data.has_bank_account === true)) throw new Error('has_bank_account 가 없다 — 응답이 비었을 가능성(거짓 통과)');
      const view = await http('GET', `${BACKEND}/api/payroll/${biz}/people/${pid}/bank-account`, { headers: H });
      if (!(view.data && view.data.number === NUM)) throw new Error('열람 문에서도 번호가 안 온다 — 저장이 안 됐을 가능성(거짓 통과)');
      // P4 — 확정 회차 상세·관리자 명세서에도 계좌번호 0, 끝 4자리만(«지급 계좌 ****1012»)
      const mk = db(`const {PayrollRun,PayrollEntry}=require('./models');const r=await PayrollRun.create({business_id:${biz},period_ym:'1999-01',seq:1,status:'confirmed',confirmed_at:new Date()});const e=await PayrollEntry.create({business_id:${biz},run_id:r.id,person_id:${pid},display_name:'[health] payroll secret',currency:'KRW',bank_name_snapshot:'검사은행',bank_last4:'1012',gross_total:1,deduction_total:0,net_total:1});console.log('RID='+r.id+' EID='+e.id)`);
      const rid = Number((mk.match(/RID=(\d+)/) || [])[1]); const eid = Number((mk.match(/EID=(\d+)/) || [])[1]);
      try {
        const run = await http('GET', `${BACKEND}/api/payroll/${biz}/runs/${rid}`, { headers: H });
        const slip = await http('GET', `${BACKEND}/api/payroll/${biz}/entries/${eid}/payslip`, { headers: H });
        const raw2 = JSON.stringify(run) + JSON.stringify(slip);
        if (raw2.includes(NUM) || raw2.includes('bank_account_enc')) throw new Error('회차·명세서 응답에 계좌번호가 있다');
        if (!(slip.data && slip.data.entry && slip.data.entry.bank_last4 === '1012')) throw new Error('명세서에 끝 4자리가 없다 — 응답이 비었을 가능성(거짓 통과)');
      } finally { if (rid) db(`await sequelize.query('DELETE FROM payroll_runs WHERE id=${rid}')`); }
      return '목록·상세·회차·명세서 — 계좌번호 0 · 보유 여부·끝 4자리 유지 · 열람 문만 번호';
    } finally {
      if (pid) db(`await sequelize.query('DELETE FROM payroll_runs WHERE business_id=${biz} AND period_ym=\\'1999-01\\'')`);
      if (pid) db(`await sequelize.query('DELETE FROM payroll_people WHERE id=${Number(pid)}')`);
      db(`await sequelize.query('UPDATE businesses SET modules=? WHERE id=${biz}', { replacements: [${JSON.stringify(before === 'null' ? null : before)}] })`);
    }
  });

  // ★ 2026-10-07 #460 설문 — 표의 설문 열쇠(q_records.survey_token)는 «응답을 쓰는» 자격증명이다. 설정 라우트에서만
  //   내리고 표 상세·목록 응답에서는 뺀다(routes/records.js stripRecordSecrets). r.toJSON() 통째 내보내기로 조용히 돌아온다.
  test('secrets', '표 상세·목록 응답에 설문 열쇠가 실리지 않는다', async () => {
    await setup();
    const H = { Authorization: `Bearer ${ctx.token}` };
    const cr = await http('POST', `${BACKEND}/api/records`, { headers: H, body: { business_id: ctx.businessId, name: '[health] survey secret', columns: [{ name: 'q', type: 'text' }] }, expectStatus: 201 });
    const rid = cr.data && cr.data.id;
    if (!rid) throw new Error('표를 만들지 못했다 — 검사 준비 실패');
    try {
      const en = await http('PUT', `${BACKEND}/api/records/${rid}/survey`, { headers: H, body: { enabled: true } });
      const tok = en.data && en.data.token;
      if (!tok) throw new Error('설문을 켜지 못했다 — 열쇠가 없으면 "안 샌다" 를 증명할 수 없다');
      const det = await http('GET', `${BACKEND}/api/records/${rid}`, { headers: H });
      const list = await http('GET', `${BACKEND}/api/records?business_id=${ctx.businessId}&limit=500`, { headers: H });
      const raw = JSON.stringify(det) + JSON.stringify(list);
      if (raw.includes(tok)) throw new Error('표 상세·목록 응답에 설문 열쇠 원문이 있다 — 표를 읽기만 하는 사람이 응답 링크를 얻는다');
      // 양성 대조군 — 켜짐 표시는 와야 한다(응답이 통째로 비어 거짓 통과하는 것을 막는다)
      if (!(det.data && det.data.survey_on === true)) throw new Error('survey_on 이 없다 — 응답이 비었을 가능성(거짓 통과)');
      return '상세·목록 — 열쇠 0 · survey_on 유지';
    } finally {
      require('child_process').execSync(`node -e "require('dotenv').config();const {sequelize}=require('./config/database');(async()=>{await sequelize.query('DELETE FROM q_record_audits WHERE q_record_id=${Number(rid)}');await sequelize.query('DELETE FROM posts WHERE q_record_id=${Number(rid)}');await sequelize.query('DELETE FROM q_records WHERE id=${Number(rid)}');process.exit(0)})();"`, { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 30000 });
    }
  });

  // ★ 2026-10-29 #469 폴더 공유 링크(docs/FOLDER_SHARE_DESIGN.md §4 A) — file_folders.share_token 은 곧 공개 링크다.
  //   폴더 응답은 services/folderResponse.serializeFolder 한 벌로 share_on 만 싣는다. f.toJSON() 통째 내보내기로 조용히 돌아온다.
  test('secrets', '폴더 목록·생성·이름 변경 응답에 폴더 공유 토큰이 실리지 않는다', async () => {
    await setup();
    const H = { Authorization: `Bearer ${ctx.token}`, 'X-Workspace-Id': String(ctx.businessId) };
    const cr = await http('POST', `${BACKEND}/api/folders/workspace/${ctx.businessId}`, { headers: H, body: { name: `[health] folder share ${Date.now()}` }, expectStatus: 201 });
    const fid = cr.data && cr.data.id;
    if (!fid) throw new Error('폴더를 만들지 못했다 — 검사 준비 실패');
    try {
      const sh = await http('POST', `${BACKEND}/api/folders/${fid}/share`, { headers: H, body: {} });
      const tok = sh.data && sh.data.share_token;
      if (!tok) throw new Error('공유 링크를 만들지 못했다 — 토큰이 없으면 "안 샌다" 를 증명할 수 없다');
      const list = await http('GET', `${BACKEND}/api/folders/workspace/${ctx.businessId}`, { headers: H });
      const rn = await http('PUT', `${BACKEND}/api/folders/${fid}`, { headers: H, body: { name: `[health] folder share renamed ${Date.now()}` } });
      const raw = JSON.stringify(list) + JSON.stringify(rn) + JSON.stringify(cr);
      if (raw.includes(tok)) throw new Error('폴더 응답에 공유 토큰 원문이 있다 — 폴더를 보는 사람이 공개 링크를 얻는다');
      if (/"share_token"|"share_password_hash"/.test(raw)) throw new Error('폴더 응답에 share_token·share_password_hash 칸이 있다');
      // 양성 대조군 — 공유 표시는 와야 한다(응답이 통째로 비어 거짓 통과하는 것을 막는다)
      const row = Array.isArray(list.data) && list.data.find((f) => f.id === fid);
      if (!(row && row.share_on === true)) throw new Error('목록에 share_on=true 가 없다 — 응답이 비었을 가능성(거짓 통과)');
      return '목록·이름 변경 — 토큰 0 · share_on 유지';
    } finally {
      await http('DELETE', `${BACKEND}/api/folders/${fid}?contents=move`, { headers: H }).catch(() => {});
    }
  });

  // ★ 2026-10-23 서명 관리(docs/SIGNATURE_MANAGE_DESIGN.md) — 보낸 서명·서명 관리 목록은 멤버·관리자가 보는 응답이다.
  //   서명 링크(token)는 «받는 사람으로 서명하는» 자격증명이라 받는 본인 응답(/received)에만 실린다. 새 두 목록에 실리면 안 된다.
  test('secrets', '보낸 서명·서명 관리 목록에 서명 링크(token)가 실리지 않는다', async () => {
    await setup();
    const H = { Authorization: `Bearer ${ctx.token}`, 'X-Workspace-Id': String(ctx.businessId) };
    const tok = require('crypto').randomBytes(32).toString('hex');
    const db = (js) => require('child_process').execFileSync('node', ['-e', `require('dotenv').config();const {sequelize}=require('./config/database');(async()=>{${js};process.exit(0)})().catch(e=>{console.error(e.message);process.exit(1)});`], { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 30000 });
    const out = db(`const [r]=await sequelize.query("INSERT INTO posts (business_id,author_id,title,vlevel,status,kind,visibility,created_at,updated_at) VALUES (${ctx.businessId},${ctx.userId},'[health] sig secret','L3','published','doc','internal',NOW(),NOW())");`
      + `const [s]=await sequelize.query("INSERT INTO signature_requests (entity_type,entity_id,kind,business_id,requester_user_id,party,signer_email,signer_name,token,status,expires_at,otp_attempts,signed_consent,reminder_count,created_at,updated_at) VALUES ('post',"+r+",'sign',${ctx.businessId},${ctx.userId},'them','health-sig@check-test.example.com','health','${tok}','sent',DATE_ADD(NOW(),INTERVAL 1 DAY),0,0,0,NOW(),NOW())");console.log(r+':'+s)`);
    const [pid, sid] = out.trim().split('\n').pop().split(':').map(Number);
    try {
      const sent = await http('GET', `${BACKEND}/api/signatures/sent?business_id=${ctx.businessId}&limit=200`, { headers: H });
      const man = await http('GET', `${BACKEND}/api/signatures/manage/${ctx.businessId}?limit=200`, { headers: H });
      const raw = JSON.stringify(sent) + JSON.stringify(man);
      if (raw.includes(tok)) throw new Error('보낸 서명·서명 관리 응답에 서명 링크 원문이 있다 — 멤버·관리자가 받는 사람으로 서명할 수 있다');
      if (/"sign_url"|"token"/.test(raw)) throw new Error('응답에 token·sign_url 칸이 있다');
      // 양성 대조군 — 그 행이 두 목록에 실제로 실렸는가(비어서 거짓 통과하지 않게)
      const has = (r) => Array.isArray(r.data) && r.data.some((x) => x.id === sid);
      if (!has(sent)) throw new Error('보낸 서명 목록에 시험 행이 없다 — 판정 불가');
      if (!has(man)) throw new Error(`서명 관리 목록에 시험 행이 없다 — 판정 불가(${man.message || ''})`);
      return '보낸 서명·서명 관리 — 서명 링크 0 · 시험 행 실림(대조군)';
    } finally {
      db(`await sequelize.query('DELETE FROM signature_requests WHERE id=${Number(sid) || 0}');await sequelize.query('DELETE FROM posts WHERE id=${Number(pid) || 0}')`);
    }
  });

  // ★ 2026-10-12 설문 v2(docs/SURVEY_V2_DESIGN.md §7) — 받는 사람의 개인 열쇠(survey_recipients.token)는 «고객으로 응답하는» 자격증명이다.
  //   회차 목록·응답 줄(표 상세) 어디에도 실리면 안 된다(담당자가 쥐면 «고객인 척 응답» 이 된다). SurveyRecipient.toJSON + serializeIssue 가 내린다.
  test('secrets', '설문 회차 목록·응답 줄에 개인 열쇠가 실리지 않는다', async () => {
    await setup();
    const H = { Authorization: `Bearer ${ctx.token}` };
    const cp = await http('POST', `${BACKEND}/api/posts`, { headers: H, body: { business_id: ctx.businessId, title: '[health] survey v2 secret', kind: 'survey', question_set: 'new_client' }, expectStatus: 201 });
    const postId = cp.data && cp.data.id; const rid = cp.data && cp.data.q_record_id;
    if (!rid) throw new Error('설문을 만들지 못했다 — 검사 준비 실패');
    const q = (sql) => require('child_process').execFileSync('node', ['-e', "require('dotenv').config();const {sequelize}=require('./config/database');(async()=>{const [r]=await sequelize.query(process.argv[1]);console.log('OUT='+JSON.stringify(r));process.exit(0)})();", sql], { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 30000 });
    try {
      const send = await http('POST', `${BACKEND}/api/surveys/${rid}/issues`, { headers: H, body: { emails: ['health-survey@example.org'] }, expectStatus: 201 });
      const issueId = send.data && send.data.issue && send.data.issue.id;
      if (!issueId) throw new Error(`회차를 만들지 못했다(${JSON.stringify(send).slice(0, 160)}) — 열쇠가 없으면 "안 샌다" 를 증명할 수 없다`);
      const out = q(`SELECT token FROM survey_recipients WHERE issue_id=${Number(issueId)}`).replace(/pq1:[^"\s]+/g, (v) => require('./lib/open-sealed').openSealed('survey_recipients.token', v));   // DB 에는 암호문
      const tok = (JSON.parse((out.match(/OUT=(.*)/) || [])[1] || '[]')[0] || {}).token;
      if (!tok) throw new Error('개인 열쇠를 DB 에서 못 읽었다 — 검사 준비 실패');
      // 응답 1건(응답 줄이 생겨야 «줄에 실리는가» 를 잴 수 있다)
      const cols = ((await http('GET', `${BACKEND}/api/records/${rid}`, { headers: H })).data || {}).columns || [];
      const answers = {}; for (const c of cols) { if (c.type === 'rating') answers[c.id] = 4; else if (c.type === 'scale') answers[c.id] = 9; else answers[c.id] = 'ok'; }
      await http('POST', `${BACKEND}/api/survey/${tok}/responses`, { body: { answers }, expectStatus: 201 });
      const list = await http('GET', `${BACKEND}/api/surveys/${rid}/issues`, { headers: H });
      const det = await http('GET', `${BACKEND}/api/records/${rid}`, { headers: H });
      const raw = JSON.stringify(list) + JSON.stringify(send) + JSON.stringify(det);
      if (raw.includes(tok)) throw new Error('회차 목록·보내기 응답·표 상세에 개인 열쇠 원문이 있다');
      if (/"token"\s*:/.test(JSON.stringify(list))) throw new Error('회차 목록에 token 키가 있다');
      // 양성 대조군 — 쓸 필드는 그대로 와야 한다(응답이 통째로 비어 거짓 통과하는 것을 막는다)
      const iss = (list.data && list.data.issues || [])[0];
      const row = (det.data && det.data.rows || []).find((r) => r.survey_recipient_id);
      if (!iss || !iss.recipients || !iss.recipients[0] || iss.recipients[0].has_responded !== true) throw new Error('회차 목록에 has_responded 가 없다 — 응답이 비었을 가능성(거짓 통과)');
      if (!row || !row.respondent || !row.respondent.email) throw new Error('응답 줄에 응답자 표시가 없다 — 응답이 비었을 가능성(거짓 통과)');
      return '회차 목록·보내기 응답·응답 줄 — 열쇠 0 · has_responded·응답자 유지';
    } finally {
      require('child_process').execSync(`node -e "require('dotenv').config();const {sequelize}=require('./config/database');(async()=>{const iss='SELECT id FROM survey_issues WHERE q_record_id=${Number(rid)}';await sequelize.query('DELETE FROM email_logs WHERE related_entity_type=\\'survey_recipient\\' AND related_entity_id IN (SELECT id FROM survey_recipients WHERE issue_id IN ('+iss+'))');await sequelize.query('DELETE FROM survey_recipients WHERE issue_id IN ('+iss+')');await sequelize.query('DELETE FROM survey_issues WHERE q_record_id=${Number(rid)}');await sequelize.query('DELETE FROM q_record_audits WHERE q_record_id=${Number(rid)}');await sequelize.query('DELETE FROM q_record_rows WHERE q_record_id=${Number(rid)}');await sequelize.query('DELETE FROM posts WHERE id=${Number(postId)}');await sequelize.query('DELETE FROM q_records WHERE id=${Number(rid)}');process.exit(0)})();"`, { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 30000 });
    }
  });

  // ★ 2026-10-09 체험 중 결제 환불 요청(docs/TRIAL_REFUND_DESIGN.md §5) — 돌려받을 계좌는 payments.refund_account_enc 암호문이다.
  //   전역 toJSON 이 *_enc 를 내리므로 결제 목록·/status 응답에 계좌번호가 실리면 안 된다. 읽는 문은 관리자 refund-account 하나.
  test('secrets', '결제 응답에 환불 계좌(계좌번호)가 실리지 않는다', async () => {
    await setup();
    const H = { Authorization: `Bearer ${ctx.token}` };
    const acct = `9${Date.now()}`.slice(0, 14);
    const mk = require('child_process').execSync(`node -e "require('dotenv').config();const M=require('./models');const enc=require('./services/encryption');(async()=>{const p=await M.Payment.create({business_id:${Number(ctx.businessId)},kind:'plan',method:'bank_transfer',status:'paid',amount:1,currency:'KRW',cycle:'monthly',paid_at:new Date(),is_revenue:false,payer_memo:'health-refund-secret',refund_requested_at:new Date(),refund_account_enc:enc.encrypt(JSON.stringify({bank:'검사은행',number:'${acct}',holder:'검사'}))});console.log('ID='+p.id);process.exit(0)})().catch(e=>{console.error(e.message);process.exit(1)});"`, { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 30000 });
    const pid = Number((mk.match(/ID=(\d+)/) || [])[1]);
    if (!pid) throw new Error('검사용 결제를 만들지 못했다 — 준비 실패');
    try {
      const list = await http('GET', `${BACKEND}/api/plan/${ctx.businessId}/payments`, { headers: H });
      const st = await http('GET', `${BACKEND}/api/plan/${ctx.businessId}/status`, { headers: H });
      const raw = JSON.stringify(list) + JSON.stringify(st);
      if (raw.includes(acct)) throw new Error('결제 응답에 환불 계좌번호 원문이 있다');
      if (raw.includes('refund_account_enc')) throw new Error('결제 응답에 refund_account_enc 칸이 실려 있다');
      // 양성 대조군 — 그 결제는 목록에 와야 한다(빈 응답으로 거짓 통과하는 것을 막는다)
      const rows = Array.isArray(list.data) ? list.data : [];
      if (!rows.some((r) => Number(r.id) === pid)) throw new Error('검사용 결제가 목록에 없다 — 응답이 비었을 가능성(거짓 통과)');
      return `목록 ${rows.length}행 · /status — 계좌번호 0 · 결제 행 유지`;
    } finally {
      require('child_process').execSync(`node -e "require('dotenv').config();const {sequelize}=require('./config/database');sequelize.query('DELETE FROM payments WHERE id=${pid} AND payer_memo=\\'health-refund-secret\\'').then(()=>process.exit(0));"`, { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 30000 });
    }
  });

  // ★ 2026-10-17 내 명함(docs/BUSINESS_CARD_DESIGN.md §5) — 무인증 공개 응답은 화이트리스트(cardPublicView)다.
  //   공개 토큰·user_id·명함 이름(label, 주인만 보는 이름)·출처 워크스페이스가 실리면 안 된다. 모델 통째 내보내기로 조용히 돌아온다.
  //   공개 링크는 이메일 인증 계정만 열리므로 검사 계정이 미인증이면 잠깐 인증 상태로 두고 끝나면 되돌린다.
  test('secrets', '내 명함 공개 응답에 토큰·user_id·명함 이름이 실리지 않는다', async () => {
    await setup();
    if (!BACKEND.startsWith('http://localhost')) return true;
    const uid = Number(ctx.userId);
    const label = `health-card-${Date.now()}`;
    const mk = require('child_process').execSync(`node -e "require('dotenv').config();const M=require('./models');const nc=require('./services/nameCard');(async()=>{const u=await M.User.findByPk(${uid});const was=u.email_verified_at?1:0;if(!was)await u.update({email_verified_at:new Date()});const c=await M.NameCard.create({user_id:${uid},label:'${label}',name:'검사 명함',company:'검사 회사',source_business_id:${Number(ctx.businessId)},public_token:nc.newToken()});console.log('ID='+c.id+' T='+c.public_token+' W='+was);process.exit(0)})().catch(e=>{console.error(e.message);process.exit(1)});"`, { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 30000 });
    const id = Number((mk.match(/ID=(\d+)/) || [])[1]);
    const tok = (mk.match(/T=([A-Za-z0-9_-]+)/) || [])[1];
    const was = (mk.match(/W=(\d)/) || [])[1] === '1';
    if (!id || !tok) throw new Error('검사용 명함을 만들지 못했다 — 준비 실패');
    try {
      const pub = await http('GET', `${BACKEND}/api/name-cards/public/${tok}`);
      const raw = JSON.stringify(pub);
      if (raw.includes(tok)) throw new Error('공개 응답에 공개 토큰이 있다');
      if (raw.includes('user_id') || raw.includes('source_business_id')) throw new Error('공개 응답에 user_id·출처 워크스페이스가 있다');
      if (raw.includes(label)) throw new Error('공개 응답에 명함 이름(주인만 보는 이름)이 있다');
      // 양성 대조군 — 보여야 할 값은 그대로 온다(빈 응답·404 로 거짓 통과하는 것을 막는다)
      if (!pub.data || pub.data.name !== '검사 명함' || pub.data.company !== '검사 회사') throw new Error('공개 응답에 이름·회사가 없다 — 응답이 비었을 가능성(거짓 통과)');
      // v2 브랜드(docs/NAME_CARD_V2_DESIGN.md 결정 1) — 워크스페이스 기본 브랜드를 붙이고 다시 본다: 브랜드 id·워크스페이스 id·종류 칸 0
      require('child_process').execSync(`node -e "require('dotenv').config();const M=require('./models');(async()=>{const b=await M.Brand.findOne({where:{owner_kind:'business',business_id:${Number(ctx.businessId)},is_default:true}});if(b)await M.NameCardBrand.create({card_id:${id},brand_id:b.id,sort_order:0});process.exit(0)})().catch(e=>{console.error(e.message);process.exit(1)});"`, { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 30000 });
      const pub2 = await http('GET', `${BACKEND}/api/name-cards/public/${tok}`);
      const raw2 = JSON.stringify(pub2);
      if (!pub2.data || !Array.isArray(pub2.data.brands) || pub2.data.brands.length !== 1) throw new Error('브랜드를 붙였는데 공개 응답 brands 가 1개가 아니다 — 대조군 실패');
      if (/"(owner_kind|business_id|brand_id|is_default)"/.test(raw2) || /"id"\s*:/.test(JSON.stringify(pub2.data.brands))) throw new Error('공개 응답 brands 에 id·워크스페이스·종류 칸이 있다');
      return '공개 응답 — 토큰·user_id·명함 이름 0 · 이름·회사 유지 · 브랜드 1(id 칸 0)';
    } finally {
      require('child_process').execSync(`node -e "require('dotenv').config();const {sequelize}=require('./config/database');(async()=>{await sequelize.query('DELETE FROM name_cards WHERE id=${id} AND label=\\'${label}\\'');${was ? '' : `await sequelize.query('UPDATE users SET email_verified_at=NULL WHERE id=${uid}');`}process.exit(0)})();"`, { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 30000 });
    }
  });

  // ★ 2026-10-22 고객 담당자(docs/NAME_CARD_V3_STRATEGY.md 9절 결정 2) — 담당자 응답은 contactView 화이트리스트다.
  //   테넌트 키·만든 사람·명함 출처 id 가 실리면 모델을 통째로 내보낸 것이다. 대조군: 넣은 이름·이메일은 그대로 온다.
  test('secrets', '고객 담당자 응답에 내부 칸(business_id·created_by·source_card_id)이 실리지 않는다', async () => {
    await setup();
    const H = { Authorization: `Bearer ${ctx.token}`, 'Content-Type': 'application/json' };
    const tag = `hc-contact-${Date.now()}`;
    const c = await http('POST', `${BACKEND}/api/clients/${ctx.businessId}/managed`, { headers: H, body: { name: tag, company_name: tag }, expectStatus: 201 });
    const cid = c && c.data && c.data.id;
    if (!cid) throw new Error('검사용 고객을 만들지 못했다 — 준비 실패');
    try {
      await http('POST', `${BACKEND}/api/sale/${ctx.businessId}/clients/${cid}/contacts`, { headers: H, body: { name: `${tag}-p`, email: `${tag}@example.com` }, expectStatus: 201 });
      const list = await http('GET', `${BACKEND}/api/sale/${ctx.businessId}/clients/${cid}/contacts`, { headers: H });
      const raw = JSON.stringify(list);
      for (const k of ['business_id', 'created_by', 'source_card_id']) if (raw.includes(`"${k}"`)) throw new Error(`담당자 응답에 ${k} 칸이 실려 있다`);
      if (!raw.includes(`${tag}@example.com`)) throw new Error('넣은 담당자가 응답에 없다 — 빈 응답으로 거짓 통과');
      return `담당자 ${(list.data || []).length}행 — 내부 칸 0 · 이름·이메일 유지`;
    } finally {
      require('child_process').execSync(`node -e "require('dotenv').config();const {sequelize}=require('./config/database');sequelize.query('DELETE FROM clients WHERE id=${Number(cid)} AND display_name=\\'${tag}\\'').then(()=>process.exit(0));"`, { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 30000 });
    }
  });

  // ★ 2026-10-04 AI 에이전트 M3-a(설계 docs/AI_AGENT_M3_DESIGN.md §7.1) — 메일 도구 응답이 계정 자격증명·동기화 오류 원문
  //   (호스트·아이디가 들어 있다)·본문 HTML·공유 토큰을 싣지 않는다. 메일 계정 모델은 비밀 칸이 많아(IMAP/SMTP 암호·OAuth 토큰)
  //   통째로 내보내는 순간 전부 나간다. 판정은 응답 원문 문자열 + «쓸 필드는 그대로 온다» 대조군.
  test('secrets', 'AI 앱 메일 도구 응답에 계정 자격증명·오류 원문·본문 HTML 이 실리지 않는다', async () => {
    await setup();
    const run = (code) => execSync(`node -e "${code}"`, { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 30000 });
    const made = run(`require('dotenv').config();const M=require('./models');const g=require('./services/agent_oauth/grants');(async()=>{`
      + `const r=await M.AgentGrant.create({user_id:${Number(ctx.userId)},business_id:${Number(ctx.businessId)},client_id:'health-secrets',provider:'local',scopes:['tasks:read','mail:read'],activated_at:new Date()});`
      + `process.stdout.write('<<'+JSON.stringify({id:r.id,t:g.signAccess(r)}));process.exit(0);})().catch(e=>{process.stdout.write('<<'+JSON.stringify({err:e.message}));process.exit(0);});`);
    const fx = JSON.parse(made.slice(made.indexOf('<<') + 2));
    if (fx.err) throw new Error(`grant 픽스처 실패: ${fx.err}`);
    try {
      const callTool = async (name, args) => {
        const r = await fetch('http://127.0.0.1:3005/agent/mcp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${fx.t}` },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
        });
        return r.text();
      };
      const raw = (await callTool('list_mail_accounts', {})) + (await callTool('search_mail', { page_size: 5 }));
      for (const bad of ['imap_password', 'smtp_password', 'oauth_access', 'oauth_refresh', 'last_sync_error', 'body_html', 'share_token', 'imap_username', 'smtp_username']) {
        if (raw.includes(bad)) throw new Error(`메일 도구 응답에 ${bad} 가 실려 있다`);
      }
      if (!/synced_at/.test(raw) || !/account_id/.test(raw)) throw new Error('응답에 account_id·synced_at 도 없다 — 통째로 비었을 가능성(거짓 통과) 또는 MCP 꺼짐');
      return '목록·검색 원문 — 비밀 칸 0 · 쓸 필드 유지';
    } finally {
      run(`require('dotenv').config();const M=require('./models');M.AgentGrant.destroy({where:{id:${Number(fx.id)},client_id:'health-secrets'}}).then(()=>process.exit(0));`);
    }
  });

  // ★ 2026-10-22 SNS 발송(docs/SNS_PUBLISH_DESIGN.md §11 지적 13) — 연결 계정 응답에 채널 토큰이 실리면 안 된다.
  //   토큰은 *_enc 암호문이고 전역 toJSON 이 내린다 — 보유 여부(token_set)는 서버가 인스턴스에서 만든다.
  //   대조군: 넣은 display_name 은 그대로 오고 token_set 은 true 다(빈 응답으로 거짓 통과하지 않게).
  test('secrets', 'SNS 연결 계정 응답에 채널 토큰이 실리지 않는다', async () => {
    if (!BACKEND.startsWith('http://localhost')) return true;
    const run = (code) => execSync(`node -e "${code}"`, { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 30000 });
    const plain = `hc-social-tok-${Date.now()}`;
    const name = `hc-social-${Date.now()}`;
    const made = run(`require('dotenv').config();const M=require('./models');const enc=require('./services/encryption');const jwt=require('jsonwebtoken');(async()=>{`
      + `const u=await M.User.findOne({where:{platform_role:'platform_admin',status:'active'},order:[['id','ASC']]});`
      + `const a=await M.SocialAccount.create({provider:'threads',external_id:'${name}',display_name:'${name}',access_token_enc:enc.encrypt('${plain}'),refresh_token_enc:enc.encrypt('${plain}-r'),status:'active'});`
      // 2026-12-12 유튜브(SNS_AUTOPILOT §8-11) — 갱신 토큰(오래 사는 올리기 권한)을 가진 계정도 같은 원문 검사
      + `const y=await M.SocialAccount.create({provider:'youtube',external_id:'${name}-yt',display_name:'${name}-yt',access_token_enc:enc.encrypt('${plain}-ya'),refresh_token_enc:enc.encrypt('${plain}-yr'),token_expires_at:new Date(Date.now()+3600000),status:'active'});`
      + `process.stdout.write('<<'+JSON.stringify({id:a.id,yid:y.id,t:jwt.sign({userId:u.id,id:u.id},process.env.JWT_SECRET,{expiresIn:'10m'})}));process.exit(0);})().catch(e=>{process.stdout.write('<<'+JSON.stringify({err:e.message}));process.exit(0);});`);
    const fx = JSON.parse(made.slice(made.indexOf('<<') + 2));
    if (fx.err) throw new Error(`계정 픽스처 실패: ${fx.err}`);
    try {
      const H = { Authorization: `Bearer ${fx.t}` };
      const raw = JSON.stringify(await http('GET', `${BACKEND}/api/admin/social/accounts`, { headers: H }))
        + JSON.stringify(await http('GET', `${BACKEND}/api/admin/social/overview`, { headers: H }))
        // 단계 2(2026-12-06) — 자동 발송 설정 응답도 같은 원문 검사(앱 비밀값·토큰 0)
        + JSON.stringify(await http('GET', `${BACKEND}/api/admin/social/ready`, { headers: H }));
      if (raw.includes(plain)) throw new Error('계정 응답에 토큰 원문이 있다');
      if (/client_secret|CLIENT_SECRET/.test(raw)) throw new Error('응답에 앱 비밀값 칸이 있다');
      // 2026-12-13 인스타그램 통합 로그인(SNS_LANG_CAROUSEL §1.1) — Meta 앱 시크릿·구성 ID 원문도 응답에 없다(app_configured 불리언만)
      const envVals = (() => { try { return require('/opt/planq/dev-backend/node_modules/dotenv').parse(fs.readFileSync('/opt/planq/dev-backend/.env')); } catch { return {}; } })();
      for (const k of ['SOCIAL_META_APP_SECRET', 'SOCIAL_INSTAGRAM_CONFIG_ID']) if (envVals[k] && envVals[k].length >= 4 && raw.includes(envVals[k])) throw new Error(`응답에 ${k} 원문이 있다`);
      if (/config_id|CONFIG_ID|META_APP_SECRET/.test(raw)) throw new Error('응답에 구성 ID·Meta 앱 시크릿 칸이 있다');
      if (/_token_enc|access_token|refresh_token/.test(raw)) throw new Error('계정 응답에 토큰 칸이 실려 있다');
      if (!raw.includes(name)) throw new Error('넣은 계정 이름이 응답에 없다 — 빈 응답으로 거짓 통과');
      if (!raw.includes(`${name}-yt`)) throw new Error('유튜브 계정 이름이 응답에 없다 — 빈 응답으로 거짓 통과');
      if (!raw.includes('"token_set":true')) throw new Error('token_set 이 true 가 아니다 — 보유 표시가 죽었다');
      return '계정·개요·자동 발송 설정 원문(유튜브 갱신 토큰 계정 포함) — 토큰·앱 비밀 0 · 이름·token_set 유지';
    } finally {
      run(`require('dotenv').config();const M=require('./models');M.SocialAccount.destroy({where:{id:[${Number(fx.id)},${Number(fx.yid)}],external_id:['${name}','${name}-yt']}}).then(()=>process.exit(0));`);
    }
  });

  // 상황판 열쇠(machine_keys) — 자동 운영 개요 응답에 열쇠 해시가 실리지 않는다(2026-12-19, docs/SNS_MARKETING_STRATEGY.md F3-8 ⓒ).
  //   대조군: 넣은 열쇠 이름은 응답에 있다(빈 응답의 거짓 통과 차단). 열쇠 값은 발급 응답에만 — 여기서는 해시 원문·칸 이름을 본다.
  test('secrets', '자동 운영 개요 응답에 상황판 열쇠 해시가 실리지 않는다', async () => {
    if (!BACKEND.startsWith('http://localhost')) return true;
    const run = (code) => execSync(`node -e "${code}"`, { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 30000 });
    const name = `hc-key-${Date.now()}`;
    const made = run(`require('dotenv').config();const M=require('./models');const mk=require('./services/content/machineKeys');const jwt=require('jsonwebtoken');(async()=>{`
      + `const u=await M.User.findOne({where:{platform_role:'platform_admin',status:'active'},order:[['id','ASC']]});`
      + `const k=await mk.issue({userId:u.id,name:'${name}',allowIps:['127.0.0.1']});const row=await M.MachineKey.findByPk(k.id);`
      + `process.stdout.write('<<'+JSON.stringify({id:k.id,h:row.token_hash,v:k.token,t:jwt.sign({userId:u.id,id:u.id},process.env.JWT_SECRET,{expiresIn:'10m'})}));process.exit(0);})().catch(e=>{process.stdout.write('<<'+JSON.stringify({err:e.message}));process.exit(0);});`);
    const fx = JSON.parse(made.slice(made.indexOf('<<') + 2));
    if (fx.err) throw new Error(`열쇠 픽스처 실패: ${fx.err}`);
    try {
      const raw = JSON.stringify(await http('GET', `${BACKEND}/api/admin/content-supply/overview`, { headers: { Authorization: `Bearer ${fx.t}` } }));
      if (raw.includes(fx.h) || raw.includes(fx.v)) throw new Error('개요 응답에 열쇠 해시·값 원문이 있다');
      if (/token_hash/.test(raw)) throw new Error('개요 응답에 token_hash 칸이 있다');
      if (!raw.includes(name)) throw new Error('넣은 열쇠 이름이 응답에 없다 — 빈 응답으로 거짓 통과');
      return '자동 운영 개요 원문 — 열쇠 해시·값 0 · 이름 유지';
    } finally {
      run(`require('dotenv').config();const M=require('./models');M.MachineKey.destroy({where:{id:${Number(fx.id)},name:'${name}'}}).then(()=>process.exit(0));`);
    }
  });

  // 고객 홈 «자료» 칸 · Q info 공개 링크 — 비밀(secret) 칸 값이 나가지 않는다(2026-10-23, docs/CLIENT_QINFO_VIEW_DESIGN.md ②).
  //   대조군: 같은 자료의 text 칸 값은 그대로 온다(통째로 빈 응답의 거짓 통과 차단).
  test('secrets', '고객 홈 자료·Q info 공개 링크에 비밀 칸 값·작성자·범위 칸이 실리지 않는다', async () => {
    if (!BACKEND.startsWith('http://localhost')) return true;
    const run = (code) => execSync(`node -e "${code}"`, { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 30000 });
    const stamp = Date.now();
    const secret = `hc-kbsecret-${stamp}`;
    const plain = `hc-kbplain-${stamp}`;
    const tok = `hckbshare${stamp}`;
    const made = run(`require('dotenv').config();const M=require('./models');const jwt=require('jsonwebtoken');(async()=>{`
      + `const c=await M.Client.findOne({where:{business_id:6,status:'active',user_id:{[require('sequelize').Op.ne]:null}},order:[['id','ASC']]});`
      + `const d=await M.KbDocument.create({business_id:6,title:'hc-kb-${stamp}',source_type:'manual',body:'<p>x</p>',status:'ready',uploaded_by:c.user_id,scope:'client',client_id:c.id,vlevel:'L4',security_level:'general',`
      + `custom_columns:[{id:'s1',name:'pw',type:'secret'},{id:'t1',name:'memo',type:'text'}],custom_values:{s1:'${secret}',t1:'${plain}'},share_token:'${tok}',shared_at:new Date()});`
      + `process.stdout.write('<<'+JSON.stringify({id:d.id,t:jwt.sign({userId:c.user_id},process.env.JWT_SECRET,{expiresIn:'10m'})}));process.exit(0);})().catch(e=>{process.stdout.write('<<'+JSON.stringify({err:e.message}));process.exit(0);});`);
    const fx = JSON.parse(made.slice(made.indexOf('<<') + 2));
    if (fx.err) throw new Error(`자료 픽스처 실패: ${fx.err}`);
    try {
      const H = { Authorization: `Bearer ${fx.t}`, 'X-Workspace-Id': '6' };
      const home = JSON.stringify(await http('GET', `${BACKEND}/api/client-home/6/info/${fx.id}`, { headers: H }))
        + JSON.stringify(await http('GET', `${BACKEND}/api/client-home/6/info`, { headers: H }));
      const pub = JSON.stringify(await http('GET', `${BACKEND}/api/kb-documents/public/by-token/${tok}`));
      if (home.includes(secret)) throw new Error('고객 홈 자료 응답에 비밀 칸 값이 있다');
      if (/uploaded_by|client_ids|"vlevel"|"tags"/.test(home)) throw new Error('고객 홈 자료 응답에 작성자·범위 칸이 있다');
      if (pub.includes(secret)) throw new Error('공개 링크 응답에 비밀 칸 값이 있다');
      if (!home.includes(plain) || !pub.includes(plain)) throw new Error('text 칸 값이 응답에 없다 — 빈 응답으로 거짓 통과');
      return '고객 홈·공개 링크 원문 — 비밀 값 0 · 범위 칸 0 · text 값 유지';
    } finally {
      run(`require('dotenv').config();const M=require('./models');M.KbDocument.destroy({where:{id:${Number(fx.id)},title:'hc-kb-${stamp}'},force:true}).then(()=>process.exit(0));`);
    }
  });

  // 워크스페이스 백업 구조 데이터 — 토큰·비밀 칸 값·«나만 보기» 가 CSV/JSON 에 실리지 않는다(2026-10-23, docs/TRUST_SERVICES_DESIGN.md D3).
  //   대조군: 같은 워크스페이스의 공개 업무 제목은 그대로 들어간다(통째로 빈 백업의 거짓 통과 차단).
  // ★ 2026-10-29 피드백 AI 조사(docs/FEEDBACK_AI_TRIAGE_DESIGN.md) — ai_triage* 는 플랫폼관리자 전용.
  //   보고자 /mine · 계정 내보내기(data-export) 에 실리면 고객이 우리 쪽 판단(원인·파일 경로)을 본다.
  //   /mine 은 화이트리스트라 새 칸이 생겨도 안 새지만, 누가 exclude 로 되돌리면 조용히 샌다 — 응답 원문으로 판정.
  test('secrets', '피드백 AI 조사 칸이 보고자·계정 내보내기에 실리지 않는다(관리자 상세엔 있음)', async () => {
    if (!BACKEND.startsWith('http://localhost')) return true;
    const run = (code) => execSync(`node -e "${code}"`, { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 120000 });
    const stamp = Date.now();
    const out = run(`require('dotenv').config();const M=require('./models');const T=require('./services/authTokens');(async()=>{`
      + `const c=await M.User.findOne({where:{email:'client@test.planq.kr'}});const a=await M.User.findOne({where:{email:'admin@test.planq.kr'}});`
      + `const f=await M.FeedbackItem.create({user_id:c.id,business_id:6,kind:'feedback',category:'bug',title:'[health] triage ${stamp}',body:'x'});`
      + `await f.update({ai_triage:{verdict:'needs_fix',summary:'hctriage${stamp}',head:'abcdef1'},ai_triage_verdict:'needs_fix',ai_triage_at:new Date()});`
      + `console.log('OUT='+JSON.stringify({id:f.id,cid:c.id,ct:T.generateAccessToken(c),at:T.generateAccessToken(a)}));process.exit(0)})().catch(e=>{console.error(e.message);process.exit(1)})`);
    const o = JSON.parse(out.split('\n').find((l) => l.startsWith('OUT=')).slice(4));
    try {
      const mine = await http('GET', `${BACKEND}/api/feedback/mine`, { headers: { Authorization: `Bearer ${o.ct}` } });
      const exp = await http('GET', `${BACKEND}/api/admin/users/${o.cid}/data-export`, { headers: { Authorization: `Bearer ${o.at}` } });
      const raw = JSON.stringify(mine) + JSON.stringify(exp);
      if (raw.includes('ai_triage') || raw.includes(`hctriage${stamp}`)) throw new Error('보고자 /mine 또는 data-export 에 AI 조사 칸이 있다');
      // 양성 대조군 — 그 건이 두 응답에 실제로 있고, 관리자 상세에는 조사 본문이 있다(빈 응답 거짓 통과 막기)
      const inMine = JSON.stringify(mine).includes(`[health] triage ${stamp}`);
      const inExp = JSON.stringify(exp).includes(`[health] triage ${stamp}`);
      const det = await http('GET', `${BACKEND}/api/feedback/admin?id=${o.id}`, { headers: { Authorization: `Bearer ${o.at}` } });
      const inDet = JSON.stringify(det).includes(`hctriage${stamp}`);
      if (!inMine || !inExp || !inDet) throw new Error(`대조군 실패 — /mine ${inMine} · export ${inExp} · 관리자 상세 ${inDet}`);
      return '/mine·data-export 조사 칸 0 · 관리자 상세엔 있음';
    } finally { run(`require('dotenv').config();const M=require('./models');M.FeedbackItem.destroy({where:{id:${o.id}}}).then(()=>process.exit(0))`); }
  });

  // ★ 2026-11-15 문의·피드백 접수 확인(docs/FEEDBACK_AUTOREPLY_BOARD_DESIGN.md §1 · services/feedbackAck) —
  //   최상위 제출 → 제출자 알림 1건 + ack_sent_at, 답 칸(admin_response·responded_at)·상태는 그대로.
  //   보내지 않는 경우(후속 글·플랫폼관리자) → 0건. 제외 조건을 빼면 이 검사가 빨갛게 된다(2026-11-15 반증 확인).
  test('external', '문의·피드백 접수 확인 — 최상위 1건 · 후속 글·플랫폼관리자 0건 · 답 칸 그대로', async () => {
    if (!BACKEND.startsWith('http://localhost')) return true;
    const run = (code) => execSync(`node -e "${code}"`, { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 120000 });
    const stamp = Date.now();
    const out = run(`require('dotenv').config();const M=require('./models');const T=require('./services/authTokens');(async()=>{`
      + `const c=await M.User.findOne({where:{email:'client@test.planq.kr'}});const a=await M.User.findOne({where:{email:'admin@test.planq.kr'}});`
      + `console.log('OUT='+JSON.stringify({cid:c.id,aid:a.id,ct:T.generateAccessToken(c),at:T.generateAccessToken(a)}));process.exit(0)})().catch(e=>{console.error(e.message);process.exit(1)})`);
    const o = JSON.parse(out.split('\n').find((l) => l.startsWith('OUT=')).slice(4));
    const ids = [];
    let verified0 = null;
    const post = async (tok, body) => {
      const r = await http('POST', `${BACKEND}/api/feedback`, { headers: { Authorization: `Bearer ${tok}` }, body, expectStatus: 201 });
      const id = r && (r.data ? r.data.id : (r.body && r.body.data && r.body.data.id));
      if (id) ids.push(id); return id;
    };
    try {
      const top = await post(o.ct, { kind: 'inquiry', title: `[health] ack ${stamp}`, body: 'x', business_id: 6 });
      const adm = await post(o.at, { kind: 'feedback', title: `[health] ack-admin ${stamp}`, body: 'x' });
      if (!top || !adm) throw new Error('제출 id 를 못 읽음');
      // 후속 글은 답이 있어야 쓸 수 있다 — 시험 답을 DB 로 단다(답 알림 경로 밖)
      run(`require('dotenv').config();const M=require('./models');M.FeedbackItem.update({admin_response:'hc',responded_at:new Date()},{where:{id:${Number(top)}}}).then(()=>process.exit(0))`);
      const fup = await post(o.ct, { parent_id: top, body: `[health] ack-followup ${stamp}` });
      // 메일 인증 안 한 계정 — 종 알림은 가되 메일은 0(가입 직후 토큰으로 남의 주소에 자유 문구 메일을 보내던 구멍, 2026-11-15 Fable FAIL).
      //   시험 고객 계정의 인증 시각을 잠깐 비우고(아래 finally 에서 되돌림) 제출한다.
      const vOut = run(`require('dotenv').config();const M=require('./models');M.User.findByPk(${o.cid},{attributes:['id','email_verified_at']}).then(u=>{console.log('V='+(u.email_verified_at?new Date(u.email_verified_at).toISOString():''));return M.User.update({email_verified_at:null},{where:{id:${o.cid}}})}).then(()=>process.exit(0))`);
      verified0 = (vOut.split('\n').find((l) => l.startsWith('V=')) || 'V=').slice(2);
      const unv = await post(o.ct, { kind: 'feedback', title: `[health] ack-unverified ${stamp}`, body: 'x', business_id: 6 });
      await new Promise((r) => setTimeout(r, 2500));
      const res = run(`require('dotenv').config();const M=require('./models');(async()=>{const n=(u,id)=>M.Notification.count({where:{user_id:u,entity_type:'feedback_item',entity_id:id}});`
        + `const t=await M.FeedbackItem.findByPk(${Number(top)});`
        + `const ml=(k)=>M.EmailLog.count({where:{template:'notify:planq_support',to_email:'client@test.planq.kr',subject:{[require('sequelize').Op.like]:'%'+k+' ${stamp}%'}}});`
        + `console.log('R='+JSON.stringify({top:await n(${o.cid},${Number(top)}),ack:!!t.ack_sent_at,st:t.status,fup:await n(${o.cid},${Number(fup)}),adm:await n(${o.aid},${Number(adm)}),`
        + `unv:await n(${o.cid},${Number(unv)}),unvMail:await ml('ack-unverified'),topMail:await ml('ack')}));process.exit(0)})()`);
      const r = JSON.parse(res.split('\n').find((l) => l.startsWith('R=')).slice(2));
      if (r.top !== 1 || !r.ack) throw new Error(`최상위 접수 확인 ${r.top}건·ack ${r.ack} (기대 1·true)`);
      if (r.st !== 'pending') throw new Error(`상태가 바뀜: ${r.st}`);
      if (r.fup !== 0) throw new Error(`후속 글에 접수 확인 ${r.fup}건`);
      if (r.adm !== 0) throw new Error(`플랫폼관리자 제출에 접수 확인 ${r.adm}건`);
      if (r.unv !== 1) throw new Error(`미인증 계정 접수 확인 종 알림 ${r.unv}건 (기대 1)`);
      if (r.unvMail !== 0) throw new Error(`미인증 계정에 접수 확인 메일 기록 ${r.unvMail}건 (기대 0)`);
      // 대조군 — 인증된 계정의 최상위 건은 메일 기록이 있다(dev 는 skipped 로 남는다). 없으면 위 0 이 거짓 통과일 수 있다.
      if (r.topMail < 1) throw new Error('대조군 실패 — 인증 계정 접수 확인 메일 기록이 0 (메일 기록 경로가 안 돈다)');
      return '최상위 1 · 후속 0 · 관리자 0 · 미인증 메일 0(종 1) · 상태 pending';
    } finally {
      if (verified0 !== null) run(`require('dotenv').config();const M=require('./models');M.User.update({email_verified_at:${verified0 ? `new Date('${verified0}')` : 'null'}},{where:{id:${o.cid}}}).then(()=>process.exit(0))`);
      if (ids.length) run(`require('dotenv').config();const M=require('./models');(async()=>{await M.Notification.destroy({where:{entity_type:'feedback_item',entity_id:[${ids.map(Number).join(',')}]}});await M.FeedbackItem.destroy({where:{id:[${ids.map(Number).join(',')}]}});process.exit(0)})()`);
    }
  });

  test('secrets', '워크스페이스 백업(CSV·JSON)에 토큰·비밀 칸 값·나만 보기 항목이 실리지 않는다', async () => {
    if (!BACKEND.startsWith('http://localhost')) return true;
    const run = (code) => execSync(`node -e "${code}"`, { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 120000 });
    const stamp = Date.now();
    const out = run(`require('dotenv').config();const M=require('./models');const fs=require('fs');const os=require('os');const path=require('path');(async()=>{`
      + `const u=await M.BusinessMember.findOne({where:{business_id:6,role:'owner'}});const ids={};`
      + `const t1=await M.Task.create({business_id:6,title:'hc-bk-plain-${stamp}',created_by:u.user_id,vlevel:'L3',status:'not_started',share_token:'hcbkshare${stamp}'});ids.t1=t1.id;`
      + `const t2=await M.Task.create({business_id:6,title:'hc-bk-private-${stamp}',created_by:u.user_id,assignee_id:u.user_id,vlevel:'L1',status:'not_started'});ids.t2=t2.id;`
      + `const c=await M.Client.create({business_id:6,display_name:'hc-bk-client-${stamp}',status:'prospect',invite_token:'hcbkinvite${stamp}'});ids.c=c.id;`
      + `const d=await M.KbDocument.create({business_id:6,title:'hc-bk-kb-${stamp}',source_type:'manual',body:'x',status:'ready',uploaded_by:u.user_id,scope:'workspace',vlevel:'L3',security_level:'general',custom_columns:[{id:'s1',name:'pw',type:'secret'}],custom_values:{s1:'hcbksecret${stamp}'}});ids.d=d.id;`
      + `const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hcbk-'));let all='';let err=null;`
      + `try{const tb=await require('./services/exportSerializers').writeWorkspaceData(6,dir);for(const t of tb){all+=fs.readFileSync(t.csvPath,'utf8')+fs.readFileSync(t.jsonPath,'utf8');}}catch(e){err=e.message;}`
      + `fs.rmSync(dir,{recursive:true,force:true});`
      + `await M.Task.destroy({where:{id:[ids.t1,ids.t2]},force:true});await M.Client.destroy({where:{id:ids.c},force:true});await M.KbDocument.destroy({where:{id:ids.d},force:true});`
      + `process.stdout.write('<<'+JSON.stringify({err,plain:all.includes('hc-bk-plain-${stamp}'),priv:all.includes('hc-bk-private-${stamp}'),share:all.includes('hcbkshare${stamp}'),invite:all.includes('hcbkinvite${stamp}'),secret:all.includes('hcbksecret${stamp}'),kb:all.includes('hc-bk-kb-${stamp}')}));process.exit(0);`
      + `})().catch(e=>{process.stdout.write('<<'+JSON.stringify({err:e.message}));process.exit(0);});`);
    const r = JSON.parse(out.slice(out.lastIndexOf('<<') + 2));
    if (r.err) throw new Error(`백업 픽스처 실패: ${r.err}`);
    if (r.share || r.invite) throw new Error('백업에 공유·초대 토큰이 있다');
    if (r.secret) throw new Error('백업에 Q info 비밀 칸 값이 있다');
    if (r.priv) throw new Error('백업에 «나만 보기» 업무가 있다');
    if (!r.plain || !r.kb) throw new Error('공개 업무·Q info 가 백업에 없다 — 빈 백업으로 거짓 통과');
    return '백업 CSV·JSON — 토큰 0 · 비밀 값 0 · 나만 보기 0 · 공개 항목 유지';
  });
}

function defineDateOnlyTests() {
  // 근태 자정 분할 — 살아 있는 측정이 자정을 걸치면 어제 24:00 퇴근 + 오늘 00:00 출근(측정 유지),
  //   죽은 세션은 분할하지 않는다(대조군). 지난 날짜·주입한 «지금» 으로 서비스 함수를 직접 부르고 행은 지운다.
  test('attnmidnight', '자정을 넘겨 일하면 어제 24:00 퇴근 + 오늘 00:00 출근으로 이어진다 (①·④·좀비 대조군)', async () => {
    const { execSync } = require('child_process');
    if (!ctx.token) await setup();
    if (!ctx.businessId || !ctx.userId) throw new Error('health-check 계정 컨텍스트 없음');
    const out = execSync(`node scripts/check-attendance-midnight.js ${Number(ctx.businessId)} ${Number(ctx.userId)}`,
      { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 60000 });
    const info = JSON.parse(out.slice(out.lastIndexOf('<<') + 2));
    const bad = info.checks.filter((c) => !c.ok).map((c) => c.name);
    if (!info.ok) throw new Error(`실패: ${bad.join(' · ') || '검사 0건'}`);
    return `${info.checks.length}검사 통과`;
  });

  test('dateonly', 'DATEONLY 비교 전 정규화 (dev/운영 타입 차이)', async () => {
    // ★ DB 조회는 백엔드 cwd 의 별도 프로세스로 — 이 스크립트에는 DB 환경변수가 없다(다른 검사와 동일 패턴).
    const { execSync } = require('child_process');
    const out = execSync(
      `node -e "require('dotenv').config();const{Sequelize}=require('sequelize');`
      + `const s=new Sequelize(process.env.DB_NAME,process.env.DB_USER,process.env.DB_PASSWORD,`
      + `{host:process.env.DB_HOST,dialect:'mysql',logging:false});`
      + `const T=s.define('tasks',{due_date:{type:require('sequelize').DataTypes.DATEONLY}},{tableName:'tasks',timestamps:false});`
      + `(async()=>{const r=await T.findOne({where:{due_date:{[require('sequelize').Op.ne]:null}},attributes:['due_date']});`
      + `const v=r&&r.due_date;`
      + `process.stdout.write('<<'+JSON.stringify({kind:v===null||v===undefined?'null':(typeof v==='string'?'string':(v instanceof Date?'Date':typeof v)),raw:v===null||v===undefined?null:String(v)}));`
      + `process.exit(0);})().catch(e=>{process.stdout.write('<<'+JSON.stringify({err:e.message}));process.exit(0);});"`,
      { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 30000 },
    );
    const info = JSON.parse(out.slice(out.indexOf('<<') + 2));
    if (info.err) throw new Error(`DB 조회 실패: ${info.err}`);
    if (info.kind === 'null') return '검사할 due_date 행 없음 (건너뜀)';

    // 정규화 함수가 두 타입을 같은 결과로 만드는가.
    //   ★ 2026-09-10 — 이 검사가 소스를 **정규식으로 긁어 eval** 하고 있었다. 그래서 함수를
    //     `utils/dateOnly.js` 로 옮기자 검사가 "함수가 없다" 며 죽었다. 검사가 **구현 위치**에
    //     묶여 있으면 정리를 할 때마다 빨간불이 난다. 이제 모듈을 그대로 require 한다 —
    //     실제 코드가 쓰는 것과 **같은 함수**를 재는 것이므로 더 정확하기도 하다.
    let norm;
    try {
      ({ dateOnlyOf: norm } = require('/opt/planq/dev-backend/utils/dateOnly'));
    } catch (e) {
      throw new Error(`utils/dateOnly.dateOnlyOf 를 못 불러왔다 — 정규화 없이 비교하면 운영에서만 깨진다 (${e.message})`);
    }
    if (typeof norm !== 'function') throw new Error('utils/dateOnly.dateOnlyOf 가 함수가 아니다');
    // 실제 소비처가 그 함수를 쓰고 있는가 (지역 사본으로 되돌아가면 다시 갈라진다)
    const users = ['/opt/planq/dev-backend/services/recurringTaskGenerator.js',
                   '/opt/planq/dev-backend/services/actions/task_actions.js'];
    for (const f of users) {
      if (!fs.readFileSync(f, 'utf8').includes("require('../utils/dateOnly')")
        && !fs.readFileSync(f, 'utf8').includes("require('../../utils/dateOnly')")) {
        throw new Error(`${f.split('/').pop()} 가 utils/dateOnly 를 쓰지 않는다 — 정규화가 다시 갈라졌다`);
      }
    }
    const a1 = norm('2026-08-28');
    const a2 = norm(new Date('2026-08-28T00:00:00.000Z'));
    if (a1 !== '2026-08-28' || a2 !== '2026-08-28') throw new Error(`정규화 불일치 — string→${a1} / Date→${a2}`);

    // 실제 DB 가 주는 값도 통과하는가 + 정규화 없이 비교하면 깨지는지 같이 본다(양성 대조군)
    const normalized = norm(info.kind === 'Date' ? new Date(info.raw) : info.raw);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(normalized))) {
      throw new Error(`DB 값 정규화 실패 — ${info.kind} ${JSON.stringify(info.raw)} → ${JSON.stringify(normalized)}`);
    }
    const naive = String(info.raw).slice(0, 10);
    return `DB 가 주는 타입 = ${info.kind}${naive !== normalized ? ' · 정규화 없이 비교하면 깨진다(이 검사가 막는 것)' : ''}`;
  });
}

function defineRealtimeTests() {
  test('realtime', '신규 socket 이 business room 에 auto-join (숫자 뱃지 실시간)', async () => {
    let io;
    try {
      io = require(require.resolve('socket.io-client', { paths: ['/opt/planq/dev-frontend/node_modules'] })).io;
    } catch {
      try { io = require('socket.io-client').io; } catch {
        throw new Error('socket.io-client 모듈 없음 — 실시간 가드 실행 불가 (dev-frontend/node_modules 확인)');
      }
    }
    const s = io(BACKEND, { auth: { token: ctx.token }, transports: ['websocket'], reconnection: false });
    try {
      await new Promise((res, rej) => {
        s.on('connect', res);
        s.on('connect_error', (e) => rej(new Error('connect_error: ' + e.message)));
        setTimeout(() => rej(new Error('connect timeout')), 5000);
      });
      // ★ join:business 를 일부러 emit 하지 않음 — 서버 auto-join 만으로 room 에 들어가야 한다.
      await new Promise((r) => setTimeout(r, 700));
      const rooms = await new Promise((res, rej) => {
        const to = setTimeout(() => rej(new Error('debug:rooms ack 없음 — server debug:rooms 핸들러 확인')), 3000);
        s.emit('debug:rooms', (list) => { clearTimeout(to); res(list || []); });
      });
      const want = `business:${ctx.businessId}`;
      if (!rooms.includes(want)) {
        throw new Error(`socket 이 ${want} 에 auto-join 안 됨 (rooms=${JSON.stringify(rooms)}). ` +
          `server.js autoJoinUserBusinesses 회귀 → message:new 미수신 → 숫자 뱃지 실시간 깨짐`);
      }
      return true;
    } finally {
      s.close();
    }
  });
}

// ============================================
// 카테고리: money — 돈·구독(0-A) · 청구 정합(0-B)  (docs/FIX_0AB_MONEY_DESIGN.md §5)
// ============================================
//   픽스처는 scripts/health-money.js 가 1회용 워크스페이스를 만들어 돌리고 끝에 그 행을 지운다.
//   각 검사는 양성 대조군(결함을 되살렸을 때 판정이 뒤집히는가)을 같이 잰다 — 결과 문자열에 적힌다.
function runMoneyCase(name) {
  const out = execSync(
    `node /opt/planq/scripts/health-money.js ${name} ${ctx.token} ${Number(ctx.userId)} ${BACKEND}`,
    { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 180000, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const line = out.split('\n').reverse().find((l) => l.startsWith('@@'));
  if (!line) throw new Error(`픽스처 결과 없음 — 거짓 통과 방지 위해 실패 처리 (${name})`);
  const r = JSON.parse(line.slice(2));
  if (r.cleanup_error) throw new Error(`픽스처 정리 실패: ${r.cleanup_error}`);
  if (!r.ok) throw new Error(r.error);
  return r.detail;
}

// ============================================
// 카테고리: drivesync — Drive(파인더) 지우기·고치기 반영 (docs/GDRIVE_FINDER_EDIT_SYNC_DESIGN.md §4.6)
// ============================================
//   픽스처 scripts/health-drive-sync.js 가 ws 6 에 시험 행을 만들어 **가짜 Changes** 를 넣고 끝에 지운다(실 Drive 불필요).
//   지우면 안 되는 것(접근 상실·폴더째·쌍둥이·고친 뒤 못 받은 지움·에코)이 안 지워지는가 + 가드를 끄면 뒤집히는가.
test('drivesync', 'Drive 지움·고침 반영 — 분기표·에코·동시 처리', () => {
  const out = execSync('node /opt/planq/scripts/health-drive-sync.js',
    { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 180000, stdio: ['ignore', 'pipe', 'pipe'] });
  const line = out.split('\n').reverse().find((l) => l.startsWith('@@'));
  if (!line) throw new Error('픽스처 결과 없음 — 거짓 통과 방지 위해 실패 처리');
  const r = JSON.parse(line.slice(2));
  if (r.cleanup_error) throw new Error(`픽스처 정리 실패: ${r.cleanup_error}`);
  if (!r.ok) throw new Error(r.error);
  return Object.keys(r.detail).join('·');
});

// ============================================
// 접근·격리 — 0-C·0-D·0-E·0-F (docs/FIX_0CDEF_ACCESS_DESIGN.md)
// ============================================
//   픽스처는 scripts/health-access.js 가 1회용 워크스페이스·사용자(오너·멤버 A/B·고객·해제 멤버)를 만들어 돌리고 지운다.
//   각 검사는 «막혀야 할 것» 과 «열려야 할 것(대조군)» 을 같이 잰다 — 결과 문자열에 적힌다.
function runAccessCase(name) {
  const out = execSync(
    `node /opt/planq/scripts/health-access.js ${name} ${BACKEND}`,
    { cwd: '/opt/planq/dev-backend', encoding: 'utf8', timeout: 180000, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const line = out.split('\n').reverse().find((l) => l.startsWith('@@'));
  if (!line) throw new Error(`픽스처 결과 없음 — 거짓 통과 방지 위해 실패 처리 (${name})`);
  const r = JSON.parse(line.slice(2));
  if (r.cleanup_error) throw new Error(`픽스처 정리 실패: ${r.cleanup_error}`);
  if (!r.ok) throw new Error(r.error);
  return r.detail;
}

function defineAccessTests() {
  const isLocal = BACKEND.startsWith('http://localhost');
  if (!isLocal) return;
  const T = [
    ['secrets', 'sig_notoken', '서명 진행표·생성 응답에 서명 토큰이 없다 (0-C C-1)'],
    ['secrets', 'sig_received', '받는 사람 본인에게는 자기 서명 링크가 온다 (0-C C-1 양성)'],
    ['secrets', 'bcast', '영업 단계 방송은 신호만 — invite_token·메모 없음 (0-C C-2)'],
    ['secrets', 'sig_search', '통합검색·AI get_document 응답에 서명 토큰 없음 (0-C C-9)'],
    ['signauth', 'signauth', '서명 멤버 라우트 = 문서 읽기/편집 술어 — 남의 L1 403 · L3 200 (0-C C-1)'],
    ['signauth', 'docsign', '옛 Document 공개 서명 라우트 없음 · 공개 보기는 그대로 (0-C C-6)'],
    ['kbauth', 'kbauth', 'Q info 등급 변경·공유 해제는 볼 수 있는 사람만 · 고객 검색 차단 (0-C C-3)'],
    ['kbauth', 'cue_client_kb', 'Cue 고객 자동답변 재료 = 고객에 연결된 일반 자료 + 고정 FAQ만 · 지식 카드 없음 (2026-10-16)'],
    ['folderauth', 'folderauth', '폴더째 삭제 = 파일별 단건 삭제 술어(원자적 거절) · 해제 멤버 차단 (0-C C-4)'],
    ['mailscope', 'mailscope', '상담 메모 — 남의 개인 메일 스레드 404 · 공용 200 (0-C C-7)'],
    ['clientsmenu', 'clientsmenu', '고객 메뉴 권한 none/read/write 를 서버가 지킨다 (0-C C-8)'],
    ['wiki', 'wikiimg', '위키 이미지 서빙은 정확한 file_id 만 (0-C C-5)'],
    ['retention', 'trash_floor', '휴지통 보관 하한 30일 — 전 플랜 값 + resolveRetention 래칫 (0-D)'],
    ['auth', 'me_menu', '/me 에 메뉴 권한 · 권한 변경 신호(permissions:updated) (0-E E-2)'],
    ['auth', 'admin_chat', '채팅 보관·내보내기 = 워크스페이스 관리자(owner·admin) 한 함수 (0-E E-1)'],
    ['invite', 'invite_land', '기존 계정 멤버 초대 수락 → 활성 워크스페이스 착지 · 만료 410 · 본인 재수락 멱등 (0-F F-1)'],
    ['invite', 'invite_oauth', '초대 모드 OAuth 신규 가입은 워크스페이스를 만들지 않는다 (0-F F-2)'],
    ['invite', 'invite_state', 'OAuth state 가 redirect 를 나른다 · 열린 리다이렉트 차단 (0-F F-2)'],
    ['invite', 'invite_mail', '초대 메일 실패가 응답에 보인다 (0-F)'],
    ['displayname', 'displayname', 'Q sale 담당·등록자·단계 변경자 = 워크스페이스 표시명 · 응답 원문에 계정 이름 0 (2026-10-23)'],
    ['displayname', 'displayname_wide', '프로젝트·업무·문서 응답 원문에 계정 이름 0 · 표시명 실림 (2026-10-23)'],
    ['displayname', 'displayname_wide2', '채팅·프로젝트 목록·메시지·노트·이슈·멤버·파일·Q info 응답 원문에 계정 이름 0 (2026-12-03)'],
    ['retention', 'content_purge', '문서·정보 휴지통 회차가 만료 행만 지운다 · 리포트 모드 기본 · 라우트와 같은 함수 (0-D)'],
  ];
  let swept = false;
  for (const [cat, k, name] of T) {
    test(cat, name, async () => {
      if (!swept) { swept = true; runAccessCase('sweep'); }
      return runAccessCase(k);
    });
  }
}

function defineMoneyTests() {
  const isLocal = BACKEND.startsWith('http://localhost');
  if (!isLocal) return;
  const T = [
    ['m1', 'money-1 청구서 공개 링크 — cron 은 sent·overdue·partially_paid 를 지우지 않는다 (A-①)'],
    ['m2', 'money-2 잠긴 워크스페이스 고아 결제 확정 → 되살림 · 대조군 409 3종 (A-②)'],
    ['m3', 'money-3 애드온 pending 은 플랜 결제창을 열지 않는다 (A-②)'],
    ['m4', 'money-4 예약 다운그레이드가 갱신에 적용된다 (A-③)'],
    ['m5', 'money-5 애드온이 갱신 청구에 합산된다 (A-④)'],
    ['m6', 'money-6 체험 잔여일이 첫 기간에 이어진다 · 미리보기 == 확정 (A-⑤)'],
    ['m7', 'money-7 통화별 금액 저장·반올림 (B-①)'],
    ['m8', 'money-8 청구서 번호 — 무작위 꼬리 · 워크스페이스 축 · 동시 6건 · 생성 지점 1곳 (B-②)'],
    ['m9', 'money-9 client_id·project_id 테넌트 검증 (B-③)'],
    ['agent', 'money-12 Cue 에이전트 사용량(원) — 손 계산 일치 · 회사 키 차감 0 · 소진 → 막힘 → 충전 → 열림 (6-3)'],
    ['m10', 'money-10 공개 증빙 제출은 고객 마스터를 고치지 않는다 · 직전 제출본 prefill (B-⑤)'],
    ['discount', 'money-13 관리자 할인 — 90% 상한·0원 없음·칸 누락은 던짐·화면이 할인 줄을 안다 (D122)'],
    ['m11', 'money-11 체험 환불은 그 기간 애드온까지 — 낸 것 환불 · 안 낸 것 취소 · 통보한 건 확인 없이 안 닫음 (2026-11-29)'],
  ];
  let swept = false;
  for (const [k, name] of T) {
    test('money', name, async () => {
      await setup();
      if (!swept) { swept = true; runMoneyCase('sweep'); }   // 죽은 이전 실행의 잔여 1회용 워크스페이스
      return runMoneyCase(k);
    });
  }
}

// ============================================
// 러너
// ============================================
async function runTests(allTests, category) {
  // `--category=money,billing,secrets` — 쉼표로 여럿 (FIX_0AB §5). 각 이름은 CATEGORIES 정본이어야 한다.
  const wanted = category ? String(category).split(',').map((x) => x.trim()).filter(Boolean) : null;
  if (wanted) {
    const unknown = wanted.filter((w) => !CATEGORIES.includes(w));
    if (unknown.length) { console.error(c.red(`알 수 없는 카테고리: ${unknown.join(', ')}`)); process.exit(1); }
  }
  const filtered = wanted ? allTests.filter((t) => wanted.includes(t.category)) : allTests;
  if (filtered.length === 0) {
    console.error(c.red(`카테고리 '${category}' 에 해당하는 테스트가 없습니다.`));
    process.exit(1);
  }

  const byCategory = {};
  for (const t of filtered) {
    if (!byCategory[t.category]) byCategory[t.category] = [];
    byCategory[t.category].push(t);
  }

  let totalPass = 0;
  let totalFail = 0;
  const failures = [];

  for (const [cat, group] of Object.entries(byCategory)) {
    if (!opts.quiet) {
      console.log(`\n${c.cyan(c.bold('▶ ' + cat.toUpperCase()))} ${c.gray(`(${group.length} tests)`)}`);
    }
    for (const t of group) {
      let okResult = false;
      let err = null;
      try {
        const ret = await t.fn();
        okResult = ret !== false;
      } catch (e) {
        err = e;
      }

      if (okResult) {
        totalPass++;
        if (!opts.quiet) console.log(`  ${c.green('✓')} ${t.name}`);
      } else {
        totalFail++;
        const msg = err ? err.message : 'returned false';
        failures.push(`[${cat}] ${t.name}\n      ${msg}`);
        console.log(`  ${c.red('✗')} ${t.name}`);
        console.log(`    ${c.red(msg)}`);
      }
    }
  }

  console.log();
  console.log(c.bold('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
  const total = totalPass + totalFail;
  if (totalFail === 0) {
    console.log(c.green(c.bold(`✓ ALL PASSED  (${totalPass}/${total})`)));
  } else {
    console.log(c.red(c.bold(`✗ ${totalFail} FAILED / ${totalPass} passed / ${total} total`)));
    console.log();
    console.log(c.red('깨진 항목:'));
    failures.forEach((f, i) => console.log(`  ${c.red((i + 1) + '.')} ${f}`));
  }
  return totalFail === 0;
}

// ============================================
// 메인
// ============================================
(async () => {
  console.log(`\n${c.bold(c.cyan('═══ PlanQ Health Check ═══'))}`);
  console.log(c.gray(`   backend: ${BACKEND}`));
  console.log(c.gray(`   qnote:   ${QNOTE}`));
  if (opts.category) console.log(c.gray(`   카테고리: ${opts.category}`));
  console.log(c.gray(`   time: ${new Date().toISOString()}`));

  // 백엔드 ping
  try {
    await http('GET', `${BACKEND}/api/health`);
  } catch (e) {
    console.error(c.red(`\n✗ 백엔드 응답 없음 (${BACKEND})`));
    console.error(c.gray(`   ${e.message}`));
    console.error(c.gray(`   'pm2 status' 로 planq-dev-backend 상태 확인하세요.`));
    process.exit(1);
  }

  // setup 은 auth 카테고리 테스트에서 lazy 실행 (infra/frontend 만 돌릴 때 불필요)
  // 단, security/qnote/voice 는 토큰이 필요하므로 auth 포함 여부 체크
  const needsAuth = !opts.category || String(opts.category).split(',').some((x) => ['auth', 'security', 'qnote', 'voice', 'realtime', 'money'].includes(x.trim()));
  if (needsAuth) {
    try {
      await setup();
    } catch (e) {
      console.error(c.red(`\n✗ 테스트 계정 준비 실패: ${e.message}`));
      process.exit(1);
    }
  }

  defineInfraTests();
  defineAuthTests();
  defineSecurityTests();
  defineQnoteTests();
  defineVoiceTests();
  defineExternalTests();
  defineFrontendTests();
  defineWikiTests();
  defineBillingLedgerTests();
  defineClientLinkTests();
  defineAccountDeletionTests();
  defineCalendarLinkTests();
  defineRealtimeTests();
  defineDateOnlyTests();
  defineRetentionTests();
  defineSecretTests();
  defineImageGateTests();
  defineMoneyTests();
  defineAccessTests();

  const allPass = await runTests(tests, opts.category);
  process.exit(allPass ? 0 : 1);
})().catch((e) => {
  console.error(c.red('\n✗ health-check 자체 오류:'), e.message);
  if (opts.verbose) console.error(c.gray(e.stack));
  process.exit(2);
});
