// 연결된 AI 앱 (#439) — ChatGPT·Claude 등에 내가 이 워크스페이스로 준 연결을 보고 끊는다.
//
//   연결은 사람 × 기본 워크스페이스(+ 함께 허용한 워크스페이스) 다(docs/AI_AGENT_MULTI_WORKSPACE_DESIGN.md). 목록은 지금 워크스페이스에
//   닿는 연결 — 기본이든 함께 허용이든. 여러 곳에 닿으면 그 이름들을 적고, 해제는 연결 전체를 끊는다고 확인창이 말한다.
//   연결하는 문은 AI 앱 쪽에 있다(ChatGPT 커스텀 커넥터에 아래 주소를 넣으면 PlanQ 동의 화면이 뜬다).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useCueAgentEnabled } from '../../hooks/useCueAgentEnabled';
import { CueProfileLine } from '../../components/CueAgent/lazy';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { Section, SectionTitle, SectionSub, Empty, ConnList, ConnRow, ConnInfo, ConnTitle, ConnSub, ConnMeta, ConnActions, DangerBtn } from './integrationStyles';
import { HowTo, Steps, OpenRow, OpenLink, StepHint } from '../../components/Common/setupSteps';
import AiAppPermissionsPanel, { type PermGrant } from './AiAppPermissionsPanel';

interface Grant extends PermGrant {
  id: number;
  /** Cue 에이전트(내 PC) 연결 — 서버가 켜졌을 때만 온다 */
  cue_agent?: boolean;
  provider: string | null;
  client_name: string | null;
  // access·mail·mail_drafts·mail_send·chat_customer·default_mail 은 PermGrant(권한 바꾸기 칸)와 같은 모양
  connected: boolean;
  created_at: string;
  last_used_at: string | null;
  outdated?: boolean;
  new_scopes?: string[];   // 다시 연결하면 생기는 것 — 서버 grants.missingBundleScopes 한 곳(이름은 aiApps.ability.<scope 의 : → _>)
  is_default_here?: boolean;
}

// «기본 A · 함께 B, C» — 여러 곳에 닿는 연결만 쓴다(하나면 지금 워크스페이스라 적을 필요가 없다)
const wsList = (g: Grant | null) => (g?.workspaces || []).map((w) => w.name || `#${w.business_id}`).join(', ');

const PROVIDER_LABEL: Record<string, string> = { openai: 'ChatGPT', anthropic: 'Claude', local: 'Local app' };

// AI 앱 쪽 «연결 추가» 화면 — 사용자가 메뉴를 찾아 헤매지 않게 바로 연다(2026-10-04, Irene: "링크까지 손쉽게 제대로 안내했어?").
//   ★ 메뉴 위치는 그쪽이 자주 바꾼다(2026-07 ChatGPT Connectors→Plugins 개명으로 우리 안내가 한 번 틀렸다).
//     주소가 바뀌면 여기와 도움말 «connect-chatgpt-claude» 를 같이 고친다.
const OPEN_URLS = {
  chatgpt: 'https://chatgpt.com/plugins',
  claude: 'https://claude.ai/customize/connectors',
};

const ConnectedAiAppsSection: React.FC<{ businessId: number }> = ({ businessId }) => {
  const { t } = useTranslation('profile');
  const cueOn = useCueAgentEnabled();
  const { formatDateTime } = useTimeFormat();
  const [items, setItems] = useState<Grant[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [target, setTarget] = useState<Grant | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  // 권한 바꾸기 칸(연결 하나만 연다) · 저장 직후 «새 대화에서 다시 요청» 안내를 띄울 연결 (2026-12-14 · Fable FIX)
  const [permOpen, setPermOpen] = useState<number | null>(null);
  const [savedId, setSavedId] = useState<number | null>(null);
  const [addingId, setAddingId] = useState<number | null>(null);
  // 나중에 생긴 기능 켜기 — 다시 연결하지 않고 PlanQ 에서 한 번(서버가 자기 묶음 안에서 빠진 것만 더한다)
  const addNewAbilities = async (id: number) => {
    setAddingId(id);
    try {
      const r = await apiFetch(`/api/agent/grants/${id}/permissions`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ add_new_abilities: true }),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.message);
      setSavedId(id);
      await load();
    } catch { setFailed(true); }
    finally { setAddingId(null); }
  };
  const connectorUrl = `${window.location.origin}/agent/mcp`;
  // 시작 안내의 «AI 앱 연결» 에서 오면(?focus=ai) 이 칸으로 내려 준다
  const rootRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    try {
      if (new URLSearchParams(window.location.search).get('focus') === 'ai') {
        window.setTimeout(() => rootRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 300);
      }
    } catch { /* noop */ }
  }, []);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/agent/grants?business_id=${businessId}`);
      const j = await r.json();
      if (!j.success) throw new Error(j.message);
      setItems(j.data as Grant[]);
      setFailed(false);
    } catch { setFailed(true); setItems([]); }
  }, [businessId]);
  useEffect(() => { load(); }, [load]);

  const revoke = async () => {
    if (!target) return;
    setBusy(true);
    try {
      const r = await apiFetch(`/api/agent/grants/${target.id}`, { method: 'DELETE' });
      const j = await r.json();
      if (!j.success) throw new Error(j.message);
      setTarget(null);
      await load();
    } catch { setFailed(true); }
    finally { setBusy(false); }
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(connectorUrl); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* 복사 불가 환경 — 주소는 화면에 보인다 */ }
  };
  // 매일 «확인 필요» 문구(2026-12-11 · Fable decision B) — AI 앱 예약 기능에 붙여 넣을 글. 서버 도구 get_attention_items 와 짝.
  const [briefCopied, setBriefCopied] = useState(false);
  const copyBrief = async () => {
    try { await navigator.clipboard.writeText(t('aiApps.briefPrompt')); setBriefCopied(true); setTimeout(() => setBriefCopied(false), 2000); } catch { /* 문구는 화면에 보인다 */ }
  };

  return (
    <Section data-testid="connected-ai-apps" id="ai" ref={rootRef as React.RefObject<HTMLDivElement>}>
      <SectionTitle>{t('aiApps.title')}</SectionTitle>
      <SectionSub>{t('aiApps.sub')}</SectionSub>
      <HowTo>
        <Steps>
          <li>
            <span>{t('aiApps.step1')}</span>
            <UrlRow>
              <Url>{connectorUrl}</Url>
              <CopyBtn type="button" data-testid="ai-apps-copy" onClick={copy}>{copied ? t('aiApps.copied') : t('aiApps.copy')}</CopyBtn>
            </UrlRow>
          </li>
          <li>
            <span>{t('aiApps.step2')}</span>
            <OpenRow>
              <OpenLink href={OPEN_URLS.chatgpt} target="_blank" rel="noopener noreferrer" data-testid="ai-apps-open-chatgpt">{t('aiApps.openChatgpt')} ↗</OpenLink>
              <OpenLink href={OPEN_URLS.claude} target="_blank" rel="noopener noreferrer" data-testid="ai-apps-open-claude">{t('aiApps.openClaude')} ↗</OpenLink>
            </OpenRow>
            <StepHint>{t('aiApps.step2Hint')}</StepHint>
          </li>
          <li><span>{t('aiApps.step3')}</span></li>
          <li><span>{t('aiApps.step4')}</span></li>
        </Steps>
        {/* 도구가 늘어도 서버는 요청마다 목록을 새로 준다 — 재연결은 새 scope 때만(설계서 부록 «다시 연결» 계약) */}
        <StepHint data-testid="ai-apps-update-hint">{t('aiApps.updateHint')}</StepHint>
        <HelpLink href="/guide/a/connect-chatgpt-claude" target="_blank" rel="noopener noreferrer">{t('aiApps.helpLink')} ↗</HelpLink>
      </HowTo>
      <BriefBox data-testid="ai-apps-brief">
        <BriefTitle>{t('aiApps.briefTitle')}</BriefTitle>
        <StepHint>{t('aiApps.briefSub')}</StepHint>
        <UrlRow>
          <BriefText data-testid="ai-apps-brief-text">{t('aiApps.briefPrompt')}</BriefText>
        </UrlRow>
        <UrlRow>
          <CopyBtn type="button" data-testid="ai-apps-brief-copy" onClick={copyBrief}>{briefCopied ? t('aiApps.copied') : t('aiApps.briefCopy')}</CopyBtn>
        </UrlRow>
        <StepHint>{t('aiApps.briefHint')}</StepHint>
      </BriefBox>
      {items === null ? null : items.length === 0 ? (
        <Empty><span>{failed ? t('aiApps.loadFailed') : t('aiApps.empty')}</span></Empty>
      ) : (
        <ConnList>
          {items.map((g) => (
            <ConnRow key={g.id} data-testid={`ai-app-${g.id}`}>
              <ConnInfo>
                <ConnTitle>{(g.provider && PROVIDER_LABEL[g.provider]) || g.client_name || t('aiApps.unknownApp')}</ConnTitle>
                {g.cue_agent && cueOn && <CueProfileLine />}
                <ConnSub>
                  {g.access === 'write' ? t('aiApps.accessWrite') : t('aiApps.accessRead')}
                  {g.mail && <MailChip data-testid={`ai-app-mail-${g.id}`}>{t('aiApps.mailIncluded')}</MailChip>}
                </ConnSub>
                {/* 같은 이름(ChatGPT)이 둘일 때 구별할 수 있게 연결일과 마지막 사용을 같이 적는다 —
                    ChatGPT 웹과 Codex 처럼 다른 곳에서 각각 연결하면 연결이 둘이 된다(정상). */}
                <ConnMeta>
                  {t('aiApps.connectedAt', { date: formatDateTime(g.created_at) })}
                  {g.last_used_at && <> · {t('aiApps.lastUsed', { date: formatDateTime(g.last_used_at) })}</>}
                </ConnMeta>
                {/* 연결마다 어느 워크스페이스인지 — 한 곳이어도 보인다(2026-11-17, 전엔 여러 곳일 때만이라 «안 보인다» 로 읽혔다) */}
                {(g.workspaces?.length || 0) === 1 && (
                  <ConnMeta data-testid={`ai-app-workspaces-${g.id}`}>
                    {t('aiApps.workspaceLineOne', { name: g.workspaces![0].name || `#${g.workspaces![0].business_id}` })}
                  </ConnMeta>
                )}
                {(g.workspaces?.length || 0) > 1 && (
                  <ConnMeta data-testid={`ai-app-workspaces-${g.id}`}>
                    {t('aiApps.workspacesLine', {
                      def: g.workspaces!.find((w) => w.is_default)?.name || '',
                      others: g.workspaces!.filter((w) => !w.is_default).map((w) => w.name || `#${w.business_id}`).join(', '),
                    })}
                  </ConnMeta>
                )}
                {/* 낡은 연결 — 무엇이 생기는지 이름으로 + 그 앱에서 다시 연결하는 길(2026-10-21). 같은 안내를 AI 도 대화 안에서 한 번 말한다(get_context.connection). */}
                {g.outdated && (
                  <OutdatedBox data-testid={`ai-app-outdated-${g.id}`}>
                    <strong>{t('aiApps.outdatedTitle')}</strong>
                    {(g.new_scopes || []).length > 0 && (
                      <span>{t('aiApps.outdatedAbilities', {
                        list: (g.new_scopes || []).map((s) => t(`aiApps.ability.${s.replace(':', '_')}`, { defaultValue: s })).join(', '),
                      })}</span>
                    )}
                    <span>{t('aiApps.perm.newAbilitiesHint')}</span>
                    <InlineBtn type="button" disabled={addingId === g.id} onClick={() => addNewAbilities(g.id)} data-testid={`ai-app-new-abilities-${g.id}`}>
                      {addingId === g.id ? t('aiApps.perm.saving') : t('aiApps.perm.newAbilities')}
                    </InlineBtn>
                  </OutdatedBox>
                )}
                {savedId === g.id && <SavedNote data-testid={`ai-app-perm-saved-${g.id}`}>{t('aiApps.perm.savedHint')}</SavedNote>}
                {permOpen === g.id && (
                  <AiAppPermissionsPanel
                    key={g.id}
                    grant={g}
                    onClose={() => setPermOpen(null)}
                    onSaved={async () => { setPermOpen(null); setSavedId(g.id); await load(); }}
                  />
                )}
              </ConnInfo>
              <ConnActions>
                <InlineBtn type="button" data-testid={`ai-app-perm-open-${g.id}`}
                  onClick={() => { setSavedId(null); setPermOpen(permOpen === g.id ? null : g.id); }}>
                  {t('aiApps.perm.open')}
                </InlineBtn>
                <DangerBtn type="button" onClick={() => setTarget(g)}>{t('aiApps.disconnect')}</DangerBtn>
              </ConnActions>
            </ConnRow>
          ))}
        </ConnList>
      )}
      <ConfirmDialog
        isOpen={!!target}
        onClose={() => setTarget(null)}
        onConfirm={revoke}
        title={t('aiApps.disconnectTitle')}
        message={(target?.workspaces?.length || 0) > 1
          ? t('aiApps.disconnectMessageMulti', { app: (target?.provider && PROVIDER_LABEL[target.provider]) || target?.client_name || '', list: wsList(target) })
          : t('aiApps.disconnectMessage', { app: (target?.provider && PROVIDER_LABEL[target.provider]) || target?.client_name || '' })}
        confirmText={busy ? t('aiApps.disconnecting') : t('aiApps.disconnect')}
        variant="danger"
      />
    </Section>
  );
};

export default ConnectedAiAppsSection;

const MailChip = styled.span`
  display: inline-block; margin-left: 6px; padding: 1px 8px; border-radius: 999px; vertical-align: middle;
  background: #FFF1F2; color: #BE123C; font-size: 0.6875rem; font-weight: 600;
`;
const OutdatedBox = styled.div`
  display: flex; flex-direction: column; gap: 2px; margin-top: 6px; padding: 8px 10px;
  background: #F0FDFA; border: 1px solid #99F6E4; border-radius: 8px;
  font-size: 0.75rem; line-height: 1.5; color: #0F172A;
  strong { font-weight: 600; color: #0F766E; }
`;
const InlineBtn = styled.button`
  align-self: flex-start; height: 32px; padding: 0 12px; border-radius: 6px; cursor: pointer; white-space: nowrap;
  background: #FFFFFF; border: 1px solid #CBD5E1; color: #334155; font-size: 0.75rem; font-weight: 600;
  &:hover:not(:disabled) { background: #F8FAFC; }
  &:disabled { opacity: 0.6; cursor: not-allowed; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;
const SavedNote = styled.div`
  margin-top: 6px; padding: 8px 10px; border-radius: 8px; background: #F0FDFA; border: 1px solid #99F6E4;
  font-size: 0.75rem; line-height: 1.5; color: #0F766E;
`;
const UrlRow = styled.div`display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 6px;`;
const HelpLink = styled.a`
  align-self: flex-start; font-size: 0.75rem; font-weight: 600; color: #0D9488; text-decoration: none;
  &:hover { text-decoration: underline; }
`;
const Url = styled.code`
  flex: 1 1 220px; min-width: 0; overflow-wrap: anywhere;
  padding: 6px 10px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 6px;
  font-size: 0.75rem; color: #0F172A;
`;
const BriefBox = styled.div`
  display: flex; flex-direction: column; gap: 6px; margin-top: 12px; padding: 12px 14px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px;
`;
const BriefTitle = styled.div`font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
const BriefText = styled.p`
  flex: 1 1 220px; min-width: 0; margin: 0; overflow-wrap: anywhere; white-space: pre-wrap;
  padding: 8px 10px; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 6px;
  font-size: 0.75rem; line-height: 1.6; color: #334155;
`;
const CopyBtn = styled.button`
  height: 32px; padding: 0 12px; border-radius: 6px; cursor: pointer;
  background: #FFFFFF; border: 1px solid #CBD5E1; color: #334155; font-size: 0.75rem; font-weight: 600;
  &:hover { background: #F8FAFC; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;
