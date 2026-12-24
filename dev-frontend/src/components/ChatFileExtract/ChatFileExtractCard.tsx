// 대화 내보내기 파일(카카오톡·WhatsApp)에서 업무 찾기 — 파일 상세 칸 (2026-12-17)
//   설계 docs/messenger-integration/STEP2_INBOUND_FOUNDATION_DESIGN.md §11 · 결정 D53
//   - .txt/.csv 파일만 서버에 «대화인가» 를 묻는다(LLM 없음). 대화가 아니면 아무것도 그리지 않는다.
//   - [업무 찾기] → 작은 창(기간 · 대화 속 내 이름) → 서버가 업무 후보를 만든다. 후보는 뽑은 사람만 본다(확인 필요 > 업무 후보).
//   - 이미 본 줄은 다시 보내지 않는다(서버 원장) — 같은 파일을 다시 눌러도 새 줄만.
//   - 내 이름은 방마다 이 브라우저에 기억한다(서버에 저장하지 않음).
import CueHint from '../Common/CueHint';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import CueStar from '../Common/CueStar';
import StandardModal from '../Common/StandardModal';
import PlanQSelect from '../Common/PlanQSelect';
import { apiFetch } from '../../contexts/AuthContext';
import { tabStore } from '../../stores/tabStore';
import { scopedStorage } from '../../services/accounts';

interface Preview {
  ok: boolean; reason?: string; app?: 'kakao' | 'whatsapp'; room?: string | null;
  message_count?: number; participants?: string[]; first_at?: string | null; last_at?: string | null; max_messages?: number;
}
interface Result {
  candidates: { id: number; title: string }[]; reason?: string;
  scanned?: number; new_lines?: number; skipped_seen?: number; truncated?: number; unread?: number;
}

const NAME_KEY = (app: string, room: string) => `pq_chatfile_me:${app}:${room}`;
const day = (iso?: string | null) => (iso ? iso.slice(0, 10) : '');
const localDay = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const ChatFileExtractCard: React.FC<{ businessId: number; fileId: number; fileName: string }> = ({ businessId, fileId, fileName }) => {
  const { t } = useTranslation('qfile');
  const [pv, setPv] = useState<Preview | null>(null);
  const [open, setOpen] = useState(false);
  const [since, setSince] = useState('');
  const [until, setUntil] = useState('');
  const [me, setMe] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const isText = /\.(txt|csv)$/i.test(fileName || '');

  useEffect(() => {
    setPv(null); setRes(null); setErr(null);
    if (!isText) return undefined;
    let alive = true;
    (async () => {
      const r = await apiFetch(`/api/files/${businessId}/${fileId}/chat-export`).catch(() => null);
      if (!alive || !r || !r.ok) return;   // 권한 없음·기밀·형식 밖 — 칸을 그리지 않는다
      const j = await r.json().catch(() => null);
      if (alive && j?.success) setPv(j.data as Preview);
    })();
    return () => { alive = false; };
  }, [businessId, fileId, isText]);

  if (!pv || !pv.ok) return null;
  const app = pv.app || 'kakao';
  const room = pv.room || '';
  const appLabel = t(`chatExtract.app.${app}`, { defaultValue: app === 'kakao' ? '카카오톡 대화' : 'WhatsApp 대화' });

  const openDialog = () => {
    setSince(localDay(pv.first_at)); setUntil(localDay(pv.last_at));
    let saved = '';
    try { saved = scopedStorage.get(NAME_KEY(app, room)) || ''; } catch { /* 사생활 모드 */ }
    setMe(saved && (pv.participants || []).includes(saved) ? saved : '');
    setRes(null); setErr(null); setOpen(true);
  };

  const run = async () => {
    setBusy(true); setErr(null); setRes(null);
    try {
      if (me) { try { scopedStorage.set(NAME_KEY(app, room), me); } catch { /* 사생활 모드 */ } }
      const r = await apiFetch(`/api/files/${businessId}/${fileId}/chat-extract`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ me_name: me || null, since: since || null, until: until || null }),
      });
      const j = await r.json().catch(() => null);
      if (r.status === 422) setErr(t('chatExtract.err.quota', { defaultValue: '이번 달 Cue 사용 한도를 다 썼어요.' }));
      else if (r.status === 429) setErr(t('chatExtract.err.tooMany', { defaultValue: '잠시 후 다시 눌러 주세요.' }));
      else if (r.status === 409) setErr(t('chatExtract.err.busy', { defaultValue: '이 파일에서 이미 찾고 있어요. 끝나면 다시 눌러 주세요.' }));
      else if (!r.ok || !j?.success) setErr(t('chatExtract.err.generic', { defaultValue: '업무를 찾지 못했어요. 다시 시도해 주세요.' }));
      else setRes(j.data as Result);
    } catch {
      setErr(t('chatExtract.err.generic', { defaultValue: '업무를 찾지 못했어요. 다시 시도해 주세요.' }));
    } finally { setBusy(false); }
  };

  const resultText = (r: Result): string => {
    const n = r.candidates.length;
    if (n > 0) return t('chatExtract.res.found', { n, defaultValue: '업무 후보 {{n}}개를 찾았어요. «확인 필요 › 업무 후보» 에서 등록하거나 넘기세요.' });
    if (r.reason === 'no_new_lines') return t('chatExtract.res.noNew', { defaultValue: '이 기간의 대화는 이미 다 살펴봤어요. 새 대화를 내보내 올리면 새 줄만 봅니다.' });
    if (r.reason === 'no_lines_in_range') return t('chatExtract.res.noRange', { defaultValue: '이 기간에는 메시지가 없어요.' });
    if (r.reason === 'usage_limit_exceeded') return t('chatExtract.err.quota', { defaultValue: '이번 달 Cue 사용 한도를 다 썼어요.' });
    if (r.reason === 'llm_failed') return t('chatExtract.err.generic', { defaultValue: '업무를 찾지 못했어요. 다시 시도해 주세요.' });
    return t('chatExtract.res.none', { defaultValue: '이 대화에서는 할 일을 찾지 못했어요.' });
  };

  return (
    <Card data-testid="chat-file-extract">
      <Head>
        <Label>{appLabel}{room ? ` · ${room}` : ''}</Label>
        <Sub>{t('chatExtract.summary', { n: pv.message_count || 0, from: day(pv.first_at) || '?', to: day(pv.last_at) || '?', defaultValue: '메시지 {{n}}개 · {{from}} ~ {{to}}' })}</Sub>
      </Head>
      <Desc>{t('chatExtract.desc', { defaultValue: '대화에서 우리가 할 일을 찾아 업무 후보로 올려요. 후보는 나만 보고, 등록은 직접 합니다.' })}</Desc>
      <Btn type="button" onClick={openDialog} data-testid="chat-file-extract-open"><CueStar size={12} />{t('chatExtract.open', { defaultValue: '업무 찾기' })}</Btn>

      <StandardModal
        open={open}
        onClose={() => { if (!busy) setOpen(false); }}
        title={t('chatExtract.title', { defaultValue: '대화에서 업무 찾기' })}
        size="sm"
        footer={res ? (
          <>
            <Ghost type="button" onClick={() => setOpen(false)}>{t('chatExtract.close', { defaultValue: '닫기' })}</Ghost>
            {res.candidates.length > 0 && (
              <Primary type="button" onClick={() => { setOpen(false); tabStore.openInNewTab('/inbox?seg=candidates'); }} data-testid="chat-file-extract-go">
                {t('chatExtract.go', { defaultValue: '업무 후보 보기' })}
              </Primary>
            )}
          </>
        ) : (
          <>
            <CueHint action="task_extraction" unit="bundle" testId="chat-file-extract-cost" />
            <Ghost type="button" onClick={() => setOpen(false)} disabled={busy}>{t('chatExtract.cancel', { defaultValue: '취소' })}</Ghost>
            <Primary type="button" onClick={() => { void run(); }} disabled={busy} data-testid="chat-file-extract-run">
              {busy ? t('chatExtract.running', { defaultValue: '찾는 중…' }) : t('chatExtract.run', { defaultValue: '찾기' })}
            </Primary>
          </>
        )}
      >
        {res ? (
          <ResultBox data-testid="chat-file-extract-result">
            <p>{resultText(res)}</p>
            {res.candidates.length > 0 && <ul>{res.candidates.slice(0, 8).map((c) => <li key={c.id}>{c.title}</li>)}</ul>}
            {!!res.unread && <Muted data-testid="chat-file-extract-unread">{t('chatExtract.res.unread', { n: res.unread, defaultValue: '메시지 {{n}}개는 Cue 가 응답하지 않아 보지 못했어요. 한 번 더 누르면 그 부분부터 봅니다.' })}</Muted>}
            {!!res.truncated && <Muted>{t('chatExtract.res.truncated', { n: res.truncated, defaultValue: '오래된 메시지 {{n}}개는 이번에 보지 않았어요. 한 번 더 누르면 이어서 봅니다.' })}</Muted>}
          </ResultBox>
        ) : (
          <>
            <Field>
              <FLabel htmlFor="cfx-me">{t('chatExtract.me', { defaultValue: '대화 속 내 이름' })}</FLabel>
              <SelectWrap data-testid="chat-file-extract-me">
                <PlanQSelect
                  inputId="cfx-me" size="sm"
                  options={[{ value: '', label: t('chatExtract.meNone', { defaultValue: '고르지 않음' }) }, ...(pv.participants || []).map((p) => ({ value: p, label: p }))]}
                  value={{ value: me, label: me || t('chatExtract.meNone', { defaultValue: '고르지 않음' }) }}
                  onChange={(opt) => setMe(String((opt as { value: string } | null)?.value || ''))}
                  isDisabled={busy}
                />
              </SelectWrap>
              <Muted>{t('chatExtract.meHint', { defaultValue: '고르면 «나에게 부탁한 일» 을 더 잘 가려요. 이 브라우저에만 기억합니다.' })}</Muted>
            </Field>
            <Field>
              <FLabel>{t('chatExtract.period', { defaultValue: '기간' })}</FLabel>
              <Row>
                <DateIn type="date" aria-label={t('chatExtract.since', { defaultValue: '시작' })} value={since} onChange={(e) => setSince(e.target.value)} disabled={busy} />
                <span>~</span>
                <DateIn type="date" aria-label={t('chatExtract.until', { defaultValue: '끝' })} value={until} onChange={(e) => setUntil(e.target.value)} disabled={busy} />
              </Row>
              <Muted>{t('chatExtract.periodHint', { n: pv.max_messages || 480, defaultValue: '이미 살펴본 메시지는 건너뛰어요. 한 번에 최근 {{n}}개까지 봅니다.' })}</Muted>
            </Field>
            <Muted>{t('chatExtract.privacy', { defaultValue: '대화 내용은 업무 후보를 찾는 데만 AI 로 보내고, 풀어 낸 대화는 저장하지 않아요.' })}</Muted>
            {err && <ErrText role="alert">{err}</ErrText>}
          </>
        )}
      </StandardModal>
    </Card>
  );
};

export default ChatFileExtractCard;

const Card = styled.section`
  margin-top: 12px; padding: 12px 14px; border: 1px solid #E2E8F0; border-radius: 10px; background: #F8FAFC;
  display: flex; flex-direction: column; gap: 6px;
`;
const Head = styled.div`display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px;`;
const Label = styled.div`font-size: 0.8125rem; font-weight: 600; color: #0F172A; overflow-wrap: anywhere;`;
const Sub = styled.div`font-size: 0.75rem; color: #64748B;`;
const Desc = styled.p`margin: 0; font-size: 0.75rem; color: #475569; line-height: 1.5;`;
const Btn = styled.button`
  display: inline-flex; align-items: center; gap: 5px;
  align-self: flex-start; min-height: 32px; padding: 6px 12px; border-radius: 8px; border: 1px solid #14B8A6;
  background: #fff; color: #0F766E; font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover { background: #F0FDFA; }
`;
const Field = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const FLabel = styled.label`font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
const SelectWrap = styled.div`max-width: 100%;`;
const Row = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap;`;
const DateIn = styled.input`
  height: 36px; padding: 0 8px; border: 1px solid #CBD5E1; border-radius: 8px; font-size: 0.875rem; min-width: 0; flex: 1 1 130px;
`;
const Muted = styled.p`margin: 0; font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const ErrText = styled.p`margin: 0; font-size: 0.8125rem; color: #DC2626;`;
const ResultBox = styled.div`
  font-size: 0.875rem; color: #0F172A; line-height: 1.6;
  p { margin: 0 0 8px; }
  ul { margin: 0 0 8px; padding-left: 18px; }
  li { overflow-wrap: anywhere; }
`;
const Ghost = styled.button`
  min-height: 36px; padding: 0 14px; border-radius: 8px; border: 1px solid #CBD5E1; background: #fff; color: #334155; font-size: 0.875rem; cursor: pointer;
  &:disabled { opacity: .5; cursor: default; }
`;
const Primary = styled.button`
  min-height: 36px; padding: 0 14px; border-radius: 8px; border: none; background: #14B8A6; color: #fff; font-size: 0.875rem; font-weight: 600; cursor: pointer;
  &:disabled { opacity: .6; cursor: default; }
`;
