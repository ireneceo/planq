// Cue 에이전트 고정 지시 틀 — 지시는 «직원이 친 글» 또는 이 틀 키뿐이다(원칙 4 · §2-4).
//   업무·후보·고객·메일 글은 지시가 아니라 참고 자료(reference_refs)로만 간다.
'use strict';
const TEMPLATES = {
  do_task: { ko: '이 업무를 처리해 주세요.', en: 'Please work on this task.' },
  draft_reply: { ko: '이 건에 대한 답장 초안을 써 주세요.', en: 'Please draft a reply for this.' },
  summarize: { ko: '이 업무의 자료를 읽고 요약해 주세요.', en: 'Please read the materials for this task and summarize them.' },
};
const isTemplate = (k) => Object.prototype.hasOwnProperty.call(TEMPLATES, k);
const text = (k, lang = 'ko') => (TEMPLATES[k] ? (TEMPLATES[k][lang] || TEMPLATES[k].ko) : null);
module.exports = { TEMPLATES, isTemplate, text };
