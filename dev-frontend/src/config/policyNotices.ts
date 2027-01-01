// 약관·처리방침 개정 공지 — 앱 상단 띠가 **저절로** 뜨고 저절로 꺼진다 (2026-10-23, Irene «이런 건 자동화도 되어야 하는 거 아니야?»).
//
// 처리방침 제10조는 «시행 7일 전 서비스 공지(앱 상단 안내와 이 페이지)» 를 약속한다. 예전엔 배포 뒤 사람이
// 관리자 화면에 공지 글을 넣고 시행일이 지나면 지웠다 — 잊으면 약속이 깨진다. 이제 개정을 커밋하는 그 커밋에서
// 여기 한 줄을 더하면, 배포와 함께 띠가 뜨고 `effective` 다음 날 사라진다(서버·DB 쓰기 없음).
//
// ★ 문구는 i18n `common.policyNotice.<id>` + 여럿일 때 묶어 쓰는 짧은 이름 `common.policyNoticeShort.<id>` (ko/en 둘 다) · 링크는 `path` · 띠 껍데기는 AnnouncementBanner 한 곳.
// ★ 관리자가 넣은 운영 공지(platform.announcement_text)가 있으면 그것이 먼저다 — 한 번에 띠 하나.
// ★ 시행일을 미루면 legal.json 의 시행일·변경 이력과 여기 `effective` 를 같이 고친다.
export interface PolicyNotice {
  id: string;          // i18n 키 · 닫기 기억 키
  path: string;        // «자세히 보기» 링크
  effective: string;   // 'YYYY-MM-DD' — 이날이 지나면(다음 날 0시, 보는 사람 시간) 띠가 사라진다
}

export const POLICY_NOTICES: PolicyNotice[] = [
  { id: 'privacy_1_5', path: '/privacy', effective: '2026-11-03' },
  // 1.6 — 메뉴 이용 횟수 저장(사용 통계 · docs/ADMIN_USAGE_ANALYTICS_DESIGN.md). 시행일을 미루면 dev-backend/config/usageMenus.js MENU_TRACKING_FROM 도 같이.
  { id: 'privacy_1_6', path: '/privacy', effective: '2026-12-29' },
  // 1.7 — 활동 시간(날짜·시간대별 합계) 저장(사용 통계 2차).
  //   시행일을 미루면 dev-backend/config/usageMenus.js ACTIVE_TIME_FROM 도 같이.
  { id: 'privacy_1_7', path: '/privacy', effective: '2027-01-06' },
  // 1.8 — 사무실 확인·도착 알림의 접속 IP 비교(docs/ATTENDANCE_ARRIVAL_DESIGN.md §9.1). 첫 배포가 1/4 을 넘기면 시행일을 미룬다(배포 점검이 막음).
  { id: 'privacy_1_8', path: '/privacy', effective: '2027-01-11' },
  // 1.9 — 홈 «직접 눌러 보는 칸» 글의 OpenAI 전송(docs/HOME_TRY_DESIGN.md). 시행일을 미루면 dev-backend/config/homeTry.json openAt 도 같이(배포 점검이 막음).
  { id: 'privacy_1_9', path: '/privacy', effective: '2027-01-11' },
  // 1.10 — 보관기간(로그인·발송 기록·문의 등)을 정하고 지움 · 푸시 회사. 시행일을 미루면 dev-backend/config/privacyRetention.js FROM 도 같이(배포 점검이 막음).
  { id: 'privacy_1_10', path: '/privacy', effective: '2027-01-18' },
];

/** 서버가 날짜를 정하는 개정 공지 — 공지 시작 + 7일(배포가 한 번 적는다). 날짜가 없으면 아직 공지 전이라 빼낸다.
 *  · privacy_openai — ChatGPT 광고 측정 픽셀(2026-12-20 · dev-backend/services/openaiPixel · /me platform.privacy_openai_effective) */
export function dynamicPolicyNotices(platform: { privacy_openai_effective?: string | null } | null | undefined): PolicyNotice[] {
  const out: PolicyNotice[] = [];
  const d = platform?.privacy_openai_effective;
  if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) out.push({ id: 'privacy_openai', path: '/privacy', effective: d });
  return out;
}

/** 지금 살아 있는 개정 공지 — 시행일 가까운 순. 띠는 이 중 «아직 닫지 않은» 것을 **한 줄에 모두** 싣고
 *  닫기 한 번에 모두 닫는다(2026-12-21 Irene «상단 공지가 너무 여러 개 떠. 한 3번 닫은 것 같아» — 12-20 의
 *  «하나 닫으면 다음 것» 은 개정 3건을 세 번 닫게 했다). 짧은 이름은 i18n `common.policyNoticeShort.<id>`. */
export function livePolicyNotices(now: Date = new Date(), extra: PolicyNotice[] = []): PolicyNotice[] {
  const live = [...POLICY_NOTICES, ...extra].filter((n) => {
    const [y, m, d] = n.effective.split('-').map(Number);
    return now < new Date(y, m - 1, d + 1);
  });
  live.sort((a, b) => a.effective.localeCompare(b.effective) || a.id.localeCompare(b.id));
  return live;
}

/** 지금 띄울 개정 공지(가장 가까운 시행일 하나) — 없으면 null */
export function activePolicyNotice(now: Date = new Date(), extra: PolicyNotice[] = []): PolicyNotice | null {
  return livePolicyNotices(now, extra)[0] || null;
}
