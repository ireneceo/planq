// 이메일 발송 설정 (Phase E2/E3)
// - 발신 표시 이름 (mail_from_name)
// - 회신 주소 (mail_reply_to)
// - 시스템 SMTP 상태 안내
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import AutoSaveField from '../../components/Common/AutoSaveField';
import SignatureLangTabs, { type SigLang } from '../../components/Common/SignatureLangTabs';
import RichEditor from '../../components/Common/RichEditor';
import { apiFetch } from '../../contexts/AuthContext';
import { listEmailAccounts } from '../../services/mail';
import type { MailSender } from '../../services/mailSender';

interface Props {
  businessId: number;
  isOwner: boolean;
}

interface MailConfig {
  mail_from_name: string | null;
  mail_reply_to: string | null;
  mail_signature_html: string | null;
  mail_signature_html_en: string | null;
  brand_name: string | null;
  name: string | null;
  smtp_configured: boolean;
  /** 실제로 나가는 값 — 서버가 푼 것(services/workspaceSender.mailSettingsView) */
  sender?: MailSender;
}

const EmailSettings: React.FC<Props> = ({ businessId, isOwner }) => {
  const { t } = useTranslation('settings');
  const [config, setConfig] = useState<MailConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fromName, setFromName] = useState('');
  const [replyTo, setReplyTo] = useState('');
  const [signature, setSignature] = useState('');
  const [signatureEn, setSignatureEn] = useState('');
  const [sigLang, setSigLang] = useState<SigLang>('ko');

  // 연결된 회사(공용) 메일함 주소 — null = 아직 모름·못 읽음(그때는 «없어요» 라고 하지 않는다). 개인 메일함은 뺀다.
  const [accounts, setAccounts] = useState<string[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [pickErr, setPickErr] = useState(false);
  useEffect(() => {
    if (!businessId) return undefined;
    let alive = true;
    setAccounts(null);
    listEmailAccounts(businessId)
      .then((rows) => { if (alive) setAccounts(rows.filter((r) => r.scope === 'team' && r.is_active).map((r) => r.email)); })
      .catch(() => { /* 안내 보조 — 못 읽으면 줄만 비운다 */ });
    return () => { alive = false; };
  }, [businessId]);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    setLoading(true);
    apiFetch(`/api/businesses/${businessId}/mail`)
      .then(r => r.json())
      .then(j => {
        if (cancelled) return;
        if (!j.success) throw new Error(j.message || 'load_failed');
        const c: MailConfig = j.data;
        setConfig(c);
        setFromName(c.mail_from_name || '');
        setReplyTo(c.mail_reply_to || '');
        setSignature(c.mail_signature_html || '');
        setSignatureEn(c.mail_signature_html_en || '');
        setError(null);
      })
      .catch(e => { if (!cancelled) setError((e as Error).message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [businessId]);

  const save = async (patch: Partial<{ mail_from_name: string | null; mail_reply_to: string | null; mail_signature_html: string | null; mail_signature_html_en: string | null }>) => {
    const r = await apiFetch(`/api/businesses/${businessId}/mail`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const j = await r.json();
    if (!j.success) throw new Error(j.message || 'save_failed');
    // 저장 응답에는 서명 두 필드가 없다(GET 에는 있다) — 덮어쓰지 말고 덧입힌다
    setConfig((prev) => (prev ? { ...prev, ...j.data } : j.data));
  };

  const pickReply = async (addr: string) => {
    setPicking(true); setPickErr(false);
    try { await save({ mail_reply_to: addr }); setReplyTo(addr); }
    catch { setPickErr(true); }
    finally { setPicking(false); }
  };

  if (loading) return <Loading>{t('common.loading', '불러오는 중...')}</Loading>;
  if (error) return <ErrorBanner>{error}</ErrorBanner>;
  if (!config) return null;

  const sampleFrom = `${fromName || config.brand_name || config.name || 'Workspace'}`;
  const fallbackFrom = config.brand_name || config.name || 'Workspace';

  return (
    <Wrap>
      {/* 어떤 메일이 어디로 나가나 — 이 화면이 다루는 범위(PlanQ 가 대신 보내는 메일)와 «회사 메일함»(사람이 직접 쓰는 메일)을
          맨 위에 나란히 놓는다. 2026-09-03·2026-12-28 두 번 «연결한 메일로 나가는 거야?» 라는 질문을 받았다(Irene). */}
      <Section data-testid="mail-routes">
        <SectionTitle>{t('email.routes.title', '어떤 메일이 어디로 나가나요')}</SectionTitle>
        <Route>
          <RouteName>{t('email.routes.autoName', '청구서 · 서명 요청 · 문서 공유 · 초대')}</RouteName>
          <RouteDesc>{t('email.routes.autoDesc', 'PlanQ 가 우리 회사 이름으로 대신 보냅니다. 회사 메일함을 연결하지 않아도 나갑니다. 답장은 아래 «회신 주소» 로 옵니다.')}</RouteDesc>
        </Route>
        <Route>
          <RouteName>{t('email.routes.ownName', 'Q mail 에서 직접 쓰는 메일 · 답장')}</RouteName>
          <RouteDesc>{t('email.routes.ownDesc', '연결한 메일함 주소로 나갑니다. 연결한 메일함이 없으면 Q mail 로는 보낼 수 없습니다.')}</RouteDesc>
          <RouteDesc data-testid="mail-routes-accounts">
            {accounts && (accounts.length > 0
              ? t('email.routes.accounts', { list: accounts.join(', '), defaultValue: '연결된 회사 메일함: {{list}}' })
              : t('email.routes.noAccounts', '아직 연결한 회사 메일함이 없어요.'))}{' '}
            <RouteLink to="/business/settings/mail-accounts">{t('email.routes.openAccounts', '회사 메일함 열기')}</RouteLink>
          </RouteDesc>
        </Route>
        <StatusBox $ok={!config.sender?.sending_off}>
          <StatusDot $ok={!config.sender?.sending_off} />
          <StatusText>
            {config.sender?.sending_off
              ? t('email.system.disconnected', '이 서버는 지금 메일 발송이 꺼져 있어요 — 켜기 전까지 PlanQ 가 보내는 메일이 나가지 않습니다')
              : t('email.system.connected', 'PlanQ 메일 발송이 켜져 있어요')}
          </StatusText>
        </StatusBox>
      </Section>

      {/* 발신 표시이름 + 회신 주소 */}
      <Section>
        <SectionTitle>{t('email.identity.title', '발신 정보')}</SectionTitle>
        <SectionDesc>{t('email.identity.desc', '고객이 받는 메일의 발신자 이름과 회신 주소를 정합니다')}</SectionDesc>

        <Field>
          <Label>{t('email.identity.fromName', '발신 표시이름')}</Label>
          <AutoSaveField type="input" onSave={async () => save({ mail_from_name: fromName.trim() || null })}>
            <Input
              type="text"
              value={fromName}
              onChange={e => setFromName(e.target.value)}
              placeholder={fallbackFrom}
              maxLength={100}
              disabled={!isOwner}
            />
          </AutoSaveField>
          <Hint>{t('email.identity.fromNameHint')}</Hint>
        </Field>

        <Field>
          <Label>{t('email.identity.replyTo', '회신 주소 (선택)')}</Label>
          <AutoSaveField type="input" onSave={async () => save({ mail_reply_to: replyTo.trim() || null })}>
            <Input
              type="email"
              value={replyTo}
              onChange={e => setReplyTo(e.target.value)}
              placeholder="billing@yourcompany.com"
              maxLength={200}
              disabled={!isOwner}
            />
          </AutoSaveField>
          <Hint>{t('email.identity.replyToHint', '고객이 청구서·서명 요청·공유 메일에 답장하면 이 주소로 옵니다. 평소에 보는 메일 주소를 넣으세요.')}</Hint>
          {/* 비어 있으면 고객 답장이 회사로 오지 않는다 — 말해 주고, 누르면 넣는다. 자동으로 채우지는 않는다(회사가 정할 일). */}
          {config.sender && !config.sender.reply_to && (
            <NoReply role="status" data-testid="mail-noreply">
              <div>{t('email.identity.noReplyWarn', '회신 주소가 비어 있어요. 고객이 답장해도 우리 회사로 오지 않습니다.')}</div>
              {isOwner
                ? (accounts || []).slice(0, 5).map((addr) => (
                  <PickBtn key={addr} type="button" disabled={picking} onClick={() => { void pickReply(addr); }}>
                    {t('email.identity.useAddress', { email: addr, defaultValue: '{{email}} 로 받기' })}
                  </PickBtn>
                ))
                : <div>{t('email.identity.askOwner', '회신 주소는 대표가 정할 수 있어요.')}</div>}
              {pickErr && <div role="alert">{t('email.identity.pickFailed', '저장하지 못했어요. 잠시 뒤 다시 해 주세요.')}</div>}
            </NoReply>
          )}
        </Field>

        <Preview data-testid="mail-preview">
          <PreviewLabel>{t('email.identity.preview', '미리보기')}</PreviewLabel>
          <PreviewBox>
            <PreviewFrom>{t('email.identity.previewFrom', '보낸 사람')}: "{sampleFrom}" {config.sender ? <>&lt;{config.sender.from_email}&gt;</> : null}</PreviewFrom>
            <PreviewFrom>{t('email.identity.previewReply', '답장 받는 곳')}: {replyTo.trim() || t('email.identity.previewNoReply', '없음')}</PreviewFrom>
            <PreviewSubject>{t('email.identity.previewSubject', '청구서 — INV-2026-0001')}</PreviewSubject>
          </PreviewBox>
        </Preview>
      </Section>

      {/* 직접 발송 — 이미 제공 중 (Q mail)
          ★ 2026-09-03 (Irene): "자동발송 메일이 회사 메일함에 등록한 메일로 발송하면 되는 거 아니야?
            왜 이런 안내가 있어?" — 이 화면이 **자동 발송**(위 섹션)과 **직접 발송**(이 섹션)을 나란히
            놓고 구분을 안 해줘서, 계정을 연결하면 청구서도 그 주소로 나가는 것처럼 읽혔다.
            실제로는 자동 발송은 언제나 PlanQ 가 보낸다(연결 계정을 쓰지 않는다).
            정책은 그대로 두고 **문구가 사실을 말하게** 한다 —
            남의 SMTP 로 자동 발송을 대신하면 SPF·DKIM·발송한도·실패 책임이 고객 설정마다 갈리고,
            그래도 욕은 우리가 먹는다(Irene 판단 2026-09-03). */}
      <Section>
        <SectionTitle>{t('email.send.title', 'Q mail 공통 서명')}</SectionTitle>
        <SectionDesc>{t('email.send.desc', 'Q mail 에서 직접 쓰는 메일 끝에만 붙습니다. 청구서·서명 요청처럼 PlanQ 가 보내는 메일에는 붙지 않습니다.')}</SectionDesc>
        {/* 회사 공통 메일 서명 — 계정 서명이 비어 있을 때 쓰인다(팀 공통이 기본).
            우선순위: 별칭 서명 > 계정 서명 > 이 값 > 없음. 기존 계정별 서명을 덮어쓰지 않는다. */}
        <Field>
          <SignatureLangTabs value={sigLang} onChange={setSigLang} enEmpty={!signatureEn.trim()} />
          {/* 언어 **와 워크스페이스**로 인스턴스를 가른다(key) — 같은 인스턴스를 다른 대상에
              재사용하면 언마운트가 오지 않아 떠난 쪽의 마지막 입력이 새 대상의 onSave 로 터진다. */}
          {sigLang === 'ko' ? (
            <AutoSaveField key={`wsig-ko-${businessId}`} type="input" onSave={async () => save({ mail_signature_html: signature.trim() || null })}>
              <RichEditor
                value={signature}
                onChange={setSignature}
                readOnly={!isOwner}
                placeholder={t('email.signature.placeholder') as string}
              />
            </AutoSaveField>
          ) : (
            <AutoSaveField key={`wsig-en-${businessId}`} type="input" onSave={async () => save({ mail_signature_html_en: signatureEn.trim() || null })}>
              <RichEditor
                value={signatureEn}
                onChange={setSignatureEn}
                readOnly={!isOwner}
                placeholder={t('email.signature.placeholderEn', { defaultValue: 'e.g. Gildong Hong · WorproLab · +82 10-0000-0000' }) as string}
              />
            </AutoSaveField>
          )}
          <Hint>{t('email.signature.hint')}</Hint>
        </Field>
      </Section>
    </Wrap>
  );
};

export default EmailSettings;

// ─── styled ───
const Wrap = styled.div`display: flex; flex-direction: column; gap: 14px;`;
const Loading = styled.div`text-align: center; padding: 40px; color: #94A3B8; font-size: 0.8125rem;`;
const ErrorBanner = styled.div`padding: 10px 14px; background: #FEF2F2; border: 1px solid #FECACA; color: #991B1B; border-radius: 8px; font-size: 0.75rem;`;
const Section = styled.section`
  background: #fff; border: 1px solid #E2E8F0; border-radius: 12px; padding: 18px 20px;
  display: flex; flex-direction: column; gap: 10px;
`;
const SectionTitle = styled.h3`font-size: 0.9375rem; font-weight: 700; color: #0F172A; margin: 0;`;
const SectionDesc = styled.div`font-size: 0.75rem; color: #64748B;`;
const StatusBox = styled.div<{ $ok: boolean }>`
  display: flex; align-items: center; gap: 10px;
  padding: 12px 14px; border-radius: 10px;
  background: ${p => p.$ok ? '#F0FDF4' : '#FFFBEB'};
  border: 1px solid ${p => p.$ok ? '#86EFAC' : '#FCD34D'};
`;
const StatusDot = styled.div<{ $ok: boolean }>`
  width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0;
  background: ${p => p.$ok ? '#22C55E' : '#F59E0B'};
`;
const StatusText = styled.div`font-size: 0.8125rem; color: #334155; line-height: 1.5;`;
const Field = styled.div`display: flex; flex-direction: column; gap: 6px; padding-top: 6px;`;
const Label = styled.label`font-size: 0.75rem; font-weight: 600; color: #475569;`;
const Input = styled.input`
  padding: 9px 12px; font-size: 0.8125rem; color: #0F172A;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 8px;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
  &:disabled { background: #F8FAFC; color: #94A3B8; cursor: not-allowed; }
`;
const Hint = styled.div`font-size: 0.6875rem; color: #94A3B8;`;
const Preview = styled.div`display: flex; flex-direction: column; gap: 4px; margin-top: 4px;`;
const PreviewLabel = styled.div`font-size: 0.625rem; font-weight: 700; color: #94A3B8; text-transform: uppercase; letter-spacing: 0.4px;`;
const PreviewBox = styled.div`background: #F8FAFC; border-radius: 8px; padding: 10px 12px; font-family: ui-monospace, monospace;`;
const PreviewFrom = styled.div`font-size: 0.6875rem; color: #475569;`;
const PreviewSubject = styled.div`font-size: 0.75rem; color: #0F172A; margin-top: 2px;`;

const Route = styled.div`padding: 10px 12px; border: 1px solid #E2E8F0; border-radius: 8px; background: #F8FAFC; line-height: 1.6;`;
const RouteName = styled.div`font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
const RouteDesc = styled.div`font-size: 0.75rem; color: #475569; overflow-wrap: anywhere;`;
const RouteLink = styled(Link)`color: #0F766E; font-weight: 600;`;
const NoReply = styled.div`
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; padding: 8px 10px; border-radius: 8px;
  background: #FFFBEB; border: 1px solid #FCD34D; color: #92400E; font-size: 0.75rem; line-height: 1.6;
  > div { width: 100%; }
`;
const PickBtn = styled.button`
  min-height: 32px; padding: 4px 10px; border: 1px solid #14B8A6; border-radius: 8px; background: #fff; color: #0F766E;
  font-size: 0.75rem; font-weight: 600; cursor: pointer; overflow-wrap: anywhere;
  &:disabled { opacity: 0.5; cursor: not-allowed; }
  @media (max-width: 640px) { min-height: 40px; }
`;
