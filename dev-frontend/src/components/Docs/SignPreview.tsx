// 서명 요청 «미리보기» — 받는 사람이 볼 문서 · 서명 뒤 모습 · 나갈 메일 (2026-12-29)
//
// Irene: *"다 미리보기가 있어서 문서가 어떻게 보내지는지 알아야지 서명요청 보내기를 바로 누르지"*
//   그림은 서버가 실제와 같은 함수로 만든다(services/signaturePreview). 화면 틀도 받는 사람 화면(PublicSignPage)의 조각을 그대로 쓴다.
//   창 위에 창을 또 띄우지 않는다 — 3단계 안에 작게(full=false) 보이고, 크게 볼 때는 같은 창이 넓어진다(full).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { fetchSignaturePreview, type SignaturePreview, type SignaturePreviewSigner } from '../../services/posts';
import { sanitizeRichText } from '../../utils/sanitizeHtml';
import { DocBody, SignedHtml } from '../../pages/QDocs/PublicSignPage.styles';
import PlanQSelect, { type PlanQSelectOption } from '../Common/PlanQSelect';

interface Props {
  postId: number;
  signers: SignaturePreviewSigner[];
  kind: 'sign' | 'confirm';
  note: string;
  expiresInDays: number;
  full: boolean;
  /** 처음부터 서명 자리로 내려가 보인다 — 1·2단계의 «어디에 들어가나» */
  startAtSpot?: boolean;
  onExpand?: () => void;
}
type Tab = 'doc' | 'signed' | 'mail';

const SignPreview: React.FC<Props> = ({ postId, signers, kind, note, expiresInDays, full, startAtSpot = false, onExpand }) => {
  const { t } = useTranslation('qdocs');
  const [tab, setTab] = useState<Tab>('doc');
  // 누구 화면인가 — 기본은 첫 받는 쪽(메일을 받는 사람). 모두 우리 쪽이면 첫 사람
  const [picked, setPicked] = useState<number | null>(null);
  const firstThem = signers.findIndex((s) => s.party !== 'us');
  const viewer = picked != null && picked < signers.length ? picked : Math.max(0, firstThem);
  const [data, setData] = useState<SignaturePreview | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const mailRef = useRef<HTMLIFrameElement | null>(null);

  // 글자를 치는 동안 매번 부르지 않는다. 앞 응답이 늦게 와서 뒤 것을 덮지 않게 alive 로 버린다.
  const body = JSON.stringify({ signers, viewer, kind, note: note.trim() || undefined, expires_in_days: expiresInDays });
  useEffect(() => {
    let alive = true;
    const id = window.setTimeout(() => {
      fetchSignaturePreview(postId, body)
        .then((d) => { if (alive) { setData(d); setFailed(false); } })
        .catch(() => { if (alive) setFailed(true); });
    }, 350);
    return () => { alive = false; window.clearTimeout(id); };
  }, [postId, body, retry]);

  const html = useMemo(() => sanitizeRichText((tab === 'signed' ? data?.html_signed : data?.html) || ''), [tab, data]);
  const hasSpot = kind === 'sign' && html.includes('pq-sig');
  const goSpot = () => {
    const box = boxRef.current;
    const el = (box?.querySelector(`.pq-sig[data-slot="${data?.viewer_slot}"]`) || box?.querySelector('.pq-sig')) as HTMLElement | null;
    // 창 전체가 아니라 이 상자만 움직인다(scrollIntoView 는 창까지 굴린다)
    if (box && el) box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - 48;
  };
  // «서명 뒤 모습» 은 서명 칸을 보려는 것 — 그 자리부터 보인다
  const ready = !!data;
  useEffect(() => {
    if (!ready || !boxRef.current) return;
    if (tab === 'signed' || (tab === 'doc' && startAtSpot)) goSpot(); else boxRef.current.scrollTop = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, tab, viewer, startAtSpot]);

  const tabs: Array<{ key: Tab; label: string }> = [
    { key: 'doc', label: t('sign.preview.tabDoc', { defaultValue: '받는 분이 볼 문서' }) as string },
    ...(kind === 'sign' ? [{ key: 'signed' as Tab, label: t('sign.preview.tabSigned', { defaultValue: '서명 뒤 모습' }) as string }] : []),
    { key: 'mail', label: t('sign.preview.tabMail', { defaultValue: '나갈 메일' }) as string },
  ];
  const viewers: PlanQSelectOption[] = signers.map((s, i) => ({ value: i, label: s.name || s.email || (s.party === 'us'
    ? t('sign.partyUs', { defaultValue: '보내는 쪽' }) : t('sign.partyThem', { defaultValue: '받는 쪽' })) as string }));
  const hint = tab === 'doc'
    ? t('sign.preview.hintDoc', { defaultValue: '받는 분이 링크를 열면 이 모습 그대로 보여요. 별첨 파일은 문서 아래에 따로 붙어요.' })
    : tab === 'signed'
      ? t('sign.preview.hintSigned', { defaultValue: '모두 서명하면 이렇게 돼요. 회색 서명은 예시이고, 날짜는 실제 서명한 날이 들어가요.' })
      : t('sign.preview.hintMail', { defaultValue: '받는 분 메일함에 이렇게 도착해요.' });

  return (
    <Wrap data-testid="sign-preview" data-full={full ? '1' : undefined}>
      <Head>
        <Label>{t('sign.preview.title', { defaultValue: '보내기 전 미리보기' })}</Label>
        {!full && onExpand && (
          <TextBtn type="button" data-testid="sign-preview-expand" onClick={onExpand}>{t('sign.preview.expand', { defaultValue: '크게 보기' })}</TextBtn>
        )}
      </Head>
      <Tabs role="tablist" aria-label={t('sign.preview.title', { defaultValue: '보내기 전 미리보기' }) as string}>
        {tabs.map((x) => (
          <TabBtn key={x.key} type="button" role="tab" aria-selected={tab === x.key} $on={tab === x.key}
            data-testid={`sign-preview-tab-${x.key}`} onClick={() => setTab(x.key)}>{x.label}</TabBtn>
        ))}
      </Tabs>
      {signers.length > 1 && tab !== 'signed' && (
        <Viewer data-testid="sign-preview-viewer">
          <span>{t('sign.preview.viewer', { defaultValue: '누구 화면' })}</span>
          <div>
            <PlanQSelect size="sm" options={viewers} value={viewers[viewer] || null}
              onChange={(o) => setPicked(o ? Number((o as PlanQSelectOption).value) : null)} />
          </div>
        </Viewer>
      )}
      <Hint>
        {hint}{' '}
        {tab !== 'mail' && hasSpot && (
          <TextBtn type="button" data-testid="sign-preview-spot" onClick={goSpot}>{t('sign.preview.goSpot', { defaultValue: '서명 자리로 가기' })}</TextBtn>
        )}
      </Hint>
      <Box ref={boxRef} $full={full} data-testid="sign-preview-box" tabIndex={0} aria-busy={!data && !failed}>
        {failed ? (
          <Note role="alert">
            {t('sign.preview.failed', { defaultValue: '미리보기를 불러오지 못했어요.' })}{' '}
            <TextBtn type="button" onClick={() => { setFailed(false); setRetry((n) => n + 1); }}>{t('sign.preview.retry', { defaultValue: '다시 시도' })}</TextBtn>
          </Note>
        ) : !data ? (
          <Note>{t('sign.preview.loading', { defaultValue: '미리보기를 만드는 중…' })}</Note>
        ) : tab === 'mail' ? (
          data.mail ? (
            <>
              <MailMeta data-testid="sign-preview-mail">
                <div><b>{t('sign.preview.mailFrom', { defaultValue: '보내는 이름' })}</b> {data.mail.from_name || 'PlanQ'}</div>
                <div><b>{t('sign.preview.mailTo', { defaultValue: '받는 주소' })}</b> {data.mail.to}</div>
                <div><b>{t('sign.preview.mailSubject', { defaultValue: '제목' })}</b> {data.mail.subject}</div>
              </MailMeta>
              {/* 스크립트 없이 그리기만(allow-same-origin 은 높이를 재려고). 단추·링크는 눌리지 않는다 */}
              <MailFrame ref={mailRef} sandbox="allow-same-origin" srcDoc={data.mail.html} title={data.mail.subject} tabIndex={-1}
                onLoad={() => {
                  const f = mailRef.current; const h = f?.contentDocument?.documentElement?.scrollHeight;
                  if (f && h) f.style.height = `${h}px`;
                }} />
            </>
          ) : (
            <Note data-testid="sign-preview-nomail">{signers[viewer]?.party === 'us'
              ? t('sign.preview.noMailUs', { defaultValue: '우리 쪽은 메일이 나가지 않아요. PlanQ 알림을 받고 앱에서 서명해요.' })
              : t('sign.preview.noMailYet', { defaultValue: '받는 분 이메일을 넣으면 여기에 메일이 보여요.' })}</Note>
          )
        ) : (
          <>
            <DocTitle>{data.title}</DocTitle>
            <DocBody $mySlot={tab === 'doc' ? data.viewer_slot : null}
              $mySlotHint={t('sign.preview.spotHint', { defaultValue: '이분이 서명하는 자리' }) as string}
              onClickCapture={(e) => { if ((e.target as HTMLElement).closest('a')) e.preventDefault(); }}>
              <SignedHtml dangerouslySetInnerHTML={{ __html: html }} />
            </DocBody>
          </>
        )}
      </Box>
    </Wrap>
  );
};
export default SignPreview;

const Wrap = styled.section`margin-bottom: 14px; min-width: 0;`;
const Head = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px;`;
const Label = styled.div`font-size: 0.75rem; font-weight: 600; color: #0F172A;`;
const TextBtn = styled.button`
  border: none; background: none; padding: 4px 0; color: #0F766E; font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover { text-decoration: underline; }
  &:focus-visible { outline: 2px solid #0D9488; outline-offset: 2px; border-radius: 4px; }
`;
const Tabs = styled.div`display: flex; background: #F1F5F9; border-radius: 8px; padding: 2px;`;
const TabBtn = styled.button<{ $on: boolean }>`
  flex: 1 1 0; min-width: 0; min-height: 32px; padding: 4px 6px; border: none; border-radius: 6px; cursor: pointer;
  font-size: 0.75rem; font-weight: 600; line-height: 1.3; word-break: keep-all;
  background: ${(p) => (p.$on ? '#fff' : 'transparent')}; color: ${(p) => (p.$on ? '#0F766E' : '#64748B')};
  box-shadow: ${(p) => (p.$on ? '0 1px 2px rgba(15,23,42,0.08)' : 'none')};
  &:focus-visible { outline: 2px solid #0D9488; outline-offset: -2px; }
  @media (max-width: 640px) { min-height: 40px; }
`;
const Viewer = styled.div`
  display: flex; align-items: center; gap: 8px; margin-top: 8px; font-size: 0.75rem; font-weight: 600; color: #334155;
  & > span { flex-shrink: 0; } & > div { flex: 1; min-width: 0; max-width: 320px; }
`;
const Hint = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5; margin: 6px 0;`;
const Box = styled.div<{ $full: boolean }>`
  height: ${(p) => (p.$full ? 'clamp(240px, calc(92vh - 330px), 760px)' : '300px')}; overflow: auto; overscroll-behavior: contain;
  border: 1px solid #CBD5E1; border-radius: 10px; background: #fff; padding: ${(p) => (p.$full ? '20px 24px' : '14px 16px')};
  &:focus-visible { outline: 2px solid #0D9488; outline-offset: 2px; }
  @media (max-width: 640px) { padding: 14px; height: ${(p) => (p.$full ? 'max(240px, calc(100vh - 460px))' : '280px')}; }
`;
const DocTitle = styled.h3`margin: 0; font-size: 1rem; font-weight: 700; color: #0F172A; overflow-wrap: anywhere;`;
const Note = styled.div`padding: 24px 8px; text-align: center; font-size: 0.8125rem; color: #64748B; line-height: 1.6;`;
const MailMeta = styled.div`
  padding-bottom: 10px; margin-bottom: 10px; border-bottom: 1px solid #E2E8F0; font-size: 0.8125rem; color: #0F172A; line-height: 1.7; overflow-wrap: anywhere;
  b { display: inline-block; min-width: 72px; color: #64748B; font-weight: 600; font-size: 0.75rem; }
`;
const MailFrame = styled.iframe`display: block; width: 100%; height: 640px; border: none; pointer-events: none;`;
