// 게스트 채팅 — **대화 화면과 프로젝트 페이지의 대화 탭이 같이 쓴다.**
//
//   docs/PROJECT_EXTERNAL_VIEW_DESIGN.md 1차. 두 화면이 각자 채팅을 구현하면 반드시 갈라진다
//   (이 저장소가 반복해서 데인 지점 — memory feedback_copied_component_drifts_extract_shell).
//   이름 묻기·엔터 규칙·카드 열기·전송 실패 문구가 한 곳에 있어야 한다.
//
// ★ 폴링은 `active` 일 때만 돈다. 프로젝트 페이지에서 다른 탭에 있는 동안 5초마다 요청하면
//   무인증 표면에 쓸데없는 부하가 걸린다. 탭으로 돌아오면 즉시 1회 다시 읽는다.
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { READ_W } from './guestShell';
import { DateDividerRow, dayKeyOf } from '../QTalk/chatLines';   // 날짜 구분선 — 직원 대화와 같은 한 줄

// 손님 화면은 로그인이 없어 워크스페이스 시간대를 모른다 — 기기 시간대로 날을 가른다.
const DEVICE_TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } })();
import { usePublicRevalidate } from '../../hooks/usePublicRevalidate';

// 탭 본문(GuestTabPane)과 같은 기둥 규칙 — 폰 여백까지 같아야 글의 왼쪽 x 가 탭마다 같다.
const columnCss = `
  @media (max-width:640px){ padding-left:16px; padding-right:16px; }
  > * { width:100%; max-width:${READ_W}; margin-left:auto; margin-right:auto; }
`;
import { isEnterAction, enterSends } from '../../utils/imeKey';
import { MessageAttachments, PickedChips, ClipIcon, checkPicked, type GuestAttachment, type GuestUploadInfo } from './GuestChatAttachments';

export type GuestCard = {
  card_type: string | null;
  title: string | null;
  note: string | null;
  // 왜 못 여는지까지 서버가 계산해 내려준다 — 화면이 조용히 기본값으로 떨어지지 않게.
  state: 'ok' | 'share_revoked' | 'share_expired' | 'not_available' | 'security_blocked' | 'unsupported';
};
export type GuestMsg = {
  id: number; content: string; created_at: string; is_mine: boolean; sender_name: string | null;
  kind?: string; card?: GuestCard | null;
  attachments?: GuestAttachment[];
  /** 비밀값 메시지 표지 — 링크로는 열 수 없다(docs/CHAT_SECRET_MESSAGE_DESIGN.md v1) */
  secret?: { state: 'active' | 'erased' } | null;
};

type Props = {
  token: string;
  canWrite: boolean;
  /** 이 패널이 화면에 보이는가 — 폴링을 여기에만 건다 */
  active?: boolean;
  /** 프로젝트 화면의 탭 하나일 때 — 다른 탭과 **같은 읽기 기둥(880)** 에 세운다(§C). 대화 전용 링크 화면은 그대로. */
  column?: boolean;
  /** 링크가 죽었을 때(404) 부모가 만료 화면으로 바꾸게 */
  onGone: () => void;
  /** 파일 칩을 누르면 — 로그인 안내 시트(그 시트를 가진 화면만 준다) */
  onNeedLogin?: () => void;
};

export default function GuestChatPanel({ token, canWrite, active = true, onGone, column = false, onNeedLogin }: Props) {
  const { t } = useTranslation('guest');
  const [msgs, setMsgs] = useState<GuestMsg[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  // 보내는 중인 내 글 — 서버 응답을 기다리지 않고 바로 보인다(멤버 채팅의 «보내는 중» 사본과 같은 뜻).
  //   서버 목록이 그 id 를 실어 오면 빠진다. 실패하면 빼고 입력칸에 되돌린다.
  const [pending, setPending] = useState<Array<{ key: number; content: string; id?: number }>>([]);
  const [err, setErr] = useState<string | null>(null);
  // 이름 — **고객이 직접 정한다.** 저장은 이 브라우저에만. 서버는 매 전송에 실려 온 값을
  //   그 메시지에 박제할 뿐이라, 나중에 이름을 바꿔도 과거 글은 안 바뀐다.
  const nameKey = `guest:name:${token || ''}`;
  const [name, setName] = useState<string>(() => {
    try { return localStorage.getItem(nameKey) || ''; } catch { return ''; }
  });
  const [askName, setAskName] = useState(false);
  // ★ "건너뛰었다" 를 기억한다. 안 그러면 건너뛰기 → 보내기 에서 이름줄이 다시 열리고
  //   글은 안 나간다(실측 2026-09-02: DB 에 메시지 0건).
  const [nameSkipped, setNameSkipped] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  // 사진·PDF 보내기 — 서버가 준 값(ctx.upload)만 쓴다(숫자 하드코딩 금지, docs/GUEST_UPLOAD_DESIGN.md §2)
  const [upload, setUpload] = useState<GuestUploadInfo | null>(null);
  const [picked, setPicked] = useState<File[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!token || !canWrite) return;
    fetch(`/api/guest/${token}`).then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j?.success && j.data?.upload?.enabled) setUpload(j.data.upload); })
      .catch(() => { /* 첨부 없이도 채팅은 된다 */ });
  }, [token, canWrite]);
  const uploadErr = (code: string | undefined) => {
    switch (code) {
      case 'invalid_file': return t('att.err.invalid', { defaultValue: '사진(jpg·png·webp·gif·heic)과 PDF 만 보낼 수 있어요.' });
      case 'file_too_large': return t('att.err.tooLarge', { defaultValue: '파일이 너무 커요. 한 파일에 {{mb}}MB 까지예요.', mb: Math.round((upload?.max_bytes || 0) / 1024 / 1024) });
      case 'too_many_files': return t('att.err.tooMany', { defaultValue: '한 번에 {{n}}개까지 보낼 수 있어요.', n: upload?.max_files || 0 });
      case 'guest_upload_cap': return t('att.err.cap', { defaultValue: '이 링크로 보낼 수 있는 파일 수를 넘었어요. 담당자에게 알려 주세요.' });
      case 'too_many_requests': return t('att.err.rate', { defaultValue: '잠시 뒤 다시 보내 주세요.' });
      case 'storage_full': return t('att.err.storage', { defaultValue: '지금은 파일을 받을 수 없어요. 담당자에게 알려 주세요.' });
      default: return t('sendFailed', { defaultValue: '보내지 못했습니다. 잠시 후 다시 시도해 주세요.' });
    }
  };
  const pick = (list: FileList | null) => {
    if (!list || !upload) return;
    const arr = Array.from(list);
    const why = checkPicked(arr, picked.length, upload);
    if (why) { setErr(uploadErr(why) as string); return; }
    setErr(null);
    setPicked((cur) => [...cur, ...arr]);
  };

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const m = await fetch(`/api/guest/${token}/messages`);
      if (m.status === 404) { onGone(); return; }
      if (!m.ok) return;                        // 폴링 실패는 조용히 — 다음 주기에 회복된다
      const mj = await m.json();
      if (mj.success) {
        const list: GuestMsg[] = mj.data || [];
        setMsgs(list);
        const got = new Set(list.map((x) => x.id));
        setPending((cur) => (cur.some((p) => p.id && got.has(p.id)) ? cur.filter((p) => !(p.id && got.has(p.id))) : cur));
      }
    } catch { /* 위와 같다 */ }
  }, [token, onGone]);

  // 보일 때 1회 + 3초 폴링 — **창이 보이는 동안만**, 돌아오면(탭 복귀·앱 복귀·창 focus) 즉시 1회.
  //   ★ 2026-11-27 Irene «고객 대화에서 모두 실시간이 안되고 이상해»: 옛 5초 setInterval 은 숨은 탭에서도 돌았고
  //     (브라우저가 숨은 탭 타이머를 1분까지 늦춘다) 돌아와도 바로 안 읽어, 다른 창에서 답하고 돌아오면 한참 옛 화면이었다.
  //     공개 화면 한 벌(usePublicRevalidate)로 — 숨으면 멈추니 같은 링크 한도(토큰당 분 120회)도 덜 먹는다.
  //   소켓은 2단계다(게스트 소켓은 파생 비밀·룸 설계가 따로 필요).
  useEffect(() => { if (active) void load(); }, [active, load]);
  usePublicRevalidate(load, { enabled: active, intervalMs: 3000 });
  useEffect(() => { if (active) bottomRef.current?.scrollIntoView({ block: 'end' }); }, [msgs.length, pending.length, active]);

  // 읽음 — 보이는 동안 **남이 보낸 새 글**이 있으면 서버에 «봤다» 를 남긴다(멤버 쪽 «1» 이 사라진다).
  //   마지막으로 알린 글 id 를 기억해 같은 글로 다시 부르지 않는다(폴링 3초마다 부르면 토큰 한도를 먹는다).
  //   숨은 탭·다른 탭(active=false)에서는 부르지 않는다 — 안 본 것을 읽음으로 만들지 않는다.
  const readMarkedRef = useRef(0);
  useEffect(() => {
    if (!active || !token) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    let newest = 0;
    for (const m of msgs) if (!m.is_mine && m.id > newest) newest = m.id;
    if (!newest || newest <= readMarkedRef.current) return;
    readMarkedRef.current = newest;
    fetch(`/api/guest/${token}/read`, { method: 'POST' })
      .then((r) => { if (!r.ok) readMarkedRef.current = 0; })   // 실패면 다음 주기에 다시
      .catch(() => { readMarkedRef.current = 0; });
  }, [msgs, active, token]);

  const cardKindLabel = (k: string | null) => {
    switch (k) {
      case 'invoice': return t('card.invoice', { defaultValue: '청구서' });
      case 'post': return t('card.post', { defaultValue: '문서' });
      case 'task': return t('card.task', { defaultValue: '업무' });
      case 'file': return t('card.file', { defaultValue: '파일' });
      case 'kb_document': return t('card.kb', { defaultValue: '자료' });
      case 'calendar_event': return t('card.event', { defaultValue: '일정' });
      case 'name_card': return t('card.nameCard', { defaultValue: '명함' });
      // 모르는 종류를 "자료" 로 뭉뚱그리지 않는다 — 그러면 새 카드가 생겨도 아무도 모른다.
      default: return t('card.other', { defaultValue: '첨부' });
    }
  };
  const cardWhy = (state: GuestCard['state'], kind: string | null) => {
    // 서명은 "담당자에게 문의" 가 **틀린 안내**다 — 서명자는 이미 메일로 OTP 링크를 받았다.
    if (kind === 'signature_request') return t('card.whySignature', { defaultValue: '이메일로 받은 서명 링크에서 진행해 주세요.' });
    switch (state) {
      case 'share_revoked': return t('card.whyRevoked', { defaultValue: '공유가 해제되었습니다. 담당자에게 다시 요청해 주세요.' });
      case 'share_expired': return t('card.whyExpired', { defaultValue: '공유 기간이 지났습니다. 담당자에게 다시 요청해 주세요.' });
      case 'security_blocked': return t('card.whyBlocked', { defaultValue: '외부 공유가 제한된 자료입니다.' });
      case 'unsupported': return t('card.whyUnsupported', { defaultValue: '이 링크에서는 열 수 없습니다. 담당자에게 문의해 주세요.' });
      default: return t('card.whyGone', { defaultValue: '지금은 열 수 없습니다. 담당자에게 문의해 주세요.' });
    }
  };

  /**
   * 실제 전송. 이름을 **인자로 받는다** — 이름줄에서 방금 정한 값은 state 에 아직 반영되지
   *   않았으므로(같은 이벤트 안), `name` 을 읽으면 옛 값이 간다.
   */
  const sendWith = async (effectiveName: string) => {
    const body = draft.trim();
    const files = picked;
    if ((!body && !files.length) || sending || !token) return;
    setSending(true); setErr(null);
    // 글만 보낼 때는 바로 말풍선을 띄우고 칸을 비운다(첨부는 올리기가 끝나야 모양이 정해져 종전대로).
    const pKey = files.length ? 0 : Date.now();
    if (pKey) { setPending((cur) => [...cur, { key: pKey, content: body }]); setDraft(''); }
    const dropPending = () => { if (pKey) { setPending((cur) => cur.filter((p) => p.key !== pKey)); setDraft((d) => d || body); } };
    try {
      let r: Response;
      if (files.length) {
        // 사진·PDF — 글과 파일을 한 요청으로(서버가 메시지와 첨부를 같이 만든다)
        const fd = new FormData();
        for (const f of files) fd.append('files', f, f.name);
        if (body) fd.append('content', body);
        if (effectiveName) fd.append('guest_name', effectiveName);
        r = await fetch(`/api/guest/${token}/messages/upload`, { method: 'POST', body: fd });
      } else {
        r = await fetch(`/api/guest/${token}/messages`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: body, guest_name: effectiveName || undefined }),
        });
      }
      if (r.status === 404) { dropPending(); onGone(); return; }
      if (!r.ok) {
        dropPending();
        const j = await r.json().catch(() => ({} as { message?: string }));
        if ((j as { message?: string })?.message === 'name_reserved') {
          // 우리 쪽 사람으로 보이는 이름은 서버가 거절한다. 그 사실을 숨기지 않는다.
          setErr(t('nameReserved', { defaultValue: '그 이름은 쓸 수 없습니다. 다른 이름으로 바꿔 주세요.' }) as string);
          setAskName(true); setNameDraft(effectiveName);
          return;
        }
        setErr((files.length ? uploadErr((j as { message?: string })?.message) : t('sendFailed', { defaultValue: '보내지 못했습니다. 잠시 후 다시 시도해 주세요.' })) as string);
        return;
      }
      if (pKey) {
        const ok = await r.json().catch(() => null) as { data?: { id?: number } } | null;
        const id = ok?.data?.id;
        setPending((cur) => cur.map((p) => (p.key === pKey ? { ...p, id } : p)));
      } else setDraft('');
      setPicked([]);
      await load();
    } catch {
      dropPending();
      setErr(t('sendFailed', { defaultValue: '보내지 못했습니다. 잠시 후 다시 시도해 주세요.' }) as string);
    } finally { setSending(false); }
  };

  const saveName = (v: string, thenSend = false) => {
    const n = v.trim().slice(0, 30);
    setName(n);
    if (!n) setNameSkipped(true);   // 빈 값으로 확인 = 건너뛴 것
    try { n ? localStorage.setItem(nameKey, n) : localStorage.removeItem(nameKey); } catch { /* 시크릿 창 */ }
    setAskName(false);
    if (thenSend && (draft.trim() || picked.length)) void sendWith(n);
  };

  const send = async () => {
    if ((!draft.trim() && !picked.length) || sending || !token) return;
    // ★ 이름은 **첫 글을 쓰기 직전**에 한 번만 묻는다. 입장 때 막으면 "가볍게 들어와서 확인" 이
    //   안 된다 — 읽기만 하러 온 사람에게 관문을 세우지 않는다.
    if (!name && !askName && !nameSkipped) { setAskName(true); setNameDraft(''); return; }
    await sendWith(name);
  };

  return (
    <>
      <Body $column={column}>
        {msgs.length === 0 && pending.length === 0 && <Empty>{t('empty', { defaultValue: '아직 주고받은 메시지가 없습니다.' })}</Empty>}
        {msgs.map((m, idx) => (
          <Fragment key={m.id}>
          {(idx === 0 || dayKeyOf(msgs[idx - 1].created_at, DEVICE_TZ) !== dayKeyOf(m.created_at, DEVICE_TZ)) && <DateDividerRow iso={m.created_at} tz={DEVICE_TZ} />}
          <Row $mine={m.is_mine}>
            <Bubble $mine={m.is_mine}>
              {!m.is_mine && <Who>{m.sender_name || ''}</Who>}
              {m.kind === 'card' && m.card ? (
                m.card.state === 'ok' ? (
                  // 주소는 화면이 모른다 — 서버가 302 로 보낸다(토큰을 응답에 싣지 않는다).
                  <CardLink
                    href={`/api/guest/${token}/cards/${m.id}/open`}
                    target="_blank" rel="noopener noreferrer"
                    data-testid="guest-card-open">
                    <CardKind>{cardKindLabel(m.card.card_type)}</CardKind>
                    <CardTitle>{m.card.title || m.content}</CardTitle>
                    {m.card.note && <CardNote>{m.card.note}</CardNote>}
                    <CardOpen>{t('card.open', { defaultValue: '열어보기' })}</CardOpen>
                  </CardLink>
                ) : (
                  <CardDead>
                    <CardKind>{cardKindLabel(m.card.card_type)}</CardKind>
                    <CardTitle>{m.card.title || m.content}</CardTitle>
                    {/* 왜 못 여는지 한 줄. "안 눌린다" 로 남겨 두지 않는다. */}
                    <CardWhy>{cardWhy(m.card.state, m.card.card_type)}</CardWhy>
                  </CardDead>
                )
              ) : (
                m.content ? <Text>{m.content}</Text> : null
              )}
              {m.secret && (
                <SecretNote data-testid={`guest-secret-${m.id}`}>
                  🔒 {m.secret.state === 'erased'
                    ? t('chat.secretErased', '비밀값이 지워졌어요')
                    : t('chat.secretAppOnly', '비밀값 — PlanQ 앱에 로그인해야 볼 수 있어요')}
                </SecretNote>
              )}
              {!!m.attachments?.length && (
                <MessageAttachments token={token} items={m.attachments} mine={m.is_mine} onNeedLogin={onNeedLogin} />
              )}
            </Bubble>
          </Row>
          </Fragment>
        ))}
        {pending.map((p) => (
          <Row key={`p${p.key}`} $mine data-testid="guest-msg-pending">
            <Bubble $mine $pending><Text>{p.content}</Text></Bubble>
          </Row>
        ))}
        <div ref={bottomRef} />
      </Body>
      {canWrite ? (
        <Foot $column={column}>
          {err && <ErrLine>{err}</ErrLine>}
          {askName ? (
            <NameRow>
              <NameLabel>{t('nameAsk', { defaultValue: '이름을 알려주시면 담당자가 알아보기 쉬워요' })}</NameLabel>
              <NameInput
                data-testid="guest-name-input"
                value={nameDraft} onChange={(e) => setNameDraft(e.target.value)}
                onKeyDown={(e) => { if (isEnterAction(e)) saveName(nameDraft, true); }}
                placeholder={t('namePh', { defaultValue: '이름 (선택)' }) as string}
                maxLength={30} autoFocus />
              <NameBtn data-testid="guest-name-ok" type="button" onClick={() => saveName(nameDraft, true)}>
                {t('nameOk', { defaultValue: '확인' })}
              </NameBtn>
              <NameSkip data-testid="guest-name-skip" type="button" onClick={() => { setNameSkipped(true); setAskName(false); void sendWith(''); }}>
                {t('nameSkip', { defaultValue: '건너뛰기' })}
              </NameSkip>
            </NameRow>
          ) : name ? (
            <NameShown>
              {t('nameShown', { defaultValue: '{{name}} 으로 표시됩니다', name })}
              <NameEdit type="button" onClick={() => { setAskName(true); setNameDraft(name); }}>
                {t('nameChange', { defaultValue: '바꾸기' })}
              </NameEdit>
              {/* 규칙을 설명하지 않고 결과만 말한다 */}
              <NameNote>{t('nameFromNow', { defaultValue: '바꾼 이름은 이후 메시지부터' })}</NameNote>
            </NameShown>
          ) : null}
          <PickedChips files={picked} onRemove={(i) => setPicked((cur) => cur.filter((_, k) => k !== i))} />
          <InputRow>
            {upload && (
              <>
                <input ref={fileRef} type="file" multiple hidden accept={upload.accept.join(',')} data-testid="guest-file-input"
                  onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
                <AttachBtn type="button" data-testid="guest-attach" disabled={sending || picked.length >= upload.max_files}
                  onClick={() => fileRef.current?.click()}
                  aria-label={t('att.add', { defaultValue: '사진·PDF 보내기' }) as string} title={t('att.add', { defaultValue: '사진·PDF 보내기' }) as string}>
                  <ClipIcon />
                </AttachBtn>
              </>
            )}
            <TArea data-testid="guest-input" value={draft} onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                // 멤버 채팅창(ChatPanel)과 **같은 규칙** — 같은 제품에서 엔터가 다르게 동작하면 안 된다.
                //   데스크탑은 Enter 전송 / Shift+Enter 줄바꿈, 터치 기기는 Enter 가 줄바꿈(#110 · 판정은 입력 장치, #428).
                //   한글 조합 중 Enter 는 **확정**이지 전송이 아니다(utils/imeKey).
                if (isEnterAction(e) && !e.shiftKey) {
                  if (enterSends()) { e.preventDefault(); void send(); }
                }
              }}
              placeholder={t('placeholder', { defaultValue: '메시지를 입력하세요' }) as string}
              // 글만 보낼 때는 말풍선이 먼저 떠 있으니 다음 글을 바로 쓸 수 있게 둔다 — 파일 올리는 동안만 잠근다.
              rows={1} disabled={sending && picked.length > 0} />
            <SendBtn data-testid="guest-send" type="button" onClick={send} disabled={sending || (!draft.trim() && !picked.length)}>
              {sending && picked.length ? t('att.sending', { defaultValue: '보내는 중…' }) : t('send', { defaultValue: '보내기' })}
            </SendBtn>
          </InputRow>
          {/* 규칙을 설명하지 않고 **지금 쓰는 법**만 한 줄. 터치 기기에서는 해당이 없어 숨긴다. */}
          <SendHint aria-hidden>{t('sendHint', { defaultValue: 'Enter 로 보내기 · Shift+Enter 줄바꿈' })}</SendHint>
        </Foot>
      ) : (
        <Foot $column={column}><ReadOnly>{t('readOnly', { defaultValue: '읽기 전용 링크입니다.' })}</ReadOnly></Foot>
      )}
    </>
  );
}

const Body = styled.div<{ $column: boolean }>`
  flex:1;min-height:0;overflow-y:auto;padding:16px 20px;display:flex;flex-direction:column;gap:8px;
  ${p => (p.$column ? columnCss : '')}
`;
const Row = styled.div<{ $mine: boolean }>`display:flex;justify-content:${p => (p.$mine ? 'flex-end' : 'flex-start')};`;
const Bubble = styled.div<{ $mine: boolean; $pending?: boolean }>`
  max-width:min(560px,80%);padding:9px 12px;border-radius:14px;
  opacity:${p => (p.$pending ? 0.6 : 1)};
  background:${p => (p.$mine ? '#14b8a6' : '#fff')};color:${p => (p.$mine ? '#fff' : '#0f172a')};
  border:1px solid ${p => (p.$mine ? '#14b8a6' : '#e2e8f0')};
`;
const Who = styled.div`font-size:0.75rem;font-weight:700;color:#64748b;margin-bottom:2px;`;
const Text = styled.div`font-size:0.875rem;line-height:1.55;white-space:pre-wrap;word-break:break-word;`;
const SecretNote = styled.div`margin-top:4px;font-size:0.8125rem;font-weight:600;opacity:0.85;`;
const Empty = styled.div`margin:auto;color:#94a3b8;font-size:0.875rem;`;
const Foot = styled.div<{ $column: boolean }>`
  background:#fff;border-top:1px solid #e2e8f0;padding:10px 20px;padding-bottom:calc(10px + env(safe-area-inset-bottom));
  ${p => (p.$column ? columnCss : '')}
`;
const InputRow = styled.div`display:flex;gap:8px;align-items:flex-end;`;
const ErrLine = styled.div`font-size:0.75rem;color:#dc2626;margin-bottom:6px;`;
const SendHint = styled.div`
  margin-top:6px;font-size:0.6875rem;color:#94a3b8;
  @media (hover: none) and (pointer: coarse) { display:none; }
`;
const NameRow = styled.div`
  display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:8px;
  padding:8px 10px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;
`;
const NameLabel = styled.span`font-size:0.8125rem;color:#475569;flex:1 1 100%;`;
const NameInput = styled.input`
  flex:1 1 160px;min-width:0;height:36px;padding:0 10px;font-size:0.875rem;
  border:1px solid #E2E8F0;border-radius:8px;background:#fff;color:#0F172A;
  &:focus{outline:none;border-color:#14B8A6;}
`;
const NameBtn = styled.button`
  height:36px;padding:0 14px;border:none;border-radius:8px;background:#14B8A6;color:#fff;
  font-size:0.8125rem;font-weight:700;cursor:pointer;
`;
const NameSkip = styled.button`
  height:36px;padding:0 10px;border:none;background:none;color:#64748B;
  font-size:0.8125rem;cursor:pointer;text-decoration:underline;
`;
const NameShown = styled.div`
  display:flex;gap:6px;align-items:center;flex-wrap:wrap;
  margin-bottom:6px;font-size:0.75rem;color:#64748B;
`;
const NameEdit = styled.button`
  border:none;background:none;padding:0;color:#0D9488;font-size:0.75rem;font-weight:700;
  cursor:pointer;text-decoration:underline;
`;
const NameNote = styled.span`color:#94A3B8;`;
const TArea = styled.textarea`
  flex:1;min-height:44px;max-height:120px;resize:none;padding:10px 12px;
  border:1px solid #e2e8f0;border-radius:10px;font-size:0.875rem;font-family:inherit;
  &:focus{outline:none;border-color:#14b8a6;}
`;
const AttachBtn = styled.button`
  width:44px;height:44px;flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;
  border:1px solid #e2e8f0;border-radius:10px;background:#fff;color:#475569;cursor:pointer;
  &:hover:not(:disabled){border-color:#14b8a6;color:#0D9488;}
  &:disabled{opacity:.5;cursor:not-allowed;}
`;
const SendBtn = styled.button`
  height:44px;padding:0 16px;border:none;border-radius:10px;background:#14b8a6;color:#fff;
  font-size:0.875rem;font-weight:700;cursor:pointer;
  &:disabled{opacity:.5;cursor:not-allowed;}
`;
const cardBox = `
  display:block;text-decoration:none;border:1px solid #E2E8F0;border-radius:12px;
  padding:10px 12px;background:#FFFFFF;
`;
const CardLink = styled.a`
  ${cardBox}
  &:hover{border-color:#14B8A6;}
`;
const CardDead = styled.div`${cardBox} background:#F8FAFC;`;
const CardKind = styled.div`font-size:0.6875rem;font-weight:700;color:#0D9488;margin-bottom:3px;`;
const CardTitle = styled.div`font-size:0.875rem;font-weight:600;color:#0F172A;line-height:1.4;`;
const CardNote = styled.div`font-size:0.75rem;color:#475569;margin-top:4px;line-height:1.5;`;
const CardOpen = styled.div`font-size:0.75rem;font-weight:700;color:#0D9488;margin-top:8px;`;
const CardWhy = styled.div`font-size:0.75rem;color:#94A3B8;margin-top:6px;line-height:1.5;`;
const ReadOnly = styled.div`color:#64748b;font-size:0.8125rem;text-align:center;`;
