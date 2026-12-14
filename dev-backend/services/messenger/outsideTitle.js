// 메신저(카카오·Meta 서버를 거치는 울타리 밖)로 실을 제목 — **허용 목록에 있는 경우만 원래 제목**, 나머지는 중립 문구.
//   설계 docs/messenger-integration/STEP1_OUTBOUND_NOTIFY_DESIGN.md §11 B4 · Irene 12-01 «기밀은 팀 밖 어디에도 안 나감».
//   decideTitle(row, entity) 는 순수 판정(검사로 돌린다) · outsideTitleFor(row) 는 entity 를 읽어 판정한다(오류 = 가림).
const NEUTRAL = {  // ★ 이 문구와 같으면 «가림» — templates.pickAlertTemplate 이 제목 없는 양식으로 보낸다
  ko: 'PlanQ 에서 확인할 알림이 도착했어요',
  en: 'You have a new notification in PlanQ',
};
const MAX = 60;

function clean(s) {
  const one = String(s || '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  return one.length > MAX ? `${one.slice(0, MAX - 1)}…` : one;
}
const neutral = (lang) => NEUTRAL[lang === 'en' ? 'en' : 'ko'];
const typeOf = (row) => String(row?.entity_type || '').toLowerCase();

/** entity: 읽은 자원(없으면 null). private: conversation 이 사적 방인지(호출부가 계산). */
function decideTitle(row, entity, { lang = 'ko', privateConv = true } = {}) {
  const t = typeOf(row);
  const title = clean(row?.title);
  if (!title || !entity) return neutral(lang);
  // 다른 워크스페이스의 자원이면 가림(알림 행과 자원의 워크스페이스가 같아야 — 남은 지적 정리)
  if (row?.business_id && entity.business_id && Number(entity.business_id) !== Number(row.business_id)) return neutral(lang);
  if (t === 'task' || t === 'post') {
    return entity.security_level === 'general' && entity.vlevel && entity.vlevel !== 'L1' ? title : neutral(lang);
  }
  if (t === 'calendar_event') return entity.vlevel && entity.vlevel !== 'L1' ? title : neutral(lang);
  if (t === 'conversation') return privateConv === false ? title : neutral(lang);
  return neutral(lang);   // 표에 없는 종류(휴가·서명 요청·기타) — 가림
}

async function outsideTitleFor(row, lang = 'ko') {
  try {
    const t = typeOf(row);
    const id = row?.entity_id;
    if (!id) return neutral(lang);
    const M = require('../../models');
    if (t === 'task') return decideTitle(row, await M.Task.findByPk(id, { attributes: ['id', 'security_level', 'vlevel', 'business_id'] }), { lang });
    if (t === 'post') return decideTitle(row, await M.Post.findByPk(id, { attributes: ['id', 'security_level', 'vlevel', 'business_id'] }), { lang });
    if (t === 'calendar_event') return decideTitle(row, await M.CalendarEvent.findByPk(id, { attributes: ['id', 'vlevel', 'business_id'] }), { lang });
    if (t === 'conversation') {
      const conv = await M.Conversation.findByPk(id, { attributes: ['id', 'project_id', 'client_id', 'channel_type', 'business_id'] });
      if (!conv) return neutral(lang);
      const priv = await require('../../middleware/access_scope').isPrivateConversation(conv);
      return decideTitle(row, conv, { lang, privateConv: !!priv });
    }
    return neutral(lang);
  } catch (e) {
    console.warn('[messenger outsideTitle]', e.message);
    return neutral(lang);
  }
}

module.exports = { decideTitle, outsideTitleFor, clean, neutral, NEUTRAL };
