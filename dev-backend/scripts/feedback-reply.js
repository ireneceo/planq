#!/usr/bin/env node
// feedback-reply — 운영 피드백에 답글을 단다(개발완료 단계). 2026-10-07 Irene:
//   "개발완료 스킬에는 운영서버 피드백에서 완료한 것과 조치한 것에 대한 안내답변을 다 하게 하자."
//
// 관리자 화면의 [답변] 과 **같은 함수**(services/feedbackRespond)를 쓴다 — 상태·답글·보고자 알림이 같이 간다.
//
// 입력 JSON: [{ "id": 457, "status": "in_progress"|"done"|"wontfix"|"keep"|…, "response": "안내 문구" }, …]
//   - status "keep"(또는 생략) = 지금 상태 그대로 답글만(첫 답장 — 상태 전이·감사 없음, 보고자 알림은 간다). 2026-12-15 끝까지 자동.
//   - status 는 사실대로: 운영에 **배포까지 끝난 것만 done**. 고쳤지만 배포 전이면 in_progress(반영중) + "다음 배포에 반영".
//   - 전이는 services/feedbackStatus 가 판정한다(2026-10-22 승인 체계) — 승인 안 된 건(접수·검토중)을 반영중으로 올리면
//     거절하고 건너뛴다(«승인 전»). 문의 답변(접수·검토중 → done/wontfix)은 그대로 된다.
//   - 이미 같은 답글이 달려 있으면 건너뛴다(멱등 — 두 번 돌려도 알림이 두 번 가지 않는다).
//
// 사용(운영 — 이 파일은 배포 rsync 로 /opt/planq/backend/scripts 에 있다. 배포 전이면 /tmp 로 복사):
//   node scripts/feedback-reply.js /tmp/replies.json            # dry-run(기본) — 무엇이 바뀌는지 출력
//   node scripts/feedback-reply.js /tmp/replies.json --apply    # 실제 저장 + 알림
//   (--actor <user_id> 를 주면 responded_by 로 남는다. 기본은 platform_admin 첫 사용자)
require('dotenv').config();
const fs = require('fs');

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const APPLY = args.includes('--apply');
const ALLOW_WONTFIX = args.includes('--allow-wontfix');
const actorIdx = args.indexOf('--actor');
if (!file) { console.error('사용: node scripts/feedback-reply.js <replies.json> [--apply] [--actor <user_id>]'); process.exit(1); }

(async () => {
  const { FeedbackItem, User } = require('../models');
  const { respondToFeedback, ALLOWED_STATUS } = require('../services/feedbackRespond');
  const list = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(list)) throw new Error('JSON 은 배열이어야 한다');

  let actorUserId = actorIdx >= 0 ? Number(args[actorIdx + 1]) : null;
  if (!actorUserId) {
    const admin = await User.findOne({ where: { platform_role: 'platform_admin' }, order: [['id', 'ASC']], attributes: ['id'] });
    actorUserId = admin ? admin.id : null;
  }

  // dry-run 판정도 실제 적용과 같은 역할로 본다(관리자 아닌 actor 면 승인 전이가 적용 때 거절된다)
  const actorRow = actorUserId ? await User.findByPk(actorUserId, { attributes: ['platform_role'] }) : null;
  const actorIsAdmin = !!actorRow && actorRow.platform_role === 'platform_admin';
  for (const r0 of list) {
    const id = Number(r0.id);
    const keep = r0.status === undefined || r0.status === null || r0.status === '' || r0.status === 'keep';
    const cur = keep && id ? await FeedbackItem.findByPk(id, { attributes: ['status'] }) : null;
    const r = keep ? { ...r0, status: cur ? cur.status : 'keep' } : r0;
    const response = String(r.response || '').trim();
    if (!id || !response || !ALLOWED_STATUS.includes(r.status)) { console.log(`#${r.id} 건너뜀 — id·status·response 확인`); continue; }
    const item = await FeedbackItem.findByPk(id);
    if (!item) { console.log(`#${id} 없음`); continue; }
    // 옆문 막기(2026-12-15 Fable K) — 이 스크립트의 행위자는 «첫 플랫폼관리자» 라 승인하면 사람으로 꾸며진다.
    //   승인은 관리자 화면 또는 scripts/feedback-ai-approve.js · 거절(wontfix)은 Irene 이 정한 것만(--allow-wontfix).
    if (r.status === 'queued' && item.status !== 'queued' && !item.approved_at) { console.log(`#${id} 거절 — 승인은 이 스크립트로 하지 않는다(관리자 화면 또는 feedback-ai-approve.js)`); continue; }
    // 사람이 보류한 건을 다시 여는 것도 Irene 결정이다(Fable 완료 검증 비차단 1 — 다시 열고 AI 승인으로 이어지는 두 명령 길)
    if (item.status === 'wontfix' && r.status !== 'wontfix' && !ALLOW_WONTFIX) { console.log(`#${id} 거절 — 보류된 건을 다시 여는 것은 Irene 이 정한 것만: --allow-wontfix`); continue; }
    if (r.status === 'wontfix' && item.status !== 'wontfix' && !ALLOW_WONTFIX) { console.log(`#${id} 거절 — 보류(거절)는 Irene 이 정한 것만: --allow-wontfix`); continue; }
    if (item.status === r.status && String(item.admin_response || '').trim() === response) { console.log(`#${id} 이미 같은 답글 — 건너뜀`); continue; }
    console.log(`#${id} [${item.status} → ${r.status}] ${item.title}\n    ↳ ${response.replace(/\n/g, ' ')}`);
    if (!APPLY) {
      // dry-run 도 같은 판정을 미리 본다 — 적용 때 거절될 줄을 미리 알린다
      try { require('../services/feedbackStatus').planTransition(item, r.status, { id: actorUserId, isPlatformAdmin: actorIsAdmin }); }
      catch (e) { console.log(`    ✗ 거절 예정 — ${e.code || e.message}`); }
      continue;
    }
    try {
      await respondToFeedback(item, { status: r.status, admin_response: response, actorUserId, waitNotify: true });
    } catch (e) {
      if (!e || !e.code) throw e;
      console.log(`    ✗ 거절 — ${e.code} (승인 전이면 관리자 화면에서 검토중 → 진행대기 승인부터)`);
    }
  }
  console.log(APPLY ? '적용 완료' : '(dry-run — --apply 를 주면 저장·알림)');
  process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
