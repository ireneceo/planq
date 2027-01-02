// MailAllowlistRequest — 메일 서버가 PlanQ 서버(해외)의 접속에 «응답 없음» 일 때의 안내 한 벌.
//   등록 폼 · [연결 테스트] · 받다가 끊긴 계정(설정 카드) · 등록하다 막힌 주소가 전부 이 컴포넌트를 쓴다(2027-01-02, 같은 문구).
//   ① 무슨 일인지 한 문장 ② 허용해 달라고 할 주소·서버·포트 + [주소 복사] ③ [호스팅 업체에 보낼 메일 만들기]
// 설계 docs/MAIL_BLOCK_GUIDE_DESIGN.md · docs/MAIL_ALLOWLIST_REQUEST_DESIGN.md
//   - PlanQ 가 대신 보내지 않는다 — 고객의 다른 메일이 연결돼 있으면 그 메일의 «임시저장» 으로만 남기고, 없으면 복사·메일 앱으로 연다.
//     고객 본인 주소에서 가야 업체가 믿고, 사칭 위험이 없다.
//   - 주소(IP)는 화면에 적지 않는다 — 서버 services/mailEgress 한 곳. 비어 있으면 주소 없이 한 문장만 낸다.
//   - 편지 언어는 고를 수 있다(업체가 다른 나라일 수 있다) — 처음 값은 화면 언어.
import React, { useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import { listMailBlocks, saveNewMailDraft } from '../../services/mail';
import { goMainOr } from '../../components/Common/PopoutBridge';
import PlanQSelect, { type PlanQSelectOption } from '../../components/Common/PlanQSelect';
import { copyRichContent } from '../../utils/copyRich';

// 이 코드들일 때만 낸다 — 비밀번호 오류·거절·주소 없음에는 안 맞는 처방이다.
export const ALLOWLIST_CODES = ['imap_unreachable', 'smtp_unreachable'];
// 누구나 쓰는 메일 서비스는 «이 서버를 허용해 달라» 고 요청할 곳이 없다(서버 services/mailBlocks.isPublicMail 과 같은 목록)
export const isPublicMailHost = (host?: string | null) => /(^|\.)(gmail|googlemail|office365|outlook|naver|daum|kakao|me)\.(com|net)$/i.test((host || '').trim());
const IMAP_PORTS = [993, 143];
const SMTP_PORTS = [465, 587];
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const withOwn = (ports: number[], own?: number | null) => [...new Set([...(own ? [own] : []), ...ports])].join(', ');
const toHtml = (text: string) => text.split('\n\n').map((p) => `<p>${p.split('\n')
  .map((l) => l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')).join('<br>')}</p>`).join('');

interface Props {
  businessId: number;
  email: string;
  imap?: { host: string; port: number } | null;
  smtp?: { host: string; port: number } | null;
  /** 쓰던 메일함인가 — 서버가 잠시 멈춘 것일 수도 있고, 풀리면 저절로 이어진다 */
  connected?: boolean;
  /** 이미 막힘으로 적힌 것 — «풀리면 알려 드려요» 를 약속할 수 있다 */
  watched?: boolean;
  onRecheck?: () => void;
  rechecking?: boolean;
  recheckLabel?: string;
  onDismiss?: () => void;
  testId?: string;
}

const MailAllowlistRequest: React.FC<Props> = ({ businessId, email, imap, smtp, connected, watched, onRecheck, rechecking, recheckLabel, onDismiss, testId }) => {
  const { t, i18n } = useTranslation('qmail');
  const navigate = useNavigate();
  const [ips, setIps] = useState<string[] | null>(null);
  const [senders, setSenders] = useState<{ id: number; email: string }[]>([]);
  const [lang, setLang] = useState<'ko' | 'en'>(i18n.language?.startsWith('ko') ? 'ko' : 'en');
  const [copied, setCopied] = useState<'ip' | 'letter' | null>(null);
  const [writing, setWriting] = useState(false);
  const [to, setTo] = useState('');
  const [toBad, setToBad] = useState(false);
  const [fromId, setFromId] = useState<number | null>(null);
  const [draft, setDraft] = useState<{ state: 'saving' | 'saved' | 'error'; id?: number; from?: string } | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        // 초안을 남길 메일함 = 볼 수 있고, 켜져 있고, 막히지 않은 다른 주소
        const [blocks, accts] = await Promise.all([
          listMailBlocks(businessId),
          apiFetch(`/api/businesses/${businessId}/mail-accounts`).then((r) => r.json()).catch(() => null),
        ]);
        if (!alive) return;
        const shut = new Set(blocks.rows.map((b) => b.account_id));
        setIps(blocks.ips);
        setSenders(((accts?.success && accts.data) || []).filter((a: { id: number; email: string }) => !shut.has(a.id) && a.email.toLowerCase() !== email.trim().toLowerCase()));
      } catch { if (alive) setIps([]); }
    })();
    return () => { alive = false; };
  }, [businessId, email]);

  const imapPorts = withOwn(IMAP_PORTS, imap?.port);
  const smtpPorts = withOwn(SMTP_PORTS, smtp?.port);
  const hosts = [...new Set([imap?.host, smtp?.host].filter(Boolean) as string[])].join(', ');
  const letter = useMemo(() => {
    const lt = i18n.getFixedT(lang, 'qmail');
    const vars = { email, ips: (ips || []).join(', '), hosts, imapPorts, smtpPorts, interpolation: { escapeValue: false } };
    return { subject: lt('settings.allow.letter.subject', vars) as string, body: lt('settings.allow.letter.body', vars) as string };
  }, [i18n, lang, email, ips, hosts, imapPorts, smtpPorts]);
  // 받는 사람·언어를 바꾸면 방금 남긴 임시저장과 다른 글이다 — «저장했어요» 를 거둔다
  useEffect(() => { setDraft(null); }, [to, lang, fromId]);

  const copy = async (what: 'ip' | 'letter', text: string) => {
    if (await copyRichContent({ text })) { setCopied(what); window.setTimeout(() => setCopied(null), 2000); }
  };
  const toOk = () => { const ok = !to.trim() || EMAIL_RE.test(to.trim()); setToBad(!ok); return ok; };
  const from = senders.find((s) => s.id === fromId) || senders[0];
  const saveDraft = async () => {
    if (!from || draft?.state === 'saving' || !toOk()) return;
    setDraft({ state: 'saving' });
    try {
      const d = await saveNewMailDraft(businessId, { account_id: from.id, to_emails: to.trim() ? [to.trim()] : [], subject: letter.subject, body_html: toHtml(letter.body) });
      setDraft({ state: 'saved', id: d.id, from: from.email });
    } catch { setDraft({ state: 'error' }); }
  };
  const mailto = `mailto:${encodeURIComponent(to.trim()).replace(/%40/g, '@')}?subject=${encodeURIComponent(letter.subject)}&body=${encodeURIComponent(letter.body)}`;

  if (!ips) return null;
  return (
    <Box data-testid={testId || 'mail-allowlist-request'}>
      <Title>{t('settings.allow.title') as string}</Title>
      <Why>{t(ips.length ? 'settings.allow.why' : 'settings.allow.whyNoIp') as string}</Why>
      {connected && <Why>{t('settings.allow.maybeDown') as string}</Why>}
      {!connected && watched && <Why>{t('settings.allow.willTell') as string}</Why>}

      {ips.length > 0 && (
        <Facts>
          <Fact><dt>{t('settings.allow.ip') as string}</dt><dd>
            <IpText data-testid="mail-allowlist-ip">{ips.join(', ')}</IpText>
            <SmallBtn type="button" onClick={() => { void copy('ip', ips.join(', ')); }} data-testid="mail-allowlist-copy-ip">
              {t(copied === 'ip' ? 'settings.allow.copied' : 'settings.allow.copyIp') as string}
            </SmallBtn>
          </dd></Fact>
          {hosts && <Fact><dt>{t('settings.allow.server') as string}</dt><dd>{hosts}</dd></Fact>}
          <Fact><dt>{t('settings.allow.recvPort') as string}</dt><dd>{imapPorts}</dd></Fact>
          <Fact><dt>{t('settings.allow.sendPort') as string}</dt><dd>{smtpPorts}</dd></Fact>
        </Facts>
      )}

      <Actions>
        {ips.length > 0 && (
          <Btn type="button" $primary={!writing} aria-expanded={writing} onClick={() => setWriting((v) => !v)} data-testid="mail-allowlist-write">
            {t(writing ? 'settings.allow.writeClose' : 'settings.allow.write') as string}
          </Btn>
        )}
        {onRecheck && (
          <Btn type="button" onClick={onRecheck} disabled={!!rechecking} data-testid="mail-allowlist-recheck">
            {rechecking ? t('settings.allow.rechecking') as string : (recheckLabel || t('settings.allow.recheck') as string)}
          </Btn>
        )}
        {onDismiss && <Btn type="button" onClick={onDismiss} data-testid="mail-allowlist-dismiss">{t('settings.allow.dismiss') as string}</Btn>}
      </Actions>

      {writing && (
        <Write data-testid="mail-allowlist-write-box">
          <Label>
            {t('settings.allow.to') as string}
            {/* draft-exempt: 업체 주소 한 칸 — 아래 [임시저장으로 남기기]·메일 앱으로 그대로 넘어간다 */}
            <Input type="email" value={to} aria-invalid={toBad || undefined} placeholder={t('settings.allow.toPh') as string}
              onChange={(e) => { setTo(e.target.value); setToBad(false); }} data-testid="mail-allowlist-to" />
          </Label>
          {toBad && <Bad role="alert">{t('settings.emailInvalid') as string}</Bad>}
          {senders.length > 1 && (
            <Label as="div">
              {t('settings.allow.from') as string}
              <PlanQSelect size="sm" value={{ value: from?.id || 0, label: from?.email || '' }}
                onChange={(o) => setFromId(Number((o as PlanQSelectOption | null)?.value) || null)}
                options={senders.map((s) => ({ value: s.id, label: s.email }))} />
            </Label>
          )}
          <LangRow role="group" aria-label={t('settings.allow.lang') as string}>
            {(['ko', 'en'] as const).map((l) => (
              <LangBtn key={l} type="button" $on={lang === l} aria-pressed={lang === l} onClick={() => setLang(l)} data-testid={`mail-allowlist-lang-${l}`}>
                {t(l === 'ko' ? 'settings.allow.langKo' : 'settings.allow.langEn') as string}
              </LangBtn>
            ))}
          </LangRow>
          {/* draft-exempt: 읽기 전용 미리보기 — 사람이 쓰는 칸이 아니다 */}
          <Letter readOnly value={`${letter.subject}\n\n${letter.body}`} data-testid="mail-allowlist-letter" aria-label={t('settings.allow.letterLabel') as string} rows={11} />
          <Actions>
            {from && (
              <Btn type="button" $primary onClick={() => { void saveDraft(); }} disabled={draft?.state === 'saving' || draft?.state === 'saved'} data-testid="mail-allowlist-draft">
                {t(draft?.state === 'saving' ? 'settings.allow.draftSaving' : 'settings.allow.draft') as string}
              </Btn>
            )}
            <Btn type="button" $primary={!from} onClick={() => { void copy('letter', `${letter.subject}\n\n${letter.body}`); }} data-testid="mail-allowlist-copy">
              {t(copied === 'letter' ? 'settings.allow.copied' : 'settings.allow.copy') as string}
            </Btn>
            {!from && <BtnLink href={mailto} onClick={(e) => { if (!toOk()) e.preventDefault(); }} data-testid="mail-allowlist-mailto">{t('settings.allow.mailto') as string}</BtnLink>}
          </Actions>
          {draft?.state === 'saved' && (
            <Saved role="status" data-testid="mail-allowlist-draft-saved">
              {t('settings.allow.draftSaved', { from: draft.from }) as string}
              <SmallBtn type="button" onClick={() => goMainOr(`/mail?compose=1&draft=${draft.id}`, navigate)} data-testid="mail-allowlist-draft-open">{t('settings.allow.draftOpen') as string}</SmallBtn>
            </Saved>
          )}
          {draft?.state === 'error' && <Bad role="alert">{t('settings.allow.draftFailed') as string}</Bad>}
          <Note>{t('settings.allow.note') as string}</Note>
        </Write>
      )}
    </Box>
  );
};

export default MailAllowlistRequest;

const Box = styled.section`
  margin-top: 8px; padding: 14px 16px; background: #FFFBEB; border: 1px solid #FDE68A; border-radius: 10px;
  display: flex; flex-direction: column; gap: 8px; min-width: 0;
`;
const Title = styled.div`font-size: 0.8125rem; font-weight: 700; color: #92400E; line-height: 1.5;`;
const Why = styled.div`font-size: 0.75rem; color: #334155; line-height: 1.55;`;
const Facts = styled.dl`
  margin: 2px 0; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px;
  background: #FFFFFF; border: 1px solid #FDE68A; border-radius: 8px;
`;
const Fact = styled.div`
  display: flex; align-items: center; gap: 4px 12px; flex-wrap: wrap; font-size: 0.75rem; min-width: 0;
  dt { flex: 0 0 128px; color: #64748B; }
  dd { margin: 0; flex: 1 1 140px; min-width: 0; color: #0F172A; overflow-wrap: anywhere; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
`;
const IpText = styled.strong`font-size: 0.8125rem; font-weight: 700;`;
const Write = styled.div`display: flex; flex-direction: column; gap: 10px; padding-top: 10px; border-top: 1px solid #FDE68A;`;
const Label = styled.label`display: flex; flex-direction: column; gap: 4px; font-size: 0.75rem; font-weight: 600; color: #334155;`;
const Input = styled.input`
  width: 100%; box-sizing: border-box; height: 36px; padding: 0 12px; border: 1px solid #CBD5E1; border-radius: 8px; background: #FFFFFF;
  font-size: 0.8125rem; color: #0F172A; font-family: inherit;
  &:focus { outline: none; border-color: #14B8A6; }
  &[aria-invalid='true'] { border-color: #EF4444; }
`;
const Bad = styled.div`font-size: 0.75rem; color: #B91C1C;`;
const Saved = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 0.75rem; line-height: 1.5; color: #0F766E;`;
const LangRow = styled.div`display: flex; gap: 6px; flex-wrap: wrap;`;
const LangBtn = styled.button<{ $on: boolean }>`
  height: 32px; padding: 0 12px; border-radius: 6px; cursor: pointer; font-size: 0.75rem; font-weight: 600;
  background: ${p => p.$on ? '#CCFBF1' : '#FFFFFF'}; color: ${p => p.$on ? '#0F766E' : '#475569'};
  border: 1px solid ${p => p.$on ? '#14B8A6' : '#E2E8F0'};
  &:hover { border-color: #14B8A6; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;
const Letter = styled.textarea`
  width: 100%; box-sizing: border-box; resize: vertical; min-height: 180px;
  padding: 10px 12px; border: 1px solid #CBD5E1; border-radius: 8px; background: #FFFFFF;
  font-size: 0.75rem; line-height: 1.55; color: #0F172A; font-family: inherit;
`;
const Actions = styled.div`display: flex; gap: 6px; flex-wrap: wrap;`;
const btnCss = `
  min-height: 36px; padding: 0 14px; border-radius: 8px; cursor: pointer; font-size: 0.75rem; font-weight: 600;
  display: inline-flex; align-items: center; text-decoration: none;
`;
const Btn = styled.button<{ $primary?: boolean }>`
  ${btnCss}
  background: ${p => p.$primary ? '#14B8A6' : '#FFFFFF'}; color: ${p => p.$primary ? '#FFFFFF' : '#0F766E'};
  border: 1px solid #14B8A6;
  &:disabled { opacity: 0.6; cursor: default; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;
const SmallBtn = styled.button`
  min-height: 32px; padding: 0 10px; border-radius: 6px; cursor: pointer; font-size: 0.75rem; font-weight: 600;
  background: #FFFFFF; color: #0F766E; border: 1px solid #14B8A6;
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;
const BtnLink = styled.a`
  ${btnCss}
  background: #FFFFFF; color: #0F766E; border: 1px solid #14B8A6;
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;
const Note = styled.div`font-size: 0.6875rem; color: #64748B; line-height: 1.5;`;
