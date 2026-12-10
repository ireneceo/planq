// 공개 명함(/c/:token) 오른쪽 위 [공유] — 받은 명함을 다른 사람에게 넘기는 길.
//   (Irene 2026-12-10: «공유버튼도 있어서 SNS들에 보내고 복사도 되고 메일도 보내고 하게도 우측 상단에»)
//   ★ 카카오톡은 웹 주소 하나로 보내는 길이 없다(카카오 SDK·앱 키 필요) → 폰의 «앱으로 보내기»(기기 공유 시트)에
//     카카오톡·문자·라인이 다 들어 있다. 그 시트를 못 여는 환경(대부분의 PC 브라우저)에서는 그 줄을 숨긴다.
//   ★ 메뉴 껍데기는 공용 OverflowMenu — 새로 그리지 않는다.
//   ★ 이 화면은 무인증 공개 화면이다 — 서버로 아무것도 보내지 않는다(전부 브라우저·외부 공유 주소).
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import OverflowMenu, { type OverflowItem } from '../Common/OverflowMenu';
import { isNativeApp, openSystemBrowser } from '../../services/native';
import { SocialIcon } from './socialLinks';

interface Props {
  url: string;
  /** 공유 글에 붙는 이름(«김오너 · PlanQ») */
  title: string;
  onCopied: (ok: boolean) => void;
}

const canDeviceShare = () => isNativeApp() || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');

async function deviceShare(url: string, title: string): Promise<void> {
  if (isNativeApp()) {
    const { Share } = await import('@capacitor/share');
    await Share.share({ title, url, dialogTitle: title });
    return;
  }
  await navigator.share({ title, url });
}

async function openOut(href: string) {
  if (isNativeApp() && await openSystemBrowser(href)) return;
  window.open(href, '_blank', 'noopener,noreferrer');
}

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 아래 옛 방식 */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

const CardShareMenu: React.FC<Props> = ({ url, title, onCopied }) => {
  const { t } = useTranslation('cards');
  const [sheet, setSheet] = useState(false);
  useEffect(() => { setSheet(canDeviceShare()); }, []);
  const enc = encodeURIComponent;
  const text = `${title} — ${t('share.cardText')}`;

  const items: OverflowItem[] = [
    ...(sheet ? [{
      key: 'device', label: t('share.device'), icon: <MenuIco><ShareIcon /></MenuIco>, testId: 'card-share-device',
      onClick: () => { void deviceShare(url, title).catch(() => { /* 사용자가 닫음 — 실패 아님 */ }); },
    }] : []),
    {
      key: 'copy', label: t('share.copy'), icon: <MenuIco><CopyIcon /></MenuIco>, testId: 'card-share-copy',
      onClick: () => { void copyText(url).then(onCopied); },
    },
    {
      key: 'mail', label: t('share.mail'), icon: <MenuIco><MailIcon /></MenuIco>, testId: 'card-share-mail',
      onClick: () => { window.location.href = `mailto:?subject=${enc(title)}&body=${enc(`${text}\n${url}`)}`; },
    },
    {
      key: 'whatsapp', label: 'WhatsApp', icon: <MenuIco $c="#25D366"><SocialIcon kind="whatsapp" size={16} /></MenuIco>, dividerBefore: true, testId: 'card-share-whatsapp',
      onClick: () => { void openOut(`https://wa.me/?text=${enc(`${text}\n${url}`)}`); },
    },
    {
      key: 'facebook', label: 'Facebook', icon: <MenuIco $c="#1877F2"><SocialIcon kind="facebook" size={16} /></MenuIco>, testId: 'card-share-facebook',
      onClick: () => { void openOut(`https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`); },
    },
    {
      key: 'x', label: 'X', icon: <MenuIco $c="#0F172A"><SocialIcon kind="x" size={16} /></MenuIco>, testId: 'card-share-x',
      onClick: () => { void openOut(`https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(url)}`); },
    },
    {
      key: 'linkedin', label: 'LinkedIn', icon: <MenuIco $c="#0A66C2"><SocialIcon kind="linkedin" size={16} /></MenuIco>, testId: 'card-share-linkedin',
      onClick: () => { void openOut(`https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`); },
    },
  ];

  return (
    <OverflowMenu items={items} label={t('share.button')} triggerIcon={<ShareIcon />} data-testid="card-share" />
  );
};

export default CardShareMenu;

const I = (p: { children: React.ReactNode }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{p.children}</svg>
);
const ShareIcon = () => <I><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.59" y1="13.51" x2="15.42" y2="17.49" /><line x1="15.41" y1="6.51" x2="8.59" y2="10.49" /></I>;
const CopyIcon = () => <I><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></I>;
const MailIcon = () => <I><rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 6-10 7L2 6" /></I>;
// 메뉴 줄 아이콘 — 글자 아이콘과 같은 16px(SocialIcon size=16). 여기선 색만 입힌다
const MenuIco = styled.span<{ $c?: string }>`
  display: inline-flex; flex-shrink: 0; color: ${(p) => p.$c || 'currentColor'};
`;
