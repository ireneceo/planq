#!/usr/bin/env node
// 외부 AI(Claude·ChatGPT) 도구 목록의 입력 칸 검사 — Claude 디렉터리 심사 기준(2026-12-19).
//   tools/list 와 **같은 변환**(SDK toJsonSchemaCompat + mcp/server.js agentToolInputSchema)으로 만든 JSON 스키마에서
//   ① 모든 매개변수(중첩 포함)에 type 이 있다 — 직접 있거나 anyOf/oneOf 의 모든 갈래에 있다
//   ② $ref 가 없다 — 같은 zod 객체를 한 도구에서 두 번 쓰면 두 번째가 {"$ref":"#/properties/…"} 가 되어 type 이 빠진다
//   ③ 도구마다 제목·readOnlyHint/destructiveHint 가 있고 이름이 64자 이하다
// 가드 agentsurface 가 이 스크립트를 부른다. 실패 0 이면 exit 0.
'use strict';
const path = require('path');
process.chdir(path.join(__dirname, '..'));

function main() {
  const { EXTERNAL_TOOLS } = require('../services/agent/registry');
  const { agentToolInputSchema, toolAnnotations } = require('../mcp/server');
  const { toJsonSchemaCompat } = require('@modelcontextprotocol/sdk/server/zod-json-schema-compat.js');
  const bad = [];
  let params = 0;
  const hasType = (s) => !!(s && (s.type || ((s.anyOf || s.oneOf) && (s.anyOf || s.oneOf).every(hasType))));
  function walk(s, where) {
    if (!s || typeof s !== 'object') return;
    if (s.$ref) bad.push(`${where}: $ref ${s.$ref}`);
    for (const [k, v] of Object.entries(s.properties || {})) {
      params += 1;
      if (!hasType(v)) bad.push(`${where}.${k}: type 없음 ${JSON.stringify(v).slice(0, 100)}`);
      walk(v, `${where}.${k}`);
    }
    for (const alt of [...(s.anyOf || []), ...(s.oneOf || [])]) walk(alt, where);
    if (s.items) walk(s.items, `${where}[]`);
  }
  for (const tool of EXTERNAL_TOOLS) {
    const schema = toJsonSchemaCompat(agentToolInputSchema(tool), { strictUnions: true, pipeStrategy: 'input' });
    walk(schema, tool.name);
    const a = toolAnnotations(tool);
    if (!a.title) bad.push(`${tool.name}: 제목 없음`);
    if (a.readOnlyHint !== true && typeof a.destructiveHint !== 'boolean') bad.push(`${tool.name}: readOnly/destructive 표시 없음`);
    if (tool.name.length > 64) bad.push(`${tool.name}: 이름 64자 넘음`);
  }
  console.log(`[agent-tool-schema] 도구 ${EXTERNAL_TOOLS.length} · 매개변수 ${params} · 문제 ${bad.length}`);
  for (const b of bad) console.log('  ✗ ' + b);
  return bad.length ? 1 : 0;
}

let code = 1;
try { code = main(); } catch (e) { console.error('[agent-tool-schema] 검사 실패:', e.message); code = 2; }
process.exit(code);
