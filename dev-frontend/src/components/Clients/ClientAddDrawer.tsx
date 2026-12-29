// 고객 추가 — «추가(우리가 관리) / 초대 보내기» 한 폼(같은 CreateDrawer). 드로어 «이 고객 초대» 도 같은 폼을 그 고객으로 연다.
//   2026-10-16 설정 > 고객 화면에서 **빼서** Q sale > 고객 탭이 쓴다(docs/CLIENT_SCREENS_MERGE_DESIGN.md).
//   서버: POST /api/clients/:biz/invite (client_id 가 있으면 같은 행 승격) · POST /api/clients/:biz/managed (메일 없음).
//   2026-10-22 받은 명함 → 고객(docs/NAME_CARD_V3_STRATEGY.md 9절 결정 1): 명함 값으로 채워 «직접 관리» 로 열고,
//   이미 있는 고객이면 [그 고객의 담당자로 붙이기] 를 먼저 보인다. 같은 워크스페이스 멤버의 명함은 고객으로 넣지 않는다.
//   2026-10-23 «추가» 와 «초대» 를 가른다(docs/CLIENT_ADD_INVITE_DESIGN.md, Fable): 기본은 **추가**(메일 없음) ·
//   초대는 받는 주소를 적은 확인창을 거친다 · `source`(메일·게스트 링크·고객 대화)를 주면 서버가 만든 고객에 그 자리를 붙인다.
import { useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import { attachCardToClient, attachValuesToClient, saveCardPhoto, readMailSignature, getWebformText, SALE_PREFILL_EVENT, type CardIntake, type SalePrefillDetail } from '../../services/sale';
import ConfirmDialog from '../Common/ConfirmDialog';
import CreateDrawer from '../Common/CreateDrawer';
import TrustNote from '../Common/TrustNote';
import PlanQSelect from '../Common/PlanQSelect';
import { SegmentedToggle, SegmentedBtn } from '../Common/segmentedToggle';
import { isExternalPartner, usePartnerKindLabel } from '../Common/PartnerKindBadge';
import { Helper } from './clientDetailStyles';

type Kind = 'customer' | 'vendor' | 'freelancer' | 'other';

/** 만든 고객에 붙일 «그 자리» — 서버 services/clientLinkSource 와 같은 세 종류 */
export interface ClientSource { kind: 'email_thread' | 'guest_link' | 'conversation'; id: number }

export interface InviteTarget {
  id: number;
  display_name: string | null;
  company_name: string | null;
  invite_email?: string | null;
  email?: string | null;
  kind?: string | null;
}

interface Props {
  open: boolean;
  onClose: () => void;
  businessId: number;
  /** 메일 «고객으로 저장» 등 바깥에서 채워 여는 값 */
  prefill?: { name?: string; email?: string; company?: string; phone?: string; job_title?: string; department?: string; kind?: Kind } | null;
  /** 받은 명함에서 왔을 때 — 보관본 id 와 서버 판정(동료 명함·이미 있는 고객) */
  fromCard?: { savedCardId: number; colleague: boolean; match: CardIntake['match'] } | null;
  /** 명함 사진에서 왔을 때 — 원본 파일(저장 뒤 그 고객의 파일로 남긴다) · 이미 있는 고객 · 못 읽었을 때 안내 */
  fromPhoto?: { file: File; match: CardIntake['match']; notice: string | null } | null;
  /** 메일 «고객으로 저장» 에서 왔을 때 — 그 메일의 서명으로 빈 칸(회사·직함·부서·전화)을 채운다(2026-10-22) */
  fromMail?: { threadId: number } | null;
  /** 이 자리(메일·게스트 링크·고객 대화)에서 열었을 때 — 만든 고객에 이것을 붙인다(그 메일과 같은 주소의 메일도) */
  source?: ClientSource | null;
  /** 있으면 «이 고객 초대» — 그 행을 승격한다(새 행 X). 모드는 초대로 고정 */
  inviteFor?: InviteTarget | null;
  /** 끝난 뒤 — 새로 만든 고객 id(직접 관리) 또는 승격한 고객 id */
  onDone?: (clientId: number | null) => void;
  /** 409 «이미 있는 고객» 에서 [그 고객 열기] */
  onOpenExisting?: (clientId: number) => void;
  /** 프로젝트 > 고객 탭에서 열 때 — 만든 고객을 이 프로젝트에 붙인다(2026-10-22 Fable 판정 3).
   *  직접 관리 = 만든 뒤 {client_id} 로 붙임(초대 메일 없음) · 초대 = 프로젝트 초대 문 하나(메일 한 통) */
  projectId?: number | null;
}

export default function ClientAddDrawer({ open, onClose, businessId, prefill, fromCard, fromPhoto, fromMail, source, inviteFor, onDone, onOpenExisting, projectId }: Props) {
  const { t } = useTranslation('clients');
  const kindLabel = usePartnerKindLabel();
  const kindOptions = useMemo(() => (['customer', 'vendor', 'freelancer', 'other'] as Kind[]).map((k) => ({ value: k, label: kindLabel(k) })), [kindLabel]);

  const [mode, setMode] = useState<'invite' | 'managed'>('managed');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  // 이미 있던 고객이라 고른 유형이 쓰이지 않았다 — 말없이 닫지 않고 알린다(유형은 고객 정보에서만 바꾼다 · D140)
  const [kept, setKept] = useState<{ id: number; kind: string } | null>(null);
  const [phone, setPhone] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [department, setDepartment] = useState('');
  const [attaching, setAttaching] = useState(false);
  const [kind, setKind] = useState<Kind>('customer');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existingId, setExistingId] = useState<number | null>(null);
  // 초대는 만들어졌지만 메일이 안 나간 경우(0-F) — 닫지 않고 이유와 다음 행동을 말한다
  const [mailWarn, setMailWarn] = useState(false);
  // 초대 확인창(받는 주소를 적는다 — 외부 발송은 확인을 받는다)
  const [confirmInvite, setConfirmInvite] = useState(false);
  // 이 자리가 이미 다른 고객에 붙어 있을 때(409 already_client) · 웹폼 릴레이 발신자(400 relay_sender_use_manual)
  const [boundId, setBoundId] = useState<number | null>(null);
  const [relay, setRelay] = useState(false);
  // 초대 메일에 함께 보낼 말(선택 · 2026-11-16 Irene «고객초대할 때 메시지도 넣을 수 있어야지») — 서버가 500자로 자른다
  const [inviteMessage, setInviteMessage] = useState('');

  // 열릴 때마다 처음부터 — 대상(inviteFor)·채움값(prefill)을 반영한다
  useEffect(() => {
    if (!open) return;
    // 명함에서 왔으면 «직접 관리» 로 연다 — 받은 명함은 아직 초대할 사이가 아닌 경우가 대부분이다
    //   메일 서명에서 왔을 때도 «직접 관리» — 서명이 주는 전화·직함·부서 칸이 그 모드에만 있다(초대로 바꿀 수 있다)
    //   2026-10-23 — 기본은 언제나 «추가»(메일이 안 나가는 쪽). 초대는 사람이 고른다.
    setKept(null); setMode('managed'); setError(null); setExistingId(null); setMailWarn(false); setBoundId(null); setRelay(false); setConfirmInvite(false); setInviteMessage('');
    setPhone(prefill?.phone || ''); setJobTitle(prefill?.job_title || ''); setDepartment(prefill?.department || '');
    if (inviteFor) {
      setName(inviteFor.display_name || inviteFor.company_name || '');
      setEmail(inviteFor.invite_email || inviteFor.email || '');
      setCompany(inviteFor.company_name || '');
      setKind(((inviteFor.kind as Kind) || 'customer'));
    } else {
      setName(prefill?.name || ''); setEmail(prefill?.email || ''); setCompany(prefill?.company || ''); setKind(prefill?.kind || 'customer');
    }
    // ★ 값으로 비교한다 — 부르는 쪽이 객체를 새로 만들어 넘기면 입력 중에 폼이 비워진다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, inviteFor?.id, prefill?.name, prefill?.email, prefill?.kind, fromCard?.savedCardId, fromPhoto?.file, fromMail?.threadId]);

  // 메일 서명 → 빈 칸 채우기. ★ 사람이 이미 친 칸은 덮지 않는다(읽는 사이 입력을 시작할 수 있다).
  //   위 «처음부터» 효과 뒤에 돈다(같은 렌더의 효과는 적은 순서대로).
  const [sigState, setSigState] = useState<'idle' | 'reading' | 'filled' | 'none' | 'failed' | 'usage_limit'>('idle');
  const [sigMatch, setSigMatch] = useState<{ id: number; name: string | null } | null>(null);
  useEffect(() => {
    setSigMatch(null);
    if (!open || !fromMail?.threadId || !prefill?.email) { setSigState('idle'); return undefined; }
    let alive = true;
    setSigState('reading');
    readMailSignature(businessId, fromMail.threadId, prefill.email, prefill.name)
      .then((r) => {
        if (!alive) return;
        const v = r.values;
        const fill = (set: (fn: (prev: string) => string) => void, val: string | null | undefined) => {
          if (val) set((prev) => (prev.trim() ? prev : val));
        };
        fill(setName, v.name); fill(setCompany, v.company); fill(setPhone, v.mobile || v.phone);
        fill(setJobTitle, v.job_title); fill(setDepartment, v.department);
        setSigMatch(r.match);
        setSigState(r.found ? 'filled' : 'none');
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setSigState(String((e as Error)?.message || '').includes('usage_limit') ? 'usage_limit' : 'failed');
      });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fromMail?.threadId, prefill?.email, businessId]);

  // 명함 사진 미리보기 — 읽은 값과 사진을 나란히 대조할 수 있게
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!open || !fromPhoto?.file) { setPhotoUrl(null); return undefined; }
    const u = URL.createObjectURL(fromPhoto.file);
    setPhotoUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [open, fromPhoto?.file]);
  // 사진은 저장이 끝난 뒤 그 고객의 파일로 남긴다 — 실패해도 고객은 이미 만들어졌으니 막지 않는다
  const keepPhoto = async (clientId: number, contactId?: number | null) => {
    if (!fromPhoto?.file) return;
    try { await saveCardPhoto(businessId, clientId, fromPhoto.file, contactId || null); } catch { /* 사진만 빠진다 — 담당자 절에서 다시 볼 수 있다 */ }
  };

  const managed = mode === 'managed' && !inviteFor;
  const partner = isExternalPartner(kind);
  // 유형 칸 자리는 **연 자리**로 정한다 — 고르는 중에 칸이 옮겨 다니지 않게
  const kindFirst = isExternalPartner(prefill?.kind);
  const disabled = !!kept || !!fromCard?.colleague || (managed ? (!name.trim() && !company.trim()) : (!name.trim() || !email.trim()));

  // 이미 있는 고객에 이 명함을 담당자로 붙인다(서버가 대표/추가를 가른다) — 끝나면 그 고객을 연다
  const attachTo = async (clientId: number) => {
    if ((!fromCard && !fromPhoto) || attaching) return;
    setAttaching(true); setError(null);
    try {
      if (fromCard) await attachCardToClient(businessId, clientId, fromCard.savedCardId);
      else {
        // 사진에서 읽은 값 — 사람이 폼에서 고친 지금 값을 붙인다
        const r = await attachValuesToClient(businessId, clientId, {
          name: name.trim() || null, company: company.trim() || null, email: email.trim() || null,
          mobile: phone.trim() || null, job_title: jobTitle.trim() || null, department: department.trim() || null,
        });
        await keepPhoto(clientId, r.contact?.id || null);
      }
      onClose();
      onOpenExisting?.(clientId);
    } catch (e) {
      setError((e as Error).message === 'already_member' ? t('fromCard.colleague') : t('fromCard.attachFailed'));
    } finally { setAttaching(false); }
  };

  // 저장이 끝난 뒤 — 실제 유형이 고른 것과 다르면 창을 두고 알린다
  const finish = (id: number | null, actualKind?: string | null) => {
    if (id && actualKind && actualKind !== kind) setKept({ id, kind: actualKind });
    else onClose();
    onDone?.(id);
  };

  const submitManaged = async () => {
    if (!name.trim() && !company.trim()) { setError(t('addModal.errNameOrCompany')); return; }
    const res = await apiFetch(`/api/clients/${businessId}/managed`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim() || null, company_name: company.trim() || null,
        email: email.trim() || null, phone: phone.trim() || null, kind,
        job_title: jobTitle.trim() || null, department: department.trim() || null,
        ...(source ? { source } : {}),
      }),
    });
    const j = await res.json().catch(() => null);
    if (sourceRefused(res.status, j)) return;
    if (res.status === 409 && j?.existing_client_id) {
      setExistingId(Number(j.existing_client_id));
      setError(t('addModal.errExists'));
      return;
    }
    if (!res.ok || !j?.success) {
      throw new Error(j?.message === 'invalid_email' ? t('addModal.errInvalidEmail') : j?.message === 'already_member' ? t('addModal.errAlreadyMember') : (j?.message || t('inviteModal.errFailed')));
    }
    if (j.data?.id) await keepPhoto(Number(j.data.id));
    if (projectId && j.data?.id) await linkToProject(Number(j.data.id));
    finish(j.data?.id ?? null, j.data?.kind);
  };

  // 프로젝트에 붙이기 — 서버가 직접 관리 고객이면 토큰·메일·알림 없이 붙인다
  const linkToProject = async (clientId: number) => {
    const r = await apiFetch(`/api/projects/${projectId}/clients`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId }),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.success) throw new Error(j?.message === 'already_member' ? t('addModal.errAlreadyMember') : t('addModal.errLinkProject'));
  };

  // 출처를 붙일 수 없을 때 — 이미 다른 고객 / 웹폼 릴레이. 처리했으면 true
  const sourceRefused = (status: number, j: { message?: string; existing_client_id?: number } | null): boolean => {
    if (status === 409 && j?.message === 'already_client' && j.existing_client_id) {
      setBoundId(Number(j.existing_client_id));
      setError(t('addModal.errAlreadyClient'));
      return true;
    }
    if (status === 400 && j?.message === 'relay_sender_use_manual') {
      setRelay(true);
      setError(t('addModal.relayUseManual'));
      return true;
    }
    return false;
  };

  // 409 «이미 있는 고객» 에서 — 이 메일을 그 고객에 붙인다(우측 패널 고객 칸과 같은 연결 API)
  // autosave-exempt: 액션 버튼(그 고객에 이 메일 연결) — 입력란이 아니다
  const linkMailTo = async (clientId: number) => {
    if (source?.kind !== 'email_thread' || attaching) return;
    setAttaching(true); setError(null);
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-threads/${source.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: clientId }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) throw new Error('link_failed');
      onClose();
      onDone?.(clientId);
    } catch { setError(t('addModal.errLinkMail')); } finally { setAttaching(false); }
  };

  // 웹폼 릴레이 — 본문을 Q sale 문의 추가 칸으로 넘겨 이름·연락처를 뽑게 한다(옛 [고객으로 등록] 의 동작 그대로)
  const readFromBody = async () => {
    if (source?.kind !== 'email_thread') return;
    try {
      const w = await getWebformText(businessId, source.id);
      window.dispatchEvent(new CustomEvent<SalePrefillDetail>(SALE_PREFILL_EVENT, { detail: { text: w.text, emailThreadId: source.id } }));
      onClose();
    } catch { setError(t('inviteModal.errFailed')); }
  };

  const submitInvite = async () => {
    if (!name.trim() || !email.trim()) { setError(t('inviteModal.errRequired')); return; }
    if (projectId && !inviteFor) {
      // 프로젝트 초대 문 하나 — 워크스페이스 고객 행도 거기서 만든다(초대 메일 한 통). 워크스페이스 초대를 따로 부르면 두 통이 된다.
      const r = await apiFetch(`/api/projects/${projectId}/clients`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), company_name: company.trim() || null, kind, message: inviteMessage.trim() || undefined }),
      });
      const pj = await r.json().catch(() => null);
      if (!r.ok || !pj?.success) throw new Error(pj?.message === 'already_member' ? t('addModal.errAlreadyMember') : pj?.message === 'client_archived' ? t('addModal.errClientArchived') : (pj?.message || t('inviteModal.errFailed')));
      finish((pj.data?.client_id as number | undefined) ?? null, pj.data?.client_kind);
      return;
    }
    const res = await apiFetch(`/api/clients/${businessId}/invite`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(), email: email.trim(), company_name: company.trim() || null, kind,
        ...(inviteMessage.trim() ? { message: inviteMessage.trim() } : {}),
        ...(inviteFor ? { client_id: inviteFor.id } : {}),
        ...(source ? { source } : {}),
      }),
    });
    const j = await res.json().catch(() => null);
    if (sourceRefused(res.status, j)) return;
    if (res.status === 409 && j?.message === 'Client already exists') throw new Error(t('addModal.errExists'));
    if (!res.ok || !j?.success) throw new Error(j?.message === 'already_member' ? t('addModal.errAlreadyMember') : (j?.message || t('inviteModal.errFailed')));
    const id = (j.data?.id as number | undefined) ?? null;
    if (j.data && j.data.invite_email_sent === false) { setMailWarn(true); onDone?.(id); return; }
    finish(id, j.data?.kind);
  };

  const run = async (fn: () => Promise<void>) => {
    setError(null); setExistingId(null); setMailWarn(false); setBoundId(null); setRelay(false);
    setSubmitting(true);
    try { await fn(); } catch (e) {
      setError((e as Error).message);
    } finally { setSubmitting(false); }
  };
  const submit = async () => {
    if (submitting) return;
    if (managed) { await run(submitManaged); return; }
    // 초대 — 메일이 나가는 버튼이라 보낼 주소를 적어 먼저 묻는다
    if (!name.trim() || !email.trim()) { setError(t('inviteModal.errRequired')); return; }
    setConfirmInvite(true);
  };

  const kindField = (
    <Field data-testid="clients-add-kind"><FieldLabel>{t('kind.label', { defaultValue: '유형' }) as string}</FieldLabel>
        <PlanQSelect size="md" isClearable={false} isSearchable={false}
          value={kindOptions.find((o) => o.value === kind)} options={kindOptions}
          onChange={(o) => setKind((((o as { value?: string })?.value) as Kind) || 'customer')} />
      </Field>
  );

  return (
    <CreateDrawer
      open={open}
      onClose={onClose}
      title={inviteFor ? t('addModal.inviteThisTitle') : managed ? t(partner ? 'addModal.titlePartner' : 'addModal.titleManaged') : t(partner ? 'addModal.titlePartnerInvite' : 'inviteModal.title')}
      onSubmit={submit}
      submitting={submitting}
      submitLabel={managed ? t('addModal.submitManaged') : t('inviteModal.submit')}
      submitDisabled={disabled}
      submitTestId="clients-add-submit"
    >
      {photoUrl && <PhotoPreview src={photoUrl} alt={t('cardPhoto.previewAlt') as string} data-testid="clients-add-card-photo" />}
      {fromPhoto?.notice && <WarnBlock role="status" data-testid="clients-add-photo-notice">{fromPhoto.notice}</WarnBlock>}
      {fromPhoto && !fromPhoto.notice && <Helper>{t('cardPhoto.checkHint')}</Helper>}
      {fromPhoto && fromPhoto.match && (
        <InfoBlock data-testid="clients-add-card-match">
          <span>{t('fromCard.matchFound', { name: fromPhoto.match.name || `#${fromPhoto.match.id}` })}</span>
          <AttachBtn type="button" disabled={attaching} onClick={() => void attachTo(fromPhoto.match!.id)} data-testid="clients-add-card-attach">
            {t('fromCard.attach')}
          </AttachBtn>
        </InfoBlock>
      )}
      {sigState === 'reading' && <Helper data-testid="clients-add-sig-reading">{t('fromMail.reading')}</Helper>}
      {sigState === 'filled' && <Helper data-testid="clients-add-sig-filled">{t('fromMail.filled')}</Helper>}
      {sigState === 'none' && <Helper data-testid="clients-add-sig-none">{t('fromMail.none')}</Helper>}
      {(sigState === 'failed' || sigState === 'usage_limit') && (
        <WarnBlock role="status" data-testid="clients-add-sig-failed">{t(sigState === 'usage_limit' ? 'fromMail.usageLimit' : 'fromMail.failed')}</WarnBlock>
      )}
      {sigMatch && (
        <InfoBlock data-testid="clients-add-sig-match">
          <span>{t('fromCard.matchFound', { name: sigMatch.name || `#${sigMatch.id}` })}</span>
          {onOpenExisting && (
            <AttachBtn type="button" onClick={() => { onOpenExisting(sigMatch.id); onClose(); }} data-testid="clients-add-sig-open-existing">
              {t('addModal.openExisting')}
            </AttachBtn>
          )}
        </InfoBlock>
      )}
      {fromCard?.colleague && <WarnBlock role="alert" data-testid="clients-add-card-colleague">{t('fromCard.colleague')}</WarnBlock>}
      {fromCard && !fromCard.colleague && fromCard.match && (
        <InfoBlock data-testid="clients-add-card-match">
          <span>{t('fromCard.matchFound', { name: fromCard.match.name || `#${fromCard.match.id}` })}</span>
          <AttachBtn type="button" disabled={attaching} onClick={() => void attachTo(fromCard.match!.id)} data-testid="clients-add-card-attach">
            {t('fromCard.attach')}
          </AttachBtn>
        </InfoBlock>
      )}
      {!inviteFor && (
        <ModeRow>
          <SegmentedToggle role="tablist" aria-label={t('addClient') as string}>
            <SegmentedBtn type="button" role="tab" aria-selected={mode === 'managed'} $active={mode === 'managed'}
              data-testid="clients-add-mode-managed" onClick={() => { setMode('managed'); setError(null); setExistingId(null); }}>
              {t('addModal.modeManaged')}
            </SegmentedBtn>
            <SegmentedBtn type="button" role="tab" aria-selected={mode === 'invite'} $active={mode === 'invite'}
              data-testid="clients-add-mode-invite" onClick={() => { setMode('invite'); setError(null); setExistingId(null); }}>
              {t('addModal.modeInvite')}
            </SegmentedBtn>
          </SegmentedToggle>
          <Helper>{managed ? t(partner ? 'addModal.modeManagedHelpPartner' : 'addModal.modeManagedHelp') : t(partner ? 'addModal.modeInviteHelpPartner' : 'addModal.modeInviteHelp')}</Helper>
          {managed && partner && (
            <InfoBlock data-testid="clients-add-partner-noaccount">
              <span>{t('addModal.partnerNoAccount')}</span>
              <AttachBtn type="button" onClick={() => { setMode('invite'); setError(null); setExistingId(null); }} data-testid="clients-add-partner-to-invite">
                {t('addModal.partnerToInvite')}
              </AttachBtn>
            </InfoBlock>
          )}
        </ModeRow>
      )}
      {source && <Helper data-testid="clients-add-source-hint">{t(source.kind === 'email_thread' ? 'addModal.sourceMail' : 'addModal.sourceChat')}</Helper>}
      <Field><FieldLabel>{t('inviteModal.name')} {!managed && <Req>*</Req>}</FieldLabel><FieldInput autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t('inviteModal.namePlaceholder') as string} /></Field>
      {kindFirst && kindField}
      <Field><FieldLabel>{managed ? t('addModal.emailOptional') : <>{t('inviteModal.email')} <Req>*</Req></>}</FieldLabel><FieldInput value={email} onChange={(e) => setEmail(e.target.value)} placeholder="client@example.com" type="email" /></Field>
      {managed && (
        <Field><FieldLabel>{t('addModal.phone')}</FieldLabel><FieldInput value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t('addModal.phonePlaceholder')} type="tel" inputMode="tel" /></Field>
      )}
      <Field><FieldLabel>{t('inviteModal.company')}</FieldLabel><FieldInput value={company} onChange={(e) => setCompany(e.target.value)} placeholder={t('inviteModal.companyPlaceholder') as string} /></Field>
      {managed && (
        <>
          <Field><FieldLabel>{t('contacts.field.job_title')}</FieldLabel><FieldInput value={jobTitle} maxLength={100} onChange={(e) => setJobTitle(e.target.value)} data-testid="clients-add-job-title" /></Field>
          <Field><FieldLabel>{t('contacts.field.department')}</FieldLabel><FieldInput value={department} maxLength={100} onChange={(e) => setDepartment(e.target.value)} data-testid="clients-add-department" /></Field>
        </>
      )}
      {!kindFirst && kindField}
      {!managed && (
        <Field><FieldLabel>{t('inviteModal.message', '함께 보낼 말 (선택)')}</FieldLabel>
          {/* draft-exempt: 확인창까지 한 화면에서 끝나는 초대 메일 문구 — 창을 닫으면 버린다 */}
          <FieldTextarea value={inviteMessage} maxLength={500} rows={3} onChange={(e) => setInviteMessage(e.target.value)}
            placeholder={t('inviteModal.messagePlaceholder', '초대 메일에 함께 실을 말 — 예: 프로젝트 진행 상황을 여기서 공유드릴게요.') as string}
            data-testid="clients-invite-message" />
        </Field>
      )}
      {!managed && !partner && <Helper>{t('inviteModal.helper')}</Helper>}
      {!managed && <TrustNote spot="clientInvite" />}
      {error && (
        <WarnBlock role="alert" data-testid="clients-add-error">
          {error}
          {existingId != null && (fromPhoto || (fromCard && !fromCard.colleague)) && (
            <ExistingLink type="button" disabled={attaching} onClick={() => void attachTo(existingId)} data-testid="clients-add-card-attach-existing">
              {t('fromCard.attach')}
            </ExistingLink>
          )}
          {existingId != null && onOpenExisting && (
            <ExistingLink type="button" onClick={() => { const id = existingId; onClose(); onOpenExisting(id); }}>
              {t('addModal.openExisting')}
            </ExistingLink>
          )}
          {existingId != null && source?.kind === 'email_thread' && (
            <ExistingLink type="button" disabled={attaching} onClick={() => void linkMailTo(existingId)} data-testid="clients-add-link-mail">
              {t('addModal.linkThisMail')}
            </ExistingLink>
          )}
          {boundId != null && onOpenExisting && (
            <ExistingLink type="button" onClick={() => { const id = boundId; onClose(); onOpenExisting(id); }} data-testid="clients-add-open-bound">
              {t('addModal.openExisting')}
            </ExistingLink>
          )}
          {relay && source?.kind === 'email_thread' && (
            <ExistingLink type="button" onClick={() => void readFromBody()} data-testid="clients-add-read-body">
              {t('addModal.readFromBody')}
            </ExistingLink>
          )}
        </WarnBlock>
      )}
      {kept && (
        <InfoBlock role="status" data-testid="clients-add-kind-kept">
          <span>{t('addModal.kindKept', { kind: kindLabel(kept.kind) })}</span>
          {onOpenExisting && (
            <AttachBtn type="button" onClick={() => { const id = kept.id; onClose(); onOpenExisting(id); }}>{t('addModal.openInfo')}</AttachBtn>
          )}
        </InfoBlock>
      )}
      {mailWarn && <WarnBlock role="alert" data-testid="clients-invite-mail-failed">{t('inviteModal.emailFailed')}</WarnBlock>}
      <ConfirmDialog
        isOpen={confirmInvite}
        onClose={() => setConfirmInvite(false)}
        onConfirm={() => { setConfirmInvite(false); void run(submitInvite); }}
        title={t('addModal.inviteConfirmTitle')}
        message={t('addModal.inviteConfirmBody', { email: email.trim() })}
        confirmText={t('addModal.inviteConfirm')}
        variant="info"
      />
    </CreateDrawer>
  );
}

const ModeRow = styled.div`display:flex;flex-direction:column;align-items:flex-start;gap:8px;`;
const Field = styled.div`display:flex;flex-direction:column;gap:4px;`;
const FieldLabel = styled.label`font-size:0.75rem;font-weight:600;color:#0F172A;`;
const FieldInput = styled.input`height:38px;padding:0 12px;border:1px solid #E2E8F0;border-radius:8px;font-size:0.8125rem;color:#0F172A;font-family:inherit;background:#FFF;&:focus{outline:none;border-color:#14B8A6;box-shadow:0 0 0 3px rgba(20,184,166,0.1);}&::placeholder{color:#CBD5E1;}`;
const FieldTextarea = styled.textarea`padding:8px 12px;border:1px solid #E2E8F0;border-radius:8px;font-size:0.8125rem;color:#0F172A;font-family:inherit;line-height:1.5;resize:vertical;min-height:64px;background:#FFF;&:focus{outline:none;border-color:#14B8A6;box-shadow:0 0 0 3px rgba(20,184,166,0.1);}&::placeholder{color:#CBD5E1;}`;
const Req = styled.span`color:#F43F5E;margin-left:2px;`;
const WarnBlock = styled.div`margin-top:4px;padding:10px 12px;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;color:#991b1b;font-size:0.75rem;`;
const PhotoPreview = styled.img`display:block;width:100%;max-height:220px;object-fit:contain;border-radius:8px;border:1px solid #E2E8F0;background:#F8FAFC;`;
const InfoBlock = styled.div`display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px 12px;background:#F0FDFA;border:1px solid #99F6E4;border-radius:8px;color:#0F766E;font-size:0.75rem;`;
const AttachBtn = styled.button`flex-shrink:0;min-height:32px;padding:0 12px;border-radius:8px;border:1px solid #0D9488;background:#0D9488;color:#FFF;font-size:0.75rem;font-weight:600;cursor:pointer;&:disabled{opacity:0.6;cursor:default;}`;
const ExistingLink = styled.button`margin-left:8px;padding:0;border:none;background:none;color:#0F766E;font-weight:600;font-size:inherit;cursor:pointer;text-decoration:underline;`;
