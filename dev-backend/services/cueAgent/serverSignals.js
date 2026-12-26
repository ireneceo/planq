// 서버 실행기를 깨우고(kick) · 일감이 실행 자리를 떠났음을 알리는(left) 신호 — 가벼운 파일 하나
//   jobState 는 이것만 부른다. 실행기(serverRunner)와 AI SDK 는 켜졌을 때만 실린다.
'use strict';
const { EventEmitter } = require('events');
module.exports = new EventEmitter();
