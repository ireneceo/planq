// 관리자 > 사용 통계 — 사람 × 날짜 접속 응답 모양(GET /api/admin/usage-stats/people · services/usageAnalytics/people.peopleDays).
//   «오늘 접속한 사람» 카드(워크스페이스 탭)와 «날짜별 접속» 탭이 같은 응답을 읽는다.
export type PersonState = 'active' | 'idle' | 'off';
export interface PersonToday { first_local: string | null; last_local: string | null; visits: number; platforms: string[]; active_seconds: number | null }
export interface PersonRow {
  business_id: number; ws_name: string | null; excluded: string | null; user_id: number; name: string | null; role: string | null;
  state: PersonState; last_at: string | null; days_active: number; days_7: number; streak: number;
  today: PersonToday | null; cells: Array<{ date: string; visits: number; platforms: string[] }>;
}
export interface PeopleData {
  days: number; since: string; end: string; tracking_started: string | null; active_time_from: string; total: number;
  /** 사람 단위(user_id 한 번) — rows 만 줄(사람 × 워크스페이스) 수 · services/usageAnalytics/people.personCounts */
  counts: { active: number; idle: number; today: number; people: number; rows: number; /** 실고객만 볼 때 제외한 곳에서 오늘 연 사람(이미 센 사람 뺌) */ excluded_today?: number };
  dates: Array<{ date: string; people: number; tracked: boolean }>;
  workspaces: Array<{ business_id: number; name: string | null }>;
  people: PersonRow[];
}
