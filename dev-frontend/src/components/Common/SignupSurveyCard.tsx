// 가입 설문 카드 + 설문 창 (2026-12-15 Irene «어디서 알고 왔는지·지금 문제·필요한 것 묻고 답하면 첫 결제 20% 할인» → «권고대로»
//   · 설계 docs/marketing/SIGNUP_SURVEY_OFFER_DESIGN.md §9 Fable 판정).
//
// ★ 보일지는 서버가 정한다 — GET /api/plan/:biz/signup-survey `can_answer`(대표 ∧ 안 답함 ∧ 면제 아님 ∧ 첫 플랜 결제 전).
//   화면은 역할·결제 이력을 스스로 세지 않는다. 답하면 서버가 첫 결제 할인 기한을 연다(금액은 청구서가 계산).
// ★ 워크스페이스를 막 만든 직후 한 번 저절로 열린다(WelcomePage 가 남긴 표지) — 닫아도 되고, 카드는 체험이 끝날 때까지 남는다.
// ★ 앱(네이티브) 안에서는 할인 이야기를 싣지 않는다(앱 심사 3.1 — 결제 유도로 읽힌다). 설문만 묻는다.
// ★ «화상 안내 원해요» 를 고르면 기존 화상 안내 신청 창을 연다(OnboardingCallCard 가 같은 신호를 듣는다) — 새로 그리지 않는다.
import { staffFetch } from '../../services/staffFetch';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { needsSetup } from '../../utils/setupGate';
import { canPurchaseInApp } from '../../utils/purchase';
import { mapApiError } from '../../utils/apiError';
import CreateDrawer from './CreateDrawer';
import { useAccountDismiss } from '../../hooks/useAccountDismiss';

export const SURVEY_AUTO_OPEN_KEY = 'planq:signup-survey-open';
export const OPEN_ONBOARDING_CALL_EVENT = 'planq:open-onboarding-call';

const SOURCES = ['naver', 'google', 'ai', 'referral_person', 'client_invite', 'social', 'community', 'app_store', 'dont_remember', 'other'] as const;
const SEARCH_SOURCES = ['naver', 'google', 'ai'];
const PAINS = ['requests_scattered', 'who_does_what', 'missed_deadlines', 'quote_contract_billing', 'meeting_notes', 'finding_files', 'team_allocation', 'other'] as const;
const TOOLS = ['kakao', 'spreadsheet', 'notion', 'slack_jandi', 'trello_asana', 'email_only', 'nothing', 'other'] as const;
const HELPS = ['self', 'later', 'call'] as const;
const MAX_PAINS = 2;

interface SurveyStatus {
  answered: boolean;
  can_answer: boolean;
  ask_help: boolean;
  policy: { pct: number; valid_days: number };
  offer: { pct: number; expires_at: string; days_left: number } | null;
}

function takeAutoOpen(): boolean {
  try {
    if (sessionStorage.getItem(SURVEY_AUTO_OPEN_KEY) !== '1') return false;
    sessionStorage.removeItem(SURVEY_AUTO_OPEN_KEY);
    return true;
  } catch { return false; }
}

// variant 'plan' = 요금제 화면 — 답한 뒤에도 쓸 수 있는 할인(퍼센트·남은 날·조건)을 같은 자리에서 보인다.
const SignupSurveyCard: React.FC<{ businessId: number | null | undefined; variant?: 'dashboard' | 'plan' }> = ({ businessId, variant = 'dashboard' }) => {
  const { t } = useTranslation('common');
  const { t: tErr } = useTranslation('errors');
  const [status, setStatus] = useState<SurveyStatus | null>(null);
  // 닫기는 계정 단위(서버) — 14일 뒤 한 번 더, 두 번 닫으면 끝(2026-12-17 docs/NOTICE_FATIGUE_DESIGN.md §2.4 · 옛: 세션마다 다시).
  //   요금제 화면(variant 'plan')은 «다시 여는 길» 이라 닫은 기록을 보지 않는다 — 거기서 닫아도 그 화면에서만 접힌다.
  const acct = useAccountDismiss('signup_survey', businessId);
  const [localClosed, setLocalClosed] = useState(false);
  const dismissed = variant === 'plan' ? localClosed : (!acct.loaded || acct.hidden || localClosed);
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState('');
  const [sourceOther, setSourceOther] = useState('');
  const [searchText, setSearchText] = useState('');
  const [pains, setPains] = useState<string[]>([]);
  const [painOther, setPainOther] = useState('');
  const [tools, setTools] = useState<string[]>([]);
  const [help, setHelp] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [thanks, setThanks] = useState<SurveyStatus['offer'] | 'none' | null>(null);
  const showOffer = canPurchaseInApp();
  const viaRef = useRef<'welcome' | 'dashboard'>('dashboard');   // 막 만든 직후 저절로 열린 것 = welcome

  const load = useCallback(async () => {
    if (!businessId) return;
    try {
      const r = await staffFetch(businessId, `/api/plan/${businessId}/signup-survey`);
      if (!r.ok) { setStatus(null); return; }   // 팀원(403) — 보이지 않는 것이 정답
      const j = await r.json();
      if (j?.success) setStatus(j.data);
    } catch { /* 카드 하나 — 못 읽으면 안 보인다 */ }
  }, [businessId]);

  useEffect(() => { void load(); }, [load]);
  // 세팅 초안(/setup)이 남은 동안은 저절로 열지 않는다 — 열쇠도 쓰지 않고 남겨 둬 세팅을 마치고 온 대시보드에서 연다(설계 §5-1)
  const { user } = useAuth();
  const setupPending = needsSetup(user);
  useEffect(() => {
    if (status?.can_answer && !setupPending && takeAutoOpen()) { viaRef.current = 'welcome'; setOpen(true); }
  }, [status?.can_answer, setupPending]);

  const togglePain = (k: string) => setPains((p) => p.includes(k) ? p.filter((x) => x !== k) : (p.length >= MAX_PAINS ? p : [...p, k]));
  const toggleTool = (k: string) => setTools((p) => p.includes(k) ? p.filter((x) => x !== k) : [...p, k]);
  const canSubmit = !!source && pains.length > 0;

  const submit = async () => {
    if (!businessId || submitting || !canSubmit) return;
    setSubmitting(true); setErr(null);
    try {
      const r = await apiFetch(`/api/plan/${businessId}/signup-survey`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source,
          source_other: source === 'other' ? sourceOther.trim() || undefined : undefined,
          search_text: SEARCH_SOURCES.includes(source) ? searchText.trim() || undefined : undefined,
          pains,
          pain_other: pains.includes('other') ? painOther.trim() || undefined : undefined,
          tools,
          help: status?.ask_help ? help || undefined : undefined,
          via: viaRef.current,
        }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) throw new Error(j?.message || `HTTP ${r.status}`);
      setOpen(false);
      setStatus(j.data);
      setThanks(j.data?.offer || 'none');
      if (status?.ask_help && help === 'call') window.dispatchEvent(new CustomEvent(OPEN_ONBOARDING_CALL_EVENT));
    } catch (e) {
      setErr(mapApiError(e, tErr));
    } finally {
      setSubmitting(false);
    }
  };

  if (thanks) {
    return (
      <Card data-testid="signup-survey-thanks" role="complementary">
        <Texts>
          <Title>{t('signupSurvey.thanksTitle', '답해 주셔서 고마워요')}</Title>
          <Desc>{thanks !== 'none' && showOffer
            ? t('signupSurvey.thanksOffer', { pct: thanks.pct, days: thanks.days_left, defaultValue: '첫 결제 때 {{pct}}% 할인이 저절로 들어가요 ({{days}}일 안에 결제하면). 요금제 화면에서 확인할 수 있어요.' })
            : t('signupSurvey.thanksPlain', '알려 주신 것을 보고 더 쓸모 있게 만들게요.')}</Desc>
        </Texts>
        <Actions>
          <CloseBtn type="button" aria-label={t('signupSurvey.dismiss', '닫기') as string}
            title={t('signupSurvey.dismiss', '닫기') as string} onClick={() => setThanks(null)}>×</CloseBtn>
        </Actions>
      </Card>
    );
  }

  if (status && !status.can_answer && status.offer && variant === 'plan' && showOffer) {
    return (
      <Card data-testid="signup-survey-offer" role="complementary">
        <Texts>
          <Title>{t('signupSurvey.offerTitle', { pct: status.offer.pct, defaultValue: '첫 결제 {{pct}}% 할인 받을 수 있어요' })}</Title>
          <Desc>{t('signupSurvey.offerDesc', {
            pct: status.offer.pct, days: status.offer.days_left, date: status.offer.expires_at.slice(0, 10),
            defaultValue: '시작 설문에 답해 주셔서 첫 플랜 결제의 1개월분을 {{pct}}% 할인해 드려요. {{date}}까지({{days}}일 남음) 결제 청구서를 만들면 저절로 들어가요. 연간 결제도 1개월분만 할인되고, 추천 할인을 받는 중이면 추천 할인만 들어가요.',
          })}</Desc>
        </Texts>
      </Card>
    );
  }
  if (!status || !status.can_answer) return null;
  const pct = status.policy?.pct || 20;

  return (
    <>
      {!dismissed && (
        <Card data-testid="signup-survey-card" role="complementary">
          <Texts>
            <Title>{t('signupSurvey.cardTitle', 'PlanQ 를 어떻게 알게 되셨나요?')}</Title>
            <Desc>{showOffer
              ? t('signupSurvey.cardDescOffer', { pct, defaultValue: '1분이면 끝나는 질문 4개예요. 답해 주시면 첫 결제를 {{pct}}% 할인해 드려요.' })
              : t('signupSurvey.cardDesc', '1분이면 끝나는 질문 4개예요. 지금 일에서 무엇이 가장 불편한지 알려 주세요.')}</Desc>
          </Texts>
          <Actions>
            <OpenBtn type="button" data-testid="signup-survey-open" onClick={() => { viaRef.current = 'dashboard'; setErr(null); setOpen(true); }}>
              {t('signupSurvey.cta', '답하기')}
            </OpenBtn>
            <CloseBtn type="button" aria-label={t('signupSurvey.dismiss', '닫기') as string}
              title={t('signupSurvey.dismiss', '닫기') as string}
              onClick={() => { if (variant !== 'plan') acct.dismiss(); setLocalClosed(true); }}>×</CloseBtn>
          </Actions>
        </Card>
      )}
      {/* autosave-exempt: 제출형 설문 — 한 번에 보내는 답이라 칸마다 저장하지 않는다 */}
      <CreateDrawer open={open} onClose={() => setOpen(false)}
        title={t('signupSurvey.drawerTitle', '시작 설문')}
        onSubmit={submit} submitting={submitting} submitDisabled={!canSubmit}
        submitLabel={t('signupSurvey.submit', '보내기')} submitTestId="signup-survey-submit">
        <Form>
          <Lead>{showOffer
            ? t('signupSurvey.leadOffer', { pct, days: status.policy?.valid_days || 90, defaultValue: '답해 주시면 첫 결제(1개월분)를 {{pct}}% 할인해 드려요. 답한 날부터 {{days}}일 안에 결제하면 저절로 들어가요. 건너뛰어도 괜찮아요.' })
            : t('signupSurvey.lead', '지금 일하는 방식을 알려 주시면 더 맞는 안내를 드릴게요. 건너뛰어도 괜찮아요.')}</Lead>

          <Field>
            <Label id="ss-source">{t('signupSurvey.q.source', '1. PlanQ 를 어떻게 알게 되셨나요?')}</Label>
            <Chips role="radiogroup" aria-labelledby="ss-source">
              {SOURCES.map((k) => (
                <Chip key={k} type="button" role="radio" aria-checked={source === k} $active={source === k}
                  data-testid={`signup-survey-source-${k}`} onClick={() => setSource(k)}>
                  {t(`signupSurvey.source.${k}`, k)}
                </Chip>
              ))}
            </Chips>
            {SEARCH_SOURCES.includes(source) && (
              <Input maxLength={120} value={searchText} onChange={(e) => setSearchText(e.target.value)}
                aria-label={t('signupSurvey.searchText', '어떤 말로 찾으셨나요? (선택)') as string}
                placeholder={t('signupSurvey.searchText', '어떤 말로 찾으셨나요? (선택)') as string} />
            )}
            {source === 'other' && (
              <Input maxLength={80} value={sourceOther} onChange={(e) => setSourceOther(e.target.value)}
                aria-label={t('signupSurvey.otherText', '알려 주세요 (선택)') as string}
                placeholder={t('signupSurvey.otherText', '알려 주세요 (선택)') as string} />
            )}
          </Field>

          <Field>
            <Label id="ss-pains">{t('signupSurvey.q.pains', '2. 지금 일에서 가장 불편한 것은? (최대 2개)')}</Label>
            <Chips role="group" aria-labelledby="ss-pains">
              {PAINS.map((k) => (
                <Chip key={k} type="button" role="checkbox" aria-checked={pains.includes(k)} $active={pains.includes(k)}
                  disabled={!pains.includes(k) && pains.length >= MAX_PAINS}
                  data-testid={`signup-survey-pain-${k}`} onClick={() => togglePain(k)}>
                  {t(`signupSurvey.pain.${k}`, k)}
                </Chip>
              ))}
            </Chips>
            {pains.includes('other') && (
              <Input maxLength={80} value={painOther} onChange={(e) => setPainOther(e.target.value)}
                aria-label={t('signupSurvey.otherText', '알려 주세요 (선택)') as string}
                placeholder={t('signupSurvey.otherText', '알려 주세요 (선택)') as string} />
            )}
          </Field>

          <Field>
            <Label id="ss-tools">{t('signupSurvey.q.tools', '3. 지금은 무엇으로 일을 나누고 있나요? (선택 · 여러 개)')}</Label>
            <Chips role="group" aria-labelledby="ss-tools">
              {TOOLS.map((k) => (
                <Chip key={k} type="button" role="checkbox" aria-checked={tools.includes(k)} $active={tools.includes(k)}
                  data-testid={`signup-survey-tool-${k}`} onClick={() => toggleTool(k)}>
                  {t(`signupSurvey.tool.${k}`, k)}
                </Chip>
              ))}
            </Chips>
          </Field>

          {status.ask_help && (
            <Field>
              <Label id="ss-help">{t('signupSurvey.q.help', '4. 팀에 맞게 쓰는 법, 어떻게 안내받고 싶으세요? (선택)')}</Label>
              <Chips role="radiogroup" aria-labelledby="ss-help">
                {HELPS.map((k) => (
                  <Chip key={k} type="button" role="radio" aria-checked={help === k} $active={help === k}
                    data-testid={`signup-survey-help-${k}`} onClick={() => setHelp(help === k ? '' : k)}>
                    {t(`signupSurvey.help.${k}`, k)}
                  </Chip>
                ))}
              </Chips>
            </Field>
          )}
          {!canSubmit && <Hint>{t('signupSurvey.needed', '1번과 2번을 골라 주시면 보낼 수 있어요.')}</Hint>}
          {err && <Err role="alert">{err}</Err>}
        </Form>
      </CreateDrawer>
    </>
  );
};

export default SignupSurveyCard;

const Card = styled.div`
  display: flex; align-items: center; gap: 16px;
  padding: 14px 18px; margin-bottom: 16px;
  background: #FFFFFF; border: 1px solid #99F6E4; border-radius: 10px;
  @media (max-width: 640px) { flex-direction: column; align-items: flex-start; }
`;
const Texts = styled.div`flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px;`;
const Title = styled.div`font-size: 0.875rem; font-weight: 700; color: #0F172A;`;
const Desc = styled.div`font-size: 0.8125rem; color: #475569; line-height: 1.5;`;
const Actions = styled.div`display: flex; align-items: center; gap: 8px; flex-shrink: 0;`;
const OpenBtn = styled.button`
  height: 36px; padding: 0 16px; border-radius: 8px;
  background: #14B8A6; color: #FFFFFF; border: none;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover { background: #0D9488; }
  @media (max-width: 640px) { height: 40px; }
`;
const CloseBtn = styled.button`
  width: 36px; height: 36px; border-radius: 8px;
  background: none; border: none; color: #94A3B8; font-size: 1.125rem; cursor: pointer;
  &:hover { color: #475569; background: #F1F5F9; }
  @media (max-width: 640px) { width: 40px; height: 40px; }
`;
const Form = styled.div`display: flex; flex-direction: column; gap: 20px;`;
const Lead = styled.p`margin: 0; font-size: 0.8125rem; color: #475569; line-height: 1.6;`;
const Field = styled.div`display: flex; flex-direction: column; gap: 8px;`;
const Label = styled.div`font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
const Hint = styled.div`font-size: 0.75rem; color: #94A3B8;`;
const Chips = styled.div`display: flex; flex-wrap: wrap; gap: 6px;`;
const Chip = styled.button<{ $active: boolean }>`
  height: 36px; padding: 0 14px;
  background: ${p => p.$active ? '#F0FDFA' : '#FFFFFF'};
  color: ${p => p.$active ? '#0D9488' : '#475569'};
  border: 1px solid ${p => p.$active ? '#14B8A6' : '#E2E8F0'};
  border-radius: 999px;
  font-size: 0.8125rem; font-weight: ${p => p.$active ? 600 : 500};
  cursor: pointer;
  &:hover:not(:disabled) { border-color: ${p => p.$active ? '#14B8A6' : '#CBD5E1'}; }
  &:disabled { opacity: 0.45; cursor: not-allowed; }
  @media (max-width: 640px) { height: 40px; }
`;
const Input = styled.input`
  height: 40px; padding: 0 12px;
  font-size: 0.875rem; color: #0F172A; background: #FFFFFF;
  border: 1px solid #E2E8F0; border-radius: 8px;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.12); }
  @media (max-width: 640px) { font-size: 1rem; }
`;
const Err = styled.div`font-size: 0.8125rem; color: #B91C1C;`;
