const { Sequelize } = require('sequelize');
require('dotenv').config();

if (!process.env.DB_HOST || !process.env.DB_NAME || !process.env.DB_USER || !process.env.DB_PASSWORD) {
  console.error('Required DB environment variables not set: DB_HOST, DB_NAME, DB_USER, DB_PASSWORD');
  process.exit(1);
}

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST,
    port: parseInt(process.env.DB_PORT) || 3306,
    dialect: 'mysql',
    logging: process.env.NODE_ENV === 'production' ? false : (msg) => {
      // ★ 쿼리 문자열 안의 단어로 거르면 안 된다 — `external_connections` 테이블을 읽는 평범한 SELECT 가
      //   전부 "DB Query Error" 로 찍혀(2026-09-30 실측 수백 줄) 진짜 오류를 덮었다. 드라이버 오류 표식만 본다.
      if (/\bER_[A-Z_]+|ETIMEDOUT|ECONNREFUSED|ECONNRESET|PROTOCOL_CONNECTION_LOST/.test(msg)) {
        console.error('DB Query Error:', msg);
      }
    },
    dialectOptions: {
      // DB_SOCKET(선택) — 같은 서버 MySQL 에 유닉스 소켓으로 붙는다. 2026-12-21 서버 재시작 뒤 mysql2 3.27 이
      // caching_sha2_password 전체 인증(재시작으로 캐시 빔)에서 TCP 공개키 받기를 막아 dev 백엔드 DB 가 전부 끊겼다.
      // 소켓은 mysql2 가 «안전한 연결» 로 보아 그대로 통과한다. 값이 없으면 지금처럼 host:port(TCP).
      ...(process.env.DB_SOCKET ? { socketPath: process.env.DB_SOCKET } : {}),
      connectTimeout: 60000,
      multipleStatements: false,
      timezone: '+00:00',
      dateStrings: false,
      typeCast: true
    },
    pool: {
      max: 20,
      min: 2,
      acquire: 60000,
      idle: 10000,
      evict: 1000,
      handleDisconnects: true
    },
    retry: {
      match: [
        /ETIMEDOUT/,
        /EHOSTUNREACH/,
        /ECONNRESET/,
        /ECONNREFUSED/,
        /ESOCKETTIMEDOUT/,
        /EPIPE/,
        /EAI_AGAIN/,
        /SequelizeConnectionError/,
        /SequelizeConnectionRefusedError/,
        /SequelizeHostNotFoundError/,
        /SequelizeHostNotReachableError/,
        /SequelizeInvalidConnectionError/,
        /SequelizeConnectionTimedOutError/,
        /Connection lost/,
        /Lost connection to MySQL server/,
        /MySQL server has gone away/,
        /Too many connections/,
        /ER_LOCK_WAIT_TIMEOUT/,
        /ER_LOCK_DEADLOCK/
      ],
      max: 5
    },
    query: { raw: false },
    isolationLevel: Sequelize.Transaction.ISOLATION_LEVELS.READ_COMMITTED,
    // Cue 스테이징 사본 DB 전용(scripts/cue-staging.sh 가 env 로 켠다) — 사본에 쓰는 것을 binlog 에 남기지 않는다.
    //   2026-12-20 restore 한 번 = 덤프 적재 + 자격 비우기 30만 행 → binlog 수 GB · 하루 ~500개(88G) 로 디스크 100%.
    //   못 끄면(권한 없음) 연결 자체를 실패시킨다 — 조용히 binlog 를 다시 쌓지 않게. 개발·운영 env 에는 이 값이 없다.
    hooks: process.env.DB_SESSION_NO_BINLOG === '1' ? {
      afterConnect: (connection) => new Promise((resolve, reject) => {
        connection.query('SET SESSION sql_log_bin = 0', (err) => (err ? reject(err) : resolve()));
      })
    } : {}
  }
);

const testConnection = async () => {
  try {
    await sequelize.authenticate();
    console.log('MySQL connected successfully.');
    return true;
  } catch (error) {
    console.error('MySQL connection failed:', error.message);
    return false;
  }
};

testConnection();

module.exports = { sequelize, Sequelize, testConnection };
