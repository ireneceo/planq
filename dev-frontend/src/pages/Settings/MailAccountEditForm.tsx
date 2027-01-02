// MailAccountEditForm — 메일 계정 등록·편집 폼 (EmailAccountSettings 의 DetailDrawer 안).
//   2026-11-14 EmailAccountSettings.tsx 에서 동작 그대로 옮겼다(god-file 래칫).
// draft-sensitive-reviewed: 비밀번호(imap/smtp) 두 칸은 초안 값에서 뺀다 — 남는 것은 주소·서버·포트·아이디 같은 비밀 아닌 설정값
//   입력 초안(2026-11-14 Irene «정보를 많이 넣는 화면 … 다 날라가서 너무 불편해»): 닫기(✕·바깥·Esc·[취소])·새로고침·연결 실패에도
//   남고, 다시 열면 복원 줄과 함께 채운다. 지우는 곳은 저장 성공과 복원 줄의 [지우기] 뿐.
import React, { useState, useEffect, useCallback, useRef } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useLocalDraft, useDraftKey } from '../../hooks/useLocalDraft';
import FormDraftNote from '../../components/Common/FormDraftNote';
import DetailDrawer from '../../components/Common/DetailDrawer';
import TrustNote from '../../components/Common/TrustNote';
import MailAllowlistRequest, { ALLOWLIST_CODES, isPublicMailHost } from './MailAllowlistRequest';
import PlanQSelect, { type PlanQSelectOption } from '../../components/Common/PlanQSelect';
import {
  createEmailAccount, updateEmailAccount, MAIL_PRESETS,
  type EmailAccountRow, type EmailAccountInput,
} from '../../services/mail';
import {
  APP_PASSWORD_GUIDES, IMAP_ERROR_GUIDE, hostToGuideKey, detectPresetByEmail, ConnectGuide,
  type TwoStepAnswer, type MailFormField,
} from './MailConnectGuide';
// ─── 등록/편집 form ─────────────────────────────
type FormState = EmailAccountInput & { imap_password: string; smtp_password: string };
type FormNoSecret = Omit<FormState, 'imap_password' | 'smtp_password'>;
interface MailAccountDraft { form: FormNoSecret; preset: string; base: string }

// 편집 대상의 «서버 설정값» 지문 — 이것이 바뀌면(다른 사람이 고침) 옛 초안을 버린다
const draftBaseOf = (a: EmailAccountRow): string => JSON.stringify([
  a.email, a.display_name, a.imap_host, a.imap_port, a.imap_username, a.imap_tls, a.imap_folder,
  a.smtp_host, a.smtp_port, a.smtp_username, a.smtp_tls, a.is_active,
]);
// 복원은 알려진 칸만 · 비밀번호 칸은 어떤 경우에도 받지 않는다(옛 저장본에 섞여 있어도)
const DRAFT_FIELDS: Array<keyof FormNoSecret> = [
  'email', 'display_name', 'imap_host', 'imap_port', 'imap_username', 'imap_tls', 'imap_folder',
  'smtp_host', 'smtp_port', 'smtp_username', 'smtp_tls', 'is_active',
];
const pickFormFields = (v: Partial<FormNoSecret>, isEdit: boolean): Partial<FormNoSecret> => {
  const out: Record<string, unknown> = {};
  for (const k of DRAFT_FIELDS) {
    if (isEdit && k === 'email') continue; // 편집에서는 주소를 못 바꾼다
    if (v[k] !== undefined) out[k] = v[k];
  }
  return out as Partial<FormNoSecret>;
};

// ─── «고급 설정» — 대부분 사람이 몰라도 되는 칸 (2026-11-16 Irene «다른 메일서버는 포트도 안나오고 smtp도 안나오는데 우린 왜 이렇게 항목이 많아?») ───
//   서버는 비운 칸을 스스로 채운다(routes/email_accounts.js · emailSend.deriveSmtpHost):
//   보내기 서버 = 받기 서버 imap.→smtp. · 아이디·비밀번호 = 받기 값 · 포트 587. 그래서 기본 화면에는
//   이메일·발신 이름·(직접 입력이면 받기 서버)·비밀번호만 두고 나머지는 접는다. 값은 그대로 보낸다.
//   ★ 저장된 값이 기본과 다르거나 서버 거절이 접힌 칸을 가리키면 저절로 펼친다(숨은 칸 탓 실패를 못 고치는 일 방지).
const presetOfHost = (host: string) => MAIL_PRESETS.find(p => p.key !== 'custom' && p.imap_host === host);
const expectedSmtpHost = (imapHost: string) => presetOfHost(imapHost)?.smtp_host || imapHost.replace(/^imap\./, 'smtp.');
const suggestImapHost = (email: string) => {
  const d = (email.split('@')[1] || '').trim().toLowerCase();
  return d.includes('.') ? `imap.${d}` : '';
};
const needsAdvanced = (f: FormNoSecret): boolean => {
  const user = f.imap_username || '';
  if (f.imap_port && Number(f.imap_port) !== 993) return true;
  if (user && user !== f.email) return true;
  if (f.smtp_username && f.smtp_username !== user && f.smtp_username !== f.email) return true;
  if (f.smtp_host && f.smtp_host !== expectedSmtpHost(f.imap_host || '')) return true;
  const presetPort = presetOfHost(f.imap_host || '')?.smtp_port;
  if (f.smtp_port && Number(f.smtp_port) !== (presetPort || 587)) return true;
  return false;
};
// 직접 입력 계정에서 이 거절은 접힌 아이디·포트가 원인일 수 있다 → 펼쳐 보여 준다
const CUSTOM_OPEN_CODES = ['imap_auth_failed', 'imap_connect_failed', 'imap_unreachable', 'imap_pop3_no_imap', 'imap_pop3_auth_failed'];

interface FormProps {
  initial: EmailAccountRow | null;
  businessId: number;
  scope: 'team' | 'personal';
  onSaved: () => void | Promise<void>;
  onClose: () => void;
  /** 새로 추가할 때 처음 고를 메일 종류(MAIL_PRESETS key) — 무료 «내 업무 점검» 의 메일 타일이 넘긴다. 없으면 종전대로 gmail. */
  initialPreset?: string;
  /** 새로 추가할 때 미리 채울 주소(세팅 초안 — 로그인 주소) — 받기·보내기 아이디도 같이 채운다. */
  initialEmail?: string;
  /** 새로 추가 + 직접 입력일 때 미리 채울 받기 서버. 없으면 주소로 제안한다. */
  initialImapHost?: string;
}

const MailAccountEditForm: React.FC<FormProps> = ({ initial, businessId, scope, onSaved, onClose, initialPreset, initialEmail, initialImapHost }) => {
  const { t } = useTranslation('qmail');
  const isEdit = !!initial;
  const startPreset = (!isEdit && initialPreset && MAIL_PRESETS.find(x => x.key === initialPreset)) || MAIL_PRESETS[0];
  const startEmail = isEdit ? '' : (initialEmail || '');
  const startHost = startPreset.imap_host || (isEdit ? '' : (initialImapHost || suggestImapHost(startEmail)));
  const [preset, setPreset] = useState<string>(isEdit ? 'custom' : startPreset.key);
  const initialForm = (): FormState => ({
    email: initial?.email || startEmail,
    display_name: initial?.display_name || '',
    imap_host: initial?.imap_host || startHost,
    imap_port: initial?.imap_port || startPreset.imap_port,
    imap_username: initial?.imap_username || startEmail,
    imap_password: '',
    imap_tls: initial?.imap_tls ?? true,
    imap_folder: initial?.imap_folder || 'INBOX',
    smtp_host: initial?.smtp_host || startPreset.smtp_host,
    smtp_port: initial?.smtp_port || startPreset.smtp_port,
    smtp_username: initial?.smtp_username || startEmail,
    smtp_password: '',
    smtp_tls: initial?.smtp_tls ?? true,
    is_active: initial?.is_active ?? true,
  });
  const [form, setForm] = useState<FormState>(initialForm);
  // 사람이 서비스를 직접 골랐는가 — 안 골랐으면 모르는 도메인 주소를 넣을 때 «직접 입력» 으로 옮긴다
  //   (기본값 Gmail 인 채 회사 주소를 넣으면 숨은 imap.gmail.com 으로 연결을 시도한다)
  //   부르는 화면이 종류를 정해 줬으면(타일·짐작) 고른 것으로 친다 — 구글을 쓰는 회사 주소를 고치는 순간 «직접 입력» 으로 뒤집히지 않게.
  const startPicked = isEdit || !!initialPreset;
  const presetPicked = useRef<boolean>(startPicked);
  const [advanced, setAdvanced] = useState<boolean>(() => isEdit && needsAdvanced(initialForm()));
  const [pendingFocus, setPendingFocus] = useState<MailFormField | null>(null);

  // ─── 입력 초안 (비밀번호 제외) ───
  //   base = 편집 대상의 서버 설정값. updated_at 은 동기화마다 바뀌어 쓰지 않는다.
  const base = isEdit ? draftBaseOf(initial!) : '';
  const draftKey = useDraftKey('mail-account-form', isEdit ? initial!.id : `new-${scope}`, businessId) || '';
  const { imap_password: _ip, smtp_password: _sp, ...formNoSecret } = form;
  const draftValue: MailAccountDraft = { form: formNoSecret, preset, base };
  const pristine = useRef<string>(JSON.stringify({ form: (({ imap_password: _a, smtp_password: _b, ...r }) => r)(initialForm()), preset }));
  const draft = useLocalDraft<MailAccountDraft>({
    key: draftKey, value: draftValue, enabled: !!draftKey,
    isEmpty: (v) => JSON.stringify({ form: v.form, preset: v.preset }) === pristine.current,
  });
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  useEffect(() => {
    const r = draft.restored;
    if (!r || !r.value || typeof r.value.form !== 'object') return;
    if ((r.value.base || '') !== base) { draft.clear(); return; } // 그 사이 설정이 바뀌었으면 옛 초안을 버린다
    const merged = { ...form, ...pickFormFields(r.value.form, isEdit) };
    setForm((prev) => ({ ...prev, ...pickFormFields(r.value.form, isEdit) }));
    if (needsAdvanced(merged)) setAdvanced(true);
    if (!isEdit && typeof r.value.preset === 'string') { setPreset(r.value.preset); presetPicked.current = true; }
    setRestoredAt(r.savedAt || Date.now());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const discardDraft = () => {
    draft.clear();
    setForm(initialForm());
    setPreset(isEdit ? 'custom' : startPreset.key);
    presetPicked.current = startPicked;
    setAdvanced(isEdit && needsAdvanced(initialForm()));
    setRestoredAt(null);
    setError(null);
  };
  const [submitting, setSubmitting] = useState(false);
  // ★ 실패는 «어느 칸» 과 함께 둔다 — 옛날엔 폼 맨 아래 상자 하나라 데스크탑·태블릿에서는 스크롤 밖에 떠
  //   «눌렀는데 아무 일도 안 일어남» 으로 읽혔다(2026-11-06 Irene «경고문구가 맨 아래에 떠서 모르는데»).
  //   빈칸·형식(화면 검사) = 그 칸으로 보내고 칸 밑에 이유 / 서버 거절 = 드로어 맨 위 경고 줄 + 문제 칸 표시 + [해당 칸으로 이동].
  const [error, setError] = useState<{ msg: string; field: MailFormField | null; server: boolean; code?: string } | null>(null);
  const [twoStep, setTwoStep] = useState<TwoStepAnswer>(null);
  const [guideEmph, setGuideEmph] = useState(false);
  const alertRef = useRef<HTMLDivElement>(null);
  const fieldRefs = useRef<Partial<Record<MailFormField, HTMLInputElement | null>>>({});
  const bindField = (f: MailFormField) => (el: HTMLInputElement | null) => { fieldRefs.current[f] = el; };
  const focusField = useCallback((f: MailFormField | null) => {
    const el = f ? fieldRefs.current[f] : null;
    if (!el) {
      // 접힌 칸이면 펼친 뒤(다음 렌더에 칸이 생긴다) 옮긴다 — 안 그러면 [해당 칸으로 이동] 이 먹통이다
      if (f) { setAdvanced(true); setPendingFocus(f); }
      return;
    }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!pendingFocus || !advanced) return;
    const el = fieldRefs.current[pendingFocus];
    setPendingFocus(null);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.focus({ preventScroll: true });
  }, [pendingFocus, advanced]);
  useEffect(() => {
    if (!error) return;
    if (error.field && !fieldRefs.current[error.field]) setAdvanced(true); // 문제 칸이 접혀 있으면 펼쳐 표시가 보이게
    if (error.server) {
      // 경고는 폼 첫 줄이다 — 굴러가는 상자를 맨 위로 올린다. scrollIntoView 는 폰에서 상자 안 고정 머리줄(뒤로·제목)
      //   밑으로 경고를 밀어 넣어 가렸다(390 실측). 상자를 못 찾으면 그때만 scrollIntoView.
      const el = alertRef.current;
      let box: HTMLElement | null = el?.parentElement || null;
      while (box && !(box.scrollHeight > box.clientHeight && /(auto|scroll)/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
      if (box) box.scrollTo({ top: 0, behavior: 'smooth' });
      else el?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      el?.focus({ preventScroll: true });
    } else {
      focusField(error.field);
    }
  }, [error, focusField]);
  const isBad = (f: MailFormField) => error?.field === f;
  // 그 칸을 다시 고치기 시작하면 표시를 거둔다(다른 칸을 고칠 때는 그대로)
  const touch = (f: MailFormField) => { if (error?.field === f) { setError(null); setGuideEmph(false); } };
  const fieldError = (f: MailFormField) => (error && !error.server && error.field === f)
    ? <FieldError data-testid={`mail-field-error-${f}`}>{error.msg}</FieldError> : null;

  const onPresetChange = (key: string) => {
    setPreset(key);
    const p = MAIL_PRESETS.find(x => x.key === key);
    if (p && p.imap_host) {
      setForm(prev => ({
        ...prev,
        imap_host: p.imap_host,
        imap_port: p.imap_port,
        smtp_host: p.smtp_host,
        smtp_port: p.smtp_port,
      }));
    } else if (key === 'custom') {
      // 직접 입력 — 앞 서비스(Gmail 등)의 서버가 접힌 칸에 남아 엉뚱한 곳으로 보내지 않게 비운다.
      //   받기 서버는 이메일 도메인으로 제안(imap.<도메인>), 보내기는 비워 서버가 받기 서버로 추정하게.
      setForm(prev => ({
        ...prev,
        imap_host: presetOfHost(prev.imap_host) || !prev.imap_host ? suggestImapHost(prev.email) : prev.imap_host,
        imap_port: 993,
        smtp_host: '',
        smtp_port: null,
      }));
    }
  };
  // 알려진 서비스면 서버·포트는 우리가 안다 — 받기 서버 칸도 접는다
  const knownPreset = isEdit ? !!hostToGuideKey(form.imap_host) : preset !== 'custom';

  // Gmail·Naver·Outlook·iCloud 는 계정 비밀번호로 IMAP 연결이 안 되고 앱 비밀번호를 발급해야 한다.
  // 항목명을 "비밀번호" 로만 두면 계정 비밀번호를 넣고 실패하는 사고가 반복 → 항목명 자체를 바꾼다.
  const appPwHost = hostToGuideKey(form.imap_host);
  const usesAppPassword = appPwHost === 'gmail' || appPwHost === 'naver' || appPwHost === 'outlook' || appPwHost === 'icloud';
  const passwordLabel = usesAppPassword
    ? (t('settings.fieldAppPassword', '앱 비밀번호') as string)
    : (t('settings.fieldPassword', '비밀번호') as string);

  const onSubmit = async () => {
    setError(null);
    setGuideEmph(false);
    const local = (msg: string, field: MailFormField) => setError({ msg, field, server: false });
    if (!form.email || !form.email.includes('@')) {
      local(t('settings.emailInvalid', '올바른 이메일을 입력하세요') as string, 'email');
      return;
    }
    if (!form.imap_host) { local(t('settings.imapHostRequired') as string, 'imap_host'); return; }
    if (!form.imap_username) { local(t('settings.imapUserRequired') as string, 'imap_username'); return; }
    if (!isEdit && !form.imap_password) {
      local(usesAppPassword
        ? (t('settings.appPasswordRequired', '앱 비밀번호를 입력하세요') as string)
        : (t('settings.passwordRequired', '비밀번호를 입력하세요') as string), 'imap_password');
      return;
    }
    setSubmitting(true);
    try {
      const payload: EmailAccountInput = {
        email: form.email,
        display_name: form.display_name || null,
        imap_host: form.imap_host,
        imap_port: form.imap_port,
        imap_username: form.imap_username,
        imap_tls: form.imap_tls,
        imap_folder: form.imap_folder,
        smtp_host: form.smtp_host || null,
        smtp_port: form.smtp_port || null,
        smtp_username: form.smtp_username || null,
        smtp_tls: form.smtp_tls,
        is_active: form.is_active,
      };
      // 비밀번호는 입력된 경우에만 전송 (편집 시 변경 안 함)
      if (form.imap_password) payload.imap_password = form.imap_password;
      if (form.smtp_password) payload.smtp_password = form.smtp_password;

      if (isEdit) {
        await updateEmailAccount(businessId, initial!.id, payload);
      } else {
        await createEmailAccount(businessId, { ...payload, scope });
      }
      draft.clear();
      await onSaved();
    } catch (e) {
      let code = (e as Error).message;
      if (ALLOWLIST_CODES.includes(code) && isPublicMailHost(form.imap_host)) code = 'imap_connect_failed';   // Gmail 등이 답하지 않는 것은 막힘이 아니다
      const guide = IMAP_ERROR_GUIDE[code];
      if (guide?.preset && guide.preset !== preset) setPreset(guide.preset); // 해당 provider 안내 박스 표시
      if (guide?.twoStepOff) setTwoStep('off');   // 구글이 거절 = 2단계 인증부터 의심 → 그 안내를 펼친다
      setGuideEmph(!!guide?.preset && guide.field === 'imap_password');
      if (!knownPreset && CUSTOM_OPEN_CODES.includes(code)) setAdvanced(true);
      setError({ msg: guide ? (t(guide.key, guide.def) as string) : code, field: guide?.field || null, server: true, code });
    } finally {
      setSubmitting(false);
    }
  };

  const currentPreset = MAIL_PRESETS.find(p => p.key === preset);

  return (
    <>
      <DetailDrawer.Header onClose={onClose}>
        <DrawerTitle>{isEdit ? t('settings.editTitle', '메일 계정 편집') as string : t('settings.addTitle', '메일 계정 등록') as string}</DrawerTitle>
      </DetailDrawer.Header>
      <DetailDrawer.Body>
        <Form>
          {restoredAt !== null && (
            <FormDraftNote
              savedAt={restoredAt} onDiscard={discardDraft} testId="mail-account-draft-restored"
              hint={t('settings.draftNoPassword', '비밀번호는 저장하지 않아요 — 다시 넣어 주세요.') as string}
            />
          )}
          {error?.server && (
            <ErrorBox ref={alertRef} role="alert" tabIndex={-1} data-testid="mail-form-alert">
              <span>{error.msg}</span>
              {error.field && (
                <JumpBtn type="button" onClick={() => focusField(error.field)}>
                  {t('settings.jumpToField') as string}
                </JumpBtn>
              )}
            </ErrorBox>
          )}
          {/* 응답 없음 = 해외 접속 차단 의심 → 관리자에게 보낼 허용 요청서 + [다시 확인](= 같은 저장 검사 다시) */}
          {error?.server && error.code && ALLOWLIST_CODES.includes(error.code) && !isPublicMailHost(form.imap_host) && (
            <MailAllowlistRequest
              businessId={businessId} email={form.email} connected={isEdit} watched={!isEdit}
              imap={form.imap_host ? { host: form.imap_host, port: Number(form.imap_port) || 993 } : null}
              smtp={{ host: form.smtp_host || form.imap_host.replace(/^imap\./, 'smtp.'), port: Number(form.smtp_port) || 587 }}
              onRecheck={onSubmit} rechecking={submitting}
            />
          )}
          {!isEdit && (
            <ScopeNote $personal={scope === 'personal'}>
              {scope === 'personal'
                ? t('settings.scopeNotePersonal', '개인 메일 — 나에게만 보입니다.') as string
                : t('settings.scopeNoteTeam', '회사 공용 메일 — 모든 팀원이 인박스에서 함께 봅니다.') as string}
            </ScopeNote>
          )}
          {!isEdit && (
            <Field>
              <Label>{t('settings.preset', '서비스') as string}</Label>
              <PlanQSelect
                size="sm" isSearchable={false}
                value={{ value: preset, label: currentPreset?.label || 'Custom' }}
                onChange={(opt) => { presetPicked.current = true; onPresetChange((opt as PlanQSelectOption | null)?.value as string || 'custom'); }}
                options={MAIL_PRESETS.map(p => ({ value: p.key, label: p.label }))}
              />
              {APP_PASSWORD_GUIDES[preset] && (
                <ConnectGuide guide={APP_PASSWORD_GUIDES[preset]} twoStep={twoStep} onTwoStep={setTwoStep} emphasize={guideEmph} />
              )}
            </Field>
          )}
          {isEdit && hostToGuideKey(form.imap_host) && APP_PASSWORD_GUIDES[hostToGuideKey(form.imap_host)!] && (
            <ConnectGuide guide={APP_PASSWORD_GUIDES[hostToGuideKey(form.imap_host)!]} twoStep={twoStep} onTwoStep={setTwoStep} emphasize={guideEmph} />
          )}

          <Field>
            <Label>{t('settings.fieldEmail', '이메일') as string} <Required>*</Required></Label>
            <Input
              type="email" value={form.email} data-testid="mail-account-email"
              ref={bindField('email')} $invalid={isBad('email')} aria-invalid={isBad('email') || undefined}
              onChange={e => {
                touch('email');
                const email = e.target.value;
                // ★ 아이디 칸은 이메일을 **계속 따라간다**(사용자가 따로 고치기 전까지). 여태 `빈 칸일 때만` 채워서
                //   첫 글자에서 멈췄다 — 운영 네이버 계정의 보내기 아이디가 한 글자로 저장돼 발송이 전부 거절됐다.
                const follows = (v?: string | null) => !v || v === form.email;
                // 직접 입력의 받기 서버도 사용자가 따로 고치기 전까지 도메인을 따라간다(imap.<도메인>)
                const hostFollows = !isEdit && preset === 'custom' && (!form.imap_host || form.imap_host === suggestImapHost(form.email));
                setForm({
                  ...form, email,
                  imap_username: follows(form.imap_username) ? email : form.imap_username,
                  smtp_username: follows(form.smtp_username) ? email : form.smtp_username,
                  imap_host: hostFollows ? suggestImapHost(email) : form.imap_host,
                });
                // 도메인 자동 감지 → 서버 정보 자동 완성 + provider 안내 표시
                const auto = detectPresetByEmail(email);
                if (!isEdit && auto && auto !== preset) onPresetChange(auto);
                else if (!isEdit && !auto && !presetPicked.current && preset !== 'custom' && /@[^@\s]+\.[^@\s]+$/.test(email)) onPresetChange('custom');
              }}
              placeholder={t('settings.emailPh', 'contact@회사.com') as string}
              disabled={isEdit}
            />
            {fieldError('email')}
          </Field>

          <Field>
            {/* 이 값이 그대로 고객 메일함의 발신자 이름이 된다 — 항목명을 표시 이름이라고만 두니
                구글이 정한 계정명(예: IRENE WP)이 브랜드 대신 나가는 사고가 났다. */}
            <Label>{t('settings.fieldFromName', '발신 이름') as string}</Label>
            <Input
              type="text" value={form.display_name || ''} data-testid="mail-account-from-name"
              onChange={e => setForm({ ...form, display_name: e.target.value })}
              placeholder={t('settings.fromNamePh', '예: PlanQ · 회사 고객지원') as string}
            />
            <FieldHint>{t('settings.fromNameHint', '받는 사람 메일함에 이 이름으로 표시돼요. 비우면 메일 주소만 보입니다.') as string}</FieldHint>
          </Field>

          {!knownPreset && (
            <Field>
              <Label>{t('settings.fieldImapHost', '받는 메일 서버 (IMAP)') as string} <Required>*</Required></Label>
              <Input
                type="text" value={form.imap_host} data-testid="mail-account-imap-host"
                ref={bindField('imap_host')} $invalid={isBad('imap_host')} aria-invalid={isBad('imap_host') || undefined}
                onChange={e => { touch('imap_host'); setForm({ ...form, imap_host: e.target.value }); }}
                placeholder={t('settings.imapHostPh', 'imap.회사.com') as string}
              />
              <FieldHint>{t('settings.imapHostHint', '메일 호스팅 업체가 알려 준 받는 서버 주소예요. 모르면 «imap.도메인» 을 먼저 넣어 보세요.') as string}</FieldHint>
              {fieldError('imap_host')}
            </Field>
          )}
          <Field>
            <Label>
              {passwordLabel}
              {!isEdit && <Required>*</Required>}
              {isEdit && <PasswordHint>{t('settings.passwordEditHint', '(비워두면 기존 유지)') as string}</PasswordHint>}
            </Label>
            <Input
              type="password" value={form.imap_password} data-testid="mail-account-imap-pw"
              ref={bindField('imap_password')} $invalid={isBad('imap_password')} aria-invalid={isBad('imap_password') || undefined}
              /* 앱비밀번호 provider 만 공백 제거 — 일반 IMAP 은 중간 공백이 유효한 비밀번호일 수 있어
                 입력 자체를 막으면 안 된다 (백엔드 normalizeImapPassword 와 같은 기준). */
              onChange={e => (touch('imap_password'), setForm({
                ...form,
                imap_password: usesAppPassword ? e.target.value.replace(/[\s\u00A0]/g, '') : e.target.value,
              }))}
              autoComplete="new-password"
              placeholder={usesAppPassword ? (t('settings.appPasswordPh', '계정 비밀번호가 아닌, 발급받은 앱 비밀번호') as string) : undefined}
            />
            {fieldError('imap_password')}
          </Field>

          <AdvancedToggle
            type="button" data-testid="mail-account-advanced-toggle"
            aria-expanded={advanced} onClick={() => setAdvanced(v => !v)}
          >
            <Chevron $open={advanced} aria-hidden>▸</Chevron>
            {t('settings.advanced', '고급 설정 (포트·로그인 아이디·보내기 서버)') as string}
          </AdvancedToggle>
          {advanced && (
            <AdvancedBox data-testid="mail-account-advanced">
              <AdvancedHint>{t('settings.advancedHint', '대부분은 그대로 두면 돼요. 메일 호스팅 업체가 다른 값을 알려 줬을 때만 바꾸세요.') as string}</AdvancedHint>
              <SectionTitle>{t('settings.imapSection', '받기 (IMAP)') as string}</SectionTitle>
              {/* 받기 칸 정렬 (2026-12-02 Irene «로그인 아이디 옆에 포트») —
                  알려진 계정: «서버 + 포트» 한 줄, 로그인 아이디는 아래 한 줄.
                  직접 입력: 서버 칸은 위 «받는 메일 서버» 에 있으니 «로그인 아이디 + 포트» 한 줄.
                  도움말은 줄 아래 전체 폭 — 두 입력창 위아래가 맞게. */}
              {(() => {
                const portField = (
                  <Field>
                    <Label>{t('settings.fieldPort', '포트') as string}</Label>
                    <Input
                      type="number" value={form.imap_port} data-testid="mail-account-imap-port"
                      onChange={e => setForm({ ...form, imap_port: Number(e.target.value) || 993 })}
                    />
                  </Field>
                );
                const usernameField = (
                  <Field>
                    <Label>{t('settings.fieldUsername', '로그인 아이디') as string} <Required>*</Required></Label>
                    <Input
                      type="text" value={form.imap_username} data-testid="mail-account-imap-user"
                      ref={bindField('imap_username')} $invalid={isBad('imap_username')} aria-invalid={isBad('imap_username') || undefined}
                      onChange={e => { touch('imap_username'); setForm({ ...form, imap_username: e.target.value }); }}
                      placeholder={form.email}
                    />
                    {fieldError('imap_username')}
                  </Field>
                );
                const usernameHint = (
                  <FieldHint>{t('settings.loginIdHint', '메일 서비스에 로그인할 때 쓰는 아이디예요. Gmail·네이버·Outlook 은 위 이메일 주소와 같아요(자동으로 채워져요).') as string}</FieldHint>
                );
                const pop3Hint = (Number(form.imap_port) === 995 || Number(form.imap_port) === 110) && (
                  <PortHint data-testid="mail-account-pop3-hint">{t('settings.portPop3Hint') as string}</PortHint>
                );
                return knownPreset ? (
                  <>
                    <Grid2>
                      <Field>
                        <Label>{t('settings.fieldHost', '서버') as string}</Label>
                        <Input
                          type="text" value={form.imap_host}
                          ref={bindField('imap_host')} $invalid={isBad('imap_host')} aria-invalid={isBad('imap_host') || undefined}
                          onChange={e => { touch('imap_host'); setForm({ ...form, imap_host: e.target.value }); }}
                        />
                        {fieldError('imap_host')}
                      </Field>
                      {portField}
                    </Grid2>
                    {pop3Hint}
                    <Field>
                      {usernameField}
                      {usernameHint}
                    </Field>
                  </>
                ) : (
                  <>
                    <Field>
                      <Grid2 data-testid="mail-account-imap-login-row">
                        {usernameField}
                        {portField}
                      </Grid2>
                      {usernameHint}
                    </Field>
                    {pop3Hint}
                  </>
                );
              })()}

              <SectionTitle>{t('settings.smtpSection', '보내기 (SMTP)') as string} <Optional>{t('settings.optional', '선택') as string}</Optional></SectionTitle>
              <SmtpHint>{t('settings.smtpHint') as string}</SmtpHint>
              <Grid2>
                <Field>
                  <Label>{t('settings.fieldHost', '서버') as string}</Label>
                  <Input
                    type="text" value={form.smtp_host || ''} data-testid="mail-account-smtp-host"
                    ref={bindField('smtp_host')} $invalid={isBad('smtp_host')} aria-invalid={isBad('smtp_host') || undefined}
                    onChange={e => { touch('smtp_host'); setForm({ ...form, smtp_host: e.target.value }); }}
                    placeholder={expectedSmtpHost(form.imap_host || '') || (t('settings.smtpHostPh', 'smtp.회사.com') as string)}
                  />
                </Field>
                <Field>
                  <Label>{t('settings.fieldPort', '포트') as string}</Label>
                  <Input
                    type="number" value={form.smtp_port || ''}
                    onChange={e => setForm({ ...form, smtp_port: Number(e.target.value) || null })}
                    placeholder="587"
                  />
                </Field>
              </Grid2>
              <Field>
                <Label>{t('settings.fieldUsername', '로그인 아이디') as string}</Label>
                <Input
                  type="text" value={form.smtp_username || ''}
                  ref={bindField('smtp_username')} $invalid={isBad('smtp_username')} aria-invalid={isBad('smtp_username') || undefined}
                  onChange={e => { touch('smtp_username'); setForm({ ...form, smtp_username: e.target.value }); }}
                  placeholder={form.imap_username || undefined}
                />
                <FieldHint>{t('settings.smtpLoginIdHint', '비우면 받기의 로그인 아이디를 그대로 써요.') as string}</FieldHint>
              </Field>
              <Field>
                <Label>{passwordLabel} {isEdit && <PasswordHint>{t('settings.passwordEditHint', '(비워두면 기존 유지)') as string}</PasswordHint>}</Label>
                <Input
                  type="password" value={form.smtp_password} data-testid="mail-account-smtp-pw"
                  ref={bindField('smtp_password')} $invalid={isBad('smtp_password')} aria-invalid={isBad('smtp_password') || undefined}
                  onChange={e => { touch('smtp_password'); setForm({ ...form, smtp_password: e.target.value }); }}
                  autoComplete="new-password"
                />
                <FieldHint>{t('settings.smtpPwHint', '비우면 위 비밀번호를 그대로 써요.') as string}</FieldHint>
              </Field>
            </AdvancedBox>
          )}

          <TrustNote spot="mailConnect" />
        </Form>
      </DetailDrawer.Body>
      <DetailDrawer.Footer>
        <ActionBtn type="button" data-testid="mail-account-cancel" onClick={onClose} disabled={submitting}>
          {t('settings.cancel', '취소') as string}
        </ActionBtn>
        <PrimaryBtn type="button" data-testid="mail-account-submit" onClick={onSubmit} disabled={submitting}>
          {submitting ? t('settings.saving', '저장 중...') as string : isEdit ? t('settings.save', '저장') as string : t('settings.add', '등록') as string}
        </PrimaryBtn>
      </DetailDrawer.Footer>
    </>
  );
};

export default MailAccountEditForm;

// ─── styled ────────────────────────────────────
// 버튼 셋은 목록 화면(EmailAccountSettings)도 이 파일에서 가져다 쓴다 — 한 벌.
export const AddBtn = styled.button`
  height: 36px; padding: 0 14px;
  background: #14B8A6; color: #FFFFFF;
  border: none; border-radius: 8px;
  font-size: 0.8125rem; font-weight: 600;
  cursor: pointer;
  &:hover { background: #0D9488; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;
export const PrimaryBtn = styled(AddBtn)``;
export const ActionBtn = styled.button`
  height: 30px; padding: 0 12px;
  background: transparent; color: #475569;
  border: 1px solid #E2E8F0; border-radius: 6px;
  font-size: 0.75rem; font-weight: 600;
  cursor: pointer;
  &:hover:not(:disabled) { background: #F8FAFC; border-color: #CBD5E1; color: #0F172A; }
  &:disabled { opacity: 0.55; cursor: not-allowed; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;
const DrawerTitle = styled.div`font-size: 1rem; font-weight: 700; color: #0F172A;`;
const Form = styled.div`display: flex; flex-direction: column; gap: 14px;`;
const Field = styled.div`display: flex; flex-direction: column; gap: 5px;`;
const Label = styled.label`font-size: 0.75rem; font-weight: 600; color: #475569; display: flex; align-items: center; gap: 4px;`;
const FieldHint = styled.span`font-size: 0.6875rem; font-weight: 500; color: #94A3B8; line-height: 1.5;`;
const Required = styled.span`color: #EF4444;`;
const PortHint = styled.div`font-size: 0.75rem; font-weight: 500; color: #B45309; background: #FFFBEB; border: 1px solid #FDE68A; border-radius: 8px; padding: 8px 10px; line-height: 1.5;`;
const PasswordHint = styled.span`font-size: 0.6875rem; color: #94A3B8; font-weight: 500; margin-left: 4px;`;
const Optional = styled.span`font-size: 0.6875rem; color: #94A3B8; font-weight: 500; margin-left: 4px;`;
const Input = styled.input<{ $invalid?: boolean }>`
  height: 36px; padding: 0 10px;
  border: 1px solid ${p => p.$invalid ? '#FCA5A5' : '#E2E8F0'}; border-radius: 6px;
  background: ${p => p.$invalid ? '#FEF2F2' : '#FFFFFF'};
  font-size: 0.8125rem; color: #0F172A;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
  &:disabled { background: #F8FAFC; color: #94A3B8; cursor: not-allowed; }
`;
const Grid2 = styled.div`display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 10px; & input { min-width: 0; width: 100%; box-sizing: border-box; }`;
const SectionTitle = styled.div`
  font-size: 0.8125rem; font-weight: 700; color: #0F172A;
  margin-top: 8px; padding-top: 12px;
  border-top: 1px solid #E2E8F0;
  display: flex; align-items: center;
`;
const AdvancedToggle = styled.button`
  all: unset; cursor: pointer; align-self: flex-start;
  display: inline-flex; align-items: center; gap: 6px; min-height: 32px;
  font-size: 0.75rem; font-weight: 600; color: #475569;
  &:hover { color: #0F172A; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; border-radius: 4px; }
`;
const Chevron = styled.span<{ $open: boolean }>`
  display: inline-block; font-size: 0.6875rem; color: #94A3B8;
  transform: rotate(${p => p.$open ? 90 : 0}deg); transition: transform 0.15s;
`;
const AdvancedBox = styled.div`display: flex; flex-direction: column; gap: 14px; margin-top: -6px;`;
const AdvancedHint = styled.div`font-size: 0.6875rem; color: #64748B; line-height: 1.5;`;
const SmtpHint = styled.div`font-size: 0.6875rem; color: #64748B; line-height: 1.5; padding: 8px 10px; background: #F8FAFC; border-radius: 6px;`;
const ErrorBox = styled.div`
  display: flex; flex-direction: column; align-items: flex-start; gap: 6px;
  padding: 10px 12px; line-height: 1.55;
  background: #FEF2F2; border: 1px solid #FECACA; border-radius: 6px;
  font-size: 0.75rem; color: #B91C1C;
  &:focus { outline: none; }
`;
const JumpBtn = styled.button`
  all: unset; cursor: pointer; font-weight: 700; color: #991B1B; text-decoration: underline;
  &:focus-visible { outline: 2px solid #FCA5A5; outline-offset: 2px; border-radius: 2px; }
`;
const FieldError = styled.span`font-size: 0.6875rem; font-weight: 600; color: #B91C1C; line-height: 1.5;`;
const ScopeNote = styled.div<{ $personal: boolean }>`
  font-size: 0.75rem; font-weight: 600; line-height: 1.5;
  padding: 10px 12px; border-radius: 8px;
  background: ${p => p.$personal ? '#F8FAFC' : '#EFF6FF'};
  color: ${p => p.$personal ? '#475569' : '#1E40AF'};
  border: 1px solid ${p => p.$personal ? '#E2E8F0' : '#BFDBFE'};
`;
