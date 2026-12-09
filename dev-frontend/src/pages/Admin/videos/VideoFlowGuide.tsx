// 영상 공방 머리 — «영상이 어떻게 흘러가는지» 네 칸 안내(계획표 → 자동 제작 → 링크 대기 → 발행됨).
//   2026-12-09 Irene «왜 이렇게 뜬금없이 전후 연결이 없이 UI가 이해 안가는 거야» — 칸(탭)만 있고
//   무엇을 어디서 하는지가 화면에 없었다. 각 칸 = 그 탭으로 가는 단추 · 지금 칸 강조 · 할 사람(자동/내가) 표시.
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

type Tab = 'plan' | 'await' | 'review' | 'published';
interface Props { tab: Tab; counts: Record<Tab, number>; onTab: (k: Tab) => void }

const STEPS: { key: Tab; who: 'me' | 'auto' }[] = [
  { key: 'plan', who: 'auto' },
  { key: 'await', who: 'me' },
  { key: 'published', who: 'auto' },
];

export default function VideoFlowGuide({ tab, counts, onTab }: Props) {
  const { t } = useTranslation('admin');
  return (
    <Wrap data-testid="video-flow">
      {STEPS.map((s, i) => (
        <Step key={s.key} type="button" $active={tab === s.key} onClick={() => onTab(s.key)} data-testid={`video-flow-${s.key}`}>
          <Head>
            <Num aria-hidden>{i + 1}</Num>
            <Name>{t(`video.flow.${s.key}.name`)}</Name>
            <Count>{counts[s.key]}</Count>
            <Who $me={s.who === 'me'}>{t(`video.flow.who.${s.who}`)}</Who>
          </Head>
          <Desc>{t(`video.flow.${s.key}.desc`)}</Desc>
        </Step>
      ))}
    </Wrap>
  );
}

const Wrap = styled.div`
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-bottom: 12px;
  @media (max-width: 720px) { grid-template-columns: 1fr; }
`;
const Step = styled.button<{ $active: boolean }>`
  display: flex; flex-direction: column; gap: 4px; min-width: 0; padding: 10px 12px; border-radius: 10px; text-align: left; font: inherit; cursor: pointer;
  background: ${(p) => (p.$active ? '#F0FDFA' : '#fff')};
  border: 1px solid ${(p) => (p.$active ? '#14B8A6' : '#E2E8F0')};
  &:hover { border-color: #5EEAD4; }
`;
const Head = styled.div`display: flex; align-items: center; gap: 6px; min-width: 0;`;
const Num = styled.span`flex: none; width: 20px; height: 20px; border-radius: 50%; background: #0D9488; color: #fff; font-size: 0.75rem; font-weight: 700; display: inline-flex; align-items: center; justify-content: center;`;
const Name = styled.span`font-size: 0.875rem; font-weight: 700; color: #0F172A;`;
const Count = styled.span`font-size: 0.8125rem; font-weight: 600; color: #0D9488;`;
const Who = styled.span<{ $me: boolean }>`
  margin-left: auto; flex: none; padding: 1px 8px; border-radius: 999px; font-size: 0.6875rem; font-weight: 600;
  background: ${(p) => (p.$me ? '#FFF1F2' : '#F1F5F9')}; color: ${(p) => (p.$me ? '#BE123C' : '#475569')};
`;
const Desc = styled.span`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
