// Post — 포스팅 기반 문서 (매뉴얼/가이드/공지/회사소개 등)
// project_id NULL = 워크스페이스 전역 문서, NOT NULL = 프로젝트 소속
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class Post extends Model {}

Post.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' } },
  project_id: { type: DataTypes.BIGINT, allowNull: true, references: { model: 'projects', key: 'id' } },
  conversation_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'conversations', key: 'id' } },
  title: { type: DataTypes.STRING(200), allowNull: false },
  content_json: { type: DataTypes.TEXT('long'), allowNull: true },       // Tiptap JSON
  content_text: { type: DataTypes.TEXT('long'), allowNull: true },       // 검색/프리뷰용 plain text
  category: { type: DataTypes.STRING(40), allowNull: true },             // 자유 분류 라벨
  author_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' } },
  editor_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' } },
  status: { type: DataTypes.ENUM('draft', 'published'), allowNull: false, defaultValue: 'published' },
  visibility: { type: DataTypes.ENUM('internal', 'public'), allowNull: false, defaultValue: 'internal' },
  is_pinned: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  view_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  share_token: { type: DataTypes.STRING(255), allowNull: true },
  share_token_hash: { type: DataTypes.STRING(80), allowNull: true },   // 링크 찾기용 지문(services/sealedAttrs)
  shared_at: { type: DataTypes.DATE, allowNull: true },
  // N+43 — share_token 만료. NULL = 무제한 (legacy). 만료된 token 은 공개 endpoint 가 410 응답 + 친절한 만료 페이지.
  // 철회 (revoke) 는 share_token = NULL 로 통일 (File 패턴, 별도 컬럼 불필요).
  share_expires_at: { type: DataTypes.DATE, allowNull: true },
  // ★ 2026-09-14 (Irene: *"공유에서 비밀번호 기능 제대로 되는지 확인해주고 왜 일정공유에만
  //   이런 기능있는 건지 알려줘. 모든 공유 기능에 있으면 좋을 것 같은데?"*)
  //   실측하니 일정만이 아니라 **업무·파일·Q info 도** 되고 있었고, **Q docs 글만** 빠져 있었다 —
  //   그런데 화면(ShareModal)에는 비밀번호 칸이 **조건 없이** 떠서, 사용자는 걸었다고 믿는데
  //   서버는 저장도 검증도 안 했다(실측: 틀린 비밀번호로도 200). 거짓 약속이자 무인증 표면이다.
  //   검증은 다른 4종과 **같은 헬퍼**(services/share_helper.verifySharePassword)를 쓴다.
  share_password_hash: { type: DataTypes.STRING(255), allowNull: true },
  // 자료정리(Brief) 메타 — category='brief' 인 post 의 source 자료, 시점·파일 보기 토글, 추천 후속 문서 종류
  // 일반 post 는 null
  brief_meta: { type: DataTypes.JSON, allowNull: true },
  // 자료정리에서 파생된 후속 문서 → parent post id (양방향 링크). 자료정리 post 자체는 null
  parent_post_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'posts', key: 'id' } },
  // Q docs 통합 — 문서 종류:
  //   doc      = Tiptap 본문 (기존)
  //   table    = 표 (q_record_id 연결, QRecord 그리드를 본문으로 표시)
  //   brief    = AI 자료정리 (brief_meta 사용)
  //   template = 템플릿 (워크스페이스 공유용)
  kind: { type: DataTypes.ENUM('doc', 'table', 'brief', 'template', 'survey'), allowNull: false, defaultValue: 'doc' },
  // kind='table'·'survey' 일 때 연결된 QRecord(설문 = 문항 칸 + 응답 줄, docs/SURVEY_V2_DESIGN.md). 그 외 null.
  q_record_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'q_records', key: 'id' } },
  // 다른 post (문서/표) 연결 — 본문 하단 "관련 문서" 영역. 단방향 (양방향 표시는 향후).
  // [postId, postId, ...] 형식. 표시 시 join 으로 title/kind 같이 fetch.
  linked_post_ids: { type: DataTypes.JSON, allowNull: true },
  // ─── 4단계 Visibility (사이클 N+9, 2026-05-11) — VISIBILITY_VOCABULARY.md ───
  // 기존 visibility(internal/public) 와 별개 — 신규 vocabulary.
  // L1=개인(author 본인만), L2=팀(프로젝트 멤버), L3=워크스페이스, L4=외부(share_token)
  // NULL = legacy. 마이그레이션 후 모든 row 에 값 있음.
  vlevel: {
    type: DataTypes.ENUM('L1', 'L2', 'L3', 'L4'),
    allowNull: true,
    defaultValue: null,
  },
  // L2-members 분기 — 워크스페이스 안 특정 user 만 접근 (KbDocument/File 정합).
  // [user_id1, user_id2, ...] 형식. access_scope.postListWhereByLevel / canAccessPostByLevel 가 참조.
  // «검색에서 숨김» — 제한 자료(L2)를 워크스페이스가 «잠금으로 보이기» 로 켜도 이 항목은 존재를 안 보인다(2026-11-25 · docs/FILE_SEARCH_DISCOVERY_DESIGN.md §2).
  //   올린 사람·작성자·대표·관리자가 공개 범위 창에서 켠다. 판정은 services/lockedDiscovery 한 곳.
  hide_existence: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  target_member_ids: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
  },
  // D4 #62 — 보안등급 (visibility 와 직교 축). general=외부공유 OK / internal·confidential=외부공유 차단.
  //   File 패턴 동일. 변경 권한 = author 본인 + owner/admin. 상향 시 share_token 무효화.
  security_level: {
    type: DataTypes.ENUM('general', 'internal', 'confidential'),
    allowNull: false,
    defaultValue: 'general',
  },
  // #252 — 낙관적 잠금 기준 컬럼이라 **밀리초 정밀도가 필수**다.
  //   기본 DATETIME(초) 이면 "같은 초 안의 두 저장" 이 base == cur 로 잠금을 통과해
  //   남이 방금 쓴 본문을 조용히 덮는다(자동저장이 붙어 PUT 빈도가 수십 배로 뛴 뒤엔 실화가 된다).
  //   created_at 도 같이 올린다 — 목록 정렬 tie 를 줄이고 두 컬럼 타입을 어긋나게 두지 않는다.
  //   운영 반영: scripts/migrate-posts-datetime-ms.js (멱등 ALTER)
  createdAt: { type: DataTypes.DATE(3), allowNull: false, field: 'created_at' },
  updatedAt: { type: DataTypes.DATE(3), allowNull: false, field: 'updated_at' },
  // 휴지통에서 언제 영구 삭제되는가 (삭제 시점 플랜 기준으로 약속한 날짜).
  //   화면이 사용자에게 이 날짜를 보여준다 — 나중에 플랜이 낮아져도 **앞당기지 않는다**
  //   (services/retentionPolicy.js effectiveExpiry 가 현재 플랜과 비교해 긴 쪽을 쓴다).
  //   NULL = 약속을 보여준 적 없음 → 현재 플랜 기간만 적용.
  purge_after: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize, tableName: 'posts', timestamps: true, underscored: true,
  // 휴지통 (Irene 2026-08-31: "잘못해서 삭제하고 문제되면 책임여부 문제")
  //   ★ paranoid 를 쓴다 — destroy() 가 soft 가 되고 **모든 조회가 자동으로 걸러진다.**
  //     File 처럼 라우트마다 `deleted_at: null` 을 손으로 붙이면 한 곳만 빠져도
  //     "지웠는데 목록에 남아 있다" 가 된다(memory: delete_needs_all_surfaces — 40여 라우트).
  //     영구삭제는 destroy({ force: true }).
  //   ※ 예외: raw SQL 은 자동 필터가 안 걸린다 — routes/search.js 두 곳에 수동 조건을 넣었다.
  paranoid: true,
  deletedAt: 'deleted_at',
  indexes: [
    { unique: true, fields: ['share_token_hash'], name: 'posts_share_token_hash_unique' },
    
    { fields: ['business_id', 'project_id', 'created_at'] },
    { fields: ['business_id', 'is_pinned'] },
    { fields: ['business_id', 'conversation_id'] },
    { unique: true, fields: ['share_token'], name: 'posts_share_token_unique' },
    { fields: ['business_id', 'kind'] },
    { fields: ['q_record_id'] },
    { fields: ['business_id', 'vlevel', 'author_id'] },
  ]
});

// N+65 — vlevel 자동 백필 hook (KbDocument/CalendarEvent 정합).
// 옛 visibility (internal/public) 와 vlevel 양방향:
//   - vlevel 명시: 그대로 + visibility 도 동기 (L1→internal, L2→internal, L3→internal, L4→public)
//     ※ internal/public 가 share/노출 정책 분기 — L4 만 public, 나머지 internal
//   - vlevel 미명시: visibility 로 추론 (internal+project_id→L2, internal→L3, public→L4)
Post.addHook('beforeSave', (post) => {
  if (post.vlevel) {
    post.visibility = post.vlevel === 'L4' ? 'public' : 'internal';
  } else {
    if (post.visibility === 'public') post.vlevel = 'L4';
    else if (post.project_id) post.vlevel = 'L2';
    else post.vlevel = 'L3';
  }
});

module.exports = Post;
