// 쓸 기능 고르기 /first/menus — 하는 일 → 처음에 보일 메뉴 (2026-12-31 · docs/FIRST_DAY_DESIGN.md §6-2)
//   새로 만든 워크스페이스의 대표에게 첫날 3단계(/first) 바로 앞에 한 번 뜬다(판정 utils/firstGate.needsPick).
//   ★ 끈 메뉴는 사이드바 «메뉴 편집» 의 숨김과 같은 값으로 저장한다 — 데이터·기능·권한은 그대로다.
//   하는 일 → 메뉴 표는 config/firstMenuPick 한 곳.
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { useAuth } from '../../contexts/AuthContext';
import { useNavPrefsSave } from '../../hooks/useNavPrefsSave';
import { recordOnboarding } from '../../services/onboardingEvents';
import StuckHelp from '../../components/Common/StuckHelp';
import { afterPickPath, holdPick, needsPick } from '../../utils/firstGate';
import { groupMenus, LOCKED, pickableMenus, prefsFromPick, presetFor, TEAM_WORKS, type TeamWork } from '../../config/firstMenuPick';
import { Page, TopBar, Brand, StepText, Main, Title, Sub, Card, FieldLabel, Actions, PrimaryBtn, SecondaryBtn, ErrText, Hint } from './setupDraftStyles';

const FirstMenusPage: React.FC = () => {
  const { t } = useTranslation('first');
  const { t: tl } = useTranslation('layout');
  const { user } = useAuth();
  const save = useNavPrefsSave();
  const bizId = Number(user?.business_id) || 0;
  const [step, setStep] = useState<1 | 2>(1);
  const [works, setWorks] = useState<TeamWork[]>([]);
  const [on, setOn] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  // 들어온 때 한 번만 정한다 — 저장하면 표시(pick)가 지워지므로 다시 재지 않는다
  const [open] = useState(() => needsPick(user));
  const [exitTo] = useState(() => afterPickPath(user?.business_role === 'owner' ? user : null));

  // 이미 골랐거나 고를 사람이 아니면 여기 있을 까닭이 없다
  useEffect(() => { if (!open) window.location.replace(exitTo); }, [open, exitTo]);
  useEffect(() => { if (open) recordOnboarding('pick_view', { n: step }, bizId); window.scrollTo?.(0, 0); }, [open, step, bizId]);

  const menus = useMemo(() => pickableMenus({
    businessRole: user?.business_role, menuLevels: user?.menu_levels, modules: user?.modules, canManagePayroll: user?.can_manage_payroll,
  }), [user?.business_role, user?.menu_levels, user?.modules, user?.can_manage_payroll]);
  const groups = useMemo(() => groupMenus(menus), [menus]);

  const toggleWork = (w: TeamWork) => setWorks((l) => (l.includes(w) ? l.filter((x) => x !== w) : [...l, w]));
  const toggleMenu = (k: string) => {
    if (LOCKED.includes(k)) return;
    setOn((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  };
  const toMenus = () => { if (!works.length) return; setOn(presetFor(works, menus)); setErr(false); setStep(2); };

  const finish = async (choice: 'start' | 'all' | 'skip') => {
    if (busy) return;
    setBusy(true); setErr(false);
    const next = choice === 'start' ? prefsFromPick(on, menus) : null;
    try { await save(next); } catch {
      if (choice === 'start') { setErr(true); setBusy(false); return; }   // 고른 것이 걸려 있다 — 머문다
      holdPick();   // 전부 켜기는 막지 않는다 — 다음에 앱을 열 때 다시 묻는다
    }
    recordOnboarding('pick_done', {
      choice, a: works.includes('a'), b: works.includes('b'), c: works.includes('c'),
      hidden: Object.values(next?.sections || {}).reduce((n, s) => n + (s?.hidden.length || 0), 0),
    }, bizId);
    window.location.assign(exitTo);
  };

  const head = (
    <TopBar><Brand>Plan<span>Q</span></Brand>{open && <StepText data-testid="pick-step">{step} / 2</StepText>}</TopBar>
  );
  if (!open) return <Page data-testid="pick-page">{head}</Page>;
  return (
    <Page data-testid="pick-page">
      {head}
      <Body>
        {step === 1 && <>
          <Title>{t('menus.s1.title')}</Title>
          <Sub>{t('menus.s1.note')}</Sub>
          <Card data-testid="pick-s1">
            {TEAM_WORKS.map((w) => (
              <Choice key={w} $on={works.includes(w)}>
                <input type="checkbox" checked={works.includes(w)} onChange={() => toggleWork(w)} data-testid={`pick-work-${w}`} />
                <span>{t(`menus.s1.${w}`)}{w === 'a' && <Small> ({t('menus.s1.aSub')})</Small>}</span>
              </Choice>
            ))}
            {!works.length && <Hint id="pick-need">{t('menus.s1.needOne')}</Hint>}
            <Foot>
              <SecondaryBtn type="button" onClick={() => { void finish('all'); }} disabled={busy} data-testid="pick-all">{t('menus.s1.all')}</SecondaryBtn>
              <PrimaryBtn type="button" onClick={toMenus} disabled={busy || !works.length} aria-describedby={works.length ? undefined : 'pick-need'} data-testid="pick-next">{t('menus.s1.next')}</PrimaryBtn>
            </Foot>
          </Card>
        </>}

        {step === 2 && <>
          <Title>{t('menus.s2.title')}</Title>
          <Sub>{t('menus.s1.note')}</Sub>
          <Card data-testid="pick-s2">
            {groups.map(({ group, items }) => (
              <Group key={group}>
                <FieldLabel>{group === 'locked' ? t('menus.s2.locked') : t(`menus.g.${group}`)}</FieldLabel>
                {items.map((m) => {
                  const locked = LOCKED.includes(m.key);
                  const checked = locked || on.has(m.key);
                  const menuName = tl(m.labelKey) as string;
                  const plain = t(`menus.m.${m.key}`, { defaultValue: menuName }) as string;
                  return (
                    <MenuRow key={m.key} $locked={locked} data-testid={`pick-row-${m.key}`}>
                      <input type="checkbox" checked={checked} disabled={locked} onChange={() => toggleMenu(m.key)} data-testid={`pick-menu-${m.key}`} />
                      <RowBody>
                        <Names $dim={!checked}>
                          <strong>{plain}</strong>
                          {plain !== menuName && <Small>{menuName}</Small>}
                        </Names>
                        {locked && <State>{t('menus.s2.lockedWhy')}</State>}
                        {!checked && <State data-testid={`pick-hidden-${m.key}`}>{t('menus.s2.hidden')}</State>}
                      </RowBody>
                    </MenuRow>
                  );
                })}
              </Group>
            ))}
            {err && <ErrText role="alert" data-testid="pick-error">{t('menus.saveFailed')}</ErrText>}
            <Foot>
              <SecondaryBtn type="button" onClick={() => { setErr(false); setStep(1); }} disabled={busy} data-testid="pick-back">{t('menus.s2.back')}</SecondaryBtn>
              <SecondaryBtn type="button" onClick={() => { void finish('skip'); }} disabled={busy} data-testid="pick-skip">{t('menus.s2.skip')}</SecondaryBtn>
              <PrimaryBtn type="button" onClick={() => { void finish('start'); }} disabled={busy} data-testid="pick-start">{t('menus.s2.start')}</PrimaryBtn>
            </Foot>
          </Card>
        </>}
        <StuckHelp screen="menus" businessId={bizId} />
      </Body>
    </Page>
  );
};

export default FirstMenusPage;

const Body = styled(Main)`word-break: keep-all; overflow-wrap: anywhere;`;
const Foot = styled(Actions)`margin-top: 6px;`;
const Small = styled.span`font-size: 0.75rem; font-weight: 400; color: #64748B;`;
const Choice = styled.label<{ $on: boolean }>`
  display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 12px 14px; cursor: pointer;
  border: 1px solid ${(p) => (p.$on ? '#14B8A6' : '#E2E8F0')}; border-radius: 10px; background: ${(p) => (p.$on ? '#F0FDFA' : '#FFFFFF')};
  font-size: 0.9375rem; font-weight: 600; color: #0F172A; line-height: 1.5;
  &:hover { border-color: #14B8A6; }
  input { width: 1.125rem; aspect-ratio: 1; margin: 0; flex-shrink: 0; accent-color: #0D9488; cursor: pointer; }
`;
const Group = styled.div`
  display: flex; flex-direction: column; padding-top: 12px; border-top: 1px solid #F1F5F9;
  &:first-of-type { border-top: none; padding-top: 0; }
`;
const MenuRow = styled.label<{ $locked: boolean }>`
  display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 4px 0; cursor: ${(p) => (p.$locked ? 'default' : 'pointer')};
  input { width: 1.125rem; aspect-ratio: 1; margin: 0; flex-shrink: 0; accent-color: #0D9488; cursor: inherit; }
`;
/* 폭이 모자라면 상태 글이 이름 아래로 내려온다(체크 칸 밑이 아니라) */
const RowBody = styled.span`flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 0 10px;`;
const Names = styled.span<{ $dim: boolean }>`
  flex: 1 1 180px; min-width: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; line-height: 1.5;
  strong { font-size: 0.875rem; font-weight: 600; color: ${(p) => (p.$dim ? '#64748B' : '#0F172A')}; }
`;
const State = styled.span`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
