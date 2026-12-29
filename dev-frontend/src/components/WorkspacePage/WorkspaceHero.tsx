// WorkspaceHero — 회사의 얼굴 카드: 브랜드색 띠 · 로고 · 이름 · 한 줄 소개 · 업종/지역 칩 · 행동 버튼
//   (docs/CLIENT_COMPANY_PAGE_DESIGN.md §2.3 — 고객 «회사 소개» /home · 공개 주소 /w · 설정 미리 보기가 같은 한 벌)
// ★ 표시만 한다 — 값은 서버가 준 그대로(가린 것은 null 로 온다). 버튼은 부르는 화면이 넣는다.
// ★ 폭은 화면이 아니라 **이 카드의 폭**으로 가른다 — 설정 미리 보기는 넓은 화면에서도 420px 이다.
import type { ReactNode } from 'react';
import styled from 'styled-components';
import { brandTone, type BrandTone } from '../../utils/brandTone';

type Props = {
  name: string; logoUrl?: string | null; color?: string | null; tagline?: string | null;
  sector?: string | null; region?: string | null; actions?: ReactNode;
  /** 화면의 대표 제목이면 h1(공개 주소), 아니면 h2 */
  heading?: 'h1' | 'h2';
  'data-testid'?: string;
};

export default function WorkspaceHero({ name, logoUrl, color, tagline, sector, region, actions, heading = 'h2', ...rest }: Props) {
  const tone = brandTone(color);
  return (
    <Box data-testid={rest['data-testid'] || 'workspace-hero'}>
      <Card>
        <Band $tone={tone} aria-hidden />
        <Inner>
          {logoUrl
            ? <Logo src={`${logoUrl}?w=160`} alt="" />
            : <Initial $tone={tone} aria-hidden data-testid="workspace-hero-initial">{name.trim().charAt(0).toUpperCase()}</Initial>}
          <Row>
            <Text>
              <Name as={heading}>{name}</Name>
              {tagline && <Tagline>{tagline}</Tagline>}
              {(sector || region) && (
                <Chips data-testid="workspace-hero-chips">
                  {sector && <Chip>{sector}</Chip>}
                  {region && <Chip>{region}</Chip>}
                </Chips>
              )}
            </Text>
            {actions && <Actions>{actions}</Actions>}
          </Row>
        </Inner>
      </Card>
    </Box>
  );
}

const NARROW = '@container wshero (max-width:560px)';
const WIDE = '@container wshero (min-width:820px)';
const Box = styled.div`container:wshero / inline-size;min-width:0;`;
const Card = styled.header`background:#fff;border:1px solid #E2E8F0;border-radius:16px;overflow:hidden;`;
const Band = styled.div<{ $tone: BrandTone }>`
  height:72px;background:linear-gradient(135deg, ${(p) => p.$tone.tintStrong}, ${(p) => p.$tone.tintSoft});
  ${NARROW}{ height:56px; }
`;
const Inner = styled.div`padding:0 24px 20px;${NARROW}{ padding:0 16px 16px; }`;
const Logo = styled.img`
  position:relative;display:block;width:72px;height:72px;margin-top:-36px;box-sizing:border-box;
  border-radius:16px;border:3px solid #fff;background:#fff;object-fit:contain;box-shadow:0 1px 3px rgba(15,23,42,0.12);
  ${NARROW}{ width:56px;height:56px;margin-top:-28px; }
`;
const Initial = styled.span<{ $tone: BrandTone }>`
  position:relative;display:flex;align-items:center;justify-content:center;width:72px;height:72px;margin-top:-36px;box-sizing:border-box;
  border-radius:16px;border:3px solid #fff;font-size:1.5rem;font-weight:800;box-shadow:0 1px 3px rgba(15,23,42,0.12);
  background:${(p) => p.$tone.solid};color:${(p) => p.$tone.onSolid};
  ${NARROW}{ width:56px;height:56px;margin-top:-28px; }
`;
const Row = styled.div`
  display:flex;flex-direction:column;gap:16px;margin-top:12px;
  ${WIDE}{ flex-direction:row;align-items:flex-end;justify-content:space-between;gap:24px; }
`;
const Text = styled.div`min-width:0;`;
const Name = styled.h2`
  margin:0;font-size:1.5rem;font-weight:800;line-height:1.3;color:#0F172A;letter-spacing:-0.3px;word-break:keep-all;overflow-wrap:anywhere;
  ${NARROW}{ font-size:1.25rem; }
`;
const Tagline = styled.p`margin:4px 0 0;font-size:0.9375rem;line-height:1.5;color:#475569;overflow-wrap:anywhere;`;
const Chips = styled.div`display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;`;
const Chip = styled.span`
  display:inline-flex;align-items:center;padding:4px 10px;line-height:1.35;border-radius:999px;
  background:#F1F5F9;color:#475569;font-size:0.75rem;font-weight:600;
`;
const Actions = styled.div`
  display:flex;flex-wrap:wrap;gap:8px;flex-shrink:0;
  ${NARROW}{ flex-wrap:nowrap; }
`;
/** 머리 카드의 버튼 — 회사색을 쓰지 않는다(3톤 규칙) */
export const HeroBtn = styled.button<{ $primary?: boolean }>`
  display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:0 18px;border-radius:10px;cursor:pointer;
  font-size:0.9375rem;font-weight:700;white-space:nowrap;
  border:1px solid ${(p) => (p.$primary ? '#14B8A6' : '#CBD5E1')};
  background:${(p) => (p.$primary ? '#14B8A6' : '#fff')};color:${(p) => (p.$primary ? '#fff' : '#334155')};
  &:hover:not(:disabled){ ${(p) => (p.$primary ? 'background:#0D9488;border-color:#0D9488;' : 'border-color:#14B8A6;')} }
  &:disabled{cursor:default;}
  &:focus-visible{outline:2px solid #0D9488;outline-offset:2px;}
  ${NARROW}{ flex:1;padding:0 10px; }
`;
/** 좁으면 아이콘만 남는 버튼(링크 공유) */
export const HeroIconBtn = styled(HeroBtn)`
  ${NARROW}{ flex:0 0 44px;padding:0; > span{ display:none; } }
`;
