// 푸시 실패 뒤처리 회귀 검사 (services/pushHealth · 2026-12-04 Fable 설계) — dev 전용, 만든 행은 끝에 지운다. 실행: node scripts/check-push-health.js
const path = require('path');
const pn = require('../services/platformNotify');
const sentMails = [];
pn.notifyPlatformAdmins = async (a) => { sentMails.push(a); return { sent: 1 }; };
const { PushLog, PushSubscription } = require('../models'); const { sequelize } = require('../config/database');
const H = require('../services/pushHealth');
const { classifyPushFailure } = require('../services/pushTransient');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const H1 = 3600 * 1000;
const made = { subs: [], logs: [] };
async function mkSub(uid, ep) { const s = await PushSubscription.create({ user_id: uid, kind: ep.startsWith('apns:') ? 'apns' : 'webpush', endpoint: ep, p256dh: 'x'.repeat(87), auth: 'y'.repeat(22) }); made.subs.push(s.id); return s; }
async function mkLog(o, agoMs) { const r = await PushLog.create(o); made.logs.push(r.id); await sequelize.query('UPDATE push_logs SET created_at=? WHERE id=?', { replacements: [new Date(Date.now() - agoMs), r.id] }); return r; }
(async () => {
  const UID = 62; // dev 시험 계정 UserB
  const HOST = 'test-heal.example';
  const tag = 'https://' + HOST + '/' + Date.now();
  try {
    console.log('분류');
    ok(classifyPushFailure('web', 403, 'unexpected response code') === 'device', '웹 403 = 기기');
    ok(classifyPushFailure('apns', 403, 'InvalidProviderToken') === 'ours', 'APNs 403 provider = 우리');
    ok(classifyPushFailure('apns', 400, 'BadDeviceToken') === 'device', 'APNs 400 = 기기');
    ok(classifyPushFailure('web', 503, '') === 'transient', '503 = 일시');
    ok(classifyPushFailure('web', 429, '') === 'ours', '429 = 우리');
    ok(classifyPushFailure('web', 0, 'p256dh value should be 65 bytes long') === 'device', '깨진 키 = 기기');
    // Fable 완료 검증 FAIL(2026-12-04) — 네트워크 계층 오류가 «기기» 로 떨어지면 오만료·거짓 메일
    for (const [ch, rs] of [['web', 'getaddrinfo EAI_AGAIN web.push.apple.com'], ['web', 'getaddrinfo ENOTFOUND fcm.googleapis.com'],
      ['web', 'connect ECONNREFUSED 1.2.3.4:443'], ['apns', 'ENOTFOUND (재시도 1회 후)'], ['apns', 'ERR_HTTP2_GOAWAY_SESSION (재시도 1회 후)'],
      ['apns', 'connect_error (재시도 1회 후)'], ['fcm', 'EAI_AGAIN (재시도 1회 후)'], ['fcm', 'fetch failed'], ['fcm', 'fcm_token_empty'],
      ['web', 'Deadlock found when trying to get lock'], ['web', null]]) {
      ok(classifyPushFailure(ch, 0, rs) === 'transient', `코드 없는 «${rs}» = 일시`);
    }
    ok(classifyPushFailure('apns', 0, 'no_token') === 'device', '토큰 없음 = 기기');
    ok(classifyPushFailure('apns', 0, 'token_error') === 'ours', '우리 키 생성 실패 = 우리');

    console.log('① 3회 영구 실패(1시간 넘게) + 같은 host 다른 구독 성공 → 만료');
    const a = await mkSub(UID, tag + '/a'); const other = await mkSub(UID + 0, tag + '/other');
    for (const ago of [2 * H1, H1, 0]) await mkLog({ user_id: UID, subscription_id: a.id, endpoint_host: HOST, status: 'failed', status_code: 403, error_message: 'gone-ish' }, ago);
    await mkLog({ user_id: UID, subscription_id: other.id, endpoint_host: HOST, status: 'sent', status_code: 201 }, H1 / 2);
    ok(await H.maybeSelfHeal(a, UID) === 'expired', '만료됨');
    await a.reload(); ok(a.expired_at && a.endpoint.startsWith(`expired:${a.id}:`), '만료 표기 같은 식');
    const healLog = await PushLog.findOne({ where: { subscription_id: a.id, status: 'expired' } }); if (healLog) made.logs.push(healLog.id);
    ok(healLog && /^self_heal:/.test(healLog.error_message), 'self_heal 기록');

    console.log('② 몇 초 안 몰림 → 만료 안 됨');
    const b = await mkSub(UID, tag + '/b');
    for (const ago of [3000, 2000, 1000]) await mkLog({ user_id: UID, subscription_id: b.id, endpoint_host: HOST, status: 'failed', status_code: 403 }, ago);
    await mkLog({ user_id: UID, subscription_id: other.id, endpoint_host: HOST, status: 'sent', status_code: 201 }, 500); // 성공 증거는 있다 — 간격만이 막아야 한다
    ok(await H.maybeSelfHeal(b, UID) === null, '그대로');

    console.log('③ 성공 증거 없음 → 만료 안 됨');
    const HOST2 = 'test-heal-nosuccess.example';
    const c = await mkSub(UID, 'https://' + HOST2 + '/' + Date.now());
    for (const ago of [2 * H1, H1, 0]) await mkLog({ user_id: UID, subscription_id: c.id, endpoint_host: HOST2, status: 'failed', status_code: 403 }, ago);
    ok(await H.maybeSelfHeal(c, UID) === null, '그대로');

    console.log('④ 일시 실패 → 만료 안 됨');
    const d = await mkSub(UID, tag + '/d');
    for (const ago of [2 * H1, H1, 0]) await mkLog({ user_id: UID, subscription_id: d.id, endpoint_host: HOST, status: 'failed', status_code: 503 }, ago);
    ok(await H.maybeSelfHeal(d, UID) === null, '그대로');

    console.log('④-2 네트워크 오류 3회(1시간+, 성공 증거 있음) → 만료 안 됨');
    const n = await mkSub(UID, tag + '/net');
    for (const ago of [2 * H1, H1, 0]) await mkLog({ user_id: UID, subscription_id: n.id, endpoint_host: HOST, status: 'failed', status_code: null, error_message: 'getaddrinfo EAI_AGAIN ' + HOST }, ago);
    await mkLog({ user_id: UID, subscription_id: other.id, endpoint_host: HOST, status: 'sent', status_code: 201 }, 100);
    ok(await H.maybeSelfHeal(n, UID) === null, '그대로');

    console.log('⑦ APNs provider 403 → 만료 안 됨');
    const e = await mkSub(UID, 'apns:test' + Date.now());
    for (const ago of [2 * H1, H1, 0]) await mkLog({ user_id: UID, subscription_id: e.id, endpoint_host: 'apns', status: 'failed', status_code: 403, error_message: 'InvalidProviderToken' }, ago);
    await mkLog({ user_id: UID, subscription_id: other.id, endpoint_host: 'apns', status: 'sent', status_code: 200 }, H1 / 2);
    ok(await H.maybeSelfHeal(e, UID) === null, '그대로');

    console.log('경보 판정(순수)');
    const r = (u, s, code = 403, host = 'web.push.apple.com', msg = 'x') => ({ user_id: u, subscription_id: s, endpoint_host: host, status_code: code, error_message: msg });
    ok(!H.judgeSystemic([r(62, 1), r(62, 1), r(62, 1)]).alert, '한 사용자 3회 → 경보 0 (옛 경보 조건)');
    const shared = new Map([[1, 'E'], [2, 'E'], [3, 'E']]);
    ok(!H.judgeSystemic([r(1, 1), r(2, 2), r(3, 3)], shared).alert, '⑤ 한 기기 3계정 → 경보 0');
    ok(H.judgeSystemic([r(1, 1), r(2, 2), r(3, 3)]).alert, '⑥ 기기 3·사용자 3 → 경보 1');
    ok(H.judgeSystemic([r(62, 9, 403, 'apns', 'InvalidProviderToken'), r(62, 9, 403, 'apns', 'InvalidProviderToken'), r(62, 9, 403, 'apns', 'InvalidProviderToken')]).alert, '⑦ 우리 탓 3건 → 경보 1');
    ok(!H.judgeSystemic([r(1, 1, 503), r(2, 2, 503), r(3, 3, 503)]).alert, '일시 실패만 → 경보 0');
    ok(!H.judgeSystemic([r(1, 1, null, 'fcm', 'fetch failed'), r(2, 2, null, 'web.push.apple.com', 'getaddrinfo EAI_AGAIN web.push.apple.com'), r(3, 3, 0, 'apns', 'ENOTFOUND (재시도 1회 후)')]).alert, '네트워크 순간 장애 3명·3기기 → 경보 0');

    console.log('⑥ 실제 집계 + 6시간 스로틀 + 메일만');
    H._resetForTest();
    for (let i = 0; i < 3; i++) { const s = await mkSub(UID, tag + '/sys' + i); await mkLog({ user_id: [62, 63, 64][i], subscription_id: s.id, endpoint_host: HOST, status: 'failed', status_code: 400 }, 1000); }
    const j1 = await H.maybeAlertSystemic(Date.now());
    ok(j1 && j1.alert && sentMails.length === 1, '경보 1');
    ok(sentMails[0] && sentMails[0].emailOnly === true && /^\[운영\]/.test(sentMails[0].title), '메일만 · [운영]');
    const j2 = await H.maybeAlertSystemic(Date.now() + 2 * 60 * 1000);
    ok(j2 === null && sentMails.length === 1, '6시간 안 재발 → 0');

    console.log('⑧ 양성 대조 — 성공 증거 가드를 끄면 ③이 만료로 뒤집히는가');
    const orig = PushLog.count; PushLog.count = async () => 1;
    ok(await H.maybeSelfHeal(c, UID) === 'expired', '가드 끄면 만료(검사가 가드를 실제로 본다)');
    PushLog.count = orig;
    console.log(sentMails[0] && sentMails[0].body);
  } catch (err) { fail++; console.error(err); }
  finally {
    await PushLog.destroy({ where: { id: made.logs } });
    await PushLog.destroy({ where: { subscription_id: made.subs } });
    await PushSubscription.destroy({ where: { id: made.subs } });
    console.log(`\n결과 ${pass} 통과 / ${fail} 실패`);
    process.exit(fail ? 1 : 0);
  }
})();
