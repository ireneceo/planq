// 도움말(Q위키) 있는 글 저절로 갱신 — 배포가 매번 부른다(seed-wiki-content.js --sync · 2026-12-22 · docs/Q_WIKI_MAINTENANCE.md §3-c).
//   왜: 배포는 «없는 글» 만 넣고 있는 글 고치기는 손 단계였다 — 12-22 실측 운영 106편 중 48편이 옛 판(가장 오래된 것 10-09).
//   사람이 관리자 화면에서 고친 글은 덮지 않는다: 지금 운영 글의 지문이 «우리가 낸 적 있는 판»
//     (wiki-seed-baseline.json = 12-22 까지 git 의 모든 판 ∪ .wiki-seed-applied.json = 그 뒤 이 서버에 넣은 판) 중 하나일 때만 새 판으로 바꾼다.
//     아니면 그대로 두고 이름을 알린다(그 글은 --only=<slug> 로 사람이 정해서 덮는다).
//   건드리지 않는 것: is_published · visibility · blog_*(관리자가 내리거나 숨긴 것을 되살리지 않는다).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { withShot, isShotBlock } = require('./wikiShots');

const BASELINE = path.join(__dirname, '..', 'wiki-seed-baseline.json');
const APPLIED = path.join(__dirname, '..', '.wiki-seed-applied.json');   // 배포 rsync 제외(deploy-planq.sh build_protect_list)

// DB 의 JSON 칸은 키 순서를 바꿔 돌려준다 — 키를 정렬해 견준다
const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const sha = (v) => crypto.createHash('sha256').update(canon(v)).digest('hex').slice(0, 16);
const noShots = (b) => (Array.isArray(b) ? b.filter((x) => !isShotBlock(x)) : b);

/** 글 내용 지문 — 화면 그림은 뺀다(그림만 바뀐 것은 «사람이 고침» 이 아니고 다시 색인할 일도 아니다) */
const fingerprint = (r) => sha([r.title_ko, r.title_en, r.summary_ko, r.summary_en, noShots(r.body_ko), noShots(r.body_en)]);

/** 시드 글 하나 → 내용 칸 */
function contentOf(a) {
  const body = (l) => withShot(a.slug, a.body.map((b) => (b.type === 'image'
    ? { type: 'image', src: b[`src_${l}`], [`caption_${l}`]: b[`caption_${l}`] }
    : { type: b.type, [`text_${l}`]: b[`text_${l}`] })), l);
  return {
    title_ko: a.title.ko, title_en: a.title.en, summary_ko: a.summary.ko, summary_en: a.summary.en,
    body_ko: body('ko'), body_en: body('en'),
  };
}

function readJson(f) {
  if (!fs.existsSync(f)) return {};
  return JSON.parse(fs.readFileSync(f, 'utf8'));   // 깨졌으면 던진다 — «기록 없음» 으로 알고 조용히 지나가지 않게
}
function saveApplied(st, file = APPLIED) { fs.writeFileSync(`${file}.tmp`, JSON.stringify(st, null, 1)); fs.renameSync(`${file}.tmp`, file); }

/** 이 서버에 넣은 판으로 적어 둔다 — 다음 배포가 «우리가 낸 판» 으로 알아본다 */
function remember(st, slug, fp) { st.applied = st.applied || {}; st.applied[slug] = [...new Set([...(st.applied[slug] || []), fp])].slice(-20); }

/**
 * @param {object[]} articles 시드 글 전부 · @param {object} catBySlug 카테고리 slug → id
 * @param {{HelpArticle, indexArticle, dry?:boolean, baseline?:object, stateFile?:string}} deps
 * @returns {{updated:string[], same:number, humanEdited:string[], indexFailed:string[], meta:string[]}}
 */
async function syncExisting(articles, catBySlug, { HelpArticle, indexArticle, dry = false, baseline = readJson(BASELINE), stateFile = APPLIED }) {
  const st = readJson(stateFile);
  const pending = new Set(st.reindex || []);
  const out = { updated: [], same: 0, humanEdited: [], indexFailed: [], meta: [] };
  for (let i = 0; i < articles.length; i++) {
    const a = articles[i];
    const row = await HelpArticle.findOne({ where: { slug: a.slug } });
    if (!row) continue;                                   // 없는 글은 --missing-only 몫(같은 실행이 먼저 넣는다)
    const want = contentOf(a);
    const now = fingerprint(row);
    const next = fingerprint(want);
    const known = new Set([...((baseline.versions || {})[a.slug] || []), ...((st.applied || {})[a.slug] || [])]);
    if (now !== next && !known.has(now)) { out.humanEdited.push(a.slug); continue; }
    const patch = {};
    for (const k of Object.keys(want)) if (canon(want[k]) !== canon(row[k])) patch[k] = want[k];
    const meta = { linked_route: a.linked_route || null, est_minutes: a.est || null, sort_order: i, ...(catBySlug[a.cat] ? { category_id: catBySlug[a.cat] } : {}) };
    for (const k of Object.keys(meta)) if (meta[k] !== row[k]) patch[k] = meta[k];
    const contentChanged = Object.keys(want).some((k) => k in patch);
    if (!Object.keys(patch).length) out.same += 1;
    else if (contentChanged) out.updated.push(a.slug);
    else out.meta.push(a.slug);
    if (dry) continue;
    remember(st, a.slug, next);
    if (now !== next) pending.add(a.slug);
    st.reindex = [...pending];
    saveApplied(st, stateFile);                           // 글을 바꾸기 **전에** — 사이에 끊겨도 다음 실행이 이어서 색인한다
    if (Object.keys(patch).length) await row.update(patch);
    if (!pending.has(a.slug)) continue;
    try { await indexArticle(row.id); pending.delete(a.slug); } catch (e) { out.indexFailed.push(`${a.slug}(${e.message})`); }
    st.reindex = [...pending];
    saveApplied(st, stateFile);
  }
  return out;
}

module.exports = { syncExisting, contentOf, fingerprint, canon, readJson, saveApplied, remember, BASELINE, APPLIED };
