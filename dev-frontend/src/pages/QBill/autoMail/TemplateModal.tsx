// 메일 글 보기·고치기 — 왼쪽에서 고치면 오른쪽이 실제 메일 그대로 바뀐다
//   금액·기한 상자, 청구서 번호, 버튼과 링크는 메일 틀이 그린다 → 글을 어떻게 고쳐도 빠지지 않는다.
import { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../../../components/Common/StandardModal';
import ModalActionButton from '../../../components/Common/ModalActionButton';
import ConfirmDialog from '../../../components/Common/ConfirmDialog';
import { SegmentedToggle, SegmentedBtn } from '../../../components/Common/segmentedToggle';
import { getTemplate, previewTemplate, resetTemplate, saveTemplate, testTemplate, type AutoMailError, type MailCopy, type MailLang, type TemplateView } from '../../../services/autoMail';
import { Muted, Note, SmallBtn, useAutoMailError, useSendTime } from './ui';

interface Props { businessId: number; kind: string; name: string; edit: boolean; onClose: () => void; onSaved: () => void }
const FIELDS: Array<keyof MailCopy> = ['subject', 'heading', 'intro', 'outro'];

export default function TemplateModal({ businessId, kind, name, edit: startEdit, onClose, onSaved }: Props) {
  const { t, i18n } = useTranslation('qbill');
  const when = useSendTime();
  const errorText = useAutoMailError();
  const [lang, setLang] = useState<MailLang>(i18n.language?.startsWith('en') ? 'en' : 'ko');
  const [edit, setEdit] = useState(startEdit);
  const [view, setView] = useState<TemplateView | null>(null);
  const [copy, setCopy] = useState<MailCopy | null>(null);
  const [mail, setMail] = useState<{ subject: string; html: string } | null>(null);
  const [note, setNote] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<'save' | 'reset' | 'leave' | null>(null);
  const [nextLang, setNextLang] = useState<MailLang | null>(null);
  const focused = useRef<keyof MailCopy>('intro');
  const inputs = useRef<Partial<Record<keyof MailCopy, HTMLInputElement | HTMLTextAreaElement | null>>>({});

  useEffect(() => {
    let alive = true;
    setView(null); setCopy(null); setMail(null);
    getTemplate(businessId, kind, lang).then((v) => { if (alive) { setView(v); setCopy(v.copy); } }).catch((e) => { if (alive) setNote({ tone: 'warn', text: errorText(e) }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId, kind, lang]);
  // 미리보기는 쓰는 글로 서버가 그린다(실제 발송과 같은 함수)
  useEffect(() => {
    if (!copy) return undefined;
    let alive = true;
    const id = setTimeout(() => {
      previewTemplate(businessId, kind, lang, copy).then((m) => { if (alive) { setMail(m); setNote((n) => (n?.tone === 'warn' ? null : n)); } }).catch((e) => { if (alive) setNote({ tone: 'warn', text: errorText(e) }); });
    }, 400);
    return () => { alive = false; clearTimeout(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [copy, businessId, kind, lang]);

  const dirty = !!view && !!copy && FIELDS.some((f) => view.copy[f] !== copy[f]);
  const run = async (fn: () => Promise<void>) => { if (busy) return; setBusy(true); setNote(null); try { await fn(); } catch (e) { if ((e as AutoMailError).code === 'confirm_required') setAsk('save'); else setNote({ tone: 'warn', text: errorText(e) }); } finally { setBusy(false); } };
  const applied = (v: TemplateView, text: string) => { setView(v); setCopy(v.copy); setNote({ tone: 'ok', text }); setAsk(null); onSaved(); };
  const save = (confirmed = false) => run(async () => { if (copy) applied(await saveTemplate(businessId, kind, lang, copy, confirmed), t('autoMail.template.saved')); });
  const reset = () => run(async () => applied(await resetTemplate(businessId, kind, lang), t('autoMail.template.resetDone')));
  const test = () => run(async () => {
    if (!copy) return;
    const r = await testTemplate(businessId, kind, lang, copy);
    setNote(r.status === 'sent' ? { tone: 'ok', text: t('autoMail.template.testSent', { to: r.to }) } : { tone: 'warn', text: t(r.status === 'skipped' ? 'autoMail.template.testOff' : 'autoMail.template.testFailed', { to: r.to }) });
  });
  const insert = (name: string) => {
    const f = focused.current; const el = inputs.current[f];
    if (!copy) return;
    const at = el?.selectionStart ?? copy[f].length; const end = el?.selectionEnd ?? at; const token = `{${name}}`;
    setCopy({ ...copy, [f]: copy[f].slice(0, at) + token + copy[f].slice(end) });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + token.length, at + token.length); });
  };
  const leave = (to: MailLang | null) => { if (dirty) { setNextLang(to); setAsk('leave'); } else if (to) { setNote(null); setLang(to); } else onClose(); };
  const field = (f: keyof MailCopy, long: boolean) => {
    const common = {
      id: `am-${f}`, value: copy?.[f] || '', maxLength: view?.limits[f], 'data-testid': `auto-mail-${f}`, onFocus: () => { focused.current = f; },
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => copy && setCopy({ ...copy, [f]: e.target.value }),
    };
    return (
      <F key={f}><label htmlFor={`am-${f}`}>{t(`autoMail.template.${f}`)}</label>
        {/* draft-exempt: 저장된 글을 불러와 고치는 창 — 옛 초안이 되살아나면 고객에게 나갈 글이 섞인다. 나갈 때 «저장하지 않고 나갈까요» 로 막는다 */}
        {long ? <textarea {...common} rows={f === 'intro' ? 8 : 3} ref={(el) => { inputs.current[f] = el; }} /> : <input {...common} ref={(el) => { inputs.current[f] = el; }} />}</F>
    );
  };

  return (
    <StandardModal open onClose={() => leave(null)} title={name} size={edit ? 'xl' : 'lg'} closeOnBackdrop={!dirty}>
      <StandardModal.Body>
        <Top>
          <SegmentedToggle role="tablist" aria-label={t('autoMail.template.lang') as string}>
            {(['ko', 'en'] as MailLang[]).map((l) => <SegmentedBtn key={l} type="button" role="tab" aria-selected={lang === l} $active={lang === l} onClick={() => lang !== l && leave(l)} data-testid={`auto-mail-lang-${l}`}>{t(`autoMail.template.lang_${l}`)}</SegmentedBtn>)}
          </SegmentedToggle>
          {!edit && <SmallBtn type="button" onClick={() => setEdit(true)}>{t('autoMail.edit')}</SmallBtn>}
          <Muted>{t('autoMail.template.langNote')}</Muted>
        </Top>
        {note && <Note $tone={note.tone} role="status" data-testid="auto-mail-note">{note.text}</Note>}
        {!copy && !note && <Muted>{t('autoMail.loading')}</Muted>}
        {copy && view && (
          <Cols $edit={edit}>
            {edit && (
              <div data-form-dirty={dirty ? 'true' : undefined}>
                {FIELDS.map((f) => field(f, f === 'intro' || f === 'outro'))}
                <Tokens><span>{t('autoMail.template.insert')}</span>{view.tokens.map((k) => <SmallBtn key={k.key} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(k.label)}>{k.label}</SmallBtn>)}</Tokens>
                <Muted>{t('autoMail.template.fixed')}</Muted>
                {view.logs.length > 0 && <Logs>{view.logs.map((l) => <li key={l.id}>{t(`autoMail.template.log_${l.action}`, { who: l.user_name || t('autoMail.template.someone'), when: when(l.at) })}</li>)}</Logs>}
              </div>
            )}
            <Preview>
              <Subject><span>{t('autoMail.template.subject')}</span><b data-testid="auto-mail-preview-subject">{mail?.subject || ''}</b></Subject>
              {/* 스크립트·상위 접근이 모두 꺼진 칸 — 링크도 열리지 않는다 */}
              <iframe title={t('autoMail.preview') as string} sandbox="" srcDoc={mail?.html || ''} data-testid="auto-mail-preview" />
            </Preview>
          </Cols>
        )}
      </StandardModal.Body>
      {edit && (
        <StandardModal.Footer>
          <FootLeft>
            {view?.edited && <SmallBtn type="button" disabled={busy} onClick={() => setAsk('reset')} data-testid="auto-mail-reset">{t('autoMail.template.reset')}</SmallBtn>}
            <SmallBtn type="button" disabled={busy || !copy} onClick={test} data-testid="auto-mail-test">{t('autoMail.template.test')}</SmallBtn>
          </FootLeft>
          <ModalActionButton variant="primary" disabled={!dirty || busy} onClick={() => save()} data-testid="auto-mail-save">{t('autoMail.template.save')}</ModalActionButton>
        </StandardModal.Footer>
      )}
      <ConfirmDialog isOpen={ask !== null} onClose={() => setAsk(null)} variant={ask === 'save' ? 'info' : 'warning'}
        title={t(`autoMail.template.ask_${ask || 'save'}_title`) as string} message={t(`autoMail.template.ask_${ask || 'save'}_msg`) as string} confirmText={t(`autoMail.template.ask_${ask || 'save'}_ok`) as string}
        onConfirm={() => { if (ask === 'save') void save(true); else if (ask === 'reset') void reset(); else { setAsk(null); if (nextLang) { setNote(null); setLang(nextLang); } else onClose(); } }} />
    </StandardModal>
  );
}

const Top = styled.div`display: flex; align-items: center; gap: 10px; flex-wrap: wrap;`;
const Cols = styled.div<{ $edit: boolean }>`
  display: grid; gap: 18px; grid-template-columns: ${(p) => (p.$edit ? 'minmax(0, 1fr) minmax(0, 1.1fr)' : 'minmax(0, 1fr)')};
  @media (max-width: 860px) { grid-template-columns: minmax(0, 1fr); }
`;
const F = styled.div`
  display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px;
  label { font-size: 0.75rem; font-weight: 600; color: #475569; }
  input, textarea { width: 100%; box-sizing: border-box; padding: 8px 10px; font: inherit; font-size: 0.8125rem; line-height: 1.6; color: #0F172A; border: 1px solid #E2E8F0; border-radius: 8px; background: #fff; }
  textarea { resize: vertical; }
  input:focus, textarea:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
  @media (max-width: 640px) { input, textarea { font-size: 1rem; } }
`;
const Tokens = styled.div`display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin-bottom: 8px; span { font-size: 0.75rem; color: #64748B; }`;
const Logs = styled.ul`margin: 10px 0 0; padding: 0; list-style: none; font-size: 0.6875rem; color: #94A3B8; line-height: 1.7;`;
const Preview = styled.div`
  display: flex; flex-direction: column; border: 1px solid #E2E8F0; border-radius: 10px; overflow: hidden; min-width: 0;
  iframe { width: 100%; height: 520px; border: 0; background: #fff; }
  @media (max-width: 640px) { iframe { height: 420px; } }
`;
const Subject = styled.div`display: flex; gap: 8px; padding: 10px 12px; border-bottom: 1px solid #E2E8F0; background: #F8FAFC; font-size: 0.8125rem; span { color: #64748B; flex-shrink: 0; } b { color: #0F172A; overflow-wrap: anywhere; }`;
const FootLeft = styled.div`display: flex; gap: 6px; flex-wrap: wrap; margin-right: auto;`;
