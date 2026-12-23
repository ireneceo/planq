// Cue 빈 화면의 시작 단추 — 드로어·메일·채팅이 같이 쓴다 (2026-12-23 · 설계 §5)
//   ★ 대상이 이미 정해진 것(이 메일·이 대화·오늘)만 바로 보낸다. 내용이 필요한 것은 입력칸에 머리말만 채운다 —
//     빈 요청을 보내면 사용 횟수만 쓰고 되묻는 답이 온다.
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

interface Starter { key: string; fill?: boolean; vars?: Record<string, string> }
export interface StarterFile { file_id: number | null; name: string }
interface Props {
  surface: 'drawer' | 'qmail' | 'qtalk';
  /** 메일 첨부 — 있으면 요약·서명 문서 단추가 붙는다 */
  files?: StarterFile[];
  onSend: (text: string) => void;
  onFill: (text: string) => void;
}
const CONVERTIBLE = /\.(pdf|docx)$/i;   // 서버가 글자 그대로 옮길 수 있는 형식(services/fileToDocument)

function startersOf(surface: Props['surface'], files: StarterFile[]): Starter[] {
  if (surface === 'qtalk') return [{ key: 'chatSummary' }, { key: 'chatTasks' }, { key: 'event', fill: true }];
  if (surface === 'drawer') return [{ key: 'today' }, { key: 'task', fill: true }, { key: 'event', fill: true }, { key: 'doc', fill: true }];
  const saved = files.filter((f) => f.file_id); const conv = saved.filter((f) => CONVERTIBLE.test(f.name));
  return [
    { key: 'mailNext' }, { key: 'mailReply' },
    ...(saved.length ? [{ key: 'mailFiles' }] : []),
    // 옮길 수 있는 첨부가 여럿이면 어느 것인지 사람이 정한다 — 첫 이름을 채워만 둔다
    ...(conv.length ? [{ key: 'mailSign', fill: conv.length > 1, vars: { name: conv[0].name } }] : []),
  ];
}

export default function CueStarters({ surface, files = [], onSend, onFill }: Props) {
  const { t } = useTranslation('common');
  return (
    <Row data-testid="cue-starters">
      {startersOf(surface, files).map((s) => (
        <Chip key={s.key} type="button" data-testid={`cue-starter-${s.key}`}
          onClick={() => (s.fill ? onFill : onSend)(t(`cueStarters.${s.key}.text`, s.vars || {}) as string)}>
          {t(`cueStarters.${s.key}.label`) as string}{s.fill ? '…' : ''}
        </Chip>
      ))}
    </Row>
  );
}
const Row = styled.div`display: flex; flex-wrap: wrap; gap: 6px;`;
const Chip = styled.button`
  min-height: 32px; padding: 0 12px; border: 1px solid #E2E8F0; border-radius: 999px;
  background: #FFFFFF; color: #334155; font-size: 0.75rem; font-weight: 600; font-family: inherit; cursor: pointer;
  &:hover { background: #F0FDFA; border-color: #5EEAD4; color: #0F766E; }
  &:focus-visible { outline: 2px solid rgba(20,184,166,0.4); outline-offset: 1px; }
  @media (max-width: 1024px) { min-height: 40px; }
`;
