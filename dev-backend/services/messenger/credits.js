// 메신저 업무 알림 크레딧 — 잔액·원장을 바꾸는 문은 이 파일 하나 (설계 docs/messenger-integration/STEP1_CREDITS_DESIGN.md §3)
//   · 잔액 행을 FOR UPDATE 로 잠근 채 바꾸고, 같은 트랜잭션에서 원장 한 줄 — Σ원장(칸별) = 잔액(칸별)
//   · 월 포함량은 cron 없이 읽거나 쓸 때 지급(이 달이 아니면 지난 달 남은 것은 expire, 이 달 것을 grant)
//   · 차감은 보내기 전(reserve) — 실패·건너뜀이면 refund 로 같은 칸에 되돌린다(차감 ref 당 1회, 포함분은 같은 달일 때만)
//   · 결제·체험 안내(account)·인증 코드(verify)는 여기를 거치지 않는다(우리 비용 — Irene 정책 4)
const crypto = require('crypto');
const { Op } = require('sequelize');
const R = require('../../config/messengerRates');

// 이 달(KST) 'YYYY-MM'
function periodOf(date = new Date()) {
  return new Date(date.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 7);
}

// 잔액 행은 트랜잭션 밖에서 먼저 만든다 — 안에서 INSERT IGNORE 하면 중복 키 공유 잠금 뒤 FOR UPDATE 로 올리다 동시 차감끼리 교착(시험으로 잡음)
async function ensureRow(businessId) {
  const { sequelize } = require('../../config/database');
  await sequelize.query(
    'INSERT IGNORE INTO messenger_credit_balances (business_id, included_total, included_remaining, paid_remaining, created_at, updated_at) VALUES (?, 0, 0, 0, NOW(), NOW())',
    { replacements: [businessId] },
  );
}

async function lockRow(t, businessId) {
  const { MessengerCreditBalance } = require('../../models');
  const row = await MessengerCreditBalance.findByPk(businessId, { transaction: t, lock: t.LOCK.UPDATE });
  if (!row) throw new Error('messenger_credit_row_missing');   // ensureRow 를 먼저 부르지 않은 호출부
  return row;
}

async function addLedger(t, row, bucket, delta, reason, refType, refId) {
  const { MessengerCreditLedger } = require('../../models');
  const after = bucket === 'included' ? row.included_remaining : row.paid_remaining;
  await MessengerCreditLedger.create({
    business_id: row.business_id, bucket, delta, reason, ref_type: refType, ref_id: String(refId).slice(0, 40), balance_after: after,
  }, { transaction: t });
}

// 이 달 포함량·충전분 만료를 맞춘다(잠근 행에서). 바뀌면 저장까지.
async function roll(t, row, planCode, now = new Date()) {
  const cur = periodOf(now);
  const want = R.includedFor(planCode);
  let dirty = false;
  if (row.paid_remaining > 0 && row.paid_expires_at && new Date(row.paid_expires_at) <= now) {
    const n = row.paid_remaining;
    row.paid_remaining = 0;
    await addLedger(t, row, 'paid', -n, 'expire', 'expiry', new Date(row.paid_expires_at).toISOString().slice(0, 10));
    row.paid_expires_at = null;   // 만료일을 남겨 두면 다음에 들어온 충전분이 같은 날짜로 또 만료돼 원장 키가 겹친다(Fable 완료 검증 비차단 3)
    dirty = true;
  } else if (row.paid_remaining === 0 && row.paid_expires_at && new Date(row.paid_expires_at) <= now) {
    row.paid_expires_at = null; dirty = true;
  }
  if (row.included_period !== cur) {
    if (row.included_period && row.included_remaining > 0) {
      const n = row.included_remaining;
      row.included_remaining = 0;
      await addLedger(t, row, 'included', -n, 'expire', 'period', row.included_period);
    }
    row.included_period = cur;
    row.included_total = want;
    row.included_remaining = want;
    row.low_notified_key = null;
    row.empty_notified_key = null;
    if (want > 0) await addLedger(t, row, 'included', want, 'grant_monthly', 'period', `${cur}:${want}`);
    dirty = true;
  } else if (want > row.included_total) {
    // 달 중 올린 플랜 — 차액만 더한다(내린 것은 다음 달부터)
    const diff = want - row.included_total;
    row.included_total = want;
    row.included_remaining += diff;
    await addLedger(t, row, 'included', diff, 'grant_monthly', 'period', `${cur}:${want}`);
    dirty = true;
  }
  if (dirty) await row.save({ transaction: t });
  return row;
}

const view = (row) => ({
  period: row.included_period,
  included_total: row.included_total,
  included_remaining: row.included_remaining,
  paid_remaining: row.paid_remaining,
  paid_expires_at: row.paid_expires_at,
  remaining: row.included_remaining + row.paid_remaining,
});

// 소진·20% 이하 안내 — 잠근 행에서 키를 찍고(같은 달 1회), 보내는 것은 커밋 뒤
function noticeDue(row) {
  const key = row.included_period;
  const left = row.included_remaining + row.paid_remaining;
  if (left <= 0) {
    if (row.empty_notified_key === key) return null;
    row.empty_notified_key = key;
    return 'empty';
  }
  if (row.included_total > 0 && left <= Math.ceil(row.included_total * R.LOW_RATIO)) {
    if (row.low_notified_key === key) return null;
    row.low_notified_key = key;
    return 'low';
  }
  return null;
}

async function sendNotice(businessId, which, v) {
  try {
    const { BusinessMember, User, Business } = require('../../models');
    const owners = await BusinessMember.findAll({ where: { business_id: businessId, role: 'owner', removed_at: null }, attributes: ['user_id'] });
    const ids = owners.map((o) => o.user_id).filter(Boolean);
    if (!ids.length) return;
    const biz = await Business.findByPk(businessId, { attributes: ['name', 'brand_name'] });
    const users = await User.findAll({ where: { id: { [Op.in]: ids } }, attributes: ['id', 'language'] });
    const { notify } = require('../../routes/notifications');
    for (const u of users) {
      const en = u.language === 'en';
      const title = which === 'empty'
        ? (en ? 'Messenger alert credits are used up' : '메신저 알림 크레딧을 다 썼습니다')
        : (en ? 'Messenger alert credits are running low' : '메신저 알림 크레딧이 얼마 남지 않았습니다');
      const body = which === 'empty'
        ? (en ? 'KakaoTalk/WhatsApp work alerts are paused. Push, email and in-app notifications continue as usual.'
          : '카카오톡·WhatsApp 업무 알림을 잠시 보내지 않습니다. 앱 푸시·메일·앱 안 알림은 그대로 갑니다.')
        : (en ? `${v.remaining} left this month (included ${v.included_total}).` : `이번 달 남은 양 ${v.remaining}통(포함량 ${v.included_total}).`);
      await notify({
        userId: u.id, businessId, eventKind: 'subscription', title, body,
        link: '/business/settings/notifications', ctaLabel: en ? 'Notification settings' : '알림 설정',
        workspaceName: (biz && (biz.brand_name || biz.name)) || null,
        entityType: 'messenger_credit', entityId: Number(String(v.period || '').replace('-', '')) || null,
        suppressEscalation: true,
      });
    }
  } catch (e) { console.warn('[messenger credits notice]', e.message); }
}

/** 보내기 전 차감 — { ok, ref, credits } | { ok:false, reason:'no_credit' } */
async function reserve({ businessId, planCode, credits }) {
  await ensureRow(businessId);
  const { sequelize } = require('../../config/database');
  const need = Math.max(1, Number(credits) || 1);
  let notice = null;
  let snap = null;
  const out = await sequelize.transaction(async (t) => {
    const row = await roll(t, await lockRow(t, businessId), planCode);
    if (row.included_remaining + row.paid_remaining < need) {
      notice = noticeDue(row);
      if (notice) await row.save({ transaction: t });
      snap = view(row);
      return { ok: false, reason: 'no_credit' };
    }
    const ref = `s_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`;
    const fromIncluded = Math.min(row.included_remaining, need);
    const fromPaid = need - fromIncluded;
    if (fromIncluded) { row.included_remaining -= fromIncluded; await addLedger(t, row, 'included', -fromIncluded, 'send', 'send', ref); }
    if (fromPaid) { row.paid_remaining -= fromPaid; await addLedger(t, row, 'paid', -fromPaid, 'send', 'send', ref); }
    notice = noticeDue(row);
    await row.save({ transaction: t });
    snap = view(row);
    return { ok: true, ref, credits: need };
  });
  if (notice) setImmediate(() => { sendNotice(businessId, notice, snap); });
  return out;
}

/** 보내지 못한 차감을 되돌린다 — ref 당 1회 · 포함분은 차감한 달이 지금 달일 때만 */
async function refund({ businessId, ref }) {
  if (!ref) return { refunded: 0 };
  await ensureRow(businessId);
  const { MessengerCreditLedger } = require('../../models');
  const { sequelize } = require('../../config/database');
  return sequelize.transaction(async (t) => {
    const row = await lockRow(t, businessId);
    const done = await MessengerCreditLedger.count({ where: { business_id: businessId, reason: 'send_refund', ref_type: 'send', ref_id: ref }, transaction: t });
    if (done) return { refunded: 0 };
    const sends = await MessengerCreditLedger.findAll({ where: { business_id: businessId, reason: 'send', ref_type: 'send', ref_id: ref }, transaction: t });
    let n = 0;
    for (const s of sends) {
      const back = -s.delta;
      if (s.bucket === 'included') {
        if (periodOf(new Date(s.createdAt || s.get('created_at'))) !== row.included_period) continue;   // 지난 달 포함분은 이미 expire 로 닫혔다
        row.included_remaining += back;
      } else {
        // 충전분이 그새 만료·환불 회수로 닫혔으면(만료일 없음·지남) 되살리지 않는다 — 만료일 없는 충전분이 생기지 않게(Fable 완료 검증 비차단 3)
        if (!row.paid_expires_at || new Date(row.paid_expires_at) <= new Date()) continue;
        row.paid_remaining += back;
      }
      await addLedger(t, row, s.bucket, back, 'send_refund', 'send', ref);
      n += back;
    }
    if (n) await row.save({ transaction: t });
    return { refunded: n };
  });
}

/** 화면·관리자 — 이 달 지급까지 맞춘 잔액 */
async function status({ businessId, planCode }) {
  await ensureRow(businessId);
  const { sequelize } = require('../../config/database');
  return sequelize.transaction(async (t) => view(await roll(t, await lockRow(t, businessId), planCode)));
}

/** 관리자 손 조정(admin_adjust) — 충전분(paid)·포함분(included) ± · refId 당 1회(멱등). 음수로 0 아래는 거절. */
async function adjust({ businessId, planCode, bucket, delta, refId }) {
  await ensureRow(businessId);
  const { MessengerCreditLedger } = require('../../models');
  const { sequelize } = require('../../config/database');
  if (!['included', 'paid'].includes(bucket) || !Number.isInteger(delta) || !delta || !refId) return { ok: false, reason: 'invalid' };
  return sequelize.transaction(async (t) => {
    const row = await roll(t, await lockRow(t, businessId), planCode);
    if (await MessengerCreditLedger.count({ where: { business_id: businessId, reason: 'admin_adjust', ref_type: 'admin', ref_id: String(refId), bucket }, transaction: t })) return { ok: true, duplicate: true, ...view(row) };
    const key = bucket === 'included' ? 'included_remaining' : 'paid_remaining';
    if (row[key] + delta < 0) return { ok: false, reason: 'below_zero' };
    row[key] += delta;
    if (bucket === 'paid' && delta > 0 && !row.paid_expires_at) row.paid_expires_at = paidExpiryFrom(new Date());   // 충전분에는 늘 만료일이 있다
    await addLedger(t, row, bucket, delta, 'admin_adjust', 'admin', refId);
    await row.save({ transaction: t });
    return { ok: true, ...view(row) };
  });
}

// 포함량을 고를 플랜 — 유료일 때만 그 플랜, 아니면 free(0). 화면·차감·충전 착지가 같은 규칙(routes/messenger workspaceView 와 같다).
async function planCodeFor(businessId) {
  const ps = await require('./paid').paidStatus(businessId);
  return ps.paid ? ps.planCode : 'free';
}

// 만료일 — 마지막 충전 시각 + 12개월(새 충전이 전체를 연장 · 설계 §2)
function paidExpiryFrom(now = new Date()) {
  const d = new Date(now);
  d.setMonth(d.getMonth() + R.PAID_VALID_MONTHS);
  return d;
}

/** 충전 착지(S2) — 호출부 트랜잭션 안 · 결제 행을 먼저 잠근 뒤(잠금 순서 pay → 잔액). ensureRow 는 호출부가 트랜잭션 전에.
 *  원장 UNIQUE(purchase, payment, id, paid) 가 두 번째 착지를 막는다 — 그래도 먼저 세어 조용히 0 을 돌려준다. */
async function grantPurchaseInTx({ t, businessId, paymentId, credits, planCode, now = new Date() }) {
  const { MessengerCreditLedger } = require('../../models');
  const n = Math.max(0, Number(credits) || 0);
  if (!n) throw new Error('credit_pack_invalid');
  const row = await roll(t, await lockRow(t, businessId), planCode, now);   // 만료된 옛 충전분을 먼저 닫는다 — 안 그러면 새 만료일이 죽은 잔액을 되살린다
  if (await MessengerCreditLedger.count({ where: { business_id: businessId, reason: 'purchase', ref_type: 'payment', ref_id: String(paymentId) }, transaction: t })) {
    return { granted: 0, duplicate: true, ...view(row) };
  }
  row.paid_remaining += n;
  row.paid_expires_at = paidExpiryFrom(now);
  row.low_notified_key = null;     // 충전했으면 이 달 안내를 다시 울릴 수 있게(설계 §7 어긋난 점 2)
  row.empty_notified_key = null;
  await addLedger(t, row, 'paid', n, 'purchase', 'payment', paymentId);
  await row.save({ transaction: t });
  return { granted: n, ...view(row) };
}

/** 충전 환불(S2) — 그 결제로 들어온 크레딧 중 아직 남은 만큼만 거둔다(충전분 잔액 아래로는 안 감) · 결제당 1회.
 *  호출부 트랜잭션 안 · 잠금 순서 pay → (biz) → 잔액. ensureRow 는 호출부가 트랜잭션 전에. */
async function clawbackPurchaseInTx({ t, businessId, paymentId, credits, planCode, now = new Date() }) {
  const { MessengerCreditLedger } = require('../../models');
  const row = await roll(t, await lockRow(t, businessId), planCode, now);
  if (await MessengerCreditLedger.count({ where: { business_id: businessId, reason: 'refund', ref_type: 'payment', ref_id: String(paymentId) }, transaction: t })) {
    return { removed: 0, duplicate: true, ...view(row) };
  }
  const bought = await MessengerCreditLedger.count({ where: { business_id: businessId, reason: 'purchase', ref_type: 'payment', ref_id: String(paymentId) }, transaction: t });
  if (!bought) return { removed: 0, not_granted: true, ...view(row) };   // 착지 전 환불(있을 수 없음) — 거둘 것이 없다
  const take = Math.min(Math.max(0, Number(credits) || 0), row.paid_remaining);
  if (take > 0) {
    row.paid_remaining -= take;
    if (row.paid_remaining === 0) row.paid_expires_at = null;
    await addLedger(t, row, 'paid', -take, 'refund', 'payment', paymentId);
    await row.save({ transaction: t });
  }
  return { removed: take, ...view(row) };
}

module.exports = { periodOf, reserve, refund, status, adjust, planCodeFor, paidExpiryFrom, grantPurchaseInTx, clawbackPurchaseInTx, ensureRow, _roll: roll, _lockRow: lockRow, _ensureRow: ensureRow };
