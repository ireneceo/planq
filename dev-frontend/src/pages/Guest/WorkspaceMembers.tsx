// 공개 페이지·창구·고객 홈·설정 미리 보기의 «멤버 소개» — 한 벌 (docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §12)
//   대표가 켜고 본인이 자기 명함을 올린 사람만 온다(서버 services/workspaceMembersPublic). 화면은 고르지 않는다.
//   ★ 사람 이름은 검색 결과 요약에 쓰이지 않게 `data-nosnippet`. 연락처는 여기 없고 [명함 보기](/c/<토큰>, 검색 차단)에 있다.
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { apiFetch } from '../../contexts/AuthContext';
import { usePublicRevalidate } from '../../hooks/usePublicRevalidate';

export type PublicMember = {
  name: string; name_en: string | null; job_title: string | null; department: string | null; intro: string | null;
  has_photo: boolean; photo_ver: number; card_token: string;
};

const FIRST = 8;

/** 멤버 목록 읽기 — 실패하면 보던 것을 그대로 둔다(소개는 부가 정보라 오류 화면을 띄우지 않는다). */
export function useWorkspaceMembers(url: string | null, authed = false) {
  const [items, setItems] = useState<PublicMember[]>([]);
  const [consented, setConsented] = useState<number | null>(null);
  const load = useCallback(async () => {
    if (!url) return;
    try {
      const r = await (authed ? apiFetch(url) : fetch(url));
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) return;
      setItems(Array.isArray(j.data?.items) ? j.data.items : []);
      setConsented(typeof j.data?.consented === 'number' ? j.data.consented : null);
    } catch { /* 네트워크 — 다음 재조회에서 */ }
  }, [url, authed]);
  useEffect(() => { void load(); }, [load]);
  usePublicRevalidate(load, { enabled: !!url });
  return { items, consented, reload: load };
}

export default function WorkspaceMembers({ items }: { items: PublicMember[] }) {
  const { t, i18n } = useTranslation('guest');
  const [all, setAll] = useState(false);
  const en = (i18n.language || '').startsWith('en');
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, FIRST);
  return (
    <Wrap data-testid="entry-sec-members" data-nosnippet="">
      <Title>{t('entry.members', { defaultValue: '멤버' })}</Title>
      <Grid>
        {shown.map((m) => {
          const name = (en && m.name_en) || m.name;
          const role = [m.department, m.job_title].filter(Boolean).join(' · ');
          return (
            <Item key={m.card_token} href={`/c/${m.card_token}`} target="_blank" rel="noopener nofollow" data-testid="entry-member"
              aria-label={t('entry.memberCardAria', { name, defaultValue: '{{name}} 명함 보기' }) as string}>
              {m.has_photo
                ? <Photo src={`/api/name-cards/public/${m.card_token}/photo?v=${m.photo_ver}`} alt="" loading="lazy" />
                : <Initial aria-hidden>{name.charAt(0)}</Initial>}
              <Text>
                <Name>{name}</Name>
                {role && <Role>{role}</Role>}
                {m.intro && <Intro>{m.intro}</Intro>}
                <Go>{t('entry.memberCard', { defaultValue: '명함 보기' })}</Go>
              </Text>
            </Item>
          );
        })}
      </Grid>
      {!all && items.length > FIRST && (
        <More type="button" onClick={() => setAll(true)} data-testid="entry-members-all">
          {t('entry.membersAll', { count: items.length, defaultValue: '멤버 {{count}}명 모두 보기' })}
        </More>
      )}
    </Wrap>
  );
}

const Wrap = styled.div`display:flex;flex-direction:column;gap:8px;`;
const Title = styled.div`font-size:0.6875rem;font-weight:600;color:#94a3b8;letter-spacing:-0.1px;`;
const Grid = styled.div`display:grid;gap:10px;grid-template-columns:repeat(auto-fill, minmax(220px, 1fr));`;
const Item = styled.a`
  display:flex;align-items:flex-start;gap:12px;min-width:0;padding:12px 14px;background:#fff;border:1px solid #E2E8F0;border-radius:12px;
  text-decoration:none;color:inherit;
  &:hover{border-color:#14B8A6;}
  &:focus-visible{outline:2px solid #0D9488;outline-offset:2px;}
`;
const Photo = styled.img`width:48px;height:48px;border-radius:50%;object-fit:cover;flex-shrink:0;background:#F1F5F9;`;
const Initial = styled.span`width:48px;height:48px;border-radius:50%;flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;
  background:#F0FDFA;color:#0F766E;font-size:1.125rem;font-weight:700;`;
const Text = styled.div`display:flex;flex-direction:column;gap:2px;min-width:0;`;
const Name = styled.div`font-size:0.875rem;font-weight:700;color:#0F172A;overflow-wrap:anywhere;`;
const Role = styled.div`font-size:0.75rem;color:#475569;overflow-wrap:anywhere;`;
const Intro = styled.div`font-size:0.75rem;color:#64748B;line-height:1.5;overflow-wrap:anywhere;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;`;
const Go = styled.span`margin-top:2px;font-size:0.75rem;font-weight:700;color:#0D9488;`;
const More = styled.button`align-self:flex-start;min-height:36px;padding:0 14px;border-radius:8px;cursor:pointer;border:1px solid #CBD5E1;background:#fff;
  color:#334155;font-size:0.75rem;font-weight:700;&:hover{border-color:#14B8A6;color:#0D9488;}&:focus-visible{outline:2px solid #0D9488;outline-offset:2px;}`;
