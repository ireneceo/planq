// 서명 받기 모달 — 서명자(칸마다 · 명단 칸은 SignRosterInput) · 만료일 · 메모 · 채팅 카드 토글 · 발송 → 결과 화면
import React, { useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { requestSignatures, type PostDetail, type SignatureRequest } from '../../services/posts';
import { useResendPrefill } from './useResendPrefill';
import SingleDateField from '../Common/SingleDateField';
import { listProjectConversations, listBusinessConversations, listBusinessMembers, type ApiConversation } from '../../services/qtalk';
import { listClientsForBilling, type ApiClientLite } from '../../services/invoices';
import PlanQSelect, { type PlanQSelectOption } from '../Common/PlanQSelect';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useEscapeStack } from '../../hooks/useEscapeStack';
import { isEnterAction } from '../../utils/imeKey';
import { readSignatureFields, readSignerItems, signersMissingCaptions, type DocSignatureField } from '../../utils/signatureFields';
import SignatureSpotsStep from './SignatureSpotsStep';
import { useSignDocSaver } from './useSignDocSaver';
import SignViewOtpToggle from './SignViewOtpToggle';
import SignOutboundScope from './SignOutboundScope';
import BillingTermsSection from './BillingTermsSection';
import SignSlotThemInput from './SignSlotThemInput';
import SignRosterInput, { rosterSignerPayload, ROSTER_MAX, type RosterEntry } from './SignRosterInput';
import { circledNo } from './SignatureField';
import { SignerFields, SignerEmailInput, SignerNameInput } from './signerInputs';
import { SignStepsBar, SignRecipients, useSignatureLock } from './SignRequestSteps';
import { useAuth } from '../../contexts/AuthContext';
import { useTimeFormat } from '../../hooks/useTimeFormat';

interface Props {
  open: boolean;
  onClose: () => void;
  post: PostDetail;
  onSent: (signatures: SignatureRequest[], visibilityRaised?: { from: string | null; to: string; audience: 'project' | 'members' } | null) => void;
  /** 이 창에서 문서에 서명란을 넣었을 때 — 상위가 상세를 새로 고친다 */
  onPostUpdated?: (post: PostDetail) => void;
  /** 1단계에서 [편집에서 직접 넣기] — 창을 닫고 편집으로 */
  onOpenEditor?: () => void;
}

interface SignerRow { id: number; email: string; name: string; }

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
let nextRowId = 1;

const PostSignatureModal: React.FC<Props> = ({ open, onClose, post, onSent, onPostUpdated, onOpenEditor }) => {
  const navigate = useNavigate();
  const { user: me } = useAuth();
  // 만료일도 화면 언어를 따른다 — 'ko-KR' 를 못 박으면 영어 화면에 한국어 날짜가 섞인다
  const { formatDate } = useTimeFormat();
  const { t } = useTranslation('qdocs');
  const [signers, setSigners] = useState<SignerRow[]>([{ id: nextRowId++, email: '', name: '' }]);
  // 운영 #239 — 서명 요청 vs 확인 요청. 확인은 OTP·서명 캔버스 없이 "확인했습니다 / 의견" 만.
  //   무거운 확인이 필요하면 서명 요청을 쓰면 된다 — 이 선택이 곧 인증 수위 선택이다.
  const [kind, setKind] = useState<'sign' | 'confirm'>('sign');
  const [note, setNote] = useState('');
  const [viewOtp, setViewOtp] = useState(false);   // 본문도 인증번호 뒤에(2026-12-10) — 내부·기밀은 서버가 강제
  const [expiryPick, setExpiryPick] = useState<7 | 14 | 30 | 'custom'>(14);
  const [customExpiry, setCustomExpiry] = useState<string>('');
  const [sendChat, setSendChat] = useState(true);
  const [convOptions, setConvOptions] = useState<PlanQSelectOption[]>([]);
  const [convId, setConvId] = useState<number | null>(post.conversation_id);
  // 워크스페이스 멤버 + 고객 — 서명자 picker 옵션
  const [contactOptions, setContactOptions] = useState<Array<PlanQSelectOption & { email: string; name: string }>>([]);
  // 워크스페이스 멤버만 — «보내는 쪽» 칸에 세울 수 있는 사람(설계 §3: 기본값은 요청을 보낸 사람)
  const [memberOptions, setMemberOptions] = useState<Array<PlanQSelectOption & { userId: number; name: string }>>([]);
  // 문서에 그려진 서명란. 있으면 «칸마다 배정», 없으면 종전처럼 문서 끝 서명 영역.
  // 이 창에서 서명란을 넣었으면 그 문서로 칸을 읽는다(상위 상세가 새로 고쳐지기 전에도)
  // 1단계가 문서를 고친다 — 저장 줄은 useSignDocSaver 한 곳(같은 문서를 두 곳에서 PUT 하지 않는다).
  // 서명 요청이 살아 있으면 문서가 잠긴다 — 그때 1단계는 읽기 전용(SignRequestSteps.useSignatureLock)
  const [docLocked, setDocLocked] = useSignatureLock(open, post.id);
  const { contentOverride, inserting, stageDoc, flushDoc, saveDoc } = useSignDocSaver({
    open, post, onPostUpdated, onLocked: () => setDocLocked(true), onError: (m) => setError(m),
  });
  const fields = useMemo<DocSignatureField[]>(
    () => (open ? readSignatureFields(contentOverride ?? post.content_json) : []), [open, post.content_json, contentOverride]);
  const useSlots = fields.length > 0 && kind === 'sign';
  // ★ 2026-10-05 (Irene: *"서명 보낼 때 서명란 없이 보내? 서명란이 문서에 마음대로 만든 곳에 있는게 의미 없잖아"*)
  //   서명 요청은 **서명란이 있어야** 보낸다. 없으면 서명이 문서 끝 별도 영역에 붙고, 본문에 손으로 적은
  //   «서명: ____» 자리는 그대로 비어 있어 서명본이 «어디에 서명했는지» 를 말하지 못한다.
  //   확인 요청(가벼운 확인)은 서명 칸이 필요 없으므로 그대로다.
  const needsFields = kind === 'sign' && fields.length === 0;
  // 한 사람에게 서명 칸이 둘 이상인데 칸 이름이 없으면 1단계에서 멈춘다(SignatureSpotsStep 이 입력란을 보여 준다, 2026-10-16)
  const needsCaptions = useMemo(
    () => kind === 'sign' && open && signersMissingCaptions(readSignerItems(contentOverride ?? post.content_json)).length > 0,
    [kind, open, contentOverride, post.content_json]);
  // 서명 요청은 3단계다(docs/SIGNATURE_ITEMS_DESIGN.md §2-1) — ① 서명 자리 ② 서명할 사람 ③ 보내기.
  //   Irene: *"UI UX에서 바로 알아야 하는 거야 … 순서가 편집이랑 서명설정 보내기 등이 되는거야"*
  //   확인 요청은 서명 자리가 필요 없으므로 한 장 그대로다.
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const stepped = kind === 'sign';
  const goNext = async () => {
    if (step === 1 && !(await flushDoc())) return;
    setStep((step + 1) as 2 | 3);
  };
  // 칸 → 서명자. 받는 쪽은 email/name, 보내는 쪽은 멤버 user_id.
  const [slotMap, setSlotMap] = useState<Record<number, { email: string; name: string; userId: number | null }>>({});
  const [rosterMap, setRosterMap] = useState<Record<number, RosterEntry[]>>({});   // 서명자 명단 칸 — 칸 번호별 여러 명(2026-12-11)
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ count: number; inApp: number; viaChat: boolean; convId: number | null } | null>(null);
  const firstEmailRef = useRef<HTMLInputElement | null>(null);
  // 고쳐서 다시 보내기 — 지난 회차 받는 분을 그대로 채운다(useResendPrefill, 2026-10-23)
  const [resendRows, setResendRows] = useResendPrefill({
    open, postId: post.id,
    defaultNote: t('sign.resendNoteDefault', { defaultValue: '요청하신 수정 사항을 반영했습니다.' }) as string,
    setKind, setNote, setSlotMap, setRosterMap,
    setSigners: (rows) => setSigners(rows.map((r) => ({ id: nextRowId++, ...r }))),
  });

  useBodyScrollLock(open);
  useEscapeStack(open && !busy, onClose);

  // 모달 진입 시 첫 입력 focus
  useEffect(() => {
    if (open) setTimeout(() => firstEmailRef.current?.focus(), 50);
  }, [open]);

  // 멤버 + 고객 통합 — 서명자 자동완성 picker
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    Promise.all([
      listBusinessMembers(post.business_id).catch(() => []),
      listClientsForBilling(post.business_id).catch(() => [] as ApiClientLite[]),
    ]).then(([members, clients]) => {
      if (cancelled) return;
      const opts: Array<PlanQSelectOption & { email: string; name: string }> = [];
      members.forEach(m => {
        const email = m.user?.email;
        const name = m.name || m.user?.name || '';
        if (email) {
          opts.push({
            value: `m-${m.user_id}`,
            label: `${name} · ${email} · ${t('sign.contactMember', { defaultValue: '멤버' }) as string}`,
            email, name,
          });
        }
      });
      clients.forEach(c => {
        const email = c.invite_email || c.billing_contact_email || c.tax_invoice_email;
        const name = c.display_name || c.company_name || c.biz_name || '';
        if (email) {
          opts.push({
            value: `c-${c.id}`,
            label: `${name} · ${email} · ${t('sign.contactClient', { defaultValue: '고객' }) as string}`,
            email, name,
          });
        }
      });
      setContactOptions(opts);
      setMemberOptions(members
        .filter(m => m.user_id)
        .map(m => ({
          value: String(m.user_id),
          label: `${m.name || m.user?.name || ''}${m.user?.email ? ` · ${m.user.email}` : ''}`,
          userId: Number(m.user_id),
          name: m.name || m.user?.name || '',
        })));
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, post.business_id]);

  const pickContact = (opt: (typeof contactOptions)[number] | null) => {
    if (!opt) return;
    // 이미 추가된 이메일이면 무시
    const exists = signers.some(s => s.email.trim().toLowerCase() === opt.email.toLowerCase());
    if (exists) return;
    setSigners(prev => {
      // 첫 빈 행이 있으면 거기에 채우고, 없으면 새 행 추가
      const emptyIdx = prev.findIndex(r => !r.email.trim());
      if (emptyIdx >= 0) {
        return prev.map((r, i) => i === emptyIdx ? { ...r, email: opt.email, name: opt.name } : r);
      }
      return [...prev, { id: nextRowId++, email: opt.email, name: opt.name }];
    });
  };

  // 칸 기본값 — «보내는 쪽» 은 요청을 보낸 사람(= 나). Irene 2026-09-22 결정.
  //   이미 사람이 고른 칸은 건드리지 않는다(다시 열 때 고른 값이 튕기면 안 된다).
  useEffect(() => {
    if (!open || !useSlots) return;
    setSlotMap(prev => {
      const next = { ...prev };
      let changed = false;
      fields.forEach(f => {
        if (next[f.slot]) return;
        next[f.slot] = f.party === 'us'
          ? { email: '', name: me?.name || '', userId: me?.id == null ? null : Number(me.id) }
          : { email: '', name: '', userId: null };
        changed = true;
      });
      return changed ? next : prev;
    });
  }, [open, useSlots, fields, me?.id, me?.name]);

  // 대화방 목록 (프로젝트 scope면 그 프로젝트, 전역이면 워크스페이스 전체)
  useEffect(() => {
    if (!open) return;
    const fetcher = post.project_id
      ? listProjectConversations(post.project_id)
      : listBusinessConversations(post.business_id);
    fetcher.then((list: ApiConversation[]) => {
      const sorted = [...list].sort((a, b) => {
        const ad = a.last_message_at || a.created_at; const bd = b.last_message_at || b.created_at;
        return (bd || '').localeCompare(ad || '');
      });
      const opts = sorted.map(c => ({ value: c.id, label: c.display_name || c.title || `#${c.id}` }));
      setConvOptions(opts);
      // 기본 대화방은 **이 문서와 이어진 곳만** (2026-10-05, Irene: "아무 상관도 없는 게 선택되어 있었어.
      //   디폴트는 넣고 싶으면 연결된 프로젝트 채팅방이어야지. 그것도 고객채팅방").
      //   ① 문서가 이어진 대화방 ② 연결된 프로젝트의 고객 채팅방 ③ 없으면 고르지 않고 카드 보내기도 끈다.
      //   여태는 프로젝트가 없으면 워크스페이스 전체에서 **최근 대화방**을 골라 켜 두었다.
      const linked = post.conversation_id && sorted.some(c => c.id === post.conversation_id) ? post.conversation_id : null;
      const projectCustomer = post.project_id ? (sorted.find(c => c.channel_type === 'customer')?.id ?? null) : null;
      const def = linked ?? projectCustomer;
      setConvId(def);
      setSendChat(!!def);
    }).catch(() => setConvOptions([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, post.project_id, post.business_id]);

  // 만료 일자 계산
  const expiresInDays = useMemo(() => {
    if (expiryPick === 'custom' && customExpiry) {
      const d = new Date(customExpiry);
      const today = new Date(); today.setHours(0, 0, 0, 0);
      return Math.max(1, Math.ceil((d.getTime() - today.getTime()) / 86400000));
    }
    return typeof expiryPick === 'number' ? expiryPick : 14;
  }, [expiryPick, customExpiry]);

  // 서명자 행 조작
  const addRow = () => setSigners(prev => [...prev, { id: nextRowId++, email: '', name: '' }]);
  const removeRow = (id: number) => {
    setSigners(prev => prev.length === 1 ? prev : prev.filter(r => r.id !== id));
  };
  const updateRow = (id: number, patch: Partial<SignerRow>) => {
    setSigners(prev => prev.map(r => r.id === id ? { ...r, ...patch } : r));
  };

  // 키보드: Enter → 새 행, Backspace 빈 이메일 → 행 삭제
  const handleKey = (e: React.KeyboardEvent<HTMLInputElement>, idx: number, field: 'email' | 'name') => {
    if (isEnterAction(e) && field === 'name') {
      e.preventDefault();
      addRow();
      setTimeout(() => {
        const next = document.querySelectorAll<HTMLInputElement>('[data-signer-email]');
        next[idx + 1]?.focus();
      }, 30);
    }
    if (e.key === 'Backspace' && field === 'email' && !signers[idx].email && signers.length > 1) {
      e.preventDefault();
      removeRow(signers[idx].id);
      setTimeout(() => {
        const next = document.querySelectorAll<HTMLInputElement>('[data-signer-email]');
        next[Math.max(0, idx - 1)]?.focus();
      }, 30);
    }
  };

  const validSigners = signers.filter(s => EMAIL_RE.test(s.email.trim()));
  // 칸 배정 모드 — 칸 하나라도 비면 보내지 않는다. 빈 칸으로 보내면 그 칸은 영영 서명되지 않는다.
  const rosterMax = ROSTER_MAX - fields.filter(f => !f.group).length;
  const slotPayload = useMemo(() => fields.flatMap(f => {
    if (f.group) return rosterSignerPayload(f.slot, rosterMap[f.slot] || []);
    const v = slotMap[f.slot] || { email: '', name: '', userId: null };
    return [f.party === 'us'
      ? { slot: f.slot, party: 'us' as const, user_id: v.userId ?? undefined, email: '', name: v.name.trim() || undefined }
      : { slot: f.slot, party: 'them' as const, email: v.email.trim().toLowerCase(), name: v.name.trim() || undefined }];
  }), [fields, slotMap, rosterMap]);
  const slotsFilled = slotPayload.every(p => (p.party === 'us' ? !!p.user_id : EMAIL_RE.test(p.email)))
    && fields.every(f => !f.group || ((rosterMap[f.slot]?.length || 0) > 0 && (rosterMap[f.slot]?.length || 0) <= rosterMax));
  const canSubmit = !needsFields && (useSlots ? slotsFilled : validSigners.length > 0) && !busy;

  const submit = async () => {
    setError(null);
    if (useSlots && !slotsFilled) { setError(t('sign.slotIncomplete', { defaultValue: '모든 서명란에 서명할 사람을 지정하세요' }) as string); return; }
    if (!useSlots && validSigners.length === 0) { setError(t('sign.noSigners', '서명자 이메일을 1명 이상 입력하세요') as string); return; }
    setBusy(true);
    try {
      const r = await requestSignatures(post.id, {
        signers: useSlots
          ? slotPayload.map(p => (p.party === 'us'
            ? { email: '', name: p.name, party: 'us' as const, slot: p.slot, user_id: p.user_id }
            : { email: p.email, name: p.name, party: 'them' as const, slot: p.slot }))
          : validSigners.map(s => ({ email: s.email.trim().toLowerCase(), name: s.name.trim() || undefined })),
        kind,
        note: note.trim() || undefined, view_otp: viewOtp,
        expires_in_days: expiresInDays,
        send_chat: sendChat && !!convId,
        conversation_id: sendChat && convId ? convId : undefined,
      });
      // 메일이 나가는 것은 받는 쪽뿐이다 — 보내는 쪽(우리)은 앱 안에서 서명한다. 전체 수로 세면 «3명에게 메일» 이 거짓이 된다(2026-10-05 실측).
      const inApp = r.signatures.filter(sg => sg.party === 'us').length;
      setDone({ count: r.signatures.length - inApp, inApp, viaChat: !!r.chat_message_id, convId: sendChat && convId ? convId : null });
      onSent(r.signatures, r.visibility_raised);
    } catch (e) {
      const code = (e as Error).message;   // 서버 코드 → 문구(단체 서명 상한·메일 한도·칸 중복 — 2026-12-11). 모르는 코드는 그대로
      setError((code && t(`sign.errCode.${code}`, { defaultValue: code })) || (t('sign.failed', '서명 요청 실패') as string));
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setSigners([{ id: nextRowId++, email: '', name: '' }]);
    setNote(''); setExpiryPick(14); setCustomExpiry('');
    setError(null); setDone(null); setStep(1); setResendRows(null);
  };

  const closeAll = () => { reset(); onClose(); };

  if (!open) return null;

  return (
    <Backdrop onClick={() => !busy && closeAll()}>
      <Dialog onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={t('sign.title', '서명 받기') as string}>
        <Header>
          <Title>
            <PenIcon>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></svg>
            </PenIcon>
            {t('sign.title', '서명 받기')}
          </Title>
          <CloseBtn type="button" onClick={closeAll} disabled={busy} aria-label={t('common.close', '닫기') as string}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </CloseBtn>
        </Header>

        {done ? (
          <DoneBody>
            <DoneCircle>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            </DoneCircle>
            <DoneTitle>{t('sign.doneTitle', '서명 요청을 보냈습니다')}</DoneTitle>
            <DoneList>
              {done.count > 0 && <li>{t('sign.doneEmail', '{{n}}명에게 이메일을 발송했습니다', { n: done.count })}</li>}
              {done.inApp > 0 && <li>{t('sign.doneInApp', '보내는 쪽 {{n}}명은 메일 없이 이 문서에서 서명합니다(확인 필요에도 뜹니다)', { n: done.inApp })}</li>}
              {done.viaChat && <li>{t('sign.doneChat', '채팅에도 카드 메시지를 보냈습니다')}</li>}
              <li>{t('sign.doneExpiry', '서명 진행 상태는 문서 상세에서 확인할 수 있습니다')}</li>
            </DoneList>
            <DoneActions>
              <SecondaryBtn type="button" onClick={() => { reset(); }}>{t('sign.again', '추가 요청')}</SecondaryBtn>
              {done.viaChat && done.convId && (
                <SecondaryBtn type="button" onClick={() => { closeAll(); navigate(`/talk/${done.convId}`); }}>
                  {t('sign.goChat', '채팅방 가서 보기')}
                </SecondaryBtn>
              )}
              <PrimaryBtn type="button" onClick={closeAll}>{t('common.close', '닫기')}</PrimaryBtn>
            </DoneActions>
          </DoneBody>
        ) : (
          <Body>
            {resendRows && (
              <ResendNote role="status" data-testid="sign-resend-prefilled">
                {t('sign.resendPrefilled', { defaultValue: '지난번 받는 분 정보를 그대로 넣었어요. 바꿀 것만 고치세요.' })}
              </ResendNote>
            )}
            <Section>
              {/* #239 — 요청 종류. 라벨이 아래 섹션 문구까지 바꾼다(서명자 vs 확인 요청 대상). */}
              {(!stepped || step === 1) && <>
              <KindRow role="radiogroup" aria-label={t('sign.kindLabel', { defaultValue: '요청 종류' }) as string}>
                <KindBtn type="button" role="radio" aria-checked={kind === 'sign'} $on={kind === 'sign'} onClick={() => setKind('sign')}>
                  {t('sign.kindSign', { defaultValue: '서명 요청' }) as string}
                </KindBtn>
                <KindBtn type="button" role="radio" aria-checked={kind === 'confirm'} $on={kind === 'confirm'} onClick={() => setKind('confirm')}>
                  {t('sign.kindConfirm', { defaultValue: '확인 요청' }) as string}
                </KindBtn>
              </KindRow>
              <SectionHint>{kind === 'confirm'
                ? t('sign.kindConfirmHint', { defaultValue: '받는 분이 링크를 열어 "확인했습니다" 를 누르거나 의견을 남깁니다. 별도 인증 절차가 없어 가볍습니다.' }) as string
                : t('sign.kindSignHint', { defaultValue: '받는 분이 이메일 인증(6자리 코드) 후 서명합니다. 계약처럼 무게가 필요한 문서에 씁니다.' }) as string}</SectionHint>
              </>}
              {stepped && <SignStepsBar step={step} />}
              {stepped && step === 1 && (
                <SignatureSpotsStep contentJson={contentOverride ?? post.content_json} busy={inserting} locked={docLocked}
                  onSaveDoc={saveDoc} onStageDoc={stageDoc} onFlushDoc={flushDoc} onOpenEditor={onOpenEditor} />
              )}
              {(!stepped || step === 2) && <>
              <SectionLabel>{kind === 'confirm'
                ? t('sign.confirmers', { defaultValue: '확인 요청 받는 분' }) as string
                : t('sign.signers', '서명자')}</SectionLabel>
              <SectionHint>{useSlots
                ? t('sign.slotHint', { defaultValue: '서명 자리마다 서명할 사람을 지정하세요.' }) as string
                : t('sign.signersHintV2', { defaultValue: '멤버·고객을 검색해 빠르게 추가하거나, 아래에 이메일을 직접 입력하세요. Enter 로 새 행 추가.' }) as string}</SectionHint>

              {useSlots ? (
                <SlotList data-testid="sign-slot-list">
                  {fields.map(f => {
                    if (f.group) return <SignRosterInput key={f.slot} slot={f.slot} label={f.label} entries={rosterMap[f.slot] || []} max={rosterMax} circled={circledNo(f.slot)}
                      contacts={contactOptions} members={memberOptions} taken={fields.filter(o => !o.group).map(o => slotMap[o.slot]).filter(Boolean)} onChange={(next) => setRosterMap(prev => ({ ...prev, [f.slot]: next }))} />;
                    const v = slotMap[f.slot] || { email: '', name: '', userId: null };
                    const invalid = f.party === 'them' && !!v.email && !EMAIL_RE.test(v.email.trim());
                    return (
                      <SlotRow key={f.slot} $invalid={invalid}>
                        <SlotCap>
                          <SlotNo>{f.slot}</SlotNo>
                          <SlotParty $us={f.party === 'us'}>
                            {f.label || (f.party === 'us'
                              ? t('sign.partyUs', { defaultValue: '보내는 쪽' }) as string
                              : t('sign.partyThem', { defaultValue: '받는 쪽' }) as string)}
                          </SlotParty>
                        </SlotCap>
                        {f.party === 'us' ? (
                          <SlotBody>
                            <PlanQSelect
                              size="sm"
                              options={memberOptions}
                              value={memberOptions.find(o => o.userId === v.userId) || null}
                              onChange={(opt) => {
                                const m = opt as (typeof memberOptions)[number] | null;
                                setSlotMap(prev => ({ ...prev, [f.slot]: { email: '', name: m?.name || '', userId: m?.userId ?? null } }));
                              }}
                              placeholder={t('sign.pickMember', { defaultValue: '서명할 멤버 선택' }) as string}
                              isSearchable
                            />
                            <SlotNote>{t('sign.usNote', { defaultValue: '보내는 쪽은 메일 없이 앱 안에서 서명합니다(로그인이 본인 확인).' }) as string}</SlotNote>
                          </SlotBody>
                        ) : (
                          <SlotBody>
                            <SignSlotThemInput slot={f.slot} value={v} contacts={contactOptions}
                              onChange={(nv) => setSlotMap(prev => ({ ...prev, [f.slot]: { ...v, ...nv } }))} />
                          </SlotBody>
                        )}
                      </SlotRow>
                    );
                  })}
                </SlotList>
              ) : null}

              {!useSlots && contactOptions.length > 0 && (
                <ContactPickWrap>
                  <PlanQSelect
                    size="sm"
                    options={contactOptions}
                    value={null}
                    onChange={(opt) => pickContact(opt as (typeof contactOptions)[number] | null)}
                    placeholder={t('sign.contactSearchPh', { defaultValue: '멤버·고객 검색해 추가 (이름·이메일)' }) as string}
                    isClearable
                    isSearchable
                  />
                </ContactPickWrap>
              )}
              {!useSlots && <SignerList>
                {signers.map((s, idx) => {
                  const valid = !s.email || EMAIL_RE.test(s.email.trim());
                  return (
                    <SignerRowWrap key={s.id} $invalid={!valid}>
                      <Avatar>{(s.email || '?').trim()[0]?.toUpperCase() || '?'}</Avatar>
                      <SignerFields>
                        <SignerEmailInput
                          ref={idx === 0 ? firstEmailRef : undefined}
                          data-signer-email
                          type="email"
                          value={s.email}
                          onChange={e => updateRow(s.id, { email: e.target.value })}
                          onKeyDown={e => handleKey(e, idx, 'email')}
                          placeholder="email@example.com"
                          autoComplete="off"
                          spellCheck={false}
                        />
                        <SignerNameInput
                          data-signer-name
                          type="text"
                          value={s.name}
                          onChange={e => updateRow(s.id, { name: e.target.value })}
                          onKeyDown={e => handleKey(e, idx, 'name')}
                          placeholder={t('sign.namePh', '이름 (선택)') as string}
                          autoComplete="off"
                        />
                      </SignerFields>
                      <RemoveSigner type="button" onClick={() => removeRow(s.id)} disabled={signers.length === 1} aria-label={t('sign.remove', '제거') as string} title={t('sign.remove', '제거') as string}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
                      </RemoveSigner>
                    </SignerRowWrap>
                  );
                })}
              </SignerList>}
              {!useSlots && (
                <AddSigner type="button" onClick={addRow}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
                  {t('sign.addSigner', '서명자 추가')}
                </AddSigner>
              )}
              </>}
            </Section>

            {(!stepped || step === 3) && <>
            {stepped && (
              <SignRecipients postId={post.id} rows={useSlots
                ? fields.flatMap((f) => (f.group ? (rosterMap[f.slot] || []).map((e) => ({ key: `${f.slot}-${e.key}`, label: f.label, party: (e.userId ? 'us' : 'them') as 'us' | 'them', name: e.name, email: e.email, roster: true }))
                  : [{ key: String(f.slot), label: f.label, party: f.party, name: (slotMap[f.slot] || { name: '' }).name, email: f.party === 'us' ? '' : (slotMap[f.slot] || { email: '' }).email }]))
                : validSigners.map((v) => ({ key: String(v.id), label: null, party: 'them' as const, name: v.name, email: v.email }))} />
            )}
            <SignOutboundScope postId={post.id} open={open} vlevel={post.vlevel} projectId={post.project_id ?? null} securityLevel={post.security_level ?? null} />
            <SignViewOtpToggle securityLevel={post.security_level ?? null} value={viewOtp} onChange={setViewOtp} disabled={busy} />
            {/* 청구 조건(선택, 2026-10-27) — 결제 받을 계약이면 보내기 전에 여기서 적는다. 보내면 본문과 함께 잠긴다.
                문서 화면의 같은 칸(BillingTermsSection)을 그대로 얹는다 — Q bill 권한이 없거나 급여 계약서·표·설문이면 칸이 없다 */}
            {kind === 'sign' && post.kind !== 'table' && post.kind !== 'survey' && (
              <BillingTermsSection key={`sign-bt-${post.id}`} postId={post.id} businessId={post.business_id}
                postTitle={post.title} projectId={post.project_id ?? null} />
            )}
            <Section>
              <SectionLabel>{t('sign.message', '메모 (선택)')}</SectionLabel>
              <Textarea rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder={t('sign.messagePh', '검토 부탁드립니다.') as string} disabled={busy} />
            </Section>

            <SectionTwoCol>
              <SectionHalf>
                <SectionLabel>{t('sign.expiry', '만료')}</SectionLabel>
                <ExpiryRow>
                  {[7, 14, 30].map(d => (
                    <ExpiryChip key={d} type="button" $active={expiryPick === d} onClick={() => setExpiryPick(d as 7|14|30)}>
                      {t('sign.daysShort', '{{n}}일', { n: d })}
                    </ExpiryChip>
                  ))}
                  <ExpiryChip type="button" $active={expiryPick === 'custom'} onClick={() => setExpiryPick('custom')}>
                    {t('sign.customDate', '직접')}
                  </ExpiryChip>
                </ExpiryRow>
                {expiryPick === 'custom' && (
                  <SingleDateField value={customExpiry} onChange={setCustomExpiry}
                    minDate={new Date(Date.now() + 86400000).toISOString().slice(0,10)}
                    size="md" />
                )}
                <SectionHint>{t('sign.expiresOn', '{{date}} 까지 유효', { date: formatDate(new Date(Date.now() + expiresInDays * 86400000)) })}</SectionHint>
              </SectionHalf>
              <SectionHalf>
                <SectionLabel>{t('sign.chatChannel', '채팅 카드')}</SectionLabel>
                <CheckLabel>
                  <input type="checkbox" checked={sendChat && convOptions.length > 0} onChange={e => setSendChat(e.target.checked)} disabled={convOptions.length === 0 || busy} />
                  <span>{convOptions.length === 0 ? t('sign.noChat', '연결된 채팅방 없음') : t('sign.chatToggle', '채팅에도 카드 보내기')}</span>
                </CheckLabel>
                {sendChat && convOptions.length > 0 && (
                  <PlanQSelect
                    size="sm"
                    options={convOptions}
                    value={convOptions.find(o => o.value === convId) || null}
                    onChange={(opt) => setConvId(opt ? Number((opt as PlanQSelectOption).value) : null)}
                    placeholder={t('sign.chatPick', '대화방 선택') as string}
                    isSearchable
                  />
                )}
              </SectionHalf>
            </SectionTwoCol>
            </>}

            {error && <ErrorBox role="alert">{error}</ErrorBox>}
          </Body>
        )}

        {!done && (
          <Footer>
            {stepped && step > 1
              ? <SecondaryBtn type="button" data-testid="sign-step-back" onClick={() => setStep((step - 1) as 1 | 2)} disabled={busy}>{t('sign.steps.back', { defaultValue: '이전' })}</SecondaryBtn>
              : <SecondaryBtn type="button" onClick={closeAll} disabled={busy}>{t('cancel', '취소')}</SecondaryBtn>}
            {stepped && step < 3 ? (
              <PrimaryBtn type="button" data-testid="sign-step-next"
                disabled={step === 1 ? (needsFields || (needsCaptions && !docLocked)) : !slotsFilled}
                onClick={() => void goNext()}>
                {t('sign.steps.next', { defaultValue: '다음' })}
              </PrimaryBtn>
            ) : (
            <PrimaryBtn type="button" data-testid="sign-submit" onClick={submit} disabled={!canSubmit}>
              {busy ? (
                <><Spinner />{t('sign.sending', '발송 중…')}</>
              ) : (
                <>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 4 }}><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
                  {t('sign.send', '서명 요청 보내기')}
                  {validSigners.length > 0 && <span style={{ opacity: 0.7, marginLeft: 4 }}>· {validSigners.length}</span>}
                </>
              )}
            </PrimaryBtn>
            )}
          </Footer>
        )}
      </Dialog>
    </Backdrop>
  );
};

export default PostSignatureModal;

// ─── styled ───
const Backdrop = styled.div`
  position: fixed; inset: var(--pq-popup-top, 0px) 0 0; background: rgba(15,23,42,0.4);
  display: flex; align-items: center; justify-content: center; z-index: 1000; padding: 20px;
`;
const Dialog = styled.div`
  background: #fff; border-radius: 14px; max-width: 560px; width: 100%;
  max-height: 92vh; overflow-y: auto;
  box-shadow: 0 20px 60px rgba(0,0,0,0.2);
  display: flex; flex-direction: column;
  /* mobile: top/bottom 고정으로 GNB 피하고 화면 안에 확실히 배치 */
  @media (max-width: 640px) {
    position: fixed; z-index: 1000; top: calc(var(--pq-chrome-bottom, 56px) + 14px); bottom: 20px; left: 16px; right: 16px;
    width: auto; max-width: none; max-height: none;
  }
`;
const Header = styled.div`
  display: flex; align-items: center; justify-content: space-between;
  padding: 18px 22px 14px; border-bottom: 1px solid #F1F5F9; flex-shrink: 0;
`;
const Title = styled.h2`
  display: inline-flex; align-items: center; gap: 8px;
  font-size: 1rem; font-weight: 700; color: #0F172A; margin: 0;
`;
const PenIcon = styled.span`
  display: inline-flex; align-items: center; justify-content: center;
  width: 26px; height: 26px; border-radius: 8px;
  background: #F0FDFA; color: #0F766E;
`;
const CloseBtn = styled.button`
  /* touch-target-44: 폰 터치 타깃 (theme/tokens CONTROL.touchMin). 데스크탑 크기는 그대로. */
  @media (max-width: 640px) { min-width: 44px; min-height: 44px; }

  width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center;
  background: transparent; border: none; border-radius: 6px; cursor: pointer; color: #64748B;
  transition: background 0.15s, color 0.15s;
  &:hover:not(:disabled) { background: #F1F5F9; color: #0F172A; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
const Body = styled.div`padding: 16px 22px 8px;`;
const Section = styled.section`margin-bottom: 14px;`;
const ResendNote = styled.div`
  margin-bottom: 12px; padding: 8px 12px; border-radius: 8px;
  background: #F0FDFA; border: 1px solid #99F6E4; color: #0F766E; font-size: 0.75rem; line-height: 1.5;
`;
const SectionTwoCol = styled.section`
  display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 14px;
  @media (max-width: 540px) { grid-template-columns: 1fr; }
`;
const SectionHalf = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const SectionLabel = styled.label`font-size: 0.75rem; font-weight: 600; color: #0F172A; display: block; margin-bottom: 6px;`;
const SectionHint = styled.div`font-size: 0.6875rem; color: #94A3B8; line-height: 1.5; margin-top: 4px;`;

// 멤버·고객 picker
const ContactPickWrap = styled.div`margin-bottom: 8px;`;
// 서명자 입력
const SignerList = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const SignerRowWrap = styled.div<{ $invalid: boolean }>`
  display: flex; align-items: center; gap: 8px;
  padding: 8px 10px; border: 1px solid ${p => p.$invalid ? '#EF4444' : '#E2E8F0'};
  border-radius: 10px; background: #fff;
  transition: border-color 0.15s, box-shadow 0.15s;
  &:focus-within { border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
`;
const Avatar = styled.div`
  width: 28px; height: 28px; border-radius: 8px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #14B8A6 0%, #0D9488 100%);
  color: #fff; font-size: 0.75rem; font-weight: 700;
`;
const RemoveSigner = styled.button`
  width: 24px; height: 24px; padding: 0; flex-shrink: 0;
  background: transparent; border: none; border-radius: 6px; cursor: pointer; color: #94A3B8;
  display: inline-flex; align-items: center; justify-content: center;
  opacity: 0; transition: opacity 0.15s, background 0.15s;
  ${SignerRowWrap}:hover & { opacity: 1; }
  &:hover:not(:disabled) { background: #FEF2F2; color: #DC2626; }
  &:disabled { display: none; }
`;
const AddSigner = styled.button`
  display: inline-flex; align-items: center; gap: 4px;
  padding: 6px 10px; margin-top: 8px;
  font-size: 0.75rem; font-weight: 600; color: #0F766E;
  background: transparent; border: 1px dashed #14B8A6; border-radius: 8px; cursor: pointer;
  transition: background 0.15s;
  &:hover { background: #F0FDFA; }
`;

// 메모
const Textarea = styled.textarea`
  width: 100%; padding: 10px 12px;
  font-size: 0.8125rem; color: #0F172A; line-height: 1.55;
  border: 1px solid #E2E8F0; border-radius: 8px; background: #fff;
  resize: vertical; font-family: inherit;
  transition: border-color 0.15s, box-shadow 0.15s;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
`;

// 만료
const ExpiryRow = styled.div`display: flex; gap: 4px; flex-wrap: wrap;`;
const ExpiryChip = styled.button<{ $active: boolean }>`
  height: 28px; padding: 0 12px;
  font-size: 0.75rem; font-weight: 600;
  background: ${p => p.$active ? '#0F766E' : '#fff'};
  color: ${p => p.$active ? '#fff' : '#475569'};
  border: 1px solid ${p => p.$active ? '#0F766E' : '#E2E8F0'};
  border-radius: 999px; cursor: pointer;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
  &:hover { border-color: ${p => p.$active ? '#0D9488' : '#CBD5E1'}; }
`;

// 채팅 토글
const CheckLabel = styled.label`
  display: flex; align-items: center; gap: 8px;
  padding: 8px 10px; border: 1px solid #E2E8F0; border-radius: 8px;
  font-size: 0.75rem; color: #334155;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
  &:hover { background: #F8FAFC; border-color: #CBD5E1; }
  input { accent-color: #14B8A6; cursor: pointer; }
`;

const ErrorBox = styled.div`font-size:0.75rem;color:#DC2626;background:#FEF2F2;padding:8px 10px;border-radius:6px;margin-top:8px;`;

// Footer
const Footer = styled.div`
  display: flex; justify-content: flex-end; gap: 6px;
  padding: 14px 22px 18px;
  border-top: 1px solid #F1F5F9; flex-shrink: 0;
`;
const PrimaryBtn = styled.button`
  display: inline-flex; align-items: center;
  height: 36px; padding: 0 18px;
  font-size: 0.8125rem; font-weight: 700; color: #fff;
  background: #14B8A6; border: none; border-radius: 8px; cursor: pointer;
  transition: background 0.15s, transform 0.15s;
  &:hover:not(:disabled) { background: #0D9488; transform: translateY(-1px); }
  &:active:not(:disabled) { transform: translateY(0); }
  &:disabled { background: #CBD5E1; cursor: not-allowed; }
  &:focus-visible { outline: 2px solid #0D9488; outline-offset: 2px; }
`;
const SecondaryBtn = styled.button`
  height: 36px; padding: 0 16px;
  font-size: 0.8125rem; font-weight: 600; color: #334155;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 8px; cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
  &:hover:not(:disabled) { border-color: #CBD5E1; background: #F8FAFC; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
const Spinner = styled.span`
  width: 12px; height: 12px; margin-right: 6px;
  border: 2px solid rgba(255,255,255,0.4); border-top-color: #fff;
  border-radius: 50%; animation: spin 0.7s linear infinite;
  @keyframes spin { to { transform: rotate(360deg); } }
`;

// 발송 완료 화면
const DoneBody = styled.div`
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 36px 24px 28px; gap: 14px;
`;
const DoneCircle = styled.div`
  width: 56px; height: 56px; border-radius: 50%;
  display: inline-flex; align-items: center; justify-content: center;
  background: #F0FDFA; color: #0F766E;
  border: 1px solid #14B8A6;
  animation: pop 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
  @keyframes pop { 0% { transform: scale(0.6); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }
`;
const DoneTitle = styled.div`
  font-size: 1rem; font-weight: 700; color: #0F172A;
`;
const DoneList = styled.ul`
  list-style: none; padding: 0; margin: 0;
  display: flex; flex-direction: column; gap: 6px;
  font-size: 0.8125rem; color: #475569; line-height: 1.55;
  text-align: center;
  & li::before { content: '·'; margin-right: 6px; color: #94A3B8; }
`;
const DoneActions = styled.div`
  display: flex; gap: 6px; margin-top: 8px;
`;

// #239 — 요청 종류 세그먼트. 이 선택이 곧 인증 수위 선택이다(확인=토큰만 / 서명=OTP).
const KindRow = styled.div`
  display: inline-flex; gap: 0; margin-bottom: 8px;
  border: 1px solid #E2E8F0; border-radius: 8px; overflow: hidden;
`;
const KindBtn = styled.button<{ $on: boolean }>`
  padding: 7px 16px; border: none; cursor: pointer;
  font-size: 0.78125rem; font-weight: 600;
  background: ${p => (p.$on ? '#0F766E' : '#fff')};
  color: ${p => (p.$on ? '#fff' : '#64748B')};
  &:hover { background: ${p => (p.$on ? '#0F766E' : '#F8FAFC')}; }
  &:focus-visible { outline: 2px solid rgba(15,118,110,0.5); outline-offset: -2px; }
`;

// ── 서명란 칸 배정 (2026-09-22) ───────────────────────────────
const SlotList = styled.div`display:flex;flex-direction:column;gap:8px;`;
const SlotRow = styled.div<{ $invalid: boolean }>`
  display:flex;align-items:flex-start;gap:10px;padding:10px 12px;
  border:1px solid ${p => (p.$invalid ? '#FCA5A5' : '#E2E8F0')};border-radius:10px;background:#fff;
  @media (max-width: 640px) { flex-direction:column;align-items:stretch;gap:6px; }
`;
const SlotCap = styled.div`display:flex;align-items:center;gap:6px;flex-shrink:0;min-width:120px;padding-top:6px;`;
const SlotNo = styled.span`
  display:inline-flex;align-items:center;justify-content:center;min-width:20px;padding:2px 5px;border-radius:6px;
  background:#F1F5F9;color:#475569;font-size:0.6875rem;font-weight:700;line-height:1.2;
`;
const SlotParty = styled.span<{ $us: boolean }>`
  font-size:0.75rem;font-weight:700;color:${p => (p.$us ? '#0F766E' : '#475569')};
`;
const SlotBody = styled.div`flex:1;min-width:0;`;
const SlotNote = styled.div`margin-top:4px;font-size:0.6875rem;color:#94A3B8;`;
