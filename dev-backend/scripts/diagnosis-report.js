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
//     node scripts/diagnosis-report.js --ws 6 --accounts 5,8  # 개인 메일함은 본인이 동의한 것만 번호로 더한다(기본은 공용만)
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
const WITH = String(arg('accounts', '')).split(',').map(Number).filter(Boolean); // 동의한 개인 메일함
const OUT = arg('out'); // 파일로 저장(DB 연결 안내 줄이 화면 출력에 섞이므로 JSON 은 이쪽이 깔끔하다)

const H = 3600 * 1000;
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
// 숫자 식의 정본은 services/workCheck.js — 무료 «내 업무 점검» 과 같은 식을 쓴다(한 벌).
const { waitsOf, requestWaits, summarizeWaits } = require('../services/workCheck');
const { openDueUnits } = require('../services/invoiceOverdue');

async function main() {
  if (!WS) { console.error('사용: node scripts/diagnosis-report.js --ws <워크스페이스 id> [--days 30] [--json]'); process.exit(2); }
  const now = Date.now();
  const fromMs = now - DAYS * 86400 * 1000;
  const from = new Date(fromMs);
  const q = (sql, replacements, t) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT, transaction: t });

  const r = await sequelize.transaction(async (t) => {
    await sequelize.query('SET TRANSACTION READ ONLY', { transaction: t }).catch(() => {});
    const [biz] = await q('SELECT id, name, timezone FROM businesses WHERE id = ?', [WS], t);
    if (!biz) throw new Error(`워크스페이스 ${WS} 없음`);

    // ── 메일: 공용 메일함 + 동의한 개인 메일함만. 답이 필요했던 요청만 센다(확인 권장은 따로 밝힌다)
    const boxes = await q('SELECT id, email, owner_user_id FROM email_accounts WHERE business_id = ?', [WS], t);
    const used = boxes.filter((b) => b.owner_user_id === null || WITH.includes(b.id));
    const ids = used.map((b) => b.id);
    const waits = await requestWaits({ businessId: WS, accountIds: ids, fromMs });
    const summarize = (ws) => ({
      ...summarizeWaits(ws, now),
      no_reply: ws.filter((w) => w.kind === 'open').length,
      no_reply_over_3d: ws.filter((w) => w.kind === 'open' && now - w.startedAt > 72 * H).length,
    });
    const [needOpen] = ids.length ? await q(`
      SELECT SUM(last_message_at < NOW() - INTERVAL 1 DAY) over1d,
             SUM(last_message_at < NOW() - INTERVAL 3 DAY) over3d,
             SUM(client_id IS NOT NULL) client_linked, COUNT(*) total
      FROM email_threads WHERE business_id = ? AND account_id IN (?) AND status IN ('open', 'uncertain') AND reply_needed = 1 AND last_message_direction = 'inbound'`, [WS, ids], t) : [{}];

    // ── 일정: 반복 일정 원본은 펼치지 않는다(아래 «한계»)
    const cal = await q(`
      SELECT u.name, COUNT(*) n, ROUND(SUM(TIMESTAMPDIFF(MINUTE, e.start_at, e.end_at)) / 60, 1) hours
      FROM calendar_events e LEFT JOIN users u ON u.id = e.created_by
      WHERE e.business_id = ? AND e.all_day = 0 AND e.rrule IS NULL AND e.start_at >= ? AND e.start_at < NOW()
        AND TIMESTAMPDIFF(HOUR, e.start_at, e.end_at) BETWEEN 0 AND 12
      GROUP BY e.created_by ORDER BY hours DESC LIMIT 10`, [WS, from], t);

    // ── 업무: 열린 업무의 쏠림 · 마감 지남
    const tz = biz.timezone || 'Asia/Seoul';
    const dayOf = (v) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(v));   // YYYY-MM-DD
    const today = dayOf(now);
    const day30 = dayOf(now - 30 * 86400 * 1000);
    const tasks = await q(`
      SELECT u.name, COUNT(*) open_n, SUM(tk.recurrence_parent_id IS NOT NULL) recur_n, SUM(tk.due_date IS NULL) nodue_n, SUM(tk.due_date < ?) overdue_n, SUM(tk.due_date < ?) overdue30_n,
             SUM(tk.updated_at < NOW() - INTERVAL 30 DAY) idle30_n
      FROM tasks tk LEFT JOIN users u ON u.id = tk.assignee_id
      WHERE tk.business_id = ? AND tk.status NOT IN ('completed', 'canceled')
      GROUP BY tk.assignee_id, u.name ORDER BY open_n DESC`, [today, day30, WS], t);
    const doneRows = await q(`
      SELECT completed_at, DATE_FORMAT(due_date, '%Y-%m-%d') due FROM tasks
      WHERE business_id = ? AND status = 'completed' AND completed_at >= ?`, [WS, from], t);
    // 새로 만든 일 — 자동으로 생긴 반복 회차는 빼고(시범에서 108개 중 84개가 반복이었다)
    const [mk] = await q(`
      SELECT COUNT(*) n, SUM(created_by = assignee_id) self_n FROM tasks
      WHERE business_id = ? AND created_at >= ? AND recurrence_parent_id IS NULL`, [WS, from], t);
    const perDay = new Map();
    for (const d of doneRows) { const k = dayOf(d.completed_at); perDay.set(k, (perDay.get(k) || 0) + 1); }
    const busiest = [...perDay.entries()].sort((a, b) => b[1] - a[1])[0] || [null, 0];
    const [cand] = await q(`
      SELECT SUM(status = 'pending' AND hidden_at IS NULL AND extracted_at < NOW() - INTERVAL 3 DAY) stale_pending,
             SUM(extracted_at >= ?) made, SUM(extracted_at >= ? AND status IN ('registered', 'merged')) sent
      FROM task_candidates WHERE business_id = ?`, [from, from, WS], t);

    // ── 돈·서명 (이미 PlanQ 로 청구·서명하는 곳만 숫자가 나온다)
    //   기한은 연체 정본(services/invoiceOverdue)으로 — 나눠 받는 청구서는 회차 기한. «검수 뒤 잔금» 은 기한이 없어 늦은 것이 아니다.
    const invoices = await q(`
      SELECT id, currency, status, installment_mode, grand_total, paid_amount, DATE_FORMAT(due_date, '%Y-%m-%d') due_date
      FROM invoices WHERE business_id = ? AND status IN ('sent', 'partially_paid', 'overdue')`, [WS], t);
    const insts = invoices.length ? await q(`
      SELECT id, invoice_id, installment_no, label, amount, status, DATE_FORMAT(due_date, '%Y-%m-%d') due_date
      FROM invoice_installments WHERE invoice_id IN (?)`, [invoices.map((i) => i.id)], t) : [];
    const money = new Map();
    const todayUtc = new Date(now).toISOString().slice(0, 10);
    for (const i of invoices) {
      const late = openDueUnits(i, insts.filter((x) => x.invoice_id === i.id)).filter((u) => u.due && u.due < todayUtc && u.amount > 0);
      if (!late.length) continue;
      const m0 = money.get(i.currency) || { currency: i.currency, count: 0, outstanding: 0, days: [] };
      m0.count += 1; m0.outstanding += late.reduce((s, u) => s + u.amount, 0);
      m0.days.push(Math.round((Date.parse(todayUtc) - Date.parse(late.map((u) => u.due).sort()[0])) / 86400000));
      money.set(i.currency, m0);
    }
    const [sig] = await q(`
      SELECT SUM(status = 'sent' AND created_at < NOW() - INTERVAL 3 DAY AND (expires_at IS NULL OR expires_at > NOW())) unopened_3d,
             SUM(status = 'viewed' AND created_at < NOW() - INTERVAL 3 DAY AND (expires_at IS NULL OR expires_at > NOW())) opened_not_signed_3d,
             SUM(status = 'expired' OR (status IN ('sent', 'viewed') AND expires_at <= NOW())) expired_unsigned
      FROM signature_requests WHERE business_id = ?`, [WS], t);

    const taskTotal = tasks.reduce((s, x) => s + Number(x.open_n), 0);
    return {
      workspace: { id: biz.id, name: biz.name }, days: DAYS, generated_at: new Date().toISOString(),
      mail: {
        accounts: used.length, personal_excluded: boxes.length - used.length,
        overall: summarize(waits),
        by_account: used.map((b) => ({ email: b.email, ...summarize(waits.filter((w) => w.accountId === b.id)) })).sort((a, b) => b.waits - a.waits),
        reply_needed_open: { total: Number(needOpen.total || 0), over_1d: Number(needOpen.over1d || 0), over_3d: Number(needOpen.over3d || 0), client_linked: Number(needOpen.client_linked || 0) },
      },
      calendar: cal.map(c => ({ name: c.name, events: Number(c.n), hours: Number(c.hours) })),
      tasks: {
        open: taskTotal,
        overdue: tasks.reduce((s, x) => s + Number(x.overdue_n || 0), 0),
        overdue_30d: tasks.reduce((s, x) => s + Number(x.overdue30_n || 0), 0),
        idle_30d: tasks.reduce((s, x) => s + Number(x.idle30_n || 0), 0),
        recurring_open: tasks.reduce((s, x) => s + Number(x.recur_n || 0), 0),
        made: Number(mk.n || 0), made_for_self: Number(mk.self_n || 0),
        done: doneRows.length, done_with_due: doneRows.filter((d) => d.due).length,
        done_late: doneRows.filter((d) => d.due && dayOf(d.completed_at) > d.due).length,
        busiest_day: busiest[0], busiest_day_done: busiest[1],
        top_person_share_pct: tasks.length ? pct(Number(tasks[0].open_n), taskTotal) : 0,
        by_person: tasks.slice(0, 10).map(x => ({ name: x.name || '(담당 없음)', open: Number(x.open_n), overdue: Number(x.overdue_n || 0), no_due: Number(x.nodue_n || 0) })),
      },
      candidates: { made: Number(cand.made || 0), sent: Number(cand.sent || 0), stale_pending: Number(cand.stale_pending || 0) },
      money: { overdue_invoices: [...money.values()].map(({ days, ...i }) => ({ ...i, avg_days_late: Math.round(days.reduce((a, b) => a + b, 0) / days.length) })) },
      signatures: { unopened_3d: Number(sig.unopened_3d || 0), opened_not_signed_3d: Number(sig.opened_not_signed_3d || 0), expired_unsigned: Number(sig.expired_unsigned || 0) },
      limits: [
        '메일은 답이 필요하다고 분류된 요청만 센다 · 분명하지 않은 메일은 세지 않고 수만 적는다 — 그 안에 놓친 요청이 있을 수 있으니 고객과 같이 훑는다',
        '답한 메일은 모두 세고 미답은 답이 필요한 것만 세므로 비율이 실제보다 좋게 나올 수 있다 — «가장 나쁜 경우» 값과 같이 본다',
        '«30일 손 안 댐» 은 마지막 수정 시각 기준이라 한꺼번에 고친 적이 있으면 적게 나온다',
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
  L.push(`## 메일 (메일함 ${r.mail.accounts}개${r.mail.personal_excluded ? ` · 개인 메일함 ${r.mail.personal_excluded}개는 동의 전이라 뺌` : ''})`);
  L.push(`- 답이 필요한 요청 ${m.waits}건(하루 안 지난 미답 제외) — 답함 ${m.replied} · 24시간 안 ${m.within_24h_pct === null ? '판단하기엔 적음' : `${m.within_24h_pct}% (가장 나쁜 경우 ${m.within_24h_pct_floor}%)`} · 첫 답 중간값 ${m.median_h ?? '-'}시간`);
  L.push(`- 아직 답 없음 ${m.no_reply}건 (3일 넘음 ${m.no_reply_over_3d}) · 답이 필요한지 분명하지 않아 뺀 메일 ${m.unclear_unanswered}건`);
  const rn = r.mail.reply_needed_open;
  L.push(`- «답변 필요» 로 표시된 채 열린 메일 ${rn.total}건 — 하루 넘음 ${rn.over_1d} · 3일 넘음 ${rn.over_3d} · 고객과 연결된 것 ${rn.client_linked}`);
  for (const a of r.mail.by_account) L.push(`  - ${a.email}: 요청 ${a.waits} · 24시간 안 ${a.within_24h_pct === null ? '-' : `${a.within_24h_pct}%`} · 중간값 ${a.median_h ?? '-'}시간 · 답 없음 ${a.no_reply}`);
  L.push('');
  L.push('## 일정(지난 일정 시간, 만든 사람별)');
  if (!r.calendar.length) L.push('- 없음');
  for (const c of r.calendar) L.push(`- ${c.name || '(이름 없음)'}: ${c.events}건 · ${c.hours}시간`);
  L.push('');
  L.push(`## 업무 — 열린 ${r.tasks.open}개(반복 회차 ${r.tasks.recurring_open} 포함) · 마감 지남 ${r.tasks.overdue}개(30일 넘음 ${r.tasks.overdue_30d}) · 30일 손 안 댐 ${r.tasks.idle_30d}개 · 한 사람에게 ${r.tasks.top_person_share_pct}% 몰림`);
  L.push(`- 새로 만든 업무 ${r.tasks.made}개(반복 회차 제외) · 그중 만든 사람이 스스로 맡음 ${r.tasks.made_for_self}개`);
  L.push(`- 기간 안에 끝낸 업무 ${r.tasks.done}개 · 마감 있던 ${r.tasks.done_with_due}개 중 늦음 ${r.tasks.done_late}개 · 하루에 가장 많이 완료한 날 ${r.tasks.busiest_day || '-'} ${r.tasks.busiest_day_done}개`);
  for (const p of r.tasks.by_person) L.push(`- ${p.name}: 열린 ${p.open} · 마감 지남 ${p.overdue} · 마감 없음 ${p.no_due}`);
  L.push(`- 대화·메일·회의에서 찾은 업무 후보 ${r.candidates.made}개 중 업무로 보냄 ${r.candidates.sent} · 3일 넘게 아무도 안 본 후보 ${r.candidates.stale_pending}`);
  L.push('');
  L.push('## 받을 돈 · 서명');
  if (!r.money.overdue_invoices.length) L.push('- 기한 지난 청구 없음(또는 PlanQ 로 청구하지 않음)');
  for (const i of r.money.overdue_invoices) L.push(`- 기한 지난 청구 ${i.count}건 · 남은 금액 ${i.outstanding.toLocaleString()} ${i.currency} · 평균 ${i.avg_days_late}일 늦음`);
  L.push(`- 서명 요청 3일 넘게 안 열림 ${r.signatures.unopened_3d} · 열고 안 함 ${r.signatures.opened_not_signed_3d} · 서명 전에 링크 만료 ${r.signatures.expired_unsigned}`);
  L.push('');
  L.push('## 한계');
  for (const x of r.limits) L.push(`- ${x}`);
  emit(L.join('\n'));
}

if (require.main === module) {
  main().then(() => sequelize.close()).catch((e) => { console.error(e.message); sequelize.close(); process.exit(1); });
}
module.exports = { waitsOf };
