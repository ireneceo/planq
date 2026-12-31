// «자동 운영» 화면 API 모양 — 서버 dev-backend/services/content/autoOverview.js 한 벌 응답 (docs/SNS_MARKETING_STRATEGY.md §4 · F4).
import { socialCall, jsonInit, type SocialPost, type SocialStatus } from '../socialApi';
import type { TFunction } from 'i18next';
import { formatDayTime } from '../../../../utils/dateFormat';

/** 주간 계획 한 주 — 서버 services/content/supplyPlan.weeksView 한 벌 */
export interface PlanWeek {
  week_start: string; status: string; by_board: boolean;
  items: { slot_at: string; kind: 'video' | 'text'; provider: string | null; ref_type: 'post' | 'article' | 'video' | null; ref_id: number | null; label: string | null; placed: string[] }[];
}

export const AUTO_API = '/api/admin/content-supply';

export type SlotKind = 'video' | 'text';
export interface Slot { weekday: number; time: string; kind: SlotKind }
export interface AutoSettings {
  plan: { enabled: boolean; weekday: number; time: string };
  cadence: { enabled: boolean; started_on: string | null; slots: Slot[]; ramp: { enabled: boolean; extra: Slot[] } };
  auto_approve: { enabled: boolean };
  article_auto_publish: { enabled: boolean };
  weekly_cap: { per_account: number };
  run_request: { at: string | null };
  stopped: { at: string | null; by: number | null };
}
export interface RunView { id: number; at: string; started_at: string; finished: boolean; ok: boolean | null; counts: Record<string, number>; message: string | null }
export type StageSwitch = { kind: 'toggle'; key: 'plan' | 'cadence'; on: boolean } | { kind: 'reason'; reason: 'video_schedule' | 'youtube_ready' | 'auto_on_publish' | 'with_plan'; on?: boolean };
export interface StageBase { who: 'board' | 'worker' | 'server'; status: string; last: RunView | null; next_at: string | null; switch: StageSwitch }
export interface MachineKeyView { id: number; name: string; scopes: string[]; expires_at: string; last_used_at: string | null; created_at: string; days_left: number }
export interface UpcomingPost {
  id: number; provider: string; lang: 'ko' | 'en'; kind: string; status: string; at: string; body: string; first_comment: string | null;
  link_url: string | null; link_mode: string | null; by_board: boolean;
  quality: { verdict: string | null; checked_at: string | null } | null;
}
export interface HeldPost { id: number; provider: string; lang: 'ko' | 'en'; kind: string; status: string; reason: string; body: string; article_id: number | null }
/** 스레드 장면 글 — 서버 services/social/socialScene.view 한 벌. 막혀 있으면 planned_at 은 비어 온다 */
export interface SceneRow {
  n: number; id: number | null; body: string; first_comment: string; status: SocialStatus; hold: string | null; planned_at: string | null; sent_at: string | null;
  external_url: string | null; reply_state: SocialPost['reply_state']; reply_error: string | null; error_message: string | null;
}
export interface SceneView { total: number; sent: number; slots: { weekday: number; time: string }[]; next: { n: number; at: string | null } | null; blocked: { code: string; n?: number } | null; rows: SceneRow[] }
export interface ChannelSlot { provider: string; lang: 'ko' | 'en'; connected: boolean; name: string | null; ready: boolean }
export interface Coverage { key: string; name_ko: string; name_en: string; articles: number; explainer: boolean; short: boolean }
export interface Overview {
  now: string;
  settings: AutoSettings;
  summary: { on: number; total: number };
  stopped: { at: string | null; by: number | null };
  stages: {
    plan: StageBase & { run_requested_at: string | null; attest_last: RunView | null; keys: MachineKeyView[]; article_auto_publish: boolean; plan_day: { weekday: number; time: string }; weeks: PlanWeek[] };
    make: StageBase & { counts: Record<string, number>; worker_seen_at: string | null };
    youtube: StageBase & { today: number; quota: number; waiting: number };
    help: StageBase & { total: number; explainer: number; short: number; coverage: Coverage[] };
    sns: StageBase & {
      enabled: boolean; week_sent: number; week_slots: number; next_slot: { at: string; kind: SlotKind } | null; ramp_until: string | null; daily_quota: number;
      channels: ChannelSlot[]; upcoming: UpcomingPost[]; held: HeldPost[]; empty: { at: string; kind: SlotKind; provider: string; lang: string }[];
      auto_approve: boolean; weekly_cap: number; slots: Slot[]; ramp: { enabled: boolean; extra: Slot[] }; started_on: string | null; scene: SceneView;
    };
    report: StageBase;
  };
  guidance: { level: 'red' | 'yellow'; code: string; params: Record<string, string | number> }[];
}
export type StageKey = keyof Overview['stages'];
export const STAGE_KEYS: StageKey[] = ['plan', 'make', 'youtube', 'help', 'sns', 'report'];

export const getOverview = () => socialCall<Overview>(`${AUTO_API}/overview`);
/** 단계 설정 — 바깥으로 나가는 켜기는 확인 창 뒤 confirm:true(서버가 아니면 409 confirm_required) */
export const putSettings = (patch: Record<string, unknown>, confirm = false) => socialCall<{ settings: AutoSettings; changed: boolean }>(`${AUTO_API}/settings`, jsonInit('PUT', { patch, confirm }));
export const stopAll = () => socialCall<{ stopped: { plan: boolean; cadence: boolean; youtube: boolean; sns_slots: string[] } }>(`${AUTO_API}/stop-all`, jsonInit('POST'));
export const skipPost = (id: number) => socialCall<{ id: number }>(`${AUTO_API}/posts/${id}/skip`, jsonInit('POST'));
export const unholdPost = (id: number) => socialCall<{ id: number }>(`${AUTO_API}/posts/${id}/unhold`, jsonInit('POST'));
export const nextSlot = (provider: string, lang: string, kind: string) =>
  socialCall<{ at: string | null }>(`${AUTO_API}/next-slot?provider=${encodeURIComponent(provider)}&lang=${encodeURIComponent(lang)}&kind=${encodeURIComponent(kind)}`);
export const issueKey = (password: string) => socialCall<{ id: number; name: string; token: string; expires_at: string }>(`${AUTO_API}/keys`, jsonInit('POST', { password }));
export const revokeKey = (id: number) => socialCall<{ id: number }>(`${AUTO_API}/keys/${id}`, jsonInit('DELETE'));

/** 시각을 한국 시각으로 «12/24 (목) 10:00» — 리듬·계획 시각은 모두 KST(서버 설정이 KST) */
export function kstLabel(iso: string | null | undefined, lang: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return formatDayTime(d, { tz: 'Asia/Seoul', locale: lang === 'en' ? 'en-US' : 'ko-KR', weekday: true });
}

/** 리듬 켜기 확인 문구 — 카드와 상세가 같이 쓴다. 영상 자리는 말하지 않는다(한국어 영상은 유튜브에만) · 남은 장면 글이 있으면 같이 나간다고 적는다(외부 발송 확인 규칙) */
export function cadenceMessage(t: TFunction<'admin'>, sns: Overview['stages']['sns']): string {
  const slots = sns.slots.filter((x) => x.kind === 'text').map((x) => `${t(`auto.wd.${x.weekday}`)} ${x.time}`).join(' · ');
  const accounts = sns.channels.filter((c) => c.connected && c.ready).map((c) => `${t(`social.provider.${c.provider}`)} ${t(`social.lang.${c.lang}`)}${c.name ? `(${c.name})` : ''}`).join(', ');
  const base = accounts ? t('auto.confirm.cadenceMsg', { slots, accounts, cap: sns.weekly_cap }) : t('auto.confirm.cadenceMsgNone', { slots, cap: sns.weekly_cap });
  return sns.scene.next ? `${base}\n\n${t('auto.confirm.cadenceScene', { n: sns.scene.rows.filter((r) => !['sent', 'canceled'].includes(r.status) && r.hold !== 'skipped_by_admin').length })}` : `${base}`;
}
