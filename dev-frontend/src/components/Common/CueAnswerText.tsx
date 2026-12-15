// components/Common/CueAnswerText.tsx — Cue 답 글을 서식으로 그린다 (2026-12-15).
//
// Irene: *"****** 이런 거 제대로 적용 하나도 안되니 봐줘. 그리고 복사해야 할 부분은 복사하게 줘야지 긁어서 쓰게 주면 어떻게 해."*
// 여태 답을 pre-wrap 평문으로 그려 **굵게**·`코드`·```코드 칸``` 이 기호째 보였다.
//
// ★ HTML 을 만들지 않는다(dangerouslySetInnerHTML 0) — 답에는 워크스페이스 자료·붙인 파일 내용이 섞여 들어오므로
//   글을 React 요소로만 만든다. 링크는 http(s) 만 · 새 탭 · noopener.
// 다루는 것(모델에게 허락한 서식과 같은 범위 — services/cuePrompts.js FORMAT_RULE):
//   ```코드 칸``` → 복사 단추 · `짧은 값` · **굵게** · # 제목 → 굵은 줄 · - / • / * 목록 · 1. 번호 · [이름](주소) · 맨 주소.
// 흘려 받는 중(닫는 ``` 가 아직 안 옴)이면 남은 글을 코드 칸으로 본다 — 끝나면 같은 글로 다시 그린다.
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';

type Seg = { kind: 'text'; text: string } | { kind: 'code'; lang: string; text: string };

/** 글을 코드 칸과 나머지로 나눈다. */
export function splitFences(src: string): Seg[] {
  const out: Seg[] = [];
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  let buf: string[] = [];
  let code: { lang: string; lines: string[]; indent: number } | null = null;
  const flushText = () => { if (buf.length) { out.push({ kind: 'text', text: buf.join('\n') }); buf = []; } };
  for (const line of lines) {
    const fence = /^(\s{0,4})```\s*([\w+#.-]*)\s*$/.exec(line);
    if (code) {
      if (/^\s{0,4}```\s*$/.test(line)) { out.push({ kind: 'code', lang: code.lang, text: code.lines.join('\n') }); code = null; }
      else code.lines.push(line.slice(Math.min(code.indent, (/^ */.exec(line) || [''])[0].length)));   // 목록 안에서 들여 쓴 코드 칸 — 펜스만큼 덜어 낸다
    } else if (fence) {
      flushText();
      code = { lang: fence[2] || '', lines: [], indent: fence[1].length };
    } else buf.push(line);
  }
  if (code) out.push({ kind: 'code', lang: code.lang, text: code.lines.join('\n') });
  flushText();
  return out;
}

function safeHref(u: string): string | null {
  try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.toString() : null; } catch { return null; }
}

// 줄 안 서식 — `코드` · **굵게** · [이름](주소) · 맨 주소. 앞에서부터 가장 먼저 맞는 것을 쓴다.
const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*)|(\[[^\]\n]+\]\(https?:\/\/[^)\s]+\))|(https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"’”])/g;

export function renderInline(text: string, keyBase = 'i'): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0; let k = 0;
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    const tok = m[0];
    const key = `${keyBase}-${k++}`;
    if (m[1]) out.push(<InlineCode key={key}>{tok.slice(1, -1)}</InlineCode>);
    else if (m[2]) out.push(<strong key={key}>{renderInline(tok.slice(2, -2), key)}</strong>);
    else if (m[3]) {
      const mm = /^\[([^\]]+)\]\((.+)\)$/.exec(tok);
      const href = mm ? safeHref(mm[2]) : null;
      out.push(href ? <A key={key} href={href} target="_blank" rel="noopener noreferrer">{mm![1]}</A> : tok);
    } else {
      const href = safeHref(tok);
      out.push(href ? <A key={key} href={href} target="_blank" rel="noopener noreferrer">{tok}</A> : tok);
    }
    last = at + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function TextBlock({ text, idx }: { text: string; idx: number }) {
  const rows: ReactNode[] = [];
  let inItem = false;   // 바로 앞이 목록 줄이면 들여 쓴 다음 줄은 그 항목의 이어지는 줄이다
  text.split('\n').forEach((raw, i) => {
    const key = `${idx}-${i}`;
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) { inItem = false; rows.push(<Gap key={key} />); return; }
    const h = /^\s{0,3}#{1,6}\s+(.*)$/.exec(line);
    if (h) { rows.push(<Heading key={key}>{renderInline(h[1].replace(/\*\*/g, ''), key)}</Heading>); return; }
    const bullet = /^(\s*)(?:[-*•·])\s+(.*)$/.exec(line);
    if (bullet) {
      inItem = true;
      rows.push(<Item key={key} $indent={Math.min(2, Math.floor(bullet[1].length / 2))}><Mark>•</Mark><span>{renderInline(bullet[2], key)}</span></Item>);
      return;
    }
    const num = /^(\s*)(\d{1,3})[.)]\s+(.*)$/.exec(line);
    if (num) {
      inItem = true;
      rows.push(<Item key={key} $indent={Math.min(2, Math.floor(num[1].length / 2))}><Mark>{num[2]}.</Mark><span>{renderInline(num[3], key)}</span></Item>);
      return;
    }
    if (/^\s{0,3}(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { rows.push(<Gap key={key} />); return; }
    const cont = inItem && /^\s{2,}/.test(line);
    if (!cont) inItem = false;
    rows.push(<Line key={key} $cont={cont}>{renderInline(line.trim(), key)}</Line>);
  });
  return <>{rows}</>;
}

function CodeBlock({ text, lang }: { text: string; lang: string }) {
  const { t } = useTranslation('common');
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1500);
    } catch { /* 복사 권한이 없는 환경 — 글은 칸 안에서 고를 수 있다 */ }
  };
  return (
    <CodeWrap data-testid="cue-code-block">
      <CodeHead>
        <CodeLang>{lang}</CodeLang>
        <CopyBtn type="button" onClick={copy} data-testid="cue-code-copy">
          {copied ? t('qhelper.codeCopied', '복사됨') : t('qhelper.codeCopy', '복사')}
        </CopyBtn>
      </CodeHead>
      <Pre>{text}</Pre>
    </CodeWrap>
  );
}

export default function CueAnswerText({ text, testId }: { text: string; testId?: string }) {
  const segs = splitFences(text || '');
  return (
    <Wrap data-testid={testId}>
      {segs.map((s, i) => (
        <Fragment key={i}>
          {s.kind === 'code' ? <CodeBlock text={s.text} lang={s.lang} /> : <TextBlock text={s.text.replace(/^\n+|\n+$/g, '')} idx={i} />}
        </Fragment>
      ))}
    </Wrap>
  );
}

const Wrap = styled.div`
  font-size: 0.8125rem; color: #0F172A; line-height: 1.55;
  flex: 1; min-width: 0; word-break: break-word;
  display: flex; flex-direction: column;
  strong { font-weight: 700; }
`;
const Line = styled.div<{ $cont?: boolean }>`padding-left: ${p => (p.$cont ? 18 : 0)}px;`;
const Gap = styled.div`height: 6px;`;
const Heading = styled.div`font-weight: 700; margin-top: 2px;`;
const Item = styled.div<{ $indent: number }>`
  display: flex; gap: 6px; padding-left: ${p => p.$indent * 14}px;
  & > span:last-child { min-width: 0; flex: 1; }
`;
const Mark = styled.span`flex-shrink: 0; min-width: 12px; color: #64748B; font-variant-numeric: tabular-nums;`;
const InlineCode = styled.code`
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.75rem;
  background: rgba(15, 23, 42, 0.06); border-radius: 4px; padding: 1px 4px;
`;
const A = styled.a`color: #0F766E; text-decoration: underline; word-break: break-all;`;
const CodeWrap = styled.div`
  margin: 4px 0; border: 1px solid #E2E8F0; border-radius: 8px; background: #F8FAFC; overflow: hidden;
`;
const CodeHead = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 2px 4px 2px 10px; border-bottom: 1px solid #E2E8F0; background: #F1F5F9;
`;
const CodeLang = styled.span`font-size: 0.6875rem; color: #64748B;`;
const CopyBtn = styled.button`
  min-height: 32px; padding: 0 10px; border-radius: 6px; cursor: pointer;
  border: 1px solid #CBD5E1; background: #fff; color: #0F172A; font-size: 0.75rem; font-weight: 600;
  &:hover { background: #F0FDFA; border-color: #99F6E4; color: #0F766E; }
`;
const Pre = styled.pre`
  margin: 0; padding: 8px 10px; overflow-x: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.75rem; line-height: 1.5;
  white-space: pre; color: #0F172A;
`;
