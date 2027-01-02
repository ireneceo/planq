#!/usr/bin/env node
// 메일 첨부 ↔ Q file 계약. 정본 services/mailAttachmentFiles · routes/workspace_files.js · routes/email_threads.js(save-to-library)
//   ① 메일 첨부는 Q file 목록에 **«메일» 칸**(sources 에 mail)으로 보인다 — 직접 올린 것과 섞이지 않는다
//      (2026-09-20 아침 «아예 뺀다» → 같은 날 Irene «메일이 빠졌네 … 전체 = 직접업로드 + 채팅·업무·회의·문서·메일» 로 바뀜)
//   ② Q mail 메뉴가 «없음» 인 멤버에게는 그 칸도 안 나온다(2026-11-25)
//   ③ [이 워크스페이스에 저장] = mail 표시가 없는 새 줄 하나. 두 번 눌러도 하나
//   ④ «이미 저장됨» 은 **저장한 사람의 목록에 보이는 것**일 때만 — 다른 메일 첨부·남의 «나만 보기»·지문 없는 남남 파일은 아니다(2027-01-02)
//   ⑤ 개인 메일(L1) 첨부는 남이 저장할 수 없다(403)
// 실행: node scripts/checks/mail-attachment-library.js — 실제 라우트를 이 프로세스에 띄워 HTTP 로 부른다. 1회용 워크스페이스, 끝나면 지운다.
// 양성 대조: --mutate=notag(메일 표시 안 붙음) | hide(목록에서 뺌) | menu(메뉴 문 열림) | twin(다른 메일 첨부를 저장본으로 침) → 모두 빨강이어야 한다.
'use strict';
const path = require('path');
const ROOT = path.join(__dirname, '../..');
const at = (p) => path.join(ROOT, p);
require('dotenv').config({ path: at('.env'), quiet: true });
const express = require('express');
const M = require(at('models'));
const MF = require(at('services/mailAttachmentFiles'));
const { withTempBiz } = require(at('scripts/lib/tempBiz'));
const { generateAccessToken } = require(at('services/authTokens'));

const mutate = (process.argv.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || '';
const MUTATIONS = {
  notag: () => { MF.mailAttachmentFileIds = async () => []; },
  hide: () => { MF.mailFilesAllowed = async () => false; },
  menu: () => { MF.mailFilesAllowed = async () => true; },
  twin: () => { MF.notMailAttachmentLiteral = () => require('sequelize').literal('1=1'); },
};
if (mutate) { if (!MUTATIONS[mutate]) { console.error(`모르는 대조: ${mutate}`); process.exit(2); } MUTATIONS[mutate](); }

let bad = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad += 1;
  console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : ` — ${JSON.stringify(got)} (기대 ${JSON.stringify(want)})`}`);
};

async function main() {
  const app = express(); app.use(express.json());
  app.use('/api/projects', require(at('routes/workspace_files')));
  app.use('/api/businesses', require(at('routes/email_threads')));
  app.use((e, _q, res, _n) => res.status(500).json({ message: e.message }));
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const API = `http://127.0.0.1:${srv.address().port}`;
  try {
    await withTempBiz(async (make, { owner }) => {
      const [m1, m2] = await Promise.all(['member1', 'member2'].map((k) => M.User.findOne({ where: { email: `${k}@test.planq.kr` } })));
      const B = (await make({ plan: 'pro' })).id;
      for (const m of [m1, m2]) await M.BusinessMember.create({ business_id: B, user_id: m.id, role: 'member' });
      await M.BusinessMemberPermission.upsert({ business_id: B, user_id: m2.id, menu_key: 'qmail', level: 'none' });
      const made = [];
      try {
      const call = async (u, method, p) => {
        const r = await fetch(API + p, { method, headers: { Authorization: `Bearer ${generateAccessToken(u)}`, 'Content-Type': 'application/json' }, body: method === 'POST' ? '{}' : undefined });
        const j = await r.json().catch(() => ({})); return { s: r.status, d: j.data, m: j.message };
      };
      let n = 0;
      const mkFile = (name, hash, o = {}) => { n += 1; return M.File.create({ business_id: B, uploader_id: owner.id, file_name: `${name}.png`, file_path: `/nonexistent/mal-${process.pid}-${n}.png`, file_size: 100, mime_type: 'image/png', storage_provider: 'planq', content_hash: hash, visibility: 'L3', vlevel: 'L3', ...o }); };
      const acct = await M.EmailAccount.create({ business_id: B, email: 'g@example.invalid', imap_host: 'x.invalid', imap_username: 'x', smtp_host: 'x.invalid', smtp_username: 'x', is_active: false, viewer_mode: 'all' });
      const th = await M.EmailThread.create({ business_id: B, account_id: acct.id, subject: 's', last_message_at: new Date() });
      const msg = await M.EmailMessage.create({ thread_id: th.id, business_id: B, message_id: `<m${process.pid}.${Date.now()}@x.invalid>`, from_email: 'a@example.invalid', direction: 'inbound', sent_at: new Date() });
      const mail = async (name, hash, o) => { const f = await mkFile(name, hash, o); const a = await M.EmailAttachment.create({ message_id: msg.id, filename: f.file_name, file_id: f.id }); made.push(a.id); return { f, a }; };
      // 목록 → 이름별로 «메일»/«직접» 표시. 직접 만든 줄만 본다(1회용 워크스페이스라 이것이 전부다)
      const list = async (u) => {
        const r = await call(u, 'GET', `/api/projects/workspace/${B}/all-files?limit=1000`);
        if (r.s !== 200) throw new Error(`목록 ${r.s} ${r.m}`);
        return r.d.map((x) => `${x.file_name.replace('.png', '')}:${(x.sources || []).includes('mail') ? '메일' : '직접'}`).sort();
      };
      const save = async (u, x) => { const r = await call(u, 'POST', `/api/businesses/${B}/email-attachments/${x.a.id}/save-to-library`); return { s: r.s, id: r.d?.id, already: r.d?.already }; };

      const shared = await mail('공용', 'h-shared');
      const priv = await mail('개인', 'h-priv', { visibility: 'L1', vlevel: 'L1' });
      await mkFile('올린것', 'h-plain');

      eq('① 메일 첨부는 «메일» 칸 · 직접 올린 것은 «직접»', await list(owner), ['개인:메일', '공용:메일', '올린것:직접']);
      eq('① 멤버 목록에는 남의 개인 메일 첨부가 없다', await list(m1), ['공용:메일', '올린것:직접']);
      eq('② Q mail 메뉴 «없음» 이면 메일 칸이 없다', await list(m2), ['올린것:직접']);

      const s1 = await save(owner, shared);
      eq('③ 저장하면 새로 만든다', [s1.s, s1.already], [201, false]);
      eq('③ 저장한 것이 «직접» 한 줄로 더해지고 원래 첨부는 «메일» 그대로', await list(owner), ['개인:메일', '공용:메일', '공용:직접', '올린것:직접'].sort());
      eq('③ 메뉴 «없음» 멤버도 저장해 나눠 준 것은 본다', await list(m2), ['공용:직접', '올린것:직접']);
      eq('③ 다시 눌러도(다른 멤버도) 같은 것 하나', [await save(owner, shared), await save(m1, shared)], [1, 2].map(() => ({ s: 200, id: s1.id, already: true })));

      const again1 = await mail('반복', 'h-rep'); const again2 = await mail('반복', 'h-rep', { file_path: again1.f.file_path });
      const s2 = await save(owner, again2);
      eq('④ 같은 첨부가 다른 메일에도 왔을 뿐이면 저장된 것이 아니다', [s2.s, s2.already, (await list(owner)).filter((x) => x === '반복:직접').length], [201, false, 1]);
      eq('④ 그 다른 메일에서 눌러도 저장본은 하나', await save(owner, again1), { s: 200, id: s2.id, already: true });

      const secret = await mkFile('대표만', 'h-secret', { visibility: 'L1', vlevel: 'L1' });
      const sameAsSecret = await mail('받은계약', 'h-secret');
      const s3 = await save(m1, sameAsSecret);
      eq('④ 남의 «나만 보기» 파일을 저장본이라 하지 않는다', [s3.s, s3.already, s3.id === secret.id], [201, false, false]);

      await mkFile('지문없음', null);
      const old = await mail('옛첨부', null);
      const s4 = await save(owner, old);
      eq('④ 지문 없는 옛 첨부 — 남남 파일을 저장본이라 하지 않는다', [s4.s, s4.already, (await list(owner)).includes('옛첨부:직접')], [201, false, true]);
      eq('④ 지문 없는 옛 첨부도 두 번 누르면 하나', await save(owner, old), { s: 200, id: s4.id, already: true });

      eq('⑤ 개인 메일 첨부는 남이 저장 못 한다', (await save(m1, priv)).s, 403);
      const s5 = await save(owner, priv);
      eq('⑤ 주인이 저장하면 그대로 «나만 보기»', [s5.s, (await M.File.findByPk(s5.id))?.vlevel, (await list(m1)).some((x) => x.startsWith('개인'))], [201, 'L1', false]);
      } finally { await M.EmailAttachment.destroy({ where: { id: made } }); }   // business_id 칸이 없어 tempBiz 가 못 지운다
    });
  } finally { srv.close(); }
}
main().then(() => { console.log(`\n실패 ${bad}건${mutate ? ` (양성 대조 ${mutate} — 1건 이상이어야 정상)` : ''}`); process.exit(bad ? 1 : 0); })
  .catch((e) => { console.error('ERR', e.stack); process.exit(1); });
