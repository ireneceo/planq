#!/usr/bin/env node
// 화면 시험용 — 가짜 노션 + 진짜 이사 라우트·일꾼을 한 프로세스로 띄운다(scripts/e2e/canary-notion-import.js 가 부른다).
//   «ready» 를 찍으면 준비됨. 표준입력이 닫히면 만든 것을 치우고 끝낸다.
require('dotenv').config({ quiet: true, path: `${__dirname}/../../.env` });
if (process.env.NODE_ENV === 'production') { console.error('개발에서만 돈다'); process.exit(2); }
const FAKE = 3992; const PORT = 3993;
Object.assign(process.env, { NOTION_API_BASE: `http://127.0.0.1:${FAKE}`, NOTION_CLIENT_ID: 'fake', NOTION_CLIENT_SECRET: 'fake-secret', NOTION_IMPORT_OPEN: '1' });
const express = require('express');
const { User } = require('../../models');
const { createFake } = require('./notion-fake');
const worker = require('../../services/notionImport/worker');

(async () => {
  const limit = await require('../../services/plan').getLimit(6, 'file_size_max_bytes');
  await createFake({ port: FAKE, bigFile: Number(limit) + 1 }).listen();
  const users = (await User.findAll({ where: { email: ['owner@test.planq.kr', 'member1@test.planq.kr'] }, attributes: ['id'], raw: true })).map((u) => u.id);
  const { clean } = require('./notion-clean'); await clean(users);
  const app = express(); app.use(express.json()); app.use(require('cookie-parser')());
  app.use('/api/notion-import', require('../../routes/notion_import'));
  app.listen(PORT, '127.0.0.1', () => console.log('ready'));
  const loop = setInterval(() => { void worker.kick(); }, 500);
  let ending = false;
  const end = async () => { if (ending) return; ending = true; clearInterval(loop); await new Promise((r) => { setTimeout(r, 1500); }); await clean(users).catch((e) => console.error(e.message)); process.exit(0); };
  process.stdin.resume(); process.stdin.on('end', end); process.on('SIGTERM', end);
})().catch((e) => { console.error(e); process.exit(1); });
