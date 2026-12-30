// 서버 연결 열쇠 — 상황판(작업 서버) → PlanQ 받은편지함 1단계. 설계 docs/BOARD_SERVICE_KEY_DESIGN.md (Fable 설계 FIX 7~9).
//   대표(owner)만 보인다 — 서버 GET 이 403 이면 아무것도 그리지 않는다(화면 판정을 믿지 않는다, 워크스페이스 삭제 칸과 같은 방식).
//   발급 = 비밀번호 다시 입력 → 열쇠(JSON)를 한 번만 보여 준다(서버는 다시 보여 주지 않는다). 다시 발급하면 옛 열쇠는 닫힌다.
//   열쇠로 되는 것: 요청 업무 만들기·자기가 만든 요청 닫기뿐(읽기·삭제·청구·대화·메일 없음).
//   autosave-exempt: 저장 칸이 아니라 발급·회수 액션 버튼이다.
import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import DetailDrawer from '../../components/Common/DetailDrawer';
import ActionButton from '../../components/Common/ActionButton';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { FieldLabel, Input, ErrText } from '../../components/Common/dangerZoneShell';
import { formatDay } from '../../utils/dateFormat';

interface Status {
  enabled: boolean;
  active: boolean;
  usable?: boolean;
  unusable_reason?: string | null;
  issued_at?: string;
  last_used_at?: string | null;
  service_user?: { user_id: number; name: string } | null;
}

const ServiceKeySection: React.FC<{ businessId: number }> = ({ businessId }) => {
  const { t } = useTranslation('settings');
  const [st, setSt] = useState<Status | null>(null);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [keyJson, setKeyJson] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [revokeAsk, setRevokeAsk] = useState(false);

  const stepUp = !!useAuth().user?.account_security;   // 본인 확인 창이 따로 묻는다 — 비밀번호 칸을 그리지 않는다
  const load = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/agent/service-key/${businessId}`);
      if (!res.ok) { setSt(null); return; }
      const j = await res.json();
      setSt(j?.data || null);
    } catch { setSt(null); }
  }, [businessId]);
  useEffect(() => { void load(); }, [load]);

  const close = () => {
    if (submitting) return;
    setOpen(false); setPassword(''); setError(null); setKeyJson(null); setCopied(false);
  };

  const issue = async () => {
    if ((!stepUp && !password) || submitting) return;
    setSubmitting(true); setError(null);
    try {
      const res = await apiFetch(`/api/agent/service-key/${businessId}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.success) {
        const code = j?.code || j?.message;
        setError(code === 'step_up_cancelled' ? j.message : code === 'invalid_password' ? t('serviceKey.errWrongPassword')
          : code === 'oauth_otp_required' ? t('serviceKey.errOauthOnly')
            : res.status === 429 ? t('serviceKey.errTooMany') : t('serviceKey.errGeneric'));
        return;
      }
      setPassword('');
      setKeyJson(JSON.stringify(j.data, null, 2));
      void load();
    } catch { setError(t('serviceKey.errGeneric')); } finally { setSubmitting(false); }
  };

  const copy = async () => {
    if (!keyJson) return;
    try { await navigator.clipboard.writeText(keyJson); setCopied(true); } catch { setCopied(false); }
  };

  const revoke = async () => {
    setRevokeAsk(false);
    try { await apiFetch(`/api/agent/service-key/${businessId}`, { method: 'DELETE' }); } catch { /* 상태를 다시 읽어 보여 준다 */ }
    void load();
  };

  if (!st || !st.enabled) return null;

  return (
    <Wrap data-testid="service-key-section">
      <Title>{t('serviceKey.title')}</Title>
      <Desc>{t('serviceKey.desc')}</Desc>
      {st.active ? (
        <StateLine data-testid="service-key-state">
          {t('serviceKey.active', { date: st.issued_at ? formatDay(st.issued_at) : '-' })}
          {' · '}
          {st.last_used_at ? t('serviceKey.lastUsed', { date: formatDay(st.last_used_at) }) : t('serviceKey.neverUsed')}
          {st.usable === false && <Warn> · {t('serviceKey.unusable')}</Warn>}
        </StateLine>
      ) : (
        <StateLine data-testid="service-key-state">{t('serviceKey.none')}</StateLine>
      )}
      <Buttons>
        <ActionButton tone="secondary" data-testid="service-key-issue-open" onClick={() => setOpen(true)}>
          {st.active ? t('serviceKey.reissue') : t('serviceKey.issue')}
        </ActionButton>
        {st.active && (
          <ActionButton tone="danger" data-testid="service-key-revoke" onClick={() => setRevokeAsk(true)}>
            {t('serviceKey.revoke')}
          </ActionButton>
        )}
      </Buttons>

      <DetailDrawer open={open} onClose={close} ariaLabel={t('serviceKey.drawerTitle')}>
        <DetailDrawer.Header onClose={close}>{t('serviceKey.drawerTitle')}</DetailDrawer.Header>
        <DetailDrawer.Body>
          {keyJson ? (
            <>
              <Note>{t('serviceKey.showOnce')}</Note>
              {/* draft-exempt: 읽기 전용 — 발급된 열쇠를 복사만 하는 칸(입력 아님) */}
              <KeyBox data-testid="service-key-json" readOnly value={keyJson} rows={12} aria-label={t('serviceKey.drawerTitle')} />
            </>
          ) : (
            <>
              <Note>{t('serviceKey.scopeNote')}</Note>
              {st.active && <Note>{t('serviceKey.reissueNote')}</Note>}
              {!stepUp && <FieldLabel htmlFor="service-key-password">{t('serviceKey.password')}</FieldLabel>}
              {/* draft-exempt: 비밀번호 — 민감 입력은 초안에 남기지 않는다 */}
              {!stepUp && <Input
                id="service-key-password"
                data-testid="service-key-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />}
              {error && <ErrText role="alert">{error}</ErrText>}
            </>
          )}
        </DetailDrawer.Body>
        <DetailDrawer.Footer>
          {keyJson ? (
            <>
              <ActionButton tone="secondary" onClick={close}>{t('serviceKey.done')}</ActionButton>
              <ActionButton tone="primary" data-testid="service-key-copy" onClick={copy}>
                {copied ? t('serviceKey.copied') : t('serviceKey.copy')}
              </ActionButton>
            </>
          ) : (
            <>
              <ActionButton tone="secondary" onClick={close} disabled={submitting}>{t('serviceKey.cancel')}</ActionButton>
              <ActionButton tone="primary" data-testid="service-key-issue-submit" onClick={issue} disabled={(!stepUp && !password) || submitting} loading={submitting}>
                {st.active ? t('serviceKey.reissue') : t('serviceKey.issue')}
              </ActionButton>
            </>
          )}
        </DetailDrawer.Footer>
      </DetailDrawer>

      <ConfirmDialog
        isOpen={revokeAsk}
        onClose={() => setRevokeAsk(false)}
        onConfirm={revoke}
        title={t('serviceKey.revokeTitle')}
        message={t('serviceKey.revokeMessage')}
        confirmText={t('serviceKey.revoke')}
        cancelText={t('serviceKey.cancel')}
        variant="danger"
      />
    </Wrap>
  );
};

export default ServiceKeySection;

const Wrap = styled.div`display: flex; flex-direction: column; gap: 10px; max-width: 720px; margin-top: 28px; padding-top: 24px; border-top: 1px solid #e2e8f0;`;
const Title = styled.h3`font-size: 1rem; font-weight: 700; color: #0f172a; margin: 0;`;
const Desc = styled.p`font-size: 0.8125rem; color: #64748b; margin: 0; line-height: 1.5;`;
const StateLine = styled.div`font-size: 0.875rem; color: #0f172a;`;
const Warn = styled.span`color: #b45309;`;
const Buttons = styled.div`display: flex; gap: 8px; flex-wrap: wrap;`;
const Note = styled.p`font-size: 0.8125rem; color: #475569; margin: 0 0 12px; line-height: 1.5;`;
const KeyBox = styled.textarea`
  width: 100%; box-sizing: border-box; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.75rem;
  border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px; color: #0f172a; background: #f8fafc; resize: vertical;
`;
