// 구글 «검색 키워드 보고서» 파일(CSV·탭) 읽기 → 키워드별·그룹별 매체 숫자 (2026-12-29 · Fable 설계 M2 규칙).
//   ★ 날짜 열이 없으면 거절 · 대장에 없는 캠페인/그룹/키워드가 한 줄이라도 있으면 전체 거절(반쪽 반영 금지) · 원화만.
//   ★ 파일에 있는 (날짜, 캠페인) 범위를 한 트랜잭션으로 지우고 다시 넣는다 — 두 번 올려도 같은 숫자.
//   ★ 같은 날·같은 캠페인에 «광고그룹을 비운» 손입력 줄이 있으면 거절한다 — 캠페인 전체 금액과 그룹 합이 같은 돈이라 두 배가 된다(Fable 2026-12-29). 거꾸로 손입력도 막는다(routes/admin_ad_measurement).
//   ★ 그룹·캠페인 단가는 ad_spend 만 읽는다. 여기서 같은 파일의 그룹 합으로 ad_spend 를 맞춘다(note 'import:google') — 두 표를 더하는 식은 없다.
const MAX_ROWS = 5000;
const NOTE = 'import:google';
const COLS = {
  day: ['일', '날짜', 'day', 'date'],
  campaign: ['캠페인', 'campaign'],
  adgroup: ['광고그룹', '광고 그룹', 'ad group'],
  keyword: ['검색 키워드', '키워드', 'search keyword', 'keyword'],
  match: ['검색 키워드 검색 유형', '검색 키워드 일치 유형', '검색 유형', '일치 유형', 'search keyword match type', 'match type'],
  currency: ['통화 코드', '통화', 'currency code', 'currency'],
  impressions: ['노출수', '노출', 'impr.', 'impressions'],
  clicks: ['클릭수', '클릭', 'clicks'],
  cost: ['비용', 'cost'],
};
class ImportError extends Error { constructor(code, detail) { super(code); this.code = code; this.detail = detail || null; } }

function splitLine(line, sep) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i += 1; } else q = false; } else cur += ch; }
    else if (ch === '"' && cur === '') q = true;
    else if (ch === sep) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}
const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
function toDate(s) {
  const m = /^(\d{4})(?:[-./]|년)\s?(\d{1,2})(?:[-./]|월)\s?(\d{1,2})[.일]?$/.exec(String(s || '').trim());
  if (!m) return null;
  const d = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  const t = new Date(`${d}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d ? d : null;
}
function toNumber(s) {
  const v = String(s == null ? '' : s).replace(/[₩,\s]/g, '');
  if (v === '' || v === '--' || v === '-') return 0;
  return /^\d+(\.\d+)?$/.test(v) ? Number(v) : NaN;
}
/** [일치]·"구문"·확장 표기를 벗기고 일치 유형을 정한다(유형 열이 있으면 그것이 이긴다). */
function keywordOf(raw, matchRaw) {
  const s = String(raw || '').trim(); const m = norm(matchRaw);
  let type = null; let text = s;
  if (/^\[.*\]$/.test(s)) { type = 'exact'; text = s.slice(1, -1); } else if (/^".*"$/.test(s)) { type = 'phrase'; text = s.slice(1, -1); }
  if (m) {
    if (/구문|phrase/.test(m)) type = 'phrase'; else if (/확장|broad/.test(m)) type = 'broad'; else if (/일치|exact/.test(m)) type = 'exact';
  }
  return { text: norm(text), type: type || 'broad' };
}

/** 글 → 줄들. 머리줄 앞의 제목·기간 줄, 끝의 합계 줄은 건너뛴다. */
function parseReport(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  let head = null; let sep = ','; let at = -1;
  for (let i = 0; i < Math.min(lines.length, 15) && !head; i += 1) {
    for (const s of ['\t', ',']) {
      const cells = splitLine(lines[i], s).map(norm);
      const pos = {};
      for (const [k, names] of Object.entries(COLS)) { const x = cells.findIndex((c) => names.includes(c)); if (x >= 0) pos[k] = x; }
      if (pos.campaign != null && pos.keyword != null && pos.clicks != null) { head = pos; sep = s; at = i; break; }
    }
  }
  if (!head) throw new ImportError('import_header_missing');
  if (head.day == null) throw new ImportError('import_day_missing');
  for (const k of ['adgroup', 'impressions', 'cost']) if (head[k] == null) throw new ImportError('import_column_missing', COLS[k][0]);
  const rows = [];
  for (let i = at + 1; i < lines.length; i += 1) {
    const c = splitLine(lines[i], sep);
    if (/^(합계|총계|total)/i.test(c[0] || '')) continue;
    const date = toDate(c[head.day]);
    if (!date) throw new ImportError('import_row_invalid', `${i + 1}`);
    if (head.currency != null && c[head.currency] && norm(c[head.currency]) !== 'krw') throw new ImportError('import_currency', c[head.currency]);
    const impressions = toNumber(c[head.impressions]); const clicks = toNumber(c[head.clicks]); const cost = toNumber(c[head.cost]);
    if (![impressions, clicks].every(Number.isInteger) || !Number.isFinite(cost)) throw new ImportError('import_row_invalid', `${i + 1}`);
    rows.push({ date, campaign: norm(c[head.campaign]), adgroup: norm(c[head.adgroup]), ...keywordOf(c[head.keyword], head.match != null ? c[head.match] : ''), impressions, clicks, cost });
    if (rows.length > MAX_ROWS) throw new ImportError('import_too_many');
  }
  if (!rows.length) throw new ImportError('import_empty');
  return rows;
}

/** 줄들 + 키워드 대장 → 넣을 것. 대장에 없는 것이 있으면 던진다. */
function planImport(rows, kwRows, source, today) {
  const idx = new Map(kwRows.filter((k) => k.source === source && k.match_type !== 'default').map((k) => [`${k.campaign}|${k.adgroup}|${norm(k.keyword)}|${k.match_type}`, k.code]));
  const unknown = new Set(); const kw = new Map(); const grp = new Map();
  for (const r of rows) {
    if (r.date > today) throw new ImportError('import_future', r.date);
    const code = idx.get(`${r.campaign}|${r.adgroup}|${r.text}|${r.type}`);
    if (!code) { unknown.add(`${r.campaign} · ${r.adgroup} · ${r.text} (${r.type})`); continue; }
    const add = (m, k, base) => { const o = m.get(k) || { ...base, impressions: 0, clicks: 0, cost: 0 }; o.impressions += r.impressions; o.clicks += r.clicks; o.cost += r.cost; m.set(k, o); };
    add(kw, `${r.date}|${r.campaign}|${r.adgroup}|${code}`, { date: r.date, campaign: r.campaign, adgroup: r.adgroup, code });
    add(grp, `${r.date}|${r.campaign}|${r.adgroup}`, { date: r.date, campaign: r.campaign, adgroup: r.adgroup });
  }
  if (unknown.size) throw new ImportError('import_unknown_keyword', [...unknown].slice(0, 5).join(' / '));
  const keywords = [...kw.values()]; const groups = [...grp.values()];
  const sum = (k) => keywords.reduce((s, r) => s + r[k], 0);
  const dates = [...new Set(keywords.map((r) => r.date))].sort();
  return { keywords, groups, summary: { rows: rows.length, keywords: new Set(keywords.map((r) => r.code)).size, from: dates[0], to: dates[dates.length - 1], days: dates.length, impressions: sum('impressions'), clicks: sum('clicks'), cost: Math.round(sum('cost')) } };
}

/** 캠페인 전체로 손입력한 줄과 겹치는 날 — 있으면 던진다(미리보기·적용이 같이 부른다). */
async function assertNoWholeCampaignSpend(plan, source, transaction) {
  const { AdSpend } = require('../models');
  const { Op } = require('sequelize');
  const pairs = [...new Set(plan.groups.map((g) => `${g.date}|${g.campaign}`))].map((k) => { const [spend_date, campaign] = k.split('|'); return { spend_date, campaign }; });
  // 날짜 비교는 DB 가 한다 — 원시 조회의 날짜는 글자가 아니라 시각이라 화면 쪽 비교가 늘 어긋났다(2026-12-29 검사가 잡음)
  const hit = await AdSpend.findAll({ where: { source, adgroup: '', [Op.or]: pairs }, ...(transaction ? { transaction, lock: transaction.LOCK.UPDATE } : {}) });
  if (hit.length) throw new ImportError('import_overlap', hit.map((r) => `${r.spend_date} ${r.campaign}`).slice(0, 5).join(' / '));
}

async function applyImport(plan, source, userId) {
  const { sequelize } = require('../config/database');
  const { AdKeywordStat, AdSpend } = require('../models');
  await sequelize.transaction(async (transaction) => {
    await assertNoWholeCampaignSpend(plan, source, transaction);
    const scopes = [...new Set(plan.keywords.map((r) => `${r.date}|${r.campaign}`))].map((s) => s.split('|'));
    for (const [date, campaign] of scopes) {
      await AdKeywordStat.destroy({ where: { stat_date: date, source, campaign }, transaction });
      // 앞서 파일로 넣은 그룹 줄 중 이번 파일에 없는 것 — 남으면 옛 광고비가 계속 더해진다. 손으로 적은 줄은 그대로 둔다.
      const keep = new Set(plan.groups.filter((g) => g.date === date && g.campaign === campaign).map((g) => g.adgroup));
      for (const old of await AdSpend.findAll({ where: { spend_date: date, source, campaign, note: NOTE }, transaction })) if (!keep.has(old.adgroup)) await old.destroy({ transaction });
    }
    await AdKeywordStat.bulkCreate(plan.keywords.map((r) => ({ stat_date: r.date, source, campaign: r.campaign, adgroup: r.adgroup, keyword_code: r.code, impressions: r.impressions, clicks: r.clicks, cost_krw: r.cost.toFixed(2), updated_by: userId })), { transaction });
    for (const g of plan.groups) {
      const val = { amount_krw: Math.round(g.cost), impressions: g.impressions, clicks: g.clicks, note: NOTE, updated_by: userId };
      const where = { spend_date: g.date, source, campaign: g.campaign, adgroup: g.adgroup };
      const prev = await AdSpend.findOne({ where, transaction, lock: transaction.LOCK.UPDATE });
      if (prev) await prev.update(val, { transaction }); else await AdSpend.create({ ...where, ...val }, { transaction });   // 플랫폼 전환 수는 파일에 없다 — 있던 값을 지우지 않는다
    }
  });
}

module.exports = { parseReport, planImport, applyImport, assertNoWholeCampaignSpend, ImportError };
