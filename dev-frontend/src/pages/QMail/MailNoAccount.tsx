// 켜진 메일함이 하나도 없을 때의 빈 화면 — «아직 연결 안 함» 과 «내가 꺼 둠» 을 가른다 (2026-12-30 · fb#485)
//   GET mail-accounts 는 켜진 메일함만 준다. 꺼 둔 사람에게 «연결된 계정이 없어요» 라고 하면 거짓이라, 0개일 때만 설정 목록을 한 번 더 읽는다.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { listEmailAccounts } from '../../services/mail';
import { EmptyIcon, EmptyList, EmptyText, NoAcctBtn, NoAcctHint } from './MailPage.styles';

const SETTINGS = '/business/settings/mail-accounts';

/** none = 켜진 메일함이 0개인가. 돌려주는 글·주소를 목록 빈 화면과 오른쪽 빈 화면이 같이 쓴다. */
export function useNoMailAccount(businessId: number | null | undefined, none: boolean) {
  const { t } = useTranslation('qmail');
  const [off, setOff] = useState<{ personal: boolean } | null>(null);
  useEffect(() => {
    if (!none || !businessId) { setOff(null); return; }
    let alive = true;
    listEmailAccounts(Number(businessId)).then((rows) => {
      const mine = rows.filter((r) => !r.is_active && r.can?.deactivate);
      if (alive) setOff(mine.length ? { personal: mine.every((r) => r.is_personal) } : null);
    }).catch(() => { /* 못 읽으면 종전 안내 */ });
    return () => { alive = false; };
  }, [none, businessId]);
  const k = off ? 'mailboxOff' : 'noAccount';
  return {
    title: t(`${k}.title`) as string, desc: t(`${k}.desc`) as string, cta: t(`${k}.cta`) as string,
    to: off?.personal ? `${SETTINGS}?scope=personal` : SETTINGS,
  };
}

export function MailNoAccountEmpty({ info, onOpen }: { info: ReturnType<typeof useNoMailAccount>; onOpen: () => void }) {
  return (
    <EmptyList data-testid="mail-no-account">
      <EmptyIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M22 6l-10 7L2 6" /><rect x="2" y="4" width="20" height="16" rx="2" />
      </EmptyIcon>
      <EmptyText>{info.title}</EmptyText>
      <NoAcctHint>{info.desc}</NoAcctHint>
      <NoAcctBtn type="button" onClick={onOpen}>{info.cta}</NoAcctBtn>
    </EmptyList>
  );
}
