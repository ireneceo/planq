import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import styled from 'styled-components';
import { tabStore } from '../../stores/tabStore';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth, apiFetch } from '../../contexts/AuthContext';
import AutoSaveField from '../../components/Common/AutoSaveField';
import PlanQSelect from '../../components/Common/PlanQSelect';
import MemberHandoverBox from '../../components/Members/MemberHandoverBox';
import DepartedMembersSection from '../../components/Members/DepartedMembersSection';
import StorageSettings from './StorageSettings';
import ApiTokenSection from './ApiTokenSection';
import AiAgentPolicySection from './AiAgentPolicySection';
import ServiceKeySection from './ServiceKeySection';
import CueAnalysisPolicySection from './CueAnalysisPolicySection';
import PlanSettings from './PlanSettings';
import PermissionsSettings from './PermissionsSettings';
import MemberPermissionPanel from '../../components/Permissions/MemberPermissionPanel';
import ActivityLogSection from './ActivityLogSection';
import SignatureManageSection from './SignatureManageSection';
import AttendanceAdminSettings from './AttendanceAdminSettings';   // #208 근태 팀 관리
import BillingSettings from './BillingSettings';
import EmailSettings from './EmailSettings';
import EmailAccountSettings from './EmailAccountSettings';
import DataExportSettings from './DataExportSettings';
import CueKnowledgeSection from './CueKnowledgeSection';
import NotificationSettings from './NotificationSettings';
import WorkManagementSettings from '../../components/Settings/WorkManagementSettings';
import { mapApiError } from '../../utils/apiError';
import { displayName as memberDisplayName } from '../../utils/displayName';
import TimezoneSelector from '../../components/Common/TimezoneSelector';
import PageShell from '../../components/Layout/PageShell';
import OnboardingChecklist from '../../components/Onboarding/OnboardingChecklist';
import SetupRunsLine from '../../components/Onboarding/SetupRunsLine';
import ActionButton from '../../components/Common/ActionButton';
import { SettingsHeaderActionProvider, type SettingsHeaderAction } from './settingsHeaderAction';
import { AddActionButton, CtaPlus } from '../../components/Common/headerCta';
import { useTimezones } from '../../hooks/useTimezones';
import { InlineErrorBar } from '../../components/Common/ReportProblem';
import { cityFromTz, offsetFromTz, formatTimeInTz } from '../../utils/timezones';
import {
  getWorkspace,
  updateBrand,
  updateLegal,
  updateSettings,
  listMembers,
  inviteMembersBulk,
  removeMember,
  getCueInfo,
  updateCue,
  type Workspace,
  type WorkspaceMember,
  type CueInfo,
  type BulkInviteRow,
} from '../../services/workspace';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import DetailDrawer from '../../components/Common/DetailDrawer';
import SalePage from '../QSale/SalePage';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import JoinRequestsPanel, { useJoinPendingCount } from '../../components/Join/JoinRequestsPanel';
import JoinSettingsCard from '../../components/Join/JoinSettingsCard';
import MemberLinks from '../../components/People/MemberLinks';
import { canPurchaseInApp } from '../../utils/purchase';
import {
  InvitePrimaryBtn, InviteBox, InviteInputRow, InviteRoleSlot, InviteHintText, InviteError, InviteResultList, InviteResultItem, InviteActionRow, InviteCancel, InviteSubmit, InviteEmailSlot, InviteMessage,
} from '../../components/Members/inviteFormStyles';
import RecipientInput from '../QMail/RecipientInput';
import EmailLink, { openMailCompose } from '../../components/People/EmailLink';
import DirectMessageButton from '../../components/People/DirectMessageButton';
import ModulesSection from '../../components/Settings/ModulesSection';
import PayrollManagersSection from '../../components/Permissions/PayrollManagersSection';
import RolePicker from '../../components/MemberRole/RolePicker';
import RoleManageModal from '../../components/MemberRole/RoleManageModal';
import AnnounceModal from '../../components/TeamChannel/AnnounceModal';
import DefaultRoleField from '../../components/MemberRole/DefaultRoleField';
import { useMemberRoleDict } from '../../components/MemberRole/useMemberRoleDict';
import { onSocket } from '../../services/socket';
import WorkspaceBrandsSection from '../../components/Brand/WorkspaceBrandsSection';
import WorkspaceDeletionSection from './WorkspaceDeletionSection';
import WorkspacePageSettings from '../../components/WorkspacePage/WorkspacePageSettings';
import NameCardViewDrawer, { MemberCardButton } from '../../components/NameCard/NameCardViewDrawer';
import { formatDay, formatDayTime } from '../../utils/dateFormat';
import { actsAsPlatformAdmin } from '../../utils/platformRole';

type TabKey = 'payroll' | 'attendance' | 'brand' | 'legal' | 'language' | 'work-env' | 'storage' | 'plan' | 'permissions' | 'members' | 'cue' | 'billing' | 'email' | 'mail-accounts' | 'notifications' | 'work-flow' | 'data-export' | 'activity' | 'signatures' | 'public-page';   // signatures — 서명 관리(owner/admin, 2026-10-23) · activity — 팀원 활동 기록(owner 전용)

// ─────────────────────────────────────────────
// Styled
// ─────────────────────────────────────────────

const ContractSalary = styled.span`
  display: inline-flex; align-items: center; min-height: 36px; font-size: 0.8125rem; color: #0F766E; font-weight: 600;
`;

const Card = styled.section<{ $highlight?: boolean }>`
  background: #ffffff;
  border: 1px solid ${(p) => (p.$highlight ? '#14B8A6' : '#e2e8f0')};
  border-radius: 12px;
  padding: 24px;
  margin-bottom: 16px;
  transition: border-color 0.4s, box-shadow 0.4s;
  ${(p) => p.$highlight && `box-shadow: 0 0 0 4px rgba(20, 184, 166, 0.12);`}
`;

const SectionTitle = styled.h2`
  font-size: 1rem;
  font-weight: 700;
  color: #0f172a;
  margin: 0 0 4px;
`;
const SectionHeaderRow = styled.div`
  display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 12px;
  /* 폰 — [역할 관리][+ 멤버 초대] 가 옆에 서면 섹션 설명이 31px 폭으로 한 글자씩 세로가 됐다(2026-10-22). 버튼은 아래로 */
  @media (max-width: 640px) { flex-direction: column; gap: 10px; }
`;
const MemberHeaderActions = styled.div`display: flex; align-items: center; gap: 8px; flex-shrink: 0; flex-wrap: wrap; justify-content: flex-end;
  @media (max-width: 640px) { justify-content: flex-start; }`;
const SectionDesc = styled.p`
  font-size: 0.8125rem;
  color: #64748b;
  margin: 0 0 20px;
`;

const FieldGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px 18px;
  @media (max-width: 768px) { grid-template-columns: 1fr; }
`;

const Field = styled.div<{ $full?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 6px;
  ${(p) => p.$full && 'grid-column: 1 / -1;'}
`;

const Label = styled.label`
  font-size: 0.75rem;
  font-weight: 600;
  color: #475569;
`;

const LabelHint = styled.span`
  font-size: 0.6875rem;
  font-weight: 400;
  color: #94a3b8;
  margin-left: 6px;
`;

const LogoUploadRow = styled.div<{ $over?: boolean }>`
  display: flex; align-items: center; gap: 10px;
  margin-bottom: 8px;
  /* #232 — 드래그드롭 대상임을 형태로 알린다 (회색 라운드 점선, 드래그 중 강조) */
  padding: 10px;
  border: 1px dashed ${p => (p.$over ? '#14B8A6' : '#CBD5E1')};
  border-radius: 8px;
  background: ${p => (p.$over ? '#F0FDFA' : '#F8FAFC')};
  transition: border-color 0.15s, background 0.15s;
`;
const LogoPreview = styled.img`
  width: 48px; height: 48px;
  object-fit: cover;
  border-radius: 10px;
  border: 1px solid #E2E8F0;
  background: #F8FAFC;
`;
const UploadLogoBtn = styled.button`
  height: 36px; padding: 0 14px;
  background: #FFFFFF; color: #0F766E;
  border: 1px solid #99F6E4; border-radius: 8px;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
  &:hover:not(:disabled) { background: #F0FDFA; border-color: #14B8A6; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;

const TextInput = styled.input`
  width: 100%;
  height: 40px;
  padding: 0 12px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  font-size: 0.875rem;
  color: #0f172a;
  background: #ffffff;
  outline: none;
  transition: border-color 120ms;
  &:focus { border-color: #14b8a6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.15); }
  &::placeholder { color: #cbd5e1; }
`;

const ColorRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
`;

const ColorSwatch = styled.input.attrs({ type: 'color' })`
  width: 40px;
  height: 40px;
  padding: 0;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  background: transparent;
  cursor: pointer;
`;

const ModeCard = styled.label<{ $active?: boolean; $disabled?: boolean }>`
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px 16px;
  border: 2px solid ${(p) => (p.$active ? '#14b8a6' : '#e2e8f0')};
  background: ${(p) => (p.$active ? '#f0fdfa' : '#ffffff')};
  border-radius: 10px;
  cursor: ${(p) => (p.$disabled ? 'not-allowed' : 'pointer')};
  margin-bottom: 10px;
  transition: all 120ms;
  opacity: ${(p) => (p.$disabled ? 0.5 : 1)};
  &:hover { border-color: ${(p) => (p.$disabled ? '#e2e8f0' : '#14b8a6')}; }
`;

const ModeRadio = styled.input.attrs({ type: 'radio' })`
  margin-top: 3px;
  accent-color: #14b8a6;
`;

const ModeBody = styled.div`
  flex: 1;
`;

const ModeTitle = styled.div`
  font-size: 0.875rem;
  font-weight: 600;
  color: #0f172a;
`;

const ModeHint = styled.div`
  font-size: 0.75rem;
  color: #64748b;
  margin-top: 2px;
`;

const UsageBar = styled.div`
  position: relative;
  height: 14px;
  background: #f1f5f9;
  border-radius: 8px;
  overflow: hidden;
  margin: 12px 0 8px;
`;

const UsageFill = styled.div<{ $ratio: number; $over?: boolean }>`
  height: 100%;
  width: ${(p) => Math.min(100, p.$ratio * 100)}%;
  background: ${(p) => (p.$over ? '#f43f5e' : 'linear-gradient(90deg, #14b8a6, #0d9488)')};
  transition: width 240ms ease;
`;

const UsageStats = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 18px;
  font-size: 0.75rem;
  color: #475569;
  margin-top: 8px;
`;

const UsageStat = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
`;

const UsageStatLabel = styled.span`
  color: #94a3b8;
  font-size: 0.6875rem;
`;

const UsageStatValue = styled.span`
  color: #0f172a;
  font-weight: 700;
  font-size: 0.875rem;
`;

const ByTypeList = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 18px;
  margin-top: 14px;
  font-size: 0.75rem;
  color: #475569;
  @media (max-width: 768px) { grid-template-columns: 1fr; }
`;

const ByTypeRow = styled.div`
  display: flex;
  justify-content: space-between;
  padding: 6px 0;
  border-bottom: 1px dashed #e2e8f0;
`;

const PauseToggleRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  margin-top: 16px;
`;

const Switch = styled.button<{ $on?: boolean }>`
  position: relative;
  width: 44px;
  height: 24px;
  border: none;
  border-radius: 999px;
  background: ${(p) => (p.$on ? '#f43f5e' : '#cbd5e1')};
  cursor: pointer;
  padding: 0;
  transition: background 160ms;
  flex-shrink: 0;
  &::after {
    content: '';
    position: absolute;
    top: 2px;
    left: ${(p) => (p.$on ? '22px' : '2px')};
    width: 20px;
    height: 20px;
    background: #ffffff;
    border-radius: 50%;
    transition: left 160ms;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.2);
  }
`;

const MemberRow = styled.div<{ $ai?: boolean; $clickable?: boolean }>`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid ${(p) => (p.$ai ? '#fecdd3' : '#e2e8f0')};
  background: ${(p) => (p.$ai ? '#fff1f2' : '#ffffff')};
  border-radius: 10px;
  margin-bottom: 8px;
  cursor: ${(p) => (p.$clickable ? 'pointer' : 'default')};
  transition: background 0.12s, border-color 0.12s;
  &:hover {
    ${(p) => (p.$clickable ? 'background:#F8FAFC; border-color:#CBD5E1;' : '')}
  }
`;
const MemberNameRow = styled.div`display:flex; align-items:center; gap:6px; flex-wrap:wrap;`;
const MemberOrg = styled.span`font-size:0.75rem; color:#94A3B8; font-weight:500;`;
const DefaultRoleBadge = styled.span`
  display:inline-flex; align-items:center; height:22px; padding:0 10px;
  font-size:0.6875rem; font-weight:600; color:#0F766E; background:#F0FDFA; border:1px solid #99F6E4;
  border-radius:10px; flex-shrink:0;
`;

const Avatar = styled.div<{ $ai?: boolean }>`
  width: 40px;
  height: 40px;
  border-radius: 11px;
  background: ${(p) => (p.$ai ? '#f43f5e' : '#14b8a6')};
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 0.875rem;
  flex-shrink: 0;
`;

const MemberInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const MemberName = styled.div`
  font-size: 0.875rem;
  font-weight: 700;
  color: #0f172a;
`;

const MemberEmail = styled.div`
  font-size: 0.75rem;
  color: #64748b;
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const RoleBadge = styled.span<{ $role?: string }>`
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 10px;
  font-size: 0.6875rem;
  font-weight: 700;
  color: ${(p) => (p.$role === 'owner' ? '#0f766e' : p.$role === 'admin' ? '#1E40AF' : p.$role === 'ai' ? '#9f1239' : '#475569')};
  background: ${(p) => (p.$role === 'owner' ? '#ccfbf1' : p.$role === 'admin' ? '#DBEAFE' : p.$role === 'ai' ? '#ffe4e6' : '#f1f5f9')};
  border-radius: 10px;
  flex-shrink: 0;
`;


// ─── 멤버 상세 — 껍데기는 공용 DetailDrawer(2026-10-22). 여기는 본문 모양만 ───
const PeopleToggleRow = styled.div`display:flex;margin-bottom:12px;`;
const MemberPanelTitle = styled.span`font-size:0.9375rem;font-weight:700;color:#0F172A;`;
const DrawerHeadRow = styled.div`display: flex; align-items: center; gap: 14px; padding-bottom: 20px; border-bottom: 1px solid #F1F5F9;`;
const DrawerHeadText = styled.div`flex: 1; min-width: 0;`;
const DrawerName = styled.div`font-size: 1.125rem; font-weight: 700; color: #0F172A;`;
const DrawerSub = styled.div`font-size: 0.8125rem; color: #64748B; margin-top: 4px;`;
const DrawerPendingNote = styled.div`font-size: 0.75rem; color: #92400E; background: #FEF3C7; padding: 6px 10px; border-radius: 6px; margin-top: 6px; display: inline-block;`;
const DrawerSection = styled.section`padding: 20px 0; border-bottom: 1px solid #F1F5F9;`;
const DrawerSectionTitle = styled.h3`font-size: 0.8125rem; font-weight: 700; color: #0F172A; margin: 0 0 4px; text-transform: uppercase; letter-spacing: 0.3px;`;
const PermTableLink = styled.button`
  margin-top: 12px; min-height: 32px; padding: 0; border: none; background: none; cursor: pointer;
  font-size: 0.75rem; font-weight: 600; color: #0F766E; &:hover { text-decoration: underline; }
`;
const DrawerSectionHint = styled.p`font-size: 0.6875rem; color: #94A3B8; margin: 0 0 12px;`;
const DrawerInfoGrid = styled.div`
  display: grid; grid-template-columns: 90px 1fr; gap: 8px 14px; align-items: center;
`;
const DrawerInfoLabel = styled.div`font-size: 0.75rem; color: #64748B; font-weight: 600;`;
const DrawerInfoValue = styled.div`font-size: 0.8125rem; color: #0F172A;`;
const DrawerBioBox = styled.div`
  margin-top: 12px; padding: 10px 12px; background: #F8FAFC;
  border-radius: 8px; font-size: 0.8125rem; color: #334155; line-height: 1.55; white-space: pre-wrap;
`;
const WorkHoursForm = styled.div`display: flex; gap: 16px; flex-wrap: wrap;`;
const WorkHoursField = styled.label`display: flex; flex-direction: column; gap: 4px; min-width: 90px;`;
const WorkHoursLabel = styled.span`font-size: 0.6875rem; color: #64748B; font-weight: 600;`;
const WorkHoursNumber = styled.input`
  width: 80px; height: 32px; padding: 0 8px; border: 1px solid #CBD5E1; border-radius: 6px;
  font-size: 0.8125rem; background: #FFFFFF;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 2px rgba(20,184,166,0.15); }
  &:disabled { background: #F8FAFC; color: #94A3B8; cursor: not-allowed; }
`;
const WorkHoursUnit = styled.span`font-size: 0.6875rem; color: #94A3B8; font-weight: 500; margin-top: -2px;`;

const DangerRow = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 14px;
  padding: 10px 0;
`;
const DangerRowLabel = styled.span`font-size: 0.8125rem; color: #334155; font-weight: 600;`;
const DangerBtn = styled.button`
  padding: 7px 14px; background: #FFFFFF; color: #DC2626;
  border: 1px solid #FECACA; border-radius: 8px; font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { background: #FEF2F2; border-color: #DC2626; }
  &:disabled { color: #CBD5E1; border-color: #E2E8F0; cursor: not-allowed; }
`;
const DangerError = styled.div`font-size: 0.75rem; color: #DC2626; margin: 4px 0;`;
const ConfirmBox = styled.div`
  margin-top: 8px; padding: 12px; background: #FEF2F2; border: 1px solid #FECACA;
  border-radius: 8px; display: flex; flex-direction: column; gap: 10px;
`;
const ConfirmText = styled.div`font-size: 0.75rem; color: #7F1D1D; line-height: 1.5;`;
const ConfirmRow = styled.div`display: flex; gap: 6px; justify-content: flex-end;`;
const SelfTransferRow = styled.div`display: flex; align-items: center; gap: 8px; padding-bottom: 6px;`;
const SelfTransferPick = styled.div`flex: 1; min-width: 0;`;

const ErrorBanner = styled.div`
  background: #fff1f2;
  border: 1px solid #fecdd3;
  color: #9f1239;
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 0.8125rem;
  margin-bottom: 16px;
`;

const InfoBanner = styled.div`
  background: #f0fdfa;
  border: 1px solid #99f6e4;
  color: #0f766e;
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 0.8125rem;
  margin-bottom: 16px;
`;

// ─────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────
export default function WorkspaceSettingsPage() {
  const { t, i18n } = useTranslation(['settings', 'payroll', 'layout']);
  const { t: tErr } = useTranslation('errors');
  const { user, refreshUser } = useAuth();
  const businessId = user?.business_id || 0;
  // isAdmin = **오너 전용** 판정(서버 businesses.js isAdmin — 브랜드·법인정보 PUT 등 owner_only, 0-E 판정으로 넓히지 않는다).
  const isAdmin = user?.business_role === 'owner' || actsAsPlatformAdmin(user);
  // isWsAdmin = 워크스페이스 관리자(owner·admin) — 서버 assertWorkspaceAdmin 과 같은 술어(권한 정책·근태·활동, 0-E E-1)
  const isWsAdmin = isAdmin || user?.business_role === 'admin';
  // 역할 사전 — 프로젝트 멤버 역할과 «기본 역할» 이 같은 목록(docs/MEMBER_ROLES_DESIGN.md). 고객은 이 화면에 오지 않는다.
  const roleDict = useMemberRoleDict(businessId || null);
  const [roleManageOpen, setRoleManageOpen] = useState(false);
  const [announceOpen, setAnnounceOpen] = useState(false);
  const canAnnounce = ['owner', 'admin'].includes(String(user?.business_role)) || actsAsPlatformAdmin(user);

  const location = useLocation();
  const navigate = useNavigate();
  const params = useParams<{ tab?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  // URL 기반 섹션 결정. 사이드바 Secondary 에서 직접 접근하므로 내부 탭 UI 없음.
  // /business/members → members 섹션
  // /business/settings, /settings → brand (= 브랜드+법인정보 통합)
  // /business/settings/{language|timezone|storage|plan|cue} → 해당 섹션
  const isMembersMode = location.pathname.includes('/business/members');
  const visibleTabs = useMemo<TabKey[]>(() => (
    // ★ 새 탭을 만들면 **이 목록에도 넣어야 한다.** 여기 없으면 URL 이 맞아도
    //   아래 fallback 이 visibleTabs[0] 로 떨어뜨려 첫 탭이 열린다 — 화면은 멀쩡한데
    //   내가 만든 섹션만 영영 안 보인다(실측: activity 탭이 그렇게 죽어 있었다).
    // App Store 3.1.3(f) — 앱에서는 «구독 플랜» 섹션을 열지 않는다(직접 주소도 첫 탭으로 떨어진다 · 2026-11-29 Fable 판정 가)
    isMembersMode ? ['members'] : (['brand', 'legal', 'work-env', 'attendance', 'payroll', 'plan', 'public-page', 'permissions', 'billing', 'mail-accounts', 'email', 'storage', 'cue', 'notifications', 'data-export', 'activity', 'signatures'] as TabKey[])
      .filter((k) => k !== 'plan' || canPurchaseInApp())
  ), [isMembersMode]);

  const tabFromUrl = useMemo<TabKey>(() => {
    // params.tab 이 없을 수 있음 — App.tsx 의 specific route (/business/settings/notifications) 는 :tab 추출 X.
    // fallback 으로 pathname 마지막 segment 도 참조.
    let fromParam = (params.tab || '').toLowerCase();
    if (!fromParam) {
      const segs = location.pathname.split('/').filter(Boolean);
      fromParam = (segs[segs.length - 1] || '').toLowerCase();
    }
    // 업무 환경 통합 — 언어·타임존(옛 language/timezone)과 업무 관리(옛 work-flow)를 하나로 흡수 (backward compat)
    if (fromParam === 'timezone' || fromParam === 'language' || fromParam === 'work-flow') fromParam = 'work-env';
    if (visibleTabs.includes(fromParam as TabKey)) return fromParam as TabKey;
    return visibleTabs[0];
  }, [params.tab, location.pathname, visibleTabs]);

  const [tab, setTab] = useState<TabKey>(tabFromUrl);
  useEffect(() => { setTab(tabFromUrl); }, [tabFromUrl]);

  // /business/settings/timezone 진입 시 시간대 섹션까지 스크롤 (work-env 탭으로 리다이렉트되므로
  //   탭 상단에 떨어뜨리면 "이상한 곳으로 갔다" 가 된다 — Irene 2026-08-24, 사이드바 시계 클릭 착지점).
  useEffect(() => {
    if (tab !== 'work-env') return;
    if (!location.pathname.endsWith('/timezone')) return;
    const t0 = setTimeout(() => {
      document.getElementById('section-timezone')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
    return () => clearTimeout(t0);
  }, [tab, location.pathname]);

  // /business/settings/legal 진입 시 법인 정보 섹션 자동 스크롤 + 강조
  useEffect(() => {
    if (tab !== 'legal') return;
    const t1 = setTimeout(() => {
      const el = document.getElementById('section-legal');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
    return () => clearTimeout(t1);
  }, [tab]);

  const [ws, setWs] = useState<Workspace | null>(null);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  // 전체 멤버에게 메일 — 수락한 사람 멤버(AI·초대 대기 제외)의 주소, 나 제외
  const allMemberEmails = useMemo(() => members
    .filter((m) => m.user_id && m.role !== 'ai' && Number(m.user_id) !== Number(user?.id) && m.user?.email)
    .map((m) => String(m.user?.email)), [members, user?.id]);
  // 역할 이름 변경·삭제는 멤버의 «기본 역할» 글자도 바꾼다(services/memberRoles) — 다른 창에서 바꿔도 목록을 다시 읽는다.
  //   방 구독은 useMemberRoleDict 가 한다.
  useEffect(() => {
    if (!businessId) return undefined;
    let timer: number | null = null;
    // member:updated — 프로필·역할 변경·고객→멤버 전환(2026-10-22 사람 카드 동기화). 신호만 받고 다시 읽는다.
    const reload = (p?: { business_id?: number }) => {
      if (p?.business_id && Number(p.business_id) !== Number(businessId)) return;
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => { void listMembers(businessId).then(setMembers).catch(() => {}); }, 300);
    };
    const offs = ['member_role:updated', 'member:updated'].map((ev) => onSocket<{ business_id?: number }>(ev, reload));
    return () => { offs.forEach((off) => off()); if (timer) window.clearTimeout(timer); };
  }, [businessId]);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteMessage, setInviteMessage] = useState('');   // 초대 메일에 함께 보낼 말(선택 · 2026-11-16)
  const [inviteRole, setInviteRole] = useState('');
  const [inviteAccess, setInviteAccess] = useState<'member' | 'admin'>('member');   // 초대 때 정하는 권한(수락하면 그대로)
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  // 여러 명 초대 — 부서·팀(선택) · 보내기 전 확인(받는 주소·남은 자리) · 줄별 결과
  const [inviteOrg, setInviteOrg] = useState<string | null>(null);   // 'd:<id>' | 't:<id>'
  const [inviteOrgOptions, setInviteOrgOptions] = useState<{ value: string; label: string }[]>([]);
  const [invitePreview, setInvitePreview] = useState<{ emails: string[]; rows: BulkInviteRow[]; sendable: number; remaining: number | null } | null>(null);
  const [inviteResults, setInviteResults] = useState<BulkInviteRow[] | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<number | null>(null);
  const [cardUserId, setCardUserId] = useState<number | null>(null);   // 멤버 상세 [명함 보기] — 그 사람의 이 워크스페이스 기본 명함
  // ★ 멤버 상세는 `?member=<user_id>` 로 URL 싱크한다 (CLAUDE.md "드로어 URL 싱크").
  //   여태 state 뿐이라 **바깥에서 이 사람을 가리킬 방법이 없었다** — 채팅 아바타 팝오버가
  //   "프로필 열기" 를 걸 곳이 없던 이유다. 키를 member.id 가 아니라 user_id 로 잡는 이유:
  //   부르는 쪽(채팅·업무·메일)이 아는 것은 사람의 id 이지 워크스페이스 멤버 행 번호가 아니다.
  // 설정 › 멤버·고객 — [멤버 | 고객] 알약(2026-10-22 Fable 판정 4). 고객 쪽은 Q sale 고객 목록 **본체**(SalePage embedded)다.
  //   주소 ?tab=clients 가 정본(새로고침·공유에 남는다). 바꾸면 열린 상세(?member=/?client=)는 닫는다.
  // «참여 신청»(?tab=requests) — 대표·관리자만(docs/SIGNUP_START_JOIN_DESIGN.md §5-5)
  const peopleTabParam = isMembersMode ? searchParams.get('tab') : null;
  const peopleView: 'members' | 'clients' | 'requests' = peopleTabParam === 'clients' ? 'clients' : peopleTabParam === 'requests' && isWsAdmin ? 'requests' : 'members';
  const joinPending = useJoinPendingCount(businessId, tab === 'members' && isWsAdmin);
  const canSeeClientList = !!user && user.business_role !== 'client' && user.menu_levels?.qsale !== 'none';
  const setPeopleView = (v: 'members' | 'clients' | 'requests') => {
    setSearchParams((sp) => {
      const out = new URLSearchParams(sp);
      if (v === 'members') out.delete('tab'); else out.set('tab', v);
      out.delete('member'); out.delete('client');
      return out;
    }, { replace: true });
  };
  const memberParam = searchParams.get('member');
  useEffect(() => {
    if (!memberParam) { setSelectedMemberId(null); return; }
    const row = members.find((m) => m.user_id != null && String(m.user_id) === memberParam);
    // 목록이 아직 안 왔으면 다음 렌더에서 다시 본다(빈 목록으로 파라미터를 지우지 않는다)
    if (row) setSelectedMemberId(row.id);
  }, [memberParam, members]);
  const openMember = useCallback((memberRowId: number | null) => {
    setSelectedMemberId(memberRowId);
    const row = memberRowId == null ? null : members.find((m) => m.id === memberRowId);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (row && row.user_id != null) next.set('member', String(row.user_id));
      else next.delete('member');
      return next;
    }, { replace: true });
  }, [members, setSearchParams]);

  const [memberBusy, setMemberBusy] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<number | null>(null);
  const [confirmTransferId, setConfirmTransferId] = useState<number | null>(null);  // 소유권 이전 확인
  // 내 상세에서 넘기기(내가 유일한 오너일 때) — 받을 사람 · 확인 열림 (2026-12-19 Irene «오너가 없으면 다른 오너에게 넘기면 되지»)
  const [selfTransferTo, setSelfTransferTo] = useState<number | null>(null);
  const [selfTransferConfirm, setSelfTransferConfirm] = useState(false);

  // 워크스페이스 소유권 이전 — owner 만. 대상 멤버가 owner 가 되고 현 owner 는 admin 강등.
  const handleTransferOwnership = async (targetUserId: number) => {
    if (!businessId) return;
    setMemberBusy(true); setMemberError(null);
    try {
      const res = await apiFetch(`/api/businesses/${businessId}/transfer-ownership`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to_user_id: targetUserId }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setMemberError(j?.message?.includes('owner_only')
          ? t('members.drawer.errTransferOwnerOnly', '소유자만 이전할 수 있습니다.') as string
          : mapApiError(new Error(j?.message || 'failed'), tErr));
        return;
      }
      const fresh = await listMembers(businessId);
      setMembers(fresh);
      setConfirmTransferId(null);
      setSelfTransferTo(null); setSelfTransferConfirm(false);
      openMember(null);
      // 내 역할이 오너 → 관리자로 바뀌었다 — 사이드바·설정 탭이 새로고침 없이 새 역할로
      await refreshUser();
    } catch (err: unknown) {
      setMemberError(mapApiError(err, tErr));
    } finally { setMemberBusy(false); }
  };

  // 넘겨받을 수 있는 사람 — 활성 멤버(대기 초대·AI 제외). 서버(services/memberHandover.assertRecipient)가 다시 본다
  const handoverCandidates = useMemo(() => members
    .filter((m) => m.user_id && m.role !== 'ai' && !m.user?.is_ai)
    .map((m) => ({ user_id: m.user_id as number, name: memberDisplayName(m.user, i18n.language) || m.user?.email || '' })), [members, i18n.language]);

  const handleRemoveMember = async (memberId: number) => {
    if (!businessId) return;
    setMemberBusy(true); setMemberError(null);
    try {
      await removeMember(businessId, memberId);
      const fresh = await listMembers(businessId);
      setMembers(fresh);
      openMember(null);
      setConfirmRemoveId(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('last_owner_protection')) setMemberError(t('members.drawer.errLastOwner', '마지막 관리자는 제거할 수 없습니다.') as string);
      else if (msg.includes('forbidden')) setMemberError(t('members.drawer.errForbidden', '제거 권한이 없습니다.') as string);
      else setMemberError(mapApiError(err, tErr));
    } finally { setMemberBusy(false); }
  };

  const saveWorkHours = async (memberId: number, payload: { daily_work_hours?: number; weekly_work_days?: number; participation_rate?: number }) => {
    if (!businessId) return;
    try {
      const res = await apiFetch(`/api/businesses/${businessId}/members/${memberId}/work-hours`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) return;
      const fresh = await listMembers(businessId);
      setMembers(fresh);
    } catch { /* silent */ }
  };

  // 운영 #211 — 멤버 단가. 수익성 탭의 인건비를 실제 원가로 계산하는 재료다.
  //   ★ owner 전용 라우트(`/members/:userId/rate`)를 쓴다 — 기존 members 목록에는 단가를 싣지 않는다
  //     (그 라우트는 member 도 부르므로 얹으면 전 직원 급여가 샌다).
  //   ★ apiFetch 는 throw 하지 않는다 — res.ok 를 봐야 실패를 안다.
  const [rateMap, setRateMap] = useState<Record<number, { hourly_rate: number | null; monthly_salary: number | null; contract_monthly?: number | null }>>({});
  const [rateError, setRateError] = useState<string | null>(null);
  const loadRates = useCallback(async () => {
    if (!businessId || !isAdmin) return;
    try {
      const res = await apiFetch(`/api/businesses/${businessId}/members/rates`);
      if (!res.ok) return;                       // member 면 403 — 조용히 지나간다(화면에 섹션 자체가 없다)
      const j = await res.json();
      const m: Record<number, { hourly_rate: number | null; monthly_salary: number | null; contract_monthly?: number | null }> = {};
      for (const r of (j.data || [])) {
        // contract_monthly — 급여 기능의 유효 계약 월급(있으면 그것이 정본, 아래 칸은 읽기 전용)
        if (r.user_id) m[r.user_id] = { hourly_rate: r.hourly_rate, monthly_salary: r.monthly_salary, contract_monthly: r.contract_monthly ?? null };
      }
      setRateMap(m);
    } catch { /* silent */ }
  }, [businessId, isAdmin]);
  useEffect(() => { loadRates(); }, [loadRates]);

  const saveRate = async (userId: number, payload: { hourly_rate?: number | null; monthly_salary?: number | null }) => {
    if (!businessId) return;
    setRateError(null);
    try {
      const res = await apiFetch(`/api/businesses/${businessId}/members/${userId}/rate`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      if (!res.ok) {
        setRateError(t('members.drawer.rateSaveFailed', '단가를 저장하지 못했습니다. 값을 확인해 주세요.') as string);
        return;
      }
      const j = await res.json();
      setRateMap((prev) => ({ ...prev, [userId]: { hourly_rate: j.data?.hourly_rate ?? null, monthly_salary: j.data?.monthly_salary ?? null } }));
    } catch {
      setRateError(t('members.drawer.rateSaveFailed', '단가를 저장하지 못했습니다. 값을 확인해 주세요.') as string);
    }
  };

  // 초대 칸 — 쉼표·줄바꿈·공백으로 나눈 이메일 목록(중복은 서버가 한 번 더 거른다)
  const accessOptions = useMemo(() => [
    { value: 'member' as const, label: t('members.bulkInvite.accessMember', '권한: 멤버') as string },
    { value: 'admin' as const, label: t('members.bulkInvite.accessAdmin', '권한: 관리자') as string },
  ], [t]);
  const inviteEmailList = useMemo(() => inviteEmail.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean), [inviteEmail]);
  const inviteOrgPayload = useCallback(() => {
    if (!inviteOrg) return {};
    const [k, v] = inviteOrg.split(':');
    return k === 't' ? { team_id: Number(v) } : { department_id: Number(v) };
  }, [inviteOrg]);
  // 부서·팀 고르기 — 초대 창을 열 때 한 번 읽는다(없으면 칸을 그리지 않는다)
  useEffect(() => {
    if (!inviteOpen || !businessId) return;
    let alive = true;
    (async () => {
      try {
        const r = await apiFetch(`/api/org/${businessId}/departments`);
        if (!r.ok) return;
        const j = await r.json();
        const opts: { value: string; label: string }[] = [];
        for (const d of (j.data || []) as { id: number; name: string; teams?: { id: number; name: string }[] }[]) {
          opts.push({ value: `d:${d.id}`, label: d.name });
          for (const tm of d.teams || []) opts.push({ value: `t:${tm.id}`, label: `${d.name} / ${tm.name}` });
        }
        if (alive) setInviteOrgOptions(opts);
      } catch { /* 부서 칸 없이 초대한다 */ }
    })();
    return () => { alive = false; };
  }, [inviteOpen, businessId]);

  const inviteRowText = (r: BulkInviteRow) => {
    const reason = r.status === 'already_member' ? t('members.bulkInvite.rowAlreadyMember', '이미 멤버')
      : r.status === 'already_invited' ? t('members.bulkInvite.rowAlreadyInvited', '이미 초대함')
        : r.status === 'invalid' ? t('members.bulkInvite.rowInvalid', '이메일 형식이 아님')
          : r.status === 'quota' ? t('members.bulkInvite.rowQuota', '자리 없음')
            : r.status === 'invited' ? t('members.bulkInvite.rowInvited', '보냄') : t('members.bulkInvite.rowOk', '보낼 수 있음');
    return `${r.email} — ${reason}`;
  };

  // 1단계 — 미리 보기(발송 0): 받는 주소·남은 자리를 확인창에 적는다(외부 발송은 확인을 받는다)
  const sendMemberInvite = async () => {
    if (!businessId || !inviteEmailList.length) return;
    setInviteBusy(true); setInviteError(null); setInviteResults(null);
    try {
      if (inviteEmailList.length > 20) {
        setInviteError(t('members.bulkInvite.tooMany', '한 번에 20명까지 초대할 수 있습니다.') as string);
        return;
      }
      const pv = await inviteMembersBulk(businessId, { emails: inviteEmailList, role: inviteAccess, dry_run: true, ...inviteOrgPayload() });
      const sendable = pv.sendable ?? pv.results.filter((r) => r.status === 'ok').length;
      if (sendable === 0) { setInviteResults(pv.results); setInviteError(t('members.bulkInvite.nothingToSend', '보낼 수 있는 주소가 없습니다.') as string); return; }
      const remaining = pv.remaining ?? null;
      if (remaining !== null && sendable > remaining) {
        setInviteResults(pv.results);
        setInviteError(t('members.bulkInvite.overQuota', '남은 자리는 {{remaining}}명인데 {{n}}명을 초대하려고 합니다. 요금제에서 멤버 자리를 늘리거나 인원을 줄여 주세요.', { remaining, n: sendable }) as string);
        return;
      }
      setInvitePreview({ emails: inviteEmailList, rows: pv.results, sendable, remaining });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('forbidden')) setInviteError(t('members.inviteErrForbidden', '초대 권한이 없습니다.') as string);
      else if (msg.includes('invalid_team') || msg.includes('invalid_department')) setInviteError(t('members.bulkInvite.errOrg', '부서·팀을 다시 골라 주세요.') as string);
      else if (msg.includes('invalid_invite_role')) setInviteError(t('members.bulkInvite.errRole', '권한을 다시 골라 주세요.') as string);
      else setInviteError(mapApiError(err, tErr));
    } finally { setInviteBusy(false); }
  };

  // 2단계 — 확인 뒤 실제 발송(서버도 자리를 다시 보고, 넘치면 한 통도 안 보낸다)
  const confirmMemberInvite = async () => {
    if (!businessId || !invitePreview) return;
    const emails = invitePreview.emails;
    setInvitePreview(null);
    setInviteBusy(true); setInviteError(null);
    try {
      const res = await inviteMembersBulk(businessId, { emails, role: inviteAccess, default_role: inviteRole.trim() || undefined, message: inviteMessage.trim() || undefined, ...inviteOrgPayload() });
      if (res.status === 422) {
        setInviteError(t('members.bulkInvite.overQuota', '남은 자리는 {{remaining}}명인데 {{n}}명을 초대하려고 합니다. 요금제에서 멤버 자리를 늘리거나 인원을 줄여 주세요.', { remaining: res.remaining ?? 0, n: res.sendable ?? emails.length }) as string);
        return;
      }
      const fresh = await listMembers(businessId);
      setMembers(fresh);
      const failed = res.results.filter((r) => r.status !== 'invited');
      if (failed.length === 0) {
        setInviteOpen(false); setInviteEmail(''); setInviteMessage(''); setInviteRole(''); setInviteOrg(null); setInviteResults(null);
      } else {
        setInviteResults(res.results);
        setInviteEmail(failed.map((r) => r.email).join(', '));
      }
    } catch (err: unknown) {
      setInviteError(mapApiError(err, tErr));
    } finally { setInviteBusy(false); }
  };
  const [cue, setCue] = useState<CueInfo | null>(null);
  // 운영 #303 — Cue 설정 조회 실패 여부. 빈 화면 대신 이유를 말하기 위한 것.
  const [cueLoadFailed, setCueLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 로컬 편집 상태
  const [brandName, setBrandName] = useState('');
  const [brandNameEn, setBrandNameEn] = useState('');
  const [brandTagline, setBrandTagline] = useState('');
  const [brandTaglineEn, setBrandTaglineEn] = useState('');
  const [brandLogoUrl, setBrandLogoUrl] = useState('');

  // 로고 업로드 단일 경로 — 파일 선택과 드래그드롭이 같은 코드를 쓴다(#232).
  const [logoDropOver, setLogoDropOver] = useState(false);
  const uploadLogoFile = useCallback(async (file?: File | null) => {
    if (!file || !user?.business_id) return;
    if (!file.type.startsWith('image/')) return;   // 이미지 외는 무시(로고 자리)
    // 워크스페이스 심볼 업로드 — 공개 서빙 endpoint (인증 없이 <img> 태그 로드 가능)
    const fd = new FormData();
    fd.append('file', file);
    const r = await apiFetch(`/api/businesses/${user.business_id}/symbol`, { method: 'POST', body: fd });
    const j = await r.json();
    if (j.success && j.data?.brand_logo_url) {
      setBrandLogoUrl(j.data.brand_logo_url);
      // saveBrand 호출 불필요 — 백엔드가 이미 brand_logo_url 갱신
    }
  }, [user?.business_id]);

  const [brandColor, setBrandColor] = useState('#F43F5E');

  const [legalName, setLegalName] = useState('');
  const [legalNameEn, setLegalNameEn] = useState('');
  const [legalEntityType, setLegalEntityType] = useState<string>('');
  const [taxId, setTaxId] = useState('');
  const [representative, setRepresentative] = useState('');
  const [representativeEn, setRepresentativeEn] = useState('');
  const [bizType, setBizType] = useState('');  // 세금계산서 업태 (운영 #32)
  const [bizItem, setBizItem] = useState('');  // 세금계산서 종목
  const [address, setAddress] = useState('');
  const [addressEn, setAddressEn] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');

  const [defaultLanguage, setDefaultLanguage] = useState<'ko' | 'en'>('ko');
  const [timezone, setTimezone] = useState('Asia/Seoul');

  // 초기 로드
  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [w, m, c] = await Promise.all([
          getWorkspace(businessId),
          listMembers(businessId).catch(() => []),
          // 운영 #303 — "설정이 안보이는데 어떻게 된건지 알려줘."
          //   여기서 실패를 삼키면 cue 가 null 로 남고, 아래 `tab === 'cue' && cue` 게이트가
          //   **탭을 통째로 빈 화면**으로 만든다. 사용자에겐 "기능이 사라진 것" 으로 보인다.
          //   실패 사실을 남겨 화면이 이유를 말하게 한다.
          getCueInfo(businessId).catch(() => 'error' as const),
        ]);
        if (cancelled) return;
        setWs(w);
        setMembers(m);
        setCue(c === 'error' ? null : c);
        setCueLoadFailed(c === 'error');
        setBrandName(w.brand_name || w.name || '');
        setBrandNameEn(w.brand_name_en || '');
        setBrandTagline(w.brand_tagline || '');
        setBrandTaglineEn(w.brand_tagline_en || '');
        setBrandLogoUrl(w.brand_logo_url || '');
        setBrandColor(w.brand_color || '#F43F5E');
        setLegalName(w.legal_name || '');
        setLegalNameEn(w.legal_name_en || '');
        setLegalEntityType(w.legal_entity_type || '');
        setTaxId(w.tax_id || '');
        setRepresentative(w.representative || '');
        setRepresentativeEn(w.representative_en || '');
        setBizType(w.biz_type || '');
        setBizItem(w.biz_item || '');
        setAddress(w.address || '');
        setAddressEn(w.address_en || '');
        setPhone(w.phone || '');
        setEmail(w.email || '');
        setWebsite(w.website || '');
        setDefaultLanguage((w.default_language as 'ko' | 'en') || 'ko');
        setTimezone(w.timezone || 'Asia/Seoul');
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [businessId]);

  const showEn = defaultLanguage === 'ko';

  // Save handlers
  // 사이클 N+22: brand 수정 후 AuthContext.user.workspaces 즉시 동기 — 좌측 사이드바
  // WorkspaceSwitcher 가 user.workspaces[active].brand_name 를 직접 읽으므로 새로고침 없이 반영.
  const saveBrand = useCallback(async (payload: Partial<Workspace>) => {
    if (!businessId) return;
    const updated = await updateBrand(businessId, payload);
    // 저장 응답에는 GET 이 붙이는 연관(owner·cueUser 등)이 없다 — 덧입힌다
    setWs((prev) => (prev ? { ...prev, ...updated } : updated));
    await refreshUser();
  }, [businessId, refreshUser]);

  const saveLegal = useCallback(async (payload: Partial<Workspace>) => {
    if (!businessId) return;
    const updated = await updateLegal(businessId, payload);
    // 저장 응답에는 GET 이 붙이는 연관(owner·cueUser 등)이 없다 — 덧입힌다
    setWs((prev) => (prev ? { ...prev, ...updated } : updated));
    await refreshUser();
  }, [businessId, refreshUser]);

  const saveSettings = useCallback(async (payload: Partial<Workspace>) => {
    if (!businessId) return;
    const updated = await updateSettings(businessId, payload);
    // 저장 응답에는 GET 이 붙이는 연관(owner·cueUser 등)이 없다 — 덧입힌다
    setWs((prev) => (prev ? { ...prev, ...updated } : updated));
    await refreshUser();
  }, [businessId, refreshUser]);

  const changeCueMode = useCallback(async (mode: 'auto' | 'draft') => {
    if (!businessId) return;
    await updateCue(businessId, { mode });
    const c = await getCueInfo(businessId);
    setCue(c);
  }, [businessId]);

  const togglePause = useCallback(async () => {
    if (!businessId || !cue) return;
    const nextPaused = !cue.paused;
    await updateCue(businessId, { paused: nextPaused });
    const c = await getCueInfo(businessId);
    setCue(c);
  }, [businessId, cue]);

  const usageRatio = useMemo(() => {
    if (!cue) return 0;
    const lim = cue.usage.limit;
    return lim != null && lim > 0 ? cue.usage.action_count / lim : 0;
  }, [cue]);

  // URL 기반 페이지 타이틀 — Secondary 메뉴 항목과 1:1 매칭
  const isPersonalScope = searchParams.get('scope') === 'personal';

  // 탭이 올린 헤더 액션. ★ 핸들러는 ref 에만 담는다 — state 에 담으면 자식이 onClick 을 매 렌더
  //   새로 만들 때마다 부모가 재렌더되고 자식이 다시 등록해 순환이 생긴다.
  const headerActionRef = useRef<(() => void) | null>(null);
  const [headerActionLabel, setHeaderActionLabel] = useState<string | null>(null);
  const [headerActionAdd, setHeaderActionAdd] = useState(false);
  const publishHeaderAction = useCallback((a: SettingsHeaderAction | null) => {
    headerActionRef.current = a ? a.onClick : null;
    const next = a ? a.label : null;
    setHeaderActionLabel((prev) => (prev === next ? prev : next));
    setHeaderActionAdd(!!a?.add);
  }, []);
  const headerActions = headerActionLabel ? (headerActionAdd ? (
    <AddActionButton tone="primary" size="sm" aria-label={headerActionLabel} title={headerActionLabel}
      onClick={() => headerActionRef.current?.()}>
      <CtaPlus /><span data-cta-label>{headerActionLabel}</span>
    </AddActionButton>
  ) : (
    <ActionButton tone="primary" size="sm" onClick={() => headerActionRef.current?.()}>
      {headerActionLabel}
    </ActionButton>
  )) : undefined;
  const pageTitle = useMemo<string>(() => {
    if (isMembersMode) return t('membersPage.title') as string;
    switch (tab) {
      case 'work-env':    return t('tabs.workEnv', '업무 환경') as string;
      case 'attendance':  return t('tabs.attendance', '근태 관리') as string;
      case 'payroll':     return t('tabs.payroll', '급여 설정') as string;
      case 'signatures':  return t('tabs.signatures', '서명 관리') as string;
      case 'storage':     return t('tabs.storage') as string;
      case 'plan':        return t('tabs.plan') as string;
      case 'public-page': return t('tabs.publicPage', '공개 페이지') as string;
      case 'permissions': return t('tabs.permissions') as string;
      case 'cue':         return t('tabs.cue') as string;
      case 'billing':     return t('tabs.billing', '청구') as string;
      case 'email':       return t('tabs.email', '자동 발송 메일') as string;
      // 활동 기록 — case 가 없어 «워크스페이스» 로 떨어졌다(2026-12-02 탭 이름 전수 점검). 메뉴 이름과 같은 키
      case 'activity':    return t('layout:nav.activityLog', '활동 기록') as string;
      case 'mail-accounts': return isPersonalScope
        ? t('tabs.myMailAccount', '내 메일 계정') as string
        : t('tabs.mailAccounts', '회사 메일함') as string;
      // 알림 설정은 언제나 내 것이다(워크스페이스 알림 설정 화면은 없다) — 메뉴·탭 이름 «내 알림» 과 맞춘다(2026-12-02).
      //   여는 주소에 ?scope=personal 이 붙지 않아 늘 «알림 설정» 으로 떨어져 탭 이름과 갈라져 있었다.
      case 'notifications': return t('tabs.myNotifications', '내 알림') as string;
      case 'data-export': return isPersonalScope
        ? t('tabs.myData', '내 데이터') as string
        : t('tabs.wsBackup', '워크스페이스 백업') as string;
      case 'brand':
      case 'legal':
      default:          return t('page.title') as string;  // brand/legal = "워크스페이스"
    }
  }, [isMembersMode, tab, t, isPersonalScope]);

  if (loading) {
    return (
      <PageShell title={pageTitle}>
        <Card>Loading...</Card>
      </PageShell>
    );
  }

  if (!businessId || !ws) {
    return (
      <PageShell title={pageTitle}>
        <Card>{error || 'No workspace'}</Card>
      </PageShell>
    );
  }

  return (
    <PageShell title={pageTitle} actions={headerActions}>
      <SettingsHeaderActionProvider value={publishHeaderAction}>
      {/* 시작 안내 — 설정의 첫 화면(사이드바 «설정» 이 여는 /business/settings = 워크스페이스 탭) 최상단.
          대시보드와 **같은 컴포넌트**다(docs/AI_AGENT_M3_DESIGN.md §3.3 — 배너를 새로 만들지 않는다). */}
      {tab === 'brand' && <OnboardingChecklist businessId={businessId} variant="settings" />}
      {tab === 'brand' && <SetupRunsLine businessId={businessId} isOwner={user?.business_role === 'owner'} />}
      {error && <ErrorBanner>{error}</ErrorBanner>}
      {/* mail-accounts 탭은 멤버도 개인 메일을 관리할 수 있어 admin 안내 배너 숨김 */}
      {/* 근태 관리·활동 기록은 owner/admin 이 관리한다(서버 isManager) — admin 에게 «관리자만» 배너를 띄우면 거짓이다(#424). */}
      {!isAdmin && tab !== 'mail-accounts' && !(isWsAdmin && (tab === 'attendance' || tab === 'activity' || tab === 'signatures' || tab === 'permissions'))
        && <InfoBanner>{t('messages.adminRequired')}</InfoBanner>}

      {/* 탭 UI 완전 제거 — 사이드바 설정 Secondary 에서 직접 섹션 접근.
         브랜드+법인정보는 `tab === 'brand'` OR `tab === 'legal'` 일 때 통합 렌더. */}

      {/* ─── BRAND + LEGAL (워크스페이스: 통합 렌더) ─── */}
      {(tab === 'brand' || tab === 'legal') && (
        <Card>
          <SectionTitle>{t('brand.sectionTitle')}</SectionTitle>
          <SectionDesc>{t('brand.sectionDesc')}</SectionDesc>

          <FieldGrid>
            <Field>
              <Label>{t('brand.name')}</Label>
              <AutoSaveField
                type="input"
                onSave={async () => { await saveBrand({ brand_name: brandName }); }}
              >
                <TextInput
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  placeholder={t('brand.namePlaceholder') || ''}
                  disabled={!isAdmin}
                />
              </AutoSaveField>
            </Field>

            {showEn && (
              <Field>
                <Label>
                  {t('brand.nameEn')}
                  <LabelHint>{t('brand.nameEnHint')}</LabelHint>
                </Label>
                <AutoSaveField
                  type="input"
                  onSave={async () => { await saveBrand({ brand_name_en: brandNameEn || null }); }}
                >
                  <TextInput
                    value={brandNameEn}
                    onChange={(e) => setBrandNameEn(e.target.value)}
                    placeholder={t('brand.nameEnPlaceholder') || ''}
                    disabled={!isAdmin}
                  />
                </AutoSaveField>
              </Field>
            )}

            <Field $full>
              <Label>{t('brand.tagline')}</Label>
              <AutoSaveField
                type="input"
                onSave={async () => { await saveBrand({ brand_tagline: brandTagline || null }); }}
              >
                <TextInput
                  value={brandTagline}
                  onChange={(e) => setBrandTagline(e.target.value)}
                  placeholder={t('brand.taglinePlaceholder') || ''}
                  disabled={!isAdmin}
                />
              </AutoSaveField>
            </Field>

            {showEn && (
              <Field $full>
                <Label>{t('brand.taglineEn')}</Label>
                <AutoSaveField
                  type="input"
                  onSave={async () => { await saveBrand({ brand_tagline_en: brandTaglineEn || null }); }}
                >
                  <TextInput
                    value={brandTaglineEn}
                    onChange={(e) => setBrandTaglineEn(e.target.value)}
                    disabled={!isAdmin}
                  />
                </AutoSaveField>
              </Field>
            )}

            <Field $full>
              <Label>{t('brand.logoUrl')}</Label>
              {/* #232 — 버튼만 있던 것을 드롭 가능하게. 이미지 파일을 이 영역에 떨어뜨려도 업로드된다. */}
              <LogoUploadRow
                $over={logoDropOver}
                onDragOver={(e) => { if (!isAdmin) return; e.preventDefault(); setLogoDropOver(true); }}
                onDragLeave={() => setLogoDropOver(false)}
                onDrop={(e) => {
                  if (!isAdmin) return;
                  e.preventDefault();
                  setLogoDropOver(false);
                  // 실패를 삼키지 않는다 — 네트워크 오류로 unhandled rejection 이 나면 원인이 안 보인다
                  uploadLogoFile(e.dataTransfer?.files?.[0]).catch(err => console.warn('[logo drop]', err));
                }}
              >
                {brandLogoUrl && <LogoPreview src={brandLogoUrl} alt="logo" />}
                <UploadLogoBtn
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => document.getElementById('ws-logo-input')?.click()}
                >
                  {brandLogoUrl ? t('brand.logoChange', '로고 변경') : t('brand.logoUpload', '로고 업로드')}
                </UploadLogoBtn>
                {brandLogoUrl && (
                  <UploadLogoBtn
                    type="button"
                    disabled={!isAdmin}
                    onClick={async () => { setBrandLogoUrl(''); await saveBrand({ brand_logo_url: null }); }}
                  >
                    {t('brand.logoRemove', '제거')}
                  </UploadLogoBtn>
                )}
                <input
                  id="ws-logo-input"
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    try { await uploadLogoFile(file); }
                    catch (err) { console.warn('[logo upload]', err); }
                    finally { e.target.value = ''; }
                  }}
                />
              </LogoUploadRow>
              {/* raw URL 인풋 제거 — 업로드/변경/제거 버튼으로 충분, 내부 심볼 API 경로 노출 방지 (2026-07-05) */}
            </Field>

            <Field>
              <Label>
                {t('brand.color')}
                <LabelHint>{t('brand.colorHint')}</LabelHint>
              </Label>
              <AutoSaveField
                type="input"
                debounceMs={500}
                onSave={async () => { await saveBrand({ brand_color: brandColor }); }}
              >
                <ColorRow>
                  <ColorSwatch
                    value={brandColor}
                    onChange={(e) => setBrandColor(e.target.value)}
                    disabled={!isAdmin}
                  />
                  <TextInput
                    style={{ flex: 1 }}
                    value={brandColor}
                    onChange={(e) => setBrandColor(e.target.value)}
                    placeholder="#F43F5E"
                    disabled={!isAdmin}
                  />
                </ColorRow>
              </AutoSaveField>
            </Field>
          </FieldGrid>
        </Card>
      )}
      {/* 브랜드 목록(회사 하나 · 브랜드 여럿 — docs/NAME_CARD_V2_DESIGN.md). 기본 브랜드 = 위 칸들 — 바뀌면 위 칸을 다시 읽는다 */}
      {(tab === 'brand' || tab === 'legal') && businessId && (
        <WorkspaceBrandsSection businessId={businessId} canEdit={isAdmin || user?.business_role === 'admin'}
          onDefaultChanged={() => { void getWorkspace(businessId).then((w) => { setWs(w); setBrandName(w.brand_name || w.name || ''); setBrandNameEn(w.brand_name_en || ''); setBrandTagline(w.brand_tagline || ''); setBrandTaglineEn(w.brand_tagline_en || ''); setBrandLogoUrl(w.brand_logo_url || ''); void refreshUser(); }).catch(() => undefined); }} />
      )}

      {/* ─── LEGAL ─── */}
      {(tab === 'brand' || tab === 'legal') && (
        <Card id="section-legal" $highlight={tab === 'legal'}>
          <SectionTitle>{t('legal.sectionTitle')}</SectionTitle>
          <SectionDesc>{t('legal.sectionDesc')}</SectionDesc>

          <FieldGrid>
            <Field>
              <Label>{t('legal.legalName')}</Label>
              <AutoSaveField type="input" onSave={async () => { await saveLegal({ legal_name: legalName || null }); }}>
                <TextInput
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  placeholder={t('legal.legalNamePlaceholder') || ''}
                  disabled={!isAdmin}
                />
              </AutoSaveField>
            </Field>

            {showEn && (
              <Field>
                <Label>{t('legal.legalNameEn')}</Label>
                <AutoSaveField type="input" onSave={async () => { await saveLegal({ legal_name_en: legalNameEn || null }); }}>
                  <TextInput
                    value={legalNameEn}
                    onChange={(e) => setLegalNameEn(e.target.value)}
                    placeholder={t('legal.legalNameEnPlaceholder') || ''}
                    disabled={!isAdmin}
                  />
                </AutoSaveField>
              </Field>
            )}

            <Field>
              <Label>{t('legal.entityType')}</Label>
              <AutoSaveField
                type="select"
                onSave={async () => { await saveLegal({ legal_entity_type: (legalEntityType as 'corporation' | 'individual' | 'llc' | 'other') || null }); }}
              >
                {(() => {
                  const entityOpts = [
                    { value: '', label: '—' },
                    { value: 'corporation', label: t('legal.entityTypeCorporation') },
                    { value: 'individual', label: t('legal.entityTypeIndividual') },
                    { value: 'llc', label: t('legal.entityTypeLlc') },
                    { value: 'other', label: t('legal.entityTypeOther') },
                  ];
                  return (
                    <PlanQSelect
                      value={entityOpts.find((o) => o.value === legalEntityType) || null}
                      onChange={(opt) => {
                        const v = (opt as { value: string } | null)?.value ?? '';
                        setLegalEntityType(v);
                      }}
                      options={entityOpts}
                      isDisabled={!isAdmin}
                      size="sm"
                    />
                  );
                })()}
              </AutoSaveField>
            </Field>

            <Field>
              <Label>{t('legal.taxId')}</Label>
              <AutoSaveField type="input" onSave={async () => { await saveLegal({ tax_id: taxId || null }); }}>
                <TextInput
                  value={taxId}
                  onChange={(e) => setTaxId(e.target.value)}
                  placeholder={t('legal.taxIdPlaceholder') || ''}
                  disabled={!isAdmin}
                />
              </AutoSaveField>
            </Field>

            <Field>
              <Label>{t('legal.representative')}</Label>
              <AutoSaveField type="input" onSave={async () => { await saveLegal({ representative: representative || null }); }}>
                <TextInput value={representative} onChange={(e) => setRepresentative(e.target.value)} disabled={!isAdmin} />
              </AutoSaveField>
            </Field>

            {/* 세금계산서 공급자 업태/종목 (운영 #32) */}
            <Field>
              <Label>{t('legal.bizType')}</Label>
              <AutoSaveField type="input" onSave={async () => { await saveLegal({ biz_type: bizType || null }); }}>
                <TextInput value={bizType} onChange={(e) => setBizType(e.target.value)} placeholder={t('legal.bizTypePh')} disabled={!isAdmin} />
              </AutoSaveField>
            </Field>
            <Field>
              <Label>{t('legal.bizItem')}</Label>
              <AutoSaveField type="input" onSave={async () => { await saveLegal({ biz_item: bizItem || null }); }}>
                <TextInput value={bizItem} onChange={(e) => setBizItem(e.target.value)} placeholder={t('legal.bizItemPh')} disabled={!isAdmin} />
              </AutoSaveField>
            </Field>

            {showEn && (
              <Field>
                <Label>{t('legal.representativeEn')}</Label>
                <AutoSaveField type="input" onSave={async () => { await saveLegal({ representative_en: representativeEn || null }); }}>
                  <TextInput value={representativeEn} onChange={(e) => setRepresentativeEn(e.target.value)} disabled={!isAdmin} />
                </AutoSaveField>
              </Field>
            )}

            <Field $full>
              <Label>{t('legal.address')}</Label>
              <AutoSaveField type="input" onSave={async () => { await saveLegal({ address: address || null }); }}>
                <TextInput value={address} onChange={(e) => setAddress(e.target.value)} disabled={!isAdmin} />
              </AutoSaveField>
            </Field>

            {showEn && (
              <Field $full>
                <Label>{t('legal.addressEn')}</Label>
                <AutoSaveField type="input" onSave={async () => { await saveLegal({ address_en: addressEn || null }); }}>
                  <TextInput value={addressEn} onChange={(e) => setAddressEn(e.target.value)} disabled={!isAdmin} />
                </AutoSaveField>
              </Field>
            )}

            <Field>
              <Label>{t('legal.phone')}</Label>
              <AutoSaveField type="input" onSave={async () => { await saveLegal({ phone: phone || null }); }}>
                <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} disabled={!isAdmin} />
              </AutoSaveField>
            </Field>

            <Field>
              <Label>{t('legal.email')}</Label>
              <AutoSaveField type="input" onSave={async () => { await saveLegal({ email: email || null }); }}>
                <TextInput value={email} onChange={(e) => setEmail(e.target.value)} disabled={!isAdmin} />
              </AutoSaveField>
            </Field>

            <Field $full>
              <Label>{t('legal.website')}</Label>
              <AutoSaveField type="input" onSave={async () => { await saveLegal({ website: website || null }); }}>
                <TextInput value={website} onChange={(e) => setWebsite(e.target.value)} disabled={!isAdmin} />
              </AutoSaveField>
            </Field>
          </FieldGrid>
        </Card>
      )}

      {/* 워크스페이스 삭제 — 일반(브랜드) 탭 맨 아래 Danger Zone. 대표만(서버 preflight 403 이면 안 그린다) */}
      {/* 멤버 참여(도메인·참여 코드) — 대표만(서버 403 이면 안 그린다) */}
      {(tab === 'brand' || tab === 'legal') && businessId && user?.business_role === 'owner' && <JoinSettingsCard businessId={businessId} />}
      {(tab === 'brand' || tab === 'legal') && businessId && user?.business_role === 'owner' && (
        <WorkspaceDeletionSection businessId={businessId} />
      )}

      {/* ─── WORK ENV: 언어·타임존 + 업무 관리 통합 ─── */}
      {/* 활동 기록 (Irene 2026-08-31) — 기록은 이미 쌓이고 있었는데 볼 화면이 없었다 */}
      {tab === 'activity' && (
        <Card>
          <ActivityLogSection businessId={businessId} />
        </Card>
      )}
      {/* 서명 관리 — 워크스페이스의 받은·보낸 서명 요청 전체(요청자·상태·회차). owner/admin(서버 owner_only 와 같은 술어) */}
      {tab === 'signatures' && businessId && isWsAdmin && <SignatureManageSection businessId={businessId} />}
      {/* 급여 설정 — 기능 켜기·끄기 + 급여 담당자 한 곳(2026-10-20 Irene «관리자가 설정하고 관리하는 메뉴는 왜 없어?»).
          예전엔 업무 환경(켜기)과 권한(담당자)에 흩어져 찾을 수 없었다. 켜고 끄기·지정은 owner 만(docs/PAYROLL_DESIGN.md §2.1). */}
      {tab === 'payroll' && businessId && (
        <>
          <ModulesSection businessId={businessId} />
          <PayrollManagersSection businessId={businessId} />
          {user?.modules?.payroll && (
            <Card>
              <SectionTitle>{t('payrollSettings.openTitle', '급여 화면')}</SectionTitle>
              <SectionDesc>{t('payrollSettings.openDesc', '월별 급여 회차·급여 대상자·지급/공제 항목은 급여 화면에서 관리합니다.')}</SectionDesc>
              <ActionButton tone="secondary" size="sm" data-testid="payroll-settings-open" onClick={() => navigate('/payroll')}>
                {t('payrollSettings.open', '급여 화면 열기')}
              </ActionButton>
            </Card>
          )}
        </>
      )}
      {tab === 'work-env' && (
        <Card>
          <SectionTitle>{t('language.sectionTitle')}</SectionTitle>
          <SectionDesc>{t('language.sectionDesc')}</SectionDesc>

          <FieldGrid>
            <Field>
              <Label>
                {t('language.defaultLanguage')}
                <LabelHint>{t('language.defaultLanguageHint')}</LabelHint>
              </Label>
              <AutoSaveField
                type="select"
                onSave={async () => { await saveSettings({ default_language: defaultLanguage }); }}
              >
                {(() => {
                  const langOpts = [
                    { value: 'ko', label: t('language.languageKo') },
                    { value: 'en', label: t('language.languageEn') },
                  ];
                  return (
                    <PlanQSelect
                      value={langOpts.find((o) => o.value === defaultLanguage) || null}
                      onChange={(opt) => {
                        const v = (opt as { value: string } | null)?.value as 'ko' | 'en' | undefined;
                        if (v) setDefaultLanguage(v);
                      }}
                      options={langOpts}
                      isDisabled={!isAdmin}
                      size="sm"
                    />
                  );
                })()}
              </AutoSaveField>
            </Field>

          </FieldGrid>
        </Card>
      )}

      {/* 타임존은 업무 환경 탭 내부에서 함께 렌더링 */}
      {tab === 'work-env' && (
        <WorkspaceTimezoneSection
          businessId={businessId}
          isAdmin={isAdmin}
          timezone={timezone}
          setTimezone={setTimezone}
          saveSettings={saveSettings}
        />
      )}

      {/* 업무 관리 (주간 자동 확정 등) — 업무 환경 탭에 함께 통합 */}
      {tab === 'work-env' && businessId && (
        <WorkManagementSettings businessId={businessId} isAdmin={isAdmin} />
      )}

      {/* ─── STORAGE (외부 클라우드 연동) ─── */}
      {tab === 'storage' && businessId && (
        <>
          <StorageSettings businessId={businessId} />
          {/* AI 앱(ChatGPT·Claude) 메일 읽기 스위치 — owner/admin(설계 docs/AI_AGENT_M3_DESIGN.md §11) */}
          {(isAdmin || user?.business_role === 'admin') && <AiAgentPolicySection businessId={businessId} />}
          {/* 서버 연결 열쇠(상황판) — 대표만(서버 GET 403 이면 안 그려진다 · docs/BOARD_SERVICE_KEY_DESIGN.md) */}
          <ServiceKeySection businessId={businessId} />
          <ApiTokenSection businessId={businessId} />
        </>
      )}

      {/* ─── PLAN (구독 플랜) ─── */}
      {tab === 'plan' && businessId && (
        <PlanSettings businessId={businessId} />
      )}

      {/* ─── PERMISSIONS (워크스페이스 권한 토글 3축) ─── */}
      {/* #208 — 휴가 승인·팀 현황·통계는 **워크스페이스 관리자 영역**이다.
          내 출퇴근·내 휴가(개인)와 성격이 달라 한 페이지에 탭으로 묶으면 둘 다 어정쩡해진다. */}
      {tab === 'attendance' && businessId && (
        <AttendanceAdminSettings businessId={businessId} />
      )}
      {/* 공개 페이지 — 고객에게 주는 우리 회사 페이지(docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §7 ②). 고치는 것은 오너, 멤버는 보기·주소 복사 */}
      {tab === 'public-page' && businessId && (
        <WorkspacePageSettings businessId={businessId} isOwner={isAdmin} />
      )}
      {tab === 'permissions' && businessId && (
        <PermissionsSettings businessId={businessId} canEdit={isWsAdmin} canEditPolicy={isAdmin} />
      )}

      {/* ─── BILLING (Q Bill 설정 — 발신자/입금계좌/청구서 기본값) ─── */}
      {tab === 'billing' && businessId && (
        <BillingSettings businessId={businessId} isOwner={isAdmin} />
      )}

      {/* ─── EMAIL (Phase E placeholder) ─── */}
      {tab === 'email' && businessId && (
        <EmailSettings businessId={businessId} isOwner={isAdmin} />
      )}

      {/* ─── Q MAIL ACCOUNTS (Q mail M1 — 메일 계정 IMAP/SMTP 등록) ─── */}
      {tab === 'mail-accounts' && businessId && (
        <EmailAccountSettings />
      )}

      {/* ─── DATA EXPORT (#63 개인 자료 / 워크스페이스 백업 내보내기) ─── */}
      {tab === 'data-export' && businessId && (
        <DataExportSettings businessId={businessId} isOwner={isAdmin} />
      )}

      {/* ─── NOTIFICATIONS (Phase E placeholder) ─── */}
      {tab === 'notifications' && businessId && (
        <NotificationSettings businessId={businessId} isOwner={isAdmin} />
      )}

      {/* ─── MEMBERS ─── */}
      {tab === 'members' && canSeeClientList && (
        <PeopleToggleRow>
          <SegmentedToggle role="tablist" aria-label={t('membersPage.title') as string}>
            <SegmentedBtn type="button" role="tab" aria-selected={peopleView === 'members'} $active={peopleView === 'members'}
              data-testid="people-tab-members" onClick={() => setPeopleView('members')}>
              {t('membersPage.tabMembers', '멤버')}
            </SegmentedBtn>
            <SegmentedBtn type="button" role="tab" aria-selected={peopleView === 'clients'} $active={peopleView === 'clients'}
              data-testid="people-tab-clients" onClick={() => setPeopleView('clients')}>
              {t('membersPage.tabClients', '고객')}
            </SegmentedBtn>
            {isWsAdmin && (
              <SegmentedBtn type="button" role="tab" aria-selected={peopleView === 'requests'} $active={peopleView === 'requests'}
                data-testid="people-tab-requests" onClick={() => setPeopleView('requests')}>
                {t('membersPage.tabRequests', '참여 신청')}{joinPending > 0 ? ` ${joinPending}` : ''}
              </SegmentedBtn>
            )}
          </SegmentedToggle>
        </PeopleToggleRow>
      )}
      {tab === 'members' && peopleView === 'clients' && canSeeClientList && <SalePage embedded />}
      {tab === 'members' && peopleView === 'requests' && businessId && <JoinRequestsPanel businessId={businessId} />}
      {tab === 'members' && (peopleView === 'members' || (!canSeeClientList && peopleView !== 'requests')) && (
        <>
          <Card>
            <SectionHeaderRow>
              <div>
                <SectionTitle>{t('members.sectionTitle')}</SectionTitle>
                <SectionDesc>{t('members.sectionDesc')}</SectionDesc>
              </div>
              <MemberHeaderActions>
              {/* 역할 관리 — 프로젝트·멤버에서 고르는 역할 목록(추가는 멤버 이상, 이름 변경·삭제는 관리자) */}
              <ActionButton tone="secondary" size="sm" data-testid="settings-role-manage-open"
                onClick={() => setRoleManageOpen(true)}>
                {t('members.roleManage', '역할 관리')}
              </ActionButton>
              {/* 전체 멤버에게 메일 — 우리 메일 작성창에 수락한 사람 멤버 주소를 채워 연다(새 발송 경로 없음 · 2026-11-16) */}
              {allMemberEmails.length > 0 && (
                <ActionButton tone="secondary" size="sm" data-testid="settings-mail-all-members"
                  onClick={() => void openMailCompose(allMemberEmails, { bizId: Number(businessId || 0), qmailLevel: user?.menu_levels?.qmail })}>
                  {t('members.mailAll', '전체 멤버에게 메일')}
                </ActionButton>
              )}
              {/* 공지 보내기 — «전체» 대화방에 공지(핀·알림·읽음 확인). 대표·관리자만(services/team_channel · 2026-11-16) */}
              {canAnnounce && (
                <ActionButton tone="secondary" size="sm" data-testid="settings-announce-open" onClick={() => setAnnounceOpen(true)}>
                  {t('members.announce', '공지 보내기')}
                </ActionButton>
              )}
              {isAdmin && !inviteOpen && (
                <InvitePrimaryBtn type="button" onClick={() => { setInviteOpen(true); setInviteError(null); }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                    <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                  {t('members.inviteBtn', '멤버 초대')}
                </InvitePrimaryBtn>
              )}
              </MemberHeaderActions>
            </SectionHeaderRow>

            {isAdmin && inviteOpen && (
              <InviteBox>
                <InviteInputRow>
                  {/* draft-exempt: 보내기 전 확인창까지 한 화면에서 끝나는 주소 목록 — 쓰다 만 글이 아니다 */}
                  <InviteEmailSlot>
                    <RecipientInput value={inviteEmail} onChange={setInviteEmail} data-testid="invite-emails"
                      placeholder={t('members.bulkInvite.placeholderChips', '초대할 이메일 — 입력하고 Enter·쉼표') as string} />
                  </InviteEmailSlot>
                  <InviteRoleSlot>
                    <RolePicker bizId={businessId} dict={roleDict.dict} onDictAdd={roleDict.add} size="md"
                      placeholder={t('members.defaultRolePlaceholder', '기본 역할') as string}
                      value={inviteRole || null} onChange={(v) => setInviteRole(v || '')} testId="invite-role" />
                  </InviteRoleSlot>
                </InviteInputRow>
                <InviteInputRow>
                  <InviteRoleSlot data-testid="invite-access">
                    <PlanQSelect
                      value={accessOptions.find((o) => o.value === inviteAccess) || accessOptions[0]}
                      onChange={(opt) => setInviteAccess(((opt as { value: 'member' | 'admin' } | null)?.value) ?? 'member')}
                      options={accessOptions}
                      size="sm"
                    />
                  </InviteRoleSlot>
                </InviteInputRow>
                {inviteOrgOptions.length > 0 && (
                  <InviteInputRow>
                    <InviteRoleSlot data-testid="invite-org">
                      <PlanQSelect
                        value={inviteOrgOptions.find((o) => o.value === inviteOrg) || null}
                        onChange={(opt) => setInviteOrg(((opt as { value: string } | null)?.value) ?? null)}
                        options={inviteOrgOptions}
                        isClearable
                        placeholder={t('members.bulkInvite.orgPlaceholder', '부서·팀 (선택)') as string}
                        size="sm"
                      />
                    </InviteRoleSlot>
                  </InviteInputRow>
                )}
                {/* draft-exempt: 확인창까지 한 화면에서 끝나는 초대 메일 문구 */}
                <InviteMessage rows={2} maxLength={500} value={inviteMessage} onChange={(e) => setInviteMessage(e.target.value)} data-testid="invite-message"
                  placeholder={t('members.bulkInvite.messagePlaceholder', '함께 보낼 말 (선택) — 초대 메일에 그대로 실립니다') as string} />
                <InviteHintText>{t('members.inviteHint', '받은 사람이 초대 메일의 링크로 가입(이미 계정이 있으면 로그인)하면 바로 팀원이 됩니다. 링크는 30일 동안 열립니다.')}</InviteHintText>
                {inviteError && <InviteError>{inviteError}</InviteError>}
                {inviteResults && inviteResults.length > 0 && (
                  <InviteResultList data-testid="invite-results">
                    {inviteResults.map((r) => <InviteResultItem key={r.email} $ok={r.status === 'invited' || r.status === 'ok'}>{inviteRowText(r)}</InviteResultItem>)}
                  </InviteResultList>
                )}
                <InviteActionRow>
                  <InviteCancel type="button" onClick={() => { setInviteOpen(false); setInviteEmail(''); setInviteMessage(''); setInviteRole(''); setInviteAccess('member'); setInviteError(null); setInviteOrg(null); setInviteResults(null); }}>
                    {t('members.inviteCancel', '취소')}
                  </InviteCancel>
                  <InviteSubmit type="button" data-testid="invite-submit" disabled={inviteBusy || !inviteEmailList.length} onClick={() => void sendMemberInvite()}>
                    {inviteBusy ? t('members.inviteSending', '전송 중...') : t('members.inviteSend', '초대 보내기')}
                  </InviteSubmit>
                </InviteActionRow>
              </InviteBox>
            )}
            {/* 외부 발송은 확인을 받는다 — 받는 주소를 그대로 적는다(CLAUDE.md «외부 발송은 확인을 받는다») */}
            <ConfirmDialog
              isOpen={!!invitePreview}
              onClose={() => setInvitePreview(null)}
              onConfirm={() => void confirmMemberInvite()}
              title={t('members.bulkInvite.confirmTitle', '초대 메일을 보낼까요?') as string}
              message={invitePreview ? [
                t('members.bulkInvite.confirmLead', '아래 {{n}}명에게 초대 메일을 보냅니다.', { n: invitePreview.sendable }) as string,
                inviteAccess === 'admin'
                  ? t('members.bulkInvite.confirmAdmin', '관리자 권한으로 초대합니다 — 수락하면 바로 관리자입니다.') as string
                  : t('members.bulkInvite.confirmMember', '멤버 권한으로 초대합니다.') as string,
                ...invitePreview.rows.filter((r) => r.status === 'ok').map((r) => `· ${r.email}`),
                ...(inviteMessage.trim() ? [t('members.bulkInvite.confirmMessage', '함께 보낼 말: {{m}}', { m: inviteMessage.trim() }) as string] : []),
                ...(invitePreview.rows.some((r) => r.status !== 'ok')
                  ? [t('members.bulkInvite.confirmSkipped', '보내지 않는 주소: {{list}}', { list: invitePreview.rows.filter((r) => r.status !== 'ok').map(inviteRowText).join(', ') }) as string]
                  : []),
                invitePreview.remaining === null
                  ? ''
                  : t('members.bulkInvite.confirmSeats', '보낸 뒤 남는 자리 {{n}}명', { n: invitePreview.remaining - invitePreview.sendable }) as string,
              ].filter(Boolean).join('\n') : ''}
              confirmText={t('members.bulkInvite.confirmSend', '보내기') as string}
              cancelText={t('members.inviteCancel', '취소') as string}
              variant="info"
            />

            {members.length === 0 && <div style={{ color: '#94a3b8', fontSize: '0.8125rem' }}>{t('members.emptyMembers')}</div>}
            {members.map((m) => {
              const isAi = m.role === 'ai' || !!m.user?.is_ai;
              const isPending = !m.user_id && !!m.invite_email;
              // 워크스페이스 표시명(BusinessMember.name) 우선 — 계정명 직접 렌더는 표시명 누출
              //   (memory feedback_member_display_name_on_lists · 백엔드가 user.display_name 을 채워 내려준다)
              const shownName = isPending ? (m.invite_email || '') : memberDisplayName(m.user, i18n.language);
              const firstLetter = (shownName || '?').charAt(0).toUpperCase();
              // 역할 글자는 권한 표와 한 벌 — 오너 / 관리자 / 멤버 (2026-10-23: 옛 글자는 owner 를 «관리자», admin 을 «멤버» 로 보였다)
              const effRole = isPending && m.invited_role === 'admin' ? 'admin' : m.role;   // 수락 전 행은 초대 때 고른 권한으로
              const roleLabel = effRole === 'owner'
                ? t('members.roleOwner', '오너')
                : effRole === 'admin'
                  ? t('members.roleAdmin')
                  : m.role === 'ai'
                    ? t('members.roleAi')
                    : t('members.roleMember');
              const subLine = isAi
                ? t('members.cueCardDesc')
                : isPending
                  ? t('members.pendingInvite', '초대 대기 중')
                  // 2026-11-12 — 20~30명에선 이름만으로 못 가른다: 조직 화면에서 정한 팀(없으면 부서)·직책을 먼저.
                  //   직책은 드로어와 같은 정본(멤버 행 job_title → 계정 job_title). 둘 다 없으면 이메일.
                  : ([
                      (() => { const u = m.team || m.department; return u ? ((i18n.language.startsWith('en') && u.name_en) || u.name) : null; })(),
                      m.job_title || m.user?.job_title,
                    ].filter(Boolean).join(' · ') || m.user?.email || '');
              return (
                <MemberRow key={m.id} $ai={isAi} $clickable={!isAi}
                  onClick={() => { if (!isAi) openMember(selectedMemberId === m.id ? null : m.id); }}>
                  <Avatar $ai={isAi}>{isAi ? 'C' : firstLetter}</Avatar>
                  <MemberInfo>
                    <MemberNameRow>
                      <MemberName>{shownName || t('members.pendingInvite', '초대 대기 중')}</MemberName>
                      {!isAi && !isPending && m.user?.organization && <MemberOrg>· {m.user.organization}</MemberOrg>}
                    </MemberNameRow>
                    <MemberEmail>{subLine}</MemberEmail>
                  </MemberInfo>
                  {!isAi && m.default_role && <DefaultRoleBadge>{m.default_role}</DefaultRoleBadge>}
                  <RoleBadge $role={effRole}>{roleLabel}</RoleBadge>
                </MemberRow>
              );
            })}
            {/* 나간 멤버 — 남은 일(퇴사 인수인계). 멤버 수가 바뀌면(내보낸 직후) 다시 읽는다 */}
            {isAdmin && businessId && (
              <DepartedMembersSection key={`departed-${members.length}`} businessId={businessId} candidates={handoverCandidates} />
            )}
          </Card>
          {announceOpen && businessId && (
            <AnnounceModal businessId={Number(businessId)} onClose={() => setAnnounceOpen(false)}
              onDone={(r) => { setAnnounceOpen(false); if (r.conversation_id) navigate(`/talk?conv=${r.conversation_id}`); }} />
          )}
          <RoleManageModal open={roleManageOpen} onClose={() => setRoleManageOpen(false)}
            bizId={businessId} dict={roleDict.dict} canManage={isWsAdmin}
            onChanged={() => { void roleDict.reload(); void listMembers(businessId).then(setMembers).catch(() => {}); }} />

          {/* 멤버 상세 드로어 */}
          {/* ★ 2026-10-22 — 우측 패널 표준(DetailDrawer: 480 폭·폰 규칙·뒤로 가기=닫기)으로 올렸다(Fable 판정 5).
              전엔 styled.aside 를 직접 그려 그 계약 밖이었다. 늘 마운트하고 open 으로 여닫는다(뒤로 가기 칸이 엇갈리지 않게). */}
          <DetailDrawer open={selectedMemberId != null && members.some((m) => m.id === selectedMemberId)}
            onClose={() => openMember(null)} ariaLabel={t('members.drawer.title', '멤버 상세') as string}>
          {selectedMemberId != null && (() => {
            const target = members.find((m) => m.id === selectedMemberId);
            if (!target) return null;
            const isSelf = target.user_id != null && String(target.user_id) === String(user?.id);
            // 내가 유일한 (활성) 오너 — 내려놓기·나가기 대신 «소유권 넘기기» 를 보인다. 서버 마지막 오너 보호(409)와 같은 술어
            const soleOwnerSelf = isSelf && String(target.role) === 'owner' && user?.business_role === 'owner'
              && !members.some((m) => m.id !== target.id && m.user_id && String(m.role) === 'owner');
            const selfTransferOpts = soleOwnerSelf
              ? handoverCandidates.filter((c) => String(c.user_id) !== String(user?.id)).map((c) => ({ value: c.user_id, label: c.name }))
              : [];
            const canEditHours = isSelf || isAdmin;
            const isPending = !target.user_id && !!target.invite_email;
            const u = target.user;
            // 드로어도 리스트와 같은 워크스페이스 표시명을 쓴다 — 한 화면에서 리스트는 표시명,
            //   드로어는 계정명이면 같은 사람이 두 이름으로 보인다 (계정 이메일·최근 로그인은 아래 별도 표시).
            const targetName = isPending ? (target.invite_email || '') : memberDisplayName(u, i18n.language);
            const lastActive = u?.last_active_at || u?.last_login_at;
            const fmtLastLogin = lastActive ? formatDayTime(lastActive, { year: 'always' }) : '—';
            return (
              <>
                <DetailDrawer.Header onClose={() => openMember(null)}>
                  <MemberPanelTitle>{t('members.drawer.title', '멤버 상세')}</MemberPanelTitle>
                </DetailDrawer.Header>
                <DetailDrawer.Body>
                    <DrawerHeadRow>
                      <Avatar $ai={false} style={{ width: 56, height: 56, fontSize: '1.375rem' }}>
                        {(targetName || '?').charAt(0).toUpperCase()}
                      </Avatar>
                      <DrawerHeadText>
                        <DrawerName>{targetName}</DrawerName>
                        {!isPending && u?.job_title && <DrawerSub>{u.job_title}{u.organization ? ` · ${u.organization}` : ''}</DrawerSub>}
                        {isPending && <DrawerPendingNote>{t('members.pendingNote', '초대 수락 후 프로필이 표시됩니다.')}</DrawerPendingNote>}
                      </DrawerHeadText>
                      {!isPending && target.user_id && businessId && <MemberCardButton businessId={businessId} userId={Number(target.user_id)} onOpen={setCardUserId} />}
                      {!isPending && target.user_id && businessId && <DirectMessageButton businessId={businessId} userId={Number(target.user_id)} targetRole={target.role} />}
                      <RoleBadge $role={target.role}>
                        {target.role === 'owner' ? t('members.roleOwner', '오너') : target.role === 'admin' ? t('members.roleAdmin') : target.role === 'ai' ? t('members.roleAi') : t('members.roleMember')}
                      </RoleBadge>
                    </DrawerHeadRow>

                    {!isPending && (
                      <>
                        <DrawerSection>
                          <DrawerSectionTitle>{t('members.drawer.profile', '프로필')}</DrawerSectionTitle>
                          <DrawerSectionHint>{t('members.drawer.profileHint', '본인만 수정 가능합니다.')}</DrawerSectionHint>
                          <DrawerInfoGrid>
                            <DrawerInfoLabel>{t('members.drawer.email', '이메일')}</DrawerInfoLabel>
                            <DrawerInfoValue><EmailLink email={u?.email} empty="—" /></DrawerInfoValue>
                            <DrawerInfoLabel>{t('members.drawer.phone', '전화')}</DrawerInfoLabel>
                            <DrawerInfoValue>{u?.phone || '—'}</DrawerInfoValue>
                            <DrawerInfoLabel>{t('members.drawer.jobTitle', '직책')}</DrawerInfoLabel>
                            {/* 조직(설정 > 조직)에서 정한 직책이 정본이다 — 없을 때만 계정 프로필 값 */}
                            <DrawerInfoValue>{target.job_title || u?.job_title || '—'}</DrawerInfoValue>
                            <DrawerInfoLabel>{t('members.drawer.organization', '소속')}</DrawerInfoLabel>
                            <DrawerInfoValue>{u?.organization || '—'}</DrawerInfoValue>
                            {u?.expertise && <>
                              <DrawerInfoLabel>{t('members.drawer.expertise', '전문분야')}</DrawerInfoLabel>
                              <DrawerInfoValue>{u.expertise}</DrawerInfoValue>
                            </>}
                            {u?.timezone && <>
                              <DrawerInfoLabel>{t('members.drawer.timezone', '타임존')}</DrawerInfoLabel>
                              <DrawerInfoValue>{u.timezone}</DrawerInfoValue>
                            </>}
                          </DrawerInfoGrid>
                          {/* 급여·계약 — 기능이 켜져 있고 급여 관리자일 때만(docs/PAYROLL_DESIGN.md §9). 새 화면 없이 대상자 탭으로 */}
                          {user?.modules?.payroll && user?.can_manage_payroll && target.user_id && (
                            <PayrollLink type="button" data-testid="member-payroll-link"
                              onClick={() => tabStore.openInNewTab(`/payroll?tab=people&user=${target.user_id}`)}>
                              {t('members.drawer.payrollContracts', '계약 이력 보기')}
                            </PayrollLink>
                          )}
                          {u?.bio && <DrawerBioBox>{u.bio}</DrawerBioBox>}
                        </DrawerSection>

                        <DrawerSection>
                          <DrawerSectionTitle>{t('members.drawer.workspace', '워크스페이스 정보')}</DrawerSectionTitle>
                          <DrawerInfoGrid>
                            {/* ★ 2026-09-21 — 조직 소속을 여기서도 본다. Irene: *"개인 멤버관리에 워크스페이스 정보에
                                기본역할만 나오는데 여기 조직내용이 동기화되어야지."* 값은 멤버 목록 응답 한 곳
                                (설정 > 조직이 쓰는 같은 컬럼)에서 온다 — 따로 모으지 않는다. */}
                            <DrawerInfoLabel>{t('members.drawer.department', '부서')}</DrawerInfoLabel>
                            <DrawerInfoValue data-testid="member-drawer-department">
                              {target.department
                                ? <>{(i18n.language?.startsWith('en') && target.department.name_en) || target.department.name}
                                    {target.department.lead_user_id != null && target.department.lead_user_id === target.user_id
                                      && <> · {t('members.drawer.deptLead', '부서장')}</>}</>
                                : t('members.drawer.unassigned', '미배정')}
                            </DrawerInfoValue>
                            <DrawerInfoLabel>{t('members.drawer.team', '팀')}</DrawerInfoLabel>
                            <DrawerInfoValue data-testid="member-drawer-team">
                              {target.team
                                ? <>{(i18n.language?.startsWith('en') && target.team.name_en) || target.team.name}
                                    {target.team.lead_user_id != null && target.team.lead_user_id === target.user_id
                                      && <> · {t('members.drawer.teamLead', '팀장')}</>}</>
                                : '—'}
                            </DrawerInfoValue>
                            <DrawerInfoLabel>{t('members.drawer.defaultRole', '기본 역할')}</DrawerInfoLabel>
                            <DrawerInfoValue>
                              {isAdmin ? (
                                <DefaultRoleField key={target.id} businessId={businessId} memberId={target.id}
                                  value={target.default_role || null} dict={roleDict.dict} onDictAdd={roleDict.add}
                                  onManage={isWsAdmin ? () => setRoleManageOpen(true) : undefined}
                                  onSaved={async () => { setMembers(await listMembers(businessId)); }} />
                              ) : (
                                <span>{target.default_role || '—'}</span>
                              )}
                            </DrawerInfoValue>
                            <DrawerInfoLabel>{t('members.drawer.joinedAt', '참여일')}</DrawerInfoLabel>
                            <DrawerInfoValue>{target.joined_at ? formatDay(target.joined_at, { year: 'always' }) : '—'}</DrawerInfoValue>
                            <DrawerInfoLabel>{t('members.drawer.lastLogin', '마지막 활동')}</DrawerInfoLabel>
                            <DrawerInfoValue>{fmtLastLogin}</DrawerInfoValue>
                          </DrawerInfoGrid>
                        </DrawerSection>

                        {/* 연결 프로젝트 · 업무 · 히스토리 — 보는 사람이 볼 수 있는 것만(서버 overview, Fable 판정 5) */}
                        {businessId && target.user_id && (
                          <MemberLinks key={`member-links-${target.user_id}`} businessId={businessId} userId={Number(target.user_id)}
                            canSeeActivity={isAdmin} />
                        )}

                        <DrawerSection>
                          <DrawerSectionTitle>{t('members.drawer.workHours', '가용시간')}</DrawerSectionTitle>
                          <DrawerSectionHint>
                            {canEditHours
                              ? t('members.drawer.workHoursHint', '본인 또는 관리자가 조정할 수 있습니다. 업무 배정/예측 계산에 사용됩니다.')
                              : t('members.drawer.workHoursReadOnly', '본인 또는 관리자만 수정할 수 있습니다.')}
                          </DrawerSectionHint>
                          <WorkHoursForm>
                            <WorkHoursField>
                              <WorkHoursLabel>{t('members.drawer.dailyHours', '하루 업무 시간')}</WorkHoursLabel>
                              <WorkHoursNumber
                                type="number" min="0" max="24" step="0.5"
                                disabled={!canEditHours}
                                defaultValue={Number(target.daily_work_hours ?? 8)}
                                onBlur={(e) => saveWorkHours(target.id, { daily_work_hours: Number(e.target.value) })}
                              />
                              <WorkHoursUnit>h</WorkHoursUnit>
                            </WorkHoursField>
                            <WorkHoursField>
                              <WorkHoursLabel>{t('members.drawer.weeklyDays', '주간 근무일')}</WorkHoursLabel>
                              <WorkHoursNumber
                                type="number" min="1" max="7" step="1"
                                disabled={!canEditHours}
                                defaultValue={Number(target.weekly_work_days ?? 5)}
                                onBlur={(e) => saveWorkHours(target.id, { weekly_work_days: Number(e.target.value) })}
                              />
                              <WorkHoursUnit>{t('members.drawer.daysSuffix', '일')}</WorkHoursUnit>
                            </WorkHoursField>
                            <WorkHoursField>
                              <WorkHoursLabel>{t('members.drawer.participation', '참여율')}</WorkHoursLabel>
                              <WorkHoursNumber
                                type="number" min="0" max="100" step="5"
                                disabled={!canEditHours}
                                defaultValue={Math.round(Number(target.participation_rate ?? 1) * 100)}
                                onBlur={(e) => saveWorkHours(target.id, { participation_rate: Math.max(0, Math.min(1, Number(e.target.value) / 100)) })}
                              />
                              <WorkHoursUnit>%</WorkHoursUnit>
                            </WorkHoursField>
                          </WorkHoursForm>
                        </DrawerSection>

                        {/* 운영 #211 — 단가(민감정보). **owner 만** 보이고 편집한다.
                            본인이라도 자기 단가는 못 바꾼다(원가 조작 방지) — 서버도 403 으로 막는다. */}
                        {isAdmin && target.role !== 'ai' && target.user_id != null && (
                          <DrawerSection>
                            <DrawerSectionTitle>{t('members.drawer.rate', '단가 (수익성 계산용)')}</DrawerSectionTitle>
                            <DrawerSectionHint>
                              {t('members.drawer.rateHint', '관리자만 보고 수정할 수 있습니다. 통계 > 수익성의 인건비 계산에 쓰입니다. 비워 두면 그 멤버의 시간은 인건비에서 제외되고 "일부 제외" 로 표시됩니다.')}
                            </DrawerSectionHint>
                            <WorkHoursForm>
                              <WorkHoursField>
                                <WorkHoursLabel>{t('members.drawer.hourlyRate', '시간당 단가')}</WorkHoursLabel>
                                <WorkHoursNumber
                                  type="number" min="0" step="1000"
                                  defaultValue={rateMap[target.user_id]?.hourly_rate ?? ''}
                                  onBlur={(e) => {
                                    const v = e.target.value.trim();
                                    saveRate(target.user_id as number, { hourly_rate: v === '' ? null : Number(v) });
                                  }}
                                />
                                <WorkHoursUnit>{t('members.drawer.perHour', '원/h')}</WorkHoursUnit>
                              </WorkHoursField>
                              <WorkHoursField>
                                <WorkHoursLabel>{t('members.drawer.monthlySalary', '월급')}</WorkHoursLabel>
                                {rateMap[target.user_id]?.contract_monthly != null ? (
                                  // 급여 기능의 유효 계약이 정본 — 여기서 고치면 두 벌이 된다(서버도 409 salary_from_contract)
                                  <ContractSalary data-testid="rate-from-contract">
                                    {Number(rateMap[target.user_id]?.contract_monthly).toLocaleString()} · {t('rates.fromContract', { ns: 'payroll', defaultValue: '계약에서 옴' })}
                                  </ContractSalary>
                                ) : (
                                <WorkHoursNumber
                                  type="number" min="0" step="100000"
                                  defaultValue={rateMap[target.user_id]?.monthly_salary ?? ''}
                                  onBlur={(e) => {
                                    const v = e.target.value.trim();
                                    saveRate(target.user_id as number, { monthly_salary: v === '' ? null : Number(v) });
                                  }}
                                />
                                )}
                                <WorkHoursUnit>{t('members.drawer.perMonth', '원/월')}</WorkHoursUnit>
                              </WorkHoursField>
                            </WorkHoursForm>
                            <DrawerSectionHint>
                              {t('members.drawer.rateOrder', '시간당 단가가 있으면 그 값을 씁니다. 없고 월급만 있으면 월급 ÷ (주간 가용시간 × 4.33) 으로 환산합니다.')}
                            </DrawerSectionHint>
                            {rateError && <DrawerSectionHint style={{ color: '#B91C1C' }}>{rateError}</DrawerSectionHint>}
                          </DrawerSection>
                        )}
                      </>
                    )}

                    {/* 권한 — 설정 > 권한 표의 이 사람 한 줄(같은 칸·같은 API, 바꾸면 표도 따라온다). owner·admin 은 고치고 본인은 읽기로 본다 */}
                    {!isPending && target.user_id && target.role !== 'ai' && businessId && (isWsAdmin || isSelf) && (
                      <DrawerSection>
                        <DrawerSectionTitle>{t('memberPerm.sectionTitle', '권한')}</DrawerSectionTitle>
                        <MemberPermissionPanel key={target.id} businessId={businessId} userId={Number(target.user_id)} memberRowId={target.id}
                          name={targetName} canEdit={isWsAdmin} actorIsOwner={user?.business_role === 'owner'} isSelf={isSelf}
                          onRoleChanged={async () => { setMembers(await listMembers(businessId)); if (isSelf) await refreshUser(); }} />
                        {isWsAdmin && (
                          <PermTableLink type="button" onClick={() => navigate('/business/settings/permissions')}>
                            {t('memberPerm.openTable', '전체 권한 표')} →
                          </PermTableLink>
                        )}
                      </DrawerSection>
                    )}

                    {/* Danger Zone */}
                    {(isAdmin || isSelf) && target.role !== 'ai' && (
                      <DrawerSection>
                        <DrawerSectionTitle>{t('members.drawer.danger', 'Danger Zone')}</DrawerSectionTitle>

                        {memberError && <DangerError>{memberError}</DangerError>}

                        {/* 소유권 넘기기 — 내 상세 · 내가 유일한 오너일 때(다른 오너가 있으면 권한 절의 «오너 내려놓기»). 서버 문은 아래 «소유권 이전» 과 같다 */}
                        {soleOwnerSelf && (
                          <>
                            <DangerRow>
                              <DangerRowLabel>{t('members.drawer.selfTransferLabel', '소유권 넘기기')}</DangerRowLabel>
                            </DangerRow>
                            <SelfTransferRow>
                              <SelfTransferPick>
                                <PlanQSelect
                                  size="sm"
                                  placeholder={t('members.drawer.selfTransferPick', '받을 사람 고르기') as string}
                                  value={selfTransferOpts.find((o) => o.value === selfTransferTo) || null}
                                  onChange={(opt) => { setSelfTransferTo((opt as { value: number } | null)?.value ?? null); setSelfTransferConfirm(false); }}
                                  options={selfTransferOpts}
                                  isDisabled={memberBusy || selfTransferOpts.length === 0}
                                />
                              </SelfTransferPick>
                              <DangerBtn type="button" data-testid="member-self-transfer" disabled={memberBusy || !selfTransferTo} onClick={() => setSelfTransferConfirm(true)}>
                                {t('members.drawer.transferBtn', '소유권 이전')}
                              </DangerBtn>
                            </SelfTransferRow>
                            {selfTransferOpts.length === 0 && (
                              <DrawerSectionHint>{t('members.drawer.selfTransferNone', '넘겨받을 멤버가 없습니다. 먼저 멤버를 초대해 주세요.')}</DrawerSectionHint>
                            )}
                            {selfTransferConfirm && selfTransferTo && (
                              <ConfirmBox>
                                <ConfirmText>
                                  {t('members.drawer.selfTransferConfirm', {
                                    name: selfTransferOpts.find((o) => o.value === selfTransferTo)?.label || '',
                                    defaultValue: '{{name}} 님에게 워크스페이스 소유권을 넘깁니다. 나는 관리자(admin)로 바뀌고, 이후 오너 전용 작업(재무·삭제 등)은 {{name}} 님이 하게 됩니다. 되돌리려면 새 오너가 다시 넘겨야 합니다.',
                                  })}
                                </ConfirmText>
                                <ConfirmRow>
                                  <InviteCancel type="button" onClick={() => setSelfTransferConfirm(false)}>
                                    {t('members.inviteCancel', '취소')}
                                  </InviteCancel>
                                  <DangerBtn type="button" disabled={memberBusy} onClick={() => handleTransferOwnership(selfTransferTo)}>
                                    {memberBusy ? t('members.drawer.transferring', '이전 중...') : t('members.drawer.transferBtn', '소유권 이전')}
                                  </DangerBtn>
                                </ConfirmRow>
                              </ConfirmBox>
                            )}
                          </>
                        )}

                        {/* 제거 / 나가기 / 초대 취소 */}
                        {/* 소유권 이전 — 현재 owner 가, 대상(owner 아닌 활성 human 멤버)에게 넘김 */}
                        {user?.business_role === 'owner' && !isSelf && !isPending && String(target.role) !== 'owner' && String(target.role) !== 'ai' && target.user_id && (
                          <>
                            <DangerRow>
                              <DangerRowLabel>{t('members.drawer.transferLabel', '소유권')}</DangerRowLabel>
                              <DangerBtn type="button" disabled={memberBusy} onClick={() => setConfirmTransferId(target.id)}>
                                {t('members.drawer.transferBtn', '소유권 이전')}
                              </DangerBtn>
                            </DangerRow>
                            {confirmTransferId === target.id && (
                              <ConfirmBox>
                                <ConfirmText>
                                  {t('members.drawer.transferConfirm', '이 멤버에게 워크스페이스 소유권을 넘깁니다. 당신은 관리자(admin)로 바뀌고, 이후 소유자 전용 작업(재무·삭제 등)은 이 멤버가 하게 됩니다. 되돌리려면 새 소유자가 다시 이전해야 합니다.')}
                                </ConfirmText>
                                <ConfirmRow>
                                  <InviteCancel type="button" onClick={() => setConfirmTransferId(null)}>
                                    {t('members.inviteCancel', '취소')}
                                  </InviteCancel>
                                  <DangerBtn type="button" disabled={memberBusy} onClick={() => handleTransferOwnership(target.user_id as number)}>
                                    {memberBusy ? t('members.drawer.transferring', '이전 중...') : t('members.drawer.transferBtn', '소유권 이전')}
                                  </DangerBtn>
                                </ConfirmRow>
                              </ConfirmBox>
                            )}
                          </>
                        )}
                        <DangerRow>
                          <DangerRowLabel>
                            {isPending
                              ? t('members.drawer.cancelInviteLabel', '초대')
                              : isSelf
                                ? t('members.drawer.leaveLabel', '워크스페이스')
                                : t('members.drawer.removeLabel', '멤버')}
                          </DangerRowLabel>
                          <DangerBtn type="button" disabled={memberBusy || soleOwnerSelf} onClick={() => setConfirmRemoveId(target.id)}>
                            {isPending
                              ? t('members.drawer.cancelInvite', '초대 취소')
                              : isSelf
                                ? t('members.drawer.leave', '워크스페이스 나가기')
                                : t('members.drawer.remove', '멤버 제거')}
                          </DangerBtn>
                        </DangerRow>

                        {soleOwnerSelf && (
                          <DrawerSectionHint>{t('members.drawer.leaveSoleOwner', '유일한 오너는 나갈 수 없습니다. 먼저 위에서 소유권을 넘겨 주세요.')}</DrawerSectionHint>
                        )}

                        {confirmRemoveId === target.id && !isPending && !isSelf && businessId && (
                          // 남은 일 넘기기 — 퇴사 인수인계(docs/ORG_STAGE0_DESIGN.md). 남은 일이 없으면 종전 확인 그대로 그린다
                          <MemberHandoverBox
                            businessId={businessId} memberId={target.id} fromUserId={target.user_id ?? null}
                            mode="remove" candidates={handoverCandidates} busy={memberBusy}
                            onCancel={() => setConfirmRemoveId(null)}
                            onRemove={() => handleRemoveMember(target.id)}
                          />
                        )}
                        {confirmRemoveId === target.id && (isPending || isSelf) && (
                          <ConfirmBox>
                            <ConfirmText>
                              {isPending
                                ? t('members.drawer.cancelInviteConfirm', '이 초대를 취소할까요? 초대 링크가 무효화됩니다.')
                                : isSelf
                                  ? t('members.drawer.leaveConfirm', '이 워크스페이스에서 나가시겠습니까? 과거 업무 이력은 보존됩니다.')
                                  : t('members.drawer.removeConfirm', '이 멤버를 워크스페이스에서 제거합니다. 과거 업무 이력은 보존됩니다.')}
                            </ConfirmText>
                            <ConfirmRow>
                              <InviteCancel type="button" onClick={() => setConfirmRemoveId(null)}>
                                {t('members.inviteCancel', '취소')}
                              </InviteCancel>
                              <DangerBtn type="button" disabled={memberBusy} onClick={() => handleRemoveMember(target.id)}>
                                {memberBusy ? t('members.drawer.removing', '처리 중...') : (
                                  isPending ? t('members.drawer.cancelInvite', '초대 취소')
                                    : isSelf ? t('members.drawer.leave', '나가기')
                                      : t('members.drawer.remove', '제거')
                                )}
                              </DangerBtn>
                            </ConfirmRow>
                          </ConfirmBox>
                        )}
                      </DrawerSection>
                    )}
                </DetailDrawer.Body>
              </>
            );
          })()}
          </DetailDrawer>
          {businessId && cardUserId && <NameCardViewDrawer businessId={businessId} userId={cardUserId} onClose={() => setCardUserId(null)} />}
        </>
      )}

      {/* ─── CUE ─── */}
      {/* 운영 #303 — 조회가 실패해도 화면이 사라지지 않는다. 왜 안 보이는지 말하고 다시 시도할 문을 준다. */}
      {tab === 'cue' && !cue && (
        <Card>
          <SectionTitle>{t('cue.sectionTitle')}</SectionTitle>
          <SectionDesc>
            {cueLoadFailed
              ? t('cue.loadFailed', 'Cue 설정을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.')
              : t('cue.loading', '불러오는 중…')}
          </SectionDesc>
        </Card>
      )}
      {tab === 'cue' && cue && (
        <>
          <Card>
            <SectionTitle>{t('cue.sectionTitle')}</SectionTitle>
            <SectionDesc>{t('cue.sectionDesc')}</SectionDesc>

            <div style={{ marginTop: 8 }}>
              <Label>{t('cue.modeTitle')}</Label>
              <div style={{ marginTop: 10 }}>
                {(['auto', 'draft'] as const).map((m) => (
                  <ModeCard
                    key={m}
                    $active={cue.mode === m}
                    $disabled={!isAdmin}
                    onClick={() => { if (isAdmin && cue.mode !== m) changeCueMode(m); }}
                  >
                    <ModeRadio
                      checked={cue.mode === m}
                      readOnly
                      disabled={!isAdmin}
                      onChange={() => {}}
                    />
                    <ModeBody>
                      <ModeTitle>{t(`cue.mode${m.charAt(0).toUpperCase() + m.slice(1)}`)}</ModeTitle>
                      <ModeHint>{t(`cue.mode${m.charAt(0).toUpperCase() + m.slice(1)}Hint`)}</ModeHint>
                    </ModeBody>
                  </ModeCard>
                ))}
              </div>
            </div>

            <PauseToggleRow>
              <div>
                <div style={{ fontSize: '0.875rem', fontWeight: 600, color: '#0f172a' }}>{t('cue.pauseTitle')}</div>
                <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 2 }}>{t('cue.pauseHint')}</div>
                <div style={{ fontSize: '0.6875rem', color: cue.paused ? '#f43f5e' : '#14b8a6', marginTop: 4, fontWeight: 700 }}>
                  {cue.paused ? t('cue.paused') : t('cue.active')}
                </div>
              </div>
              <Switch $on={cue.paused} onClick={() => { if (isAdmin) togglePause(); }} disabled={!isAdmin} />
            </PauseToggleRow>
          </Card>

          <Card>
            <SectionTitle>{t('cue.usageTitle')}</SectionTitle>
            <UsageBar>
              <UsageFill $ratio={usageRatio} $over={cue.usage.limit != null && cue.usage.action_count >= cue.usage.limit} />
            </UsageBar>
            <UsageStats>
              <UsageStat>
                <UsageStatLabel>{t('cue.usageLimit')}</UsageStatLabel>
                <UsageStatValue>{cue.usage.limit == null ? t('cue.usageUnlimited') : cue.usage.limit.toLocaleString()}</UsageStatValue>
              </UsageStat>
              <UsageStat>
                <UsageStatLabel>{t('cue.usageRemaining')}</UsageStatLabel>
                <UsageStatValue>{cue.usage.remaining == null ? t('cue.usageUnlimited') : cue.usage.remaining.toLocaleString()}</UsageStatValue>
              </UsageStat>
              <UsageStat>
                <UsageStatLabel>{t('cue.usageCost')}</UsageStatLabel>
                <UsageStatValue>${cue.usage.cost_usd.toFixed(4)}</UsageStatValue>
              </UsageStat>
            </UsageStats>

            {cue.usage.limit != null && cue.usage.action_count >= cue.usage.limit && (
              <div style={{ background: '#fff1f2', border: '1px solid #fecdd3', color: '#9f1239', padding: '10px 14px', borderRadius: 8, fontSize: '0.8125rem', marginTop: 14 }}>
                {t('cue.usageExceeded')}
              </div>
            )}

            <div style={{ marginTop: 18 }}>
              <Label>{t('cue.usageByType')}</Label>
              <ByTypeList>
                {Object.entries(cue.usage.by_type).length === 0 && (
                  <div style={{ color: '#94a3b8' }}>—</div>
                )}
                {Object.entries(cue.usage.by_type).map(([type, count]) => {
                  const labelKey = ({
                    answer: 'cue.usageAnswer',
                    task_execute: 'cue.usageTaskExecute',
                    summary: 'cue.usageSummary',
                    kb_embed: 'cue.usageKbEmbed',
                  } as Record<string, string>)[type] || type;
                  return (
                    <ByTypeRow key={type}>
                      <span>{t(labelKey, { defaultValue: type })}</span>
                      <span style={{ fontWeight: 700 }}>{count.toLocaleString()}</span>
                    </ByTypeRow>
                  );
                })}
              </ByTypeList>
            </div>
          </Card>

          {/* KNOWLEDGE_LOOP 축1 — 워크스페이스 지식 카드 */}
          {businessId && (
            <Card>
              <CueKnowledgeSection businessId={businessId} isAdmin={isAdmin} />
            </Card>
          )}
          {/* Cue 질문 분석 스위치 — 워크스페이스의 개인정보 결정이라 owner/admin(Fable 판정 B5) */}
          {businessId && (isAdmin || user?.business_role === 'admin') && (
            <Card>
              <CueAnalysisPolicySection businessId={businessId} />
            </Card>
          )}
        </>
      )}
      </SettingsHeaderActionProvider>
    </PageShell>
  );
}

// ─────────────────────────────────────────────
// Timezone 섹션 (서브 컴포넌트)
// ─────────────────────────────────────────────
const TzCallout = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  margin-bottom: 16px;
  background: #F0FDFA;
  border: 1px solid #CCFBF1;
  border-radius: 10px;
  color: #0F766E;
  font-size: 0.8125rem;
  line-height: 1.55;
`;
const TzCalloutIcon = styled.span`
  flex: 0 0 18px;
  width: 18px; height: 18px;
  border-radius: 50%;
  background: #0F766E;
  color: #F0FDFA;
  font-size: 0.6875rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-top: 1px;
`;
const TzCalloutBody = styled.div`
  flex: 1 1 auto;
`;

const TzPreviewCard = styled.div`
  background: linear-gradient(135deg, #0f766e 0%, #115E59 100%);
  color: #F0FDFA;
  border-radius: 14px;
  padding: 22px 24px;
  margin-bottom: 20px;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  box-shadow: 0 10px 30px -10px rgba(15, 118, 110, 0.35);
`;

const TzPreviewLeft = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
`;

const TzPreviewLabel = styled.div`
  font-size: 0.625rem;
  font-weight: 700;
  letter-spacing: 1px;
  text-transform: uppercase;
  color: #5EEAD4;
`;

const TzPreviewCity = styled.div`
  font-size: 1.375rem;
  font-weight: 700;
  color: #FFFFFF;
  letter-spacing: -0.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const TzPreviewSub = styled.div`
  font-size: 0.75rem;
  color: rgba(204, 251, 241, 0.7);
`;

const TzPreviewTime = styled.div`
  font-size: 2.5rem;
  font-weight: 700;
  color: #FFFFFF;
  font-variant-numeric: tabular-nums;
  letter-spacing: -1.5px;
  line-height: 1;
`;

const ChipRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
`;

const Chip = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px 6px 12px;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  border-radius: 999px;
  font-size: 0.75rem;
  color: #0f172a;
`;

const ChipCity = styled.span`
  font-weight: 600;
`;

const ChipMeta = styled.span`
  color: #64748b;
  font-size: 0.6875rem;
`;

const ChipRemove = styled.button`
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: none;
  background: rgba(15, 23, 42, 0.06);
  color: #475569;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.875rem;
  line-height: 1;
  padding: 0;
  transition: all 120ms;
  &:hover { background: #fee2e2; color: #b91c1c; }
  &:disabled { opacity: 0.4; cursor: not-allowed; }
`;

const AddRow = styled.div`
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: 12px;
`;

const AddButton = styled.button`
  height: 36px;
  padding: 0 14px;
  border-radius: 8px;
  border: 1px solid #14b8a6;
  background: #f0fdfa;
  color: #0f766e;
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 120ms;
  &:hover { background: #14b8a6; color: #ffffff; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;

function WorkspaceTimezoneSection({
  businessId,
  isAdmin,
  timezone,
  setTimezone,
  saveSettings,
}: {
  businessId: number;
  isAdmin: boolean;
  timezone: string;
  setTimezone: (v: string) => void;
  saveSettings: (payload: Partial<Workspace>) => Promise<void>;
}) {
  const { t } = useTranslation('settings');
  const { workspaceRefs, update } = useTimezones();
  const [now, setNow] = useState<Date>(new Date());
  const [pickerTz, setPickerTz] = useState<string>('');

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 10_000);
    return () => window.clearInterval(id);
  }, []);

  // 저장 실패를 목록 아래에 알린다 — 전에는 실패해도 화면은 그대로였다.
  const [refsErr, setRefsErr] = useState(false);
  const saveRefs = async (next: string[]) => {
    setRefsErr(false);
    try { await update({ workspaceRefs: next }); } catch { setRefsErr(true); }
  };

  const addReference = () => {
    if (!pickerTz) return;
    void saveRefs(Array.from(new Set([...workspaceRefs, pickerTz])));
    setPickerTz('');
  };

  const removeReference = (tz: string) => {
    void saveRefs(workspaceRefs.filter((r) => r !== tz));
  };

  return (
    <>
      <TzCallout id="section-timezone">
        <TzCalloutIcon aria-hidden>i</TzCalloutIcon>
        <TzCalloutBody>{t('timezone.calloutBody')}</TzCalloutBody>
      </TzCallout>

      <TzPreviewCard>
        <TzPreviewLeft>
          <TzPreviewLabel>{t('timezone.previewLabel')}</TzPreviewLabel>
          <TzPreviewCity title={timezone}>{cityFromTz(timezone)}</TzPreviewCity>
          <TzPreviewSub>
            {timezone}{offsetFromTz(now, timezone) ? ` · UTC${offsetFromTz(now, timezone)}` : ''}
          </TzPreviewSub>
        </TzPreviewLeft>
        <TzPreviewTime>{formatTimeInTz(now, timezone)}</TzPreviewTime>
      </TzPreviewCard>

      <Card>
        <SectionTitle>{t('timezone.primaryTitle')}</SectionTitle>
        <SectionDesc>{t('timezone.primaryDesc')}</SectionDesc>
        <FieldGrid>
          <Field $full>
            <Label>{t('timezone.primaryLabel')}</Label>
            <AutoSaveField
              type="select"
              onSave={async () => { if (businessId) await saveSettings({ timezone }); }}
            >
              <TimezoneSelector
                value={timezone}
                onChange={setTimezone}
                disabled={!isAdmin}
              />
            </AutoSaveField>
          </Field>
        </FieldGrid>
      </Card>

      <Card>
        <SectionTitle>{t('timezone.referenceTitle')}</SectionTitle>
        <SectionDesc>{t('timezone.referenceDesc')}</SectionDesc>

        {workspaceRefs.length === 0 ? (
          <div style={{ color: '#94a3b8', fontSize: '0.8125rem', padding: '8px 0' }}>
            {t('timezone.referenceEmpty')}
          </div>
        ) : (
          <ChipRow>
            {workspaceRefs.map((tz) => (
              <Chip key={tz}>
                <ChipCity>{cityFromTz(tz)}</ChipCity>
                <ChipMeta>
                  {formatTimeInTz(now, tz)}
                  {offsetFromTz(now, tz) ? ` · UTC${offsetFromTz(now, tz)}` : ''}
                </ChipMeta>
                <ChipRemove
                  type="button"
                  aria-label="remove"
                  disabled={!isAdmin}
                  onClick={() => removeReference(tz)}
                >
                  ×
                </ChipRemove>
              </Chip>
            ))}
          </ChipRow>
        )}

        {isAdmin && (
          <AddRow>
            <div style={{ flex: 1 }}>
              <TimezoneSelector
                value={pickerTz}
                onChange={setPickerTz}
                exclude={[timezone, ...workspaceRefs]}
                placeholder={t('timezone.addPlaceholder') || ''}
              />
            </div>
            <AddButton type="button" disabled={!pickerTz} onClick={addReference}>
              {t('timezone.addButton')}
            </AddButton>
          </AddRow>
        )}
        {refsErr && <InlineErrorBar message={t('timezone.saveFailed')} hideReport />}
      </Card>
    </>
  );
}

const PayrollLink = styled.button`
  margin-top: 10px; background: none; border: none; padding: 4px 0; min-height: 32px;
  color: #0F766E; font-size: 0.8125rem; font-weight: 600; cursor: pointer; font-family: inherit; text-align: left;
`;
