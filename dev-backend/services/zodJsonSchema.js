// zod → JSON Schema(도구 인자 형식) 한 곳 — AI 도구 목록(OpenAI·Claude)과 Cue 서버 도구가 같이 쓴다.
//   zod 4 내장 변환을 쓴다(옛 zod-to-json-schema 는 zod 3 전용 — 보안 점검 amxwq35zo55-1 로 zod 4 로 올림, 2026-12-30).
//   draft-7 · 입력 기준 · $schema 없음 — 옛 출력과 같은 모양(exclusiveMinimum 은 숫자 — OpenAI 가 true/false 를 거절한다, 2026-12-07).
const { z } = require('zod');

// 옛 출력과 맞춘다: 객체는 모르는 칸 없음(additionalProperties:false) · 정수의 «안전 정수» 상한·하한은 싣지 않는다(zod 4 가 덧붙임).
function override({ zodSchema, jsonSchema }) {
  const kind = zodSchema?._zod?.def?.type;
  if (kind === 'object' && jsonSchema.additionalProperties === undefined) jsonSchema.additionalProperties = false;
  if (jsonSchema.maximum === Number.MAX_SAFE_INTEGER) delete jsonSchema.maximum;
  if (jsonSchema.minimum === Number.MIN_SAFE_INTEGER) delete jsonSchema.minimum;
}

function toToolJsonSchema(schema) {
  const js = z.toJSONSchema(schema, { target: 'draft-7', io: 'input', unrepresentable: 'any', override });
  delete js.$schema;
  return js;
}

module.exports = { toToolJsonSchema };
