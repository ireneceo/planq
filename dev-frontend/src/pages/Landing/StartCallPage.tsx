// 무료 시작 상담 30분 신청 — /start-call · /en/start-call (2026-12-29 · docs/START_CALL_DESIGN.md)
//   칸은 여섯: 이름 / 회사 / 연락처(메일) / 인원 / 자주 놓치는 일 / 편한 시간. 문구는 Irene 확정 원본 — 방에서 새로 짓지 않는다.
//   ★ 시간이 열려 있으면 그 자리에서 잡고(«시간 잡았습니다»), 안 열리면 희망 시간으로 받는다(«신청 받았습니다») — 가르는 것은 서버(services/startCall).
//   ★ 연락처는 메일 주소로 받는다 — 확인 메일과 회의 링크가 그리로 간다.
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import LandingLayout from '../../components/Landing/LandingLayout';
import { PublicLink as Link } from '../../components/Landing/PublicLink';
import { Container, SubHero, Eyebrow, Title, Sub, GroupTitle, SmallCard, SmallName, SmallLead } from '../../components/Landing/landingSections';
import OnboardingCallFields, {
  emptyOnboardingCall, hasValidSlot, type OnboardingCallValue,
} from '../../components/Common/OnboardingCallFields';
import { StartCallBooked, StartCallTrap } from '../../components/Common/StartCallParts';
import { useStartCall, type CallResult } from '../../hooks/useStartCall';
import { track } from '../../services/marketingTags';
import { takeStartCallPrefill, clearStartCallPrefill } from '../../services/onboardingEvents';
import { touchesPayload } from '../../services/firstTouch';
import { mapApiError } from '../../utils/apiError';
import { LT } from '../../components/Landing/landingType';

interface CaseStory { title: string; body: string }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const StartCallPage: React.FC = () => {
  const { t, i18n } = useTranslation('landing');
  const { t: tErr } = useTranslation('errors');
  const { t: tCommon } = useTranslation('common');
  const S = (k: string) => t(`startCall.${k}`) as string;
  const [params] = useSearchParams();
  // 앱 화면의 «같이 해 주세요» 에서 왔으면 이름·회사·메일·적은 한 줄을 미리 채운다(이 탭 안에서만)
  const [prefill] = useState(takeStartCallPrefill);
  // 읽었으면 바로 지운다 — 같은 탭의 다음 사람에게 남지 않게
  useEffect(() => { clearStartCallPrefill(); }, []);
  const [call, setCall] = useState<OnboardingCallValue>(() => ({ ...emptyOnboardingCall(params.get('topic') === 'migration' ? ['migration'] : undefined), focus: prefill.focus || '' }));
  const [name, setName] = useState(prefill.name || '');
  const [company, setCompany] = useState(prefill.company || '');
  const [email, setEmail] = useState(prefill.email || '');
  const [done, setDone] = useState<CallResult | null>(null);
  const { state: slotState, busy: sending, submit: send, trap } = useStartCall({ enabled: !done, value: call, setValue: setCall });
  const [err, setErr] = useState<string | null>(null);
  const doneRef = useRef<HTMLDivElement>(null);

  const takeaways = t('startCall.takeaways', { returnObjects: true }) as unknown;
  // 도입 사례 — 이름·얼굴·숫자를 공개 허락받은 것만 landing.json startCall.cases 에 넣는다. 비어 있는 동안 자리는 보이지 않는다.
  const rawCases = t('startCall.cases', { returnObjects: true }) as unknown;
  const cases = Array.isArray(rawCases) ? (rawCases as CaseStory[]) : [];

  // 폰에서는 폼이 접히며 화면이 줄어든다 — 완료 글을 보이는 자리로 옮긴다
  useEffect(() => { if (done) { doneRef.current?.scrollIntoView({ block: 'center' }); doneRef.current?.focus({ preventScroll: true }); } }, [done]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (!name.trim() || !company.trim() || !email.trim() || !call.team_size || !hasValidSlot(call, slotState.mode)) { setErr(S('errRequired')); return; }
    if (!EMAIL_RE.test(email.trim())) { setErr(S('errEmail')); return; }
    setErr(null);
    try {
      setDone(await send({
        touches: touchesPayload(),
        source: 'start_call',
        from_name: name.trim(),
        from_email: email.trim(),
        from_company: company.trim(),
        locale: i18n.language,
      }));
      track('pq_lead', { lead_type: 'start_call' });   // 이름·메일·적은 글은 보내지 않는다
    } catch (e2) {
      setErr(mapApiError(e2, tErr));
    }
  };

  return (
    <LandingLayout transparentTop={false}>
      <SubHero>
        <Container>
          <Eyebrow>{S('name')}</Eyebrow>
          <Title>{S('title')}</Title>
          <Sub>{S('sub')}</Sub>
        </Container>
      </SubHero>

      <Main>
        <Container>
          <Layout>
            {done ? (
              <Card ref={doneRef} tabIndex={-1} role="status" data-testid="start-call-done">
                <CardTitle>{done.start_at ? tCommon('onboardingCall.booked.title') : S('doneTitle')}</CardTitle>
                <Body>{done.start_at ? <StartCallBooked result={{ ...done, start_at: done.start_at }} /> : S('doneBody')}</Body>
              </Card>
            ) : (
              <Card as="form" onSubmit={submit} noValidate data-testid="start-call-form">
                <Field>
                  <Label htmlFor="start-call-name">{S('fName')}</Label>
                  {/* draft-exempt: 비로그인 짧은 신청 칸 — 한 번에 보내는 제출형 폼 */}
                  <Input id="start-call-name" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
                </Field>
                <Field>
                  <Label htmlFor="start-call-company">{S('fCompany')}</Label>
                  <Input id="start-call-company" type="text" autoComplete="organization" value={company} onChange={(e) => setCompany(e.target.value)} maxLength={100} />
                </Field>
                <Field>
                  <Label htmlFor="start-call-contact">{S('fContact')}</Label>
                  <Input id="start-call-contact" type="email" inputMode="email" autoComplete="email" placeholder={S('fContactHint')} value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} />
                </Field>
                <CallFields><OnboardingCallFields value={call} onChange={setCall} idPrefix="start-call" slotState={slotState} /></CallFields>
                <StartCallTrap store={trap} />
                {err && <Err role="alert" data-testid="start-call-error">{err}</Err>}
                <Submit type="submit" disabled={sending || slotState.mode === 'loading'} data-testid="start-call-submit">{sending ? t('contactPage.form.sending') : (slotState.mode === 'request' ? S('submit') : tCommon('onboardingCall.bookSubmit'))}</Submit>
              </Card>
            )}
            <Side>
              <CardTitle>{S('takeawaysTitle')}</CardTitle>
              <Takeaways>{(Array.isArray(takeaways) ? takeaways as string[] : []).map((x) => <li key={x}>{x}</li>)}</Takeaways>
              <SideLinks>
                <SideLink to="/about">{t('nav.about')} →</SideLink>
                <SideLink to="/security">{t('nav.security')} →</SideLink>
                <SideLink to="/pricing">{t('nav.pricing')} →</SideLink>
              </SideLinks>
            </Side>
          </Layout>
          {cases.length > 0 && (
            <Cases data-testid="start-call-cases">
              <GroupTitle>{S('casesTitle')}</GroupTitle>
              {cases.map((c) => <SmallCard key={c.title}><SmallName>{c.title}</SmallName><SmallLead>{c.body}</SmallLead></SmallCard>)}
            </Cases>
          )}
        </Container>
      </Main>
    </LandingLayout>
  );
};

export default StartCallPage;

const Main = styled.section`padding: 48px 0 112px; background: #FFFFFF; @media (max-width: 640px) { padding: 24px 0 72px; }`;
const Layout = styled.div`
  display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 32px; align-items: start;
  @media (max-width: 900px) { grid-template-columns: minmax(0, 1fr); gap: 20px; }
`;
const Card = styled.div`
  position: relative; display: flex; flex-direction: column; gap: 20px; padding: 32px 28px;
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 16px; outline: none;
  @media (max-width: 640px) { padding: 24px 18px; }
`;
const Side = styled.aside`display: flex; flex-direction: column; gap: 14px; padding: 28px 24px; background: #F0FDFA; border: 1px solid #CCFBF1; border-radius: 16px;`;
const CardTitle = styled.h2`${LT.card} font-weight: 700; color: #0F172A; margin: 0; word-break: keep-all;`;
const Body = styled.p`margin: 0; ${LT.body} line-height: 1.8; color: #334155; word-break: keep-all;`;
const Takeaways = styled.ul`margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 8px; ${LT.body} line-height: 1.6; color: #334155; word-break: keep-all;`;
const SideLinks = styled.div`display: flex; flex-wrap: wrap; gap: 4px 16px; padding-top: 10px; border-top: 1px solid #CCFBF1;`;
const SideLink = styled(Link)`${LT.small} font-weight: 600; line-height: 2; color: #0F766E; text-decoration: none; &:hover { text-decoration: underline; }`;
const Field = styled.div`display: flex; flex-direction: column; gap: 8px;`;
const Label = styled.label`${LT.small} font-weight: 600; color: #475569;`;
const Input = styled.input`
  height: 44px; padding: 0 14px; ${LT.body} color: #0F172A; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.12); }
`;
// 신청 칸은 앱 대시보드와 같은 부품이라 앱 크기다 — 공개 페이지에서는 이 페이지 기준으로 올린다
const CallFields = styled.div`
  display: contents;
  && * { ${LT.small} } && input, && textarea { ${LT.body} }
`;
const Err = styled.div`${LT.small} font-weight: 500; color: #B91C1C;`;
const Submit = styled.button`
  align-self: flex-start; min-height: 48px; padding: 0 32px; border: none; border-radius: 999px; background: #0D9488; color: #FFFFFF;
  ${LT.body} font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { background: #0F766E; } &:disabled { opacity: 0.6; cursor: not-allowed; }
  @media (max-width: 640px) { align-self: stretch; }
`;
const Cases = styled.div`margin-top: 56px; display: flex; flex-direction: column; gap: 16px;`;
