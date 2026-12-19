// 민감 주제 낱말 검사 — 서버의 바닥(docs/SNS_MARKETING_STRATEGY.md F3-5). 뜻은 Fable 이 보고, 서버는 낱말로 한 번 더 막는다.
//   걸리면 탈락이 아니라 **보류**(supply_hold = 'sensitive:<묶음>') — 사람이 보고 직접 승인할 수 있다.
//   본문·첫 답글·카드 글·(글이면) 제목·본문 전부를 한 글로 합쳐 본다. 묶음별 양성 대조는 scripts/check-content-supply.js.
//   ★ 목록을 고치는 것은 판정 조건 변경 — 넓히는 쪽(더 많이 보류)은 바로, 좁히는 쪽은 Fable(CLAUDE.md «판정 조건·분류 기준»).
//   @ 언급은 따로 'mention'(F3-3 — 자동 승인 금지).

const GROUPS = {
  politics: [/정치|선거|대선|총선|국회의원|정당|여당|야당|대통령|탄핵|민주당|국민의힘|진보|보수\s*진영/, /\b(election|politic\w*|president|democrat\w*|republican\w*|senator|congress\w*|parliament)\b/i],
  religion: [/종교|교회|성당|사찰|불교|기독교|천주교|이슬람|목사|신부님|스님|하나님|부처님/, /\b(religio\w*|church|mosque|temple|christian\w*|muslim\w*|buddhis\w*|god\b)/i],
  disaster: [/재난|참사|사망|사망자|숨진|사고로|화재|지진|태풍|홍수|추모|희생자|유족|전쟁/, /\b(disaster|tragedy|died|death|fatal\w*|earthquake|wildfire|flood\w*|victims?|condolence\w*|war)\b/i],
  health: [/질병|치료|완치|효능|부작용|처방|의약품|암\s|당뇨|우울증|코로나/, /\b(cure[sd]?|treatment|disease|therapy|medical|covid|cancer|diabetes|depression)\b/i],
  legal_tax: [/합법|불법|위법|절세\s*보장|세금\s*0|탈세|법적\s*책임\s*없|무조건\s*승소|법률\s*자문/, /\b(legal advice|guaranteed? tax|tax[- ]free guarantee|100% legal|lawsuit)\b/i],
  investment: [/투자|수익\s*보장|원금\s*보장|수익률|코인|주식|재테크|대박/, /\b(invest\w*|guaranteed returns?|roi guarantee|crypto\w*|stocks?)\b/i],
  price_numbers: [/\d[\d,.]*\s*(원|만원|달러)|\d+\s*%\s*(할인|off)|할인|환불|무료\s*\d|가격\s*\d|₩\s*\d/, /(\$\s*\d|\d+\s*%\s*off|\bdiscount|\brefund|\bcoupon)/i],
  competitor: [/노션|슬랙|잔디\s*(메신저|협업)|먼데이닷컴|아사나|트렐로|카카오워크|네이버웍스|두레이|클릭업|구글\s*워크스페이스|(마이크로소프트|MS)\s*팀즈|팀즈/i, /\b(notion|slack|jandi|monday\.com|asana|trello|jira|clickup|basecamp|hubspot|salesforce|microsoft\s+teams|ms\s+teams)\b/i],
  real_name: [/고객\s*사례|후기|추천사|[가-힣]{2,4}\s*(대표님|원장님|실장님|팀장님)|㈜|\(주\)|주식회사/, /\b(case study|testimonial|review from|inc\.|ltd\.|co\., ltd)\b/i],
  superlative: [/국내\s*1위|업계\s*1위|유일한|유일하게|최초|최고의|넘버\s*원|1등\s*(서비스|솔루션)|세계\s*최/, /\b(no\.?\s*1|number one|the only|first ever|best in|world'?s (best|first)|#1)\b/i],
  hate_sexual: [/혐오|차별|비하|장애인\s*비|성적|음란|야한|섹스|외모\s*비하/, /\b(racis\w*|sexis\w*|sexual|porn\w*|nsfw|slur)\b/i],
};
const MENTION = /(^|[\s(])@[A-Za-z0-9_.]{2,}/;

/**
 * @param {string|string[]} texts
 * @returns {{ok:true} | {ok:false, group:string, hold:string}}
 */
function check(texts) {
  const all = (Array.isArray(texts) ? texts : [texts]).filter((x) => x != null).map(String).join('\n');
  for (const [group, res] of Object.entries(GROUPS)) {
    if (res.some((re) => re.test(all))) return { ok: false, group, hold: `sensitive:${group}` };
  }
  if (MENTION.test(all)) return { ok: false, group: 'mention', hold: 'mention' };
  return { ok: true };
}

/** 게시물이 내보내는 글 전부(본문·첫 답글·카드 글) */
function textsOfPost(post) {
  const out = [post.body, post.first_comment];
  if (Array.isArray(post.media)) {
    for (const m of post.media) {
      const c = m && m.card;
      if (!c || typeof c !== 'object') continue;
      for (const v of Object.values(c)) { if (Array.isArray(v)) out.push(...v); else if (typeof v === 'string') out.push(v); }
    }
  }
  return out.filter(Boolean);
}

module.exports = { check, textsOfPost, GROUPS: Object.keys(GROUPS) };
