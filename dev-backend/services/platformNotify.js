// 플랫폼 관리자 알림 발송 헬퍼 — platform_admin role 사용자들에게 fan-out.
//
// 6 가지 event_kind 지원: inquiry / signup / payment / subscription / trial / feedback
// 각 이벤트마다 routes/inquiries.js, auth.js, services/billing.js 등에서 호출.
//
// 채널 정책:
//   - email: 즉시 발송 (notification_prefs business_id NULL + email 채널 isAllowed 체크)
//   - inbox·push: `notify()` 한 곳으로 보낸다 (business_id NULL = 플랫폼 알림 — 어느 워크스페이스 창에서든 종에 뜬다).
//     ★ 2026-10-08 — 여태 «미구현» 이었다. 그런데 관리자 알림 설정 화면(/admin/notifications)은 인박스·디바이스
//       토글을 보여 줘서 **받는 것처럼 보였고**, 입금 통보는 메일함에만 쌓였다(Irene: "입금확인해야 하는거 알림이 안떠").
//       메일은 위에서 따로 보내므로 notify 에는 skipChannels:['email'] — 안 그러면 두 통이 된다.
//   - client_crash 는 메일만 (설정 화면 설명과 같다 — 같은 오류가 몰려 종을 덮지 않게).
//
// notification_prefs row 가 없으면 default ON (열린 문화). 명시적 OFF 만 차단.

const { User } = require('../models');
const { appUrl } = require('../utils/appUrl');
const APP_URL = appUrl();

const EMAIL_ONLY_KINDS = new Set(['client_crash']);

// emailOnly — 이번 호출만 메일로(종·기기 푸시 없음). 푸시 장애 경보처럼 «푸시로 알리면 안 되는» 것에 쓴다(2026-12-04).
// noEmail — 종·푸시만(«막힘 한 줄» 처럼 바로 보되 메일함을 채우지 않을 것, 2026-12-29).
// critical — 서비스가 멈춘 긴급(services/aiOutage). 개인이 이 종류 메일을 꺼 두었어도 보내고, 종·푸시는 근무 시간 밖에도 바로 간다(2026-12-23).
async function notifyPlatformAdmins({ eventKind, title, body, link, ctaLabel, relatedEntityId, emailOnly = false, noEmail = false, critical = false }) {
  try {
    const admins = await User.findAll({
      where: { platform_role: 'platform_admin', status: 'active' },
      attributes: ['id', 'name', 'email'],
    });
    if (!admins.length) return { sent: 0, skipped: 0 };

    const notifications = require('../routes/notifications');
    const emailService = require('./emailService');
    let sent = 0, skipped = 0;
    for (const adm of admins) {
      if (noEmail) break;
      if (!adm.email) { skipped += 1; continue; }
      const allow = critical || await notifications.isAllowed(adm.id, null, eventKind, 'email');
      if (!allow) { skipped += 1; continue; }
      await emailService.sendNotificationEmail({
        to: adm.email,
        title, body, link, ctaLabel,
        businessId: null,
        eventKind,
        recipientUserId: adm.id,
        relatedEntityId: relatedEntityId || null,
      }).catch(() => null);
      sent += 1;
    }
    if (!emailOnly && !EMAIL_ONLY_KINDS.has(eventKind)) {
      const { notify } = notifications;
      await Promise.all(admins.map((adm) => notify({
        userId: adm.id,
        businessId: null,
        eventKind,
        title,
        body,
        link,
        ctaLabel,
        skipChannels: ['email'],
        ...(critical ? { urgent: true, bypassQuiet: 'always' } : {}),
      }).catch((e) => console.warn('[platformNotify inapp]', eventKind, e.message))));
    }
    return { sent, skipped };
  } catch (e) {
    console.warn('[platformNotify]', eventKind, 'failed:', e.message);
    return { sent: 0, skipped: 0, error: e.message };
  }
}

module.exports = { notifyPlatformAdmins, APP_URL };
