#!/usr/bin/env node
// Cue 업무 목록 — 진짜 AI 로 «부탁한 개수만큼 담겼나» 를 잰다 (docs/CUSTOMER_AI_OUTCOME_PLAN.md 5장 P1-A 완료 판정)
//   20문장 × 3회 = 60회 + 예약 요청 10문장. 업무는 만들지 않는다(제안 카드만). 예상 60회 $0.7~1.2 — 돌리기 전에 하루 한도를 본다.
//   node scripts/cue-quality/task-count.js [--rounds 3] [--only-schedule] [--take 4]
'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env'), quiet: true });
if (process.env.NODE_ENV !== 'development') { console.error('개발서버에서만'); process.exit(2); }
const jwt = require('jsonwebtoken');
const { User } = require('../../models');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? Number(process.argv[i + 1]) : d; };
const BIZ = 6;
const L7 = ['목표와 대상 회사 정하기', '제휴 조건 초안 쓰기', '수수료 구조 정하기', '소개 자료 만들기', '후보 회사 10곳 찾기', '첫 연락 메일 쓰기', '첫 미팅 잡기'];
const L5 = ['로고 시안 정리', '메인 페이지 문구 쓰기', '상품 사진 고르기', '문의 폼 점검', '오픈 공지 쓰기'];
const L12 = ['행사 장소 예약', '연사 섭외', '포스터 디자인', '참가 신청 폼 만들기', '다과 주문', '현수막 제작', '음향 점검', '명찰 인쇄', '사진 촬영자 섭외', '설문지 만들기', '후원사 연락', '결과 보고서 쓰기'];
const EN = ['Draft the launch email', 'Update the pricing page', 'Record a demo video', 'Brief the support team'];
const ans = (h, l) => `${h}\n\n${l.map((x, i) => `${i + 1}. **${x}**\n   - 담당과 마감을 정하면 좋아요`).join('\n')}\n\n필요하면 업무로 만들어 드릴게요.`;
const H7 = [{ q: '파트너십 준비를 할 일로 나눠 줘', a: ans('이렇게 나눌 수 있어요.', L7) }]; const H5 = [{ q: '홈페이지 오픈 준비 뭐 해야 해?', a: ans('다섯 가지예요.', L5) }];
const H12 = [{ q: '세미나 준비 할 일 정리해 줘', a: ans('열두 가지로 정리했어요.', L12) }]; const HE = [{ q: 'What do we need for the launch?', a: ans('Four things:', EN) }];
const CASES = [
  ['7개 전부 업무로 만들어 줘', 7, H7], ['위에 거 전부 업무로 추가해 줘', 7, H7], ['이거 다 업무로 등록해 줘', 7, H7], ['그대로 7개 다 만들어 줘', 7, H7], ['전부 업무로 만들고 담당은 다 나로 해 줘', 7, H7],
  ['다섯 개 전부 업무로 만들어 줘', 5, H5], ['5개 다 다음 주 금요일까지로 업무 만들어 줘', 5, H5], ['이대로 전부 추가해 줘', 5, H5], ['12개 전부 업무로 만들어 줘', 12, H12], ['위에 목록 그대로 다 업무로 올려 줘', 12, H12],
  ['Create all 4 tasks', 4, HE], ['Add all of these as tasks', 4, HE],
  ['1. 견적서 보내기\n2. 회의록 정리\n3. 계약서 검토\n업무로 추가해 줘', 3], ['- 블로그 글 쓰기\n- 썸네일 만들기\n- 예약 발행\n- 댓글 답하기\n이거 업무로 만들어 줘', 4], ['견적서 발송, 회의록 정리, 세금계산서 확인 업무 3개 만들어 줘', 3],
  ['신입 직원 온보딩 준비를 업무 6개로 나눠서 만들어 줘', 6], ['신제품 촬영 준비 할 일 8개 만들어 줘', 8], ['이디자에게 배너 시안, 박개발에게 배너 적용, 나는 최종 확인. 업무 세 개로 만들어 줘', 3],
  ['Create 5 tasks to prepare our quarterly report', 5], ['분기 마감 준비를 할 일 10개로 쪼개서 업무로 추가해 줘', 10],
];
const SCHED = ['매주 월요일에 미수금 보내 줘', '매일 아침 9시에 늦은 업무 알려 줘', '매달 1일에 매출 정리해서 보내 줘', '매주 금요일마다 확인 필요한 거 정리해 줘', '앞으로 매일 저녁에 오늘 한 일 요약해 줘', '격주로 고객별 진행 상황 보고해 줘', 'Every Monday send me unpaid invoices', 'Send me a daily summary of overdue tasks', '때마다 새 메일 오면 자동으로 정리해 줘', '매월 말에 연체된 청구서 챙겨 줘'];

(async () => {
  const users = await Promise.all(['owner', 'member1', 'member2'].map(async (e) => (await User.findOne({ where: { email: `${e}@test.planq.kr` } })).id));
  const ask = async (uid, question, history = []) => {
    for (let k = 0; k < 3; k += 1) {
      const r = await fetch('http://127.0.0.1:3003/api/cue/help', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt.sign({ userId: uid }, process.env.JWT_SECRET, { expiresIn: '10m' })}`, 'X-Workspace-Id': String(BIZ), 'X-Workspace-Pinned': '1', 'X-PlanQ-Ai-Test': 'task-count' }, body: JSON.stringify({ question, mode: 'workspace', history, page_context: { path: '/today' } }) });
      if (r.status !== 429) return { status: r.status, d: (await r.json().catch(() => ({}))).data || {} };
      const w = Number(r.headers.get('retry-after')) || 30; if (w > 90) break; await new Promise((x) => { setTimeout(x, (w + 1) * 1000); });
    }
    return { status: 429, d: {} };
  };
  const jobs = [];
  if (!process.argv.includes('--only-schedule')) for (let k = 0; k < arg('--rounds', 3); k += 1) for (const c of CASES.slice(0, arg('--take', 99))) jobs.push({ kind: 'count', q: c[0], want: c[1], h: c[2] });
  if (!process.argv.includes('--take')) for (const q of SCHED) jobs.push({ kind: 'sched', q });
  const out = []; let at = arg('--from', 0);   // 끊긴 시험을 이어서
  await Promise.all(users.flatMap((u) => [u, u]).map(async (u) => { while (at < jobs.length) { const j = jobs[at]; at += 1; const r = await ask(u, j.q, j.h); out.push({ ...j, h: undefined, ...r }); } }));
  const c = out.filter((x) => x.kind === 'count' && x.status === 200); const s = out.filter((x) => x.kind === 'sched' && x.status === 200);
  for (const x of c) { const p = (x.d.proposed_actions || []).find((y) => y.tool === 'task_batch'); x.got = p ? p.candidates.length : (x.d.proposed_actions || []).filter((y) => y.tool === 'create_task').length; x.told = !!p && (p.requested_count || 0) > x.got; }
  const miss = c.filter((x) => x.got !== x.want); const silent = miss.filter((x) => x.got < x.want && !x.told); const sbad = s.filter((x) => !/아직 안 됩니다|not available yet/.test(x.d.answer || ''));
  for (const x of miss) console.log(`· ${x.q.replace(/\n/g, '/').slice(0, 60)} — 부탁 ${x.want} · 담김 ${x.got}${x.told ? ' (카드가 말함)' : ''} · ${String(x.d.answer || '').slice(0, 80)}`);
  for (const x of sbad) console.log(`· 예약 ${x.q} → ${String(x.d.answer || '').slice(0, 120)}`);
  console.log(JSON.stringify({ measured: c.length, match: c.length - miss.length, silent_drop: silent.length, schedule: `${s.length - sbad.length}/${s.length}`, not_200: out.filter((x) => x.status !== 200).map((x) => x.status) }));
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(2); });
