import aiosqlite
import os

DB_PATH = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'data', 'qnote.db')


async def get_db():
  async with connect() as db:
    db.row_factory = aiosqlite.Row
    yield db


def connect():
  """
  Returns an aiosqlite connection context manager with foreign keys enabled.
  Use in place of `aiosqlite.connect(DB_PATH)` everywhere.
  """
  class _Ctx:
    async def __aenter__(self):
      self._db = await aiosqlite.connect(DB_PATH)
      await self._db.execute('PRAGMA foreign_keys = ON')
      return self._db
    async def __aexit__(self, exc_type, exc, tb):
      await self._db.close()
  return _Ctx()


async def init_db():
  os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
  async with connect() as db:
    await db.executescript(SCHEMA_SQL)
    await _run_migrations(db)
    await db.commit()


async def _column_exists(db, table: str, column: str) -> bool:
  async with db.execute(f"PRAGMA table_info({table})") as cur:
    rows = await cur.fetchall()
  return any(row[1] == column for row in rows)


async def _run_migrations(db):
  # sessions: B-3 회의 준비 정보
  session_cols = [
    ('brief', 'TEXT'),
    ('participants', 'TEXT'),                  # JSON [{name, role}]
    ('urls', 'TEXT'),                          # JSON [{url, status, fetched_text}]
    ('meeting_languages', 'TEXT'),             # JSON ["en","ko"]
    ('translation_language', 'TEXT'),
    ('answer_language', 'TEXT'),
    ('pasted_context', 'TEXT'),                # 회의 자료로 붙여넣은 텍스트
    ('capture_mode', "TEXT NOT NULL DEFAULT 'microphone'"),  # 'microphone' | 'web_conference'
    ('active_recorder_token', 'TEXT'),          # 현재 녹음 중인 탭/기기의 토큰 (UUID)
    ('recorder_heartbeat_at', 'TEXT'),          # 마지막 heartbeat ISO 시각 — 30s 초과 시 stale
    # 2026-12-08 여러 기기 녹음(docs/QNOTE_MULTIDEVICE_RECORDING_DESIGN.md) — 어느 기기가 녹음 중인가. 값은 정해진 낱말만(자유 글 X)
    ('recorder_device_id', 'TEXT'),             # 설치당 고정 값(화면 localStorage) — «이 기기» 판정용, 응답에 싣지 않는다
    ('recorder_device_kind', 'TEXT'),           # phone | tablet | desktop_app | browser
    ('recorder_platform', 'TEXT'),              # ios | android | windows | mac | web
    ('recorder_started_at', 'TEXT'),            # 이 기기가 녹음을 시작한 시각(옮기면 새로)
    # #383 녹음파일 업로드 — 과금 원장의 stream_id 를 세션에 **영속** 저장한다.
    #   qnote_usage_events 는 UNIQUE(stream_id, segment_seq) 로 이중집계를 막는데,
    #   업로드는 WS 연결이 없어 stream_id 가 없다. 작업 UUID 를 그 자리에 넣고 seq=0 고정.
    #   영속이라 워커 재기동·재시도에도 같은 키가 나와 멱등이 유지된다.
    ('upload_job_id', 'TEXT'),
    ('upload_source_name', 'TEXT'),             # 사용자가 올린 원본 파일명 (표시용)
    # 2026-12-14 미팅 준비 — 일정(MySQL calendar_events) soft ref. 일정 → 내 준비 노트 찾기용(docs/QNOTE_MEETING_PREP_DESIGN.md)
    ('event_id', 'INTEGER'),
  ]
  for col, typ in session_cols:
    if not await _column_exists(db, 'sessions', col):
      await db.execute(f"ALTER TABLE sessions ADD COLUMN {col} {typ}")

  # utterances: 화자 FK
  if not await _column_exists(db, 'utterances', 'speaker_id'):
    await db.execute(
      "ALTER TABLE utterances ADD COLUMN speaker_id INTEGER REFERENCES speakers(id) ON DELETE SET NULL"
    )

  # documents: 세션 소속 (전역 자료와 세션별 자료 구분)
  if not await _column_exists(db, 'documents', 'session_id'):
    await db.execute(
      "ALTER TABLE documents ADD COLUMN session_id INTEGER REFERENCES sessions(id) ON DELETE CASCADE"
    )
    await db.execute("CREATE INDEX IF NOT EXISTS idx_documents_session ON documents(session_id)")

  # documents: 파이프라인 통합 (파일 + URL 공통)
  doc_cols = [
    ('source_type', "TEXT NOT NULL DEFAULT 'file'"),  # 'file' | 'url'
    ('source_url', 'TEXT'),                           # source_type='url' 일 때만
    ('title', 'TEXT'),                                # 추출된 문서 제목 (없으면 original_filename)
    ('error_message', 'TEXT'),                        # status='failed' 일 때 사유
    ('indexed_at', 'TEXT'),                           # 인덱싱 완료 시각
    ('workspace_file_id', 'INTEGER'),                 # 2026-12-14 Q file 에서 붙인 자료의 원본 id — [원본 열기] 가 Q file 로
  ]
  for col, typ in doc_cols:
    if not await _column_exists(db, 'documents', col):
      await db.execute(f"ALTER TABLE documents ADD COLUMN {col} {typ}")

  # documents.filename 은 NOT NULL 이지만 URL 은 파일이 아님 → 가상 파일명 사용
  # (마이그레이션 불필요, 라우터에서 url_<hex>.url 형태로 생성)

  # detected_questions: 답변 찾기 결과 캐시용
  dq_cols = [
    ('matched_qa_id', 'INTEGER'),       # qa_pairs 에서 매칭된 경우 해당 ID
    ('answer_tier', 'TEXT'),            # 'custom' | 'generated' | 'rag' | 'general' | NULL
  ]
  for col, typ in dq_cols:
    if not await _column_exists(db, 'detected_questions', col):
      await db.execute(f"ALTER TABLE detected_questions ADD COLUMN {col} {typ}")

  # detected_questions: AI 가 정리한 질문 (2026-11-11 · Fable 설계 DESIGN-FIX)
  #   녹취(utterances.original_text)는 들린 그대로 두고, 답 찾기는 이 정리문으로 한다.
  #   question_interpreted — 정리한 핵심 질문(status ok) 또는 사용자가 고친 질문(edited). 아니면 NULL.
  #   interpret_status     — 'ok' | 'unclear' | 'same' | NULL(아직 정리 전)
  #   answer_basis         — 'raw' | 'interpreted' | 'edited' — 답이 어느 문장으로 찾아졌나.
  #                          interpreted/edited 답은 raw 결과가 덮지 않는다(늦게 끝난 쪽이 이기던 경합 제거).
  for col, typ in [
    ('question_interpreted', 'TEXT'),
    ('interpret_status', 'TEXT'),
    ('answer_basis', 'TEXT'),
    # 사용자가 카드에서 고친(합친) 질문 — 정리문(question_interpreted)과 따로 둬서 «되돌리기» 가 정리문으로 돌아가게(Fable 완료 검증 2)
    ('question_edited', 'TEXT'),
  ]:
    if not await _column_exists(db, 'detected_questions', col):
      await db.execute(f"ALTER TABLE detected_questions ADD COLUMN {col} {typ}")

  # 발화당 질문 행 1개 — 옛 중복(빠른 경로 원문 행 + 정제 행)을 멱등 정리 후 유니크 인덱스.
  #   남길 행: 답 있는 행 중 최신 → 없으면 최신. utterance_id NULL 행(업로드 등)은 건드리지 않는다.
  cur = await db.execute(
    "SELECT 1 FROM sqlite_master WHERE type='index' AND name='uq_questions_session_utt'"
  )
  if not await cur.fetchone():
    await db.execute('''
      DELETE FROM detected_questions
      WHERE utterance_id IS NOT NULL
        AND id NOT IN (
          SELECT (
            SELECT d2.id FROM detected_questions d2
            WHERE d2.session_id = d.session_id AND d2.utterance_id = d.utterance_id
            ORDER BY (d2.answer_text IS NOT NULL AND d2.answer_text != '') DESC, d2.id DESC
            LIMIT 1
          )
          FROM detected_questions d
          WHERE d.utterance_id IS NOT NULL
          GROUP BY d.session_id, d.utterance_id
        )
    ''')
    await db.execute(
      'CREATE UNIQUE INDEX IF NOT EXISTS uq_questions_session_utt '
      'ON detected_questions(session_id, utterance_id)'
    )

  # sessions: 사용자 프로필 스냅샷 (답변 생성 시 "나"로서 답하기 위한 정보)
  session_profile_cols = [
    ('user_name', 'TEXT'),              # 사용자 이름
    ('user_bio', 'TEXT'),               # 자기소개
    ('user_expertise', 'TEXT'),         # 전문 분야
    ('user_organization', 'TEXT'),      # 회사/조직
    ('user_job_title', 'TEXT'),         # 직책
    # 답변 수준 제어 (프로필 스냅샷 + 회의별 override)
    ('user_language_levels', 'TEXT'),   # JSON: { ko: {reading,speaking,listening,writing}, en: ... }
    ('user_expertise_level', 'TEXT'),   # 'layman' | 'practitioner' | 'expert'
    ('meeting_answer_style', 'TEXT'),   # 이번 회의 답변 스타일 자유 입력
    ('meeting_answer_length', 'TEXT'),  # 'short' | 'medium' | 'long'
    ('keywords', 'TEXT'),               # JSON string[] — STT 보정용 어휘 사전
    ('purpose', 'TEXT'),                # 시작 창 «목적» 칩 — meeting|consultation|lecture|interview|memo|other (NULL = 옛 노트)
    ('my_role', 'TEXT'),                # «내 역할» answer|listen (NULL = answer — 옛 노트 동작 그대로). listen = 질문 자동 답 안 함 (2026-12-08 Fable)
    ('stt_shadow', 'INTEGER NOT NULL DEFAULT 0'),   # 받아쓰기 비교 — 우리 내부 회의에서 직접 켠 노트만(services/stt_shadow)
  ]
  for col, typ in session_profile_cols:
    if not await _column_exists(db, 'sessions', col):
      await db.execute(f"ALTER TABLE sessions ADD COLUMN {col} {typ}")

  # sessions: visibility 4단계 (사이클 N+14) — Q Note 공유 정책
  #   L1 (개인) — owner 만, 기본값. 옛 row 호환.
  #   L2 (팀 비공개) — project_id 의 멤버. project_id 필요.
  #   L3 (워크스페이스) — same business 멤버.
  #   L4 (외부) — share_token 발급, public.
  # share 활성화 조건: status='ended' + (외부 참석자 있으면 shared_consent=1)
  session_share_cols = [
    ('visibility', "TEXT NOT NULL DEFAULT 'L1'"),
    ('project_id', 'INTEGER'),  # MySQL projects 참조 (soft ref, FK 불가)
    # 운영 신고 2026-09-03 (Irene): "프로젝트/고객 연결 기능이 없어서 히스토리에 안 쌓여."
    #   project_id 는 원래 L2(팀 비공개) 범위 판정용으로 들어왔다 — 연결 수단이 아니었다.
    #   client_id 는 아예 없었다. 둘 다 soft ref(다른 DB) 라 FK 를 걸 수 없다.
    ('client_id', 'INTEGER'),   # MySQL clients 참조 (soft ref, FK 불가)
    ('share_token', 'TEXT'),
    ('shared_at', 'TEXT'),
    ('share_expires_at', 'TEXT'),
    ('shared_consent', 'INTEGER NOT NULL DEFAULT 0'),
  ]
  for col, typ in session_share_cols:
    if not await _column_exists(db, 'sessions', col):
      await db.execute(f"ALTER TABLE sessions ADD COLUMN {col} {typ}")
  await db.execute("CREATE INDEX IF NOT EXISTS idx_sessions_visibility ON sessions(business_id, visibility)")
  # 프로젝트·고객 히스토리 조회 — 인덱스가 없으면 세션이 쌓일수록 그 화면만 느려진다
  await db.execute("CREATE INDEX IF NOT EXISTS idx_sessions_project ON sessions(business_id, project_id)")
  await db.execute("CREATE INDEX IF NOT EXISTS idx_sessions_client ON sessions(business_id, client_id)")
  await db.execute("CREATE INDEX IF NOT EXISTS idx_sessions_event ON sessions(business_id, user_id, event_id)")
  # 같은 사람·같은 일정 = 노트 하나 — 동시에 두 번 눌러도(2026-12-14 Fable 비차단 1) DB 가 막는다.
  #   옛 중복이 있으면 만들지 못하므로 남겨 두고 로그만(서버 조회 묶음은 그대로 동작한다).
  try:
    await db.execute("CREATE UNIQUE INDEX IF NOT EXISTS uq_sessions_event ON sessions(business_id, user_id, event_id) WHERE event_id IS NOT NULL")
  except Exception as e:  # noqa: BLE001
    print(f'[db] uq_sessions_event not created (duplicate rows?): {e}')
  await db.execute("CREATE INDEX IF NOT EXISTS idx_sessions_share_token ON sessions(share_token) WHERE share_token IS NOT NULL")

  # qa_pairs: 임베딩 + priority 플래그 + 1문장 답변 + 키워드
  qa_extra_cols = [
    ('embedding', 'BLOB'),              # OpenAI text-embedding-3-small (1536 × float32)
    ('is_priority', 'INTEGER NOT NULL DEFAULT 0'),  # 1 = 최우선 Q&A (별도 업로드 분리)
    ('short_answer', 'TEXT'),           # 1문장 버전 — meeting_answer_length='short' 일 때 우선 사용
    ('keywords', 'TEXT'),               # JSON string[] — Q&A 별 핵심 키워드 (FTS5 인덱스에 합침)
    ('source_filename', 'TEXT'),        # 업로드 원본 파일명 (수동 입력 시 NULL)
  ]
  for col, typ in qa_extra_cols:
    if not await _column_exists(db, 'qa_pairs', col):
      await db.execute(f"ALTER TABLE qa_pairs ADD COLUMN {col} {typ}")
  await db.execute("CREATE INDEX IF NOT EXISTS idx_qa_priority ON qa_pairs(session_id, is_priority DESC)")

  # qa_pairs FTS5: keywords 를 question_text 에 합쳐 인덱싱.
  # 기존 트리거는 question_text 만 인덱싱 — keywords 를 합친 버전으로 rebuild 필요.
  # 전략: 기존 트리거 유지 + 별도 UPDATE 트리거로 keywords 변경 시 재인덱싱.
  # 여기서는 INSERT 시점에 keywords 가 포함된 복합 텍스트를 FTS5 에 넣도록 트리거 교체.
  await db.execute('DROP TRIGGER IF EXISTS qa_fts_ai')
  await db.execute('DROP TRIGGER IF EXISTS qa_fts_ad')
  await db.execute('DROP TRIGGER IF EXISTS qa_fts_au')
  await db.executescript('''
    CREATE TRIGGER IF NOT EXISTS qa_fts_ai AFTER INSERT ON qa_pairs BEGIN
      INSERT INTO qa_pairs_fts(rowid, question_text, answer_text)
      VALUES (new.id, new.question_text || ' ' || COALESCE(new.keywords, ''), COALESCE(new.answer_text, ''));
    END;
    CREATE TRIGGER IF NOT EXISTS qa_fts_ad AFTER DELETE ON qa_pairs BEGIN
      INSERT INTO qa_pairs_fts(qa_pairs_fts, rowid, question_text, answer_text)
      VALUES ('delete', old.id, old.question_text || ' ' || COALESCE(old.keywords, ''), COALESCE(old.answer_text, ''));
    END;
    CREATE TRIGGER IF NOT EXISTS qa_fts_au AFTER UPDATE ON qa_pairs BEGIN
      INSERT INTO qa_pairs_fts(qa_pairs_fts, rowid, question_text, answer_text)
      VALUES ('delete', old.id, old.question_text || ' ' || COALESCE(old.keywords, ''), COALESCE(old.answer_text, ''));
      INSERT INTO qa_pairs_fts(rowid, question_text, answer_text)
      VALUES (new.id, new.question_text || ' ' || COALESCE(new.keywords, ''), COALESCE(new.answer_text, ''));
    END;
  ''')
  # 기존 데이터 재인덱싱 — keywords 컬럼 신규 추가 후 FTS5 와 sync 맞춤
  try:
    await db.execute("INSERT INTO qa_pairs_fts(qa_pairs_fts) VALUES('rebuild')")
  except Exception:
    pass

  # sessions: text 메모 통합 (사이클 N+17) — 음성/텍스트 input_type, 본문 body, 번역 토글, 연결된 음성 세션, 요약 시각
  session_memo_cols = [
    ('input_type', "TEXT NOT NULL DEFAULT 'voice'"),   # 'voice' | 'text'
    # #241 — 기본 OFF. 번역이 필요한 회의만 '번역 필요' 를 켠다.
    #   기존 테이블의 DEFAULT 는 이 목록으로 바뀌지 않지만(ALTER 는 없는 컬럼만 추가),
    #   쓰기측(routers/sessions.py)이 항상 명시값을 넣으므로 동작은 보장된다.
    ('translate_enabled', "INTEGER NOT NULL DEFAULT 0"),
    ('linked_voice_session_id', 'INTEGER'),            # text 메모가 음성 세션과 연결될 때
    ('summarized_at', 'TEXT'),                         # AI 요약 마지막 시각
    ('body', 'TEXT'),                                  # text 메모 본문 (TipTap JSON 또는 plain)
    ('summary_key_points', 'TEXT'),                    # 영속 요약 — 핵심 포인트 (JSON 배열). N+88
    ('summary_full', 'TEXT'),                          # 영속 요약 — 전문 (plain text). N+88
    # 2026-11-20 — AI 추가 요청(기본 요약은 그대로, 사용자가 문장으로 시킨 가공 결과 1건 — 메일 답장 AI 요청과 같은 흐름)
    ('ai_request_text', 'TEXT'),                       # 마지막으로 반영된 요청 문장
    ('ai_request_result', 'TEXT'),                     # 결과 (plain text)
    ('ai_request_at', 'TEXT'),                         # 결과 만든 시각
    # 2026-12-24 — 간략요약 + AI 로 고치기·되돌리기 (services/note_summary.py · D88)
    ('summary_brief', 'TEXT'),                         # 간략요약 평문(■ 절) — 총정리에서 만든다
    ('summary_rev', 'INTEGER NOT NULL DEFAULT 0'),     # 요약 상태가 바뀔 때마다 +1 (비교-후-쓰기)
    ('summary_brief_rev', 'INTEGER'),                  # 간략이 맞춰진 summary_rev — 다르면 낡음
    ('summary_prev', 'TEXT'),                          # 되돌리기 스냅샷 JSON 1건 (어떤 응답에도 싣지 않는다)
  ]
  for col, typ in session_memo_cols:
    if not await _column_exists(db, 'sessions', col):
      await db.execute(f"ALTER TABLE sessions ADD COLUMN {col} {typ}")

  # sessions: 카테고리/태그 (운영 #54) — 메모·음성 노트 공통 분류·필터 (Q docs 패턴)
  session_taxonomy_cols = [
    ('category', 'TEXT'),   # 자유 텍스트 분류 (단일). null = 미분류
    ('tags', 'TEXT'),       # JSON 인코딩 문자열 배열 (예: '["회의","고객"]')
  ]
  for col, typ in session_taxonomy_cols:
    if not await _column_exists(db, 'sessions', col):
      await db.execute(f"ALTER TABLE sessions ADD COLUMN {col} {typ}")

  # voice_fingerprints: 단일 언어(user_id PK) → 다국어(UNIQUE user_id + language) 로 전환
  # 기존 Table 에 language 컬럼이 없으면 migration 수행
  if not await _column_exists(db, 'voice_fingerprints', 'language'):
    # 기존 테이블을 rename 하고 새로 만들어 데이터 이관 (user_id PK 를 버리고 새 UNIQUE 추가)
    await db.execute("ALTER TABLE voice_fingerprints RENAME TO voice_fingerprints_v1")
    await db.execute("""
      CREATE TABLE voice_fingerprints (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        language TEXT NOT NULL,
        embedding BLOB NOT NULL,
        sample_seconds REAL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (user_id, language)
      )
    """)
    await db.execute("CREATE INDEX IF NOT EXISTS idx_voice_fingerprints_user ON voice_fingerprints(user_id)")
    # 기존 row 는 users.language 를 모르는 상태이므로 'unknown' 태그로 보존 (사용자가 확인 후 재등록)
    await db.execute("""
      INSERT INTO voice_fingerprints (user_id, language, embedding, sample_seconds, created_at, updated_at)
      SELECT user_id, 'unknown', embedding, sample_seconds, created_at, updated_at
      FROM voice_fingerprints_v1
    """)
    await db.execute("DROP TABLE voice_fingerprints_v1")

  # 2026-10-05 목소리 프로필 → 화자 자동 이름 (docs/VOICE_PROFILE_DESIGN.md §1-2)
  #   voice_fingerprints: 동의 버전·시각 · 자동 인식 끄기 · 보관기간 판정용 마지막 사용 시각
  #   speakers: 누구로 판정했나 · 어떻게(voice_auto/manual/channel) · 판정 당시 유사도(공개 응답에 싣지 않는다)
  #   ★ subject_kind(user/client) 는 두지 않는다 — 로그인 토큰에 역할이 없어 서버가 정할 수 없다.
  #     어느 관계로 후보인지는 매칭 때 Node(voiceCandidates)가 알려준다.
  fp_cols = [
    ('consent_version', 'TEXT'),
    ('consent_at', 'TEXT'),
    ('match_enabled', 'INTEGER NOT NULL DEFAULT 1'),
    ('last_matched_at', 'TEXT'),
    ('expiry_notified_at', 'TEXT'),   # 24개월 미사용 삭제 30일 전 알림을 보낸 시각
  ]
  for col, typ in fp_cols:
    if not await _column_exists(db, 'voice_fingerprints', col):
      await db.execute(f"ALTER TABLE voice_fingerprints ADD COLUMN {col} {typ}")
  speaker_cols = [
    ('matched_user_id', 'INTEGER'),
    ('matched_kind', 'TEXT'),        # 'user' | 'client'
    ('name_source', 'TEXT'),         # 'voice_auto' | 'manual' | 'channel' · NULL = 이름 없음
    ('match_similarity', 'REAL'),
  ]
  for col, typ in speaker_cols:
    if not await _column_exists(db, 'speakers', col):
      await db.execute(f"ALTER TABLE speakers ADD COLUMN {col} {typ}")



SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT 'Untitled Session',
  language TEXT NOT NULL DEFAULT 'multi',
  duration_seconds INTEGER DEFAULT 0,
  utterance_count INTEGER DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'recording',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_business ON sessions(business_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS utterances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL,
  speaker TEXT DEFAULT 'unknown',
  original_text TEXT NOT NULL,
  translated_text TEXT,
  original_language TEXT,
  is_question INTEGER NOT NULL DEFAULT 0,
  is_final INTEGER NOT NULL DEFAULT 1,
  start_time REAL,
  end_time REAL,
  confidence REAL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_utterances_session ON utterances(session_id);

CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  filename TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  file_size INTEGER NOT NULL DEFAULT 0,
  mime_type TEXT,
  chunk_count INTEGER DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'processing',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_documents_business ON documents(business_id);

CREATE TABLE IF NOT EXISTS document_chunks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id INTEGER NOT NULL,
  business_id INTEGER NOT NULL,
  chunk_index INTEGER NOT NULL,
  content TEXT NOT NULL,
  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_chunks_document ON document_chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_chunks_business ON document_chunks(business_id);

CREATE VIRTUAL TABLE IF NOT EXISTS document_chunks_fts USING fts5(
  content,
  content='document_chunks',
  content_rowid='id'
);

CREATE TRIGGER IF NOT EXISTS chunks_ai AFTER INSERT ON document_chunks BEGIN
  INSERT INTO document_chunks_fts(rowid, content) VALUES (new.id, new.content);
END;

CREATE TRIGGER IF NOT EXISTS chunks_ad AFTER DELETE ON document_chunks BEGIN
  INSERT INTO document_chunks_fts(document_chunks_fts, rowid, content) VALUES ('delete', old.id, old.content);
END;

CREATE TABLE IF NOT EXISTS summaries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL UNIQUE,
  key_points TEXT,
  full_summary TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS detected_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL,
  utterance_id INTEGER,
  question_text TEXT NOT NULL,
  answer_text TEXT,
  answer_sources TEXT,
  answered_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (utterance_id) REFERENCES utterances(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_questions_session ON detected_questions(session_id);

CREATE TABLE IF NOT EXISTS speakers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL,
  deepgram_speaker_id INTEGER NOT NULL,
  participant_name TEXT,
  is_self INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (session_id, deepgram_speaker_id),
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_speakers_session ON speakers(session_id);

-- 사용자 음성 핑거프린트 (Resemblyzer 256차원 임베딩)
-- 다국어 지원: 1 user → N languages (각 언어별 embedding).
-- 매칭 시 저장된 모든 embedding 과 비교해 max similarity 사용.
CREATE TABLE IF NOT EXISTS voice_fingerprints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  language TEXT NOT NULL,            -- ISO 639-1 ('ko', 'en', ...)
  embedding BLOB NOT NULL,           -- 256 × float32 little-endian = 1024 bytes
  sample_seconds REAL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, language)
);

CREATE INDEX IF NOT EXISTS idx_voice_fingerprints_user ON voice_fingerprints(user_id);

-- 세션별 화자 임베딩 (배치 클러스터링용)
-- 회의 종료 시점에 dg_speaker_id 별 누적 오디오로 임베딩을 계산해 저장.
CREATE TABLE IF NOT EXISTS speaker_embeddings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  speaker_id INTEGER NOT NULL UNIQUE,   -- speakers.id
  embedding BLOB NOT NULL,
  sample_seconds REAL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (speaker_id) REFERENCES speakers(id) ON DELETE CASCADE
);

-- ─── 노트에게 묻기 (2026-12-08 · Irene «녹음하면서 … 지금까지 녹음한 것중에서 ai가 답하게» · Fable DESIGN-READY) ───
-- 생성자 본인만 보는 «녹취에 묻고 답» 기록. 세션 응답·요약·문서 저장·공개 페이지에 싣지 않는다(별도 라우트 routers/note_asks.py 만).
CREATE TABLE IF NOT EXISTS note_asks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  found INTEGER NOT NULL DEFAULT 1,
  citations TEXT,                 -- JSON [{utterance_id, quote}]
  flags TEXT,                     -- JSON {unverified_numbers:[…], truncated:bool}
  until_utterance_id INTEGER,     -- 그때 본 마지막 발화
  during_recording INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_note_asks_session ON note_asks(session_id, id);

-- ─── 미팅 준비 메모 (2026-12-14 · Irene «녹음 시작 전 사전 메모·문서 연결 → 미팅하면서 보게» · Fable DESIGN-READY) ───
-- 생성자 본인만. 세션 응답·watch·요약·문서 저장·내보내기·공개 링크·상담 저장·MCP 어디에도 싣지 않는다(routers/prep_notes.py 만).
CREATE TABLE IF NOT EXISTS prep_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'note',   -- 'note' | 'ask'
  text TEXT NOT NULL,
  sort REAL NOT NULL,
  at_seconds INTEGER,                  -- 녹음 중 적은 것만: 그때의 녹음 경과 초
  checked_at TEXT,                     -- 사람이 체크한 시각(ask)
  ai_status TEXT,                      -- NULL | covered | partial | missed
  ai_citations TEXT,                   -- JSON [{utterance_id, quote}] 최대 2
  ai_checked_at TEXT,
  ai_edited INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_prep_notes_session ON prep_notes(session_id, sort);

-- ─── Q&A 지식 베이스 ───
-- 고객 직접 등록(custom) + AI 사전 생성(generated) Q&A 쌍.
-- 답변 찾기 시 우선순위: custom > generated > RAG > general AI
CREATE TABLE IF NOT EXISTS qa_pairs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'custom',   -- 'custom' | 'generated'
  category TEXT,                           -- 선택적 분류
  question_text TEXT NOT NULL,
  answer_text TEXT,                         -- custom: 고객 입력. generated: AI 생성
  answer_translation TEXT,                 -- 번역된 답변
  answer_sources TEXT,                     -- JSON: [{"chunk_id":N, "snippet":"..."}]
  parent_id INTEGER,                       -- 꼬리질문이면 원래 질문 ID
  confidence TEXT,                         -- generated만: 'high' | 'medium' | 'low'
  is_reviewed INTEGER DEFAULT 0,           -- 고객 확인/수정 → 1 (custom급 신뢰도)
  sort_order INTEGER DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT,
  FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (parent_id) REFERENCES qa_pairs(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_qa_session ON qa_pairs(session_id);
CREATE INDEX IF NOT EXISTS idx_qa_source ON qa_pairs(session_id, source);
CREATE INDEX IF NOT EXISTS idx_qa_parent ON qa_pairs(parent_id);

-- FTS5: 질문+답변 전문 검색 (매칭용)
CREATE VIRTUAL TABLE IF NOT EXISTS qa_pairs_fts USING fts5(
  question_text,
  answer_text,
  content='qa_pairs',
  content_rowid='id'
);

CREATE TRIGGER IF NOT EXISTS qa_fts_ai AFTER INSERT ON qa_pairs BEGIN
  INSERT INTO qa_pairs_fts(rowid, question_text, answer_text)
  VALUES (new.id, new.question_text, COALESCE(new.answer_text, ''));
END;

CREATE TRIGGER IF NOT EXISTS qa_fts_ad AFTER DELETE ON qa_pairs BEGIN
  INSERT INTO qa_pairs_fts(qa_pairs_fts, rowid, question_text, answer_text)
  VALUES ('delete', old.id, old.question_text, COALESCE(old.answer_text, ''));
END;

CREATE TRIGGER IF NOT EXISTS qa_fts_au AFTER UPDATE ON qa_pairs BEGIN
  INSERT INTO qa_pairs_fts(qa_pairs_fts, rowid, question_text, answer_text)
  VALUES ('delete', old.id, old.question_text, COALESCE(old.answer_text, ''));
  INSERT INTO qa_pairs_fts(rowid, question_text, answer_text)
  VALUES (new.id, new.question_text, COALESCE(new.answer_text, ''));
END;
"""
