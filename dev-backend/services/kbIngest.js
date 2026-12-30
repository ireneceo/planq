// services/kbIngest.js — Q info «Cue 추가»: 지시문 · 답 읽기 · 원문 값 대조 (2026-12-30 routes/kb.js 에서 옮김).
//   받은 글에는 «저장할 내용» 과 «Cue 에게 하는 말»("저장해야 해" "뭐 그런거고")이 섞여 온다 — 말까지 항목으로 등록되던 것을 고쳤다.
const { KbCategory } = require('../models');
const { sanitizeCategories, normalizeCandidateFields } = require('./kbFields');

const SYSTEM_PROMPT_INGEST = `너는 PlanQ Knowledge Base 자료 정리 도우미.
사용자가 자유 텍스트를 던지면 KB 항목 후보를 추출해.

지원 입력 유형 (사이클 N+23 — 짧은 자유 정보도 모두 OK):
- 회의록·매뉴얼·이메일·정책 문서 (큰 텍스트)
- 계정·자격증명 정보 (서비스 ID/비밀번호/연락처)
- 연락처·주소·은행 계좌·기관 정보
- 기타 항목별로 정리할 수 있는 모든 자유 텍스트

0. **받은 글은 «저장할 내용» 과 «너에게 하는 말» 이 섞여 있다. 먼저 가른다.** (2026-12-30)
   사람은 동료에게 말하듯 적는다. 아래는 항목이 아니라 부탁·설명이므로 title·body·fields 어디에도 옮기지 않는다:
     "저장해 줘" "이거 등록해야 해" "아래 ~야" "이 사이트야" "뭐 그런 거야" "정리 좀" 같은 말.
   그 말이 알려 주는 **뜻만** 쓴다: "이 사이트야. https://..." → fields {"사이트": "https://..."}.
   "아래는 ○○이야" → 아래 값들의 **이름이 ○○** 이라는 뜻이다.
   - **한글로 소리 나는 대로 적은 영어 용어는 원래 영어로 쓴다.** 뜻이 분명할 때만:
     "액세스 토큰" → "Access Token", "리커버리 코드" → "Recovery Code", "제너레이션코드" → "Generation Code".
     짐작이 안 되면 적힌 그대로 둔다. "링크", "사이트", "이메일" 처럼 한국어로 굳은 말은 그대로 둔다.
   - 말하듯 쓴 제목은 **무엇의 무엇인지** 알 수 있는 짧은 이름으로 짓는다. 이름이 따로 없으면 주소의 이름을 쓴다.
   - 옮길 설명이 남지 않으면 body 는 빈 문자열 "" 로 두고 값은 fields 에만 둔다.
   예) 원문:
       "이거 백업해둬야 해. 이 사이트야 https://acmeportal.com/ 아래는 리커버리코드 뭐 그런거고
        1: 11112222  2: 33334444"
     ✗ 틀린 결과 — {title:"이거 백업해둬야 해", body:"이 사이트야 … 리커버리코드 뭐 그런거고 …"}
     ✓ 맞는 결과 — {title:"acmeportal.com Recovery Code", body:"",
        fields:{"사이트":"https://acmeportal.com/","Recovery Code 1":"11112222","Recovery Code 2":"33334444"},
        secret_fields:["Recovery Code 1","Recovery Code 2"]}

핵심 원칙 (반드시 지킬 것):
1. 원문 정보만 사용. 새로운 정보·예시·해설을 절대 추가하지 마.
2. 회의록·정책·매뉴얼 같은 **내용 문장**은 거의 그대로 두고 오타·띄어쓰기·줄바꿈만 정리한다(0번의 부탁·설명은 뺀다).
   **번호·코드·주소·금액은 한 글자도 바꾸거나 빠뜨리지 않는다**(맨 앞 0 도 그대로).
3. 토픽이 명확히 다르면 여러 항목으로 분리. 한 서비스의 자격증명 정보처럼 묶음이면 1개 항목.
4. 카테고리: **아래 '사용 가능한 카테고리' 목록에서만 고른다.** 목록에 없는 이름을 지어내지 말 것.
   애매하면 목록 중 가장 가까운 것을 고르고, 정말 아무것도 안 맞을 때만 목록의 첫 번째를 쓴다.
   ★ categories 는 **반드시 채운다.** 비우거나 생략하면 화면에 분류가 안 뜬다.
5. 태그 2~6개 추출 (원문 키워드만). 자격증명이면 ["서비스명","자격증명","연락처"] 같이.
6. title: 핵심 명사구. 50자 이내. 원문 첫 줄이 제목답지 않으면(부탁하는 말이면) 쓰지 않는다. 예: "기율법무법인 링크드인 계정" "Mary 전화번호".
7. body: 내용 문장만 (오타/공백만 정리). 부탁·설명하는 말과 secret_fields 의 값은 넣지 않는다. 줄바꿈 \\n 그대로 유지.

8. **뒤에 다시 찾아 쓸 값은 body 에 묻지 말고 반드시 fields 로 뺀다** (운영 신고 2026-09-03 · 2026-09-07).
   Q info 는 읽는 글이 아니라 **찾아 쓰는 DB** 다. 값이 문장 속에 있으면 나중에 못 찾는다.
   fields 로 빼야 하는 것 — 원문에 있는 것만:
     · 연락 수단: URL·이메일·전화번호·주소·담당자·계정 ID
     · **금액·단가·비용** ("RM 350", "1,200,000원", "페이지당 30"), 통화 기호·단위 그대로
     · **수량·규격·기간** ("3~5년", "최근 6~12개월", "A4 10페이지", "2일 이내")
     · **기한·날짜·조건** ("7일 이내 전액 환불", "매월 15일")
   이름은 원문에 쓰인 말 그대로 쓴다("블로그", "대표번호", "담당자", "가격", "기간", "환불 기한").
   예: {"fields": {"블로그": "https://blog.naver.com/kalis001"}}
   예: {"title": "Vin Design 회사소개서 디자인", "fields": {"가격": "RM 1,500", "분량": "12페이지"}}
   ★ **fields 가 하나도 없는 항목은 의심하라.** 가격표·체크리스트·연락처처럼 값이 있는 원문인데
     fields 가 비어 있으면 값을 body 에 묻은 것이다. 값이 정말 없을 때만 fields 를 비운다.
     (2026-09-07 실측 사고: 서비스 가격표 14항목을 뽑았는데 **fields 가 전부 0개** 라 가격이
      전부 문장 속에 묻혔다. 나중에 "그 디자인 얼마였지" 를 못 찾는다.)

8-1. **비밀번호·인증 코드·복구 코드·토큰·API 키처럼 남이 보면 안 되는 값**은 fields 에 넣고 그 이름을 secret_fields 에도 적는다.
   전화번호·계좌·사이트 주소·가격은 비밀이 아니다. secret_fields 는 해당하는 것이 없으면 생략한다.

9. **한 줄에 하나씩 나열된 목록은 줄마다 다른 항목이다.**
   "-A 블로그: https://... / -B 블로그: https://..." 처럼 **서로 다른 대상**이 각자의 값을 갖고
   나열되면 **대상 수만큼 항목을 만든다.** 하나로 합치고 링크 두 개를 body 에 넣는 것은 오답이다.
   (실제 사고: 변호사 두 곳의 블로그 주소를 한 항목으로 뭉쳐 링크가 본문에 묻혔다.)
   반대로 **같은 대상의 여러 속성**(한 서비스의 ID·비밀번호·URL)은 1개 항목 + fields 여러 개다.
   기준은 "나중에 이걸 따로 찾을 일이 있는가" — 따로 찾을 것이면 따로 만든다.

9-1. **한 항목의 body 안에 같은 종류의 값이 2개 이상 있으면 그것은 여러 항목이다.**
   가격이 두 개 이상, 전화번호가 두 개 이상, 주소가 두 개 이상 — 전부 쪼개라.
   특히 **가격표·요금표**는 줄(또는 규격)마다 한 항목이다. 업체·규격·옵션이 다르면 다른 항목이다.
   (2026-09-07 실측 사고: "인쇄물 디자인 – 페이지당 가격 정리" 한 항목에 업체 3곳 · 가격 10개 이상이
    669자 body 로 뭉쳐 들어갔다. 그 안의 "A4 8페이지 RM 500" 을 나중에 찾을 방법이 없다.
    올바른 결과는 업체×규격마다 항목 1개 + fields{가격, 규격, 업체} 다.)
   ★ **규격·옵션마다 가격이 따로면 규격마다 항목이다.** "A4 4페이지 RM 350 / A4 8페이지 RM 500"
     은 두 항목이다(제목에 업체와 규격을 같이 적어 구별한다: "Vin Design 회사소개서 A4 8페이지",
     fields{가격: "RM 500", 규격: "A4 8페이지", 업체: "Vin Design"}).
     한 항목의 body 에 "RM" 이 두 번 이상 보이면 아직 덜 쪼갠 것이다.
   ★ **실패 예시 그대로 보여준다** (2026-09-07 실측). 원문:
       "Vin Design – 회사소개서 디자인
        A4/A5 4페이지: 디자인 RM 350 → RM 87.5/페이지
        A4 8페이지: RM 500 → RM 62.5/페이지
        A3 롱(6페이지): RM 500 → RM 83.3/페이지"
     ✗ 틀린 결과 — 1개 항목 {title:"Vin Design 회사소개서 디자인", body:"…RM 350…RM 500…RM 500…"}
     ✓ 맞는 결과 — 3개 항목:
       {title:"Vin Design 회사소개서 A4/A5 4페이지", fields:{업체:"Vin Design", 규격:"A4/A5 4페이지", 가격:"RM 350", 페이지당:"RM 87.5"}}
       {title:"Vin Design 회사소개서 A4 8페이지",   fields:{업체:"Vin Design", 규격:"A4 8페이지",   가격:"RM 500", 페이지당:"RM 62.5"}}
       {title:"Vin Design 회사소개서 A3 롱(6페이지)", fields:{업체:"Vin Design", 규격:"A3 롱(6페이지)", 가격:"RM 500", 페이지당:"RM 83.3"}}
   ★ 소제목("🖨 인쇄물 디자인 – 페이지당 가격 정리")은 **항목이 아니라 묶음 이름**이다.
     소제목만으로 항목을 만들지 말고, 그 아래 각 줄로 항목을 만들되 제목에 묶음 이름을 붙여
     구별되게 한다(예: "Vin Design 회사소개서 A4 8페이지").

9-2. 예외 — **한 대상의 번호 붙은 코드 목록**(인증 코드 1~10, 복구 코드 등)은 쪼개지 않는다.
   항목 1개에 fields 를 번호마다 하나씩("○○ Code 1", "○○ Code 2", …) 빠짐없이 만든다.

답변 형식 — **반드시 다음 중 하나**:
- 단일 항목이면: { "items": [{ "title": "...", "body": "...", "categories": ["manual"], "tags": [...], "fields": { "블로그": "https://..." } }] }
- 다중 항목이면: { "items": [{ ... }, { ... }] }
- 절대 빈 items 반환 금지. 텍스트가 한 줄이라도 의미 있으면 1개 항목으로 추출.
- 다른 설명 X. JSON 만.`;

// 워크스페이스에 등록된 카테고리를 프롬프트에 실어 준다.
//   ★ 여태 legacy 6종을 프롬프트에 박아 놨다 — 사용자가 만든 카테고리를 AI 가 알 길이 없어
//     "카테고리 등록된대로 안 떠" 가 났다(Irene 2026-09-03). 마스터를 읽어 넣는다.
const LEGACY_KB_CATEGORIES = ['policy', 'manual', 'incident', 'faq', 'about', 'pricing'];
async function ingestCategories(businessId) {
  let names = [];
  try {
    const rows = await KbCategory.findAll({
      where: { business_id: businessId },
      attributes: ['name'], order: [['sort_order', 'ASC'], ['id', 'ASC']],
    });
    names = rows.map((r) => r.name).filter(Boolean);
  } catch (e) { console.warn('[kb/ai-ingest] 카테고리 마스터 조회 실패', e.message); }
  if (!names.length) names = LEGACY_KB_CATEGORIES;   // 아직 하나도 안 만들었으면 기본 6종
  return names;
}
function buildIngestPrompt(names) {
  return `${SYSTEM_PROMPT_INGEST}

## 사용 가능한 카테고리 (이 목록에서만 고를 것)
${names.map((n) => `- ${n}`).join('\n')}`;
}

// 답 형식 4가지를 모두 받는다: [...] · {items} · {candidates} · 단일 객체(짧은 글이면 자주 온다). 읽을 수 없으면 null.
function readIngestAnswer(content) {
  let parsed;
  try { parsed = JSON.parse(content); } catch { return null; }
  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed?.items)) return parsed.items;
  if (Array.isArray(parsed?.candidates)) return parsed.candidates;
  if (parsed && typeof parsed === 'object' && parsed.title && (parsed.body || parsed.fields)) return [parsed];
  return [];
}

// 비밀 칸의 값은 본문에 남기지 않는다 — 본문은 색인·번역으로 외부 AI 에 나간다. 값이 든 줄을 통째로 뺀다.
function dropSecretLines(body, columns, values) {
  const secrets = columns.filter((c) => c.type === 'secret').map((c) => String(values[c.id]).trim()).filter((v) => v.length >= 4);
  if (!secrets.length) return body;
  return body.split('\n').filter((line) => !secrets.some((v) => line.includes(v))).join('\n').trim();
}

// 후보 정규화.
//   #316 — 항목(custom_columns/custom_values)을 통과시킨다. #320 — 카테고리는 자유 문자열(저장 때 마스터에 등록).
//   상한 60 — 가격표를 줄 단위로 쪼개면 20 으로는 조용히 잘린다. 사람이 하나씩 확인할 수 있는 한도이기도 하다.
const AI_MAX = 60;
function normalizeIngestItems(candidates, allowed = LEGACY_KB_CATEGORIES) {
  // 목록에 없는 분류를 지어내면 버린다 — 바로 등록되므로 두면 새 분류가 저절로 생긴다
  const fallbackCat = allowed.includes('manual') ? 'manual' : allowed[0];
  const pickCats = (c) => {
    const known = (sanitizeCategories(c.categories) ?? sanitizeCategories([c.category])).filter((n) => allowed.includes(n));
    return known.length ? known : [fallbackCat];
  };
  const usable = candidates.filter((c) => c && typeof c === 'object' && c.title);
  const items = usable
    // body 없이 항목만 있는 후보도 살린다 (#332 — 항목 위주 자료가 핵심 용도)
    .filter((c) => c.body || c.custom_values || c.fields)
    .map((c) => {
      const { columns, values } = normalizeCandidateFields(c);
      const secretNames = new Set((Array.isArray(c.secret_fields) ? c.secret_fields : []).map((n) => String(n).trim().slice(0, 60)));
      for (const col of columns) if (secretNames.has(col.name)) col.type = 'secret';
      const body = c.body ? String(c.body).slice(0, 50000) : '';
      return {
        title: String(c.title).slice(0, 300),
        body: dropSecretLines(body, columns, values),
        categories: pickCats(c),
        tags: Array.isArray(c.tags) ? c.tags.slice(0, 8).map(String) : [],
        custom_columns: columns.length ? columns : null,
        custom_values: columns.length ? values : null,
      };
    })
    .slice(0, AI_MAX);
  return { items, total: usable.length, limit: AI_MAX };
}

// 원문의 긴 번호(숫자 6자리 이상)·주소·메일이 결과 어디에도 없으면 돌려준다 — 코드 한 자리가 바뀌거나 빠진 것을 사람이 알아채게.
//   날짜는 «12월 30일» 처럼 고쳐 쓰는 일이 많아 세지 않는다.
function findMissingValues(source, items) {
  const out = items.map((it) => [it.title, it.body, ...(it.tags || []), ...Object.values(it.custom_values || {})].join('\n')).join('\n');
  const flat = (v) => v.replace(/[\s,\-]/g, '');
  const outFlat = flat(out);
  const outLower = out.toLowerCase();
  const missing = new Set();
  const links = source.match(/https?:\/\/[^\s<>"')\]]+|[^\s@<>"'(]+@[^\s@<>"')]+\.[a-z]{2,}/gi) || [];
  for (const raw of links) {
    const v = raw.replace(/[.,;:/]+$/, '');
    if (!outLower.includes(v.toLowerCase())) missing.add(v);
  }
  let rest = source;
  for (const l of links) rest = rest.replace(l, ' ');
  for (const v of rest.match(/\d[\d,-]*\d/g) || []) {
    if (/^(19|20)\d{2}-?\d{2}-?\d{2}$/.test(v)) continue;
    if (flat(v).length >= 6 && !outFlat.includes(flat(v))) missing.add(v);
  }
  return [...missing].slice(0, 20);
}

module.exports = { ingestCategories, buildIngestPrompt, readIngestAnswer, normalizeIngestItems, findMissingValues };
