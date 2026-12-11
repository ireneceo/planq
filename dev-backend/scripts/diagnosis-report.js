#!/usr/bin/env node
// 원격 업무 진단 — 워크스페이스 한 곳의 «업무 누수» 숫자를 읽기만 해서 뽑는다 (2026-12-11, docs/STRATEGY_AUTOMATION_REVENUE_2026-12-11.md)
//
//   반수동 진단용 내부 도구다. 결과는 Irene 가 해석해 진단 리포트를 쓴다 — 화면·API·발송 없음, DB 쓰기 없음(읽기 전용 트랜잭션).
//   메일 계정을 연결하면 받은편지함·보낸편지함 최근 30일이 바로 들어온다(emailImapCron BACKFILL_DAYS · EXTRA_FIRST_DAYS.sent)
//   → 연결 당일에도 30일치 숫자가 나온다.
//
//   사용:
//     node scripts/diagnosis-report.js --ws 6                 # 최근 30일, 한글 요약
//     node scripts/diagnosis-report.js --ws 6 --days 14 --json --out /tmp/ws6.json
//
//   ★ 진단 동의(처리위탁) 받은 워크스페이스에만 돌린다. 출력에 메일 본문·제목은 넣지 않는다(숫자·계정 주소·사람 이름만).
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../config/database');

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
const WS = Number(arg('ws'));
const DAYS = Math.max(1, Math.min(90, Number(arg('days', 30))));
const AS_JSON = process.argv.includes('--json');
const OUT = arg('out'); // 파일로 저장(DB 연결 안내 줄이 화면 출력에 섞이므로 JSON 은 이쪽이 깔끔하다)

const H = 3600 * 1000;
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
function quantile(sorted, q) {
  if (!sorted.length) return null;
  const i = Math.min(sorted.length - 1, Math.floor(q * sorted.length));
  return Math.round(sorted[i] * 10) / 10;
}

/**
 * 첫 답 시간 — 한 스레드에서 «바깥에서 온 메일» 이 오면 기다림이 시작되고, 그 뒤 우리 쪽 첫 보낸 메일이 끝낸다.
 * 기다리는 동안 더 온 메일은 같은 기다림(새로 세지 않음). 기간 안에 시작한 기다림만 센다.
 * @param msgs 한 스레드의 메시지(sent_at 오름차순) [{direction, sent_at}]
 * @returns [{startedAt, hours|null}]  hours=null 이면 아직 답 없음
 */
function waitsOf(msgs, fromMs) {
  const out = [];
  let start = null;
  for (const m of msgs) {
    const t = new Date(m.sent_at).getTime();
    if (m.direction === 'inbound') {
      if (start === null) start = t;
    } else if (start !== null) {
      if (start >= fromMs) out.push({ startedAt: start, hours: (t - start) / H });
      start = null;
    }
  }
  if (start !== null && start >= fromMs) out.push({ startedAt: start, hours: null });
  return out;
}

async function main() {
  if (!WS) { console.error('사용: node scripts/diagnosis-report.js --ws <워크스페이스 id> [--days 30] [--json]'); process.exit(2); }
  const now = Date.now();
  const fromMs = now - DAYS * 86400 * 1000;
  const from = new Date(fromMs);
  const q = (sql, replacements, t) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction: t });

  const r = await sequelize.transaction(async (t) => {
    await sequelize.query('SET TRANSACTION READ ONLY', { transaction: t }).catch(() => {});
    const [biz] = await q('SELECT id, name FROM businesses WHERE id = ?', [WS], t);
    if (!biz) throw new Error(`워크스페이스 ${WS} 없음`);

    // ── 메일: 사람이 보낸 메일(triage human)만 — 자동 알림·광고·스팸 제외
    const msgs = await q(`
      SELECT m.thread_id, m.direction, m.sent_at, th.account_id, a.email AS account_email
      FROM email_messages m
      JOIN email_threads th ON th.id = m.thread_id
      JOIN email_accounts a ON a.id = th.account_id
      WHERE m.business_id = ? AND th.business_id = ? AND th.status <> 'spam' AND th.triage = 'human'
        AND m.internal_only = 0 AND m.source_folder <> 'spam' AND m.sent_at >= ?
      ORDER BY m.thread_id, m.sent_at, m.id`, [WS, WS, new Date(fromMs - 14 * 86400 * 1000)], t);
    const byThread = new Map();
    for (const m of msgs) { if (!byThread.has(m.thread_id)) byThread.set(m.thread_id, []); byThread.get(m.thread_id).push(m); }
    const byAccount = new Map();
    const all = [];
    for (const list of byThread.values()) {
      const acc = list[0].account_email;
      if (!byAccount.has(acc)) byAccount.set(acc, []);
      for (const w of waitsOf(list, fromMs)) { all.push(w); byAccount.get(acc).push(w); }
    }
    const summarize = (ws) => {
      const done = ws.filter(w => w.hours !== null).map(w => w.hours).sort((a, b) => a - b);
      const open = ws.filter(w => w.hours === null);
      return {
        waits: ws.length,
        replied: done.length,
        median_h: quantile(done, 0.5),
        p80_h: quantile(done, 0.8),
        within_24h_pct: pct(done.filter(h => h <= 24).length, ws.length),
        no_reply: open.length,
        no_reply_over_3d: open.filter(w => now - w.startedAt > 72 * H).length,
      };
    };
    const [needOpen] = await q(`
      SELECT SUM(last_message_at < NOW() - INTERVAL 1 DAY) over1d,
             SUM(last_message_at < NOW() - INTERVAL 3 DAY) over3d,
             SUM(client_id IS NOT NULL) client_linked, COUNT(*) total
      FROM email_threads WHERE business_id = ? AND status = 'open' AND reply_needed = 1 AND last_message_direction = 'inbound'`, [WS], t);
    const accounts = await q('SELECT COUNT(*) n FROM email_accounts WHERE business_id = ?', [WS], t);

    // ── 일정: 반복 일정 원본은 펼치지 않는다(아래 «한계»)
    const cal = await q(`
      SELECT u.name, COUNT(*) n, ROUND(SUM(TIMESTAMPDIFF(MINUTE, e.start_at, e.end_at)) / 60, 1) hours
      FROM calendar_events e LEFT JOIN users u ON u.id = e.created_by
      WHERE e.business_id = ? AND e.all_day = 0 AND e.rrule IS NULL AND e.start_at >= ? AND e.start_at < NOW()
        AND TIMESTAMPDIFF(HOUR, e.start_at, e.end_at) BETWEEN 0 AND 12
      GROUP BY e.created_by ORDER BY hours DESC LIMIT 10`, [WS, from], t);

    // ── 업무: 열린 업무의 쏠림 · 마감 지남
    const tasks = await q(`
      SELECT u.name, COUNT(*) open_n, SUM(tk.due_date < CURDATE()) overdue_n
      FROM tasks tk LEFT JOIN users u ON u.id = tk.assignee_id
      WHERE tk.business_id = ? AND tk.status NOT IN ('completed', 'canceled')
      GROUP BY tk.assignee_id ORDER BY open_n DESC`, [WS], t);
    const [cand] = await q(`
      SELECT SUM(status = 'pending' AND hidden_at IS NULL AND extracted_at < NOW() - INTERVAL 3 DAY) stale_pending,
             SUM(extracted_at >= ?) made, SUM(extracted_at >= ? AND status IN ('registered', 'merged')) sent
      FROM task_candidates WHERE business_id = ?`, [from, from, WS], t);

    // ── 돈·서명 (이미 PlanQ 로 청구·서명하는 곳만 숫자가 나온다)
    const inv = await q(`
      SELECT currency, COUNT(*) n, ROUND(SUM(grand_total - COALESCE(paid_amount, 0))) outstanding,
             ROUND(AVG(DATEDIFF(CURDATE(), due_date))) avg_days_late
      FROM invoices WHERE business_id = ? AND status IN ('sent', 'partially_paid', 'overdue') AND due_date < CURDATE()
      GROUP BY currency`, [WS], t);
    const [sig] = await q(`
      SELECT SUM(status = 'sent' AND created_at < NOW() - INTERVAL 3 DAY) unopened_3d,
             SUM(status = 'viewed' AND created_at < NOW() - INTERVAL 3 DAY) opened_not_signed_3d,
             SUM(status = 'expired' AND updated_at >= ?) expired_in_period
      FROM signature_requests WHERE business_id = ?`, [from, WS], t);

    const taskTotal = tasks.reduce((s, x) => s + Number(x.open_n), 0);
    return {
      workspace: { id: biz.id, name: biz.name }, days: DAYS, generated_at: new Date().toISOString(),
      mail: {
        accounts: Number(accounts[0].n),
        overall: summarize(all),
        by_account: [...byAccount.entries()].map(([email, ws]) => ({ email, ...summarize(ws) })).sort((a, b) => b.waits - a.waits),
        reply_needed_open: { total: Number(needOpen.total || 0), over_1d: Number(needOpen.over1d || 0), over_3d: Number(needOpen.over3d || 0), client_linked: Number(needOpen.client_linked || 0) },
      },
      calendar: cal.map(c => ({ name: c.name, events: Number(c.n), hours: Number(c.hours) })),
      tasks: {
        open: taskTotal,
        overdue: tasks.reduce((s, x) => s + Number(x.overdue_n || 0), 0),
        top_person_share_pct: tasks.length ? pct(Number(tasks[0].open_n), taskTotal) : 0,
        by_person: tasks.slice(0, 10).map(x => ({ name: x.name || '(담당 없음)', open: Number(x.open_n), overdue: Number(x.overdue_n || 0) })),
      },
      candidates: { made: Number(cand.made || 0), sent: Number(cand.sent || 0), stale_pending: Number(cand.stale_pending || 0) },
      money: { overdue_invoices: inv.map(i => ({ currency: i.currency, count: Number(i.n), outstanding: Number(i.outstanding), avg_days_late: Number(i.avg_days_late) })) },
      signatures: { unopened_3d: Number(sig.unopened_3d || 0), opened_not_signed_3d: Number(sig.opened_not_signed_3d || 0), expired_in_period: Number(sig.expired_in_period || 0) },
      limits: [
        '메일은 사람이 보낸 메일(자동 알림·광고·스팸 제외)만 · 답이 필요 없는 안내 메일도 «기다림» 에 들어갈 수 있다 — 답 안 함 수는 «답변 필요» 표시 숫자와 같이 본다',
        '답 시간은 달력 시간(주말·밤 포함)이다',
        '반복 일정은 원본만 있어 일정 시간에서 빠진다 · 12시간 넘는 일정은 뺀다',
        '메일 밖(전화·카카오톡)에서 답한 것은 보이지 않는다',
        '제목을 바꿔 새 메일로 답했거나 연결 안 된 다른 주소로 답하면 같은 대화로 묶이지 않아 «답 없음» 으로 보인다 — 리포트 쓰기 전 «답 없음» 상위 몇 건을 고객과 같이 확인한다',
      ],
    };
  });

  const emit = (text) => { if (OUT) { require('fs').writeFileSync(OUT, text + '\n'); console.error(`저장: ${OUT}`); } else console.log(text); };
  if (AS_JSON) { emit(JSON.stringify(r, null, 2)); return; }
  const m = r.mail.overall;
  const L = [];
  L.push(`# 업무 진단 숫자 — ${r.workspace.name} (ws ${r.workspace.id}) · 최근 ${r.days}일`);
  L.push('');
  L.push(`## 메일 (연결 계정 ${r.mail.accounts}개)`);
  L.push(`- 바깥에서 온 메일에 답을 기다린 횟수 ${m.waits}번 — 답함 ${m.replied} · 24시간 안 ${m.within_24h_pct}% · 첫 답 중간값 ${m.median_h ?? '-'}시간 · 느린 쪽 20% 는 ${m.p80_h ?? '-'}시간 넘음`);
  L.push(`- 아직 답 없음 ${m.no_reply}번 (3일 넘음 ${m.no_reply_over_3d})`);
  const rn = r.mail.reply_needed_open;
  L.push(`- «답변 필요» 로 표시된 채 열린 메일 ${rn.total}건 — 하루 넘음 ${rn.over_1d} · 3일 넘음 ${rn.over_3d} · 고객과 연결된 것 ${rn.client_linked}`);
  for (const a of r.mail.by_account) L.push(`  - ${a.email}: 기다림 ${a.waits} · 24시간 안 ${a.within_24h_pct}% · 중간값 ${a.median_h ?? '-'}시간 · 답 없음 ${a.no_reply}`);
  L.push('');
  L.push('## 일정(지난 일정 시간, 만든 사람별)');
  if (!r.calendar.length) L.push('- 없음');
  for (const c of r.calendar) L.push(`- ${c.name || '(이름 없음)'}: ${c.events}건 · ${c.hours}시간`);
  L.push('');
  L.push(`## 업무 — 열린 ${r.tasks.open}개 · 마감 지남 ${r.tasks.overdue}개 · 한 사람에게 ${r.tasks.top_person_share_pct}% 몰림`);
  for (const p of r.tasks.by_person) L.push(`- ${p.name}: 열린 ${p.open} · 마감 지남 ${p.overdue}`);
  L.push(`- 대화·메일·회의에서 찾은 업무 후보 ${r.candidates.made}개 중 업무로 보냄 ${r.candidates.sent} · 3일 넘게 아무도 안 본 후보 ${r.candidates.stale_pending}`);
  L.push('');
  L.push('## 받을 돈 · 서명');
  if (!r.money.overdue_invoices.length) L.push('- 기한 지난 청구 없음(또는 PlanQ 로 청구하지 않음)');
  for (const i of r.money.overdue_invoices) L.push(`- 기한 지난 청구 ${i.count}건 · 남은 금액 ${i.outstanding.toLocaleString()} ${i.currency} · 평균 ${i.avg_days_late}일 늦음`);
  L.push(`- 서명 요청 3일 넘게 안 열림 ${r.signatures.unopened_3d} · 열고 안 함 ${r.signatures.opened_not_signed_3d} · 기간 안 만료 ${r.signatures.expired_in_period}`);
  L.push('');
  L.push('## 한계');
  for (const x of r.limits) L.push(`- ${x}`);
  emit(L.join('\n'));
}

if (require.main === module) {
  main().then(() => sequelize.close()).catch((e) => { console.error(e.message); sequelize.close(); process.exit(1); });
}
module.exports = { waitsOf };
