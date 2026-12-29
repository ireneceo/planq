// 서명 요청 창의 단계 표시 · 3단계 «이렇게 보냅니다» 요약 (2026-10-05, docs/SIGNATURE_ITEMS_DESIGN.md §2-1)
// PostSignatureModal 이 800줄 문턱을 넘어 뺐다 — 창의 흐름(상태)은 그쪽, 보이는 조각은 여기.
import React, { useEffect, useState } from 'react';
import { listSignatures, fetchSignatureScope } from '../../services/posts';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

/** 서명 요청이 살아 있어 문서가 잠겼는가 — services/signatureCore.isPostSignatureLocked 와 같은 술어(kind sign · pending/sent/viewed/signed).
 *  잠긴 줄 모르고 1단계에서 고치게 두면 저장이 409 로 거절되고 서버 문구(한국어)가 그대로 뜬다(Fable 2026-10-05).
 *  판정 못 하면 false — 저장 시 409 를 호출부가 번역하고 잠금으로 바꾼다(setter 를 같이 돌려준다). */
export function useSignatureLock(open: boolean, postId: number): [boolean, (v: boolean) => void] {
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    listSignatures(postId).then((list) => {
      if (alive) setLocked(list.some((r) => (r.kind || 'sign') === 'sign' && ['pending', 'sent', 'viewed', 'signed'].includes(r.status)));
    }).catch(() => { /* 판정 못 함 — 저장 시 409 로 안다 */ });
    return () => { alive = false; };
  }, [open, postId]);
  return [locked, setLocked];
}

export const SignStepsBar: React.FC<{ step: 1 | 2 | 3 }> = ({ step }) => {
  const { t } = useTranslation('qdocs');
  const names = [
    t('sign.steps.spots', { defaultValue: '서명 자리' }),
    t('sign.steps.people', { defaultValue: '서명할 사람' }),
    t('sign.steps.send', { defaultValue: '보내기' }),
  ];
  return (
    <Steps aria-label={t('sign.steps.aria', { defaultValue: '서명 요청 단계' }) as string} data-testid="sign-steps">
      {names.map((name, i) => {
        const n = i + 1;
        return (
          <StepDot key={n} $on={step === n} $done={step > n} aria-current={step === n ? 'step' : undefined}>
            <b>{n}</b>{name}
          </StepDot>
        );
      })}
    </Steps>
  );
};

export interface RecipientRow { key: string; label: string | null; party: 'us' | 'them'; name: string; email: string; roster?: boolean }

const ROSTER_FOLD = 6;
/** 받는 쪽은 메일 주소, 보내는 쪽은 멤버 이름(앱 안 서명 — 메일 없음). 보낼 주소를 확인 문구에 적는다(CLAUDE.md «외부 발송은 확인을 받는다»).
 *  서명자 명단(2026-12-11)은 한 줄 요약 + 메일 나가는 주소 전부(6개 넘으면 «모두 보기»로 펼침 — 접혀 있어도 펼치면 전부) + 오늘 남은 서명 메일 수. */
export const SignRecipients: React.FC<{ rows: RecipientRow[]; postId?: number; nameSlots?: Set<number> }> = ({ rows, postId, nameSlots }) => {
  const { t } = useTranslation('qdocs');
  const [quota, setQuota] = useState<{ max: number; used: number; remaining: number } | null>(null);
  const [allOpen, setAllOpen] = useState(false);
  useEffect(() => {
    if (!postId) return undefined;
    let alive = true;
    fetchSignatureScope(postId).then((s) => { if (alive) setQuota(s?.mail_quota || null); }).catch(() => { /* 한도 표시는 보조 — 서버가 막는다 */ });
    return () => { alive = false; };
  }, [postId]);
  const partyText = (p: 'us' | 'them') => (p === 'us'
    ? t('editor.sigFieldUs', { defaultValue: '보내는 쪽' })
    : t('editor.sigFieldThem', { defaultValue: '받는 쪽' })) as string;
  const roster = rows.filter((r) => r.roster);
  const single = rows.filter((r) => !r.roster);
  const rosterMail = roster.filter((r) => r.party === 'them');
  const mailN = rows.filter((r) => r.party === 'them').length;
  const shownMail = allOpen ? rosterMail : rosterMail.slice(0, ROSTER_FOLD);
  return (
    <Wrap data-testid="sign-recipients">
      <Label>{t('sign.recipients', { defaultValue: '이렇게 보냅니다' })}</Label>
      <List>
        {roster.length > 0 && (
          <li data-testid="sign-recipients-roster">
            <b>{roster[0].label || t('sign.spots.rosterName', { defaultValue: '서명자 명단' })}</b> — {t('sign.recipientsRoster', {
              n: roster.length, mail: rosterMail.length, app: roster.length - rosterMail.length,
              defaultValue: '{{n}}명 · 메일 {{mail}}명 · 앱에서 서명 {{app}}명' })}
            {rosterMail.length > 0 && (
              <Mails>
                {t('sign.recipientsMailTo', { defaultValue: '메일 나가는 주소' })}: {shownMail.map((r) => r.email).join(', ')}
                {rosterMail.length > ROSTER_FOLD && !allOpen && (
                  <MoreBtn type="button" data-testid="sign-recipients-all" onClick={() => setAllOpen(true)}>
                    {t('sign.recipientsAll', { n: rosterMail.length, defaultValue: '… {{n}}개 모두 보기' })}
                  </MoreBtn>
                )}
              </Mails>
            )}
          </li>
        )}
        {single.map((r) => (
          <li key={r.key}>
            <b>{r.label || partyText(r.party)}</b> — {r.party === 'us'
              ? (r.name || t('sign.recipientMember', { defaultValue: '멤버' }))
              : `${r.name ? `${r.name} · ` : ''}${r.email}`}
            {r.party === 'us' && <Note>{t('sign.recipientInApp', { defaultValue: '(앱에서 서명 — 메일 안 감)' })}</Note>}
            {r.party === 'them' && !r.name.trim() && (
              <Note $warn={!!nameSlots?.has(Number(r.key))} data-testid={`sign-recipient-noname-${r.key}`}>{nameSlots?.has(Number(r.key))
                ? t('sign.recipientNoNameDoc', { defaultValue: '(이름 없음 — 문서의 «이름» 칸에 이메일이 찍혀요)' })
                : t('sign.recipientNoName', { defaultValue: '(이름 없이 보냄)' })}</Note>
            )}
          </li>
        ))}
      </List>
      <Hint>{t('sign.recipientsHint', { defaultValue: '받는 쪽 주소로 서명 링크 메일이 나갑니다. 주소를 한 번 더 확인하세요.' })}</Hint>
      {quota && mailN > 0 && (
        <Hint data-testid="sign-mail-quota" $warn={mailN > quota.remaining}>
          {mailN > quota.remaining
            ? t('sign.mailQuotaOver', { max: quota.max, defaultValue: '오늘 보낼 수 있는 서명 메일({{max}}통)을 넘어요. 내일 보내거나 사람을 줄여 주세요.' })
            : t('sign.mailQuota', { max: quota.max, n: mailN, defaultValue: '오늘 보낼 수 있는 서명 메일 {{max}}통 중 {{n}}통을 써요.' })}
        </Hint>
      )}
    </Wrap>
  );
};

const Steps = styled.ol`display: flex; gap: 6px; list-style: none; margin: 12px 0 10px; padding: 0;`;
const StepDot = styled.li<{ $on: boolean; $done: boolean }>`
  flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 8px;
  font-size: 0.75rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  background: ${(p) => (p.$on ? '#F0FDFA' : '#F8FAFC')}; color: ${(p) => (p.$on ? '#0F766E' : p.$done ? '#334155' : '#94A3B8')};
  border: 1px solid ${(p) => (p.$on ? '#99F6E4' : '#E2E8F0')};
  b { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; padding: 2px 0; border-radius: 50%; line-height: 1;
    font-size: 0.6875rem; flex-shrink: 0; background: ${(p) => (p.$on || p.$done ? '#0D9488' : '#CBD5E1')}; color: #fff; }
`;
const Wrap = styled.section`margin-bottom: 14px;`;
const Label = styled.div`font-size: 0.75rem; font-weight: 600; color: #0F172A; margin-bottom: 6px;`;
const List = styled.ul`margin: 4px 0 6px; padding-left: 18px; font-size: 0.8125rem; color: #0F172A; line-height: 1.7; word-break: break-all;`;
const Note = styled.span<{ $warn?: boolean }>`margin-left: 6px; font-size: 0.75rem; color: ${(p) => (p.$warn ? '#92400E' : '#64748B')};`;
const Hint = styled.div<{ $warn?: boolean }>`font-size: 0.6875rem; color: ${(p) => (p.$warn ? '#B91C1C' : '#94A3B8')}; line-height: 1.5; margin-top: 4px;`;
const Mails = styled.div`font-size: 0.75rem; color: #475569; margin-top: 2px;`;
const MoreBtn = styled.button`border: none; background: none; padding: 0 0 0 4px; color: #0F766E; font-size: 0.75rem; font-weight: 600; cursor: pointer;`;
