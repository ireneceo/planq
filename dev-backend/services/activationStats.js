// 활성(activated) 판정 — 한 곳 (2026-12-14 · docs/marketing/AD_MEASUREMENT_DESIGN.md §2 · [Fable] calc 최종 문장).
//
//   활성 = 가입 시각부터 168시간 안에, 그 사람이 **대표(owner_id)인 워크스페이스**(삭제된 것 제외)에서 아래 넷 중 하나 이상.
//   (a) 업무 — 사람이 직접 만든 업무 3건 이상. **허용 목록**: created_via NULL·'manual' ∧ from_candidate_id NULL(AI 추출 후보 등록 제외)
//       ∧ 정기 업무 회차 아님 ∧ AI 계정 작성 아님. 그 밖의 created_via(cue·ai_draft·agent·mail_reply·template·payroll …)는 전부 «안 셈» —
//       새 자동 경로가 생겨도 기본이 제외다(Fable 완료 검증 2026-12-14 차단 1). ★ 'template'·'payroll' 표식은 2026-12-14 부터 —
//       그 전에 만든 템플릿·급여 송금 업무는 표식이 없어 가를 수 없다(광고 코호트는 그 뒤라 영향 없음, 기록).
//        ★ 업무는 지우면 행이 사라진다(소프트 삭제 칸 없음) — 지운 업무는 셀 수 없다(설계 «지워도 셈» 의 한계, 기록).
//   (b) 사람 — 본인 외 멤버(business_members joined_at) 또는 고객(clients accepted_at/joined_at, 계정 있음) 1명 이상이 창 안에 합류.
//   (c) 대화 — 고객방(channel_type 'customer' · 고객 참여자 있음)에 사람이 쓴 메시지(kind 'text' · is_ai 0 · 보낸 사람 AI 계정 아님) 1건 이상.
//   (d) 문서·청구 — 견적서·계약서·청구서를 고객에게 발행·공유(문서 shared_at · 청구서 sent_at) 1건 이상. 작성만은 제외.
//   판정은 이벤트 시각이 창 안인지로(오늘 상태가 아님). 분모(성숙) = 가입 후 168시간 지난 사람 — 호출부(adPerformanceStats)가 자른다.
//   바꾸려면 Fable calc 를 다시 받는다.
const { sequelize } = require('../config/database');

const WINDOW_H = 168;
const DOC_KINDS = ['quote', 'contract', 'invoice', 'proposal', 'sow', 'nda'];

/**
 * @param {number[]} userIds
 * @returns {Promise<Map<number,{a:boolean,b:boolean,c:boolean,d:boolean}>>}
 */
async function activationFlags(userIds) {
  const out = new Map();
  if (!userIds.length) return out;
  const ids = userIds.map(Number).filter(Number.isInteger);
  // 대표 워크스페이스 × 창(가입 ~ +168h). 한 사람이 여러 워크스페이스 대표면 어느 하나라도.
  const own = `SELECT u.id uid, b.id bid, u.created_at t0, u.created_at + INTERVAL ${WINDOW_H} HOUR t1
                 FROM users u JOIN businesses b ON b.owner_id = u.id AND b.deleted_at IS NULL
                WHERE u.id IN (:ids)`;
  const [rows] = await sequelize.query(
    `SELECT o.uid,
       (SELECT COUNT(*) FROM tasks t JOIN users cu ON cu.id = t.created_by
         WHERE t.business_id = o.bid AND t.created_at BETWEEN o.t0 AND o.t1
           AND t.recurrence_parent_id IS NULL AND cu.is_ai = 0 AND t.from_candidate_id IS NULL
           AND (t.created_via IS NULL OR t.created_via = 'manual')) AS a_n,
       EXISTS (SELECT 1 FROM business_members m
         WHERE m.business_id = o.bid AND m.user_id IS NOT NULL AND m.user_id <> o.uid
           AND m.role IN ('member','admin') AND m.joined_at BETWEEN o.t0 AND o.t1) AS b_m,
       EXISTS (SELECT 1 FROM clients c
         WHERE c.business_id = o.bid AND c.user_id IS NOT NULL AND c.user_id <> o.uid
           AND COALESCE(c.accepted_at, c.joined_at) BETWEEN o.t0 AND o.t1) AS b_c,
       EXISTS (SELECT 1 FROM messages msg
           JOIN conversations cv ON cv.id = msg.conversation_id
           JOIN users su ON su.id = msg.sender_id
         WHERE cv.business_id = o.bid AND cv.channel_type = 'customer'
           AND EXISTS (SELECT 1 FROM conversation_participants cp WHERE cp.conversation_id = cv.id AND cp.role = 'client' AND cp.is_viewer = 0)
           AND msg.kind = 'text' AND msg.is_ai = 0 AND su.is_ai = 0
           AND msg.created_at BETWEEN o.t0 AND o.t1) AS c_x,
       EXISTS (SELECT 1 FROM documents d
         WHERE d.business_id = o.bid AND d.kind IN (:docKinds) AND d.shared_at BETWEEN o.t0 AND o.t1) AS d_doc,
       EXISTS (SELECT 1 FROM invoices iv
         WHERE iv.business_id = o.bid AND iv.sent_at BETWEEN o.t0 AND o.t1) AS d_inv
     FROM (${own}) o`,
    { replacements: { ids, docKinds: DOC_KINDS } },
  );
  for (const r of rows) {
    const prev = out.get(Number(r.uid)) || { a: false, b: false, c: false, d: false };
    out.set(Number(r.uid), {
      a: prev.a || Number(r.a_n) >= 3,
      b: prev.b || !!Number(r.b_m) || !!Number(r.b_c),
      c: prev.c || !!Number(r.c_x),
      d: prev.d || !!Number(r.d_doc) || !!Number(r.d_inv),
    });
  }
  return out;
}

const isActive = (f) => !!f && (f.a || f.b || f.c || f.d);

module.exports = { activationFlags, isActive, WINDOW_H };
