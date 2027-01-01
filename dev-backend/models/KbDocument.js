const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

// Q Talk 대화 자료 문서 (Cue 답변 소스)
// 사용자 표기: "대화 자료" / 내부 코드: kb_documents
class KbDocument extends Model {}

KbDocument.init({
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  business_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'businesses', key: 'id' }
  },
  title: {
    type: DataTypes.STRING(300),
    allowNull: false
  },
  // source_type — 'manual'/'faq'/'policy'/'pricing'/'other' (직접 입력)
  // 'file' (워크스페이스 파일에서 import) / 'post' (Q docs 포스트에서 import)
  source_type: {
    type: DataTypes.ENUM('manual', 'faq', 'policy', 'pricing', 'other', 'file', 'post'),
    defaultValue: 'manual'
  },
  // import 출처 추적 (선택) — 사이클 O2
  source_file_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'files', key: 'id' },
  },
  source_post_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'posts', key: 'id' },
  },
  file_name: {
    type: DataTypes.STRING(255),
    allowNull: true
  },
  file_path: {
    type: DataTypes.STRING(500),
    allowNull: true
  },
  file_size: {
    type: DataTypes.BIGINT,
    allowNull: true
  },
  mime_type: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  // 원문 텍스트 추출 (간단한 문서는 file 없이 본문만)
  body: {
    type: DataTypes.TEXT('long'),
    allowNull: true
  },
  version: {
    type: DataTypes.INTEGER,
    defaultValue: 1
  },
  status: {
    type: DataTypes.ENUM('pending', 'indexing', 'ready', 'failed'),
    defaultValue: 'pending'
  },
  chunk_count: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  error_message: {
    type: DataTypes.STRING(1000),
    allowNull: true
  },
  uploaded_by: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'users', key: 'id' }
  },
  // 사이클 G — Q knowledge 카테고리·스코프
  // category: 지식 분류 (정책/매뉴얼/사고/FAQ/소개/가격) — 검색 필터·UI 탭 그룹
  category: {
    type: DataTypes.ENUM('policy', 'manual', 'incident', 'faq', 'about', 'pricing'),
    allowNull: false,
    defaultValue: 'manual',
  },
  // categories: 멀티 카테고리 (2026-05-04~) — read 시 categories 우선, 없으면 [category] fallback
  categories: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  // scope: 적용 범위 — private(uploader 본인만, L1) / workspace 전체(L3) /
  //   특정 프로젝트(L2) / 특정 고객 한정(L2-client)
  // 사이클 N+9 (2026-05-11): 'private' 추가 — 개인 보관함 자산 (uploaded_by 본인만 접근)
  // hybridSearch 우선순위: client → project → workspace (threshold 0.78). private 는 검색 제외.
  scope: {
    type: DataTypes.ENUM('private', 'workspace', 'project', 'client'),
    allowNull: false,
    defaultValue: 'workspace',
  },
  project_id: {
    // ★ BIGINT — projects.id 가 bigint 다. INTEGER 로 선언돼 있던 탓에 dev 에서 FK 생성이 매번
    //   실패했고(타입 불일치), 모델이 운영 실제 스키마와도 어긋나 있었다(운영은 bigint + FK 정상).
    //   2026-07-31 정합. 다른 project_id FK 22개는 전부 bigint 였고 이 컬럼만 int 였다.
    type: DataTypes.BIGINT,
    allowNull: true,
    references: { model: 'projects', key: 'id' },
  },
  client_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'clients', key: 'id' },
  },
  // 사이클 P3 — LLM 자동 추출 키워드 (5~8개). 리스트 칩 + 클릭 필터.
  tags: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  // 사이클 P3 — 단일 KbDocument 에 묶인 첨부 파일/문서 IDs (다중 가능).
  // 인덱싱 시 본문 + 첨부 텍스트 통합. 매뉴얼/가이드 1 entry = 다중 첨부.
  attached_file_ids: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  attached_post_ids: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  // Q info — 사용자 정의 항목 스키마. 자료별 자유 정의.
  // [{ id: 'c1', name: '항목명', type: 'text|...', show_in_list: bool, options?: [] }]
  custom_columns: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  // 각 항목의 값. { col_id: value }
  custom_values: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  // read 정책 — 'all' (스코프 안 멤버 모두) | 'owner' (owner+admin only)
  // 단가표·내부 계정 등 운영진만 보는 자료에 사용.
  read_policy: {
    type: DataTypes.ENUM('all', 'owner'),
    allowNull: false,
    defaultValue: 'all',
  },
  // scope='client' 일 때 다중 고객 지원. 단수 client_id 와 같이 존재 가능.
  // [client_id1, client_id2, ...]
  client_ids: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  // ─── KB AI/CSV Ingest 사이클 (2026-05-05) — 다국어·자동 번역·visibility ───
  // 입력 원문 언어. 기존 row 는 'ko' fallback.
  source_language: {
    type: DataTypes.ENUM('ko', 'en'),
    allowNull: false,
    defaultValue: 'ko',
  },
  // 다른 언어로 자동 번역할지 (업로드 시 즉시 양쪽 언어 생성). 기본 true.
  auto_translate: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true,
  },
  // 번역 안 할 때 (auto_translate=false) 다른 언어 사용자에게 어떻게 보여줄지
  //   translate     : 번역해서 노출 (auto_translate=true 와 동일 효과)
  //   show_original : 원문 그대로 노출 + "원문(언어)" 뱃지 + 검색에도 포함
  //   hide_other    : 다른 언어에서 안 보임 (검색 결과 제외)
  translation_visibility: {
    type: DataTypes.ENUM('translate', 'show_original', 'hide_other'),
    allowNull: false,
    defaultValue: 'translate',
  },
  // 번역본 캐시. { ko: { title, body }, en: { title, body } }
  // auto_translate=true 또는 visibility='translate' 일 때 채워짐.
  translations: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  // 다중 포스트 분리 시 원본 그룹 식별. 같은 ingest 에서 분리된 N 포스트는 동일 parent_doc_id.
  parent_doc_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'kb_documents', key: 'id' },
  },
  // ─── 4단계 Visibility (사이클 N+64) — VISIBILITY_VOCABULARY.md 정합 ───
  // L1=개인(uploaded_by 본인만, scope='private') / L2=팀(특정 프로젝트 멤버 또는 특정 멤버) /
  // L3=워크스페이스 전체 / L4=외부(특정 고객 + share_token)
  // 옛 scope/read_policy 와 공존 — 라우트가 항상 vlevel 채움 (legacy row 는 마이그레이션 스크립트로 백필).
  // L2 의 두 분기:
  //   - project_id 있으면 L2-project
  //   - target_member_ids 있으면 L2-members (워크스페이스 안 특정 user 지정)
  vlevel: {
    type: DataTypes.ENUM('L1', 'L2', 'L3', 'L4'),
    allowNull: true,
    defaultValue: null,
  },
  // L2-members 분기 — 워크스페이스 안 특정 user 만 접근 (운영진만 같은 케이스도 여기로).
  // [user_id1, user_id2, ...] 형식.
  target_member_ids: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  // 공유 링크 (사이클 N+4 — 통합 공유 시스템)
  share_token: { type: DataTypes.STRING(255), allowNull: true },
  share_token_hash: { type: DataTypes.STRING(80), allowNull: true },   // 링크 찾기용 지문(services/sealedAttrs)
  shared_at: { type: DataTypes.DATE, allowNull: true },
  share_password_hash: { type: DataTypes.STRING(255), allowNull: true },
  share_expires_at: { type: DataTypes.DATE, allowNull: true },
  // D4 #62 — 보안등급 (general/internal/confidential). general 외 외부공유·번들 차단.
  //   변경 = member 이상. 상향 시 share_token 무효화.
  security_level: {
    type: DataTypes.ENUM('general', 'internal', 'confidential'),
    allowNull: false,
    defaultValue: 'general',
  },
  // 휴지통에서 언제 영구 삭제되는가 (삭제 시점 플랜 기준으로 약속한 날짜).
  //   화면이 사용자에게 이 날짜를 보여준다 — 나중에 플랜이 낮아져도 **앞당기지 않는다**
  //   (services/retentionPolicy.js effectiveExpiry 가 현재 플랜과 비교해 긴 쪽을 쓴다).
  //   NULL = 약속을 보여준 적 없음 → 현재 플랜 기간만 적용.
  purge_after: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize,
  tableName: 'kb_documents',
  timestamps: true,
  // 휴지통 — Post 와 같은 규칙(paranoid). 이유는 models/Post.js 주석 참조.
  paranoid: true,
  deletedAt: 'deleted_at',
  underscored: true,
  indexes: [
    { unique: true, fields: ['share_token_hash'], name: 'kb_documents_share_token_hash_unique' },
    
    { fields: ['business_id', 'status'] },
    { fields: ['business_id', 'category'] },
    { fields: ['business_id', 'scope', 'project_id'] },
    { fields: ['business_id', 'scope', 'client_id'] },
    { fields: ['business_id', 'vlevel'], name: 'kb_documents_biz_vlevel' },
    { unique: true, fields: ['share_token'], name: 'kb_documents_share_token_unique' },
  ]
});

// N+64 — vlevel 자동 백필 hook. 라우트가 vlevel 명시하면 그대로, 안 하면 scope/read_policy 로 매핑.
// upload/import 같은 옛 라우트도 hook 덕분에 vlevel 항상 채워짐.
KbDocument.addHook('beforeSave', (doc) => {
  if (doc.vlevel) return;
  if (doc.scope === 'private') doc.vlevel = 'L1';
  else if (doc.scope === 'project') doc.vlevel = 'L2';
  else if (doc.scope === 'client') doc.vlevel = 'L4';
  else if (doc.scope === 'workspace' && doc.read_policy === 'owner') doc.vlevel = 'L2';
  else doc.vlevel = 'L3';
});

// ★ 비밀(secret) 칸 — 저장 전 암호화, 응답에서는 값 대신 secret_set (services/secretCells · 플랫폼 보안 기준 S1-a, 2026-12-14).
//   쓰는 문이 몇 개든(만들기·수정·가져오기·AI) 이 훅 하나를 지난다. 칸 정의를 안 읽은 인스턴스면 DB 에서 읽어 판정한다
//   (정의 없이 판정하면 비밀 값이 평문으로 저장된다).
async function sealKbSecretCells(doc, options) {
  if (!doc.changed('custom_values') && !doc.changed('custom_columns')) return;
  const secretCells = require('../services/secretCells');
  const t = options && options.transaction;
  // ── 새 문서: id 가 없어 자리(문서)에 묶을 수 없다 → 비밀 칸 값은 빼 두고(평문을 DB 에 쓰지 않음) 만든 직후 잠근다
  if (doc.isNewRecord || !doc.id) {
    const vals = doc.get('custom_values');
    const obj = (vals && typeof vals === 'object' && !Array.isArray(vals)) ? vals : null;
    if (!obj) return;
    const secret = secretCells.secretIdSet(doc.get('custom_columns'), obj);
    const pending = {};
    const rest = { ...obj };
    for (const id of secret) {
      if (rest[id] != null && rest[id] !== '') { pending[id] = rest[id]; delete rest[id]; }
    }
    if (Object.keys(pending).length) { doc._pendingSecretCells = pending; doc.set('custom_values', rest); }
    return;
  }
  // ── 고치기: 판정 기준은 **DB** — 이번 저장이 바꾸지 않는 쪽(칸 정의 또는 값)은 요청이 읽어 둔 사본이 아니라 DB 의 것을 쓴다.
  //   (동시 저장 두 개가 서로 옛 사본으로 판정해 «비밀 칸 + 안 잠긴 값» 을 남겼다 — Fable 12-14 3차.
  //    그래도 남는 경합은 이 문서 안의 값뿐이고, AAD 가 문서에 묶여 옮겨 온 암호문은 «보기» 에서 풀리지 않는다.)
  const dbRow = await KbDocument.findByPk(doc.id, { attributes: ['business_id', 'custom_columns', 'custom_values'], transaction: t, hooks: false });
  if (!dbRow) return;
  const cols = doc.changed('custom_columns') ? doc.get('custom_columns') : dbRow.custom_columns;
  const vals = doc.changed('custom_values') ? doc.get('custom_values') : dbRow.custom_values;
  const r = secretCells.normalizeForStore(cols, vals, secretCells.aadKb(dbRow.business_id, doc.id), dbRow.custom_values, dbRow.custom_columns);
  if (r.changed || !doc.changed('custom_values')) doc.set('custom_values', r.values);
}
async function sealKbPendingAfterCreate(doc, options) {
  const pending = doc._pendingSecretCells;
  if (!pending) return;
  delete doc._pendingSecretCells;
  const keyring = require('../services/keyring');
  const secretCells = require('../services/secretCells');
  const aad = secretCells.aadKb(doc.business_id, doc.id);
  const next = { ...(doc.get('custom_values') || {}) };
  for (const [k, v] of Object.entries(pending)) next[k] = keyring.seal(typeof v === 'string' ? v : JSON.stringify(v), 'vault', aad);
  await KbDocument.update({ custom_values: next }, { where: { id: doc.id }, transaction: options && options.transaction, hooks: false });
  doc.setDataValue('custom_values', next);
  if (doc._previousDataValues) doc._previousDataValues.custom_values = next;
}
KbDocument.addHook('beforeSave', sealKbSecretCells);
KbDocument.addHook('afterCreate', sealKbPendingAfterCreate);
KbDocument.addHook('beforeBulkCreate', async (docs, options) => { for (const d of docs) await sealKbSecretCells(d, options); });
KbDocument.addHook('afterBulkCreate', async (docs, options) => {
  for (const d of docs) {
    if (!d._pendingSecretCells) continue;
    if (!d.id) throw new Error('kb bulkCreate: 비밀 칸 값을 잠글 문서 id 가 없다');   // 값을 잃느니 실패
    await sealKbPendingAfterCreate(d, options);
  }
});
KbDocument.prototype.toJSON = function toJSONMaskSecrets() {
  const o = Model.prototype.toJSON.call(this);
  if (o && Object.prototype.hasOwnProperty.call(o, 'custom_values') && o.custom_values) {
    const secretCells = require('../services/secretCells');
    const cols = Object.prototype.hasOwnProperty.call(o, 'custom_columns') ? o.custom_columns : this.get('custom_columns');
    const m = secretCells.maskForResponse(cols, o.custom_values);
    o.custom_values = m.values;
    o.secret_set = m.secret_set;
  }
  return o;
};

module.exports = KbDocument;
