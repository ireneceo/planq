// 연속 실패 자동 꺼짐 (docs/SNS_AUTOPILOT_DESIGN.md §3.5 — 메일 자동 회신 규칙 16 과 같은 모양).
//   markFailed 뒤 그 계정의 최근 끝난 3건(sent·failed, updated_at 순)이 모두 failed 이고 «결과 확인 안 됨»(result_unknown)이 하나도 없으면
//   → 그 채널의 «자동 발송 준비됨» 을 끈다(socialSettings.forceOff — 감사 social.ready_auto_off) + 알림 1번.
//   권한이 빠진 채널이 하루 한 건씩 30편을 전부 failed 로 만드는 것을 막는다. 다시 켜기는 사람(이미 증명된 채널이라 스위치가 켜진다).
const { Op } = require('sequelize');
const { SocialPost } = require('../../models');
const settings = require('./socialSettings');
const { notifyAdmins } = require('./socialNotify');

const RUN = 3;
const NOT_CHANNEL_FAULT = 'card_rerender_needed';
const isUnknown = (msg) => /^result_unknown/.test(String(msg || ''));

/** @returns {Promise<boolean>} 껐는가 */
async function checkAutoOff(account) {
  if (!account || !account.id) return false;
  const last = await SocialPost.findAll({
    // 우리 쪽 사정(옛 카드 다시 찍기 필요 — card_rerender_needed)은 채널 고장이 아니다 → 세지 않는다(Fable 완료 검증 6)
    where: { account_id: account.id, status: ['sent', 'failed'], [Op.or]: [{ error_message: null }, { error_message: { [Op.notLike]: `${NOT_CHANNEL_FAULT}%` } }] },
    order: [['updated_at', 'DESC'], ['id', 'DESC']], limit: RUN, attributes: ['id', 'status', 'error_message'],
  });
  if (last.length < RUN || !last.every((p) => p.status === 'failed' && !isUnknown(p.error_message))) return false;
  const reason = `consecutive_failures: ${last.map((p) => `#${p.id} ${String(p.error_message || '').slice(0, 60)}`).join(' | ')}`;
  // 그 계정의 자리(provider, lang)만 끈다(SNS_LANG_CAROUSEL §2.4 — 영어 계정 실패가 한국어 자리를 끄지 않게)
  const lang = account.lang || 'ko';
  const off = await settings.forceOff(account.provider, lang, reason);
  if (off) await notifyAdmins(`[SNS] ${account.provider}(${lang === 'en' ? 'English' : '한국어'}) 자동 발송을 껐습니다`, `${account.display_name || account.external_id} 계정에서 연속 ${RUN}건이 실패했습니다(${String(last[0].error_message || '').slice(0, 120)}). 원인을 고친 뒤 SNS 발송 화면에서 «자동 발송 준비됨» 을 다시 켜 주세요.`);
  return off;
}

module.exports = { checkAutoOff, isUnknown };
