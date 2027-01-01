'use strict';
/** 사람이 고칠 수 있는 거절 — 라우트가 code 와 status 만 내보낸다(내용은 싣지 않는다). */
class MindError extends Error {
  constructor(code, status = 400) { super(code); this.name = 'MindError'; this.code = code; this.status = status; }
}
module.exports = { MindError };
