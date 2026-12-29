// PageLinkDialog — «우리 페이지» 작은 창: 주소 복사 · QR · 열어 보기 · 꾸미기 → (2026-11-20)
//
//   설계: docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §7 ② «링크를 바로 아는 자리 3곳» — ⓑ Q sale 머리 · ⓒ 워크스페이스 이름 메뉴.
//   Irene: «어디에서 링크 바로 알게. 그리고 그거 고객들에게 주게.»
// ★ 데이터는 설정 탭과 같은 문(GET /api/businesses/:id/customer-entry — 멤버 이상). 주소를 여기서 만들지 않는다
//   (발급·교체는 오너가 설정 탭에서 — 교체하면 이미 나간 명함 링크가 죽는 무게라 한 곳에 둔다).
import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { navigateTab } from '../../hooks/useChromeNav';
import { apiFetch } from '../../contexts/AuthContext';
import StandardModal from '../Common/StandardModal';
import LinkShareBody, { ShareBtn } from './LinkShareBody';
import { copyText } from '../../utils/shareLink';

type Props = { open: boolean; onClose: () => void; businessId: number };

export default function PageLinkDialog({ open, onClose, businessId }: Props) {
  const { t } = useTranslation('settings');
  const [url, setUrl] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState(false);
  const [sigCopied, setSigCopied] = useState(false);

  useEffect(() => {
    if (!open || !businessId) return;
    let alive = true;
    setLoaded(false); setErr(false);
    (async () => {
      try {
        const r = await apiFetch(`/api/businesses/${businessId}/customer-entry`);
        const j = await r.json().catch(() => null);
        if (!alive) return;
        if (!r.ok || !j?.success) { setErr(true); return; }
        setUrl(j.data?.link?.url || null);
      } catch { if (alive) setErr(true); }
      finally { if (alive) setLoaded(true); }
    })();
    return () => { alive = false; };
  }, [open, businessId]);

  const copySig = async (text: string) => {
    if (!(await copyText(text))) return;   // 주소는 화면에 그대로 보인다
    setSigCopied(true); setTimeout(() => setSigCopied(false), 1600);
  };
  // 사이드바(크롬)에서도 열리게 — 활성 탭 이동
  const goSettings = () => { onClose(); navigateTab('/business/settings/public-page'); };
  const sigLine = url ? `${t('entry.sigPrefix', '문의·상담 예약')}: ${url}` : '';

  return (
    <StandardModal open={open} onClose={onClose} size="sm" title={t('wspage.dialogTitle', '우리 페이지') as string}>
      <Body data-testid="wspage-link-dialog">
        {!loaded ? <Muted>{t('entry.loading', '불러오는 중…')}</Muted>
          : err ? <Muted>{t('wspage.loadErr', '공개 페이지 설정을 불러오지 못했습니다.')}</Muted>
          : url ? (
            <>
              <Muted>{t('wspage.dialogDesc', '고객에게 이 링크를 주세요. 회사 소개·서비스를 보고 바로 문의·상담 예약을 남길 수 있어요.')}</Muted>
              <LinkShareBody url={url} extra={(
                <>
                  <ShareBtn type="button" onClick={() => { void copySig(sigLine); }} data-testid="wspage-link-copy-sig">
                    {sigCopied ? t('entry.copied', '복사됨') : t('entry.copySignature', '메일 서명 한 줄 복사')}
                  </ShareBtn>
                  <ShareBtn type="button" onClick={() => window.open(url, '_blank', 'noopener,noreferrer')} data-testid="wspage-link-open">
                    {t('wspage.open', '열어 보기')}
                  </ShareBtn>
                </>
              )} />
              <LinkBtn type="button" onClick={goSettings} data-testid="wspage-link-settings">{t('wspage.decorate', '페이지 꾸미기 →')}</LinkBtn>
            </>
          ) : (
            <>
              <Muted>{t('wspage.noLink', '아직 우리 페이지 주소가 없어요. 대표가 «공개 페이지» 에서 만들 수 있어요.')}</Muted>
              <ShareBtn type="button" $primary onClick={goSettings} data-testid="wspage-link-create">{t('wspage.makePage', '페이지 만들기 →')}</ShareBtn>
            </>
          )}
      </Body>
    </StandardModal>
  );
}

const Body = styled.div`display:flex;flex-direction:column;gap:12px;align-items:flex-start;`;
const Muted = styled.div`font-size:0.8125rem;color:#64748b;line-height:1.5;`;
const LinkBtn = styled.button`
  border:none;background:none;padding:0;cursor:pointer;color:#0D9488;font-size:0.8125rem;font-weight:600;
  &:hover{text-decoration:underline;}
`;
