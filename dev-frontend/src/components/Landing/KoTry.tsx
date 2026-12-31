// 한국어 홈 «직접 눌러 보는 칸» — 받은 부탁을 붙여 넣으면 할 일로 바뀐다 (docs/HOME_TRY_DESIGN.md)
//   ★ 적은 글은 이 화면의 상태에만 있다 — localStorage·sessionStorage·주소·집계에 넣지 않는다. 나가는 곳은 /api/home-try 하나.
//   ★ <form>·name 을 쓰지 않는다 — 홈에는 광고 태그가 실리고, 태그의 폼 수집이 입력값을 읽을 수 있다.
//   ★ 문구는 Irene 글자 그대로. 한도·실패일 때만 준비된 결과를 «예시» 라고 적어 보여 준다.
import { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import config from '../../../../dev-backend/config/homeTry.json';
import { Reveal } from './Reveal';
import { Container, FillCta } from './homeParts';
import { Head, Part, Badge } from './homeKoSections';
import { LT } from './landingType';

interface Task { title: string; due_date: string | null; due_in: number | null }
interface Row { title: string; due?: string }
type Result = { example: boolean; rows: Row[] };

const MAX_CHARS = 500;
const WAIT_MS = 13_000;
const EXAMPLES = config.examples.filter((e) => e.text);
const isDevHost = () => /^(dev\.|localhost$|127\.)/.test(window.location.hostname);
const isOpen = () => isDevHost() || (!!config.openAt && Date.now() >= Date.parse(config.openAt));

export function KoTry() {
  const { t } = useTranslation('landing');
  const [text, setText] = useState(EXAMPLES[0]?.text || '');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const run = useRef<AbortController | null>(null);
  useEffect(() => () => run.current?.abort(), []);
  if (!isOpen()) return null;

  const dueText = (task: Task): string | undefined => {
    if (!task.due_date || task.due_in === null) return undefined;
    const [y, m, d] = task.due_date.split('-').map(Number);
    if (task.due_in === 0) return t('homeKo.try.today') as string;
    if (task.due_in < 7) return (t('homeKo.try.weekday', { returnObjects: true }) as string[])[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    return t('homeKo.try.date', { m, d }) as string;
  };
  const edit = (v: string) => { run.current?.abort(); run.current = null; setBusy(false); setResult(null); setText(v); };

  const submit = async () => {
    if (busy || !text.trim()) return;
    const ctl = new AbortController(); run.current = ctl;
    const timer = window.setTimeout(() => ctl.abort('timeout'), WAIT_MS);
    setBusy(true); setResult(null);
    let next: Result = { example: true, rows: t('homeKo.try.sample', { returnObjects: true }) as Row[] };
    try {
      const r = await fetch('/api/home-try', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', body: JSON.stringify({ text }), signal: ctl.signal });
      const data = r.ok ? (await r.json())?.data : null;
      if (Array.isArray(data?.tasks)) next = { example: false, rows: (data.tasks as Task[]).map((task) => ({ title: task.title, due: dueText(task) })) };
    } catch { /* 끊김·시간 넘음 → 예시 */ } finally { window.clearTimeout(timer); }
    if (run.current !== ctl) return;   // 그 사이 글을 고쳤다 — 옛 답은 버린다
    run.current = null; setBusy(false); setResult(next);
  };

  return (
    <Part $bg="bg" data-testid="home-try">
      <Container>
        <Head title={t('homeKo.try.title')} desc={t('homeKo.try.desc') as string} />
        {/* ★ «저장하지 않습니다» 와 한 몸 — 이 줄 없이 위 문장만 두지 않는다(OpenAI 최대 30일 보관) */}
        <Fact data-testid="home-try-fact">{t('homeKo.try.fact')}</Fact>
        <Reveal>
          <Grid>
            <div>
              <Chips>
                {EXAMPLES.map((e) => <Chip key={e.key} type="button" aria-pressed={text === e.text} data-testid={`home-try-ex-${e.key}`} onClick={() => edit(e.text)}>{t(`homeKo.try.examples.${e.key}`)}</Chip>)}
              </Chips>
              {/* draft-exempt: 방문자가 적은 글은 이 기기에도 남기지 않는다 */}
              <Input value={text} maxLength={MAX_CHARS} rows={5} autoComplete="off" aria-label={t('homeKo.try.title') as string} data-testid="home-try-input" onChange={(e) => edit(e.target.value)} />
              <Go type="button" disabled={busy || !text.trim()} aria-busy={busy} data-testid="home-try-go" onClick={() => { void submit(); }}>{busy && <Spin aria-hidden />}{t('homeKo.try.button')}</Go>
            </div>
            <Out aria-live="polite" data-testid="home-try-out" $on={!!result}>
              {result && (
                <>
                  <OutHead>{result.example && <Badge data-testid="home-try-example">{t('homeKo.examples.badge')}</Badge>}<Count data-testid="home-try-count">{t('homeKo.try.count', { n: result.rows.length })}</Count></OutHead>
                  <List>
                    {result.rows.map((r, i) => (
                      <li key={`${i}-${r.title}`} data-testid="home-try-task"><Name>{r.title}</Name><Meta>{r.due || t('homeKo.try.ask')}</Meta></li>
                    ))}
                  </List>
                  {result.rows.length > 0 && <After>{t('homeKo.try.after')}</After>}
                  <FillCta to="/register" data-testid="home-try-start">{t('homeKo.try.cta')}</FillCta>
                </>
              )}
            </Out>
          </Grid>
        </Reveal>
      </Container>
    </Part>
  );
}

// ─── styled ───
const Fact = styled.p`margin: 8px 0 0; ${LT.small} line-height: 1.6; color: #64748B; word-break: keep-all;`;
const Grid = styled.div`
  margin-top: 28px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 32px; align-items: start;
  @media (max-width: 900px) { grid-template-columns: minmax(0, 1fr); gap: 20px; }
  @media (max-width: 640px) { margin-top: 22px; }
`;
const Chips = styled.div`display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px;`;
const Chip = styled.button`
  min-height: 40px; padding: 8px 16px; border-radius: 999px; border: 1px solid #CBD5E1; background: #FFFFFF; color: #334155;
  font-family: inherit; ${LT.small} font-weight: 600; cursor: pointer;
  &[aria-pressed='true'] { border-color: #0F766E; background: #F0FDFA; color: #0F766E; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;
const Input = styled.textarea`
  display: block; width: 100%; box-sizing: border-box; resize: vertical; padding: 16px 18px; border-radius: 14px; border: 1px solid #CBD5E1;
  background: #FFFFFF; color: #0F172A; font-family: inherit; ${LT.body} line-height: 1.7;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
`;
const Go = styled.button`
  margin-top: 14px; display: inline-flex; align-items: center; justify-content: center; gap: 10px; padding: 16px 32px; border: 0; border-radius: 999px;
  background: #0F766E; color: #FFFFFF; font-family: inherit; ${LT.body} font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { background: #115E59; }
  &:disabled { opacity: 0.6; cursor: default; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
  @media (max-width: 640px) { width: 100%; }
`;
const Spin = styled.span`
  width: 1em; height: 1em; border-radius: 50%; border: 2px solid rgba(255,255,255,0.4); border-top-color: #FFFFFF; animation: koTrySpin 0.8s linear infinite;
  @keyframes koTrySpin { to { transform: rotate(360deg); } }
`;
const Out = styled.div<{ $on: boolean }>`
  min-width: 0; min-height: 214px; box-sizing: border-box; padding: 24px; border-radius: 16px;
  border: 1px ${(p) => (p.$on ? 'solid #99F6E4' : 'dashed #CBD5E1')}; background: ${(p) => (p.$on ? '#F0FDFA' : 'transparent')};
  @media (max-width: 900px) { ${(p) => !p.$on && 'display: none;'} min-height: 0; }
  @media (max-width: 640px) { padding: 20px; & > a { display: block; text-align: center; padding: 14px 20px; } }
`;
const OutHead = styled.div`display: flex; align-items: center; gap: 10px;`;
const Count = styled.p`margin: 0; ${LT.card} font-weight: 700; color: #0F172A;`;
const List = styled.ul`
  margin: 14px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 10px;
  li { padding: 14px 16px; border-radius: 12px; background: #FFFFFF; border: 1px solid #E2E8F0; min-width: 0; }
`;
const Name = styled.p`margin: 0; ${LT.body} font-weight: 700; color: #0F172A; overflow-wrap: anywhere;`;
const Meta = styled.p`margin: 4px 0 0; ${LT.small} color: #475569; word-break: keep-all;`;
const After = styled.p`margin: 18px 0; ${LT.body} font-weight: 600; line-height: 1.6; color: #0F766E; word-break: keep-all;`;
