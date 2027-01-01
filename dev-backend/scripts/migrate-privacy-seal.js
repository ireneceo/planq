// 예민 칸 암호화 준비 — 칸 넓히기 + 찾기용 지문 칸·색인. 멱등. 2027-01-01 (docs/PRIVACY_ENCRYPTION_DESIGN.md 5절 R)
//   ★ PM2 reload 앞 — 모델이 지문 칸을 SELECT 한다. 칸이 넓어지기만 하므로 옛 코드는 그대로 읽고 쓴다(되돌리기 = 코드만).
//   값은 바꾸지 않는다. 지문 채우기는 `seal-secrets.js --index-only --apply`.
require('dotenv').config({ quiet: true });
const { sequelize } = require('../config/database');

const TAG = '[migrate-privacy-seal]';
const MONEY = 'VARCHAR(128)'; const LINE = 'VARCHAR(255)'; const FP = 'VARCHAR(80)';
const WIDEN = {
  business_members: { hourly_rate: MONEY, monthly_salary: MONEY, invite_token: LINE },
  contract_pay_lines: { amount: `${MONEY} NOT NULL DEFAULT '0'` },
  payroll_entries: { gross_total: MONEY, taxable_total: MONEY, nontaxable_total: MONEY, deduction_total: MONEY, net_total: MONEY, note: 'TEXT' },
  payroll_entry_lines: { draft_amount: MONEY, statement_amount: MONEY, final_amount: MONEY },
  payroll_runs: { gross_total: MONEY, deduction_total: MONEY, net_total: MONEY },
  payroll_people: { note: 'TEXT' }, employment_contracts: { note: 'TEXT' },
  clients: { phone: LINE, billing_contact_phone: LINE, invite_token: LINE },
  client_contacts: { mobile: LINE, phone: LINE, address: 'TEXT', memo: 'TEXT' },
  users: { phone: LINE }, workspace_inquiries: { phone: LINE }, contact_inquiries: { from_phone: LINE },
  messenger_contacts: { phone_e164: `${LINE} NOT NULL` }, saved_name_cards: { memo: 'TEXT' },
  project_clients: { invite_token: LINE }, signature_requests: { token: `${LINE} NOT NULL` },
};
// 공유 링크 18칸
const SHARE = [
  ['survey_recipients', 'token', false],
  ['name_cards', 'public_token', true],
  ['tasks', 'share_token', false],
  ['quotes', 'share_token', false],
  ['documents', 'share_token', false],
  ['file_folders', 'share_token', false],
  ['posts', 'share_token', false],
  ['report_shares', 'token', true],
  ['email_threads', 'share_token', false],
  ['invoices', 'share_token', false],
  ['export_jobs', 'download_token', false],
  ['reports', 'share_token', false],
  ['q_records', 'survey_token', false],
  ['files', 'share_token', false],
  ['calendar_events', 'share_token', false],
  ['kb_share_bundles', 'token', true],
  ['document_shares', 'share_token', true],
  ['kb_documents', 'share_token', false],
];
for (const [t, c, notNull] of SHARE) WIDEN[t] = { ...(WIDEN[t] || {}), [c]: notNull ? `${LINE} NOT NULL` : LINE };
const ADD = [
  // document_shares 만 겹칠 수 있다 — 한 문서를 여러 사람에게 보내면 받는 사람마다 한 줄이고 링크는 같다
  ...SHARE.map(([t, c]) => { const u = t !== 'document_shares'; return [t, `${c}_hash`, c, u ? 'UNIQUE' : '', `${t}_${c}_hash${u ? '_unique' : ''}`, `${c}_hash`]; }),
  ['business_members', 'invite_token_hash', 'invite_token', 'UNIQUE', 'business_members_invite_token_hash_unique', 'invite_token_hash'],
  ['clients', 'invite_token_hash', 'invite_token', 'UNIQUE', 'clients_invite_token_hash_unique', 'invite_token_hash'],
  ['project_clients', 'invite_token_hash', 'invite_token', 'UNIQUE', 'project_clients_invite_token_hash_unique', 'invite_token_hash'],
  ['signature_requests', 'link_token_hash', 'token', 'UNIQUE', 'signature_requests_link_token_hash_unique', 'link_token_hash'],
  ['clients', 'phone_bidx', 'phone', '', 'clients_business_phone_bidx', 'business_id, phone_bidx'],
  ['client_contacts', 'mobile_bidx', 'mobile', '', 'client_contacts_biz_mobile_bidx', 'business_id, mobile_bidx'],
  ['client_contacts', 'phone_bidx', 'phone', '', 'client_contacts_biz_phone_bidx', 'business_id, phone_bidx'],
];
const wide = (t) => (/^varchar\((\d+)\)$/i.test(t) ? Number(RegExp.$1) : /^text$/i.test(t) ? 65535 : /^(medium|long)text$/i.test(t) ? 1e9 : 0);

(async () => {
  let n = 0;
  try {
    for (const [table, cols] of Object.entries(WIDEN)) {
      const [have] = await sequelize.query(`SHOW FULL COLUMNS FROM \`${table}\``);
      const mods = [];
      for (const [col, def] of Object.entries(cols)) {
        const cur = have.find((c) => c.Field === col);
        if (!cur) throw new Error(`칸 없음: ${table}.${col}`);
        if (wide(cur.Type) >= wide(def.split(' ')[0])) continue;
        const note = cur.Comment ? ` COMMENT ${sequelize.escape(cur.Comment)}` : '';
        mods.push(`MODIFY COLUMN \`${col}\` ${/NOT NULL/.test(def) ? def : `${def} NULL`}${note}`);
      }
      if (mods.length) { await sequelize.query(`ALTER TABLE \`${table}\` ${mods.join(', ')}`); n += mods.length; }
    }
    for (const [table, col, after, uniq, name, fields] of ADD) {
      const [c] = await sequelize.query(`SHOW COLUMNS FROM \`${table}\` LIKE '${col}'`);
      if (!c.length) { await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${col}\` ${FP} NULL AFTER \`${after}\``); n += 1; }
      const [i] = await sequelize.query(`SHOW INDEX FROM \`${table}\` WHERE Key_name = '${name}'`);
      if (!i.length) { await sequelize.query(`ALTER TABLE \`${table}\` ADD ${uniq} INDEX \`${name}\` (${fields})`); n += 1; }
    }
    console.log(`${TAG} OK — ${n ? `변경 ${n}건` : '변경 0 (이미 됨)'}`);
    process.exit(0);
  } catch (e) { console.error(`${TAG} 실패:`, e.message); process.exit(1); }
})();
