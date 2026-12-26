/** 쓸 사람·한도 — 사람마다 켜기/끄기 · 하루 상한, 회사 상한 · 다 쓰면 · 회사 키. 바꾸면 바로 저장(끄기만 확인 창). */
import { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import AutoSaveField from '../../Common/AutoSaveField';
import ConfirmDialog from '../../Common/ConfirmDialog';
import { Switch, SwitchKnob } from '../../Common/switchShell';
import { cueAgentAdminApi, type CueSettings, type CueSettingMember, type CueSettingValues } from '../../../services/cueAgentAdmin';
import { useCueT, errorText, won } from '../common';
import { Card, Err, Field, H, Hint, Label, Row, Rows, Tag, Who } from './shell';
import WonField from './WonField';
import KeyCard from './KeyCard';
import ExhaustChoice, { exhaustId, type ExhaustValue } from './ExhaustChoice';

export default function MembersTab({ biz, data, focusUserId, onReload }: { biz: number; data: CueSettings; focusUserId: number | null; onReload: () => Promise<void> }) {
  const { t } = useCueT();
  const [off, setOff] = useState<CueSettingMember | null>(null);
  const [ex, setEx] = useState<ExhaustValue | null>(null);   // 회사 키로 돈이 나가기 시작하는 전환 — 묻고 바꾼다
  const [err, setErr] = useState<string | null>(null);
  const focusRef = useRef<HTMLLIElement>(null);
  useEffect(() => { if (focusUserId) focusRef.current?.scrollIntoView({ block: 'center' }); }, [focusUserId]);

  const patch = async (v: Partial<CueSettingValues>) => { await cueAgentAdminApi.patch(biz, v); await onReload(); };
  const pickExhaust = async (v: Partial<CueSettingValues>) => { setErr(null); try { await patch(v); } catch (e) { setErr(errorText(t, e)); } };
  const turnOff = async () => {
    const m = off; setOff(null);
    if (!m) return;
    setErr(null);
    try { await cueAgentAdminApi.member(biz, m.user_id, { state: 'disabled' }); await onReload(); } catch (e) { setErr(errorText(t, e)); }
  };
  const list = [...data.members].sort((a, b) => Number(b.state === 'requested') - Number(a.state === 'requested'));

  return (
    <>
      <Card data-testid="cue-members">
        <H>{t('set.people')}</H>
        <Rows>
          {list.map((m) => {
            const on = m.state === 'enabled';
            const sw = (
              <Switch type="button" role="switch" aria-checked={on} aria-label={t('set.canUse', { name: m.name })} $on={on} data-testid={`cue-member-switch-${m.user_id}`}
                onClick={on ? () => setOff(m) : undefined}><SwitchKnob $on={on} /></Switch>
            );
            return (
              <Row key={m.user_id} ref={focusUserId === m.user_id ? focusRef : undefined} data-testid={`cue-member-${m.user_id}`} style={focusUserId === m.user_id ? { background: '#F0FDFA' } : undefined}>
                <Who>{m.name}{m.state === 'requested' && <Tag>{t('set.requestedTag')}</Tag>}{m.request_note && <Hint style={{ fontWeight: 400 }}>{t('set.note', { text: m.request_note })}</Hint>}</Who>
                {on && (
                  <Cap>
                    <WonField key={m.user_id} value={m.daily_won} ariaLabel={`${m.name} ${t('set.dailyOf')}`} placeholder={t('set.personalPh', { won: won(data.member_daily_won_default) })} testId={`cue-member-daily-${m.user_id}`}
                      onSave={async (v) => { await cueAgentAdminApi.member(biz, m.user_id, { daily_won: v }); }} />
                  </Cap>
                )}
                {/* 켜기는 바로 저장 · 끄기는 하던 일이 멈추므로 묻고 나서 */}
                {on ? sw : <AutoSaveField type="toggle" onSave={async () => { await cueAgentAdminApi.member(biz, m.user_id, { state: 'enabled' }); await onReload(); }}>{sw}</AutoSaveField>}
              </Row>
            );
          })}
        </Rows>
      </Card>
      <Card>
        <H>{t('set.rules')}</H>
        <Field style={{ marginTop: 12 }}><Label htmlFor="cue-daily">{t('set.daily')}</Label><WonField id="cue-daily" value={data.member_daily_won_default} nullable={false} testId="cue-daily" onSave={(v) => patch({ member_daily_won_default: v as number })} /></Field>
        <Field><Label htmlFor="cue-cap">{t('set.cap')}</Label><WonField id="cue-cap" value={data.monthly_cap_won} testId="cue-cap" onSave={(v) => patch({ monthly_cap_won: v })} /><Hint>{t('set.capHint')}</Hint></Field>
        <Label as="div" style={{ marginBottom: 8 }}>{t('set.w3')}</Label>
        <ExhaustChoice value={data} keyOk={data.key.status === 'ok'} onPick={(v) => { if (exhaustId(v) === 'stop') void pickExhaust(v); else setEx(v); }} />
        {err && <Err role="alert">{err}</Err>}
        <KeyWrap><KeyCard biz={biz} state={data.key} canEdit={data.can_edit_key} onChanged={onReload} /></KeyWrap>
      </Card>
      <ConfirmDialog isOpen={!!off} onClose={() => setOff(null)} onConfirm={() => void turnOff()} variant="danger"
        title={t('set.offTitle', { name: off?.name || '' })} message={t('set.offBody')} confirmText={t('set.offOk')} />
      <ConfirmDialog isOpen={!!ex} onClose={() => setEx(null)} onConfirm={() => { const v = ex; setEx(null); if (v) void pickExhaust(v); }}
        title={t('set.exAskTitle')} message={t(ex && exhaustId(ex) === 'only' ? 'set.exAskOnly' : 'set.exAskKey')} confirmText={t('set.exAskOk')} />
    </>
  );
}
const Cap = styled.div`width: 170px; @media (max-width: 640px) { order: 3; width: 100%; }`;
const KeyWrap = styled.div`margin-top: 16px; padding-top: 16px; border-top: 1px solid #F1F5F9;`;
