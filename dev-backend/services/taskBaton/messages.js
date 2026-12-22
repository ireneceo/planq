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
 * @param {'open'|'prev_canceled'|'prev_deleted'} kind
 * @param {{ who, prev, next, prevHidden, nextStarted, prevCount, rest }} p
 * @returns {(lang) => {title, body, cta}}
 */
function compose(kind, p) {
  return (lang) => {
    const en = lang === 'en';
    const prev = cut(p.prev); const next = cut(p.next);
    if (kind === 'open') {
      // 2026-12-22 Irene 문구: «앞 업무»(○○○)이 끝나 «이 업무»을 시작할 수 있어요 — 푸시 한 줄에 다 보이게 업무 이름은 40자까지
      const pv = cut(p.prev, 40); const nx = cut(p.next, 40);
      const from = p.prevHidden ? (en ? 'The previous task' : '앞 업무') : `${en ? qe(pv) : q(pv)}${p.who ? ` (${p.who})`.replace(/^ /, en ? ' ' : '') : ''}`;
      const ga = p.prevHidden ? '가' : p.who ? josa(p.who, '이', '가') : josa(pv, '이', '가');
      const title = p.nextStarted
        ? (en ? `${from} is finished` : `${from}${ga} 끝났어요`)
        : (en ? `${from} is finished — you can start ${qe(nx)}` : `${from}${ga} 끝나 ${q(nx)}${josa(nx, '을', '를')} 시작할 수 있어요`);
      const lead = p.prevCount > 1 ? (en ? `All ${p.prevCount} previous tasks are finished. ` : `앞 업무 ${p.prevCount}개가 모두 끝났어요. `) : '';
      const body = p.nextStarted
        ? (en ? `${lead}Its result is ready for ${qe(next)}.` : `${lead}${q(next)}에 앞 업무 결과를 반영할 수 있어요.`)
        : (en ? `${lead}It's your turn: ${qe(next)}` : `${lead}이제 ${q(next)} 차례예요.`);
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
        body: first.reason === 'prev_not_closed'
          ? (en ? `Its progress is 100% but it isn't marked done, so ${qe(next)}${nw} is still waiting.` : `진행률은 100%인데 완료를 누르지 않아 ${q(next)}${nw}${josa(first.nextWho || next, '이', '가')} 기다리고 있습니다.`)
          : first.nextStarted
          ? (en ? `Next task ${qe(next)}${nw} has already started.` : `다음 업무 ${q(next)}${nw}${josa(first.nextWho || next, '이', '가')} 먼저 시작됐습니다.`)
          : (en ? `Next task ${qe(next)}${nw} was due to start.` : `다음 업무 ${q(next)}${nw}의 시작일이 지났습니다.`),
        cta: en ? 'Review' : '확인하기',
      };
    }
    return {
      title: en ? `${n} tasks out of order` : `순서 어긋남 ${n}건`,
      body: en ? `${qe(prev)} and ${n - 1} more — the previous task isn't finished but the next one has started, is due, or is waiting for it to be marked done.` : `${q(prev)} 외 ${n - 1}건 — 앞 업무가 완료되지 않았는데 다음 업무가 먼저 시작됐거나 시작일이 지났거나 기다리고 있습니다.`,
      cta: en ? 'Review' : '확인하기',
    };
  };
}

/** «완료 부탁» — 앞 담당자에게(2026-12-22). next 를 못 보는 사람에겐 이름 없이. */
function composeNudge({ prev, next, nextHidden, who }) {
  return (lang) => {
    const en = lang === 'en';
    const pv = cut(prev, 40);
    const by = who || (en ? 'A teammate' : '동료');
    return {
      title: en ? `Please mark ${qe(pv)} as done` : `${q(pv)} 완료 부탁드려요`,
      body: nextHidden
        ? (en ? `${by} is waiting to start the next task. If it's finished, please mark it done.` : `${by}님이 다음 업무를 기다리고 있어요. 끝났으면 완료를 눌러 주세요.`)
        : (en ? `${by} sent this so ${qe(cut(next))} can go ahead. If it's finished, please mark it done.` : `${by}님이 보냈어요 — 이 업무가 끝나야 ${q(cut(next))} 차례가 돼요. 끝났으면 완료를 눌러 주세요.`),
      cta: en ? 'Open task' : '업무 열기',
    };
  };
}

/** 아침 요약에 합칠 때 한 줄 */
function slipLine(n, lang) { return lang === 'en' ? `${n} out of order` : `순서 어긋남 ${n}건`; }

module.exports = { compose, composeSlip, composeNudge, slipLine, josa };
