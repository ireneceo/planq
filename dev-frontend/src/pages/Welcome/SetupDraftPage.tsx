// 세팅 초안 첫 접속 /setup — 4장 (2026-12-21 · docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §5-1 · 서버 1/2 a456370f4)
//   [1/4] 질문(인원·업종·세부·일하는 방식·부서) → [2/4] 미리보기(서버 계산 그대로 · 줄 체크·이름 고치기) → [3/4] 업무 메일 연결 → [4/4] 다음 할 일.
//   ★ 계산하지 않는다 — 줄 목록·기본 체크·«이미 있음» 은 서버 preview 가 준 것 그대로. 적용도 서버가 같은 답으로 다시 계산해 그 안의 열쇠만 받는다.
//   ★ 대표만 온다(ModeGate · utils/setupGate). 관리자가 주소로 직접 열면 서버가 권한 줄을 skipped_not_owner 로 남긴다.
//   «시작하기»(/welcome) 와 같은 전체 화면 틀 — 모달 없음. 나가는 길: «나중에» (skipped) · 끝(대시보드).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import StuckHelp from '../../components/Common/StuckHelp';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useAuth } from '../../contexts/AuthContext';
import { isEnterAction } from '../../utils/imeKey';
import {
  getSetupState, previewSetup, applySetup, skipSetup, bandOf, SetupApiError,
  type SetupState, type SetupAnswers, type SetupPlan, type SetupItem, type SetupGroup, type SetupSize, type ApplyResult,
} from './setupDraftApi';
import SetupNextStep from './SetupNextStep';
import SetupMailStep from './SetupMailStep';
import { markSetupDone } from '../../components/Onboarding/SetupDoneBand';
import {
  Page, TopBar, Brand, StepText, TopBtn, Main, Title, Sub, Card, CardTitle, FieldLabel, Chips, Chip, TextInput, Row,
  Actions, PrimaryBtn, SecondaryBtn, ErrText, Hint, Notice, ItemRow, ItemCheck, ItemMain, ItemLabel, NameBtn, Tags, Tag, ItemNote,
} from './setupDraftStyles';

const GROUP_ORDER: SetupGroup[] = ['org', 'roles', 'leave', 'work', 'templates', 'documents', 'page', 'permission'];
const MAX_WORKSTYLES = 3;
const MAX_CUSTOM = 3;
const INDUSTRIES = ['agency', 'design', 'it', 'consulting', 'professional', 'education', 'media', 'commerce', 'manufacturing', 'construction', 'health', 'other'];

/** 미리보기 줄 글자 — 이름 있는 줄(조직·역할·틀)은 그 글자, 아니면 setup:item.<label_key>. 설정 «되돌리기» 줄도 같이 쓴다. */
export function setupItemLabel(it: SetupItem, t: TFunction): string {
  if (it.name) return it.name;
  const p = it.params || {};
  const names = Array.isArray(p.names) ? (p.names as string[]).join(', ') : '';
  if (it.label_key === 'leave_off') return t('setup:item.leave_off', { name: t(`setup:leave.${String(p.code)}`, String(p.code)) });
  return t(`setup:item.${it.label_key}`, { ...p, names, defaultValue: it.key });
}

interface Choice { on: boolean; name?: string }

const SetupDraftPage: React.FC = () => {
  const { t } = useTranslation(['setup', 'welcome']);
  const { user } = useAuth();
  const businessId = Number(user?.business_id) || 0;
  const [state, setState] = useState<SetupState | null>(null);
  const [loadErr, setLoadErr] = useState<'denied' | 'failed' | null>(null);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [answers, setAnswers] = useState<SetupAnswers | null>(null);
  const [industryOpen, setIndustryOpen] = useState(false);
  const [customDraft, setCustomDraft] = useState('');
  const [plan, setPlan] = useState<SetupPlan | null>(null);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [result, setResult] = useState<ApplyResult | null>(null);
  const mainRef = useRef<HTMLElement>(null);

  const load = useCallback(async () => {
    if (!businessId) return;
    setLoadErr(null);
    try {
      const s = await getSetupState(businessId);
      setState(s);
      setIndustryOpen(!(s.defaults.industry && INDUSTRIES.includes(s.defaults.industry)));
      const industry = s.defaults.industry && INDUSTRIES.includes(s.defaults.industry) ? s.defaults.industry : 'other';
      const size = s.defaults.size_guess;
      const def = s.catalog.industry_defaults[industry];
      const band = bandOf(size);
      setAnswers({
        size, industry, sub_industry: def?.sub ? 'other' : null,
        workstyles: (def?.workstyles || []).slice(0, MAX_WORKSTYLES),
        departments: band && def ? def.depts[band].slice() : [],
        custom_names: [],
      });
    } catch (e) {
      setLoadErr(e instanceof SetupApiError && e.status === 403 ? 'denied' : 'failed');
    }
  }, [businessId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { mainRef.current?.scrollIntoView?.({ block: 'start' }); window.scrollTo?.(0, 0); }, [step]);

  // ── 1장: 답 바꾸기 — 업종·크기가 바뀌면 그 업종의 기본 방식·부서로 다시 맞춘다(서버 normalizeAnswers 와 같은 기본값) ──
  const setIndustry = (industry: string) => setAnswers((a) => {
    if (!a || !state) return a;
    const def = state.catalog.industry_defaults[industry];
    const band = bandOf(a.size);
    return { ...a, industry, sub_industry: def?.sub ? 'other' : null, workstyles: (def?.workstyles || []).slice(0, MAX_WORKSTYLES), departments: band && def ? def.depts[band].slice() : [] };
  });
  const setSize = (size: SetupSize) => setAnswers((a) => {
    if (!a || !state) return a;
    const def = state.catalog.industry_defaults[a.industry];
    const band = bandOf(size);
    return { ...a, size, departments: band && def ? def.depts[band].slice() : [], custom_names: band ? a.custom_names : [] };
  });
  const toggleIn = (key: 'workstyles' | 'departments', v: string, max?: number) => setAnswers((a) => {
    if (!a) return a;
    const cur = a[key];
    if (cur.includes(v)) return { ...a, [key]: cur.filter((x) => x !== v) };
    if (max && cur.length >= max) return a;
    return { ...a, [key]: [...cur, v] };
  });
  const addCustom = () => {
    const n = customDraft.trim().replace(/\s+/g, ' ').slice(0, 30);
    if (!n) return;
    setAnswers((a) => (!a || a.custom_names.length >= MAX_CUSTOM || a.custom_names.some((x) => x.toLowerCase() === n.toLowerCase()) ? a : { ...a, custom_names: [...a.custom_names, n] }));
    setCustomDraft('');
  };

  // ── 2장: 미리보기 ──
  const runPreview = async () => {
    if (!answers || busy) return;
    setBusy(true); setErr('');
    try {
      const p = await previewSetup(businessId, answers);
      setPlan(p);
      const c: Record<string, Choice> = {};
      for (const it of p.items) c[it.key] = { on: it.exists ? true : it.default_on };
      setChoices(c);
      setEditing(null);
      setStep(2);
    } catch { setErr(t('loadFailed') as string); }
    finally { setBusy(false); }
  };
  const isOn = (it: SetupItem) => {
    const c = choices[it.key];
    if (!c?.on) return false;
    if (it.parent && choices[it.parent] && !choices[it.parent].on) return false;
    return true;
  };
  const toggleItem = (it: SetupItem) => setChoices((c) => ({ ...c, [it.key]: { ...c[it.key], on: !c[it.key]?.on } }));
  const renameItem = (key: string, name: string) => setChoices((c) => ({ ...c, [key]: { ...c[key], name } }));
  const createCount = useMemo(() => (plan ? plan.items.filter((it) => !it.exists && isOn(it)).length : 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan, choices]);

  // ── 적용 → 3장(메일) ──
  const apply = async () => {
    if (!plan || busy) return;
    setBusy(true); setErr('');
    try {
      const items = plan.items.map((it) => {
        const c = choices[it.key];
        const name = it.editable && c?.name && c.name.trim() && c.name.trim() !== it.name ? c.name.trim() : undefined;
        return { key: it.key, on: isOn(it), ...(name ? { name } : {}) };
      });
      const r = await applySetup(businessId, { answers: plan.answers, bundle_version: plan.bundle_version, items });
      setResult(r);
      setStep(3);
    } catch (e) {
      if (e instanceof SetupApiError && e.message === 'bundle_changed') { setErr(t('preview.bundleChanged') as string); void runPreview(); }
      else if (e instanceof SetupApiError && e.message === 'role_limit') setErr(t('preview.roleLimit') as string);
      else setErr(t('preview.failed') as string);
    } finally { setBusy(false); }
  };

  const later = async () => {
    if (busy) return;
    setBusy(true);
    try { if (state?.prompt === 'pending') await skipSetup(businessId); } catch { /* 나중에 — 못 남겨도 대시보드로(다음 접속 때 다시 뜬다) */ }
    window.location.assign('/dashboard');
  };
  // 끝 — 대시보드에 «준비 끝 — 만든 것 N개» 띠를 한 번 띄운다
  const finish = () => { if (result) markSetupDone(businessId, result.applied_count); window.location.assign('/dashboard'); };

  const groups = useMemo(() => {
    if (!plan) return [];
    return GROUP_ORDER.map((g) => ({ g, items: plan.items.filter((it) => it.group === g) })).filter((x) => x.items.length);
  }, [plan]);
  const createdRoles = useMemo(() => (plan && result
    ? plan.items.filter((it) => it.kind === 'member_role' && result.items.some((r) => r.key === it.key && ['created', 'skipped_exists'].includes(r.outcome)))
      .map((it) => choices[it.key]?.name?.trim() || it.name || '').filter(Boolean)
    : []), [plan, result, choices]);

  // ── 그리기 ──
  const top = (
    <TopBar>
      <Brand>Plan<span>Q</span></Brand>
      <Row>
        {state && <StepText data-testid="setup-step">{t('step', { n: step })}</StepText>}
        {step < 3 && state && <TopBtn type="button" onClick={() => { void later(); }} disabled={busy} data-testid="setup-later">{t('later')}</TopBtn>}
      </Row>
    </TopBar>
  );

  if (loadErr || !state || !answers) {
    return (
      <Page data-testid="setup-page">
        {top}
        <Main>
          {!loadErr && <Hint>{t('loading')}</Hint>}
          {loadErr && (
            <Card>
              <ErrText role="alert">{loadErr === 'denied' ? t('notAllowed') : t('loadFailed')}</ErrText>
              <Actions>
                {loadErr === 'failed' && <SecondaryBtn type="button" onClick={() => { void load(); }}>{t('retry')}</SecondaryBtn>}
                <PrimaryBtn type="button" onClick={finish}>{t('goDashboard')}</PrimaryBtn>
              </Actions>
            </Card>
          )}
        </Main>
      </Page>
    );
  }

  const band = bandOf(answers.size);
  const def = state.catalog.industry_defaults[answers.industry];

  return (
    <Page data-testid="setup-page">
      {top}
      <Main ref={mainRef}>
        {step === 1 && (
          <>
            <Title>{t('q.title')}</Title>
            <Sub>{t('q.sub')}</Sub>
            <Card>
              <FieldLabel>{t('q.size')}</FieldLabel>
              <Chips role="radiogroup" aria-label={t('q.size') as string}>
                {state.catalog.sizes.map((s) => (
                  <Chip key={s} type="button" role="radio" aria-checked={answers.size === s} $on={answers.size === s} onClick={() => setSize(s)} data-testid={`setup-size-${s}`}>{t(`size.${s}`)}</Chip>
                ))}
              </Chips>
            </Card>
            <Card>
              <FieldLabel>{t('q.industry')}</FieldLabel>
              {/* 만들 때 이미 고른 업종 — 다시 묻지 않고 한 줄로만 보인다(두 번 묻던 것, 2026-12-29) */}
              {!industryOpen && <Chips>
                <Chip type="button" $on onClick={() => setIndustryOpen(true)} data-testid="setup-industry-known">{t(`welcome:industries.${answers.industry}`)} · {t('q.change')}</Chip>
              </Chips>}
              {industryOpen && (
              <Chips role="radiogroup" aria-label={t('q.industry') as string}>
                {INDUSTRIES.map((k) => (
                  <Chip key={k} type="button" role="radio" aria-checked={answers.industry === k} $on={answers.industry === k} onClick={() => setIndustry(k)} data-testid={`setup-industry-${k}`}>{t(`welcome:industries.${k}`)}</Chip>
                ))}
              </Chips>
              )}
              {def?.sub && (
                <>
                  <FieldLabel>{t('q.sub_industry')}</FieldLabel>
                  <Chips role="radiogroup" aria-label={t('q.sub_industry') as string}>
                    {state.catalog.subs.map((k) => (
                      <Chip key={k} type="button" role="radio" aria-checked={answers.sub_industry === k} $on={answers.sub_industry === k}
                        onClick={() => setAnswers((a) => (a ? { ...a, sub_industry: k } : a))} data-testid={`setup-sub-${k}`}>{t(`sub.${k}`)}</Chip>
                    ))}
                  </Chips>
                </>
              )}
            </Card>
            <Card>
              <FieldLabel>{t('q.workstyles')}</FieldLabel>
              <Chips>
                {state.catalog.workstyles.map((k) => {
                  const on = answers.workstyles.includes(k);
                  return (
                    <Chip key={k} type="button" aria-pressed={on} $on={on} disabled={!on && answers.workstyles.length >= MAX_WORKSTYLES}
                      onClick={() => toggleIn('workstyles', k, MAX_WORKSTYLES)} data-testid={`setup-ws-${k}`}>{t(`workstyle.${k}`)}</Chip>
                  );
                })}
              </Chips>
            </Card>
            {band && (
              <Card>
                <FieldLabel>{t(`q.departments_${band}`)}</FieldLabel>
                <Chips>
                  {state.catalog.departments.map((k) => {
                    const on = answers.departments.includes(k);
                    return <Chip key={k} type="button" aria-pressed={on} $on={on} onClick={() => toggleIn('departments', k)} data-testid={`setup-dept-${k}`}>{t(`dept.${k}`)}</Chip>;
                  })}
                  {answers.custom_names.map((n) => (
                    <Chip key={`c-${n}`} type="button" aria-pressed $on onClick={() => setAnswers((a) => (a ? { ...a, custom_names: a.custom_names.filter((x) => x !== n) } : a))}>{n} ×</Chip>
                  ))}
                </Chips>
                {answers.custom_names.length < MAX_CUSTOM && (
                  <Row>
                    <TextInput value={customDraft} maxLength={30} placeholder={t('q.customPlaceholder') as string} aria-label={t('q.custom') as string}
                      onChange={(e) => setCustomDraft(e.target.value)}
                      onKeyDown={(e) => { if (isEnterAction(e)) { e.preventDefault(); addCustom(); } }}
                      data-testid="setup-custom-input" />
                    <SecondaryBtn type="button" onClick={addCustom} disabled={!customDraft.trim()}>{t('q.customAdd')}</SecondaryBtn>
                  </Row>
                )}
              </Card>
            )}
            {err && <ErrText role="alert">{err}</ErrText>}
            <Actions>
              <PrimaryBtn type="button" onClick={() => { void runPreview(); }} disabled={busy} data-testid="setup-to-preview">{t('q.toPreview')}</PrimaryBtn>
            </Actions>
          </>
        )}

        {step === 2 && plan && (
          <>
            <Title>{t('preview.title')}</Title>
            <Sub>{t('preview.sub')}</Sub>
            {plan.notes.map((n) => <Notice key={n}>{t(`note.${n}`, n)}</Notice>)}
            {!plan.items.length && <Notice data-testid="setup-preview-empty">{t('preview.empty')}</Notice>}
            {groups.map(({ g, items }) => (
              <Card key={g} data-testid={`setup-group-${g}`}>
                <CardTitle>{t(`group.${g}`)}</CardTitle>
                {items.map((it) => {
                  const on = isOn(it);
                  const parentOff = !!(it.parent && choices[it.parent] && !choices[it.parent].on);
                  const ownerBlocked = !!it.owner_only && !plan.is_owner;
                  const label = setupItemLabel(it, t);
                  const shown = choices[it.key]?.name ?? it.name ?? '';
                  const id = `setup-item-${it.key}`;
                  const members = Number(it.params?.members ?? 0);
                  return (
                    <ItemRow key={it.key} $dim={!on || it.exists || ownerBlocked} data-testid="setup-item" data-key={it.key}>
                      <ItemCheck id={id} type="checkbox" checked={on} disabled={it.exists || parentOff || ownerBlocked}
                        onChange={() => toggleItem(it)} aria-label={label} />
                      <ItemMain $indent={!!it.parent}>
                        {it.editable && !it.exists && editing === it.key ? (
                          <TextInput autoFocus value={shown} maxLength={it.kind === 'member_role' ? 30 : 100} aria-label={t('preview.rename') as string}
                            onChange={(e) => renameItem(it.key, e.target.value)}
                            onBlur={() => setEditing(null)}
                            onKeyDown={(e) => { if (isEnterAction(e) || e.key === 'Escape') { e.preventDefault(); setEditing(null); } }} />
                        ) : it.editable && !it.exists && on ? (
                          <NameBtn type="button" title={t('preview.editHint') as string} onClick={() => setEditing(it.key)}>{shown || label}</NameBtn>
                        ) : (
                          <ItemLabel htmlFor={id}>{it.editable ? (shown || label) : label}</ItemLabel>
                        )}
                        {it.label_key === 'perm_qbill_none' && on && (
                          <ItemNote>{members > 0 ? t('item.perm_qbill_none_note', { count: members }) : t('item.perm_qbill_none_note_zero')}</ItemNote>
                        )}
                        {(it.exists || ownerBlocked || (!on && !parentOff) || it.group === 'page') && (
                          <Tags>
                            {it.exists && <Tag>{t('preview.exists')}</Tag>}
                            {ownerBlocked && <Tag $tone="amber">{t('preview.ownerOnly')}</Tag>}
                            {!it.exists && !on && <Tag>{t('preview.off')}</Tag>}
                            {it.group === 'page' && <Tag>{t('preview.private')}</Tag>}
                          </Tags>
                        )}
                      </ItemMain>
                    </ItemRow>
                  );
                })}
              </Card>
            ))}
            {err && <ErrText role="alert">{err}</ErrText>}
            <Actions>
              <SecondaryBtn type="button" onClick={() => { setErr(''); setStep(1); }} disabled={busy}>{t('back')}</SecondaryBtn>
              {plan.items.length > 0
                ? <PrimaryBtn type="button" onClick={() => { void apply(); }} disabled={busy} data-testid="setup-apply">{busy ? t('preview.applying') : t('preview.apply', { n: createCount })}</PrimaryBtn>
                : <PrimaryBtn type="button" onClick={() => { void apply(); }} disabled={busy} data-testid="setup-apply">{t('next')}</PrimaryBtn>}
            </Actions>
          </>
        )}

        {step === 3 && result && (
          <>
            {result.applied_count > 0 && (
              <Notice data-testid="setup-done-title"><strong>{t('done.title', { n: result.applied_count })}</strong><br />{t('done.sub')}</Notice>
            )}
            <SetupMailStep businessId={businessId} onNext={() => setStep(4)} />
          </>
        )}

        {step === 4 && (
          <SetupNextStep businessId={businessId} size={answers.size} suggestedRoles={createdRoles} onFinish={finish} />
        )}
        {!!user?.first_request && <StuckHelp screen="setup" businessId={businessId} />}
      </Main>
    </Page>
  );
};

export default SetupDraftPage;
