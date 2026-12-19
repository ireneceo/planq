// 이어지는 업무(바통) — 알림 문구 ko/en (docs/TASK_BATON_DESIGN.md §5-1)
//   제목·본문은 받는 사람 언어로 발송 때 만든다(notify 가 title/body 함수를 lang 으로 부른다).
//   업무 제목은 사람이 쓴 글이 아니라 업무 이름이다 — 기존 업무 알림(«"제목"»)과 같은 수준으로 싣는다.

// 한글 조사 — 마지막 글자 받침으로 고른다. 한글이 아니면(영문·숫자) «을(를)» 처럼 둘 다.
function josa(word, withBatchim, without) {
  const s = String(word || '').trim();
  const ch = s.charCodeAt(s.length - 1);
  if (!(ch >= 0xac00 && ch <= 0xd7a3)) return `${withBatchim}(${without})`;
  return (ch - 0xac00) % 28 ? withBatchim : without;
}
const q = (t) => `«${t}»`;
const qe = (t) => `"${t}"`;
const cut = (t, n = 60) => { const s = String(t || ''); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

/**
 * @param {'open'|'reverted'|'prev_canceled'|'prev_deleted'} kind
 * @param {{ who, prev, next, prevHidden, nextStarted, prevCount, rest }} p
 * @returns {(lang) => {title, body, cta}}
 */
function compose(kind, p) {
  return (lang) => {
    const en = lang === 'en';
    const prev = cut(p.prev); const next = cut(p.next);
    const who = p.who || (en ? 'Someone' : '앞 담당자');
    if (kind === 'open') {
      const title = p.prevHidden
        ? (en ? 'The previous task is finished' : '앞 업무가 끝났습니다')
        : (en ? `${who} finished ${qe(prev)}` : `${who}님이 ${q(prev)}${josa(prev, '을', '를')} 끝냈습니다`);
      const lead = p.prevCount > 1 ? (en ? `All ${p.prevCount} previous tasks are finished. ` : `앞 업무 ${p.prevCount}개가 모두 끝났습니다. `) : '';
      const body = p.nextStarted
        ? (en ? `${lead}Its result is ready for ${qe(next)}.` : `${lead}${q(next)}에 앞 업무 결과를 반영할 수 있습니다.`)
        : (en ? `${lead}You can start ${qe(next)} now.` : `${lead}이제 ${q(next)}${josa(next, '을', '를')} 시작할 수 있습니다.`);
      return { title, body, cta: en ? 'Open task' : '업무 열기' };
    }
    if (kind === 'reverted') {
      const title = p.prevHidden
        ? (en ? 'The previous task was reopened' : '앞 업무가 다시 진행 중으로 돌아갔습니다')
        : (en ? `${qe(prev)} was reopened` : `${q(prev)}${josa(prev, '이', '가')} 다시 진행 중으로 돌아갔습니다`);
      const body = p.nextStarted
        ? (en ? `You've already started ${qe(next)} — please check with the owner of the previous task.` : `${q(next)}${josa(next, '을', '를')} 이미 진행 중이라면 앞 담당자와 확인해 주세요.`)
        : (en ? `Please hold ${qe(next)} until it is finished again.` : `${q(next)}${josa(next, '은', '는')} 앞 업무가 끝날 때까지 기다려 주세요.`);
      return { title, body, cta: en ? 'Open task' : '업무 열기' };
    }
    // 취소·삭제
    const deleted = kind === 'prev_deleted';
    const title = p.prevHidden
      ? (en ? `The previous task was ${deleted ? 'deleted' : 'canceled'}` : `앞 업무가 ${deleted ? '삭제' : '취소'}되었습니다`)
      : (en ? `Previous task ${qe(prev)} was ${deleted ? 'deleted' : 'canceled'}` : `앞 업무 ${q(prev)}${josa(prev, '이', '가')} ${deleted ? '삭제' : '취소'}되었습니다`);
    let body = en ? `Please check whether ${qe(next)} should go ahead.` : `${q(next)}${josa(next, '을', '를')} 그대로 진행할지 확인해 주세요.`;
    if (p.rest) body += en ? ' The other previous tasks are finished, so you can start.' : ' 나머지 앞 업무는 모두 끝나 시작할 수 있습니다.';
    return { title, body, cta: en ? 'Open task' : '업무 열기' };
  };
}

/** 아침 «순서 어긋남» — items [{prev, next, nextWho}] (§5-1 ④) */
function composeSlip(items) {
  return (lang) => {
    const en = lang === 'en';
    const n = items.length;
    const first = items[0];
    const prev = cut(first.prev); const next = cut(first.next);
    if (n === 1) {
      const nw = first.nextWho ? ` (${first.nextWho})` : '';
      return {
        title: en ? `Out of order — ${qe(prev)} isn't finished` : `순서 어긋남 — ${q(prev)}${josa(prev, '이', '가')} 아직 안 끝났습니다`,
        body: first.nextStarted
          ? (en ? `Next task ${qe(next)}${nw} has already started.` : `다음 업무 ${q(next)}${nw}${josa(first.nextWho || next, '이', '가')} 먼저 시작됐습니다.`)
          : (en ? `Next task ${qe(next)}${nw} was due to start.` : `다음 업무 ${q(next)}${nw}의 시작일이 지났습니다.`),
        cta: en ? 'Review' : '확인하기',
      };
    }
    return {
      title: en ? `${n} tasks out of order` : `순서 어긋남 ${n}건`,
      body: en ? `${qe(prev)} and ${n - 1} more — the previous task isn't finished but the next one has started or is due.` : `${q(prev)} 외 ${n - 1}건 — 앞 업무가 안 끝났는데 다음 업무가 먼저 시작됐거나 시작일이 지났습니다.`,
      cta: en ? 'Review' : '확인하기',
    };
  };
}

/** 아침 요약에 합칠 때 한 줄 */
function slipLine(n, lang) { return lang === 'en' ? `${n} out of order` : `순서 어긋남 ${n}건`; }

module.exports = { compose, composeSlip, slipLine, josa };
