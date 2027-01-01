// badge-sync.js 가 띄우는 시험 서버에만 끼운다(node -r). 밖으로 나가는 길(애플·구글·브라우저 푸시·메일)을 전부 가짜로 바꾸고 기록만 남긴다.
const fs = require('fs');
const put = (o) => fs.appendFileSync(process.env.BADGE_CHECK_OUT, `${JSON.stringify(o)}\n`);
const apns = require('../../services/apns_sender');
apns.sendApns = async (token, payload) => {
  const code = Number(fs.existsSync(`${process.env.BADGE_CHECK_OUT}.status`) ? fs.readFileSync(`${process.env.BADGE_CHECK_OUT}.status`, 'utf8') : 200);
  put({ ch: 'apns', silent: !!payload.silentBadge, badge: payload.badge, req: apns.buildApnsRequest(payload) });
  return code === 200 ? { ok: true, status: 200 } : { ok: false, status: code, reason: 'fake' };
};
require('../../services/fcm_sender').sendFcm = async (t, p) => { put({ ch: 'fcm', badge: p.badge }); return { ok: true, status: 200 }; };
require('web-push').sendNotification = async (sub, json) => { put({ ch: 'web', badge: JSON.parse(json).badge }); return { statusCode: 201 }; };
require('nodemailer').createTransport = () => ({ sendMail: async () => { put({ ch: 'mail' }); return { messageId: 'x' }; }, verify: async () => true, close() {} });
const sync = require('../../services/badgeSync');
// 시험 중에 조건을 바꾼다(서버를 다시 띄우지 않게) — 신호가 올 때마다 조건 파일을 읽는다
const listen = sync.onBroadcast;
sync._setTiming({ waitMs: 400, gapMs: 0 });
sync.onBroadcast = (packet, opts) => {
  const f = `${process.env.BADGE_CHECK_OUT}.ctl`;
  const c = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  sync._setTiming({ gapMs: c.gapMs || 0 });
  process.env.PUSH_BADGE_SYNC = c.PUSH_BADGE_SYNC || '1';
  process.env.PLANQ_OUTBOUND_DISABLED = c.PLANQ_OUTBOUND_DISABLED || '';
  if (c.hook === 'off') return;   // 양성 대조 — 신호를 안 듣는 서버
  listen(packet, opts);
};
