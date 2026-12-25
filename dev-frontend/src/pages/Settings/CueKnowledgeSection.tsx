// autosave-exempt: 자동저장이 아니다 — 지식 카드 승인/거절은 액션 버튼이고, 추가 폼에는 등록 버튼이 있다.
// KNOWLEDGE_LOOP 축1 — Cue 워크스페이스 지식 카드 관리 (설정 > Cue 탭)
//   자동 채굴 제안(pending) 수락/거절 + 직접 추가/삭제. active 카드만 Cue 답변에 주입된다.
//   2단계(2026-12-05 · docs/CUE_LEARNING_LOOP_2_DESIGN.md): 멤버도 제안(대표·관리자가 수락) · «고객 답장 방식» 은 확인창을 보고 켠다
//   · 아래 «내 Cue 기억»(개인 카드 — 본인만, 대표도 못 봄).
import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { apiFetch } from '../../contexts/AuthContext';
import PlanQSelect, { type PlanQSelectOption } from '../../components/Common/PlanQSelect';
import ActionButton from '../../components/Common/ActionButton';

interface KnowledgeCard {
  id: number;
  kind: 'work_pattern' | 'client_trait' | 'terminology' | 'decision' | 'custom' | 'reply_style';
  title: string;
  body: string;
  source: 'auto_mined' | 'user' | 'cue_chat' | 'correction' | 'feedback';
  status: 'pending' | 'active' | 'rejected';
}

const KINDS: KnowledgeCard['kind'][] = ['work_pattern', 'client_trait', 'terminology', 'decision', 'custom', 'reply_style'];

// 서버 거절 코드 → 사람 말 (cue_knowledge_actions)
const ERR_KEYS: Record<string, string> = {
  secret_not_allowed: 'cueKnowledge.err.secret',
  reply_style_has_fact: 'cueKnowledge.err.replyFact',
  title_body_required: 'cueKnowledge.addRequired',
  staff_only: 'cueKnowledge.err.staffOnly',
};

const CueKnowledgeSection: React.FC<{ businessId: number; isAdmin: boolean }> = ({ businessId, isAdmin }) => {
  const { t } = useTranslation('settings');
  const [cards, setCards] = useState<KnowledgeCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState<{ kind: KnowledgeCard['kind']; title: string; body: string }>({ kind: 'custom', title: '', body: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const j = await apiFetch(`/api/businesses/${businessId}/cue-knowledge`).then((r) => r.json());
      if (j.success) setCards((j.data || []).filter((c: KnowledgeCard) => c.status !== 'rejected'));
    } finally { setLoading(false); }
  }, [businessId]);

  useEffect(() => { load(); }, [load]);

  // «고객 답장 방식» 을 켜면 고객에게 가는 Cue 답에 쓰인다 — 확인창을 보고 켠다(Fable Q2 · 외부 발송 확인 규칙과 같은 선)
  const [replyAsk, setReplyAsk] = useState<{ id: number; title: string } | null>(null);
  const [decideErr, setDecideErr] = useState<string | null>(null);
  const decide = useCallback(async (id: number, status: 'active' | 'rejected', confirmCustomerFacing = false) => {
    if (!isAdmin || submitting) return;
    setSubmitting(true);
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/cue-knowledge/${id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, ...(confirmCustomerFacing ? { confirm_customer_facing: true } : {}) }),
      });
      if (r.ok) { setDecideErr(null); await load(); }
      else {
        const j = await r.json().catch(() => ({}));
        setDecideErr(t(ERR_KEYS[j.message] || 'cueKnowledge.err.generic', '처리하지 못했어요. 잠시 후 다시 시도해 주세요.') as string);
      }
    } finally { setSubmitting(false); }
  }, [businessId, isAdmin, submitting, load, t]);
  const accept = useCallback((c: KnowledgeCard) => {
    if (c.kind === 'reply_style') setReplyAsk({ id: c.id, title: c.title });
    else void decide(c.id, 'active');
  }, [decide]);

  // 삭제는 묻고 한다 — Cue 가 더 이상 이 내용을 쓰지 않는다(0-J)
  const [removeAsk, setRemoveAsk] = useState<{ id: number; title: string } | null>(null);
  const [removeErr, setRemoveErr] = useState<string | null>(null);
  const remove = useCallback(async (id: number) => {
    if (!isAdmin || submitting) return;
    setSubmitting(true);
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/cue-knowledge/${id}`, { method: 'DELETE' });
      // 옛: 실패면 아무 말 없이 그대로였다(0-J)
      if (r.ok) { setRemoveErr(null); await load(); }
      else setRemoveErr(t('cueKnowledge.removeFailed', '삭제하지 못했어요. 잠시 후 다시 시도해 주세요.') as string);
    } finally { setSubmitting(false); }
  }, [businessId, isAdmin, submitting, load]);

  const [addedNote, setAddedNote] = useState<string | null>(null);
  const add = useCallback(async () => {
    if (submitting) return;
    if (!form.title.trim() || !form.body.trim()) {
      setFormError(t('cueKnowledge.addRequired', '제목과 내용을 입력해 주세요') as string);
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/cue-knowledge`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      });
      const j = await r.json();
      if (!r.ok || !j.success) { setFormError(t(ERR_KEYS[j.message] || 'cueKnowledge.err.generic', '처리하지 못했어요. 잠시 후 다시 시도해 주세요.') as string); return; }
      setAddedNote(j.data?.status === 'pending' ? t('cueKnowledge.addedPending', '제안했어요 — 대표·관리자가 수락하면 Cue 가 씁니다') as string : null);
      setForm({ kind: 'custom', title: '', body: '' });
      setAddOpen(false);
      await load();
    } finally { setSubmitting(false); }
  }, [businessId, submitting, form, load, t]);

  const pending = cards.filter((c) => c.status === 'pending');
  const active = cards.filter((c) => c.status === 'active');
  const kindLabel = (k: KnowledgeCard['kind']) => t(`cueKnowledge.kind.${k}`, k) as string;

  return (
    <Wrap>
      <Head>
        <div>
          <Title>{t('cueKnowledge.title', '워크스페이스 지식')}</Title>
          <Desc>{t('cueKnowledge.desc', 'Cue 가 답변할 때 우선 반영하는, 이 워크스페이스에서 확정된 사실입니다. 자동 제안은 수락해야 반영됩니다.')}</Desc>
        </div>
        <ActionButton size="sm" tone="secondary" onClick={() => setAddOpen((v) => !v)} data-testid="cue-knowledge-add-open">
          {isAdmin ? t('cueKnowledge.add', '지식 추가') : t('cueKnowledge.propose', '지식 제안')}
        </ActionButton>
      </Head>
      {addedNote && <Note role="status">{addedNote}</Note>}

      {addOpen && (
        <AddForm>
          <PlanQSelect
            size="sm" isSearchable={false}
            value={{ value: form.kind, label: kindLabel(form.kind) }}
            onChange={(opt) => setForm((f) => ({ ...f, kind: ((opt as PlanQSelectOption | null)?.value as KnowledgeCard['kind']) || 'custom' }))}
            options={KINDS.map((k) => ({ value: k, label: kindLabel(k) }))}
          />
          <AddInput
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            placeholder={t('cueKnowledge.titlePh', '예: 로고 시안 작업 기준') as string}
          />
          <AddTextarea
            value={form.body}
            onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
            placeholder={t('cueKnowledge.bodyPh', '예: 로고 시안은 항상 3안 제시, 1차 시안까지 평균 3일 소요') as string}
            rows={3}
          />
          {form.kind === 'reply_style' && <Note>{t('cueKnowledge.replyStyleHint', '고객에게 가는 Cue 답의 말투·형식·순서만 적어 주세요. 연락처·금액·주소는 넣을 수 없고, 대표·관리자가 확인한 뒤 쓰입니다.')}</Note>}
          {formError && <ErrMsg>{formError}</ErrMsg>}
          <AddActions>
            <ActionButton size="sm" tone="primary" disabled={submitting} onClick={add} data-testid="cue-knowledge-add-submit">
              {isAdmin ? t('cueKnowledge.addConfirm', '추가') : t('cueKnowledge.proposeConfirm', '제안')}
            </ActionButton>
          </AddActions>
        </AddForm>
      )}

      {loading ? (
        <Empty>{t('cueKnowledge.loading', '불러오는 중…')}</Empty>
      ) : (
        <>
          {pending.length > 0 && (
            <>
              <GroupLabel $tone="pending">{t('cueKnowledge.pendingGroup2', '제안 — 검토 필요')} ({pending.length})</GroupLabel>
              {decideErr && <ErrMsg role="alert">{decideErr}</ErrMsg>}
              {pending.map((c) => (
                <CardRow key={c.id} $pending>
                  <CardBody>
                    <CardTop>
                      <KindBadge $customer={c.kind === 'reply_style'}>{kindLabel(c.kind)}</KindBadge><CardTitle>{c.title}</CardTitle>
                      <AutoBadge>{t(`cueKnowledge.source.${c.source}`, '') as string}</AutoBadge>
                    </CardTop>
                    <CardText>{c.body}</CardText>
                  </CardBody>
                  {isAdmin && (
                    <CardActions>
                      <ActionButton size="sm" tone="primary" disabled={submitting} onClick={() => accept(c)}>
                        {t('cueKnowledge.accept', '수락')}
                      </ActionButton>
                      <ActionButton size="sm" tone="secondary" disabled={submitting} onClick={() => decide(c.id, 'rejected')}>
                        {t('cueKnowledge.reject', '거절')}
                      </ActionButton>
                    </CardActions>
                  )}
                </CardRow>
              ))}
            </>
          )}

          {removeErr && <ErrMsg role="alert">{removeErr}</ErrMsg>}
          <GroupLabel>{t('cueKnowledge.activeGroup', '반영 중')} ({active.length})</GroupLabel>
          {active.length === 0 ? (
            <Empty>{t('cueKnowledge.empty', '아직 등록된 지식이 없습니다. 완료 업무가 쌓이면 자동 제안이 생성됩니다.')}</Empty>
          ) : active.map((c) => (
            <CardRow key={c.id}>
              <CardBody>
                <CardTop>
                  <KindBadge $customer={c.kind === 'reply_style'}>{kindLabel(c.kind)}</KindBadge>
                  <CardTitle>{c.title}</CardTitle>
                  {c.source === 'auto_mined' && <AutoBadge>{t('cueKnowledge.autoBadge', '자동 제안됨')}</AutoBadge>}
                </CardTop>
                <CardText>{c.body}</CardText>
              </CardBody>
              {isAdmin && (
                <CardActions>
                  <ActionButton size="sm" tone="danger" disabled={submitting} onClick={() => setRemoveAsk({ id: c.id, title: c.title })}>
                    {t('cueKnowledge.remove', '삭제')}
                  </ActionButton>
                </CardActions>
              )}
            </CardRow>
          ))}
        </>
      )}
      <ConfirmDialog
        isOpen={!!removeAsk}
        title={t('cueKnowledge.removeConfirmTitle', '지식 카드를 삭제할까요?') as string}
        message={t('cueKnowledge.removeConfirmBody', { title: removeAsk?.title || '', defaultValue: '«{{title}}» 을 Cue 가 더 이상 참고하지 않습니다.' }) as string}
        confirmText={t('cueKnowledge.remove', '삭제') as string}
        cancelText={t('cueKnowledge.cancel', '취소') as string}
        variant="danger"
        onClose={() => setRemoveAsk(null)}
        onConfirm={() => { const a = removeAsk; setRemoveAsk(null); if (a) void remove(a.id); }}
      />
      <ConfirmDialog
        isOpen={!!replyAsk}
        title={t('cueKnowledge.replyConfirmTitle', '고객 답장 방식으로 켤까요?') as string}
        message={t('cueKnowledge.replyConfirmBody', { title: replyAsk?.title || '', defaultValue: '«{{title}}» 은 고객에게 가는 Cue 답(고객 대화방 초안·자동 답장)에 쓰입니다. 말투·형식·순서만 따르고 사실의 근거로는 쓰지 않습니다.' }) as string}
        confirmText={t('cueKnowledge.replyConfirmOk', '고객 답에 쓰기') as string}
        cancelText={t('cueKnowledge.cancel', '취소') as string}
        onClose={() => setReplyAsk(null)}
        onConfirm={() => { const a = replyAsk; setReplyAsk(null); if (a) void decide(a.id, 'active', true); }}
      />
      <MemDivider><MyCueMemory businessId={businessId} /></MemDivider>
    </Wrap>
  );
};

const Wrap = styled.div`margin-top: 8px;`;
const Head = styled.div`display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 12px;`;
const Title = styled.div`font-size: 0.875rem; font-weight: 600; color: #0f172a;`;
const Desc = styled.div`font-size: 0.75rem; color: #64748b; margin-top: 2px; line-height: 1.5;`;
const GroupLabel = styled.div<{ $tone?: 'pending' }>`
  font-size: 0.75rem; font-weight: 700; margin: 14px 0 8px;
  color: ${(p) => (p.$tone === 'pending' ? '#B45309' : '#64748B')};
`;
const CardRow = styled.div<{ $pending?: boolean }>`
  display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;
  padding: 10px 12px; border-radius: 8px; margin-bottom: 8px;
  background: ${(p) => (p.$pending ? '#FFFBEB' : '#F8FAFC')};
  border: 1px solid ${(p) => (p.$pending ? '#FDE68A' : '#E2E8F0')};
`;
const CardBody = styled.div`min-width: 0; flex: 1;`;
const CardTop = styled.div`display: flex; align-items: center; gap: 6px; flex-wrap: wrap;`;
const CardTitle = styled.span`font-size: 0.8125rem; font-weight: 600; color: #0f172a;`;
const KindBadge = styled.span<{ $customer?: boolean }>`
  font-size: 0.625rem; font-weight: 700; padding: 2px 8px; border-radius: 999px;
  background: ${(p) => (p.$customer ? '#FFF1F2' : '#F0FDFA')}; color: ${(p) => (p.$customer ? '#BE123C' : '#0F766E')};
  border: 1px solid ${(p) => (p.$customer ? '#FECDD3' : '#99F6E4')};
`;
const Note = styled.div`font-size: 0.75rem; color: #475569; line-height: 1.5;`;
const AutoBadge = styled.span`font-size: 0.625rem; color: #94A3B8;`;
const CardText = styled.div`font-size: 0.75rem; color: #475569; margin-top: 4px; line-height: 1.5; white-space: pre-wrap;`;
const CardActions = styled.div`display: flex; gap: 6px; flex-shrink: 0;`;
const AddForm = styled.div`
  display: flex; flex-direction: column; gap: 8px; padding: 12px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; margin-bottom: 12px;
`;
const AddInput = styled.input`
  height: 36px; padding: 0 10px; border: 1px solid #E2E8F0; border-radius: 8px; font-size: 0.8125rem;
  &:focus { outline: none; border-color: #14B8A6; }
`;
const AddTextarea = styled.textarea`
  padding: 8px 10px; border: 1px solid #E2E8F0; border-radius: 8px; font-size: 0.8125rem; resize: vertical; font-family: inherit;
  &:focus { outline: none; border-color: #14B8A6; }
`;
const AddActions = styled.div`display: flex; justify-content: flex-end;`;
const ErrMsg = styled.div`font-size: 0.75rem; color: #B91C1C;`;
const Empty = styled.div`font-size: 0.75rem; color: #94A3B8; padding: 10px 0;`;

// ── 내 Cue 기억 — 개인 카드(scope personal). 본인만 보고 고친다(대표도 못 봄). Q helper 에서 이 사람이 물을 때만 Cue 가 쓴다 ──
interface MemoryCard { id: number; title: string; body: string; updated_at?: string }
export const MyCueMemory: React.FC<{ businessId: number }> = ({ businessId }) => {
  const { t } = useTranslation('settings');
  const [rows, setRows] = useState<MemoryCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ id: number | null; title: string; body: string } | null>(null);
  const [delAsk, setDelAsk] = useState<MemoryCard | null>(null);
  const base = `/api/businesses/${businessId}/cue-knowledge/mine`;
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const j = await apiFetch(base).then((r) => r.json());
      if (j.success) setRows(j.data || []);
    } finally { setLoading(false); }
  }, [base]);
  useEffect(() => { load(); }, [load]);
  const save = useCallback(async () => {
    if (!edit || busy) return;
    if (!edit.title.trim() || !edit.body.trim()) { setErr(t('cueKnowledge.addRequired', '제목과 내용을 입력해 주세요') as string); return; }
    setBusy(true); setErr(null);
    try {
      const r = await apiFetch(edit.id ? `${base}/${edit.id}` : base, {
        method: edit.id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: edit.title, body: edit.body }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.success) { setErr(t(ERR_KEYS[j.message] || 'cueKnowledge.err.generic', '처리하지 못했어요. 잠시 후 다시 시도해 주세요.') as string); return; }
      setEdit(null); await load();
    } finally { setBusy(false); }
  }, [edit, busy, base, load, t]);
  const del = useCallback(async (id: number) => {
    setBusy(true);
    try {
      const r = await apiFetch(`${base}/${id}`, { method: 'DELETE' });
      if (r.ok) { setErr(null); await load(); } else setErr(t('cueKnowledge.removeFailed', '삭제하지 못했어요. 잠시 후 다시 시도해 주세요.') as string);
    } finally { setBusy(false); }
  }, [base, load, t]);
  return (
    <div data-testid="cue-my-memory">
      <Head>
        <div>
          <Title>{t('cueKnowledge.mine.title', '내 Cue 기억')}</Title>
          <Desc>{t('cueKnowledge.mine.desc', '내가 Cue 에 물을 때만 Cue 가 참고하는 나의 선호입니다(답 형식·길이·순서 등). 나만 보이고 대표·관리자도 볼 수 없습니다.')}</Desc>
        </div>
        <ActionButton size="sm" tone="secondary" onClick={() => setEdit(edit ? null : { id: null, title: '', body: '' })} data-testid="cue-my-memory-add">
          {t('cueKnowledge.mine.add', '기억 추가')}
        </ActionButton>
      </Head>
      {edit && (
        <AddForm>
          <AddInput value={edit.title} onChange={(e) => setEdit((f) => f && { ...f, title: e.target.value })} placeholder={t('cueKnowledge.mine.titlePh', '예: 보고 형식') as string} />
          {/* draft-exempt: 한두 문장짜리 설정 카드 — 취소하면 버리는 폼(위 지식 추가 폼과 같은 성격) */}
          <AddTextarea rows={3} value={edit.body} onChange={(e) => setEdit((f) => f && { ...f, body: e.target.value })} placeholder={t('cueKnowledge.mine.bodyPh', '예: 요약은 세 줄 글머리표로, 결론을 먼저') as string} />
          {err && <ErrMsg>{err}</ErrMsg>}
          <AddActions>
            <ActionButton size="sm" tone="secondary" disabled={busy} onClick={() => { setEdit(null); setErr(null); }}>{t('cueKnowledge.cancel', '취소')}</ActionButton>
            <ActionButton size="sm" tone="primary" disabled={busy} onClick={save}>{t('cueKnowledge.mine.save', '저장')}</ActionButton>
          </AddActions>
        </AddForm>
      )}
      {!edit && err && <ErrMsg role="alert">{err}</ErrMsg>}
      {loading ? <Empty>{t('cueKnowledge.loading', '불러오는 중…')}</Empty>
        : rows.length === 0 ? <Empty>{t('cueKnowledge.mine.empty', '아직 없습니다. Cue 에 «앞으로는 ~ 해 줘» 라고 말해도 저장할 수 있어요.')}</Empty>
        : rows.map((c) => (
          <CardRow key={c.id}>
            <CardBody>
              <CardTop><CardTitle>{c.title}</CardTitle></CardTop>
              <CardText>{c.body}</CardText>
            </CardBody>
            <CardActions>
              <ActionButton size="sm" tone="secondary" disabled={busy} onClick={() => setEdit({ id: c.id, title: c.title, body: c.body })}>{t('cueKnowledge.mine.edit', '고치기')}</ActionButton>
              <ActionButton size="sm" tone="danger" disabled={busy} onClick={() => setDelAsk(c)}>{t('cueKnowledge.remove', '삭제')}</ActionButton>
            </CardActions>
          </CardRow>
        ))}
      <ConfirmDialog
        isOpen={!!delAsk}
        title={t('cueKnowledge.mine.removeTitle', '이 기억을 지울까요?') as string}
        message={t('cueKnowledge.removeConfirmBody', { title: delAsk?.title || '', defaultValue: '«{{title}}» 을 Cue 가 더 이상 참고하지 않습니다.' }) as string}
        confirmText={t('cueKnowledge.remove', '삭제') as string}
        cancelText={t('cueKnowledge.cancel', '취소') as string}
        variant="danger"
        onClose={() => setDelAsk(null)}
        onConfirm={() => { const a = delAsk; setDelAsk(null); if (a) void del(a.id); }}
      />
    </div>
  );
};
const MemDivider = styled.div`margin-top: 24px; padding-top: 16px; border-top: 1px solid #E2E8F0;`;

export default CueKnowledgeSection;
