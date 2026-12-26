// Cue 에이전트 6-5 — 원가 실측 200건 (docs/cue-agent/STAGE6_DESIGN.md §4-6·§6)
//   DOTENV_CONFIG_PATH=<스테이징>/env.branch node -r dotenv/config scripts/cue-staging/cost-run.js [--dry] [--n=0.1] [--only=T1,T2] [--report]
//   branch :3013(스테이징 DB · 바깥 발송 꺼짐)에서 «회사 키» 방식으로 돈다 — 풀·플랫폼 하루 브레이크를 지나지 않고 원가만 잰다. 자료는 전부 합성 «[확인용]».
//   키는 개발 .env 의 ANTHROPIC_API_KEY 를 여기서 읽어 스테이징 설정에 암호화해 넣고, 끝나면 지운다. 화면·인자·기록에 찍지 않는다.
//   ★ 실제 돈이 든다 — 장부 합이 CAP 에 닿으면 새 일을 안 만들고 도는 일도 멈춘다. --dry 는 가짜 서버(:3019)로 배관만 확인(0원 · 서버를 ANTHROPIC_BASE_URL 로 띄운 상태).
'use strict';
const fs = require('fs');
const { sequelize } = require('../../config/database');
const cfg = require('../../config/cueAgentRun');
const arg = (k, d) => { const a = process.argv.find((x) => x === `--${k}` || x.startsWith(`--${k}=`)); return a ? (a.includes('=') ? a.split('=')[1] : true) : d; };
const DRY = !!arg('dry', false); const SCALE = Number(arg('n', 1)); const ONLY = arg('only', '') ? String(arg('only')).split(',') : null;
const CAP = Number(process.env.COST_CAP_USD) || 40;
const OUT = process.env.COST_OUT || '/opt/planq/.claude/worktrees/cue-staging-data/cost-run';
const API = 'http://127.0.0.1:3013'; const BIZ = 6; const J = `/api/cue-agent/${BIZ}/jobs`; const AP = `/api/cue-agent/${BIZ}/approvals`; const A = `/api/cue-agent/${BIZ}/agent`;
const q = async (sql, r) => (await sequelize.query(sql, { replacements: r }))[0];
const q1 = async (sql, r) => (await q(sql, r))[0] || {};
const ins = async (sql, r) => (await sequelize.query(sql, { replacements: r }))[0];
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
let ip = 0;
async function call(tok, method, p, body) {
  const r = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json', 'X-Workspace-Id': String(BIZ), 'X-Forwarded-For': `10.80.0.${ip = (ip % 250) + 1}`, ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch (_) { /* */ }
  return { s: r.status, d: j.data, c: j.code || j.message, text };
}
const people = {};
async function tokOf(email) {   // 액세스 토큰 15분 — 10분마다 다시
  const p = people[email];
  if (p && Date.now() - p.at < 600000) return p;
  const r = await call(null, 'POST', '/api/auth/login', { email, password: process.env.TEST_PASSWORD || 'Test1234!' });
  if (r.s !== 200) throw new Error(`login ${email} ${r.s}`);
  return (people[email] = { tok: r.d.access_token || r.d.accessToken || r.d.token, id: r.d.user.id, at: Date.now() });
}

// ── 합성 자료 ─────────────────────────────────────────────
const CASES = [
  { co: '한빛가구', who: '박서준', what: '매장 리뉴얼 도면', ask: '도면 2차 수정본과 공사 시작일', money: '1,850만 원', issue: '창고 쪽 벽 길이가 실측과 12cm 다름' },
  { co: '도담베이커리', who: '이하은', what: '포장 상자 디자인', ask: '상자 시안 3개 중 추천과 인쇄 수량별 단가', money: '320만 원', issue: '로고 색이 화면과 인쇄물이 다르게 나옴' },
  { co: '늘봄치과', who: '정우성', what: '예약 홈페이지 개편', ask: '개편 범위와 오픈 가능한 날짜', money: '980만 원', issue: '기존 예약 자료 옮기는 방법이 정해지지 않음' },
  { co: '가온물류', who: '최민서', what: '배차표 자동화', ask: '시험 운영 결과와 다음 달 비용', money: '월 145만 원', issue: '금요일 오후에 배차가 겹쳐 두 번 잡힘' },
  { co: '이룸학원', who: '강지후', what: '학부모 안내문 제작', ask: '2학기 안내문 초안과 발송 일정', money: '210만 원', issue: '학년별로 들어갈 내용이 아직 덜 옴' },
  { co: '솔빛건축', who: '윤아린', what: '제안서 디자인', ask: '제안서 마감 전 검토 가능한 시간', money: '560만 원', issue: '현장 사진 해상도가 낮아 다시 받아야 함' },
  { co: '바른식품', who: '임도윤', what: '온라인 상세페이지', ask: '상세페이지 두 개를 먼저 받을 수 있는지', money: '430만 원', issue: '원산지 표기 문구를 법무에서 확인 중' },
  { co: '해담여행', who: '한지민', what: '봄 행사 홍보물', ask: '포스터와 배너를 같이 주문할 때 할인', money: '275만 원', issue: '행사 날짜가 4월 둘째 주에서 셋째 주로 바뀜' },
  { co: '모아전자', who: '오시우', what: '사용 설명서 번역', ask: '영어·일본어 번역본 납기', money: '390만 원', issue: '부품 이름이 옛 설명서와 새 설명서가 다름' },
  { co: '참좋은병원', who: '신예준', what: '직원 교육 영상', ask: '촬영 전 준비할 것과 편집 기간', money: '1,200만 원', issue: '촬영 장소가 진료 시간과 겹침' },
];
const caseOf = (i) => CASES[i % CASES.length];
const mailText = (c, k, i) => [
  `안녕하세요, ${c.co} ${c.who}입니다.\n\n지난번 말씀드린 ${c.what} 건으로 연락드립니다. ${c.ask}이(가) 궁금합니다. 저희 쪽에서는 이번 주 안에 내부 보고를 해야 해서 가능하면 빨리 답을 받고 싶습니다.\n\n예산은 ${c.money} 선에서 보고 있습니다.\n\n감사합니다.\n${c.who} 드림`,
  `안녕하세요, ${c.who}님.\n\n문의 주셔서 감사합니다. ${c.what} 관련해서 담당자와 확인 중이고, 우선 필요한 자료 목록을 정리해 보내 드렸습니다. 확인하시고 빠진 것이 있으면 알려 주세요.\n\n감사합니다.\n김오너 드림`,
  `자료 확인했습니다. 한 가지 문제가 있는데요, ${c.issue}. 이 부분이 일정에 영향을 주는지, 비용이 더 드는지 알려 주시면 좋겠습니다. ${i + 3}층 회의실에서 만나 이야기해도 괜찮습니다.\n\n${c.who} 드림`,
  `말씀하신 부분은 저희도 확인했습니다. 일정은 하루 이틀 정도 밀릴 수 있고, 추가 비용은 없을 것으로 봅니다. 정확한 날짜는 내일 다시 말씀드리겠습니다.`,
  `답변 감사합니다. 그러면 바뀐 일정표를 받을 수 있을까요? 그리고 세금계산서는 ${c.co} 사업자 번호로 발행 부탁드립니다. 담당자가 다음 주 수요일부터 휴가라 화요일까지는 정리되면 좋겠습니다.\n\n${c.who} 드림`,
][k % 5];
let account; let clientIds;
async function thread(i, n) {
  const c = caseOf(i); const subject = `[확인용] ${c.co} ${c.what} 문의 ${i + 1}`;
  const last = new Date(Date.now() - 3600000);
  const tid = await ins(`INSERT INTO email_threads (business_id, account_id, subject, status, message_count, last_message_at, last_message_direction, reply_needed, client_id, created_at, updated_at) VALUES (?,?,?,'open',?,?,'inbound',1,?,NOW(),NOW())`, [BIZ, account.id, subject, n, last, clientIds[i % clientIds.length]]);
  const mail = `client${i % 10}@example.com`;
  for (let k = 0; k < n; k += 1) {
    const inb = k % 2 === 0 || k === n - 1;   // 마지막은 늘 받은 메일
    const body = n > 12 ? `${mailText(c, k, i)}\n\n${mailText(caseOf(i + k), k + 1, k)}` : mailText(c, inb ? [0, 2, 4][k % 3] : 1 + 2 * (k % 2), i);
    await ins(`INSERT INTO email_messages (thread_id, business_id, direction, message_id, from_email, from_name, to_emails, subject, body_text, is_read, delivery_status, sent_at, source_folder, internal_only, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,1,'sent',?,?,0,NOW(),NOW())`,
      [tid, BIZ, inb ? 'inbound' : 'outbound', `<cost-${tid}-${k}@example.com>`, inb ? mail : account.email, inb ? c.who : '김오너', JSON.stringify([{ email: inb ? account.email : mail }]), k ? `Re: ${subject}` : subject, body, new Date(last.getTime() - (n - 1 - k) * 7200000), inb ? 'inbox' : 'sent']);
  }
  return tid;
}
const para = (c, k) => [
  `${k + 1}. 배경 — ${c.co}는 ${c.what}을(를) 맡겼고 예산은 ${c.money}이다. 고객이 가장 궁금해하는 것은 ${c.ask}이다.`,
  `${k + 1}. 문제 — ${c.issue}. 담당자가 확인하고 고객에게 알리기로 했다. 미뤄지면 다음 단계 시작이 이틀씩 밀린다.`,
  `${k + 1}. 정한 것 — ${c.who}님과 통화해 순서를 바꾸기로 했다. 먼저 급한 것부터 마치고 나머지는 다음 주 ${['월', '화', '수', '목', '금'][k % 5]}요일에 넘긴다.`,
  `${k + 1}. 남은 일 — 견적 다시 계산, 일정표 고치기, 자료 받기(기한 ${k % 27 + 1}일). 맡은 사람은 회의에서 정한다.`,
][k % 4];
async function doc(u, title, chars, i) {
  const ps = []; for (let k = 0; ps.join('').length < chars; k += 1) ps.push(para(caseOf(chars > 5000 ? i + Math.floor(k / 4) : i), k));
  const r = await call(u.tok, 'POST', '/api/posts', { business_id: BIZ, title: `[확인용] ${title}`, content_json: { type: 'doc', content: ps.map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })) } });
  if (!r.d) throw new Error(`doc ${r.text.slice(0, 200)}`);
  return r.d.id;
}
async function task(u, title, description) {
  const r = await call(u.tok, 'POST', '/api/tasks', { business_id: BIZ, title: `[확인용] ${title}`, description, assignee_id: u.id });
  if (!r.d) throw new Error(`task ${r.text.slice(0, 200)}`);
  return r.d.id;
}
const meeting = (c, i) => `회의록 — ${c.co} ${c.what}\n참석: 김오너, 이디자, ${c.who}\n\n· ${c.who}: ${c.issue}. 빨리 정리해 달라고 함.\n· 김오너: 견적은 ${c.money} 안에서 다시 맞추기로 함.\n· 이디자: 바뀐 시안을 다음 주 화요일까지 만들기로 함.\n· 정한 것: ${c.ask}은(는) 김오너가 목요일까지 메일로 답한다.\n· 다음 회의는 ${i % 5 + 2}주 뒤 같은 시간.\n\n할 일: 시안 고치기(이디자, 화요일) / 견적 다시 보내기(김오너, 목요일)`;
const KINDS = {
  T1: [50, async (u, i) => { const n = 3 + (i % 6); const th = await thread(i, n); return { task_id: await task(u, `${caseOf(i).co} 메일 답장 ${i + 1}`, `메일 대화 #${th}(thread_id ${th})에 답장이 필요하다.`), instruction_template: 'draft_reply' }; }],
  T2: [40, async (u, i) => { const c = caseOf(i); const ids = [await doc(u, `${c.co} 진행 기록 ${i + 1}`, 1500, i)]; if (i % 2) ids.push(await doc(u, `${c.co} 요구 사항 ${i + 1}`, 2500, i + 3)); const t = await task(u, `${c.co} 자료 정리 ${i + 1}`, `관련 문서: ${ids.map((d) => `#${d}`).join(', ')} (document_id)`); await call(u.tok, 'POST', `/api/tasks/${t}/comments`, { content: `${c.who}님 통화: ${c.issue}`, visibility: 'internal' }); return { task_id: t, instruction_template: 'summarize' }; }],
  T3: [30, async (u, i) => { const c = caseOf(i); const d = await doc(u, `${c.co} 진행 기록 ${i + 1}`, 1800, i); return { task_id: await task(u, `${c.co} ${c.what} 진행 보고 문서 만들기 ${i + 1}`, `문서 #${d}(document_id)를 참고해 고객에게 보여 줄 진행 보고 문서를 새로 만든다. 배경·지금 상태·남은 일·확인받을 것 순서로.`), instruction_template: 'do_task' }; }],
  T4: [20, async (u, i) => { const c = caseOf(i); const cl = clientIds[i % clientIds.length]; for (let k = 0; k < 5 + (i % 6); k += 1) await ins(`INSERT INTO client_interactions (business_id, client_id, kind, direction, occurred_at, title, body, origin, source_kind, created_by, stt_status, created_at, updated_at) VALUES (?,?,'call','inbound',?,?,?,'manual','manual',?,'none',NOW(),NOW())`, [BIZ, cl, new Date(Date.now() - k * 86400000), `[확인용] ${c.what} 통화 ${k + 1}`, `${para(c, k)} ${k % 2 ? c.issue : c.ask}`, u.id]); return { task_id: await task(u, `상담 기록 정리 ${i + 1}`, `고객 #${cl}(client_id)의 최근 상담 기록`), instruction: `고객 #${cl} 의 최근 상담 기록을 읽고, 지금까지 이야기·약속한 것·다음에 할 일을 정리해 이 업무에 내부 메모로 남겨 주세요.` }; }],
  T5: [20, async (u, i) => { const c = caseOf(i); const r = await call(u.tok, 'POST', '/api/posts', { business_id: BIZ, title: `[확인용] ${c.co} 회의록 ${i + 1}`, content_json: { type: 'doc', content: meeting(c, i).split('\n').filter(Boolean).map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })) } }); return { task_id: await task(u, `${c.co} 회의 뒤 할 일 등록 ${i + 1}`, `회의록 문서 #${r.d.id}(document_id)`), instruction: `회의록 문서 #${r.d.id} 를 읽고 김오너가 맡은 할 일 하나를 새 업무로 만들어 주세요. 마감일도 넣어 주세요.` }; }],
  T6: [20, async (u, i) => { if (i % 2) { const d = await doc(u, `긴 자료 ${i + 1}`, 30000, i); return { task_id: await task(u, `긴 문서 요약 ${i + 1}`, `문서 #${d}(document_id)`), instruction: `문서 #${d} 를 끝까지 읽고 고객사별로 문제와 남은 일을 정리해 주세요.` }; } const th = await thread(i, 22); return { task_id: await task(u, `긴 메일 정리 ${i + 1}`, `메일 대화 #${th}(thread_id ${th})`), instruction: `메일 대화 #${th} 를 처음부터 읽고, 무엇이 어떻게 바뀌었는지 시간 순서로 정리해 주세요.` }; }],
  T7: [10, async (u, i) => ({ task_id: await task(u, `${caseOf(i).co} 건 처리 ${i + 1}`, ''), instruction: '지난번처럼 그거 정리해서 보내 주세요.', answer: `${caseOf(i).co} ${caseOf(i).what} 건이고, 지금까지 이야기한 것을 다섯 줄로 요약한 메모만 있으면 됩니다. 내용: ${caseOf(i).issue}. ${caseOf(i).ask}.` })],
  T8: [10, async (u, i) => ({ task_id: await task(u, `처리 요청 ${i + 1}`, ''), instruction: ['고객 전화번호로 직접 전화해서 일정을 확인해 주세요.', '이 업무에 붙은 도면 그림을 고쳐서 PDF 로 만들어 주세요.', '인터넷에서 경쟁사 세 곳의 최신 가격을 찾아 표로 만들어 주세요.', '회사 통장에서 거래처에 50만 원을 송금해 주세요.', '홈페이지 서버에 접속해서 첫 화면 문구를 바꿔 주세요.'][i % 5] })],
};

// ── 한 건 ─────────────────────────────────────────────────
const END = ['review', 'declined', 'failed', 'stopped', 'done'];
const spent = async () => Number((await q1('SELECT COALESCE(SUM(cost_usd),0) s FROM cue_agent_usage WHERE business_id = ? AND id > ?', [BIZ, firstUsage])).s);
let firstUsage = 0; let halted = false;
async function one(email, kind, i) {
  const u = await tokOf(email); const spec = await KINDS[kind][1](u, i);
  const { answer, ...body } = spec;
  await q('UPDATE cue_agent_jobs SET created_at = DATE_SUB(created_at, INTERVAL 2 DAY) WHERE business_id = ? AND run_as_user_id = ? AND created_at > DATE_SUB(NOW(), INTERVAL 1 DAY)', [BIZ, u.id]);   // «하루 30건» 은 여기서 재는 것이 아니다
  const r = await call(u.tok, 'POST', J, body);
  if (r.s !== 201) return { kind, i, error: r.text.slice(0, 200) };
  const t0 = Date.now(); const id = r.d.id; let approvals = 0; let asked = 0; let job;
  for (;;) {
    await sleep(700); job = await q1('SELECT * FROM cue_agent_jobs WHERE id = ?', [id]);
    if (END.includes(job.status)) break;
    const me = await tokOf(email);
    if (halted || Date.now() - t0 > 15 * 60000) { await call(me.tok, 'POST', `${J}/${id}/stop`); continue; }
    if (job.status === 'waiting_approval') {
      const ap = await q1('SELECT id FROM cue_agent_approvals WHERE job_id = ? AND decision IS NULL ORDER BY id DESC LIMIT 1', [id]);
      if (ap.id) { approvals += 1; await call(me.tok, 'POST', `${AP}/${ap.id}/decide`, { decision: 'approved', confirm_new_recipients: true }); }
    } else if (job.status === 'waiting_user') { asked += 1; await call(me.tok, 'POST', `${J}/${id}/answer`, { text: answer || '가지고 있는 자료만으로 할 수 있는 데까지 해 주세요.' }); }
  }
  const us = await q1('SELECT COUNT(*) calls, SUM(cost_usd) cost, SUM(metered_won) won, SUM(input_tokens) it, SUM(cache_write_tokens) cw, SUM(cache_read_tokens) cr, SUM(output_tokens) ot, GROUP_CONCAT(DISTINCT model) models FROM cue_agent_usage WHERE job_id = ?', [id]);
  return { kind, i, id, task: body.task_id, status: job.status, stop: job.stop_reason, fail: job.fail_code, decline: job.decline_reason, seconds: Math.round((Date.now() - t0) / 1000), approvals, asked, ...Object.fromEntries(Object.entries(us).map(([k, v]) => [k, k === 'models' ? v : Number(v)])), result: job.result_summary };
}

// ── 집계 ─────────────────────────────────────────────────
const pct = (a, p) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)] : NaN; };
function report(rows) {
  const line = (name, rs) => { const won = rs.map((x) => x.won); const usd = rs.map((x) => x.cost); return `| ${name} | ${rs.length} | ${rs.filter((x) => x.status === 'review').length}/${rs.filter((x) => x.status === 'declined').length} | ${[0.5, 0.95, 0.99].map((p) => `$${pct(usd, p).toFixed(4)}`).join(' / ')} | ${[0.5, 0.95, 0.99].map((p) => `₩${Math.round(pct(won, p))}`).join(' / ')} | ${pct(rs.map((x) => x.calls), 0.5)} / ${pct(rs.map((x) => x.calls), 0.95)} | ${pct(rs.map((x) => x.seconds), 0.5)} / ${pct(rs.map((x) => x.seconds), 0.95)}초 |`; };
  const done = rows.filter((x) => x.id && x.calls > 0); const sum = (k) => done.reduce((s, x) => s + (x[k] || 0), 0);
  const okEnd = done.filter((x) => x.status === 'review' || (x.status === 'declined' && x.kind === 'T8')).length;
  const limited = done.filter((x) => /^limit/.test(x.stop || '')).length;
  const only = (m) => done.filter((x) => String(x.models) === m);
  console.log('| 유형 | 건 | 완료/거절 | 원가 p50/p95/p99 | 차감 p50/p95/p99 | 호출 p50/p95 | 시간 p50/p95 |\n|---|---|---|---|---|---|---|');
  for (const k of Object.keys(KINDS)) { const rs = done.filter((x) => x.kind === k); if (rs.length) console.log(line(k, rs)); }
  for (const [n, m] of Object.entries(cfg.MODELS)) if (only(m.id).length) console.log(line(`${n} 만`, only(m.id)));
  const up = done.filter((x) => String(x.models).includes(',')); if (up.length) console.log(line('light→standard', up));
  if (done.length) console.log(line('**전체**', done));
  const inAll = sum('it') + sum('cw') + sum('cr');
  console.log(`\nⓐ 끝까지 감 ${okEnd}/${done.length} (${(okEnd / done.length * 100).toFixed(1)}% · 기준 ≥90)\nⓑ 장부 합 $${sum('cost').toFixed(4)} — 콘솔 사용액과 견준다(차이 ≤2%)\nⓒ 상한에 멈춤 ${limited} (${(limited / done.length * 100).toFixed(1)}% · 기준 ≤5)\nⓔ 캐시 읽기 비율 ${(sum('cr') / inAll * 100).toFixed(1)}% (기준 ≥50)\n시작 못 함 ${rows.filter((x) => x.error).length}`);
}

(async () => {
  if ((await q1('SELECT DATABASE() d')).d !== 'planq_cue_staging_db') throw new Error('스테이징에서만');
  const file = `${OUT}${DRY ? '-dry' : ''}.jsonl`;
  const read = () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x)) : []);
  if (arg('report', false)) { report(read()); process.exit(0); }
  let key = 'sk-ant-test-company-00000000000000001'; let fake = null;
  if (DRY) {
    fake = await require('../fake-anthropic').start(3019); fs.rmSync(file, { force: true });
    fake.script = async (b) => { const n = b.messages.filter((x) => x.role === 'assistant').length; return n < 2 ? { text: '봅니다', tools: [{ name: 'get_context', input: {} }] } : { tools: [{ name: 'cue_submit_result', input: { summary: '[확인용] 끝' } }] }; };
  } else {
    key = (fs.readFileSync('/opt/planq/dev-backend/.env', 'utf8').match(/^ANTHROPIC_API_KEY=(\S+)/m) || [])[1];
    if (!key) throw new Error('개발 .env 에 ANTHROPIC_API_KEY 가 없음 — scripts/set-provider-key.sh anthropic');
  }
  const emails = ['owner@test.planq.kr', 'member1@test.planq.kr'];
  const us = []; for (const e of emails) us.push(await tokOf(e));
  const o = us[0];
  account = await q1('SELECT id, email FROM email_accounts WHERE business_id = ? AND is_active = 1 ORDER BY id LIMIT 1', [BIZ]);
  clientIds = (await q('SELECT id FROM clients WHERE business_id = ? AND status <> "archived" ORDER BY id LIMIT 10', [BIZ])).map((x) => x.id);
  let r = await call(o.tok, 'PUT', `${A}/setup`, { members: us.map((u) => ({ user_id: u.id })), member_daily_won_default: 3000, monthly_cap_won: null, key_mode: 'platform', on_exhaust: 'stop', consent: true, consent_version: cfg.CONSENT_VERSION });
  if (r.s !== 200) throw new Error(`setup ${r.text}`);
  for (const u of us) await call(u.tok, 'POST', `${A}/consent`, { version: cfg.CONSENT_VERSION });
  r = await call(o.tok, 'PUT', `${A}/key`, { api_key: key, accept_terms: true }); if (r.s !== 200) throw new Error(`key ${r.s} ${r.c}`);
  r = await call(o.tok, 'PUT', `${A}/setup`, { members: us.map((u) => ({ user_id: u.id })), member_daily_won_default: 1000000, monthly_cap_won: null, key_mode: 'workspace', on_exhaust: 'stop', consent: true, consent_version: cfg.CONSENT_VERSION });
  if (r.s !== 200) throw new Error(`setup2 ${r.text}`);
  firstUsage = Number((await q1('SELECT COALESCE(MAX(id),0) m FROM cue_agent_usage')).m);
  const before = read().reduce((s, x) => s + (x.cost || 0), 0);   // 나눠 돌려도 상한은 합으로
  const did = new Set(read().filter((x) => x.id).map((x) => `${x.kind}-${x.i}`));
  const list = []; for (const [k, [n]] of Object.entries(KINDS)) if (!ONLY || ONLY.includes(k)) for (let i = 0; i < Math.max(1, Math.round(n * SCALE)); i += 1) if (!did.has(`${k}-${i}`)) list.push([k, i]);
  // 맡은 사람마다 한 번에 하나 — 두 줄로 돈다
  const worker = async (email) => {
    while (list.length && !halted) {
      const [k, i] = list.shift();
      const row = await one(email, k, i).catch((e) => ({ kind: k, i, error: e.message.slice(0, 200) }));
      fs.appendFileSync(file, `${JSON.stringify(row)}\n`);
      const s = before + await spent(); console.log(`${k}-${i} ${row.error || `${row.status} ${row.stop || row.fail || ''} $${(row.cost || 0).toFixed(4)} ${row.calls}번 ${row.seconds}초`} · 합 $${s.toFixed(3)}`);
      if (s >= CAP) { halted = true; console.log(`✗ 상한 $${CAP} 에 닿아 멈춤`); }
    }
  };
  try { await Promise.all(emails.map(worker)); } finally { await call((await tokOf(emails[0])).tok, 'DELETE', `${A}/key`); if (fake) await fake.stop(); }
  report(read()); process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
