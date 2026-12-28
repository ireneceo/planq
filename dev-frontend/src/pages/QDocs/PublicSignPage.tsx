// 공개 서명 페이지 — /sign/:token (인증 없음, 외부 고객용)
//
// 5 단계 흐름:
//   1) 문서 본문 미리보기 (읽기 전용)
//   2) 이메일 OTP 본인 확인 (6자리)
//   3) 서명 캔버스 (마우스/터치)
//   4) 명시 동의 박스
//   5) 서명 / 거절
//
// 모바일 friendly · 터치 캔버스 · OTP autofocus 자동 이동 · 60초 쿨다운
// 상태별 화면: 진행 / 이미 서명 / 거절됨 / 만료 / 취소

import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useTranslation, Trans } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { signInternal } from '../../services/posts';
import PostEditor from '../../components/Docs/PostEditor';
import SignatureItemsInput, { type SignatureItemsHandle } from '../../components/Common/SignatureItemsInput';
// 링크를 열어 둔 채 원본이 바뀌면 보이는 것도 바뀐다(공개 페이지 공통 계약)
import { usePublicRevalidate } from '../../hooks/usePublicRevalidate';
import { sanitizeRichText } from '../../utils/sanitizeHtml';
import { formatPublicDateTime } from '../../utils/dateFormat';
import { withImageCtxJson, withImageCtxHtml } from '../../utils/imageCtx';
import {
  ConfirmActions, ConfirmTextArea,
  ConfirmedComment, ConsentBox, ConsentHint, ConsentLabel, ConsentTitle, Content, DocBody, ErrorBox,
  ErrorCenter, ErrorHint, ErrorIcon, ErrorTitle, InlineSpinner, LoadingCenter, OtpActions, OtpInput,
  OtpRow, Page, PrimaryBtn, ProgressBar, ProjectChip,
  ResendBtn, ResultCard, ResultHint, ResultIcon, ResultMeta, ResultTitle, SecondaryBtn, Section, SectionDesc,
  SectionTitle, SignatureSnap, SignedHtml, Spinner, Step,
  StickyHead, ActionBar, ActionBarInner, ActionBarText, ActionBarTitle, ActionBarDesc, ActionBarButtons, ActionBarNote, BarPrimaryBtn, BarRejectBtn,
  AttachBox, AttachTitle, AttachRow, AttachIcon, AttachName, AttachSize, DoneActions, SlotLine, SlotLink,
  NoticeBox, NoticeRow, NoticeText, NoticeSlot, NoticeActionBtn, NoticeMemo, NoticeMemoLabel,
} from './PublicSignPage.styles';
import SignLinkedDocs from './SignLinkedDocs';
import SignViewGate, { SignWatermark, type LockedSignView } from './SignViewGate';   // «본문도 인증번호 뒤에»(2026-12-10)
import { signFetch, setSignViewKey, openSignSub } from '../../utils/signView';
import SignBillingTerms from './SignBillingTerms';
import type { PublicBillingTerms } from '../../services/billingTerms';
import SignRejectDialog from './SignRejectDialog';
import { PublicToolbar, PublicBtn } from '../../components/Layout/PublicPageShell';
import StandardModal from '../../components/Common/StandardModal';
import { useTabId } from '../../contexts/TabActiveContext';
import { useTabTitle } from '../../hooks/useTabTitle';
import { tabStore } from '../../stores/tabStore';
import { isEnterAction } from '../../utils/imeKey';

interface PublicSignData {
  token: string;
  kind?: 'sign' | 'confirm';
  confirmed_at?: string | null;
  comment?: string | null;
  signer_email: string;
  signer_name: string | null;
  status: 'pending' | 'sent' | 'viewed' | 'signed' | 'rejected' | 'expired' | 'canceled' | 'confirmed' | 'commented' | 'superseded';
  /** 거절 종류 — revise(수정 요청) | decline(서명 안 함). 옛 행 null = 거절 */
  rejected_kind?: 'revise' | 'decline' | null;
  expires_at: string;
  otp_verified: boolean;
  view_protected?: boolean;   // 잠금 대상(본문도 인증번호 뒤에) — 워터마크·별첨/PDF 는 5분 표로 연다
  signed_at: string | null;
  signature_image_b64: string | null;
  /** 채운 서명 칸 전부(사인 + 회사 스탬프) — 서명이 끝난 뒤에만 온다 */
  signature_images?: string[];
  note: string | null;
  // 서명란(2026-09-22) — 내 칸이 문서 어디인지. null 이면 서명란 없는 옛 요청.
  slot?: number | null;
  party?: 'us' | 'them';
  /** 보내는 쪽(우리) 서명자만 — 로그인한 본인이면 인증번호 대신 로그인으로 서명 */
  request_id?: number;
  signer_user_id?: number | null;
  // 서명 항목(2026-10-05) — 채울 서명 칸 수. null = 옛 요청(1칸)
  required_items?: { sign: number; date: boolean; name: boolean; roster?: boolean; captions?: (string | null)[] } | null;
  // 본문 이미지 문맥 — 서명자(익명)에게 고정본 이미지를 여는 증명(utils/imageCtx)
  image_ctx?: string | null;
  /** 청구 조건(2026-10-23) — 서명이 모두 끝나면 이 금액으로 청구서 초안이 만들어진다. 서명 요청에만 온다 */
  billing_terms?: PublicBillingTerms | null;
  entity: {
    type: 'post' | 'document';
    id: number;
    title: string;
    content_json: { type: 'doc'; content: unknown[] } | null;
    // 별첨 — 서명 요청 시점에 동결된 목록(이후 문서에 붙은 파일은 서명 대상이 아니다)
    attachments?: { file_id: number; name: string | null; size: number | null; mime: string | null }[];
    // 연결 문서(2026-10-05) — 요청 때 동결한 관련 문서. 본문은 SignLinkedDocs 가 따로 연다.
    linked_docs?: { post_id: number; title: string }[];
    snapshot_at?: string | null;
    // 서명본 — 서버가 조립한다(services/signedDocument). 이미 서명된 칸은 그 서명이 보인다.
    signed_html?: string | null;
    project?: { id: number; name: string } | null;
  };
}

// #239 — 확인 요청(kind='confirm')은 OTP·서명 캔버스를 **아예 타지 않는다**.
//   'confirm' 뷰와 'confirmed_done' 을 별도 phase 로 둬, 서명 경로와 코드가 섞이지 않게 한다.
type Phase = 'review' | 'otp' | 'sign' | 'done' | 'rejected_done' | 'confirm' | 'confirmed_done';

const PublicSignPage: React.FC = () => {
  const { t } = useTranslation('qdocs');
  const { token } = useParams<{ token: string }>();
  const [doc, setDoc] = useState<PublicSignData | null>(null);
  const [locked, setLocked] = useState<LockedSignView | null>(null);   // 잠긴 문서 — 본문 대신 SignViewGate
  const [loadErr, setLoadErr] = useState<{ code: string; message: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [phase, setPhase] = useState<Phase>('review');
  // 2026-10-07 — **문서를 먼저 읽고** «서명하겠습니다» 를 누른 뒤에 서명 위치·본인 확인·서명으로 간다
  //   (Irene: "문서를 확인하고 서명을 해야지 서명창부터 디밀면 어떻게 해?"). 이미 인증번호를 확인했어도 문서부터 보인다.
  const [otpOk, setOtpOk] = useState(false);
  const [locate, setLocate] = useState(false);
  const { user } = useAuth();
  // 앱 탭 안에서 열렸는가(데스크탑 앱·아이패드 앱 — components/Tab/TabPane). 외부 고객의 브라우저에서는 null.
  //   탭 안이면 ①탭 이름 = 문서 제목 ②[닫기] = 이 탭 닫기 ③«맨 위로» 는 창이 아니라 탭 본문을 굴린다.
  const tabId = useTabId();
  useTabTitle(doc?.entity?.title || null);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const scrollToTop = useCallback(() => {
    window.scrollTo(0, 0);
    const box = pageRef.current?.closest('[data-pq-content]') as HTMLElement | null;
    if (box) box.scrollTop = 0;
  }, []);

  // OTP
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [otpSending, setOtpSending] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  // #239 확인
  const [confirmComment, setConfirmComment] = useState('');
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  // 서명
  const [consent, setConsent] = useState(false);
  const [signing, setSigning] = useState(false);
  const [signError, setSignError] = useState<string | null>(null);
  const [showReject, setShowReject] = useState(false);

  // 캔버스
  // 그리기는 공용 서명판 한 벌(components/Common/SignaturePad) — 앱 안 서명과 같은 것.
  //   ★ 2026-10-04 까지 이 화면만 자기 캔버스를 따로 갖고 있었다(공용 컴포넌트 머리말은 «같은 것» 이라고
  //     적혀 있었는데 사실이 아니었다). 그래서 «꽉 채워 그렸는데 작게·위로 붙는» 수리가 여기엔 안 닿았다.
  // 2026-10-05 — 서명 칸이 여러 개일 수 있다(사인·회사 스탬프). 칸마다 그리기 또는 이미지(components/Common/SignatureItemsInput).
  const itemsRef = useRef<SignatureItemsHandle | null>(null);
  const [itemsReady, setItemsReady] = useState(false);
  // 서명을 마친 뒤 갈 곳 — 방금 서명한 문서(서명이 들어간 모습)를 이 화면에서 바로 연다(Irene 2026-10-04)
  const [showSignedDoc, setShowSignedDoc] = useState(false);
  const [closeFailed, setCloseFailed] = useState(false);
  // 서명 창 — 확인 → 본인 확인 → 서명을 **화면을 움직이지 않고** 한 창 안에서 끝낸다 (2026-10-08).
  //   Irene: "빨간부분 누르면 문서 확인했냐 팝업 나오게 해야지 … 서명 들어간 위치에서 다 착착 해야지
  //   위에갔다 아래갔다 이러잖아." — 전에는 칸 → 맨 아래 버튼 → 다시 칸 → 다시 맨 아래 서명 칸으로 네 번 오갔다.
  //   빨간 칸과 맨 아래 버튼은 **같은 창**을 연다. 칸에서 열면 먼저 «문서를 확인하셨나요?» 를 묻는다.
  const actionRef = useRef<HTMLElement | null>(null);
  const [signOpen, setSignOpen] = useState(false);
  // 로그인한 본인이 우리 쪽 서명자인가 — 그러면 인증번호 대신 로그인이 본인 확인이다(서버 sign-internal 이 다시 본다)
  const internalSelf = !!doc && doc.party === 'us' && !!doc.request_id && !!user && Number(user.id) === Number(doc.signer_user_id);
  const docBodyRef = useRef<HTMLDivElement | null>(null);
  const showMySlot = useCallback(() => {
    setLocate(false);
    // ★ 단계 전환(아래 칸이 새로 그려지는 재렌더)이 **끝난 뒤** 굴린다 — 같은 순간 시작한 smooth 스크롤은 재렌더에 끊겨
    //   제자리에 멈췄다(실측: scrollY 0 그대로). 두 프레임 뒤에 굴린다.
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      setLocate(true);
      const el = docBodyRef.current?.querySelector(`.pq-sig[data-slot="${doc?.slot}"]`) as HTMLElement | null;
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }));
  }, [doc?.slot]);
  // «서명하겠습니다» — 내 칸 위치를 보여 주고 다음 단계(본인 확인 또는 서명)를 연다
  // 우리 쪽 서명자는 **로그인으로** 본인 확인한다 — 인증번호 길이 없다(서버가 거절한다). 로그인 안 했거나
  //   다른 계정이면 인증번호 단계로 보내지 말고 로그인으로 안내한다(Fable 행 36 D2: 앱이 사파리로 열면 막다른 «invalid_state»).
  const needLogin = !!doc && doc.party === 'us' && !internalSelf;
  const startSigning = () => {
    setPhase(internalSelf || otpOk ? 'sign' : 'otp');
    setSignOpen(true);
  };
  // «위치 다시 보기» — 사람이 고른 이동이다. 창을 닫고 내 칸을 보여 준다(칸을 다시 누르면 창이 그대로 열린다).
  const viewSlotFromDialog = () => { setSignOpen(false); showMySlot(); };
  const tryClose = () => {
    if (tabId) { tabStore.closeTab(tabId); return; }
    window.close();
    // 메일에서 연 탭은 스크립트로 닫을 수 없는 경우가 많다 — 닫히지 않았으면 직접 닫으라고 말한다
    window.setTimeout(() => { if (!window.closed) setCloseFailed(true); }, 300);
  };

  // ─── 로드 ───
  const reload = useCallback(async (silent = false) => {
    if (!token) return;
    if (!silent) setLoading(true);
    try {
      const r = await signFetch(token as string, `/api/sign/${token}`);
      const j = await r.json();
      if (!j.success) {
        if (silent) return;   // 보고 있던 문서를 조용한 재조회 실패로 덮지 않는다
        setLoadErr({ code: j.message || 'load_failed', message: j.message || '' });
      } else if (j.data.view_locked) { setLocked(j.data); setSignViewKey(token, null); } else {
        setLocked(null); setDoc(j.data);
        // 초기 phase 결정
        // #239 — 확인 요청이면 서명 경로(OTP/캔버스)로 절대 들어가지 않는다.
        if ((j.data.kind || 'sign') === 'confirm') {
          setPhase(j.data.confirmed_at ? 'confirmed_done' : 'confirm');
        } else if (j.data.status === 'signed') setPhase('done');
        else if (j.data.status === 'rejected') setPhase('rejected_done');
        else setPhase('review');
        setOtpOk(!!j.data.otp_verified);   // 이미 확인했으면 «서명하겠습니다» 뒤에 인증번호를 건너뛴다
      }
    } catch (e) {
      if (!silent) setLoadErr({ code: 'network', message: (e as Error).message });
    } finally {
      if (!silent) setLoading(false);
    }
  }, [token]);

  useEffect(() => { void reload(); }, [reload]);
  // ★ **문서를 읽는 단계에서만** 다시 읽는다. OTP 입력·캔버스 서명 중에 갱신이 끼어들면
  //   reload 가 phase 를 다시 계산해 사용자를 앞 단계로 되돌린다(= 쓰던 서명이 사라진다).
  //   읽는 동안에는 원본이 바뀌거나 요청이 취소·만료된 것을 바로 알아야 한다.
  usePublicRevalidate(() => reload(true), { enabled: phase === 'review' });

  // 쿨다운 카운트다운
  useEffect(() => {
    if (otpCooldown <= 0) return;
    const id = setInterval(() => setOtpCooldown(c => Math.max(0, c - 1)), 1000);
    return () => clearInterval(id);
  }, [otpCooldown]);

  // ─── OTP ───
  const sendOtp = async () => {
    if (otpSending || otpCooldown > 0) return;
    setOtpSending(true);
    setOtpError(null);
    try {
      const r = await signFetch(token as string, `/api/sign/${token}/otp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const j = await r.json();
      if (!j.success) {
        if (j.message === 'locked') setOtpError(t('publicSign.otpLocked', '잠금 상태입니다. 60분 후 다시 시도해 주세요.') as string);
        else if (j.message === 'rate_limit_otp_send') setOtpError(t('publicSign.otpRate', '너무 자주 요청했습니다. 잠시 후 다시 시도해 주세요.') as string);
        else setOtpError((j.message !== 'otp_send_failed' && j.message) || (t('publicSign.otpFailed', '인증 코드 발송 실패') as string));
        return;
      }
      setOtpSent(true);
      setOtpCooldown(60);
      setTimeout(() => otpRefs.current[0]?.focus(), 100);
    } finally { setOtpSending(false); }
  };

  const onOtpChange = (idx: number, v: string) => {
    const digit = v.replace(/\D/g, '').slice(0, 1);
    setOtpDigits(prev => {
      const next = [...prev];
      next[idx] = digit;
      return next;
    });
    if (digit && idx < 5) otpRefs.current[idx + 1]?.focus();
  };

  const onOtpKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[idx] && idx > 0) {
      otpRefs.current[idx - 1]?.focus();
    }
    if (e.key === 'ArrowLeft' && idx > 0) otpRefs.current[idx - 1]?.focus();
    if (e.key === 'ArrowRight' && idx < 5) otpRefs.current[idx + 1]?.focus();
    // Enter = 확인. 한글 조합 중 Enter 는 확정이지 실행이 아니다(숫자 칸이라도 IME 가 켜져 있을 수 있다)
    if (isEnterAction(e)) { e.preventDefault(); void verifyOtp(); }
  };

  const onOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!text) return;
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < text.length; i++) next[i] = text[i];
    setOtpDigits(next);
    setTimeout(() => otpRefs.current[Math.min(text.length, 5)]?.focus(), 30);
  };

  const verifyingRef = useRef(false);
  const lastAutoCodeRef = useRef<string | null>(null);
  const verifyOtp = async () => {
    const code = otpDigits.join('');
    if (code.length !== 6) { setOtpError(t('publicSign.otpIncomplete', '6자리를 모두 입력하세요') as string); return; }
    if (verifyingRef.current) return;   // 자동 확인 + Enter/버튼이 겹쳐도 한 번만 보낸다
    verifyingRef.current = true;
    lastAutoCodeRef.current = code;
    setOtpVerifying(true); setOtpError(null);
    try {
      const r = await signFetch(token as string, `/api/sign/${token}/verify`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }),
      });
      const j = await r.json(); if (j?.data?.view_key) setSignViewKey(token as string, j.data.view_key);
      if (!j.success) {
        if (j.message === 'locked') setOtpError(t('publicSign.otpLocked', '잠금 상태입니다. 60분 후 다시 시도해 주세요.') as string);
        else if (j.message === 'invalid_code') setOtpError(t('publicSign.otpInvalid', '인증 코드가 일치하지 않습니다.') as string);
        else if (j.message === 'otp_expired') setOtpError(t('publicSign.otpExpiredErr', '인증 코드가 만료되었습니다. 다시 받아주세요.') as string);
        else setOtpError(j.message);
        return;
      }
      setPhase('sign');
      setOtpDigits(['', '', '', '', '', '']);
    } finally { verifyingRef.current = false; setOtpVerifying(false); }
  };

  // 6자리가 다 들어오면 확인을 누르지 않아도 바로 확인한다(요즘 인증 화면의 기본 동작 — Irene 2026-10-04).
  //   같은 번호로 두 번 보내지 않는다 — 틀린 번호는 고쳐서 번호가 바뀔 때만 다시 확인한다(잠금 카운트 보호).
  const otpCode = otpDigits.join('');
  useEffect(() => {
    // 번호 칸은 phase 'review'·'otp' 둘 다에서 보인다(아래 렌더 조건과 같은 술어) — 'otp' 만 보면 자동 확인이 영영 안 돈다(실측)
    const otpVisible = otpSent && (phase === 'review' || phase === 'otp');
    if (!otpVisible || otpCode.length !== 6 || lastAutoCodeRef.current === otpCode) return;
    void verifyOtp();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otpCode, phase, otpSent]);


  // ─── 서명 / 거절 ───
  // #239 — 확인 / 의견. apiFetch 가 아니라 공개 라우트라 fetch 직접. **res.ok 를 반드시 본다.**
  const postConfirm = async (path: 'confirm' | 'comment') => {
    if (confirmBusy) return;
    setConfirmBusy(true); setConfirmError(null);
    try {
      const r = await signFetch(token as string, `/api/sign/${token}/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment: confirmComment.trim() || undefined }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) {
        setConfirmError(j?.message === 'already_confirmed'
          ? (t('publicSign.confirm.already', { defaultValue: '이미 확인하셨습니다.' }) as string)
          : (t('publicSign.confirm.failed', { defaultValue: '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.' }) as string));
        return;
      }
      if (path === 'confirm') setPhase('confirmed_done');
      else setConfirmComment('');
      setDoc((d) => (d ? { ...d, comment: j.data?.comment ?? d.comment, confirmed_at: path === 'confirm' ? new Date().toISOString() : d.confirmed_at } : d));
    } catch {
      setConfirmError(t('publicSign.confirm.failed', { defaultValue: '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.' }) as string);
    } finally {
      setConfirmBusy(false);
    }
  };

  const submitSign = async () => {
    if (signing) return;
    setSignError(null);
    if (!itemsReady) { setSignError(t('publicSign.itemsRequired', { defaultValue: '서명 칸을 모두 채워 주세요.' }) as string); return; }
    if (!consent) { setSignError(t('publicSign.consentRequired', '동의를 체크해 주세요.') as string); return; }
    const items = itemsRef.current?.getItems();
    if (!items) { setSignError(t('publicSign.itemsRequired', { defaultValue: '서명 칸을 모두 채워 주세요.' }) as string); return; }
    setSigning(true);
    if (internalSelf && doc?.request_id) {
      // 우리 쪽 서명자 — 로그인으로 본인 확인(인증번호 없음). 증거(동의·시각·IP·고정본)는 서버가 공개 서명과 같게 남긴다.
      try { await signInternal(doc.request_id, items); await reload(); scrollToTop(); }
      catch (e) { setSignError((e as Error).message || (t('publicSign.signFailed', '서명 실패') as string)); }
      finally { setSigning(false); }
      return;
    }
    try {
      const r = await signFetch(token as string, `/api/sign/${token}/sign`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item_images: items, consent: true, signer_name: doc?.signer_name || null }),
      });
      const j = await r.json();
      if (!j.success) {
        if (j.message === 'consent_required') setSignError(t('publicSign.consentRequired', '동의를 체크해 주세요.') as string);
        else if (j.message === 'already_signed') { await reload(); return; }
        else if (j.message === 'expired') setSignError(t('publicSign.expired', '만료된 요청입니다.') as string);
        else if (j.message === 'signature_items_incomplete') setSignError(t('publicSign.itemsRequired', { defaultValue: '서명 칸을 모두 채워 주세요.' }) as string);
        else if (j.message === 'signature_image_too_large') setSignError(t('publicSign.imageTooLarge', { defaultValue: '이미지가 너무 커요. 더 작은 이미지로 올려 주세요.' }) as string);
        else setSignError(j.message || (t('publicSign.signFailed', '서명 실패') as string));
        return;
      }
      await reload();
      scrollToTop();   // 서명 창이 닫히고 완료 카드는 맨 위에 있다
    } finally { setSigning(false); }
  };

  const submitReject = async (rejectKind: 'revise' | 'decline', rejectReason: string) => {
    if (signing) return;
    setSigning(true); setSignError(null);
    try {
      const r = await signFetch(token as string, `/api/sign/${token}/reject`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: rejectKind, reason: rejectReason.trim() || null, consent: true }),
      });
      const j = await r.json();
      if (!j.success) { setSignError(j.message || (t('publicSign.rejectFailed', '거절 실패') as string)); return; }
      await reload();
    } finally { setSigning(false); }
  };

  // ─── 렌더 ───
  // ★ early return 위 — 훅 수가 로딩 전후로 같아야 한다.
  const bodyJson = useMemo(() => withImageCtxJson(doc?.entity.content_json ?? null, doc?.image_ctx), [doc?.entity.content_json, doc?.image_ctx]);
  const signedHtml = useMemo(() => withImageCtxHtml(doc?.entity.signed_html, doc?.image_ctx), [doc?.entity.signed_html, doc?.image_ctx]);
  if (locked && token) return <SignViewGate token={token} data={locked} loggedIn={!!user} onUnlocked={() => { setLocked(null); void reload(); }} />;
  if (loading) {
    return <Page><LoadingCenter><Spinner /><span>{t('publicSign.loading', '문서 로드 중...')}</span></LoadingCenter></Page>;
  }
  if (loadErr || !doc) {
    return <Page><ErrorCenter>
      <ErrorIcon><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><circle cx="12" cy="16" r="0.5" fill="currentColor"/></svg></ErrorIcon>
      <ErrorTitle>{
        loadErr?.code === 'expired' ? t('publicSign.errExpired', '이 서명 요청은 만료됐습니다')
        : loadErr?.code === 'canceled' ? t('publicSign.errCanceled', '이 서명 요청은 취소됐습니다')
        : loadErr?.code === 'superseded' ? t('publicSign.errSuperseded', '이 링크의 문서는 새 버전으로 대체됐습니다')
        : loadErr?.code === 'not_found' ? t('publicSign.errNotFound', '서명 요청을 찾을 수 없습니다')
        : t('publicSign.errLoad', '문서를 불러올 수 없습니다')
      }</ErrorTitle>
      <ErrorHint>{loadErr?.code === 'superseded'
        ? t('publicSign.errSupersededHint', '가장 최근에 받은 이메일의 링크를 열어 주세요.')
        : t('publicSign.errHint', '발송한 분에게 새 요청을 부탁해 주세요.')}</ErrorHint>
    </ErrorCenter></Page>;
  }

  const signedAlready = doc.status === 'signed';
  // 검토 단계 맨 아래 버튼의 글자 — 칸 안내가 실제 버튼과 같은 글자를 말하게(로그인이 필요한 우리 쪽 서명자는 «로그인하고 서명하기»)
  const reviewBtnLabel = (needLogin
    ? t('publicSign.loginToSign', { defaultValue: '로그인하고 서명하기' })
    : t('publicSign.startSign', { defaultValue: '확인했습니다 · 서명하기' })) as string;
  const rejectedAlready = doc.status === 'rejected';
  const goLogin = () => { window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`); };
  // 서명으로 가는 주 버튼 — 맨 위 할 일 줄과 안내 상자가 **같은 분기·같은 핸들러**를 쓴다(공식 두 벌 금지).
  //   다른 계정으로 로그인한 우리 쪽 서명자는 버튼 없음(안내 문구만).
  const primaryAction: { label: string; short: string; testid: string; onClick: () => void } | null =
    phase === 'otp' || phase === 'sign'
      ? { label: t('publicSign.resume', { defaultValue: '서명 계속하기' }) as string, short: t('publicSign.resume', { defaultValue: '서명 계속하기' }) as string, testid: 'sign-resume', onClick: () => setSignOpen(true) }
      : phase !== 'review' || (needLogin && user) ? null
      : needLogin
        ? { label: reviewBtnLabel, short: reviewBtnLabel, testid: 'sign-login', onClick: goLogin }
        : { label: reviewBtnLabel, short: t('publicSign.signNow', { defaultValue: '서명하기' }) as string, testid: 'sign-start', onClick: startSigning };
  const attachCount = (doc.entity.attachments?.length || 0) + (doc.entity.linked_docs?.length || 0);
  // 우리 쪽 서명자인데 로그인이 필요하거나 다른 계정일 때의 안내 — 맨 아래 칸과 서명 창이 같은 문구를 쓴다
  const loginNeededNote = needLogin ? (
    <SectionDesc data-testid="sign-login-needed">
      {(user
        ? t('publicSign.otherAccount', { defaultValue: '지금 로그인한 계정은 이 서명의 서명자가 아니에요. 서명자 본인 계정으로 로그인해 주세요.' })
        : t('publicSign.loginNeeded', { defaultValue: '우리 쪽 서명은 PlanQ 계정으로 본인 확인을 해요. 로그인하면 이 화면으로 돌아옵니다.' })) as string}
    </SectionDesc>
  ) : null;

  return (
    <Page ref={pageRef}>
      {/* 머리줄 + 할 일 줄을 **한 묶음**으로 붙인다 (2026-10-12 Irene: "서명하기 눌러서 페이지 나오면 상단에 서명하는 곳으로
          보내는 안내 있어야 … 문서를 다 읽는게 먼저가 아니거나 이미 페이퍼로 읽은 상태일 수 있잖아").
          [거절] [확인했습니다 · 서명하기] 가 맨 아래에만 있어 열자마자 «어쩌라는지» 몰랐다. 이제 스크롤과 무관하게 늘 위에 있다.
          묶음에만 sticky — 할 일 줄에 top 숫자를 주면 머리줄 높이가 바뀌는 폭에서 겹친다. */}
      <StickyHead>
        {/* 머리줄은 «웹으로 보기»(공개 문서)와 **같은 컴포넌트** — 로고·여백·높이·오른쪽 메타가 한 벌이다(2026-10-12 Irene:
            «서명하기 페이지는 웹으로 보기 페이지처럼»). 묶음째 붙이므로 머리줄 자체는 sticky 를 끈다. */}
        <PublicToolbar sticky={false} headerMeta={doc.signer_email}
          actions={signedAlready ? (
            <PublicBtn as="a" href={`/api/sign/${token}/pdf`} onClick={(e: React.MouseEvent) => { if (doc.view_protected) { e.preventDefault(); void openSignSub(token as string, `/api/sign/${token}/pdf`, 'pdf', { newTab: false, locked: true }); } }} data-testid="sign-toolbar-pdf">
              {t('publicSign.downloadPdf', 'PDF 다운로드')}
            </PublicBtn>
          ) : undefined} />
        {/* 단계 표시도 머리줄 묶음 안 — 서명하는 동안 지금 몇 단계인지 계속 보이게(2026-10-12).
            #239 — 확인 요청은 '본인 확인 → 서명' 단계가 없다. 3단계 표시는 거짓말이 된다. */}
        {!signedAlready && !rejectedAlready && phase !== 'confirm' && phase !== 'confirmed_done' && (
          <ProgressBar data-testid="sign-steps">
            <Step $active={phase === 'review'} $done={phase !== 'review'}>1. {t('publicSign.step1', '문서 검토')}</Step>
            <Step $active={phase === 'otp'} $done={phase === 'sign' || phase === 'done'}>2. {t('publicSign.step2', '본인 확인')}</Step>
            <Step $active={phase === 'sign'} $done={phase === 'done'}>3. {t('publicSign.step3', '서명')}</Step>
          </ProgressBar>
        )}
        {!signedAlready && !rejectedAlready && (phase === 'review' || phase === 'otp' || phase === 'sign') && (
          <ActionBar ref={actionRef as React.Ref<HTMLDivElement>} data-testid="sign-action">
            <ActionBarInner>
              <ActionBarText>
                <ActionBarTitle>{(phase === 'review'
                  ? t('publicSign.reviewTitle', { defaultValue: '문서를 확인하셨나요?' })
                  : t('publicSign.resumeTitle', { defaultValue: '서명이 아직 끝나지 않았어요' })) as string}</ActionBarTitle>
                <ActionBarDesc>{(phase === 'review'
                  ? t('publicSign.reviewDesc', { defaultValue: '이미 확인하셨다면 바로 서명을 시작하세요. 아래에서 문서와 별첨을 끝까지 읽어도 됩니다.' })
                  : phase === 'otp'
                    ? t('publicSign.resumeOtp', { defaultValue: '본인 확인부터 이어서 하면 됩니다.' })
                    : t('publicSign.resumeSign', { defaultValue: '본인 확인은 끝났어요. 서명만 하면 됩니다.' })) as string}</ActionBarDesc>
              </ActionBarText>
              <ActionBarButtons>
                <BarRejectBtn type="button" data-testid="sign-reject-open" onClick={() => setShowReject(true)} disabled={signing}>{t('publicSign.reject', '수정 요청·거절')}</BarRejectBtn>
                {primaryAction && (
                  <BarPrimaryBtn type="button" data-testid={primaryAction.testid} onClick={primaryAction.onClick}>
                    {primaryAction.label}
                  </BarPrimaryBtn>
                )}
              </ActionBarButtons>
            </ActionBarInner>
            {phase === 'review' && loginNeededNote && <ActionBarNote>{loginNeededNote}</ActionBarNote>}
          </ActionBar>
        )}
      </StickyHead>

      <Content>
        {/* 이미 서명 완료 / 거절 */}
        {signedAlready && (
          <ResultCard $tone="ok">
            <ResultIcon $tone="ok">
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            </ResultIcon>
            <ResultTitle>{t('publicSign.doneTitle', '서명 완료')}</ResultTitle>
            <ResultMeta>{t('publicSign.doneAt', '{{at}} 에 서명하셨습니다', { at: formatPublicDateTime(doc.signed_at!) })}</ResultMeta>
            <ResultHint>{t('publicSign.doneHint', '양 당사자가 모두 서명을 완료하면 발송자에게 자동으로 통보됩니다. 이 창을 닫으셔도 됩니다.')}</ResultHint>
            {/* 서명 칸이 여럿이면(사인 + 회사 스탬프) 전부 — 첫 장만 보이면 «2개 했는데 1개» 로 읽힌다(2026-10-16) */}
            {(() => {
              const imgs = doc.signature_images?.length ? doc.signature_images
                : (doc.signature_image_b64 && doc.signature_image_b64 !== '(present)' ? [doc.signature_image_b64] : []);
              return imgs.length ? (
                <SignatureSnap data-testid="sign-done-images">
                  {imgs.map((src, i) => <img key={i} src={src} alt="signature" />)}
                </SignatureSnap>
              ) : null;
            })()}
            <DoneActions>
              {doc.entity.signed_html && (
                <PrimaryBtn type="button" data-testid="sign-view-signed" aria-expanded={showSignedDoc}
                  onClick={() => setShowSignedDoc((v) => !v)}>
                  {showSignedDoc ? t('publicSign.hideSignedDoc', '문서 접기') : t('publicSign.viewSignedDoc', '서명한 문서 보기')}
                </PrimaryBtn>
              )}
              {/* 서명한 문서를 바로 PDF 로 (2026-10-05 — 서명 직후에는 받을 문이 없었다). 서버가 서명·확인 끝난 요청만 준다. */}
              <SecondaryBtn as="a" href={`/api/sign/${token}/pdf`} onClick={(e: React.MouseEvent) => { if (doc.view_protected) { e.preventDefault(); void openSignSub(token as string, `/api/sign/${token}/pdf`, 'pdf', { newTab: false, locked: true }); } }} data-testid="sign-pdf">
                {t('publicSign.downloadPdf', 'PDF 다운로드')}
              </SecondaryBtn>
              <SecondaryBtn type="button" data-testid="sign-close" onClick={tryClose}>{t('publicSign.close', '닫기')}</SecondaryBtn>
            </DoneActions>
            {closeFailed && <ResultHint>{t('publicSign.closeManually', '이 브라우저에서는 창을 자동으로 닫을 수 없어요. 탭을 직접 닫아 주세요.')}</ResultHint>}
          </ResultCard>
        )}
        {signedAlready && showSignedDoc && doc.entity.signed_html && (
          <Section data-testid="sign-signed-doc">
            <SectionTitle>{doc.entity.title}</SectionTitle>
            <DocBody $mySlot={doc.slot ?? null}>
              <SignedHtml dangerouslySetInnerHTML={{ __html: sanitizeRichText(signedHtml) }} />
            </DocBody>
          </Section>
        )}

        {rejectedAlready && (
          <ResultCard $tone="reject">
            <ResultIcon $tone="reject">
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </ResultIcon>
            <ResultTitle>{doc.rejected_kind === 'revise'
              ? t('publicSign.revisedTitle', '수정 요청을 보냈습니다')
              : t('publicSign.rejectedTitle', '서명하지 않음')}</ResultTitle>
            <ResultHint>{doc.rejected_kind === 'revise'
              ? t('publicSign.revisedHint', '보낸 분에게 전달됐습니다. 고친 문서는 새 이메일 링크로 받게 됩니다.')
              : t('publicSign.rejectedHint', '보낸 분에게 전달됐습니다.')}</ResultHint>
          </ResultCard>
        )}

        {/* 진행 중 */}
        {!signedAlready && !rejectedAlready && (
          <>
            {/* Step 1: 문서 본문 */}
            <Section>
              <SectionTitle>{doc.entity.title}</SectionTitle>
              {doc.entity.project && (
                <ProjectChip title={t('publicSign.projectTitle', '연결된 프로젝트') as string}>
                  {t('publicSign.projectLabel', '프로젝트: {{name}}', { name: doc.entity.project.name })}
                </ProjectChip>
              )}
              {/* 안내는 **한 상자**(2026-10-12 Irene «3개 위젯을 나눠서 표시하지 말고 한번에»):
                  ① 내 칸이 어디인지(«서명 자리» 를 누르면 그 칸으로) + 작은 서명 버튼 — 다 읽기 전에 바로 서명할 수도 있다
                  ② 서명 대상 범위 고지(Fable C4 — 뜻을 줄이지 않는다) ③ 보낸 분 메모(시스템 문구와 구분되게 라벨). */}
              <NoticeBox data-testid="sign-notice">
                <NoticeRow>
                  <NoticeText>
                    {doc.slot != null && (
                      <NoticeSlot data-testid="sign-my-slot">
                        <Trans t={t} i18nKey="publicSign.noticeSlot" values={{ n: doc.slot }}
                          components={{ 1: <SlotLink type="button" data-testid="sign-goto-slot" onClick={showMySlot} /> }} />
                      </NoticeSlot>
                    )}
                    <span>{(attachCount > 0
                      ? t('publicSign.scopeNotice', { defaultValue: '서명 대상은 아래 본문과 별첨 {{n}}건입니다.', n: attachCount })
                      : t('publicSign.scopeNoticeNoAttach', { defaultValue: '서명 대상은 아래 본문입니다.' })) as string}</span>
                  </NoticeText>
                  {primaryAction && (
                    <NoticeActionBtn type="button" data-testid="sign-notice-action" onClick={primaryAction.onClick}>
                      {primaryAction.short}
                    </NoticeActionBtn>
                  )}
                </NoticeRow>
                {doc.note && (
                  <NoticeMemo data-testid="sign-notice-memo">
                    <NoticeMemoLabel>{t('publicSign.noticeNoteLabel', { defaultValue: '보낸 분 메모' }) as string}</NoticeMemoLabel>
                    {doc.note}
                  </NoticeMemo>
                )}
              </NoticeBox>
              <DocBody ref={docBodyRef} $mySlot={doc.slot ?? null} $locate={locate}
                $mySlotHint={(phase === 'review'
                  ? t('publicSign.mySlotHintReview', { defaultValue: '여기에 내 서명이 들어갑니다 · 문서를 다 확인했으면 여기를 눌러 서명하세요' })
                  : t('publicSign.mySlotHint', { defaultValue: '여기를 누르면 서명 창이 다시 열립니다' })) as string}
                data-testid="sign-doc-body"
                onClick={(e) => {
                  if (doc.slot == null || (phase !== 'review' && phase !== 'otp' && phase !== 'sign')) return;
                  // 칸을 누르면 **그 자리에서** 서명 창을 연다 — 읽는 단계면 먼저 «문서를 확인하셨나요?» 를 묻는다.
                  const hit = (e.target as HTMLElement).closest(`.pq-sig[data-slot="${doc.slot}"]`);
                  if (hit) setSignOpen(true);
                }}>
                {doc.view_protected && <SignWatermark text={`${doc.signer_email} · ${formatPublicDateTime(new Date().toISOString())}`} />}
                {doc.entity.signed_html ? (
                  <SignedHtml dangerouslySetInnerHTML={{ __html: sanitizeRichText(signedHtml) }} />
                ) : (
                  <PostEditor value={bodyJson} onChange={() => {}} editable={false} />
                )}
              </DocBody>
              {/* ★ 2026-08-27 — 별첨. 여태 이 화면에 없었다. 본문이 "별첨 2에 정한…" 을 인용하는데
                  서명자는 그것을 볼 수 없는 상태로 서명했다(운영 계약서 실사례).
                  목록은 요청 시점에 동결된 것이라, 이후 문서에서 첨부가 바뀌어도 서명 대상은 불변이다. */}
              {!!doc.entity.attachments?.length && (
                <AttachBox>
                  <AttachTitle>
                    {t('publicSign.attachments', { defaultValue: '별첨 {{n}}건 — 이 문서의 일부입니다', n: doc.entity.attachments.length }) as string}
                  </AttachTitle>
                  {doc.entity.attachments.map((a) => (
                    <AttachRow key={a.file_id}
                      href={`/api/sign/${token}/attachments/${a.file_id}`} onClick={(e: React.MouseEvent) => { if (doc.view_protected) { e.preventDefault(); void openSignSub(token as string, `/api/sign/${token}/attachments/${a.file_id}`, `att:${a.file_id}`, { newTab: true, locked: true }); } }}
                      target="_blank" rel="noreferrer">
                      <AttachIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                      </AttachIcon>
                      <AttachName>{a.name || `file-${a.file_id}`}</AttachName>
                      {a.size != null && <AttachSize>{Math.max(1, Math.round(a.size / 1024))} KB</AttachSize>}
                    </AttachRow>
                  ))}
                </AttachBox>
              )}
              <SignLinkedDocs token={token as string} docs={doc.entity.linked_docs || []} imageCtx={doc.image_ctx} />
              <SignBillingTerms terms={doc.billing_terms} />
            </Section>

            {/* #239 확인 요청 — OTP·서명 캔버스를 타지 않는다. 확인 버튼 + 의견 두 가지뿐. */}
            {phase === 'confirm' && (
              <Section ref={actionRef as React.Ref<HTMLElement>} data-testid="sign-action">
                <SectionTitle>{t('publicSign.confirm.title', { defaultValue: '문서를 확인해 주세요' }) as string}</SectionTitle>
                <SectionDesc>
                  {t('publicSign.confirm.desc', { defaultValue: '내용을 보신 뒤 아래 버튼을 눌러 주세요. 의견이 있으면 함께 남기실 수 있습니다.' }) as string}
                </SectionDesc>
                <ConfirmTextArea
                  value={confirmComment}
                  onChange={(e) => setConfirmComment(e.target.value.slice(0, 2000))}
                  maxLength={2000}
                  rows={4}
                  placeholder={t('publicSign.confirm.placeholder', { defaultValue: '의견 (선택)' }) as string}
                />
                <ConfirmActions>
                  <PrimaryBtn type="button" onClick={() => postConfirm('confirm')} disabled={confirmBusy}>
                    {confirmBusy ? <><InlineSpinner />{t('publicSign.confirm.sending', { defaultValue: '보내는 중…' }) as string}</>
                      : t('publicSign.confirm.action', { defaultValue: '확인했습니다' }) as string}
                  </PrimaryBtn>
                  <SecondaryBtn type="button" onClick={() => postConfirm('comment')} disabled={confirmBusy || !confirmComment.trim()}>
                    {t('publicSign.confirm.commentOnly', { defaultValue: '의견만 보내기' }) as string}
                  </SecondaryBtn>
                </ConfirmActions>
                {confirmError && <ErrorBox>{confirmError}</ErrorBox>}
              </Section>
            )}
            {phase === 'confirmed_done' && (
              <Section>
                <SectionTitle>{t('publicSign.confirm.doneTitle', { defaultValue: '확인해 주셔서 감사합니다' }) as string}</SectionTitle>
                <SectionDesc>
                  {t('publicSign.confirm.doneDesc', { defaultValue: '확인 사실이 담당자에게 전달되었습니다. 이 페이지는 닫으셔도 됩니다.' }) as string}
                </SectionDesc>
                {doc.comment && <ConfirmedComment>{doc.comment}</ConfirmedComment>}
              </Section>
            )}

            {/* 검토·이어하기 버튼은 맨 위 할 일 줄(StickyHead)에 있다 — 2026-10-12 맨 아래에서 옮겼다. */}
          </>
        )}
      </Content>

      {/* 서명 창 — 빨간 칸·맨 아래 버튼이 같은 창을 연다. 확인 → 본인 확인 → 서명이 이 안에서 이어진다(2026-10-08).
          그리는 중에 바깥을 눌러 닫히면 그린 서명이 사라지므로 바깥 클릭으로는 닫지 않는다(✕·Esc 만). */}
      <StandardModal
        open={signOpen && !signedAlready && !rejectedAlready && (phase === 'review' || phase === 'otp' || phase === 'sign')}
        onClose={() => setSignOpen(false)}
        size={phase === 'sign' ? 'md' : 'sm'}
        closeOnBackdrop={phase === 'review'}
        title={(phase === 'review'
          ? t('publicSign.askTitle', { defaultValue: '문서를 확인하셨나요?' })
          : phase === 'otp' ? t('publicSign.otpTitle', '본인 확인') : t('publicSign.signTitle', '서명')) as string}
      >
        <StandardModal.Body data-testid="sign-dialog">
          {doc.slot != null && (
            <SlotLine data-testid="sign-slot-line">
              {t('publicSign.slotLine', { defaultValue: '문서의 {{n}}번 칸(빨간 테두리)에 서명이 들어갑니다.', n: doc.slot }) as string}
              <SlotLink type="button" onClick={viewSlotFromDialog}>{t('publicSign.showSlot', { defaultValue: '위치 다시 보기' }) as string}</SlotLink>
            </SlotLine>
          )}

          {phase === 'review' && (
            <>
              <SectionDesc>{t('publicSign.askDesc', { defaultValue: '문서와 별첨을 끝까지 확인하셨다면 서명을 시작해 주세요. 서명은 확인한 내용에 동의한다는 뜻으로 기록됩니다. 아직이면 [문서 더 보기] 를 눌러 계속 읽으세요.' }) as string}</SectionDesc>
              {loginNeededNote}
            </>
          )}

          {phase === 'otp' && (
            <>
              <SectionDesc>
                {t('publicSign.otpDesc', '{{email}} 으로 인증 코드를 발송해 본인을 확인합니다.', { email: doc.signer_email })}
              </SectionDesc>
              {!otpSent ? (
                <PrimaryBtn type="button" data-testid="sign-otp-send" onClick={sendOtp} disabled={otpSending}>
                  {otpSending ? <><InlineSpinner />{t('publicSign.otpSending', '발송 중…')}</> : t('publicSign.otpSend', '인증 코드 받기')}
                </PrimaryBtn>
              ) : (
                <>
                  <OtpRow>
                    {otpDigits.map((d, i) => (
                      <OtpInput
                        key={i}
                        ref={(el: HTMLInputElement | null) => { otpRefs.current[i] = el; }}
                        inputMode="numeric"
                        maxLength={1}
                        value={d}
                        onChange={e => onOtpChange(i, e.target.value)}
                        onKeyDown={e => onOtpKeyDown(i, e)}
                        onPaste={i === 0 ? onOtpPaste : undefined}
                        aria-label={t('publicSign.otpDigit', '{{n}} 자리', { n: i + 1 }) as string}
                      />
                    ))}
                  </OtpRow>
                  <OtpActions>
                    <ResendBtn type="button" disabled={otpSending || otpCooldown > 0} onClick={sendOtp}>
                      {otpCooldown > 0 ? t('publicSign.otpResendCooldown', '{{n}}초 후 재발송', { n: otpCooldown }) : t('publicSign.otpResend', '재발송')}
                    </ResendBtn>
                    <PrimaryBtn type="button" data-testid="sign-otp-verify" onClick={verifyOtp} disabled={otpVerifying || otpDigits.join('').length !== 6}>
                      {otpVerifying ? <><InlineSpinner />{t('publicSign.otpVerifying', '확인 중…')}</> : t('publicSign.otpVerify', '확인')}
                    </PrimaryBtn>
                  </OtpActions>
                </>
              )}
              {otpError && <ErrorBox>{otpError}</ErrorBox>}
            </>
          )}

          {phase === 'sign' && (
            <>
              {internalSelf && <SectionDesc data-testid="sign-login-id">{t('publicSign.loginIdentity', { defaultValue: '로그인한 계정으로 본인 확인을 대신합니다. 서명 시각과 접속 정보가 함께 기록됩니다.' }) as string}</SectionDesc>}
              <SectionDesc>{t('publicSign.signDescItems', { defaultValue: '서명 칸마다 직접 그리거나 이미지(사인·도장·회사 스탬프)를 올려 주세요. 서명일·이름은 서명하면 자동으로 들어갑니다.' })}</SectionDesc>
              <SignatureItemsInput ref={itemsRef} count={doc.required_items?.sign || 1} captions={doc.required_items?.captions} drawOnly={!!doc.required_items?.roster} disabled={signing} onReadyChange={setItemsReady} />
              <ConsentBox>
                <input type="checkbox" id="consent" checked={consent} onChange={e => setConsent(e.target.checked)} />
                <ConsentLabel htmlFor="consent">
                  <ConsentTitle>{t('publicSign.consentTitle', '본 서명을 본인의 서명으로 인정합니다.')}</ConsentTitle>
                  <ConsentHint>{t('publicSign.consentHint', '서명 시 IP·시각·이메일이 함께 기록됩니다.')}</ConsentHint>
                </ConsentLabel>
              </ConsentBox>
              {signError && <ErrorBox>{signError}</ErrorBox>}
            </>
          )}
        </StandardModal.Body>
        {phase === 'review' && (
          <StandardModal.Footer>
            <SecondaryBtn type="button" data-testid="sign-ask-later" onClick={() => setSignOpen(false)}>
              {t('publicSign.askLater', { defaultValue: '문서 더 보기' }) as string}
            </SecondaryBtn>
            {needLogin && user ? null : needLogin ? (
              <PrimaryBtn type="button" data-testid="sign-ask-login" onClick={goLogin}>
                {t('publicSign.loginToSign', { defaultValue: '로그인하고 서명하기' }) as string}
              </PrimaryBtn>
            ) : (
              <PrimaryBtn type="button" data-testid="sign-ask-confirm" onClick={startSigning}>
                {t('publicSign.startSign', { defaultValue: '확인했습니다 · 서명하기' }) as string}
              </PrimaryBtn>
            )}
          </StandardModal.Footer>
        )}
        {phase === 'sign' && (
          <StandardModal.Footer>
            <PrimaryBtn type="button" data-testid="sign-submit" onClick={submitSign} disabled={signing || !itemsReady || !consent}>
              {signing ? <><InlineSpinner />{t('publicSign.signing', '서명 중…')}</> : t('publicSign.signNow', '서명하기')}
            </PrimaryBtn>
          </StandardModal.Footer>
        )}
      </StandardModal>

      {/* 수정 요청·거절 창 — 받는 쪽이 고른다(2026-10-22 Fable D8) */}
      <SignRejectDialog
        open={showReject}
        busy={signing}
        onClose={() => setShowReject(false)}
        onSubmit={(kind, reason) => { setShowReject(false); void submitReject(kind, reason); }}
      />
    </Page>
  );
};

export default PublicSignPage;
