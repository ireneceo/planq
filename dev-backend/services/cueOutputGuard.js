// Cue 답에서 내부 이름을 막는 곳 하나 (2026-12-25)
//   Irene: «그 이름 하나만 지우지 말고 Cue 가 내부 도구 이름·오류 원문을 사용자에게 내보내는 경로 전체를 막을 것»
//   실사례: «텍스트가 없는 그림 PDF 는 convert_file_to_document 로 변환이 안 되게 되어 있어요».
//
//   막는 이름은 «아는 것» 만이다 — 밑줄 든 말을 다 막으면 사용자의 my_table_name·report_final.pdf 가 깨진다.
//     ① 도구 이름(레지스트리 + 고위험 + 옛 이름 — 목록에서 읽으므로 새 도구가 저절로 들어온다)
//     ② 도구 인자 이름과 도구 설명·지시문에 적힌 상태값·코드  ③ 이 턴의 도구 결과에 실린 코드(noteToolResult — 새 코드도 저절로 걸린다)
//   사용자가 직접 쓴 이름(질문·붙인 파일)·주소·파일 이름은 그대로 둔다. 코드를 달라고 한 질문이면 코드 칸도 그대로 둔다(도구를 부른 턴은 예외).
//   외부 AI 연결(mcp/** · services/agent/**)은 이 파일을 지나지 않는다 — 거기서는 이름과 코드가 계약이다.
//   검사: scripts/check-cue-output-guard.js · 가드 cueoutput
'use strict';

/** 도구 이름 → 사람 말. 쓰기 도구는 화면 카드 이름(common.json qhelper.tool)과 같은 글(가드가 대조). */
const LABELS = {
  open_screen: ['화면 열기', 'Open a screen'],
  create_task: ['업무 추가', 'Add task'], update_task: ['업무 수정', 'Edit task'], reschedule_task: ['업무 일정 변경', 'Change task dates'],
  complete_task: ['업무 완료', 'Complete task'], assign_task: ['담당자 변경', 'Change assignee'], submit_review: ['검토 요청', 'Request review'],
  add_task_note: ['업무 댓글', 'Task comment'], add_task_reviewers: ['컨펌자 지정', 'Add reviewers'], add_task_watchers: ['참조 추가', 'Add watchers'],
  move_task_to_project: ['업무 프로젝트 이동', 'Move task to project'], create_event: ['일정 추가', 'Add event'], update_event: ['일정 수정', 'Edit event'],
  add_meeting_to_event: ['화상회의 추가', 'Add video meeting'], reschedule_events: ['일정 옮기기', 'Move events'],
  create_document: ['문서 만들기', 'Create document'], append_to_document: ['문서에 덧붙이기', 'Append to document'], update_document: ['문서 수정', 'Edit document'],
  link_documents: ['관련 문서 연결', 'Link documents'], move_document_to_project: ['문서 프로젝트 이동', 'Move document'],
  create_project: ['프로젝트 만들기', 'Create project'], create_memo: ['메모 남기기', 'Save memo'], add_project_note: ['프로젝트 메모', 'Project note'],
  add_client_interaction: ['상담 기록', 'Consultation record'], create_knowledge_item: ['Q info 항목 만들기', 'Create Q info item'],
  create_mail_reply_draft: ['메일 답장 초안', 'Mail reply draft'], create_client_inquiry: ['문의 고객 추가', 'Add an inquiry client'],
  remember_for_cue: ['Cue 에게 기억시키기', 'Have Cue remember this'],
  attach_files_to_task: ['업무에 파일 첨부', 'Attach files to task'], attach_files_to_document: ['문서에 파일 첨부', 'Attach files to document'],
  create_folder: ['폴더 만들기', 'Create folder'], move_files_to_folder: ['파일을 폴더로 옮기기', 'Move files to folder'],
  move_my_files_to_project_folder: ['내 파일을 프로젝트 폴더에 넣기', 'Put my files in project folder'],
  create_text_file: ['텍스트 파일 만들기', 'Create text file'], create_workstream: ['업무 그룹 만들기', 'Create task group'],
  set_task_workstream: ['업무 그룹 정하기', 'Set task group'], append_to_task: ['업무에 내용 덧붙이기', 'Add to task'], cancel_task: ['업무 취소', 'Cancel task'],
  create_mail_draft: ['새 메일 초안 만들기', 'Create new mail draft'], convert_file_to_document: ['파일을 문서로 옮기기', 'Turn a file into a document'],
  archive_client: ['고객 보관', 'Archive client'], erase_client: ['고객 삭제', 'Delete client'],
  create_document_draft: ['문서 만들기', 'Create document'], add_task_comment: ['업무 댓글', 'Task comment'],
  create_task_list: ['업무 여러 개 추가', 'Add several tasks'], note_schedule_request: ['예약 요청', 'Schedule request'],
  // 읽기 — 카드가 없어 화면 번역에는 없다
  search_all: ['전체 찾기', 'Search everything'], search_tasks: ['업무 찾기', 'Find tasks'], get_task: ['업무 열어 보기', 'Open a task'],
  get_task_notes: ['업무 댓글 보기', 'Read task comments'], search_members: ['멤버 찾기', 'Find members'], search_clients: ['고객 찾기', 'Find clients'],
  get_client: ['고객 열어 보기', 'Open a client'], search_projects: ['프로젝트 찾기', 'Find projects'], get_project: ['프로젝트 열어 보기', 'Open a project'],
  list_events: ['일정 보기', 'View events'], list_project_notes: ['프로젝트 메모 보기', 'Read project notes'],
  list_client_interactions: ['상담 기록 보기', 'Read consultation records'], list_mail_accounts: ['메일 계정 보기', 'View mail accounts'],
  search_mail: ['메일 찾기', 'Find mail'], get_mail_thread: ['메일 대화 열어 보기', 'Open a mail thread'], get_mail_message: ['메일 열어 보기', 'Open a mail'],
  search_documents: ['문서 찾기', 'Find documents'], get_document: ['문서 열어 보기', 'Open a document'], list_files: ['파일 보기', 'View files'],
  read_file: ['파일 읽기', 'Read a file'], list_folders: ['폴더 보기', 'View folders'], search_meeting_notes: ['회의록 찾기', 'Find meeting notes'],
  get_meeting_note: ['회의록 열어 보기', 'Open a meeting note'], search_knowledge: ['Q info 찾기', 'Find in Q info'],
  get_knowledge_item: ['Q info 항목 열어 보기', 'Open a Q info item'], get_attention_items: ['확인 필요 항목 보기', 'View items needing attention'],
  list_chat_rooms: ['대화방 보기', 'View chat rooms'], get_chat_messages: ['대화 읽기', 'Read chat messages'],
};
const ANY_TOOL = ['PlanQ 기능', 'a PlanQ feature'];
const ANY_FIELD = ['해당 항목', 'that field'];
const ANY_CODE = ['처리할 수 없는 상태', 'a condition I can’t process'];

/** 지시문 한 줄 — 도구를 싣는 프롬프트(cue_tools.toolRulesText)와 두 대화 프롬프트가 같이 쓴다. */
const NO_INTERNAL_NAMES_RULE = '**내부 이름을 말하지 않는다.** 도구 이름·도구 칸 이름·오류 코드·도구가 돌려준 영어 거절 이유는 너만 보는 것이다(밑줄로 이어진 영어 낱말이 대개 그것이다). '
  + '사용자에게는 무엇이 왜 안 되는지와 다음에 할 일을 사용자의 언어로, 화면에 보이는 말로 풀어 말한다. 사용자가 먼저 쓴 이름만 그대로 써도 된다.';

let known = null;
/** 도구·인자 이름 — 처음 쓸 때 한 번 읽는다(cue_tools 가 이 파일을 부르므로 맨 위에서 부르면 서로 물린다). */
function knownNames() {
  if (known) return known;
  const cueTools = require('./cue_tools');
  const tools = new Set([...require('./agent/registry').TOOLS.map((t) => t.name), ...cueTools.HIGH_TOOLS, ...cueTools.LOCAL_TOOLS, ...Object.keys(cueTools.ALIASES)]);
  const fields = new Set();
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (o.properties && typeof o.properties === 'object') for (const k of Object.keys(o.properties)) if (k.includes('_')) fields.add(k.toLowerCase());
    Object.values(o).forEach(walk);
  };
  walk(cueTools.TOOL_SCHEMAS);
  // 도구 설명·지시문에 적힌 나머지(상태값·거절 코드) — 모델이 본 이름이면 말할 수 있다
  const shown = new Set(tokensOf(`${JSON.stringify(cueTools.TOOL_SCHEMAS)} ${cueTools.toolRulesText()}`).filter((x) => !tools.has(x) && !fields.has(x)));
  known = { tools, fields, shown };
  return known;
}

/* ── 질문의 언어 — 판정은 여기 하나(영어 답 지시 cueHelpHints · 이름표 · 서버가 쓰는 문장이 다 이것을 쓴다) ──
 *   2027-01-02: «Turn the attached file «홈페이지 계약서.pdf» …» 처럼 한글 이름이 섞인 영어 질문에 한국어가 섞였다.
 *   따옴표·주소·파일 이름은 빼고 질문 문장만 본다. 가를 수 없게 짧은 말(«Show 이디자 tasks»·«Create 버튼 문구»)은 ko 로 둔다. */
const FILE_EXTS = 'pdf|docx?|xlsx?|pptx?|hwpx?|txt|md|csv|tsv|json|ya?ml|xml|html?|css|sql|log|zip|png|jpe?g|gif|webp|svg|mp[34]|m4a|wav|mov|jsx?|tsx?|py|rb|go|java|sh|php';
const QUOTED_RE = /```[\s\S]*?```|`[^`\n]*`|«[^»]*»|“[^”]*”|‘[^’]*’|「[^」]*」|『[^』]*』|"[^"\n]*"|(?<![A-Za-z가-힣0-9])'[^'\n]*'(?![A-Za-z])/g;
const LINK_RE = /https?:\/\/\S+|\S+@\S+\.\S+/g;
const FILE_NAME_RE = new RegExp(`[^\\s"«»()]+\\.(?:${FILE_EXTS})(?![A-Za-z0-9])`, 'gi');
const EN_FUNC_RE = /^(?:the|a|an|to|is|are|was|were|be|what|who|when|where|which|why|how|please|this|that|these|those|my|me|i|we|our|you|your|it|in|on|at|for|from|of|and|or|with|by|about|into|can|could|would|should|do|does|did|don|doesn|didn|isn|has|have|not|if|any|all|there)$/i;
const EN_START_RE = /^(?:what|who|when|where|which|why|how|please|can|could|would|is|are|do|does|did|show|tell|find|assign|create|make|add|send|summari[sz]e|draft|write|turn|translate|ask|move|schedule|list|give|explain|remind|check|convert|attach|reply)$/i;
// ★ «나·지·이·은·가·해» 는 넣지 않는다 — 사람 이름 끝 글자다(«Assign it to 김유나»)
const KO_END_RE = /(?:줘|주라|세요|까|[가-힣]요|뭐야|이야|거야|니다|한다|된다|있어|없어|했어|됐어|알려|어때|맞아|답해|는|을|를|좀|뭐)[\s.?!~…)]*$/;
function langOf(text) {
  const raw = String(text || '');
  const bare = raw.replace(QUOTED_RE, ' ').replace(LINK_RE, ' ').replace(FILE_NAME_RE, ' ');
  const s = /[A-Za-z가-힣]/.test(bare) ? bare : raw;   // 파일 이름만 친 경우
  if (!/[가-힣]/.test(s)) return /[A-Za-z]{3,}/.test(s) ? 'en' : 'ko';
  if (KO_END_RE.test(s)) return 'ko';
  const en = (s.match(/[A-Za-z]+(?:['’][A-Za-z]+)?/g) || []).map((w) => w.split(/['’]/)[0]);
  const score = en.filter((w) => EN_FUNC_RE.test(w)).length + (/^\s*[A-Za-z]/.test(s) && EN_START_RE.test(en[0]) ? 1 : 0);
  return score >= 2 && en.length > (s.match(/[가-힣]+/g) || []).length ? 'en' : 'ko';
}
function toolLabel(name, lang = 'ko') {
  return (LABELS[name] || ANY_TOOL)[lang === 'en' ? 1 : 0];
}

const IDENT_RE = /[A-Za-z][A-Za-z0-9]*(?:\\?_[A-Za-z0-9]+)+/g;
const FILE_EXT_RE = new RegExp(`^\\.(?:${FILE_EXTS})(?![A-Za-z0-9])`, 'i');
const CODE_ASK_RE = /코드|함수|스크립트|쿼리|스키마|정규식|\b(?:code|function|script|sql|query|schema|api|json|python|javascript|typescript|regex)\b/i;
const tokensOf = (s) => (String(s || '').match(IDENT_RE) || []).map((x) => x.replace(/\\/g, '').toLowerCase());

// ( ?괄호)(`)(functions.)이름(\(\))(`)(괄호)  또는 ``` (코드 칸 경계)
const SCAN_RE = /```|( ?\()?(`?)((?:functions\.)?)(?<![A-Za-z0-9_\\])([A-Za-z][A-Za-z0-9]*(?:\\?_[A-Za-z0-9]+)+)((?:\(\))?)(`?)(\)?)/g;
// 흘릴 때 붙잡아 두는 꼬리 — 이름·주소·괄호가 아직 이어질 수 있는 글자. 다음 글자가 오면 한꺼번에 본다.
const RUN_CH = /[A-Za-z0-9_.\\/:%?=&#~@+\-`()]/;

/**
 * @param {object} o
 * @param {string|string[]} [o.allowText]  사용자가 직접 쓴 글(질문·앞 질문·붙인 파일) — 여기 나온 이름은 그대로 둔다
 * @param {string} [o.fileText]  붙인 파일 글 — 거기 나온 이름도 그대로 둔다(코드를 달라고 한 질문인지는 질문만 보고 정한다)
 * @param {'ko'|'en'} [o.lang]
 */
function createGuard({ allowText = '', fileText = '', lang = 'ko' } = {}) {
  const texts = (Array.isArray(allowText) ? allowText : [allowText]).filter(Boolean).map(String);
  const allow = new Set([...texts, fileText].flatMap(tokensOf));
  const codeAsk = texts.some((t) => CODE_ASK_RE.test(t));
  const codes = new Set();
  let toolUsed = false;
  const i = lang === 'en' ? 1 : 0;

  /** 이 턴의 도구 결과 — 실패 코드를 막을 이름에 더하고, 읽은 파일 글에 있던 이름은 통과시킨다. */
  function noteToolResult(out) {
    toolUsed = true;
    if (!out || typeof out !== 'object') return;
    if (typeof out.content === 'string') tokensOf(out.content).forEach((x) => allow.add(x));
    for (const o of [out, out.error, out.file, out.convert]) {
      if (!o || typeof o !== 'object') continue;
      for (const k of ['code', 'message', 'reason', 'warning', 'hint']) if (typeof o[k] === 'string') tokensOf(o[k]).forEach((x) => codes.add(x));
    }
  }

  function kindOf(name) {
    if (allow.has(name)) return null;
    const { tools, fields, shown } = knownNames();
    if (tools.has(name)) return 'tool';
    if (codes.has(name)) return fields.has(name) ? 'field' : 'code';
    // 코드를 달라고 한 질문의 답에는 user_id·due_date 같은 칸 이름이 정상으로 나온다
    if (toolUsed || !codeAsk) { if (fields.has(name)) return 'field'; if (shown.has(name)) return 'code'; }
    return null;
  }

  /** 조각 하나를 거른다. st.fence = 코드 칸 안인가(조각을 건너 이어진다) */
  function scan(chunk, st) {
    return chunk.replace(SCAN_RE, (whole, open, t1, _fn, ident, _call, t2, close, at) => {
      if (whole === '```') { st.fence = !st.fence; return whole; }
      const name = ident.replace(/\\/g, '').toLowerCase();
      const kind = kindOf(name);
      if (!kind) return whole;
      const after = chunk.slice(at + whole.length);
      const identAt = at + whole.indexOf(ident);
      // 주소·파일 이름의 일부면 그대로(잘라 내면 열리지 않는다)
      const run = (chunk.slice(0, identAt).match(/[^\s"'«»<>()[\]]*$/) || [''])[0];
      if (run.includes('://') || (!t2 && !close && FILE_EXT_RE.test(after))) return whole;
      // 코드를 달라고 한 답의 코드 칸 — 여기서 지은 이름은 아래 설명에서도 그대로 쓴다
      if (st.fence && codeAsk && !toolUsed) { allow.add(name); return whole; }
      const o = open || ''; const c = close || '';
      if (kind !== 'tool' && o && c) return '';                            // «… 안 돼요 (scan_or_empty)» → 괄호째 지운다
      let word = kind === 'tool' ? toolLabel(name, lang) : (kind === 'field' ? ANY_FIELD : ANY_CODE)[i];
      if (kind === 'tool' && !(o && c)) {
        const prev = chunk.slice(0, at).slice(-1) || st.prev || '';
        if (!/[«“"'‘*]/.test(prev)) word = i ? `“${word}”` : `«${word}»`;
      }
      // 짝이 맞는 ` 만 뗀다 — 한쪽만 있으면 바깥 서식의 일부다
      const paired = t1 && t2;
      return `${o}${paired ? '' : t1}${word}${paired ? '' : t2}${c}`;
    });
  }

  /** 다 받은 글 */
  const clean = (text) => scan(String(text || ''), { fence: false, prev: '' });

  /** 흘려 보내는 글 — 이름이 될 수 있는 꼬리는 다음 글자가 올 때까지 내보내지 않는다. 끝까지 남은 꼬리는 done 의 answer 가 채운다. */
  function stream(emit) {
    let buf = ''; let st = { fence: false, prev: '' };
    return {
      push(t) {
        if (!t) return;
        buf += String(t);
        let end = buf.length;
        while (end > 0 && RUN_CH.test(buf[end - 1])) end -= 1;
        if (end > 0 && buf[end - 1] === ' ' && (end === buf.length || buf[end] === '(')) end -= 1;   // « (이름)» 을 괄호째 지울 때 앞 빈칸도 같이
        if (!end) return;
        const part = buf.slice(0, end); buf = buf.slice(end);
        const out = scan(part, st);
        st.prev = part.slice(-1);
        if (out) emit(out);
      },
      reset() { buf = ''; st = { fence: false, prev: '' }; },
    };
  }

  return { clean, stream, noteToolResult };
}

/** 저장된 답·한 번짜리 글 — 질문을 알면 거기 쓴 이름은 남긴다. */
const cleanText = (text, allowText = '') => (text ? createGuard({ allowText, lang: langOf(allowText || text) }).clean(text) : text);

module.exports = { createGuard, cleanText, toolLabel, langOf, knownNames, LABELS, NO_INTERNAL_NAMES_RULE };
