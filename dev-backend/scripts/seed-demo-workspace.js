// 마케팅 캡처용 데모 워크스페이스 시드 (#146 랜딩 /features 스크린샷)
//
// 목적: 랜딩 /features 의 Q 시리즈 5블록에 넣을 제품 스크린샷을 "실제 PlanQ 화면"으로 캡처하기 위해
//       가상 회사 1개(온무늬)의 완결된 워크스페이스를 dev DB 에 만든다.
//       캡처는 scripts/marketing-capture.js 가 이 계정으로 로그인해 수행한다.
//
// 특징
//   - 멱등: 재실행 시 데모 워크스페이스의 자식 데이터를 전부 지우고 다시 만든다 (business/user row 는 재사용).
//   - fail-closed 격리 가드: dev DB 화이트리스트 · 데모 계정이 다른 워크스페이스에 속해 있으면 abort.
//   - 실 데이터: 파일은 실제 바이트를 uploads 에 기록하고 크기·해시를 실측한다 (빈 row 금지).
//
// 실행: cd /opt/planq/dev-backend && node scripts/seed-demo-workspace.js
// 선행: .env 에 DEMO_CAPTURE_PASSWORD (12자 이상)

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { sequelize } = require('../config/database');
const { Op } = require('sequelize');
const { withInvoiceNumber } = require('../services/invoiceNumber');
const {
  User, Business, BusinessMember, Client,
  Conversation, ConversationParticipant, Message,
  Project, ProjectMember, ProjectClient,
  Task, File, FileFolder, BusinessStorageUsage,
  Invoice, InvoiceItem, InvoicePayment, PlatformSetting,
  Post, PostCategory,
  CalendarEvent, CalendarEventAttendee, KbDocument, ClientInteraction, ClientStageHistory,
  AttendanceDay, AttendanceEvent, Notification, CalendarEventAttachment, PostComment,
} = require('../models');

// ★ 시간 필드를 넘길 때는 create 의 두 번째 인자에 { silent: true } 를 반드시 같이 준다.
//   없으면 Sequelize 가 updatedAt 을 "지금" 으로 덮어써서, 시드가 몇 달 치를 만들어도
//   화면에는 전부 "오늘 수정됨" 으로 보인다(실측 — Q docs 목록은 updated_at 을 그린다).
// ─────────────────────────────────────────────
// 상수
// ─────────────────────────────────────────────
const ALLOWED_DB = ['planq_dev_db'];          // ★ 운영 DB 에서는 절대 실행되지 않는다
const DEMO_SLUG = 'onmuni-demo';
const DEMO_EMAIL_SUFFIX = '@demo.planq.kr';   // 데모 계정 식별자 (실 사용자 계정과 도메인 분리)
const UPLOAD_ROOT = path.join(__dirname, '..', 'uploads');

const CAPTURE_EMAIL = `capture${DEMO_EMAIL_SUFFIX}`;
// Cue(AI 팀원) 시스템 계정 — 새 워크스페이스가 만드는 것과 같은 주소 모양(services/workspaceCreate.js)
const cueEmailOf = (bizId) => `cue+${bizId}@system.planq.kr`;

// ─────────────────────────────────────────────
// 날짜 유틸 (상대 날짜 — 캡처 시점 기준으로 항상 "최근"으로 보인다)
// ─────────────────────────────────────────────
const now = () => new Date();
function hoursAgo(n) { const d = new Date(); d.setHours(d.getHours() - n); return d; }
function daysAgo(n) { const d = new Date(); d.setDate(d.getDate() - n); return d; }
function dateFromNow(n) { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }
// 한국 시각 기준 «오늘 + n일» 의 h시 m분 (서버 시간대와 무관하게 화면(Asia/Seoul)에서 그 시각으로 보인다)
function kstAt(dayOffset, h = 0, m = 0) {
  const k = new Date(Date.now() + 9 * 3600000);
  return new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate() + dayOffset, h - 9, m));
}
function kstDate(dayOffset) { return kstAt(dayOffset, 12).toISOString().slice(0, 10); }
function kstWeekday(dayOffset) { return kstAt(dayOffset, 12).getUTCDay(); }
function mondayThisWeek() {
  const d = new Date();
  const day = d.getDay();
  d.setDate(d.getDate() - day + (day === 0 ? -6 : 1));
  return d.toISOString().slice(0, 10);
}

// ─────────────────────────────────────────────
// 데모 콘텐츠 정의 (Irene 검수 대상 — 화면에 그대로 노출되는 문구)
// ─────────────────────────────────────────────
const TEAM = [
  { key: 'seoyeon', email: CAPTURE_EMAIL, name: '김서연', job: '대표 · 기획', role: 'owner', defaultRole: '기획' },
  { key: 'jimin', email: `design${DEMO_EMAIL_SUFFIX}`, name: '이지민', job: '디자인 리드', role: 'member', defaultRole: '디자인' },
  { key: 'junho', email: `dev${DEMO_EMAIL_SUFFIX}`, name: '박준호', job: '개발', role: 'member', defaultRole: '개발' },
];
// 고객사 담당자 계정 — 고객 채널이 한쪽만 말하는 화면이 되지 않도록 실제 참여자로 만든다
const CLIENT_USER = { email: `client${DEMO_EMAIL_SUFFIX}`, name: '정민아' };

// 지난 달 수금 이력 (Q bill 12개월 그래프용) — ago = 며칠 전 입금
const PAST_PAID = [
  { client: 'green', title: '들녘테이블 브랜드 키트 2차', item: '브랜드 키트 · 응용 디자인', amount: 1800000, ago: 38 },
  { client: 'haneul', title: '노들커머스 상세페이지 리뉴얼', item: '상세페이지 6종 디자인', amount: 2600000, ago: 66 },
  { client: 'brick', title: '모눈스터디 브랜드 가이드', item: '브랜드 가이드라인 제작', amount: 3200000, ago: 95 },
  { client: 'green', title: '들녘테이블 시즌 패키지', item: '시즌 한정 패키지 디자인', amount: 2100000, ago: 128 },
  { client: 'haneul', title: '노들커머스 광고 소재 제작', item: '퍼포먼스 광고 소재 12종', amount: 1450000, ago: 158 },
  { client: 'brick', title: '모눈스터디 앱 아이콘 · 스플래시', item: '앱 아이콘 및 스플래시 리디자인', amount: 900000, ago: 190 },
];

const CLIENTS = [
  { key: 'haneul', company: '노들커머스', contact: '정민아', title: '마케팅팀장', linkUser: true },
  { key: 'brick', company: '모눈스터디', contact: '강민재', title: '대표', linkUser: false },
  { key: 'green', company: '들녘테이블', contact: '윤소민', title: '브랜드 매니저', linkUser: false },
];

// ─────────────────────────────────────────────
// 가드 — 실패 시 아무것도 쓰지 않고 종료 (fail-closed)
// ─────────────────────────────────────────────
function abort(msg) {
  console.error(`\n❌ 중단: ${msg}\n`);
  process.exit(1);
}

async function assertSafeEnvironment() {
  if (!ALLOWED_DB.includes(process.env.DB_NAME)) {
    abort(`DB '${process.env.DB_NAME}' 은 데모 시드 허용 대상이 아닙니다 (허용: ${ALLOWED_DB.join(', ')})`);
  }
  if (process.env.NODE_ENV === 'production') {
    abort('NODE_ENV=production 에서는 실행할 수 없습니다');
  }
  const pw = process.env.DEMO_CAPTURE_PASSWORD;
  if (!pw || pw.length < 12) {
    abort('.env DEMO_CAPTURE_PASSWORD 가 없거나 12자 미만입니다');
  }
}

// 데모 계정이 데모 워크스페이스 밖의 어떤 것에도 묶여 있으면 abort.
// (캡처 스크린샷에 실 워크스페이스 데이터가 새어 들어가는 사고를 원천 차단)
async function assertDemoAccountsIsolated(demoBusinessId) {
  const emails = [...TEAM.map((t) => t.email), CLIENT_USER.email];
  const users = await User.findAll({ where: { email: emails } });
  for (const u of users) {
    if (u.platform_role === 'platform_admin') {
      abort(`데모 계정 ${u.email} 이 platform_admin 입니다`);
    }
    const foreignMember = await BusinessMember.findOne({
      where: {
        user_id: u.id,
        removed_at: null,
        ...(demoBusinessId ? { business_id: { [Op.ne]: demoBusinessId } } : {}),
      },
    });
    if (foreignMember) {
      abort(`데모 계정 ${u.email} 이 다른 워크스페이스(business_id=${foreignMember.business_id}) 멤버입니다`);
    }
    const foreignClient = await Client.findOne({
      where: {
        user_id: u.id,
        ...(demoBusinessId ? { business_id: { [Op.ne]: demoBusinessId } } : {}),
      },
    });
    if (foreignClient) {
      abort(`데모 계정 ${u.email} 이 다른 워크스페이스(business_id=${foreignClient.business_id})의 고객으로 연결돼 있습니다`);
    }
    const foreignOwned = await Business.findOne({
      where: {
        owner_id: u.id,
        ...(demoBusinessId ? { id: { [Op.ne]: demoBusinessId } } : {}),
      },
    });
    if (foreignOwned) {
      abort(`데모 계정 ${u.email} 이 다른 워크스페이스(business_id=${foreignOwned.id})의 소유자입니다`);
    }
  }
  // 반대 방향 — 데모 워크스페이스에 데모 아닌 사람이 들어와 있으면 abort
  if (demoBusinessId) {
    const members = await BusinessMember.findAll({
      where: { business_id: demoBusinessId, removed_at: null, user_id: { [Op.ne]: null } },
    });
    const memberIds = members.map((m) => m.user_id);
    if (memberIds.length) {
      // 예외는 이 워크스페이스의 Cue(AI 팀원) 시스템 계정 하나뿐 — 사람 계정이 아니다(services/workspaceCreate 와 같은 모양).
      const outsiders = (await User.findAll({
        where: { id: memberIds, email: { [Op.notLike]: `%${DEMO_EMAIL_SUFFIX}` } },
        attributes: ['id', 'email', 'is_ai'],
      })).filter((u) => !(u.is_ai && u.email === cueEmailOf(demoBusinessId)));
      if (outsiders.length) {
        abort(`데모 워크스페이스에 데모 계정이 아닌 멤버가 있습니다: ${outsiders.map((o) => o.email).join(', ')}`);
      }
    }
  }
}

// ─────────────────────────────────────────────
// 계정 · 워크스페이스
// ─────────────────────────────────────────────
// 현재 약관/개인정보 버전 — 이 값이 없으면 로그인 직후 '약관이 업데이트됐습니다' 모달이 화면을 덮는다
let CURRENT_TERMS = { terms: null, privacy: null };
async function loadPolicyVersions() {
  const ps = await PlatformSetting.findOne();
  CURRENT_TERMS = { terms: ps ? ps.terms_version : null, privacy: ps ? ps.privacy_version : null };
}

async function upsertUser({ email, name, jobTitle }) {
  const password_hash = await bcrypt.hash(process.env.DEMO_CAPTURE_PASSWORD, 12);
  // 데모 계정은 username 도 demo_ 접두어로 통일 — 실 사용자 계정과 한눈에 구분되고 재실행 시 결정적
  const username = `demo_${email.split('@')[0].replace(/[^a-z0-9]/g, '')}`;
  const consent = {
    terms_accepted_at: now(), terms_version: CURRENT_TERMS.terms,
    privacy_accepted_at: now(), privacy_version: CURRENT_TERMS.privacy,
  };
  let user = await User.findOne({ where: { email } });
  if (user) {
    await user.update({ name, username, password_hash, status: 'active', language: 'ko', timezone: 'Asia/Seoul', email_verified_at: user.email_verified_at || now(), ...consent });
    return user;
  }
  user = await User.create({
    email,
    username,
    password_hash,
    name,
    job_title: jobTitle || null,
    platform_role: 'user',
    status: 'active',
    language: 'ko',
    timezone: 'Asia/Seoul',   // 근태·시각 표시가 한국 시각으로 보이게(없으면 UTC 로 보인다 — 실측)
    email_verified_at: now(),
    ...consent,
  });
  return user;
}

async function upsertBusiness(ownerId) {
  const attrs = {
    name: '온무늬',
    owner_id: ownerId,
    default_language: 'ko',
    brand_name: '온무늬',
    brand_name_en: 'Onmuni Studio',
    brand_tagline: '브랜드와 제품을 함께 만드는 스튜디오',
    legal_name: '주식회사 온무늬',
    legal_entity_type: 'corporation',
    representative: '김서연',
    biz_type: '서비스업',
    biz_item: '디자인 · 소프트웨어 개발',
    address: '서울특별시 성동구 성수동',
    phone: '02-1234-5678',
    email: 'hello@onmuni.example',
    timezone: 'Asia/Seoul',
    plan: 'pro',
    subscription_status: 'active',
    plan_expires_at: (() => { const d = new Date(); d.setFullYear(d.getFullYear() + 1); return d; })(),
    default_currency: 'KRW',
    default_due_days: 14,
    deleted_at: null,
  };
  let biz = await Business.findOne({ where: { slug: DEMO_SLUG } });
  if (biz) { await biz.update(attrs); return biz; }
  return Business.create({ ...attrs, slug: DEMO_SLUG });
}

// ─────────────────────────────────────────────
// 자식 데이터 정리 (멱등 — 데모 워크스페이스 것만)
// ─────────────────────────────────────────────
async function wipeDemoData(businessId) {
  // 일정 첨부·문서 댓글은 파일·문서를 가리킨다 — 파일·문서보다 먼저 지운다(FK)
  await sequelize.query('DELETE FROM calendar_event_attachments WHERE business_id = :b', { replacements: { b: businessId } }).catch(() => {});
  await sequelize.query('DELETE FROM post_comments WHERE business_id = :b', { replacements: { b: businessId } }).catch(() => {});
  // 프로젝트 없는 대화(전체 방) 메모 — 대화보다 먼저
  await sequelize.query('DELETE FROM project_notes WHERE project_id IS NULL AND conversation_id IN (SELECT id FROM conversations WHERE business_id = :b)', { replacements: { b: businessId } }).catch(() => {});
  const convs = await Conversation.findAll({ where: { business_id: businessId }, attributes: ['id'] });
  const convIds = convs.map((c) => c.id);
  if (convIds.length) {
    // ★ message_attachments 를 messages 보다 먼저 지운다 — FK 때문에 순서가 뒤바뀌면
    //   데모 대화에 첨부가 1건이라도 있을 때 재시드가 FK 위반으로 죽는다.
    await sequelize.query(
      'DELETE FROM message_attachments WHERE message_id IN (SELECT id FROM messages WHERE conversation_id IN (:ids))',
      { replacements: { ids: convIds } },
    ).catch(() => {});
    await sequelize.query(
      'DELETE FROM message_reactions WHERE message_id IN (SELECT id FROM messages WHERE conversation_id IN (:ids))',
      { replacements: { ids: convIds } },
    ).catch(() => {});
    await Message.destroy({ where: { conversation_id: convIds } });
    await ConversationParticipant.destroy({ where: { conversation_id: convIds } });
    await Conversation.destroy({ where: { id: convIds } });
  }

  const tasks = await Task.findAll({ where: { business_id: businessId }, attributes: ['id'] });
  const taskIds = tasks.map((t) => t.id);
  if (taskIds.length) {
    for (const table of ['task_status_history', 'task_reviewers', 'task_comments', 'task_attachments', 'task_daily_progress', 'task_links', 'task_user_hours']) {
      const col = table === 'task_links' ? 'task_a_id' : 'task_id';
      await sequelize.query(`DELETE FROM ${table} WHERE ${col} IN (:ids)`, { replacements: { ids: taskIds } }).catch(() => {});
      if (table === 'task_links') {
        await sequelize.query('DELETE FROM task_links WHERE task_b_id IN (:ids)', { replacements: { ids: taskIds } }).catch(() => {});
      }
    }
    await Task.destroy({ where: { id: taskIds } });
  }

  const invoices = await Invoice.findAll({ where: { business_id: businessId }, attributes: ['id'] });
  const invIds = invoices.map((i) => i.id);
  if (invIds.length) {
    for (const table of ['invoice_items', 'invoice_installments', 'invoice_status_history', 'invoice_payments']) {
      await sequelize.query(`DELETE FROM ${table} WHERE invoice_id IN (:ids)`, { replacements: { ids: invIds } }).catch(() => {});
    }
    await Invoice.destroy({ where: { id: invIds } });
  }

  const files = await File.findAll({ where: { business_id: businessId }, attributes: ['id', 'file_path'] });
  for (const f of files) {
    // file_path 는 시드가 만든 것(uploads 기준 상대경로)과 업로드 API 가 만든 것(절대경로)이 섞인다.
    // 상대경로만 가정하면 절대경로 row 의 물리 파일이 안 지워져 고아로 누적된다.
    if (!f.file_path) continue;
    const abs = path.isAbsolute(f.file_path) ? f.file_path : path.join(UPLOAD_ROOT, f.file_path);
    const resolved = path.resolve(abs);
    // uploads 밖은 절대 건드리지 않는다 (경로 탈출 방어)
    if (resolved.startsWith(path.resolve(UPLOAD_ROOT) + path.sep) && fs.existsSync(resolved)) fs.unlinkSync(resolved);
  }
  await File.destroy({ where: { business_id: businessId }, force: true });
  await FileFolder.destroy({ where: { business_id: businessId } });
  await BusinessStorageUsage.destroy({ where: { business_id: businessId } });

  // posts 는 project_id FK 를 들고 있다 — 프로젝트보다 먼저 지운다
  const posts = await Post.findAll({ where: { business_id: businessId }, attributes: ['id'] });
  const postIds = posts.map((p) => p.id);
  if (postIds.length) {
    await sequelize.query('DELETE FROM post_attachments WHERE post_id IN (:ids)', { replacements: { ids: postIds } }).catch(() => {});
    await Post.destroy({ where: { id: postIds }, force: true });
  }
  await PostCategory.destroy({ where: { business_id: businessId } });

  const projs = await Project.findAll({ where: { business_id: businessId }, attributes: ['id'] });
  const projIds = projs.map((p) => p.id);
  if (projIds.length) {
    await ProjectMember.destroy({ where: { project_id: projIds } });
    await ProjectClient.destroy({ where: { project_id: projIds } });
    for (const table of ['project_notes', 'project_issues', 'task_candidates', 'project_stages', 'project_workstreams', 'project_status_history']) {
      await sequelize.query(`DELETE FROM ${table} WHERE project_id IN (:ids)`, { replacements: { ids: projIds } }).catch(() => {});
    }
    await Project.destroy({ where: { id: projIds } });
  }

  // 일정 · Q info · 상담 기록 · 지난 근태 · 알림(지운 청구서·업무를 가리키는 옛 알림이 대시보드에 남지 않게)
  const evs = await CalendarEvent.findAll({ where: { business_id: businessId }, attributes: ['id'] });
  const evIds = evs.map((e) => e.id);
  if (evIds.length) {
    for (const table of ['calendar_event_attendees', 'calendar_event_attachments', 'calendar_event_gcal_links']) {
      await sequelize.query(`DELETE FROM ${table} WHERE event_id IN (:ids)`, { replacements: { ids: evIds } }).catch(() => {});
    }
    await CalendarEvent.destroy({ where: { id: evIds } });
  }
  const kbs = await KbDocument.findAll({ where: { business_id: businessId }, attributes: ['id'], paranoid: false });
  const kbIds = kbs.map((k) => k.id);
  if (kbIds.length) {
    await sequelize.query('DELETE FROM kb_chunks WHERE kb_document_id IN (:ids)', { replacements: { ids: kbIds } }).catch(() => {});
    await KbDocument.destroy({ where: { id: kbIds }, force: true });
  }
  await ClientInteraction.destroy({ where: { business_id: businessId } });
  await sequelize.query('DELETE FROM client_stage_history WHERE business_id = :b', { replacements: { b: businessId } }).catch(() => {});
  const oldDays = await AttendanceDay.findAll({ where: { business_id: businessId, work_date: { [Op.lt]: kstDate(0) } }, attributes: ['id'] });
  if (oldDays.length) {
    await AttendanceEvent.destroy({ where: { attendance_day_id: oldDays.map((d) => d.id) } });
    await AttendanceDay.destroy({ where: { id: oldDays.map((d) => d.id) } });
  }
  await Notification.destroy({ where: { business_id: businessId } });

  await Client.destroy({ where: { business_id: businessId } });

  console.log(`  정리: 일정 ${evIds.length} · Q info ${kbIds.length} · 지난 근태 ${oldDays.length}`);
  console.log(`  정리: 대화 ${convIds.length} · 업무 ${taskIds.length} · 청구서 ${invIds.length} · 파일 ${files.length} · 문서 ${postIds.length} · 프로젝트 ${projIds.length}`);
}

// ─────────────────────────────────────────────
// 실제 파일 바이트 생성 (빈 row 금지 — 크기·해시 실측)
// ─────────────────────────────────────────────
function buildPdfBytes(title, lines, targetBytes) {
  // 유효 PDF 1페이지 — 제목 + 본문 몇 줄. 목록의 크기 표시가 실측값이 되도록 실제로 쓴다.
  // targetBytes 를 주면 미사용 스트림 오브젝트로 채워 실제 산출물다운 크기(수백 KB~MB)를 만든다.
  const esc = (s) => s.replace(/([()\\])/g, '\\$1');
  const body = [
    'BT /F1 20 Tf 60 760 Td (' + esc(title) + ') Tj ET',
    ...lines.map((l, i) => `BT /F1 11 Tf 60 ${720 - i * 18} Td (${esc(l)}) Tj ET`),
  ].join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(body, 'latin1')} >>\nstream\n${body}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  if (targetBytes) {
    const pad = Math.max(0, targetBytes - 1200);
    const filler = 'PlanQ demo asset padding. '.repeat(Math.ceil(pad / 26)).slice(0, pad);
    objs.push(`<< /Length ${filler.length} >>\nstream\n${filler}\nendstream`);
  }
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xrefPos = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((off) => { out += `${String(off).padStart(10, '0')} 00000 n \n`; });
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

async function createFileRow({ businessId, folderId, uploaderId, clientId, fileName, mime, bytes, description, ageDays }) {
  const ym = new Date().toISOString().slice(0, 7);
  const relDir = path.join(String(businessId), ym);
  const absDir = path.join(UPLOAD_ROOT, relDir);
  fs.mkdirSync(absDir, { recursive: true });
  const stored = `${crypto.randomUUID()}${path.extname(fileName)}`;
  fs.writeFileSync(path.join(absDir, stored), bytes);
  const hash = crypto.createHash('sha256').update(bytes).digest('hex');
  const created = daysAgo(ageDays);
  return File.create({
    business_id: businessId,
    folder_id: folderId,
    client_id: clientId || null,
    uploader_id: uploaderId,
    file_name: fileName,
    file_path: path.join(relDir, stored),
    file_size: bytes.length,
    mime_type: mime,
    description: description || null,
    storage_provider: 'planq',
    content_hash: hash,
    ref_count: 1,
    visibility: 'L2',
    vlevel: 'L2',
    createdAt: created,
    updatedAt: created,
  }, { silent: true });
}

// ─────────────────────────────────────────────
// 메인 시드
// ─────────────────────────────────────────────
async function seed() {
  console.log('─────────────────────────────────────');
  console.log('데모 워크스페이스 시드 (마케팅 캡처용)');
  console.log('─────────────────────────────────────\n');

  await assertSafeEnvironment();
  await sequelize.authenticate();
  await loadPolicyVersions();

  const existing = await Business.findOne({ where: { slug: DEMO_SLUG } });
  await assertDemoAccountsIsolated(existing ? existing.id : null);
  console.log('격리 가드 통과 (DB=' + process.env.DB_NAME + ')');

  // 1) 계정
  const users = {};
  for (const t of TEAM) users[t.key] = await upsertUser({ email: t.email, name: t.name, jobTitle: t.job });
  const clientUser = await upsertUser({ email: CLIENT_USER.email, name: CLIENT_USER.name, jobTitle: '마케팅팀장' });
  const owner = users.seoyeon;
  console.log(`계정 ${TEAM.length + 1}개 준비 (캡처 로그인: ${CAPTURE_EMAIL})`);

  // 2) 워크스페이스
  const biz = await upsertBusiness(owner.id);
  await assertDemoAccountsIsolated(biz.id);   // 생성 직후 재검사
  console.log(`워크스페이스 '${biz.name}' (id=${biz.id})`);

  // 3) 멤버
  for (const t of TEAM) {
    const u = users[t.key];
    const attrs = {
      role: t.role, name: t.name, default_role: t.defaultRole, job_title: t.job,
      joined_at: daysAgo(120), removed_at: null, invited_by: owner.id,
    };
    const bm = await BusinessMember.findOne({ where: { business_id: biz.id, user_id: u.id } });
    if (bm) await bm.update(attrs);
    else await BusinessMember.create({ business_id: biz.id, user_id: u.id, ...attrs });
  }

  // 4) 이전 데이터 정리
  await wipeDemoData(biz.id);

  // 5) 고객
  const clients = {};
  for (const c of CLIENTS) {
    clients[c.key] = await Client.create({
      business_id: biz.id,
      user_id: c.linkUser ? clientUser.id : null,
      display_name: c.contact,
      company_name: c.company,
      status: 'active',
      kind: 'customer',
      country: 'KR',
      is_business: true,
      biz_name: `주식회사 ${c.company}`,
      invited_by: owner.id,
      invited_at: daysAgo(90),
      joined_at: c.linkUser ? daysAgo(88) : null,
      accepted_at: c.linkUser ? daysAgo(88) : null,
      assigned_member_id: owner.id,
      notes: `${c.title} · ${c.contact}`,
    });
  }
  console.log(`고객 ${CLIENTS.length}곳`);

  // 5-1) 프로젝트 — 업무·대화가 어느 일에 속하는지 보이도록 (Q task 프로젝트 열 · Q talk 그룹)
  const projects = {};
  const projectSpecs = [
    { key: 'haneul', name: '노들커머스 브랜드 리뉴얼', desc: '로고 · 컬러 시스템 · 브랜드 가이드', start: -30, end: 45, lead: 'jimin' },
    { key: 'brick', name: '모눈스터디 앱 랜딩 리뉴얼', desc: '랜딩 5개 섹션 기획 · 디자인 · 퍼블리싱', start: -14, end: 30, lead: 'junho' },
    { key: 'green', name: '들녘테이블 패키지 디자인', desc: '패키지 3종 · 인쇄 감리', start: -60, end: -2, lead: 'jimin', status: 'closed' },
  ];
  for (const spec of projectSpecs) {
    const c = CLIENTS.find((x) => x.key === spec.key);
    const proj = await Project.create({
      business_id: biz.id,
      name: spec.name,
      description: spec.desc,
      client_company: c.company,
      status: spec.status || 'active',
      start_date: dateFromNow(spec.start),
      end_date: dateFromNow(spec.end),
      owner_user_id: owner.id,
      default_assignee_user_id: users[spec.lead].id,
    });
    await ProjectMember.create({ project_id: proj.id, user_id: owner.id, role: '기획', role_order: 0 });
    await ProjectMember.create({ project_id: proj.id, user_id: users[spec.lead].id, role: users[spec.lead] === users.jimin ? '디자인' : '개발', role_order: 1 });
    await ProjectClient.create({
      project_id: proj.id,
      contact_user_id: c.linkUser ? clientUser.id : null,
      contact_name: c.contact,
      contact_email: c.linkUser ? CLIENT_USER.email : null,
      invite_token: crypto.randomBytes(24).toString('hex'),
      invite_token_used_at: c.linkUser ? daysAgo(88) : null,
      invited_by: owner.id,
    });
    projects[spec.key] = proj;
  }
  console.log(`프로젝트 ${projectSpecs.length}개`);

  // 6) Q talk — 대화 3개
  const convHaneul = await Conversation.create({
    business_id: biz.id, client_id: clients.haneul.id, project_id: projects.haneul.id,
    channel_type: 'customer', display_name: '노들커머스 · 브랜드 리뉴얼',
    title: '노들커머스 · 브랜드 리뉴얼', status: 'active',
    auto_extract_enabled: true, cue_enabled: true, last_message_at: hoursAgo(5),
  });
  const convBrick = await Conversation.create({
    business_id: biz.id, client_id: clients.brick.id, project_id: projects.brick.id,
    channel_type: 'customer', display_name: '모눈스터디 · 앱 랜딩 리뉴얼',
    title: '모눈스터디 · 앱 랜딩 리뉴얼', status: 'active',
    auto_extract_enabled: true, cue_enabled: true, last_message_at: daysAgo(1),
  });
  const convTeam = await Conversation.create({
    business_id: biz.id,
    channel_type: 'internal', display_name: '온무늬 팀',
    title: '온무늬 팀', status: 'active',
    auto_extract_enabled: false, cue_enabled: true, last_message_at: hoursAgo(3),
  });

  // 팀 대화방을 워크스페이스 «전체» 방으로(services/team_channel 이 가리키는 칸) — 안 그러면 Q talk 를 열 때
  //   빈 «전체» 방이 새로 생겨 목록에 «아직 대화가 없어요» 가 찍힌다(시연 영상 talk-d 검수에서 걸림)
  await biz.update({ team_conversation_id: convTeam.id });

  const addParticipants = async (conv, entries) => {
    for (const e of entries) {
      await ConversationParticipant.create({
        conversation_id: conv.id, user_id: e.user_id, role: e.role, joined_at: daysAgo(30),
      });
    }
  };
  await addParticipants(convHaneul, [
    { user_id: owner.id, role: 'owner' },
    { user_id: users.jimin.id, role: 'member' },
    { user_id: clientUser.id, role: 'client' },
  ]);
  await addParticipants(convBrick, [
    { user_id: owner.id, role: 'owner' },
    { user_id: users.junho.id, role: 'member' },
  ]);
  await addParticipants(convTeam, [
    { user_id: owner.id, role: 'owner' },
    { user_id: users.jimin.id, role: 'member' },
    { user_id: users.junho.id, role: 'member' },
  ]);

  const msg = (conv, sender, content, at) => Message.create({
    conversation_id: conv.id, sender_id: sender.id, content, kind: 'text',
    createdAt: at, updatedAt: at,
  }, { silent: true });

  await msg(convHaneul, owner, '안녕하세요 정민아 팀장님, 브랜드 리뉴얼 킥오프 내용 정리해서 공유드립니다. 이번 주 금요일에 1차 로고 시안 3종 보여드릴게요.', daysAgo(3));
  await msg(convHaneul, clientUser, '감사합니다. 저희 임원 보고가 다음 주 화요일이라 그 전에 컬러 시스템까지 같이 보면 좋겠습니다.', hoursAgo(68));
  await msg(convHaneul, owner, '네, 컬러 시스템 제안서도 같이 준비하겠습니다. 기존 로고 원본(AI) 파일만 전달 부탁드려요.', daysAgo(2));
  await msg(convHaneul, clientUser, '방금 자료실에 올려두었습니다. 확인 부탁드립니다.', hoursAgo(44));
  await msg(convHaneul, users.jimin, '확인했습니다. 시안 작업 착수했고 금요일 오전까지 PDF로 정리해 드리겠습니다.', daysAgo(1));
  const reqMsg = await msg(convHaneul, clientUser, '좋습니다. 경쟁사 비교 자료도 한 장 넣어주시면 보고에 도움이 될 것 같아요.', hoursAgo(5));
  // 대화에서 찾은 업무 후보 — talk-d «업무 후보» 패널(실제 추출은 LLM 호출이라 시드는 결과 행만 둔다)
  await sequelize.models.TaskCandidate.create({
    project_id: projects.haneul.id, conversation_id: convHaneul.id, business_id: biz.id,
    extracted_at: hoursAgo(4), extracted_by_user_id: owner.id, source_message_ids: [reqMsg.id],
    title: '경쟁사 비교 자료 1장 추가', description: '임원 보고용 — 1차 로고 시안 PDF 에 경쟁사 브랜드 비교표 한 장을 함께 넣는다.',
    guessed_assignee_user_id: users.jimin.id, guessed_due_date: kstDate(3), status: 'pending',
  });

  await msg(convBrick, owner, '강민재 대표님, 앱 랜딩 리뉴얼 범위 정리해서 견적서 초안 준비 중입니다. 페이지는 5개 기준으로 잡았습니다.', daysAgo(4));
  await msg(convBrick, users.junho, '현재 랜딩 성능 점검도 같이 진행 중입니다. 결과 나오면 개선 포인트와 함께 공유드리겠습니다.', daysAgo(1));

  await msg(convTeam, owner, '이번 주 우선순위 공유합니다. 노들커머스 시안 금요일 납품이 최우선이에요.', hoursAgo(30));
  await msg(convTeam, users.jimin, '로고 시안 3종 중 2종 완료했습니다. 오늘 중 나머지 한 종 마무리하겠습니다.', hoursAgo(26));
  await msg(convTeam, users.junho, '모눈스터디 랜딩 성능 점검 결과는 내일 오전에 정리해서 올릴게요.', hoursAgo(7));
  await msg(convTeam, owner, '좋습니다. 들녘테이블 청구서는 오늘 발송하겠습니다.', hoursAgo(3));
  console.log('대화 3개 · 메시지 12건');

  // 7) Q task — 업무 8건
  const week = mondayThisWeek();
  const taskSpecs = [
    { title: '노들커머스 로고 시안 3종 PDF 납품', assignee: users.jimin, client: clients.haneul, proj: 'haneul', status: 'in_progress', prog: 60, est: 8, act: 4.5, due: dateFromNow(2), start: dateFromNow(-2), cat: '디자인' },
    { title: '컬러 시스템 제안서(Primary·Secondary) 작성', assignee: users.jimin, client: clients.haneul, proj: 'haneul', status: 'in_progress', prog: 35, est: 5, act: 1.5, due: dateFromNow(3), start: dateFromNow(-1), cat: '디자인' },
    { title: '경쟁사 브랜드 비교표 1장 정리', assignee: owner, client: clients.haneul, proj: 'haneul', status: 'in_progress', prog: 40, est: 3, act: 1, due: dateFromNow(1), start: dateFromNow(-1), cat: '기획' },
    { title: '모눈스터디 랜딩 성능 점검 리포트 작성', assignee: users.junho, client: clients.brick, proj: 'brick', status: 'in_progress', prog: 70, est: 6, act: 4, due: dateFromNow(1), start: dateFromNow(-3), cat: '개발' },
    { title: '앱 랜딩 와이어프레임 5종 확정', assignee: users.junho, client: clients.brick, proj: 'brick', status: 'waiting', prog: 0, est: 12, act: 0, due: dateFromNow(10), start: dateFromNow(4), cat: '기획', week: null },
    { title: '노들커머스 리뉴얼 견적서 v2 작성', assignee: owner, client: clients.haneul, proj: 'haneul', status: 'not_started', prog: 0, est: 2, act: 0, due: dateFromNow(5), start: null, cat: '기획' },
    { title: '들녘테이블 패키지 최종 파일 납품', assignee: users.jimin, client: clients.green, proj: 'green', status: 'completed', prog: 100, est: 10, act: 11, due: dateFromNow(-2), start: dateFromNow(-12), cat: '디자인', done: daysAgo(2) },
    { title: '월간 운영 리포트 발송', assignee: owner, client: null, status: 'in_progress', prog: 50, est: 2, act: 1, due: dateFromNow(4), start: dateFromNow(-1), cat: '운영' },
  ];
  // 지난 8주에 끝낸 업무 — 대시보드 «주간 완료 업무» 가 빈 카드로 찍히지 않게(영상 녹화 검수가 빈 카드를 막는다)
  const pastDone = [
    [5, owner, null, '주간 운영 회의록 정리'], [8, owner, 'haneul', '노들커머스 킥오프 자료 준비'], [11, owner, null, '거래처 정산 확인'],
    [15, owner, 'green', '들녘테이블 인쇄 견적 비교'], [17, users.jimin, 'green', '패키지 시안 2차 수정'], [20, owner, null, '신규 문의 회신 정리'],
    [23, owner, 'green', '들녘테이블 중간 보고서 작성'], [25, owner, null, '포트폴리오 페이지 교정'], [27, owner, 'green', '패키지 문구 검토'],
    [30, users.junho, null, '사내 자료실 폴더 정리'], [32, owner, 'green', '인쇄소 일정 조율'], [37, owner, null, '분기 업무 계획 작성'],
    [40, owner, 'green', '패키지 콘셉트 제안서 작성'], [45, owner, 'green', '들녘테이블 자료 조사'], [51, owner, null, '계약서 양식 정리'],
  ];
  for (const [ago, assignee, proj, title] of pastDone) {
    taskSpecs.push({ title, assignee, client: proj ? clients[proj] : null, proj, status: 'completed', prog: 100, est: 2, act: 2,
      due: dateFromNow(-ago), start: dateFromNow(-ago - 3), cat: '운영', week: null, done: daysAgo(ago), created: daysAgo(ago + 4) });
  }
  for (const t of taskSpecs) {
    await Task.create({
      business_id: biz.id,
      client_id: t.client ? t.client.id : null,
      project_id: t.proj ? projects[t.proj].id : null,
      title: t.title,
      assignee_id: t.assignee.id,
      created_by: owner.id,
      status: t.status,
      progress_percent: t.prog,
      estimated_hours: t.est,
      actual_hours: t.act,
      actual_source: 'user',
      start_date: t.start,
      due_date: t.due,
      completed_at: t.done || null,
      planned_week_start: t.week === null ? null : week,
      category: t.cat,
      source: 'manual',
      created_via: 'manual',
      createdAt: t.created || daysAgo(6),
      updatedAt: t.created ? t.done : hoursAgo(6),
    }, { silent: true });
  }
  console.log(`업무 ${taskSpecs.length}건`);

  // 8) Q file — 폴더 3 + 파일 8 (실제 바이트 기록)
  const folders = {};
  for (const [i, c] of CLIENTS.entries()) {
    folders[c.key] = await FileFolder.create({
      business_id: biz.id, parent_id: null, name: c.company, sort_order: i, created_by: owner.id,
    });
  }
  const fileSpecs = [
    { folder: 'haneul', client: 'haneul', name: '노들커머스_브랜드_리뉴얼_제안서.pdf', kind: 'pdf', up: 'seoyeon', age: 12, size: 1_240_000, desc: '킥오프 제안서 최종본', lines: ['1. 프로젝트 배경', '2. 리뉴얼 방향', '3. 일정 및 산출물', '4. 견적 개요'] },
    { folder: 'haneul', client: 'haneul', name: '로고_시안_3종_v1.pdf', kind: 'pdf', up: 'jimin', age: 2, size: 2_380_000, desc: '1차 시안 (A/B/C안)', lines: ['A안 — 심볼 중심', 'B안 — 워드마크 중심', 'C안 — 조합형'] },
    { folder: 'haneul', client: 'haneul', name: '컬러시스템_가이드.pdf', kind: 'pdf', up: 'jimin', age: 1, size: 880_000, desc: 'Primary·Secondary 팔레트', lines: ['Primary — Deep Teal', 'Secondary — Warm Sand', 'Accent — Coral'] },
    { folder: 'haneul', client: 'haneul', name: '기존_로고_사용_가이드.pdf', kind: 'pdf', up: 'seoyeon', age: 2, size: 640_000, desc: '고객 전달 기존 가이드', lines: ['현행 로고 사용 규정', '최소 여백 · 금지 사용 예'] },
    { folder: 'brick', client: 'brick', name: '모눈스터디_랜딩_와이어프레임.pdf', kind: 'pdf', up: 'junho', age: 5, size: 1_610_000, desc: '5개 페이지 구조', lines: ['Hero / Feature / Pricing', 'FAQ / CTA'] },
    { folder: 'brick', client: 'brick', name: '랜딩_성능점검_결과.pdf', kind: 'pdf', up: 'junho', age: 1, size: 430_000, desc: 'Lighthouse 측정 결과', lines: ['Performance 62 → 목표 90', 'LCP 4.1s / CLS 0.18', '이미지 최적화 우선'] },
    { folder: 'green', client: 'green', name: '들녘테이블_패키지_최종.pdf', kind: 'pdf', up: 'jimin', age: 3, size: 3_150_000, desc: '납품 최종 인쇄 데이터', lines: ['패키지 3종 전개도', '인쇄 사양 · 별색 지정'] },
    { folder: 'green', client: 'green', name: '들녘테이블_납품확인서.pdf', kind: 'pdf', up: 'seoyeon', age: 2, size: 264_000, desc: '최종 납품 확인', lines: ['납품일 · 산출물 목록', '검수 완료'] },
  ];
  let totalBytes = 0;
  for (const f of fileSpecs) {
    const bytes = buildPdfBytes(f.name.replace(/\.[^.]+$/, ''), f.lines, f.size);
    await createFileRow({
      businessId: biz.id,
      folderId: folders[f.folder].id,
      uploaderId: users[f.up].id,
      clientId: clients[f.client].id,
      fileName: f.name,
      mime: 'application/pdf',
      bytes,
      description: f.desc,
      ageDays: f.age,
    });
    totalBytes += bytes.length;
  }
  await BusinessStorageUsage.create({
    business_id: biz.id, bytes_used: totalBytes, file_count: fileSpecs.length, storage_provider: 'planq',
  });
  console.log(`파일 ${fileSpecs.length}건 (${(totalBytes / 1024 / 1024).toFixed(1)} MB) · 폴더 ${CLIENTS.length}개`);

  // 9) Q bill — 청구서 3건
  // 번호는 services/invoiceNumber 한 곳에서(무작위 꼬리) — 손으로 순번을 조립하지 않는다.

  const invoiceSpecs = [
    {
      client: 'green', title: '들녘테이블 패키지 디자인 (최종)', status: 'paid',
      items: [
        { description: '패키지 디자인 3종', quantity: 1, unit_price: 2400000 },
        { description: '인쇄 감리 및 최종 파일 정리', quantity: 1, unit_price: 600000 },
      ],
      issued: daysAgo(18), due: dateFromNow(-4), paid: daysAgo(5),
    },
    {
      client: 'haneul', title: '노들커머스 브랜드 리뉴얼 착수금', status: 'sent',
      items: [
        { description: '브랜드 전략 · 로고 리뉴얼 착수금 (50%)', quantity: 1, unit_price: 5000000 },
      ],
      issued: daysAgo(6), due: dateFromNow(8),
    },
    {
      client: 'brick', title: '모눈스터디 앱 랜딩 리뉴얼', status: 'draft',
      items: [
        { description: '랜딩 페이지 5종 기획 · 디자인', quantity: 1, unit_price: 1600000 },
        { description: '퍼블리싱 및 성능 최적화', quantity: 1, unit_price: 600000 },
      ],
      due: dateFromNow(14),
    },
    // ── 지난 달들의 수금 이력 — Q bill 개요의 '월별 매출(12개월)' 그래프가 비어 보이지 않도록
    ...PAST_PAID.map((p) => ({
      client: p.client, title: p.title, status: 'paid',
      items: [{ description: p.item, quantity: 1, unit_price: p.amount }],
      issued: daysAgo(p.ago + 12), due: dateFromNow(-(p.ago - 2)), paid: daysAgo(p.ago),
    })),
  ];
  for (const spec of invoiceSpecs) {
    const subtotal = spec.items.reduce((s, i) => s + i.quantity * i.unit_price, 0);
    const tax = Math.round(subtotal * 0.1);
    const inv = await withInvoiceNumber(biz.id, null, (number, t) => Invoice.create({
      business_id: biz.id,
      client_id: clients[spec.client].id,
      project_id: projects[spec.client].id,
      invoice_number: number,
      title: spec.title,
      subtotal,
      total_amount: subtotal,
      tax_amount: tax,
      grand_total: subtotal + tax,
      paid_amount: spec.status === 'paid' ? subtotal + tax : 0,
      currency: 'KRW',
      vat_rate: 0.1,
      status: spec.status,
      installment_mode: 'single',
      payment_method: 'bank_transfer',
      receipt_type: 'tax_invoice',
      issued_at: spec.issued || null,
      sent_at: spec.status === 'draft' ? null : spec.issued,
      due_date: spec.due,
      paid_at: spec.paid || null,
      created_by: owner.id,
      owner_user_id: owner.id,
      createdAt: spec.issued || daysAgo(1),
      updatedAt: spec.paid || spec.issued || daysAgo(1),
    }, { silent: true, transaction: t }));
    for (const [i, it] of spec.items.entries()) {
      await InvoiceItem.create({
        invoice_id: inv.id,
        description: it.description,
        quantity: it.quantity,
        unit_price: it.unit_price,
        amount: it.quantity * it.unit_price,
        sort_order: i,
      });
    }
    // 수금 원장 — Insights 재무 엔진은 InvoicePayment 를 매출 원천으로 쓴다 (invoice.paid_at 단독은 집계 누락)
    if (spec.status === 'paid') {
      await InvoicePayment.create({
        invoice_id: inv.id,
        amount: subtotal + tax,
        method: 'bank_transfer',
        paid_at: spec.paid,
        currency: 'KRW',
        net_amount: subtotal + tax,
        recorded_by: owner.id,
        createdAt: spec.paid,
        updatedAt: spec.paid,
      }, { silent: true });
    }
  }
  console.log(`청구서 ${invoiceSpecs.length}건 (수금 ${invoiceSpecs.filter((s2) => s2.status === 'paid').length}건)`);

  // 9-B) Q docs — 팀이 함께 읽는 문서. 카테고리 + 프로젝트 연결까지 실제 형태로.
  //   Q docs 가 비어 있으면 데모/스토어 캡처에 빈 상태만 나온다(실측). 나머지 메뉴와 같은 밀도로 채운다.
  const docCats = {};
  for (const [i, name] of ['업무 가이드', '회의록', '공지'].entries()) {
    docCats[name] = await PostCategory.create({ business_id: biz.id, name, sort_order: i });
  }
  const docSpecs = [
    {
      title: '브랜드 리뉴얼 진행 가이드',
      cat: '업무 가이드', proj: 'haneul', author: owner, ageDays: 12, pinned: true,
      paras: [
        '로고 시안은 3종을 기본으로 만들고, 컨펌 회차마다 어떤 기준으로 골랐는지를 남깁니다.',
        '컬러 시스템은 메인 1색 · 보조 2색 · 중립 3단계로 고정합니다. 인쇄용 별색은 감리 직전에 확정합니다.',
        '고객 전달본은 항상 PDF 로 내보내고, 원본(AI)은 자료실 "브랜드" 폴더에만 둡니다.',
      ],
    },
    {
      title: '주간 팀 미팅 회의록 — 7월 4주',
      cat: '회의록', proj: null, author: users.jimin, ageDays: 4,
      paras: [
        '최우선 과제는 노들커머스 로고 시안 금요일 납품으로 확인했습니다.',
        '디자인은 3종 중 2종을 마쳤고 남은 1종은 당일 마감 예정입니다.',
        '개발은 모눈스터디 랜딩 성능 점검을 진행 중이며 결과는 다음 날 오전 공유하기로 했습니다.',
      ],
    },
    {
      title: '자료 전달 · 파일 이름 규칙',
      cat: '공지', proj: null, author: owner, ageDays: 26,
      paras: [
        '고객에게 나가는 파일은 "고객사_산출물_YYYYMMDD_v1" 형식으로 이름을 맞춥니다.',
        '중간 시안은 자료실에만 올리고, 최종본만 대화방으로 보냅니다. 어느 것이 최종인지 헷갈리지 않게 하기 위해서입니다.',
        '용량이 큰 원본은 링크 대신 자료실 경로를 알려 주세요.',
      ],
    },
  ];
  for (const d of docSpecs) {
    const contentJson = {
      type: 'doc',
      content: d.paras.map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })),
    };
    const at = daysAgo(d.ageDays);
    await Post.create({
      business_id: biz.id,
      project_id: d.proj ? projects[d.proj].id : null,
      title: d.title,
      category: d.cat,
      content_json: JSON.stringify(contentJson),
      content_text: d.paras.join('\n'),
      author_id: d.author.id,
      status: 'published',
      visibility: 'internal',
      kind: 'doc',
      is_pinned: !!d.pinned,
      view_count: 3 + d.ageDays,
      createdAt: at,
      updatedAt: at,
    }, { silent: true });
  }
  // 문서 댓글 — 상세 아래 «아직 댓글이 없습니다» 대신 팀이 실제로 주고받는 모습
  const docComments = [
    { title: '브랜드 리뉴얼 진행 가이드', by: users.jimin, text: '컬러 시스템 중립 3단계 기준 확인했습니다. 이번 노들커머스 건부터 이대로 갈게요.', ago: 9 },
    { title: '브랜드 리뉴얼 진행 가이드', by: owner, text: '좋아요. 시안 선택 기준은 회차마다 이 문서 아래에 한 줄씩 남겨 주세요.', ago: 8 },
    { title: '주간 팀 미팅 회의록 — 7월 4주', by: users.junho, text: '성능 점검 리포트는 내일 오전 10시 전에 자료실에 올리겠습니다.', ago: 3 },
    { title: '자료 전달 · 파일 이름 규칙', by: users.jimin, text: '시안 파일 이름도 같은 규칙으로 맞추겠습니다.', ago: 20 },
  ];
  for (const c of docComments) {
    const post = await Post.findOne({ where: { business_id: biz.id, title: c.title } });
    if (!post) continue;
    const at = daysAgo(c.ago);
    await PostComment.create({ post_id: post.id, business_id: biz.id, user_id: c.by.id, content: c.text, visibility: 'internal', createdAt: at, updatedAt: at }, { silent: true });
  }
  console.log(`문서 ${docSpecs.length}건 (카테고리 ${Object.keys(docCats).length})`);

  // ─────────────────────────────────────────────
  // 9-C) 시연 영상 장면 보강 (2026-12-06 · docs/DEMO_VIDEO_DESIGN.md §21.1 — 장면 10개가 빈 화면으로 찍히지 않게)
  //   전부 이 워크스페이스 행으로만 만든다. 외부 연결·발송·LLM 호출 없음.
  // ─────────────────────────────────────────────

  // (a) Cue(AI 팀원) 시스템 계정 — 새 워크스페이스가 처음부터 갖는 것(services/workspaceCreate 와 같은 모양)
  let cueUser = await User.findOne({ where: { email: cueEmailOf(biz.id) } });
  if (cueUser && !cueUser.is_ai) abort(`${cueUser.email} 이 AI 계정이 아닙니다`);
  if (!cueUser) {
    cueUser = await User.create({
      email: cueEmailOf(biz.id),
      password_hash: await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 12),
      name: 'Cue', avatar_url: '/static/cue.svg', is_ai: true, platform_role: 'user', status: 'active', language: 'ko',
    });
  }
  if (biz.cue_user_id !== cueUser.id) await biz.update({ cue_user_id: cueUser.id });
  const cueBm = await BusinessMember.findOne({ where: { business_id: biz.id, user_id: cueUser.id } });
  if (cueBm) await cueBm.update({ role: 'ai', removed_at: null });
  else await BusinessMember.create({ business_id: biz.id, user_id: cueUser.id, role: 'ai', joined_at: daysAgo(120) });

  // Cue 가 팀 대화방에서 일하는 모습 — 미리 만들어 둔 답(실제 LLM 호출 없음)
  await msg(convTeam, owner, 'Cue, 이번 주 마감인 업무랑 담당자 한 번에 정리해 줄래?', hoursAgo(2));
  const cueAt = new Date(hoursAgo(2).getTime() + 40000);
  await Message.create({
    conversation_id: convTeam.id, sender_id: cueUser.id, kind: 'text', is_ai: true,
    content: [
      '이번 주 마감 업무 4건이에요.',
      '',
      '• 경쟁사 브랜드 비교표 1장 정리 — 김서연 · 내일 마감 · 40%',
      '• 모눈스터디 랜딩 성능 점검 리포트 작성 — 박준호 · 내일 마감 · 70%',
      '• 노들커머스 로고 시안 3종 PDF 납품 — 이지민 · 모레 마감 · 60%',
      '• 컬러 시스템 제안서(Primary·Secondary) 작성 — 이지민 · 3일 뒤 · 35%',
      '',
      '노들커머스 임원 보고가 다음 주 화요일이라 로고 시안과 비교표를 먼저 챙기면 좋겠어요.',
    ].join('\n'),
    ai_source: 'general', ai_mode_used: 'auto', ai_draft_approved: true, ai_confidence: 0.92,
    is_internal: false, createdAt: cueAt, updatedAt: cueAt,
  }, { silent: true });
  await convTeam.update({ last_message_at: cueAt });

  // (b) 청구서 증빙 — 지난 수금 건의 세금계산서는 이미 발행된 상태(확인 필요가 «발행기한 지남» 으로만 차지 않게)
  await Invoice.update(
    { tax_invoice_status: 'issued', tax_invoice_issued_at: sequelize.col('paid_at') },
    { where: { business_id: biz.id, status: 'paid' } },
  );

  // (c) Q calendar 일정 — 오늘 기준 앞뒤 2주
  const calCats = require('../services/calendarCategories');
  await calCats.ensureDefaults(biz.id);
  const catId = {};
  for (const code of ['meeting', 'work', 'deadline', 'personal', 'other']) {
    const c = await calCats.resolveByCode(biz.id, code); catId[code] = c ? c.id : null;
  }
  const eventSpecs = [
    { title: '디자인 레퍼런스 스터디', cat: 'work', day: -8, h: 16, dur: 60, who: ['seoyeon', 'jimin'] },
    { title: '노들커머스 브랜드 리뉴얼 킥오프', cat: 'meeting', day: -5, h: 14, dur: 90, proj: 'haneul', who: ['seoyeon', 'jimin'], client: 'haneul', loc: '노들커머스 본사 3층 회의실', desc: '리뉴얼 범위·일정 합의 · 기존 로고 원본 전달 요청' },
    { title: '월간 운영 리포트 마감', cat: 'deadline', day: -2, allDay: true, who: ['seoyeon'] },
    { title: '주간 팀 미팅', cat: 'meeting', day: 0, h: 10, dur: 60, who: ['seoyeon', 'jimin', 'junho'], loc: '온무늬 스튜디오', desc: '이번 주 우선순위 · 노들커머스 시안 납품 일정 점검', files: ['랜딩_성능점검_결과.pdf'] },
    { title: '로고 시안 1차 내부 리뷰', cat: 'work', day: 1, h: 15, dur: 60, proj: 'haneul', who: ['seoyeon', 'jimin'], loc: '온무늬 스튜디오 회의실', desc: 'A·B·C안 비교 — 고객 전달 전 최종 점검', files: ['로고_시안_3종_v1.pdf', '컬러시스템_가이드.pdf'] },
    { title: '모눈스터디 랜딩 와이어프레임 공유', cat: 'meeting', day: 2, h: 11, dur: 60, proj: 'brick', who: ['seoyeon', 'junho'], client: 'brick', loc: '온라인 화상 회의', desc: '5개 섹션 구조 확인 · 성능 점검 결과 함께 공유' },
    { title: '노들커머스 로고 시안 납품', cat: 'deadline', day: 4, allDay: true, proj: 'haneul', who: ['jimin'] },
    { title: '노들커머스 임원 보고 대응', cat: 'meeting', day: 7, h: 16, dur: 60, proj: 'haneul', who: ['seoyeon', 'jimin'], client: 'haneul', loc: '노들커머스 본사', desc: '임원 보고 피드백 정리 · 2차 시안 방향 결정' },
    { title: '들녘테이블 시즌 패키지 미팅', cat: 'meeting', day: 9, h: 13, m: 30, dur: 60, who: ['seoyeon', 'jimin'], client: 'green', loc: '성수동 들녘테이블 본사' },
    { title: '모눈스터디 랜딩 오픈', cat: 'deadline', day: 14, allDay: true, proj: 'brick', who: ['junho'] },
  ];
  for (const e of eventSpecs) {
    // 종일은 UTC 자정 부호화(utils/allDayDate — 서울 자정 instant 로 넣으면 health-check «옛 부호화 종일» 이 배포 게이트를 막는다, 2026-12-07)
    const allDay = e.allDay ? require('../utils/allDayDate').normalizeAllDay(kstAt(e.day, 0), kstAt(e.day, 23, 59)) : null;
    const start = allDay ? allDay.start_at : kstAt(e.day, e.h, e.m || 0);
    const end = allDay ? allDay.end_at : new Date(start.getTime() + e.dur * 60000);
    const ev = await CalendarEvent.create({
      business_id: biz.id, project_id: e.proj ? projects[e.proj].id : null,
      title: e.title, description: e.desc || null, location: e.loc || null,
      start_at: start, end_at: end, all_day: !!e.allDay,
      category: e.cat, category_id: catId[e.cat],
      visibility: 'business', vlevel: 'L3', created_by: owner.id, created_via: 'manual',
    });
    for (const k of e.who) await CalendarEventAttendee.create({ event_id: ev.id, user_id: users[k].id, response: 'accepted' });
    if (e.client) await CalendarEventAttendee.create({ event_id: ev.id, client_id: clients[e.client].id, response: 'accepted' });
    // 일정 자료 — 상세에 «첨부한 파일이 없습니다» 가 찍히지 않게 이미 있는 자료실 파일을 붙인다
    for (const [i, fname] of (e.files || []).entries()) {
      const f = await File.findOne({ where: { business_id: biz.id, file_name: fname } });
      if (f) await CalendarEventAttachment.create({ business_id: biz.id, event_id: ev.id, file_id: f.id, sort_order: i, created_by: owner.id });
    }
  }
  console.log(`일정 ${eventSpecs.length}건`);

  // (d) Q info — 팀이 같이 보는 정보(Cue 도 답할 때 읽는다). 색인(임베딩)은 돌리지 않는다 — 화면 목록·상세만 쓴다
  const kbSpecs = [
    { title: '서비스 요금 안내', cat: 'pricing', age: 40, tags: ['요금', '견적'], body: '브랜드 리뉴얼 패키지 — 로고 · 컬러 시스템 · 브랜드 가이드: 900만 원부터\n랜딩 페이지 기획 · 디자인 · 퍼블리싱: 페이지당 44만 원\n패키지 디자인: 종당 80만 원, 인쇄 감리 별도 60만 원\n착수금 50% · 납품 후 잔금 50% · 세금계산서 발행' },
    { title: '브랜드 리뉴얼 작업 절차', cat: 'manual', age: 30, tags: ['브랜드', '절차'], body: '1. 킥오프 — 범위·일정·의사결정자 확인\n2. 리서치 — 경쟁사 비교표 1장\n3. 로고 시안 3종 — 회차마다 선택 기준 기록\n4. 컬러 시스템 — 메인 1 · 보조 2 · 중립 3단계\n5. 브랜드 가이드 PDF 납품 · 원본은 자료실' },
    { title: '시안 수정 횟수 기준', cat: 'faq', age: 21, tags: ['시안', '수정'], body: '로고·패키지 시안 수정은 2회까지 기본 포함입니다. 3회째부터는 회당 30만 원이 추가되며, 방향 자체를 바꾸는 경우 새 시안으로 봅니다.' },
    { title: '외주 계약 기본 조건', cat: 'policy', age: 55, tags: ['계약'], body: '저작권은 잔금 입금 후 고객에게 넘어갑니다. 원본 파일(AI·PSD)은 계약서에 명시한 경우에만 전달합니다. 일정 지연이 고객 사유이면 납기를 같은 기간만큼 늦춥니다.' },
    { title: '고객 응대 원칙', cat: 'about', age: 12, tags: ['응대'], body: '문의는 업무 시간 안에 2시간 이내 첫 답을 드립니다. 일정·금액은 대화방에 남기고, 결정 사항은 업무로 바로 등록합니다.' },
  ];
  for (const k of kbSpecs) {
    const at = daysAgo(k.age);
    await KbDocument.create({
      business_id: biz.id, title: k.title, body: k.body, source_type: 'manual',
      category: k.cat, categories: [k.cat], scope: 'workspace', vlevel: 'L3', read_policy: 'all',
      tags: k.tags, status: 'ready', chunk_count: 0, uploaded_by: owner.id, source_language: 'ko',
      createdAt: at, updatedAt: at,
    }, { silent: true });
  }
  console.log(`Q info ${kbSpecs.length}건`);

  // (e) Q sale — 영업 단계 · 상담 기록 · 히스토리 요약(시드에 미리 — AI 호출 없음)
  const prospect = await Client.create({
    business_id: biz.id, user_id: null, display_name: '오세린', company_name: '하늘정원 카페',
    status: 'prospect', kind: 'customer', country: 'KR', is_business: true, invited_by: owner.id,
    assigned_member_id: owner.id, notes: '대표 · 오세린', phone: '010-2345-6789', sales_source: 'web',
  });
  const stagePlan = [
    { c: clients.haneul, stage: 'won', src: 'referral', amount: 10000000 },
    { c: clients.brick, stage: 'proposal', src: 'email', amount: 2200000 },
    { c: clients.green, stage: 'won', src: 'referral', amount: 3000000 },
    ...(prospect ? [{ c: prospect, stage: 'consulting', src: 'web', amount: 4500000 }] : []),
  ];
  const interactionSpecs = [
    { c: clients.haneul, kind: 'meeting', ago: 5, dur: 90, title: '브랜드 리뉴얼 킥오프 미팅', body: '리뉴얼 범위 합의 — 로고 · 컬러 시스템 · 가이드. 1차 시안 3종 금요일 납품. 임원 보고는 다음 주 화요일.', points: ['1차 시안 3종 금요일 납품', '컬러 시스템 제안 함께', '임원 보고 다음 주 화요일'] },
    { c: clients.haneul, kind: 'call', dir: 'inbound', ago: 2, dur: 600, title: '정민아 팀장 전화 — 보고 자료 요청', body: '임원 보고용으로 경쟁사 비교 자료 한 장을 함께 받고 싶다고 함. 시안과 같은 PDF 에 넣기로.', points: ['경쟁사 비교표 1장 추가'] },
    { c: clients.brick, kind: 'call', dir: 'outbound', ago: 6, dur: 900, title: '강민재 대표 — 랜딩 범위 확인', body: '페이지 5개 기준 견적 요청. 성능 개선 포함 여부 확인 — 포함 희망.', points: ['페이지 5개', '성능 개선 포함'] },
    { c: clients.brick, kind: 'memo', ago: 1, title: '견적 메모', body: '기획·디자인 160만 + 퍼블리싱·성능 60만. 다음 주 초 견적서 발송.' },
    { c: clients.green, kind: 'visit', ago: 3, dur: 3600, title: '패키지 최종 납품 방문', body: '인쇄 감리 완료본 전달 · 납품 확인서 서명. 시즌 한정 패키지 추가 논의 예정.' },
    ...(prospect ? [
      { c: prospect, kind: 'call', dir: 'inbound', ago: 1, dur: 720, title: '신규 문의 — 카페 브랜드 리뉴얼', body: '2호점 오픈에 맞춰 로고·메뉴판·간판 리뉴얼 문의. 예산 400~500만 원, 3월 오픈 목표.', points: ['예산 400~500만 원', '3월 오픈 목표'] },
    ] : []),
  ];
  const interIds = new Map();
  for (const it of interactionSpecs) {
    const at = daysAgo(it.ago);
    const row = await ClientInteraction.create({
      business_id: biz.id, client_id: it.c.id, kind: it.kind, direction: it.dir || null,
      occurred_at: at, duration_seconds: it.dur || null, title: it.title, body: it.body,
      key_points: it.points || null, origin: 'manual', source_kind: 'manual', created_by: owner.id,
      createdAt: at, updatedAt: at,
    }, { silent: true });
    if (!interIds.has(it.c.id)) interIds.set(it.c.id, []);
    interIds.get(it.c.id).push({ id: row.id, at });
  }
  for (const sp of stagePlan) {
    const touches = interIds.get(sp.c.id) || [];
    const last = touches.reduce((a, b) => (b.at > a ? b.at : a), daysAgo(30));
    await sp.c.update({
      sales_stage: sp.stage, sales_stage_changed_at: daysAgo(sp.stage === 'won' ? 20 : 4), sales_source: sp.src,
      expected_amount: sp.amount, expected_currency: 'KRW', last_touch_at: last,
    });
    const stAt = daysAgo(sp.stage === 'won' ? 20 : 4);
    await ClientStageHistory.create({ business_id: biz.id, client_id: sp.c.id, from_stage: 'none', to_stage: sp.stage, origin: 'manual', changed_by: owner.id, createdAt: stAt }, { silent: true });
  }
  // 노들커머스 히스토리 요약 — 근거(refs)는 위 상담 기록
  const hn = interIds.get(clients.haneul.id) || [];
  const ref = (i) => (hn[i] ? [{ type: 'interaction', id: hn[i].id }] : []);
  const hSummary = {
    situation: [{ text: '브랜드 리뉴얼 진행 중 — 1차 로고 시안 3종 이번 주 금요일 납품', refs: ref(0) }],
    needs: [{ text: '임원 보고 전에 컬러 시스템과 경쟁사 비교표 1장을 함께 보고 싶어 함', refs: ref(1) }],
    decisions: [{ text: '시안 PDF 에 비교표를 함께 넣어 전달하기로 함', refs: ref(1) }],
    open_issues: [{ text: '임원 보고(다음 주 화요일) 피드백에 따라 2차 시안 범위 결정', refs: ref(0) }],
    next_steps: [{ text: '금요일 오전 시안 납품 · 화요일 보고 뒤 피드백 미팅', refs: ref(0) }],
  };
  await clients.haneul.update({
    summary: Object.values(hSummary).flat().map((r) => r.text).join('\n'),
    summary_json: { ...hSummary, v: 2, wide: null }, summary_as_of: new Date(), summary_updated_at: new Date(),
    summary_item_count: 12, summary_manual: false,
  });
  console.log(`상담 기록 ${interactionSpecs.length}건 · 영업 단계 ${stagePlan.length}곳`);

  // (f) 근태 — 지난 평일 출퇴근 기록(오늘 출근은 아래 서비스 문 clockIn 이 만든다)
  let attDays = 0;
  for (let d = 1; d <= 7; d++) {
    const wd = kstWeekday(-d);
    if (wd === 0 || wd === 6) continue;
    for (const [i, t] of TEAM.entries()) {
      const u = users[t.key];
      const inAt = kstAt(-d, 9, 2 + ((d * 7 + i * 11) % 25));
      const outAt = kstAt(-d, 18, 5 + ((d * 13 + i * 5) % 40));
      const brS = kstAt(-d, 12, 30); const brE = kstAt(-d, 13, 30);
      const breakSec = 3600;
      const day = await AttendanceDay.create({
        business_id: biz.id, user_id: u.id, work_date: kstDate(-d), state: 'done',
        clock_in_at: inAt, clock_out_at: outAt, break_total_sec: breakSec,
        work_total_sec: Math.round((outAt - inAt) / 1000) - breakSec, close_confirmed_at: outAt,
      });
      for (const [kind, at] of [['clock_in', inAt], ['break_start', brS], ['break_end', brE], ['clock_out', outAt]]) {
        await AttendanceEvent.create({ business_id: biz.id, user_id: u.id, attendance_day_id: day.id, kind, at, source: 'user', actor_user_id: u.id });
      }
      attDays += 1;
    }
  }
  console.log(`지난 근태 ${attDays}일치`);

  // 10) Q note — 별도 백엔드(FastAPI + SQLite)라 전용 파이썬 시드를 호출한다
  const { spawnSync } = require('child_process');
  const qnoteSeed = path.join(__dirname, '..', '..', 'q-note', 'scripts', 'seed_demo_sessions.py');
  const r = spawnSync('python3', [qnoteSeed, '--business-id', String(biz.id), '--user-id', String(owner.id), '--user-name', owner.name], { encoding: 'utf8' });
  if (r.status !== 0) {
    console.warn(`⚠️ Q note 시드 실패 (스킵): ${(r.stderr || '').trim() || r.error?.message}`);
  } else {
    process.stdout.write(r.stdout);
  }

  // 시연 영상 소재 다듬기(2026-10-29 · docs/DEMO_VIDEO_DESIGN.md §14 C) — 화면에 «처음 쓰는 워크스페이스» 티가 나지 않게.
  //   ① 팀 적응 단계(온보딩 체크리스트) 닫기 — 데모 계정 전원 ② 오늘 근무 시작: 대표·디자인·개발(«팀 0명 근무 중» 대신)
  //   기존 서비스 문만 쓴다(직접 행을 만들지 않는다). 이미 근무 중이면 서비스가 거절 → 무시(멱등).
  //   ③ 프로젝트 메모 한 줄(작업대 «아직 메모가 없습니다» 대신) — 생성은 행동 계층 한 문(createProjectNote)
  const { createProjectNote } = require('../services/actions/project_note_actions');
  const pn = await createProjectNote({ kind: 'user', userId: owner.id, platformRole: 'user', req: null },
    { projectId: projects.haneul.id, visibility: 'internal', body: '킥오프 합의 — 1차 로고 시안 3종 금요일 납품 · 컬러 시스템 제안 함께 · 임원 보고는 다음 주 화요일' }).catch((e) => ({ ok: false, code: e.message }));
  if (!pn.ok) console.warn(`⚠️ 프로젝트 메모 시드 실패(스킵): ${pn.code}`);
  //   ③-a 고객 본인 메모(고객은 자기 메모만 본다 — client-d 작업대 «아직 메모가 없습니다» 대신)
  const pc = await createProjectNote({ kind: 'user', userId: clientUser.id, platformRole: 'user', req: null },
    { projectId: projects.haneul.id, conversationId: convHaneul.id, visibility: 'personal', body: '임원 보고(화) 전에 컬러 시스템 · 경쟁사 비교표 같이 받기' }).catch((e) => ({ ok: false, code: e.message }));
  if (!pc.ok) console.warn(`⚠️ 고객 메모 시드 실패(스킵): ${pc.code}`);
  //   ③-b 전체 방(프로젝트 없는 대화) 메모 — Cue 장면 작업대에 «아직 메모가 없습니다» 대신. 행동 계층 문은 프로젝트 메모만 받는다 → 모델로 직접
  await sequelize.models.ProjectNote.create({ project_id: null, conversation_id: convTeam.id, author_user_id: owner.id, visibility: 'internal', body: '이번 주 우선순위 — 노들커머스 로고 시안 금요일 납품 · 모눈스터디 성능 리포트 내일 오전 공유' });
  const { setOnboardingDismissed } = require('../services/onboarding');
  const A = require('../services/attendanceTransition');
  for (const t of TEAM) {
    const u = users[t.key];
    await setOnboardingDismissed({ businessId: biz.id, userId: u.id, dismissed: true, scope: 'all' }).catch(() => {});
    await A.clockIn({ businessId: biz.id, userId: u.id, actorUserId: u.id, source: 'user', at: new Date(Date.now() - (60 + Math.floor(Math.random() * 90)) * 60000) }).catch(() => {});
  }

  console.log('\n─────────────────────────────────────');
  console.log('데모 워크스페이스 시드 완료');
  console.log(`  business_id : ${biz.id}`);
  console.log(`  로그인      : ${CAPTURE_EMAIL}`);
  console.log('─────────────────────────────────────');
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\n실패:', err.message);
    console.error(err);
    process.exit(1);
  });
