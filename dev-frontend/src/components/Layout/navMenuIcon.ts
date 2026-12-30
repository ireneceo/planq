// components/Layout/navMenuIcon.ts — 메뉴 → 사이드바 아이콘 한 벌 (2026-12-26)
//
// > Irene: «즐겨찾기에서 나오는 기본 아이콘이 메뉴를 선택했을 때는 메뉴랑 똑같이 나와야지»
// 사이드바(MainLayout)가 그리는 그림과 같은 컴포넌트를 가리킨다. 즐겨찾기·최근 연 것·통합 검색이 이 표를 읽는다.
//   메뉴를 더하거나 사이드바 아이콘을 바꾸면 여기도 같이 — 어긋나면 `--suite quicknav` ⑨ 가 그림을 견줘 잡는다.
import type { FC } from 'react';
import CueStar from '../Common/CueStar';
import { menuKeyForPath } from '../../config/navMenus';
import {
  type NavIconProps,
  IconDashboard, IconTodo, IconTalk, IconMail, IconSale, IconTask, IconProject, IconCalendar, IconNote, IconDocs,
  IconInfo, IconFile, IconBill, IconVault, IconSignature, IconAttendance, IconPayroll, IconFeedback,
  IconStatsOverview, IconStatsTime, IconStatsProfit, IconStatsTeam, IconStatsFinance, IconStatsReports,
  IconBuilding, IconCreditCard, IconPayrollSettings, IconActivity, IconSignatureManage, IconSliders, IconPublicPage,
  IconShield, IconReceipt, IconMembers, IconInbox, IconDownload, IconUsers, IconIdCard, IconPlug, IconBell, IconGear,
} from './navIcons';

type NavIconComp = FC<NavIconProps>;

const MENU_ICON: Record<string, NavIconComp> = {
  home: IconBuilding,
  dashboard: IconDashboard,
  inbox: IconTodo,
  talk: IconTalk,
  mail: IconMail,
  sale: IconSale,
  task: IconTask,
  project: IconProject,
  calendar: IconCalendar,
  note: IconNote,
  docs: IconDocs,
  info: IconInfo,
  files: IconFile,
  bill: IconBill,
  'personal-vault': IconVault,
  'received-signatures': IconSignature,
  attendance: IconAttendance,
  payroll: IconPayroll,
  'my-feedback': IconFeedback,
  'stats-overview': IconStatsOverview,
  'stats-tasks': IconStatsTime,
  'stats-weekly': IconStatsTime,
  'stats-profit': IconStatsProfit,
  'stats-team': IconStatsTeam,
  'stats-attendance': IconAttendance,
  'stats-finance': IconStatsFinance,
  'stats-entry': IconStatsTeam,
  'stats-reports': IconStatsReports,
  'ws-settings': IconBuilding,
  'ws-plan': IconCreditCard,
  'ws-attendance-admin': IconAttendance,
  'ws-payroll': IconPayrollSettings,
  'ws-activity': IconActivity,
  'ws-signatures': IconSignatureManage,
  'ws-work-env': IconSliders,
  'ws-public-page': IconPublicPage,
  'ws-permissions': IconShield,
  'ws-billing': IconReceipt,
  'ws-org': IconMembers,
  'ws-members': IconMembers,
  'ws-cue': CueStar,
  'ws-company-mail': IconInbox,
  'ws-email': IconMail,
  'ws-storage': IconFile,
  'ws-backup': IconDownload,
  'me-profile': IconUsers,
  'me-security': IconShield,
  'me-cards': IconIdCard,
  'me-integrations': IconPlug,
  'me-mail-accounts': IconMail,
  'me-work-env': IconSliders,
  'me-notifications': IconBell,
  'me-data': IconDownload,
};

export function iconForMenu(key: string | null | undefined): NavIconComp {
  return (key && MENU_ICON[key]) || IconGear;
}

/** 주소가 속한 메뉴의 아이콘(메뉴 밖 화면은 톱니) */
export function iconForPath(path: string): NavIconComp {
  if (path.startsWith('/memo/')) return IconNote;   // 메모는 번호가 있어야 열리는 화면이라 메뉴 표에 없다
  return iconForMenu(menuKeyForPath(path));
}
