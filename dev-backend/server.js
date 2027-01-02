// PM2 필수 체크
if (process.env.pm_id === undefined) {
  console.error('This server must be run through PM2.');
  console.error('Usage: pm2 start ecosystem.config.js --only planq-dev-backend');
  process.exit(1);
}

// ROOT 실행 방지 — irene 유저로만 실행
if (process.getuid && process.getuid() === 0) {
  console.error('Do NOT run this server as root! Use irene user via PM2.');
  process.exit(1);
}

require('dotenv').config();

// JWT_SECRET 필수 체크
if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET environment variable is not set!');
  process.exit(1);
}

// 운영은 암호화 열쇠 필수 — 없으면 로그인 비밀에서 만들지 않고 시작을 멈춘다(점검 amxwq35zo55-5)
try { require('./services/keyring').assertProductionKey(); } catch (e) {
  console.error(e.message);
  process.exit(1);
}

const express = require('express');
const compression = require('compression');
const http = require('http');
const cookieParser = require('cookie-parser');
const { Server } = require('socket.io');
const { setupSecurity } = require('./middleware/security');
const { errorHandler, requestIdMiddleware } = require('./middleware/errorHandler');

const app = express();

// nginx 뒤에 있으므로 X-Forwarded-For 1 hop 만 신뢰.
// 설정 없으면 express-rate-limit 이 모든 요청을 nginx IP 로 식별하여 rate-limit 이 실질적으로 동작 안 함.
app.set('trust proxy', 1);

const server = http.createServer(app);

// Socket.IO with authentication
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').filter(Boolean);
const io = new Server(server, {
  cors: { origin: allowedOrigins, credentials: true }
});
// 읽음·처리 신호가 지나갈 때 그 사람 폰 아이콘 숫자를 다시 맞춘다 — 신호를 쏘는 64곳 대신 여기 한 곳(services/badgeSync).
//   표시만 한다. 여기서 던진 오류가 방송을 막지 않는다.
{
  const ad = io.of('/').adapter;
  const broadcast = ad.broadcast.bind(ad);
  ad.broadcast = (packet, opts) => {
    try { require('./services/badgeSync').onBroadcast(packet, opts); } catch { /* 숫자 맞추기 실패는 방송과 무관 */ }
    return broadcast(packet, opts);
  };
}

// Socket.IO 인증 미들웨어
io.use((socket, next) => {
  const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.split(' ')[1];
  if (!token) {
    return next(new Error('Authentication required'));
  }
  // Cue PC 연결 프로그램 열쇠(pqcl_)는 소켓에 못 붙는다 — 모양으로 먼저 닫는다(5단계 §2-2 ⑤)
  if (String(token).startsWith('pqcl_')) return next(new Error('Invalid token'));
  let decoded;
  try {
    // 서명 → 용도(kind) → 방금 끊긴 기기·사람 — HTTP 와 같은 함수(services/accessToken)
    decoded = require('./services/accessToken').verifyAccess(token);
    socket.userId = decoded.userId || decoded.id;
    socket.data.userId = socket.userId;   // fetchSockets()(services/socketRevoke)가 읽는 자리 — 원격 소켓에는 data 만 실린다
    socket.data.impersonator = decoded.impersonator || null;   // 대리 로그인 창 — 본인 전용 신호(services/mindWeather/signal)를 보내지 않는다
    socket.data.did = decoded.did || null;   // 로그인 기기 — 기기 하나만 끊을 때 이 값으로 고른다(services/deviceRevoke)
  } catch (err) {
    return next(new Error('Invalid token'));
  }
  // ★ HTTP(middleware/auth.js)와 같이 계정 상태도 본다 — 정지·삭제 계정이 토큰 만료 전까지
  //   실시간 방송을 계속 받던 구멍(2026-10-09 보안점검).
  require('./models').User.findByPk(socket.userId, { attributes: ['id', 'status'] })
    .then((u) => {
      if (!u || (u.status && u.status !== 'active')) return next(new Error('Invalid token'));
      if (require('./services/accessToken').isCut(decoded)) return next(new Error('Invalid token'));   // 확인하는 사이에 끊겼다
      next();
    })
    .catch(() => next(new Error('Invalid token')));
});

// 조회 의존성 lazy-load (models/ 에서 Associations 설정 후 접근 보장)
const getModels = () => require('./models');

// 프로젝트 방은 둘이다 — 멤버 `project:<id>` · 고객 `project:<id>:client` (services/projectRoom.js).
//   반환: 'staff' | 'client' | null
async function projectRoomRole(userId, projectId) {
  const { Project, ProjectClient, BusinessMember } = getModels();
  const proj = await Project.findByPk(projectId, { attributes: ['id', 'business_id'] });
  if (!proj) return null;
  const bm = await BusinessMember.findOne({
    where: { business_id: proj.business_id, user_id: userId, removed_at: null },
    attributes: ['id', 'role'],
  });
  if (bm) {
    // 멤버·Cue 는 보이는 프로젝트의 방만(2026-10-16 프로젝트 가시성 — access_scope.canSeeProject 한 곳)
    if (bm.role === 'member' || bm.role === 'ai') {
      const { getUserScope, canSeeProject } = require('./middleware/access_scope');
      const scope = await getUserScope(userId, proj.business_id);
      if (!canSeeProject(scope, proj.id)) return null;
    }
    return 'staff';
  }
  const [pc] = await require('./services/clientAccess').liveProjectLinks({ userId, projectId });   // 보관된 고객은 빠진다(HTTP 와 같은 판정)
  return pc ? 'client' : null;
}

async function canJoinBusiness(userId, businessId) {
  const { BusinessMember, Business } = getModels();
  // ★ 삭제된 워크스페이스 room 에는 들어갈 수 없다. socket 은 HTTP 와 독립 경로라
  //   access_scope 게이트가 적용되지 않는다 — 여기서 따로 막아야 실시간 이벤트가 새지 않는다.
  const alive = await Business.findOne({ where: { id: businessId, deleted_at: null }, attributes: ['id'] });
  if (!alive) return false;
  const bm = await BusinessMember.findOne({
    where: { business_id: businessId, user_id: userId, removed_at: null },
    attributes: ['id'],
  });
  return !!bm;
}

// connection 직후 — user 의 실시간 room 자동 join (모든 역할 커버).
//   ★ 회귀 근본 차단 (사용자 호소 "소리만 나고 숫자 안 오름"):
//   unread 뱃지 hook(useUnreadTotal) 의 싱글톤 socket 이 join:business 를 emit 하지 않아
//   message:new 를 실시간으로 못 받던 회귀. client 가 join 을 '잊어버려도' 서버가 connection
//   시점에 보장 → 모든 socket(뱃지/토스터/리스트/미래코드)이 자동 수신.
//
//   범위 (역할별 프라이버시 유지):
//    (1) 멤버 워크스페이스 → business room (워크스페이스 전체 unread 실시간, canJoinBusiness 와 동일 범위)
//    (2) 비멤버(고객) 대화 → conv room 만 (남의 대화 노출 차단 — business room 에 넣지 않음)
//        → 멤버 워크스페이스의 conv 는 이미 business room 으로 커버되므로 제외(중복 전달 방지)
// ★ 소켓이 준 id 는 **정수로 못 박고 나서** 룸 이름에 쓴다.
//   `join:conversation("321:staff")` 를 그대로 이어붙이면 `conv:321:staff` — **직원 전용 룸 이름을
//   고객이 자기 손으로 만든다**. MySQL 이 '321:staff' 를 321 로 캐스팅해 참여자 검사까지 통과한다
//   (Fable 실측 2026-09-02: 그 방법으로 내부 메모가 고객 소켓에 도착했다).
//   문자열을 룸 이름에 붙이지 않는 것이 규칙이다.
const roomId = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

async function autoJoinUserBusinesses(socket) {
  if (!socket.userId) return;
  const { BusinessMember, ConversationParticipant, Conversation } = getModels();

  // (1) 멤버 워크스페이스 business room
  //   ★ 삭제된 워크스페이스·해제된 멤버십은 auto-join 대상이 아니다 (canJoinBusiness 와 같은 기준).
  const { Business } = getModels();
  const bms = await BusinessMember.findAll({
    where: { user_id: socket.userId, removed_at: null },
    attributes: ['business_id'],
    include: [{ model: Business, required: true, where: { deleted_at: null }, attributes: [] }],
  });
  const memberBizIds = new Set(bms.map((b) => b.business_id).filter(Boolean));
  for (const bid of memberBizIds) socket.join(`business:${bid}`);

  // (2) 고객(비멤버) 대화 conv room — 멤버가 아닌 워크스페이스의 대화만
  const parts = await ConversationParticipant.findAll({
    where: { user_id: socket.userId },
    attributes: ['conversation_id'],
  });
  const convIds = parts.map((p) => p.conversation_id).filter(Boolean);
  if (convIds.length) {
    const convs = await Conversation.findAll({
      where: { id: convIds },
      attributes: ['id', 'business_id'],
    });
    for (const cv of convs) {
      // 참여자 행은 고객을 보관·삭제해도 남는다 — 바로 들이지 않고 화면의 신청과 같은 판정을 거친다(2026-12-24)
      if (!memberBizIds.has(cv.business_id)) require('./services/conversationRoomJoin').requestJoin(socket, cv.id);
    }
  }
}

// 프론트 빌드 ID 캐시 — version.json 한 번 read 후 메모리. socket connection 마다 client 에 emit.
//   클라가 자기 메모리 build_id 와 비교 → 다르면 사용자에게 "업데이트 사용 가능" 배너 표시.
//   (60초 polling 은 안전망으로 5분 간격 유지)
let cachedBuildId = '';
function getBuildId() {
  if (cachedBuildId) return cachedBuildId;
  try {
    const fs = require('fs');
    const path = require('path');
    const candidates = [
      process.env.FRONTEND_BUILD_DIR && path.join(process.env.FRONTEND_BUILD_DIR, 'version.json'),
      path.resolve(__dirname, '..', 'frontend-build', 'version.json'),
      path.resolve(__dirname, '..', 'dev-frontend-build', 'version.json'),
    ].filter(Boolean);
    for (const p of candidates) {
      try {
        const j = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (j.build_id) { cachedBuildId = String(j.build_id); break; }
      } catch { /* try next */ }
    }
  } catch { /* noop */ }
  return cachedBuildId || '';
}
// build_id 변경 broadcast — deploy 직후 cache 강제 무효화 후 호출 (사용자 모두에게 1회 emit)
function invalidateBuildId() {
  cachedBuildId = '';
  const id = getBuildId();
  if (id) io.emit('server:build', { build_id: id });
}
// 외부 호출 (예: deploy hook) 가능하도록 노출
app.locals.invalidatePlanqBuildId = invalidateBuildId;

io.on('connection', (socket) => {
  // [진단 2026-06-15] 알림 미수신 회귀 — socket 연결/인증/room join 가시화
  console.log(`[socket-diag] connection id=${socket.id} userId=${socket.userId || 'NONE(인증실패)'} transport=${socket.conn?.transport?.name}`);
  // 연결 직후 — 현재 빌드 ID 알림 (클라가 자기 build 와 다르면 reload 배너)
  const id = getBuildId();
  if (id) socket.emit('server:build', { build_id: id });

  // user 별 room 자동 join — 다중 디바이스 동기화용 (핀, 알림 등 같은 user 의 모든 socket).
  // socket.userId 는 socket 인증 미들웨어가 채워 둠. 없으면 skip (인증 실패 socket).
  if (socket.userId) {
    socket.join(`user:${socket.userId}`);
    // ★ 전 워크스페이스 business room 자동 join — 숫자 뱃지(useUnreadTotal) 실시간 회귀 근본 차단.
    autoJoinUserBusinesses(socket)
      .then(() => console.log(`[socket-diag] user ${socket.userId} rooms=${JSON.stringify([...socket.rooms])}`))
      .catch((e) => console.warn('[socket] autoJoinUserBusinesses', e.message));
  }

  // 대화방 room 참가 — 소유권 재검증 필수 (인증만으로는 부족)
  //
  // 운영 #368 — `conv:<id>` 룸에는 **고객과 직원이 함께** 들어 있다. 그래서 이 룸으로 쏘는 것은
  //   전부 고객에게도 간다. 승인 전 Cue 초안처럼 "직원만 봐야 하는 것" 을 보낼 자리가 없었다
  //   (신고: "고객이 Cue 답변을 받기 전에 뭔가 떠. 내가 보내기를 눌러야 하는 상황에서").
  //   → 같은 대화의 **직원 전용 하위 룸**을 만든다. 워크스페이스 멤버일 때만 들어간다.
  //     고객은 BusinessMember 가 아니므로 구조적으로 들어올 수 없다.
  //   판정·입장은 services/conversationRoomJoin 한 곳 — 화면이 방 수백 개를 한꺼번에 신청하므로 모아서 한 번에 본다.
  socket.on('join:conversation', (raw) => {
    const conversationId = roomId(raw);
    if (conversationId) require('./services/conversationRoomJoin').requestJoin(socket, conversationId);
  });

  // 지금 보고 있는 대화방(같은 사람 다른 기기의 채팅 푸시 생략 판정 — services/presence)
  socket.on('presence:viewing', (raw) => {
    if (!socket.userId) return;
    require('./services/presence').recordViewing(socket, raw);
  });

  // «○○님이 입력 중…» — services/chatTyping 한 곳(받는 사람 = 이미 든 conv:<id> 방 · 이름은 서버가)
  socket.on('conversation:typing', (raw) => {
    const conversationId = roomId(raw);
    if (conversationId) require('./services/chatTyping').typing(socket, conversationId).catch(() => {});
  });
  socket.on('conversation:typing:stop', (raw) => {
    const conversationId = roomId(raw);
    if (conversationId) require('./services/chatTyping').stop(socket, conversationId);
  });

  socket.on('leave:conversation', (raw) => {
    const conversationId = roomId(raw);
    if (conversationId) {
      require('./services/chatTyping').stop(socket, conversationId);
      require('./services/conversationRoomJoin').cancelJoin(socket, conversationId);
      socket.leave(`conv:${conversationId}`);
      socket.leave(`conv:${conversationId}:staff`);
    }
  });

  socket.on('join:project', async (raw) => {
    const projectId = roomId(raw);
    if (!projectId) return;
    try {
      const role = await projectRoomRole(socket.userId, projectId);
      if (role === 'staff') socket.join(`project:${projectId}`);
      else if (role === 'client') socket.join(`project:${projectId}:client`);
    } catch (e) {
      console.warn('[socket] join:project check failed', e.message);
    }
  });

  socket.on('leave:project', (raw) => {
    const projectId = roomId(raw);
    if (projectId) { socket.leave(`project:${projectId}`); socket.leave(`project:${projectId}:client`); }
  });

  socket.on('join:business', async (raw) => {
    const businessId = roomId(raw);
    if (!businessId) return;
    try {
      if (await canJoinBusiness(socket.userId, businessId)) {
        socket.join(`business:${businessId}`);
      }
    } catch (e) {
      console.warn('[socket] join:business check failed', e.message);
    }
  });
  socket.on('leave:business', (raw) => {
    const businessId = roomId(raw);
    if (businessId) socket.leave(`business:${businessId}`);
  });

  // ── 문서 «누가 같이 쓰고 있나» — services/postPresence 한 곳 (2026-10-22 · docs/DOC_COEDIT_DESIGN.md)
  //   들어올 수 있는 사람·표시 이름·«치는 중» 판정은 전부 서버가 정한다. 글자 단위 동시 입력은 하지 않는다
  //   (겹치면 저장 때 409 → 화면이 고르게 한다).
  socket.on('post:presence:join', async ({ postId: rawPostId, businessId: rawBizId, editing } = {}) => {
    const postId = roomId(rawPostId);
    const businessId = roomId(rawBizId);
    if (!postId || !businessId || !socket.userId) return;
    try { await require('./services/postPresence').join(io, socket, postId, businessId, !!editing); }
    catch (e) { console.warn('[socket] post:presence:join', e.message); }
  });
  socket.on('post:presence:typing', async ({ postId: rawPostId } = {}) => {
    const postId = roomId(rawPostId);
    if (!postId) return;
    try { await require('./services/postPresence').typing(io, socket, postId); }
    catch (e) { console.warn('[socket] post:presence:typing', e.message); }
  });
  socket.on('post:presence:leave', ({ postId: rawPostId } = {}) => {
    const postId = roomId(rawPostId);
    if (postId) require('./services/postPresence').leave(io, socket, postId);
  });

  // 실시간 가드용 — socket 자신이 들어가 있는 room 목록 ack 반환 (자기 정보만, read-only).
  //   health-check 'realtime' 카테고리가 business room auto-join 회귀를 자동 검출하는 데 사용.
  //   (숫자 뱃지 실시간 회귀 영구 차단 — memory feedback_unread_badge_socket_room_join)
  socket.on('debug:rooms', (cb) => {
    if (typeof cb === 'function') cb(Array.from(socket.rooms || []));
  });

  // 끊기기 직전(방 목록이 아직 있을 때) — 치던 방에 «입력 멈춤»
  socket.on('disconnecting', () => { require('./services/chatTyping').stopAll(socket); });

  socket.on('disconnect', () => {
    // 편집 중이던 문서에서 내 표식을 걷는다 — 안 하면 나간 사람이 영영 "편집 중" 으로 남는다.
    require('./services/postPresence').leaveAll(io, socket);
    // 자동으로 모든 room에서 퇴장됨
  });
});

app.set('io', io);
// N+63 — cron 등 req.app context 없는 곳에서 notify() 의 inbox socket emit 위해 global ref.
global.__planqIo = io;

// Stripe webhook — ⚠️ express.json() 前에 마운트해야 함. 서명 검증에 raw body(Buffer) 필요.
//   json 파서가 먼저 삼키면 req.body 가 객체가 되어 constructEvent 서명 검증 실패. (마운트 순서 = Fable 게이트)
//   이 경로만 raw, 나머지 라우트는 아래 express.json 그대로. 분리: SAAS_BILLING_VS_QBILL_SEPARATION.md (payments 만)
// 워크스페이스별(Q Bill) webhook 먼저 — 더 구체적 경로. business webhook secret 으로 서명검증.
app.use('/api/stripe/webhook/ws/:businessId', express.raw({ type: 'application/json' }), require('./routes/stripeWorkspaceWebhook'));
app.use('/api/stripe/webhook', express.raw({ type: 'application/json' }), require('./routes/stripeWebhook'));

// 응답 압축 — ★ 이게 없어서 API 가 **압축 없이** 나가고 있었다.
//   nginx 는 `gzip on` 이지만 `gzip_types`(기본 text/html 뿐)와 `gzip_proxied` 가 주석 처리돼 있어
//   프록시된 JSON 이 하나도 압축되지 않았다. 메일 상세는 스레드당 최대 2MB(운영 실측, 단일 메시지
//   최대 8MB)라 그대로 회선을 탔고, 그것이 "리스트 클릭하면 상세가 느려 터진다" 의 실체였다.
//   여기(앱)에서 처리하면 nginx 설정·sudo 없이 dev·운영이 같이 고쳐지고 배포 파이프라인에 실린다.
//   Stripe webhook 은 위에서 raw 로 이미 처리돼 이 미들웨어를 지나지 않는다(서명 검증 무영향).
app.use(compression({
  // 작은 응답은 압축 비용이 이득보다 크다. 1KB 미만은 그대로 보낸다.
  threshold: 1024,
  // 클라이언트가 명시적으로 원치 않으면(x-no-compression) 건너뛴다 — 디버깅용 탈출구.
  //   흘려 보내는 응답(text/event-stream — Cue 답)은 압축하지 않는다 — 압축은 조각을 모아 보내 첫 글자가 늦어진다.
  filter: (req, res) => (req.headers['x-no-compression'] || /event-stream/i.test(String(res.getHeader('Content-Type') || ''))
    ? false : compression.filter(req, res)),
}));

// Body parser + Cookie parser — rate limiter skip 함수가 req.body 에 접근하므로 security 보다 먼저 파싱되어야 함
// 느린 요청만 로그에 남긴다(경로는 id 를 접고, 본문·쿼리·토큰 없음) — 실사용 속도 점검용. middleware/requestTiming.js
app.use(require('./middleware/requestTiming'));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
// AI 호출 «누구 몫» 문맥 — 실비 장부(ai_usage_daily)가 호출 순간 req.user·req.businessId 를 읽는다(services/aiUsageContext). 판정 로직 무변경.
app.use(require('./services/aiUsageContext').aiUsageContextMiddleware);
app.use(cookieParser());

// 모든 요청에 request_id 부여 — 사용자 신고 → 로그 매칭. response 에 X-Request-Id 헤더.
app.use(requestIdMiddleware);

// 실패 응답 문구 언어 (2026-12-08) — 영어 사용자에게 서버의 한국어 실패 문구를 영어로. message 한 칸만 바꾼다(middleware/errorLocale.js).
app.use(require('./middleware/errorLocale').errorLocaleMiddleware);

// 점검 모드 (2026-05-05) — platform_settings.maintenance_mode=true 면 platform_admin 외 503
const { maintenanceMiddleware } = require('./middleware/maintenance');
app.use(maintenanceMiddleware);

// SEO / SNS 공유 봇 OG meta 동적 응답 (사이클 N+23). UA 가 share bot 이면 페이지별 OG 채운 HTML
// 반환. 일반 사용자는 그냥 통과 → SPA index.html. nginx 가 정적 응답하기 전 backend 가 가로챔.
const { ogMetaMiddleware } = require('./middleware/ogMeta');
app.use(ogMetaMiddleware);

// Security
setupSecurity(app);

// 빌드 버전 — 프론트가 5분 polling 으로 새 빌드 감지 시 silent reload (캐시 자동 갱신)
// 운영 (/opt/planq/frontend-build/index.html) 또는 dev (/opt/planq/dev-frontend-build/index.html) mtime epoch
app.get('/api/build-version', (req, res) => {
  const fs = require('fs');
  const path = require('path');
  const candidates = [
    process.env.FRONTEND_INDEX_HTML,
    path.resolve(__dirname, '..', 'frontend-build', 'index.html'),
    path.resolve(__dirname, '..', 'dev-frontend-build', 'index.html'),
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      const st = fs.statSync(p);
      return res.json({ success: true, data: { version: String(Math.floor(st.mtimeMs)) } });
    } catch { /* try next */ }
  }
  return res.json({ success: true, data: { version: '0' } });
});

// Health check — DB pool / q-note / Deepgram 키 만료 잔여일 같이 노출 (운영 모니터링 endpoint)
app.get('/api/health', async (req, res) => {
  const out = { status: 'ok', service: 'planq', timestamp: new Date().toISOString() };
  // 바깥(nginx 경유)에는 살아 있다는 것만 — 환경·연동 설정·AI 사용량은 같은 서버의 점검 스크립트에만(2026-10-09 보안점검).
  if (!require('./utils/internalAuth').isLoopback(req)) return res.json(out);
  // DB pool 사용률 (best-effort)
  try {
    const { sequelize } = require('./config/database');
    const pool = sequelize.connectionManager?.pool;
    if (pool) {
      out.db_pool = {
        size: pool.size,
        used: pool.using ?? pool._using ?? null,
        available: pool.available,
        pending: pool.pending,
      };
    }
  } catch { /* best-effort */ }
  // 환경 시그널 (운영 진단 시 빠른 확인)
  out.env = {
    node_env: process.env.NODE_ENV || 'development',
    deepgram_configured: !!process.env.DEEPGRAM_API_KEY,
    openai_configured: !!process.env.OPENAI_API_KEY,
    smtp_configured: !!process.env.SMTP_HOST,
    vapid_configured: !!process.env.VAPID_PUBLIC_KEY,
  };
  // LLM 게이트웨이 관측 — 여태 "한 달에 LLM 을 몇 번 불렀고 몇 번 실패했는지" 아무도 몰랐다.
  //   프로세스 재시작 시 0 으로 리셋되는 in-memory 카운터 (신규 테이블 없음 — Fable D-1).
  try {
    const { getStats } = require('./services/llm');
    const s = getStats();
    out.llm = {
      enabled: s.enabled,
      calls: s.calls, ok: s.ok, failed: s.failed, fallback: s.fallback, retries: s.retries,
      fail_rate: s.fail_rate, avg_ms: s.avg_ms,
      input_tokens: s.input_tokens, output_tokens: s.output_tokens,
      by_purpose: s.by_purpose,
      last_error: s.last_error,
    };
  } catch { /* best-effort */ }
  res.json(out);
});

// Load models (initializes associations)
require('./models');

// Routes
app.use('/api/auth', require('./routes/auth'));
// 한 기기 여러 계정 — 목록·전환·추가 의도 (docs/MULTI_ACCOUNT_DESIGN.md · 쿠키 path /api/auth 안)
app.use('/api/auth', require('./routes/auth_accounts'));
// 내 계정 > 보안 — 본인 확인·기기·비밀번호 바꾸기·보안 메일 링크(docs/ACCOUNT_SECURITY_DESIGN.md)
app.use('/api/auth', require('./routes/account_security'));
// 두 번째 확인·계정 되찾기(로그인 전) + 패스키·인증 앱·복구 코드·예비 이메일(로그인 뒤)
app.use('/api/auth', require('./routes/second_factor'));
app.use('/api/auth', require('./routes/account_second_factor'));
// 이메일 6자리 코드 로그인(2026-12-16 · docs/EMAIL_CODE_LOGIN_DESIGN.md) — 한도는 middleware/security.js
app.use('/api/auth', require('./routes/auth_login_code'));
// dev-login(상황판 «시험 계정으로 열기») — 개발서버에서만 마운트. 꺼지면 라우트가 없다(404). 계약 ~/dev-server/kit/DEV-LOGIN.md
if (require('./services/devLogin/verify').devLoginEnabled()) {
  app.use('/api/auth', require('./routes/auth_dev_login'));
  console.log('[dev-login] route /api/auth/dev-login registered (development)');
}
app.use('/api/app-download', require('./routes/app_download')); // 공개 — 모바일 앱 다운로드 링크
app.use('/api/platform', require('./routes/platform_public')); // 공개 — 랜딩 푸터 사업자 정보 (전자상거래법 표시의무)
// 급여·계약 관리 (docs/PAYROLL_DESIGN.md) — 워크스페이스 기능 «급여» 가 꺼져 있으면 전 라우트 404
app.use('/api/payroll', require('./routes/payroll'));
app.use('/api/payroll', require('./routes/payroll_items'));   // 항목·프리셋 — 경로가 겹치지 않는다(items·item-presets)
app.use('/api/payroll', require('./routes/payroll_runs'));    // 회차·칸·사람줄·대장·확정
app.use('/api/payroll', require('./routes/payroll_me'));      // 본인 명세서·계약(관리자 술어 없음 — 자기 것만)
// 근태 «마지막 활동» — 사람이 직접 한 쓰기 목록만, 성공했을 때만(middleware/attendanceTouch). 라우터들보다 앞.
app.use(require('./middleware/attendanceTouch').attendanceTouch);
// 파일 집계(all-files · :id/files) — projects.js 에서 옮김(2026-11-25), 같은 접두 projects 바로 앞
app.use('/api/projects', require('./routes/workspace_files'));
app.use('/api/projects', require('./routes/project_files'));
app.use('/api/projects', require('./routes/project_client_chat'));   // 고객이 들어갈 채팅방 고르기(2026-12-14) — 꼬리 /:id/customer-rooms · /:id/clients/:pcId/chat-room
app.use('/api/projects', require('./routes/projects'));
// (2026-10-08 0-J) routes/project_process.js(공정 표 — status-options·process-columns·process-parts) 삭제:
//   화면(ProcessPartsTab)이 어디서도 import 되지 않아 호출처 0. 표는 Q 레코드로 이관됨(migrate-process-to-records).
// 일정 일괄 수정 — `/:id/schedule/*`. projects.js 의 `/:id` 핸들러보다 **경로가 깊어** 가려지지 않는다
//   (Express 는 세그먼트 단위로 맞춘다). 순서를 바꿀 일이 생기면 router.stack 덤프로 확인할 것.
app.use('/api/projects', require('./routes/schedule_edit'));
app.use('/api/projects', require('./routes/project_guest_link_mail'));   // 프로젝트 링크 메일로 보내기(2026-11-19) — 꼬리 /:id/guest-links/:linkId/email 은 이 파일만 받는다
// 프로젝트 연결(문서·파일을 다른 프로젝트에도) — `/projects/:id/refs…` · `/project-refs/:type/:id` (docs/PROJECT_REFS_DESIGN.md)
app.use('/api', require('./routes/project_refs'));
// 자동 히스토리 «설명 줄» 고치기 — `/history-overrides/:source_table/:source_id` (docs/HISTORY_OVERRIDE_DESIGN.md)
app.use('/api/history-overrides', require('./routes/history_overrides'));
app.use('/api/users', require('./routes/users'));
app.use('/api/users', require('./routes/account_deletion'));
app.use('/api/users', require('./routes/workspace_deletion').restoreRouter);   // 지운 워크스페이스 되살리기 — /me/deleted-workspaces
// ★ customer_entry 를 businesses.js **앞**에 마운트한다 — `/:businessId/customer-entry` 처럼
//   고유한 꼬리 경로만 들었다(client_links.js + clients.js 와 같은 패턴, CLAUDE.md 라우트 순서 절).
//   businesses.js 에 `/:businessId/:xxx` 2-세그먼트 와일드카드가 없음을 실측으로 확인했다.
app.use('/api/businesses', require('./routes/customer_entry'));
// 공개 페이지 P3 — 워크스페이스 «공개» 설정(꼬리 경로 /public-page* 만, businesses.js 앞) · docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md
app.use('/api/businesses', require('./routes/public_page_owner'));
// 공개 회사 페이지·회사 찾기 — **무인증** 표면(파일을 나눠 둔다)
app.use('/api/public', require('./routes/public_workspace'));
// #424 휴일·근무일 — `/:businessId/holiday…` 꼬리 경로만 둔다(위와 같은 패턴).
app.use('/api/businesses', require('./routes/business_holidays'));
// 휴가 종류 설정 — `/:businessId/leave-types…` 꼬리 경로만(docs/LEAVE_TYPES_DESIGN.md).
app.use('/api/businesses', require('./routes/business_leave_types'));
app.use('/api/businesses', require('./routes/business_calendar_categories'));   // 일정 분류(2026-11-27)
app.use('/api/businesses', require('./routes/nav_prefs'));   // 사이드바 «메뉴 편집» (2026-10-16) — businesses.js 보다 앞
app.use('/api/businesses', require('./routes/table_prefs')); // 표 열 설정 계정별 (2026-10-27) — businesses.js 보다 앞
app.use('/api/businesses', require('./routes/brands').businessBrands);   // 브랜드 목록·관리 (2026-10-22, docs/NAME_CARD_V2_DESIGN.md) — «/:businessId/brands…» 꼬리만, businesses.js 보다 앞
app.use('/api/businesses', require('./routes/member_cards'));
app.use('/api/businesses', require('./routes/profile_cards'));   // 채팅 고객·멤버 정보 카드 (2026-11-25, docs/CHAT_PROFILE_CARDS_DESIGN.md) — 꼬리 경로만, businesses.js 보다 앞
app.use('/api/businesses', require('./routes/invoice_chat'));   // 청구서 → 고객 방 올리기 · 팀 방 참고 카드 (2026-12-01) — 꼬리 경로만, businesses.js 보다 앞
app.use('/api/businesses', require('./routes/member_overview'));   // 멤버 상세의 연결 프로젝트·업무·히스토리 (2026-10-22) — «/:businessId/members/:userId/overview» 꼬리만, businesses.js 보다 앞   // 동료의 기본 명함 보기 (2026-10-22) — «/:businessId/members/:userId/card…» 꼬리만, businesses.js 보다 앞
app.use('/api/businesses', require('./routes/member_handover'));   // 퇴사 인수인계 (2026-10-22, docs/ORG_STAGE0_DESIGN.md) — «/:businessId/members/:memberId/handover»·«/members-departed» 꼬리만, businesses.js 보다 앞
app.use('/api/businesses', require('./routes/member_permissions'));   // 멤버 메뉴 권한·역할·멤버 기본 권한 (2026-10-23 businesses.js 에서 옮김) — 꼬리 경로만, businesses.js 보다 앞
app.use('/api/businesses', require('./routes/join_admin'));   // 참여 신청 승인·참여 설정 (docs/SIGNUP_START_JOIN_DESIGN.md) — 꼬리 경로만, businesses.js 보다 앞
app.use('/api/businesses', require('./routes/approvers'));   // 결재자 지정(docs/APPROVERS_DESIGN.md) — 꼬리 경로만, businesses.js 보다 앞
app.use('/api/me/brands', require('./routes/brands').myBrands);            // 개인 브랜드(내 명함용, 본인 것만)
app.use('/api/businesses', require('./routes/workspace_deletion').deleteRouter);   // 워크스페이스 삭제 (2026-10-29) — «/:id/delete»·«/:id/deletion-preflight» 꼬리만, businesses.js 보다 앞
app.use('/api/businesses', require('./routes/setup_draft'));   // 세팅 초안 (2026-12-21, docs/WORKSPACE_SETUP_DRAFT_DESIGN.md) — «/:businessId/setup…» 꼬리만, businesses.js 보다 앞
app.use('/api/businesses', require('./routes/first_request'));   // 첫날 3단계 상태 (2026-12-29, docs/FIRST_DAY_DESIGN.md) — «/:businessId/first-request» 꼬리만, businesses.js 보다 앞
app.use('/api/businesses', require('./routes/cue_settings'));   // Cue 설정·«Cue 가 알아서 하는 일» (2026-12-25 businesses.js 에서 옮김) — «/:businessId/cue…» 꼬리만, businesses.js 보다 앞
app.use('/api/businesses', require('./routes/businesses'));
// KNOWLEDGE_LOOP 축1 — Cue 워크스페이스 지식 카드
app.use('/api/businesses', require('./routes/cue_knowledge'));
// Q Mail (Phase 9 — M1)
app.use('/api/businesses', require('./routes/email_account_notify'));   // 내 메일 알림 주소별 — email_accounts 보다 앞
app.use('/api/businesses', require('./routes/email_account_viewers'));   // 공용 메일함 «볼 수 있는 사람» — /:id/viewers 꼬리만 (2026-12-19)
app.use('/api/businesses', require('./routes/mail_blocks'));   // 메일 서버 막힘 안내 — /email-accounts/blocks (2027-01-02)
app.use('/api/businesses', require('./routes/email_accounts'));
// N+75-D — Q Mail M2 인박스 read-only API (email_threads list/detail/mark-read/mark-spam)
app.use('/api/businesses', require('./routes/email_threads'));
app.use('/api/businesses', require('./routes/email_drafts'));   // 임시저장 — 답장(스레드당 하나)·새 메일(여러 개)
app.use('/api/businesses', require('./routes/mail_rules'));   // 메일 발신자 분류 규칙(학습형)
app.use('/api/businesses', require('./routes/mail_criteria'));   // 메일 분류 기준 공개·끄기 (2026-10-15)
app.use('/api/businesses/:businessId/email-addresses', require('./routes/email_addresses'));   // #261 주소 기준 보기
app.use('/api/businesses', require('./routes/mail_aliases'));  // 발신 별칭 (Send-as)
app.use('/api/businesses', require('./routes/email_auth_diag'));  // 발신 도메인 인증 진단 (SPF/DKIM/DMARC)
app.use('/api/voice', require('./routes/voice'));              // 말로 추가 (음성 → 의도 → 미리보기)
// N+88 — Q Note ↔ Q Task 브릿지 (cross-DB 업무 추출/등록)
app.use('/api/businesses', require('./routes/qnote_bridge'));
// OAuth 로그인 (Google / Microsoft)
app.use('/api/auth', require('./routes/auth_oauth'));
// 외부 연동 Phase 1 — 통합 (workspace + user scope)
app.use('/api', require('./routes/oauth_popup'));            // OAuth 마지막 화면 스크립트(같은 출처 — CSP 가 인라인을 막는다)
app.use('/api', require('./routes/external_connections'));
app.use('/api', require('./routes/personal_calendar'));  // 개인 Google 캘린더 overlay·수정 (분리)
app.use('/api/places', require('./routes/places'));   // 일정 «위치» 칸 장소 자동완성 프록시(카카오 로컬 · 2026-10-29 Fable 설계) — 고유 접두어
app.use('/api/notifications/work-hours', require('./routes/notification_work_hours'));   // 근무 시간 맞춤 알림(2026-12-11) — /api/notifications 보다 앞
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/messenger', require('./routes/messenger'));   // 메신저 업무 알림 번호 연결(docs/messenger-integration/STEP1_OUTBOUND_NOTIFY_DESIGN.md)
app.use('/api/feedback', require('./routes/feedback'));
app.use('/api/cue', require('./routes/cue'));
// Cue·도움말 대화 기록(본인만 · GET/DELETE threads · PATCH turns · 카드 넘김) — /api/cue 의 기존 경로와 겹치지 않는 고유 꼬리(docs/CUE_HISTORY_SYNC_DESIGN.md)
app.use('/api/cue', require('./routes/cue_history'));
app.use('/api/wiki', require('./routes/wiki'));
app.use('/api/admin/wiki', require('./routes/admin_wiki'));
// Cue 질문 분석(Fable 판정 B5) — 플랫폼 관리자 전용 · user/business id 없는 원장
app.use('/api/admin/cue-questions', require('./routes/cue_question_admin'));
// KNOWLEDGE_LOOP 축3 — 랜딩 블로그 (Q위키 발행분 public 조회)
app.use('/api/blog', require('./routes/blog'));
// 랜딩 방문 집계(쿠키 없음 · 숫자만) — POST 는 공개(요청 수 제한), /admin 은 플랫폼 관리자
app.use('/api/landing-visits', require('./routes/landing_visits'));
// #194 제품 공지/체인지로그 — 인앱 "새 소식" 패널 (updates 발행분 + 미읽음 워터마크)
app.use('/api/whats-new', require('./routes/whats_new'));
app.use('/api/org', require('./routes/org'));
// 인사이트 글별 링크 미리보기 이미지(무인증, `/:slug/og.jpg` 꼬리 하나) — 로그인 Cue 카드 라우터보다 앞(2026-10-22 SNS 단계 1)
app.use('/api/insights', require('./routes/insight_og'));
app.use('/api/public/marketing-videos', require('./routes/public_marketing_videos'));   // 공개 영상 무인증 읽기(§10) — 인증 라우터보다 앞
// SNS 발송 단계 2 (2026-12-06 · docs/SNS_PUBLISH_DESIGN.md §4·§5 · DEMO_VIDEO_DESIGN §21.8 차단 3) — 새 접두어 둘, 인증 라우터보다 앞.
//   공개 미디어 주소(무인증 · 추측 불가 토큰 · SOCIAL_PUBLISH_ENABLED 없으면 404) · 계정 연결 OAuth(시작=platform_admin · 콜백=state 1회 소비만)
app.use('/api/social-media', require('./routes/social_media'));
app.use('/api/social-oauth', require('./routes/social_oauth'));
// 시연 영상 작업자 API — dev 작업자 전용 문(§20.4). .env VIDEO_WORKER_TOKEN_SHA256 이 있을 때만 마운트(없으면 표면 없음 = 404).
//   인증은 라우터 첫 줄 workerAuth(토큰 해시 + IP 허용 목록) — 사용자 토큰을 쓰지 않는다.
if (require('./utils/workerAuth').configured()) app.use('/api/video-worker', require('./routes/video_worker'));
// 개발 서버가 보내는 AI 비용 합계 — .env AI_USAGE_INGEST_TOKEN_SHA256 이 있을 때만 마운트(없으면 404). 인증은 라우터 첫 줄(전용 토큰 해시 + 허용 IP).
if (require('./utils/workerAuth').configured('AI_USAGE_INGEST')) app.use('/api/ai-usage-ingest', require('./routes/ai_usage_ingest'));
// 공유 파일 링크 미리보기 이미지(무인증, `/files/:token/og.jpg` 하나) — 새 접두어라 다른 라우터와 안 겹친다(2026-10-30)
app.use('/api/share-og', require('./routes/share_og'));
app.use('/api/insights', require('./routes/insights'));
app.use('/api/activity', require('./routes/activity'));
app.use('/api/stats', require('./routes/stats'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/push', require('./routes/push'));
// 렌더 크래시 자동 보고 — 사용자가 신고를 안 해도 우리가 먼저 안다(routes/client_errors 주석 참조).
app.use('/api/client-errors', require('./routes/client_errors'));
// 앱 알림 탭 → «연결 안 됨» 추적 — 다음 문서가 «눌렀는데 못 간» 탭을 보고한다(routes/app_diag 주석 참조).
app.use('/api/app-diag', require('./routes/app_diag'));
app.use('/api/focus', require('./routes/focus'));
app.use('/api/attendance', require('./routes/attendance'));   // #208 출퇴근
app.use('/api/attendance', require('./routes/attendance_fix'));   // 본인 수정 요청·승인·출근 묻기 답 (docs/ATTENDANCE_CHECKIN_PROMPT_DESIGN.md) — attendance.js 뒤
app.use('/api/attendance', require('./routes/attendance_schedule'));   // 고정 근무 일정·지각 판정·사유/인정 (docs/ATTENDANCE_FIXED_SCHEDULE_DESIGN.md) — attendance_fix 뒤
app.use('/api/attendance', require('./routes/attendance_office'));   // 사무실 네트워크(와이파이) 확인 — docs/ATTENDANCE_OFFICE_NETWORK_DESIGN.md
app.use('/api/leave', require('./routes/leave'));               // #208 휴가
// ★ /api/tasks 체인 최상단 — 리터럴 `/priority/*` 가 뒤쪽 라우터의 파라미터 패턴에 먹히지 않게.
//   (현재는 세그먼트 수가 달라 충돌 없지만, 미래 라우트 추가에 대한 방어선을 위치로 못박는다)
app.use('/api/task-candidates', require('./routes/task_candidates_merge'));
app.use('/api/task-candidates', require('./routes/task_candidates_triage'));   // 2-C 통합 목록·처리(GET / · /:id/register|reject|merge-into) — merge-register 와 겹치지 않는 꼬리   // 후보 여러 개 → 업무 하나 (docs/TASK_CANDIDATE_MERGE_DESIGN.md) — 고유 접두어라 순서 영향 없음
app.use('/api/tasks', require('./routes/task_priority'));
app.use('/api/tasks', require('./routes/task_order'));   // 내 순서 — 리터럴 /my-order 가 /:id 보다 먼저
app.use('/api/tasks', require('./routes/task_tags'));
app.use('/api/tasks', require('./routes/task_output_kinds'));   // 업무 «산출물» (docs/TASK_DELIVERABLES_DESIGN.md) — /:id 보다 앞
app.use('/api/tasks', require('./routes/task_estimations'));
app.use('/api/task-templates', require('./routes/task_templates'));
// 역할 사전(프로젝트 멤버 역할 · 멤버 기본 역할 공통) — docs/MEMBER_ROLES_DESIGN.md
app.use('/api/member-roles', require('./routes/member_roles'));
// ★ client_links 를 **먼저** 마운트한다 — `/:businessId/:clientId/qnotes` 같은 꼬리 경로가
//   clients.js 의 `/:businessId/:id` 에 먼저 잡히면 안 된다(Express 는 순서대로 판정한다).
app.use('/api/clients', require('./routes/client_links'));
// 문서↔고객 이름표(`…/:clientId/posts`) · 연결 제안 — docs/LINK_SUGGEST_DESIGN.md
app.use('/api/clients', require('./routes/link_suggest').posts);
app.use('/api/link-suggest', require('./routes/link_suggest').suggest);
// 초대·재발송·직접 관리 등록 — 고유 꼬리 경로만 든다(clients.js 와 겹치지 않음)
app.use('/api/clients', require('./routes/client_invites'));
app.use('/api/clients', require('./routes/clients'));
// Q sale — 영업 뷰(같은 clients). docs/Q_SALE_DESIGN.md
//   한 접두어를 세 파일이 나눠 맡는다(라우트 파일 500줄 기준). 권한 체인은 services/saleCommon 한 벌.
app.use('/api/sale', require('./routes/sale'));
app.use('/api/sale', require('./routes/sale_interactions'));
app.use('/api/sale', require('./routes/sale_save'));
app.use('/api/sale', require('./routes/sale_summary'));
// 고객 담당자 · 받은 명함 → 고객 (docs/NAME_CARD_V3_STRATEGY.md 9절)
app.use('/api/sale', require('./routes/sale_contacts'));
// 공개 페이지·창구 문의 폼의 «신규 문의» (2026-11-20) — `/:businessId/inquiries*` 꼬리만 가진다(다른 sale 라우터와 겹치지 않음)
app.use('/api/sale', require('./routes/sale_inquiries'));
// 고객 업무 흐름 «지금 여기 · 다음 할 일» (2026-12-07 · docs/CUSTOMER_FLOW_CONNECT_DESIGN.md) — 읽기 전용, 자기 접두어
app.use('/api/work-flow', require('./routes/work_flow'));
app.use('/api/invites', require('./routes/invites'));
app.use('/api/me/invites', require('./routes/me_invites'));   // 나에게 온 초대 — «시작하기»(/welcome), 이메일 인증 뒤에만
app.use('/api/me/dismissals', require('./routes/me_dismissals'));   // 권유 카드 닫기 — 계정 단위(docs/NOTICE_FATIGUE_DESIGN.md §2.4)
app.use('/api/join', require('./routes/join'));   // 워크스페이스 참여 신청(신청자 쪽) — 로그인+이메일 인증, 이름 검색 없음
app.use('/api/conversations', require('./routes/conversations'));
app.use('/api/message-attachments', require('./routes/message_attachments'));
app.use('/api/messages', require('./routes/message_reactions'));   // #138 이모지 리액션
// 업무 «결과물 액션»(docs/TASK_ACTIONS_DESIGN.md) — /:id/actions 는 tasks.js **앞**(마운트 순서가 계약)
app.use('/api/tasks', require('./routes/task_action_items'));
app.use('/api/tasks', require('./routes/task_baton'));   // 이어지는 업무(바통) /:id/baton* — 고유 꼬리, routes/tasks.js 앞 (docs/TASK_BATON_DESIGN.md)
app.use('/api/task-actions', require('./routes/task_action_items').handoffRouter);
app.use('/api/tasks', require('./routes/task_delegate'));   // 이메일로 맡기기 /:id/delegate — 고유 꼬리 (2026-12-30)
app.use('/api/tasks', require('./routes/task_source'));   // 받은 원문 지우기 /:id/source — 고유 꼬리
app.use('/api/tasks', require('./routes/tasks'));
app.use('/api/tasks', require('./routes/task_workflow'));
app.use('/api/tasks', require('./routes/task_deliverables'));   // 결과물 회차 /:id/deliverable-versions* — 고유 꼬리 경로라 순서 영향 없음
app.use('/api/tasks', require('./routes/task_attachments'));
app.use('/api/tasks', require('./routes/task_attachments_public'));   // 공개 이미지 서빙 — 위와 같은 순서(옮긴 것)
// #259 무로그인 게스트 링크 — **인증 없는 공개 라우트**. 공개 라우트끼리 모아 둔다
//   (인증 라우트 사이에 흩어지면 다음 사람이 이게 공개인 줄 모른다).
app.use('/api/guest', require('./routes/guest'));
app.use('/api/survey', require('./routes/survey_public'));   // #460 설문 무인증 표면 — 질문지 읽기·응답 쓰기만(응답 읽기 경로 없음)
app.use('/api/name-cards/public', require('./routes/name_cards_public'));   // 내 명함 무인증 표면 — 읽기·사진·vcf 만 (2026-10-17). 인증 라우터보다 앞
app.use('/api/name-cards', require('./routes/name_cards'));                  // 내 명함·받은 명함(인증, 본인 것만)
app.use('/api/surveys', require('./routes/survey_manage'));   // 설문 v2 «발행» 관리(인증) — 회차·보내기·다시 보내기·회수·미리보기. 무인증 /api/survey 와 다른 접두어
app.use('/api/notice-optout', require('./routes/client_notice_public'));   // 안내 메일 «더 받지 않기» 무인증 표면 — GET 은 아무것도 안 바꾼다
app.use('/api/client-notices', require('./routes/client_notices'));   // 고객 안내 메일(인증, 대표·관리자) — docs/CLIENT_NOTICE_MAIL_DESIGN.md
// 게스트 링크 **관리** (멤버용, 인증 필수) — 공개 표면과 파일을 나눠 둔다.
app.use('/api/conversations', require('./routes/guest_admin'));
// Q talk 문의 응대 상태·담당자 바꾸기(직원만, PUT …/:businessId/:id/care) — docs/QTALK_CARE_DESIGN.md
app.use('/api/conversations', require('./routes/conversation_care'));
// 대화방별 Cue 답변 방식·끄기(GET/PUT …/:businessId/:id/cue · POST …/cue/pause|resume, 직원만) — 고유 꼬리 경로. services/cueReplyMode
app.use('/api/conversations', require('./routes/conversation_cue'));
// Q talk 메시지 전달(POST …/:businessId/:id/forward, 멤버 이상) — 고유 꼬리 경로라 순서 영향 없음. docs/QTALK_FORWARD_DESIGN.md
app.use('/api/conversations', require('./routes/conversation_forward'));
// 채팅 메시지 첨부 하나씩·한꺼번에 빼기(DELETE …/:businessId/:id/messages/:msgId/attachments) — 고유 꼬리 경로라 순서 영향 없음(2026-12-14)
app.use('/api/conversations', require('./routes/conversation_attachments'));
// 워크스페이스 «전체» 대화방·공지(멤버 전용, 2026-11-16 Fable 설계 B) — 고유 접두어라 순서 영향 없음. services/team_channel.js
app.use('/api/team-channel', require('./routes/team_channel'));
// ★ 동기화 조치 라우트를 **먼저** 마운트한다 — calendar.js 에 `/:id/share` 같은 와일드카드 형태가
//   있어 뒤에 붙이면 경로가 그쪽에 먹힐 위험이 있다(라우트 순서 함정).
app.use('/api/calendar', require('./routes/calendar_sync'));
// 상담 예약 팀 동작(창구 P2) — `/booking/:biz/:id/*` 만. calendar.js 와일드카드보다 먼저.
app.use('/api/calendar', require('./routes/booking_admin'));
// 미팅자료(#411) — `/by-business/:biz/:id/attachments`·`/notify-materials` 꼬리만. calendar.js 와 겹치는 경로 없음.
app.use('/api/calendar', require('./routes/calendar_materials'));
// 일정 Meet 링크 초안·고객 초대 미리보기 — `/invite/:biz/*` 만(calendar.js 와 겹치는 경로 없음 · 2026-12-14)
app.use('/api/calendar', require('./routes/calendar_invite'));
app.use('/api/calendar', require('./routes/calendar'));
// 통합 공유 시스템 alias — ShareModal 의 /api/calendar-events/:id/share 매칭
app.use('/api/calendar-events', require('./routes/calendar'));
app.use('/api/dashboard', require('./routes/dashboard'));
// P3 로그인 고객 홈(/home) — 창구와 같은 자료·같은 예약 함수, 신원만 계정 고객(routes/client_home.js)
app.use('/api/client-home', require('./routes/client_home'));
// 오늘의 업무 리뷰(Context Center) — dashboard.js 가 이미 1,000줄대라 별도 파일로 둔다(god-file 래칫).
//   같은 마운트 경로를 공유하므로 경로는 /api/dashboard/today-review 그대로다.
app.use('/api/dashboard', require('./routes/today_review'));
// 아이폰 위젯(2026-12-08 · docs/IOS_WIDGET_DESIGN.md) — 열쇠 발급·회수(JWT) + 오늘 요약(위젯 열쇠 planq_wgt_ 전용). 고유 접두어라 순서 무관.
app.use('/api/widget', require('./routes/widget'));
// ★ 휴지통이 **먼저**다. `/api/files/:businessId/trash` 는 files.js 의 `/:businessId/:id` 계열과
//   같은 모양이라, 순서가 뒤바뀌면 'trash' 가 파일 id 로 해석돼 404 가 난다(라우트 순서 함정).
app.use('/api/files', require('./routes/file_trash'));
// 문서·정보 휴지통 (Irene 2026-08-31) — 파일 휴지통과 같은 계약
app.use('/api/content-trash', require('./routes/content_trash'));
// 파일 «연결된 곳» 읽기(2026-11-25) — files.js 가 2천 줄이라 따로 둔다(god-file 래칫)
app.use('/api/files', require('./routes/file_usage'));
// 오래된 파일 한 번에 정리(2026-12-15) — cleanup-preview·cleanup 이 files.js 의 /:businessId/:id 에 먹히지 않게 앞에 둔다
app.use('/api/files', require('./routes/file_cleanup'));
// 대화 내보내기 파일 → 업무 후보(2026-12-17) — /:businessId/:id/chat-* 가 files.js 에 먹히지 않게 앞에
app.use('/api/files', require('./routes/file_chat_extract'));
// 열람 요청 · 잠금 줄 · «검색에서 숨김» (2026-11-25 · docs/FILE_SEARCH_DISCOVERY_DESIGN.md)
app.use('/api/access-requests', require('./routes/access_requests'));
app.use('/api/files', require('./routes/files'));
app.use('/api/export', require('./routes/export'));
// 폴더 공유 링크(#469) — 공개 무인증 경로를 품으므로 file_folders 보다 **앞**에(순서가 계약).
app.use('/api/folders', require('./routes/folder_share'));
app.use('/api/folders', require('./routes/file_folders'));
app.use('/api/cloud', require('./routes/cloud'));
app.use('/api/plan', require('./routes/plan'));
app.use('/api/plan', require('./routes/plan_limit_approval'));   // AI 한도 승인·승인 요청(꼬리 경로 /limit-approval)
app.use('/api/plan', require('./routes/plan_member_usage'));   // 멤버별 AI 사용량(꼬리 경로 /usage/members)
app.use('/api/plan', require('./routes/plan_refund'));   // 체험 중 결제 환불 요청 — 꼬리 경로가 plan.js 와 겹치지 않는다
app.use('/api/plan', require('./routes/plan_referral'));   // 리퍼럴 — 내 추천 링크·현황(꼬리 경로 /referral)
app.use('/api/plan', require('./routes/plan_survey'));   // 가입 설문 + 첫 결제 할인(꼬리 경로 /signup-survey)
app.use('/api/admin', require('./routes/admin'));
// 외부 API 선불 크레딧 — 같은 /api/admin 아래. admin.js god-file 분리본.
app.use('/api/admin', require('./routes/admin_credits'));
// 워크스페이스 «여정»(단계·개인 설정·앱·시간줄·막힘 신호) — 같은 /api/admin 아래. 라우터 자체가 platform_admin 으로 닫혀 있다.
app.use('/api/admin', require('./routes/admin_journey'));
// 신규 고객 팔로업(가입 N일·체험 중 목록 + 도울 일 + 초안) — 같은 /api/admin 아래, platform_admin 으로 닫혀 있다.
app.use('/api/admin', require('./routes/admin_followup'));
// 공개 페이지 심사(승인·돌려보내기·내리기·전체 끄기) — 플랫폼 관리자
app.use('/api/admin', require('./routes/admin_public_pages'));
// PlanQ 안내방 — 관리자 받은편지함(/api/admin/support/*, platform_admin 전용) · 워크스페이스 쪽(/api/support-room, 사람 멤버만).
app.use('/api/admin', require('./routes/admin_support'));
app.use('/api/support-room', require('./routes/support_room'));
// 사용 통계 접속 신호(docs/ADMIN_USAGE_ANALYTICS_DESIGN.md) — 로그인한 사람 멤버만 기록 · 언제나 204
app.use('/api/usage', require('./routes/usage_ping'));
// 앱 설치 권유 카드(docs/APP_INSTALL_NUDGE_DESIGN.md) — 본인 상태·사건 기록만
app.use('/api/app-nudge', require('./routes/app_nudge'));
// 마음 날씨(docs/MIND_WEATHER_DESIGN.md) — 본인 기록만. 못 쓰는 사람에게는 없는 주소와 같은 답 · 관리자 쪽은 켜고 끄기만(기록·사람 수 없음)
app.use('/api/mind-weather', require('./routes/mind_weather'));
app.use('/api/admin/mind-weather', require('./routes/admin_mind_weather'));
// 플랫폼 관리자 > 사용 통계(접속·흐름·AI 비율) — platform_admin 전용 · 읽기만
app.use('/api/admin/mail-blocks', require('./routes/admin_mail_blocks'));   // 막힌 메일 서버 목록(읽기)
app.use('/api/admin/usage-stats', require('./routes/admin_usage_stats'));
// 배포별 개발 현황 — platform_admin 전용. 라우터 자체가 authenticateToken+requireRole 로 닫혀 있다.
app.use('/api/admin', require('./routes/admin_dev_status'));
// 광고 성과측정 — 캠페인 대장·광고비·판정 결정값·«광고 성과» 표 (2026-12-14 · docs/marketing/AD_MEASUREMENT_DESIGN.md · 플랫폼 관리자만, /ad-measurement 접두어 안에서만 인증)
app.use('/api/admin', require('./routes/admin_ad_measurement'));
// AI 사용량(워크스페이스·사용자별, 실비 장부 ai_usage_daily 읽기만) — platform_admin 전용. 라우터 자체가 authenticateToken+requireRole 로 닫혀 있다.
app.use('/api/admin/ai-usage', require('./routes/admin_ai_usage'));
// 인사이트 글 SNS 발송 — platform_admin 전용 (2026-10-22, docs/SNS_PUBLISH_DESIGN.md 단계 1: 외부 발송 없음)
app.use('/api/admin/social', require('./routes/admin_social'));
// 자동 운영(콘텐츠 공급·리듬 — docs/SNS_MARKETING_STRATEGY.md §4) — platform_admin 화면
app.use('/api/admin/content-supply', require('./routes/admin_content_supply'));
// 상황판 콘텐츠 공급 문 — 기계 열쇠 전용(무인증 아님 · 열쇠 없으면 전부 같은 401) · docs/SNS_MARKETING_STRATEGY.md F3
app.use('/api/content-supply', require('./routes/content_supply'));
// 시연 영상 공방 — platform_admin 전용 (2026-11-04, docs/DEMO_VIDEO_DESIGN.md §20). 라우터 자체가 authenticateToken+requireRole 로 닫혀 있다.
app.use('/api/admin/videos', require('./routes/admin_videos'));
// 이력 라우터를 먼저 — /:id/revisions 가 /:id 패턴에 먹히지 않도록 순서를 명시한다.
app.use('/api/posts', require('./routes/post_revisions'));
app.use('/api/posts', require('./routes/post_comments'));   // 문서 댓글 — /:id/comments 꼬리만 (docs/DOC_COMMENTS_DESIGN.md)
app.use('/api/posts', require('./routes/post_editors'));   // 문서 공동 편집자 — /:id/editors 꼬리만 (docs/DOC_COEDITORS_DESIGN.md)
app.use('/api/posts', require('./routes/post_billing_terms'));   // 문서 «청구 조건» — /:id/billing-terms 꼬리만 (docs/CONTRACT_AUTO_INVOICE_DESIGN.md)
app.use('/api/posts', require('./routes/post_ai_edit'));   // 문서 AI 수정 — 제안·반영 (docs/DOC_AI_EDIT_DESIGN.md)
app.use('/api/posts', require('./routes/posts'));
// Q note 내려받기·인쇄 — 화면이 조립한 노트를 PDF·워드·인쇄용 HTML 로 (2026-12-08 · routes/qnote_export.js 머리 주석)
app.use('/api/qnote-export', require('./routes/qnote_export'));
app.use('/api/records', require('./routes/records'));
app.use('/api/intake', require('./routes/intake_cases'));   // 접수 양식 응답 → [사건 만들기] (docs/INTAKE_AUTO_CASE_DESIGN.md §6)
app.use('/api/search', require('./routes/search'));
// Q6 — 현재 워크스페이스에서 404 인 상세 id 가 내 다른 워크스페이스 것인지(business_id 만) — 인증 필수, 새 접두사라 순서 간섭 없음
app.use('/api/entity-workspace', require('./routes/entity_workspace'));
// 청구서 AI 작성 — 기존 청구서 라우터보다 앞(라우트마다 미들웨어, 전역 use 없음)
app.use('/api/invoices', require('./routes/invoice_ai'));
app.use('/api/invoices', require('./routes/invoice_attachments'));   // 꼬리 /attachments… 만 — invoices.js 보다 먼저
app.use('/api/invoices', require('./routes/invoice_cc'));            // 꼬리 /cc 만(청구서 메일 참조 2026-12-03) — invoices.js 보다 먼저
app.use('/api/invoices', require('./routes/invoice_dates'));         // 꼬리 /dates 만(보낸 청구서 날짜 고치기) — invoices.js 보다 먼저
app.use('/api/invoices', require('./routes/invoice_receipt_settings')); // 꼬리 /receipt-issue-mode·/receipt-timing·/payer-label 만 — invoices.js 보다 먼저
app.use('/api/invoices', require('./routes/invoice_exports'));       // /exports/… 만(회계용 엑셀·홈택스 일괄발급 파일) — invoices.js 보다 먼저
app.use('/api/invoices', require('./routes/invoice_bank_match'));    // /bank-match/… 만(통장 입금 대조) — invoices.js 보다 먼저
app.use('/api/invoices', require('./routes/invoices'));
app.use('/api/auto-mail', require('./routes/auto_mail'));   // 자동 결제 메일 설정·문구·자동 독촉 (docs/PAYMENT_AUTO_MAIL_DESIGN.md)
app.use('/api/expenses', require('./routes/expenses'));              // 비용·고정비·매입 가져오기(대표 전용)
app.use('/api/client-subscriptions', require('./routes/client_subscriptions'));
app.use('/api/docs', require('./routes/docs'));
app.use('/api/api-tokens', require('./routes/api_tokens'));   // #D-4 — MCP 외부 토큰 관리
app.use('/api/agent', require('./routes/agent_service_key'));   // 서버 연결 열쇠(상황판) — «/service-key/:id» 꼬리만(대표만 · docs/BOARD_SERVICE_KEY_DESIGN.md)
app.use('/api/agent', require('./routes/agent_oauth'));   // #439 AI 에이전트 연동 — 동의 화면·연결 목록/해제
// Cue 에이전트(내 PC 의 AI 가 일감 처리) — env CUE_AGENT_ENABLED 가 없으면 싣지도 않는다(OFF 불변 · docs/cue-agent §4-1 S1).
//   켜져 있어도 허용 목록 밖 워크스페이스는 라우트 첫 문(cueAgentFlag.assertOn)이 404.
// 연결 프로그램(5단계) 문은 /launcher/… 처럼 워크스페이스 번호가 없는 경로가 있어 cue_agent 보다 먼저 붙인다(STAGE5_DESIGN §2-5)
if (require('./services/cueAgentFlag').envOn()) app.use('/api/cue-agent', require('./routes/cue_agent_launcher'));
if (require('./services/cueAgentFlag').envOn()) app.use('/api/cue-agent', require('./routes/cue_agent'));
// 서명 — /api/posts/:id/signatures, /api/signatures/:id, /api/sign/:token/* (공개)
// 보낸 서명·서명 관리 목록 — /api/signatures/sent · /api/signatures/manage/:businessId (2026-10-23, 꼬리 경로 고유 · signatures 보다 앞)
app.use('/api', require('./routes/signatures_sent'));
// 단체 서명 «안 한 사람에게 다시 알리기» — /api/posts/:id/signatures/remind-all (2026-12-11, 꼬리 경로 고유)
app.use('/api', require('./routes/signature_remind_all'));
// 서명 요청 «미리보기» — /api/posts/:id/signature-preview (2026-12-29, 읽기 전용 · 꼬리 경로 고유)
app.use('/api', require('./routes/signature_preview'));
app.use('/api', require('./routes/signatures'));
// 문서 외부 확인 — /api/sign/:token/confirm · /comment (공개). #239 로 signatures.js 에서 분리.
app.use('/api', require('./routes/signature_confirm'));
// 서명 공개 조회 — /api/sign/:token · /api/sign/:token/attachments/:fileId (무인증, 토큰 범위 한정).
//   signatures.js god-file 분리(2026-08-27). base 는 같다.
app.use('/api', require('./routes/signature_public'));
// 서명·확인 링크 인증번호 문 — /api/sign/:token/otp · /verify · /dl-key (공개). 2026-12-10 signatures.js 에서 분리.
app.use('/api', require('./routes/signature_otp'));
// 보내는 쪽(우리 멤버) 서명 — /api/signatures/:id/sign-internal (로그인이 본인 확인).
//   2026-09-22 분리. 꼬리 경로가 고유해 signatures 와 겹치지 않는다(가드 --category=duproute 가 센다).
app.use('/api', require('./routes/signature_internal'));
// 서명 이미지 — /api/signatures/:id/image (2026-10-16 signatures.js 에서 분리, 꼬리 경로 고유)
app.use('/api', require('./routes/signature_image'));
// 서명 회차 닫기 [고쳐서 다시 보내기] — /api/posts/:id/signatures/close-round (2026-10-22, 꼬리 경로 고유)
app.use('/api', require('./routes/signature_round'));
// 받는 쪽 «수정 요청·거절» — /api/sign/:token/reject (2026-10-22 signatures.js 에서 분리, 꼬리 경로 고유)
app.use('/api', require('./routes/signature_reject'));
app.use('/api/inquiries', require('./routes/inquiries'));
app.use('/api/home-try', require('./routes/home_try'));   // 한국어 홈 «직접 눌러 보는 칸» — 공개 · AI (docs/HOME_TRY_DESIGN.md)
app.use('/api/diagnosis', require('./routes/diagnosis'));   // #426 무료 업무체계 자가진단 — 공개 제출 + 관리자 통계
app.use('/api/onboarding-events', require('./routes/stuck').events);   // 첫날 기록 (docs/FIRST_DAY_DESIGN.md §8)
app.use('/api/stuck', require('./routes/stuck').stuck);                // «여기서 막히셨나요?» §7
app.use('/api/work-check', require('./routes/work_check'));   // 무료 «내 업무 점검» (2026-12-11, docs/diagnosis/WORK_CHECK_DESIGN.md) — 로그인 멤버 본인 것만
app.use('/api/notion-import', require('./routes/notion_import'));   // 이사 도우미 — 노션에서 옮기기 (docs/NOTION_IMPORT_DESIGN.md)
app.use('/api', require('./routes/kb'));
app.use('/api/weekly-reviews', require('./routes/weekly_reviews'));
// 통합 공유 — entity 무관 발송 (사이클 N+4 5차)
app.use('/api/share', require('./routes/share'));
// 개인 보관함 — 본인 L1/private 자산 통합 (사이클 N+9)
app.use('/api/personal-vault', require('./routes/personal_vault'));
// Internal API — Q Note ↔ Node 통신 (사이클 N+14 visibility 검사)
app.use('/api/internal', require('./routes/internal'));

// SNS 링크 미리보기(OG) 서버 렌더 — #362. **/api 밖 경로**라 마지막에 둔다.
//   nginx 가 /insights/:slug · /public/posts/:token · /public/docs/:token 만 이쪽으로 넘긴다.
//   응답은 빌드된 index.html + og 태그 치환 — SPA 부팅은 그대로다.
app.use('/', require('./routes/og'));

// Error handler
app.use(errorHandler);

// Start server
// 보안 하드닝(C1 트랙A): 127.0.0.1 바인드 — internal API 포트를 인터넷에 노출하지 않는다.
// nginx(localhost:3003 프록시)·q-note(localhost:3003 호출) 내부통신은 무해. 외부IP 직결만 차단.
const PORT = process.env.PORT || 3003;
const BIND_HOST = process.env.BIND_HOST || '127.0.0.1';
server.listen(PORT, BIND_HOST, () => {
  // 방금 끊긴 기기·사람을 다시 읽는다 — 재시작 직전에 끊은 접속 토큰이 되살아나지 않게(services/accessToken)
  require('./services/accessToken').boot().catch((e) => console.error('[accessToken] boot failed', e.message));
  // 검색용 공개 페이지·사이트맵 — 시작할 때 한 번(배포 직후 = 새 빌드 기준). 실패해도 서버는 뜬다.
  // 스테이징(PLANQ_CRON_DISABLED=1)은 건너뛴다 — 사본 DB 로 dev 서빙 폴더(절대 경로)를 덮어쓰지 않게. env 없으면 그대로.
  if (!require('./utils/stagingSwitches').cronDisabled()) setTimeout(() => {
    require('./services/seoArtifacts').generateSeoArtifacts()
      .catch((e) => console.warn('[seo-artifacts] startup failed', e.message))
      // 소개자료 PDF — 문구·요금·화면이 바뀌었을 때만 다시 만든다(배포 = 재시작 = 최신). 크롬을 겹쳐 띄우지 않게 뒤에 잇는다.
      .then(() => require('./services/brochure/build').buildAll())
      .catch((e) => console.warn('[brochure] startup failed', e.message));
  }, 15000);
  // Cue 에이전트 서버 실행 — 켜기 값(CUE_AGENT_SERVER_RUN=1)이 없으면 파일도 싣지 않는다. cron 스위치와 무관(일감 처리라 예약 일이 아니다)
  if (require('./services/cueAgentFlag').serverRunOn()) require('./services/cueAgent/serverRunner').start();
  console.log(`PlanQ server running on ${BIND_HOST}:${PORT} (${process.env.NODE_ENV})`);
});

// ★ 스테이징(운영 사본) 서버는 예약 작업을 하나도 걸지 않는다 — env PLANQ_CRON_DISABLED=1 일 때만(utils/stagingSwitches ·
//   docs/cue-agent/CUE_AGENT_DESIGN.md §5-2). env 가 없으면 아래 블록은 그대로 돈다. 블록 안 들여쓰기는 diff 를 줄이려고 그대로 둔다.
const CRON_ENABLED = !require('./utils/stagingSwitches').cronDisabled();
if (!CRON_ENABLED) console.warn('[staging] PLANQ_CRON_DISABLED=1 — 예약 작업을 걸지 않는다');
// Cue 에이전트(내 PC) 하트비트 스윕 — env 가 꺼져 있으면 파일을 싣지도 않는다(docs/cue-agent §4-1 S7 · OFF 불변)
if (CRON_ENABLED && require('./services/cueAgentFlag').envOn()) {
  const cueSweep = require('./services/cueAgent/sweep');
  setInterval(() => { cueSweep.run().catch((e) => console.warn('[cueAgent sweep]', e.message)); }, 60 * 1000).unref();
}
if (CRON_ENABLED) {
// 매일 00시(서버 로컬) — 업무 스냅샷 + 자체결제 cron (active→past_due→grace→demoted) + 매월 1일 보고서 + 정기청구 + 연체 정지
const taskSnapshot = require('./services/task_snapshot');
const billing = require('./services/billing');
const trial = require('./services/trial');
const recurringInvoice = require('./services/recurring_invoice');
const recurringTask = require('./services/recurringTaskGenerator');
const uploadCleanup = require('./services/uploadCleanup');
const overdueHandler = require('./services/overdue_handler');

function scheduleNextMidnight() {
  const now = new Date();
  const next = new Date(now); next.setDate(now.getDate() + 1); next.setHours(0, 0, 0, 0);
  const delay = next.getTime() - now.getTime();
  setTimeout(async () => {
    try {
      const r = await taskSnapshot.snapshotAllTasks();
      console.log('[daily-snapshot]', r);
    } catch (e) { console.warn('[daily-snapshot] failed', e.message); }
    // 공개 페이지 노출 자격(유료+체험) 잃은 곳 내리기 — 아래 검색 페이지 생성보다 먼저(2026-11-20)
    try { const r = await require('./services/seoWorkspacePages').sweepIneligible({ ioApp: app }); if (r.down) console.log('[public-page sweep]', r); }
    catch (e) { console.warn('[public-page sweep] failed', e.message); }
    // 검색용 공개 페이지·사이트맵 — 새로 발행하거나 내린 위키·인사이트 글을 하루 안에 반영한다
    try { await require('./services/seoArtifacts').generateSeoArtifacts(); }
    catch (e) { console.warn('[seo-artifacts] failed', e.message); }
    try { await require('./services/brochure/build').buildAll(); }   // 소개자료 PDF — 바뀐 것이 있을 때만
    catch (e) { console.warn('[brochure] failed', e.message); }
    try { const r = await require('./routes/landing_visits').pruneLandingVisits(); if (r.visits || r.visitors) console.log('[landing-visits prune]', r); }
    catch (e) { console.warn('[landing-visits prune] failed', e.message); }
    // 사용 통계(docs/ADMIN_USAGE_ANALYTICS_DESIGN.md) — 표지 채우기 · AI 업무 비율 닫기(각 시간대 어제까지, 닫힌 날 불변) · 13개월 정리. 멱등.
    try {
      const ua = require('./services/usageAnalytics/milestones');
      const aw = require('./services/usageAnalytics/aiWork');
      const rt = require('./services/usageAnalytics/retention');
      const mw = require('./services/usageAnalytics/menuWork');
      // 메뉴별 사용량(4차)은 AI 업무 닫기 뒤 — 업무·대화·일정·보낸 메일 «만든 것» 을 ai_work_daily 에서 옮긴다
      console.log('[usage-stats]', JSON.stringify({ milestones: await ua.fillMilestones(), ai_work: await aw.runAiWorkRollup(), menu_work: await mw.runMenuWorkRollup(), prune: await rt.pruneUsage() }));
    } catch (e) { console.warn('[usage-stats] failed', e.message); }
    // Cue 질문 보존 — 질문 로그 90일(소급) · 가명 원문 30일 · 주제 통계 400일. 멱등(날짜 기준 삭제).
    try { console.log('[cue-question prune]', JSON.stringify(await require('./services/cueQuestionAnalysis').pruneCueQuestionData())); }
    catch (e) { console.warn('[cue-question prune] failed', e.message); }
    // Cue 대화 기록 — 멤버에서 빠진 지 30일 지난 워크스페이스 대화 정리(docs/CUE_HISTORY_SYNC_DESIGN.md §1-6). 멱등.
    try { const r = await require('./services/cueHistory').purgeRemovedMembers(); if (r.threads) console.log('[cue-history purge]', r); }
    catch (e) { console.warn('[cue-history purge] failed', e.message); }
    // 리퍼럴 — 조건 채운 추천은 추천한 곳에 20% 를 연다(갱신 청구 만들기 전에 — 그 청구에 할인이 실리게) · 오래된 신규 혜택 무효
    // 가입 설문 — 첫 결제 할인 끝나기 7일 전 앱 안 알림 1회(메일 없음 · docs/marketing/SIGNUP_SURVEY_OFFER_DESIGN.md §9). 멱등(offer_reminded_at).
    try { const r = await require('./services/signupSurvey').remindDue(); if (r.sent) console.log('[signup-survey remind]', r); }
    catch (e) { console.warn('[signup-survey remind] failed', e.message); }
    try { const r = await require('./services/referral').processDue(); if (r.rewarded || r.held || r.reverted || r.voided || r.errors) console.log('[referral-cron]', r); }
    catch (e) { console.warn('[referral-cron] failed', e.message); }
    try {
      const r = await billing.runDailyBillingCron();
      console.log('[billing-cron]', r);
    } catch (e) { console.warn('[billing-cron] failed', e.message); }
    try {
      const r = await trial.runDailyTrialCron();
      console.log('[trial-cron]', r);
    } catch (e) { console.warn('[trial-cron] failed', e.message); }
    // 외부 API 선불 크레딧 — 소진 **전에** 충전하도록 알린다(남은 일수 기준 30/14/7/3/1일 + 0).
    //   경보가 서비스를 죽이면 안 되므로 실패는 로그만 남기고 다음 작업으로 넘어간다.
    try {
      const r = await require('./services/providerCredit').runCreditAlerts();
      console.log('[credit-alert]', JSON.stringify(r));
    } catch (e) { console.warn('[credit-alert] failed', e.message); }
    // 결제 고객 한 곳의 이번 달 원가가 요금의 60%·100% 를 넘으면 플랫폼 관리자에게 메일(D90).
    try {
      const r = await require('./services/marginAlert').run();
      console.log('[margin-alert]', JSON.stringify(r));
    } catch (e) { console.warn('[margin-alert] failed', e.message); }
    try {
      const r = await require('./services/monthlyReport').runMonthlyReportsIfDay1();
      if (!r.skipped) console.log('[monthly-report]', r);
    } catch (e) { console.warn('[monthly-report] failed', e.message); }
    try {
      // #424 — 국가 공휴일을 켠 워크스페이스에 올해·(11월부터) 내년 행을 채운다. 데이터셋에 그 해가 없으면 0.
      const r = await require('./services/workspaceHolidays').runHolidayYearCron();
      if (r.added) console.log('[holiday-year]', r);
    } catch (e) { console.warn('[holiday-year] failed', e.message); }
    try {
      const r = await recurringInvoice.runDailyRecurringBilling();
      console.log('[recurring-invoice]', { ok: r.ok, skip: r.skip, fail: r.fail });
    } catch (e) { console.warn('[recurring-invoice] failed', e.message); }
    try {
      // 서명 완료 계약서 → 청구서 초안 — 훅을 놓친 것(실패·재시작) 재시도. 멱등(문서당 1건, services/contractBilling).
      const r = await require('./services/contractBilling').runContractBillingRetry();
      if (r.created || r.errors) console.log('[contract-billing]', r);
    } catch (e) { console.warn('[contract-billing] failed', e.message); }
    try {
      // N+83 — 고객 정기 구독청구 (프로젝트 무관). next_billing_at 도달분 Invoice 자동 발행.
      const r = await require('./services/clientSubscriptionBilling').runClientSubscriptionBilling();
      console.log('[client-subscription]', { due: r.due, billed: r.billed });
    } catch (e) { console.warn('[client-subscription] failed', e.message); }
    try {
      // io 주입 — generator 가 새 인스턴스 broadcast (CLAUDE.md 16번)
      const r = await recurringTask.runDailyRecurringTaskGen(new Date(), io);
      console.log('[recurring-task]', { ok: r.ok, skip: r.skip, fail: r.fail });
    } catch (e) { console.warn('[recurring-task] failed', e.message); }
    try {
      // 지운 워크스페이스 정리 — 유예 30일이 끝난 곳의 파일·연결·고객 연락처 (docs/WORKSPACE_DELETION_DESIGN.md 2단계)
      const r = await require('./services/workspacePurge').runWorkspacePurge();
      if (r.due) console.log('[workspace-purge]', r);
    } catch (e) { console.warn('[workspace-purge] failed', e.message); }
    try {
      const r = await uploadCleanup.runUploadCleanup();
      console.log('[upload-cleanup]', r);
    } catch (e) { console.warn('[upload-cleanup] failed', e.message); }
    try {
      // 0-D — 문서·정보 휴지통 보관기간 만료분. CONTENT_TRASH_PURGE_APPLY=1 일 때만 지운다(기본 리포트 모드).
      const r = await require('./services/contentTrash').runContentTrashPurge();
      console.log('[content-trash]', r);
    } catch (e) { console.warn('[content-trash] failed', e.message); }
    try {
      // 운영 #384 — 보낸 메일에 답이 없으면 알려준다. 판정은 services/mailFollowUp 하나만 쓴다
      //   (목록 뱃지와 알림이 서로 다른 말을 하지 않게).
      const r = await require('./services/mailFollowUpCron').runMailFollowUpCron(new Date(), app);
      if (r.notified > 0) console.log('[mail-followup]', r);
    } catch (e) { console.warn('[mail-followup] failed', e.message); }
    try {
      // 탈퇴 유예(30일) 만료 계정 익명화 (ACCOUNT_DELETION_DESIGN)
      const r = await require('./services/accountAnonymize').runAccountAnonymizeCron();
      if (r.due > 0) console.log('[account-anonymize]', r);
    } catch (e) { console.warn('[account-anonymize] failed', e.message); }
    try {
      const r = await overdueHandler.runDailyOverdueCron(new Date(), io);
      console.log('[overdue]', r);
    } catch (e) { console.warn('[overdue] failed', e.message); }
    try {
      // 게스트가 남긴 연락처 — 방침에 쓴 보관기간대로 지운다 (#259 A안)
      const r = await require('./services/guestContactCleanup').runGuestContactCleanup();
      if (r.unverified || r.expired) console.log('[guest-contact-cleanup]', r);
    } catch (e) { console.warn('[guest-contact-cleanup] failed', e.message); }
    try {
      // 공개 페이지·창구 문의 보존기간 — 보류·스팸 30일 · 고객 아닌 신규·처리 1년 (docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §5.3)
      const r = await require('./services/workspaceInquiry').purgeOld();
      if (r.held_spam || r.stale) console.log('[workspace-inquiry-purge]', r);
    } catch (e) { console.warn('[workspace-inquiry-purge] failed', e.message); }
    try {
      const shareCleanup = require('./services/shareTokenCleanup');
      const r = await shareCleanup.runShareTokenCleanup();
      console.log('[share-token-cleanup]', r);
    } catch (e) { console.warn('[share-token-cleanup] failed', e.message); }
    // N+74-B — 공유 링크 만료 3일 전 author 에게 알림 (사용자 호소 "외부 share 만료 임박 알림")
    try {
      const shareExpiry = require('./services/shareExpiryNotify');
      const r = await shareExpiry.runShareExpiryNotify(io);
      console.log('[share-expiry-notify]', r);
    } catch (e) { console.warn('[share-expiry-notify] failed', e.message); }
    // Cue 자동실행 복구 — fire-and-forget 유실로 갇힌 '담당=Cue 미처리' 업무 재실행 (실사례 task 785)
    try {
      const cueRecovery = require('./services/cueTaskRecovery');
      const r = await cueRecovery.runCueTaskRecovery();
      console.log('[cue-recovery]', r);
    } catch (e) { console.warn('[cue-recovery] failed', e.message); }
    scheduleNextMidnight();
  }, delay);
}
scheduleNextMidnight();

// Cue 복구 — 부팅 2분 후 1회 스윕. 배포·재시작(=fire-and-forget 유실의 주원인) 직후 갇힌 업무를 빠르게 회복.
setTimeout(() => {
  require('./services/cueTaskRecovery').runCueTaskRecovery()
    .then((r) => console.log('[cue-recovery boot]', r))
    .catch((e) => console.warn('[cue-recovery boot] failed', e.message));
}, 120000);

// 보관기간 만료 정리 cron (매일 04:00 UTC) — 기본은 **리포트**다.
//   RETENTION_PURGE_APPLY=1 이 없으면 한 행도 지우지 않고 대상만 센다.
//   자정 체인에 넣지 않는다(운영 백업 03:30 UTC 뒤여야 되돌리기 창이 생긴다).
const { initRetentionCron } = require('./services/retentionPurge');
initRetentionCron();
// 주간 보고 자동 박제 cron (매시간 0분)
const { initWeeklyReviewCron } = require('./services/weeklyReviewCron');
initWeeklyReviewCron();
// 2026-12-14 매일 아침 요약 알림 (매시 5·35분 · 워크스페이스 시간대 09시 / 근무시간 시작 · docs/DAILY_BRIEF_DESIGN.md)
const { initDailyBriefCron } = require('./services/dailyBriefCron');
initDailyBriefCron(io);
// R3 — 단위 보고서 주/월 경계 자동확정 (직전 기간, 멱등)
const { initReportUnitCron } = require('./services/reportUnitCron');
initReportUnitCron();
// N+63 — 일정 임박 알림 cron (5분 단위)
const { initCalendarReminderCron } = require('./services/calendarReminderCron');
initCalendarReminderCron();
// 업무 마감 알림(2026-12-15 · docs/TASK_REMINDER_DESIGN.md) — 일정 알림과 같은 5분 주기
require('./services/taskReminderCron').initTaskReminderCron();
// 계정 되찾기(2단계 인증을 잃은 사람) — 72시간이 지나면 한 번 알리고, 기간이 지난 요청을 닫는다(한 시간마다 · 푸는 일은 하지 않는다)
require('./services/accountRecovery').initAccountRecoveryCron();
// 창구 P2 — 끝난 상담 예약을 상담 원장(client_interactions)에 1행씩(멱등, 15분 단위)
require('./services/booking').initBookingCron();
// AI 비용 한 화면(2026-12-25 · docs/AI_COST_UNIFIED_DESIGN.md) — 개발: 10분마다 합계 보내기 · 운영: 12시간 넘게 안 오면 알림. 각자 .env 가 있을 때만
require('./services/aiUsagePush').initAiUsagePushCron();
require('./services/aiUsageExternal').initAiUsageExternalCron();
// 2026-12-14 — 저장 전 만든 Meet 링크 초안 중 버려진 것의 구글 일정 지우기(30분 · services/meetDraft)
require('./services/meetDraft').initMeetDraftCron();

// #208 — 퇴근 안 누른 어제 기록 자동 마감
const { initAttendanceAutoClose } = require('./services/attendanceAutoClose');
initAttendanceAutoClose();
// #242 ② — 역방향 동기화 cron (구글에서 고친 내용을 PlanQ 로, 5분 단위)
const { initCalendarReverseSyncCron } = require('./services/calendarReverseSyncCron');
initCalendarReverseSyncCron(app);
// #379 — Drive watch 채널 갱신 + 공백 backstop (30분 단위).
//   채널은 약 1주 뒤 만료된다. 갱신이 없으면 배포 직후엔 되다가 **일주일 뒤 조용히 멈춘다.**
const { initGdriveWatchCron } = require('./services/gdriveWatchCron');
initGdriveWatchCron();
// Q Mail M1 — IMAP fetch cron (5분 단위)
const emailImapCron = require('./services/emailImapCron');
emailImapCron.init();
// N+80 Q Mail M4 — FAQ 자동 클러스터링 cron (매일 04:10 KST)
const { initEmailFaqCron } = require('./services/emailFaqCluster');
initEmailFaqCron();
// KNOWLEDGE_LOOP 축2 — Q위키 미답변 질문 클러스터링 → 초안 제안 cron (월 05:00 KST)
const { initWikiQuestionCron } = require('./services/wikiQuestionCluster');
initWikiQuestionCron();
// KNOWLEDGE_LOOP 축1 — Cue 지식 채굴 cron (월 05:20 KST)
const { initCueKnowledgeCron } = require('./services/cueKnowledge');
initCueKnowledgeCron();
// N+36 옵션 D — 업무 후보 만료 cron (30일 hide / 90일 rejected delete / 60일 hidden delete)
const { initCandidateCleanupCron } = require('./services/candidateCleanup');
initCandidateCleanupCron();
require('./services/workEvents').initWorkEventsCron();   // 업무 사건 기록 대조·2년 정리 (03:20 KST)
// Drive 첨부 내려받기 캐시 정리 — TTL 14일 미사용 · 상한 3GB(LRU) · 남은 임시 파일 (services/driveCache)
require('./services/driveCache').initDriveCacheSweep();
// #63 Phase 3 — 자료 이동/내보내기 job 드레인 cron (30초 단위) + 만료 export 정리(6시간)
const exportJobWorker = require('./services/exportJobWorker');
setInterval(() => { exportJobWorker.runExportJobTick().catch(e => console.warn('[exportJobWorker]', e.message)); }, 30 * 1000);
setInterval(() => { exportJobWorker.cleanupExpiredExports().catch(() => {}); }, 6 * 60 * 60 * 1000);
// 이사 도우미 — 노션에서 옮기기 일꾼 (docs/NOTION_IMPORT_DESIGN.md)
require('./services/notionImport/worker').init();

// 청구서 발송 — 죽은 'sending' 정리. 발송 도중 프로세스가 재시작되면 상태가 영원히
// '보내는 중' 으로 남고, 화면에는 그것이 무한 로딩과 구별되지 않는다.
//   ★ 부팅 직후 1회 + 5분 주기. 이전 프로세스가 남긴 것을 켜자마자 치운다.
const invoiceDelivery = require('./services/invoiceDelivery');
setTimeout(() => { invoiceDelivery.sweepStaleDeliveries().catch(e => console.warn('[invoiceDelivery sweep]', e.message)); }, 20 * 1000);
// 반복업무 «못 한 회차 자동 넘김» — 워크스페이스 시간대의 자정 직후에 닿도록 매시(자정 배치만으로는 서울 09시).
setInterval(() => {
  recurringTask.runMissedOccurrenceCleanup(new Date(), io)
    .then((r) => { if (r.skipped || r.fail) console.log('[recurring-task cleanup]', r); })
    .catch((e) => console.warn('[recurring-task cleanup]', e.message));
}, 60 * 60 * 1000);
setInterval(() => { invoiceDelivery.sweepStaleDeliveries().catch(e => console.warn('[invoiceDelivery sweep]', e.message)); }, 5 * 60 * 1000);

// 고객 안내 메일 — 3초에 1통씩(대기 줄이 없으면 DB 한 번 읽고 끝)
require('./services/clientNoticeWorker').init();
// AI 가 우리 쪽 문제로 멈춘 사건 — 5분마다 풀렸나 확인·다시 알림(열린 사건이 없으면 DB 한 번 읽고 끝)
require('./services/aiOutage').init();

// 미읽음 알림 이메일 에스컬레이션 — push silent-drop 안전망 (운영: 알림 미수신 미팅 누락 사고)
const { initUnreadEscalationCron } = require('./services/unreadEscalationCron');
initUnreadEscalationCron();
// 근무 시간 맞춤 알림 — 근무가 시작되면 잡아 둔 알림을 묶어서 한 번(요약 푸시 1 + 메일 1) (docs/WORK_HOURS_NOTIFY_DESIGN.md §3-3)
require('./services/notifyWorkHoursRelease').initWorkHoursReleaseCron();
// 무료 «내 업무 점검» — 첫 결과(매시)·주간 갱신(월요일) · 앱 안 알림만
require('./services/workCheckCron').initWorkCheckCron(app);
// 메신저(카카오톡·WhatsApp) 업무 알림 — 안 읽은 알림 N분 뒤 한 통. 키 없으면 연결된 사람이 없어 아무것도 안 한다.
require('./services/messenger/escalation').initMessengerEscalationCron();

// 마음 날씨 «실제 날씨» — 고른 사람이 있는 도시만 하루 한 번(MET Norway). 고른 도시가 없으면 아무 요청도 안 나간다.
require('./services/mindWeather/cityWeather').initCityWeatherCron();

// SNS 자동 발송 cron (2분 단위) — .env SOCIAL_PUBLISH_ENABLED=1 일 때만 건다. 채널별 «자동 발송 준비됨» 이 켜진 계정만 집는다.
require('./services/social/socialSender').initSocialSendCron();
// 자동 결제 메일 — 공휴일에 미룬 발행 · 자동 독촉(전날 알림·발송). 10분마다 (docs/PAYMENT_AUTO_MAIL_DESIGN.md)
require('./services/autoMailCron').initAutoMailCron(io);
// 월요일 09:00(한국) 상담·가입 깔때기 요약 → 플랫폼 관리자
require('./services/funnelWeeklyCron').initFunnelWeeklyCron();
}   // if (CRON_ENABLED)

// 채팅 자동 업무 추출 디바운스 트리거 + cron fallback (사이클 N+27)
const taskExtractorScheduler = require('./services/taskExtractorScheduler');
taskExtractorScheduler.setIo(io);
if (CRON_ENABLED) taskExtractorScheduler.initCronFallback();

// Graceful shutdown
// ★ PM2 는 멈출·재시작할 때 기본 **SIGINT** 를 보낸다 — SIGTERM 만 받으면 이 정리를 한 번도 안 탔다.
//   PDF 용 헤드리스 Chrome 을 **먼저 끝까지** 닫는다. 안 닫으면 재시작마다 백엔드 없는 Chrome 이 남는다(Fable 2026-09-11).
//   PM2 kill_timeout(5000ms) 안에 끝나도록 4초 뒤에는 강제로 나간다.
//   ★ server.close 만 부르면 열린 socket.io 연결·keep-alive 연결이 콜백을 붙잡아 **매번 4초 상한으로** 나갔다
//     (2026-09-11 실측: Shutting down 20:53:37 → exit 20:53:41). io.close 가 소켓을 끊고 http 서버까지 닫는다.
let shuttingDown = false;
const shutdown = (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  const startedAt = Date.now();
  console.log(`Shutting down... (${signal})`);
  const force = setTimeout(() => {
    console.warn(`[shutdown] 4초 상한 — 강제 종료 (${Date.now() - startedAt}ms)`);
    process.exit(0);
  }, 4000);
  if (force.unref) force.unref();
  Promise.resolve()
    .then(() => require('./services/pdfService').closeBrowser())
    .then(() => console.log(`[shutdown] PDF 브라우저 정리 완료 (${Date.now() - startedAt}ms)`))
    .catch((e) => console.warn('[shutdown] PDF 브라우저 정리 실패:', e.message))
    .finally(() => {
      server.closeIdleConnections();
      io.close(() => {
        console.log(`[shutdown] 정상 종료 (${Date.now() - startedAt}ms)`);
        process.exit(0);
      });
    });
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
