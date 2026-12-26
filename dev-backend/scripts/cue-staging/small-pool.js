// 스테이징 시험용 미리 읽기(node -r) — DB 연결을 5개까지만 쓴다. 개발 DB 서버는 여러 솔루션이 같이 쓰고 전체 50개라, 시험이 20개씩 잡으면 남이 막힌다(2026-12-27).
const { ConnectionManager } = require('/opt/planq/dev-backend/node_modules/sequelize/lib/dialects/abstract/connection-manager');
// 한번 얻은 연결은 쥐고 있는다 — 도중에 남이 채워도 끊기지 않게.
const init = ConnectionManager.prototype.initPools;
ConnectionManager.prototype.initPools = function initPools() { this.config.pool = { ...this.config.pool, max: 5, min: 5, idle: 3600000 }; return init.call(this); };
