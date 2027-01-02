// 메일 첨부로 들어온 `files` 행은 Q file 에서 **직접 올린 것과 섞지 않는다** — 목록은 «메일» 칸, 검색은 기본 제외.
//   (2026-09-20 아침엔 목록에서 아예 뺐다가, 같은 날 Irene «메일이 빠졌네» 로 «메일» 칸에 보이게 바뀌었다 — routes/workspace_files.js)
//
// Irene 2026-09-20: *"메일 본문에서 자료 가져올 필요없어. 첨부하는 파일들만 관리하자.
// 메일에 첨부된것도 굳이 따로 저장할 필요 없어. 다운로드나 이 워크스페이스에 저장하기가 있으면 어때?"*
//
// 운영 실측(2026-09-20): Q file 1,151건 중 **891건(77%)이 메일에서 온 것**이고, 그 중 이미지
// 605건의 **79%가 20KB 미만**(서명·아이콘·배너)이었다. `icon.png` 가 219회, 아웃룩 서명 59회.
// 자료를 찾으러 온 사람이 장식 이미지를 헤집게 된다.
//
// ★ **바이트는 계속 보관한다.** `email_attachments` 에는 저장 필드가 없어서 첨부의 실체는
//   `files` 행 하나뿐이다 — 그 행을 없애면 **메일에서 첨부를 못 받는다.** 그래서 지우지 않고
//   «목록에서 숨긴다». 되돌릴 수 있는 방향이다(지우는 것은 되돌릴 수 없다).
// ★ 컬럼을 더하지 않고 **파생으로 판정한다** — "그 File 이 email_attachments 에 걸려 있는가".
//   [이 워크스페이스에 저장] 은 **새 File 행**을 만들므로(같은 물리 파일·ref_count 증가)
//   그 행은 email_attachments 에 없고, 따라서 자연스럽게 목록에 나타난다.
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');

/** 이 워크스페이스에서 «메일 첨부 보관분» 인 files.id 집합.
 *  ★ 워크스페이스로 범위를 건다 — 전역으로 긁으면 남의 테넌트 id 가 섞이고,
 *    그 id 가 우연히 겹치면 이쪽 파일이 사라진다. */
async function mailAttachmentFileIds(businessId) {
  const [rows] = await sequelize.query(
    `SELECT DISTINCT ea.file_id AS id
       FROM email_attachments ea
       JOIN files f ON f.id = ea.file_id
      WHERE ea.file_id IS NOT NULL AND f.business_id = :biz`,
    { replacements: { biz: Number(businessId) } },
  );
  return rows.map((r) => Number(r.id)).filter(Boolean);
}

/** File 조회 where 에 끼울 조각. 빈 집합이면 `null` 을 돌려주니 호출부가 그때만 건너뛴다.
 *  (빈 배열을 `{ [Op.notIn]: [] }` 로 넣으면 MySQL 이 전부 거짓으로 읽는 판이 있다.) */
async function excludeMailAttachmentsWhere(businessId) {
  const ids = await mailAttachmentFileIds(businessId);
  return ids.length ? { id: { [Op.notIn]: ids } } : null;
}

// ─── 검색에서 쓰는 조각 (2026-11-25, Irene «문서/파일 검색할 때 메일에 있는 게 나오네 … 메일파일까지 검색하기 체크» · Fable 설계 A) ───
//   id 목록 `NOT IN` 은 워크스페이스마다 수천 개라(dev ws5 2,180) 검색에 쓰지 않고 **서브쿼리**로 판정한다.
//   ★ 컬럼에 모델 자격(`File`.)을 붙인다 — 폴더 조인이 있는 쿼리에서 id 가 ambiguous 로 500 이 된다(access_scope 전례).
//   ★ files.business_id 는 바깥 where(fileListWhereByLevel)가 건다 — email_attachments 는 같은 file_id 를 남의 테넌트와 나누지 않는다.
const MAIL_ATTACHMENT_SQL = (alias) => `EXISTS (SELECT 1 FROM email_attachments ea WHERE ea.file_id = \`${alias}\`.\`id\`)`;

/** «메일 첨부 보관분이다» — where 의 Op.and 에 그대로 넣는다. */
function mailAttachmentLiteral(alias = 'File') { return sequelize.literal(MAIL_ATTACHMENT_SQL(alias)); }
/** «메일 첨부 보관분이 아니다». 검색 기본값. */
function notMailAttachmentLiteral(alias = 'File') { return sequelize.literal(`NOT ${MAIL_ATTACHMENT_SQL(alias)}`); }

// 서명·아이콘·배너 — «메일 첨부 포함» 을 골라도 검색에는 안 낸다(메일 화면에서는 그대로 보인다).
//   판정은 수집 때 쓰는 본문 장식 규칙(emailImapCron.isBodyDecoration)과 같은 선: 20KB 미만 이미지 또는 inline.
//   is_inline 은 수신 서버가 cid 를 치환해 거의 늘 거짓이라(dev 4,927건 중 6건) 크기가 주 판정이다.
const MAIL_NOISE_MAX_BYTES = 20 * 1024;
function notMailNoiseLiteral(alias = 'File') {
  return sequelize.literal(`NOT (${MAIL_ATTACHMENT_SQL(alias)} AND \`${alias}\`.\`mime_type\` LIKE 'image/%' AND (\`${alias}\`.\`file_size\` < ${MAIL_NOISE_MAX_BYTES} OR EXISTS (SELECT 1 FROM email_attachments ea2 WHERE ea2.file_id = \`${alias}\`.\`id\` AND ea2.is_inline = 1)))`);
}
/** 화면(Q file)이 같은 선으로 거를 수 있게 같은 숫자를 싣는다. */
function isMailNoise({ mime_type, file_size }) {
  return String(mime_type || '').startsWith('image/') && Number(file_size || 0) < MAIL_NOISE_MAX_BYTES;
}

/** 메일 첨부 파일을 이 사람에게 보여 줄 수 있는가 — **메일을 읽을 수 있는 사람만**(Fable 설계 A-③).
 *  회사 메일함 첨부는 L3 라 파일 술어만으로는 Q mail 메뉴가 «숨김» 인 멤버에게도 보였다(권한 구멍).
 *  메일 목록 라우트의 requireMenu('qmail') 와 같은 축(menuAllows). 고객은 언제나 false.
 *  개인 메일함 첨부는 L1(주인만)이라 파일 술어가 이미 막는다. */
async function mailFilesAllowed(businessId, user, isClient) {
  if (isClient || !user) return false;
  return require('../middleware/menu_permission').menuAllows(businessId, user, 'qmail', 'read');
}

/** 회사 메일에서 **들어온** 첨부인가 — 받은 메일 · 보낸편지함 수집분(아웃룩·폰에서 보낸 것).
 *  ★ PlanQ 에서 보낸 메일의 첨부는 원래 있던 Q file 행을 그대로 건다 — 그것까지 메일 파일로 보면 메뉴 «없음» 멤버가
 *    멀쩡한 회사 자료를 못 연다(2026-12-21 Fable 게이트 FAIL 과 같은 자리). */
async function isReceivedMailFile(fileId) {
  const [rows] = await sequelize.query(
    `SELECT 1 FROM email_attachments ea JOIN email_messages em ON em.id = ea.message_id
      WHERE ea.file_id = :id AND (em.direction = 'inbound' OR (em.source_folder = 'sent' AND em.sent_by_user_id IS NULL)) LIMIT 1`,
    { replacements: { id: Number(fileId) } });
  return rows.length > 0;
}

/** 메일 첨부 파일의 메뉴 문 — Q mail 메뉴가 없으면 닫는다. 단 이 사람이 읽을 수 있는 자리(업무·문서·채팅·일정·프로젝트·Q info·청구서·
 *  연락처 사진)에 **이미** 붙어 있으면 연다: 누군가 꺼내 나눠 준 것이다(2027-01-01 · services/fileUsage.placedWhereReadable).
 *  access_scope.fileLevelAllows 가 부른다 — 내려받기·붙이기·공유·AI 재료가 모두 그 문을 지난다. 올린 사람·대표·관리자는 거기서 먼저 통과한다. */
async function mailGateOk(businessId, user, fileId) {
  if (await mailFilesAllowed(businessId, user, false)) return true;
  if (!(await isReceivedMailFile(fileId))) return true;
  const file = await require('../models').File.findOne({ where: { id: Number(fileId), business_id: Number(businessId) } });
  return !!file && require('./fileUsage').placedWhereReadable(file, user);
}

/** 이 메일 첨부를 [이 워크스페이스에 저장] 해 둔 것이 이미 있는가 — **이 사람의 Q file 목록에 «직접» 으로 보이는 것**만 친다.
 *  2027-01-02: 같은 지문이면 아무 행이나 저장본으로 쳐서, 같은 첨부가 온 다른 메일·남의 «나만 보기» 파일을 두고 «저장됨» 이라 답했다.
 *  지문이 없는 옛 행은 `content_hash IS NULL` 로 남남 파일과 맞았다 — 저장본은 file_path 를 물려받으므로 그때는 경로로 찾는다. */
async function savedCopyFor(src, scope) {
  const same = src.content_hash ? { content_hash: src.content_hash } : (src.file_path ? { file_path: src.file_path } : null);
  if (!same) return null;
  return require('../models').File.findOne({
    where: { [Op.and]: [
      require('../middleware/access_scope').fileListWhereByLevel(scope),
      { ...same, deleted_at: null, id: { [Op.ne]: src.id } },
      module.exports.notMailAttachmentLiteral('File'),
    ] },
    order: [['id', 'ASC']],
  });
}

/** 첨부 파일 id → 그 메일 스레드 id (검색 결과를 누르면 원 메일로 간다). 파일 하나가 여러 메일에 걸리면 가장 최근 것. */
async function mailThreadOfFiles(businessId, fileIds) {
  const ids = (fileIds || []).map(Number).filter(Boolean);
  if (!ids.length) return new Map();
  const [rows] = await sequelize.query(
    `SELECT ea.file_id AS file_id, MAX(em.thread_id) AS thread_id
       FROM email_attachments ea
       JOIN email_messages em ON em.id = ea.message_id
       JOIN files f ON f.id = ea.file_id
      WHERE ea.file_id IN (:ids) AND f.business_id = :biz
      GROUP BY ea.file_id`,
    { replacements: { ids, biz: Number(businessId) } },
  );
  return new Map(rows.map((r) => [Number(r.file_id), Number(r.thread_id) || null]));
}

module.exports = {
  mailAttachmentFileIds, excludeMailAttachmentsWhere,
  mailAttachmentLiteral, notMailAttachmentLiteral, notMailNoiseLiteral, isMailNoise, MAIL_NOISE_MAX_BYTES,
  mailFilesAllowed, isReceivedMailFile, mailGateOk, mailThreadOfFiles, savedCopyFor,
};
